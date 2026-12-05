import assert from "node:assert/strict";
const moduleUrl=process.argv.includes("--packaged")?new URL("../../_site/src/context-layers/qscope-community-impact-v1.js?v=20261205-community-impact-v16",import.meta.url):new URL("../src/context-layers/qscope-community-impact-v1.js",import.meta.url);
// Reproduce the deployment wallboard DOM stub: even bogus placeholder nodes
// must never be touched during a shared dependency import.
let domReads=0;
globalThis.document={hidden:true,createElement(){throw Error("Unexpected interactive element creation");},addEventListener(){throw Error("Unexpected interactive DOM listener");},getElementById(){domReads++;return {};}};
const {COUNCILS,impactKey,buildImpactReport,reportCsv,mountCommunityImpactReport,applicablePowerProviders,metric,coverageNotice,sortImpactRows}=await import(moduleUrl.href);
assert.equal(domReads,0,"Shared import must not access the DOM");
assert.equal(mountCommunityImpactReport(),false,"Wallboard placeholders must not mount report controls");
let listeners=0;
const nodes=new Map();
for(const id of ["qscopeCommunityImpactReport","openQscopeCommunityImpactReport","qscopeImpactLga","qscopeImpactSearch","qscopeImpactSort","qscopeImpactRows","qscopeImpactDetail","qscopeImpactStatus","closeQscopeCommunityImpactReport","qscopeImpactExport"]){nodes.set(id,{dataset:{},children:[],append(...xs){this.children.push(...xs);},addEventListener(){listeners++;}});}
const dialog=nodes.get("qscopeCommunityImpactReport");dialog.showModal=()=>{};dialog.close=()=>{};
globalThis.document={getElementById:id=>nodes.get(id)??null,createElement:()=>({})};
assert.equal(mountCommunityImpactReport(),true);
assert.equal(nodes.get("qscopeImpactLga").children.length,78);
assert.equal(listeners,7,"Exactly one explicit map listener set");
assert.equal(mountCommunityImpactReport(),true);
assert.equal(listeners,7,"Explicit mount is idempotent");
assert.equal(nodes.get("qscopeImpactLga").children.length,78);
delete globalThis.document;
assert.equal(mountCommunityImpactReport(),false);
console.log("PASS shared import has no UI side effects; wallboard placeholders rejected; explicit map mount idempotent");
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
assert.equal(get(missing,"Gold Coast").waterStatus,"Nil reported");
assert.equal(get(missing,"Gold Coast").floodStatus,"Data unavailable");
assert.equal(get(missing,"Gold Coast").floodRank,null);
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
assert.equal(get(report,"Gold Coast").powerStatus,"current");
assert.equal(get(report,"McKinlay").customers,null);
assert.equal(get(report,"McKinlay").powerStatus,"unavailable");
report=buildImpactReport({now,power:{...power,snapshot:{...snapshot,snapshotUtc:iso(now-36*60000)}}});
assert.equal(get(report,"Gold Coast").customers,null);
report=buildImpactReport({now,power:{...power,message:"Source unavailable"}});
assert.equal(get(report,"Gold Coast").powerStatus,"retained");
assert.match(reportCsv(report.rows),/Flood warning/);
assert.doesNotMatch(reportCsv(report.rows),/Telecommunications/);
assert.match(reportCsv([{...get(report,"Gold Coast"),name:"=1+1"}]),/"'=1\+1"/);
console.log("PASS: 78 LGA areas, duplicate closure handling, stale/partial/unavailable source states, CSV safety");

assert.deepEqual(applicablePowerProviders("McKinlay"),["Ergon"]);
assert.deepEqual(applicablePowerProviders("Gold Coast"),["Energex"]);
assert.deepEqual(applicablePowerProviders("Gympie"),["Energex","Ergon"]);
assert.deepEqual(applicablePowerProviders("Goondiwindi"),["Ergon","Essential Energy"]);
assert.deepEqual(applicablePowerProviders("Weipa"),[]);
assert.deepEqual(applicablePowerProviders("McKinlay",["Energex"]),["Ergon","Energex"],"Never hide a verified allocation");
const mixed={...snapshot,verifiedProviders:new Map([["Energex",{...v("Energex"),retained:true}],["Ergon",v("Ergon")]]),
 byLga:new Map([["MCKINLAY",{name:"McKinlay",customers:22,events:new Set(["Ergon:a"]),providers:new Map([["Ergon",22]])}]])};
