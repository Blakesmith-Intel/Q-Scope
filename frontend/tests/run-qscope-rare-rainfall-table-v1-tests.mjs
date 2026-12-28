import assert from "node:assert/strict";
import {RARE_SCHEMA,RARE_SOURCE,RARE_DURATIONS,RARE_ODDS,rareComparisonMinutes,verifiedRareCell,classifyRareRainfall,rareRainfallDisplay} from "../src/context-layers/rainfall-rare-table-v1.js";
const point="-27.4125,153.0125";
const node={latitude:-27.4125,longitude:153.0125,sourceBaseline:RARE_SOURCE,verifiedUtc:"2026-12-28T00:00:00Z",
 referenceUrl:"https://www.bom.gov.au/water/designRainfalls/revised-ifd/?design=rare&values=depths&latitude=-27.4125&longitude=153.0125",
// Fixture, not a live catalogue: simple increasing design-depth rows.
 depthsMmByMinutes:Object.fromEntries(RARE_DURATIONS.map(d=>[String(d),Object.fromEntries(RARE_ODDS.map((o,i)=>[o,Math.sqrt(d)*10+i*10]))]))};
const grid={schema:RARE_SCHEMA,source:RARE_SOURCE,cells:{[point]:node}};
const row={latitude:node.latitude,longitude:node.longitude,grid,period:"lastHour",sourceCreatedAt:"2026-12-28T05:10:00Z"};
assert(verifiedRareCell(point,node));
assert.equal(rareComparisonMinutes(60),60);assert.equal(rareComparisonMinutes(60.1),90);
assert.equal(rareComparisonMinutes(420),540);assert.equal(rareComparisonMinutes(1440),1440);assert.equal(rareComparisonMinutes(1440.1),null);
for(const odds of RARE_ODDS){
 const mm=node.depthsMmByMinutes["60"][odds];
 const g=classifyRareRainfall({...row,mm});assert.equal(g.odds,odds);assert.equal(g.designDepthMm,mm);assert.equal(g.comparisonDurationMinutes,60);
}
const since=classifyRareRainfall({...row,mm:300,period:"since9am",sourceCreatedAt:"2026-12-28T05:10:00Z"});
assert.equal(since.actualDurationMinutes,370);assert.equal(since.comparisonDurationMinutes,540);assert.equal(since.exactDuration,false);
const below=classifyRareRainfall({...row,mm:1,period:"since9am",sourceCreatedAt:"2026-12-28T05:10:00Z"});assert.equal(below.classification,"below-comparison");assert.match(rareRainfallDisplay(below).description,/published comparison/);
const day=classifyRareRainfall({...row,mm:500,period:"last24Hours"});assert.equal(day.comparisonDurationMinutes,1440);
assert.equal(classifyRareRainfall({...row,latitude:-27.45,mm:500}).classification,"unrated");
assert.equal(classifyRareRainfall({...row,mm:500,grid:{...grid,schema:"StormTrackerBoM2016IFDCellsV1"}}).classification,"unrated");
const missing=structuredClone(node);delete missing.depthsMmByMinutes["90"];assert(!verifiedRareCell(point,missing));
const mixed=structuredClone(node);mixed.depthsMmByMinutes["60"]["20"]=10;assert(!verifiedRareCell(point,mixed));
assert(!verifiedRareCell(point,{...node,referenceUrl:node.referenceUrl.replace("design=rare","design=ifds")}));
assert.equal(classifyRareRainfall({...row,mm:1,period:"since9am",sourceCreatedAt:"2026-12-27T23:00:00Z"}).classification,"unrated");
assert.match(rareRainfallDisplay(classifyRareRainfall({...row,mm:500})).short,/1 in 2,000/);
console.log("PASS rare-only official depth columns, exact cell, next-longer published duration, all thresholds, negative/missing data and no standard IFD fallback");
