import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { DSH_ENGINE_RANGE, assessCompatibility, publicCompatibility, runtimeVersionFrom, installedRuntimeVersion, openStorageDomain } from '../lib/compatibility.js'
import { TraceObserver } from '../lib/observer.js'
import { AiController } from '../lib/ai.js'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'))

async function hostEvaluator() {
  const anchor = process.env.DSH_INSTALL_DIR
  if (!anchor) return null
  const dir = path.resolve(anchor, '../dsh-app-boot')
  const file = path.join(dir, 'lib', 'index.js')
  if (!fs.existsSync(file)) return null
  const mod = await import(pathToFileURL(file).href)
  return typeof mod.evaluatePluginCompatibility === 'function' ? mod.evaluatePluginCompatibility : null
}

test('P13 engine declaration: real package+lock use bounded SemVer and host evaluator matches full matrix', async () => {
  assert.equal(DSH_ENGINE_RANGE, '>=0.3.0-rc.1 <1.0.0-0')
  assert.match(manifest.version, /^\d+\.\d+\.\d+$/)
  const readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8')
  assert.ok(readme.includes('当前版本 **' + manifest.version + '**'))
  assert.ok(readme.includes('版本 **' + manifest.version + '**、已启用'))
  assert.equal(manifest.engines.dsh, DSH_ENGINE_RANGE)
  assert.equal(lock.version, manifest.version)
  assert.equal(lock.packages[''].version, manifest.version)
  assert.equal(lock.packages[''].engines.dsh, DSH_ENGINE_RANGE)
  assert.equal(/^[><=~^]/.test(DSH_ENGINE_RANGE), true)
  assert.equal(DSH_ENGINE_RANGE.includes('*'), false)
  let evaluate = await hostEvaluator()
  if (!evaluate) { test.skip('host evaluator unavailable (set DSH_INSTALL_DIR)'); return }
  const allowed = new Set(['0.3.0-rc.1','0.3.0-rc.2','0.3.0-rc.3','0.3.0-rc.4','0.3.0','0.3.1-rc.1','0.3.1','0.3.99','0.4.0-alpha.1','0.4.0','0.9.1'])
  for (const v of ['0.2.9','0.3.0-beta.2','0.3.0-rc.1','0.3.0-rc.2','0.3.0-rc.3','0.3.0-rc.4','0.3.0','0.3.1-rc.1','0.3.1','0.3.99','0.4.0-alpha.1','0.4.0','0.9.1','1.0.0-rc.1','1.0.0']) {
    const actual = evaluate(manifest, {}, v)
    assert.equal(Boolean(actual), !allowed.has(v), `actual package ${v}: ${JSON.stringify(actual)}`)
    if (actual) assert.equal(actual.exempted, false)
    const oldManifest = { ...manifest, engines: { dsh: '0.3.0-rc.1' } }
    assert.equal(Boolean(evaluate(oldManifest, {}, v)), v !== '0.3.0-rc.1', `old exact ${v}`)
  }
})

const toolsFull = { register() { return () => {} } }
function ctxFull() {
  const all = { tools: toolsFull, connection: { rpc: { handle() {} } }, storageDomain: { open() {} } }
  return { get: k => all[k], runtime: { version: '0.3.0-rc.3' } }
}
const fullState = () => ({ tools: { historySearch:true, manualAnnotate:true, evidence:true, turnAnnotate:true }, observerChannels: Object.fromEntries(['tools/pre-execute','tools/execute','tools/result','session/event'].map(k => [k,{available:true}])), reminderAvailable:true, storageAvailable:true, projectionAvailable:true, rpcAvailable:true, now: () => 123 })

