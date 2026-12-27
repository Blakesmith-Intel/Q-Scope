import {loadPowerOutages,DEFAULT_POWER_OUTAGE_REFRESH_MS} from "./context-layers/power-outages-v1.js";
import {wallboardPublishedProviderLga} from "./context-layers/power-outage-published-lga-v1.js?v=20261214-wallboard-list-v1";
import {summariseTopPowerLgas} from "./context-layers/power-outage-lga-ranking-v1.js?v=20261214-geographic-v1";
import {loadFloodRoadClosures} from "./context-layers/flood-road-closures-v1.js";
import {ROAD_OWNERSHIP_SCHEMA} from "./context-layers/road-ownership-report-v1.js";
import {createRiverGaugeLayer} from "./context-layers/river-gauge-wallboard-v1.js?v=20261120-history-v4";
import {DEFAULT_RIVER_GAUGE_REFRESH_MS} from "./context-layers/river-gauges-v1.js";
import {loadPersistedIfdCells} from "./context-layers/rainfall-ifd-aep-v1.js";
import {rainfallReportingStart,validatedRainfallPayload} from "./context-layers/significant-rainfall-source-v1.js?v=20261126-rollover-v1";
import {SIGNIFICANT_RAINFALL_RELAY,SIGNIFICANT_RAINFALL_REFRESH_MS} from "./context-layers/significant-rainfall-operational-v1.js";
import {WIND_OBSERVATION_RELAY} from "./context-layers/qscope-bom-wind-observations-operational-v1.js";
import {WIND_OBS_REFRESH_MS} from "./context-layers/qscope-bom-wind-observation-model-v1.js";
import {isVerifiedActiveBomWarning,isSourceMatchedOfficialWarningPolygon,officialWarningRefreshInterval,hasNewOfficialBoMWarningEdition,WARNING_EDITION_POLL_MS,WARNING_EDITION_RETRY_MS} from "./context-layers/bom-warning-operational-v1.js?v=20261120-warning-transition-v1";
import {fetchLiveCycloneSnapshot,reconcileCycloneProducts,cycloneSystemRows,renderCycloneSystemCard,renderCycloneIndexLinks,cycloneMapCode,cycloneTrackEdition} from "./qscope-cyclone-operational-v1.js?v=20261227-track-revision-v1";
import {summarisePower,summariseRoads,summariseFloods,wallboardFloodHealth,summariseRain,summariseWind,formatCountdown} from "./qscope-wallboard-model-v1.js?v=20261203-hourly-aep-v3";

import {ACTIVATION_REFRESH_MS,refreshActivation,readActivationCache,activationPanelMessage} from "./qscope-sdcc-activation-v1.js?v=20261228-sdcc-v3";
import {wallboardWarningDetails} from "./qscope-wallboard-warning-details-v1.js?v=20261228-v1";

