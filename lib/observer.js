import { performance } from 'node:perf_hooks'
import { classifyCommand, redactCommand, redactText, projectObservedCommand, summarizeAction, summarizeToolArgs, isExternalCandidate, externalExecutionText, extractSshRemoteCommands, splitVisibleOperations, safeResultSummary, lexShell, RULE_VERSION } from './policy.js'
import { makeTraceId, makeTraceIdForSeq, emptyRecord, MAX_OPERATIONS_PER_TRACE } from './schema.js'

const iso = (ms = Date.now()) => new Date(ms).toISOString()
function isSshExecHost(host) { if (!host?.id) return false; return [host.kind, host.type, host.transport, host.protocol, host.name, host.id].some(v => typeof v === 'string' && /(^|[^a-z])ssh([^a-z]|$)|ssh[-_:]/i.test(v)) }
function sshLocalInfo(mode) {
  if (mode === 'version') return { command:'ssh -V', label:'本地 OpenSSH 版本查询（-V）', evidence:'本地 OpenSSH 版本查询；不建立连接，不执行远端命令' }
  if (mode === 'query') return { command:'ssh -Q', label:'本地 OpenSSH 算法查询（-Q）', evidence:'本地 OpenSSH 算法查询；不建立连接，不执行远端命令' }
  return { command:'ssh -G', label:'本地 OpenSSH 配置查询（-G）', evidence:'本地 OpenSSH 配置查询；不建立连接，不执行远端命令' }
}
function observedParts(text) {
  const s = String(text || '')
  const ports = [...s.matchAll(/\b(?:ssh|scp|sftp|pscp)(?:\.exe)?\b[^\n;|&]*?\s-(?:p|P)\s*(\d+)\b/gi)].map(m => m[1])
  const parsed = extractSshRemoteCommands(s)
  if (parsed.some(x => x.destination || x.local)) return parsed.filter(x => x.destination || x.local).map((x, i) => ({
    destination: x.local ? null : x.destination, remote: x.remote || '',
    port: x.local ? null : (x.port || (ports.length === parsed.length ? ports[i] : null)),
    local: Boolean(x.local), localMode: x.localMode || null,
  }))
  const m = /(?:^|\s)(?:[\w.-]+@)?([A-Za-z0-9_.-]+):[^\s'"]+/.exec(s)
  return m ? [{ destination: m[0].trim().split(':')[0], remote: '', port: ports[0] || null, local: false, localMode: null }] : []
}
function targetFields(destination, port) {
  if (!destination) return { deviceId: null, deviceLabel: null, deviceSource: 'unknown' }
  const m = /^(?:([^@]+)@)?(\[[^\]]+\]|[^:]+)(?::(\d+))?$/.exec(destination)
  const host = m ? m[2] : destination, p = port || (m && m[3]) || null
  return { deviceId: `observed-host:${host}${p ? ':' + p : ''}`, deviceLabel: destination, deviceSource: 'unknown', host, username: m ? (m[1] || null) : null }
}
const short = (id) => String(id || '').slice(0, 12)
function canonicalWorkspace(cwd) {
  if (typeof cwd !== 'string' || !cwd.trim()) return null
  const p = cwd.trim().replace(/\\/g, '/').replace(/\/+$/, '')
  return /^[A-Za-z]:\//.test(p) ? p.toLowerCase() : p
}

function toolPurpose(args) { const raw = typeof args?.description === 'string' ? args.description.trim() : ''; if (!raw) return null; return redactText(raw, 160).text || null }
function parseArgs(value) {
  if (value && typeof value === 'object') return value
  if (typeof value === 'string') {
    try { return JSON.parse(value) } catch { return { raw: value } }
  }
  return {}
}

function toolClassification(name, args) {
  const n = String(name || '').toLowerCase()
  const raw = args && typeof args === 'object' ? args : {}
  if (typeof raw.command === 'string') return { ...classifyCommand(raw.command), rawCommand: raw.command }
  if (['bash', 'pwsh', 'powershell', 'shell', 'terminal', 'terminal_send'].includes(n) && typeof raw.input === 'string') {
    return { ...classifyCommand(raw.input), rawCommand: raw.input }
  }
  if (n === 'read' || n === 'glob' || n === 'grep' || n.includes('search')) {
    return { primary: 'query', tags: ['query'], internalUnknown: false, evidence: [`远程只读类工具 ${name}`], ruleVersion: RULE_VERSION }
  }
  if (n === 'delete' || n.includes('delete') || n.includes('remove')) {
    return { primary: 'delete', tags: ['delete'], internalUnknown: false, evidence: [`远程工具 ${name} 声明删除类操作`], ruleVersion: RULE_VERSION }
  }
  if (n === 'write' || n === 'edit' || n === 'apply_patch' || n.includes('write') || n.includes('edit')) {
    return { primary: 'modify', tags: ['modify'], internalUnknown: false, evidence: [`远程工具 ${name} 可能新增或覆盖文件`], ruleVersion: RULE_VERSION }
  }
  if (['move', 'rename', 'copy'].some(x => n.includes(x))) {
    return { primary: 'modify', tags: ['modify'], internalUnknown: false, evidence: [`远程工具 ${name} 可能移动或复制内容`], ruleVersion: RULE_VERSION }
  }
  return { primary: 'run', tags: ['run'], internalUnknown: true, evidence: [`原生远程工具 ${name}，内部影响未判定`], ruleVersion: RULE_VERSION }
}

