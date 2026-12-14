// Q-1-C: read-only live official comparison. No data writes or production schedule.
import { readFileSync } from "node:fs";
import { load } from "cheerio";
import { parseOddsPage, inspectTrifectaOdds } from "./updateBoatTodayRaceDetails.mjs";
const feed=JSON.parse(readFileSync(new URL("../public/data/boatrace/today-race-details.generated.json",import.meta.url),"utf8"));
const compact=x=>String(x??"").replace(/\s+/g,"").replace(/,/g,"");
const samples=[["21",1],["21",6],["22",7],["22",8],["20",3],["12",10]];
// Independent DOM grid expansion: carry all HTML rowspans/colspans into logical columns.
function gridRows($,table) {
 const result=[];
 for(const body of table.find("tbody").toArray()){
  const grid=[];
  const rows=$(body).children("tr").toArray();
  for(let y=0;y<rows.length;y++){
   grid[y]??=[];
   let x=0;
   for(const cell of $(rows[y]).children("td").toArray()){
    while(grid[y][x]!==undefined)x++;
    const w=Number($(cell).attr("colspan")??1),h=Number($(cell).attr("rowspan")??1),value=compact($(cell).text());
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>18||h>20)throw Error("unsupported span");
    for(let dy=0;dy<h;dy++)for(let dx=0;dx<w;dx++){
     grid[y+dy]??=[];
     if(grid[y+dy][x+dx]!==undefined)throw Error("overlapping span");
     grid[y+dy][x+dx]=value;
    }
    x+=w;
   }
  }
  result.push(...grid);
 }
 return result;
}
function independentlyRead(html){
 const $=load(html);
 const label=$(".title7_mainLabel").filter((_,e)=>compact($(e).text()).includes("3連単オッズ")).first();
 const table=label.closest(".title7").nextAll(".table1").first().find("table").first();
 if(!table.length)throw Error("official odds table not found");
 const heads=table.find("thead th").toArray().map(e=>compact($(e).text())).filter(t=>/^[1-6]$/.test(t));
 if(heads.length!==6||new Set(heads).size!==6)throw Error("official table headers not confirmed");
 const map=new Map();
 for(const row of gridRows($,table)){
  if(row.length!==18)throw Error("unsupported grid width "+row.length);
  for(let g=0;g<6;g++){
   const key=[heads[g],row[g*3],row[g*3+1]].join("-");
   if(!/^[1-6]-[1-6]-[1-6]$/.test(key)||new Set(key.split("-")).size!==3||map.has(key))throw Error("invalid independent key "+key);
   map.set(key,row[g*3+2]);
  }
 }
 if(map.size!==120)throw Error("independent table count "+map.size);
 return map;
}
const rowsToMap=rows=>new Map(rows.map(row=>[row.combination,compact(row.odds)]));
const differences=(left,right)=>[...new Set([...left.keys(),...right.keys()])].filter(key=>left.get(key)!==right.get(key));
let passed=0, comparedFeed=0, blocked=0;
for(const [code,n] of samples){
 const venue=feed.venues.find(v=>String(v.venueCode).padStart(2,"0")===code),race=venue?.races.find(r=>Number(r.raceNo)===n);
 if(!race){console.log("[Q1-C HOLD]",code,n,"sample not present in feed date",feed.date);blocked++;continue;}
 const url="https://www.boatrace.jp/owpc/pc/race/odds3t?rno="+n+"&jcd="+code+"&hd="+feed.date.replaceAll("-","");
 try{
  const response=await fetch(url,{headers:{"user-agent":"boatrace-datalavo/0.1 read-only quality audit",accept:"text/html","accept-language":"ja"},signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw Error("HTTP "+response.status);
  const finalUrl=new URL(response.url);
  if(finalUrl.origin!=="https://www.boatrace.jp"||finalUrl.pathname!=="/owpc/pc/race/odds3t"||
   finalUrl.searchParams.get("hd")!==feed.date.replaceAll("-","")||finalUrl.searchParams.get("jcd")!==code||Number(finalUrl.searchParams.get("rno"))!==n)throw Error("official response identity mismatch");
  const html=await response.text(),fetchedAt=new Date().toISOString();
  const independent=independentlyRead(html);
  const parsed=parseOddsPage(html,{date:feed.date,deadlineTime:race.deadlineTime,betType:"3連単"});
  const got=rowsToMap(parsed.items);
  const mismatches=differences(independent,got);
  const quality=inspectTrifectaOdds(parsed.items);
  if(mismatches.length||quality.duplicate||quality.invalidCombination||quality.invalidValue)throw Error("parser/official grid mismatch "+JSON.stringify({mismatches,quality}));
  let feedCheck="NOT_COMPARABLE_DIFFERENT_OR_UNVERIFIED_SNAPSHOT";
  const old=race.oddsPreview;
  // A same-time cutoff label is the candidate for stable historical comparison.
  // Never equate changing pre-race odds fetched at different times.
  if(parsed.closing&&parsed.updatedAt&&parsed.updatedAt===old?.updatedAt&&Array.isArray(old?.trifectaAll)&&old.trifectaAll.length===120){
   const delta=differences(independent,rowsToMap(old.trifectaAll));
   if(delta.length)throw Error("same-cutoff feed differs from official grid "+JSON.stringify(delta.slice(0,12)));
   comparedFeed++;feedCheck="MATCH_120";
  }
  passed++;
  console.log("[Q1-C PASS]",JSON.stringify({date:feed.date,venue:venue.venueName,race:n,url,fetchedAt,officialUpdatedAt:parsed.updatedAt,closing:parsed.closing,rows:independent.size,quality,feedCheck}));
 }catch(error){blocked++;console.error("[Q1-C HOLD]",JSON.stringify({date:feed.date,venue:venue.venueName,race:n,url,error:String(error)}));}
 await new Promise(resolve=>setTimeout(resolve,750));
}
console.log("[Q1-C SUMMARY]",JSON.stringify({date:feed.date,samples:samples.length,passed,comparedFeed,blocked}));
if(blocked||comparedFeed<2)process.exitCode=1;
