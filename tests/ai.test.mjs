import test from 'node:test'
import assert from 'node:assert/strict'
import { TraceService } from '../lib/service.js'
import { AiController, createTestDoubleAdapter, createHostLlmAdapter, AI_SYSTEM_PROMPT } from '../lib/ai.js'
import { emptyRecord } from '../lib/schema.js'

const sleep = (ms = 10) => new Promise(r => setTimeout(r, ms))
class Table {
  constructor(store) { this.s = store }
  get(k) { const v = this.s.get(k); return v === undefined ? undefined : structuredClone(v) }
  entries() { return [...this.s.entries()].map(([k,v]) => [k, structuredClone(v)])[Symbol.iterator]() }
  async put(k, v) { this.s.set(k, structuredClone(v)) }
  async deleteMany(keys) { for (const k of keys) this.s.delete(k) }
  async delete(k) { this.s.delete(k) }
}
function setup(aiConfig = {}, customAdapter = null) {
  const shared = {}
  const domain = { table(name) { shared[name] ||= new Map(); return new Table(shared[name]) } }
  const service = new TraceService({ domain, logger: { warn() {} } })
  const adapter = customAdapter || createTestDoubleAdapter({ delayMs: 15, ...(aiConfig.double || {}) })
  const ai = new AiController({ service, config: { maxPerTask: 20, maxOutputTokens: 256, timeoutMs: 200, ...aiConfig, testDouble: customAdapter ? false : { delayMs: 15 } }, adapter: customAdapter || undefined, logger: { warn() {} } })
  return { service, ai, shared }
}
let seq = 0
async function add(service, patch = {}) {
  const id = `tr_ai_${String(++seq).padStart(8, '0')}`
  const r = emptyRecord({ traceId: id, sourceSessionId: 'root-ai', rootSessionId: 'root-ai', callId: `call-${seq}`, toolName: 'ssh_exec', origin: 'plugin-direct', confidence: 'direct', summary: 'rm /tmp/fake-file', phase: 'completed', exitCode: 0, primary: 'delete', tags: ['delete'], internalUnknown: false, ...patch })
  return service.request(r, { awaitDurable: true })
}
const done = async (service, id) => { for (let i = 0; i < 80; i++) { const r = service.get(id); if (r?.ai && ['done','failed','skipped'].includes(r.ai.status)) return r; await sleep(5) } return service.get(id) }

test('5 default off: ten new calls trigger zero analysis; snapshot reports unavailable reason if channel missing', async () => {
  let calls = 0
  const adapter = { simulated: true, provider: 'test', model: 'test-model', async analyze() { calls++; return {} } }
  const { service, ai } = setup({}, adapter)
  const ids = []
  for (let i = 0; i < 10; i++) ids.push((await add(service, { summary: `echo ${i}` })).traceId)
  await sleep(60)
  assert.equal(calls, 0); assert.ok(ids.every(id => service.get(id).ai === null))
  const status = ai.statusFor('root-ai'); assert.equal(status.enabled, false); assert.equal(status.usedCalls, 0)
  assert.equal(ai.statusFor('other-root').enabled, false)
  const missing = new AiController({ service, config: {}, adapter: null, logger: { warn() {} } })
  assert.equal(missing.statusFor('missing').available, false); assert.match(missing.statusFor('missing').reason, /不可用|未接入/); assert.equal(missing.statusFor('missing').manualAvailable, true); assert.equal(missing.statusFor('global').manualAvailable, false)
  await assert.rejects(() => missing.setEnabled('global', true)); const manualStatus = await missing.setEnabled('missing', true); assert.equal(manualStatus.enabled, true); assert.equal(manualStatus.mode, 'on-demand'); assert.equal(calls, 0)
  ai.dispose(); missing.dispose(); service.stopped = true
})

