import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { createRadarImageryHandover, primaryRadarTextureReady } from "../src/radar-imagery-handover-v1.js";

function fixture({maxRetainedLayers=0,verifyNativeTexture=false}={}) {
  const listeners=new Set(), layers=[], queue=[], removed=[];
  let nextId=0;
  const scene={globe:{tilesLoaded:false},requests:0,
    requestRender(){this.requests++},
    postRender:{addEventListener(fn){listeners.add(fn);return ()=>listeners.delete(fn)}}
  };
  const imageryLayers={
    add(layer,index=layers.length){layers.splice(index,0,layer);return layer},
    remove(layer){const i=layers.indexOf(layer);if(i>=0)layers.splice(i,1);removed.push(layer);return true},
    indexOf:layer=>layers.indexOf(layer),
    raiseToTop(layer){const i=layers.indexOf(layer);layers.splice(i,1);layers.push(layer)}
  };
  const api=createRadarImageryHandover({imageryLayers,scene,
    setTimeoutImpl:fn=>{queue.push(fn);return ++nextId},
    clearTimeoutImpl:()=>{},
    maxRetainedLayers,verifyNativeTexture});
  const fire=()=>[...listeners].forEach(fn=>fn());
  return {scene,layers,removed,api,fire,queue,listeners};
}
const f=fixture();
const original={name:"old",alpha:0};
assert.equal(await f.api.replace(original,{alpha:0.65}),true);
assert.equal(f.layers[0],original);
const replacement={name:"new",alpha:1};
const job=f.api.replace(replacement,{alpha:0.65});
assert.equal(f.layers.length,2);
assert.equal(f.layers[0],replacement,"new layer staged under old layer");
assert.equal(replacement.alpha,0.001);
assert.equal(f.api.currentLayer,original);
f.fire();f.fire();
assert.equal(f.api.currentLayer,original,"do not unveil new imagery while tiles still loading");
f.scene.globe.tilesLoaded=true;
f.fire();f.fire();
assert.equal(await job,true);
assert.deepEqual(f.layers,[replacement]);
assert.equal(f.api.currentLayer,replacement);
assert.equal(replacement.alpha,0.65);
assert.ok(f.removed.includes(original));
f.api.setOpacity(0.4);
assert.equal(replacement.alpha,0.4);

const blocked={name:"blocked"};
f.scene.globe.tilesLoaded=false;
const wait=f.api.replace(blocked,{alpha:0.8});
assert.equal(f.api.currentLayer,replacement);
f.queue.at(-1)();
assert.equal(await wait,false,"timeout must NOT replace visible radar with empty basemap");
assert.equal(f.api.currentLayer,replacement);
assert.ok(!f.layers.includes(blocked));

const obsolete={name:"obsolete"};
const inflight=f.api.replace(obsolete,{alpha:0.9});
const newest={name:"newest"};
const final=f.api.replace(newest,{alpha:0.75});
assert.equal(await inflight,false);
assert.ok(!f.layers.includes(obsolete));
f.scene.globe.tilesLoaded=true;
f.fire();f.fire();
assert.equal(await final,true);
assert.equal(f.api.currentLayer,newest);
assert.equal(f.layers.length,1,"no leaking radar imagery layers");
assert.equal(f.listeners.size,0,"all postRender subscriptions removed");
f.api.reset();
assert.equal(f.layers.length,0);
const runtime=readFileSync(fileURLToPath(new URL("../src/live3d-operational-v9.js",import.meta.url)),"utf8");
assert.ok(runtime.includes("radarImageryHandover.replace("),"live surface must use the atomic swap");
assert.ok(!runtime.includes("viewer.imageryLayers.remove(\n      surfaceLayer"),"never remove outgoing radar before new imagery is ready");
assert.ok(runtime.includes("createRadarMotionTransition(previousFrame,frame)"),"sequential radar transitions use source-measured spatial movement");
assert.ok(runtime.includes("prepareRadarSurfaceProvider(frame)"),"native BoM raster providers are cached and reused");
assert.ok(runtime.includes("canvas.toBlob("),"lossless native radar PNG must encode without main-thread data-URL blocking");
assert.ok(runtime.includes("URL.revokeObjectURL(pngUrl)"),"temporary radar PNG URLs must be released");
const radarSurfaceStart=runtime.indexOf("async function prepareRadarSurfaceProvider(frame)");
const radarSurfaceEnd=runtime.indexOf("\nasync function renderSurface(",radarSurfaceStart);
assert.ok(radarSurfaceStart>=0 && radarSurfaceEnd>radarSurfaceStart,
  "test must inspect the actual native radar surface preparation");
