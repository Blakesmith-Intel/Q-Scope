const {chromium}=require('playwright'),fs=require('fs'),assert=require('assert/strict');
(async()=>{
 const html=fs.readFileSync('frontend/dashboard.html','utf8').replace(/<link rel="stylesheet"[^>]*>/,'<style>'+fs.readFileSync('frontend/src/qscope-wallboard-v1.css','utf8')+'</style>').replace(/<script type="module"[^>]*><\/script>/,'');
 const browser=await chromium.launch({headless:true,channel:'chrome',args:['--no-sandbox']});
 const page=await browser.newPage({viewport:{width:1363,height:768}});
 await page.setContent(html);
 await page.evaluate(()=>{
  const set=(id,text)=>document.getElementById(id).textContent=text;
  for(const id of ['ddmgActivationStatus','ldmgActivationStatus','powerStatus','warningStatus','cycloneStatus','windStatus','floodStatus','rainStatus','aepStatus','roadStatus'])document.getElementById(id).innerHTML='<span class="health">'+(id==='aepStatus'?'BoM design depths · both periods · Exact-cell IFD unavailable for some gauges · checked 28 Dec, 14:17 AEST':'Energex / Ergon only · checked 28 Dec, 14:17 AEST')+'</span><span class="countdown"><small>Next refresh</small><b>04:55</b></span>';
  set('powerTotal','9,999');set('powerEvents','101 distinct unplanned incidents · Energex / Ergon only · partial coverage');
  set('powerLgaStatus','Partial provider LGA listing · 28 Dec, 14:01 AEST');
  const bars=(id,names)=>document.getElementById(id).innerHTML=names.map((name,i)=>'<div class="barline"><span>'+name+'</span><b>'+[12345,1523,1234,567,4][i].toLocaleString('en-AU')+'</b><div class="track"><i style="width:80%"></i></div></div>').join('');
  bars('powerRows',['Energex · unavailable','Ergon']);
  bars('powerLgaRows',['Northern Peninsula Area Regional','Torres Strait Island Regional','Wujal Wujal Aboriginal Shire','Cherbourg Aboriginal Shire','Central Highlands Regional']);
  set('aepDayPeak','136.0 mm · Wallaman Escarpment');set('aepHourPeak','100.8 mm · Mossman Treatment Plant');
  set('aepDayCoverage','1,823 reporting · 1,234 wet gauges');set('aepHourCoverage','1,229 reporting · 1,234 wet gauges');
  set('aepTotal','999 gauges ≥50 mm · 999 IFD unverified');set('aepHourTotal','No verified Notable+ rainfall · 999 IFD unverified');
  const labels=['Below 20% AEP','Notable · 20%','Unusual · 10%','Rare · 5%','Very rare · 2%','Exceptional · 1%','IFD unverified'];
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
   assert.equal(data.legendRows,7);assert.equal(data.lgas,5);
   assert.deepEqual(data.aepContents.filter(i=>i.clipped),[],`AEP bounds at ${width}×${height}`);
   assert.deepEqual(data.powerContents.filter(i=>i.clipped),[],`Power page ${idx} at ${width}×${height}`);
   assert(data.aep[1]<=data.aep[0]+1,`AEP scroll at ${width}×${height}`);
   assert(data.power[1]<=data.power[0]+1,`Power scroll at ${width}×${height}`);
   assert(data.pie>0,`Pie collapsed at ${width}×${height}`);
  }
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
