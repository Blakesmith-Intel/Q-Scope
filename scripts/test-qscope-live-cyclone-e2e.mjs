// Live original products are supplied only as a temporary private manifest.
// Verify actual HTTP -> shared browser model -> dashboard -> packaged map
// entity and control path. No raw data, coordinates, or bulletin text logged.
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createServer} from "node:http";
import {pathToFileURL} from "node:url";
import {fetchLiveCycloneSnapshot,cycloneSystemRows,renderCycloneSystemCard} from "../frontend/src/qscope-cyclone-operational-v1.js";
const file=process.argv[2], mapModule=process.argv[3];
assert(file&&mapModule);
const raw=readFileSync(file,"utf8");
const server=createServer((req,res)=>{
 if(req.url!=="/internal/cyclones.json"){res.writeHead(404);res.end();return;}
 res.writeHead(200,{"Content-Type":"application/json"});res.end(raw);
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const base="http://127.0.0.1:"+server.address().port+"/";
const fetchRef=(url,opts)=>fetch(new URL(url,base),opts);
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
 const controller=createInternalCycloneLiveQA({Cesium,viewer,documentRef:doc,fetchRef});
 nodes.get("internalCycloneLiveToggle").checked=true;
 // Direct refresh avoids an unrelated timer and tests the same async handler.
 await controller.refresh();
 const entities=layers[1].entities.values;
 assert(entities.some(x=>x.name.includes("forecast_fix")));
 assert(entities.some(x=>x.name.includes("likely-tracks area")));
 const areaRoles=paired.storm.features.filter(x=>["watch_area","warning_area"].includes(x.role)).map(x=>x.role);
 for(const role of areaRoles)assert(entities.some(x=>x.name.includes(role.replace("_"," "))),role);
 assert.equal(nodes.get("internalCycloneSystems").children.length,rows.length);
 assert.equal(layers[0],originalOtherLayer);
 controller.destroy();
 assert.deepEqual(layers,[originalOtherLayer]);
 console.log(JSON.stringify({liveEndToEnd:"PASS",adviceProducts:data.advices.map(x=>x.productId),trackProducts:data.storms.map(x=>x.productId),
  pairedSystems:rows.filter(x=>x.advice&&x.storm).length,visibleMapEntities:entities.length,issuedAreaRoles:areaRoles,unrelatedLayerUnchanged:true}));
}finally{server.close();}
