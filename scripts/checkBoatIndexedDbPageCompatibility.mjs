import assert from "node:assert/strict";
import {readFileSync,mkdtempSync,rmSync,existsSync,statSync} from "node:fs";
import {tmpdir} from "node:os";
import {join,resolve,extname} from "node:path";
import {createServer} from "node:http";
import {spawn} from "node:child_process";
const dist=resolve("dist"),prefix="/boatrace-datalavo/";
const feed=JSON.parse(readFileSync(join(dist,"data/boatrace/today.generated.json"),"utf8"));
const fixed=Date.parse(feed.generatedAt||feed.date+"T12:00:00+09:00");
assert.ok(feed.venues?.length&&Number.isFinite(fixed),"valid committed fixture");
const injected="<script>(()=>{const RealDate=Date;let fixed=Number(new URLSearchParams(location.search).get('s7Clock'))||"+fixed+";window.__setBoatTestClock=t=>{fixed=t};window.__boatFixtureDate="+JSON.stringify(feed.date)+";class TestDate extends RealDate{constructor(...a){super(...(a.length?a:[fixed]))}static now(){return fixed}}window.Date=TestDate;window.__s3copy='';window.__s3downloads=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async t=>{window.__s3copy=t}}});const create=URL.createObjectURL.bind(URL);URL.createObjectURL=b=>{if(b instanceof Blob)b.text().then(t=>window.__s3downloads.push(t));return create(b)};const click=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download)return;return click.call(this)};})();</script>";
function browserDriver(){
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)),results=[];
 const yes=(v,m)=>{if(!v)throw Error(m)};
 const frame=document.createElement("iframe");frame.style="width:1280px;height:900px";document.body.append(frame);
 const doc=()=>frame.contentDocument,win=()=>frame.contentWindow;
 const wait=async(f,label,timeout=30000)=>{const end=Date.now()+timeout;while(Date.now()<end){let v;try{v=f()}catch{}if(v)return v;await sleep(100)}throw Error("timeout "+label+" "+(doc()?.body?.innerText||"").slice(-4000))};
 const K={predictions:"kurari-boat-data-labo-prediction-records",practice:"kurari-boat-data-labo-practice-results",johnson:"kurari-boat-data-labo-johnson-predictions",reviewDrafts:"kurari-boat-data-labo-review-summary-drafts"};
 const base="/boatrace-datalavo/?boatStorageS2=1";
 const txt=["【展開予想】","S3原文保持🐟","【買い目📝】","厚め2点","01 1-2-3","02 1-3-2","本線3点","03 1-2-4","04 1-3-4","05 1-4-2","中穴3点","06 2-1-3","07 2-1-4","08 3-1-2","大穴2点","09 4-1-2","10 5-1-2","【設計メモ】","原文保持"].join("\n");
 const route=async(hash,selector,phrase)=>{win().location.hash=hash;await wait(()=>{const e=doc().querySelector(selector);return e&&(!phrase||e.textContent.includes(phrase))},hash);results.push(hash+" render")};
 const button=(container,label)=>Array.from(container.querySelectorAll("button")).find(b=>b.textContent.trim()===label&&!b.disabled);
 async function run(){
  try{
   localStorage.setItem(K.predictions,"{}");localStorage.setItem(K.practice,"{}");localStorage.setItem(K.johnson,"{}");localStorage.setItem(K.reviewDrafts,JSON.stringify({"s3-draft":"既存下書き🐟"}));
   localStorage.setItem("unrelated-s3-sentinel","untouched");
   const original=Object.fromEntries(Object.values(K).map(k=>[k,localStorage.getItem(k)]));
   frame.src=base+"#dashboard-page";
   await wait(()=>doc().querySelector("h2")?.textContent.includes("Fresh water insights"),"Dashboard");results.push("Dashboard render");
   await route("#races-page","main","今日のレース");
   await route("#prediction-page",".boat-prediction-paste-textarea");
   const first=await wait(()=>doc().querySelector('button[data-range-key="1r6r"]'),"front range");
   first.click();const front=await wait(()=>win().__s3copy,"front copy");
   win().__s3copy="";const second=await wait(()=>doc().querySelector('button[data-range-key="7r12r"]'),"back range");second.click();const back=await wait(()=>win().__s3copy,"back copy");
   yes(front!==back&&front.includes("COPY RANGE")&&back.includes("COPY RANGE"),"front/back text");results.push("actual Copy Range front/back");
   const ta=doc().querySelector(".boat-prediction-paste-textarea");
   ta.focus();ta.select();yes(doc().execCommand("insertText",false,txt),"native editor insertion");
   await wait(()=>ta.value===txt&&doc().body.innerText.includes(txt.split("\n").length+"行"),"React editor state");
   results.push("native input and React editor state");button(doc(),"保存").click();
   await wait(()=>Array.from(doc().querySelectorAll(".boat-prediction-paste-status article")).some(e=>e.textContent.includes("保存済み")),"saved status");
   const readRows=()=>new Promise((resolve,reject)=>{
     const request=indexedDB.open("kurari-boatrace-storage-s2-test-v1",1);
     request.onerror=()=>reject(request.error);
     request.onupgradeneeded=()=>{request.transaction.abort();};
     request.onsuccess=()=>{const db=request.result;const tx=db.transaction("records","readonly");const q=tx.objectStore("records").getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);tx.oncomplete=()=>db.close();tx.onabort=()=>{db.close();reject(tx.error)};};
   });
   const rows=await readRows();
   const saved=rows.filter(x=>x.kind==="predictions"&&x.value.rawPredictionText===txt&&x.value.predictionText===txt);
   yes(saved.length===1,"one durable IDB record with exact prediction and raw text");
   results.push("Prediction UI save: exact committed IDB record");
   
   const old=doc();win().location.reload();
   await wait(()=>doc()!==old&&doc().querySelector(".boat-prediction-paste-textarea"),"reload editor");
   const record=saved[0].value;
   const venueButton=Array.from(doc().querySelectorAll("button")).find(b=>b.innerText.split("\n").some(t=>t.trim()===record.venueName));
   if(venueButton)venueButton.click();
   const raceButton=await wait(()=>Array.from(doc().querySelectorAll("button")).find(b=>b.innerText.split("\n").some(t=>t.trim()===record.raceNo+"R")),"saved race button");
   raceButton.click();
   await wait(()=>doc().querySelector(".boat-prediction-paste-textarea")?.value===txt,"reopen exact text");
   yes((await readRows()).some(x=>x.kind==="predictions"&&x.key===saved[0].key&&x.value.rawPredictionText===txt),"exact persisted raw after reload");results.push("Prediction reload exact raw text");
   await route("#review-page","main","今日の結果整理");
   const card=await wait(()=>Array.from(doc().querySelectorAll(".boat-review-copy-card")).find(x=>x.textContent.includes("RESULT COPY")&&button(x,"コピー")),"Review result export");
   win().__s3copy="";button(card,"コピー").click();const summary=await wait(()=>win().__s3copy,"Review result copy");yes(summary.includes("【全着順】"),"result rank section");
   button(card,"TXT").click();await wait(()=>win().__s3downloads.some(x=>x===summary||x==="\uFEFF"+summary),"Review TXT bytes");results.push("Review result clipboard/TXT parity");
   await route("#mobile-page","h1","Mobile Race Deck");
   await route("#dashboard-page","h2","Fresh water insights");
   for(const [k,v] of Object.entries(original))yes(localStorage.getItem(k)===v,"legacy source changed "+k);
   yes(localStorage.getItem("unrelated-s3-sentinel")==="untouched","unrelated storage changed");results.push("legacy and unrelated storage unchanged");
   await fetch("/s3-result",{method:"POST",body:JSON.stringify({ok:true,results})});
  }catch(error){await fetch("/s3-result",{method:"POST",body:JSON.stringify({ok:false,results,error:String(error),stack:error.stack})})}
 }
 void run();
}
function browserS4Driver(){
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)),results=[];
 const yes=(v,m)=>{if(!v)throw Error(m)};
 const frame=document.createElement("iframe");frame.style="width:1100px;height:900px";document.body.append(frame);
 const doc=()=>frame.contentDocument,win=()=>frame.contentWindow;
 const wait=async(f,label)=>{const end=Date.now()+25000;while(Date.now()<end){let v;try{v=f()}catch{}if(v)return v;await sleep(100)}throw Error(label)};
 const K={predictions:"kurari-boat-data-labo-prediction-records",practice:"kurari-boat-data-labo-practice-results",johnson:"kurari-boat-data-labo-johnson-predictions",reviewDrafts:"kurari-boat-data-labo-review-summary-drafts"};
 const raw={predictions:JSON.stringify({"fixture-p":{predictionText:"S4原文🐟",rawPredictionText:"S4原文🐟",unknown:{zero:0}}}),practice:JSON.stringify({"fixture-r":{memo:"改行\r\n保持",date:"2026-12-13"}}),johnson:JSON.stringify({"fixture-j":{johnsonText:"原文"}}),reviewDrafts:JSON.stringify({"draft":"下書き🐟"})};
 const button=(label)=>Array.from(doc().querySelectorAll("button")).find(b=>b.textContent.trim()===label);
 const status=()=>doc().querySelector("[data-s4-status]")?.textContent||"";
 const verifyRaw=()=>Object.entries(K).every(([k,v])=>localStorage.getItem(v)===raw[k]);
 async function run(){try{
  for(const [k,v] of Object.entries(K))localStorage.setItem(v,raw[k]);localStorage.setItem("unrelated-s4","sentinel");
  frame.src="/boatrace-datalavo/?boatStorageS4=verify";
  await wait(()=>status().includes("未検査"),"initial page");
  yes(!(await indexedDB.databases()).some(x=>x.name?.includes("kurari-boatrace-storage")),"no automatic DB creation");
  yes(verifyRaw(),"opening must not modify legacy");
  results.push("no automatic migration on opening");
  button("1. 旧データを確認").click();await wait(()=>status().includes("確認完了"),"inspection");
  yes(button("3. コピーと完全一致検証").disabled,"explicit backup confirmation required");
  button("2. 原本バックアップをダウンロード").click();
  const backup=await wait(()=>win().__s3downloads[0],"backup blob");
  yes(JSON.stringify(JSON.parse(backup).raw)===JSON.stringify(raw),"backup exact raw strings");
  const uploadBackup=(content)=>{const input=doc().querySelector('input[type="file"]');const w=win();const dt=new w.DataTransfer();dt.items.add(new w.File([content],"backup.json",{type:"application/json"}));input.files=dt.files;input.dispatchEvent(new w.Event("change",{bubbles:true}));};
  uploadBackup(backup);await wait(()=>status().includes("原本バックアップファイル完全一致"),"S7 backup file verified");
  const tampered=JSON.parse(backup);tampered.raw.predictions="{}";
  uploadBackup(JSON.stringify(tampered));await wait(()=>status().startsWith("HOLD"),"S7 changed backup rejected");
  yes(verifyRaw(),"backup verification must not write storage");
  results.push("S7 exact backup file/hash accepted; tampered backup HOLD");
  await wait(()=>!doc().querySelector('input[type="checkbox"]').disabled,"backup confirmation enabled");
  doc().querySelector('input[type="checkbox"]').click();
  await wait(()=>!button("3. コピーと完全一致検証").disabled,"copy enabled");button("3. コピーと完全一致検証").click();
  await wait(()=>status().includes("VERIFIED_COPY_NOT_ACTIVE"),"stage verification");
  const report=JSON.parse(doc().querySelector("textarea").value);
  yes(report.expectedRecords===4&&report.verifiedRecords===4&&report.active===false&&report.legacyUnchanged,"complete match report");
  yes(!JSON.stringify(report).includes("S4原文"),"no raw prediction text in report");
  yes(verifyRaw()&&localStorage.getItem("unrelated-s4")==="sentinel","source unchanged");
  results.push("backup exact; four records verified; not active");
  await wait(()=>!button("既存コピーを再検証").disabled,"reverify enabled");button("既存コピーを再検証").click();await wait(()=>!button("既存コピーを再検証").disabled&&status().includes("VERIFIED_COPY_NOT_ACTIVE")&&doc().querySelector("textarea"),"repeat verification");
  localStorage.setItem(K.predictions,"{}");
  button("3. コピーと完全一致検証").click();
  await wait(()=>status().startsWith("HOLD"),"changed source HOLD");
  yes(localStorage.getItem(K.predictions)==="{}"&&localStorage.getItem("unrelated-s4")==="sentinel","no rollback overwrite");
  results.push("changed source HOLD without overwrite");
  const liveBefore=Object.fromEntries(Object.entries(K).map(([k,v])=>[k,localStorage.getItem(v)]));
  const recovery=doc().querySelector("[data-s7-recovery]"),w=win();
  const recover=(content)=>{const dt=new w.DataTransfer();dt.items.add(new w.File([content],"recovery.json",{type:"application/json"}));recovery.files=dt.files;recovery.dispatchEvent(new w.Event("change",{bubbles:true}));};
  recover(backup);await wait(()=>status().includes("バックアップ完全復元検証成功"),"S7 independent recovery");
  const recovered=JSON.parse(doc().querySelector("textarea").value);
  yes(recovered.state==="BACKUP_RECOVERY_EXACT_DRY_RUN"&&recovered.expectedRecords===4&&recovered.verifiedRecords===4,"recovered count and digest");
  yes(recovered.sourceDigest===JSON.parse(backup).sourceDigest,"recovered hash");
  yes(Object.entries(K).every(([k,v])=>localStorage.getItem(v)===liveBefore[k]),"dry run must not change live keys");
  recover(JSON.stringify(tampered));await wait(()=>status().startsWith("HOLD"),"S7 tampered recovery rejected");
  yes(Object.entries(K).every(([k,v])=>localStorage.getItem(v)===liveBefore[k]),"invalid backup must not change live keys");
  results.push("S7 independent exact backup recovery after source changed; tampered file HOLD; no live overwrite");
  await fetch("/s3-result",{method:"POST",body:JSON.stringify({ok:true,results})});
 }catch(error){await fetch("/s3-result",{method:"POST",body:JSON.stringify({ok:false,results,error:String(error)})})}}
 void run();
}

