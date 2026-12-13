import {paletteFor,windowPlan,mergeStrikes,fetchLightningPart,ageBand,WINDOW,MAX_EVENTS} from "./observed-lightning-temporal-v1.js?v=20261213-temporal-v5";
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
  let pool=new Map(),colors=[],sourceError=false;
  const groups=new Set(),minuteGroups=new Map();let renderToken=0,renderTimer=null,viewRevision=0,styleRevision=0,prepared=null,viewRows=[],building=false,presentationBlocked=false;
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
  // Preparation belongs to the cached source snapshot and camera viewport,
  // never to an individual radar frame. Minute cohorts keep ordinary playback
  // to group visibility switches and changes at exact age boundaries.
  function cancelBuild(){
    ++renderToken;clearTimeout(renderTimer);renderTimer=null;prepared=null;building=false;
  }
  function hideGroups(){
    for(const group of groups){group.collection.show=false;group.count=0;}
    scene.requestRender();
  }
  function validTime(){
    const t=genuineTime(frame);
    return !presentationBlocked&&Number.isFinite(t)&&snapshot&&snapshot.start<=t-WINDOW&&snapshot.end>t?t:NaN;
  }
  function destroyCollection(){
    cancelBuild();pool.clear();viewRows=[];
    for(const group of groups)scene.primitives.remove(group.collection);
    groups.clear();minuteGroups.clear();scene.requestRender();
  }
  function removeGroup(group){
    for(const key of group.entries.keys())pool.delete(key);
    scene.primitives.remove(group.collection);groups.delete(group);
    const siblings=minuteGroups.get(group.minute);siblings?.delete(group);
    if(!siblings?.size)minuteGroups.delete(group.minute);
  }
  function applyGroup(group,t){
    if(!group.ready||!Number.isFinite(t)||!group.entries.size){
      group.collection.show=false;group.count=0;return;
    }
    const first=ageBand(group.min,t),last=ageBand(group.max,t);
    // A cohort covers less than one minute, so equal endpoint bands imply
    // every timestamp has the same exact visibility and age classification.
    if(first===last){
      if(first<0){group.collection.show=false;group.count=0;return;}
      if(group.mode!==first||group.style!==styleRevision||group.dirty){
        for(const entry of group.entries.values()){
          if(entry.band!==first||entry.style!==styleRevision){entry.billboard.color=colors[first];entry.band=first;entry.style=styleRevision;}
          if(!entry.billboard.show)entry.billboard.show=true;
        }
      }
      group.mode=first;group.style=styleRevision;group.dirty=false;
      group.count=group.entries.size;group.collection.show=true;return;
    }
    // Non-minute radar timestamps may bisect a cohort. Retain exact event
    // times and classify only this boundary cohort individually.
    let count=0;
    for(const entry of group.entries.values()){
      const band=ageBand(entry.strike.t,t),show=band>=0;
      if(show&&(entry.band!==band||entry.style!==styleRevision)){entry.billboard.color=colors[band];entry.band=band;entry.style=styleRevision;}
      if(entry.billboard.show!==show)entry.billboard.show=show;
      if(show)count++;
    }
    group.mode="mixed";group.style=styleRevision;group.dirty=false;
    group.count=count;group.collection.show=count>0;
  }
  function countAt(rows,t){
    const after=time=>{let lo=0,hi=rows.length;while(lo<hi){const mid=(lo+hi)>>>1;if(rows[mid].t<=time)lo=mid+1;else hi=mid;}return lo;};
    return after(t)-after(t-WINDOW);
  }
  function present(){
    const t=validTime();
    if(!Number.isFinite(t)){
      hideGroups();
      if(!enabled())return;
      if(!Number.isFinite(genuineTime(frame)))text("Lightning waiting for measured radar · Weatherzone");
      else if(!presentationBlocked)text(sourceError?"Lightning source unavailable · Weatherzone":"Lightning loading · Weatherzone");
      return;
    }
    let shown=0;
    for(const group of groups){applyGroup(group,t);shown+=group.count;}
    const total=countAt(snapshot.rows,t),wanted=countAt(viewRows,t);
    if(building)text("Lightning rendering · "+shown+" / "+wanted+" in view · Weatherzone");
    else text("Weatherzone · "+total+" observations · preceding 30 min"+(wanted!==total?" · "+wanted+" in view":"")+(sourceError?" · refresh unavailable":""));
    scene.requestRender();
  }
  function addMarker(strike){
    const minute=Math.floor(strike.t/60000);
    let siblings=minuteGroups.get(minute);if(!siblings){siblings=new Set();minuteGroups.set(minute,siblings);}
    let group;
    for(const g of siblings)if(g.entries.size<GROUP_SIZE){group=g;break;}
    if(!group){
      const collection=scene.primitives.add(new Cesium.BillboardCollection({scene,blendOption:Cesium.BlendOption.TRANSLUCENT}));
      collection.show=false;group={collection,minute,entries:new Map(),min:Infinity,max:-Infinity,ready:true,count:0,dirty:true,mode:null,style:-1};
      groups.add(group);siblings.add(group);
      symbols??=Object.fromEntries(["square","plus","cross"].map(s=>[s,makeSymbol(s)]));
    }
    const t=validTime(),band=Number.isFinite(t)?ageBand(strike.t,t):-1;
    const billboard=group.collection.add({
      position:Cesium.Cartesian3.fromDegrees(strike.lon,strike.lat),
      width:MARKER_SIZE,height:MARKER_SIZE,
      heightReference:Cesium.HeightReference.CLAMP_TO_GROUND,
      horizontalOrigin:Cesium.HorizontalOrigin.CENTER,verticalOrigin:Cesium.VerticalOrigin.CENTER,
      color:colors[Math.max(0,band)],show:band>=0
    });
    billboard.setImage('lightning-'+strike.shape,symbols[strike.shape]);
    const entry={billboard,group,strike,band:Math.max(0,band),style:styleRevision};
    group.entries.set(strike.key,entry);pool.set(strike.key,entry);
    group.min=Math.min(group.min,strike.t);group.max=Math.max(group.max,strike.t);group.dirty=true;
    return group;
  }
  function prepare(){
    if(!snapshot||!enabled())return;
    if(prepared?.snapshot===snapshot&&prepared.view===viewRevision)return;
    cancelBuild();
    prepared={snapshot,view:viewRevision};
    const token=renderToken,inView=viewport(),keepKeys=snapshot.keys;
    // Cache all observations in the current viewport for the ENTIRE playback
    // window. Prioritise the currently active time interval but do not restart
    // when the frame changes; later frames will reuse the same GPU objects.
    viewRows=snapshot.rows.filter(inView);
    const t=genuineTime(frame),active=[],rest=[];
    for(const strike of viewRows)if(!pool.has(strike.key))(ageBand(strike.t,t)>=0?active:rest).push(strike);
    const wanted=active.concat(rest),previous=[];
    // Keep complete, still-valid cohorts visible across refreshes and camera
    // changes. Only cohorts containing retired observations need pruning.
    for(const group of groups){
      let valid=true;
      for(const entry of group.entries.values())if(!keepKeys.has(entry.strike.key)||!inView(entry.strike)){valid=false;break;}
      if(valid)group.ready=true;
      else{group.ready=false;group.collection.show=false;group.count=0;previous.push(group);}
    }
    let gi=0,wi=0,entries=null,ei=0;
    building=true;
    function step(){
      if(token!==renderToken||!enabled())return;
      renderTimer=null;
      const deadline=performance.now()+SLICE_MS;let n=0;
      while(gi<previous.length&&n<BATCH_SIZE&&(n===0||performance.now()<deadline)){
        const group=previous[gi];
        if(!entries){entries=[...group.entries.entries()];ei=0;}
        if(ei<entries.length){
          const [key,entry]=entries[ei++];n++;
          if(!keepKeys.has(key)||!inView(entry.strike)){
            group.collection.remove(entry.billboard);group.entries.delete(key);pool.delete(key);group.dirty=true;
          }
        }
        if(ei===entries.length){
          if(!group.entries.size)removeGroup(group);
          else{
            group.min=Infinity;group.max=-Infinity;
            for(const entry of group.entries.values()){group.min=Math.min(group.min,entry.strike.t);group.max=Math.max(group.max,entry.strike.t);}
            group.ready=true;applyGroup(group,validTime());
          }
          gi++;entries=null;
        }
      }
      const touched=new Set();
      while(gi===previous.length&&wi<wanted.length&&n<BATCH_SIZE&&(n===0||performance.now()<deadline)){
        const strike=wanted[wi++];n++;
        if(!pool.has(strike.key))touched.add(addMarker(strike));
      }
      for(const group of touched)applyGroup(group,validTime());
      building=gi<previous.length||wi<wanted.length;
      present();
      if(building)renderTimer=setTimeout(step,16);
    }
    step();
  }
  function render(){
    if(!enabled())return;
    prepare();present();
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
    frame=f;presentationBlocked=false;if(!enabled())return;render();
    const t=genuineTime(f);
    // A genuinely new scan may trigger one refresh; replaying existing frames
    // never sends one request per tick.
    if(Number.isFinite(t)&&t>requestedEnd&&Date.now()-lastAttempt>=15000)void refresh();
  }
  function beforeRadarReveal(f){
    if(!enabled())return;
    if(genuineTime(f)!==genuineTime(frame)){presentationBlocked=true;hideGroups();}
  }
  function change(){
    ++epoch;clearInterval(timer);timer=null;abort?.abort();abort=null;job=null;
    opacityInput.disabled=!enabled();if(legend)legend.hidden=!enabled();
    if(!enabled()){destroyCollection();snapshot=null;archive.clear();catalogue=null;requestedEnd=-Infinity;sourceError=false;text("Lightning off · Weatherzone");return;}
    frame=getFrame();presentationBlocked=false;recolor();void refresh();timer=setInterval(()=>void refresh(),REFRESH);
  }
  enabledInput.checked=false;enabledInput.disabled=false;
  enabledInput.addEventListener("change",change);
  opacityInput.addEventListener("input",()=>{if(opacityOutput)opacityOutput.textContent=opacityInput.value+"%";if(enabled())recolor();});
  const onVisibility=()=>{if(!document.hidden&&enabled())void refresh();};
  document.addEventListener("visibilitychange",onVisibility);
  const onMoveEnd=()=>{if(enabled()){viewRevision++;render();}};
  const removeMoveEnd=viewer.camera.moveEnd.addEventListener(onMoveEnd);
  setColors();change();
  return {setBasemap,beforeRadarReveal,onRadarFrame,clear:()=>{frame=null;presentationBlocked=true;hideGroups();},raise:()=>{},
    dispose:()=>{disposed=true;change();removeMoveEnd();document.removeEventListener("visibilitychange",onVisibility);}};
}
