import assert from 'node:assert/strict';
import {RARE_SOURCE,RARE_SCHEMA,RARE_DURATIONS,RARE_ODDS} from '../src/context-layers/rainfall-rare-table-v1.js';
import {createRareCatalogue,mergeRareCatalogue,RARE_CATALOGUE_URL,RARE_SEED_URL,RARE_REFRESH_MS,unverifiedApprovedRareLocations,APPROVED_RARE_REFERENCE_EXCEPTIONS} from '../src/context-layers/rainfall-rare-catalogue-v1.js';
const key='-27.4125,153.0125',node={latitude:-27.4125,longitude:153.0125,sourceBaseline:RARE_SOURCE,verifiedUtc:'2026-12-28T00:00:00Z',referenceUrl:'https://www.bom.gov.au/water/designRainfalls/revised-ifd/?design=rare&values=depths&latitude=-27.4125&longitude=153.0125',
 depthsMmByMinutes:Object.fromEntries(RARE_DURATIONS.map(d=>[String(d),Object.fromEntries(RARE_ODDS.map((o,i)=>[o,Math.sqrt(d)*3+i*8]))]))};
const grid={schema:RARE_SCHEMA,source:RARE_SOURCE,cells:{[key]:node}};
assert.throws(()=>mergeRareCatalogue(null,{schema:'StormTrackerBoM2016IFDCellsV1',cells:grid.cells}));
assert.throws(()=>mergeRareCatalogue(null,{...grid,cells:{[key]:{...node,referenceUrl:node.referenceUrl.replace('design=rare','design=ifd')}}}));
let mode='offline',calls=[],now=0;
const catalogue=createRareCatalogue({now:()=>now,fetchImpl:async(url,opts)=>{
 calls.push(url);assert(!url.includes('ifd.json'));
 if(url===RARE_SEED_URL)return {ok:true,json:async()=>grid};
 if(mode==='offline')return {ok:false,status:503};
 return {ok:true,json:async()=>({...grid,cells:{[key]:{...node,verifiedUtc:'2026-12-29T00:00:00Z'}}})};
}});
await Promise.all([catalogue.refresh(),catalogue.refresh()]);
assert.deepEqual(calls,[RARE_SEED_URL,RARE_CATALOGUE_URL]);assert.equal(catalogue.grid.cells[key].verifiedUtc,node.verifiedUtc);
await catalogue.refresh();assert.equal(calls.length,2);
mode='recover';now+=RARE_REFRESH_MS;await catalogue.refresh();assert.equal(calls.length,3);assert.equal(catalogue.grid.cells[key].verifiedUtc,'2026-12-29T00:00:00Z');
mode='offline';now+=RARE_REFRESH_MS;await catalogue.refresh();assert.equal(catalogue.grid.cells[key].verifiedUtc,'2026-12-29T00:00:00Z');
console.log('PASS verified Rare catalogue seed, offline retention, single flight, cadence, recovery, older/invalid reference rejection');

assert.deepEqual(unverifiedApprovedRareLocations(grid).map(g=>g.id),['039059','032141']);
const accepted=APPROVED_RARE_REFERENCE_EXCEPTIONS[0], [latitude,longitude]=accepted.cell.split(',').map(Number);
const fixed={...node,latitude,longitude,referenceUrl:'https://www.bom.gov.au/water/designRainfalls/revised-ifd/?design=rare&values=depths&latitude='+latitude+'&longitude='+longitude};
assert.deepEqual(unverifiedApprovedRareLocations({...grid,cells:{...grid.cells,[accepted.cell]:fixed}}).map(g=>g.id),['032141']);
console.log('PASS exact approved gap labels disappear only when a verified reference cell is delivered');
