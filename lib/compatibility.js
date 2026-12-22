/** Version-independent capability checks. No version-number branches: optional DSH surfaces degrade locally. */
import fs from 'node:fs'
import path from 'node:path'
export const DSH_ENGINE_RANGE = '>=0.3.0-rc.1 <1.0.0-0'

const safeGet = (ctx, name) => { try { return ctx?.get?.(name) ?? ctx?.[name] } catch { return undefined } }
const reasonOf = error => String(error?.message || error || 'unavailable').slice(0, 180)
const SEMVER = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/

// Cache at module load. A later on-disk replacement does not change a running instance's version.
const loadedVersion = (() => {
  try {
    const version = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version
    return typeof version === 'string' && SEMVER.test(version) ? version : 'unknown'
  } catch { return 'unknown' }
})()

export function runtimeVersionFrom(ctx) {
  const candidates = []
  for (const [name, prop] of [['runtime','version'],['runtimeVersion',null],['app','version'],['runtimeInfo','version']]) {
    const value = safeGet(ctx, name); if (value === undefined) continue
    if (prop) candidates.push(value?.[prop]); else if (typeof value === 'string') candidates.push(value)
  }
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && SEMVER.test(candidate)) return candidate
  }
  return 'unknown'
}

/** Diagnostics-only fallback when the plugin context doesn't expose Runtime.getVersion. Never used for feature gates. */
export function installedRuntimeVersion(env = process.env) {
  const candidates = []
  if (env?.DSH_INSTALL_DIR) candidates.push(path.join(env.DSH_INSTALL_DIR, 'package.json'))
  // Packaged Desktop layout relative to the running executable/resources, never a fixed machine path.
  if (process.resourcesPath) candidates.push(path.join(process.resourcesPath, 'app', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'))
  candidates.push(path.join(path.dirname(process.execPath), 'resources', 'app', 'dsh', 'node_modules', '@deepseek-ai', 'dsh', 'package.json'))
  for (const file of candidates) {
    try {
      const manifest = JSON.parse(fs.readFileSync(file, 'utf8'))
      if (manifest?.name === '@deepseek-ai/dsh' && typeof manifest.version === 'string' && SEMVER.test(manifest.version)) return manifest.version
    } catch {}
  }
  return 'unknown'
}

/** Inspect methods/data, not a version switch. State contains results observed during activation. */
export function assessCompatibility(ctx, state = {}) {
  const tools = safeGet(ctx, 'tools'), connection = safeGet(ctx, 'connection')
  const toolsOk = Boolean(tools && typeof tools.register === 'function')
  const rpcOk = state.rpcAvailable === undefined ? Boolean(connection?.rpc && typeof connection.rpc.handle === 'function') : Boolean(state.rpcAvailable)
  const observer = state.observerChannels || {}
  const requiredChannels = ['tools/pre-execute','tools/execute','tools/result','session/event']
  const usableChannels = requiredChannels.filter(k => observer[k]?.available)
  const failedChannels = requiredChannels.filter(k => observer[k] && !observer[k].available)
  const registered = state.tools || {}
  const aiTools = Boolean(toolsOk && registered.evidence && registered.turnAnnotate)
  const reminder = Boolean(state.reminderAvailable)
  const aiAvailable = Boolean(aiTools && reminder)
  const storageAvailable = Boolean(state.storageAvailable)
  const gaps = []
  const gap = (feature, reason, impact) => gaps.push({ feature, reason: reasonOf(reason), impact })
  if (!toolsOk) gap('tools', state.toolsError || 'tools.register unavailable', '工具注册不可用；本地记录、筛选与导出仍可用')
  else for (const [key, label] of [['historySearch','只读历史查询'],['manualAnnotate','历史单条注解'],['evidence','AI 证据工具'],['turnAnnotate','AI 回填工具']]) if (!registered[key]) gap(key, state.toolErrors?.[key] || 'register failed', `${label}不可用；其余功能继续运行`)
  if (!rpcOk) gap('rpc', state.rpcError || 'connection.rpc.handle unavailable', '侧栏无法读取记录；宿主日志保留缺失接口')
  if (usableChannels.length !== requiredChannels.length) gap('observer', failedChannels.length ? `失效通道：${failedChannels.join(', ')}` : '没有可确认的观察通道', '未观察到不等于未执行；覆盖提示列出监听缺口')
  if (!storageAvailable) gap('storage', state.storageError || 'storageDomain.open unavailable', '仅使用当前进程内存，未持久化；不覆盖旧历史')
  if (!state.projectionAvailable) gap('projection', state.projectionError || 'session projection optional', '只读覆盖统计不含投影视图；本地记录不受影响')
  if (!aiTools || !reminder) gap('ai', !aiTools ? 'AI工具注册不完整' : state.reminderError || 'agent/pre-step 提醒接口不可用', 'AI自动回填停用；本地列表、筛选、规则说明与导出保持可用')
  const features = {
    tools: { available: toolsOk, registered: { ...registered } },
    rpc: { available: rpcOk },
    observer: { available: usableChannels.length > 0, complete: usableChannels.length === requiredChannels.length, channels: { ...observer } },
    storage: { available: storageAvailable, mode: storageAvailable ? 'durable' : 'memory-only' },
    projection: { available: Boolean(state.projectionAvailable), optional: true },
    ai: { available: aiAvailable, localFallback: true, tools: aiTools, reminder },
  }
  return {
    schemaVersion: 1, plugin: '@local/dsh-ssh-trace', engineRange: DSH_ENGINE_RANGE,
    hostVersion: state.hostVersion || runtimeVersionFrom(ctx), checkedAt: (state.now || (() => Date.now()))(),
    status: gaps.length ? 'degraded' : 'ok', features, gaps,
  }
}

export function publicCompatibility(report) {
  if (!report) return null
  return {
    schemaVersion: report.schemaVersion, plugin: report.plugin, pluginVersion: loadedVersion, engineRange: report.engineRange, hostVersion: report.hostVersion,
    checkedAt: report.checkedAt, status: report.status,
    features: {
      tools: Boolean(report.features.tools.available), rpc: Boolean(report.features.rpc.available),
      observer: report.features.observer.available, observerComplete: report.features.observer.complete,
      storage: report.features.storage.mode === 'durable' ? 'durable' : 'memory-only',
      projection: Boolean(report.features.projection.available), ai: Boolean(report.features.ai.available),
    },
    gaps: report.gaps.map(g => ({ feature: g.feature, reason: g.reason, impact: g.impact })),
  }
}

/**
 * DSH hot reload may start the replacement before the previous fiber's asynchronous domain.close() finishes.
 * already-open is transient only while the old owner still holds the name. Never force-close or reuse a live handle:
 * wait a bounded time for the facility to release it, then open fresh. All other errors go straight to memory fallback.
 */
export async function openStorageDomain(facility, spec, { waitMs = 2500, intervalMs = 50, sleep = ms => new Promise(resolve => setTimeout(resolve, ms)) } = {}) {
  if (!facility || typeof facility.open !== 'function') return { domain: null, reason: 'storageDomain.open 不可用' }
  const deadline = Date.now() + waitMs
  const graceUntil = Date.now() + Math.min(150, Math.floor(waitMs / 4))
  let releasedOrphan = false
  for (;;) {
    try {
      return { domain: await facility.open(spec), reason: null }
    } catch (error) {
      if (error?.code !== 'already-open') return { domain: null, reason: String(error?.message || error).slice(0, 180) }
      // A replaced activation may have left its own plugin-exclusive domain open. Give normal Cordis teardown
      // a short grace period, then close that orphan through the facility's public idempotent handle API.
      if (!releasedOrphan && Date.now() >= graceUntil) {
        let orphan = null; try { orphan = facility.get?.(spec.name) || null } catch {}
        if (orphan && typeof orphan.close === 'function') {
          releasedOrphan = true
          try { await Promise.race([orphan.close(), sleep(waitMs).then(() => { throw new Error('close timeout') })]) }
          catch (closeError) { return { domain: null, reason: `旧存储句柄关闭失败，已保持内存降级：${String(closeError?.message || closeError).slice(0, 120)}` } }
          continue
        }
      }
      if (Date.now() >= deadline) return { domain: null, reason: `存储域仍由旧实例关闭中，已保持内存降级：${String(error?.message || error).slice(0, 120)}` }
      await sleep(intervalMs)
    }
  }
}
