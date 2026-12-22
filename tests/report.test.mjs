import test from 'node:test'
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
import {findBrowserEnvironment} from './browser-env.mjs'
import {observe} from '../adapters/facts.mjs'
import {saveHistory} from '../adapters/history.mjs'

const four='pwd && mkdir secret_folder && ls -ld secret_folder && rmdir secret_folder'
function event(id,remote=four,session='secret_session',port=2202){
  return {hook_event_name:'PostToolUse',tool_name:'Bash',session_id:session,tool_use_id:id,
    tool_input:{command:'ssh -p '+port+' secret_user@private.example "' +remote+'"'},
    transcript_path:'never-open',tool_response:{stdout:'private_output'}}
}
function fixture(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ssh-trace-offline-'))
  t.after(()=>{
    if(path.dirname(dir)===path.resolve(os.tmpdir()) && path.basename(dir).startsWith('ssh-trace-offline-')){
      fs.rmSync(dir,{recursive:true,force:true,maxRetries:4,retryDelay:120})
    }
  })
  const env={PLUGIN_DATA:dir,CLAUDE_PLUGIN_DATA:dir}
  const save=(e,host='codex',overrides={})=>saveHistory(host,e,observe(host,e),{...env,...overrides})
  function files(host='codex'){
    const base=path.join(dir,'ssh-trace-v1',host)
    return fs.readdirSync(base).map(f=>path.join(base,f))
  }
  return {dir,save,files}
}
function parse(file){
  const html=fs.readFileSync(file,'utf8')
  assert.doesNotMatch(html,/secret_|private_output|private\.example|never-open|2202|secret-call/)
  return JSON.parse(html.split('id="trace-data">')[1].split('</script>')[0])
}

test('Offline history isolates sessions, host and explicit port, handles concurrent replays, protects command bodies',async t=>{
  const {dir,save,files}=fixture(t)
  await save(event('secret-call'),'codex',{SSH_TRACE_HISTORY:'0'})
  await save(event('secret-call'),'codex',{PLUGIN_DATA:''})
  await save(event('body','cat <<EOF\nsecret_content\nEOF'))
  assert.deepEqual(fs.readdirSync(dir),[])
  await Promise.all(['secret-call','secret-call','two','three'].map(id=>save(event(id))))
  assert.equal(files().length,1)
  const file=files()[0]
  const {calls}=parse(file)
  assert.equal(calls.length,3)
  assert.deepEqual(calls[0].rows.map(x=>x.rule),['pwd','mkdir','metadata','rmdir'])
  assert.deepEqual(calls[0].rows.map(x=>x.conditional),[false,true,true,true])
  assert.equal(new Set(calls.map(x=>x.rows[0].target)).size,1)
  await save(event('other-port','chmod -R 777 secret_folder','secret_session',22))
  const next=parse(file).calls.find(c=>c.total===1)
  assert.equal(next.rows[0].rule,'writableTree')
  assert.notEqual(next.rows[0].target,calls[0].rows[0].target)
  await save(event('one','chmod -R 700 secret_folder','new-session'))
  assert.equal(files().length,2)
  assert.equal(parse(files().find(p=>p!==file)).calls[0].rows[0].rule,'ownerTree')
  await save({...event('secret-call'),hook_event_name:'PostToolUseFailure',tool_name:'PowerShell'},'claude')
  assert.equal(parse(files('claude')[0]).calls[0].failed,true)
  fs.writeFileSync(file,'unrelated content')
  await assert.rejects(save(event('do-not-overwrite')))
  assert.equal(fs.readFileSync(file,'utf8'),'unrelated content')
})

test('Offline history preserves final deletion and reports overflow; retention discards entire calls',async t=>{
  const {save,files}=fixture(t)
  const msg=await save(event('extra','pwd;'.repeat(256)+'rmdir secret_folder'))
  assert.match(msg,/遗漏 1 步/)
  const file=files()[0],c=parse(file).calls[0]
  assert.equal(c.total,257)
  assert.equal(c.rows.length,256)
  assert.equal(c.rows.at(-1).seq,257)
  assert.equal(c.rows.at(-1).action,'delete')
  for(let i=0;i<5;i++)await save(event('dense'+i,'rmdir x;'.repeat(257)))
  const data=parse(file)
  assert.equal(data.calls.length,4)
  assert.equal(data.expired,2)
  assert.equal(data.calls[0].omittedRisk,1)
})

