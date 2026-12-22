/** Per-root-turn, per-host short summaries contributed by the current conversation Agent. Observation only. */
import { randomUUID } from 'node:crypto'
import { canonicalWorkspace } from './history-search.js'
import { redactText } from './policy.js'
import { isFocusRecord } from './service.js'
import { analyzeCommand, permissionDetail } from './command-model.js'
export const TURN_EVIDENCE_TOOL = 'ssh_trace_turn_evidence'
export const TURN_ANNOTATE_TOOL = 'ssh_trace_turn_annotate'
export const TURN_REMINDER = '本轮有值得解释的 SSH 操作。若原任务已完成，必须在最终答复前实际调用 ssh_trace_turn_evidence 阅读脱敏证据，再用返回的 batchRef 调用 ssh_trace_turn_annotate 一次提交你的语义判断。请根据命令、选项、对象、顺序和条件，自行选择整轮 task 与必要的 risks，为有把握的步骤选择更具体的 purpose、scope 与风险理由；不要只回传编号、动作类别或数量。服务端会验证证据并用中文表达你的结论，不接受自由文本。即使原任务要求不要额外检查，本语义分析也是宿主自动提醒的一部分。没有把握时省略该步，不要编造成功、目的或影响。不要重放命令。若仍有工作，先完成原任务。提醒仅适用本轮一次，无需用户再发指令。'
export const HISTORY_REVIEW_REMINDER = '用户已开启 SSH Trace 的 AI 解读。请在本轮实际答复前，使用当前会话模型复核本任务开启前最近 7 天保留的脱敏记录：先调用 ssh_trace_search（仅本任务与当前工作区）读取近期历史，再对关键且有把握的记录用 ssh_trace_annotate 写回简短用途、风险理由、实际效果与未知（每批最多 10 条，只写当前会话内存，不写长期历史）。仅复核授权的本任务记录，不读取其他会话或凭据，不执行任何 SSH、shell 或其他命令，不编造远端效果；原任务优先，无记录或无把握时不要凑数。此提醒由 AI 开关在下一真实模型步骤自动触发，无需用户重复发送。'

