import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'

function readZip(buffer) {
  let eocd = -1
  for (let i = buffer.length - 22; i >= Math.max(0, buffer.length - 65557); i--) {
    if (buffer.readUInt32LE(i) === 0x06054b50) { eocd = i; break }
  }
  assert.ok(eocd >= 0, 'EOCD missing')
  const count = buffer.readUInt16LE(eocd + 10)
  let offset = buffer.readUInt32LE(eocd + 16)
  const files = new Map()
  for (let n = 0; n < count; n++) {
    assert.equal(buffer.readUInt32LE(offset), 0x02014b50)
    const method = buffer.readUInt16LE(offset + 10)
    const compressed = buffer.readUInt32LE(offset + 20)
    const nameLen = buffer.readUInt16LE(offset + 28), extraLen = buffer.readUInt16LE(offset + 30), commentLen = buffer.readUInt16LE(offset + 32)
    const local = buffer.readUInt32LE(offset + 42)
    const name = buffer.subarray(offset + 46, offset + 46 + nameLen).toString('utf8')
    assert.ok(!name.includes('\\'), 'forward-slash entry names only')
    const localNameLen = buffer.readUInt16LE(local + 26), localExtraLen = buffer.readUInt16LE(local + 28)
    const start = local + 30 + localNameLen + localExtraLen
    const body = buffer.subarray(start, start + compressed)
    files.set(name, method === 8 ? zlib.inflateRawSync(body) : Buffer.from(body))
    offset += 46 + nameLen + extraLen + commentLen
  }
  return files
}

test('Package script emits four ZIPs, checksums and preview dirs that match source version and manifests', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ssh-trace-package-'))
  t.after(() => fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 3 }))
  const run = spawnSync(process.execPath, ['adapters/package.mjs', tmp], { encoding: 'utf8', timeout: 60000 })
  assert.equal(run.status, 0, run.stderr || run.stdout)
  const version = JSON.parse(fs.readFileSync('package.json', 'utf8')).version
  assert.ok(fs.statSync(path.join(tmp, 'preview-' + version, 'codex', '.agents/plugins/marketplace.json')).isFile())
  assert.ok(fs.statSync(path.join(tmp, 'preview-' + version, 'codex-chat', '.agents/plugins/marketplace.json')).isFile())
  assert.ok(fs.statSync(path.join(tmp, 'preview-' + version, 'claude', '.claude-plugin/marketplace.json')).isFile())
  const names = [`ssh-trace-claude-${version}-preview.zip`, `ssh-trace-codex-${version}-preview.zip`,
    `ssh-trace-codex-chat-${version}-preview.zip`, `ssh-trace-dsh-${version}.zip`]
  const lines = fs.readFileSync(path.join(tmp, `checksums-${version}.txt`), 'utf8').trim().split('\n')
  assert.deepEqual(lines.map(l => l.split('  ')[1]), names)
  for (const [i, name] of names.entries()) {
    const bytes = fs.readFileSync(path.join(tmp, name))
    assert.equal(lines[i], createHash('sha256').update(bytes).digest('hex') + '  ' + name)
  }
  const codex = readZip(fs.readFileSync(path.join(tmp, names[1])))
  const manifest = JSON.parse(codex.get('plugins/ssh-trace/.codex-plugin/plugin.json'))
  assert.equal(manifest.version, version)
  assert.equal(manifest.hooks, './hooks/hooks.json')
  assert.equal(manifest.skills, './skills/')
  assert.equal(JSON.parse(codex.get('plugins/ssh-trace/plugin.json')).extensions['com.openai'].interface.displayName, 'SSH Trace')
  assert.deepEqual(Object.keys(JSON.parse(codex.get('plugins/ssh-trace/hooks/hooks.json')).hooks), ['PostToolUse'])
  assert.match(codex.get('plugins/ssh-trace/hooks/hooks.json').toString(), /exec_command/)
  assert.ok(codex.has('plugins/ssh-trace/scripts/facts.mjs'))
  assert.ok(![...codex.keys()].some(name => name.includes('/tests/')))
  const chat = readZip(fs.readFileSync(path.join(tmp, names[2])))
  assert.deepEqual(JSON.parse(chat.get('plugins/ssh-trace/.codex-plugin/plugin.json')).interface.defaultPrompt,
    ['SSH Trace 最近', 'SSH Trace 重点', 'SSH Trace 失败'])
  assert.deepEqual(Object.keys(JSON.parse(chat.get('plugins/ssh-trace/hooks/hooks.json')).hooks), ['PostToolUse', 'UserPromptSubmit'])
  const claude = readZip(fs.readFileSync(path.join(tmp, names[0])))
  assert.equal(JSON.parse(claude.get('ssh-trace/.claude-plugin/plugin.json')).version, version)
  assert.ok(claude.has('ssh-trace/scripts/advice.mjs'))
  assert.ok(claude.has('ssh-trace/scripts/claude-history.mjs'))
  assert.ok(claude.has('ssh-trace/hooks/register.js'))
  assert.ok(![...claude.keys()].some(name => name.includes('/tests/')))
  const dsh = readZip(fs.readFileSync(path.join(tmp, names[3])))
  assert.equal(JSON.parse(dsh.get('ssh-trace/package.json')).version, version)
  assert.ok(dsh.has('ssh-trace/index.js'))
  assert.ok(dsh.has('ssh-trace/adapters/package.mjs'))
  assert.ok(dsh.has('ssh-trace/tests/acceptance.test.mjs'))
  assert.ok(dsh.has('ssh-trace/tests/claude-history.test.mjs'))
  assert.ok(dsh.has('ssh-trace/docs/images/01-before.png'))
  assert.ok(dsh.has('ssh-trace/docs/images/06-claude-ai-on.png'))
  assert.equal([...dsh.keys()].filter(name => name.includes('node_modules') || name.startsWith('ssh-trace/.git/') || /ssh-trace\/docs\/(?!images\/)/.test(name)).length, 0)
  const again = spawnSync(process.execPath, ['adapters/package.mjs', tmp], { encoding: 'utf8', timeout: 60000 })
  assert.notEqual(again.status, 0)
  assert.match(again.stderr, /already exists and will not be replaced/)
  assert.deepEqual(fs.readFileSync(path.join(tmp, `checksums-${version}.txt`), 'utf8').trim().split('\n'), lines)
})