test('P13 capability report: complete rc3-like interfaces ok; missing optional AI/tools/reminder degrade only affected features', () => {
  const ok = assessCompatibility(ctxFull(), fullState())
  assert.equal(ok.status,'ok'); assert.equal(ok.engineRange,DSH_ENGINE_RANGE); assert.equal(ok.hostVersion,'0.3.0-rc.3'); assert.equal(ok.features.ai.available,true); assert.equal(ok.features.observer.complete,true); assert.deepEqual(ok.gaps,[])
  const noTools = { get: k => k === 'tools' ? undefined : ctxFull().get(k) }
  const noToolsState = { ...fullState(), tools: {}, reminderAvailable:false, rpcAvailable:true, now:() => 123 }
  const a = assessCompatibility(noTools,noToolsState)
  assert.equal(a.status,'degraded'); assert.equal(a.features.tools.available,false); assert.equal(a.features.ai.available,false); assert.equal(a.features.ai.localFallback,true); assert.equal(a.features.rpc.available,true); assert.equal(a.features.observer.available,true); assert.ok(a.gaps.some(g=>g.feature==='tools')); assert.ok(a.gaps.some(g=>g.feature==='ai'))
  const noReminder = assessCompatibility(ctxFull(), { ...fullState(), reminderAvailable:false, reminderError:'agent/pre-step absent', now:()=>123 })
  assert.equal(noReminder.features.ai.available,false); assert.equal(noReminder.features.tools.available,true); assert.ok(noReminder.gaps.find(g=>g.feature==='ai').reason.includes('agent/pre-step'))
  const partialTools = assessCompatibility(ctxFull(), { ...fullState(), tools:{ historySearch:true,turnAnnotate:true,evidence:false,manualAnnotate:false }, toolErrors:{ evidence:'schema rejected' }, now:()=>123 })
  assert.equal(partialTools.features.tools.available,true); assert.equal(partialTools.features.ai.available,false); assert.ok(partialTools.gaps.some(g=>g.feature==='evidence'&&g.reason==='schema rejected'))
})

test('P13 capability report: observer channel loss, unknown session fields, storage failure and RPC loss remain independent and honest', () => {
  const obs = { ...Object.fromEntries(['tools/pre-execute','tools/execute','tools/result','session/event'].map(k => [k,{available:true}])), 'tools/result':{available:false,reason:'payload shape changed'} }
  const r = assessCompatibility(ctxFull(), { ...fullState(), observerChannels:obs, storageAvailable:false, storageError:'disk unavailable', rpcAvailable:false, now:()=>123 })
  assert.equal(r.status,'degraded'); assert.equal(r.features.observer.available,true); assert.equal(r.features.observer.complete,false); assert.equal(r.features.storage.mode,'memory-only'); assert.equal(r.features.rpc.available,false); assert.equal(r.features.ai.available,true)
  assert.ok(r.gaps.some(g=>g.feature==='observer'&&g.reason.includes('tools/result'))); assert.ok(r.gaps.some(g=>g.feature==='storage'&&g.reason.includes('disk'))); assert.ok(r.gaps.some(g=>g.feature==='rpc'))
  const pub = publicCompatibility(r); assert.equal(pub.features.storage,'memory-only'); assert.ok(pub.gaps.some(g=>g.feature==='observer'&&g.reason.includes('tools/result')),'diagnostic names the affected optional interface'); assert.ok(pub.gaps.some(g=>g.feature==='storage'&&g.reason.includes('disk unavailable'))); assert.ok(JSON.stringify(pub).length < 4000)
  assert.equal(assessCompatibility(ctxFull(), { ...fullState(), hostVersion:'0.9.42', now:()=>123 }).hostVersion,'0.9.42')
  assert.equal(runtimeVersionFrom({}), 'unknown')
  assert.equal(installedRuntimeVersion({ DSH_INSTALL_DIR:'Z:/does-not-exist' }), 'unknown')
  if (process.env.DSH_INSTALL_DIR) assert.match(installedRuntimeVersion(),/^\d+\.\d+\.\d+/)
})

