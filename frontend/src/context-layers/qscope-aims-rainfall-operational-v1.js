// Separate AIMS marine rainfall alongside the existing BoM rainfall layer.
import {AIMS_RAIN_REFRESH_MS,fetchAimsRainfall,currentAimsRain,summariseAimsRain} from "./qscope-aims-rainfall-v1.js";
const $=id=>document.getElementById(id);
const time=t=>new Date(t).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false})+" AEST";
const readingText=r=>r?r.mm.toFixed(1)+" mm · "+time(r.observedUtc)+(r.quality==="Probably Good"?" · Probably good":""):"Unavailable";
function image(r){
 const fill=r.mm>=100?"#d92d35":r.mm>=50?"#ed871b":"#35dfd0";
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="98" height="40"><rect x="1" y="2" width="96" height="36" rx="8" fill="#102430" stroke="'+fill+'" stroke-width="2"/><path d="M17 8 Q7 20 10 24 Q17 32 24 24 Q27 20 17 8" fill="'+fill+'"/><text x="61" y="18" text-anchor="middle" fill="white" font-size="13" font-weight="bold" font-family="Arial">'+r.mm.toFixed(1)+' mm</text><text x="61" y="31" text-anchor="middle" fill="#cbefff" font-size="10" font-family="Arial">AIMS rain</text></svg>';
 return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
}
export function initialiseAimsRainfall({viewer,CesiumRef=globalThis.Cesium,fetchImpl=globalThis.fetch,now=()=>Date.now()}={}){
 const input=$("showAimsRainfall"),period=$("aimsRainPeriod"),status=$("aimsRainStatusMap"),
  info=$("aimsRainInfo"),dialog=$("aimsRainReport"),report=$("aimsRainReportRows");
 const source=new CesiumRef.CustomDataSource("qscope-aims-rainfall-v1");
 source.show=false;viewer.dataSources.add(source);
 let rows=[],loaded=0,loading=null,selected=null,touch=null,next=0;
 function show(row){
  if(!row){selected=null;info.hidden=true;return;}
  const windInfo=$("aimsMarineInfo");if(windInfo)windInfo.hidden=true;
  selected=row.id;$("aimsRainInfoTitle").textContent=row.name;
  const holder=$("aimsRainInfoRows");holder.replaceChildren();
  const add=(k,v)=>{const a=document.createElement("span"),b=document.createElement("strong");a.textContent=k;b.textContent=v;holder.append(a,b);};
  add("Since 9 am AEST",readingText(currentAimsRain(row,"since9am",now())));
  add("Last 60 minutes",readingText(currentAimsRain(row,"lastHour",now())));
  add("Source","Australian Institute of Marine Science (AIMS)");
  add("Method","Station cumulative rain; hourly total from quality-controlled 10-minute samples");
  if(!row.reset9)add("9 am period","Alternate station reset; only complete verified sequence");
  const a=document.createElement("a");a.href=row.sourceUrl;a.target="_blank";a.rel="noopener noreferrer";a.textContent="AIMS source table";holder.append(a);
  info.hidden=false;
 }
 function render(){
  source.entities.removeAll();
  for(const row of rows){
   const r=currentAimsRain(row,period.value,now());
   if(!r||!Number.isFinite(row.latitude)||!Number.isFinite(row.longitude))continue;
   const e=source.entities.add({id:"rain:"+row.id,name:row.name,
    position:CesiumRef.Cartesian3.fromDegrees(row.longitude,row.latitude),billboard:{image:image(r),width:98,height:40,
     verticalOrigin:CesiumRef.VerticalOrigin.BOTTOM,heightReference:CesiumRef.HeightReference.CLAMP_TO_GROUND,
     disableDepthTestDistance:Number.POSITIVE_INFINITY}});
   e.qscopeAimsRainId=row.id;
  }
  viewer.scene.requestRender?.();
  const s=summariseAimsRain(rows,now());
  status.textContent="Marine rainfall (AIMS) · "+s.dayCount+"/"+s.total+" since 9 am · "+s.hourCount+"/"+s.total+" hourly"+
   (s.failed?" · "+s.failed+" station requests unavailable":"")+(loaded?" · checked "+time(loaded):"");
  $("aimsRainReportStatus").textContent=status.textContent;
  if(dialog.open){
   report.replaceChildren();
   for(const row of rows.slice().sort((a,b)=>(currentAimsRain(b,"since9am",now())?.mm??-1)-(currentAimsRain(a,"since9am",now())?.mm??-1)||a.name.localeCompare(b.name))){
    const tr=document.createElement("tr"),td=document.createElement("td"),a=document.createElement("a");
    a.href=row.sourceUrl;a.target="_blank";a.rel="noopener noreferrer";a.textContent=row.name+" (AIMS)";td.append(a);tr.append(td);
    for(const p of ["since9am","lastHour"]){const td=document.createElement("td");td.textContent=readingText(currentAimsRain(row,p,now()));tr.append(td);}
    report.append(tr);
   }
  }
  if(selected&&!info.hidden)show(rows.find(r=>r.id===selected));
 }
 async function refresh(){
  if(loading)return loading;
  next=now()+AIMS_RAIN_REFRESH_MS;
  status.textContent="Checking marine rainfall (AIMS)…";
  loading=(async()=>{rows=await fetchAimsRainfall(fetchImpl,{now});loaded=now();render();return rows;})();
  try{return await loading;}finally{loading=null;}
 }
 function activate(){
  if(!loaded||now()>=next)void refresh();
  else render();
 }
 input.addEventListener("change",()=>{source.show=input.checked;if(source.show)activate();else{show(null);status.textContent="Marine rainfall off · AIMS";}viewer.scene.requestRender?.();});
 period.addEventListener("change",render);
 $("openAimsRainReport").addEventListener("click",()=>{dialog.showModal();activate();});
 $("closeAimsRainReport").addEventListener("click",()=>dialog.close());
 $("closeAimsRainInfo").addEventListener("click",()=>show(null));
 const canvas=viewer.scene.canvas;
 function down(e){if(source.show&&e.target===canvas)touch={id:e.pointerId,x:e.clientX,y:e.clientY};}
 function up(e){
  if(!touch||touch.id!==e.pointerId)return;
  const t=touch;touch=null;if(!source.show||Math.hypot(e.clientX-t.x,e.clientY-t.y)>12)return;
  const b=canvas.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)return;
  const p=new CesiumRef.Cartesian2(e.clientX-b.left,e.clientY-b.top);
  for(const h of viewer.scene.drillPick?.(p,20,30,30)??[]){
   const picked=h?.id??h?.primitive?.id;if(picked?.qscopeAimsStationId)return;
   const id=picked?.qscopeAimsRainId,row=rows.find(r=>r.id===id);
   if(row){show(row);return;}
  }
 }
 const cancel=()=>{touch=null;};
 window.addEventListener("pointerdown",down,{capture:true,passive:true});
 window.addEventListener("pointerup",up,{capture:true,passive:true});
 window.addEventListener("pointercancel",cancel,{capture:true,passive:true});
 globalThis.__qscopePollClock?.observe("aims-rain",()=>next);
 const tick=()=>{if(!document.hidden&&(source.show||dialog.open))activate();};
 const timer=setInterval(tick,60000);
 document.addEventListener("visibilitychange",tick);
 window.addEventListener("pagehide",()=>{clearInterval(timer);globalThis.__qscopePollClock?.stop("aims-rain");document.removeEventListener("visibilitychange",tick);window.removeEventListener("pointerdown",down,true);window.removeEventListener("pointerup",up,true);window.removeEventListener("pointercancel",cancel,true);},{once:true});
 return {dataSource:source,refresh};
}
