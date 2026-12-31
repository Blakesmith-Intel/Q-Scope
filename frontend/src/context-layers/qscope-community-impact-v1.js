import {floodImpactPresentation,sharedFloodStore} from "./qscope-flood-current-v1.js?v=20261205-flood-v3";
// Read-only consolidation of road, power and water snapshots. No relay or map changes.
import {waterImpactPresentation,sharedWaterStore} from "./qscope-water-current-v1.js?v=20261205-water-v3";
import {publishedLgaKey,sharedIndependentPowerLga} from "./power-outage-published-lga-v1.js?v=20270101-independent-power-v1";
import {roadOwnershipClass} from "./road-ownership-report-v1.js?v=road-ownership-report-20261027-v1";
export const COUNCILS=Object.freeze([
"Aurukun","Balonne","Banana","Barcaldine","Barcoo","Blackall-Tambo","Boulia","Brisbane","Bulloo","Bundaberg","Burdekin","Burke","Cairns","Carpentaria","Cassowary Coast","Central Highlands","Charters Towers","Cherbourg","Cloncurry","Cook","Croydon","Diamantina","Doomadgee","Douglas","Etheridge","Flinders","Fraser Coast","Gladstone","Gold Coast","Goondiwindi","Gympie","Hinchinbrook","Hope Vale","Ipswich","Isaac","Kowanyama","Livingstone","Lockhart River","Lockyer Valley","Logan","Longreach","Mackay","Mapoon","Maranoa","Mareeba","McKinlay","Moreton Bay","Mornington","Mount Isa","Murweh","Napranum","Noosa","North Burnett","Northern Peninsula Area","Palm Island","Paroo","Pormpuraaw","Quilpie","Redland","Richmond","Rockhampton","Scenic Rim","Somerset","South Burnett","Southern Downs","Sunshine Coast","Tablelands","Toowoomba","Torres","Torres Strait Island","Townsville","Western Downs","Whitsunday","Winton","Woorabinda","Wujal Wujal","Yarrabah","Weipa"
].sort((a,b)=>a.localeCompare(b,"en-AU")));
export function impactKey(name){
 const key=publishedLgaKey(String(name??"").replace(/^city of /i,"").replace(/ town authority$/i,""));
 return ({REDLANDS:"REDLAND",TORRESSTRAITISLANDREGIONAL:"TORRESSTRAITISLAND"})[key]??key;
}
// LGA-level operational service coverage, not cadastral network boundaries.
// Energex council permits/connection portal, Ergon tariff guide and QLD
// government distributor guidance. Fraser Coast appears in Energex's
// connection portal; retain both distributors conservatively there.
// Never discard a reconciled provider allocation if coverage changes.
const energexAreas=new Set(["Brisbane","Gold Coast","Gympie","Ipswich","Lockyer Valley","Logan","Moreton Bay","Noosa","Redland","Scenic Rim","Somerset","Sunshine Coast","Fraser Coast"].map(impactKey));
const sharedAreas=new Set(["Gympie","Fraser Coast"].map(impactKey));
const providerLinks={Energex:"https://www.energex.com.au/outages/outage-finder",Ergon:"https://www.ergon.com.au/network/outages/outage-finder"};
export function applicablePowerProviders(name,allocated=[]){
 const key=impactKey(name),result=new Set();
 if(energexAreas.has(key))result.add("Energex");
 if(key!=="WEIPA"&&(!energexAreas.has(key)||sharedAreas.has(key)))result.add("Ergon");
 for(const provider of allocated)if(Object.hasOwn(providerLinks,provider))result.add(provider);
 return [...result];
}
const getRoadAge=30*60000;
const registry=new Map();
export function registerImpactSource(name,read){registry.set(name,read);}
const fresh=(ms,now,max)=>Number.isFinite(ms)&&ms>0&&ms<=now+120000&&now-ms<max;
const uniq=items=>[...new Map(items.filter(i=>i?.id!=null&&String(i.id).trim()).map(i=>[String(i.id),i])).values()];
// Reuse the map explorer's existing unique provider incidents and government
// LGA intersections. A provider point locates an incident, not a multi-customer
// footprint. Missing counts, multi-LGA areas and unlocated events stay unresolved.
export function mappedPowerByCouncil(layer,now,known,partialProviders=new Map()){
 const at=Number(layer?.status?.loadedAt);
 const valid=layer?.loaded&&fresh(at,now,60*60000)&&["ok","warning"].includes(layer.status?.kind)&&Array.isArray(layer.status?.providers);
 const providers=new Map(),byLga=new Map(),events=new Map(),unknown=new Set();
 if(!valid)return {providers,byLga,unknown,at:null};
 for(const name of layer.status.providers){
   if(!providerLinks[name])continue;
   const incomplete=(layer.status.failedProviders??[]).some(x=>String(x.provider??"")===name||String(x.provider??"").startsWith(name+" "));
   providers.set(name,{name,at,incomplete});
 }
 function add(item,key){
   const name=item?.summary?.provider,id=String(item?.id??"");
   if(!providers.has(name)||!id||item.summary.type!=="UNPLANNED")return;
   const partial=partialProviders.get(name);
   if(partial){
     const eventId=String(item.summary.eventId??id.split(":").at(-1)).trim();
     if(!partial.unmatchedEventIds.includes(eventId))return;
   }
   const identity=name+"|"+id;
   if(!events.has(identity))events.set(identity,{item,name,keys:new Set(),unlocated:false});
   const e=events.get(identity);
   if(key&&known.has(key))e.keys.add(key);
   else {e.unlocated=true;unknown.add(identity);}
 }
 for(const group of layer.groups??[])for(const item of group.items??[])add(item,impactKey(group.name));
 for(const item of layer.unlocated??[])add(item,null);
 for(const [id,e] of events){
   if(e.unlocated||!e.keys.size)providers.get(e.name).incomplete=true;
   const raw=e.item.feature?.properties?.CUSTOMERS_AFFECTED;
   const count=raw===null||raw===undefined||String(raw).trim()===""?null:Number(raw);
   const validCount=Number.isSafeInteger(count)&&count>=0;
   const geom=e.item.feature?.geometry?.type;
   const entire=e.keys.size===1&&!e.unlocated&&(["Polygon","MultiPolygon"].includes(geom)||(geom==="Point"&&count===1));
   for(const key of e.keys){
     if(!byLga.has(key))byLga.set(key,new Map());
     const row=byLga.get(key);
     if(!row.has(e.name))row.set(e.name,{count:0,events:0,incomplete:false});
     const p=row.get(e.name);p.events++;
     if(entire&&validCount)p.count+=count;
     else {p.incomplete=true;unknown.add(id);}
   }
 }
 return {providers,byLga,unknown,at};
}
export function buildImpactReport({road,ownership,power,powerMap,water,flood,now=Date.now(),councils=COUNCILS}={}){
 const roadFresh=road?.loaded&&fresh(road.at,now,getRoadAge);
 const roadState=!roadFresh?"unavailable":road.status?.kind==="ok"?"current":road.status?.kind==="loading"?"checking":"stale";
 const roadBy=new Map(),unknown=[];
 const known=new Set(councils.map(impactKey));
 if(roadFresh)for(const group of road.groups??[]){
   const key=impactKey(group.name);
   if(!known.has(key)){unknown.push(...(group.items??[]));continue;}
   roadBy.set(key,uniq([...(roadBy.get(key)??[]),...(group.items??[])]));
 }
 const owner=fresh(ownership?.at,now,10*60000)?ownership.snapshot:null;
 const p=power?.snapshot;
 const pFresh=(stamp,max)=>Number.isFinite(Date.parse(stamp))&&Date.parse(stamp)<=now+5*60000&&now-Date.parse(stamp)<=max;
 const sources=p?.independent?p.rankingParts:p?.verifiedProviders;
 const pValid=!!p&&pFresh(p.snapshotUtc,35*60000)&&sources?.size>0&&[...sources.values()].every(v=>pFresh(v.sourceUpdatedUtc,45*60000));
 const providers=pValid?[...sources.values()].filter(v=>Object.hasOwn(providerLinks,v.name)):[];
 const pState=!pValid?"unavailable":providers.length!==2?"partial":/unavailable|checking/i.test(power?.message??"")||providers.some(v=>v.retained)?"retained":"current";
 const pBy=new Map(),powerUnknown=[];
 if(pValid)for(const [raw,group] of p.byLga){
   const key=impactKey(group.name||raw);
   if(!known.has(key)||pBy.has(key)){powerUnknown.push(group.name||raw);continue;}
   pBy.set(key,group);
 }
 const partialProviders=new Map(providers.filter(v=>v.partial).map(v=>[v.name,v]));
 const mapped=p?.independent?{byLga:new Map(),providers:new Map(),unknown:new Set(),at:null}:mappedPowerByCouncil(powerMap,now,known,partialProviders);
 const fallbackProviders=[...mapped.providers.values()].filter(v=>!providers.some(p=>p.name===v.name&&!p.partial));
 const rows=councils.map(name=>{
   const key=impactKey(name),items=roadBy.get(key)??[],split={state:0,local:0,unverified:0};
   for(const item of items)split[roadOwnershipClass(item.id,owner)]++;
   const pg=pBy.get(key);
   const roadStatus=roadState==="current"&&unknown.length?"partial":roadState;
   const mapRow=mapped.byLga.get(key);
   const applicable=applicablePowerProviders(name,[...(pg?.providers?.keys()??[]),...(mapRow?.keys()??[])]);
   const powerProviders=applicable.map(name=>{
     const v=providers.find(p=>p.name===name);
     if(v&&(!v.partial||pg?.providers?.has(name))){
       const eventIds=[...(pg?.events??[])];
       const events=eventIds.filter(id=>id.startsWith(name+":")).length;
       return {name,at:v.sourceUpdatedUtc,url:v.sourceUrl??providerLinks[name],count:pg?.providers?.get(name)??0,
         events:pg?.providers?.size===1&&pg.providers.has(name)?eventIds.length:events,
         incomplete:!!v.partial||powerUnknown.length>0,retained:!!(v.retained||/unavailable|checking/i.test(power?.message??"")),basis:p?.independent?"mapped":"published"};
     }
     const fallback=mapped.providers.get(name),row=mapRow?.get(name);
     if(fallback){
       const incomplete=!!v?.partial||fallback.incomplete||!!row?.incomplete;
       const count=row?.count??0,events=row?.events??0;
       return {name,at:fallback.at,url:providerLinks[name],count:incomplete&&count===0?null:count,
         events:incomplete&&events===0?null:events,incomplete,retained:false,basis:"mapped"};
     }
     return {name,at:null,url:providerLinks[name],count:null,events:null,incomplete:true,retained:false,basis:"unavailable"};
   });
   const available=powerProviders.filter(v=>v.count!==null);
   const incomplete=powerProviders.some(v=>v.incomplete||v.count===null);
   const powerStatus=!available.length?"unavailable":incomplete?"partial":available.some(v=>v.retained)?"retained":"current";
   const confirmed=available.reduce((sum,v)=>sum+v.count,0);
   const knownEvents=powerProviders.filter(v=>v.events!==null);
   const eventCount=knownEvents.reduce((sum,v)=>sum+v.events,0);
   const customers=available.length&&(!incomplete||confirmed>0)?confirmed:null;
   const events=knownEvents.length&&(eventCount>0||knownEvents.length===applicable.length&&applicable.length>0)?eventCount:null;
   const waterImpact=waterImpactPresentation(water,name,now);
   const floodImpact=floodImpactPresentation(flood,name,now);
   // Presentation only: do not attach statewide coverage flags to each
   // individually verified severity. A fresh, successfully retrieved empty
   // council row means no warning reported in the available official data.
   if(floodImpact.events.length){
     floodImpact.summary=floodImpact.summary.replace(/ · partial$/,"");
     if(floodImpact.delayed||floodImpact.events.some(e=>e.retained||Date.parse(e.expiry)<=now))floodImpact.summary+=" · last reported";
   }else if(floodImpact.checkedAt&&floodImpact.delayed&&Object.keys(flood?.errors??{}).length===0&&flood.rows[name].length===0){
     floodImpact.summary="Nil at last check";floodImpact.rank=null;
   }else if(floodImpact.checkedAt&&!floodImpact.delayed&&!flood?.refreshFailed&&
     Object.keys(flood?.errors??{}).length===0&&flood.rows[name].length===0){
     floodImpact.summary="Nil reported";floodImpact.rank=0;
   }
   return {name,key,roadStatus,roadCount:roadFresh?items.length:null,items,split,
     roadAt:roadFresh?road.at:null,powerStatus,customers,events,powerProviders,
     waterStatus:waterImpact.summary,waterImpact,floodStatus:floodImpact.summary,floodRank:floodImpact.rank,floodImpact};
 });
 return {rows,roadState,pState,roadAt:roadFresh?road.at:null,ownerAt:owner?ownership.at:null,
   unknownRoads:uniq(unknown).length,unknownPower:powerUnknown,powerAt:pValid?p.snapshotUtc:mapped.at,providers,
   fallbackProviders,unallocatedMapEvents:p?.independent?p.unresolved:mapped.unknown.size,independent:!!p?.independent};
}
const fmt=n=>n==null?"—":n.toLocaleString("en-AU");
export const metric=n=>n==null?"Unavailable":fmt(n);
export function coverageNotice(report){
 const issues=["electricity figures cover Energex and Ergon only"];
 if(report.independent)issues.push("location-based LGA counts calculated by Q-SCOPE from direct provider incidents and Queensland Government boundaries; not provider-published council splits");
 if(report.roadState!=="current")issues.push("road figures may be incomplete or out of date");
 if(report.unknownRoads)issues.push(report.unknownRoads+" road closure"+(report.unknownRoads===1?" is":"s are")+" not yet assigned to a council");
 if(report.rows.some(r=>r.powerStatus!=="current")){
   const unavailable=["Energex","Ergon"].filter(name=>![...report.providers,...report.fallbackProviders].some(p=>p.name===name));
   if(unavailable.length)issues.push(unavailable.join(" and ")+" verified outage figures unavailable; awaiting provider update");
   else if(report.providers.some(p=>p.retained))issues.push("some power figures use the last verified provider update");
   if(report.rows.some(r=>r.powerStatus==="partial"||r.powerStatus==="unavailable"))issues.push("some council areas have incomplete power coverage");
 }
 if(report.providers.some(p=>p.partial))issues.push(report.independent?"some provider incident counts could not be allocated to a council or provider coverage is incomplete":"published council allocations shown; some outage customers are not yet allocated");
 if(report.fallbackProviders.length)issues.push("using existing provider outage records where published council totals are unavailable");
 if(report.unallocatedMapEvents&&report.fallbackProviders.length)issues.push("some outage customer counts cannot be assigned to one council");
 if(report.unknownPower.length)issues.push("some electricity outages could not be assigned to a council");
 if(report.rows.some(r=>r.waterImpact?.quality?.stale))issues.push("water advisories retained from last verified official notices; consult the issuing authority for current status");
 if(report.rows.some(r=>r.floodImpact?.delayed))issues.push("flood warning refresh delayed; last reported warnings retained until official resolution");
 if(report.rows.some(r=>r.floodImpact?.partial))issues.push("flood warning coverage incomplete or unavailable; Nil reported means no warning in the available data, not an all-clear");
 return issues.length?"Data notice: "+issues.join("; ")+". Figures show confirmed information only.":"";
}
const stamp=v=>v?new Date(v).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",dateStyle:"short",timeStyle:"short"})+" AEST":"Unavailable";
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const $=id=>document.getElementById(id);
// Accessible inline icons, no third-party icon library or image requests.
const sectionIcons={
 road:["M8 2 3 22 M16 2l5 20 M12 3v4 M12 10v4 M12 17v4"],
 power:["M4 22 7 2 M20 22 17 2 M3 7h18 M5 11h14 M7 2h10 M8 17h8"],
 water:["M12 2C10 6 5 11 5 15a7 7 0 0 0 14 0c0-4-5-9-7-13Z M8 16c0 2 1 3 3 4"],
 flood:["M2 13l5-5 5 5 M4 11v5 M10 11v5 M2 18q2-3 5 0t5 0 5 0 5 0 M2 22q2-3 5 0t5 0 5 0 5 0 M17 3v9 M14 6l3-3 3 3"]
};
function sectionHeading(label,kind){
 const h=make("h4",null,"impact-section-heading");
 const ns="http://www.w3.org/2000/svg",svg=document.createElementNS(ns,"svg");
 for(const [k,v] of Object.entries({viewBox:"0 0 24 24",width:"24",height:"24",fill:"none",stroke:"currentColor","stroke-width":"1.8","stroke-linecap":"round","stroke-linejoin":"round","aria-hidden":"true",focusable:"false"}))svg.setAttribute(k,v);
 for(const path of sectionIcons[kind]){const node=document.createElementNS(ns,"path");node.setAttribute("d",path);svg.append(node);}
 h.append(svg,document.createTextNode(label));return h;
}
const csvCell=v=>{let s=String(v??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
export function reportCsv(rows){return [
 ["LGA","Road closures","Road status","State-controlled","Local","Ownership unverified","Unplanned power outage customers","Unplanned power outages","Power status","Water","Flood warning"],
 ...rows.map(r=>[r.name,r.roadCount,r.roadStatus,r.roadCount==null?null:r.split.state,r.roadCount==null?null:r.split.local,r.roadCount==null?null:r.split.unverified,r.customers,r.events,r.powerStatus,r.waterStatus,r.floodStatus])
 ].map(row=>row.map(csvCell).join(",")).join("\r\n");}
// Sort actual event counts, never display strings. Null means data unavailable.
export function sortImpactRows(rows,mode){
 const count=n=>Number.isSafeInteger(n)&&n>=0?n:-1;
 const score=r=>{
   if(mode==="roads")return count(r.roadCount);
   if(mode==="power")return count(r.customers);
   if(mode==="flood")return count(r.floodRank);
   if(mode==="water"){
     const scopes=[r.waterImpact?.supply,r.waterImpact?.quality];
     const n=scopes.reduce((sum,s)=>sum+(Array.isArray(s?.events)?s.events.length:0),0);
     return n>0?n:scopes.some(s=>s?.label==="Data unavailable")||!r.waterImpact?-1:0;
   }
   return 0;
 };
 return [...rows].sort((a,b)=>score(b)-score(a)||a.name.localeCompare(b.name));
}
// The shared module is imported by road/power and the headless wallboard.
// Only the map document explicitly invokes this UI entry point.
export function mountCommunityImpactReport(){
 if(typeof document==="undefined")return false;
 const dialog=$("qscopeCommunityImpactReport"),open=$("openQscopeCommunityImpactReport");
 if(typeof dialog?.showModal!=="function"||typeof open?.addEventListener!=="function")return false;
 const select=$("qscopeImpactLga"),search=$("qscopeImpactSearch"),sort=$("qscopeImpactSort"),body=$("qscopeImpactRows"),detail=$("qscopeImpactDetail"),status=$("qscopeImpactStatus");
 const close=$("closeQscopeCommunityImpactReport"),exportButton=$("qscopeImpactExport");
 if(![select,search,sort,close,exportButton].every(n=>typeof n?.addEventListener==="function")||!body||!detail||!status||typeof dialog.addEventListener!=="function")return false;
 if(dialog.dataset.communityImpactMounted==="true")return true;
 dialog.dataset.communityImpactMounted="true";
 let rows=[],timer=null,signature="";
 for(const name of COUNCILS){const option=make("option",name);option.value=impactKey(name);select.append(option);}
 function selected(){return rows.find(r=>r.key===select.value);}
 function renderDetail(){
   const r=selected();detail.replaceChildren();if(!r)return;
   detail.append(make("h3",r.name),sectionHeading("Road closures","road"),make("p","Closures: "+metric(r.roadCount)));
   if(r.roadAt)detail.append(make("p","Updated: "+stamp(r.roadAt)));
   if(r.roadCount!=null)detail.append(make("p","State-controlled: "+r.split.state+" · Local: "+r.split.local+(r.split.unverified?" · Ownership not confirmed: "+r.split.unverified:"")));
   for(const record of r.items){
     const s=record.summary??{},line=make("p",[s.roadName||"Unnamed road",s.locality,s.eventDueTo||s.eventSubtype||s.eventType].filter(Boolean).join(" · "));
     line.append(document.createTextNode(" · Updated "+String(s.lastUpdated??"unavailable")));
     detail.append(line);
   }
   detail.append(sectionHeading("Unplanned power outages","power"),make("p",(r.powerStatus==="partial"?"Confirmed customers: ":"Customers: ")+metric(r.customers)+" · Outages: "+metric(r.events)));
   if(!r.powerProviders.length)detail.append(make("p","Provider coverage not verified."));
   for(const p of r.powerProviders){
     const line=make("p",p.name+": "+(p.count===null?"Customers unavailable":fmt(p.count)+" customers")+(p.events!==null?" · "+fmt(p.events)+" outages":"")+(p.at?" · "+(p.basis==="mapped"?"Checked: ":"Updated: ")+stamp(p.at):""));
     if(p.basis==="mapped")line.append(document.createTextNode(" · Mapped provider records"));
     try{const url=new URL(p.url);if(url.protocol==="https:"){const a=make("a"," Official source ↗");a.href=url.href;a.target="_blank";a.rel="noopener noreferrer";line.append(a);}}catch{}
     detail.append(line);
   }
   detail.append(sectionHeading("Water","water"));
   for(const [label,scope] of [["Supply disruptions",r.waterImpact.supply],["Drinking-water advisories",r.waterImpact.quality]]){
     detail.append(make("p",label+": "+scope.label));
     for(const event of scope.events){
       const line=make("p",event.title+" · "+event.location);
       const a=make("a"," Official source ↗");a.href=event.url;a.target="_blank";a.rel="noopener noreferrer";line.append(a);detail.append(line);
     }
     if(scope.checkedAt)detail.append(make("p",(scope.stale?"Last verified (not rechecked): ":"Checked: ")+stamp(scope.checkedAt)));
   }
   detail.append(sectionHeading("Flood warning","flood"));
   const floodLine=make("p",r.floodStatus+" · Issued catchment applicability, not inundation extent.");
   const floodLink=make("a"," Official BoM warnings ↗");floodLink.href="https://www.bom.gov.au/qld/warnings.shtml";floodLink.target="_blank";floodLink.rel="noopener noreferrer";floodLine.append(floodLink);detail.append(floodLine);
   if(r.floodImpact.checkedAt)detail.append(make("p","Snapshot checked: "+stamp(r.floodImpact.checkedAt)));
   for(const e of r.floodImpact.events){const line=make("p",e.severity+" · "+e.description+" · "+e.product+" · "+(e.scope==="forecast-site"?"Forecast site":"Warned catchment")+" · Issued: "+stamp(e.issued)+(e.retained?" · Retained / unverified refresh":""));const link=make("a"," Official BoM warnings ↗");link.href="https://www.bom.gov.au/qld/warnings.shtml";link.target="_blank";link.rel="noopener noreferrer";line.append(link);detail.append(line);}
 }
 function filtered(){
   const q=search.value.trim().toLowerCase(),mode=sort.value;
   const list=rows.filter(r=>r.name.toLowerCase().includes(q));
   return sortImpactRows(list,mode);
 }
 function renderTable(){
   body.replaceChildren();
   for(const r of filtered()){
     const tr=make("tr"),td=make("td"),btn=make("button",r.name);
     btn.type="button";btn.addEventListener("click",()=>{select.value=r.key;renderDetail();detail.scrollIntoView({block:"nearest"});});
     td.append(btn);tr.append(td,make("td",metric(r.roadCount,r.roadStatus)),make("td",metric(r.customers,r.powerStatus)),make("td",r.waterStatus),make("td",r.floodStatus));body.append(tr);
   }
 }
 function refresh(){
   if(!dialog.open)return;
   const read=name=>{try{return registry.get(name)?.();}catch{return null;}};
   // Demand refresh only while visible; shared store enforces the existing 15-minute cadence.
   void sharedIndependentPowerLga.refresh();
   void sharedWaterStore.refresh();
   void sharedFloodStore.refresh();
   const report=buildImpactReport({road:read("road"),ownership:read("ownership"),power:sharedIndependentPowerLga.read(),powerMap:null,water:sharedWaterStore.read(),flood:sharedFloodStore.read()});
   const text="Roads updated: "+stamp(report.roadAt)+" · Unplanned power outages snapshot: "+stamp(report.powerAt)+" · Flood warnings checked: "+stamp(report.rows.find(r=>r.floodImpact?.checkedAt)?.floodImpact.checkedAt)+(coverageNotice(report)?" | "+coverageNotice(report):"");
   const next=JSON.stringify([report.rows,text]);if(signature===next)return;
   signature=next;rows=report.rows;status.textContent=text;renderTable();renderDetail();
 }
 open.addEventListener("click",()=>{if(dialog.open)return;dialog.showModal();signature="";refresh();timer=setInterval(refresh,1000);search.focus();});
 close.addEventListener("click",()=>dialog.close());
 dialog.addEventListener("close",()=>{clearInterval(timer);timer=null;});
 search.addEventListener("input",renderTable);sort.addEventListener("change",renderTable);select.addEventListener("change",renderDetail);
 exportButton.addEventListener("click",()=>{
   refresh();const url=URL.createObjectURL(new Blob([reportCsv(filtered())],{type:"text/csv;charset=utf-8"}));
   const a=make("a");a.href=url;a.download="qscope-community-impact-"+new Date().toISOString().slice(0,10)+".csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
 });
 return true;
}
