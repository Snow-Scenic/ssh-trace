import test from 'node:test'
import assert from 'node:assert/strict'
import { TurnSummaryController, HISTORY_REVIEW_REMINDER } from '../lib/turn-summary.js'
import { canonicalWorkspace } from '../lib/history-search.js'

function dshHarness(now = Date.now()) {
  const workspaceId = canonicalWorkspace('C:/demo')
  const cache = new Map()
  const active = new Set()
  const turnStates = new Set()
  const states = new Map([['C1', { enabled:true, enabledAt:now }]])
  const ai = {
    states, capability:null,
    statusFor(root) { const s = states.get(root); return { enabled:Boolean(s?.enabled), available:false, manualAvailable:true } },
  }
  const observer = { agentInfo: () => ({ rootSessionId:'C1' }), turns:new Map() }
  const service = { cache, active, turnStates, getSnapshot() { return { items:[], turnGroups:[] } } }
  const ctrl = new TurnSummaryController({ ctx:{}, service, observer, ai, logger:{ warn() {} }, now:() => now })
  const agent = { id:'C1', header:{ cwd:'C:/demo' }, session:{ id:'C1', header:{ cwd:'C:/demo' } } }
  const decision = { kind:'enter', messages:[{ role:'user', content:[{ type:'text', text:'original task' }] }] }
  const preStep = () => ctrl.preStep({ agent, turn:2, step:1, signal:{ aborted:false } }, async () => decision)
  const record = (id, at, workspace = workspaceId) => cache.set(id, { traceId:id, rootSessionId:'C1', sourceSessionId:'C1', workspaceId:workspace, requestedAt:new Date(at).toISOString(), observedAt:new Date(at).toISOString(), phase:'completed', tags:['query'], primary:'query' })
  return { ctrl, states, record, preStep, decision, now, workspaceId }
}

test('DSH next-model-step reminder reviews only retained pre-enable records in the last seven days, once per opt-in', async () => {
  const f = dshHarness()
  f.record('tr_recent0001', f.now - 60000)
  f.record('tr_expired001', f.now - 8 * 86400000)
  f.record('tr_other00002', f.now - 60000, 'z:/other')
  const first = await f.preStep()
  assert.equal(first.messages.length, 2)
  assert.equal(first.messages[0].role, 'user')
  assert.equal(first.messages[1].role, 'user')
  assert.equal(first.messages[1].source.kind, 'ssh-trace')
  assert.equal(first.messages[1].source.sections[0].name, 'ssh-trace-history')
  assert.match(first.messages[1].content[0].text, /最近 7 天/)
  assert.ok(first.messages[1].content[0].text.includes(HISTORY_REVIEW_REMINDER))
  assert.equal(f.ctrl.counters.historyReminders, 1)
  assert.equal(f.ctrl.historyBackfillAvailable('C1', f.workspaceId, f.now + 1), true)
  assert.equal(f.ctrl.historyBackfillAvailable('C1', 'q:/none', f.now + 1), false)
  const repeat = await f.preStep()
  assert.equal(repeat.messages.length, 1)
  assert.equal(f.ctrl.counters.historyReminders, 1)
  f.ctrl.clearTaskMemory('C1')
  f.states.set('C1', { enabled:true, enabledAt:f.now + 1000 })
  const reopened = await f.preStep()
  assert.equal(reopened.messages.length, 2)
  assert.equal(f.ctrl.counters.historyReminders, 2)
  f.states.set('C1', { enabled:false, enabledAt:f.now + 1000 })
  assert.deepEqual(await f.preStep(), f.decision)
})

test('DSH reminder requires a pre-enable retained record and never changes the downstream decision', async () => {
  const f = dshHarness()
  f.record('tr_expired001', f.now - 8 * 86400000)
  f.record('tr_other00002', f.now - 60000, 'z:/other')
  assert.deepEqual(await f.preStep(), f.decision)
  f.states.set('C1', { enabled:true, enabledAt:f.now + 1000 })
  f.record('tr_newer00001', f.now + 2000)
  assert.deepEqual(await f.preStep(), f.decision)
  assert.equal(f.ctrl.counters.historyReminders, 0)
  const aborted = await f.ctrl.preStep({ agent:{ id:'C1', header:{ cwd:'C:/demo' }, session:{ id:'C1', header:{ cwd:'C:/demo' } } }, turn:2, step:1, signal:{ aborted:true } }, async () => f.decision)
  assert.deepEqual(aborted, f.decision)
})
