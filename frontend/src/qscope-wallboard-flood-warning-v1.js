// The wallboard consumes the same source-proven snapshot as the issued
// warning map/LGA report; no map geometry, per-LGA request or gauge inference.
import {floodSnapshotValid,floodSnapshotDelayed,floodEventActive,floodImpactPresentation} from "./context-layers/qscope-flood-current-v1.js?v=20261205-flood-v3";
export const FLOOD_WARNING_REFRESH_MS=15*60000;
export const FLOOD_SEVERITIES=Object.freeze(["Major","Moderate","Minor","General","Watch"]);
const clean=v=>String(v??"").replace(/\s+/g," ").trim();
const isProduct=v=>/^ID[A-Z]\d{5}$/.test(v);
const validEvent=(e,now)=>isProduct(e?.product)&&typeof e.aac==="string"&&!!e.aac&&!!clean(e.description)&&
 FLOOD_SEVERITIES.includes(e.severity)&&((e.kind==="watch"&&e.severity==="Watch")||(e.kind==="warning"&&e.severity!=="Watch"))&&floodEventActive(e,now);
export function wallboardFloodWarnings(snapshot,now=Date.now()){
 const groups=FLOOD_SEVERITIES.map(severity=>({severity,entries:[]}));
 if(!floodSnapshotValid(snapshot,now)||Object.keys(snapshot.rows).length!==78||Object.values(snapshot.rows).some(r=>!Array.isArray(r)))
  return {state:"unverified",partial:true,checkedAt:0,groups,total:0,delayed:false};
 const delayed=floodSnapshotDelayed(snapshot,now),checkedAt=Date.parse(snapshot.checkedUtc);
 let partial=delayed||snapshot.coverage!=="current";
 const entries=new Map(),conflicts=new Set();
 const add=(e,scope)=>{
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
  if(!/^IDQ\d{5}$/.test(product))continue;
  for(const a of Object.values(record?.active??{})){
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
// Unknown is not clear. A confirmed clear face leaves the other face in
// view; if both are clear display a single combined clear summary.
export function hazardRotation(phase,cyclone,flood){
 const both=cyclone!=="clear"&&flood!=="clear";
 if(both)return {face:phase%2?"flood":"cyclone",pagePhase:Math.floor(phase/2),both};
 return {face:flood==="clear"&&cyclone!=="clear"?"cyclone":"flood",pagePhase:phase,both};
}

export function createFloodWarningDeck(root,pager,{documentRef=document,rotationPhase=()=>0,onTransition=fn=>fn()}={}){
 let model=null,pages=[],page=0,lastWidth=0,lastHeight=0;
 const el=(tag,text,cls)=>{const n=documentRef.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
 const label=e=>e.name+(e.scope==="forecast-site"?" (site)":e.scope==="forecast-site-unverified"?" (site; location unverified)":e.scope==="unverified-area"?" (area unverified)":"")+(e.retained?" · last issued":"");
 function row(g,entries){
  const n=el("section",null,"flood-warning-group");n.dataset.severity=g.severity;
  const heading=el("h3",null,"flood-warning-heading");heading.append(el("span",g.severity),el("b",g.entries.length?String(g.entries.length)+(model.partial?"+":""):model.partial?"—":"0"));
  const names=el("div",null,"flood-warning-catchments");
  if(!entries.length)names.textContent=model.partial?"Not verified":"Nil reported";
  else entries.forEach((e,i)=>{if(i)names.append(el("span"," · "));const a=el("a",label(e));a.href="https://www.bom.gov.au/qld/warnings.shtml";a.target="_blank";a.rel="noopener noreferrer";a.title=e.product+" · "+e.aac+" · "+e.issued;names.append(a);});
  n.append(heading,names);return n;
 }
 const selected=()=>rotationPhase()%Math.max(1,pages.length);
 function show(){
  page=selected();root.replaceChildren(...(pages[page]??[]));
  pager.textContent=pages.length>1?"Flood areas · "+(page+1)+" / "+pages.length:"";
  pager.dataset.visible=String(pages.length>1);
 }
 function layout(){
  lastWidth=root.clientWidth;lastHeight=root.clientHeight;
  if(!model){pages=[[el("div","Awaiting official flood warning verification","static-warning-empty")]];show();return;}
  if(!model.total){pages=[[el("div",model.state==="clear"?"No current flood warnings or watches":"Flood warning status unverified","static-warning-empty"+(model.state==="clear"?"":" flood-warning-unverified"))]];show();return;}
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
