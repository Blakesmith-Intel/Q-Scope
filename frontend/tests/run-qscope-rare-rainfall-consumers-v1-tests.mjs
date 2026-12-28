import assert from 'node:assert/strict';
import {RARE_SCHEMA,RARE_SOURCE,RARE_DURATIONS,RARE_ODDS} from '../src/context-layers/rainfall-rare-table-v1.js';
import {prepareRareRainfallPeriod,buildRareRainfallReport,rareRainfallDetail,summariseRareRainfall} from '../src/context-layers/rainfall-rare-consumers-v1.js';
const latitude=-27.4125,longitude=153.0125;
const node={latitude,longitude,sourceBaseline:RARE_SOURCE,verifiedUtc:'2026-12-28T00:00:00Z',referenceUrl:'https://www.bom.gov.au/water/designRainfalls/revised-ifd/?design=rare&values=depths&latitude=-27.4125&longitude=153.0125',
 // Deliberately low synthetic design depths to exercise short bursts under 50 mm.
 depthsMmByMinutes:Object.fromEntries(RARE_DURATIONS.map(d=>[String(d),Object.fromEntries(RARE_ODDS.map((o,i)=>[o,Math.sqrt(d)*3+i*8]))]))};
const grid={schema:RARE_SCHEMA,source:RARE_SOURCE,cells:{'-27.4125,153.0125':node}};
const time='2026-12-28T05:10:00Z',now=Date.parse(time)+60000;
const row=(id,period,mm,extras={})=>({id,name:id,period,mm,latitude,longitude,region:'seast',sourceCreatedAt:time,...extras});
const payload={observations:{since9am:[row('heavy','since9am',120),row('below','since9am',50),row('unknown','since9am',80,{longitude:153.1}),row('dry','since9am',0),row('stale','since9am',200,{sourceCreatedAt:'2026-12-27T22:50:00Z'})],lastHour:[row('shortburst','lastHour',40),row('dry','lastHour',0),row('unknown','lastHour',80,{longitude:153.1}),row('wetbelow','lastHour',1)],last24Hours:[row('peak24','last24Hours',140)]}};
const summary=summariseRareRainfall(payload,grid,now),report=buildRareRainfallReport(summary,'aep'),totals=buildRareRainfallReport(summary,'amount');
assert.equal(summary.total,4);assert.equal(summary.wet,3);assert.equal(summary.notable,3);assert.equal(summary.heavy,1);assert.equal(summary.stale,1);assert.equal(summary.peak24.mm,140);
assert.equal(summary.rareCount,1);assert.equal(summary.aep.find(x=>x.key==='unknown').count,1);assert.equal(summary.aep.find(x=>x.key==='below').count,1);
assert.equal(report.total,1);assert.equal(totals.total,3);assert.equal(report.groups.flatMap(g=>g.rows).length,summary.rareCount);
assert.equal(summary.hourly.rareCount,1);assert.equal(summary.hourly.included,2);assert.equal(summary.hourly.significant.length,1);assert.equal(summary.hourly.wet,3);
const hourReport=buildRareRainfallReport(summary.hourly,'aep');assert.equal(hourReport.groups.flatMap(g=>g.rows)[0].id,'shortburst');
const detail=rareRainfallDetail(report.groups.flatMap(g=>g.rows)[0]);assert.match(detail.duration,/370 min observed · 9 h published comparison/);assert.equal(detail.referenceUrl,node.referenceUrl);
assert.equal(rareRainfallDetail(hourReport.groups.flatMap(g=>g.rows)[0]).duration,'1 h published row');
assert.equal(prepareRareRainfallPeriod(payload,'last24Hours',grid,now).peak.rare.comparisonDurationMinutes,1440);
const empty=summariseRareRainfall({observations:{}},grid,now);assert.equal(empty.total,0);assert.equal(empty.hourly.total,0);
console.log('PASS shared Rare report and chart bins, source coverage, exact durations, sub-50 mm Rare bursts, unchanged measured totals, stale/rollover exclusion');
