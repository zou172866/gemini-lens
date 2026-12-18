import { icon } from './icons.js';

export const esc = value => String(value).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export const efforts = {low:'Low',medium:'Medium',high:'High',xhigh:'Extra',default:'未指定'};
const modes = {all:'完整检测',fp:'模型指纹',cap:'能力评分'};
export const modelName = model => model.startsWith('gemini-') ?
  model.replaceAll('-',' ').replace(/\b[a-z]/g,c=>c.toUpperCase()) : model;
export const profile = r => modelName(r.model) + ' · ' + efforts[r.effort]+' · '+(r.source==='agy'?'CLI':'手动');
export const key = r => r.model + '/' + r.effort+'/'+(r.source??'manual');
const prob = r => r.fingerprint?.candidates[0].confidence;
const percent = n => n == null ? '—' : (100 * n).toFixed(1) + '%';
const stamp = date => new Date(date).toLocaleString('sv-SE').slice(0,16);
const time = r => stamp(r.date);
const score = r => r.capability?.score;
const tag = (text, cls='note') => '<span class="tag '+cls+'">'+esc(text)+'</span>';
const openButton = r => '<button class="link" data-report="'+esc(r.id)+'">查看报告'+icon('right')+'</button>';
const caution = r => r.fingerprint && (!r.enrolled || prob(r) == null || prob(r)<0.75 || r.fingerprint.warnings.length);

export function summary(current, count, total, record, statusText) {
  const label = record ? (record.alerts.length ? '需关注' : caution(record) ? '建议复测' : '已完成') :
    count ? '采集中' : '等待检测';
  const cls = record ? (record.alerts.length || caution(record) ? 'caution' : 'done') : 'idle';
  const hit = record?.fingerprint?.candidates[0];
  const model = current.model || '自定义型号';
  return '<div class="hero-top"><h2>本轮概览</h2>'+tag(statusText || label,cls)+'</div>'+
    '<div class="headline">'+esc(modelName(model))+'</div><div class="model-status">'+efforts[current.effort]+'<span></span>'+
    modes[current.mode]+'<span></span>'+count+' / '+total+'</div>'+
    '<div class="nums"><div><small>首选置信度</small><strong>'+
    (hit?.confidence == null ? '—' : (hit.confidence*100).toFixed(1))+'<em>%</em></strong></div>'+
    '<div><small>能力得分</small><strong>'+(record?.capability?.score ?? '—')+'<em>/ 100</em></strong></div></div>'+
    (record ? '<button class="result-link" data-report="'+record.id+'">'+(hit?'首选 '+esc(modelName(hit.model))+' · ':'')+'查看报告'+icon('right')+'</button>' : '');
}

export function rules(policy) {
  return '<p><b>指纹差异</b>　样本无异常、所选型号已入库，且其他型号以至少 '+(100*policy.minConfidence)+'% 的置信度排在第一位。低置信度仅提示复测。</p>'+
    '<p><b>能力下降</b>　同一取样方式、型号、思考档位和题库版本的前三轮得分取中位数。此后低于基线至少 '+policy.drop+' 分时提醒。</p>'+
    '<p>提醒在完成检测后显示。一次异常不足以证明模型被替换或推理预算被降低。</p>';
}