const screenshot=buildImpactReport({now,road,power:{snapshot:mixed,message:"Current"}});
const m=get(screenshot,"McKinlay");
assert.equal(m.customers,22);assert.equal(m.events,1);assert.equal(m.powerStatus,"current");
assert.deepEqual(m.powerProviders.map(p=>p.name),["Ergon"]);
assert.equal(get(screenshot,"Gold Coast").powerStatus,"retained");
assert.equal(get(screenshot,"Goondiwindi").powerProviders.find(p=>p.name==="Essential Energy").count,null);
assert.equal(get(screenshot,"Goondiwindi").customers,null);
assert.equal(metric(22,"retained"),"22");assert.equal(metric(0,"partial"),"0");assert.equal(metric(null),"Unavailable");
assert.match(coverageNotice(screenshot),/Data notice:/);
console.log("PASS LGA-specific provider coverage, McKinlay screenshot regression, split areas, clean metrics and truthful missing coverage");

const item=(id,provider,count,geometry="Polygon")=>({id,summary:{provider,type:"UNPLANNED",customersAffected:count},feature:{geometry:{type:geometry},properties:{CUSTOMERS_AFFECTED:count}}});
const a=item("ergon:1","Ergon",22),b=item("energex:2","Energex",15),cross=item("ergon:3","Ergon",813),essential=item("essential:4","Essential Energy",7);
const layer={loaded:true,status:{kind:"ok",loadedAt:now-60000,providers:["Energex","Ergon","Essential Energy"],failedProviders:[]},groups:[
 {name:"McKinlay",items:[a,a]},{name:"Gold Coast",items:[b]},{name:"South Burnett",items:[cross]},{name:"North Burnett",items:[cross]},{name:"Goondiwindi",items:[essential]}],unlocated:[]};
const fallback=buildImpactReport({now,powerMap:layer});
assert.equal(get(fallback,"McKinlay").customers,22);assert.equal(get(fallback,"McKinlay").events,1);
assert.equal(get(fallback,"Gold Coast").customers,15);assert.equal(get(fallback,"Brisbane").customers,0);
assert.equal(get(fallback,"South Burnett").customers,null);assert.equal(get(fallback,"North Burnett").customers,null);
assert.equal(get(fallback,"South Burnett").events,1);assert.equal(get(fallback,"Goondiwindi").customers,7);
assert.equal(get(fallback,"Goondiwindi").powerProviders.find(p=>p.name==="Essential Energy").basis,"mapped");
assert.match(coverageNotice(fallback),/existing provider outage records/);
const preferred=buildImpactReport({now,power:{snapshot,message:"Current"},powerMap:layer});
assert.equal(get(preferred,"Gold Coast").customers,120,"Published provider total overrides mapped event, never added");
assert.equal(get(preferred,"McKinlay").customers,0,"Published provider's complete council snapshot takes priority");
assert.equal(get(preferred,"Goondiwindi").customers,7,"Essential Energy still uses mapped source");
const partial=buildImpactReport({now,powerMap:{...layer,status:{...layer.status,failedProviders:[{provider:"Energex point"}]}}});
assert.equal(get(partial,"Gold Coast").customers,15);
assert.equal(get(partial,"Brisbane").customers,null,"Failed layer cannot establish a zero");
const unlocated=buildImpactReport({now,powerMap:{...layer,unlocated:[item("ergon:missing","Ergon",50)]}});
assert.equal(get(unlocated,"McKinlay").customers,22);assert.equal(get(unlocated,"Cairns").customers,null);
const point=buildImpactReport({now,powerMap:{...layer,groups:[{name:"Gold Coast",items:[item("energex:p","Energex",9,"Point")]}]}});
assert.equal(get(point,"Gold Coast").customers,null);assert.equal(get(point,"Gold Coast").events,1);
const missingCount=buildImpactReport({now,powerMap:{...layer,groups:[{name:"Gold Coast",items:[item("energex:x","Energex",null)]}]}});
assert.equal(get(missingCount,"Gold Coast").customers,null);
assert.equal(get(buildImpactReport({now,powerMap:{...layer,status:{...layer.status,loadedAt:now-61*60000}}}),"McKinlay").customers,null);
console.log("PASS map-only fallback, exact-source precedence, no double allocation, Essential Energy, incomplete feed, point-only and expired records");

