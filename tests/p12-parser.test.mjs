import test from 'node:test'
import assert from 'node:assert/strict'
import { analyzeCommand } from '../lib/command-model.js'
import { extractSshRemoteCommands, splitVisibleOperations } from '../lib/policy.js'

const ctx = { workspaceId: 'c:/demo', cwd: '/home/demo/workspace' }
const A = (text, c = ctx) => analyzeCommand(text, c)

test('P12 permission bits: every ordinary 000–777 pattern independently matches owner/group/other rwx bools', () => {
  for (let n = 0; n < 512; n++) {
    const mode = n.toString(8).padStart(3, '0'), s = A(`chmod ${mode} project`)
    assert.equal(s.modeClass, 'numeric', mode)
    assert.equal(s.recursive, false)
    assert.deepEqual(s.targets.map(x => x.key), ['c:/demo:/home/demo/workspace/project'])
    const bits = mode.split('').map(Number)
    for (const [i, kind] of ['owner', 'group', 'other'].entries()) {
      const d = bits[i]
      assert.deepEqual(s.permissions[kind], { read: Boolean(d & 4), write: Boolean(d & 2), execute: Boolean(d & 1), digit: d }, `${mode} ${kind}`)
    }
    assert.equal(s.broad, Boolean((bits[1] & 2) || (bits[2] & 2)), `${mode} broad write`)
    assert.equal(s.ownerOnly, bits[1] === 0 && bits[2] === 0, `${mode} owner only`)
  }
})

test('P12 option grammar: short/combined/long/values/--/long names never impersonate short flags', () => {
  for (const [line, rec] of [['chmod --verbose 700 project',false],['chmod --recursive 700 project',true],['chmod -Rv 700 project',true]]) {
    const s = A(line);assert.equal(s.purpose, 'change_permissions');assert.equal(s.recursive, rec, line);assert.equal(s.modeClass, 'numeric');assert.deepEqual(s.targets.map(x=>x.key),['c:/demo:/home/demo/workspace/project'])
  }
  for (const mode of ['400','600','700','711','750','640']) {
    const s=A(`chmod ${mode} project`), d=mode.split('').map(Number)
    assert.equal(s.modeClass,'numeric');assert.equal(s.broad,Boolean((d[1]&2)||(d[2]&2)),mode)
  }
  const u = A('chmod u+x file'), go = A('chmod go-w file'), ref = A('chmod --reference=other file')
  assert.equal(u.modeClass,'symbolic_owner_add_execute');assert.deepEqual(u.targets.map(x=>x.key),['c:/demo:/home/demo/workspace/file']);assert.equal(u.broad,false)
  assert.equal(go.modeClass,'symbolic_group_other_remove_write');assert.equal(go.broad,false)
  assert.equal(ref.modeClass,'symbolic_reference');assert.deepEqual(ref.targets.map(x=>x.key),['c:/demo:/home/demo/workspace/file']);assert.equal(JSON.stringify(ref).includes('other'),false)
  assert.equal(A('chmod --verbose 700 project').risks.includes('recursive_permission_change'),false)
  const ld=A("ls -ld -- '-draft folder'"), la=A('ls -la -- demo')
  assert.equal(ld.purpose,'inspect_metadata');assert.equal(ld.targets[0].key.endsWith('/-draft folder'),true);assert.deepEqual(ld.knownOptions,['-l','-d']);assert.equal(ld.hidden,false)
  assert.equal(la.purpose,'list_directory_contents');assert.equal(la.hidden,true);assert.deepEqual(la.knownOptions,['-l','-a'])
  const mkp=A('mkdir -p demo'),mk=A('mkdir demo')
  assert.equal(mkp.parents,true);assert.equal(mkp.risks.includes('fails_if_target_exists'),false);assert.equal(mk.parents,false);assert.equal(mk.risks.includes('fails_if_target_exists'),true)
})

test('P12 quote/backslash/static context: equivalent names normalize, dynamic/context switches do not guess', () => {
  const forms=["mkdir '实验 目录'",'mkdir "实验 目录"','mkdir 实验\\ 目录']
  for(const line of forms)assert.deepEqual(A(line).targets.map(x=>x.key),['c:/demo:/home/demo/workspace/实验 目录'],line)
  const semicolon=A("mkdir 'a;b'");assert.equal(semicolon.targets[0].key.endsWith('/a;b'),true);assert.equal(A("ls -ld -- '-draft folder'").purpose,'inspect_metadata')
  assert.equal(A("mkdir ''").targets.length,0)
  for(const line of ['mkdir "$DIR"','mkdir $(cat name)','mkdir `printf x`','mkdir *.tmp','cd /tmp && mkdir aa','mkdir [ab]'])assert.equal(A(line).targets.length,0,line)
  assert.equal(A('mkdir aa',{workspaceId:'c:/demo',contextUnknown:true}).targets.length,0)
  assert.notEqual(A('mkdir aa',{workspaceId:'c:/demo',cwd:'/srv/a'}).targets[0].key,A('mkdir aa',{workspaceId:'c:/demo',cwd:'/srv/b'}).targets[0].key)
  const multi=A("mkdir aa 'dir with space' bb");assert.equal(multi.targets.length,3);assert.equal(new Set(multi.targets.map(x=>x.key)).size,3)
})

