import test from 'node:test'
import assert from 'node:assert/strict'
import { TraceService, isFocusRecord, isFailureRecord } from '../lib/service.js'
import { TraceObserver } from '../lib/observer.js'
import { emptyRecord, makeTraceIdForSeq } from '../lib/schema.js'
import { classifyCommand, redactText, safeResultSummary } from '../lib/policy.js'

const sleep = (ms = 8) => new Promise(r => setTimeout(r, ms))
class Table {
  constructor(store) { this.store = store; this.fail = 0 }
  get(k) { return structuredClone(this.store.get(k)) }
  entries() { return [...this.store.entries()].map(([k,v]) => [k, structuredClone(v)])[Symbol.iterator]() }
  async put(k, v) { if (this.fail > 0) { this.fail--; throw new Error('synthetic') } this.store.set(k, structuredClone(v)) }
  async deleteMany(keys) { for (const k of keys) this.store.delete(k) }
  async delete(k) { this.store.delete(k) }
}
function env() {
  const shared = {}
  const domain = { table(name) { shared[name] ||= new Map(); return new Table(shared[name]) } }
  const service = new TraceService({ domain, logger: { warn() {} } })
  const handlers = {}
  const ctx = { on(name, fn) { handlers[name] = fn; return () => {} }, subagents: {}, logger: { warn() {} } }
  const observer = new TraceObserver(ctx, service, { profiles: [{ id: 'local-test', label: '本地测试端' }] })
  observer.start()
  return { service, observer, handlers, shared }
}
function callEvent(callId, name, args, seq, time = Date.now()) { return { type: 'tool/call', seq, time, data: { callId, name, arguments: JSON.stringify(args) } } }
function resultEvent(callId, errored, code = 'ABORTED', seq = 10, time = Date.now(), nested = false) {
  const data = { turn: 1, step: 2, message: { role: 'tool', toolCallId: nested ? callId : undefined, source: nested ? { kind: 'tool', callId } : undefined, isError: errored, content: [{ type: 'text', text: 'synthetic result' }] }, error: errored ? { name: 'Error', code, reason: 'synthetic abort' } : undefined }
  return { type: 'tool/result', seq, time, data }
}
const session = { id: 'root', header: {} }

test('2.1/2.3 external delete/modify is persisted with its own impact and unconfirmed target; result stays unknown', async () => {
  const { service, observer, handlers } = env()
  const exec = { name: 'ssh_trace_probe_shell', callId: 'ext-rm', arguments: JSON.stringify({ command: 'ssh demo@192.0.2.1 "rm /tmp/test-example"' }), agent: { id: 'root' } }
  handlers['tools/pre-execute'](exec, () => {})
  handlers['tools/execute'](exec, () => {})
  handlers['tools/result'](exec, { isError: false, content: [{ type: 'text', text: 'synthetic tool returned' }] })
  await sleep()
  const rec = service.get(observer.traceIdFor('root', 'ext-rm'))
  assert.ok(rec); assert.equal(rec.origin, 'observed-external'); assert.equal(rec.primary, 'delete'); assert.ok(rec.tags.includes('delete'))
  assert.equal(rec.deviceId, 'observed-host:192.0.2.1'); assert.equal(rec.deviceSource, 'unknown'); assert.equal(rec.exitCode, null); assert.equal(rec.phase, 'completed')
  const snap = service.getSnapshot({ scope: 'task', rootSessionId: 'root', filter: 'delete' })
  assert.equal(snap.total, 1); assert.equal(rec.isPtc, false); assert.equal(rec.inferredImpact, undefined)
  const mod = { name: 'bash', callId: 'ext-mod', arguments: { command: 'ssh demo@host "sed -i s/a/b/ /tmp/f.config"' }, agent: { id: 'root' } }
  handlers['tools/pre-execute'](mod, () => {}); handlers['tools/execute'](mod, () => {}); handlers['tools/result'](mod, { isError: false, content: [] })
  await sleep()
  assert.equal(service.getSnapshot({ scope: 'task', rootSessionId: 'root', filter: 'modify' }).total, 1)
  const write = { name: 'write', callId: 'local-doc', arguments: { path: 'notes.md', content: 'ssh demo@host "rm /tmp/example"' }, agent: { id: 'root' } }
  handlers['tools/pre-execute'](write, () => {}); await sleep()
  assert.equal(service.cache.size, 2)
})

