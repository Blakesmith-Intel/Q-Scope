import assert from "node:assert/strict";
import {parseCurrentQldBoMWarningsIndex,floodIndexListing} from "../../relay/bom-warning-qld-current-index-v1.js";
import {wallboardFloodWarnings,reconcileLiveFloodIndex,validLiveFloodIndex,createFloodWarningDeck} from "../src/qscope-wallboard-flood-warning-v1.js";
const now=Date.parse("2026-12-29T12:50:00Z"),iso=n=>new Date(n).toISOString();
const source="https://www.bom.gov.au/qld/warnings.shtml";
const daintree='<li><a href="/qld/warnings/flood/daintree-river.shtml">Final Flood Warning for the Daintree and Mossman Rivers</a>,</li>';
const watch='<li><a href="/cgi-bin/wrap_fwo.pl?IDQ20900.html=">Final Flood Watch for parts of the East and West Cape York Peninsula and parts of the North Tropical Coast</a>,</li>';
const heat='<li><a href="/warning/heatwave-warning/IDQ21001">Heatwave Warning (QLD)</a>.</li>';
const page=(links,time="12:50")=>'<html><h1>Queensland Warnings Summary</h1>'+(" ".repeat(1100))+'<ul><li>Warnings current:</li>'+links+'</ul><p id="timestamp">This page was created at <strong>'+time+'</strong> on Tuesday 29 December 2026 (UTC)</p></html>';
const index=parseCurrentQldBoMWarningsIndex(page(daintree+watch+heat),{nowMs:now}).floodWarnings;
assert.equal(index.status,"verified");assert.equal(index.entries.length,2);assert(index.entries.every(x=>x.phase==="final"));assert.equal(index.entries[1].code,"IDQ20900");
const empty=(checked=now-3*3600000)=>({schema:"qscope-flood-current-v1",operational:true,checkedUtc:iso(checked),coverage:"current",rows:Object.fromEntries(Array.from({length:78},(_,i)=>["LGA "+i,[]])),products:{},listedProducts:[],errors:{}});
assert(validLiveFloodIndex(index,now));assert.equal(wallboardFloodWarnings(empty(),now).state,"unverified");
let result=wallboardFloodWarnings(empty(),now,index);assert.equal(result.state,"clear");assert.equal(result.checkedAt,now);assert.equal(result.source,"live-index");assert(!result.partial);
assert.equal(wallboardFloodWarnings(null,now,index).state,"clear");
assert.equal(parseCurrentQldBoMWarningsIndex(page(daintree,"10:50"),{nowMs:now}),null);
assert.equal(floodIndexListing('Warnings current:<li>Flood Warning for a River</li>'+heat,iso(now)).status,"partial");
assert.equal(floodIndexListing('Warnings current:<li><a href="https://example.org/flood">Final Flood Warning for a River</a></li>',iso(now)).status,"partial");
assert.equal(floodIndexListing('Warnings current: ',iso(now)).status,"partial");
assert.equal(floodIndexListing('Warnings current:'+heat,iso(now)).status,"verified");
const snapshot=empty(),issue=iso(now-4*3600000),expiry=iso(now+3600000);
const area={product:"IDQ20705",aac:"QLD_RC005",description:"Daintree River",kind:"warning",severity:"Major",scope:"issued-area-applicability",issued:issue,expiry,retained:false};
snapshot.rows["LGA 0"]=[area];snapshot.products.IDQ20705={issued:issue,edition:{kind:"warning",titles:["Major Flood Warning for the Daintree and Mossman Rivers"]},active:{x:{...area,phase:"UPD",type:"river-basin"}}};
assert.equal(wallboardFloodWarnings(snapshot,now,index).state,"clear");
let newIndex=parseCurrentQldBoMWarningsIndex(page(heat),{nowMs:now}).floodWarnings;
result=wallboardFloodWarnings(snapshot,now,newIndex);assert.equal(result.state,"active");assert(result.partial&&result.groups[0].entries[0].retained);
const generic='<li><a href="/qld/warnings/flood/daintree-river.shtml">Flood Warning for the Daintree and Mossman Rivers</a></li>';
const major='<li><a href="/qld/warnings/flood/daintree-river.shtml">Major Flood Warning for the Daintree and Mossman Rivers</a></li>';
let active=parseCurrentQldBoMWarningsIndex(page(generic+heat),{nowMs:now}).floodWarnings;
result=wallboardFloodWarnings(snapshot,now,active);assert.equal(result.total,1);assert.equal(result.groups.length,5);assert.equal(result.groups.find(g=>g.severity==="General").entries.length,1);assert(!result.partial);
active=parseCurrentQldBoMWarningsIndex(page(major+heat),{nowMs:now}).floodWarnings;
result=wallboardFloodWarnings(snapshot,now,active);assert.equal(result.total,1);assert.equal(result.groups[0].entries[0].name,"Daintree and Mossman Rivers");assert(!result.partial);
const fresh={...snapshot,checkedUtc:iso(now)};
result=wallboardFloodWarnings(fresh,now,active);assert.equal(result.total,1);assert.equal(result.groups[0].entries[0].name,"Daintree and Mossman Rivers");
result=wallboardFloodWarnings(empty(),now+25*60000,active);assert.equal(result.state,"active");assert(result.delayed&&result.partial&&result.groups[0].entries[0].retained);
const retained=reconcileLiveFloodIndex(active,{...newIndex,checkedUtc:iso(now+60000)},now+60000);assert.equal(retained.status,"partial");assert(retained.entries[0].retained);
const final=reconcileLiveFloodIndex(retained,{...index,checkedUtc:iso(now+120000)},now+120000);assert.equal(final.status,"verified");assert(final.entries.every(e=>e.phase==="final"));
assert.equal(wallboardFloodWarnings(empty(),now+120000,final).state,"clear");
const afterFinal=reconcileLiveFloodIndex(final,{...newIndex,checkedUtc:iso(now+180000)},now+180000);
assert.equal(wallboardFloodWarnings(snapshot,now+180000,afterFinal).state,"clear","older geographic active must not reappear after confirmed final leaves index");
const newer={...snapshot,products:{IDQ20705:{...snapshot.products.IDQ20705,issued:iso(now+150000)}}};
assert.equal(wallboardFloodWarnings(newer,now+180000,afterFinal).state,"active","final tombstone cannot clear a later issue");
const pairedFinal=empty(now+30*60000);pairedFinal.products.IDQ20705={issued:iso(now+20*60000),edition:{kind:"warning",phase:"FIN",titles:["Final Flood Warning for the Daintree and Mossman Rivers"]},active:{}};
assert.equal(wallboardFloodWarnings(pairedFinal,now+30*60000,active).state,"clear","later paired final also clears prior stale live headline");

