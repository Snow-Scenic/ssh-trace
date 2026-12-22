import assert from 'node:assert/strict'
import { test } from 'node:test'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { observe } from '../adapters/facts.mjs'

test('Built Codex and Claude hooks use the packaged policy, isolated paths and only fixed messages', t => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ssh-trace-preview-'))
  t.after(() => {
    if (path.dirname(tmp) === path.resolve(os.tmpdir()) && path.basename(tmp).startsWith('ssh-trace-preview-')) {
      fs.rmSync(tmp, { recursive:true, force:true })
    }
  })
  const output = path.join(tmp,'隔离 preview')
  const build = spawnSync(process.execPath,['adapters/build.mjs',output],{encoding:'utf8'})
  assert.equal(build.status,0,build.stderr)
  const read = file => JSON.parse(fs.readFileSync(path.join(output,file),'utf8'))
  const source = read('codex/.agents/plugins/marketplace.json').plugins[0].source.path
  const codex = path.join('codex',source)
  const claude = 'claude/ssh-trace'
  const manifest = read(path.join(codex,'.codex-plugin/plugin.json'))
  const legacy = read(path.join(codex,'plugin.json'))
  assert.equal(manifest.hooks,'./hooks/hooks.json')
  assert.equal(manifest.skills,'./skills/')
  assert.deepEqual(legacy.extensions['com.openai'].interface,manifest.interface)
  assert.equal(legacy.extensions['com.openai'].hooks,manifest.hooks)
  const openai = read(path.join(codex,manifest.hooks)).hooks
  const marketplace = read('claude/.claude-plugin/marketplace.json')
  assert.equal(marketplace.plugins[0].source,'./ssh-trace')
  assert.equal(marketplace.plugins[0].version,manifest.version)
  const claudeMeta = read(claude+'/.claude-plugin/plugin.json')
  assert.equal(claudeMeta.version,manifest.version)
  assert.deepEqual(claudeMeta.network.hosts,[])
  assert.deepEqual(read(claude+'/hooks/hooks.json').modules,['./register.js'])
  for(const file of ['hooks/register.js',claudeMeta.types,'.claude-plugin/icon.png']){
    assert.ok(fs.statSync(path.join(output,claude,file)).size>0)
  }
  // Claude mod sandbox only permits relative imports and "claude-code"; hook code must not pull Node built-ins.
  for(const file of ['hooks/register.js','scripts/facts.mjs','scripts/advice.mjs','scripts/claude-history.mjs']){
    assert.doesNotMatch(fs.readFileSync(path.join(output,claude,file),'utf8'),/from ['"]node:/,file)
  }
  const anthropic = read(claude+'/hooks/hooks.json').hooks
  assert.equal(read(claude+'/.claude-plugin/plugin.json').hooks,undefined)
  assert.deepEqual(Object.keys(openai),['PostToolUse'])
  assert.deepEqual(Object.keys(anthropic),['PostToolUse','PostToolUseFailure'])
  for(const host of [codex,claude]){
    const skill=fs.readFileSync(path.join(output,host,'skills/ssh-trace-review/SKILL.md'),'utf8')
    assert.match(skill,/name: ssh-trace-review/)
    if(host===claude)assert.match(skill,/disable-model-invocation: true/)
    else assert.match(fs.readFileSync(path.join(output,host,'skills/ssh-trace-review/agents/openai.yaml'),'utf8'),/allow_implicit_invocation: false/)
  }
  const input = {hook_event_name:'PostToolUse',tool_name:'Bash',session_id:'PRIVATE-ID',tool_use_id:'PRIVATE-CALL',
    tool_input:{command:'ssh hidden@host.example "pwd; mkdir demo; ls -ld demo; rmdir demo"'},
    tool_response:{stdout:'PRIVATE-RESPONSE'},transcript_path:'never-read'}
  function run(host, event, stdin=JSON.stringify(event), extra={}) {
    const config = host===codex ? openai : anthropic
    const rule = config[event.hook_event_name][0]
    assert.ok(new RegExp(rule.matcher).test(event.tool_name))
    const action=rule.hooks[0], plugin=path.join(output,host)
    assert.equal(action.type,'command')
    // Only run the fixed hook supplied by this package. The observed command is data on stdin.
    const args=host===codex ? ['-e', /^node -e "([^"]+)" -- ssh-trace codex$/.exec(action.command)[1], '--','ssh-trace','codex']
      : action.args.map(a=>a.replace('${CLAUDE_PLUGIN_ROOT}',plugin))
    const res=spawnSync(process.execPath,args,{cwd:tmp,input:stdin,encoding:'utf8',timeout:4500,
      env:{...extra,PLUGIN_ROOT:plugin,CLAUDE_PLUGIN_ROOT:plugin,PLUGIN_DATA:tmp,CLAUDE_PLUGIN_DATA:tmp,SystemRoot:process.env.SystemRoot}})
    assert.equal(res.status,0,res.stderr)
    assert.equal(res.stderr,'')
    if(!res.stdout)return ''
    const result=JSON.parse(res.stdout)
    assert.deepEqual(Object.keys(result),['systemMessage'])
    assert.doesNotMatch(result.systemMessage,/PRIVATE|hidden|host\.example|demo|pwd|mkdir|rmdir/)
    return result.systemMessage
  }
  for(const host of [codex,claude]){
    assert.match(run(host,{...input,tool_use_id:null}),/未保存/)
    if(host===claude)assert.equal(run(host,input),'')
    assert.match(run(host,input,undefined,{SSH_TRACE_CLAUDE_NOTICES:'1'}),/查询 → 新建 → 查询 → 删除/)
    assert.equal(run(host,{...input,tool_input:{command:'echo ssh hidden@host.example'}}),'')
    assert.equal(run(host,input,'{malformed'),'')
    assert.match(run(host,{...input,tool_input:{command:'ssh hidden@host.example "cat <<EOF\nPRIVATE\nEOF"'}}),/省略/)
    assert.equal(run(host,input,'x'.repeat(1024*1024+1)),'')
  }
  for(const name of ['codex','claude']){
    const dir=path.join(tmp,'ssh-trace-v1',name)
    const files=fs.readdirSync(dir)
    assert.equal(files.length,1)
    const report=fs.readFileSync(path.join(dir,files[0]),'utf8')
    assert.doesNotMatch(report,/PRIVATE|host\.example|never-read/)
    assert.equal(JSON.parse(report.split('id="trace-data">')[1].split('</script>')[0]).calls[0].total,4)
  }
  assert.match(run(claude,{...input,tool_use_id:'failed',tool_name:'PowerShell',hook_event_name:'PostToolUseFailure'}),/工具报告失败/)

  // Codex subagent attribution: fixed type label, or session-scoped HMAC short id; raw agent ids/session ids never saved.
  const codexReport = () => {
    const dir = path.join(tmp,'ssh-trace-v1','codex')
    return fs.readFileSync(path.join(dir,fs.readdirSync(dir)[0]),'utf8')
  }
  assert.match(run(codex,{...input,tool_use_id:'sub-1',agent_type:'worker',tool_input:{command:'ssh hidden@host.example "pwd; rmdir demo"'}}),/查询 → 删除/)
  const withAgent = JSON.parse(codexReport().split('id="trace-data">')[1].split('</script>')[0])
  assert.equal(withAgent.calls.find(c => c.agent === 'worker')?.agent,'worker')
  assert.match(run(codex,{...input,tool_use_id:'sub-2',agent_type:'PRIVATE AGENT',agent_id:'PRIVATE-AGENT-ID',tool_input:{command:'ssh hidden@host.example "pwd"'}}),/可见 1 步：查询/)
  const report = codexReport()
  assert.doesNotMatch(report,/PRIVATE/)
  const hashed = JSON.parse(report.split('id="trace-data">')[1].split('</script>')[0])
  assert.match(hashed.calls.find(c => c.agent?.startsWith('sub-'))?.agent || '',/^sub-[0-9a-f]{6}$/)
  assert.match(run(codex,{...input,tool_use_id:'sub-3',parent_tool_use_id:'parent-call',tool_input:{command:'ssh hidden@host.example "pwd"'}}),/可见 1 步：查询/)
  const parent = JSON.parse(codexReport().split('id="trace-data">')[1].split('</script>')[0])
  assert.equal(parent.calls.filter(c => c.agent === 'sub').length,1)

  // Codex shell tool name and payload shapes vary across releases. Only structured events trigger analysis.
  assert.equal(new RegExp(openai.PostToolUse[0].matcher).test('apply_patch'),false)
  assert.equal(new RegExp(openai.PostToolUse[0].matcher).test('exec'),false)
  for (const toolName of ['shell','shell_command','exec_command','local_shell']) {
    assert.ok(new RegExp(openai.PostToolUse[0].matcher).test(toolName))
  }
  const codexEvent = (toolName, tool_input, tool_response={stdout:'PRIVATE-RESPONSE'}) =>
    ({...input,tool_name:toolName,tool_use_id:'shape-'+toolName,tool_input,tool_response})
  assert.match(run(codex,codexEvent('exec_command',{cmd:'ssh hidden@host.example "pwd; rmdir demo"'})),/查询 → 删除/)
  assert.match(run(codex,codexEvent('shell',{command:['/bin/bash','-lc','ssh hidden@host.example "pwd; mkdir demo; ls -ld demo; rmdir demo"']})),/查询 → 新建 → 查询 → 删除/)
  assert.match(run(codex,codexEvent('shell_command',{command:['ssh','hidden@host.example','pwd; rmdir demo']})),/查询 → 删除/)
  assert.match(run(codex,codexEvent('local_shell',{input:'ssh hidden@host.example "pwd"'})),/可见 1 步：查询/)
  assert.equal(run(codex,codexEvent('shell',{command:['ssh','hidden@host.example','cat <<EOF\nPRIVATE\nEOF']})).includes('省略'),true)
  assert.match(run(codex,codexEvent('exec_command',{command:'ssh hidden@host.example "pwd; rmdir demo"'},{metadata:{exit_code:3}})),/工具报告失败/)
  assert.match(run(codex,codexEvent('exec_command',{cmd:'ssh hidden@host.example "pwd; rmdir demo"'},{exitCode:1})),/工具报告失败/)
  assert.equal(run(codex,codexEvent('exec_command',{cmd:'ssh hidden@host.example "pwd"'},{exitCode:0,isError:true})).includes('工具报告失败'),true)
  assert.equal(observe('codex',codexEvent('apply_patch',{command:'ssh hidden@host.example pwd'})),undefined)
  assert.equal(observe('codex',codexEvent('exec_command',{command:['echo','ssh','hidden@host.example','pwd']})),undefined)
  assert.equal(observe('claude',codexEvent('exec_command',{cmd:'ssh hidden@host.example pwd'})),undefined)
})

test('Shared UTF-8 counter preserves the old Node byte boundary, including unpaired surrogates',async () => {
  const { utf8Length } = await import('../lib/policy.js')
  for(const s of ['', 'a', '用户', 'é', '🌱', '\ud800', '\udc00', '🌱'.repeat(2048)+'x']){
    assert.equal(utf8Length(s),Buffer.byteLength(s))
  }
})
