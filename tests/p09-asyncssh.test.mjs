import test from 'node:test';import assert from 'node:assert/strict';import {extractSshRemoteCommands,detectExternalSsh,splitVisibleOperations,redactCommand} from '../lib/policy.js';import {TraceObserver} from '../lib/observer.js'
test('P09 real asyncssh literal call yields four visible operations without reading credential',()=>{
 const code=`import asyncio, asyncssh\nasync def main():\n async with asyncssh.connect('198.51.100.2', port=22, username='demo', password=secret) as conn:\n  return await conn.run("pwd; mkdir demo; ls -ld demo; rmdir demo", check=False)`
 assert.ok(detectExternalSsh(code));const p=extractSshRemoteCommands(code);assert.equal(p.length,1);assert.equal(p[0].destination,'demo@198.51.100.2');assert.equal(p[0].port,'22');assert.deepEqual(splitVisibleOperations(p[0].remote).map(x=>x.text),['pwd','mkdir demo','ls -ld demo','rmdir demo']);assert.ok(!JSON.stringify(p).includes('secret'))
})
test('P09 observer projection carries resolved explicit port and four independent operations',()=>{
 const code=`import asyncssh\r\nHOST = '198.51.100.2'\r\nPORT = 22\r\nUSER = 'demo'\r\nREMOTE_COMMAND = "ls -ld -- '/home/demo/桌面' && mkdir -- '/home/demo/桌面/X' && ls -ld -- '/home/demo/桌面/X' && rmdir -- '/home/demo/桌面/X'"\r\nasync def main():\r\n async with asyncssh.connect(HOST, port=PORT, username=USER, password=secret, known_hosts='known') as conn:\r\n  return await conn.run(REMOTE_COMMAND, check=False)`
 const o=new TraceObserver({}, {}, {});const built=o.externalRecord({name:'pwsh',callId:'test-shape',agent:{id:'child',session:{id:'child',header:{id:'child',cwd:'C:/tmp'}}},arguments:{command:code}},'requested',Date.now());assert.equal(built.record.deviceId,'observed-host:198.51.100.2:22');assert.deepEqual(built.record.operations.map(x=>x.primary),['query','create','query','delete'])
})
test('P09 actual-run shape: static variables resolve host, port and command; one-time broker credential is redacted',()=>{
 const code=`import asyncssh
HOST = "198.51.100.2"
PORT = 22
USER = "demo"
REMOTE_COMMAND = "ls -ld -- '/home/demo/桌面' && mkdir -- '/home/demo/桌面/X' && ls -ld -- '/home/demo/桌面/X' && rmdir -- '/home/demo/桌面/X'"
BROKER_REQUEST = b"SYNTHETIC_BROKER_TOKEN_1234"
prompt = "发送一行 SYNTHETIC_BROKER_TOKEN_1234 后读取"
async def run_once():
 password = [REDACTED]
 async with asyncssh.connect(HOST, port=PORT, username=USER, password=password, known_hosts="known") as conn:
  return await conn.run(REMOTE_COMMAND, check=False)`
 const p=extractSshRemoteCommands(code);assert.equal(p.length,1);assert.equal(p[0].destination,'demo@198.51.100.2');assert.equal(p[0].port,'22');assert.deepEqual(splitVisibleOperations(p[0].remote).map(x=>x.text),["ls -ld -- '/home/demo/桌面'","mkdir -- '/home/demo/桌面/X'","ls -ld -- '/home/demo/桌面/X'","rmdir -- '/home/demo/桌面/X'"]);const red=redactCommand(code);assert.ok(!JSON.stringify(red).includes('SYNTHETIC_BROKER_TOKEN_1234'))
 const crlf=extractSshRemoteCommands(code.replace(/\n/g,'\r\n'));assert.equal(crlf[0].destination,'demo@198.51.100.2');assert.equal(crlf[0].port,'22');assert.equal(splitVisibleOperations(crlf[0].remote).length,4)
})
