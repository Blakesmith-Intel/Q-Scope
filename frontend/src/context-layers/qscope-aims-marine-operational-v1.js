import {AIMS_REFRESH_MS,fetchAimsMarine,aimsReading,aimsCompass,summariseAims} from "./qscope-aims-marine-observations-v1.js";
import {windSeverity,windDisplay,windReadingColour} from "./qscope-bom-wind-observation-model-v1.js?v=20270101-wind-colours-v1";
const $=id=>document.getElementById(id);
const time=utc=>new Date(utc).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",
 day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false})+" AEST";
const readingText=(r,unit,digits=1)=>r?r.value.toFixed(digits)+" "+unit+" · "+time(r.observedUtc)+(r.flag==="Probably Good"?" · Probably good":""):"Unavailable / stale";
function marker(station,now){
 const r=aimsReading(station,"wind",now),colour=r?(windSeverity(null,r.value)==="below"?"#35dfd0":windDisplay[windSeverity(null,r.value)].colour):"#81939f";
 const value=r?Math.round(r.value):"—",valueColour=windReadingColour(r?.value,"mean")||"white";
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="100" height="42" viewBox="0 0 100 42"><rect x="2" y="2" width="96" height="38" rx="9" fill="#102430" stroke="'+colour+'" stroke-width="2"/><text x="27" y="18" text-anchor="middle" fill="'+colour+'" font-size="11" font-weight="bold" font-family="Arial">AIMS</text><text x="74" y="20" text-anchor="middle" fill="'+valueColour+'" font-size="18" font-weight="bold" font-family="Arial">'+value+'</text><text x="50" y="32" text-anchor="middle" fill="white" font-size="9" font-family="Arial">10m mean km/h</text></svg>';
 return "data:image/svg+xml;charset=utf-8,"+encodeURIComponent(svg);
}
export function initialiseAimsMarine({viewer,CesiumRef=globalThis.Cesium,fetchImpl=globalThis.fetch,now=()=>Date.now()}={}){
 const input=$("showAimsMarineObservations"),status=$("aimsMarineStatus"),info=$("aimsMarineInfo"),
   title=$("aimsMarineInfoTitle"),rows=$("aimsMarineInfoRows");
 const source=new CesiumRef.CustomDataSource("qscope-aims-marine-v1");
 source.show=false;viewer.dataSources.add(source);
 let stations=[],selected=null,loading=null,failed=false,checked=0,touch=null;
 const say=s=>{status.textContent=s;};
 function show(station){
  if(!station){info.hidden=true;selected=null;return;}
  selected=station.id;title.textContent=station.name;rows.replaceChildren();
  const rainInfo=$("aimsRainInfo");if(rainInfo)rainInfo.hidden=true;
  const add=(k,v)=>{const a=document.createElement("span"),b=document.createElement("strong");a.textContent=k;b.textContent=v;rows.append(a,b);};
  const at=now(),wind=aimsReading(station,"wind",at),direction=aimsReading(station,"direction",at);
  add("10-minute mean wind",readingText(wind,"km/h",0));
  add("Wind direction",direction?aimsCompass(direction.value)+" · "+readingText(direction,"°",0):"Unavailable / stale");
  add("Station air pressure",readingText(aimsReading(station,"pressure",at),"hPa"));
  add("Air temperature",readingText(aimsReading(station,"air",at),"°C"));
  const water=aimsReading(station,"water",at);
  add("Water temperature",readingText(water,"°C"));
  if(water?.seriesName)add("Water sensor",water.seriesName);
  add("Coverage",station.online?"Source reports station online":"Source reports station offline");
  add("Source","Australian Institute of Marine Science (AIMS) · supplementary research observations");
  add("Interpretation","Not a BoM warning, gust or forecast. Pressure is not verified as mean sea-level pressure.");
  const a=document.createElement("a");a.href=station.sourceUrl;a.target="_blank";a.rel="noopener noreferrer";a.textContent="AIMS station history and sensor data";rows.append(a);
  info.hidden=false;
 }
 function render(){
  source.entities.removeAll();
  for(const s of stations){
   const entity=source.entities.add({id:s.id,name:s.name,position:CesiumRef.Cartesian3.fromDegrees(s.longitude,s.latitude),
    billboard:{image:marker(s,now()),width:100,height:42,verticalOrigin:CesiumRef.VerticalOrigin.BOTTOM,
     heightReference:CesiumRef.HeightReference.CLAMP_TO_GROUND,disableDepthTestDistance:Number.POSITIVE_INFINITY}});
   entity.qscopeAimsStationId=s.id;
  }
  viewer.scene.requestRender?.();
  const summary=summariseAims(stations,now());
  say((failed?"Marine check failed · ":"")+"Marine observations (AIMS) · "+summary.windCount+"/"+summary.total+" current wind stations · "+
   summary.pressureCount+"/"+summary.total+" current pressure"+(checked?" · checked "+time(checked):"")+
   (failed?" · last available readings only":""));
  if(selected&&!info.hidden)show(stations.find(s=>s.id===selected));
 }
 async function refresh(){
  if(loading)return loading;
  say("Checking marine stations (AIMS)…");
  loading=(async()=>{try{stations=await fetchAimsMarine(fetchImpl);failed=false;checked=now();}
   catch{failed=true;}render();return stations;})();
  try{return await loading;}finally{loading=null;}
 }
 const canvas=viewer.scene.canvas;
 function down(e){
  if(!source.show||e.target!==canvas)return;
  touch={id:e.pointerId,x:e.clientX,y:e.clientY};
 }
 function up(e){
  if(!touch||touch.id!==e.pointerId)return;
  const t=touch;touch=null;
  if(!source.show||Math.hypot(e.clientX-t.x,e.clientY-t.y)>12)return;
  const b=canvas.getBoundingClientRect(),point=new CesiumRef.Cartesian2(e.clientX-b.left,e.clientY-b.top);
  if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)return;
  for(const hit of viewer.scene.drillPick?.(point,20,30,30)??[]){
   const picked=hit?.id??hit?.primitive?.id;
   if(picked?.qscopeAimsRainId)return;
   const id=picked?.qscopeAimsStationId;
   const s=stations.find(x=>x.id===id);if(s){show(s);return;}
  }
 }
 input.addEventListener("change",()=>{source.show=input.checked;
  if(source.show)void refresh();else{show(null);say("Marine observations off · AIMS");}
  viewer.scene.requestRender?.();
 });
 $("refreshAimsMarine").addEventListener("click",()=>{if(!input.checked){input.checked=true;source.show=true;}void refresh();});
 $("closeAimsMarineInfo").addEventListener("click",()=>show(null));
 const cancel=()=>{touch=null;};
 window.addEventListener("pointerdown",down,{capture:true,passive:true});
 window.addEventListener("pointerup",up,{capture:true,passive:true});
 window.addEventListener("pointercancel",cancel,{capture:true,passive:true});
 const timer=setInterval(()=>{globalThis.__qscopePollClock?.tick("aims-marine",AIMS_REFRESH_MS);if(source.show&&!document.hidden)void refresh();},AIMS_REFRESH_MS);
 globalThis.__qscopePollClock?.arm("aims-marine",AIMS_REFRESH_MS);
 const resume=()=>{if(source.show&&!document.hidden){render();if(now()-checked>=AIMS_REFRESH_MS)void refresh();}};
 document.addEventListener("visibilitychange",resume);
 window.addEventListener("pagehide",()=>{clearInterval(timer);globalThis.__qscopePollClock?.stop("aims-marine");document.removeEventListener("visibilitychange",resume);window.removeEventListener("pointerdown",down,true);window.removeEventListener("pointerup",up,true);window.removeEventListener("pointercancel",cancel,true);},{once:true});
 return {dataSource:source,refresh};
}