test('5 opt-in: only new settled post-enable calls analysed, once each across duplicate enable/view, serialized', async () => {
  let calls = 0; let concurrent = 0; let maxConcurrent = 0; const seen = []
  const base = createTestDoubleAdapter({ delayMs: 18 })
  const adapter = { simulated: true, provider: 'fake-provider', model: 'fake-model', async analyze(payload, signal) { calls++; concurrent++; maxConcurrent = Math.max(maxConcurrent, concurrent); seen.push(JSON.parse(JSON.stringify(payload))); await sleep(18); const r = await base.analyze(payload, signal); concurrent--; return r } }
  const { service, ai } = setup({}, adapter)
  const old = await add(service)
  await ai.setEnabled('root-ai', true)
  await ai.setEnabled('root-ai', true)
  const one = await add(service); const two = await add(service)
  await Promise.all([sleep(5), sleep(7)])
  // Activity from viewing/searching must not enqueue again.
  service.getSnapshot({ scope: 'task', rootSessionId: 'root-ai' }); service.getSnapshot({ scope: 'task', rootSessionId: 'root-ai', search: 'fake-file' }); service.getSnapshot({ scope: 'task', rootSessionId: 'root-ai', filter: 'focus' })
  const r1 = await done(service, one.traceId); const r2 = await done(service, two.traceId)
  assert.equal(r1.ai.status, 'done'); assert.equal(r2.ai.status, 'done'); assert.equal(calls, 2); assert.equal(maxConcurrent, 1)
  assert.equal(service.get(old.traceId).ai, null); assert.equal(r1.ai.risk, 'medium'); assert.ok(r1.ai.simulated)
  assert.ok(r1.ai.recordRevision === r1.revision); assert.equal(r1.ai.basedOnRevision <= r1.ai.recordRevision, true)
  assert.equal(service.getSnapshot({ scope: 'task', rootSessionId: 'root-ai', filter: 'focus' }).counts.focus, 3)
  await sleep(40); assert.equal(calls, 2)
  const status = ai.statusFor('root-ai'); assert.equal(status.usedCalls, 2); assert.equal(status.inputTokens, null); assert.equal(status.outputTokens, null); assert.equal(status.simulatedUsage.calls, 2); assert.equal(status.simulatedUsage.inputTokens, seen.reduce((n,p) => n + Math.ceil(Buffer.byteLength(JSON.stringify(p),'utf8')/4), 0)); assert.equal(status.simulatedUsage.outputTokens, 96)
  ai.dispose(); service.stopped = true
})

test('5 budget caps auto-analysis and marks later records skipped; simulated usage comes only from adapter result', async () => {
  let calls = 0
  const adapter = { simulated: true, provider: 'test', model: 'm', async analyze(payload) { calls++; return { output: { risk: 'low', purpose: 'p', rationale: 'r', knownEffect: 'e', usage: { inputTokens: 99999, outputTokens: 99999 } }, usage: { inputTokens: 12, outputTokens: 5 } } } }
  const { service, ai } = setup({ maxPerTask: 2 }, adapter)
  await ai.setEnabled('root-ai', true)
  const recs = []; for (let i = 0; i < 4; i++) recs.push(await add(service))
  for (const r of recs) await done(service, r.traceId)
  await sleep(30)
  assert.equal(calls, 2)
  const status = ai.statusFor('root-ai'); assert.equal(status.usedCalls, 2); assert.equal(status.inputTokens, null); assert.equal(status.outputTokens, null); assert.deepEqual(status.simulatedUsage, { inputTokens: 24, outputTokens: 10, calls: 2 }); assert.equal(service.get(recs[0].traceId).ai.usage.kind, 'simulated'); assert.deepEqual(service.get(recs[0].traceId).ai.usage, { inputTokens: 12, outputTokens: 5, calls: 1, kind: 'simulated' }); assert.match(status.reason, /上限/)
  assert.equal(service.get(recs[0].traceId).ai.status, 'done'); assert.equal(service.get(recs[1].traceId).ai.status, 'done')
  assert.equal(service.get(recs[2].traceId).ai.status, 'skipped'); assert.match(service.get(recs[2].traceId).ai.reason, /上限/)
  assert.equal(service.get(recs[3].traceId).ai.status, 'skipped')
  ai.dispose(); service.stopped = true
})

test('5 turning off revokes queued work and cancels in-flight; reopening does not backfill old queue', async () => {
  let calls = 0; let aborts = 0
  const adapter = { simulated: true, provider: 'test', model: 'm', async analyze(payload, signal) {
    calls++
    return new Promise((resolve, reject) => { const t = setTimeout(() => resolve({ risk:'medium', purpose:'p', rationale:'r', knownEffect:'e' }), 300); signal.addEventListener('abort', () => { aborts++; clearTimeout(t); reject(signal.reason || new Error('aborted')) }, { once: true }) })
  } }
  const { service, ai } = setup({ maxPerTask: 20, timeoutMs: 2000 }, adapter)
  await ai.setEnabled('root-ai', true)
  const r1 = await add(service); const r2 = await add(service); const r3 = await add(service)
  await sleep(20)
  assert.equal(calls, 1)
  await ai.setEnabled('root-ai', false)
  await sleep(20)
  assert.equal(aborts, 1); assert.equal(service.get(r1.traceId).ai.status, 'failed'); assert.match(service.get(r1.traceId).ai.reason, /关闭|取消/)
  assert.equal(service.get(r2.traceId).ai.status, 'skipped'); assert.equal(service.get(r3.traceId).ai.status, 'skipped')
  await ai.setEnabled('root-ai', true); await sleep(30)
  assert.equal(calls, 1); assert.equal(service.get(r2.traceId).ai.status, 'skipped'); assert.equal(service.get(r3.traceId).ai.status, 'skipped')
  ai.dispose(); service.stopped = true
})

