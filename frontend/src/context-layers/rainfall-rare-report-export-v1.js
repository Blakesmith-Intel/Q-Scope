// Preserve exact report order and grouping, including actual and comparison
// periods and independently verified reference on Rare reports.
import {rareRainfallDetail} from "./rainfall-rare-consumers-v1.js";
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c]);
export function rainfallRareReportExportHtml(groups,mode){
 const title=mode==="aep"?"Q-Scope Rare rainfall benchmarks":"Q-Scope rainfall totals";
 const sections=(groups??[]).filter(g=>g.rows?.length).map(g=>"<p><strong>"+esc(g.title)+"</strong></p>\n<ul>\n"+g.rows.map(r=>{
  const amount=esc(r.mm.toFixed(1)+" mm - "+r.name);if(mode!=="aep")return "<li>"+amount+"</li>";
  const d=rareRainfallDetail(r);let reference="";
  if(d.referenceUrl){const u=new URL(d.referenceUrl);if(u.protocol==="https:"&&u.hostname==="www.bom.gov.au"&&u.searchParams.get("design")==="rare")reference=' · <a href="'+esc(u.href)+'">Official BoM Rare depth table</a>';}
  return "<li>"+amount+" · "+esc(d.rarity.description)+" · "+esc(d.duration)+" · "+esc(d.comparisonDepthMm)+" mm comparison depth"+reference+"</li>";
 }).join("\n")+"\n</ul>").join("\n");
 return '<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>'+esc(title)+'</title></head><body><h1>'+esc(title)+'</h1>'+sections+"\n</body></html>";
}
