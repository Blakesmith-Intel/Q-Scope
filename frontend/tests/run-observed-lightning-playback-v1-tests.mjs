import assert from "node:assert/strict";
import {parseLightningEdition,lightningEditions,matchLightningEdition,createLightningPlayback} from "../src/observed-lightning-playback-v1.js";
const names=["wztsli:lightning_en_202612121300","wztsli:lightning_en_202612121310","wztsli:lightning_en_202612121320","wztsli:lightning_en_202612121330"];
assert.equal(parseLightningEdition("wz:lightning_en_latest"),null);
assert.equal(parseLightningEdition("wztsli:lightning_en_202602301300"),null);
assert.equal(parseLightningEdition("wztsli:lightning_en_202612121305"),null);
const editions=lightningEditions([names[3],...names,names[0]]);
assert.equal(editions.length,4);
assert.equal(matchLightningEdition(editions,"2026-12-12T13:05:00Z").name,names[0]);
assert.equal(matchLightningEdition(editions,"2026-12-12T13:05:00Z").lagMinutes,5);
assert.equal(matchLightningEdition(editions,"2026-12-12T13:10:00Z").name,names[1]);
assert.equal(matchLightningEdition(editions,"2026-12-12T12:55:00Z"),null);
assert.equal(matchLightningEdition(editions,"2026-12-12T13:45:00Z"),null);
assert.equal(matchLightningEdition(editions,"invalid"),null);
const requests=[], deferred=new Map(), events=[];
let visible=null;
const api=createLightningPlayback({
  load:e=>{requests.push(e.name);return new Promise((resolve,reject)=>deferred.set(e.name,{resolve,reject}));},
  show:(image,e)=>{visible=e.name;events.push(["show",e.name]);},
  hide:()=>{visible=null;events.push(["hide"]);},
  onStatus:s=>events.push(["status",s.state,s.editionUtc,s.lagMinutes])
});
api.setCatalogue(names);
await api.select("2026-12-12T13:00:00Z");
assert.equal(requests.length,0,"default disabled: no data request");
api.setEnabled(true);
const first=api.select("2026-12-12T13:00:00Z");
await Promise.resolve();
const second=api.select("2026-12-12T13:10:00Z");
await Promise.resolve();
deferred.get(names[0]).resolve({image:0});
assert.equal(await first,false);
assert.equal(visible,null,"late old image must not commit");
deferred.get(names[1]).resolve({image:1});
assert.equal(await second,true);
assert.equal(visible,names[1]);
assert.equal(await api.select("2026-12-12T13:15:00Z"),true);
assert.equal(visible,names[1]);
assert.equal(requests.length,2,"same edition reuses current image");
assert.equal(await api.select("2026-12-12T13:00:00Z"),true);
assert.equal(visible,names[0],"wraparound uses matching historical edition");
assert.equal(await api.select("2026-12-12T13:05:00Z",{genuine:false}),false);
assert.equal(visible,null,"inferred radar does not claim observed synchronisation");
const third=api.select("2026-12-12T13:20:00Z");
await Promise.resolve();
deferred.get(names[2]).reject(Error("offline"));
assert.equal(await third,false);
assert.equal(visible,null);
const fourth=api.select("2026-12-12T13:30:00Z");
await Promise.resolve();
api.setEnabled(false);
deferred.get(names[3]).resolve({image:3});
assert.equal(await fourth,false);
assert.equal(visible,null,"disable prevents in-flight reveal");
assert.equal(api.cacheSize,3);
console.log("PASS source-date matching, no future lightning, max lag, wraparound, stale async rejection, fail-closed source and disabled request guard");
