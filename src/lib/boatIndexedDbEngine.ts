import { BOAT_MIGRATION_KEYS, stageBoatStorageMigration, type BoatStorageKind } from "./boatIndexedDbMigration";

// S2 test-only. No production switch, no deletion or rewriting of legacy keys.
export const BOAT_IDB_TEST_DB = "kurari-boatrace-storage-s2-test-v1";
export const BOAT_STORAGE_EVENT = "boat-storage-s2-state";
type MapValue = Record<string, unknown>;
type Maps = Record<BoatStorageKind, MapValue>;
type Row = {kind:BoatStorageKind;key:string;value:unknown;date:string};
type Active = {id:"s2-active";version:1;revision:number;sourceHash:string};
const kinds=Object.keys(BOAT_MIGRATION_KEYS) as BoatStorageKind[];
const exact=(a:unknown,b:unknown)=>JSON.stringify(a)===JSON.stringify(b);
const hasOwn=(o:object,k:PropertyKey)=>Object.prototype.hasOwnProperty.call(o,k);
const clone=<T>(v:T):T=>structuredClone(v);
const json=<T>(v:T):T=>JSON.parse(JSON.stringify(v)) as T;
const empty=()=>Object.fromEntries(kinds.map(k=>[k,{}])) as Maps;
const req=<T>(r:IDBRequest<T>)=>new Promise<T>((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
const complete=(tx:IDBTransaction)=>new Promise<void>((resolve,reject)=>{tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error("IDB aborted"));tx.onerror=()=>reject(tx.error??Error("IDB failed"));});
const readSource=(s:Pick<Storage,"getItem">)=>kinds.map(k=>s.getItem(BOAT_MIGRATION_KEYS[k]));
async function hashSource(s:Pick<Storage,"getItem">){
  // JSON escapes unpaired UTF-16 surrogates; source strings remain exact.
  const data=new TextEncoder().encode(JSON.stringify(readSource(s)));
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",data)),v=>v.toString(16).padStart(2,"0")).join("");
}
function open(factory:IDBFactory,name:string){
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const r=factory.open(name,1);let blocked=false;
    r.onblocked=()=>{blocked=true;reject(Error("BOAT_STORAGE_HOLD: blocked"));};
    r.onerror=()=>reject(r.error);
    r.onupgradeneeded=()=>{
      const db=r.result;
      const store=db.createObjectStore("records",{keyPath:["kind","key"]});
      store.createIndex("kind","kind");store.createIndex("kindDate",["kind","date"]);
      db.createObjectStore("manifest",{keyPath:"id"});
    };
    r.onsuccess=()=>{if(blocked){r.result.close();return;}resolve(r.result);};
  });
}
function rowsToMaps(rows:Row[]):Maps {
  const maps=empty();
  for(const row of rows){
    if(!kinds.includes(row.kind)||hasOwn(maps[row.kind],row.key))throw Error("BOAT_STORAGE_HOLD: invalid row");
    Object.defineProperty(maps[row.kind],row.key,{value:row.value,writable:true,enumerable:true,configurable:true});
  }
  return maps;
}
function row(kind:BoatStorageKind,key:string,value:unknown):Row {
  if(!key||value===null||(kind==="reviewDrafts"?typeof value!=="string":typeof value!=="object"||Array.isArray(value)))
    throw Error("BOAT_STORAGE_HOLD: invalid record");
  const date=typeof value==="object"&&value&&"date" in value&&typeof value.date==="string"?value.date:"";
  return {kind,key,value,date};
}
export async function openBoatRecordEngine(source:Pick<Storage,"getItem">,factory:IDBFactory,name=BOAT_IDB_TEST_DB){
  const sourceBefore=readSource(source);
  const sourceHash=await hashSource(source);
  let db=await open(factory,name);
  let blocked="";
  let maps=empty(),revision=0;
  const emit=()=>{if(typeof window!=="undefined")window.dispatchEvent(new Event(BOAT_STORAGE_EVENT));};
  const block=(reason:string)=>{blocked=reason;emit();};
  let channel:BroadcastChannel|undefined;
  try {
    const t=db.transaction("manifest","readonly"),finished=complete(t);
    const [prior]=await Promise.all([req<Active|undefined>(t.objectStore("manifest").get("s2-active")),finished]);
    if(!prior){
      db.close();
      await stageBoatStorageMigration(source,factory,name); // S1 full comparison before activation.
      if(!exact(sourceBefore,readSource(source)))throw Error("BOAT_STORAGE_HOLD: source changed");
      db=await open(factory,name);
      const tx=db.transaction("manifest","readwrite",{durability:"strict"}),done=complete(tx);
      tx.objectStore("manifest").add({id:"s2-active",version:1,revision:0,sourceHash} satisfies Active);
      await done;
    }
    const read=db.transaction(["records","manifest"],"readonly"),done=complete(read);
    const [rows,active]=await Promise.all([req<Row[]>(read.objectStore("records").getAll()),req<Active>(read.objectStore("manifest").get("s2-active")),done]);
    if(!active||active.version!==1||active.sourceHash!==sourceHash||!exact(sourceBefore,readSource(source)))
      throw Error("BOAT_STORAGE_HOLD: legacy source changed; reconciliation required");
    if(!Number.isSafeInteger(active.revision)||active.revision<0)throw Error("BOAT_STORAGE_HOLD: invalid revision");
    maps=rowsToMaps(rows);revision=active.revision;
    if(typeof BroadcastChannel!=="undefined"){
      channel=new BroadcastChannel(name);
      channel.onmessage=e=>{if(Number(e.data?.revision)>revision)block("別タブで保存されました。入力を保持し、再読み込み後に再操作してください。");};
    }
    db.onversionchange=()=>{block("保存DBのバージョンが変更されました。再読み込みしてください。");db.close();};
  }catch(error){db.close();throw error;}
  const onStorage=(e:StorageEvent)=>{if(e.key===null||Object.values(BOAT_MIGRATION_KEYS).some(k=>k===e.key))block("旧保存データが変更されました。照合が必要です。");};
  if(typeof window!=="undefined")window.addEventListener("storage",onStorage);
  let busy=false;
  async function write(next:Partial<Maps>){
    if(blocked||busy)return {ok:false as const,reason:"unknown" as const};
    busy=true;
    try {
      if(!exact(sourceBefore,readSource(source))){block("旧保存データが変更されました。照合が必要です。");return {ok:false as const,reason:"unknown" as const};}
      const changes:Array<{kind:BoatStorageKind;key:string;value?:unknown;remove:boolean}>=[];
      for(const kind of kinds){
        if(!next[kind])continue;
        const desired=json(next[kind]!);
        for(const key of Object.keys(maps[kind]))if(!hasOwn(desired,key))changes.push({kind,key,remove:true});
        for(const [key,value] of Object.entries(desired))if(!hasOwn(maps[kind],key)||!exact(maps[kind][key],value)){
          row(kind,key,value);changes.push({kind,key,value,remove:false});
        }
      }
      const tx=db.transaction(["records","manifest"],"readwrite",{durability:"strict"}),done=complete(tx);
      // Enqueue writes from the request event, so the transaction remains active in Safari too.
      let conflict=false;
      let writeError:unknown;
      const meta=tx.objectStore("manifest"),store=tx.objectStore("records");
      const r=meta.get("s2-active");
      r.onsuccess=()=>{
        const current=r.result as Active|undefined;
        if(blocked||!current||current.revision!==revision||current.sourceHash!==sourceHash||!exact(sourceBefore,readSource(source))){
          conflict=true;tx.abort();return;
        }
        try{
          for(const c of changes){if(c.remove)store.delete([c.kind,c.key]);else store.put(row(c.kind,c.key,c.value));}
          if(changes.length)meta.put({...current,revision:revision+1});
        }catch(error){writeError=error;tx.abort();}
      };
      try{await done;}catch(error){
        if(conflict)block("別タブまたは旧保存データとの競合を検出しました。再読み込み・照合が必要です。");
        const failure=writeError??error;
        return {ok:false as const,reason:(failure instanceof DOMException&&failure.name==="QuotaExceededError"?"quota-exceeded":"unknown") as "quota-exceeded"|"unknown"};
      }
      // Do not report success before IDB transaction completion.
      for(const c of changes){if(c.remove)delete maps[c.kind][c.key];else Object.defineProperty(maps[c.kind],c.key,{value:c.value,writable:true,enumerable:true,configurable:true});}
      if(changes.length){revision++;channel?.postMessage({revision});emit();}
      return {ok:true as const,written:changes.filter(c=>!c.remove).length,deleted:changes.filter(c=>c.remove).length,revision};
    }catch(error){return {ok:false as const,reason:(error instanceof DOMException&&error.name==="QuotaExceededError"?"quota-exceeded":"unknown") as "quota-exceeded"|"unknown"};}
    finally{busy=false;}
  }
  return {
    read:(kind:BoatStorageKind)=>clone(maps[kind]),
    write,warning:()=>blocked,revision:()=>revision,
    bytes:()=>kinds.reduce((n,k)=>n+JSON.stringify(maps[k]).length*2,0),
    close:()=>{channel?.close();db.close();if(typeof window!=="undefined")window.removeEventListener("storage",onStorage);},
  };
}
let active:Awaited<ReturnType<typeof openBoatRecordEngine>>|undefined;
let capacityWarning="";
let quotaFailure=false;
const notify=()=>window.dispatchEvent(new Event(BOAT_STORAGE_EVENT));
export function isBoatIdbTestRequested(){
  return typeof window!=="undefined"&&["localhost","127.0.0.1","[::1]"].includes(window.location.hostname)&&new URLSearchParams(window.location.search).get("boatStorageS2")==="1";
}
export async function initializeBoatIdbTest(){
  if(!isBoatIdbTestRequested())return;
  active=await openBoatRecordEngine(window.localStorage,window.indexedDB);
  await updateBoatCapacityWarning();
}
export const isBoatIdbActive=()=>Boolean(active);
export function readBoatIdbMap<T>(kind:BoatStorageKind):Record<string,T>|undefined{return active?.read(kind) as Record<string,T>|undefined;}
export async function writeBoatIdbMaps(next:Partial<Maps>){
  if(!active)return {ok:false as const,reason:"unknown" as const};
  const result=await active.write(next);
  if(!result.ok&&result.reason==="quota-exceeded"){quotaFailure=true;capacityWarning="IndexedDBの空き容量不足。元データは保持されています。";notify();}
  if(result.ok)quotaFailure=false;
  void updateBoatCapacityWarning();
  return result;
}
export const getBoatIdbBytes=()=>active?.bytes()??0;
export const getBoatStorageWarning=()=>active?.warning()||capacityWarning;
export const isBoatStorageWriteBlocked=()=>Boolean(active?.warning());
export async function updateBoatCapacityWarning(){
  if(!active)return;
  try{
    const estimate=await navigator.storage?.estimate();
    if(quotaFailure)return;
    const warning=estimate?.quota&&typeof estimate.usage==="number"&&estimate.usage/estimate.quota>=0.85?"ブラウザ共有容量の使用率が85%以上です。競艇データは自動削除しません。":"";
    if(warning!==capacityWarning){capacityWarning=warning;notify();}
  }catch{/* estimate unavailable does not mean save failure */}
}
