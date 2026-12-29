import assert from "node:assert/strict";
import {RARE_SCHEMA,RARE_SOURCE,RARE_DURATIONS,RARE_ODDS} from "../src/context-layers/rainfall-rare-table-v1.js";
import {createRareCatalogueStore,rareReleaseCoverage,verifiedRareCatalogue,mergeRareCatalogue,RARE_CATALOGUE_URL} from "../src/context-layers/rainfall-rare-catalogue-v1.js";
const now=Date.parse("2026-12-29T05:00:00Z"), stamp=new Date(now).toISOString();
const table=()=>Object.fromEntries(RARE_DURATIONS.map(d=>[d,Object.fromEntries(RARE_ODDS.map((o,i)=>[o,Math.sqrt(d)*3+i*8]))]));
function cell(latitude,longitude,verifiedUtc=stamp){
 return {latitude,longitude,sourceBaseline:RARE_SOURCE,verifiedUtc,
  referenceUrl:"https://www.bom.gov.au/water/designRainfalls/revised-ifd/?design=rare&values=depths&latitude="+latitude+"&longitude="+longitude,
  depthsMmByMinutes:table()};
}
const a="-27.4125,153.0125",b="-27.4125,153.0375",c="-27.4125,153.0625";
const ca=cell(-27.4125,153.0125),cb=cell(-27.4125,153.0375),cc=cell(-27.4125,153.0625);
function snapshot(cells,other={}){
 return {schema:RARE_SCHEMA,source:RARE_SOURCE,durationPolicy:"next-longer-published-standard-duration",generatedUtc:stamp,cells,
 coverage:{requiredStandardCells:2,verifiedStandardCells:[a,b].filter(k=>cells[k]).length,targetCells:3,
  verifiedTargetCells:Object.keys(cells).length,wetCells:2,verifiedWetCells:[b,c].filter(k=>cells[k]).length},...other};
}
const full=snapshot({[a]:ca,[b]:cb,[c]:cc}),partial=snapshot({[a]:ca,[b]:cb});
assert(verifiedRareCatalogue(full));assert(verifiedRareCatalogue(partial));
assert(!verifiedRareCatalogue({...full,schema:"StormTrackerBoM2016IFDCellsV1"}));
assert(!verifiedRareCatalogue({...full,cells:{...full.cells,[c]:{...cc,referenceUrl:cc.referenceUrl.replace("design=rare","design=ifd")}}}));
assert(!verifiedRareCatalogue({...full,coverage:{...full.coverage,verifiedTargetCells:4}}));
const standard={schema:"StormTrackerBoM2016IFDCellsV1",cells:{[a]:ca,[b]:cb}};
const live={format:"StormTrackerSignificantRainfallV1",checkedAt:stamp,failed:[],observations:Object.fromEntries(["since9am","lastHour","last24Hours"].map(p=>[p,[{id:"1",period:p,mm:10,latitude:cb.latitude,longitude:cb.longitude},{id:"2",period:p,mm:2,latitude:cc.latitude,longitude:cc.longitude}]]))};
const gate=rareReleaseCoverage(standard,live,partial,{now});assert(!gate.ready);assert.deepEqual(gate.missing,[c]);assert.deepEqual(gate.missingWet,[c]);
assert(rareReleaseCoverage(standard,live,full,{now}).ready);
assert.throws(()=>rareReleaseCoverage(standard,{...live,failed:[{region:"west"}]},full,{now}),/not verified/);
assert.throws(()=>rareReleaseCoverage(standard,live,full,{now:now+60*60_000}),/not verified/);
let requests=0,reply=full,clock=now;
const store=createRareCatalogueStore({now:()=>clock,fetchImpl:async url=>{
 assert.equal(url,RARE_CATALOGUE_URL);requests++;if(reply instanceof Error)throw reply;
 return {ok:true,json:async()=>reply};
}});
assert.equal(Object.keys(store.read().cells).length,0);
await Promise.all([store.refresh(),store.refresh()]);assert.equal(requests,1);assert.equal(Object.keys(store.read().cells).length,3);
reply=new Error("HTTP 503");clock+=16*60_000;await store.refresh();
assert.equal(Object.keys(store.read().cells).length,3);assert.match(store.status().error,/503/);
reply={...full,cells:{[a]:{...ca,depthsMmByMinutes:{}}}};clock+=16*60_000;await store.refresh();
assert.equal(Object.keys(store.read().cells).length,3);
assert.throws(()=>mergeRareCatalogue(full,{...full,generatedUtc:"2026-12-28T05:00:00Z"}),/Older/);
console.log("PASS exact geographic release coverage, live-source integrity, no conventional fallback, concurrent catalogue load, retained verified Rare data and invalid/stale edition rejection");
