// AIMS public station table: quality-controlled ten-minute cumulative rain, not
// the un-QC'd hourly aggregates in data7Days. Source-specific station identities.
import {AIMS_QLD_IDS,AIMS_MAX_AGE_MS, AIMS_REFRESH_MS} from "./qscope-aims-marine-observations-v1.js";
import {parseUtc} from "./qscope-bom-wind-observation-model-v1.js";
import {rainfallReportingStart} from "./significant-rainfall-source-v1.js";
export {AIMS_REFRESH_MS as AIMS_RAIN_REFRESH_MS};
const TEN=600000,HOUR=6*TEN;
const stations=Object.freeze({
 1:["Agincourt Reef Number 3",15037,true],2381:["Bramble Cay",87942,true],
 3:["Cleveland Bay",9849,true],4:["Davies Reef",57,true],6:["Hardy Reef",87,true],
 130:["Heron Island",191,true],1166:["Lizard Island",3496,true],
 2601:["Masig Island",29709,true],5:["Square Rocks",2601,true],
 921:["Thursday Island",8565,true],1165:["Yongala",84928,false]
});
const online=v=>v===true||v==="true";
const quality=v=>v==="Good"||v==="Probably Good";
const validNumber=v=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=3000;
const dayOfSample=t=>rainfallReportingStart(t-1); // 09:00 is previous day's closing sample.
const round=v=>Math.round(v*10)/10;
function unavailable(id,reason){
 return {siteId:id,id:"aims:"+id,name:stations[id][0],source:"AIMS",
  sourceUrl:"https://weather.aims.gov.au/#/table/"+id,reason,lastHour:null,since9am:null};
}
// Exactly one complete 10-minute sequence; known 09:00 rollover splits the
// old counter and the new counter. A negative increment anywhere else fails closed.
function windowTotal(points,from,to,reset9){
 if(!points.has(from)||!points.has(to)||to<from||((to-from)%TEN)!==0)return null;
 let sum=0,provisional=points.get(from).flag==="Probably Good";
 for(let t=from+TEN;t<=to;t+=TEN){
  const prev=points.get(t-TEN),next=points.get(t);
  if(!prev||!next)return null;
  const reset=reset9&&dayOfSample(t)!==dayOfSample(t-TEN);
  const delta=reset?next.value:next.value-prev.value;
  if(delta<0)return null;
  sum+=delta;provisional||=next.flag==="Probably Good";
 }
 return {mm:round(sum),fromUtc:new Date(from).toISOString(),observedUtc:new Date(to).toISOString(),
  quality:provisional?"Probably Good":"Good"};
}
export function parseAimsRainStation(payload,id,now=Date.now()){
 const cfg=stations[id];
 if(!cfg)throw Error("Unreviewed AIMS rainfall station");
 const base=unavailable(id,"No verified current rainfall");
 if(payload?.site_id!==id||typeof payload.latitude!=="number"||typeof payload.longitude!=="number"||
  !Number.isFinite(payload.latitude)||!Number.isFinite(payload.longitude)||payload.latitude> -8||payload.latitude< -30||
  payload.longitude<137||payload.longitude>156)throw Error("Unexpected AIMS station identity");
 Object.assign(base,{latitude:payload.latitude,longitude:payload.longitude});
 if(!online(payload.status?.online))return {...base,reason:"Station offline"};
 const s=payload.series?.RainAccumulation;
 if(s?.series_id!==cfg[1]||s?.uomSymbol!=="mm"||!Array.isArray(s.data12Hours)||
  !online(s.status?.online)||!/rain accumulation/i.test(s.series_name??""))
  return {...base,reason:"Rain sensor unavailable or changed"};
 // Reject ambiguous duplicates, retain explicit invalid samples as gaps.
 const points=new Map(),seen=new Set(),allTimes=[];
 for(const d of s.data12Hours){
  const utc=parseUtc(d?.date),t=Date.parse(utc);
  if(!Number.isFinite(t)||t%TEN||t>now+5*60000)continue;
  allTimes.push(t);
  if(seen.has(t)){points.delete(t);continue;}seen.add(t);
  if(quality(d.flag)&&validNumber(d.qc))points.set(t,{value:d.qc,flag:d.flag});
 }
 const latest=Math.max(...allTimes);
 if(!Number.isFinite(latest)||now-latest>AIMS_MAX_AGE_MS||!points.has(latest))
  return {...base,reason:"Latest rain reading stale or unverified"};
 const start=rainfallReportingStart(now),reset9=cfg[2];
 const hour=windowTotal(points,latest-HOUR,latest,reset9);
 let since=null;
 if(latest>start&&dayOfSample(latest)===start){
  if(!reset9){
   // Yongala has a different counter reset: exact 09:00 baseline and
   // complete monotonic QC sequence only. Do not borrow the 9am convention.
   since=windowTotal(points,start,latest,false);
  }else{
   // Ten station counters are daily at 09:00 AEST (audited table history).
   // The 09:00 closing sample belongs to yesterday, and is never reused.
   // Suppress unexpected decreases within the visible current reporting day.
   const current=[...points].filter(([t])=>t>start&&t<=latest).sort((a,b)=>a[0]-b[0]);
   if(current.every((v,i)=>!i||v[1].value>=current[i-1][1].value)){
    const p=points.get(latest);
    since={mm:round(p.value),fromUtc:new Date(start).toISOString(),observedUtc:new Date(latest).toISOString(),
     quality:p.flag,method:"AIMS 09:00 daily accumulation"};
   }
  }
 }
 return {...base,reason:hour&&since?"Current":hour||since?"Partial period coverage":"No complete verified period",
  lastHour:hour,since9am:since,reset9};
}
// One station-detail GET per reviewed station, three concurrently; no API key,
// no paid service, no hourly aggregated data used. A failed station is not zero.
export async function fetchAimsRainfall(fetchImpl=globalThis.fetch,{now=()=>Date.now()}={}){
 const result=new Array(AIMS_QLD_IDS.length);let cursor=0;
 const worker=async()=>{while(cursor<result.length){
  const i=cursor++,id=AIMS_QLD_IDS[i];
  try{const r=await fetchImpl("https://api.aims.gov.au/weather/station/"+id,
    {mode:"cors",cache:"no-store",signal:AbortSignal.timeout(18000)});
   if(!r.ok)throw Error("HTTP "+r.status);
   result[i]=parseAimsRainStation(await r.json(),id,now());
  }catch{result[i]=unavailable(id,"Station request unavailable");}
 }};
 await Promise.all(Array.from({length:3},worker));return result;
}
export function currentAimsRain(row,period,now=Date.now()){
 const r=row?.[period],at=Date.parse(r?.observedUtc);
 if(!r||!validNumber(r.mm)||!Number.isFinite(at)||at>now+300000||now-at>AIMS_MAX_AGE_MS)return null;
 if(period==="since9am"&&Date.parse(r.fromUtc)!==rainfallReportingStart(now))return null;
 return r;
}
export function summariseAimsRain(rows,now=Date.now()){
 const period=p=>rows.map(row=>({row,reading:currentAimsRain(row,p,now)})).filter(x=>x.reading)
  .sort((a,b)=>b.reading.mm-a.reading.mm||a.row.name.localeCompare(b.row.name));
 const day=period("since9am"),hour=period("lastHour");
 return {dayPeak:day[0]??null,hourPeak:hour[0]??null,dayCount:day.length,hourCount:hour.length,
  total:AIMS_QLD_IDS.length,failed:rows.filter(x=>x.reason==="Station request unavailable").length};
}
