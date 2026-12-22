import assert from 'node:assert/strict'
import { test } from 'node:test'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { classifyCommand, extractSshRemoteCommands, splitVisibleOperations, FOCUS_ACTIONS } from '../lib/policy.js'
import { isFocusRecord } from '../lib/service.js'
import { observe, isFocusRow, rules } from '../adapters/facts.mjs'
import { findings } from '../adapters/advice.mjs'
import { saveHistory } from '../adapters/history.mjs'
import { query } from '../adapters/chat.mjs'

const four = 'ssh demo@host.example "pwd; mkdir trace_demo; ls -ld trace_demo; rmdir trace_demo"'
const bashEvent = (command, id = 'call-1', response = { stdout: 'PRIVATE-OUTPUT' }) => ({
  hook_event_name: 'PostToolUse', tool_name: 'Bash', session_id: 'SESSION-PRIVATE', tool_use_id: id,
  tool_input: { command }, tool_response: response, transcript_path: 'PRIVATE-TRANSCRIPT',
})

function dshSteps(command) {
  const steps = []
  for (const part of extractSshRemoteCommands(command)) {
    if (!part.remote) continue
    for (const step of splitVisibleOperations(part.remote)) {
      const c = classifyCommand(step.text)
      steps.push({ action: c.primary, tags: c.tags, conditional: step.conditional })
    }
  }
  return steps
}

test('Synthetic four-step call: DSH, Codex and Claude agree on steps, order, focus, numbering and privacy', async t => {
  const dsh = dshSteps(four)
  assert.deepEqual(dsh.map(s => s.action), ['query', 'create', 'query', 'delete'])
  assert.deepEqual(dsh.map(s => isFocusRecord({ tags: s.tags })), [false, false, false, true])

  for (const host of ['codex', 'claude']) {
    const facts = observe(host, bashEvent(four))
    assert.equal(facts.failed, false)
    assert.deepEqual(facts.rows.map(r => r.seq), [1, 2, 3, 4])
    assert.deepEqual(facts.rows.map(r => r.action), ['query', 'create', 'query', 'delete'])
    assert.deepEqual(facts.rows.map(r => r.rule), ['pwd', 'mkdir', 'metadata', 'rmdir'])
    assert.deepEqual(facts.rows.map(r => r.conditional), [false, false, false, false])
    assert.deepEqual(facts.rows.filter(isFocusRow).map(r => r.seq), [4])
  }

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssh-trace-accept-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }))
  const env = { PLUGIN_DATA: dir }
  await saveHistory('codex', bashEvent(four), observe('codex', bashEvent(four)), env)
  const ask = prompt => ({ hook_event_name: 'UserPromptSubmit', session_id: 'SESSION-PRIVATE', prompt })
  const focus = query(ask('SSH Trace 重点'), env)
  assert.match(focus.systemMessage, /命中 1 \/ 保留 4 步/)
  assert.match(focus.hookSpecificOutput.additionalContext, /4\. 删除 · 移除空目录/)
  assert.doesNotMatch(focus.hookSpecificOutput.additionalContext, /新建目录|查看工作目录|查看对象属性/)
  const ref = /编号 ([a-f0-9]{8})\.4/.exec(focus.hookSpecificOutput.additionalContext)
  assert.ok(ref, 'step keeps its short call ref and sequence number')
  const detail = query(ask('SSH Trace 详情 ' + ref[1] + '.4'), env)
  assert.match(detail.hookSpecificOutput.additionalContext, /移除空目录/)
  assert.doesNotMatch(JSON.stringify([focus, detail]), /demo@host\.example|trace_demo|PRIVATE|SESSION-PRIVATE/)

  const folder = path.join(dir, 'ssh-trace-v1', 'codex')
  const html = fs.readFileSync(path.join(folder, fs.readdirSync(folder)[0]), 'utf8')
  assert.doesNotMatch(html, /demo@host\.example|trace_demo|PRIVATE|SESSION-PRIVATE/)
  const data = JSON.parse(html.split('id="trace-data">')[1].split('</script>')[0])
  assert.deepEqual(data.focusActions, [...FOCUS_ACTIONS])
  const call = data.calls[0]
  assert.equal(call.rows.filter(r => data.focusActions.includes(r.action) || call.failed).length, 1)
})

