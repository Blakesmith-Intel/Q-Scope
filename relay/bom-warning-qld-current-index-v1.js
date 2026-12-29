// BoM Queensland warning summary is an official product CURRENT index, while
// WMO CAP RSS is a bounded national history of issues. A missing product from
// the first 22 CAP records does NOT mean QLD has no such warning.
// Only a successfully downloaded, fresh, correctly structured Queensland
// current-warnings list can affirm a product's verified absence.
const QLD_WARNING_INDEX_URL="https://www.bom.gov.au/qld/warnings.shtml";
const CODES=["IDQ21033","IDQ21035","IDQ21037","IDQ21038"];
// Flood status is a statewide current-product listing, not an LGA or gauge
// model. An explicitly titled final product is not an active warning. Unknown
// or malformed flood links prevent a verified nil, rather than disappearing.
export const QLD_FLOOD_INDEX_SCHEMA="QScopeBoMFloodIndexV1";
const floodTitle=/\bflood\s+(warning|watch)\b/i;
const floodHref=/\/qld\/warnings\/flood\/|\/warning\/(?:[^/]*flood[^/]*)\/|\bIDQ20[789]\d{2}\b/i;
function plain(html){return html.replace(/<[^>]*>/g," ").replace(/&nbsp;|&#160;/gi," ").replace(/&amp;|&#38;/gi,"&").replace(/\s+/g," ").trim();}
export function floodIndexListing(body,checkedUtc){
 const records=new Map();
 let incomplete=false,officialLinks=0;
 const anchors=[...body.matchAll(/<a\b[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
 // A truncated or malformed current list must not be certified as clear.
 if((body.match(/<a\b/gi)||[]).length!==anchors.length)incomplete=true;
 for(const m of anchors){
  const title=plain(m[2]),named=floodTitle.exec(title),isFlood=!!named||floodHref.test(m[1]);
  let url;
  try{url=new URL(m[1].replace(/&amp;/gi,"&"),QLD_WARNING_INDEX_URL);}catch{if(isFlood)incomplete=true;continue;}
  const official=["www.bom.gov.au","bom.gov.au"].includes(url.hostname)&&["http:","https:"].includes(url.protocol)&&!url.username&&!url.password;
  if(official&&title)officialLinks++;
  if(!isFlood)continue;
  if(!official||!named||!title||title.length>350){incomplete=true;continue;}
  const kind=named[1].toLowerCase();
  const final=/^(?:final\s+(?:general(?:ised|ized)?\s+)?flood\s+(?:warning|watch)|cancellation\s+of\s+(?:the\s+)?flood\s+(?:warning|watch)|flood\s+(?:warning|watch)\s+cancellation)\b/i.test(title);
  if(!final&&/\b(?:final|cancelled|canceled|cancellation)\b/i.test(title)){incomplete=true;continue;}
  const category=kind==="watch"?"Watch":/^Major Flood Warning\b/i.test(title)?"Major":/^Moderate Flood Warning\b/i.test(title)?"Moderate":/^Minor Flood Warning\b/i.test(title)?"Minor":/^General(?:ised|ized)? Flood Warning\b/i.test(title)?"General":null;
  const catchment=title.match(/\b(?:warning|watch)\s+for\s+(.+)$/i)?.[1]?.replace(/^the\s+/i,"")??title;
  const code=(url.pathname+url.search).match(/\b(IDQ20[789]\d{2})\b/i)?.[1]?.toUpperCase()??null;
  url.protocol="https:";url.hash="";
  const row={title,kind,phase:final?"final":"active",category,catchment,code,url:url.href};
  const key=url.href+"\n"+title.toLowerCase(),old=records.get(key);
  if(old&&old.phase!==row.phase)incomplete=true;
  records.set(key,row);
 }
 // Empty markup is not a quiet state; require a real current index with
 // official product links or an explicit no-warning statement.
 if(!officialLinks&&!/\b(?:no (?:current )?warnings(?: current)?|no warnings are current)\b/i.test(plain(body)))incomplete=true;
 // A flood label outside a parseable anchor is evidence of incomplete input.
 const remainder=body.replace(/<a\b[^>]*href\s*=\s*["'][^"']+["'][^>]*>[\s\S]*?<\/a>/gi," ");
 if(floodTitle.test(plain(remainder)))incomplete=true;
 const entries=[...records.values()];
 if(entries.length>100)incomplete=true;
 for(const a of entries)for(const b of entries)if(a.phase!==b.phase&&a.kind===b.kind&&
   ((a.code&&a.code===b.code)||a.url===b.url||a.catchment.toLowerCase()===b.catchment.toLowerCase()))incomplete=true;
 return {schema:QLD_FLOOD_INDEX_SCHEMA,source:QLD_WARNING_INDEX_URL,checkedUtc,status:incomplete?"partial":"verified",entries:entries.slice(0,100)};
}
export function parseCurrentQldBoMWarningsIndex(html,{nowMs=Date.now()}={}){
 if(typeof html!=="string"||html.length<1000||html.length>750000||
    !/Queensland Warnings Summary/i.test(html))return null;
 const start=html.search(/Warnings\s+current\s*:/i);
 if(start<0)return null;
 const listEnd=html.indexOf("</ul>",start);
 if(listEnd<0||listEnd-start>35000)return null;
 // BoM puts the clock in a <strong> tag and sometimes a newline before
 // 'on Friday 30 October'. Normalise only the timestamp paragraph.
 const timestamp=html.match(/<p\b[^>]*id=["']timestamp["'][^>]*>([\s\S]*?)<\/p>/i)?.[1]
   ?.replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim()??"";
 const created=timestamp.match(/This page was created at\s*(\d{1,2}):(\d{2})\s+on\s+\w+\s+(\d{1,2})\s+(\w+)\s+(\d{4})\s*\(UTC\)/i);
 if(!created)return null;
 const month=["january","february","march","april","may","june","july",
   "august","september","october","november","december"]
   .indexOf(created[4].toLowerCase());
 if(month<0)return null;
 const dateMs=Date.UTC(Number(created[5]),month,Number(created[3]),Number(created[1]),Number(created[2]));
 if(!Number.isFinite(dateMs)||dateMs>nowMs+5*60000||nowMs-dateMs>20*60000)return null;
 const body=html.slice(start,listEnd);
 const active=new Set();
 // The Queensland "Warnings current" list ALSO links cancellation notices.
 // An IDQ product link alone is not evidence that its warning is active.
 // Only an explicitly non-cancellation entry is an active warning; this
 // still supports another independently active entry for the same product.
 for(const m of body.matchAll(/<a\s+[^>]*href\s*=\s*["'](?:https?:\/\/(?:www\.)?bom\.gov\.au)?\/(?:products\/(IDQ\d{5})\.shtml|warning\/[\w-]+\/(IDQ\d{5}))(?:\?[^"']*)?["'][^>]*>([\s\S]*?)<\/a>/gi)){
  const code=(m[1]||m[2]).toUpperCase();
  const title=m[3].replace(/<[^>]*>/g," ").replace(/&(?:nbsp|amp);/gi," ").trim();
  if(/\b(?:cancellation|cancelled|canceled|final)\b/i.test(title))continue;
  if(CODES.includes(code))active.add(code);
 }
 // Cyclone warning bulletins are different products from forecast GML.
 // Inspect only the SAME timestamp-verified current list, not navigation,
 // aviation bulletins, tropical cyclone outlooks or historical CAP entries.
 const cycloneRows=new Map(),trackRows=new Map();
 let cycloneUncertain=false;
 for(const m of body.matchAll(/<a\s+[^>]*href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)){
  const title=m[2].replace(/<[^>]*>/g," ").replace(/&(?:nbsp|amp);/gi," ").replace(/\s+/g," ").trim();
  if(/\b(?:cancellation|cancelled|canceled|final)\b/i.test(title))continue;
  let url;
  try{url=new URL(m[1],QLD_WARNING_INDEX_URL);}catch{continue;}
  const named=/^(?:queensland\s+)?(?:tropical\s+)?cyclone\s+(?:advice|watch|warning)\b/i.test(title)||
   /^(?:watch|warning|advice)\s+(?:for|of)\s+(?:a\s+)?tropical\s+cyclone\b/i.test(title);
  const typed=/^\/warning\/(?:tropical-)?cyclone-(?:advice|watch|warning)\//i.test(url.pathname);
  const trackNamed=/^(?:queensland\s+)?(?:tropical\s+)?cyclone\s+forecast\s+track\s+map\b/i.test(title);
  if(!named&&!typed&&!trackNamed)continue;
  if(!["www.bom.gov.au","bom.gov.au"].includes(url.hostname)||!["http:","https:"].includes(url.protocol)||!title){
   cycloneUncertain=true;continue;
  }
  url.protocol="https:";url.hash="";
  if(trackNamed){
   trackRows.set(url.href,{headline:title.slice(0,240),url:url.href});
   continue;
  }
  cycloneRows.set(url.href,{headline:title.slice(0,240),url:url.href});
 }
 const cycloneWarnings={status:cycloneRows.size?"active":cycloneUncertain?"unavailable":"no-active",
  checkedUtc:new Date(dateMs).toISOString(),headlines:[...cycloneRows.values()],trackMaps:[...trackRows.values()]};
 // All-clear is asserted only against THIS verified current-product listing,
 // never merely from the absence of a matching item in truncated WMO RSS.
 return {source:"Official BoM Queensland current warnings summary",
   checkedUtc:new Date(dateMs).toISOString(),
   activeCodes:[...active],verified:true,cycloneWarnings,
   floodWarnings:floodIndexListing(body,new Date(dateMs).toISOString())};
}
export async function fetchCurrentQldBoMWarningsIndex({fetchImpl=fetch,nowMs=Date.now(),force=false}={}){
 const response=await fetchImpl(QLD_WARNING_INDEX_URL,{
  headers:{Accept:"text/html"},signal:AbortSignal.timeout(12500),
  cf:{cacheTtl:force?0:90,cacheEverything:!force}
 });
 if(!response.ok)throw Error("BoM Queensland current warnings index HTTP "+response.status);
 const html=await response.text();
 const index=parseCurrentQldBoMWarningsIndex(html,{nowMs});
 if(!index)throw Error("BoM Queensland current warnings index unverified, stale or incomplete");
 return index;
}

// One small, cached, read-only check of the SAME official index already used
// by cyclone and severe-warning clients. Never publish stale data as checked.
export async function relayQldFloodWarningIndex(request,origin,corsHeaders){
 const headers=corsHeaders(origin);
 headers.set("Content-Type","application/json; charset=utf-8");
 headers.set("Cache-Control","public,max-age=75");
 let data;
 try{data=(await fetchCurrentQldBoMWarningsIndex()).floodWarnings;}
 catch{headers.set("Cache-Control","no-store");data={schema:QLD_FLOOD_INDEX_SCHEMA,source:QLD_WARNING_INDEX_URL,checkedUtc:null,status:"unavailable",entries:[]};}
 return new Response(request.method==="HEAD"?null:JSON.stringify(data),{status:200,headers});
}
