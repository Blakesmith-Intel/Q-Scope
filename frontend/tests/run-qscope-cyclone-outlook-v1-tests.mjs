import assert from "node:assert/strict";
import {OUTLOOK_SOURCE,OUTLOOK_SCHEMA,BOM_OUTLOOK_COLOURS,decodeBoMOutlook,validOutlookSnapshot,dailyOutlookPairs,outlookDatePair,outlookValue,outlookPresentation} from "../src/qscope-cyclone-outlook-v1.js";
import {relayCycloneOutlook} from "../../relay/qscope-cyclone-outlook-v1.js";
const now=Date.parse("2027-01-01T03:00:00Z"),issue="2027-01-01T00:00:00Z";
const timeRange=Array.from({length:14},(_,i)=>new Date(Date.parse("2027-01-01T12:00:00Z")+i*43200000).toISOString());
const values=[1,5,15,25,30,40,45,40,30,15,15,15,25,25];
const category=v=>v<5?"Very Low":v<=20?"Low":v<=50?"Moderate":"High";
const disturbance=(id,name,headline,values=[])=>({disturbanceId:id,fullName:name,headline,remarks:[],issueTime:issue,probabilityOfTcData:timeRange.map((time,i)=>({time,probabilityOfTc:values[i],probabilityOfTcRating:category(values[i])}))});
const polygon=(id,lon,lat)=>({type:"Feature",properties:{disturbanceId:id,time:timeRange[0]},geometry:{type:"Polygon",coordinates:[[[lon,lat],[lon+1,lat],[lon+1,lat+1],[lon,lat+1],[lon,lat]]]}});
const geo=features=>({type:"FeatureCollection",features});
const raw={errorMessage:null,createdTime:issue,timeRange,disturbances:[
 disturbance("05U","Tropical Low 05U","A low in the Gulf of Carpentaria",values),
 disturbance("06U","Tropical Low 06U","A low well off the Queensland coast",values.map(v=>v+15)),
 disturbance("07U","Tropical Low 07U","A low west of Western Australia",values)
],confidenceAreas:geo([polygon("05U",139,-15),polygon("06U",152,-12),polygon("07U",112,-15)]),activeDisturbanceLocations:geo([])};
const snap=decodeBoMOutlook(raw,now);
assert.equal(snap.schema,OUTLOOK_SCHEMA);assert.equal(snap.sourceUrl,OUTLOOK_SOURCE);
assert.deepEqual(snap.systems.map(s=>s.id),["05U","06U"]);
assert(validOutlookSnapshot(snap,now));
const pairs=dailyOutlookPairs(snap.systems[0].steps,now);
assert.deepEqual(pairs.map(p=>p.value),[5,25,40,45,30,15,25]);
assert.deepEqual(pairs.map(p=>p.rating),["Low","Moderate","Moderate","Moderate","Moderate","Low","Moderate"]);
assert.equal(outlookDatePair(pairs[0].from,pairs[0].to),"1–2 Jan");
assert.equal(outlookValue({rating:"Very Low",value:1}),"<5%");
assert.deepEqual(Object.values(BOM_OUTLOOK_COLOURS).map(c=>c.background),["#faedc8","#fdcc8a","#fc8d59","#e34f33"]);
const missing=structuredClone(raw);missing.disturbances[0].probabilityOfTcData[1].probabilityOfTc=null;missing.disturbances[0].probabilityOfTcData[1].probabilityOfTcRating="Not Available";
const incomplete=dailyOutlookPairs(decodeBoMOutlook(missing,now).systems[0].steps,now);assert.equal(incomplete[0].value,1);assert.equal(incomplete[0].partial,true);
const expired=dailyOutlookPairs(snap.systems[0].steps,Date.parse(timeRange[2]));assert.equal(expired[0].expired,true);
assert.equal(dailyOutlookPairs(snap.systems[0].steps,Date.parse(timeRange[1]))[0].value,5);
for(const bad of [{...raw,errorMessage:"Service failed"},{...raw,timeRange:timeRange.slice(1)},{...raw,createdTime:"2026-12-30T00:00:00Z"},{...raw,confidenceAreas:geo([])}])assert.throws(()=>decodeBoMOutlook(bad,now));
const empty=decodeBoMOutlook({...raw,disturbances:[],timeRange:[],confidenceAreas:geo([])},now);assert(validOutlookSnapshot(empty,now));
assert.equal(outlookPresentation({clear:true,snapshot:snap,now}).mode,"outlook");
assert.equal(outlookPresentation({clear:true,snapshot:snap,failed:true,now}).delayed,true);
assert.equal(outlookPresentation({clear:false,snapshot:snap,now}).mode,"warning");
assert.equal(outlookPresentation({clear:true,hasAdvice:true,snapshot:snap,now}).mode,"warning");
assert.equal(outlookPresentation({clear:true,snapshot:empty,now}).mode,"clear");
assert.equal(outlookPresentation({clear:true,snapshot:empty,failed:true,now}).mode,"unavailable");
assert.equal(outlookPresentation({clear:true,snapshot:null,now}).mode,"unavailable");
assert.equal(outlookPresentation({clear:true,snapshot:snap,now:now+31*3600000}).mode,"unavailable");
let actualUrl;
const fetchImpl=async url=>{actualUrl=url;return new Response(JSON.stringify(raw),{headers:{"Content-Type":"application/json"}});};
const request=new Request("https://example.test/bom-cyclone-outlook");
const cors=()=>new Headers({"Access-Control-Allow-Origin":"https://blakesmith-intel.github.io"});
const response=await relayCycloneOutlook(request,"https://blakesmith-intel.github.io",cors,{fetchImpl,now});
assert.equal(response.status,200);assert.equal(actualUrl,OUTLOOK_SOURCE);assert.deepEqual(await response.json(),snap);
assert.equal((await relayCycloneOutlook(request,"",cors,{fetchImpl:async()=>new Response("",{status:503}),now})).status,503);
assert.equal((await relayCycloneOutlook(new Request(request.url+"?url=bad"),"",cors,{fetchImpl,now})).status,400);
console.log("PASS official BoM outlook parsing, Queensland screening, exact category colours, daily high pairs, warnings priority and cache/failure safeguards");
