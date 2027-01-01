// Real browser, actual packaged wallboard and map controls/runtime. Source
// observations are deterministic fixtures; all depths are from the packaged
// official catalogue. No live BoM or Cloudflare requests are made.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
import {RARE_ODDS,rareComparisonMinutes} from '../_site/src/context-layers/rainfall-rare-table-v1.js';
import {unverifiedApprovedRareLocations} from '../_site/src/context-layers/rainfall-rare-catalogue-v1.js';
import {rainfallWindowMinutes} from '../_site/src/context-layers/rainfall-ifd-aep-v1.js';
const root=resolve('_site'),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const grid=JSON.parse(await readFile(root+'/data/rare-rainfall.json','utf8'));
const html=await readFile(root+'/live3d-operational-v9.html','utf8');
// The packaged map keeps plain source groups in every control/card and
// agency provenance in reporting/link text, rather than renaming products.
for(const label of ["Land &amp; coastal wind gusts","Marine observations</label>","Marine rainfall</label>","Land &amp; coastal · Significant rain</label>","LAND &amp; COASTAL WIND OBSERVATION","MARINE RAINFALL OBSERVATION","LAND &amp; COASTAL RAINFALL OBSERVATION","Land &amp; coastal totals report","Marine rainfall report"]){
 assert(html.includes(label),"Packaged map missing observation label: "+label);
}
assert(html.includes("AUSTRALIAN INSTITUTE OF MARINE SCIENCE")&&html.includes("OFFICIAL BoM STATION OBSERVATIONS"));
const fragment=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start))+end.length);
const mapFixture='<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/src/single-interface-v1.css"></head><body><div id="controls">'+fragment('<!-- SIG_RAIN_ROW_START -->','<!-- SIG_RAIN_ROW_END -->')+'</div>'+fragment('<section id="significantRainfallInfo"','</section>')+fragment('<dialog id="significantRainfallReport"','</dialog>')+'<div id="map"><canvas width="500" height="300"></canvas></div></body></html>';
const server=createServer(async(req,res)=>{
 try{
  const path=new URL(req.url,'http://localhost').pathname;
  if(path==='/rare-map-fixture'){res.writeHead(200,{'Content-Type':'text/html'});return res.end(mapFixture);}
  const file=resolve(root,'.'+path);if(!file.startsWith(root+'/'))throw Error('path');
  const data=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});res.end(data);
 }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true});
const at=new Date(Date.now()-60000).toISOString(),actual=rainfallWindowMinutes('since9am',at),comparison=rareComparisonMinutes(actual)||60;
const node=Object.values(grid.cells).find(n=>[60,comparison].every(d=>RARE_ODDS.every((o,i)=>i===0||n.depthsMmByMinutes[String(d)][o]>n.depthsMmByMinutes[String(d)][RARE_ODDS[i-1]])));
assert(node);
const obs=(id,period,mm,other={})=>({id:String(id),name:'Fixture '+id,period,mm,latitude:node.latitude,longitude:node.longitude,sourceCreatedAt:at,region:'seast',...other});
const periodRows=(period,d)=>[...RARE_ODDS.map((o,i)=>obs(10001+i,period,node.depthsMmByMinutes[String(d)][o])),
 obs(10006,period,100,{latitude:-21.9875,longitude:155.9875}),obs(10007,period,0)];