test('P12 truncate and redirected steps: only fully known single-command semantics are pinned', () => {
  const ctx = {workspaceId:'c:/demo',cwd:'/home/demo/workspace'}
  for (const [line, purpose, noCreate, byReference] of [
    ['truncate -s 8 note.txt', 'truncate_file_contents', false, false],
    ['truncate --size=0 note.txt', 'truncate_file_contents', false, false],
    ['truncate -s +5 note.txt', 'truncate_file_contents', false, false],
    ['truncate -s 2K note.txt', 'truncate_file_contents', false, false],
    ['truncate -r reference.bin note.txt', 'truncate_file_contents', false, true],
    ['truncate -c -s 0 note.txt', 'truncate_file_contents', true, false],
  ]) {
    const s = A(line, ctx)
    assert.equal(s.supported, true, line); assert.equal(s.cmd, 'truncate', line); assert.equal(s.purpose, purpose, line)
    assert.deepEqual(s.scopes, ['target_file_contents'], line); assert.equal(s.readOnly, false, line)
    assert.deepEqual(s.targets.map(x => x.key), ['c:/demo:/home/demo/workspace/note.txt'], line)
    assert.equal(s.byReference, byReference, line); assert.equal(s.noCreate, noCreate, line)
    assert.ok(s.risks.includes('may_truncate_existing_contents'), line)
  }
  for (const line of ['truncate note.txt', 'truncate -s invalid note.txt', 'truncate -s 8 -r ref note.txt', 'truncate -s "$SIZE" note.txt', 'truncate -s 8']) {
    assert.equal(A(line, ctx).supported, false, line)
  }
  for (const line of ['truncate -s 0 note.txt > log.txt', 'cat note.txt > log.txt', 'chmod 644 note.txt > log.txt']) {
    const s = A(line, ctx); assert.equal(s.supported, false, line); assert.equal(s.redirected, true, line); assert.equal(s.contextUnknown, true, line); assert.equal(s.targets, undefined, line)
  }
})

test('P12 systemctl: consume host values, expose only controlled action, never leak marker or attribute override host', () => {
  for(const line of ['systemctl -H demo-host status nginx','systemctl --host=demo-host status nginx','systemctl --host demo-host status nginx']){
    const s=A(line);assert.equal(s.serviceAction,'status',line);assert.equal(s.contextUnknown,true);assert.equal(s.purpose,null);assert.equal(s.targets.length,0);assert.equal(JSON.stringify(s).includes('demo-host'),false)
  }
  const normal=A('systemctl status nginx');assert.equal(normal.serviceAction,'status');assert.equal(normal.purpose,'inspect_service_status');assert.equal(normal.targets.length,1)
  const restart=A('systemctl restart nginx');assert.equal(restart.serviceAction,'restart');assert.equal(restart.purpose,'restart_service')
  const unknown=A('systemctl unknown_sample_marker demo');assert.equal(unknown.serviceAction,'unknown');assert.equal(unknown.purpose,null);assert.equal(JSON.stringify({s:unknown,evidence:[unknown.knownOptions,unknown.targets,unknown.risks]}).includes('unknown_sample_marker'),false)
})

test('P12 policy split/extract preserves quoted semicolons/spaces/separate argv, marks substitutions dynamic', () => {
  const remote="mkdir 'a;b'; ls -ld '实验 目录'; rmdir 实验\\ 目录"
  const ssh=`ssh demo@host.example "${remote}"`
  const p=extractSshRemoteCommands(ssh);assert.equal(p.length,1);assert.equal(p[0].destination,'demo@host.example')
  assert.deepEqual(splitVisibleOperations(p[0].remote).map(x=>x.text),["mkdir 'a;b'","ls -ld '实验 目录'",'rmdir 实验\\ 目录'])
  const separate=extractSshRemoteCommands("ssh demo@host.example mkdir '实验 目录'");assert.equal(separate[0].remote,"mkdir '实验 目录'")
  const three=splitVisibleOperations("echo ok; mkdir \"$DIR\"; mkdir $(printf aa); echo done");assert.equal(three.length,4);assert.equal(A(three[1].text).targets.length,0);assert.equal(A(three[2].text).targets.length,0)
  assert.equal(A("mkdir aa; rmdir aa").supported,false) // one record's semantic parser refuses an unsplit compound
})
