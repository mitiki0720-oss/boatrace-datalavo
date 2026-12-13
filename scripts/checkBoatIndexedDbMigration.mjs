import assert from "node:assert/strict";
import { readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:http";
import { spawn } from "node:child_process";
import ts from "typescript";

const js=ts.transpileModule(readFileSync("src/lib/boatIndexedDbMigration.ts","utf8"),{
  compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
}).outputText;
const engineJs=ts.transpileModule(readFileSync("src/lib/boatIndexedDbEngine.ts","utf8"),{
  compilerOptions:{module:ts.ModuleKind.ESNext,target:ts.ScriptTarget.ES2022}
}).outputText.replace('from "./boatIndexedDbMigration"','from "/migration.js"');
const html="<!doctype html><meta charset=utf-8><script type=module src=/test.js></script>";
const client=String.raw`
import {BOAT_MIGRATION_KEYS as K,inspectBoatStorageMigration,stageBoatStorageMigration,verifyBoatStagedMigration} from "/migration.js";
import {openBoatRecordEngine} from "/engine.js";
const eq=(a,b,msg)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(msg+" expected "+JSON.stringify(b)+" got "+JSON.stringify(a));};
const yes=(x,msg)=>{if(!x)throw Error(msg);};
const reject=async(f,msg)=>{let failed=false;try{await f();}catch{failed=true;}yes(failed,msg);};
const testResults=[];
async function test(name,fn){await fn();testResults.push(name);}
const dbname=n=>"boat-migration-browser-test-"+n;
function memoryStorage(entries){const m=new Map(entries);return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v)};}
function fixture(predictions,practice,johnson=0){
  const groups={predictions:{},practice:{},johnson:{},reviewDrafts:{"2026-12-13:戸田":"下書き\r\n🐟"}};
  const text="【予想原本】\r\n展示ST F.01 L.02 .00　ふな子🐟\n"+("原文　変更禁止。\r\n".repeat(600));
  const row=(i)=>({raceKey:"boat:"+i,date:"2026-12-13",raceNo:i%12+1,venueCode:String(Math.floor(i/12)+1).padStart(2,"0"),predictionText:text+i,rawPredictionText:text+i,parsedBets:[{numbers:[1,2,3],amountYen:0}],betSummary:{bets:[{numbers:[1,2,3],amountYen:0}]},unknownField:{n:null,zero:0,text:"\\uD800\r\n"}});
  for(let i=0;i<predictions;i++)groups.predictions["boat:"+i]=row(i);
  for(let i=0;i<practice;i++)groups.practice["boat:"+i]={raceKey:"boat:"+i,date:"2026-12-13",raceNo:i%12+1,profitLoss:0,memo:"結果保護🐟",unknown:[0,false,null]};
  for(let i=0;i<johnson;i++)groups.johnson["boat:"+i]={...row(i),johnsonText:row(i).predictionText};
  return Object.entries(groups).map(([kind,value])=>[K[kind],JSON.stringify(value)]);
}
try{
 await test("actual browser localStorage, isolated keys, exact UTF-16 text and absent keys",async()=>{
   const record={raceKey:"boat:1",date:"2026-12-13",predictionText:"日本語\r\n🐟\uD800",rawPredictionText:"異なる原文\n",zero:0,unknown:null};
   localStorage.setItem(K.predictions,JSON.stringify({"boat:1":record}));
   localStorage.setItem("keirin-unrelated-sentinel","keep");
   const raw=localStorage.getItem(K.predictions);
   const a=inspectBoatStorageMigration(localStorage);
   eq(a.groups[0].differentOriginal,1,"different text must not deduplicate");
   eq(a.groups[1].present,false,"absence preserved");
   const stage=await stageBoatStorageMigration(localStorage,indexedDB,dbname(1));
   eq(stage.verifiedRecords,1,"count");eq(stage.state,"VERIFIED_COPY_NOT_ACTIVE","state");
   eq(localStorage.getItem(K.predictions),raw,"source exact");
   eq(localStorage.getItem("keirin-unrelated-sentinel"),"keep","other key unchanged");
   eq(await verifyBoatStagedMigration(localStorage,indexedDB,dbname(1)),stage,"separate transaction reverify");
   eq(await stageBoatStorageMigration(localStorage,indexedDB,dbname(1)),stage,"idempotent stage");
   localStorage.setItem(K.predictions,JSON.stringify({"boat:1":{...record,zero:1}}));
   await reject(()=>verifyBoatStagedMigration(localStorage,indexedDB,dbname(1)),"changed source must HOLD");
   await reject(()=>stageBoatStorageMigration(localStorage,indexedDB,dbname(1)),"must not overwrite prior stage");
 });
 await test("204 prediction / 200 practice stress fixture, duplicate audit, all fields preserved",async()=>{
   const entries=fixture(204,200),s=memoryStorage(entries);
   const a=inspectBoatStorageMigration(s);
   eq(a.groups.map(g=>g.count),[204,200,0,1],"counts");
   eq(a.groups[0].equalOriginal,204,"duplicate text");
   eq(a.groups[0].equalParsedBets,204,"duplicate structured data");
   yes(a.exactDuplicateCandidateBytes>1000000,"dup estimate");
   eq((await stageBoatStorageMigration(s,indexedDB,dbname(2))).verifiedRecords,405,"all entries");
   eq(entries.map(([k])=>s.getItem(k)),entries.map(([,v])=>v),"source byte equality");
   testResults.push({fixture:"204/200",utf16Bytes:a.utf16Bytes,duplicateCandidateBytes:a.exactDuplicateCandidateBytes});
 });
 await test("288 races across all 24 venues, all 3 record kinds, no 200 cap",async()=>{
   const s=memoryStorage(fixture(288,288,288));
   const a=await stageBoatStorageMigration(s,indexedDB,dbname(3));
   eq(a.groups.map(g=>g.count),[288,288,288,1],"no truncation");
   eq(a.verifiedRecords,865,"record count");
 });
 await test("malformed input and changing source stop without deletion",async()=>{
   const s=memoryStorage([[K.predictions,"{invalid"]]);
   await reject(()=>stageBoatStorageMigration(s,indexedDB,dbname(4)),"invalid JSON");
   eq(s.getItem(K.predictions),"{invalid","source preserved");
   const real=memoryStorage(fixture(1,1));let reads=0;
   const changing={getItem:k=>{if(k===K.predictions&&++reads>1)return "{}";return real.getItem(k);}};
   await reject(()=>stageBoatStorageMigration(changing,indexedDB,dbname(5)),"concurrent edit must HOLD");
 });
 await test("tampered staged value detected even with identical counts",async()=>{
   const s=memoryStorage(fixture(1,1));
   await stageBoatStorageMigration(s,indexedDB,dbname(6));
   const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(dbname(6));r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
   await new Promise((resolve,reject)=>{const tx=db.transaction("records","readwrite");tx.objectStore("records").put({kind:"predictions",key:"boat:0",date:"2026-12-13",value:{tampered:true}});tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);});
   db.close();
   await reject(()=>verifyBoatStagedMigration(s,indexedDB,dbname(6)),"same-count corruption");
 });

 await test("S2 active store: 288/288/288 plus draft, single-row update and reopen persistence",async()=>{
   const entries=fixture(288,288,288),source=memoryStorage(entries);
   const engine=await openBoatRecordEngine(source,indexedDB,dbname(7));
   for(const kind of ["predictions","practice","johnson","reviewDrafts"]){
     const expected=JSON.parse(source.getItem(K[kind])),actual=engine.read(kind);
     eq(Object.keys(actual).length,Object.keys(expected).length,"count "+kind);
     for(const key of Object.keys(expected))eq(actual[key],expected[key],"exact "+kind);
   }
   const original=engine.read("predictions"),next=engine.read("practice");
   next["boat:0"]={...next["boat:0"],memo:"更新",unknown:[0,false,null]};
   const result=await engine.write({practice:next});
   eq([result.ok,result.written,result.deleted,result.revision],[true,1,0,1],"only one row committed");
   eq(await engine.write({practice:next}),{ok:true,written:0,deleted:0,revision:1},"no-op");
   eq(engine.read("predictions"),original,"original untouched");
   engine.close();
   const again=await openBoatRecordEngine(source,indexedDB,dbname(7));
   eq(again.read("practice")["boat:0"],next["boat:0"],"durable reload");
   eq(Object.keys(again.read("practice")).length,288,"all practice retained");
   eq(entries.map(([k])=>source.getItem(k)),entries.map(([,v])=>v),"legacy untouched");
   again.close();
 });
 await test("S2 same DB concurrent sessions reject stale writer and preserve newer data",async()=>{
   const source=memoryStorage(fixture(2,2));
   const a=await openBoatRecordEngine(source,indexedDB,dbname(8));
   const b=await openBoatRecordEngine(source,indexedDB,dbname(8));
   const first=a.read("practice"),second=b.read("practice");
   first["boat:0"].memo="newer";second["boat:0"].memo="stale";
   const [ra,rb]=await Promise.all([a.write({practice:first}),b.write({practice:second})]);
   eq(Number(ra.ok)+Number(rb.ok),1,"exactly one writer commits");
   const winner=ra.ok?"newer":"stale";
   const reopened=await openBoatRecordEngine(source,indexedDB,dbname(8));
   eq(reopened.read("practice")["boat:0"].memo,winner,"no stale overwrite");
   a.close();b.close();reopened.close();
 });
 await test("S2 transaction abort never reports success or changes memory; source edit HOLD",async()=>{
   const source=memoryStorage(fixture(2,2)),e=await openBoatRecordEngine(source,indexedDB,dbname(9));
   const before=e.read("practice"),changed=e.read("practice");changed["boat:0"].memo="must not commit";
   const original=IDBObjectStore.prototype.put;
   IDBObjectStore.prototype.put=function(...args){if(this.name==="records")throw new DOMException("test quota","QuotaExceededError");return original.apply(this,args);};
   try{eq((await e.write({practice:changed})).ok,false,"abort fails");}finally{IDBObjectStore.prototype.put=original;}
   eq(e.read("practice"),before,"cache after abort");
   const again=await openBoatRecordEngine(source,indexedDB,dbname(9));eq(again.read("practice"),before,"disk after abort");again.close();
   source.setItem(K.predictions,"{}");
   eq((await e.write({practice:changed})).ok,false,"old app source changed HOLD");
   e.close();await reject(()=>openBoatRecordEngine(source,indexedDB,dbname(9)),"reopen source mismatch");
 });
 await test("S2 explicitly scoped race deletion and no unrelated record changes",async()=>{
   const source=memoryStorage(fixture(3,3,3)),e=await openBoatRecordEngine(source,indexedDB,dbname(10));
   const old=e.read("predictions"),practice=e.read("practice"),johnson=e.read("johnson");
   const next=e.read("predictions");delete next["boat:1"];
   const r=await e.write({predictions:next});eq([r.ok,r.deleted,r.written],[true,1,0],"one race deleted from test store");
   eq(e.read("predictions")["boat:0"],old["boat:0"],"other original");
   eq(e.read("practice"),practice,"practice");eq(e.read("johnson"),johnson,"johnson");
   eq(JSON.parse(source.getItem(K.predictions))["boat:1"],old["boat:1"],"legacy original still present");e.close();
 });

 await fetch("/result",{method:"POST",body:JSON.stringify({ok:true,tests:testResults})});
}catch(error){await fetch("/result",{method:"POST",body:JSON.stringify({ok:false,error:String(error),stack:error.stack,tests:testResults})});}
`;
const profile=mkdtempSync(join(tmpdir(),"boat-storage-chrome-"));
let child,server,timer;
try {
 const result=await new Promise((resolve,reject)=>{
  server=createServer((req,res)=>{
   if(req.url==="/result"&&req.method==="POST"){
    let body="";req.on("data",s=>body+=s);req.on("end",()=>{res.end("ok");try{resolve(JSON.parse(body));}catch(e){reject(e);}});return;
   }
   res.setHeader("content-type",req.url.endsWith(".js")?"text/javascript; charset=utf-8":"text/html; charset=utf-8");
   res.end(req.url==="/migration.js"?js:req.url==="/engine.js"?engineJs:req.url==="/test.js"?client:html);
  });
  server.listen(0,"127.0.0.1",()=>{
   child=spawn(process.env.CHROME_BIN??"google-chrome",["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--no-first-run","--user-data-dir="+profile,"http://127.0.0.1:"+server.address().port],{stdio:["ignore","ignore","ignore"]});
   child.on("error",reject);child.on("exit",code=>reject(Error("Chrome exited: "+code)));
  });
  timer=setTimeout(()=>reject(Error("Browser migration tests timed out")),60000);
 });
 console.log(JSON.stringify(result,null,2));assert.equal(result.ok,true,result.error);
} finally {clearTimeout(timer);child?.kill();server?.close();try{rmSync(profile,{recursive:true,force:true});}catch{}}