test('2.4 synchronous request/dispatch/result race still settles one row; late call event does not reopen terminal', async () => {
  const { service, observer, handlers } = env()
  const args = { command: 'ssh demo@192.0.2.1 "rm /tmp/race"' }
  const exec = { name: 'bash', callId: 'race', arguments: JSON.stringify(args), agent: { id: 'root' } }
  const t = Date.now()
  handlers['tools/pre-execute'](exec, () => {})
  handlers['tools/execute'](exec, () => {})
  handlers['tools/result'](exec, { isError: false, content: [] })
  handlers['session/event'](session, callEvent('race', 'bash', args, 5, t + 1))
  await sleep()
  const id = observer.traceIdFor('root', 'race')
  const rec = service.get(id)
  assert.equal(rec.phase, 'completed'); assert.equal(rec.startSeq, 5); assert.equal(rec.primary, 'delete'); assert.equal(rec.deviceId, 'observed-host:192.0.2.1')
  assert.equal(service.cache.size, 1); assert.equal(service.active.size, 0)
})

test('2.4 direct candidate cancelled before executor is durable as undispatched with delete sign and focus', async () => {
  const { service, observer, handlers } = env()
  const args = { profileId: 'local-test', command: 'rm /tmp/not-sent' }
  handlers['session/event'](session, callEvent('pre-cancel', 'ssh_exec', args, 3))
  handlers['session/event'](session, resultEvent('pre-cancel', true, 'ABORTED', 4, Date.now(), true))
  await sleep()
  const rec = service.get(observer.traceIdFor('root', 'pre-cancel'))
  assert.equal(rec.phase, 'undispatched'); assert.equal(rec.errorCategory, 'not-dispatched'); assert.equal(rec.primary, 'delete')
  assert.ok(rec.tags.includes('delete')); assert.equal(isFocusRecord(rec), true); assert.equal(isFailureRecord(rec), false)
  assert.equal(rec.exitCode, null); assert.equal(rec.acceptedAt, null); assert.equal(rec.startedAt, null)
})

test('2.4 same session/callId reuse gets a distinct seq traceId; old traceId remains readable', async () => {
  const { service, observer, handlers } = env()
  const args = { profileId: 'local-test', command: 'rm /tmp/reused' }
  handlers['session/event'](session, callEvent('same-id', 'ssh_exec', args, 1, 1000))
  handlers['session/event'](session, resultEvent('same-id', true, 'ABORTED_BEFORE_DISPATCH', 2, 1100, true))
  await sleep()
  const firstId = observer.traceIdFor('root', 'same-id')
  const first = service.get(firstId); assert.equal(first.phase, 'undispatched'); assert.equal(first.startSeq, 1)
  handlers['session/event'](session, callEvent('same-id', 'ssh_exec', args, 7, 2000))
  await sleep()
  const secondId = observer.traceIdFor('root', 'same-id')
  assert.notEqual(secondId, firstId); assert.equal(secondId, makeTraceIdForSeq('root', 'same-id', 7))
  assert.ok(service.get(firstId)); assert.equal(service.get(secondId).startSeq, 7); assert.equal(service.cache.size, 2)
  handlers['session/event'](session, resultEvent('same-id', true, 'ABORTED_BEFORE_DISPATCH', 8, 2100, true))
  await sleep()
  assert.equal(service.get(secondId).phase, 'undispatched'); assert.equal(service.get(firstId).phase, 'undispatched')
  assert.equal(service.getSnapshot({ scope: 'task', rootSessionId: 'root' }).total, 2)
})

test('2.4 late start/dispatch hooks never overwrite a terminal phase; duplicate result notifications keep one row', async () => {
  const { service, observer, handlers } = env()
  const exec = { name: 'ssh_trace_probe_shell', callId: 'late-hook', arguments: { command: 'ssh demo@host rm /tmp/x' }, agent: { id: 'root' } }
  handlers['tools/pre-execute'](exec, () => {})
  handlers['tools/execute'](exec, () => {})
  handlers['tools/result'](exec, { isError: false, content: [] })
  await sleep()
  const id = observer.traceIdFor('root', 'late-hook')
  assert.equal(service.get(id).phase, 'completed')
  handlers['tools/execute'](exec, () => {})
  handlers['tools/result'](exec, { isError: false, content: [] })
  await sleep()
  assert.equal(service.get(id).phase, 'completed'); assert.equal(service.cache.size, 1); assert.equal(service.active.size, 0)
})

