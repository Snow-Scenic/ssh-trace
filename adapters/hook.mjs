// Read only this tool event. Never forward tool output or command text.
import { observe } from './facts.mjs'
import { agentLabel, saveHistory } from './history.mjs'

const limit = 1024 * 1024
const state = process.argv[2]

async function readEvent() {
  const chunks = []
  let size = 0
  for await (const chunk of process.stdin) {
    size += chunk.length
    if (size <= limit) chunks.push(chunk)
  }
  if (!size || size > limit) return
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

try {
  const event=await readEvent()
  const chat = state === 'codex-chat'
  const host = chat ? 'codex' : state
  if (chat && event?.hook_event_name === 'UserPromptSubmit') {
    const { query } = await import('./chat.mjs')
    const reply = query(event,process.env)
    if (reply) process.stdout.write(JSON.stringify(reply)+'\n')
  }
  const facts=observe(host,event)
  if(facts){
    facts.agent=agentLabel(event)
    let note
    try{note=await saveHistory(host,event,facts)}
    catch{note='本地记录未能保存，请检查插件数据目录。'}
    const systemMessage='SSH Trace · '+facts.message+(note?' '+note:'')
    const output = {systemMessage}
    if (chat && process.env.SSH_TRACE_CODEX_CONTEXT === '1') {
      const { autoContext } = await import('./chat.mjs')
      output.hookSpecificOutput = autoContext(facts)
    }
    // Desktop already draws the result inline. Avoid a second notice for a routine success.
    if (host !== 'claude' || !facts.rows || facts.failed || note || process.env.SSH_TRACE_CLAUDE_NOTICES === '1')
      process.stdout.write(JSON.stringify(output)+'\n')
  }
} catch {
  // No tool output, transcript, error detail or model context is returned.
}
