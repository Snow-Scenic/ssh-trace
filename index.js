/** SSH Trace Host half: persistent trace service, passive observers, owner-only tools and RPC. */
import { performance } from 'node:perf_hooks'
import { z } from 'zod'
import { sshTraceDomainSpec, TraceRecordSchema, makeTraceId } from './lib/schema.js'
import { TraceService, isFocusRecord } from './lib/service.js'
import { TraceObserver } from './lib/observer.js'
import { AiController, createHostLlmAdapter } from './lib/ai.js'
import { classifyCommand, redactText, redactCommand, safeResultSummary, RULE_VERSION, MAX_OUTPUT_BYTES } from './lib/policy.js'
import { projectRecord, CLIPBOARD_LIMIT_BYTES } from './lib/readout.js'
import { createHistorySearchDefinition, HISTORY_TOOL_NAME } from './lib/history-search.js'
import { createAnnotateDefinition, ANNOTATE_TOOL_NAME } from './lib/annotate.js'
import { TurnSummaryController, TURN_EVIDENCE_TOOL, TURN_ANNOTATE_TOOL } from './lib/turn-summary.js'
import { DSH_ENGINE_RANGE, assessCompatibility, publicCompatibility, runtimeVersionFrom, installedRuntimeVersion, openStorageDomain } from './lib/compatibility.js'

export const name = 'ssh-trace'
// Core recording must still activate when optional tool/RPC/reminder surfaces are absent.
export const inject = []

const CHANNEL = '/ssh-trace'
const iso = () => new Date().toISOString()
function sanitizeQuery(q) {
  const allowedFilter = new Set(['all', 'focus', 'delete', 'modify', 'failure', 'query', 'create', 'system'])
  return {
    scope: q.scope === 'device' ? 'device' : 'task', rootSessionId: typeof q.rootSessionId === 'string' ? q.rootSessionId.slice(0, 160) : null,
    taskRootId: typeof q.taskRootId === 'string' ? q.taskRootId.slice(0, 160) : null,
    deviceId: typeof q.deviceId === 'string' ? q.deviceId.slice(0, 100) : null,
    date: typeof q.date === 'string' && /^\d{4}-\d\d-\d\d$/.test(q.date) ? q.date : null,
    view: q.view === 'operations' ? 'operations' : 'calls',
    traceId: typeof q.traceId === 'string' && /^tr_[a-z0-9_]{1,90}$/i.test(q.traceId) ? q.traceId.slice(0, 100) : null,
    operationId: typeof q.operationId === 'string' && /^tr_[a-z0-9_:.-]{1,140}$/i.test(q.operationId) ? q.operationId.slice(0, 150) : null,
    startMs: typeof q.startMs === 'number' && Number.isFinite(q.startMs) ? q.startMs : null, endMs: typeof q.endMs === 'number' && Number.isFinite(q.endMs) ? q.endMs : null,
    search: typeof q.search === 'string' ? q.search.slice(0, 120) : '',
    filter: allowedFilter.has(q.filter) ? q.filter : 'all', includeUnknownScripts: q.includeUnknownScripts === true,
    unconfirmedOnly: q.unconfirmedOnly === true, deltaOnly: q.deltaOnly === true, refreshIds: q.refreshIds === true,
    cursor: typeof q.cursor === 'string' ? q.cursor.slice(0, 160) : null,
    knownIds: Array.isArray(q.knownIds) ? q.knownIds.filter(x => typeof x === 'string').slice(0, 200000).map(x => x.slice(0, 100)) : [],
    pendingIds: Array.isArray(q.pendingIds) ? q.pendingIds.filter(x => typeof x === 'string').slice(0, 200000).map(x => x.slice(0, 100)) : [],
    knownRevisions: q.knownRevisions && typeof q.knownRevisions === 'object' && !Array.isArray(q.knownRevisions) ? Object.fromEntries(Object.entries(q.knownRevisions).slice(0, 200000).filter(([k,v]) => typeof k === 'string' && k.length <= 100 && Number.isInteger(v) && v >= 0).map(([k,v]) => [k, v])) : null,
    knownAiRevisions: q.knownAiRevisions && typeof q.knownAiRevisions === 'object' && !Array.isArray(q.knownAiRevisions) ? Object.fromEntries(Object.entries(q.knownAiRevisions).slice(0, 200000).filter(([k,v]) => typeof k === 'string' && k.length <= 100 && Number.isInteger(v) && v >= 0).map(([k,v]) => [k, v])) : null,
    offset: Math.max(0, Math.min(100000, Number(q.offset) || 0)), limit: Math.max(1, Math.min(200, Number(q.limit) || 200)),
  }
}

