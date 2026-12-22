// Optional Codex entry. No file reads before a whole-message command match.
import { categories, isFocusRow, rules, selectRows } from './facts.mjs'
import { displayAgent, readCodexHistory } from './history.mjs'

const size = 8
const isFocus = isFocusRow
const queries = /^ssh[ -]trace(?: +(最近|全部|重点|查询|新建|修改|删除|失败|系统|设备|运行|传输|连接|帮助))?(?: +([1-9][0-9]{0,2}))?$/i
const detailQuery = /^ssh[ -]trace +详情 +([a-f0-9]{8})\.([1-9][0-9]{0,6})$/i
const actionByKind = { 查询:'query', 新建:'create', 修改:'modify', 删除:'delete', 系统:'system', 设备:'device', 运行:'run', 传输:'transfer', 连接:'connect' }
const help = '输入 SSH Trace 最近、SSH Trace 删除 或 SSH Trace 重点 2。可发送 SSH Trace 详情 加步骤编号。可选全部、重点、查询、新建、修改、删除、失败、系统、设备、运行、传输、连接，每页 8 步。'
function response(event, message, facts = '') {
  return {
    systemMessage:'SSH Trace · ' + message,
    hookSpecificOutput:{
      hookEventName:event,
      additionalContext:'SSH Trace 本地观察。仅依据下面的受控事实，用用户语言简短解释。无需调用工具或读取文件。' +
        '未核实远端结果，调用失败不等于每步失败，条件步骤可能没有执行。不可猜测对象、地址或执行结果。\n' +
        message + (facts ? '\n' + facts : ''),
    },
  }
}
function line(row) {
  const [,title,note] = rules[row.rule]
  const agent = displayAgent(row.agent)
  return [row.seq + '. ' + categories[row.action],agent ? '来源 子代理 ' + agent : '',title,row.conditional ? '条件执行' : '',
    row.failed ? '所在调用失败' : '',note].filter(Boolean).join(' · ')
}

export function query(event, env) {
  if (event.hook_event_name !== 'UserPromptSubmit' || typeof event.prompt !== 'string' || event.prompt.length > 60) return
  const match = queries.exec(event.prompt.trim())
  const detail = detailQuery.exec(event.prompt.trim())
  if (!match && !detail) return
  const [,kind = '全部',number = '1'] = match || []
  const reply = (message,facts) => response('UserPromptSubmit', message, facts)
  if (kind === '帮助') return reply(help)
  if (env.SSH_TRACE_HISTORY === '0') return reply('历史记录已关闭，本次没有读取历史。')
  let data
  try { data = readCodexHistory(event.session_id, env) }
  catch { return reply('当前会话报告无法安全读取。请检查插件数据目录，不要自动查找其他会话。') }
  if (!data) return reply('缺少当前会话标识或插件数据目录，无法读取。')
  if (!data.calls.length) return reply('本会话还没有已保存的操作。请确认 PostToolUse 已获准运行。')
  if (detail) {
    const token = detail[1].toLowerCase()
    const calls = data.calls.filter(c => c.short === token)
    const row = calls.length===1 && calls[0].rows.find(r => r.seq === Number(detail[2]))
    if (!row) return reply('未找到唯一对应的步骤，请重新查询。')
    return reply('单步 · ' + token + '.' + row.seq,
      '仅说明本步骤的用途、可能影响、执行条件和一项只读核查建议。不要推断其他步骤或还原命令。\n' +
      line({...row,failed:calls[0].failed,agent:calls[0].agent}))
  }
  const scope = kind === '最近' ? data.calls.slice(0,1) : data.calls
  const rows = scope.flatMap((call) => call.rows.map(row => ({
    ...row, failed:call.failed, agent:call.agent, ref:call.short + '.' + row.seq,
  })))
  const hit = rows.filter(r => kind === '最近' || kind === '全部' || (kind === '重点' ? isFocus(r) :
    kind === '失败' ? r.failed : actionByKind[kind] ? r.action === actionByKind[kind] : false))
  const loss = scope.reduce((n,c) => n + c.total - c.rows.length, 0)
  const suffix = (loss ? ' · 超限遗漏 ' + loss + ' 步' : '') +
    (kind !== '最近' && data.expired ? ' · 已移出 ' + data.expired + ' 次较早调用' : '')
  const summary = kind + ' · 命中 ' + hit.length + ' / 保留 ' + rows.length + ' 步' + suffix
  if (!hit.length) return reply(summary + '。当前筛选为空。')
  const page = Number(number), pages = Math.ceil(hit.length / size)
  if (page > pages) return reply(summary + '。页码超出范围，共 ' + pages + ' 页。')
  const slice = hit.slice((page - 1) * size, page * size)
  return reply(summary + ' · 第 ' + page + ' / ' + pages + ' 页',
    '仅展示此页的命中步骤，按调用从新到旧、调用内按原序。用简短原生表格列出编号、动作和需核对事项。原样保留编号。表后仅提示可输入“SSH Trace 详情 编号”。\n' +
    slice.map(r => '编号 ' + r.ref + ' / ' + line(r)).join('\n') +
    (page < pages ? '\n下一页可输入 SSH Trace ' + kind + ' ' + (page + 1) : ''))
}

export function autoContext(observed) {
  if (!observed.rows?.length) return
  const retained = selectRows(observed.rows)
  const focus = row => isFocusRow({ ...row, failed: observed.failed })
  const priority = retained.filter(focus)
  const sample = [...priority, ...retained.filter(r => !focus(r))].slice(0,size)
  if (priority.length > size) sample[size-1] = priority.at(-1)
  sample.sort((a,b) => a.seq - b.seq)
  return response('PostToolUse', '本次可见 ' + observed.rows.length + ' 步，选取 ' + sample.length + ' 步，优先重点。',
    '在与用户任务有关时，简述可能的影响和一项只读核查建议。\n' +
    sample.map(r => line({...r,failed:observed.failed,agent:observed.agent})).join('\n')).hookSpecificOutput
}
