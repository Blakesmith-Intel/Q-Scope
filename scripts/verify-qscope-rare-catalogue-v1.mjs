import assert from 'node:assert/strict';
import fs from 'node:fs';
import {RARE_SCHEMA,RARE_SOURCE,verifiedRareCell} from '../frontend/src/context-layers/rainfall-rare-table-v1.js';
const [rareFile,standardFile]=process.argv.slice(2);
const full=process.argv.includes('--require-complete');
const rare=JSON.parse(fs.readFileSync(rareFile)),standard=JSON.parse(fs.readFileSync(standardFile));
assert.equal(rare.schema,RARE_SCHEMA);
assert.equal(rare.source,RARE_SOURCE);
const entries=Object.entries(rare.cells);
assert(entries.length>0);
for(const [k,v] of entries)assert(verifiedRareCell(k,v),'Invalid Rare cell '+k);
const required=Object.keys(standard.cells);
assert(required.length>0);
const missing=required.filter(k=>!rare.cells[k]);
assert.equal(missing.length,0,'Existing catalogue coverage missing: '+missing.join(', '));
assert.equal(rare.coverage.requiredStandardCells,required.length);
assert.equal(rare.coverage.verifiedStandardCells,required.length);
assert(rare.coverage.verifiedTargetCells>=required.length && rare.coverage.verifiedTargetCells<=entries.length);
assert(rare.coverage.targetCells>=rare.coverage.verifiedTargetCells);
console.log('VERIFIED_RARE_CATALOGUE',JSON.stringify(rare.coverage),'missing cells',Object.keys(rare.collection?.cellFailures??{}));
if(full){
 assert.equal(rare.coverage.verifiedTargetCells,rare.coverage.targetCells,'Rare targets incomplete');
 assert.equal(rare.coverage.verifiedWetCells,rare.coverage.wetCells,'Current wet cells incomplete');
 assert.equal(rare.collection?.operatorReviewRequired,false,'Rare source requires review');
}
