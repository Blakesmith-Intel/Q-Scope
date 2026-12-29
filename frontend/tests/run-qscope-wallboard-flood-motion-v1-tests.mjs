import assert from 'node:assert/strict';
import {wallboardFloodWarnings,hazardRotation,FLOOD_SEVERITIES,FLOOD_WARNING_REFRESH_MS} from '../src/qscope-wallboard-flood-warning-v1.js';
import {WALLBOARD_CROSSFADE_MS,updatePowerCounter,crossfadeWallboard} from '../src/qscope-wallboard-motion-v1.js';
const now=Date.parse('2026-12-29T05:00:00Z'),issued=new Date(now-3600000).toISOString(),expiry=new Date(now+3600000).toISOString();
const empty=()=>({schema:'qscope-flood-current-v1',operational:true,checkedUtc:new Date(now).toISOString(),coverage:'current',rows:Object.fromEntries(Array.from({length:78},(_,i)=>['LGA '+i,[]])),products:{},listedProducts:[],errors:{}});
const e=(aac,severity,description,extra={})=>({product:'IDQ20705',aac,severity,description,scope:'issued-area-applicability',kind:severity==='Watch'?'watch':'warning',issued,expiry,retained:false,...extra});
const a=e('QLD_FW001','Major','Example River'),b=e('QLD_FW002','Moderate','Example Crossing',{scope:'forecast-site'}),w=e('QLD_WA003','Watch','Example coastal catchment',{product:'IDQ20900'});
assert.equal(FLOOD_WARNING_REFRESH_MS,900000);assert.equal(WALLBOARD_CROSSFADE_MS,300);
assert.equal(wallboardFloodWarnings(null,now).state,'unverified');
assert.equal(wallboardFloodWarnings(empty(),now).state,'clear');
assert.equal(wallboardFloodWarnings({...empty(),coverage:'partial'},now).state,'unverified');
assert.equal(wallboardFloodWarnings({...empty(),checkedUtc:new Date(now-3600001).toISOString()},now).state,'unverified');
let snapshot=empty();snapshot.rows['LGA 1']=[a,b];snapshot.rows['LGA 2']=[a,w];snapshot.rows['LGA 3']=[a];
let model=wallboardFloodWarnings(snapshot,now);
assert.equal(model.state,'active');assert.deepEqual(model.groups.map(g=>g.severity),FLOOD_SEVERITIES);assert.equal(model.total,3);assert.equal(model.groups[0].entries.length,1);assert.equal(model.groups[1].entries[0].scope,'forecast-site');assert(!model.partial);
model=wallboardFloodWarnings({...snapshot,refreshFailed:true},now);assert(model.partial&&model.delayed&&model.groups[0].entries[0].retained);
snapshot.rows['LGA 2']=[a,{...w,expiry:new Date(now-1).toISOString()}];model=wallboardFloodWarnings(snapshot,now);assert(model.partial);assert.equal(model.total,2);
snapshot.rows['LGA 1']=[{...a,expiry:new Date(now-1).toISOString()}];snapshot.rows['LGA 2']=[];snapshot.rows['LGA 3']=[];model=wallboardFloodWarnings(snapshot,now);assert.equal(model.state,'active');assert(model.groups[0].entries[0].retained);
// A verified final/empty snapshot supersedes the previous positive; a partial
// empty snapshot and expired watches are not inferred all-clear.
assert.equal(wallboardFloodWarnings(empty(),now).state,'clear');
snapshot=empty();snapshot.rows['LGA 1']=[{...w,expiry:new Date(now-1).toISOString()}];assert.equal(wallboardFloodWarnings(snapshot,now).state,'unverified');
// Known paired Qld area without confirmed LGA intersection; no speculative
// cross-border assignment, and never whole-catchment severity from site.
snapshot=empty();snapshot.coverage='partial';snapshot.listedProducts=['IDQ20705','IDN36503'];
snapshot.products={IDQ20705:{active:{x:{...a,type:'river-basin',phase:'UPD'},y:{...b,type:'river-site',phase:'NEW'}}},IDN36503:{active:{z:{...w,product:'IDN36503',type:'flood-watch-area',phase:'UPD'}}}};
model=wallboardFloodWarnings(snapshot,now);assert.equal(model.total,2);assert.equal(model.groups[0].entries[0].scope,'unverified-area');assert.equal(model.groups[1].entries[0].scope,'forecast-site-unverified');assert(model.partial);
snapshot=empty();snapshot.rows['LGA 1']=[a];snapshot.rows['LGA 2']=[{...a,severity:'Minor'}];model=wallboardFloodWarnings(snapshot,now);assert.equal(model.total,0);assert(model.partial);
snapshot=empty();delete snapshot.rows['LGA 0'];assert.equal(wallboardFloodWarnings(snapshot,now).state,'unverified');
// Both needed: each face gets all its own continuation pages, not every
// second page of an independent clock. Confirmed clear is the only skip.
assert.deepEqual(Array.from({length:8},(_,p)=>hazardRotation(p,'active','active').face),['cyclone','flood','cyclone','flood','cyclone','flood','cyclone','flood']);
assert.deepEqual(Array.from({length:8},(_,p)=>hazardRotation(p,'active','active').pagePhase),[0,0,1,1,2,2,3,3]);
for(const phase of [0,1,2,3]){
 assert.equal(hazardRotation(phase,'clear','active').face,'flood');assert.equal(hazardRotation(phase,'active','clear').face,'cyclone');
 assert.equal(hazardRotation(phase,'clear','clear').face,'flood');assert.equal(hazardRotation(phase,'unverified','active').both,true);
}
let called=0;crossfadeWallboard({},()=>{throw Error('no DOM snapshot expected')},()=>called++);assert.equal(called,1);
const fake={dataset:{},textContent:'—',setAttribute(){}};globalThis.document={hidden:true};
assert.equal(updatePowerCounter(fake,'3,001'),false);assert.equal(fake.textContent,'3,001');assert.equal(updatePowerCounter(fake,'3,001'),false);
assert.equal(updatePowerCounter(fake,'—'),false);assert.equal(fake.textContent,'—');
delete globalThis.document;
console.log('PASS: flood warning model, catchment deduplication, forecast-site qualification, source health, expiry, conflict and clear state, all hazard phases, numeric motion fallback');
