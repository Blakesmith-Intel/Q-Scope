// Internal-only durable cache for the two approved public datasets.
// No public write route. The existing Worker cron is the only caller of PUT.
// SQLite-backed Durable Objects are supported on Workers Free; we use the
// legacy fetch interface so existing Node relay regression tests remain valid.
export const CACHE_SCHEMA="QScopeTransportScheduleCacheV1";
export const HEALTH_SCHEMA="QScopeTransportScheduledHealthV1";
export const TRANSPORT_CRON="*/10 * * * *";
const kinds=new Set(["rail","marine"]);
const date=s=>typeof s==="string"&&Number.isFinite(Date.parse(s));
const stamp=s=>Date.parse(s);
const key="current";
const isSnapshot=(s,kind)=>s?.schema==="QScopeCriticalTransportV1"&&s.kind===kind&&
 date(s.checkedAt)&&Array.isArray(s.records)&&Number.isInteger(s.unresolved)&&s.unresolved>=0&&s.transport==="cloudflare-scheduled";
const validFailure=e=>e&&typeof e.stage==="string"&&typeof e.reason==="string"&&
 e.stage.length<=60&&e.reason.length<=60&&(e.status===undefined||Number.isInteger(e.status));
function validAttempt(a,kind){
 return a?.schema===CACHE_SCHEMA&&a.kind===kind&&date(a.scheduledFor)&&date(a.attemptedAt)&&
  stamp(a.attemptedAt)>=stamp(a.scheduledFor)-120000&&["verified","unavailable"].includes(a.status)&&
  (a.status==="verified"?isSnapshot(a.snapshot,kind)&&a.snapshot.checkedAt===a.attemptedAt:a.snapshot===null&&validFailure(a.error));
}
export function validScheduleRecord(record,kind){
 if(!record||record.schema!==CACHE_SCHEMA||record.kind!==kind||!date(record.scheduledFor)||!date(record.attemptedAt)||
    !["verified","unavailable"].includes(record.status)||!Array.isArray(record.history)||record.history.length>8)return false;
 if(record.snapshot!==null&&!isSnapshot(record.snapshot,kind))return false;
 if(record.status==="verified"&&(!record.snapshot||record.snapshot.checkedAt!==record.attemptedAt))return false;
 if(record.status==="unavailable"&&!validFailure(record.error))return false;
 return record.history.length>0&&record.history.at(-1).scheduledFor===record.scheduledFor&&record.history.at(-1).attemptedAt===record.attemptedAt&&record.history.every((h,i)=>date(h?.scheduledFor)&&(!i||stamp(h.scheduledFor)>stamp(record.history[i-1].scheduledFor))&&date(h?.attemptedAt)&&["verified","unavailable"].includes(h.status)&&
  (h.status==="verified"?date(h.checkedAt)&&h.checkedAt===h.attemptedAt&&Number.isInteger(h.count)&&h.count>=0&&Number.isInteger(h.unresolved)&&h.unresolved>=0:validFailure(h.error)));
}
export function mergeScheduleAttempt(previous,next){
 if(!validAttempt(next,next?.kind)||!kinds.has(next.kind))throw Error("Invalid scheduled attempt");
 if(previous&&!validScheduleRecord(previous,next.kind))throw Error("Invalid prior transport cache");
 // Duplicate or late cron executions cannot roll back a newer edition.
 if(previous&&stamp(previous.scheduledFor)>=stamp(next.scheduledFor))return previous;
 const snapshot=next.status==="verified"?next.snapshot:previous?.snapshot??null;
 const historyEntry={scheduledFor:next.scheduledFor,attemptedAt:next.attemptedAt,status:next.status,
  ...(next.status==="verified"?{checkedAt:next.snapshot.checkedAt,count:next.snapshot.records.length,unresolved:next.snapshot.unresolved}:{error:next.error})};
 return {...next,snapshot,history:[...(previous?.history??[]),historyEntry].slice(-8)};
}
export class QScopeTransportCacheV1 {
 constructor(state){this.storage=state.storage;}
 async fetch(request){
  const kind=new URL(request.url).pathname.slice(1);
  if(!kinds.has(kind))return Response.json({error:"Unsupported transport dataset"},{status:400});
  if(request.method==="GET"){
   const record=await this.storage.get(key);
   if(!record)return Response.json({error:"No scheduled collection yet"},{status:404});
   if(!validScheduleRecord(record,kind))return Response.json({error:"Invalid cached transport record"},{status:503});
   return Response.json(record,{headers:{"Cache-Control":"no-store"}});
  }
  if(request.method!=="PUT")return Response.json({error:"Method not allowed"},{status:405});
  let attempt;
  try{attempt=await request.json();}catch{return Response.json({error:"Invalid attempt"},{status:400});}
  if(!validAttempt(attempt,kind))return Response.json({error:"Invalid attempt"},{status:400});
  const result=await this.storage.transaction(async txn=>{
   const previous=await txn.get(key);
   const next=mergeScheduleAttempt(previous,attempt);
   if(next!==previous)await txn.put(key,next);
   return {stored:next!==previous,scheduledFor:next.scheduledFor,status:next.status};
  });
  return Response.json(result);
 }
}
const stub=(binding,kind)=>{
 if(!binding||!kinds.has(kind))throw Error("Scheduled cache binding unavailable");
 return binding.get(binding.idFromName(kind));
};
const internalUrl=kind=>"https://qscope-transport-cache.invalid/"+kind;
export async function readTransportSchedule(binding,kind){
 const response=await stub(binding,kind).fetch(internalUrl(kind),{method:"GET"});
 if(response.status===404)return null;
 if(!response.ok)throw Error("Scheduled cache read failed");
 const record=await response.json();
 if(!validScheduleRecord(record,kind))throw Error("Invalid scheduled cache");
 return record;
}
export async function publishTransportAttempt(binding,kind,attempt){
 if(!validAttempt(attempt,kind))throw Error("Invalid scheduled attempt");
 const response=await stub(binding,kind).fetch(internalUrl(kind),{method:"PUT",
  headers:{"Content-Type":"application/json"},body:JSON.stringify(attempt)});
 if(!response.ok)throw Error("Scheduled cache write failed");
 return response.json();
}