function browserL3Driver(){
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)),results=[];
 const yes=(v,m)=>{if(!v)throw Error(m)};
 const frame=document.createElement("iframe");frame.style="width:1280px;height:900px";document.body.append(frame);
 const doc=()=>frame.contentDocument,win=()=>frame.contentWindow;
 const wait=async(f,label)=>{const end=Date.now()+30000;while(Date.now()<end){let v;try{v=f()}catch{}if(v)return v;await sleep(100)}throw Error("timeout "+label)};
 const resources=()=>win().performance.getEntriesByType("resource").map(e=>({name:new URL(e.name).pathname,bytes:e.encodedBodySize||0}));
 const route=async(hash,selector,phrase)=>{win().location.hash=hash;await wait(()=>{const e=doc().querySelector(selector);return e&&(!phrase||e.textContent.includes(phrase))},hash);};
 async function run(){try{
  frame.src="/boatrace-datalavo/#dashboard-page";
  await wait(()=>doc().querySelector("h2")?.textContent.includes("Fresh water insights"),"dashboard");
  await sleep(500);
  const initial=resources();
  yes(!initial.some(r=>/\/(?:RacesPage|PredictionPage|ReviewPage|MobilePage)-[^/]+\.js$/.test(r.name)),"unvisited page loaded at dashboard");
  results.push({page:"dashboard",resources:initial.length,encodedBodyBytes:initial.reduce((n,x)=>n+x.bytes,0),unvisitedChunks:0});
  await route("#races-page","main","今日のレース");
  const image=await wait(()=>doc().querySelector('img[src*="/venue-spotlights/"]'),"venue spotlight");
  image.scrollIntoView();
  await wait(()=>image.complete&&image.naturalWidth>0,"webp decode");
  yes(image.src.endsWith(".webp"),"spotlight still PNG");
  results.push({page:"races",image:"webp",width:image.naturalWidth,height:image.naturalHeight});
  await route("#prediction-page",".boat-prediction-paste-textarea");
  const front=await wait(()=>doc().querySelector('button[data-range-key="1r6r"]'),"copy range");
  front.click();
  const copied=await wait(()=>win().__s3copy,"actual front clipboard");
  yes(copied.includes("COPY RANGE"),"Copy Range header absent");
  win().__s3copy="";
  const back=await wait(()=>doc().querySelector('button[data-range-key="7r12r"]'),"back range");
  back.click();
  const copiedBack=await wait(()=>win().__s3copy,"actual back clipboard");
  yes(copiedBack.includes("COPY RANGE")&&copiedBack!==copied,"front/back copy mismatch");
  results.push({page:"prediction",copyRange:true,frontChars:copied.length,backChars:copiedBack.length});
  await route("#review-page","main","今日の結果整理");
  frame.style.width="390px";
  const priorDoc=doc();
  frame.src="/boatrace-datalavo/?l3-mobile-direct=1#mobile-page";
  await wait(()=>doc()!==priorDoc&&doc().querySelector("h1")?.textContent.includes("Mobile Race Deck"),"direct mobile");
  await sleep(1000);
  const mobileResources=resources();
  yes(!mobileResources.some(r=>/\/(?:RacesPage|PredictionPage|ReviewPage)-[^/]+\.js$/.test(r.name)),"unvisited PC page loaded on mobile");
  results.push({page:"mobile",width:390,loaded:true,resources:mobileResources.length,encodedBodyBytes:mobileResources.reduce((n,x)=>n+x.bytes,0),scope:"direct navigation; browser cache may be warm"});
  frame.style.width="1280px";
  await route("#dashboard-page","h2","Fresh water insights");
  await wait(()=>doc().body.innerText.includes("Data updated:"),"previous fixture loaded");
  const cutoff=Date.parse(win().__boatFixtureDate+"T02:00:00+09:00")+86400000;
  win().__setBoatTestClock(cutoff-1000);
  win().dispatchEvent(new (win().Event)("focus"));
  await sleep(250);
  yes(doc().body.innerText.includes("Data updated:"),"previous feed disappeared before cutoff");
  win().__setBoatTestClock(cutoff);
  win().dispatchEvent(new (win().Event)("focus"));
  await wait(()=>doc().body.innerText.includes("本日のレースデータを取得中です")&&!doc().body.innerText.includes("Data updated:"),"02 JST waiting view");
  await sleep(800);
  yes(!doc().body.innerText.includes("Data updated:"),"stale daily feed returned after cutoff");
  results.push({page:"dashboard",cutover:"01:59:59 retained; 02:00 rejected prior-date server fixture",waiting:true});
  await fetch("/s3-result",{method:"POST",body:JSON.stringify({ok:true,results})});
 }catch(error){await fetch("/s3-result",{method:"POST",body:JSON.stringify({ok:false,results,error:String(error)})})}}
 void run();
}