const rainfall={format:'StormTrackerSignificantRainfallV1',checkedAt:at,observations:{since9am:periodRows('since9am',comparison),lastHour:periodRows('lastHour',60),last24Hours:[]},failed:[]};
const ses=JSON.parse(await readFile(root+'/data/qld-rainfall-ses-regions-v1.json','utf8'));
const basins=JSON.parse(await readFile(root+'/data/qld-rainfall-basins-v1.json','utf8'));
for(const r of rainfall.observations.lastHour){
 if(r.id!=='10004')ses.stations[r.id]={latitude:r.latitude,longitude:r.longitude,region:'Brisbane Region',assignment:r.id==='10002'?'nearest':'within',state:r.id==='10002'?'NSW':'QLD',crossBorder:r.id==='10002',distanceKm:10};
 basins.stations[r.id]={latitude:r.latitude,longitude:r.longitude,basin:'Fixture basin '+r.id};
}
const peak=rainfall.observations.lastHour.slice().sort((a,b)=>b.mm-a.mm||a.id.localeCompare(b.id))[0];
const requests=[];
async function route(page){
 await page.route('**/*',r=>{
  const url=r.request().url();
  if(url.startsWith(origin+'/data/qld-rainfall-ses-regions-v1.json'))return r.fulfill({json:ses});
  if(url.startsWith(origin+'/data/qld-rainfall-basins-v1.json'))return r.fulfill({json:basins});
  if(url.startsWith(origin+'/'))return r.continue();
  requests.push(url);
  if(url.includes('/qld-significant-rainfall'))return r.fulfill({json:rainfall,headers:{'Access-Control-Allow-Origin':'*'}});
  if(url.includes('/rare-rainfall-reference-v1/rare-rainfall.json'))return r.fulfill({json:grid,headers:{'Access-Control-Allow-Origin':'*'}});
  return r.abort();
 });
}
try{
 // Visit actual dashboard and check chart totals plus all elements remain
 // inside the tile at the wallboard resolutions and on mobile.
 const page=await browser.newPage({viewport:{width:1920,height:1080}});await route(page);
 await page.goto(origin+'/dashboard.html',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>document.querySelector('#aepHourTotal')?.textContent==='5 verified Rare · 1 unrated');
 await page.waitForFunction(expected=>document.querySelector('#aepHourCoverage')?.textContent===expected,'Fixture basin '+peak.id+' catchment');
 assert.equal(await page.locator('#aepHourLegend>div').count(),5);
 assert.deepEqual(await page.locator('#aepHourLegend>div>span').allTextContents(),['1 in 100','1 in 200','1 in 500','1 in 1,000','1 in 2,000']);
 assert.deepEqual(await page.locator('#aepHourLegend>div>b').allTextContents(),Array(5).fill('1 (20%)'));
 assert.equal(await page.locator('#aepLegend>div').count(),5);
 for(const gap of unverifiedApprovedRareLocations(grid))assert.match(await page.locator('#aepStatus').getAttribute('title'),new RegExp(gap.name));
 for(const [width,height] of [[1920,1080],[1363,768],[1280,720],[2560,1440],[390,844]]){
  await page.setViewportSize({width,height});
  const clipped=await page.evaluate(()=>{
   const body=document.querySelector('#aep .body'),b=body.getBoundingClientRect();
   return [...body.querySelectorAll('.legend>div,.callout,.aep-observed,.pie')].filter(e=>{
    const r=e.getBoundingClientRect();return r.top<b.top-1||r.bottom>b.bottom+1||r.left<b.left-1||r.right>b.right+1||!r.height;
   }).map(e=>e.id||e.textContent);
  });
  assert.deepEqual(clipped,[],width+'×'+height);
 }
 await page.close();
 const map=await browser.newPage({viewport:{width:1280,height:720},acceptDownloads:true});
 await route(map);await map.goto(origin+'/rare-map-fixture');
 // Only the Cesium API is stubbed: mount the real operational module with
 // real packaged controls, source transport and registry assets.
 await map.evaluate(async()=>{
  const {initialiseOperationalSignificantRainfall}=await import('/src/context-layers/significant-rainfall-rare-operational-v1.js');
  class FakeSource{constructor(name){this.name=name;this.entities={values:[],add(e){this.values.push(e);return e;},removeAll(){this.values=[]},suspendEvents(){},resumeEvents(){}};}}
  let hit=null;const dataSources=[];
  const c={CustomDataSource:FakeSource,Cartesian3:{fromDegrees:(longitude,latitude)=>({longitude,latitude})}};
  const viewer={container:document.querySelector('#map'),dataSources:{add(s){dataSources.push(s);return s},raiseToTop(){}},scene:{canvas:document.querySelector('canvas'),requestRender(){},drillPick(){return hit?[{id:hit}]:[]},pick(){return hit?{id:hit}:null}}};
  const layer=initialiseOperationalSignificantRainfall({viewer,CesiumRef:c});
  window.rareFixture={layer,dataSources,select(id){hit=dataSources.flatMap(s=>s.entities.values).find(e=>e.stormTrackerRainGaugeId===id);return layer.pickAt({});}};
  layer.setPeriod('lastHour');layer.setVisible(true);await layer.refresh(true);
 });
 // Catalogue loads independently of the measured observations.
 await map.waitForFunction(()=>window.rareFixture.layer.features.filter(x=>x.rare.odds).length===5);
 const pins=await map.evaluate(()=>window.rareFixture.dataSources.flatMap(s=>s.entities.values).map(e=>({position:e.position,id:e.stormTrackerRainGaugeId,image:e.billboard.image})));
 for(const id of ['10001','10002','10003','10004','10005']){
  const pin=pins.find(e=>e.id===id);assert(pin);assert.deepEqual(pin.position,{longitude:node.longitude,latitude:node.latitude});assert.match(decodeURIComponent(pin.image),/≥1:/);
 }
 assert.match(decodeURIComponent(pins.find(x=>x.id==='10006').image),/Unrated/);
 assert.equal(await map.evaluate(()=>window.rareFixture.select('10005')),true);
 assert.match(await map.locator('#significantRainfallInfoRows').innerText(),/1 in 2,000/);
 assert.match(await map.locator('#significantRainfallInfoRows').innerText(),/1 h published row/);
 assert.equal(await map.getByText('Official BoM Rare depth table',{exact:true}).count(),1);
 await map.locator('#openRainfallAepReport').click();
 assert.match(await map.locator('#significantRainfallReportTitle').textContent(),/Land & coastal Rare rainfall benchmark/);
 await map.waitForFunction(()=>document.querySelector('#significantRainfallReportSummary').textContent.includes('5 stations meeting'));
 assert.equal(await map.locator('#significantRainfallReportRows li').count(),5);
 for(const gap of unverifiedApprovedRareLocations(grid)){
  assert.match(await map.locator('#rareReferenceExceptions').textContent(),new RegExp(gap.name));
  assert.match(await map.locator('#significantRainfallReportStatus').textContent(),new RegExp(gap.name));
 }
 const download=map.waitForEvent('download');await map.locator('#exportSignificantRainfallReport').click();const file=await download;
 const exported=await readFile(await file.path(),'utf8');assert.match(exported,/land &amp; coastal Rare rainfall benchmarks \(BoM\)/);assert.match(exported,/Official BoM Rare depth table/);assert.match(exported,/1 h published row/);
 assert.match(exported,/Fixture 10005/);assert.doesNotMatch(exported,/Fixture 10002|Fixture 10004/);
 assert(!requests.some(x=>x.includes('/qld-ifd-point')||x.includes('/ifd.json')));
 await map.evaluate(()=>window.rareFixture.layer.stop());
 await map.close();console.log('PASS packaged Chromium Rare pies, five-category fit, real map popup/markers, report/export, no IFD requests');
}finally{await browser.close();await new Promise(r=>server.close(r));}
