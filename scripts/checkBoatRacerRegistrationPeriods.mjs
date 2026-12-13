import assert from "node:assert/strict";
import {mkdtemp,rm,readFile} from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import {parseOfficialRegistrationPeriod,enrichBoatRacerRegistrationPeriods,CACHE_FILENAME} from "./boatRacerRegistrationPeriod.mjs";
const html=(no,term)=>"<dl><dt>登録番号</dt><dd>"+no+"</dd><dt>登録期</dt><dd>"+term+"</dd></dl>";
assert.deepEqual(parseOfficialRegistrationPeriod(html("4142","89期"),"4142"),{registrationNo:"4142",registrationPeriod:"89期"});
assert.equal(parseOfficialRegistrationPeriod(html("4143","89期"),"4142"),null);
assert.equal(parseOfficialRegistrationPeriod(html("4142","未取得"),"4142"),null);
assert.equal(parseOfficialRegistrationPeriod(html("4142","89期")+"<dl><dt>登録期</dt><dd>90期</dd></dl>","4142"),null);
const dir=await mkdtemp(path.join(os.tmpdir(),"boat-period-"));
try {
 const make=(date,nos)=>({date,venues:[{races:[{racers:nos.map(registrationNo=>({registrationNo,name:"fixture"}))}]}]});
 let requested=[];
 const day1=make("2026-12-13",["4142","4142","9999"]);
 await enrichBoatRacerRegistrationPeriods(day1,{outputDirectory:dir,fetchHtml:async url=>{const no=new URL(url).searchParams.get("toban");requested.push(no);return no==="4142"?html(no,"89期"):null;}});
 assert.equal(requested.filter(x=>x==="4142").length,1);
 assert.equal(day1.venues[0].races[0].racers[1].registrationPeriod,"89期");
 assert.equal(day1.venues[0].races[0].racers[2].registrationPeriod,undefined);
 const cached=JSON.parse(await readFile(path.join(dir,CACHE_FILENAME),"utf8"));
 assert.deepEqual(Object.keys(cached.entries),["4142"]);
 const day2=make("2026-12-14",["4142","9999"]);
 requested=[];
 await enrichBoatRacerRegistrationPeriods(day2,{outputDirectory:dir,fetchHtml:async url=>{const no=new URL(url).searchParams.get("toban");requested.push(no);return html(no,"140期");}});
 assert.deepEqual(requested,["9999"]);
 assert.equal(day2.venues[0].races[0].racers[0].registrationPeriod,"89期");
 assert.equal(day2.venues[0].races[0].racers[1].registrationPeriod,"140期");
 console.log("PASS: official registration identity, conflict rejection, dedup, cross-date cache, retry");
} finally {await rm(dir,{recursive:true,force:true});}
