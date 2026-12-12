// Real WebGL integration test of the exact pinned Cesium release. No BoM,
// ion, terrain or Worker requests: synthetic solid colours expose blank swaps.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { resolve, extname } from "node:path";
import { chromium } from "playwright";

const root=process.cwd();
const html='<!doctype html><style>html,body,#map{width:100%;height:100%;margin:0}</style><div id="map"></div><script>window.CESIUM_BASE_URL="/node_modules/cesium/Build/Cesium/"</script><script src="/node_modules/cesium/Build/Cesium/Cesium.js"></script>';
const types={".js":"text/javascript",".json":"application/json",".css":"text/css",".wasm":"application/wasm",".png":"image/png",".jpg":"image/jpeg"};
const server=createServer(async(req,res)=>{
  try {
    const path=new URL(req.url,"http://localhost").pathname;
    if(path==="/"){res.setHeader("Content-Type","text/html");res.end(html);return;}
    const target=resolve(root,"."+path);
    if(!target.startsWith(root+"/"))throw Error("invalid path");
    res.setHeader("Content-Type",types[extname(target)]||"application/octet-stream");
    res.end(await readFile(target));
  }catch{res.statusCode=404;res.end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try {
  browser=await chromium.launch({args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page=await browser.newPage({viewport:{width:900,height:700},deviceScaleFactor:1});
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.waitForFunction(()=>window.Cesium?.Viewer,{},{timeout:30000});
  const results=await page.evaluate(async()=>{
    const {createRadarImageryHandover,primaryRadarTextureReady}=await import("/frontend/src/radar-imagery-handover-v1.js");
    const viewer=new Cesium.Viewer("map",{
      baseLayer:false,terrainProvider:new Cesium.EllipsoidTerrainProvider(),
      animation:false,timeline:false,geocoder:false,homeButton:false,
      sceneModePicker:false,baseLayerPicker:false,navigationHelpButton:false,
      fullscreenButton:false,infoBox:false,selectionIndicator:false,
      skyBox:false,skyAtmosphere:false,
      contextOptions:{webgl:{preserveDrawingBuffer:true}},
    });
    const scene=viewer.scene;
    scene.globe.enableLighting=false;
    scene.globe.baseColor=Cesium.Color.WHITE;
    scene.fog.enabled=false;
    const rect=Cesium.Rectangle.fromDegrees(150,-29,155,-25);
    viewer.camera.setView({destination:Cesium.Cartesian3.fromDegrees(152.5,-27,300000)});
    const makeProvider=async(color,rectangle)=>{
      const canvas=document.createElement("canvas");
      canvas.width=canvas.height=64;
      const ctx=canvas.getContext("2d");ctx.fillStyle=color;ctx.fillRect(0,0,64,64);
      return Cesium.SingleTileImageryProvider.fromUrl(canvas.toDataURL(),{rectangle});
    };
    const base=await makeProvider("#ffffff",Cesium.Rectangle.MAX_VALUE);
    viewer.imageryLayers.add(new Cesium.ImageryLayer(base));
    const colors=["#ff0000","#00ff00","#0000ff","#ff0000","#00ff00","#ff0000","#0000ff"];
    const providers=await Promise.all(colors.map(c=>makeProvider(c,rect)));
    const api=createRadarImageryHandover({imageryLayers:viewer.imageryLayers,scene,maxRetainedLayers:5,verifyNativeTexture:true});
    const frame=()=>new Promise(resolve=>{
      const remove=scene.postRender.addEventListener(()=>{remove();resolve();});
      scene.requestRender();
    });
    const pixel=()=>{
      const gl=scene.context._gl, rgba=new Uint8Array(4);
      gl.readPixels(gl.drawingBufferWidth>>1,gl.drawingBufferHeight>>1,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
      const [r,g,b]=rgba;
      const vals=[r,g,b];
      const max=Math.max(...vals), sorted=[...vals].sort((a,b)=>b-a);
      return max>100 && max-sorted[1]>35?vals.indexOf(max):-1;
    };
    const expected=[0,1,2,0,1,0,2];
    const first=new Cesium.ImageryLayer(providers[0]);
    await api.replace(first,{decodedSingleTile:true,cacheEligible:true});
    const end=performance.now()+15000;
    while((!primaryRadarTextureReady(scene,first)||pixel()!==0)&&performance.now()<end)await frame();
    if(!primaryRadarTextureReady(scene,first)||pixel()!==0)throw Error("Initial actual radar texture not visible");
    let old=0, transitions=0, badPixels=0, samples=0;
    for(let cycle=0;cycle<2;cycle++){
      for(let i=1;i<=7;i++){
        const next=i%7, nextColor=expected[next];
        const remove=scene.postRender.addEventListener(()=>{
          const value=pixel();samples++;
          if(value!==old&&value!==nextColor)badPixels++;
        });
        let gateCalls=0;
        const ok=await api.replace(new Cesium.ImageryLayer(providers[next]),{
          decodedSingleTile:true,cacheEligible:true,timeoutMs:10000,
          beforeReveal:()=>{
            const candidate=Array.from({length:viewer.imageryLayers.length},(_,j)=>viewer.imageryLayers.get(j))
              .find(layer=>layer.imageryProvider===providers[next]);
            if(!candidate||!primaryRadarTextureReady(scene,candidate))throw Error("Reveal without actual texture");
            gateCalls++;
          }
        });
        if(!ok||gateCalls!==1)throw Error("Failed texture handover "+next);
        await frame();await frame();
        if(pixel()!==nextColor)throw Error("Wrong visible radar colour after swap "+next);
        remove();old=nextColor;transitions++;
        if(viewer.imageryLayers.length>7)throw Error("Radar cache exceeded existing bound");
      }
    }
    viewer.destroy();
    return {transitions,badPixels,samples,version:Cesium.VERSION};
  });
  assert.equal(results.transitions,14);
  assert.equal(results.badPixels,0,JSON.stringify(results));
  assert(results.samples>=28);
  console.log("PASS actual Cesium WebGL seven-frame handover and pixel continuity:",results);
}finally{
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
}
