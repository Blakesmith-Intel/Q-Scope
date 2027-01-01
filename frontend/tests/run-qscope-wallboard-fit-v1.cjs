const {chromium}=require('playwright'),fs=require('fs'),assert=require('assert/strict');
(async()=>{
 const html=fs.readFileSync('frontend/dashboard.html','utf8').replace(/<link rel="stylesheet"[^>]*>/,'<style>'+fs.readFileSync('frontend/src/qscope-wallboard-v1.css','utf8')+'</style>').replace(/<script type="module"[^>]*><\/script>/,'');
 const browser=await chromium.launch({headless:true,executablePath:process.env.QSCOPE_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1363,height:768}});
 await page.setContent(html);
 await page.evaluate(()=>{
  const set=(id,text)=>document.getElementById(id).textContent=text;
  for(const id of ['ddmgActivationStatus','ldmgActivationStatus','powerStatus','warningStatus','cycloneStatus','windStatus','floodStatus','rainStatus','aepStatus','roadStatus'])document.getElementById(id).innerHTML='<span class="health">'+(id==='aepStatus'?'BoM Rare depths · longer row since 9 am · Some wet gauges unrated · checked 28 Dec, 14:17 AEST':'Energex / Ergon only · checked 28 Dec, 14:17 AEST')+'</span><span class="countdown"><small>Next refresh</small><b>04:55</b></span>';
  // Dense rain fixture exercises a long station name, its timestamp, all
  // four operational metrics, and larger totals than today's values.
  set('rainPeak','386.0 mm');
  set('rainStation','Mossman South Treatment Plant Overflow Station · 28 Dec, 14:34 AEST');
  document.getElementById('rainRows').innerHTML=[['Gauges reporting','1,824'],['50+ mm gauges','999'],['100+ mm gauges','999'],['Highest 24h to 9 am','998.8 mm']].map(([name,value])=>'<div><span>'+name+'</span><b>'+value+'</b></div>').join('');
  document.querySelector('#rainStatus .health').textContent='BoM network · includes border gauges · checked 28 Dec, 14:34 AEST';
  set('powerTotal','9,999');set('powerEvents','101 distinct unplanned incidents · Energex / Ergon only · partial coverage');
  set('powerLgaStatus','Location-based LGA counts · 1,234 unallocated · Ergon unavailable · 01 Jan, 02:02 AEST');
  const bars=(id,names)=>document.getElementById(id).innerHTML=names.map((name,i)=>'<div class="barline"><span>'+name+'</span><b>'+[12345,1523,1234,567,4][i].toLocaleString('en-AU')+'</b><div class="track"><i style="width:80%"></i></div></div>').join('');
  bars('powerRows',['Energex · unavailable','Ergon']);
  document.getElementById('powerLgaEmpty').hidden=true;
  bars('powerLgaRows',['Northern Peninsula Area Regional','Torres Strait Island Regional','Wujal Wujal Aboriginal Shire','Cherbourg Aboriginal Shire','Central Highlands Regional']);
  set('aepDayPeak','136.0 mm · Wallaman Escarpment');set('aepHourPeak','100.8 mm · Mossman Treatment Plant');
  set('aepDayCoverage','Condamine–Balonne catchment');set('aepHourCoverage','South Johnstone catchment');
  set('aepTotal','999 verified Rare · 999 unrated');set('aepHourTotal','0 verified Rare · 999 unrated');
  const labels=['1 in 100','1 in 200','1 in 500','1 in 1,000','1 in 2,000'];
  for(const id of ['aepLegend','aepHourLegend'])document.getElementById(id).innerHTML=labels.map((label,i)=>'<div><i style="background:#ac76b3"></i><span>'+label+'</span><b>'+(i===0?'1,234 (100%)':'0 (0%)')+'</b></div>').join('');
  for(const id of ['aepPie','aepHourPie'])document.getElementById(id).style.background='conic-gradient(#39734e 0% 40%, #ac76b3 40% 100%)';
 });
 for(const [width,height] of [[1920,1080],[1363,768],[1536,864],[1280,720],[2560,1440],[390,844]]){
  await page.setViewportSize({width,height});
  for(const idx of [0,1]){
   await page.evaluate(i=>{document.getElementById('powerProviderPage').hidden=i!==0;document.getElementById('powerLgaPage').hidden=i!==1},idx);
   const data=await page.evaluate(()=>{
    const rect=el=>el.getBoundingClientRect();
    const bounds=(body,els)=>{const b=rect(body);return els.map(el=>{const r=rect(el);return {id:el.id||el.className,top:Math.round(r.top-b.top),bottom:Math.round(r.bottom-b.top),h:Math.round(r.height),clipped:r.top<b.top-1||r.bottom>b.bottom+1||r.left<b.left-1||r.right>b.right+1}})};
    const a=document.querySelector('#aep .body'),p=document.querySelector('#power .body'),page=document.querySelector('#power .power-page:not([hidden])'),legend=document.querySelector('#aepLegend'),plot=document.querySelector('#aepPie');
    return {aep:[a.clientHeight,a.scrollHeight],power:[p.clientHeight,p.scrollHeight],aepContents:bounds(a,[...a.querySelectorAll('.legend>div,.callout,.aep-observed,.pie')]),powerContents:bounds(p,[...page.querySelectorAll('.barline,.hero,.note,h3')]),pie:Math.round(rect(plot).height),legendRows:legend.children.length,lgas:document.querySelector('#powerLgaRows').children.length};
   });
   console.log(width,height,idx,JSON.stringify({...data,aepContents:data.aepContents.filter(i=>i.clipped),powerContents:data.powerContents.filter(i=>i.clipped)}));
   assert.equal(data.legendRows,5);assert.equal(data.lgas,5);
   assert.deepEqual(data.aepContents.filter(i=>i.clipped),[],`AEP bounds at ${width}×${height}`);
   assert.deepEqual(data.powerContents.filter(i=>i.clipped),[],`Power page ${idx} at ${width}×${height}`);
   assert(data.aep[1]<=data.aep[0]+1,`AEP scroll at ${width}×${height}`);
   assert(data.power[1]<=data.power[0]+1,`Power scroll at ${width}×${height}`);
   assert(data.pie>0,`Pie collapsed at ${width}×${height}`);
  }
 }
 // Verify live display semantics and bounds for unavailable, partial,
 // retained, genuinely clear and recovered rankings.
 const {powerLgaDisplay}=await import('../src/qscope-wallboard-model-v1.js');
 await page.setViewportSize({width:1280,height:720});
 const recovery=[{name:'Cairns Regional',count:530},{name:'Torres Strait Island Regional',count:47}];
 for(const [status,rows] of [['unavailable',[]],['partial',[]],['retained',[]],['current',[]],['current',recovery],['partial',recovery]]){
  const display=powerLgaDisplay({status,rows});
  const outcome=await page.evaluate(({rows,display})=>{
   const body=document.querySelector('#power .body'),rank=document.getElementById('powerLgaRows'),notice=document.getElementById('powerLgaEmpty');
   document.getElementById('powerProviderPage').hidden=true;
   document.getElementById('powerLgaPage').hidden=false;
   rank.replaceChildren(...rows.map(r=>{const row=document.createElement('div');row.className='barline';row.textContent=r.name+' '+r.count;return row;}));
   notice.hidden=display.kind==='ranked';notice.dataset.kind=display.kind;notice.textContent=display.empty;
   document.getElementById('powerLgaStatus').textContent=display.source;
   const b=body.getBoundingClientRect(),r=notice.getBoundingClientRect();
   return {rows:rank.children.length,hidden:notice.hidden,text:notice.innerText,kind:notice.dataset.kind,
    clipped:!notice.hidden&&(r.top<b.top-1||r.bottom>b.bottom+1||r.left<b.left-1||r.right>b.right+1),
    overflow:body.scrollHeight>body.clientHeight+1};
  },{rows,display});
  assert.equal(outcome.hidden,rows.length>0);
  assert.equal(outcome.rows,rows.length);
  assert.equal(outcome.clipped,false);
  assert.equal(outcome.overflow,false);
  if(!rows.length)assert.equal(outcome.text,status==='current'?'No affected LGAs reported':'Provider LGA data temporarily unavailable');
  console.log('Power LGA state',status,JSON.stringify(outcome));
 }
 // Verify the rain tile separately at ordinary and unusually squat wall
 // viewports; assert each row is within the body rather than simply hidden.
 for(const [width,height] of [[1920,1080],[1363,768],[1536,864],[1280,720],[2560,1440],[390,844],[1280,620],[1920,800],[1920,720],[3840,2160]]){
  await page.setViewportSize({width,height});
  const result=await page.evaluate(()=>{
   const body=document.querySelector('#rain .body'),rows=[...document.querySelectorAll('#rainRows>div')],hero=body.querySelector('.hero'),b=body.getBoundingClientRect();
   const clipped=[hero,...hero.children,...rows,...rows.flatMap(r=>[...r.children])].filter(e=>{const r=e.getBoundingClientRect();return r.top<b.top-1||r.bottom>b.bottom+1||r.left<b.left-1||r.right>b.right+1||e.scrollWidth>e.clientWidth+1}).map(e=>e.textContent);
   return {height:body.clientHeight,scrollHeight:body.scrollHeight,rows:rows.length,clipped};
  });
  console.log('Rain fit',width,height,JSON.stringify(result));
  assert.equal(result.rows,4);
  assert.deepEqual(result.clipped,[],`Rain clipping at ${width}×${height}`);
  assert(result.scrollHeight<=result.height+1,`Rain scroll at ${width}×${height}`);
 }
 // All five flood rows fit inside the existing body at wall and mobile sizes.
 await page.evaluate(()=>{
  document.getElementById("floodSummaryPage").hidden=true;
  document.getElementById("floodTopPage").hidden=false;
  document.getElementById("floodTopEmpty").hidden=true;
  const names=["Cooper Creek at Windorah","Condamine River at Chinchilla Weir","Burdekin River at Sellheim","Fitzroy River at Rockhampton","South Johnstone at Central Mill","Kolan River at Bucca Weir","Burnett River at Gayndah","Mary River at Miva","Albert River at Wolffdene","Logan River at Maclean Bridge"];
  const basins=["Cooper Creek","Condamine–Balonne","Burdekin","Fitzroy","Johnstone","Kolan","Burnett","Mary","Logan–Albert","Logan–Albert"];
  document.getElementById("floodTopRows").innerHTML=names.slice(0,5).map((n,i)=>'<li data-severity="'+["major","moderate","minor","crossing","rapid-rise"][i]+'"><span class="flood-top-name">'+n+'</span><span class="flood-top-catchment">'+basins[i]+'</span><b class="flood-top-height">12.34 m</b><b class="flood-top-tendency">↑</b></li>').join("");
 });
 for(const [width,height] of [[1920,1080],[1363,768],[1280,720],[2560,1440],[390,844],[1280,620],[1920,800],[1920,720],[3840,2160]]){
  await page.setViewportSize({width,height});
  const outcome=await page.evaluate(()=>{
   const body=document.querySelector("#floods .body"),b=body.getBoundingClientRect(),rows=[...document.querySelectorAll("#floodTopRows li")];
   const clipped=rows.flatMap(r=>[r,...r.children]).filter(e=>{const r=e.getBoundingClientRect();return r.top<b.top-1||r.bottom>b.bottom+1||r.left<b.left-1||r.right>b.right+1||((e.matches("b")||e.matches("li"))&&e.scrollWidth>e.clientWidth+1)}).map(e=>e.textContent);
   const overlaps=rows.flatMap(r=>[...r.children].filter(e=>{const a=e.getBoundingClientRect(),z=r.getBoundingClientRect();return a.top<z.top-1||a.bottom>z.bottom+1}).map(e=>e.textContent));
   const heading=body.querySelector(".flood-top-heading"),name=rows[0].querySelector(".flood-top-name"),reading=rows[0].querySelector(".flood-top-height"),rect=heading.getBoundingClientRect();
   const main=rows[0].getBoundingClientRect();
   return {rows:rows.length,clipped,overlaps,bodyHeight:body.clientHeight,scrollHeight:body.scrollHeight,heading:heading.textContent,headingFits:rect.top>=b.top-1&&rect.bottom<=b.bottom+1&&heading.scrollWidth<=heading.clientWidth+1,nameFont:parseFloat(getComputedStyle(name).fontSize),readingFont:parseFloat(getComputedStyle(reading).fontSize),nameUsesFullWidth:name.getBoundingClientRect().width>=main.width*.85};
  });
  console.log("Flood Top 5 fit",width,height,JSON.stringify(outcome));
  assert.equal(outcome.rows,5);assert.match(outcome.heading,/^Top 5 · Severity/);assert(outcome.headingFits);assert(outcome.nameUsesFullWidth);assert(outcome.readingFont>outcome.nameFont);if(width>=1920&&height>=1080)assert(outcome.nameFont>=18, "Wall-sized gauge names must remain legible");if(width===1920&&height===1080){assert(outcome.nameFont<=20,"1080p gauge names must leave breathing room");assert(outcome.readingFont<=23,"1080p readings must not crowd the row");}if(width===3840&&height===2160)assert(outcome.nameFont<=38,"4K gauge names must use restrained size");assert.deepEqual(outcome.clipped,[]);assert.deepEqual(outcome.overlaps,[]);assert(outcome.scrollHeight<=outcome.bodyHeight+1);
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
