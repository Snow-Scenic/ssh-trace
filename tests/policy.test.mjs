import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyCommand, redactText, detectExternalSsh, isExternalCandidate, truncateUtf8, RULE_VERSION, projectObservedCommand } from '../lib/policy.js'

test('classification: read-like commands are only signs, never a claim of no side effects', () => {
  for (const command of ['ls -la /home', 'cat /etc/os-release', 'ss -tuln', 'ros2 node list', 'echo ok']) {
    const c = classifyCommand(command)
    assert.equal(c.primary, 'query', command)
    assert.equal(c.internalUnknown, false)
    assert.ok(c.tags.includes('query'))
    assert.ok(c.evidence.some(e => /规则|迹象|查询/.test(e)))
  }
})

test('classification: multi-impact command retains every tag and delete wins only as display primary', () => {
  const c = classifyCommand('echo hi | tee /tmp/a && rm -rf /tmp/old && ros2 node list')
  assert.equal(c.primary, 'delete')
  for (const t of ['delete', 'modify', 'query']) assert.ok(c.tags.includes(t), t)
  assert.equal(c.ruleVersion, RULE_VERSION)
})

test('classification: quoted examples and comments do not become deletion', () => {
  for (const s of ['echo "rm -rf /"', "printf '%s\\n' rm -rf /", 'grep -rn "rm -rf" src/', '# rm -rf /\nls']) {
    const c = classifyCommand(s)
    assert.equal(c.tags.includes('delete'), false, s)
  }
})

test('classification: common effects and undecidable scripts', () => {
  const cases = [
    ['mkdir -p /tmp/example', 'create', 'create'],
    ['touch /tmp/example/file', 'create', 'create'],
    ['sed -i s/a/b/ config.yaml', 'modify', 'modify'],
    ['echo hi > /tmp/a', 'modify', 'modify'],
    ['find . -name x -delete', 'delete', 'delete'],
    ['find . -name x -exec rm {} \\;', 'run', 'internal'],
    ['git clean -fdx', 'delete', 'delete'],
    ['git reset --hard HEAD', 'delete', 'delete'],
    ['chmod +x script.sh', 'system', 'system'],
    ['apt install -y git', 'system', 'system'],
    ['sudo apt-get remove -y pkg', 'system', 'system'],
    ['systemctl restart demo', 'system', 'system'],
    ['systemctl status sshd', 'query', 'query'],
    ['ros2 launch demo bringup.launch.py', 'run', 'internal'],
    ['python3 check_ros.py', 'run', 'internal'],
    ['python3 -c "print(1)"', 'run', 'internal'],
    ['bash -c "rm -rf /tmp/x"', 'delete', 'delete'],
    ['FOO=bar timeout 5 rm -f /tmp/x', 'delete', 'delete'],
    ['mkfs.ext4 /dev/fake', 'delete', 'delete'],
    ['dd if=/dev/zero of=/tmp/a bs=1 count=1', 'modify', 'modify'],
    ['awk \'{print $1 > "/tmp/a"}\' file', 'run', 'internal'],
  ]
  for (const [s, primary, mark] of cases) {
    const c = classifyCommand(s)
    assert.equal(c.primary, primary, s)
    if (mark === 'internal') assert.equal(c.internalUnknown, true, s)
    else assert.ok(c.tags.includes(mark), `${s}: ${c.tags}`)
  }
})

test('redaction removes representative credentials without cutting ordinary command shape', () => {
  const raw = 'sshpass -p hunter2 ssh user@example PASSWORD=hunter2 TOKEN=abc123 Authorization: Bearer xyz.abc.def --password other\nFOO_SECRET=value\nhttps://user:pass@example.test/x'
  const out = redactText(raw).text
  for (const secret of ['hunter2', 'abc123', 'xyz.abc.def', 'other', 'FOO_SECRET=value', 'user:pass']) assert.equal(out.includes(secret), false, secret)
  assert.ok(out.includes('[REDACTED'))
  assert.ok(redactText('x'.repeat(9000)).text.length < 8300)
  assert.equal(truncateUtf8('你好abcd', 7).text, '你好a')
})

test('external SSH: explicit CLI and Python connection code are candidates; printed text and opaque script names are not', () => {
  assert.equal(detectExternalSsh('ssh demo@192.0.2.1 uname -a').confidence, 'likely')
  assert.ok(detectExternalSsh('import paramiko\nc=paramiko.SSHClient()\nc.connect("192.0.2.1")').evidence.length >= 2)
  assert.equal(detectExternalSsh('echo "ssh demo@192.0.2.1 uname -a"'), null)
  assert.equal(detectExternalSsh('print("import paramiko; paramiko.SSHClient()")'), null)
  assert.equal(detectExternalSsh('bash install.sh'), null)
  assert.ok(detectExternalSsh('subprocess.run(["ssh", "demo@host", "id"])'))
  assert.equal(detectExternalSsh(`$p='C:/x'; $s=$s.Replace("ssh demo@a.example printf SECRET > x","safe")`), null)
  assert.ok(detectExternalSsh('ssh demo@a.example pwd'))
})

