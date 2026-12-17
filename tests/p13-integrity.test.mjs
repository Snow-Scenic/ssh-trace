import test from 'node:test'; import assert from 'node:assert/strict'
import { TraceService } from '../lib/service.js'; import { TraceObserver } from '../lib/observer.js'; import { AiController } from '../lib/ai.js'; import { TurnSummaryController } from '../lib/turn-summary.js'; import { MAX_OPERATIONS_PER_TRACE } from '../lib/schema.js'
import { formatReadout, parseCsv, projectRecord } from '../lib/readout.js'
import { analyzeCommand } from '../lib/command-model.js'

function fixture(){
  const tables={operations:new Map(),meta:new Map()}
  const domain={table(n){const m=tables[n]??=new Map();return{get:k=>structuredClone(m.get(k)),entries:()=>structuredClone(m).entries(),put:async(k,v)=>{m.set(k,structuredClone(v))},delete:async k=>m.delete(k),deleteMany:async ks=>ks.forEach(k=>m.delete(k))}}}
  const service=new TraceService({domain,config:{},logger:{warn(){}}});const observer=new TraceObserver({},service,{});const sessions=['C1','C2'].map(id=>({id,header:{id,cwd:'C:/demo'}}));const ctx={get:k=>k==='sessions'?{list:()=>sessions}:undefined};const agent={...sessions[0],session:sessions[0]}
  const ai=new AiController({service,config:{defaultAutoEnabled:true},logger:{warn(){}},adapter:null});const ctrl=new TurnSummaryController({ctx,service,observer,ai,logger:{warn(){}}});service.runtimeTurnSummary=(root,g)=>ctrl.forGroup(root,g.turn,g.deviceId);service.runtimeAnnotation=r=>r.operationId?ctrl.operationAnnotation(r):ai.annotationFor(r);ai.onAiDisabled=t=>ctrl.clearTaskMemory(t);let seq=0
  async function settle(){await Promise.all([...service.chains.values()]);await Promise.all([...service.inflightWrites])}
  async function start(turn=1){await observer.onSessionEvent(agent,{type:'turn/start',seq:++seq,time:Date.now(),data:{turn}})}
  async function emit(command){const exec={name:'bash',agent,callId:'u'+ ++seq,arguments:{command,description:''}};observer.onPreExecute(exec);observer.onDispatch(exec);observer.onResult(exec,{isError:false,content:[]});await settle();return exec.callId}
  const caller={agent}
  return{tables,domain,service,observer,ai,ctrl,settle,start,emit,caller,agent}
}
const q={scope:'task',rootSessionId:'C1',view:'operations'}
const meta={timezoneOffsetMinutes:-480,timezone:'Asia/Shanghai',rangeLabel:'today',filterLabel:'delete',generatedAt:'2026-12-17T00:00:00Z',coverageGaps:[]}

