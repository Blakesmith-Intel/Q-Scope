import {TRANSPORT_REFRESH_MS,TRANSPORT_COLOURS,createTransportStore,transportFace,transportSummary,transportEmptyMessage} from "./context-layers/qscope-transport-model-v1.js?v=20261231-nil-status-v1-source-health-v1";
import {projectLdmgActivation} from "./context-layers/qscope-ldmg-identity-v1.js?v=20261228-verified-identity-v1";
import {loadPowerOutages,DEFAULT_POWER_OUTAGE_REFRESH_MS} from "./context-layers/power-outages-v1.js";
import {sharedIndependentPowerLga} from "./context-layers/power-outage-published-lga-v1.js?v=20270101-wallboard-single-lga-v1-primary-lga-v1-independent-v1";
import {summariseTopPowerLgas} from "./context-layers/power-outage-lga-ranking-v1.js?v=20270101-wallboard-single-lga-v1-primary-lga-v1-independent-v1";
import {loadFloodRoadClosures} from "./context-layers/flood-road-closures-v1.js";
import {ROAD_OWNERSHIP_SCHEMA} from "./context-layers/road-ownership-report-v1.js";
import {createRiverGaugeLayer} from "./context-layers/river-gauge-wallboard-v1.js?v=20261120-history-v4";
import {DEFAULT_RIVER_GAUGE_REFRESH_MS} from "./context-layers/river-gauges-v1.js";
import {createRareCatalogue,unverifiedApprovedRareLocations} from "./context-layers/rainfall-rare-catalogue-v1.js";
import {SES_REGION_REGISTRY_URL,validSESRegionRegistry} from "./context-layers/rainfall-ses-region-v1.js";
import {RAINFALL_BASIN_REGISTRY_URL} from "./context-layers/rainfall-catchment-v1.js";
import {rainfallReportingStart,validatedRainfallPayload} from "./context-layers/significant-rainfall-source-v1.js?v=20261126-rollover-v1";
import {SIGNIFICANT_RAINFALL_RELAY,SIGNIFICANT_RAINFALL_REFRESH_MS} from "./context-layers/significant-rainfall-operational-v1.js";
import {WIND_OBSERVATION_RELAY} from "./context-layers/qscope-bom-wind-observations-operational-v1.js";
import {WIND_OBS_REFRESH_MS,windReadingColour,windCountColour} from "./context-layers/qscope-bom-wind-observation-model-v1.js?v=20270101-wind-colours-v1";
import {AIMS_REFRESH_MS,fetchAimsMarine,summariseAims} from "./context-layers/qscope-aims-marine-observations-v1.js";
import {AIMS_RAIN_REFRESH_MS,fetchAimsRainfall,summariseAimsRain} from "./context-layers/qscope-aims-rainfall-v1.js";
import {isVerifiedActiveBomWarning,isSourceMatchedOfficialWarningPolygon,officialWarningRefreshInterval,hasNewOfficialBoMWarningEdition,WARNING_EDITION_POLL_MS,WARNING_EDITION_RETRY_MS} from "./context-layers/bom-warning-operational-v1.js?v=20261120-warning-transition-v1";
import {fetchLiveCycloneSnapshot,cycloneSystemRows} from "./qscope-cyclone-operational-v1.js?v=20261227-track-revision-v1-ldmg-identity-v1";
import {summarisePower,powerLgaDisplay,summariseRoads,summariseFloods,wallboardFloodHealth,summariseRain,combinedRainfallTopFive,aepPeakCatchment,summariseWind,formatCountdown} from "./qscope-wallboard-model-v1.js?v=20270101-current-flood-signals-aep-catchment-v1-combined-rain-top10-v1-flood-top10-v1-top5-readability-v1";

import {ACTIVATION_REFRESH_MS,refreshActivation,readActivationCache,activationPanelMessage,activationDisplayGroups} from "./qscope-sdcc-activation-v1.js?v=20261228-sdcc-posture-v4";
import {staticWeatherWarning,staticCycloneWarning,reconcileWallboardCyclones,createStaticWarningDeck,wallboardWeatherProduct,createWallboardRotationClock} from "./qscope-wallboard-warning-details-v1.js?v=20261228-wall-display-v3-sync-rotation-v1-ldmg-identity-v1-flood-fade-v1-warning-header-v1-destructive-winds-v1";
import {sharedFloodStore} from "./context-layers/qscope-flood-current-v1.js?v=20261205-flood-v3";
import {FLOOD_WARNING_REFRESH_MS,wallboardFloodWarnings,reconcileLiveFloodIndex,validLiveFloodIndex,hazardRotation,createFloodWarningDeck} from "./qscope-wallboard-flood-warning-v1.js?v=20261229-flood-live-index-v1-first-parse-v2-qld-only-exact-counts";
import {OUTLOOK_PAGE,OUTLOOK_REFRESH_MS,OUTLOOK_RETRY_MS,BOM_OUTLOOK_COLOURS,validOutlookSnapshot,dailyOutlookPairs,outlookValue,outlookDatePair,outlookPresentation} from "./qscope-cyclone-outlook-v1.js?v=20270101-daily-pair-v1";
import {crossfadeWallboard,cancelWallboardFade} from "./qscope-wallboard-motion-v1.js?v=20270101-contained-fade-v1";

