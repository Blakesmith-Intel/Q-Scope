import assert from "node:assert/strict";
import {compileQldLgaBoundaries,allocateOutageGeometry,buildIndependentPowerLgaRanking,createIndependentPowerLgaStore,QLD_LGA_BOUNDARY_URL} from "../src/context-layers/power-outage-published-lga-v1.js";
import {summariseTopPowerLgas} from "../src/context-layers/power-outage-lga-ranking-v1.js";
import {buildImpactReport,impactKey} from "../src/context-layers/qscope-community-impact-v1.js";
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]];
const poly=(...rings)=>({type:"Polygon",coordinates:rings});
const feature=(name,code,geometry)=>({type:"Feature",properties:{lga:name,lga_code:code},geometry});
const geo={type:"FeatureCollection",features:[
 feature("Gympie Regional","1",poly(rect(0,0,10,10),rect(2,2,2,2))),
 feature("Noosa Shire","2",poly(rect(10,0,10,10))),
 feature("Brisbane City","3",{type:"MultiPolygon",coordinates:[[rect(30,0,10,10)],[rect(60,0,5,5)]]})
]};
const b=compileQldLgaBoundaries(geo,{expected:3}),pt=(x,y)=>({type:"Point",coordinates:[x,y]});
assert.throws(()=>compileQldLgaBoundaries(geo),/Incomplete/);
assert.equal(allocateOutageGeometry(pt(10,5),b).key,"GYMPIE");
assert.equal(allocateOutageGeometry(pt(3,3),b),null);
assert.equal(allocateOutageGeometry(pt(61,2),b).key,"BRISBANE");
assert.equal(allocateOutageGeometry(pt(50,50),b),null);
assert.equal(allocateOutageGeometry(poly(rect(6,4,6,4)),b).key,"GYMPIE");
assert.equal(allocateOutageGeometry({type:"MultiPolygon",coordinates:[[rect(8,5,1,1)],[rect(16,5,3,3)]]},b).key,"NOOSA");
const f=(provider,id,count,geometry,type="UNPLANNED")=>({type:"Feature",properties:{STORMTRACKER_PROVIDER:provider,EVENT_ID:id,CUSTOMERS_AFFECTED:count,TYPE:type},geometry});
const source={providers:["Energex","Ergon"],failedProviders:[],reportFeatures:[
 f("Energex","a",305,poly(rect(6,4,6,4))),f("Energex","a",305,pt(9,6)),
 f("Ergon","a",27,pt(8,6)),f("Energex","b",100,pt(11,4)),
 f("Energex","planned",9000,pt(8,5),"PLANNED"),f("Ergon","d",70,pt(31,1)),
]};
let now=Date.now();
const rank=buildIndependentPowerLgaRanking(source,b,{checkedAt:now});
assert.equal(rank.rankingComplete,true);
assert.equal(rank.byLga.get("GYMPIE").customers,332);
assert.equal(rank.byEventLga.get("Energex:a|GYMPIE"),305);
assert.equal(rank.byEventLga.get("Energex:a|NOOSA"),undefined);
assert.deepEqual(summariseTopPowerLgas({snapshot:rank}).rows.map(r=>r.count),[332,100,70]);
assert.equal([...rank.rankingParts.values()].reduce((a,p)=>a+p.customers,0),502);
const impact=buildImpactReport({power:{snapshot:rank},now,councils:["Gympie","Noosa","Brisbane"]});
assert.equal(impact.rows.find(r=>r.name==="Gympie").customers,332);
assert.equal(impact.rows.find(r=>r.name==="Noosa").customers,100);
const incomplete=buildIndependentPowerLgaRanking({...source,reportFeatures:[...source.reportFeatures,f("Ergon","e",44,null),f("Ergon","f",null,pt(8,5))]},b);
assert.equal(incomplete.unallocated,44);assert.equal(incomplete.unknownCounts,1);assert.equal(incomplete.rankingComplete,false);
assert.equal(summariseTopPowerLgas({snapshot:incomplete}).status,"partial");
const outage=buildIndependentPowerLgaRanking({...source,providers:["Energex"],failedProviders:[{provider:"Ergon"}]},b);
assert.equal(outage.byLga.get("GYMPIE").customers,305);assert.equal(outage.rankingComplete,false);
const empty=buildIndependentPowerLgaRanking({...source,reportFeatures:[]},[]);
assert.equal(empty.rankingComplete,true);assert.equal(summariseTopPowerLgas({snapshot:empty}).rows.length,0);
assert.equal(buildIndependentPowerLgaRanking({...source,reportFeatures:[],failedProviders:[{provider:"Energex points"}]},[]).rankingComplete,false);
let loads=0,bounds=0;
const store=createIndependentPowerLgaStore({now:()=>now,load:async()=>{loads++;return source},loadBoundaries:async()=>{bounds++;return b}});
await Promise.all([store.refresh(),store.refresh()]);assert.equal(loads,1);assert.equal(bounds,1);
await store.update(source,{checkedAt:now});assert.equal(bounds,1);
store.fail("offline");assert.match(store.read().message,/unavailable/);
now+=36*60000;assert.equal(store.read().snapshot,null);
assert.match(QLD_LGA_BOUNDARY_URL,/^https:\/\/spatial-gis\.information\.qld\.gov\.au\//);
console.log("Independent provider/LGA allocation: boundary, hole, multipolygon, point, cross-boundary, deduplication, reconciliation, partial, nil, freshness, shared report passed.");
