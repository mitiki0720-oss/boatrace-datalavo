// One run-scoped transport. Legacy modes deliberately do not use it.
export const DELTA_HTTP_DEFAULTS = Object.freeze({
  concurrency: 2, intervalMs: 750, timeoutMs: 10000, budgetMs: 180000, retries: 1, backoffMs: 2000,
});
export function retryAfterMs(value, now) {
  if (value == null || String(value).trim() === "") return null;
  const text = String(value).trim();
  if (/^\d+$/u.test(text)) return Number(text) * 1000;
  const time = Date.parse(text);
  return Number.isFinite(time) ? Math.max(0,time-now) : null;
}
export function createDeltaHttp({
  fetchImpl = globalThis.fetch, now = Date.now,
  sleep = ms => new Promise(resolve => setTimeout(resolve,ms)),
  log = event => console.log("[boat-delta-http]",JSON.stringify(event)),
  enabled = true, ...overrides
} = {}) {
  const config = {...DELTA_HTTP_DEFAULTS,...overrides};
  for (const k of ["concurrency","intervalMs","timeoutMs","budgetMs","retries","backoffMs"])
    if (!Number.isInteger(config[k]) || config[k] < (["intervalMs","retries","backoffMs"].includes(k)?0:1))
      throw Error("Invalid delta HTTP setting: "+k);
  if (config.concurrency > 2 || config.retries > 1) throw Error("Unsafe delta HTTP setting");
  const started = now(), stopAt = started + config.budgetMs;
  const hosts = new Map(), cache = new Map(), observations = new Map();
  const counts = {logical:0,duplicate:0,attempts:0,success:0,retries:0,failed:0,skipped:0,peakActive:0};
  const iso = ms => new Date(ms).toISOString();
  const event = (url, status, extra = {}) => log({url,status,at:iso(now()),...extra});
  function hostState(host) {
    if (!hosts.has(host)) hosts.set(host,{active:0,waiters:[],gate:Promise.resolve(),nextStart:0,cooldown:0});
    return hosts.get(host);
  }
  async function acquire(h) {
    if (h.active >= config.concurrency) await new Promise(resolve=>h.waiters.push(resolve));
    else h.active++;
    counts.peakActive=Math.max(counts.peakActive,h.active);
    return () => { const waiter=h.waiters.shift(); if(waiter) waiter(); else h.active--; };
  }
  async function attempt(url,h,limit,number) {
    const release=await acquire(h);
    try {
      // Serial admission to enforce spacing between actual HTTP starts, not queue entries.
      const prior=h.gate;
      let unlock;
      h.gate=new Promise(resolve=>{unlock=resolve;});
      await prior;
      let at;
      try {
        while(true) {
          at=now();
          const next=Math.max(at,h.nextStart,h.cooldown);
          if(next>=limit) return {reason:h.cooldown>=limit?"RETRY_AFTER_EXCEEDS_WINDOW":"WINDOW_EXPIRED",skip:true};
          if(next===at) break;
          await sleep(next-at);
        }
        h.nextStart=at+config.intervalMs;
      } finally {unlock();}
      counts.attempts++;
      const timeout=Math.min(config.timeoutMs,limit-at);
      const signal=AbortSignal.timeout(Math.max(1,Math.floor(timeout)));
      let reason, status=null, retry=false, retryAfter=null;
      try {
        const response=await fetchImpl(url,{
          headers:{"user-agent":"boatrace-datalavo/0.1 update-script",accept:"text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8","accept-language":"ja,en-US;q=0.9,en;q=0.8"},
          signal,redirect:"manual",
        });
        status=response.status;
        if(status===429||status===503) {
          retryAfter=retryAfterMs(response.headers?.get("retry-after"),now());
          h.cooldown=Math.max(h.cooldown,now()+Math.max(config.backoffMs,retryAfter??0));
          retry=true;reason="HTTP_"+status;
          try {await response.body?.cancel();} catch {}
        } else if(!response.ok) {
          reason="HTTP_"+status;
          try {await response.body?.cancel();} catch {}
        } else {
          const html=await response.text();
          if(signal.aborted) throw signal.reason;
          if(now()>=limit) reason="RESPONSE_AFTER_WINDOW";
          else if(!html?.trim()) reason="EMPTY_BODY";
          else {
            counts.success++;
            const evidence={url,startedAt:iso(at),fetchedAt:iso(now()),httpStatus:status,attempt:number};
            observations.set(url,evidence);
            event(url,"OK",evidence);
            return {html};
          }
        }
      } catch(error) {
        reason=signal.aborted||error?.name==="TimeoutError"||error?.name==="AbortError"?"TIMEOUT":"NETWORK_ERROR";
        retry=true;
        h.cooldown=Math.max(h.cooldown,now()+config.backoffMs);
      }
      event(url,reason,{httpStatus:status,attempt:number,startedAt:iso(at),retryAfterMs:retryAfter});
      return {reason,retry};
    } finally {release();}
  }
  function canonical(raw) {
    const u=new URL(raw);
    if(u.origin!=="https://www.boatrace.jp"||u.username||u.password||!u.pathname.startsWith("/owpc/"))
      throw Error("DELTA_HTTP_UNAPPROVED_URL");
    u.hash="";u.searchParams.sort();return u.href;
  }
  async function get(raw,{deadline=Infinity}={}) {
    const url=canonical(raw);
    counts.logical++;
    // Deduplicate successes, failures and in-flight work; never retry via a second logical call.
    if(cache.has(url)) {
      counts.duplicate++;event(url,"DEDUP");
      const html=await cache.get(url);
      const seen=observations.get(url);
      return seen&&Date.parse(seen.fetchedAt)<deadline&&now()<deadline?html:null;
    }
    const limit=Math.min(stopAt,deadline);
    const work=(async()=>{
      if(!enabled){counts.skipped++;event(url,"DISABLED");return null;}
      const h=hostState(new URL(url).host);
      for(let n=1;n<=config.retries+1;n++) {
        const result=await attempt(url,h,limit,n);
        if(result.html!==undefined)return result.html;
        if(result.skip){counts.skipped++;event(url,result.reason,{attempt:n});return null;}
        if(!result.retry||n>config.retries){counts.failed++;return null;}
        if(Math.max(now(),h.cooldown)>=limit){counts.skipped++;event(url,"RETRY_AFTER_EXCEEDS_WINDOW");return null;}
        counts.retries++;
      }
      return null;
    })();
    cache.set(url,work);
    return work;
  }
  return {get, observation:raw=>observations.get(canonical(raw))??null,
    summary:()=>({...counts,uniqueUrls:cache.size,elapsedMs:now()-started,budgetMs:config.budgetMs}),
    decision:(status,extra)=>log({status,at:iso(now()),...extra})};
}