export function help(state) {
  return '<article class="help"><h3>一键调用 agy</h3>'+
    '<p>选择型号、档位和检测模式后点「一键检测」。面板会核对 agy models 列出的可用型号，逐题调用本机已登录的 agy CLI。完整检测使用 4 个独立会话，指纹 3 个，能力 1 个。检测期间可以刷新页面或停止。停止后已发出的请求仍可能计入额度。</p>'+
    '<p>只有同步型号或开始自动检测才调用 CLI。CLI 需要联网，可能保留会话记录。客户端版本、全局规则和提示词会影响结果，自动和手动分别建立基线。</p>'+
    '<h3>手动粘贴</h3>'+
    '<p>直接选择要测的 Gemini 型号和思考档位，关闭 Orchestrator，避免让其他模型或子代理代答。在检测台选好相同配置。</p>'+
    '<h3>复制题目，逐次开新会话</h3><p>完整检测共 4 次对话。前三次是多语言数字题，每道题原样发出，不要翻译。第四次是 12 道能力题，合并一次回答。每次只粘贴最终回复。若调用了工具或执行代码，请换新会话重测。</p>'+
    '<p>手动模式可离线评分。不要粘贴密钥、工程内容或私人对话。</p>'+
    '<h3>如何看报告</h3><p>Dubias 根据数字偏好对 '+state.count+' 个库内候选排名，包括 '+state.models.length+' 个 Gemini 型号。首选置信度是相对值，不能识别思考档位。CCFingerprint 依据答对比例计算百分制得分，合并答题的分数仅适合跟本面板同配置比较。</p>'+
    '<h3>提醒规则</h3>'+rules(state.policy)+
    '<h3>本地数据</h3><p>重启服务后请重新取题。历史记录只保存候选排名、题目对错、配置和时间等摘要。Windows 免安装版可右键托盘图标打开历史记录文件夹，源码版保存在项目内的 data 目录。两者都可从历史记录页导出摘要。</p>'+
    '<p class="small">'+esc(state.fpVersion)+'<br>'+esc(state.capVersion)+'</p></article>'+
    '<div class="modal-foot"><button class="outline" id="shutdown">停止本地服务</button></div>';
}

export function report(r,review=[]) {
  let html = '<article class="detail"><h3>'+esc(profile(r))+'</h3><p>'+time(r)+' · '+modes[r.mode]+
    (r.source==='agy'?' · '+Math.round(r.durationMs/1000)+' 秒':'')+' · 已保存至本机</p>';
  html += r.alerts.map(a=>'<div class="warn-box"><b>'+esc(a.title)+'</b><br>'+esc(a.message)+'</div>').join('');
  html += r.notes.map(n=>'<div class="note-box">'+esc(n)+'</div>').join('');
  if (r.fingerprint) {
    html += '<h3>模型指纹 · 前五名</h3>'+
      '<p>三组有效整数各 '+r.fingerprint.counts.join(' / ')+' 个。以下置信度仅表示库内相似程度。</p>'+
      r.fingerprint.candidates.map(({model,confidence},i)=>
        '<div class="row"><span>0'+(i+1)+'</span><div><b>'+esc(modelName(model))+'</b>'+
        (model===r.model?' · 所选型号':'')+'<meter min="0" max="1" value="'+Number(confidence)+'"></meter></div>'+
        '<span>'+percent(confidence)+'</span></div>').join('');
  }
  if (r.capability) {
    const {score,correct,total,items} = r.capability;
    html += '<h3>能力得分 · '+score+' / 100</h3><p>答对 '+correct+' / '+total+' 题'+(r.baseline!=null?' · 历史基线 '+r.baseline+' 分':'')+'</p>';
    html += items.map(({id,label,pass})=>{
      const answer = review.find(a=>a.id===id);
      return '<div class="row"><span>'+esc(id)+'</span><span>'+esc(label)+'</span>'+
        (pass?tag('正确','ok'):tag('错误','warn'))+
        (answer && !pass ? '<small>本轮回答　'+esc(answer.actual)+'<br>参考答案　'+esc(answer.expected)+'</small>' : '')+'</div>';
    }).join('');
  }
  return html+'<p class="small">请结合多轮同配置记录判断。指纹无法证明后端身份或推理预算。</p></article>';
}

