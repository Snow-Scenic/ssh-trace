/** Text-only, conservative helpers. These are hints, never a proof of what a command did. */

export const RULE_VERSION = 'ssh-trace-rules-v1'
export const MAX_COMMAND_CHARS = 8 * 1024
export const MAX_RESULT_SUMMARY_CHARS = 1024
export const MAX_OUTPUT_BYTES = 64 * 1024
export const MAX_COMMAND_BYTES = 8192
export const MAX_RESULT_SUMMARY_BYTES = 512
// Single focus/risk definition shared by the DSH host, preview hooks and offline reports.
export const FOCUS_ACTIONS = Object.freeze(['delete', 'modify', 'system', 'device', 'transfer'])
export function isFocusAction(action, failed = false) {
  return failed === true || FOCUS_ACTIONS.includes(action)
}

// Also runs inside Claude Code's mod sandbox without Node globals.
export function utf8Length(value) {
  let count = 0
  for (const ch of value) {
    const n = ch.codePointAt(0)
    count += n < 128 ? 1 : n < 2048 ? 2 : n <= 65535 ? 3 : 4
  }
  return count
}

const TRUNC = '\n…[truncated]'

/** Redact common credential shapes before text is persisted or shown. */
export function redactText(input, maxChars = MAX_COMMAND_CHARS) {
  const initial = String(input ?? '').replace(/\r\n?/g, '\n')
  let s = initial
  // Private key blocks and JWTs must be removed before generic assignment rules.
  s = s.replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?-----END [^-]*PRIVATE KEY-----/g, '[REDACTED PRIVATE KEY]')
  s = s.replace(/-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*$/g, '[REDACTED PRIVATE KEY]')
  s = s.replace(/\b(?:eyJ[A-Za-z0-9_-]{8,}\.){2}[A-Za-z0-9_-]{8,}\b/g, '[REDACTED TOKEN]')
  s = s.replace(/\b(?:gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{20,}|glpat-[A-Za-z0-9_-]{16,}|(?:sk|pk|rk)-(?:ant-)?[A-Za-z0-9_-]{16,}|(?:AKIA|ASIA)[A-Z0-9]{16}|xox[abprs]-[A-Za-z0-9-]{10,})\b/g, '[REDACTED TOKEN]')
  s = s.replace(/([A-Za-z][A-Za-z0-9+.-]*:\/\/)([^/\s:@]+):([^/\s@]+)@/g, '$1[REDACTED]@')
  const header = '(?:Authorization|Proxy-Authorization|Cookie|Set-Cookie|X-[A-Za-z0-9-]*(?:Auth|Token|Api-Key|ApiKey|Key|Secret|Cookie)[A-Za-z0-9-]*|[A-Za-z0-9-]*(?:Api-Key|Access-Token|Auth-Token))'
  // Quoted header arguments such as curl -H 'Cookie: a=b; c=d' or -H "Authorization: Bearer x".
  // Prefix/value exclude the other quote so an outer quote can never swallow the rest of a command.
  s = s.replace(new RegExp("('[^'\"\\n]*?\\b" + header + "\\s*:\\s*)[^'\"\\n]*'", 'gi'), "$1[REDACTED]'")
  s = s.replace(new RegExp('("[^\'\"\\n]*?\\b' + header + '\\s*:\\s*)[^\'\"\\n]*"', 'gi'), '$1[REDACTED]"')
  s = s.replace(/\b(Authorization\s*:\s*)(?:Bearer|Basic|Token)\s+[A-Za-z0-9._~+/=-]+/gi, '$1[REDACTED]')
  s = s.replace(new RegExp('(\\b' + header + '\\s*:\\s*)[^\\s\'"\\n;]+', 'gi'), '$1[REDACTED]')
  s = s.replace(new RegExp('^(\\s*' + header + '\\s*:\\s*)[^\\n]*', 'gim'), '$1[REDACTED]')
  s = s.replace(/\b(Bearer\s+)[A-Za-z0-9._~+/=-]{6,}/gi, '$1[REDACTED]')
  // Password/token flags, including separate values. Do not treat mkdir -p as a password flag.
  s = s.replace(/\b(sshpass\s+-p\s*)(?:'[^']*'|"[^"]*"|\S+)/gi, '$1[REDACTED]')
  s = s.replace(/(^|[\s;|&'"])((?:--?(?:password|passwd|passphrase|pass|token|auth-token|access-token|refresh-token|session-token|id-token|api[-_]?key|apikey|secret|client[-_]?secret|private[-_]?key|cookie|oauth2-bearer|bearer|user|proxy-user))(?:\s+|=))(?:"[^"]*"|'[^']*'|[^\s;|&'"]+)/gi, '$1$2[REDACTED]')
  const curlFlags = /(\bcurl\b[^\n;|&]*?\s(?:-u|-U|-b)\s*)(?!\[REDACTED\]|["']\[REDACTED\])(?:"[^"]*"|'[^']*'|[^\s;|&'"]+)/gi
  for (let i = 0; i < 4; i++) {
    const next = s.replace(curlFlags, '$1[REDACTED]')
    if (next === s) break
    s = next
  }
  s = s.replace(/(\bredis-cli\b[^\n;|&]*?\s-a\s*)(?:"[^"]*"|'[^']*'|[^\s;|&'"]+)/gi, '$1[REDACTED]')
  s = s.replace(/\b((?:mysql|mysqldump|mysqladmin|mariadb|mariadb-dump)\b[^\n;|&]*?\s-p\s*)(?!\s)(?:"[^"]*"|'[^']*'|[^\s;|&'"]+)/gi, '$1[REDACTED]')
  // Case-insensitive key=value / key: value, quoted or unquoted, including spaces around '='.
  s = s.replace(/(\b(?:password|passwd|passphrase|pwd|pass|token|secret|api[_-]?key|apikey|credential|auth|authorization|private[_-]?key|access[_-]?token|refresh[_-]?token|client[_-]?secret|session[_-]?id|session|cookie|cookies|jwt|access[_-]?key|secret[_-]?key|id[_-]?token)\b\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;&}'"]+)/gi, '$1[REDACTED]')
  // KEY=value / export KEY=value / env assignments. Mask values of credential-looking names
  // and uppercase environment variable names. Quoted values retain their quotes.
  s = s.replace(/\b([A-Za-z0-9_]*?(?:PASSWORD|PASSWD|PASS|TOKEN|SECRET|API_KEY|APIKEY|ACCESS_KEY|SECRET_KEY|PRIVATE_KEY|CREDENTIAL|AUTH|COOKIE|SESSION_ID|MYSQL_PWD)[A-Za-z0-9_]*)(\s*=\s*)("[^"]*"|'[^']*'|[^\s;|&'"]+)/gi, '$1$2[REDACTED]')
  // One-time local broker requests and prose asking a process to send a token are credentials too.
  s = s.replace(/\b([A-Za-z_][A-Za-z0-9_]*(?:TOKEN|AUTH|SECRET|CREDENTIAL|BROKER_REQUEST|REQUEST)[A-Za-z0-9_]*)(\s*=\s*)(?:b|rb|br)?("[^"]*"|'[^']*')/gi, '$1$2[REDACTED]')
  s = s.replace(/((?:发送一行|send\s+(?:this\s+)?(?:one[- ]time\s+)?(?:token|request)))[ \t]+[A-Za-z0-9_+\/=-]{8,}/gi, '$1 [REDACTED]')
  // Keep ordinary uppercase non-secret parameters such as ROS_DOMAIN_ID=7; credential-looking names were handled above.
  // JSON-ish secret fields and common key=value in URLs/queries are covered above; add colon JSON.
  s = s.replace(/("(?:password|passwd|passphrase|pwd|token|secret|api[_-]?key|authorization|cookie|cookies|access[_-]?token|refresh[_-]?token|client[_-]?secret|private[_-]?key|session[_-]?id|session)"\s*:\s*)("[^"]*"|'[^']*'|[^,}\s'"]+)/gi, '$1"[REDACTED]"')
  // Control characters are stripped from summaries; tabs/newlines remain readable.
  s = s.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
  const redactedChanged = s !== initial
  let clipped = false
  if (s.length > maxChars) { s = s.slice(0, maxChars) + TRUNC; clipped = true }
  return { text: s, truncated: clipped || s.includes(TRUNC), redacted: redactedChanged }
}

export function redactCommand(input) {
  const r = redactText(input, MAX_COMMAND_CHARS)
  if (!r.truncated && utf8Length(r.text) <= MAX_COMMAND_BYTES) return { text: r.text, truncated: false, redacted: r.redacted }
  const room = MAX_COMMAND_BYTES - utf8Length(TRUNC)
  const t = truncateUtf8(r.text, room)
  if (r.truncated || t.truncated) return { text: t.text + TRUNC, truncated: true, redacted: r.redacted }
  return { text: t.text, truncated: false, redacted: r.redacted }
}

/**
 * Projection for text entering persistent records. It is analysis of a string only: nothing is executed.
 * Explicit literal write payloads are omitted before redaction/length truncation. Oversized inline scripts
 * lose their entire original prefix instead of being truncated to a still-sensitive 8 KiB blob.
 */
export function projectObservedCommand(input) {
  const raw = String(input ?? '').replace(/\r\n?/g, '\n')
  const originalBytes = utf8Length(raw)
  const inlineCode = /\b(?:python(?:3(?:\.\d+)?)?|node|ruby|perl|php|bash|zsh|powershell|pwsh)(?:\.exe)?\s+(?:-\s*[ce]|<<|<\()/i.test(raw)
  if (originalBytes > MAX_COMMAND_BYTES && inlineCode) {
    return { text: `[执行脚本正文未保存：原始 ${originalBytes} 字节，超过 ${MAX_COMMAND_BYTES} 字节上限；仅保留规则分类、必要路径与回执元数据]`, truncated: true, redacted: true, bodyOmitted: true, originalBytes }
  }
  let s = raw, bodyOmitted = false
  // printf/echo literal output redirected to a file, including append, inside the visible shell text.
  s = s.replace(/\b(printf|echo)\b((?:"[^"]*"|'[^']*'|[^;|&\n>])*?)(>>?)\s*((?:"[^"]*"|'[^']*'|[^\s;|&'"]+))/gi, (m, cmd, body, op, path) => { bodyOmitted = true; return `${cmd} [写入正文已省略] ${op} ${path}` })
  // Literal output piped into tee (an explicit file write).
  s = s.replace(/\b(printf|echo)\b((?:"[^"]*"|'[^']*'|[^;|&\n])*?)\|\s*((?:sudo\s+)?tee(?:\s+-\S+)*\s+[^;|&\n]+)/gi, (m, cmd, body, rest) => { bodyOmitted = true; return `${cmd} [写入正文已省略] | ${rest}` })
  // Here-document payload for cat writing to a file or a shell consuming stdin. Keep the syntax and stated size only.
  s = s.replace(/\b(cat)\b([^\n]*?>>?\s*[^\s;|&'"]+)[^\n]*<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\3[^\n]*\n([\s\S]*?)\n\4(?=\n|$)/gi, (m, cmd, redirect, q, delim, body) => { bodyOmitted = true; return `${cmd}${redirect} <<'${delim}'\n[写入正文已省略；提交 ${utf8Length(body)} 字节，${body.split('\n').length} 行]\n${delim}` })
  s = s.replace(/\b(cat)\b[^\n]*?<<-?\s*(['"]?)([A-Za-z_][A-Za-z0-9_]*)\2[^\n]*?(>>?\s*[^\s;|&'"]+)[^\n]*\n([\s\S]*?)\n\3(?=\n|$)/gi, (m, cmd, q, delim, redirect, body) => { bodyOmitted = true; return `${cmd} <<'${delim}' ${redirect}\n[写入正文已省略；提交 ${utf8Length(body)} 字节，${body.split('\n').length} 行]\n${delim}` })
  // Common visible script write calls: keep code/structure but omit literal content passed to write/write_text.
  s = s.replace(/\.(write_text|write)\s*\(\s*(?:[rbRB]?(['"]))([\s\S]*?)\2\s*\)/g, (m, fn, q) => { bodyOmitted = true; return `.${fn}('[写入正文已省略]')` })
  const safe = redactCommand(s)
  return { ...safe, redacted: safe.redacted || bodyOmitted, bodyOmitted }
}

export function safeResultSummary(input) {
  if (input === null || input === undefined) return null
  const raw = String(input).trim()
  if (!raw) return null
  const r = redactText(raw, MAX_RESULT_SUMMARY_CHARS)
  if (!r.truncated && utf8Length(r.text) <= MAX_RESULT_SUMMARY_BYTES) return r.text
  const room = MAX_RESULT_SUMMARY_BYTES - utf8Length(TRUNC)
  const t = truncateUtf8(r.text, room)
  return (r.truncated || t.truncated) ? t.text + TRUNC : t.text
}

/** Re-apply the same safe projection when showing/exporting older persisted rows. Source storage is untouched. */
export function protectRecordForOutput(record) {
  if (!record || typeof record !== 'object') return record
  const cmd = projectObservedCommand(record.summary)
  const result = safeResultSummary(record.resultSummary)
  const out = { ...record, summary: cmd.text, summaryTruncated: Boolean(record.summaryTruncated || cmd.truncated), evidence: (Array.isArray(record.evidence) ? record.evidence : []).map(x => projectObservedCommand(x).text), purposeHint: record.purposeHint ? redactText(record.purposeHint, 160).text || null : null, resultSummary: result }
  if (out.resultSummary && record.resultSummary && result !== record.resultSummary && !record.resultTruncated) out.resultTruncated = true
  if (record.ai && typeof record.ai === 'object') out.ai = { ...record.ai, purpose: record.ai.purpose ? redactText(record.ai.purpose, 500).text : record.ai.purpose, rationale: record.ai.rationale ? redactText(record.ai.rationale, 500).text : record.ai.rationale, knownEffect: record.ai.knownEffect ? redactText(record.ai.knownEffect, 600).text : record.ai.knownEffect, reason: record.ai.reason ? redactText(record.ai.reason, 400).text : record.ai.reason }
  return out
}

const QUERY_CMDS = new Set([
  'ls', 'll', 'dir', 'pwd', 'whoami', 'id', 'groups', 'uname', 'hostname', 'df', 'du', 'free', 'uptime', 'w', 'who', 'last', 'echo', 'printf',
  'ps', 'pgrep', 'ss', 'netstat', 'cat', 'head', 'tail', 'less', 'more', 'wc', 'grep', 'egrep', 'fgrep', 'rg', 'ag',
  'stat', 'file', 'readlink', 'realpath', 'which', 'whereis', 'type', 'printenv', 'date', 'cal', 'lsblk', 'lsusb',
  'lspci', 'lscpu', 'lsmod', 'dmesg', 'journalctl', 'lsof', 'fuser', 'pidof', 'vmstat', 'iostat', 'mpstat', 'sensors',
  'nvidia-smi', 'tree', 'diff', 'cmp', 'md5sum', 'sha256sum', 'cksum', 'nproc', 'getconf', 'locale', 'tty', 'arch',
  'timedatectl', 'hostnamectl', 'localectl', 'loginctl', 'systemd-analyze',
])

const DELETE_CMDS = new Set(['rm', 'rmdir', 'unlink', 'shred', 'srm', 'wipefs', 'wipe', 'erase'])
const CREATE_CMDS = new Set(['mkdir', 'touch', 'ln'])
const MODIFY_CMDS = new Set(['mv', 'cp', 'tee', 'truncate', 'patch', 'rsync', 'scp', 'dd', 'install', 'rename', 'rmtree'])
const SYSTEM_CMDS = new Set([
  'chmod', 'chown', 'chgrp', 'chattr', 'useradd', 'userdel', 'usermod', 'groupadd', 'groupdel', 'groupmod', 'passwd', 'chpasswd',
  'crontab', 'mount', 'umount', 'swapon', 'swapoff', 'iptables', 'ip6tables', 'nft', 'ufw', 'firewall-cmd', 'sysctl',
  'reboot', 'poweroff', 'shutdown', 'halt', 'telinit', 'update-alternatives', 'update-grub', 'modprobe', 'insmod', 'rmmod',
])
const SYSTEM_EXES = new Set([
  'apt', 'apt-get', 'aptitude', 'dpkg', 'snap', 'pip', 'pip3', 'conda', 'mamba', 'micromamba', 'yum', 'dnf', 'pacman',
  'systemctl', 'service', 'npm', 'pnpm', 'yarn', 'docker', 'podman', 'kubectl',
])
const INTERPRETERS = new Set(['python', 'python2', 'python3', 'pypy', 'pypy3', 'node', 'nodejs', 'ruby', 'perl', 'php', 'lua', 'Rscript', 'bash', 'sh', 'zsh', 'dash', 'ksh', 'fish', 'source', '.'])
const SHELLS = new Set(['bash', 'sh', 'zsh', 'dash', 'ksh', 'fish'])
const WRAPPERS = new Set(['sudo', 'doas', 'env', 'timeout', 'nohup', 'command', 'builtin', 'exec', 'nice', 'ionice', 'stdbuf', 'time'])

/** A small POSIX-ish lexer sufficient to keep quoted/logged examples from looking like commands. */
export function lexShell(text) {
  const segments = []
  let current = { words: [], redir: false, dynamic: false }
  let word = ''
  let inWord = false
  let quote = null
  let escaped = false
  let atWordStart = true
  const pushWord = () => {
    if (inWord) { current.words.push(word); word = ''; inWord = false; atWordStart = false }
  }
  const endSegment = () => {
    pushWord()
    if (current.words.length || current.redir || current.dynamic) segments.push(current)
    current = { words: [], redir: false, dynamic: false }
    atWordStart = true
  }
  const src = String(text ?? '')
  for (let i = 0; i < src.length; i++) {
    const c = src[i]
    if (escaped) { word += c; inWord = true; escaped = false; continue }
    if (quote === "'") {
      if (c === "'") quote = null
      else word += c
      inWord = true
      continue
    }
    if (quote === '"') {
      if (c === '\\' && i + 1 < src.length && /["\\$`\n]/.test(src[i + 1])) { escaped = true; inWord = true; continue }
      if (c === '\\') { word += c; inWord = true; continue }
      if (c === '"') { quote = null; continue }
      if (c === '$' && /[A-Za-z_{(@*#?$!0-9-]/.test(src[i + 1] || '')) current.dynamic = true
      if (c === '`') current.dynamic = true
      word += c; inWord = true; continue
    }
    if (c === '\\') { escaped = true; inWord = true; continue }
    if (c === "'" || c === '"') { quote = c; inWord = true; continue }
    if (c === '#' && atWordStart) { while (i + 1 < src.length && src[i + 1] !== '\n') i++; continue }
    if (c === '\n') { endSegment(); continue }
    if (c === '&' && src[i + 1] === '>') {
      pushWord(); i += 2
      if (src[i] === '>') i++
      let j = i + 1; while (j < src.length && /\s/.test(src[j])) j++
      let k = j; while (k < src.length && !/[\s;|&<>]/.test(src[k])) k++
      const target = src.slice(j, k)
      if (target !== '/dev/null') current.redir = true
      i = k - 1; atWordStart = true; continue
    }
    if (c === ';' || c === '&' || c === '|') {
      if ((c === '&' || c === '|') && src[i + 1] === c) i++
      // A single & after a word backgrounds the command; still a boundary.
      endSegment(); continue
    }
    if (c === '>') {
      const fd = /^(?:\d+|&)$/.test(word) ? word : null
      if (fd) { word = ''; inWord = false } else pushWord()
      if (src[i + 1] === '>' || src[i + 1] === '|') i++
      if (src[i + 1] === '&') {
        // 2>&1, 1>&2, >&-: descriptor duplication/close, not a data-file write.
        i += 2; while (i < src.length && /[0-9-]/.test(src[i])) i++
        i--; atWordStart = true; continue
      }
      if (fd) {
        let j = i + 1; while (j < src.length && /\s/.test(src[j])) j++
        let k = j; while (k < src.length && !/[\s;|&<>]/.test(src[k])) k++
        const target = src.slice(j, k)
        if (!['/dev/null', '/dev/stdout', '/dev/stderr'].includes(target)) current.redir = true
        i = k - 1; atWordStart = true; continue
      }
      current.redir = true
      atWordStart = true
      continue
    }
    if (c === '<') {
      pushWord()
      // Input redirection/read only; heredoc content is deliberately not interpreted.
      if (src[i + 1] === '<') i++
      if (src[i + 1] === '<') { i++; current.dynamic = true }
      atWordStart = true
      continue
    }
    if (/\s/.test(c)) { pushWord(); atWordStart = true; continue }
    if (c === '$' && /[A-Za-z_{(@*#?$!0-9-]/.test(src[i + 1] || '')) current.dynamic = true
    if (c === '`') current.dynamic = true
    if ('*?['.includes(c)) current.dynamic = true
    if (c === '~' && atWordStart) current.dynamic = true
    word += c; inWord = true; atWordStart = false
  }
  if (escaped) word += '\\'
  endSegment()
  return segments
}

function base(word) { return String(word).replace(/\\/g, '/').split('/').pop().toLowerCase() }

function stripWrappers(words) {
  const a = words.slice()
  let unknownWrapper = false
  for (let guard = 0; guard < 12 && a.length; guard++) {
    let cmd = base(a[0])
    while (/^[A-Za-z_][A-Za-z0-9_]*=/.test(a[0] || '')) a.shift()
    if (!a.length) break
    cmd = base(a[0])
    if (WRAPPERS.has(cmd)) {
      a.shift()
      if (cmd === 'timeout') {
        while (a.length && a[0].startsWith('-')) a.shift()
        if (a.length) a.shift() // duration
      } else if (cmd === 'sudo' || cmd === 'doas') {
        while (a.length && a[0].startsWith('-')) {
          const f = a.shift()
          if (['-u', '-g', '-p', '-C', '-h', '-U', '-r', '-t', '-D'].includes(f) && a.length) a.shift()
        }
      } else if (cmd === 'nice' || cmd === 'ionice') {
        while (a.length && a[0].startsWith('-')) {
          const f = a.shift()
          if (['-n', '-c'].includes(f) && a.length) a.shift()
        }
      } else if (cmd === 'stdbuf') {
        while (a.length && /^-(?:i|o|e)[0-9A-Za-z]*$/.test(a[0])) a.shift()
      } else {
        while (a.length && a[0].startsWith('-')) a.shift()
      }
      continue
    }
    // env VAR=x cmd, env -i VAR=x cmd
    if (cmd === 'env') { continue }
    break
  }
  return a
}

const SYSTEMCTL_VALUE_OPTIONS = new Set(['-H','-M','-t','-p','-n','-o','-s','--host','--machine','--type','--property','--lines','--output','--state','--root','--image','--signal','--kill-whom'])
const SYSTEMCTL_READ_ONLY = new Set([
  'status','is-active','is-enabled','is-failed','is-system-running','show','list-units','list-unit-files','list-timers','list-sockets','list-jobs',
  'list-dependencies','list-machines','list-automounts','list-paths','cat','help','get-default',
])
function systemctlAction(args) {
  for (let i = 0; i < args.length; i++) {
    const word = args[i]
    if (word === '--') return args[i + 1] || ''
    if (!word.startsWith('-') || word === '-') return word
    if (SYSTEMCTL_VALUE_OPTIONS.has(word)) i++
  }
  return ''
}
function sedInPlace(args) {
  for (let i = 0; i < args.length; i++) {
    const word = args[i]
    if (word === '--') return false
    if (word === '--in-place' || word.startsWith('--in-place=')) return true
    if (!word.startsWith('-') || word === '-') {
      // sed scripts are commonly the first positional argument; options may still follow after --.
      continue
    }
    const short = word.slice(1)
    for (let j = 0; j < short.length; j++) {
      const ch = short[j]
      if (ch === 'i') return true
      // -e and -f consume the rest of this word or the next argument as script data, not flags.
      if (ch === 'e' || ch === 'f') { if (j === short.length - 1) i++; break }
    }
  }
  return false
}
function isMutatingSystem(cmd, args) {
  const lower = args.map(x => x.toLowerCase())
  if (cmd === 'systemctl') {
    if (lower.some(x => x === '--version' || x === '--help' || x === '-h')) return false
    return !SYSTEMCTL_READ_ONLY.has(systemctlAction(args).toLowerCase())
  }
  if (cmd === 'service') return !lower.includes('status') && !lower.includes('--status-all')
  if (cmd === 'apt' || cmd === 'apt-get' || cmd === 'aptitude') return !lower.some(x => ['list','show','search','policy','depends','rdepends','changelog'].includes(x))
  if (cmd === 'dpkg') return lower.some(x => ['-i','--install','-r','--remove','-p','--purge','--configure','--unpack'].includes(x))
  if (cmd === 'snap') return !lower.some(x => ['list','info','find','connections','changes','services','version','--version'].includes(x))
  if (cmd === 'pip' || cmd === 'pip3' || cmd === 'conda' || cmd === 'mamba' || cmd === 'micromamba') return lower.some(x => ['install','uninstall','remove','update','upgrade','create','env'].includes(x))
  if (cmd === 'npm' || cmd === 'pnpm' || cmd === 'yarn') return lower.some(x => ['install','i','add','remove','uninstall','update','upgrade','link','unlink','publish'].includes(x))
  if (cmd === 'docker' || cmd === 'podman') return lower.some(x => ['run','start','stop','restart','rm','rmi','pull','build','exec','create','kill','system','network','volume'].includes(x))
  if (cmd === 'kubectl') return !lower.some(x => ['get','describe','logs','version','explain','cluster-info'].includes(x))
  if (cmd === 'sysctl') return lower.includes('-w') || lower.includes('--write') || lower.some(x => x.includes('='))
  return true
}

function classifySegment(seg, depth = 0) {
  const tags = new Set()
  const evidence = []
  let internalUnknown = false
  let primary = 'run'
  if (seg.redir) { tags.add('modify'); evidence.push('命令含输出/文件写入重定向') }
  const original = seg.words
  let words = stripWrappers(original)
  if (!words.length) return { tags: ['query'], primary: 'query', internalUnknown: false, evidence: seg.redir ? evidence : ['仅环境变量赋值或空命令'] }
  let cmd = base(words[0])
  let args = words.slice(1)

  if (SHELLS.has(cmd)) {
    const ci = args.findIndex(x => x === '-c' || x === '--command')
    if (ci >= 0 && args[ci + 1]) {
      if (depth < 2) {
        const inner = classifyCommand(args[ci + 1], depth + 1)
        inner.tags.forEach(t => tags.add(t)); inner.evidence.forEach(e => evidence.push(e))
        internalUnknown = internalUnknown || inner.internalUnknown
      } else { internalUnknown = true; evidence.push('嵌套 shell 字符串过深，内部影响未知') }
      tags.add('run')
    } else internalUnknown = true
  } else if (INTERPRETERS.has(cmd)) {
    internalUnknown = true
    tags.add('run')
    evidence.push(`脚本/解释器 ${cmd} 的内部行为不在文本记录范围`)
  } else if (DELETE_CMDS.has(cmd)) {
    tags.add('delete'); evidence.push(`命令 ${cmd} 命中删除迹象`)
  } else if (/^mkfs(?:\.|$)/.test(cmd)) {
    tags.add('delete'); tags.add('system'); evidence.push(`格式化类命令 ${cmd} 命中破坏性迹象`)
  } else if (cmd === 'find') {
    const danger = args.some(x => ['-delete', '-exec', '-execdir', '-ok', '-okdir', '-fprint', '-fls', '-fprintf'].includes(x))
    if (args.includes('-delete')) { tags.add('delete'); evidence.push('find 参数含 -delete') }
    if (danger) { internalUnknown = true; evidence.push('find 可执行/写入动作，内部影响未逐项分析') }
    else tags.add('query')
  } else if (cmd === 'sed') {
    if (sedInPlace(args)) { tags.add('modify'); evidence.push('sed 带原地编辑参数') }
    else if (args.some(x => /\b(?:w|e)\s+\S|\bsystem\s*\(/.test(x))) { internalUnknown = true; evidence.push('sed 脚本含可能写入或执行动作') }
    else tags.add('query')
  } else if (cmd === 'awk' || cmd === 'gawk' || cmd === 'mawk') {
    internalUnknown = true; evidence.push('awk 程序可能执行命令或写文件，内部影响未知')
  } else if (cmd === 'git') {
    const a = args.filter(x => !x.startsWith('-'))
    const sub = a[0]
    if (['status','log','diff','show','rev-parse','describe','blame','ls-files','ls-tree','shortlog'].includes(sub)) tags.add('query')
    else if (sub === 'branch' && !args.some(x => ['-d','-D','-m','-M','-c','-C','--delete','--move','--copy'].includes(x))) tags.add('query')
    else if (sub === 'clean') { tags.add('delete'); evidence.push('git clean 丢弃未跟踪内容') }
    else if (sub === 'reset' && args.includes('--hard')) { tags.add('delete'); tags.add('modify'); evidence.push('git reset --hard 可能丢弃工作区/暂存内容') }
    else if (['restore','checkout','switch'].includes(sub)) { tags.add('modify'); evidence.push(`git ${sub} 可能改变工作区`) }
    else if (['add','commit','mv','rm','stash','pull','merge','rebase','cherry-pick','revert'].includes(sub)) {
      tags.add('modify'); if (sub === 'rm') tags.add('delete')
      evidence.push(`git ${sub} 改变仓库或工作区状态`)
    } else { internalUnknown = true; evidence.push(`git ${sub || '(未知子命令)'} 影响需按具体参数判断`) }
  } else if (cmd === 'ip') {
    if (args.some(x => ['set','add','del','delete','change','replace','flush','append'].includes(x))) { tags.add('system'); evidence.push('ip 网络配置变更') }
    else tags.add('query')
  } else if (cmd === 'dd') {
    tags.add('modify'); evidence.push('dd 写数据到目标'); if (args.some(x => x.startsWith('of=/dev/'))) { tags.add('system'); evidence.push('dd 写入设备文件') }
  } else if (cmd === 'rsync') {
    tags.add('modify'); if (args.includes('--delete') || args.includes('--delete-before') || args.includes('--delete-after')) { tags.add('delete'); evidence.push('rsync 带 --delete 删除目标端多余文件') }
  } else if (cmd === 'truncate') {
    tags.add('modify'); evidence.push('truncate 可能缩短已有文件')
  } else if (cmd === 'tee') {
    tags.add('modify'); evidence.push('tee 写入文件')
  } else if (cmd === 'git' && args.includes('clean')) {
    tags.add('delete')
  } else if (DELETE_CMDS.has(cmd) || CREATE_CMDS.has(cmd) || MODIFY_CMDS.has(cmd) || SYSTEM_CMDS.has(cmd)) {
    if (DELETE_CMDS.has(cmd)) { tags.add('delete'); evidence.push(`命令 ${cmd} 命中删除迹象`) }
    else if (CREATE_CMDS.has(cmd)) { tags.add('create'); evidence.push(`命令 ${cmd} 命中新增迹象`) }
    else if (MODIFY_CMDS.has(cmd)) { tags.add('modify'); evidence.push(`命令 ${cmd} 命中写入/修改迹象`) }
    else if (SYSTEM_CMDS.has(cmd)) { tags.add('system'); evidence.push(`命令 ${cmd} 命中系统状态变更迹象`) }
  } else if (SYSTEM_EXES.has(cmd)) {
    if (isMutatingSystem(cmd, args)) { tags.add('system'); evidence.push(`命令 ${cmd} 可能改变软件或服务状态`) }
    else tags.add('query')
  } else if (['colcon','catkin_make','make','ninja','cmake','msbuild','gradle','mvn'].includes(cmd)) {
    if (cmd === 'colcon' && args[0] && args[0] !== 'build' && args[0] !== 'test') tags.add('query')
    else { tags.add('modify'); evidence.push(`构建命令 ${cmd} 通常写入构建产物`) }
  } else if (['ros2','rostopic','rosnode','rosservice','rosparam','rosbag'].includes(cmd)) {
    const group = args[0] || ''; const action = args[1] || ''
    if (cmd === 'ros2') {
      const readonly = {
        node: ['list'], topic: ['list','echo','info','type','find','hz','bw'], service: ['list','type','find'],
        interface: ['list','show','packages'], pkg: ['list','executables','prefix','xml','show'], action: ['list','type','info'],
        component: ['list','types','info','check'], doctor: [''], wtf: [''], jobs: ['list'], multicast: ['check'],
        extension: ['list','info'], param: ['get','list','describe','dump'], bag: ['info'],
      }
      if (['run','launch'].includes(group)) { tags.add('run'); internalUnknown = true; evidence.push(`ros2 ${group} 启动的进程内部行为未知`) }
      else if (group === 'topic' && action === 'pub') { tags.add('device'); tags.add('run'); evidence.push('ros2 topic pub 可能向设备发布消息，设备实际动作/状态变化未确认') }
      else if ((group === 'service' && action === 'call') || (group === 'action' && ['send_goal','send'].includes(action))) { tags.add('device'); tags.add('run'); evidence.push(`ros2 ${group} ${action} 可能请求设备执行动作，实际效果未确认`) }
      else if (group === 'param' && action === 'delete') { tags.add('delete'); tags.add('modify'); evidence.push('ros2 param delete 移除参数对象（参数变更，不是文件删除）') }
      else if (group === 'param' && ['set','load'].includes(action)) { tags.add('modify'); evidence.push(`ros2 param ${action} 修改参数值`) }
      else if (group === 'bag' && action === 'record') { tags.add('run'); tags.add('modify'); evidence.push('ros2 bag record 启动录制并写入输出文件') }
      else if (group === 'bag' && action === 'play') { tags.add('run'); tags.add('device'); evidence.push('ros2 bag play 向设备/中间件回放消息，可能影响运行状态') }
      else if (group === 'daemon' && ['start','stop'].includes(action)) { tags.add('run'); internalUnknown = true; evidence.push(`ros2 daemon ${action} 改变 ROS 守护进程`) }
      else if (readonly[group]?.includes(action)) { tags.add('query'); evidence.push(`ros2 ${group} ${action || ''} 查询迹象（规则判断为只读子命令，未见写入参数）`) }
      else { tags.add('run'); internalUnknown = true; evidence.push(`ros2 ${group || '(空)'} ${action || ''} 需按具体子命令判断`) }
    } else if (cmd === 'rosparam' && args[0] === 'delete') { tags.add('delete'); tags.add('modify'); evidence.push('rosparam delete 移除参数服务器对象（不是文件删除）') }
    else if (cmd === 'rosparam' && ['set','load'].includes(args[0])) { tags.add('modify'); evidence.push('rosparam 修改参数服务器') }
    else if (cmd === 'rosbag' && ['record','play'].includes(args[0])) { tags.add('run'); internalUnknown = true; if (args[0] === 'record') tags.add('modify'); if (args[0] === 'play') tags.add('device') }
    else { tags.add('query'); evidence.push(`${cmd} 属于 ROS 只读查询迹象`) }
  } else if (cmd === 'pytest' || cmd === 'ctest' || ['roslaunch','rosrun','roscore'].includes(cmd)) {
    internalUnknown = true; tags.add('run'); evidence.push(`运行 ${cmd}，内部影响未知`)
  } else if (cmd === 'pkill' || cmd === 'kill' || cmd === 'killall' || cmd === 'systemctl' || cmd === 'reboot') {
    tags.add('system'); evidence.push(`命令 ${cmd} 改变进程或系统状态`)
  } else if (QUERY_CMDS.has(cmd)) {
    // A couple of query-looking commands have mutation modes.
    if (cmd === 'find') tags.add('query')
    else if (cmd === 'journalctl' && args.some(x => x === '--vacuum-time' || x === '--vacuum-size' || x === '--rotate' || x === '--flush' || x === '--sync')) { tags.add('system'); evidence.push('journalctl 清理或轮转日志') }
    else if (cmd === 'hostnamectl' && args.some(x => ['set-hostname','set-chassis','set-icon-name','set-location','set-deployment'].includes(x))) { tags.add('system'); evidence.push('hostnamectl 修改主机配置') }
    else if (cmd === 'timedatectl' && args.some(x => ['set-time','set-timezone','set-ntp','set-local-rtc'].includes(x))) { tags.add('system'); evidence.push('timedatectl 修改时间配置') }
    else if (cmd === 'localectl' && args.some(x => x.startsWith('set-'))) { tags.add('system'); evidence.push('localectl 修改本地化配置') }
    else { tags.add('query'); evidence.push(`命令 ${cmd} 属于查询类文本模式（规则判断，未验证实际效果）`) }
  } else {
    tags.add('run'); internalUnknown = true; evidence.push(`未识别的程序 ${cmd || '(空)'}，内部影响未知`)
  }
  if (seg.dynamic) { internalUnknown = true; evidence.push('命令含命令替换/动态构造，实际参数未完全展开') }
  // Explicit command names that mutate but may be caught above after dynamic wrappers.
  if (tags.size === 0) { tags.add('run'); internalUnknown = true }
  // If only "run" plus internal unknown, primary run. Otherwise choose attention order.
  const order = ['delete','system','modify','create','device','query','run']
  primary = order.find(t => tags.has(t) && t !== 'run') || 'run'
  if (internalUnknown && primary === 'query') primary = 'run'
  return { tags: [...tags], primary, internalUnknown, evidence }
}

/** Classify every statement in a single tool call; multiple impacts are retained on one record. */
export function classifyCommand(text, depth = 0) {
  const clean = String(text ?? '')
  const segs = lexShell(clean)
  const tags = new Set(); const evidence = []; let internalUnknown = false
  if (!segs.length) return { primary: 'run', tags: ['run'], internalUnknown: true, evidence: ['命令为空或无法解析'], ruleVersion: RULE_VERSION }
  for (const seg of segs) {
    const r = classifySegment(seg, depth)
    r.tags.forEach(t => tags.add(t)); r.evidence.forEach(e => { if (!evidence.includes(e)) evidence.push(e) })
    internalUnknown = internalUnknown || r.internalUnknown
  }
  // Do not scan quoted strings or printed examples. Unquoted wrappers such as xargs are left as
  // run/internal-unknown unless their own tokens establish an effect.
  const order = ['delete','system','modify','create','device','query','run']
  let primary = order.find(t => tags.has(t) && t !== 'run') || 'run'
  if (internalUnknown && primary === 'query') primary = 'run'
  if (!tags.has('run') && !['delete','system','modify','create','query'].some(t => tags.has(t))) tags.add('run')
  return { primary, tags: [...tags], internalUnknown, evidence: evidence.length ? evidence : (tags.has('query') ? ['规则判断为查询类文本，未验证实际效果'] : ['未命中明确写入/删除/查询模式']), ruleVersion: RULE_VERSION }
}

/** Detect visible SSH client usage in arbitrary tool arguments. This is heuristic only. */
export function detectExternalSsh(text) {
  const raw = String(text ?? '')
  if (!raw.trim() || raw.length > 200_000) return null
  // Full-line comments are documentation, not executed client calls.
  const s = raw.split(/\r?\n/).map(line => line.trimStart().startsWith('#') ? '' : line).join('\n')
  const evidence = []
  // Concrete client invocations at a shell command position, not arbitrary words in prose.
  const commandPos = /(?:^|[\n\r;|&(]|\b(?:then|do|else)\b|\b(?:Start-Process|Invoke-Expression|iex)\s+(?:-FilePath\s+)?|\b(?:subprocess\.(?:run|call|Popen|check_output)|os\.system|execSync|spawnSync)\s*\(\s*\[?\s*)["']?(?:[\w./\\:-]*[/\\])?(ssh|scp|sftp|plink|pscp|sshpass)(?:\.exe)?["']?(?=\s|["'\],;)]|$)/im
  // For general shell/PowerShell text, a client-looking word inside a quoted argument is data, not a command position.
  // Code passed explicitly to an interpreter (-c/Command) is still examined as code.
  const commandProbe = /^\s*(?:(?:python\S*|node|powershell|pwsh|bash|sh)\S*\s+-(?:c|Command)\b|(?:import|from)\s|(?:subprocess\.|os\.system|execSync|spawnSync))/i.test(s) ? s : s.replace(/"(?:\\.|[^"\\])*"|'[^']*'/g, '""')
  const indirect = powerShellIndirect(raw)
  const commandHit = commandProbe.match(commandPos)
  if (commandHit) {
    evidence.push(`可见 ${commandHit[1] || 'SSH'} 客户端调用`)
  }
  if (indirect) evidence.push('从可见 PowerShell 赋值解析到 SSH 客户端调用（未执行脚本）')
  // A printed/logged string that merely contains library-looking text is not connection code.
  // Keep the original when the text itself is an invocation such as python -c "import paramiko...".
  const printingText = /^(?:print\s*\(|echo\b|printf\b|Write-Output\b|Write-Host\b|console\.log\s*\()/i.test(s.trim())
  const libText = printingText ? s.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'/g, '""').replace(/(^|\s)#.*$/gm, '$1') : s
  if (/(?:\bimport\s+(?:paramiko|fabric|asyncssh|netmiko)\b|\bfrom\s+(?:paramiko|fabric|asyncssh|netmiko)(?:\.\w+)*\s+import\b)/.test(libText)) evidence.push('代码导入 SSH 客户端库')
  if (/\b(?:paramiko\.SSHClient|paramiko\.Transport|fabric\.Connection|asyncssh\.connect|netmiko\.ConnectHandler)\s*\(/.test(libText)) evidence.push('代码创建 SSH 连接对象')
  const pyApi = /\b(?:SSHClient|Transport)\s*\([^)]*\)\s*\.connect\s*\(|\.connect\s*\([^)]*(?:hostname|host|username|port)[^)]*\)/.test(libText) && /paramiko|asyncssh|netmiko|fabric/i.test(libText)
  if (pyApi) evidence.push('可见 Python SSH 连接调用')
  const psNet = /\bNew-Object\s+(?:System\.)?Net\.Sockets\.TcpClient\b|\bNet\.Sockets\.TcpClient\s*\(/.test(s) && /\b(?:22|ssh|sshd)\b/i.test(s)
  if (psNet) evidence.push('可见 PowerShell TCP/SSH 连接代码')
  if (!evidence.length) return null
  return { confidence: Boolean(commandHit) || Boolean(indirect) || pyApi ? 'likely' : 'heuristic', evidence }
}

export function summarizeToolArgs(args) {
  if (args === null || args === undefined) return ''
  if (typeof args === 'string') return args
  if (typeof args !== 'object') return String(args)
  for (const key of ['command', 'cmd', 'script', 'code', 'expression', 'content']) {
    if (typeof args[key] === 'string' && args[key].trim()) return args[key]
  }
  try {
    return Object.entries(args).map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`).join('\n')
  } catch { return '[无法展开的参数]' }
}

export function summarizeAction(toolName, args) {
  if (!args || typeof args !== 'object') return `${toolName} ${summarizeToolArgs(args)}`.trim()
  // Common non-shell remote tools have paths or text arguments rather than shell commands.
  const keys = ['command', 'cmd', 'script', 'code', 'expression']
  for (const key of keys) if (typeof args[key] === 'string') return args[key]
  if (typeof args.path === 'string') return `${toolName} ${args.path}`
  if (typeof args.file_path === 'string') return `${toolName} ${args.file_path}`
  if (typeof args.pattern === 'string') return `${toolName} ${args.pattern}`
  return `${toolName} ${summarizeToolArgs(args)}`.trim()
}

export function isExternalCandidate(toolName, args) {
  return analyzeExternalSsh(toolName, args)
}

const EXEC_TOOLS = new Set(['pwsh','powershell','bash','sh','shell','terminal','terminal_send','exec','run','run_command','execute','python','python3','node','cua_run_code','ssh_trace_probe_shell'])
function isExecutableTool(toolName) {
  const n = String(toolName || '').toLowerCase()
  if (n === 'run_code' || n.includes('probe_native')) return false
  return EXEC_TOOLS.has(n) || /(?:^|[_.-])(shell|pwsh|powershell|bash|terminal|exec|command|python)(?:$|[_.-])/.test(n)
}

/** Only execution-capable tools expose command/code fields to passive analysis. File writes and doc edits never do. */
export function externalExecutionText(toolName, args) {
  if (!isExecutableTool(toolName) || !args || typeof args !== 'object') return ''
  for (const key of ['command', 'cmd', 'script', 'code']) if (typeof args[key] === 'string') return args[key]
  if (typeof args.input === 'string' && /terminal|pwsh|powershell|shell/i.test(String(toolName))) return args.input
  return ''
}

function sshClientName(word) {
  const b = base(word).toLowerCase()
  for (const name of ['ssh','scp','sftp','plink','putty','pscp']) {
    if (b === name || b === `${name}.exe` || b.endsWith(`${name}.exe`)) return name
  }
  return b.replace(/\.exe$/i, '')
}

/** Re-quote one already lexed static argument without changing its literal value. Dynamic words are never quoted here. */
function staticRemoteWord(word) {
  const w = String(word)
  if (!w) return "''"
  if (/^[\p{L}\p{N}_@%+=:,./-]+$/u.test(w)) return w
  return "'" + w.replace(/'/g, "'\\''") + "'"
}

/** Extract every visible remote command fragment, including Windows ssh.exe and multiple clients in one tool input. */
/** Resolve only literal PowerShell variables used to launch a visible SSH client; never invokes PowerShell. */
function powerShellIndirect(input) {
  const raw = String(input ?? '')
  if (!/\$[A-Za-z_]\w*\s*=/.test(raw) || !/(?:ssh|scp|sftp)(?:\.exe)?/i.test(raw)) return null
  const literals = new Map(), aliases = new Map(), hereNames = new Set()
  for (const m of raw.matchAll(/\$([A-Za-z_]\w*)\s*=\s*@'\s*\r?\n([\s\S]*?)\r?\n'@/g)) { literals.set(m[1].toLowerCase(), m[2]); hereNames.add(m[1].toLowerCase()) }
  for (const m of raw.matchAll(/\$([A-Za-z_]\w*)\s*=\s*"((?:\\.|[^"\\])*)"/g)) literals.set(m[1].toLowerCase(), m[2].replace(/\\"/g, '"'))
  for (const m of raw.matchAll(/\$([A-Za-z_]\w*)\s*=\s*\$([A-Za-z_]\w*)\.Replace\s*\(/g)) aliases.set(m[1].toLowerCase(), m[2].toLowerCase())
  const resolve = (name, seen = new Set()) => { const k = String(name).replace(/^\$/,'').toLowerCase(); if (seen.has(k)) return null; seen.add(k); const a = aliases.get(k); if (a) return resolve(a, seen); const v = literals.get(k); return v && !/[`\r\n]/.test(v) ? v : null }
  const invoke = /&\s*['"]?\$([A-Za-z_]\w*)['"]?\s+([^;\r\n]+)/.exec(raw)
  if (invoke) {
    const exe = resolve(invoke[1]); if (exe && /(?:^|[\\/])(?:ssh|scp|sftp)(?:\.exe)?$/i.test(exe.trim())) {
      const args = invoke[2].replace(/\$([A-Za-z_]\w*)/g, (all, name) => { const v = resolve(name); return v !== null ? v : all })
      return { invocation: `${exe} ${args}`, literals, aliases }
    }
  }
  // Here-string passed to Start-Process, or a literal string assigned to an invocation variable.
  const skeleton = raw.replace(/\$([A-Za-z_]\w*)\s*=\s*@'\s*\r?\n[\s\S]*?\r?\n'@/g, '$1=""')
  for (const [name, body] of literals) {
    if (hereNames.has(name) && !new RegExp(`(?:Start-Process|&\\s*powershell(?:\\.exe)?)[^\\r\\n]*\\$${name}\\b`, 'i').test(skeleton)) continue
    const m = /&\s*(['"]?)([^\s'"]*(?:ssh|scp|sftp)(?:\.exe)?)\1\s+([^\r\n]+)/i.exec(body)
    if (m) return { invocation: `${m[2]} ${m[3]}`, literals, aliases }
  }
  return null
}

/** Split only top-level visible command boundaries. Quoted literals, write bodies and substitutions stay intact. */
export function splitVisibleOperations(input) {
  const s = String(input ?? ''), out = []
  let start = 0, quote = null, depth = 0, conditional = false
  const push = (end) => { const text = s.slice(start, end).trim(); if (text) { out.push({ text, conditional }); conditional = false } }
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (quote) { if (ch === quote && (quote === "'" || s[i - 1] !== '\\')) quote = null; continue }
    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; continue }
    if (ch === '(' || ch === '{') { depth++; continue }
    if (ch === ')' || ch === '}') { depth = Math.max(0, depth - 1); continue }
    if (depth > 0) continue
    if (ch === ';' || ch === '\n') { push(i); start = i + 1; continue }
    if ((ch === '&' && s[i + 1] === '&') || (ch === '|' && s[i + 1] === '|')) { push(i); conditional = true; start = i + 2; i++; continue }
  }
  push(s.length)
  return out.length ? out : [{ text: s.trim(), conditional: false }].filter(x => x.text)
}

function staticPyString(source) {
  const s = String(source || '').trim(), q = s[0]
  if (q !== "'" && q !== '"') return null
  const triple = s.startsWith(q.repeat(3)), end = triple ? q.repeat(3) : q
  if (!s.endsWith(end) || s.length < 2 * end.length) return null
  const body = s.slice(end.length, -end.length)
  if (triple ? body.includes(end) : new RegExp(`(^|[^\\\\])(\\\\\\\\)*${q}`).test(body)) return null
  return body.replace(/\\(n|r|t|\\|'|")/g, (m, c) => ({ n: '\n', r: '\r', t: '\t', '\\': '\\', "'": "'", '"': '"' }[c] ?? m))
}
/** Literal remote commands passed to asyncssh connection.run; no Python/script execution or password inspection. */
function asyncSshLiteralCommands(text) {
  const raw = String(text || '')
  if (!/\basyncssh\b/.test(raw) || !/(?:asyncssh\.connect|\w+\.run)\s*\(/.test(raw)) return []
  const pyVars = new Map()
  for (const m of raw.matchAll(/^[ \t]*([A-Za-z_]\w*)[ \t]*=[ \t]*(\d+)[ \t\r]*(?:#[^\r\n]*)?$/gm)) pyVars.set(m[1], m[2])
  for (const m of raw.matchAll(/^[ \t]*([A-Za-z_]\w*)[ \t]*(?::[^=\r\n]+)?=[ \t]*(?=(?:'''|"""|'|"))/gm)) {
    const rest = raw.slice(m.index + m[0].length)
    const lit = /^(?:'''[\s\S]*?'''|"""[\s\S]*?"""|'(?:\\.|[^'\\\r\n])*'|"(?:\\.|[^"\\\r\n])*")/.exec(rest)?.[0]
    const value = lit ? staticPyString(lit) : null
    if (value !== null) pyVars.set(m[1], value)
  }
  const varMatch = /\b(?:asyncssh\.connect|await\s+asyncssh\.connect|async\s+with\s+asyncssh\.connect)\s*\(/.exec(raw)
  if (!varMatch) return []
  const startParen = raw.indexOf('(', varMatch.index)
  let endParen = startParen + 1, depth = 1, quote = null, triple = false
  for (; endParen < raw.length && depth; endParen++) {
    const c = raw[endParen]
    if (quote) { if (c === '\\') { endParen++; continue } if (triple ? raw.startsWith(quote.repeat(3), endParen) : c === quote) { if (triple) { endParen += 2; triple = false } quote = null } continue }
    if (c === "'" || c === '"') { quote = c; triple = raw.startsWith(c.repeat(3), endParen); if (triple) endParen += 2; continue }
    if (c === '(') depth++; else if (c === ')') depth--
  }
  if (depth) return []
  const args = raw.slice(startParen + 1, endParen - 1)
  const literalArg = key => { const m = new RegExp(`\\b${key}\\s*=\\s*(['"])([^'"\\r\\n]+)\\1`).exec(args); return m ? m[2] : null }
  const assigned = key => { const m = new RegExp(`^\\s*${key}\\s*=\\s*(['"])([^'"\\r\\n]+)\\1`, 'm').exec(raw); return m ? m[2] : null }
  const positionalLiteral = /^\s*(['"])([^'"\r\n]+)\1/.exec(args)?.[2] || null
  const posHost = /^\s*([A-Za-z_]\w*)\s*[,)]/.exec(args)?.[1] || null
  const host = literalArg('host') || literalArg('hostname') || assigned('HOST') || assigned('host') || positionalLiteral || (posHost ? pyVars.get(posHost) : null) || null
  const portRef = /\bport\s*=\s*(\d+|[A-Za-z_]\w*)/.exec(args)?.[1]
  const portText = portRef ? (/^\d+$/.test(portRef) ? portRef : pyVars.get(portRef)) : null
  const userRef = literalArg('username') || literalArg('user') || assigned('USER') || assigned('username')
  const user = userRef || pyVars.get(/\b(?:username|user)\s*=\s*([A-Za-z_]\w*)/.exec(args)?.[1]) || null
  if (!host) return []
  const after = raw.slice(endParen)
  const asVar = /^\s*as\s+(\w+)/.exec(after)?.[1]
  const assignedConn = /(\w+)\s*=\s*(?:await\s+)?$/.exec(raw.slice(Math.max(0, varMatch.index - 80), varMatch.index))?.[1]
  const names = [...new Set([asVar, assignedConn].filter(Boolean))]
  if (!names.length) return []
  const destination = `${user ? user + '@' : ''}${host}`, found = []
  for (const name of names) {
    const call = new RegExp(`\\b${name}\\.run\\s*\\(`, 'g')
    for (const m of after.matchAll(call)) {
      const rest = after.slice(m.index + m[0].length)
      const literal = /^\s*('''[\s\S]*?'''|"""[\s\S]*?"""|'(?:\\.|[^'\\\r\n])*'|"(?:\\.|[^"\\\r\n])*")/.exec(rest)?.[1] || null
      const variable = /^\s*([A-Za-z_]\w*)\s*(?:[,)]|$)/.exec(rest)?.[1] || null
      const remote = literal ? staticPyString(literal) : (variable ? pyVars.get(variable) : null)
      if (remote && remote.trim()) found.push({ remote, transfer: false, client: 'asyncssh', destination, port: portText })
    }
  }
  return found
}

const SSH_SHORT_VALUE = new Set(['B','b','c','D','E','e','F','I','i','J','L','l','m','O','o','P','p','Q','R','S','W','w'])

export function extractSshRemoteCommands(text) {
  const py = asyncSshLiteralCommands(text)
  if (py.length) return py
  const indirect = powerShellIndirect(text)
  const segments = lexShell(String(indirect ? indirect.invocation : text ?? ''))
  const consumesValue = new Set(['-b','-c','-D','-E','-e','-F','-I','-i','-J','-L','-l','-m','-O','-o','-p','-Q','-R','-S','-W','-w'])
  const found = []
  for (const seg of segments) {
    for (let i = 0; i < seg.words.length; i++) {
      const token = String(seg.words[i])
      const cmd = sshClientName(token)
      if (cmd === 'scp' || cmd === 'sftp' || cmd === 'pscp') {
        let a = i + 1
        const valueOpts = new Set(['-P','-i','-o','-F','-l','-S','-c','-J','-b','-R','-s'])
        while (a < seg.words.length && String(seg.words[a]).startsWith('-')) { a += valueOpts.has(seg.words[a]) ? 2 : 1 }
        let destination = null, intent = false
        for (; a < seg.words.length; a++) {
          const w = String(seg.words[a]); if (/^[A-Za-z]:[\\/]/.test(w)) continue
          const remoteForm = /^((?:[^@\s]+@)?(?:\[[^\]]+\]|[A-Za-z0-9_.-]+)):/.exec(w)
          if (remoteForm) { destination = remoteForm[1]; intent = true; break }
          if (cmd === 'sftp' && /^[^@\s]+@[^\s]+$/.test(w)) { destination = w; break }
        }
        found.push({ remote: '', transfer: true, client: cmd, destination, transferIntent: intent }); continue
      }
      if (cmd !== 'ssh' && cmd !== 'plink' && cmd !== 'putty') continue
      let j = i + 1, port = null, localMode = null
      while (j < seg.words.length) {
        const w = String(seg.words[j])
        if (!w.startsWith('-') || w === '-') break
        if (w === '--') { j++; break }
        // OpenSSH ssh only uses short options; parse clusters and attached values so values cannot
        // impersonate local-mode flags and destination/remote arguments are never treated as options.
        if (cmd === 'ssh' && !w.startsWith('--')) {
          let consumesNext = false
          for (let k = 1; k < w.length; k++) {
            const ch = w[k]
            if (SSH_SHORT_VALUE.has(ch)) {
              let value
              if (k + 1 < w.length) value = w.slice(k + 1)
              else if (j + 1 < seg.words.length) { value = String(seg.words[j + 1]); consumesNext = true }
              if (ch === 'p' && /^\d{1,5}$/.test(value || '') && +value > 0 && +value <= 65535) port ??= String(+value)
              if (ch === 'Q') localMode = localMode === 'config' ? localMode : 'query'
              break
            }
            if (ch === 'G') localMode = 'config'
            else if (ch === 'V' && !localMode) localMode = 'version'
          }
          j += consumesNext ? 2 : 1
          if (localMode) break
          continue
        }
        if (cmd === 'ssh') { j++; continue }
        j += consumesValue.has(w) ? 2 : 1
      }
      if (localMode) {
        found.push({ remote: '', transfer: false, client: 'ssh', destination: null, local: true, localMode })
        break
      }
      if (j >= seg.words.length) { found.push({ remote: '', transfer: false, client: cmd, destination: null }); break }
      const destination = seg.words[j]; j++
      const remoteWords = seg.words.slice(j)
      // A single quoted remote-command argument already carries its own shell syntax; preserve it verbatim.
      // Separate argv tokens were de-quoted by our lexer and must be safely re-quoted to keep spaces/empty args.
      const remote = remoteWords.length === 1 ? String(remoteWords[0]) : (seg.dynamic ? remoteWords.join(' ') : remoteWords.map(staticRemoteWord).join(' '))
      found.push({ remote, transfer: false, client: cmd, destination, ...(port ? { port } : {}) })
      break
    }
  }
  return found
}

/** Backward-compatible first fragment; analysis uses all fragments via extractSshRemoteCommands. */
export function extractSshRemoteCommand(text) {
  return extractSshRemoteCommands(text)[0] || null
}

/** Unified external candidate analysis: heuristic confirmation stays separate from inferred command impact. */
export function analyzeExternalSsh(toolName, args) {
  const text = externalExecutionText(toolName, args)
  if (!text) return null
  const hit = detectExternalSsh(text)
  if (!hit) return null
  const parsedAll = extractSshRemoteCommands(text)
  const lines = text.split(/\r?\n/).filter(l => !l.trimStart().startsWith('#') && /ssh|scp|sftp|plink|pscp|sshpass|paramiko|fabric|asyncssh|netmiko/i.test(l)).slice(0, 3).join('\n')
  const displayText = lines || text.slice(0, 800)
  let classification
  if (parsedAll.length) {
    const tags = new Set()
    const evidence = []
    let internalUnknown = false
    let firstPrimary = null
    for (let k = 0; k < parsedAll.length; k++) {
      const parsed = parsedAll[k]
      if (parsed.local) {
        const mode = parsed.localMode === 'version' ? '版本查询（-V）' : parsed.localMode === 'query' ? '算法查询（-Q）' : '配置查询（-G）'
        tags.add('query')
        evidence.push(`片段${k + 1}（本地 OpenSSH ${mode}）：本地查询；不建立连接，不执行远端命令`)
        if (!firstPrimary) firstPrimary = 'query'
        continue
      }
      const where = `片段${k + 1}${parsed.destination ? `（目标 ${parsed.destination}）` : ''}`
      if (parsed.transfer && parsed.transferIntent === false) {
        tags.add('run'); internalUnknown = true
        evidence.push(`${where}：仅见打开 ${parsed.client} 客户端；未确认上传、下载或远端文件变化`)
        if (!firstPrimary) firstPrimary = 'run'
      } else if (parsed.transfer) {
        for (const t of ['modify', 'run']) tags.add(t)
        internalUnknown = true
        evidence.push(`${where}：可见 ${parsed.client} 文件传输客户端调用；目标文件变化未确认`)
        if (!firstPrimary) firstPrimary = 'modify'
      } else if (parsed.remote) {
        const inner = classifyCommand(parsed.remote)
        for (const t of inner.tags) tags.add(t)
        if (inner.internalUnknown) internalUnknown = true
        if (!firstPrimary) firstPrimary = inner.primary
        evidence.push(`${where}：远端命令文本规则：${inner.evidence.join('；')}`)
      } else {
        tags.add('run'); internalUnknown = true
        if (!firstPrimary) firstPrimary = 'run'
        evidence.push(`${where}：识别到 SSH 客户端，但未解析出远端命令；远端实际执行与内部影响未确认`)
      }
    }
    const order = ['delete','system','modify','create','device','query','run']
    const primary = order.find(t => tags.has(t) && t !== 'run') || firstPrimary || 'run'
    evidence.push(parsedAll.some(p => !p.local)
      ? '仅从外部工具参数解析；远端目标与实际执行、结果均未确认'
      : '仅从外部工具参数解析；未建立连接、未执行远端命令，实际输出未确认')
    classification = { primary, tags: [...tags], internalUnknown, evidence, ruleVersion: RULE_VERSION }
  } else {
    classification = { primary: 'run', tags: ['run'], internalUnknown: true, evidence: ['识别到外部 SSH 客户端/连接代码，但未能解析远端命令', '远端实际执行与内部影响未确认'], ruleVersion: RULE_VERSION }
  }
  return { ...hit, classification, displayText }
}

export function truncateUtf8(input, maxBytes) {
  const s = String(input ?? '')
  if (utf8Length(s) <= maxBytes) return { text: s, truncated: false }
  let out = ''; let bytes = 0
  for (const ch of s) {
    const n = utf8Length(ch)
    if (bytes + n > maxBytes) break
    out += ch; bytes += n
  }
  return { text: out, truncated: true }
}
