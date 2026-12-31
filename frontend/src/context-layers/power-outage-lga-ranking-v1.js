// Provider-published allocations first; conservative geographic fallback from existing incidents.
import {uniqueOutageEvents,outageGeometrySignature} from "./outage-lga-spatial-v2.js?v=outage-geometry-lga-20261020-v1";
import {publishedLgaKey} from "./power-outage-published-lga-v1.js?v=20270101-independent-power-v1";

export function completePowerLgaCoverage(snapshot){
 if(typeof snapshot?.rankingComplete==="boolean")return snapshot.rankingComplete;
 return !!snapshot && ["Energex","Ergon"].every(name=>{
  const provider=snapshot.verifiedProviders.get(name);
  return provider && !provider.partial;
 });
}
export function officialLgaCustomers(snapshot,name){
 const row=snapshot?.byLga.get(publishedLgaKey(name));
 return row ? row.customers : completePowerLgaCoverage(snapshot) ? 0 : null;
}
export function rankPowerLgaGroups(groups,snapshot){
 return groups.map(group=>({group,count:officialLgaCustomers(snapshot,group.name)}))
  .sort((a,b)=>(b.count??-1)-(a.count??-1)||a.group.name.localeCompare(b.group.name,"en-AU"))
  .map(x=>x.group);
}
export function summariseTopPowerLgas(state){
 const snapshot=state?.snapshot;
 if(!snapshot)return {rows:[],status:"unavailable",at:null};
 const rows=rankPowerLgaGroups([...snapshot.byLga.values()],snapshot)
  .filter(row=>Number.isSafeInteger(row.customers)&&row.customers>0)
  .slice(0,5).map(row=>({name:row.name,count:row.customers}));
 const retained=[...snapshot.verifiedProviders.values()].some(p=>p.retained)||
  ((!snapshot.geographic||snapshot.rankingParts)&&/unavailable|checking|expired/i.test(state.message??""));
 return {rows,status:!completePowerLgaCoverage(snapshot)?"partial":retained?"retained":"current",at:snapshot.snapshotUtc,geographic:!!snapshot.geographic,coverage:!!snapshot.rankingParts,notice:powerLgaRankingNotice(snapshot,retained)};
}

// Only missing providers or explicitly unmatched events qualify. A complete
// publisher allocation always wins; do not add mapped counts to its totals.
export function needsGeographicAllocation(item,published){
 const provider=item.summary.provider;
 if(!["Energex","Ergon"].includes(provider))return false;
 const source=published?.verifiedProviders.get(provider);
 return !source || (source.partial && source.unmatchedEventIds?.includes(String(item.summary.eventId??"").trim()));
}
export function geographicOutageGroups(groups,published){
 return groups.map(g=>({...g,items:g.items.filter(i=>needsGeographicAllocation(i,published))})).filter(g=>g.items.length);
}
export function combinePowerLgaRanking(state,groups,eventLgas,feed){
 const published=state?.snapshot;
 const providers=published?.verifiedProviders??new Map();
 const available=new Set(feed?.providers??[]);
 const failed=feed?.failedProviders??[];
 const completeFeed=name=>available.has(name)&&!failed.some(f=>String(f.provider??"")===name||String(f.provider??"").startsWith(name+" "));
 const byLga=new Map([...published?.byLga??[]].map(([key,r])=>[key,{...r,basis:"published"}]));
 const missing=["Energex","Ergon"].filter(name=>!providers.has(name)||providers.get(name).partial);
 if(!missing.length)return state;
 let unresolved=0,unallocated=0,unknownCounts=0,geographicEvents=0;
 const seenByProvider=new Map();
 for(const [id,item] of uniqueOutageEvents(groups)){
  const name=item.summary.provider;
  if(!available.has(name)||!needsGeographicAllocation(item,published))continue;
  const seen=seenByProvider.get(name)??new Set();
  seen.add(String(item.summary.eventId??"").trim());seenByProvider.set(name,seen);
  const raw=item.feature?.properties?.CUSTOMERS_AFFECTED;
  const count=raw===null||raw===undefined||String(raw).trim()===""?null:Number(raw);
  const valid=Number.isSafeInteger(count)&&count>=0;
  const location=eventLgas.get(id),geom=item.feature?.geometry?.type;
  const key=location?.councils?.length===1?publishedLgaKey(location.councils[0]):"";
  const exact=location?.verified===true&&location.signature===outageGeometrySignature(item.feature)&&key&&
   (geom==="Polygon"||geom==="MultiPolygon"||(geom==="Point"&&count===1));
  if(!valid||!exact){unresolved++;if(valid)unallocated+=count;else unknownCounts++;continue;}
  geographicEvents++;
  const old=byLga.get(key);
  byLga.set(key,{name:old?.name??location.councils[0],customers:(old?.customers??0)+count,
   basis:old?.basis==="published"||old?.basis==="mixed"?"mixed":"geographic"});
 }
 // A partial publisher is not complete just because an unmatched event is absent
 // from a different-time map snapshot. Require every stated unmatched ID.
 let complete=unresolved===0;
 for(const name of missing){
  if(!completeFeed(name))complete=false;
  const p=providers.get(name);
  if(p?.partial && (!p.unmatchedEventIds?.length||p.unmatchedEventIds.some(id=>!seenByProvider.get(name)?.has(String(id)))))complete=false;
 }
 const usesGeometry=missing.some(name=>available.has(name));
 if(!published&&!usesGeometry)return state;
 return {...state,snapshot:{...published,byLga,verifiedProviders:providers,
  snapshotUtc:published?.snapshotUtc??(feed?.loadedAt?new Date(feed.loadedAt).toISOString():null),
  rankingComplete:complete,geographic:usesGeometry,geographicEvents,unresolved,unallocated,unknownCounts}};
}
export function powerLgaRankingNotice(snapshot,retained=false){
 if(!snapshot)return "LGA data unavailable";
 if(snapshot.rankingParts){
  const parts=snapshot.rankingParts,details=[];
  if(snapshot.geographic)details.push("Location-based LGA counts");
  else details.push(retained?"Last verified LGA counts":"Provider LGA counts");
  if(snapshot.geographic&&retained)details.push("retained");
  if(snapshot.unallocated)details.push(snapshot.unallocated.toLocaleString("en-AU")+" unallocated");
  for(const name of ["Energex","Ergon"]){
   const part=parts.get(name);
   if(!part)details.push(name+" unavailable");
   else if(part.partial&&!part.geographic)details.push(name+" partial");
   else if(part.partial&&part.geographic&&!part.unallocated)details.push(name+" incomplete");
  }
  return details.join(" · ");
 }
 if(!snapshot.geographic)return completePowerLgaCoverage(snapshot)?"Provider-published LGA counts":"Partial provider LGA coverage";
 const details=snapshot.unresolved?" · "+snapshot.unresolved+" unresolved incident"+(snapshot.unresolved===1?"":"s")+
  " ("+snapshot.unallocated.toLocaleString("en-AU")+" known customers unallocated"+(snapshot.unknownCounts?"; some counts unknown":"")+")":"";
 return (completePowerLgaCoverage(snapshot)?"Geographic fallback · ":"Partial geographic fallback · ")+
  (snapshot.verifiedProviders.size?"published + single-LGA mapped counts":"single-LGA mapped counts")+details;
}
