import {mappedLdmgNames} from "./qscope-ldmg-identity-v1.js?v=20261228-verified-identity-v1";
import {createUnifiedBoMWarningTerrainPolygons,warningContainsPoint} from "./bom-warning-terrain-imagery-v1.js?v=20261102-unified-terrain-warning-polygon-v1";
import {formatAgencyTimestamp} from "./agency-source-time-v1.js?v=20261027-agency-panels-v1";
import {QLD_WARNING_PRODUCTS} from "./bom-qld-warning-product-catalogue-v1.js?v=20261102-idq-source-isolation-v1";
const SOURCE="https://stormtracker-bom-relay.stormtracker-bom-relay.workers.dev/bom-official-warning-polygons";
const SCHEMA="StormTrackerOfficialBoMWarningPolygonsV1",INTERVAL_MS=15*60*1000;
const EDITION_SOURCE="https://stormtracker-bom-relay.stormtracker-bom-relay.workers.dev/bom-official-warning-editions";
export const WARNING_EDITION_SCHEMA="QScopeBoMWarningEditionsV1";
export const WARNING_EDITION_POLL_MS=60*1000;
export const WARNING_ACTIVE_FULL_BACKSTOP_MS=5*60*1000;
export const WARNING_EDITION_RETRY_MS=2*60*1000;
export const PRODUCT_FILTERS=Object.freeze(["all","IDQ21035","IDQ21033","IDQ21037","IDQ21038"]);
export function filterOfficialWarnings(warnings,productCode="all"){
 if(!PRODUCT_FILTERS.includes(productCode))return [];
 return (Array.isArray(warnings)?warnings:[]).filter(w=>
   productCode==="all"||w?.productCode===productCode);
}
// The selected warning bulletin AND its original BoM polygon product must
// agree. A detailed IDQ65650 feature must never masquerade as IDQ21033's
// regional IDQ65654 geometry, even if a relay labels it incorrectly.
// Original CAP geometry provides a validated polygonProductCodes list and no
// separate WFS sourceProduct; original GIS2Web features carry both.
export function isSourceMatchedOfficialWarningPolygon(warning){
 const expected=QLD_WARNING_PRODUCTS[warning?.productCode]?.polygonAxfs;
 const listed=warning?.polygonProductCodes;
 if(!expected||!Array.isArray(listed)||listed.length!==expected.length||
    !listed.every(code=>expected.includes(code)))return false;
 return warning.sourceProduct==null||expected.includes(warning.sourceProduct);
}
export function sourceQualifiedOfficialWarnings(warnings,productCode="all"){
 return filterOfficialWarnings(warnings,productCode)
  .filter(isSourceMatchedOfficialWarningPolygon);
}
// Source-exact polygon overlap for shared display, never to reassign the
// IDQ65654 regional warning to IDQ21035 or fabricate new warning geometry.
// Includes edge-only ("bee's-dick") contact and containment; respects holes.
// Bounding boxes avoid expensive edge comparisons between distant polygons.
const polygonParts=g=>g?.type==="Polygon"?[g.coordinates]:
 g?.type==="MultiPolygon"?g.coordinates:[];
const validRing=ring=>Array.isArray(ring)&&ring.length>=3&&
 ring.every(p=>Array.isArray(p)&&Number.isFinite(p[0])&&Number.isFinite(p[1]));
