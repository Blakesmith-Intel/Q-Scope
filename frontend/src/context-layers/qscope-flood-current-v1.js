// Shared read-only flood warning snapshot. No DOM access or polling on import.
const URL_CURRENT="https://raw.githubusercontent.com/Blakesmith-Intel/Q-Scope/flood-data-v1/flood-current.json";
const RANK=Object.freeze({Watch:1,General:2,Minor:3,Moderate:4,Major:5});
// Classify the official heading alone; a catchment name or body is never severity evidence.
// Recognise lifecycle qualifiers before the severity, and explicit compound levels.
export function classifyFloodListingTitle(value){
 const title=String(value??"").replace(/\s+/g," ").trim();
 const named=/\bflood\s+(warning|watch)\b/i.exec(title);
 if(!named)return null;
 const kind=named[1].toLowerCase();
 const prefix=title.slice(0,named.index).trim();
 // "Initial" and other lifecycle words are not flood severities. Accept
 // combined levels (including an Oxford comma), but only in the heading.
 const qualifiers=/^(?:(?:initial|updated|revised|amended|final)(?:\s+|$))+/i;
 const levelText=prefix.replace(qualifiers,"").replace(/,\s+and\s+/gi,", ").trim();
 const levels=/^(?:major|moderate|minor|general(?:ised|ized)?)(?:\s*(?:,|\band\b|\bto\b|\/)\s*(?:major|moderate|minor))*$/i;
 const final=(/^final(?:\s|$)/i.test(prefix)&&(!levelText||levels.test(levelText)))||
  /^cancellation\s+of(?:\s+the)?$/i.test(prefix)||
  (!prefix&&/^\s+cancellation\b/i.test(title.slice(named.index+named[0].length)));
 // An ungraded official flood warning is General, including an initial issue.
 let category=kind==="watch"?"Watch":"General";
 if(kind==="warning"&&levels.test(levelText)){
  const matches=levelText.match(/major|moderate|minor|general(?:ised|ized)?/gi).map(v=>v.toLowerCase());
  category=["Major","Moderate","Minor"].find(v=>matches.includes(v.toLowerCase()))??"General";
 }
 return {kind,phase:final?"final":"active",category};
}
// Scope applies to the official bulletin/catchment label, not incidental
// references in the warning body. Explicit joint QLD / interstate warnings
// remain in scope. A provider's state prefix alone is not proof of geography.
export function floodListingInterstateOnly(...labels){
 const text=labels.filter(v=>typeof v==="string").join(" ");
 const qld=/\b(?:QLD|Queensland)\b/i.test(text);
 const interstate=/\b(?:NSW|New South Wales|VIC|Victoria|TAS|Tasmania|SA|South Australia|WA|Western Australia|NT|Northern Territory|ACT|Australian Capital Territory)\b/i.test(text);
 return interstate&&!qld;
}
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
