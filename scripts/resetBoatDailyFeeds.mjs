// Clear only active-day public feeds. Never touch saved predictions, archives or DB.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PUBLIC_FEEDS, validDate, jstToday } from "./boatTodayPublicationGuard.mjs";
import { getBoatOperationalDateKey } from "./lib/boatOperationalDate.mjs";

export function planDailyReset(feeds, now = new Date()) {
  const active = getBoatOperationalDateKey(now), calendar=jstToday(now);
  if(active!==calendar) return {status:"BEFORE_CUTOVER",date:active};
  const dates=PUBLIC_FEEDS.map(n=>feeds[n]?.date);
  if(dates.some(d=>!validDate(d)||d>active)) throw Error("invalid or future daily feed date");
  if(dates.every(d=>d===active)) return {status:"ALREADY_CURRENT",date:active};
  if(new Set(dates).size!==1) throw Error("mixed daily feed dates; reset held");
  const payload={version:1,date:active,generatedAt:now.toISOString(),source:"waiting-for-active-date-feed",venues:[]};
  return {status:"RESET",date:active,feeds:Object.fromEntries(PUBLIC_FEEDS.map(n=>[n,{...payload}]))};
}
export function resetDailyFeeds(dir,now=new Date()){
  const baseline=Object.fromEntries(PUBLIC_FEEDS.map(n=>[n,JSON.parse(fs.readFileSync(path.join(dir,n),"utf8"))]));
  const plan=planDailyReset(baseline,now);
  if(plan.status!=="RESET")return plan;
  const staged=[];
  try{
    for(const n of PUBLIC_FEEDS){
      const tmp=path.join(dir,n+".reset-"+process.pid);
      fs.writeFileSync(tmp,JSON.stringify(plan.feeds[n])+"\n",{flag:"wx"});staged.push([tmp,path.join(dir,n)]);
    }
    for(const [tmp,dst] of staged)fs.renameSync(tmp,dst);
  }finally{for(const [tmp] of staged)if(fs.existsSync(tmp))fs.unlinkSync(tmp);}
  return plan;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const p=resetDailyFeeds("public/data/boatrace");
  console.log("[boat daily reset]",p.status,p.date);
  if(process.env.GITHUB_OUTPUT)fs.appendFileSync(process.env.GITHUB_OUTPUT,"status="+p.status+"\n");
}
