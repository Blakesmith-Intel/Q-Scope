import assert from "node:assert/strict";
import {TRANSPORT_SCHEMA,TRANSPORT_REFRESH_MS,normaliseRail,normaliseMarine,qrDate,qrCandidates,qrDetailBody,qrNoticeUrl,transportFace,transportSummary,transportEmptyMessage,createTransportStore} from "../src/context-layers/qscope-transport-model-v1.js";
import {groupTransportPoints,transportMarker} from "../src/context-layers/qscope-critical-transport-map-v1.js";
import {qrQueries,retrieveRail,retrieveMarine,relayCriticalTransport,runScheduledTransport,MAX_SCHEDULED_PROVIDER_REQUESTS} from "../../relay/qscope-critical-transport-v1.js";
import {QScopeTransportCacheV1,readTransportSchedule,CACHE_SCHEMA,HEALTH_SCHEMA,TRANSPORT_CRON,publishTransportAttempt} from "../../relay/qscope-transport-cache-v1.js";
import worker from "../../relay/worker.js";
const now=Date.parse("2026-12-31T08:45:00Z");
const pages=[{Title:"PW57 Brisbane to Longreach",qrt_StartServiceDate:"12/31/2026 12:00:00 AM",qrt_EndServiceDate:"1/1/2027 11:00:00 PM",qrt_Status:"Disrupted Service",qrt_ServiceIds:"12;#PW57 WSOB Tu Sa",ContentType:"QRT Service Disruption Event Page",FileRef:"/ServiceUpdates/Pages/PW57-test.aspx",qrt_CoachReplacement:"False",qrt_SummaryMessage:"Train cancelled"}];
const services=[{Title:"PW57 WSOB Tu Sa",qrt_ServiceLine:"2;#Spirit of the Outback",qrt_Origin:"10;#Brisbane - Roma Street",qrt_Destination:"46;#Longreach"}];
const info="Due to flooding this service has been cancelled. No alternative transport is available.";
const p=pages[0],details=new Map([[p.FileRef,info]]);
assert.equal(new Date(qrDate(p.qrt_StartServiceDate)).toISOString(),"2026-12-30T14:00:00.000Z");
assert.equal(normaliseRail(pages,services,details,now).records[0].reason,"Flooding");
const record=normaliseRail(pages,services,details,now).records[0];
assert.equal(record.location,"Brisbane - Roma Street");assert.equal(record.destination,"Longreach");
assert.deepEqual(record.coordinates,[153.019175,-27.465555]);assert.equal(record.resumption,null);
for(const [patch,detail] of [
 [{qrt_CoachReplacement:"True"},info],[{qrt_Status:"Scheduled Maintenance"},info],
 [{qrt_SummaryMessage:"Train may be cancelled"},info],[{qrt_SummaryMessage:"Train commencing from Emerald"},info],
 [{qrt_SummaryMessage:"Train cancelled"},"Train cancelled due to flooding. Coach replacement is available."],
 [{}, "Train cancelled due to flooding."],[{}, "Train cancelled due to scheduled maintenance. No alternative transport is available."],
 [{qrt_EndServiceDate:"12/29/2026 11:00:00 PM"},info]
])assert.equal(normaliseRail([{...p,...patch}],services,new Map([[p.FileRef,detail]]),now).records.length,0);
assert.equal(normaliseRail(pages,services,new Map,now).unresolved,1);
assert.equal(qrNoticeUrl("https://other.example/x"),null);
assert.match(qrDetailBody('<div id="ctl00_PlaceHolderMain_Content__ControlWrapper_RichHtmlField"><p>Due to flooding.</p></div></div></div></div>'),/Due to flooding/);
const fc=features=>({type:"FeatureCollection",features,published:"2026-12-31T08:40:00Z"});
const impact=(id,location,type,information,at="2026-12-31T08:00:00Z",coords=[145.78,-16.92])=>({type:"Feature",geometry:{type:"Point",coordinates:coords},properties:{group_id:6191,id,road_name:location,outage_type:"Waterway Safety Issue",updated_on:at,added_on:at,start_date:at,responses:[{key:"Maritime Impact type",value:type},{key:"Information",value:information}]}});
const bulletin=(title,at="2026-12-31T08:05:00Z")=>({type:"Feature",properties:{group_id:6191,title,updated:at,description:"Extreme weather event"}});
const red=impact(1,"Port of Cairns","Emergency Warning","RED ALERT – EMERGENCY WARNING – PORT CLOSED");
const yellow=impact(2,"Port of Gladstone","Advice","YELLOW ALERT – ADVICE");
const orange=impact(3,"Port of Townsville","Watch and Act","ORANGE ALERT");
const zone=impact(4,"Cairns Esplanade","Exclusion Zone","Fireworks exclusion zone");
let m=normaliseMarine(fc([red,yellow,orange,zone,{...red,geometry:{type:"Polygon",coordinates:[]}}]),fc([bulletin("Emergency Warning - Port of Cairns - port closed")]),now);
assert.equal(m.records.length,3);assert.equal(m.records.find(r=>r.location==="Cairns").closed,true);
assert.deepEqual(new Set(m.records.map(r=>r.level)),new Set(["advice","watch","emergency"]));
m=normaliseMarine(fc([red,yellow,orange,zone]),fc([bulletin("ALL CLEAR (White) - Port of Cairns")]),now);
assert.equal(m.records.length,2);assert(!m.records.some(r=>r.location==="Cairns"));
m=normaliseMarine(fc([]),fc([bulletin("Emergency Warning - Port of Cairns - port closed")]),now);
assert.equal(m.records.length,1);assert(m.records[0].coordinates);
assert.equal(normaliseMarine(fc([zone]),fc([bulletin("MARITIME EXCLUSION ZONE - fireworks - Cairns")]),now).records.length,0);
assert.deepEqual(Array.from({length:9},(_,i)=>transportFace(i)),["road","rail","marine","road","rail","marine","road","rail","marine"]);
assert.equal(transportSummary([1,2,3,4],2).remaining,2);
assert.equal(groupTransportPoints([record,{...record,id:"second"}])[0].records.length,2);
assert.match(transportMarker("marine","advice"),/^data:image\/svg/);
let fail=false,clock=now,storeMap=new Map;
const snapshot={schema:TRANSPORT_SCHEMA,kind:"rail",checkedAt:new Date(now).toISOString(),records:[record],unresolved:0};
const storage={getItem:k=>storeMap.get(k),setItem:(k,v)=>storeMap.set(k,v)};
const store=createTransportStore("rail",{storage,now:()=>clock,fetchImpl:async()=>fail?new Response("",{status:503}):Response.json(snapshot)});
assert.equal(store.state().verified,false);assert.equal((await store.refresh()).verified,true);
fail=true;assert.equal((await store.refresh()).records.length,1);assert.equal(store.state().verified,false);
assert.equal(createTransportStore("rail",{storage,now:()=>clock+3*TRANSPORT_REFRESH_MS}).state().verified,false);
assert.equal(qrQueries(now)[1].Filters[1].Values[0],"2026-12-31T00:00:00+10:00");
const fetchRail=async(url,options)=>url.includes("GetItems")?Response.json(JSON.stringify(JSON.parse(options.body).ListName==="Pages"?pages:services)):
 new Response('<div id="ctl00_PlaceHolderMain_Content__ControlWrapper_RichHtmlField"><p>'+info+'</p></div></div></div></div>');
