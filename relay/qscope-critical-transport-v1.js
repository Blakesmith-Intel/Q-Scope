import {CACHE_SCHEMA,HEALTH_SCHEMA,readTransportSchedule,publishTransportAttempt} from "./qscope-transport-cache-v1.js";
import {TRANSPORT_SCHEMA,TRANSPORT_MIRROR,TRANSPORT_REFRESH_MS,validateTransport,providerArray,featureCollection,qrCandidates,qrNoticeUrl,qrDetailBody,normaliseRail,normaliseMarine} from "../frontend/src/context-layers/qscope-transport-model-v1.js";
const QR="https://www.queenslandrailtravel.com.au",MSQ="https://qldmaritime.msq.qld.gov.au";
const QR_QUERY=QR+"/SPWebApp/api/ContentQuery/GetItems";
const type="QRT Service Disruption Event Page";
export function qrQueries(now){
 const today=new Date(now+10*3600000).toISOString().slice(0,10),
 tomorrow=new Date(now+34*3600000).toISOString().slice(0,10);
 return [
 {WebUrl:QR,ListName:"QRT Services",ViewFields:["Title","qrt_ServiceLine","qrt_Direction","qrt_Destination","qrt_Origin"]},
 {WebUrl:QR+"/ServiceUpdates",ListName:"Pages",
  ViewFields:["Title","qrt_StartServiceDate","qrt_EndServiceDate","qrt_Status","qrt_ServiceIds","ContentType","FileRef","qrt_CoachReplacement","qrt_SummaryMessage"],
  Filters:[{Field:"ContentType",Operand:"Eq",FieldType:"Text",Values:[type],NextJoin:"And"},
   {Field:"qrt_EndServiceDate",Operand:"Geq",FieldType:"DateTime",IncludeTimeValue:false,Values:[today+"T00:00:00+10:00"],NextJoin:"And"},
   {Field:"qrt_StartServiceDate",Operand:"Leq",FieldType:"DateTime",IncludeTimeValue:false,Values:[tomorrow+"T00:00:00+10:00"]}],
  OrderByClauses:[{Field:"qrt_Status",Direction:"Asc"}],RowLimit:1000}
 ];
}
// The existing Worker compatibility date predates fetch_redirect_error.
// Manual redirect handling is supported; non-2xx responses fail closed below.
// Bounded diagnostics expose only stages, HTTP status and known failure
// classes. No credential, provider response body or internal stack is returned.
class TransportSourceError extends Error{
 constructor(stage,reason,status=null){super(reason+(status===null?"":" "+status));this.stage=stage;this.reason=reason;this.status=status;}
}
function transportFailure(error,stage){
 if(error instanceof TransportSourceError)return {stage:error.stage,reason:error.reason,...(error.status===null?{}:{status:error.status})};
 return {stage,reason:"source-validation-failed"};
}
async function payload(fetchImpl,url,options={},stage="provider"){
 let r;
 try{r=await fetchImpl(url,{...options,signal:AbortSignal.timeout(15000),headers:{Accept:"application/json",...options.headers},redirect:"manual"});}
 catch(error){throw new TransportSourceError(stage,["TimeoutError","AbortError"].includes(error?.name)?"timeout":"request-failed");}
 if(!r.ok)throw new TransportSourceError(stage,"http-error",r.status);
 try{return await r.json();}catch{throw new TransportSourceError(stage,"invalid-json");}
}
export async function retrieveRail(fetchImpl=fetch,now=Date.now()){
 const [services,pages]=await Promise.all(qrQueries(now).map((q,i)=>payload(fetchImpl,QR_QUERY,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(q)},i?"qr-disruptions":"qr-services").then(providerArray)));
 if(!services.length||services.some(s=>!s.Title||!s.qrt_ServiceLine)||pages.length>=1000||pages.some(p=>p.ContentType!==type||!p.FileRef||!p.qrt_Status||!p.qrt_StartServiceDate||!p.qrt_EndServiceDate))throw new TransportSourceError("qr-listing","incomplete-source");
 const candidates=qrCandidates(pages,now),details=new Map();
 // Query only possible unplanned cancellations; same official public published detail links.
 // Bound concurrent requests, and never treat a failed detail lookup as an all-clear.
 for(let i=0;i<candidates.length;i+=4)await Promise.all(candidates.slice(i,i+4).map(async p=>{
  try{const url=qrNoticeUrl(p.FileRef);if(!url)return;
   const r=await fetchImpl(url,{signal:AbortSignal.timeout(15000),redirect:"manual",headers:{Accept:"text/html"}});
   if(!r.ok)throw Error("QR detail "+r.status);
   details.set(p.FileRef,qrDetailBody(await r.text()));
  }catch{}
 }));
 if(candidates.some(p=>!details.has(p.FileRef)))throw new TransportSourceError("qr-details","incomplete-source");
 return normaliseRail(pages,services,details,now);
}
export async function retrieveMarine(fetchImpl=fetch,now=Date.now()){
 const [impacts,bulletins]=await Promise.all([payload(fetchImpl,MSQ+"/dashboard/dashOutages",{},"msq-impacts"),payload(fetchImpl,MSQ+"/dashboard/imsBulletin",{},"msq-bulletins")].map(p=>p.then(featureCollection)));
 for(const v of [impacts,bulletins]){
  if(!Number.isFinite(Date.parse(v.published))||v.features.some(f=>!f.properties||Number(f.properties.group_id)!==6191))throw new TransportSourceError("msq-listing","incomplete-source");
 }
 return normaliseMarine(impacts,bulletins,now);
}
// A single invocation shares a hard subrequest budget across both sources.
// The SQLite cache requires two write subrequests, and the cap preserves
// headroom beneath the free Worker's 50 subrequests per invocation.
export const MAX_SCHEDULED_PROVIDER_REQUESTS=42;
const freshTransport=(snapshot,now)=>!!snapshot&&Number.isFinite(Date.parse(snapshot.checkedAt))&&
 now-Date.parse(snapshot.checkedAt)>=-120000&&now-Date.parse(snapshot.checkedAt)<=2*TRANSPORT_REFRESH_MS;
