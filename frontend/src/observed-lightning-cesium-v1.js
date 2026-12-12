import {lightningEditions,parseLightningEdition,matchLightningEdition} from "./observed-lightning-playback-v1.js?v=20261212-lightning-v1";
import {primaryRadarTextureReady} from "./radar-imagery-handover-v1.js?v=20261212-primary-texture-ready-v1";

const ENDPOINT="https://geo.weatherzone.com.au/external-essential/wms";
const BOUNDS=Object.freeze([138,-29.2,154,-9]);
const REFRESH_MS=600000,REQUEST_TIMEOUT_MS=15000;
export const LIGHTNING_TILE_SIZE=256;
export const LIGHTNING_WMS_STYLE="lightning_white,lightning_black";
export const LIGHTNING_GROUND_RGB=Object.freeze([255,66,237]);
export const LIGHTNING_FILTER="type = 'C.';type = 'GS'";
export function lightningMapParameters(edition){
  if(!parseLightningEdition(edition?.name))throw Error("Unverified lightning edition");
  return {service:"WMS",version:"1.1.1",request:"GetMap",
    layers:edition.name+","+edition.name,styles:LIGHTNING_WMS_STYLE,
    cql_filter:LIGHTNING_FILTER,srs:"EPSG:4326",format:"image/png",transparent:"true"};
}
// The source explicitly draws only cloud-cloud in white and ground in black,
// composited in that order. Grayscale overlap pixels blend these same colours.
// Preserve every alpha sample and the original native tile footprint.
export function colourClassifiedLightningPixels(rgba){
  for(let i=0;i<rgba.length;i+=4){
    if(!rgba[i+3])continue;
    if(Math.abs(rgba[i]-rgba[i+1])>2||Math.abs(rgba[i]-rgba[i+2])>2)throw Error("Unexpected lightning style colour");
    const white=rgba[i]/255;
    rgba[i]=255;
    rgba[i+1]=Math.round(66+189*white);
    rgba[i+2]=Math.round(237+18*white);
  }
  return rgba;
}
export function createLightningProvider(edition,Cesium){
  const params=lightningMapParameters(edition);
  const provider=new Cesium.WebMapServiceImageryProvider({
    url:ENDPOINT,layers:params.layers,parameters:params,
    tilingScheme:new Cesium.GeographicTilingScheme(),
    rectangle:Cesium.Rectangle.fromDegrees(...BOUNDS),
    tileWidth:LIGHTNING_TILE_SIZE,tileHeight:LIGHTNING_TILE_SIZE,
    enablePickFeatures:false,minimumLevel:0,maximumLevel:18,
    credit:"Weatherzone"
  });
  const original=provider.requestImage.bind(provider);
  provider.requestImage=(x,y,level,request)=>{
    const pending=original(x,y,level,request);
    if(!pending)return undefined; // respect Cesium's request scheduler
    return Promise.resolve(pending).then(image=>{
      const canvas=document.createElement("canvas");
      canvas.width=image.width;canvas.height=image.height;
      const ctx=canvas.getContext("2d",{willReadFrequently:true});
      if(!ctx||canvas.width!==LIGHTNING_TILE_SIZE||canvas.height!==LIGHTNING_TILE_SIZE)
        throw Error("Unexpected lightning tile");
      ctx.drawImage(image,0,0);
      const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
      colourClassifiedLightningPixels(pixels.data);ctx.putImageData(pixels,0,0);
      return canvas;
    });
  };
  return provider;
}
async function request(params){
  const response=await fetch(ENDPOINT+"?"+new URLSearchParams(params),
    {mode:"cors",credentials:"omit",signal:AbortSignal.timeout(REQUEST_TIMEOUT_MS)});
  if(!response.ok)throw Error("Lightning HTTP "+response.status);
  return response;
}
async function catalogue(){
  const response=await request({service:"WMS",request:"GetCapabilities"});
  const xml=new DOMParser().parseFromString(await response.text(),"application/xml");
  if(xml.documentElement.localName!=="WMS_Capabilities")throw Error("Invalid lightning catalogue");
  const names=[...xml.getElementsByTagNameNS("*","Layer")].map(n=>
    [...n.children].find(c=>c.localName==="Name")?.textContent?.trim());
  const editions=lightningEditions(names);
  if(!editions.length)throw Error("No dated lightning editions");
  return editions;
}
export function mountObservedLightning({viewer,scene,Cesium,getFrame,getFrames,
  enabledInput,opacityInput,opacityOutput,statusElement,retireLayer}){
  if(!enabledInput||!opacityInput||!statusElement)return null;
  let timer=null,loadingCatalogue=null,lastCatalogue=0,epoch=0,disposed=false,visibleFrame=null;
  let editions=[],desired=null,active=null,detacher=null;
  const retained=new Map(),failedUntil=new Map();
  // Four editions cover an ordinary seven-frame, 30-minute radar loop.
  // Longer loops recycle the least recently used non-displayed edition.
  const limit=4;
  const stagedAlpha=0.000001;
  const enabled=()=>enabledInput.checked&&!disposed;
  const legend=document.getElementById?.("observedLightningLegend");
  const legendTime=document.getElementById?.("observedLightningLegendTime");
  const text=value=>{
    if(statusElement.textContent!==value)statusElement.textContent=value;
    if(legendTime&&legendTime.textContent!==value)legendTime.textContent=value;
  };
  const alpha=()=>Math.max(0,Math.min(1,Number(opacityInput.value)/100));
  const genuine=frame=>Boolean(frame?.observedUtc&&!frame.sourceMetadata?.temporalInference);
  const match=frame=>genuine(frame)?matchLightningEdition(editions,frame.observedUtc):null;
  function conceal(){
    if(active){active.layer.alpha=stagedAlpha;active=null;scene.requestRender();}
  }
  function remove(entry){
    if(!entry)return;
    if(active===entry)conceal();
    retained.delete(entry.name);entry.unsubscribe?.();
    entry.layer.alpha=0;entry.layer.show=false;
    if(!retireLayer?.(entry.layer))viewer.imageryLayers.remove(entry.layer,true);
  }
  function clearLayers(){
    conceal();desired=null;
    for(const entry of [...retained.values()])remove(entry);
  }
  function touch(entry){retained.delete(entry.name);retained.set(entry.name,entry);}
  function prepare(edition){
    if(!edition||!enabled()||(failedUntil.get(edition.name)||0)>Date.now())return null;
    const found=retained.get(edition.name);
    if(found){touch(found);return found;}
    while(retained.size>=limit){
      const victim=[...retained.values()].find(e=>e!==active&&e.name!==desired?.name);
      if(!victim)return null;
      remove(victim);
    }
    const provider=createLightningProvider(edition,Cesium);
    const layer=new Cesium.ImageryLayer(provider,{alpha:stagedAlpha,show:true,
      magnificationFilter:Cesium.TextureMagnificationFilter.NEAREST,
      minificationFilter:Cesium.TextureMinificationFilter.LINEAR});
    const entry={name:edition.name,layer,ready:false,readyFrames:0,unsubscribe:null};
    retained.set(entry.name,entry);
    entry.unsubscribe=provider.errorEvent?.addEventListener(error=>{
      error.retry=false;
      if(retained.get(entry.name)!==entry)return;
      failedUntil.set(entry.name,Date.now()+60000);
      while(failedUntil.size>24)failedUntil.delete(failedUntil.keys().next().value);
      remove(entry);
      if(desired?.name===entry.name)text("Lightning imagery unavailable · Weatherzone");
    });
    viewer.imageryLayers.add(layer);
    scene.requestRender();
    return entry;
  }
  function reveal(){
    if(!enabled()||!desired)return;
    const entry=retained.get(desired.name);
    if(!entry||!entry.ready||!primaryRadarTextureReady(scene,entry.layer))return;
    if(active!==entry){
      conceal();active=entry;entry.layer.alpha=alpha();
      touch(entry);scene.requestRender();
    }
    const stamp=new Date(desired.editionMs);
    const aest=new Date(desired.editionMs+36000000).toISOString().slice(11,16);
    text("Weatherzone · "+aest+" AEST / "+stamp.toISOString().slice(11,16)+" UTC · "+desired.lagMinutes+" min behind radar");
  }
  function onRender(){
    if(!enabled())return;
    for(const entry of retained.values()){
      // A provider object or decoded image is not a rendered GPU texture.
      // Keep effectively transparent nonzero-alpha staged layers attached; only promote actual ready tiles.
      const ready=primaryRadarTextureReady(scene,entry.layer);
      entry.readyFrames=ready?Math.min(2,entry.readyFrames+1):0;
      entry.ready=entry.readyFrames>=2;
      if(ready&&!entry.ready)scene.requestRender();
    }
    reveal();
  }
  function raiseAboveExternalLayers(){
    // Moving an imagery layer invalidates its terrain-tile associations in Cesium.
    // Retained lightning layers are mutually exclusive by alpha; never reorder them
    // during playback. Only restore ordering when an external layer is above them.
    const collection=viewer.imageryLayers;
    const own=new Set([...retained.values()].map(e=>e.layer));
    const index=collection.indexOf(active.layer);
    for(let i=index+1;i<collection.length;i++){
      if(!own.has(collection.get(i))){collection.raiseToTop(active.layer);scene.requestRender();break;}
    }
  }
  function warm(){
    if(!desired)return;
    prepare(desired);
    const candidates=[...new Map((getFrames()||[]).map(match).filter(Boolean).map(e=>[e.name,e])).values()];
    // Start at the current edition and move forward through the loop.
    const at=candidates.findIndex(e=>e.name===desired.name);
    const ordered=at>=0?[...candidates.slice(at),...candidates.slice(0,at)]:[desired,...candidates];
    // Do not evict a warm edition on every frame of a long loop.
    for(const edition of ordered.slice(0,limit)){
      if(retained.size>=limit)break;
      prepare(edition);
    }
  }
  function onRadarFrame(frame){
    visibleFrame=frame;
    if(!enabled())return;
    const next=match(frame);
    if(!next)conceal();
    desired=next;
    if(!desired){text("Lightning unavailable · Weatherzone");return;}
    try{warm();reveal();if(!active||active.name!==desired.name)text("Lightning loading · Weatherzone");}
    catch{conceal();text("Lightning unavailable · Weatherzone");}
    if(active)raiseAboveExternalLayers();
  }
  function beforeRadarReveal(frame){
    if(!enabled())return;
    const next=match(frame);
    if(!next){desired=null;conceal();}
  }
  async function refresh(){
    if(!enabled()||document.hidden)return;
    if(loadingCatalogue)return loadingCatalogue;
    const token=epoch;
    loadingCatalogue=(async()=>{
      try{
        if(Date.now()-lastCatalogue>=REFRESH_MS||!lastCatalogue){
          const next=await catalogue();
          if(!enabled()||token!==epoch)return;
          editions=next;lastCatalogue=Date.now();
          const available=new Set(editions.map(e=>e.name));
          for(const e of [...retained.values()])if(!available.has(e.name))remove(e);
        }
        onRadarFrame(visibleFrame);
      }catch{
        if(enabled()&&token===epoch){editions=[];clearLayers();text("Lightning source unavailable");}
      }
    })().finally(()=>{loadingCatalogue=null;});
    return loadingCatalogue;
  }
  function change(){
    ++epoch;clearInterval(timer);timer=null;
    detacher?.();detacher=null;
    clearLayers();editions=[];failedUntil.clear();
    opacityInput.disabled=!enabled();
    if(legend)legend.hidden=!enabled();
    text(enabled()?"Lightning loading · Weatherzone":"Lightning off · Weatherzone");
    if(enabled()){
      detacher=scene.postRender?.addEventListener(onRender);
      visibleFrame=getFrame();lastCatalogue=0;void refresh();
      timer=setInterval(()=>void refresh(),REFRESH_MS);
    }
  }
  enabledInput.checked=false;enabledInput.disabled=false;
  enabledInput.addEventListener("change",change);
  opacityInput.addEventListener("input",()=>{
    if(opacityOutput)opacityOutput.textContent=opacityInput.value+"%";
    if(active){active.layer.alpha=alpha();scene.requestRender();}
  });
  const onVisibility=()=>{if(!document.hidden&&enabled())void refresh();};
  document.addEventListener("visibilitychange",onVisibility);
  change();
  return {beforeRadarReveal,onRadarFrame,clear:()=>{visibleFrame=null;clearLayers();},
    raise:()=>{if(enabled()&&active)raiseAboveExternalLayers();},
    dispose:()=>{disposed=true;++epoch;clearInterval(timer);detacher?.();clearLayers();document.removeEventListener("visibilitychange",onVisibility);}};
}
