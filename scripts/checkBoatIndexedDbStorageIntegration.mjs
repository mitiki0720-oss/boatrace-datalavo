import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer as createHttp } from "node:http";
import { spawn } from "node:child_process";
import { createServer as createVite } from "vite";
const client=String.raw`
import {BOAT_MIGRATION_KEYS as K} from "/src/lib/boatIndexedDbMigration.ts";
import {initializeBoatIdbTest,readBoatIdbMap,isBoatIdbActive,getBoatIdbBytes} from "/src/lib/boatIndexedDbEngine.ts";
import {hydrateBoatPredictionRecord,loadBoatPredictionRecords,upsertBoatPredictionRecord,deleteBoatPredictionRecord} from "/src/lib/boatPredictionStorage.ts";
import {compactBoatPracticeResultRecord,loadBoatPracticeResultRecords,saveBoatPracticeResultRecords,upsertBoatPracticeResultRecord} from "/src/lib/boatPracticeResultStorage.ts";
import {buildBoatJohnsonRecordsFromPredictionRecords,buildBoatJohnsonGeneratedPayload,loadBoatJohnsonPredictionRecords,saveBoatJohnsonPredictionRecords} from "/src/lib/boatJohnsonPredictionStorage.ts";
import {buildLiveBoatReviewVenueGroups,buildBoatPredictionSummaryText,buildBoatResultSummaryText} from "/src/lib/boatReviewSummaryBuilder.ts";
import {buildBoatReviewPagePerformance} from "/src/lib/boatReviewPerformanceMetrics.ts";
import {pruneBoatOperationalStorageOnce} from "/src/lib/boatOperationalStoragePrune.ts";
import {inspectBoatVenueLocalStorage,cleanupBoatVenueLocalStorage,pruneBoatLocalRecordsByDate} from "/src/lib/boatLocalStorageMaintenance.ts";
const eq=(a,b,msg)=>{if(JSON.stringify(a)!==JSON.stringify(b))throw Error(msg+" expected "+JSON.stringify(b).slice(0,200)+" got "+JSON.stringify(a).slice(0,200));};
const yes=(a,msg)=>{if(!a)throw Error(msg);};
const tests=[];
try{
 const date="2026-12-13",savedAt=date+"T08:00:00+09:00",raceId="20261213-venue-01-01",key="boat-prediction:"+raceId;
 const text="【展開予想】\r\n原本保護🐟 F.01 .00\r\n【買い目📝】\n厚め2点\n01 1-2-3\n02 1-3-2\n本線3点\n03 1-2-4\n04 1-3-4\n05 1-4-2\n中穴3点\n06 2-1-3\n07 2-1-4\n08 3-1-2\n大穴2点\n09 4-1-2\n10 5-1-2\n【設計メモ】\nDB参照証跡：保持";
 const prediction=hydrateBoatPredictionRecord({raceKey:key,raceId,venueCode:"01",venueName:"桐生",date,raceNo:1,predictionText:text,rawPredictionText:text,savedAt,updatedAt:savedAt});
 const practice=compactBoatPracticeResultRecord({raceKey:key,raceId,venueCode:"01",venueName:"桐生",date,raceNo:1,actualFinishOrderText:"1-2-3",investmentAmount:1000,payoutAmount:500,profitLoss:-500,roi:50,practiceMemo:"メモ🐟",memo:"保持",savedAt,updatedAt:savedAt,resultStatus:"confirmed"});
 const johnson=buildBoatJohnsonRecordsFromPredictionRecords({[key]:prediction},{practiceResultRecords:{[key]:practice},updatedAt:savedAt});
 const maps={predictions:{[key]:prediction},practice:{[key]:practice},johnson,reviewDrafts:{[date+":kiryu"]:"下書き\r\n🐟"}};
 for(const [kind,value] of Object.entries(maps))localStorage.setItem(K[kind],JSON.stringify(value));
 localStorage.setItem("keirin-unrelated-sentinel","unchanged");
 const legacy=Object.fromEntries(Object.entries(K).map(([kind,k])=>[kind,localStorage.getItem(k)]));
 const feed={date,venues:[{venueCode:"01",venueName:"桐生",date,races:[{raceNo:1,raceId,result:{status:"confirmed",finishOrder:["1","2","3"],payout3tan:{betType:"3連単",combination:"1-2-3",payout:"500円"},payouts:[{betType:"3連単",combination:"1-2-3",payout:"500円"}]}}]}]};
 const outputs=()=>{
  const p=loadBoatPredictionRecords(),r=loadBoatPracticeResultRecords(),j=loadBoatJohnsonPredictionRecords();
  const groups=buildLiveBoatReviewVenueGroups({date,feed,predictions:Object.values(p),practiceResults:Object.values(r)});
  return {predictionTxt:buildBoatPredictionSummaryText(groups[0]),resultTxt:buildBoatResultSummaryText(groups[0]),metrics:buildBoatReviewPagePerformance(groups),johnson:buildBoatJohnsonGeneratedPayload(j).records};
 };
 const before=outputs();
 await initializeBoatIdbTest();yes(isBoatIdbActive(),"test activation");
 for(const kind of Object.keys(K))eq(readBoatIdbMap(kind),JSON.parse(legacy[kind]),"raw complete equality "+kind);
 eq(outputs(),before,"Review TXT/metrics/Johnson output parity");
 yes(getBoatIdbBytes()>0,"capacity known");
 tests.push("four-kind exact migration and actual Review TXT / metrics / Johnson output parity");
 const oldRaw=readBoatIdbMap("predictions")[key];
 const p2={...prediction,raceKey:"new:2",raceId:"new:2",raceNo:2,predictionText:text+"追加",rawPredictionText:text+"追加"};
 const saved=await upsertBoatPredictionRecord(p2);yes(saved.ok,"prediction saved");
 eq(readBoatIdbMap("predictions")[key],oldRaw,"other prediction unchanged");
 eq(readBoatIdbMap("predictions")["new:2"].rawPredictionText,p2.rawPredictionText,"raw exact");
 yes(await deleteBoatPredictionRecord("new:2").then(r=>r.ok),"explicit delete");
 eq(Object.keys(readBoatIdbMap("predictions")).length,1,"only selected prediction deleted");
 const all={};
 for(let i=0;i<288;i++){
   const k="practice:"+i;
   all[k]={...practice,raceKey:k,raceId:k,raceNo:i%12+1,venueCode:String(Math.floor(i/12)+1).padStart(2,"0"),practiceMemo:"記録"+i,unknownField:{value:0}};
 }
 yes((await saveBoatPracticeResultRecords(all)).ok,"all 288 saved");
 eq(Object.keys(loadBoatPracticeResultRecords()).length,288,"no 200 limit");
 yes((await upsertBoatPracticeResultRecord({...all["practice:287"],practiceMemo:"更新"})).ok,"single row save");
 eq(loadBoatPracticeResultRecords()["practice:287"].practiceMemo,"更新","read back");
 eq(loadBoatPracticeResultRecords()["practice:0"],all["practice:0"],"unrelated row retained");
 yes((await saveBoatJohnsonPredictionRecords(johnson)).ok,"Johnson save");
 tests.push("actual storage wrappers: prediction upsert/delete, 288 practice records, one-row update, Johnson save");
 const beforePrune=readBoatIdbMap("practice");
 const prune=await pruneBoatOperationalStorageOnce({activeDate:"2026-12-14",previousDate:date,reason:"test"});
 eq(prune.reason,"migration-hold","rollover blocked");
 eq((await pruneBoatLocalRecordsByDate({activeDate:"2026-12-14"})).practice.ok,false,"manual date prune blocked");
 const target={date,venueCode:"01",venueName:"桐生"};
 yes(inspectBoatVenueLocalStorage(target).counts.predictions===1,"Review storage inspection");
 eq((await cleanupBoatVenueLocalStorage(target,"all")).removedCount,0,"bulk cleanup blocked");
 eq(readBoatIdbMap("practice"),beforePrune,"retention at midnight");
 for(const [kind,k] of Object.entries(K))eq(localStorage.getItem(k),legacy[kind],"legacy unchanged "+kind);
 eq(localStorage.getItem("keirin-unrelated-sentinel"),"unchanged","unrelated storage untouched");
 tests.push("automatic rollover / manual cleanup HOLD and old source byte equality");
 await fetch("/s2-result",{method:"POST",body:JSON.stringify({ok:true,tests,practiceCount:Object.keys(loadBoatPracticeResultRecords()).length})});
}catch(error){await fetch("/s2-result",{method:"POST",body:JSON.stringify({ok:false,tests,error:String(error),stack:error.stack})});}
`;
const profile=mkdtempSync(join(tmpdir(),"boat-storage-integration-"));
const vite=await createVite({configFile:false,base:"/",server:{middlewareMode:true},optimizeDeps:{noDiscovery:true,include:[]}});
let child,server,timer;
try{
 const result=await new Promise((resolve,reject)=>{
   server=createHttp((req,res)=>{
     if(req.url==="/s2-result"&&req.method==="POST"){let body="";req.on("data",s=>body+=s);req.on("end",()=>{res.end("ok");try{resolve(JSON.parse(body));}catch(e){reject(e);}});return;}
     if(req.url?.startsWith("/s2-test?")){res.setHeader("content-type","text/html; charset=utf-8");res.end("<!doctype html><meta charset=utf-8><script type=module src=/s2-client.js></script>");return;}
     if(req.url==="/s2-client.js"){res.setHeader("content-type","text/javascript; charset=utf-8");res.end(client);return;}
     vite.middlewares(req,res);
   });
   server.listen(0,"127.0.0.1",()=>{
     child=spawn(process.env.CHROME_BIN??"google-chrome",["--headless","--no-sandbox","--disable-dev-shm-usage","--disable-background-networking","--no-first-run","--user-data-dir="+profile,"http://127.0.0.1:"+server.address().port+"/s2-test?boatStorageS2=1"],{stdio:["ignore","ignore","ignore"]});
     child.on("error",reject);child.on("exit",code=>reject(Error("Chrome exited: "+code)));
   });
   timer=setTimeout(()=>reject(Error("Browser integration test timed out")),75000);
 });
 console.log("[boat-s2-integration]",JSON.stringify(result,null,2));assert.equal(result.ok,true,result.error);
}finally{clearTimeout(timer);child?.kill();server?.close();await vite.close();try{rmSync(profile,{recursive:true,force:true});}catch{}}
