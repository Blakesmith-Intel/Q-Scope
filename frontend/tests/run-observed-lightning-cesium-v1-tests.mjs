import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {LIGHTNING_SOURCE_APPROVED,lightningMapParameters,tintLightningPixels,mountObservedLightning} from "../src/observed-lightning-cesium-v1.js";

assert.equal(LIGHTNING_SOURCE_APPROVED,false,"research build must not use unapproved live source");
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
const saved=globalThis.fetch;
globalThis.fetch=async()=>{requests++;throw Error("unapproved provider request");};
try{
  const layer=mountObservedLightning({
    viewer:{imageryLayers:{add(){adds++;throw Error("Unexpected layer");}}},
    scene:{requestRender(){}},Cesium:{},
    getFrame:()=>{throw Error("Disabled layer must not read radar frame");},
    getFrames:()=>{throw Error("Disabled layer must not read radar frames");},
    enabledInput:enabled,opacityInput:opacity,opacityOutput:out,statusElement:status
  });
  assert.equal(enabled.checked,false);
  assert.equal(enabled.disabled,true);
  assert.equal(opacity.disabled,true);
  assert.match(status.textContent,/authorisation pending/);
  // Even forced DOM events do not enable unapproved access.
  enabled.checked=true;enabled.events.change();
  layer.beforeRadarReveal({observedUtc:"2026-12-12T13:20:00Z"});
  layer.onRadarFrame({observedUtc:"2026-12-12T13:20:00Z"});
  layer.raise();layer.clear();layer.dispose();
  await Promise.resolve();
  assert.equal(requests,0);assert.equal(adds,0);
}finally{globalThis.fetch=saved;}
const runtime=readFileSync(new URL("../src/live3d-operational-v9.js",import.meta.url),"utf8");
assert.match(runtime,/onBeforeReveal\?\.\(\);observedLightning\?\.beforeRadarReveal\(frame\)/);
assert.match(runtime,/raiseToTop\(surfaceLayer\);\s+observedLightning\?\.onRadarFrame\(frame\)/);
assert.match(runtime,/observedLightning\?\.clear\(\);\s+radarImageryHandover\.reset\(\)/);
console.log("PASS gated native Cesium lightning controls, zero unauthorised network calls, exact alpha/position preservation and radar handover hooks");
