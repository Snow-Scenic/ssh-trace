import { candidates, findingLines, relationLine, requestFor, verify } from '../scripts/advice.mjs'
import { atom, read, update } from 'claude-code'
import { categories, isCandidate, isFocusRow, observe, rules, selectRows } from '../scripts/facts.mjs'
import { projectObservedCommand } from '../lib/policy.js'
import {
  HISTORY_DAY_MS, HISTORY_DEFAULT_DAYS, HISTORY_MAX_DAYS, HISTORY_PAGE_CALLS, HISTORY_PREFIX,
  compactCallLine, compactCopyHeader, compactStepLine, expiredHistoryKeys, historyKey,
  historyMatchesFilter, historyNonce, historyTime, packHistoryRecord, parseHistoryKey,
  rangeHistoryMetas, summarizeHistory, unpackHistoryRecord,
} from '../scripts/claude-history.mjs'

// One mod instance per session. Keep only finite vocabulary keys and counters.
// Claude resets this marker on clear/resume/branch even when managed policy skips classic events.
const active = atom({ plugin:'ssh-trace', key:'active' }, false)
const tabs = { all:'全部', focus:'重点', failed:'失败', query:'查询', create:'新建', modify:'修改', delete:'删除', system:'系统' }
let recent = null
let calls = [], serial = 0, skipped = 0, epoch = 0
let filter = 'all', page = 0, expanded = '', search = '', copyNotice = ''
let historyDays = HISTORY_DEFAULT_DAYS, historyConfirm = false, historyNotice = '', historySeq = 0
const liveRecords = new Map(), liveRows = new Map()

let enabled = false, confirm = false, pending = false, since = 0, notice = '', reviewVersion = 0, relations = []
const reviewFindings = new Map()

function resetReview() {
  enabled = confirm = pending = false
  reviewVersion++
  since = serial
  notice = ''
  relations = []
  for (const call of calls) for (const row of call) delete row.finding
  reviewFindings.clear()
}

function clear() {
  resetReview()
  epoch++
  recent = null
  calls = []
  serial = skipped = page = 0
  filter = 'all'
  expanded = ''
  search = ''
  copyNotice = ''
  historyDays = HISTORY_DEFAULT_DAYS
  historyConfirm = false
  historyNotice = ''
  liveRecords.clear()
  liveRows.clear()
}

async function trimStoredHistory($) {
  const now = Math.trunc(await $.clock.now())
  const keys = await $.store.keys()
  for (const key of expiredHistoryKeys(keys, now)) await $.store.delete(key)
}

async function putHistoryRecord($, key, value) {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await $.store.set(key, value)
      return
    } catch (error) {
      let keys
      try { keys = await $.store.keys() } catch { throw error }
      const oldest = rangeHistoryMetas(keys, Math.trunc(await $.clock.now()), HISTORY_MAX_DAYS)
        .filter(meta => meta.key !== key).reverse()
      if (!oldest.length) throw error
      const drop = Math.max(1, Math.ceil(oldest.length / 5))
      for (const meta of oldest.slice(0, drop)) await $.store.delete(meta.key)
    }
  }
  throw new Error('History store rejected record')
}

function append(facts, reviewable, rawCommand, meta) {
  recent = {rows:[],total:facts.rows?.length || 0,failed:!!facts.failed,open:false,hidden:false,selected:0,focus:false}
  if (!facts.rows) { skipped++; return }
  const id = ++serial
  const command = typeof rawCommand === 'string' ? projectObservedCommand(rawCommand).text.trim() : ''
  const key = meta?.key || null
  const rows = selectRows(facts.rows).map(({ seq, action, rule, conditional }) =>
    ({ id, seq, action, rule, conditional, failed:facts.failed, reviewable, command, hkey:key }))
  recent.rows = rows
  calls.unshift(rows)
  if (key) liveRows.set(key, rows)
  let count = calls.reduce((n, c) => n + c.length, 0)
  while (calls.length > 100 || count > 1200) {
    const dropped = calls.pop()
    const n = dropped.length
    count -= n
    if (dropped[0]?.hkey) {
      liveRows.delete(dropped[0].hkey)
      liveRecords.delete(dropped[0].hkey)
    }
  }
}