test('5 timeout, invalid output and adapter throw fail closed with reason; no auto retry, no change to exit/source/tags', async () => {
  for (const behavior of ['hang', 'invalid', 'throw']) {
    const { service, ai } = setup({ timeoutMs: 55, double: { behavior } }, { simulated: true, provider: 'x', model: 'm', async analyze(payload, signal) {
      if (behavior === 'hang') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true }))
      if (behavior === 'throw') throw new Error('synthetic provider down')
      return { risk: 'safe', purpose: '', rationale: '', knownEffect: '' }
    } })
    // Use testDouble false override by custom adapter.
    await ai.setEnabled('root-ai', true)
    const r = await add(service, { summary: 'python3 run.py', primary: 'run', tags: ['run'], internalUnknown: true, exitCode: 7, phase: 'failed', resultSummary: 'exit 7' })
    const got = await done(service, r.traceId)
    assert.equal(got.ai.status, 'failed', behavior); assert.ok(got.ai.reason, behavior); assert.equal(got.ai.risk, null, behavior)
    assert.equal(got.exitCode, 7); assert.equal(got.phase, 'failed'); assert.equal(got.primary, 'run'); assert.deepEqual(got.tags, ['run'])
    ai.dispose(); service.stopped = true
  }
})

test('5 redacted bounded payload reaches test double, never raw credential or output, and model text is plain/redacted on persist', async () => {
  const seen = []
  const adapter = { simulated: true, provider: 'fake', model: 'fake', async analyze(payload) {
    seen.push(payload)
    return { risk: 'high', purpose: 'PURPOSE_MARKER_881\n<img src=x onerror=alert(1)>', rationale: 'because token=ModelLeakSecret4421', knownEffect: '未核验 password=EffectLeak2299', usage: { inputTokens: 100, outputTokens: 20 } }
  } }
  const { service, ai } = setup({}, adapter)
  await ai.setEnabled('root-ai', true)
  const r = await add(service, { summary: 'echo hi PASSWORD=PayloadSecret1111\n# 8000 bytes', resultSummary: 'ok token=ResultSecret2222', exitCode: 0 })
  const got = await done(service, r.traceId)
  assert.equal(seen.length, 1); const sent = JSON.stringify(seen[0])
  for (const s of ['PayloadSecret1111', 'ResultSecret2222']) assert.equal(sent.includes(s), false, s)
  assert.ok(seen[0].command.includes('[REDACTED'))
  const stored = JSON.stringify(got)
  for (const s of ['ModelLeakSecret4421', 'EffectLeak2299']) assert.equal(stored.includes(s), false, s)
  assert.equal(got.ai.risk, 'high'); assert.match(got.ai.rationale, /REDACTED/)
  assert.equal(got.exitCode, 0); assert.equal(got.primary, 'delete'); assert.equal(got.phase, 'completed')
  assert.equal(service.getSnapshot({ scope: 'task', rootSessionId: 'root-ai', filter: 'focus' }).counts.focus, 1)
  ai.dispose(); service.stopped = true
})

