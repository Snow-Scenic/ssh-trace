/**
 * Conservative, text-only command argument model for semantic evidence.
 * It never executes a shell, resolves filesystem links, expands variables or reads scripts.
 * Option vocabulary is intentionally per-command: a letter inside a long option is not a short option.
 */
import { lexShell } from './policy.js'

const UNKNOWN = Object.freeze({ supported: false })
const base = w => String(w || '').replace(/\\/g, '/').split('/').pop().toLowerCase().replace(/\.exe$/, '')

function parseOptions(args, spec = {}) {
  const shorts = spec.short || {}, longs = spec.long || {}, positionals = [], flags = new Set(), values = {}, known = []
  let uncertain = false, end = false
  const apply = (def, name, value) => {
    if (!known.includes(name)) known.push(name)
    for (const f of def.flags || []) flags.add(f)
    if (def.value === 'required' && value === undefined) uncertain = true
    else if (value !== undefined) (values[def.key || name] ||= []).push(value)
  }
  for (let i = 0; i < args.length; i++) {
    const w = args[i]
    if (end || w === '-' || !w.startsWith('-')) { positionals.push(w); continue }
    if (w === '--') { end = true; continue }
    if (w.startsWith('--')) {
      const eq = w.indexOf('='), name = eq >= 0 ? w.slice(0, eq) : w, attached = eq >= 0 ? w.slice(eq + 1) : undefined
      const def = longs[name.slice(2)]
      if (!def) { uncertain = true; continue }
      if (def.value === 'required') {
        if (attached !== undefined) apply(def, name, attached)
        else if (i + 1 < args.length) apply(def, name, args[++i])
        else uncertain = true
      } else if (attached !== undefined && def.value !== 'optional') uncertain = true
      else apply(def, name, attached)
      continue
    }
    const chars = w.slice(1)
    for (let j = 0; j < chars.length; j++) {
      const ch = chars[j], def = shorts[ch], name = '-' + ch
      if (!def) { uncertain = true; break }
      if (def.value === 'required') {
        let attached = chars.slice(j + 1)
        if (attached.startsWith('=')) attached = attached.slice(1)
        if (attached) apply(def, name, attached)
        else if (i + 1 < args.length) apply(def, name, args[++i])
        else uncertain = true
        break
      }
      apply(def, name, undefined)
    }
  }
  return { positionals, flags, values, known, uncertain }
}

