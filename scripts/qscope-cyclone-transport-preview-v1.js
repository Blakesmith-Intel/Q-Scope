import {currentCycloneSnapshot} from "../relay/qscope-cyclone-advice-v1.js";
// Isolated, metadata-only network test. Never serve source bytes or coordinates.
// No arbitrary URLs, request parameters, source proxy or production routing.
const TARGETS=Object.freeze({
 newCyclonePage:"https://www.bom.gov.au/weather-and-climate/specialised-forecasts-and-observations/tropical-cyclone",
 currentTrackPage:"https://www.bom.gov.au/warning/tropical-cyclone-forecast-track-map/IDQ65002",
 currentAdvicePage:"https://www.bom.gov.au/warning/tropical-cyclone-advice/IDQ20023",
 trackXml:"https://www.bom.gov.au/fwo/IDQ65002.xml",
 trackHtml:"https://www.bom.gov.au/fwo/IDQ65002.html",
 trackGraphic:"https://www.bom.gov.au/fwo/IDQ65002.png",
 advicePage:"https://www.bom.gov.au/cgi-bin/wrap_fwo.pl?IDQ20023.html",
 trackPage:"https://www.bom.gov.au/products/IDQ65002.shtml",
 adviceHtml:"https://www.bom.gov.au/fwo/IDQ20023.html",
 advice:"https://www.bom.gov.au/fwo/IDQ20023.xml",
 track:"https://www.bom.gov.au/fwo/IDQ65248.gml",
 cap:"https://www.bom.gov.au/fwo/IDQ24500.cap.xml",
 warningIndex:"https://www.bom.gov.au/qld/warnings.shtml",
 alternateAdvice:"https://ftp.bom.gov.au/anon/gen/fwo/IDQ20023.xml",
 alternateTrack:"https://ftp.bom.gov.au/anon/gen/fwo/IDQ65248.gml"
});
const MAX=3000000;
async function inspect(name,url){
 try{
  let r;const redirects=[];
  for(let hop=0;hop<4;hop++){
  r=await fetch(url,{headers:{Accept:(name==="warningIndex"||/Page$|Html$/.test(name))?"text/html":"application/xml,text/xml"},redirect:"manual",signal:AbortSignal.timeout(12000),cf:{cacheEverything:true,cacheTtl:75}});
  if(![301,302,303,307,308].includes(r.status))break;
  const next=new URL(r.headers.get("location"),url);
  redirects.push(next.href);
  if(next.protocol!=="https:"||!["www.bom.gov.au","bom.gov.au"].includes(next.hostname)||next.username||next.password||next.port)break;
  url=next.href;
  }
  const m={finalUrl:url,redirects,status:r.status,cors:r.headers.get("access-control-allow-origin"),contentType:r.headers.get("content-type")};
  if(!r.ok)return m;
  const reader=r.body.getReader();let length=0,chunks=[];
  try{while(true){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>MAX){await reader.cancel();return {...m,error:"oversized"};}chunks.push(value);}}
  finally{reader.releaseLock();}
  const buffer=new Uint8Array(length);let offset=0;
  for(const c of chunks){buffer.set(c,offset);offset+=c.length;}
  const text=new TextDecoder().decode(buffer);
  m.bytes=length;
  if(name==="trackXml"||name==="trackHtml"){
   m.root=text.match(/<(?:[A-Za-z]+:)?([A-Za-z][\w-]*)(?:\s|>)/)?.[1]??null;
   m.elementNames=[...new Set(Array.from(text.matchAll(/<([A-Za-z_][\w.:-]*)[\s>]/g),m=>m[1]))].slice(0,60);
   m.typedFields=[...new Set(Array.from(text.matchAll(/\btype=["']([^"']+)["']/g),m=>m[1]))].slice(0,70);
   if(name==="trackXml"){
    const fields=["timezone","analysis_time","issue_time","date_plus0","date_plus6","latitude_plus0","longitude_plus0","category_name_plus0","category_name_plus48","position_acc_km_plus0","disturbance_id","image"];
    m.fieldShape=Object.fromEntries(fields.map(k=>{
     const re=new RegExp(String.raw`<(text|element)\b([^>]*\btype=["']${k}["'][^>]*)>([\s\S]*?)</\1>`,"i");
     const hit=text.match(re);return [k,hit?{tag:hit[1],attrs:hit[2].slice(0,160),value:k==="image"?"<length "+hit[3].length+">":hit[3].slice(0,100)}:null];
    }));
   }
   m.hasForecastFields=/forecast|latitude|longitude|fixTime|fix_type|disturbance_id/i.test(text);
  }
  m.originalAdvice=/<identifier>\s*IDQ20023\s*<\/identifier>/.test(text)&&/<incident-id>[^<]+<\/incident-id>/.test(text)&&/Bureau of Meteorology/i.test(text);
  m.originalTrack=/<(?:\w+:)?tcData\b/.test(text)&&/IDQ65248/.test(text)&&/04U/.test(text);
  m.originalCap=/<(?:\w+:)?alert\b/.test(text)&&/IDQ24500/.test(text)&&/bom\.gov\.au/i.test(text);
  m.currentIndex=/IDQ20023/.test(text)&&/IDQ65002/.test(text);
  if(/Page$|Html$/.test(name)){
   m.publicLinks=Array.from(text.matchAll(/(?:href|src)=["']([^"']+)["']/gi),x=>x[1]).filter(x=>/cyclon|IDQ65002|IDQ20023|\.gml|\.geojson|\.kml|\.png|\.svg|MapServer|FeatureServer/i.test(x)).slice(0,50).map(x=>x.slice(0,500));
   m.scripts=Array.from(text.matchAll(/<script[^>]+src=["']([^"']+)["']/gi),x=>x[1]).slice(-18);
   m.adviceFields=["Warning zone","Watch zone","Intensity","Location","Movement"].filter(k=>new RegExp(k,"i").test(text));
   m.mapStructure={trackMap:/Forecast Track Map/i.test(text),image:/<img\b[^>]*IDQ65002/i.test(text),featureDataLink:/(?:\.gml|\.geojson|\.kml)(?:[?"\x27\s<]|$)/i.test(text)};
  }
  m.sha256=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buffer)),b=>b.toString(16).padStart(2,"0")).join("");
  return m;
 }catch(e){return {error:String(e.message).slice(0,120)};}
}
export default{
 async fetch(request){
  const u=new URL(request.url);
  if(u.pathname!=="/__qscope-cyclone-transport"||u.search||request.method!=="GET")return new Response("Not found",{status:404});
  const rows=await Promise.all(Object.entries(TARGETS).map(async([name,url])=>[name,await inspect(name,url)]));
  const snap=await currentCycloneSnapshot();
  const adviceValidation={status:snap.adviceStatus,complete:snap.adviceComplete,systems:snap.advices.map(a=>({id:a.systemId,code:a.productId,issueUtc:a.issueUtc,expiresUtc:a.expiresUtc,sha256:a.sourceSha256,warningAreaStatus:a.warningAreaStatus,areaRoles:a.warningAreas.map(x=>x.role),detailFields:["intensity","movement","location","warningZone","watchZone","impacts","recommendedAction"].filter(k=>Boolean(a[k]?.length))}))};
  const trackValidation={status:snap.publishedTrackStatus,complete:snap.publishedTrackComplete,systems:snap.publishedTracks.map(t=>({id:t.systemId,code:t.productId,issueUtc:t.issueUtc,expiresUtc:t.expiresUtc,sha256:t.sourceSha256,fixCount:t.fixes.length,horizonHours:t.fixes.at(-1).leadHours,matchedAdvice:snap.advices.some(a=>a.systemId===t.systemId)}))};
  return Response.json({adviceValidation,trackValidation,preview:true,version:"official-track-areas-v6",checkedUtc:new Date().toISOString(),products:Object.fromEntries(rows)},{headers:{"Cache-Control":"no-store"}});
 }
}

