import {warningContainsPoint} from "./bom-warning-terrain-imagery-v1.js?v=20261102-unified-terrain-warning-polygon-v1";
import {sharedFloodStore,floodImpactPresentation,floodSnapshotValid,floodSnapshotDelayed,floodEventActive} from "./qscope-flood-current-v1.js?v=20261205-flood-v3";
const GEOMETRY_URL="https://raw.githubusercontent.com/Blakesmith-Intel/Q-Scope/flood-data-v1/flood-geometry-v1.json";
const HASHES={IDM00017:"6c6c02d03d2cc2504d8f2c767c58c02f3ba4e5f209c3361edb775875a5e88bb0",IDM00020:"a83cf8404a307d62483e862ea41d7ec218a5278056765b87426a5d4f9814417c"};
export const colours={Watch:"#94a3b8",General:"#3b82f6",Minor:"#16a34a",Moderate:"#eab308",Major:"#dc2626"};
const rank={Watch:1,General:2,Minor:3,Moderate:4,Major:5};
export function floodAreas(snapshot,now=Date.now()){
 const areas=new Map();
 for(const name of Object.keys(snapshot?.rows??{})){
   const p=floodImpactPresentation(snapshot,name,now);
   for(const e of p.events){
     const id=e.product+":"+e.aac;
     const row=areas.get(id)??{...e,lgas:[],partial:p.partial};
     row.lgas.push(name);areas.set(id,row);
   }
 }
 return [...areas.values()].sort((a,b)=>rank[b.severity]-rank[a.severity]||a.description.localeCompare(b.description));
}
export function geometryIndex(data){
 if(data?.schema!=="qscope-flood-geometry-v1"||data.type!=="FeatureCollection"||!Array.isArray(data.features)||Object.entries(HASHES).some(([k,v])=>data.archiveHashes?.[k]!==v)||data.features.length!==250)throw Error("Unverified geometry");
 const index=new Map();
 for(const f of data.features){
   const p=f.properties,k=p?.layer+":"+p?.aac;
   if(!Object.hasOwn(HASHES,p?.layer)||!/^([A-Z]{2,3})_[A-Z]{2}\d+$/.test(p?.aac)||!["Polygon","MultiPolygon"].includes(f.geometry?.type)||index.has(k))throw Error("Invalid geometry record");
   index.set(k,f);
 }
 return index;
}
export function matchFloodPolygons(areas,index){
 const found=[],missing=[];
 for(const e of areas){
   if(e.scope!=="issued-area-applicability")continue;
   const f=index.get((e.kind==="watch"?"IDM00020:":"IDM00017:")+e.aac);
   if(!f||(e.kind==="warning"&&f.properties.product!==e.product)){missing.push(e);continue;}
   found.push({event:e,feature:f});
 }
 return {found,missing};
}
export function selectedFloodAreas(matches,longitude,latitude,enabled,now=Date.now()){
 if(!Number.isFinite(longitude)||!Number.isFinite(latitude))return [];
 const selected=new Map();
 for(const {event:e,feature:f} of matches??[]){
   if(enabled?.[e.kind]&&floodEventActive(e,now)&&warningContainsPoint(f.geometry,longitude,latitude))selected.set(e.product+":"+e.aac,e);
 }
 return [...selected.values()].sort((a,b)=>rank[b.severity]-rank[a.severity]||a.description.localeCompare(b.description));
}
export function floodBulletinDetails(snapshot,event){
 const product=snapshot?.products?.[event.product],detail=product?.bulletinDetails;
 if(!detail||Date.parse(detail.issued)!==Date.parse(event.issued))return null;
 const area=detail.areas?.[event.aac];
 if(!area)return null;
 return {headline:typeof area.headline==="string"?area.headline:"",
  description:typeof area.description==="string"?area.description:"",
  instruction:typeof area.instruction==="string"?area.instruction:""};
}
const $=id=>document.getElementById(id);
const node=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const fmt=t=>new Date(t).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",dateStyle:"short",timeStyle:"short"})+" AEST";
export function mountFloodMap({viewer,CesiumRef=globalThis.Cesium,store=sharedFloodStore,fetcher=(...a)=>fetch(...a),clock=()=>Date.now()}={}){
 const warning=$("showIssuedFloodWarnings"),watch=$("showIssuedFloodWatches"),open=$("openIssuedFloodReport"),dialog=$("issuedFloodReport"),status=$("issuedFloodStatus"),rows=$("issuedFloodReportRows"),countdown=$("issuedFloodCountdown");
 if(!viewer||!CesiumRef||![warning,watch,open,dialog,status,rows,countdown].every(Boolean))return false;
 const sources={warning:new CesiumRef.CustomDataSource("qscope-issued-flood-warnings"),watch:new CesiumRef.CustomDataSource("qscope-issued-flood-watches")};
 for(const s of Object.values(sources)){s.show=false;viewer.dataSources.add(s);}
 let index=null,geometryPending=null,lastGeometry=-Infinity,signature="",visibleMatches=[],selected=null,busy=false,reportDirty=false;
 const active=()=>warning.checked||watch.checked||dialog.open;
 const loadGeometry=async()=>{
   if(index||geometryPending||clock()-lastGeometry<15*60000)return geometryPending;
   lastGeometry=clock();
   geometryPending=(async()=>{try{const r=await fetcher(GEOMETRY_URL,{cache:"force-cache"});if(!r.ok)throw Error("Geometry unavailable");index=geometryIndex(await r.json());}catch{index=null;}finally{geometryPending=null;}})();
   return geometryPending;
 };
 function report(areas,health,snapshot){
   rows.replaceChildren();rows.append(node("p",health));
   const entries=selected?areas.filter(e=>selected.has(e.product+":"+e.aac)):areas;
   $("issuedFloodTitle").textContent=selected?"Selected flood warning information":"Flood warnings & Flood Watches";
   $("showAllIssuedFloodWarnings").hidden=!selected;
   if(!entries.length)rows.append(node("p",selected?"Selected warning is no longer current or verified.":"No current verified entries available."));
   for(const e of entries){
     const article=node("article");article.dataset.floodKey=e.product+":"+e.aac;
     article.append(node("strong",e.severity+" · "+e.description),node("p",e.product+" · "+(e.scope==="forecast-site"?"Forecast site":"Issued catchment")+" · "+e.lgas.join(", ")),node("p","Issued "+fmt(e.issued)+(e.kind==="watch"?" · Expires ":" · Bulletin expiry metadata ")+fmt(e.expiry)+(e.kind==="warning"&&Date.parse(e.expiry)<=clock()?" · Last issued warning retained; awaiting official resolution":e.retained?" · Retained, refresh unverified":"")));
     const details=floodBulletinDetails(snapshot,e);
     const title=details?.headline??snapshot?.products?.[e.product]?.edition?.titles?.[0];
     if(typeof title==="string"&&title.trim())article.append(node("h4",title));
     for(const body of [details?.description,details?.instruction]){
       if(typeof body==="string"&&body.trim()){const p=node("p",body);p.className="issued-flood-bulletin-text";article.append(p);}
     }
     if(!details)article.append(node("p","Full bulletin text not yet available in this verified snapshot. See the official BoM warnings below."));
     const a=node("a","Official BoM warnings ↗");a.href="https://www.bom.gov.au/qld/warnings.shtml";a.target="_blank";a.rel="noopener noreferrer";article.append(a);rows.append(article);
   }
   reportDirty=false;
 }
 function coords(ring){
   if(!Array.isArray(ring)||ring.length<4||ring.some(p=>!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>180||Math.abs(p[1])>90))throw Error("Invalid ring");
   return CesiumRef.Cartesian3.fromDegreesArray(ring.flatMap(p=>[p[0],p[1]]));
 }
 function draw(matches){
   for(const s of Object.values(sources))s.entities.removeAll();visibleMatches=[];
   for(const {event:e,feature:f} of [...matches].reverse()){
     const src=sources[e.kind],color=CesiumRef.Color.fromCssColorString(colours[e.severity]);
     const polys=f.geometry.type==="Polygon"?[f.geometry.coordinates]:f.geometry.coordinates;
     for(const [i,poly] of polys.entries()){
       const id="qscope-issued-flood:"+e.product+":"+e.aac+":"+i;
       const hierarchy=new CesiumRef.PolygonHierarchy(coords(poly[0]),poly.slice(1).map(r=>new CesiumRef.PolygonHierarchy(coords(r))));
       const ent=src.entities.add({id,name:e.severity+" · "+e.description,polygon:{hierarchy,material:color.withAlpha(e.kind==="watch"?0.08:0.2),classificationType:CesiumRef.ClassificationType.TERRAIN}});
       // Geographic selection uses the exact displayed polygon, not GPU pick IDs.
       for(const [j,ring] of poly.entries()){
         const line=src.entities.add({id:id+":edge:"+j,polyline:{positions:coords(ring),width:2,clampToGround:true,material:e.kind==="watch"?new CesiumRef.PolylineDashMaterialProperty({color,dashLength:16}):color}});
         // Preserve original warning outline and styling.
       }
     }
   }
   visibleMatches=matches;
   viewer.scene.requestRender?.();
 }
 async function tick(){
   sources.warning.show=warning.checked;sources.watch.show=watch.checked;
   viewer.scene.requestRender?.();
   if(!active()||document.hidden){countdown.textContent="Paused";return;}
   const next=store.nextAt?.()??clock();
   const secs=Math.max(0,Math.ceil((next-clock())/1000));countdown.textContent=busy?"Checking…":String(Math.floor(secs/60)).padStart(2,"0")+":"+String(secs%60).padStart(2,"0");
   if(busy)return;busy=true;
   try{
     await store.refresh();
     const snap=store.read(),areas=floodAreas(snap,clock());
     if((warning.checked||watch.checked)&&areas.some(e=>e.scope==="issued-area-applicability"))await loadGeometry();
     const matches=index?matchFloodPolygons(areas,index):{found:[],missing:areas.filter(e=>e.scope==="issued-area-applicability")};
     const valid=floodSnapshotValid(snap,clock()),delayed=floodSnapshotDelayed(snap,clock());
     const health=!valid?"Data unavailable":delayed?"Last published warning snapshot · refresh delayed; absence is not an all-clear":snap.coverage==="current"&&!areas.some(e=>e.partial)?(areas.length?"Verified issued warnings and watches":"No current warnings or watches"):"Partial coverage · absence is not an all-clear";
     const msg=health+(valid?" · Snapshot checked "+fmt(snap.checkedUtc):"")+((warning.checked||watch.checked)&&matches.missing.length?" · Some polygons unavailable":"");
     status.textContent=msg;
     const sig=JSON.stringify([areas,health,snap?.checkedUtc,!!index]);
     if(sig!==signature){
       try{draw(matches.found);signature=sig;}catch{draw([]);status.textContent=health+" · Polygon rendering unavailable";}
       reportDirty=true;
     }
     if(dialog.open&&reportDirty)report(areas,status.textContent,snap);
   }finally{busy=false;}
 }
 const changed=()=>{reportDirty=true;void tick();};
 warning.addEventListener("change",changed);watch.addEventListener("change",changed);
 const openAll=()=>{selected=null;reportDirty=true;if(!dialog.open)dialog.showModal();void tick();};
 open.addEventListener("click",openAll);
 $("showAllIssuedFloodWarnings").addEventListener("click",openAll);
 $("closeIssuedFloodReport").addEventListener("click",()=>dialog.close());
 dialog.addEventListener("close",()=>{selected=null;reportDirty=true;});
 // Same window-capture approach as existing official storm warnings:
 // camera gesture interception cannot swallow taps on mobile/desktop.
 const canvas=viewer.scene.canvas,mapContainer=$("cesiumContainer");
 let pointerStart=null;
 const blocked=e=>e.target?.closest?.("#nav,#controlSidebar,#issuedFloodReport,#officialBomWarningInfo,#officialBomWarningGroupsReport,#floodRoadClosureInfo,#powerOutageInfo,#riverGaugeInfo,#qfdTechnicalRescueInfo");
 const down=e=>{
   if(pointerStart&&pointerStart.id!==e.pointerId){pointerStart=null;return;}
   if(!(warning.checked||watch.checked)||!visibleMatches.length||!mapContainer?.contains(e.target)||blocked(e)||(e.button!==undefined&&e.button!==0)||e.isPrimary===false)return;
   pointerStart={id:e.pointerId,x:e.clientX,y:e.clientY,time:performance.now(),moved:false};
 };
 const move=e=>{if(pointerStart?.id===e.pointerId&&Math.hypot(e.clientX-pointerStart.x,e.clientY-pointerStart.y)>12)pointerStart.moved=true;};
 const cancel=e=>{if(pointerStart?.id===e.pointerId)pointerStart=null;};
 const up=e=>{
   if(pointerStart?.id!==e.pointerId)return;
   const p=pointerStart;pointerStart=null;
   if(p.moved||Math.hypot(e.clientX-p.x,e.clientY-p.y)>12||performance.now()-p.time>700||blocked(e)||dialog.open||$("officialBomWarningGroupsReport")?.open||document.querySelector?.("dialog[open]"))return;
   const rect=canvas.getBoundingClientRect();
   if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)return;
   const xy=new CesiumRef.Cartesian2(e.clientX-rect.left,e.clientY-rect.top);
   const picked=viewer.scene.drillPick(xy,8,18,18)||[];
   if(picked.some(x=>{const entity=x.id??x.primitive?.id;return entity?.stormTrackerRoadClosureId||entity?.stormTrackerPowerOutageId||entity?.stormTrackerRiverGaugeId||entity?.stormTrackerRainGaugeId||entity?.stormTrackerQfdRescueId||entity?.qscopeBomWindWmo;}))return;
   const ray=viewer.camera.getPickRay(xy),hit=ray?viewer.scene.globe.pick(ray,viewer.scene):null;
   if(!hit)return;
   const loc=CesiumRef.Cartographic.fromCartesian(hit);
   const snap=store.read(),now=clock();
   // A previously rendered but now resolved feature must not reopen.
   const current=new Set(floodAreas(snap,now).map(a=>a.product+":"+a.aac+":"+a.issued));
   const matches=selectedFloodAreas(visibleMatches,CesiumRef.Math.toDegrees(loc.longitude),CesiumRef.Math.toDegrees(loc.latitude),{warning:warning.checked,watch:watch.checked},now).filter(a=>current.has(a.product+":"+a.aac+":"+a.issued));
   if(!matches.length)return;
   selected=new Set(matches.map(a=>a.product+":"+a.aac));reportDirty=true;dialog.showModal();report(floodAreas(snap,now),status.textContent,snap);void tick();
 };
 for(const [name,fn] of [["pointerdown",down],["pointermove",move],["pointerup",up],["pointercancel",cancel]])window.addEventListener(name,fn,{capture:true,passive:true});
 const timer=setInterval(()=>{void tick();},1000);
 window.addEventListener("pagehide",()=>{clearInterval(timer);for(const [name,fn] of [["pointerdown",down],["pointermove",move],["pointerup",up],["pointercancel",cancel]])window.removeEventListener(name,fn,true);document.removeEventListener("visibilitychange",changed);},{once:true});
 document.addEventListener("visibilitychange",changed);return true;
}
