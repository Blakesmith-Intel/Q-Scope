// Browser test: real Cesium tiled WMS, deterministic synthetic provider
// response. No live strike queries or modifications to radar.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname} from "node:path";
import {chromium} from "playwright";
const root=process.cwd(),types={".js":"text/javascript",".json":"application/json",".css":"text/css",".wasm":"application/wasm",".png":"image/png"};
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,"http://localhost").pathname;
    if(path==="/"){res.setHeader("Content-Type","text/html");res.end('<!doctype html><style>html,body,#map{width:100%;height:100%;margin:0}</style><div id="map"></div><script>window.CESIUM_BASE_URL="/node_modules/cesium/Build/Cesium/"</script><script src="/node_modules/cesium/Build/Cesium/Cesium.js"></script>');return;}
    const file=resolve(root,"."+path);if(!file.startsWith(root+"/"))throw Error("path");
    res.setHeader("Content-Type",types[extname(file)]||"application/octet-stream");res.end(await readFile(file));
  }catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
let browser;
try{
  browser=await chromium.launch({args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page=await browser.newPage({viewport:{width:900,height:700},deviceScaleFactor:1});
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.waitForFunction(()=>window.Cesium?.Viewer);
  const png=Buffer.from(await page.evaluate(()=>{
    const c=document.createElement("canvas");c.width=c.height=256;
    const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(125,127,6,2);x.fillRect(127,125,2,6);
    return c.toDataURL("image/png").split(",")[1];
  }),"base64");
  let stage=0;const calls=[[],[]];
  await page.route("https://geo.weatherzone.com.au/external-essential/wms?**",async route=>{
    const params=new URL(route.request().url()).searchParams;
    calls[stage].push(Object.fromEntries(params));
    await route.fulfill({status:200,contentType:"image/png",headers:{"Access-Control-Allow-Origin":"*"},body:png});
  });
  await page.evaluate(async()=>{
    const {createLightningProvider}=await import("/frontend/src/observed-lightning-cesium-v1.js");
    const viewer=new Cesium.Viewer("map",{baseLayer:false,terrainProvider:new Cesium.EllipsoidTerrainProvider(),animation:false,timeline:false,geocoder:false,homeButton:false,sceneModePicker:false,baseLayerPicker:false,navigationHelpButton:false,fullscreenButton:false,infoBox:false,selectionIndicator:false,skyBox:false,skyAtmosphere:false});
    viewer.scene.globe.baseColor=Cesium.Color.DARKGREEN;viewer.scene.globe.enableLighting=false;viewer.scene.fog.enabled=false;
    viewer.imageryLayers.add(new Cesium.ImageryLayer(createLightningProvider({name:"wztsli:lightning_en_202612121340"},Cesium)));
    window.testViewer=viewer;
    viewer.camera.setView({destination:Cesium.Cartesian3.fromDegrees(152,-27.5,800000)});
  });
  await page.waitForFunction(()=>window.testViewer?.scene.globe.tilesLoaded,{},{timeout:30000});
  assert(calls[0].length>0,"no wide-view WMS requests");
  stage=1;
  await page.evaluate(()=>window.testViewer.camera.setView({destination:Cesium.Cartesian3.fromDegrees(152,-27.5,60000)}));
  await page.waitForFunction(()=>window.testViewer?.scene.globe.tilesLoaded,{},{timeout:30000});
  // Await at least one higher-detail request (the first tilesLoaded check can
  // precede Cesium's next render after camera movement).
  for(let i=0;i<50&&!calls[1].length;i++)await new Promise(r=>setTimeout(r,100));
  assert(calls[1].length>0,"no close-view WMS requests");
  const span=p=>{const b=p.bbox.split(",").map(Number);return Math.abs(b[2]-b[0]);};
  for(const p of calls.flat()){
    assert.equal(p.width,"256");assert.equal(p.height,"256");
    assert.equal(p.styles,"lightning_white,lightning_black");assert.equal(p.layers,"wztsli:lightning_en_202612121340,wztsli:lightning_en_202612121340");
    assert.equal(p.cql_filter,"type = 'C.';type = 'GS'");
    assert.equal(p.srs,"EPSG:4326");assert.equal(p.transparent,"true");
    assert(Number.isFinite(span(p))&&span(p)>0);
  }
  const wide=Math.min(...calls[0].map(span)),close=Math.min(...calls[1].map(span));
  assert(close<wide/2,"zoom must request tighter native tile bounds");
  console.log("PASS actual Cesium WebGL WMS zoom-dependent request extents",{wide,close,wideRequests:calls[0].length,closeRequests:calls[1].length});
  await page.evaluate(()=>window.testViewer.destroy());
}finally{await browser?.close();await new Promise(r=>server.close(r));}
