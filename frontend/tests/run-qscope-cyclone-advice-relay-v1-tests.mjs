import assert from "node:assert/strict";
import {decodeWarningAreaWkt,decodeBoMCycloneAdvice,decodeBoMCycloneTrackMap,currentCycloneSnapshot,relayCycloneAdvice} from "../../relay/qscope-cyclone-advice-v1.js";
import {validateLiveCycloneSnapshot,cycloneSystemRows,cycloneAreaGroups,renderCycloneSystemCard,cycloneTrackEdition,reconcileCycloneProducts} from "../src/qscope-cyclone-operational-v1.js";
import {planMetEyeCycloneTiles,createCycloneMetEyeOverlay} from "../src/qscope-cyclone-meteye-v1.js";
import {metEyeSourceUrl,relayCycloneMetEye} from "../../relay/qscope-cyclone-meteye-v1.js";
const nowMs=Date.parse("2026-12-25T10:00:00Z"),code="IDQ20023";
const bare=`<?xml version="1.0" encoding="UTF-8"?>
<product><amoc><identifier>IDQ20023</identifier><status>O</status><source><sender>Bureau of Meteorology</sender></source><issue-time-utc>2026-12-25T09:00:00Z</issue-time-utc><expiry-time>2026-12-25T15:00:00Z</expiry-time><incident-id>AU_TEST_04U</incident-id></amoc>
<warning><warning-info><text type="warning_title">Tropical Cyclone Advice</text><text type="warning_next_issue">Next issue later</text></warning-info><area type="region"><forecast-period><text type="disturbance_id">AU_TEST_04U</text><text type="dist_type">Tropical Low</text><text type="headline">Synthetic watch &amp; test</text><text type="advice_number">1</text><text type="warning_zones">None</text><text type="watch_zones">Synthetic coast</text><text type="cancellation_zones">None</text><text type="details"><p>Intensity: Synthetic</p><p>Location: test</p><p>Movement: test</p></text><text type="impact_body"><p>Wind</p><p>Rain</p></text><text type="community_alert"><p>Test action</p></text></forecast-period></area></warning></product>`;
const wkt="MULTIPOLYGON (((145 -16, 146 -16, 146 -15, 145 -16)))";
const hazard=(urgency,wkt)=>'<hazard type="TCW" urgency="'+urgency+'" phase="NEW" severity="TCLOW" start-time-utc="2026-12-25T09:00:00Z" end-time-utc="2026-12-25T15:00:00Z"><text type="warning_area_polygons">'+wkt+'</text></hazard>';
const example=bare.replace("</area>",hazard("WARN","POLYGON EMPTY")+hazard("WATCH",wkt)+"</area>");
assert.equal(decodeWarningAreaWkt("POLYGON EMPTY"),null);
assert.deepEqual(decodeWarningAreaWkt(wkt),{type:"MultiPolygon",coordinates:[[[[145,-16],[146,-16],[146,-15],[145,-16]]]]});
for(const bad of ["POLYGON ((145 -15,146 -15,146 -16,145 -17))","POLYGON ((-16 145, -15 145,-14 145,-16 145))","POLYGON EMPTY trailing","LINESTRING (145 -16,146 -16)"])assert.throws(()=>decodeWarningAreaWkt(bad));
const bytes=xml=>new TextEncoder().encode(xml);
const active={verified:true,cycloneWarnings:{status:"active",headlines:[{headline:"Tropical Cyclone Advice",url:"https://www.bom.gov.au/cgi-bin/wrap_fwo.pl?IDQ20023.html"}],trackMaps:[{headline:"Map",url:"https://www.bom.gov.au/products/IDQ65002.shtml"}]}};
const mapXml=example.replace("IDQ20023","IDQ65002").replace("Tropical Cyclone Advice</text>","Tropical Cyclone Forecast Track Map</text>").replace("</forecast-period>",[
  '<element type="issue_time">2026-12-25T19:00:00+10:00</element>',
  ...[0,6].flatMap(h=>Object.entries({date:h===0?"2026-12-25T18:00:00+10:00":"2026-12-26T00:00:00+10:00",category_name:h?"1":"tropical low",latitude:"11.3S",longitude:h?"141.2E":"140.4E",position_acc_km:"55"}).map(([k,v])=>'<element type="'+k+'_plus'+h+'">'+v+'</element>')),
  "</forecast-period>"].join(""));