function browserS5Driver(){
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)),results=[];
 const yes=(v,m)=>{if(!v)throw Error(m)};
 const frame=document.createElement("iframe");frame.style="width:1280px;height:900px";document.body.append(frame);
 const doc=()=>frame.contentDocument,win=()=>frame.contentWindow;
 const wait=async(f,label)=>{const end=Date.now()+30000;while(Date.now()<end){let v;try{v=f()}catch{}if(v)return v;await sleep(100)}throw Error("timeout "+label)};
 const K="kurari-boat-data-labo-";
 const txt=["【展開予想】","S5原文保持🐟","【買い目📝】","厚め2点","01 1-2-3","02 1-3-2","本線3点","03 1-2-4","04 1-3-4","05 1-4-2","中穴3点","06 2-1-3","07 2-1-4","08 3-1-2","大穴2点","09 4-1-2","10 5-1-2","【設計メモ】","品質証跡・原文保持"].join("\n");
 const button=(label)=>Array.from(doc().querySelectorAll("button")).find(b=>b.textContent.trim()===label&&!b.disabled);
 const read=()=>JSON.parse(localStorage.getItem(K+"prediction-records")||"{}");
 const select=async(record)=>{
  const venue=await wait(()=>Array.from(doc().querySelectorAll("button")).find(b=>b.innerText.split("\n").some(t=>t.trim()===record.venueName)),"saved venue");
  venue.click();
  const race=await wait(()=>Array.from(doc().querySelectorAll("button")).find(b=>b.innerText.split("\n").some(t=>t.trim()===record.raceNo+"R")),"saved race");
  race.click();
 };
 async function run(){try{
  localStorage.setItem(K+"prediction-records","{}");
  localStorage.setItem(K+"practice-results","{}");
  localStorage.setItem(K+"johnson-predictions","{}");
  localStorage.setItem(K+"review-summary-drafts",JSON.stringify({"s5-draft":"既存下書き🐟"}));
  localStorage.setItem("unrelated-s5","untouched");
  frame.src="/boatrace-datalavo/#prediction-page";
  const ta=await wait(()=>doc().querySelector(".boat-prediction-paste-textarea"),"prediction editor");
  await wait(()=>doc().querySelector('button[data-range-key="1r6r"]'),"daily race ready");
  ta.focus();ta.select();yes(doc().execCommand("insertText",false,txt),"native insertion");
  await wait(()=>ta.value===txt&&doc().body.innerText.includes(txt.split("\n").length+"行"),"editor state");
  (await wait(()=>button("保存"),"save button")).click();
  const record=await wait(()=>Object.values(read()).find(r=>r.predictionText===txt),"compact saved record");
  yes(!("rawPredictionText" in record),"duplicate raw should be omitted");
  yes(record.parsedBets?.length===10&&!Object.hasOwn(record.betSummary,"bets"),"only duplicate summary array omitted");
  yes(record.betSummary.totalBets===10&&record.totalStakeYen===1000&&!Object.hasOwn(record.betSummary,"totalStakeYen")&&record.tickets.length===10,"S6 top-level amount and tickets retained; exact nested amount omitted");
  const compact=localStorage.getItem(K+"prediction-records");
  const expanded={...record,rawPredictionText:record.predictionText,betSummary:{...record.betSummary,bets:record.parsedBets}};
  yes(compact.length<JSON.stringify({[record.raceKey]:expanded}).length,"compact smaller");
  results.push("normal UI compact save: text, 10 parsed bets, tickets and totals retained");
  const old=doc();win().location.reload();
  await wait(()=>doc()!==old&&doc().querySelector(".boat-prediction-paste-textarea"),"reload editor");
  await select(record);
  await wait(()=>doc().querySelector(".boat-prediction-paste-textarea")?.value===txt,"exact restored editor text");
  yes(localStorage.getItem(K+"prediction-records")===compact,"read-only reload changed stored record");
  results.push("normal UI reload: exact original, unchanged compact storage");
  (await wait(()=>button("当日予想JSONを書き出す"),"export button")).click();
  const payload=await wait(()=>win().__s3downloads.map(s=>{try{return JSON.parse(s.replace(/^\uFEFF/,""))}catch{return null}}).find(p=>Array.isArray(p?.records)&&p.records.some(r=>r.raceKey===record.raceKey)),"exported JSON");
  const exported=payload.records.find(r=>r.raceKey===record.raceKey);
  yes(exported.predictionText===txt&&exported.johnsonText===txt,"export exact text");
  yes(exported.parsedBetsCount===10&&exported.ticketsCount===10&&exported.totalStakeYen===1000,"export bet metadata");
  yes(localStorage.getItem(K+"prediction-records")===compact,"export changed original compact record");
  yes(localStorage.getItem("unrelated-s5")==="untouched"&&localStorage.getItem(K+"review-summary-drafts")===JSON.stringify({"s5-draft":"既存下書き🐟"}),"unrelated storage or draft changed");
  results.push("normal UI JSON export: exact text and 10 bets; unrelated keys unchanged");
  await fetch("/s3-result",{method:"POST",body:JSON.stringify({ok:true,results})});
 }catch(error){await fetch("/s3-result",{method:"POST",body:JSON.stringify({ok:false,results,error:String(error),stack:error.stack})})}}
 void run();
}

