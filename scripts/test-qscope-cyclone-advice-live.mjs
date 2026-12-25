// Actual source byte parity against previously validated independent decoder.
// No raw files, warning text or coordinates printed or persisted as artifacts.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {decodeBoMCycloneAdvice,currentCycloneSnapshot} from "../relay/qscope-cyclone-advice-v1.js";
import {validateLiveCycloneSnapshot} from "../frontend/src/qscope-cyclone-operational-v1.js";
const dir=process.argv[2],reference=JSON.parse(await readFile(dir+"/cyclones.json","utf8"));
assert(reference.advices.length,"Active original advice needed");
const sources=new Map();
for(const old of reference.advices){
 const raw=new Uint8Array(await readFile(dir+"/"+old.productId+".xml"));
 const parsed=await decodeBoMCycloneAdvice(old.productId,raw);
 // Hash catches a race where the Bureau issued an update mid-validation.
 // Match identity, issue and core fields when same original edition.
 assert(parsed&&parsed.systemId===old.systemId);
 if(parsed.sourceSha256===old.sourceSha256){
  for(const k of ["issueUtc","expiresUtc"])assert.equal(Date.parse(parsed[k]),Date.parse(old[k]),k);
  for(const k of ["intensity","location","movement","warningZone","watchZone","headline","adviceNumber"])assert.equal(parsed[k],old[k],k);
 }else assert(Date.parse(parsed.issueUtc)>=Date.parse(old.issueUtc),"Source rolled backwards");
 sources.set(old.productId,raw);
}
const indexFetcher=async()=>({verified:true,cycloneWarnings:{status:"active",headlines:reference.advices.map(a=>({url:a.adviceUrl})),trackMaps:reference.advices.map(a=>({url:a.trackMapUrl}))}});
const snap=await currentCycloneSnapshot({indexFetcher,fetchImpl:async url=>new Response(sources.get(url.match(/(IDQ\d{5})\.xml$/)[1]))});
const checked=validateLiveCycloneSnapshot(snap);
assert.equal(checked.adviceStatus,"active");assert.equal(checked.advices.length,reference.advices.length);assert.equal(checked.trackStatus,"unavailable");
console.log(JSON.stringify({cycloneRelayOriginalAdvice:"PASS",verifiedSystems:checked.advices.length,independentTrackStatus:checked.trackStatus}));
