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
export async function relayCriticalTransport(request,incoming,origin,corsHeaders,{fetchImpl=fetch,cache=globalThis.caches?.default,now=Date.now()}={}){
 const kind=incoming.searchParams.get("kind");
 const response=(data,status=200)=>{const headers=corsHeaders(origin);headers.set("Content-Type","application/json; charset=utf-8");headers.set("Cache-Control","no-store");return new Response(JSON.stringify(data),{status,headers});};
 if(!["rail","marine"].includes(kind))return response({error:"Unsupported transport kind"},400);
 const key=new Request(incoming.origin+"/__qscope_transport_cache_v1/"+kind);
 try{
  if(cache){const hit=await cache.match(key);if(hit){const v=validateTransport(await hit.json(),kind);if(now-Date.parse(v.checkedAt)<TRANSPORT_REFRESH_MS)return response(v);}}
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
