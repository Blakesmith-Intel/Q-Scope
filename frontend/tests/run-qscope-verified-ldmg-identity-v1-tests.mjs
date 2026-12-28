import assert from "node:assert/strict";
import {LDMG_IDENTITY_REGISTER,mappedLdmgNames,projectLdmgActivation} from "../src/context-layers/qscope-ldmg-identity-v1.js";
import {parseActivationResponse,activationDisplayGroups,activationPanelMessage,activationRequest} from "../src/qscope-sdcc-activation-v1.js";
import {warningProductAffectedGroups,selectVisibleOfficialBoMGeometry} from "../src/context-layers/bom-warning-operational-v1.js";
import {cycloneAreaGroups} from "../src/qscope-cyclone-operational-v1.js";
import {wallboardWarningDetails,staticCycloneWarning,staticWeatherWarning} from "../src/qscope-wallboard-warning-details-v1.js";
import {boundaryIntersectionRequest,enrichWarningBoundaries} from "../../relay/bom-warning-polygons-v1.js";
const now=Date.parse("2026-12-28T09:00:00Z"),expiresUtc="2026-12-28T12:00:00Z";
assert.equal(LDMG_IDENTITY_REGISTER.length,78);
assert.equal(new Set(LDMG_IDENTITY_REGISTER.map(r=>r.code)).size,78);
assert.equal(new Set(LDMG_IDENTITY_REGISTER.map(r=>r.identity)).size,77);
assert.deepEqual(LDMG_IDENTITY_REGISTER.filter(r=>r.jointName).map(r=>r.code),["6950","6960"]);
assert.equal(LDMG_IDENTITY_REGISTER.find(r=>r.code==="7300").jointName,null);
for(const r of LDMG_IDENTITY_REGISTER){
 assert.deepEqual(mappedLdmgNames([r.boundaryName]),[r.jointName??r.boundaryName]);
 assert.deepEqual(mappedLdmgNames([r.activationName]),[r.jointName??r.activationName]);
}
assert.deepEqual(mappedLdmgNames(["Torres Shire","Torres Strait Island Regional","Weipa Town","Cook Shire","Northern Peninsula Area Regional"]),["Torres Strait","Weipa Town","Cook Shire","Northern Peninsula Area Regional"]);
assert.deepEqual(mappedLdmgNames(["Torres Strait","Torres Shire","Torres Strait Island Regional"]),["Torres Strait"]);
assert.deepEqual(mappedLdmgNames(["Torres Strait Unknown","Unknown New LGA"]),["Torres Strait Unknown","Unknown New LGA"]);
const payload={features:LDMG_IDENTITY_REGISTER.map(r=>({attributes:{LGA_CODE:+r.code,LGA_NAME:r.activationName,Status:r.jointName?"Stand Up":r.code==="7300"?"Alert":"Not Activated"}}))};
const raw=parseActivationResponse("ldmg",payload,{checkedAt:now}),snapshot={...raw,mode:"primary"};
const before=JSON.stringify(snapshot),p=projectLdmgActivation(snapshot);
assert.equal(JSON.stringify(snapshot),before);assert.equal(raw.total,78);assert.equal(raw.rows.length,3);
assert.equal(p.snapshot.total,77);assert.deepEqual(p.issues,[]);
const groups=activationDisplayGroups(p.snapshot);
assert.equal(groups[0].stage,"Stand Up");assert.equal(groups[0].records.length,1);
assert.equal(groups[0].records[0].name,"Torres Strait");assert.equal(groups[0].records[0].members.length,2);
assert.deepEqual(groups[0].records[0].members.map(x=>x.key),["6950","6960"]);
assert.equal(groups[1].records[0].name,"WEIPA TOWN");assert.match(activationPanelMessage(p.snapshot),/77 groups checked/);
assert.equal(new URL(activationRequest("ldmg")).searchParams.get("returnGeometry"),"false");
const change=(fn)=>({...snapshot,records:fn(snapshot.records.map(r=>({...r})))});
for(const modified of [change(rs=>rs.map(r=>r.key==="6960"?{...r,status:"Alert"}:r)),change(rs=>rs.filter(r=>r.key!=="6960")),change(rs=>rs.map(r=>r.key==="6960"?{...r,verifiedAt:now-1}:r)),change(rs=>rs.map(r=>r.key==="6960"?{...r,key:"9999"}:r)),change(rs=>rs.map(r=>r.key==="6960"?{...r,status:"Not Activated"}:r))]){
 const view=projectLdmgActivation(modified);
 assert.equal(view.issues.length,1);assert.equal(view.issues[0].name,"Torres Strait");
 assert(!view.snapshot.rows.some(r=>r.name==="Torres Strait"||r.name==="TORRES"||r.name==="TORRES STRAIT ISLAND"));
}
let retained=projectLdmgActivation({...snapshot,mode:"retained"});assert.equal(activationDisplayGroups(retained.snapshot)[0].batches[0].stale,true);
const fallback=projectLdmgActivation(change(rs=>rs.map(r=>r.name.startsWith("TORRES")?{...r,key:undefined,source:"Council",sourceType:"Council",sourceUrl:"https://tsirc.qld.gov.au/"}:r)));
assert.equal(fallback.issues.length,0);assert.equal(fallback.snapshot.rows.find(r=>r.name==="Torres Strait").members.length,2);
const allDown=projectLdmgActivation(change(rs=>rs.map(r=>({...r,status:"Not Activated"}))));assert.equal(allDown.snapshot.rows.length,0);assert.equal(allDown.issues.length,0);
// Verify exact source geometry and untouched LGA/DDMG intersections. Use a
// synthetic polygon in the unit test, not an invented operational warning.
const geometry={type:"Polygon",coordinates:[[[142,-10],[143,-10],[143,-11],[142,-10]]]};
const rawLgas=["Torres Shire","Torres Strait Island Regional","Cook Shire"];
const w=await enrichWarningBoundaries({geometry,productCode:"IDQ21033",official:true,expiresUtc,polygonProductCodes:["IDQ65654"]},{fetchImpl:async(url,opts)=>{
 const form=new URLSearchParams(opts.body);assert.equal(form.get("spatialRel"),"esriSpatialRelIntersects");assert.equal(form.get("returnGeometry"),"false");assert.deepEqual(JSON.parse(form.get("geometry")).rings,geometry.coordinates);
 return {ok:true,json:async()=>({features:url.includes("/240/")?[{attributes:{District:"CAIRNS"}}]:rawLgas.map(lga=>({attributes:{lga}}))})};
}});
assert.equal(w.geometry,geometry);assert.deepEqual(w.lgas,["Cook Shire","Torres Shire","Torres Strait Island Regional"]);assert.deepEqual(w.ldmgs,w.lgas);
const saved=JSON.stringify(w);
for(const code of ["IDQ21033","IDQ21035","IDQ21037","IDQ21038"]){
 const feature={...w,productCode:code},report=warningProductAffectedGroups([feature],code);
 assert.deepEqual(report.ldmgs,["Cook Shire","Torres Strait"]);assert.deepEqual(report.ddmgs,["CAIRNS"]);
 const details=wallboardWarningDetails(code,{status:"active"},[feature],{now});assert.deepEqual(details.lg,["Cook Shire","Torres Strait"]);
 const display=staticWeatherWarning(code,"Fixture",{status:"active"},[feature],{now});assert.deepEqual(display.groups.find(g=>g.label==="LDMG").names,["Cook Shire","Torres Strait"]);
 assert.equal(feature.geometry,geometry);
}
assert.equal(selectVisibleOfficialBoMGeometry([w],[],"all")[0],w);assert.equal(JSON.stringify(w),saved);
// Only one constituent intersects: report its joint group, not the other LGA.
const single={...w,ldmgs:["Torres Shire"],lgas:["Torres Shire"]};assert.deepEqual(warningProductAffectedGroups([single]).ldmgs,["Torres Strait"]);assert.deepEqual(single.lgas,["Torres Shire"]);
const req=boundaryIntersectionRequest(geometry,"test","lga");assert.equal(new URLSearchParams(req.form).get("spatialRel"),"esriSpatialRelIntersects");
const advice={productId:"IDQ20023",warningAreaStatus:"verified",warningZone:"Fixture",watchZone:"Fixture",warningAreas:[{...single,role:"warning_area",geometrySource:"advice-wkt"},{...w,role:"watch_area",geometrySource:"advice-wkt",ldmgs:["Weipa Town","Torres Strait Island Regional"]},{...w,role:"uncertainty_area",geometrySource:"advice-wkt",ldmgs:["Cairns Regional"]}]};
const cycloneBefore=JSON.stringify(advice),areas=cycloneAreaGroups(advice,{nowMs:now});
assert.deepEqual(areas.warning_area.ldmgs,["Torres Strait"]);assert.deepEqual(areas.watch_area.ldmgs,["Torres Strait","Weipa Town"]);
assert.deepEqual(areas.warning_area.ddmgs,["CAIRNS"]);assert.equal(areas.warning_area.ldmgStatus,"verified");assert.equal(JSON.stringify(advice),cycloneBefore);
assert.deepEqual(staticCycloneWarning({advice,areaGroups:areas}).groups.find(g=>g.label==="Watch LDMG").names,["Torres Strait","Weipa Town"]);
let partial=cycloneAreaGroups({...advice,warningAreas:[...advice.warningAreas,{...single,role:"warning_area",geometrySource:"advice-wkt",ldmgStatus:"unavailable",ldmgs:[]}]},{nowMs:now});assert.equal(partial.warning_area.ldmgStatus,"partial");
console.log("PASS 78 exact source identities, one verified joint group, no guessed postures, preserved LGA/DDMG arrays and exact warning geometry/sliver queries across all products and separate cyclone roles");
