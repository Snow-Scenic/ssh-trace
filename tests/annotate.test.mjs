import test from 'node:test'; import assert from 'node:assert/strict'
import { TraceService } from '../lib/service.js'; import { emptyRecord } from '../lib/schema.js'; import { AiController, resolveRuntimeAnnotation } from '../lib/ai.js'
import { TraceObserver } from '../lib/observer.js'
class Table { constructor(){this.m=new Map()} get(k){const v=this.m.get(k);return v===undefined?undefined:structuredClone(v)} entries(){return [...this.m].map(([k,v])=>[k,structuredClone(v)])[Symbol.iterator]()} async put(k,v){this.m.set(k,structuredClone(v))} async deleteMany(ks){for(const k of ks)this.m.delete(k)} async delete(k){this.m.delete(k)} }
function setup(){const sh={operations:new Map(),meta:new Map()}; const domain={table(n){sh[n]||=new Map();return new Table(sh[n])}}; const service=new TraceService({domain,config:{},now:()=>new Date(),logger:{warn(){}}}); const ai=new AiController({service,config:{},logger:{warn(){}},adapter:null}); service.runtimeAnnotation=r=>resolveRuntimeAnnotation(r,ai,{operationAnnotation:()=>null}); return {service,ai,sh} }
let seq=0; async function add(s,p={}){const at=new Date(Date.now()+1000).toISOString();return s.request(emptyRecord({traceId:`tr_annot_${String(++seq).padStart(10,'0')}`,sourceSessionId:'root-annot',rootSessionId:'root-annot',workspaceId:'z:/farm',requestedAt:at,observedAt:at,requestedAtEstimated:false,phase:'completed',exitCode:0,toolName:'ssh_exec',origin:'plugin-direct',external:false,confidence:'direct',summary:'printf test && id -un',primary:'query',tags:['query'],deviceId:'linux-real',resultSummary:'exit 0: test',ai:null,...p}),{awaitDurable:true})}
function item(r,k='x'){return{traceId:r.traceId,revision:r.revision,risk:k==='fail'?'unknown':'low',purpose:'读取用户与运行结果',rationale:'只读命令，不含写操作；退出码需按真实回执解释',knownEffect:k==='fail'?'存在性检查未通过，不能推断删除':'命令正常返回，输出用户标识'}}
test('P1.2.1 annotate: manual on-demand opt-in, authorized settled task/revision/workspace validation, memory-only atomic cache and refresh of existing rows',async()=>{const {service:s,ai,sh}=setup();assert.equal(ai.statusFor('root-annot').available,false);assert.equal(ai.statusFor('root-annot').manualAvailable,true);assert.equal(ai.statusFor('root-annot').enabled,false);const old=await add(s,{requestedAt:new Date(Date.now()-60000).toISOString(),observedAt:new Date(Date.now()-60000).toISOString()});const expired=await add(s,{requestedAt:new Date(Date.now()-8*86400000).toISOString(),observedAt:new Date(Date.now()-8*86400000).toISOString()})
// With a supported task, manual opt-in works despite no provider adapter.
const status=await ai.setEnabled('root-annot',true);assert.equal(status.available,false);assert.equal(status.enabled,true);assert.equal(status.provider,'current-session-agent');assert.equal(status.manualAvailable,true)
const pid=Date.now()+2000;const rows=[];for(let i=0;i<3;i++){const at=new Date(pid+i).toISOString();rows.push(await add(s,{requestedAt:at,observedAt:at}))}
assert.throws(()=>ai.annotate('other', 'z:/farm',[item(rows[0])]),e=>e.code==='annotate-disabled');assert.throws(()=>ai.annotate('root-annot','z:/other',[item(rows[0])]),e=>e.code==='annotate-forbidden');assert.throws(()=>ai.annotate('root-annot','z:/farm',[item({...rows[0],revision:rows[0].revision+1})]),e=>e.code==='annotate-stale')
// Atomic batch validation: a bad second item must not commit the first.
assert.throws(()=>ai.annotate('root-annot','z:/farm',[item(rows[0]),{...item(rows[2]),traceId:expired.traceId}]),e=>e.code==='annotate-not-enabled-window');assert.equal(s.getSnapshot({scope:'task',rootSessionId:'root-annot'}).items.find(r=>r.traceId===rows[0].traceId).ai,null)
// Next-turn review may write back a settled record from the recent seven days even though it predates opt-in.
const backfill=ai.annotate('root-annot','z:/farm',[item(old)]);assert.equal(backfill.written,1);assert.equal(s.getSnapshot({scope:'task',rootSessionId:'root-annot',limit:10}).items.find(r=>r.traceId===old.traceId).ai.provider,'current-session-agent')
const done=ai.annotate('root-annot','z:/farm',[item(rows[0]),item(rows[1]),item(rows[2],'fail')]);assert.equal(done.written,3);assert.equal(done.mode,'on-demand');assert.equal(done.persisted,false);assert.ok(done.items.every(x=>x.annotationVersion>0))
// Raw cache/long-term projection is not modified by annotations.
for(const r of rows){const raw=s.cache.get(r.traceId);assert.equal(raw.ai,null);assert.equal(raw.revision,r.revision);assert.equal(raw.exitCode,0)}
const snap=s.getSnapshot({scope:'task',rootSessionId:'root-annot',limit:10});const marked=snap.items.filter(r=>done.items.some(x=>x.traceId===r.traceId));assert.equal(marked.length,3);assert.ok(marked.every(r=>r.ai.provider==='current-session-agent'&&r.ai.simulated===false&&r.ai.ephemeral===true&&r.aiCacheRevision>0&&r.ai.status==='done'));assert.equal(marked.find(r=>r.traceId===rows[2].traceId).ai.risk,'unknown')
const revs=Object.fromEntries(rows.map(r=>[r.traceId,r.revision]));const fresh=s.getSnapshot({scope:'task',rootSessionId:'root-annot',refreshIds:true,knownIds:Object.keys(revs),pendingIds:[],knownRevisions:revs,knownAiRevisions:Object.fromEntries(rows.map(r=>[r.traceId,0])),limit:100});assert.equal(fresh.items.length,3);const knownAi=Object.fromEntries(done.items.map(x=>[x.traceId,x.annotationVersion]));const quiet=s.getSnapshot({scope:'task',rootSessionId:'root-annot',refreshIds:true,knownIds:Object.keys(revs),pendingIds:[],knownRevisions:revs,knownAiRevisions:knownAi,limit:100});assert.equal(quiet.items.length,0)
await s.update(rows[0].traceId,{resultSummary:'exit 0: later'},{awaitDurable:true});const stale=s.getSnapshot({scope:'task',rootSessionId:'root-annot'}).items.find(r=>r.traceId===rows[0].traceId);assert.equal(stale.aiAnnotationStale,true);assert.equal(stale.aiCacheRevision,done.items[0].annotationVersion);ai.dispose()
// New Host/controller has no annotation cache and its raw record still has no AI body.
const sh2={operations:new Map(),meta:new Map()};const s2=new TraceService({domain:{table(n){return new Table(sh2[n])}},logger:{warn(){}}});const ai2=new AiController({service:s2,config:{},logger:{warn(){}},adapter:null});s2.runtimeAnnotation=r=>ai2.annotationFor(r);assert.equal(s2.cache.size,0);assert.equal(s2.metaTable.get('annotations'),undefined);assert.equal(ai2.annotations.size,0);assert.equal(s2.metaTable.get('annotations'),undefined);ai2.dispose()
})