const partialPublished={...snapshot,verifiedProviders:new Map([["Ergon",{...v("Ergon"),partial:true,unmatchedEventIds:["NEW65"],unallocatedCustomers:65}]]),byLga:new Map([
 ["CARPENTARIA",{name:"Carpentaria",customers:11,events:new Set(["Ergon:OLD"]),providers:new Map([["Ergon",11]])}],
 ["BURKE",{name:"Burke",customers:6,events:new Set(["Ergon:OLD"]),providers:new Map([["Ergon",6]])}],
 ["TORRESSTRAITISLAND",{name:"Torres Strait Island",customers:34,events:new Set(["Ergon:ISLAND"]),providers:new Map([["Ergon",34]])}]
])};
const partialWebsite=buildImpactReport({now,power:{snapshot:partialPublished,message:"Partial official council source"},powerMap:{...layer,groups:[{name:"Carpentaria",items:[item("ergon:OLD","Ergon",17)]},{name:"Burke",items:[item("ergon:OLD","Ergon",17)]},{name:"McKinlay",items:[item("ergon:NEW65","Ergon",65)]}]}});
assert.equal(get(partialWebsite,"Carpentaria").customers,11);
assert.equal(get(partialWebsite,"Burke").customers,6);
assert.equal(get(partialWebsite,"Torres Strait Island").customers,34);
assert.equal(get(partialWebsite,"McKinlay").customers,65);
assert.equal(get(partialWebsite,"Cairns").customers,null);
console.log("PASS website allocation precedence during incomplete provider update; unmatched-only fallback; no artificial zeros");

const waterData={schema:"qscope-water-current-v1",operational:true,checkedUtc:iso(now-60000),sources:{
 sunwater:{lga:"Burdekin",scope:"quality",status:"ok",checkedUtc:iso(now-60000),events:[{id:"clare",kind:"boil_water",location:"Clare township",url:"https://www.sunwater.com.au/2026/12/03/boil-water-alert-clare-township-6/"}]},
 tablelands:{lga:"Tablelands",scope:"quality",status:"ok",checkedUtc:iso(now-60000),events:[{id:"ravenshoe",kind:"boil_water",location:"Specified properties, Ravenshoe water supply scheme",url:"https://www.trc.qld.gov.au/services-and-facilities/water/bwn/"}]}}};
const waterReport=buildImpactReport({now,water:waterData});
assert.equal(get(waterReport,"Burdekin").waterStatus,"1 drinking-water advisory");
assert.equal(get(waterReport,"Tablelands").waterImpact.quality.events[0].title,"Boil water notice");
assert.equal(get(waterReport,"Burdekin").waterImpact.supply.label,"Nil reported");
assert.equal(get(waterReport,"Gold Coast").waterStatus,"Nil reported");
assert.match(reportCsv(waterReport.rows),/1 drinking-water advisory/);
assert.equal(get(buildImpactReport({now:now+61*60000,water:waterData}),"Burdekin").waterStatus,"1 drinking-water advisory · last verified");
assert.equal(get(buildImpactReport({now:now+61*60000,water:waterData}),"Burdekin").waterImpact.quality.checkedAt,waterData.sources.sunwater.checkedUtc);
const retainedWater=structuredClone(waterData);retainedWater.sources.sunwater.status="retained";
assert.match(get(buildImpactReport({now,water:retainedWater}),"Burdekin").waterStatus,/last verified/);
assert.match(coverageNotice(buildImpactReport({now,water:retainedWater})),/water advisories retained/);
assert.match(get(buildImpactReport({now,water:{...waterData,refreshFailed:true}}),"Burdekin").waterStatus,/last verified/);
const lifted=structuredClone(waterData);lifted.sources.sunwater.events=[];
assert.equal(get(buildImpactReport({now,water:lifted}),"Burdekin").waterStatus,"Nil reported");
console.log("PASS limited operational water notice presentation, independent scope and expiry");

