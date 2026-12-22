import { analyzeCommand } from '../lib/command-model.js'
import { utf8Length, classifyCommand, extractSshRemoteCommands, isFocusAction, MAX_COMMAND_BYTES, projectObservedCommand, splitVisibleOperations } from '../lib/policy.js'

export const categories = {query:'查询',create:'新建',modify:'修改',delete:'删除',system:'系统',device:'设备',run:'运行',transfer:'传输候选',connect:'连接候选'}
// Only keys from these fixed vocabularies enter the history file.
export const rules = {
  pwd:['pwd','查看工作目录','查询当前所在目录，不列出目录内容。'],
  metadata:['ls','查看对象属性','查看目录本身的属性，不展开其中的文件。'],
  listing:['ls','列出目录内容','查看目录条目，结果取决于访问权限。'],
  hidden:['ls','列出含隐藏项的内容','列表可能包括以点开头的隐藏文件。'],
  hiddenTree:['ls','递归列出含隐藏项的内容','可能遍历并列出子目录中的隐藏配置和敏感名称。'],
  listingTree:['ls','递归列出目录内容','会遍历子目录条目，输出可能包含更多文件名。'],
  mkdir:['mkdir','新建目录','目标已存在时，普通创建操作通常会失败。'],
  parents:['mkdir','创建目录及其父目录','可按需创建多级目录，目标目录已存在时通常不会报错。'],
  rmdir:['rmdir','移除空目录','仅尝试移除空目录。目录非空时通常会失败，不递归删除其中的文件。'],
  remove:['rm','移除文件或链接','未识别到递归选项，仍可能移除多个指定文件。'],
  tree:['rm','递归删除','目标及其下级内容都可能被删除。请核对是否有可恢复的备份。',true],
  chmod:['chmod','修改权限','没有原始权限作对照，无法判断访问范围是否扩大。'],
  subtree:['chmod','递归修改权限','权限设置可能影响整个子树，不能仅凭递归判断权限被放宽。'],
  writable:['chmod','授予同组或其他用户写权限','指定模式包含同组或其他用户的写入位，文件可能被改写。',true],
  writableTree:['chmod','递归设置可写权限','可能影响目标及其全部后代。同组或其他用户获得写入位后，可能改写原本受限的文件。',true],
  ownerTree:['chmod','递归设置所有者权限','影响目标及其全部后代。指定模式不给同组和其他用户分配普通权限位。'],
  ownerExec:['chmod','为所有者增加执行位','符号模式只给所有者增加执行位；同组和其他用户不因此获得该位。'],
  ownerExecTree:['chmod','递归为所有者增加执行位','递归应用到整棵子树；只给所有者增加执行位，同组和其他用户不因此获得该位。'],
  groupUnwrite:['chmod','移除同组和其他用户写位','符号模式从同组和其他用户移除写位；不推断读、执行或最终完整权限。'],
  groupUnwriteTree:['chmod','递归移除同组和其他用户写位','递归应用到整棵子树；不推断读、执行或最终完整权限。'],
  symbolicMode:['chmod','符号模式修改权限','符号模式按原有权限增量或重设；没有原始权限对照，无法判断访问范围是否扩大。'],
  symbolicTree:['chmod','递归应用符号模式','符号模式递归应用到整棵子树；无法仅凭递归判断权限放宽或收紧。'],
  referenceMode:['chmod','参照其他对象设置权限','参考对象只读，不作为修改目标；具体模式未知，无法判断访问范围变化。'],
  referenceTree:['chmod','递归参照其他对象设置权限','影响整棵子树；参考对象只读，具体模式未知，无法判断权限变化方向。'],
  restart:['systemctl','重启服务','服务可能短暂中断。这里没有确认服务恢复健康的独立证据。',true],
  serviceStart:['systemctl','启动服务','服务状态可能改变；这里没有确认服务启动成功的独立证据。'],
  serviceStop:['systemctl','停止服务','服务可能中断；这里没有确认停止范围或恢复能力的独立证据。',true],
  serviceReload:['systemctl','重新加载服务','服务配置可能生效；重新加载也可能造成短暂中断。',true],
  serviceBoot:['systemctl','调整开机自启设置','调整服务开机自启设置；旧记录未区分是否同时尝试启动或停止，当前运行状态是否改变未经确认。'],
  serviceEnableBoot:['systemctl','仅启用开机自启','只修改开机自启设置，未包含 --now 立即启动操作；不直接启动当前服务，也没有确认当前运行状态改变。'],
  serviceDisableBoot:['systemctl','仅取消开机自启','只修改开机自启设置，未包含 --now 立即停止操作；不直接停止当前服务，也没有确认当前运行状态改变。'],
  serviceEnableNow:['systemctl','启用开机自启并尝试立即启动','修改开机自启设置，并尝试立即启动服务；这里没有确认启动成功或当前运行状态已改变的独立证据。',true],
  serviceDisableNow:['systemctl','取消开机自启并尝试立即停止','修改开机自启设置，并尝试立即停止服务；这里没有确认停止成功或当前运行状态已改变的独立证据。',true],
  daemonReload:['systemctl','重载服务管理器配置','不直接重启服务；后续启动或重启才会应用新的单元配置。'],
  serviceStatus:['systemctl','查看服务状态','只读查询；结果仅反映查询时的服务状态。'],
  touch:['touch','创建或更新时间戳','目标不存在时可能新建空文件；已存在时更新修改时间。'],
  copy:['cp','复制文件或目录','目标可能被覆盖；未识别到递归选项。'],
  copyTree:['cp','递归复制目录','目标目录及其内容可能被创建或覆盖。',true],
  move:['mv','移动或重命名','来源路径可能消失，目标路径可能被覆盖。'],
  truncate:['truncate','调整文件大小','设置目标文件长度，可能缩短或扩展；原有内容可能被截断，实际结果未确认。'],
  chown:['chown','修改所有者或所属组','可能改变访问权限；影响取决于原所有者与新所有者。'],
  chownTree:['chown','递归修改所有者或所属组','可能影响整棵子树的属主与访问权限。',true],
  transfer:['','文件传输候选','无法单独确认传输方向、完成情况或远端文件变化。'],
  connect:['','建立连接候选','看不到交互式连接内部执行的命令。'],
  sshVersion:['ssh -V','查看 SSH 客户端版本','本地 OpenSSH 客户端查询；不建立连接，不执行远端命令。'],
  sshQuery:['ssh -Q','查询 SSH 客户端支持的算法','本地 OpenSSH 客户端查询；不建立连接，不执行远端命令。'],
  sshConfig:['ssh -G','检查 SSH 客户端生效配置','本地 OpenSSH 客户端查询；只输出配置，不建立连接，不执行远端命令。'],
  other:['','可见操作（未细分）','已记录该远端步骤；命令语义未进入专门规则，影响以核对脱敏命令与回执为准。'],
}

