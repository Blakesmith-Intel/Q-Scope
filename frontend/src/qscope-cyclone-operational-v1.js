// Q-Scope cyclone-only shared advice / issued geometry contract and presentation.
// The live relay retrieves original BoM current advice; the same validator accepts independently checked forecast products.
// Never use a track alone as evidence of an official warning.
import {validateInternalCycloneSnapshot} from "./internal-cyclone-feed-v1.js";
import {isOfficialCycloneGeometry} from "./official-cyclone-track-contract-v1.js";
export const CYCLONE_MANIFEST_PATH="https://stormtracker-bom-relay.stormtracker-bom-relay.workers.dev/bom-cyclone-products";
const OFFICIAL_CYCLONE_PAGE="https://www.bom.gov.au/weather-and-climate/specialised-forecasts-and-observations/tropical-cyclone";
const ADVICE_MAP={IDQ20023:"IDQ65002",IDQ20026:"IDQ65004",IDQ20029:"IDQ65224"};
const trackCodes=new Set(["IDQ65002","IDQ65004","IDQ65224","IDQ65231","IDQ65253","IDQP0012"]);
const parsedTime=x=>typeof x==="string"&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(x)?Date.parse(x):NaN;
const codeFromUrl=(url)=>String(url??"").match(/IDQ\d{5}/i)?.[0]?.toUpperCase()??null;
function safeBomLink(url){
 try{const u=new URL(url);return u.protocol==="https:"&&["www.bom.gov.au","bom.gov.au"].includes(u.hostname)&&!u.username&&!u.password&&!u.port?u.href:null;}
 catch{return null;}
}
const text=(s,n)=>typeof s==="string"&&s.length<=n?s:null;
const validId=s=>typeof s==="string"&&/^[A-Za-z0-9_.-]{1,80}$/.test(s);
export function validateLiveCycloneSnapshot(snapshot,{nowMs=Date.now()}={}){
 const blank={adviceStatus:"unavailable",trackStatus:"unavailable",advices:[],storms:[]};
 const generated=parsedTime(snapshot?.generatedUtc);
 if(!Number.isFinite(generated)||generated>nowMs+300000||nowMs-generated>1800000||
   snapshot?.schema!=="stormtracker-internal-cyclone-source-v1")return blank;
 const advices=[],seen=new Set();
 let adviceStatus="unavailable";
 if(Array.isArray(snapshot.advices)&&snapshot.advices.length<=3&&typeof snapshot.adviceComplete==="boolean"&&
   ["active","no-active-products","source-unavailable"].includes(snapshot.adviceStatus)){
  let invalid=false;
  for(const a of snapshot.advices){
   const issue=parsedTime(a?.issueUtc),expires=parsedTime(a?.expiresUtc);
   const mapId=ADVICE_MAP[a?.productId];
   if(!mapId||!validId(a.systemId)||seen.has(a.systemId)||!text(a.name,120)||!text(a.headline,500)||
     !text(a.title,160)||!Number.isFinite(issue)||!Number.isFinite(expires)||issue>nowMs+300000||
     expires<=issue||expires-issue>172800000||
     !["ftp://ftp.bom.gov.au/anon/gen/fwo/","https://www.bom.gov.au/fwo/"].some(base=>a.sourceUrl===base+a.productId+".xml")||
     !/^[a-f0-9]{64}$/.test(a.sourceSha256??"")||!safeBomLink(a.adviceUrl)||!safeBomLink(a.trackMapUrl)||
     codeFromUrl(a.adviceUrl)!==a.productId||!(codeFromUrl(a.trackMapUrl)===mapId||a.trackMapUrl===OFFICIAL_CYCLONE_PAGE&&a.trackMapProduct===mapId)||
     ["adviceNumber","nextAdvice","warningZone","watchZone","cancelledZone","intensity","location","movement"].some(k=>text(a[k],1200)===null)||
     ["details","impacts","recommendedAction"].some(k=>!Array.isArray(a[k])||a[k].length>12||a[k].some(t=>text(t,1200)===null))){
    invalid=true;continue;
   }
   if(expires<=nowMs){invalid=true;continue;}
   seen.add(a.systemId);advices.push(a);
  }
  if(snapshot.adviceStatus==="active")adviceStatus=advices.length?(invalid||!snapshot.adviceComplete?"partial":"active"):"unavailable";
  else if(snapshot.adviceStatus==="no-active-products"&&snapshot.adviceComplete&&!snapshot.advices.length)adviceStatus="no-active-products";
  else advices.length=0;
 }
 // Keep the accepted legacy track validator and exact source vertices. Add
 // strictly role-labelled watch and warning polygons, never blend with cone.
 const original=validateInternalCycloneSnapshot(snapshot,{nowUtc:new Date(nowMs).toISOString()});
 let trackStatus=original.status;
 const storms=original.storms.map(s=>{
  const product=snapshot.products.find(p=>p.productId===s.productId&&p.systemId===s.systemId);
  const areas=[];
  for(const f of product?.forecast?.features??[]){
   const p=f?.properties,role=p?.role;
   if(role!=="watch_area"&&role!=="warning_area")continue;
   if(p.systemId!==s.systemId||p.issueUtc!==s.issueUtc||!isOfficialCycloneGeometry(f.geometry,role)){trackStatus="active-partial";continue;}
   areas.push({role,geometry:f.geometry,areaKey:null,validUtc:null,category:null,leadHours:null});
  }
  return {...s,features:[...s.features,...areas]};
 });
 return {adviceStatus,trackStatus,advices,storms};
}
export async function fetchLiveCycloneSnapshot(fetchRef=fetch,{nowMs=Date.now(),signal=AbortSignal.timeout(15000)}={}){
 const response=await fetchRef(CYCLONE_MANIFEST_PATH,{method:"GET",credentials:"omit",redirect:"error",cache:"no-store",headers:{Accept:"application/json"},signal});
 if(!response.ok||response.redirected||!String(response.headers.get("content-type")).includes("application/json"))throw Error("Live cyclone data feed unavailable");
 if(Number(response.headers.get("content-length")||0)>16000000)throw Error("Cyclone feed too large");
 const raw=await response.text();
 if(raw.length>16000000)throw Error("Cyclone feed too large");
 return validateLiveCycloneSnapshot(JSON.parse(raw),{nowMs});
}
export const cycloneMapCode=advice=>advice?.trackMapProduct??codeFromUrl(advice?.trackMapUrl);
export function cycloneSystemRows(data,{index=null,nowMs=Date.now()}={}){
 const allowed=index?new Set((index.headlines??[]).map(w=>codeFromUrl(w.url)).filter(Boolean)):null;
 const advices=(data?.advices??[]).filter(a=>Date.parse(a.expiresUtc)>nowMs&&(!allowed||allowed.has(a.productId)));
 const storms=(data?.storms??[]).filter(s=>Date.parse(s.expiresUtc)>nowMs);
 const rows=new Map();
 for(const a of advices)rows.set(a.systemId,{systemId:a.systemId,advice:a,storm:null});
 for(const s of storms){
  const row=rows.get(s.systemId)??{systemId:s.systemId,advice:null,storm:null};
  row.storm=s;rows.set(s.systemId,row);
 }
 return [...rows.values()];
}
const stamp=t=>new Date(t).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false})+" AEST";
export function renderCycloneSystemCard(documentRef,row){
 const el=(tag,v)=>{const n=documentRef.createElement(tag);if(v!=null)n.textContent=v;return n;};
 const node=el("div");node.className="storm";node.dataset.systemId=row.systemId;
 const a=row.advice,s=row.storm;
 const title=a?.name||s?.cycloneName||row.systemId;
 node.append(el("strong",title));
 const info=(label,value)=>{if(value)node.append(el("span",label+": "+value));};
 const link=(label,url)=>{const safe=safeBomLink(url);if(!safe)return;const x=el("a",label);x.href=safe;x.target="_blank";x.rel="noopener noreferrer";node.append(x);};
 if(a){
  info("BoM advice",a.adviceNumber||a.productId);
  info("Issued",stamp(a.issueUtc));info("Headline",a.headline);
  info("Intensity",a.intensity);info("Location",a.location);info("Movement",a.movement);
  info("Warning zone",a.warningZone);info("Watch zone",a.watchZone);
  for(const i of a.impacts)info("Hazards",i);
  for(const i of a.recommendedAction)info("Recommended action",i);
  info("Next advice",a.nextAdvice);
  // Actions and all additional text are available on the original advice.
  link("Original BoM advice",a.adviceUrl);
  link(a.trackMapUrl===OFFICIAL_CYCLONE_PAGE?"Official BoM cyclone maps":"Official forecast track map",a.trackMapUrl);
 }else info("Advice","No matching verified current advice");
 if(s){
  info("BoM issued forecast",stamp(s.issueUtc));
  const fix=s.features.filter(f=>f.role==="observed_fix").sort((a,b)=>Date.parse(b.validUtc)-Date.parse(a.validUtc))[0];
  if(fix&&!a){const [lon,lat]=fix.geometry.coordinates;info("Observed position",(fix.category?"Category "+fix.category+" · ":"")+Math.abs(lat).toFixed(1)+"° "+(lat<0?"S":"N")+", "+Math.abs(lon).toFixed(1)+"° "+(lon<0?"W":"E"));}
 }else info("Track","Issued forecast geometry unavailable");
 return node;
}
export function renderCycloneIndexLinks(documentRef,index,matchedCodes=[]){
 const out=[];
 const get=(w)=>{const url=safeBomLink(w?.url);return url?{url,code:codeFromUrl(url)}:null;};
 for(const w of [...(index?.headlines??[]),...(index?.trackMaps??[])]){
  const parsed=get(w);if(!parsed||matchedCodes.includes(parsed.code))continue;
  const div=documentRef.createElement("div");div.className="storm";
  const a=documentRef.createElement("a");a.href=parsed.url;a.target="_blank";a.rel="noopener noreferrer";
  a.textContent=text(w.headline,240)??(trackCodes.has(parsed.code)?"Official BoM forecast track map":"Official BoM cyclone advice");
  const note=documentRef.createElement("span");note.textContent=trackCodes.has(parsed.code)?"Track map listed by BoM; geometry not yet verified":"Active advice listed by BoM; bulletin details not yet verified";
  div.append(a,note);out.push(div);
 }
 return out;
}

