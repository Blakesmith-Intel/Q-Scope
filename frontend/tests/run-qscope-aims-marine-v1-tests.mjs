import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {AIMS_QLD_IDS,parseAimsLatest,aimsReading,summariseAims,fetchAimsMarine,aimsCompass} from "../src/context-layers/qscope-aims-marine-observations-v1.js";
const now=Date.parse("2026-12-28T06:39:30Z"),date="2026-12-28T16:30:00+10:00";
const series=(value,unit,name,flag="Good",stamp=date,online="true")=>({uomSymbol:unit,series_name:name,status:{online},data:{qc:value,raw:999,flag,date:stamp}});
const station=(site_id,wind=64)=>({site_id,site_name:"Test "+site_id,latitude:-15,longitude:145,status:{online:"true"},series:{
 WindSpeedAverage:series(wind,"km/h","Wind Speed (Scalar avg 10 min)"),
 WindDirection:series(359,"dir deg","Wind Direction"),
 AirPressure:series(1001,"hpa","Air Pressure"),
 AirTemperature:series(28,"°C","Air Temperature"),
 WaterTemperature:series(29,"°C","Water Temperature @5m","Probably Good")
}});
const payload=AIMS_QLD_IDS.map((id,i)=>station(id,i===0?90:i===1?64:0));
payload.push(station(1092,150),station(8,150));
const r=parseAimsLatest(payload);
assert.equal(r.length,11);assert.equal(r[0].id,"aims:1");assert.equal(r[0].source,"AIMS");
assert.equal(r[0].gustKmh,undefined);assert.equal(r[0].todayMaximumGustKmh,undefined);
assert.equal(aimsReading(r[0],"wind",now).value,90);assert.equal(aimsReading(r[0],"water",now).flag,"Probably Good");
assert.equal(aimsReading(r[2],"wind",now).value,0);assert.equal(aimsCompass(359),"N");
const s=summariseAims(r,now);assert.equal(s.windCount,11);assert.equal(s.pressureCount,11);
assert.equal(s.counts.gale,1);assert.equal(s.counts.destructive,1);assert.equal(s.windPeak.station.id,"aims:1");
assert.equal(s.pressureLow.reading.value,1001);
const modified=structuredClone(payload);
modified[0].series.WindSpeedAverage.data.flag="Bad";
modified[1].status.online="false";
modified[2].series.WindSpeedAverage.data.date="2026-12-28T15:00:00+10:00";
modified[3].series.WindSpeedAverage.series_name="Wind Speed Maximum";
modified[4].series.WindSpeedAverage.uomSymbol="knots";
modified[5].series.WindSpeedAverage.data.qc=null;
modified[6].series.WindSpeedAverage.status.online="false";
modified[7].series.WindSpeedAverage.data.date="2026-12-28T17:00:00+10:00";
const changed=parseAimsLatest(modified);
for(let i=0;i<8;i++)assert.equal(aimsReading(changed[i],"wind",now),null);
assert.equal(summariseAims(changed,now).windCount,3);
assert.equal(summariseAims(changed,now).pressureCount,10);
assert.equal(summariseAims(r,now+31*60000).windCount,0);
assert.equal(summariseAims(r,now+31*60000).windPeak,null);
assert.equal(summariseAims(parseAimsLatest([payload[0]]),now).total,11);
assert.throws(()=>parseAimsLatest([]));assert.throws(()=>parseAimsLatest([payload[0],payload[0]]));
assert.throws(()=>parseAimsLatest([station(1092)]));
assert.equal((await fetchAimsMarine(async()=>({ok:true,json:async()=>payload}))).length,11);
await assert.rejects(fetchAimsMarine(async()=>({ok:false,status:503})),/503/);
const html=readFileSync(new URL("../live3d-operational-v9.html",import.meta.url),"utf8");
for(const id of ["showAimsMarineObservations","aimsMarineInfo","refreshAimsMarine","aimsMarineStatus"])assert(html.includes('id="'+id+'"'));
const board=readFileSync(new URL("../dashboard.html",import.meta.url),"utf8");
for(const id of ["windBomPage","windAimsPage","windStatus","aimsStatus","aimsWindRows"])assert(board.includes('id="'+id+'"'));
console.log("PASS AIMS Queensland station scope, comparable 10-minute wind, source/QC/freshness validation, independent wind and pressure, partial/failure handling and UI wiring");
