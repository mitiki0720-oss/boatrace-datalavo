// Read-only audit of the exact already-configured venue tabs. No generated JSON writes.
import fs from "node:fs";
import {load} from "cheerio";
import {parseCommonRacerHistory} from "./boatCommonRacerHistory.mjs";
import {parseHamanakoFramePast10,parseHamanakoNationalRecent3,parseHamanakoLocalRecent3,parseTokuyamaFramePast10} from "./updateBoatVenueExtras.mjs";
import {parseWakamatsuFramePast10,parseWakamatsuNationalRecent3,parseWakamatsuLocalRecent3,parseWakamatsuCourseStats,parseFukuokaFramePast10} from "./updateBoatVenueExtras.mjs";
const feed=JSON.parse(fs.readFileSync("public/data/boatrace/today-race-details.generated.json","utf8"));
const date=feed.date.replaceAll("-","");
const configs=[
 ["06",1,"national","https://www.boatrace-hamanako.jp/modules/yosou/group-syussou.php?day="+date+"&race=1&kind=2&if=1",parseHamanakoNationalRecent3],
 ["06",1,"local","https://www.boatrace-hamanako.jp/modules/yosou/group-syussou.php?day="+date+"&race=1&kind=3&if=1",parseHamanakoLocalRecent3],
 ["06",1,"frame","https://www.boatrace-hamanako.jp/modules/yosou/group-syussou.php?day="+date+"&race=1&kind=4&if=1",parseHamanakoFramePast10],
 ["18",1,"frame","https://www.boatrace-tokuyama.jp/modules/yosou/waku10.php?day="+date+"&race=1&if=1",parseTokuyamaFramePast10],
 ["20",1,"course","https://www.wmb.jp/modules/yosou/group-syussou.php?day="+date+"&race=1&if=1&kind=2",parseWakamatsuCourseStats],
 ["20",1,"national","https://www.wmb.jp/modules/yosou/group-syussou.php?day="+date+"&race=1&if=1&kind=3",parseWakamatsuNationalRecent3],
 ["20",1,"local","https://www.wmb.jp/modules/yosou/group-syussou.php?day="+date+"&race=1&if=1&kind=4",parseWakamatsuLocalRecent3],
 ["20",1,"frame","https://www.wmb.jp/modules/yosou/group-syussou.php?day="+date+"&race=1&if=1&kind=5",parseWakamatsuFramePast10],
 ["22",7,"frame","https://www.boatrace-fukuoka.com/modules/yosou/waku10.php?day="+date+"&race=7&if=1&nowmode=1",parseFukuokaFramePast10],
];
let pass=0,hold=0;
for(const [code,n,kind,url,parse] of configs){
 const race=feed.venues.find(v=>String(v.venueCode).padStart(2,"0")===code)?.races.find(r=>Number(r.raceNo)===n);
 if(!race){hold++;console.log("[Q1-D HOLD]",code,n,"not in feed");continue;}
 try{
  const response=await fetch(url,{headers:{"user-agent":"Mozilla/5.0","accept-language":"ja,en;q=0.8"},signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error("HTTP "+response.status);
  const actual=new URL(response.url),expected=new URL(url);
  if(actual.origin!==expected.origin||actual.pathname!==expected.pathname||[...expected.searchParams].some(([k,v])=>actual.searchParams.get(k)!==v))throw Error("response identity mismatch");
  const html=await response.text(),rows=parse(html),$=load(html);
  const matched=rows.filter(row=>String(row.registrationNo??row.registerNo??"")===String(race.racers.find(r=>Number(r.frameNo)===Number(row.frameNo))?.registrationNo??"")).length;
  const counts={rows:rows.length,matched,courseRows:rows.reduce((a,r)=>a+(r.courseRows?.length??0),0),historyRows:rows.reduce((a,r)=>a+(r.histories??[]).filter(x=>x.dateRange&&x.results).length,0),finish:rows.reduce((a,r)=>a+(r.finishHistory??[]).filter(Boolean).length,0),course:rows.reduce((a,r)=>a+(r.courseHistory??[]).filter(Boolean).length,0)};
  const images=kind==="frame"?$(".category-waku10 table img").toArray().slice(0,25).map(x=>({alt:$(x).attr("alt"),title:$(x).attr("title"),src:$(x).attr("src")})):[];
  console.log("[Q1-D LIVE]",JSON.stringify({code,n,kind,url,fetchedAt:new Date().toISOString(),counts,images}));
  if(kind==="frame"){
   const table=$(".category-waku10 table").first();
   const trs=code==="20"?table.find("tbody").toArray().map(e=>$(e).find("tr").first().get(0)):table.find("tr").toArray().slice(2).filter((_,i)=>i%2===0);
   const sample=trs.flatMap(tr=>$(tr).children("td,th").toArray().slice(3,13)).map(c=>({text:$(c).text().trim(),attrs:c.attribs??{},children:$(c).children().toArray().map(e=>({tag:e.tagName,attrs:e.attribs??{},text:$(e).text().trim()}))}));
   const blanks=sample.filter(c=>!c.text);
   console.log("[Q1-D FRAME DOM]",JSON.stringify({code,n,cells:sample.length,blank:blanks.length,blankShapes:[...new Set(blanks.map(c=>JSON.stringify(c)))].slice(0,8),explicitShapes:[...new Set(sample.filter(c=>c.text).map(c=>JSON.stringify(c)))].slice(0,8)}));
  }
  if(rows.length!==6||matched!==6||(kind==="course"&&counts.courseRows!==36)||(kind==="frame"&&counts.finish===0)||(["national","local"].includes(kind)&&counts.historyRows===0))throw Error("insufficient rows or identity");
  pass++;
 }catch(e){hold++;console.error("[Q1-D HOLD]",code,n,kind,String(e));}
 await new Promise(resolve=>setTimeout(resolve,750));
}
console.log("[Q1-D SUMMARY]",JSON.stringify({pass,hold,samples:configs.length}));
if(hold)process.exitCode=1;

// Discover the exact common-official DOM for a future bounded per-racer fallback.
// Read-only; no output is used as prediction data by this probe.
const target=feed.venues.find(v=>String(v.venueCode).padStart(2,"0")==="22")?.races.find(r=>Number(r.raceNo)===7)?.racers[0];
if(target){
 const id=String(target.registrationNo);
 for(const type of ["back3","course"]){
  const url="https://www.boatrace.jp/owpc/pc/data/racersearch/"+type+"?toban="+id;
  try{
   const response=await fetch(url,{headers:{"user-agent":"Mozilla/5.0","accept-language":"ja"},signal:AbortSignal.timeout(12000)});
   if([403,429,503].includes(response.status)){console.log("[Q1-D COMMON HOLD] access restricted; further requests stopped",type,id,response.status);process.exitCode=1;break;}
   if(!response.ok)throw Error("HTTP "+response.status);
   const u=new URL(response.url);
   if(u.origin!=="https://www.boatrace.jp"||u.pathname!=="/owpc/pc/data/racersearch/"+type||u.searchParams.get("toban")!==id)throw Error("redirect identity");
   const html=await response.text(),$=load(html);
   const compact=x=>String(x??"").replace(/\s+/g," ").trim();
   const headings=$("h1,h2,h3,h4,.title16_title,.title7_mainLabel").toArray().map(e=>({tag:e.tagName,cls:$(e).attr("class"),text:compact($(e).text()).slice(0,120)})).filter(x=>x.text);
   const tables=$("table").toArray().map(e=>({cls:$(e).attr("class"),before:compact($(e).parent().prev().text()).slice(0,100),head:compact($(e).find("thead").text()).slice(0,200),rows:$(e).find("tbody tr").slice(0,7).toArray().map(r=>$(r).children("td,th").toArray().map(c=>({text:compact($(c).text()).slice(0,180),images:$(c).find("img").toArray().map(img=>$(img).attr("alt")),classes:$(c).attr("class")})))}));
   const profileLabels=$("dt").toArray().filter(e=>compact($(e).text())==="登録番号").map(e=>compact($(e).next().text()));
   console.log("[Q1-D COMMON PROBE]",JSON.stringify({type,id,url,profileLabels,headings,tables}).slice(0,26000));
   const parsed=parseCommonRacerHistory(html,type,id,feed.date);
   console.log("[Q1-D COMMON PARSED]",JSON.stringify({type,id,count:type==="back3"?parsed?.histories?.filter(h=>h.dateRange).length??0:parsed?.courseRows?.length??0}));
   if(!parsed)throw Error("common official parser returned no verified data");
  }catch(error){console.log("[Q1-D COMMON HOLD]",type,id,String(error));process.exitCode=1;}
  await new Promise(resolve=>setTimeout(resolve,750));
 }
}

// Audit generated historical records on every active venue without attributing
// feed-generation time to individual records. This is coverage, not a release gate.
try {
 const extras=JSON.parse(fs.readFileSync("public/data/boatrace/venue-extras.generated.json","utf8"));
 const registry=["桐生","戸田","江戸川","平和島","多摩川","浜名湖","蒲郡","常滑","津","三国","びわこ","住之江","尼崎","鳴門","丸亀","児島","宮島","徳山","下関","若松","芦屋","福岡","唐津","大村"];
 const active=new Map((extras.venues??[]).map(v=>[String(v.venueCode).padStart(2,"0"),v]));
 for(let i=0;i<registry.length;i++){
  const code=String(i+1).padStart(2,"0"),v=active.get(code),fields={};
  for(const race of v?.races??[]){
   for(const [key,value] of Object.entries(race)){
    if(!/(?:NationalRecent[35]|LocalRecent3|FramePast10|FrameLast10|FrameStats|CourseStats|CourseResults)$/u.test(key)||!Array.isArray(value))continue;
    const f=fields[key]??={races:0,rows:0,evidenceRows:0};
    if(value.length)f.races++;
    f.rows+=value.length;f.evidenceRows+=value.filter(r=>r.historyEvidence?.sourceUrl&&r.historyEvidence?.fetchedAt).length;
   }
  }
  console.log("[Q1-D VENUE COVERAGE]",JSON.stringify({code,venue:registry[i],present:!!v,date:extras.date,fields}));
 }
}catch(e){console.log("[Q1-D COVERAGE HOLD]",String(e));process.exitCode=1;}
// Inspect only the known official entry route for explicit local-history links.
try{
 const url="https://www.boatrace-fukuoka.com/modules/yosou/syussou.php?day="+date+"&race=7&if=1&nowmode=1";
 const response=await fetch(url,{headers:{"user-agent":"Mozilla/5.0","accept-language":"ja"},signal:AbortSignal.timeout(12000)});
 if(!response.ok)throw Error("HTTP "+response.status);
 const actual=new URL(response.url),expected=new URL(url);
 if(actual.origin!==expected.origin||actual.pathname!==expected.pathname||[...expected.searchParams].some(([k,v])=>actual.searchParams.get(k)!==v))throw Error("response identity mismatch");
 const $=load(await response.text());
 const candidates=$("a").toArray().map(e=>({text:$(e).text().replace(/\s+/g," ").trim(),href:$(e).attr("href")})).filter(x=>/当地|過去[３3]節|直近[３3]節|コース別/u.test(x.text)).slice(0,20);
 console.log("[Q1-D FUKUOKA LOCAL ROUTE]",JSON.stringify({url,candidates}));
}catch(e){console.log("[Q1-D FUKUOKA LOCAL ROUTE HOLD]",String(e));}
