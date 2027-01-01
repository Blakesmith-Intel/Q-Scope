// Independently collect the same official BoM product, no credentials or
// other weather provider. Publish only after complete source validation.
import {writeFileSync} from "node:fs";
import {execFileSync} from "node:child_process";
import {OUTLOOK_SOURCE,decodeBoMOutlook,validOutlookSnapshot} from "../frontend/src/qscope-cyclone-outlook-v1.js";
const output=process.argv[2];if(!output)throw Error("Output file required");
const raw=execFileSync("curl",["--fail","--silent","--show-error","--location","--proto","=https","--max-time","25","--max-filesize","2000000","--header","Accept: application/json",OUTLOOK_SOURCE],{encoding:"utf8",timeout:30000,maxBuffer:2_000_000});
const snapshot=decodeBoMOutlook(JSON.parse(raw),Date.now());
if(!validOutlookSnapshot(snapshot))throw Error("Official BoM outlook not verified");
writeFileSync(output,JSON.stringify(snapshot,null,2)+"\n");
console.log("Verified BoM edition",snapshot.createdUtc,"checked",snapshot.checkedUtc,"Queensland-relevant systems",snapshot.systems.map(s=>s.name).join(", ")||"none");
