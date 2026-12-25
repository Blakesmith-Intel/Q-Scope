import assert from "node:assert/strict";
import {relayPrivateCycloneSnapshot,cycloneTokenDigest,CYCLONE_PRIVATE_ROUTE} from "../../relay/qscope-cyclone-private-cache-v1.js";
import {fetchLiveCycloneSnapshot,setCycloneAccessToken,forgetCycloneAccessToken,cycloneAccessToken,cycloneAccessRequired,CYCLONE_MANIFEST_PATH} from "../src/qscope-cyclone-operational-v1.js";
const token="a".repeat(64),other="b".repeat(64),origin="https://blakesmith-intel.github.io";
const endpoint="https://worker.example"+CYCLONE_PRIVATE_ROUTE,nowMs=Date.parse("2026-12-25T10:00:00Z");
const fresh={schema:"stormtracker-internal-cyclone-source-v1",generatedUtc:new Date(nowMs).toISOString(),complete:true,adviceComplete:true,status:"no-active-products",adviceStatus:"no-active-products",products:[],advices:[]};
let stored=JSON.stringify(fresh),reads=0;
const env={QSCOPE_CYCLONE_READ_SHA256:await cycloneTokenDigest(token),QSCOPE_CYCLONE_KV:{get:async key=>{assert.equal(key,"snapshot-v1");reads++;return stored;}}};
const request=(headers={},path=endpoint,method="GET")=>new Request(path,{headers:{Origin:origin,...headers},method});
const serve=(r,e=env)=>relayPrivateCycloneSnapshot(r,e,{nowMs});
for(const [r,code] of [[request(),401],[request({Authorization:"Bearer "+other}),401],[request({Authorization:"Bearer "+token,Origin:"https://other.example"}),403],[request({},endpoint+"?token=a"),404],[request({Authorization:"Bearer "+token},endpoint,"POST"),405]]){
 const result=await serve(r);assert.equal(result.status,code);assert.deepEqual(Object.keys(await result.json()),["error"]);assert.match(result.headers.get("cache-control"),/no-store/);
}
assert.equal(reads,0,"Unauthorized callers reached KV");
const pre=await serve(request({},endpoint,"OPTIONS"));
assert.equal(pre.status,204);assert.equal(pre.headers.get("access-control-allow-origin"),origin);assert.match(pre.headers.get("access-control-allow-headers"),/Authorization/);assert.equal(reads,0);
const good=request({Authorization:"Bearer "+token});
const res=await serve(good);assert.equal(res.status,200);assert.deepEqual(await res.json(),fresh);assert.match(res.headers.get("cache-control"),/private, no-store/);
assert.equal(reads,1);
assert.equal((await serve(request({Authorization:"Bearer "+token}),{...env,QSCOPE_CYCLONE_KV:null})).status,503);
stored=JSON.stringify({...fresh,generatedUtc:new Date(nowMs-21*60000).toISOString()});
assert.equal((await serve(good)).status,503,"Stale cache served");
stored="not-json";assert.equal((await serve(good)).status,503);
stored=JSON.stringify(fresh);
forgetCycloneAccessToken();
await assert.rejects(fetchLiveCycloneSnapshot(()=>{throw Error("locked client attempted fetch");},{nowMs}),cycloneAccessRequired);
assert.equal(setCycloneAccessToken("bad"),false);
assert.equal(setCycloneAccessToken(token),true);
const read=await fetchLiveCycloneSnapshot((url,options)=>{
 assert.equal(url,CYCLONE_MANIFEST_PATH);assert.equal(options.headers.Authorization,"Bearer "+token);
 assert.equal(options.credentials,"omit");assert.equal(options.redirect,"error");assert.equal(options.cache,"no-store");
 return serve(request(options.headers));
},{nowMs});
assert.equal(read.adviceStatus,"no-active-products");assert.equal(read.trackStatus,"no-active-products");
await assert.rejects(fetchLiveCycloneSnapshot(()=>new Response("no",{status:401}),{nowMs}),cycloneAccessRequired);
assert.equal(cycloneAccessToken(),"");
console.log("PASS private cyclone cache: bearer authentication before KV, locked client, restricted CORS, no shared cache, stale/failure rejection, exact source, token rejection");
