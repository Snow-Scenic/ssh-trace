import test from 'node:test'
import assert from 'node:assert/strict'
import { TraceService } from '../lib/service.js'
import { TraceObserver } from '../lib/observer.js'
import { searchHistory } from '../lib/history-search.js'
import { emptyRecord } from '../lib/schema.js'
import { formatReadout } from '../lib/readout.js'

function fixture() {
  const tables = { operations: new Map(), meta: new Map() }
  const domain = { table(name) {
    const m = tables[name] ??= new Map()
    return {
      get: k => structuredClone(m.get(k)),
      entries: () => structuredClone(m).entries(),
      async put(k,v) { m.set(k, structuredClone(v)) },
      async delete(k) { m.delete(k) },
      async deleteMany(keys) { for (const k of keys) m.delete(k) }
    }
  } }
  const s = new TraceService({domain, config:{}, logger:{warn(){}}})
  const o = new TraceObserver({}, s, {})
  o.ownToolNames = new Set(['ssh_trace_search','ssh_trace_annotate'])
  const sessions = ['C1','C2','C3'].map(id=>({id, header:{id, cwd:'C:/demo'}}))
  const ctx = {get:k=>k==='sessions' ? {list:()=>sessions} : undefined}
  const agent = n => ({id:sessions[n-1].id, session:sessions[n-1]})
  const q = (n, deviceId) => ({scope:'task', rootSessionId:agent(n).id, deviceId})
  const search = (n,args={}) => searchHistory(s,{agent:agent(n)},ctx,args)
  let seq=0
  async function add(n,command,description) {
    const built=o.externalRecord({name:'bash',agent:agent(n),callId:'demo'+(++seq),
      arguments:{command,description}},'requested',Date.now())
    assert.ok(built?.record, 'SSH candidate must be retained')
    const r=emptyRecord(built.record)
    await s.request(r,{awaitDurable:true})
    const saved=tables.operations.get(r.traceId)
    assert.ok(saved && s.cache.has(r.traceId))
    return saved
  }
  return {s,q,add,search,tables,o,agent,domain}
}
async function seeded() {
  const f=fixture(), {s,q,add}=f
  s.getUnread(q(1))
  const a=await add(1,'ssh demo@a.example pwd')
  const b=await add(1,'ssh demo@b.example date')
  await add(2,'ssh demo@c.example pwd')
  assert.ok(a.deviceId && b.deviceId && a.deviceId!==b.deviceId)
  return {...f,a,b}
}

