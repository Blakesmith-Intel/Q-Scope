import {createLightningPlayback,lightningEditions,parseLightningEdition} from "./observed-lightning-playback-v1.js?v=20261212-lightning-v1";

// Operator-enabled, default-off observational awareness overlay. Public WMS
// access is not a licence or a guarantee of complete lightning detection.
const ENDPOINT="https://geo.weatherzone.com.au/external-essential/wms";
const BOUNDS=Object.freeze([138,-29.2,154,-9]);
const WIDTH=512,HEIGHT=640;
const REFRESH_MS=600000,REQUEST_TIMEOUT_MS=15000;

export function lightningMapParameters(edition){
  if(!parseLightningEdition(edition?.name))throw Error("Unverified lightning edition");
  return {service:"WMS",version:"1.3.0",request:"GetMap",layers:edition.name,
    styles:"",crs:"CRS:84",bbox:BOUNDS.join(","),width:String(WIDTH),
    height:String(HEIGHT),format:"image/png",transparent:"true"};
}

// Preserve source locations and alpha exactly; only tint already-present
// pixels. Never turn a raster into estimated strike coordinates or counts.
export function tintLightningPixels(rgba){
  for(let i=0;i<rgba.length;i+=4){
    if(!rgba[i+3])continue;
    rgba[i]=255;rgba[i+1]=66;rgba[i+2]=237;
  }
  return rgba;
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
async function providerFor(edition,Cesium){
  const response=await request(lightningMapParameters(edition));
  const blob=await response.blob();
  if(blob.type!=="image/png"||blob.size>2000000)throw Error("Invalid lightning PNG");
  const bitmap=await createImageBitmap(blob);
  const canvas=document.createElement("canvas");canvas.width=WIDTH;canvas.height=HEIGHT;
  const ctx=canvas.getContext("2d",{willReadFrequently:true});
  try{
    if(!ctx||bitmap.width!==WIDTH||bitmap.height!==HEIGHT)throw Error("Unexpected lightning image");
    ctx.drawImage(bitmap,0,0);
  }finally{bitmap.close();}
  const image=ctx.getImageData(0,0,WIDTH,HEIGHT);
  tintLightningPixels(image.data);ctx.putImageData(image,0,0);
  const imageUrl=await new Promise((resolve,reject)=>canvas.toBlob(
    b=>b?resolve(URL.createObjectURL(b)):reject(Error("Lightning encoding failed")),"image/png"));
  try{
    return await Cesium.SingleTileImageryProvider.fromUrl(imageUrl,
      {rectangle:Cesium.Rectangle.fromDegrees(...BOUNDS)});
  }finally{URL.revokeObjectURL(imageUrl);}
}

export function mountObservedLightning({viewer,scene,Cesium,getFrame,getFrames,
  enabledInput,opacityInput,opacityOutput,statusElement,retireLayer}){
  if(!enabledInput||!opacityInput||!statusElement)return null;
  let layer=null,timer=null,loadingCatalogue=null,lastCatalogue=0,epoch=0,disposed=false;
  const enabled=()=>enabledInput.checked&&!disposed;
  const text=value=>{statusElement.textContent=value;};
  const alpha=()=>Math.max(0,Math.min(1,Number(opacityInput.value)/100));
  function hide(){
    if(!layer)return;
    const old=layer;layer=null;old.alpha=0;old.show=false;
    if(!retireLayer?.(old))viewer.imageryLayers.remove(old,true);
    scene.requestRender();
  }
  const api=createLightningPlayback({
    load:e=>providerFor(e,Cesium),hide,
    show:provider=>{
      if(!enabled())return;
      const incoming=new Cesium.ImageryLayer(provider,{alpha:alpha()});
      viewer.imageryLayers.add(incoming);
      viewer.imageryLayers.raiseToTop(incoming);layer=incoming;scene.requestRender();
    },
    onStatus:s=>{
      if(s.state==="shown")text("Weatherzone edition "+s.editionUtc.replace("T"," ").slice(0,16)+" UTC · "+s.lagMinutes+" min behind radar · observational only");
      else if(s.state==="off")text("Lightning off · Weatherzone · observational awareness only");
      else text("Lightning "+s.state+" · not an all-clear");
    }
  });
  function genuine(frame){
    return Boolean(frame?.observedUtc&&!frame.sourceMetadata?.temporalInference);
  }
  function onRadarFrame(frame){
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
    if(loadingCatalogue){
      const previous=loadingCatalogue;
      await previous;
      if(enabled()&&!lastCatalogue&&!loadingCatalogue)return refresh();
      return;
    }
    const token=epoch;
    loadingCatalogue=(async()=>{
      try{
        if(Date.now()-lastCatalogue>=REFRESH_MS||!lastCatalogue){
          const names=await catalogue();
          if(!enabled()||token!==epoch)return;
          api.setCatalogue(names);lastCatalogue=Date.now();
        }
        onRadarFrame(getFrame());
        void api.preload((getFrames()||[]).filter(genuine).map(f=>f.observedUtc));
      }catch{
        if(enabled()&&token===epoch){api.setCatalogue([]);text("Lightning source unavailable · not an all-clear");}
      }
    })().finally(()=>{loadingCatalogue=null;});
    return loadingCatalogue;
  }
  function change(){
    ++epoch;clearInterval(timer);timer=null;
    api.setEnabled(enabled());
    opacityInput.disabled=!enabled();
    if(enabled()){
      lastCatalogue=0;void refresh();timer=setInterval(()=>void refresh(),REFRESH_MS);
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
  return {beforeRadarReveal,onRadarFrame,clear:()=>api.clear(),raise:()=>{
    if(enabled()&&layer)viewer.imageryLayers.raiseToTop(layer);
  },dispose:()=>{disposed=true;++epoch;clearInterval(timer);document.removeEventListener("visibilitychange",onVisibility);api.setEnabled(false);}};
}