const relay="https://stormtracker-bom-relay.stormtracker-bom-relay.workers.dev";
const $=id=>document.getElementById(id),now=()=>Date.now(),fmt=n=>Number(n).toLocaleString("en-AU");
const time=ms=>new Date(ms).toLocaleTimeString("en-AU",{timeZone:"Australia/Brisbane",hour:"2-digit",minute:"2-digit",hour12:false})+" AEST";
const stamp=ms=>new Date(ms).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false})+" AEST";
const el=(tag,value,cls)=>{const x=document.createElement(tag);if(value!=null)x.textContent=value;if(cls)x.className=cls;return x;};
const set=(id,value)=>{$(id).textContent=value;};
const rotationClock=createWallboardRotationClock();
const fadePanel=(panel,targets,swap)=>crossfadeWallboard($(panel),targets,swap);
const fadeBody=(panel,swap)=>fadePanel(panel,()=>[$(panel).querySelector(".body")],swap);
let hazardPagePhase=0,floodWarningModel=wallboardFloodWarnings(null),shownHazard="cyclone",cycloneMode="warning",shownCycloneMode="warning";
const warningDeck=createStaticWarningDeck($("warningRows"),$("warningPager"),{singleProduct:true,rotationPhase:rotationClock.phase,onTransition:fn=>fadeBody("warnings",fn),onPage:code=>{
 for(const slot of $("warningProductSlots").children){slot.dataset.current=String(slot.dataset.code===code);if(slot.dataset.code===code)slot.setAttribute("aria-current","true");else slot.removeAttribute("aria-current");}
}});
const cycloneDeck=createStaticWarningDeck($("cycloneRows"),$("cyclonePager"),{rotationPhase:()=>hazardPagePhase,onTransition:fn=>fadeBody("cyclones",fn)});
const floodWarningDeck=createFloodWarningDeck($("floodWarningRows"),$("floodWarningPager"),{rotationPhase:()=>hazardPagePhase,onTransition:fn=>fadeBody("cyclones",fn)});
const cycloneIcon=$("hazardIcon").innerHTML;
const floodWarningIcon='<path d="M24 5 42 37H6z"/><path d="M24 15v10m0 5v1"/><path d="M4 43q5-4 10 0t10 0t10 0t10 0" stroke="#35dfd0"/>';
const json=async(url,ms=25000)=>{const r=await fetch(url,{cache:"no-store",signal:AbortSignal.timeout(ms)});if(!r.ok)throw Error("HTTP "+r.status);return r.json();};
const statusIds=["ddmgActivationStatus","ldmgActivationStatus","powerStatus","warningStatus","cycloneStatus","floodWarningStatus","windStatus","aimsStatus","floodStatus","rainStatus","aimsRainStatus","rainTopStatus","aepStatus","roadStatus","railStatus","marineStatus"];
const statusMap=new Map();
for(const id of statusIds){
 const footer=$(id),health=el("span",footer.textContent,"health"),timer=el("span",null,"countdown");
 const value=el("b","—");timer.append(el("small",["warningStatus","cycloneStatus","floodWarningStatus"].includes(id)?"Next check":"Next refresh"),value);
 const detail=id==="warningStatus"?el("small","Full update —"):null;
 if(detail)timer.append(detail);
 footer.replaceChildren(health,timer);statusMap.set(id,{health,timer:value,footer,detail,last:0});
}
function health(id,kind,message,at=0){
 const x=statusMap.get(id);x.health.dataset.kind=kind;
 if(at&&kind!=="error")x.last=at;
 x.health.textContent=message+(x.last?" · "+(kind==="error"?"last successful ":"checked ")+stamp(x.last):"");
 x.footer.dataset.stale=String(kind==="error");
 if(!x.footer.hidden)x.footer.closest(".panel").dataset.stale=String(kind==="error");
}
// Both hazards always alternate, including verified nil and unverified states.
// Alternate pages use half the shared phase so no continuation can be skipped.
function presentHazards(phase,{animate=false}={}){
 const selection=hazardRotation(phase);
 hazardPagePhase=selection.pagePhase;
 const face=selection.face,changed=face!==shownHazard||(face==="cyclone"&&shownCycloneMode!==cycloneMode),deck=face==="cyclone"?cycloneDeck:floodWarningDeck;
 const swap=()=>{
  if(changed){
   shownHazard=face;shownCycloneMode=cycloneMode;
   for(const id of ["cycloneRows","cyclonePager"])$(id).hidden=face!=="cyclone"||cycloneMode==="outlook";
   for(const id of ["cycloneOutlookRows","cycloneOutlookPager"])$(id).hidden=face!=="cyclone"||cycloneMode!=="outlook";
   $("cycloneStatus").hidden=face!=="cyclone";
   for(const id of ["floodWarningRows","floodWarningPager","floodWarningStatus"])$(id).hidden=face!=="flood";
   set("hazardHeading",face==="cyclone"?cycloneMode==="outlook"?"Tropical cyclone outlook":"Cyclone summary":"Flood warnings");
   $("hazardIcon").innerHTML=face==="cyclone"?cycloneIcon:floodWarningIcon;
   $("cyclones").dataset.face=face;
  }
    const message=face==="flood"&&floodWarningModel.total?fmt(floodWarningModel.total)+(floodWarningModel.total===1?" warning / watch":" warnings / watches")+(floodWarningModel.partial?" · source check incomplete":""):"";
  const note=$("hazardContext"),contextChanged=note.textContent!==message||note.hidden!==!message;
  if(contextChanged){note.textContent=message;note.hidden=!message;}
  const footer=$(face==="cyclone"?"cycloneStatus":"floodWarningStatus");
  $("cyclones").dataset.stale=footer.dataset.stale??"false";
  if(face==="cyclone"&&cycloneMode==="outlook")showOutlookPage(hazardPagePhase);
  else if(changed||contextChanged)deck.reflow();else deck.tick({animate});
 };
 if(changed&&animate)fadePanel("cyclones",()=>[$("hazardHeadingContent"),$("hazardBody")],swap);
 else{if(changed)cancelWallboardFade($("cyclones"));swap();}
}
function metrics(id,rows){$(id).replaceChildren(...rows.map(([k,v,colour])=>{const d=el("div"),value=el("b",v);if(colour)value.style.color=colour;d.append(el("span",k),value);return d;}));}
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

// Rotate presentation only; both existing provider fetches and their
// independent health messages continue on the original refresh schedule.
let powerPage=-1;
function showPowerPage(phase){
 const next=phase%2;
 if(next===powerPage)return;const first=powerPage<0;powerPage=next;
 const swap=()=>{$("powerProviderPage").hidden=next!==0;
  $("powerLgaPage").hidden=next!==1;
  set("powerPager",next===0?"Provider totals · 1 / 2":"Top 5 LGAs · 2 / 2");};
 if(first)swap();else fadeBody("power",swap);
}
const tasks=[];
function task(name,interval,ids,run,onError){const t={name,interval,ids,run,onError,next:0,busy:false};tasks.push(t);return t;}
async function execute(t){
 if(t.busy)return;t.busy=true;t.next=now()+t.interval;
 try{await t.run(t);}catch(e){t.onError(e);}finally{t.busy=false;}
}
function tick(){
 const at=now();
 const phase=rotationClock.tick();
 warningDeck.tick();presentHazards(phase,{animate:true});showPowerPage(phase);showWindPage(phase);showRainPage(phase);showFloodPage(phase);showTransportPage(phase);
 if(rainData&&rainRenderedDay!==rainfallReportingStart(at))renderRain();
 if(rainTopDay!==rainfallReportingStart(at))renderCombinedRain();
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
 const rainSources=tasks.filter(t=>t.name==="rain"||t.name==="aims-rain");
 statusMap.get("rainTopStatus").timer.textContent=document.hidden?"Paused":rainSources.some(t=>t.busy)?"Updating…":formatCountdown(Math.min(...rainSources.map(t=>t.next)),at);
}