const relay="https://stormtracker-bom-relay.stormtracker-bom-relay.workers.dev";
const $=id=>document.getElementById(id),now=()=>Date.now(),fmt=n=>Number(n).toLocaleString("en-AU");
const time=ms=>new Date(ms).toLocaleTimeString("en-AU",{timeZone:"Australia/Brisbane",hour:"2-digit",minute:"2-digit",hour12:false})+" AEST";
const stamp=ms=>new Date(ms).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false})+" AEST";
const el=(tag,value,cls)=>{const x=document.createElement(tag);if(value!=null)x.textContent=value;if(cls)x.className=cls;return x;};
const set=(id,value)=>{$(id).textContent=value;};
const json=async(url,ms=25000)=>{const r=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(ms)});if(!r.ok)throw Error("HTTP "+r.status);return r.json();};
const statusIds=["ddmgActivationStatus","ldmgActivationStatus","powerStatus","warningStatus","cycloneStatus","windStatus","floodStatus","rainStatus","aepStatus","roadStatus"];
const statusMap=new Map();
for(const id of statusIds){
 const footer=$(id),health=el("span",footer.textContent,"health"),timer=el("span",null,"countdown");
 const value=el("b","—");timer.append(el("small",["warningStatus","cycloneStatus"].includes(id)?"Next check":"Next refresh"),value);
 const detail=id==="warningStatus"?el("small","Full update —"):null;
 if(detail)timer.append(detail);
 footer.replaceChildren(health,timer);statusMap.set(id,{health,timer:value,footer,detail,last:0});
}
function health(id,kind,message,at=0){
 const x=statusMap.get(id);x.health.dataset.kind=kind;
 if(at&&kind!=="error")x.last=at;
 x.health.textContent=message+(x.last?" · "+(kind==="error"?"last successful ":"checked ")+stamp(x.last):"");
 x.footer.closest(".panel").dataset.stale=String(kind==="error");
}
function metrics(id,rows){$(id).replaceChildren(...rows.map(([k,v])=>{const d=el("div");d.append(el("span",k),el("b",v));return d;}));}
function bars(id,rows){
 const max=Math.max(1,...rows.map(x=>x.count??0));
 $(id).replaceChildren(...rows.map(x=>{
  const d=el("div",null,"barline"),track=el("div",null,"track"),i=el("i");
  i.style.width=(100*(x.count??0)/max)+"%";track.append(i);
  d.append(el("span",x.name),el("b",x.count==null?"—":fmt(x.count),""),track);return d;
 }));
}
function pie(id,legendId,rows){
 const total=rows.reduce((s,x)=>s+x.count,0),node=$(id);
 let offset=0;const stops=[];
 for(const r of rows){if(!r.count)continue;const end=offset+100*r.count/total;stops.push(r.color+" "+offset+"% "+end+"%");offset=end;}
 node.style.background=total?"conic-gradient("+stops.join(",")+")":"#294450";
 node.classList.toggle("empty",!total);
 node.setAttribute("aria-label",total?rows.map(r=>r.label+": "+r.count).join("; "):"No verified chart observations");
 $(legendId).replaceChildren(...rows.map(r=>{
  const d=el("div"),swatch=el("i");swatch.style.background=r.color;
  d.append(swatch,el("span",r.label),el("b",fmt(r.count)+(total?" ("+Math.round(r.count*100/total)+"%)":"")));return d;
 }));
}
function unavailable(ids,clear,message){clear();for(const id of ids)health(id,"error",message);}

const tasks=[];
function task(name,interval,ids,run,onError){const t={name,interval,ids,run,onError,next:0,busy:false};tasks.push(t);return t;}
async function execute(t){
 if(t.busy)return;t.busy=true;t.next=now()+t.interval;
 try{await t.run(t);}catch(e){t.onError(e);}finally{t.busy=false;}
}
function tick(){
 const at=now();
 if(rainData&&rainRenderedDay!==rainfallReportingStart(at))renderRain();
 set("boardClock",new Date(at).toLocaleTimeString("en-AU",{timeZone:"Australia/Brisbane",hour12:false}));
 set("boardDate",new Date(at).toLocaleDateString("en-AU",{timeZone:"Australia/Brisbane",weekday:"short",day:"numeric",month:"short",year:"numeric"})+" AEST");
 for(const t of tasks){
  if(!document.hidden&&!t.busy&&at>=t.next)void execute(t);
  for(const id of t.ids){
   const display=statusMap.get(id);
   display.timer.textContent=t.busy?"Updating…":document.hidden?"Paused":formatCountdown(t.next,at);
   if(display.detail)display.detail.textContent="Full update "+(fullDue?formatCountdown(fullDue,at):"—");
  }
 }
}

