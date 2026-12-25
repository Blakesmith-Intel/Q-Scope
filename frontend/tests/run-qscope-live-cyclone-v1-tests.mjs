import assert from "node:assert/strict";
import {parseCurrentQldBoMWarningsIndex} from "../../relay/bom-warning-qld-current-index-v1.js";
import {validateLiveCycloneSnapshot,reconcileCycloneProducts,cycloneSystemRows,renderCycloneSystemCard,renderCycloneIndexLinks} from "../src/qscope-cyclone-operational-v1.js";
const nowMs=Date.parse("2026-12-25T09:00:00Z"),now=new Date(nowMs).toISOString();
const issue="2026-12-25T08:00:00Z",expires="2026-12-25T14:00:00Z",systemId="SYNTHETIC-TEST";
const page=links=>"<html>Queensland Warnings Summary"+"x".repeat(1200)+"<ul><li>Warnings current:</li>"+links+
 '</ul><p id="timestamp">This page was created at 09:00 on Friday 25 December 2026 (UTC)</p></html>';
const adviceLink='<a href="/cgi-bin/wrap_fwo.pl?IDQ20023.html">Tropical Cyclone Advice</a>';
const mapLink='<a href="/products/IDQ65002.shtml">Tropical Cyclone Forecast Track Map – Qld</a>';
const index=parseCurrentQldBoMWarningsIndex(page(adviceLink+mapLink),{nowMs}).cycloneWarnings;
assert.equal(index.status,"active");assert.equal(index.headlines.length,1);assert.equal(index.trackMaps.length,1);
assert.equal(parseCurrentQldBoMWarningsIndex(page(mapLink),{nowMs}).cycloneWarnings.status,"no-active");
const adv={productId:"IDQ20023",systemId,name:"Synthetic Tropical Low",title:"Tropical Cyclone Advice",
 headline:"SYNTHETIC TEST ONLY",adviceNumber:"1",issueUtc:issue,expiresUtc:expires,nextAdvice:"Later",warningZone:"None",watchZone:"Synthetic",cancelledZone:"None",intensity:"Test intensity",location:"Test location",movement:"Test movement",details:["Test"],impacts:["Test hazards"],recommendedAction:["Test action"],sourceUrl:"ftp://ftp.bom.gov.au/anon/gen/fwo/IDQ20023.xml",sourceSha256:"a".repeat(64),adviceUrl:"https://www.bom.gov.au/cgi-bin/wrap_fwo.pl?IDQ20023.html",trackMapUrl:"https://www.bom.gov.au/products/IDQ65002.shtml"};
const f=(role,geometry,extra={})=>({type:"Feature",properties:{role,systemId,issueUtc:issue,...extra},geometry});
const polygon={type:"Polygon",coordinates:[[[149,-19],[151,-19],[151,-21],[149,-19]]]};
const product={productId:"IDQ65248",systemId,name:"Synthetic",issueUtc:issue,expiresUtc:expires,sourceSha256:"b".repeat(64),
 sourceUrl:"ftp://ftp.bom.gov.au/anon/gen/fwo/IDQ65248.gml",forecast:{type:"FeatureCollection",properties:{publisher:"Bureau of Meteorology",productId:"IDQ65248",systemId,systemName:"Synthetic",issuedUtc:issue,forecastBaseUtc:issue},features:[
 f("forecast_fix",{type:"Point",coordinates:[150,-20]},{validUtc:"2026-12-25T12:00:00Z",category:1}),
 f("uncertainty_area",polygon,{areaType:"Likely Tracks Area",extent:"Up to 72 hours"}),
 f("watch_area",polygon)]}};
const fixture={schema:"stormtracker-internal-cyclone-source-v1",generatedUtc:now,status:"active",complete:true,products:[product],adviceStatus:"active",adviceComplete:true,advices:[adv]};
const parse=x=>validateLiveCycloneSnapshot(x,{nowMs});
let parsed=parse(fixture);
assert.equal(parsed.adviceStatus,"active");assert.equal(parsed.trackStatus,"active");
assert.deepEqual(parsed.storms[0].features.find(z=>z.role==="watch_area").geometry,polygon);
assert.equal(cycloneSystemRows(parsed,{index,nowMs}).length,1,"one system, not two products");
assert.equal(cycloneSystemRows(parse({...fixture,status:"source-unavailable",products:[]}),{index,nowMs})[0].storm,null);
assert.equal(cycloneSystemRows(parse({...fixture,adviceStatus:"source-unavailable",advices:[]}),{index,nowMs})[0].advice,null);
assert.equal(cycloneSystemRows({...parsed,storms:[{...parsed.storms[0],systemId:"OTHER"}]},{index,nowMs}).length,2,"no guess pairing");
assert.equal(parse({...fixture,generatedUtc:"2026-12-25T08:00:00Z"}).advices.length,0);
assert.equal(parse({...fixture,advices:[{...adv,expiresUtc:"2026-12-25T08:59:00Z"}]}).adviceStatus,"unavailable");
assert.equal(parse({...fixture,advices:[{...adv,adviceUrl:"https://other.example/IDQ20023"}]}).advices.length,0);
const doc={createElement:tag=>({tag,children:[],dataset:{},append(...children){this.children.push(...children);}})};
const card=renderCycloneSystemCard(doc,cycloneSystemRows(parsed,{index,nowMs})[0]);
assert(card.children.some(n=>n.textContent==="Watch zone: Synthetic"));
assert.equal(card.children.filter(n=>n.tag==="a").length,2);
assert.equal(renderCycloneIndexLinks(doc,index,["IDQ20023","IDQ65002"]).length,0);
assert.equal(renderCycloneIndexLinks(doc,index).length,2);
// Independently verified current products survive an index heartbeat failure or
// an incomplete detail check, but never survive original expiry / verified clear.
const failed={adviceStatus:"unavailable",trackStatus:"unavailable",advices:[],storms:[]};
const retained=reconcileCycloneProducts(parsed,failed,{nowMs});
assert.equal(retained.advices.length,1);
assert.equal(retained.storms.length,1);
assert.equal(cycloneSystemRows(retained,{nowMs:Date.parse(expires)+1}).length,0);
assert.equal(reconcileCycloneProducts(parsed,{...failed,adviceStatus:"no-active-products",trackStatus:"no-active-products"},{nowMs}).advices.length,0);
assert.equal(reconcileCycloneProducts(parsed,{...failed,adviceStatus:"no-active-products",trackStatus:"no-active-products"},{nowMs}).storms.length,0);
console.log("PASS cyclone-only product discovery, association, advisory/track isolation, expiry, geometry and dashboard card");

