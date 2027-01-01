// Pure wallboard summaries. All classifications reuse the approved Q-SCOPE models.
import {powerOutageProviderCounts} from "./context-layers/power-outages-v1.js";
import {groupedRoadOwnershipFeatures,groupRoadClosureItemsByHazard} from "./context-layers/road-ownership-report-v1.js";
import {groupRoadClosuresByLga} from "./context-layers/road-closure-lga-model-v1.js";
import {stationFloodLevels,observedFloodClass} from "./context-layers/river-flood-thresholds-v1.js";
import {parseQueenslandObservationTime,FLOOD_SIGNAL_MAX_AGE_MS} from "./context-layers/river-flood-signals-v1.js";
import {publishedCrossingForFeature} from "./context-layers/river-crossing-state-v1.js";
import {summariseRareRainfall,RARE_CHART_BANDS} from './context-layers/rainfall-rare-consumers-v1.js';
import {catchmentForStation} from './context-layers/rainfall-catchment-v1.js';
import {dedupeSignificantRainfall,qualifiesRainfallSnapshot,validatedRainfallPayload} from "./context-layers/significant-rainfall-source-v1.js";
import {validSESRegionRegistry} from "./context-layers/rainfall-ses-region-v1.js";
import {queenslandRainfallExportGroups} from "./context-layers/rainfall-rare-report-export-v1.js?v=20270101-qld-export-v1";
import {currentAimsRain} from "./context-layers/qscope-aims-rainfall-v1.js";
import {AIMS_QLD_IDS} from "./context-layers/qscope-aims-marine-observations-v1.js";
import {windStationSeverity,WIND_OBS_VALID_AGE_MS} from "./context-layers/qscope-bom-wind-observation-model-v1.js";

