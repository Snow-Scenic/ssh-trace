/** Isolated production pipeline for README screenshots. Synthetic host/model bridge only; no SSH, credentials or real history. */
import { TraceService } from '../lib/service.js'
import { TraceObserver } from '../lib/observer.js'
import { AiController } from '../lib/ai.js'
import { TurnSummaryController } from '../lib/turn-summary.js'
import { __testing } from '../index.js'
import { assessCompatibility, publicCompatibility } from '../lib/compatibility.js'

const quiet = { warn() {} }
const ISO = '2026-12-17T11:30:00.000Z'
const clone = value => JSON.parse(JSON.stringify(value))
const sanitizeQuery = __testing.sanitizeQuery

export function pipeline(root) {
  const tables = { operations: new Map(), meta: new Map() }
  const domain = { table(name) { const m = tables[name] ??= new Map(); return { get: k => structuredClone(m.get(k)), entries: () => structuredClone(m).entries(), put: async (k, v) => { m.set(k, structuredClone(v)) }, delete: async k => m.delete(k), deleteMany: async ks => ks.forEach(k => m.delete(k)) } } }
  const service = new TraceService({ domain, config: {}, logger: quiet })
  const observer = new TraceObserver({}, service, {}, quiet)
  // Local host workspace is synthetic Windows-style; it is not a known remote POSIX cwd.
  const session = { id: root, header: { id: root, cwd: 'C:/synthetic-workspace' } }
  const agent = { ...session, session }
  const ctx = { get: k => k === 'sessions' ? { list: () => [session] } : undefined }
  const ai = new AiController({ service, config: { defaultAutoEnabled: true }, logger: quiet, adapter: null })
  const ctrl = new TurnSummaryController({ ctx, service, observer, ai, logger: quiet })
  service.runtimeTurnSummary = (r, g) => ctrl.forGroup(r, g.turn, g.deviceId)
  service.runtimeAnnotation = r => r.operationId ? ctrl.operationAnnotation(r) : ai.annotationFor(r)
  service.compatibility = assessCompatibility({ get: k => k === 'tools' ? {} : k === 'connection' ? { rpc: { handle() {} } } : undefined, runtime: { version: '0.3.0-rc.3' } }, { tools: { historySearch: true, manualAnnotate: true, evidence: true, turnAnnotate: true }, toolErrors: {}, reminderAvailable: true, storageAvailable: true, projectionAvailable: true, rpcAvailable: true, observerChannels: Object.fromEntries(['tools/pre-execute', 'tools/execute', 'tools/result', 'session/event'].map(k => [k, { available: true }])) })
  let seq = 0
  async function settle() { await Promise.all([...service.chains.values()]); await Promise.all([...service.inflightWrites]) }
  async function emit(command) {
    const exec = { name: 'bash', agent, callId: 'readme-' + (++seq), arguments: { command, description: '' } }
    observer.onPreExecute(exec); observer.onDispatch(exec); observer.onResult(exec, { isError: false, content: [] }); await settle()
  }
  async function snapshot(extra = {}) {
    const q = sanitizeQuery({ scope: 'task', rootSessionId: root, view: 'operations', ...extra })
    const value = service.getSnapshot(q)
    value.ai = ai.statusFor(root)
    value.historyQueryEnabled = service.historyQueryEnabled
    value.compatibility = publicCompatibility(service.compatibility)
    return clone(value)
  }
  return { tables, service, observer, ai, ctrl, agent, caller: { agent }, emit, snapshot, settle }
}

async function withClock(fn) {
  const realNow = Date.now
  Date.now = () => Date.parse(ISO)
  try { return await fn() } finally { Date.now = realNow }
}

