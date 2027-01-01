// The wallboard consumes the same source-proven snapshot as the issued
// warning map/LGA report; no map geometry, per-LGA request or gauge inference.
import {floodSnapshotValid,floodSnapshotDelayed,floodEventActive,floodImpactPresentation,classifyFloodListingTitle,floodListingInterstateOnly} from "./context-layers/qscope-flood-current-v1.js?v=20261205-flood-v3-listing-scope-v2";
export const FLOOD_WARNING_REFRESH_MS=15*60000;
export const FLOOD_SEVERITIES=Object.freeze(["Major","Moderate","Minor","General","Watch"]);
const clean=v=>String(v??"").replace(/\s+/g," ").trim();
const isProduct=v=>/^ID[A-Z]\d{5}$/.test(v);
const validEvent=(e,now)=>isProduct(e?.product)&&typeof e.aac==="string"&&!!e.aac&&!!clean(e.description)&&
 FLOOD_SEVERITIES.includes(e.severity)&&((e.kind==="watch"&&e.severity==="Watch")||(e.kind==="warning"&&e.severity!=="Watch"))&&floodEventActive(e,now);
function snapshotFloodWarnings(snapshot,now){
 const groups=FLOOD_SEVERITIES.map(severity=>({severity,entries:[]}));
 if(!floodSnapshotValid(snapshot,now)||Object.keys(snapshot.rows).length!==78||Object.values(snapshot.rows).some(r=>!Array.isArray(r)))
  return {state:"unverified",partial:true,checkedAt:0,groups,total:0,delayed:false};
 const delayed=floodSnapshotDelayed(snapshot,now),checkedAt=Date.parse(snapshot.checkedUtc);
 let partial=delayed||snapshot.coverage!=="current";
 const entries=new Map(),conflicts=new Set();
 const outOfScope=e=>floodListingInterstateOnly(...(snapshot.products?.[e.product]?.edition?.titles??[]))||floodListingInterstateOnly(e.description);
 const add=(e,scope)=>{
  if(outOfScope(e))return;
  if(!validEvent(e,now)){partial=true;return;}
  const id=e.product+":"+e.aac,retained=delayed||!!e.retained||e.kind==="warning"&&Date.parse(e.expiry)<=now;
  if(retained||scope==="unverified-area"||scope==="forecast-site-unverified")partial=true;
  const item={id,product:e.product,aac:e.aac,name:clean(e.description),severity:e.severity,kind:e.kind,scope,retained,issued:e.issued};
  if(conflicts.has(id))return;
  const old=entries.get(id);
  if(old){
   const sameIssue=Date.parse(old.issued)===Date.parse(item.issued);
   if(old.severity!==item.severity||old.name!==item.name||old.scope!==item.scope||!sameIssue){partial=true;if(sameIssue){entries.delete(id);conflicts.add(id);return;}}
   if(Date.parse(old.issued)>Date.parse(item.issued))return;
   // Keep the verified scope; repeated intersection rows are not additional warnings.
   item.retained=item.retained||old.retained;
  }
  entries.set(id,item);
 };
 for(const name of Object.keys(snapshot.rows)){
  const view=floodImpactPresentation(snapshot,name,now);
  if(view.partial)partial=true;
  for(const e of view.events)add(e,e.scope);
 }
 // A paired Queensland bulletin may have a valid issued area but no verified
 // LGA intersection. Preserve its positive evidence, explicitly qualified.
 // Do not import unallocated interstate products as Queensland warnings.
 for(const [product,record] of Object.entries(snapshot.products??{})){
  if(!/^IDQ\d{5}$/.test(product)||floodListingInterstateOnly(...(record?.edition?.titles??[])))continue;
  for(const a of Object.values(record?.active??{})){
   if(a&&outOfScope({...a,product}))continue;
   if(entries.has(product+":"+a?.aac)||conflicts.has(product+":"+a?.aac))continue;
   if(!a||!["river-basin","river-site","flood-watch-area"].includes(a.type)||!["NEW","UPD"].includes(a.phase)){partial=true;continue;}
   const e={...a,product,retained:!!snapshot.errors?.[product]||!snapshot.listedProducts?.includes(product)};
   if(e.kind==="watch"&&Date.parse(e.expiry)<=now){partial=true;continue;}
   add(e,a.type==="river-site"?"forecast-site-unverified":"unverified-area");
   partial=true;
  }
 }
 for(const item of entries.values())groups.find(g=>g.severity===item.severity).entries.push(item);
 for(const g of groups)g.entries.sort((a,b)=>a.name.localeCompare(b.name,"en-AU")||a.id.localeCompare(b.id));
 return {state:entries.size?"active":partial?"unverified":"clear",partial,checkedAt,groups,total:entries.size,delayed};
}
// The index verifies CURRENT Queensland product listings independently of
// the geographical snapshot. It never modifies the map, LGA or gauge models.
const INDEX_SCHEMA="QScopeBoMFloodIndexV1",INDEX_SOURCE="https://www.bom.gov.au/qld/warnings.shtml";
const INDEX_AGE=20*60000;
const inScope=e=>!floodListingInterstateOnly(e?.title,e?.catchment);
const canonical=v=>clean(v).toLowerCase().replace(/^the\s+/,"");
const identityFromTitle=v=>clean(v).match(/\bflood\s+(warning|watch)\s+for\s+(.+)$/i);
function sameListing(a,b){
 if(a.kind!==b.kind)return false;
 if(a.code&&b.code&&a.code!==b.code)return false;
 return !!(a.code&&b.code&&a.code===b.code||a.url&&a.url===b.url||
   a.catchment&&b.catchment&&canonical(a.catchment)===canonical(b.catchment));
}
export function validLiveFloodIndex(index,now=Date.now()){
 const checked=Date.parse(index?.checkedUtc);
 return index?.schema===INDEX_SCHEMA&&index.source===INDEX_SOURCE&&
  ["verified","partial"].includes(index.status)&&Number.isFinite(checked)&&checked<=now+120000&&now-checked<=INDEX_AGE&&
  Array.isArray(index.entries)&&index.entries.length<=100&&index.entries.every(e=>{
   let url;try{url=new URL(e.url);}catch{return false;}
   return ["www.bom.gov.au","bom.gov.au"].includes(url.hostname)&&url.protocol==="https:"&&!url.username&&!url.password&&
    ["warning","watch"].includes(e.kind)&&["active","final"].includes(e.phase)&&
    (e.code===null||/^IDQ20[789]\d{2}$/.test(e.code))&&
    typeof e.title==="string"&&!!clean(e.title)&&e.title.length<=350&&typeof e.catchment==="string"&&!!clean(e.catchment)&&e.catchment.length<=350&&
    (e.category===null||FLOOD_SEVERITIES.includes(e.category))&&(e.kind==="watch"?e.category==="Watch":e.category!=="Watch")&&
    (e.phase!=="final"||classifyFloodListingTitle(e.title)?.phase==="final");
  });
}
// Explicit, current final listings resolve previous matching live listings.
// Mere absence or a failed refresh MUST NOT remove an earlier positive.
export function reconcileLiveFloodIndex(previous,next,now=Date.now()){
 if(!validLiveFloodIndex(next,now)||previous&&Date.parse(next.checkedUtc)<Date.parse(previous.checkedUtc))return previous??null;
 const entries=next.entries.filter(inScope).map(e=>({...e,category:classifyFloodListingTitle(e.title)?.category??e.category,retained:false,observedUtc:next.checkedUtc,...(e.phase==="final"?{finalCheckedUtc:next.checkedUtc}:{})}));
 for(const old of previous?.entries??[]){
  if(!inScope(old))continue;
  if(entries.some(e=>sameListing(e,old)))continue;
  if(old.phase==="active")entries.push({...old,retained:true});
  // A final tombstone remains valid for the prior edition after the Bureau
  // removes it from its current list. Never use it against a newer issue.
  else if(old.phase==="final"&&Date.parse(old.finalCheckedUtc??previous.checkedUtc)>now-7*86400000&&entries.length<100)
   entries.push({...old,retained:false,finalCheckedUtc:old.finalCheckedUtc??previous.checkedUtc});

 }
 return {...next,entries,status:next.status==="verified"&&!entries.some(e=>e.retained)?"verified":"partial"};
}
function snapshotListing(snapshot,product){
 const record=snapshot?.products?.[product];
 const titles=record?.edition?.titles??[];
 const kind=record?.edition?.kind??Object.values(record?.active??{})[0]?.kind;
 return {kind,code:product,issued:record?.issued,titles,catchments:titles.map(identityFromTitle).filter(Boolean).map(m=>canonical(m[2]))};
}
function matchesProduct(listing,record){
 if(!record.kind||record.kind!==listing.kind||!/^IDQ/.test(record.code))return false;
 if(listing.code&&listing.code!==record.code)return false;
 return listing.code===record.code||record.catchments.includes(canonical(listing.catchment));
}
// The wallboard counts issued BoM PRODUCTS, not their constituent river
// basins, forecast sites, or LGA intersections. Preserve the area records
// internally for validation and the independent map/LGA reporting layers.
function summariseFloodBulletins(model,snapshot){
 const byProduct=new Map();
 for(const g of model.groups)for(const e of g.entries){
  const key=isProduct(e.product)?e.product:e.id;
  if(!byProduct.has(key))byProduct.set(key,[]);
  byProduct.get(key).push(e);
 }
 const groups=FLOOD_SEVERITIES.map(severity=>({severity,entries:[]}));
 const rank=severity=>{const i=FLOOD_SEVERITIES.indexOf(severity);return i<0?FLOOD_SEVERITIES.length:i;};
 for(const [id,items] of byProduct){
  const ordered=[...items].sort((a,b)=>rank(a.severity)-rank(b.severity)||Date.parse(b.issued)-Date.parse(a.issued));
  const direct=ordered.find(e=>e.scope==="official-listing"),best=direct??ordered[0];
  // A current listing's explicit title always wins. In the geographic
  // fallback, use a source-issued active product heading when available;
  // otherwise retain the highest explicitly issued area/site severity and
  // its qualifying scope, not a speculative catchment-wide level.
  const titles=(snapshot?.products?.[best.product]?.edition?.titles??[]).map(title=>({title,classification:classifyFloodListingTitle(title)}))
    .filter(x=>x.classification?.phase==="active"&&x.classification.kind===best.kind&&x.classification.category);
  const named=[...titles].sort((a,b)=>rank(a.classification.category)-rank(b.classification.category))[0];
  const category=direct?best.severity:named?.classification.category??best.severity;
  const catchments=[...new Set(titles.map(t=>identityFromTitle(t.title)?.[2]?.replace(/^the\s+/i,"")).filter(Boolean))];
  const name=direct?best.name:named&&catchments.length?catchments.join(" · "):best.name;
  const item={...best,id,name,severity:category,scope:direct?best.scope:named?"official-bulletin":best.scope,
    retained:items.some(e=>e.retained),areaCount:items.length};
  let group=groups.find(g=>g.severity===category);
  if(!group){group={severity:category,entries:[]};groups.push(group);}
  group.entries.push(item);
 }
 for(const g of groups)g.entries.sort((a,b)=>a.name.localeCompare(b.name,"en-AU")||a.id.localeCompare(b.id));
 return {...model,groups,total:byProduct.size};
}
export function wallboardFloodWarnings(snapshot,now=Date.now(),index=null){
 const base=snapshotFloodWarnings(snapshot,now);
 const stale=!validLiveFloodIndex(index,now);
 // Last issued live positives remain visible on a source outage, even when
 // the slower geographic snapshot has never seen that edition.
 if(stale){
  const checked=Date.parse(index?.checkedUtc);
  if(!Number.isFinite(checked)||checked>now||!validLiveFloodIndex(index,checked)||
     !index.entries.some(e=>e.phase==="active"&&inScope(e)))return summariseFloodBulletins(base,snapshot);
  index={...index,status:"partial",entries:index.entries.filter(e=>e.phase==="active"&&inScope(e)).map(e=>({...e,retained:true}))};
 }
 const checkedAt=Date.parse(index.checkedUtc);
 const snapshotCurrent=floodSnapshotValid(snapshot,now)&&!floodSnapshotDelayed(snapshot,now)&&snapshot.coverage==="current";
 const active=index.entries.filter(e=>{
  if(e.phase!=="active"||!inScope(e))return false;
  if(!(stale||e.retained)||!snapshotCurrent)return true;
  // A later explicitly paired final edition from the existing primary
  // geographic source also resolves a retained live headline.
  return !Object.entries(snapshot.products??{}).some(([code,p])=>
   ["FIN","CAN"].includes(p.edition?.phase)&&!Object.keys(p.active??{}).length&&
   matchesProduct(e,snapshotListing(snapshot,code))&&Date.parse(p.issued)>Date.parse(e.observedUtc??index.checkedUtc));
 });
 if(stale&&!active.length&&snapshotCurrent)return summariseFloodBulletins(base,snapshot);
 const finals=index.entries.filter(e=>e.phase==="final"&&!e.retained&&inScope(e)),groups=FLOOD_SEVERITIES.map(severity=>({severity,entries:[]}));
 let partial=index.status!=="verified",total=0;
 const represented=new Set();
 const add=(category,e)=>{
  let g=groups.find(x=>x.severity===category);
  if(!g){g={severity:category,entries:[]};groups.push(g);}
  g.entries.push(e);total++;
 };
 for(const g of base.groups)for(const e of g.entries){
  const record=snapshotListing(snapshot,e.product);
  // A current active entry wins an ambiguous active/final conflict. A
  // product-level final may clear only the same exact known product/catchment.
  const matchedActive=active.filter(a=>matchesProduct(a,record));
  if(matchedActive.length===0&&finals.some(a=>matchesProduct(a,record)&&Number.isFinite(Date.parse(record.issued))&&Date.parse(record.issued)<=Date.parse(a.finalCheckedUtc??index.checkedUtc))){represented.add(e.product);continue;}
  // A current heading, including an ungraded General warning, wins
  // immediately rather than inheriting an older geographical severity.
  if(matchedActive.length){represented.add(e.product);continue;} // use the LIVE headline, not stale area severity
  if(!/^IDQ/.test(e.product)&&!base.delayed&&!e.retained){add(g.severity,e);represented.add(e.product);if(base.partial)partial=true;continue;}
  add(g.severity,{...e,retained:true});represented.add(e.product);partial=true;
 }
 // Preserve the fact of a prior independently issued warning even if its
 // geographical mapping is unavailable. Never turn an unmatched prior active
 // into an all-clear merely because it disappeared from the current list.
 for(const [product,p] of Object.entries(snapshot?.products??{})){
  if(!Object.keys(p?.active??{}).length||represented.has(product)||floodListingInterstateOnly(...(p?.edition?.titles??[]))||Object.values(p.active).every(a=>floodListingInterstateOnly(a?.description)))continue;
  const record=snapshotListing(snapshot,product);
  if(active.some(a=>matchesProduct(a,record))||finals.some(a=>matchesProduct(a,record)&&Number.isFinite(Date.parse(record.issued))&&Date.parse(record.issued)<=Date.parse(a.finalCheckedUtc??index.checkedUtc)))continue;
  partial=true;
 }
 for(const a of active){
  // The official heading is authoritative. Ungraded flood warnings are
  // General, irrespective of initial or subsequent issue; never infer an
  // unstated Minor/Moderate/Major class from observations.
  const stated=classifyFloodListingTitle(a.title)?.category??a.category;
  const category=stated??"General";
  if(a.retained)partial=true;
  const matchingCodes=Object.keys(snapshot?.products??{}).filter(code=>matchesProduct(a,snapshotListing(snapshot,code)));
  const product=a.code??(matchingCodes.length===1?matchingCodes[0]:"BoM Queensland");
  add(category,{id:a.url+"\n"+canonical(a.catchment)+"\n"+a.kind,product,aac:"",name:a.catchment,
    severity:category,kind:a.kind,scope:"official-listing",retained:!!a.retained,issued:a.observedUtc??index.checkedUtc,sourceUrl:a.url});
 }
 for(const g of groups)g.entries.sort((a,b)=>a.name.localeCompare(b.name,"en-AU"));
 return summariseFloodBulletins({state:total?"active":partial?"unverified":"clear",partial,checkedAt,groups,total,delayed:stale,source:"live-index"},snapshot);
}
// Always give both hazards a 15-second face, irrespective of source status.
// A clear or unverified state changes its own content, never the shared phase.
export function hazardRotation(phase){
 return {face:phase%2?"flood":"cyclone",pagePhase:Math.floor(phase/2)};
}