function browserS7Driver(){
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)),results=[];
 const yes=(v,m)=>{if(!v)throw Error(m)};
 const frame=document.createElement("iframe");frame.style="width:1280px;height:900px";document.body.append(frame);
 const doc=()=>frame.contentDocument,win=()=>frame.contentWindow;
 const wait=async(f,label)=>{const end=Date.now()+30000;while(Date.now()<end){let v;try{v=f()}catch{}if(v)return v;await sleep(50)}throw Error("timeout "+label)};
 async function run(){try{
  const feed=await fetch("/boatrace-datalavo/data/boatrace/today.generated.json").then(r=>r.json());
  const cutoff=Date.parse(feed.date+"T02:00:00+09:00")+86400000;
  const date=new Date(cutoff+9*3600000).toISOString().slice(0,10);
  const next=new Date(cutoff+9*3600000+86400000).toISOString().slice(0,10);
  const prefix="kurari-boat-data-labo-";
  const keys=["prediction-records","practice-results","johnson-predictions"].map(k=>prefix+k);
  const marker=prefix+"last-pruned-operational-date";
  const fixture=(id,d)=>({raceKey:id,venueName:"三国",raceNo:1,date:d,savedAt:"2026-06-01T00:00:00.000Z",predictionText:"原文🐟",memo:"原本",unknown:{zero:0,arr:[null,"改行\r\n"]}});
  const rows={old:fixture("old",feed.date),today:fixture("today",date),future:fixture("future",next),invalid:fixture("invalid","")};
  for(const key of keys)localStorage.setItem(key,JSON.stringify(rows));
  localStorage.setItem(marker,feed.date);
  localStorage.setItem(prefix+"review-summary-drafts",'{"draft":"保存"}');
  localStorage.setItem("unrelated-s7","untouched");
  frame.src="/boatrace-datalavo/?s7Clock="+(cutoff-6000)+"#dashboard-page";
  await wait(()=>doc().querySelector("h2")?.textContent.includes("Fresh water insights"),"dashboard mounted before cutoff");
  yes(keys.every(k=>localStorage.getItem(k)===JSON.stringify(rows)),"before 02:00 raw unchanged");
  win().__setBoatTestClock(cutoff+50);
  // Do not dispatch focus, reload, visibility or pageshow. Wait for scheduled timer.
  await wait(()=>localStorage.getItem(marker)===date,"scheduled 02:00 rollover");
  const expected={today:rows.today,future:rows.future,invalid:rows.invalid};
  for(const key of keys)yes(localStorage.getItem(key)===JSON.stringify(expected),"prior row removed; remaining fields exact");
  yes(localStorage.getItem(prefix+"review-summary-drafts")==='{"draft":"保存"}'&&localStorage.getItem("unrelated-s7")==="untouched","other keys preserved");
  results.push("02:00 scheduled open-tab expiry without focus: prior dates removed, current/future/invalid raw rows and unrelated keys preserved");
  const w=win();w.dispatchEvent(new w.Event("focus"));
  await sleep(300);
  yes(keys.every(k=>localStorage.getItem(k)===JSON.stringify(expected)),"same-day focus idempotent");
  results.push("same-day repeated focus does not alter surviving records");
  await fetch("/s3-result",{method:"POST",body:JSON.stringify({ok:true,results})});
 }catch(error){await fetch("/s3-result",{method:"POST",body:JSON.stringify({ok:false,results,error:String(error),stack:error.stack})})}}
 void run();
}