test('P13 one outer call: 63/64/65/100 visible steps retain all unique IDs in order; last delete survives, filters and serialization agree',async()=>{
  for(const n of [63,64,65,100]){
    const f=fixture();await f.start();const steps=[...Array(n-1).fill('pwd'),'rmdir -- final_one'];const input='ssh demo@host.example "'+steps.join('; ')+'"'
    await f.emit(input)
    const [parent]=f.service.cache.values();assert.equal(parent.operations.length,n);assert.equal(parent.operationsRecognized,n);assert.equal(parent.operationsRetained,n);assert.equal(parent.operationsOmitted,0);assert.equal(parent.operationsTruncated,false);assert.equal(new Set(parent.operations.map(o=>o.operationId)).size,n)
    const last=parent.operations.at(-1);assert.equal(last.operationSeq,n-1);assert.equal(last.primary,'delete');assert.equal(parent.operations.filter(o=>o.primary==='query').length,n-1)
    const snap=f.service.getSnapshot({...q,limit:200});assert.equal(snap.total,n);assert.equal(snap.items.length,n);assert.deepEqual(snap.items.map(o=>o.operationSeq),Array.from({length:n},(_,i)=>i));assert.equal(snap.counts.query,n-1);assert.equal(snap.counts.delete,1);assert.equal(snap.items.at(-1).operationId,last.operationId)
    const ids=[];let cursor=null;do{const page=f.service.getSnapshot({...q,limit:7,cursor});ids.push(...page.items.map(o=>o.operationId));cursor=page.nextCursor}while(cursor);assert.deepEqual(ids,snap.items.map(o=>o.operationId));assert.equal(new Set(ids).size,n)
    const only=f.service.getSnapshot({...q,filter:'delete'});assert.equal(only.total,1);assert.equal(only.items[0].operationId,last.operationId);assert.match(only.items[0].summary,/rmdir -- final_one/);assert.equal(only.items[0].primary,'delete');assert.equal(only.counts.delete,1)
    const single=f.service.getSnapshot({...q,operationId:last.operationId});assert.equal(single.total,1);const row=single.items[0];assert.equal(row.primary,'delete')
    const txt=formatReadout('txt',[row],meta);assert.ok(txt.includes(row.traceId));assert.ok(txt.includes('rmdir -- final_one'));assert.ok(!txt.includes('pwd'))
    const csv=parseCsv(formatReadout('csv',[row],meta));assert.equal(csv.length,2);assert.equal(csv[1][14],row.traceId);assert.match(csv[1][4],/rmdir -- final_one/);assert.ok(!csv[1][4].includes('pwd'))
    const json=JSON.parse(formatReadout('json',[row],meta));assert.equal(json.count,1);assert.equal(json.records[0].traceId,row.traceId);assert.match(json.records[0].command,/rmdir -- final_one/);assert.ok(!json.records[0].command.includes('pwd'))
    const snapshot=f.service.beginReadout({...q,filter:'delete'});assert.equal(snapshot.total,1);const exportPage=f.service.readReadoutPage({token:snapshot.token,offset:0,limit:100});assert.equal(exportPage.rows.length,1);assert.equal(exportPage.rows[0].operationId,last.operationId)
    // A fresh production service parses every persisted parent record through TraceRecordSchema.
    const reopened=new TraceService({domain:f.domain,config:{},logger:{warn(){}}});assert.equal(reopened.failedIds.size,0);assert.equal(reopened.getSnapshot({...q,limit:200}).total,n);assert.equal(reopened.getSnapshot({...q,filter:'delete'}).items[0].operationId,last.operationId)
    await reopened.dispose()
  }
})

for(const n of [65,100]){
  test(`P13 evidence ${n} retained facts: counts and last delete interpretation; inspect_only rejected without writes, selected-delete discloses scope`,async()=>{
    const f=fixture();await f.start();const steps=[...Array(n-1).fill('pwd'),'rmdir -- final_one'];await f.emit('ssh demo@host.example "'+steps.join('; ')+'"')
    const p=JSON.parse((await f.ctrl.definitionEvidence().execute({},f.caller)).text);assert.equal(p.ok,true);assert.equal(p.counts.operations,n);assert.equal(p.counts.retainedOperations,n);assert.equal(p.counts.omittedOperations,0);assert.equal(p.counts.omittedFacts,0);assert.equal(p.counts.omittedRiskOperations,0);assert.equal(p.counts.coverageComplete,true);assert.equal(p.groups.length,1);assert.equal(p.groups[0].operations.length,n);assert.equal(p.groups[0].operations.at(-1).action,'delete')
    const g=p.groups[0],last=g.operations.at(-1)
    const bad=JSON.parse((await f.ctrl.definitionAnnotate().execute({batchRef:p.batchRef,summaries:[{groupId:g.groupId,task:'inspect_only'}]},f.caller)).text);assert.equal(bad.ok,false);assert.equal(bad.written,0);assert.equal(f.ctrl.stored.size,0);assert.equal(f.tables.meta.has('turn_summaries'),false)
    const p2=JSON.parse((await f.ctrl.definitionEvidence().execute({},f.caller)).text),g2=p2.groups[0],del=g2.operations.at(-1)
    const out=JSON.parse((await f.ctrl.definitionAnnotate().execute({batchRef:p2.batchRef,summaries:[{groupId:g2.groupId,refs:[del.ref],task:'mixed_operations'}],interpretations:[{operationId:del.ref,purpose:'remove_empty_directory',scope:'empty_directory_only',risks:['writes_state_possible','fails_if_not_empty','no_recursive_delete']}]},f.caller)).text)
    assert.equal(out.ok,true);assert.equal(out.written,1);assert.equal(out.interpretations,1)
    const saved=f.service.runtimeTurnSummary('C1',{turn:1,deviceId:g2.deviceId});assert.ok(saved);assert.ok(saved.text.includes(`本轮共 ${n} 个可见操作`),saved.text);assert.ok(saved.text.includes('模型重点分析其中 1 条'),saved.text);assert.ok(saved.text.includes(`其余 ${n-1} 条未纳入语义推断`),saved.text);assert.deepEqual(saved.refs,[del.ref])
    const hit=[...f.ctrl.interpretations.values()][0];assert.ok(hit.text.includes(`本轮共 ${n} 个可见操作，此单步结论仅分析其中1条`));assert.ok(!hit.text.includes('本轮共 1 个可见操作'))
    // The ephemeral annotation is keyed by the persisted operation ID and parent revision, never by the public opaque ref.
    const actual=f.service.getSnapshot({...q,limit:200}).items.at(-1);assert.equal(actual.operationSeq,n-1);const shown=f.service.runtimeAnnotation(actual);assert.equal(shown?.ai?.status,'done');assert.ok(shown.ai.simulated===false)
  })
}