assert.equal((await retrieveRail(fetchRail,now)).records.length,1);
const fetchMarine=async url=>Response.json(url.includes("dashOutages")?JSON.stringify(fc([red,zone])):fc([]));
assert.equal((await retrieveMarine(fetchMarine,now)).records.length,1);
// Cloudflare compatibility date 2026-10-03 predates fetch_redirect_error.
// Mimic the old runtime rejecting the unsupported option BEFORE sending HTTP.
const olderWorker=(impl)=>async(url,options)=>{
 if(options.redirect==="error")throw new TypeError("unsupported redirect mode");
 assert.equal(options.redirect,"manual");
 return impl(url,options);
};
assert.equal((await retrieveRail(olderWorker(fetchRail),now)).records.length,1);
assert.equal((await retrieveMarine(olderWorker(fetchMarine),now)).records.length,1);
await assert.rejects(retrieveRail(async(url,options)=>{
 assert.equal(options.redirect,"manual");return new Response(null,{status:302,headers:{Location:"https://example.invalid/"}});
},now),e=>e.status===302);

const url=new URL("https://example.com/qscope-critical-transport?kind=rail"), req=new Request(url);
const result=await relayCriticalTransport(req,url,"",()=>new Headers(),{fetchImpl:fetchRail,now,cache:null});
assert.equal(result.status,200);assert.equal((await result.json()).records.length,1);
const unavailable=await relayCriticalTransport(req,url,"",()=>new Headers(),{fetchImpl:async()=>new Response("",{status:503}),now,cache:null});
assert.equal(unavailable.status,503);
const unavailableBody=await unavailable.json();assert.equal(unavailableBody.sourceHealth.primary.status,503);assert.equal(unavailableBody.sourceHealth.mirror.status,503);
assert(["qr-services","qr-disruptions"].includes(unavailableBody.sourceHealth.primary.stage));
// Relay transport failure with a valid public mirror; stale mirror never asserts nil.
const mirrorFetch=async url=>url.includes("transport-data-v1")?Response.json(snapshot):new Response("",{status:503});
const fromMirror=await relayCriticalTransport(req,url,"",()=>new Headers(),{fetchImpl:mirrorFetch,now,cache:{match(){throw Error("cache unavailable");}}});
assert.equal(fromMirror.status,200);assert.equal((await fromMirror.json()).transport,"public-mirror");
const staleMirror=await relayCriticalTransport(req,url,"",()=>new Headers(),{fetchImpl:mirrorFetch,now:now+3*TRANSPORT_REFRESH_MS,cache:null});
assert.equal(staleMirror.status,503);const staleReason=await staleMirror.json();
assert.equal(staleReason.sourceHealth.primary.reason,"http-error");assert.equal(staleReason.sourceHealth.mirror.reason,"stale-snapshot");
assert.equal(staleReason.sourceHealth.mirror.checkedAt,snapshot.checkedAt);
const fallbackStore=createTransportStore("rail",{now:()=>now,fetchImpl:mirrorFetch});
assert.equal((await fallbackStore.refresh()).verified,true);
// Both direct and public-mirror success may confirm an empty result. Failure,
 // a stale snapshot, or unresolved qualifying notices must never assert nil.
