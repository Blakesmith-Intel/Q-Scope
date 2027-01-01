const {chromium}=require("playwright"),fs=require("fs"),assert=require("assert/strict");
(async()=>{
 const html=fs.readFileSync("frontend/dashboard.html","utf8").replace(/<link rel="stylesheet"[^>]*>/,"<style>"+fs.readFileSync("frontend/src/qscope-wallboard-v1.css","utf8")+"</style>").replace(/<script type="module"[^>]*><\/script>/,"");
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:["--no-sandbox"]});
 try{
  const page=await browser.newPage();await page.setContent(html);
  await page.evaluate(()=>{
   const set=(id,text)=>document.getElementById(id).textContent=text;
   const metrics=(id,rows)=>document.getElementById(id).innerHTML=rows.map(([a,b,colour])=>"<div><span>"+a+"</span><b style=\"color:"+(colour||"")+"\">"+b+"</b></div>").join("");
   set("windPeak","129 km/h");document.getElementById("windPeak").style.color="#ff777f";set("windStation","Very Long Queensland Station Name · peak at 16:30 AEST");
   metrics("windRows",[["Qualifying stations","100"],["Destructive","100","#ff777f"],["Damaging","100","#ffab59"],["Sustained gale","100","#ffe078"]]);
   set("aimsWindPeak","103 km/h");document.getElementById("aimsWindPeak").style.color="#ff777f";set("aimsWindStation","Agincourt Reef Number 3 · 16:30 AEST");
   metrics("aimsWindRows",[["Wind stations current","11/11"],["Destructive mean","6","#ff777f"],["Sustained gale","5","#ffe078"],["Lowest station air pressure","1008.0 hPa"]]);
   set("aimsPressureStation","Bramble Cay · 16:30 AEST");
   for(const id of ["windStatus","aimsStatus"])document.getElementById(id).innerHTML='<span class="health">AIMS research observations · 11/11 wind · 11/11 pressure · checked 28 Dec, 16:39 AEST</span><span class="countdown"><small>Next refresh</small><b>04:55</b></span>';
  });
  for(const [w,h] of [[1920,1080],[1363,768],[1536,864],[1280,720],[1280,620],[2560,1440],[390,844]]){
   await page.setViewportSize({width:w,height:h});
   for(const idx of [0,1]){
    const result=await page.evaluate(i=>{
     for(const [j,id] of ["windBomPage","windAimsPage","windStatus","aimsStatus"].entries())document.getElementById(id).hidden=j%2!==i;
     const panel=document.querySelector("#winds .body"),visible=document.querySelector("#winds .wind-page:not([hidden])"),b=panel.getBoundingClientRect();
     const clipped=[...visible.querySelectorAll(".hero,.hero>*,.metrics>div,.metrics>div>*,.note"),document.getElementById("windPager")].filter(e=>{const r=e.getBoundingClientRect();return r.top<b.top-1||r.bottom>b.bottom+1||r.left<b.left-1||r.right>b.right+1||e.scrollWidth>e.clientWidth+1}).map(e=>e.textContent);
     return {clipped,scroll:panel.scrollHeight,height:panel.clientHeight,visible:visible.id};
    },idx);
    console.log(w,h,idx,result);assert.deepEqual(result.clipped,[]);
    assert(result.scroll<=result.height+1);
   }
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exit(1)});
