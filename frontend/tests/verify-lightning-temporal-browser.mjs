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
    const offset=Number(p.get("startIndex")||0),count=Number(p.get("count")||2000);
    return route.fulfill({status:200,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:JSON.stringify({numberMatched:fs.length,features:fs.slice(offset,offset+count)})});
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
    const collections=[];
    for(let i=0;i<test.viewer.scene.primitives.length;i++){const p=test.viewer.scene.primitives.get(i);if(p instanceof Cesium.BillboardCollection)collections.push(p);}
    return {size:collections.reduce((n,c)=>n+c.length,0),shown:collections.filter(c=>c.show).flatMap(c=>Array.from({length:c.length},(_,i)=>c.get(i))).filter(b=>b.show).map(b=>({width:b.width,height:b.height,color:b.color.toCssHexString(),position:Cesium.Cartographic.fromCartesian(b.position).longitude*180/Math.PI})).sort((a,b)=>a.position-b.position),legend:document.querySelector("[data-lightning-age='0']").style.color};
  });
  let first=await read();assert.equal(first.size,4);assert.deepEqual(first.shown.map(b=>b.color),["#5b21b6","#9333ea","#474747"]);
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
  await page.waitForFunction(()=>document.getElementById("status").textContent.includes("3 observations"));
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
  // Stress the actual renderer, not merely the WFS parser. Distribute a full
  // 100,000-record snapshot over the 40-minute fixture and two QLD clusters.
  // The active frame contains 75,000 observations, of which about half are
  // initially in view. All source data must remain available on camera movement.
  events.length=0;
  for(let i=0;i<100000;i++){
    const near=i%2===0,lon=(near?152:146)+(i%97)*.0005,lat=(near?-27.5:-21)+(i%89)*.0005;
    events.push({id:"stress-"+i,geometry:{type:"Point",coordinates:[lon,lat]},properties:{timestamp:stamp(t-30*minute+i*24+1),type:i%3===0?"GS":"C.",amplitude:i%3===0?-5:3}});
  }
  await page.evaluate(()=>{
    const $=id=>document.getElementById(id);
    $("enabled").checked=false;$("enabled").dispatchEvent(new Event("change"));
    test.viewer.camera.setView({destination:Cesium.Cartesian3.fromDegrees(152,-27.5,150000)});
    test.viewer.camera.moveEnd.raiseEvent();
    test.heartbeat={ticks:0,maxGap:0,last:performance.now()};
    test.heartbeatTimer=setInterval(()=>{const now=performance.now();test.heartbeat.maxGap=Math.max(test.heartbeat.maxGap,now-test.heartbeat.last);test.heartbeat.last=now;test.heartbeat.ticks++;},50);
    // The regular refresh is already covered above. Prevent a periodic network
    // tick from contaminating this camera-only stress assertion.
    const nativeInterval=window.setInterval;
    window.setInterval=(fn,ms,...args)=>ms===60000?0:nativeInterval(fn,ms,...args);
    $("enabled").checked=true;$("enabled").dispatchEvent(new Event("change"));
    window.setInterval=nativeInterval;
    test.playbackTicks=0;test.renderingTicks=0;test.progressSeen=false;
    test.playbackTimer=setInterval(()=>{
      const status=document.getElementById("status").textContent;
      const progress=/Lightning rendering · (\d+) \/ (\d+) in view/.exec(status);
      if(progress){test.renderingTicks++;if(Number(progress[1])>0)test.progressSeen=true;}
      const f=test.frames[test.playbackTicks++%test.frames.length];
      test.ctrl.beforeRadarReveal(f);test.ctrl.onRadarFrame(f);
    },180);
  });
  // The production failure was endless cancellation at each frame handover.
  // Require the full viewport to become ready WHILE measured playback continues.
  await page.waitForFunction(()=>document.getElementById("status").textContent.includes("75000 observations")&&document.getElementById("status").textContent.includes("37500 in view")&&test.playbackTicks>=12&&test.renderingTicks>=2&&test.progressSeen,{},{timeout:180000});
  await page.evaluate(()=>{
    clearInterval(test.playbackTimer);
    test.ctrl.beforeRadarReveal(test.frames[2]);test.ctrl.onRadarFrame(test.frames[2]);
  });
  const countVisible=()=>page.evaluate(()=>{
    let shown=0,groups=0;
    for(let i=0;i<test.viewer.scene.primitives.length;i++){
      const p=test.viewer.scene.primitives.get(i);
      if(p instanceof Cesium.BillboardCollection){groups++;assertChunk(p.length);if(p.show)for(let j=0;j<p.length;j++)if(p.get(j).show)shown++;}
    }
    function assertChunk(n){if(n>512)throw Error("oversized billboard collection: "+n);}
    return {shown,groups,heartbeat:test.heartbeat};
  });
  const narrow=await countVisible();assert.equal(narrow.shown,37500);assert(narrow.groups>1);
  const stressRequests=requests.length;
  await page.setViewportSize({width:430,height:932});
  await page.evaluate(()=>{
    test.viewer.camera.setView({destination:Cesium.Cartesian3.fromDegrees(149,-24,3000000)});
    test.viewer.camera.moveEnd.raiseEvent();
  });
  await page.waitForFunction(()=>{const s=document.getElementById("status").textContent;return s.includes("75000 observations")&&!s.includes("in view");},{},{timeout:180000});
  const broad=await countVisible();assert.equal(broad.shown,75000);
  const identities=await page.evaluate(()=>{
    const groups=()=>Array.from({length:test.viewer.scene.primitives.length},(_,i)=>test.viewer.scene.primitives.get(i)).filter(p=>p instanceof Cesium.BillboardCollection);
    test.preparedGroups=groups();
    return test.preparedGroups.length;
  });
  for(let i=0;i<12;i++){
    await page.evaluate(i=>{
      const f=test.frames[i%test.frames.length];
      test.ctrl.beforeRadarReveal(f);test.ctrl.onRadarFrame(f);
      const groups=Array.from({length:test.viewer.scene.primitives.length},(_,i)=>test.viewer.scene.primitives.get(i)).filter(p=>p instanceof Cesium.BillboardCollection);
      if(groups.length!==test.preparedGroups.length||groups.some((g,j)=>g!==test.preparedGroups[j]))throw Error("playback rebuilt the prepared marker cache");
      const s=document.getElementById("status").textContent;
      if(!s.includes("75000 observations")||s.includes("rendering"))throw Error("playback restarted construction: "+s);
    },i);
    assert.equal((await countVisible()).shown,75000);
    await page.waitForTimeout(180);
  }
  assert(identities>1);
  assert(broad.heartbeat.ticks>10,"browser heartbeat must run during marker construction");
  assert(broad.heartbeat.maxGap<2000,"browser main-thread heartbeat stalled: "+broad.heartbeat.maxGap);
  assert.equal(requests.length,stressRequests,"panning/zooming must reuse the complete snapshot");
  await page.evaluate(()=>clearInterval(test.heartbeatTimer));
  assert.deepEqual(errors,[]);
  await page.evaluate(()=>{test.ctrl.dispose();test.viewer.destroy();});
  console.log("PASS 100,000-record snapshot, 75,000 active markers, viewport culling, continuous measured playback during preparation, reusable marker cohorts, mobile-size viewport, heartbeat and cache-only camera movement",broad.heartbeat);
  console.log("PASS actual Cesium fixed-size billboard collection, correct source coordinates, expiry, palette switching and no playback network requests");
}finally{await browser?.close();await new Promise(r=>server.close(r));}
