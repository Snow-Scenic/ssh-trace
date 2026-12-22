import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  HISTORY_DAY_MS, HISTORY_DEFAULT_DAYS, HISTORY_MAX_COMMAND_CHARS, HISTORY_MAX_DAYS, HISTORY_PAGE_CALLS,
  HISTORY_PREFIX, compactCallLine, compactCopyHeader, compactStepLine, expiredHistoryKeys,
  historyKey, historyMatchesFilter, historyNonce, historyTime, packHistoryRecord, parseHistoryKey,
  rangeHistoryMetas, summarizeHistory, trimHistoryCommand, unpackHistoryRecord,
} from '../adapters/claude-history.mjs'

const NOW = Date.UTC(2026, 11, 21, 16, 0, 0)
const sampleRows = [
  { seq:1, action:'query', rule:'pwd', conditional:false },
  { seq:2, action:'modify', rule:'chmod', conditional:true },
  { seq:3, action:'delete', rule:'rmdir', conditional:false },
]

test('history key packs compact action counts and validates round trips', () => {
  const key = historyKey(NOW, sampleRows, true, historyNonce('call-1', 7))
  assert.ok(key.startsWith(HISTORY_PREFIX))
  const meta = parseHistoryKey(key)
  assert.equal(meta.at, NOW)
  assert.equal(meta.failed, true)
  assert.equal(meta.total, 3)
  assert.deepEqual(meta.counts, { query:1, create:0, modify:1, delete:1, system:0, device:0, run:0, transfer:0, connect:0 })
  assert.equal(meta.key, key)
  const packed = packHistoryRecord({ command:'ssh demo "pwd; chmod -R 777 demo; rmdir old"', rows:sampleRows, omitted:2 })
  assert.deepEqual(packed.s, [[1,'query','pwd',0],[2,'modify','chmod',1],[3,'delete','rmdir',0]])
  const record = unpackHistoryRecord(meta, packed)
  assert.equal(record.at, NOW)
  assert.equal(record.failed, true)
  assert.equal(record.omitted, 2)
  assert.equal(record.rows.length, 3)
  assert.equal(record.rows[1].conditional, true)
  assert.equal(historyNonce('call-1', 7), historyNonce('call-1', 7))
  assert.notEqual(historyNonce('call-1', 7), historyNonce('call-1', 8))
  assert.equal(parseHistoryKey('ssh-trace:h1:bad'), null)
  assert.equal(parseHistoryKey('other:key'), null)
})

test('history records reject malformed, mismatched, oversized and unknown data', () => {
  const key = historyKey(NOW, sampleRows, false, historyNonce('call-2', 1))
  const meta = parseHistoryKey(key)
  const good = packHistoryRecord({ command:'ssh demo "pwd"', rows:sampleRows })
  assert.equal(unpackHistoryRecord(meta, { ...good, v:2 }), null)
  assert.equal(unpackHistoryRecord(meta, { ...good, s:good.s.slice(1) }), null)
  assert.equal(unpackHistoryRecord(meta, { ...good, s:[[1,'query','rule_unknown',0],[2,'modify','chmod',0],[3,'delete','rmdir',0]] }), null)
  assert.equal(unpackHistoryRecord(meta, { ...good, s:[[1,'query','pwd',0],[1,'modify','chmod',0],[3,'delete','rmdir',0]] }), null)
  assert.equal(unpackHistoryRecord(meta, { ...good, s:[[1,'query','pwd',2],[2,'modify','chmod',0],[3,'delete','rmdir',0]] }), null)
  assert.equal(unpackHistoryRecord(meta, { ...good, s:[[1,'query','pwd',0],[2,'modify','chmod',0],[3,'delete','rmdir',0],[4,'query','pwd',0]] }), null)
  assert.equal(unpackHistoryRecord(meta, { ...good, c:'x'.repeat(HISTORY_MAX_COMMAND_CHARS + 1) }), null)
  assert.equal(unpackHistoryRecord(meta, { ...good, o:-1 }), null)
  assert.equal(unpackHistoryRecord({ ...meta, counts:{ ...meta.counts, query:2 } }, good), null)
  assert.equal(unpackHistoryRecord(meta, null), null)
  const long = trimHistoryCommand('x'.repeat(HISTORY_MAX_COMMAND_CHARS + 50))
  assert.equal(long.length, HISTORY_MAX_COMMAND_CHARS)
  assert.ok(long.endsWith('…'))
})

test('history ranges default to 7 days, allow on-demand 30 days and expire older keys', () => {
  const keys = [0, 2, 8, 29, 31].map((days, index) =>
    historyKey(NOW - days * HISTORY_DAY_MS, sampleRows.slice(0, 1), false, historyNonce('range', index)))
  const seven = rangeHistoryMetas(keys, NOW, HISTORY_DEFAULT_DAYS)
  assert.deepEqual(seven.map(meta => meta.nonce), [historyNonce('range', 0), historyNonce('range', 1)].map(n => n.padStart(6, '0')))
  const thirty = rangeHistoryMetas(keys, NOW, HISTORY_MAX_DAYS)
  assert.equal(thirty.length, 4)
  assert.deepEqual(expiredHistoryKeys(keys, NOW), [keys[4]])
  assert.deepEqual(rangeHistoryMetas([], NOW, 7), [])
  assert.equal(HISTORY_PAGE_CALLS, 7)
  const future = historyKey(NOW + 1000, sampleRows.slice(0, 1), false, historyNonce('future', 1))
  assert.equal(rangeHistoryMetas([future], NOW, 30).length, 0)
})

