import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {randomUUID} from 'node:crypto';
import {start} from '../server.mjs';
import {storage} from '../lib/storage.mjs';
import {CAP_VERSION} from '../lib/capability.mjs';

const profile={model:'gemini-4-neon',effort:'medium',mode:'cap'};
const unknown=JSON.stringify(Object.fromEntries(Array.from({length:12},(_,i)=>['Q'+String(i+1).padStart(2,'0'),'未知'])));
const headers={'content-type':'application/json','x-lens':'1'};
async function setup(t,driver) {
  const dir=mkdtempSync(join(tmpdir(),'lens-http-'));
  const {server,origin}=await start({dir,port:0,driver});
  t.after(async ()=>{
    await new Promise(resolve=>server.close(resolve));
    if(dir.startsWith(join(tmpdir(),'lens-http-'))) rmSync(dir,{recursive:true});
  });
  const call=(name,payload)=>fetch(origin+'/api/'+name,payload?{method:'POST',headers,body:JSON.stringify(payload)}:{});
  return {dir,call,origin};
}
test('只提供本机应用和必要的静态资源',async t=>{
  const {call,origin}=await setup(t);
  assert.match(origin,/^http:\/\/127\.0\.0\.1:\d+$/);
  for (const url of ['/','/app.js','/views.js','/styles.css','/print.svg']) {
    const response=await fetch(origin+url);
    assert.equal(response.status,200);
    assert.match(response.headers.get('content-security-policy'),/connect-src 'self'/);
  }
  assert.equal((await fetch(origin+'/lib/storage.mjs')).status,404);
  assert.equal((await fetch(origin+'/api/state',{headers:{Origin:'https://example.org'}})).status,403);
  assert.equal((await fetch(origin+'/api/new',{method:'POST'})).status,403);
  assert.equal((await call('new',{text:'a'.repeat(140000)})).status,413);
  const state=await (await call('state')).json();
  assert.equal(state.models.length,11);
  assert.equal(state.history.length,0);
});

test('错误可重试，完整检测只记一次，原文和答案不落盘',async t=>{
  const {dir,call}=await setup(t);
  const {id,prompts,sizes}=await (await call('new',{})).json();
  assert.equal(prompts.length,4);
  assert.match(prompts[3],/Q12/);
  let v=19;
  const replies=sizes.map(n=>Array.from({length:n},(_,i)=>{v=v*16807%2147483647;return 1+v%150+(i%2)*200}).join(' '));
  const request={id,...profile,mode:'all',replies,capability:unknown};
  assert.equal((await call('run',{...request,model:'other'})).status,400);
  assert.equal((await call('run',{...request,capability:'{}'})).status,422);
  const invalid=await call('run',{...request,replies:[replies[0],'12',replies[2]]});
  assert.equal((await invalid.json()).step,1);
  assert.equal((await (await call('state')).json()).history.length,0);
  const {record,review}=await (await call('run',request)).json();
  assert.equal(record.fingerprint.candidates.length,5);
  assert.deepEqual(record.fingerprint.counts,sizes);
  assert.equal(record.capability.score,0);
  assert.equal(review.length,12);
  assert.equal((await call('run',request)).status,200);
  assert.equal((await (await call('state')).json()).history.length,1);
  const saved=readFileSync(join(dir,id+'.json'),'utf8');
  assert.ok(!saved.includes('未知') && !saved.includes(replies[1]) && !saved.includes('"expected"'));
});

function baseline(dir){
  for(const score of [75,100,92]){
    const items=Array.from({length:12},(_,i)=>({id:'Q'+(i+1),pass:i<Math.round(12*score/100),label:'测试'}));
    storage(dir).save({...profile,id:randomUUID(),schema:1,date:new Date(1000+score).toISOString(),alerts:[],notes:[],
      read:false,capVersion:CAP_VERSION,capability:{correct:items.filter(x=>x.pass).length,total:12,items,score}});
  }
}
test('独立能力检测关联历史、触发提醒、标为已读后可重新加载',async t=>{
  const {call,dir}=await setup(t);
  baseline(dir);
  const {id}=await (await call('new',{})).json();
  const {record}=await (await call('run',{id,...profile,capability:unknown})).json();
  assert.equal(record.baseline,92);
  assert.equal(record.alerts[0].kind,'score');
  assert.equal(record.read,false);
  await call('ack',{ids:[id]});
  assert.equal(JSON.parse(readFileSync(join(dir,id+'.json'),'utf8')).read,true);
});