// Each activation dataset maintains its own last verified snapshot, even
// across restarts. The two panels share the *entire* desktop left column;
// only presentation changes here, never the verified status or source.
let activationStorage;try{activationStorage=globalThis.localStorage;}catch{}
const activationColumn=$("activationColumn");
let activationFitQueued=false;
function fitActivationColumn(){
 activationFitQueued=false;
 if(!window.matchMedia?.("(min-width:1280px) and (min-height:620px)").matches||!activationColumn.clientHeight){activationColumn.dataset.density="normal";activationColumn.style.removeProperty("--ddmg-height");return;}
 const panels=[$("ddmgActivations"),$("ldmgActivations")];
 const available=activationColumn.clientHeight-(parseFloat(getComputedStyle(activationColumn).gap)||0);
 const needed=panel=>{const body=panel.querySelector(".activation-body"),rows=body.firstElementChild,style=getComputedStyle(body);return Math.ceil(panel.querySelector("h2").getBoundingClientRect().height+panel.querySelector("footer").getBoundingClientRect().height+rows.getBoundingClientRect().height+parseFloat(style.paddingTop)+parseFloat(style.paddingBottom)+2);};
 let desired=panels.map(needed);
 for(const density of ["normal","compact","dense"]){activationColumn.dataset.density=density;desired=panels.map(needed);if(desired[0]+desired[1]<=available)break;}
 // Give DDMG its natural height and LDMG the remainder. Only if even the
 // dense, wrapped list physically exceeds the wall do both share the limit.
 const fits=desired[0]+desired[1]<=available;
 const ddmgHeight=fits?desired[0]:Math.round(available*desired[0]/Math.max(1,desired[0]+desired[1]));
 activationColumn.style.setProperty("--ddmg-height",Math.max(0,ddmgHeight)+"px");
 activationColumn.dataset.overflow=String(!fits);
}
function scheduleActivationFit(){if(typeof requestAnimationFrame!=="function"||activationFitQueued)return;activationFitQueued=true;requestAnimationFrame(fitActivationColumn);}
if(typeof ResizeObserver!=="undefined")new ResizeObserver(scheduleActivationFit).observe(activationColumn);
const activationName=name=>name===name.toUpperCase()?name.toLowerCase().replace(/(^|[\s-])\p{L}/gu,s=>s.toUpperCase()):name;
const provenanceLabel=b=>(b.sourceType?(b.sourceType==="QPS"?"QPS":b.source.replace("Regional Council","RC").replace("Shire Council","SC"))+" · published ":b.transport==="relay"?"SAP relay · checked ":b.transport==="mirror"?"SAP mirror · checked ":"SAP · checked ")+stamp(b.verifiedAt)+(b.stale?" · last reported":"");
for(const kind of ["ddmg","ldmg"]){
 let snapshot=readActivationCache(kind,activationStorage);
 const id=kind+"ActivationStatus",rowsId=kind+"ActivationRows";
 function render(){
  const primary=snapshot?.mode==="primary",retained=snapshot?.mode==="retained",failed=!snapshot||retained;
  const projection=kind==="ldmg"?projectLdmgActivation(snapshot):{snapshot,issues:[]};
  const groups=activationDisplayGroups(projection.snapshot),issues=projection.issues;
  const sharedPrimary=primary&&new Set(groups.flatMap(g=>g.batches.map(b=>b.key))).size===1;
  const sections=groups.map(g=>{
   const node=el("section",null,"activation-posture");node.dataset.stage=g.stage;
   const heading=el("h3");heading.append(el("span",g.stage),el("b",String(g.records.length)));node.append(heading);
   for(const batch of g.batches){
    const part=el("div",null,"activation-batch");part.dataset.retained=String(batch.stale);
    const list=el("ul",null,"activation-names");
    for(const r of batch.records){const li=el("li"),link=el("a",activationName(r.name),"activation-name");link.href=r.sourceUrl;link.target="_blank";link.rel="noopener noreferrer";link.title=r.name+" · "+r.source+" · "+new Date(r.verifiedAt).toISOString()+(r.members?" · Combined LDMG: "+r.members.map(m=>m.name).join(" + "):"")+(batch.stale?" · last reported, current status unverified":"");li.append(link);list.append(li);}
    part.append(list);
    // The footer covers a shared healthy primary source/time. Every name
    // still links to its own source. Mixed or degraded records keep their
    // exact visible provenance beside their respective batch.
    if(!sharedPrimary){const source=el("a",provenanceLabel(batch),"activation-source");source.href=batch.sourceUrl;source.target="_blank";source.rel="noopener noreferrer";part.append(source);}
    node.append(part);
   }
   return node;
  });
  if(issues.length){
   const node=el("section",null,"activation-posture");node.dataset.stage="Unverified";
   const heading=el("h3");heading.append(el("span","Posture unverified"),el("b",String(issues.length)));node.append(heading);
   for(const issue of issues){
    const part=el("div",null,"activation-batch");part.dataset.retained="true";
    part.append(el("strong",issue.name+" · "+issue.reason,"activation-source"));
    const list=el("ul",null,"activation-names");
    for(const r of issue.members){
     const li=el("li"),link=el("a",activationName(r.name)+" · "+(r.status||"Unverified"),"activation-name");
     link.href=r.sourceUrl;link.target="_blank";link.rel="noopener noreferrer";
     link.title=r.source+" · "+new Date(r.verifiedAt).toISOString();li.append(link);list.append(li);
    }
    part.append(list);node.append(part);
   }
   sections.push(node);
  }
  if(!sections.length)sections.push(el("div",primary?"No current activations":snapshot?"No currently verified activations · last data only":"Activation status unavailable","empty"));
  $(rowsId).replaceChildren(...sections);
  if(snapshot?.checkedAt)statusMap.get(id).last=snapshot.checkedAt;
  const message=primary&&issues.length?"SDCC Watch Desk · "+projection.snapshot.total+" LDMGs checked":activationPanelMessage(projection.snapshot,failed);
  health(id,failed?"error":primary&&!issues.length?"ok":"warning",message+(issues.length?" · "+issues.length+" posture unverified":""),primary?snapshot.checkedAt:0);
  scheduleActivationFit();
 }
 if(snapshot)render();
 task(kind+"-activations",ACTIVATION_REFRESH_MS,[id],async()=>{
  snapshot=await refreshActivation(kind,snapshot,{storage:activationStorage});
  render();
 },()=>{if(snapshot)snapshot={...snapshot,mode:"retained"};render();});
}
scheduleActivationFit();

function renderPowerLgas(state){
 const ranking=summariseTopPowerLgas(state);
 bars("powerLgaRows",ranking.rows);
 const display=powerLgaDisplay(ranking),notice=$("powerLgaEmpty");
 notice.hidden=display.kind==="ranked";
 notice.dataset.kind=display.kind;
 notice.textContent=display.empty;
 set("powerLgaStatus",display.source+(ranking.at?" · "+stamp(Date.parse(ranking.at)):""));
}
function clearPower(){set("powerTotal","—");set("powerEvents","");bars("powerRows",[]);}
task("power",DEFAULT_POWER_OUTAGE_REFRESH_MS,["powerStatus"],async()=>{
 // One official provider snapshot for both statewide and LGA totals.
 const result=await loadPowerOutages();
 const checkedAt=now();
 const report=summarisePower(result);
 set("powerTotal",fmt(report.total.customers));set("powerEvents",fmt(report.total.outages)+" distinct unplanned incidents · Energex / Ergon only"+(report.partial?" · partial coverage":""));
 bars("powerRows",report.rows.map(r=>({name:r.provider+(r.state==="ok"?"":" · "+r.state),count:r.state==="unavailable"?null:r.customers})));
 health("powerStatus",report.partial?"warning":"ok",report.partial?"Partial provider coverage · verified subtotal only":"Energex / Ergon only",checkedAt);
 renderPowerLgas(await sharedIndependentPowerLga.update(result,{checkedAt}));
},()=>{unavailable(["powerStatus"],clearPower,"Provider data unavailable");renderPowerLgas(sharedIndependentPowerLga.fail("Provider retrieval failed"));});

let roadOwnership=null,ownershipAt=0,roadCategoryRows=[];
// Use the real rendered row heights (including wrapped official cause names),
// not a fixed item count. Only presentation changes; all source groups,
// counts, ownership exclusions, and refresh cadence are preserved.
function renderRoadRows(phase){
 const container=$("transportRoadPage"),root=$("roadRows"),note=$("roadPageNote");
 if(container.hidden)return;
 const rows=roadCategoryRows.map(r=>{
  const row=el("div",null,"road-category");
  row.append(el("span",r.name),el("b",fmt(r.count)));return row;
 });
 note.textContent="";
 root.replaceChildren(...rows);
 if(!rows.length)return;
 const gap=parseFloat(getComputedStyle(root).rowGap)||0;
 const heights=rows.map(r=>r.getBoundingClientRect().height);
 const needed=heights.reduce((sum,h)=>sum+h,0)+Math.max(0,rows.length-1)*gap;
 if(needed<=root.clientHeight+.5)return;
 // Reserve the continuation label before packing whole rows into pages.
 note.textContent="Page 1 / 1 · "+rows.length+" types";
 const available=root.clientHeight;
 const pages=[];let items=[],height=0;
 for(let i=0;i<rows.length;i++){
  const next=heights[i]+(items.length?gap:0);
  if(items.length&&height+next>available+.5){pages.push(items);items=[];height=0;}
  height+=heights[i]+(items.length?gap:0);items.push(rows[i]);
 }
 if(items.length)pages.push(items);
 const page=Math.floor(Math.max(0,phase)/3)%pages.length;
 root.replaceChildren(...pages[page]);
 note.textContent="Page "+(page+1)+" / "+pages.length+" · "+rows.length+" types";
}
function clearRoads(){set("roadTotal","—");set("roadUnverified","");roadCategoryRows=[];renderRoadRows(rotationClock.phase());}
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
 roadCategoryRows=roadOwnership?s.rows:[];
 set("roadUnverified",s.unverified?fmt(s.unverified)+" unverified ownership · excluded from state total":"");
 renderRoadRows(rotationClock.phase());
 health("roadStatus",!roadOwnership||s.unverified?"warning":"ok",roadOwnership?"QLDTraffic · ownership checked "+time(ownershipAt):"Road ownership unavailable · no state total",now());
},()=>unavailable(["roadStatus"],clearRoads,"Road closure feed unavailable"));

