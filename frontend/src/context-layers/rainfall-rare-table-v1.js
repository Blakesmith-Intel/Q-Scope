// Operational Rare rainfall classification. Use ONLY
// official BoM Rare depth-table rows; no interpolation, extrapolation,
// neighbouring stations, conventional IFD columns or calculated thresholds.
import {ifdCellKey,rainfallWindowMinutes} from "./rainfall-ifd-aep-v1.js"; // shared coordinate/window helpers only
export const RARE_SCHEMA="QScopeBoM2016RareRainfallCellsV1";
export const RARE_SOURCE="Bureau of Meteorology 2016 Rare Design Rainfall Depth (mm)";
export const RARE_DURATIONS=Object.freeze([1,2,3,4,5,10,15,20,25,30,45,60,90,120,180,270,360,540,720,1080,1440]);
export const RARE_ODDS=Object.freeze([100,200,500,1000,2000]);
export const RARE_BANDS=Object.freeze([
 {odds:100,band:"green",color:"#39734e",label:"1 in 100"},
 {odds:200,band:"yellow",color:"#c39b31",label:"1 in 200"},
 {odds:500,band:"orange",color:"#d47b26",label:"1 in 500"},
 {odds:1000,band:"red",color:"#d44953",label:"1 in 1,000"},
 {odds:2000,band:"purple",color:"#a25ac7",label:"1 in 2,000"}
]);
export function rareComparisonMinutes(duration){
 // A minute is the smallest actual validated period. Preserve the existing
 // first-minute rollover suppression rather than rating yesterday's counter.
 if(!Number.isFinite(duration)||duration<1||duration>1440)return null;
 return RARE_DURATIONS.find(d=>d>=duration)??null;
}
export function verifiedRareCell(cell,node){
 if(!node||node.sourceBaseline!==RARE_SOURCE||!Number.isFinite(Date.parse(node.verifiedUtc))||
    !Number.isFinite(node.latitude)||!Number.isFinite(node.longitude)||
    ifdCellKey(node.latitude,node.longitude)!==cell||
    node.latitude.toFixed(4)+","+node.longitude.toFixed(4)!==cell)return false;
 // Every standard row is present, continuously nondecreasing and contains
 // exactly the official odds. Never confuse intensities or standard IFDs.
 const table=node.depthsMmByMinutes;
 if(!table||Object.keys(table).length!==RARE_DURATIONS.length)return false;
 let prior=null;
 for(const minutes of RARE_DURATIONS){
  const row=table[String(minutes)];
  if(!row||Object.keys(row).length!==RARE_ODDS.length)return false;
  const values=RARE_ODDS.map(odds=>row[String(odds)]);
  if(values.some((v,i)=>!Number.isFinite(v)||v<=0||v>=10000||(i&&v<values[i-1])||(prior&&v<prior[i])))return false;
  prior=values;
 }
 try{
  const u=new URL(node.referenceUrl);
  if(u.protocol!=="https:"||u.hostname!=="www.bom.gov.au"||u.pathname!=="/water/designRainfalls/revised-ifd/"||
     u.searchParams.get("design")!=="rare"||u.searchParams.get("values")!=="depths"||
     Number(u.searchParams.get("latitude"))!==node.latitude||Number(u.searchParams.get("longitude"))!==node.longitude)return false;
 }catch{return false;}
 return true;
}
export function classifyRareRainfall({mm,period,sourceCreatedAt,latitude,longitude,grid}){
 const actualDurationMinutes=rainfallWindowMinutes(period,sourceCreatedAt);
 const comparisonDurationMinutes=rareComparisonMinutes(actualDurationMinutes);
 const cell=Number.isFinite(latitude)&&Number.isFinite(longitude)?ifdCellKey(latitude,longitude):null;
 const result={classification:"unrated",odds:null,band:null,cell,actualDurationMinutes,comparisonDurationMinutes,
   exactDuration:comparisonDurationMinutes===actualDurationMinutes,designDepthMm:null,reason:null,source:RARE_SOURCE};
 if(!Number.isFinite(mm)||mm<0){result.reason="Invalid rainfall measurement";return result;}
 if(!comparisonDurationMinutes){result.reason="No supported observation period";return result;}
 if(grid?.schema!==RARE_SCHEMA||grid?.source!==RARE_SOURCE||!cell||!verifiedRareCell(cell,grid.cells?.[cell])){
  result.reason="Verified local Rare table unavailable";return result;
 }
 const node=grid.cells[cell],row=node.depthsMmByMinutes[String(comparisonDurationMinutes)];
 result.referenceUrl=node.referenceUrl;result.verifiedUtc=node.verifiedUtc;
 for(const grade of [...RARE_BANDS].reverse()){
  if(mm>=row[String(grade.odds)]){
   return {...result,classification:"meets-rare-depth",odds:grade.odds,band:grade.band,designDepthMm:row[String(grade.odds)]};
  }
 }
 // At a rounded-up duration, this only states that the longer comparison
 // threshold was not met, not that the actual shorter event is non-rare.
 return {...result,classification:"below-comparison",designDepthMm:row["100"]};
}
export function rareRainfallDisplay(grade){
 const g=RARE_BANDS.find(x=>x.odds===grade?.odds);
 if(g)return {short:"≥ "+g.label,color:g.color,description:"Meets or exceeds "+g.label+" AEP design-depth benchmark",oneIn:g.label};
 if(grade?.classification==="below-comparison")return {short:"Below 1 in 100",color:"#647986",description:"Below 1 in 100 at the published comparison duration"};
 return {short:"Unrated",color:"#66717b",description:"Verified local Rare table unavailable"};
}
