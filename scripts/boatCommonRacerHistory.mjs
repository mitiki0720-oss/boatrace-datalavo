// Common BOAT RACE racer profiles: keep national completed meetings and national
// course aggregates separate from venue-specific histories. Never guess missing fields.
import { load } from "cheerio";
const root = "https://www.boatrace.jp/owpc/pc/data/racersearch/";
const source = "boatrace.jp";
const compact = v => String(v ?? "").normalize("NFKC").replace(/\s+/gu," ").trim();
const idOf = v => /^\d{4}$/u.test(String(v ?? "")) ? String(v) : "";
const keys = {back3:"fukuokaNationalRecent3",course:"fukuokaCourseStats"};
const dateRange = v => {
 const m=compact(v).match(/^(\d{4})\/(\d{1,2})\/(\d{1,2})\s*[~～〜]\s*(\d{4})\/(\d{1,2})\/(\d{1,2})$/u);
 if(!m)return null;
 const iso=(y,mo,d)=>{const v=y+"-"+mo.padStart(2,"0")+"-"+d.padStart(2,"0"), t=Date.parse(v+"T00:00:00Z");return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===v?v:"";};
 const start=iso(m[1],m[2],m[3]),end=iso(m[4],m[5],m[6]);
 return start&&end&&start<=end?{start,end,raw:start.replaceAll("-","/")+"～"+end.replaceAll("-","/")}:null;
};
export function commonHistoryUrl(kind,id){
 if(!Object.hasOwn(keys,kind)||!idOf(id))throw Error("invalid common history identity");
 return root+kind+"?toban="+id;
}
export function commonHistoryUrlMatches(kind,id,url){
 try {const a=new URL(url),b=new URL(commonHistoryUrl(kind,id));return a.origin===b.origin&&a.pathname===b.pathname&&a.searchParams.getAll("toban").length===1&&a.searchParams.get("toban")===id;}catch{return false;}
}
export function parseCommonRacerHistory(html,kind,id,targetDate){
 if(!idOf(id)||!Object.hasOwn(keys,kind))return null;
 const $=load(html);
 const labels=$("dt").toArray().filter(e=>compact($(e).text())==="登録番号").map(e=>compact($(e).next("dd").text()));
 if(labels.length!==1||labels[0]!==id)return null;
 const tables=$("table").toArray();
 const getTable=label=>{const hits=tables.filter(e=>compact($(e).find("thead").text()).replace(/\s+/gu,"").startsWith(label.replace(/\s+/gu,"")));return hits.length===1?hits[0]:null;};
 if(kind==="back3"){
  const table=getTable("開催期間 ボートレース場");
  if(!table)return null;
  const histories=$(table).find("tbody tr").toArray().slice(0,3).map(r=>{
   const c=$(r).children("td,th").toArray();
   if(c.length!==6)return {};
   const range=dateRange($(c[0]).text()),venueName=compact($(c[1]).find("img").attr("alt")),results=compact($(c[5]).text());
   if(!range||range.end>=targetDate||!venueName||!/^[1-6FL欠転妨落失不返中沈責選棄事故\s・/\[\]-]+$/u.test(results)||!results)return {};
   const gradeToken=String($(c[2]).attr("class")??"").split(/\s+/u).find(v=>["is-ippan","is-sg","is-g1","is-g2","is-g3"].includes(v));
   const grade={"is-ippan":"一般","is-sg":"SG","is-g1":"G1","is-g2":"G2","is-g3":"G3"}[gradeToken]??"";
   return {venueName,grade,dateRange:range.raw,results};
  });
  return histories.some(h=>h.dateRange)?{histories}:null;
 }
 const defs=[["コース別進入率","entryRate","percent"],["コース別3連対率","thirdPlaceRateTotal","percent"],["コース別平均スタートタイミング","averageStart","st"],["コース別スタート順","averageStartOrder","order"]];
 const courseRows=Array.from({length:6},(_,i)=>({courseNo:i+1}));
 for(const [label,field,type] of defs){
  const table=getTable(label);if(!table)return null;
  const seen=new Set();
  for(const r of $(table).find("tbody tr").toArray()){
   const c=$(r).children("td,th").toArray();
   if(c.length!==2)return null;
   const rawCourse=compact($(c[0]).text()),v=compact($(c[1]).text());
   if(!/^[1-6]$/u.test(rawCourse)||seen.has(rawCourse))return null;
   seen.add(rawCourse);
   const n=Number(v.replace(/%$/u,""));
   const valid=type==="percent"?/^\d+(?:\.\d+)?%$/u.test(v)&&n>=0&&n<=100:
    /^(?:\d+(?:\.\d+)?|\.\d+)$/u.test(v)&&n>=0&&n<=(type==="st"?1:6);
   if(valid)courseRows[Number(rawCourse)-1][field]=v;
   else if(!/^(?:|[-–—―]+|集計なし)$/u.test(v))return null;
  }
  if(seen.size!==6)return null;
 }
 return courseRows.some(r=>Object.keys(r).length>1)?{courseRows}:null;
}
const midnight=date=>Date.parse(date+"T00:00:00+09:00");
const deadline=(date,race)=>Date.parse(date+"T"+race?.deadlineTime+":00+09:00");
export function commonHistoryEvidenceValid(row,key,date,raceNo,cutoff){
 const kind=Object.keys(keys).find(k=>keys[k]===key),id=idOf(row?.registerNo??row?.registrationNo),ev=row?.historyEvidence,at=Date.parse(ev?.fetchedAt??"");
 return !!kind&&!!id&&row?.source===source&&ev?.scope==="common-racer-national"&&ev?.registrationNo===id&&ev?.date===date.replaceAll("-","")&&Number(ev?.raceNo)===Number(raceNo)&&Number.isFinite(cutoff)&&Number.isFinite(at)&&at>=midnight(date)&&at<cutoff&&commonHistoryUrlMatches(kind,id,ev?.sourceUrl);
}
// In-run dedup + previous same-day verified rows. No disk writes or persistent side cache.
// Requests are sequential, bounded and paused on throttling; never fetch expired races.
export function createCommonHistoryCollector({date,races,previousVenue,fetchImpl=fetch,now=Date.now,pause=ms=>new Promise(r=>setTimeout(r,ms)),maxRequests=12}){
 const cache=new Map(),attempted=new Set();let requests=0,paused=false;
 for(const old of previousVenue?.races??[]){
  const race=races.find(r=>Number(r.raceNo)===Number(old.raceNo));if(!race)continue;
  for(const [kind,key] of Object.entries(keys)){
   for(const row of [...(old[key]??[]),...(old.predictionHistorySnapshots?.[key]??[])]){
    const id=idOf(row.registerNo??row.registrationNo);
    if(!race.racers?.some(r=>Number(r.frameNo)===Number(row.frameNo)&&String(r.registrationNo)===id)||!commonHistoryEvidenceValid(row,key,date,race.raceNo,deadline(date,race)))continue;
    const payload=kind==="back3"?{histories:row.histories}:{courseRows:row.courseRows};
    if(!Array.isArray(payload.histories??payload.courseRows))continue;
    const k=kind+":"+id,prior=cache.get(k);
    if(!prior||Date.parse(row.historyEvidence.fetchedAt)<Date.parse(prior.fetchedAt))cache.set(k,{payload,fetchedAt:row.historyEvidence.fetchedAt,sourceUrl:row.historyEvidence.sourceUrl});
   }
  }
 }
 async function get(kind,id,cutoff){
  const k=kind+":"+id,cached=cache.get(k);
  if(cached)return Date.parse(cached.fetchedAt)<cutoff?cached:null;
  const current=now();
  if(paused||attempted.has(k)||requests>=maxRequests||!Number.isFinite(cutoff)||current>=cutoff||current<midnight(date)||current>=midnight(date)+86400000)return null;
  attempted.add(k);requests++;
  try{
   const url=commonHistoryUrl(kind,id);
   const response=await fetchImpl(url,{headers:{"user-agent":"Mozilla/5.0","accept-language":"ja"},signal:AbortSignal.timeout(8000)});
   if([403,429,503].includes(response.status))paused=true;
   if(!response.ok||!commonHistoryUrlMatches(kind,id,response.url))return null;
   const html=await response.text(),fetchedAt=new Date(now()).toISOString();
   if(Date.parse(fetchedAt)>=cutoff)return null;
   const payload=parseCommonRacerHistory(html,kind,id,date);
   if(!payload)return null;
   const item={payload,fetchedAt,sourceUrl:response.url};cache.set(k,item);return item;
  }catch{return null;}finally{await pause(750);}
 }
 return {
  async collect(race,entryRows=[]){
   const out={fukuokaNationalRecent3:[],fukuokaCourseStats:[]};
   const cutoff=deadline(date,race);
   if(!Number.isFinite(cutoff))return out;
   const roster=race.racers??[];
   if(roster.length!==6||new Set(roster.map(r=>Number(r.frameNo))).size!==6||new Set(roster.map(r=>idOf(r.registrationNo))).size!==6||roster.some(r=>!idOf(r.registrationNo)||!Number.isInteger(Number(r.frameNo))||Number(r.frameNo)<1||Number(r.frameNo)>6))return out;
   for(const racer of roster){
    const id=String(racer.registrationNo),frameNo=Number(racer.frameNo);
    const local=entryRows.filter(r=>Number(r.frameNo)===frameNo);
    if(local.length>1||local.length===1&&String(local[0].registerNo??local[0].registrationNo)!==id)continue;
    for(const [kind,key] of Object.entries(keys)){
     const item=await get(kind,id,cutoff);if(!item)continue;
     out[key].push({frameNo,registerNo:id,playerName:racer.name,source,...item.payload,
      historyEvidence:{scope:"common-racer-national",registrationNo:id,date:date.replaceAll("-",""),raceNo:Number(race.raceNo),sourceUrl:item.sourceUrl,fetchedAt:item.fetchedAt}});
    }
   }
   return out;
  },
  stats:()=>({requests,cacheEntries:cache.size,paused,maxRequests})
 };
}
