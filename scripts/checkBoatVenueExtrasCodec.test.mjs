import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { test } from "node:test";
import { compactVenueExtrasFeed, restoreVenueExtrasFeed } from "../src/lib/boatVenueExtrasCodec.mjs";

const clone = x => JSON.parse(JSON.stringify(x));
const source = "public/data/boatrace/venue-extras.generated.json";
const wirePath = "dist/data/boatrace/venue-extras.generated.json";
const fixture = () => {
 const value = [{ registrationNo: "1234", memo: "展示🐟".repeat(60), zero: 0, empty: null }];
 return {date:"2026-12-14",venues:[{venueName:"芦屋",races:[{raceNo:1,motorSummary:value,ashiyaMotorData:clone(value),ashiyaBoatData:[{different:true}],ashiyaMotorHistory:null,sourceStatus:{motorSummary:"available",ashiyaMotorData:"preserved"}},{raceNo:2,motorSummary:[],ashiyaMotorData:[]},{raceNo:3,motorSummary:value,ashiyaMotorData:clone(value)}]}]};
};

test("all committed actual races round-trip with exactly the same keys, order, metadata and nested data",()=>{
 const bytes=readFileSync(source), raw=JSON.parse(bytes), original=JSON.stringify(raw);
 const wire=compactVenueExtrasFeed(raw), compact=JSON.stringify(wire);
 assert.equal(JSON.stringify(raw),original,"encoder mutated source");
 assert.equal(JSON.stringify(restoreVenueExtrasFeed(JSON.parse(compact))),original);
 assert.equal(JSON.stringify(restoreVenueExtrasFeed(raw)),original);
 const races=raw.venues.reduce((n,v)=>n+v.races.length,0);
 assert.ok(races>0);
 const refs=wire.venues.flatMap(v=>v.races).flatMap(r=>Object.values(r)).filter(v=>v&&typeof v==="object"&&Object.hasOwn(v,"$l4cRef")).length;
 const before=Buffer.byteLength(original),after=Buffer.byteLength(compact);
 if(refs)assert.ok(after<before);
 console.log("[L4C actual]",JSON.stringify({date:raw.date,venues:raw.venues.length,races,refs,before,after,saved:before-after,gzipBefore:gzipSync(original).length,gzipAfter:gzipSync(compact).length}));
 if(process.env.BOAT_L4C_VERIFY_DIST==="1"){
  const delivered=JSON.parse(readFileSync(wirePath,"utf8"));
  assert.equal(JSON.stringify(restoreVenueExtrasFeed(delivered)),original);
  if(refs&&after<before)assert.equal(JSON.stringify(delivered),compact,"build did not emit compact wire format");
 }
});

test("only exact audited aliases compact; preserve independently mutable values and status",()=>{
 const raw=fixture(), wire=compactVenueExtrasFeed(raw), r=wire.venues[0].races[0];
 assert.deepEqual(r.ashiyaMotorData,{$l4cRef:"motorSummary"});
 assert.deepEqual(r.ashiyaBoatData,[{different:true}]);
 assert.equal(r.ashiyaMotorHistory,null);
 assert.deepEqual(wire.venues[0].races[1].ashiyaMotorData,[]);
 assert.ok(!Object.hasOwn(wire.venues[0].races[2],"ashiyaBoatData"));
 const restored=restoreVenueExtrasFeed(wire);
 assert.equal(JSON.stringify(restored),JSON.stringify(raw));
 restored.venues[0].races[0].ashiyaMotorData[0].zero=8;
 assert.equal(restored.venues[0].races[0].motorSummary[0].zero,0);
 assert.equal(restored.venues[0].races[2].ashiyaMotorData[0].zero,0);
 assert.equal(raw.venues[0].races[0].ashiyaMotorData[0].zero,0);
});

test("partial, empty and unknown venues remain intact; no generic aliasing of observations",()=>{
 const empty={date:"2026-12-15",venues:[]};
 assert.deepEqual(compactVenueExtrasFeed(empty),empty);
 const raw=fixture(),v=raw.venues[0],r=v.races[0];
 r.startExhibition=clone(r.motorSummary);r.originalExhibition=clone(r.motorSummary);
 v.venueName="未調査";
 assert.deepEqual(compactVenueExtrasFeed(raw),raw);
});

test("malformed version, reference, missing base, chained/cyclic reference and reserved collisions fail closed",()=>{
 const good=compactVenueExtrasFeed(fixture());
 for(const mutate of [
  x=>x.__l4cCodec=2,
  x=>x.venues[0].races[0].ashiyaMotorData.$l4cRef="unknown",
  x=>delete x.venues[0].races[0].motorSummary,
  x=>x.venues[0].races[0].motorSummary={$l4cRef:"ashiyaMotorData"},
  x=>x.venues[0].races[0].unknown={$l4cRef:"motorSummary"},
  x=>x.venues[0].races[0].ashiyaMotorData.extra=true,
 ]){const x=clone(good);mutate(x);assert.throws(()=>restoreVenueExtrasFeed(x),/L4C:/)}
 const collision=fixture();collision.venues[0].races[0].motorSummary={$l4cRef:"other"};
 assert.throws(()=>compactVenueExtrasFeed(collision),/collision/);
 assert.throws(()=>compactVenueExtrasFeed(good),/collision/);
});
