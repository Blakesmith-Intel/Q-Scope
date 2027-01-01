// Official BoM Days ahead product. Q-SCOPE does not generate probabilities,
// tracks, impact forecasts or warning levels. Only the display groups the
// original consecutive 12-hour steps in pairs.
export const OUTLOOK_SOURCE="https://api.bom.gov.au/apikey/v1/mapping/geojson/tropical_cyclone";
export const OUTLOOK_PAGE="https://www.bom.gov.au/weather-and-climate/specialised-forecasts-and-observations/tropical-cyclone#days-ahead";
export const OUTLOOK_MIRROR="https://raw.githubusercontent.com/Blakesmith-Intel/Q-Scope/cyclone-outlook-data-v1/outlook-current.json";
export const OUTLOOK_RELAY="https://stormtracker-bom-relay.stormtracker-bom-relay.workers.dev/bom-cyclone-outlook";
export const OUTLOOK_SCHEMA="QScopeBoMCycloneOutlookV1";
export const OUTLOOK_REFRESH_MS=30*60000;
export const OUTLOOK_RETRY_MS=5*60000;
export const OUTLOOK_FRESH_MS=18*3600000;
export const OUTLOOK_RETAIN_MS=30*3600000;
const HALF_DAY=12*3600000;
const iso=v=>typeof v==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(v)&&Number.isFinite(Date.parse(v));
const clean=v=>typeof v==="string"?v.trim():"";
const validClock=(v,now,age)=>iso(v)&&Date.parse(v)<=now+300000&&now-Date.parse(v)<=age;
export const BOM_OUTLOOK_COLOURS=Object.freeze({
 "Very Low":{background:"#faedc8",foreground:"#1e1e1e"},
 "Low":{background:"#fdcc8a",foreground:"#1e1e1e"},
 "Moderate":{background:"#fc8d59",foreground:"#1e1e1e"},
 "High":{background:"#e34f33",foreground:"#ffffff"}
});
const ratings=new Set([...Object.keys(BOM_OUTLOOK_COLOURS),"None","Not Available"]);
function cell(v,time,{rendered=false}={}){
 if(!v||v.time!==time||!ratings.has(v.probabilityOfTcRating))throw Error("Invalid BoM probability cell");
 const rating=v.probabilityOfTcRating,value=v.probabilityOfTc;
 if(rating==="Not Available"){
  if(value!=null&&value!==-1)throw Error("Unexpected unavailable probability");
  return {time,rating,value:null};
 }
 if(rendered&&rating==="Very Low"&&value==="<5")return {time,rating,value};
 if(typeof value!=="number"||!Number.isFinite(value)||value<0||value>100)throw Error("Invalid BoM probability");
 // Validate source classification, never derive or substitute the rating.
 if(!(rating==="None"&&value===0||rating==="Very Low"&&value>=0&&value<5||rating==="Low"&&value>=5&&value<=20||rating==="Moderate"&&value>=20&&value<=50||rating==="High"&&value>=50))throw Error("Inconsistent BoM probability and rating");
 return {time,rating,value};
}
function validTimeRange(times,created){
 return Array.isArray(times)&&times.length===14&&times.every((t,i)=>iso(t)&&(!i||Date.parse(t)-Date.parse(times[i-1])===HALF_DAY))&&Date.parse(times[0])>=Date.parse(created)-HALF_DAY&&Date.parse(times[0])<=Date.parse(created)+2*HALF_DAY;
}
// Operational area screen only, NOT an impact area or inferred cyclone track.
// Includes QLD, Gulf of Carpentaria and Coral Sea to BoM's eastern domain.
// Confidence polygons are used at their original published locations.
const BOXES=[[138,-29.2,154,-10],[136,-18.5,142.5,-9.5],[142,-29.2,160,-8]];
const GEOG_TEXT=/\b(?:Queensland|Coral Sea|Gulf of Carpentaria|Cape York(?: Peninsula)?|Torres Strait)\b/i;
const inside=(p,b)=>p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3];
function coord(p){return Array.isArray(p)&&p.length>=2&&p.slice(0,2).every(Number.isFinite)&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;}
function crosses(a,b,box){
 let lo=0,hi=1;
 for(let i=0;i<2;i++){
  const d=b[i]-a[i];
  if(!d){if(a[i]<box[i]||a[i]>box[i+2])return false;continue;}
  const q=(box[i]-a[i])/d,r=(box[i+2]-a[i])/d;
  lo=Math.max(lo,Math.min(q,r));hi=Math.min(hi,Math.max(q,r));if(lo>hi)return false;
 }
 return true;
}
function ringHasPoint(r,p){
 let inRing=false;for(let i=0,j=r.length-1;i<r.length;j=i++){
  const a=r[i],b=r[j];if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inRing=!inRing;
 }return inRing;
}
function geography(g){
 if(g?.type==="Point"&&coord(g.coordinates))return BOXES.some(b=>inside(g.coordinates,b));
 const polys=g?.type==="Polygon"?[g.coordinates]:g?.type==="MultiPolygon"?g.coordinates:null;
 if(!Array.isArray(polys)||!polys.length)throw Error("Unknown BoM confidence geometry");
 let hit=false;
 for(const poly of polys){
  if(!Array.isArray(poly)||!poly.length)throw Error("Invalid BoM confidence polygon");
  for(const r of poly)if(!Array.isArray(r)||r.length<4||!r.every(coord)||r[0][0]!==r.at(-1)[0]||r[0][1]!==r.at(-1)[1])throw Error("Invalid BoM confidence ring");
  for(const box of BOXES){
   const [w,s,e,n]=box;
   if(poly.some(r=>r.some((p,i)=>inside(p,box)||i>0&&crosses(r[i-1],p,box)))||[[w,s],[e,s],[e,n],[w,n]].some(p=>ringHasPoint(poly[0],p)&&!poly.slice(1).some(r=>ringHasPoint(r,p))))hit=true;
  }
 }
 return hit;
}
export function decodeBoMOutlook(raw,now=Date.now()){
 if(!raw||raw.errorMessage!==null||!validClock(raw.createdTime,now,OUTLOOK_FRESH_MS)||!Array.isArray(raw.disturbances)||raw.disturbances.length>30)throw Error("BoM cyclone outlook unavailable");
 const times=raw.timeRange;
 if(!(validTimeRange(times,raw.createdTime)||raw.disturbances.length===0&&Array.isArray(times)&&times.length===0))throw Error("Invalid BoM half-day periods");
 const byId=new Map(),systems=[],seen=new Set();
 for(const set of [raw.confidenceAreas,raw.activeDisturbanceLocations]){
  if(set?.type!=="FeatureCollection"||!Array.isArray(set.features)||set.features.length>2000)throw Error("Invalid BoM geographic dataset");
  for(const f of set.features){
   const id=f?.properties?.disturbanceId;
   if(typeof id!=="string"||!id||f.type!=="Feature")throw Error("Missing forecast system identity");
   if(set===raw.confidenceAreas&&!times.includes(f.properties.time))throw Error("Unmatched forecast confidence time");
   const match=geography(f.geometry);byId.set(id,Boolean(byId.get(id)||match));
  }
 }
 for(const d of raw.disturbances){
  const id=clean(d.disturbanceId),name=clean(d.fullName),headline=clean(d.headline);
  if(!id||seen.has(id)||!name||name.length>120||!headline||headline.length>600||!iso(d.issueTime)||Date.parse(d.issueTime)>Date.parse(raw.createdTime)+300000||!Array.isArray(d.remarks)||!d.remarks.every(r=>typeof r==="string"))throw Error("Invalid BoM disturbance identity");
  seen.add(id);
  const named=GEOG_TEXT.test([headline,...d.remarks].join(" "));
  if(!named&&!byId.has(id))throw Error("Unlocated BoM disturbance — relevance unverified");
  if(!named&&!byId.get(id))continue;
  if(!validClock(d.issueTime,now,OUTLOOK_FRESH_MS)||!Array.isArray(d.probabilityOfTcData)||d.probabilityOfTcData.length!==times.length)throw Error("Stale or incomplete BoM disturbance");
  const entries=new Map(d.probabilityOfTcData.map(v=>[v.time,v]));
  if(entries.size!==times.length)throw Error("Duplicate BoM forecast time");
  systems.push({id,name,headline,issueUtc:d.issueTime,steps:times.map(t=>cell(entries.get(t),t))});
 }
 if([...byId.keys()].some(id=>!seen.has(id)))throw Error("Orphaned forecast geography");
 return {schema:OUTLOOK_SCHEMA,sourceUrl:OUTLOOK_SOURCE,createdUtc:raw.createdTime,checkedUtc:new Date(now).toISOString(),systems,timeRange:times};
}
// Revalidate the normalized relay data, including timestamps, original
// probabilities and completeness, before ever replacing the last good data.
export function validOutlookSnapshot(x,now=Date.now(),{retained=false}={}){
 try{
  const age=retained?OUTLOOK_RETAIN_MS:OUTLOOK_FRESH_MS;
  if(x?.schema!==OUTLOOK_SCHEMA||![OUTLOOK_SOURCE,OUTLOOK_PAGE].includes(x.sourceUrl)||!validClock(x.createdUtc,now,age)||!validClock(x.checkedUtc,now,age)||Date.parse(x.checkedUtc)<Date.parse(x.createdUtc)||!Array.isArray(x.systems)||x.systems.length>30)return false;
  if(!(validTimeRange(x.timeRange,x.createdUtc)||!x.systems.length&&Array.isArray(x.timeRange)&&!x.timeRange.length))return false;
  const ids=new Set();
  for(const s of x.systems){
   if(!clean(s.id)||ids.has(s.id)||!clean(s.name)||s.name.length>120||!clean(s.headline)||s.headline.length>600||!validClock(s.issueUtc,now,age)||Date.parse(s.issueUtc)>Date.parse(x.createdUtc)+300000||!Array.isArray(s.steps)||s.steps.length!==x.timeRange.length)return false;
   ids.add(s.id);
   for(let i=0;i<s.steps.length;i++){
    const v=s.steps[i];cell({time:v.time,probabilityOfTcRating:v.rating,probabilityOfTc:v.value},x.timeRange[i],{rendered:x.sourceUrl===OUTLOOK_PAGE});
   }
  }
  return true;
 }catch{return false;}
}
export function dailyOutlookPairs(steps,now=0){
 if(steps.length!==14)return [];
 const pairs=[];
 for(let i=0;i<steps.length;i+=2){
  const pair=steps.slice(i,i+2);
  // Do not silently turn an expired forecast step or unavailable cell into
  // a zero. Never claim a two-step maximum for an incomplete pair; expired
  // pairs are marked as such, not reclassified after the first step.
  const available=pair.filter(v=>v.value!=null);
  const chosen=available.reduce((best,v)=>!best||(v.value==="<5"?4.999:v.value)>(best.value==="<5"?4.999:best.value)?v:best,null);
  pairs.push({from:pair[0].time,to:pair[1].time,value:chosen?.value??null,rating:chosen?.rating??"Not Available",partial:available.length!==2,expired:pair.every(v=>Date.parse(v.time)<now),original:pair});
 }
 return pairs;
}
export function outlookValue(cell){
 if(cell.value==null)return "—";
 if(cell.rating==="Very Low")return "<5%";
 return cell.value+"%";
}
export function outlookDatePair(from,to){
 const d=new Intl.DateTimeFormat("en-AU",{timeZone:"Australia/Brisbane",day:"numeric",month:"short"});
 const a=d.format(new Date(from)),b=d.format(new Date(to));
 if(a===b)return a;
 const [ad,am]=a.split(" "),[bd,bm]=b.split(" ");
 return am===bm?ad+"–"+bd+" "+bm:a+"–"+b;
}
export function outlookPresentation({clear,hasAdvice,snapshot,failed,now=Date.now()}){
 if(hasAdvice||!clear)return {mode:"warning"};
 const good=validOutlookSnapshot(snapshot,now,{retained:true});
 if(!good)return {mode:"unavailable"};
 const delayed=failed||!validOutlookSnapshot(snapshot,now)||now-Date.parse(snapshot.checkedUtc)>2*OUTLOOK_REFRESH_MS;
 if(!snapshot.systems.length)return {mode:delayed?"unavailable":"clear"};
 if(!snapshot.systems.some(s=>s.steps.some(v=>v.value!=null&&Date.parse(v.time)>=now)))return {mode:"unavailable"};
 return {mode:"outlook",delayed,systems:snapshot.systems};
}

