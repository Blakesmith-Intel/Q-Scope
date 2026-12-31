import {RAIL_STATIONS,PORT_POINTS} from "./qscope-transport-reference-v1.js?v=20261231";
export const TRANSPORT_SCHEMA="QScopeCriticalTransportV1",TRANSPORT_REFRESH_MS=600000;
export const TRANSPORT_SOURCES=Object.freeze({
 rail:"https://www.queenslandrailtravel.com.au/ServiceUpdates/Pages/default.aspx",
 marine:"https://qldmaritime.msq.qld.gov.au/"
});
export const TRANSPORT_MIRROR="https://raw.githubusercontent.com/Blakesmith-Intel/Q-Scope/transport-data-v1/";
export const TRANSPORT_RELAY="https://stormtracker-bom-relay.stormtracker-bom-relay.workers.dev/qscope-critical-transport";
export const TRANSPORT_COLOURS={cancelled:"#ff7878",advice:"#ffd43b",watch:"#ff9b36",emergency:"#ff575f",closed:"#ff575f"};
export const text=v=>String(v??"").replace(/\u200b|\u200c|\u200d|\ufeff/g,"").replace(/\s+/g," ").trim();
export function plainHtml(v){
 return text(String(v??"").replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi," ").replace(/<[^>]*>/g," ").replace(/&#(\d+);/g,(_,n)=>Number(n)<=0x10ffff?String.fromCodePoint(Number(n)):" ").replace(/&#x([0-9a-f]+);/gi,(_,n)=>parseInt(n,16)<=0x10ffff?String.fromCodePoint(parseInt(n,16)):" ").replace(/&nbsp;|&ensp;|&emsp;/gi," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&apos;/g,"'"));
}
export function providerArray(x){if(typeof x==="string")x=JSON.parse(x);if(!Array.isArray(x))throw Error("Unexpected QR list");return x;}
export function featureCollection(x){if(typeof x==="string")x=JSON.parse(x);if(x?.type!=="FeatureCollection"||!Array.isArray(x.features))throw Error("Unexpected MSQ collection");return x;}
export function qrDate(v){
 const m=String(v??"").match(/^(\d{1,2})\/(\d{1,2})\/(\d{4}) (\d{1,2}):(\d{2}):(\d{2}) (AM|PM)$/i);
 if(!m)return NaN;
 const [mo,d,y,h,min,s]=m.slice(1,7).map(Number);
 return Date.UTC(y,mo-1,d,h%12+(m[7].toUpperCase()==="PM"?12:0)-10,min,s);
}
const lookup=v=>text(String(v??"").split(";#").at(-1));
const ids=v=>String(v??"").split(";#").filter((_,i)=>i%2===1).map(text);
const iso=t=>Number.isFinite(t)?new Date(t).toISOString():null;
const date=v=>{const m=String(v??"").match(/^\/Date\((\d+)\)\/$/);return m?Number(m[1]):Date.parse(v);};
const point=v=>Array.isArray(v)&&v.length===2&&v.every(Number.isFinite)&&v[0]>=137&&v[0]<=154&&v[1]>=-30&&v[1]<=-9?v:null;
const lower=v=>text(v).toLowerCase();
const statusEligible=v=>/^(disrupted service|cancelled|canceled|alert)$/i.test(text(v));
const cancel=/\b(?:cancelled|canceled|cancellation)\b/i;
const tentative=/\b(?:may|might|could|possible|potential|anticipated|if)\b.{0,35}\b(?:cancelled|canceled|cancellation)\b/i;
const exclusions=/\b(?:planned (?:track |network )?maintenance|scheduled maintenance|industrial action|routine maintenance|timetable change)\b/i;
const partialCancellation=/\b(?:part(?:ial)? cancellation|partially cancelled|cancelled between|will terminate at|will commence from|commencing from|terminating at)\b/i;
const alternative=/\b(?:coach|bus|alternative transport|replacement transport|replacement service|alternate transport|alternative travel|alternative arrangements|alternate arrangements|flight|air travel|taxi)\b.{0,55}\b(?:available|arranged|provided|operate|organised|organized|will run|will be|booked)\b|\b(?:arranged|organised|organized|provided|operating)\b.{0,40}\b(?:coach|bus|alternative transport|replacement transport|replacement service|flight|taxi)\b/i;
const noAlternative=/\b(?:no (?:alternative|alternate|replacement) (?:transport|travel|services?|arrangements)(?: (?:is|are|will be))? (?:available|provided|arranged|possible)|no (?:coach|bus)(?: or (?:coach|bus))? replacement(?:s)?(?: (?:is|are|will be))? (?:available|provided|arranged|possible)|(?:alternative|replacement) transport (?:is|will be) (?:unavailable|not available|not provided)|unable to (?:provide|arrange) (?:alternative|replacement|coach|bus) (?:transport|services?|replacements?))\b/i;
const reasonRules=[
 ["Flooding",/\b(?:flood(?:ing|ed|waters?)?|inundation|washout|washed out)\b/i],
 ["Fire",/\b(?:bushfire|wildfire|grassfire|fire)\b/i],
 ["Severe weather",/\b(?:cyclone|severe weather|storm|extreme heat|excessive heat|landslide|weather event|heavy rain)\b/i],
 ["Police / emergency incident",/\b(?:police incident|police operation|emergency incident|emergency services|fatality|collision|derailment|incident)\b/i],
 ["Network incident",/\b(?:track damage|track fault|network fault|infrastructure damage|signalling failure|signal failure|mechanical failure)\b/i]
];
const cause=s=>reasonRules.find(([,re])=>re.test(s))?.[0]??null;
export function qrCandidates(pages,now){
 return pages.filter(p=>statusEligible(p.qrt_Status)&&!exclusions.test(text(p.qrt_SummaryMessage))&&
   Number.isFinite(qrDate(p.qrt_StartServiceDate))&&Number.isFinite(qrDate(p.qrt_EndServiceDate))&&
   qrDate(p.qrt_StartServiceDate)<=now&&qrDate(p.qrt_EndServiceDate)>=now&&
   lower(p.qrt_CoachReplacement)!=="true"&&!partialCancellation.test(text(p.qrt_SummaryMessage))&&
   !tentative.test(text(p.qrt_SummaryMessage))&&
   (cancel.test(text(p.qrt_SummaryMessage))||lower(p.qrt_Status)==="cancelled"||lower(p.qrt_Status)==="canceled"||lower(p.qrt_Status)==="disrupted service"));
}
export function qrDetailBody(html){
 const m=String(html).match(/id=["']ctl00_PlaceHolderMain_Content__ControlWrapper_RichHtmlField["'][^>]*>([\s\S]*?)(?:<div[^>]+id=["']ctl00_PlaceHolderMain_|<\/div>\s*<\/div>\s*<\/div>\s*<\/div>)/i);
 if(!m)throw Error("QR notice body missing");
 return plainHtml(m[1]);
}
export function qrNoticeUrl(ref){
 if(!/^\/ServiceUpdates\/Pages\/[\w%().-]+\.aspx$/i.test(String(ref??"")))return null;
 return new URL(ref,TRANSPORT_SOURCES.rail).href;
}
export function normaliseRail(pages,services,details,now){
 const records=new Map();let unresolved=0;
 const byId=new Map(services.map(s=>[lower(s.Title),s]));
 for(const p of qrCandidates(pages,now)){
  const url=qrNoticeUrl(p.FileRef),detail=details.get(p.FileRef);
  if(!url||typeof detail!=="string"){unresolved++;continue;}
  const summary=text(p.qrt_SummaryMessage),combined=summary+" "+detail;
  if(exclusions.test(combined)||partialCancellation.test(summary)||tentative.test(combined)||!cancel.test(combined))continue;
  // Negative evidence is evaluated separately so "no coach replacement available"
  // does not itself match the positive availability expression.
  if(lower(p.qrt_CoachReplacement)!=="false") {unresolved++;continue;}
  if(alternative.test(combined.replace(new RegExp(noAlternative.source,"gi")," ")))continue;
  if(!noAlternative.test(combined)){unresolved++;continue;}
  const reason=cause(combined);if(!reason){unresolved++;continue;}
  const affected=ids(p.qrt_ServiceIds);if(!affected.length){unresolved++;continue;}
  for(const id of affected){
   const s=byId.get(lower(id));if(!s){unresolved++;continue;}
   const origin=lookup(s.qrt_Origin),destination=lookup(s.qrt_Destination),service=lookup(s.qrt_ServiceLine);
   if(!origin||!destination||!service){unresolved++;continue;}
   const start=iso(qrDate(p.qrt_StartServiceDate)),end=iso(qrDate(p.qrt_EndServiceDate));
   const route=origin+" → "+destination,key=lower(id)+"|"+start;
   records.set(key,{id:key,kind:"rail",label:service,location:origin,destination,route,level:"cancelled",reason,
    sourceUrl:url,affectedFrom:start,affectedTo:end,resumption:null,updatedAt:null,
    coordinates:point(RAIL_STATIONS[lower(origin)]),positionType:"Scheduled departure station",replacement:"No alternative transport confirmed",serviceId:id});
  }
 }
 return {records:[...records.values()].sort((a,b)=>a.affectedFrom.localeCompare(b.affectedFrom)||a.route.localeCompare(b.route)),unresolved};
}
const PORT_NAMES=[...new Set([...Object.keys(PORT_POINTS),"amrun","bowen","daintree river","noosa","port douglas","southport","whitsundays"])].sort((a,b)=>b.length-a.length);
function canonicalLocations(v){
 let s=lower(v);const matches=[];
 for(const name of PORT_NAMES){
  const re=new RegExp("\\b"+name+"\\b","i");
  if(re.test(s)){matches.push(name);s=s.replace(re," ".repeat(name.length));}
 }
 return matches;
}
const displayPort=n=>n.replace(/\b\w/g,s=>s.toUpperCase());
function marineLevel(v){
 const s=lower(v);
 if(/\b(?:port open|all clear|no impacts)\b/.test(s))return "clear";
 if(/\b(?:emergency warning|red alert)\b/.test(s))return "emergency";
 if(/\b(?:port (?:is )?closed|port closure|closed to all (?:traffic|vessels)|pilotage area (?:is )?closed)\b/.test(s))return "closed";
 if(/\b(?:watch\s*(?:and|&)\s*act|orange alert)\b/.test(s))return "watch";
 if(/^(?:advice(?:\s*\(yellow\))?\b|yellow alert\b)|\b(?:advice\s*\(yellow\)|yellow\s*[-:]?\s*advice|yellow alert)\b/.test(s))return "advice";
 return null;
}
const priority={advice:1,watch:2,emergency:3,closed:4,clear:0};
const badMarine=/\b(?:exclusion zone|fireworks|notice to mariners)\b/i;
function specificMarineLevel(top,typed,body){
 // Only a structured warning field / heading, or explicit whole-port closure
 // in the opening sentence; never unrelated "advice" in general prose.
 const first=String(body??"").split(/[\r\n]/).find(x=>text(x))??"";
 if(badMarine.test(top+" "+typed)&&!/(?:emergency warning|watch\s*(?:and|&)\s*act|yellow alert|red alert|orange alert|port closed|all clear)/i.test(top+" "+typed+" "+first))return null;
 const t=marineLevel(typed)||marineLevel(top)||marineLevel(first);
 return t;
}
function explicitClosure(s){return /\b(?:port (?:is )?closed|port closure|closed to all (?:traffic|vessels)|pilotage area (?:is )?closed)\b/i.test(s);}
export function normaliseMarine(impacts,bulletins,now){
 const entries=[];let unresolved=0;
 const fc=featureCollection(impacts),bc=featureCollection(bulletins);
 for(const f of fc.features){
  const p=f.properties;if(!p||Number(p.group_id)!==6191||f.geometry?.type!=="Point")continue;
  const response=Object.fromEntries((Array.isArray(p.responses)?p.responses:[]).map(r=>[r.key,r.value]));
  const information=String(response.Information??""),typed=text(response["Maritime Impact type"]);
  const level=specificMarineLevel(text(p.outage_type),typed,information);if(!level)continue;
  const at=date(p.updated_on??p.added_on);if(!Number.isFinite(at)){unresolved++;continue;}
  if(p.publication_start&&date(p.publication_start)>now||p.publication_end&&date(p.publication_end)<now)continue;
  const loc=text(p.road_name),names=canonicalLocations(loc);
  if(!loc){unresolved++;continue;}
  for(const n of names.length?names:[lower(loc)]){
   const coords=names.length<=1?point(f.geometry.coordinates)||point(PORT_POINTS[n]):point(PORT_POINTS[n]);
   entries.push({id:"marine:"+n,kind:"marine",location:names.length?displayPort(n):loc,label:names.length?displayPort(n):loc,level,
    closed:level==="closed"||level==="emergency"&&explicitClosure(information+" "+typed),reason:cause(information)||"Maritime safety",
    sourceUrl:TRANSPORT_SOURCES.marine,updatedAt:iso(at),affectedFrom:iso(date(p.start_date)),resumption:null,
    coordinates:coords,positionType:names.length<=1&&point(f.geometry.coordinates)?"MSQ published warning/impact point":"Representative port location",
    sourceType:"impact",notice:text(information.split(/\r?\n/)[0]).slice(0,180),_at:at});
  }
 }
 for(const f of bc.features){
  const p=f.properties;if(!p||Number(p.group_id)!==6191)continue;
  const title=text(p.title),level=specificMarineLevel(title,"","");if(!level)continue;
  const at=date(p.updated??f.temporal?.lastupdated??p.created);if(!Number.isFinite(at)){unresolved++;continue;}
  const names=canonicalLocations(title),info=plainHtml(p.description);
  const list=names.length?names:[lower(title)];
  for(const n of list){
   const previous=entries.filter(r=>r.id==="marine:"+n&&r.coordinates).sort((a,b)=>b._at-a._at)[0];
   entries.push({id:"marine:"+n,kind:"marine",location:names.length?displayPort(n):title,label:names.length?displayPort(n):title,level,
    closed:level==="closed"||level==="emergency"&&explicitClosure(title+" "+info),reason:cause(title+" "+info)||"Maritime safety",
    sourceUrl:TRANSPORT_SOURCES.marine,updatedAt:iso(at),affectedFrom:null,resumption:null,
    coordinates:previous?.coordinates||point(PORT_POINTS[n]),positionType:previous?.positionType||"Representative port location",
    sourceType:"bulletin",notice:title.slice(0,180),_at:at});
  }
 }
 // Most recent explicitly published status per location. Clear/open and advice
 // after red supersede old statuses; never infer closure from a local restriction.
 const byLocation=new Map();
 for(const r of entries){
  const old=byLocation.get(r.id);
  if(!old||r._at>old._at||r._at===old._at&&(r.level==="clear"||priority[r.level]>priority[old.level]))byLocation.set(r.id,r);
 }
 const records=[...byLocation.values()].filter(x=>x.level!=="clear").map(({_at,...r})=>r)
  .sort((a,b)=>priority[b.level]-priority[a.level]||a.location.localeCompare(b.location));
 return {records,unresolved};
}
export function transportFace(phase){return ["road","rail","marine"][((phase%3)+3)%3];}
export function transportSummary(records,limit=3){
 const visible=records.slice(0,Math.max(0,limit));return {total:records.length,visible,remaining:records.length-visible.length};
}
// Only a fresh, fully verified empty dataset may assert a nil status.
export function transportEmptyMessage(kind,state){
 if(state.records.length)return null;
 if(state.verified!==true||state.unresolved!==0)return "Current status not verified";
 return kind==="rail"?"No current cancellations":"No current warnings";
}
export function validateTransport(payload,kind){
 if(payload?.schema!==TRANSPORT_SCHEMA||payload.kind!==kind||!Array.isArray(payload.records)||!Number.isFinite(Date.parse(payload.checkedAt))||
  !Number.isInteger(payload.unresolved)||payload.unresolved<0||payload.records.some(r=>r.kind!==kind||!r.id||!r.location||!r.level||
   !Object.hasOwn(TRANSPORT_COLOURS,r.level)||!String(r.sourceUrl).startsWith(TRANSPORT_SOURCES[kind].split("/").slice(0,3).join("/")+"/")||
   (r.coordinates!==null&&!point(r.coordinates))))throw Error("Invalid transport source");
 return payload;
}
export function createTransportStore(kind,{fetchImpl=globalThis.fetch,storage,now=()=>Date.now()}={}){
 const key="qscope.transport.v1."+kind;let snapshot=null,failed=false,inFlight=null;
 try{snapshot=validateTransport(JSON.parse(storage?.getItem(key)??"null"),kind);}catch{}
 const state=()=>({records:snapshot?.records??[],checkedAt:snapshot?.checkedAt??null,unresolved:snapshot?.unresolved??0,
  verified:!!snapshot&&!failed&&now()-Date.parse(snapshot.checkedAt)<=2*TRANSPORT_REFRESH_MS,failed});
 async function refresh(){
  if(inFlight)return inFlight;
  inFlight=(async()=>{try{
    let result=null;
    for(const url of [TRANSPORT_RELAY+"?kind="+kind,TRANSPORT_MIRROR+kind+".json?qscopeCheck="+Math.floor(now()/60000)]){
     try{
      const r=await fetchImpl(url,{signal:AbortSignal.timeout(20000),credentials:"omit",cache:"no-store"});
      if(!r.ok)throw Error("Transport HTTP "+r.status);
      const candidate=validateTransport(await r.json(),kind),t=Date.parse(candidate.checkedAt);
      if(t>now()+120000)throw Error("Future transport source");
      if(!snapshot||t>=Date.parse(snapshot.checkedAt))snapshot=candidate;
      if(now()-t<=2*TRANSPORT_REFRESH_MS){result=candidate;break;}
     }catch{}
    }
    failed=!result;
    if(snapshot)try{storage?.setItem(key,JSON.stringify(snapshot));}catch{}
   }catch{failed=true;}return state();})();
  try{return await inFlight;}finally{inFlight=null;}
 }
 return {state,refresh};
}
