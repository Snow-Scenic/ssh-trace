// Build preview marketplaces and deterministic ZIP/checksum artifacts without touching any host config.
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('../', import.meta.url))
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const dist = path.resolve(process.argv[2] || path.join(root, 'dist'))
const previewName = process.argv[3] || `preview-${pkg.version}`
if (!/^[A-Za-z0-9._-]+$/.test(previewName)) throw new Error('Preview directory name must be a single safe path segment: ' + previewName)
const previewDir = path.join(dist, previewName)
if (fs.existsSync(previewDir)) throw new Error('Preview directory already exists and will not be replaced: ' + previewDir + ' (pass a new name as the third argument)')
fs.mkdirSync(dist, { recursive: true })
const buildOut = path.join(dist, `.package-${pkg.version}-${process.pid}-${Date.now()}`)

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()
function crc32(buffer) {
  let c = 0xFFFFFFFF
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xFF] ^ (c >>> 8)
  return (c ^ 0xFFFFFFFF) >>> 0
}
function dosTime(date) {
  const year = Math.max(1980, date.getFullYear())
  return {
    time: (date.getHours() << 11) | (date.getMinutes() << 5) | Math.floor(date.getSeconds() / 2),
    date: ((year - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate(),
  }
}
function makeZip(entries) {
  const chunks = [], central = []
  let offset = 0
  for (const { name, data, mtime } of entries) {
    const nameBytes = Buffer.from(name, 'utf8')
    const crc = crc32(data)
    const deflated = zlib.deflateRawSync(data, { level: 9 })
    const stored = deflated.length >= data.length
    const body = stored ? data : deflated
    const { time, date } = dosTime(mtime)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50, 0)
    local.writeUInt16LE(20, 4)
    local.writeUInt16LE(0x0800, 6)
    local.writeUInt16LE(stored ? 0 : 8, 8)
    local.writeUInt16LE(time, 10)
    local.writeUInt16LE(date, 12)
    local.writeUInt32LE(crc, 14)
    local.writeUInt32LE(body.length, 18)
    local.writeUInt32LE(data.length, 22)
    local.writeUInt16LE(nameBytes.length, 26)
    local.writeUInt16LE(0, 28)
    chunks.push(local, nameBytes, body)
    const dir = Buffer.alloc(46)
    dir.writeUInt32LE(0x02014b50, 0)
    dir.writeUInt16LE(20, 4)
    dir.writeUInt16LE(20, 6)
    dir.writeUInt16LE(0x0800, 8)
    dir.writeUInt16LE(stored ? 0 : 8, 10)
    dir.writeUInt16LE(time, 12)
    dir.writeUInt16LE(date, 14)
    dir.writeUInt32LE(crc, 16)
    dir.writeUInt32LE(body.length, 20)
    dir.writeUInt32LE(data.length, 24)
    dir.writeUInt16LE(nameBytes.length, 28)
    dir.writeUInt16LE(0, 30)
    dir.writeUInt16LE(0, 32)
    dir.writeUInt16LE(0, 34)
    dir.writeUInt16LE(0, 36)
    dir.writeUInt32LE(0, 38)
    dir.writeUInt32LE(offset, 42)
    central.push(dir, nameBytes)
    offset += local.length + nameBytes.length + body.length
  }
  const centralBuffer = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(0, 4)
  end.writeUInt16LE(0, 6)
  end.writeUInt16LE(entries.length, 8)
  end.writeUInt16LE(entries.length, 10)
  end.writeUInt32LE(centralBuffer.length, 12)
  end.writeUInt32LE(offset, 16)
  end.writeUInt16LE(0, 20)
  return Buffer.concat([...chunks, centralBuffer, end])
}
function walk(dir, base = dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) walk(full, base, out)
    else if (entry.isFile()) out.push({ full, name: path.relative(base, full).split(path.sep).join('/') })
  }
  return out
}
function entriesFrom(dir, prefix = '') {
  return walk(dir).map(({ full, name }) => ({ name: prefix + name, data: fs.readFileSync(full), mtime: fs.statSync(full).mtime }))
}
// Audited release list for the DSH package. Never recurse over ignored docs/, dist/, logs or temp files;
// adding a new packaged file requires adding it here (unknown files are not copied).
const DSH_ALLOWLIST = [
  '.gitignore', 'CHANGELOG.md', 'LICENSE', 'README.md', 'client.js', 'cordis.patch.yml', 'icon.svg',
  'index.js', 'package.json', 'package-lock.json',
  'adapters/README.md', 'adapters/advice.mjs', 'adapters/build.mjs', 'adapters/chat.mjs',
  'adapters/claude-history.mjs', 'adapters/claude-pane.mjs', 'adapters/claude-pane.test.ts', 'adapters/demo.mjs', 'adapters/facts.mjs',
  'adapters/history.mjs', 'adapters/hook.mjs', 'adapters/icon.png', 'adapters/package.mjs',
  'adapters/report.html', 'adapters/review.md',
  'lib/ai.js', 'lib/annotate.js', 'lib/command-model.js', 'lib/compatibility.js', 'lib/history-search.js',
  'lib/observer.js', 'lib/policy.js', 'lib/readout.js', 'lib/schema.js', 'lib/service.js', 'lib/turn-summary.js',
  'locale/en.json', 'locale/zh.json',
  'tests/acceptance.test.mjs', 'tests/adapters.test.mjs', 'tests/ai.test.mjs', 'tests/annotate.test.mjs',
  'tests/browser-component.test.mjs', 'tests/browser-env.mjs', 'tests/chat.test.mjs', 'tests/claude-history.test.mjs', 'tests/entry.test.mjs',
  'tests/evidence.mjs', 'tests/observer-boundaries.test.mjs', 'tests/p09-asyncssh.test.mjs', 'tests/p10-ui.test.mjs',
  'tests/p12-parser.test.mjs', 'tests/p12.test.mjs', 'tests/p121.test.mjs', 'tests/p13-compat.test.mjs',
  'tests/p13-complete.test.mjs', 'tests/p13-followup.test.mjs', 'tests/p13-integrity.test.mjs', 'tests/p13.test.mjs',
  'tests/package.test.mjs', 'tests/perf-p12.mjs', 'tests/perf.mjs', 'tests/policy.test.mjs',
  'tests/readme-production.mjs', 'tests/regression.test.mjs', 'tests/report.test.mjs',
  'tests/review-regressions.test.mjs', 'tests/service.test.mjs', 'tests/turns.test.mjs',
  'docs/images/01-before.png', 'docs/images/02-after.png', 'docs/images/03-ai-off.png', 'docs/images/04-ai-on.png',
  'docs/images/05-claude-ai-off.png', 'docs/images/06-claude-ai-on.png',
]
function dshEntries() {
  const entries = DSH_ALLOWLIST.map(rel => {
    const full = path.join(root, rel)
    let stat
    try { stat = fs.lstatSync(full) }
    catch { throw new Error('Missing audited DSH package file: ' + rel) }
    if (!stat.isFile() || stat.isSymbolicLink()) throw new Error('Audited DSH package entry must be a regular file: ' + rel)
    return { name: 'ssh-trace/' + rel, data: fs.readFileSync(full), mtime: stat.mtime }
  })
  return entries.sort((a, b) => a.name.localeCompare(b.name))
}

