import test from 'node:test'
import assert from 'node:assert/strict'
import { TraceService, isFocusRecord } from '../lib/service.js'
import { emptyRecord } from '../lib/schema.js'

class FakeTable {
  constructor(name, store) { this.name = name; this.store = store; this.failNext = false; this.puts = 0 }
  get(k) { const v = this.store.get(k); return v === undefined ? undefined : structuredClone(v) }
  entries() { return [...this.store.entries()].map(([k, v]) => [k, structuredClone(v)])[Symbol.iterator]() }
  async put(k, v) { this.puts++; if (this.failNext) { this.failNext = false; throw new Error('synthetic write failure') } this.store.set(k, structuredClone(v)) }
  async deleteMany(keys) { let n = 0; for (const k of keys) if (this.store.delete(k)) n++; return n }
}
class FakeDomain {
  constructor(shared) { this.shared = shared }
  table(name) {
    if (!this.shared[name]) this.shared[name] = new Map()
    if (!this.tables) this.tables = {}
    if (!this.tables[name]) this.tables[name] = new FakeTable(name, this.shared[name])
    return this.tables[name]
  }
}
function clock(start = '2026-12-01T00:00:00.000Z') {
  let t = Date.parse(start); return { now: () => new Date(t), advance(ms) { t += ms }, mono: () => t }
}
function makeService(shared, config = {}, c = clock()) {
  const domain = new FakeDomain(shared); return { service: new TraceService({ domain, config, now: c.now, mono: c.mono, logger: { warn() {} } }), domain, clock: c }
}
function field(id, extra = {}) {
  return emptyRecord({ traceId: `tr_${String(id).padStart(22, '0')}`, callId: `call-${id}`, sourceSessionId: 'root', rootSessionId: 'root', agentLabel: '主代理', toolName: 'ssh_exec', origin: 'plugin-direct', confidence: 'direct', summary: `cmd-${id}`, phase: 'completed', exitCode: 0, internalUnknown: false, ...extra })
}
const tick = () => new Promise(resolve => setImmediate(resolve))

test('serialized per-trace updates preserve revisions and durable rows reload after restart', async () => {
  const shared = {}; const c = clock()
  const a = makeService(shared, {}, c).service
  const id = 'tr_serial000000000000000001'
  await a.request({ ...field('serial1'), traceId: id }, { awaitDurable: true })
  const p1 = a.update(id, { summary: 'first' }); const p2 = a.update(id, { summary: 'second' }); const p3 = a.update(id, { phase: 'failed', exitCode: 2 })
  await Promise.all([p1, p2, p3]); await new Promise(r => setTimeout(r, 10))
  assert.equal(a.get(id).summary, 'second'); assert.equal(a.get(id).revision, 3)
  const b = makeService(shared).service
  assert.equal(b.get(id).summary, 'second'); assert.equal(b.get(id).revision, 3); assert.equal(b.get(id).phase, 'failed')
})

test('late results merge with current stored version and duplicate delivery is idempotent by content/identity', async () => {
  const shared = {}; const { service } = makeService(shared)
  const r = await service.request(field('late'), { awaitDurable: true })
  await service.update(r.traceId, { phase: 'completed', exitCode: 0, resultSummary: 'exit 0' })
  await service.update(r.traceId, { hostOutcome: { isError: false, code: null, message: null } })
  await service.update(r.traceId, { hostOutcome: { isError: false, code: null, message: null } })
  const got = service.get(r.traceId)
  assert.equal(got.phase, 'completed'); assert.equal(got.revision, 3); assert.equal(service.cache.size, 1)
})

test('write failure is visible as degradation, does not throw into execution, retries, then recovers', async () => {
  const shared = {}; const { service } = makeService(shared)
  const table = service.table; const r = await service.request(field('fail'), { awaitDurable: true }); await new Promise(r => setTimeout(r, 5))
  table.failNext = true
  await service.update(r.traceId, { summary: 'after failure' }, { awaitDurable: true })
  await new Promise(r => setTimeout(r, 5))
  let cov = service.coverage(); assert.equal(cov.degraded.active, true); assert.ok(cov.degraded.pendingWrites >= 1); assert.equal(cov.degraded.lastError, 'write-failed')
  await service._retryFailed(); cov = service.coverage(); assert.equal(cov.degraded.active, false); assert.equal(table.get(r.traceId).summary, 'after failure')
  service.stopped = true
})

test('unfinished rows become honest unknown states only when no live executor owns them', async () => {
  const { service } = makeService({})
  await service.request(field('req', { phase: 'requested', exitCode: null, completedAt: null }))
  await service.request(field('acc', { phase: 'accepted', exitCode: null, acceptedAt: '2026-12-01T00:00:01.000Z', completedAt: null }))
  await service.request(field('live', { phase: 'accepted', exitCode: null, acceptedAt: '2026-12-01T00:00:01.000Z', completedAt: null }))
  service.noteActive(field('live').traceId, 0)
  await service.reconcileInterrupted()
  assert.equal(service.get(field('req').traceId).errorCategory, 'dispatch-unknown'); assert.equal(service.get(field('req').traceId).phase, 'unknown')
  assert.equal(service.get(field('acc').traceId).errorCategory, 'result-unknown'); assert.ok(service.get(field('acc').traceId).missingFields.includes('remote-final-state'))
  assert.equal(service.get(field('live').traceId).phase, 'accepted')
  service.stopped = true
})

