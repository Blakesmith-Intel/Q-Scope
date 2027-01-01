import assert from "node:assert/strict";
import {OUTLOOK_SOURCE,OUTLOOK_SCHEMA,BOM_OUTLOOK_COLOURS,decodeBoMOutlook,validOutlookSnapshot,dailyOutlookPairs,outlookDatePair,outlookValue,outlookPresentation,fetchVerifiedOutlook,OUTLOOK_MIRROR,OUTLOOK_RELAY} from "../src/qscope-cyclone-outlook-v1.js";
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

const calls=[];
const read=async url=>{calls.push(url);return Response.json(snap);};
assert.equal((await fetchVerifiedOutlook(read,null,now)).transport,"collector");assert.deepEqual(calls,[OUTLOOK_MIRROR]);
calls.length=0;
const alternate=async url=>{calls.push(url);return url===OUTLOOK_MIRROR?new Response("",{status:503}):Response.json(snap);};
assert.equal((await fetchVerifiedOutlook(alternate,null,now)).transport,"relay");assert.deepEqual(calls,[OUTLOOK_MIRROR,OUTLOOK_RELAY]);
const down=async()=>new Response("",{status:503});const retained=await fetchVerifiedOutlook(down,snap,now);
assert.equal(retained.delayed,true);assert.deepEqual(retained.snapshot,snap);
const oldClear={...empty,checkedUtc:new Date(now-3*3600000).toISOString(),createdUtc:new Date(now-4*3600000).toISOString()};
assert.equal((await fetchVerifiedOutlook(async()=>Response.json(oldClear),snap,now)).snapshot,snap);
console.log("PASS scheduled official collector priority, relay redundancy and retained-source safeguards");

// Visible BoM table contract: 14 cells, rendered dates, classifications,
// matching descriptions and per-system metadata. No hidden API data required.
const {parseRenderedOutlook}=await import('../../scripts/collect-qscope-cyclone-outlook-v1.mjs');
const pageNow=Date.parse('2027-01-01T04:00:00Z');
const headings=Array.from({length:14},(_,i)=>({date:i===0?'Today':i<=2?'Tomorrow':new Intl.DateTimeFormat('en-GB',{timeZone:'Australia/Brisbane',weekday:'short',day:'2-digit',month:'short'}).format(new Date(Date.parse('2027-01-01T12:00:00Z')+i*43200000)).replace(',',''),clock:i%2?'10:00am':'10:00pm'}));
const vals=[0,5,15,25,30,40,45,40,30,15,15,15,25,25];
const color={"Very Low":"rgb(250, 237, 200)","Low":"rgb(253, 204, 138)","Moderate":"rgb(252, 141, 89)","High":"rgb(227, 79, 51)"};
const renderedRow=(id,v)=>({id,cells:v.map(n=>({value:n<5?'Less than 5%':n+'%',rating:category(n),color:color[category(n)]}))});
const pageData={headers:headings,rows:[renderedRow('05U',vals),renderedRow('06U',[0,10,25,35,55,60,65,70,75,75,75,75,75,75]),renderedRow('07U',vals)],descriptions:[{title:'Tropical Low 05U',headline:'Cyclone chance in eastern Gulf of Carpentaria',remarks:['May move to the Coral Sea']},{title:'Tropical Low 06U',headline:'Low in northern Coral Sea, well away from Queensland',remarks:['No direct coastal community impacts expected']},{title:'Tropical Low 07U',headline:'Low near Western Australia',remarks:['In the Indian Ocean']}],updated:['05U: 4 hours ago, 9:31 am AEST','06U: 3 hours ago, 10:29 am AEST','07U: 4 hours ago, 9:30 am AEST'],nil:false};
const pageSnapshot=parseRenderedOutlook(pageData,pageNow);
assert.equal(pageSnapshot.sourceUrl,'https://www.bom.gov.au/weather-and-climate/specialised-forecasts-and-observations/tropical-cyclone#days-ahead');
assert.deepEqual(pageSnapshot.systems.map(s=>s.id),['05U','06U']);
assert.equal(pageSnapshot.systems[0].steps[0].value,'<5');
assert.equal(outlookValue(pageSnapshot.systems[0].steps[0]),'<5%');
assert.deepEqual(dailyOutlookPairs(pageSnapshot.systems[0].steps).map(p=>p.value),[5,25,40,45,30,15,25]);
assert.deepEqual(dailyOutlookPairs(pageSnapshot.systems[1].steps).map(p=>p.value),[10,35,60,70,75,75,75]);
const wrongColour=structuredClone(pageData);wrongColour.rows[0].cells[1].color='rgb(0, 0, 0)';assert.throws(()=>parseRenderedOutlook(wrongColour,pageNow));
const incompletePage=structuredClone(pageData);incompletePage.rows[0].cells.pop();assert.throws(()=>parseRenderedOutlook(incompletePage,pageNow));
const unknown=structuredClone(pageData);unknown.descriptions[2]={title:'Tropical Low 07U',headline:'Low expected',remarks:[]};assert.throws(()=>parseRenderedOutlook(unknown,pageNow));
const undated=structuredClone(pageData);undated.updated=[];assert.throws(()=>parseRenderedOutlook(undated,pageNow));
assert.throws(()=>parseRenderedOutlook({headers:[],rows:[],descriptions:[],updated:[],nil:true},pageNow));
const nilPage=parseRenderedOutlook({headers:[],rows:[],descriptions:[],updated:['4 hours ago, 9:31 am AEST'],nil:true},pageNow);assert.equal(outlookPresentation({clear:true,snapshot:nilPage,now:pageNow}).mode,'clear');
const lowPair=structuredClone(pageSnapshot.systems[0].steps);lowPair[1]={...lowPair[1],rating:'Very Low',value:'<5'};assert.equal(dailyOutlookPairs(lowPair)[0].value,'<5');
assert.equal(outlookPresentation({clear:true,hasAdvice:true,snapshot:pageSnapshot,now:pageNow}).mode,'warning');
console.log('PASS rendered public BoM table, original colours, literal <5%, QLD area filter, exactly seven daily maxima, explicit issue/verified-nil safeguards');