let calls=0,boundaryCalls=0;
const boundary=async (url,opts)=>{
 boundaryCalls++;
 assert(url.startsWith("https://spatial-gis.information.qld.gov.au/arcgis/rest/services/Boundaries/"));
 assert.equal(opts.method,"POST");
 const params=new URLSearchParams(opts.body),geometry=JSON.parse(params.get("geometry"));
 assert.equal(params.get("spatialRel"),"esriSpatialRelIntersects");
 assert.equal(params.get("returnGeometry"),"false");
 assert.equal(params.get("inSR"),"4326");
 assert.deepEqual(geometry.spatialReference,{wkid:4326});
 assert(!/(?:minArea|minIntersection|percentThreshold|maxAllowableOffset)/i.test(opts.body));
 // Longitudes identify the synthetic areas. The real join uses every ring
 // and includes every intersecting boundary, without a size cutoff.
 const warning=Math.min(...geometry.rings[0].map(p=>p[0]))>=146;
 const ddmg=url.includes("/240/");
 const names=warning?(ddmg?["Mackay"]:["Whitsunday","Mackay","Mackay"]):(ddmg?["Cairns"]:["Douglas","Cairns"]);
 assert.equal(params.get("outFields"),ddmg?"District":"lga");
 return Response.json({features:names.map(n=>({attributes:{[ddmg?"DISTRICT":"lga"]:n}}))});
};
const transport=(adviceXml=example,trackXml=mapXml,join=boundary)=>async (url,opts)=>{
 if(url.startsWith("https://spatial-gis."))return join(url,opts);
 calls++;assert(["https://www.bom.gov.au/fwo/"+code+".xml","https://www.bom.gov.au/fwo/IDQ65002.xml"].includes(url));
 return new Response(url.includes("IDQ65002")?trackXml:adviceXml,{headers:{"content-type":"application/xml"}});
};
const get=transport();
const a=await decodeBoMCycloneAdvice(code,bytes(example),{nowMs});assert.equal(a.headline,"Synthetic watch & test");assert.equal(a.systemId,"AU_TEST_04U");assert.equal(a.trackMapProduct,"IDQ65002");assert.equal(a.movement,"test");
for(const invalid of [example.replace("AU_TEST_04U</incident-id>","OTHER</incident-id>"),example.replace("<status>O</status>","<status>T</status>"),example.replace("<identifier>IDQ20023</identifier>","<identifier>IDQ20026</identifier>"),example.replace("</warning>","</notwarning>"),"<!DOCTYPE product>"+example])await assert.rejects(decodeBoMCycloneAdvice(code,bytes(invalid),{nowMs}));
assert.equal(await decodeBoMCycloneAdvice(code,bytes(example),{nowMs:Date.parse("2026-12-26T00:00:00Z")}),null);
// Actual edition-2 metadata: original REN (renewed) phase, unchanged WATCH
// multipolygon; WARN is explicitly empty, cancellation must not render.
const renewed=example.replaceAll('phase="NEW"','phase="REN"').replace('</area>',hazard("PAST",wkt).replace('phase="NEW"','phase="CAN"')+'</area>');
const renewedAdvice=await decodeBoMCycloneAdvice(code,bytes(renewed),{nowMs});
assert.equal(renewedAdvice.warningAreaStatus,"verified");
assert.deepEqual(renewedAdvice.warningAreas,a.warningAreas);
assert.equal(renewedAdvice.warningAreas.length,1);
assert.equal(renewedAdvice.warningAreas[0].role,"watch_area");
const unknownPhase=await decodeBoMCycloneAdvice(code,bytes(example.replaceAll('phase="NEW"','phase="UNKNOWN"')),{nowMs});
assert.equal(unknownPhase.warningAreaStatus,"unavailable");
const opts={nowMs,fetchImpl:get,indexFetcher:async()=>active};
const headers=()=>new Headers({"Access-Control-Allow-Origin":"https://blakesmith-intel.github.io"});
const request=new Request("https://relay.invalid/bom-cyclone-products");
const res=await relayCycloneAdvice(request,"https://blakesmith-intel.github.io",headers,opts);
assert.equal(res.status,200);assert.equal(res.headers.get("cache-control"),"no-store");
const decoded=validateLiveCycloneSnapshot(await res.json(),{nowMs});assert.equal(decoded.adviceStatus,"active");assert.equal(decoded.trackStatus,"active");assert.equal(decoded.polygonStatus,"available");assert.equal(decoded.advices[0].warningAreaStatus,"verified");assert.equal(decoded.storms[0].features.filter(x=>x.role==="watch_area").length,1);assert(!decoded.storms[0].features.some(x=>x.role==="warning_area"));assert.equal(decoded.storms[0].features.filter(x=>x.role.endsWith("_fix")).length,2);assert(decoded.storms[0].features.some(x=>x.geometrySource==="published-fix-connector"));assert.equal(cycloneSystemRows(decoded,{nowMs}).length,1);
assert.equal(calls,2);assert.equal(boundaryCalls,2);
const initial=cycloneSystemRows(decoded,{nowMs})[0].areaGroups;
assert.equal(initial.warning_area.areaStatus,"empty");
assert.equal(initial.warning_area.ldmgStatus,"verified");
assert.deepEqual(initial.warning_area.ldmgs,[]);
assert.deepEqual(initial.watch_area.ldmgs,["Cairns","Douglas"]);
assert.deepEqual(initial.watch_area.ddmgs,["Cairns"]);
const denied=await relayCycloneAdvice(new Request(request.url+"?url=https://example.com"),"",headers,opts);assert.equal(denied.status,400);assert.equal(calls,2);
const track=await decodeBoMCycloneTrackMap("IDQ65002",bytes(mapXml),{nowMs});assert.equal(track.fixes[0].latitude,-11.3);assert.equal(track.fixes[1].longitude,141.2);
await assert.rejects(decodeBoMCycloneTrackMap("IDQ65002",bytes(mapXml.replace("11.3S","11.3E")),{nowMs}));
await assert.rejects(decodeBoMCycloneTrackMap("IDQ65002",bytes(mapXml.replace("2026-12-26T00:00:00+10:00","2026-12-26T01:00:00+10:00")),{nowMs}));
// Warning escalation as observed in the 26 Dec operational edition:
// renewed WARN and updated WATCH both contain non-empty original polygons;
// a dated final forecast lead is published with an explicitly absent fix.
const warningWkt="POLYGON ((146 -16, 147 -16, 147 -15, 146 -16))";
const escalated=bare.replace("Synthetic watch &amp; test","Synthetic warning and watch")
 .replace('type="warning_zones">None','type="warning_zones">Synthetic warning coast')
 .replace("</area>",hazard("WARN",warningWkt).replace('phase="NEW"','phase="REN"')+
 hazard("WATCH",wkt).replace('phase="NEW"','phase="UPD"')+"</area>");
