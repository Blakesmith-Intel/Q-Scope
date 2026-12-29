// Shared exact-cell catalogue. No browser-point calls, IFD fallback, or
// recalculation of official design depths. Packaged verified seed protects
// a cold start; later source snapshots can only improve verified coverage.
import {RARE_SCHEMA,RARE_SOURCE,verifiedRareCell} from './rainfall-rare-table-v1.js';
export const RARE_CATALOGUE_URL='https://raw.githubusercontent.com/Blakesmith-Intel/Q-Scope/rare-rainfall-reference-v1/rare-rainfall.json';
export const RARE_SEED_URL=new URL('../../data/rare-rainfall.json',import.meta.url).href;
export const RARE_REFRESH_MS=15*60000;
// Explicitly approved 30 Dec 2026: these two offshore/coastal cells were
// also absent from the previous IFD inventory. Never assign substitute data.
export const APPROVED_RARE_REFERENCE_EXCEPTIONS=Object.freeze([
 Object.freeze({cell:'-24.1125,152.7125',id:'039059',name:'Lady Elliot Island'}),
 Object.freeze({cell:'-18.5125,146.3875',id:'032141',name:'Lucinda Point'})
]);
export function unverifiedApprovedRareLocations(grid){
 return APPROVED_RARE_REFERENCE_EXCEPTIONS.filter(({cell})=>!verifiedRareCell(cell,grid?.cells?.[cell]));
}
export function mergeRareCatalogue(previous,incoming){
 if(incoming?.schema!==RARE_SCHEMA||incoming.source!==RARE_SOURCE||!incoming.cells||typeof incoming.cells!=='object')throw Error('Unverified Rare table catalogue');
 const cells={...(previous?.cells??{})};
 let accepted=0;
 for(const [key,node] of Object.entries(incoming.cells)){
  if(!verifiedRareCell(key,node))continue;
  accepted++;
  if(!cells[key]||Date.parse(node.verifiedUtc)>Date.parse(cells[key].verifiedUtc))cells[key]=node;
 }
 if(!accepted)throw Error('No verified Rare cells');
 return {schema:RARE_SCHEMA,source:RARE_SOURCE,cells};
}
export function createRareCatalogue({fetchImpl=globalThis.fetch,now=()=>Date.now()}={}){
 let grid={schema:RARE_SCHEMA,source:RARE_SOURCE,cells:{}},lastAttempt=null,seeded=false,pending=null;
 async function ingest(url,cache){
  const r=await fetchImpl(url,{cache,signal:AbortSignal.timeout(15000)});
  if(!r.ok)throw Error('Rare reference HTTP '+r.status);
  grid=mergeRareCatalogue(grid,await r.json());return grid;
 }
 return {get grid(){return grid;},refresh(){
  if(pending)return pending;
  if(lastAttempt!==null&&now()-lastAttempt<RARE_REFRESH_MS)return Promise.resolve(grid);
  lastAttempt=now();
  pending=(async()=>{
   if(!seeded)try{await ingest(RARE_SEED_URL,'force-cache');seeded=true;}catch{}
   try{await ingest(RARE_CATALOGUE_URL,'no-store');}catch{/* retain only verified exact cells */}
   return grid;
  })().finally(()=>{pending=null;});
  return pending;
 }};
}
