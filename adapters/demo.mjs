import {observe} from './facts.mjs'
import {saveHistory,render} from './history.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Generate a standalone demo with only synthetic tool events. No shell or SSH is invoked.
const base=fs.mkdtempSync(path.join(os.tmpdir(),'ssh-trace-example-'))
try{
  for(const [id,remote] of [
    ['1','chmod -R 777 example'],
    ['2','pwd && mkdir demo && ls -ld demo && rmdir demo'],
  ]){
    const event={hook_event_name:'PostToolUse',tool_name:'Bash',session_id:'preview',tool_use_id:id,
      tool_input:{command:'ssh demo@host.example "'+remote+'"'}}
    await saveHistory('codex',event,observe('codex',event),{PLUGIN_DATA:base})
  }
  const dir=path.join(base,'ssh-trace-v1','codex')
  const text=fs.readFileSync(path.join(dir,fs.readdirSync(dir)[0]),'utf8')
  const data=JSON.parse(text.split('id="trace-data">')[1].split('</script>')[0])
  data.demo=true
  data.calls.sort((a,b)=>b.rows.length-a.rows.length)
  const now=Date.now()
  data.calls.forEach((c,i)=>c.at=now-i*60000)
  fs.mkdirSync('dist',{recursive:true})
  fs.writeFileSync('dist/SSH-Trace-demo.html',render(data))
}finally{
  if(path.dirname(base)===path.resolve(os.tmpdir()) && path.basename(base).startsWith('ssh-trace-example-')){
    fs.rmSync(base,{recursive:true,force:true})
  }
}
