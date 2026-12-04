// Shared read-only flood warning snapshot. No DOM access or polling on import.
const URL_CURRENT="https://raw.githubusercontent.com/Blakesmith-Intel/Q-Scope/flood-data-v1/flood-current.json";
const RANK=Object.freeze({Watch:1,General:2,Minor:3,Moderate:4,Major:5});
const fresh=(value,now,age)=>Number.isFinite(Date.parse(value))&&Date.parse(value)<=now+120000&&now-Date.parse(value)<=age;
export function floodImpactPresentation(snapshot,name,now=Date.now()){
 const unavailable={summary:"Data unavailable",rank:null,events:[],checkedAt:null,partial:true};
 if(snapshot?.schema!=="qscope-flood-current-v1"||snapshot.operational!==true||!fresh(snapshot.checkedUtc,now,60*60000)||!["current","partial"].includes(snapshot.coverage)||!Array.isArray(snapshot.rows?.[name]))return unavailable;
 const raw=snapshot.rows[name];
 const events=raw.filter(e=>Object.hasOwn(RANK,e.severity)&&/^ID[A-Z]\d{5}$/.test(e.product)&&typeof e.aac==="string"&&typeof e.description==="string"&&["warning","watch"].includes(e.kind)&&["issued-area-applicability","forecast-site"].includes(e.scope)&&Number.isFinite(Date.parse(e.issued))&&Date.parse(e.issued)<=now+120000&&Date.parse(e.expiry)>now);
 const partial=snapshot.coverage!=="current"||events.length!==raw.length||events.some(e=>e.retained);
 const rank=events.length?Math.max(...events.map(e=>RANK[e.severity])):partial?null:0;
 const summary=events.length?Object.keys(RANK).find(s=>RANK[s]===rank)+(partial?" · partial":""):partial?"Data unavailable":"Nil reported";
 return {summary,rank,events,checkedAt:snapshot.checkedUtc,partial};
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
     if(next?.schema!=="qscope-flood-current-v1"||next.operational!==true||!fresh(next.checkedUtc,clock(),60*60000)||!next.rows||Object.keys(next.rows).length!==78||!["current","partial"].includes(next.coverage))throw Error("Invalid flood snapshot");
     snapshot=next;failed=false;
   }catch{failed=true;}finally{pending=null;}return snapshot;})();
   return pending;
 }};
}
export const sharedFloodStore=createFloodStore();
