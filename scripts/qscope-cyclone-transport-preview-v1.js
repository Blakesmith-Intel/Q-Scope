// Isolated, metadata-only network test. Never serve source bytes or coordinates.
// No arbitrary URLs, request parameters, source proxy or production routing.
const TARGETS=Object.freeze({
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
  const r=await fetch(url,{headers:{Accept:"application/xml,text/xml,text/html,*/*",Origin:"https://blakesmith-intel.github.io"},redirect:"manual",signal:AbortSignal.timeout(12000),cf:{cacheEverything:false,cacheTtl:0}});
  const m={status:r.status,cors:r.headers.get("access-control-allow-origin"),contentType:r.headers.get("content-type")};
  if(!r.ok)return m;
  const reader=r.body.getReader();let length=0,chunks=[];
  try{while(true){const {value,done}=await reader.read();if(done)break;length+=value.length;if(length>MAX){await reader.cancel();return {...m,error:"oversized"};}chunks.push(value);}}
  finally{reader.releaseLock();}
  const buffer=new Uint8Array(length);let offset=0;
  for(const c of chunks){buffer.set(c,offset);offset+=c.length;}
  const text=new TextDecoder().decode(buffer);
  m.bytes=length;
  m.originalAdvice=/<identifier>\s*IDQ20023\s*<\/identifier>/.test(text)&&/<incident-id>[^<]+<\/incident-id>/.test(text)&&/Bureau of Meteorology/i.test(text);
  m.originalTrack=/<(?:\w+:)?tcData\b/.test(text)&&/IDQ65248/.test(text)&&/04U/.test(text);
  m.originalCap=/<(?:\w+:)?alert\b/.test(text)&&/IDQ24500/.test(text)&&/bom\.gov\.au/i.test(text);
  m.currentIndex=/IDQ20023/.test(text)&&/IDQ65002/.test(text);
  m.sha256=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",buffer)),b=>b.toString(16).padStart(2,"0")).join("");
  return m;
 }catch(e){return {error:String(e.message).slice(0,120)};}
}
export default{
 async fetch(request){
  const u=new URL(request.url);
  if(u.pathname!=="/__qscope-cyclone-transport"||u.search||request.method!=="GET")return new Response("Not found",{status:404});
  const rows=await Promise.all(Object.entries(TARGETS).map(async([name,url])=>[name,await inspect(name,url)]));
  return Response.json({preview:true,checkedUtc:new Date().toISOString(),products:Object.fromEntries(rows)},{headers:{"Cache-Control":"no-store"}});
 }
}
