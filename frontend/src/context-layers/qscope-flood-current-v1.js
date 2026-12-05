// Shared read-only flood warning snapshot. No DOM access or polling on import.
const URL_CURRENT="https://raw.githubusercontent.com/Blakesmith-Intel/Q-Scope/flood-data-v1/flood-current.json";
const RANK=Object.freeze({Watch:1,General:2,Minor:3,Moderate:4,Major:5});
const validTime=(value,now)=>Number.isFinite(Date.parse(value))&&Date.parse(value)<=now+120000;
export const floodSnapshotValid=(s,now)=>s?.schema==="qscope-flood-current-v1"&&s.operational===true&&validTime(s.checkedUtc,now)&&["current","partial"].includes(s.coverage)&&s.rows&&typeof s.rows==="object";
export const floodSnapshotDelayed=(s,now)=>!!s&&(s.refreshFailed===true||now-Date.parse(s.checkedUtc)>60*60000);
// Flood warnings persist until explicit official resolution; watches remain time-bounded.
export const floodEventActive=(e,now)=>validTime(e.issued,now)&&Number.isFinite(Date.parse(e.expiry))&&Date.parse(e.expiry)>=Date.parse(e.issued)&&(e.kind==="warning"||Date.parse(e.expiry)>now);
export function floodImpactPresentation(snapshot,name,now=Date.now()){
 const unavailable={summary:"Data unavailable",rank:null,events:[],checkedAt:null,partial:true};
 if(!floodSnapshotValid(snapshot,now)||!Array.isArray(snapshot.rows?.[name]))return unavailable;
 const raw=snapshot.rows[name];
 const events=raw.filter(e=>Object.hasOwn(RANK,e.severity)&&/^ID[A-Z]\d{5}$/.test(e.product)&&typeof e.aac==="string"&&typeof e.description==="string"&&["warning","watch"].includes(e.kind)&&["issued-area-applicability","forecast-site"].includes(e.scope)&&floodEventActive(e,now));
 const delayed=floodSnapshotDelayed(snapshot,now);
 const partial=delayed||snapshot.coverage!=="current"||events.length!==raw.length||events.some(e=>e.retained)||events.some(e=>e.kind==="warning"&&Date.parse(e.expiry)<=now);
 const rank=events.length?Math.max(...events.map(e=>RANK[e.severity])):partial?null:0;
 const summary=events.length?Object.keys(RANK).find(s=>RANK[s]===rank)+(partial?" · partial":""):partial?"Data unavailable":"Nil reported";
 return {summary,rank,events,checkedAt:snapshot.checkedUtc,partial,delayed};
}
export function createFloodStore(fetcher=(...args)=>fetch(...args),clock=()=>Date.now()){
 let snapshot=null,last=-Infinity,pending=null,failed=false;
 return {nextAt:()=>Number.isFinite(last)?last+15*60000:clock(),read:()=>failed&&snapshot?{...snapshot,coverage:"partial",refreshFailed:true}:snapshot,refresh(){
   if(pending)return pending;
   if(clock()-last<15*60000)return Promise.resolve(snapshot);
   last=clock();
   pending=(async()=>{try{
     const response=await fetcher(URL_CURRENT,{cache:"no-store"});
     if(!response.ok)throw Error("Flood snapshot unavailable");
     const next=await response.json();
     if(!floodSnapshotValid(next,clock())||Object.keys(next.rows).length!==78||Object.values(next.rows).some(r=>!Array.isArray(r))||(snapshot&&Date.parse(next.checkedUtc)<Date.parse(snapshot.checkedUtc)))throw Error("Invalid flood snapshot");
     snapshot=next;failed=false;
   }catch{failed=true;}finally{pending=null;}return snapshot;})();
   return pending;
 }};
}
export const sharedFloodStore=createFloodStore();
