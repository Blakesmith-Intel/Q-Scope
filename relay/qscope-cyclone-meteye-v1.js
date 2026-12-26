// Fixed BoM public WMS layer, using the same existing Q-Scope relay because
// the WMS HTTPS tile does not emit browser CORS headers. No generic map proxy.
const SOURCE="https://wvs1.bom.gov.au/mapcache/meteye";
const STEP=5.625,SIZE=256,MAX=2_000_000;
export function metEyeSourceUrl(url,nowMs=Date.now()){
 const p=url.searchParams;
 if(!["issue","x","y"].every(k=>p.getAll(k).length===1)||[...p.keys()].some(k=>!["issue","x","y","revision"].includes(k)))return null;
 const revision=p.get("revision");
 if(p.has("revision")&&(p.getAll("revision").length!==1||!/^[a-f0-9]{64}$/.test(revision)))return null;
 const issue=p.get("issue"),xs=p.get("x"),ys=p.get("y");
 if(!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(issue)||!/^\d{1,2}$/.test(xs)||!/^\d{1,2}$/.test(ys))return null;
 const t=Date.parse(issue),x=Number(xs),y=Number(ys);
 if(!Number.isFinite(t)||t>nowMs+300000||t<nowMs-12*3600000||x<52||x>62||y<8||y>17)return null;
 const west=-180+x*STEP,south=-90+y*STEP;
 const key=new Date(t).toISOString().replace(/[-:T]/g,"").slice(0,12);
 const target=new URL(SOURCE);
 for(const [k,v] of Object.entries({TRANSPARENT:"true",FORMAT:"image/png",LAYERS:"IDBDM007",SERVICE:"WMS",VERSION:"1.1.1",REQUEST:"GetMap",STYLES:"",BASETIME:key,ISSUETIME:key,SRS:"EPSG:4326",BBOX:[west,south,west+STEP,south+STEP].join(","),WIDTH:SIZE,HEIGHT:SIZE}))target.searchParams.set(k,String(v));
 return {target:target.href,issueMs:t,revision};
}
export async function relayCycloneMetEye(request,origin,corsHeaders,{fetchImpl=fetch,nowMs=Date.now()}={}){
 const headers=corsHeaders(origin);
 headers.set("Cache-Control","no-store");
 const fail=(message,status)=>new Response(JSON.stringify({error:message}),{status,headers:new Headers([...headers,["Content-Type","application/json"]])});
 // Only the existing operational browser origin, never an open URL proxy.
 if(origin!=="https://blakesmith-intel.github.io")return fail("Q-Scope origin required",403);
 const parsed=metEyeSourceUrl(new URL(request.url),nowMs);
 if(!parsed)return fail("Invalid cyclone tile",400);
 try{
  const r=await fetchImpl(parsed.target,{redirect:"manual",signal:AbortSignal.timeout(8000),headers:{Accept:"image/png",...(parsed.revision?{"Cache-Control":"no-cache"}:{})},...(parsed.revision?{cache:"no-store"}:{}),cf:{cacheEverything:!parsed.revision,cacheTtl:parsed.revision?0:75}});
  if(!r.ok||r.redirected||!String(r.headers.get("content-type")).includes("image/png")||Number(r.headers.get("content-length")||0)>MAX)throw Error("Source HTTP "+r.status);
  // Last-Modified is the tile time, not the forecast issuance time. Pass it
  // through for browser validation of visible pixels, including the special
  // case of old canonical transparent tiles containing no weather data.
  const modified=Date.parse(r.headers.get("last-modified")??"");
  const bytes=new Uint8Array(await r.arrayBuffer());
  if(bytes.length<24||bytes.length>MAX||bytes[0]!==137||bytes[1]!==80||bytes[2]!==78||bytes[3]!==71||bytes[4]!==13||bytes[5]!==10||bytes[6]!==26||bytes[7]!==10)throw Error("Wrong image");
  const dv=new DataView(bytes.buffer);
  if(dv.getUint32(16)!==SIZE||dv.getUint32(20)!==SIZE)throw Error("Wrong source dimensions");
  headers.set("Content-Type","image/png");
  headers.set("Cache-Control",parsed.revision?"no-store":"private,max-age=75");
  if(Number.isFinite(modified))headers.set("Last-Modified",new Date(modified).toUTCString());
  return new Response(bytes,{headers});
 }catch(error){return fail("Current BoM MetEye tile unavailable: "+String(error?.message??error).slice(0,90),503);}
}

