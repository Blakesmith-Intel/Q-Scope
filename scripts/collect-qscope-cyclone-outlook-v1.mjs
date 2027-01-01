// Read the public BoM Days ahead table as displayed, not its underlying API.
// No requests to protected feeds, fabricated probabilities or inferred tracks.
import {writeFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {OUTLOOK_PAGE,OUTLOOK_SCHEMA,BOM_OUTLOOK_COLOURS,validOutlookSnapshot} from '../frontend/src/qscope-cyclone-outlook-v1.js';
const H=3600000,D=24*H,AEST=10*H;
const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const days=['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];
const qld=/\b(?:Queensland|QLD|Coral Sea|Gulf of Carpentaria|Cape York(?: Peninsula)?|Torres Strait)\b/i;
const elsewhere=/\b(?:Western Australia|WA coast|Kimberley|Pilbara|Indian Ocean|Cocos(?: \(Keeling\))? Islands|Christmas Island|Timor Sea|Northern Territory|Top End|Arafura Sea|South Pacific|Tasman Sea|New South Wales|NSW|Victoria|South Australia|Tasmania)\b/i;
const norm=s=>String(s??'').replace(/\s+/g,' ').trim();
const fail=msg=>{throw Error(msg);};
function dateAt(now,label,clock){
 const local=new Date(now+AEST),base=Date.UTC(local.getUTCFullYear(),local.getUTCMonth(),local.getUTCDate());
 const c=norm(clock).match(/^(\d{1,2}):(\d\d)\s*(am|pm)$/i);if(!c||+c[1]<1||+c[1]>12||+c[2]>59)fail('Unrecognised BoM forecast time');
 const hour=+c[1]%12+(c[3].toLowerCase()==='pm'?12:0);let day;
 if(label==='Today')day=base;else if(label==='Tomorrow')day=base+D;else{
  const m=norm(label).match(/^(Sun|Mon|Tue|Wed|Thu|Fri|Sat)\s+(\d{1,2})\s+([A-Z][a-z]{2})$/);if(!m||!months.includes(m[3]))fail('Unrecognised BoM forecast date');
  for(let i=-1;i<=8;i++){const a=new Date(base+i*D);if(a.getUTCDate()===+m[2]&&a.getUTCMonth()===months.indexOf(m[3])&&days[a.getUTCDay()]===m[1])day=a.getTime();}
 }
 if(day==null)fail('Forecast date outside expected range');return new Date(day+hour*H+(+c[2])*60000-AEST).toISOString();
}
function issueAt(value,now){
 // The rendered metadata gives both elapsed age and a minute-precision AEST clock.
 // Derive the date from the two agreeing source fields, not from collection time alone.
 const m=norm(value).match(/^(?:(.+?):\s*)?(a few seconds|an? (?:minute|hour|day)|\d+ (?:seconds?|minutes?|hours?|days?)) ago,\s*(\d{1,2}:\d\d\s*[ap]m) AEST$/i);
 if(!m)fail('Unrecognised BoM issue metadata: '+norm(value));
 const relative=m[2].toLowerCase();let n=0,unit=1000;
 if(!relative.includes('few seconds')){const r=relative.match(/^(a|an|\d+) (second|minute|hour|day)s?$/);if(!r)fail('Unknown issue age');n=/^\d+$/.test(r[1])?+r[1]:1;unit={second:1000,minute:60000,hour:H,day:D}[r[2]];}
 const today=Date.parse(dateAt(now,'Today',m[3]));
 const candidates=[today-D,today].filter(t=>t<=now+120000&&Math.abs(now-t-n*unit)<=Math.max(2*unit,120000));
 if(candidates.length!==1)fail('BoM issue age and clock disagree');return {id:norm(m[1]),issueUtc:new Date(candidates[0]).toISOString()};
}
function probability(c,time){
 const rating=norm(c.rating),v=norm(c.value);let value;
 if(rating==='Very Low'&&/^(?:Less than|<)\s*5%$/i.test(v))value='<5';
 else if(rating==='Not Available'&&/^(?:-|—|–|N\/A|Not Available)$/i.test(v))value=null;
 else if(/^\d{1,3}%$/.test(v))value=Number(v.slice(0,-1));else fail('Unrecognised BoM cell: '+v+' / '+rating);
 const hex=BOM_OUTLOOK_COLOURS[rating]?.background;
 if(hex){const expected='rgb('+[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)).join(', ')+')';if(c.color!==expected)fail('BoM table colour changed for '+rating);}
 return {time,rating,value};
}
export function parseRenderedOutlook(raw,now=Date.now()){
 if(!raw||!Array.isArray(raw.rows)||!Array.isArray(raw.headers)||!Array.isArray(raw.descriptions)||!Array.isArray(raw.updated))fail('BoM rendered panel incomplete');
 const issueRows=raw.updated.map(v=>issueAt(v,now));
 // An empty/hidden table is not a verified nil. Require BoM explicit nil plus dated source metadata.
 if(!raw.rows.length){if(!raw.nil||issueRows.length!==1||issueRows[0].id)fail('No verified BoM outlook table or explicit dated nil');const x={schema:OUTLOOK_SCHEMA,sourceUrl:OUTLOOK_PAGE,createdUtc:issueRows[0].issueUtc,checkedUtc:new Date(now).toISOString(),systems:[],timeRange:[]};if(!validOutlookSnapshot(x,now))fail('Invalid rendered nil');return x;}
 if(raw.nil||raw.headers.length!==14||raw.rows.length!==raw.descriptions.length||raw.rows.length!==issueRows.length||raw.rows.length>30)fail('Incomplete BoM rendered outlook');
 const times=raw.headers.map(v=>dateAt(now,norm(v.date),v.clock));
 const systems=[],seen=new Set();
 for(const r of raw.rows){
  const id=norm(r.id);if(!id||seen.has(id)||r.cells.length!==14)fail('Missing or duplicate BoM row');seen.add(id);
  const escaped=id.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),titleRe=new RegExp('(?:^|\\s)'+escaped+'(?:$|\\s|[(),])','i');
  const matches=raw.descriptions.filter(d=>norm(d.title).toLowerCase()===id.toLowerCase()||titleRe.test(norm(d.title)));
  const issues=issueRows.filter(i=>i.id.toLowerCase()===id.toLowerCase());
  if(matches.length!==1||issues.length!==1||!norm(matches[0].headline))fail('No unique BoM description/issue for '+id);
  const {title,headline,remarks}=matches[0];const desc=[headline,...remarks].join(' ');
  const steps=r.cells.map((v,i)=>probability(v,times[i]));
  if(qld.test(desc))systems.push({id,name:norm(title),headline:norm(headline),issueUtc:issues[0].issueUtc,steps});
  else if(!elsewhere.test(desc))fail('BoM geographic relevance unverified for '+id);
 }
 const createdUtc=issueRows.map(i=>i.issueUtc).sort().at(-1);
 const snapshot={schema:OUTLOOK_SCHEMA,sourceUrl:OUTLOOK_PAGE,createdUtc,checkedUtc:new Date(now).toISOString(),systems,timeRange:times};
 if(!validOutlookSnapshot(snapshot,now))fail('Rendered BoM outlook failed time/category validation');return snapshot;
}
// A normal visit to the public page, using the site's own rendering and CSS.
export async function collectRenderedOutlook(){
 const {chromium}=await import('playwright');const browser=await chromium.launch({headless:true});
 try{
  const page=await browser.newPage({timezoneId:'Australia/Brisbane',locale:'en-AU'});
  const result=await page.goto(OUTLOOK_PAGE,{waitUntil:'domcontentloaded',timeout:40000});
  if(!result?.ok())fail('BoM public page HTTP '+result?.status());
  const panel=page.locator('#bom-tab-panel-days-ahead');
  if(!await panel.isVisible())await page.getByRole('tab',{name:'Days ahead',exact:true}).click();
  await page.waitForFunction(()=>{const p=document.querySelector('#bom-tab-panel-days-ahead');if(!p||!p.getClientRects().length)return false;const t=p.querySelector('table[aria-label="Tropical Cyclone Forecast Table"]');const u=p.querySelector('[aria-label="Last updated"]');return !!u&&(!!t?.tBodies[0]?.rows.length||[...p.querySelectorAll('p,div')].some(e=>!e.children.length&&e.innerText?.trim()==='No tropical cyclones forecast'));},{},{timeout:40000});
  const raw=await panel.evaluate(p=>{
   const t=p.querySelector('table[aria-label="Tropical Cyclone Forecast Table"]'),u=p.querySelector('[aria-label="Last updated"]');
   const headers=t?[...t.tHead.rows[0].cells].slice(1).map(c=>({date:c.children[0]?.innerText,clock:c.children[1]?.innerText})):[];
   const rows=t?[...t.tBodies[0].rows].map(r=>({id:r.cells[0].innerText,cells:[...r.cells].slice(1).map(c=>({value:c.children[0]?.innerText,rating:c.children[1]?.innerText,color:getComputedStyle(c).backgroundColor}))})):[];
   const descriptions=[...p.querySelectorAll('[data-testid="c109-tc-text-forecast"]')].map(d=>({title:d.querySelector('h3')?.innerText,headline:d.querySelector('p')?.innerText,remarks:[...d.querySelectorAll('li')].map(li=>li.innerText)}));
   const updated=[...u.children].slice(1).map(d=>d.innerText);
   const nil=[...p.querySelectorAll('p,div')].some(e=>!e.children.length&&e.innerText?.trim()==='No tropical cyclones forecast');
   return {headers,rows,descriptions,updated,nil};
  });
  return parseRenderedOutlook(raw,Date.now());
 }finally{await browser.close();}
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const output=process.argv[2];if(!output)fail('Output file required');
 const snapshot=await collectRenderedOutlook();
 writeFileSync(output,JSON.stringify(snapshot,null,2)+'\n');
 console.log('Verified rendered BoM outlook',snapshot.createdUtc,'checked',snapshot.checkedUtc,'Queensland-relevant systems',snapshot.systems.map(s=>s.name).join(', ')||'none');
}