// The scheduled independent collector publishes only strictly validated
// official BoM data. Use its fresh source clock first; the existing Worker
// is the independent on-demand fallback, never a new forecasting source.
export async function fetchVerifiedOutlook(fetcher=fetch,previous=null,now=Date.now()){
 let retained=validOutlookSnapshot(previous,now,{retained:true})?previous:null;
 for(const [url,transport] of [[OUTLOOK_MIRROR,"collector"],[OUTLOOK_RELAY,"relay"]]){
  try{
   const r=await fetcher(url,{cache:"no-store",signal:AbortSignal.timeout(transport==="collector"?8000:18000)});
   if(!r.ok)throw Error("Outlook unavailable");
   const x=await r.json();
   if(!validOutlookSnapshot(x,now,{retained:true}))throw Error("Unverified outlook");
   const newer=!retained||Date.parse(x.createdUtc)>Date.parse(retained.createdUtc)||Date.parse(x.createdUtc)===Date.parse(retained.createdUtc)&&Date.parse(x.checkedUtc)>=Date.parse(retained.checkedUtc);
   if(!newer)continue;
   if(validOutlookSnapshot(x,now)&&now-Date.parse(x.checkedUtc)<=2*OUTLOOK_REFRESH_MS)return {snapshot:x,transport,delayed:false};
   retained=x;
  }catch{}
 }
 return {snapshot:retained,transport:null,delayed:true};
}
