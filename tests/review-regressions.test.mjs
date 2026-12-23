import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import { analyzeCommand } from '../lib/command-model.js'
import { analyzeExternalSsh, extractSshRemoteCommands, lexShell } from '../lib/policy.js'
import { TraceObserver } from '../lib/observer.js'
import { observe, rules, categories } from '../adapters/facts.mjs'
import { candidates, findings, requestFor, verify } from '../adapters/advice.mjs'
import { agentLabel, saveHistory } from '../adapters/history.mjs'
import { query, autoContext } from '../adapters/chat.mjs'

const event = (command, id = 'call-1', extra = {}) => ({
  hook_event_name: 'PostToolUse', tool_name: 'Bash', session_id: 'SESSION-PRIVATE', tool_use_id: id,
  tool_input: { command }, tool_response: { stdout: 'PRIVATE-OUTPUT' },
  transcript_path: 'PRIVATE-TRANSCRIPT', ...extra,
})
const ask = (prompt, session_id = 'SESSION-PRIVATE') => ({ hook_event_name: 'UserPromptSubmit', session_id, prompt })

function tempDir(t, prefix) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 4, retryDelay: 80 }))
  return dir
}

test('OpenSSH local queries are local-only across shared parsing, adapters, DSH and history', async t => {
  const localCases = [
    ['ssh -V', 'version', 'sshVersion', 'ssh_version'],
    ['ssh -Q cipher', 'query', 'sshQuery', 'ssh_algorithms'],
    ['ssh -Qcipher', 'query', 'sshQuery', 'ssh_algorithms'],
    ['ssh -G demo', 'config', 'sshConfig', 'ssh_effective_config'],
    ['ssh -G demo "rmdir example"', 'config', 'sshConfig', 'ssh_effective_config'],
    ['ssh -vG demo "rmdir example"', 'config', 'sshConfig', 'ssh_effective_config'],
    ['ssh -G -p 2222 demo "rmdir example"', 'config', 'sshConfig', 'ssh_effective_config'],
  ]
  for (const [command, localMode, rule, option] of localCases) {
    const parsed = extractSshRemoteCommands(command)
    assert.equal(parsed.length, 1, command)
    assert.equal(parsed[0].local, true, command)
    assert.equal(parsed[0].localMode, localMode, command)
    assert.equal(parsed[0].destination, null, command)
    assert.equal(parsed[0].remote, '', command)

    const observed = observe('codex', event(command))
    assert.equal(observed.failed, false, command)
    assert.deepEqual(observed.rows.map(r => r.action), ['query'], command)
    assert.deepEqual(observed.rows.map(r => r.rule), [rule], command)
    assert.equal(observed.rows[0].destination, '', command)
    assert.match(observed.message, /可见 1 步：查询/, command)
    assert.doesNotMatch(observed.message, /删除|连接候选/, command)
    assert.deepEqual(candidates(observed.rows).map(r => r.options), [[option]], command)

    const external = analyzeExternalSsh('bash', { command })
    assert.equal(external.classification.primary, 'query', command)
    assert.deepEqual(external.classification.tags, ['query'], command)
    assert.equal(external.classification.internalUnknown, false, command)
    assert.match(external.classification.evidence.join(' '), /本地 OpenSSH|不建立连接|不执行远端命令/, command)
  }

  // Option values, destination/remote arguments, other clients and quoted examples must not become local queries.
  const connect = extractSshRemoteCommands('ssh -o ProxyCommand="ssh -G inner" demo "rmdir example"')
  assert.equal(connect.length, 1)
  assert.equal(connect[0].local, undefined)
  assert.equal(connect[0].destination, 'demo')
  assert.equal(connect[0].remote, 'rmdir example')
  assert.equal(observe('codex', event('ssh -o ProxyCommand="ssh -G inner" demo "rmdir example"')).rows[0].action, 'delete')
  assert.equal(observe('codex', event('ssh demo "rmdir example"')).rows[0].action, 'delete')
  assert.equal(extractSshRemoteCommands('ssh -- demo -G')[0].destination, 'demo')
  assert.equal(extractSshRemoteCommands('ssh -- demo -G')[0].local, undefined)
  assert.equal(observe('codex', event('other -G demo')), undefined)
  assert.equal(observe('codex', event('echo "ssh -G demo rmdir example"')), undefined)
  assert.equal(analyzeExternalSsh('shell', { command: 'echo "ssh -G demo rmdir example"' }), null)
  assert.equal(extractSshRemoteCommands('scp -G demo:/tmp/a .')[0].transfer, true)

  // Mixed calls keep the real remote fragment while the local query stays hostless.
  const mixed = 'ssh -G demo "rmdir example"; ssh demo "rmdir example"'
  const parsedMixed = extractSshRemoteCommands(mixed)
  assert.equal(parsedMixed.length, 2)
  assert.equal(parsedMixed[0].local, true)
  assert.equal(parsedMixed[1].local, undefined)
  assert.equal(parsedMixed[1].remote, 'rmdir example')
  const observedMixed = observe('codex', event(mixed))
  assert.deepEqual(observedMixed.rows.map(r => r.action), ['query', 'delete'])
  assert.deepEqual(observedMixed.rows.map(r => r.rule), ['sshConfig', 'rmdir'])
  assert.deepEqual(observedMixed.rows.map(r => r.destination), ['', 'demo'])
  assert.deepEqual(candidates(observedMixed.rows).map(c => [c.row.action, c.row.rule, c.options]),
    [['delete','rmdir',['rmdir_empty']],['query','sshConfig',['ssh_effective_config']]])
  const externalMixed = analyzeExternalSsh('bash', { command: mixed })
  assert.equal(externalMixed.classification.primary, 'delete')
  assert.ok(externalMixed.classification.tags.includes('delete'))
  assert.ok(externalMixed.classification.tags.includes('query'))

  const dsh = new TraceObserver({}, {}, {})
  const localRecord = dsh.externalRecord({ name:'bash', agent:{ id:'s1', session:{ id:'s1', header:{ id:'s1', cwd:'C:/demo' } } }, callId:'local', arguments:{ command:'ssh -G demo "rmdir example"' } }, 'requested', Date.now()).record
  assert.equal(localRecord.primary, 'query')
  assert.deepEqual(localRecord.tags, ['query'])
  assert.equal(localRecord.internalUnknown, false)
  assert.equal(localRecord.deviceId, null)
  assert.equal(localRecord.deviceLabel, null)
  assert.equal(localRecord.operations.length, 1)
  assert.equal(localRecord.operations[0].primary, 'query')
  assert.equal(localRecord.operations[0].localQuery, true)
  assert.equal(localRecord.operations[0].deviceId, null)
  assert.match(localRecord.evidence.join(' '), /本地 OpenSSH/)
  const mixedRecord = dsh.externalRecord({ name:'bash', agent:{ id:'s1', session:{ id:'s1', header:{ id:'s1', cwd:'C:/demo' } } }, callId:'mixed', arguments:{ command:'ssh -G demo "rmdir example"; ssh demo "rmdir example"' } }, 'requested', Date.now()).record
  assert.equal(mixedRecord.primary, 'delete')
  assert.ok(mixedRecord.tags.includes('delete'))
  assert.ok(mixedRecord.tags.includes('query'))
  assert.equal(mixedRecord.deviceId, 'observed-host:demo')
  assert.equal(mixedRecord.operations.length, 2)
  assert.deepEqual(mixedRecord.operations.map(o => o.primary), ['query', 'delete'])
  assert.equal(mixedRecord.operations[0].deviceId, null)
  assert.equal(mixedRecord.operations[1].deviceId, 'observed-host:demo')

  // Local query history is a query with unknown host, and the report/query never claims remote deletion.
  const dir = tempDir(t, 'trace-local-query-')
  const env = { PLUGIN_DATA: dir, CLAUDE_PLUGIN_DATA: dir }
  const localEvent = event('ssh -G demo "rmdir example"', 'local-call')
  await saveHistory('codex', localEvent, observe('codex', localEvent), env)
  const folder = path.join(dir, 'ssh-trace-v1', 'codex')
  const file = path.join(folder, fs.readdirSync(folder)[0])
  const html = fs.readFileSync(file, 'utf8')
  const data = JSON.parse(html.split('id="trace-data">')[1].split('</script>')[0])
  assert.equal(data.calls.length, 1)
  assert.deepEqual(data.calls[0].rows.map(r => ({ action:r.action, rule:r.rule, target:r.target })), [{ action:'query', rule:'sshConfig', target:'unknown' }])
  assert.doesNotMatch(JSON.stringify(data.calls), /demo|rmdir example|PRIVATE/)
  assert.doesNotMatch(html, /rmdir example|PRIVATE|target":"demo/)
  const hits = query(ask('SSH Trace 查询'), env)
  assert.match(hits.systemMessage, /命中 1 \/ 保留 1 步/)
  assert.doesNotMatch(hits.hookSpecificOutput.additionalContext, /删除|新建|连接候选/)
  assert.match(hits.hookSpecificOutput.additionalContext, /本地 OpenSSH|不建立连接|不执行远端命令/)
  assert.match(query(ask('SSH Trace 删除'), env).systemMessage, /命中 0/)
})

