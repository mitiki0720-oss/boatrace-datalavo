import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";

const load=(path,deps={})=>{
 const module={exports:{}};
 new Function("exports","module","require",ts.transpileModule(fs.readFileSync(path,"utf8"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}
 }).outputText)(module.exports,module,id=>{
  if(id in deps)return deps[id];throw Error("Unexpected dependency "+id);
 });
 return module.exports;
};
const parser=load("src/lib/boatBetParser.ts");
const ticketParser=load("src/lib/boatPredictionParser.ts",{"./boatBetParser":parser});
const storage=load("src/lib/boatPredictionStorage.ts",{
 "./boatBetParser":parser,"./boatPredictionParser":ticketParser,
 "./boatPredictionMonthlyReviewContext":load("src/lib/boatPredictionMonthlyReviewContext.ts"),
});
const {compactBoatPredictionRecordForStorage:compact,restoreBoatPredictionRecordFromStorage:restore,
 serializeBoatPredictionRecordsForStorage:serialize,hydrateBoatPredictionRecord:hydrate,
 loadBoatPredictionRecords:read,saveBoatPredictionRecords:save,BOAT_PREDICTION_STORAGE_KEY:KEY}=storage;
const json=v=>JSON.parse(JSON.stringify(v));
const bytes=s=>Buffer.byteLength(s,"utf8");
const text=[
 "【出走表】","日本語・🐟・原文の改行を保持",
 "【買い目】","3連単","01  1-3-2","02  1-3-6","03  1-3-4","04  1-2-3","05  1-2-6",
 "06  1-6-3","07  3-1-2","08  3-1-6","09  3-2-1","10  3-6-1","【設計メモ】","品質証跡",
].join("\r\n");
function record(i,extra={}){
 const raw=text+"\r\n"+"分析根拠".repeat(400)+"\r\n"+i;
 const summary=parser.parseBoatBets(raw);
 assert.equal(summary.totalBets,10);
 const tickets=ticketParser.parseBoatPredictionTickets(raw);
 const savedAt="2026-12-14T03:00:00.000Z";
 return hydrate({
  raceKey:"fixture-"+i,venueName:"三国",date:"2026-12-14",raceNo:i%12+1,
  predictionText:raw,rawPredictionText:raw,parsedBets:summary.bets,betSummary:summary,
  tickets,parseStatus:summary.parseStatus,parsedAt:summary.parsedAt,parserVersion:summary.parserVersion,
  savedAt,updatedAt:savedAt,...extra
 });
}
function fixtureStorage(entries={}){
 const map=new Map(Object.entries(entries));let writes=0;let fail=false;
 globalThis.window={localStorage:{
  getItem:k=>map.get(k)??null,
  setItem(k,v){writes++;if(fail)throw new DOMException("full","QuotaExceededError");map.set(k,String(v));}
 }};
 return {map,get writes(){return writes},set fail(v){fail=v}};
}
test("exact duplicate codec restores complete values without mutating the source",()=>{
 const original=json(record(1));
 const before=JSON.stringify(original);
 const packed=compact(original);
 assert.ok(!("rawPredictionText" in packed));
 assert.ok(!("bets" in packed.betSummary));
 assert.deepEqual(json(restore(packed)),original);
 assert.equal(JSON.stringify(original),before);
 assert.equal(packed.parsedBets.length,10);
 assert.equal(packed.betSummary.totalBets,10);
 assert.ok(bytes(JSON.stringify(packed))<bytes(before));
});
test("codec preserves differing original text and different arrays, all metadata and zero values",()=>{
 const original=json(record(2));
 original.rawPredictionText=original.predictionText+"\r\n独立した原本";
 original.betSummary.bets=original.betSummary.bets.map((v,i)=>i===0?{...v,amountYen:300}:v);
 original.extraFixture={zero:0,empty:"",nullValue:null};
 const packed=compact(original);
 assert.equal(packed.rawPredictionText,original.rawPredictionText);
 assert.deepEqual(packed.betSummary.bets,original.betSummary.bets);
 assert.deepEqual(json(restore(packed)),original);
});
test("legacy reads are read-only; normal save compresses 167 fixtures and reload matches baseline",()=>{
 const records=Object.fromEntries(Array.from({length:167},(_,i)=>{const r=record(i);return [r.raceKey,r]}));
 const legacy=JSON.stringify(records);
 const f=fixtureStorage({[KEY]:legacy,"kurari-boat-data-labo-practice-results":"practice-sentinel",
 "kurari-boat-data-labo-johnson-predictions":"johnson-sentinel","unrelated-keirin":"untouched"});
 const baseline=read();
 assert.equal(f.writes,0);
 assert.equal(f.map.get(KEY),legacy);
 const saved=save(baseline);
 assert.equal(saved.ok,true);
 const packed=f.map.get(KEY);
 const parsed=JSON.parse(packed);
 assert.equal(Object.keys(parsed).length,167);
 for(const r of Object.values(parsed)){
  assert.ok(!("rawPredictionText" in r));
  assert.ok(!("bets" in r.betSummary));
 }
 const reloaded=read();
 assert.deepEqual(json(reloaded),json(saved.records));
 assert.deepEqual(json(reloaded),json(baseline));
 assert.equal(f.writes,1);
 assert.equal(f.map.get("unrelated-keirin"),"untouched");
 assert.equal(f.map.get("kurari-boat-data-labo-practice-results"),"practice-sentinel");
 assert.equal(f.map.get("kurari-boat-data-labo-johnson-predictions"),"johnson-sentinel");
 assert.ok(bytes(packed)<bytes(legacy)*0.7);
 console.log("[S5 FIXTURE]",JSON.stringify({records:167,legacyBytes:bytes(legacy),compactBytes:bytes(packed),exactHydratedParity:true,scope:"synthetic, not user data"}));
});
test("quota failure does not overwrite existing storage",()=>{
 const r=record(9);const old=JSON.stringify({[r.raceKey]:r});
 const f=fixtureStorage({[KEY]:old});f.fail=true;
 const originalError=console.error;console.error=()=>{};
 try{const result=save({[r.raceKey]:r});assert.equal(result.ok,false);assert.equal(f.map.get(KEY),old);}
 finally{console.error=originalError;}
});