// Shared 15-second clock; existing road source and refresh are untouched.
let transportStorage;try{transportStorage=globalThis.localStorage;}catch{}
const transportStores=Object.fromEntries(["rail","marine"].map(k=>[k,createTransportStore(k,{storage:transportStorage})]));
const transportLabels={road:"State-controlled road closures by hazard",rail:"Regional rail cancellations",marine:"Maritime warnings & port closures"};
const transportIcons={road:$("transportIcon").innerHTML,
 rail:'<rect x="10" y="5" width="28" height="30" rx="5"/><path d="M10 19h28M24 5v14M15 42l5-7m13 7-5-7"/><circle cx="17" cy="27" r="2"/><circle cx="31" cy="27" r="2"/>',
 marine:'<circle cx="24" cy="8" r="4"/><path d="M24 12v28M14 19h20M5 27c0 10 9 16 19 16s19-6 19-16M5 27l6 5m32-5-6 5"/>'};
let shownTransport="road",lastTransportPhase=-1;
function renderTransport(kind,phase){
 const state=transportStores[kind].state(),records=state.records,container=$("transport"+(kind==="rail"?"Rail":"Marine")+"Page");
 const label=kind==="rail"?"Cancelled regional services":"Affected maritime locations";
 const partial=state.unresolved>0,unmapped=records.filter(r=>!r.coordinates).length;
 set(kind+"Total",state.verified&&!partial||records.length?fmt(records.length)+(partial?"+":""):"—");
 set(kind+"Label",label+(state.verified?"":" · last reported"));
 const root=$(kind+"Rows"),note=$(kind+"PageNote");
 // Fit complete compact rows; paginate on the next visit to this face.
 const limit=container.clientHeight>=255?3:container.clientHeight>=185?2:1;
 const pageCount=Math.max(1,Math.ceil(records.length/limit)),page=Math.floor(phase/3)%pageCount;
 const model=transportSummary(records.slice(page*limit),limit);
 root.replaceChildren();
 if(!records.length){root.append(el("div",transportEmptyMessage(kind,state),"transport-empty"));}
 for(const r of model.visible){
  const row=el("div",null,"transport-row"),dot=el("i");dot.style.background=TRANSPORT_COLOURS[r.level];
  const body=el("div"),title=el("b",kind==="rail"?r.route:r.location);
  title.title=title.textContent;
  const levels={advice:"Advice",watch:"Watch & Act",emergency:"Emergency Warning",closed:"Port closed",cancelled:"Cancelled"};
  const desc=el("small",kind==="rail"?r.label+" · "+r.reason:levels[r.level]+(r.closed&&r.level!=="closed"?" · Port closed":"")+" · "+r.reason);
  desc.title=desc.textContent;body.append(title,desc);row.append(dot,body);root.append(row);
 }
 note.textContent=(pageCount>1?"Page "+(page+1)+" / "+pageCount+" · "+records.length+" total":"")+(unmapped?(pageCount>1?" · ":"")+unmapped+" awaiting map location":"");
 const agency=kind==="rail"?"Queensland Rail Travel":"Maritime Safety Queensland";
 health(kind+"Status",!state.verified?"error":partial||unmapped?"warning":"ok",
  !state.verified?(state.checkedAt&&now()-Date.parse(state.checkedAt)>2*TRANSPORT_REFRESH_MS?"Last confirmed data over 20 min old":state.checkedAt?"Live refresh failed · last confirmed":"Source not verified"):partial?agency+" · "+state.unresolved+" pending verification":agency+(unmapped?" · location coverage incomplete":""),state.checkedAt?Date.parse(state.checkedAt):0);
}
function showTransportPage(phase){
 const next=transportFace(phase);if(lastTransportPhase===phase)return;
 lastTransportPhase=phase;const changed=next!==shownTransport;
 const swap=()=>{
  shownTransport=next;set("transportHeading",transportLabels[next]);$("transportIcon").innerHTML=transportIcons[next];
  for(const kind of ["road","rail","marine"]){
   const cap=kind[0].toUpperCase()+kind.slice(1);
   $("transport"+cap+"Page").hidden=kind!==next;$(kind+"Status").hidden=kind!==next;
  }
  $("roads").dataset.face=next;
  $("roads").dataset.stale=$(next+"Status").dataset.stale??"false";
  if(next==="road")renderRoadRows(phase);else renderTransport(next,phase);
 };
 if(changed)fadePanel("roads",()=>[$("transportHeading"),$("transportIcon"),$("roads").querySelector(".transport-face:not([hidden])")],swap);else swap();
}
for(const kind of ["rail","marine"]){
 task(kind,TRANSPORT_REFRESH_MS,[kind+"Status"],async()=>{
  await transportStores[kind].refresh();
  if(shownTransport===kind)renderTransport(kind,rotationClock.phase());
 },()=>{if(shownTransport===kind)renderTransport(kind,rotationClock.phase());});
}
if(typeof ResizeObserver!=="undefined")new ResizeObserver(()=>{if(shownTransport==="road")renderRoadRows(rotationClock.phase());else renderTransport(shownTransport,rotationClock.phase());}).observe($("roads"));

// Existing source-specific pages and a combined read-only ranking.
let rainPage=-1,aimsRainData=[],aimsRainAt=0,rainTopDay=null;
let rainRegionRegistry=null,rainRegionLoading=null;
function loadRainRegions(){
 if(rainRegionRegistry||rainRegionLoading)return;
 rainRegionLoading=(async()=>{
  try{
   const r=await fetch(SES_REGION_REGISTRY_URL,{cache:"force-cache",signal:AbortSignal.timeout(15000)});
   if(!r.ok)throw Error("Queensland station register unavailable");
   const data=await r.json();if(!validSESRegionRegistry(data))throw Error("Unverified station register");
   rainRegionRegistry=data;renderCombinedRain();
  }catch{/* Fail closed for Queensland BoM ranking; retry on the normal rain cycle. */}
  finally{rainRegionLoading=null;}
 })();
}
function showRainPage(phase){
 const page=phase%3;
 if(page===rainPage)return;const first=rainPage<0;rainPage=page;
 const swap=()=>{
  const pages=["rainBomPage","rainAimsPage","rainTopPage"],footers=["rainStatus","aimsRainStatus","rainTopStatus"];
  for(let i=0;i<pages.length;i++){$(pages[i]).hidden=i!==page;$(footers[i]).hidden=i!==page;}
  $("rain").dataset.stale=$(footers[page]).dataset.stale??"false";
  if(page===1&&aimsRainAt)renderAimsRain();if(page===2)renderCombinedRain();
 };
 if(first)swap();else fadeBody("rain",swap);
}
function renderCombinedRain(){
 const at=now();rainTopDay=rainfallReportingStart(at);
 const m=combinedRainfallTopFive(rainData,aimsRainData,rainRegionRegistry,at);
 $("rainTopRows").replaceChildren(...m.rows.map(r=>{
  const li=el("li"),name=el("span",r.name,"rain-top-name"),source=el("span",r.source==="BoM"?"Land/coastal":"Marine","rain-top-source"),amount=el("b",r.mm.toFixed(1)+" mm","rain-top-amount");
  li.dataset.band=r.mm>=100?"heavy":r.mm>=50?"notable":"normal";
  source.title=r.source;source.setAttribute("aria-label",(r.source==="BoM"?"Land & coastal":"Marine")+" observations · "+r.source);
  li.title=r.source+" · "+r.name+" · "+(r.source==="BoM"?"map issued ":"observed ")+stamp(Date.parse(r.time));
  li.append(name,source,amount);return li;
 }));
 const unavailable=m.bomStatus!=="current"||m.aimsStatus!=="current",bothMissing=!m.bomCount&&!m.aimsCount;
 const empty=$("rainTopEmpty");empty.hidden=!!m.rows.length;
 if(!m.rows.length)empty.textContent=bothMissing?"Awaiting verified Queensland rainfall":unavailable?"No rain in verified coverage · incomplete sources":"No rainfall recorded";
 const label=(source,status,coverage,checked)=>status==="registry"?source+(rainRegionLoading?" locations checking":" locations unavailable"):status==="unavailable"?source+" unavailable":source+" "+(checked?time(checked).replace(" AEST",""):"—")+(status==="partial"?(source==="AIMS"?" "+coverage:" partial"):"");
 const text=label("BoM",m.bomStatus,fmt(m.bomCount),rainAt)+" · "+label("AIMS",m.aimsStatus,m.aimsCount+"/"+m.aimsTotal,aimsRainAt);
 $("rainTopStatus").title="BoM checked "+(rainAt?stamp(rainAt):"not yet")+" · AIMS checked "+(aimsRainAt?stamp(aimsRainAt):"not yet")+" · BoM "+fmt(m.bomCount)+" Queensland gauges · AIMS "+m.aimsCount+"/"+m.aimsTotal+" reviewed stations";
 health("rainTopStatus",bothMissing?"error":unavailable?"warning":"ok",text);
}
function renderAimsRain(){
 const s=summariseAimsRain(aimsRainData,now());
 for(const [prefix,entry] of [["aimsRainDay",s.dayPeak],["aimsRainHour",s.hourPeak]]){
  set(prefix+"Peak",entry?entry.reading.mm.toFixed(1)+" mm":"—");
  set(prefix+"Station",entry?entry.row.name+" · "+time(Date.parse(entry.reading.observedUtc)):"No current period verified");
 }
 metrics("aimsRainRows",[["Since 9 am / hourly coverage",s.dayCount+"/"+s.total+" · "+s.hourCount+"/"+s.total]]);
 const unavailable=!s.dayCount&&!s.hourCount;
 health("aimsRainStatus",unavailable?"error":s.dayCount===s.total&&s.hourCount===s.total?"ok":"warning",
  "AIMS marine station tables · "+(unavailable?"No verified current rainfall":s.failed?s.failed+" station requests unavailable":"Quality-checked station totals"),aimsRainAt);
 renderCombinedRain();
}
task("aims-rain",AIMS_RAIN_REFRESH_MS,["aimsRainStatus"],async()=>{
 aimsRainData=await fetchAimsRainfall();aimsRainAt=now();renderAimsRain();
},()=>{aimsRainData=[];aimsRainAt=now();renderAimsRain();});