export function createFloodWarningDeck(root,pager,{documentRef=document,rotationPhase=()=>0,onTransition=fn=>fn()}={}){
 let model=null,pages=[],page=0,lastWidth=0,lastHeight=0;
 const el=(tag,text,cls)=>{const n=documentRef.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 const label=e=>e.name+(e.scope==="forecast-site"?" (site)":e.scope==="forecast-site-unverified"?" (site; location unverified)":e.scope==="unverified-area"?" (area unverified)":"")+(e.retained?" · last issued":"");
 function row(g,entries){
  const n=el("section",null,"flood-warning-group");n.dataset.severity=g.severity;
  const heading=el("h3",null,"flood-warning-heading");heading.append(el("span",g.severity),el("b",String(g.entries.length)));
  const names=el("div",null,"flood-warning-catchments");
  if(!entries.length)names.textContent=model.partial?"No confirmed listings":"Nil reported";
  else entries.forEach((e,i)=>{if(i)names.append(el("span"," · "));const a=el("a",label(e));a.href=e.sourceUrl||"https://www.bom.gov.au/qld/warnings.shtml";a.target="_blank";a.rel="noopener noreferrer";a.title=e.scope==="official-listing"?"BoM current bulletin · index checked "+e.issued:e.scope==="official-bulletin"?e.product+" · issued "+e.issued:e.product+" · "+e.aac+" · "+e.issued;names.append(a);});
  n.append(heading,names);return n;
 }
 const selected=()=>rotationPhase()%Math.max(1,pages.length);
 function show(){
  page=selected();root.replaceChildren(...(pages[page]??[]));
  pager.textContent=pages.length>1?"Flood warnings · "+(page+1)+" / "+pages.length:"";
  pager.dataset.visible=String(pages.length>1);
 }
 function layout(){
  lastWidth=root.clientWidth;lastHeight=root.clientHeight;
  if(!model){pages=[[el("div","Awaiting official flood warning verification","static-warning-empty")]];show();return;}
  if(!model.total){pages=[[el("div",model.state==="clear"?(model.source==="live-index"?"No current Queensland flood warnings or watches":"No current flood warnings or watches"):"Awaiting current BoM flood update","static-warning-empty"+(model.state==="clear"?"":" flood-warning-unverified"))]];show();return;}
  const constrained=typeof window!=="undefined"&&window.matchMedia?.("(min-width:1280px) and (min-height:620px)").matches&&lastHeight>0;
  if(!constrained){pages=[model.groups.map(g=>row(g,g.entries))];show();return;}
  const capacity=lastHeight-2,gap=3;
  const measured=n=>{root.replaceChildren(n);return n.getBoundingClientRect().height;};
  const pieces=[];
  for(const g of model.groups){
   let names=[];
   const flush=()=>{const n=row(g,names);pieces.push({n,h:measured(n)});names=[];};
   for(const e of g.entries){
    const candidate=[...names,e];
    if(names.length&&measured(row(g,candidate))>capacity)flush();
    names.push(e);
   }
   flush();
  }
  pages=[];let current=[],height=0;
  for(const piece of pieces){
   if(current.length&&height+gap+piece.h>capacity){pages.push(current);current=[];height=0;}
   height+=(current.length?gap:0)+piece.h;current.push(piece.n);
  }
  if(current.length)pages.push(current);
  show();
 }
 if(typeof ResizeObserver!=="undefined")new ResizeObserver(()=>{if(root.clientWidth!==lastWidth||root.clientHeight!==lastHeight||!pages.length)layout();}).observe(root);
 return {set(next){model=next;layout();},reflow:layout,tick({animate=true}={}){if(pages.length>1&&page!==selected()){if(animate)onTransition(show);else show();}}};
}