test('P1.1 ROS: read/list, publish/service/action, params, bags and descriptor redirects are classified separately', () => {
  for (const s of ['ros2 node list','ros2 topic list','ros2 topic echo /state','ros2 topic info /state','ros2 param get /node p','ls 2>/dev/null','ls 2>&1','cat /etc/os-release 2>/dev/null','echo done 2>/dev/null']) {
    const c = classifyCommand(s); assert.equal(c.primary, 'query', s); assert.equal(c.tags.includes('modify'), false, s)
  }
  for (const s of ['ros2 topic pub /cmd std_msgs/msg/String "data: x"','ros2 service call /do x','ros2 action send_goal /a x','ros2 action send /a x']) {
    const c = classifyCommand(s); assert.equal(c.primary, 'device', s); assert.equal(c.tags.includes('device'), true, s); assert.equal(c.tags.includes('query'), false, s)
  }
  const pset = classifyCommand('ros2 param set /node p 1'); assert.equal(pset.primary, 'modify'); assert.ok(pset.tags.includes('modify'))
  const pdel = classifyCommand('ros2 param delete /node p'); assert.equal(pdel.primary, 'delete'); assert.ok(pdel.tags.includes('modify')); assert.match(pdel.evidence.join(' '), /参数/)
  const rec = classifyCommand('ros2 bag record -a -o /tmp/fake'); assert.ok(rec.tags.includes('run')); assert.ok(rec.tags.includes('modify'))
  const play = classifyCommand('ros2 bag play /tmp/fake'); assert.ok(play.tags.includes('run')); assert.ok(play.tags.includes('device'))
  for (const s of ['ros2 launch pkg demo.launch.py','python3 check.py']) { const c=classifyCommand(s); assert.equal(c.primary,'run'); assert.equal(c.internalUnknown,true) }
  const wr = classifyCommand('ros2 node list 2>/tmp/fake.log'); assert.ok(wr.tags.includes('modify'))
})

test('systemctl read-only variants and combined sed in-place flags classify conservatively', () => {
  for (const s of ['systemctl --version', 'systemctl --help', 'systemctl get-default', 'systemctl -q status nginx', 'systemctl -p ActiveState status nginx', 'systemctl --no-pager status nginx', 'systemctl list-units', 'service nginx status', 'service --status-all']) {
    const c = classifyCommand(s); assert.equal(c.primary, 'query', s); assert.equal(c.tags.includes('system'), false, s)
  }
  for (const s of ['systemctl restart nginx', 'systemctl --now disable nginx', 'service nginx restart']) {
    const c = classifyCommand(s); assert.equal(c.primary, 'system', s); assert.equal(c.internalUnknown, false, s)
  }
  for (const s of ['sed -i "s/a/b/" f', 'sed -Ei "s/a/b/" f', 'sed -ni "s/a/b/p" f', 'sed -i.bak "s/a/b/" f', 'sed --in-place=.bak "s/a/b/" f']) {
    const c = classifyCommand(s); assert.equal(c.primary, 'modify', s); assert.equal(c.internalUnknown, false, s)
  }
  for (const s of ['sed "s/a/b/" f', 'sed -e "s/a/b/" f', 'sed -ei "s/a/b/" f', 'sed -e i f']) {
    const c = classifyCommand(s); assert.equal(c.primary, 'query', s); assert.equal(c.internalUnknown, false, s)
  }
})