const rareCatalogue=createRareCatalogue({now});
let rainData=null,rainAt=0,rainRenderedDay=null;
let rainBasinRegistry=null,rainBasinLoading=null;
function loadRainBasins(){
 if(rainBasinRegistry||rainBasinLoading)return;
 // Existing same-origin, pinned static BoM station register. No upstream
 // requests or extra polling interval; never delay measured rainfall data.
 rainBasinLoading=(async()=>{
  try{
   const r=await fetch(RAINFALL_BASIN_REGISTRY_URL,{cache:"force-cache",signal:AbortSignal.timeout(15000)});
   if(!r.ok)throw Error("Static basin registry unavailable");
   const registry=await r.json();
   if(registry?.schema!=="StormTrackerBoMQldRainfallBasinsV1"||
      registry.source!=="https://www.bom.gov.au/qld/flood/networks/section1.shtml"||
      !registry.stations||Object.keys(registry.stations).length<500)throw Error("Unverified basin registry");
   rainBasinRegistry=registry;
   if(rainData)renderRain();
  }catch{/* Catchment remains unavailable; try again on the normal rainfall cycle. */}
  finally{rainBasinLoading=null;}
 })();
}
function clearRain(){set("rainPeak","—");set("rainStation","");metrics("rainRows",[]);pie("aepPie","aepLegend",[]);set("aepTotal","Awaiting since-9-am data");set("aepDayPeak","—");set("aepDayCoverage","No current since-9-am data verified");pie("aepHourPie","aepHourLegend",[]);set("aepHourTotal","Hourly rainfall data unavailable");set("aepHourCoverage","No current hourly data verified");set("aepHourPeak","—");}
function rarePie(id,legendId,model){
 // Only verified Rare benchmarks enter these pies; show unverified and
 // below-comparison coverage separately rather than implying they are rare.
 const bins=model.aep.filter(r=>!["below","unknown"].includes(r.key));
 pie(id,legendId,bins);
 if(!model.rareCount)$(id).setAttribute("aria-label",model.total?"No verified Rare benchmark gauges":"No current rainfall observations");
}
function rareCallout(m){
 if(!m.total)return "Observations unavailable";
 return fmt(m.rareCount)+" verified Rare · "+fmt(m.unverified)+" unrated";
}
function renderRain(){
 if(!rainData)return;
 rainRenderedDay=rainfallReportingStart(now());
 const s=summariseRain(rainData,rareCatalogue.grid,now());
 set("rainPeak",s.peak?s.peak.mm.toFixed(1)+" mm":"—");set("rainStation",s.peak?s.peak.name+" · "+stamp(Date.parse(s.peak.sourceCreatedAt)):"No verified observations");
 metrics("rainRows",[["Gauges reporting",fmt(s.total)],["50+ mm gauges",fmt(s.notable)],["100+ mm gauges",fmt(s.heavy)],["Highest 24h to 9 am",s.peak24?s.peak24.mm.toFixed(1)+" mm":"—"]]);
 rarePie("aepPie","aepLegend",s);
 set("aepDayPeak",s.peak?s.peak.mm.toFixed(1)+" mm · "+s.peak.name:"—");
 set("aepDayCoverage",aepPeakCatchment(s,rainBasinRegistry));
 set("aepTotal",rareCallout(s));
 rarePie("aepHourPie","aepHourLegend",s.hourly);
 const h=s.hourly;
 set("aepHourPeak",h.peak?h.peak.mm.toFixed(1)+" mm · "+h.peak.name:"—");
 set("aepHourCoverage",aepPeakCatchment(h,rainBasinRegistry));
 set("aepHourTotal",rareCallout(h));
 const partial=s.failed||s.stale||!s.total;
 health("rainStatus",partial?"warning":"ok",partial?"BoM · partial coverage / stale values excluded":"BoM network · includes border gauges",rainAt);
 const aepPartial=partial||s.hourly.stale||!s.hourly.total;
 const missingRare=s.unverified||s.hourly.unverified;
 const referenceGaps=unverifiedApprovedRareLocations(rareCatalogue.grid);
 $("aepStatus").title=referenceGaps.length?"Unverified Rare reference locations: "+referenceGaps.map(g=>g.name+" ("+g.id+")").join(", "):"All approved reference exceptions resolved";
 health("aepStatus",aepPartial||missingRare||referenceGaps.length?"warning":"ok",
  [aepPartial?"BoM Rare · partial coverage / stale values excluded":"BoM Rare depths · land/coastal · longer row since 9 am",
   referenceGaps.length?referenceGaps.length+" reference cells unverified":missingRare?"Some wet gauges unrated":""].filter(Boolean).join(" · "),rainAt);
}
task("rain",SIGNIFICANT_RAINFALL_REFRESH_MS,["rainStatus","aepStatus"],async()=>{
 loadRainBasins();loadRainRegions();
 const [data]=await Promise.all([json(SIGNIFICANT_RAINFALL_RELAY),rareCatalogue.refresh()]);
 if(data?.format!=="StormTrackerSignificantRainfallV1"||!["since9am","last24Hours","lastHour"].every(k=>Array.isArray(data.observations?.[k])))throw Error("Invalid rainfall source");
 rainData=validatedRainfallPayload(data,rainData);rainAt=now();renderRain();renderCombinedRain();
},()=>{rainData=null;unavailable(["rainStatus","aepStatus"],clearRain,"Land & coastal rainfall unavailable · BoM");renderCombinedRain();});

