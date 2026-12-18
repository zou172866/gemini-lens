// Windows UI smoke check. Use only a throwaway Edge profile and a temporary history.
import {mkdtempSync,existsSync,readFileSync,writeFileSync,rmSync,mkdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {start} from '../server.mjs';
import {storage} from '../lib/storage.mjs';
import {CAP_VERSION} from '../lib/capability.mjs';
import {randomUUID} from 'node:crypto';

const root=mkdtempSync(join(tmpdir(),'gemini-lens-ui-'));
const profile=join(root,'edge');
const output=resolve('artifacts');
mkdirSync(output,{recursive:true});
const payload=JSON.stringify(Object.fromEntries(Array.from({length:12},(_,i)=>['Q'+String(i+1).padStart(2,'0'),'未知'])));
let calls=0;
const driver={
  async models(){return [{model:'gemini-4-neon',effort:'medium',slug:'gemini-4-neon-medium'}];},
  async ask({slug,signal}){
    assert.equal(slug,'gemini-4-neon-medium');
    calls++;
    await sleep(1200,null,{signal});
    return payload;
  }
};
const {origin,server}=await start({dir:join(root,'history'),driver});
const edge=process.env.EDGE_BIN || join(process.env['ProgramFiles(x86)'],'Microsoft','Edge','Application','msedge.exe');
const browser=spawn(edge,['--headless=new','--no-first-run','--disable-extensions','--disable-background-networking',
  '--disable-sync','--no-default-browser-check','--remote-debugging-port=0','--user-data-dir='+profile,'about:blank'],
  {windowsHide:true,stdio:['ignore','ignore','inherit'],env:{...process.env,HOME:root,USERPROFILE:root}});
const requests=new Map();
let id=0,ws;
async function send(method,params={}) {
  const msg={id:++id,method,params};
  const result=new Promise((ok,fail)=>requests.set(msg.id,{ok,fail}));
  ws.send(JSON.stringify(msg));
  return result;
}
async function evaluate(expression) {
  const output=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
  assert.ok(!output.exceptionDetails,output.exceptionDetails?.exception?.description || expression);
  return output.result.value;
}
async function until(expression) {
  for(let i=0;i<80;i++) {
    if (await evaluate(expression)) return;
    await sleep(100);
  }
  throw new Error('Timeout: '+expression+'\n'+await evaluate('document.body.innerText.slice(-900)'));
}
async function screenshot(file,width,height) {
  await send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
  await sleep(220);
  assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth'),file+' horizontal overflow');
  const {data}=await send('Page.captureScreenshot',{format:'png',captureBeyondViewport:true});
  writeFileSync(join(output,file+'.png'),Buffer.from(data,'base64'));
}
const click=sel=>evaluate('document.querySelector('+JSON.stringify(sel)+').click()');
const answer=text=>evaluate('document.getElementById("reply").value='+JSON.stringify(text)+';document.getElementById("reply").dispatchEvent(new Event("input"))');
const exceptions=[];
try {
  const portFile=join(profile,'DevToolsActivePort');
  for(let i=0;i<100 && !existsSync(portFile);i++) await sleep(100);
  const port=Number(readFileSync(portFile,'utf8').split('\n')[0]);
  const tabs=await (await fetch('http://127.0.0.1:'+port+'/json/list')).json();
  ws=new WebSocket(tabs.find(tab=>tab.type==='page').webSocketDebuggerUrl);
  await once(ws,'open');
  ws.onmessage=event=>{
    const message=JSON.parse(event.data);
    if (message.method==='Runtime.exceptionThrown') exceptions.push(message.params.exceptionDetails.exception.description);
    if (message.method==='Network.requestWillBeSent') {
      const url=message.params.request.url;
      if (!url.startsWith(origin+'/') && !url.startsWith('edge:')) exceptions.push(url);
    }
    const request=requests.get(message.id);
    if(request) {
      if (message.error) request.fail(new Error(message.error.message));
      else request.ok(message.result);
      requests.delete(message.id);
    }
  };
  await send('Runtime.enable');
  await send('Network.enable');
  await send('Page.enable');
  await send('Page.navigate',{url:origin});
  await until('document.querySelector("#check")?.hidden===false');
  await screenshot('desktop',1440,1000);
  await screenshot('mobile',390,880);
  await screenshot('tablet',940,900);
  await screenshot('laptop',1280,850);
  assert.equal(calls,0);
  await click('#manual-tab');
  await until('document.querySelector("#prompt")?.innerText.length>20');
  await click('#next');
  assert.match(await evaluate('document.getElementById("notice").innerText'),/粘贴/);
  await click('[data-example]');
  await screenshot('example',1280,850);
  await click('#close');
  // Three prior scores are synthetic and stored only inside the throwaway profile.
  for (const [i,correct] of [10,11,9].entries()) {
    const items=Array.from({length:12},(_,j)=>({id:'Q'+(j+1),pass:j<correct,label:'合成题'}));
    storage(join(root,'history')).save({schema:1,id:randomUUID(),date:new Date(Date.now()-(4-i)*86400000).toISOString(),
      model:'gemini-4-neon',effort:'medium',mode:'cap',alerts:[],notes:['合成样本'],read:false,capVersion:CAP_VERSION,
      capability:{score:Math.round(100*correct/12),total:12,correct,items}});
  }
  let v=19;
  for(let j=0;j<3;j++) {
    const size=await evaluate('Number(document.querySelector("#meter").textContent.split("/")[1].trim().split(" ")[0])');
    assert.ok(size>=292);
    const reply=Array.from({length:size},(_,i)=>{v=v*16807%2147483647;return 1+v%150+(i%2)*200}).join(' ');
    await answer(reply);
    if (j===0) {
      await send('Page.reload');
      await until('document.querySelector("#reply")?.value.length>500');
    }
    await click('#next');
  }
  await answer(payload);
  await click('#next');
  await until('document.querySelector("dialog").open');
  assert.match(await evaluate('document.querySelector("dialog").innerText'),/0 \/ 100/);
  assert.equal(await evaluate('document.querySelectorAll("meter").length'),5);
  assert.match(await evaluate('document.querySelector("dialog").innerText'),/能力得分下降/);
  await screenshot('result',1280,960);
  await click('#dismiss');
  await click('#goto-history');
  await until('!document.querySelector("#history").hidden');
  assert.equal(await evaluate('document.querySelectorAll("#log tbody tr").length'),4);
  assert.equal(await evaluate('document.querySelectorAll("#big-trend .plot").length'),1);
  await screenshot('history',1280,850);
  await click('#log button');
  await click('#dismiss');
  await click('[href="#alerts"]');
  await until('!document.querySelector("#alerts").hidden');
  await until('!document.querySelector("#badge").hidden');
  await click('#ack');
  await until('document.querySelector("#badge").hidden');
  await click('nav [href="#check"]');
  await until('!document.querySelector("#check").hidden');
  await click('#reset');
  await until('!document.querySelector("#reply").readOnly');
  await evaluate('const m=document.querySelector("#mode"); m.value="cap";m.dispatchEvent(new Event("change"))');
  await until('document.querySelector("#prompt").innerText.includes("Q12")');
  await click('#auto-tab');
  await click('#sync-models');
  await until('document.querySelector("#model").options.length===1');
  await evaluate('document.querySelector("#mode").value="cap";document.querySelector("#mode").dispatchEvent(new Event("change"))');
  await click('#auto-start');
  await until('document.querySelector("#auto-cancel").hidden===false');
  await click('#auto-cancel');
  await until('document.querySelector("#auto-label").innerText.includes("已停止")');
  await click('#auto-start');
  await until('document.querySelector("#auto-cancel").hidden===false');
  await send('Page.reload');
  await until('document.querySelector("#auto-cancel")?.hidden===false');
  await until('document.querySelector("dialog").open');
  assert.match(await evaluate('document.querySelector("dialog").innerText'),/CLI/);
  assert.equal(calls,2);
  await click('#dismiss');
  await click('#goto-history');
  await until('!document.querySelector("#history").hidden');
  assert.equal(await evaluate('document.querySelectorAll("#log tbody tr").length'),1);
  assert.equal(await evaluate('document.querySelectorAll("#profiles option").length'),2);
  await evaluate('location.hash="report/"+document.querySelector("#log button").dataset.report');
  await until('document.querySelector("dialog").open');
  assert.match(await evaluate('document.querySelector("dialog").innerText'),/CLI/);
  await click('#dismiss');
  await click('#help');
  await click('#shutdown');
  await click('#stop');
  await until('document.body.innerText.includes("服务已停止")');
  assert.deepEqual(exceptions,[]);
  console.log('PASS: Edge desktop/mobile, full manual run, history, alerts, CLI sync, stop, refresh during job, report and separate profiles.');
} finally {
  if(ws?.readyState===1) {ws.send(JSON.stringify({id:++id,method:'Browser.close'}));ws.close();}
  await sleep(550);
  if (browser.exitCode==null) browser.kill();
  server.close();
  if (root.startsWith(join(tmpdir(),'gemini-lens-ui-'))) {
    try { rmSync(root,{recursive:true,maxRetries:4,retryDelay:250}); }
    catch(e) {console.warn('Temporary profile in use',e.message);}
  }
}
