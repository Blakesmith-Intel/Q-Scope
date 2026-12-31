// Q-Scope read-only view of a public, provider-verified Queensland outage
// snapshot. Its source collector reads the Ergon/Energex OFFICIAL text view
// and checks each council allocation against publisher event totals.
// This is a transparent THIRD-PARTY mirror, NOT a claim of direct provider API
// access. No Cloudflare Worker requests, no additional polling timer.
export const PUBLISHED_PROVIDER_LGA_DATA_BASE=
 "https://gowlettluke.github.io/qldpoweroutages/data/";
export const PUBLISHED_LGA_REFRESH_MS=15*60*1000;
export const PUBLISHED_LGA_MAX_SNAPSHOT_AGE_MS=35*60*1000;
export const PUBLISHED_LGA_MAX_PROVIDER_AGE_MS=45*60*1000;
const CHECKED_PROVIDERS=Object.freeze({
 ergon:{code:"au.qld.ergon",name:"Ergon",domain:"www.ergon.com.au"},
 energex:{code:"au.qld.energex",name:"Energex",domain:"www.energex.com.au"}
});
const validCount=v=>Number.isSafeInteger(v)&&v>=0;
export function publishedLgaKey(value){
 return String(value??"").trim().replace(/\s+/g," ").toLocaleUpperCase("en-AU")
   .replace(/\s+COUNCIL$/,"")
   .replace(/\s+ABORIGINAL SHIRE$/,"")
   .replace(/\s+(REGIONAL|CITY|SHIRE)$/,"")
   .replace(/[^A-Z0-9]/g,"");
}
const dateValue=x=>{
 const ms=Date.parse(String(x??""));
 return Number.isFinite(ms)?ms:null;
};
const sourceFresh=(value,now,maxAge)=>{
 const ms=dateValue(value);
 return ms!==null&&ms<=now+5*60*1000&&now-ms<=maxAge;
};
const sourceHost=(url)=>{
 try{return new URL(url).hostname.toLowerCase()}catch{return ""}
};
// Reject provider mismatch, truncated snapshots, duplicate event IDs,
// publisher time mismatches and implausible fabricated council sums.
export function validatePublishedProviderLga(manifest,geo,{
 nowMs=Date.now()
}={}){
 if(!manifest||!geo||!Array.isArray(geo.features) ||
    manifest.provider_council_counts?.schema_version!==1 ||
    manifest.generated_utc!==manifest.provider_council_counts.snapshot_utc ||
    !sourceFresh(manifest.generated_utc,nowMs,PUBLISHED_LGA_MAX_SNAPSHOT_AGE_MS))
  throw Error("Published provider outage snapshot unavailable or stale");
 const verifiedProviders=new Map(),byLga=new Map(),byEventLga=new Map(),errors={};
 for(const [key,meta] of Object.entries(CHECKED_PROVIDERS)){
  try{
   const source=manifest.provider_council_counts[key];
   const allocation=manifest.council_allocation_status?.[meta.name];
   // The website explicitly publishes matched-current-event council totals
   // when another incident has no allocation. Consume those exact rows.
   const partial=source?.status==="partial"&&source.scope==="matched_current_events"&&allocation?.status==="partial"&&allocation.allocation_source==="provider";
   if((!partial&&(source?.status!=="ok"||source.scope!=="all_councils"))||
      source.outage_type!=="unplanned" ||
      !Array.isArray(source.rows)||!validCount(source.total_customers) ||
      sourceHost(source.source_url)!==meta.domain ||
      (!partial&&!["provider","provider_cache"].includes(allocation?.status)) ||
      !sourceFresh(source.source_updated_utc,nowMs,PUBLISHED_LGA_MAX_PROVIDER_AGE_MS) ||
      !sourceFresh(allocation.source_updated_utc,nowMs,PUBLISHED_LGA_MAX_PROVIDER_AGE_MS) ||
      dateValue(source.source_updated_utc)!==dateValue(allocation.source_updated_utc) ||
      allocation.published_customers!==source.total_customers)
    throw Error("Source council totals unavailable, unverified or outdated");
   const unmatched=new Set(partial?allocation.unmatched_current_event_ids??[]:[]);
   if(partial&&(!Array.isArray(allocation.unmatched_current_event_ids)||!unmatched.size||
      unmatched.size!==allocation.unmatched_current_event_ids.length||
      source.matched_event_count!==allocation.event_count||
      source.current_event_count!==allocation.event_count+unmatched.size||
      !validCount(source.unallocated_customers)||
      source.current_total_customers!==source.total_customers+source.unallocated_customers))
     throw Error("Invalid published matched-event scope");
   const listed=new Map(),detail=new Map(),ids=new Set(),events=new Map(),skipped=new Set();
   let skippedCustomers=0;
   let eventTotal=0;
   for(const feature of geo.features){
    const p=feature?.properties??{};
    if(p.provider_code!==meta.code)continue;
    const id=String(p.outage_id??"").trim();
    if(partial&&unmatched.has(id)){
      if(skipped.has(id)||p.snapshot_utc!==manifest.generated_utc||p.outage_type!=="unplanned"||!validCount(p.affected_customers))
        throw Error("Invalid unmatched event");
      skipped.add(id);skippedCustomers+=p.affected_customers;continue;
    }
    if(!id||ids.has(id) || p.outage_type!=="unplanned" ||
       p.snapshot_utc!==manifest.generated_utc ||
       p.council_source_url!==allocation.source_url ||
       dateValue(p.council_data_as_of_utc??p.provider_data_as_of_utc)!==dateValue(source.source_updated_utc) ||
       !["provider","provider_cache"].includes(p.lga_assignment_source) ||
       !validCount(p.affected_customers) ||
       !Array.isArray(p.lga_allocations)||!p.lga_allocations.length)
      throw Error("Source event missing, duplicated or not provider-attributed");
    ids.add(id);
    let localTotal=0;
    const within=new Set();
    for(const row of p.lga_allocations){
     const name=String(row.lga_name??"").trim();
     const lga=publishedLgaKey(name),count=row.affected_customers;
     if(!lga||!validCount(count)||within.has(lga))
      throw Error("Invalid or duplicate council allocation for "+id);
     within.add(lga);localTotal+=count;
     listed.set(lga,(listed.get(lga)??0)+count);
     if(!detail.has(lga))detail.set(lga,{name,customers:0,events:new Set()});
     const council=detail.get(lga);
     council.customers+=count;council.events.add(id);
     events.set(id+"|"+lga,count);
    }
    if(localTotal!==p.affected_customers)
     throw Error("Provider council split does not sum to its event total: "+id);
    eventTotal+=localTotal;
   }
   if(partial&&(skipped.size!==unmatched.size||skippedCustomers!==source.unallocated_customers))
     throw Error("Unmatched website events do not reconcile");
   if(ids.size!==allocation.event_count||eventTotal!==source.total_customers)
    throw Error("Missing website-only events or unbalanced provider incident total");
   const reported=new Map();
   for(const row of source.rows){
    const lga=publishedLgaKey(row.lga_name);
    if(!lga||reported.has(lga)||!validCount(row.affected_customers))
     throw Error("Official council list has duplicate or invalid counts");
    reported.set(lga,row.affected_customers);
   }
   const rowSum=[...reported.values()].reduce((a,b)=>a+b,0);
   if(rowSum!==source.total_customers||listed.size!==reported.size)
    throw Error("Official council totals do not reconcile");
   for(const [lga,customers] of reported)
    if(listed.get(lga)!==customers)
     throw Error("Official council total differs from published event allocations: "+lga);
   verifiedProviders.set(meta.name,{
    name:meta.name,customers:source.total_customers,
    sourceUpdatedUtc:source.source_updated_utc,
    sourceUrl:source.source_url,retained:source.retained===true,
    eventCount:ids.size,partial,unallocatedCustomers:partial?source.unallocated_customers:0,
    unmatchedEventIds:[...unmatched]
   });
   if(partial)errors[meta.name]="Some current website incidents have no published council allocation";
   for(const [lga,row] of detail){
    if(!byLga.has(lga))
     byLga.set(lga,{name:row.name,customers:0,providers:new Map(),events:new Set()});
    const council=byLga.get(lga);
    council.customers+=row.customers;
    council.providers.set(meta.name,row.customers);
    for(const id of row.events)council.events.add(meta.name+":"+id);
   }
   for(const [key2,count] of events)byEventLga.set(meta.name+":"+key2,count);
  }catch(error){errors[meta.name]=error?.message??String(error)}
 }
 if(!verifiedProviders.size)
  throw Error("Neither provider's council allocations are currently verified");
 return {snapshotUtc:manifest.generated_utc,verifiedProviders,byLga,
  byEventLga,errors,mirror:"gowlettluke/qldpoweroutages"};
}
export async function fetchPublishedProviderLga({
 fetchImpl=globalThis.fetch,nowMs=Date.now(),
 base=PUBLISHED_PROVIDER_LGA_DATA_BASE
}={}){
 if(typeof fetchImpl!=="function")throw Error("No fetch available for verified council data");
 const [manifest,geo]=await Promise.all(
  ["run_manifest.json","current_outages.geojson"].map(async name=>{
   const controller=typeof AbortController==="function"?new AbortController():null;
   const timer=controller?setTimeout(()=>controller.abort(),12000):null;
   try{
    const res=await fetchImpl(base+name,{headers:{Accept:"application/json"},
     ...(controller?{signal:controller.signal}:{})});
    if(!res.ok)throw Error("Provider council snapshot "+name+" HTTP "+res.status);
    return await res.json();
   }finally{if(timer!==null)clearTimeout(timer)}
  }));
 return validatePublishedProviderLga(manifest,geo,{nowMs});
}

 // Shared, demand-driven publisher cache. No timers, no Worker requests.
 // Map and community report use the SAME instance and original source TTLs.
