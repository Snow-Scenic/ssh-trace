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
  return {s,q,add,search,tables}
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

test('A0 list and explicit history controls',async()=>{
  const {s,q,search}=await seeded()
  assert.equal(s.getSnapshot(q(1)).total,2)
  assert.equal(s.getSnapshot(q(3)).total,0)
  assert.equal((await search(3,{scope:'task'})).total,0)
  assert.equal((await search(3,{scope:'workspace'})).total,3)
})
test('A1 empty chat has no devices',async()=>{
  const {s,q}=await seeded()
  assert.deepEqual(s.getSnapshot(q(3)).devices,[])
})
test('A2 absent session has no devices',async()=>{
  const {s}=await seeded()
  assert.deepEqual(s.getSnapshot({}).devices,[])
})
test('A3 picking A keeps B selectable but hides C',async()=>{
  const {s,q,a,b}=await seeded()
  const snap=s.getSnapshot(q(1,a.deviceId))
  assert.equal(snap.total,1)
  assert.deepEqual(snap.devices.map(d=>d.id).sort(),[a.deviceId,b.deviceId].sort())
})
test('A4 default history stays in current chat',async()=>{
  const {search}=await seeded()
  assert.equal((await search(3)).total,0)
  assert.equal((await search(1)).total,2)
})
test('A5 marking A read leaves B unread in both views',async()=>{
  const {s,q,a,b}=await seeded()
  const qa=q(1,a.deviceId), qb=q(1,b.deviceId)
  const before=s.getUnread(qa)
  assert.equal(before.newCount,1)
  assert.equal(s.getUnread(qb).newCount,1)
  await s.markRead(before.key,s.globalRevision)
  assert.equal(s.getUnread(qa).newCount,0)
  assert.equal(s.getUnread(qb).newCount,1)
  const all=s.getSnapshot(q(1))
  assert.equal(all.unread.newCount,1)
  assert.deepEqual(all.items.filter(r=>r.unread).map(r=>r.traceId),[b.traceId])
  await s.markRead(all.unread.key,all.revision)
  assert.equal(s.getUnread(qb).newCount,0)
})

test('B0 keep ordinary arguments and path',async()=>{
  const {add}=fixture()
  const r=await add(1,'ssh demo@a.example "ROS_DOMAIN_ID=7 ls /tmp/demo"')
  assert.match(r.summary,/ROS_DOMAIN_ID=7/)
  assert.match(r.summary,/\/tmp\/demo/)
})
test('B1 omit even short write bodies',async()=>{
  const {add,s,tables}=fixture()
  const r=await add(1,'ssh demo@a.example "printf DEMO_FILE_BODY_759 > example.md"')
  const visible=JSON.stringify(r)
  assert.ok(visible.includes('example.md'))
  const data=JSON.stringify([[...s.cache.values()],[...tables.operations.values()]])
  assert.equal(data.includes('DEMO_FILE_BODY_759'),false)
})
test('B2 bound actual stored command by UTF-8 bytes',async()=>{
  const {add}=fixture()
  const r=await add(1,'ssh demo@a.example "python3 -c \'print(123) # '+ '中'.repeat(4000)+'\'"')
  const bytes=Buffer.byteLength(r.summary,'utf8')
  assert.ok(bytes<=8192,'stored '+bytes+' bytes')
  assert.ok(!r.summary.includes('\uFFFD'))
})
test('B3 do not keep a long script prefix in another field',async()=>{
  const {add}=fixture()
  const r=await add(1,'ssh demo@a.example "python3 -c \'print(123) # BODY_LONG_884'+ 'x'.repeat(9000)+'\'"')
  assert.equal(JSON.stringify(r).includes('BODY_LONG_884'),false)
})
test('B4 purpose hint survives output formats',async()=>{
  const {add}=fixture()
  const r=await add(1,'ssh demo@a.example pwd','DemoPurpose483')
  const missing=['txt','csv','json'].filter(fmt=>!formatReadout(fmt,[r]).includes('DemoPurpose483'))
  assert.deepEqual(missing,[])
})
