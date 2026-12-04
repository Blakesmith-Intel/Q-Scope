// Read-only consolidation of road snapshots and shared verified power cache. No relay or map changes.
import {publishedLgaKey,sharedPublishedProviderLga} from "./power-outage-published-lga-v1.js?v=20261205-shared-power-v2";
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
const providerLinks={Energex:"https://www.energex.com.au/outages/outage-finder",Ergon:"https://www.ergon.com.au/network/outages/outage-finder","Essential Energy":"https://www.essentialenergy.com.au/outages"};
export function applicablePowerProviders(name,allocated=[]){
 const key=impactKey(name),result=new Set();
 if(energexAreas.has(key))result.add("Energex");
 if(key!=="WEIPA"&&(!energexAreas.has(key)||sharedAreas.has(key)))result.add("Ergon");
 if(key==="GOONDIWINDI")result.add("Essential Energy");
 for(const provider of allocated)result.add(provider);
 return [...result];
}
const getRoadAge=30*60000;
const registry=new Map();
export function registerImpactSource(name,read){registry.set(name,read);}
const fresh=(ms,now,max)=>Number.isFinite(ms)&&ms>0&&ms<=now+120000&&now-ms<max;
const uniq=items=>[...new Map(items.filter(i=>i?.id!=null&&String(i.id).trim()).map(i=>[String(i.id),i])).values()];
export function buildImpactReport({road,ownership,power,now=Date.now(),councils=COUNCILS}={}){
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
 const pValid=!!p&&pFresh(p.snapshotUtc,35*60000)&&p.verifiedProviders?.size>0&&[...p.verifiedProviders.values()].every(v=>pFresh(v.sourceUpdatedUtc,45*60000));
 const providers=pValid?[...p.verifiedProviders.values()]:[];
 const pState=!pValid?"unavailable":providers.length!==2?"partial":/unavailable|checking/i.test(power?.message??"")||providers.some(v=>v.retained)?"retained":"current";
 const pBy=new Map(),powerUnknown=[];
 if(pValid)for(const [raw,group] of p.byLga){
   const key=impactKey(group.name||raw);
   if(!known.has(key)||pBy.has(key)){powerUnknown.push(group.name||raw);continue;}
   pBy.set(key,group);
 }
 const rows=councils.map(name=>{
   const key=impactKey(name),items=roadBy.get(key)??[],split={state:0,local:0,unverified:0};
   for(const item of items)split[roadOwnershipClass(item.id,owner)]++;
   const pg=pBy.get(key);
   const roadStatus=roadState==="current"&&unknown.length?"partial":roadState;
   const applicable=applicablePowerProviders(name,pg?.providers?.keys()??[]);
   const powerProviders=applicable.map(name=>{
     const v=providers.find(p=>p.name===name);
     return {name,at:v?.sourceUpdatedUtc??null,url:v?.sourceUrl??providerLinks[name],count:v?(pg?.providers?.get(name)??0):null,retained:!!v&&(v.retained||/unavailable|checking/i.test(power?.message??""))};
   });
   const available=powerProviders.filter(v=>v.count!==null);
   const incomplete=available.length!==applicable.length||powerUnknown.length>0;
   const powerStatus=!available.length?"unavailable":incomplete?"partial":available.some(v=>v.retained)?"retained":"current";
   // For incomplete coverage, show positive confirmed subtotals only; no false zero.
   const confirmed=pg?.customers??0;
   const customers=available.length&&(!incomplete||confirmed>0)?confirmed:null;
   const events=customers===null?null:(pg?.events?.size??0);
   return {name,key,roadStatus,roadCount:roadFresh?items.length:null,items,split,
     roadAt:roadFresh?road.at:null,powerStatus,customers,events,powerProviders,
     waterStatus:"not integrated",telecomStatus:"not integrated"};
 });
 return {rows,roadState,pState,roadAt:roadFresh?road.at:null,ownerAt:owner?ownership.at:null,
   unknownRoads:uniq(unknown).length,unknownPower:powerUnknown,powerAt:pValid?p.snapshotUtc:null,providers};
}
const fmt=n=>n==null?"—":n.toLocaleString("en-AU");
export const metric=n=>n==null?"Unavailable":fmt(n);
export function coverageNotice(report){
 const issues=[];
 if(report.roadState!=="current")issues.push("road figures may be incomplete or out of date");
 if(report.unknownRoads)issues.push(report.unknownRoads+" road closure"+(report.unknownRoads===1?" is":"s are")+" not yet assigned to a council");
 if(report.rows.some(r=>r.powerStatus!=="current")){
   const unavailable=["Energex","Ergon"].filter(name=>!report.providers.some(p=>p.name===name));
   if(unavailable.length)issues.push(unavailable.join(" and ")+" verified outage figures unavailable; awaiting provider update");
   else if(report.providers.some(p=>p.retained))issues.push("some power figures use the last verified provider update");
   if(report.rows.some(r=>r.powerStatus==="partial"||r.powerStatus==="unavailable"))issues.push("some council areas have incomplete power coverage");
 }
 if(report.unknownPower.length)issues.push("some electricity outages could not be assigned to a council");
 return issues.length?"Data notice: "+issues.join("; ")+". Figures show confirmed information only.":"";
}
const stamp=v=>v?new Date(v).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",dateStyle:"short",timeStyle:"short"})+" AEST":"Unavailable";
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const $=id=>document.getElementById(id);
const csvCell=v=>{let s=String(v??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
export function reportCsv(rows){return [
 ["LGA","Road closures","Road status","State-controlled","Local","Ownership unverified","Unplanned power outage customers","Unplanned power outages","Power status","Water","Telecommunications"],
 ...rows.map(r=>[r.name,r.roadCount,r.roadStatus,r.roadCount==null?null:r.split.state,r.roadCount==null?null:r.split.local,r.roadCount==null?null:r.split.unverified,r.customers,r.events,r.powerStatus,r.waterStatus,r.telecomStatus])
 ].map(row=>row.map(csvCell).join(",")).join("\r\n");}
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
   detail.append(make("h3",r.name),make("p","Road closures: "+metric(r.roadCount)));
   if(r.roadAt)detail.append(make("p","Updated: "+stamp(r.roadAt)));
   if(r.roadCount!=null)detail.append(make("p","State-controlled: "+r.split.state+" · Local: "+r.split.local+(r.split.unverified?" · Ownership not confirmed: "+r.split.unverified:"")));
   for(const record of r.items){
     const s=record.summary??{},line=make("p",[s.roadName||"Unnamed road",s.locality,s.eventDueTo||s.eventSubtype||s.eventType].filter(Boolean).join(" · "));
     line.append(document.createTextNode(" · Updated "+String(s.lastUpdated??"unavailable")));
     detail.append(line);
   }
   detail.append(make("h3","Unplanned power outages"),make("p",(r.powerStatus==="partial"?"Confirmed customers: ":"Customers: ")+metric(r.customers)+" · Outages: "+metric(r.events)));
   if(!r.powerProviders.length)detail.append(make("p","Provider coverage not verified."));
   for(const p of r.powerProviders){
     const line=make("p",p.name+": "+(p.count===null?"Unavailable":fmt(p.count)+" customers · Updated: "+stamp(p.at)));
     try{const url=new URL(p.url);if(url.protocol==="https:"){const a=make("a"," Official source ↗");a.href=url.href;a.target="_blank";a.rel="noopener noreferrer";line.append(a);}}catch{}
     detail.append(line);
   }
   detail.append(make("p","Water supply and quality: not integrated."),make("p","Telecommunications: not integrated."));
 }
 function filtered(){
   const q=search.value.trim().toLowerCase(),mode=sort.value;
   const list=rows.filter(r=>r.name.toLowerCase().includes(q));
   return list.sort((a,b)=>mode==="roads"?((b.roadCount??-1)-(a.roadCount??-1)||a.name.localeCompare(b.name)):mode==="power"?((b.customers??-1)-(a.customers??-1)||a.name.localeCompare(b.name)):a.name.localeCompare(b.name));
 }
 function renderTable(){
   body.replaceChildren();
   for(const r of filtered()){
     const tr=make("tr"),td=make("td"),btn=make("button",r.name);
     btn.type="button";btn.addEventListener("click",()=>{select.value=r.key;renderDetail();detail.scrollIntoView({block:"nearest"});});
     td.append(btn);tr.append(td,make("td",metric(r.roadCount,r.roadStatus)),make("td",metric(r.customers,r.powerStatus)),make("td","Not integrated"),make("td","Not integrated"));body.append(tr);
   }
 }
 function refresh(){
   if(!dialog.open)return;
   const read=name=>{try{return registry.get(name)?.();}catch{return null;}};
   // Demand refresh only while visible; shared store enforces the existing 15-minute cadence.
   void sharedPublishedProviderLga.refresh();
   const report=buildImpactReport({road:read("road"),ownership:read("ownership"),power:sharedPublishedProviderLga.read()});
   const text="Roads updated: "+stamp(report.roadAt)+" · Unplanned power outages snapshot: "+stamp(report.powerAt)+(coverageNotice(report)?" | "+coverageNotice(report):"");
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