test('P1.2.1 call-level manual annotation displays on a one-operation card without leaking to multi-step siblings', async () => {
  const { service:s, ai } = setup()
  await ai.setEnabled('root-annot', true)
  const at = new Date(Date.now() + 3000).toISOString()
  const op = (operationId, operationSeq, summary) => ({ operationId, operationSeq, primary:'query', tags:['query'], deviceId:'linux-real', summary })
  const single = await add(s, { requestedAt:at, observedAt:at, operations:[op('single:op:0', 0, 'ssh -V')] })
  const multi = await add(s, { requestedAt:at, observedAt:at, operations:[op('multi:op:0', 0, 'ssh demo hostname'), op('multi:op:1', 1, 'ssh demo whoami')] })
  const out = ai.annotate('root-annot', 'z:/farm', [item(single), item(multi)])
  assert.equal(out.written, 2)
  assert.deepEqual(out.items.map(x => x.displayed), [true, false])
  assert.equal(out.hiddenMultiStep, 1)
  assert.match(out.message, /多步骤调用/)
  const calls = s.getSnapshot({ scope:'task', rootSessionId:'root-annot', limit:10 }).items
  assert.equal(calls.length, 2)
  assert.ok(calls.every(r => r.ai?.provider === 'current-session-agent'))
  const operations = s.getSnapshot({ scope:'task', view:'operations', rootSessionId:'root-annot', limit:10 }).items
  assert.equal(operations.length, 3)
  const shown = operations.filter(r => r.ai?.status === 'done')
  assert.equal(shown.length, 1)
  assert.equal(shown[0].traceId, single.traceId)
  assert.equal(shown[0].operationId, 'single:op:0')
  assert.equal(shown[0].ai.provider, 'current-session-agent')
  assert.equal(shown[0].ai.ephemeral, true)
  assert.equal(shown[0].aiCacheRevision, out.items[0].annotationVersion)
  assert.equal(ai.annotationFor({ ...shown[0], operationId:'single:op:wrong' }), null)
  assert.ok(operations.filter(r => r.traceId === multi.traceId).every(r => !r.ai))
  ai.dispose()
})

test('P1.2.1 own ssh_exec receipt is never overwritten by generic observer result hook',()=>{let mutate=0,update=0;const service={mutate(){mutate++},update(){update++},clearActive(){update++}};const o=new TraceObserver({},service,{});o.ownToolNames=new Set(['ssh_exec','ssh_trace_search','ssh_trace_annotate']);o.onResult({name:'ssh_exec',callId:'c1',agent:{}},{isError:false});assert.equal(mutate,0);assert.equal(update,0)})