// Each activation dataset maintains its own last verified snapshot, even
// across restarts. A source outage never creates a verified nil report.
let activationStorage;try{activationStorage=globalThis.localStorage;}catch{}
for(const kind of ["ddmg","ldmg"]){
 let snapshot=readActivationCache(kind,activationStorage);
 const id=kind+"ActivationStatus",rowsId=kind+"ActivationRows";
 function render(){
  const rows=snapshot?.rows??[],primary=snapshot?.mode==="primary",retained=snapshot?.mode==="retained",failed=!snapshot||retained;
  $(rowsId).replaceChildren(...(rows.length?rows.map(r=>{
   const node=el("div",null,"activation-row");node.dataset.stage=r.status;
   const stale=!primary&&(retained||snapshot.mode==="mirror"||r.verifiedAt!==snapshot.checkedAt||r.sourceType||r.transport==="mirror");
   node.dataset.retained=String(!!stale);
   const source=el("a",(r.sourceType?(r.sourceType==="QPS"?"QPS":r.source.replace("Regional Council","RC").replace("Shire Council","SC"))+" · published ":r.transport==="relay"?"SAP relay · checked ":r.transport==="mirror"?"SAP mirror · checked ":"SAP · checked ")+stamp(r.verifiedAt),"activation-source");
   source.href=r.sourceUrl;source.target="_blank";source.rel="noopener noreferrer";source.title=r.source+" · "+new Date(r.verifiedAt).toISOString()+(stale?" · last reported, current status unverified":"");
   node.append(el("span",r.name),el("b",r.status),source);return node;
  }):[el("div",primary?"No current activations":snapshot?"No currently verified activations · last data only":"Activation status unavailable","empty")]));
  if(snapshot?.checkedAt)statusMap.get(id).last=snapshot.checkedAt;
  health(id,failed?"error":primary?"ok":"warning",activationPanelMessage(snapshot,failed),primary?snapshot.checkedAt:0);
 }
 if(snapshot)render();
 task(kind+"-activations",ACTIVATION_REFRESH_MS,[id],async()=>{
  snapshot=await refreshActivation(kind,snapshot,{storage:activationStorage});
  render();
 },()=>{if(snapshot)snapshot={...snapshot,mode:"retained"};render();});
}

function renderPowerLgas(state){
 const ranking=summariseTopPowerLgas(state);
 bars("powerLgaRows",ranking.rows);
 const message=ranking.status==="unavailable"?"Provider LGA listing unavailable":ranking.status==="partial"?"Partial provider LGA listing":ranking.status==="retained"?"Last verified provider LGA listing":ranking.rows.length?"Provider-published customer counts":"Nil reported";
 set("powerLgaStatus",message+(ranking.at?" · "+stamp(Date.parse(ranking.at)):""));
}
function clearPower(){set("powerTotal","—");set("powerEvents","");bars("powerRows",[]);}
task("power",DEFAULT_POWER_OUTAGE_REFRESH_MS,["powerStatus"],async()=>{
 // Start both independent reads on the existing schedule. Neither depends on
 // the other's success, and the council list requires no map geometry.
 const lgaUpdate=wallboardPublishedProviderLga.refresh().then(renderPowerLgas,()=>renderPowerLgas(null));
 try{
 const report=summarisePower(await loadPowerOutages());
 set("powerTotal",fmt(report.total.customers));set("powerEvents",fmt(report.total.outages)+" distinct unplanned incidents · Energex / Ergon only"+(report.partial?" · partial coverage":""));
 bars("powerRows",report.rows.map(r=>({name:r.provider+(r.state==="ok"?"":" · "+r.state),count:r.state==="unavailable"?null:r.customers})));
 health("powerStatus",report.partial?"warning":"ok",report.partial?"Partial provider coverage · verified subtotal only":"Energex / Ergon only",now());
 }finally{await lgaUpdate;}
},()=>unavailable(["powerStatus"],clearPower,"Provider data unavailable"));

let roadOwnership=null,ownershipAt=0;
function clearRoads(){set("roadTotal","—");set("roadUnverified","");bars("roadRows",[]);}
task("roads",5*60000,["roadStatus"],async()=>{
 const due=!ownershipAt||now()-ownershipAt>=10*60000;
 const requests=[loadFloodRoadClosures(),due?json(relay+"/road-ownership-report"):Promise.resolve(roadOwnership)];
 const [closures,ownership]=await Promise.allSettled(requests);
 if(due){
  const v=ownership.status==="fulfilled"?ownership.value:null;
  roadOwnership=v?.schema===ROAD_OWNERSHIP_SCHEMA&&v.entries&&typeof v.entries==="object"&&!Array.isArray(v.entries)&&Object.keys(v.entries).length?v:null;
  ownershipAt=now();
 }
 if(closures.status!=="fulfilled")throw closures.reason;
 const s=summariseRoads(closures.value.payload.features,roadOwnership);
 set("roadTotal",roadOwnership?fmt(s.total):"—");
 bars("roadRows",roadOwnership?s.rows:[]);
 set("roadUnverified",fmt(s.unverified)+" unverified ownership · excluded from state total");
 health("roadStatus",!roadOwnership||s.unverified?"warning":"ok",roadOwnership?"QLDTraffic · ownership checked "+time(ownershipAt):"Road ownership unavailable · no state total",now());
},()=>unavailable(["roadStatus"],clearRoads,"Road closure feed unavailable"));

