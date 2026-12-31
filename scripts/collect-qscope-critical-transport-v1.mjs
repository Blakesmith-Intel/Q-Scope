// Same independently scheduled, no-credential publication pattern as the
// existing public Q-SCOPE SDCC and water collectors. Never overwrite a valid
// snapshot with a fabricated nil result after an upstream failure.
import fs from "node:fs/promises";
import {retrieveRail,retrieveMarine} from "../relay/qscope-critical-transport-v1.js";
import {TRANSPORT_SCHEMA,validateTransport} from "../frontend/src/context-layers/qscope-transport-model-v1.js";
const out=process.argv[2];if(!out)throw Error("Provide output directory");
await fs.mkdir(out,{recursive:true});
const now=Date.now(),result=await Promise.allSettled(["rail","marine"].map(async kind=>{
 const model=await (kind==="rail"?retrieveRail:retrieveMarine)(fetch,now);
 const value=validateTransport({schema:TRANSPORT_SCHEMA,kind,checkedAt:new Date(now).toISOString(),...model,transport:"public-mirror"},kind);
 await fs.writeFile(out+"/"+kind+".json",JSON.stringify(value)+"\n");
 console.log(kind,"verified",value.records.length,"records;",value.unresolved,"pending; checked",value.checkedAt);
 return kind;
}));
for(const [i,r] of result.entries())if(r.status==="rejected")console.warn("Official public transport collector unavailable",["rail","marine"][i],String(r.reason));
if(result.every(x=>x.status==="rejected")||process.argv.includes("--require-both")&&result.some(x=>x.status==="rejected"))process.exitCode=1;
