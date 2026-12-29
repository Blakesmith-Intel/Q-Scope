// Candidate only. One separately published exact-source Rare catalogue for
// both map and wallboard. No conventional IFD depth data or per-gauge queries.
import {RARE_SCHEMA,RARE_SOURCE,verifiedRareCell} from "./rainfall-rare-table-v1.js";
import {ifdCellKey} from "./rainfall-ifd-aep-v1.js";
export const RARE_CATALOGUE_URL="https://raw.githubusercontent.com/Blakesmith-Intel/Q-Scope/rare-rainfall-reference-v1/rare-rainfall.json";
export const RARE_CATALOGUE_REFRESH_MS=15*60_000;
export const RARE_PERIODS=Object.freeze(["since9am","lastHour","last24Hours"]);
const count=n=>Number.isInteger(n)&&n>=0;
const plain=x=>x&&typeof x==="object"&&!Array.isArray(x);
export const emptyRareCatalogue=()=>({schema:RARE_SCHEMA,source:RARE_SOURCE,durationPolicy:"next-longer-published-standard-duration",generatedUtc:null,cells:{}});
export function verifiedRareCatalogue(value){
 if(!plain(value)||value.schema!==RARE_SCHEMA||value.source!==RARE_SOURCE||
    value.durationPolicy!=="next-longer-published-standard-duration"||
    !Number.isFinite(Date.parse(value.generatedUtc))||!plain(value.cells))return false;
 const pairs=Object.entries(value.cells);if(!pairs.length||pairs.length>20_000)return false;
 const c=value.coverage;
 if(!plain(c)||!["requiredStandardCells","verifiedStandardCells","targetCells","verifiedTargetCells","wetCells","verifiedWetCells"].every(k=>count(c[k]))||
    c.requiredStandardCells<=0||c.targetCells<c.requiredStandardCells||c.verifiedStandardCells>c.requiredStandardCells||
    c.verifiedTargetCells>c.targetCells||c.wetCells>c.targetCells||c.verifiedWetCells>c.wetCells||
    c.verifiedStandardCells>c.verifiedTargetCells||c.verifiedWetCells>c.verifiedTargetCells||c.verifiedTargetCells>pairs.length)return false;
 return pairs.every(([k,v])=>verifiedRareCell(k,v));
}
export function mergeRareCatalogue(previous,incoming){
 if(!verifiedRareCatalogue(incoming))throw Error("Unverified Rare reference catalogue");
 // Do not allow a stale/partial republish to erase previously verified keys
 // or replace a verified newer edition. Do not claim incoming coverage for
 // cells retained from another edition.
 if(previous?.generatedUtc&&Date.parse(incoming.generatedUtc)<Date.parse(previous.generatedUtc))
   throw Error("Older Rare catalogue edition");
 const cells={...previous?.cells};
 for(const [k,cell] of Object.entries(incoming.cells)){
  if(!cells[k]||Date.parse(cell.verifiedUtc)>=Date.parse(cells[k].verifiedUtc))cells[k]=cell;
 }
 return {...incoming,cells};
}
export function createRareCatalogueStore({fetchImpl=globalThis.fetch,now=()=>Date.now(),refreshMs=RARE_CATALOGUE_REFRESH_MS}={}){
 let grid=emptyRareCatalogue(),pending=null,lastAttempt=-Infinity,lastSuccessful=null,error=null;
 return {
  read:()=>grid,
  status:()=>({lastSuccessful,error,inFlight:!!pending,verifiedCells:Object.keys(grid.cells).length,
    sourceStatus:grid.collection?.status??"unverified"}),
  refresh({force=false}={}){
   if(pending)return pending;
   if(!force&&now()-lastAttempt<refreshMs)return Promise.resolve(grid);
   lastAttempt=now();
   pending=(async()=>{
    try{
     const response=await fetchImpl(RARE_CATALOGUE_URL,{cache:"no-store",signal:AbortSignal.timeout(20_000)});
     if(!response.ok)throw Error("Rare catalogue HTTP "+response.status);
     grid=mergeRareCatalogue(grid,await response.json());lastSuccessful=now();error=null;
    }catch(e){error=String(e?.message??e).slice(0,200);} // retain only independently verified Rare cells
    return grid;
   })().finally(()=>{pending=null;});
   return pending;
  }
 };
}
// The release gate independently reconstitutes the required geographic set;
// a reassuring coverage counter alone can never activate a release.
export function rareReleaseCoverage(standard,live,rare,{now=Date.now(),maxAgeMs=30*60_000}={}){
 if(standard?.schema!=="StormTrackerBoM2016IFDCellsV1"||!plain(standard.cells)||!Object.keys(standard.cells).length)
   throw Error("Unverified conventional reference inventory");
 if(!verifiedRareCatalogue(rare))throw Error("Unverified Rare catalogue");
 const standardKeys=new Set(Object.entries(standard.cells).map(([k,v])=>{
  if(!Number.isFinite(v?.latitude)||!Number.isFinite(v?.longitude)||ifdCellKey(v.latitude,v.longitude)!==k)
    throw Error("Conventional reference coordinate/key mismatch: "+k);
  return k;
 }));
 if(live?.format!=="StormTrackerSignificantRainfallV1"||
    !RARE_PERIODS.every(p=>Array.isArray(live.observations?.[p])&&live.observations[p].length>0)||
    !Array.isArray(live.failed)||live.failed.length||
    !Number.isFinite(Date.parse(live.checkedAt))||Date.parse(live.checkedAt)>now+5*60_000||
    now-Date.parse(live.checkedAt)>maxAgeMs)
   throw Error("Current complete BoM observation inventory not verified");
 const wet=new Set(),liveKeys=new Set();
 for(const p of RARE_PERIODS)for(const row of live.observations[p]){
  if(row.period!==p||!row.id||!Number.isFinite(row.mm)||row.mm<0||!Number.isFinite(row.latitude)||!Number.isFinite(row.longitude))
    throw Error("Malformed live station inventory");
  const key=ifdCellKey(row.latitude,row.longitude);liveKeys.add(key);if(row.mm>0)wet.add(key);
 }
 const all=new Set([...standardKeys,...liveKeys]),missing=[...all].filter(k=>!rare.cells[k]).sort(),
       missingWet=[...wet].filter(k=>!rare.cells[k]).sort(),missingStandard=[...standardKeys].filter(k=>!rare.cells[k]).sort();
 return {ready:missing.length===0,required:all.size,verified:all.size-missing.length,requiredStandard:standardKeys.size,
  missingStandard,live:liveKeys.size,wet:wet.size,missingWet,missing};
}
