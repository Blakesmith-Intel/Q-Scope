// Real packaged preview dashboard, isolated synthetic rainfall and exact-cell
// fixtures. No live source request or production publication during this test.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname} from "node:path";
import {chromium} from "playwright";
import {RARE_SCHEMA,RARE_SOURCE,RARE_DURATIONS,RARE_ODDS} from "../frontend/src/context-layers/rainfall-rare-table-v1.js";
const root=resolve("_rare_preview"),mime={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".svg":"image/svg+xml"};
const server=createServer(async(req,res)=>{try{
 const file=resolve(root,"."+new URL(req.url,"http://localhost").pathname);
 if(!file.startsWith(root+"/"))throw Error("outside preview");
 res.writeHead(200,{"Content-Type":mime[extname(file)]||"application/octet-stream"});res.end(await readFile(file));
}catch{if(!res.headersSent)res.writeHead(404);res.end();}});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const origin="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({headless:true});
try{
 const page=await browser.newPage({viewport:{width:1363,height:768}});
 const stamp="2026-12-29T05:10:00Z",lat=-27.4125,lon=153.0125,key=lat.toFixed(4)+","+lon.toFixed(4);
 const node={latitude:lat,longitude:lon,sourceBaseline:RARE_SOURCE,verifiedUtc:stamp,referenceUrl:"https://www.bom.gov.au/water/designRainfalls/revised-ifd/?design=rare&values=depths&latitude="+lat+"&longitude="+lon,
 depthsMmByMinutes:Object.fromEntries(RARE_DURATIONS.map(d=>[String(d),Object.fromEntries(RARE_ODDS.map((o,i)=>[o,Math.sqrt(d)*3+i*8]))]))};
 const grid={schema:RARE_SCHEMA,source:RARE_SOURCE,durationPolicy:"next-longer-published-standard-duration",generatedUtc:stamp,cells:{[key]:node},
 coverage:{requiredStandardCells:1,verifiedStandardCells:1,targetCells:2,verifiedTargetCells:1,wetCells:2,verifiedWetCells:1}};
 const row=(id,period,mm,longitude=lon)=>({id,name:id,period,mm,latitude:lat,longitude,region:"seast",sourceCreatedAt:stamp});
 const rain={format:"StormTrackerSignificantRainfallV1",checkedAt:stamp,failed:[],observations:{
 since9am:[row("day Rare","since9am",120),row("below","since9am",50),row("unknown","since9am",80,153.1),row("dry","since9am",0)],
 lastHour:[row("short burst","lastHour",40),row("unknown","lastHour",80,153.1),row("below","lastHour",1)],
 last24Hours:[row("24 hour","last24Hours",140)]}};
 const requests=[],errors=[];
 page.on("pageerror",e=>errors.push(e.message));
 await page.route("**/*",route=>{
  const url=route.request().url(); if(url.startsWith(origin+"/"))return route.continue();
  requests.push(url);
  const headers={"Access-Control-Allow-Origin":"*"};
  if(url.includes("/rare-rainfall-reference-v1/rare-rainfall.json"))return route.fulfill({json:grid,headers});
  if(url.includes("/qld-significant-rainfall"))return route.fulfill({json:rain,headers});
  return route.abort();
 });
 await page.clock.install({time:new Date(stamp)});
 await page.clock.pauseAt(new Date("2026-12-29T05:10:01Z"));
 await page.goto(origin+"/dashboard.html",{waitUntil:"domcontentloaded"});
 await page.locator("#aepTotal").filter({hasText:/^1 meet Rare · 1 unrated$/}).waitFor({timeout:20000});
 await page.locator("#aepHourTotal").filter({hasText:/^1 meet Rare · 1 unrated$/}).waitFor({timeout:20000});
 assert.match(await page.locator("#aepLegend").innerText(),/1 in 2,000/);
 assert.match(await page.locator("#aepHourLegend").innerText(),/1 in 500/);
 assert.match(await page.locator("#aepLegend").innerText(),/Rare table unverified/);
 assert.match(await page.locator("#aepDayPeak").innerText(),/120\.0 mm/);
 assert.match(await page.locator("#aepHourPeak").innerText(),/80\.0 mm/);
 assert(!requests.some(u=>/\/ifd.json|qld-ifd-point/.test(u)),"No conventional reference calls");
 assert.equal(requests.filter(u=>u.includes("/rare-rainfall-reference-v1/rare-rainfall.json")).length,1);
 // Existing two-period panel remains fixed; identify unintended clipping.
 for(const [width,height] of [[1363,768],[1920,1080],[1280,720]]){
  await page.setViewportSize({width,height});
  const clipped=await page.evaluate(()=>{
   const tile=document.getElementById("aep"),r=tile.getBoundingClientRect();
   return [...tile.querySelectorAll(".legend,.callout,.aep-observed")].filter(e=>{const b=e.getBoundingClientRect();return b.bottom>r.bottom+1||b.right>r.right+1||e.scrollHeight>e.clientHeight+3||e.scrollWidth>e.clientWidth+3}).map(e=>e.id||e.className);
  });
  assert.deepEqual(clipped,[],width+"×"+height+" Rare panel clipping");
 }
 assert.deepEqual(errors,[]);
 console.log("RARE PREVIEW Chromium: independent two periods, source eligibility, no conventional IFD retrieval, explicit unverified, full legend and callout fit");
}finally{await browser.close();await new Promise(r=>server.close(r));}