test('R0 independent markers survive a later arrival',async()=>{
  const {s,q,a,b,add}=await seeded()
  const qa=q(1,a.deviceId), first=s.getSnapshot(qa)
  const next=await add(1,'ssh demo@a.example date')
  await s.markRead(first.unread.key,first.revision)
  assert.equal(s.getUnread(qa).newCount,1)
  assert.equal(s.getUnread(q(1,b.deviceId)).newCount,1)
  assert.deepEqual(s.getSnapshot(q(1)).items.filter(r=>r.unread)
    .map(r=>r.traceId).sort(),[next.traceId,b.traceId].sort())
})
test('R1 authorized workspace with a root filter is a strict subset',async()=>{
  const {search,s,q}=await seeded()
  assert.equal((await search(3)).total,0)
  assert.equal((await search(3,{scope:'workspace'})).total,3)
  const one=await search(3,{scope:'workspace',rootSessionId:'C2'})
  assert.equal(one.total,1)
  assert.equal(one.items[0].traceId,s.getSnapshot(q(2)).items[0].traceId)
})
const payload='DOC_PRIVATE_839'
function checkClean(f){
  for(const group of [f.o.pendingRecords,f.s.cache,f.tables.operations]){
    assert.ok(!JSON.stringify([...group.values()]).includes(payload),'write body retained')
  }
  assert.ok(!JSON.stringify(f.s.getSnapshot(f.q(1)).items).includes(payload))
}
for(const [label,command,path] of [
  ['R2 quoted filename', "ssh demo@a.example \"printf DOC_PRIVATE_839 > 'notes final.md'\"", 'notes final.md'],
  ['R3 punctuation inside the literal', "ssh demo@a.example \"echo 'DOC_PRIVATE_839 & text' >> out.md\"", 'out.md'],
  ['R4 heredoc has an SSH example', "ssh demo@a.example 'cat > guide.md <<EOF\nssh demo@other.example echo DOC_PRIVATE_839\nEOF\n'", 'guide.md']
]){
  test(label,async()=>{
    const f=fixture()
    const r=await f.add(1,command)
    checkClean(f)
    assert.ok(JSON.stringify(r).includes(path))
    const devices=f.s.getSnapshot(f.q(1)).devices
    assert.equal(devices.length,1)
    assert.ok(!JSON.stringify(devices).includes('other.example'))
  })
}
test('R5 error repeats a write command',async()=>{
  const f=fixture()
  const exec={name:'bash',agent:f.agent(1),callId:'error1',
    arguments:{command:'ssh demo@a.example "printf DOC_PRIVATE_839 > file.md"'}}
  f.o.onPreExecute(exec)
  f.o.onDispatch(exec)
  f.o.onResult(exec,{isError:true,error:{message:'cannot process: printf DOC_PRIVATE_839 > file.md'}})
  await Promise.all([...f.s.chains.values()])
  await Promise.all([...f.s.inflightWrites])
  assert.equal(f.tables.operations.size,1)
  assert.equal([...f.tables.operations.values()][0].phase,'failed')
  checkClean(f)
})
test('R6 large script loses content but keeps its visible target',async()=>{
  const f=fixture()
  const known=await f.add(1,'ssh demo@a.example pwd')
  assert.ok(known.deviceId)
  const r=await f.add(1,'ssh demo@a.example "python3 -c \'print(1) # DOC_PRIVATE_839'+ 'x'.repeat(9000)+'\'"')
  checkClean(f)
  assert.equal(r.deviceId,known.deviceId)
})
test('R7 read markers survive reopening the in-memory tables',async()=>{
  const {s,q,a,b,domain}=await seeded()
  await s.markRead(s.getUnread(q(1,a.deviceId)).key,s.globalRevision)
  await new Promise(resolve=>setImmediate(resolve))
  const fresh=new TraceService({domain,config:{},logger:{warn(){}}})
  assert.equal(fresh.getSnapshot(q(1)).total,2)
  assert.equal(fresh.getUnread(q(1,a.deviceId)).newCount,0)
  assert.equal(fresh.getUnread(q(1,b.deviceId)).newCount,1)
})
test('C0 same host repeated with different call IDs counts twice',async()=>{
  const {s,q,add}=fixture()
  const a=await add(1,'ssh demo@a.example pwd')
  const b=await add(1,'ssh demo@a.example pwd')
  assert.ok(a.deviceId)
  assert.equal(a.deviceId,b.deviceId)
  assert.notEqual(a.traceId,b.traceId)
  assert.equal(s.getSnapshot(q(1,a.deviceId)).total,2)
})
test('C1 explicit ports identify distinct targets',async()=>{
  const {add,s,q}=fixture()
  const a=await add(1,'ssh -p 22 demo@a.example pwd')
  const b=await add(1,'ssh -p 2222 demo@a.example pwd')
  const c=await add(1,'ssh -p2222 demo@a.example date')
  assert.ok(a.deviceId && b.deviceId)
  assert.notEqual(a.deviceId,b.deviceId)
  assert.equal(b.deviceId,c.deviceId)
  assert.equal(s.getSnapshot(q(1,b.deviceId)).total,2)
})
test('C2 fourth visible command remains in the exported command',async()=>{
  const {add}=fixture()
  const r=await add(1,['pwd','date','whoami','ls /tmp/FOURTH_42'].map(
    x=>'ssh demo@a.example '+x).join('\n'))
  assert.ok(JSON.parse(formatReadout('json',[r])).records[0].command.includes('FOURTH_42'))
})
async function mixed(){
  const f=fixture()
  f.s.getUnread(f.q(1))
  const a=await f.add(1,'ssh demo@a.example pwd')
  const b=await f.add(1,'ssh demo@b.example pwd')
  const before=f.s.getSnapshot(f.q(1))
  await f.s.markRead(before.unread.key,before.revision)
  const r=await f.add(1,'ssh demo@a.example "ls /tmp/ONLY_A_71" && ssh demo@b.example "ls /tmp/ONLY_B_82"')
  return {...f,a,b,r}
}
test('C3 one call, two target views and no cross-target search',async()=>{
  const {s,q,a,b,r}=await mixed()
  assert.equal(s.getSnapshot(q(1)).total,3)
  for(const [host,own,other] of [[a,'ONLY_A_71','ONLY_B_82'],[b,'ONLY_B_82','ONLY_A_71']]){
    const query=q(1,host.deviceId)
    const snap=s.getSnapshot(query)
    assert.equal(snap.total,2)
    const row=snap.items.find(x=>x.traceId===r.traceId)
    assert.ok(row && row.summary.includes(own))
    assert.equal(JSON.stringify(row).includes(other),false)
    assert.equal(s.getSnapshot({...query,search:other}).total,0)
  }
})
test('C4 single-host readout is scoped in all formats',async()=>{
  const {s,q,a,r}=await mixed()
  const frozen=s.beginReadout({...q(1,a.deviceId),traceId:r.traceId},{expectedRevision:s.globalRevision})
  try {
    const rows=s.readReadoutPage({token:frozen.token}).rows
    assert.equal(rows.length,1)
    for(const format of ['json','txt','csv']){
      const out=formatReadout(format,rows)
      assert.ok(out.includes('ONLY_A_71'))
      assert.ok(!out.includes('ONLY_B_82'))
    }
  } finally { s.finishReadout(frozen.token) }
})
test('C5 current AI history sees only matching target fragments',async()=>{
  const {search,b,r}=await mixed()
  const h=await search(1,{deviceId:b.deviceId,traceId:r.traceId})
  assert.equal(h.total,1)
  assert.ok(JSON.stringify(h.items).includes('ONLY_B_82'))
  assert.ok(!JSON.stringify(h.items).includes('ONLY_A_71'))
})
test('C6 shared call remains unread for B after A is marked read',async()=>{
  const {s,q,a,b}=await mixed()
  const all=q(1),qa=q(1,a.deviceId),qb=q(1,b.deviceId)
  assert.equal(s.getUnread(all).newCount,1)
  await s.markRead(s.getUnread(qa).key,s.globalRevision)
  assert.equal(s.getUnread(qa).newCount,0)
  assert.equal(s.getUnread(qb).newCount,1)
  assert.equal(s.getUnread(all).newCount,1)
  await s.markRead(s.getUnread(qb).key,s.globalRevision)
  assert.equal(s.getUnread(all).newCount,0)
})
test('C7 fallback request keeps the same target and purpose without assuming success',async()=>{
  const f=fixture()
  const a=await f.add(1,'ssh demo@a.example pwd')
  f.o.onSessionEvent(f.agent(1).session,{type:'tool/call',seq:23,time:Date.now(),
    data:{name:'bash',callId:'fallback1',arguments:JSON.stringify({
      command:'ssh demo@a.example date',description:'Inspect clock'
    })}})
  await Promise.all([...f.s.chains.values()])
  const row=f.s.getSnapshot(f.q(1)).items.find(r=>r.callId==='fallback1')
  assert.ok(row)
  assert.equal(row.deviceId,a.deviceId)
  assert.equal(row.purposeHint,'Inspect clock')
  assert.equal(row.phase,'requested')
  assert.equal(row.exitCode,null)
})

