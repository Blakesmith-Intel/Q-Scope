import {createLightningPlayback,lightningEditions,parseLightningEdition} from "./observed-lightning-playback-v1.js?v=20261212-lightning-v1";

// Operator-enabled, default-off observational awareness overlay. Public WMS
// access is not a licence or a guarantee of complete lightning detection.
const ENDPOINT="https://geo.weatherzone.com.au/external-essential/wms";
const BOUNDS=Object.freeze([138,-29.2,154,-9]);
const REFRESH_MS=600000,REQUEST_TIMEOUT_MS=15000;
export const LIGHTNING_TILE_SIZE=256;
export const LIGHTNING_WMS_STYLE="lightning_white";
// Single-pass Cesium imagery colour adjustment; alpha, LOD and source pixels stay unchanged.
export const lightningBrightness=basemapId=>basemapId==="street"?0.28:1;
export function lightningMapParameters(edition){
  if(!parseLightningEdition(edition?.name))throw Error("Unverified lightning edition");
  return {service:"WMS",version:"1.1.1",request:"GetMap",layers:edition.name,
    styles:LIGHTNING_WMS_STYLE,srs:"EPSG:4326",format:"image/png",transparent:"true"};
}
export function createLightningProvider(edition,Cesium){
  const params=lightningMapParameters(edition);
  // Cesium requests fresh geographically bounded tiles at each map LOD.
  // The server draws original symbols in tile pixels; no statewide bitmap
  // enlargement, recolouring, strike extraction or fabricated markers.
  return new Cesium.WebMapServiceImageryProvider({
    url:ENDPOINT,layers:edition.name,parameters:params,
    tilingScheme:new Cesium.GeographicTilingScheme(),
    rectangle:Cesium.Rectangle.fromDegrees(...BOUNDS),
    tileWidth:LIGHTNING_TILE_SIZE,tileHeight:LIGHTNING_TILE_SIZE,
    enablePickFeatures:false,minimumLevel:0,maximumLevel:18,
    credit:"Weatherzone"
  });
}
async function request(params,fetchImpl=fetch){
  const response=await fetchImpl(ENDPOINT+"?"+new URLSearchParams(params),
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
  return editions.map(e=>e.name);
}
export function mountObservedLightning({viewer,scene,Cesium,getFrame,getFrames,
  enabledInput,opacityInput,opacityOutput,statusElement,retireLayer}){
  if(!enabledInput||!opacityInput||!statusElement)return null;
  let layer=null,timer=null,loadingCatalogue=null,lastCatalogue=0,epoch=0,disposed=false,visibleFrame=null,removeTileError=null;
  const enabled=()=>enabledInput.checked&&!disposed;
  const text=value=>{statusElement.textContent=value;};
  const alpha=()=>Math.max(0,Math.min(1,Number(opacityInput.value)/100));
  function hide(){
    if(!layer)return;
    const old=layer;layer=null;old.alpha=0;old.show=false;
    removeTileError?.();removeTileError=null;
    if(!retireLayer?.(old))viewer.imageryLayers.remove(old,true);
    scene.requestRender();
  }
  const legend=document.getElementById?.("observedLightningLegend");
  let basemapId="street";
  function setBasemap(id){
    basemapId=id;
    const brightness=lightningBrightness(id);
    // The legend uses a light swatch on Street so dark symbols remain legible.
    for(const symbol of legend?.querySelectorAll?.('span[aria-hidden="true"]')||[]){
      symbol.style.color=brightness===1?"#fff":"#474747";
      symbol.style.backgroundColor=brightness===1?"transparent":"#e9e8e1";
    }
    if(layer&&layer.brightness!==brightness){layer.brightness=brightness;scene.requestRender();}
  }
  setBasemap(basemapId);
  const api=createLightningPlayback({
    load:e=>createLightningProvider(e,Cesium),hide,
    show:provider=>{
      if(!enabled())return;
      const incoming=new Cesium.ImageryLayer(provider,{alpha:alpha(),brightness:lightningBrightness(basemapId),
        magnificationFilter:Cesium.TextureMagnificationFilter.NEAREST,
        minificationFilter:Cesium.TextureMinificationFilter.LINEAR});
      viewer.imageryLayers.add(incoming);
      viewer.imageryLayers.raiseToTop(incoming);layer=incoming;
      removeTileError=provider.errorEvent?.addEventListener(error=>{
        if(layer!==incoming)return;
        error.retry=false;
        text("Lightning imagery unavailable · Weatherzone");
      });
      scene.requestRender();
    },
    onStatus:s=>{
      if(s.state==="shown")text("Weatherzone edition "+s.editionUtc.replace("T"," ").slice(0,16)+" UTC · "+s.lagMinutes+" min behind radar");
      else if(s.state==="off")text("Lightning off · Weatherzone");
      else text("Lightning "+s.state);
    }
  });
  function genuine(frame){
    return Boolean(frame?.observedUtc&&!frame.sourceMetadata?.temporalInference);
  }
  function onRadarFrame(frame){
    visibleFrame=frame;
    if(!enabled())return;
    void api.select(frame?.observedUtc,{genuine:genuine(frame)});
    if(layer)viewer.imageryLayers.raiseToTop(layer);
  }
  function beforeRadarReveal(frame){
    if(!enabled())return;
    const expected=api.match(frame?.observedUtc,{genuine:genuine(frame)});
    if(!expected||expected.name!==api.current?.name)api.clear();
  }
  async function refresh(){
    if(!enabled()||document.hidden)return;
    if(loadingCatalogue)return loadingCatalogue;
    const token=epoch;
    loadingCatalogue=(async()=>{
      try{
        if(Date.now()-lastCatalogue>=REFRESH_MS||!lastCatalogue){
          const names=await catalogue();
          if(!enabled()||token!==epoch)return;
          api.setCatalogue(names);lastCatalogue=Date.now();
        }
        onRadarFrame(visibleFrame);
        void api.preload((getFrames()||[]).filter(genuine).map(f=>f.observedUtc));
      }catch{
        if(enabled()&&token===epoch){api.setCatalogue([]);text("Lightning source unavailable");}
      }
    })().finally(()=>{loadingCatalogue=null;});
    return loadingCatalogue;
  }
  function change(){
    ++epoch;clearInterval(timer);timer=null;
    api.setEnabled(enabled());
    opacityInput.disabled=!enabled();
    if(legend)legend.hidden=!enabled();
    if(enabled()){
      visibleFrame=getFrame();lastCatalogue=0;void refresh();timer=setInterval(()=>void refresh(),REFRESH_MS);
    }
  }
  enabledInput.checked=false;
  enabledInput.disabled=false;
  enabledInput.addEventListener("change",change);
  opacityInput.addEventListener("input",()=>{
    if(opacityOutput)opacityOutput.textContent=opacityInput.value+"%";
    if(layer){layer.alpha=alpha();scene.requestRender();}
  });
  const onVisibility=()=>{if(!document.hidden&&enabled())void refresh();};
  document.addEventListener("visibilitychange",onVisibility);
  change();
  return {setBasemap,beforeRadarReveal,onRadarFrame,clear:()=>{visibleFrame=null;api.clear();},raise:()=>{
    if(enabled()&&layer)viewer.imageryLayers.raiseToTop(layer);
  },dispose:()=>{disposed=true;++epoch;clearInterval(timer);document.removeEventListener("visibilitychange",onVisibility);api.setEnabled(false);}};
}