function browserL4CDriver(){
 const sleep=ms=>new Promise(r=>setTimeout(r,ms)),results=[];
 const yes=(v,m)=>{if(!v)throw Error(m)};
 const frame=document.createElement("iframe");frame.style="width:1280px;height:900px";document.body.append(frame);
 const doc=()=>frame.contentDocument,win=()=>frame.contentWindow;
 const wait=async(f,label)=>{const end=Date.now()+30000;while(Date.now()<end){let v;try{v=f()}catch{}if(v)return v;await sleep(100)}throw Error("timeout "+label)};
 const route=async(hash,selector,phrase)=>{win().location.hash=hash;await wait(()=>{const e=doc().querySelector(selector);return e&&(!phrase||e.textContent.includes(phrase))},hash)};
 const extraReady=()=>win().performance.getEntriesByType("resource").some(e=>e.name.includes("/venue-extras.generated.json")&&e.responseEnd>0);
 const copy=async(key)=>{win().__s3copy="";(await wait(()=>doc().querySelector('button[data-range-key="'+key+'"]:not(:disabled)'),key)).click();return wait(()=>win().__s3copy,key+" clipboard")};
 async function run(){try{
  let baseline;
  for(const mode of ["legacy","compact"]){
   await fetch("/l4c-mode?mode="+mode);
   const prev=doc();frame.style.width="1280px";frame.src="/boatrace-datalavo/?l4c="+mode+"#dashboard-page";
   await wait(()=>doc()!==prev&&doc().querySelector("h2")?.textContent.includes("Fresh water insights"),mode+" Dashboard");
   await route("#races-page","main","今日のレース");
   await wait(extraReady,mode+" extras fetched");
   await route("#prediction-page",".boat-prediction-paste-textarea");
   await wait(extraReady,mode+" prediction extras");
   await sleep(800);
   const front=await copy("1r6r"),back=await copy("7r12r");
   yes(front.includes("COPY RANGE")&&back.includes("COPY RANGE")&&front!==back,"front/back payload");
   if(mode==="legacy")baseline={front,back};
   else yes(front===baseline.front&&back===baseline.back,"legacy/compact Copy Range text mismatch");
   await route("#review-page","main","今日の結果整理");
   frame.style.width="390px";await route("#mobile-page","h1","Mobile Race Deck");
   results.push({mode,frontChars:front.length,backChars:back.length,pages:["Dashboard","Races","Prediction","Review","Mobile"],copyParity:mode==="compact"});
  }
  await fetch("/s3-result",{method:"POST",body:JSON.stringify({ok:true,results})});
 }catch(error){await fetch("/s3-result",{method:"POST",body:JSON.stringify({ok:false,results,error:String(error),stack:error.stack})})}}
 void run();
}

