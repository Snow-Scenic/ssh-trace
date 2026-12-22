import { LIMIT, categories, rules } from './facts.mjs'
import { FOCUS_ACTIONS } from '../lib/policy.js'

export const HISTORY_PREFIX = 'ssh-trace:h1:'
export const HISTORY_DEFAULT_DAYS = 7
export const HISTORY_MAX_DAYS = 30
export const HISTORY_PAGE_CALLS = 7
export const HISTORY_MAX_COMMAND_CHARS = 1024
export const HISTORY_DAY_MS = 86400000

const ACTIONS = ['query','create','modify','delete','system','device','run','transfer','connect']
const ACTION_SET = new Set(ACTIONS)
const FOCUS_SET = new Set(FOCUS_ACTIONS)

function blankCounts() {
  return Object.fromEntries(ACTIONS.map(action => [action, 0]))
}

export function historyNonce(id, salt = 0) {
  const text = String(id ?? '') + '\0' + String(salt)
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

export function trimHistoryCommand(input) {
  const text = String(input ?? '')
  return text.length <= HISTORY_MAX_COMMAND_CHARS
    ? text
    : text.slice(0, HISTORY_MAX_COMMAND_CHARS - 1) + '…'
}

export function historyKey(at, rows, failed, nonce) {
  if (!Number.isSafeInteger(at) || at < 0) throw new Error('Invalid history timestamp')
  if (!Array.isArray(rows) || !rows.length || rows.length > LIMIT) throw new Error('Invalid history rows')
  const nonceText = String(nonce ?? '').toLowerCase().replace(/[^0-9a-z]/g, '').slice(0, 12)
  if (!nonceText) throw new Error('Missing history nonce')
  const counts = blankCounts()
  for (const row of rows) {
    if (!ACTION_SET.has(row.action)) throw new Error('Invalid history action')
    counts[row.action]++
  }
  const meta = (failed ? '1' : '0') + ACTIONS.map(action => counts[action].toString(36).padStart(2, '0')).join('')
  return HISTORY_PREFIX + String(at).padStart(14, '0') + ':' + nonceText.padStart(6, '0') + ':' + meta
}

export function parseHistoryKey(key) {
  if (typeof key !== 'string' || !key.startsWith(HISTORY_PREFIX)) return null
  const parts = key.slice(HISTORY_PREFIX.length).split(':')
  if (parts.length !== 3) return null
  const [stamp, nonce, meta] = parts
  if (!/^\d{14}$/.test(stamp) || !/^[0-9a-z]{6,12}$/.test(nonce) || !/^[01](?:[0-9a-z]{2}){9}$/.test(meta)) return null
  const at = Number(stamp)
  if (!Number.isSafeInteger(at) || at < 0) return null
  const counts = {}
  let total = 0
  let offset = 1
  for (const action of ACTIONS) {
    const count = parseInt(meta.slice(offset, offset + 2), 36)
    if (!Number.isSafeInteger(count) || count < 0 || count > LIMIT) return null
    counts[action] = count
    total += count
    offset += 2
  }
  if (!total || total > LIMIT) return null
  return { key, at, nonce, failed: meta[0] === '1', counts, total }
}

export function packHistoryRecord({ command, rows, omitted = 0 }) {
  if (!Array.isArray(rows) || !rows.length || rows.length > LIMIT) throw new Error('Invalid history rows')
  const steps = rows.map(row => [row.seq, row.action, row.rule, row.conditional ? 1 : 0])
  return {
    v: 1,
    c: trimHistoryCommand(command),
    o: Number.isSafeInteger(omitted) && omitted > 0 ? omitted : 0,
    s: steps,
  }
}

export function unpackHistoryRecord(meta, raw) {
  if (!meta || !raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  if (raw.v !== 1 || typeof raw.c !== 'string' || raw.c.length > HISTORY_MAX_COMMAND_CHARS) return null
  if (!Number.isSafeInteger(raw.o) || raw.o < 0 || !Array.isArray(raw.s) || !raw.s.length || raw.s.length > LIMIT) return null
  if (raw.s.length !== meta.total) return null
  const rows = []
  const counts = blankCounts()
  let last = 0
  for (const step of raw.s) {
    if (!Array.isArray(step) || step.length !== 4) return null
    const [seq, action, rule, conditional] = step
    if (!Number.isSafeInteger(seq) || seq <= last || seq > 1000000) return null
    if (!ACTION_SET.has(action) || !Object.hasOwn(rules, rule) || (conditional !== 0 && conditional !== 1)) return null
    last = seq
    counts[action]++
    rows.push({ seq, action, rule, conditional: conditional === 1 })
  }
  for (const action of ACTIONS) if (counts[action] !== meta.counts[action]) return null
  return {
    key: meta.key,
    at: meta.at,
    failed: meta.failed,
    command: raw.c,
    omitted: raw.o,
    rows,
  }
}

export function expiredHistoryKeys(keys, now, maxDays = HISTORY_MAX_DAYS) {
  if (!Array.isArray(keys) || !Number.isSafeInteger(now)) return []
  const limit = maxDays * HISTORY_DAY_MS
  return keys.filter(key => {
    const meta = parseHistoryKey(key)
    return meta && now - meta.at > limit
  })
}

export function rangeHistoryMetas(keys, now, days) {
  if (!Array.isArray(keys) || !Number.isSafeInteger(now) || !(days > 0)) return []
  const span = Math.min(days, HISTORY_MAX_DAYS) * HISTORY_DAY_MS
  return keys.map((key, index) => ({ meta: parseHistoryKey(key), index })).filter(entry =>
    entry.meta && entry.meta.at <= now && now - entry.meta.at <= span
  ).sort((a, b) => b.meta.at - a.meta.at || b.index - a.index).map(entry => entry.meta)
}

export function historyMatchesFilter(meta, filter) {
  if (!meta) return false
  if (!filter || filter === 'all') return true
  if (filter === 'focus') return meta.failed || FOCUS_ACTIONS.some(action => meta.counts[action] > 0)
  if (filter === 'failed') return meta.failed
  return (meta.counts[filter] || 0) > 0
}

export function summarizeHistory(metas) {
  const counts = blankCounts()
  let calls = 0, steps = 0, focus = 0, failedSteps = 0
  for (const meta of metas) {
    calls++
    steps += meta.total
    for (const action of ACTIONS) counts[action] += meta.counts[action]
    if (meta.failed) {
      focus += meta.total
      failedSteps += meta.total
    } else {
      for (const action of FOCUS_ACTIONS) focus += meta.counts[action]
    }
  }
  return {
    calls,
    steps,
    counts,
    metrics: { all: steps, focus, delete: counts.delete, modify: counts.modify, failed: failedSteps },
  }
}

export function historyTime(at) {
  const date = new Date(at)
  const pad = n => String(n).padStart(2, '0')
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`
}

export function compactCopyHeader({ days, totalCalls, page, pages, calls, steps, filterLabel, searched = false }) {
  return `SSH Trace · 最近 ${days} 天 · 共 ${totalCalls} 次调用 · 第 ${page + 1}/${pages} 页 · ` +
    `本页 ${calls} 次调用 · ${steps} 步 · 筛选 ${filterLabel}${searched ? ' · 搜索' : ''} · 未核实远端结果`
}

export function compactCallLine({ id, total, shown, command }) {
  const extra = shown < total ? `（筛选显示 ${shown} 条）` : ''
  return `调用 ${id} · ${total} 步${extra}` + (command ? ` · 命令（已脱敏）：${command}` : '')
}

export function compactStepLine(id, row) {
  const [cmd, title] = rules[row.rule] || []
  const label = [cmd, title].filter(Boolean).join(' · ')
  const tags = [
    categories[row.action] || row.action,
    label,
    row.conditional ? '条件执行' : '',
    row.failed ? '调用失败' : (!row.failed && FOCUS_SET.has(row.action) ? '重点' : ''),
    row.finding ? 'AI' : '',
  ].filter(Boolean)
  return `${id}.${row.seq} · ${tags.join(' · ')}`
}
