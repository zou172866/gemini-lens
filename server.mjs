import { createServer } from 'node:http';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { readFileSync } from 'node:fs';
import { randomInt, randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { storage } from './lib/storage.mjs';
import { analyze, POLICY } from './lib/analysis.mjs';
import { makeFingerprint, gradeFingerprint, FP_VERSION, listModels } from './lib/fingerprint.mjs';
import { makeCapability, gradeCapability, CAP_VERSION } from './lib/capability.mjs';
import { createAgy } from './lib/agy.mjs';
import { automatic, JobError } from './lib/automatic.mjs';

const assets = new Map([
  ['/', ['index.html','text/html']], ['/app.js',['app.js','text/javascript']],
  ['/styles.css',['styles.css','text/css']], ['/lens.svg',['lens.svg','image/svg+xml']],
  ['/print.svg',['print.svg','image/svg+xml']], ['/icons.js',['icons.js','text/javascript']],
  ['/views.js',['views.js','text/javascript']], ['/auto.js',['auto.js','text/javascript']]
]);

class InputError extends Error {
  constructor(message, status=400, step) { super(message); this.status = status; this.step = step; }
}

async function body(req) {
  if (req.headers['content-type']?.split(';')[0] !== 'application/json') throw new InputError('需要 JSON 请求。',415);
  const buffers = [];
  let length = 0;
  for await (const bit of req) {
    length += bit.length;
    if (length > 128 * 1024) throw new InputError('内容过长，请只粘贴本题的模型回复。',413);
    buffers.push(bit);
  }
  try {
    const obj = JSON.parse(Buffer.concat(buffers).toString());
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) return obj;
  } catch { /* report a consistent message for invalid JSON */ }
  throw new InputError('请求格式不正确。');
}

function config({ model, effort, mode }) {
  if (typeof model !== 'string' || !/^gemini-[a-z0-9][a-z0-9._-]{0,78}$/.test(model))
    throw new InputError('请填写以 gemini- 开头的完整型号。');
  if (!['low','medium','high','xhigh','default'].includes(effort)
    || !['all','fp','cap'].includes(mode)) throw new InputError('请检查思考档位和检测模式。');
  return { model, effort, mode };
}

async function evaluate(round, input, models) {
  const {id, challenges, seed} = round;
  const options = config(input);
  const { mode } = options;
  let fingerprint = null, capability = null, review = [];
  if (mode !== 'cap') {
    if (!Array.isArray(input.replies) || input.replies.length !== 3 ||
      input.replies.some(v => typeof v !== 'string' || !v.trim()))
      throw new InputError('请填入三组完整的数字样本。');
    try {
      fingerprint = await gradeFingerprint(challenges, input.replies);
    } catch (err) {
      const n = err.message.match(/第\s*([123])/);
      throw new InputError(err.message, 422, n ? Number(n[1])-1 : 0);
    }
  }
  if (mode !== 'fp') {
    try {
      if (typeof input.capability !== 'string') throw new Error('请粘贴能力题的完整回复。');
      const result = gradeCapability(seed, input.capability);
      review = result.items;
      const { score, correct, total } = result;
      capability = { score, correct, total, items: review.map(({id,label,pass}) => ({id,label,pass})) };
    } catch (err) { throw new InputError(err.message, 422, 3); }
  }
  const record = { schema:1, id, date:new Date().toISOString(), ...options, read:false,
    enrolled:models.includes(options.model), fpVersion:FP_VERSION, capVersion:CAP_VERSION,
    fingerprint, capability };
  return { record, review };
}

async function makeRound() {
  const id = randomUUID(), seed = randomInt(1,2**31), challenges = await makeFingerprint();
  return {id,seed,challenges,prompts:[...challenges.map(c=>c.prompt),makeCapability(seed)]};
}

