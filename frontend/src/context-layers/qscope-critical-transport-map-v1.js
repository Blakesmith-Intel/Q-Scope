import {TRANSPORT_REFRESH_MS,TRANSPORT_COLOURS,TRANSPORT_SOURCES,createTransportStore} from "./qscope-transport-model-v1.js?v=20261231";
const $=id=>document.getElementById(id);
const el=(tag,value,cls)=>{const n=document.createElement(tag);if(value!=null)n.textContent=value;if(cls)n.className=cls;return n;};
const stamp=v=>v?new Date(v).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false})+" AEST":"Not published";
const levels={cancelled:"Cancelled",advice:"Advice",watch:"Watch and Act",emergency:"Emergency Warning",closed:"Port closed"};
const priority={cancelled:4,advice:1,watch:2,emergency:3,closed:4};
export function transportMarker(kind,level,multiple=false){
 const colour=TRANSPORT_COLOURS[level]??"#9bb8c6",ink=kind==="marine"&&level==="advice"?"#17232b":"#fff";
 const glyph=kind==="rail"?'<rect x="12" y="8" width="16" height="23" rx="3"/><path d="M12 18h16M20 8v10M15 36l3-5m7 5-3-5"/><circle cx="17" cy="25" r="1.5"/><circle cx="23" cy="25" r="1.5"/>':'<circle cx="20" cy="10" r="3"/><path d="M20 13v20M13 18h14M8 24c0 5 5 10 12 10s12-5 12-10M8 24l4 4m20-4-4 4"/>';
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="40" height="42" viewBox="0 0 40 42"><rect x="2" y="2" width="36" height="36" rx="8" fill="#071b28" stroke="'+colour+'" stroke-width="3"/><g fill="none" stroke="#fff" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">'+glyph+'</g><circle cx="32" cy="8" r="6" fill="'+colour+'" stroke="#071b28" stroke-width="1.5"/><text x="32" y="11" text-anchor="middle" fill="'+ink+'" font-family="Arial" font-size="8" font-weight="bold">'+(multiple?"+":"!")+'</text></svg>';
 return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
}
export function groupTransportPoints(records){
 const map=new Map();for(const r of records){if(!r.coordinates)continue;const key=r.kind+":"+r.coordinates.join(",");
  if(!map.has(key))map.set(key,{id:key,coordinates:r.coordinates,kind:r.kind,records:[],level:r.level});
  const g=map.get(key);g.records.push(r);if(priority[r.level]>priority[g.level])g.level=r.level;
 }return [...map.values()];
}
export function initialiseCriticalTransport({viewer,CesiumRef=globalThis.Cesium,fetchImpl=globalThis.fetch}){
 let storage;try{storage=globalThis.localStorage;}catch{}
 const stores=Object.fromEntries(["rail","marine"].map(k=>[k,createTransportStore(k,{storage,fetchImpl})]));
 const groups=new Map(),sources={},inputs={},statuses={};let selected=null,pointer=null;
 const card=$("criticalTransportInfo"),title=$("criticalTransportInfoTitle"),rows=$("criticalTransportInfoRows");
 const info= (parent,label,value)=>{const line=el("div",null,"transport-detail-line");line.append(el("span",label),el("strong",value));parent.append(line);};
 function detail(r,state,parent){
  const section=el("section",null,"transport-detail-record");
  section.append(el("h3",r.kind==="rail"?r.label+" · "+r.route:r.location));
  info(section,"Status",levels[r.level]+(r.closed&&r.level!=="closed"?" · Port closed":""));
  info(section,"Cause",r.reason??"Not published");
  if(r.kind==="rail"){
   info(section,"Departure",r.location);info(section,"Destination",r.destination);info(section,"Service",r.serviceId);
   info(section,"Affected service date",stamp(r.affectedFrom));info(section,"Alternative transport",r.replacement);
  }else{
   if(r.notice)info(section,"Published notice",r.notice);
   info(section,"Issued / updated",stamp(r.updatedAt));
  }
  info(section,"Expected resumption",r.resumption?stamp(r.resumption):"Not published");
  info(section,"Position",r.coordinates?r.positionType:"Not verified; not mapped");
  info(section,"Source check",stamp(state.checkedAt)+(state.verified?"":" · last reported, current status unverified"));
  const a=el("a",r.kind==="rail"?"Queensland Rail Travel – service notice":"Maritime Safety Queensland – official dashboard");
  a.href=r.sourceUrl;a.target="_blank";a.rel="noopener noreferrer";section.append(a);parent.append(section);
 }
 function close(){card.hidden=true;selected=null;}
 function open(kind,records,groupId=null){
  selected={kind,groupId,all:groupId===null};const state=stores[kind].state();
  title.textContent=kind==="rail"?"Regional rail cancellations":"Maritime warnings / port closures";
  rows.replaceChildren();
  if(!records.length)rows.append(el("p",state.verified&&!state.unresolved?"No qualifying reports":"Current status not verified"));
  if(state.unresolved)rows.append(el("p",state.unresolved+" notice(s) pending verification"));
  for(const r of records)detail(r,state,rows);
  for(const c of document.querySelectorAll(".map-info-card:not(#criticalTransportInfo)"))c.hidden=true;
  card.hidden=false;
 }
 function render(kind){
  const src=sources[kind],state=stores[kind].state(),groupsForKind=groupTransportPoints(state.records);
  for(const [id,g] of groups){if(g.kind===kind)groups.delete(id);}
  src.entities.removeAll();
  for(const group of groupsForKind){
   groups.set(group.id,group);
   src.entities.add({id:group.id,position:CesiumRef.Cartesian3.fromDegrees(...group.coordinates),
    billboard:{image:transportMarker(kind,group.level,group.records.length>1),width:36,height:38,
      verticalOrigin:CesiumRef.VerticalOrigin.BOTTOM,heightReference:CesiumRef.HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY,
      color:CesiumRef.Color.WHITE.withAlpha(state.verified?1:.65)}});
  }
  const missing=state.records.filter(r=>!r.coordinates).length;
  statuses[kind].textContent=(state.verified?state.records.length+" qualifying reports":"Current status unverified"+(state.checkedAt?" · "+state.records.length+" last reported":""))+
   (state.unresolved?" · "+state.unresolved+" pending verification":"")+(missing?" · "+missing+" not mapped":"")+
   (state.checkedAt?" · checked "+stamp(state.checkedAt):"");
  statuses[kind].dataset.kind=state.verified&&!state.unresolved&&!missing?"ok":"warning";
  if(selected?.kind===kind){if(selected.all)open(kind,state.records);else {const g=groups.get(selected.groupId);if(g)open(kind,g.records,g.id);else close();}}
  viewer.scene.requestRender?.();
 }
 async function refresh(kind){await stores[kind].refresh();render(kind);}
 for(const kind of ["rail","marine"]){
  const source=new CesiumRef.CustomDataSource("qscope-transport-"+kind);sources[kind]=source;source.show=false;viewer.dataSources.add(source);
  const cap=kind[0].toUpperCase()+kind.slice(1),input=$("showTransport"+cap),status=$("transport"+cap+"MapStatus");inputs[kind]=input;statuses[kind]=status;
  input.addEventListener("change",()=>{source.show=input.checked;if(input.checked){render(kind);void refresh(kind);}else{if(selected?.kind===kind&&!selected.all)close();status.textContent="Layer off";viewer.scene.requestRender?.();}});
  $("listTransport"+cap).addEventListener("click",()=>{open(kind,stores[kind].state().records);void refresh(kind);});
 }
 $("closeCriticalTransportInfo").addEventListener("click",close);
 // Tap only; no GPU picking on mouse movement. Group identical departure
 // points so every simultaneously cancelled service is individually accessible.
 const canvas=viewer.scene.canvas;
 function down(e){if(e.target!==canvas||!Object.values(inputs).some(x=>x.checked))return;pointer={id:e.pointerId,x:e.clientX,y:e.clientY};}
 function up(e){
  const p=pointer;pointer=null;if(!p||p.id!==e.pointerId||Math.hypot(e.clientX-p.x,e.clientY-p.y)>10)return;
  const b=canvas.getBoundingClientRect(),pos=new CesiumRef.Cartesian2(e.clientX-b.left,e.clientY-b.top);
  for(const hit of viewer.scene.drillPick?.(pos,20,24,24)??[]){const id=hit?.id?.id??hit?.primitive?.id?.id;
   const g=groups.get(id);if(g&&inputs[g.kind].checked){open(g.kind,g.records,g.id);return;}}
  if(selected&&!selected.all)close();
 }
 window.addEventListener("pointerdown",down,{capture:true,passive:true});window.addEventListener("pointerup",up,{capture:true,passive:true});
 window.addEventListener("pointercancel",()=>{pointer=null;},{capture:true,passive:true});
 const timer=setInterval(()=>{if(!document.hidden)for(const k of ["rail","marine"])if(inputs[k].checked||selected?.kind===k)void refresh(k);},TRANSPORT_REFRESH_MS);
 window.addEventListener("pagehide",()=>clearInterval(timer),{once:true});
}
