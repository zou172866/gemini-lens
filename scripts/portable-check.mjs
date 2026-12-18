// Windows smoke test: Node runs this harness, but is not on the EXE's search path.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync,
  realpathSync, rmSync, statSync, unlinkSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, parse, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

assert.equal(process.platform, 'win32', '请在 Windows 运行单文件验收。');
const source = process.argv[2] ? resolve(process.argv[2]) :
  fileURLToPath(new URL('../artifacts/Gemini-Lens.exe', import.meta.url));
assert.ok(statSync(source).isFile(), '请先生成 Windows EXE。');
const system = process.env.SystemRoot;
const system32 = join(system, 'System32');
for (const dir of [system, system32]) {
  for (const file of ['node.exe', 'agy.exe']) {
    assert.ok(!existsSync(join(dir, file)), '此系统目录包含 ' + file + '，无法验证无依赖启动。');
  }
}

const parent = realpathSync(tmpdir());
const root = mkdtempSync(join(parent, 'gemini-lens-portable-'));
const folder = join(root, '中文 单文件');
const exe = join(folder, 'Gemini Lens.exe');
const home = join(root, 'profile');
const local = join(home, 'AppData', 'Local');
const marker = join(local, 'GeminiLens', 'smoke-url.txt');
const drive = parse(home).root.slice(0, -1);
// Do not inherit NODE_OPTIONS, CLI paths, credentials or the caller's user profile.
const env = {
  SystemRoot:system, WINDIR:system, SystemDrive:parse(system).root.slice(0,-1),
  ComSpec:join(system32,'cmd.exe'), PATH:system32+';'+system, PATHEXT:'.EXE;.CMD;.BAT;.COM',
  USERPROFILE:home, HOME:home, HOMEDRIVE:drive, HOMEPATH:home.slice(drive.length),
  LOCALAPPDATA:local, APPDATA:join(home,'AppData','Roaming'), TEMP:join(root,'temp'),
  TMP:join(root,'temp'), GEMINI_LENS_SMOKE:'1'
};

async function waitFor(check, reason, timeout=60_000) {
  const deadline = Date.now()+timeout;
  do {
    if (await check()) return;
    await sleep(100);
  } while (Date.now()<deadline);
  throw new Error(reason);
}

async function withPortableApp(check) {
  if (existsSync(marker)) unlinkSync(marker);
  const child = spawn(exe, [], {cwd:folder, env, windowsHide:true, stdio:['ignore','ignore','inherit']});
  let launchError, origin;
  child.once('error', error=>{ launchError=error; });
  const request = (path, body) => fetch(origin+path, {
    signal:AbortSignal.timeout(15_000), redirect:'error',
    ...(body && {method:'POST', headers:{'Content-Type':'application/json','X-Lens':'1'}, body:JSON.stringify(body)})
  });
  async function api(path, body, status=200) {
    const response=await request('/api/'+path,body);
    const data=await response.json();
    assert.equal(response.status,status,path+' '+(data.error || response.status));
    return data;
  }
  try {
    await waitFor(()=>{
      if (launchError) throw launchError;
      if (child.exitCode) throw new Error('启动器退出，代码 '+child.exitCode);
      if (!existsSync(marker)) return false;
      const url=readFileSync(marker,'utf8').trim();
      if (!url) return false;
      assert.match(url,/^http:\/\/127\.0\.0\.1:[1-9]\d{0,4}\/?$/);
      origin=new URL(url).origin;
      return true;
    },'没有收到隔离环境的本机服务地址。');
    await check(api,request);
  } finally {
    try {
      if (origin) {
        assert.equal((await api('stop',{})).stopped,true);
        await waitFor(async()=>{
          try {
            await fetch(origin+'/api/state',{signal:AbortSignal.timeout(3000),redirect:'error'});
            return false;
          } catch (e) { return e.cause?.code==='ECONNREFUSED'; }
        },'关闭服务后仍可连接。',12_000);
        await waitFor(()=>child.exitCode!==null || child.signalCode!==null,'启动器未正常退出。',12_000);
        assert.equal(child.exitCode,0);
      }
    } finally {
      if (child.pid && child.exitCode===null && child.signalCode===null) child.kill();
    }
  }
  assert.deepEqual(readdirSync(folder),[basename(exe)],'EXE 所在目录产生了额外文件。');
}

