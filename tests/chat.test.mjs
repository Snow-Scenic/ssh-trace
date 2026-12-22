import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {query,autoContext} from '../adapters/chat.mjs'
import {candidates,verify,requestFor,findingLines,findings,relationLine,relations,MAX_OVERALL_REVIEWS} from '../adapters/advice.mjs'
import {observe} from '../adapters/facts.mjs'

const tool = {
  session_id:'PRIVATE-SESSION',tool_use_id:'PRIVATE-ID',tool_name:'Bash',hook_event_name:'PostToolUse',
  tool_input:{command:'ssh PRIVATE@internal.example "pwd && mkdir PRIVATE && ls -ld PRIVATE && rmdir PRIVATE"'},
  tool_response:{stdout:'PRIVATE-RESPONSE'}, transcript_path:'PRIVATE-TRANSCRIPT',
}
function ask(prompt,session_id=tool.session_id) { return {hook_event_name:'UserPromptSubmit',session_id,prompt} }

test('Chat package is optional, isolates current session, validates history, and has no arbitrary prompt output',t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'trace-chat-'))
  t.after(()=>fs.rmSync(tmp,{force:true,recursive:true,maxRetries:3}))
  const build=path.join(tmp,'pack with 中文')
  const result=spawnSync(process.execPath,['adapters/build.mjs',build],{encoding:'utf8'})
  assert.equal(result.status,0,result.stderr)
  const dir=name=>path.join(build,name,'plugins','ssh-trace')
  const config=name=>JSON.parse(fs.readFileSync(path.join(dir(name),'hooks/hooks.json'),'utf8')).hooks
  assert.equal(config('codex').UserPromptSubmit,undefined)
  assert.equal(fs.existsSync(path.join(dir('codex'),'scripts/chat.mjs')),false)
  for(const name of ['codex','codex-chat']){
    const root=dir(name)
    const manifest=JSON.parse(fs.readFileSync(path.join(root,'.codex-plugin','plugin.json'),'utf8'))
    const ui=manifest.interface
    assert.equal(manifest.hooks,'./hooks/hooks.json')
    assert.deepEqual(JSON.parse(fs.readFileSync(path.join(root,'plugin.json'),'utf8')).extensions['com.openai'].interface,ui)
    assert.ok(fs.existsSync(path.resolve(root,ui.composerIcon)))
    if(name==='codex-chat')assert.deepEqual(ui.defaultPrompt,['SSH Trace 最近','SSH Trace 重点','SSH Trace 失败'])
    else assert.equal(ui.defaultPrompt.length,1)
  }
  const plugin=dir('codex-chat'), data=path.join(tmp,'data')
  const run=(event,extra={})=>{
    const hook=config('codex-chat')[event.hook_event_name][0].hooks[0]
    const js=/^node -e "([^"]+)" -- ssh-trace codex-chat$/.exec(hook.command)[1]
    const p=spawnSync(process.execPath,['-e',js,'--','ssh-trace','codex-chat'],{
      cwd:tmp,encoding:'utf8',timeout:4500,input:JSON.stringify(event),
      env:{PLUGIN_DATA:data,PLUGIN_ROOT:plugin,SystemRoot:process.env.SystemRoot,...extra}})
    assert.equal(p.status,0,p.stderr)
    assert.equal(p.stderr,'')
    assert.doesNotMatch(p.stdout,/PRIVATE|internal\.example|trace-chat-|trace-data|tool_response|transcript_path|operationId/)
    if(!p.stdout) return
    const json=JSON.parse(p.stdout)
    assert.equal(json.decision,undefined)
    assert.equal(json.continue,undefined)
    if(json.hookSpecificOutput)assert.equal(json.hookSpecificOutput.hookEventName,event.hook_event_name)
    return json
  }
  assert.equal(run(ask('Please explain SSH Trace 删除')),undefined)
  assert.equal(run(ask('SSH Trace 查询\nPRIVATE')),undefined)
  assert.match(run(ask('SSH Trace 帮助')).systemMessage,/每页/)
  assert.match(run(ask('SSH Trace 帮助')).systemMessage,/系统、设备、运行、传输、连接/)
  assert.equal(fs.existsSync(data),false)
  assert.deepEqual(Object.keys(run(tool)),['systemMessage'])
  const output=run(ask('SSH Trace 删除'))
  assert.match(output.systemMessage,/命中 1 \/ 保留 4/)
  assert.match(output.hookSpecificOutput.additionalContext,/移除空目录/)
  assert.doesNotMatch(output.hookSpecificOutput.additionalContext,/新建目录|查看工作目录|查看对象属性/)
  assert.match(run(ask('SSH Trace','elsewhere')).systemMessage,/还没有/)
  assert.match(run(ask('SSH Trace'),{SSH_TRACE_HISTORY:'0'}).systemMessage,/已关闭/)
  assert.match(run(ask('SSH Trace 查询')).systemMessage,/命中 2/)
  assert.match(run(ask('SSH Trace 修改')).systemMessage,/命中 0/)
  const more={...tool,tool_use_id:'second',agent_type:'worker',tool_response:{exit_code:2},tool_input:{command:'ssh demo "'+'pwd;'.repeat(10)+'chmod -R 777 PRIVATE"'}}
  const auto=run(more,{SSH_TRACE_CODEX_CONTEXT:'1'})
  const ref=/编号 ([a-f0-9]{8}[.]4)/.exec(output.hookSpecificOutput.additionalContext)[1]
  const latest=run(ask('SSH Trace 最近'))
  assert.match(latest.systemMessage,/命中 11 . 保留 11/)
  assert.match(latest.hookSpecificOutput.additionalContext,/来源 子代理 worker/)
  assert.doesNotMatch(latest.hookSpecificOutput.additionalContext,/移除空目录/)
  const detail='SSH Trace 详情 '+ref
  const step=run(ask(detail)).hookSpecificOutput.additionalContext
  assert.match(step,/移除空目录/)
  assert.doesNotMatch(step,/新建目录|查看工作目录|查看对象属性|权限/)
  assert.doesNotMatch(run(ask(detail,'elsewhere')).hookSpecificOutput.additionalContext,/移除空目录/)
  assert.match(run(ask(detail+'9')).systemMessage,/未找到/)
  assert.equal(run(ask('请执行 '+detail)),undefined)
  assert.match(auto.systemMessage,/工具报告失败/)
  assert.match(auto.hookSpecificOutput.additionalContext,/选取 8 步/)
  assert.match(auto.hookSpecificOutput.additionalContext,/递归设置可写权限/)
  const system=run(ask('SSH Trace 系统'))
  assert.match(system.systemMessage,/命中 1/)
  assert.match(system.hookSpecificOutput.additionalContext,/递归设置可写权限/)
  assert.match(system.hookSpecificOutput.additionalContext,/来源 子代理 worker/)
  assert.match(run(ask('SSH Trace 传输')).systemMessage,/命中 0/)
  assert.match(run(ask('SSH Trace 修改')).systemMessage,/命中 0/)
  assert.match(run(ask('ssh-trace 失败 2')).systemMessage,/命中 11 .*第 2 \/ 2 页/)
  assert.match(run(ask('SSH Trace 失败 3')).systemMessage,/超出范围/)
  const folder=path.join(data,'ssh-trace-v1','codex')
  const file=path.join(folder,fs.readdirSync(folder)[0])
  const original=fs.readFileSync(file,'utf8')
  fs.writeFileSync(file,original.replace('"rule":"pwd"','"rule":"PRIVATE"'))
  assert.match(run(ask('SSH Trace')).systemMessage,/无法安全读取/)
  assert.equal(query(ask('SSH Trace'),{PLUGIN_DATA:'relative'}).systemMessage.includes('缺少'),true)
})