const outerBounds=geometry=>{
 const polygons=polygonParts(geometry);
 if(!polygons.length||polygons.some(p=>!validRing(p?.[0])))return null;
 let w=Infinity,e=-Infinity,s=Infinity,n=-Infinity;
 for(const poly of polygons)for(const [lon,lat] of poly[0]){
  w=Math.min(w,lon);e=Math.max(e,lon);
  s=Math.min(s,lat);n=Math.max(n,lat);
 }
 return {w,e,s,n};
};
const boundsMeet=(a,b)=>a&&b&&a.w<=b.e&&b.w<=a.e&&a.s<=b.n&&b.s<=a.n;
const segCross=(a,b,c,d)=>{
 const min=Math.min,max=Math.max;
 if(max(a[0],b[0])<min(c[0],d[0])||max(c[0],d[0])<min(a[0],b[0])||
    max(a[1],b[1])<min(c[1],d[1])||max(c[1],d[1])<min(a[1],b[1]))
    return false;
 const orient=(p,q,r)=>(q[0]-p[0])*(r[1]-p[1])-
  (q[1]-p[1])*(r[0]-p[0]);
 const u=orient(a,b,c),v=orient(a,b,d),
       x=orient(c,d,a),y=orient(c,d,b);
 const eps=1e-12;
 return ((u<=eps&&v>=-eps)||(v<=eps&&u>=-eps))&&
        ((x<=eps&&y>=-eps)||(y<=eps&&x>=-eps));
};
export function officialBoMWarningAreasOverlap(first,second){
 const a=first?.geometry??first,b=second?.geometry??second;
 if(!boundsMeet(outerBounds(a),outerBounds(b)))return false;
 const aa=polygonParts(a),bb=polygonParts(b);
 // Outer-ring containment is sufficient when boundaries do not cross.
 // Source polygon holes must not count as threatened interior space.
 for(const part of aa)if(warningContainsPoint(b,...part[0][0]))return true;
 for(const part of bb)if(warningContainsPoint(a,...part[0][0]))return true;
 const ringsA=aa.flatMap(part=>part),ringsB=bb.flatMap(part=>part);
 for(const ar of ringsA)for(let i=0;i<ar.length-1;i++){
  for(const br of ringsB)for(let j=0;j<br.length-1;j++)
   if(segCross(ar[i],ar[i+1],br[j],br[j+1]))return true;
 }
 return false;
}
// Map display may include verified overlapping regional context while a
// detailed warning is selected. Source attribution and per-product counts
// never change; a shared original geometry is drawn just once.
// 'All' combines source-exact warning areas with genuine IDQ65652 cells.
export function selectVisibleOfficialBoMGeometry(warnings,stormCells,selected="all"){
 const own=sourceQualifiedOfficialWarnings(warnings,selected);
 const shared=selected==="IDQ21035"&&own.length?
  sourceQualifiedOfficialWarnings(warnings,"IDQ21033").filter(region=>
   own.some(detail=>officialBoMWarningAreasOverlap(region,detail))):[];
 // Put regional context behind the detailed footprint. Deduplicate identical
 // source polygons for drawing only: reports still count each real product.
 const areas=[],drawn=new Set();
 const detailedShapes=new Set(own.map(w=>JSON.stringify(w.geometry)));
 for(const item of [...shared.filter(w=>!detailedShapes.has(JSON.stringify(w.geometry))),...own]){
  const key=JSON.stringify(item.geometry);
  if(drawn.has(key))continue;
  drawn.add(key);areas.push(item);
 }
 const cells=(selected==="all"||selected==="IDQ21035"?
  (Array.isArray(stormCells)?stormCells:[]):[]).filter(cell=>
   cell?.official===true&&cell.productCode==="IDQ21035"&&
   cell.sourceProduct==="IDQ65652"&&cell.type==="severe-thunderstorm-cell");
 return [...areas,...cells];
}
export function warningProductAffectedGroups(warnings,productCode="all"){
 const visible=filterOfficialWarnings(warnings,productCode);
 const ldmgs=new Set(),ddmgs=new Set();
 let ldmgComplete=true,ddmgComplete=true;
 for(const w of visible){
  if(w.ldmgStatus!=="verified")ldmgComplete=false;
  if(w.ddmgStatus!=="verified")ddmgComplete=false;
  for(const name of mappedLdmgNames(w.ldmgs??w.lgas??[]))if(String(name).trim())ldmgs.add(String(name).trim());
  for(const name of w.ddmgs??[])if(String(name).trim())ddmgs.add(String(name).trim());
 }
 return {count:visible.length,ldmgs:[...ldmgs].sort((a,b)=>a.localeCompare(b,"en-AU")),
  ddmgs:[...ddmgs].sort((a,b)=>a.localeCompare(b,"en-AU")),
  ldmgComplete,ddmgComplete};
}
// Exact source geometry envelope for the optional "Locate" action.
// This NEVER creates a warning polygon or guesses an affected district.
export function insertOfficialWarningImageryAboveBasemap(layers,layer,getRadarLayer=()=>null){
 // ADD to top rather than index 1: opaque DEA and local satellite occupy
 // indices 1-3, so an index-1 warning can NEVER be seen.
 layers.add(layer);
 const radar=getRadarLayer?.();
 if(radar&&layers.indexOf(radar)>=0)layers.raiseToTop(radar);
 return layer;
}
export function officialWarningBounds(warnings){
 let west=Infinity,east=-Infinity,south=Infinity,north=-Infinity,points=0;
 for(const warning of warnings??[]){
  const g=warning?.geometry;
  const polygons=g?.type==="Polygon"?[g.coordinates]:
    g?.type==="MultiPolygon"?g.coordinates:[];
  for(const poly of polygons)for(const ring of poly??[])for(const p of ring??[]){
   const lon=p?.[0],lat=p?.[1];
   if(!Number.isFinite(lon)||!Number.isFinite(lat)||
      lon<136||lon>155||lat< -38||lat> -9)continue;
   west=Math.min(west,lon);east=Math.max(east,lon);
   south=Math.min(south,lat);north=Math.max(north,lat);points++;
  }
 }
 if(points<3||!(east>west&&north>south))return null;
 return {west,east,south,north};
}
// Fits only the verified, source-published polygon envelope using the
// accepted stateful map camera (not Cesium flyTo, which camera watchdog undoes).
export function officialWarningCameraTarget(bounds,{width=430,height=700,fovy=Math.PI/3}={}){
 if(!bounds||!Number.isFinite(bounds.west)||!Number.isFinite(bounds.east)||
  !Number.isFinite(bounds.south)||!Number.isFinite(bounds.north)||
  bounds.east<=bounds.west||bounds.north<=bounds.south)return null;
 const latitude=(bounds.south+bounds.north)/2;
 const longitude=(bounds.west+bounds.east)/2;
 const latMetres=(bounds.north-bounds.south)*111195;
 const lonMetres=(bounds.east-bounds.west)*111195*Math.cos(latitude*Math.PI/180);
 const vertical=Math.min(Math.max(Number(fovy)||Math.PI/3,.35),1.8);
 const aspect=Math.min(5,Math.max(.25,(Number(width)||430)/(Number(height)||700)));
 const horizontal=2*Math.atan(Math.tan(vertical/2)*aspect);
 const needed=Math.max(latMetres/(2*Math.tan(vertical/2)),lonMetres/(2*Math.tan(horizontal/2)));
 return {
  longitude,latitude,targetHeight:0,
  range:Math.max(20000,Math.min(4900000,needed*1.45+25000)),
  heading:0,pitch:-Math.PI/2+.01
 };
}
export function officialWarningAtPoint(warnings,longitude,latitude){
 if(!Number.isFinite(longitude)||!Number.isFinite(latitude))return null;
 return (warnings??[]).findLast(w=>warningContainsPoint(w.geometry,longitude,latitude))??null;
}
const WARNING_CODES=Object.freeze(["IDQ21035","IDQ21033","IDQ21037","IDQ21038"]);
// Preserve the operator-approved NORMAL 15-minute warning polling. Only a
// verified *active* warning with temporarily unavailable genuine GIS geometry
// gets a bounded short recovery sequence until the source catches up.
export const WARNING_GEOMETRY_RECOVERY_MS=2*60*1000;
export const WARNING_GEOMETRY_RECOVERY_MAX=9;
export function missingActiveBoMWarningGeometry(products={},warnings=[]){
 const real=Array.isArray(warnings)?warnings:[];
 return WARNING_CODES.filter(code=>{
  const status=products?.[code]?.status;
  return products?.[code]?.geometryUpdatePending===true||status==="geometry-unavailable"||status==="listed-active"||
   (status==="active"&&!real.some(w=>w?.productCode===code));
 });
}
export function officialWarningRefreshInterval({
 products={},warnings=[],recoveryPolls=0,temporaryFailures=0
}={}){
 if(missingActiveBoMWarningGeometry(products,warnings).length&&
    recoveryPolls<WARNING_GEOMETRY_RECOVERY_MAX)
   return WARNING_GEOMETRY_RECOVERY_MS;
 // A temporary network failure gets two bounded early retries, never a
 // negative warning result and never unbounded request amplification.
 if(temporaryFailures>0&&temporaryFailures<3)
   return WARNING_GEOMETRY_RECOVERY_MS;
 // The original 15-minute baseline is still correct when warnings are clear.
 // While ACTIVE, a five-minute full verification backs up the small 60-second
 // source-issue watcher and catches CAP-only textual reissues without page reload.
 if(Object.values(products).some(p=>["active","listed-active","geometry-unavailable"]
    .includes(p?.status)))return WARNING_ACTIVE_FULL_BACKSTOP_MS;
 return INTERVAL_MS;
}

