// One-shot read-only public source investigation; no address sweeps or accounts.
import {chromium} from "playwright";
import {writeFile} from "node:fs/promises";
const providers=[
 {name:"Telstra",url:"https://www.telstra.com.au/outages",hosts:["telstra.com.au","telstra.com"]},
 {name:"Optus",url:"https://www.optus.com.au/living-network/service-status",hosts:["optus.com.au","spatialbuzz.net"]},
 {name:"Optus direct checker",url:"https://opt-au.spatialbuzz.net/cust/6E867DF0/au-opt-integration-health-iframe-src.html?origin=https%3A%2F%2Fwww.optus.com.au",hosts:["optus.com.au","spatialbuzz.net"]}
];
const hostAllowed=(host,roots)=>roots.some(root=>host===root||host.endsWith("."+root));
const cleanPath=url=>{const u=new URL(url);return u.origin+u.pathname.replace(/\/(customer|auth)\/[^/]+/gi,"/$1/[redacted]").split("/").map(p=>p.length>32||/^[a-f0-9]{24,}$/i.test(p)?"[redacted]":p).join("/");};
const relevant=/outage|incident|fault|network.?status|maintenance|disruption|service.?status|spatialbuzz|coverage/i;
function shape(data,depth=0){
 if(depth>3)return Array.isArray(data)?"array":typeof data;
 if(Array.isArray(data))return {length:data.length,item:data.length?shape(data[0],depth+1):null};
 if(data&&typeof data==="object")return Object.fromEntries(Object.keys(data).slice(0,30).map(k=>[k,shape(data[k],depth+1)]));
 return data===null?"null":typeof data;
}
const browser=await chromium.launch({headless:true});
const report={schema:"qscope-telecom-source-probe-v1",operational:false,checkedUtc:new Date().toISOString(),providers:[]};
// Exact NAT URL observed in the previous successful browser test. This
// independent request runs even if the public form selectors do not match.
const nationalUrl="https://prod.okapi.ogw.evolve.okapi.telstra.com/tcom-ext/v1/outages/global-outage?state=NAT";
try{
 const response=await fetch(nationalUrl,{headers:{Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
 const evidence={status:response.status,contentType:response.headers.get("content-type")};
 if(response.ok&&/json/i.test(evidence.contentType??"")){
   const payload=await response.json();
   evidence.shape=shape(payload);
   evidence.lastUpdated=typeof payload?.data?.last_updated==="string"?payload.data.last_updated.slice(0,80):null;
   evidence.massEventCount=Array.isArray(payload?.data?.mass_events)?payload.data.mass_events.length:null;
 }
 report.telstraIndependentNational=evidence;
}catch(e){report.telstraIndependentNational={error:String(e.message).slice(0,120)};}
console.log("TELSTRA_INDEPENDENT "+JSON.stringify(report.telstraIndependentNational));
try{
 for(const p of providers){
   const result={provider:p.name,url:p.url,requests:[],frames:[],controls:[]};
   const ctx=await browser.newContext();
   // Block third-party advertising, analytics and media; no data collection from them.
   await ctx.route("**/*",route=>["media","font"].includes(route.request().resourceType())?route.abort():route.continue());
   const page=await ctx.newPage(),pending=new Set(),seen=new Set();
   let globalRequest=null;
   page.on("response",response=>{
     const req=response.request(),u=new URL(response.url());
     if(!hostAllowed(u.hostname,p.hosts)||!["fetch","xhr"].includes(req.resourceType()))return;
     const endpoint=cleanPath(response.url()),method=req.method(),status=response.status(),type=response.headers()["content-type"]??"";
     // Only explicitly public state codes for the known Telstra global
     // endpoint may be recorded. Never reuse session/header tokens.
     if(p.name==="Telstra"&&u.hostname==="prod.okapi.ogw.evolve.okapi.telstra.com"&&u.pathname==="/tcom-ext/v1/outages/global-outage"&&method==="GET"&&status===200){
       const state=u.searchParams.get("state");
       result.globalStateObserved=state===null?"absent":/^[a-zA-Z ,]{0,40}$/.test(state)?state:"unrecognised";
       if(state!==null&&/^(?:NAT|QLD|NSW|VIC|TAS|SA|WA|NT|ACT|ALL|Australia|Queensland|national|null|undefined)?$/i.test(state)){
         result.globalState=state;
         globalRequest=new URL(u.origin+u.pathname);
         globalRequest.searchParams.set("state",state);
       }
     }
     const key=endpoint+"|"+method+"|"+status;
     if(seen.has(key)||result.requests.length>=80)return;
     seen.add(key);
     const record={endpoint,method,status,contentType:type,queryParameterNames:[...u.searchParams.keys()].filter(k=>/^[a-zA-Z_][a-zA-Z0-9_]{0,40}$/.test(k))};
     result.requests.push(record);
     if(!/json/i.test(type)||status!==200)return;
     const task=(async()=>{
       try{
         const b=await response.body();
         if(b.length>2000000){record.tooLarge=true;return;}
         const payload=JSON.parse(b.toString("utf8"));
         record.shape=shape(payload);
         record.outageTermsPresent=relevant.test(JSON.stringify(payload));
         // Public UI configuration metadata only. Do not retain tokens, URLs,
         // credentials, customer identifiers or internal analytics settings.
         if(p.name==="Optus direct checker"&&u.pathname.includes("/config/customer/")){
           const safeLabel=v=>typeof v==="string"?v.replace(/[^a-zA-Z0-9 ._()&+-]/g,"").slice(0,100):null;
           result.publicLayerLabels=(Array.isArray(payload.overlay_layers)?payload.overlay_layers:[]).map(l=>({name:safeLabel(l.layerName),group:safeLabel(l.group),subtitle:safeLabel(l.subtitle),legend:safeLabel(l.layerNameLegend)}));
           result.publicLayerGroups=(Array.isArray(payload.init_params?.cov_layer_groups)?payload.init_params.cov_layer_groups:[]).map(l=>({name:safeLabel(l.name),subtitle:safeLabel(l.subtitle)}));
         }
       }catch{record.parseError=true;}
     })();
     pending.add(task);task.finally(()=>pending.delete(task));
   });
   try{
     const res=await page.goto(p.url,{waitUntil:"domcontentloaded",timeout:35000});
     result.status=res?.status();
     await page.waitForTimeout(7000);
     result.frames=page.frames().map(f=>f.url()).filter(url=>{try{return hostAllowed(new URL(url).hostname,p.hosts);}catch{return false;}}).map(cleanPath);
     for(const frame of page.frames()){
       let host;try{host=new URL(frame.url()).hostname;}catch{continue;}
       if(!hostAllowed(host,p.hosts))continue;
       try{
         const controls=await frame.locator("input,select,button,[role=button],h1,h2,h3,a").evaluateAll(nodes=>nodes.filter(n=>n.getClientRects().length).map(n=>({tag:n.tagName,label:(n.getAttribute("aria-label")||n.getAttribute("placeholder")||n.innerText||"").trim().slice(0,100)})).filter(x=>x.label));
         result.controls.push(...controls.filter(x=>/outage|status|map|address|suburb|postcode|mobile|network|search/i.test(x.label)).slice(0,35));
       }catch{}
     }
     // Optus publishes a link to its public status checker. Follow only that
     // link, without submitting address, personal data, or fault reports.
     if(p.name==="Optus"){
       const link=page.getByRole("link",{name:/Optus status checker/i}).first();
       if(await link.count()){
         const href=await link.getAttribute("href");
         if(href){
           const target=new URL(href,page.url());
           if(target.protocol==="https:"&&hostAllowed(target.hostname,["spatialbuzz.net"])){
             result.checker=cleanPath(target.href);
             const res2=await page.goto(target.href,{waitUntil:"domcontentloaded",timeout:25000});
             result.checkerStatus=res2?.status();
             await page.waitForTimeout(7000);
           }
         }
       }
     }
     if(p.name==="Telstra"){
       // A single normal public suburb search, not a sweep or individual address.
       const suburb=page.getByRole("button",{name:"Suburb",exact:true}).filter({visible:true}).first();
       if(await suburb.count()&&await suburb.isVisible()){
         await suburb.click({timeout:5000});
         const fields=await page.locator("input,select,[role=combobox]").evaluateAll(ns=>ns.filter(n=>n.getClientRects().length).map(n=>({tag:n.tagName,type:n.getAttribute("type"),role:n.getAttribute("role"),placeholder:n.getAttribute("placeholder"),aria:n.getAttribute("aria-label"),name:n.getAttribute("name")})));
         result.suburbFields=fields;
         const input=page.locator('input[placeholder*="suburb" i],input[aria-label*="suburb" i],input[role="combobox"],input[placeholder*="postcode" i]').filter({visible:true}).first();
         if(await input.count()){
           await input.fill("Townsville",{timeout:5000});
           await page.waitForTimeout(1800);
           const option=page.getByText(/Townsville.*(?:QLD|4810)/i).filter({visible:true}).first();
           if(await option.count()&&await option.isVisible()){
             await option.click({timeout:5000});
             const search=page.getByRole("button",{name:"Search",exact:true}).first();
             if(await search.count()&&await search.isEnabled())await search.click({timeout:5000});
             result.publicSuburbSearch="Townsville QLD";
             await page.waitForTimeout(5000);
           }
         }
       }
       if(globalRequest){
         // Independent cookie-free fetch of the exact observed URL. No API keys
         // or browser session credentials are copied. Do not retry refusals.
         try{
           const response=await fetch(globalRequest,{headers:{Accept:"application/json"},redirect:"error",signal:AbortSignal.timeout(15000)});
           const direct={status:response.status,contentType:response.headers.get("content-type")};
           if(response.ok&&/json/i.test(direct.contentType??"")){
             const payload=await response.json();
             direct.shape=shape(payload);
             direct.lastUpdated=typeof payload?.data?.last_updated==="string"?payload.data.last_updated.slice(0,80):null;
             direct.massEventCount=Array.isArray(payload?.data?.mass_events)?payload.data.mass_events.length:null;
           }
           result.directGlobal=direct;
         }catch(e){result.directGlobal={error:String(e.message).slice(0,120)};}
       }
     }
     if(p.name==="Optus direct checker"){
       // Inspect visible public map controls and attempt ordinary zoom-out.
       // Do not alter radius parameters, tokens or internal request routes.
       result.mapControls=await page.locator("button,[role=button],input,select,[role=checkbox],a").evaluateAll(ns=>ns.filter(n=>n.getClientRects().length).map(n=>({label:(n.getAttribute("aria-label")||n.getAttribute("title")||n.innerText||"").trim().slice(0,100)})).filter(x=>/map|zoom|outage|planned|unplanned|network|layer|coverage|state|region/i.test(x.label)).slice(0,60));
       const zoomOut=page.getByRole("button",{name:/zoom out/i}).filter({visible:true}).first();
       let zoomSteps=0;
       if(await zoomOut.count()){
         for(let i=0;i<4;i++){
           if(!await zoomOut.isEnabled())break;
           await zoomOut.click({timeout:4000});
           zoomSteps++;
           await page.waitForTimeout(900);
         }
       }
       result.zoomOutSteps=zoomSteps;
       await page.waitForTimeout(2500);
       // Inspect the public form only; never call token-bound API routes directly.
       result.publicFields=await page.locator("input,select,[role=combobox]").evaluateAll(ns=>ns.filter(n=>n.getClientRects().length).map(n=>({tag:n.tagName,placeholder:n.getAttribute("placeholder"),aria:n.getAttribute("aria-label"),role:n.getAttribute("role")})));
       const input=page.locator('input[placeholder*="address" i],input[placeholder*="location" i],input[placeholder*="suburb" i],input[role="combobox"]').filter({visible:true}).first();
       if(await input.count()){
         await input.fill("Townsville QLD",{timeout:5000});
         await page.waitForTimeout(2000);
         const opt=page.getByText(/Townsville.*(?:Queensland|QLD|4810)/i).filter({visible:true}).first();
         if(await opt.count()){
           await opt.click({timeout:5000});
           result.publicSuburbSearch="Townsville QLD";
           await page.waitForTimeout(5000);
         }
       }
     }
     await Promise.allSettled([...pending]);
   }catch(e){result.error=String(e.message).split("\n")[0].slice(0,180);}
   report.providers.push(result);
   console.log(JSON.stringify(result));
   await ctx.close();
 }
}finally{await browser.close();await writeFile("telecom-public-source-evidence.json",JSON.stringify(report,null,2));}
