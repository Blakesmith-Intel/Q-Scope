import {lightningEditions} from "./observed-lightning-playback-v1.js?v=20261212-lightning-v1";
export const MINUTE=60000,WINDOW=30*MINUTE,BIN=10*MINUTE;
export const BOUNDS=Object.freeze([138,-29.2,154,-9]);
export const PALETTES=Object.freeze({
  street:Object.freeze(["#474747","#9333ea","#5b21b6"]),
  satellite:Object.freeze(["#ffffff","#c084fc","#7959dc"])
});
export const paletteFor=id=>id==="street"?PALETTES.street:PALETTES.satellite;
export function ageBand(time,frame){
  const age=frame-time;
  return age>=0&&age<WINDOW?Math.floor(age/BIN):-1;
}
export function parseStrike(f){
  const p=f?.properties,xy=f?.geometry?.coordinates;
  const t=Date.parse(p?.timestamp);
  if(f?.geometry?.type!=="Point"||!Array.isArray(xy)||xy.length!==2||
    !Number.isFinite(xy[0])||!Number.isFinite(xy[1])||
    xy[0]<BOUNDS[0]||xy[0]>BOUNDS[2]||xy[1]<BOUNDS[1]||xy[1]>BOUNDS[3]||
    !Number.isFinite(t)||!f.id||!Number.isFinite(p?.amplitude))throw Error("Invalid lightning observation");
  // Live WFS contract verified C. (cloud), GS (ground stroke). Do not guess unknown classifications.
  const shape=p.type==="C."?"square":p.type==="GS"?(p.amplitude<0?"plus":p.amplitude>0?"cross":null):null;
  if(!shape)throw Error("Unrecognised lightning classification: "+p.type);
  return {key:JSON.stringify([t,xy[0],xy[1],p.type,p.amplitude]),t,lon:xy[0],lat:xy[1],shape};
}
export function windowPlan(names,frames,now){
  const times=frames.filter(Number.isFinite).sort((a,b)=>a-b);
  if(!times.length)return null;
  const start=Math.floor((times[0]-WINDOW)/BIN)*BIN,end=times.at(-1)+1;
  if(end-start>120*MINUTE||end>now+1000)throw Error("Lightning playback outside supported window");
  const editions=lightningEditions(names);
  if(!editions.length)throw Error("No lightning archive");
  const archiveEnd=editions.at(-1).editionMs;
  const map=new Map(editions.map(e=>[e.editionMs,e.name])),parts=[];
  for(let t=start;t<end;t+=BIN){
    if(t+BIN<=archiveEnd){
      const name=map.get(t+BIN);
      if(!name)throw Error("Lightning archive gap");
      parts.push({name,start:t,end:t+BIN,immutable:true});
    }else{
      if(t<now-55*MINUTE)throw Error("Live lightning coverage too old");
      parts.push({name:"wz:lightning_en_latest",start:t,end,immutable:false});
      break;
    }
  }
  return {start,end,parts};
}
export function mergeStrikes(parts){
  const unique=new Map();
  for(const rows of parts)for(const strike of rows)unique.set(strike.key,strike);
  return [...unique.values()].sort((a,b)=>a.t-b.t);
}
const ENDPOINT="https://geo.weatherzone.com.au/external-essential/ows";
export const PAGE_SIZE=2000,MAX_EVENTS=100000;
const CRS="urn:ogc:def:crs:OGC:1.3:CRS84";
const utc=t=>new Date(t).toISOString();
export async function fetchLightningPart(part,{fetchImpl=fetch,signal}={}){
  const rows=[],ids=new Set();let matched=null;
  // Freeze time bounds before paging mutable latest data. DURING is inclusive
  // at the service boundary; enforce the half-open observation bin ourselves.
  const filter="BBOX(SHAPE,"+BOUNDS.join(",")+",'"+CRS+"') AND timestamp DURING "+utc(part.start)+"/"+utc(part.end);
  for(let offset=0;;){
    const q=new URLSearchParams({service:"WFS",version:"2.0.0",request:"GetFeature",
      typeNames:part.name,outputFormat:"application/json",srsName:CRS,CQL_FILTER:filter,
      sortBy:"timestamp A",count:String(PAGE_SIZE),startIndex:String(offset)});
    const response=await fetchImpl(ENDPOINT+"?"+q,{mode:"cors",credentials:"omit",cache:"no-store",signal});
    if(!response.ok)throw Error("Lightning HTTP "+response.status);
    const json=await response.json(),n=Number(json.numberMatched??json.totalFeatures);
    if(!Number.isSafeInteger(n)||n<0||n>MAX_EVENTS||!Array.isArray(json.features)||
       (matched!==null&&matched!==n))throw Error("Incomplete or excessive lightning response");
    matched=n;
    if(json.features.length>PAGE_SIZE||offset+json.features.length>n||
      (!json.features.length&&offset<n))throw Error("Incomplete lightning page");
    for(const f of json.features){
      if(ids.has(f.id))throw Error("Duplicate lightning page");
      ids.add(f.id);
      const strike=parseStrike(f);
      if(strike.t<part.start||strike.t>part.end)throw Error("Lightning outside requested time");
      if(strike.t<part.end)rows.push(strike);
    }
    offset+=json.features.length;
    if(offset===n)return rows;
  }
}
export function selectStrikes(rows,frame){
  // rows is sorted by UTC at snapshot assembly. Avoid scanning inactive history
  // on each playback tick; select only the visible 30-minute range.
  const after=time=>{let lo=0,hi=rows.length;while(lo<hi){const mid=(lo+hi)>>>1;if(rows[mid].t<=time)lo=mid+1;else hi=mid;}return lo;};
  const start=after(frame-WINDOW),end=after(frame),out=[];
  for(let i=start;i<end;i++){const s=rows[i];out.push({...s,band:ageBand(s.t,frame)});}
  return out;
}