test('systemctl enable/disable --now distinguishes boot-only, try-start, try-stop and neutral legacy wording', async t => {
  for (const [command, action, now] of [
    ['systemctl enable demo', 'enable', false],
    ['systemctl enable --now demo', 'enable', true],
    ['systemctl --now enable demo', 'enable', true],
    ['systemctl disable demo', 'disable', false],
    ['systemctl disable --now demo', 'disable', true],
    ['systemctl --now disable demo', 'disable', true],
  ]) {
    const parsed = analyzeCommand(command)
    assert.equal(parsed.supported, true, command)
    assert.equal(parsed.serviceAction, action, command)
    assert.equal(parsed.serviceNow, now, command)
  }
  assert.equal(analyzeCommand('systemctl enable --now=foo demo').serviceNow, false)
  assert.equal(analyzeCommand('systemctl enable --now=foo demo').serviceAction, 'unknown')

  const expectRule = [
    ['systemctl enable demo', 'serviceEnableBoot', [/仅|只/, /开机自启/, /未包含|不带/], [/尝试立即启动|尝试立即停止/, /不改变当前运行状态/]],
    ['systemctl disable demo', 'serviceDisableBoot', [/仅|只/, /开机自启/, /未包含|不带/], [/尝试立即启动|尝试立即停止/, /不改变当前运行状态/]],
    ['systemctl enable --now demo', 'serviceEnableNow', [/尝试.*启动/, /没有确认|未确认/], [/不改变当前运行状态/]],
    ['systemctl --now disable demo', 'serviceDisableNow', [/尝试.*停止/, /没有确认|未确认/], [/不改变当前运行状态/]],
  ]
  for (const [command, rule, mustList, forbiddenList] of expectRule) {
    const rows = observe('codex', event(`ssh demo@host.example "${command}"`)).rows
    assert.equal(rows.length, 1, command)
    assert.equal(rows[0].action, 'system', command)
    assert.equal(rows[0].rule, rule, command)
    const text = rules[rule].slice(1).join(' ')
    for (const must of mustList) assert.match(text, must, command)
    for (const forbidden of forbiddenList) assert.doesNotMatch(text, forbidden, command)
  }
  const enableNow = rules.serviceEnableNow.slice(1).join(' ')
  const disableNow = rules.serviceDisableNow.slice(1).join(' ')
  assert.notEqual(enableNow, disableNow)
  // Legacy serviceBoot records do not know whether --now was present: neutral wording, no reverse inference.
  const legacy = rules.serviceBoot.slice(1).join(' ')
  assert.match(legacy, /未区分|未保存|未确认/)
  assert.doesNotMatch(legacy, /不改变当前运行状态|未同时|不带|仅修改开机|只修改开机/)

  const row = (rule) => ({ action:'system', rule, conditional:false, failed:false })
  for (const [rule, key, label] of [
    ['serviceEnableBoot', 'service_enable_boot', /仅启用开机自启/],
    ['serviceDisableBoot', 'service_disable_boot', /仅取消开机自启/],
    ['serviceEnableNow', 'service_enable_now', /启用.*尝试.*启动/],
    ['serviceDisableNow', 'service_disable_now', /取消.*尝试.*停止/],
    ['serviceBoot', 'service_boot', /调整开机自启设置/],
  ]) {
    const batch = candidates([row(rule)])
    assert.equal(batch.length, 1, rule)
    assert.ok(batch[0].options.includes(key), rule)
    assert.match(requestFor(batch).prompt, new RegExp(key), rule)
    const selected = verify(batch, { isAnswered:true, text:JSON.stringify([[1, key]]) })
    assert.match(selected.get(batch[0].row).label, label, rule)
  }
  assert.ok(findings.service_enable_now.rules.includes('serviceEnableNow'))
  assert.ok(findings.service_disable_now.rules.includes('serviceDisableNow'))
  assert.match(findings.service_enable_now.risk, /不代表服务已启动成功/)
  assert.match(findings.service_disable_now.scope, /可能中断当前运行中的服务/)

  const dir = tempDir(t, 'trace-service-now-')
  const env = { PLUGIN_DATA: dir, CLAUDE_PLUGIN_DATA: dir }
  const nowEvent = event('ssh demo@host.example "systemctl enable --now demo"', 'svc-now')
  await saveHistory('codex', nowEvent, observe('codex', nowEvent), env)
  const folder = path.join(dir, 'ssh-trace-v1', 'codex')
  const html = fs.readFileSync(path.join(folder, fs.readdirSync(folder)[0]), 'utf8')
  const data = JSON.parse(html.split('id="trace-data">')[1].split('</script>')[0])
  assert.equal(data.calls[0].rows[0].rule, 'serviceEnableNow')
  const hit = query(ask('SSH Trace 系统'), env)
  assert.match(hit.systemMessage, /命中 1/)
  assert.match(hit.hookSpecificOutput.additionalContext, /尝试立即启动/)
  assert.doesNotMatch(hit.hookSpecificOutput.additionalContext, /不改变当前运行状态/)

  // Simulate an old saved record: unknown now semantics stays neutral in query/export.
  const legacyData = structuredClone(data)
  legacyData.calls[0].rows[0].rule = 'serviceBoot'
  const oldHtml = html.replace(/<script type="application\/json" id="trace-data">[\s\S]*?<\/script>/, '<script type="application/json" id="trace-data">' + JSON.stringify(legacyData).replaceAll('<', '\\u003c') + '</script>')
  fs.writeFileSync(path.join(folder, fs.readdirSync(folder)[0]), oldHtml)
  const oldHit = query(ask('SSH Trace 系统'), env)
  assert.match(oldHit.hookSpecificOutput.additionalContext, /调整开机自启设置/)
  assert.doesNotMatch(oldHit.hookSpecificOutput.additionalContext, /不改变当前运行状态|尝试立即启动|尝试立即停止/)
})

