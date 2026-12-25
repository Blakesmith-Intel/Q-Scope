// Cyclone-only private relay. Read-only; no public raw files or shared HTTP cache.
// The ingestion workflow writes one original-product snapshot to an isolated KV.
export const CYCLONE_PRIVATE_ROUTE="/cyclone-private-snapshot";
export const CYCLONE_PRIVATE_KEY="snapshot-v1";
export const CYCLONE_PRIVATE_MAX_AGE_MS=20*60*1000;
const MAX_BYTES=16_000_000;
const ALLOWED_ORIGIN="https://blakesmith-intel.github.io";
const TOKEN=/^[A-Za-z0-9_-]{43,128}$/;
const SHA=/^[a-f0-9]{64}$/;
const UTC=/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z$/;
const hex=bytes=>Array.from(new Uint8Array(bytes),x=>x.toString(16).padStart(2,"0")).join("");
export async function cycloneTokenDigest(token){
 return hex(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
}
async function authorised(request,expected){
 const m=/^Bearer ([A-Za-z0-9_-]{43,128})$/.exec(request.headers.get("Authorization")||"");
 if(!m||!TOKEN.test(m[1])||typeof expected!=="string"||!SHA.test(expected))return false;
 const actual=await cycloneTokenDigest(m[1]);
 let diff=0;
 for(let i=0;i<64;i++)diff|=actual.charCodeAt(i)^expected.charCodeAt(i);
 return diff===0;
}
function headersFor(origin){
 const h=new Headers({"Content-Type":"application/json; charset=utf-8","Cache-Control":"private, no-store, max-age=0","Pragma":"no-cache","Vary":"Origin, Authorization","X-Content-Type-Options":"nosniff"});
 if(origin===ALLOWED_ORIGIN){
  h.set("Access-Control-Allow-Origin",origin);
  h.set("Access-Control-Allow-Methods","GET, OPTIONS");
  h.set("Access-Control-Allow-Headers","Authorization, Accept");
  h.set("Access-Control-Max-Age","300");
 }
 return h;
}
function result(h,status,error){
 return new Response(JSON.stringify({error}),{status,headers:h});
}
export async function relayPrivateCycloneSnapshot(request,env,{nowMs=Date.now()}={}){
 const origin=request.headers.get("Origin")||"",h=headersFor(origin),url=new URL(request.url);
 if(url.pathname!==CYCLONE_PRIVATE_ROUTE||url.search)return result(h,404,"Not found");
 if(origin&&origin!==ALLOWED_ORIGIN)return result(h,403,"Origin not allowed");
 if(request.method==="OPTIONS"){
  if(origin!==ALLOWED_ORIGIN)return result(h,403,"Origin not allowed");
  return new Response(null,{status:204,headers:h});
 }
 if(request.method!=="GET")return result(h,405,"Method not allowed");
 // Check actual bearer possession before touching private storage; Origin
 // alone is NOT access control. Never accept query parameters or cookies.
 if(!await authorised(request,env?.QSCOPE_CYCLONE_READ_SHA256))
  return result(h,401,"Cyclone operator access required");
 if(!env?.QSCOPE_CYCLONE_KV)return result(h,503,"Cyclone cache unavailable");
 let raw,snapshot;
 try{
  raw=await env.QSCOPE_CYCLONE_KV.get(CYCLONE_PRIVATE_KEY,{type:"text",cacheTtl:60});
  if(typeof raw!=="string"||!raw.length||raw.length>MAX_BYTES)throw Error();
  snapshot=JSON.parse(raw);
 }catch{return result(h,503,"Cyclone cache unavailable");}
 const generated=Date.parse(snapshot?.generatedUtc);
 if(snapshot?.schema!=="stormtracker-internal-cyclone-source-v1"||
   !UTC.test(snapshot?.generatedUtc??"")||!Number.isFinite(generated)||
   generated>nowMs+300000||nowMs-generated>CYCLONE_PRIVATE_MAX_AGE_MS||
   !Array.isArray(snapshot.products)||!Array.isArray(snapshot.advices)||
   typeof snapshot.complete!=="boolean"||typeof snapshot.adviceComplete!=="boolean")
  return result(h,503,"Cyclone cache stale or invalid");
 // Preserve independent status/issue/expiry and original geometry. The
 // browser strict contract independently verifies original product data.
 h.set("X-QScope-Cyclone-Snapshot-UTC",snapshot.generatedUtc);
 return new Response(raw,{status:200,headers:h});
}