export const FLOOD_BANDS=[
 ["rapid-rise","Rapid rise / elevated","#1269e8"],
 ["minor","Minor","#2db76f"],["moderate","Moderate","#ffd43b"],["major","Major","#e53935"],
 ["crossing","Crossing reached","#f5a21b"]
];
export const AEP_BANDS=RARE_CHART_BANDS.filter(x=>!['below','unknown'].includes(x.key));
const sum=(values)=>values.reduce((a,b)=>a+b,0);
const bands=(defs,counts)=>defs.map(([key,label,color])=>({key,label,color,count:counts[key]??0}));
const finite=v=>typeof v==="number"&&Number.isFinite(v);
const unique=(rows,key)=>[...new Map(rows.filter(x=>key(x)).map(x=>[key(x),x])).values()];
export function summarisePower(result){
 return powerOutageProviderCounts(result.reportFeatures??result.payload?.features??[],{
  availableProviders:result.providers,failedProviders:result.failedProviders
 });
}
// Presentation only: distinguish a verified statewide nil from unavailable
// or incomplete provider LGA coverage. Never turn an empty partial/retained
// list into a current zero report.
export function powerLgaDisplay(ranking){
 const hasRows=Array.isArray(ranking?.rows)&&ranking.rows.length>0;
 const status=ranking?.status;
 const kind=hasRows?"ranked":status==="current"?"clear":"unavailable";
 const empty=hasRows?"":kind==="clear"?"No affected LGAs reported":"Provider LGA data temporarily unavailable";
 const source=status==="partial"?"Partial provider LGA listing":
  status==="retained"?"Last verified provider LGA listing":
  status==="current"?"Provider-published customer counts":"Provider LGA listing unavailable";
 return {kind,empty,source:ranking?.coverage&&ranking.notice?ranking.notice:source};
}
export function summariseRoads(features,ownership){
 const classified=groupedRoadOwnershipFeatures(features,ownership);
 const groups=groupRoadClosureItemsByHazard(groupRoadClosuresByLga(classified.state).flatMap(x=>x.items));
 return {total:classified.state.length,unverified:classified.unverified.length,
  local:classified.local.length,rows:groups.map(g=>({name:g.name,count:g.items.length}))};
}
const WALLBOARD_GAUGE_RANK_LIMIT=5;
export function summariseFloods(source,alerts,catalogue,now=Date.now()){
 const counts={},active=new Map(unique(alerts??[],x=>String(x?.id??"")).map(x=>[String(x.id),x]));
 const byId=new Map(unique(source??[],x=>String(x?.id??"")).map(x=>[String(x.id),x]));
 // Retained source-confirmed flood stages are never silently counted as current.
 for(const [id,f] of active)if(!byId.has(id))byId.set(id,f);
 let notable=0,staleSignals=0,crossings=0,rapid=0;
 const ranked=[],priority={major:0,moderate:1,minor:2,crossing:3,"rapid-rise":4};
 for(const [id,f] of byId){
  const p=f.properties??{},q=active.get(id)?.properties??{},height=p.STORMTRACKER_HEIGHT_METRES;
  const reported=Number(p.STORMTRACKER_OFFICIAL_OBSERVED_AT);
  const at=reported>0?reported:parseQueenslandObservationTime(p.STORMTRACKER_OBSERVED_TEXT,now);
  let key="unknown";
  const stale=!finite(at)||at>now+300000||now-at>FLOOD_SIGNAL_MAX_AGE_MS||
    Boolean(p.STORMTRACKER_OBSERVATION_STALE||q.STORMTRACKER_OBSERVATION_STALE);
  if(stale){key="stale";if(active.has(id))staleSignals++;}
  else if(finite(height)&&!p.STORMTRACKER_CLASSIFICATION_UNVERIFIED&&!q.STORMTRACKER_CLASSIFICATION_UNVERIFIED&&![p.STORMTRACKER_DISPLAY_STATE,q.STORMTRACKER_DISPLAY_STATE].includes("unverified")){
   const levels=stationFloodLevels(f);
   const measured=observedFloodClass(height,levels);
   const stage=measured===undefined?String(p.STORMTRACKER_FLOOD_CLASS??"").toLowerCase():measured;
   const crossing=publishedCrossingForFeature(f,catalogue);
   const crossed=Boolean(q.STORMTRACKER_CROSSING_REACHED||(crossing&&height>=crossing.heightMetres));
   if(crossed)crossings++;
   if(q.STORMTRACKER_RAPID_RISE)rapid++;
   if(stage==="major"||stage==="moderate"||stage==="minor")key=stage;
   else if(crossed)key="crossing";
   else if(["rapid-rise","elevated"].includes(q.STORMTRACKER_DISPLAY_STATE))key="rapid-rise";
   else if(stage===null||stage==="below-minor")key="below";
   if(Object.hasOwn(priority,key)){
    notable++;
    // The existing gauge layer admits Queensland stations only. Also reject
    // any explicitly interstate metadata rather than adding it to the ranking.
    const state=String(p.state??q.state??"").trim().toUpperCase();
    if(!state||state==="QLD"){
     const threshold=key==="crossing"?crossing?.heightMetres:levels?.[key];
     const exceedance=finite(threshold)&&height>=threshold?height-threshold:null;
     const rate=q.STORMTRACKER_RISE_RATE_M_PER_H;
     const tendency=String(p.STORMTRACKER_TENDENCY??q.STORMTRACKER_TENDENCY??"").trim().toLowerCase();
     ranked.push({id,name:String(p.name??q.name??id).trim()||id,
      catchment:String(p.basin??q.basin??"").trim()||"Catchment unavailable",
      severity:key,height,exceedance,rate:finite(rate)&&rate>0?rate:null,
      tendency:["rising","falling","steady"].includes(tendency)?tendency:"unknown",observedAt:at});
    }
   }
  }
  counts[key]=(counts[key]??0)+1;
 }
 // Pie denominator and legend include ONLY actionable current signals.
 // Keep the full diagnostics independently; removing display bands does
 // not alter monitoring, map markers, history or classification.
 // Use comparable local threshold exceedance (metres), never raw height.
 const descending=(a,b)=>a===b?0:a==null?1:b==null?-1:b-a;
 ranked.sort((a,b)=>priority[a.severity]-priority[b.severity]||
  descending(a.exceedance,b.exceedance)||
  (a.severity==="rapid-rise"?descending(a.rate,b.rate):0)||
  a.name.localeCompare(b.name,"en-AU")||a.id.localeCompare(b.id));
 return {rows:bands(FLOOD_BANDS,counts),total:sum(Object.values(counts)),notable,staleSignals,crossings,rapid,top:ranked.slice(0,WALLBOARD_GAUGE_RANK_LIMIT)};
}
export function summariseRain(data,grid,now=Date.now()){
 return summariseRareRainfall(data,grid,now);
}
// Independent measurements ranked together, never added or extrapolated.
export function combinedRainfallTopFive(bom,aims,registry,now=Date.now()){
 const period="since9am",ready=validSESRegionRegistry(registry);
 const raw=dedupeSignificantRainfall(validatedRainfallPayload(bom)?.observations?.[period]??[],period,{minimumMm:0});
 const fresh=raw.filter(r=>qualifiesRainfallSnapshot(r,period,now,90*60000,{minimumMm:0}));
 const scope=queenslandRainfallExportGroups([{title:"Queensland",rows:fresh}],registry);
 const bomRows=scope.groups.flatMap(g=>g.rows).map(r=>({id:"bom:"+r.id,name:r.name,mm:r.mm,source:"BoM",time:r.sourceCreatedAt}));
 const aimsById=new Map();
 for(const row of aims??[]){
  if(!AIMS_QLD_IDS.includes(row?.siteId)||row.id!=="aims:"+row.siteId)continue;
  const r=currentAimsRain(row,period,now);
  if(!r)continue;
  const item={id:row.id,name:row.name,mm:r.mm,source:"AIMS",time:r.observedUtc};
  const old=aimsById.get(item.id);
  if(!old||Date.parse(item.time)>Date.parse(old.time))aimsById.set(item.id,item);
 }
 const aimsRows=[...aimsById.values()];
 const rows=[...bomRows,...aimsRows].filter(r=>r.mm>0&&typeof r.name==="string"&&r.name.trim())
  .sort((a,b)=>b.mm-a.mm||a.name.localeCompare(b.name,"en-AU")||a.id.localeCompare(b.id)).slice(0,WALLBOARD_GAUGE_RANK_LIMIT);
 const bomStatus=!ready?"registry":!bom||!bomRows.length?"unavailable":(bom.failed?.length||scope.unverified||raw.length!==fresh.length)?"partial":"current";
 const aimsStatus=!aimsRows.length?"unavailable":aimsRows.length<AIMS_QLD_IDS.length?"partial":"current";
 return {rows,bomCount:bomRows.length,aimsCount:aimsRows.length,aimsTotal:AIMS_QLD_IDS.length,bomStatus,aimsStatus};
}
export function aepPeakCatchment(model,registry){
 if(!model?.peak)return "No current observations";
 const basin=catchmentForStation(model.peak,registry);
 return basin?basin+" catchment":"Catchment unavailable";
}
export function summariseWind(rows,now=Date.now()){
 const day=ms=>new Date(ms+10*3600000).toISOString().slice(0,10);
 const current=unique(rows,x=>String(x?.wmo??"")).filter(s=>{
  const at=Date.parse(s.observedUtc);
  return s.current===true&&Number.isFinite(at)&&at<=now+300000&&now-at<=WIND_OBS_VALID_AGE_MS&&day(at)===day(now);
 });
 const peak=current.filter(x=>finite(x.todayMaximumGustKmh)).sort((a,b)=>b.todayMaximumGustKmh-a.todayMaximumGustKmh)[0]??null;
 const counts={destructive:0,damaging:0,gale:0,below:0};
 for(const s of current)counts[windStationSeverity(s)]++;
 return {peak,counts,total:current.length,qualifying:counts.destructive+counts.damaging+counts.gale};
}
export function formatCountdown(next,now=Date.now()){
 if(!next)return "—";
 const seconds=Math.max(0,Math.ceil((next-now)/1000));
 return String(Math.floor(seconds/60)).padStart(2,"0")+":"+String(seconds%60).padStart(2,"0");
}