test('Subagent labels use a fixed role enum, anonymize unknown types, separate identities and hide main-agent types', async t => {
  assert.equal(agentLabel({}), null)
  assert.equal(agentLabel({ agent_type:'main', agent_id:'ROOT-ID', session_id:'S1' }), null)
  for (const main of ['root', 'primary', 'lead', 'default', 'main-agent', 'main_agent', 'primary-agent']) {
    assert.equal(agentLabel({ agent_type:main, agent_id:'ROOT-ID', session_id:'S1' }), null, main)
  }
  assert.equal(agentLabel({ agent_type:'worker', session_id:'S1' }), 'worker')
  const worker1 = agentLabel({ agent_type:'worker', agent_id:'W-1', session_id:'S1' })
  const worker2 = agentLabel({ agent_type:'worker', agent_id:'W-2', session_id:'S1' })
  const workerOtherSession = agentLabel({ agent_type:'worker', agent_id:'W-1', session_id:'S2' })
  assert.match(worker1, /^worker-[0-9a-f]{6}$/)
  assert.match(worker2, /^worker-[0-9a-f]{6}$/)
  assert.notEqual(worker1, worker2)
  assert.notEqual(worker1, workerOtherSession)
  for (const known of ['explorer', 'reviewer', 'planner', 'researcher', 'tester', 'general-purpose']) {
    assert.equal(agentLabel({ agent_type:known, session_id:'S1' }), known, known)
  }
  const unknown1 = agentLabel({ agent_type:'ConfidentialLab', agent_id:'PRIVATE-ID-1', session_id:'S1' })
  const unknown2 = agentLabel({ agent_type:'ConfidentialLab', agent_id:'PRIVATE-ID-2', session_id:'S1' })
  const unknownOtherSession = agentLabel({ agent_type:'ConfidentialLab', agent_id:'PRIVATE-ID-1', session_id:'S2' })
  for (const label of [unknown1, unknown2, unknownOtherSession]) {
    assert.match(label, /^sub-[0-9a-f]{6}$/)
    assert.doesNotMatch(label, /confidential|private/i)
  }
  assert.notEqual(unknown1, unknown2)
  assert.notEqual(unknown1, unknownOtherSession)
  assert.equal(agentLabel({ parent_tool_use_id:'parent-call', session_id:'S1' }), 'sub')
  assert.equal(agentLabel({ agent_type:'ConfidentialLab', session_id:'S1' }), 'sub')

  const dir = tempDir(t, 'trace-agent-label-')
  const env = { PLUGIN_DATA: dir, CLAUDE_PLUGIN_DATA: dir }
  const e1 = event('ssh demo "pwd"', 'sub-call-1', { agent_type:'ConfidentialLab', agent_id:'PRIVATE-ID-1' })
  const e2 = event('ssh demo "rmdir x"', 'sub-call-2', { agent_type:'ConfidentialLab', agent_id:'PRIVATE-ID-2' })
  await saveHistory('codex', e1, observe('codex', e1), env)
  await saveHistory('codex', e2, observe('codex', e2), env)
  const folder = path.join(dir, 'ssh-trace-v1', 'codex')
  const file = path.join(folder, fs.readdirSync(folder)[0])
  const html = fs.readFileSync(file, 'utf8')
  assert.doesNotMatch(html, /ConfidentialLab|PRIVATE-ID|confidentiallab/i)
  const data = JSON.parse(html.split('id="trace-data">')[1].split('</script>')[0])
  const agents = data.calls.map(c => c.agent)
  assert.equal(new Set(agents).size, 2)
  assert.ok(agents.every(a => /^sub-[0-9a-f]{6}$/.test(a)))
  const latest = query(ask('SSH Trace 最近'), env)
  assert.match(latest.hookSpecificOutput.additionalContext, /来源 子代理 sub-[0-9a-f]{6}/)
  assert.doesNotMatch(JSON.stringify(latest), /ConfidentialLab|PRIVATE-ID|confidentiallab/i)
  const auto = autoContext({ ...observe('codex', e1), agent: agentLabel(e1) })
  assert.match(auto.additionalContext, /来源 子代理 sub-[0-9a-f]{6}/)
  assert.doesNotMatch(JSON.stringify(auto), /ConfidentialLab|PRIVATE-ID|confidentiallab/i)

  // Old report files may contain a raw type label stored by the previous version; reads/exports must sanitize it.
  const oldHtml = html.replace(/"agent":"sub-[0-9a-f]{6}"/, '"agent":"confidentiallab"')
  fs.writeFileSync(file, oldHtml)
  const oldQuery = query(ask('SSH Trace 最近'), env)
  assert.doesNotMatch(JSON.stringify(oldQuery), /confidentiallab/i)
  assert.match(oldQuery.hookSpecificOutput.additionalContext, /来源 子代理 sub\b/)
  const mainOld = html.replace(/"agent":"sub-[0-9a-f]{6}"/, '"agent":"main"')
  fs.writeFileSync(file, mainOld)
  const mainQuery = query(ask('SSH Trace 最近'), env)
  assert.doesNotMatch(mainQuery.hookSpecificOutput.additionalContext, /来源 子代理/)
})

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
    const localNameLen = buffer.readUInt16LE(local + 26), localExtraLen = buffer.readUInt16LE(local + 28)
    const start = local + 30 + localNameLen + localExtraLen
    const body = buffer.subarray(start, start + compressed)
    files.set(name, method === 8 ? zlib.inflateRawSync(body) : Buffer.from(body))
    offset += 46 + nameLen + extraLen + commentLen
  }
  return files
}

