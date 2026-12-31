import assert from "node:assert/strict";
import {validatePublishedProviderLga,publishedLgaKey,createPublishedProviderLgaStore}
 from "../src/context-layers/power-outage-published-lga-v1.js";
const now=Date.parse("2026-11-13T06:00:00+10:00");
const utc=ms=>new Date(ms).toISOString();
const generated=utc(now-4*60000),ergonTime=utc(now-5*60000),
 energexTime=utc(now-14*60000);
const names={
 ergon:{name:"Ergon",url:"https://www.ergon.com.au/network/outages/outage-finder/outage-finder-text-view",updated:ergonTime,total:16,events:1},
 energex:{name:"Energex",url:"https://www.energex.com.au/api/outages-text/v1.0.ex/",updated:energexTime,total:33,events:1}
};
const manifest={generated_utc:generated,
 provider_council_counts:{schema_version:1,snapshot_utc:generated},
 council_allocation_status:{}};
for(const [key,p] of Object.entries(names)){
 manifest.provider_council_counts[key]={status:"ok",scope:"all_councils",
  outage_type:"unplanned",source_url:p.url,source_updated_utc:p.updated,
  total_customers:p.total,rows:key==="ergon"?
   [{lga_name:"Burke Shire",affected_customers:6},
    {lga_name:"Carpentaria Shire",affected_customers:10}]:
   [{lga_name:"Brisbane City",affected_customers:33}]};
 manifest.council_allocation_status[p.name]={status:"provider",source_url:p.url,
  source_updated_utc:p.updated,published_customers:p.total,event_count:p.events};
}
const make=(provider,id,num,allocations)=>{
 const source=names[provider];
 return {type:"Feature",geometry:null,properties:{
  provider_code:provider==="ergon"?"au.qld.ergon":"au.qld.energex",
  outage_id:id,outage_type:"unplanned",
  snapshot_utc:generated,council_source_url:source.url,
  provider_data_as_of_utc:source.updated,lga_assignment_source:"provider",
  affected_customers:num,lga_allocations:allocations
 }};
};
const geo={type:"FeatureCollection",features:[
 make("ergon","26FN11158",16,[
  {lga_name:"Carpentaria Shire",affected_customers:10},
  {lga_name:"Burke Shire",affected_customers:6}]),
 make("energex","INCD-100",33,[{lga_name:"Brisbane City",affected_customers:33}])
]};
const result=validatePublishedProviderLga(manifest,geo,{nowMs:now});
assert.deepEqual([...result.verifiedProviders.keys()],["Ergon","Energex"]);
assert.equal(result.byLga.get("CARPENTARIA").customers,10);
assert.equal(result.byLga.get("BURKE").customers,6);
assert.equal(result.byLga.get("BRISBANE").customers,33);
assert.equal(result.byEventLga.get("Ergon:26FN11158|CARPENTARIA"),10);
assert.equal(result.byEventLga.get("Ergon:26FN11158|BURKE"),6);
assert.equal(publishedLgaKey("South Burnett Regional Council"),
 publishedLgaKey("South Burnett Regional"));
assert.equal(publishedLgaKey("Moreton Bay City"),
 publishedLgaKey("Moreton Bay Regional"));
assert.equal(result.verifiedProviders.get("Ergon").customers,16);
const corrupt=structuredClone(geo);
corrupt.features[0].properties.lga_allocations[0].affected_customers=16;
const part=validatePublishedProviderLga(manifest,corrupt,{nowMs:now});
assert.equal(part.verifiedProviders.has("Ergon"),false);
assert.equal(part.verifiedProviders.has("Energex"),true);
assert.match(part.errors.Ergon,/event total/);
assert.throws(()=>validatePublishedProviderLga(manifest,geo,{nowMs:now+50*60000}),/stale/);
const wrongCouncil=structuredClone(manifest);
wrongCouncil.provider_council_counts.ergon.rows[0].affected_customers=99;
const fail=validatePublishedProviderLga(wrongCouncil,geo,{nowMs:now});
assert.equal(fail.verifiedProviders.has("Ergon"),false);
const missing=structuredClone(geo);missing.features.pop();
const recover=validatePublishedProviderLga(manifest,missing,{nowMs:now});
assert.equal(recover.verifiedProviders.has("Energex"),false);
assert.equal(recover.verifiedProviders.has("Ergon"),true);
console.log("PASS published official Ergon 10/6 council split, Energex exact LGA, duplicate/mismatch/stale fail closed");