test('损坏的历史文件隔离并提示，暂停能力基线比较',async t=>{
  const {call,dir}=await setup(t);
  baseline(dir);
  const corrupt=join(dir,randomUUID()+'.json');
  writeFileSync(corrupt,'{"oops"');
  const r=await call('state');
  assert.equal(r.status,200);
  const state=await r.json();
  assert.equal(state.skipped,1);
  assert.equal(state.history.length,3);
  const {id}=await (await call('new',{})).json();
  const {record}=await (await call('run',{id,...profile,capability:unknown})).json();
  assert.equal(record.baseline,null);
  assert.equal(record.alerts.length,0);
  assert.match(record.notes.join(''),/暂停/);
  assert.equal(readFileSync(corrupt,'utf8'),'{"oops"');
});

const available=async()=>[{model:profile.model,effort:'medium',slug:'gemini-4-neon-medium'}];
async function ended(call,id){
  for(let i=0;i<100;i++){
    const job=await (await call('auto/status',{id})).json();
    if(['failed','cancelled','done'].includes(job.phase))return job;
    await new Promise(resolve=>setTimeout(resolve,30));
  }
  assert.fail('job took too long');
}

test('一键串行 4 次，只发送引擎题目，CLI 历史与手动基线隔离',async t=>{
  let v=19,concurrent=0;
  const asked=[];
  const {call,dir}=await setup(t,{models:available,async ask({slug,prompt}){
    asked.push(prompt);
    assert.equal(++concurrent,1);
    assert.equal(slug,'gemini-4-neon-medium');
    await new Promise(resolve=>setTimeout(resolve,8));
    concurrent--;
    if(prompt.includes('Q12'))return unknown;
    const n=Number(prompt.match(/29[2-9]|3[0-2]\d|33[0-2]/)?.[0]);
    return Array.from({length:n},(_,i)=>{v=v*16807%2147483647;return 1+v%150+(i%2)*200}).join(' ');
  }});
  baseline(dir);
  const {id}=await (await call('auto/start',{...profile,mode:'all',prompt:'无关提示词',slug:'invalid'})).json();
  const result=await ended(call,id);
  assert.equal(result.phase,'done',result.error);
  assert.deepEqual(result.completed,[0,1,2,3]);
  assert.equal(asked.length,4);
  assert.ok(asked.slice(0,3).every(p=>p.includes('355') && !p.includes('无关提示词')));
  assert.match(asked[3],/Q12/);
  const {history,policy}=await (await call('state')).json();
  assert.equal(history.length,4);
  assert.equal(history[3].source,'agy');
  // Random prompt lengths can yield a high-confidence identity mismatch for
  // synthetic replies, independent of whether the capability baseline is isolated.
  const {candidates,warnings}=history[3].fingerprint;
  const identity=candidates[0].model!==profile.model &&
    candidates[0].confidence>=policy.minConfidence && !warnings.length;
  assert.deepEqual(history[3].alerts.map(a=>a.kind),identity?['identity']:[]);
  assert.equal(history[3].baseline,null);
  assert.equal(history[3].fingerprint.candidates.length,5);
  assert.equal(history[3].capability.score,0);
});

test('可停止、可恢复进度，同步和重复点击不多发题，取消不写入成绩',async t=>{
  let calls=0;
  const {call}=await setup(t,{models:available,async ask({signal}){
    calls++;
    return new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(new Error('取消')),{once:true}));
  }});
  assert.equal((await call('auto/models',{})).status,200);
  const {id}=await (await call('auto/start',profile)).json();
  assert.equal((await call('auto/start',profile)).status,409);
  const state=await (await call('state')).json();
  assert.equal(state.active.id,id);
  assert.equal(state.active.step,3);
  await call('auto/cancel',{id});
  assert.equal((await ended(call,id)).phase,'cancelled');
  assert.equal(calls,1);
  assert.deepEqual((await (await call('state')).json()).history,[]);
});

test('不可用档位不回退，工具污染与格式错误均不写入历史',async t=>{
  let calls=0;
  const {call}=await setup(t,{models:available,async ask(){
    if(++calls===1)throw new Error('尝试调用工具');
    return '{}';
  }});
  assert.equal((await call('auto/start',{...profile,model:'gemini-pro-orchestrator'})).status,400);
  for(const [effort,pattern] of [['high',/不支持/],['medium',/工具/],['medium',/Q01/]]){
    const {id}=await (await call('auto/start',{...profile,effort})).json();
    const job=await ended(call,id);
    assert.equal(job.phase,'failed');
    assert.match(job.error,pattern);
  }
  assert.equal(calls,2);
  assert.deepEqual((await (await call('state')).json()).history,[]);
});