for(const [kind,message] of [["rail","No current cancellations"],["marine","No current warnings"]]){
 const empty={schema:TRANSPORT_SCHEMA,kind,checkedAt:new Date(now).toISOString(),records:[],unresolved:0};
 for(const mirror of [false,true]){
  let failing=false,at=now;
  const s=createTransportStore(kind,{now:()=>at,fetchImpl:async url=>failing||mirror&&!url.includes("transport-data-v1")?new Response("",{status:503}):Response.json(empty)});
  assert.equal(transportEmptyMessage(kind,s.state()),"Current status not verified");
  assert.equal(transportEmptyMessage(kind,await s.refresh()),message);
  at+=3*TRANSPORT_REFRESH_MS;
  assert.equal(transportEmptyMessage(kind,s.state()),"Current status not verified");
  at=now;failing=true;
  assert.equal(transportEmptyMessage(kind,await s.refresh()),"Current status not verified");
 }
 const partial=createTransportStore(kind,{now:()=>now,fetchImpl:async()=>Response.json({...empty,unresolved:1})});
 assert.equal(transportEmptyMessage(kind,await partial.refresh()),"Current status not verified");
}
assert.equal(transportEmptyMessage("rail",{records:[record],verified:true,unresolved:0}),null);

// Real scheduled collector + internal Durable Object class contract, using
// in-memory SQLite-style transaction stubs (the Cloudflare worker deployment
// verifies the real storage and cron behavior independently).
const objects=new Map();
const binding={idFromName:k=>k,get(id){
 if(!objects.has(id)){
  const entries=new Map();
  const store={get:async k=>entries.get(k),put:async(k,v)=>{entries.set(k,structuredClone(v));}};
  const obj=new QScopeTransportCacheV1({storage:{...store,transaction:fn=>fn(store)}});
  objects.set(id,{fetch:(url,options)=>obj.fetch(new Request(url,options)),entries});
 }
 return objects.get(id);
}};
let clock2=now,providerCalls=0,failRail=false;
const upstream=async(url,options)=>{
 providerCalls++;
 assert.equal(options.redirect,"manual");
 if(url.includes("queenslandrailtravel.com.au")){
  if(failRail)return new Response("",{status:503});
  return fetchRail(url,options);
 }
 return fetchMarine(url,options);
};
const serviceUrl=kind=>new URL("https://example.com/qscope-critical-transport?kind="+kind);
const route=async(kind,mode="")=>{
 const u=new URL(serviceUrl(kind)+mode);
 return relayCriticalTransport(new Request(u),u,"",()=>new Headers(),{fetchImpl:upstream,now:clock2,cache:null,scheduleBinding:binding});
};
let missing=await route("rail","&scheduled=1");assert.equal(missing.status,503);assert.equal(providerCalls,0);
assert.equal((await missing.json()).reason,"not-yet-collected");
for(let cycle=0;cycle<3;cycle++){
 clock2=now+cycle*TRANSPORT_REFRESH_MS;
 const outcomes=await runScheduledTransport(binding,{fetchImpl:upstream,clock:()=>clock2,scheduledTime:clock2});
 assert(outcomes.every(x=>x.status==="verified"&&x.stored));
 const calls=providerCalls;
 for(const kind of ["rail","marine"]){
  const ordinary=await route(kind),payload=await ordinary.json();
  assert.equal(ordinary.status,200);assert.equal(payload.transport,"cloudflare-scheduled");assert.equal(payload.checkedAt,new Date(clock2).toISOString());
  const health=await route(kind,"&scheduled=1"),state=await health.json();
  assert.equal(health.status,200);assert.equal(state.schema,HEALTH_SCHEMA);assert.equal(state.history.length,cycle+1);
  assert.equal(state.scheduledFor,new Date(clock2).toISOString());
 }
 assert.equal(providerCalls,calls,"any number of healthy readers must only read the shared cache");
}
assert.equal((await readTransportSchedule(binding,"rail")).history.length,3);
// A late or duplicate run cannot overwrite the last successful timestamp.
const current=await readTransportSchedule(binding,"rail");
const oldTime=new Date(now).toISOString();
const old={schema:CACHE_SCHEMA,kind:"rail",scheduledFor:oldTime,attemptedAt:oldTime,status:"verified",snapshot:{...current.snapshot,checkedAt:oldTime,records:[]}};
assert.equal((await publishTransportAttempt(binding,"rail",old)).stored,false);
assert.equal((await readTransportSchedule(binding,"rail")).snapshot.checkedAt,current.snapshot.checkedAt);
// A source-specific outage never relabels old data as a fresh all-clear.
clock2=now+3*TRANSPORT_REFRESH_MS;failRail=true;
const results=await runScheduledTransport(binding,{fetchImpl:upstream,clock:()=>clock2,scheduledTime:clock2});
assert.deepEqual(results.map(x=>x.status),["unavailable","verified"]);
const outage=await readTransportSchedule(binding,"rail");assert.equal(outage.status,"unavailable");assert.equal(outage.snapshot.checkedAt,current.snapshot.checkedAt);
const callsBefore=providerCalls;
const unavailableHealth=await route("rail","&scheduled=1");assert.equal(unavailableHealth.status,503);const h=await unavailableHealth.json();
assert.equal(h.count,null);assert.equal(h.reason,"last-attempt-failed");assert.equal(h.history.at(-1).status,"unavailable");
assert.equal(providerCalls,callsBefore);
const ok=await route("marine");assert.equal((await ok.json()).transport,"cloudflare-scheduled");
assert.equal(providerCalls,callsBefore);
failRail=false;
// Proven recovery falls back to direct without writing a scheduled success.
const fallback=await route("rail");assert.equal((await fallback.json()).transport,"direct");
assert.equal((await readTransportSchedule(binding,"rail")).status,"unavailable");
clock2=now+6*TRANSPORT_REFRESH_MS;
const stale=await route("marine","&scheduled=1");assert.equal(stale.status,503);assert.equal((await stale.json()).reason,"stale-snapshot");
// Bound pathological disruption lists rather than exhaust the shared free
// subrequest allowance, and never replace a failed rail parse with nil.
const many=Array.from({length:60},(_,i)=>({...p,Title:"Test "+i,FileRef:"/ServiceUpdates/Pages/test-"+i+".aspx"}));
let budgetCalls=0;
const budgetFetch=async(url,opt)=>{
 budgetCalls++;
 if(url.includes("GetItems"))return Response.json(JSON.stringify(JSON.parse(opt.body).ListName==="Pages"?many:services));
 if(url.includes("queenslandrailtravel.com.au"))return new Response('<div id="ctl00_PlaceHolderMain_Content__ControlWrapper_RichHtmlField"><p>'+info+'</p></div></div></div></div>');
 return fetchMarine(url,opt);
};
const capped=await runScheduledTransport(binding,{fetchImpl:budgetFetch,clock:()=>now+7*TRANSPORT_REFRESH_MS,scheduledTime:now+7*TRANSPORT_REFRESH_MS});
assert(budgetCalls<=MAX_SCHEDULED_PROVIDER_REQUESTS);assert.equal(capped[0].status,"unavailable");assert.equal(capped[1].status,"verified");assert(capped.every(r=>r.stored));
// Cron handler wiring and fixed scope. All source calls are safely rejected
// here by the fixture, so no genuine requests are sent by this test.
const oldGlobalFetch=globalThis.fetch;let awaited;
try{
 globalThis.fetch=async()=>new Response("",{status:503});
 worker.scheduled({cron:TRANSPORT_CRON,scheduledTime:Date.now()},{QSCOPE_TRANSPORT_CACHE:binding},{waitUntil:p=>{awaited=p;}});
 await assert.rejects(awaited,/scheduled transport providers unavailable/);
 const prior=await readTransportSchedule(binding,"marine");
 assert.equal(prior.status,"unavailable");
 worker.scheduled({cron:"* * * * *",scheduledTime:Date.now()},{QSCOPE_TRANSPORT_CACHE:binding},{waitUntil:p=>{awaited=p;}});
 await assert.rejects(awaited,/Unexpected transport schedule/);
}finally{globalThis.fetch=oldGlobalFetch;}
console.log("PASS: three autonomous-cycle fixtures, globally shared reads, source-specific outage, stale/duplicate rejection, fallback, read-only audit, cron handler and bounded subrequests");
console.log("Critical transport: explicit cancellation, alternatives, expiry, source health, AWS levels, all-clear, dedupe, map points, cache and shared rotation passed");