export function createPublishedProviderLgaStore({load=fetchPublishedProviderLga,now=()=>Date.now()}={}){
 let snapshot=null,message="Checking provider council figures…",attemptAt=-Infinity,pending=null;
 function read(){
   const at=now();
   if(!snapshot||!sourceFresh(snapshot.snapshotUtc,at,PUBLISHED_LGA_MAX_SNAPSHOT_AGE_MS))return {snapshot:null,message};
   // Wallboard parts retain independent original source times; a mixed part
   // expires at its oldest contributing timestamp. The map/report cache is unchanged.
   if(snapshot.rankingParts){
     const parts=new Map([...snapshot.rankingParts].filter(([,p])=>sourceFresh(p.sourceUpdatedUtc,at,PUBLISHED_LGA_MAX_PROVIDER_AGE_MS)));
     if(!parts.size)return {snapshot:null,message:"Provider LGA data expired"};
     return {snapshot:assembleWallboardRanking(snapshot.snapshotUtc,parts),message:parts.size===snapshot.rankingParts.size?message:"Some provider LGA figures expired"};
   }
   const verifiedProviders=new Map([...snapshot.verifiedProviders].filter(([,p])=>sourceFresh(p.sourceUpdatedUtc,at,PUBLISHED_LGA_MAX_PROVIDER_AGE_MS)));
   if(!verifiedProviders.size)return {snapshot:null,message:"Provider council figures have expired; awaiting verified update"};
   if(verifiedProviders.size===snapshot.verifiedProviders.size)return {snapshot,message};
   // Expiry is provider-specific. Rebuild only from reconciled allocations;
   // never retain expired customers or count another provider's events.
   const errors={...snapshot.errors};
   for(const name of snapshot.verifiedProviders.keys())if(!verifiedProviders.has(name))errors[name]="Last verified provider update expired";
   const byLga=new Map(),byEventLga=new Map();
   for(const [key,row] of snapshot.byLga){
     const providers=new Map([...row.providers].filter(([name])=>verifiedProviders.has(name)));
     if(!providers.size)continue;
     const events=new Set([...row.events].filter(id=>verifiedProviders.has(id.split(":")[0])));
     byLga.set(key,{...row,providers,events,customers:[...providers.values()].reduce((a,b)=>a+b,0)});
   }
   for(const [key,count] of snapshot.byEventLga)if(verifiedProviders.has(key.split(":")[0]))byEventLga.set(key,count);
   return {snapshot:{...snapshot,verifiedProviders,byLga,byEventLga,errors},message:"Some provider council figures have expired; awaiting verified update"};
 }
 function refresh(){
   if(pending)return pending;
   const at=now();
   if(at-attemptAt<PUBLISHED_LGA_REFRESH_MS)return Promise.resolve(read());
   attemptAt=at;
   pending=Promise.resolve().then(()=>load({nowMs:at})).then(data=>{
     snapshot=data;
     message=data.rankingParts?(data.geographic?"Current location-based LGA counts":"Current provider LGA counts"):
       Object.keys(data.errors).length?"Partial official council source (see affected provider)":"Verified publisher council figures";
   }).catch(error=>{
     message="Official council figures unavailable: "+String(error?.message??error).slice(0,110);
   }).then(read).finally(()=>{pending=null;});
   return pending;
 }
 return {read,refresh};
}
export const sharedPublishedProviderLga=createPublishedProviderLgaStore();