test('P13 bounded capacity: exactly 256 retained; 257 keeps trailing risk, reports one omitted safe step, never allows inspect_only from partial evidence',async()=>{
  const cap=MAX_OPERATIONS_PER_TRACE;assert.equal(cap,256)
  const exact=fixture();await exact.start();await exact.emit('ssh demo@host.example "'+Array(cap).fill('pwd').join('; ')+'"')
  let parent=[...exact.service.cache.values()][0];assert.equal(parent.operationsRecognized,cap);assert.equal(parent.operationsRetained,cap);assert.equal(parent.operationsOmitted,0);assert.equal(parent.operationsTruncated,false);assert.deepEqual(parent.operations.map(o=>o.operationSeq),Array.from({length:cap},(_,i)=>i))
  let p=JSON.parse((await exact.ctrl.definitionEvidence().execute({},exact.caller)).text);assert.equal(p.counts.coverageComplete,true);assert.equal(p.counts.operations,cap);assert.equal(p.counts.omittedOperations,0)
  assert.equal(exact.service.getSnapshot(q).operationOverflow, null)
  const over=fixture();await over.start();const n=cap+1;await over.emit('ssh demo@host.example "'+[...Array(cap).fill('pwd'),'rmdir -- final_one'].join('; ')+'"')
  parent=[...over.service.cache.values()][0];assert.equal(parent.operationsRecognized,n);assert.equal(parent.operationsRetained,cap);assert.equal(parent.operationsOmitted,1);assert.equal(parent.operationsTruncated,true)
  assert.equal(parent.operations.at(-1).operationSeq,cap);assert.equal(parent.operations.at(-1).primary,'delete');assert.deepEqual(parent.operations.slice(0,-1).map(o=>o.operationSeq),Array.from({length:cap-1},(_,i)=>i));assert.equal(parent.operations.some(o=>o.operationSeq===cap-1),false,'one middle safe pwd omitted, not trailing delete')
  const cov=parent.operationCoverage[parent.deviceId];assert.deepEqual(cov,{recognized:n,retained:cap,omitted:1,omittedRisk:0})
  const first=over.service.getSnapshot({...q,limit:200});assert.equal(first.total,cap);assert.equal(first.items.length,200);assert.equal(first.items.at(-1).operationSeq,199);const tail=over.service.getSnapshot({...q,limit:200,cursor:first.nextCursor});assert.equal(tail.items.length,56);assert.equal(tail.items.at(-1).primary,'delete');assert.equal(tail.items.at(-1).operationSeq,cap);assert.equal(tail.items.at(-1).operationsOmitted,1);assert.equal(over.service.getSnapshot({...q,filter:'delete'}).items[0].operationSeq,cap)
  const warning = {calls:1, recognized:257, retained:256, omitted:1, omittedRisk:0}
  for (const snap of [first, tail, over.service.getSnapshot({...q, search:'no-match'}), over.service.getSnapshot({...q, refreshIds:true, knownIds:[]})]) {
    assert.deepEqual(snap.operationOverflow, warning)
  }
  assert.equal(over.service.getSnapshot({...q,rootSessionId:'C2'}).operationOverflow, null)
  assert.equal(over.service.getSnapshot({...q,startMs:1,endMs:2}).operationOverflow, null)
  p=JSON.parse((await over.ctrl.definitionEvidence().execute({},over.caller)).text);assert.equal(p.counts.operations,n);assert.equal(p.counts.retainedOperations,cap);assert.equal(p.counts.omittedOperations,1);assert.equal(p.counts.omittedRiskOperations,0);assert.equal(p.counts.omittedFacts,1);assert.equal(p.counts.coverageComplete,false);assert.equal(p.groups[0].operations.length,cap);assert.equal(p.groups[0].operationsOmitted,1);assert.equal(p.groups[0].operations.at(-1).action,'delete')
  const g=p.groups[0];const bad=JSON.parse((await over.ctrl.definitionAnnotate().execute({batchRef:p.batchRef,summaries:[{groupId:g.groupId,task:'inspect_only'}]},over.caller)).text);assert.equal(bad.ok,false);assert.equal(bad.code,'batch-evidence-incomplete');assert.equal(over.ctrl.stored.size,0)
  const p2=JSON.parse((await over.ctrl.definitionEvidence().execute({},over.caller)).text),g2=p2.groups[0],last=g2.operations.at(-1)
  const mixed=JSON.parse((await over.ctrl.definitionAnnotate().execute({batchRef:p2.batchRef,summaries:[{groupId:g2.groupId,refs:[last.ref],task:'mixed_operations'}]},over.caller)).text);assert.equal(mixed.ok,true)
  const saved=over.service.runtimeTurnSummary('C1',{turn:1,deviceId:g2.deviceId});assert.ok(saved.text.includes('证据覆盖不完整'));assert.ok(saved.text.includes(`已识别 ${n} 个可见操作`));assert.ok(saved.text.includes(`展示并分析 ${cap} 条`));assert.ok(saved.text.includes('遗漏 1 条'));assert.ok(saved.text.includes('不能据此认定整轮只读或无风险'))
})