const serviceRules = {
  restart:'restart', 'try-restart':'restart', 'reload-or-restart':'restart',
  start:'serviceStart', stop:'serviceStop', reload:'serviceReload',
  'daemon-reload':'daemonReload',
  status:'serviceStatus', 'is-active':'serviceStatus', 'is-enabled':'serviceStatus',
}

function ruleFor(text) {
  const m=analyzeCommand(text)
  if (!m.supported || m.contextUnknown) return 'other'
  switch(m.cmd) {
    case 'pwd': return 'pwd'
    case 'ls': return m.purpose==='inspect_metadata'?'metadata':m.hidden?(m.recursive?'hiddenTree':'hidden'):(m.recursive?'listingTree':'listing')
    case 'mkdir': return m.parents?'parents':'mkdir'
    case 'rmdir': return 'rmdir'
    case 'rm': return m.recursive?'tree':'remove'
    case 'chmod':
      if (m.modeKind==='reference') return m.recursive?'referenceTree':'referenceMode'
      if (m.modeKind==='symbolic') {
        if (m.modeClass==='symbolic_owner_add_execute') return m.recursive?'ownerExecTree':'ownerExec'
        if (m.modeClass==='symbolic_group_other_remove_write') return m.recursive?'groupUnwriteTree':'groupUnwrite'
        return m.recursive?'symbolicTree':'symbolicMode'
      }
      if (m.permissions?.group.write || m.permissions?.other.write) return m.recursive?'writableTree':'writable'
      return m.recursive ? (m.ownerOnly?'ownerTree':'subtree') : 'chmod'
    case 'systemctl':
      if (m.serviceAction === 'enable') return m.serviceNow ? 'serviceEnableNow' : 'serviceEnableBoot'
      if (m.serviceAction === 'disable') return m.serviceNow ? 'serviceDisableNow' : 'serviceDisableBoot'
      return serviceRules[m.serviceAction] || 'other'
    case 'touch': return 'touch'
    case 'cp': return m.recursive?'copyTree':'copy'
    case 'mv': return 'move'
    case 'truncate': return 'truncate'
    case 'chown': return m.recursive?'chownTree':'chown'
    default: return 'other'
  }
}

export function isCandidate(command) {
  return typeof command === 'string' && /^\s*(?:ssh|scp|sftp)(?:\.exe)?\s/i.test(command)
}

