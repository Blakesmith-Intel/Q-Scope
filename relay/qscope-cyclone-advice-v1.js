// Cyclone-only extension of the existing BoM current-warning and FWO HTTPS
// transport. No new service, credentials, scheduler or published source files.
import {fetchCurrentQldBoMWarningsIndex} from "./bom-warning-qld-current-index-v1.js";
const MAP=Object.freeze({IDQ20023:"IDQ65002",IDQ20026:"IDQ65004",IDQ20029:"IDQ65224"});
const CODES=Object.keys(MAP);
const SOURCE="https://www.bom.gov.au/fwo/";
const MAP_PAGE="https://www.bom.gov.au/weather-and-climate/specialised-forecasts-and-observations/tropical-cyclone";
const MAX=200000,MAX_NODES=12000;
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
function readXml(xml){
 if(typeof xml!=="string"||xml.length<150||xml.length>MAX||/<!DOCTYPE|<!ENTITY/i.test(xml))throw Error("Invalid BoM advice XML");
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
 const periods=kids(warning,"area").filter(a=>a.attrs.type==="region").flatMap(a=>kids(a,"forecast-period"));
 if(periods.length!==1)throw Error("Ambiguous cyclone advice period");
 const period=periods[0],systemId=txt(one(amoc,"incident-id"));
 if(!/^[A-Za-z0-9_.-]{1,80}$/.test(systemId)||systemId!==field(period,"disturbance_id"))throw Error("Mismatched BoM system ID");
 const title=field(info,"warning_title"),headline=field(period,"headline");
 if(!/cyclone|tropical low/i.test(title)||!headline)throw Error("Missing advice headline");
 if(/\b(?:final|cancelled|cancellation)\b/i.test(title))return null;
 const details=lines(period,"details"),readDetail=key=>details.find(s=>s.toLowerCase().startsWith(key.toLowerCase()+":"))?.slice(key.length+1).trim()??"";
 const intensity=readDetail("Intensity"),location=readDetail("Location"),movement=readDetail("Movement");
 if(!intensity||!location||!movement)throw Error("Missing operational cyclone advice detail");
 const clip=(s,n=1200)=>s.slice(0,n),list=k=>lines(period,k).slice(0,12).map(s=>clip(s));
 const named=field(period,"cyclone_name"),suffix=systemId.split("_").at(-1);
 return {productId:code,systemId,name:clip(named||[field(period,"dist_type"),suffix].filter(Boolean).join(" "),120),
  title:clip(title,160),headline:clip(headline,500),adviceNumber:clip(field(period,"advice_number"),120),issueUtc,expiresUtc,
  nextAdvice:clip(field(info,"warning_next_issue"),250),
  warningZone:clip(field(period,"warning_zones"),1000),watchZone:clip(field(period,"watch_zones"),1000),
  cancelledZone:clip(field(period,"cancellation_zones"),1000),intensity:clip(intensity,800),location:clip(location,800),movement:clip(movement,800),
  details:details.slice(0,12).map(s=>clip(s)),impacts:list("impact_body"),recommendedAction:list("community_alert"),
  sourceUrl:SOURCE+code+".xml",sourceSha256:await sha256(raw),
  adviceUrl:SOURCE+code+".html",trackMapProduct:MAP[code],trackMapUrl:MAP_PAGE};
}
async function fetchAdvice(code,{nowMs,fetchImpl}){
 const r=await fetchImpl(SOURCE+code+".xml",{headers:{Accept:"application/xml,text/xml"},signal:AbortSignal.timeout(8500),redirect:"manual",cf:{cacheEverything:true,cacheTtl:75}});
 if(!r.ok||r.redirected)throw Error("Original advice HTTP "+r.status);
 const size=Number(r.headers.get("content-length")||0);
 if(size>MAX)throw Error("Oversized advice");
 const reader=r.body.getReader();let n=0;const arr=[];
 try{while(true){const {value,done}=await reader.read();if(done)break;n+=value.length;if(n>MAX){await reader.cancel();throw Error("Oversized advice");}arr.push(value);}}
 finally{reader.releaseLock();}
 const raw=new Uint8Array(n);let off=0;for(const v of arr){raw.set(v,off);off+=v.length;}
 return decodeBoMCycloneAdvice(code,raw,{nowMs});
}
export async function currentCycloneSnapshot({nowMs=Date.now(),fetchImpl=fetch,indexFetcher=fetchCurrentQldBoMWarningsIndex}={}){
 let index=null;
 try{const i=await indexFetcher({nowMs,fetchImpl});if(i?.verified&&i.cycloneWarnings)index=i.cycloneWarnings;}catch{}
 const listed=index?.status==="active"?[...new Set(index.headlines.map(w=>codeFromUrl(w.url)))]:[];
 const codes=index?.status==="active"?listed.filter(c=>CODES.includes(c)):index?.status==="no-active"?[]:CODES;
 const results=await Promise.allSettled(codes.map(c=>fetchAdvice(c,{nowMs,fetchImpl})));
 const advices=[],systems=new Set();
 let complete=index?.status==="no-active"||index?.status==="active"&&listed.length===codes.length&&codes.length>0;
 for(const r of results){
  if(r.status!=="fulfilled"||!r.value||systems.has(r.value.systemId)){complete=false;continue;}
  advices.push(r.value);systems.add(r.value.systemId);
 }
 return {schema:"stormtracker-internal-cyclone-source-v1",generatedUtc:new Date(nowMs).toISOString(),
  adviceStatus:advices.length?"active":complete?"no-active-products":"source-unavailable",adviceComplete:Boolean(complete),advices,
  // A textual advice is not a verified vector forecast. Map work is independent.
  status:index?.status==="no-active"&&!index.trackMaps?.length?"no-active-products":"source-unavailable",
  complete:index?.status==="no-active"&&!index.trackMaps?.length,products:[]};
}
export async function relayCycloneAdvice(request,origin,corsHeaders,options={}){
 const headers=corsHeaders(origin);headers.set("Content-Type","application/json; charset=utf-8");headers.set("Cache-Control","no-store");
 if(new URL(request.url).search||!["GET","HEAD"].includes(request.method))return new Response(null,{status:400,headers});
 const snap=await currentCycloneSnapshot(options);
 return new Response(request.method==="HEAD"?null:JSON.stringify(snap),{status:200,headers});
}
