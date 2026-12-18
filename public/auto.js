import {icon} from './icons.js';
import {esc,modelName,summary} from './views.js';

const $ = id=>document.getElementById(id);
const fixed = ['neon','carbon','hydrogen'].flatMap(name=>
  (name==='carbon'?['low','medium','high']:['low','medium','high','xhigh'])
    .map(effort=>({model:'gemini-4-'+name,effort})));
const order = {all:[0,1,2,3],fp:[0,1,2],cap:[3]};
const labels = ['指纹样本 1','指纹样本 2','指纹样本 3','能力测评'];
const subtitles=['独立会话 · 数字偏好','独立会话 · 数字偏好','独立会话 · 数字偏好','12 道题 · 本地逐题评分'];
const end = s=>['done','cancelled','failed'].includes(s?.phase);

export function autoPanel({api,current,refresh,showReport,plot,toast}) {
  let job, record, running=false, options=fixed, polling, synced=false;
  const paint=(message='')=>{
    const c=current(), steps=order[c.mode], n=steps.length;
    const count=job?.completed?.length || 0;
    const errors=message || job?.error || '';
    const descriptions = {
      checking:'正在核对可用型号…',running:'正在等待 Gemini 回复',scoring:'正在本机评分…',
      cancelling:'正在停止…',cancelled:'检测已停止',failed:'检测未完成',done:'报告已保存'
    };
    const phase=job?.phase;
    for (const name of ['model','effort','mode','auto-tab','manual-tab','sync-models']) $(name).disabled=running;
    $('auto-start').hidden=!!(running && job && !end(job));
    $('auto-start').disabled=running;
    $('auto-start').innerHTML=icon('play')+(record?'再测一轮':'一键检测');
    $('auto-cancel').hidden=!$('auto-start').hidden;
    $('auto-cancel').disabled=phase==='cancelling';
    $('auto-report').hidden=!record;
    $('auto-label').textContent=descriptions[phase] || (running?'正在连接 agy…':synced?'已同步可用型号':'开始前自动核对可用型号');
    $('auto-steps').innerHTML=steps.map((s,index)=>{
      const failed=phase==='failed' && job.step===s;
      const ok=job?.completed.includes(s) && !failed;
      const active=job?.step===s && phase==='running';
      const name=failed?'需复测':ok?'已取样':active?'检测中':end(job)?'未完成':'待检测';
      return '<div class="sample '+(failed?'bad':ok?'ok':active?'current':'')+'"><span>'+
        (ok?icon('check'):String(index+1).padStart(2,'0'))+'</span><div><h3>'+labels[s]+'</h3><p>'+subtitles[s]+
        '</p></div><small>'+name+'</small></div>';
    }).join('');
    $('auto-error').hidden=!errors;
    $('auto-error').textContent=errors;
    $('auto-hint').textContent=running && job && !end(job) ?
      '已完成 '+count+' / '+n+' 个会话 · '+Math.floor((Date.now()-job.startedAt)/1000)+' 秒' :
      record?'本轮用时 '+Math.round(record.durationMs/1000)+' 秒 · 已加入 CLI 历史':
      '本轮调用 '+n+' 次 agy，使用反重力额度。每题新开会话。';
    $('summary').innerHTML=summary(c,count,n,record,running?'检测中':phase==='cancelled'?'已停止':phase==='failed'?'未完成':'');
  };
  function efforts(want) {
    const allowed=options.filter(o=>o.model===$('model').value).map(o=>o.effort);
    for (const opt of $('effort').options) opt.disabled=opt.hidden=!allowed.includes(opt.value);
    $('effort').value=allowed.includes(want)?want:allowed.includes('medium')?'medium':allowed[0];
  }
  function configure(config){
    const unique=[...new Set(options.map(o=>o.model))];
    $('model').replaceChildren(...unique.map(m=>new Option(modelName(m),m)));
    $('model').value=unique.includes(config.model)?config.model:unique[0];
    $('mode').value=config.mode;
    $('custom-wrap').hidden=true;
    efforts(config.effort);
  }
  function change() {
    if(running) return;
    record=job=null;
    efforts($('effort').value);
    paint();plot();
  }
  function show(config,active) {
    if (active) {
      config=active;
      if (!options.some(o=>o.model===active.model && o.effort===active.effort)) options=[active,...options];
      running=true;job=active;record=null;
    }
    configure(config);
    paint();
    if (active) watch(active.id);
  }
  async function watch(id) {
    clearTimeout(polling);
    try {
      const pending=await api('auto/status',{id});
      if (job?.id!==id) return;
      job=pending;
      if (end(job)) {
        if (job.phase==='done') record=await refresh(job.recordId,job.review||[]);
        running=false;
        paint();plot();
        if (record && !$('check').hidden && !$('modal').open) showReport(record.id);
        else if (record) toast('自动检测已完成，可在历史记录中查看。');
        return;
      }
      paint();
      polling=setTimeout(()=>watch(id),950);
    } catch (e) {
      if (job?.id!==id) return;
      running=false;
      job=null;
      paint('无法获取进度，请刷新页面检查当前任务和历史记录。');
    }
  }
  $('sync-models').onclick=async ()=>{
    if(running) return;
    const config=current();
    running=true;
    record=job=null;
    paint();
    try {
      const result=await api('auto/models',{});
      options=result.models;
      synced=true;
      configure(config);
      running=false;
      paint();plot();
      toast('已同步 '+options.length+' 个可用档位');
    } catch(e) {running=false;paint(e.message);}
  };
  $('auto-start').onclick=async ()=>{
    if(running) return;
    running=true;
    job=record=null;
    paint();
    try {
      job=await api('auto/start',current());
      paint();
      watch(job.id);
    } catch(e) {running=false;paint(e.message);}
  };
  $('auto-cancel').onclick=async ()=>{
    if (!job || end(job)) return;
    $('auto-cancel').disabled=true;
    try {await api('auto/cancel',{id:job.id});}
    catch (e) {toast(e.message);}
  };
  $('auto-report').onclick=()=>showReport(record.id);
  return {show,change,paint};
}