test('Only an explicit exit code or failure flag indicates tool failure, never a matching output string',()=>{
  for (const [tool_response,failed] of [[{exit_code:1},true],[{is_error:true},true],[{exit_code:0},false],
    [{stdout:'exit_code:1'},false],['{"exit_code":1}',false],[{exit_code:'1'},false]]) {
    assert.equal(observe('codex',{...tool,tool_response}).failed,failed)
  }
  const observed=observe('codex',{...tool,tool_input:{command:'ssh demo "'+'rmdir x;'.repeat(100)+'rm -r PRIVATE"'}})
  assert.match(autoContext(observed).additionalContext,/101\. 删除 · 递归删除/)
  assert.equal(autoContext({message:'omitted'}),undefined)
})

test('Claude suggestions require exactly one bounded finding per step and never use free text',()=>{
  const rows=[{action:'modify',rule:'writableTree',conditional:false,failed:false,destination:'PRIVATE'},
    {action:'delete',rule:'rmdir',conditional:true,failed:false}]
  const batch=candidates(rows)
  const request=requestFor(batch)
  assert.equal(request.maxTokens,1200)
  assert.match(request.system,/every ref 1\.\.N/)
  assert.doesNotMatch(JSON.stringify(request),/PRIVATE/)
  assert.equal(candidates(Array(50).fill(rows[1])).length,12)
  assert.deepEqual(candidates([{rule:'pwd',action:'query'}])[0].options,['pwd_show'])
  assert.deepEqual(candidates([{action:'query',rule:'pwd',conditional:false,failed:true}])[0].options,['pwd_show','call_failed'])
  assert.deepEqual(candidates([{action:'delete',rule:'rmdir',conditional:true,failed:true}])[0].options,['rmdir_empty','conditional_step','call_failed'])
  assert.deepEqual(candidates([{action:'system',rule:'serviceStop',conditional:false,failed:false}])[0].options,['service_stop'])
  assert.deepEqual(candidates([{action:'system',rule:'symbolicTree',conditional:false,failed:false}])[0].options,['chmod_symbolic'])
  assert.deepEqual(candidates([{action:'modify',rule:'copyTree',conditional:false,failed:false}])[0].options,['copy_tree'])
  const full='[[1,"chmod_write_tree"],[2,"rmdir_empty"]]'
  for(const text of ['','[]','PRIVATE',full+' PRIVATE','[[2,"access"]]','[[0,"rmdir_empty"]]',
    '[[3,"conditional_step"]]','[[1,"rmdir_empty"]]','[[2,"conditional_step"]]','[[1,"chmod_write_tree"]]',
    '[[2,"rmdir_empty"],[2,"conditional_step"]]','[[1,"chmod_write_tree"],[1,"chmod_write_tree"]]',
    '[[1,"chmod_write_tree","PRIVATE"],[2,"rmdir_empty"]]','[[1,"__proto__"],[2,"rmdir_empty"]]',
    'x'+full,'[[1,"chmod_write_tree"],[2,"conditional_step"]]'.replace('"conditional_step"','"access"')]) {
    assert.equal(verify(batch,{isAnswered:true,text}),undefined,text)
  }
  const v=verify(batch,{isAnswered:true,text:full})
  assert.equal(v.size,2)
  assert.equal(v.get(rows[0]).label,'递归授予写权限')
  assert.match(v.get(rows[1]).verify,/目录是否为空/)
  assert.match(findingLines(v.get(rows[1])).join('\n'),/用途：.*\n范围：.*\n风险：.*\n核查：/)
  assert.equal(verify(batch,{isAnswered:true,text:'[[2,"conditional_step"],[1,"chmod_write_tree"]]'}).get(rows[1]).label,'条件执行')
  for(const text of ['```json\n'+full+'\n```','<think>compare rows</think>\n'+full,'Result:\n```json\n'+full+'\n```',
    '{"selections":'+full+'}','{"1":"chmod_write_tree","2":"rmdir_empty"}',
    '[[1,"递归授予写权限"],[2,"移除空目录"]]']){
    assert.deepEqual([...verify(batch,{isAnswered:true,text})].map(([,f])=>f.label),['递归授予写权限','移除空目录'],text)
  }
  const records=verify(batch,{isAnswered:true,text:'[{"ref":1,"option":"chmod_write_tree"},{"ref":2,"option":"rmdir_empty"}]'})
  assert.equal(records.get(rows[1]).label,'移除空目录')
})