test('DSH package copies an explicit audited allowlist and rejects ignored extras from an isolated source tree', t => {
  const tmp = tempDir(t, 'ssh-trace-package-review-')
  const source = path.join(tmp, 'source')
  fs.mkdirSync(source)
  for (const name of ['package.json', 'package-lock.json', 'LICENSE', 'README.md', 'CHANGELOG.md', '.gitignore', 'cordis.patch.yml', 'icon.svg', 'index.js', 'client.js']) {
    fs.copyFileSync(name, path.join(source, name))
  }
  for (const dir of ['adapters', 'lib', 'locale', 'tests', 'docs/images']) {
    fs.cpSync(dir, path.join(source, dir), { recursive: true })
  }
  const extras = [
    'docs/images/review-marker.tmp',
    'docs/images/extra.png',
    'docs/internal-notes.md',
    'adapters/debug.log',
    'tests/private.tmp',
    'node_modules/fake/index.js',
    'dist/private-local.json',
  ]
  const marker = 'REVIEW-EXTRA-' + 'PRIVATE'
  for (const rel of extras) {
    const full = path.join(source, rel)
    fs.mkdirSync(path.dirname(full), { recursive: true })
    fs.writeFileSync(full, marker)
  }
  const out = path.join(tmp, 'out')
  const result = spawnSync(process.execPath, [path.join(source, 'adapters', 'package.mjs'), out], { cwd: source, encoding: 'utf8', timeout: 60000 })
  assert.equal(result.status, 0, result.stderr || result.stdout)
  const version = JSON.parse(fs.readFileSync(path.join(source, 'package.json'), 'utf8')).version
  const dsh = readZip(fs.readFileSync(path.join(out, `ssh-trace-dsh-${version}.zip`)))
  const names = [...dsh.keys()]
  for (const rel of extras) assert.equal(names.some(n => n.endsWith('/' + rel) || n === 'ssh-trace/' + rel), false, rel)
  assert.ok(names.every(n => !/\.(?:tmp|log)$|docs\/(?!images\/(?:01-before|02-after|03-ai-off|04-ai-on|05-claude-ai-off|06-claude-ai-on)\.png$)/.test(n)))
  assert.ok(names.every(n => !n.includes('node_modules') && !n.startsWith('ssh-trace/dist/') && !n.startsWith('ssh-trace/.git/')))
  assert.deepEqual(names.filter(n => n.startsWith('ssh-trace/docs/')).sort(), [
    'ssh-trace/docs/images/01-before.png', 'ssh-trace/docs/images/02-after.png',
    'ssh-trace/docs/images/03-ai-off.png', 'ssh-trace/docs/images/04-ai-on.png',
    'ssh-trace/docs/images/05-claude-ai-off.png', 'ssh-trace/docs/images/06-claude-ai-on.png',
  ])
  for (const zipName of fs.readdirSync(out).filter(n => n.endsWith('.zip'))) {
    const files = readZip(fs.readFileSync(path.join(out, zipName)))
    for (const [name, data] of files) {
      assert.doesNotMatch(name, /\.(?:tmp|log)$|(?:^|\/)node_modules\/|(?:^|\/)\.git\/|(?:^|\/)dist\//, `${zipName}: ${name}`)
      assert.doesNotMatch(data.toString('utf8'), new RegExp(marker), `${zipName}: ${name}`)
    }
  }
})
