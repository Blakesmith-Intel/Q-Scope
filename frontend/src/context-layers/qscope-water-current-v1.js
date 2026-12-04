// Limited official water notice snapshot, no automatic network requests on import.
export const WATER_URL="https://raw.githubusercontent.com/Blakesmith-Intel/Q-Scope/water-data-v1/water-current.json";
const roster={Burdekin:{key:"sunwater",host:"www.sunwater.com.au"},Tablelands:{key:"tablelands",host:"www.trc.qld.gov.au"}};
const allowed={boil_water:"Boil water notice",do_not_consume:"Do not consume",do_not_use:"Do not use water",unplanned_supply:"Water supply disruption"};
const ttl=60*60000,interval=15*60000;
const fresh=(v,now)=>Number.isFinite(Date.parse(v))&&Date.parse(v)<=now+120000&&now-Date.parse(v)<ttl;
const empty=label=>({label,events:[],checkedAt:null});
export function waterImpactPresentation(data,lga,now=Date.now()){
 const supply=empty("Not monitored"),meta=roster[lga];
 if(!meta)return {summary:"Not monitored",supply,quality:empty("Not monitored")};
 const s=data?.sources?.[meta.key];
 let quality=empty("Unavailable");
 if(data?.schema==="qscope-water-current-v1"&&data.operational===true&&fresh(data.checkedUtc,now)&&s?.lga===lga&&s.scope==="quality"&&s.status==="ok"&&fresh(s.checkedUtc,now)&&Array.isArray(s.events)){
   const ids=new Set(),events=[];let ok=true;
   for(const event of s.events){
     try{
       const u=new URL(event.url);
       if(u.protocol!=="https:"||u.hostname!==meta.host||!event.id||ids.has(event.id)||!["boil_water","do_not_consume","do_not_use"].includes(event.kind)||!String(event.location??"").trim())throw Error();
       ids.add(event.id);events.push({title:allowed[event.kind],location:event.location,url:u.href});
     }catch{ok=false;break;}
   }
   if(ok)quality={label:events.length===1?"1 drinking-water advisory":events.length?events.length+" drinking-water advisories":"None reported in monitored sources",events,checkedAt:s.checkedUtc};
 }
 return {summary:quality.label,supply,quality};
}
export function createWaterStore({now=()=>Date.now(),fetchImpl=(...a)=>fetch(...a)}={}){
 let data=null,attempt=-Infinity,pending=null;
 return {read:()=>data,refresh(){
   if(pending)return pending;
   if(now()-attempt<interval)return Promise.resolve(data);
   attempt=now();
   pending=Promise.resolve().then(async()=>{
     const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),10000);
     try{
       const response=await fetchImpl(WATER_URL,{cache:"no-store",signal:controller.signal});
       if(!response.ok)throw Error("Water snapshot unavailable");
       const next=await response.json();
       if(next?.schema!=="qscope-water-current-v1"||next.operational!==true||!fresh(next.checkedUtc,now()))throw Error("Water snapshot invalid or expired");
       data=next;
     }finally{clearTimeout(timer);}
   }).catch(()=>{}).then(()=>data).finally(()=>{pending=null;});
   return pending;
 }};
}
export const sharedWaterStore=createWaterStore();
