/** P1.2 whitelisted, re-redacted readout formats. Pure: no SSH, model, network, clipboard or filesystem side effects. */
import { redactText, protectRecordForOutput } from './policy.js'
import { eventTimeMs } from './service.js'

export const READOUT_VERSION = 'ssh-trace-readout-v1'
export const CLIPBOARD_LIMIT_BYTES = 512 * 1024
const clean = (v, max = 4000) => typeof v === 'string' ? redactText(v, max).text : ''
const nullableNumber = v => Number.isFinite(v) ? v : null

export function formatOffsetTime(ms, offsetMinutes) {
  if (!Number.isFinite(ms)) return null
  const off = Number.isFinite(offsetMinutes) ? offsetMinutes : new Date(ms).getTimezoneOffset()
  const shifted = new Date(ms - off * 60000)
  const sign = off <= 0 ? '+' : '-'
  const abs = Math.abs(off)
  return shifted.toISOString().slice(0, 23) + `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`
}

/** Explicit whitelist. Never spread internal records or configuration into exported structures. */
export function projectRecord(r, offsetMinutes) {
  r = protectRecordForOutput(r)
  const ev = eventTimeMs(r)
  const primary = String(r.primary || 'run')
  const tags = Array.isArray(r.tags) ? [...new Set(r.tags.map(String))] : []
  const ai = r.ai && typeof r.ai === 'object' ? {
    status: r.ai.status || null,
    ...(r.ai.status === 'done' ? {
      risk: r.ai.risk || 'unknown', purpose: clean(r.ai.purpose, 800), rationale: clean(r.ai.rationale, 800), knownEffect: clean(r.ai.knownEffect, 1000),
      provider: clean(r.ai.provider, 120) || null, model: clean(r.ai.model, 160) || null, simulated: Boolean(r.ai.simulated), generatedAt: r.ai.generatedAt || null,
      usage: r.ai.usage && typeof r.ai.usage === 'object' ? { inputTokens: nullableNumber(r.ai.usage.inputTokens), outputTokens: nullableNumber(r.ai.usage.outputTokens), calls: nullableNumber(r.ai.usage.calls), kind: r.ai.usage.kind || (r.ai.simulated ? 'simulated' : 'provider') } : null,
    } : { reason: clean(r.ai.reason, 300) || null, provider: clean(r.ai.provider, 120) || null, model: clean(r.ai.model, 160) || null, simulated: Boolean(r.ai.simulated) }),
  } : null
  return {
    time: formatOffsetTime(ev.ms, offsetMinutes), timeUtc: Number.isFinite(ev.ms) ? new Date(ev.ms).toISOString() : null, timeEstimated: ev.estimated,
    deviceId: r.deviceId || null, deviceAlias: clean(r.deviceLabel, 160) || null, deviceText: r.deviceId ? (clean(r.deviceLabel, 160) || clean(r.deviceId, 160)) : '目标未确认',
    source: r.origin || 'observed-external', confidence: r.confidence || 'unverified', sourceText: `${r.origin || 'observed-external'} / ${r.confidence || 'unverified'}`,
    command: clean(r.summary, 9000), cwd: clean(r.cwd, 1200) || null,
    primary, tags, evidence: Array.isArray(r.evidence) ? r.evidence.slice(0, 24).map(x => clean(x, 400)) : [],
    state: r.phase || 'unknown', exitCode: nullableNumber(r.exitCode), signal: clean(r.signal, 64) || null, durationMs: nullableNumber(r.durationMs),
    operationId: typeof r.operationId === 'string' ? r.operationId.slice(0, 150) : null, operationSeq: Number.isInteger(r.operationSeq) ? r.operationSeq : null, conditional: Boolean(r.conditional), parentPhase: clean(r.parentPhase, 40) || null,
    purposeHint: r.purposeHint ? clean(r.purposeHint,160) || null : null, resultSummary: clean(r.resultSummary, 2200) || null, traceId: String(r.traceId || ''), redacted: true,
    summaryTruncated: Boolean(r.summaryTruncated), resultTruncated: Boolean(r.resultTruncated),
    unconfirmedTarget: !r.deviceId, ai,
  }
}

const HEADERS = ['时间(带时区)','设备或目标','来源','可信度','脱敏命令','工作目录','主分类','标签','判断依据','真实状态','退出码','信号','耗时ms','脱敏结果摘要','traceId','已脱敏','命令截断','结果截断','AI状态','AI风险','AI用途','AI依据','AI已知效果','AI来源','AI模型','AI模拟','可信或模拟用量','工具用途']

function flat(r) {
  const a = r.ai
  return [
    r.time || '', r.deviceText, r.source, r.confidence, r.command, r.cwd || '', r.primary, r.tags.join(', '), r.evidence.join(' | '), r.state,
    r.exitCode === null ? '' : r.exitCode, r.signal || '', r.durationMs === null ? '' : r.durationMs, r.resultSummary || '', r.traceId,
    'yes', r.summaryTruncated ? 'yes' : 'no', r.resultTruncated ? 'yes' : 'no',
    a?.status || '', a?.risk || '', a?.purpose || '', a?.rationale || '', a?.knownEffect || '', a?.provider || '', a?.model || '', a ? (a.simulated ? 'yes' : 'no') : '',
    a?.usage ? `${a.usage.kind}: input=${a.usage.inputTokens ?? 'unknown'}, output=${a.usage.outputTokens ?? 'unknown'}, calls=${a.usage.calls ?? 'unknown'}` : '',
    r.purposeHint || '',
  ].map(v => v === null || v === undefined ? '' : String(v))
}

