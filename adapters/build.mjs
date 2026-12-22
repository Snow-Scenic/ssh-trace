import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { SHELL_TOOL_MATCHER } from './facts.mjs'

const root = fileURLToPath(new URL('../', import.meta.url))
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
const output = path.resolve(process.argv[2] || path.join(root, 'dist', 'preview-' + pkg.version))
const name = 'ssh-trace'
const common = {
  name, version: pkg.version, description: 'Local SSH action hints, redacted command history, and offline reports. Credentials redacted; no tool output.',
  author: { name: pkg.author }, license: pkg.license,
}
function save(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive:true })
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', { flag:'wx' })
}
if (fs.existsSync(output)) throw new Error('Choose a new output directory to avoid overwriting an existing build')
const codex = path.join(output, 'codex', 'plugins', name)
const claude = path.join(output, 'claude', name)
for (const dir of [codex,claude]) {
  fs.mkdirSync(dir, {recursive:true})
  save(path.join(dir, 'lib', 'package.json'), { type: 'module' })
  fs.mkdirSync(path.join(dir,'scripts'))
  const skill = path.join(dir,'skills','ssh-trace-review')
  fs.mkdirSync(skill,{recursive:true})
  const instructions = fs.readFileSync(path.join(root,'adapters/review.md'),'utf8').replaceAll('\r\n','\n')
  if(dir===codex){
    fs.mkdirSync(path.join(skill,'agents'))
    fs.writeFileSync(path.join(skill,'agents/openai.yaml'),"interface:\n  display_name: \"SSH Trace · 复核操作\"\n  short_description: \"仅依据手动选中的记录解释风险与执行范围\"\n  default_prompt: \"使用 $ssh-trace-review 复核我提供的操作记录。\"\npolicy:\n  allow_implicit_invocation: false\n",{flag:'wx'})
  }
  fs.writeFileSync(path.join(skill,'SKILL.md'),dir===claude
    ? instructions.replace('---\nname:', '---\ndisable-model-invocation: true\nname:')
    : instructions,{flag:'wx'})
  for (const [from,to] of [['LICENSE','LICENSE'], ['adapters/README.md','README.md'], ['lib/policy.js','lib/policy.js'],
    ['lib/command-model.js','lib/command-model.js'],
    ...['hook.mjs','history.mjs','facts.mjs','report.html'].map(file=>['adapters/'+file,'scripts/'+file])
  ]) {
    fs.copyFileSync(path.join(root,from), path.join(dir,to), fs.constants.COPYFILE_EXCL)
  }
}
// Advertise host-native entry points without loading any web surface or custom CSS.
fs.mkdirSync(path.join(codex,'assets'))
fs.copyFileSync(path.join(root,'adapters/icon.png'),path.join(codex,'assets/icon.png'))
const codexUI = chatMode => ({
  displayName:'SSH Trace',
  developerName:pkg.author, category:'Productivity', brandColor:'#0F766E',
  logo:'./assets/icon.png', composerIcon:'./assets/icon.png',
  shortDescription:chatMode?'在对话里查看最近的 SSH 操作、重点和失败调用':'在工具返回时查看 SSH 提示，按需复核选中记录',
  longDescription:chatMode?'在本会话按操作查询。提示钩子会在本地匹配每次输入，只有完整查询指令才读取报告并附加上下文。':'只处理支持的工具结束事件。不接收对话提示。手动复核时仅使用你提供的记录。',
  defaultPrompt:chatMode ? ['SSH Trace 最近','SSH Trace 重点','SSH Trace 失败'] : ['请帮我复核以下 SSH Trace 操作的影响和风险：'],
})
const descriptor = 'Local SSH Trace with optional chat queries. UserPromptSubmit checks each prompt locally for an exact SSH Trace query.'
const codexDescription = chatMode => chatMode ? descriptor : common.description
// Official Codex layout reads .codex-plugin/plugin.json. The root plugin.json is kept in sync for older builds.
save(path.join(codex,'.codex-plugin','plugin.json'), {
  ...common, skills:'./skills/', interface:codexUI(false), hooks:'./hooks/hooks.json',
})
save(path.join(codex,'plugin.json'), {
  '$schema':'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',
  ...common, extensions:{'com.openai':{hooks:'./hooks/hooks.json',interface:codexUI(false)}},
})
save(path.join(output,'codex','.agents','plugins','marketplace.json'), {
  name:'ssh-trace-preview', interface:{displayName:'SSH Trace Preview'},
  plugins:[{name, source:{source:'local',path:'./plugins/ssh-trace'}, category:'Productivity',
    policy:{installation:'AVAILABLE',authentication:'ON_INSTALL'}}],
})
// Resolve PLUGIN_ROOT inside Node. No command-string interpolation of paths or observed tool arguments.
const command = `node -e "import(require('node:url').pathToFileURL(require('node:path').join(process.env.PLUGIN_ROOT,'scripts','hook.mjs')).href)" -- ssh-trace codex`
save(path.join(codex,'hooks','hooks.json'), {
  hooks:{PostToolUse:[{matcher:SHELL_TOOL_MATCHER,hooks:[{type:'command',command,timeout:5}]}]},
})
// The optional variant needs a separately reviewable prompt hook. The base package never receives prompts.
const chatRoot = path.join(output,'codex-chat')
const chatDir = path.join(chatRoot,'plugins',name)
fs.cpSync(path.join(output,'codex'),chatRoot,{recursive:true,errorOnExist:true,force:false})
fs.copyFileSync(path.join(root,'adapters/chat.mjs'),path.join(chatDir,'scripts/chat.mjs'))
const chatCommand = command.replace(/ codex$/, ' codex-chat')
const entry = {type:'command',command:chatCommand,timeout:5}
function amend(file,values) {
  const manifest = JSON.parse(fs.readFileSync(file,'utf8'))
  fs.writeFileSync(file,JSON.stringify({...manifest,...values},null,2)+'\n')
}
amend(path.join(chatDir,'.codex-plugin','plugin.json'),{
  interface:codexUI(true),
  description:codexDescription(true),
})
amend(path.join(chatDir,'plugin.json'),{
  description:codexDescription(true),
  extensions:{'com.openai':{hooks:'./hooks/hooks.json',interface:codexUI(true)}},
})
amend(path.join(chatRoot,'.agents','plugins','marketplace.json'),{
  interface:{displayName:'SSH Trace Preview · 对话查询版'},
})
amend(path.join(chatDir,'hooks','hooks.json'),{hooks:{
  PostToolUse:[{matcher:SHELL_TOOL_MATCHER,hooks:[entry]}],
  UserPromptSubmit:[{hooks:[entry]}],
}})
// Claude automatically discovers hooks/hooks.json. Explicitly listing it again duplicates invocations.
save(path.join(claude,'.claude-plugin','plugin.json'),{
  ...common, network:{hosts:[]}, types:'./types/index.d.ts',
})
fs.mkdirSync(path.join(claude,'types'))
fs.writeFileSync(path.join(claude,'types','index.d.ts'),
  "declare module 'claude-code' { interface PluginState { 'ssh-trace': { active:boolean } } }\n")
