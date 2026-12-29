// Explicit release gate, not a deployment or mutation. Input files must be the
// source-proven current conventional and BoM inventories and Rare branch.
import {readFile} from "node:fs/promises";
import {rareReleaseCoverage} from "../frontend/src/context-layers/rainfall-rare-catalogue-v1.js";
const [standard,live,rare]=process.argv.slice(2);
if(!standard||!live||!rare)throw Error("Usage: node scripts/verify-qscope-rare-coverage-v1.mjs standard.json live.json rare-rainfall.json");
const result=rareReleaseCoverage(...await Promise.all([standard,live,rare].map(async p=>JSON.parse(await readFile(p,"utf8")))));
console.log(JSON.stringify(result,null,2));
if(!result.ready){console.error("Rare switch BLOCKED: genuinely verified reference coverage incomplete");process.exitCode=2;}
