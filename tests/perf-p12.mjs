/** Equivalent single-cell JSON persistence benchmark; writes the whole plugin store on every mutation. */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { performance } from 'node:perf_hooks'
import { TraceService } from '../lib/service.js'
import { emptyRecord } from '../lib/schema.js'

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssh-trace-p12-perf-'))
const clone = (v) => structuredClone(v)
const median = (a) => { const s=[...a].sort((x,y)=>x-y); return s[Math.floor(s.length/2)] }
const p95 = (a) => { const s=[...a].sort((x,y)=>x-y); return s[Math.min(s.length-1, Math.ceil(0.95*s.length)-1)] }
const stats = (a) => ({ medianMs: +median(a).toFixed(3), p95Ms: +p95(a).toFixed(3), minMs: +Math.min(...a).toFixed(3), maxMs: +Math.max(...a).toFixed(3) })

class FileDomain {
  constructor(file) {
    this.file = file
    this.data = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { unit: { name: 'ssh_trace', version: 1 }, global: null, tables: {} }
    this.tables = {}
  }
  table(name) {
    if (!this.data.tables[name]) this.data.tables[name] = this.data.tables[name] || {}
    if (!this.tables[name]) this.tables[name] = new FileTable(this, name)
    return this.tables[name]
  }
  async flush() { await fs.promises.writeFile(this.file, JSON.stringify(this.data, null, 2), 'utf8') }
}
class FileTable {
  constructor(domain, name) { this.domain = domain; this.name = name; this.obj = domain.data.tables[name] }
  get(k) { const v = this.obj[k]; return v === undefined ? undefined : clone(v) }
  entries() { return Object.entries(this.obj).map(([k,v]) => [k, clone(v)])[Symbol.iterator]() }
  async put(k, v) { this.obj[k] = clone(v); await this.domain.flush() }
  async deleteMany(keys) { for (const k of keys) delete this.obj[k]; await this.domain.flush() }
  async delete(k) { delete this.obj[k]; await this.domain.flush() }
}
function seed(file, n) {
  const tables = { operations: {}, meta: {} }
  const base = Date.parse('2026-12-15T00:00:00.000Z')
  for (let i = 0; i < n; i++) {
    const id = `tr_perf_${String(i).padStart(8, '0')}`
    const isDelete = i % 9 === 0, isModify = i % 13 === 0, failed = i % 71 === 0
    const requestedAt = new Date(base + i * 100).toISOString()
    const rec = emptyRecord({
      traceId: id, revision: 0, ordinal: i + 1, createdOrdinal: i + 1, focusOrdinal: (isDelete || isModify || failed) ? i + 1 : 0,
      toolName: 'ssh_exec', origin: 'plugin-direct', external: false, confidence: 'direct', sourceSessionId: 'root-perf', rootSessionId: 'root-perf', agentId: 'root-perf', agentLabel: '主代理', callId: `perf-call-${i}`,
      requestedAt, observedAt: requestedAt, requestedAtEstimated: false, timingScope: 'ssh-exec', deviceId: 'perf-device', deviceLabel: '合成设备', deviceSource: 'profile', host: '192.0.2.10', username: 'tester',
      summary: isDelete ? `rm /tmp/perf-${i}-needle-${String(i).padStart(4,'0')}.log` : isModify ? `sed -i 's/old-value/new-value/' /opt/robot/config/perf-config-${i}-${String(i).padStart(4,'0')}.yaml --needle-${String(i).padStart(4,'0')}` : `echo synthetic performance sample row ${i} needle-${String(i).padStart(4,'0')} path=/opt/robot/logs/demo-${i}.log`,
      summaryTruncated: false, primary: isDelete ? 'delete' : isModify ? 'modify' : 'query', tags: isDelete ? ['delete'] : isModify ? ['modify'] : ['query'], internalUnknown: false, evidence: ['合成性能样本；规则迹象文本'],
      ruleVersion: 'ssh-trace-rules-v1', phase: failed ? 'failed' : 'completed', exitCode: failed ? 3 : 0, errorCategory: failed ? 'exit-code' : null, acceptedAt: requestedAt, completedAt: requestedAt, durationMs: 2 + i % 37,
      resultSummary: failed ? 'exit 3: synthetic failure' : 'exit 0', hostOutcome: { isError: failed, code: failed ? 'TOOL_ERROR' : null, message: failed ? 'synthetic failed' : null },
      sshOutcome: { state: failed ? 'failed' : 'completed', exitCode: failed ? 3 : 0, signal: null }, missingFields: [],
    })
    tables.operations[id] = rec
  }
  tables.meta.stats = { value: { clock: n, omittedByRetention: 0, clearedAt: null } }
  const envelope = { unit: { name: 'ssh_trace', version: 1 }, global: null, tables }
  fs.writeFileSync(file, JSON.stringify(envelope, null, 2), 'utf8')
  return fs.statSync(file).size
}