const rule = {matcher:'^(Bash|PowerShell)$',hooks:[{
  type:'command', command:'node', args:['${CLAUDE_PLUGIN_ROOT}/scripts/hook.mjs','claude'],timeout:5,
}]}
save(path.join(output,'claude','.claude-plugin','marketplace.json'), {
  name:'ssh-trace-preview', owner:{name:pkg.author},
  metadata:{description:'Local SSH Trace preview for the Code tab in Claude Desktop.'},
  plugins:[{name, source:'./ssh-trace', version:pkg.version, description:common.description}],
})
fs.copyFileSync(path.join(root,'adapters/advice.mjs'),path.join(claude,'scripts','advice.mjs'))
fs.copyFileSync(path.join(root,'adapters/claude-history.mjs'),path.join(claude,'scripts','claude-history.mjs'))
fs.copyFileSync(path.join(root,'adapters/icon.png'),path.join(claude,'.claude-plugin','icon.png'))
fs.mkdirSync(path.join(claude,'hooks'))
fs.copyFileSync(path.join(root,'adapters/claude-pane.mjs'),path.join(claude,'hooks','register.js'))
save(path.join(claude,'hooks','hooks.json'),{modules:['./register.js'],hooks:{PostToolUse:[rule],PostToolUseFailure:[rule]}})
console.log(output)
