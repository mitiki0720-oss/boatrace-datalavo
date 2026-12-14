import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawn} from "node:child_process";
import {performance} from "node:perf_hooks";

const base="https://mitiki0720-oss.github.io/boatrace-datalavo/";
const delay=ms=>new Promise(r=>setTimeout(r,ms));
const fetchBounded=(url,options={})=>fetch(url,{...options,signal:AbortSignal.timeout(20000)});
async function marker(){
  const r=await fetchBounded(base+"deployment-revision.json?audit="+Date.now(),{cache:"no-store"});
  assert.equal(r.status,200,"public revision HTTP");
  const m=await r.json();assert.match(m.sourceSha,/^[a-f0-9]{40}$/);return m;
}
const before=await marker();
console.log("[boat-ex7-public-start]",JSON.stringify(before));
const retired=[
  "data/boatrace-ex/audit/current-day-registry-linkage-gap-2026-08-03.generated.json",
  "data/monthly-review/boat/00_race_level_normalized.csv",
  "data/boatrace/venue-features/index.json",
  "venue-features-page/backgrounds/venue-features-bg-water-analytics.png"
];
const missing=await Promise.all(retired.map(async path=>{
  const r=await fetchBounded(base+path+"?audit="+Date.now());await r.body?.cancel();
  return {path,status:r.status};
}));
console.log("[boat-ex7-retired-http]",JSON.stringify(missing));
assert.ok(missing.every(x=>x.status===404||x.status===410),"retired URLs remain accessible");
const profile=mkdtempSync(join(tmpdir(),"boat-ex7-"));
const chrome=spawn(process.env.CHROME_BIN||"google-chrome",["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--no-first-run","--window-size=1440,1000","--remote-debugging-port=0","--user-data-dir="+profile,"about:blank"],{stdio:"ignore"});
let socket;
try{
  let port;
  for(let i=0;i<100&&!port;i++){try{port=Number(readFileSync(join(profile,"DevToolsActivePort"),"utf8").split("\n")[0]);}catch{}if(!port)await delay(100);}
  assert.ok(port,"Chrome DevTools port");
  const tabs=await (await fetchBounded("http://127.0.0.1:"+port+"/json/list")).json();
  const tab=tabs.find(x=>x.type==="page");assert.ok(tab,"page target");
  socket=new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((ok,bad)=>{socket.addEventListener("open",ok,{once:true});socket.addEventListener("error",bad,{once:true});});
  let seq=0,active=false,requests=new Map(),last=performance.now();
  const pending=new Map();
  socket.addEventListener("message",event=>{
    const m=JSON.parse(event.data);
    if(m.id){const p=pending.get(m.id);if(p){clearTimeout(p.timer);pending.delete(m.id);m.error?p.reject(Error(JSON.stringify(m.error))):p.resolve(m.result);}return;}
    if(!active)return;
    const p=m.params||{};
    if(m.method==="Network.requestWillBeSent"&&/^https?:/.test(p.request.url)){requests.set(p.requestId,{url:p.request.url,type:p.type,done:false,bytes:0});last=performance.now();}
    const row=requests.get(p.requestId);if(!row)return;
    if(m.method==="Network.responseReceived"){row.status=p.response.status;row.mime=p.response.mimeType;row.cached=!!(p.response.fromDiskCache||p.response.fromServiceWorker||row.cached);}
    if(m.method==="Network.requestServedFromCache")row.cached=true;
    if(m.method==="Network.loadingFinished"){row.done=true;row.bytes=p.encodedDataLength;last=performance.now();}
    if(m.method==="Network.loadingFailed"){row.done=true;row.failed=p.errorText;last=performance.now();}
  });
  const cmd=(method,params={})=>new Promise((resolve,reject)=>{const id=++seq;const timer=setTimeout(()=>{pending.delete(id);reject(Error("CDP timeout "+method));},20000);pending.set(id,{resolve,reject,timer});socket.send(JSON.stringify({id,method,params}));});
  await cmd("Page.enable");await cmd("Runtime.enable");await cmd("Network.enable");await cmd("Network.setCacheDisabled",{cacheDisabled:false});
  const evalJs=async expression=>(await cmd("Runtime.evaluate",{expression,returnByValue:true})).result.value;
  const routes=[
    ["Dashboard","dashboard-page","h2","Fresh water insights"],
    ["Today","races-page","main","今日のレース"],
    ["Prediction","prediction-page",".boat-prediction-paste-textarea",""],
    ["Review","review-page","main","今日の結果整理"],
    ["Mobile","mobile-page","h1","Mobile Race Deck"]
  ];
  const measures=[];
  for(const [page,hash,selector,phrase] of routes){
    await cmd("Page.navigate",{url:"about:blank"});await delay(250);
    await cmd("Network.clearBrowserCache");
    // A synthetic Chromium profile only, never the user's browser.
    await cmd("Storage.clearDataForOrigin",{origin:new URL(base).origin,storageTypes:"all"});
    for(const phase of ["cold","repeat"]){
      requests=new Map();active=true;last=performance.now();const start=last;
      if(phase==="cold")await cmd("Page.navigate",{url:base+"#"+hash});
      else await cmd("Page.reload",{ignoreCache:false});
      let ready=null,nav=null,resources=[],quiet=false;
      while(performance.now()-start<30000){
        await delay(150);
        try{
          const state=await evalJs("(()=>{const el=document.querySelector("+JSON.stringify(selector)+");return {url:location.href,ready:!!el&&(!"+JSON.stringify(phrase)+"||el.textContent.includes("+JSON.stringify(phrase)+")),nav:performance.getEntriesByType('navigation')[0]?.toJSON(),paints:performance.getEntriesByType('paint').map(x=>x.toJSON()),resources:performance.getEntriesByType('resource').map(x=>({name:x.name,transfer:x.transferSize,encoded:x.encodedBodySize,decoded:x.decodedBodySize,duration:x.duration}))}})()");
          if(!state||!state.url.startsWith(base)||!state.url.endsWith("#"+hash))continue;
          if(state.ready&&ready===null)ready=Math.round(performance.now()-start);
          nav=state.nav?{...state.nav,paints:state.paints}:null;resources=state.resources||[];
          if(ready!==null&&nav?.loadEventEnd>0&&performance.now()-last>1200&&[...requests.values()].every(x=>x.done)){quiet=true;break;}
        }catch{}
      }
      active=false;
      const all=[...requests.values()],site=all.filter(x=>x.url.startsWith(base));
      const groups={};for(const x of site){const p=new URL(x.url).pathname.slice(new URL(base).pathname.length);const g=groups[p]??={path:p,requests:0,bytes:0,statuses:[],cacheHits:0};g.requests++;g.bytes+=x.bytes;g.statuses.push(x.status??x.failed??"pending");if(x.cached)g.cacheHits++;}
      const row={page,phase,renderMs:ready,domContentLoadedMs:Math.round(nav?.domContentLoadedEventEnd||0),loadMs:Math.round(nav?.loadEventEnd||0),fcpMs:Math.round(nav?.paints?.find(x=>x.name==="first-contentful-paint")?.startTime||0),quietMs:Math.round(performance.now()-start),quiet,requests:all.length,siteRequests:site.length,siteTransferBytes:site.reduce((n,x)=>n+x.bytes,0),allTransferBytes:all.reduce((n,x)=>n+x.bytes,0),failed:site.filter(x=>x.failed||x.status>=400).map(x=>({path:new URL(x.url).pathname,status:x.status,error:x.failed})),retiredRequests:site.filter(x=>retired.some(p=>x.url.includes(p))||/\/(?:boatrace-ex|monthly-review|venue-features|venue-features-page)\//.test(x.url)).length,top:Object.values(groups).sort((a,b)=>b.bytes-a.bytes).slice(0,12),json: Object.values(groups).filter(x=>x.path.endsWith(".json")),resourceDecodedBytes:resources.filter(x=>x.name.startsWith(base)).reduce((n,x)=>n+x.decoded,0)};
      measures.push(row);console.log("[boat-ex7-page]",JSON.stringify(row));
      assert.notEqual(ready,null,page+" did not render");
    }
  }
  const after=await marker();console.log("[boat-ex7-public-end]",JSON.stringify(after));
  console.log("[boat-ex7-summary]",JSON.stringify({revisionStable:before.sourceSha===after.sourceSha,sourceSha:before.sourceSha,jstDate:before.jstDate,measurements:measures.map(({page,phase,renderMs,loadMs,fcpMs,quietMs,quiet,requests,siteRequests,siteTransferBytes,retiredRequests})=>({page,phase,renderMs,loadMs,fcpMs,quietMs,quiet,requests,siteRequests,siteTransferBytes,retiredRequests}))}));
  assert.equal(before.sourceSha,after.sourceSha,"public revision changed during measurements");
  assert.ok(measures.every(x=>x.retiredRequests===0),"retired request found");
}finally{socket?.close();chrome.kill();await delay(200);try{rmSync(profile,{recursive:true,force:true});}catch{}}