// Rotate only within the existing tile; weather sources and health stay independent.
let windPage=-1,aimsData=null,aimsAt=0,aimsFailed=false;
function showWindPage(phase){
 const page=phase%2;
 if(page===windPage)return;const first=windPage<0;windPage=page;
 const swap=()=>{$("windBomPage").hidden=page!==0;$("windAimsPage").hidden=page!==1;
  $("windStatus").hidden=page!==0;$("aimsStatus").hidden=page!==1;
  $("winds").dataset.stale=(page===0?$("windStatus"):$("aimsStatus")).dataset.stale??"false";
  set("windPager",page===0?"Land & coastal observations · 1 / 2":"Marine observations · 2 / 2");
  if(page===1&&aimsData)renderAims();};
 if(first)swap();else fadeBody("winds",swap);
}
// The hero is coloured from the measurement displayed, not another reading
// at that station. Reset to inherited foreground on nil/unavailable/low wind.
function setWindReading(id,value,basis){
 const x=$(id);x.textContent=value==null?"—":Math.round(value)+" km/h";
 x.style.color=windReadingColour(value,basis);
}
function renderAims(){
 const s=summariseAims(aimsData??[],now()),peak=s.windPeak,low=s.pressureLow;
 setWindReading("aimsWindPeak",peak?.reading.value??null,"mean");
 set("aimsWindStation",peak?peak.station.name+" · "+time(Date.parse(peak.reading.observedUtc)):"No current mean wind verified");
 metrics("aimsWindRows",[["Wind stations current",s.windCount+"/"+s.total],
  ["Destructive mean",s.windCount?fmt(s.counts.destructive):"—",windCountColour("destructive",s.counts.destructive)],
  ["Sustained gale",s.windCount?fmt(s.counts.gale):"—",windCountColour("gale",s.counts.gale)],
  ["Lowest station air pressure",low?low.reading.value.toFixed(1)+" hPa":"—"]]);
 set("aimsPressureStation",low?low.station.name+" · "+time(Date.parse(low.reading.observedUtc)):"No current pressure verified");
 const coverage=s.windCount+"/"+s.total+" wind · "+s.pressureCount+"/"+s.total+" pressure";
 health("aimsStatus",aimsFailed?"error":s.windCount===s.total&&s.pressureCount===s.total?"ok":"warning",
  (aimsFailed?"AIMS unavailable · last readings if current":"AIMS research observations")+" · "+coverage,aimsAt);
}
task("aims-marine",AIMS_REFRESH_MS,["aimsStatus"],async()=>{
 aimsData=await fetchAimsMarine();aimsAt=now();aimsFailed=false;renderAims();
},()=>{aimsFailed=true;renderAims();});
let windData=null,windAt=0;
function clearWind(){setWindReading("windPeak",null,"gust");set("windStation","");metrics("windRows",[]);}
function renderWind(){
 if(!windData)return;const s=summariseWind(windData);
 setWindReading("windPeak",s.peak?.todayMaximumGustKmh??null,"gust");
 set("windStation",s.peak?s.peak.name+" · "+(s.peak.todayMaximumGustUtc&&Number.isFinite(Date.parse(s.peak.todayMaximumGustUtc))?
  "peak at "+time(Date.parse(s.peak.todayMaximumGustUtc)):"peak time unavailable"):"No verified peak reported");
 metrics("windRows",[["Qualifying stations",fmt(s.qualifying)],["Destructive",fmt(s.counts.destructive),windCountColour("destructive",s.counts.destructive)],["Damaging",fmt(s.counts.damaging),windCountColour("damaging",s.counts.damaging)],["Sustained gale",fmt(s.counts.gale),windCountColour("gale",s.counts.gale)]]);
 health("windStatus",s.total?"ok":"warning",s.total?"BoM · "+fmt(s.total)+" current stations · measured, not forecasts":"BoM · no current station measurements",windAt);
}
task("winds",WIND_OBS_REFRESH_MS,["windStatus"],async()=>{
 const data=await json(WIND_OBSERVATION_RELAY,24000);
 if(data?.format!=="QScopeBoMWindObservationsV1"||!Array.isArray(data.observations))throw Error("Invalid wind product");
 windData=data.observations;windAt=now();renderWind();
},()=>{windData=null;unavailable(["windStatus"],clearWind,"Land & coastal wind unavailable · BoM");});

let catalogue=null,catalogueAt=0,floodStatus=null,floodLayer;
let floodPage=-1;
function showFloodPage(phase){
 const next=phase%2;if(next===floodPage)return;
 const first=floodPage<0;floodPage=next;
 const swap=()=>{
  $("floodSummaryPage").hidden=next!==0;$("floodTopPage").hidden=next!==1;
  // Recheck reading freshness at presentation time without polling or
  // changing the health/footer of the existing source.
  if(floodLayer?.lastLoadedAt){
   const model=summariseFloods(floodLayer.sourceFeatures,floodLayer.features,catalogue,now());
   renderFloodTop(model,wallboardFloodHealth(floodStatus??{},floodLayer.crossingCoverage??{},model));
  }
 };
 if(first)swap();else fadeBody("floods",swap);
}
const floodStageLabels={major:"Major",moderate:"Moderate",minor:"Minor",crossing:"Crossing reached","rapid-rise":"Rapid rise / elevated"};
function renderFloodTop(model,status){
 const arrows={rising:"↑",falling:"↓",steady:"—",unknown:"—"};
 $("floodTopRows").replaceChildren(...model.top.map(r=>{
  const li=el("li"),name=el("span",r.name,"flood-top-name"),catchment=el("span",r.catchment,"flood-top-catchment"),height=el("b",r.height.toFixed(2)+" m","flood-top-height"),arrow=el("b",arrows[r.tendency],"flood-top-tendency");
  li.dataset.severity=r.severity;arrow.setAttribute("aria-label",r.tendency==="unknown"?"Tendency unavailable":r.tendency);
  li.title=r.name+" · "+r.catchment+" · "+floodStageLabels[r.severity]+" · "+height.textContent+" · "+(r.tendency==="unknown"?"Tendency unavailable":r.tendency)+" · observed "+stamp(r.observedAt);
  li.setAttribute("aria-label",li.title);
  li.append(name,catchment,height,arrow);return li;
 }));
 const empty=$("floodTopEmpty");empty.hidden=!!model.top.length;
 if(!model.top.length)empty.textContent=status.kind==="ok"?"No current qualifying flood gauges":"No current verified flood gauges · coverage incomplete";
}
function renderFlood(){
 if(!floodLayer?.lastLoadedAt)return;
 const s=summariseFloods(floodLayer.sourceFeatures,floodLayer.features,catalogue,now());
 pie("floodPie","floodLegend",s.rows);
 if(!s.notable)$("floodPie").setAttribute("aria-label","No current verified flood signals");
 set("floodTotal",fmt(s.notable)+" current flood signals · "+fmt(s.crossings)+" crossings reached");
 const cov=floodLayer.crossingCoverage;
 const state=wallboardFloodHealth(floodStatus??{},cov??{},s);
 renderFloodTop(s,state);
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
},()=>{floodStatus={kind:"error"};if(!floodLayer.lastLoadedAt){set("floodTopEmpty","BoM river observations unavailable");pie("floodPie","floodLegend",[]);set("floodTotal","No verified flood data");}health("floodStatus","error","BoM river observations unavailable",floodLayer.lastLoadedAt);});

