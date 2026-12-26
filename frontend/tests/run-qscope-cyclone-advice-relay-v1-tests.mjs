import assert from "node:assert/strict";
import {decodeWarningAreaWkt,decodeBoMCycloneAdvice,decodeBoMCycloneTrackMap,currentCycloneSnapshot,relayCycloneAdvice} from "../../relay/qscope-cyclone-advice-v1.js";
import {validateLiveCycloneSnapshot,cycloneSystemRows} from "../src/qscope-cyclone-operational-v1.js";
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
let calls=0;
const get=async url=>{calls++;assert(["https://www.bom.gov.au/fwo/"+code+".xml","https://www.bom.gov.au/fwo/IDQ65002.xml"].includes(url));return new Response(url.includes("IDQ65002")?mapXml:example,{headers:{"content-type":"application/xml"}});};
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
assert.equal(calls,2);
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
const escalatedSnapshot=await currentCycloneSnapshot({...opts,fetchImpl:async url=>new Response(url.includes("IDQ65002")?terminalMap:escalated)});
const escalatedValidated=validateLiveCycloneSnapshot(escalatedSnapshot,{nowMs});
assert.equal(escalatedValidated.adviceStatus,"active");assert.equal(escalatedValidated.trackStatus,"active");
assert.equal(escalatedValidated.advices[0].warningAreaStatus,"verified");
const escalatedRow=cycloneSystemRows(escalatedValidated,{nowMs})[0];
assert.equal(escalatedRow.advice.systemId,escalatedRow.storm.systemId);
assert.deepEqual(escalatedRow.storm.features.filter(f=>f.role.endsWith("_area")).map(f=>f.role).sort(),["warning_area","watch_area"]);
assert.deepEqual(escalatedRow.storm.features.filter(f=>f.role.endsWith("_fix")).map(f=>f.leadHours),[0,6]);
assert.deepEqual(escalatedRow.storm.features.find(f=>f.role==="warning_area").geometry,decodeWarningAreaWkt(warningWkt));
assert.deepEqual(escalatedRow.storm.features.find(f=>f.role==="watch_area").geometry,decodeWarningAreaWkt(wkt));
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
const clear=await currentCycloneSnapshot({...opts,indexFetcher:async()=>({verified:true,cycloneWarnings:{status:"no-active",headlines:[],trackMaps:[]}})});
assert.equal(clear.adviceStatus,"no-active-products");assert.equal(clear.status,"no-active-products");assert.equal(calls,2);
console.log("PASS original advice decoding, exact incident link, published track fixes and classified official WKT, independent map failure, expiry, XML safety, CORS and verified quiet state");

