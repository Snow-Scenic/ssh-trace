import { performance } from 'node:perf_hooks'
import { setTimeout as delay } from 'node:timers/promises'
import { TraceRecordSchema, emptyRecord, makeTraceId } from './schema.js'
import { RULE_VERSION, redactText, safeResultSummary, protectRecordForOutput, FOCUS_ACTIONS } from './policy.js'

const TERMINAL = new Set(['completed', 'failed', 'undispatched', 'cancelled', 'timeout', 'unknown'])
const WRITE_WAIT_MS = 1000
const RETRY_MS = 1800
const MAX_RETRY_RECORDS = 1000
let readoutSequence = 0

// Count each affected call once, before expanding rows or applying search, type and page filters.
// Host and time scoping has already been applied by _filterScope.
function summarizeOverflow(calls, deviceId) {
  const result = { calls: 0, recognized: 0, retained: 0, omitted: 0, omittedRisk: 0 }
  for (const r of calls) {
    if (!r.operationsOmitted) continue
    const byHost = r.operationCoverage || {}
    const host = deviceId ? byHost[deviceId === '__unknown__' ? 'unknown' : deviceId] : null
    if (deviceId && !host?.omitted) continue
    result.calls++
    result.recognized += host?.recognized ?? r.operationsRecognized
    result.retained += host?.retained ?? r.operationsRetained
    result.omitted += host?.omitted ?? r.operationsOmitted
    const groups = host ? [host] : Object.values(byHost)
    if (!groups.length) result.omittedRisk = null
    else if (result.omittedRisk !== null) {
      for (const group of groups) result.omittedRisk += group.omittedRisk
    }
  }
  return result.calls ? result : null
}