test("S6 metadata duplicates omit only equal nested values, keep tickets and restore every field",()=>{
 const original=json(record(20));
 const pairs=[["betSectionText","betSectionText"],["parseWarnings","warnings"],["parseStatus","parseStatus"],["parsedAt","parsedAt"],["parserVersion","parserVersion"],["invalidBetRows","invalidRows"],["duplicateBetRows","duplicateRows"],["totalStakeYen","totalStakeYen"]];
 const packed=compact(original);
 for(const [a,b] of pairs){
  assert.deepEqual(original[a],original.betSummary[b]);
  assert.ok(Object.hasOwn(packed,a));
  assert.ok(!Object.hasOwn(packed.betSummary,b));
 }
 assert.deepEqual(packed.tickets,original.tickets);
 assert.deepEqual(json(restore(packed)),original);
 const distinct=json(original);
 distinct.betSummary.betSectionText="別の抽出原本\r\n🐟";
 distinct.betSummary.warnings=["独立警告"];
 distinct.betSummary.totalStakeYen=0;
 distinct.betSummary.parsedAt="別時点";
 distinct.betSummary.invalidRows=["別の品質証跡"];
 distinct.betSummary.extraFixture={empty:"",zero:0};
 const next=compact(distinct);
 assert.equal(next.betSummary.totalStakeYen,0);
 assert.deepEqual(json(restore(next)),distinct);
 console.log("[S6 FIXTURE]",JSON.stringify({s5Bytes:bytes(JSON.stringify({...packed,betSummary:{...packed.betSummary,...Object.fromEntries(pairs.map(([a,b])=>[b,original[a]]))}})),s6Bytes:bytes(JSON.stringify(packed)),exactRoundTrip:true,ticketsRetained:true}));
});
test("saving a different race preserves raw distinct values, warnings and unknown fields",()=>{
 const existing=json(record(30));
 existing.betSummary.bets=existing.betSummary.bets.map((v,i)=>i===0?{...v,amountYen:300}:v);
 existing.betSummary.warnings=["独立警告"];
 existing.betSummary.betSectionText="独立原本";
 existing.betSummary.extraFixture={empty:"",zero:0};
 existing.tickets[0].note="手動の注記";
 const f=fixtureStorage({[KEY]:JSON.stringify({[existing.raceKey]:existing})});
 const next=record(31);
 assert.equal(storage.upsertBoatPredictionRecordWithResult(next).ok,true);
 const raw=JSON.parse(f.map.get(KEY));
 assert.deepEqual(json(restore(raw[existing.raceKey])),existing);
 assert.equal(raw[next.raceKey].predictionText,next.predictionText);
 assert.equal(Object.keys(raw).length,2);
});