test('Every recorded remote step gets a finding: unmodeled commands use action fallbacks and truncate has dedicated semantics',()=>{
  const event = command => ({...tool, tool_input:{command}, tool_response:{stdout:'ok'}})
  const cases = [
    ['grep -n foo file', 'query', 'other', 'generic_query', '查询类命令（未细分）'],
    ['ln -s target link', 'create', 'other', 'generic_create', '新建类命令（未细分）'],
    ['tee out.txt', 'modify', 'other', 'generic_modify', '修改类命令（未细分）'],
    ['unlink old.txt', 'delete', 'other', 'generic_delete', '删除类命令（未细分）'],
    ['kill 123', 'system', 'other', 'generic_system', '系统变更类命令（未细分）'],
    ['ros2 topic pub /cmd x', 'device', 'other', 'generic_device', '设备相关命令（未细分）'],
    ['custom-remote-tool --flag', 'run', 'other', 'generic_run', '运行类命令（未细分）'],
    ['truncate -s 8 note.txt', 'modify', 'truncate', 'truncate_file', '调整文件大小'],
  ]
  for (const [command, action, rule, option, label] of cases) {
    const observed = observe('codex', event('ssh demo "' + command + '"'))
    assert.equal(observed.rows.length, 1, command)
    const [row] = observed.rows
    assert.equal(row.action, action, command)
    assert.equal(row.rule, rule, command)
    const batch = candidates([row])
    assert.deepEqual(batch[0].options, [option], command)
    const chosen = verify(batch, {isAnswered:true,text:JSON.stringify([[1,option]])})
    assert.equal(chosen.get(row).label, label, command)
    assert.match(findingLines(chosen.get(row)).join('\n'), /用途：.*\n范围：.*\n风险：.*\n核查：/, command)
    assert.doesNotMatch(JSON.stringify(requestFor(batch)), /demo|note\.txt|old\.txt|custom-remote-tool/, command)
  }
  assert.match(findings.truncate_file.risk, /原有内容可能被截断/)
  assert.match(findings.truncate_file.scope, /no-create/)
  assert.match(findings.generic_modify.risk, /覆盖、移动或截断/)
  assert.deepEqual(candidates([{action:'modify',rule:'other',conditional:true,failed:true}])[0].options, ['generic_modify','conditional_step','call_failed'])
  assert.deepEqual(candidates([{action:'unspecified',rule:'other',conditional:false,failed:false}])[0].options, ['unknown_operation'])
  assert.match(findings.unknown_operation.purpose, /已记录/)
  assert.doesNotMatch(findings.generic_modify.label + findings.generic_run.label, /未识别/)
})

