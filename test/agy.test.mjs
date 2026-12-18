import {test} from 'node:test';
import assert from 'node:assert/strict';
import {EventEmitter} from 'node:events';
import {PassThrough} from 'node:stream';
import {existsSync, readdirSync} from 'node:fs';
import {createAgy} from '../lib/agy.mjs';

const slug = 'gemini-4-neon-high';
const prompt = '按题目原样回答 “你好”，不要执行命令。\n$HOME & | > test';
const init = (model=slug) => ({event:'init', init:{model, tools:['run_command']}});
const result = (response='你好') => ({event:'result', result:{status:'SUCCESS',response}});
const step = update => ({event:'step_update',step_update:update});
const stream = (...events) => events.map(e=>JSON.stringify(e)).join('\r\n');

// Inject an in-memory child process. Tests must never resolve or launch agy.
function mock(reply, options={}) {
  const calls=[];
  function spawn(file,args,settings) {
    const child = Object.assign(new EventEmitter(),{
      stdout:new PassThrough(), stderr:new PassThrough(), killed:false,
      kill() { this.killed=true; queueMicrotask(()=>this.emit('close',null,'SIGKILL')); },
      end(out,code=0,err='') {
        this.stderr.end(err);
        this.stdout.end(out);
        this.emit('close',code,null);
      }
    });
    calls.push({file,args,settings,child,empty:readdirSync(settings.cwd).length===0});
    queueMicrotask(()=>reply?.(child));
    return child;
  }
  return {agy:createAgy({...options,spawn}),calls};
}

test('agy models 过滤非 Gemini、编排器、无效档位和重复行', async ()=>{
  const {agy,calls}=mock(c=>c.end([
    'gemini-4-neon-high\tGemini 4 Neon (High)',
    'gemini-4-neon-xhigh  Gemini 4 Neon (XHigh)',
    'gemini-pro-orchestrator-neon\tOrchestrator (Neon)',
    'gemini-pro-orchestrator-high\tOrchestrator (High)',
    'gemini-4-neon-high\tGemini 4 Neon (High)',
    'claude-opus-5-5-high  Claude Opus 5.5 (High)',
    'gemini-3.8-flash-medium\tGemini 3.8 Flash (Medium)',
    'gemini-4-carbon-unrecognized'
  ].join('\r\n'),0,'Fetching available models...\n'));
  assert.deepEqual(await agy.models(),[
    {model:'gemini-4-neon',effort:'high',slug},
    {model:'gemini-4-neon',effort:'xhigh',slug:'gemini-4-neon-xhigh'},
    {model:'gemini-3.8-flash',effort:'medium',slug:'gemini-3.8-flash-medium'}
  ]);
  assert.deepEqual(calls[0].args,['models']);
});

test('逐次新会话，限制权限，无 shell，解析跨块 UTF-8，只采纳 terminal result', async ()=>{
  const {agy,calls}=mock(c=>{
    const out=Buffer.from(stream(init('Gemini 4 Neon (High)'),
      step({step_type:'agent_response',state:'ACTIVE',text_delta:'片段'}),result('  你好\n')));
    c.stdout.write(out.subarray(0,out.indexOf('你好')+1));
    c.end(out.subarray(out.indexOf('你好')+1));
  });
  assert.equal(await agy.ask({slug,prompt}),'你好');
  assert.equal(await agy.ask({slug,prompt}),'你好');
  assert.notEqual(calls[0].settings.cwd,calls[1].settings.cwd);
  for (const {file,args,settings,empty} of calls) {
    assert.ok(empty);
    assert.equal(existsSync(settings.cwd),false);
    assert.equal(file,process.platform==='win32'?'agy.exe':'agy');
    assert.equal(settings.shell,false);
    assert.ok(settings.windowsHide);
    assert.equal(args[args.indexOf('--model')+1],slug);
    assert.equal(args[args.indexOf('-p')+1],prompt);
    assert.equal(args[args.indexOf('--output-format')+1],'stream-json');
    assert.ok(args.includes('--disable-slash-commands'));
    assert.ok(!args.some(a=>/dangerously|continue|resume|conversation/.test(a)));
    const config=JSON.parse(args[args.indexOf('--settings')+1]);
    assert.equal(config.toolPermission,'strict');
    assert.equal(config.agentMode,'');
    assert.equal(config.useG1Credits,false);
    assert.equal(config.allowNonWorkspaceAccess,false);
  }
});

test('工具调用、子代理和模型不符均不能产生有效样本',async ()=>{
  for (const [events,message] of [
    [[init(),step({step_type:'tool'})],/工具/],
    [[init(),step({tool_name:'run_command'})],/工具/],
    [[init(),step({tool_info:{name:'run_command'}})],/工具/],
    [[init(),step({subagent_info:{subagents:[{}]}})],/子代理/],
    [[init('gemini-4-carbon-high')],/型号|模型/]
  ]) {
    const {agy}=mock(c=>c.end(stream(...events,result())));
    await assert.rejects(agy.ask({slug,prompt}),message);
  }
});

test('无结果、错误、空白或多次输出时不泄露错误原文',async ()=>{
  for (const [out,code] of [
    [stream(init()),0], [stream(init(),result('  ')),0], [stream(init(),result(),result()),0],
    [stream(init(),result()),1], [stream({event:'result',result:{status:'ERROR',error:'private-details'}}),1],
    ['private-details',0]
  ]) {
    const {agy}=mock(c=>c.end(out,code,'private-details'));
    await assert.rejects(agy.ask({slug,prompt}),e=>!e.message.includes('private-details') && /[\u4e00-\u9fa5]/.test(e.message));
  }
  await assert.rejects(mock(c=>c.emit('error',Object.assign(new Error('private-details'),{code:'ENOENT'}))).agy.models(),/未找到|安装/);
  await assert.rejects(mock(c=>c.end('private-details',1,'quota exceeded')).agy.models(),/额度/);
});

test('超时、取消、输出过大均立即停止进程，已取消或无效型号不启动',async ()=>{
  const stalled=mock(null,{askTimeoutMs:15});
  await assert.rejects(stalled.agy.ask({slug,prompt}),/超时/);
  assert.equal(stalled.calls[0].child.killed,true);
  const aborted=mock(null), abort=new AbortController();
  const run=aborted.agy.ask({slug,prompt,signal:abort.signal});
  abort.abort();
  await assert.rejects(run,/取消/);
  assert.equal(aborted.calls[0].child.killed,true);
  await assert.rejects(aborted.agy.models({signal:abort.signal}),/取消/);
  await assert.rejects(aborted.agy.ask({slug:'--invalid',prompt}),/模型|型号/);
  assert.equal(aborted.calls.length,1);
  const full=mock(c=>c.stderr.write('x'.repeat(2*1024*1024+1)));
  await assert.rejects(full.agy.models(),/过大|上限/);
  assert.equal(full.calls[0].child.killed,true);
});

test('子进程退出与停止操作竞争时，不让系统错误冒泡到面板进程',async ()=>{
  const {agy,calls}=mock(null);
  const abort=new AbortController();
  const pending=agy.models({signal:abort.signal});
  calls[0].child.kill=()=>{throw new Error('already exited');};
  abort.abort();
  await assert.rejects(pending,/取消/);
});