let clock=now,calls=0,failLoad=false;
const store=createPublishedProviderLgaStore({now:()=>clock,load:async()=>{
 calls++;
 if(failLoad)throw Error("offline");
 return result;
}});
assert.equal(store.read().snapshot,null);
const both=await Promise.all([store.refresh(),store.refresh(),store.refresh()]);
assert.equal(calls,1,"Concurrent map/report requests share one fetch");
for(const value of both)assert.equal(value.snapshot.byLga.get("CARPENTARIA").customers,10);
assert.equal(store.read().snapshot.byLga.get("BRISBANE").customers,33);
clock+=14*60000;await store.refresh();assert.equal(calls,1);
clock+=60000;failLoad=true;await store.refresh();assert.equal(calls,2);
assert.match(store.read().message,/unavailable/);
assert.equal(store.read().snapshot.byLga.get("BURKE").customers,6);
clock+=40*60000;
assert.equal(store.read().snapshot,null,"Original publisher timestamps expire even after failed refresh");
console.log("PASS shared power store: cold report load, single-flight, existing cadence, retained and expired data");

const nearExpiry={...result,snapshotUtc:utc(now-60000),verifiedProviders:new Map([...result.verifiedProviders].map(([name,p])=>[name,{...p,sourceUpdatedUtc:utc(now-(name==="Energex"?44:5)*60000)}]))};
let expiryClock=now;
const expiryStore=createPublishedProviderLgaStore({now:()=>expiryClock,load:async()=>nearExpiry});
await expiryStore.refresh();
assert.equal(expiryStore.read().snapshot.verifiedProviders.size,2);
expiryClock+=2*60000;
const remaining=expiryStore.read().snapshot;
assert.deepEqual([...remaining.verifiedProviders.keys()],["Ergon"]);
assert.equal(remaining.byLga.get("CARPENTARIA").customers,10);
assert.equal(remaining.byLga.has("BRISBANE"),false);
assert.equal(remaining.byEventLga.has("Energex:INCD-100|BRISBANE"),false);
assert.match(remaining.errors.Energex,/expired/);
console.log("PASS independent provider expiry preserves valid Ergon and removes expired Energex allocations");

const matchedManifest=structuredClone(manifest),matchedGeo=structuredClone(geo);
Object.assign(matchedManifest.provider_council_counts.ergon,{status:"partial",scope:"matched_current_events",matched_event_count:1,current_event_count:2,current_total_customers:81,unallocated_customers:65});
Object.assign(matchedManifest.council_allocation_status.Ergon,{status:"partial",allocation_source:"provider",unmatched_current_event_ids:["NEW65"]});
matchedGeo.features[0].properties.council_data_as_of_utc=ergonTime;
matchedGeo.features[0].properties.provider_data_as_of_utc=generated;
matchedGeo.features.push(make("ergon","NEW65",65,[]));
Object.assign(matchedGeo.features.at(-1).properties,{lga_assignment_source:"geometry_fallback",council_source_url:null,lga_allocations:null});
const matched=validatePublishedProviderLga(matchedManifest,matchedGeo,{nowMs:now});
assert.equal(matched.verifiedProviders.get("Ergon").partial,true);
assert.equal(matched.byLga.get("CARPENTARIA").customers,10);
assert.equal(matched.byLga.get("BURKE").customers,6);
assert.equal(matched.verifiedProviders.get("Ergon").unallocatedCustomers,65);
assert.deepEqual(matched.verifiedProviders.get("Ergon").unmatchedEventIds,["NEW65"]);
assert.equal(matched.byLga.size,3);
console.log("PASS website matched-current-event allocations preserved despite one unmatched 65-customer incident");

