const {chromium}=require("playwright"),fs=require("fs"),assert=require("assert/strict");
(async()=>{
 const html=fs.readFileSync("frontend/dashboard.html","utf8").replace(/<link rel="stylesheet"[^>]*>/,"<style>"+fs.readFileSync("frontend/src/qscope-wallboard-v1.css","utf8")+"</style>").replace(/<script type="module"[^>]*><\/script>/,"");
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
 try{
  const page=await browser.newPage();await page.setContent(html);
  await page.evaluate(()=>{
   const set=(id,text)=>document.getElementById(id).textContent=text;
   const metrics=(id,rows)=>document.getElementById(id).innerHTML=rows.map(([a,b])=>"<div><span>"+a+"</span><b>"+b+"</b></div>").join("");
   set("rainPeak","386.0 mm");set("rainStation","Mossman South Treatment Plant Overflow Station · 28 Dec, 14:34 AEST");
   metrics("rainRows",[["Gauges reporting","1,824"],["50+ mm gauges","999"],["100+ mm gauges","999"],["Highest 24h to 9 am","998.8 mm"]]);
   set("aimsRainDayPeak","386.0 mm");set("aimsRainDayStation","Agincourt Reef Number 3 · 16:50 AEST");
   set("aimsRainHourPeak","106.8 mm");set("aimsRainHourStation","Bramble Cay · 16:50 AEST");
   metrics("aimsRainRows",[["Since 9 am / hourly coverage","11/11 · 11/11"]]);
   const names=["Mossman South Treatment Plant Overflow Station","Agincourt Reef Number 3","Cannonvale Alert","Bramble Cay","South Johnstone Experimental Station","Cleveland Bay","Proserpine River at Peter Faust Dam","Hardy Reef","Tully River at Euramo","Lizard Island"];
   document.getElementById("rainTopRows").innerHTML=names.slice(0,5).map((name,i)=>'<li><span class="rain-top-name">'+name+'</span><span class="rain-top-source">'+(i%2?"Marine":"Land/coastal")+'</span><b class="rain-top-amount">'+(386-i*19.5).toFixed(1)+' mm</b></li>').join("");
   document.getElementById("rainTopEmpty").hidden=true;
   for(const id of ["rainStatus","aimsRainStatus","rainTopStatus"])document.getElementById(id).innerHTML='<span class="health">AIMS station tables · source accumulations · checked 28 Dec, 16:53 AEST</span><span class="countdown"><small>Next refresh</small><b>04:55</b></span>';
  });
  for(const [w,h] of [[1920,1080],[1363,768],[1536,864],[1280,720],[1280,620],[2560,1440],[390,844]]){
   await page.setViewportSize({width:w,height:h});
   for(const idx of [0,1,2]){
    const result=await page.evaluate(i=>{
     for(const [j,id] of ["rainBomPage","rainAimsPage","rainTopPage","rainStatus","aimsRainStatus","rainTopStatus"].entries())document.getElementById(id).hidden=j%3!==i;
     const panel=document.querySelector("#rain .body"),visible=document.querySelector("#rain .rain-page:not([hidden])"),b=panel.getBoundingClientRect();
     const clipped=[...visible.querySelectorAll(".hero,.hero>*,.metrics>div,.metrics>div>*,.rain-top-heading,.rain-top-rows,.rain-top-rows li,.rain-top-rows li>*")].filter(e=>{const r=e.getBoundingClientRect();return r.top<b.top-1||r.bottom>b.bottom+1||r.left<b.left-1||r.right>b.right+1||(e.scrollWidth>e.clientWidth+1&&getComputedStyle(e).textOverflow!=="ellipsis")}).map(e=>e.textContent);
     const overlap=[...visible.querySelectorAll(".rain-top-rows li")].map(e=>{const r=e.getBoundingClientRect();return [...e.children].some(c=>{const a=c.getBoundingClientRect();return a.top<r.top-1||a.bottom>r.bottom+1||a.left<r.left-1||a.right>r.right+1})});
     const row=visible.querySelector(".rain-top-rows li"),name=row?.querySelector(".rain-top-name"),reading=row?.querySelector(".rain-top-amount");
     return {clipped,overlap,scroll:panel.scrollHeight,height:panel.clientHeight,visible:visible.id,heading:visible.querySelector(".rain-top-heading")?.textContent,nameFont:name?parseFloat(getComputedStyle(name).fontSize):0,readingFont:reading?parseFloat(getComputedStyle(reading).fontSize):0,nameUsesFullWidth:name?name.getBoundingClientRect().width>=row.getBoundingClientRect().width*.85:false};
    },idx);
    console.log(w,h,idx,result);assert.deepEqual(result.clipped,[]);assert(!result.overlap.some(Boolean));if(idx===2){assert.equal(result.overlap.length,5);assert.match(result.heading,/^Top 5 · Since 9 am/);assert(result.nameUsesFullWidth);assert(result.readingFont>result.nameFont);if(w>=1920&&h>=1080)assert(result.nameFont>=18,"Wall-sized gauge names must remain legible");if(w===1920&&h===1080){assert(result.nameFont<=20,"1080p gauge names must leave breathing room");assert(result.readingFont<=23,"1080p readings must not crowd the row");}}
    assert(result.scroll<=result.height+1);
   }
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1)});
