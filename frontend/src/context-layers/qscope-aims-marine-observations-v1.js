// AIMS public weather portal latest readings, complementary research observations.
// Never merge research-station means with BoM gusts or warnings.
import {parseUtc,windSeverity} from "./qscope-bom-wind-observation-model-v1.js";
export const AIMS_URL="https://api.aims.gov.au/weather/latestreadings";
export const AIMS_PORTAL="https://weather.aims.gov.au/#/overview";
export const AIMS_REFRESH_MS=10*60000;
export const AIMS_MAX_AGE_MS=30*60000;
// Reviewed live portal station IDs, not administrative district assignments.
export const AIMS_QLD_IDS=Object.freeze([1,2381,3,4,6,130,1166,2601,5,921,1165]);
const ids=new Set(AIMS_QLD_IDS);
const online=v=>v===true||v==="true";
const number=v=>typeof v==="number"&&Number.isFinite(v);
const fields={
 wind:["WindSpeedAverage","km/h",0,350],
 direction:["WindDirection","dir deg",0,360],
 pressure:["AirPressure","hpa",800,1100],
 air:["AirTemperature","°C",-20,65],
 water:["WaterTemperature","°C",-5,50]
};
export function aimsReading(station,key,now=Date.now()){
 const x=station?.readings?.[key];
 if(!station?.online||!x?.online||!["Good","Probably Good"].includes(x.flag)||
    !number(x.value)||!x.observedUtc)return null;
 const age=now-Date.parse(x.observedUtc);
 return age>=-5*60000&&age<=AIMS_MAX_AGE_MS?x:null;
}
export function parseAimsLatest(payload){
 if(!Array.isArray(payload)||!payload.length||payload.length>500)throw Error("Invalid AIMS weather payload");
 const seen=new Set(),records=[];
 for(const s of payload){
  if(!ids.has(s?.site_id))continue;
  if(!number(s.latitude)||!number(s.longitude)||s.latitude> -8||s.latitude< -30||
    s.longitude<137||s.longitude>156||typeof s.site_name!=="string"||!s.site_name.trim()||
    !s.series||typeof s.series!=="object"||seen.has(s.site_id))throw Error("Invalid or duplicate AIMS station");
  seen.add(s.site_id);
  const readings={};
  for(const [key,[param,unit,min,max]] of Object.entries(fields)){
   const t=s.series[param],d=t?.data;
   // Explicit 10-minute scalar mean only. No inferred gust/daily maximum.
   if(t?.uomSymbol?.toLowerCase()!==unit.toLowerCase()||
     (key==="wind"&&!/scalar\s+avg\s+10\s*min/i.test(t.series_name??""))||
     !number(d?.qc)||d.qc<min||d.qc>max)continue;
   const observedUtc=parseUtc(d.date);
   if(!observedUtc)continue;
   readings[key]={value:d.qc,observedUtc,flag:d.flag,online:online(t.status?.online),
    seriesName:String(t.series_name??"")};
  }
  records.push({id:"aims:"+s.site_id,siteId:s.site_id,name:s.site_name.trim().slice(0,110),
    latitude:s.latitude,longitude:s.longitude,online:online(s.status?.online),readings,
    source:"AIMS",sourceUrl:"https://weather.aims.gov.au/#/station/"+s.site_id});
 }
 if(!records.length)throw Error("No recognised Queensland AIMS stations");
 return records;
}
export async function fetchAimsMarine(fetchImpl=globalThis.fetch){
 const response=await fetchImpl(AIMS_URL,{mode:"cors",cache:"no-store",signal:AbortSignal.timeout(15000)});
 if(!response.ok)throw Error("AIMS weather HTTP "+response.status);
 return parseAimsLatest(await response.json());
}
export function summariseAims(rows,now=Date.now()){
 const wind=rows.map(station=>({station,reading:aimsReading(station,"wind",now)})).filter(x=>x.reading)
  .sort((a,b)=>b.reading.value-a.reading.value||a.station.name.localeCompare(b.station.name));
 const pressure=rows.map(station=>({station,reading:aimsReading(station,"pressure",now)})).filter(x=>x.reading)
  .sort((a,b)=>a.reading.value-b.reading.value||a.station.name.localeCompare(b.station.name));
 const counts={gale:0,destructive:0};
 for(const x of wind){const severity=windSeverity(null,x.reading.value);if(severity in counts)counts[severity]++;}
 return {windPeak:wind[0]??null,pressureLow:pressure[0]??null,windCount:wind.length,
  pressureCount:pressure.length,counts,total:AIMS_QLD_IDS.length,reported:rows.length};
}
export function aimsCompass(d){
 return number(d)?["N","NNE","NE","ENE","E","ESE","SE","SSE","S","SSW","SW","WSW","W","WNW","NW","NNW"][Math.round(d/22.5)%16]:null;
}