test('2.1/2.5 persisted labels and summaries are redacted before storage; safe evidence still queryable', async () => {
  const { service, observer, handlers } = env()
  const raw = 'ssh demo@host "PASSWORD=PersistSecret7721 python3 run.py"'
  const exec = { name: 'bash', callId: 'redact', arguments: { command: raw }, agent: { id: 'root' } }
  handlers['tools/pre-execute'](exec, () => {}); handlers['tools/execute'](exec, () => {}); handlers['tools/result'](exec, { isError: false, content: [] })
  await sleep()
  const rec = service.get(observer.traceIdFor('root', 'redact'))
  assert.equal(JSON.stringify(service.cache.values()).includes('PersistSecret7721'), false)
  assert.equal(rec.primary, 'run'); assert.ok(rec.summary.includes('[REDACTED'))
})

test('2.2 all explicit failures enter failure+focus, post-run cancel separate, unknown focused, no double count for multi-tag', () => {
  const base = emptyRecord({ traceId: 'tr_test0001' })
  for (const patch of [
    { phase: 'failed', errorCategory: 'host-key-mismatch' },
    { phase: 'failed', errorCategory: 'credential-missing' },
    { phase: 'failed', errorCategory: 'unknown-profile' },
    { phase: 'failed', signal: 'SIGKILL' },
    { phase: 'failed', exitCode: 3 },
  ]) { const r = { ...base, ...patch }; assert.equal(isFailureRecord(r), true, JSON.stringify(patch)); assert.equal(isFocusRecord(r), true) }
  const postCancel = { ...base, phase: 'cancelled', acceptedAt: '2026-01-01T00:00:00Z', sshOutcome: { state: 'accepted', exitCode: null, signal: null } }
  assert.equal(isFocusRecord(postCancel), true); assert.equal(isFailureRecord(postCancel), false)
  const unknown = { ...base, phase: 'unknown', errorCategory: 'result-unknown' }; assert.equal(isFocusRecord(unknown), true)
  const multi = { ...base, phase: 'completed', exitCode: 0, primary: 'delete', tags: ['delete','modify','system'], internalUnknown: true }
  const svc = new TraceService({ domain: null, logger: { warn() {} } })
  svc.cache.set('tr_a', { ...multi, sourceSessionId: 'root', rootSessionId: 'root' })
  const s = svc.getSnapshot({ rootSessionId: 'root' })
  assert.equal(s.counts.focus, 1); assert.equal(s.counts.delete, 1); assert.equal(s.counts.modify, 1)
  const unknownScript = { ...base, phase: 'completed', exitCode: 0, primary: 'run', tags: ['run'], internalUnknown: true }
  assert.equal(isFocusRecord(unknownScript, false), false); assert.equal(isFocusRecord(unknownScript, true), true); assert.equal(isFocusRecord(unknownScript, true), true)
})

test('2.3 classification queries/redirects never mark file modify; explicit writes and ROS actions do', () => {
  assert.equal(classifyCommand('ls 2>&1').tags.includes('modify'), false)
  assert.equal(classifyCommand('ros2 topic list 2>/dev/null').tags.includes('modify'), false)
  assert.ok(classifyCommand('ls | tee /tmp/fake.log').tags.includes('modify'))
  assert.ok(classifyCommand('ros2 bag record -o /tmp/fake /chatter').tags.includes('modify'))
  const c = classifyCommand('ros2 param delete /demo param'); assert.ok(c.tags.includes('delete')); assert.ok(c.tags.includes('modify'))
})

