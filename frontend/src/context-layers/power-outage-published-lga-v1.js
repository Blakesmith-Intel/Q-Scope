// Q-SCOPE independent LGA allocation. Only direct provider incidents and
// Queensland Government administrative boundaries are used. No third-party
// outage list, service, server-side collector or additional scheduled task.
import {loadPowerOutages,QUEENSLAND_POWER_PROVIDERS} from "./power-outages-v1.js";
export const QLD_LGA_BOUNDARY_URL="https://spatial-gis.information.qld.gov.au/arcgis/rest/services/Boundaries/AdminBoundariesFramework/FeatureServer/11/query?where=1%3D1&outFields=lga%2Clga_code&returnGeometry=true&outSR=4326&maxAllowableOffset=0.0001&geometryPrecision=6&f=geojson";
export const BOUNDARY_MAX_AGE_MS=7*24*60*60000;
const REFRESH=15*60000, MAX_AGE=35*60000;
export function publishedLgaKey(value){
 return String(value??"").trim().replace(/\s+/g," ").toLocaleUpperCase("en-AU")
  .replace(/\s+COUNCIL$/,"").replace(/\s+ABORIGINAL SHIRE$/,"")
  .replace(/\s+(REGIONAL|CITY|SHIRE|TOWN)$/,"").replace(/[^A-Z0-9]/g,"");
}
const point=p=>Array.isArray(p)&&p.length>=2&&Number.isFinite(p[0])&&Number.isFinite(p[1])&&Math.abs(p[0])<=180&&Math.abs(p[1])<=90;
function polygons(geometry){
 const parts=geometry?.type==="Polygon"?[geometry.coordinates]:geometry?.type==="MultiPolygon"?geometry.coordinates:[];
 return Array.isArray(parts)?parts.filter(poly=>Array.isArray(poly)&&poly.length&&poly.every(r=>Array.isArray(r)&&r.length>=4&&r.every(point))):[];
}
function bbox(poly){
 const b=[Infinity,Infinity,-Infinity,-Infinity];
 for(const ring of poly)for(const [x,y] of ring){b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y);b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y);}
 return b;
}
const inBox=([x,y],b)=>x>=b[0]-1e-10&&x<=b[2]+1e-10&&y>=b[1]-1e-10&&y<=b[3]+1e-10;
// 0 outside, 1 inside, 2 on boundary. Holes excluded, shared edges resolved
// deterministically by government LGA code rather than double counting.
function inRing([x,y],ring){
 let inside=false;
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [a,b]=ring[j],[c,d]=ring[i];
  if((a!==c||b!==d)&&Math.abs((x-a)*(d-b)-(y-b)*(c-a))<=1e-10&&
    x>=Math.min(a,c)-1e-10&&x<=Math.max(a,c)+1e-10&&y>=Math.min(b,d)-1e-10&&y<=Math.max(b,d)+1e-10)return 2;
  if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside;
 }
 return inside?1:0;
}
function inPolygon(p,rings){
 if(!inRing(p,rings[0]))return false;
 return !rings.slice(1).some(r=>inRing(p,r)===1);
}
export function compileQldLgaBoundaries(data,{expected=78}={}){
 if(data?.type!=="FeatureCollection"||data.features?.length!==expected)throw Error("Incomplete Queensland Government LGA boundary register");
 const names=new Set(),codes=new Set(),result=[];
 for(const f of data.features){
  const name=String(f.properties?.lga??"").trim(),code=String(f.properties?.lga_code??"").trim(),key=publishedLgaKey(name);
  const parts=polygons(f.geometry);
  if(!key||!code||names.has(key)||codes.has(code)||!parts.length||parts.length!==(f.geometry.type==="Polygon"?1:f.geometry.coordinates.length))throw Error("Invalid Queensland LGA geometry or duplicate code");
  names.add(key);codes.add(code);
  result.push({key,name,code,parts:parts.map(rings=>({rings,box:bbox(rings)}))});
 }
 return result.sort((a,b)=>a.code.localeCompare(b.code,"en-AU"));
}
function atPoint(p,boundaries){
 if(!point(p))return null;
 return boundaries.find(b=>b.parts.some(part=>inBox(p,part.box)&&inPolygon(p,part.rings)))??null;
}
// Area-weighted centroid with holes subtracted, independent of winding.
// Shift coordinates to a local origin to avoid cancellation of tiny areas.
function ringCentroid(r){
 const [ox,oy]=r[0];let area=0,x=0,y=0;
 for(let i=0,j=r.length-1;i<r.length;j=i++){
  const a=r[j][0]-ox,b=r[j][1]-oy,c=r[i][0]-ox,d=r[i][1]-oy,k=a*d-c*b;
  area+=k;x+=(a+c)*k;y+=(b+d)*k;
 }
 if(Math.abs(area)<1e-16)return null;
 return {area:Math.abs(area)/2,point:[ox+x/(3*area),oy+y/(3*area)]};
}
function weighted(points){
 let a=0,x=0,y=0;
 for(const p of points){if(!p)continue;a+=p.area;x+=p.area*p.point[0];y+=p.area*p.point[1];}
 return a>1e-16?{area:a,point:[x/a,y/a]}:null;
}
function polygonCentroid(poly){return weighted(poly.map((r,i)=>{const c=ringCentroid(r);return c&&{...c,area:c.area*(i?-1:1)};}));}
export function allocateOutageGeometry(geometry,boundaries){
 if(geometry?.type==="Point")return atPoint(geometry.coordinates,boundaries);
 const parts=polygons(geometry),centroids=parts.map(polygonCentroid),center=weighted(centroids)?.point;
 if(!center)return null;
 const primary=parts.some(poly=>inPolygon(center,poly))?atPoint(center,boundaries):null;
 if(primary)return primary;
 // Offshore/concave centroid: choose a matching real footprint point nearest
 // the overall centroid. Never assign to an unrelated nearest council.
 let best=null,dist=Infinity;
 for(let i=0;i<parts.length;i++){
  for(const p of [centroids[i]?.point,...parts[i][0]]){
   if(!point(p)||!inPolygon(p,parts[i]))continue;
   const match=atPoint(p,boundaries);if(!match)continue;
   const d=(p[0]-center[0])**2+(p[1]-center[1])**2;
   if(d<dist||(d===dist&&match.code<best?.code)){best=match;dist=d;}
  }
 }
 return best;
}
export async function loadQldLgaBoundaries({fetchImpl=globalThis.fetch}={}){
 let cache=null;
 try{cache=await globalThis.caches?.open("qscope-official-lga-boundaries-v1");}catch{}
 if(cache)try{
  const prior=await cache.match(QLD_LGA_BOUNDARY_URL);
  if(prior&&Date.now()-Number(prior.headers.get("x-qscope-checked"))<BOUNDARY_MAX_AGE_MS)return compileQldLgaBoundaries(await prior.json());
 }catch{}
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),20000);
 try{
  const res=await fetchImpl(QLD_LGA_BOUNDARY_URL,{signal:controller.signal,headers:{Accept:"application/geo+json, application/json"}});
  if(!res.ok)throw Error("Government LGA boundaries HTTP "+res.status);
  const data=await res.json(),compiled=compileQldLgaBoundaries(data);
  if(cache)try{await cache.put(QLD_LGA_BOUNDARY_URL,new Response(JSON.stringify(data),{headers:{"content-type":"application/json","x-qscope-checked":String(Date.now())}}));}catch{}
  return compiled;
 }finally{clearTimeout(timer);}
}
const validCount=raw=>raw!==null&&raw!==undefined&&String(raw).trim()!==""&&Number.isSafeInteger(Number(raw))&&Number(raw)>=0;
export function buildIndependentPowerLgaRanking(result,boundaries,{checkedAt=Date.now()}={}){
 const byLga=new Map(),byEventLga=new Map(),eventAssignments=new Map(),rankingParts=new Map(),errors={};
 const snapshotUtc=new Date(checkedAt).toISOString();
 for(const name of QUEENSLAND_POWER_PROVIDERS){
  if(!result.providers?.includes(name)){errors[name]="Provider unavailable";continue;}
  rankingParts.set(name,{name,sourceUpdatedUtc:snapshotUtc,geographic:true,partial:(result.failedProviders??[]).some(f=>String(f.provider)===name||String(f.provider).startsWith(name+" ")),unallocated:0,unknownCounts:0,unresolved:0,customers:0,assigned:0,events:0});
 }
 const seen=new Set();
 for(const feature of result.reportFeatures??[]){
  const p=feature.properties??{},part=rankingParts.get(p.STORMTRACKER_PROVIDER);
  if(!part||String(p.TYPE).trim().toUpperCase()!=="UNPLANNED")continue;
  const rawId=String(p.EVENT_ID??"").trim(),id=part.name+":"+rawId;
  if(rawId&&seen.has(id))continue;
  if(rawId)seen.add(id);
  part.events++;
  if(!validCount(p.CUSTOMERS_AFFECTED)){part.unknownCounts++;part.unresolved++;part.partial=true;continue;}
  const count=Number(p.CUSTOMERS_AFFECTED);part.customers+=count;
  const council=rawId?allocateOutageGeometry(feature.geometry,boundaries):null;
  if(!council){part.unallocated+=count;part.unresolved++;part.partial=true;continue;}
  part.assigned+=count;eventAssignments.set(id,council);
  if(!byLga.has(council.key))byLga.set(council.key,{name:council.name,customers:0,providers:new Map(),events:new Set(),basis:"geographic"});
  const row=byLga.get(council.key);
  row.customers+=count;row.providers.set(part.name,(row.providers.get(part.name)??0)+count);row.events.add(id);
  byEventLga.set(id+"|"+council.key,count);
 }
 const parts=[...rankingParts.values()],sum=key=>parts.reduce((a,p)=>a+p[key],0);
 for(const part of parts)if(part.assigned+part.unallocated!==part.customers)throw Error("LGA allocation reconciliation failed");
 if(!parts.length)throw Error("Neither provider is available");
 return {independent:true,geographic:true,snapshotUtc,byLga,byEventLga,eventAssignments,rankingParts,verifiedProviders:new Map(),errors,
  unallocated:sum("unallocated"),unresolved:sum("unresolved"),unknownCounts:sum("unknownCounts"),rankingComplete:parts.length===2&&parts.every(p=>!p.partial)};
}
export function createIndependentPowerLgaStore({load=loadPowerOutages,loadBoundaries=loadQldLgaBoundaries,now=()=>Date.now()}={}){
 let snapshot=null,message="Checking location-based LGA counts…",pending=null,boundaryPromise=null,boundaryAt=0,attemptAt=-Infinity,generation=0,latest=0;
 function read(){
  if(!snapshot||now()-Date.parse(snapshot.snapshotUtc)>MAX_AGE||Date.parse(snapshot.snapshotUtc)>now()+120000)return {snapshot:null,message:snapshot?"LGA data expired":message};
  return {snapshot,message};
 }
 function boundaries(){
  if(boundaryPromise&&now()-boundaryAt<BOUNDARY_MAX_AGE_MS)return boundaryPromise;
  boundaryAt=now();
  boundaryPromise=Promise.resolve().then(loadBoundaries).catch(e=>{boundaryPromise=null;throw e;});
  return boundaryPromise;
 }
 function fail(error){generation++;message="Provider or LGA data unavailable: "+String(error?.message??error).slice(0,100);return read();}
 async function update(result,{checkedAt=now()}={}){
  if(checkedAt<latest)return read();
  latest=checkedAt;attemptAt=Math.max(attemptAt,checkedAt);
  const run=++generation;
  try{
   const b=result.reportFeatures?.length?await boundaries():[];
   const next=buildIndependentPowerLgaRanking(result,b,{checkedAt});
   if(run===generation){snapshot=next;message="Location-based LGA counts";}
  }catch(e){if(run===generation)fail(e);}
  return read();
 }
 function refresh(){
  if(pending)return pending;
  if(now()-attemptAt<REFRESH)return Promise.resolve(read());
  attemptAt=now();
  const run=generation;
  pending=Promise.resolve().then(()=>load()).then(result=>run===generation?update(result,{checkedAt:now()}):read(),e=>run===generation?fail(e):read()).finally(()=>{pending=null;});
  return pending;
 }
 return {read,update,refresh,fail};
}
export const sharedIndependentPowerLga=createIndependentPowerLgaStore();