const absentFix=(h,dt,lat="XXX",lon="XXX",acc="XXX")=>Object.entries({date:dt,category_name:"tropical low",latitude:lat,longitude:lon,position_acc_km:acc}).map(([k,v])=>'<element type="'+k+'_plus'+h+'">'+v+'</element>').join("");
const terminalMap=mapXml.replace("</forecast-period>",absentFix(12,"2026-12-26T06:00:00+10:00")+"</forecast-period>");
const cache=new Map();
const escalationOpts={...opts,fetchImpl:transport(escalated,terminalMap),boundaryCache:cache};
const beforeEscalation=boundaryCalls;
const escalatedSnapshot=await currentCycloneSnapshot(escalationOpts);
assert.equal(boundaryCalls,beforeEscalation+4);
await currentCycloneSnapshot(escalationOpts);
assert.equal(boundaryCalls,beforeEscalation+4,"same source edition uses cached group intersections");
const escalatedValidated=validateLiveCycloneSnapshot(escalatedSnapshot,{nowMs});
assert.equal(escalatedValidated.adviceStatus,"active");assert.equal(escalatedValidated.trackStatus,"active");
assert.equal(escalatedValidated.advices[0].warningAreaStatus,"verified");
const escalatedRow=cycloneSystemRows(escalatedValidated,{nowMs})[0];
assert.equal(escalatedRow.advice.systemId,escalatedRow.storm.systemId);
assert.deepEqual(escalatedRow.storm.features.filter(f=>f.role.endsWith("_area")).map(f=>f.role).sort(),["warning_area","watch_area"]);
assert.deepEqual(escalatedRow.storm.features.filter(f=>f.role.endsWith("_fix")).map(f=>f.leadHours),[0,6]);
assert.deepEqual(escalatedRow.storm.features.find(f=>f.role==="warning_area").geometry,decodeWarningAreaWkt(warningWkt));
assert.deepEqual(escalatedRow.storm.features.find(f=>f.role==="watch_area").geometry,decodeWarningAreaWkt(wkt));
assert.deepEqual(escalatedRow.areaGroups.warning_area.ldmgs,["Mackay","Whitsunday"]);
assert.deepEqual(escalatedRow.areaGroups.warning_area.ddmgs,["Mackay"]);
assert.deepEqual(escalatedRow.areaGroups.watch_area.ldmgs,["Cairns","Douglas"]);
assert.deepEqual(escalatedRow.areaGroups.watch_area.ddmgs,["Cairns"]);
const doc={createElement:tag=>({tag,children:[],dataset:{},style:{},append(...children){this.children.push(...children);}})};
const groupSections=renderCycloneSystemCard(doc,escalatedRow,{selectedRole:"watch_area"}).children.filter(n=>n.className==="cyclone-area-group-summary");
assert.equal(groupSections.length,2);
assert.equal(groupSections[0].children[0].textContent,"Watch area groups");
assert(groupSections[0].children.some(n=>n.textContent==="LDMGs (2): Cairns · Douglas"));
assert(groupSections[1].children.some(n=>n.textContent==="DDMGs (1): Mackay"));
const defaultSections=renderCycloneSystemCard(doc,escalatedRow).children.filter(n=>n.className==="cyclone-area-group-summary");
assert.equal(defaultSections[0].children[0].textContent,"Warning area groups");
// A changed source edition must recompute; never carry the prior group's list.
const changed=escalated.replace('type="advice_number">1','type="advice_number">2');
await currentCycloneSnapshot({...escalationOpts,fetchImpl:transport(changed,terminalMap)});
assert.equal(boundaryCalls,beforeEscalation+8);
// Independent boundary failure/verified empty results never suppress issued geometry.
const incomplete=validateLiveCycloneSnapshot(await currentCycloneSnapshot({...opts,fetchImpl:transport(escalated,terminalMap,async (url)=>url.includes("/240/")?new Response(null,{status:503}):Response.json({features:[]}))}),{nowMs});
const incompleteRow=cycloneSystemRows(incomplete,{nowMs})[0];
assert.equal(incomplete.trackStatus,"active");
assert.equal(incompleteRow.storm.features.filter(f=>f.role.endsWith("_area")).length,2);
assert.deepEqual(incompleteRow.areaGroups.warning_area.ldmgs,[]);
assert.equal(incompleteRow.areaGroups.warning_area.ldmgStatus,"verified");
assert.equal(incompleteRow.areaGroups.warning_area.ddmgStatus,"unavailable");
const rows=renderCycloneSystemCard(doc,incompleteRow).children.filter(n=>n.className==="cyclone-area-group-summary");
assert(rows[0].children.some(n=>n.textContent==="LDMGs (0): Nil intersecting Queensland groups"));
assert(rows[0].children.some(n=>n.textContent==="DDMGs: Boundary data unavailable"));
const malformed=structuredClone(escalatedSnapshot);
malformed.advices[0].warningAreas.find(f=>f.role==="watch_area").ldmgs="not a list";
const invalidGroups=cycloneSystemRows(validateLiveCycloneSnapshot(malformed,{nowMs}),{nowMs})[0];
assert.equal(invalidGroups.areaGroups.watch_area.ldmgStatus,"unavailable");
assert.equal(invalidGroups.areaGroups.watch_area.ddmgStatus,"verified");
assert.equal(invalidGroups.storm.features.filter(f=>f.role.endsWith("_area")).length,2);
const expired=cycloneAreaGroups(escalatedRow.advice,{nowMs:Date.parse(a.expiresUtc)+1});
assert.equal(expired.watch_area.areaStatus,"unavailable");
assert.equal(expired.watch_area.ldmgStatus,"unavailable");
// ArcGIS polygon ring orientation is corrected for the query only. Include
// all parts and holes, with no lost or simplified official BoM vertices.
const withHole="MULTIPOLYGON (((145 -16, 146 -16, 146 -15, 145 -15, 145 -16), (145.2 -15.8, 145.2 -15.2, 145.8 -15.2, 145.8 -15.8, 145.2 -15.8)), ((147 -17, 148 -17, 148 -16, 147 -17)))";
const multiAdvice=example.replace(wkt,withHole);
const queryRings=[];
const multi=await currentCycloneSnapshot({...opts,fetchImpl:transport(multiAdvice,mapXml,async(url,opts)=>{
 queryRings.push(JSON.parse(new URLSearchParams(opts.body).get("geometry")).rings);
 return Response.json({features:[]});
})});
assert.deepEqual(multi.advices[0].warningAreas[0].geometry,decodeWarningAreaWkt(withHole));
const sourceRings=decodeWarningAreaWkt(withHole).coordinates.flat();
assert.equal(queryRings.length,2);
for(const rings of queryRings){
 assert.equal(rings.length,3);
 assert.deepEqual(rings,sourceRings.map(r=>[...r].reverse()));
}
// If more than one valid polygon shares a role, union distinct group names;
// a failed part cannot create a confirmed nil or complete result.
const several=escalated.replace("</area>",hazard("WATCH",warningWkt)+"</area>");
const severalResult=validateLiveCycloneSnapshot(await currentCycloneSnapshot({...opts,fetchImpl:transport(several,terminalMap)}),{nowMs});
assert.deepEqual(cycloneSystemRows(severalResult,{nowMs})[0].areaGroups.watch_area.ldmgs,["Cairns","Douglas","Mackay","Whitsunday"]);
const severalPartial=structuredClone(severalResult.advices[0]);
const part=severalPartial.warningAreas.filter(f=>f.role==="watch_area")[1];
part.ldmgStatus="unavailable";part.ldmgs=[];
const partialGroups=cycloneAreaGroups(severalPartial,{nowMs}).watch_area;
assert.deepEqual(partialGroups.ldmgs,["Cairns","Douglas"]);
assert.equal(partialGroups.ldmgStatus,"partial");
assert.equal(partialGroups.ddmgStatus,"verified");
// Missing names are not a successful offshore/nil intersection response.
const unnamed=validateLiveCycloneSnapshot(await currentCycloneSnapshot({...opts,fetchImpl:transport(escalated,terminalMap,async()=>Response.json({features:[{attributes:{}}]}))}),{nowMs});
assert.equal(cycloneSystemRows(unnamed,{nowMs})[0].areaGroups.watch_area.ldmgStatus,"unavailable");

