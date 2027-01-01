import {OUTLOOK_SOURCE,decodeBoMOutlook,validOutlookSnapshot} from "../frontend/src/qscope-cyclone-outlook-v1.js";
// A source-specific read-only route, not an arbitrary URL proxy. Reuse the
// existing Worker and only cache successful, validated official products.
let cache=null,pending=null;
const CACHE_MS=15*60000,MAX_BYTES=2_000_000;
export async function relayCycloneOutlook(request,origin,corsHeaders,{fetchImpl=fetch,now=Date.now()}={}){
 const headers=corsHeaders(origin);headers.set("Content-Type","application/json; charset=utf-8");headers.set("Cache-Control","no-store");
 if(new URL(request.url).search||!["GET","HEAD"].includes(request.method))return new Response(null,{status:400,headers});
 try{
  const useCache=fetchImpl===fetch;
  let value=useCache&&cache&&now-Date.parse(cache.checkedUtc)<CACHE_MS&&validOutlookSnapshot(cache,now)?cache:null;
  if(!value){
   const retrieve=async()=>{
    const r=await fetchImpl(OUTLOOK_SOURCE,{headers:{Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(12000),cf:{cacheEverything:true,cacheTtlByStatus:{"200-299":900,"400-599":0}}});
    if(!r.ok||!String(r.headers.get("content-type")).includes("json")||Number(r.headers.get("content-length")||0)>MAX_BYTES)throw Error("BoM outlook source unavailable");
    const body=await r.text();if(body.length>MAX_BYTES)throw Error("Oversized outlook");
    return decodeBoMOutlook(JSON.parse(body),now);
   };
   if(useCache){if(!pending)pending=retrieve().finally(()=>{pending=null;});value=await pending;cache=value;}
   else value=await retrieve();
  }
  return new Response(request.method==="HEAD"?null:JSON.stringify(value),{status:200,headers});
 }catch{return new Response(request.method==="HEAD"?null:JSON.stringify({error:"Official BoM tropical cyclone outlook unavailable"}),{status:503,headers});}
}