test('P13 capacity overflow containing many risky rows also never drops the trailing risk; omission count remains honest and no risk-free claim is accepted',async()=>{
  const over=fixture();await over.start();const n=MAX_OPERATIONS_PER_TRACE+1;await over.emit('ssh demo@host.example "'+Array(n).fill('rmdir -- d').join('; ')+'"')
  const parent=[...over.service.cache.values()][0];assert.equal(parent.operations.length,MAX_OPERATIONS_PER_TRACE);assert.equal(parent.operationsOmitted,1);assert.equal(parent.operations.at(-1).operationSeq,n-1);assert.equal(parent.operations.at(-1).primary,'delete');assert.equal(parent.operationCoverage[parent.deviceId].omittedRisk,1)
  const p=JSON.parse((await over.ctrl.definitionEvidence().execute({},over.caller)).text);assert.equal(p.counts.operations,n);assert.equal(p.counts.omittedRiskOperations,1);assert.equal(p.groups[0].operations.at(-1).action,'delete')
  const g=p.groups[0];for(const task of ['inspect_only','remove_existing_directory','directory_lifecycle_check']){const bad=JSON.parse((await over.ctrl.definitionAnnotate().execute({batchRef:p.batchRef,summaries:[{groupId:g.groupId,task}]},over.caller)).text);assert.equal(bad.ok,false);assert.equal(bad.code,'batch-evidence-incomplete')};assert.equal(over.ctrl.stored.size,0)
})

