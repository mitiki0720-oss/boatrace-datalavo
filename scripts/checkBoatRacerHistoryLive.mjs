// Read-only audit of the exact already-configured venue tabs. No generated JSON writes.
import fs from "node:fs";
import {load} from "cheerio";
import {parseCommonRacerHistory} from "./boatCommonRacerHistory.mjs";
import {parseWakamatsuFramePast10,parseWakamatsuNationalRecent3,parseWakamatsuLocalRecent3,parseWakamatsuCourseStats,parseFukuokaFramePast10} from "./updateBoatVenueExtras.mjs";
const feed=JSON.parse(fs.readFileSync("public/data/boatrace/today-race-details.generated.json","utf8"));
const date=feed.date.replaceAll("-","");
const configs=[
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