// T: calls to the real observer with synthetic, inert tool events only.
function eventFixture(){
  const f=fixture()
  let n=0
  const actors=[null,f.agent(1),f.agent(2)]
  async function emit(name,args,value,who=1){
    const exec={name,agent:actors[who],callId:'synthetic'+(++n),arguments:args}
    const result={isError:false,content:[],value}
    const before=JSON.stringify([args,result])
    f.o.onPreExecute(exec)
    f.o.onDispatch(exec)
    f.o.onResult(exec,result)
    await Promise.all([...f.s.chains.values()])
    await Promise.all([...f.s.inflightWrites])
    assert.equal(JSON.stringify([args,result]),before)
    return exec.callId
  }
  const terminal=(sessionId,control='agent')=>({
    sessionId,type:'shell',status:{kind:'running'},control
  })
  const open=(id,who=1)=>emit('terminal_open',{type:'shell'},
    {...terminal(id),motd:'SCREEN_SENTINEL'},who)
  const send=(id,text,extra={},reason='inferred_idle',who=1)=>
    emit('terminal_send',{sessionId:id,text,...extra},{kind:'foreground',
      viewport:'SCREEN_SENTINEL',waitReason:reason,truncated:false,
      sessionStatus:{kind:'running'}},who)
  function assertAbsent(marker){
    for(const m of [f.s.cache,f.tables.operations,f.tables.meta,f.o.pendingRecords]){
      assert.equal(JSON.stringify([...m.values()]).includes(marker),false)
    }
  }
  return {...f,open,send,emit,terminal,assertAbsent}
}
test('T0 no unsubmitted text, screen or user controlled input',async()=>{
  const f=eventFixture()
  await f.open('t1')
  await f.send('t1','ssh demo@a.example echo PRIVATE_PART',{submit:false})
  await f.emit('terminal_list',{},[f.terminal('t1','user')])
  await f.send('t1','ssh demo@a.example echo PRIVATE_USER')
  for(const m of ['PRIVATE_PART','PRIVATE_USER','SCREEN_SENTINEL']) f.assertAbsent(m)
  assert.equal(f.s.getSnapshot(f.q(1)).total,0)
})
test('T1 first submitted SSH attempt in fresh agent shell, default submit',async()=>{
  const f=eventFixture()
  await f.open('t1')
  await f.send('t1','ssh demo@a.example pwd')
  const snap=f.s.getSnapshot(f.q(1))
  assert.equal(snap.total,1)
  assert.match(snap.items[0].summary,/pwd/)
  assert.ok(snap.items[0].deviceId)
  assert.equal(snap.items[0].exitCode,null)
  f.assertAbsent('SCREEN_SENTINEL')
})
test('T2 stdin wait cannot authorize subsequent text',async()=>{
  const f=eventFixture()
  await f.open('t2')
  await f.send('t2','ssh demo@a.example',{submit:true},'stdin_read')
  await f.send('t2','ssh demo@other.example echo PRIVATE_INTERACTIVE')
  f.assertAbsent('PRIVATE_INTERACTIVE')
  assert.equal(f.s.getSnapshot(f.q(1)).total,1)
})
test('T3 terminal IDs are local to the agent and chat',async()=>{
  const f=eventFixture()
  await f.open('shared',1)
  await f.open('shared',2)
  await f.emit('terminal_list',{},[f.terminal('shared','user')],1)
  await f.send('shared','ssh demo@a.example echo OWNER_PRIVATE',{},'inferred_idle',1)
  await f.send('shared','ssh demo@b.example pwd',{submit:true},'inferred_idle',2)
  f.assertAbsent('OWNER_PRIVATE')
  assert.equal(f.s.getSnapshot(f.q(1)).total,0)
  assert.equal(f.s.getSnapshot(f.q(2)).total,1)
})
test('T4 explicit scp target is searchable without claiming a verified transfer',async()=>{
  const {s,q,add,search}=fixture()
  const a=await add(1,'ssh -p 2222 demo@a.example pwd')
  const r=await add(1,'scp -P 2222 doc.md demo@a.example:/tmp/doc.md')
  assert.ok(a.deviceId)
  assert.equal(r.deviceId,a.deviceId)
  assert.equal(s.getSnapshot(q(1,a.deviceId)).total,2)
  const h=await search(1,{traceId:r.traceId})
  assert.equal(h.items[0].deviceEffectVerified,false)
})
test('T5 PTC fallback shares real target, safe purpose and request evidence',async()=>{
  const f=fixture()
  const a=await f.add(1,'ssh demo@a.example pwd')
  f.o.onSessionEvent(f.agent(1).session,{type:'tool/ptc-dispatch-start',seq:31,
    time:Date.now(),data:{name:'bash',subCallId:'sub31',rootCallId:'root31',
    parentCallId:'parent31',arguments:JSON.stringify({
      command:'ssh demo@a.example date',description:'Inspect clock'
    })}})
  await Promise.all([...f.s.chains.values()])
  const row=f.s.getSnapshot(f.q(1)).items.find(r=>r.subCallId==='sub31')
  assert.ok(row?.isPtc)
  assert.equal(row.deviceId,a.deviceId)
  assert.equal(row.purposeHint,'Inspect clock')
  assert.equal(row.exitCode,null)
})