test('P13 runtime degradation: observer keeps remaining subscriptions, disposes idempotently and AI capability blocks enable/submission without touching local data', async () => {
  let disposed = 0, calls = 0
  const ctxOn = { on(name) { calls++; if (name === 'tools/result') throw new Error('result event schema changed'); return () => { disposed++ } } }
  const obs = new TraceObserver(ctxOn, {}, {}, { warn() {} }); const stop = obs.start()
  assert.equal(obs.channels['tools/pre-execute'].available,true); assert.equal(obs.channels['tools/result'].available,false); assert.ok(obs.gaps.includes('tools/result')); assert.equal(calls,4)
  stop(); stop(); assert.equal(disposed,3); assert.equal(obs.metrics.size,0); assert.equal(obs.aliases.size,0)
  const noOn = new TraceObserver({}, {}, {}, { warn() {} }); noOn.start(); assert.equal(Object.values(noOn.channels).every(x=>!x.available),true); assert.equal(noOn.gaps.length,4); noOn.dispose()
  const store = new Map(), ai = new AiController({ service: { cache:new Map(), subscribe(){return()=>{}}, update:async()=>{}, metaTable:null }, config:{defaultAutoEnabled:true}, logger:{warn(){}}, adapter:null })
  ai.setCapability({ available:false, reason:'AI evidence tool unavailable' })
  const status = ai.statusFor('C1'); assert.equal(status.available,false); assert.equal(status.manualAvailable,false); assert.equal(status.enabled,false); assert.match(status.reason,/本地记录/); await assert.rejects(()=>ai.setEnabled('C1',true),/AI evidence tool unavailable/); assert.equal(ai.annotations.size,0); assert.equal(store.size,0)
  ai.capability = null; assert.equal(ai.statusFor('C1').manualAvailable,true)
})

test('P13 reload storage: bounded retry only for transient already-open; fresh handle after old closes; permanent/foreign errors fall back without force',async()=>{
  const spec={name:'ssh_trace'};let calls=0,closed=false
  const facility={async open(s){calls++;if(!closed)throw Object.assign(new Error("domain 'ssh_trace' is already open"),{code:'already-open'});return {name:s.name,fresh:true}},get(name){return closed?undefined:{name}}}
  const pending=openStorageDomain(facility,spec,{waitMs:200,intervalMs:15});await new Promise(r=>setTimeout(r,25));closed=true;const opened=await pending;assert.equal(opened.domain.fresh,true);assert.equal(opened.reason,null);assert.ok(calls>=2)
  let badCalls=0;const denied=await openStorageDomain({async open(){badCalls++;throw Object.assign(new Error('invalid-record secret-body'),{code:'invalid-record'})}},spec,{waitMs:100,intervalMs:5});assert.equal(denied.domain,null);assert.equal(badCalls,1);assert.match(denied.reason,/invalid-record/)
  let stuck=0;const memory=await openStorageDomain({async open(){stuck++;throw Object.assign(new Error('still closing'),{code:'already-open'})}},spec,{waitMs:12,intervalMs:4});assert.equal(memory.domain,null);assert.match(memory.reason,/旧实例关闭中/);assert.ok(stuck>=1)
  let orphanClosed=false,orphanCalls=0;const orphan={get(name){return orphanClosed?undefined:{close:async()=>{orphanClosed=true}}}};const recovered=await openStorageDomain({...orphan,async open(s){orphanCalls++;if(!orphanClosed)throw Object.assign(new Error('already-open'),{code:'already-open'});return {name:s.name,reclaimed:true}}},spec,{waitMs:300,intervalMs:5});assert.equal(recovered.domain.reclaimed,true);assert.equal(orphanClosed,true);assert.ok(orphanCalls>=2)
  const missing=await openStorageDomain(null,spec);assert.equal(missing.domain,null);assert.match(missing.reason,/不可用/)
})

test('DSH reports the loaded package version without exposing installation paths',()=>{
  const report=publicCompatibility(assessCompatibility(ctxFull(),fullState()))
  assert.equal(report.pluginVersion,manifest.version)
  assert.equal(JSON.stringify(report).includes(root),false)
})
