import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import vm from 'node:vm'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

function loadClient() {
  let plugin
  const react = { createElement: (type, props, ...children) => ({ type, props, children }) }
  const loader = { load(module) { plugin = module.factory(() => react) } }
  vm.runInNewContext(fs.readFileSync('client.js', 'utf8'), { window: { __ModuleLoader__: loader }, console })
  return plugin
}

test('Web plugin waits for the right sidebar registry independently of optional services', () => {
  const plugin = loadClient()
  assert.ok(plugin.inject.includes('sidebarRightTabs'))
  assert.ok(!plugin.inject.includes('sidebarRight'))
  const pkg = JSON.parse(fs.readFileSync('package.json','utf8'))
  assert.ok(pkg.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-sidebar-right'))
  assert.notEqual(pkg.dsh.client.immediately, true)
})

const cordis = process.env.DSH_INSTALL_DIR && path.resolve(process.env.DSH_INSTALL_DIR, '../cordis/lib/index.js')
const skip = cordis && fs.existsSync(cordis) ? false : 'Set DSH_INSTALL_DIR to exercise the installed Cordis runtime'
test('Isolated Cordis: late sidebar, optional header, provider reload and disposal', { skip, timeout: 8000 }, async () => {
  const { Context } = await import(pathToFileURL(cordis).href)
  const ctx = new Context()
  const entries = new Map(), opened = []
  const put = (key, value) => {
    assert.equal(entries.has(key), false, 'duplicate ' + key)
    entries.set(key, value)
    return () => entries.delete(key)
  }
  const register = () => ctx.reflect.provide('sidebarRightTabs', {
    register: definition => put('guide', definition),
  })
  const tick = () => new Promise(resolve => setImmediate(resolve))
  ctx.reflect.provide('locale', { register: () => () => {}, bind: () => key => key })
  ctx.reflect.provide('slots', {
    inject: (_slot, mount) => mount(),
    register: (spec, component) => put(spec.name, { spec, component }),
  })
  const panel = 'sidebar.right.pane.tab', header = 'conversation.session.header.utilities'
  const pending = ctx.plugin(loadClient())
  await tick()
  assert.equal(entries.size, 0)
  const removeTabs = register()
  const fiber = await pending
  assert.equal(entries.get('guide').guide.length, 1)
  assert.equal(entries.get(panel).spec.key, entries.get('guide').id)
  assert.equal(entries.has(header), false)
  const removeOpener = ctx.reflect.provide('sidebarRight', { openTab: kind => opened.push(kind) })
  await tick()
  entries.get(header).component().props.onClick()
  assert.deepEqual(opened, ['ssh-trace'])
  await removeTabs()
  await tick()
  assert.equal(entries.size, 0)
  const removeAgain = register()
  await tick()
  assert.equal(entries.size, 3)
  await removeOpener()
  await tick()
  assert.equal(entries.has(header), false)
  assert.equal(entries.has(panel), true)
  await fiber.dispose()
  await removeAgain()
  assert.equal(entries.size, 0)
})

test('DSH host: late tools recover, partial registration degrades, replacement and teardown are idempotent', {skip, timeout:12000}, async t=>{
  const {Context}=await import(pathToFileURL(cordis).href)
  const host=await import('../index.js')
  const ctx=new Context()
  ctx.reflect.provide('logger',{warn(){},info(){},error(){},debug(){}})
  let handler
  ctx.reflect.provide('connection',{rpc:{handle:(_channel,fn)=>{handler=fn;return()=>{handler=undefined}}}})
  const tick=async()=>{for(let i=0;i<3;i++)await new Promise(r=>setImmediate(r))}
  const names=new Set()
  let released=0, duplicates=0, repeated=0
  function mount(fail){
    return ctx.reflect.provide('tools',{register(def){
      if(fail && def.name==='ssh_trace_turn_annotate')throw Error('unavailable for test')
      if(names.has(def.name))duplicates++
      names.add(def.name)
      return ()=>{if(!names.delete(def.name))repeated++;released++}
    }})
  }
  const fiber=await ctx.plugin(host)
  t.after(async()=>{await fiber.dispose()})
  const snapshot=async()=>{
    await tick()
    assert.equal(typeof handler,'function')
    const res=await handler('getSnapshot',{rootSessionId:'demo',view:'operations'},null,{principal:{kind:'owner'}})
    assert.equal(res.ok,true)
    return res.value.compatibility.features
  }
  assert.equal((await snapshot()).ai,false)
  const partial=mount(true)
  assert.equal((await snapshot()).ai,false)
  assert.equal(names.size,3)
  await partial()
  await tick()
  assert.equal(names.size,0)
  const complete=mount(false)
  assert.equal((await snapshot()).ai,true)
  assert.equal(names.size,4)
  await complete()
  assert.equal((await snapshot()).ai,false)
  assert.equal(names.size,0)
  const restored=mount(false)
  assert.equal((await snapshot()).ai,true)
  assert.equal(names.size,4)
  await fiber.dispose()
  await restored()
  assert.equal(names.size,0)
  assert.equal(released,11)
  assert.equal(duplicates+repeated,0)
})