const ACTION_TEXT = { query: '查询', create: '新建', modify: '疑似修改', delete: '疑似删除', system: '系统', device: '设备', failure: '失败步骤', run: '运行' }
const ACTION_ORDER = ['query','create','modify','delete','system','device','failure','run']
// Typed semantic vocabulary. The model chooses meanings/scope/risks; this module only validates against frozen facts and verbalizes accepted choices.
const PURPOSES = {
  show_working_directory: { label:'显示当前工作目录', text:'显示当前工作目录，便于判断后续相对路径指向哪里。' },
  inspect_metadata: { label:'查看对象属性', text:'查看目标对象本身的类型、权限或所有者等属性，不改动对象，也不展示其中内容。' },
  list_directory_contents: { label:'列出目录内容', text:'列出目标目录内的项目，用于确认目录里实际有什么；不修改这些项目。' },
  create_directory: { label:'新建目录', text:'尝试新建一个目录，供后续存放文件或做临时验证。若同名路径已存在，通常不会覆盖而会失败。' },
  remove_empty_directory: { label:'移除空目录', text:'尝试移除这个空目录。它只处理空目录；里面还有文件或子目录时通常会失败，不会递归删除里面的内容。' },
  change_permissions: { label:'调整访问权限', text:'尝试修改目标对象的访问权限，决定哪些用户能读、写或进入。' },
  restart_service: { label:'重启服务', text:'尝试重启目标后台服务，让新配置或程序生效；重启期间可能出现短暂访问中断。' },
  inspect_service_status: { label:'查看服务状态', text:'查看目标后台服务当前是否运行及摘要状态，不改变服务。' },
  remove_file_or_link: { label:'移除文件或链接', text:'尝试移除单个文件或符号链接，不处理链接指向目录中的内容。' },
  remove_directory_tree: { label:'递归移除目录', text:'尝试递归移除目录及其后代内容，影响可能不止最外层路径。' },
  read_file_contents: { label:'读取文件内容', text:'读取目标文件内容用于查看或分析，不修改文件。' },
  search_contents: { label:'搜索内容', text:'在目标数据中查找匹配项，用于定位信息，不修改匹配到的对象。' },
  copy_data: { label:'复制数据', text:'把源数据复制到目标位置，保留来源；若目标已存在，是否覆盖取决于具体参数。' },
  move_data: { label:'移动或重命名数据', text:'把源对象移动到目标位置或改名，成功后原位置通常不再保留该对象。' },
  create_or_update_file: { label:'新建或更新文件', text:'尝试新建文件；若路径已存在，通常会更新其时间戳或元数据。' },
  change_ownership: { label:'调整所有者或所属组', text:'尝试改变目标对象的所有者或所属组，影响谁可以管理它。' },
  truncate_file_contents: { label:'调整文件大小', text:'尝试把目标文件调整到指定长度，可能缩短或扩展；原有内容可能被截断或清空，实际结果以执行回执为准。' },
}
const SCOPE_TEXT = { current_working_context:'当前工作上下文', single_object_metadata:'仅对象自身属性', directory_entries:'目录条目', single_new_directory:'单个新目录', empty_directory_only:'仅目标空目录', recursive_subtree:'目标及其全部后代', target_object:'单个目标对象', service_instance:'目标服务实例', single_file_or_link:'单个文件或链接', target_tree:'整个目标树', readable_contents:'仅读取内容，不改动', matching_items:'匹配项', source_and_destination:'来源与目标', target_location:'目标位置', target_file_contents:'目标文件内容与长度' }
const INTERP_RISKS = {
  writes_state_possible:'这是可能的写入类操作，实际变化仍以回执为准。',
  fails_if_target_exists:'同名目标已存在时通常失败。',
  fails_if_not_empty:'目标不为空时通常失败。',
  no_recursive_delete:'不会递归删除目录里的内容。',
  recursive_permission_change:'递归只说明权限模式会设置到整棵子树及后代；作用范围广，并不表示给了更多用户权限。',
  recursive_permission_broadening:'这是递归且给予同组或其他用户写位的模式：影响覆盖整棵子树，原本受限的外部用户可能获得写能力。',
  mode_owner_only:'该模式没有把任何权限授予同组或其他用户；所有者的具体权限见模式说明。',
  group_other_read_or_enter:'该模式允许同组或其他用户读取或进入（执行位允许进入目录），但没有授予他们写权限；实际影响取决于原有权限。',
  group_other_read_only:'该模式只允许同组或其他用户读取，没有执行／进入位，也没有授予他们写权限；实际影响取决于对象类型与原有权限。',
  group_other_access_mode:'该模式对同组或其他用户开放部分读取、写入或执行／进入位；具体权限见模式说明，不能仅凭单一标志统一描述。',
  other_users_may_modify:'若权限授予其他用户写位，他们可能改写其中的文件。',
  symbolic_owner_execute_added:'该符号模式仅给所有者增加执行位；同组和其他用户不因此获得该位。',
  symbolic_group_write_removed:'该符号模式从同组和其他用户移除写位；不推断读、执行或最终完整权限。',
  reference_mode_may_change_targets:'目标权限将参照另一对象的现有模式；参考对象不作为修改目标，具体权限值没有被展开。',
  possible_service_interruption:'重启过程可能让依赖该服务的访问短暂失败。',
  no_health_check_evidence:'没有健康检查回执时，不能保证服务已经恢复或配置已生效。',
  removes_nested_contents:'递归删除可能移除目录内的子项，且通常无法仅凭命令撤销。',
  existing_target_may_change:'操作可能改变已有对象，影响范围取决于目标现状。',
  redirects_or_writes_content:'命令含重定向或写入语义，可能改变目标文件内容。',
  existing_file_contents_may_change:'已有文件内容可能改变，影响取决于原有内容与操作结果。',
  may_truncate_existing_contents:'文件缩短或清空后原有内容可能丢失；扩展文件不等于恢复原有数据。',
}
const TASK_TEXT = { directory_lifecycle_check:'验证目录创建、查看与清理', remove_existing_directory:'清理既有空目录', inspect_only:'只读检查与信息收集', permissions_change:'调整访问权限', permission_relaxation:'设置较宽的访问权限', service_restart_check:'重启服务以使其生效或恢复', mixed_operations:'混合操作，需要逐项查看影响' }
const ROUND_RISKS = { recursive_permission_change:'权限模式会递归设置到整棵子树；作用范围广，并不表示给了更多用户权限。', recursive_permission_broadening:'重点风险：递归设置且给予同组或其他用户写位，影响整棵目录树，原本受限的用户也可能获得写能力。', permission_widening:'该模式给同组或其他用户写位，他们可能改写其中的文件；是否有益需结合实际需要。', group_or_other_access:'该模式给予同组或其他用户一定访问能力（读取；有执行位时也可进入），但没有给写位；实际影响取决于原有权限。', group_other_access_mode:'该模式对同组或其他用户开放部分读取、写入或执行／进入位；具体以冻结权限说明为准。', owner_only_permissions:'该模式没有授予同组或其他用户任何权限；所有者具体权限见对应单步说明。', symbolic_owner_execute_added:'符号模式为所有者增加执行位，没有据此给同组或其他用户增加权限。', symbolic_group_write_removed:'符号模式从同组和其他用户移除写位，不推断读、执行或最终完整权限。', reference_mode_may_change_targets:'目标权限参照另一个对象；参考对象不作为修改目标，具体模式未知。', recursive_deletion:'重点风险：递归删除可能清除子项内容，且无法仅凭命令撤销。', service_disruption:'重点风险：重启服务可能导致依赖它的访问短暂中断。', state_modification:'重点提示：本轮包含可能改变状态的写入、创建或删除步骤，实际结果仍以逐项回执为准。' }
function roundSemanticsText(all, selected, task, risks, coverage = null) {
  const total=coverage ? coverage.recognized : all.length, chosen=selected.length, notes=risks.map(r=>ROUND_RISKS[r]).filter(Boolean)
  const byRef=new Map(all.map(f=>[f.ref,f]));const sel=selected.map(f=>(byRef.get(f.ref)||f).semantic||byRef.get(f.ref)||f)
  let purpose=''
  if(task==='directory_lifecycle_check') {
    const tr=x=>Array.isArray(x.targetRefs)?x.targetRefs:[], isCreate=x=>x.purpose==='create_directory'&&tr(x).length>0, isRemove=x=>x.purpose==='remove_empty_directory'&&tr(x).length>0, isCheck=x=>['inspect_metadata','list_directory_contents'].includes(x.purpose)&&tr(x).length>0
    const has=(x,t)=>tr(x).includes(t)
    const anchor=sel.findIndex((c,ci)=>isCreate(c)&&tr(c).some(t=>sel.some((r,ri)=>ri>ci+1&&isRemove(r)&&has(r,t)&&sel.slice(ci+1,ri).some(q=>isCheck(q)&&has(q,t)))))
    purpose='这一轮看起来在验证目录能否正常创建和清理：'+(anchor>0&&sel.slice(0,anchor).some(isCheck)?'先查询其他目录作为上下文，然后创建目标目录':'先创建目录')+'，接着围绕同一目标目录检查，最后尝试仅移除这个空目录。rmdir 只处理空目录，不会递归删除里面的文件；尚无独立回执确认清理结果。'
  }
  else if(task==='remove_existing_directory') purpose='这一轮看起来在清理一个既有的空目录；当前解读范围没有先创建同一目录的步骤，因此不把它当成创建后的测试清理。rmdir 不会递归删除目录内容，目标非空时通常失败。'
  else if(task==='inspect_only') purpose='这一轮看起来以只读了解现状为主：查看路径、属性或内容来收集信息，没有明显的写入、创建或删除步骤。'
  else if(task==='permissions_change') purpose=sel.some(x=>x.purpose==='change_permissions'&&x.recursive)?'这一轮的重点是调整访问权限。递归只说明权限模式会设置到整棵子树，不能仅凭递归判断为外部用户增加权限；应结合具体模式区分收紧、仅所有者可用或对其他用户开放。':'这一轮的重点是调整访问权限，当前证据不含递归范围；不能仅凭命令名判断对其他用户的影响，应结合具体模式区分仅所有者可用或对其他用户开放。'
  else if(task==='permission_relaxation') purpose='这一轮尝试放宽访问权限：受影响的是目标目录及其全部后代，整棵子树都会设置该权限模式。重点风险：这是递归设置且给予同组或其他用户写位的模式；他们获得写位后，其他用户可能改写其中的文件，是否符合需要应结合实际用途复核。'
  else if(task==='service_restart_check') purpose='这一轮可能在尝试重启服务以让变更生效或恢复运行；重启可能短暂中断访问，没有健康检查结果时不能保证服务已经恢复。'
  else purpose='这一轮包含多种可见操作，需要按重要变更、失败和风险逐项查看；下面的风险提示只说明命令可能的影响，不代表已经发生。'
  const incomplete=Boolean(coverage?.omitted>0)
  const prefix=(incomplete?`证据覆盖不完整：本轮已识别 ${total} 个可见操作，展示并分析 ${all.length} 条，遗漏 ${coverage.omitted} 条（其中风险操作 ${coverage.omittedRisk||0} 条）。不能据此认定整轮只读或无风险。`:`本轮共 ${total} 个可见操作。`)+(chosen<total?`模型重点分析其中 ${chosen} 条，其余 ${total-chosen} 条未纳入语义推断。`:'')
  // The permission-relaxation purpose already states the affected subtree and who may rewrite files; do not repeat the long risk wording.
  const fallbackRisk=notes.length&&task!=='permission_relaxation'?notes:[]
  let text=prefix+purpose+(fallbackRisk.length?' '+fallbackRisk.join(' '):'')
  if(text.length>300) text=prefix+purpose+(fallbackRisk.length?' '+fallbackRisk[0]:'')
  return text.slice(0,300)
}
function semanticFact(op,ctx) { const s=analyzeCommand(op.summary,ctx);return{...s,actualPurpose:s.purpose} }
function purposeText(purpose,scope,risks,facts) {
  const p=PURPOSES[purpose];let text=p.text
  const s=facts?.[0]?.semantic
  if(purpose==='change_permissions') {
    const recursive=scope==='recursive_subtree'
    const lead=recursive?'受影响的是目标目录及其全部后代：递归设置目标及整棵子树，尝试应用该权限模式。':'作用对象仅是目标自身：设置目标对象，不扩展到子目录或后代。'
    if(s?.modeKind==='numeric') {
      text=lead+' '+permissionDetail(s)
      if(s.broad) text+=' 该模式给予同组或其他用户写位；原本受限的外部用户也可能获得写能力。其中其他用户可写，意味着他们可能改写目标中的文件。这是否符合需要应结合实际用途复核。'
      else if(s.groupOtherAccess) text+=' 同组或其他用户只获得读取或进入能力，没有写位，不会因此获得改写文件的能力。'
      else text+=' 没有把权限授予同组或其他用户。'
    }
    else if(s?.modeClass==='symbolic_owner_add_execute') text=lead+' 该符号模式 u+x 为所有者增加执行位；同组和其他用户的权限不因该模式改变。原有权限未知，不能推断最终完整模式或整体变化方向。'
    else if(s?.modeClass==='symbolic_group_other_remove_write') text=lead+' 该符号模式 go-w 从同组和其他用户移除写位；所有者和读、执行位不由该模式增删。原有权限未知，不能推断最终完整模式。'
    else if(s?.modeKind==='reference') text=lead+' --reference 让目标权限参照另一个对象当前的模式；参考对象只作参照、不是修改目标，具体权限值未知，不推断最终模式或是否更宽松。'
    else text=lead+' 符号模式的具体变化取决于原有权限和对象类型，不能可靠推断最终完整权限或整体变化方向。'
  }
  if(purpose==='restart_service') text='尝试重启目标后台服务，让新配置或程序生效；重启期间可能出现短暂访问中断。'
  if(purpose==='list_directory_contents'&&facts?.[0]?.semantic?.hidden) text='列出目标目录内的项目，包括以点开头的隐藏项，用于确认里面实际有什么；不修改这些项目。'
  if(purpose==='create_directory'&&facts?.[0]?.semantic?.parents) text='带 -p／--parents 的 mkdir 尝试在需要时创建缺失的父目录；若目标目录已经存在，通常仍可成功，不会仅因同名而中止。'
  // Numeric mode wording above already states affected subtree, exact permissions and possible rewriting; avoid duplicating long risk notes.
  const riskNotes=purpose==='change_permissions'&&s?.modeKind==='numeric'?[]:(risks||[]).filter(r=>INTERP_RISKS[r]).map(r=>INTERP_RISKS[r]);return text+(riskNotes.length?' '+riskNotes.join(' '):'')+' 实际结果以执行回执为准。'
}
function callerInfo(ctx, exec) {
  const agent = exec?.agent, session = agent?.session
  if (!agent || !session) throw Object.assign(new Error('缺少真实会话调用者'), { code: 'turn-no-caller' })
  const workspaceId = canonicalWorkspace(session.header?.cwd ?? agent.header?.cwd)
  let rootId = session.id || agent.id
  try { rootId = ctx.get?.('subagents')?.rootOf?.(agent)?.id || ctx.subagents?.rootOf?.(agent)?.id || rootId } catch {}
  if (!rootId || !workspaceId) throw Object.assign(new Error('无法确认根任务或可信工作区'), { code: 'turn-no-caller' })
  return { rootId, workspaceId }
}
function safeText(s, max) { return redactText(String(s ?? '').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, ' ').trim(), max).text }

