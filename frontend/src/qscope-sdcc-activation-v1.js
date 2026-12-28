// SDCC SAP public read-only operational activation layers. No credentials.
const ROOT="https://services-ap1.arcgis.com/4z1c8UDtmlbV0cw9/arcgis/rest/services/";
const RELAY="https://stormtracker-bom-relay.stormtracker-bom-relay.workers.dev";
const MIRROR="https://raw.githubusercontent.com/Blakesmith-Intel/Q-Scope/sdcc-activation-data-v1/activation-current.json";
export const ACTIVATION_REFRESH_MS=5*60000;
export const ACTIVATION_SOURCES=Object.freeze({
 ddmg:{service:"District_Disaster_Management_Groups_DDMG_Boundary_Status_Url",name:"PROP_DD",key:"PROP_DD",minimum:23},
 ldmg:{service:"Local_Disaster_Management_Groups_LDMG_Boundary_Status_Url",name:"LGA_NAME",key:"LGA_CODE",minimum:78}
});
export const ACTIVATION_ORDER=Object.freeze(["Stand Up","Lean Forward","Alert","Stand Down"]);
const rank=new Map(ACTIVATION_ORDER.map((status,i)=>[status,i]));
const known=status=>rank.has(status)||status==="Not Activated";
const identity=name=>String(name??"").trim().toUpperCase().replace(/\s+/g," ");
const sorted=records=>records.filter(r=>rank.has(r.status)).sort((a,b)=>rank.get(a.status)-rank.get(b.status)||a.name.localeCompare(b.name,"en-AU"));
const keyFor=kind=>"qscope:sdcc-activation:v2:"+kind;
export function activationRequest(kind){
 const source=ACTIVATION_SOURCES[kind];
 if(!source)throw Error("Unknown activation group");
 return ROOT+source.service+"/FeatureServer/0/query?"+new URLSearchParams({
  where:"1=1",outFields:[...new Set([source.key,source.name,"Status"])].join(","),
  returnGeometry:"false",f:"json"
 });
}
export function parseActivationResponse(kind,payload,{checkedAt=Date.now(),transport="direct"}={}){
 const source=ACTIVATION_SOURCES[kind];
 if(!source||payload?.error||payload?.exceededTransferLimit||!Array.isArray(payload?.features)||!payload.features.length)
  throw Error("SDCC SAP unavailable or incomplete response");
 const groups=new Map();
 for(const feature of payload.features){
  const a=feature?.attributes??{},name=String(a[source.name]??"").trim(),key=String(a[source.key]??"").trim();
  if(!key||!name)throw Error("Unidentified activation group");
  const status=String(a.Status??"").trim();
  if(groups.has(key)&&groups.get(key).status!==status)throw Error("Conflicting activation records");
  groups.set(key,{key,name,status,source:"SDCC Watch Desk",sourceUrl:activationRequest(kind),verifiedAt:checkedAt,transport});
 }
 const records=[...groups.values()],unknown=records.filter(g=>!known(g.status)).length;
 return {records,rows:sorted(records),total:records.length,unknown,partial:unknown>0||records.length<source.minimum,checkedAt,transport};
}
export async function fetchActivations(kind,fetcher=fetch,{viaRelay=false,now=Date.now}={}){
 const url=viaRelay?RELAY+"/sdcc-activations?kind="+kind:activationRequest(kind);
 const res=await fetcher(url,{cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(20000)});
 if(!res.ok)throw Error("SDCC SAP HTTP "+res.status);
 const data=await res.json();
 if(viaRelay){
  if(data?.schema!=="QScopeSDCCActivationV1"||data.kind!==kind||!Number.isFinite(data.checkedAt)||data.checkedAt>now()+60000||now()-data.checkedAt>120000)throw Error("Unverified relay snapshot");
  return parseActivationResponse(kind,data.payload,{checkedAt:data.checkedAt,transport:"relay"});
 }
 return parseActivationResponse(kind,data,{checkedAt:now()});
}
export function readActivationCache(kind,storage,now=Date.now()){
 try{
  const v=JSON.parse(storage?.getItem(keyFor(kind))??"null");
  if(v?.schema!==2||v.kind!==kind||!Array.isArray(v.records)||v.records.length>200||!Number.isFinite(v.checkedAt)||v.checkedAt>now+60000)return null;
  const records=v.records.filter(r=>typeof r.name==="string"&&known(r.status)&&typeof r.source==="string"&&/^https:\/\//.test(r.sourceUrl)&&Number.isFinite(r.verifiedAt)&&r.verifiedAt<=now+60000);
  return {...v,records,rows:sorted(records),mode:"retained"};
 }catch{return null;}
}
export function writeActivationCache(kind,snapshot,storage){
 try{storage?.setItem(keyFor(kind),JSON.stringify({...snapshot,schema:2,kind}));}catch{/* storage can be disabled or full */}
}
// Partial results never silently drop a missing or unknown group. Explicit
// source-reported Not Activated is the ONLY negative replacement allowed.
export function reconcileActivationSnapshot(previous,incoming){
 const old=previous?.records??[],reported=new Set(incoming.records.map(r=>identity(r.name)));
 const missing=old.some(r=>!reported.has(identity(r.name)));
 const partial=incoming.partial||missing;
 const map=new Map((partial?old:[]).map(r=>[identity(r.name),r]));
 for(const r of incoming.records)if(known(r.status))map.set(identity(r.name),r);
 const records=[...map.values()];
 return {...incoming,partial,records,rows:sorted(records),mode:partial?"partial":"primary"};
}
export function mergeActivationNotices(previous,notices,{now=Date.now()}={}){
 const byName=new Map((previous?.records??[]).map(r=>[identity(r.name),r]));
 const groups=new Map();
 for(const r of notices??[]){
  if(!r||typeof r.name!=="string"||!rank.has(r.status)||!Number.isFinite(r.verifiedAt)||
    now-r.verifiedAt>48*3600000||r.verifiedAt>now+60000||!["QPS","Council"].includes(r.sourceType)||
    !/^https:\/\//.test(r.sourceUrl))continue;
  const k=identity(r.name),old=byName.get(k);
  // A dated announcement cannot override a newer SAP check, including an
  // explicit negative status. A tie or contradictory publication is ignored.
  if(old&&old.verifiedAt>=r.verifiedAt)continue;
  const p=groups.get(k);
  if(!p||p.verifiedAt<r.verifiedAt)groups.set(k,r);
  else if(p.verifiedAt===r.verifiedAt&&p.status!==r.status)groups.set(k,{...p,conflict:true});
 }
 for(const [k,r] of groups)if(!r.conflict)byName.set(k,r);
 const records=[...byName.values()];
 return {...previous,records,rows:sorted(records),partial:true,mode:"fallback",checkedAt:previous?.checkedAt??0,noticeCount:[...groups.values()].filter(r=>!r.conflict).length};
}
// The existing public GitHub data-feed pattern provides a separate transport
// and collector when the Worker cannot reach SAP or council/QPS sources.
// Never use a stale mirror to overwrite a more recently verified record.
let mirrorPending=null,mirrorFetcher=null,mirrorStarted=0;
async function fetchMirror(fetcher,now){
 const at=now();
 if(!mirrorPending||mirrorFetcher!==fetcher||at-mirrorStarted>15000){
  mirrorFetcher=fetcher;mirrorStarted=at;
  mirrorPending=(async()=>{
   const r=await fetcher(MIRROR,{cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(15000)});
   if(!r.ok)throw Error("Public mirror unavailable");
   const m=await r.json();
   if(m?.schema!=="QScopePublicActivationMirrorV1"||!Number.isFinite(m.publishedAt)||m.publishedAt>now()+60000||now()-m.publishedAt>30*60000)throw Error("Mirror out of date");
   return m;
  })();
 }
 return mirrorPending;
}
export function mergeActivationMirror(kind,previous,mirror,{now=Date.now()}={}){
 const payload=mirror?.datasets?.[kind];
 if(payload?.schema!=="QScopeSDCCActivationV1"||payload.kind!==kind||!Number.isFinite(payload.checkedAt)||payload.checkedAt>now+60000||now-payload.checkedAt>20*60000)return previous;
 let incoming;try{incoming=parseActivationResponse(kind,payload.payload,{checkedAt:payload.checkedAt,transport:"mirror"});}catch{return previous;}
 if(incoming.partial)return previous;
 const map=new Map((previous?.records??[]).map(r=>[identity(r.name),r]));
 let added=0;
 for(const r of incoming.records){
  const k=identity(r.name),old=map.get(k);
  if(!old||old.verifiedAt<r.verifiedAt){map.set(k,r);added++;}
 }
 if(!added&&previous)return previous;
 const records=[...map.values()];
 return {...incoming,records,rows:sorted(records),partial:true,mode:"mirror",checkedAt:Math.max(previous?.checkedAt??0,incoming.checkedAt)};
}
export async function refreshActivation(kind,previous,{fetcher=fetch,now=Date.now,storage}={}){
 let partial=null;
 for(const viaRelay of [false,true]){
  try{
   const incoming=await fetchActivations(kind,fetcher,{viaRelay,now});
   if(!incoming.partial){const result=reconcileActivationSnapshot(previous,incoming);if(!result.partial){writeActivationCache(kind,result,storage);return result;}}
   if(!partial||incoming.records.filter(r=>known(r.status)).length>partial.records.filter(r=>known(r.status)).length)partial=incoming;
  }catch{/* retry on independent transport */}
 }
 let snapshot=partial?reconcileActivationSnapshot(previous,partial):previous;
 let mirror=null,mirrorApplied=false;
 try{
  mirror=await fetchMirror(fetcher,now);
  const merged=mergeActivationMirror(kind,snapshot,mirror,{now:now()});
  if(merged!==snapshot){snapshot=merged;mirrorApplied=true;}
 }catch{/* separate collector unavailable or stale */}
 let notices=[];
 const mirroredNotices=mirror?.notices?.[kind];
 if(mirroredNotices?.schema==="QScopeActivationNoticesV1"&&mirroredNotices.kind===kind&&Number.isFinite(mirroredNotices.checkedAt)&&Math.abs(now()-mirroredNotices.checkedAt)<=30*60000)
  notices.push(...(Array.isArray(mirroredNotices.notices)?mirroredNotices.notices:[]));
 try{
  const response=await fetcher(RELAY+"/sdcc-activation-notices?kind="+kind,{cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(22000)});
  if(!response.ok)throw Error("Notice relay unavailable");
  const body=await response.json();
  if(body.schema!=="QScopeActivationNoticesV1"||body.kind!==kind||!Array.isArray(body.notices)||!Number.isFinite(body.checkedAt)||Math.abs(now()-body.checkedAt)>120000)throw Error("Invalid notices");
  notices.push(...body.notices);
 }catch{/* a notice source outage never discards known data */}
 const fallback=mergeActivationNotices(snapshot,notices,{now:now()});
 if(fallback.noticeCount){writeActivationCache(kind,fallback,storage);return fallback;}
 if(partial||mirrorApplied){writeActivationCache(kind,snapshot,storage);return snapshot;}
 if(snapshot)return {...snapshot,mode:"retained"};
 return null;
}
export function activationPanelMessage(snapshot,failed=false){
 if(failed||snapshot?.mode==="retained")return snapshot?"Latest check failed · retained statuses":"Activation status unavailable";
 if(!snapshot)return "Awaiting SDCC SAP";
 if(snapshot.mode==="mirror")return "Direct SAP unavailable · verified mirror snapshot";
 if(snapshot.mode==="fallback")return "SDCC unavailable · partial official notices / retained";
 if(snapshot.partial)return "Partial SDCC SAP coverage"+(snapshot.unknown?" · "+snapshot.unknown+" unverified":"");
 return snapshot.rows.length?"SDCC Watch Desk · "+snapshot.total+" groups checked"+(snapshot.transport==="relay"?" · relay":""):"SDCC SAP confirmed no current activations";
}

// Display-only projection. Never create an activation, modify a source record,
// or consolidate provenance unless every displayed source field matches.
export function activationDisplayGroups(snapshot){
 const primary=snapshot?.mode==="primary",retained=snapshot?.mode==="retained";
 const groups=ACTIVATION_ORDER.map(stage=>({stage,records:[],batches:[]}));
 for(const r of snapshot?.rows??[]){
  const group=groups.find(g=>g.stage===r.status);if(!group)continue;
  const stale=!primary&&(retained||snapshot.mode==="mirror"||snapshot.mode==="fallback"||r.verifiedAt!==snapshot.checkedAt||r.sourceType||r.transport==="mirror");
  const provenance={source:r.source,sourceUrl:r.sourceUrl,sourceType:r.sourceType??null,transport:r.transport??null,verifiedAt:r.verifiedAt,stale:!!stale};
  const key=JSON.stringify(provenance);let batch=group.batches.find(b=>b.key===key);
  if(!batch){batch={key,...provenance,records:[]};group.batches.push(batch);}
  group.records.push(r);batch.records.push(r);
 }
 return groups.filter(g=>g.records.length);
}