function isoNow() { return new Date().toISOString() }
function localDay(iso) {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ''
  const y = d.getFullYear(), m = String(d.getMonth() + 1).padStart(2, '0'), da = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${da}`
}
export function eventTimeMs(r) {
  const requested = Date.parse(r?.requestedAt || '')
  if (Number.isFinite(requested)) return { ms: requested, estimated: Boolean(r.requestedAtEstimated) }
  const observed = Date.parse(r?.observedAt || '')
  return { ms: Number.isFinite(observed) ? observed : NaN, estimated: true }
}
/** Local natural-day boundary; today is day 1 and is retained. Uses calendar arithmetic for DST compatibility. */
export function retentionCutoffMs(nowMs, days) {
  const d = new Date(nowMs)
  d.setHours(0, 0, 0, 0)
  d.setDate(d.getDate() - (Math.max(1, Math.floor(days)) - 1))
  return d.getTime()
}
export function compareRowsDesc(a, b) {
  const ta = eventTimeMs(a).ms || 0, tb = eventTimeMs(b).ms || 0
  if (tb !== ta) return tb - ta
  const sa = a.startSeq ?? -1, sb = b.startSeq ?? -1
  if (sb !== sa) return sb - sa
  const idcmp = a.traceId.localeCompare(b.traceId)
  if (idcmp !== 0) return idcmp
  return (a.operationSeq ?? 0) - (b.operationSeq ?? 0)
}

export function isFailureRecord(r) {
  if (r.phase === 'failed') return true
  if (typeof r.exitCode === 'number' && r.exitCode !== 0) return true
  if (r.phase === 'timeout' || r.errorCategory === 'timeout') return true
  if (r.hostOutcome?.isError) {
    const code = r.hostOutcome.code || ''
    if (!['ABORTED', 'ABORTED_BEFORE_DISPATCH'].includes(code)) return true
  }
  if (r.errorCategory && /^(exec-failed|connect-failed|channel-failed|tool-error|timeout)$/.test(r.errorCategory)) return true
  return false
}

export function isUnknownResultRecord(r) {
  return r.phase === 'unknown' || r.errorCategory === 'result-unknown' || r.errorCategory === 'dispatch-unknown'
}

export function isPostRunCancel(r) {
  if (isFailureRecord(r)) return false
  if (r.phase === 'cancelled' && Boolean(r.acceptedAt || r.sshOutcome || r.startedAt)) return true
  const code = String(r.hostOutcome?.code || '').toUpperCase()
  return r.hostOutcome?.isError === true && code.includes('ABORTED') && !code.includes('BEFORE_DISPATCH') && Boolean(r.startedAt || r.sshOutcome)
}

export function isFocusRecord(r, includeUnknownScripts = false) {
  const tags = r.tags || []
  if (FOCUS_ACTIONS.some(action => tags.includes(action))) return true
  if (r.ai?.risk === 'high') return true
  if (isFailureRecord(r) || isUnknownResultRecord(r) || isPostRunCancel(r)) return true
  if (includeUnknownScripts && r.internalUnknown) return true
  return false
}

/**
 * The single Host-side record owner. The in-memory cache is authoritative for this process;
 * `ssh_trace.operations` is its durable projection. Every mutation for one traceId is serialized.
 */
export class TraceService {
  constructor({ domain, config = {}, logger = console, now = () => new Date(), mono = () => performance.now() }) {
    this.config = {
      retentionDays: Number(config.retentionDays ?? 90),
      maxRecords: config.maxRecords === undefined || config.maxRecords === null ? null : Number(config.maxRecords),
      maxPendingWrites: Number(config.maxPendingWrites ?? MAX_RETRY_RECORDS),
    }
    if (!Number.isFinite(this.config.retentionDays) || this.config.retentionDays <= 0) this.config.retentionDays = 90
    if (!Number.isFinite(this.config.maxRecords) || this.config.maxRecords < 1) this.config.maxRecords = null
    this.rawConfig = config
    this.domain = domain || null
    this.turnStates = new Map()
    this.table = domain ? domain.table('operations') : null
    this.metaTable = domain ? domain.table('meta') : null
    try { if (this.metaTable) for (const [k, v] of this.metaTable.entries()) if (k.startsWith('turn_state:') && typeof v?.value?.ended === 'boolean') this.turnStates.set(k.slice(11), v.value.ended) } catch {}
    this.logger = logger
    this.now = now
    this.mono = mono
    this.cache = new Map()
    this.listeners = new Set()
    this.chains = new Map()
    this.active = new Map()
    this.globalRevision = 0
    this.failedIds = new Set()
    this.inflightWrites = new Set()
    this.failedSince = null
    this.lastFailureAt = null
    this.lastError = null
    this.lostWriteCount = 0
    this.meta = { omittedByRetention: 0, clearedAt: null }
    this.retryTimer = null
    this.recoveryTimer = null
    this.reopening = false
    this.recoveryAttempts = 0
    this.retentionFailure = null
    this.readoutSnapshots = new Map()
    this.runtimeAnnotation = null
    this.historyQueryEnabled = true
    this.helpHintShown = null
    this.reopenStorage = null
    this.stopped = false
    this.startedAt = isoNow()
    if (this.table) {
      for (const [id, rec] of this.table.entries()) {
        try {
          const parsed = TraceRecordSchema.parse(rec)
          this.cache.set(id, parsed)
        } catch (error) {
          this._degrade('invalid-record', error)
        }
      }
    }
    if (this.metaTable) {
      try {
        const saved = this.metaTable.get('stats')
        if (saved?.value && typeof saved.value === 'object') Object.assign(this.meta, saved.value)
        const hq = this.metaTable.get('history_query')
        if (hq?.value && typeof hq.value.enabled === 'boolean') this.historyQueryEnabled = hq.value.enabled
      } catch (error) { this._degrade('meta-read', error) }
    }
    // A record's durable ordinal/revisions are sufficient to recover the logical clock even if
    // the auxiliary stats object was not rewritten for every in-place record mutation.
    let recoveredClock = Math.max(0, Number(this.meta.clock) || 0)
    for (const r of this.cache.values()) recoveredClock = Math.max(recoveredClock, Number(r.ordinal) || 0, Number(r.createdOrdinal) || 0, Number(r.focusOrdinal) || 0, (Number(r.revision) || 0) + 1)
    this.globalRevision = recoveredClock
    this._initSettings(config)
    this._initHelpState()
    if (!this.table) this._degrade('storage-unavailable', new Error('ssh_trace storage is unavailable'))
  }

  /** P1.2 settings migration. Legacy P1.1 default 30 days / 5000 rows do not silently override the new 90-day days-only policy. */
  _initSettings(input) {
    const validDays = n => Number.isInteger(n) && n >= 1 && n <= 180
    let saved = this.meta.settings && this.meta.settings.version === 2 ? this.meta.settings : null
    if (saved && ((validDays(Number(saved.retentionDays))) || (Number(saved.retentionDays) > 180 && saved.pendingMigration))) {
      this.config.retentionDays = Number(saved.retentionDays)
      this.config.maxRecords = saved.maxRecords === null || saved.maxRecords === undefined ? null : (Number.isFinite(Number(saved.maxRecords)) && Number(saved.maxRecords) > 0 ? Math.floor(Number(saved.maxRecords)) : null)
      return
    }
    const notes = []; let days = 90; let source = 'default'; let maxRecords = null
    const modern = Number(input.settingsVersion) >= 2
    let pendingMigration = null
    if (input.retentionDays !== undefined) {
      const n = Number(input.retentionDays)
      if (!modern && n > 180) {
        days = n; source = 'legacy-config-quarantine'; pendingMigration = { fromDays: n, toDays: 90, detectedAt: isoNow(), note: `旧版 retentionDays=${n} 超出 P1.2.1 上限；保留旧期限作为隔离保护，候选 90 天必须确认后才删除既有历史` }
        notes.push(pendingMigration.note)
      } else if (!validDays(n)) notes.push(`忽略无效的旧 retentionDays=${String(input.retentionDays)}，回退 90 天，未触发批量删除`)
      else if (modern) { days = n; source = 'config' }
      else if (n === 30) notes.push('旧版默认 30 天配置迁移为 P1.2 默认 90 天；如需 30 天可在设置中重新选择')
      else { days = n; source = 'legacy-config-migration'; notes.push(`采用旧版显式 retentionDays=${n}，未触发批量删除`) }
    }
    if (input.maxRecords !== undefined && input.maxRecords !== null) {
      const n = Number(input.maxRecords)
      if (modern && Number.isFinite(n) && n >= 1) { maxRecords = Math.floor(n); if (source === 'default') source = 'config'; notes.push(`显式容量上限 ${maxRecords} 条将单独显示并计入提前淘汰`) }
      else notes.push(`忽略旧版 maxRecords=${String(input.maxRecords)}（P1.1 默认容量保护）；P1.2 默认只按自然日保留，不静默淘汰第 5001 条以外的记录`)
    }
    this.meta.settings = { version: 2, retentionDays: days, maxRecords, source, note: notes.join('；'), updatedAt: isoNow(), ...(pendingMigration ? { pendingMigration } : {}) }
    this.config.retentionDays = days; this.config.maxRecords = maxRecords
    this._touchMeta(true)
  }

  /** Profile-scoped, non-versioned first-use marker. Existing installations with SSH Trace history stay quiet. */
  _initHelpState() {
    try {
      const saved = this.metaTable?.get?.('help_hint')?.value
      if (saved && typeof saved.helpHintShown === 'boolean') { this.helpHintShown = saved.helpHintShown; return }
      const legacy = this.cache.size > 0 || Number(this.meta.clock) > 0 || (this.metaTable && [...this.metaTable.entries()].some(([k]) => k.startsWith('ai_state:') || k.startsWith('read:')))
      if (legacy) { this.helpHintShown = true; this.helpClaimed = true; Promise.resolve().then(() => this.metaTable?.put?.('help_hint', { value: { helpHintShown: true, upgradedFrom: true } })).catch(() => {}) }
    } catch { this.helpHintShown = true }
  }
  async claimHelpHint() {
    if (this.helpHintShown === null) this.helpHintShown = false
    if (this.helpHintShown || this.helpClaimed) return { show: false, helpHintShown: true }
    this.helpClaimed = true
    if (!this.metaTable) { this.helpHintShown = true; return { show: false, helpHintShown: true, degraded: true } }
    try {
      await this.metaTable.put('help_hint', { value: { helpHintShown: true, shownAt: isoNow() } })
      this.helpHintShown = true
      return { show: true, helpHintShown: true }
    } catch (error) { this._degrade('help-hint-write', error); this.helpHintShown = true; return { show: false, helpHintShown: true, degraded: true } }
  }

  _degrade(reason, error) {
    this.failedSince ??= isoNow()
    this.lastFailureAt = isoNow()
    this.lastError = reason
    this.logger?.warn?.(`[ssh-trace] recording degraded: ${reason}: ${error?.message || error}`)
  }

  _maybeRecover() {
    if (this.failedIds.size === 0 && this.table && this.lastError !== 'storage-unavailable') {
      // Keep lastFailureAt for diagnostics but recording is complete again.
    }
  }

  /** Persist auxiliary counters/settings only when changed. Ordinary record mutations persist their own durable record instead of rewriting the whole single-file store again for a monotonic clock. */
  _touchMeta(includeSettings = false) {
    if (!this.metaTable) return
    Promise.resolve().then(() => this.metaTable.put('stats', { value: this.meta })).catch(error => this._degrade('meta-write', error))
    if (includeSettings && this.meta.settings) Promise.resolve().then(() => this.metaTable.put('settings', { value: this.meta.settings })).catch(error => this._degrade('meta-write', error))
  }

  _withTimeout(promise, ms) {
    let timer
    return Promise.race([
      promise.then(v => ({ ok: true, value: v }), e => ({ ok: false, error: e })),
      new Promise(resolve => { timer = setTimeout(() => resolve({ timedOut: true }), ms); timer.unref?.() }),
    ]).finally(() => clearTimeout(timer))
  }

  async _persist(traceId, rec, awaitDurable) {
    if (!this.table) {
      this.failedIds.add(traceId); this._degrade('storage-unavailable', new Error('no table')); this._scheduleRetry(); return false
    }
    const write = Promise.resolve().then(() => this.table.put(traceId, rec))
    this.inflightWrites.add(write)
    const tracked = write.then(() => {
      const latest = this.cache.get(traceId)
      if (!latest || latest.revision <= rec.revision) {
        this.failedIds.delete(traceId)
      }
      if (this.failedIds.size === 0) this.failedSince = null
      return true
    }, error => {
      this.failedIds.add(traceId); this._degrade(error?.code === 'unknown-state' ? 'storage-unknown-state' : 'write-failed', error)
      if (error?.code === 'unknown-state') this._queueRecovery(error)
      else this._scheduleRetry()
      return false
    }).finally(() => { this.inflightWrites.delete(write) })
    if (awaitDurable) {
      const result = await this._withTimeout(tracked, WRITE_WAIT_MS)
      if (result.timedOut) {
        this.failedIds.add(traceId); this._degrade('write-timeout', new Error(`write took more than ${WRITE_WAIT_MS}ms`)); this._scheduleRetry(); return false
      }
      return result.ok && result.value === true
    }
    return true
  }

  _scheduleRetry() {
    if (this.stopped || this.halted || this.retryTimer) return
    this.retryTimer = setTimeout(() => { this.retryTimer = null; void this._retryFailed() }, RETRY_MS)
    this.retryTimer.unref?.()
  }

  /**
   * Official storage `unknown-state` contract: quarantine the failed handle, close the domain,
   * reopen a fresh handle and inspect saved revisions before retrying. Never reset user storage.
   */
  _queueRecovery(error) {
    this.halted = '存储状态未知：旧句柄已隔离，正在关闭并重新打开后核对已落盘状态'
    this._degrade('storage-unknown-state', error)
    if (this.reopening || this.recoveryTimer || this.stopped) return
    const wait = this.recoveryAttempts === 0 ? 25 : Math.min(30000, 500 * 2 ** Math.min(6, this.recoveryAttempts - 1))
    this.recoveryTimer = setTimeout(() => { this.recoveryTimer = null; void this._runRecovery() }, wait)
    this.recoveryTimer.unref?.()
  }

  async _runRecovery() {
    if (this.reopening || this.stopped) return
    this.reopening = true
    this.recoveryAttempts++
    try {
      if (typeof this.reopenStorage !== 'function') throw new Error('storage reopen hook is unavailable')
      const next = await this.reopenStorage()
      if (!next || typeof next.table !== 'function') throw new Error('storage reopen returned no domain')
      this.domain = next
      this.table = next.table('operations')
      this.metaTable = next.table('meta')
      // Optimistic cache content stays authoritative. A reopened row at the same/higher revision proves
      // the uncertain write already landed; otherwise write the latest in-memory revision to the new handle.
      for (const id of [...this.failedIds]) {
        const latest = this.cache.get(id)
        if (!latest) { this.failedIds.delete(id); continue }
        let saved = null
        try { saved = this.table.get(id) } catch { saved = null }
        let savedRevision = -1
        if (saved) { try { savedRevision = TraceRecordSchema.parse(saved).revision } catch {} }
        if (savedRevision >= latest.revision) this.failedIds.delete(id)
        else { await this.table.put(id, latest); this.failedIds.delete(id) }
      }
      this.halted = null; this.lastError = null; this.failedSince = null; this.recoveryAttempts = 0
      this._touchMeta()
    } catch (error) {
      this._degrade(error?.code === 'unknown-state' ? 'storage-recovery-unknown' : 'storage-recovery-failed', error)
      this.halted = `存储恢复失败（第 ${this.recoveryAttempts} 次）：旧句柄已关闭，将在新句柄上核对`
      this.recoveryTimer = setTimeout(() => { this.recoveryTimer = null; void this._runRecovery() }, Math.min(30000, 500 * 2 ** Math.min(6, this.recoveryAttempts)))
      this.recoveryTimer.unref?.()
    } finally { this.reopening = false }
  }

  async _retryFailed() {
    if (this.halted || !this.table) return
    for (const id of [...this.failedIds]) {
      const rec = this.cache.get(id)
      if (!rec) { this.failedIds.delete(id); continue }
      try {
        await this.table.put(id, rec)
        const latest = this.cache.get(id)
        if (!latest || latest.revision <= rec.revision) this.failedIds.delete(id)
      } catch (error) {
        this._degrade(error?.code === 'unknown-state' ? 'storage-unknown-state' : 'write-failed', error)
        if (error?.code === 'unknown-state') { this._queueRecovery(error); break }
      }
    }
    if (this.failedIds.size === 0) this.failedSince = null
    else if (!this.halted) this._scheduleRetry()
  }

  _boundRetry() {
    const max = Math.max(16, this.config.maxPendingWrites)
    while (this.failedIds.size > max) {
      const oldest = this.failedIds.values().next().value
      this.failedIds.delete(oldest)
      this.lostWriteCount++
    }
  }

  /** Serialize a read-modify-write for one traceId. `updater` returns the draft or null to skip. */
  mutate(traceId, updater, { awaitDurable = false } = {}) {
    const previous = this.chains.get(traceId) || Promise.resolve()
    const task = previous.catch(() => {}).then(async () => {
      const current = this.cache.get(traceId)
      const draft = typeof updater === 'function' ? updater(current) : updater
      if (draft === null || draft === undefined) return current
      if (!current && draft.traceId !== traceId) draft.traceId = traceId
      const parsed = TraceRecordSchema.parse({
        ...draft,
        revision: (current?.revision ?? -1) + 1,
        createdOrdinal: current?.createdOrdinal ?? (this.globalRevision + 1),
        ordinal: this.globalRevision + 1,
        updatedAt: isoNow(),
      })
      const wasFocus = current ? isFocusRecord(current, false) : false
      const nowFocus = isFocusRecord(parsed, false)
      parsed.focusOrdinal = nowFocus ? ((!current || !wasFocus) ? parsed.ordinal : (current.focusOrdinal || parsed.createdOrdinal)) : 0
      const next = parsed
      this.cache.set(traceId, next)
      this.globalRevision++
      this.meta.clock = this.globalRevision
      for (const listener of this.listeners) { try { listener(next, current) } catch {} }
      await this._persist(traceId, next, awaitDurable)
      this._boundRetry()
      return next
    })
    const tail = task.catch(error => { this._degrade('record-update', error); return this.cache.get(traceId) })
    this.chains.set(traceId, tail)
    tail.finally(() => { if (this.chains.get(traceId) === tail) this.chains.delete(traceId) }).catch(() => {})
    return tail
  }

  async request(fields, { awaitDurable = false } = {}) {
    const id = fields.traceId || makeTraceId(fields.sourceSessionId, fields.callId)
    return this.mutate(id, (current) => {
      const next = { ...(current || emptyRecord({ ...fields, traceId: id })), ...fields, traceId: id }
      if (current && TERMINAL.has(current.phase) && !TERMINAL.has(next.phase)) {
        next.phase = current.phase
        if (typeof current.exitCode === 'number') next.exitCode = current.exitCode
        if (current.completedAt) next.completedAt = current.completedAt
        if (current.hostOutcome) next.hostOutcome = current.hostOutcome
      }
      return next
    }, { awaitDurable })
  }

  async update(traceId, patch, opts = {}) {
    return this.mutate(traceId, (current) => {
      if (!current) return null
      const p = typeof patch === 'function' ? patch(current) : patch
      if (!p) return current
      return { ...current, ...p }
    }, opts)
  }

  get(traceId) { return this.cache.get(traceId) }
  subscribe(listener) { this.listeners.add(listener); return () => this.listeners.delete(listener) }
  onCleanup(listener) { this.cleanupListeners ||= new Set(); this.cleanupListeners.add(listener); return () => this.cleanupListeners.delete(listener) }
  async _notifyCleanup(reason) { for (const fn of [...(this.cleanupListeners || [])]) { try { await fn(reason) } catch (e) { this._degrade('summary-cleanup', e) } } }
  findByIdentity(sessionId, callId) { return this.cache.get(makeTraceId(sessionId, callId)) }

  noteActive(traceId, monoStart) { this.active.set(traceId, { monoStart, pid: process.pid }) }
  clearActive(traceId) { this.active.delete(traceId) }
  activeInfo(traceId) {
    const a = this.active.get(traceId)
    return a ? { active: true, elapsedMs: Math.max(0, Math.round(this.mono() - a.monoStart)) } : { active: false }
  }

  /** Convert unfinished rows from a previous process into honest unknown/interrupted evidence. */
  async reconcileInterrupted() {
    const changed = []
    for (const r of this.cache.values()) {
      if (TERMINAL.has(r.phase) || this.active.has(r.traceId)) continue
      const accepted = Boolean(r.acceptedAt || r.sshOutcome || r.hostStartedAt)
      const phaseWasAccepted = r.phase === 'accepted' || Boolean(r.acceptedAt)
      const missing = new Set(r.missingFields)
      missing.add(phaseWasAccepted ? 'remote-final-state' : 'dispatch-outcome')
      changed.push(this.update(r.traceId, {
        phase: 'unknown',
        errorCategory: phaseWasAccepted ? 'result-unknown' : 'dispatch-unknown',
        missingFields: [...missing],
        completedAt: r.completedAt || isoNow(),
        resultSummary: r.resultSummary || (phaseWasAccepted ? '中断 · 远端结果未知' : '派发情况未知'),
      }))
    }
    await Promise.allSettled(changed)
  }

  _retentionTerminal() {
    return [...this.cache.values()].filter(r => TERMINAL.has(r.phase) && !this.active.has(r.traceId) && !this.failedIds.has(r.traceId))
  }
  _retentionPlan(days = this.config.retentionDays) {
    const cutoffMs = retentionCutoffMs(this.now().getTime(), days)
    const terminal = this._retentionTerminal().sort((a, b) => (eventTimeMs(a).ms || 0) - (eventTimeMs(b).ms || 0))
    const dayIds = terminal.filter(r => { const t = eventTimeMs(r).ms; return Number.isFinite(t) && t < cutoffMs }).map(r => r.traceId)
    const excluded = new Set(dayIds)
    let capacityIds = []
    const max = this.config.maxRecords
    if (Number.isFinite(max) && max > 0) {
      const remaining = terminal.filter(r => !excluded.has(r.traceId))
      if (remaining.length > max) capacityIds = remaining.slice(0, remaining.length - max).map(r => r.traceId)
    }
    return { cutoffMs, dayIds, capacityIds, ids: [...dayIds, ...capacityIds] }
  }
  async enforceRetention() {
    if (this.meta.settings?.pendingMigration) return 0
    const plan = this._retentionPlan()
    if (!plan.ids.length) { if (this.retentionFailure && this.table) this.retentionFailure = null; return 0 }
    try {
      if (!this.table) throw new Error('storage unavailable')
      // Durable deletion is confirmed first. A failed cleanup must not make the in-memory view disagree with disk.
      await this.table.deleteMany(plan.ids)
    } catch (error) {
      this._degrade('retention-delete', error)
      this.retentionFailure = `保留清理未落盘：${String(error?.message || error).slice(0, 180)}`
      return 0
    }
    for (const id of plan.ids) {
      const removed = this.cache.get(id); this.cache.delete(id); this.failedIds.delete(id)
      for (const listener of this.listeners) { try { listener(null, removed) } catch {} }
    }
    this.globalRevision++; this.meta.clock = this.globalRevision
    this.meta.omittedByRetention = (Number(this.meta.omittedByRetention) || 0) + plan.ids.length
    this.meta.omittedByDays = (Number(this.meta.omittedByDays) || 0) + plan.dayIds.length
    this.meta.omittedByCapacity = (Number(this.meta.omittedByCapacity) || 0) + plan.capacityIds.length
    this.retentionFailure = null
    this._touchMeta()
    await this._notifyCleanup('retention')
    return plan.ids.length
  }

  retentionInfo() {
    const times = [...this.cache.values()].map(r => eventTimeMs(r).ms).filter(Number.isFinite)
    const settings = this.meta.settings || { version: 2, retentionDays: this.config.retentionDays, maxRecords: this.config.maxRecords, source: 'runtime', note: '', updatedAt: null }
    return {
      days: this.config.retentionDays, maxRecords: this.config.maxRecords, source: settings.source || 'runtime', note: settings.note || '',
      cutoffMs: retentionCutoffMs(this.now().getTime(), this.config.retentionDays),
      earliestStoredAt: times.length ? new Date(Math.min(...times)).toISOString() : null,
      latestStoredAt: times.length ? new Date(Math.max(...times)).toISOString() : null,
      stored: this.cache.size, activeCount: this.active.size,
      terminalEligible: this._retentionTerminal().length, pendingWrites: this.failedIds.size,
      omittedByRetention: Number(this.meta.omittedByRetention) || 0, omittedByDays: Number(this.meta.omittedByDays) || 0, omittedByCapacity: Number(this.meta.omittedByCapacity) || 0,
      retentionFailure: this.retentionFailure || null, pendingMigration: settings.pendingMigration ? { ...settings.pendingMigration, preview: this.previewRetention(settings.pendingMigration.toDays) } : null, capacityMode: Number.isFinite(this.config.maxRecords) && this.config.maxRecords > 0 ? 'explicit' : 'days-only',
    }
  }
  previewRetention(days) {
    if (!Number.isInteger(days) || days < 1 || days > 180) throw Object.assign(new Error('retention days must be an integer from 1 to 180'), { code: 'bad-retention' })
    const cutoffMs = retentionCutoffMs(this.now().getTime(), days)
    const rows = this._retentionTerminal().filter(r => { const t = eventTimeMs(r).ms; return Number.isFinite(t) && t < cutoffMs }).sort((a, b) => (eventTimeMs(a).ms || 0) - (eventTimeMs(b).ms || 0))
    return { days, currentDays: this.config.retentionDays, willRemove: rows.length, oldestAt: rows.length ? new Date(eventTimeMs(rows[0]).ms).toISOString() : null, newestAt: rows.length ? new Date(eventTimeMs(rows[rows.length - 1]).ms).toISOString() : null, cutoffMs, shrinks: days < this.config.retentionDays }
  }
  async updateRetention({ days, confirm = false } = {}) {
    const preview = this.previewRetention(days)
    if (preview.willRemove > 0 && preview.shrinks && confirm !== true) return { changed: false, requiresConfirmation: true, ...preview, info: this.retentionInfo() }
    if (preview.willRemove > 0 && confirm === true) {
      if (!this.table) { this.retentionFailure = '保留设置未保存：存储不可用'; throw new Error('storage unavailable') }
      const ids = this._retentionTerminal().filter(r => { const t = eventTimeMs(r).ms; return Number.isFinite(t) && t < preview.cutoffMs }).map(r => r.traceId)
      try { await this.table.deleteMany(ids) } catch (error) { this._degrade('retention-delete', error); this.retentionFailure = `保留清理未落盘：${String(error?.message || error).slice(0, 180)}`; throw error }
      for (const id of ids) { const removed = this.cache.get(id); this.cache.delete(id); this.failedIds.delete(id); for (const listener of this.listeners) { try { listener(null, removed) } catch {} } }
      this.meta.omittedByRetention = (Number(this.meta.omittedByRetention) || 0) + ids.length
      this.meta.omittedByDays = (Number(this.meta.omittedByDays) || 0) + ids.length
      this.globalRevision++
      await this._notifyCleanup('retention-shortened')
    }
    this.config.retentionDays = days
    this.meta.settings = { version: 2, retentionDays: days, maxRecords: this.config.maxRecords, source: 'user', note: this.config.maxRecords ? `设置页选择 ${days} 天；存在显式容量上限 ${this.config.maxRecords} 条` : `设置页选择 ${days} 天`, updatedAt: isoNow() }
    this.retentionFailure = null
    if (this.metaTable) {
      try { await this.metaTable.put('settings', { value: this.meta.settings }) } catch (error) { this._degrade('settings-write', error); throw error }
    }
    this._touchMeta()
    return { changed: true, requiresConfirmation: false, removed: preview.willRemove, info: this.retentionInfo() }
  }

  async clearHistory({ confirm = false } = {}) {
    if (!confirm) throw new Error('clearHistory requires confirm=true')
    // Freeze eligibility at confirmation time: in-flight calls that finish while we wait, and calls
    // created after confirmation, are deliberately not part of this clear operation.
    const ids = [...this.cache.values()].filter(r => TERMINAL.has(r.phase) && !this.active.has(r.traceId)).map(r => r.traceId)
    if (!ids.length) return { cleared: 0 }
    // Let already queued writes settle before deleting this exact set.
    await Promise.race([Promise.allSettled([...this.chains.values(), ...this.inflightWrites]), delay(1500).then(() => {})])
    const presentIds = ids.filter(id => this.cache.has(id))
    if (!presentIds.length) return { cleared: 0 }
    if (this.table) {
      try { await this.table.deleteMany(presentIds) } catch (error) { this._degrade('clear-delete', error); throw error }
    }
    for (const id of presentIds) {
      const removed = this.cache.get(id)
      this.cache.delete(id); this.failedIds.delete(id)
      for (const listener of this.listeners) { try { listener(null, removed) } catch {} }
    }
    if (this.failedIds.size === 0) this.failedSince = null
    this.globalRevision++
    this.meta.clearedAt = isoNow()
    this.meta.clock = this.globalRevision
    if (this.readMarkers) this.readMarkers.clear()
    if (this.metaTable) {
      try {
        const keys = []
        for (const [k] of this.metaTable.entries()) if (k.startsWith('read:')) keys.push(k)
        for (const k of keys) { if (typeof this.metaTable.delete === 'function') await this.metaTable.delete(k) }
      } catch (error) { this._degrade('clear-read-markers', error) }
    }
    this._touchMeta()
    await this._notifyCleanup('clear-history')
    return { cleared: presentIds.length }
  }
  async setHistoryQueryEnabled(enabled) {
    if (typeof enabled !== 'boolean') throw Object.assign(new Error('enabled must be boolean'), { code: 'bad-request' })
    if (this.metaTable) await this.metaTable.put('history_query', { value: { enabled } })
    this.historyQueryEnabled = enabled
    return { enabled }
  }

  coverage() {
    return {
      mode: 'observer-only',
      direct: 'observer-only',
      nativeExecHost: 'observed-if-present',
      subagents: 'observed-local-live',
      ptc: 'observed-events',
      external: 'heuristic-only',
      observerGaps: Array.isArray(this.observerGaps) ? [...this.observerGaps] : [],
      degraded: {
        active: Boolean(!this.table || this.failedIds.size > 0 || this.retentionFailure),
        since: this.failedSince,
        pendingWrites: this.failedIds.size,
        lostWrites: this.lostWriteCount,
        lastError: this.retentionFailure || this.lastError,
        lastFailureAt: this.lastFailureAt,
        halted: Boolean(this.halted),
        haltedReason: this.halted || null,
        recoveryAttempts: this.recoveryAttempts,
        recovering: this.reopening || Boolean(this.recoveryTimer),
      },
      storageOpened: Boolean(this.table),
    }
  }

  rowForDevice(r, deviceId) { if (!deviceId || !Array.isArray(r.fragments) || !r.fragments.length) return r; const matches = r.fragments.filter(x => x.deviceId === deviceId); if (!matches.length) return r; const f = matches[0]; const cov = r.operationCoverage?.[f.deviceId]; return { ...r, deviceId: f.deviceId, deviceLabel: f.deviceLabel, deviceSource: f.deviceSource, host: f.host, username: f.username, purposeHint: null, summary: matches.map(x => x.summary).join('\n'), summaryTruncated: matches.some(x => x.summaryTruncated), primary: f.primary, tags: [...new Set(matches.flatMap(x => x.tags || []))], evidence: [...new Set(matches.flatMap(x => x.evidence || []))], fragments: matches, operations: Array.isArray(r.operations) ? r.operations.filter(o => o.deviceId === f.deviceId) : r.operations, ...(r.operationCoverage ? { operationCoverage: cov ? { [f.deviceId]: cov } : null, operationsRecognized: cov ? cov.recognized : null, operationsRetained: cov ? cov.retained : null, operationsOmitted: cov ? cov.omitted : null, operationsTruncated: Boolean(cov?.omitted), operationsOmittedRisk: cov ? cov.omittedRisk : 0 } : {}) } }
  _expandOperations(rows) { return rows.flatMap(r => { if (Array.isArray(r.operations) && r.operations.length) return r.operations.map(op => ({ ...r, ...op, traceId: r.traceId, operationId: op.operationId || `${r.traceId}:op:${op.operationSeq || 0}`, parentPhase: r.phase, parentExitCode: r.exitCode, exitCode: null, ai: null, fragments: undefined, operations: undefined })); return [{ ...r, operationId: r.operationId || `${r.traceId}:op:0`, operationSeq: 0, parentPhase: r.phase, parentExitCode: r.exitCode, exitCode: null, ai: null, operations: undefined }] }) }
  _unreadFor(r, field, root, sessionBoundary) { const targets = Array.isArray(r.fragments) && r.fragments.length ? [...new Set(r.fragments.map(f => f.deviceId))] : [r.deviceId]; return targets.some(id => (Number(r[field]) || 0) > Number(this._effectiveUnreadBoundary(root, id, sessionBoundary) ?? 0)) }
  _filterScope(all, q) {
    // P1.3: session first for every view/count/export; a missing session never falls back to all history.
    const root = q.rootSessionId || q.sessionId
    let rows = root ? all.filter(r => (r.rootSessionId || r.sourceSessionId) === root || r.sourceSessionId === root) : []
    if (!root) {
      // Preserve parameter validation even while the session is unknown; valid queries simply return no rows.
      const hasS = q.startMs !== undefined && q.startMs !== null, hasE = q.endMs !== undefined && q.endMs !== null
      if ((hasS || hasE) && (!hasS || !hasE || !Number.isFinite(Number(q.startMs)) || !Number.isFinite(Number(q.endMs)) || Number(q.startMs) >= Number(q.endMs) || Number(q.endMs) - Number(q.startMs) > 180 * 86400_000)) throw Object.assign(new Error('Invalid time range: both bounds are required, start < end and span <= 180 days'), { code: 'bad-range' })
      return rows
    }
    if (q.deviceId === '__unknown__') rows = rows.filter(r => !r.deviceId)
    else if (q.deviceId) rows = rows.filter(r => r.deviceId === q.deviceId || (Array.isArray(r.fragments) && r.fragments.some(f => f.deviceId === q.deviceId))).map(r => this.rowForDevice(r, q.deviceId))
    if (q.date) rows = rows.filter(r => localDay(r.requestedAt || r.observedAt) === q.date)
    if (typeof q.traceId === 'string' && q.traceId) rows = rows.filter(r => r.traceId === q.traceId)
    const hasStart = q.startMs !== undefined && q.startMs !== null
    const hasEnd = q.endMs !== undefined && q.endMs !== null
    if (hasStart || hasEnd) {
      const startMs = Number(q.startMs), endMs = Number(q.endMs)
      if (!hasStart || !hasEnd || !Number.isFinite(startMs) || !Number.isFinite(endMs) || startMs >= endMs || endMs - startMs > 180 * 86400_000) throw Object.assign(new Error('Invalid time range: both bounds are required, start < end and span <= 180 days'), { code: 'bad-range' })
      rows = rows.filter(r => { const t = eventTimeMs(r).ms; return Number.isFinite(t) && t >= startMs && t < endMs })
    }
    if (q.search && String(q.search).trim()) {
      const needle = String(q.search).trim().toLowerCase()
      rows = rows.filter(r => [
        r.summary, r.purposeHint, r.toolName, r.deviceLabel, r.deviceId, r.agentLabel, r.cwd, r.resultSummary,
        r.hostOutcome?.message, r.errorCategory, (r.evidence || []).join(' '), (r.tags || []).join(' '),
      ].filter(Boolean).join('\n').toLowerCase().includes(needle))
    }
    return rows
  }

  /** The single read-only classification/filter/sort path shared by snapshots, copy, exports and history search. No unread write. */
  _query(q, { unreadBoundary = null, upToOrdinal = null } = {}) {
    const operations = q.view === 'operations'
    let rows = this._filterScope([...this.cache.values()], operations ? { ...q, search: '' } : q)
    const operationOverflow = operations ? summarizeOverflow(rows, q.deviceId) : null
    if (operations) {
      rows = this._expandOperations(rows)
      if (typeof q.operationId === 'string' && q.operationId) rows = rows.filter(r => r.operationId === q.operationId)
      if (q.search && String(q.search).trim()) { const needle = String(q.search).trim().toLowerCase(); rows = rows.filter(r => [r.summary, r.deviceLabel, r.deviceId, r.host, r.username, r.cwd].filter(Boolean).join('\n').toLowerCase().includes(needle)) }
    }
    const inc = q.includeUnknownScripts === true
    const deltaOnly = q.deltaOnly === true
    if (deltaOnly) {
      if (!Number.isFinite(Number(unreadBoundary))) rows = []
      else { const root = q.rootSessionId || q.sessionId; rows = rows.filter(r => this._unreadFor(r, 'focusOrdinal', root) && isFocusRecord(r, false)) }
    }
    const counts = {
      all: rows.length,
      focus: rows.filter(r => isFocusRecord(r, inc)).length,
      delete: rows.filter(r => r.tags.includes('delete')).length,
      modify: rows.filter(r => q.view === 'operations' ? r.primary === 'modify' : r.tags.includes('modify')).length,
      system: rows.filter(r => q.view === 'operations' ? r.primary === 'system' : r.tags.includes('system')).length,
      failure: rows.filter(isFailureRecord).length,
      unconfirmed: rows.filter(r => !r.deviceId).length,
      ...((q.view === 'operations') ? { query: rows.filter(r => r.primary === 'query').length, create: rows.filter(r => r.primary === 'create').length } : {}),
    }
    let filtered = rows
    if (!deltaOnly && q.filter === 'focus') filtered = rows.filter(r => isFocusRecord(r, inc))
    else if (!deltaOnly && q.filter === 'delete') filtered = rows.filter(r => r.tags.includes('delete'))
    else if (!deltaOnly && q.filter === 'modify') filtered = rows.filter(r => operations ? r.primary === 'modify' : r.tags.includes('modify'))
    else if (!deltaOnly && q.filter === 'failure') filtered = rows.filter(isFailureRecord)
    else if (!deltaOnly && q.filter === 'query') filtered = rows.filter(r => operations ? r.primary === 'query' : r.tags.includes('query'))
    else if (!deltaOnly && q.filter === 'create') filtered = rows.filter(r => operations ? r.primary === 'create' || r.tags.includes('create') : r.tags.includes('create'))
    else if (!deltaOnly && q.filter === 'system') filtered = rows.filter(r => operations ? r.primary === 'system' : r.tags.includes('system'))
    if (q.unconfirmedOnly === true) filtered = filtered.filter(r => !r.deviceId)
    if (Number.isInteger(upToOrdinal) && upToOrdinal >= 0) filtered = filtered.filter(r => (Number(r.createdOrdinal) || 0) <= upToOrdinal)
    filtered = filtered.slice().sort(compareRowsDesc)
    return { rows, filtered, counts, operationOverflow }
  }

  readScopeKey(q) {
    const root = q.rootSessionId || q.sessionId
    if (!root) return null
    const base = `session:${encodeURIComponent(root)}`
    return q.deviceId ? `${base}:host:${encodeURIComponent(q.deviceId)}` : `${base}:all`
  }
  _readMarker(key) {
    if (!this.readMarkers) {
      this.readMarkers = new Map()
      if (this.metaTable) {
        try { for (const [k, v] of this.metaTable.entries()) if (k.startsWith('read:') && v?.value && Number.isFinite(v.value.boundary)) this.readMarkers.set(k.slice(5), v.value.boundary) } catch {}
      }
    }
    return this.readMarkers.get(key)
  }
  _storeMarker(key, boundary) {
    if (!key) return
    this._readMarker(key)
    this.readMarkers.set(key, boundary)
    if (this.metaTable) Promise.resolve().then(() => this.metaTable.put(`read:${key}`, { value: { boundary } })).catch(e => this._degrade('read-marker', e))
  }
  /** New commands since last explicit view; old records that newly became attention-worthy count once. */
  getUnread(q) {
    const root = q.rootSessionId || q.sessionId
    const key = this.readScopeKey(q)
    if (!root || !key) return { key: null, boundary: null, newCount: 0, newFocus: 0, baselineEstablished: false, missingSession: true }
    const sessionKey = this.readScopeKey({ rootSessionId: root })
    let sessionBoundary = this._readMarker(sessionKey)
    // Old task:<root> is only a baseline for that same session. A legacy global device marker is never inherited.
    if (sessionBoundary === undefined) sessionBoundary = this._readMarker(`task:${root}`)
    if (sessionBoundary === undefined) { sessionBoundary = this.globalRevision; this._storeMarker(sessionKey, sessionBoundary); return { key, boundary: q.deviceId ? Math.max(sessionBoundary, this._readMarker(key) ?? 0) : sessionBoundary, newCount: 0, newFocus: 0, baselineEstablished: true } }
    if (sessionBoundary !== this._readMarker(sessionKey)) this._storeMarker(sessionKey, sessionBoundary)
    const boundary = q.deviceId ? Math.max(sessionBoundary, this._readMarker(key) ?? 0) : sessionBoundary
    const rows = this._filterScope([...this.cache.values()], { rootSessionId: root, deviceId: q.deviceId })
    let newCount = 0, newFocus = 0
    for (const r of rows) {
      if (this._unreadFor(r, 'createdOrdinal', root, sessionBoundary)) newCount++
      if (this._unreadFor(r, 'focusOrdinal', root, sessionBoundary) && isFocusRecord(r, false)) newFocus++
    }
    return { key, boundary, newCount, newFocus, baselineEstablished: false }
  }
  _effectiveUnreadBoundary(root, deviceId, sessionBoundary = undefined) {
    if (!root) return null
    let base = sessionBoundary
    if (base === undefined) base = this._readMarker(this.readScopeKey({ rootSessionId: root }))
    if (base === undefined) base = this._readMarker(`task:${root}`)
    if (base === undefined) return null
    if (!deviceId) return base
    return Math.max(base, this._readMarker(this.readScopeKey({ rootSessionId: root, deviceId })) ?? 0)
  }
  markRead(scope, upToRevision) {
    const key = typeof scope === 'string' && scope ? scope : null
    if (!key) throw new Error('missing read scope')
    const old = this._readMarker(key) ?? 0
    const boundary = Math.max(old, Math.min(this.globalRevision, Math.max(0, Math.floor(Number(upToRevision) || 0))))
    this._storeMarker(key, boundary)
    return { key, boundary }
  }

  noteTurn(root, turn, ended) {
    this.turnStates ||= new Map()
    if (!root || !Number.isInteger(turn)) return
    const key = `${root}|${turn}`
    this.turnStates.set(key, Boolean(ended))
    if (this.metaTable) return Promise.resolve().then(() => this.metaTable.put(`turn_state:${key}`, { value: { ended: Boolean(ended) } })).catch(() => {})
  }

  getSnapshot(q = {}) {
    const all = [...this.cache.values()]
    this.turnStates ||= new Map()
    const root = q.rootSessionId || q.sessionId
    const sessionScoped = this._filterScope(all, { rootSessionId: root })
    const scopedForFacets = q.deviceId ? sessionScoped.filter(r => r.deviceId === q.deviceId || (Array.isArray(r.fragments) && r.fragments.some(f => f.deviceId === q.deviceId))) : sessionScoped
    const availableDates = [...new Set(scopedForFacets.map(r => localDay(r.requestedAt || r.observedAt)).filter(Boolean))].sort().reverse()
    const unread = this.getUnread(q)
    const deltaOnly = q.deltaOnly === true
    const { rows, filtered, counts, operationOverflow } = this._query(q, { unreadBoundary: unread.boundary })
    const cmpSort = compareRowsDesc
    const total = filtered.length
    const offset = Math.max(0, Math.min(Number(q.offset) || 0, total))
    const limit = Math.max(1, Math.min(Number(q.limit) || 200, 200))
    let page = filtered
    let consumedBefore = offset
    if (typeof q.cursor === 'string' && q.cursor) {
      const p = q.cursor.split('|')
      const t = Number(p[0]), s = p[1] === '' ? -1 : Number(p[1]), id = p[2] || ''
      const key = { requestedAt: new Date(Number.isFinite(t) ? t : 0).toISOString(), startSeq: s, traceId: id, operationSeq: Number(p[3]) || 0, operationId: p[4] || '' }
      page = filtered.filter(r => cmpSort(r, key) > 0)
      consumedBefore = filtered.length - page.length
    } else if (q.refreshIds === true) {
      page = []
    } else page = filtered.slice(offset, offset + limit)
    const nextPage = page.slice(0, limit)
    const rowId = r => r.operationId || r.traceId
    const cursorOf = r => `${eventTimeMs(r).ms || 0}|${r.startSeq ?? ''}|${r.traceId}|${r.operationSeq ?? 0}|${r.operationId || ''}`
    const runtimeAnnotation = r => { try { return this.runtimeAnnotation ? this.runtimeAnnotation(r) : null } catch { return null } }
    const annotationVersion = r => Number(runtimeAnnotation(r)?.version) || 0
    const markUnread = r => { const base = { ...protectRecordForOutput(r), live: this.activeInfo(r.traceId), unread: Boolean(root) && (this._unreadFor(r, 'createdOrdinal', root) || (this._unreadFor(r, 'focusOrdinal', root) && isFocusRecord(r, false))) }; const ann = runtimeAnnotation(r); return ann ? { ...base, ai: ann.ai, aiCacheRevision: ann.version, aiAnnotationStale: Boolean(ann.stale) } : base }
    let refreshed = null, removedIds = null, headItems = null
    const revisions = q.refreshIds === true && q.knownRevisions && typeof q.knownRevisions === 'object' && !Array.isArray(q.knownRevisions) ? q.knownRevisions : null
    const knownAiRevisions = q.refreshIds === true && q.knownAiRevisions && typeof q.knownAiRevisions === 'object' && !Array.isArray(q.knownAiRevisions) ? q.knownAiRevisions : null
    if (q.refreshIds === true) {
      const known = new Set(Array.isArray(q.knownIds) ? q.knownIds.filter(x => typeof x === 'string') : [])
      const pending = new Set(Array.isArray(q.pendingIds) ? q.pendingIds.filter(x => typeof x === 'string') : [])
      const allKnown = new Set([...known, ...pending])
      // Incremental refresh: callers that supply applied revisions receive only rows actually changed.
      // Legacy callers without revisions still receive all requested known rows.
      refreshed = filtered.filter(r => { const id = rowId(r); return known.has(id) && ((!revisions || Number(revisions[id]) !== r.revision) || (knownAiRevisions && Number(knownAiRevisions[id] || 0) !== annotationVersion(r))) }).map(markUnread)
      // Explicit removals distinguish "still loaded and unchanged" (omitted incrementally) from
      // "deleted or no longer matches the applied filter" (must disappear from the loaded list).
      const present = new Set(filtered.map(rowId))
      removedIds = [...allKnown].filter(id => !present.has(id))
      if (revisions) {
        // Reconcile the whole prefix down to the oldest loaded/pending known row as one sorted window.
        // This closes gaps larger than the old 100-row head window and keeps pending rows in server order.
        let lowestKnownIndex = -1
        for (let i = 0; i < filtered.length; i++) if (allKnown.has(rowId(filtered[i]))) lowestKnownIndex = i
        if (lowestKnownIndex >= 0) headItems = filtered.slice(0, lowestKnownIndex + 1).filter(r => !known.has(rowId(r))).map(markUnread)
        else headItems = filtered.slice(0, Math.min(limit, 100)).map(markUnread)
      } else headItems = filtered.slice(0, Math.min(limit, 100)).map(markUnread)
    }
    const items = refreshed || nextPage.map(markUnread)
    const grouped = new Map()
    for (const r of filtered) {
      if (!Number.isInteger(r.turn)) continue
      const targets = Array.isArray(r.fragments) && r.fragments.length ? [...new Map(r.fragments.map(f => [f.deviceId, f])).values()] : [{ deviceId: r.deviceId || null, deviceLabel: r.deviceLabel || null }]
      for (const target of targets) {
        const key = `${r.rootSessionId || r.sourceSessionId}|${r.turn}|${target.deviceId || 'unknown'}`
        const rawState = this.turnStates.get(`${root}|${r.turn}`)
        const g = grouped.get(key) || { turn: r.turn, deviceId: target.deviceId || null, deviceLabel: target.deviceLabel || target.deviceId || '主机未识别', count: 0, ended: rawState === true, turnState: rawState === true ? 'ended' : rawState === false ? 'active' : 'unknown', startedAt: r.requestedAt || null, updatedAt: r.updatedAt || r.requestedAt || null }
        g.count++
        if ((r.updatedAt || '') > (g.updatedAt || '')) g.updatedAt = r.updatedAt
        grouped.set(key, g)
      }
    }
    const turnGroups = [...grouped.values()].sort((a,b) => b.turn - a.turn || String(a.deviceId || '').localeCompare(String(b.deviceId || ''))).map(g => { let s = null; try { s = this.runtimeTurnSummary?.(root, g) } catch {} return s ? { ...g, summary: { text: s.text, source: s.source, generatedAt: s.generatedAt } } : g })
    const turnTotalsMap = new Map()
    const totalScope = this._filterScope(all, { scope: q.scope === 'device' ? 'device' : 'task', rootSessionId: root, deviceId: q.deviceId })
    for (const r of this._expandOperations(totalScope)) {
      if (!Number.isInteger(r.turn)) continue
      const k = `${r.rootSessionId || r.sourceSessionId}|${r.turn}`
      turnTotalsMap.set(k, (turnTotalsMap.get(k) || 0) + 1)
    }
    const turnTotals = [...turnTotalsMap].map(([key, count]) => { const [rootSessionId, turn] = key.split('|'); return { rootSessionId, turn: Number(turn), count } })
    const devicesMap = new Map()
    for (const d of (this.configuredDevices || [])) devicesMap.set(d.id, { ...d, count: 0, configured: true, lastVerifiedAt: this.deviceVerification?.get(d.id) || null })
    for (const r of sessionScoped) {
      const targets = Array.isArray(r.fragments) && r.fragments.length ? [...new Map(r.fragments.filter(f => f.deviceId).map(f => [f.deviceId, f])).values()] : (r.deviceId ? [{ deviceId: r.deviceId, deviceLabel: r.deviceLabel }] : [])
      for (const hit of targets) {
        const cur = devicesMap.get(hit.deviceId) || { id: hit.deviceId, label: hit.deviceLabel || hit.deviceId, count: 0, configured: false }
        cur.count++
        if (!cur.configured) cur.label = cur.label || hit.deviceLabel || hit.deviceId
        devicesMap.set(hit.deviceId, cur)
      }
    }
    const today = localDay(isoNow())
    const scopeForToday = this._filterScope(all, { scope: q.scope === 'device' ? 'device' : 'task', rootSessionId: q.rootSessionId || q.sessionId, deviceId: q.deviceId })
    return {
      ok: true,
      generatedAt: isoNow(),
      revision: this.globalRevision,
      turnGroups,
      turnTotals,
      operationOverflow,
      items,
      removedIds,
      total,
      offset,
      limit,
      hasMore: consumedBefore + items.length < total,
      nextCursor: nextPage.length ? cursorOf(nextPage[nextPage.length - 1]) : null,
      // Incremental callers need only new/changed top rows as well; legacy callers keep the full head window.
      headItems,
      counts,
      allInScope: scopeForToday.length,
      todayCount: scopeForToday.filter(r => localDay(r.requestedAt || r.observedAt) === today).length,
      latestAt: scopeForToday.slice().sort((a,b) => Date.parse(b.observedAt) - Date.parse(a.observedAt))[0]?.requestedAt || null,
      unconfirmedTargetCount: rows.filter(r => !r.deviceId).length,
      availableDates,
      devices: [...devicesMap.values()].sort((a,b) => a.label.localeCompare(b.label)),
      coverage: this.coverage(),
      retention: { ...this.retentionInfo(), clearedAt: this.meta.clearedAt || null },
      asOfRevision: this.globalRevision,
      activeCount: scopedForFacets.filter(r => this.active.has(r.traceId)).length,
      unread,
    }
  }

  /**
   * Freeze exactly the records matching the applied query at the confirmed revision. No unread side effects.
   * Raw clones never leave the Host; RPC pages pass them through the explicit readout whitelist.
   */
  beginReadout(q = {}, { upToOrdinal = null, expectedRevision = null } = {}) {
    const nowMs = Date.now()
    if (expectedRevision !== null && expectedRevision !== undefined && Number(expectedRevision) !== this.globalRevision) throw Object.assign(new Error('List version changed; refresh before export'), { code: 'readout-stale' })
    for (const [k, v] of this.readoutSnapshots) if (nowMs - v.createdAt > 60_000) this.readoutSnapshots.delete(k)
    if (this.readoutSnapshots.size >= 4) throw Object.assign(new Error('too many readout snapshots; finish or retry'), { code: 'readout-busy' })
    const boundary = q.deltaOnly ? (Number.isFinite(Number(q.unreadBoundary)) ? Number(q.unreadBoundary) : this._readMarker(this.readScopeKey(q))) : null
    const upTo = Number.isInteger(upToOrdinal) && upToOrdinal >= 0 ? upToOrdinal : null
    const result = this._query(q, { unreadBoundary: boundary, upToOrdinal: upTo })
    const token = `readout_${nowMs}_${++readoutSequence}`
    const rows = result.filtered.map(r => protectRecordForOutput(JSON.parse(JSON.stringify(r))))
    this.readoutSnapshots.set(token, { rows, createdAt: nowMs, revision: this.globalRevision })
    return { token, total: rows.length, counts: result.counts, asOfRevision: this.globalRevision, upToOrdinal: upTo, expectedRevision, pageSize: 100, expiresAt: new Date(nowMs + 60_000).toISOString() }
  }
  readReadoutPage({ token, offset = 0, limit = 100 } = {}) {
    const snap = typeof token === 'string' ? this.readoutSnapshots.get(token) : null
    if (!snap) throw Object.assign(new Error('readout snapshot expired or missing; refresh and retry'), { code: 'readout-expired' })
    if (Date.now() - snap.createdAt > 60_000) { this.readoutSnapshots.delete(token); throw Object.assign(new Error('readout snapshot expired; refresh and retry'), { code: 'readout-expired' }) }
    const off = Number(offset), lim = Math.min(200, Math.max(1, Math.floor(Number(limit) || 100)))
    if (!Number.isInteger(off) || off < 0 || off > snap.rows.length) throw Object.assign(new Error('invalid readout offset'), { code: 'bad-readout-page' })
    const rows = snap.rows.slice(off, off + lim)
    return { token, offset: off, total: snap.rows.length, revision: snap.revision, rows, nextOffset: off + rows.length < snap.rows.length ? off + rows.length : null }
  }
  finishReadout(token) { if (typeof token === 'string') this.readoutSnapshots.delete(token); return { finished: true } }

  async dispose() {
    if (this.retryTimer) { clearTimeout(this.retryTimer); this.retryTimer = null }
    if (this.recoveryTimer) { clearTimeout(this.recoveryTimer); this.recoveryTimer = null }
    await Promise.race([Promise.allSettled([...this.chains.values(), ...this.inflightWrites]), delay(1600).then(() => {})])
    // One last best-effort write of any dirty current records.
    if (this.table && this.failedIds.size && !this.halted) {
      const finalRetry = this._retryFailed()
      await Promise.race([finalRetry, delay(800).then(() => {})])
    }
    this.stopped = true
    this.readoutSnapshots.clear()
  }
}

export { TERMINAL, RULE_VERSION, safeResultSummary, redactText }