/** Guard untrusted spreadsheet cells, including leading whitespace/control prefixes before a formula trigger. */
export function spreadsheetSafe(value) {
  const s = String(value ?? '')
  // Apostrophe neutralizes formula recognition while retaining the literal text for CSV readers. JSON keeps the original.
  return /^[\s\u0000-\u001F]*[=+\-@\t\r\n]/.test(s) || /^[\s]*[=+\-@]/.test(s) ? `'${s}` : s
}

export function csvCell(value) {
  const guarded = spreadsheetSafe(value)
  return `"${guarded.replace(/"/g, '""')}"`
}

export function formatReadout(format, records, meta = {}) {
  const offset = Number.isFinite(meta.timezoneOffsetMinutes) ? meta.timezoneOffsetMinutes : new Date().getTimezoneOffset()
  const projected = records.map(r => projectRecord(r, offset))
  const generatedAt = meta.generatedAt || new Date().toISOString()
  const rangeLabel = clean(meta.rangeLabel, 160) || '未注明范围'
  const filterLabel = clean(meta.filterLabel, 120) || '全部'
  const timezone = clean(meta.timezone, 80) || '本地时区'
  const gaps = Array.isArray(meta.coverageGaps) && meta.coverageGaps.length ? meta.coverageGaps.map(x => clean(x, 240)).join('；') : '无已知监听缺口；仅涵盖已持久观察到的插件调用'
  if (format === 'json') {
    return JSON.stringify({ formatVersion: READOUT_VERSION, generatedAt, range: { label: rangeLabel, start: meta.startIso || null, end: meta.endIso || null, timezone, timezoneOffsetMinutes: offset }, filter: { label: filterLabel, category: meta.category || 'all', searchApplied: Boolean(meta.searchApplied), unconfirmedOnly: Boolean(meta.unconfirmedOnly), deltaOnly: Boolean(meta.deltaOnly), includeUnknownScripts: Boolean(meta.includeUnknownScripts) }, count: projected.length, coverageGaps: gaps, records: projected }, null, 2)
  }
  if (format === 'csv') {
    const lines = [HEADERS.map(csvCell).join(',')]
    for (const r of projected) {
      const cells = flat(r)
      lines.push(cells.map((v, i) => [10, 12].includes(i) ? v : csvCell(v)).join(','))
    }
    return '\uFEFF' + lines.join('\r\n') + '\r\n'
  }
  const head = [
    'SSH Trace · 当前筛选结果', `范围：${rangeLabel}`, `筛选：${filterLabel}`, `条数：${projected.length}`, `生成时间：${generatedAt}`,
    `时区：${timezone}（UTC${offset <= 0 ? '+' : '-'}${String(Math.floor(Math.abs(offset) / 60)).padStart(2, '0')}:${String(Math.abs(offset) % 60).padStart(2, '0')}）`, `覆盖缺口：${gaps}`, '',
  ]
  const blocks = projected.map((r, i) => [
    `──── ${i + 1} / ${projected.length} ────`,
    `时间：${r.time || '未知'}${r.timeEstimated ? '（估计，观察时间）' : ''}`,
    `设备：${r.deviceText}`, `来源与可信度：${r.sourceText}`,
    `脱敏命令：${r.command.replace(/\r?\n/g, '\n  ')}`, ...(r.purposeHint ? [`工具用途：${r.purposeHint}`] : []), `工作目录：${r.cwd || '未知'}`,
    `分类：${r.primary}${r.tags.length ? ` [${r.tags.join(', ')}]` : ''}`, `判断依据：${r.evidence.join('；') || '未提供'}`,
    `真实状态：${r.state}；退出码：${r.exitCode ?? '未知'}；信号：${r.signal || '未知'}；耗时：${r.durationMs === null ? '未知' : `${r.durationMs} ms`}`,
    `脱敏结果摘要：${r.resultSummary || '无可用摘要'}`, `traceId：${r.traceId}`,
    `脱敏：是；命令截断：${r.summaryTruncated ? '是' : '否'}；结果截断：${r.resultTruncated ? '是' : '否'}`,
    ...(r.ai ? [`AI 解读（独立、非事实，${r.ai.simulated ? '模拟结果/不调用真实付费模型' : '提供方结果'}${r.ai.usage ? `；${r.ai.usage.kind === 'simulated' ? '模拟用量' : '报告用量'} input=${r.ai.usage.inputTokens ?? '未知'} output=${r.ai.usage.outputTokens ?? '未知'}` : '；用量未知'}）：${r.ai.status}${r.ai.risk ? ` / 风险 ${r.ai.risk}` : ''}`, ...(r.ai.status === 'done' ? [`  AI用途：${r.ai.purpose}`, `  风险依据：${r.ai.rationale}`, `  已确认效果：${r.ai.knownEffect}`, `  模型：${r.ai.provider || '未知'} / ${r.ai.model || '未知'}`] : [`  说明：${r.ai.reason || '尚无解读'}`])] : ['AI 解读：无']),
    '',
  ].join('\n')).join('\n')
  return head.join('\n') + '\n' + blocks
}

/** Parse CSV including BOM, doubled quotes, embedded commas/newlines. Used for round-trip verification and optional UI sanity. */
export function parseCsv(text) {
  const s = String(text).replace(/^\uFEFF/, '')
  const rows = []; let row = []; let cell = ''; let quoted = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++ }
      else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === ',') { row.push(cell); cell = '' }
    else if (ch === '\r' && s[i + 1] === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; i++ }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = '' }
    else cell += ch
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row) }
  return rows
}