const codes=[["IDQ21033","Regional thunderstorms"],["IDQ21035","Detailed SEQ thunderstorms"],["IDQ21037","Severe weather 1"],["IDQ21038","Severe weather 2"]];
const active=p=>["active","geometry-unavailable","listed-active"].includes(p?.status);
const clear=p=>["no-active","cancelled","suspended"].includes(p?.status);
let warnings=[],cells=[],products={},warningAt=0,fullDue=0,recoveryPolls=0,temporaryFailures=0,editionKey="",editionAt=0,warningRenderKey="",warningFetchFailed=false;
function clearWarnings(){warningFetchFailed=true;renderWarnings();}
function renderWarnings(){
 const at=now(),current=Object.fromEntries(Object.entries(products).map(([k,p])=>[k,wallboardWeatherProduct(k,p,{now:at})]));
 const count=range=>{const p=range.map(([k])=>current[k]);const n=p.filter(active).length;return !warningFetchFailed&&p.every(x=>active(x)||clear(x))?String(n):n?n+"+":"—";};
 set("thunderCount",count(codes.slice(0,2)));set("weatherCount",count(codes.slice(2)));
 $("thunderCount").parentElement.dataset.active=String(codes.slice(0,2).some(([k])=>active(current[k])));
 $("weatherCount").parentElement.dataset.active=String(codes.slice(2).some(([k])=>active(current[k])));
 for(const slot of $("warningProductSlots").children){const p=current[slot.dataset.code];slot.dataset.status=active(p)?"active":clear(p)&&!warningFetchFailed?"clear":"unverified";slot.title=slot.dataset.code+" · "+(active(p)?"Active warning":clear(p)&&!warningFetchFailed?(p.status==="suspended"?"Temporarily eased (BoM)":"No current warning"):"Status unverified");}
 const list=[];
 for(const [k,name] of codes){
  const p=current[k];if(!active(p))continue;
  const w=warnings.filter(x=>x.productCode===k&&isVerifiedActiveBomWarning(x,at));
  list.push(staticWeatherWarning(k,name,p,w,{now:at}));
 }
 const allClear=!warningFetchFailed&&codes.every(([k])=>clear(current[k]));
 const renderKey=JSON.stringify([list,allClear,warningFetchFailed]);
 if(renderKey!==warningRenderKey){cancelWallboardFade($("warnings"));warningRenderKey=renderKey;warningDeck.set(list,allClear?"No current severe weather or thunderstorm warnings":"Warning status unverified · awaiting official verification");}
 const complete=codes.every(([k])=>clear(current[k])||(current[k]?.status==="active"&&!current[k]?.geometryUpdatePending&&warnings.some(w=>w.productCode===k&&isVerifiedActiveBomWarning(w,at))));
 health("warningStatus",warningFetchFailed?"error":complete?"ok":"warning",warningFetchFailed?"Latest check failed · retained unexpired warnings":allClear?(Object.values(current).some(p=>p?.status==="suspended")?"BoM confirmed no active warnings · temporarily eased products omitted":"BoM confirmed no current products"):complete?"BoM bulletin & verified warning areas":"BoM warning / area coverage incomplete",warningAt);
}
async function fullWarnings({force=false}={}){
 try{
  const d=await json(relay+"/bom-official-warning-polygons"+(force?"?force=1":""),27000);
  if(d?.schema==="StormTrackerOfficialBoMWarningPolygonsV1") updateCycloneWarnings(d.cycloneWarnings);
  if(d?.schema!=="StormTrackerOfficialBoMWarningPolygonsV1"||!Array.isArray(d.warnings)||!["active","no-verified-current-polygons","partial-source-unavailable"].includes(d.status))throw Error("Invalid warning source");
  warnings=d.warnings.filter(w=>isVerifiedActiveBomWarning(w,now())&&isSourceMatchedOfficialWarningPolygon(w));
  cells=(d.stormCells??[]).filter(c=>c.official===true&&c.issuer==="Bureau of Meteorology"&&c.sourceProduct==="IDQ65652"&&Date.parse(c.expiresUtc)>now());
  products=d.products??{};warningAt=now();temporaryFailures=0;warningFetchFailed=false;
  const interval=officialWarningRefreshInterval({products,warnings,recoveryPolls,temporaryFailures});
  recoveryPolls=interval===120000?recoveryPolls+1:0;fullDue=now()+interval;renderWarnings();
 }catch(e){
  warningFetchFailed=true;temporaryFailures=Math.min(3,temporaryFailures+1);
  fullDue=now()+officialWarningRefreshInterval({products,warnings,recoveryPolls,temporaryFailures});
  renderWarnings();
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
},clearWarnings);

