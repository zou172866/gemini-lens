const terminal = new Set(['failed','cancelled','done']);
const indices = {all:[0,1,2,3],fp:[0,1,2],cap:[3]};

export class JobError extends Error {
  constructor(message, status=409) { super(message); this.status=status; }
}

// Only server-generated questions enter the driver. No client-supplied prompts,
// program names, flags, working directories or model slugs are executed.
export function automatic({driver, makeRound, evaluate, commit}) {
  let job;
  const active = () => job && !terminal.has(job.status.phase) ? job.status : null;
  async function models(signal) {
    const found=await driver.models({signal});
    if (!found.length) throw new JobError('agy 没有列出独立的 Gemini 型号，请检查登录或可用额度。',422);
    return found;
  }
  function status(id) {
    if (!job || id!==job.status.id) throw new JobError('本轮已结束或服务已重启。请查看历史记录。',404);
    return job.status;
  }
  function cancel(id) {
    if (!active() || id!==job.status.id) return;
    job.status.phase='cancelling';
    job.controller.abort();
  }
  async function run(handle, options) {
    const {status:s,controller:{signal}}=handle;
    try {
      const available=await models(signal);
      signal.throwIfAborted();
      const entry=available.find(item=>item.model===s.model && item.effort===s.effort);
      if (!entry) throw new JobError('当前账号不支持这个型号与思考档位。请同步可用型号后重新选择。');
      const round=await makeRound();
      const input={...options,replies:[]};
      const prompts=round.prompts;
      for (const i of indices[s.mode]) {
        signal.throwIfAborted();
        s.phase='running';
        s.step=i;
        const text=await driver.ask({slug:entry.slug,prompt:prompts[i],signal});
        signal.throwIfAborted();
        if (i===3) input.capability=text;
        else input.replies[i]=text;
        s.completed.push(i);
      }
      s.phase='scoring';
      const result=await evaluate(round,input);
      signal.throwIfAborted();
      const record=result.record;
      record.source='agy';
      record.durationMs=Date.now()-s.startedAt;
      commit(record);
      s.recordId=record.id;
      s.review=result.review;
      s.phase='done';
      // Keep per-question details briefly for the open tab. No raw replies on disk.
      setTimeout(()=>{delete s.review;},5*60_000).unref();
    } catch(e) {
      if (signal.aborted) s.phase='cancelled';
      else {
        s.phase='failed';
        s.error=e.code && e.name!=='AbortError' ? '本地处理失败，请检查检测引擎和目录权限。' : e.message;
        if (indices[s.mode].includes(e.step)) s.step=e.step;
      }
    } finally { s.finishedAt=Date.now(); }
  }
  function begin(options) {
    if (active()) throw new JobError('已有自动检测正在运行，请等待完成或先停止。');
    const s={...options,id:crypto.randomUUID(),phase:'checking',step:null,completed:[],startedAt:Date.now()};
    job={status:s,controller:new AbortController()};
    void run(job,options);
    return s;
  }
  return {begin,active,status,cancel,models,shutdown:()=>cancel(job?.status.id)};
}