import {validatePublishedProviderLgaList,fetchPublishedProviderLgaList} from "../src/context-layers/power-outage-published-lga-v1.js";
import {summariseTopPowerLgas} from "../src/context-layers/power-outage-lga-ranking-v1.js";
const listOnly=structuredClone(manifest);delete listOnly.council_allocation_status;
const callsList=[];
const listed=await fetchPublishedProviderLgaList({nowMs:now,fetchImpl:async url=>{
 callsList.push(url);return {ok:true,json:async()=>listOnly};
}});
assert.equal(callsList.length,1);assert.match(callsList[0],/run_manifest\.json$/);
assert.deepEqual(summariseTopPowerLgas({snapshot:listed}).rows.map(r=>r.count),[33,10,6]);
const listPartial=validatePublishedProviderLgaList(matchedManifest,{nowMs:now});
assert.equal(summariseTopPowerLgas({snapshot:listPartial}).status,"partial");
assert.equal(summariseTopPowerLgas({snapshot:listPartial}).rows.reduce((s,r)=>s+r.count,0),49);
const badList=validatePublishedProviderLgaList(wrongCouncil,{nowMs:now});
assert.equal(badList.verifiedProviders.has("Ergon"),false);
assert.throws(()=>validatePublishedProviderLgaList(listOnly,{nowMs:now+50*60000}),/stale/);
const noLists=structuredClone(listOnly);
noLists.provider_council_counts.ergon={status:"error"};
noLists.provider_council_counts.energex={status:"error"};
assert.throws(()=>validatePublishedProviderLgaList(noLists,{nowMs:now}),/Neither provider/);
const listZero=structuredClone(listOnly);
for(const key of ["ergon","energex"])Object.assign(listZero.provider_council_counts[key],{rows:[],total_customers:0});
assert.equal(summariseTopPowerLgas({snapshot:validatePublishedProviderLgaList(listZero,{nowMs:now})}).rows.length,0);
console.log("PASS wallboard provider list only: one manifest request, no geometry dependency, partial and stale handling");

// Wallboard fallback prefers complete polygon containment, then the mirror's
// published primary council; map/report allocations remain unchanged.
import {validateWallboardProviderLgaRanking,fetchWallboardProviderLgaRanking} from "../src/context-layers/power-outage-published-lga-v1.js";
import {powerLgaDisplay} from "../src/qscope-wallboard-model-v1.js";
const mapUrl={
 energex:"https://services.arcgis.com/bfVzktoY0OhzQCDj/ArcGIS/rest/services/VwEnergexOutages/FeatureServer/0",
 ergon:"https://services.arcgis.com/33eHbTVqo7gtiCE8/arcgis/rest/services/VwErgonOutages/FeatureServer/0"
};
const mapEvent=(provider,id,n,lgas,extra={})=>({
 type:"Feature",geometry:{type:"Polygon",coordinates:[[[150,-25],[151,-25],[151,-24],[150,-25]]]},
 properties:{provider_code:"au.qld."+provider,outage_id:id,snapshot_utc:generated,outage_type:"unplanned",
  affected_customers:n,affected_customers_known:true,source_url:mapUrl[provider],
  provider_data_as_of_utc:names[provider].updated,lga_assignment_source:"geometry_fallback",
  lga_name:"Not the containment council",lga_spatial:{method:"polygon_intersection",lgas},...extra}
});
const current=(provider,events)=>({status:"ok",basis:"map",source_url:mapUrl[provider],
 source_updated_utc:names[provider].updated,fetched_utc:generated,event_count:events.length,
 total_customers:events.reduce((sum,f)=>sum+f.properties.affected_customers,0)});