try {
  const build = spawnSync(process.execPath, [path.join(root, 'adapters', 'build.mjs'), buildOut], { encoding: 'utf8' })
  if (build.status !== 0) throw new Error('Preview build failed: ' + (build.stderr || build.stdout))
  const version = pkg.version
  const zips = [
    { file: `ssh-trace-dsh-${version}.zip`, data: makeZip(dshEntries()) },
    { file: `ssh-trace-claude-${version}-preview.zip`, data: makeZip(entriesFrom(path.join(buildOut, 'claude'))) },
    { file: `ssh-trace-codex-${version}-preview.zip`, data: makeZip(entriesFrom(path.join(buildOut, 'codex'))) },
    { file: `ssh-trace-codex-chat-${version}-preview.zip`, data: makeZip(entriesFrom(path.join(buildOut, 'codex-chat'))) },
  ].sort((a, b) => a.file.localeCompare(b.file))
  const checksums = []
  for (const zip of zips) {
    fs.writeFileSync(path.join(dist, zip.file), zip.data)
    checksums.push(createHash('sha256').update(zip.data).digest('hex') + '  ' + zip.file)
  }
  fs.writeFileSync(path.join(dist, `checksums-${version}.txt`), checksums.join('\n') + '\n')
  fs.renameSync(buildOut, previewDir)
  console.log(previewDir)
  for (const line of checksums) console.log(line)
  console.log(path.join(dist, `checksums-${version}.txt`))
} finally {
  fs.rmSync(buildOut, { recursive: true, force: true })
}
