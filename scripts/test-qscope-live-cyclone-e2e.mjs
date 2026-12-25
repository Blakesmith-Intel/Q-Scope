// Live original products are supplied only as a temporary private manifest.
// Verify actual HTTP -> shared browser model -> dashboard -> packaged map
// entity and control path. No raw data, coordinates, or bulletin text logged.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createServer} from "node:http";
import {pathToFileURL} from "node:url";
import {relayPrivateCycloneSnapshot,cycloneTokenDigest} from "../relay/qscope-cyclone-private-cache-v1.js";
import {fetchLiveCycloneSnapshot,cycloneSystemRows,renderCycloneSystemCard,CYCLONE_MANIFEST_PATH,setCycloneAccessToken} from "../frontend/src/qscope-cyclone-operational-v1.js";
const file=process.argv[2], mapModule=process.argv[3];
assert(file&&mapModule);
const raw=readFileSync(file,"utf8"),original=JSON.parse(raw);
let body=raw,requestCount=0,responseStatus=200;
// Synthetic test credential only; shared session stub across candidate modules.
const token="a".repeat(64),session=new Map();
Object.defineProperty(globalThis,"sessionStorage",{configurable:true,value:{getItem:k=>session.get(k)??null,setItem:(k,v)=>session.set(k,v),removeItem:k=>session.delete(k)}});
setCycloneAccessToken(token);
let clock=Date.now();
const updateSnapshot=overrides=>{body=JSON.stringify({...original,generatedUtc:new Date(clock).toISOString(),...overrides});};
const realSetInterval=globalThis.setInterval,realClearInterval=globalThis.clearInterval;
const env={QSCOPE_CYCLONE_READ_SHA256:await cycloneTokenDigest(token),QSCOPE_CYCLONE_KV:{get:async()=>responseStatus===200?body:null}};
const server=createServer(async(req,res)=>{
 if(req.url!=="/cyclone-private-snapshot"){res.writeHead(404);res.end();return;}
 requestCount++;
 const result=await relayPrivateCycloneSnapshot(new Request("https://worker.example"+req.url,{headers:{Authorization:req.headers.authorization??""},method:req.method}),env,{nowMs:clock});
 res.writeHead(result.status,Object.fromEntries(result.headers));res.end(await result.text());
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base="http://127.0.0.1:"+server.address().port+"/";
const fetchRef=(url,opts)=>{assert.equal(url,CYCLONE_MANIFEST_PATH);assert.equal(opts.headers.Authorization,"Bearer "+token);return fetch(new URL("cyclone-private-snapshot",base),opts);};
const nodes=new Map();
function node(tag){
 const n={tag,children:[],dataset:{},style:{},checked:false,value:"",listeners:{},
  append(...xs){this.children.push(...xs);},appendChild(x){this.append(x);},
  replaceChildren(...xs){this.children=xs;},insertBefore(x,y){const i=this.children.indexOf(y);if(i<0)this.append(x);else this.children.splice(i,0,x);},
  querySelector(){return null;},closest(){return null;},setAttribute(){},remove(){},addEventListener(k,f){this.listeners[k]=f;},
 };
 Object.defineProperty(n,"id",{set(x){nodes.set(x,n);},get(){return [...nodes].find(([,v])=>v===n)?.[0];}});
 return n;
}
const doc={createElement:node,createTextNode:t=>({textContent:t}),getElementById:id=>nodes.get(id)??null};
for(const id of ["cycloneForecastQaPanel","mapPanel"])node("div").id=id;
const originalOtherLayer={name:"existing unrelated layer",untouched:true};
const layers=[originalOtherLayer];
class DS{constructor(name){this.name=name;this.entities={values:[],add(x){this.values.push(x);},removeAll(){this.values=[];}};}}
const color={withAlpha(){return this;}};
const Cesium={CustomDataSource:DS,Color:{fromCssColorString:()=>color,BLACK:color,WHITE:color},PolygonHierarchy:class{constructor(rings,holes){this.rings=rings;this.holes=holes;}},
 Cartesian3:{fromDegreesArray:x=>x,fromDegrees:(...x)=>x},Cartesian2:class{},ClassificationType:{BOTH:1},HeightReference:{CLAMP_TO_GROUND:1},LabelStyle:{FILL_AND_OUTLINE:1},HorizontalOrigin:{LEFT:1}};
const viewer={dataSources:{add:x=>layers.push(x),remove:x=>layers.splice(layers.indexOf(x),1)},scene:{requestRender(){}}};
try{
 const data=await fetchLiveCycloneSnapshot(fetchRef);
 const rows=cycloneSystemRows(data);
 assert(data.advices.length>0,"No genuinely issued advice");
 assert(data.storms.length>0,"No genuinely issued GML forecast");
 assert(rows.some(x=>x.advice&&x.storm),"No exact matching original disturbance ID");
 const paired=rows.find(x=>x.advice&&x.storm);
 assert(paired.advice.intensity&&paired.advice.location&&paired.advice.movement,"Advice needs actual operational detail");
 assert(paired.advice.watchZone||paired.advice.warningZone,"No source zone text");
 const card=renderCycloneSystemCard(doc,paired);
 assert(card.children.some(x=>x.textContent?.startsWith("Intensity: ")));
 assert(card.children.some(x=>x.textContent?.startsWith("Next advice: ")));
 assert.equal(card.children.filter(x=>x.tag==="a").length,2);
 const {createInternalCycloneLiveQA}=await import(pathToFileURL(mapModule).href);
 let scheduled=null,period=null;
 globalThis.setInterval=(fn,ms)=>{scheduled=fn;period=ms;return 123;};
 globalThis.clearInterval=id=>{if(id===123)scheduled=null;else realClearInterval(id);};
 const controller=createInternalCycloneLiveQA({Cesium,viewer,documentRef:doc,fetchRef,now:()=>new Date(clock)});
 const toggle=nodes.get("internalCycloneLiveToggle");toggle.checked=true;
 // Trigger the accepted UI's auto-refresh handler, with the scheduler captured.
 const awaitCondition=async(predicate,message)=>{for(let i=0;i<150;i++){if(predicate())return;await new Promise(r=>setTimeout(r,10));}throw Error(message);};
 toggle.listeners.change();
 await awaitCondition(()=>layers[1].entities.values.length>0,"Initial automatic read failed");
 assert.equal(period,300000);assert.equal(typeof scheduled,"function");
 const entities=layers[1].entities.values;
 assert(entities.some(x=>x.name.includes("forecast_fix")));
 assert(entities.some(x=>x.name.includes("likely-tracks area")));
 const areaRoles=paired.storm.features.filter(x=>["watch_area","warning_area"].includes(x.role)).map(x=>x.role);
 for(const role of areaRoles)assert(entities.some(x=>x.name.includes(role.replace("_"," "))),role);
 assert.equal(nodes.get("internalCycloneSystems").children.length,rows.length);
 assert.equal(layers[0],originalOtherLayer);
 const initialCount=entities.length,beforePoll=requestCount;
 const state=()=>nodes.get("internalCycloneQaStatus").textContent;
 clock+=300000;updateSnapshot({});
 scheduled();
 await awaitCondition(()=>requestCount>beforePoll&&state().includes("source-issued forecast")&&layers[1].entities.values.length===initialCount,"Five minute polling did not run");
 // Network failure must remove expired/unverified geometry, never report all-clear.
 responseStatus=503;
 scheduled();
 await awaitCondition(()=>layers[1].entities.values.length===0&&state().includes("warning status not checked"),"Unavailable source retained geometry");
 assert(!state().includes("No current warnings"));
 responseStatus=200;updateSnapshot({});
 scheduled();
 await awaitCondition(()=>layers[1].entities.values.length===initialCount&&state().includes("source-issued forecast"),"Automatic successful recovery failed");
 // Retain ORIGINAL source issue/expiry; advance only the test clock.
 clock=Math.max(...original.advices.map(a=>Date.parse(a.expiresUtc)),...original.products.map(p=>Date.parse(p.expiresUtc)))+1000;
 updateSnapshot({});
 scheduled();
 await awaitCondition(()=>layers[1].entities.values.length===0&&nodes.get("internalCycloneSystems").children.length===0&&state().includes("Cyclone forecast feed unavailable"),"Expired source survived");
 // Independently verified quiet state differs from a failed read.
 updateSnapshot({status:"no-active-products",complete:true,products:[],adviceStatus:"no-active-products",adviceComplete:true,advices:[]});
 await controller.refresh();
 assert.equal(layers[1].entities.values.length,0);
 assert.equal(nodes.get("internalCycloneSystems").children.length,0);
 assert(state().includes("No current warnings"),"Verified quiet state not reported");
 controller.destroy();
 assert.equal(scheduled,null,"Disabled cyclone polling kept running");
 assert.deepEqual(layers,[originalOtherLayer]);
 console.log(JSON.stringify({liveEndToEnd:"PASS",privateRelayHandler:true,adviceProducts:data.advices.map(x=>x.productId),trackProducts:data.storms.map(x=>x.productId),
  pairedSystems:rows.filter(x=>x.advice&&x.storm).length,visibleMapEntities:initialCount,issuedAreaRoles:areaRoles,autoRefreshIntervalMs:period,sourceFailureCleared:true,recovered:true,expiredSourceCleared:true,verifiedClear:true,unrelatedLayerUnchanged:true}));
}finally{globalThis.setInterval=realSetInterval;globalThis.clearInterval=realClearInterval;server.close();}