async function registerProjection(ctx, logger) {
  const sp = ctx.get?.('sessionProjections')
  if (!sp || typeof sp.register !== 'function') return null
  const stateSchema = z.object({
    inherited: z.number().int().nonnegative(), calls: z.number().int().nonnegative(),
    results: z.number().int().nonnegative(), ptcStarts: z.number().int().nonnegative(),
    ptcResults: z.number().int().nonnegative(), lastSeq: z.number().int().nonnegative().nullable(),
  })
  const viewSchema = z.object({
    calls: z.number().int().nonnegative(), results: z.number().int().nonnegative(),
    ptcStarts: z.number().int().nonnegative(), ptcResults: z.number().int().nonnegative(),
    lastSeq: z.number().int().nonnegative().nullable(),
  })
  const views = new WeakMap()
  try {
    return await sp.register({
      key: 'sshTrace',
      stateSchema,
      stateVersion: 1,
      init(_header, inheritedEventCount) {
        return { inherited: Math.max(0, Number(inheritedEventCount) || 0), calls: 0, results: 0, ptcStarts: 0, ptcResults: 0, lastSeq: null }
      },
      apply(state, event) {
        if (!event || !Number.isInteger(event.seq) || event.seq < state.inherited) return state
        const type = event.type
        if (!['tool/call', 'tool/result', 'tool/ptc-dispatch-start', 'tool/ptc-dispatch'].includes(type)) return state
        return {
          ...state,
          lastSeq: event.seq,
          calls: state.calls + (type === 'tool/call' ? 1 : 0),
          results: state.results + (type === 'tool/result' ? 1 : 0),
          ptcStarts: state.ptcStarts + (type === 'tool/ptc-dispatch-start' ? 1 : 0),
          ptcResults: state.ptcResults + (type === 'tool/ptc-dispatch' ? 1 : 0),
        }
      },
      wire: {
        viewSchema,
        summary: false,
        view(state) {
          let v = views.get(state)
          if (!v) { v = { calls: state.calls, results: state.results, ptcStarts: state.ptcStarts, ptcResults: state.ptcResults, lastSeq: state.lastSeq }; views.set(state, v) }
          return v
        },
      },
    })
  } catch (error) {
    logger?.warn?.(`[ssh-trace] session projection unavailable: ${error?.message || error}`)
    return null
  }
}