async function firstRun(api,request) {
  const url=readFileSync(marker,'utf8');
  unlinkSync(marker);
  const duplicate=spawn(exe,[],{cwd:folder,env,windowsHide:true,stdio:'ignore',timeout:8000});
  const [code]=await once(duplicate,'exit');
  assert.equal(code,0,'再次双击时没有复用运行中的实例');
  await waitFor(()=>existsSync(marker) && readFileSync(marker,'utf8')===url,'没有收到重新打开原面板的信号',4000);
  const runtimeRoot=join(local,'GeminiLens','runtime');
  const caches=readdirSync(runtimeRoot);
  assert.equal(caches.length,1);
  const cache=join(runtimeRoot,caches[0]);
  const expected=JSON.parse(readFileSync(new URL('../package.json', import.meta.url),'utf8'));
  const embedded=JSON.parse(readFileSync(join(cache,'package.json'),'utf8'));
  assert.equal(embedded.name,expected.name);
  assert.equal(embedded.version,expected.version,'EXE 版本与当前源码不一致');
  const nodeHash=createHash('sha256').update(readFileSync(join(cache,'node.exe'))).digest('hex');
  assert.equal(nodeHash,'1c331340fa6cac5e4294725959070a143fa0507195a78ad77eed7943f719aac9');
  assert.match(readFileSync(join(cache,'NOTICES.txt'),'utf8'),/Node\.js v24\.22\.2/);
  for (const file of ['/','/app.js','/auto.js','/views.js','/icons.js','/styles.css','/lens.svg','/print.svg']) {
    const r=await request(file);
    assert.equal(r.status,200,file);
    const text=await r.text();
    assert.ok(text.trim(),file);
    if (file==='/') assert.match(text,/一键检测/);
  }
  const state=await api('state');
  assert.deepEqual(state.history,[]);
  assert.equal(state.active,null);
  assert.ok(state.models.includes('gemini-4-neon'));
  assert.match((await api('auto/models',{},422)).error,/未找到 agy/);

  // Exercise both engines with synthetic answers. No model requests or source imports.
  const {id,prompts,sizes}=await api('new',{});
  assert.equal(prompts.length,4);
  let v=19;
  const replies=sizes.map(n=>Array.from({length:n},(_,i)=>{
    v=v*16807%2147483647;
    return 1+v%150+(i%2)*200;
  }).join(' '));
  const answers=Object.fromEntries(Array.from({length:12},(_,i)=>['Q'+String(i+1).padStart(2,'0'),'未知']));
  for (const [,key,a,b] of prompts[3].matchAll(/【(Q0[12])】计算 (\d+) × (\d+)/g)) {
    answers[key]=String(BigInt(a)*BigInt(b));
  }
  const {record}=await api('run',{id,model:'gemini-4-neon',effort:'medium',mode:'all',
    replies,capability:JSON.stringify(answers)});
  assert.deepEqual(record.fingerprint.counts,sizes);
  assert.equal(record.fingerprint.candidates.length,5);
  assert.equal(record.capability.correct,2);
  assert.equal(record.capability.score,17);
  return record;
}

try {
  for (const path of [folder,local,env.APPDATA,env.TEMP]) mkdirSync(path,{recursive:true});
  copyFileSync(source,exe);
  let record;
  await withPortableApp(async (api,request)=>{ record=await firstRun(api,request); });
  assert.match(record.id,/^[a-f0-9-]{36}$/);
  const saved=join(local,'GeminiLens','data',record.id+'.json');
  assert.deepEqual(JSON.parse(readFileSync(saved,'utf8')),record);
  await withPortableApp(async api=>{
    const state=await api('state');
    assert.equal(state.skipped,0);
    assert.deepEqual(state.history,[record]);
  });
  console.log('PASS: 单 EXE、无 Node/agy PATH、运行时校验、托盘初始化、重复启动复用、界面资源、缺少 CLI 提示、离线双引擎评分、停止与重启恢复历史。');
} finally {
  assert.equal(realpathSync(root),root);
  assert.equal(dirname(root),parent);
  assert.match(basename(root),/^gemini-lens-portable-[A-Za-z0-9]{6}$/);
  rmSync(root,{recursive:true,maxRetries:8,retryDelay:250});
}
