import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

// Ordinary tests keep screenshots/JSON out of the repository. Set SSH_TRACE_EVIDENCE_DIR to persist them.
export function evidenceDir() {
  if (process.env.SSH_TRACE_EVIDENCE_DIR) {
    const dir = path.resolve(process.env.SSH_TRACE_EVIDENCE_DIR)
    fs.mkdirSync(dir, { recursive: true })
    return dir
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ssh-trace-evidence-'))
  process.on('exit', () => {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 }) } catch {}
  })
  return dir
}
