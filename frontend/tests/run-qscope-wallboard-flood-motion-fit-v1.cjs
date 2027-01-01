const {chromium}=require('playwright'),fs=require('fs'),assert=require('assert/strict');
const {createServer}=require('http'),{resolve,extname}=require('path');
(async()=>{
 const root=resolve('frontend'),html=fs.readFileSync('frontend/dashboard.html','utf8').replace(/<script type="module"[^>]*><\/script>/,'');
 const server=createServer((req,res)=>{
  try{
   const pathname=new URL(req.url,'http://localhost').pathname;
   if(pathname==='/fixture.html'){res.writeHead(200,{'Content-Type':'text/html'});res.end(html);return;}
   const file=resolve(root,'.'+pathname);
   if(!file.startsWith(root+'/'))throw Error('outside fixture');
   res.writeHead(200,{'Content-Type':({'.js':'text/javascript','.css':'text/css','.html':'text/html'})[extname(file)]||'text/plain'});res.end(fs.readFileSync(file));
  }catch{if(!res.headersSent)res.writeHead(404);res.end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({headless:true,executablePath:process.env.QSCOPE_CHROMIUM_PATH||undefined,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1363,height:768}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
 await page.goto(origin+'/fixture.html');
 await page.evaluate(async()=>{
  // Local fixture is independent of the live entry module.
  const el=id=>document.getElementById(id);
  const {createFloodWarningDeck}=await import('/src/qscope-wallboard-flood-warning-v1.js');
  const motion=await import('/src/qscope-wallboard-motion-v1.js');
  const labels=['Major','Moderate','Minor','General','Watch'];
  const names=[['Herbert River','Burdekin River'],['Haughton River'],['Ross River'],['Upper Flinders River'],['Johnstone River','Tully River']];
  const build=(dense=false)=>({state:'active',partial:false,total:dense?50:7,groups:labels.map((severity,i)=>({severity,entries:(dense?Array.from({length:10},(_,j)=>'Illustrative very long '+severity+' Flood Catchment River System '+(j+1)):names[i]).map((name,j)=>({name,scope:i===2?'forecast-site':'issued-area-applicability',product:'IDQ2070'+i,aac:'AAC'+i+'_'+j,id:i+':'+j,issued:'2026-12-29T04:00:00Z'}))}))});
  const fixture=window.fixture={phase:0,build,motion};
  const deck=createFloodWarningDeck(el('floodWarningRows'),el('floodWarningPager'),{rotationPhase:()=>fixture.phase});
  fixture.deck=deck;
  for(const id of ['cycloneRows','cyclonePager','cycloneStatus'])el(id).hidden=true;
  for(const id of ['floodWarningRows','floodWarningPager','floodWarningStatus'])el(id).hidden=false;
  el('hazardHeading').textContent='Flood warnings';
  el('hazardContext').hidden=false;el('hazardContext').textContent='7 issued areas / sites';
  for(const id of ['ddmgActivationStatus','ldmgActivationStatus','powerStatus','warningStatus','floodWarningStatus','windStatus','floodStatus','rainStatus','aepStatus','roadStatus']){
   el(id).innerHTML='<span class="health">Illustrative source data · checked 29 Dec, 14:35 AEST</span><span class="countdown"><small>Next check</small><b>12:30</b></span>';
  }
  el('boardClock').textContent='14:35:00';el('boardDate').textContent='SYNTHETIC TEST ONLY';
  el('powerTotal').textContent='1,582';el('powerEvents').textContent='32 distinct unplanned incidents · Energex / Ergon only';
  el('powerRows').innerHTML='<div class="barline"><span>Energex</span><b>500</b><div class="track"><i style="width:46%"></i></div></div><div class="barline"><span>Ergon</span><b>1,082</b><div class="track"><i style="width:100%"></i></div></div>';
  el('thunderCount').textContent='1';el('weatherCount').textContent='2';el('warningRows').innerHTML='<article class="static-warning-card"><strong class="static-warning-headline">Illustrative severe weather warning</strong><div class="static-warning-hazards">Heavy rainfall</div><div class="static-warning-meta">Issued 14:00 AEST</div></article>';
  el('windPeak').textContent='92 km/h';el('windStation').textContent='Example station';
  el('rainPeak').textContent='136 mm';el('rainStation').textContent='Example station';
  el('roadTotal').textContent='18';
  el('floodTotal').textContent='26 current flood signals';
 });
 fs.mkdirSync('wallboard-qa',{recursive:true});
 for(const [width,height] of [[1363,768],[1363,936],[1920,1080],[1280,720],[1280,620],[1536,864],[2560,1440],[3840,2160],[390,844]]){
  await page.setViewportSize({width,height});
  for(const dense of [false,true]){
   const result=await page.evaluate(dense=>{
    const f=window.fixture,root=document.getElementById('floodWarningRows'),pager=document.getElementById('floodWarningPager'),tile=document.getElementById('cyclones');
    f.phase=0;f.deck.set(f.build(dense));const count=Number(pager.textContent.match(/\/ (\d+)/)?.[1]??1),seen=[],bad=[];
    for(let p=0;p<count;p++){
     f.phase=p;f.deck.tick({animate:false});const r=root.getBoundingClientRect();
     const children=[...root.querySelectorAll('.flood-warning-group,.flood-warning-heading,.flood-warning-catchments')];
     for(const node of children){const b=node.getBoundingClientRect();if(b.left<r.left-1||b.right>r.right+1||b.top<r.top-1||b.bottom>r.bottom+1||node.scrollHeight>node.clientHeight+2||node.scrollWidth>node.clientWidth+2)bad.push({p,text:node.textContent,b:[b.x,b.y,b.width,b.height],r:[r.x,r.y,r.width,r.height]});}
     if(root.scrollHeight>root.clientHeight+2)bad.push({p,scroll:[root.clientHeight,root.scrollHeight]});
     seen.push(...[...root.querySelectorAll('a')].map(a=>a.title.split(' · ')[1]));
    }
    f.phase=0;f.deck.tick({animate:false});return {count,distinct:new Set(seen).size,occurrences:seen.length,bad,size:[tile.clientWidth,tile.clientHeight],groups:root.querySelectorAll('.flood-warning-group').length};
   },dense);
   console.log(width,height,dense?'dense':'typical',JSON.stringify(result));
   assert.deepEqual(result.bad,[],width+'×'+height+' clipping');assert.equal(result.distinct,dense?50:7);assert.equal(result.occurrences,dense?50:7);
   if(!dense&&height>=720&&width>=1280){assert.equal(result.count,1,'All five severity groups fit at normal wall ratios');assert.equal(result.groups,5);}
   if(!dense&&[[1363,768],[1920,1080]].some(([w,h])=>w===width&&h===height))await page.screenshot({path:'wallboard-qa/flood-'+width+'x'+height+'.png'});
  }
 }
 await page.setViewportSize({width:1363,height:768});
 // A partial listing must show exact integers, not "1+" or ambiguous
 // placeholders; zero is zero displayed records, not a verified all-clear.
 const countLabels=await page.evaluate(()=>{
  const f=window.fixture,root=document.getElementById('floodWarningRows');
  const model=f.build();model.partial=true;model.groups[0].entries=[];
  f.phase=0;f.deck.set(model);
  return [...root.querySelectorAll('.flood-warning-group')].map(n=>({count:n.querySelector('b').textContent,body:n.querySelector('.flood-warning-catchments').textContent}));
 });
 assert.equal(countLabels[0].count,"0");assert.equal(countLabels[0].body,"No confirmed listings");
 assert(countLabels.every(x=>/^\d+$/.test(x.count)&&!x.body.includes("Details pending")));
 const move=await page.evaluate(()=>{
  const f=window.fixture,panel=document.getElementById('power'),body=panel.querySelector('.body'),n=document.getElementById('powerTotal');
  const r=panel.getBoundingClientRect();f.motion.crossfadeWallboard(panel,()=>[body],()=>{document.getElementById('powerProviderPage').hidden=true;document.getElementById('powerLgaPage').hidden=false;});
  const snapshot=panel.querySelector('.wallboard-fade-snapshot'),s=panel.getBoundingClientRect();return {snapshot:!!snapshot,aria:snapshot?.getAttribute('aria-hidden'),ids:snapshot?.querySelectorAll('[id]').length,unique:document.querySelectorAll('#powerTotal').length,dims:[r.width,r.height,s.width,s.height],duration:body.getAnimations()[0]?.effect.getTiming().duration,visible:!document.getElementById('powerLgaPage').hidden};
 });
 assert(move.snapshot&&move.visible);assert.equal(move.aria,'true');assert.equal(move.ids,0);assert.equal(move.unique,1);assert.equal(move.duration,300);assert.deepEqual(move.dims.slice(0,2),move.dims.slice(2));
 await page.waitForTimeout(450);assert.equal(await page.locator('.wallboard-fade-snapshot').count(),0);
 const totals=await page.evaluate(()=>{
  const p=document.getElementById('powerProviderPage'),n=document.getElementById('powerTotal');
  p.hidden=false;document.getElementById('powerLgaPage').hidden=true;
  const state=value=>{n.textContent=value;return {text:n.textContent,children:n.children.length,animations:n.getAnimations({subtree:true}).length};};
  return ['1,586','1,586','0','—','12,345'].map(state);
 });
 assert.deepEqual(totals,['1,586','1,586','0','—','12,345'].map(text=>({text,children:0,animations:0})));
 await page.emulateMedia({reducedMotion:'reduce'});
 const reduced=await page.evaluate(()=>{
  const f=window.fixture,panel=document.getElementById('power'),n=document.getElementById('powerTotal');
  f.motion.crossfadeWallboard(panel,()=>[panel.querySelector('.body')],()=>{document.getElementById('powerProviderPage').hidden=false;});
  n.textContent='1,590';
  return {snapshot:!!panel.querySelector('.wallboard-fade-snapshot'),animations:n.getAnimations({subtree:true}).length,value:n.textContent};
 });
 assert.deepEqual(reduced,{snapshot:false,animations:0,value:'1,590'});assert.deepEqual(errors,[]);
 console.log('PASS full wallboard flood fit, all dense areas reachable, restrained 300ms crossfade, unchanged footprint, static power totals and reduced-motion fallback');
 }finally{await browser.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exit(1)});
