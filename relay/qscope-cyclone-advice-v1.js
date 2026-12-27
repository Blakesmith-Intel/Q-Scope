// Cyclone-only extension of the existing BoM current-warning and FWO HTTPS
// transport. No new service, credentials, scheduler or published source files.
import {fetchCurrentQldBoMWarningsIndex} from "./bom-warning-qld-current-index-v1.js";
import {enrichWarningBoundaries} from "./bom-warning-polygons-v1.js";
const MAP=Object.freeze({IDQ20023:"IDQ65002",IDQ20026:"IDQ65004",IDQ20029:"IDQ65224"});
const CODES=Object.keys(MAP);
const SOURCE="https://www.bom.gov.au/fwo/";
const MAP_PAGE="https://www.bom.gov.au/warning/tropical-cyclone-forecast-track-map/";
const ADVICE_PAGE="https://www.bom.gov.au/warning/tropical-cyclone-advice/";
const MAP_CODES=Object.values(MAP);
const MAX=1000000,MAX_TRACK=3000000,MAX_NODES=12000;
const codeFromUrl=url=>String(url??"").match(/IDQ\d{5}/i)?.[0]?.toUpperCase();
const clean=s=>String(s??"").replace(/\s+/g," ").trim();
function unescapeXml(s){
 return s.replace(/&([^;\s]+);/g,(_,e)=>{
  const named={amp:"&",lt:"<",gt:">",quot:'"',apos:"'"};
  if(Object.hasOwn(named,e))return named[e];
  const n=/^#x[\da-f]+$/i.test(e)?Number.parseInt(e.slice(2),16):/^#\d+$/.test(e)?Number(e.slice(1)):NaN;
  if(!Number.isInteger(n)||n<=0||n>0x10ffff||n>=0xd800&&n<=0xdfff)throw Error("Unsupported XML entity");
  return String.fromCodePoint(n);
 });
}
// Narrow XML reader for the original BoM product schema. No entity
// declarations, namespace rewriting, remote resources or HTML interpretation.
function readXml(xml,maxBytes=MAX){
 if(typeof xml!=="string"||xml.length<150||xml.length>maxBytes||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("Invalid BoM advice XML");
 const top={name:"#",children:[],parts:[]},stack=[top];
 let end=0,count=0;
 const re=/<\?xml[\s\S]*?\?>|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<\/?[A-Za-z_][\w:.-]*(?:\s+[\w:.-]+\s*=\s*(?:"[^"]*"|'[^']*'))*\s*\/?>|[^<]+/g;
 for(const m of xml.matchAll(re)){
  if(m.index!==end)throw Error("Malformed BoM advice XML");
  end=m.index+m[0].length;const t=m[0],parent=stack.at(-1);
  if(t.startsWith("<?")||t.startsWith("<!--"))continue;
  if(t.startsWith("<![CDATA[")){parent.parts.push(t.slice(9,-3));continue;}
  if(!t.startsWith("<")){parent.parts.push(unescapeXml(t));continue;}
  if(t.startsWith("</")){
   if(stack.length===1||t.slice(2,-1).trim()!==parent.name)throw Error("Mismatched BoM XML element");
   stack.pop();continue;
  }
  const name=t.match(/^<([\w:.-]+)/)[1],attrs=Object.create(null);
  for(const a of t.matchAll(/\s+([\w:.-]+)\s*=\s*("([^"]*)"|'([^']*)')/g)){
   if(Object.hasOwn(attrs,a[1]))throw Error("Duplicate XML attribute");
   attrs[a[1]]=unescapeXml(a[3]??a[4]);
  }
  const node={name,attrs,children:[],parts:[]};
  parent.children.push(node);parent.parts.push(node);
  if(++count>MAX_NODES||stack.length>40)throw Error("Oversized XML structure");
  if(!t.endsWith("/>"))stack.push(node);
 }
 if(end!==xml.length||stack.length!==1||top.children.length!==1||top.parts.some(x=>typeof x==="string"&&x.trim()))throw Error("Malformed original XML");
 return top.children[0];
}
const kids=(n,name)=>n?.children.filter(x=>x.name===name)??[];
function one(n,name,required=true){const rows=kids(n,name);if(rows.length>1||required&&rows.length!==1)throw Error("Missing or ambiguous "+name);return rows[0]??null;}
const txt=n=>n?clean(n.parts.map(p=>typeof p==="string"?p:txt(p)).join(" ")):"";
const typeRows=(n,k)=>n?.children.filter(x=>x.attrs?.type===k)??[];
function field(n,k){const r=typeRows(n,k);if(r.length>1)throw Error("Ambiguous "+k);return txt(r[0]);}
function lines(n,k){const r=typeRows(n,k);if(r.length>1)throw Error("Ambiguous "+k);if(!r.length)return [];return (kids(r[0],"p").length?kids(r[0],"p"):[r[0]]).map(txt).filter(Boolean);}
const iso=s=>{if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/.test(s)||!Number.isFinite(Date.parse(s)))throw Error("Invalid BoM issue clock");return new Date(s).toISOString();};
const sha256=async raw=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",raw)),v=>v.toString(16).padStart(2,"0")).join("");
// Bureau advice XML includes WKT in each TCW hazard. Maintain the source
// lon/lat tuples and ring membership without buffering, simplification,
// topology repair, coordinate swapping or reclassification.
export function decodeWarningAreaWkt(value){
 if(typeof value!=="string"||value.length>250000)throw Error("Invalid original warning area");
 const m=/^(POLYGON|MULTIPOLYGON)\s*(EMPTY|\()/i.exec(value.trim());
 if(!m)throw Error("Unsupported original WKT");
 const input=value.trim();
 if(m[2].toUpperCase()==="EMPTY"){
  if(m[0].length!==input.length)throw Error("Unexpected WKT after EMPTY");
  return null;
 }
 let i=m[0].length-1,vertices=0;
 const space=()=>{while(/\s/.test(input[i]??""))i++;};
 const next=()=>{space();return input[i];};
 const take=c=>{if(next()!==c)throw Error("Malformed WKT punctuation");i++;};
 const coord=/([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)\s+([-+]?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)/y;
 function point(){
  space();coord.lastIndex=i;const x=coord.exec(input);if(!x)throw Error("Malformed WKT coordinate pair");i=coord.lastIndex;
  const lon=Number(x[1]),lat=Number(x[2]);
  if(!Number.isFinite(lon)||!Number.isFinite(lat)||Math.abs(lon)>180||Math.abs(lat)>90||++vertices>20000)throw Error("Invalid original lon/lat or vertex count");
  return [lon,lat];
 }
 function seq(parse,max){
  take("(");const a=[parse()];while(next()===","){i++;if(a.length>=max)throw Error("Oversized WKT sequence");a.push(parse());}take(")");return a;
 }
 function ring(){
  const a=seq(point,20000);
  if(a.length<4||a[0][0]!==a.at(-1)[0]||a[0][1]!==a.at(-1)[1])throw Error("Unclosed original polygon ring");
  return a;
 }
 const poly=()=>seq(ring,50),type=m[1].toUpperCase(),coords=type==="POLYGON"?poly():seq(poly,50);
 space();if(i!==input.length)throw Error("Trailing WKT content");
 return {type:type==="POLYGON"?"Polygon":"MultiPolygon",coordinates:coords};
}
function readWarningAreas(region,{nowMs,issue,expires}){
 const areas=[];let failures=0;const checked=new Set();
 for(const h of kids(region,"hazard")){
  const at=h.attrs??{};
  if(at.type!=="TCW"||!["WATCH","WARN"].includes(at.urgency)||at.phase==="CAN"||at.severity==="CAN")continue;
  const role=at.urgency==="WATCH"?"watch_area":"warning_area";
  try{
   if(!["NEW","CON","REN","EXT","EXA","EXB","UPG","UPD","COR","ROU"].includes(at.phase))throw Error("Unverified TCW hazard phase");
   const validFromUtc=iso(at["start-time-utc"]),expiresUtc=iso(at["end-time-utc"]);
   const start=Date.parse(validFromUtc),end=Date.parse(expiresUtc);
   if(start>nowMs||end<=nowMs||end<=start||Math.abs(start-issue)>86400000||end>expires+300000)throw Error("Invalid TCW hazard validity");
   const field=typeRows(h,"warning_area_polygons");
   if(field.length!==1)throw Error("Missing/ambiguous source polygon field");
   const geo=decodeWarningAreaWkt(txt(field[0]));
   if(geo)areas.push({role,validFromUtc,expiresUtc,geometry:geo});
   checked.add(role);
  }catch{failures++;}
 }
 return {warningAreas:areas,warningAreaStatus:failures||checked.size!==2?areas.length?"partial":"unavailable":"verified"};
}
export async function decodeBoMCycloneAdvice(code,raw,{nowMs=Date.now()}={}){
 if(!CODES.includes(code)||!(raw instanceof Uint8Array)||raw.length>MAX)throw Error("Unexpected source slot");
 const root=readXml(new TextDecoder("utf-8",{fatal:true}).decode(raw));
 if(root.name!=="product")throw Error("Not BoM product");
 const amoc=one(root,"amoc"),warning=one(root,"warning");
 if(txt(one(amoc,"identifier"))!==code||txt(one(amoc,"status"))!=="O"||!txt(one(one(amoc,"source"),"sender")).includes("Bureau of Meteorology"))throw Error("Wrong BoM product identity");
 const issueUtc=iso(txt(one(amoc,"issue-time-utc"))),expiresUtc=iso(txt(one(amoc,"expiry-time")));
 const issue=Date.parse(issueUtc),expires=Date.parse(expiresUtc);
 if(issue>nowMs+300000||expires<=issue||expires-issue>172800000)throw Error("Invalid BoM advice validity");
 if(expires<=nowMs)return null;
 const info=one(warning,"warning-info");
 const region=kids(warning,"area").filter(a=>a.attrs.type==="region");
 const periods=region.flatMap(a=>kids(a,"forecast-period"));
 if(region.length!==1||periods.length!==1)throw Error("Ambiguous cyclone advice period");
 const period=periods[0],systemId=txt(one(amoc,"incident-id"));
 if(!/^[A-Za-z0-9_.-]{1,80}$/.test(systemId)||systemId!==field(period,"disturbance_id"))throw Error("Mismatched BoM system ID");
 const title=field(info,"warning_title"),headline=field(period,"headline");
 if(!/cyclone|tropical low/i.test(title)||!headline)throw Error("Missing advice headline");
 const nextAdvice=field(info,"warning_next_issue"),warningZone=field(period,"warning_zones"),watchZone=field(period,"watch_zones");
 const nil=s=>/^(?:none|nil|no (?:current )?(?:warning|watch)(?: areas?| zones?)?)\.?$/i.test(s.trim());
 const final=/^no further (?:tropical cyclone )?(?:advices?|advisories|warnings?)(?: (?:or|and) (?:advices?|warnings?))? will be issued\b/i.test(nextAdvice)&&nil(warningZone)&&nil(watchZone);
 if(/\b(?:final|cancelled|cancellation)\b/i.test(title)&&!final)return null;
 const details=lines(period,"details"),readDetail=key=>details.find(s=>s.toLowerCase().startsWith(key.toLowerCase()+":"))?.slice(key.length+1).trim()??"";
 const intensity=readDetail("Intensity"),location=readDetail("Location"),movement=readDetail("Movement");
 if(!final&&(!intensity||!location||!movement))throw Error("Missing operational cyclone advice detail");
 const clip=(s,n=1200)=>s.slice(0,n),list=k=>lines(period,k).slice(0,12).map(s=>clip(s));
 const named=field(period,"cyclone_name"),suffix=systemId.split("_").at(-1);
 return {productId:code,systemId,name:clip(named||[field(period,"dist_type"),suffix].filter(Boolean).join(" "),120),
  title:clip(title,160),headline:clip(headline,500),adviceNumber:clip(field(period,"advice_number"),120),issueUtc,expiresUtc,
  nextAdvice:clip(nextAdvice,250),
  warningZone:clip(warningZone,1000),watchZone:clip(watchZone,1000),
  cancelledZone:clip(field(period,"cancellation_zones"),1000),intensity:clip(intensity,800),location:clip(location,800),movement:clip(movement,800),
  details:details.slice(0,12).map(s=>clip(s)),impacts:list("impact_body"),recommendedAction:list("community_alert"),
  sourceUrl:SOURCE+code+".xml",sourceSha256:await sha256(raw),
  ...readWarningAreas(region[0],{nowMs,issue,expires}),adviceUrl:ADVICE_PAGE+code,trackMapProduct:MAP[code],trackMapUrl:MAP_PAGE+MAP[code]};
}
// BoM publishes exact forecast fixes in the official track-map XML itself.
// Field formats were verified against the live IDQ65002 edition: ISO local
// datetimes with explicit UTC offsets, N/S/E/W coordinates, categories,
// position accuracy km. The large embedded image is not republished.
const LEADS=[0,6,12,18,24,36,48,60,72,96,120];
function localIso(value){
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(value)||!Number.isFinite(Date.parse(value)))throw Error("Invalid local forecast timestamp");
 return new Date(value).toISOString();
}
function coordinate(value,axis){
 const m=/^(\d+(?:\.\d+)?)\s*°?\s*([NSEW])$/i.exec(value);
 if(!m||!(axis==="lat"?"NS":"EW").includes(m[2].toUpperCase()))throw Error("Invalid original forecast hemisphere");
 const x=Number(m[1]);if(x>(axis==="lat"?90:180))throw Error("Out-of-range forecast coordinate");
 return /[SW]/i.test(m[2])?-x:x;
}
export async function decodeBoMCycloneTrackMap(code,raw,{nowMs=Date.now()}={}){
 if(!MAP_CODES.includes(code)||!(raw instanceof Uint8Array)||raw.length>MAX_TRACK)throw Error("Unsupported official track map slot");
 const root=readXml(new TextDecoder("utf-8",{fatal:true}).decode(raw),MAX_TRACK);
 if(root.name!=="product")throw Error("Invalid original track map XML");
 const amoc=one(root,"amoc"),warning=one(root,"warning"),info=one(warning,"warning-info");
 if(txt(one(amoc,"identifier"))!==code||txt(one(amoc,"status"))!=="O"||!txt(one(one(amoc,"source"),"sender")).includes("Bureau of Meteorology"))throw Error("Wrong official track map identity");
 const issueUtc=iso(txt(one(amoc,"issue-time-utc"))),expiresUtc=iso(txt(one(amoc,"expiry-time")));
 const issue=Date.parse(issueUtc),expires=Date.parse(expiresUtc);
 if(issue>nowMs+300000||expires<=issue||expires-issue>172800000)throw Error("Invalid official track map validity");
 if(expires<=nowMs)return null;
 const periods=kids(warning,"area").filter(a=>a.attrs.type==="region").flatMap(a=>kids(a,"forecast-period"));
 if(periods.length!==1)throw Error("Ambiguous track map period");
 const period=periods[0],systemId=txt(one(amoc,"incident-id"));
 if(!/^[A-Za-z0-9_.-]{1,80}$/.test(systemId)||systemId!==field(period,"disturbance_id"))throw Error("Track incident mismatch");
 const title=field(info,"warning_title");
 if(!/cyclone.*forecast track map/i.test(title))throw Error("Wrong track map title");
 if(/\b(?:final|cancelled|cancellation)\b/i.test(title))return null;
 const issuedLocal=localIso(field(period,"issue_time"));
 const analysisUtc=localIso(field(period,"date_plus0")),base=Date.parse(analysisUtc),mapIssue=Date.parse(issuedLocal);
 // An amended file may be republished later than the unchanged nominal map
 // issue. Preserve both source clocks, but require the same analysis window
 // and reject a table timestamp ahead of publication beyond clock tolerance.
 if(base>issue||issue-base>86400000||mapIssue<base||mapIssue>issue+5*60000||mapIssue>nowMs+300000)throw Error("Invalid analysis or track map issue time");
 const fixes=[];let unavailableTail=false;
 for(const leadHours of LEADS){
  const fields=["date","category_name","latitude","longitude","position_acc_km"].map(k=>field(period,k+"_plus"+leadHours));
  if(fields.every(x=>!x))continue;
  if(fields.some(x=>!x))throw Error("Incomplete original forecast fix");
  const [dt,categoryLabel,lat,lon,acc]=fields,validUtc=localIso(dt);
  if(Date.parse(validUtc)!==base+leadHours*3600000)throw Error("Forecast lead time mismatch");
  const cat=/^(?:category\s+)?([1-5])$/i.exec(categoryLabel);
  const category=cat?Number(cat[1]):/^(?:tropical low|ex-tropical cyclone|tropical disturbance)$/i.test(categoryLabel)?0:null;
  if(category===null)throw Error("Unknown category or position accuracy");
  // BoM may issue a dated/category-labelled terminal lead without a
  // position or accuracy (all three fields explicitly marked XXX).
  // Retain the earlier published fixes; never fabricate a position,
  // accept a partially missing tuple or bridge a gap in the track.
  if([lat,lon,acc].every(v=>v==="XXX")){
   if(!leadHours)throw Error("Unavailable original analysis position");
   unavailableTail=true;continue;
  }
  if(unavailableTail||!/^\d+(?:\.\d+)?$/.test(acc)||Number(acc)>2000)throw Error("Unknown category or position accuracy");
  fixes.push({leadHours,validUtc,category,categoryLabel,latitude:coordinate(lat,"lat"),longitude:coordinate(lon,"lon"),accuracyKm:Number(acc)});
 }
 if(fixes.length<2||fixes[0].leadHours!==0)throw Error("No current with forecast positions");
 const named=field(period,"cyclone_name"),dist=field(period,"dist_type"),suffix=systemId.split("_").at(-1);
 return {productId:code,systemId,name:(named||[dist,suffix].filter(Boolean).join(" ")).slice(0,120),issueUtc,expiresUtc,analysisUtc,
  sourceUrl:SOURCE+code+".xml",sourceSha256:await sha256(raw),mapIssueUtc:issuedLocal,trackMapUrl:MAP_PAGE+code,fixes};
}
async function fetchOriginal(code,{nowMs,fetchImpl},max,decode){
 // Preserve the established Worker upstream transport. Its 75-second cache
 // expires before the scheduled five-minute poll; hash returned bytes to
 // detect amendments even when the nominal issue time has not changed.
 const r=await fetchImpl(SOURCE+code+".xml",{headers:{Accept:"application/xml,text/xml"},signal:AbortSignal.timeout(8500),redirect:"manual",cf:{cacheEverything:true,cacheTtl:75}});
 if(!r.ok||r.redirected)throw Error("Original cyclone XML HTTP "+r.status);
 const size=Number(r.headers.get("content-length")||0);
 if(size>max)throw Error("Oversized cyclone source");
 const reader=r.body.getReader();let n=0;const arr=[];
 try{while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();throw Error("Oversized cyclone source");}arr.push(value);}}
 finally{reader.releaseLock();}
 const raw=new Uint8Array(n);let off=0;for(const v of arr){raw.set(v,off);off+=v.length;}
 return decode(code,raw,{nowMs});
}
// Reuse the land-warning boundary join. ArcGIS expects clockwise exterior
// rings and counter-clockwise holes; reverse only the query copy if necessary.
// The original BoM geometry, including every vertex, is left untouched.
function esriQueryGeometry(geometry){
 const orient=(ring,outer)=>{
  let twiceArea=0;
  for(let i=1;i<ring.length;i++)twiceArea+=ring[i-1][0]*ring[i][1]-ring[i][0]*ring[i-1][1];
  return (twiceArea>0)===outer?[...ring].reverse():ring;
 };
 const polygon=rings=>rings.map((ring,i)=>orient(ring,i===0));
 return {...geometry,coordinates:geometry.type==="Polygon"?polygon(geometry.coordinates):geometry.coordinates.map(polygon)};
}
const liveBoundaryCache=new Map();
const noBoundaries=()=>({ldmgs:[],ddmgs:[],ldmgStatus:"unavailable",ddmgStatus:"unavailable"});
// Cache only successful joins, scoped to the exact source edition and polygon.
// No separate polls, credentials or persistent storage. An unavailable join
// is retried on the existing cyclone refresh; it never removes a map feature.
async function addCycloneAreaGroups(advice,{nowMs,fetchImpl,boundaryCache}){
 if(!advice||!advice.warningAreas.length||advice.warningAreas.length>12)return advice;
 const areas=advice.warningAreas;
 const groups=await Promise.all(areas.map(async (area,i)=>{
  const key=[advice.systemId,advice.sourceSha256,area.role,i].join(":");
  const hit=boundaryCache.get(key);
  if(hit&&hit.expires>nowMs)return {...area,...hit.groups};
  let result=noBoundaries();
  try{
   const enriched=await enrichWarningBoundaries({geometry:esriQueryGeometry(area.geometry)},
    {fetchImpl,timeoutMs:2500,strictNames:true});
   result={ldmgs:enriched.ldmgs,ddmgs:enriched.ddmgs,ldmgStatus:enriched.ldmgStatus,ddmgStatus:enriched.ddmgStatus};
   if(result.ldmgStatus==="verified"&&result.ddmgStatus==="verified"){
    while(boundaryCache.size>=32)boundaryCache.delete(boundaryCache.keys().next().value);
    boundaryCache.set(key,{expires:Math.min(Date.parse(area.expiresUtc),Date.parse(advice.expiresUtc)),groups:result});
   }
  }catch{} // A boundary service failure must not interfere with the advice or track.
  return {...area,...result};
 }));
 return {...advice,warningAreas:groups};
}
export async function currentCycloneSnapshot({nowMs=Date.now(),fetchImpl=fetch,indexFetcher=fetchCurrentQldBoMWarningsIndex,boundaryCache=fetchImpl===fetch?liveBoundaryCache:new Map()}={}){
 let index=null;
 try{const i=await indexFetcher({nowMs,fetchImpl:(url,opts)=>fetchImpl(url,{...opts,signal:AbortSignal.timeout(4000)})});if(i?.verified&&i.cycloneWarnings)index=i.cycloneWarnings;}catch{}
 const listed=index?.status==="active"?[...new Set(index.headlines.map(w=>codeFromUrl(w.url)))]:[];
 const codes=index?.status==="active"?listed.filter(c=>CODES.includes(c)):index?.status==="no-active"?[]:CODES;
 const listedMaps=[...new Set((index?.trackMaps??[]).map(w=>codeFromUrl(w.url)))];
 const mapCodes=index&&["active","no-active"].includes(index.status)?
  [...new Set([...listedMaps.filter(c=>MAP_CODES.includes(c)),...codes.map(c=>MAP[c])])]:MAP_CODES;
 const [results,mapResults]=await Promise.all([
  Promise.allSettled(codes.map(async c=>{
   const advice=await fetchOriginal(c,{nowMs,fetchImpl},MAX,decodeBoMCycloneAdvice);
   return addCycloneAreaGroups(advice,{nowMs,fetchImpl,boundaryCache});
  })),
  Promise.allSettled(mapCodes.map(c=>fetchOriginal(c,{nowMs,fetchImpl},MAX_TRACK,decodeBoMCycloneTrackMap)))
 ]);
 const advices=[],publishedTracks=[],systems=new Set(),mapSystems=new Set();
 let complete=index?.status==="no-active"||index?.status==="active"&&listed.length===codes.length&&codes.length>0;
 let mapComplete=Boolean(index&&["active","no-active"].includes(index.status)&&listedMaps.every(c=>MAP_CODES.includes(c)));
 for(const r of results){
  if(r.status!=="fulfilled"||!r.value||systems.has(r.value.systemId)){complete=false;continue;}
  advices.push(r.value);systems.add(r.value.systemId);
 }
 for(const r of mapResults){
  if(r.status!=="fulfilled"||!r.value||mapSystems.has(r.value.systemId)){mapComplete=false;continue;}
  publishedTracks.push(r.value);mapSystems.add(r.value.systemId);
 }
 if(advices.some(a=>!mapSystems.has(a.systemId)))mapComplete=false;
 const clear=index?.status==="no-active"&&!index.trackMaps?.length;
 return {schema:"stormtracker-internal-cyclone-source-v1",generatedUtc:new Date(nowMs).toISOString(),
  adviceStatus:advices.length?"active":complete?"no-active-products":"source-unavailable",adviceComplete:Boolean(complete),advices,
  // Source-issued positions and map identities; not vector warning polygons.
  publishedTrackStatus:publishedTracks.length?"active":mapComplete&&clear?"no-active-products":"source-unavailable",
  publishedTrackComplete:mapComplete,publishedTracks,
  status:clear?"no-active-products":"source-unavailable",complete:clear,products:[]};
}
export async function relayCycloneAdvice(request,origin,corsHeaders,options={}){
 const headers=corsHeaders(origin);headers.set("Content-Type","application/json; charset=utf-8");headers.set("Cache-Control","no-store");
 if(new URL(request.url).search||!["GET","HEAD"].includes(request.method))return new Response(null,{status:400,headers});
 const snap=await currentCycloneSnapshot(options);
 return new Response(request.method==="HEAD"?null:JSON.stringify(snap),{status:200,headers});
}