// A newly listed warning must be categorised on its first parse even if the
// area snapshot is missing, stale, or still represents a different severity.
const listing=(title,url="/qld/warnings/flood/bremer-river-and-warrill-creek.shtml")=>floodIndexListing('<a href="'+url+'">'+title+'</a>',iso(now));
for(const [title,category] of [
 ["Initial Minor Flood Warning for Warrill Creek","Minor"],
 ["Initial Moderate Flood Warning for Warrill Creek","Moderate"],
 ["Initial Major Flood Warning for Warrill Creek","Major"],
 ["Initial Generalised Flood Warning for Warrill Creek","General"],
 ["Initial Flood Watch for Warrill Creek","Watch"],
 ["Minor to Moderate Flood Warning for Warrill Creek","Moderate"],
 ["Updated Moderate to Major Flood Warning for Warrill Creek","Major"],
 ["Initial Minor, Moderate, and Major Flood Warning for Warrill Creek","Major"],
 ["Initial Minor to Moderate Flood Warning for Warrill Creek","Moderate"],
 ["Initial Moderate and Major Flood Warning for Warrill Creek","Major"],
 ["Initial General Flood Warning for Warrill Creek","General"],
 ["Initial Flood Warning for Warrill Creek","General"],
 ["Flood Warning for Warrill Creek","General"]
]){
 const live=listing(title);
 assert.equal(live.status,"verified");assert.equal(live.entries[0].category,category);
 const first=wallboardFloodWarnings(empty(now),now,live);
 assert.equal(first.total,1);assert(!first.partial);
 assert.equal(first.groups.find(g=>g.severity===category).entries[0].name,"Warrill Creek");
}
// Exact Warrill Creek structure: one IDQ20809 bulletin, one basin and three
// forecast sites across several LGAs, not four independently issued warnings.
const warrill=empty(now);
const warrillTitle="Initial Minor Flood Warning for Warrill Creek";
const warrillAreas=[["QLD_RC162","Warrill Creek","river-basin"],["QLD_RS022","Warrill Creek at Kalbar","river-site"],["QLD_RS023","Warrill Creek at Harrisville","river-site"],["QLD_RS024","Warrill Creek at Amberley","river-site"]].map(([aac,description,type])=>({...area,product:"IDQ20809",aac,description,type,severity:"Minor",scope:type==="river-site"?"forecast-site":"issued-area-applicability",phase:"NEW"}));
warrill.products.IDQ20809={issued:issue,edition:{kind:"warning",titles:[warrillTitle]},active:Object.fromEntries(warrillAreas.map(a=>[a.aac,a]))};
warrill.listedProducts=["IDQ20809"];
warrill.rows["LGA 0"]=[warrillAreas[0],warrillAreas[3]];
warrill.rows["LGA 1"]=[...warrillAreas];
warrill.rows["LGA 2"]=[warrillAreas[0]];
for(const live of [null,listing(warrillTitle)]){
 const model=wallboardFloodWarnings(warrill,now,live);
 assert.equal(model.total,1);
 assert.equal(model.groups.find(g=>g.severity==="Minor").entries[0].name,"Warrill Creek");
 assert.equal(model.groups.find(g=>g.severity==="Minor").entries[0].product,"IDQ20809");
}
const withAnother=listing(warrillTitle);
withAnother.entries.push(...listing("Minor Flood Warning for Another River","/qld/warnings/flood/another.shtml").entries);
assert.equal(wallboardFloodWarnings(warrill,now,withAnother).total,2,"two independent bulletins remain two");
const earlierRelay=listing("Initial Minor Flood Warning for Warrill Creek");
earlierRelay.entries[0].category=null;
assert.equal(wallboardFloodWarnings(empty(now),now,earlierRelay).groups.find(g=>g.severity==="Minor").entries.length,1);
const newMinor=listing("Initial Minor Flood Warning for the Daintree and Mossman Rivers","/qld/warnings/flood/daintree-river.shtml");
const changed=wallboardFloodWarnings(fresh,now,newMinor);
assert.equal(changed.groups.find(g=>g.severity==="Major").entries.length,0);
assert.equal(changed.groups.find(g=>g.severity==="Minor").entries.length,1);
const finalMinor=listing("Final Minor Flood Warning for the Daintree and Mossman Rivers","/qld/warnings/flood/daintree-river.shtml");
assert(validLiveFloodIndex(finalMinor,now));assert.equal(finalMinor.entries[0].phase,"final");
assert.equal(wallboardFloodWarnings(fresh,now,finalMinor).state,"clear");
assert.equal(listing("Flood Warning for Minor Creek").entries[0].category,"General");
for(const title of ["Cancellation of the Flood Warning for Warrill Creek","Cancellation of Flood Warning for Warrill Creek","Flood Warning Cancellation for Warrill Creek","Final Generalised Flood Warning for Warrill Creek"]){
 const ended=listing(title);assert.equal(ended.status,"verified");assert.equal(ended.entries[0].phase,"final");assert(validLiveFloodIndex(ended,now));
}
const conflict=parseCurrentQldBoMWarningsIndex(page(major+daintree+heat),{nowMs:now}).floodWarnings;assert.equal(conflict.status,"partial");
assert.equal(wallboardFloodWarnings(empty(),now,conflict).state,"active");
const interstate={...snapshot,rows:{...snapshot.rows,"LGA 0":[{...area,product:"IDN36632"}]},products:{IDN36632:{edition:{kind:"warning",titles:["Major Flood Warning for the Daintree and Mossman Rivers"]},active:{x:area}}}};
assert.equal(wallboardFloodWarnings(interstate,now,index).state,"active");
assert.equal(wallboardFloodWarnings(empty(),now,{...index,checkedUtc:iso(now-3600000)}).state,"unverified");
// Reproduce the operator's screenshot: generic initial Teviot warning,
 // moderate Warrill Creek and an explicitly NSW-only Paroo warning.