export async function runScheduledTransport(binding,{fetchImpl=fetch,clock=()=>Date.now(),scheduledTime=clock()}={}){
 if(!binding||!Number.isFinite(scheduledTime))throw Error("Scheduled transport cache unavailable");
 const scheduledFor=new Date(scheduledTime).toISOString(),queryTime=clock();
 let remaining=MAX_SCHEDULED_PROVIDER_REQUESTS;
 const boundedFetch=(...args)=>{
  if(remaining<=0)throw new TransportSourceError("scheduled-budget","subrequest-limit");
  remaining--;return fetchImpl(...args);
 };
 const result=await Promise.allSettled(["rail","marine"].map(async kind=>{
  let attempt;
  // Mark actual completion time, never the nominal cron time, as checkedAt.
  try{
   const model=await (kind==="rail"?retrieveRail:retrieveMarine)(boundedFetch,queryTime);
   const attemptedAt=new Date(clock()).toISOString();
   const snapshot=validateTransport({schema:TRANSPORT_SCHEMA,kind,checkedAt:attemptedAt,...model,transport:"cloudflare-scheduled"},kind);
   attempt={schema:CACHE_SCHEMA,kind,scheduledFor,attemptedAt,status:"verified",snapshot};
  }catch(error){
   attempt={schema:CACHE_SCHEMA,kind,scheduledFor,attemptedAt:new Date(clock()).toISOString(),status:"unavailable",snapshot:null,error:transportFailure(error,kind+"-provider")};
  }
  const stored=await publishTransportAttempt(binding,kind,attempt);
  return {kind,status:attempt.status,scheduledFor,attemptedAt:attempt.attemptedAt,stored:stored.stored,
   ...(attempt.status==="verified"?{count:attempt.snapshot.records.length,unresolved:attempt.snapshot.unresolved}:{error:attempt.error})};
 }));
 const outcomes=result.map((x,i)=>x.status==="fulfilled"?x.value:{kind:i?"marine":"rail",status:"unavailable",error:{stage:"scheduled-cache",reason:"write-failed"}});
 return outcomes;
}
function transportScheduledHealth(kind,record,now,readError){
 const snapshot=record?.snapshot;
 const fresh=record?.status==="verified"&&freshTransport(snapshot,now);
 return {schema:HEALTH_SCHEMA,kind,status:fresh?"verified":"unavailable",fresh:!!fresh,
  scheduledFor:record?.scheduledFor??null,attemptedAt:record?.attemptedAt??null,
  checkedAt:snapshot?.checkedAt??null,count:fresh?snapshot.records.length:null,unresolved:fresh?snapshot.unresolved:null,
  reason:readError??(!record?"not-yet-collected":record.status==="unavailable"?"last-attempt-failed":!fresh?"stale-snapshot":null),
  history:record?.history??[]};
}
export async function relayCriticalTransport(request,incoming,origin,corsHeaders,{fetchImpl=fetch,cache=globalThis.caches?.default,now=Date.now(),scheduleBinding=null}={}){
 const kind=incoming.searchParams.get("kind");
 const response=(data,status=200)=>{const headers=corsHeaders(origin);headers.set("Content-Type","application/json; charset=utf-8");headers.set("Cache-Control","no-store");return new Response(JSON.stringify(data),{status,headers});};
 if(!["rail","marine"].includes(kind))return response({error:"Unsupported transport kind"},400);
 // The healthy cron cache is primary. All clients read the same verified
 // data, without issuing upstream QR/MSQ requests or mutating storage.
 let scheduled=null,readError=null;
 if(scheduleBinding){
  try{
   scheduled=await readTransportSchedule(scheduleBinding,kind);
   if(scheduled?.snapshot)validateTransport(scheduled.snapshot,kind);
  }catch{scheduled=null;readError="cache-unavailable";}
 }else readError="cache-not-configured";
 if(incoming.searchParams.get("scheduled")==="1"){
  // Read-only audit: this mode can never stimulate an upstream collection.
  const health=transportScheduledHealth(kind,scheduled,now,readError);
  return response(health,health.fresh?200:503);
 }
 if(scheduled?.status==="verified"&&freshTransport(scheduled.snapshot,now))
  return response(scheduled.snapshot);
 // Retain the established bounded direct/edge-cache and GitHub pathways
 // during cron propagation, outages or lost storage; do not publish a
 // scheduled timestamp for an on-demand fetch.

 const key=new Request(incoming.origin+"/__qscope_transport_cache_v1/"+kind);
 try{
  if(cache){const hit=await cache.match(key);if(hit){const v=validateTransport(await hit.json(),kind);if(freshTransport(v,now)&&now-Date.parse(v.checkedAt)<TRANSPORT_REFRESH_MS&&(!scheduled||scheduled.status!=="unavailable"||Date.parse(v.checkedAt)>=Date.parse(scheduled.attemptedAt)))return response(v);}}
 }catch{} // cache unavailability is not an upstream failure
 let result;
 try{
  const model=await (kind==="rail"?retrieveRail:retrieveMarine)(fetchImpl,now);
  result={schema:TRANSPORT_SCHEMA,kind,checkedAt:new Date(now).toISOString(),...model,transport:"direct"};
 }catch(error){
  // Same established Q-SCOPE public-source mirror pattern as SDCC and water.
  // Do not use a credential, scrape a login page, or relabel old evidence as new.
  const primary=transportFailure(error,kind+"-provider");
  console.warn("Q-SCOPE transport upstream unavailable",kind,JSON.stringify(primary));
  let mirrorCheckedAt=null;
  try {
   // A time-bucketed public URL avoids stale intermediary HTTP caches.
   // Never increase the allowed data age or substitute a fetch time.
   const mirrorUrl=TRANSPORT_MIRROR+kind+".json?qscopeCheck="+Math.floor(now/60000);
   const v=validateTransport(await payload(fetchImpl,mirrorUrl,{cache:"no-store"},"public-mirror"),kind);
   mirrorCheckedAt=v.checkedAt;
   const age=now-Date.parse(v.checkedAt);
   if(age< -120000||age>2*TRANSPORT_REFRESH_MS)throw new TransportSourceError("public-mirror",age<0?"future-timestamp":"stale-snapshot");
   result={...v,transport:"public-mirror"};
  }catch(mirrorError){
   return response({error:"Official transport source unavailable",kind,sourceHealth:{primary,
    mirror:{...transportFailure(mirrorError,"public-mirror"),...(mirrorCheckedAt?{checkedAt:mirrorCheckedAt}:{})}}},503);
  }
 }
 if(cache){try{await cache.put(key,new Response(JSON.stringify(result),{headers:{"Content-Type":"application/json","Cache-Control":"public, max-age=600"}}));}catch{}}
 return response(result);
}