const focus = isFocusRow
function matches(r, tab) {
  if (tab === 'all') return true
  if (tab === 'focus') return focus(r)
  if (tab === 'failed') return r.failed
  return r.action === tab
}
function matchesSearch(r, q) {
  if (!q) return true
  const [cmd, title, detail] = rules[r.rule] || []
  return [categories[r.action], cmd, title, detail, r.conditional ? '条件执行' : '',
    r.failed ? '调用失败' : '', r.finding?.label || ''].join(' ').toLowerCase().includes(q.toLowerCase())
}
async function reviewAuthorized($, version, generation) {
  return enabled && version === reviewVersion && generation === epoch &&
    await read($, active) && enabled && version === reviewVersion && generation === epoch
}
function rememberFinding(row, finding) {
  row.finding = finding
  if (!row.hkey) return
  let saved = reviewFindings.get(row.hkey)
  if (!saved) reviewFindings.set(row.hkey, saved = new Map())
  saved.set(row.seq, finding)
  const live = liveRows.get(row.hkey)?.find(item => item.seq === row.seq)
  if (live) live.finding = finding
}
function applyReview($, selected) {
  for (const [row, finding] of selected) rememberFinding(row, finding)
  for (const relation of selected.relations || []) {
    if (!relations.some(item => item.label === relation.label)) relations.push(relation)
  }
}
async function recentReviewRows($) {
  const now = Math.trunc(await $.clock.now())
  const keys = await $.store.keys()
  const rows = []
  for (const meta of rangeHistoryMetas(keys, now, HISTORY_DEFAULT_DAYS)) {
    let record = liveRecords.get(meta.key)
    if (!record) {
      try { record = unpackHistoryRecord(meta, await $.store.get(meta.key)) } catch { record = null }
    }
    if (!record?.rows) continue
    for (const row of record.rows) rows.push({
      seq: row.seq, action: row.action, rule: row.rule, conditional: row.conditional,
      failed: record.failed, hkey: meta.key,
    })
  }
  return rows
}
function reviewFailure(answer, refused) {
  if (refused || !answer || (typeof answer === 'object' && 'deny' in answer && !('isAnswered' in answer))) return '请求被宿主拒绝'
  if (answer.isAnswered !== true) return answer.reason === 'api-error' ? '模型接口返回错误' : answer.reason === 'aborted' ? '超时或中止' : '模型未返回文字'
  return ''
}
async function requestReviewBatch($, batch, version, generation) {
  if (!await reviewAuthorized($, version, generation)) return { stale: true }
  let model
  try { model = String(await $.session.model() || '').trim() } catch { return { failure: '当前会话模型不可用' } }
  if (!model) return { failure: '当前会话模型不可用' }
  if (!await reviewAuthorized($, version, generation)) return { stale: true }
  const request = requestFor(batch)
  let refused = false, answer = null
  try {
    answer = await $.model.complete({
      model, system: request.system, prompt: request.prompt,
      maxTokens: request.maxTokens, timeoutMs: request.timeoutMs,
    })
  } catch { refused = true }
  if (!await reviewAuthorized($, version, generation)) return { stale: true }
  const failure = reviewFailure(answer, refused)
  const selected = failure ? null : verify(batch, answer)
  if (!failure && !selected) return { failure: '回复格式不符' }
  if (!await reviewAuthorized($, version, generation)) return { stale: true }
  if (!selected) return { failure }
  applyReview($, selected)
  return { selected, model }
}
async function reviewBatches($, rows, version, generation) {
  let requests = 0, submitted = 0, chosen = 0, failure = '', offset = 0
  for (;;) {
    const batch = candidates(rows, offset)
    if (!batch.length) break
    offset += batch.length
    const result = await requestReviewBatch($, batch, version, generation)
    if (result.stale) return { stale:true, requests, submitted, chosen, failure }
    if (result.failure) return { requests, submitted, chosen, failure:result.failure }
    requests++
    submitted += batch.length
    chosen += result.selected.size + (result.selected.relations?.length || 0)
  }
  return { requests, submitted, chosen, failure }
}
async function reviewRecent($, version, generation) {
  try {
    const rows = await recentReviewRows($)
    if (!await reviewAuthorized($, version, generation)) return
    const { requests, submitted, chosen, failure, stale } = await reviewBatches($, rows, version, generation)
    if (stale) return
    if (failure) notice = requests
      ? '本次 AI 复核部分不可用（' + failure + '）：最近 ' + HISTORY_DEFAULT_DAYS + ' 天已送审 ' + submitted + ' 步，其余保留本地规则。'
      : '本次 AI 复核不可用（' + failure + '），保留本地规则。'
    else if (requests) notice = '已复核最近 ' + HISTORY_DEFAULT_DAYS + ' 天 · 送审 ' + submitted + ' 步（' + requests + ' 批）· 选出 ' + chosen + ' 条语义结论'
    else if (rows.length) notice = '最近 ' + HISTORY_DEFAULT_DAYS + ' 天暂无需模型复核的保留步骤，继续使用本地规则。'
  } catch {
    if (version === reviewVersion && generation === epoch) notice = '本次 AI 复核不可用，保留本地规则。'
  } finally {
    if (version === reviewVersion) {
      pending = false
      $.ui.invalidate('ui.render')
    }
  }
}
export function register(on) {
  on('session.start', async ($, e, next) => {
    clear()
    try { await trimStoredHistory($) } catch { /* History cleanup must not block the session. */ }
    await $.command.register({ name:'ssh-trace', description:'查看本地最近 SSH 记录、重点与调用状态' })
    return next(e)
  })
  on('classic.SessionStart', async ($, e, next) => {
    if (['clear','resume','fork'].includes(e.source)) {
      clear()
      $.ui.invalidate('ui.render')
    }
    return next(e)
  })
  on('turn.complete',async ($, e, next) => {
    const result = await next(e)
    if (!enabled || e.agentId || serial <= since) return result
    if (pending) { since = serial; return result }
    const rows = calls.flat().filter(r => r.id > since && r.reviewable)
    since = serial
    if (e.reason !== 'answer' || e.isAborted) return result
    if (!rows.length) return result
    const version = reviewVersion, generation = epoch
    pending = true
    $.ui.invalidate('ui.render')
    try {
      const outcome = await reviewBatches($, rows, version, generation)
      if (outcome.stale) return result
      if (outcome.failure) {
        notice = outcome.requests
          ? '本次 AI 复核部分不可用（' + outcome.failure + '）：新增 ' + rows.length + ' 步中已送审 ' + outcome.submitted + ' 步，其余保留本地规则。'
          : '本次 AI 复核不可用（' + outcome.failure + '），保留本地规则。'
      } else {
        notice = '本次送审 ' + outcome.submitted + ' / 新增 ' + rows.length + ' 步（' + outcome.requests + ' 批）· 选出 ' + outcome.chosen + ' 条语义结论'
      }
    } catch {
      if (version === reviewVersion) notice = '本次 AI 复核不可用，保留本地规则。'
    } finally {
      if (version === reviewVersion) {
        pending = false
        $.ui.invalidate('ui.render')
      }
    }
    return result
  })
  on('command.run', { command:'ssh-trace' }, async ($) => {
    try { await trimStoredHistory($) } catch { /* Keep the Pane usable if the store is unavailable. */ }
    await $.ui.open({ id:'ssh-trace', title:'SSH Trace', focus:true, closeOnEscape:true })
    return {}
  })
  on('tool.call', { tool:['Bash','PowerShell'] }, async ($, e, next) => {
    if (typeof e.command !== 'string' || !isCandidate(e.command)) return next(e)
    try {
      if (!await read($, active)) {
        clear()
        await update($, active, () => true)
      }
    } catch { return next(e) }
    const generation = epoch, consent = enabled ? reviewVersion : null
    const result = await next(e)
    if (!result.deny && generation === epoch) {
      try {
        const facts = observe('claude', {
          hook_event_name:result.isError ? 'PostToolUseFailure' : 'PostToolUse',
          tool_name:e.tool, tool_input:{ command:e.command },
        })
        if (facts && await read($, active) && generation === epoch) {
          if (facts.rows?.length) {
            try {
              const selected = selectRows(facts.rows)
              const command = projectObservedCommand(e.command).text.trim()
              const omittedCount = Math.max(0, facts.rows.length - selected.length)
              const at = Math.trunc(await $.clock.now())
              const key = historyKey(at, selected, !!facts.failed, historyNonce(e.tool_use_id || '', ++historySeq))
              const record = { key, at, failed:!!facts.failed, command, omitted:omittedCount, rows:selected }
              liveRecords.set(key, record)
              try {
                await trimStoredHistory($)
                await putHistoryRecord($, key, packHistoryRecord(record))
                historyNotice = ''
              } catch {
                historyNotice = '本地历史写入失败：本次仅在当前会话保留，重载后可能看不到。'
              }
              append(facts, enabled && consent === reviewVersion, e.command, { key })
            } catch {
              append(facts, enabled && consent === reviewVersion, e.command, null)
              historyNotice = '本地历史写入失败：本次仅在当前会话保留，重载后可能看不到。'
            }
          } else append(facts, enabled && consent === reviewVersion, e.command, null)
          $.ui.invalidate('ui.render')
        }
      } catch { /* A diagnostic must never affect the returned tool result. */ }
    }
    return result
  })
  // Desktop owns typography, placement and theme. Never replace another mod's content.
  on('ui.render', { component:'AbovePrompt' }, async ($, e, next) => {
    if (e.surface !== 'desktop' || !recent || recent.hidden || !await read($, active)) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const state = recent
    const narrow = (e.viewport?.columns ?? 40) < 58
    const rows = state.rows
    const flagged = rows.filter(focus)
    const total = state.total
    const tint = v => ({ accent:'suggestion', danger:'error', warning:'warning', success:'success',
      'text-primary':'text', 'text-secondary':'subtle', 'text-muted':'subtle',
      'surface-1':'userMessageBackground', 'surface-2':'userMessageBackgroundHover', 'surface-3':'promptBorderShimmer' }[v] || v)
    const box = (props = {}) => {
      const p = { ...props }
      if (p.borderColor) p.borderColor = tint(p.borderColor)
      if (p.backgroundColor) p.backgroundColor = tint(p.backgroundColor)
      return Box(p)
    }
    const text = (s, props = {}) => {
      const p = { ...props }
      if (p.color) {
        if (p.color === 'text-muted') p.dimColor = true
        p.color = tint(p.color)
      }
      const t = typeof s === 'string' ? s.trim() : ''
      const nowrap = t !== '' && t.length <= 24 && !/\s/.test(t)
      return Text({ ...p, children: nowrap ? [s, Text({ children:[''] })] : [s] })
    }
    const tone = r => r.action === 'delete' ? 'danger' : 'warning'
    const actionButton = (key, content, action, extra = {}) => Button({
      key, plain:true, ...extra,
      onPress:async () => {
        if (recent !== state || !await read($,active)) return
        await action()
        $.ui.invalidate('ui.render')
      },
      ...(Array.isArray(content) ? { children:content } : { label:content }),
    })
    const controls = [
      actionButton('ssh-latest', [
        text((state.open ? '▾ ' : '▸ ') + 'SSH Trace · ' +
          (total ? total + ' 步' : '未解析') + (narrow && !state.open && flagged.length ? ' · 重点 '+flagged.length : '') + (state.failed ? ' · 调用失败' : ''), {
          bold:true, color:state.failed ? 'danger' : flagged.length ? 'warning' : 'accent',
        }),
      ], () => { state.open = !state.open; state.focus = false; state.selected = 0 }),
    ]
    if (flagged.length && (!narrow || state.open)) controls.push(actionButton('ssh-focus', [
      text('重点 ' + flagged.length, { color:flagged.some(r => tone(r) === 'danger') ? 'danger' : 'warning', bold:true }),
    ], () => {
      state.focus = !state.focus
      state.open = true
      state.selected = 0
    }))
    if (!narrow || state.open) controls.push(actionButton('ssh-history', [
      text('全部记录', { color:'accent' }),
    ], async () => {
      filter = 'all'; page = 0; expanded = ''; search = ''; copyNotice = ''
      await $.ui.open({id:'ssh-trace',title:'SSH Trace',focus:true,closeOnEscape:true})
    }))
    controls.push(actionButton('ssh-hide', [text('隐藏', { color:'text-muted' })], () => { state.hidden = true }))
    const line = (children, props = {}) => box({ flexDirection:'row', columnGap:'sm', alignItems:'center', ...props, children })
    const children = narrow && controls.length > 2
      ? [line(controls.slice(0,2)),line(controls.slice(2))] : [line(controls)]
    if (state.open) {
      const visible = state.focus ? flagged : rows
      if (!total) children.push(text('内容已省略或过长，未生成操作记录。', { color:'warning' }))
      for (const r of visible.slice(0,4)) {
        const selected = state.selected === r.seq
        const [cmd,title,note] = rules[r.rule]
        const label = [cmd, title].filter(Boolean).join(' · ')
        const toneColor = tone(r)
        children.push(actionButton('ssh-item-' + r.seq, [
          text((selected ? '▾ ' : '▸ ') + r.seq, { color:'text-muted' }),
          text(categories[r.action] || r.action, { color:toneColor, bold:true }),
          text(label + (r.conditional ? ' · 条件执行' : '') + (r.finding ? ' · AI' : ''), { color:r.failed ? 'danger' : 'text-primary', bold:selected }),
        ], () => { state.selected = selected ? 0 : r.seq }))
        if (selected) {
          if (r.finding) for (const line of ['AI 语义结论 · ' + r.finding.label, ...findingLines(r.finding)]) children.push(
            text(line, { color:line.startsWith('AI 语义结论') ? 'accent' : 'text-secondary' }))
          children.push(text(note, { color:'text-muted' }))
        }
      }
      if (visible.length > 4) children.push(text('另有 ' + (visible.length - 4) + ' 步，可在全部记录中查看。', { color:'text-muted' }))
      if (relations.length) {
        children.push(text('AI 整体结论', { color:'accent', bold:true }))
        for (const relation of relations) children.push(text(relationLine(relation), { color:'text-secondary' }))
      }
      if (total > rows.length) children.push(text('超限未保留 ' + (total - rows.length) + ' 步，统计仅含保留项。', { color:'warning' }))
      if (total) children.push(text('最近一次调用 · 单步结果未核实', { color:'text-muted' }))
    }
    return box({
      flexDirection:'column', borderStyle:'round', paddingX:'sm', paddingY:'xs', backgroundColor:'surface-1',
      borderColor:state.failed ? 'danger' : flagged.length ? 'warning' : 'surface-3',
      children,
    })
  })
  on('ui.render', { component:'Pane' }, async ($, e, next) => {
    if (e.requestId !== 'ssh-trace') return next(e)
    const { Box, Text, Button, Input } = $.ui.resolve(e)
    const tint = v => ({ accent:'suggestion', danger:'error', warning:'warning', success:'success',
      'text-primary':'text', 'text-secondary':'subtle', 'text-muted':'subtle',
      'surface-1':'userMessageBackground', 'surface-2':'userMessageBackgroundHover', 'surface-3':'promptBorderShimmer' }[v] || v)
    const box = (props = {}) => {
      const p = { ...props }
      if (p.borderColor) p.borderColor = tint(p.borderColor)
      if (p.backgroundColor) p.backgroundColor = tint(p.backgroundColor)
      return Box(p)
    }
    const text = (s, props = {}) => {
      const p = { ...props }
      if (p.color) {
        if (p.color === 'text-muted') p.dimColor = true
        p.color = tint(p.color)
      }
      const t = typeof s === 'string' ? s.trim() : ''
      const nowrap = t !== '' && t.length <= 24 && !/\s/.test(t)
      return Text({ ...p, children: nowrap ? [s, Text({ children:[''] })] : [s] })
    }
    const row = (children, props = {}) => box({ flexDirection:'row', columnGap:'sm', alignItems:'center', ...props, children })
    const press = fn => async () => { await fn(); $.ui.invalidate('ui.render') }
    const button = (key,label,fn,extra = {}) => Button({
      key, label, plain:true, ...extra, onPress:press(fn),
    })
    const richButton = (key,children,fn,extra = {}) => Button({
      key, plain:true, ...extra, onPress:press(fn), children,
    })
    if (!await read($, active) && (serial || skipped || enabled)) clear()
    const now = Math.trunc(await $.clock.now())
    let storedKeys = [], storeError = false
    try { storedKeys = await $.store.keys() } catch { storeError = true }
    const allKeys = storedKeys.slice()
    for (const record of liveRecords.values()) {
      if (!allKeys.includes(record.key)) allKeys.push(record.key)
    }
    const rangeMetas = rangeHistoryMetas(allKeys, now, historyDays)
    const summary = summarizeHistory(rangeMetas)
    const idByKey = new Map(rangeMetas.map((meta, index) => [meta.key, rangeMetas.length - index]))
    const matching = rangeMetas.filter(meta => historyMatchesFilter(meta, filter))
    const pages = Math.max(1, Math.ceil(matching.length / HISTORY_PAGE_CALLS))
    page = Math.max(0, Math.min(page, pages - 1))
    const pageMetas = matching.slice(page * HISTORY_PAGE_CALLS, (page + 1) * HISTORY_PAGE_CALLS)
    const pageCalls = []
    let invalidPage = 0
    for (const meta of pageMetas) {
      let record = liveRecords.get(meta.key) || null
      if (!record && !storeError) {
        try { record = unpackHistoryRecord(meta, await $.store.get(meta.key)) }
        catch { storeError = true }
      }
      if (!record || !Array.isArray(record.rows)) {
        if (!storeError) invalidPage++
        continue
      }
      const liveFindings = new Map((liveRows.get(meta.key) || []).map(row => [row.seq, row.finding]))
      const savedFindings = reviewFindings.get(meta.key)
      const displayId = idByKey.get(meta.key) || rangeMetas.length
      pageCalls.push({
        key: meta.key, id: displayId, at: meta.at, failed: !!record.failed, omitted: record.omitted || 0,
        command: record.command || '',
        rows: record.rows.map(row => ({ id: displayId, seq: row.seq, action: row.action, rule: row.rule,
          conditional: row.conditional, failed: !!record.failed, command: record.command || '',
          finding: liveFindings.get(row.seq) || savedFindings?.get(row.seq) || null })),
      })
    }
    const visibleCalls = []
    let hit = []
    for (const call of pageCalls) {
      const shown = call.rows.filter(r => matches(r, filter) && matchesSearch(r, search))
      if (!shown.length) continue
      visibleCalls.push({ ...call, shown })
      hit = hit.concat(shown)
    }
    const omittedPage = pageCalls.reduce((n, call) => n + call.omitted, 0)
    const count = key => summary.metrics[key] ?? summary.counts[key] ?? 0
    const actionTone = action => ({ query:'text-secondary', create:'success', modify:'warning', delete:'danger',
      system:'warning', device:'warning', transfer:'accent', connect:'text-muted' }[action] || 'text-secondary')
    const stepFocusTone = r => r.action === 'delete' ? 'danger' : 'warning'
    const pick = (key) => { filter = key; page = 0; expanded = ''; copyNotice = ''; historyConfirm = false }
    const setRange = async days => {
      historyDays = days; page = 0; expanded = ''; copyNotice = ''
      historyConfirm = false; historyNotice = ''
      try { await trimStoredHistory($) } catch { /* Keep the selected range usable if cleanup fails. */ }
    }

    const children = []
    children.push(row([
      row([
        text('SSH Trace', { bold:true, color:'accent' }),
        text('本地历史', { color:'text-muted' }),
      ], { columnGap:'xs' }),
      row([
        richButton('range-7', [text('7 天', { color:historyDays === 7 ? 'accent' : 'text-secondary', bold:historyDays === 7 })], () => setRange(7)),
        richButton('range-30', [text('30 天', { color:historyDays === 30 ? 'accent' : 'text-secondary', bold:historyDays === 30 })], () => setRange(30)),
      ], { columnGap:'sm' }),
    ], { justifyContent:'space-between' }))
    children.push(text('本地历史 · 最近 ' + historyDays + ' 天 · ' + summary.calls + ' 次调用 · 保留 ' + summary.steps + ' 步', { bold:true, color:'text-primary' }))

    const metric = (key, label, tone, cardKey) => box({
      flexDirection:'column', alignItems:'stretch', flexGrow:1, minWidth:0, marginTop:'sm',
      children:[
        richButton(cardKey, [
          box({
            flexDirection:'column', alignItems:'center', paddingX:'xs', minWidth:4, flexGrow:1,
            borderStyle:'round', borderColor:filter === key ? 'accent' : 'surface-3',
            backgroundColor:filter === key ? 'surface-2' : 'surface-1',
            children:[
              text(label, { color:filter === key ? 'accent' : 'text-secondary' }),
              text(String(count(key)), { bold:true, color:filter === key ? 'accent' : (count(key) ? tone : 'text-muted') }),
            ],
          }),
        ], () => pick(key)),
      ],
    })
    const metrics = [
      metric('all','全部','text-primary','tab-all'), metric('focus','重点','warning','tab-focus'),
      metric('delete','删除','danger','card-delete'), metric('modify','修改','warning','card-modify'),
      metric('failed','失败','danger','tab-failed'),
    ]
    children.push(row(metrics, { alignItems:'stretch', flexWrap:'wrap', columnGap:'xs' }))

    const typeChip = (key, keyName) => richButton(keyName, [
      box({
        paddingX:'sm', paddingY:'xs', borderStyle:'round',
        borderColor:filter === key ? 'accent' : 'surface-3',
        backgroundColor:filter === key ? 'surface-2' : 'surface-1',
        children:[text(tabs[key] + ' ' + count(key), { color:filter === key ? 'accent' : 'text-secondary', bold:filter === key })],
      }),
    ], () => pick(key))
    const typeChips = [['query','tab-query'],['create','tab-create'],['modify','tab-modify'],['delete','tab-delete'],['system','tab-system']]
    children.push(row(typeChips.map(([k,n]) => typeChip(k,n)), { marginTop:'sm', flexWrap:'wrap' }))

    if (e.surface !== 'terminal') {
      const onSearch = value => { search = String(value || '').slice(0, 80); page = 0; expanded = ''; copyNotice = ''; $.ui.invalidate('ui.render') }
      children.push(Input({ key:'search', label:'搜索', placeholder:'固定规则或操作类型', value:search, submitLabel:'筛选',
        onInput:onSearch, onSubmit:onSearch }))
    }

    const aiChildren = []
    aiChildren.push(row([
      richButton('auto', [
        text(enabled ? '● AI 复核 · 开启中，点击关闭' : '○ AI 复核 · 关闭', { color:enabled ? 'accent' : 'text-secondary', bold:enabled }),
      ], () => {
        if (enabled) resetReview()
        else confirm = !confirm
      }),
      ...(!enabled && !confirm ? [text('可选：需确认后发送脱敏分类', { color:'text-muted' })] : []),
    ], { justifyContent:'space-between' }))
    if (confirm) aiChildren.push(box({
      flexDirection:'column', borderStyle:'round', borderColor:'warning', backgroundColor:'surface-2', paddingX:'sm', marginTop:'sm',
      children:[
        text('开启 AI 复核', { bold:true, color:'warning' }),
        text('开启后按批使用本对话当前选择的模型，复核最近 7 天全部可复核的保留步骤，并继续复核本会话后续操作。每批最多 12 步分类、条件与失败标记；模型必须为每个送审步骤返回一条独立词表解读，另可附最多 3 条整体结论。可能产生多次计费请求，输出与费用随步骤数增加。仅发送固定词表选项，不发送命令原文、输出、路径或对话内容。失败、拒绝或关闭后保留本地规则，不自动重试。', { color:'text-secondary' }),
        row([
          Button({ key:'agree', label:'确认开启', variant:'primary', onPress:press(async () => {
            if (!confirm) return
            const version = reviewVersion, generation = epoch
            await update($, active, () => true)
            if (version !== reviewVersion || generation !== epoch || !confirm) return
            confirm = false
            enabled = true
            since = serial
            pending = true
            notice = ''
            $.ui.invalidate('ui.render')
            await reviewRecent($, version, generation)
          }) }),
          button('cancel','取消',() => { confirm = false }),
        ]),
      ],
    }))
    if (enabled && (pending || notice)) aiChildren.push(text(pending ? '正在复核…' : notice, {
      color:pending ? 'accent' : 'warning', bold:pending,
    }))
    if (enabled && relations.length) aiChildren.push(box({
      flexDirection:'column', borderStyle:'round', borderColor:'surface-3', backgroundColor:'surface-1',
      paddingX:'sm', marginTop:'sm',
      children:[
        text('AI 整体结论', { bold:true, color:'accent' }),
        ...relations.map(relation => text(relationLine(relation), { color:'text-secondary' })),
      ],
    }))
    children.push(box({
      flexDirection:'column', borderStyle:'round', paddingX:'sm', paddingY:'xs', marginTop:'sm',
      borderColor:enabled ? 'accent' : 'surface-3', backgroundColor:'surface-1',
      children:aiChildren,
    }))

    const notices = []
    if (omittedPage) notices.push('本页未保留 ' + omittedPage + ' 步')
    if (invalidPage) notices.push('本页有 ' + invalidPage + ' 次调用记录未解析')
    if (skipped) notices.push('未解析 ' + skipped + ' 次调用')
    if (storeError) notices.push('本地历史暂不可用：仅显示当前会话')
    if (historyNotice) notices.push(historyNotice)
    if (notices.length) children.push(text(notices.join(' · '), { color:'warning', bold:true }))

    const filtered = filter !== 'all' || !!search
    children.push(box({
      flexDirection:'row', alignItems:'center', justifyContent:'space-between',
      borderStyle:'round', borderColor:'surface-3', backgroundColor:'surface-2',
      paddingX:'sm', paddingY:'xs', marginTop:'md',
      children:[
        row([
          text('●', { color:'accent' }),
          text('操作记录', { bold:true, color:'text-primary' }),
        ], { columnGap:'xs' }),
        row([
          text('本页 ' + hit.length + ' / 范围 ' + summary.steps + ' 步', { color:'text-muted' }),
          ...(filtered ? [button('clear-filter','清除筛选',() => { filter = 'all'; search = ''; page = 0; expanded = ''; copyNotice = ''; historyConfirm = false })] : []),
        ]),
      ],
    }))
    if (!hit.length) {
      const centered = (s, color = 'text-primary') => row([text(s, { bold:true, color })], { justifyContent:'center' })
      children.push(box({
        flexDirection:'column', alignItems:'stretch', borderStyle:'round', borderColor:'surface-3',
        backgroundColor:'surface-1', paddingX:'lg', paddingY:'sm', marginTop:'sm',
        children: summary.calls ? [
          centered(search ? '当前页没有搜索匹配' : '当前筛选没有匹配项', 'text-secondary'),
          text(search ? '可翻页或使用上方“清除筛选”后重试。' : '可翻页或使用上方“清除筛选”重试。', { color:'text-muted', wrap:'wrap' }),
        ] : [
          centered('尚无可展示的 SSH 操作'),
          text('在对话中执行 ssh / scp / sftp 后，这里会按调用保存脱敏记录。', { color:'text-secondary', wrap:'wrap' }),
          text('仅存脱敏命令与规则步骤；可在 7 天 / 30 天间切换。\n凭据脱敏、回显不保存、不上传。', { color:'text-muted', wrap:'wrap' }),
        ],
      }))
    }

    for (const call of visibleCalls) {
      children.push(row([
        text('调用 ' + call.id, { bold:true, color:'text-secondary' }),
        text(call.rows.length + ' 步', { color:'text-muted' }),
        ...(call.failed ? [text('调用失败', { color:'danger', bold:true })] : []),
        text(historyTime(call.at), { color:'text-muted' }),
      ], { marginTop:'sm', flexWrap:'wrap' }))
      for (const r of call.shown) {
        const key = 'step-' + r.id + '-' + r.seq
        const selected = expanded === key
        const [cmd, title, detail] = rules[r.rule]
        const toneColor = actionTone(r.action)
        const cardChildren = [
          richButton(key, [
            box({ flexDirection:'row', flexWrap:'wrap', columnGap:'sm', alignItems:'center', children:[
              text(r.id + '.' + r.seq, { color:'text-muted' }),
              text(categories[r.action] || r.action, { color:toneColor, bold:true }),
              text(cmd || title, { bold:true, color:'text-primary' }),
              ...(r.conditional ? [text('条件执行', { color:'text-muted' })] : []),
              ...(r.failed ? [text('调用失败', { color:'danger', bold:true })] : []),
              ...(!r.failed && focus(r) ? [text('重点', { color:stepFocusTone(r), bold:true })] : []),
              ...(r.finding ? [text('AI', { color:'accent', bold:true })] : []),
              text(selected ? '▾' : '▸', { color:'text-muted' }),
            ]}),
          ], () => { expanded = selected ? '' : key }),
        ]
        if (selected) {
          if (r.finding) cardChildren.push(box({
            flexDirection:'column', borderStyle:'round', borderColor:'accent', backgroundColor:'surface-2',
            paddingX:'sm', marginTop:'sm',
            children:[
              text('AI 语义结论 · ' + r.finding.label, { bold:true, color:'accent' }),
              ...findingLines(r.finding).map(line => text(line, { color:'text-secondary' })),
            ],
          }))
          if (r.command) cardChildren.push(box({
            flexDirection:'column', marginTop:'sm',
            children:[
              text('命令（已脱敏）', { bold:true, color:'text-muted' }),
              text(r.command, { color:'text-primary', wrap:'wrap' }),
            ],
          }))
          cardChildren.push(box({
            flexDirection:'column', marginTop:'sm',
            children:[
              text((cmd ? cmd + ' · ' : '') + title + (r.conditional ? ' · 条件执行' : ''), { bold:true, color:'text-primary' }),
              text(detail, { color:'text-secondary' }),
              text((r.failed ? '所在调用报告失败。' : '') + '没有独立的单步回执。', { color:r.failed ? 'danger' : 'text-muted' }),
            ],
          }))
        }
        children.push(box({
          flexDirection:'column', borderStyle:'round', paddingX:'sm', paddingY:'xs', marginTop:'sm',
          borderColor:selected ? 'accent' : r.failed ? 'danger' : focus(r) ? 'warning' : 'surface-3',
          backgroundColor:selected ? 'surface-2' : 'surface-1',
          children:cardChildren,
        }))
      }
    }

    if (pages > 1) {
      const nav = [text((page + 1) + ' / ' + pages + ' 页 · 每页 ' + HISTORY_PAGE_CALLS + ' 次调用', { color:'text-muted' })]
      if (page) nav.unshift(button('prev','上一页',() => { page--; expanded = ''; historyConfirm = false }))
      if (page + 1 < pages) nav.push(button('next','下一页',() => { page++; expanded = ''; historyConfirm = false }))
      children.push(row(nav, { marginTop:'sm', flexWrap:'wrap' }))
    }

    const footer = []
    if (hit.length) {
      footer.push(richButton('copy', [
        text('复制本页 ' + hit.length + ' 条', { bold:true, color:'accent' }),
      ], async () => {
        const surface = ['desktop','terminal','mobile','vscode'].includes(e.surface) ? e.surface : undefined
        const lines = [compactCopyHeader({
          days:historyDays, totalCalls:summary.calls, page, pages, calls:visibleCalls.length,
          steps:hit.length, filterLabel:tabs[filter] || filter, searched:!!search,
        })]
        for (const call of visibleCalls) {
          lines.push(compactCallLine({ id:call.id, total:call.rows.length, shown:call.shown.length, command:call.command }))
          for (const r of call.shown) lines.push(compactStepLine(call.id, r))
        }
        try {
          const result = await $.ui.copy({ text:lines.join('\n'), ...(surface ? { surface } : {}) })
          copyNotice = result && result.isCopied === false ? '复制不可用：系统剪贴板未写入。' : '已复制本页 ' + hit.length + ' 条。'
        } catch { copyNotice = '复制不可用：宿主未提供剪贴板接口。' }
      }))
      if (copyNotice) footer.push(text(copyNotice, { color:copyNotice.startsWith('复制不可用') ? 'warning' : 'success' }))
    }
    if (summary.calls && !historyConfirm) {
      footer.push(richButton('clear-history', [text('清空本地历史', { color:'text-muted' })], () => { historyConfirm = true }))
    }
    children.push(box({
      flexDirection:'column', marginTop:'sm',
      children:[
        ...(footer.length ? [row(footer, { alignItems:'center', flexWrap:'wrap' })] : []),
        text('本地规则 · 未核实远端结果', { color:'text-muted' }),
      ],
    }))
    if (historyConfirm) {
      children.push(box({
        flexDirection:'column', borderStyle:'round', borderColor:'warning', backgroundColor:'surface-2',
        paddingX:'sm', paddingY:'xs', marginTop:'sm',
        children:[
          text('清空本地历史？', { bold:true, color:'warning' }),
          text('将删除本插件保存的最近 ' + HISTORY_MAX_DAYS + ' 天脱敏命令与规则步骤，无法恢复；其他插件数据不受影响。', { color:'text-secondary', wrap:'wrap' }),
          row([
            button('confirm-clear','确认清空', async () => {
              let failed = false
              try {
                const keys = await $.store.keys()
                for (const key of keys) if (key.startsWith(HISTORY_PREFIX)) await $.store.delete(key)
              } catch { failed = true }
              if (!failed) {
                clear()
                historyNotice = '已清空本地历史。'
              } else {
                historyConfirm = false
                historyNotice = '清空本地历史失败：存储暂不可用。'
              }
            }),
            button('cancel-clear','取消',() => { historyConfirm = false }),
          ]),
        ],
      }))
    }
    return box({ flexDirection:'column', paddingX:'sm', children })
  })
}