const editionSourceIds=(rows,code)=>rows.filter(w=>w.productCode===code&&
 w.sourceProduct!=null).map(w=>String(w.id??"").split(":").at(-1)).sort();
// Compare only independently verified *published* editions. A BoM CAP reissue
// can precede original GIS2Web publication; never pretend missing geometry
// is a published polygon or treat a transient metadata failure as all-clear.
export function hasNewOfficialBoMWarningEdition(signal,products={},warnings=[],cells=[]){
 if(signal?.schema!==WARNING_EDITION_SCHEMA||signal.indexStatus!=="verified"||
    !Array.isArray(signal.activeCodes))return false;
 const active=new Set(signal.activeCodes);
 for(const code of WARNING_CODES){
  const localStatus=products?.[code]?.status??"unavailable";
  const localActive=["active","listed-active","geometry-unavailable"].includes(localStatus);
  if(active.has(code)!==localActive)return true;
  if(!active.has(code))continue;
  const remote=signal.products?.[code];
  if(remote?.status!=="verified")continue;
  // The original BoM bulletin may be reissued before the slower GIS replica
  // publishes new geometry. Trigger the existing full verification when its
  // independently authenticated FTP issue advances; do not claim a new shape.
  const ftpIssue=Date.parse(remote.bulletinIssuedUtc);
  const localBulletin=Date.parse(products?.[code]?.bulletinIssuedUtc);
  if(Number.isFinite(ftpIssue)&&
     (!Number.isFinite(localBulletin)||ftpIssue>localBulletin+1000))return true;
  const localRows=(warnings??[]).filter(w=>w.productCode===code&&w.sourceProduct!=null);
  const localLatest=localRows.length?Math.max(...localRows.map(w=>Date.parse(w.issuedUtc))):0;
  const remoteIssue=Date.parse(remote.issuedUtc);
  if(Number.isFinite(remoteIssue)&&remoteIssue>localLatest+1000)return true;
  if(Number.isFinite(remoteIssue)&&localLatest>remoteIssue+1000)continue;
  if(remote.count!==localRows.length)return true;
  const localIds=editionSourceIds(localRows,code);
  if(remote.sourceIds?.length&&localIds.length===remote.sourceIds.length&&
      JSON.stringify(localIds)!==JSON.stringify(remote.sourceIds))return true;
 }
 const cellSignal=signal.products?.["IDQ21035:cells"];
 if(active.has("IDQ21035")&&cellSignal?.status==="verified"){
  const local=(cells??[]).filter(c=>c.sourceProduct==="IDQ65652");
  const last=local.length?Math.max(...local.map(c=>Date.parse(c.issuedUtc))):0;
  const remote=Date.parse(cellSignal.issuedUtc);
  if(Number.isFinite(remote)&&remote>last+1000)return true;
  if(!Number.isFinite(remote)||remote>=last-1000){
   if(cellSignal.count!==local.length)return true;
   const localIds=local.map(c=>String(c.cellSourceId??"")).sort();
   if(cellSignal.sourceIds?.length&&
      JSON.stringify(localIds)!==JSON.stringify(cellSignal.sourceIds))return true;
  }
 }
 return false;
}
const THUNDERSTORM_CODES=Object.freeze(["IDQ21035","IDQ21033"]);
const warningName=code=>code==="IDQ21035"?"IDQ21035 (Detailed SEQ storms)":
 code==="IDQ21033"?"IDQ21033 (Regional QLD storms)":
 code==="IDQ21037"?"IDQ21037 (Severe Weather 1)":
 code==="IDQ21038"?"IDQ21038 (Severe Weather 2)":code;