const radarSurface=runtime.slice(radarSurfaceStart,radarSurfaceEnd);
assert.ok(!radarSurface.includes('canvas.toDataURL("image/png")'),
  "the native radar surface must not use synchronous full-canvas PNG encoding");
const radarSource=readFileSync(fileURLToPath(new URL("../src/radar-source.js",import.meta.url)),"utf8");
assert.ok(radarSource.includes('cache: isWmts && !refusedWmtsUrls.has(String(url)) ? "default" : "no-store"'),
  "verified original PNGs may use browser cache but a previously refused exact tile must bypass stale 403 caching");
assert.ok(!runtime.includes("frameCrossfade"),"no compositor fade remains in the live weather runtime");
assert.ok(runtime.includes("timeoutMs:Math.min(180"),"visual-only intermediate steps have a strict render budget");
assert.ok(runtime.includes("renderSurface(displayFrame,renderToken"),"intermediate imagery is visual-only and never fed into storm science");
assert.ok(!runtime.includes("frameCrossfade.play("),"whole-scene opacity fade must never be used");
assert.ok(runtime.includes("previousVisibleIndex"),"failed Cesium loads cannot falsely advance the frame indicator");
assert.ok(!runtime.includes('"pointerdown", "pointermove", "wheel", "keydown"'),"hover must not interrupt radar transitions");
// An already decoded native BoM image needs two rendered boundaries, not a
// third render delayed by unrelated map tiles. The outgoing image stays until
// the measured 2-D and inferred 3-D can reveal together.
const native=fixture();
const oldNative={name:"old-native"};
await native.api.replace(oldNative);
native.scene.globe.tilesLoaded=false;
const newNative={name:"decoded-native"};
const nativeSwap=native.api.replace(newNative,{decodedSingleTile:true});
native.fire();
assert.equal(native.api.currentLayer,oldNative,"do not unveil on first boundary");
native.fire();
assert.equal(await nativeSwap,true,
  "decoded SingleTile image advances despite independently loading basemap");
assert.equal(native.api.currentLayer,newNative);
assert.equal(native.layers.length,1);
native.api.reset();
// Same-frame presentation contract: dependent measured 3-D geometry is
// activated immediately BEFORE uncovering the matching 2-D radar source.
const synced=fixture();
const old2d={name:"t0",alpha:0};
await synced.api.replace(old2d);
const next2d={name:"t1",alpha:0};
let geometryFrame="t0";
const waiting=synced.api.replace(next2d,{
  decodedSingleTile:true,
  beforeReveal:()=>{
    assert.equal(synced.api.currentLayer,old2d,
      "old radar remains displayed until geometry prepares");
    assert.equal(next2d.alpha,.001,
      "incoming genuine rain image remains hidden during geometry update");
    geometryFrame="t1";
  }
});
synced.fire();
assert.equal(geometryFrame,"t0","staging radar must not change 3-D data");
synced.fire();
assert.equal(await waiting,true);
assert.equal(geometryFrame,"t1");
assert.equal(synced.api.currentLayer,next2d);
assert.equal(next2d.alpha,1);
const failure2d={name:"failed",alpha:0};
const oldGeometry=geometryFrame;
const cancelled=synced.api.replace(failure2d,{
  decodedSingleTile:true,
  beforeReveal:()=>{geometryFrame="INVALID";},
});
synced.queue.at(-1)();
assert.equal(await cancelled,false);
assert.equal(geometryFrame,oldGeometry,
  "failed radar tile must not advance volume to an unrenderable observation");
synced.api.reset();

// One real 30-minute BoM six-frame loop must reuse the same six GPU-ready
// raster layers on every subsequent cycle. The original PNG/provider is
// identified by object identity, never a fabricated image or guessed UTC.
const warm=fixture({maxRetainedLayers:5});
const genuineProviders=Array.from({length:6},(_,i)=>({utc:"2026-11-03T00:"+String(i*5).padStart(2,"0")+":00Z"}));
const firstLayers=[];
for(let cycle=0;cycle<3;cycle++){
  for(let i=0;i<6;i++){
    const next={name:"source-"+i+"-cycle-"+cycle,imageryProvider:genuineProviders[i],alpha:1,show:true};
    if(cycle===0)firstLayers.push(next);
    let beforeReveal=0;
    const swap=warm.api.replace(next,{decodedSingleTile:true,cacheEligible:true,beforeReveal:()=>beforeReveal++});
    if(cycle!==0||i!==0){warm.fire();warm.fire();}
    assert.equal(await swap,true);
    assert.equal(beforeReveal,1,"Atomic measured image and geometry handover retained");
    assert.equal(warm.api.currentLayer.imageryProvider,genuineProviders[i]);
    assert.equal(warm.api.currentLayer.show,true);
    assert(warm.layers.length<=6,"Six source frames have a hard GPU-layer bound");
  }
}
assert.equal(warm.layers.length,6,"Exactly one retained image per authentic UTC");
assert.deepEqual(warm.removed,[],"No repetitive GPU teardown during six-frame playback");
for(const layer of firstLayers)
  assert(warm.layers.includes(layer),"Reuse original decoded source layer after repeated loops");