const exEvents=[
 mapEvent("energex","a",5854,["Moreton Bay City"]),
 mapEvent("energex","b",2394,["Gold Coast City"]),
 mapEvent("energex","c",167,["Gympie Regional","Sunshine Coast Regional"],{lga_name:"Gympie Regional",lga_code:"3620"}),
 mapEvent("energex","d",203,["Gympie Regional","Noosa Shire"],{lga_name:"Gympie Regional",lga_code:"3620"})
];
const egEvents=[mapEvent("ergon","x",16,["Townsville City"])];
const fallbackManifest=structuredClone(manifest);
fallbackManifest.outage_type_filter="unplanned_only";
fallbackManifest.provider_current_status={Energex:current("energex",exEvents),Ergon:current("ergon",egEvents)};
fallbackManifest.provider_council_counts.energex={status:"error"};
const fallbackGeo={type:"FeatureCollection",features:[...exEvents,...egEvents]};
const fallbackRanking=validateWallboardProviderLgaRanking(fallbackManifest,fallbackGeo,{nowMs:now});
assert.equal(fallbackRanking.verifiedProviders.has("Energex"),false,"Geographic data is not provider-published");
assert.equal(fallbackRanking.verifiedProviders.has("Ergon"),true,"Official lists take priority");
assert.equal(fallbackRanking.byLga.has("TOWNSVILLE"),false,"No geographic double counting");
assert.equal(fallbackRanking.byLga.get("GYMPIE").customers,370,"Both cross-boundary totals are assigned once to published primary LGA");
assert.equal(fallbackRanking.byLga.has("NOOSA"),false,"Do not duplicate across another affected council");
assert.equal(fallbackRanking.byLga.has("SUNSHINECOAST"),false,"Do not duplicate across another affected council");
assert.equal([...fallbackRanking.byLga.values()].reduce((sum,row)=>sum+row.customers,0),fallbackManifest.provider_current_status.Energex.total_customers+16);
assert.equal(fallbackRanking.byLga.has("NOTTHECONTAINMENTCOUNCIL"),false,"Ignore centroid/primary LGA");
assert.equal(fallbackRanking.unallocated,0);
assert.equal(fallbackRanking.rankingComplete,true);
assert.deepEqual(summariseTopPowerLgas({snapshot:fallbackRanking}).rows.map(x=>x.count),[5854,2394,370,10,6]);
assert.match(powerLgaDisplay(summariseTopPowerLgas({snapshot:fallbackRanking})).source,/^Location-based LGA counts$/);
for(const alter of [
 g=>g.features.pop(), // missing Ergon: complete official Ergon list remains usable regardless
 g=>g.features.splice(0,1),
 g=>g.features.push(structuredClone(g.features[0])),
 g=>g.features[0].properties.affected_customers++,
 g=>g.features[0].properties.provider_data_as_of_utc=ergonTime,
 g=>g.features[0].properties.source_url="https://example.com/map",
 g=>g.features[0].properties.snapshot_utc=energexTime,
 g=>g.features[0].properties.outage_type="planned",
 g=>g.features[0].properties.affected_customers_known=false
].slice(1)){
 const bad=structuredClone(fallbackGeo);alter(bad);
 const r=validateWallboardProviderLgaRanking(fallbackManifest,bad,{nowMs:now});
 assert.equal(r.rankingParts.has("Energex"),false);
 assert.equal(r.byLga.has("MORETONBAY"),false);
 assert.match(powerLgaDisplay(summariseTopPowerLgas({snapshot:r})).source,/Energex unavailable/);
}
const pointGeo=structuredClone(fallbackGeo);pointGeo.features[0].geometry={type:"Point",coordinates:[150,-25]};
const pointResult=validateWallboardProviderLgaRanking(fallbackManifest,pointGeo,{nowMs:now});
assert.equal(pointResult.byLga.has("MORETONBAY"),false);
assert.equal(pointResult.unallocated,5854);
const primaryPoint=structuredClone(pointGeo);
Object.assign(primaryPoint.features[0].properties,{lga_name:"Moreton Bay City",lga_code:"4760",lga_spatial:null});
assert.equal(validateWallboardProviderLgaRanking(fallbackManifest,primaryPoint,{nowMs:now}).byLga.get("MORETONBAY").customers,5854);
for(const extra of [
 {lga_name:"Brisbane City"}, // inconsistent with published intersecting councils
 {lga_name:"Unmatched"},
 {lga_code:null},
 {lga_assignment_source:"provider"},
 {lga_spatial:{method:"unknown",lgas:["Gympie Regional"]}}
]){
 const invalid=structuredClone(fallbackGeo);
 Object.assign(invalid.features[2].properties,extra);
 const result=validateWallboardProviderLgaRanking(fallbackManifest,invalid,{nowMs:now});
 assert.equal(result.byLga.get("GYMPIE").customers,203);
 assert.equal(result.unallocated,167);
 assert.equal(result.rankingComplete,false);
 assert.match(powerLgaDisplay(summariseTopPowerLgas({snapshot:result})).source,/Location-based LGA counts · 167 unallocated/);
}
// An expired provider edition may still have a fresh map event. Only
// corroborated primary-council identity survives; stale provider splits do not.
const stalePrimary=structuredClone(fallbackGeo);
Object.assign(stalePrimary.features[2].properties,{lga_assignment_source:"provider_cache",lga_allocations:[
 {lga_name:"Gympie Regional",affected_customers:100},{lga_name:"Sunshine Coast Regional",affected_customers:67}
]});
const stalePrimaryResult=validateWallboardProviderLgaRanking(fallbackManifest,stalePrimary,{nowMs:now});
assert.equal(stalePrimaryResult.byLga.get("GYMPIE").customers,370);
assert.equal(stalePrimaryResult.byLga.has("SUNSHINECOAST"),false);
assert.equal(stalePrimaryResult.verifiedProviders.has("Energex"),false);
const mixedManifest=structuredClone(matchedManifest);
mixedManifest.outage_type_filter="unplanned_only";
const mixedGeo=structuredClone(matchedGeo);
const mixedErgon=mixedGeo.features.filter(f=>f.properties.provider_code==="au.qld.ergon");
for(const f of mixedErgon)Object.assign(f.properties,{source_url:mapUrl.ergon,affected_customers_known:true,provider_data_as_of_utc:ergonTime});
Object.assign(mixedErgon[1],{geometry:mapEvent("ergon","NEW65",65,["Cairns Regional"]).geometry});
mixedErgon[1].properties.lga_spatial={method:"polygon_intersection",lgas:["Cairns Regional"]};
mixedManifest.provider_current_status={Ergon:current("ergon",mixedErgon)};
const mixed=validateWallboardProviderLgaRanking(mixedManifest,mixedGeo,{nowMs:now});
assert.equal(mixed.byLga.get("CAIRNS").customers,65);
assert.equal(mixed.byLga.get("CARPENTARIA").customers,10);
assert.equal(mixed.byLga.get("BURKE").customers,6);
assert.equal(mixed.byLga.get("BRISBANE").customers,33);
assert.equal(mixed.rankingComplete,true);
assert.equal(mixed.unallocated,0);
const mixedCross=structuredClone(mixedGeo);
Object.assign(mixedCross.features.at(-1).properties,{lga_name:"Cairns Regional",lga_code:"3200",lga_spatial:{method:"polygon_intersection",lgas:["Cairns Regional","Douglas Shire"]}});
const mixedCrossRanking=validateWallboardProviderLgaRanking(mixedManifest,mixedCross,{nowMs:now});
assert.equal(mixedCrossRanking.byLga.get("CAIRNS").customers,65);
assert.equal(mixedCrossRanking.byLga.has("DOUGLAS"),false);
assert.equal(mixedCrossRanking.byLga.get("CARPENTARIA").customers,10);
assert.equal(mixedCrossRanking.byLga.get("BURKE").customers,6);
assert.equal(mixedCrossRanking.rankingComplete,true);
const badPartial=structuredClone(mixedManifest);
badPartial.council_allocation_status.Ergon.unmatched_current_event_ids=["WRONG"];
const partialOnly=validateWallboardProviderLgaRanking(badPartial,mixedGeo,{nowMs:now});
assert.equal(partialOnly.byLga.has("CAIRNS"),false);
assert.equal(partialOnly.byLga.get("CARPENTARIA").customers,10);
assert.equal(partialOnly.rankingComplete,false);
const bothMissing=structuredClone(fallbackManifest);
bothMissing.provider_council_counts.ergon={status:"error"};
const bothGeo=validateWallboardProviderLgaRanking(bothMissing,fallbackGeo,{nowMs:now});
assert.equal(bothGeo.verifiedProviders.size,0);
assert.equal(bothGeo.byLga.get("TOWNSVILLE").customers,16);
assert.equal(bothGeo.byLga.get("MORETONBAY").customers,5854);
assert.throws(()=>validateWallboardProviderLgaRanking(bothMissing,null,{nowMs:now}),/Neither provider/);
assert.throws(()=>validateWallboardProviderLgaRanking(bothMissing,fallbackGeo,{nowMs:now+60*60000}),/stale/);
let wbCalls=[],wbManifest=fallbackManifest,wbFail=false;
const fetchWb=async url=>{
 wbCalls.push(url);
 if(wbFail)throw Error("offline");
 return {ok:true,json:async()=>url.endsWith("run_manifest.json")?wbManifest:fallbackGeo};
};
let wbClock=now;
const wbStore=createPublishedProviderLgaStore({now:()=>wbClock,load:()=>fetchWallboardProviderLgaRanking({fetchImpl:fetchWb,nowMs:wbClock})});
await Promise.all([wbStore.refresh(),wbStore.refresh()]);
assert.equal(wbCalls.length,2);
assert.equal(wbStore.read().snapshot.byLga.get("MORETONBAY").customers,5854);
wbClock+=15*60000;wbFail=true;await wbStore.refresh();
assert.match(powerLgaDisplay(summariseTopPowerLgas(wbStore.read())).source,/retained/);
wbClock+=17*60000;
assert.equal(wbStore.read().snapshot,null,"Original snapshot expires regardless of failed fetches");
wbManifest=manifest;wbFail=false;wbCalls=[];
const recovered=await fetchWallboardProviderLgaRanking({nowMs:now,fetchImpl:fetchWb});
assert.equal(wbCalls.length,1,"Recovered official list returns to the lightweight single-request path");
assert.equal(recovered.geographic,false);
assert.equal(recovered.byLga.get("BRISBANE").customers,33);
assert.equal(recovered.byLga.has("MORETONBAY"),false);
console.log("PASS approved wallboard mirror fallback: official priority; containment then primary LGA; cross-boundary event counted once; partial reconciliation; stale, corrupt, duplicate, unknown and inconsistent location data excluded; recovery and expiry.");