let grid={schema:"StormTrackerBoM2016IFDCellsV1",source:"BoM verified IFD",cells:loadPersistedIfdCells()},gridAt=0,rainData=null,rainAt=0,rainRenderedDay=null;
function clearRain(){set("rainPeak","—");set("rainStation","");metrics("rainRows",[]);pie("aepPie","aepLegend",[]);set("aepTotal","Awaiting since-9-am data");set("aepDayPeak","—");set("aepDayCoverage","No current since-9-am data verified");pie("aepHourPie","aepHourLegend",[]);set("aepHourTotal","Hourly rainfall data unavailable");set("aepHourCoverage","No current hourly data verified");set("aepHourPeak","—");}
async function getGrid(){
 if(gridAt&&now()-gridAt<15*60000)return;
 gridAt=now();
 try{
  const g=await json("https://raw.githubusercontent.com/Blakesmith-Intel/StormTracker/radar-ftp-feed/ifd.json",15000);
  if(g?.schema!=="StormTrackerBoM2016IFDCellsV1"||!g.source?.includes("BoM IFD")||!g.cells)throw Error("Invalid IFD");
  for(const [key,node] of Object.entries(g.cells)){
   const old=grid.cells[key];
   if(!old||Date.parse(node?.verifiedUtc??"")>Date.parse(old?.verifiedUtc??""))grid.cells[key]=node;
  }
  grid.source=g.source;
 }catch{/* Existing verified exact-cell cache is retained; no fabricated rarity. */}
}
function renderRain(){
 if(!rainData)return;
 rainRenderedDay=rainfallReportingStart(now());
 const s=summariseRain(rainData,grid,now());
 set("rainPeak",s.peak?s.peak.mm.toFixed(1)+" mm":"—");set("rainStation",s.peak?s.peak.name+" · "+stamp(Date.parse(s.peak.sourceCreatedAt)):"No verified observations");
 metrics("rainRows",[["Gauges reporting",fmt(s.total)],["50+ mm gauges",fmt(s.notable)],["100+ mm gauges",fmt(s.heavy)],["Highest 24h to 9 am",s.peak24?s.peak24.mm.toFixed(1)+" mm":"—"]]);
 pie("aepPie","aepLegend",s.aep);
 set("aepDayPeak",s.peak?s.peak.mm.toFixed(1)+" mm · "+s.peak.name:"—");
 set("aepDayCoverage",s.total?fmt(s.total)+" reporting · "+fmt(s.wet)+" wet gauges":"No current since-9-am observations");
 set("aepTotal",fmt(s.notable)+" gauges ≥50 mm · "+fmt(s.unknown)+" IFD unverified");
 pie("aepHourPie","aepHourLegend",s.hourly.aep);
 const h=s.hourly;
 set("aepHourPeak",h.peak?h.peak.mm.toFixed(1)+" mm · "+h.peak.name:"—");
 set("aepHourCoverage",h.total?fmt(h.total)+" reporting · "+fmt(h.wet)+" wet gauges":"No current hourly observations");
 set("aepHourTotal",!h.total?"Hourly rainfall unavailable":(h.notable?fmt(h.notable)+" Notable+":"No verified Notable+ rainfall")+" · "+fmt(h.unverified)+" IFD unverified");
 if(h.total&&!h.included){
  $("aepHourPie").setAttribute("aria-label","No hourly observations meeting chart eligibility");
 }
 const partial=s.failed||s.stale||!s.total;
 health("rainStatus",partial?"warning":"ok",partial?"Partial coverage / stale values excluded":"BoM network · includes border gauges",rainAt);
 const aepPartial=partial||s.hourly.stale||!s.hourly.total;
 const missingIfd=s.unknown||s.hourly.unverified;
 health("aepStatus",aepPartial||missingIfd?"warning":"ok",
  [aepPartial?"Partial coverage / stale values excluded":"BoM design depths · both periods",
   missingIfd?"Exact-cell IFD unavailable for some gauges":""].filter(Boolean).join(" · "),rainAt);
}
task("rain",SIGNIFICANT_RAINFALL_REFRESH_MS,["rainStatus","aepStatus"],async()=>{
 const [data]=await Promise.all([json(SIGNIFICANT_RAINFALL_RELAY),getGrid()]);
 if(data?.format!=="StormTrackerSignificantRainfallV1"||!["since9am","last24Hours","lastHour"].every(k=>Array.isArray(data.observations?.[k])))throw Error("Invalid rainfall source");
 rainData=validatedRainfallPayload(data,rainData);rainAt=now();renderRain();
},()=>{rainData=null;unavailable(["rainStatus","aepStatus"],clearRain,"BoM rainfall source unavailable");});

