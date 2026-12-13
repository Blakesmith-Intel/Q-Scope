import {paletteFor,windowPlan,mergeStrikes,fetchLightningPart,selectStrikes,MAX_EVENTS} from "./observed-lightning-temporal-v1.js?v=20261213-temporal-v4";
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
  let symbols=null,frame=null,basemapId="street",timer=null,disposed=false;
  let epoch=0,job=null,abort=null,snapshot=null,catalogue=null,catalogueAt=0,lastAttempt=0,requestedEnd=-Infinity;
  let visible=new Map(),pool=new Map(),colors=[],sourceError=false;
  const groups=new Set();let renderToken=0,renderTimer=null,viewRevision=0,styleRevision=0,lastRender=null;
  const GROUP_SIZE=512,BATCH_SIZE=256,SLICE_MS=6;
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
  // Geographic viewport culling is presentation-only: retain the complete time
  // snapshot for panning, zooming and playback without additional source requests.
  function viewport(){
    const r=viewer.camera.computeViewRectangle(scene.globe?.ellipsoid);
    if(!r)return ()=>true;
    const d=180/Math.PI,span=((r.east-r.west+2*Math.PI)%(2*Math.PI)||2*Math.PI)*d;
    const west=r.west*d,latPad=Math.max(.04,(r.north-r.south)*d*.1),lonPad=Math.max(.04,span*.1);
    const south=r.south*d-latPad,north=r.north*d+latPad;
    return s=>s.lat>=south&&s.lat<=north&&(span+2*lonPad>=360||((s.lon-west+lonPad+360)%360)<=span+2*lonPad);
  }
  function cancelRender(){
    ++renderToken;clearTimeout(renderTimer);renderTimer=null;lastRender=null;
  }
  function hideGroups(){
    for(const group of groups)group.collection.show=false;
    scene.requestRender();
  }
  function hide(){cancelRender();hideGroups();}
  function destroyCollection(){
    cancelRender();visible.clear();pool.clear();
    for(const group of groups)scene.primitives.remove(group.collection);
    groups.clear();scene.requestRender();
  }
  function addMarker(strike){
    let group;
    for(const g of groups)if(g.collection.length<GROUP_SIZE){group=g;break;}
    if(!group){
      const collection=scene.primitives.add(new Cesium.BillboardCollection({scene,blendOption:Cesium.BlendOption.TRANSLUCENT}));
      collection.show=false;group={collection};groups.add(group);
      symbols??=Object.fromEntries(["square","plus","cross"].map(s=>[s,makeSymbol(s)]));
    }
    const billboard=group.collection.add({
      position:Cesium.Cartesian3.fromDegrees(strike.lon,strike.lat),
      width:MARKER_SIZE,height:MARKER_SIZE,
      heightReference:Cesium.HeightReference.CLAMP_TO_GROUND,
      horizontalOrigin:Cesium.HorizontalOrigin.CENTER,verticalOrigin:Cesium.VerticalOrigin.CENTER,
      color:colors[strike.band],show:true
    });
    billboard.setImage('lightning-'+strike.shape,symbols[strike.shape]);
    const entry={billboard,group,strike,band:strike.band,style:styleRevision};
    pool.set(strike.key,entry);return entry;
  }
  function render(){
    const t=genuineTime(frame);
    if(!enabled()||!Number.isFinite(t)){hide();if(enabled())text("Lightning waiting for measured radar · Weatherzone");return;}
    if(!snapshot||snapshot.start>t-30*60000||snapshot.end<=t){hide();text(sourceError?"Lightning source unavailable · Weatherzone":"Lightning loading · Weatherzone");return;}
    if(lastRender&&lastRender.snapshot===snapshot&&lastRender.t===t&&lastRender.view===viewRevision&&lastRender.style===styleRevision&&lastRender.error===sourceError)return;
    cancelRender();
    lastRender={snapshot,t,view:viewRevision,style:styleRevision,error:sourceError};
    const token=renderToken,inView=viewport(),selected=selectStrikes(snapshot.rows,t),wanted=selected.filter(inView);
    const nextKeys=new Set(wanted.map(s=>s.key)),keepKeys=snapshot.keys;
    // Keep reusable in-view observations for adjacent radar frames; retire offscreen
    // and expired markers in small slices instead of one synchronous removal loop.
    const previous=[...pool.entries()],next=new Map();
    let pi=0,wi=0;
    hideGroups();
    function step(){
      if(token!==renderToken||!enabled())return;
      renderTimer=null;
      const deadline=performance.now()+SLICE_MS;let n=0;
      while(pi<previous.length&&n<BATCH_SIZE&&(n===0||performance.now()<deadline)){
        const [key,entry]=previous[pi++];n++;
        if(!keepKeys.has(key)||!inView(entry.strike)){
          entry.group.collection.remove(entry.billboard);pool.delete(key);visible.delete(key);
        }else if(!nextKeys.has(key))entry.billboard.show=false;
      }
      while(pi===previous.length&&wi<wanted.length&&n<BATCH_SIZE&&(n===0||performance.now()<deadline)){
        const strike=wanted[wi++];n++;
        let entry=pool.get(strike.key);
        if(!entry)entry=addMarker(strike);
        if(entry.band!==strike.band||entry.style!==styleRevision){
          entry.billboard.color=colors[strike.band];entry.band=strike.band;entry.style=styleRevision;
        }
        entry.billboard.show=true;next.set(strike.key,entry);
      }
      if(pi<previous.length||wi<wanted.length){
        text("Lightning rendering · "+wi+" / "+wanted.length+" in view · Weatherzone");
        renderTimer=setTimeout(step,0);return;
      }
      visible=next;
      // Reveal completed chunks across browser turns rather than uploading every
      // newly constructed collection in one Cesium render.
      const ready=[...groups];let gi=0;
      function reveal(){
        if(token!==renderToken||!enabled())return;
        renderTimer=null;
        const deadline=performance.now()+SLICE_MS;let n=0;
        while(gi<ready.length&&n<4&&(n===0||performance.now()<deadline)){
          const group=ready[gi++];n++;
          if(!group.collection.length){scene.primitives.remove(group.collection);groups.delete(group);}
          else group.collection.show=true;
        }
        scene.requestRender();
        if(gi<ready.length){renderTimer=setTimeout(reveal,16);return;}
        text("Weatherzone · "+selected.length+" observations · preceding 30 min"+(wanted.length!==selected.length?" · "+wanted.length+" in view":"")+(sourceError?" · refresh unavailable":""));
      }
      reveal();
    }
    step();
  }
  function recolor(){
    setColors();styleRevision++;render();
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
        snapshot={start:plan.start,end:plan.end,rows,keys:new Set(rows.map(s=>s.key))};sourceError=false;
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
    if(genuineTime(f)!==genuineTime(frame)){hide();}
  }
  function change(){
    ++epoch;clearInterval(timer);timer=null;abort?.abort();abort=null;job=null;
    opacityInput.disabled=!enabled();if(legend)legend.hidden=!enabled();
    if(!enabled()){destroyCollection();snapshot=null;archive.clear();catalogue=null;requestedEnd=-Infinity;sourceError=false;text("Lightning off · Weatherzone");return;}
    frame=getFrame();recolor();void refresh();timer=setInterval(()=>void refresh(),REFRESH);
  }
  enabledInput.checked=false;enabledInput.disabled=false;
  enabledInput.addEventListener("change",change);
  opacityInput.addEventListener("input",()=>{if(opacityOutput)opacityOutput.textContent=opacityInput.value+"%";if(enabled())recolor();});
  const onVisibility=()=>{if(!document.hidden&&enabled())void refresh();};
  document.addEventListener("visibilitychange",onVisibility);
  const onMoveEnd=()=>{if(enabled()){viewRevision++;render();}};
  const removeMoveEnd=viewer.camera.moveEnd.addEventListener(onMoveEnd);
  setColors();change();
  return {setBasemap,beforeRadarReveal,onRadarFrame,clear:()=>{frame=null;hide();},raise:()=>{},
    dispose:()=>{disposed=true;change();removeMoveEnd();document.removeEventListener("visibilitychange",onVisibility);}};
}