const l4c=process.argv.includes("--l4c");
let l4cMode="legacy";
const l4cRequests={legacy:0,compact:0};
const l4cSource=resolve("public/data/boatrace/venue-extras.generated.json");
const driver="("+(l4c?browserL4CDriver:process.argv.includes("--s7")?browserS7Driver:process.argv.includes("--s5")?browserS5Driver:process.argv.includes("--l3")?browserL3Driver:process.argv.includes("--s4")?browserS4Driver:browserDriver).toString()+")();";
const profile=mkdtempSync(join(tmpdir(),"boat-storage-s3-"));
const mime={".html":"text/html; charset=utf-8",".js":"text/javascript; charset=utf-8",".css":"text/css",".json":"application/json",".png":"image/png",".svg":"image/svg+xml",".webp":"image/webp",".jpg":"image/jpeg"};
let server,child,timer;
try{
 const result=await new Promise((done,fail)=>{
  server=createServer((req,res)=>{
   const url=new URL(req.url,"http://127.0.0.1"),path=url.pathname;
   if(l4c&&path==="/l4c-mode"){l4cMode=url.searchParams.get("mode")==="compact"?"compact":"legacy";res.end("ok");return}
   if(l4c&&path===prefix+"data/boatrace/venue-extras.generated.json"){
    l4cRequests[l4cMode]++;
    res.setHeader("content-type","application/json");res.setHeader("cache-control","no-store");
    res.end(readFileSync(l4cMode==="legacy"?l4cSource:join(dist,"data/boatrace/venue-extras.generated.json")));return;
   }
   if(path==="/s3-result"&&req.method==="POST"){let body="";req.on("data",x=>body+=x);req.on("end",()=>{res.end("ok");try{done(JSON.parse(body))}catch(e){fail(e)}});return}
   if(path==="/s3-test"){res.setHeader("content-type","text/html; charset=utf-8");res.end("<!doctype html><meta charset=utf-8><script type=module src=/s3-driver.js></script>");return}
   if(path==="/s3-driver.js"){res.setHeader("content-type","text/javascript; charset=utf-8");res.end(driver);return}
   if(!path.startsWith(prefix)){res.statusCode=404;res.end();return}
   const file=resolve(dist,path.slice(prefix.length)||"index.html");
   if(!file.startsWith(dist+"/")||!existsSync(file)||!statSync(file).isFile()){res.statusCode=404;res.end();return}
   res.setHeader("content-type",mime[extname(file)]||"application/octet-stream");
   if(file.endsWith("/index.html"))res.end(readFileSync(file,"utf8").replace("<head>","<head>"+injected));else res.end(readFileSync(file));
  });
  server.listen(0,"127.0.0.1",()=>{
   child=spawn(process.env.CHROME_BIN||"google-chrome",["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--no-first-run","--user-data-dir="+profile,"http://127.0.0.1:"+server.address().port+"/s3-test"],{stdio:["ignore","ignore","ignore"]});
   child.on("error",fail);child.on("exit",c=>fail(Error("Chrome exited "+c)));
  });
  timer=setTimeout(()=>fail(Error("S3 browser timeout")),180000);
 });
 console.log("[boat-s3-page-compatibility]",JSON.stringify(result,null,2));assert.equal(result.ok,true,result.error);
 if(l4c){assert.ok(l4cRequests.legacy>0&&l4cRequests.compact>0,"both wire formats must actually be fetched");console.log("[L4C browser fetches]",JSON.stringify(l4cRequests));}
}finally{clearTimeout(timer);child?.kill();server?.close();try{rmSync(profile,{recursive:true,force:true})}catch{}}