let windData=null,windAt=0;
function clearWind(){set("windPeak","—");set("windStation","");metrics("windRows",[]);}
function renderWind(){
 if(!windData)return;const s=summariseWind(windData);
 set("windPeak",s.peak?Math.round(s.peak.todayMaximumGustKmh)+" km/h":"—");
 set("windStation",s.peak?s.peak.name+" · "+(s.peak.todayMaximumGustUtc&&Number.isFinite(Date.parse(s.peak.todayMaximumGustUtc))?
  "peak at "+time(Date.parse(s.peak.todayMaximumGustUtc)):"peak time unavailable"):"No verified peak reported");
 metrics("windRows",[["Qualifying stations",fmt(s.qualifying)],["Destructive",fmt(s.counts.destructive)],["Damaging",fmt(s.counts.damaging)],["Sustained gale",fmt(s.counts.gale)]]);
 health("windStatus",s.total?"ok":"warning",s.total?fmt(s.total)+" current stations · measured values, not forecasts":"No current station measurements",windAt);
}
task("winds",WIND_OBS_REFRESH_MS,["windStatus"],async()=>{
 const data=await json(WIND_OBSERVATION_RELAY,24000);
 if(data?.format!=="QScopeBoMWindObservationsV1"||!Array.isArray(data.observations))throw Error("Invalid wind product");
 windData=data.observations;windAt=now();renderWind();
},()=>{windData=null;unavailable(["windStatus"],clearWind,"BoM observed winds unavailable");});

let catalogue=null,catalogueAt=0,floodStatus=null,floodLayer;
function renderFlood(){
 if(!floodLayer?.lastLoadedAt)return;
 const s=summariseFloods(floodLayer.sourceFeatures,floodLayer.features,catalogue);
 pie("floodPie","floodLegend",s.rows);
 set("floodTotal",fmt(s.notable)+" current flood signals · "+fmt(s.crossings)+" crossings reached"+(s.staleSignals?" · "+fmt(s.staleSignals)+" stale signals":""));
 const cov=floodLayer.crossingCoverage;
 const state=wallboardFloodHealth(floodStatus??{},cov??{},s);
 health("floodStatus",state.kind,state.message,floodLayer.lastLoadedAt);
}
floodLayer=createRiverGaugeLayer({onUpdate:()=>renderFlood(),onStatus:s=>{if(s.kind!=="loading"){floodStatus=s;renderFlood();}}});
async function getCrossings(){
 if(catalogue||now()-catalogueAt<15*60000&&catalogueAt)return;
 catalogueAt=now();
 try{const data=await json(relay+"/river-crossing-heights",20000);
  if(data?.schema!=="StormTrackerBoMQldCrossingHeightsV1"||Object.keys(data.entries??{}).length<40||data.sourceDate!=="2022-01-05")throw Error("Invalid crossings");
  catalogue=data;floodLayer.setCrossingCatalogue(data);
 }catch{/* No invented crossing thresholds. */}
}
task("flood",DEFAULT_RIVER_GAUGE_REFRESH_MS,["floodStatus"],async()=>{
 // Same existing flood engine, history budget and persistent station caches.
 floodLayer.enableBackgroundHistoryChecks();
 await Promise.all([floodLayer.refresh(),getCrossings()]);renderFlood();
},()=>{if(!floodLayer.lastLoadedAt){pie("floodPie","floodLegend",[]);set("floodTotal","No verified flood data");}health("floodStatus","error","BoM river observations unavailable",floodLayer.lastLoadedAt);});