export function trend(el, records, wide=false, sample=false) {
  const w = Math.max(el.clientWidth,250);
  const h = wide ? (w>650?224:168) : 154, left = 34, right=w-17, bottom=h-25;
  const x = i => records.length === 1 ? (left+right)/2 : left + i*(right-left)/Math.max(1,records.length-1);
  const y = value => bottom-(bottom-12)*value/100;
  let svg = '';
  for (const v of [0,25,50,75,100]) {
    svg += '<text x="24" y="'+(y(v)+4)+'" text-anchor="end">'+v+'</text><path class="grid" d="M'+left+' '+y(v)+'H'+right+'"/>';
  }
  const limit = Math.max(2, Math.floor((w-40)/70)+1);
  const shown = new Set(Array.from({length:limit},(_,i)=>Math.round(i*(records.length-1)/(limit-1))));
  const sameDay = records.length && time(records[0]).slice(0,10)===time(records.at(-1)).slice(0,10);
  records.forEach((r,i)=>{
    if (!shown.has(i)) return;
    const text = sameDay ? time(r).slice(11) : time(r).slice(5,10).replace('-','/');
    svg += '<text x="'+x(i)+'" y="'+(h-3)+'" text-anchor="middle">'+text+'</text>';
  });
  const series = [
    ['能力得分','#5058ed',score],
    ['首选置信度','#10ac97',r=>prob(r)==null?null:100*prob(r)]
  ];
  for (const [name,color,select] of series) {
    const points = records.map((r,i)=>({ r,i,v:select(r) })).filter(p=>p.v!=null);
    if (points.length>1) svg += '<polyline class="plot" stroke="'+color+'" points="'+points.map(({i,v})=>x(i)+','+y(v)).join(' ')+'"/>';
    for (const {r,i,v} of points) {
    const tip = time(r)+' · '+name+' '+(name==='能力得分'?v+' 分':percent(v/100)+' '+esc(r.fingerprint.candidates[0].model||''));
      svg += '<circle class="point" cx="'+x(i)+'" cy="'+y(v)+'" r="4.5" fill="'+color+'" '+
        (sample?'':'data-report="'+esc(r.id)+'" role="button" tabindex="0" aria-label="'+tip+'，查看报告"')+'><title>'+tip+'</title></circle>';
    }
  }
  el.innerHTML = '<div class="legend"><span>能力得分</span><span>首选置信度 (%)</span></div>'+
    '<div class="graph"><svg viewBox="0 0 '+w+' '+h+'" aria-label="检测趋势">'+svg+'</svg>'+
    (records.length?'':'<div class="empty-plot"><span>暂无同配置检测记录</span><button class="link" data-example>查看示例曲线</button></div>')+'</div>'+
    '<div class="caption">'+(sample?'仅为示例，未写入历史记录':records.length?
      (records.length===1?'再测一轮即可查看变化':'最近 '+records.length+' 轮 · 点击数据点查看报告'):'按相同型号和思考档位对比')+'</div>';
}

export function historyTable(rows) {
  if (!rows.length) return blank('history','还没有历史记录','完成检测后，报告会自动保存在本机。');
  return '<h2>检测记录 · '+rows.length+'</h2><div class="scroll"><table><thead><tr><th>时间</th><th>检测模式</th><th>首选候选</th><th>置信度</th><th>能力得分</th><th>状态</th><th>报告</th></tr></thead><tbody>'+
    rows.toReversed().map(r=>'<tr><td>'+time(r)+'</td><td>'+modes[r.mode]+'</td><td>'+
      (r.fingerprint?esc(modelName(r.fingerprint.candidates[0].model)):'—')+'</td><td>'+percent(prob(r))+
      '</td><td>'+(score(r)??'—')+'</td><td>'+(r.alerts.length?tag('需关注','warn'):caution(r)?tag('建议复测'):tag('已完成','ok'))+
      '</td><td>'+openButton(r)+'</td></tr>').join('')+'</tbody></table></div>';
}

export function inbox(rows) {
  return rows.toReversed().flatMap(r=>r.alerts.map(a=>'<article class="card alert-card '+(r.read?'':'unread')+'">'+
    '<div class="between"><div class="actions">'+(r.read?tag('已读'):tag('未读','warn'))+'<h2>'+esc(a.title)+'</h2></div>'+
    openButton(r)+'</div><p>'+esc(profile(r))+' · '+time(r)+'</p><p>'+esc(a.message)+'</p></article>')).join('') ||
    '<div class="card">'+blank('bell','暂无异常提醒','若指纹候选不同或能力得分明显下降，将在此显示。')+'</div>';
}

function blank(symbol,title,text) {
  return '<div class="blank">'+icon(symbol)+'<h2>'+title+'</h2><p>'+text+'</p><a href="#check" class="soft">前往检测台</a></div>';
}