const results = []
const sizes = (process.env.SSH_TRACE_PERF_SIZES || '5000,15000,30000').split(',').map(Number);
for (const n of sizes) { if (global.gc) global.gc();
  const file = path.join(dir, `ssh_trace_${n}.json`)
  const bytes = seed(file, n)
  const starts = []
  for (let r = 0; r < 7; r++) { const t = performance.now(); new TraceService({ domain: new FileDomain(file), logger: { warn() {} }, now: () => new Date('2026-12-15T03:00:00Z') }); starts.push(performance.now() - t) }
  const domain = new FileDomain(file)
  const service = new TraceService({ domain, logger: { warn() {} }, now: () => new Date('2026-12-15T03:00:00Z') })
  const writes = []
  const target = `tr_perf_${String(Math.floor(n / 2)).padStart(8, '0')}`
  for (let r = 0; r < 25; r++) { const t = performance.now(); await service.update(target, { resultSummary: `exit 0 · refresh-${r}` }, { awaitDurable: true }); writes.push(performance.now() - t) }
  const searches = []
  for (let r = 0; r < 30; r++) {
    const needle = `needle-${String((r * 131) % n).padStart(4, '0')}`
    const t = performance.now(); const snap = service.getSnapshot({ scope: 'task', rootSessionId: 'root-perf', search: needle, limit: 100 }); searches.push(performance.now() - t)
    if (snap.total < 1) throw new Error(`search missed ${needle}`)
  }
  const first = service.getSnapshot({ scope: 'task', rootSessionId: 'root-perf', limit: 100 })
  const ids = first.items.map(r => r.traceId)
  const refreshes = []
  let refreshBytes = 0
  for (let r = 0; r < 20; r++) {
    const t = performance.now(); const snap = service.getSnapshot({ scope: 'task', rootSessionId: 'root-perf', refreshIds: true, knownIds: ids, limit: 100 }); refreshes.push(performance.now() - t)
    if (snap.items.length !== 100) throw new Error('visible refresh mismatch')
    refreshBytes = Buffer.byteLength(JSON.stringify(snap), 'utf8')
  }
  const newest = service.getSnapshot({ scope: 'task', rootSessionId: 'root-perf', search: 'needle-0000', limit: 1 })
  const exportSamples = []
  for (let r = 0; r < 3; r++) { const t = performance.now(); const frozen = service.beginReadout({ scope: 'task', rootSessionId: 'root-perf' }); let off = 0, seen = 0; while (off !== null) { const pg = service.readReadoutPage({ token: frozen.token, offset: off, limit: 200 }); seen += pg.rows.length; off = pg.nextOffset } if (seen !== n || frozen.total !== n) throw new Error('full export snapshot mismatch'); exportSamples.push(performance.now() - t) }
  const mem = process.memoryUsage()
  results.push({ records: n, layout: 'single-equivalent JSON whole-store rewrite', fileBytes: bytes, startup: stats(starts), durableWrite: stats(writes), fullRetentionSearch: stats(searches), visibleRefresh100: stats(refreshes), visibleRefreshPayloadBytes: refreshBytes, fullReadoutSnapshotAndPages: stats(exportSamples), searchHit: newest.total, memoryRssMiB: +(mem.rss / 1048576).toFixed(1), memoryHeapUsedMiB: +(mem.heapUsed / 1048576).toFixed(1), retentionRemoved: await service.enforceRetention(), environment: { node: process.version, platform: process.platform, arch: process.arch, note: 'Node fs whole-file pretty JSON equivalent; not a DSH-hosted fsync, disk-full or browser scroll FPS benchmark' } })
  service.stopped = true
}
const out = { generatedAt: new Date().toISOString(), results }
const target = process.argv[2]
if (target) fs.writeFileSync(target, JSON.stringify(out, null, 2), 'utf8')
console.log(JSON.stringify(out, null, 2))
fs.rmSync(dir, { recursive: true, force: true })
