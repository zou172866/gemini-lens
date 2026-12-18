import {icon} from './icons.js';
import * as view from './views.js';
import {autoPanel} from './auto.js';
const $ = id=>document.getElementById(id);
const setHidden = (id, value)=>{ $(id).hidden = value; };
const stepSets = {all:[0,1,2,3],fp:[0,1,2],cap:[3]};
const fields = ['model','effort','mode','custom'];
let state, round, step=0, replies=['','','',''], result, review=[], busy=false, timer;
let automatic=true, autoUI, autoConfig, manualConfig, autoReview, autoId;
const steps = ()=>stepSets[$('mode').value];
const current = ()=>({
  model: $('model').value || $('custom').value.trim().toLowerCase(),
  effort: $('effort').value, mode: $('mode').value, source:automatic?'agy':'manual'
});
const submitted = ()=>steps().filter(i=>replies[i].trim()).length;
const linkedReport = ()=>location.hash.match(/^#report\/([a-f0-9-]{36})$/)?.[1];
const page = ()=>linkedReport()?'history':['history','alerts'].includes(location.hash.slice(1))?location.hash.slice(1):'check';

async function api(path, data) {
  const response = await fetch('/api/'+path, data ? {method:'POST',headers:{'Content-Type':'application/json','X-Lens':'1'},body:JSON.stringify(data)} : {});
  const payload = await response.json();
  if (!response.ok) throw Object.assign(new Error(payload.error),{step:payload.step});
  return payload;
}

function toast(text) {
  $('toast').textContent = text;
  setHidden('toast',false);
  clearTimeout(timer);
  timer=setTimeout(()=>setHidden('toast',true),2600);
}
function error(text='') {
  $('notice').textContent = text;
  setHidden('notice',!text);
}
function modal(title, html) {
  $('modal-title').textContent = title;
  $('modal-body').innerHTML = html;
  if (!$('modal').open) $('modal').showModal();
  $('modal').scrollTop=0;
}
function close(){ $('modal').close(); }
function openLinkedReport() {
  const id=linkedReport();
  if (!id) return;
  const r=state.history.find(row=>row.id===id);
  history.replaceState(null,'','#history');
  if (!r) return toast('当前历史中没有这份报告。');
  $('profiles').value=view.key(r);
  historyView();
  showReport(id);
}

function showReport(id) {
  const r = state.history.find(s=>s.id===id);
  if (!r) return;
  modal('检测报告',view.report(r,id===result?.id ? review : id===autoId?autoReview:[])+
    '<div class="modal-foot"><button id="output" class="outline">'+icon('download')+'导出报告</button>'+
    '<button class="primary" id="dismiss">完成</button></div>');
  $('output').onclick=()=>download([r]);
  $('dismiss').onclick=close;
}
function download(rows) {
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([JSON.stringify({format:'gemini-lens-v1',records:rows},null,2)],{type:'application/json'}));
  a.href=url;
  a.download='gemini-lens-'+new Date().toISOString().slice(0,19).replaceAll(':','-')+'.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}

function persist() {
  try {
    if (result || !round) sessionStorage.removeItem('lens-draft');
    else sessionStorage.setItem('lens-draft',JSON.stringify({round,step,replies,config:current()}));
  } catch { /* the page is still usable with session storage disabled */ }
}

function selectConfig(config) {
  $('model').value=state.models.includes(config.model)?config.model:'';
  $('custom').value=$('model').value?'':config.model;
  $('effort').value=config.effort;
  $('mode').value=config.mode;
  setHidden('custom-wrap',!!$('model').value);
}

async function newRound() {
  close();
  if (busy) return;
  busy=true;
  try {
    round=await api('new',{});
    step=steps()[0];
    replies=['','','',''];
    result=null;
    review=[];
    persist();
  } catch (e) { toast(e.message); if (!round) throw e; }
  finally {busy=false;}
  render();
}
function reset() {
  if (!result && replies.some(v=>v.trim())) {
    modal('重新开始检测','<p>本轮尚未提交，重新开始会清空已粘贴的回复。历史记录会保留。</p>'+
      '<div class="modal-foot"><button class="outline" id="cancel">继续本轮</button><button id="confirm" class="primary">重新开始</button></div>');
    $('cancel').onclick=close;
    $('confirm').onclick=newRound;
  } else newRound();
}
function stepName(i) { return i===3?'能力测评':'指纹样本 '+(i+1); }
function updateInputs() {
  const group=steps();
  const hasReply = replies.some(s=>s.trim());
  for (const name of fields) $(name).disabled=busy || hasReply || !!result;
  $('auto-tab').disabled=$('manual-tab').disabled=busy;
  $('reply').readOnly=busy || !!result;
  $('reset').disabled=busy;
  $('reset').querySelector('span').textContent=result?'新一轮检测':'重新开始';
  $('back').disabled=step===group[0] || busy;
  $('next').disabled=busy;
  $('paste').disabled=busy || !!result;
  setHidden('clear',busy || !!result || !replies[step]);
  $('steps').innerHTML=group.map((s,i)=>{
    const ready=!!replies[s].trim(), active=s===step;
    const before=i?'<span class="'+(replies[group[i-1]].trim()?'passed':'')+'"></span>':'';
    return before+'<button data-step="'+s+'" class="step '+(active?'active':ready?'done':'')+'" '+
      (active?'aria-current="step"':'')+(busy?' disabled':'')+'><b>'+(ready&&!active ? icon('check') : i+1)+'</b>'+stepName(s)+'</button>';
  }).join('');
  $('next').innerHTML=busy?'正在计算…':result?'查看报告'+icon('chart'):
    step===group.at(-1)?'开始分析'+icon('chart'):'下一题'+icon('forward');
  if (step===3) $('meter').textContent=(new Set(replies[3].match(/"Q(?:0[1-9]|1[0-2])"/g))).size+' / 12 个题号';
  else $('meter').textContent=count(step)+' / '+round.sizes[step]+' 个整数';
  $('summary').innerHTML=view.summary(current(),submitted(),group.length,result);
}
function count(i) {
  return (replies[i].match(/[0-9]+/g)||[]).filter(n=>n>=1 && n<=355).length;
}
function renderStep() {
  error();
  $('prompt').textContent=round.prompts[step];
  $('prompt').scrollTop=0;
  $('prompt-title').textContent=step===3?'能力题提示词':'指纹提示词';
  $('instruction').textContent=step===3?'新开一次会话，独立作答 12 题。请勿使用工具或执行代码。':
    '在 Antigravity 新开会话，原样发送多语言题目，勿翻译或调用工具。';
  $('reply').value=replies[step];
  $('reply').placeholder=step===3?'粘贴含 Q01 到 Q12 的完整 JSON 回复…':'在此粘贴 Gemini 返回的数字序列…';
  $('reply').scrollTop=0;
  updateInputs();
  persist();
}
function validate(i) {
  if (!replies[i].trim()) return '请先粘贴'+stepName(i)+'的模型回复。';
  if (i!==3) {
    const min=Math.ceil(round.sizes[i]*0.55);
    if (count(i)<min) return '至少需要 '+min+' 个有效整数，请粘贴完整的数字序列。';
  }
}
async function next() {
  if (busy) return;
  if (result) return showReport(result.id);
  const config=current(), group=steps();
  if (!/^gemini-[a-z0-9][a-z0-9._-]{0,78}$/.test(config.model)) {
    error('请填写以 gemini- 开头的完整型号。');
    $('custom').disabled=false;
    $('custom').focus();
    return;
  }
  if (step!==group.at(-1)) {
    const problem=validate(step);
    if (problem) {error(problem);$('reply').focus();return;}
    step=group[group.indexOf(step)+1];
    renderStep();
    return;
  }
  for (const s of group) {
    const problem=validate(s);
    if (problem) {step=s;renderStep();error(problem);$('reply').focus();return;}
  }
  busy=true;
  error();
  updateInputs();
  try {
    const data=await api('run',{id:round.id,...config,replies:replies.slice(0,3),capability:replies[3]});
    result=data.record;
    review=data.review;
    state.history=data.history || state.history.filter(r=>r.id!==result.id).concat(result);
    persist();
    showReport(result.id);
  } catch (e) {
    if (group.includes(e.step)) {step=e.step;renderStep();}
    error(e.message);
  } finally {
    busy=false;
    updateInputs();
    updateBadge();
    plot();
  }
}
function plot() {
  if (!state || !$('profiles').options.length) return;
  const matches=(target,n)=>state.history.filter(r=>view.key(r)===target &&
    (!r.fingerprint || r.fpVersion===state.fpVersion) &&
    (!r.capability || r.capVersion===state.capVersion)).slice(-n);
  if (page()==='check') view.trend($('mini-trend'), matches(view.key(current()),10));
  if (page()==='history') view.trend($('big-trend'), matches($('profiles').value,30),true);
}

function updateBadge() {
  const unread=state.history.filter(r=>!r.read).reduce((n,r)=>n+r.alerts.length,0);
  $('badge').textContent=unread;
  setHidden('badge',!unread);
  $('ack').disabled=!unread;
}
function historyRows(){
  return state.history.filter(r=>view.key(r)===$('profiles').value);
}
function historyView() {
  const rows=historyRows();
  $('log').innerHTML=view.historyTable(rows);
  $('export').disabled=!rows.length;
  plot();
}
function render() {
  const dest=page();
  for (const link of document.querySelectorAll('[data-page]')) {
    const active=link.dataset.page===dest;
    setHidden(link.dataset.page,!active);
    link.classList.toggle('active',active);
    if (active) link.setAttribute('aria-current','page');
    else link.removeAttribute('aria-current');
  }
  const profiles=new Map(state.history.toReversed().map(r=>[view.key(r),view.profile(r)]));
  if (current().model) profiles.set(view.key(current()),view.profile(current()));
  $('profiles').replaceChildren(...Array.from(profiles,([value,label])=>new Option(label,value)));
  if (dest==='history' && historyRowsForCurrent()) $('profiles').value=view.key(current());
  updateBadge();
  if (dest==='check') {if(automatic)autoUI.paint();else renderStep();plot();}
  else if (dest==='history') historyView();
  else {
    $('inbox').innerHTML=view.inbox(state.history);
    $('rules').innerHTML=view.rules(state.policy);
  }
}
function historyRowsForCurrent() {return state.history.some(r=>view.key(r)===view.key(current()));}

async function copy() {
  const text=round.prompts[step];
  try {
    await navigator.clipboard.writeText(text);
    toast('提示词已复制，请在 Antigravity 新开会话');
  } catch {
    const range=document.createRange();
    range.selectNodeContents($('prompt'));
    const selection=getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    toast('已选中完整提示词，请按 Ctrl+C 复制');
  }
}
function onInput() {
  if (busy || result) return;
  replies[step]=$('reply').value;
  error();
  updateInputs();
  persist();
}
async function paste() {
  const target=step;
  try {
    const text=await navigator.clipboard.readText();
    if (step!==target || busy || result) return;
    if (!text.trim()) return toast('剪贴板里没有文字');
    $('reply').value=text;onInput();
  } catch { toast('请在回复框内按 Ctrl+V 粘贴'); }
  $('reply').focus();
}

function showExample(){
  modal('历史趋势示例','<div id="sample-chart"></div><div class="note-box">紫色是能力得分，绿色是每轮排名第一的模型置信度。即使指纹一直相似，实际能力得分也可能下降。</div>');
  const points=[83,92,83,83,75,67,58,75];
  view.trend($('sample-chart'),points.map((score,i)=>({capability:{score},date:new Date(2026,0,i+1,12),
    fingerprint:{candidates:[{confidence:[.86,.90,.88,.94,.85,.91,.88,.93][i]}]}})),true,true);
}
function selectSource(useAuto,active=null) {
  if (automatic && $('model').options.length) autoConfig=current();
  if (!automatic && $('model').options.length) manualConfig=current();
  automatic=useAuto;
  $('auto-tab').setAttribute('aria-pressed',String(automatic));
  $('manual-tab').setAttribute('aria-pressed',String(!automatic));
  $('auto-panel').hidden=!automatic;
  $('manual-panel').hidden=automatic;
  if (automatic) autoUI.show(autoConfig,active);
  else {
    const order=['gemini-4-neon','gemini-4-carbon','gemini-4-hydrogen','gemini-4-argon',...state.models.toReversed()];
    $('model').replaceChildren(...Array.from(new Set(order.filter(m=>state.models.includes(m))),m=>new Option(view.modelName(m),m)),new Option('其他 Gemini 型号',''));
    for (const opt of $('effort').options) opt.disabled=opt.hidden=false;
    selectConfig(manualConfig);
  }
  render();
}
function wire() {
  $('auto-tab').onclick=()=>{if(!automatic)selectSource(true);};
  $('manual-tab').onclick=()=>{if(automatic)selectSource(false);};
  $('next').onclick=next;
  $('back').onclick=()=>{step=steps()[steps().indexOf(step)-1];renderStep();};
  $('copy').onclick=copy;
  $('expand').onclick=()=>modal(stepName(step)+' · 完整提示词','<div dir="auto" class="prompt-modal">'+view.esc(round.prompts[step])+'</div>');
  $('paste').onclick=paste;
  $('clear').onclick=()=>{$('reply').value='';onInput();$('reply').focus();};
  $('reply').oninput=onInput;
  $('reset').onclick=reset;
  $('help').onclick=()=>{
    modal('使用指南',view.help(state));
    $('shutdown').onclick=()=>{
      modal('停止本地服务','<p>所有打开的检测页都会断开，未完成的题目将失效。已保存的报告会保留。</p>'+
        '<div class="modal-foot"><button id="cancel" class="outline">取消</button><button id="stop" class="primary">确认停止</button></div>');
      $('cancel').onclick=close;
      $('stop').onclick=async ()=>{
        try {
          await api('stop',{});
          sessionStorage.removeItem('lens-draft');
          document.body.innerHTML='<p id="load">本地服务已停止。下次双击 Gemini-Lens.exe 即可重新打开。<br>源码版请使用「启动检测面板.cmd」或 npm start。</p>';
        } catch(e) { $('modal-body').textContent=e.message; }
      };
    };
  };
  $('close').onclick=close;
  $('modal').onclick=e=>{if(e.target===$('modal')) close();};
  $('profiles').onchange=historyView;
  $('export').onclick=()=>download(historyRows());
  $('ack').onclick=async ()=>{
    try {
      const {history}=await api('ack',{ids:state.history.filter(r=>r.alerts.length&&!r.read).map(r=>r.id)});
      state.history=history;render();
    } catch(e) {toast(e.message);}
  };
  $('goto-history').onclick=()=>{location.hash='history';};
  for (const name of fields) $(name).addEventListener('change',()=>{
    if (automatic) {autoUI.change();return;}
    setHidden('custom-wrap',!!$('model').value);
    if (!steps().includes(step)) step=steps()[0];
    if (name==='mode') step=steps()[0];
    if(name==='model' && !$('model').value) $('custom').focus();
    renderStep();plot();
  });
  document.addEventListener('click',event=>{
    const el=event.target.closest('[data-step],[data-example],[data-report]');
    if (!el) return;
    if (el.hasAttribute('data-step') && !busy) {step=Number(el.dataset.step);renderStep();}
    if (el.hasAttribute('data-example')) showExample();
    if (el.dataset.report) showReport(el.dataset.report);
  });
  document.addEventListener('keydown',event=>{
    if (event.target.matches('circle[data-report]') && ['Enter',' '].includes(event.key)) {
      event.preventDefault();showReport(event.target.dataset.report);
    }
  });
  window.addEventListener('hashchange',()=>{close();render();openLinkedReport();window.scrollTo(0,0);});
  window.addEventListener('resize',plot);
}
async function init() {
  for (const i of document.querySelectorAll('i[data-icon]')) i.outerHTML=icon(i.dataset.icon).replace('<i>','<i class="'+i.className+'">');
  state=await api('state');
  if (state.skipped) {
    $('storage-notice').textContent='有 '+state.skipped+' 份历史记录无法读取，原文件已保留。请检查 data 目录后刷新，期间暂停能力基线对比。';
    setHidden('storage-notice',false);
  }
  const defaults={model:'gemini-4-neon',effort:'medium',mode:'all'};
  autoConfig=state.history.findLast(r=>r.source==='agy')||defaults;
  manualConfig=state.history.findLast(r=>r.source!=='agy')||defaults;
  autoUI=autoPanel({api,current,showReport,plot,toast,refresh:async (id,details)=>{
    state=await api('state');
    autoId=id;autoReview=details;
    updateBadge();
    if (page()!=='check') render();
    return state.history.find(r=>r.id===id);
  }});
  let draft;
  try {draft=JSON.parse(sessionStorage.getItem('lens-draft'));} catch { /* ignore invalid draft */ }
  if (draft?.round && !state.history.some(r=>r.id===draft.round.id)) {
    ({round,step,replies}=draft);
    manualConfig=draft.config;
  } else {
    round=await api('new',{});
    step=stepSets[manualConfig.mode][0];
  }
  setHidden('load',true);
  wire();
  selectSource(!!state.active || !replies.some(t=>t.trim()),state.active);
  openLinkedReport();
}
init().catch(e=>{
  setHidden('load',false);
  $('load').textContent='面板加载失败，请重新启动本地服务。'+e.message;
});
