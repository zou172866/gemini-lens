import {spawn as spawnChild} from 'node:child_process';
import {mkdtempSync, rmdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {stripVTControlCharacters} from 'node:util';

const binary = process.platform==='win32' ? 'agy.exe' : 'agy';
const maxBytes = 2*1024*1024;
// Session-scoped flags only. Strict tool approval is denied in print mode.
const settings = JSON.stringify({
  useG1Credits:false, agentMode:'', toolPermission:'strict', allowNonWorkspaceAccess:false
});

function modelOption(slug) {
  const parts = /^(gemini-[a-z0-9][a-z0-9.-]{0,78})-(xhigh|high|medium|low)$/.exec(slug);
  if (!parts || slug.includes('orchestrator')) return null;
  return {model:parts[1],effort:parts[2],slug};
}

function modelList(text) {
  const choices = new Map();
  for (const line of stripVTControlCharacters(text).split('\n')) {
    const slug = line.trim().split(/\s+/,1)[0];
    const option = modelOption(slug);
    if (option) choices.set(slug,option);
  }
  if (!choices.size) throw new Error('未读到可用的 Gemini 型号，请在终端检查 agy models。');
  return [...choices.values()];
}

// Stderr and the error envelope can include account, path and conversation details.
// Return a known category to the caller and never include their original text.
function failure(text) {
  if (/quota|rate.?limit|resource.exhausted|\b429\b|credits? exhausted|额度/i.test(text))
    return new Error('agy 额度不足或触发限流，请稍后重试。');
  if (/unauth|login|log in|sign in|\b401\b|未登录/i.test(text))
    return new Error('agy 尚未登录或登录已失效，请先在终端完成 agy login。');
  if (/invalid model|unknown model|model .*not recognized/i.test(text))
    return new Error('所选 Gemini 型号或档位不可用，请刷新模型列表。');
  if (/timeout|timed out|deadline exceeded/i.test(text)) return new Error('agy 响应超时，请稍后重试。');
  if (/flag provided but not defined|unknown flag|invalid settings/i.test(text))
    return new Error('agy 不支持当前检测参数，请检查 CLI 版本。');
  return new Error('agy 未能完成请求，请在终端检查登录、网络和可用模型。');
}

function streamReader(slug) {
  let result;
  const invalid = () => new Error('无法解析 agy 的单轮检测结果，请确认 CLI 支持 stream-json。');
  function line(text) {
    if (!text.trim()) return;
    let event;
    try {event=JSON.parse(text);} catch {throw invalid();}
    if (!event?.event || result) throw invalid();
    const update = event.step_update;
    if (event.init?.model) {
      // CLI versions may print the selected slug or the display label.
      const model = String(event.init.model).trim().toLowerCase()
        .replace(/\((extra high|extra|xhigh)\)$/,'xhigh').replace(/[()]/g,'').replace(/\s+/g,'-');
      if (model!==slug) throw new Error('agy 返回的模型或思考档位与所选配置不符，已停止检测。');
    }
    if (update?.subagent_info || update?.step_type==='subagent')
      throw new Error('本题调用了子代理，样本无效，请重新检测。');
    if (update?.step_type==='tool' || update?.tool_name || update?.tool_info)
      throw new Error('本题尝试调用工具，样本无效，请重新检测。');
    if (event.event==='result') {
      if (event.result?.status!=='SUCCESS') throw failure(event.result?.error || '');
      result=event.result;
    }
  }
  function finish() {
    if (!result || (result.num_turns!=null && result.num_turns!==1)) throw invalid();
    if (typeof result.response!=='string' || !result.response.trim())
      throw new Error('agy 没有返回有效回复，请重新检测。');
    return result.response.trim();
  }
  return {line,finish};
}

// One process and empty workspace per request. The prompt is one argv entry,
// never interpreted by a shell. Model lists and answers share the same limits.
function execute(spawn,args,signal,timeout,reader) {
  return new Promise((resolve,reject)=>{
    const cancelled = () => new Error('已取消 agy 检测。');
    if (signal?.aborted) return reject(cancelled());
    let cwd,child,timer,done=false,stdout='',stderr='',size=0;
    function clean() {
      // Never recursively delete files left by unrelated local customizations.
      if (cwd) {try {rmdirSync(cwd);cwd=null;} catch { /* not empty or still in use */ }}
    }
    function finish(error,value) {
      if (done) return;
      done=true;
      clearTimeout(timer);
      signal?.removeEventListener('abort',abort);
      clean();
      if (error) reject(error); else resolve(value);
    }
    function stop(error) {
      if (done) return;
      try {child.kill('SIGKILL');} catch { /* exit may have raced this signal */ }
      finish(error);
    }
    function abort() {stop(cancelled());}
    function data(chunk,isError) {
      if (done) return;
      size+=Buffer.byteLength(chunk);
      if (size>maxBytes) return stop(new Error('agy 输出超过上限，本轮已停止。'));
      if (isError) {stderr+=chunk;return;}
      stdout+=chunk;
      if (!reader) return;
      const lines=stdout.split('\n');
      stdout=lines.pop();
      try {for (const line of lines) reader.line(line);}
      catch (error) {stop(error);}
    }
    function launchError(error) {
      finish(new Error(error.code==='ENOENT'?'未找到 agy，请安装 Antigravity CLI 并确认已加入 PATH。':'无法启动 agy，请检查临时目录与 CLI 执行权限。'));
    }
    try {
      cwd=mkdtempSync(join(tmpdir(),'gemini-lens-agy-'));
      child=spawn(binary,args,{cwd,shell:false,windowsHide:true,stdio:['ignore','pipe','pipe']});
    } catch(error) {return launchError(error);}
    timer=setTimeout(()=>stop(new Error('agy 响应超时，本轮已停止。')),timeout);
    signal?.addEventListener('abort',abort,{once:true});
    child.once('error',launchError);
    for (const stream of [child.stdout,child.stderr]) {
      stream.setEncoding('utf8');
      stream.on('data',chunk=>data(chunk,stream===child.stderr));
      stream.on('error',()=>stop(new Error('读取 agy 输出失败，本轮已停止。')));
    }
    child.once('close',code=>{
      if (done) return clean();
      try {
        reader?.line(stdout);
        if (code!==0) throw failure(stderr);
        finish(null,reader ? reader.finish() : modelList(stdout));
      } catch(error) {finish(error);}
    });
  });
}

export function createAgy({spawn=spawnChild,modelsTimeoutMs=30_000,askTimeoutMs=600_000}={}) {
  return {
    async models({signal}={}) {
      return execute(spawn,['models'],signal,modelsTimeoutMs);
    },
    async ask({slug,prompt,signal}) {
      if (typeof slug!=='string' || !modelOption(slug)) throw new Error('无效的 Gemini 型号或档位。');
      if (typeof prompt!=='string' || !prompt.trim()) throw new Error('缺少检测题目。');
      const args=['--model',slug,'--output-format','stream-json','--disable-slash-commands',
        '--settings',settings,'--print-timeout',Math.ceil(askTimeoutMs/1000)+'s','-p',prompt];
      return execute(spawn,args,signal,askTimeoutMs,streamReader(slug));
    }
  };
}
