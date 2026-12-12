import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {lightningMapParameters,createLightningProvider,LIGHTNING_TILE_SIZE,colourClassifiedLightningPixels,LIGHTNING_FILTER,mountObservedLightning} from "../src/observed-lightning-cesium-v1.js";

assert.throws(()=>lightningMapParameters({name:"wz:lightning_en_latest"}));
const p=lightningMapParameters({name:"wztsli:lightning_en_202612121320"});
assert.equal(p.srs,"EPSG:4326");
assert.equal(p.version,"1.1.1");
assert.equal(p.styles,"lightning_white,lightning_black");
assert.equal(p.cql_filter,LIGHTNING_FILTER);
const pixels=new Uint8ClampedArray([0,0,0,255,255,255,255,255,0,0,0,0,128,128,128,128]);
assert.deepEqual([...colourClassifiedLightningPixels(pixels)],[255,66,237,255,255,255,255,255,0,0,0,0,255,161,246,128]);
assert.equal(p.transparent,"true");
assert.equal("bbox" in p,false,"Cesium must compute each tile's native extent");
class GeographicTilingScheme{}
class WebMapServiceImageryProvider{constructor(options){Object.assign(this,options);}requestImage(){return undefined;}}
const provider=createLightningProvider({name:"wztsli:lightning_en_202612121320"},{GeographicTilingScheme,WebMapServiceImageryProvider,Rectangle:{fromDegrees:(...bounds)=>bounds}});
assert.equal(provider.tileWidth,256);
assert.equal(provider.tileHeight,LIGHTNING_TILE_SIZE);
assert.equal(provider.enablePickFeatures,false);
assert.equal(provider.layers,p.layers);
assert.equal(provider.parameters.styles,"lightning_white,lightning_black");
assert.equal(provider.requestImage(0,0,0),undefined);
assert.deepEqual(provider.rectangle,[138,-29.2,154,-9]);
assert(provider.tilingScheme instanceof GeographicTilingScheme);
assert.equal("bbox" in provider.parameters,false);
const html=readFileSync(new URL("../live3d-operational-v9.html",import.meta.url),"utf8");
assert.equal((html.match(/id="observedLightningLegend"/g)||[]).length,1);
for(const title of ["Cloud-to-cloud (white)","Negative cloud-to-ground (purple)","Positive cloud-to-ground (purple)","observedLightningLegendTime"])assert(html.includes(title));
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
  layer.raise();layer.clear();layer.dispose();
  assert.equal(adds,0,"no imagery from refused source");
}finally{globalThis.fetch=saved;globalThis.document=savedDocument;}
const runtime=readFileSync(new URL("../src/live3d-operational-v9.js",import.meta.url),"utf8");
assert.match(runtime,/onBeforeReveal\?\.\(\);observedLightning\?\.beforeRadarReveal\(frame\)/);
assert.match(runtime,/raiseToTop\(surfaceLayer\);\s+observedLightning\?\.onRadarFrame\(frame\)/);
assert.match(runtime,/observedLightning\?\.clear\(\);\s+radarImageryHandover\.reset\(\)/);
console.log("PASS default-off native Cesium lightning controls, normal toggle and refusal handling, native tiled WMS contract, verified source legend and radar handover hooks");