test('P1.1 redaction: lowercase/mixed, quoting, whitespace, multiline, URI, JSON, headers and private keys are covered before truncation', () => {
  const secrets = ['LOWER_SECRET_7781','MIXED_PASS_9912','QUOTED_SECRET_3321','SPACED_SECRET_5544','JSON_SECRET_6655','URI_PASS_1122','COOKIE_SECRET_2233','TOKEN_SECRET_3344','HEADER_SECRET_4455','KEY_BLOB_SECRET_5566']
  const raw = [
    'password=LOWER_SECRET_7781', 'Token = "MIXED_PASS_9912"', 'client_secret = \'QUOTED_SECRET_3321\'',
    'api_key = SPACED_SECRET_5544', '{"access_token":"JSON_SECRET_6655","password":"x"}', 'ssh://user:URI_PASS_1122@192.0.2.1',
    'Cookie: session=COOKIE_SECRET_2233; other=1', 'Authorization: Bearer TOKEN_SECRET_3344', 'X-Auth-Token: HEADER_SECRET_4455',
    [['-----BEGIN', 'OPENSSH', 'PRIVATE KEY-----'].join(' '), 'KEY_BLOB_SECRET_5566', ['-----END', 'OPENSSH', 'PRIVATE KEY-----'].join(' ')].join('\n'),
    [['-----BEGIN', 'PRIVATE KEY-----'].join(' '), 'UNCLOSED_SECRET_6677'].join('\n'),
  ].join('\n')
  const r = redactText(raw)
  assert.equal(r.redacted, true); assert.equal(r.truncated, false)
  for (const s of [...secrets, 'UNCLOSED_SECRET_6677']) assert.equal(r.text.includes(s), false, s)
  assert.ok(r.text.includes('password=[REDACTED]'))
  const ordinary = 'echo hello\nls -la /tmp/fake'
  const o = redactText(ordinary); assert.equal(o.text, ordinary); assert.equal(o.redacted, false); assert.equal(o.truncated, false)
  const t = redactText('x'.repeat(9000)); assert.equal(t.truncated, true); assert.equal(t.redacted, false)
  const redOnly = redactText('token=secret'); assert.equal(redOnly.truncated, false)
})

test('local display projection masks login credentials while keeping ordinary host, path and command shape', () => {
  const raw = [
    `sshpass -p HUNTER_SECRET_01 ssh demo@host.example "pwd"`,
    `ssh demo@host.example "curl -s -H 'Cookie: sid=COOKIE_SECRET_02; theme=dark' -H 'X-Api-Key: API_SECRET_03' -H 'Authorization: Bearer BEARER_SECRET_04' -u admin:USER_PASS_SECRET_05 --oauth2-bearer OAUTH_SECRET_06 -b COOKIE_JAR_SECRET_12 https://example.test/path?token=QUERY_SECRET_07"`,
    `ssh demo@host.example "curl --user=USER_FLAG_SECRET_13 --cookie CLI_COOKIE_SECRET_14 https://example.test/second"`,
    `ssh demo@host.example "redis-cli -a REDIS_SECRET_08 get key"`,
    `ssh demo@host.example "export MY_COOKIE=ENV_COOKIE_SECRET_09 && git clone https://ghp_SECRETTOKEN0101010101@example.test/repo"`,
    `ssh demo@host.example "MYSQL_PWD=DB_PASS_SECRET_15 mysql -u root -e status"`,
    `ssh demo@host.example "python3 -c 'print(1)' --api-key CLI_SECRET_11"`,
  ].join('\n')
  const out = projectObservedCommand(raw).text
  for (const secret of ['HUNTER_SECRET_01','COOKIE_SECRET_02','API_SECRET_03','BEARER_SECRET_04','USER_PASS_SECRET_05','OAUTH_SECRET_06','QUERY_SECRET_07','REDIS_SECRET_08','ENV_COOKIE_SECRET_09','SECRETTOKEN0101010101','DB_PASS_SECRET_15','CLI_SECRET_11','COOKIE_JAR_SECRET_12','USER_FLAG_SECRET_13','CLI_COOKIE_SECRET_14'])
    assert.equal(out.includes(secret), false, secret)
  for (const keep of ['demo@host.example','https://example.test/path','https://example.test/second','redis-cli','get key','git clone','python3 -c'])
    assert.ok(out.includes(keep), keep)
  assert.ok(out.includes('[REDACTED'))
})

test('P1.1 external tool analysis: only executable tool arguments, delete/modify impact inferred separately from unconfirmed result', () => {
  const cli = isExternalCandidate('bash', { command: 'ssh demo@192.0.2.1 "rm /tmp/test-example"' })
  assert.ok(cli); assert.equal(cli.classification.primary, 'delete'); assert.ok(cli.classification.tags.includes('delete')); assert.equal(cli.classification.tags.includes('modify'), false)
  const modify = isExternalCandidate('pwsh', { command: 'ssh demo@192.0.2.1 "sed -i s/a/b/ /tmp/config.yaml"' })
  assert.ok(modify.classification.tags.includes('modify')); assert.equal(modify.classification.primary, 'modify')
  assert.equal(isExternalCandidate('write', { path: 'notes.md', content: 'ssh demo@host "rm /tmp/example"' }), null)
  assert.equal(isExternalCandidate('print', { text: 'ssh demo@host rm /tmp/x' }), null)
  assert.equal(isExternalCandidate('bash', { command: '# ssh demo@host rm /tmp/x\necho ok' }), null)
  const opaque = isExternalCandidate('bash', { command: 'ssh demo@host "python3 run.py"' })
  assert.ok(opaque); assert.equal(opaque.classification.internalUnknown, true); assert.equal(opaque.classification.primary, 'run')
})