const sortedWater=sortImpactRows(waterReport.rows,"water");
assert.deepEqual(sortedWater.slice(0,2).map(r=>r.name),["Burdekin","Tablelands"]);
const agedWater=buildImpactReport({now:now+61*60000,water:waterData});
assert.deepEqual(sortImpactRows(agedWater.rows,"water").slice(0,2).map(r=>r.name),["Burdekin","Tablelands"]);
assert.equal(get(buildImpactReport({now:now+61*60000,water:lifted}),"Burdekin").waterStatus,"Data unavailable");
assert.deepEqual(sortImpactRows(waterReport.rows,"flood").map(r=>r.name),sortImpactRows(waterReport.rows,"name").map(r=>r.name));
const sample=[
 {name:"Zulu",floodRank:null,waterImpact:{supply:{events:[],label:"Data unavailable"},quality:{events:[],label:"Nil reported"}}},
 {name:"Beta",floodRank:2,waterImpact:{supply:{events:[{}]},quality:{events:[{},{}]}}},
 {name:"Alpha",floodRank:2,waterImpact:{supply:{events:[{}]},quality:{events:[{}]}}},
 {name:"Gamma",floodRank:0,waterImpact:{supply:{events:[]},quality:{events:[]}}},
];
assert.deepEqual(sortImpactRows(sample,"water").map(r=>r.name),["Beta","Alpha","Gamma","Zulu"]);
assert.deepEqual(sortImpactRows(sample,"flood").map(r=>r.name),["Alpha","Beta","Gamma","Zulu"]);
assert.equal(sample[0].name,"Zulu","Sort must not mutate source rows");
assert.match(reportCsv(sortedWater).split("\r\n")[1],/^"Burdekin"/);
console.log("PASS water and flood warning sort, ties, unavailable data and CSV order");

const floodSnapshot={schema:"qscope-flood-current-v1",operational:true,checkedUtc:iso(now-60000),coverage:"current",rows:{"Bulloo":[{product:"IDQ20855",aac:"QLD_RC126",description:"Bulloo River downstream of Quilpie",severity:"Moderate",kind:"warning",scope:"issued-area-applicability",issued:iso(now-60000),expiry:iso(now+3600000),retained:false}],"Gold Coast":[]}};
const floodReport=buildImpactReport({now,flood:floodSnapshot});
assert.equal(get(floodReport,"Bulloo").floodRank,4);
assert.equal(get(floodReport,"Bulloo").floodStatus,"Moderate");
assert.equal(get(floodReport,"Gold Coast").floodStatus,"Nil reported");
const partialFlood=buildImpactReport({now,flood:{...floodSnapshot,coverage:"partial",errors:{},unresolved:[{product:"IDN36632",aac:"NSW_RS142",status:"unresolved-site"}]}});
assert.equal(get(partialFlood,"Gold Coast").floodStatus,"Nil reported");
assert.equal(get(partialFlood,"Gold Coast").floodRank,0);
assert.equal(get(partialFlood,"Bulloo").floodStatus,"Moderate");
assert.equal(get(partialFlood,"Bulloo").floodRank,4);
assert.match(coverageNotice(partialFlood),/flood warning coverage incomplete/);
assert.equal(get(buildImpactReport({now,flood:{...floodSnapshot,coverage:"partial",errors:{ftp:"Failed"}}}),"Gold Coast").floodStatus,"Data unavailable");
assert.equal(get(buildImpactReport({now,flood:{...floodSnapshot,coverage:"partial",refreshFailed:true}}),"Gold Coast").floodStatus,"Nil at last check");
assert.equal(get(buildImpactReport({now:now+61*60000,flood:floodSnapshot}),"Gold Coast").floodStatus,"Nil at last check");
assert.equal(get(buildImpactReport({now:now+61*60000,flood:floodSnapshot}),"Bulloo").floodRank,4);
assert.equal(get(buildImpactReport({now:now+3*86400000,flood:floodSnapshot}),"Bulloo").floodStatus,"Moderate · last reported");
assert.equal(get(buildImpactReport({now,flood:{...floodSnapshot,refreshFailed:true}}),"Bulloo").floodStatus,"Moderate · last reported");
assert.equal(get(buildImpactReport({now,flood:{...floodSnapshot,rows:{"Bulloo":[],"Gold Coast":[]}}}),"Bulloo").floodStatus,"Nil reported");
assert.match(reportCsv(floodReport.rows),/Moderate/);
console.log("PASS shared flood snapshot, stale/partial guard, severity and CSV");
