import {sharedFloodStore,floodImpactPresentation} from "./qscope-flood-current-v1.js?v=20261205-flood-v2";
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
const $=id=>document.getElementById(id);
const node=(tag,text)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;return n;};
const fmt=t=>new Date(t).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",dateStyle:"short",timeStyle:"short"})+" AEST";
export function mountFloodMap({viewer,CesiumRef=globalThis.Cesium,store=sharedFloodStore,fetcher=(...a)=>fetch(...a),clock=()=>Date.now()}={}){
 const warning=$("showIssuedFloodWarnings"),watch=$("showIssuedFloodWatches"),open=$("openIssuedFloodReport"),dialog=$("issuedFloodReport"),status=$("issuedFloodStatus"),rows=$("issuedFloodReportRows"),countdown=$("issuedFloodCountdown");
 if(!viewer||!CesiumRef||![warning,watch,open,dialog,status,rows,countdown].every(Boolean))return false;
 const sources={warning:new CesiumRef.CustomDataSource("qscope-issued-flood-warnings"),watch:new CesiumRef.CustomDataSource("qscope-issued-flood-watches")};
 for(const s of Object.values(sources)){s.show=false;viewer.dataSources.add(s);}
 let index=null,geometryPending=null,lastGeometry=-Infinity,signature="",rendered=new Map(),selected=null,busy=false;
 const active=()=>warning.checked||watch.checked||dialog.open;
 const loadGeometry=async()=>{
   if(index||geometryPending||clock()-lastGeometry<15*60000)return geometryPending;
   lastGeometry=clock();
   geometryPending=(async()=>{try{const r=await fetcher(GEOMETRY_URL,{cache:"force-cache"});if(!r.ok)throw Error("Geometry unavailable");index=geometryIndex(await r.json());}catch{index=null;}finally{geometryPending=null;}})();
   return geometryPending;
 };
 function report(areas,health){
   rows.replaceChildren();rows.append(node("p",health));
   if(!areas.length)rows.append(node("p","No current verified entries available."));
   for(const e of areas){
     const article=node("article");article.dataset.floodKey=e.product+":"+e.aac;
     article.append(node("strong",e.severity+" · "+e.description),node("p",e.product+" · "+(e.scope==="forecast-site"?"Forecast site":"Issued catchment")+" · "+e.lgas.join(", ")),node("p","Issued "+fmt(e.issued)+" · Expires "+fmt(e.expiry)+(e.retained?" · Retained, refresh unverified":"")));
     const a=node("a","Official BoM warnings ↗");a.href="https://www.bom.gov.au/qld/warnings.shtml";a.target="_blank";a.rel="noopener noreferrer";article.append(a);rows.append(article);
   }
   if(selected){const a=[...rows.children].find(x=>x.dataset?.floodKey===selected);a?.scrollIntoView({block:"nearest"});}
 }
 function coords(ring){
   if(!Array.isArray(ring)||ring.length<4||ring.some(p=>!Array.isArray(p)||!Number.isFinite(p[0])||!Number.isFinite(p[1])||Math.abs(p[0])>180||Math.abs(p[1])>90))throw Error("Invalid ring");
   return CesiumRef.Cartesian3.fromDegreesArray(ring.flatMap(p=>[p[0],p[1]]));
 }
 function draw(matches){
   for(const s of Object.values(sources))s.entities.removeAll();rendered.clear();
   for(const {event:e,feature:f} of [...matches].reverse()){
     const src=sources[e.kind],color=CesiumRef.Color.fromCssColorString(colours[e.severity]);
     const polys=f.geometry.type==="Polygon"?[f.geometry.coordinates]:f.geometry.coordinates;
     for(const [i,poly] of polys.entries()){
       const id="qscope-issued-flood:"+e.product+":"+e.aac+":"+i;
       const hierarchy=new CesiumRef.PolygonHierarchy(coords(poly[0]),poly.slice(1).map(r=>new CesiumRef.PolygonHierarchy(coords(r))));
       const ent=src.entities.add({id,name:e.severity+" · "+e.description,polygon:{hierarchy,material:color.withAlpha(e.kind==="watch"?0.08:0.2),classificationType:CesiumRef.ClassificationType.TERRAIN}});
       rendered.set(ent.id,e.product+":"+e.aac);
       for(const [j,ring] of poly.entries()){
         const line=src.entities.add({id:id+":edge:"+j,polyline:{positions:coords(ring),width:2,clampToGround:true,material:e.kind==="watch"?new CesiumRef.PolylineDashMaterialProperty({color,dashLength:16}):color}});
         rendered.set(line.id,e.product+":"+e.aac);
       }
     }
   }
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
     const fresh=snap?.operational===true&&Number.isFinite(Date.parse(snap.checkedUtc))&&clock()-Date.parse(snap.checkedUtc)<=60*60000&&Date.parse(snap.checkedUtc)<=clock()+120000;
     const health=!fresh?"Data unavailable":snap.coverage==="current"?(areas.length?"Verified issued warnings and watches":"No current warnings or watches"):"Partial coverage · absence is not an all-clear";
     const msg=health+(fresh?" · Checked "+fmt(snap.checkedUtc):"")+((warning.checked||watch.checked)&&matches.missing.length?" · Some polygons unavailable":"");
     status.textContent=msg;
     const sig=JSON.stringify([areas,health,snap?.checkedUtc,!!index]);
     if(sig!==signature){
       try{draw(matches.found);signature=sig;}catch{draw([]);status.textContent=health+" · Polygon rendering unavailable";}
       if(dialog.open)report(areas,msg);
     }else if(dialog.open&&selected){report(areas,msg);}
   }finally{busy=false;selected=null;}
 }
 const changed=()=>{signature="";void tick();};
 warning.addEventListener("change",changed);watch.addEventListener("change",changed);
 open.addEventListener("click",()=>{if(!dialog.open)dialog.showModal();changed();});
 $("closeIssuedFloodReport").addEventListener("click",()=>dialog.close());
 const picker=new CesiumRef.ScreenSpaceEventHandler(viewer.scene.canvas);
 picker.setInputAction(({position})=>{
   const picked=viewer.scene.pick(position),id=picked?.id?.id;
   if(!rendered.has(id))return;
   selected=rendered.get(id);if(!dialog.open)dialog.showModal();changed();
 },CesiumRef.ScreenSpaceEventType.LEFT_CLICK);
 const timer=setInterval(()=>{void tick();},1000);
 window.addEventListener("pagehide",()=>{clearInterval(timer);picker.destroy();},{once:true});
 document.addEventListener("visibilitychange",changed);return true;
}
