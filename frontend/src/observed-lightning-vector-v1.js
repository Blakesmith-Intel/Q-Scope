import {paletteFor,windowPlan,mergeStrikes,fetchLightningPart,selectStrikes,MAX_EVENTS} from "./observed-lightning-temporal-v1.js?v=20261213-temporal-v2";
const ENDPOINT="https://geo.weatherzone.com.au/external-essential/wms";
const REFRESH=60000,CATALOGUE_TTL=60000,ARCHIVE_SETTLE=20*60000,MARKER_SIZE=7;
export const LIGHTNING_MARKER_SIZE=MARKER_SIZE;
const genuineTime=f=>f?.observedUtc&&!f.sourceMetadata?.temporalInference?Date.parse(f.observedUtc):NaN;
function makeSymbol(shape){
  const c=document.createElement("canvas");c.width=c.height=14;
  const g=c.getContext("2d");g.strokeStyle="#fff";g.lineWidth=2.5;g.lineCap="round";g.lineJoin="round";
  g.beginPath();
  if(shape==="square")g.rect(3,3,8,8);
  else if(shape==="plus"){g.moveTo(7,2);g.lineTo(7,12);g.moveTo(2,7);g.lineTo(12,7);}
  else{g.moveTo(3,3);g.lineTo(11,11);g.moveTo(11,3);g.lineTo(3,11);}
  g.stroke();return c;
}
async function loadCatalogue(signal){
  const q=new URLSearchParams({service:"WMS",request:"GetCapabilities"});
  const r=await fetch(ENDPOINT+"?"+q,{mode:"cors",credentials:"omit",cache:"no-store",signal});
  if(!r.ok)throw Error("Lightning catalogue HTTP "+r.status);
  const xml=new DOMParser().parseFromString(await r.text(),"application/xml");
  if(xml.documentElement.localName!=="WMS_Capabilities")throw Error("Invalid lightning catalogue");
  return [...xml.getElementsByTagNameNS("*","Layer")].map(n=>[...n.children].find(c=>c.localName==="Name")?.textContent?.trim()).filter(Boolean);
}
export function mountObservedLightning({viewer,scene,Cesium,getFrame,getFrames,enabledInput,opacityInput,opacityOutput,statusElement}){
  if(!enabledInput||!opacityInput||!statusElement)return null;
  let collection=null,symbols=null,frame=null,basemapId="street",timer=null,disposed=false;
  let epoch=0,job=null,abort=null,snapshot=null,catalogue=null,catalogueAt=0,lastAttempt=0,requestedEnd=-Infinity;
  let visible=new Map(),pool=new Map(),colors=[],sourceError=false;
  const archive=new Map();
  const legend=document.getElementById?.("observedLightningLegend");
  const enabled=()=>enabledInput.checked&&!disposed;
  const text=s=>{statusElement.textContent=s;};
  const opacity=()=>Math.max(0,Math.min(1,Number(opacityInput.value)/100));
  function setColors(){
    const p=paletteFor(basemapId);
    colors=p.map(c=>Cesium.Color.fromCssColorString(c).withAlpha(opacity()));
    for(const node of legend?.querySelectorAll?.("[data-lightning-age]")||[]){
      const band=Number(node.dataset.lightningAge);node.style.color=p[band];node.style.backgroundColor=basemapId==="street"?"#e9e8e1":"#26382c";
    }
  }
  function hide(){
    for(const {billboard} of visible.values())billboard.show=false;
    if(visible.size){visible.clear();scene.requestRender();}
  }
  function destroyCollection(){
    visible.clear();pool.clear();
    if(collection){scene.primitives.remove(collection);collection=null;}
    scene.requestRender();
  }
  function render(){
    const t=genuineTime(frame);
    if(!enabled()||!Number.isFinite(t)){hide();if(enabled())text("Lightning waiting for measured radar · Weatherzone");return;}
    if(!snapshot||snapshot.start>t-30*60000||snapshot.end<=t){hide();text(sourceError?"Lightning source unavailable · Weatherzone":"Lightning loading · Weatherzone");return;}
    const selected=selectStrikes(snapshot.rows,t);
    if(selected.length&&!collection){
      collection=scene.primitives.add(new Cesium.BillboardCollection({scene,blendOption:Cesium.BlendOption.TRANSLUCENT}));
      symbols=Object.fromEntries(["square","plus","cross"].map(s=>[s,makeSymbol(s)]));
    }
    const next=new Map();
    for(const strike of selected){
      let billboard=pool.get(strike.key);
      if(!billboard){
        billboard=collection.add({
          position:Cesium.Cartesian3.fromDegrees(strike.lon,strike.lat),
          width:MARKER_SIZE,height:MARKER_SIZE,
          heightReference:Cesium.HeightReference.CLAMP_TO_GROUND,
          horizontalOrigin:Cesium.HorizontalOrigin.CENTER,verticalOrigin:Cesium.VerticalOrigin.CENTER,
          color:colors[strike.band],show:true
        });
        // Explicit stable image ID: only three atlas entries, not one canvas upload per stroke.
        billboard.setImage('lightning-'+strike.shape,symbols[strike.shape]);
        pool.set(strike.key,billboard);
      }
      const previous=visible.get(strike.key);
      if(!previous||previous.band!==strike.band)billboard.color=colors[strike.band];
      if(!previous)billboard.show=true;
      next.set(strike.key,{billboard,band:strike.band});
    }
    for(const [key,{billboard}] of visible)if(!next.has(key))billboard.show=false;
    visible=next;if(collection)collection.show=true;
    text("Weatherzone · "+selected.length+" observations · preceding 30 min"+(sourceError?" · refresh unavailable":""));
    scene.requestRender();
  }
  function recolor(){
    setColors();
    for(const {billboard,band} of visible.values())billboard.color=colors[band];
    scene.requestRender();
  }
  function setBasemap(id){if(id===basemapId)return;basemapId=id;recolor();}
  function times(){return [...(getFrames()||[]).map(genuineTime),genuineTime(frame)].filter(Number.isFinite);}
  async function refresh(){
    if(!enabled()||document.hidden||job)return job;
    const wanted=times();if(!wanted.length)return;
    const token=epoch,controller=new AbortController();abort=controller;lastAttempt=Date.now();requestedEnd=Math.max(...wanted);
    const timeout=setTimeout(()=>controller.abort(),45000);
    job=(async()=>{
      try{
        const now=Date.now();
        if(!catalogue||now-catalogueAt>=CATALOGUE_TTL){const loaded=await loadCatalogue(controller.signal);if(token!==epoch||!enabled())return;catalogue=loaded;catalogueAt=now;}
        const plan=windowPlan(catalogue,wanted,now);
        if(!plan)return;
        const batches=[];
        for(const part of plan.parts){
          // A recently published edition may still receive delayed observations.
          // Revalidate it until settled; only older complete bins enter the bounded archive.
          const settled=part.immutable&&part.end<=now-ARCHIVE_SETTLE;
          let rows=settled?archive.get(part.name):null;
          if(!rows){
            rows=await fetchLightningPart(part,{signal:controller.signal});
            if(token!==epoch||!enabled())return;
            if(settled){archive.set(part.name,rows);while(archive.size>9)archive.delete(archive.keys().next().value);}
          }
          batches.push(rows);
        }
        const rows=mergeStrikes(batches);
        if(rows.length>MAX_EVENTS)throw Error("Lightning window exceeds rendering budget");
        if(token!==epoch||!enabled())return;
        const keys=new Set(rows.map(s=>s.key));
        // Discard observations outside the new cached playback window only
        // after a complete replacement snapshot has been assembled.
        for(const [key,b] of pool)if(!keys.has(key)){collection?.remove(b);pool.delete(key);visible.delete(key);}
        snapshot={start:plan.start,end:plan.end,rows};sourceError=false;
        statusElement.title="Last successful lightning retrieval: "+new Date().toISOString();
        render();
      }catch(e){
        if(token===epoch&&enabled()){sourceError=true;catalogueAt=0;render();}
      }finally{
        clearTimeout(timeout);
        if(abort===controller){abort=null;job=null;}
      }
    })();
    return job;
  }
  function onRadarFrame(f){
    frame=f;if(!enabled())return;render();
    const t=genuineTime(f);
    // A genuinely new scan may trigger one refresh; replaying existing frames
    // never sends one request per tick.
    if(Number.isFinite(t)&&t>requestedEnd&&Date.now()-lastAttempt>=15000)void refresh();
  }
  function beforeRadarReveal(f){
    if(!enabled())return;
    if(genuineTime(f)!==genuineTime(frame)&&collection){collection.show=false;scene.requestRender();}
  }
  function change(){
    ++epoch;clearInterval(timer);timer=null;abort?.abort();abort=null;job=null;
    opacityInput.disabled=!enabled();if(legend)legend.hidden=!enabled();
    if(!enabled()){destroyCollection();snapshot=null;archive.clear();catalogue=null;requestedEnd=-Infinity;sourceError=false;text("Lightning off · Weatherzone");return;}
    frame=getFrame();recolor();render();void refresh();timer=setInterval(()=>void refresh(),REFRESH);
  }
  enabledInput.checked=false;enabledInput.disabled=false;
  enabledInput.addEventListener("change",change);
  opacityInput.addEventListener("input",()=>{if(opacityOutput)opacityOutput.textContent=opacityInput.value+"%";if(enabled())recolor();});
  const onVisibility=()=>{if(!document.hidden&&enabled())void refresh();};
  document.addEventListener("visibilitychange",onVisibility);
  setColors();change();
  return {setBasemap,beforeRadarReveal,onRadarFrame,clear:()=>{frame=null;hide();},raise:()=>{},
    dispose:()=>{disposed=true;change();document.removeEventListener("visibilitychange",onVisibility);}};
}
