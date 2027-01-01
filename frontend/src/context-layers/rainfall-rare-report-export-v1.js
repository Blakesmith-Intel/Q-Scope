// Preserve selected group order and measured values, but scope operational
// reporting to source-verified Queensland stations before generating HTML.
import {rareRainfallDetail} from "./rainfall-rare-consumers-v1.js";
import {sesRegionForStation} from "./rainfall-ses-region-v1.js";
// Use the existing official SES/ABS station register, not a nearest-region
// label, BoM flood-map region, station name or approximate border latitude.
// The verified inventory merges DMS and live-map coordinates only within
// 0.004 degrees per axis. A new/relocated station fails closed for export.
export function queenslandRainfallExportGroups(groups,registry){
 const result=[];let included=0,interstate=0,unverified=0;
 for(const group of groups??[]){
  const rows=[];
  for(const row of group.rows??[]){
   const station=registry?.stations?.[String(row.id??"")];
   const region=sesRegionForStation(row,registry,{maxSeparationKm:0.65});
   if(!region||!station||Math.abs(row.latitude-station.latitude)>0.004000001||
      Math.abs(row.longitude-station.longitude)>0.004000001){unverified++;continue;}
   if(region.crossBorder||region.state!=="QLD"){interstate++;continue;}
   rows.push(row);included++;
  }
  if(rows.length)result.push({...group,rows});
 }
 return {groups:result,included,interstate,unverified};
}
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
export function rainfallRareReportExportHtml(groups,mode,registry){
 const title=mode==="aep"?"Q-Scope Queensland land & coastal Rare rainfall benchmarks (BoM)":"Q-Scope Queensland land & coastal rainfall totals (BoM)";
 const sections=queenslandRainfallExportGroups(groups,registry).groups.map(g=>"<p><strong>"+esc(g.title)+"</strong></p>\n<ul>\n"+g.rows.map(r=>{
  const amount=esc(r.mm.toFixed(1)+" mm - "+r.name);if(mode!=="aep")return "<li>"+amount+"</li>";
  const d=rareRainfallDetail(r);let reference="";
  if(d.referenceUrl){const u=new URL(d.referenceUrl);if(u.protocol==="https:"&&u.hostname==="www.bom.gov.au"&&u.searchParams.get("design")==="rare")reference=' · <a href="'+esc(u.href)+'">Official BoM Rare depth table</a>';}
  return "<li>"+amount+" · "+esc(d.rarity.description)+" · "+esc(d.duration)+" · "+esc(d.comparisonDepthMm)+" mm comparison depth"+reference+"</li>";
 }).join("\n")+"\n</ul>").join("\n");
 return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>'+esc(title)+'</title></head><body><h1>'+esc(title)+'</h1>'+sections+"\n</body></html>";
}
