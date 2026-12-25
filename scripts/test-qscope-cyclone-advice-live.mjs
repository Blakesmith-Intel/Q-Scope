// Actual source byte parity against previously validated independent decoder.
// No raw files, warning text or coordinates printed/persisted as artifacts.
import assert from "node:assert/strict";
import {readFile,writeFile} from "node:fs/promises";
import {decodeBoMCycloneAdvice,decodeBoMCycloneTrackMap,currentCycloneSnapshot} from "../relay/qscope-cyclone-advice-v1.js";
import {validateLiveCycloneSnapshot,cycloneSystemRows} from "../frontend/src/qscope-cyclone-operational-v1.js";
const dir=process.argv[2],reference=JSON.parse(await readFile(dir+"/cyclones.json","utf8"));
assert(reference.advices.length,"Active original advice needed");
const maps={IDQ20023:"IDQ65002",IDQ20026:"IDQ65004",IDQ20029:"IDQ65224"},sources=new Map();
let match=0,notInGml=0,areaRoleMatches=0;
for(const old of reference.advices){
 const raw=new Uint8Array(await readFile(dir+"/"+old.productId+".xml"));
 const parsed=await decodeBoMCycloneAdvice(old.productId,raw);
 assert(parsed&&parsed.systemId===old.systemId);
 if(parsed.sourceSha256===old.sourceSha256){
  for(const k of ["issueUtc","expiresUtc"])assert.equal(Date.parse(parsed[k]),Date.parse(old[k]),k);
  for(const k of ["intensity","location","movement","warningZone","watchZone","headline","adviceNumber"])assert.equal(parsed[k],old[k],k);
 }else assert(Date.parse(parsed.issueUtc)>=Date.parse(old.issueUtc),"Source rolled backwards");
 sources.set(old.productId,raw);
 const mapCode=maps[old.productId],mapRaw=new Uint8Array(await readFile(dir+"/"+mapCode+".xml"));
 const map=await decodeBoMCycloneTrackMap(mapCode,mapRaw);
 assert(map&&map.systemId===parsed.systemId,"Map must match original incident");
 const gml=reference.products.find(x=>x.systemId===map.systemId);
 assert(gml,"Original GML independent check missing");
 // Source advice polygons are WKT, separate from forecast GML. Confirm
 // role agreement and geographic overlap with the independent true GML
 // watch/warning area, not coordinate-by-coordinate equality between
 // different publication formats/editions.
 assert.equal(parsed.warningAreaStatus,"verified");
 const bbox=g=>{const verts=g.type==="Polygon"?g.coordinates.flat():g.coordinates.flat(2);return [Math.min(...verts.map(p=>p[0])),Math.min(...verts.map(p=>p[1])),Math.max(...verts.map(p=>p[0])),Math.max(...verts.map(p=>p[1]))];};
 for(const a of parsed.warningAreas){
  const original=gml.forecast.features.filter(f=>f.properties.role===a.role);
  assert(original.length,"GML lacks original advice area role");
  const [w,s,e,n]=bbox(a.geometry);
  assert(original.some(f=>{const [x,y,z,t]=bbox(f.geometry);return Math.max(w,x)<=Math.min(e,z)&&Math.max(s,y)<=Math.min(n,t);}),"Advice and GML area do not geographically overlap");
  areaRoleMatches++;
 }
 // The public table is 72 h while GML can extend to 120 h. Compare all
 // overlapping source fixes from the SAME forecast base to source precision.
 if(Date.parse(gml.forecast.properties.forecastBaseUtc)===Date.parse(map.analysisUtc)){
  for(const f of map.fixes){
   const other=gml.forecast.features.find(t=>["forecast_fix","observed_fix"].includes(t.properties.role)&&Date.parse(t.properties.validUtc)===Date.parse(f.validUtc));
   if(!other){notInGml++;continue;}
   assert(Math.abs(f.latitude-other.geometry.coordinates[1])<=0.051 && Math.abs(f.longitude-other.geometry.coordinates[0])<=0.051,"Published fix differs from original same-base GML");
   match++;
  }
 }
 sources.set(mapCode,mapRaw);
}
const indexFetcher=async()=>({verified:true,cycloneWarnings:{status:"active",headlines:reference.advices.map(a=>({url:a.adviceUrl})),trackMaps:reference.advices.map(a=>({url:a.trackMapUrl}))}});
const snap=await currentCycloneSnapshot({indexFetcher,fetchImpl:async url=>new Response(sources.get(url.match(/(IDQ\d{5})\.xml$/)[1]))});
const checked=validateLiveCycloneSnapshot(snap);
assert.equal(checked.adviceStatus,"active");assert.equal(checked.advices.length,reference.advices.length);assert.equal(checked.trackStatus,"active");
assert.equal(checked.polygonStatus,"available");assert(areaRoleMatches>0,"No independently corroborated current warning/watch area");
assert(cycloneSystemRows(checked).every(row=>row.advice&&row.storm),"Consolidated exact incident pairing");
assert(match>=3,"Need at least three independent same-base overlapping forecast fix comparisons");
await writeFile(dir+"/relay-cyclones.json",JSON.stringify(snap),{mode:0o600});
console.log(JSON.stringify({cycloneRelayOriginalAdvice:"PASS",verifiedSystems:checked.advices.length,trackFixesComparedAgainstGml:match,warningAreaRoleMatches:areaRoleMatches,tableFixesNotInGml:notInGml,forecastFixes:checked.storms.flatMap(s=>s.features.filter(f=>f.role.endsWith("_fix"))).length,trackStatus:checked.trackStatus,polygonStatus:checked.polygonStatus}));