// The cyclone product feed is authoritative for its own current advice and
// forecast. Warning-index metadata is useful only as a fallback; it must not
// discard valid product data or control the dedicated refresh schedule.
let cycloneCheckedAt=0,cycloneState=null,cycloneData=null,cycloneFetchFailed=false,cycloneRenderKey="";
// Outlook is independently cached, but is never allowed to displace an
// active, retained or unverified Queensland advice. No polling on rotation.
let outlookSnapshot=null,outlookFailed=false,outlookEligible=false,outlookRenderKey="";
const outlookCacheKey="qscope-bom-cyclone-outlook-v1";
try{const saved=JSON.parse(localStorage.getItem(outlookCacheKey)||"null");if(validOutlookSnapshot(saved,now(),{retained:true})){outlookSnapshot=saved;outlookFailed=true;}}catch{}
function showOutlookPage(phase){
 const root=$("cycloneOutlookRows"),cards=[...root.querySelectorAll(".outlook-system")];
 if(!cards.length)return;
 // Fit full labelled probability rows; on short walls show one system per
 // cyclone appearance, using the same shared hazard rotation clock.
 const capacity=window.innerWidth>=1280&&window.innerHeight<820?1:2;
 const pages=Math.ceil(cards.length/capacity),page=phase%pages;
 for(let i=0;i<cards.length;i++)cards[i].hidden=Math.floor(i/capacity)!==page;
 const pager=$("cycloneOutlookPager");pager.dataset.visible=String(pages>1);pager.textContent=pages>1?"Systems "+(page*capacity+1)+"–"+Math.min((page+1)*capacity,cards.length)+" / "+cards.length:"";
}
function renderOutlook(model){
 const key=JSON.stringify([model.delayed,model.systems?.map(s=>[s.id,s.issueUtc,s.steps,s.headline]),model.systems?.map(s=>dailyOutlookPairs(s.steps,now()).map(p=>p.expired))]);
 if(key===outlookRenderKey)return;
 outlookRenderKey=key;
 const root=$("cycloneOutlookRows"),label=el("div","CYCLONE INTENSITY CHANCE · NOT QLD IMPACT RISK","outlook-disclaimer");
 const methodology=el("div","Outlook, not a warning · 2 half-day maximum · AEST","outlook-method");
 const link=el("a","Official BoM outlook","outlook-source");link.href=OUTLOOK_PAGE;link.target="_blank";link.rel="noopener noreferrer";methodology.append(link);
 const cards=(model.systems??[]).map(s=>{
  const article=el("article",null,"outlook-system"),head=el("div",null,"outlook-system-head");
  head.append(el("strong",s.name),el("small","Issued "+stamp(Date.parse(s.issueUtc))));
  const headline=el("div",s.headline,"outlook-headline"),grid=el("div",null,"outlook-grid");
  for(const p of dailyOutlookPairs(s.steps,now())){
   const column=el("div",null,"outlook-day"),date=el("span",outlookDatePair(p.from,p.to),"outlook-date");
   const b=el("b",p.expired?"—":outlookValue(p)+(p.partial&&p.value!=null?"*":""),"outlook-probability");
   const tone=BOM_OUTLOOK_COLOURS[p.rating];
   if(tone&&!p.expired){b.style.backgroundColor=tone.background;b.style.color=tone.foreground;}
   b.dataset.rating=p.expired?"Expired":p.rating;
   column.title=p.original.map(v=>stamp(Date.parse(v.time))+" · "+v.rating+" · "+outlookValue(v)).join(" / ")+(p.partial?" · incomplete pair":"");
   b.setAttribute("aria-label",date.textContent+" · "+(p.expired?"Expired":p.rating+" "+outlookValue(p))+(p.partial?" · incomplete pair":""));
   column.append(date,b);grid.append(column);
  }
  article.append(head,headline,grid);
  if(s.steps.some(v=>v.value==null))article.append(el("small","* One half-day unavailable · shown value only","outlook-method"));
  return article;
 });
 root.replaceChildren(label,methodology,...cards);
 showOutlookPage(hazardPagePhase);
}
function renderCyclones(){
 const at=now(),systems=cycloneSystemRows(cycloneData,{nowMs:at}).filter(x=>x.advice);
 const cards=systems.map(staticCycloneWarning).filter(Boolean);
 const matched=new Set(systems.map(x=>x.advice.productId));
 const cancelled=cycloneData?.cancelled??{};
 const currentIndex=cycloneState&&at-Date.parse(cycloneState.checkedUtc)<=20*60000?cycloneState:null;
 // Track listings are not warning products. An explicit final advice clears
 // its own slot even while the previous index and map remain published.
 const indexCards=[];
 if(currentIndex?.status==="active"&&(!cycloneData?.confirmedClear||Date.parse(currentIndex.checkedUtc)>cycloneCheckedAt)){
  for(const item of currentIndex.headlines){
   const code=String(item.url).match(/IDQ\d{5}/i)?.[0]?.toUpperCase();
   if(!["IDQ20023","IDQ20026","IDQ20029"].includes(code)||matched.has(code)||cancelled[code])continue;
   indexCards.push({id:code,header:item.headline,url:"https://www.bom.gov.au/warning/tropical-cyclone-advice/"+code,issued:null,next:"Not verified",hazards:[],groups:[]});
   matched.add(code);
  }
 }
 const clear=!!cycloneData?.confirmedClear&&!cycloneFetchFailed&&!cards.length&&!indexCards.length;
 const key=JSON.stringify([cards,indexCards,clear,cycloneFetchFailed]);
 if(key!==cycloneRenderKey){if(shownHazard==="cyclone")cancelWallboardFade($("cyclones"));cycloneRenderKey=key;cycloneDeck.set([...cards,...indexCards],clear?"No current cyclone warnings":"Cyclone warning status unverified · awaiting official advice");}
 const partial=cycloneFetchFailed||!cycloneData||cycloneData.adviceStatus!=="active"&&cycloneData.adviceStatus!=="no-active-products"||indexCards.length>0||cards.some(c=>c.groups.some(g=>g.status!=="verified"));
 if(clear&&!outlookEligible)outlookTask.next=now();
 if(!clear)outlookTask.next=Infinity;
 outlookEligible=clear;
 const model=outlookPresentation({clear,hasAdvice:cards.length+indexCards.length>0,snapshot:outlookSnapshot,failed:outlookFailed,now:at});
 cycloneMode=model.mode==="outlook"?"outlook":"warning";
 if(cycloneMode==="outlook"){
  renderOutlook(model);
  health("cycloneStatus",model.delayed?"warning":"ok",model.delayed?"BoM last verified outlook · update delayed":"BoM outlook · no current Queensland advice",Date.parse(outlookSnapshot.checkedUtc));
 }else{
  const suffix=model.mode==="clear"?" · no Queensland-relevant outlook systems":clear?" · outlook unavailable":"";
  health("cycloneStatus",clear?(model.mode==="clear"?"ok":"warning"):partial?"warning":"ok",clear?"BoM confirmed no current cyclone warnings"+suffix:cycloneFetchFailed?"Latest advice check incomplete · retained current advice":cards.length?partial?"BoM advice · area coverage incomplete":"BoM current cyclone advice":"Cyclone advice not verified",cycloneCheckedAt);
 }
 presentHazards(rotationClock.phase());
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
 const failed=data.adviceStatus==="unavailable"||data.adviceStatus==="partial";
 cycloneData=reconcileWallboardCyclones(cycloneData,data,{now:now()});
 cycloneFetchFailed=failed;
 if(!failed)cycloneCheckedAt=now();
 if(failed)t.next=now()+60000;
 renderCyclones();
},()=>{cycloneFetchFailed=true;const t=tasks.find(x=>x.name==="cyclone");if(t)t.next=now()+60000;renderCyclones();});
const outlookTask=task("cyclone-outlook",OUTLOOK_REFRESH_MS,[],async(t)=>{
 if(!outlookEligible){t.next=Infinity;return;}
 try{
  const incoming=await json(relay+"/bom-cyclone-outlook",18000);
  if(!validOutlookSnapshot(incoming,now())||outlookSnapshot&&Date.parse(incoming.createdUtc)<Date.parse(outlookSnapshot.createdUtc))throw Error("BoM outlook unverified");
  outlookSnapshot=incoming;outlookFailed=false;
  try{localStorage.setItem(outlookCacheKey,JSON.stringify(incoming));}catch{}
 }catch{outlookFailed=true;t.next=now()+OUTLOOK_RETRY_MS;}
 renderCyclones();
},()=>{outlookFailed=true;renderCyclones();});
outlookTask.next=Infinity;
// This is the same checked snapshot and lifecycle used by the map and
// consolidated report. It is not the independent river-gauge observation feed.
let floodWarningKey="",liveFloodIndex=null;
const floodIndexCacheKey="qscope-live-flood-index-v1";
try{
 const saved=JSON.parse(localStorage.getItem(floodIndexCacheKey)||"null"),checked=Date.parse(saved?.checkedUtc);
 if(Number.isFinite(checked)&&checked<=now()&&now()-checked<7*86400000&&validLiveFloodIndex(saved,checked))liveFloodIndex=saved;
}catch{}

function renderFloodWarnings(){
 const next=wallboardFloodWarnings(sharedFloodStore.read(),now(),liveFloodIndex),key=JSON.stringify(next);
 floodWarningModel=next;
 if(key!==floodWarningKey){floodWarningKey=key;if(shownHazard==="flood")cancelWallboardFade($("cyclones"));floodWarningDeck.set(next);}
 const message=next.source==="live-index"?(next.delayed?"BoM source check delayed · last issued data":next.partial?"BoM current listing · source check incomplete":"BoM current Queensland warning summary"):
  next.delayed?"BoM flood source check delayed · last issued data":next.partial?
  (next.total?"BoM flood warnings · source check incomplete":"Awaiting BoM source check"):
  "BoM flood warnings & watches";
 health("floodWarningStatus",!next.checkedAt?"error":next.partial?"warning":"ok",message,next.checkedAt);
 presentHazards(rotationClock.phase());
}
task("flood-warnings",FLOOD_WARNING_REFRESH_MS,["floodWarningStatus"],async(t)=>{
 // The geographic snapshot is independently refreshed as before. A fresh
 // current index must not wait for the scheduled GitHub snapshot.
 void sharedFloodStore.refresh().then(renderFloodWarnings);
 try{
  const next=await json(relay+"/qscope-flood-warning-status",16000);
  if(!validLiveFloodIndex(next,now()))throw Error("Current flood index unavailable");
  liveFloodIndex=reconcileLiveFloodIndex(liveFloodIndex,next,now());
  try{localStorage.setItem(floodIndexCacheKey,JSON.stringify(liveFloodIndex));}catch{}
  if(next.status!=="verified")t.next=now()+60000;
 }catch{t.next=now()+60000;}
 renderFloodWarnings();
},renderFloodWarnings);
const cycloneExpiryTimer=setInterval(()=>{if(cycloneData)renderCyclones();renderFloodWarnings();},15000);
document.addEventListener("visibilitychange",()=>{if(!document.hidden)tick();else for(const id of ["power","warnings","cyclones","winds","rain","floods","roads"])cancelWallboardFade($(id));});
const clock=setInterval(tick,1000);
window.addEventListener("pagehide",()=>{clearInterval(clock);clearInterval(cycloneExpiryTimer);floodLayer.stop();},{once:true});
tick();