test('P13 cross-host fragments accumulate beyond 64 without dropping either group; loss coverage is per host and privacy-safe',async()=>{
  const f=fixture();await f.start();const input='ssh demo@a.example "'+Array(40).fill('pwd').join('; ')+'"; ssh demo@b.example "'+Array(40).fill('pwd').join('; ')+'"'
  await f.emit(input);const parents=[...f.service.cache.values()];assert.equal(parents.length,1,'one outer parent call only');const parent=parents[0];assert.equal(parent.fragments.length,2);assert.equal(parent.operationsRecognized,80);assert.equal(parent.operationsRetained,80);assert.equal(parent.operations.length,80);assert.equal(new Set(parent.operations.map(o=>o.operationId)).size,80)
  const ids=[...new Set(parent.operations.map(o=>o.deviceId))];assert.equal(ids.length,2);for(const id of ids)assert.deepEqual(parent.operationCoverage[id],{recognized:40,retained:40,omitted:0,omittedRisk:0})
  const p=JSON.parse((await f.ctrl.definitionEvidence().execute({},f.caller)).text);assert.equal(p.counts.operations,80);assert.equal(p.counts.hosts,2);assert.equal(p.groups.reduce((n,g)=>n+g.operations.length,0),80);assert.equal(p.counts.coverageComplete,true);assert.deepEqual(p.groups.map(g=>g.operations.length),[40,40]);assert.ok(!JSON.stringify(p).includes('原始参数')&&!JSON.stringify(p).includes('PRIVATE'))
})

test('Overflow counts only affected calls, preserving per-host scope even when all of one host’s steps were dropped', async () => {
  const f = fixture()
  await f.start()
  const full = Array(256).fill('pwd').join('; ')
  await f.emit('ssh demo@a.example "' + full + '"; ssh demo@b.example "pwd"')
  const [parent] = f.service.cache.values()
  const [a,b] = parent.fragments.map(x => x.deviceId)
  const snapshot = deviceId => f.service.getSnapshot({...q,deviceId,filter:'delete'})
  assert.equal(snapshot(a).operationOverflow,null)
  assert.equal(snapshot(b).total,0)
  assert.deepEqual(snapshot(b).operationOverflow,{calls:1,recognized:1,retained:0,omitted:1,omittedRisk:0})
  await f.emit('ssh demo@a.example "' + Array(257).fill('rmdir d').join('; ') + '"')
  await f.emit('ssh demo@a.example "pwd"')
  assert.deepEqual(snapshot(a).operationOverflow,{calls:1,recognized:257,retained:256,omitted:1,omittedRisk:1})
  assert.deepEqual(snapshot().operationOverflow,{calls:2,recognized:514,retained:512,omitted:2,omittedRisk:1})
})

test('P13 relative leading parents: ../aa and aa never merge without a base; same static ../aa still forms a valid lifecycle',async()=>{
  const ctx={workspaceId:'ws'}
  const key=raw=>analyzeCommand('mkdir '+raw,ctx).targets.map(t=>t.key)
  assert.deepEqual(key('../../aa'),['rel:ws:../../aa']);assert.deepEqual(key('../aa'),['rel:ws:../aa']);assert.deepEqual(key('aa'),['rel:ws:aa']);assert.equal(new Set([...key('../../aa'),...key('../aa'),...key('aa')]).size,3)
  assert.deepEqual(key('./aa'),key('aa'));assert.deepEqual(key("'aa'"),key('aa'));assert.deepEqual(key('a\\ b'),key("'a b'"));assert.deepEqual(key('"a b"'),key("'a b'"))
  assert.deepEqual(key('/../aa'),['ws:/aa']);assert.deepEqual(key('/../../aa'),['ws:/aa']);assert.deepEqual(key('/aa'),['ws:/aa']);assert.deepEqual(key('../aa'),['rel:ws:../aa'],'root-clamped absolute never aliases relative')
  const f=fixture();await f.start();await f.emit('ssh demo@host.example "mkdir ../aa; ls -ld aa; rmdir ../aa"')
  let p=JSON.parse((await f.ctrl.definitionEvidence().execute({},f.caller)).text),g=p.groups[0];assert.equal(g.operations.length,3);assert.equal(g.operations[0].targetRef,g.operations[2].targetRef);assert.notEqual(g.operations[0].targetRef,g.operations[1].targetRef);assert.equal(g.operations[1].targetRef.startsWith('t'),true);assert.equal(new Set(g.operations.slice(0,2).map(o=>o.targetRef)).size,2)
  let bad=JSON.parse((await f.ctrl.definitionAnnotate().execute({batchRef:p.batchRef,summaries:[{groupId:g.groupId,task:'directory_lifecycle_check'}]},f.caller)).text);assert.equal(bad.ok,false);assert.equal(bad.code,'batch-task-evidence');assert.equal(bad.written,0);assert.equal(f.ctrl.stored.size,0);assert.equal(f.tables.meta.has('turn_summaries'),false)
  const good=fixture();await good.start();await good.emit('ssh demo@host.example "mkdir ../aa; ls -ld ../aa; rmdir ../aa"');p=JSON.parse((await good.ctrl.definitionEvidence().execute({},good.caller)).text);g=p.groups[0];assert.equal(g.operations.length,3);assert.equal(new Set(g.operations.map(o=>o.targetRef)).size,1);assert.ok(g.operations.every(o=>o.targetRef==='t1'))
  const ok=JSON.parse((await good.ctrl.definitionAnnotate().execute({batchRef:p.batchRef,summaries:[{groupId:g.groupId,task:'directory_lifecycle_check'}]},good.caller)).text);assert.equal(ok.ok,true);assert.equal(ok.written,1);const saved=good.service.runtimeTurnSummary('C1',{turn:1,deviceId:g.deviceId});assert.ok(saved);assert.match(saved.text,/验证目录能否正常创建和清理/);assert.match(saved.text,/本轮共 3 个可见操作/)
})