const {chrome}=findBrowserEnvironment()
test('Offline Chrome: one-step clipboard, private analysis prompt, three filtered exports, narrow and dark mode', {skip:chrome?false:'No Chrome/Edge'},async t=>{
  const {dir,save,files}=fixture(t)
  await save(event('secret-call'))
  const probe=`
  (async()=>{
    const result={width:innerWidth,client:document.documentElement.clientWidth,full:document.documentElement.scrollWidth,all:document.querySelectorAll('.item').length}
    try{
      let text,blob
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async s=>{text=s}}})
      URL.createObjectURL=b=>{blob=b;return 'blob:local'}
      HTMLAnchorElement.prototype.click=()=>{}
      document.querySelectorAll('.item summary')[3].click()
      const box=document.querySelector('.item[open] .pair')
      result.pair=box.children[0].offsetTop===box.children[1].offsetTop
      document.querySelector('.item[open] .actions button').click()
      result.single=text
      const tabClick=label=>[...document.getElementById('tabs').children].find(b=>b.textContent.startsWith(label)).click()
      result.focus=(()=>{tabClick('重点');const n=document.querySelectorAll('.item').length;tabClick('全部');return n})()
      tabClick('修改');result.modify=document.querySelectorAll('.item').length
      tabClick('系统');result.system=document.querySelectorAll('.item').length
      tabClick('删除')
      result.number=document.querySelectorAll('.item').length
      document.getElementById('ask').click()
      result.prompt=text
      for(const f of ['TXT','CSV','JSON']){
        document.getElementById('format').value=f
        document.getElementById('save').click()
        result[f]=await blob.text()
      }
      const search=document.getElementById('search')
      search.value='no-hit';search.dispatchEvent(new Event('input'))
      result.disabled=document.getElementById('copy').disabled && document.getElementById('save').disabled
      document.getElementById('reset').click()
      result.reset=document.querySelectorAll('.item').length
      result.after=document.documentElement.scrollWidth; result.afterClient=document.documentElement.clientWidth
    }catch(e){result.error=String(e)}
    parent.postMessage(encodeURIComponent(JSON.stringify(result)),'*')
  })()
  `
  const file=files()[0]
  fs.writeFileSync(file,fs.readFileSync(file,'utf8').replace('</body>','<script>'+probe+'</script></body>'))
  // Chrome desktop enforces a minimum top-level width. Use a real iframe viewport instead.
  const wrapper=path.join(dir,'wrapper.html')
  for(const width of [1100,768,390,320]){
    fs.writeFileSync(wrapper,'<!doctype html><body><script>onmessage=e=>document.body.textContent=e.data</script><iframe width="'+width+'" height="1300" src="'+pathToFileURL(file).href+'"></iframe></body>')
    const run=spawnSync(chrome,['--headless=new','--disable-gpu','--disable-background-networking',
      '--no-first-run','--user-data-dir='+path.join(dir,'chrome'+width),'--window-size='+width+',920',
      ...(width===320?['--force-dark-mode']:[]),'--virtual-time-budget=4000','--dump-dom',pathToFileURL(wrapper).href],
      {encoding:'utf8',windowsHide:true,timeout:18000})
    assert.equal(run.status,0,run.stderr.slice(-300))
    const r=JSON.parse(decodeURIComponent(/<body>([^<]+)<\/body>/.exec(run.stdout)[1].trim()))
    assert.equal(r.error,undefined)
    assert.equal(r.width,width)
    assert.equal(r.full,r.client)
    assert.equal(r.after,r.afterClient)
    assert.equal(r.pair,width>520)
    assert.deepEqual([r.all,r.number,r.disabled,r.reset,r.modify,r.system],[4,1,true,4,0,0])
    assert.equal(r.focus,1)
    for(const v of [r.single,r.prompt,r.TXT,r.CSV,r.JSON]){
      assert.match(v,/rmdir/)
      assert.doesNotMatch(v,/mkdir|pwd|secret_|private\.example|private_output/)
    }
    assert.equal(JSON.parse(r.JSON).length,1)
    assert.equal(JSON.parse(r.JSON)[0].verified,false)
  }
})