test('3.2 clear freezes terminal set at confirmation; in-flight finishes normally and new rows survive', async () => {
  const { service } = env()
  const base = (id, patch={}) => emptyRecord({ traceId: `tr_${id}`, sourceSessionId: 'root', rootSessionId: 'root', callId: id, toolName: 'ssh_exec', origin: 'plugin-direct', confidence: 'direct', summary: id, phase: 'completed', exitCode: 0, internalUnknown: false, ...patch })
  const done = await service.request(base('done01'))
  const active = await service.request(base('active', { phase: 'accepted', exitCode: null, acceptedAt: new Date().toISOString() }))
  service.noteActive(active.traceId, 0)
  const activeFinish = service.update(active.traceId, { phase: 'completed', exitCode: 0, resultSummary: 'finished later' })
  const cleared = await service.clearHistory({ confirm: true })
  assert.equal(cleared.cleared, 1); assert.ok(service.get(active.traceId)); assert.equal(service.get(done.traceId), undefined)
  await activeFinish
  assert.equal(service.get(active.traceId).phase, 'completed'); assert.equal(service.get(active.traceId).resultSummary, 'finished later')
  await service.request(base('newrow'))
  assert.ok(service.get('tr_newrow'))
  const snap = service.getSnapshot({ scope: 'task', rootSessionId: 'root' })
  assert.equal(snap.total, 2)
  service.stopped = true
})

test('3.1 stable cursor pagination and incremental refresh preserve old pages and reflect in-place updates', async () => {
  const { service, observer } = env()
  const rows = []
  for (let i = 0; i < 250; i++) {
    const requestedAt = new Date(Date.parse('2026-12-15T00:00:00Z') + i * 1000).toISOString()
    const r = emptyRecord({ traceId: `tr_${String(i).padStart(24,'0')}`, sourceSessionId: 'root', rootSessionId: 'root', callId: `c${i}`, toolName: 'ssh_exec', origin: 'plugin-direct', confidence: 'direct', summary: `cmd-${i}`, phase: 'completed', exitCode: 0, internalUnknown: false, requestedAt, observedAt: requestedAt })
    rows.push(r); await service.request(r)
  }
  const first = service.getSnapshot({ scope: 'task', rootSessionId: 'root', limit: 100 })
  let items = first.items.slice(); let next = first.nextCursor
  while (items.length < 250) {
    const page = service.getSnapshot({ scope: 'task', rootSessionId: 'root', limit: 100, cursor: next })
    items = items.concat(page.items); next = page.nextCursor || next
    if (!page.items.length) break
  }
  assert.equal(items.length, 250); assert.equal(new Set(items.map(r=>r.traceId)).size, 250); assert.equal(items[200].summary, 'cmd-49')
  // Insert two new records, mutate an old loaded row and refresh by known ids + head.
  for (let j = 0; j < 2; j++) {
    const t = new Date(Date.parse('2026-12-15T00:10:00Z') + j * 1000).toISOString()
    await service.request(emptyRecord({ traceId: `tr_new_${j}`, sourceSessionId: 'root', rootSessionId: 'root', callId: `new${j}`, toolName: 'ssh_exec', origin: 'plugin-direct', confidence: 'direct', summary: `new-${j}`, phase: 'completed', exitCode: 0, internalUnknown: false, requestedAt: t, observedAt: t }))
  }
  await service.update(items[200].traceId, { summary: 'updated-cmd-49' })
  const refreshed = service.getSnapshot({ scope: 'task', rootSessionId: 'root', limit: 100, refreshIds: true, knownIds: items.map(r=>r.traceId) })
  assert.equal(refreshed.items.length, 250)
  assert.equal(refreshed.items.find(r=>r.traceId===items[200].traceId).summary, 'updated-cmd-49')
  assert.equal(refreshed.headItems.length, 100); assert.equal(refreshed.headItems[0].summary, 'new-1')
  const seen = new Set(items.map(r=>r.traceId)); assert.equal(refreshed.headItems.filter(r=>!seen.has(r.traceId)).length, 2)
  // Search covers row 250; filter switch returns only that scope.
  assert.equal(service.getSnapshot({ scope: 'task', rootSessionId: 'root', search: 'cmd-249' }).total, 1)
  assert.equal(service.getSnapshot({ scope: 'task', rootSessionId: 'root', filter: 'focus' }).total, 0)
})

