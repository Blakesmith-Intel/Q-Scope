import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {lightningMapParameters,tintLightningPixels,mountObservedLightning} from "../src/observed-lightning-cesium-v1.js";

assert.throws(()=>lightningMapParameters({name:"wz:lightning_en_latest"}));
const p=lightningMapParameters({name:"wztsli:lightning_en_202612121320"});
assert.equal(p.crs,"CRS:84");
assert.equal(p.bbox,"138,-29.2,154,-9");
assert.equal(p.transparent,"true");
const pixels=new Uint8ClampedArray([4,5,6,0,0,200,0,128,255,255,255,255]);
assert.deepEqual([...tintLightningPixels(pixels)],[4,5,6,0,255,66,237,128,255,66,237,255],
  "preserve every source pixel's alpha and location; no generated marks");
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
console.log("PASS default-off native Cesium lightning controls, normal toggle and refusal handling, exact alpha/position preservation and radar handover hooks");