test('history summaries and filters use compact key counts without loading records', () => {
  const failedRows = [{ seq:1, action:'query', rule:'listing', conditional:false }]
  const entries = [
    { rows:sampleRows, failed:false, at:NOW },
    { rows:failedRows, failed:true, at:NOW - 1000 },
    { rows:[{ seq:1, action:'create', rule:'mkdir', conditional:false }], failed:false, at:NOW - 2000 },
  ]
  const metas = entries.map((entry, index) => parseHistoryKey(historyKey(entry.at, entry.rows, entry.failed, historyNonce('summary', index))))
  const summary = summarizeHistory(metas)
  assert.equal(summary.calls, 3)
  assert.equal(summary.steps, 5)
  assert.equal(summary.metrics.all, 5)
  assert.equal(summary.metrics.focus, 3)
  assert.equal(summary.metrics.failed, 1)
  assert.equal(summary.metrics.delete, 1)
  assert.equal(summary.metrics.modify, 1)
  assert.equal(summary.counts.query, 2)
  assert.equal(summary.counts.create, 1)
  assert.equal(metas.filter(meta => historyMatchesFilter(meta, 'all')).length, 3)
  assert.equal(metas.filter(meta => historyMatchesFilter(meta, 'focus')).length, 2)
  assert.equal(metas.filter(meta => historyMatchesFilter(meta, 'failed')).length, 1)
  assert.equal(metas.filter(meta => historyMatchesFilter(meta, 'delete')).length, 1)
  assert.equal(metas.filter(meta => historyMatchesFilter(meta, 'create')).length, 1)
})

test('ten thousand keys range and page from metadata without loading record bodies', () => {
  const keys = []
  for (let i = 0; i < 10000; i++) {
    const at = NOW - i * 4 * 60000
    keys.push(historyKey(at, sampleRows.slice(0, 1), false, historyNonce('ten-thousand', i)))
  }
  const started = Date.now()
  const recent = rangeHistoryMetas(keys, NOW, HISTORY_DEFAULT_DAYS)
  const month = rangeHistoryMetas(keys, NOW, HISTORY_MAX_DAYS)
  const elapsed = Date.now() - started
  assert.equal(month.length, 10000)
  assert.equal(recent.length, Math.floor(7 * 1440 / 4) + 1)
  assert.equal(month.slice(0, HISTORY_PAGE_CALLS).length, 7)
  assert.equal(Math.ceil(month.length / HISTORY_PAGE_CALLS), 1429)
  assert.equal(month[0].key, keys[0])
  assert.equal(month[7].key, keys[7])
  assert.equal(summarizeHistory(month).calls, 10000)
  assert.equal(summarizeHistory(month).steps, 10000)
  assert.ok(elapsed < 1000, `metadata scan took ${elapsed}ms`)
})

test('compact copy keeps one compact command/call header and step lines without rule detail', () => {
  const header = compactCopyHeader({ days:7, totalCalls:10, page:0, pages:2, calls:7, steps:9, filterLabel:'全部' })
  assert.match(header, /最近 7 天.*共 10 次调用.*第 1\/2 页.*本页 7 次调用.*9 步.*筛选 全部.*未核实远端结果/)
  assert.equal(compactCallLine({ id:8, total:3, shown:3, command:'ssh demo "pwd; chmod -R 777 demo; rmdir old"' }),
    '调用 8 · 3 步 · 命令（已脱敏）：ssh demo "pwd; chmod -R 777 demo; rmdir old"')
  assert.equal(compactCallLine({ id:8, total:3, shown:1, command:'ssh -V' }), '调用 8 · 3 步（筛选显示 1 条） · 命令（已脱敏）：ssh -V')
  assert.equal(compactCallLine({ id:2, total:1, shown:1, command:'' }), '调用 2 · 1 步')
  const step = compactStepLine(8, { seq:2, action:'modify', rule:'writableTree', conditional:true, failed:false, finding:{ label:'递归授予写权限' } })
  assert.equal(step, '8.2 · 修改 · chmod · 递归设置可写权限 · 条件执行 · 重点 · AI')
  assert.equal(compactStepLine(1, { seq:1, action:'query', rule:'sshVersion', conditional:false, failed:false }), '1.1 · 查询 · ssh -V · 查看 SSH 客户端版本')
  assert.equal(compactStepLine(1, { seq:1, action:'delete', rule:'rmdir', conditional:false, failed:true }), '1.1 · 删除 · rmdir · 移除空目录 · 调用失败')
  assert.match(historyTime(NOW), /^2026-12-2[12] \d\d:\d\d$/)
})
