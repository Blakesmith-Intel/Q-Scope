import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fileURLToPath} from "node:url";
import {
 WIND_OBS_REFRESH_MS,windSeverity,windStationSeverity,windStationBasis,windDisplay,windReadingColour,windCountColour,gustKmh,parseUtc,
 parseQueenslandWindXml
} from "../src/context-layers/qscope-bom-wind-observation-model-v1.js";
import {officialWindStationUrl} from "../src/context-layers/qscope-bom-wind-observations-operational-v1.js";
assert.equal(officialWindStationUrl({wmo:"94576",stationId:"040913"}),"https://www.bom.gov.au/products/IDQ60801/IDQ60801.94576.shtml");
assert.equal(officialWindStationUrl({wmo:"94182"}),"https://www.bom.gov.au/products/IDQ60801/IDQ60801.94182.shtml");
assert.equal(officialWindStationUrl({wmo:"040913"}),null);
assert.equal(officialWindStationUrl({wmo:"../bad"}),null);
assert.equal(WIND_OBS_REFRESH_MS,600000,"Match official BoM IDQ60920 ten-minute publication cadence");
const NOW=Date.parse("2026-11-11T12:30:00Z");
assert.equal(windSeverity(89,0),"below");
assert.equal(windSeverity(90,null),"damaging");
assert.equal(windSeverity(124,null),"damaging");
assert.equal(windSeverity(125,null),"destructive");
assert.equal(windSeverity(null,63),"gale");
assert.equal(windSeverity(65,88),"gale");
assert.equal(windSeverity(65,89),"destructive");
assert.equal(windStationBasis({gustKmh:60,sustainedKmh:90,windAveragingMinutes:10}),"verified-10-minute-mean");
assert.equal(windStationBasis({gustKmh:20,todayMaximumGustKmh:135,sustainedKmh:25,windAveragingMinutes:10}),"today-since-midnight");
assert.equal(windStationSeverity({gustKmh:0,sustainedKmh:68,windAveragingMinutes:1}),"below");
assert.equal(windStationSeverity({gustKmh:0,sustainedKmh:68,windAveragingMinutes:10}),"gale");
assert.equal(gustKmh(null),"Unavailable");
assert.equal(gustKmh(""),"Unavailable");
assert.equal(parseUtc("20261111122000"),"2026-11-11T12:20:00.000Z");
assert.equal(parseUtc("2026-11-11T12:20:00+00:00"),"2026-11-11T12:20:00.000Z");
assert.equal(parseUtc("2026-11-11T22:20:00+10:00"),"2026-11-11T12:20:00.000Z");
const fixture=`<?xml version="1.0" encoding="UTF-8"?>
<product><identifier>IDQ60920</identifier><observations>
<station wmo-id="94576" bom-id="040913" name="Brisbane" lat="-27.48" lon="153.04">
<period time-utc="2026-11-11T12:20:00Z" wind-src="TMD">
<level><element type="wind_spd_kmh">68</element><element type="gust_kmh">125</element>
<element type="maximum_gust_kmh" time-utc="2026-11-11T05:42:00+00:00" time-local="2026-11-11T15:42:00+10:00">131</element></level></period></station>
<station wmo-id="94578" bom-id="040120" name="Other" lat="-27.5" lon="153.1">
<period time-utc="2026-11-11T12:20:00Z" wind-src="omd">
<level><element type="wind_spd_kmh">71</element><element type="gust_kmh"></element>
</level></period></station></observations></product>`;
const rows=parseQueenslandWindXml(fixture,{now:NOW});
assert.equal(rows.length,2);
assert.equal(rows[0].gustKmh,125);
assert.equal(rows[0].todayMaximumGustKmh,131);
assert.equal(rows[0].todayMaximumGustUtc,"2026-11-11T05:42:00.000Z");
assert.notEqual(rows[0].todayMaximumGustUtc,rows[0].observedUtc,"Use peak element time, never latest observation time");
assert.equal(rows[1].todayMaximumGustUtc,null);
const missingTime=fixture.replace(' time-utc="2026-11-11T05:42:00+00:00" time-local="2026-11-11T15:42:00+10:00"','');
assert.equal(parseQueenslandWindXml(missingTime,{now:NOW})[0].todayMaximumGustKmh,131);
assert.equal(parseQueenslandWindXml(missingTime,{now:NOW})[0].todayMaximumGustUtc,null,"Missing time is never inferred");
const localOnly=fixture.replace(' time-utc="2026-11-11T05:42:00+00:00"','');
assert.equal(parseQueenslandWindXml(localOnly,{now:NOW})[0].todayMaximumGustUtc,"2026-11-11T05:42:00.000Z");
const invalidTime=missingTime.replace('type="maximum_gust_kmh"','type="maximum_gust_kmh" time-utc="invalid"');
assert.equal(parseQueenslandWindXml(invalidTime,{now:NOW})[0].todayMaximumGustUtc,null);
assert.equal(rows[1].todayMaximumGustKmh,null,"Missing BoM daily maximum is unavailable, never inferred");
assert.equal(rows[0].windAveragingMinutes,10);
assert.equal(windStationSeverity(rows[0]),"destructive");
assert.equal(rows[1].windAveragingMinutes,1);
assert.equal(rows[1].gustKmh,null);
assert.equal(windStationSeverity(rows[1]),"below");
assert.throws(()=>parseQueenslandWindXml("<random/>",{now:NOW}),/Unverified/);
assert.equal(windDisplay.destructive.priority>windDisplay.damaging.priority,true);
assert.deepEqual([windDisplay.gale.colour,windDisplay.damaging.colour,windDisplay.destructive.colour],["#ffe078","#ffab59","#ff777f"]);
for(const [v,basis,colour] of [[65,"gust",""],[89.9,"gust",""],[90,"gust","#ffab59"],[124.9,"gust","#ffab59"],[125,"gust","#ff777f"],[62.99,"mean",""],[63,"mean","#ffe078"],[88.99,"mean","#ffe078"],[89,"mean","#ff777f"],[null,"gust",""],[null,"mean",""],[NaN,"gust",""],[90,"unknown",""]])assert.equal(windReadingColour(v,basis),colour,`${basis} ${v}`);
for(const severity of ["gale","damaging","destructive"]){assert.equal(windCountColour(severity,0),"");assert.equal(windCountColour(severity,null),"");assert.equal(windCountColour(severity,2),windDisplay[severity].colour);}
assert.equal(windCountColour("below",10),"");
const html=readFileSync(fileURLToPath(new URL("../live3d-operational-v9.html",import.meta.url)),"utf8");
for(const id of ["showBomWindObservations","refreshBomWindObservations",
 "openBomWindGustReport","bomWindObservationsStatus","bomWindGustReport",
 "bomWindGustReportStatus","bomWindGustReportRows","bomWindObservationInfo"]){
 assert.equal(html.split('id="'+id+'"').length-1,1,"exactly one "+id);
}
const runtime=readFileSync(fileURLToPath(new URL("../src/live3d-operational-v9.js",import.meta.url)),"utf8");
assert.match(runtime,/initialiseOperationalBomWindObservations\(\{viewer\}\)/);
const worker=readFileSync(fileURLToPath(new URL("../../relay/worker.js",import.meta.url)),"utf8");
assert.match(worker,/incoming\.pathname === "\/qld-wind-observations"/);
assert.match(worker,/relayQldWindObservations/);
const relayFile=readFileSync(fileURLToPath(new URL("../../relay/qld-wind-observations-v1.js",import.meta.url)),"utf8");
const operatorFile=readFileSync(fileURLToPath(new URL("../src/context-layers/qscope-bom-wind-observations-operational-v1.js",import.meta.url)),"utf8");
assert.match(relayFile,/IDQ60920\.xml/,"One BoM statewide source remains authoritative");
assert.doesNotMatch(relayFile,/IDQ60801|sampledWindPeak24h|CACHE_HISTORY_SECONDS/,"No station history peak queries");
assert.doesNotMatch(operatorFile,/fetchHistory|loadReportPeaks|sampleCount|24.hour|\?wmo=/i,"Report never generates 24h peaks");
assert.match(operatorFile,/Land & coastal highest wind gust today/);
assert.match(operatorFile,/asTime\(station\.todayMaximumGustUtc\)/);
const wallboard=readFileSync(fileURLToPath(new URL("../src/qscope-wallboard-v1.js",import.meta.url)),"utf8");
assert.match(wallboard,/time\(Date\.parse\(s\.peak\.todayMaximumGustUtc\)\)/);
assert.match(wallboard,/setWindReading\("windPeak",s\.peak\?\.todayMaximumGustKmh\?\?null,"gust"\)/);
assert.match(wallboard,/setWindReading\("aimsWindPeak",peak\?\.reading\.value\?\?null,"mean"\)/);
assert.match(wallboard,/setWindReading\("windPeak",null,"gust"\)/);
assert.match(wallboard,/windCountColour\("destructive",s\.counts\.destructive\)/);
assert.match(wallboard,/windCountColour\("gale",s\.counts\.gale\)/);
const windCss=readFileSync(fileURLToPath(new URL("../src/qscope-bom-wind-observations-v1.css",import.meta.url)),"utf8");
for(const severity of ["gale","damaging","destructive"])assert(windCss.includes(`wind-key-${severity}{color:${windDisplay[severity].colour}}`),`Legend colour for ${severity}`);
assert.match(operatorFile,/Measured at this station only/);
assert.match(operatorFile,/refreshMs=WIND_OBS_REFRESH_MS/);
assert.match(operatorFile,/stations\.slice\(\)/,"Report includes all source-published stations");
assert.match(html,/highest gust today since midnight AEST/i);
assert.match(html,/Land &amp; coastal wind gusts/);
assert.match(html,/Marine observations<\/label>/);
assert.match(html,/Marine rainfall<\/label>/);
assert.match(html,/LAND &amp; COASTAL WIND OBSERVATION/);
assert.match(html,/MARINE RAINFALL OBSERVATION/);
assert.match(operatorFile,/Official BoM station measurement/);
assert.match(wallboard,/Land & coastal observations · 1 \/ 2/);
assert.match(wallboard,/Marine observations · 2 \/ 2/);
assert.doesNotMatch(html,/rolling 24.hour sample peaks|highest available sample in the station history/i);
console.log("PASS official BoM latest gust and highest since-midnight gust, all stations report, no derived 24h or station fanout");