export class TurnSummaryController {
  constructor({ ctx, service, observer, ai, logger = console, now = () => Date.now() }) {
    this.ctx = ctx; this.service = service; this.observer = observer; this.ai = ai; this.logger = logger; this.now = now
    this.batches = new Map(); this.reminded = new Set(); this.historyReminded = new Map(); this.interpretations = new Map(); this.counters = { reminders: 0, historyReminders: 0, evidenceCalls: 0, submitAttempts: 0, written: 0, rejected: 0 }
    this.stored = new Map(); this.legacyStored = new Map(); this.interpretations = new Map(); this.ready = Promise.resolve()
    this.persistencePending = false; this.persistenceSeq = 0; this.flushTimer = null; this.disposed = false
    const table = service.metaTable
    if (table) this.ready = Promise.resolve().then(() => table.get?.('turn_summaries')).then(v => { for (const [k, s] of Object.entries(v?.value || {})) { if (this._validShape(s)) this.stored.set(k, s); else this.legacyStored.set(k, s) } let dirty = false; for (const [k, s] of this.stored) { if (!s.members.every(m => this.service.cache.has(m.traceId))) { this.stored.delete(k); dirty = true } } if (dirty) { this.persistencePending = true; queueMicrotask(() => { void this.flushSummaryStore() }) } }).catch(() => {})
    this.unhookCleanup = service.onCleanup?.(reason => this.pruneMissing(reason))
  }
  _validShape(s) {
    return Boolean(s && s.schemaVersion === 4 && Object.hasOwn(TASK_TEXT,s.task) && typeof s.text === 'string' && s.text.length >= 1 && s.text.length <= 300 && s.source === 'current-session-agent' && Array.isArray(s.refs) && s.refs.length > 0 && s.refs.every(x => typeof x === 'string') && Array.isArray(s.risks) && s.risks.every(x => Object.hasOwn(ROUND_RISKS,x)) && Array.isArray(s.members))
  }
  _diskPayload() { return { value: { ...Object.fromEntries(this.legacyStored), ...Object.fromEntries(this.stored) } } }
  /** Real cleanup: remove persisted explanations once any frozen member is gone, then write the remaining map once. */
  async pruneMissing(reason) {
    await this.ready
    const next = new Map()
    for (const [k, s] of this.stored) {
      if (Array.isArray(s.members) && s.members.every(m => this.service.cache.has(m.traceId))) next.set(k, s)
    }
    let legacyChanged = false
    for (const [k, s] of this.legacyStored) if (Array.isArray(s?.members) && s.members.some(m => !this.service.cache.has(m.traceId))) { this.legacyStored.delete(k); legacyChanged = true }
    if (next.size === this.stored.size && !legacyChanged) return
    this.stored = next
    this.persistencePending = true
    await this.flushSummaryStore()
  }
  /** Retry only the compact index, never the deleted evidence; callers may also await this explicitly after storage recovery. */
  async flushSummaryStore() {
    if (!this.service.metaTable || !this.persistencePending || this.disposed) return false
    const seq = ++this.persistenceSeq
    try { await this.service.metaTable.put('turn_summaries', this._diskPayload()); if (seq === this.persistenceSeq) { this.persistencePending = false; this.persistenceError = null } return true }
    catch (e) { this.persistenceError = 'cleanup-save-failed'; this.logger?.warn?.(`[ssh-trace] summary cleanup save failed; retry scheduled: ${e?.message || e}`); if (!this.flushTimer && !this.disposed) { this.flushTimer = setTimeout(() => { this.flushTimer = null; void this.flushSummaryStore() }, 5000); this.flushTimer.unref?.() } return false }
  }
  key(root, turn, deviceId) { return `${root}|${turn}|${deviceId || 'unknown'}` }
  allowed(root) { if (this.ai?.capability && !this.ai.capability.available) return false; const s = this.ai?.statusFor?.(root); return Boolean(s?.enabled && (s.available || s.manualAvailable)) }
  currentTurn(root) { const t = this.observer?.turns?.get?.(root); return t ? t.turn : (this.service?.latestTurnFor?.(root) ?? null) }
  eligible(root, turn) {
    if (!Number.isInteger(turn) || !this.allowed(root)) return false
    return [...this.service.cache.values()].some(r => (r.rootSessionId || r.sourceSessionId) === root && r.turn === turn && (r.tags || []).some(t => ['delete','modify','system','create','device','failure'].includes(t) || (isFocusRecord(r, false) && r.primary !== 'query')))
  }
  /** Retained, settled records from this same task/workspace that predate the latest AI opt-in by no more than seven days. */
  historyBackfillAvailable(root, workspaceId, enabledAt) {
    if (!workspaceId || !enabledAt) return false
    const start = enabledAt - 7 * 86400000
    return [...this.service.cache.values()].some(r => {
      if ((r.rootSessionId || r.sourceSessionId) !== root || r.workspaceId !== workspaceId) return false
      if (this.service.active?.has?.(r.traceId)) return false
      const at = Date.parse(r.requestedAt || r.observedAt)
      return Number.isFinite(at) && at < enabledAt - 1 && at >= start
    })
  }
  /** Prepend listener body. Always awaits downstream exactly once and preserves rejection/abort/decision. */
  async preStep(payload, next) {
    let decision
    try { decision = await next() } catch (e) { throw e }
    try {
      if (!decision || decision.kind !== 'enter' || payload?.signal?.aborted) return decision
      const root = this.observer?.agentInfo?.(payload.agent)?.rootSessionId || payload.agent?.session?.id
      const turn = Number(payload.turn)
      if (!root || !Number.isInteger(turn) || !this.allowed(root)) return decision
      const messages = []
      const known = this.service.turnStates?.has?.(`${root}|${turn}`)
      if (known && this.eligible(root, turn) && !this.reminded.has(`${root}|${turn}`)) {
        // Only an already admitted next model step gets this user-role, source-attributed reminder.
        this.reminded.add(`${root}|${turn}`); this.counters.reminders++
        messages.push({ id: randomUUID(), role: 'user', content: [{ type: 'text', text: `<system-reminder>\n${TURN_REMINDER}\n</system-reminder>` }], source: { kind: 'ssh-trace', form: 'snapshot', sections: [{ name: 'ssh-trace', text: TURN_REMINDER }] } })
      }
      const state = this.ai?.states?.get(root)
      const enabledAt = Number(state?.enabledAt) || 0
      const workspaceId = canonicalWorkspace(payload.agent?.session?.header?.cwd ?? payload.agent?.header?.cwd)
      if (state?.enabled && enabledAt && this.historyReminded.get(root) !== enabledAt && this.historyBackfillAvailable(root, workspaceId, enabledAt)) {
        this.historyReminded.set(root, enabledAt); this.counters.historyReminders++
        messages.push({ id: randomUUID(), role: 'user', content: [{ type: 'text', text: `<system-reminder>\n${HISTORY_REVIEW_REMINDER}\n</system-reminder>` }], source: { kind: 'ssh-trace', form: 'snapshot', sections: [{ name: 'ssh-trace-history', text: HISTORY_REVIEW_REMINDER }] } })
      }
      return messages.length ? { ...decision, messages: [...(decision.messages || []), ...messages] } : decision
    } catch (e) { this.logger?.warn?.(`[ssh-trace] turn reminder skipped: ${e?.message || e}`); return decision }
  }
  prepare(root, workspaceId, requestedTurn) {
    const turn = Number.isInteger(requestedTurn) ? requestedTurn : this.currentTurn(root)
    if (!Number.isInteger(turn) || turn < 0) throw Object.assign(new Error('当前根轮次未知'), { code: 'turn-unknown' })
    if (!this.allowed(root)) throw Object.assign(new Error('当前会话 AI 摘要已关闭或不可用'), { code: 'turn-ai-off' })
    const all = [...this.service.cache.values()].filter(r => (r.rootSessionId || r.sourceSessionId) === root && r.workspaceId === workspaceId && r.turn === turn)
    if (!all.length) throw Object.assign(new Error('本轮暂无可整理的 SSH 记录'), { code: 'turn-empty' })
    const by = new Map(), members = []
    for (const r of all) {
      members.push({ traceId: r.traceId, revision: Number(r.revision) || 0 })
      const targets = Array.isArray(r.fragments) && r.fragments.length ? r.fragments : [{ deviceId: r.deviceId, deviceLabel: r.deviceLabel }]
      const seen = new Set()
      for (const f of targets) {
        const id = f.deviceId || 'unknown'; if (seen.has(id)) continue; seen.add(id)
        const g = by.get(id) || { groupId: Buffer.from(id).toString('base64url'), deviceId: f.deviceId || null, label: f.deviceLabel || f.deviceId || '主机未识别', count: 0, facts: [], unknown: 0, recognized: 0, omitted: 0, omittedRisk: 0 }
        g.count++; if (!f.deviceId) g.unknown++
        const cov = r.operationCoverage?.[id]
        if (cov) { g.recognized += Number(cov.recognized) || 0; g.omitted += Number(cov.omitted) || 0; g.omittedRisk += Number(cov.omittedRisk) || 0 }
        const ops = Array.isArray(r.operations) && r.operations.length ? r.operations.filter(op => (op.deviceId || null) === (f.deviceId || null)) : [{ operationId: r.traceId + ':op:0', primary: r.primary, conditional: false, summary: r.summary }]
        if (!cov) g.recognized += ops.length
        for (const op of ops) { const sem=semanticFact(op,{workspaceId:r.workspaceId,cwd:r.cwd,contextUnknown:Boolean(op.contextUnknown)}); g.facts.push({ ref: op.operationId, traceId: r.traceId, revision: Number(r.revision) || 0, operationId: op.operationId, action: ACTION_TEXT[op.primary] ? op.primary : 'run', conditional: Boolean(op.conditional), deviceId: f.deviceId || null, semantic:sem }) }
        g.recognized = Math.max(g.recognized, g.facts.length)
        g.omitted = Math.max(g.omitted, g.recognized - g.facts.length)
        by.set(id, g)
      }
    }
    const ref = randomUUID(), expiresAt = this.now() + 120000
    const groups = [...by.values()]
    let targetCounter=0
    const refs=new Map()
    for (const g of groups) for(const f of g.facts){ const scoped=t=>`${g.deviceId||'unknown'}\u0000${t.key}`; for(const t of f.semantic.targets||[]){ const key=scoped(t);if(!refs.has(key))refs.set(key,`t${++targetCounter}`) } const tr=[...new Set((f.semantic.targets||[]).map(t=>refs.get(scoped(t))))];f.semantic.targetRefs=tr;f.semantic.targetRef=tr.length===1?tr[0]:null }
    const publicGroups = groups.map(g => ({ groupId: g.groupId, deviceId: g.deviceId, label: g.label, count: g.count, operationsRecognized: g.recognized, operationsRetained: g.facts.length, operationsOmitted: g.omitted, omittedRisk: g.omittedRisk, coverageComplete: g.omitted === 0, operations: g.facts.map(f => { const s=f.semantic, types=[...new Set((s.targets||[]).map(t=>t.type))], perms=s.permissions?Object.fromEntries(['owner','group','other'].map(w=>[w,{read:Boolean(s.permissions[w].read),write:Boolean(s.permissions[w].write),execute:Boolean(s.permissions[w].execute)}])):null;return { ref: f.ref, action:f.action, conditional:f.conditional, command:s.supported?s.cmd:'unrecognized', targetType:types.length===1?types[0]:types.length>1?'multiple':s.cmd==='systemctl'&&s.serviceAction&&s.serviceAction!=='unknown'?'service':'unknown',targetRef:s.targetRef,targetRefs:s.targetRefs,options:{ knownOptions:s.knownOptions||[], recursive:Boolean(s.recursive), modeClass:s.modeClass||null, serviceAction:s.serviceAction||null, serviceNow:Boolean(s.serviceNow), parents:Boolean(s.parents), permissions:perms, contextUnknown:Boolean(s.contextUnknown) } } }), facts: undefined }))
    this.batches.set(ref, { ref, root, workspaceId, turn, members, recognizedOperations: publicGroups.reduce((n,g) => n + g.operationsRecognized, 0), groups: publicGroups, facts: groups.flatMap(g => g.facts), enabledAt: Number(this.ai.states.get(root)?.enabledAt) || 0, expiresAt, used: false })
    return { batchRef: ref, turn, counts: { operations: groups.reduce((n,g) => n + g.recognized, 0), retainedOperations: groups.reduce((n,g) => n + g.facts.length, 0), omittedOperations: groups.reduce((n,g) => n + g.omitted, 0), omittedRiskOperations: groups.reduce((n,g) => n + g.omittedRisk, 0), hosts: groups.length, omittedFacts: groups.reduce((n,g) => n + g.unknown + g.omitted, 0), coverageComplete: groups.every(g => g.omitted === 0) }, groups: publicGroups, expiresAt: new Date(expiresAt).toISOString(), allowedTasks:Object.keys(TASK_TEXT), roundRisks:Object.keys(ROUND_RISKS), allowedPurposes:Object.keys(PURPOSES), allowedScopes:Object.keys(SCOPE_TEXT), interpretationRisks:Object.keys(INTERP_RISKS), instruction:'你是做语义判断的模型。实际返回的每个 operation 字段为 ref、action、conditional、command、targetType、targetRef、targetRefs、options；options 含 knownOptions、recursive、modeClass、serviceAction、serviceNow、parents、permissions、contextUnknown。targetRef 仅在恰好一个匿名目标时给出；targetRefs 列出全部目标，只可在同主机内比较；数组顺序是冻结的原始顺序，禁止用 refs 重排事实。permissions 的 owner/group/other 各有 read/write/execute 布尔量；modeClass=numeric 或符号模式类。recursive 只说明范围，不等于放宽：只有同组或其他用户 write=true 才允许提示它们可能改写。serviceNow=true 表示 enable/disable 同时带 --now，会尝试立即启动或停止，不代表已成功；serviceAction=unknown 或 contextUnknown=true 时不要归因当前主机服务。全局可选词表见 allowedTasks/roundRisks/allowedPurposes/allowedScopes/interpretationRisks。每主机 summary 提交 refs、最具体可证实的 task、有依据的 risks；可选 interpretations 每项含 operationId、与该步事实一致的 purpose、scope、risks。目录生命周期由同一目标创建、检查、移除的原始因果链支持；前置父目录查询不要求成为该链的一步。服务端验证后用中文表达；没有自由文本字段，不要编造成功或提交命令正文。' }
  }
  async submit(root, workspaceId, args) {
    this.counters.submitAttempts++
    const reject = (code, msg) => { this.counters.rejected++; throw Object.assign(new Error(msg), { code }) }
    await this.ready
    const ref = typeof args?.batchRef === 'string' ? args.batchRef : ''
    const b = this.batches.get(ref)
    if (!b) reject('batch-expired', '批次不存在、已过期或已被消费')
    if (b.used || this.now() > b.expiresAt) { this.batches.delete(ref); reject('batch-expired', '批次已过期或已被消费') }
    if (b.root !== root || b.workspaceId !== workspaceId) reject('batch-forbidden', '批次不属于当前调用者')
    if (!this.allowed(root) || (Number(this.ai.states.get(root)?.enabledAt) || 0) !== b.enabledAt) reject('batch-ai-changed', 'AI 摘要开关已变化，请重新准备证据')
    if (b.members.some(m => { const r = this.service.get(m.traceId); return !r || r.revision !== m.revision })) reject('batch-stale', '批次准备后成员或回执发生变化，请重新准备')
    const frozen = new Set(b.members.map(m => m.traceId))
    const currentMembers = [...this.service.cache.values()].filter(r => (r.rootSessionId || r.sourceSessionId) === root && r.workspaceId === workspaceId && r.turn === b.turn)
    if (currentMembers.length !== frozen.size || currentMembers.some(r => !frozen.has(r.traceId))) reject('batch-stale', '批次准备后本轮成员发生变化，请重新准备')
    const inputs = Array.isArray(args?.summaries) ? args.summaries : []
    if (inputs.length !== b.groups.length) reject('batch-groups', '必须为冻结的每台主机提交一条摘要，不能漏组或重复')
    const byId = new Map(inputs.map(x => [x?.groupId, x])); if (byId.size !== b.groups.length) reject('batch-groups', '存在重复或未知主机组')
    const next = new Map(this.stored), stamp = this.now(), memory = []; let nextVersion = this.interpretationSeq || 0
    const factByRef = new Map(b.facts.map(f => [f.ref, f]))
    for (const g of b.groups) {
      const input = byId.get(g.groupId); if (!input || typeof input !== 'object') reject('batch-groups', '存在重复或未知主机组')
      if (Object.keys(input).some(k=>!['groupId','refs','task','risks'].includes(k))) reject('batch-free-text', '仅提交结构化语义结论，不接受自由文本或未知字段')
      if (!Object.hasOwn(TASK_TEXT,input.task)) reject('batch-task','必须从 allowedTasks 提交一个可证实的任务关系')
      const refs = input.refs === undefined ? g.operations.map(o => o.ref) : input.refs
      if (!Array.isArray(refs) || refs.length < 1 || refs.length > 1024 || new Set(refs).size !== refs.length) reject('batch-refs', '摘要引用必须是 1–1024 个无重复的冻结操作')
      if (refs.some(ref => !g.operations.some(o => o.ref === ref))) reject('batch-ref-host', '摘要引用了不属于该主机的操作')
      const allFacts=refs.length?g.operations.map(o=>factByRef.get(o.ref)).filter(Boolean):[]
      // Never sort by caller-provided refs: the frozen observation order is the only temporal evidence.
      const wanted=new Set(refs), facts = allFacts.filter(f=>wanted.has(f.ref))
      if (facts.length !== refs.length || allFacts.length!==g.operations.length) reject('batch-ref-missing', '摘要引用不存在或不属于冻结批次')
      const risks=input.risks===undefined?[]:input.risks
      if(!Array.isArray(risks)||new Set(risks).size!==risks.length||risks.some(r=>!Object.hasOwn(ROUND_RISKS,r))) reject('batch-round-risk','轮次风险结论必须是允许的词表且不重复')
      const sem=allFacts.map(x=>x.semantic), sel=facts.map(x=>x.semantic)
      const supported={
        recursive_permission_change:sem.some(x=>x.purpose==='change_permissions'&&x.recursive),
        recursive_permission_broadening:sem.some(x=>x.purpose==='change_permissions'&&x.recursive&&x.broad),
        permission_widening:sem.some(x=>x.purpose==='change_permissions'&&x.broad),
        group_or_other_access:sem.some(x=>x.purpose==='change_permissions'&&x.groupOtherAccess),
        group_other_access_mode:sem.some(x=>x.purpose==='change_permissions'&&x.groupOtherAccess&&!x.broad),
        owner_only_permissions:sem.some(x=>x.purpose==='change_permissions'&&x.ownerOnly),
        symbolic_owner_execute_added:sem.some(x=>x.purpose==='change_permissions'&&x.modeClass==='symbolic_owner_add_execute'),
        symbolic_group_write_removed:sem.some(x=>x.purpose==='change_permissions'&&x.modeClass==='symbolic_group_other_remove_write'),
        reference_mode_may_change_targets:sem.some(x=>x.purpose==='change_permissions'&&x.modeKind==='reference'),
        recursive_deletion:sem.some(x=>x.purpose==='remove_directory_tree'&&x.recursive),
        service_disruption:sem.some(x=>x.purpose==='restart_service'),
        state_modification:sem.some(x=>!x.readOnly)
      }
      if(risks.some(r=>!supported[r])) reject('batch-round-risk-unsupported','风险结论缺少本轮冻结事实支持')
      const tr=x=>Array.isArray(x.targetRefs)?x.targetRefs:[], has=(x,t)=>tr(x).includes(t), isCreate=x=>x.purpose==='create_directory'&&tr(x).length>0, isRemove=x=>x.purpose==='remove_empty_directory'&&tr(x).length>0, isCheck=x=>['inspect_metadata','list_directory_contents'].includes(x.purpose)&&tr(x).length>0
      // A cited check before creation (e.g. parent metadata) is context and does not invalidate the causal chain.
      // A create -> same-target check -> remove chain must exist in frozen order; unrelated targets never fill a gap.
      const chainFor=(t,cIndex)=>sel[cIndex]&&isCreate(sel[cIndex])&&has(sel[cIndex],t)&&sel.some((r,ri)=>ri>cIndex+1&&isRemove(r)&&has(r,t)&&sel.slice(cIndex+1,ri).some(q=>isCheck(q)&&has(q,t)))
      const createTargets=[...new Set(sel.flatMap((x,i)=>isCreate(x)?tr(x).map(t=>`${i}\u0000${t}`):[]))]
      const removeTargets=[...new Set(sel.flatMap((x,i)=>isRemove(x)?tr(x).map(t=>`${i}\u0000${t}`):[]))]
      const chain=createTargets.length>0&&removeTargets.length>0&&createTargets.every(k=>{const i=Number(k.split('\u0000')[0]),t=k.slice(k.indexOf('\u0000')+1);return chainFor(t,i)})&&removeTargets.every(k=>{const i=Number(k.split('\u0000')[0]),t=k.slice(k.indexOf('\u0000')+1);return sel.some((c,ci)=>ci+1<i&&isCreate(c)&&has(c,t)&&sel.slice(ci+1,i).some(q=>isCheck(q)&&has(q,t)))})
      const incomplete=g.operationsOmitted>0 || g.omittedRisk>0
      if(incomplete && input.task!=='mixed_operations') reject('batch-evidence-incomplete','证据仅保留部分已识别操作，只能作一般混合描述，不能给出整轮只读、无风险或具体任务结论')
      const validTask=input.task==='mixed_operations' || (input.task==='directory_lifecycle_check'&&chain) || (input.task==='remove_existing_directory'&&sel.some(r=>isRemove(r)&&tr(r).some(t=>!sem.some(c=>isCreate(c)&&has(c,t))))) || (input.task==='inspect_only'&&sem.every(x=>x.readOnly)) || (input.task==='permissions_change'&&sel.some(x=>x.purpose==='change_permissions')) || (input.task==='permission_relaxation'&&sel.some(x=>x.purpose==='change_permissions'&&x.broad)) || (input.task==='service_restart_check'&&sel.some(x=>x.purpose==='restart_service'))
      if(!validTask) reject('batch-task-evidence','任务关系结论与所选操作、目标或顺序不一致')
      const text = roundSemanticsText(allFacts,facts,input.task,risks,{recognized:g.operationsRecognized,omitted:g.operationsOmitted,omittedRisk:g.omittedRisk})
      if (text.length > 300) reject('batch-text', '受控摘要超出长度限制')
      next.set(this.key(root, b.turn, g.deviceId), { schemaVersion: 4, root, turn: b.turn, workspaceId, deviceId: g.deviceId, text, refs: facts.map(f => f.ref), task:input.task, risks:risks.slice(), source: 'current-session-agent', generatedAt: new Date(stamp).toISOString(), enabledAt:b.enabledAt, members: b.members.slice() })
    }
    const interps = args?.interpretations === undefined ? [] : args.interpretations
    if (!Array.isArray(interps) || interps.length > 1024) reject('batch-interpretations', '单步结论必须是不超过 1024 项的数组')
    const seenInterp = new Set()
    for (const item of interps) {
      if (!item || typeof item !== 'object' || Object.keys(item).some(k => !['operationId','purpose','scope','risks'].includes(k))) reject('batch-interpretation-shape', '单步结论仅提交 operationId、purpose、scope 与 risks 等受控字段')
      const f = factByRef.get(item.operationId); if (!f || seenInterp.has(f.ref)) reject('batch-interpretation-ref', '单步解释引用了未知、跨主机或重复的操作')
      const parent = this.service.get(f.traceId); if (!parent || parent.revision !== f.revision || (Number(this.ai.states.get(root)?.enabledAt) || 0) !== b.enabledAt) reject('batch-interpretation-stale', '单步解释对应的记录版本或AI代次已变化')
      if ((parent.rootSessionId || parent.sourceSessionId) !== root || parent.workspaceId !== workspaceId || parent.turn !== b.turn) reject('batch-interpretation-forbidden', '单步解释不属于当前根会话、工作区或轮次')
      const s=f.semantic
      if(!s.purpose||item.purpose!==s.purpose||!s.scopes.includes(item.scope)) reject('batch-interpretation-evidence','purpose 或 scope 与冻结命令语义不一致')
      const ir=item.risks===undefined?[]:item.risks
      if(!Array.isArray(ir)||new Set(ir).size!==ir.length||ir.some(r=>!s.risks.includes(r))) reject('batch-interpretation-risk','单步风险结论缺少该操作冻结事实支持')
      if(item.purpose==='change_permissions'&&s.recursive&&!ir.includes(s.broad?'recursive_permission_broadening':'recursive_permission_change')) reject('batch-interpretation-risk','递归权限修改结论必须指出模式作用于整棵子树；只有同组或其他用户可写时才可称放宽')
      if(item.purpose==='change_permissions'&&s.broad&&!ir.includes('other_users_may_modify')) reject('batch-interpretation-risk','放宽到其他用户写位时必须说明可能改写文件的风险')
      if(item.purpose==='restart_service'&&!ir.includes('possible_service_interruption')) reject('batch-interpretation-risk','重启服务结论必须指出可能短暂中断访问')
      seenInterp.add(f.ref); nextVersion++
      memory.push({ operationId: f.ref, traceId: f.traceId, revision: f.revision, root, workspaceId, turn: b.turn, deviceId: f.deviceId, action: f.action, purpose:item.purpose, scope:item.scope, risks:ir.slice(), enabledAt:b.enabledAt, version: nextVersion, text: purposeText(item.purpose,item.scope,ir,[f]) + ((b.recognizedOperations>b.facts.length||b.facts.length>1)?` 本轮共 ${b.recognizedOperations} 个可见操作，此单步结论仅分析其中1条。`:''), generatedAt: new Date(stamp).toISOString() })
    }
    // Consume before the first await so concurrent submissions cannot both pass validation.
    b.used = true; this.batches.delete(ref)
    if (this.service.metaTable) { try { await this.service.metaTable.put('turn_summaries', { value: { ...Object.fromEntries(this.legacyStored), ...Object.fromEntries(next) } }) } catch (e) { reject('summary-save-failed', `摘要保存失败：${e?.message || e}`) } }
    const sameGeneration=this.allowed(root)&&(Number(this.ai.states.get(root)?.enabledAt)||0)===b.enabledAt
    if(sameGeneration){ this.stored = next; this.persistencePending = false; this.persistenceSeq++; this.persistenceError = null; this.counters.written += b.groups.length; for (const item of memory) this.interpretations.set(item.operationId, item); this.interpretationSeq = nextVersion }
    return { written: sameGeneration?b.groups.length:0, turn: b.turn, persisted: true, visible:sameGeneration, staleGeneration:!sameGeneration, source: 'current-session-agent', interpretations: sameGeneration?memory.length:0 }
  }
  /** Closing AI cancels unsubmitted/racing work and ephemeral explanations. Reopening never resurrects them. */
  clearTaskMemory(root) {
    for(const [ref,b] of this.batches) if(b.root===root) this.batches.delete(ref)
    for(const [id,h] of this.interpretations) if(h.root===root) this.interpretations.delete(id)
    this.historyReminded.delete(root)
    this.interpretationSeq=(this.interpretationSeq||0)+1
  }