// Codex has shipped several shell tool names; never rely on the display label alone.
export const SHELL_TOOL_MATCHER = '^(?:Bash|PowerShell|shell|shell_command|exec_command|local_shell)$'
const SHELL_TOOLS = new Set(['bash','powershell','shell','shell_command','exec_command','local_shell'])
function quoteWord(word) {
  return /^[\p{L}\p{N}_@%+=:,./-]+$/u.test(word) ? word : "'" + word.replaceAll("'", "'\\''") + "'"
}
export function shellCommandText(input) {
  if (!input || typeof input !== 'object') return undefined
  const raw = input.command ?? input.cmd ?? input.script ?? (typeof input.input === 'string' ? input.input : undefined)
  if (typeof raw === 'string') return raw
  if (!Array.isArray(raw) || !raw.length || !raw.every(x => typeof x === 'string')) return undefined
  const base = raw[0].split(/[\\/]/).at(-1).toLowerCase()
  const flag = (raw[1] || '').toLowerCase()
  if (raw.length >= 3 && /^(?:bash|sh|zsh|dash|ksh|fish|powershell|pwsh)(?:\.exe)?$/.test(base) &&
      (flag === '-command' || /^-[a-z]*c$/.test(flag))) return raw[2]
  return raw.map(quoteWord).join(' ')
}

export function observe(host, event) {
  const result = event?.tool_response
  const exitCode = result && typeof result === 'object'
    ? [result.exit_code, result.exitCode, result.metadata?.exit_code, result.metadata?.exitCode].find(Number.isSafeInteger)
    : undefined
  const failed = event?.hook_event_name === 'PostToolUseFailure' ||
    (host === 'codex' && !!result && typeof result === 'object' &&
      (result.is_error === true || result.isError === true || (exitCode !== undefined && exitCode !== 0)))
  if (host!=='codex' && host!=='claude') return
  if (event?.hook_event_name!=='PostToolUse' && !(host==='claude' && failed)) return
  const toolName = typeof event.tool_name === 'string' ? event.tool_name.toLowerCase() : ''
  if (host === 'claude' ? (toolName !== 'bash' && toolName !== 'powershell') : !SHELL_TOOLS.has(toolName)) return
  const command = shellCommandText(event.tool_input)
  if (!isCandidate(command)) return
  if (command.length>MAX_COMMAND_BYTES || utf8Length(command)>MAX_COMMAND_BYTES) return {message:'命令过长，未分析。'}
  if (command.includes('<<') || projectObservedCommand(command).bodyOmitted) return {message:'检测到可能的写入或内联正文，已省略内容，未逐步分析。'}
  const rows=[]
  for (const part of extractSshRemoteCommands(command)) {
    function add(action,rule,conditional=false) {
      rows.push({seq:rows.length+1, action, rule, conditional, destination:part.local ? '' : (part.destination || ''), port:part.local ? '' : (part.port || '')})
    }
    if (part.local) add('query', part.localMode === 'version' ? 'sshVersion' : part.localMode === 'query' ? 'sshQuery' : 'sshConfig')
    else if (part.transfer) add(part.transferIntent === false ? 'connect' : 'transfer', part.transferIntent === false ? 'connect' : 'transfer')
    else if (!part.remote) add('connect','connect')
    else for (const step of splitVisibleOperations(part.remote)) {
      if (projectObservedCommand(step.text).bodyOmitted) return {message:'已省略写入正文，未逐步分析。'}
      const category=classifyCommand(step.text).primary
      add(Object.hasOwn(categories,category)?category:'run',ruleFor(step.text),step.conditional)
    }
  }
  if (!rows.length) return
  const preview=rows.slice(0,8).map(r=>categories[r.action]).join(' → ')
  const tail=rows.length>8?'，另有 '+(rows.length-8)+' 步未展开':''
  const flagged = rows.filter(r=>isFocusAction(r.action,failed))
  const focus = flagged.length ? ' · 重点 ' + flagged.length + '（' + rules[flagged.at(-1).rule][1] + '）' : ''
  const message=(failed?'工具报告失败 · ':'')+'可见 '+rows.length+' 步：'+preview+tail+focus+'。未核实远端结果。'
  return {message,rows,failed}
}

export const LIMIT = 256
export const isFocusRow = row => isFocusAction(row.action, row.failed === true)
export function selectRows(rows) {
  if (rows.length <= LIMIT) return rows
  const risk = rows.filter(r => r.action !== 'query')
  const chosen = risk.length > LIMIT ? [...risk.slice(0,LIMIT-1), risk.at(-1)]
    : [...risk, ...rows.filter(r => r.action === 'query').slice(0,LIMIT-risk.length)]
  return chosen.sort((a,b) => a.seq-b.seq)
}