export async function start({ dir = fileURLToPath(new URL('./data/',import.meta.url)), port = 0, driver=createAgy() } = {}) {
  const db = storage(dir);
  const models = await listModels();
  const rounds = new Map();
  function commit(record) {
    const {history,skipped}=db.snapshot();
    Object.assign(record,analyze(record,history,record.enrolled,skipped));
    db.save(record);
    return [...history,record];
  }
  const auto=automatic({driver,makeRound,evaluate:(round,input)=>evaluate(round,input,models),commit});
  let origin;
  const server = createServer(async (req,res) => {
    res.setHeader('Cache-Control','no-store');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'");
    const json = (data,status=200) => {
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    };
    try {
      if ('http://' + req.headers.host !== origin || (req.headers.origin && req.headers.origin !== origin)
        || (req.method === 'POST' && req.headers['x-lens'] !== '1')) throw new InputError('只允许从本机检测页访问。',403);
      const path = req.url;
      if (req.method === 'GET' && assets.has(path)) {
        const [file, type] = assets.get(path);
        const data = readFileSync(new URL('./public/'+file,import.meta.url));
        res.writeHead(200,{'Content-Type':type+'; charset=utf-8'}); return res.end(data);
      }
      if (req.method === 'GET' && path === '/api/state') {
        return json({models:models.filter(s=>s.startsWith('gemini-')), count:models.length,
          ...db.snapshot(), active:auto.active(), policy:POLICY, capVersion:CAP_VERSION, fpVersion:FP_VERSION});
      }
      if (req.method !== 'POST') throw new InputError('未找到该页面。',404);
      const input = await body(req);
      if (path === '/api/stop') {
        auto.shutdown();
        json({ stopped:true });
        server.close();
        return;
      }
      if (path === '/api/auto/models') {
        try { return json({models:await auto.models()}); }
        catch(e) { throw new InputError(e.message,422); }
      }
      if (path === '/api/auto/start') {
        const options=config(input);
        if (options.model.includes('orchestrator')) throw new InputError('请选择独立 Gemini 型号。');
        return json(auto.begin(options),202);
      }
      if (path === '/api/auto/cancel') {
        auto.cancel(input.id);
        return json(auto.status(input.id));
      }
      if (path === '/api/auto/status') return json(auto.status(input.id));
      if (path === '/api/new') {
        const round=await makeRound();
        const {id,prompts,challenges}=round;
        if (rounds.size >= 64) rounds.delete(rounds.keys().next().value);
        rounds.set(id, round);
        return json({id, prompts,
          sizes:challenges.map(c=>c.expected_count)});
      }
      if (path === '/api/ack') {
        if (!Array.isArray(input.ids)) throw new InputError('缺少提醒编号。');
        db.acknowledge(input.ids);
        return json(db.snapshot());
      }
      if (path === '/api/run') {
        const round = rounds.get(input.id);
        if (!round) {
          const existing = db.snapshot().history.find(r=>r.id===input.id);
          if (existing) return json({record:existing, review:[]});
          throw new InputError('本轮题目已经失效，请重新开始。',409);
        }
        if (round.busy) throw new InputError('正在计算本轮结果，请稍候。',409);
        round.busy = true;
        try {
          const result = await evaluate(round,input,models);
          const r = result.record;
          const history=commit(r);
          rounds.delete(input.id);
          return json({...result,history});
        } finally { round.busy = false; }
      }
      throw new InputError('未知操作。',404);
    } catch (e) {
      if (e instanceof InputError || e instanceof JobError) return json({error:e.message, step:e.step},e.status);
      console.error('本地处理失败', e.code || e.name);
      json({error:'无法读取引擎或本地记录，请检查项目文件和 data 目录权限。'},500);
    }
  });
  server.once('close',auto.shutdown);
  await new Promise((resolve,reject) => {
    server.once('error',reject);
    server.listen(port,'127.0.0.1',resolve);
  });
  origin = 'http://127.0.0.1:' + server.address().port;
  return { server, origin };
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const { origin } = await start();
  console.log('Gemini Lens · 本地检测面板\n' + origin + '/\n按 Ctrl+C 停止服务。');
  if (process.argv.includes('--open')) {
    const browser = process.platform === 'win32' ? 'explorer.exe' : process.platform === 'darwin' ? 'open' : 'xdg-open';
    spawn(browser,[origin+'/'],{stdio:'ignore',detached:true,windowsHide:true})
      .on('error',()=>console.log('请在浏览器中打开上方地址。')).unref();
  }
}
