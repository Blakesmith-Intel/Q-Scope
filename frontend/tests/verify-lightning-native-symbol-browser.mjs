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
    const x=c.getContext("2d");x.fillStyle="#fff";x.fillRect(125,127,6,2);x.fillRect(127,125,2,6);x.strokeStyle="#000";x.lineWidth=2;x.strokeRect(90,90,6,6);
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
  const bboxSpan=p=>{const b=p.bbox.split(",").map(Number);return Math.abs(b[2]-b[0]);};
  const wideTarget=Math.min(...calls[0].map(bboxSpan))/2;
  for(let i=0;i<300&&!calls[1].some(p=>bboxSpan(p)<wideTarget);i++)await new Promise(r=>setTimeout(r,100));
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
  // Use a fresh document and WebGL context for the production playback test.
  await page.reload();
  await page.waitForFunction(()=>window.Cesium?.Viewer);
  // Exercise the actual production mount, not a mock provider object.
  const names=[0,10,20,30].map(m=>"wztsli:lightning_en_2026121214"+String(m).padStart(2,"0"));
  const xml='<WMS_Capabilities xmlns="http://www.opengis.net/wms"><Capability>'+names.map(n=>'<Layer><Name>'+n+'</Name></Layer>').join("")+'</Capability></WMS_Capabilities>';
  await page.unroute("https://geo.weatherzone.com.au/external-essential/wms?**");
  const classified=Buffer.from(await page.evaluate(()=>{
    const c=document.createElement("canvas");c.width=c.height=256;
    const g=c.getContext("2d");
    for(let y=24;y<256;y+=48)for(let x=24;x<256;x+=48){
      g.fillStyle="#000";g.fillRect(x-3,y-1,6,2);g.fillRect(x-1,y-3,2,6);
      g.strokeStyle="#fff";g.lineWidth=1;g.strokeRect(x+9.5,y+9.5,5,5);
    }
    return c.toDataURL("image/png").split(",")[1];
  }),"base64");
  let imageRequests=0;
  await page.route("https://geo.weatherzone.com.au/external-essential/wms?**",async route=>{
    const p=new URL(route.request().url()).searchParams;
    if((p.get("request")||"").toLowerCase()==="getcapabilities"){
      await route.fulfill({status:200,contentType:"text/xml",headers:{"Access-Control-Allow-Origin":"*"},body:xml});return;
    }
    imageRequests++;
    assert.equal(p.get("styles"),"lightning_white,lightning_black");
    assert.equal(p.get("cql_filter"),"type = 'C.';type = 'GS'");
    await route.fulfill({status:200,contentType:"image/png",headers:{"Access-Control-Allow-Origin":"*"},body:classified});
  });
  const result=await page.evaluate(async()=>{
    const {mountObservedLightning}=await import("/frontend/src/observed-lightning-cesium-v1.js");
    const {primaryRadarTextureReady}=await import("/frontend/src/radar-imagery-handover-v1.js");
    const viewer=new Cesium.Viewer("map",{baseLayer:false,terrainProvider:new Cesium.EllipsoidTerrainProvider(),animation:false,timeline:false,geocoder:false,homeButton:false,sceneModePicker:false,baseLayerPicker:false,navigationHelpButton:false,fullscreenButton:false,infoBox:false,selectionIndicator:false,skyBox:false,skyAtmosphere:false,contextOptions:{webgl:{preserveDrawingBuffer:true}}});
    const scene=viewer.scene;
    for(const el of document.querySelectorAll(".cesium-viewer,.cesium-viewer-cesiumWidgetContainer,.cesium-widget,.cesium-widget canvas")){el.style.width="100%";el.style.height="100%";el.style.display="block";}
    viewer.resize();
    scene.globe.baseColor=Cesium.Color.DARKGREEN;scene.globe.enableLighting=false;scene.fog.enabled=false;
    viewer.camera.setView({destination:Cesium.Cartesian3.fromDegrees(152,-27.5,800000)});
    const input=document.createElement("input");input.type="checkbox";
    const opacity=document.createElement("input");opacity.type="range";opacity.min=0;opacity.max=100;opacity.value=100;
    const status=document.createElement("div");
    const frames=Array.from({length:7},(_,i)=>({observedUtc:new Date(Date.UTC(2026,11,12,14,i*5)).toISOString()}));
    let current=frames[0];
    const api=mountObservedLightning({viewer,scene,Cesium,getFrame:()=>current,getFrames:()=>frames,enabledInput:input,opacityInput:opacity,statusElement:status});
    input.checked=true;input.dispatchEvent(new Event("change"));
    const frame=()=>new Promise(resolve=>{const off=scene.postRender.addEventListener(()=>{off();resolve();});scene.requestRender();});
    const layers=()=>Array.from({length:viewer.imageryLayers.length},(_,i)=>viewer.imageryLayers.get(i));
    const until=performance.now()+30000;
    while(performance.now()<until){
      if(layers().length===4&&layers().every(l=>primaryRadarTextureReady(scene,l))&&layers().filter(l=>l.alpha>0.000001).length===1)break;
      await frame();
    }
    if(layers().length!==4||!layers().every(l=>primaryRadarTextureReady(scene,l))||layers().filter(l=>l.alpha>0.000001).length!==1)
      throw Error("Four actual texture-ready retained layers were not prepared: "+JSON.stringify({layers:layers().length,status:status.textContent,ready:layers().map(l=>primaryRadarTextureReady(scene,l))}));
    await frame();await frame();
    const original=layers();
    if(scene.context._gl.drawingBufferWidth<800||scene.context._gl.drawingBufferHeight<600)throw Error("Unexpected browser drawing buffer dimensions");
    const sample=()=>{
      const gl=scene.context._gl,w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
      // Read the presented default framebuffer synchronously during postRender.
      const a=scene.context.readPixels({x:0,y:0,width:w,height:h});
      let purple=0,white=0;
      for(let i=0;i<a.length;i+=4){const r=a[i],g=a[i+1],b=a[i+2];
        if(r>150&&b>140&&g<r*.68&&b>g*1.4)purple++;
        if(r>215&&g>215&&b>215)white++;
      }
      return {purple,white};
    };
    let samples=0,minPurple=Infinity,minWhite=Infinity;
    for(let cycle=0;cycle<2;cycle++)for(const next of frames){
      api.beforeRadarReveal(next);current=next;api.onRadarFrame(next);
      const p=await new Promise((resolve,reject)=>{
        const off=scene.postRender.addEventListener(()=>{off();try{resolve(sample());}catch(error){reject(error);}});
        scene.requestRender();
      });
      const active=layers().filter(l=>l.alpha>0.000001);
      const edition="wztsli:lightning_en_2026121214"+String(Math.floor(Number(next.observedUtc.slice(14,16))/10)*10).padStart(2,"0");
      if(active.length!==1||!active[0].imageryProvider.layers.split(",").includes(edition))throw Error("Missing or mismatched active edition "+edition);
      if(layers().length!==4||!original.every(l=>layers().includes(l)))throw Error("Texture cache churn");
      samples++;minPurple=Math.min(minPurple,p.purple);minWhite=Math.min(minWhite,p.white);
      if(!p.purple||!p.white){
        const layer=active[0],provider=layer.imageryProvider;
        const tile=provider.tilingScheme.positionToTileXY(Cesium.Cartographic.fromDegrees(152,-27.5),6);
        const image=await provider.requestImage(tile.x,tile.y,6);
        const rgba=image.getContext("2d").getImageData(0,0,image.width,image.height).data;
        let sourcePurple=0,sourceWhite=0;
        for(let i=0;i<rgba.length;i+=4){if(rgba[i+3]>128&&rgba[i]>150&&rgba[i+2]>140&&rgba[i+1]<rgba[i]*.68)sourcePurple++;if(rgba[i+3]>128&&rgba[i]>215&&rgba[i+1]>215&&rgba[i+2]>215)sourceWhite++;}
        const diagnostic=await new Promise(resolve=>{
          const off=scene.postRender.addEventListener(()=>{
            off();
            const gl=scene.context._gl,w=gl.drawingBufferWidth,h=gl.drawingBufferHeight;
            const a=scene.context.readPixels({x:0,y:0,width:w,height:h});
            const hist={};let maxR=0,maxG=0,maxB=0;
            for(let i=0;i<a.length;i+=4){const k=[a[i],a[i+1],a[i+2],a[i+3]].join(",");hist[k]=(hist[k]||0)+1;maxR=Math.max(maxR,a[i]);maxG=Math.max(maxG,a[i+1]);maxB=Math.max(maxB,a[i+2]);}
            resolve({w,h,maxR,maxG,maxB,top:Object.entries(hist).sort((a,b)=>b[1]-a[1]).slice(0,12),hdr:scene.highDynamicRange,alpha:layer.alpha,show:layer.show,ready:primaryRadarTextureReady(scene,layer),later:sample()});
          });scene.requestRender();
        });
        throw Error("Missing classified symbol pixels "+JSON.stringify({p,sourcePurple,sourceWhite,diagnostic}));
      }
    }
    input.checked=false;input.dispatchEvent(new Event("change"));
    if(layers().length!==0)throw Error("Disabling retained imagery did not remove all four layers");
    api.dispose();viewer.destroy();
    return {samples,minPurple,minWhite};
  });
  assert.equal(result.samples,14);
  console.log("PASS actual Cesium classified pixel continuity and retained texture reuse",result,{imageRequests});

}finally{await browser?.close();await new Promise(r=>server.close(r));}