// Routine optional history and crossing checks are not a live bulletin fault.
// Keep explicit coverage warnings when the official source is partial or stale.
export function wallboardFloodHealth(status={},coverage={},summary={}){
 if(status.kind==="error")return {kind:"error",message:"Latest BoM check failed · retained observations may be stale"};
 if(status.partial)return {kind:"warning",message:"Partial data coverage · BoM height feed"};
 const stale=Math.max(Number(status.staleOfficial)||0,Number(summary.staleSignals)||0);
 if(stale)return {kind:"warning",message:"Stale observations excluded from current signals"};
 const meta=status.metadataCoverage;
 if(status.metadataFallback&&meta&&Number.isFinite(meta.total)&&Number.isFinite(meta.matched)&&meta.matched<meta.total)
  return {kind:"warning",message:"Partial data coverage · station locations "+meta.matched+"/"+meta.total};
 const affected=Math.max(0,Number(status.historyScreeningAlertsAffected)||0);
 if(affected)return {kind:"ok",message:"Monitoring active · "+affected+" signal"+(affected===1?"":"s")+" awaiting rise checks"};
 if(coverage.sourceMissing||status.historySourceMissing)
  return {kind:"warning",message:"Partial data coverage · some station references unavailable"};
 if(coverage.pending||coverage.checking||status.screeningIncomplete)
  return {kind:"ok",message:"Monitoring active · additional station checks underway"};
 return {kind:"ok",message:"Monitoring active"};
}
