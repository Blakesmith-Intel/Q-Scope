// Restricted fallback: fixed public SAP services, official council newsroom
// pages and Queensland Police's public RSS. Not an arbitrary URL proxy.
import {activationRequest,parseActivationResponse,ACTIVATION_ORDER} from "../frontend/src/qscope-sdcc-activation-v1.js";
const COUNCILS=[
 {name:"Torres Strait Island Regional Council",index:"https://tsirc.qld.gov.au/news-events/newsroom/",prefix:"/news-events/news/",groups:["TORRES","TORRES STRAIT ISLAND"],alias:"Torres Strait",host:"tsirc.qld.gov.au"},
 {name:"Whitsunday Regional Council",index:"https://www.whitsundayrc.qld.gov.au/Our-Council/Publications-and-Media/Latest-News",prefix:"/Our-Council/Publications-and-Media/Latest-News/",groups:["WHITSUNDAY"],alias:"Whitsunday",host:"www.whitsundayrc.qld.gov.au"},
 {name:"Livingstone Shire Council",index:"https://www.livingstone.qld.gov.au/Your-Council/Publications-and-Media/Media-Releases",prefix:"/Your-Council/Publications-and-Media/Media-Releases/",groups:["LIVINGSTONE"],alias:"Livingstone",host:"www.livingstone.qld.gov.au"}
];
const POLICE="https://mypolice.qld.gov.au/feed/";
const DDMGS=["Gold Coast", "Moreton", "Toowoomba", "Gympie", "Dalby", "Mackay", "Mount Isa", "Cairns", "Logan", "Ipswich", "Roma", "Warwick", "Sunshine Coast", "Brisbane", "Innisfail", "Townsville", "Gladstone", "Longreach", "Bundaberg", "Charleville", "Maryborough", "Rockhampton", "Mareeba"];
const LDMGS=["AURUKUN", "BALONNE", "BANANA", "BARCALDINE", "BARCOO", "BLACKALL TAMBO", "BOULIA", "BRISBANE", "BULLOO", "BUNDABERG", "BURDEKIN", "BURKE", "CAIRNS", "CARPENTARIA", "CASSOWARY COAST", "CENTRAL HIGHLANDS", "CHARTERS TOWERS", "CHERBOURG", "CLONCURRY", "COOK", "CROYDON", "DIAMANTINA", "DOOMADGEE", "DOUGLAS", "ETHERIDGE", "FLINDERS", "FRASER COAST", "GLADSTONE", "CITY OF GOLD COAST", "GOONDIWINDI", "GYMPIE", "HINCHINBROOK", "HOPE VALE", "IPSWICH", "ISAAC", "KOWANYAMA", "LIVINGSTONE", "LOCKHART RIVER", "LOCKYER VALLEY", "LOGAN", "LONGREACH", "MACKAY", "MAPOON", "MARANOA", "MAREEBA", "MCKINLAY", "MORETON BAY", "MORNINGTON", "MOUNT ISA", "MURWEH", "NAPRANUM", "NOOSA", "NORTH BURNETT", "NORTHERN PENINSULA", "PALM ISLAND", "PAROO", "PORMPURAAW", "QUILPIE", "REDLAND", "RICHMOND", "ROCKHAMPTON", "SCENIC RIM", "SOMERSET", "SOUTH BURNETT", "SOUTHERN DOWNS", "SUNSHINE COAST", "TABLELANDS", "TOOWOOMBA", "TORRES", "TORRES STRAIT ISLAND", "TOWNSVILLE", "WEIPA TOWN", "WESTERN DOWNS", "WHITSUNDAY", "WINTON", "WOORABINDA", "WUJAL WUJAL", "YARRABAH"];
const validKind=k=>k==="ddmg"||k==="ldmg";
const AS=new Map(ACTIVATION_ORDER.map(x=>[x.toLowerCase(),x]));
const norm=s=>String(s??"").replace(/&(?:rsquo|lsquo|#8217|#8216|quot|#34);/gi,"'").replace(/&(?:amp);/gi,"&").replace(/&(?:nbsp|#160);/gi," ").replace(/[‘’“”]/g,"'").replace(/\s+/g," ").trim();
const plain=s=>norm(String(s??"").replace(/<!\[CDATA\[|\]\]>/g,"").replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi," ").replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi," ").replace(/<[^>]+>/g," "));
const escapeRe=s=>s.replace(/[.*+?^${}()|[\]\\]/g,"\\$&");
function stageFor(text,alias,kind){
 // Only explicit named group + present/past decision verb + formal level.
 // Never match generic disaster warnings, funding, recovery groups, hypothetical
 // verbs, an activation plan, an unrelated LDCC, or silence in the feed.
 const stem=kind==="ddmg"?"(?:District Disaster Management Group|DDMG)":"(?:(?:Local )?Disaster Management Group|LDMG)";
 const pattern=new RegExp("\\b"+escapeRe(alias)+"(?: (?:Shire|Regional|City))? "+stem+"(?:\\s*\\([^)]{1,45}\\))?\\s+(?:(?:has|have|is|was)\\s+(?:been\\s+)?)?(?:moved|moves|activated|escalated|transitioned|changed|remains|remained|currently at|at|now at)(?:\\s+(?:its |the )?activation(?: level| status)?)?\\s*(?:to|at|in)?\\s*['\\\" ]*(Stand Up|Lean Forward|Alert|Stand Down)\\b","gi");
 const matches=[];
 for(const sentence of String(text).split(/(?<=[.!?])\s+|\n+/)){
  const clean=norm(sentence);
  if(/\b(?:if|would|could|should|may|might|when|until|previously|last year|hypothetical|exercise|simulation)\b/i.test(clean))continue;
  for(const match of clean.matchAll(pattern))matches.push(AS.get(match[1].toLowerCase()));
 }
 return new Set(matches).size===1?matches[0]:null;
}
const htmlDate=html=>{
 const iso=html.match(/<meta\b[^>]*property=["']article:published_time["'][^>]*content=["']([^"']+)["']/i)?.[1]??
 html.match(/"datePublished"\s*:\s*"([^"]+)"/i)?.[1];
 if(iso&&/^\d{4}-\d\d-\d\dT/.test(iso))return Date.parse(iso);
 const date=html.match(/Published on\s+(\d{1,2}\s+[A-Za-z]+\s+\d{4})/i)?.[1];
 if(!date)return NaN;
 // Date-only notices are conservatively timestamped at the start of the AEST day.
 const ms=Date.parse(date+" 00:00:00 GMT+1000");return ms;
};
function makeNotice(name,status,source,sourceType,url,publishedAt){
 return {name,status,source,sourceType,sourceUrl:url,verifiedAt:publishedAt,timeBasis:"published notice"};
}
export function parseCouncilNotice(html,council,url){
 const publishedAt=htmlDate(html);
 const headline=plain(html.match(/<h1\b[^>]*>([\s\S]*?)<\/h1>/i)?.[1]??"");
 // Match actual article paragraphs and heading, not navigation, related posts,
 // SEO description or comments. First explicit lead statement only.
 const paragraphs=[...html.matchAll(/<p\b[^>]*>([\s\S]*?)<\/p>/gi)].map(m=>plain(m[1]));
 const status=stageFor(headline+"\n"+paragraphs.join("\n"),council.alias,"ldmg");
 if(!status||!Number.isFinite(publishedAt))return [];
 return council.groups.map(group=>makeNotice(group,status,council.name,"Council",url,publishedAt));
}
export function parsePoliceRss(xml,kind){
 if(!validKind(kind)||!/<channel>/i.test(xml)||!/<title>Queensland Police News<\/title>/i.test(xml))throw Error("QPS public RSS not verified");
 const names=kind==="ddmg"?DDMGS:LDMGS,results=[];
 for(const item of xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)){
  const body=item[1],url=plain(body.match(/<link>([\s\S]*?)<\/link>/i)?.[1]),publishedAt=Date.parse(plain(body.match(/<pubDate>([\s\S]*?)<\/pubDate>/i)?.[1]));
  if(!/^https:\/\/mypolice\.qld\.gov\.au\/news\/\d{4}\/\d\d\/\d\d\//.test(url)||!Number.isFinite(publishedAt))continue;
  const title=plain(body.match(/<title>([\s\S]*?)<\/title>/i)?.[1]);
  const full=plain(body.match(/<content:encoded>([\s\S]*?)<\/content:encoded>/i)?.[1]??body.match(/<description>([\s\S]*?)<\/description>/i)?.[1]);
  if(!/(?:disaster management group|\b[DL]DMG\b)/i.test(title+" "+full))continue;
  for(const name of names){
   const alias=name==="CITY OF GOLD COAST"?"Gold Coast":name;
   const status=stageFor(title+"\n"+full,alias,kind);
   if(status)results.push(makeNotice(name,status,"QPS public news","QPS",url,publishedAt));
  }
 }
 return results;
}
export function councilLinks(html,council){
 const found=new Set();
 for(const a of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
  let u;try{u=new URL(a[1],council.index);}catch{continue;}
  if(u.protocol!=="https:"||u.hostname!==council.host||!u.pathname.startsWith(council.prefix)||u.pathname.includes("/category/")||u.pathname===council.prefix)continue;
  if(!/(?:disaster.management|ldmg|activation|stand.up|stand.down|lean.forward|cyclone|flood|water.security|severe.weather)/i.test(u.pathname+" "+plain(a[2])))continue;
  u.search="";u.hash="";found.add(u.href);
 }
 return [...found].slice(0,3);
}
async function getText(url,fetcher){
 const r=await fetcher(url,{headers:{Accept:"text/html,application/rss+xml,application/xml"},redirect:"error",signal:AbortSignal.timeout(8000),cf:{cacheEverything:true,cacheTtl:180}});
 if(!r.ok)throw Error("Official notice HTTP "+r.status);
 const body=await r.text();if(body.length>1800000||body.length<100)throw Error("Invalid notice length");return body;
}
export async function collectActivationNotices(kind,{fetcher=fetch,now=Date.now()}={}){
 const jobs=[getText(POLICE,fetcher).then(xml=>({name:"QPS public news",notices:parsePoliceRss(xml,kind)}))];
 if(kind==="ldmg")for(const council of COUNCILS)jobs.push((async()=>{
  const index=await getText(council.index,fetcher),links=councilLinks(index,council);
  const reads=await Promise.allSettled(links.map(async u=>parseCouncilNotice(await getText(u,fetcher),council,u)));
  return {name:council.name,notices:reads.flatMap(r=>r.status==="fulfilled"?r.value:[]),partial:reads.some(r=>r.status==="rejected")};
 })());
 const found=await Promise.allSettled(jobs);
 const notices=found.flatMap(r=>r.status==="fulfilled"?r.value.notices:[]).filter(n=>n.verifiedAt<=now+60000&&now-n.verifiedAt<=48*3600000);
 return {schema:"QScopeActivationNoticesV1",kind,checkedAt:now,notices,coverage:"partial; dated announcements only",sourcesChecked:found.flatMap(r=>r.status==="fulfilled"?[r.value.name]:[]),sourceFailures:found.filter(r=>r.status==="rejected"||r.value.partial).length};
}
export async function relaySDCCActivations(request,incoming,origin,corsHeaders){
 const kind=incoming.searchParams.get("kind"),headers=corsHeaders(origin);
 headers.set("Content-Type","application/json; charset=utf-8");headers.set("Cache-Control","no-store");
 const reply=(value,status=200)=>new Response(request.method==="HEAD"?null:JSON.stringify(value),{status,headers});
 if(!validKind(kind))return reply({error:"Unsupported activation dataset"},400);
 try{
  if(incoming.pathname==="/sdcc-activation-notices")return reply(await collectActivationNotices(kind));
  const r=await fetch(activationRequest(kind),{headers:{Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(12000),cf:{cacheTtl:0}});
  if(!r.ok)throw Error("SAP HTTP "+r.status);
  const payload=await r.json(),checkedAt=Date.now();parseActivationResponse(kind,payload,{checkedAt,transport:"relay"});
  return reply({schema:"QScopeSDCCActivationV1",kind,checkedAt,payload});
 }catch{return reply({error:"Official activation source unavailable"},503);}
}
