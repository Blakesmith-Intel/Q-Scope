import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {lightningMapParameters,createLightningProvider,LIGHTNING_TILE_SIZE,mountObservedLightning,lightningBrightness} from "../src/observed-lightning-cesium-v1.js";

assert.equal(lightningBrightness('street'),0.28);
assert.equal(lightningBrightness('qld-imagery'),1);
assert.throws(()=>lightningMapParameters({name:"wz:lightning_en_latest"}));
const p=lightningMapParameters({name:"wztsli:lightning_en_202612121320"});
assert.equal(p.srs,"EPSG:4326");
assert.equal(p.version,"1.1.1");
assert.equal(p.styles,"lightning_white");
assert.equal(p.transparent,"true");
assert.equal("bbox" in p,false,"Cesium must compute each tile's native extent");
class GeographicTilingScheme{}
class WebMapServiceImageryProvider{constructor(options){Object.assign(this,options);}}
const provider=createLightningProvider({name:p.layers},{GeographicTilingScheme,WebMapServiceImageryProvider,Rectangle:{fromDegrees:(...bounds)=>bounds}});
assert.equal(provider.tileWidth,256);
assert.equal(provider.tileHeight,LIGHTNING_TILE_SIZE);
assert.equal(provider.enablePickFeatures,false);
assert.equal(provider.layers,p.layers);
assert.equal(provider.parameters.styles,"lightning_white");
assert.deepEqual(provider.rectangle,[138,-29.2,154,-9]);
assert(provider.tilingScheme instanceof GeographicTilingScheme);
assert.equal("bbox" in provider.parameters,false);
const html=readFileSync(new URL("../live3d-operational-v9.html",import.meta.url),"utf8");
assert.equal((html.match(/id="observedLightningLegend"/g)||[]).length,1);
for(const title of ["Cloud-to-cloud","Negative cloud-to-ground","Positive cloud-to-ground"])assert(html.includes(title));
const input=()=>({checked:true,disabled:false,value:"100",events:{},addEventListener(k,fn){this.events[k]=fn;}});
const enabled=input(),opacity=input(),out={},status={};
let requests=0,adds=0;
const saved=globalThis.fetch,savedDocument=globalThis.document;
globalThis.document={hidden:false,addEventListener(){},removeEventListener(){}};
globalThis.fetch=async()=>{requests++;return {ok:false,status:403};};
try{
  const layer=mountObservedLightning({
    viewer:{imageryLayers:{add(){adds++;throw Error("Unexpected layer");}}},
    scene:{requestRender(){}},Cesium:{},
    getFrame:()=>null,getFrames:()=>[],
    enabledInput:enabled,opacityInput:opacity,opacityOutput:out,statusElement:status
  });
  assert.equal(enabled.checked,false);
  assert.equal(enabled.disabled,false);
  assert.equal(opacity.disabled,true);
  assert.match(status.textContent,/Lightning off/);
  assert.equal(requests,0,"default off must not request source");
  enabled.checked=true;enabled.events.change();
  assert.equal(opacity.disabled,false);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(requests,1,"ordinary toggle requests catalogue");
  assert.match(status.textContent,/unavailable/);
  layer.onRadarFrame({observedUtc:"2026-12-12T13:20:00Z"});
  assert.equal(requests,1,"source refusal must not trigger per-frame requests");
  enabled.checked=false;enabled.events.change();
  assert.equal(opacity.disabled,true);
  assert.match(status.textContent,/Lightning off/);
  layer.setBasemap('qld-imagery');layer.setBasemap('street');
  assert.equal(requests,1,'changing basemap while lightning is off does not request tiles');
  layer.raise();layer.clear();layer.dispose();
  assert.equal(adds,0,"no imagery from refused source");
}finally{globalThis.fetch=saved;globalThis.document=savedDocument;}
// Real controller path with a successful catalogue and one active imagery layer.
const e2=input(),o2=input(),s2={},symbols=[{style:{}},{style:{}},{style:{}}];
let fetches=0,created=0,removed=0,renders=0,active;
const frame={observedUtc:"2026-12-12T13:20:00Z"};
globalThis.document={hidden:false,addEventListener(){},removeEventListener(){},
  getElementById:()=>({querySelectorAll:()=>symbols})};
globalThis.DOMParser=class{parseFromString(){return {
  documentElement:{localName:"WMS_Capabilities"},
  getElementsByTagNameNS:()=>[{children:[{localName:"Name",textContent:p.layers}]}]
};}};
globalThis.fetch=async()=>{fetches++;return {ok:true,text:async()=>""};};
try{
  const ctrl=mountObservedLightning({
    viewer:{imageryLayers:{add(l){created++;active=l;},raiseToTop(){},remove(){removed++;}}},
    scene:{requestRender(){renders++;}},
    Cesium:{GeographicTilingScheme,WebMapServiceImageryProvider,Rectangle:{fromDegrees:(...bounds)=>bounds},
      ImageryLayer:class{constructor(provider,opts){this.provider=provider;Object.assign(this,opts);}},
      TextureMagnificationFilter:{NEAREST:1},TextureMinificationFilter:{LINEAR:1}},
    getFrame:()=>frame,getFrames:()=>[frame],enabledInput:e2,opacityInput:o2,statusElement:s2
  });
  ctrl.setBasemap("qld-imagery");
  e2.checked=true;e2.events.change();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(created,1);assert.equal(active.brightness,1);
  const same=active,providerBefore=active.provider,renderBefore=renders;
  ctrl.setBasemap("street");
  assert.equal(active,same);assert.equal(active.provider,providerBefore);
  assert.equal(active.brightness,0.28);assert.equal(active.alpha,1);
  assert.equal(active.provider.tileWidth,256);
  assert.equal(symbols[0].style.color,"#474747");
  assert.equal(renders,renderBefore+1);
  ctrl.setBasemap("street");assert.equal(renders,renderBefore+1,"no render for unchanged contrast");
  ctrl.setBasemap("qld-imagery");assert.equal(active.brightness,1);
  assert.equal(symbols[0].style.color,"#fff");
  assert.equal(created,1);assert.equal(removed,0);assert.equal(fetches,1);
  ctrl.dispose();
}finally{globalThis.fetch=saved;globalThis.document=savedDocument;delete globalThis.DOMParser;}

const runtime=readFileSync(new URL("../src/live3d-operational-v9.js",import.meta.url),"utf8");
assert.match(runtime,/observedLightning\?\.setBasemap\(basemapId\)/);
assert.match(runtime,/onBeforeReveal\?\.\(\);observedLightning\?\.beforeRadarReveal\(frame\)/);
assert.match(runtime,/raiseToTop\(surfaceLayer\);\s+observedLightning\?\.onRadarFrame\(frame\)/);
assert.match(runtime,/observedLightning\?\.clear\(\);\s+radarImageryHandover\.reset\(\)/);
console.log("PASS default-off native Cesium lightning controls, normal toggle and refusal handling, native tiled WMS contract, verified source legend and radar handover hooks");