// Wallboard-only consumer of the published provider council LIST.
// It intentionally does not require a GeoJSON event file, map coordinates,
// spatial joins or a successful map feed. Keep the map validator unchanged.
export function validatePublishedProviderLgaList(manifest,{nowMs=Date.now()}={}){
 if(manifest?.provider_council_counts?.schema_version!==1 ||
    manifest.generated_utc!==manifest.provider_council_counts.snapshot_utc ||
    !sourceFresh(manifest.generated_utc,nowMs,PUBLISHED_LGA_MAX_SNAPSHOT_AGE_MS))
  throw Error("Published council list unavailable or stale");
 const verifiedProviders=new Map(),byLga=new Map(),errors={};
 for(const [key,meta] of Object.entries(CHECKED_PROVIDERS)){
  try{
   const source=manifest.provider_council_counts[key];
   const partial=source?.status==="partial"&&source.scope==="matched_current_events";
   if((!partial&&(source?.status!=="ok"||source.scope!=="all_councils"))||
      source.outage_type!=="unplanned"||!Array.isArray(source.rows)||
      !validCount(source.total_customers)||sourceHost(source.source_url)!==meta.domain||
      !sourceFresh(source.source_updated_utc,nowMs,PUBLISHED_LGA_MAX_PROVIDER_AGE_MS))
    throw Error("Provider council list unavailable, unverified or stale");
   const rows=new Map();
   for(const row of source.rows){
    const name=String(row.lga_name??"").trim(),lga=publishedLgaKey(name),count=row.affected_customers;
    if(!lga||rows.has(lga)||!validCount(count))throw Error("Invalid or duplicate provider council row");
    rows.set(lga,{name,count});
   }
   if([...rows.values()].reduce((sum,r)=>sum+r.count,0)!==source.total_customers)
    throw Error("Provider council list total does not reconcile");
   verifiedProviders.set(meta.name,{name:meta.name,customers:source.total_customers,
    sourceUpdatedUtc:source.source_updated_utc,sourceUrl:source.source_url,
    retained:source.retained===true,partial});
   if(partial)errors[meta.name]="Partial provider council list";
   for(const [lga,row] of rows){
    if(!byLga.has(lga))byLga.set(lga,{name:row.name,customers:0,providers:new Map(),events:new Set()});
    const council=byLga.get(lga);council.customers+=row.count;council.providers.set(meta.name,row.count);
   }
  }catch(error){errors[meta.name]=error?.message??String(error)}
 }
 if(!verifiedProviders.size)throw Error("Neither provider's council lists are currently verified");
 return {snapshotUtc:manifest.generated_utc,verifiedProviders,byLga,byEventLga:new Map(),errors,mirror:"gowlettluke/qldpoweroutages"};
}
export async function fetchPublishedProviderLgaList({fetchImpl=globalThis.fetch,nowMs=Date.now(),base=PUBLISHED_PROVIDER_LGA_DATA_BASE}={}){
 const controller=typeof AbortController==="function"?new AbortController():null;
 const timer=controller?setTimeout(()=>controller.abort(),12000):null;
 try{
  const res=await fetchImpl(base+"run_manifest.json",{headers:{Accept:"application/json"},cache:"no-store",...(controller?{signal:controller.signal}:{})});
  if(!res.ok)throw Error("Provider council list HTTP "+res.status);
  return validatePublishedProviderLgaList(await res.json(),{nowMs});
 }finally{if(timer!==null)clearTimeout(timer)}
}
// Wallboard-only, operator-approved fallback: prefer complete single-LGA
// containment; otherwise use the mirror's published primary LGA once.
// Per-LGA counts remain location-based, not provider-published allocations.
const MAP_SOURCES={
 Energex:["https://services.arcgis.com/bfVzktoY0OhzQCDj/ArcGIS/rest/services/VwEnergexOutages/FeatureServer/0",
  "https://www.energex.com.au/static/PRD/ex_map_current_unplanned.geojson"],
 Ergon:["https://services.arcgis.com/33eHbTVqo7gtiCE8/arcgis/rest/services/VwErgonOutages/FeatureServer/0",
  "https://www.ergon.com.au/static/PRD/ee_map_current_unplanned.geojson"]
};
function validMapSource(name,url){
 return typeof url==="string"&&MAP_SOURCES[name].some(s=>s.toLowerCase()===url.toLowerCase());
}
function officialWallboardParts(list){
 const parts=new Map();
 for(const [name,official] of list?.verifiedProviders??[]){
  const rows=new Map();
  for(const [key,row] of list.byLga)if(row.providers.has(name))
   rows.set(key,{name:row.name,count:row.providers.get(name)});
  parts.set(name,{official,rows,sourceUpdatedUtc:official.sourceUpdatedUtc,partial:official.partial,geographic:false,unallocated:0});
 }
 return parts;
}
function assembleWallboardRanking(snapshotUtc,parts){
 const verifiedProviders=new Map(),byLga=new Map(),errors={};
 let geographic=false,unallocated=0;
 for(const {name} of Object.values(CHECKED_PROVIDERS)){
  const part=parts.get(name);
  if(!part){errors[name]="LGA data unavailable";continue}
  if(part.official)verifiedProviders.set(name,part.official);
  if(part.partial)errors[name]="Incomplete LGA coverage";
  geographic||=part.geographic;unallocated+=part.unallocated;
  for(const [key,row] of part.rows){
   if(!byLga.has(key))byLga.set(key,{name:row.name,customers:0,providers:new Map(),events:new Set()});
   const council=byLga.get(key);council.customers+=row.count;council.providers.set(name,row.count);
  }
 }
 return {snapshotUtc,rankingParts:parts,verifiedProviders,byLga,byEventLga:new Map(),errors,
  geographic,unallocated,rankingComplete:Object.keys(errors).length===0,mirror:"gowlettluke/qldpoweroutages"};
}
function mapEventsForProvider(manifest,geo,meta,nowMs){
 const current=manifest.provider_current_status?.[meta.name];
 if(current?.status!=="ok"||current.basis!=="map"||!validMapSource(meta.name,current.source_url)||
    !sourceFresh(current.source_updated_utc,nowMs,PUBLISHED_LGA_MAX_PROVIDER_AGE_MS)||
    !sourceFresh(current.fetched_utc,nowMs,PUBLISHED_LGA_MAX_SNAPSHOT_AGE_MS)||
    !validCount(current.event_count)||!validCount(current.total_customers)||
    manifest.outage_type_filter!=="unplanned_only"||geo?.type!=="FeatureCollection"||!Array.isArray(geo.features))
  throw Error("Unverified current provider map snapshot");
 const events=new Map();let total=0;
 for(const feature of geo.features){
  const p=feature?.properties;
  if(p?.provider_code!==meta.code)continue;
  const id=typeof p.outage_id==="string"?p.outage_id.trim():"";
  if(!id||events.has(id)||p.snapshot_utc!==manifest.generated_utc||p.outage_type!=="unplanned"||
     p.affected_customers_known!==true||!validCount(p.affected_customers)||
     !validMapSource(meta.name,p.source_url)||p.source_url.toLowerCase()!==current.source_url.toLowerCase()||
     dateValue(p.provider_data_as_of_utc)!==dateValue(current.source_updated_utc))
   throw Error("Inconsistent current provider event");
  events.set(id,feature);total+=p.affected_customers;
 }
 if(events.size!==current.event_count||total!==current.total_customers)
  throw Error("Incomplete or unbalanced current provider events");
 return {events,current};
}
// The upstream mirror publishes a primary council and its LGA code for each
// geographically allocated incident. Never distribute one event total among
// several councils or override a valid single-council polygon assignment.
function wallboardLocationCouncil(feature){
 const p=feature.properties,spatial=p.lga_spatial,lgas=spatial?.lgas;
 const validName=name=>typeof name==="string"&&publishedLgaKey(name)&&
  !["UNMATCHED","UNKNOWN","UNALLOCATED","OTHER","NOTAVAILABLE","NA"].includes(publishedLgaKey(name));
 const hasPolygon=["Polygon","MultiPolygon"].includes(feature.geometry?.type)&&
  Array.isArray(feature.geometry.coordinates)&&feature.geometry.coordinates.length>0;
 const hasPoint=feature.geometry?.type==="Point"&&Array.isArray(feature.geometry.coordinates)&&
  feature.geometry.coordinates.length>=2&&feature.geometry.coordinates.slice(0,2).every(Number.isFinite);
 const contained=spatial?.method==="polygon_intersection"&&Array.isArray(lgas)&&lgas.length===1&&validName(lgas[0])&&hasPolygon;
 if(contained)return lgas[0];
 // This is the comparison site's location allocation, not an official split.
 // Where intersection metadata exists, the primary council must be consistent.
 const primary=p.lga_name,code=p.lga_code;
 if(!validName(primary)||!/^[1-9][0-9]*$/.test(String(code??""))||!(hasPolygon||hasPoint))return null;
 const corroborated=spatial?.method==="polygon_intersection"&&Array.isArray(lgas)&&lgas.length>0&&
  lgas.every(validName)&&lgas.some(name=>publishedLgaKey(name)===publishedLgaKey(primary));
 if(spatial!=null&&!corroborated)return null;
 if(p.lga_assignment_source==="geometry_fallback")return primary;
 // A council edition can expire before its matching current map edition.
 // In that case its primary council is usable as a location allocation only
 // if the fresh polygon independently corroborates it. Never use the old split.
 if(["provider","provider_cache"].includes(p.lga_assignment_source)&&hasPolygon&&corroborated&&
    Array.isArray(p.lga_allocations)&&p.lga_allocations.some(a=>publishedLgaKey(a?.lga_name)===publishedLgaKey(primary)))
  return primary;
 return null;
}
export function validateWallboardProviderLgaRanking(manifest,geo,{nowMs=Date.now()}={}){
 if(manifest?.provider_council_counts?.schema_version!==1||
    manifest.generated_utc!==manifest.provider_council_counts.snapshot_utc||
    !sourceFresh(manifest.generated_utc,nowMs,PUBLISHED_LGA_MAX_SNAPSHOT_AGE_MS))
  throw Error("Published council snapshot unavailable or stale");
 let list=null;
 try{list=validatePublishedProviderLgaList(manifest,{nowMs})}catch{}
 const parts=officialWallboardParts(list);
 let detailed=null;
 if(geo)try{detailed=validatePublishedProviderLga(manifest,geo,{nowMs})}catch{}
 for(const meta of Object.values(CHECKED_PROVIDERS)){
  const part=parts.get(meta.name);
  if(part&&!part.partial)continue; // complete official council list always wins
  try{
   const {events,current}=mapEventsForProvider(manifest,geo,meta,nowMs);
   let candidates=[...events.values()];
   if(part){
    // Only supplement exactly reconciled unmatched events; never add geometry
    // to council totals for a matched event (including cross-council splits).
    const matched=detailed?.verifiedProviders.get(meta.name);
    const source=manifest.provider_council_counts[meta.name.toLowerCase()];
    if(!matched?.partial||!matched.unmatchedEventIds.length||
       source.current_total_customers!==current.total_customers||
       source.current_event_count!==current.event_count)throw Error("Unmatched scope not reconciled");
    candidates=matched.unmatchedEventIds.map(id=>events.get(id));
    if(candidates.some(f=>!f)||candidates.reduce((n,f)=>n+f.properties.affected_customers,0)!==source.unallocated_customers)
     throw Error("Unmatched customers do not reconcile");
   }
   const rows=new Map(part?.rows??[]);
   // Clone entries before augmenting; never mutate an accepted official list.
   for(const [key,row] of rows)rows.set(key,{...row});
   let unallocated=0,unresolved=0;
   for(const f of candidates){
    const p=f.properties,name=wallboardLocationCouncil(f),key=publishedLgaKey(name);
    if(!key){unallocated+=p.affected_customers;unresolved++;continue}
    const row=rows.get(key)??{name,count:0};rows.set(key,{name:row.name,count:row.count+p.affected_customers});
   }
   const sourceUpdatedUtc=part&&dateValue(part.sourceUpdatedUtc)<dateValue(current.source_updated_utc)
    ?part.sourceUpdatedUtc:current.source_updated_utc;
   parts.set(meta.name,{official:part?.official,rows,sourceUpdatedUtc,partial:unresolved>0,
    geographic:true,unallocated});
  }catch{/* Keep valid official rows; reject the entire inconsistent fallback provider. */}
 }
 if(!parts.size)throw Error("Neither provider has usable council or location-based outage data");
 return assembleWallboardRanking(manifest.generated_utc,parts);
}
export async function fetchWallboardProviderLgaRanking({fetchImpl=globalThis.fetch,nowMs=Date.now(),base=PUBLISHED_PROVIDER_LGA_DATA_BASE}={}){
 async function get(name){
  const controller=typeof AbortController==="function"?new AbortController():null;
  const timer=controller?setTimeout(()=>controller.abort(),12000):null;
  try{
   const r=await fetchImpl(base+name,{headers:{Accept:"application/json"},cache:"no-store",...(controller?{signal:controller.signal}:{})});
   if(!r.ok)throw Error("Provider snapshot "+name+" HTTP "+r.status);
   return await r.json();
  }finally{if(timer!==null)clearTimeout(timer)}
 }
 const manifest=await get("run_manifest.json");
 // No GeoJSON read when both official lists are current and complete.
 let official=null;
 try{official=validateWallboardProviderLgaRanking(manifest,null,{nowMs})}catch{}
 if(official?.rankingComplete)return official;
 let geo=null;
 try{geo=await get("current_outages.geojson")}catch{}
 return validateWallboardProviderLgaRanking(manifest,geo,{nowMs});
}
export const wallboardPublishedProviderLga=createPublishedProviderLgaStore({load:fetchWallboardProviderLgaRanking});
