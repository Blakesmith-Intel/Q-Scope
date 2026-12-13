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
