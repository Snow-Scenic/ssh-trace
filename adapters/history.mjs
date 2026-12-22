import fs from 'node:fs'
import path from 'node:path'
import { createHash, createHmac, randomUUID } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { rules, categories, selectRows, LIMIT } from './facts.mjs'
import { FOCUS_ACTIONS } from '../lib/policy.js'

const MAX_CALLS=100, MAX_ROWS=1200
const marker='<script type="application/json" id="trace-data">'
const template=new URL('./report.html',import.meta.url)
const hash=value=>createHash('sha256').update(value).digest('hex').slice(0,24)

// Only fixed role names are printable. Unknown/custom types never enter reports or model context;
// they become a generic label or a session-scoped HMAC short id, and identical ids in other sessions differ.
const KNOWN_AGENT_ROLES = new Set([
  'worker', 'explorer', 'reviewer', 'planner', 'researcher', 'tester', 'coder', 'analyst',
  'general-purpose', 'explore', 'plan', 'claude-code-guide',
])
const MAIN_AGENT_TYPES = new Set([
  'main', 'root', 'primary', 'lead', 'parent', 'orchestrator', 'default', 'assistant',
  'claude', 'codex', 'main-agent', 'primary-agent',
])
const escapeRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const ROLE_RE = [...KNOWN_AGENT_ROLES].map(escapeRe).join('|')
const SAFE_AGENT = new RegExp(`^(?:sub(?:-[0-9a-f]{6})?|(?:${ROLE_RE})(?:-[0-9a-f]{6})?)$`)
const hashAgent = (session, type, id) => createHmac('sha256', session)
  .update('agent-label\0' + type + '\0' + id).digest('hex').slice(0, 6)
function normalizedType(value) {
  return typeof value === 'string' ? value.trim().toLowerCase().replace(/_/g, '-') : ''
}
export function agentLabel(event) {
  const rawType = typeof event?.agent_type === 'string' ? event.agent_type.trim().toLowerCase() : ''
  const type = normalizedType(rawType)
  const agentId = typeof event?.agent_id === 'string' && event.agent_id.length > 0 ? event.agent_id : ''
  const sessionId = typeof event?.session_id === 'string' && event.session_id.length > 0 ? event.session_id : ''
  const hasParent = typeof event?.parent_tool_use_id === 'string' && event.parent_tool_use_id.length > 0
  if (MAIN_AGENT_TYPES.has(type) && !hasParent) return null
  if (!rawType && !agentId && !hasParent) return null
  const role = KNOWN_AGENT_ROLES.has(rawType) ? rawType : null
  if (role) return agentId && sessionId ? `${role}-${hashAgent(sessionId, 'role:' + role, agentId)}` : role
  if (agentId && sessionId) return 'sub-' + hashAgent(sessionId, 'type:' + type, agentId)
  return 'sub'
}
// Shared read/display rule for new and legacy report labels; legacy raw strings never pass through.
export function displayAgent(value) {
  if (value === null || value === undefined || value === '') return null
  if (typeof value !== 'string') return 'sub'
  if (SAFE_AGENT.test(value)) return value
  const type = normalizedType(value)
  if (MAIN_AGENT_TYPES.has(type)) return null
  const lower = value.toLowerCase()
  if (KNOWN_AGENT_ROLES.has(lower)) return lower
  return 'sub'
}
const validId=v=>typeof v==='string' && /^[0-9a-f]{24}$/.test(v)
const validCount=v=>Number.isSafeInteger(v) && v>=0
const validAgent=v=>v===null || (typeof v==='string' && SAFE_AGENT.test(v))
function ensure(value) { if (!value) throw Error('Invalid report') }

function record(event,observed) {
  const id=hash(event.tool_use_id)
  const rows=observed.rows.map(({action,rule,seq,conditional,destination,port})=>({
    action,rule,seq,conditional,
    target:destination ? createHmac('sha256',event.session_id).update(JSON.stringify([destination,port])).digest('hex').slice(0,12) : 'unknown',
  }))
  // Keep trailing risk if even the non-query rows alone exceed capacity.
  const risk=rows.filter(r=>r.action!=='query')
  return {id,at:Date.now(),failed:observed.failed,agent:agentLabel(event),total:rows.length,omittedRisk:Math.max(0,risk.length-LIMIT),
    rows:selectRows(rows)}
}