function normalizePath(raw, ctx = {}) {
  if (typeof raw !== 'string' || !raw || raw.length > 160 || /[\u0000-\u001f\u007f$`<>|]/.test(raw)) return null
  if (raw === '~' || raw.startsWith('~/')) return null
  const absolute = raw.startsWith('/')
  if (!absolute && ctx.contextUnknown) return null
  const trustedCwd = !absolute && typeof ctx.cwd === 'string' && ctx.cwd.startsWith('/')
  const rooted = absolute || trustedCwd
  const p = raw.replace(/\/+/g, '/').replace(/\/$/, '') || (absolute ? '/' : '')
  if (!p) return null
  // A relative path without a trusted absolute remote base keeps every unresolved leading '..'.
  // It is never resolved against the local Windows/Linux workspace or by probing a filesystem.
  const stack = absolute ? [''] : trustedCwd ? ctx.cwd.replace(/\/+/g, '/').replace(/\/$/, '').split('/') : []
  for (const part of p.split('/')) {
    if (!part || part === '.') continue
    if (part === '..') {
      if (rooted) { if (stack.length > 1) stack.pop(); continue }
      if (stack.length && stack[stack.length - 1] !== '..') stack.pop(); else stack.push('..')
      continue
    }
    stack.push(part)
  }
  if (rooted) return `${ctx.workspaceId || ''}:${stack.join('/') || '/'}`
  return `rel:${String(ctx.workspaceId || '')}:${stack.join('/') || '.'}`
}

function paths(words, ctx) { return words.map(w => normalizePath(w, ctx)).filter(Boolean).map(key => ({ key, type: 'path' })) }

function numericPermissions(word) {
  let digits = null, special = false
  if (/^[0-7]{3}$/.test(word)) digits = word
  else if (/^[0-7]{4}$/.test(word)) { digits = word.slice(-3); special = word[0] !== '0' }
  if (!digits) return null
  const bits = digits.split('').map(Number), list = n => ({ read: Boolean(n & 4), write: Boolean(n & 2), execute: Boolean(n & 1), digit: n })
  return { modeKind: 'numeric', modeClass: 'numeric', ownerOnly: bits[1] === 0 && bits[2] === 0, groupOtherAccess: (bits[1] | bits[2]) !== 0, broad: Boolean((bits[1] & 2) || (bits[2] & 2)), special, permissions: { owner: list(bits[0]), group: list(bits[1]), other: list(bits[2]) } }
}

function symbolicClass(word) {
  if (!/^[ugoa]*[+\-=][rwxXst]*(?:,[ugoa]*[+\-=][rwxXst]*)*$/.test(word)) return null
  if (word === 'u+x') return 'symbolic_owner_add_execute'
  if (word === 'go-w') return 'symbolic_group_other_remove_write'
  return 'symbolic_other'
}

function analyzeChmod(args, ctx) {
  const p = parseOptions(args, {
    short: { R: { flags: ['recursive'] }, v: { flags: ['verbose'] }, f: { flags: ['silent'] }, c: { flags: ['changes'] }, H: {}, L: {}, P: {} },
    long: { recursive: { flags: ['recursive'] }, verbose: { flags: ['verbose'] }, silent: { flags: ['silent'] }, quiet: { flags: ['silent'] }, changes: { flags: ['changes'] }, 'no-preserve-root': {}, 'preserve-root': {}, reference: { value: 'required', key: 'reference' } }
  })
  if (p.uncertain || !p.positionals.length) return { ...UNKNOWN, cmd: 'chmod', recursive: p.flags.has('recursive'), knownOptions: p.known }
  const recursive = p.flags.has('recursive'), hasRef = Boolean(p.values.reference?.length)
  const modeWord = hasRef ? null : p.positionals[0], operands = hasRef ? p.positionals : p.positionals.slice(1)
  const num = modeWord ? numericPermissions(modeWord) : null, sym = modeWord ? symbolicClass(modeWord) : null
  if (!hasRef && !num && !sym) return { ...UNKNOWN, cmd: 'chmod', recursive, knownOptions: p.known }
  const kind = hasRef ? 'reference' : num ? 'numeric' : 'symbolic', modeClass = hasRef ? 'symbolic_reference' : num ? 'numeric' : sym
  const targets = paths(operands, ctx)
  const risks = ['existing_target_may_change']
  let broad = false, ownerOnly = false, groupOtherAccess = false
  if (num) {
    broad = num.broad; ownerOnly = num.ownerOnly; groupOtherAccess = num.groupOtherAccess
    risks.unshift(...(recursive ? [broad ? 'recursive_permission_broadening' : 'recursive_permission_change'] : []))
    if (broad) risks.push('other_users_may_modify')
    if (ownerOnly) risks.push('mode_owner_only')
    if (!broad && groupOtherAccess) risks.push('group_other_access_mode')
  } else if (hasRef) { if (recursive) risks.unshift('recursive_permission_change'); risks.push('reference_mode_may_change_targets') }
  else if (sym === 'symbolic_owner_add_execute') { if (recursive) risks.unshift('recursive_permission_change'); risks.push('symbolic_owner_execute_added') }
  else if (sym === 'symbolic_group_other_remove_write') { if (recursive) risks.unshift('recursive_permission_change'); risks.push('symbolic_group_write_removed') }
  else if (recursive) risks.unshift('recursive_permission_change')
  return {
    cmd: 'chmod', supported: true, purpose: 'change_permissions', scopes: [recursive ? 'recursive_subtree' : 'target_object'], risks: [...new Set(risks)], targets,
    recursive, broad, ownerOnly, groupOtherAccess, readOnly: false, knownOptions: p.known, modeKind: kind, modeClass, permissions: num?.permissions || null, special: Boolean(num?.special), contextUnknown: Boolean(ctx.contextUnknown)
  }
}

function analyzeSystemctl(args, ctx) {
  const p = parseOptions(args, {
    short: { H: { value: 'required', key: 'host', flags: ['hostOverride'] }, M: { value: 'required', key: 'machine', flags: ['contextOverride'] }, t: { value: 'required', key: 'type' }, p: { value: 'required', key: 'property' }, n: { value: 'required', key: 'lines' }, o: { value: 'required', key: 'output' }, s: { value: 'required', key: 'signal' }, q: { flags: ['quiet'] }, f: { flags: ['force'] }, a: { flags: ['all'] }, l: { flags: ['full'] } },
    long: { host: { value: 'required', key: 'host', flags: ['hostOverride'] }, machine: { value: 'required', key: 'machine', flags: ['contextOverride'] }, type: { value: 'required', key: 'type' }, property: { value: 'required', key: 'property' }, lines: { value: 'required', key: 'lines' }, output: { value: 'required', key: 'output' }, state: { value: 'required', key: 'state' }, root: { value: 'required', key: 'root', flags: ['contextOverride'] }, image: { value: 'required', key: 'image', flags: ['contextOverride'] }, signal: { value: 'required', key: 'signal' }, 'kill-whom': { value: 'required', key: 'signal' }, now: { flags: ['now'] }, force: { flags: ['force'] }, quiet: { flags: ['quiet'] }, 'no-pager': {}, 'no-legend': {}, plain: {}, full: { flags: ['full'] }, all: { flags: ['all'] }, recursive: { flags: ['recursive'] }, 'show-transaction': {}, wait: {} }
  })
  const knownActions = new Set(['restart','start','stop','status','is-active','is-enabled','enable','disable','reload','try-restart','reload-or-restart','daemon-reload'])
  const rawAction = p.positionals[0] || '', action = !p.uncertain && knownActions.has(rawAction) ? rawAction : 'unknown'
  const override = p.flags.has('hostOverride') || p.flags.has('contextOverride')
  const contextUnknown = Boolean(ctx.contextUnknown || override || action === 'unknown' || p.uncertain)
  const serviceName = p.positionals[1] || null
  const targets = !contextUnknown && serviceName && /^[A-Za-z0-9_@.:-]+$/.test(serviceName) ? [{ key: `service:${ctx.workspaceId || ''}:${serviceName}`, type: 'service' }] : []
  let purpose = null
  if (action === 'restart') purpose = 'restart_service'
  else if (action === 'status' || action === 'is-active' || action === 'is-enabled') purpose = 'inspect_service_status'
  if (contextUnknown || !purpose || !targets.length) purpose = null
  const risks = purpose === 'restart_service' ? ['possible_service_interruption','no_health_check_evidence'] : []
  return { cmd: 'systemctl', supported: true, purpose, scopes: purpose ? ['service_instance'] : [], risks, targets, recursive: p.flags.has('recursive'), broad: false, ownerOnly: false, groupOtherAccess: false, readOnly: purpose === 'inspect_service_status', knownOptions: p.known, serviceAction: action, serviceNow: p.flags.has('now'), contextUnknown, modeKind: null, modeClass: null, permissions: null }
}

function analyzeLs(args, ctx) {
  const p = parseOptions(args, {
    short: { l: { flags: ['long'] }, d: { flags: ['directory'] }, a: { flags: ['hidden'] }, A: { flags: ['almostHidden'] }, R: { flags: ['recursive'] }, h: {}, n: {}, '1': {}, F: {}, t: {}, r: {}, S: {}, w: { value: 'required', key: 'width' }, T: { value: 'required', key: 'tabsize' }, I: { value: 'required', key: 'ignore' } },
    long: { long: { flags: ['long'] }, directory: { flags: ['directory'] }, all: { flags: ['hidden'] }, 'almost-all': { flags: ['almostHidden'] }, 'human-readable': {}, 'reverse': {}, recursive: { flags: ['recursive'] }, color: { value: 'optional' }, format: { value: 'required', key: 'format' }, sort: { value: 'required', key: 'sort' }, time: { value: 'required', key: 'time' }, 'time-style': { value: 'required', key: 'timeStyle' }, 'quoting-style': { value: 'required', key: 'quotingStyle' }, ignore: { value: 'required', key: 'ignore' }, hide: { value: 'required', key: 'hide' }, width: { value: 'required', key: 'width' }, tabsize: { value: 'required', key: 'tabsize' }, 'block-size': { value: 'required', key: 'blockSize' }, 'indicator-style': { value: 'required', key: 'indicatorStyle' }, group: {}, author: {}, numeric: {}, 'no-group': {} }
  })
  if (p.uncertain) return { ...UNKNOWN, cmd: 'ls', knownOptions: p.known }
  const d = p.flags.has('directory'), hidden = p.flags.has('hidden') || p.flags.has('almostHidden'), long = p.flags.has('long')
  return { cmd: 'ls', supported: true, purpose: d ? 'inspect_metadata' : 'list_directory_contents', scopes: [d ? 'single_object_metadata' : 'directory_entries'], risks: [], targets: paths(p.positionals, ctx), recursive: p.flags.has('recursive'), broad: false, ownerOnly: false, groupOtherAccess: false, readOnly: true, knownOptions: p.known, hidden, long, modeKind: null, modeClass: null, permissions: null }
}

function analyzeMkdir(args, ctx) {
  const p = parseOptions(args, { short: { p: { flags: ['parents'] }, v: { flags: ['verbose'] }, m: { value: 'required', key: 'mode' }, Z: { value: 'required', key: 'context' } }, long: { parents: { flags: ['parents'] }, verbose: { flags: ['verbose'] }, mode: { value: 'required', key: 'mode' }, context: { value: 'required', key: 'context' } } })
  if (p.uncertain || !p.positionals.length) return { ...UNKNOWN, cmd: 'mkdir', knownOptions: p.known }
  const parents = p.flags.has('parents')
  return { cmd: 'mkdir', supported: true, purpose: 'create_directory', scopes: ['single_new_directory'], risks: parents ? ['writes_state_possible'] : ['writes_state_possible','fails_if_target_exists'], targets: paths(p.positionals, ctx), parents, recursive: false, broad: false, ownerOnly: false, groupOtherAccess: false, readOnly: false, knownOptions: p.known, modeKind: null, modeClass: null, permissions: null }
}

function analyzeRmdir(args, ctx) {
  const p = parseOptions(args, { short: { v: { flags: ['verbose'] }, p: { flags: ['parents'] } }, long: { verbose: { flags: ['verbose'] }, parents: { flags: ['parents'] }, 'ignore-fail-on-non-empty': { flags: ['ignoreNonEmpty'] } } })
  if (p.uncertain || !p.positionals.length || p.flags.has('parents') || p.flags.has('ignoreNonEmpty')) return { ...UNKNOWN, cmd: 'rmdir', knownOptions: p.known }
  return { cmd: 'rmdir', supported: true, purpose: 'remove_empty_directory', scopes: ['empty_directory_only'], risks: ['writes_state_possible','fails_if_not_empty','no_recursive_delete'], targets: paths(p.positionals, ctx), recursive: false, broad: false, ownerOnly: false, groupOtherAccess: false, readOnly: false, knownOptions: p.known, modeKind: null, modeClass: null, permissions: null }
}

function analyzeRm(args, ctx) {
  const p = parseOptions(args, { short: { r: { flags: ['recursive'] }, R: { flags: ['recursive'] }, f: { flags: ['force'] }, i: {}, d: { flags: ['directory'] }, v: { flags: ['verbose'] }, I: {} }, long: { recursive: { flags: ['recursive'] }, force: { flags: ['force'] }, interactive: {}, dir: { flags: ['directory'] }, verbose: { flags: ['verbose'] } } })
  if (p.uncertain || !p.positionals.length) return { ...UNKNOWN, cmd: 'rm', knownOptions: p.known }
  const recursive = p.flags.has('recursive')
  return { cmd: 'rm', supported: true, purpose: recursive ? 'remove_directory_tree' : 'remove_file_or_link', scopes: [recursive ? 'target_tree' : 'single_file_or_link'], risks: ['writes_state_possible','existing_target_may_change',...(recursive ? ['removes_nested_contents'] : ['no_recursive_delete'])], targets: paths(p.positionals, ctx), recursive, broad: false, ownerOnly: false, groupOtherAccess: false, readOnly: false, knownOptions: p.known, modeKind: null, modeClass: null, permissions: null }
}

function analyzeTruncate(args, ctx) {
  const p = parseOptions(args, {
    short: { s: { value: 'required', key: 'size' }, r: { value: 'required', key: 'reference' }, c: { flags: ['noCreate'] }, o: { flags: ['ioBlocks'] } },
    long: { size: { value: 'required', key: 'size' }, reference: { value: 'required', key: 'reference' }, 'no-create': { flags: ['noCreate'] }, 'io-blocks': { flags: ['ioBlocks'] } },
  })
  if (p.uncertain || !p.positionals.length || (p.values.size?.length || 0) + (p.values.reference?.length || 0) !== 1) return { ...UNKNOWN, cmd: 'truncate', knownOptions: p.known }
  const size = p.values.size?.[0], byReference = Boolean(p.values.reference?.length)
  if (size !== undefined && !/^[+-]?(?:[0-9]+|[0-9]+[KMGTPEZY](?:i?B)?)$/.test(size)) return { ...UNKNOWN, cmd: 'truncate', knownOptions: p.known }
  return {
    cmd: 'truncate', supported: true, purpose: 'truncate_file_contents', scopes: ['target_file_contents'],
    risks: ['writes_state_possible','existing_file_contents_may_change','may_truncate_existing_contents'],
    targets: paths(p.positionals, ctx), recursive: false, broad: false, ownerOnly: false, groupOtherAccess: false,
    readOnly: false, knownOptions: p.known, byReference, noCreate: p.flags.has('noCreate'), modeKind: null, modeClass: null, permissions: null,
  }
}

const SIMPLE = {
  pwd: { purpose: 'show_working_directory', scopes: ['current_working_context'], type: 'none', short: { L: {}, P: {} }, long: { logical: {}, physical: {} } },
  stat: { purpose: 'inspect_metadata', scopes: ['single_object_metadata'], type: 'paths', short: { L: {}, f: {}, t: {} }, long: { dereference: {}, 'file-system': {}, terse: {}, format: { value: 'required', key: 'format' }, printf: { value: 'required', key: 'format' } } },
  file: { purpose: 'inspect_metadata', scopes: ['single_object_metadata'], type: 'paths', short: { b: {}, i: {}, L: {}, h: {} }, long: { brief: {}, mime: {}, mimeType: {}, dereference: {}, noDereference: {} } },
  cat: { purpose: 'read_file_contents', scopes: ['readable_contents'], type: 'paths', short: { n: {}, b: {}, e: {}, E: {}, v: {}, A: {}, s: {}, T: {} }, long: { number: {}, showAll: {}, squeezeBlank: {} } },
  head: { purpose: 'read_file_contents', scopes: ['readable_contents'], type: 'paths', short: { n: { value: 'required', key: 'n' }, c: { value: 'required', key: 'c' }, q: {}, v: {} }, long: { lines: { value: 'required', key: 'n' }, bytes: { value: 'required', key: 'c' }, quiet: {}, verbose: {} } },
  tail: { purpose: 'read_file_contents', scopes: ['readable_contents'], type: 'paths', short: { n: { value: 'required', key: 'n' }, c: { value: 'required', key: 'c' }, q: {}, v: {} }, long: { lines: { value: 'required', key: 'n' }, bytes: { value: 'required', key: 'c' }, quiet: {}, verbose: {} } },
  touch: { purpose: 'create_or_update_file', scopes: ['target_object'], type: 'paths', mutates: true, risks: ['writes_state_possible','existing_target_may_change'], short: { a: {}, c: { flags: ['noCreate'] }, d: { value: 'required', key: 'date' }, m: {}, r: { value: 'required', key: 'reference' }, t: { value: 'required', key: 'stamp' } }, long: { noCreate: { flags: ['noCreate'] }, date: { value: 'required', key: 'date' }, reference: { value: 'required', key: 'reference' }, noDereference: {} } },
  cp: { purpose: 'copy_data', scopes: ['source_and_destination'], type: 'paths', mutates: true, risks: ['writes_state_possible','existing_target_may_change'], short: { r: { flags: ['recursive'] }, R: { flags: ['recursive'] }, a: { flags: ['recursive'] }, f: {}, i: {}, n: {}, u: {}, v: {}, p: {}, t: { value: 'required', key: 'targetDirectory' } }, long: { recursive: { flags: ['recursive'] }, force: {}, interactive: {}, noClobber: {}, verbose: {}, 'target-directory': { value: 'required', key: 'targetDirectory' } } },
  mv: { purpose: 'move_data', scopes: ['source_and_destination'], type: 'paths', mutates: true, risks: ['writes_state_possible','existing_target_may_change'], short: { f: {}, i: {}, n: {}, u: {}, v: {}, t: { value: 'required', key: 'targetDirectory' } }, long: { force: {}, interactive: {}, noClobber: {}, verbose: {}, 'target-directory': { value: 'required', key: 'targetDirectory' } } },
  chown: { purpose: 'change_ownership', scopes: ['target_object'], type: 'paths', mutates: true, short: { R: { flags: ['recursive'] }, v: {}, c: {}, f: {}, h: {} }, long: { recursive: { flags: ['recursive'] }, verbose: {}, changes: {}, silent: {}, dereference: {}, 'no-dereference': {}, reference: { value: 'required', key: 'reference' } } }
}

function analyzeSimple(cmd, args, ctx, rule) {
  const p = parseOptions(args, { short: rule.short, long: rule.long })
  if (p.uncertain) return { ...UNKNOWN, cmd, knownOptions: p.known }
  let targets = []
  if (rule.type === 'paths') {
    let words = p.positionals
    if (cmd === 'touch' && p.flags.has('noCreate') && !p.positionals.length) return { ...UNKNOWN, cmd, knownOptions: p.known }
    if (cmd === 'chown' && !p.values.reference?.length) words = words.slice(1) // owner[:group], not a target
    if (['cp','mv'].includes(cmd) && (p.values.targetDirectory?.length || words.length < 2)) targets = [] // destination pairing/unknown arity
    else targets = paths(words, ctx)
    if (cmd === 'touch' && p.values.reference?.length) targets = [] // reference path is not modified
    if (cmd === 'stat' && !words.length) targets = []
  }
  const recursive = p.flags.has('recursive')
  return { cmd, supported: true, purpose: rule.purpose, scopes: cmd === 'chown' ? [recursive ? 'recursive_subtree' : 'target_object'] : rule.scopes, risks: rule.risks ? [...rule.risks, ...(recursive ? ['recursive_permission_change'] : [])] : [], targets, recursive, broad: false, ownerOnly: false, groupOtherAccess: false, readOnly: !rule.mutates, knownOptions: p.known, modeKind: null, modeClass: null, permissions: null }
}

export function analyzeCommand(raw, ctx = {}) {
  let segs = []
  const finish = result => {
    const output = { ...result, contextUnknown: Boolean(result.contextUnknown || ctx.contextUnknown) }
    // A redirected step is more than the modeled command and may target other paths; never claim a precise single-command purpose or targets.
    if (segs.some(segment => segment.redir)) return { ...UNKNOWN, cmd: output.cmd, knownOptions: output.knownOptions || [], redirected: true, contextUnknown: true }
    return output
  }
  const text = String(raw || '').trim()
  if (!text || text.length > 8192 || text.includes('[truncated]') || /\[[^\]\n]*(?:省略|未保存|REDACTED|truncated)[^\]\n]*\]/i.test(text)) return finish({ ...UNKNOWN, cmd: 'unrecognized', targets: [], scopes: [], risks: [], knownOptions: [], recursive: false, broad: false, ownerOnly: false, groupOtherAccess: false, readOnly: false })
  segs = lexShell(text)
  if (segs.length !== 1 || segs[0].dynamic) return finish({ ...UNKNOWN, cmd: 'unrecognized', targets: [], scopes: [], risks: [], knownOptions: [], recursive: false, broad: false, ownerOnly: false, groupOtherAccess: false, readOnly: false })
  const words = segs[0].words, cmd = base(words[0]), args = words.slice(1)
  if (!cmd) return finish({ ...UNKNOWN, cmd: 'unrecognized', targets: [], scopes: [], risks: [], knownOptions: [], recursive: false })
  if (cmd === 'chmod') return finish(analyzeChmod(args, ctx))
  if (cmd === 'truncate') return finish(analyzeTruncate(args, ctx))
  if (cmd === 'systemctl') return finish(analyzeSystemctl(args, ctx))
  if (cmd === 'ls') return finish(analyzeLs(args, ctx))
  if (cmd === 'mkdir') return finish(analyzeMkdir(args, ctx))
  if (cmd === 'rmdir') return finish(analyzeRmdir(args, ctx))
  if (cmd === 'rm') return finish(analyzeRm(args, ctx))
  if (Object.hasOwn(SIMPLE, cmd)) return finish(analyzeSimple(cmd, args, ctx, SIMPLE[cmd]))
  return finish({ ...UNKNOWN, cmd: 'unrecognized', targets: [], scopes: [], risks: [], knownOptions: [], recursive: false, broad: false, ownerOnly: false, groupOtherAccess: false, readOnly: false })
}

export function permissionDetail(s) {
  if (!s?.permissions) return ''
  const words = n => [n.read && '读', n.write && '写', n.execute && '执行／进入'].filter(Boolean).join('、') || '没有权限'
  return `数字模式的权限含义：所有者${words(s.permissions.owner)}；同组用户${words(s.permissions.group)}；其他用户${words(s.permissions.other)}。${s.special ? '模式还包含特殊权限位，其效果不能只按普通读写执行位判断。' : ''}`
}
