// Migration candidate: one probability grading contract for the operational
// BoM rainfall layer, report/export and dashboard. Not imported by production
// until the isolated official Rare cell catalogue and packaged UI are accepted.
import {classifyRareRainfall,RARE_BANDS,rareRainfallDisplay} from './rainfall-rare-table-v1.js';
import {dedupeSignificantRainfall,qualifiesRainfallSnapshot,validatedRainfallPayload,rainfallBand} from './significant-rainfall-source-v1.js';

export const RARE_CHART_BANDS=Object.freeze([
 {key:'below',label:'Below 1 in 100',color:'#647986'},
 ...RARE_BANDS.map(({odds,label,color})=>({key:String(odds),label,color})),
 {key:'unknown',label:'Rare table unverified',color:'#66717b'}
]);
const validPosition=r=>Number.isFinite(r.latitude)&&Number.isFinite(r.longitude);
const meets=r=>r.rare.classification==='meets-rare-depth';
// A short intense burst may meet a published Rare depth at less than 50 mm.
// Include those in Rare products; the separate 50/100 mm totals never change.
const rareEligible=r=>r.mm>=50||meets(r);
const keyOf=r=>meets(r)?String(r.rare.odds):r.rare.classification==='below-comparison'?'below':'unknown';
const byDepth=(a,b)=>b.mm-a.mm||String(a.name??'').localeCompare(String(b.name??''))||String(a.id??'').localeCompare(String(b.id??''));
export function rareDurationLabel(grade){
 const a=grade?.actualDurationMinutes,c=grade?.comparisonDurationMinutes;
 const format=n=>Number.isInteger(n/60)?`${n/60} h`:`${n.toFixed(Number.isInteger(n)?0:1)} min`;
 if(!Number.isFinite(a)||!Number.isFinite(c))return 'No supported comparison duration';
 return a===c?`${format(a)} published row`:`${format(a)} observed · ${format(c)} published comparison`;
}
export function prepareRareRainfallPeriod(payload,period,grid,now=Date.now()){
 if(!['since9am','lastHour','last24Hours'].includes(period))throw RangeError('Unknown rainfall period');
 const source=validatedRainfallPayload(payload)?.observations?.[period]??[];
 const raw=dedupeSignificantRainfall(source,period,{minimumMm:0});
 const rows=raw.filter(r=>qualifiesRainfallSnapshot(r,period,now,90*60000,{minimumMm:0})&&validPosition(r))
  .map(r=>({...r,amountBand:rainfallBand(r.mm),rare:classifyRareRainfall({...r,grid})}));
 const wet=rows.filter(r=>r.mm>0),significant=rows.filter(r=>r.mm>=50),eligible=wet.filter(rareEligible);
 const counts={};for(const r of eligible){const k=keyOf(r);counts[k]=(counts[k]??0)+1;}
 return {period,rows,eligible,significant,total:rows.length,wet:wet.length,heavy:significant.filter(r=>r.mm>=100).length,
  rareCount:wet.filter(meets).length,unverified:wet.filter(r=>keyOf(r)==='unknown').length,
  included:eligible.length,peak:rows[0]??null,stale:raw.length-rows.length,
  aep:RARE_CHART_BANDS.map(b=>({...b,count:counts[b.key]??0})),unknown:counts.unknown??0};
}
export function buildRareRainfallReport(periodModel,mode){
 if(mode==='amount')return {mode,groups:[{title:'100 mm or more',key:'100+',rows:periodModel.significant.filter(r=>r.mm>=100).sort(byDepth)},
  {title:'50–99.9 mm',key:'50-99',rows:periodModel.significant.filter(r=>r.mm<100).sort(byDepth)}],total:periodModel.significant.length};
 if(mode!=='aep')throw RangeError('Unknown rainfall report');
 const groups=[...RARE_BANDS].reverse().map(b=>({title:b.label+' AEP benchmark',key:String(b.odds),rows:periodModel.eligible.filter(r=>meets(r)&&r.rare.odds===b.odds).sort(byDepth)}));
 return {mode,groups,total:periodModel.rareCount,observedCount:periodModel.total,unverifiedCount:periodModel.unverified};
}
export function rareRainfallDetail(row){
 return {rarity:rareRainfallDisplay(row.rare),duration:rareDurationLabel(row.rare),source:row.rare.source,
  comparisonDepthMm:row.rare.designDepthMm,referenceUrl:row.rare.referenceUrl??null,verifiedUtc:row.rare.verifiedUtc??null};
}
export function summariseRareRainfall(payload,grid,now=Date.now()){
 const day=prepareRareRainfallPeriod(payload,'since9am',grid,now),hourly=prepareRareRainfallPeriod(payload,'lastHour',grid,now),day24=prepareRareRainfallPeriod(payload,'last24Hours',grid,now);
 return {...day,notable:day.significant.length,peak24:day24.peak,failed:payload?.failed?.length??0,hourly};
}

// Map presentation shares the precise eligibility and data model with charts.
export function rareMapPriority(grade){
 return ({100:2,200:3,500:4,1000:5,2000:6})[grade?.odds]??0;
}
export function rareMapRows(model){
 return [...model.eligible].sort((a,b)=>rareMapPriority(a.rare)-rareMapPriority(b.rare)||a.mm-b.mm||String(a.id).localeCompare(String(b.id)));
}
export function rareMapDisplay(record){
 return {amountColor:record.mm>=100?"#d92d35":record.mm>=50?"#ed871b":"#65b6de",
 amountBand:record.mm>=100?"100 mm or more":record.mm>=50?"50–99.9 mm":"Under 50 mm · Rare benchmark met",
 rarity:rareRainfallDisplay(record.rare)};
}