// Motion/gap-fill displays may remain available as visual-only animations,
// but their imagery must never enter the measured primary source cache.
const syntheticProvider={displayOnly:true};
const synthetic={name:"display-only",imageryProvider:syntheticProvider,alpha:1,show:true};
const syntheticSwap=warm.api.replace(synthetic,{decodedSingleTile:true,cacheEligible:false});
warm.fire();warm.fire();
assert.equal(await syntheticSwap,true);
const backToMeasured=warm.api.replace(
  {name:"measured-again",imageryProvider:genuineProviders[5],alpha:1,show:true},
  {decodedSingleTile:true,cacheEligible:true}
);
warm.fire();warm.fire();
assert.equal(await backToMeasured,true);
assert(warm.removed.includes(synthetic),
  "Visual-only images must be retired, never preserved in measured GPU cache");
assert(!warm.layers.includes(synthetic),
  "No inferred display frames may survive in retained measured source imagery");
warm.api.reset();
assert.equal(warm.layers.length,0,"Site switch releases cached source layers");
assert.equal(warm.removed.length,7,
  "Five measured caches, the visible source and one visual-only layer are disposed");
// Mobile keeps only the visible genuine scan and two previously rendered
// native-resolution source textures, regardless of the six-frame loop size.
const mobile=fixture({maxRetainedLayers:2});
for(let i=0;i<12;i++){
  const provider=genuineProviders[i%6];
  const swap=mobile.api.replace({imageryProvider:provider,alpha:1,show:true},{
    decodedSingleTile:true,cacheEligible:true
  });
  if(i){mobile.fire();mobile.fire();}
  assert.equal(await swap,true,"mobile measured radar source must remain presentable");
  assert(mobile.layers.length<=3,
    "mobile must not retain all six primary scan GPU textures");
}
assert.equal(mobile.layers.length,3,"one live and two retained mobile sources");
mobile.api.reset();
assert.equal(mobile.layers.length,0,"mobile radar teardown releases the retained textures");
assert.ok(runtime.includes('maxRetainedLayers:window.matchMedia?.("(max-width:700px)").matches?2:5'),
  "Desktop reuses all six genuine images while mobile stays bounded to three");
const warmHistoryStart=runtime.indexOf("async function warmRadarHistoryCache(");
const warmHistoryEnd=runtime.indexOf("\nasync function ",warmHistoryStart+1);
assert(warmHistoryStart>=0 && warmHistoryEnd>warmHistoryStart);
const warmHistory=runtime.slice(warmHistoryStart,warmHistoryEnd);
assert.match(warmHistory,/MAX_BACKGROUND_HISTORY_ATTEMPTS = 2/,
  "background history must never fetch the whole state");
assert.match(warmHistory,/attempted>=MAX_BACKGROUND_HISTORY_ATTEMPTS/,
  "failed source requests also count towards the finite background budget");
