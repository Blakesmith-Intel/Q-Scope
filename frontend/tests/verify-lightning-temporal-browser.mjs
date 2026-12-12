import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname} from "node:path";
import {chromium} from "playwright";
const root=process.cwd(),types={".js":"text/javascript",".json":"application/json",".css":"text/css",".wasm":"application/wasm",".png":"image/png"};
const server=createServer(async(req,res)=>{
  try{
    const path=new URL(req.url,"http://localhost").pathname;
    if(path==="/"){res.setHeader("Content-Type","text/html");res.end('<!doctype html><style>html,body,#map{width:100%;height:100%;margin:0}</style><div id="map"></div><input id="enabled" type="checkbox"><input id="opacity" type="range" min="0" max="100" value="100"><span id="status"></span><div id="observedLightningLegend"><span data-lightning-age="0">×</span><span data-lightning-age="1">×</span><span data-lightning-age="2">×</span></div><script>window.CESIUM_BASE_URL="/node_modules/cesium/Build/Cesium/"</script><script src="/node_modules/cesium/Build/Cesium/Cesium.js"></script>');return;}
    const file=resolve(root,"."+path);if(!file.startsWith(root+"/"))throw Error("path");
    res.setHeader("Content-Type",types[extname(file)]||"application/octet-stream");res.end(await readFile(file));
  }catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
let browser;
try{
  browser=await chromium.launch({args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
  const page=await browser.newPage({viewport:{width:900,height:700},deviceScaleFactor:1});
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  const minute=60000,bin=10*minute,t=Math.floor(Date.now()/bin)*bin-bin;
  const stamp=ms=>new Date(ms).toISOString();
  const names=[t-2*bin,t-bin,t].map(ms=>"wztsli:lightning_en_"+stamp(ms).replace(/[-:T]/g,"").slice(0,12));
  const events=[[-25,151.85,-27.5,"GS",-5],[-15,151.95,-27.5,"C.",3],[-5,152.05,-27.5,"GS",8],[2,152.15,-27.5,"C.",4]].map(([delta,lon,lat,type,amplitude],i)=>({id:String(i),geometry:{type:"Point",coordinates:[lon,lat]},properties:{timestamp:stamp(t+delta*minute),type,amplitude}}));
  const requests=[];
  await page.route("https://geo.weatherzone.com.au/external-essential/**",async route=>{
    const p=new URL(route.request().url()).searchParams;requests.push(p.toString());
    if(p.get("request")==="GetCapabilities"){
      return route.fulfill({status:200,contentType:"text/xml",headers:{"Access-Control-Allow-Origin":"*"},body:"<WMS_Capabilities><Capability><Layer>"+names.map(n=>"<Layer><Name>"+n+"</Name></Layer>").join("")+"</Layer></Capability></WMS_Capabilities>"});
    }
    const [a,b]=p.get("CQL_FILTER").split(" DURING ")[1].split("/").map(Date.parse);
    const fs=events.filter(f=>{const ms=Date.parse(f.properties.timestamp);return ms>=a&&ms<=b;});
    return route.fulfill({status:200,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify({numberMatched:fs.length,features:fs})});
  });
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.waitForFunction(()=>window.Cesium?.Viewer);
  await page.evaluate(async ({t})=>{
    const {mountObservedLightning}=await import("/frontend/src/observed-lightning-vector-v1.js");
    const viewer=new Cesium.Viewer("map",{baseLayer:false,terrainProvider:new Cesium.EllipsoidTerrainProvider(),animation:false,timeline:false,geocoder:false,homeButton:false,sceneModePicker:false,baseLayerPicker:false,navigationHelpButton:false,fullscreenButton:false,infoBox:false,selectionIndicator:false,skyBox:false,skyAtmosphere:false});
    viewer.scene.globe.baseColor=Cesium.Color.fromCssColorString('#e9e8e1');viewer.scene.globe.enableLighting=false;viewer.scene.fog.enabled=false;
    viewer.camera.setView({destination:Cesium.Cartesian3.fromDegrees(152,-27.5,250000)});
    const frames=[0,5,10].map(n=>({observedUtc:new Date(t+n*60000).toISOString()}));
    const $=id=>document.getElementById(id);
    const ctrl=mountObservedLightning({viewer,scene:viewer.scene,Cesium,getFrame:()=>frames[0],getFrames:()=>frames,enabledInput:$("enabled"),opacityInput:$("opacity"),statusElement:$("status")});
    const getCollection=()=>{for(let i=0;i<viewer.scene.primitives.length;i++){const p=viewer.scene.primitives.get(i);if(p instanceof Cesium.BillboardCollection)return p;}};
    window.test={viewer,ctrl,frames,getCollection};
    // Capture the actual 60-second refresh callback so regression does not need a real-time sleep.
    // Fix source age independently of the wall-clock ten-minute boundary.
    const realNow=Date.now.bind(Date),clockOffset=t+11*60000-realNow();
    Date.now=()=>realNow()+clockOffset;
    const nativeInterval=window.setInterval;
    window.setInterval=(fn,ms,...args)=>{
      if(ms===60000)test.refreshTick=fn;
      return nativeInterval(fn,ms,...args);
    };
    const nativeFetch=window.fetch.bind(window);test.cacheModes=[];
    window.fetch=(url,opts)=>{
      if(String(url).startsWith("https://geo.weatherzone.com.au/"))test.cacheModes.push(opts?.cache);
      return nativeFetch(url,opts);
    };
    $("enabled").checked=true;$("enabled").dispatchEvent(new Event("change"));
    window.setInterval=nativeInterval;
  },{t});
  await page.waitForFunction(()=>document.getElementById("status").textContent.includes("3 observations"),{},{timeout:30000});
  const read=()=>page.evaluate(()=>{
    const c=test.getCollection();
    return {size:c.length,shown:Array.from({length:c.length},(_,i)=>c.get(i)).filter(b=>b.show).map(b=>({width:b.width,height:b.height,color:b.color.toCssHexString(),position:Cesium.Cartographic.fromCartesian(b.position).longitude*180/Math.PI})).sort((a,b)=>a.position-b.position),legend:document.querySelector("[data-lightning-age='0']").style.color};
  });
  let first=await read();assert.equal(first.size,3);assert.deepEqual(first.shown.map(b=>b.color),["#5b21b6","#9333ea","#474747"]);
  assert(first.shown.every(b=>b.width===7&&b.height===7));assert(Math.abs(first.shown[0].position-151.85)<1e-6);
  async function pixelSize(lon,dark){
    await page.waitForFunction(()=>test.viewer.scene.globe.tilesLoaded);
    await page.waitForTimeout(500);
    const pt=await page.evaluate(lon=>{const p=Cesium.SceneTransforms.worldToWindowCoordinates(test.viewer.scene,Cesium.Cartesian3.fromDegrees(lon,-27.5));return [p.x,p.y];},lon);
    const png=(await page.screenshot()).toString("base64");
    return page.evaluate(async({png,pt,dark})=>{
      const im=new Image();im.src="data:image/png;base64,"+png;await im.decode();
      const c=document.createElement("canvas");c.width=im.width;c.height=im.height;const g=c.getContext("2d");g.drawImage(im,0,0);
      const data=g.getImageData(Math.round(pt[0])-8,Math.round(pt[1])-8,17,17).data;
      const hits=[];
      for(let i=0;i<289;i++){const [r,g,b]=data.slice(4*i,4*i+3);const lo=Math.min(r,g,b),hi=Math.max(r,g,b);
        if(hi-lo<35&&(dark?hi<160:lo>180))hits.push([i%17,Math.floor(i/17)]);
      }
      if(!hits.length)return null;
      return [Math.max(...hits.map(p=>p[0]))-Math.min(...hits.map(p=>p[0]))+1,Math.max(...hits.map(p=>p[1]))-Math.min(...hits.map(p=>p[1]))+1];
    },{png,pt,dark});
  }
  const streetPixels=await pixelSize(152.05,true);
  assert(streetPixels&&streetPixels.every(v=>v>=2&&v<=9),"Street marker must actually render at compact size: "+streetPixels);
  const before=requests.length;
  await page.evaluate(()=>{test.original=test.getCollection();test.ctrl.beforeRadarReveal(test.frames[1]);test.ctrl.onRadarFrame(test.frames[1]);});
  let second=await read();assert.equal(second.size,4);assert.deepEqual(second.shown.map(b=>b.color),["#5b21b6","#9333ea","#474747"]);
  assert.equal(second.shown[0].position.toFixed(2),"151.95");
  await page.evaluate(()=>{test.ctrl.setBasemap("qld-imagery");test.viewer.scene.globe.baseColor=Cesium.Color.DARKGREEN;test.viewer.camera.setView({destination:Cesium.Cartesian3.fromDegrees(152,-27.5,60000)});});
  await page.waitForTimeout(500);
  let sat=await read();assert.deepEqual(sat.shown.map(b=>b.color),["#7959dc","#c084fc","#ffffff"]);
  assert(sat.shown.every(b=>b.width===7&&b.height===7));
  const satellitePixels=await pixelSize(152.15,false);
  assert(satellitePixels&&satellitePixels.every(v=>v>=2&&v<=9),"Satellite marker must actually render at compact size: "+satellitePixels);
  await page.evaluate(()=>{test.ctrl.beforeRadarReveal(test.frames[0]);test.ctrl.onRadarFrame(test.frames[0]);});
  assert.equal((await read()).size,4);assert(await page.evaluate(()=>test.getCollection()===test.original));assert.equal(requests.length,before);
  // Same page, same radar window: late source observations must appear on the
  // periodic refresh, including one in the newest dated edition.
  events.push({id:"late-archive",geometry:{type:"Point",coordinates:[152.25,-27.5]},properties:{timestamp:stamp(t-3*minute),type:"C.",amplitude:2}});
  events.push({id:"late-live",geometry:{type:"Point",coordinates:[152.35,-27.5]},properties:{timestamp:stamp(t+8*minute),type:"GS",amplitude:-2}});
  const priorCatalogue=requests.filter(q=>new URLSearchParams(q).get("request")==="GetCapabilities").length;
  await page.evaluate(()=>{
    const originalNow=Date.now.bind(Date);
    Date.now=()=>originalNow()+61000;
    test.ctrl.beforeRadarReveal(test.frames[1]);test.ctrl.onRadarFrame(test.frames[1]);
    test.refreshTick();
  });
  await page.waitForFunction(()=>document.getElementById("status").textContent.includes("4 observations"),{},{timeout:30000});
  assert.equal(requests.filter(q=>new URLSearchParams(q).get("request")==="GetCapabilities").length,priorCatalogue+1);
  assert((await read()).shown.some(b=>Math.abs(b.position-152.25)<1e-6));
  const afterRefresh=requests.length;
  await page.evaluate(()=>{test.ctrl.beforeRadarReveal(test.frames[2]);test.ctrl.onRadarFrame(test.frames[2]);});
  await page.waitForFunction(()=>document.getElementById("status").textContent.includes("5 observations"));
  assert((await read()).shown.some(b=>Math.abs(b.position-152.35)<1e-6));
  assert.equal(requests.length,afterRefresh);
  assert(await page.evaluate(()=>test.cacheModes.length>0&&test.cacheModes.every(x=>x==="no-store")));
  assert.deepEqual(errors,[]);
  await page.evaluate(()=>{test.ctrl.dispose();test.viewer.destroy();});
  console.log("PASS actual Cesium fixed-size billboard collection, correct source coordinates, expiry, palette switching and no playback network requests");
}finally{await browser?.close();await new Promise(r=>server.close(r));}