const codes=[["IDQ21033","Regional thunderstorms"],["IDQ21035","Detailed SEQ thunderstorms"],["IDQ21037","Severe weather 1"],["IDQ21038","Severe weather 2"]];
const active=p=>["active","geometry-unavailable","listed-active"].includes(p?.status);
const clear=p=>["no-active","cancelled"].includes(p?.status);
let warnings=[],cells=[],products={},warningAt=0,fullDue=0,recoveryPolls=0,temporaryFailures=0,editionKey="",editionAt=0,warningRenderKey="";
function clearWarnings(){warningRenderKey="";set("thunderCount","—");set("weatherCount","—");$("warningRows").replaceChildren(el("div","Official warning status unavailable · no all-clear implied"));}
function renderWarnings(){
 const at=now(),current=Object.fromEntries(Object.entries(products).map(([k,p])=>[k,active(p)&&p.expiresUtc&&Date.parse(p.expiresUtc)<=at?{status:"unavailable"}:p]));
 const count=range=>{const p=range.map(([k])=>current[k]);const n=p.filter(active).length;return p.every(x=>active(x)||clear(x))?String(n):n?n+"+":"—";};
 set("thunderCount",count(codes.slice(0,2)));set("weatherCount",count(codes.slice(2)));
 $("thunderCount").parentElement.dataset.active=String(codes.slice(0,2).some(([k])=>active(current[k])));
 $("weatherCount").parentElement.dataset.active=String(codes.slice(2).some(([k])=>active(current[k])));
 const list=[];
 for(const [k,name] of codes){
  const p=current[k];if(clear(p))continue;
  const d=el("div"),line=el("b",name+" · "+k);d.append(line);
  if(active(p)){
   const w=warnings.filter(x=>x.productCode===k&&isVerifiedActiveBomWarning(x,at));
   const detail=wallboardWarningDetails(k,p,w,{now:at});
   d.className="warning-card";
   if(detail.headline)d.append(el("strong",detail.headline,"warning-headline"));
   if(detail.highEnd.length)d.append(el("b",detail.highEnd.join(" · "),"warning-high-end"));
   if(detail.hazards.length)d.append(el("span",detail.hazards.join(" · "),"warning-hazards"));
   if(detail.issued||detail.expires)d.append(el("small",[detail.issued?"Issued "+stamp(Date.parse(detail.issued)):"",detail.expires?"Valid to "+stamp(Date.parse(detail.expires)):""].filter(Boolean).join(" · "),"warning-time"));
   if(detail.bulletin?.area)d.append(el("span",detail.bulletin.area,"warning-area"));
   if(detail.keyLines.length){
    const highlights=el("div",null,"warning-highlights");
    for(const sentence of detail.keyLines)highlights.append(el("p",sentence));
    d.append(highlights);
   }else d.append(el("span","Bulletin text unavailable · showing verified source hazards and areas","warning-time"));
   if(detail.dd.length)d.append(el("span","DDMG: "+detail.dd.join(", "),"warning-area"));
   if(detail.lg.length)d.append(el("span","LDMG / LGA: "+detail.lg.join(", ")+(detail.areaPartial?" · partial intersections":""),"warning-area"));
   d.append(el("small",p.geometryUpdatePending&&w.length?w.length+" last published polygon(s) · update pending":w.length?w.length+" verified polygon(s)":"Polygon awaiting verification","warning-time"));
   if(k==="IDQ21035"){const dangerous=cells.filter(x=>x.veryDangerous===true&&Date.parse(x.expiresUtc)>at).length;if(dangerous)d.append(el("b",dangerous+" VERY DANGEROUS storm cells","warning-high-end"));}
   if(detail.bulletin){
    const more=el("details",null,"warning-full-bulletin");more.append(el("summary","Full BoM bulletin and advice"),el("p",detail.bulletin.description));
    if(detail.bulletin.instruction)more.append(el("p",detail.bulletin.instruction));d.append(more);
   }
   const link=el("a","Official BoM warning","warning-link");link.href=detail.url;link.target="_blank";link.rel="noopener noreferrer";d.append(link);
  }else d.append(el("span","Status unverified"));
  list.push(d);
 }
 const allClear=codes.every(([k])=>clear(current[k]));
 const renderKey=JSON.stringify([current,warnings.map(({geometry,...metadata})=>metadata),cells.filter(x=>Date.parse(x.expiresUtc)>at).map(x=>[x.id,x.veryDangerous])]);
 if(renderKey!==warningRenderKey){warningRenderKey=renderKey;$("warningRows").replaceChildren(...(list.length?list:[el("div",allClear?"No current severe weather or thunderstorm warnings":"Awaiting official verification")]));}
 health("warningStatus",codes.every(([k])=>clear(current[k])||(current[k]?.status==="active"&&!current[k]?.geometryUpdatePending&&warnings.some(w=>w.productCode===k&&isVerifiedActiveBomWarning(w,at))))?"ok":"warning",allClear?"BoM confirmed no current products":"BoM bulletin & verified warning areas",warningAt);
}
async function fullWarnings({force=false}={}){
 try{
  const d=await json(relay+"/bom-official-warning-polygons"+(force?"?force=1":""),27000);
  if(d?.schema==="StormTrackerOfficialBoMWarningPolygonsV1") updateCycloneWarnings(d.cycloneWarnings);
  if(d?.schema!=="StormTrackerOfficialBoMWarningPolygonsV1"||!Array.isArray(d.warnings)||!["active","no-verified-current-polygons","partial-source-unavailable"].includes(d.status))throw Error("Invalid warning source");
  warnings=d.warnings.filter(w=>isVerifiedActiveBomWarning(w,now())&&isSourceMatchedOfficialWarningPolygon(w));
  cells=(d.stormCells??[]).filter(c=>c.official===true&&c.issuer==="Bureau of Meteorology"&&c.sourceProduct==="IDQ65652"&&Date.parse(c.expiresUtc)>now());
  products=d.products??{};warningAt=now();temporaryFailures=0;
  const interval=officialWarningRefreshInterval({products,warnings,recoveryPolls,temporaryFailures});
  recoveryPolls=interval===120000?recoveryPolls+1:0;fullDue=now()+interval;renderWarnings();
 }catch(e){
  products={};warnings=[];cells=[];temporaryFailures=Math.min(3,temporaryFailures+1);
  fullDue=now()+officialWarningRefreshInterval({products,warnings,recoveryPolls,temporaryFailures});
  unavailable(["warningStatus"],clearWarnings,"BoM warnings unavailable");
  if(!cycloneCheckedAt||now()-cycloneCheckedAt>120000) updateCycloneWarnings(null);
 }
}
task("warnings",WARNING_EDITION_POLL_MS,["warningStatus"],async()=>{
 if(now()>=fullDue){await fullWarnings();return;}
 try{
  const d=await json(relay+"/bom-official-warning-editions",14000);
  updateCycloneWarnings(d?.schema==="QScopeBoMWarningEditionsV1"?d.cycloneWarnings:null);
  if(hasNewOfficialBoMWarningEdition(d,products,warnings,cells)){
   const key=JSON.stringify({active:d.activeCodes,products:d.products});
   if(key!==editionKey||now()-editionAt>=WARNING_EDITION_RETRY_MS){editionKey=key;editionAt=now();await fullWarnings({force:true});return;}
  }
 }catch{/* Failed metadata-only probe is not a cancellation. */
  updateCycloneWarnings(null);
 }
 renderWarnings();
},()=>unavailable(["warningStatus"],clearWarnings,"BoM warnings unavailable"));