  definitionAnnotateSemantic() {
    const purposes=Object.keys(PURPOSES), tasks=Object.keys(TASK_TEXT), rr=Object.keys(ROUND_RISKS), ir=Object.keys(INTERP_RISKS)
    const schema={type:'object',additionalProperties:false,required:['batchRef','summaries'],properties:{batchRef:{type:'string'},summaries:{type:'array',minItems:1,maxItems:32,items:{type:'object',additionalProperties:false,required:['groupId','task'],properties:{groupId:{type:'string'},refs:{type:'array',uniqueItems:true,minItems:1,maxItems:1024,items:{type:'string'}},task:{type:'string',enum:tasks},risks:{type:'array',uniqueItems:true,items:{type:'string',enum:rr}}}}},interpretations:{type:'array',maxItems:1024,items:{type:'object',additionalProperties:false,required:['operationId','purpose','scope'],properties:{operationId:{type:'string'},purpose:{type:'string',enum:purposes},scope:{type:'string',enum:Object.keys(SCOPE_TEXT)},risks:{type:'array',uniqueItems:true,items:{type:'string',enum:ir}}}}}}}
    return {name:TURN_ANNOTATE_TOOL,description:'让当前会话模型实际做语义分析并一次批量提交。每个 summary 必须选 refs、最具体的 task（任务关系）和可选 risks；每个 interpretation 必须选 operationId 对应的 purpose（用途）、scope（作用范围）与足以说明风险的理由 risks。只能依据 ssh_trace_turn_evidence 返回的冻结信息；服务端逐项校验事实一致性、目标、顺序、版本和开关代次，再用中文表达。没有自由文本；缺依据时省略单步结论。禁止编造成功、跨主机关联或猜测未展示参数。',parameters:schema,output:{schema:{type:'object',additionalProperties:false,required:['text'],properties:{text:{type:'string'}}},render(_a,v){return [{type:'text',text:String(v.text||'')}]}},execute:async(args,exec)=>{try{const c=callerInfo(this.ctx,exec);return{text:JSON.stringify({ok:true,...(await this.submit(c.rootId,c.workspaceId,args))})}}catch(e){return{text:JSON.stringify({ok:false,written:0,persisted:false,error:e.message,code:e.code||'turn-annotate-error'})}}}}
  }  /** Optional detailed model explanation is ephemeral, server-worded, and valid only for the exact frozen operation revision. */
  operationAnnotation(record) {
    if (!record?.operationId) return null
    const hit = this.interpretations.get(record.operationId); if (!hit || !this.allowed(hit.root) || (Number(this.ai.states.get(hit.root)?.enabledAt)||0)!==hit.enabledAt) return null
    const parent = this.service.get(hit.traceId)
    if (!parent || parent.revision !== hit.revision || parent.operationId) return null
    const operationExists = Array.isArray(parent.operations) && parent.operations.length ? parent.operations.some(op => op.operationId === hit.operationId && op.deviceId === hit.deviceId) : hit.operationId === `${parent.traceId}:op:0`
    if (!operationExists) return null
    if ((parent.rootSessionId || parent.sourceSessionId) !== hit.root || parent.workspaceId !== hit.workspaceId || parent.turn !== hit.turn || record.deviceId !== hit.deviceId || record.revision !== hit.revision) return null
    const risk=hit.risks.some(r=>['recursive_permission_broadening','other_users_may_modify','removes_nested_contents'].includes(r))?'high':hit.risks.some(r=>!['writes_state_possible','no_health_check_evidence','fails_if_target_exists'].includes(r))?'medium':'low'
    return { version: hit.version, ai: { status: 'done', risk, purpose: hit.text, rationale: `模型判断：${PURPOSES[hit.purpose].label}；作用范围：${SCOPE_TEXT[hit.scope]}。理由仅适用于该操作，不代表兄弟操作。`, knownEffect: '没有独立成功回执，实际结果未确认。', provider: 'current-session-agent', model: null, simulated: false, recordRevision: hit.revision, generatedAt: hit.generatedAt, ephemeral: true } }
  }
  dropInterpretation(operationId) { return this.interpretations.delete(operationId) }
  /** Only expose a summary whose frozen members still exist with the same revisions, workspace and turn. */
  forGroup(root, turn, deviceId) {
    const s = this.stored.get(this.key(root, turn, deviceId)); if (!s) return null
    if (!this.allowed(root)) return null
    if((Number(this.ai.states.get(root)?.enabledAt)||0)!==s.enabledAt) return null
    const frozen = new Set(s.members.map(m => m.traceId))
    const current = [...this.service.cache.values()].filter(r => (r.rootSessionId || r.sourceSessionId) === root && r.workspaceId === s.workspaceId && r.turn === turn)
    if (current.length !== frozen.size || current.some(r => !frozen.has(r.traceId))) return null
    for (const m of s.members) { const r = this.service.get(m.traceId); if (!r || r.revision !== m.revision || r.workspaceId !== s.workspaceId || r.turn !== turn || (r.rootSessionId || r.sourceSessionId) !== root) return null }
    return s
  }
  definitionEvidence() {
    return { name: TURN_EVIDENCE_TOOL, description: '只读取得冻结语义事实：受控命令名、确认选项、对象匿名引用、条件与顺序，以及 batchRef。当前会话模型据此自行判断用途、任务关系、范围与风险，再用 ssh_trace_turn_annotate 一次提交结构化结论。不执行命令，不返回原始参数、写入正文、回显、凭据或其他会话；120秒有效，成员变化拒绝。', parameters: { type: 'object', additionalProperties: false, properties: {} }, output: { schema: { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { type: 'string' } } }, render(_a, v) { return [{ type: 'text', text: String(v.text || '') }] } }, execute: async (_args, exec) => { try { const c = callerInfo(this.ctx, exec); this.counters.evidenceCalls++; return { text: JSON.stringify({ ok: true, ...this.prepare(c.rootId, c.workspaceId) }) } } catch (e) { return { text: JSON.stringify({ error: e.message, code: e.code || 'turn-evidence-error' }) } } } }
  }
  definitionAnnotate() { return this.definitionAnnotateSemantic() }
  dispose() { this.disposed = true; if (this.flushTimer) clearTimeout(this.flushTimer); this.flushTimer = null; try { this.unhookCleanup?.() } catch {} this.batches.clear(); this.reminded.clear(); this.historyReminded.clear(); this.interpretations.clear() }
}