test('focus/delete/modify/failure counts and filters share scope/search; unknown-script opt-in adds only scripts', async () => {
  const { service } = makeService({})
  const rows = [
    field('python', { primary: 'run', tags: ['run'], internalUnknown: true }),
    field('rm', { primary: 'delete', tags: ['delete'] }),
    field('sed', { primary: 'modify', tags: ['modify'] }),
    field('ros-list', { primary: 'query', tags: ['query'] }),
    field('ros-fail', { primary: 'query', tags: ['query'], phase: 'failed', exitCode: 1 }),
    field('ss', { primary: 'query', tags: ['query'] }),
  ]
  for (const r of rows) await service.request(r)
  let s = service.getSnapshot({ rootSessionId: 'root' })
  assert.deepEqual(s.counts, { all: 6, focus: 3, delete: 1, modify: 1, system: 0, failure: 1, unconfirmed: 6 })
  assert.equal(service.getSnapshot({ rootSessionId: 'root', filter: 'focus', includeUnknownScripts: true }).total, 4)
  assert.equal(service.getSnapshot({ rootSessionId: 'root', filter: 'focus', includeUnknownScripts: false }).items.some(r => r.traceId === rows[0].traceId), false)
  assert.equal(service.getSnapshot({ rootSessionId: 'root', search: 'sed', filter: 'delete' }).total, 0)
  assert.equal(service.getSnapshot({ rootSessionId: 'root', search: 'ros', filter: 'failure' }).total, 1)
  service.stopped = true
})

test('system filter and counts cover call tags and expanded operations', async () => {
  const { service } = makeService({})
  await service.request(field('svc', { primary: 'system', tags: ['system'] }))
  await service.request(field('multi', { primary: 'query', tags: ['query'], operations: [
    { operationId: 'tr_multi:op:0', operationSeq: 0, summary: 'chmod 755 file', primary: 'system', tags: ['system'], phase: 'completed' },
    { operationId: 'tr_multi:op:1', operationSeq: 1, summary: 'ls -la', primary: 'query', tags: ['query'], phase: 'completed' },
  ] }))
  const calls = service.getSnapshot({ rootSessionId: 'root', filter: 'system' })
  assert.equal(calls.total, 1)
  assert.equal(calls.counts.system, 1)
  const ops = service.getSnapshot({ rootSessionId: 'root', view: 'operations', filter: 'system' })
  assert.equal(ops.counts.all, 3)
  assert.equal(ops.counts.system, 2)
  assert.equal(ops.total, 2)
  assert.ok(ops.items.every(r => r.primary === 'system'))
  service.stopped = true
})

test('search covers old rows beyond the displayed first page and sorting is newest-first with stable ties', async () => {
  const { service } = makeService({})
  const c = clock()
  for (let i = 0; i < 130; i++) await service.request(field(`n${i}`, { summary: `command number ${i}`, requestedAt: new Date(Date.parse('2026-12-01T00:00:00Z') + i * 1000).toISOString() }))
  const first = service.getSnapshot({ rootSessionId: 'root', limit: 100 })
  assert.equal(first.items.length, 100); assert.equal(first.total, 130); assert.equal(first.hasMore, true); assert.equal(first.items[0].summary, 'command number 129')
  const found = service.getSnapshot({ rootSessionId: 'root', search: 'number 3', limit: 100 })
  assert.ok(found.total >= 1); assert.ok(found.items.some(r => r.summary === 'command number 3'))
  assert.equal(service.getSnapshot({ rootSessionId: 'root', limit: 999 }).limit, 200)
  service.stopped = true
})

test('retention removes only old terminal rows from this plugin, oldest first, and records omitted count', async () => {
  const shared = {}; const c = clock('2026-12-20T00:00:00.000Z')
  const { service } = makeService(shared, { settingsVersion: 2, maxRecords: 2, retentionDays: 30 }, c)
  for (let i = 0; i < 5; i++) { c.advance(1000); await service.request(field(`r${i}`, { requestedAt: c.now().toISOString() })) }
  await service.request(field('active', { phase: 'accepted', acceptedAt: c.now().toISOString(), exitCode: null }))
  const removed = await service.enforceRetention()
  assert.equal(removed, 3); assert.equal(service.cache.size, 3)
  assert.ok(service.get(field('r4').traceId)); assert.ok(service.get(field('r3').traceId)); assert.ok(service.get(field('active').traceId))
  assert.equal(service.meta.omittedByRetention, 3); assert.equal(service.coverage().degraded.active, false)
  service.stopped = true
})

test('clearHistory requires explicit confirmation, removes only plugin records and leaves meta table available', async () => {
  const shared = {}; const { service } = makeService(shared)
  await service.request(field('clear1')); await service.request(field('clear2'))
  await assert.rejects(() => service.clearHistory({ confirm: false }))
  assert.equal(service.cache.size, 2)
  const res = await service.clearHistory({ confirm: true })
  assert.equal(res.cleared, 2); assert.equal(service.cache.size, 0); assert.equal(shared.operations.size, 0); assert.ok(service.meta.clearedAt)
  service.stopped = true
})
