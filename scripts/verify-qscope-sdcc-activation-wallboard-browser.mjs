// Scoped production-package check: all existing panels remain mounted and the
// two SDCC panels poll actual public records without relying on other feeds.
import assert from "node:assert/strict";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";
import {resolve,extname} from "node:path";
import {chromium} from "playwright";
const root=resolve("_site"),mime={".html":"text/html",".js":"text/javascript",".css":"text/css",".json":"application/json",".svg":"image/svg+xml"};
const server=createServer(async(req,res)=>{
 try{
  const path=resolve(root,"."+new URL(req.url,"http://localhost").pathname);
  if(!path.startsWith(root+"/"))throw Error("invalid path");
  const body=await readFile(path);
  res.writeHead(200,{"Content-Type":mime[extname(path)]||"application/octet-stream"});res.end(body);
 }catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const origin="http://127.0.0.1:"+server.address().port;
const browser=await chromium.launch({headless:true});
try{
 for(const viewport of [{width:1920,height:1080},{width:1280,height:720},{width:390,height:844}]){
  const page=await browser.newPage({viewport});
  try{
   // No unrelated source requests: check only the newly scoped real feeds.
   await page.route("**/*",route=>{
    const url=route.request().url();
    return url.startsWith(origin+"/")||url.startsWith("https://services-ap1.arcgis.com/4z1c8UDtmlbV0cw9/arcgis/rest/services/")?route.continue():route.abort();
   });
   const requests=[];
   page.on("request",request=>{if(request.url().startsWith("https://services-ap1.arcgis.com/"))requests.push(request.url());});
   await page.goto(origin+"/dashboard.html",{waitUntil:"domcontentloaded"});
   await page.waitForFunction(()=>["ddmg","ldmg"].every(k=>document.querySelector("#"+k+"ActivationStatus .health")?.dataset.kind==="ok"),{},{timeout:45000});
   assert.equal(await page.locator(".board>.panel").count(),10);
   for(const id of ["power","warnings","cyclones","winds","floods","rain","aep","roads"])assert.equal(await page.locator("#"+id).count(),1);
   for(const kind of ["ddmg","ldmg"]){
    assert.equal(await page.locator("#"+kind+"ActivationStatus .countdown").count(),1);
    assert.equal(await page.locator("#"+kind+"ActivationRows").count(),1);
   }
   assert.equal(requests.filter(x=>x.includes("District_Disaster_Management_Groups_DDMG_Boundary_Status_Url")).length,1);
   assert.equal(requests.filter(x=>x.includes("Local_Disaster_Management_Groups_LDMG_Boundary_Status_Url")).length,1);
   assert(requests.every(x=>new URL(x).searchParams.get("returnGeometry")==="false"));
   const layout=await page.evaluate(()=>{
    const r=id=>{const x=document.getElementById(id).getBoundingClientRect();return {left:x.left,right:x.right,top:x.top,bottom:x.bottom};};
    return {d:r("ddmgActivations"),l:r("ldmgActivations"),p:r("power"),width:document.documentElement.scrollWidth};
   });
   assert(layout.width<=viewport.width+1,"horizontal overflow");
   if(viewport.width>=1280){
    assert.equal(layout.d.left,layout.l.left);
    assert(layout.d.bottom<=layout.l.top&&layout.d.right<=layout.p.left,"left aligned activation panels");
   }else assert(layout.d.bottom<=layout.l.top&&layout.l.bottom<=layout.p.top,"mobile activation groups listed first");
   console.log("SDCC activation live browser layout PASS",viewport);
  }finally{await page.close();}
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