// Partial placeholder, unavailable analysis, and a gap followed by a valid
// position remain rejected; malformed or unrecognised phases stay excluded.
for(const bad of [
 terminalMap.replace('latitude_plus12">XXX','latitude_plus12">13.0S'),
 terminalMap.replace('date_plus12">2026-12-26T06:00:00','date_plus12">2026-12-26T07:00:00'),
 terminalMap.replace('latitude_plus0">11.3S','latitude_plus0">XXX').replace('longitude_plus0">140.4E','longitude_plus0">XXX').replace('position_acc_km_plus0">55','position_acc_km_plus0">XXX'),
 terminalMap.replace("</forecast-period>",absentFix(18,"2026-12-26T12:00:00+10:00","12.0S","142.0E","80")+"</forecast-period>")
])await assert.rejects(decodeBoMCycloneTrackMap("IDQ65002",bytes(bad),{nowMs}));
const noMap=await currentCycloneSnapshot({...opts,fetchImpl:async url=>url.includes("IDQ65002")?new Response(null,{status:404}):new Response(example)});
assert.equal(noMap.adviceStatus,"active");assert.equal(noMap.publishedTrackStatus,"source-unavailable");const areaOnly=validateLiveCycloneSnapshot(noMap,{nowMs});assert.equal(areaOnly.trackStatus,"unavailable");assert.equal(areaOnly.storms[0].geometrySource,"advice-polygons-only");assert.equal(areaOnly.polygonStatus,"available");
const off=await currentCycloneSnapshot({...opts,fetchImpl:()=>{throw Error("offline")}});
assert.equal(off.adviceStatus,"source-unavailable");assert.equal(off.status,"source-unavailable");
const callsBeforeClear=calls,boundaryBeforeClear=boundaryCalls;
const clear=await currentCycloneSnapshot({...opts,indexFetcher:async()=>({verified:true,cycloneWarnings:{status:"no-active",headlines:[],trackMaps:[]}})});
assert.equal(clear.adviceStatus,"no-active-products");assert.equal(clear.status,"no-active-products");assert.equal(calls,callsBeforeClear);assert.equal(boundaryCalls,boundaryBeforeClear);
// A map-only amendment has the same nominal issue, validity and advice but
// different published positions. The source digest must survive validation,
// the latest vector positions must replace the previous ones, and official
// imagery must be fetched again rather than reuse the old edition.
const updatedMap=mapXml.replace('longitude_plus6">141.2E','longitude_plus6">141.4E');
const trackRequests=[];
const amendmentSource=async (url,options)=>{
 if(url.includes("IDQ65002"))trackRequests.push(options);
 return transport(example,updatedMap)(url,options);
};
const revisedSnapshot=await currentCycloneSnapshot({...opts,fetchImpl:amendmentSource});
assert.equal(revisedSnapshot.advices[0].sourceSha256,decoded.advices[0].sourceSha256);
assert.equal(trackRequests.length,1);
assert.equal(trackRequests[0].cache,undefined);
assert.equal(trackRequests[0].headers["Cache-Control"],undefined);
assert.deepEqual(trackRequests[0].cf,{cacheEverything:true,cacheTtl:75});
const revised=reconcileCycloneProducts(decoded,validateLiveCycloneSnapshot(revisedSnapshot,{nowMs}),{nowMs});
const oldStorm=decoded.storms[0],newStorm=revised.storms[0];
assert.equal(oldStorm.issueUtc,newStorm.issueUtc);
assert.equal(oldStorm.sourceSha256,track.sourceSha256);
assert.equal(newStorm.sourceSha256,revisedSnapshot.publishedTracks[0].sourceSha256);
assert.notEqual(cycloneTrackEdition(oldStorm),cycloneTrackEdition(newStorm));
assert.deepEqual(newStorm.features.find(f=>f.leadHours===6).geometry.coordinates,[141.4,-11.3]);
assert.deepEqual(newStorm.features.find(f=>f.role==="forecast_track").geometry.coordinates,[[140.4,-11.3],[141.4,-11.3]]);
assert.deepEqual(newStorm.features.filter(f=>f.role==="watch_area"),oldStorm.features.filter(f=>f.role==="watch_area"));
assert.deepEqual(cycloneSystemRows(revised,{nowMs})[0].areaGroups,initial);
// A graphical-only edition change (source bytes changed, fixes unchanged)
// also changes the cache identity and optional direct BoM graphic URL.
const graphicsOnly=await decodeBoMCycloneTrackMap("IDQ65002",bytes(mapXml.replace("</product>","<!-- revised graphic --></product>")),{nowMs});
assert.deepEqual(graphicsOnly.fixes,track.fixes);
const graphicStorm=validateLiveCycloneSnapshot({...revisedSnapshot,publishedTracks:[graphicsOnly]},{nowMs}).storms[0];
assert.notEqual(cycloneTrackEdition(graphicStorm),cycloneTrackEdition(oldStorm));
const eventDoc={createElement:tag=>({tag,children:[],dataset:{},style:{},handlers:{},append(...children){this.children.push(...children);},addEventListener(event,fn){this.handlers[event]=fn;}})};
for(const storm of [oldStorm,newStorm,graphicStorm]){
 const card=renderCycloneSystemCard(eventDoc,{...cycloneSystemRows(revised,{nowMs})[0],storm});
 const graphic=card.children.find(x=>x.className==="cyclone-full-advice cyclone-official-graphic");
 graphic.open=true;graphic.handlers.toggle();
 const img=graphic.children.find(x=>x.tag==="a").children[0];
 assert.equal(new URL(img.src).searchParams.get("edition"),storm.sourceSha256);
}
const oldPlan=planMetEyeCycloneTiles(oldStorm,nowMs),newPlan=planMetEyeCycloneTiles(newStorm,nowMs);
assert(oldPlan&&newPlan);
assert.notEqual(oldPlan.key,newPlan.key);
assert.notEqual(oldPlan.tiles[0].url,newPlan.tiles[0].url);
const tileUrl=new URL(newPlan.tiles[0].url);
assert.equal(tileUrl.searchParams.get("revision"),newStorm.sourceSha256);
const upstream=metEyeSourceUrl(tileUrl,nowMs);
assert(upstream);
assert.equal(new URL(upstream.target).searchParams.has("revision"),false,"source revision cache key is internal only");
assert.equal(new URL(upstream.target).searchParams.get("ISSUETIME"),"202612250900");
const badRevision=new URL(tileUrl);badRevision.searchParams.set("revision","invalid");
assert.equal(metEyeSourceUrl(badRevision,nowMs),null);
const duplicate=new URL(tileUrl);duplicate.searchParams.append("revision",newStorm.sourceSha256);
assert.equal(metEyeSourceUrl(duplicate,nowMs),null);
const png=new Uint8Array(24);png.set([137,80,78,71,13,10,26,10]);new DataView(png.buffer).setUint32(16,256);new DataView(png.buffer).setUint32(20,256);
const tileResponse=await relayCycloneMetEye(new Request(tileUrl),"https://blakesmith-intel.github.io",headers,{nowMs,fetchImpl:async (url,options)=>{
 assert.equal(url,upstream.target);assert.equal(options.cache,undefined);assert.deepEqual(options.headers,{Accept:"image/png"});assert.deepEqual(options.cf,{cacheEverything:true,cacheTtl:75});
 return new Response(png,{headers:{"content-type":"image/png","last-modified":new Date(nowMs).toUTCString()}});
}});
assert.equal(tileResponse.status,200);
assert.equal(tileResponse.headers.get("cache-control"),"no-store");
// Republished AMOC date can differ from the nominal forecast-map issue,
// but still needs a valid original analysis window, identity and expiry.
const republished=await decodeBoMCycloneTrackMap("IDQ65002",bytes(updatedMap.replace("2026-12-25T09:00:00Z","2026-12-25T09:18:00Z")),{nowMs});
assert.equal(republished.issueUtc,"2026-12-25T09:18:00.000Z");
assert.equal(republished.mapIssueUtc,track.issueUtc);
assert.equal(validateLiveCycloneSnapshot({...revisedSnapshot,publishedTracks:[republished]},{nowMs}).trackStatus,"active");
await assert.rejects(decodeBoMCycloneTrackMap("IDQ65002",bytes(mapXml.replace("2026-12-25T19:00:00+10:00","2026-12-25T19:10:00+10:00")),{nowMs}));
await assert.rejects(decodeBoMCycloneTrackMap("IDQ65002",bytes(mapXml.replace("2026-12-25T19:00:00+10:00","2026-12-25T17:00:00+10:00")),{nowMs}));
// Exercise the overlay lifecycle with a minimal renderer double. Same
// revision reuses the layer; changed content immediately retires it and
// refetches all tiles even though the issue timestamp did not advance.
const layers=[],requests=[];
const viewer={imageryLayers:{addImageryProvider(){const layer={show:true};layers.push(layer);return layer;},remove(layer){layers.splice(layers.indexOf(layer),1);}},scene:{requestRender(){}}};
const Cesium={SingleTileImageryProvider:{async fromUrl(){return {}; }},Rectangle:{fromDegrees(){return {};}}};
const documentRef={createElement(){const canvas={toBlob(cb){cb(new Blob(["synthetic"],{type:"image/png"}));}};canvas.getContext=()=>({canvas,drawImage(){},getImageData(x,y,w,h){return {data:new Uint8Array(w*h*4).fill(255)};}});return canvas;}};
const realBitmap=globalThis.createImageBitmap;
globalThis.createImageBitmap=async()=>({width:256,height:256,close(){}});
try{
 const overlay=createCycloneMetEyeOverlay({Cesium,viewer,documentRef,now:()=>new Date(nowMs),fetchRef:async (url,options)=>{
  requests.push(url);assert.equal(options.cache,"no-store");
  return new Response(png,{headers:{"content-type":"image/png","last-modified":new Date(nowMs).toUTCString()}});
 }});
 assert(await overlay.update(oldStorm));assert.equal(layers.length,1);
 const firstLayer=layers[0],firstCount=requests.length;
 assert(await overlay.update(oldStorm));assert.equal(requests.length,firstCount);
 const pending=overlay.update(newStorm);
 assert.equal(layers.length,0,"Superseded forecast imagery removed immediately");
 assert(await pending);assert.equal(layers.length,1);assert.notEqual(layers[0],firstLayer);
 assert.equal(requests.length,firstCount+newPlan.tiles.length);
 assert(requests.slice(firstCount).every(u=>new URL(u).searchParams.get("revision")===newStorm.sourceSha256));
 assert.equal(overlay.hitTest(141.4,-11.3).edition,newPlan.key);
 overlay.destroy();assert.equal(layers.length,0);
}finally{globalThis.createImageBitmap=realBitmap;}
console.log("PASS original advice decoding, exact incident link, published track fixes and classified official WKT, independent map/boundary failure, role-specific LDMG/DDMG reporting, edition cache, expiry, XML safety, CORS and verified quiet state");