// Rebuild a strict projection on every update. Never re-embed arbitrary data or markup from an older report.
function previous(file,host,session) {
  let stat
  try { stat=fs.lstatSync(file) } catch(e) { if(e.code==='ENOENT')return {calls:[],expired:0}; throw e }
  ensure(stat.isFile() && !stat.isSymbolicLink() && stat.size<1024*1024)
  const html=fs.readFileSync(file,'utf8')
  const start=html.indexOf(marker),end=html.indexOf('</script>',start)
  ensure(start>=0 && end>start)
  const data=JSON.parse(html.slice(start+marker.length,end))
  ensure(data.version===1 && data.host===host && data.session===session && validCount(data.expired))
  ensure(Array.isArray(data.calls) && data.calls.length<=MAX_CALLS)
  const calls=data.calls.map(({id,at,failed,total,omittedRisk,agent,rows})=>{
    ensure(validId(id) && validCount(at) && at<8640000000000000 && typeof failed==='boolean')
    ensure(agent===undefined || agent===null || (typeof agent==='string' && agent.length<=128))
    const cleanAgent=displayAgent(agent)
    ensure(validAgent(cleanAgent))
    ensure(validCount(total) && total>0 && Array.isArray(rows) && rows.length===Math.min(total,LIMIT))
    ensure(validCount(omittedRisk) && omittedRisk<=total-rows.length)
    let last=0
    return {id,at,failed,agent:cleanAgent,total,omittedRisk,rows:rows.map(({action,rule,seq,conditional,target})=>{
      ensure(typeof action==='string' && Object.hasOwn(categories,action) && typeof rule==='string' && Object.hasOwn(rules,rule))
      ensure(typeof conditional==='boolean' && validCount(seq) && seq>last && seq<=total)
      ensure(typeof target==='string' && /^(unknown|[0-9a-f]{12})$/.test(target))
      last=seq
      return {action,rule,seq,conditional,target}
    })}
  })
  return {calls,expired:data.expired}
}

// A manual query can address only the current hook's session, never a supplied file name.
export function readCodexHistory(sessionId, env) {
  const base = env.PLUGIN_DATA
  if (env.SSH_TRACE_HISTORY === '0' || typeof base !== 'string' || !path.isAbsolute(base) ||
      typeof sessionId !== 'string' || !sessionId || sessionId.length > 1024) return
  const session = hash('codex\0' + sessionId)
  const root = path.join(base,'ssh-trace-v1')
  const dir = path.join(root,'codex')
  for (const folder of [base,root,dir]) {
    let stat
    try { stat = fs.lstatSync(folder) }
    catch (e) { if (e.code === 'ENOENT') return {calls:[],expired:0}; throw e }
    ensure(stat.isDirectory() && !stat.isSymbolicLink())
  }
  const data = previous(path.join(dir,'trace-' + session + '.html'),'codex',session)
  for (const call of data.calls) {
    call.short = createHmac('sha256',session).update(call.id).digest('hex').slice(0,8)
  }
  return data
}

export function render(data) {
  const safe = Array.isArray(data?.calls)
    ? { ...data, calls: data.calls.map(call => ({ ...call, agent: displayAgent(call.agent) })) }
    : data
  return fs.readFileSync(template,'utf8')
    .replace('<!--TRACE_DATA-->',()=>marker+JSON.stringify({...safe,focusActions:FOCUS_ACTIONS,rules,categories}).replaceAll('<','\\u003c')+'</script>')
}

export async function saveHistory(host,event,observed,env=process.env) {
  const base=host==='claude'?env.CLAUDE_PLUGIN_DATA:env.PLUGIN_DATA
  if(env.SSH_TRACE_HISTORY==='0'||!base||!path.isAbsolute(base)||!observed.rows) return
  if(![event.session_id,event.tool_use_id].every(x=>typeof x==='string'&&x.length>0&&x.length<=1024)) return '缺少会话或调用标识，未保存。'
  const session=hash(host+'\0'+event.session_id)
  const dir=path.join(base,'ssh-trace-v1',host)
  for(const folder of [path.join(base,'ssh-trace-v1'),dir]){
    fs.mkdirSync(folder,{recursive:true,mode:0o700})
    ensure(!fs.lstatSync(folder).isSymbolicLink())
  }
  const file=path.join(dir,'trace-'+session+'.html')
  const item=record(event,observed)
  const lock=file+'.lock'
  for(let i=0;;i++){
    try{fs.mkdirSync(lock,{mode:0o700});break}
    catch(e){if(e.code!=='EEXIST'||i>=30)throw e;await delay(30)}
  }
  const temp=path.join(lock,randomUUID()+'.tmp')
  try{
    const data=previous(file,host,session)
    if(data.calls.some(c=>c.id===item.id))return
    data.calls.unshift(item)
    data.calls.sort((a,b)=>b.at-a.at)
    let size=data.calls.reduce((sum,c)=>sum+c.rows.length,0)
    while(size>MAX_ROWS||data.calls.length>MAX_CALLS){
      size-=data.calls.pop().rows.length
      data.expired++
    }
    const html=render({...data,version:1,host,session})
    fs.writeFileSync(temp,html,{flag:'wx',mode:0o600})
    fs.renameSync(temp,file)
    if(item.total>LIMIT)return '历史保留 '+LIMIT+' 步，遗漏 '+(item.total-LIMIT)+' 步，其中风险候选 '+item.omittedRisk+' 步。'

  }finally{
    fs.rmSync(temp,{force:true})
    fs.rmdirSync(lock)
  }
}
