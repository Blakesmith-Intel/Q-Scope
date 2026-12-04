// Read-only evidence collection from public dashboards, no login or guessed API.
// Logs URL paths and JSON structure only: no cookies, token/query values or headers.
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
const inventory="https://www.getready.qld.gov.au/during/find-your-local-council";
const directory="https://www.qld.gov.au/community/disasters-emergencies/disasters/resources-translations/local-government-disaster-dashboards";
const samples=[
 ["Tablelands","https://dashboard.trc.qld.gov.au/"],
 ["Redland","https://dashboard.redland.qld.gov.au/"],
 ["Burdekin","https://disaster.burdekin.qld.gov.au/"],
 ["Richmond","https://dashboard.richmond.qld.gov.au/"],
 ["Barcaldine","https://rapad.qitplus.com/barcaldine"]
];
const browser=await chromium.launch({headless:true});
const evidence={schema:"qscope-guardian-public-probe-v1",operational:false,checkedUtc:new Date().toISOString(),directory,inventory,results:[]};
function safePath(raw){try{const u=new URL(raw);return u.origin+u.pathname;}catch{return "";}}
function shape(x,depth=0){
 if(depth>=3)return Array.isArray(x)?"array":typeof x;
 if(Array.isArray(x))return {length:x.length,item:x.length?shape(x[0],depth+1):null};
 if(x&&typeof x==="object")return Object.fromEntries(Object.keys(x).slice(0,30).map(k=>[k,shape(x[k],depth+1)]));
 return x===null?"null":typeof x;
}
const water=/\b(water supply|water outage|water service|water disruption|water interruption|water quality|boil[ -]water|drinking[ -]water|do not consume|do not use water)\b/i;
try{
 const ctx=await browser.newContext({ignoreHTTPSErrors:false});
 const page=await ctx.newPage();
 try{
   await page.goto(inventory,{waitUntil:"domcontentloaded",timeout:30000});
   const rows=await page.locator("h2").evaluateAll(nodes=>nodes.map(h=>{
     const p=h.parentElement?.innerText??"";
     return {name:h.innerText.trim(),url:p.match(/https?:\/\/[^\s]+/)?.[0]??null};
   }).filter(r=>/council/i.test(r.name)&&r.url));
   evidence.directoryRows=rows;
 }catch(e){evidence.directoryError=String(e.message).slice(0,200);}
 await ctx.close();
 for(const [lga,url] of samples){
   const context=await browser.newContext();
   const page=await context.newPage();
   const result={lga,url,requests:[],waterLabels:[],guardian:false};
   const pending=new Set(),seen=new Set();
   page.on("response",response=>{
     const req=response.request(),resource=req.resourceType();
     if(!["fetch","xhr"].includes(resource))return;
     if(req.method()!=="GET"&&req.method()!=="POST")return;
     const endpoint=safePath(response.url()),type=response.headers()["content-type"]??"";
     if(!endpoint||seen.has(endpoint+"|"+response.status()+"|"+req.method()))return;
     seen.add(endpoint+"|"+response.status()+"|"+req.method());
     const record={endpoint,method:req.method(),status:response.status(),contentType:type};
     result.requests.push(record);
     if(!/json/i.test(type)||response.status()!==200)return;
     const task=(async()=>{
       try{
         const bytes=await response.body();
         if(bytes.length>1500000){record.bodyTooLarge=true;return;}
         const data=JSON.parse(bytes.toString("utf8"));
         record.shape=shape(data);record.waterTermsPresent=water.test(JSON.stringify(data));
       }catch(e){record.parseError=true;}
     })();
     pending.add(task);task.finally(()=>pending.delete(task));
   });
   try{
     const res=await page.goto(url,{waitUntil:"domcontentloaded",timeout:30000});
     result.status=res?.status();
     result.finalUrl=safePath(page.url());
     await page.waitForTimeout(6000);
     const body=await page.locator("body").innerText({timeout:5000});
     result.guardian=/QIT Plus|Guardian/i.test(body);
     // Capture displayed category headings only, not personal notice details.
     const controls=await page.locator("a,button,[role=button],h2,h3,h4").evaluateAll(nodes=>nodes.map(n=>n.innerText?.trim()).filter(Boolean).filter(s=>s.length<=100));
     result.waterLabels=[...new Set(controls.filter(s=>water.test(s)))].slice(0,25);
     // Public, visible category control only. Never submit forms or sign in.
     const candidate=page.getByRole("button",{name:/^(water|water outages|water service interruptions|water notices|water supply)$/i}).first();
     if(await candidate.count()&&await candidate.isVisible()){
       await candidate.click({timeout:5000});await page.waitForTimeout(3000);
       result.openedPublicWaterCategory=true;
     }
     await Promise.allSettled([...pending]);
   }catch(e){result.error=String(e.message).slice(0,200);}
   evidence.results.push(result);
   console.log(JSON.stringify(result));
   await context.close();
 }
}finally{await browser.close();await writeFile("guardian-public-water-evidence.json",JSON.stringify(evidence,null,2));}