// D: adapt only the wiring and the public view below to the final implementation.
// The view must come from production grouping. Never group raw test rows here.
function roundFixture(){
  const f=eventFixture()
  let seq=0
  async function boundary(type,turn,kind='completed'){
    const data=type==='turn/start'?{turn}:{turn,reason:{kind}}
    await f.o.onSessionEvent(f.agent(1).session,{type,seq:++seq,time:Date.now(),data})
    await Promise.all([...f.s.chains.values()])
    await Promise.all([...f.s.inflightWrites])
  }
  function groups(){
    const view=f.s.getSnapshot(f.q(1)).turnGroups
    assert.ok(Array.isArray(view),'wire this to the production group view')
    return view
  }
  return {...f,boundary,groups}
}
test('D0 an empty round does not produce an operation or empty group',async()=>{
  const f=roundFixture()
  await f.boundary('turn/start',1)
  await f.boundary('turn/end',1)
  assert.equal(f.s.getSnapshot(f.q(1)).total,0)
  assert.equal(f.groups().length,0)
})
test('D1 local group updates during work and closes without an extra operation',async()=>{
  const f=roundFixture()
  await f.boundary('turn/start',1)
  await f.emit('bash',{command:'ssh demo@a.example pwd'},{})
  assert.equal(f.groups().length,1)
  assert.equal(f.groups()[0].count,1)
  assert.equal(f.groups()[0].ended,false)
  for(let i=0;i<11;i++) await f.emit('bash',{command:'ssh demo@a.example date'},{})
  await f.emit('bash',{command:'ssh demo@a.example "echo DOC_PRIVATE_839 > README.md"'},{})
  await f.boundary('turn/end',1)
  assert.equal(f.s.getSnapshot(f.q(1)).total,13)
  const groups=f.groups()
  assert.equal(groups.length,1)
  assert.equal(groups[0].count,13)
  assert.equal(groups[0].ended,true)
  assert.ok(!JSON.stringify(groups).includes('DOC_PRIVATE_839'))
})
test('D2 separate two hosts and two consecutive rounds',async()=>{
  const f=roundFixture()
  await f.boundary('turn/start',1)
  await f.emit('bash',{command:'ssh demo@a.example pwd'},{})
  await f.emit('bash',{command:'ssh demo@b.example date'},{})
  await f.boundary('turn/end',1)
  await f.boundary('turn/start',2)
  await f.emit('bash',{command:'ssh demo@a.example pwd'},{})
  await f.boundary('turn/end',2)
  const groups=f.groups()
  assert.equal(groups.length,3)
  assert.equal(new Set(groups.map(g=>g.deviceId)).size,2)
  assert.equal(new Set(groups.map(g=>g.turn)).size,2)
  assert.equal(new Set(groups.map(g=>JSON.stringify([g.turn,g.deviceId]))).size,3)
  assert.ok(groups.every(g=>g.ended && g.count===1))
})

