import assert from "node:assert/strict";
import {COUNCILS,impactKey,buildImpactReport,reportCsv} from "../src/context-layers/qscope-community-impact-v1.js";
const now=Date.parse("2026-12-05T00:00:00Z");
const iso=n=>new Date(n).toISOString();
assert.equal(COUNCILS.length,78);
assert.equal(new Set(COUNCILS.map(impactKey)).size,78);
assert.equal(impactKey("City of Gold Coast"),impactKey("Gold Coast City Council"));
assert.equal(impactKey("Wujal Wujal Aboriginal Shire Council"),impactKey("Wujal Wujal"));
const get=(report,name)=>report.rows.find(r=>r.name===name);
const missing=buildImpactReport({now});
assert.equal(get(missing,"Gold Coast").roadCount,null);
assert.equal(get(missing,"Gold Coast").customers,null);
assert.equal(get(missing,"Gold Coast").waterStatus,"not integrated");
assert.equal(get(missing,"Gold Coast").telecomStatus,"not integrated");
const road={loaded:true,at:now-60000,status:{kind:"ok"},groups:[
 {name:"Gold Coast City Council",items:[{id:"1",summary:{roadName:"A"}},{id:"1",summary:{roadName:"A"}},{id:"2",summary:{roadName:"B"}}]},
 {name:"Scenic Rim Regional Council",items:[{id:"3"}]}
]};
const live=buildImpactReport({now,road});
assert.equal(get(live,"Gold Coast").roadCount,2);
assert.equal(get(live,"Gold Coast").split.unverified,2);
assert.equal(get(live,"Brisbane").roadCount,0);
assert.equal(get(live,"Brisbane").roadStatus,"current");
const stale=buildImpactReport({now,road:{...road,at:now-31*60000}});
assert.equal(get(stale,"Gold Coast").roadCount,null);
const failed=buildImpactReport({now,road:{...road,status:{kind:"error"}}});
assert.equal(get(failed,"Gold Coast").roadStatus,"stale");
const unmatched=buildImpactReport({now,road:{...road,groups:[...road.groups,{name:"Unallocated",items:[{id:"4"}]}]}});
assert.equal(unmatched.unknownRoads,1);
assert.equal(get(unmatched,"Brisbane").roadStatus,"partial");
const v=name=>({name,sourceUpdatedUtc:iso(now-60000),sourceUrl:"https://example.com",retained:false});
const snapshot={snapshotUtc:iso(now-60000),verifiedProviders:new Map([["Energex",v("Energex")],["Ergon",v("Ergon")]]),
 byLga:new Map([["GOLDCOAST",{name:"Gold Coast",customers:120,events:new Set(["a","b"]),providers:new Map([["Energex",120]])}]])};
let power={snapshot,message:"Current"};
let report=buildImpactReport({now,road,power});
assert.equal(get(report,"Gold Coast").customers,120);
assert.equal(get(report,"Gold Coast").events,2);
assert.equal(get(report,"Brisbane").customers,0);
assert.equal(get(report,"Brisbane").powerStatus,"current");
report=buildImpactReport({now,power:{...power,snapshot:{...snapshot,verifiedProviders:new Map([["Energex",v("Energex")]])}}});
assert.equal(get(report,"Gold Coast").powerStatus,"partial");
report=buildImpactReport({now,power:{...power,snapshot:{...snapshot,snapshotUtc:iso(now-36*60000)}}});
assert.equal(get(report,"Gold Coast").customers,null);
report=buildImpactReport({now,power:{...power,message:"Source unavailable"}});
assert.equal(get(report,"Gold Coast").powerStatus,"retained");
assert.match(reportCsv(report.rows),/not integrated/);
assert.match(reportCsv([{...get(report,"Gold Coast"),name:"=1+1"}]),/"'=1\+1"/);
console.log("PASS: 78 LGA areas, duplicate closure handling, stale/partial/unavailable source states, CSV safety");
