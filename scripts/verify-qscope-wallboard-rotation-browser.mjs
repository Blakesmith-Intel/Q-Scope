// Real packaged wallboard with synthetic current BoM products; other feeds
// blocked so that only deterministic presentation behavior is exercised.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname} from "node:path";
import {chromium} from "playwright";
const root=resolve("_site"),mime={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".svg":"image/svg+xml"};
const server=createServer(async(req,res)=>{
 try{
  const file=resolve(root,"."+new URL(req.url,"http://localhost").pathname);
  if(!file.startsWith(root+"/"))throw Error("invalid path");
  res.writeHead(200,{"Content-Type":mime[extname(file)]||"application/octet-stream"});res.end(await readFile(file));
 }catch{if(!res.headersSent)res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const origin="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({headless:true});
const codes=["IDQ21033","IDQ21035","IDQ21037","IDQ21038"];
try{
 const page=await browser.newPage({viewport:{width:1363,height:768}});
 let outlookAvailable=false,outlookRequests=0;
 let cycloneClear=false,floodClear=false,floodPartial=false,floodRequests=0,liveFloodRequests=0,awaitedFloodCheck=null;
 const rainAt="2026-12-28T05:00:00Z";
 const rawRegistry=JSON.parse(await readFile(root+"/data/qld-rainfall-ses-regions-v1.json","utf8"));
 const fixtures=Array.from({length:12},(_,i)=>({id:"fixture-rain-"+i,name:"Queensland gauge "+i,period:"since9am",mm:200-i*10,latitude:-20.5,longitude:148.5,region:"seast",sourceCreatedAt:rainAt}));
 for(const r of fixtures)rawRegistry.stations[r.id]={latitude:r.latitude,longitude:r.longitude,region:"Central Region",assignment:"within",state:"QLD",crossBorder:false};
 const border={...fixtures[0],id:"fixture-border",name:"NSW excluded",mm:999};
 rawRegistry.stations[border.id]={latitude:border.latitude,longitude:border.longitude,region:"South Eastern Region",assignment:"nearest",state:"NSW",crossBorder:true,distanceKm:1};
 const rainPayload={format:"StormTrackerSignificantRainfallV1",observations:{since9am:[...fixtures,border],lastHour:[],last24Hours:[]},failed:[]};
 let bomRankRequests=0,aimsRankRequests=0;
 let windFixture={gust:65,mean:65,at:rainAt},windChecks=0,aimsChecks=0;
 const bomWindFixture=()=>windFixture?[{wmo:"94576",name:"Test BoM station",current:true,observedUtc:windFixture.at,todayMaximumGustUtc:windFixture.at,todayMaximumGustKmh:windFixture.gust,gustKmh:windFixture.gust,sustainedKmh:windFixture.mean,windAveragingMinutes:10}]:[];
 const aimsFixture=()=>[1,3].map((id,i)=>({site_id:id,site_name:"Test AIMS "+id,latitude:-18,longitude:147,status:{online:!!windFixture},series:windFixture?{WindSpeedAverage:{uomSymbol:"km/h",series_name:"Wind Speed (Scalar avg 10 min)",status:{online:true},data:{date:windFixture.at,qc:i===0?windFixture.mean:63,flag:"Good"}}}:{}}));

 const issued="2026-12-28T04:00:00Z",expiry="2026-12-29T04:00:00Z";
 const floodArea={product:"IDQ20705",aac:"QLD_FW001",description:"Synthetic Herbert River",severity:"Minor",kind:"warning",scope:"issued-area-applicability",issued,expiry,retained:false};
 const forecastSites=["Kalbar","Harrisville","Amberley"].map((name,i)=>({...floodArea,aac:"QLD_RS0"+i,description:"Synthetic Herbert River at "+name,scope:"forecast-site",type:"river-site",phase:"UPD"}));
 const snapshot={schema:"qscope-flood-current-v1",operational:true,checkedUtc:"2026-12-28T05:00:00Z",coverage:"current",rows:Object.fromEntries(Array.from({length:78},(_,i)=>["LGA "+i,i<3?[floodArea,...forecastSites]:[]])),products:{IDQ20705:{issued,edition:{kind:"warning",titles:["Initial Minor Flood Warning for the Synthetic Herbert River"]},active:{x:{...floodArea,type:"river-basin",phase:"UPD"},...Object.fromEntries(forecastSites.map(a=>[a.aac,a]))}}},listedProducts:["IDQ20705"],errors:{}};
 const advisory={productId:"IDQ20023",systemId:"TEST_SYSTEM",name:"Synthetic Cyclone",headline:"Synthetic cyclone warning",title:"Synthetic tropical cyclone advice",issueUtc:issued,expiresUtc:expiry,
   sourceUrl:"https://www.bom.gov.au/fwo/IDQ20023.xml",sourceSha256:"a".repeat(64),adviceUrl:"https://www.bom.gov.au/warning/tropical-cyclone-advice/IDQ20023",trackMapUrl:"https://www.bom.gov.au/fwo/IDQ65002.png",
   adviceNumber:"1",nextAdvice:"By 11:00 am AEST.",warningZone:"Example zone",watchZone:"None.",cancelledZone:"None.",intensity:"Category 1",location:"Example",movement:"Example",details:[],impacts:["Heavy rainfall."],recommendedAction:[]};
 const products=Object.fromEntries(codes.map(code=>[code,{status:"geometry-unavailable",headline:"Synthetic test "+code,description:"Heavy rainfall possible.",issuedUtc:"2026-12-28T04:00:00Z",expiresUtc:"2026-12-29T04:00:00Z"}]));
 await page.route("**/*",route=>{
  const url=route.request().url();
  // Substitute only the river layer's already-validated snapshot boundary.
  // The packaged ranking, rendering, footer, and rotation logic remain real.
  if(url.startsWith(origin+"/src/context-layers/river-gauge-wallboard-v1.js")){
   return route.fulfill({contentType:"text/javascript",body:`
    export function createRiverGaugeLayer({onUpdate,onStatus}){
     const rows=Array.from({length:12},(_,i)=>({id:"awrc:fixture-"+i,properties:{state:"QLD",name:"River gauge "+String(i).padStart(2,"0"),basin:"Test catchment "+i,STORMTRACKER_HEIGHT_METRES:12-i/10,STORMTRACKER_FLOOD_CLASS:i<2?"major":i<5?"moderate":"minor",STORMTRACKER_TENDENCY:["rising","falling","steady"][i%3]}}));
     const layer={sourceFeatures:[],features:[],lastLoadedAt:0,crossingCoverage:{},enableBackgroundHistoryChecks(){},setCrossingCatalogue(){},async refresh(){this.lastLoadedAt=Date.now();this.sourceFeatures=rows.map(f=>({...f,properties:{...f.properties,STORMTRACKER_OFFICIAL_OBSERVED_AT:Date.now()}}));this.features=this.sourceFeatures;onStatus({kind:"ok"});onUpdate();}};
     return layer;
    }
   `});
  }
  if(url.startsWith(origin+"/data/qld-rainfall-ses-regions-v1.json"))return route.fulfill({json:rawRegistry});
  if(url.startsWith(origin+"/"))return route.continue();
  const headers={"Access-Control-Allow-Origin":"*"};
  if(url.includes('/qld-wind-observations')){windChecks++;return route.fulfill({json:{format:"QScopeBoMWindObservationsV1",observations:bomWindFixture()},headers});}
  if(url.includes('api.aims.gov.au/weather/latestreadings')){aimsChecks++;return route.fulfill({json:aimsFixture(),headers});}

  if(url.includes("/qld-significant-rainfall")){bomRankRequests++;return route.fulfill({json:rainPayload,headers});}
  if(url.includes("api.aims.gov.au/weather/station/")){
   aimsRankRequests++;const id=Number(url.split("/").at(-1));
   if(id!==1&&id!==3)return route.fulfill({status:503,headers});
   const mm=id===1?205:195;
   const readings=Array.from({length:7},(_,i)=>({date:new Date(Date.parse(rainAt)-(6-i)*600000).toISOString(),qc:mm-6+i,flag:"Good"}));
   return route.fulfill({json:{site_id:id,latitude:-18,longitude:147,status:{online:true},series:{RainAccumulation:{series_id:id===1?15037:9849,uomSymbol:"mm",series_name:"Rain accumulation",status:{online:true},data12Hours:readings}}},headers});
  }
  if(url.includes("/bom-cyclone-outlook")){
   outlookRequests++;
   if(!outlookAvailable)return route.fulfill({status:503,headers});
   const timeRange=Array.from({length:14},(_,i)=>new Date(Date.parse("2026-12-28T12:00:00Z")+i*43200000).toISOString());
   const vals=[1,5,15,25,30,40,45,40,30,15,15,15,25,55],issueUtc="2026-12-28T05:30:00Z";
   return route.fulfill({json:{schema:"QScopeBoMCycloneOutlookV1",sourceUrl:"https://api.bom.gov.au/apikey/v1/mapping/geojson/tropical_cyclone",createdUtc:issueUtc,checkedUtc:"2026-12-28T05:40:00Z",timeRange,systems:[{id:"TEST",name:"Synthetic Tropical Low",headline:"Synthetic forecast system in the Coral Sea; remaining well off Queensland.",issueUtc,steps:timeRange.map((time,i)=>({time,value:vals[i],rating:vals[i]<5?"Very Low":vals[i]<=20?"Low":vals[i]<=50?"Moderate":"High"}))}]},headers});
  }
  if(url.includes("/bom-cyclone-products"))return route.fulfill({json:{schema:"stormtracker-internal-cyclone-source-v1",generatedUtc:awaitedFloodCheck??"2026-12-28T05:00:00Z",adviceComplete:true,adviceStatus:cycloneClear?"no-active-products":"active",advices:cycloneClear?[]:[advisory]},headers:{"Access-Control-Allow-Origin":"*"}});
  if(url.includes("/qscope-flood-warning-status")){
   liveFloodRequests++;
   const row={title:(floodClear?"Final Minor":"Initial Minor")+" Flood Warning for the Synthetic Herbert River",kind:"warning",phase:floodClear?"final":"active",category:null,catchment:"Synthetic Herbert River",code:"IDQ20705",url:"https://www.bom.gov.au/qld/warnings/flood/test.shtml"};
   return route.fulfill({json:{schema:"QScopeBoMFloodIndexV1",source:"https://www.bom.gov.au/qld/warnings.shtml",checkedUtc:awaitedFloodCheck??snapshot.checkedUtc,status:floodPartial?"partial":"verified",entries:[row]},headers:{"Access-Control-Allow-Origin":"*"}});
  }
  if(url.includes("/flood-data-v1/flood-current.json")){floodRequests++;return route.fulfill({json:{...snapshot,checkedUtc:(awaitedFloodCheck??snapshot.checkedUtc),coverage:floodPartial?"partial":"current",rows:snapshot.rows,listedProducts:snapshot.listedProducts},headers:{"Access-Control-Allow-Origin":"*"}});}
  if(url.includes("/bom-official-warning-polygons"))return route.fulfill({json:{schema:"StormTrackerOfficialBoMWarningPolygonsV1",status:"partial-source-unavailable",warnings:[],products},headers:{"Access-Control-Allow-Origin":"*"}});
  return route.abort();
 });
 const errors=[];page.on("pageerror",err=>errors.push(err.message));
 await page.clock.install({time:new Date("2026-12-28T05:00:00Z")});
 await page.clock.pauseAt(new Date("2026-12-28T05:00:01Z"));
 await page.goto(origin+"/dashboard.html",{waitUntil:"domcontentloaded"});
 const footerStatus=await page.evaluate(()=>[...document.querySelectorAll(".panel footer .health")].map(el=>{
  const original=el.getAttribute("data-kind"),colors=[];
  for(const kind of ["ok","warning","error"]){el.dataset.kind=kind;colors.push(getComputedStyle(el).color);}
  if(original===null)el.removeAttribute("data-kind");else el.setAttribute("data-kind",original);
  return colors;
 }));
 assert(footerStatus.length>0);
 for(const colors of footerStatus)assert.deepEqual(colors,["rgb(160, 191, 204)","rgb(160, 191, 204)","rgb(160, 191, 204)"]);

 await page.locator("#warningProductSlots [aria-current=true]").waitFor({timeout:20000});
 await page.locator("#cycloneRows").getByText("Synthetic cyclone warning").waitFor({timeout:20000});
 const check=async phase=>{
  const result=await page.evaluate(()=>({
   power:Number(document.getElementById("powerProviderPage").hidden),
   wind:Number(document.getElementById("windBomPage").hidden),
   rain:["rainBomPage","rainAimsPage","rainTopPage"].findIndex(id=>!document.getElementById(id).hidden),
   flood:["floodSummaryPage","floodTopPage"].findIndex(id=>!document.getElementById(id).hidden),
   warning:document.querySelector("#warningProductSlots [aria-current=true]")?.dataset.code,
   hazard:document.getElementById("floodWarningRows").hidden?"cyclone":"flood"
  }));
  const p=phase%2;assert.deepEqual(result,{power:p,wind:p,rain:phase%3,flood:p,warning:codes[phase%4],hazard:p?"flood":"cyclone"});
  assert.equal(await page.locator("#windPager").textContent(),p?"Marine observations · 2 / 2":"Land & coastal observations · 1 / 2");
  assert.match(await page.locator(p?"#windAimsPage .hero small":"#windBomPage .hero small").textContent(),p?/^Marine ·/:/^Land & coastal ·/);
  if(phase%3!==2)assert.match(await page.locator(phase%3===0?"#rainBomPage .hero small":"#rainAimsPage .hero small").first().textContent(),phase%3===0?/^Land & coastal ·/:/^Marine ·/);
  console.log("Synced presentation phase",phase,result);
 };
 await check(0);
 await page.waitForFunction(()=>document.querySelectorAll("#floodTopRows li").length===5);
 assert.deepEqual(await page.locator("#floodTopRows li .flood-top-name").allTextContents(),Array.from({length:5},(_,i)=>"River gauge "+String(i).padStart(2,"0")));
 assert.deepEqual((await page.locator("#floodTopRows li .flood-top-height").allTextContents()).slice(0,3),["12.00 m","11.90 m","11.80 m"]);
 assert.deepEqual((await page.locator("#floodTopRows li .flood-top-tendency").allTextContents()).slice(0,3),["↑","↓","—"]);
 assert.equal(await page.locator("#floodTopRows li .flood-top-catchment").first().textContent(),"Test catchment 0");
 const reading=async(id,text,colour)=>{await page.locator('#'+id).filter({hasText:text}).waitFor({state:"attached",timeout:15000});assert.equal(await page.locator('#'+id).textContent(),text);assert.equal(await page.locator('#'+id).evaluate(e=>e.style.color),colour);};
 const countColour=async(id,label,count,colour)=>{const row=page.locator('#'+id+' > div').filter({has:page.getByText(label,{exact:true})});assert.equal(await row.locator('b').textContent(),count); assert.equal(await row.locator('b').evaluate(e=>e.style.color),colour);};
 const yellow="rgb(255, 224, 120)",orange="rgb(255, 171, 89)",red="rgb(255, 119, 127)";
 await reading('windPeak','65 km/h','');await reading('aimsWindPeak','65 km/h',yellow);
 await countColour('windRows','Sustained gale','1',yellow);await countColour('windRows','Damaging','0','');await countColour('windRows','Destructive','0','');
 await countColour('aimsWindRows','Destructive mean','0','');await countColour('aimsWindRows','Sustained gale','2',yellow);
 assert.equal(windChecks,1);assert.equal(aimsChecks,1);

 const clockwiseArmGroup=page.locator('#hazardIcon > g[transform="translate(48 0) scale(-1 1)"]');
 assert.equal(await clockwiseArmGroup.locator('path').count(),2,"southern hemisphere spiral arms are mirrored without changing the eye");
 assert.equal(await page.locator('#hazardIcon > circle').count(),1);
 await page.clock.runFor(14000);await check(0);
 await page.clock.runFor(2000);await check(1);
 assert.equal(await clockwiseArmGroup.count(),0,"flood icon must not inherit the cyclone reflection");

 await page.locator("#floodWarningRows").getByText("Synthetic Herbert River").waitFor({timeout:10000});
 assert.equal(await page.locator('#floodWarningRows [data-severity="Minor"]').getByText("Synthetic Herbert River").count(),1);
 assert.equal(await page.locator('#floodWarningRows [data-severity="Current bulletin"]').count(),0);

 assert.equal(await page.locator("#floodWarningRows a").count(),1,"LGA allocations and forecast sites must not multiply a bulletin");
 assert.equal(await page.locator('#floodWarningRows [data-severity="Minor"] h3 b').textContent(),"1");
 for(let phase=2;phase<=5;phase++){await page.clock.runFor(15000);await check(phase);
  assert.equal(await clockwiseArmGroup.count(),phase%2?0:1,"each hazard must restore its own icon on rotation");
  if(phase===2){
   await page.waitForFunction(()=>document.querySelectorAll("#rainTopRows li").length===5);
   assert.deepEqual(await page.locator("#rainTopRows li .rain-top-amount").allTextContents(),["205.0 mm","200.0 mm","195.0 mm","190.0 mm","180.0 mm"]);
   assert.deepEqual((await page.locator("#rainTopRows li .rain-top-source").allTextContents()).slice(0,4),["Marine","Land/coastal","Marine","Land/coastal"]);
   assert.deepEqual((await page.locator("#rainTopRows li .rain-top-source").evaluateAll(xs=>xs.map(x=>x.title))).slice(0,4),["AIMS","BoM","AIMS","BoM"]);
   assert.equal(await page.locator("#rainTopRows").getByText("NSW excluded").count(),0);
   assert.match(await page.locator("#rainTopStatus .health").textContent(),/AIMS .*2\/11/);
   assert.equal(await page.locator("#rainTopStatus").isVisible(),true);
  }
 }
 assert.equal(bomRankRequests,1);assert.equal(aimsRankRequests,11);
 assert.equal(floodRequests,1,"All page rotations are presentation-only");assert.equal(liveFloodRequests,1,"Live flood check does not poll on rotations");
 // A verified clear cyclone still has its own face on the very same clock.
 cycloneClear=true;
 await page.clock.fastForward(5*60000);
 await page.locator("#cycloneStatus").filter({hasText:"BoM confirmed no current cyclone warnings"}).waitFor({state:"attached",timeout:15000});
 await check(25);
 assert.equal(await page.locator("#floodWarningRows").isVisible(),true);
 await page.clock.runFor(15000);await check(26);
 await page.locator("#cycloneRows").getByText("No current cyclone warnings",{exact:true}).waitFor({timeout:10000});
 assert.equal(await page.locator("#cycloneStatus").isVisible(),true);
 assert.equal(await page.locator("#floodWarningStatus").isVisible(),false);
 await page.clock.runFor(15000);await check(27);
 await page.locator("#floodWarningRows").getByText("Synthetic Herbert River").waitFor({timeout:10000});
 assert.equal(floodRequests,1);
 // When both sources confirm clear, each still has an independent nil message.
 floodClear=true;awaitedFloodCheck="2026-12-28T05:16:00Z";windFixture={gust:90,mean:88,at:awaitedFloodCheck};
 await page.clock.fastForward(10*60000);
 await page.locator("#floodWarningRows").getByText("No current Queensland flood warnings or watches",{exact:true}).waitFor({timeout:15000});
 await check(67);
 await reading('windPeak','90 km/h',orange);await reading('aimsWindPeak','88 km/h',yellow);
 await countColour('windRows','Damaging','1',orange);await countColour('windRows','Sustained gale','0','');await countColour('windRows','Destructive','0','');
 assert.equal(floodRequests,2);
 await page.clock.runFor(15000);await check(68);
 await page.locator("#cycloneRows").getByText("No current cyclone warnings",{exact:true}).waitFor({timeout:10000});
 await page.clock.runFor(15000);await check(69);
 await page.locator("#floodWarningRows").getByText("No current Queensland flood warnings or watches",{exact:true}).waitFor({timeout:10000});
 assert.equal(floodRequests,2);
 // A partial empty flood response must never masquerade as a verified nil.
 floodPartial=true;cycloneClear=false;awaitedFloodCheck="2026-12-28T05:31:00Z";windFixture={gust:125,mean:89,at:awaitedFloodCheck};
 await page.clock.fastForward(15*60000);
 await page.locator("#floodWarningRows").getByText("Awaiting current BoM flood update",{exact:true}).waitFor({timeout:15000});
 await check(129);assert.equal(floodRequests,3);
 await reading('windPeak','125 km/h',red);await reading('aimsWindPeak','89 km/h',red);
 await countColour('windRows','Destructive','1',red);await countColour('windRows','Damaging','0','');
 await countColour('aimsWindRows','Destructive mean','1',red);await countColour('aimsWindRows','Sustained gale','1',yellow);
 await page.clock.runFor(15000);await check(130);
 await page.locator("#cycloneRows").getByText("Synthetic cyclone warning").waitFor({timeout:10000});
 // Header-only hazards and the temporary-easing exclusion operate on the
 // same live product deck/count/slots, and a newer issue reopens that slot.
 const weatherHeader=(code,summary,firstForecast,edition)=>({warningHeader:{title:"Severe Thunderstorm Warning",phenomenaSummary:summary,firstForecast},warningHeaderSource:"https://www.bom.gov.au/fwo/"+code+".xml",warningHeaderIssuedUtc:edition,bulletinIssuedUtc:edition,issuedUtc:edition});
 const activeIssue="2026-12-28T05:32:00Z",temporarilyEased="Severe thunderstorms in the warning area have temporarily eased. However redevelopment is possible.";
 Object.assign(products,{
  IDQ21033:{...products.IDQ21033,...weatherHeader("IDQ21033","for DAMAGING, LOCALLY DESTRUCTIVE WINDS and HEAVY RAINFALL","Heavy rainfall may lead to flash flooding.",activeIssue),description:"Heavy rainfall may lead to flash flooding and giant hail."},
  IDQ21035:{...products.IDQ21035,...weatherHeader("IDQ21035","",temporarilyEased,activeIssue),description:temporarilyEased},
  IDQ21037:{status:"no-active"},IDQ21038:{status:"no-active"}
 });
 await page.clock.fastForward(5*60000);
 const softSlot=page.locator('#warningProductSlots [data-code="IDQ21035"]');
 await page.waitForFunction(()=>document.querySelector('#warningProductSlots [data-code="IDQ21035"]').title.includes("Temporarily eased"),{},{timeout:15000});
 assert.equal(await softSlot.getAttribute("data-status"),"clear");
 assert.equal(await page.locator("#thunderCount").textContent(),"1");
 assert.equal(await page.locator("#weatherCount").textContent(),"0");
 assert.equal(await page.locator("#warningRows .static-warning-hazards").textContent(),"Heavy rainfall · Damaging winds · Destructive winds");
 for(let i=0;i<3;i++){
  await page.clock.runFor(15000);
  assert.equal(await page.locator('#warningProductSlots [aria-current=true]').getAttribute("data-code"),"IDQ21033");
 }
 const reissue="2026-12-28T05:38:00Z";
 products.IDQ21035={...products.IDQ21035,...weatherHeader("IDQ21035","for DESTRUCTIVE WINDS and HEAVY RAINFALL","Severe thunderstorms have redeveloped.",reissue),description:"Severe thunderstorms have redeveloped."};
 await page.clock.fastForward(5*60000);
 await page.waitForFunction(()=>document.getElementById("thunderCount").textContent==="2",{},{timeout:15000});
 assert.equal(await softSlot.getAttribute("data-status"),"active");
 if(await page.locator('#warningProductSlots [aria-current=true]').getAttribute("data-code")!=="IDQ21035")await page.clock.runFor(15000);
 assert.equal(await page.locator('#warningProductSlots [aria-current=true]').getAttribute("data-code"),"IDQ21035");
 assert.equal(await page.locator("#warningRows .static-warning-hazards").textContent(),"Heavy rainfall · Destructive winds");
 console.log("PASS header-only hazard display, omitted soft cancellation and automatic return on active reissue");
 // Outlook only enters following verified nil advice, exactly seven cells.
 outlookAvailable=true;cycloneClear=true;
 await page.clock.fastForward(5*60000);
 // The outlook task is scheduled only after the asynchronous advice reply
 // confirms nil. Wait for that reply before advancing the paused clock.
 await page.locator("#cycloneStatus").filter({hasText:"BoM confirmed no current cyclone warnings"}).waitFor({state:"attached",timeout:15000});
 await page.clock.runFor(2000);
 await page.waitForFunction(()=>document.querySelector("#cycloneOutlookRows .outlook-system"),{},{timeout:15000});
 if(!await page.locator("#cycloneOutlookRows").isVisible())await page.clock.runFor(15000);
 await page.locator("#cycloneOutlookRows").waitFor({state:"visible",timeout:10000});
 assert.deepEqual(await page.locator("#cycloneOutlookRows .outlook-probability").allTextContents(),["5%","25%","40%","45%","30%","15%","55%"]);
 assert.equal(await page.locator("#cycloneOutlookRows .outlook-probability").last().evaluate(e=>getComputedStyle(e).backgroundColor),"rgb(227, 79, 51)");
 assert.equal(await page.locator("#hazardHeading").textContent(),"Tropical cyclone outlook");
 assert.equal(await page.locator("#cycloneRows").isVisible(),false);
 const count=outlookRequests;
 await page.clock.runFor(30000);
 assert.equal(outlookRequests,count,"rotation must not fetch forecast");
 // A new warning immediately restores the tested bulletin view.
 cycloneClear=false;
 await page.clock.fastForward(5*60000);
 // Wait for the asynchronous source response before inspecting the current
 // face. The fake clock is paused; advancing before the advice is received
 // can land on the flood face and strand an otherwise valid warning.
 await page.locator("#cycloneRows").getByText("Synthetic cyclone warning").waitFor({state:"attached",timeout:15000});
 if(await page.locator("#floodWarningRows").isVisible())await page.clock.runFor(15000);
 await page.locator("#cycloneRows").getByText("Synthetic cyclone warning").waitFor({timeout:15000});
 assert.equal(await page.locator("#cycloneOutlookRows").isVisible(),false);
 console.log("PASS seven daily half-day maxima, exact BoM colours, shared clock and active advice precedence");
 // A subsequent healthy empty/no-current wind result cannot retain the previous red number.
 windFixture=null;await page.clock.fastForward(10*60000);
 await reading('windPeak','—','');await reading('aimsWindPeak','—','');
 await countColour('aimsWindRows','Destructive mean','—','');await countColour('aimsWindRows','Sustained gale','—','');
 console.log('PASS BoM gust and AIMS mean severity colours, neutral zero/unavailable values, independent refresh and rotation');
 assert.deepEqual(errors,[]);
 await page.close();
}finally{await browser.close();await new Promise(r=>server.close(r));}