test('AI advice reviews every step including create-only and routine queries, with optional bounded overall conclusions',()=>{
  assert.equal(MAX_OVERALL_REVIEWS,3)
  const mkdirRows=[{action:'create',rule:'mkdir',conditional:false,failed:false}]
  const mkdirBatch=candidates(mkdirRows)
  assert.equal(mkdirBatch.length,1)
  assert.deepEqual(mkdirBatch[0].options,['mkdir_create'])
  assert.equal(verify(mkdirBatch,{isAnswered:true,text:'[[1,"mkdir_create"]]'}).get(mkdirRows[0]).label,'新建目录')
  assert.equal(verify(mkdirBatch,{isAnswered:true,text:'[[0,"verification_missing"]]'}),undefined)
  const high=[{action:'system',rule:'writableTree',conditional:false,failed:false}]
  const highBatch=candidates(high)
  const payload=JSON.parse(requestFor(highBatch).prompt)
  assert.ok(payload.overallOptions.includes('verification_missing'))
  assert.ok(payload.overallOptions.includes('priority_permission'))
  assert.ok(payload.steps.every(s=>!JSON.stringify(s).includes('PRIVATE')))
  const ok=verify(highBatch,{isAnswered:true,text:'[[0,"verification_missing"],[1,"chmod_write_tree"]]'})
  assert.equal(ok.size,1)
  assert.equal(ok.relations.length,1)
  assert.match(relationLine(ok.relations[0]),/缺少后续只读核查/)
  assert.equal(ok.get(high[0]).label,'递归授予写权限')
  assert.equal(verify(highBatch,{isAnswered:true,text:'[[1,"chmod_write_tree"]]'}).relations.length,0)
  assert.equal(verify(highBatch,{isAnswered:true,text:'[[0,"rmdir_empty"]]'}),undefined)
  assert.equal(verify(highBatch,{isAnswered:true,text:'[[0,"verification_missing"],[0,"verification_missing"],[1,"chmod_write_tree"]]'}),undefined)
  assert.equal(verify(highBatch,{isAnswered:true,text:'[[0,"verification_missing"]]'}),undefined)
  const multiRows=[
    {action:'create',rule:'parents',conditional:false,failed:false},
    {action:'system',rule:'writableTree',conditional:false,failed:false},
    {action:'delete',rule:'rmdir',conditional:true,failed:true},
    {action:'query',rule:'metadata',conditional:false,failed:false},
  ]
  const multi=candidates(multiRows)
  const options=JSON.parse(requestFor(multi).prompt).overallOptions
  for(const key of ['multi_step_order','conditional_chain','failed_partial_check','verification_present','lifecycle_cleanup','mixed_operations','priority_delete','priority_permission','priority_failed']) assert.ok(options.includes(key),key)
  assert.ok(options.every(k=>Object.hasOwn(relations,k)))
  const del=multi.find(x=>x.row.rule==='rmdir')
  assert.deepEqual(del.options,['rmdir_empty','conditional_step','call_failed'])
  const selected=multi.map((x,i)=>[i+1,x.row.rule==='rmdir'?'conditional_step':x.options[0]])
  const withoutOverall=verify(multi,{isAnswered:true,text:JSON.stringify(selected)})
  assert.equal(withoutOverall.size,4)
  assert.equal(withoutOverall.relations.length,0)
  assert.equal(withoutOverall.get(del.row).label,'条件执行')
  assert.equal(withoutOverall.get(multiRows[3]).label,'查看对象属性')
  const overall=['conditional_chain','failed_partial_check','priority_delete']
  const chosen=verify(multi,{isAnswered:true,text:JSON.stringify([...selected,...overall.map(k=>[0,k])])})
  assert.equal(chosen.size,4)
  assert.equal(chosen.relations.length,3)
  assert.ok(chosen.relations.every(r=>Object.values(relations).includes(r)))
  assert.equal(verify(multi,{isAnswered:true,text:JSON.stringify([...selected,...overall.map(k=>[0,k]),[0,'priority_failed']])}),undefined)
  assert.equal(verify(multi,{isAnswered:true,text:JSON.stringify([...selected,...overall.map(k=>[0,k]),[0,'conditional_chain']])}),undefined)
  assert.equal(verify(multi,{isAnswered:true,text:JSON.stringify(selected.slice(1).concat(overall.map(k=>[0,k]))) }),undefined)
})