/** Observer-only adapter. It never changes arguments, policy, signals, or tool results. */
export class TraceObserver {
  constructor(ctx, service, config, logger = console) {
    this.ctx = ctx
    this.service = service
    this.config = config
    this.logger = logger
    this.disposers = []
    this.metrics = new Map()
    this.pendingRecords = new Map()
    this.aliases = new Map()
    this.gaps = []
    this.channels = {}
    this.terminals = new Map()
    this.turns = new Map()
    this.ownToolNames = new Set(['ssh_exec'])
  }

  start() {
    const ctx = this.ctx
    const register = (name, fn, opts) => {
      try {
        if (typeof ctx?.on !== 'function') throw new Error('ctx.on unavailable')
        const d = ctx.on(name, fn, opts || { global: true })
        if (typeof d === 'function') { this.disposers.push(d); this.channels[name] = { available: true } }
        else { this.channels[name] = { available: false, reason: 'subscription returned no disposer' }; if (!this.gaps.includes(name)) this.gaps.push(name) }
      } catch (error) {
        this.channels[name] = { available: false, reason: String(error?.message || error).slice(0, 160) }
        if (!this.gaps.includes(name)) this.gaps.push(name)
        this.logger?.warn?.(`[ssh-trace] cannot observe ${name}: ${error?.message || error}`)
      }
    }
    register('tools/pre-execute', (exec, next) => {
      try { this.onPreExecute(exec) } catch (error) { this.noteObserverError('pre-execute', error) }
      return next()
    }, { global: true })
    register('tools/execute', (exec, next) => {
      const pending = next()
      try { this.onDispatch(exec) } catch (error) { this.noteObserverError('execute', error) }
      return pending
    }, { global: true })
    register('tools/result', (exec, result) => {
      try { this.onResult(exec, result) } catch (error) { this.noteObserverError('result', error) }
    }, { global: true })
    register('session/event', (session, event) => {
      try { this.onSessionEvent(session, event) } catch (error) { this.noteObserverError('session-event', error) }
    }, { global: true })
    return () => this.dispose()
  }

  noteObserverError(where, error) {
    if (!this.gaps.includes(where)) this.gaps.push(where)
    this.logger?.warn?.(`[ssh-trace] observer ${where} failed: ${error?.message || error}`)
  }

  dispose() {
    for (const d of this.disposers.splice(0)) { try { d() } catch {} }
    this.metrics.clear()
    this.pendingRecords.clear()
    this.aliases.clear()
    this.terminals.clear()
    this.turns.clear()
  }

  agentInfo(agent) {
    const id = agent?.id ?? agent?.session?.id ?? null
    const header = agent?.session?.header
    const parentSessionId = header?.parentSession ?? null
    let rootSessionId = id
    let agentLabel = parentSessionId ? `子代理 ${short(id)}` : (id ? '主代理' : null)
    let parentName = null
    try {
      if (agent && this.ctx.subagents?.rootOf) {
        const root = this.ctx.subagents.rootOf(agent)
        if (root?.id) rootSessionId = root.id
      }
      if (agent && this.ctx.subagents?.namesOf) {
        const names = this.ctx.subagents.namesOf(agent)
        if (typeof names?.self === 'string') {
          if (names.self === 'lead') agentLabel = '主代理'
          else agentLabel = `子代理 ${names.self}`
        }
        parentName = names?.parent ?? null
      }
    } catch {
      // A local subagent can be observed before the subagent service has registered its tree.
      if (parentSessionId && rootSessionId === id) {
        let cursor = parentSessionId
        for (let i = 0; i < 16 && cursor; i++) {
          rootSessionId = cursor
          let p = null
          try { p = this.ctx.sessions?.get?.(cursor)?.header?.parentSession ?? this.ctx.agents?.get?.(cursor)?.session?.header?.parentSession ?? null } catch {}
          if (!p) break
          cursor = p
        }
      }
    }
    return { sessionId: id, rootSessionId, parentSessionId, agentId: id, agentLabel, parentName, inherited: Boolean(header?.isSeeded), workspaceId: canonicalWorkspace(header?.cwd) }
  }

  sessionAgentInfo(session) {
    let agent = null
    try { agent = this.ctx.agents?.get?.(session.id ?? session.header?.id) || null } catch {}
    if (agent) return this.agentInfo(agent)
    const id = session.id ?? session.header?.id ?? null
    const header = session.header
    const parent = header?.parentSession ?? null
    return { sessionId: id, rootSessionId: parent || id, parentSessionId: parent, agentId: id, agentLabel: parent ? `子代理 ${short(id)}` : '主代理', parentName: null, inherited: Boolean(header?.isSeeded), workspaceId: canonicalWorkspace(header?.cwd) }
  }

  isOwnDirect(exec) {
    return exec?.name === 'ssh_exec' && this.ownToolNames.has(exec.name)
  }

  traceIdFor(sessionId, callId) {
    const key = `${sessionId ?? ''}\u0000${callId}`
    return this.aliases.get(key) || makeTraceId(sessionId, callId)
  }