// 0.5.0 follow-up. Reuses the real fixtures above.
test('V1 no terminal context means no collection',async()=>{
  const f=eventFixture()
  await f.send('never-opened','ssh demo@a.example echo PRIVATE_UNBOUND')
  f.assertAbsent('PRIVATE_UNBOUND')
  assert.equal(f.s.getSnapshot(f.q(1)).total,0)
})
test('V2 terminal_open uses the returned ID and control',async()=>{
  const f=eventFixture()
  await f.emit('terminal_open',{type:'shell'},{...f.terminal('u','user'),motd:''})
  await f.send('u','ssh demo@a.example echo PRIVATE_OWNER')
  f.assertAbsent('PRIVATE_OWNER')
  assert.equal(f.s.getSnapshot(f.q(1)).total,0)
})
test('V3 list does not cancel stdin protection',async()=>{
  const f=eventFixture()
  await f.open('w')
  await f.send('w','ssh demo@a.example',{},'stdin_read')
  await f.emit('terminal_list',{},[f.terminal('w')])
  await f.send('w','ssh demo@b.example echo PRIVATE_WAIT')
  f.assertAbsent('PRIVATE_WAIT')
  assert.equal(f.s.getSnapshot(f.q(1)).total,1)
})
test('V4 heredoc with redirection after delimiter omits body',async()=>{
  const f=fixture()
  const r=await f.add(1,'ssh demo@a.example "cat <<EOF > guide.md\nDOC_PRIVATE_839\nEOF\n"')
  checkClean(f)
  assert.ok(JSON.stringify(r).includes('guide.md'))
})
async function combinedOnly(){
  const f=roundFixture()
  await f.boundary('turn/start',7)
  const row=await f.add(1,'ssh demo@a.example "ls /tmp/A_FIRST" && ssh demo@b.example "ls /tmp/B_ONLY" && ssh demo@a.example "ls /tmp/A_LAST"','Inspect /tmp/B_ONLY on b.example')
  await f.boundary('turn/end',7)
  const a=row.fragments.find(x=>x.host==='a.example').deviceId
  const b=row.fragments.find(x=>x.host==='b.example').deviceId
  assert.ok(a && b && a!==b)
  return {...f,a,b}
}
test('V5 menu works even when neither host has a separate call',async()=>{
  const {s,q,a,b}=await combinedOnly()
  const snap=s.getSnapshot(q(1))
  assert.equal(snap.total,1)
  assert.deepEqual(snap.devices.map(d=>d.id).sort(),[a,b].sort())
  assert.ok(snap.devices.every(d=>d.count===1))
})
test('V6 A retains both A fragments in order',async()=>{
  const {s,q,a}=await combinedOnly()
  const row=s.getSnapshot(q(1,a)).items[0]
  assert.match(row.summary,/A_FIRST[\s\S]*A_LAST/)
  assert.equal(s.getSnapshot({...q(1,a),search:'A_LAST'}).total,1)
})
test('V7 A does not inherit B purpose or metadata',async()=>{
  const {s,q,a,search}=await combinedOnly()
  const row=s.getSnapshot(q(1,a)).items[0]
  assert.doesNotMatch(JSON.stringify(row),/B_ONLY|b\.example/)
  assert.equal(s.getSnapshot({...q(1,a),search:'B_ONLY'}).total,0)
  assert.equal((await search(1,{deviceId:a,query:'B_ONLY'})).total,0)
  for(const fmt of ['json','csv','txt']) assert.doesNotMatch(formatReadout(fmt,[row]),/B_ONLY/)
})
test('V8 zero matches means no group',async()=>{
  const {s,q}=await combinedOnly()
  const snap=s.getSnapshot({...q(1),search:'NEVER_MATCH_457'})
  assert.equal(snap.total,0)
  assert.equal(snap.turnGroups.length,0)
})
test('V9 B view groups by B and global view counts once per host',async()=>{
  const {s,q,a,b}=await combinedOnly()
  const byB=s.getSnapshot(q(1,b))
  assert.deepEqual(byB.turnGroups.map(g=>g.deviceId),[b])
  const all=s.getSnapshot(q(1))
  assert.deepEqual(all.turnGroups.map(g=>g.deviceId).sort(),[a,b].sort())
  assert.ok(all.turnGroups.every(g=>g.count===1))
  assert.equal(all.total,1)
})
test('V10 explicit ports belong to each command separately',async()=>{
  const f=fixture()
  const a=await f.add(1,'ssh -p 22 demo@a.example pwd')
  const b=await f.add(1,'ssh -p 2222 demo@a.example date')
  const r=await f.add(1,'ssh -p 22 demo@a.example pwd && ssh -p 2222 demo@a.example date')
  assert.notEqual(a.deviceId,b.deviceId)
  assert.deepEqual(r.fragments.map(x=>x.deviceId),[a.deviceId,b.deviceId])
})
test('V11 closed group stays closed after reopening same tables',async()=>{
  const f=roundFixture()
  await f.boundary('turn/start',5)
  await f.emit('bash',{command:'ssh demo@a.example pwd'},{})
  await f.boundary('turn/end',5)
  assert.equal(f.groups()[0].ended,true)
  const s=new TraceService({domain:f.s.domain,config:{},logger:{warn(){}}})
  const snap=s.getSnapshot(f.q(1))
  assert.equal(snap.total,1)
  assert.equal(snap.turnGroups[0].ended,true)
})

