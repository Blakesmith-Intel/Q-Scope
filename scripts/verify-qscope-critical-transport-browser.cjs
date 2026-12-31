const assert=require("node:assert/strict"),{createServer}=require("node:http"),{readFile}=require("node:fs/promises"),{resolve,extname}=require("node:path"),{chromium}=require("playwright");
(async()=>{
 const root=resolve("_site"),types={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".svg":"image/svg+xml"};
 const server=createServer(async(req,res)=>{try{const f=resolve(root,"."+new URL(req.url,"http://localhost").pathname);if(!f.startsWith(root+"/"))throw Error("path");const content=await readFile(f);res.writeHead(200,{"Content-Type":types[extname(f)]||"application/octet-stream"});res.end(content);}catch{res.writeHead(404);res.end();}});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const origin="http://127.0.0.1:"+server.address().port, browser=await chromium.launch({headless:true,...(process.env.QSCOPE_CHROMIUM?{executablePath:process.env.QSCOPE_CHROMIUM,args:["--no-sandbox"]}:{})});
 try{
  const page=await browser.newPage({viewport:{width:1363,height:768}});
  const date="2026-12-31T08:45:00Z";let railFail=false,roadRequests=0;
  const roadTypes=["Flash flooding","Long-term flooding","Earlier flooding","Heavy rain","Crash","Smoke","Landslip","Debris on road","Vehicle incident","Fallen tree","Water over road","Emergency repair","Pavement damage","Traffic incident","Structural damage","Rescue operation","Hazardous material spill","Storm damage"];
  const roadFeatures=roadTypes.map((subtype,i)=>({type:"Feature",geometry:{type:"Point",coordinates:[145.7,-16.9]},properties:{id:810000+i,status:"published",event_type:"Hazard",event_subtype:subtype,road_summary:{road_name:"Test Road "+i,local_government_area:"Cairns Regional"},impact:{impact_type:"Closures",impact_subtype:"Road closed to all traffic"}}}));
  const baseline=process.argv.includes("--baseline");let activeRoadCount=baseline?roadTypes.length:8;
  const watchFade=()=>{
   const nativeAnimate=Element.prototype.animate;window.__fadeBounds=[];
   const rect=e=>{const r=e.getBoundingClientRect();return {left:r.left,top:r.top,right:r.right,bottom:r.bottom};};
   Element.prototype.animate=function(...args){
    if(this.classList.contains("wallboard-fade-snapshot")){
     const panel=this.parentElement,clone=rect(this),owner=rect(panel),ddmg=rect(document.getElementById("ddmgActivations"));
     window.__fadeBounds.push({panel:panel.id,clone,owner,ddmg,position:getComputedStyle(panel).position});
    }
    return nativeAnimate.apply(this,args);
   };
  };
  await page.addInitScript(watchFade);
  const records=kind=>Array.from({length:7},(_,i)=>({id:kind+i,kind,location:["Brisbane - Roma Street","Longreach","Townsville","Cairns","Rockhampton","Bundaberg","Mount Isa"][i],route:"Brisbane - Roma Street → Charleville",destination:"Charleville",label:kind==="rail"?"Spirit of the Outback":"Port",reason:"Flooding",level:kind==="rail"?"cancelled":["emergency","watch","advice"][i%3],closed:i===0,coordinates:[145.7,-16.9],sourceUrl:kind==="rail"?"https://www.queenslandrailtravel.com.au/ServiceUpdates/Pages/test.aspx":"https://qldmaritime.msq.qld.gov.au/",updatedAt:date,affectedFrom:date,resumption:null}));
  await page.route("**/*",route=>{
   const url=route.request().url();if(url.startsWith(origin+"/"))return route.continue();
   if(url.includes("/flood-road-closures-v9-15")){roadRequests++;return route.fulfill({json:{type:"FeatureCollection",features:roadFeatures.slice(0,activeRoadCount)},headers:{"Access-Control-Allow-Origin":"*"}});}
   if(url.includes("/road-ownership-report"))return route.fulfill({json:{schema:"StormTrackerQLDTrafficRoadClassV1",entries:Object.fromEntries(roadFeatures.map(f=>[f.properties.id,"state-controlled"]))},headers:{"Access-Control-Allow-Origin":"*"}});
   if(url.includes("/qscope-critical-transport")){const kind=new URL(url).searchParams.get("kind");if(kind==="rail"&&railFail)return route.fulfill({status:503,headers:{"Access-Control-Allow-Origin":"*"},body:"{}"});
    return route.fulfill({json:{schema:"QScopeCriticalTransportV1",kind,checkedAt:date,records:records(kind),unresolved:0},headers:{"Access-Control-Allow-Origin":"*"}});}
   return route.abort();
  });
  await page.clock.install({time:new Date(date)});await page.clock.pauseAt(new Date(Date.parse(date)+1000));
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(origin+"/dashboard.html");await page.clock.runFor(2000);
  assert.equal(await page.locator("#roads").getAttribute("data-face"),"road");
  assert.equal(await page.locator(".panel").count(),10);
  await page.waitForFunction(count=>document.getElementById("roadTotal").textContent===String(count),activeRoadCount);
  const roadLayout=()=>page.evaluate(()=>{
   const p=document.getElementById("transportRoadPage"),b=p.getBoundingClientRect(),root=document.getElementById("roadRows");
   const rows=[...root.children],list=root.getBoundingClientRect(),clip=e=>{const r=e.getBoundingClientRect();return r.top<b.top-1||r.bottom>b.bottom+1||r.left<b.left-1||r.right>b.right+1||r.top<list.top-1||r.bottom>list.bottom+1||r.left<list.left-1||r.right>list.right+1;};
   return {total:document.getElementById("roadTotal").textContent,labels:rows.map(r=>r.querySelector("span")?.textContent),clipped:rows.filter(clip).map(r=>r.textContent),overflow:Math.max(p.scrollHeight-p.clientHeight,root.scrollHeight-root.clientHeight),pager:document.getElementById("roadPageNote")?.textContent??"",bounds:{width:b.width,height:b.height}};
  });
  const originalRoad=await roadLayout();
  console.log("Road baseline / fit",JSON.stringify(originalRoad));
  const panelBounds=()=>page.evaluate(()=>Object.fromEntries(["power","roads","ddmgActivations"].map(id=>{const b=document.getElementById(id).getBoundingClientRect();return [id,[b.left,b.top,b.width,b.height]];})));
  const beforeBounds=await panelBounds();
  await page.clock.runFor(15000);
  const fades=await page.evaluate(()=>window.__fadeBounds);
  const misplaced=fades.filter(({clone,owner})=>clone.left<owner.left-1||clone.top<owner.top-1||clone.right>owner.right+1||clone.bottom>owner.bottom+1);
  console.log("Actual 15s transition snapshots",JSON.stringify({panels:fades.map(x=>x.panel),misplaced}));
  assert(fades.some(x=>x.panel==="power")&&fades.some(x=>x.panel==="roads"),"must sample the real simultaneous transition");
  if(baseline){
   const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
   assert(misplaced.some(x=>x.panel==="roads"&&overlaps(x.clone,x.ddmg)),"pre-fix transport snapshot must overlap the DDMG panel");
   assert(!misplaced.some(x=>x.panel==="power"),"power snapshots themselves must be stationary in the pre-fix baseline");
   assert(originalRoad.clipped.length>0||originalRoad.overflow>1,"pre-fix road list must exceed its body");
   console.log("REPRODUCED: road list overflows and transport fade is painted over DDMG; power itself does not move");
   return;
  }
  assert.deepEqual(await panelBounds(),beforeBounds,"power, road and DDMG panel shells must not move");
  assert.equal(misplaced.length,0,JSON.stringify(misplaced));
  assert.equal(originalRoad.labels.length,8,"all 8 normal road types must fit in the road face");
  assert.equal(originalRoad.clipped.length,0,JSON.stringify(originalRoad));
  assert(originalRoad.overflow<=1,JSON.stringify(originalRoad));
  assert.equal(roadRequests,1,"rotation must not re-fetch road data");
  const check=async(kind,width,height)=>{
   await page.setViewportSize({width,height});await page.clock.runFor(500);
   const d=await page.evaluate(kind=>{const p=document.getElementById("transport"+kind[0].toUpperCase()+kind.slice(1)+"Page"),b=p.getBoundingClientRect(),items=[...p.querySelectorAll(".transport-count,.transport-row,.transport-page-note")].filter(n=>n.getBoundingClientRect().height);return {face:document.getElementById("roads").dataset.face,total:document.getElementById(kind+"Total").textContent,rows:p.querySelectorAll(".transport-row").length,overflow:p.scrollHeight-p.clientHeight,clipped:items.filter(e=>{const r=e.getBoundingClientRect();return r.top<b.top-1||r.bottom>b.bottom+1}).length,pager:document.getElementById(kind+"PageNote").textContent};},kind);
   assert.equal(d.face,kind);assert.equal(d.total,"7");assert(d.rows>=1&&d.rows<=3);assert.equal(d.clipped,0,JSON.stringify({width,height,d}));assert(d.overflow<=1,JSON.stringify({width,height,d}));assert.match(d.pager,/7 total/);
   console.log(kind,width,height,d);
  };
  for(const [w,h] of [[1363,768],[1280,620],[1920,1080],[390,844]])await check("rail",w,h);
  await page.clock.runFor(14000);
  for(const [w,h] of [[1363,768],[1280,620],[1920,1080],[390,844]])await check("marine",w,h);
  await page.clock.runFor(14000);assert.equal(await page.locator("#roads").getAttribute("data-face"),"road");
  await page.clock.runFor(15000);assert.equal(await page.locator("#roads").getAttribute("data-face"),"rail");
  assert.match(await page.locator("#railPageNote").textContent(),/Page 2 \/ /);
  // A busy road list must never truncate a type, even when every type cannot
  // fit simultaneously. Each return to the road face advances one compact page.
  activeRoadCount=roadTypes.length;
  await page.setViewportSize({width:1280,height:620});
  await page.clock.fastForward(5*60000);
  await page.waitForFunction(()=>document.getElementById("roadTotal").textContent==="18");
  for(const [w,h] of [[1280,620],[1363,768],[1920,1080],[390,844]]){
   await page.setViewportSize({width:w,height:h});await page.clock.runFor(1000);
   const seen=new Set();
   for(let i=0;i<18;i++){
    if(await page.locator("#roads").getAttribute("data-face")!=="road"){
     for(let j=0;j<2&&await page.locator("#roads").getAttribute("data-face")!=="road";j++)await page.clock.runFor(15000);
    }
    const d=await roadLayout();
    assert.equal(d.total,"18");assert.equal(d.clipped.length,0,JSON.stringify({w,h,d}));assert(d.overflow<=1,JSON.stringify({w,h,d}));
    for(const name of d.labels)seen.add(name);
    if(seen.size===roadTypes.length)break;
    await page.clock.runFor(45000);
   }
   assert.deepEqual([...seen].sort(),[...roadTypes].sort(),"Every source hazard type remains displayable at "+w+"×"+h);
   console.log("Dense 18-category road tile",w,h,"all labels verified across pages");
  }
  const allFades=await page.evaluate(()=>window.__fadeBounds);
  assert.equal(allFades.filter(({clone,owner})=>clone.left<owner.left-1||clone.top<owner.top-1||clone.right>owner.right+1||clone.bottom>owner.bottom+1).length,0,"all transitions stay within their own tile");
  // Test the actual text and count on both rotating faces for verified nil,
  // a public mirror fallback, stale data, unresolved notices and failed reads.
  for(const mode of ["direct","mirror","partial","stale","failed"]){
   const nil=await browser.newPage({viewport:{width:1363,height:768}});
   await nil.route("**/*",route=>{
    const url=route.request().url();
    if(url.startsWith(origin+"/"))return route.continue();
    if(!url.includes("/qscope-critical-transport")&&!url.includes("/transport-data-v1/"))return route.abort();
    const mirror=url.includes("/transport-data-v1/"),kind=mirror?url.split("/").at(-1).split(".")[0]:new URL(url).searchParams.get("kind"),headers={"Access-Control-Allow-Origin":"*"};
    if(mode==="failed"||mode==="mirror"&&!mirror)return route.fulfill({status:503,body:"{}",headers});
    return route.fulfill({json:{schema:"QScopeCriticalTransportV1",kind,checkedAt:mode==="stale"?new Date(Date.parse(date)-30*60000).toISOString():date,records:[],unresolved:mode==="partial"?1:0},headers});
   });
   await nil.clock.install({time:new Date(date)});await nil.clock.pauseAt(new Date(Date.parse(date)+1000));
   await nil.goto(origin+"/dashboard.html");await nil.clock.runFor(17000);
   assert.equal(await nil.locator("#roads").getAttribute("data-face"),"rail");
   const verified=mode==="direct"||mode==="mirror";
   assert.equal(await nil.locator("#railRows .transport-empty").textContent(),verified?"No current cancellations":"Current status not verified",mode);
   assert.equal(await nil.locator("#railTotal").textContent(),verified?"0":"—",mode);
   await nil.clock.runFor(15000);
   assert.equal(await nil.locator("#roads").getAttribute("data-face"),"marine");
   assert.equal(await nil.locator("#marineRows .transport-empty").textContent(),verified?"No current warnings":"Current status not verified",mode);
   assert.equal(await nil.locator("#marineTotal").textContent(),verified?"0":"—",mode);
   await nil.close();
   console.log("Verified transport empty state:",mode);
  }
  assert.deepEqual(errors,[]);
  console.log("Critical transport actual wallboard: shared rotation, multiple-record pagination, viewport fit and ten-panel invariance passed");
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exit(1);});