/** One synthetic main-agent call -> observer -> service -> Host query/snapshot -> simulated structured model summaries -> validators. */
export async function buildReadmeSnapshots() {
  return withClock(async () => {
    const result = {}
    {
      const root = 'readme-main-four', p = pipeline(root), command = 'ssh demo@host.example "ls -ld demo; mkdir \'demo/Trial A\'; ls -ld \'demo/Trial A\'; rmdir \'demo/Trial A\'"'
      await p.observer.onSessionEvent(p.agent, { type: 'turn/start', seq: 1, time: Date.now(), data: { turn: 4 } })
      await p.emit(command)
      // Structured choices only: refs/task are model inputs; text and statistics are generated below by production code.
      let evidence = JSON.parse((await p.ctrl.definitionEvidence().execute({}, p.caller)).text)
      if (!evidence.ok) throw new Error('README evidence failed: ' + JSON.stringify(evidence))
      const g = evidence.groups[0], refs = g.operations.map(o => o.ref)
      const submitted = JSON.parse((await p.ctrl.definitionAnnotate().execute({ batchRef: evidence.batchRef, summaries: [{ groupId: g.groupId, refs, task: 'directory_lifecycle_check' }] }, p.caller)).text)
      if (!submitted.ok) throw new Error('README simulated submit rejected: ' + JSON.stringify(submitted))
      const snap = await p.snapshot({ view: 'operations', limit: 100 })
      result.after = { snapshot: snap, evidence, submitted, input: command, stored: clone([...p.ctrl.stored.values()]), operations: clone([...p.service.cache.values()][0].operations) }
    }
    for (const enabled of [false, true]) {
      const root = 'readme-ai-' + (enabled ? 'on' : 'off'), p = pipeline(root), command = 'ssh demo@host.example "chmod -R 777 project"'
      await p.observer.onSessionEvent(p.agent, { type: 'turn/start', seq: 1, time: Date.now(), data: { turn: 2 } })
      await p.emit(command)
      await p.ai.setEnabled(root, false)
      let evidence = null, submitted = null
      if (enabled) {
        await p.ai.setEnabled(root, true)
        evidence = JSON.parse((await p.ctrl.definitionEvidence().execute({}, p.caller)).text)
        if (!evidence.ok) throw new Error('README evidence failed: ' + JSON.stringify(evidence))
        const g = evidence.groups[0], op = g.operations[0]
        submitted = JSON.parse((await p.ctrl.definitionAnnotate().execute({
          batchRef: evidence.batchRef,
          summaries: [{ groupId: g.groupId, refs: g.operations.map(o => o.ref), task: 'permission_relaxation', risks: ['recursive_permission_broadening'] }],
          interpretations: [{ operationId: op.ref, purpose: 'change_permissions', scope: 'recursive_subtree', risks: ['recursive_permission_broadening', 'other_users_may_modify'] }],
        }, p.caller)).text)
        if (!submitted.ok) throw new Error('README simulated submit rejected: ' + JSON.stringify(submitted))
      }
      const snap = await p.snapshot({ view: 'operations', limit: 100 })
      result[enabled ? 'on' : 'off'] = { snapshot: snap, evidence, submitted, input: command, stored: clone([...p.ctrl.stored.values()]), annotations: clone([...p.ctrl.interpretations.values()]), operations: clone([...p.service.cache.values()][0].operations) }
    }
    return result
  })
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].replace(/\\/g, '/').split('/').pop())) {
  const r = await buildReadmeSnapshots()
  for (const k of ['after', 'off', 'on']) {
    const x = r[k].snapshot
    console.log('\n===', k, '===')
    console.log(JSON.stringify({ counts: x.counts, total: x.total, ai: { enabled: x.ai.enabled, available: x.ai.available, manualAvailable: x.ai.manualAvailable }, items: x.items.map(i => ({ primary: i.primary, summary: i.summary, agentLabel: i.agentLabel, deviceLabel: i.deviceLabel, turn: i.turn, ai: i.ai?.status, roundAi: i.ai?.round?.status })) }, null, 2))
    console.log('stored', JSON.stringify(r[k].stored)); console.log('annotations', JSON.stringify(r[k].annotations || []))
  }
}
