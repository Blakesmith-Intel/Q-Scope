// Real packaged dashboard and real Cesium cyclone renderer, with active BoM
// original data in a loopback-only ephemeral file. No screenshots or source
// payloads uploaded. The independent warning index is replayed from confirmed
// catalogue identities because CI HTTPS index transport is blocked.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname} from "node:path";
import {chromium} from "playwright";
import {relayCycloneMetEye} from "../relay/qscope-cyclone-meteye-v1.js";
import {execFile} from "node:child_process";
import {promisify} from "node:util";
// Use the direct HTTPS client already proven by the source audit in CI.
// Only the transport is injected; real BoM bytes and original headers feed
// the exact production relay validation and real browser composition.
const fetchMetEyeInCI=async url=>{
 const {stdout}=await promisify(execFile)("python3",["-c",`
import urllib.request,sys,base64,json
with urllib.request.urlopen(urllib.request.Request(sys.argv[1],headers={"Accept":"image/png"}),timeout=12) as r:
 print(json.dumps({"status":r.status,"url":r.geturl(),"headers":dict(r.headers),"body":base64.b64encode(r.read(2000001)).decode()}))
`,url],{maxBuffer:3_000_000,timeout:15000});
 const parsed=JSON.parse(stdout);
 if(parsed.url!==url)throw Error("Unexpected BoM redirect");
 return new Response(Buffer.from(parsed.body,"base64"),{status:parsed.status,headers:parsed.headers});
};
const root=process.cwd(),raw=await readFile(process.argv[2]),snapshot=JSON.parse(raw);
const published=Boolean(snapshot.publishedTracks?.length);
assert(snapshot.advices.length&&(snapshot.products.length||published));
const types={".js":"text/javascript",".json":"application/json",".css":"text/css",".html":"text/html",".wasm":"application/wasm",".png":"image/png",".svg":"image/svg+xml"};
const server=createServer(async(req,res)=>{
 try{
  const p=new URL(req.url,"http://localhost").pathname;
  if(p==="/_site/internal/cyclones.json"){res.setHeader("Content-Type","application/json");res.end(raw);return;}
  if(p==="/_site/cyclone-harness.html"){
   res.setHeader("Content-Type","text/html");
   res.end('<!doctype html><link rel="stylesheet" href="/node_modules/cesium/Build/Cesium/Widgets/widgets.css"><style>body{display:grid;grid-template-columns:320px 1fr;height:100vh;margin:0}#mapPanel{position:relative;height:100vh;min-width:0}#cycloneForecastQaPanel{overflow:auto}</style><section id="cycloneForecastQaPanel"></section><div id="mapPanel"></div><script>window.CESIUM_BASE_URL="/node_modules/cesium/Build/Cesium/"</script><script src="/node_modules/cesium/Build/Cesium/Cesium.js"></script>');
   return;
  }
  const f=resolve(root,"."+p);
  if(!f.startsWith(root+"/_site/")&&!f.startsWith(root+"/node_modules/cesium/Build/Cesium/"))throw Error("Not served");
  res.setHeader("Content-Type",types[extname(f)]||"application/octet-stream");res.end(await readFile(f));
 }catch{res.statusCode=404;res.end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const origin="http://127.0.0.1:"+server.address().port;
let browser;
try{
 browser=await chromium.launch({args:["--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
 const context=await browser.newContext({viewport:{width:1440,height:900},hasTouch:true});
 let index={status:"active",checkedUtc:new Date().toISOString(),headlines:snapshot.advices.map(a=>({headline:"Tropical Cyclone Advice",url:a.adviceUrl})),trackMaps:snapshot.advices.map(a=>({headline:"Tropical Cyclone Forecast Track Map – Qld",url:a.trackMapUrl}))};
 let sourceIndexUnavailable=false,sourceDetailUnavailable=false,metEyeUnavailable=false;
 await context.route("**/*",route=>{
  const url=route.request().url();
  if(url.startsWith(origin))return route.continue();
  // Full operational HTML uses its real pinned Cesium CDN bundle. Serve the
  // identical npm package from CI; the resize observer only acquires the
  // real existing Viewer, never replaces camera behaviour or event handlers.
  const cesiumCDN="https://unpkg.com/cesium@1.145.0/Build/Cesium/";
  if(url.startsWith(cesiumCDN))return (async()=>{
   const rel=new URL(url).pathname.split("/Build/Cesium/")[1],base=resolve(root,"node_modules/cesium/Build/Cesium");
   const file=resolve(base,rel);if(!file.startsWith(base+"/"))return route.abort();
   let bytes=await readFile(file);
   if(rel==="Cesium.js")bytes=Buffer.concat([bytes,Buffer.from(';(()=>{const p=Cesium.Viewer.prototype,resize=p.resize;p.resize=function(...args){window.__qscopeProductionTestViewer=this;return resize.apply(this,args);};})();')]);
   return route.fulfill({status:200,contentType:types[extname(file)]||"application/octet-stream",body:bytes,headers:{"Access-Control-Allow-Origin":"*"}});
  })();
  if(url.includes("/bom-cyclone-meteye-tile"))return (async()=>{
   if(metEyeUnavailable)return route.fulfill({status:503,contentType:"application/json",body:"{}"});
   // Actual current BoM source tiles through the exact candidate relay
   // function. No synthetic map imagery and no deployment.
   const response=await relayCycloneMetEye(new Request(url),"https://blakesmith-intel.github.io",()=>new Headers({"Access-Control-Allow-Origin":"*"}),{fetchImpl:fetchMetEyeInCI});
   if(!response.ok)console.log("METEYE_RELAY_DIAGNOSTIC",response.status,await response.clone().text());
   return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
  })();
  if(url.includes("/bom-cyclone-products"))return route.fulfill({status:sourceDetailUnavailable?503:200,contentType:"application/json",headers:{"Access-Control-Allow-Origin":"*"},body:raw});
  if(url.includes("/bom-official-warning-polygons"))return route.fulfill({status:sourceIndexUnavailable?503:200,contentType:"application/json",body:JSON.stringify({schema:"StormTrackerOfficialBoMWarningPolygonsV1",status:"no-verified-current-polygons",warnings:[],stormCells:[],products:{},cycloneWarnings:index})});
  if(url.includes("/bom-official-warning-editions"))return route.fulfill({status:sourceIndexUnavailable?503:200,contentType:"application/json",body:JSON.stringify({schema:"QScopeBoMWarningEditionsV1",cycloneWarnings:index,products:{},activeCodes:[]})});
  if(url.includes("www.bom.gov.au/fwo/IDQ65001.png"))return route.fulfill({status:200,contentType:"image/png",body:Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ncL8AAAAASUVORK5CYII=","base64")});
  // No unrelated external network, no production writes.
  return route.fulfill({status:503,contentType:"application/json",body:"{}"});
 });
 const board=await context.newPage(),errors=[];board.on("pageerror",e=>errors.push(e.message));
 await board.goto(origin+"/_site/dashboard.html");
 await board.waitForFunction(()=>document.querySelector("#cycloneRows .storm")?.textContent.includes("Intensity:"));
 const card=board.locator("#cycloneRows .storm");
 assert.equal(await card.count(),snapshot.advices.length);
 assert((await card.first().textContent()).includes("Next advice:"));
 assert.equal(await card.first().locator(":scope > a").count(),2);
 assert(await card.first().locator(":scope > a").first().isVisible());
 if(published){
  assert((await card.first().textContent()).includes("published fixes"));
  assert.equal(await card.first().locator(":scope > a").last().getAttribute("href"),snapshot.publishedTracks[0].trackMapUrl);
 }
 assert.equal(await board.locator(".panel").count(),8);
 assert.equal(await board.locator("#cycloneStatus .health").getAttribute("data-kind"),"ok");
 // Reload with warning-index failure: cyclone source must still independently populate.
 sourceIndexUnavailable=true;
 await board.reload();
 await board.waitForFunction(()=>document.querySelector("#cycloneRows .storm")?.textContent.includes("Intensity:"));
 assert.equal(await card.count(),snapshot.advices.length);
 sourceIndexUnavailable=false;
 // The original graphic is a direct official BoM image, not a proxy/recreated cone.
 if(await card.first().locator(".cyclone-official-graphic").count()){
  await card.first().locator(".cyclone-official-graphic summary").click();
  await board.waitForFunction(()=>document.querySelector(".cyclone-official-graphic img")?.src.includes("bom.gov.au/fwo/IDQ65001.png"));
 }
 assert(await card.first().locator(":scope > a").first().isVisible());
 await board.setViewportSize({width:390,height:844});
 assert(await card.first().isVisible());
 assert.deepEqual(errors,[],"Packaged wallboard JS failures");
 const map=await context.newPage(),mapErrors=[];map.on("pageerror",e=>mapErrors.push(e.message));
 await map.goto(origin+"/_site/cyclone-harness.html");
 await map.waitForFunction(()=>window.Cesium?.Viewer);
 await map.evaluate(v=>{window.expectedPublishedTrack=v;},published);
 await map.evaluate(async()=>{
  // Retain the exact PNG passed to Cesium before its GPU-oriented image
  // decoding. Cesium can return a vertically flipped ImageBitmap from
  // requestImage; that is not the geographic north-up source raster.
  window.cycloneSourceBlobs=new Map();
  const createObjectURL=URL.createObjectURL.bind(URL);
  URL.createObjectURL=blob=>{
   const url=createObjectURL(blob);
   if(blob instanceof Blob&&blob.type==="image/png")cycloneSourceBlobs.set(url,blob);
   return url;
  };
  const {createInternalCycloneLiveQA}=await import("/_site/src/internal-cyclone-live-qa-v1.js");
  const viewer=new Cesium.Viewer("mapPanel",{baseLayer:false,terrainProvider:new Cesium.EllipsoidTerrainProvider(),animation:false,timeline:false,geocoder:false,homeButton:false,sceneModePicker:false,baseLayerPicker:false,navigationHelpButton:false,fullscreenButton:false,infoBox:false,selectionIndicator:false,skyBox:false,skyAtmosphere:false});
  viewer.scene.globe.baseColor=Cesium.Color.DIMGRAY;
  const other=new Cesium.CustomDataSource("Unrelated layer");await viewer.dataSources.add(other);
  const ctrl=createInternalCycloneLiveQA({Cesium,viewer,cameraController:null});
  window.cycloneQA={viewer,ctrl,other};
  const toggle=document.getElementById("internalCycloneLiveToggle");
  toggle.checked=true;toggle.dispatchEvent(new Event("change"));
 });
 await map.waitForFunction(()=>document.querySelector("#internalCycloneSystems")?.textContent.includes("Intensity:"));
 const count=await map.evaluate(async()=>{
  const {viewer}=cycloneQA;
  const ds=viewer.dataSources.get(1);const entities=ds.entities.values;
  if(!entities.some(e=>e.name.includes("forecast_fix")))throw Error("No forecast fixes");
  if(!entities.some(e=>e.name.includes("forecast_fix")&&e.label?.text?.getValue()?.includes("AEST")))throw Error("No actual forecast date/time labels");
  if(!entities.some(e=>e.name.includes("observed_fix")&&e.label?.text?.getValue()?.includes("current")))throw Error("Missing highlighted observed position");
  if(window.expectedPublishedTrack){
   if(!entities.some(e=>e.name.includes("connected published forecast fixes")))throw Error("No published fix connector");
   if(entities.some(e=>e.name.includes("likely-tracks area")))throw Error("Forecast points were incorrectly drawn as an official cone");
   if(!entities.some(e=>e.polygon&&(e.name.includes("watch area")||e.name.includes("warning area"))))throw Error("Source original advice WKT missing");
  }else{
   if(!entities.some(e=>e.name.includes("likely-tracks area")))throw Error("No uncertainty areas");
   if(!entities.some(e=>e.name.includes("watch area")||e.name.includes("warning area")))throw Error("No official warning/watch polygons");
  }
  const targets=entities.filter(e=>e.position);
  if(!targets.length)throw Error("No tracked positions");
  // Explicit harness focus only, not a change to deployed camera logic.
  await viewer.zoomTo(targets);
  viewer.scene.render();
  return entities.length;
 });
 assert(count>0);
 assert.equal(await map.locator("#internalLiveCycloneMapStamp").isVisible(),true);
 assert(/Amber: BoM cyclone watch|Red area: BoM cyclone warning/.test(await map.locator("#internalLiveCycloneMapStamp").textContent()));
 if(published&&snapshot.publishedTracks.length===1){
  try{await map.waitForFunction(()=>document.getElementById("internalLiveCycloneMapStamp")?.textContent.includes("grey: BoM MetEye forecast range"),{},{timeout:30000});}
  catch(error){throw Error("Live MetEye overlay failed: "+await map.locator("#internalLiveCycloneMapStamp").getAttribute("data-met-eye"));}
  assert.equal(await map.evaluate(()=>cycloneQA.viewer.imageryLayers.length),1,"Actual source raster range mounted");
  assert(await map.evaluate(()=>{
   const {viewer}=cycloneQA,points=viewer.dataSources.getByName("Original BoM cyclone forecast · source verified")[0].entities.values.filter(e=>e.point&&e.label);
   return points.length>=2&&points.every(e=>e.show&&e.point.show?.getValue(viewer.clock.currentTime)!==false&&e.label.show?.getValue(viewer.clock.currentTime)===false);
  }),"MetEye original labels remain; duplicate Q-Scope labels must be hidden without hiding points");
  assert((await map.locator("#internalLiveCycloneMapStamp").textContent()).includes("BoM image labels: UTC"));
 }else{
  assert(await map.evaluate(()=>{
   const {viewer}=cycloneQA,points=viewer.dataSources.getByName("Original BoM cyclone forecast · source verified")[0].entities.values.filter(e=>e.point&&e.label);
   return points.length>=2&&points.every(e=>e.label.show?.getValue(viewer.clock.currentTime)===true&&!e.label.text.getValue(viewer.clock.currentTime).includes("\n"));
  }),"Native labels remain visible and single-line");
 }
 // Exercise actual screen picks on a filled area, not a direct JS callback.
 // Use geographic interior samples from the source geometry, then verify
 // Cesium's pick buffer before clicking the corresponding viewport pixel.
 const locate=async kind=>map.evaluate(kind=>{
  const {viewer}=cycloneQA,scene=viewer.scene,canvas=scene.canvas,rect=canvas.getBoundingClientRect();
  const owned=viewer.dataSources.get(1).entities;
  const targets=owned.values.filter(e=>kind==="fix"?e.name.includes("forecast_fix"):
    e.polygon&&(kind==="zone"?/watch area|warning area/.test(e.name):/likely-tracks area/.test(e.name)));
  // Focus the actual source geometry, rather than assuming that the
  // previous point-only zoom includes the entire warning area.
  const coords=targets.flatMap(e=>kind==="fix"?[e.position.getValue(viewer.clock.currentTime)]:
    e.polygon.hierarchy.getValue(viewer.clock.currentTime).positions);
  if(!coords.length)return null;
  const bounds=Cesium.Rectangle.fromCartesianArray(coords),margin=Cesium.Math.toRadians(.8);
  viewer.camera.setView({destination:new Cesium.Rectangle(bounds.west-margin,bounds.south-margin,bounds.east+margin,bounds.north+margin)});
  scene.render();
  const sample=[];
  for(const entity of targets){
   if(kind==="fix"){sample.push({p:entity.position.getValue(viewer.clock.currentTime),entity});continue;}
   const vertices=entity.polygon.hierarchy.getValue(viewer.clock.currentTime).positions.map(v=>Cesium.Cartographic.fromCartesian(v));
   const xs=vertices.map(v=>v.longitude),ys=vertices.map(v=>v.latitude);
   for(let iy=1;iy<16;iy++)for(let ix=1;ix<16;ix++){
    const x=Math.min(...xs)+(Math.max(...xs)-Math.min(...xs))*ix/16;
    const y=Math.min(...ys)+(Math.max(...ys)-Math.min(...ys))*iy/16;
    // Ray crossing rejects outside positions before GPU picking.
    let inside=false;
    for(let i=0,j=vertices.length-1;i<vertices.length;j=i++){
     if((ys[i]>y)!==(ys[j]>y)&&x<(xs[j]-xs[i])*(y-ys[i])/(ys[j]-ys[i])+xs[i])inside=!inside;
    }
    if(inside)sample.push({p:Cesium.Cartesian3.fromRadians(x,y),entity});
   }
  }
  if(kind!=="fix"){
   // Use a close-up, north-up camera over a geographic interior point.
   // Narrow coastal polygons and broad cones need different test zooms.
   // The operator still clicks an actual canvas pixel; no direct handler call.
   const fixes=owned.values.filter(v=>v.position).map(v=>v.position.getValue(viewer.clock.currentTime));
   const zones=owned.values.filter(v=>v.polygon&&/watch area|warning area/.test(v.name));
   const contains=(v,pos)=>{
    const h=v.polygon.hierarchy.getValue(viewer.clock.currentTime);
    const ringContains=points=>{
     const ring=points.map(p=>Cesium.Cartographic.fromCartesian(p));
     let inside=false;
     for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const a=ring[i],b=ring[j];
      if((a.latitude>pos.latitude)!==(b.latitude>pos.latitude)&&pos.longitude<(b.longitude-a.longitude)*(pos.latitude-a.latitude)/(b.latitude-a.latitude)+a.longitude)inside=!inside;
     }
     return inside;
    };
    return ringContains(h.positions)&&!(h.holes??[]).some(hole=>ringContains(hole.positions));
   };
   for(const {p,entity} of sample){
    const pos=Cesium.Cartographic.fromCartesian(p);
    if(!contains(entity,pos)||fixes.some(f=>Cesium.Cartesian3.distance(f,p)<8000))continue;
    if(kind==="cone"&&zones.some(z=>contains(z,pos)))continue;
    viewer.camera.setView({destination:Cesium.Cartesian3.fromRadians(pos.longitude,pos.latitude,100000),
      orientation:{heading:0,pitch:-Math.PI/2,roll:0}});
    scene.render();
    const xy=new Cesium.Cartesian2(Math.round(rect.width/2),Math.round(rect.height/2));
    const globe=scene.globe.pick(viewer.camera.getPickRay(xy),scene)??viewer.camera.pickEllipsoid(xy);
    if(!globe)continue;
    const landed=Cesium.Cartographic.fromCartesian(globe);
    if(!contains(entity,landed)||(kind==="cone"&&zones.some(z=>contains(z,landed))))continue;
    return{x:Math.round(rect.x+xy.x),y:Math.round(rect.y+xy.y)};
   }
   return null;
  }
  for(const {p,entity} of sample){
   const xy=Cesium.SceneTransforms.worldToWindowCoordinates(scene,p);
   if(!xy||xy.x<10||xy.y<10||xy.x>rect.width-10||xy.y>rect.height-10)continue;
   const hits=scene.drillPick(xy,12);
   const e=hits.map(h=>h.id??h.primitive?.id).find(e=>owned.values.includes(e));
   if(kind==="fix"&&targets.includes(e))return{x:rect.x+xy.x,y:rect.y+xy.y};
  }
  return null;
 },kind);
 const detail=map.locator("#qscopeCycloneMapDetail");
 const zone=await locate("zone");
 assert(zone,"No actual pickable watch/warning polygon interior");
 await map.mouse.click(zone.x,zone.y);
 await detail.waitFor({state:"visible"});
 assert(/CYCLONE (WATCH|WARNING) AREA/.test(await detail.textContent()),"Picked unexpected cyclone role: "+await detail.locator(":scope > strong").textContent());
 assert((await detail.textContent()).includes("Intensity:"));
 assert.equal(await detail.locator(".cyclone-full-advice:not(.cyclone-official-graphic)").getAttribute("open"),"");
 assert(await detail.getByRole("link",{name:"BoM warning advice"}).isVisible());
 await detail.getByRole("button",{name:"Close cyclone map details"}).click();
 await detail.waitFor({state:"hidden"});
 const fix=await locate("fix");
 assert(fix,"No pickable forecast point");
 await map.mouse.click(fix.x,fix.y);
 await detail.waitFor({state:"visible"});
 assert((await detail.textContent()).includes("Forecast position"));
 assert((await detail.textContent()).includes("Position:"));
 assert((await detail.textContent()).includes("AEST"));
 assert((await detail.textContent()).includes("Forecast lead:"));
 assert.equal(await detail.locator(".cyclone-full-advice:not(.cyclone-official-graphic)").getAttribute("open"),"","Forecast point exposes full current advice");
 await detail.getByRole("button",{name:"Close cyclone map details"}).click();
 if(!published){
  const cone=await locate("cone");
  assert(cone,"No actual pickable native likely-tracks area");
  await map.mouse.click(cone.x,cone.y);
  await detail.waitFor({state:"visible"});
  assert((await detail.textContent()).includes("likely-tracks area"));
  assert.equal(await detail.locator(".cyclone-full-advice:not(.cyclone-official-graphic)").getAttribute("open"),"","Native cone exposes full current advice");
  await detail.getByRole("button",{name:"Close cyclone map details"}).click();
 }
 // Decode the exact north-up PNG passed to the Cesium imagery provider,
 // independently of the production hit-test canvas (and GPU image flip). Find a filled grey
 // interior and a transparent pixel in its bounding rectangle, excluding
 // native warning polygons/fixes. Exercise real mouse clicks on both.
 let realMetEyeClick=false,transparentMetEyeIgnored=false;
 const locateRaster=(filled,page=map)=>page.evaluate(async filled=>{
   const {viewer}=cycloneQA,scene=viewer.scene,rect=scene.canvas.getBoundingClientRect();
   const layer=Array.from({length:viewer.imageryLayers.length},(_,i)=>viewer.imageryLayers.get(i)).find(l=>l.imageryProvider?.credit?.html?.includes("MetEye cyclone forecast range"));
   if(!layer)throw Error("No actual MetEye imagery provider");
   const provider=layer.imageryProvider;
   const blob=cycloneSourceBlobs.get(provider.url);
   if(!blob)throw Error("Cesium source PNG was not captured");
   const image=await createImageBitmap(blob);
   const canvas=document.createElement("canvas");canvas.width=image.width;canvas.height=image.height;
   const c=canvas.getContext("2d",{willReadFrequently:true});c.drawImage(image,0,0);image.close();
   const {width:w,height:h}=canvas,pixels=c.getImageData(0,0,w,h).data,r=provider.rectangle;
   const owned=viewer.dataSources.getByName("Original BoM cyclone forecast · source verified")[0].entities.values;
   const fixes=owned.filter(v=>v.position).map(v=>v.position.getValue(viewer.clock.currentTime));
   const zones=owned.filter(v=>v.polygon&&/watch area|warning area/.test(v.name));
   const contains=(v,pos)=>{
    const hierarchy=v.polygon.hierarchy.getValue(viewer.clock.currentTime);
    const ringContains=points=>{
     const ring=points.map(p=>Cesium.Cartographic.fromCartesian(p));let inside=false;
     for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const a=ring[i],b=ring[j];
      if((a.latitude>pos.latitude)!==(b.latitude>pos.latitude)&&pos.longitude<(b.longitude-a.longitude)*(pos.latitude-a.latitude)/(b.latitude-a.latitude)+a.longitude)inside=!inside;
     }
     return inside;
    };
    return ringContains(hierarchy.positions)&&!(hierarchy.holes??[]).some(hole=>ringContains(hole.positions));
   };
   const matching=(x,y)=>{
    const i=4*(y*w+x),red=pixels[i],green=pixels[i+1],blue=pixels[i+2],alpha=pixels[i+3];
    return filled?alpha>0&&Math.max(red,green,blue)-Math.min(red,green,blue)<=30:alpha===0;
   };
   for(let y=4;y<h-4;y+=3)for(let x=4;x<w-4;x+=3){
    // Real homogeneous grey fill, rather than a thin line or isolated label.
    let valid=true;
    for(let dy=-2;dy<=2&&valid;dy++)for(let dx=-2;dx<=2;dx++)if(!matching(x+dx,y+dy)){valid=false;break;}
    if(!valid)continue;
    const lon=r.west+(x+.5)/w*(r.east-r.west),lat=r.north-(y+.5)/h*(r.north-r.south);
    const p=Cesium.Cartesian3.fromRadians(lon,lat),pos=Cesium.Cartographic.fromCartesian(p);
    if(fixes.some(f=>Cesium.Cartesian3.distance(f,p)<20000)||zones.some(z=>contains(z,pos)))continue;
    if(window.__stormtrackerTownLabelTestCamera){
     window.__stormtrackerTownLabelTestCamera(Cesium.Math.toDegrees(lon),Cesium.Math.toDegrees(lat),100000,-89);
    }else{
     viewer.camera.cancelFlight();
     viewer.camera.setView({destination:Cesium.Cartesian3.fromRadians(lon,lat,100000),orientation:{heading:0,pitch:-Math.PI/2,roll:0}});
    }
    // Let the actual Cesium camera and terrain settle before projecting
    // the independently chosen source pixel back into the real viewport.
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    scene.render();
    const projected=Cesium.SceneTransforms.worldToWindowCoordinates(scene,p);
    if(!projected)continue;
    const xy=new Cesium.Cartesian2(Math.round(projected.x),Math.round(projected.y));
    if(xy.x<20||xy.y<20||xy.x>rect.width-20||xy.y>rect.height-20)continue;
    const globe=scene.globe.pick(viewer.camera.getPickRay(xy),scene)??viewer.camera.pickEllipsoid(xy);
    if(!globe)continue;
    const landed=Cesium.Cartographic.fromCartesian(globe);
    if(zones.some(z=>contains(z,landed)))continue;
    const px=Math.floor((landed.longitude-r.west)/(r.east-r.west)*w),py=Math.floor((r.north-landed.latitude)/(r.north-r.south)*h);
    if(px<0||py<0||px>=w||py>=h||!matching(px,py))continue;
    if(scene.drillPick(xy,12).some(hit=>owned.includes(hit.id??hit.primitive?.id)))continue;
    if(document.elementFromPoint(rect.x+xy.x,rect.y+xy.y)!==scene.canvas)continue;
    return{x:Math.round(rect.x+xy.x),y:Math.round(rect.y+xy.y),px,py,w,h,lon:Cesium.Math.toDegrees(landed.longitude),lat:Cesium.Math.toDegrees(landed.latitude),rgba:Array.from(pixels.slice(4*(py*w+px),4*(py*w+px)+4))};
   }
   return null;
  },filled);
 if(published&&snapshot.publishedTracks.length===1){
  // Observe only, without dispatching or replacing any production click
  // handler. On failure, report the actual event and source pixel read.
  await map.evaluate(()=>{
   window.metEyeClickReads=[];window.metEyeClickEvents=[];
   const read=CanvasRenderingContext2D.prototype.getImageData;
   CanvasRenderingContext2D.prototype.getImageData=function(x,y,w,h,...rest){
    const data=read.call(this,x,y,w,h,...rest);
    if(w===1&&h===1)metEyeClickReads.push({x,y,rgba:Array.from(data.data),w:this.canvas.width,h:this.canvas.height});
    return data;
   };
   document.addEventListener("click",event=>{
    const {viewer}=cycloneQA,scene=viewer.scene,rect=scene.canvas.getBoundingClientRect();
    const xy=new Cesium.Cartesian2(event.clientX-rect.x,event.clientY-rect.y);
    const p=scene.globe.pick(viewer.camera.getPickRay(xy),scene)??viewer.camera.pickEllipsoid(xy);
    const c=p&&Cesium.Cartographic.fromCartesian(p);
    metEyeClickEvents.push({target:event.target?.tagName,lon:c&&Cesium.Math.toDegrees(c.longitude),lat:c&&Cesium.Math.toDegrees(c.latitude),x:xy.x,y:xy.y});
   },true);
  });
  const range=await locateRaster(true);
  assert(range,"No actual grey interior pixel in official MetEye forecast image");
  await map.mouse.click(range.x,range.y);
  try{await detail.waitFor({state:"visible",timeout:5000});}
  catch(error){
   const diagnostics=await map.evaluate(()=>{
    const layer=cycloneQA.viewer.imageryLayers.get(0);
    return {reads:metEyeClickReads,events:metEyeClickEvents,show:layer.show,alpha:layer.alpha,rect:layer.imageryProvider.rectangle,stamp:document.getElementById("internalLiveCycloneMapStamp").textContent};
   });
   throw Error("MetEye real click failed: "+JSON.stringify({range,diagnostics,mapErrors}));
  }
  assert((await detail.locator(":scope > strong").textContent()).includes("BoM MetEye forecast range"),"MetEye raster click selected wrong role");
  assert((await detail.textContent()).includes("Possible cyclone centre locations"));
  assert.equal(await detail.locator(".cyclone-full-advice:not(.cyclone-official-graphic)").getAttribute("open"),"","MetEye click exposes full current advice");
  assert.equal(await detail.getByRole("link",{name:"BoM warning advice"}).getAttribute("href"),snapshot.advices[0].adviceUrl);
  assert(await detail.getByRole("link",{name:"BoM forecast track map"}).isVisible());
  realMetEyeClick=true;
  await detail.getByRole("button",{name:"Close cyclone map details"}).click();
  const blank=await locateRaster(false);
  assert(blank,"No transparent control pixel inside MetEye image");
  await map.mouse.click(blank.x,blank.y);
  assert.equal(await detail.isVisible(),false,"Transparent MetEye pixel must not select cyclone");
  transparentMetEyeIgnored=true;
  // If the public raster becomes unavailable, the normal native point
  // labels must return; no warning or track data is removed.
  await map.evaluate(()=>{const t=document.getElementById("internalCycloneLiveToggle");t.checked=false;t.dispatchEvent(new Event("change"));});
  metEyeUnavailable=true;
  await map.evaluate(()=>{const t=document.getElementById("internalCycloneLiveToggle");t.checked=true;t.dispatchEvent(new Event("change"));});
  await map.waitForFunction(()=>{
   const stamp=document.getElementById("internalLiveCycloneMapStamp");
   const {viewer}=cycloneQA,points=viewer.dataSources.getByName("Original BoM cyclone forecast · source verified")[0].entities.values.filter(e=>e.point&&e.label);
   return stamp?.dataset.metEye?.includes("HTTP 503")&&points.length>=2&&points.every(e=>e.label.show?.getValue(viewer.clock.currentTime)===true&&!e.label.text.getValue(viewer.clock.currentTime).includes("\n"));
  },{},{timeout:30000});
  assert.equal(await map.evaluate(()=>cycloneQA.viewer.imageryLayers.length),0);
  metEyeUnavailable=false;
 }
 await map.evaluate(()=>{const toggle=document.getElementById("internalCycloneLiveToggle");toggle.checked=false;toggle.dispatchEvent(new Event("change"));});
 assert.equal(await detail.isVisible(),false);
 assert.equal(await map.evaluate(()=>cycloneQA.viewer.imageryLayers.length),0,"Only the cyclone range layer was removed");
 await map.evaluate(()=>{const {viewer,ctrl,other}=cycloneQA;ctrl.destroy();if(viewer.dataSources.length!==1||viewer.dataSources.get(0)!==other)throw Error("Unrelated datasource changed");});
 assert.deepEqual(mapErrors,[],"Real Cesium render failures");
 // The previous isolated viewer had no Q-Scope camera capture handlers.
 // Exercise the actual packaged production HTML, CSS, host module,
 // navigation/controller, live toggle and real pointer events, no direct
 // calls into cyclone selection. Other external services stay isolated.
 let operationalPointerClick=false,operationalForecastPoint=false,operationalZone=false,operationalTouch=false,operationalDragIgnored=false;
 if(published&&snapshot.publishedTracks.length===1){
  const operational=await context.newPage(),operationalErrors=[];
  operational.on("pageerror",e=>operationalErrors.push(e.message));
  await operational.addInitScript(()=>{
   window.cycloneSourceBlobs=new Map();
   const create=URL.createObjectURL.bind(URL);
   URL.createObjectURL=blob=>{
    const url=create(blob);
    if(blob instanceof Blob&&blob.type==="image/png")cycloneSourceBlobs.set(url,blob);
    return url;
   };
  });
  await operational.goto(origin+"/_site/live3d-operational-v9.html?qaTownLabels");
  try{
   await operational.waitForFunction(()=>window.__qscopeProductionTestViewer&&window.__stormtrackerTownLabelTestCamera&&document.getElementById("internalCycloneLiveToggle"),{},{timeout:30000});
  }catch(e){throw Error("Operational map bootstrap failed: "+JSON.stringify(operationalErrors));}
  await operational.evaluate(()=>{window.cycloneQA={viewer:window.__qscopeProductionTestViewer};});
  const weather=operational.locator("#severeWeatherDetails");
  if(await weather.getAttribute("open")===null)await weather.locator(":scope > summary").click();
  await operational.locator("#internalCycloneLiveToggle").check();
  try{await operational.waitForFunction(()=>document.getElementById("internalLiveCycloneMapStamp")?.textContent.includes("grey: BoM MetEye forecast range"),{},{timeout:30000});}
  catch(e){throw Error("Operational MetEye not mounted: "+await operational.locator("#internalLiveCycloneMapStamp").getAttribute("data-met-eye")+" / "+JSON.stringify(operationalErrors));}
  assert(await operational.evaluate(()=>{
   const {viewer}=cycloneQA,points=viewer.dataSources.getByName("Original BoM cyclone forecast · source verified")[0].entities.values.filter(e=>e.point&&e.label);
   return points.length>=2&&points.every(e=>e.show&&e.point.show?.getValue(viewer.clock.currentTime)!==false&&e.label.show?.getValue(viewer.clock.currentTime)===false);
  }),"Actual production map must have no duplicate Q-Scope text on the MetEye image");
  const operationalDetail=operational.locator("#qscopeCycloneMapDetail");
  const expectCurrentAdvice=async role=>{
   try{await operationalDetail.waitFor({state:"visible",timeout:5000});}
   catch(e){throw Error("Operational click did not open "+role+": "+JSON.stringify(operationalErrors));}
   assert((await operationalDetail.locator(":scope > strong").textContent()).includes(role));
   assert.equal(await operationalDetail.locator(".cyclone-full-advice:not(.cyclone-official-graphic)").getAttribute("open"),"");
   assert.equal(await operationalDetail.getByRole("link",{name:"BoM warning advice"}).getAttribute("href"),snapshot.advices[0].adviceUrl);
   assert(await operationalDetail.evaluate(el=>{
    const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.left+Math.min(50,r.width/2),r.top+Math.min(20,r.height/2));
    return r.width>0&&r.height>0&&el.contains(hit)&&getComputedStyle(el).pointerEvents!=="none";
   }),"Popup must be visible above the actual map's UI layers");
   await operationalDetail.getByRole("button",{name:"Close cyclone map details"}).click();
  };
  const range=await locateRaster(true,operational);
  assert(range,"No unobscured grey source pixel in actual operational map");
  await operational.mouse.click(range.x,range.y);
  await expectCurrentAdvice("BoM MetEye forecast range");operationalPointerClick=true;
  // The actual Q-Scope pointer capture moves the camera on drags, but must
  // not open cyclone advice. Verify the camera state also really changed.
  const before=await operational.evaluate(()=>window.__stormtrackerTownLabelDiagnostics().controllerTarget);
  await operational.mouse.move(range.x,range.y);await operational.mouse.down();
  await operational.mouse.move(range.x+40,range.y+14,{steps:5});await operational.mouse.up();
  await operational.waitForFunction(before=>{
   const after=window.__stormtrackerTownLabelDiagnostics().controllerTarget;
   return Math.abs(after.longitude-before.longitude)+Math.abs(after.latitude-before.latitude)>1e-6;
  },before);
  assert.equal(await operationalDetail.isVisible(),false,"Camera drag must not select cyclone");
  operationalDragIgnored=true;
  // Find real forecast marker and warning polygon on the actual map at
  // a steady view set by the true production camera controller.
  const locateActual=kind=>operational.evaluate(async kind=>{
   const viewer=cycloneQA.viewer,scene=viewer.scene,rect=scene.canvas.getBoundingClientRect();
   const owned=viewer.dataSources.getByName("Original BoM cyclone forecast · source verified")[0].entities.values;
   const entities=owned.filter(e=>kind==="fix"?e.name.includes("forecast_fix"):
    e.polygon&&(e.name.includes("watch area")||e.name.includes("warning area")));
   const fixes=owned.filter(v=>v.position).map(v=>v.position.getValue(viewer.clock.currentTime));
   const sample=[];
   const contains=(entity,pos)=>{
    const h=entity.polygon.hierarchy.getValue(viewer.clock.currentTime);
    const inside=points=>{
     const ring=points.map(p=>Cesium.Cartographic.fromCartesian(p));let hit=false;
     for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const a=ring[i],b=ring[j];
      if((a.latitude>pos.latitude)!==(b.latitude>pos.latitude)&&pos.longitude<(b.longitude-a.longitude)*(pos.latitude-a.latitude)/(b.latitude-a.latitude)+a.longitude)hit=!hit;
     }
     return hit;
    };return inside(h.positions)&&!(h.holes??[]).some(q=>inside(q.positions));
   };
   for(const entity of entities){
    if(kind==="fix"){sample.push({entity,p:entity.position.getValue(viewer.clock.currentTime)});continue;}
    const points=entity.polygon.hierarchy.getValue(viewer.clock.currentTime).positions.map(p=>Cesium.Cartographic.fromCartesian(p));
    const xs=points.map(p=>p.longitude),ys=points.map(p=>p.latitude);
    for(let iy=1;iy<16;iy++)for(let ix=1;ix<16;ix++){
     const lon=Math.min(...xs)+(Math.max(...xs)-Math.min(...xs))*ix/16,lat=Math.min(...ys)+(Math.max(...ys)-Math.min(...ys))*iy/16;
     const p=Cesium.Cartesian3.fromRadians(lon,lat),pos=Cesium.Cartographic.fromCartesian(p);
     if(contains(entity,pos)&&!fixes.some(f=>Cesium.Cartesian3.distance(f,p)<8000))sample.push({entity,p});
    }
   }
   for(const {entity,p} of sample){
    const pos=Cesium.Cartographic.fromCartesian(p);
    window.__stormtrackerTownLabelTestCamera(Cesium.Math.toDegrees(pos.longitude),Cesium.Math.toDegrees(pos.latitude),100000,-89);
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    scene.render();
    const projected=Cesium.SceneTransforms.worldToWindowCoordinates(scene,p);
    if(!projected)continue;
    const xy=new Cesium.Cartesian2(Math.round(projected.x),Math.round(projected.y));
    if(xy.x<20||xy.y<20||xy.x>rect.width-20||xy.y>rect.height-20||document.elementFromPoint(rect.x+xy.x,rect.y+xy.y)!==scene.canvas)continue;
    if(kind==="fix"){
     if(!scene.drillPick(xy,12).some(h=>(h.id??h.primitive?.id)===entity))continue;
    }else{
     const globe=scene.globe.pick(viewer.camera.getPickRay(xy),scene)??viewer.camera.pickEllipsoid(xy);
     if(!globe||!contains(entity,Cesium.Cartographic.fromCartesian(globe)))continue;
    }
    return{x:Math.round(rect.x+xy.x),y:Math.round(rect.y+xy.y)};
   }
   return null;
  },kind);
  const zone=await locateActual("zone");assert(zone,"No actual production warning polygon interior");
  await operational.mouse.click(zone.x,zone.y);
  await operationalDetail.waitFor({state:"visible",timeout:5000});
  const zoneHeading=await operationalDetail.locator(":scope > strong").textContent();
  assert(/CYCLONE (WATCH|WARNING) AREA/.test(zoneHeading));await expectCurrentAdvice("AREA");operationalZone=true;
  const fix=await locateActual("fix");assert(fix,"No actual production forecast marker");
  await operational.mouse.click(fix.x,fix.y);await expectCurrentAdvice("Forecast position");operationalForecastPoint=true;
  const touchRange=await locateRaster(true,operational);assert(touchRange);
  await operational.touchscreen.tap(touchRange.x,touchRange.y);
  await expectCurrentAdvice("BoM MetEye forecast range");operationalTouch=true;
  await operational.locator("#internalCycloneLiveToggle").uncheck();
  assert.equal(await operationalDetail.isVisible(),false);
  await operational.close();
 }
 console.log(JSON.stringify({packagedBrowser:"PASS",dashboardCards:snapshot.advices.length,source:published?"BoM track-map XML":"BoM original GML",visibleMapEntities:count,realPolygonClick:true,realForecastPointClick:true,nativeConeClick:!published,metEyeRange:published&&snapshot.publishedTracks.length===1,realMetEyeClick,transparentMetEyeIgnored,operationalPointerClick,operationalForecastPoint,operationalZone,operationalTouch,operationalDragIgnored,cycloneLabelPresentation:"PASS",fallbackLabelRestoration:published&&snapshot.publishedTracks.length===1,mobileCard:true,allEightPanels:true,unrelatedMapLayerUnchanged:true}));
}finally{await browser?.close();server.close();}

