// Read-only consolidation of road snapshots and shared verified power cache. No relay or map changes.
import {publishedLgaKey,sharedPublishedProviderLga} from "./power-outage-published-lga-v1.js?v=20261205-shared-power-v1";
import {roadOwnershipClass} from "./road-ownership-report-v1.js?v=road-ownership-report-20261027-v1";
export const COUNCILS=Object.freeze([
"Aurukun","Balonne","Banana","Barcaldine","Barcoo","Blackall-Tambo","Boulia","Brisbane","Bulloo","Bundaberg","Burdekin","Burke","Cairns","Carpentaria","Cassowary Coast","Central Highlands","Charters Towers","Cherbourg","Cloncurry","Cook","Croydon","Diamantina","Doomadgee","Douglas","Etheridge","Flinders","Fraser Coast","Gladstone","Gold Coast","Goondiwindi","Gympie","Hinchinbrook","Hope Vale","Ipswich","Isaac","Kowanyama","Livingstone","Lockhart River","Lockyer Valley","Logan","Longreach","Mackay","Mapoon","Maranoa","Mareeba","McKinlay","Moreton Bay","Mornington","Mount Isa","Murweh","Napranum","Noosa","North Burnett","Northern Peninsula Area","Palm Island","Paroo","Pormpuraaw","Quilpie","Redland","Richmond","Rockhampton","Scenic Rim","Somerset","South Burnett","Southern Downs","Sunshine Coast","Tablelands","Toowoomba","Torres","Torres Strait Island","Townsville","Western Downs","Whitsunday","Winton","Woorabinda","Wujal Wujal","Yarrabah","Weipa"
].sort((a,b)=>a.localeCompare(b,"en-AU")));
export function impactKey(name){
 const key=publishedLgaKey(String(name??"").replace(/^city of /i,"").replace(/ town authority$/i,""));
 return ({REDLANDS:"REDLAND",TORRESSTRAITISLANDREGIONAL:"TORRESSTRAITISLAND"})[key]??key;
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
   const powerStatus=pState==="current"&&powerUnknown.length?"partial":pState;
   return {name,key,roadStatus,roadCount:roadFresh?items.length:null,items,split,
     powerStatus,customers:pValid?(pg?.customers??0):null,events:pValid?(pg?.events?.size??0):null,
     powerProviders:pValid?providers.map(v=>({name:v.name,at:v.sourceUpdatedUtc,url:v.sourceUrl,count:pg?.providers?.get(v.name)??0,retained:v.retained})):[],
     waterStatus:"not integrated",telecomStatus:"not integrated"};
 });
 return {rows,roadState,pState,roadAt:roadFresh?road.at:null,ownerAt:owner?ownership.at:null,
   unknownRoads:uniq(unknown).length,unknownPower:powerUnknown,powerAt:pValid?p.snapshotUtc:null,providers};
}
const fmt=n=>n==null?"—":n.toLocaleString("en-AU");
const metric=(n,status)=>n==null?"Unavailable":status==="current"?fmt(n):fmt(n)+" ("+status+")";
const stamp=v=>v?new Date(v).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",dateStyle:"short",timeStyle:"short"})+" AEST":"Unavailable";
const make=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const $=id=>document.getElementById(id);
const csvCell=v=>{let s=String(v??"");if(/^[=+\-@\t\r]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
export function reportCsv(rows){return [
 ["LGA","Road closures","Road status","State-controlled","Local","Ownership unverified","Power customers","Power events","Power status","Water","Telecommunications"],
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
   detail.append(make("h3",r.name),make("p","Road closures: "+metric(r.roadCount,r.roadStatus)));
   if(r.roadCount!=null)detail.append(make("p","State-controlled: "+r.split.state+" · Local: "+r.split.local+" · Ownership unverified: "+r.split.unverified));
   for(const record of r.items){
     const s=record.summary??{},line=make("p",[s.roadName||"Unnamed road",s.locality,s.eventDueTo||s.eventSubtype||s.eventType].filter(Boolean).join(" · "));
     line.append(document.createTextNode(" · Updated "+String(s.lastUpdated??"unavailable")));
     detail.append(line);
   }
   detail.append(make("h3","Electricity"),make("p","Customers: "+metric(r.customers,r.powerStatus)+" · Events: "+metric(r.events,r.powerStatus)));
   for(const p of r.powerProviders){
     const line=make("p",p.name+": "+fmt(p.count)+" customers · "+stamp(p.at)+(p.retained?" (retained)":""));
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
   const text="QLDTraffic: "+report.roadState+" · "+stamp(report.roadAt)+" · Ownership: "+stamp(report.ownerAt)+" · Power: "+report.pState+" · "+stamp(report.powerAt)+" · "+sharedPublishedProviderLga.read().message+" · Unassigned road closures: "+report.unknownRoads+(report.unknownPower.length?" · Unmatched power LGAs: "+report.unknownPower.join(", "):"");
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