test('Shared focus contract: permissions, transfers, failures and routine queries agree across hosts', () => {
  assert.deepEqual([...FOCUS_ACTIONS], ['delete', 'modify', 'system', 'device', 'transfer'])
  const compare = (command, failed = false) => {
    const dsh = isFocusRecord({ tags: classifyCommand(command).tags, phase: failed ? 'failed' : 'completed' })
    const event = bashEvent('ssh demo@host.example "' + command + '"', 'call-x', failed ? { exit_code: 1 } : { stdout: 'ok' })
    const observed = observe('codex', event)
    assert.equal(observed.failed, failed)
    return { dsh, adapter: observed.rows.map(r => isFocusRow({ ...r, failed: observed.failed })), rows: observed.rows }
  }
  for (const command of ['chmod -R 700 project', 'chmod -R 777 project']) {
    const r = compare(command)
    assert.equal(r.dsh, true, command)
    assert.deepEqual(r.adapter, [true], command)
    assert.equal(r.rows[0].action, 'system')
  }
  assert.equal(compare('chmod -R 700 project').rows[0].rule, 'ownerTree')
  assert.equal(compare('chmod -R 777 project').rows[0].rule, 'writableTree')
  for (const command of ['chmod 755 file', 'rm -rf build', 'systemctl restart nginx', 'rmdir empty']) {
    const r = compare(command)
    assert.equal(r.dsh, true, command)
    assert.deepEqual(r.adapter, [true], command)
  }
  for (const command of ['ls -la', 'python build.py', 'mkdir fresh']) {
    const r = compare(command)
    assert.equal(r.dsh, false, command)
    assert.deepEqual(r.adapter, [false], command)
  }
  const failed = compare('pwd; ls -la', true)
  assert.equal(failed.dsh, true)
  assert.deepEqual(failed.adapter, [true, true])

  const scp = observe('codex', bashEvent('scp -P 2222 doc.md demo@a.example:/tmp/doc.md'))
  assert.deepEqual(scp.rows.map(r => r.action), ['transfer'])
  assert.deepEqual(scp.rows.map(isFocusRow), [true])
  assert.equal(isFocusRecord({ tags: classifyCommand('scp -P 2222 doc.md demo@a.example:/tmp/doc.md').tags }), true)
  const sftp = observe('codex', bashEvent('sftp demo@b.example'))
  assert.deepEqual(sftp.rows.map(r => r.action), ['connect'])
  assert.deepEqual(sftp.rows.map(isFocusRow), [false])
  assert.equal(isFocusRecord({ tags: classifyCommand('sftp demo@b.example').tags }), false)

  const claudeFailed = observe('claude', {
    hook_event_name: 'PostToolUseFailure', tool_name: 'PowerShell',
    tool_input: { command: 'ssh.exe demo@host.example "ls -la"' },
  })
  assert.equal(claudeFailed.failed, true)
  assert.deepEqual(claudeFailed.rows.map(r => isFocusRow({ ...r, failed: claudeFailed.failed })), [true])
})

test('Adapter rules stay aligned with the shared command model for services, symbolic chmod and file operations', () => {
  const cases = [
    ['systemctl status nginx', 'serviceStatus', 'query', false],
    ['systemctl is-active nginx', 'serviceStatus', 'query', false],
    ['systemctl restart nginx', 'restart', 'system', true],
    ['systemctl try-restart nginx', 'restart', 'system', true],
    ['systemctl reload-or-restart nginx', 'restart', 'system', true],
    ['systemctl start nginx', 'serviceStart', 'system', true],
    ['systemctl stop nginx', 'serviceStop', 'system', true],
    ['systemctl reload nginx', 'serviceReload', 'system', true],
    ['systemctl enable nginx', 'serviceEnableBoot', 'system', true],
    ['systemctl disable nginx', 'serviceDisableBoot', 'system', true],
    ['systemctl enable --now nginx', 'serviceEnableNow', 'system', true],
    ['systemctl disable --now nginx', 'serviceDisableNow', 'system', true],
    ['systemctl --now disable nginx', 'serviceDisableNow', 'system', true],
    ['systemctl daemon-reload', 'daemonReload', 'system', true],
    ['chmod 755 file', 'chmod', 'system', true],
    ['chmod -R 755 dir', 'subtree', 'system', true],
    ['chmod -R 700 dir', 'ownerTree', 'system', true],
    ['chmod 777 file', 'writable', 'system', true],
    ['chmod -R 777 dir', 'writableTree', 'system', true],
    ['chmod g+w file', 'symbolicMode', 'system', true],
    ['chmod -R g+w dir', 'symbolicTree', 'system', true],
    ['chmod u+x script.sh', 'ownerExec', 'system', true],
    ['chmod -R u+x scripts', 'ownerExecTree', 'system', true],
    ['chmod go-w file', 'groupUnwrite', 'system', true],
    ['chmod -R go-w shared', 'groupUnwriteTree', 'system', true],
    ['chmod --reference=a b', 'referenceMode', 'system', true],
    ['chmod -R --reference=a b', 'referenceTree', 'system', true],
    ['touch note.md', 'touch', 'create', false],
    ['cp a.txt b.txt', 'copy', 'modify', true],
    ['cp -r a b', 'copyTree', 'modify', true],
    ['mv a.txt b.txt', 'move', 'modify', true],
    ['chown user file', 'chown', 'system', true],
    ['chown -R user dir', 'chownTree', 'system', true],
    ['ls -lR dir', 'listingTree', 'query', false],
    ['ls -laR dir', 'hiddenTree', 'query', false],
  ]
  for (const [command, rule, action, focus] of cases) {
    const dsh = classifyCommand(command)
    const rows = observe('codex', bashEvent('ssh demo@host.example "' + command + '"')).rows
    assert.equal(rows.length, 1, command)
    assert.equal(rows[0].rule, rule, command)
    assert.equal(rows[0].action, action, command)
    assert.equal(rows[0].action, dsh.primary, command)
    const failed = isFocusRow({ ...rows[0], failed: false })
    assert.equal(failed, focus, command)
    assert.equal(isFocusRecord({ tags: dsh.tags }), focus, command)
  }
  // Every rule outside the routine read-only set has a fixed AI semantic finding for Claude review.
  const routine = new Set(['pwd', 'metadata', 'listing', 'listingTree', 'sshVersion', 'sshQuery', 'sshConfig'])
  for (const key of Object.keys(rules)) {
    if (!routine.has(key)) assert.ok(Object.values(findings).some(f => f.rules?.includes(key)), key)
  }
})