const link=(title,slug)=>'<li><a href="/qld/warnings/flood/'+slug+'.shtml">'+title+'</a></li>';
const paroo=link("Minor Flood Warning for the Paroo River (NSW)","paroo");
const teviot=link("Initial Flood Warning for the Teviot Brook","teviot");
const moderate=link("Moderate Flood Warning for Warrill Creek","warrill");
const screenshotIndex=floodIndexListing(moderate+teviot+paroo,iso(now));
assert.equal(screenshotIndex.status,"verified");assert.equal(screenshotIndex.entries.length,2);
const screenshot=wallboardFloodWarnings(empty(now),now,screenshotIndex);
assert.equal(screenshot.total,2);assert.equal(screenshot.partial,false);
assert.deepEqual(screenshot.groups.map(g=>[g.severity,g.entries.length]),[["Major",0],["Moderate",1],["Minor",0],["General",1],["Watch",0]]);
assert.equal(screenshot.groups[3].entries[0].name,"Teviot Brook");
assert.equal(screenshotIndex.entries.find(e=>e.catchment==="Teviot Brook").category,"General");
assert(!JSON.stringify(screenshot).includes("Paroo"));
// Prior deployed relay/browser cache can still contain an interstate row.
// Explicit state filtering must operate independently in the browser.
const nswRow={...screenshotIndex.entries[0],title:"Minor Flood Warning for the Paroo River (NSW)",catchment:"Paroo River (NSW)",category:"Minor",url:"https://www.bom.gov.au/qld/warnings/flood/paroo.shtml",retained:true};
const oldIndex={...screenshotIndex,entries:[...screenshotIndex.entries,nswRow]};
assert.equal(wallboardFloodWarnings(empty(now),now,oldIndex).total,2);
assert.equal(reconcileLiveFloodIndex(oldIndex,screenshotIndex,now).entries.length,2);
assert.equal(wallboardFloodWarnings(empty(now),now,{...oldIndex,entries:[nswRow]}).state,"clear");
assert.equal(floodIndexListing(paroo,iso(now)).status,"verified");
assert.equal(floodIndexListing(paroo,iso(now)).entries.length,0);
for(const state of ["New South Wales","VIC","South Australia","NT","Western Australia","Tasmania","ACT"]){
 const title="Initial Major Flood Warning for Example River ("+state+")";
 assert.equal(floodIndexListing(link(title,"interstate"),iso(now)).entries.length,0);
}
for(const title of ["Initial Major Flood Warning for Border Rivers (QLD and NSW)","Minor Flood Warning for Paroo River (Queensland)","Initial Flood Watch for Queensland and New South Wales"]){
 assert.equal(floodIndexListing(link(title,"border"),iso(now)).entries.length,1);
}
// Even a mapped/retained snapshot must not reintroduce an NSW-only title.
const nswSnapshot=empty(now);
const nswArea={...area,product:"IDN36632",description:"Paroo River (NSW)",severity:"Minor",scope:"issued-area-applicability"};
nswSnapshot.rows["LGA 0"]=[nswArea];
nswSnapshot.products.IDN36632={issued:issue,edition:{kind:"warning",titles:[nswRow.title]},active:{x:nswArea}};
assert.equal(wallboardFloodWarnings(nswSnapshot,now,screenshotIndex).total,2);
assert.equal(wallboardFloodWarnings(nswSnapshot,now).total,0);
// A geographic row without the suffix still cannot override a bulletin
// explicitly limited to another state.
nswSnapshot.rows["LGA 0"]=[{...nswArea,description:"Paroo River"}];
assert.equal(wallboardFloodWarnings(nswSnapshot,now).total,0);
assert.equal(wallboardFloodWarnings(nswSnapshot,now,screenshotIndex).total,2);
const codeOnly=empty(now);
codeOnly.products.IDQ20809={issued:issue,edition:{kind:"warning",titles:[nswRow.title]},active:{x:{...nswArea,product:"IDQ20809",description:"Paroo River",phase:"UPD",type:"river-basin"}}};
assert.equal(wallboardFloodWarnings(codeOnly,now).total,0);
// Exact current generic title stays General even if forecast sites in a
// matching geographic edition carry classified levels.
const freshGeneric={...fresh,products:{IDQ20705:{...fresh.products.IDQ20705,edition:{kind:"warning",titles:["Initial Flood Warning for the Daintree and Mossman Rivers"]}}}};
const latestGeneric=listing("Initial Flood Warning for the Daintree and Mossman Rivers","/qld/warnings/flood/daintree-river.shtml");
assert.equal(wallboardFloodWarnings(freshGeneric,now,latestGeneric).groups[3].entries.length,1);
// Exercise actual deck output (layout-independent) without Chromium.
const makeNode=tag=>({tag,dataset:{},children:[],append(...c){this.children.push(...c)},replaceChildren(...c){this.children=c}});
const root=makeNode("div"),pager=makeNode("div");
const deck=createFloodWarningDeck(root,pager,{documentRef:{createElement:makeNode}});
for(const partial of [false,true]){
 deck.set({...screenshot,partial});
 const nums=root.children.map(n=>n.children[0].children[1].textContent);
 assert.deepEqual(nums,["0","1","0","1","0"]);
 assert.equal(root.children[0].children[1].textContent,partial?"No confirmed listings":"Nil reported");
}
console.log("PASS: actual final-listing forms, trusted current index, stale snapshot quiet state, explicit cancellation, no missing-product clear, active headline classification, retained new positives, conflict and cross-border safeguards");