export async function apply(ctx, config = {}) {
  const logger = ctx.logger || console
  // A hot-reloaded module gets a fresh closure. Ask the preceding same-process activation to release its
  // subscriptions and storage handle before this one opens anything; Cordis cleanup remains idempotent too.
  const LEASE_KEY = Symbol.for('@local/dsh-ssh-trace/host-activation')
  try { if (typeof globalThis[LEASE_KEY] === 'function') await globalThis[LEASE_KEY]() } catch (error) { logger.warn?.(`[ssh-trace] previous activation cleanup deferred: ${error?.message || error}`) }
  const detectedVersion = runtimeVersionFrom(ctx)
  const compatState = { hostVersion: detectedVersion === 'unknown' ? installedRuntimeVersion() : detectedVersion, storageAvailable: false, storageError: null, tools: {}, toolErrors: {}, reminderAvailable: false, reminderError: null, projectionAvailable: false, projectionError: null, now: () => Date.now() }
  let domain = null
  let storageDomain = null
  try {
    storageDomain = ctx.get?.('storageDomain')
    if (storageDomain && typeof storageDomain.open === 'function') {
      const opened = await openStorageDomain(storageDomain, sshTraceDomainSpec)
      domain = opened.domain
      compatState.storageAvailable = Boolean(domain)
      if (!domain) { compatState.storageError = opened.reason; logger.warn?.(`[ssh-trace] storage unavailable; records stay memory-only: ${opened.reason}`) }
    } else { compatState.storageError = 'storageDomain.open 不可用'; logger.warn?.('[ssh-trace] storageDomain is not mounted; records will be memory-only and marked degraded') }
  } catch (error) {
    compatState.storageError = String(error?.message || error).slice(0, 180)
    logger.warn?.(`[ssh-trace] cannot open ssh_trace domain: ${error?.message || error}`)
    domain = null
  }
  const service = new TraceService({ domain, config, logger })
  service.reopenStorage = async () => {
    if (!storageDomain || typeof storageDomain.open !== 'function') throw new Error('storageDomain.open is unavailable')
    const previous = service.domain
    if (previous && typeof previous.close === 'function') await previous.close()
    return await storageDomain.open(sshTraceDomainSpec)
  }
  // P1.3: observer only. Profiles/credentials are never read; old records retain their device metadata.
  service.configHasProfiles = false
  service.deviceVerification = new Map()
  service.configuredDevices = []
  await service.reconcileInterrupted()
  try { await service.enforceRetention() } catch (error) { logger.warn?.(`[ssh-trace] retention cleanup deferred: ${error?.message || error}`) }
  const ai = new AiController({ service, config: { ...(config.ai || {}), defaultAutoEnabled: true }, logger, adapter: createHostLlmAdapter(ctx, logger) })
  service.runtimeAnnotation = r => ai.annotationFor(r)

  const observer = new TraceObserver(ctx, service, config, logger)
  observer.ownToolNames = new Set([HISTORY_TOOL_NAME, ANNOTATE_TOOL_NAME, TURN_EVIDENCE_TOOL, TURN_ANNOTATE_TOOL])
  const stopObserver = observer.start()
  const turnSummary = new TurnSummaryController({ ctx, service, observer, ai, logger })
  ai.onAiDisabled = taskId => turnSummary.clearTaskMemory(taskId)
  service.runtimeAnnotation = r => r.operationId ? turnSummary.operationAnnotation(r) : ai.annotationFor(r)
  service.runtimeTurnSummary = (root, group) => turnSummary.forGroup(root, group.turn, group.deviceId)
  let stopPreStep = null
  if (typeof ctx.on === 'function') {
    try { const d = ctx.on('agent/pre-step', (payload, next) => turnSummary.preStep(payload, next), { prepend: true }); if (typeof d === 'function') { stopPreStep = d; compatState.reminderAvailable = true } else { turnSummary.reminderUnsupported = true; compatState.reminderError = 'agent/pre-step returned no disposer' } }
    catch (error) { turnSummary.reminderUnsupported = true; compatState.reminderError = String(error?.message || error).slice(0, 180); logger.warn?.(`[ssh-trace] reminder hook unavailable: ${error?.message || error}`) }
  } else { turnSummary.reminderUnsupported = true; compatState.reminderError = 'ctx.on unavailable' }
  service.observerGaps = observer.gaps
  const projection = await registerProjection(ctx, logger)
  compatState.projectionAvailable = Boolean(projection)
  if (!projection) compatState.projectionError = 'sessionProjections.register 不可用或注册失败'

  let released = false, rpcRegistered = false, detachTools = null
  const refreshCapabilities = () => {
    const available = Boolean(compatState.reminderAvailable && compatState.tools.evidence && compatState.tools.turnAnnotate)
    ai.setCapability({
      available,
      reason: available ? null : !compatState.reminderAvailable
        ? (compatState.reminderError || 'agent/pre-step unavailable') : 'AI evidence/annotate tool unavailable',
    })
    service.compatibility = assessCompatibility(ctx, { ...compatState, observerChannels: observer.channels, rpcAvailable: rpcRegistered })
  }

  // A packaged plugin can activate before the host's registry. Keep storage and observation
  // independent, but give each tools provider its own registrations and cleanup scope.
  const attachTools = scope => {
    if (released) return
    const registry = scope.get?.('tools') ?? scope.tools
    if (typeof registry?.register !== 'function') return
    detachTools?.()
    const disposers = []
    compatState.tools = {}
    compatState.toolErrors = {}
    delete compatState.toolsError
    const dispose = () => {
      if (detachTools !== dispose) return
      detachTools = null
      compatState.tools = {}
      compatState.toolErrors = {}
      for (const fn of disposers.splice(0)) {
        try { fn() } catch { logger.warn?.('[ssh-trace] tool cleanup failed') }
      }
      if (!released) refreshCapabilities()
    }
    detachTools = dispose
    scope.effect(() => dispose, 'ssh-trace: optional tools')
    const factories = {
      historySearch: () => createHistorySearchDefinition(ctx, service, logger).definition,
      manualAnnotate: () => createAnnotateDefinition(ctx, service, ai, logger).definition,
      evidence: () => turnSummary.definitionEvidence(),
      turnAnnotate: () => turnSummary.definitionAnnotate(),
    }
    for (const [key, factory] of Object.entries(factories)) {
      try {
        const unregister = registry.register(factory())
        if (typeof unregister === 'function') disposers.push(unregister)
        compatState.tools[key] = true
      } catch (error) {
        compatState.tools[key] = false
        compatState.toolErrors[key] = String(error?.message || error).slice(0, 180)
        logger.warn?.(`[ssh-trace] optional tool ${key} unavailable`)
      }
    }
    refreshCapabilities()
  }
  refreshCapabilities()
  try {
    if (typeof ctx.inject === 'function') ctx.inject(['tools'], attachTools)
    else attachTools(ctx)
  } catch {
    compatState.toolsError = 'tools service unavailable'
    refreshCapabilities()
  }
  const registerRpc = () => ctx.inject(['connection'], (scope) => {
    try {
      if (typeof scope.connection?.rpc?.handle !== 'function') throw new Error('connection.rpc.handle unavailable')
      scope.connection.rpc.handle(CHANNEL, async (method, payload, _signal, peer) => {
        if (peer?.principal?.kind !== 'owner') return { ok: false, error: { code: 'ssh-trace/forbidden', message: 'Owner access is required', details: {} } }
        try {
          if (method === 'getSnapshot') {
            if (payload !== undefined && (payload === null || typeof payload !== 'object' || Array.isArray(payload))) return { ok: false, error: { code: 'ssh-trace/bad-request', message: 'Invalid query', details: {} } }
            const q = payload || {}
            const clean = sanitizeQuery(q)
            const value = service.getSnapshot(clean)
            value.ai = ai.statusFor(clean.rootSessionId || clean.taskRootId || 'global')
            value.historyQueryEnabled = service.historyQueryEnabled
            value.compatibility = publicCompatibility(service.compatibility)
            let sessions = null, agents = null
            try { sessions = ctx.get('sessions') || null; agents = ctx.get('agents') || null } catch {}
            if (sessions || agents) {
              const exists = (sid) => { try { if (sessions?.get?.(sid)) return true } catch {} try { if (agents?.get?.(sid)) return true } catch {} return false }
              for (const r of [...value.items, ...(value.headItems || [])]) {
                if (r.sourceSessionId) r.sourceAvailable = exists(r.sourceSessionId)
              }
            }
            return { ok: true, value }
          }
          if (method === 'setAi') {
            const rootSessionId = typeof payload?.rootSessionId === 'string' ? payload.rootSessionId.slice(0, 160) : ''
            if (!rootSessionId || typeof payload?.enabled !== 'boolean') return { ok: false, error: { code: 'ssh-trace/bad-request', message: 'Invalid AI switch request', details: {} } }
            try { return { ok: true, value: await ai.setEnabled(rootSessionId, payload.enabled) } }
            catch (error) { return { ok: false, error: { code: 'ssh-trace/ai-unavailable', message: redactText(String(error?.message || 'AI unavailable'), 240).text, details: {} } } }
          }
          if (method === 'markRead') {
            if (typeof payload?.key !== 'string' || !Number.isFinite(Number(payload?.upToRevision))) return { ok: false, error: { code: 'ssh-trace/bad-request', message: 'Invalid read marker', details: {} } }
            try { return { ok: true, value: service.markRead(payload.key, Number(payload.upToRevision)) } }
            catch { return { ok: false, error: { code: 'ssh-trace/read-marker', message: 'Could not save read position', details: {} } } }
          }
          if (method === 'clearHistory') {
            if (payload?.confirm !== true) return { ok: false, error: { code: 'ssh-trace/confirm-required', message: 'confirm=true is required', details: {} } }
            return { ok: true, value: await service.clearHistory({ confirm: true }) }
          }
          if (method === 'claimHelpHint') return { ok: true, value: await service.claimHelpHint() }
          if (method === 'previewRetention') {
            return { ok: true, value: service.previewRetention(Number(payload?.days)) }
          }
          if (method === 'updateRetention') {
            try { return { ok: true, value: await service.updateRetention({ days: Number(payload?.days), confirm: payload?.confirm === true }) } }
            catch (error) { return { ok: false, error: { code: 'ssh-trace/retention', message: redactText(String(error?.message || 'retention update failed'), 220).text, details: {} } } }
          }
          if (method === 'setHistoryQuery') {
            if (typeof payload?.enabled !== 'boolean') return { ok: false, error: { code: 'ssh-trace/bad-request', message: 'enabled boolean required', details: {} } }
            return { ok: true, value: await service.setHistoryQueryEnabled(payload.enabled) }
          }
          if (method === 'beginReadout') {
            const query = sanitizeQuery(payload?.query || {})
            if (query.deltaOnly && Number.isFinite(Number(payload?.unreadBoundary))) query.unreadBoundary = Number(payload.unreadBoundary)
            const upTo = Number.isInteger(payload?.upToOrdinal) && payload.upToOrdinal >= 0 ? payload.upToOrdinal : null
            const value = service.beginReadout(query, { upToOrdinal: upTo, expectedRevision: Number.isFinite(Number(payload?.expectedRevision)) ? Number(payload.expectedRevision) : null })
            value.clipboardLimitBytes = CLIPBOARD_LIMIT_BYTES
            return { ok: true, value }
          }
          if (method === 'readReadoutPage') {
            const p = service.readReadoutPage({ token: payload?.token, offset: Number(payload?.offset) || 0, limit: Number(payload?.limit) || 100 })
            const offset = Number.isFinite(Number(payload?.timezoneOffsetMinutes)) ? Number(payload.timezoneOffsetMinutes) : new Date().getTimezoneOffset()
            return { ok: true, value: { ...p, rows: p.rows.map(r => projectRecord(r, offset)) } }
          }
          if (method === 'finishReadout') return { ok: true, value: service.finishReadout(payload?.token) }
          return { ok: false, error: { code: 'ssh-trace/unknown-method', message: 'Unknown method', details: {} } }
        } catch (error) {
          const known = ['bad-range','readout-expired','readout-busy','bad-readout-page','readout-stale']
          return { ok: false, error: { code: known.includes(error?.code) ? `ssh-trace/${error.code}` : 'ssh-trace/internal', message: known.includes(error?.code) ? String(error.message) : 'SSH Trace could not complete the request', details: {} } }
        }
      })
      rpcRegistered = true
      refreshCapabilities()
    } catch (error) { compatState.rpcError = String(error?.message || error).slice(0, 180); logger.warn?.(`[ssh-trace] cannot register RPC: ${error?.message || error}`) }
  })
  try { if (typeof ctx.inject !== 'function') throw new Error('ctx.inject unavailable'); registerRpc() } catch (error) { compatState.rpcError = String(error?.message || error).slice(0, 180); logger.warn?.(`[ssh-trace] cannot register RPC: ${error?.message || error}`) }
  refreshCapabilities()
  const release = async () => {
    if (released) return
    released = true
    try { turnSummary.dispose() } catch {}
    try { stopPreStep?.() } catch {}
    try { ai.dispose() } catch {}
    try { stopObserver?.() } catch {}
    detachTools?.()
    try { await projection?.dispose?.() } catch {}
    try { await service.dispose() } catch {}
    if (service.domain) {
      try { await Promise.race([service.domain.close(), new Promise(resolve => setTimeout(resolve, 2000))]) } catch {}
    }
  }
  ctx.effect(() => release, 'ssh-trace: lifecycle')
  globalThis[LEASE_KEY] = release
  // Cordis treats non-null apply return values as effects; async plugin activation returns void.
  return undefined
}

export const __testing = { isFocusRecord, TraceRecordSchema, assessCompatibility, sanitizeQuery }