const isConfirmedClear=status=>status==="cancelled"||status==="no-active";
// Pure operational-state presentation. A source failure must NEVER be
// translated into "No current warnings"; a confirmed cancellation IS useful
// negative reporting, even when unrelated products have not been verified.
export function describeOfficialBomWarningState({products={},warnings=[],selected="all"}={}){
 const codes=selected==="all"?WARNING_CODES:
   PRODUCT_FILTERS.includes(selected)?[selected]:[];
 const status=code=>products?.[code]?.status??"unavailable";
 const total=filterOfficialWarnings(warnings,selected).length;
 const confirmedActiveStatus=["active","geometry-unavailable","listed-active"];
 const active=codes.filter(code=>confirmedActiveStatus.includes(status(code)));
 const uncertain=codes.filter(code=>!isConfirmedClear(status(code))&&
   !confirmedActiveStatus.includes(status(code)));
 const clear=codes.filter(code=>isConfirmedClear(status(code)));
 const countFor=code=>filterOfficialWarnings(warnings,code).length;
 if(!codes.length)return {message:"Warning product unavailable",kind:"warning"};
 if(active.length){
  const parts=active.map(code=>{
   const count=countFor(code);
   const hazards=products?.[code]?.hazardAssessment?.highEnd??[];
   const compact=hazards.length?" · HIGH-END: "+hazards.slice(0,2).join(" + ")+
    (hazards.length>2?" +"+(hazards.length-2):""):"";
   // Regional IDQ21033 has only a warning AREA, not individually tracked cells.
   const spatial=status(code)==="listed-active"?
     " — current in BoM listing; polygon awaiting verification":
     status(code)==="geometry-unavailable"||!count?
     " — active; awaiting updated BoM polygon":
     products?.[code]?.geometryUpdatePending?
     " — active ("+count+" last published polygon"+(count===1?"":"s")+"; update pending)":
     " — active ("+count+" polygon"+(count===1?"":"s")+")";
   return warningName(code)+spatial+compact;
  });
  const message="Active BoM warnings: "+parts.join(" · ")+
    (selected==="all"&&clear.length?
     " · "+clear.map(code=>code+": none current").join(" · "):"")+
    (uncertain.length?" · Other products not verified":"");
  return {message,kind:uncertain.length||
    active.some(code=>products?.[code]?.geometryUpdatePending||["geometry-unavailable","listed-active"].includes(status(code))||!countFor(code))?"warning":"normal"};
 }
 if(selected!=="all"&&clear.length)
  return {message:"No current warnings — "+warningName(selected),kind:"normal"};
 if(selected==="all"&&clear.length===codes.length)
  return {message:"No current warnings",kind:"normal"};
 if(selected==="all"&&THUNDERSTORM_CODES.every(code=>isConfirmedClear(status(code))))
  return {message:"No current thunderstorm warnings (IDQ21033 / IDQ21035)"+
    (uncertain.length?" · Other severe weather not verified":""),kind:uncertain.length?"warning":"normal"};
 if(uncertain.length)
  return {message:selected==="all"?
    "Unable to confirm current BoM warnings — tap refresh to retry":
    warningName(selected)+" — unable to confirm current warnings",kind:"warning"};
 // A reported active status with missing mapped polygons was handled above.
 return {message:"Unable to verify current warnings",kind:"warning"};
}
const $=id=>document.getElementById(id);
const fmt=iso=>iso?formatAgencyTimestamp(iso,"bom-issued"):"Not supplied";
const officialUrl=x=>{
 try{const u=new URL(x);return u.protocol==="https:"&&/(^|\.)bom\.gov\.au$/.test(u.hostname)?u.href:""}
 catch{return ""}
};
export function isVerifiedActiveBomWarning(warning,nowMs=Date.now()){
 return warning?.official===true&&warning.issuer==="Bureau of Meteorology"&&
  ["severe-thunderstorm","severe-weather"].includes(warning.type)&&
  ["Polygon","MultiPolygon"].includes(warning.geometry?.type)&&
  officialUrl(warning.bulletinUrl)&&
  Number.isFinite(Date.parse(warning.issuedUtc))&&
  Number.isFinite(Date.parse(warning.expiresUtc))&&
  Date.parse(warning.issuedUtc)<=nowMs&&Date.parse(warning.expiresUtc)>nowMs;
}
const textRow=(node,label,value)=>{
 const s=String(value??"").trim();
 if(!s)return;
 const k=document.createElement("dt"),v=document.createElement("dd");
 k.textContent=label;v.textContent=s;node.append(k,v);
};
export function initialiseOfficialBomWarningPolygons({viewer,CesiumRef=globalThis.Cesium,
 fetchImpl=globalThis.fetch,now=()=>Date.now(),getRadarLayer=()=>null,cameraController=null}={}){
 const toggle=$("showOfficialBomWarnings"),state=$("officialBomWarningsStatus"),
   panel=$("officialBomWarningInfo"),content=$("officialBomWarningInfoRows"),
   title=$("officialBomWarningInfoTitle"),dismiss=$("closeOfficialBomWarningInfo"),
   refreshBtn=$("refreshOfficialBomWarnings"),locateBtn=$("locateOfficialBomWarnings"),filter=$("officialBomWarningProduct"),
   reportButton=$("openOfficialBomWarningGroups"),reportDialog=$("officialBomWarningGroupsReport"),
   reportClose=$("closeOfficialBomWarningGroupsReport"),reportBody=$("officialBomWarningGroupsBody");
 if(!viewer||!CesiumRef||![toggle,state,panel,content,title,dismiss,refreshBtn,locateBtn,filter,reportButton,reportDialog,reportClose,reportBody].every(Boolean))
  return {destroy(){}};
 let warnings=[],stormCells=[],stormCellSourceStatus="unavailable",warningPolygons=null,lastAttemptAt=0,pending=null,timer=null,activeId="",destroyed=false,sourceStatus="unavailable",productStatuses={};
 let geometryRecoveryPolls=0,geometryRecoverySignature="",temporaryFailures=0;
 let editionPending=null,lastEditionCheckAt=0,lastEditionTriggerAt=0,lastEditionTriggerKey="";
 const currentRefreshMs=()=>officialWarningRefreshInterval({
   products:productStatuses,warnings,recoveryPolls:geometryRecoveryPolls,
   temporaryFailures
 });
 const recordRecoveryState=()=>{
  const missing=missingActiveBoMWarningGeometry(productStatuses,warnings);
  const signature=missing.map(code=>code+":"+
   (productStatuses[code]?.issuedUtc??"current-index")).join("|");
  if(!signature){geometryRecoverySignature="";geometryRecoveryPolls=0;return;}
  if(signature!==geometryRecoverySignature){
   geometryRecoverySignature=signature;geometryRecoveryPolls=0;
  }else geometryRecoveryPolls=Math.min(WARNING_GEOMETRY_RECOVERY_MAX,
   geometryRecoveryPolls+1);
 };
 const canvas=viewer.scene.canvas;
 const report=(message,kind="normal")=>{
  state.textContent=message;state.dataset.kind=kind;
 };
 function showProductStatus(){
  locateBtn.hidden=!toggle.checked||!officialWarningBounds(
   selectVisibleOfficialBoMGeometry(warnings,stormCells,filter.value));
  if(!toggle.checked){report("BoM warning polygons off");return;}
  const result=describeOfficialBomWarningState({
    products:productStatuses,warnings,selected:filter.value
  });
  const sharedRegional=filter.value==="IDQ21035"&&
   selectVisibleOfficialBoMGeometry(warnings,stormCells,filter.value)
    .some(w=>w.productCode==="IDQ21033");
  report(result.message+(sharedRegional?
    " · IDQ21033 overlapping regional area also displayed":""),result.kind);
 }
 const discard=()=>{
  if(warningPolygons){
   viewer.scene.groundPrimitives.remove(warningPolygons);
   warningPolygons=null;
  }
  viewer.scene.requestRender();
 };
 function display(){
  discard();
  const visible=selectVisibleOfficialBoMGeometry(warnings,stormCells,filter.value);
  if(!toggle.checked||!visible.length)return;
  // ONE logical and render-lifecycle object per original BoM polygon:
  // translucent terrain fill + precisely coincident 2px on-ground outline,
  // with source-qualified VD labels bundled inside the same object. No
  // independently controlled fill imagery or disjoint boundary layer.
  warningPolygons=createUnifiedBoMWarningTerrainPolygons(CesiumRef,visible);
  if(warningPolygons)viewer.scene.groundPrimitives.add(warningPolygons);
  viewer.scene.requestRender();
 }
 function openInfo(warning){
  if(!warning){panel.hidden=true;activeId="";return;}
  activeId=warning.id;
  title.textContent=warning.headline||warning.event;
  content.replaceChildren();
  textRow(content,"Official warning",warning.event);
  textRow(content,"BoM product",warning.productCode||"Not verified");
  textRow(content,"Product",warning.productType==="detailed"?
   "Detailed SEQ thunderstorm (IDQ21035)":warning.productType==="regional"?
   "Regional QLD thunderstorm (IDQ21033)":"BoM severe weather");
  textRow(content,"Polygon issued",fmt(warning.issuedUtc));
  if(warning.geometryUpdatePending){
   textRow(content,"Geometry status","Last published, still valid GIS outline — updated bulletin polygon pending");
   textRow(content,"Latest bulletin issued",fmt(warning.latestBulletinIssuedUtc));
  }
  textRow(content,"Expires",fmt(warning.expiresUtc));
  textRow(content,"Severity / certainty",[warning.severity,warning.certainty].filter(Boolean).join(" · "));
  textRow(content,"Warning area",warning.areaDescription);
  if(warning.hazardAssessment?.highEnd?.length)
   textRow(content,"HIGH-END hazards named in BoM warning",
    warning.hazardAssessment.highEnd.join(" · ")+(warning.productCode==="IDQ21033"?
     " — regional warning area; individual cells are not identified":""));
  textRow(content,"BoM warning details",warning.description);
  textRow(content,"Safety advice",warning.instruction);
  const mappedLdmgs=mappedLdmgNames(warning.ldmgs??warning.lgas??[]);
  textRow(content,"Affected LDMGs",warning.ldmgStatus==="verified"?
   mappedLdmgs.length?mappedLdmgs.join(" · "):
    "None intersect the published polygon":
   "Official boundary verification unavailable — not an all-clear");
  textRow(content,"Affected Queensland LGAs",warning.lgaStatus==="verified"?
   warning.lgas.length?warning.lgas.join(" · "):"None intersect the published polygon":
   "Official boundary verification unavailable — not an all-clear");
  textRow(content,"Affected disaster districts (DDMGs)",warning.ddmgStatus==="verified"?
   warning.ddmgs.length?warning.ddmgs.join(" · "):"None intersect the published polygon":
   "Official boundary verification unavailable — not an all-clear");
  textRow(content,"Intersection rule","Every genuine intersecting LGA and DDMG, regardless of overlap size; verified LGA-to-LDMG identity mapping only.");
  const link=document.createElement("a");
  link.href=officialUrl(warning.bulletinUrl);
  link.textContent="Read official BoM warning";link.target="_blank";link.rel="noopener noreferrer";
  content.append(link);
  panel.hidden=false;
 }
 function trimExpired(){
  const valid=warnings.filter(w=>isVerifiedActiveBomWarning(w,now()));
  const liveCells=stormCells.filter(c=>c?.official===true&&
   c.sourceProduct==="IDQ65652"&&c.productCode==="IDQ21035"&&
   Date.parse(c.expiresUtc)>now());
  if(valid.length!==warnings.length||liveCells.length!==stormCells.length){
   stormCells=liveCells;
   warnings=valid;display();renderGroupsReport();
   if(activeId&&!warnings.some(w=>w.id===activeId))openInfo(null);
   // Expiry is a source-published fact, not an inconclusive network check.
   for(const [code,p] of Object.entries(productStatuses)){
    if(p?.status==="active"&&p.expiresUtc&&Date.parse(p.expiresUtc)<=now())
      productStatuses[code]={...p,status:"no-active",count:0};
   }
   showProductStatus();
  }
 }
 async function refresh({force=false}={}){
  if(!toggle.checked||destroyed)return;
  if(pending)return pending;
  if(!force&&lastAttemptAt&&now()-lastAttemptAt<currentRefreshMs()){
   trimExpired();return;
  }
  report("Checking latest BoM warning polygons (up to 27 seconds)…","loading");
  lastAttemptAt=now(); // Respect 15-minute cadence after timeouts as well.
  pending=(async()=>{
   try{
    const retrieve=async()=>{
     const url=force?SOURCE+"?force=1":SOURCE;
     const res=await fetchImpl(url,{cache:"no-store",signal:AbortSignal.timeout(27000)});
     if(!res.ok)throw Error("Official warning transport HTTP "+res.status);
     return res.json();
    };
    let data;
    try{data=await retrieve();}
    catch(firstError){
     // iOS Safari can transiently return "Load failed" on mobile networks.
     // Retry once, without changing the 15-minute automatic cadence.
     // An already-expired 27-second request is not transient: repeating a
     // whole relay source crawl adds another 27-second apparent freeze.
     // Retry only Safari's intermittent immediate transport failures.
     if(!/load failed|failed to fetch|network/i.test(String(
       firstError?.message??firstError)))throw firstError;
     data=await retrieve();
    }
    if(data?.schema!==SCHEMA||!Array.isArray(data.warnings)||
      !["active","no-verified-current-polygons","partial-source-unavailable"].includes(data.status))
      throw Error(data?.message||"Official CAP source unavailable");
    warnings=data.warnings.filter(w=>isVerifiedActiveBomWarning(w,now())&&
      isSourceMatchedOfficialWarningPolygon(w));
    stormCells=(Array.isArray(data.stormCells)?data.stormCells:[]).filter(c=>
      c?.official===true&&c.issuer==="Bureau of Meteorology"&&
      c.productCode==="IDQ21035"&&c.sourceProduct==="IDQ65652"&&
      ["Polygon","MultiPolygon"].includes(c.geometry?.type)&&
      Number.isFinite(Date.parse(c.issuedUtc))&&Date.parse(c.issuedUtc)<=now()&&
      Number.isFinite(Date.parse(c.expiresUtc))&&Date.parse(c.expiresUtc)>now());
    stormCellSourceStatus=data.stormCellSourceStatus??"unavailable";
    sourceStatus=data.status;
    productStatuses=data.products??{};
    temporaryFailures=0;
    recordRecoveryState();
    display();renderGroupsReport();
    if(activeId)openInfo(warnings.find(w=>w.id===activeId)??null);
    showProductStatus();
   }catch(error){
    // Fail closed: no stale polygons linger under radar as current warnings.
    warnings=[];stormCells=[];stormCellSourceStatus="unavailable";sourceStatus="unavailable";productStatuses={};
    temporaryFailures=Math.min(3,temporaryFailures+1);
    locateBtn.hidden=true;display();renderGroupsReport();openInfo(null);
    // An unverified check is NOT a confirmed no-warning report.
    // Keep a neutral operational advisory, rather than an alarming red error.
    report(/timeout|abort/i.test(String(error?.message??error))?
      "BoM polygon check timed out — warning geometry unverified; try again or check BoM":
      "Unable to confirm current BoM warnings — try refresh or check BoM","warning");
   }finally{pending=null;}
  })();
  return pending;
 }

 // A *metadata-only* source-edition check runs while this layer is visible.
 // It does not download geometries, CAP national history or district joins.
 // One successful changed issue forces the established atomic full refresh.
 async function checkWarningEditions(){
  if(destroyed||!toggle.checked||document.hidden||editionPending||pending)return;
  if(lastEditionCheckAt&&now()-lastEditionCheckAt<WARNING_EDITION_POLL_MS)return;
  lastEditionCheckAt=now();
  editionPending=(async()=>{
   try{
    const response=await fetchImpl(EDITION_SOURCE,{
      cache:"no-store",signal:AbortSignal.timeout(14000)
    });
    if(!response.ok)return;
    const signal=await response.json();
    if(!hasNewOfficialBoMWarningEdition(signal,productStatuses,warnings,stormCells))return;
    // If source metadata is ahead of its accompanying CAP issue, retry only
    // every two minutes rather than hammering the entire full source relay.
    const key=JSON.stringify({active:signal.activeCodes,
      products:signal.products});
    if(key===lastEditionTriggerKey&&
       now()-lastEditionTriggerAt<WARNING_EDITION_RETRY_MS)return;
    lastEditionTriggerKey=key;
    lastEditionTriggerAt=now();
    await refresh({force:true});
   }catch{
    // A failed edition probe is unverified, NOT a verified cancellation.
    // Normal full-source polling and the manual refresh remain operational.
   }finally{editionPending=null;}
  })();
  return editionPending;
 }
 const groupLabel=code=>code==="IDQ21035"?
    "IDQ21035 — Detailed SEQ thunderstorms":code==="IDQ21033"?
    "IDQ21033 — Regional QLD thunderstorms":code==="IDQ21037"?
    "IDQ21037 — Queensland Severe Weather Warning 1":code==="IDQ21038"?
    "IDQ21038 — Queensland Severe Weather Warning 2":code;
 function renderGroupsReport(){
  reportBody.replaceChildren();
  if(!reportDialog.open)return;
  // Every monitored official product has its own row, including a VERIFIED
  // no-current result. Never hide a clear product just because its map has
  // zero polygons, and never combine 21037 and 21038 into a generic "other".
  const codes=filter.value==="all"?WARNING_CODES:[filter.value];
  // When the detailed view includes a shared regional warning, also show
  // that original region as a SEPARATE sourced report, never as IDQ21035.
  if(filter.value==="IDQ21035"&&
     selectVisibleOfficialBoMGeometry(warnings,stormCells,filter.value)
      .some(w=>w.productCode==="IDQ21033"))codes.push("IDQ21033");
  for(const code of codes){
   const subset=filterOfficialWarnings(warnings,code);
   const result=warningProductAffectedGroups(subset);
   const productStatus=productStatuses[code]?.status??"unavailable";
   const section=document.createElement("section");
   const heading=document.createElement("h3");heading.textContent=groupLabel(code)+
    (filter.value==="IDQ21035"&&code==="IDQ21033"?
     " — overlapping regional context (independent product)":"");
   section.append(heading);
   const count=document.createElement("p");
   count.textContent=sourceStatus==="unavailable"||productStatus==="unavailable"?
     "Warning verification unavailable — not an all-clear":
     productStatus==="listed-active"?
       "CURRENT warning in official Queensland list — bulletin and original polygon awaiting verification":
     productStatus==="geometry-unavailable"?
       "CURRENT BoM warning — updated source polygon not yet available; LDMG/DDMG intersections cannot be calculated":
     productStatus==="no-active"?
       "No current warnings for this product — confirmed by the BoM current warnings index or latest official notice":
     productStatus==="cancelled"?
       "Cancelled by BoM · 0 active polygons":
       productStatuses[code]?.geometryUpdatePending?
       result.count+" last published, still valid polygon"+(result.count===1?"":"s")+" — updated bulletin geometry pending":
       result.count+" active verified polygon"+(result.count===1?"":"s");
   section.append(count);
   if(productStatuses[code]?.geometryUpdatePending){
    const transition=document.createElement("p");
    transition.textContent="Polygon issued "+fmt(productStatuses[code].geometryIssuedUtc)+
      " · valid until "+fmt(productStatuses[code].geometryExpiresUtc)+
      ". Intersections below refer to the last published geometry, not the revised bulletin footprint.";
    section.append(transition);
   }
   const highEnd=productStatuses[code]?.hazardAssessment?.highEnd??[];
   if(highEnd.length){
    const severity=document.createElement("p");
    severity.textContent="HIGH-END THUNDERSTORM HAZARDS: "+highEnd.join(" · ")+
     (code==="IDQ21033"?" — warning-area language only, no identified individual storm cells":"");
    section.append(severity);
   }
   if(code==="IDQ21035"){
    const cellLine=document.createElement("p");
    const vds=stormCells.filter(c=>c.veryDangerous===true);
    cellLine.textContent=stormCellSourceStatus==="source-verified"?
      stormCells.length+" original BoM storm-location feature(s) (IDQ65652); "+
       vds.length+" explicitly tagged VERY DANGEROUS by the cell source":
      "Individual BoM storm-cell locations (IDQ65652) not verified in this feed — "+
       "the IDQ65650 threat area is NOT a cell track";
    section.append(cellLine);
   }
   const official=productStatuses[code];
   if(official?.headline){
    const text=document.createElement("section");
    text.className="official-bom-source-details";
    const h=document.createElement("h4");h.textContent="Verified BoM warning bulletin";
    text.append(h);
    const issued=document.createElement("p");
    issued.textContent="Issued "+fmt(official.issuedUtc)+
      (official.expiresUtc?" · Expires "+fmt(official.expiresUtc):"");
    text.append(issued);
    if(code==="IDQ21035"&&/\bvery\s+dangerous\b/i.test(
       [official.headline,official.description,official.instruction].join(" ")) ){
     const caution=document.createElement("p");
     caution.textContent="BoM bulletin mentions a VERY DANGEROUS thunderstorm. "+
      "This bulletin text alone does not identify which individual cell is affected. "+
      "Only an explicit IDQ65652 cell-source designation will appear as an on-map callout.";
     text.append(caution);
    }
    for(const body of [official.headline,official.description,official.instruction]){
     if(!String(body??"").trim())continue;
     const p=document.createElement("p");p.textContent=body;
     text.append(p);
    }
    const link=officialUrl(official.bulletinUrl);
    if(link){
     const a=document.createElement("a");
     a.href=link;a.target="_blank";a.rel="noopener noreferrer";
     a.textContent="Open this official BoM warning";
     text.append(a);
    }
    section.append(text);
   }
   for(const [label,items,complete] of [
     ["LDMGs — local council disaster-management groups",result.ldmgs,result.ldmgComplete],
     ["DDMGs — district disaster-management groups",result.ddmgs,result.ddmgComplete]]){
    const title=document.createElement("h4");title.textContent=label;
    section.append(title);
    const info=document.createElement("p");
    info.textContent=productStatus==="geometry-unavailable"||productStatus==="listed-active"?
      "Current warning awaiting genuine polygon — affected LDMG/DDMG boundaries not yet available":
      productStatus==="no-active"||productStatus==="cancelled"?
      "No affected groups to list — no current warning in this product":
      !complete?"Boundary verification incomplete — affected groups may be missing":
      productStatuses[code]?.geometryUpdatePending&&result.count?"Last published polygon intersections only — revised footprint pending":
      !result.count?"No currently verified polygon in this product":
      !items.length?"No intersecting Queensland groups reported":"";
    section.append(info);
    if(items.length){
     const list=document.createElement("ul");
     for(const name of items){
      const li=document.createElement("li");li.textContent=name;list.append(li);
     }
     section.append(list);
    }
   }
   reportBody.append(section);
  }
 }
 const onProductChange=()=>{
  display();renderGroupsReport();showProductStatus();
  if(activeId){
   const match=filterOfficialWarnings(warnings,filter.value).find(w=>w.id===activeId);
   openInfo(match??null);
  }
 };
 const openGroups=()=>{
  if(!reportDialog.open)reportDialog.showModal();
  renderGroupsReport();
 };
 const closeGroups=()=>reportDialog.close();
 const onToggle=()=>{
  if(!toggle.checked){warnings=[];stormCells=[];stormCellSourceStatus="unavailable";productStatuses={};sourceStatus="unavailable";
   geometryRecoveryPolls=0;geometryRecoverySignature="";temporaryFailures=0;
   locateBtn.hidden=true;discard();openInfo(null);renderGroupsReport();
   report("BoM warning polygons off");return;}
  lastEditionCheckAt=0;
  void refresh({force:true});
 };
 const onLocate=()=>{
  const bounds=officialWarningBounds(
    selectVisibleOfficialBoMGeometry(warnings,stormCells,filter.value));
  if(!toggle.checked||!bounds||!cameraController?.setView)return;
  const target=officialWarningCameraTarget(bounds,{
   width:canvas.clientWidth||canvas.width||430,
   height:canvas.clientHeight||canvas.height||700,
   fovy:viewer.camera.frustum?.fovy
  });
  // The guardian deliberately cancels bare Cesium flyTo() calls and restores
  // its prior state. Keep the authoritative navigation state in sync.
  if(target)cameraController.setView(target);
 };
 const onRefresh=()=>{void refresh({force:true});};
 const onClose=()=>openInfo(null);
 // Map camera captures and stops canvas pointer events. Window capture,
 // matching the proven flood/outage handler, works on Safari and desktop.
 const mapContainer=$("cesiumContainer");
 let pointerStart=null;
 const blocked=e=>e.target?.closest?.("#nav,#controlSidebar,#officialBomWarningInfo,#officialBomWarningGroupsReport,#floodRoadClosureInfo,#powerOutageInfo,#riverGaugeInfo,#qfdTechnicalRescueInfo");
 const down=e=>{
  if(!toggle.checked||!warnings.length||!mapContainer?.contains(e.target)||
   blocked(e)||(e.button!==undefined&&e.button!==0))return;
  pointerStart={id:e.pointerId,x:e.clientX,y:e.clientY,time:performance.now(),moved:false};
 };
 const move=e=>{
  if(pointerStart?.id!==e.pointerId)return;
  if(Math.hypot(e.clientX-pointerStart.x,e.clientY-pointerStart.y)>12)
   pointerStart.moved=true;
 };
 const clearPointer=e=>{if(pointerStart?.id===e.pointerId)pointerStart=null;};
 const up=e=>{
  if(!pointerStart||pointerStart.id!==e.pointerId)return;
  const p=pointerStart;pointerStart=null;
  if(!toggle.checked||!warnings.length||p.moved||
   Math.hypot(p.x-e.clientX,p.y-e.clientY)>12||
   performance.now()-p.time>700||blocked(e)||reportDialog.open)return;
  const rect=canvas.getBoundingClientRect();
  if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)return;
  const xy=new CesiumRef.Cartesian2(e.clientX-rect.left,e.clientY-rect.top);
  // Existing operational incident markers take selection priority.
  const picked=viewer.scene.drillPick(xy,8,18,18)||[];
  if(picked.some(x=>{const entity=x.id??x.primitive?.id;
   return entity?.stormTrackerRoadClosureId||entity?.stormTrackerPowerOutageId||
    entity?.stormTrackerRiverGaugeId||entity?.stormTrackerRainGaugeId||
    entity?.stormTrackerQfdRescueId;}))return;
  const ray=viewer.camera.getPickRay(xy);
  const hit=ray?viewer.scene.globe.pick(ray,viewer.scene):null;
  if(!hit)return;
  const loc=CesiumRef.Cartographic.fromCartesian(hit);
  const longitude=CesiumRef.Math.toDegrees(loc.longitude);
  const latitude=CesiumRef.Math.toDegrees(loc.latitude);
  const selected=selectVisibleOfficialBoMGeometry(warnings,stormCells,filter.value);
  if(officialWarningAtPoint(selected,longitude,latitude)){
   // Identical report and selected-product scope as the existing button.
   openGroups();
  }
 };
 toggle.addEventListener("change",onToggle);
 filter.addEventListener("change",onProductChange);
 reportButton.addEventListener("click",openGroups);
 reportClose.addEventListener("click",closeGroups);
 refreshBtn.addEventListener("click",onRefresh);
 locateBtn.addEventListener("click",onLocate);
 dismiss.addEventListener("click",onClose);
 window.addEventListener("pointerdown",down,{capture:true,passive:true});
 window.addEventListener("pointermove",move,{capture:true,passive:true});
 window.addEventListener("pointerup",up,{capture:true,passive:true});
 window.addEventListener("pointercancel",clearPointer,{capture:true,passive:true});
 const onForeground=()=>{
  if(!document.hidden&&toggle.checked){lastEditionCheckAt=0;
   void checkWarningEditions();}
 };
 window.addEventListener("pageshow",onForeground);
 document.addEventListener("visibilitychange",onForeground);
 window.__qscopePollClock?.observe("warnings",()=>toggle.checked?
  Math.min(lastAttemptAt+currentRefreshMs(),
   (lastEditionCheckAt||now())+WARNING_EDITION_POLL_MS):0);
 timer=setInterval(()=>{
  trimExpired();
  if(!toggle.checked||document.hidden)return;
  if(now()-lastAttemptAt>=currentRefreshMs())void refresh();
  void checkWarningEditions();
 },60000);
 locateBtn.hidden=true;
 report("BoM warning polygons off");
 return {refresh,destroy(){
  destroyed=true;if(timer)clearInterval(timer);
  window.removeEventListener("pageshow",onForeground);
  document.removeEventListener("visibilitychange",onForeground);
  window.__qscopePollClock?.stop("warnings");
  discard();warnings=[];stormCells=[];openInfo(null);
  toggle.removeEventListener("change",onToggle);
  filter.removeEventListener("change",onProductChange);
  reportButton.removeEventListener("click",openGroups);
  reportClose.removeEventListener("click",closeGroups);
  if(reportDialog.open)reportDialog.close();
  refreshBtn.removeEventListener("click",onRefresh);
 locateBtn.removeEventListener("click",onLocate);
  dismiss.removeEventListener("click",onClose);
  window.removeEventListener("pointerdown",down,true);
  window.removeEventListener("pointermove",move,true);
  window.removeEventListener("pointerup",up,true);
  window.removeEventListener("pointercancel",clearPointer,true);
 }};
}
