import assert from "node:assert/strict";
import {TRANSPORT_SCHEMA,TRANSPORT_REFRESH_MS,normaliseRail,normaliseMarine,qrDate,qrCandidates,qrDetailBody,qrNoticeUrl,transportFace,transportSummary,transportEmptyMessage,createTransportStore} from "../src/context-layers/qscope-transport-model-v1.js";
import {groupTransportPoints,transportMarker} from "../src/context-layers/qscope-critical-transport-map-v1.js";
import {qrQueries,retrieveRail,retrieveMarine,relayCriticalTransport} from "../../relay/qscope-critical-transport-v1.js";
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
console.log("Critical transport: explicit cancellation, alternatives, expiry, source health, AWS levels, all-clear, dedupe, map points, cache and shared rotation passed");