assert.doesNotMatch(warmHistory,/radarFrameCache\.set\(/,
  "background archival must not fill the decoded live playback RAM cache");

// Primary production gate: actual rendered globe tile imagery, not a CPU
// decode, global terrain completion or a fixed number of render boundaries.
const strict=fixture({maxRetainedLayers:5,verifyNativeTexture:true});
const rect={west:0,south:0,east:1,north:1};
const layerFor=i=>({imageryProvider:{rectangle:rect,source:i},alpha:1,show:true});
const globeTile=(west=0,east=1)=>({rectangle:{west,east,south:0,north:1},data:{imagery:[]}});
const left=globeTile(0,.5),right=globeTile(.5,1),outside=globeTile(2,3);
strict.scene.globe._surface={_tilesToRender:[left,right,outside]};
const oldStrict=layerFor(0);
assert.equal(await strict.api.replace(oldStrict,{decodedSingleTile:true,cacheEligible:true,alpha:.65}),true);
const incoming=layerFor(1);
const pendingImagery=layer=>({loadingImagery:{imageryLayer:layer}});
const renderedImagery=layer=>({readyImagery:{imageryLayer:layer,texture:{isDestroyed:()=>false}}});
let committed=0;
const strictSwap=strict.api.replace(incoming,{decodedSingleTile:true,cacheEligible:true,alpha:.65,beforeReveal:()=>committed++});
left.data.imagery=[pendingImagery(incoming)];
right.data.imagery=[renderedImagery(oldStrict)];
strict.scene.globe.tilesLoaded=true;
for(let i=0;i<5;i++)strict.fire();
assert.equal(strict.api.currentLayer,oldStrict,"global loaded plus five render boundaries cannot reveal missing radar texture");
assert.equal(oldStrict.alpha,.65);
assert.equal(committed,0);
left.data.imagery=[renderedImagery(incoming)];
strict.fire();strict.fire();
assert.equal(strict.api.currentLayer,oldStrict,"partial globe coverage cannot retire the old observation");
right.data.imagery=[{readyImagery:{imageryLayer:incoming,texture:{isDestroyed:()=>true}}}];
strict.fire();strict.fire();
assert.equal(strict.api.currentLayer,oldStrict,"destroyed texture cannot be reused");
right.data.imagery=[{readyImagery:{imageryLayer:incoming,texture:{},textureWebMercator:{}},useWebMercatorT:true,loadingImagery:{imageryLayer:incoming}}];
strict.fire();strict.fire();
assert.equal(strict.api.currentLayer,oldStrict,"loading association is not ready");
right.data.imagery=[renderedImagery(incoming)];
strict.scene.globe.tilesLoaded=false;
strict.fire();
assert.equal(strict.api.currentLayer,oldStrict,"one readiness boundary is insufficient");
strict.fire();
assert.equal(await strictSwap,true);
assert.equal(committed,1);
assert.equal(incoming.alpha,.65);
assert.equal(oldStrict.show,false);
assert.equal(strict.api.currentLayer,incoming);

// Hidden cached layers can lose their terrain associations. Revalidate them
// before switching, including a full seven-scan cycle and wraparound.
const cacheSwap=strict.api.replace({imageryProvider:oldStrict.imageryProvider},{decodedSingleTile:true,cacheEligible:true,alpha:.65});
strict.fire();strict.fire();
assert.equal(strict.api.currentLayer,incoming,"cached layer must demonstrate fresh texture readiness");
left.data.imagery=[renderedImagery(oldStrict)];
right.data.imagery=[renderedImagery(oldStrict)];
strict.fire();strict.fire();
assert.equal(await cacheSwap,true);
assert.equal(strict.api.currentLayer,oldStrict,"reuse cached layer only after readiness");
const sequence=[oldStrict,incoming,...Array.from({length:5},(_,i)=>layerFor(i+2))];
for(let cycle=0;cycle<2;cycle++){
  for(let i=1;i<=7;i++){
    const provider=sequence[i%7].imageryProvider;
    const candidate={imageryProvider:provider,show:true,alpha:1};
    const prior=strict.api.currentLayer;
    const swap=strict.api.replace(candidate,{decodedSingleTile:true,cacheEligible:true,alpha:.65});
    const staged=strict.layers.find(l=>l.imageryProvider===provider);
    left.data.imagery=[pendingImagery(staged)];
    right.data.imagery=[pendingImagery(staged)];
    strict.fire();strict.fire();
    assert.equal(strict.api.currentLayer,prior,"no bare-map transition");
    assert.equal(prior.alpha,.65);
    left.data.imagery=[renderedImagery(staged)];
    right.data.imagery=[renderedImagery(staged)];
    strict.fire();strict.fire();
    assert.equal(await swap,true);
    assert.equal(strict.api.currentLayer.imageryProvider,provider);
    assert(strict.layers.length<=6,"retain existing desktop memory bound even with seven scans");
  }
}
const bad=layerFor(8),prior=strict.api.currentLayer;
const badSwap=strict.api.replace(bad,{decodedSingleTile:true,cacheEligible:true});
delete strict.scene.globe._surface;
strict.fire();strict.fire();
assert.equal(primaryRadarTextureReady(strict.scene,bad),false,"unknown renderer must fail closed");
strict.queue.at(-1)();
assert.equal(await badSwap,false);
assert.equal(strict.api.currentLayer,prior);
assert.equal(prior.alpha,.65);
strict.api.reset();
assert.equal(strict.layers.length,0);
assert.ok(runtime.includes("verifyNativeTexture:true"),"strict texture gate must be enabled for primary production radar");

console.log("PASS native-resolution primary 2-D/3-D handover, six-frame desktop GPU reuse, three-layer mobile bound, finite disk-only history catch-up and unchanged source quality.");
