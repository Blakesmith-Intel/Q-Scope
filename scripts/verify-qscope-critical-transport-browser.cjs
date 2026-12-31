const assert=require("node:assert/strict"),{createServer}=require("node:http"),{readFile}=require("node:fs/promises"),{resolve,extname}=require("node:path"),{chromium}=require("playwright");
(async()=>{
 const root=resolve("_site"),types={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".svg":"image/svg+xml"};
 const server=createServer(async(req,res)=>{try{const f=resolve(root,"."+new URL(req.url,"http://localhost").pathname);if(!f.startsWith(root+"/"))throw Error("path");const content=await readFile(f);res.writeHead(200,{"Content-Type":types[extname(f)]||"application/octet-stream"});res.end(content);}catch{res.writeHead(404);res.end();}});
 await new Promise(r=>server.listen(0,"127.0.0.1",r));
 const origin="http://127.0.0.1:"+server.address().port, browser=await chromium.launch({headless:true,...(process.env.QSCOPE_CHROMIUM?{executablePath:process.env.QSCOPE_CHROMIUM,args:["--no-sandbox"]}:{})});
 try{
  const page=await browser.newPage({viewport:{width:1363,height:768}});
  const date="2026-12-31T08:45:00Z";let railFail=false;
  const records=kind=>Array.from({length:7},(_,i)=>({id:kind+i,kind,location:["Brisbane - Roma Street","Longreach","Townsville","Cairns","Rockhampton","Bundaberg","Mount Isa"][i],route:"Brisbane - Roma Street → Charleville",destination:"Charleville",label:kind==="rail"?"Spirit of the Outback":"Port",reason:"Flooding",level:kind==="rail"?"cancelled":["emergency","watch","advice"][i%3],closed:i===0,coordinates:[145.7,-16.9],sourceUrl:kind==="rail"?"https://www.queenslandrailtravel.com.au/ServiceUpdates/Pages/test.aspx":"https://qldmaritime.msq.qld.gov.au/",updatedAt:date,affectedFrom:date,resumption:null}));
  await page.route("**/*",route=>{
   const url=route.request().url();if(url.startsWith(origin+"/"))return route.continue();
   if(url.includes("/qscope-critical-transport")){const kind=new URL(url).searchParams.get("kind");if(kind==="rail"&&railFail)return route.fulfill({status:503,headers:{"Access-Control-Allow-Origin":"*"},body:"{}"});
    return route.fulfill({json:{schema:"QScopeCriticalTransportV1",kind,checkedAt:date,records:records(kind),unresolved:0},headers:{"Access-Control-Allow-Origin":"*"}});}
   return route.abort();
  });
  await page.clock.install({time:new Date(date)});await page.clock.pauseAt(new Date(Date.parse(date)+1000));
  const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(origin+"/dashboard.html");await page.clock.runFor(2000);
  assert.equal(await page.locator("#roads").getAttribute("data-face"),"road");
  assert.equal(await page.locator(".panel").count(),10);
  await page.clock.runFor(15000);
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
