import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {validateLiveCycloneSnapshot,cycloneSystemRows} from "../frontend/src/qscope-cyclone-operational-v1.js";
const base=process.env.QSCOPE_CYCLONE_PREVIEW_URL,token=process.env.QSCOPE_CYCLONE_QA_TOKEN;
assert(/^https:\/\/qsc-cy-pr387-\d+-\d+-stormtracker-bom-relay\.stormtracker-bom-relay\.workers\.dev$/.test(base??""));
assert(/^[a-f0-9]{64}$/.test(token??""));
const expected=await readFile(process.argv[2]);
const url=base+"/cyclone-private-snapshot",origin="https://blakesmith-intel.github.io";
const options=(headers={},method="GET")=>({headers:{Origin:origin,...headers},method,redirect:"error",cache:"no-store",signal:AbortSignal.timeout(15000)});
let data=null,attempts=0;
for(;attempts<8;attempts++){
 try{
  const r=await fetch(url,options({Authorization:"Bearer "+token}));
  if(r.status!==200){await new Promise(r=>setTimeout(r,8000));continue;}
  assert.equal(r.headers.get("Access-Control-Allow-Origin"),origin);
  assert.match(r.headers.get("Cache-Control")||"",/no-store/);
  const raw=Buffer.from(await r.arrayBuffer());
  assert(createHash("sha256").update(raw).digest("hex")===createHash("sha256").update(expected).digest("hex"),"Private cache bytes differ");
  data=validateLiveCycloneSnapshot(JSON.parse(raw.toString()));
  break;
 }catch(e){if(e instanceof assert.AssertionError)throw e;await new Promise(r=>setTimeout(r,5000));}
}
assert(data,"Authorized cache read unavailable");
assert(cycloneSystemRows(data).some(x=>x.advice&&x.storm),"Live source pair missing");
for(const [label,opts,status] of [
 ["no token",options(),401],
 ["wrong token",options({Authorization:"Bearer "+"0".repeat(64)}),401],
 ["wrong origin",options({Origin:"https://example.invalid",Authorization:"Bearer "+token}),403],
 ["write",options({Authorization:"Bearer "+token},"POST"),405]
]){
 const r=await fetch(url,opts);
 assert.equal(r.status,status,label);
 const body=await r.json();assert(Object.keys(body).length===1&&typeof body.error==="string","Private data leaked");
}
const q=await fetch(url+"?token=invalid",options());assert.equal(q.status,404);
const pre=await fetch(url,options({"Access-Control-Request-Method":"GET","Access-Control-Request-Headers":"authorization"},"OPTIONS"));
assert.equal(pre.status,204);assert.equal(pre.headers.get("Access-Control-Allow-Origin"),origin);
assert.match(pre.headers.get("Access-Control-Allow-Headers"),/Authorization/i);
console.log("CYCLONE_PRIVATE_REMOTE_E2E",JSON.stringify({authenticated:true,unauthorizedRejected:true,wrongOriginRejected:true,writeRejected:true,queryCredentialsRejected:true,cors:true,noSharedCache:true,exactOriginalSnapshotBytes:true,advice:data.advices.length,tracks:data.storms.length,pairedSystems:cycloneSystemRows(data).filter(x=>x.advice&&x.storm).length,originalAreas:data.storms.flatMap(x=>x.features).filter(x=>x.role==="watch_area"||x.role==="warning_area").length}));