test('3.3 unread uses stable ordinals: new records and old-record upgrades count once; marking read preserves later arrivals', async () => {
  const { service, observer } = env()
  const r = await service.request(emptyRecord({ traceId: 'tr_unread1', sourceSessionId: 'root', rootSessionId: 'root', callId: 'u1', toolName: 'ssh_exec', origin: 'plugin-direct', confidence: 'direct', summary: 'python3 check.py', phase: 'completed', exitCode: 0, primary: 'run', tags: ['run'], internalUnknown: true }))
  await sleep(2)
  let snap = service.getSnapshot({ scope: 'task', rootSessionId: 'root' })
  assert.equal(snap.unread.baselineEstablished, true); assert.equal(snap.unread.newCount, 0); assert.equal(snap.unread.newFocus, 0)
  // Upgrade old row to failure: focus becomes newly unread, created count stays zero.
  await service.update('tr_unread1', { phase: 'failed', errorCategory: 'exec-failed' })
  snap = service.getSnapshot({ scope: 'task', rootSessionId: 'root' })
  assert.equal(snap.unread.newCount, 0); assert.equal(snap.unread.newFocus, 1)
  // Subsequent unrelated update does not count it again, AI high dedupes with existing focus.
  await service.update('tr_unread1', { resultSummary: 'second update' })
  snap = service.getSnapshot({ scope: 'task', rootSessionId: 'root' })
  assert.equal(snap.unread.newFocus, 1)
  const boundary = snap.revision
  await sleep(2)
  await service.request(emptyRecord({ traceId: 'tr_unread2', sourceSessionId: 'root', rootSessionId: 'root', callId: 'u2', toolName: 'ssh_exec', origin: 'plugin-direct', confidence: 'direct', summary: 'rm /tmp/u2', phase: 'completed', exitCode: 0, primary: 'delete', tags: ['delete'] }))
  await sleep(2)
  service.markRead(snap.unread.key, boundary)
  snap = service.getSnapshot({ scope: 'task', rootSessionId: 'root' })
  assert.equal(snap.unread.newCount, 1); assert.equal(snap.unread.newFocus, 1); assert.equal(snap.unread.boundary, boundary)
  service.markRead(snap.unread.key, snap.revision)
  assert.equal(service.getSnapshot({ scope: 'task', rootSessionId: 'root' }).unread.newCount, 0)
})

test('3.2 unknown-state quarantines the failed handle, reopens a fresh domain and reconciles saved revisions before retrying', async () => {
  const shared = {}
  const first = new Table(shared.ops = new Map())
  const originalPut = first.put.bind(first)
  let failUnknown = false
  first.put = async (k, v) => {
    if (failUnknown) {
      failUnknown = false
      const error = new Error('simulated uncertain write after possible commit'); error.code = 'unknown-state'; throw error
    }
    return originalPut(k, v)
  }
  const domain1 = { table(name) { shared[name] ||= new Map(); return name === 'operations' ? first : new Table(shared[name]) } }
  const service = new TraceService({ domain: domain1, logger: { warn() {} } })
  let reopens = 0
  service.reopenStorage = async () => {
    reopens++
    shared.meta ||= new Map()
    return { table(name) { return new Table(shared[name]) } }
  }
  const id = 'tr_recover01'
  await service.request(emptyRecord({ traceId: id, sourceSessionId: 'root', rootSessionId: 'root', callId: 'recover-call', toolName: 'ssh_exec', origin: 'plugin-direct', confidence: 'direct', summary: 'initial', phase: 'completed', exitCode: 0, internalUnknown: false }), { awaitDurable: true })
  failUnknown = true
  await service.update(id, { resultSummary: 'latest after uncertain write' })
  await sleep(5)
  assert.equal(service.coverage().degraded.active, true)
  assert.equal(service.coverage().degraded.lastError, 'storage-unknown-state')
  for (let i = 0; i < 80 && reopens === 0; i++) await sleep(10)
  await sleep(30)
  const cov = service.coverage()
  assert.equal(reopens, 1); assert.equal(cov.degraded.active, false); assert.equal(cov.degraded.halted, false); assert.equal(cov.degraded.recovering, false)
  assert.equal(cov.degraded.pendingWrites, 0); assert.equal(cov.degraded.lastError, null)
  const persisted = structuredClone(shared.operations.get(id))
  assert.equal(persisted.resultSummary, 'latest after uncertain write')
  assert.equal(persisted.revision, service.get(id).revision)
  await service.update(id, { resultSummary: 'write on fresh handle' }, { awaitDurable: true })
  assert.equal(shared.operations.get(id).resultSummary, 'write on fresh handle')
  assert.equal(reopens, 1)
  service.stopped = true
})
