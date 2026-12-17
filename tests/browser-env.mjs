/** Locate the real browser + DSH shared React for opt-in UI tests. Missing resources produce explicit skips, never fake renders. */
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'

const REACT_FILES = ['client.rolldown-runtime.js','client.react.js','client.react-dom.js','client.react-dom-client.js']
const firstFile = candidates => candidates.filter(Boolean).find(p => { try { return fs.statSync(p).isFile() } catch { return false } })
const firstDir = candidates => candidates.filter(Boolean).find(p => { try { return fs.statSync(path.dirname(p)).isDirectory() && REACT_FILES.every(f => fs.statSync(path.join(p, f)).isFile()) } catch { return false } })

export function findBrowserEnvironment(env = process.env) {
  const home = env.HOME || env.USERPROFILE || os.homedir()
  const win = process.platform === 'win32'
  const browsers = [
    env.SSH_TRACE_CHROME, env.CHROME_PATH,
    win && env.PROGRAMFILES && path.join(env.PROGRAMFILES,'Google','Chrome','Application','chrome.exe'),
    win && env['PROGRAMFILES(X86)'] && path.join(env['PROGRAMFILES(X86)'],'Google','Chrome','Application','chrome.exe'),
    win && env.LOCALAPPDATA && path.join(env.LOCALAPPDATA,'Google','Chrome','Application','chrome.exe'),
    win && env['PROGRAMFILES(X86)'] && path.join(env['PROGRAMFILES(X86)'],'Microsoft','Edge','Application','msedge.exe'),
    win && env.PROGRAMFILES && path.join(env.PROGRAMFILES,'Microsoft','Edge','Application','msedge.exe'),
    !win && '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    !win && '/usr/bin/google-chrome', !win && '/usr/bin/chromium', !win && '/usr/bin/chromium-browser',
  ]
  const chrome = firstFile(browsers) || null
  const installSibling = env.DSH_INSTALL_DIR && path.resolve(env.DSH_INSTALL_DIR,'..','dsh-client-ui-react','lib')
  const electronResources = env.DSH_NODE_EXECUTABLE && path.join(path.dirname(env.DSH_NODE_EXECUTABLE),'resources','app','dsh','node_modules','@deepseek-ai','dsh-client-ui-react','lib')
  const standardRoots = [
    win && env.LOCALAPPDATA && path.join(env.LOCALAPPDATA,'Programs','DeepSeek Harness','resources','app','dsh'),
    win && env.LOCALAPPDATA && path.join(env.LOCALAPPDATA,'DeepSeek Harness','resources','app','dsh'),
    !win && path.join(home,'Applications','DeepSeek Harness.app','Contents','Resources','app','dsh'),
    path.resolve(os.tmpdir(),'..'), // never selected unless it actually contains the package below
  ].filter(Boolean).map(root => path.join(root,'node_modules','@deepseek-ai','dsh-client-ui-react','lib'))
  const reactDir = firstDir([env.SSH_TRACE_DSH_REACT_DIR, env.SSH_TRACE_REACT_DIR, installSibling, electronResources, ...standardRoots]) || null
  const missing = []
  if (!chrome) missing.push('未找到 Chrome/Edge：可用 SSH_TRACE_CHROME（或 CHROME_PATH）指定浏览器可执行文件')
  if (!reactDir) missing.push('未找到 DSH 共享 React 资源：可用 SSH_TRACE_DSH_REACT_DIR 指定包含 client.react.js 等四个文件的目录，或提供 DSH_INSTALL_DIR')
  return { ready: missing.length === 0, chrome, reactDir, reason: missing.join('；'), envOverrides: ['SSH_TRACE_CHROME','SSH_TRACE_DSH_REACT_DIR'] }
}
