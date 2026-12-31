// Read-only direct source audit. Uses no mirror or credentialed API.
import assert from "node:assert/strict";
import {loadPowerOutages,powerOutageProviderCounts} from "../frontend/src/context-layers/power-outages-v1.js";
import {loadQldLgaBoundaries,buildIndependentPowerLgaRanking} from "../frontend/src/context-layers/power-outage-published-lga-v1.js";
const origin="https://blakesmith-intel.github.io";
const fetchImpl=async (url,options={})=>{
 const res=await fetch(url,{...options,headers:{...options.headers,Origin:origin,"Cache-Control":"no-cache"}});
 assert.ok(res.ok,"Direct source HTTP "+res.status);
 const cors=res.headers.get("access-control-allow-origin");
 assert.ok(cors==="*"||cors===origin,"Browser CORS not supported by "+new URL(url).hostname);
 return res;
};
const [result,boundaries]=await Promise.all([loadPowerOutages({fetchImpl}),loadQldLgaBoundaries({fetchImpl})]);
assert.equal(boundaries.length,78);
assert.equal(result.partial,false,JSON.stringify(result.failedProviders));
const rank=buildIndependentPowerLgaRanking(result,boundaries);
const totals=powerOutageProviderCounts(result.reportFeatures,{availableProviders:result.providers,failedProviders:result.failedProviders});
for(const row of totals.rows){
 const part=rank.rankingParts.get(row.provider);assert.ok(part);
 assert.equal(part.assigned+part.unallocated,row.customers);
 assert.equal(part.events,row.outages);
}
console.log(JSON.stringify({checkedAt:rank.snapshotUtc,officialAreas:boundaries.length,providers:[...rank.rankingParts.values()],top:[...rank.byLga.values()].sort((a,b)=>b.customers-a.customers).slice(0,5).map(r=>({name:r.name,customers:r.customers})),complete:rank.rankingComplete},null,2));