  externalRecord(exec, phase, atMs) {
    const args = parseArgs(exec.arguments)
    const hit = isExternalCandidate(exec.name, args)
    if (!hit) return null
    const info = this.agentInfo(exec.agent)
    const text = externalExecutionText(exec.name, args) || hit.displayText || summarizeToolArgs(args)
    const red = projectObservedCommand(text)
    if (red.bodyOmitted) hit.classification = { ...hit.classification, primary: 'modify', tags: [...new Set([...(hit.classification.tags || []), 'modify'])], evidence: [...(hit.classification.evidence || []), '识别到显式写入正文，内容已省略；最终文件变化仍以回执为准'] }
    const traceId = this.traceIdFor(info.sessionId, String(exec.callId))
    const port=(/\s-(?:p|P)(?:\s+)?(\d+)\b/.exec(text)||[])[1]||null
    const parts=observedParts(text)
    const firstRemote=parts.find(x => x.destination)
    const firstTarget=targetFields(firstRemote?.destination,firstRemote?.port||port)
    const turnInfo=this.turns.get(info.rootSessionId || info.sessionId) || null
    const multiFragments=parts.map(x=>{
      const t=targetFields(x.destination,x.port||port)
      if (x.local) {
        const l=sshLocalInfo(x.localMode)
        return { ...t, summary:l.command, summaryTruncated:false, primary:'query', tags:['query'], evidence:[l.evidence], confidence:hit.confidence, localQuery:true, localMode:x.localMode }
      }
      const c=classifyCommand(x.remote || red.text); return { ...t, summary:projectObservedCommand(x.remote || red.text).text, summaryTruncated:red.truncated, primary:c.primary,tags:c.tags,evidence:c.evidence.map(e=>projectObservedCommand(e).text),confidence:hit.confidence }
    })
    const candidates = []
    let ordinal = 0
    for (const piece of parts) {
      const t = targetFields(piece.destination, piece.port || port)
      if (piece.local) {
        const l=sshLocalInfo(piece.localMode)
        candidates.push({ ordinal: ordinal++, ...t, summary: l.command, summaryTruncated:false, primary:'query', tags:['query'], conditional:false, support:'visible-text', evidence:[l.evidence], ruleVersion:RULE_VERSION, contextUnknown:false, localQuery:true, localMode:piece.localMode })
        continue
      }
      const parsedProjection = projectObservedCommand(piece.remote || red.text)
      if (red.bodyOmitted && !parsedProjection.bodyOmitted) {
        candidates.push({ ordinal: ordinal++, ...t, summary: red.text, summaryTruncated: red.truncated, primary: 'modify', tags: ['modify'], conditional: false, support: 'visible-text-safe-fallback', evidence: ['写入正文已在安全投影中省略；回执不足以逐项确认'], ruleVersion: RULE_VERSION, contextUnknown: true })
        continue
      }
      const safeWhole = projectObservedCommand(piece.remote || red.text)
      const heredoc = /<<-?\s*['"]?[A-Za-z_][A-Za-z0-9_]*/.test(piece.remote || '')
      const partsVisible = heredoc ? [{ text: safeWhole.text, conditional: false }] : splitVisibleOperations(piece.remote)
      let pathContextUnknown = false
      for (const part of partsVisible) {
        const raw = part.text, projected = projectObservedCommand(raw)
        const c = heredoc ? { primary: 'modify', tags: ['modify'], evidence: ['识别到可见 here-document 文件写入；正文已省略，最终变化以回执为准'] } : classifyCommand(raw)
        const tags = projected.bodyOmitted ? [...new Set([...(c.tags || []), 'modify'])] : c.tags
        const primary = projected.bodyOmitted ? 'modify' : c.primary
        candidates.push({ ordinal: ordinal++, ...t, summary: projected.text, summaryTruncated: projected.truncated, primary, tags, conditional: part.conditional, support: 'visible-text', evidence: c.evidence.map(e => projectObservedCommand(e).text), ruleVersion: RULE_VERSION, contextUnknown: pathContextUnknown })
        let changesContext = heredoc || projected.bodyOmitted
        if (!changesContext) { try { const seg = lexShell(raw); const first = String(seg[0]?.words?.[0] || '').replace(/\\/g, '/').split('/').pop(); changesContext = seg.length > 1 || seg[0]?.dynamic || ['cd','pushd','popd'].includes(first) } catch { changesContext = true } }
        if (changesContext) pathContextUnknown = true
      }
    }
    const riskTags = new Set(['delete','modify','create','system','device','failure'])
    const isRiskRow = c => c.primary !== 'query' || (c.tags || []).some(t => riskTags.has(t)) || c.contextUnknown
    let chosen = candidates
    if (candidates.length > MAX_OPERATIONS_PER_TRACE) {
      const risky = candidates.filter(isRiskRow), safe = candidates.filter(c => !isRiskRow(c)), keep = new Set()
      if (risky.length >= MAX_OPERATIONS_PER_TRACE) { for (const c of risky.slice(0, MAX_OPERATIONS_PER_TRACE - 1)) keep.add(c.ordinal); keep.add(risky[risky.length - 1].ordinal) }
      else { for (const c of risky) keep.add(c.ordinal); for (const c of safe.slice(0, MAX_OPERATIONS_PER_TRACE - risky.length)) keep.add(c.ordinal) }
      chosen = candidates.filter(c => keep.has(c.ordinal))
    }
    const opId = (ordinal) => traceId + ':op:' + ordinal
    const operationRows = chosen.map(({ ordinal, ...row }) => ({ ...row, operationId: opId(ordinal), operationSeq: ordinal }))
    const coverageMap = new Map()
    const coverageOf = c => { const key = c.deviceId || 'unknown'; let v = coverageMap.get(key); if (!v) { v = { recognized: 0, retained: 0, omitted: 0, omittedRisk: 0 }; coverageMap.set(key, v) } return v }
    for (const c of candidates) coverageOf(c).recognized++
    for (const c of chosen) coverageOf(c).retained++
    for (const c of candidates) if (!chosen.includes(c)) { const v = coverageOf(c); v.omitted++; if (isRiskRow(c)) v.omittedRisk++ }
    const operationCoverage = Object.fromEntries(coverageMap)
    return {
      traceId, info, args, hit,
      record: {
      traceId,
      turn: turnInfo ? turnInfo.turn : null, turnEnded: Boolean(turnInfo?.ended),
        toolName: String(exec.name || 'tool').slice(0, 160),
        origin: 'observed-external', external: true, confidence: hit.confidence,
        isPtc: String(exec.callId).includes(':ptc:') || Boolean(exec.parent),
        sourceSessionId: info.sessionId, rootSessionId: info.rootSessionId, parentSessionId: info.parentSessionId,
        agentId: info.agentId, agentLabel: info.agentLabel, workspaceId: info.workspaceId || null,
        callId: String(exec.callId), rootCallId: exec.rootCallId ? String(exec.rootCallId) : null,
        parentCallId: exec.parent?.token ? null : null, subCallId: null,
        inherited: info.inherited, relationPending: false,
        requestedAt: iso(atMs), requestedAtEstimated: false, observedAt: iso(atMs),
    ...firstTarget, ...(multiFragments.length > 1 ? { fragments: multiFragments } : {}), ...(operationRows.length ? { operations: operationRows } : {}), operationsRecognized: candidates.length, operationsRetained: operationRows.length, operationsOmitted: candidates.length - operationRows.length, operationsTruncated: candidates.length > operationRows.length, operationCoverage,
        summary: red.text, purposeHint: toolPurpose(args), summaryTruncated: red.truncated || red.text.includes('[truncated]'),
        primary: hit.classification.primary, tags: hit.classification.tags, internalUnknown: hit.classification.internalUnknown,
        evidence: [projectObservedCommand('疑似外部 SSH：' + hit.evidence.join('；') + '；' + hit.classification.evidence.join('；')).text],
        ruleVersion: hit.classification.ruleVersion || RULE_VERSION, timingScope: 'host-dispatch', phase,
      },
    }
  }

  terminalState(exec) { const args = parseArgs(exec.arguments); const info = this.agentInfo(exec.agent); return { args, info, key: `${info.rootSessionId || info.sessionId}|${info.agentId}|${args.sessionId}` } }
  onTerminalPre(exec) {
    if (exec.name !== 'terminal_send') return
    const { args, info, key } = this.terminalState(exec)
    const st = this.terminals.get(key)
    // Only an Agent-controlled shell after a real submit is command evidence. Never persist the text or viewport here.
    if (!st || info.sessionId !== info.agentId || st.control !== 'agent' || st.waiting || args.submit === false || typeof args.text !== 'string') return
    const built = this.externalRecord({ name: 'bash', agent: exec.agent, arguments: { command: args.text }, callId: exec.callId }, 'requested', Date.now())
    if (!built) return
    this.pendingRecords.set(built.record.traceId, built.record)
    void this.service.request(built.record, { awaitDurable: false })
  }
  onTerminalResult(exec, result) {
    if (result?.isError) return
    const { args, info, key } = this.terminalState(exec)
    if (exec.name === 'terminal_open') { const v = result?.value || {}; const id = v.sessionId || args.sessionId; this.terminals.set(`${info.rootSessionId || info.sessionId}|${info.agentId}|${id}`, { control: v.control || 'unknown', waiting: false }); return }
    if (exec.name === 'terminal_list') { for (const t of (Array.isArray(result?.value) ? result.value : [])) { const k = `${info.rootSessionId || info.sessionId}|${info.agentId}|${t.sessionId}`; const prev = this.terminals.get(k); this.terminals.set(k, prev ? { ...prev, control: t.control || prev.control } : { control: t.control || 'unknown', waiting: false }) } }
    if (exec.name === 'terminal_send') {
      const v = result?.value || {}; const st = this.terminals.get(key) || { control: 'agent', waiting: false }
      if (v.waitReason === 'stdin_read' || v.sessionStatus?.status?.kind === 'exited' || v.sessionStatus?.kind === 'exited') st.waiting = true
      if (v.control) st.control = v.control
      this.terminals.set(key, st)
    }
  }

  onPreExecute(exec) {
    if (!exec || exec.name === 'run_code' || this.isOwnDirect(exec)) return
    if (exec.name === 'terminal_open' || exec.name === 'terminal_send' || exec.name === 'terminal_list') return this.onTerminalPre(exec)
    // Native exec-host calls are recorded at dispatch, when exec.host is definitive.
    if (isSshExecHost(exec.host)) return
    const at = Date.now()
    const built = this.externalRecord(exec, 'requested', at)
    if (!built) return
    // External calls become operations only after the host actually dispatches the tool.
    // Argument validation / sandbox preparation failures never start the command and must not create rows or eligibility.
    if (built.record.origin === 'observed-external') return
    this.pendingRecords.set(built.record.traceId, built.record)
    void this.service.request(built.record, { awaitDurable: false })
  }

  onDispatch(exec) {
    if (!exec || exec.name === 'run_code') return
    if (exec.name === 'terminal_open' || exec.name === 'terminal_send' || exec.name === 'terminal_list') return
    if (this.isOwnDirect(exec)) return // ssh_exec writes its own executor facts before sending.
    const at = Date.now()
    const mono = performance.now()
    const isNative = isSshExecHost(exec.host)
    if (isNative) {
      const info = this.agentInfo(exec.agent)
      const args = parseArgs(exec.arguments)
      const traceId = this.traceIdFor(info.sessionId, String(exec.callId))
    const red = projectObservedCommand(summarizeAction(exec.name, args))
      const cls = toolClassification(exec.name, args)
      let label = null
      try {
        const hosts = this.ctx.toolExecHosts?.hosts?.() || []
        const host = hosts.find?.(h => (h.id ?? h.handle ?? h.name) === exec.host.id)
        label = host?.displayName ?? host?.label ?? host?.name ?? null
      } catch {}
      const cwd = typeof exec.host.cwd === 'string' ? redactText(exec.host.cwd, 500).text : (typeof args.cwd === 'string' ? redactText(args.cwd, 500).text : null)
      const rec = {
        traceId, toolName: String(exec.name), origin: 'native-host', external: false, confidence: 'native-host',
        isPtc: String(exec.callId).includes(':ptc:') || Boolean(exec.parent),
        sourceSessionId: info.sessionId, rootSessionId: info.rootSessionId, parentSessionId: info.parentSessionId,
        agentId: info.agentId, agentLabel: info.agentLabel, workspaceId: info.workspaceId || null, callId: String(exec.callId),
        rootCallId: exec.rootCallId ? String(exec.rootCallId) : null,
        parentCallId: null, subCallId: String(exec.callId).includes(':ptc:') ? String(exec.callId) : null,
        inherited: info.inherited, relationPending: false,
        requestedAt: iso(at), requestedAtEstimated: false, observedAt: iso(at), startedAt: iso(at),
        deviceId: `exec-host:${exec.host.id}`, deviceLabel: label || String(exec.host.id), deviceSource: 'exec-host', cwd,
        summary: red.text, purposeHint: toolPurpose(args), summaryTruncated: red.truncated, primary: cls.primary, tags: cls.tags, internalUnknown: cls.internalUnknown,
        evidence: cls.evidence.map(x => projectObservedCommand(x).text), ruleVersion: RULE_VERSION, timingScope: 'host-dispatch', phase: 'dispatched',
      }
      this.metrics.set(traceId, { mono, traceId })
      this.service.noteActive(traceId, serviceMono(this.service))
      this.pendingRecords.set(traceId, rec)
      void this.service.request(rec)
      return
    }
    const built = this.externalRecord(exec, 'dispatched', at)
    if (!built) return
    this.metrics.set(built.record.traceId, { mono, traceId: built.record.traceId })
    this.service.noteActive(built.record.traceId, serviceMono(this.service))
    this.pendingRecords.set(built.record.traceId, built.record)
    void this.service.mutate(built.record.traceId, (current) => {
      const next = { ...(current || emptyRecord(built.record)), ...built.record, phase: current?.phase === 'requested' ? 'dispatched' : (current?.phase || 'dispatched'), startedAt: current?.startedAt || iso(at) }
      if (String(exec.callId).includes(':ptc:')) { next.isPtc = true; next.subCallId = String(exec.callId) }
      return next
    })
  }

  classifyFinish(current, result, atMs, durationMs = null) {
    const hostOutcome = {
      isError: Boolean(result?.isError),
      code: result?.error?.info?.code ?? result?.error?.code ?? result?.error?.name ?? null,
      message: result?.isError ? safeResultSummary(projectObservedCommand(result?.error?.message || result?.error?.reason || errorText(result)).text) : null,
    }
    const hasExecutorFacts = Boolean(current?.sshOutcome || current?.acceptedAt)
    const observed = current?.origin !== 'plugin-direct' || !hasExecutorFacts
    if (!observed) return { hostOutcome, durationMs: null, executorFactsPresent: true }
    let phase = 'completed'
    let errorCategory = null
    let completedAt = iso(atMs)
    if (hostOutcome.isError) {
      const code = String(hostOutcome.code || '').toUpperCase()
      if (code.includes('ABORTED_BEFORE_DISPATCH')) { phase = 'undispatched'; errorCategory = 'not-dispatched' }
      else if (current?.origin === 'plugin-direct' && current?.phase === 'requested' && !hasExecutorFacts && code.includes('ABORTED')) { phase = 'undispatched'; errorCategory = 'not-dispatched' }
      else if (code.includes('ABORTED') || code.includes('CANCEL')) { phase = 'cancelled'; errorCategory = 'cancelled' }
      else if (code.includes('TIMEOUT')) { phase = 'timeout'; errorCategory = 'timeout' }
      else { phase = 'failed'; errorCategory = 'tool-error' }
    }
    return {
      hostOutcome, phase, errorCategory, completedAt, durationMs, executorFactsPresent: false,
      resultSummary: phase === 'undispatched' ? '未派发；命令未发送'
        : hostOutcome.isError
        ? safeResultSummary(`调用错误 ${hostOutcome.code || ''}: ${hostOutcome.message || '工具返回错误'}`.trim())
        : (current?.origin === 'plugin-direct' ? '工具调用已返回；未取得执行器回执' : '工具调用已返回；远端退出码未获取'),
    }
  }

  onResult(exec, result) {
    // ssh_exec persists its own executor facts (including pre-send credential/config failures).
    // Finishing it here races that update and can overwrite the real error with a generic
    // "no executor receipt" record. Other observed/native tools still finish through this hook.
    if (!exec || exec.name === 'run_code' || this.isOwnDirect(exec)) return
    if (exec.name === 'terminal_open' || exec.name === 'terminal_send' || exec.name === 'terminal_list') return this.onTerminalResult(exec, result)
    const info = this.agentInfo(exec.agent)
    let traceId = this.traceIdFor(info.sessionId, String(exec.callId))
    const metaTrace = result?.meta?.sshTrace?.traceId
    if (typeof metaTrace === 'string' && metaTrace.startsWith('tr_')) traceId = metaTrace
    const metric = this.metrics.get(traceId)
    if (metric) this.metrics.delete(traceId)
    const at = Date.now()
    const durationMs = metric ? Math.max(0, performance.now() - metric.mono) : null
    this.service.clearActive(traceId)
    // Result notifications can arrive before an asynchronously queued request/dispatch write is visible.
    // Chain the final merge behind them on the same traceId; keep a remembered base record for this case.
    void this.service.mutate(traceId, (latest) => {
      const current = latest || this.pendingRecords.get(traceId)
      if (!current) return null
      const fin = this.classifyFinish(current, result || {}, at, durationMs)
      const patch = { hostOutcome: fin.hostOutcome }
      if (!fin.executorFactsPresent) {
        // A direct call waiting at the executor may still have queued accepted/final SSH facts.
        // Those updates serialize after this one, so never erase them here; only derive host-only facts.
        if (current.origin !== 'plugin-direct' || !current.sshOutcome) {
          patch.phase = fin.phase
          patch.errorCategory = fin.errorCategory
          patch.completedAt = fin.completedAt
          patch.durationMs = fin.durationMs
          patch.timingScope = current.origin === 'plugin-direct' ? 'unavailable' : 'host-dispatch'
          patch.resultSummary = fin.resultSummary
        }
      }
      return { ...current, ...patch }
    })
  }

  async onSessionEvent(session, event) {
    if (!session || !event || typeof event.type !== 'string') return
    const sessionId = session.id ?? session.header?.id
    if (!sessionId) return
    if (event.type === 'turn/start' || event.type === 'turn/end') {
      const info = this.sessionAgentInfo(session)
      const root = info.rootSessionId || info.sessionId
      const turn = Number(event.data?.turn)
      // A child agent has its own turn counter; only the root chat's turn events move the root grouping state.
      if (root && info.sessionId === root && Number.isInteger(turn) && turn >= 0) {
        const ended = event.type === 'turn/end'
        this.turns.set(root, { turn, ended })
        await this.service.noteTurn?.(root, turn, ended)
      }
      return
    }
    const terminal = new Set(['completed','failed','undispatched','cancelled','timeout','unknown'])
    const resolveEventTrace = (callId, seq, eventMs = Date.now()) => {
      const key = `${sessionId}\u0000${callId}`
      let traceId = this.aliases.get(key) || makeTraceId(sessionId, callId)
      let current = this.service.get(traceId) || this.pendingRecords.get(traceId)
      const completedMs = current ? Date.parse(current.completedAt || current.updatedAt || '') : NaN
      const lateSameHookCall = current && current.startSeq == null && terminal.has(current.phase) && Number.isFinite(completedMs) && eventMs <= completedMs
      const reused = current && Number.isInteger(seq) && !lateSameHookCall && ((current.startSeq != null && current.startSeq !== seq) || (current.startSeq == null && terminal.has(current.phase)))
      if (reused) {
        traceId = makeTraceIdForSeq(sessionId, callId, seq)
        this.aliases.set(key, traceId)
        current = this.service.get(traceId) || this.pendingRecords.get(traceId)
      } else if (!current) this.aliases.set(key, traceId)
      return { traceId, current }
    }
    const directCandidate = (d, info, traceId, atMs, phase = 'requested') => {
      const args = parseArgs(d.arguments)
      const rawProfile = Array.isArray(this.config?.profiles) ? this.config.profiles.find(p => p && p.id === args.profileId) : null
      const command = typeof args.command === 'string' ? args.command : ''
    const cls = classifyCommand(command); const red = projectObservedCommand(command)
      const rec = {
        traceId, toolName: 'ssh_exec', origin: 'plugin-direct', external: false, confidence: 'unverified', isPtc: String(d.callId || d.subCallId).includes(':ptc:') || Boolean(d.parentCallId),
        sourceSessionId: sessionId, rootSessionId: info.rootSessionId, parentSessionId: info.parentSessionId, agentId: info.agentId, agentLabel: info.agentLabel, workspaceId: info.workspaceId || null,
        callId: String(d.callId || d.subCallId), rootCallId: d.rootCallId ? String(d.rootCallId) : null, parentCallId: d.parentCallId ? String(d.parentCallId) : null, subCallId: d.subCallId ? String(d.subCallId) : null,
        inherited: info.inherited, relationPending: true, requestedAt: iso(atMs), observedAt: iso(atMs), requestedAtEstimated: false,
        deviceId: rawProfile?.id ?? null, deviceLabel: rawProfile?.label ?? null, deviceSource: rawProfile ? 'profile' : 'unknown',
        host: rawProfile?.host ?? null, username: rawProfile?.username ?? null, startSeq: Number.isInteger(event.seq) ? event.seq : null,
        summary: red.text, summaryTruncated: red.truncated || red.text.includes('[truncated]'), primary: cls.primary, tags: cls.tags, internalUnknown: cls.internalUnknown,
        evidence: cls.evidence.map(x => projectObservedCommand(x).text), ruleVersion: RULE_VERSION, timingScope: 'unavailable', phase,
      }
      this.pendingRecords.set(traceId, rec)
      void this.service.request(rec)
    }
    if (event.type === 'tool/call') {
      const d = event.data || {}
      if (!d.callId || d.name === 'run_code') return
      const atMs = Number.isFinite(event.time) ? event.time : Date.now()
      const resolved = resolveEventTrace(String(d.callId), event.seq, atMs)
      const traceId = resolved.traceId
      const current = resolved.current
      if (current) {
        void this.service.update(traceId, (r) => ({
          startSeq: Number.isInteger(event.seq) ? event.seq : r.startSeq,
          requestedAt: r.requestedAtEstimated ? iso(atMs) : r.requestedAt,
          requestedAtEstimated: false,
          observedAt: r.observedAt || iso(atMs),
        }))
      } else if (this.isOwnDirect({ name: d.name, arguments: d.arguments })) {
        // If cancelled before the executor is entered, this candidate is the only durable request evidence.
        directCandidate(d, this.sessionAgentInfo(session), traceId, atMs)
      } else {
        // Host hook coverage can be absent in special roots; session request is a lower-fidelity fallback.
        const args = parseArgs(d.arguments)
        const hit = isExternalCandidate(d.name, args)
        if (hit) {
          const info = this.sessionAgentInfo(session)
    const rawObserved = externalExecutionText(d.name, args) || hit.displayText || summarizeToolArgs(args)
    const red = projectObservedCommand(rawObserved)
    const fallbackRemote = observedParts(rawObserved).find(x => x.destination)
    const fallbackTarget = targetFields(fallbackRemote?.destination, fallbackRemote?.port || (/\s-(?:p|P)(?:\s+)?(\d+)\b/.exec(rawObserved)||[])[1]||null)
          const rec = {
            traceId, toolName: String(d.name), origin: 'observed-external', external: true, confidence: hit.confidence, ...fallbackTarget, purposeHint: toolPurpose(args),
            sourceSessionId: sessionId, rootSessionId: info.rootSessionId, parentSessionId: info.parentSessionId,
            agentId: info.agentId, agentLabel: info.agentLabel, workspaceId: info.workspaceId || null, callId: String(d.callId),
            inherited: info.inherited, relationPending: true, requestedAtEstimated: false,
            requestedAt: iso(atMs), observedAt: iso(atMs), startSeq: Number.isInteger(event.seq) ? event.seq : null,
            summary: red.text, summaryTruncated: red.truncated || red.text.includes('[truncated]'), primary: hit.classification.primary, tags: hit.classification.tags, internalUnknown: hit.classification.internalUnknown,
            evidence: [projectObservedCommand('疑似外部 SSH：' + hit.evidence.join('；') + '；' + hit.classification.evidence.join('；')).text, '该调用仅从会话请求识别，执行结果未确认'],
            ruleVersion: hit.classification.ruleVersion || RULE_VERSION, timingScope: 'unavailable', phase: 'requested',
          }
          this.pendingRecords.set(traceId, rec)
          void this.service.request(rec)
        }
      }
      return
    }
    if (event.type === 'tool/result') {
      const d = event.data || {}; const msg = d.message || {}
      const callId = msg.toolCallId ?? msg.source?.callId ?? msg.callId ?? d.callId
      if (!callId) return
      const traceId = this.traceIdFor(sessionId, String(callId))
      if (!this.service.get(traceId) && !this.pendingRecords.get(traceId)) return
      const errored = Boolean(msg.isError ?? d.isError)
      const result = { isError: errored, error: msg.error ?? d.error ?? (errored ? { name: d.error?.name, code: d.error?.code, message: d.error?.reason || errorText(msg) || 'tool-error' } : undefined), content: msg.content ?? d.content, meta: msg.meta ?? d.meta }
      const atMs = Number.isFinite(event.time) ? event.time : Date.now()
      this.service.clearActive(traceId)
      void this.service.mutate(traceId, (latest) => {
        const current = latest || this.pendingRecords.get(traceId)
        if (!current) return null
        const fin = this.classifyFinish(current, result, atMs, null)
        const patch = { hostOutcome: fin.hostOutcome }
        if (!fin.executorFactsPresent) {
          patch.phase = fin.phase; patch.errorCategory = fin.errorCategory; patch.completedAt = fin.completedAt; patch.resultSummary = fin.resultSummary
          patch.durationMs = fin.durationMs; patch.timingScope = current.origin === 'plugin-direct' ? 'unavailable' : 'host-dispatch'
        }
        return { ...current, ...patch }
      })
      return
    }
    if (event.type === 'tool/ptc-dispatch-start') {
      const d = event.data || {}
      if (!d.subCallId || d.name === 'run_code') return
      const atMs = Number.isFinite(event.time) ? event.time : Date.now()
      const duplicate = [...this.service.cache.values(), ...this.pendingRecords.values()].find(r => r.subCallId === String(d.subCallId) && r.isPtc && r.sourceSessionId === sessionId)
      if (duplicate) { if (!this.service.get(duplicate.traceId)) void this.service.request(duplicate); return }
      const resolved = resolveEventTrace(String(d.subCallId), event.seq, atMs)
      const traceId = resolved.traceId
      const existing = resolved.current
      if (existing) {
        void this.service.update(traceId, {
          startSeq: Number.isInteger(event.seq) ? event.seq : existing.startSeq,
          isPtc: true, subCallId: String(d.subCallId),
          rootCallId: d.rootCallId ? String(d.rootCallId) : existing.rootCallId,
          parentCallId: d.parentCallId ? String(d.parentCallId) : existing.parentCallId,
        })
        return
      }
      const info = this.sessionAgentInfo(session)
      const args = parseArgs(d.arguments)
      if (d.name === 'ssh_exec' && this.ownToolNames.has('ssh_exec')) { directCandidate({ ...d, callId: d.subCallId }, info, traceId, atMs, 'requested'); return }
      const hit = isExternalCandidate(d.name, args)
      if (!hit) return
    const rawObserved = externalExecutionText(d.name, args) || hit.displayText || summarizeToolArgs(args)
    const red = projectObservedCommand(rawObserved)
    const fallbackRemote = observedParts(rawObserved).find(x => x.destination)
    const fallbackTarget = targetFields(fallbackRemote?.destination, fallbackRemote?.port || (/\s-(?:p|P)(?:\s+)?(\d+)\b/.exec(rawObserved)||[])[1]||null)
      const rec = {
        traceId, toolName: String(d.name), origin: 'ptc-observed', external: true, confidence: hit.confidence, isPtc: true, ...fallbackTarget, purposeHint: toolPurpose(args),
        sourceSessionId: sessionId, rootSessionId: info.rootSessionId, parentSessionId: info.parentSessionId,
        agentId: info.agentId, agentLabel: info.agentLabel, workspaceId: info.workspaceId || null, callId: String(d.subCallId), subCallId: String(d.subCallId),
        rootCallId: d.rootCallId ? String(d.rootCallId) : null, parentCallId: d.parentCallId ? String(d.parentCallId) : null,
        inherited: info.inherited, relationPending: false, requestedAtEstimated: false,
        requestedAt: iso(atMs), observedAt: iso(atMs), startedAt: iso(atMs), startSeq: Number.isInteger(event.seq) ? event.seq : null,
        summary: red.text, summaryTruncated: red.truncated || red.text.includes('[truncated]'), primary: hit.classification.primary, tags: hit.classification.tags, internalUnknown: hit.classification.internalUnknown,
        evidence: [projectObservedCommand('疑似外部 SSH：' + hit.evidence.join('；') + '；' + hit.classification.evidence.join('；')).text, '由 PTC 子调用参数识别，实际远端执行未确认'],
        ruleVersion: hit.classification.ruleVersion || RULE_VERSION, timingScope: 'host-dispatch', phase: 'dispatched',
      }
      this.pendingRecords.set(traceId, rec)
      void this.service.request(rec)
      return
    }
    if (event.type === 'tool/ptc-dispatch') {
      const d = event.data || {}
      if (!d.subCallId || d.name === 'run_code') return
      const traceId = this.traceIdFor(sessionId, String(d.subCallId))
      if (!this.service.get(traceId) && !this.pendingRecords.get(traceId)) return
      const atMs = Number.isFinite(event.time) ? event.time : Date.now()
      const result = { isError: Boolean(d.isError), error: d.error, meta: d.meta, content: d.content }
      this.service.clearActive(traceId)
      void this.service.mutate(traceId, (latest) => {
        const current = latest || this.pendingRecords.get(traceId)
        if (!current) return null
        const startMs = Date.parse(current.startedAt || current.observedAt || iso(atMs))
        const durationMs = Number.isFinite(startMs) ? Math.max(0, atMs - startMs) : null
        const fin = this.classifyFinish(current, result, atMs, durationMs)
        const patch = { hostOutcome: fin.hostOutcome, durationMs }
        if (!fin.executorFactsPresent) {
          patch.phase = fin.phase; patch.errorCategory = fin.errorCategory; patch.completedAt = fin.completedAt; patch.resultSummary = fin.resultSummary
        }
        return { ...current, ...patch }
      })
    }
  }
}

function serviceMono(service) { return service.mono ? service.mono() : performance.now() }

function errorText(result) {
  if (!result) return ''
  const content = Array.isArray(result.content) ? result.content : []
  return content.filter(c => c && c.type === 'text' && typeof c.text === 'string').map(c => c.text).join('\n')
}