// 0.7.1 follow-up. Input strings are inert, never dispatch them.
const example09 = 'ssh demo@a.example "pwd; mkdir trace_demo; ls -ld trace_demo; rmdir trace_demo"'
const ops09 = (f, opts={}) => ({...f.q(1),view:'operations',...opts})
const snap09 = (f, opts={}) => f.s.getSnapshot(ops09(f,opts))
test('OP1 one visible call yields four independent rows in source order',async()=>{
  const f=fixture()
  const r=await f.add(1,example09)
  const all=snap09(f)
  assert.equal(all.total,4)
  assert.equal(all.items.length,4)
  assert.equal(new Set(all.items.map(x=>x.operationId)).size,4)
  assert.ok(all.items.every(x=>x.operationId && x.traceId===r.traceId))
  assert.deepEqual(all.items.map(x=>x.primary),['query','create','query','delete'])
  assert.deepEqual(all.items.map(x=>x.summary.trim()),['pwd','mkdir trace_demo','ls -ld trace_demo','rmdir trace_demo'])
  assert.ok(all.items.every(x=>x.exitCode==null))
  assert.equal(f.s.getSnapshot(f.q(1)).total,1)
})
test('OP2 each filter and search use the matching operation only',async()=>{
  const f=fixture()
  await f.add(1,example09,'Inspect and change a directory')
  const d=snap09(f,{filter:'delete'})
  assert.equal(d.total,1)
  assert.equal(d.items[0].summary.trim(),'rmdir trace_demo')
  assert.equal(snap09(f,{filter:'query'}).total,2)
  assert.equal(snap09(f,{filter:'create'}).total,1)
  assert.equal(snap09(f,{filter:'delete',search:'mkdir'}).total,0)
  assert.equal(snap09(f,{search:'trace_demo'}).total,3)
})
test('OP3 a frozen delete export contains no sibling operations',async()=>{
  const f=fixture()
  await f.add(1,example09)
  const frozen=f.s.beginReadout(ops09(f,{filter:'delete'}),{expectedRevision:f.s.globalRevision})
  try {
    const rows=f.s.readReadoutPage({token:frozen.token}).rows
    assert.equal(rows.length,1)
    for(const fmt of ['txt','csv','json']){
      const text=formatReadout(fmt,rows)
      assert.match(text,/rmdir trace_demo/)
      assert.doesNotMatch(text,/mkdir trace_demo|ls -ld trace_demo|\bpwd\b/)
    }
  } finally {f.s.finishReadout(frozen.token)}
})
test('OP4 duplicates stay distinct, IDs survive reopen, one ID copies one',async()=>{
  const f=fixture()
  await f.add(1,'ssh demo@a.example "pwd; pwd"')
  const rows=snap09(f).items
  assert.equal(rows.length,2)
  const ids=rows.map(x=>x.operationId)
  assert.ok(ids.every(Boolean) && ids[0]!==ids[1])
  const fresh=new TraceService({domain:f.domain,config:{},logger:{warn(){}}})
  assert.deepEqual(fresh.getSnapshot(ops09(f)).items.map(x=>x.operationId),ids)
  const one=fresh.beginReadout(ops09(f,{traceId:rows[1].traceId,operationId:ids[1]}),
    {expectedRevision:fresh.globalRevision})
  try {
    const page=fresh.readReadoutPage({token:one.token})
    assert.deepEqual(page.rows.map(x=>x.operationId),[ids[1]])
  } finally {fresh.finishReadout(one.token)}
})
test('OP5 quoted text and write bodies never become operations',async()=>{
  const f=fixture()
  await f.add(1,"ssh demo@a.example \"printf 'DOC_PRIVATE_839; rmdir fake_dir' > guide.md; ls -l guide.md\"")
  checkClean(f)
  const snap=snap09(f)
  assert.equal(snap.total,2)
  assert.equal(snap09(f,{filter:'delete'}).total,0)
  assert.ok(snap.items.every(r=>!JSON.stringify(r).includes('fake_dir')))
  assert.ok(snap.items.some(r=>r.summary.includes('guide.md')))
})
test('OP6 A then B then A split in order without mixed metadata',async()=>{
  const f=await combinedOnly()
  const q={deviceId:f.a}
  const a=snap09(f,q)
  assert.equal(snap09(f).total,3)
  assert.equal(a.total,2)
  assert.equal(snap09(f,{deviceId:f.b}).total,1)
  assert.match(a.items[0].summary,/A_FIRST/)
  assert.match(a.items[1].summary,/A_LAST/)
  assert.doesNotMatch(JSON.stringify(a.items),/B_ONLY|b\.example/)
  assert.equal(a.turnGroups.length,1)
  assert.equal(a.turnGroups[0].count,2)
})
test('OP7 paging inside a call neither skips nor repeats its siblings',async()=>{
  const f=fixture()
  await f.add(1,example09)
  const first=snap09(f,{limit:2})
  assert.equal(first.total,4)
  assert.ok(first.hasMore && first.nextCursor)
  const second=snap09(f,{limit:2,cursor:first.nextCursor})
  assert.equal(second.items.length,2)
  assert.equal(second.hasMore,false)
  assert.deepEqual([...first.items,...second.items].map(r=>r.operationId),
    snap09(f).items.map(r=>r.operationId))
})
test('OP8 a tool return is not an exit code for every conditional branch',async()=>{
  const f=eventFixture()
  await f.emit('bash',{command:'ssh demo@a.example "mkdir trace_demo && ls -ld trace_demo && rmdir trace_demo"'},{})
  const rows=snap09(f).items
  assert.equal(rows.length,3)
  assert.ok(rows.every(x=>x.exitCode==null))
  assert.equal(snap09(f,{filter:'delete'}).total,1)
})