test('P1.2 6.1/6.3 real auto-analysis fails closed without any session append, llm prepare or network; simulated usage is separate', async () => {
  let sessionCalls = 0, llmCalls = 0, appended = 0
  const session = { id: 'root-real-route', requestHeader() { sessionCalls++; return { config: { provider: 'provider-current', model: 'model-current' } } }, append() { appended++ } }
  const ctx = { get(k) { return k === 'sessions' ? { get() { sessionCalls++; return session } } : k === 'llm' ? { prepareCall() { llmCalls++ } } : null } }
  const adapter = createHostLlmAdapter(ctx)
  const d = adapter.describe('root-real-route')
  assert.equal(d.available, false); assert.equal(d.provider, null); assert.match(d.reason, /辅助请求留痕|会话日志/); assert.equal(adapter.simulated, false)
  await assert.rejects(() => adapter.analyze({ traceId: 'tr_test' }, new AbortController().signal, { taskId: 'root-real-route' }), /真实自动解读已禁用/)
  assert.equal(sessionCalls, 0); assert.equal(llmCalls, 0); assert.equal(appended, 0)
  // Trusted provider metadata is accepted only from the adapter envelope; a usage object printed by the model is ignored.
  const envelopeAdapter = { simulated: false, provider: 'trusted-provider', model: 'trusted-model', async analyze() { return { output: { risk: 'low', purpose: 'p', rationale: 'r', knownEffect: 'e', usage: { inputTokens: 99999, outputTokens: 99999 } }, usage: { inputTokens: 15, outputTokens: 5 } } } }
  const { service, ai } = setup({}, envelopeAdapter)
  await ai.setEnabled('root-ai', true); const rec = await add(service); const doneRec = await done(service, rec.traceId)
  const st = ai.statusFor('root-ai')
  assert.equal(st.usedCalls, 1); assert.equal(st.inputTokens, 15); assert.equal(st.outputTokens, 5); assert.equal(st.simulatedUsage.calls, 0); assert.equal(doneRec.ai.usage.kind, 'provider')
  ai.dispose(); service.stopped = true
})

test('P1.2 6.3 preflight byte rejection does not consume budget, trusted model-reported usage is ignored, timeout after dispatch consumes once', async () => {
  let calls = 0
  const adapter = { simulated: false, provider: 'p', model: 'm', async analyze(payload) { calls++; if (calls === 1) return { output: { risk: 'low', purpose: 'p', rationale: 'r', knownEffect: 'e', usage: { inputTokens: 99999, outputTokens: 99999 } }, usage: { inputTokens: 20, outputTokens: 4 } }; return { output: { risk: 'unknown', purpose: 'p', rationale: 'r', knownEffect: '远端未确认' } } } }
  const { service, ai } = setup({ maxPerTask: 1, inputMaxBytes: 1024, maxOutputTokens: 64, timeoutMs: 50 }, adapter)
  await ai.setEnabled('root-ai', true)
  const oversized = await add(service, { summary: 'x'.repeat(4000) }); await sleep(30)
  assert.equal(calls, 0); const firstStatus = ai.statusFor('root-ai'); assert.equal(firstStatus.usedCalls, 0); assert.equal(firstStatus.preflightRejected, 1); assert.equal(firstStatus.inputTokens, null); assert.equal(service.get(oversized.traceId).ai.status, 'skipped'); assert.match(service.get(oversized.traceId).ai.reason, /超过上限.*未调用/)
  const normal = await add(service); const normalDone = await done(service, normal.traceId)
  assert.equal(calls, 1); assert.equal(normalDone.ai.status, 'done'); assert.deepEqual(normalDone.ai.usage, { inputTokens: 20, outputTokens: 4, calls: 1, kind: 'provider' }); const st = ai.statusFor('root-ai'); assert.equal(st.usedCalls, 1); assert.equal(st.inputTokens, 20); assert.equal(st.outputTokens, 4)
  // Missing trusted usage remains unknown rather than being invented from model text.
  const second = setup({ maxPerTask: 1, inputMaxBytes: 4096, timeoutMs: 30 }, { simulated: false, provider: 'p', model: 'm', async analyze() { return { output: { risk: 'low', purpose: 'p', rationale: 'r', knownEffect: 'e', usage: { inputTokens: 88888, outputTokens: 88888 } } } } })
  await second.ai.setEnabled('root-ai', true); const r2 = await add(second.service); const d2 = await done(second.service, r2.traceId); const s2 = second.ai.statusFor('root-ai')
  assert.equal(d2.ai.usage, null); assert.equal(s2.inputTokens, null); assert.equal(s2.outputTokens, null); assert.equal(s2.usageUnknownCalls, 1); assert.equal(s2.usedCalls, 1)
  const third = setup({ maxPerTask: 3, timeoutMs: 500 }, { simulated: false, provider: 'p', model: 'm', async analyze(p, signal) { await new Promise((resolve, reject) => signal.addEventListener('abort', () => reject(signal.reason), { once: true })) } })
  await third.ai.setEnabled('root-ai', true); const r3 = await add(third.service); await sleep(680); const d3 = third.service.get(r3.traceId); const s3 = third.ai.statusFor('root-ai')
  assert.equal(d3.ai.status, 'failed'); assert.equal(s3.usedCalls, 1); assert.equal(s3.usageUnknownCalls, 1); assert.equal(s3.inputTokens, null)
  ai.dispose(); service.stopped = true; second.ai.dispose(); second.service.stopped = true; third.ai.dispose(); third.service.stopped = true
})
