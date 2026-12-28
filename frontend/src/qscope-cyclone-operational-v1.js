import {mappedLdmgNames} from "./context-layers/qscope-ldmg-identity-v1.js?v=20261228-verified-identity-v1";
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
// Native table forecast: exact Bureau positions and issue times. The
// connecting polyline is a Q-Scope display aid, not an original GML path,
// forecast uncertainty cone, or watch/warning polygon.
function validatePublishedTrack(p,nowMs){
 const issue=parsedTime(p?.issueUtc),expires=parsedTime(p?.expiresUtc),base=parsedTime(p?.analysisUtc);
 const mapId=p?.productId,mapIssue=p?.mapIssueUtc==null?issue:parsedTime(p.mapIssueUtc);
 if(!Object.values(ADVICE_MAP).includes(mapId)||!validId(p.systemId)||!text(p.name,120)||!p.name||
   !Number.isFinite(issue)||!Number.isFinite(expires)||!Number.isFinite(base)||base>issue||issue>nowMs+300000||
   expires<=nowMs||expires<=issue||expires-issue>172800000||issue-base>86400000||
   !Number.isFinite(mapIssue)||mapIssue<base||mapIssue>issue+300000||mapIssue>nowMs+300000||
   p.sourceUrl!=="https://www.bom.gov.au/fwo/"+mapId+".xml"||
   p.trackMapUrl!=="https://www.bom.gov.au/warning/tropical-cyclone-forecast-track-map/"+mapId||
   !/^[a-f0-9]{64}$/.test(p.sourceSha256??"")||
   !Array.isArray(p.fixes)||p.fixes.length<2||p.fixes.length>12)return null;
 const features=[];let last=-1;
 for(const f of p.fixes){
  if(![0,6,12,18,24,36,48,60,72,96,120].includes(f.leadHours)||f.leadHours<=last||
   (last<0&&f.leadHours!==0)||parsedTime(f.validUtc)!==base+f.leadHours*3600000||
   !Number.isFinite(f.latitude)||!Number.isFinite(f.longitude)||Math.abs(f.latitude)>90||Math.abs(f.longitude)>180||
   !Number.isInteger(f.category)||f.category<0||f.category>5||!text(f.categoryLabel,40)||
   !Number.isFinite(f.accuracyKm)||f.accuracyKm<0||f.accuracyKm>2000)return null;
  last=f.leadHours;
  features.push({role:f.leadHours===0?"observed_fix":"forecast_fix",geometry:{type:"Point",coordinates:[f.longitude,f.latitude]},
   validUtc:f.validUtc,leadHours:f.leadHours,category:f.category,categoryLabel:f.categoryLabel,accuracyKm:f.accuracyKm,areaKey:null});
 }
 features.push({role:"forecast_track",geometry:{type:"LineString",coordinates:features.map(f=>f.geometry.coordinates)},
  geometrySource:"published-fix-connector",areaKey:null,validUtc:null,leadHours:null,category:null});
 return {systemId:p.systemId,cycloneName:p.name,productId:mapId,issueUtc:p.issueUtc,expiresUtc:p.expiresUtc,
   sourceUrl:p.sourceUrl,sourceSha256:p.sourceSha256,mapIssueUtc:p.mapIssueUtc??p.issueUtc,trackMapUrl:p.trackMapUrl,geometrySource:"published-forecast-fixes",features};
}
// Boundary results are optional independent enrichment. Missing or malformed
// results must not invalidate a source-issued cyclone feature.
function boundaryFields(p){
 const result={};
 for(const [key,status] of [["ldmgs","ldmgStatus"],["ddmgs","ddmgStatus"]]){
  const names=p?.[key];
  const valid=p?.[status]==="verified"&&Array.isArray(names)&&names.length<=200&&
   names.every(n=>typeof n==="string"&&n.trim()&&n.length<=120);
  result[key]=valid?[...new Set(names.map(n=>n.trim()))].sort((a,b)=>a.localeCompare(b,"en-AU")):[];
  result[status]=valid?"verified":"unavailable";
 }
 return result;
}
function adviceAreas(a,nowMs){
 if(a.warningAreaStatus==="unavailable"||!Array.isArray(a.warningAreas)||a.warningAreas.length>12||!["verified","partial","unavailable"].includes(a.warningAreaStatus)){
  return {status:"unavailable",features:[]};
 }
 const features=[];let bad=false;
 for(const p of a.warningAreas){
  const from=parsedTime(p?.validFromUtc),end=parsedTime(p?.expiresUtc);
  if(!["watch_area","warning_area"].includes(p?.role)||!Number.isFinite(from)||!Number.isFinite(end)||
   from>nowMs||end<=nowMs||end<=from||end>parsedTime(a.expiresUtc)+300000||
   !isOfficialCycloneGeometry(p.geometry,p.role)){bad=true;continue;}
  features.push({role:p.role,geometry:p.geometry,validUtc:p.validFromUtc,expiresUtc:p.expiresUtc,
   sourceProductId:a.productId,sourceIssueUtc:a.issueUtc,geometrySource:"advice-wkt",areaKey:null,leadHours:null,category:null,...boundaryFields(p)});
 }
 return {status:bad?features.length?"partial":"unavailable":a.warningAreaStatus,features};
}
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
   seen.add(a.systemId);
   const issuedAreas=adviceAreas(a,nowMs);
   advices.push({...a,warningAreaStatus:issuedAreas.status,warningAreas:issuedAreas.features});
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
 // Keep all-or-nothing GML validation separate from the verified public
 // point table. A failed polygon source must never discard current fixes.
 if("publishedTracks" in snapshot){
  let bad=!Array.isArray(snapshot.publishedTracks)||snapshot.publishedTracks.length>3;
  const used=new Set(storms.map(s=>s.systemId));
  for(const row of bad?[]:snapshot.publishedTracks){
   const p=validatePublishedTrack(row,nowMs);
   if(!p){bad=true;continue;}
   if(used.has(p.systemId))continue; // Prefer verified original GML when present.
   storms.push(p);used.add(p.systemId);
  }
  if(storms.length)trackStatus=bad||!snapshot.publishedTrackComplete||original.status==="active-partial"?"active-partial":"active";
  else if(snapshot.publishedTrackStatus==="no-active-products"&&snapshot.publishedTrackComplete&&!bad)trackStatus="no-active-products";
  else trackStatus="unavailable";
 }
 // Advice geometry is an independently expiring source, and remains
 // useful even when the map XML is unavailable. Never create a track from it.
 for(const a of advices){
  if(!a.warningAreas.length)continue;
  let s=storms.find(x=>x.systemId===a.systemId);
  if(!s){
   s={systemId:a.systemId,cycloneName:a.name,productId:a.productId,issueUtc:a.issueUtc,expiresUtc:a.expiresUtc,
    sourceUrl:a.sourceUrl,geometrySource:"advice-polygons-only",features:[]};
   storms.push(s);
  }
  const roles=new Set(a.warningAreas.map(f=>f.role));
  s.features=[...s.features.filter(f=>!roles.has(f.role)),...a.warningAreas];
 }
 return {adviceStatus,trackStatus,advices,storms,polygonStatus:storms.some(s=>s.features.some(f=>["uncertainty_area","warning_area","watch_area"].includes(f.role)))?"available":"unavailable"};
}
export async function fetchLiveCycloneSnapshot(fetchRef=fetch,{nowMs=Date.now(),signal=AbortSignal.timeout(15000)}={}){
 const response=await fetchRef(CYCLONE_MANIFEST_PATH,{method:"GET",credentials:"omit",redirect:"error",cache:"no-store",headers:{Accept:"application/json"},signal});
 if(!response.ok||response.redirected||!String(response.headers.get("content-type")).includes("application/json"))throw Error("Live cyclone data feed unavailable");
 if(Number(response.headers.get("content-length")||0)>16000000)throw Error("Cyclone feed too large");
 const raw=await response.text();
 if(raw.length>16000000)throw Error("Cyclone feed too large");
 return validateLiveCycloneSnapshot(JSON.parse(raw),{nowMs});
}
// Source content, not the nominal issue clock or advice number, identifies
// a track edition. Both XML and validated original GML carry the source hash.
export const cycloneTrackEdition=storm=>storm?JSON.stringify([storm.systemId,storm.productId,storm.issueUtc,storm.sourceSha256??null]):null;
export const cycloneMapCode=advice=>advice?.trackMapProduct??codeFromUrl(advice?.trackMapUrl);
// The index heartbeat is not authority for invalidating a verified current
// bulletin. Retain only unexpired products if an upstream read fails; a
// verified clear or a new source edition takes precedence.
export function reconcileCycloneProducts(previous,incoming,{nowMs=Date.now()}={}){
 const current=x=>Date.parse(x?.expiresUtc)>nowMs;
 const advice=(incoming.adviceStatus==="unavailable"?previous?.advices??[]:incoming.advices).filter(current);
 const fresh=new Map(incoming.storms.filter(current).map(s=>[s.systemId,s]));
 if(incoming.trackStatus==="unavailable")for(const old of previous?.storms??[]){
  if(!current(old)||old.geometrySource==="advice-polygons-only")continue;
  const replacement=fresh.get(old.systemId);
  if(!replacement||replacement.geometrySource==="advice-polygons-only")fresh.set(old.systemId,old);
 }
 const storms=[...fresh.values()].map(s=>{
  const a=advice.find(a=>a.systemId===s.systemId);
  const retained=s.features.filter(f=>!f.expiresUtc||Date.parse(f.expiresUtc)>nowMs);
  // A current verified/partly verified advice edition supersedes prior advice
  // polygons (including explicit empty warning areas), but does not replace GML cones.
  const areas=a?.warningAreas?.filter(f=>!f.expiresUtc||Date.parse(f.expiresUtc)>nowMs)??[];
  const replacedRoles=new Set(areas.map(f=>f.role));
  const keep=f=>a?.warningAreaStatus==="verified"?!["watch_area","warning_area"].includes(f.role):!replacedRoles.has(f.role);
  return {...s,features:a&&a.warningAreaStatus!=="unavailable"?[...retained.filter(keep),...areas]:retained};
 });
 return {...incoming,advices:advice,storms};
}
// The two roles are never combined, and the forecast cone cannot contribute
// to the lists. Aggregate distinct names only from current advice polygons.
export function cycloneAreaGroups(advice,{nowMs=Date.now()}={}){
 const result={};
 for(const role of ["warning_area","watch_area"]){
  const all=(advice?.warningAreas??[]).filter(f=>f.role===role);
  const active=all.filter(f=>Date.parse(f.expiresUtc)>nowMs&&f.geometrySource==="advice-wkt");
  const geometryComplete=advice?.warningAreaStatus==="verified"&&active.length===all.length;
  const report={areaStatus:active.length?"issued":geometryComplete?"empty":"unavailable"};
  for(const [key,status] of [["ldmgs","ldmgStatus"],["ddmgs","ddmgStatus"]]){
   const verified=active.filter(f=>f[status]==="verified");
   const names=verified.flatMap(f=>f[key]);
   report[key]=(key==="ldmgs"?mappedLdmgNames(names):[...new Set(names)]).sort((a,b)=>a.localeCompare(b,"en-AU"));
   report[status]=geometryComplete&&verified.length===active.length?"verified":verified.length?"partial":"unavailable";
  }
  result[role]=report;
 }
 return result;
}
export function cycloneSystemRows(data,{index=null,nowMs=Date.now()}={}){
 const allowed=index?new Set((index.headlines??[]).map(w=>codeFromUrl(w.url)).filter(Boolean)):null;
 const advices=(data?.advices??[]).filter(a=>Date.parse(a.expiresUtc)>nowMs&&(!allowed||allowed.has(a.productId)));
 const storms=(data?.storms??[]).filter(s=>Date.parse(s.expiresUtc)>nowMs).map(s=>({...s,features:s.features.filter(f=>!f.expiresUtc||Date.parse(f.expiresUtc)>nowMs)})).filter(s=>s.features.length);
 const rows=new Map();
 for(const a of advices)rows.set(a.systemId,{systemId:a.systemId,advice:a,storm:null,areaGroups:cycloneAreaGroups(a,{nowMs})});
 for(const s of storms){
  const row=rows.get(s.systemId)??{systemId:s.systemId,advice:null,storm:null};
  row.storm=s;rows.set(s.systemId,row);
 }
 return [...rows.values()];
}
const stamp=t=>new Date(t).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false})+" AEST";
export function renderCycloneSystemCard(documentRef,row,{selectedRole}={}){
 const el=(tag,v)=>{const n=documentRef.createElement(tag);if(v!=null)n.textContent=v;return n;};
 const node=el("div");node.className="storm cyclone-operational-summary";node.dataset.systemId=row.systemId;
 const a=row.advice,s=row.storm;
 const title=a?.name||s?.cycloneName||row.systemId;
 node.append(el("strong",title));
 const info=(label,value,parent=node)=>{if(value)parent.append(el("span",label+": "+value));};
 const link=(label,url)=>{const safe=safeBomLink(url);if(!safe)return;const x=el("a",label);x.href=safe;x.target="_blank";x.rel="noopener noreferrer";node.append(x);};
 const fixes=(s?.features??[]).filter(f=>f.role==="forecast_fix"&&Number.isInteger(f.category)&&f.validUtc);
 const peak=fixes.reduce((best,f)=>!best||f.category>best.category?f:best,null);
 const current=(s?.features??[]).filter(f=>f.role==="observed_fix"&&f.validUtc).sort((a,b)=>Date.parse(b.validUtc)-Date.parse(a.validUtc))[0];
 const categories=f=>f.category===0?"Tropical low":f.category==null?"Unclassified":"Category "+f.category;
 if(a){
  const status=el("b",!/^(?:none\.?|nil|no warning)$/i.test(a.warningZone?.trim())&&a.warningZone?"CYCLONE WARNING":!/^(?:none\.?|nil|no watch)$/i.test(a.watchZone?.trim())&&a.watchZone?"CYCLONE WATCH":"CYCLONE ADVICE");
  status.className="cyclone-advice-status";node.append(status);
  info("Issued",stamp(a.issueUtc));
 }else info("Advice","Current bulletin not verified");
 // Put useful actions ahead of the long advisory text. Both are direct official links.
 if(a)link("BoM warning advice",a.adviceUrl);
 const mapLink=s?.trackMapUrl??a?.trackMapUrl;
 if(mapLink)link("BoM forecast track map",mapLink);
 // Verified official QLD track-page HTML links IDQ65002 to image IDQ65001.
 // No image proxy, georeferencing or republishing: display directly from BoM
 // only when the operator expands it. Its live edition may update separately.
 if((s?.productId==="IDQ65002"||cycloneMapCode(a)==="IDQ65002")&&mapLink){
  const graphic=el("details");graphic.className="cyclone-full-advice cyclone-official-graphic";
  graphic.append(el("summary","View full official track graphic"));
  const imageUrl="https://www.bom.gov.au/fwo/IDQ65001.png";
  const anchor=el("a");anchor.href=imageUrl;anchor.target="_blank";anchor.rel="noopener noreferrer";
  const img=el("img");img.alt="Current BoM official track graphic (including likely track area and wind extents when issued)";
  img.style="display:block;width:100%;height:auto;max-width:640px;margin:5px 0";
  anchor.append(img);graphic.append(anchor);
  const source=el("span","Latest graphic directly from BoM; may update separately from the vector forecast. Select the image to enlarge.");
  graphic.append(source);
  graphic.addEventListener?.("toggle",()=>{if(graphic.open&&!img.src)img.src=imageUrl+"?edition="+encodeURIComponent(s?.sourceSha256??s?.issueUtc??a?.sourceSha256??a?.issueUtc??"current");});
  img.addEventListener?.("error",()=>{img.hidden=true;source.textContent="Graphic could not load; use the official forecast track map link above.";});
  node.append(graphic);
 }
 if(a){
  const groups=row.areaGroups??cycloneAreaGroups(a);
  const roles=selectedRole==="watch_area"?["watch_area","warning_area"]:["warning_area","watch_area"];
  for(const role of roles){
   const warning=role==="warning_area",zone=warning?a.warningZone:a.watchZone,report=groups[role];
   info(warning?"Warning zone":"Watch zone",zone);
   const section=el("div");section.className="cyclone-area-group-summary";
   if(section.style)section.style.cssText="display:grid;gap:3px;padding:5px 0;overflow-wrap:anywhere";
   section.append(el("strong",warning?"Warning area groups":"Watch area groups"));
   if(report.areaStatus==="empty")info("LDMGs / DDMGs","No issued area",section);
   else if(report.areaStatus==="unavailable")info("LDMGs / DDMGs","Current advice polygon unavailable",section);
   else for(const [key,status,label] of [["ldmgs","ldmgStatus","LDMGs"],["ddmgs","ddmgStatus","DDMGs"]]){
    const names=report[key],state=report[status];
    if(state==="verified")info(label+" ("+names.length+")",names.length?names.join(" · "):"Nil intersecting Queensland groups",section);
    else if(state==="partial")info(label+" ("+names.length+" confirmed)",(names.length?names.join(" · ")+" · ":"")+"Further intersections unverified",section);
    else info(label,"Boundary data unavailable",section);
   }
   node.append(section);
  }
 }
 if(peak)info("Forecast peak",categories(peak)+" · "+stamp(peak.validUtc));
 if(a){info("Intensity",a.intensity);info("Movement",a.movement);info("Location",a.location);}
 if(current&&!a){const [lon,lat]=current.geometry.coordinates;info("Current position",categories(current)+" · "+Math.abs(lat).toFixed(1)+"° "+(lat<0?"S":"N")+", "+Math.abs(lon).toFixed(1)+"° "+(lon<0?"W":"E"));}
 if(a?.nextAdvice)info("Next advice",a.nextAdvice);
 if(s){
  if(s.geometrySource==="advice-polygons-only")info("Track","Forecast unavailable");
  else info("Track",fixes.length+(current?1:0)+" published fixes · issued "+stamp(s.issueUtc));
  const roles=[...new Set(s.features.filter(f=>["watch_area","warning_area"].includes(f.role)).map(f=>f.role))];
  if(roles.length)info("Issued areas",roles.map(r=>r==="watch_area"?"Watch":"Warning").join(" and ")+" · original BoM polygons");
  if(s.geometrySource==="published-forecast-fixes"&&!s.features.some(f=>f.role==="uncertainty_area"))info("Forecast cone","See linked official BoM map");
  if(a?.warningAreaStatus!=="verified")info("Warning geometry","Source coverage incomplete");
 }else info("Track","Forecast data unavailable; use official map link");
 if(a){
  const detail=el("details");detail.className="cyclone-full-advice";detail.append(el("summary","Full warning details"));
  info("BoM advice",a.adviceNumber||a.productId,detail);info("Headline",a.headline,detail);
  if(a.cancelledZone&&!/^none\.?$/i.test(a.cancelledZone))info("Cancelled zone",a.cancelledZone,detail);
  for(const i of a.details)if(!/^(?:intensity|location|movement):/i.test(i))info("Discussion",i,detail);
  for(const i of a.impacts)info("Hazards",i,detail);
  for(const i of a.recommendedAction)info("Recommended action",i,detail);
  node.append(detail);
 }
 return node;
}
export function renderCycloneIndexLinks(documentRef,index,matchedCodes=[]){
 const out=[];
 const get=(w)=>{const url=safeBomLink(w?.url);return url?{url,code:codeFromUrl(url)}:null;};
 for(const w of [...(index?.headlines??[]),...(index?.trackMaps??[])]){
  const parsed=get(w);if(!parsed||matchedCodes.includes(parsed.code))continue;
  const div=documentRef.createElement("div");div.className="storm";
  const a=documentRef.createElement("a");
  a.href=Object.hasOwn(ADVICE_MAP,parsed.code)?"https://www.bom.gov.au/warning/tropical-cyclone-advice/"+parsed.code:
   Object.values(ADVICE_MAP).includes(parsed.code)?"https://www.bom.gov.au/warning/tropical-cyclone-forecast-track-map/"+parsed.code:parsed.url;
  a.target="_blank";a.rel="noopener noreferrer";
  a.textContent=text(w.headline,240)??(trackCodes.has(parsed.code)?"Official BoM forecast track map":"Official BoM cyclone advice");
  const note=documentRef.createElement("span");note.textContent=trackCodes.has(parsed.code)?"Track map listed by BoM; geometry not yet verified":"Active advice listed by BoM; bulletin details not yet verified";
  div.append(a,note);out.push(div);
 }
 return out;
}


