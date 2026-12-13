/**
 * Phase S1: isolated, non-destructive migration staging.
 * Not imported by the application. No automatic activation or localStorage deletion.
 * Only these exact boat keys are read; no other origin storage is scanned or modified.
 */
export const BOAT_MIGRATION_KEYS = {
  predictions: "kurari-boat-data-labo-prediction-records",
  practice: "kurari-boat-data-labo-practice-results",
  johnson: "kurari-boat-data-labo-johnson-predictions",
  reviewDrafts: "kurari-boat-data-labo-review-summary-drafts",
} as const;
export type BoatStorageKind = keyof typeof BOAT_MIGRATION_KEYS;
type SourceStorage = Pick<Storage, "getItem">;
type JsonMap = Record<string, unknown>;
type Snapshot = Record<BoatStorageKind, { raw: string | null; records: JsonMap }>;
type StoredRow = { kind: BoatStorageKind; key: string; value: unknown; date: string };
type Manifest = { id: "stage"; version: 1; state: "STAGED_NOT_ACTIVE"; groups: Record<BoatStorageKind, { present: boolean; keys: string[] }> };
const KINDS = Object.keys(BOAT_MIGRATION_KEYS) as BoatStorageKind[];
export const BOAT_STAGING_DB = "kurari-boatrace-storage-stage-v1";
const map = (value: unknown): value is JsonMap => !!value && typeof value === "object" && !Array.isArray(value);
const exact = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const bytes = (s: string) => s.length * 2;

