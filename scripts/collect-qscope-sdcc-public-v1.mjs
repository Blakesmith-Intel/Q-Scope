// Scheduled public data collector, separate from app deployment. Keep original
// observation times whenever a source is unavailable, never synthesize nil.
import fs from "node:fs/promises";
import {activationRequest,parseActivationResponse} from "../frontend/src/qscope-sdcc-activation-v1.js";
import {collectActivationNotices} from "../relay/sdcc-activation-relay-v1.js";
const now=Date.now(),previousPath=process.argv[2],outputPath=process.argv[3];
let old={};try{old=JSON.parse(await fs.readFile(previousPath,"utf8"));}catch{}
if(old.schema!=="QScopePublicActivationMirrorV1")old={};
const out={schema:"QScopePublicActivationMirrorV1",publishedAt:now,datasets:{...old.datasets},notices:{...old.notices},sourceResults:{}};
await Promise.all(["ddmg","ldmg"].map(async kind=>{
 const [sap,notices]=await Promise.allSettled([
  (async()=>{
   const r=await fetch(activationRequest(kind),{headers:{Accept:"application/json"},signal:AbortSignal.timeout(15000),redirect:"error"});
   if(!r.ok)throw Error("SAP HTTP "+r.status);
   const payload=await r.json(),checkedAt=Date.now();
   const snapshot=parseActivationResponse(kind,payload,{checkedAt,transport:"mirror"});
   if(snapshot.partial)throw Error("Incomplete SAP dataset");
   return {schema:"QScopeSDCCActivationV1",kind,checkedAt,payload};
  })(),
  collectActivationNotices(kind,{now})
 ]);
 const ok=sap.status==="fulfilled",noticesOk=notices.status==="fulfilled"&&notices.value.sourcesChecked.length>0;
 out.sourceResults[kind]={sap:ok?"verified":String(sap.reason?.message??"unavailable").slice(0,100),
  notices:noticesOk?notices.value.sourcesChecked:[],noticeFailures:notices.status==="fulfilled"?notices.value.sourceFailures:null};
 if(ok)out.datasets[kind]=sap.value;
 if(noticesOk){
  const valid=[...(old.notices?.[kind]?.notices??[]),...notices.value.notices].filter(n=>Number.isFinite(n.verifiedAt)&&now-n.verifiedAt<=48*3600000);
  const unique=[...new Map(valid.map(n=>[n.name+"|"+n.sourceUrl+"|"+n.status+"|"+n.verifiedAt,n])).values()];
  out.notices[kind]={...notices.value,notices:unique};
 }
 console.log("SDCC public collector",kind,JSON.stringify(out.sourceResults[kind]));
}));
await fs.writeFile(outputPath,JSON.stringify(out)+"\n");
if(!Object.values(out.sourceResults).some(r=>r.sap==="verified"||r.notices.length))throw Error("No source could be verified; refusing to publish a new snapshot");