test('P13 relative paths with trusted remote base distinguish parent, cwd and bare names; local Windows cwd is never a remote base',()=>{
  const k=(raw,cwd)=>analyzeCommand('rmdir '+raw,{workspaceId:'ws',cwd}).targets[0].key
  assert.equal(k('../aa','/home/demo/work'),'ws:/home/demo/aa');assert.equal(k('aa','/home/demo/work'),'ws:/home/demo/work/aa');assert.equal(k('./aa','/home/demo/work'),'ws:/home/demo/work/aa');assert.equal(k('../aa','/home/demo/work/'),'ws:/home/demo/aa');assert.equal(k('../../aa','/home/demo/work'),'ws:/home/aa')
  assert.equal(k('../aa','C:/demo'),'rel:ws:../aa');assert.equal(k('aa','C:\\demo'),'rel:ws:aa');assert.equal(k('../../aa','C:/demo'),'rel:ws:../../aa')
  assert.deepEqual(analyzeCommand('rmdir ../aa',{workspaceId:'ws',cwd:'/home/demo/work',contextUnknown:true}).targets,[])
  assert.equal(k('../aa/../bb'),'rel:ws:../bb');assert.equal(k('../../aa/../bb'),'rel:ws:../../bb');assert.equal(k('../../../aa'),'rel:ws:../../../aa')
})

test('P13 cd/dynamic/different host-port break relative identity; anonymous refs never bridge contexts and unsupported conclusions stay unwritten',async()=>{
  const f=fixture();await f.start();await f.emit('ssh demo@host.example "mkdir ../aa; cd /other; rmdir ../aa"')
  const p=JSON.parse((await f.ctrl.definitionEvidence().execute({},f.caller)).text),g=p.groups[0];assert.equal(g.operations[0].targetRef,'t1');assert.notEqual(g.operations[2].targetRef,g.operations[0].targetRef);assert.equal(g.operations[2].options.contextUnknown,true)
  let bad=JSON.parse((await f.ctrl.definitionAnnotate().execute({batchRef:p.batchRef,summaries:[{groupId:g.groupId,task:'directory_lifecycle_check'}]},f.caller)).text);assert.equal(bad.ok,false);assert.equal(f.ctrl.stored.size,0)
  for(const cmd of ['rmdir $TARGET','rmdir ../*','rmdir $(echo aa)']){const s=analyzeCommand(cmd,{workspaceId:'ws',cwd:'/home/demo/work'});assert.deepEqual(s.targets,[],cmd)}
  assert.equal(analyzeCommand('rmdir ../aa',{workspaceId:'ws',cwd:'relative/base'}).targets[0].key,'rel:ws:../aa')
})