// The cyclone product feed is authoritative for its own current advice and
// forecast. Warning-index metadata is useful only as a fallback; it must not
// discard valid product data or control the dedicated refresh schedule.
let cycloneCheckedAt=0,cycloneState=null,cycloneData=null,cycloneFetchFailed=false,cycloneRenderKey="";
function renderCyclones(){
 const rows=$("cycloneRows"),at=now(),systems=cycloneSystemRows(cycloneData,{nowMs:at});
 const matched=systems.flatMap(({advice:a,storm:s})=>[...(a?[a.productId]:[]),...(s?.trackMapUrl?[s.productId]:a&&s&&s.geometrySource!=="advice-polygons-only"?[cycloneMapCode(a)]:[])]);
 const clear=cycloneData?.adviceStatus==="no-active-products"&&cycloneData?.trackStatus==="no-active-products"&&!cycloneFetchFailed;
 const currentIndex=cycloneState&&at-Date.parse(cycloneState.checkedUtc)<=20*60000?cycloneState:null;
 const key=JSON.stringify([systems.map(({advice,storm,areaGroups})=>[advice?.sourceSha256,areaGroups,cycloneTrackEdition(storm),storm?.geometrySource,storm?.features?.filter(f=>!f.expiresUtc||Date.parse(f.expiresUtc)>at).map(f=>f.role)]),clear,currentIndex?.headlines,currentIndex?.trackMaps,cycloneFetchFailed]);
 if(key!==cycloneRenderKey){
  cycloneRenderKey=key;
  const cards=systems.map(x=>renderCycloneSystemCard(document,x));
  const links=clear?[]:renderCycloneIndexLinks(document,currentIndex,matched);
  const empty=clear?el("div","No current warnings","cyclone-clear"):
   el("div","Cyclone details unavailable · check current BoM warnings","empty");
  if(!clear&&!cards.length&&!links.length){
   const link=el("a","Open official BoM cyclone warnings");link.href="https://www.bom.gov.au/weather-and-climate/specialised-forecasts-and-observations/tropical-cyclone";link.target="_blank";link.rel="noopener noreferrer";empty.append(document.createElement("br"),link);
  }
  rows.replaceChildren(...(cards.length||links.length?[...cards,...links]:[empty]));
 }
 const partial=cycloneFetchFailed||!cycloneData||cycloneData.adviceStatus!=="active"||cycloneData.trackStatus!=="active"||systems.some(x=>!x.advice||!x.storm||(x.advice.warningAreaStatus!=="verified"&&!x.storm.features.some(f=>["watch_area","warning_area"].includes(f.role))));
 health("cycloneStatus",clear?"ok":systems.length?partial?"warning":"ok":"warning",
  clear?"BoM confirmed no current cyclone products":cycloneFetchFailed?"Latest check failed · unexpired verified products retained":systems.length?partial?"BoM cyclone products · partial source coverage":"BoM current cyclone products":"Cyclone details not verified",cycloneCheckedAt);
}
function updateCycloneWarnings(value){
 const at=Date.parse(value?.checkedUtc),valid=Number.isFinite(at)&&at<=now()+300000&&now()-at<=20*60000;
 const heads=Array.isArray(value?.headlines)?value.headlines:null;
 if(valid&&heads&&((value.status==="no-active"&&heads.length===0)||
  (value.status==="active"&&heads.length&&heads.every(w=>typeof w?.headline==="string"&&w.headline.trim())))){
  cycloneState=value;
 }
 // A transient index failure or headline formatting change never deletes detail.
 renderCyclones();
}
task("cyclone",5*60000,["cycloneStatus"],async(t)=>{
 const data=await fetchLiveCycloneSnapshot(fetch,{nowMs:now()});
 // Retain independently current last verified components if only one upstream
 // product failed. An explicit verified all-clear supersedes retained data.
 const failed=data.adviceStatus==="unavailable"||data.trackStatus==="unavailable";
 cycloneData=reconcileCycloneProducts(cycloneData,data,{nowMs:now()});
 cycloneFetchFailed=failed;
 if(!failed)cycloneCheckedAt=now();
 if(failed)t.next=now()+60000;
 renderCyclones();
},()=>{cycloneFetchFailed=true;const t=tasks.find(x=>x.name==="cyclone");if(t)t.next=now()+60000;renderCyclones();});
const cycloneExpiryTimer=setInterval(()=>{if(cycloneData)renderCyclones();},15000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)tick();});
const clock=setInterval(tick,1000);
window.addEventListener("pagehide",()=>{clearInterval(clock);clearInterval(cycloneExpiryTimer);floodLayer.stop();},{once:true});
tick();



