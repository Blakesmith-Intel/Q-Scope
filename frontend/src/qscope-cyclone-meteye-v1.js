// BoM's original transparent MetEye cyclone WMS (IDBDM007).
// Show original source pixels, not a computed or traced confidence polygon.
// The WMS edition may update independently of the written advice. Never call
// its cache dimension the official advice/forecast issuance time.
import {cycloneTrackEdition} from "./qscope-cyclone-operational-v1.js?v=20261227-track-revision-v1";
const WMS="https://stormtracker-bom-relay.stormtracker-bom-relay.workers.dev/bom-cyclone-meteye-tile";
const TILE=256,STEP=5.625; // published EPSG:4326 MapCache resolution
const MAX_TILES=24;
export function planMetEyeCycloneTiles(storm,nowMs=Date.now()){
  if(storm?.geometrySource!=="published-forecast-fixes"||
     Date.parse(storm.expiresUtc)<=nowMs||!Number.isFinite(Date.parse(storm.issueUtc)))return null;
  const fixes=storm.features.filter(f=>["observed_fix","forecast_fix"].includes(f.role)&&f.geometry.type==="Point");
  if(fixes.length<2)return null;
  const xs=fixes.map(f=>f.geometry.coordinates[0]),ys=fixes.map(f=>f.geometry.coordinates[1]);
  if(xs.some(x=>!Number.isFinite(x)||x<125||x>165)||ys.some(y=>!Number.isFinite(y)||y< -35||y>0))return null;
  // Bounding rectangle only selects source imagery, never estimates a cone.
  const pad=Math.max(4,...fixes.map(f=>(f.accuracyKm??0)/100+1));
  const west=Math.floor((Math.min(...xs)-pad+180)/STEP)*STEP-180;
  const east=Math.ceil((Math.max(...xs)+pad+180)/STEP)*STEP-180;
  const south=Math.floor((Math.min(...ys)-pad+90)/STEP)*STEP-90;
  const north=Math.ceil((Math.max(...ys)+pad+90)/STEP)*STEP-90;
  const cols=Math.round((east-west)/STEP),rows=Math.round((north-south)/STEP);
  if(cols<1||rows<1||cols*rows>MAX_TILES||north>90||south< -90||east>180||west< -180)return null;
  const tiles=[];
  for(let y=0;y<rows;y++)for(let x=0;x<cols;x++){
    const w=west+x*STEP,n=north-y*STEP;
    const bbox=[w,n-STEP,w+STEP,n];
    const url=new URL(WMS);
    for(const [k,v] of Object.entries({issue:storm.mapIssueUtc??storm.issueUtc,x:Math.round((w+180)/STEP),y:Math.round((n-STEP+90)/STEP)}))url.searchParams.set(k,String(v));
    if(/^[a-f0-9]{64}$/.test(storm.sourceSha256??""))url.searchParams.set("revision",storm.sourceSha256);
    tiles.push({x,y,bbox,url:url.href});
  }
  return {key:cycloneTrackEdition(storm),west,east,south,north,cols,rows,tiles,fixes};
}
// Restrict source overlays to verified current forecast points, and reject
// empty or incompatible source imagery instead of drawing our own shape.
export function metEyeFitsTrack(plan,ctx){
  let matched=0;
  for(const f of plan.fixes){
    const [lon,lat]=f.geometry.coordinates;
    const x=Math.round((lon-plan.west)/(plan.east-plan.west)*plan.cols*TILE);
    const y=Math.round((plan.north-lat)/(plan.north-plan.south)*plan.rows*TILE);
    const p=ctx.getImageData(x-3,y-3,7,7).data;
    let occupied=0;
    for(let i=3;i<p.length;i+=4)if(p[i]>30)occupied++;
    if(occupied>=5)matched++;
  }
  return matched>=Math.ceil(plan.fixes.length*.85);
}
export function createCycloneMetEyeOverlay({Cesium,viewer,documentRef=document,fetchRef=fetch,now=()=>new Date(),onStatus=()=>{}}){
  let layer=null,key=null,attemptKey=null,sequence=0,controller=null,checkedAt=0,selection=null;
  function remove(){
    if(layer){viewer.imageryLayers.remove(layer,true);layer=null;}
    key=null;checkedAt=0;selection=null;
  }
  function clear(){
    sequence++;controller?.abort();controller=null;attemptKey=null;remove();
    viewer.scene.requestRender();
  }
  // Imagery providers are not Cesium pickable entities. Retain the exact
  // source canvas and geographic bounds for a single-pixel hit test.
  // Transparent pixels (including areas inside the tile bounding rectangle)
  // never select a cyclone; no inferred cone or extra network requests.
  function hitTest(lon,lat){
    if(!selection||!layer?.show||!(layer.alpha>0)||Date.parse(selection.expiresUtc)<=now().getTime())return null;
    const {plan,ctx}=selection;
    if(!Number.isFinite(lon)||!Number.isFinite(lat)||lon<plan.west||lon>=plan.east||lat<=plan.south||lat>plan.north)return null;
    const x=Math.floor((lon-plan.west)/(plan.east-plan.west)*ctx.canvas.width);
    const y=Math.floor((plan.north-lat)/(plan.north-plan.south)*ctx.canvas.height);
    if(x<0||y<0||x>=ctx.canvas.width||y>=ctx.canvas.height||ctx.getImageData(x,y,1,1).data[3]===0)return null;
    return {systemId:selection.systemId,issueUtc:selection.issueUtc,edition:selection.plan.key};
  }
  async function update(storm){
    const plan=planMetEyeCycloneTiles(storm,now().getTime());
    if(!plan){clear();return false;}
    // Don't keep imagery from a superseded forecast edition.
    if(key===plan.key&&layer&&now().getTime()-checkedAt<300000)return true;
    if(attemptKey===plan.key)return false;
    clear();attemptKey=plan.key;
    const seq=sequence;
    controller=new AbortController();
    const localController=controller,signal=localController.signal;
    const timeout=setTimeout(()=>localController.abort(),22000);
    try{
      const canvas=documentRef.createElement("canvas");
      canvas.width=plan.cols*TILE;canvas.height=plan.rows*TILE;
      const ctx=canvas.getContext("2d",{willReadFrequently:true});
      if(!ctx)throw Error("Map image context unavailable");
      // Bounded batches; no requests at all when the layer is disabled.
      for(let off=0;off<plan.tiles.length;off+=4){
        await Promise.all(plan.tiles.slice(off,off+4).map(async t=>{
          const r=await fetchRef(t.url,{credentials:"omit",signal,cache:"no-store"});
          if(!r.ok||r.redirected||!String(r.headers.get("content-type")).includes("image/png"))throw Error("BoM MetEye imagery unavailable (HTTP "+r.status+")");
          const blob=await r.blob();
          if(blob.size>2_000_000)throw Error("Oversized MetEye tile");
          const image=await createImageBitmap(blob);
          try{
            if(image.width!==TILE||image.height!==TILE)throw Error("Unexpected MetEye tile dimensions");
            ctx.drawImage(image,t.x*TILE,t.y*TILE);
            const modified=Date.parse(r.headers.get("last-modified")??"");
            if(!Number.isFinite(modified)||modified<Date.parse(storm.issueUtc)-20*60000||modified>now().getTime()+300000){
              // MapCache may reuse its canonical empty tile indefinitely.
              // An old, entirely transparent tile conveys no warning data.
              // Reject ANY nonempty tile without a current source tile time.
              const pixels=ctx.getImageData(t.x*TILE,t.y*TILE,TILE,TILE).data;
              for(let i=3;i<pixels.length;i+=4)if(pixels[i]!==0)throw Error("MetEye visible tile time unverified");
            }
          }finally{image.close();}
        }));
      }
      if(seq!==sequence||signal.aborted||Date.parse(storm.expiresUtc)<=now().getTime())return false;
      if(!metEyeFitsTrack(plan,ctx))throw Error("MetEye imagery does not align with current published track");
      const image=await new Promise(resolve=>canvas.toBlob(resolve,"image/png"));
      if(!image)throw Error("Unable to prepare BoM source imagery");
      const url=URL.createObjectURL(image);
      let provider;
      try{
        provider=await Cesium.SingleTileImageryProvider.fromUrl(url,{rectangle:Cesium.Rectangle.fromDegrees(plan.west,plan.south,plan.east,plan.north),credit:"© Bureau of Meteorology · MetEye cyclone forecast range"});
        if(seq!==sequence||signal.aborted)return false;
        layer=viewer.imageryLayers.addImageryProvider(provider);
        // Preserve the official range as a subdued base below clickable
        // source vector features and labels.
        layer.alpha=.76;
        key=plan.key;checkedAt=now().getTime();attemptKey=null;
        selection={plan,ctx,systemId:storm.systemId,issueUtc:storm.issueUtc,expiresUtc:storm.expiresUtc};
        viewer.scene.requestRender();
        onStatus(true);
        return true;
      }finally{URL.revokeObjectURL(url);}
    }catch(error){
      if(seq===sequence){attemptKey=null;remove();onStatus(false,String(error?.message??error));}
      return false;
    }finally{clearTimeout(timeout);}
  }
  return {update,clear,hitTest,destroy:clear,get available(){return !!layer;}};
}