function snapshot(storage: SourceStorage): Snapshot {
  return Object.fromEntries(KINDS.map(kind => {
    const raw = storage.getItem(BOAT_MIGRATION_KEYS[kind]);
    const parsed: unknown = raw === null ? {} : JSON.parse(raw);
    if (!map(parsed)) throw new Error("BOAT_STORAGE_HOLD: invalid map: "+kind);
    for (const [key, value] of Object.entries(parsed)) {
      if (!key || (kind === "reviewDrafts" ? typeof value !== "string" : !map(value)))
        throw new Error("BOAT_STORAGE_HOLD: invalid entry: "+kind);
    }
    return [kind, {raw, records:parsed}];
  })) as Snapshot;
}
function manifestOf(s: Snapshot): Manifest {
  return {id:"stage",version:1,state:"STAGED_NOT_ACTIVE",groups:Object.fromEntries(KINDS.map(kind=>[
    kind,{present:s[kind].raw!==null,keys:Object.keys(s[kind].records)}
  ])) as Manifest["groups"]};
}
function sameSource(storage: SourceStorage, s: Snapshot): boolean {
  return KINDS.every(kind=>storage.getItem(BOAT_MIGRATION_KEYS[kind])===s[kind].raw);
}
export function inspectBoatStorageMigration(storage: SourceStorage) {
  const s = snapshot(storage);
  const groups = KINDS.map(kind=>{
    const {raw,records}=s[kind];
    let equalOriginal=0, differentOriginal=0, equalParsedBets=0, equalJohnson=0, potentialBytes=0;
    for(const value of Object.values(records)) {
      if(!map(value)) continue;
      const reduced={...value};
      if(typeof value.predictionText==="string" && typeof value.rawPredictionText==="string") {
        if(value.predictionText===value.rawPredictionText){equalOriginal++;delete reduced.rawPredictionText;}
        else differentOriginal++;
      }
      if(Array.isArray(value.parsedBets) && map(value.betSummary) && Array.isArray(value.betSummary.bets) &&
        exact(value.parsedBets,value.betSummary.bets)) {equalParsedBets++;delete reduced.parsedBets;}
      if(typeof value.johnsonText==="string" && typeof value.predictionText==="string" && value.johnsonText===value.predictionText) {
        equalJohnson++;delete reduced.johnsonText;
      }
      potentialBytes+=bytes(JSON.stringify(value))-bytes(JSON.stringify(reduced));
    }
    return {kind,present:raw!==null,count:Object.keys(records).length,utf16Bytes:raw===null?0:bytes(raw),
      equalOriginal,differentOriginal,equalParsedBets,equalJohnson,exactDuplicateCandidateBytes:potentialBytes};
  });
  return {groups,totalRecords:groups.reduce((n,g)=>n+g.count,0),utf16Bytes:groups.reduce((n,g)=>n+g.utf16Bytes,0),
    exactDuplicateCandidateBytes:groups.reduce((n,g)=>n+g.exactDuplicateCandidateBytes,0)};
}
function request<T>(r: IDBRequest<T>): Promise<T> {
  return new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error??new Error("IDB request failed"));});
}
function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve,reject)=>{
    tx.oncomplete=()=>resolve();
    tx.onabort=()=>reject(tx.error??new Error("IDB transaction aborted"));
    tx.onerror=()=>reject(tx.error??new Error("IDB transaction failed"));
  });
}
function open(factory: IDBFactory, name: string): Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const r=factory.open(name,1); let blocked=false;
    r.onupgradeneeded=()=>{
      const db=r.result;
      const rows=db.createObjectStore("records",{keyPath:["kind","key"]});
      rows.createIndex("kind","kind");
      rows.createIndex("kindDate",["kind","date"]);
      db.createObjectStore("manifest",{keyPath:"id"});
    };
    r.onblocked=()=>{blocked=true;reject(new Error("BOAT_STORAGE_HOLD: IndexedDB open blocked"));};
    r.onerror=()=>reject(r.error??new Error("IDB open failed"));
    r.onsuccess=()=>{
      if(blocked){r.result.close();return;}
      r.result.onversionchange=()=>r.result.close();
      resolve(r.result);
    };
  });
}
function validateRows(rows: StoredRow[], manifest: Manifest | undefined, s: Snapshot) {
  if(!exact(manifest,manifestOf(s))) throw new Error("BOAT_STORAGE_HOLD: manifest differs");
  const expected=KINDS.reduce((n,k)=>n+Object.keys(s[k].records).length,0);
  if(rows.length!==expected) throw new Error("BOAT_STORAGE_HOLD: row count differs");
  const groupMaps=new Map(KINDS.map(k=>[k,new Map<string,StoredRow>()]));
  for(const row of rows){
    const group=groupMaps.get(row.kind);
    if(!group || group.has(row.key))throw new Error("BOAT_STORAGE_HOLD: duplicate or unknown row");
    group.set(row.key,row);
  }
  for(const kind of KINDS){
    const group=groupMaps.get(kind)!;
    for(const [key,value] of Object.entries(s[kind].records)){
      const row=group.get(key);
      if(!row||!exact(row.value,value))throw new Error("BOAT_STORAGE_HOLD: record differs: "+kind+" / "+key);
      const date=map(value)&&typeof value.date==="string"?value.date:"";
      if(row.date!==date)throw new Error("BOAT_STORAGE_HOLD: index date differs");
    }
    // Reconstruct original keys and exact JSON values without hydration or parsing repairs.
    const reconstructed=Object.fromEntries(Object.keys(s[kind].records).map(key=>[key,group.get(key)!.value]));
    if(!exact(reconstructed,s[kind].records))throw new Error("BOAT_STORAGE_HOLD: reconstructed map differs");
  }
  return {verifiedRecords:expected,groups:KINDS.map(kind=>({kind,count:Object.keys(s[kind].records).length})),state:"VERIFIED_COPY_NOT_ACTIVE" as const};
}
async function verify(db: IDBDatabase,s:Snapshot) {
  const tx=db.transaction(["records","manifest"],"readonly");
  const complete=done(tx);
  const [rows,manifest]=await Promise.all([
    request<StoredRow[]>(tx.objectStore("records").getAll()),
    request<Manifest|undefined>(tx.objectStore("manifest").get("stage")),
    complete
  ]);
  return validateRows(rows,manifest,s);
}
export async function verifyBoatStagedMigration(storage:SourceStorage,factory:IDBFactory,name=BOAT_STAGING_DB) {
  const s=snapshot(storage);
  const db=await open(factory,name);
  try {
    const result=await verify(db,s);
    if(!sameSource(storage,s))throw new Error("BOAT_STORAGE_HOLD: source changed during verification");
    return result;
  } finally {db.close();}
}
export async function stageBoatStorageMigration(storage:SourceStorage,factory:IDBFactory,name=BOAT_STAGING_DB) {
  const s=snapshot(storage);
  const db=await open(factory,name);
  try {
    // Never rewrite a prior stage automatically. A mismatching stage must be explicitly reviewed.
    const read=db.transaction(["records","manifest"],"readonly");
    const readDone=done(read);
    const [count,prior]=await Promise.all([
      request(read.objectStore("records").count()),
      request<Manifest|undefined>(read.objectStore("manifest").get("stage")),
      readDone
    ]);
    if(count||prior){
      const verified=await verify(db,s);
      if(!sameSource(storage,s))throw new Error("BOAT_STORAGE_HOLD: source changed during verification");
      return verified;
    }
    const tx=db.transaction(["records","manifest"],"readwrite",{durability:"strict"});
    const complete=done(tx);
    const store=tx.objectStore("records");
    // add (not put) refuses concurrent duplicate imports; no clear/delete path.
    try {
      for(const kind of KINDS)for(const [key,value] of Object.entries(s[kind].records))
        store.add({kind,key,value,date:map(value)&&typeof value.date==="string"?value.date:""} satisfies StoredRow);
      tx.objectStore("manifest").add(manifestOf(s));
    } catch(error) {tx.abort();await complete.catch(()=>{});throw error;}
    await complete;
    const result=await verify(db,s);
    if(!sameSource(storage,s))throw new Error("BOAT_STORAGE_HOLD: source changed during migration");
    return result;
  } finally {db.close();}
}
