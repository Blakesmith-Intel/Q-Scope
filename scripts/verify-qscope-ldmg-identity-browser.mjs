// Actual production wallboard package; controlled SDCC fixture, no changes to
// official feed data and no dependence on its current activation pattern.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {resolve,extname} from 'node:path';
import {chromium} from 'playwright';
import {LDMG_IDENTITY_REGISTER} from '../frontend/src/context-layers/qscope-ldmg-identity-v1.js';
const root=resolve('_site'),mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml'};
const server=createServer(async(req,res)=>{
 try{const file=resolve(root,'.'+new URL(req.url,'http://localhost').pathname);if(!file.startsWith(root+'/'))throw Error('path');const data=await readFile(file);res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});res.end(data);}catch{res.writeHead(404);res.end();}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const origin='http://127.0.0.1:'+server.address().port,browser=await chromium.launch({headless:true});
try{
 for(const [viewport,conflict] of [[{width:1920,height:1080},false],[{width:1280,height:720},false],[{width:390,height:844},false],[{width:1363,height:768},true]]){
  const page=await browser.newPage({viewport}),requests=[],errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  try{
   await page.route('**/*',route=>{
    const url=route.request().url();if(url.startsWith(origin+'/'))return route.continue();
    if(url.includes('Local_Disaster_Management_Groups_LDMG_Boundary_Status_Url')){
     requests.push(url);
     return route.fulfill({json:{features:LDMG_IDENTITY_REGISTER.map(r=>({attributes:{LGA_CODE:Number(r.code),LGA_NAME:r.activationName,Status:r.jointName?(r.code==='6960'&&conflict?'Alert':'Stand Up'):r.code==='7300'?'Lean Forward':'Not Activated'}}))},headers:{'Access-Control-Allow-Origin':'*'}});
    }
    if(url.includes('District_Disaster_Management_Groups_DDMG_Boundary_Status_Url')){
     requests.push(url);return route.fulfill({json:{features:[{attributes:{PROP_DD:'Cairns',Status:'Stand Up'}},...Array.from({length:22},(_,i)=>({attributes:{PROP_DD:'Fixture '+i,Status:'Not Activated'}}))]},headers:{'Access-Control-Allow-Origin':'*'}});
    }
    return route.abort();
   });
   await page.goto(origin+'/dashboard.html',{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>document.querySelector('#ddmgActivationStatus .health')?.dataset.kind==='ok'&&document.querySelector('#ldmgActivationRows .activation-name'));
   const left=page.locator('#ldmgActivationRows');
   assert.equal(await page.locator('#ddmgActivationRows .activation-name').allTextContents().then(x=>x.join(',')),'Cairns');
   if(conflict){
    const unresolved=left.locator('[data-stage="Unverified"]');await unresolved.waitFor();
    assert.match(await unresolved.innerText(),/Torres Strait · Conflicting/);
    assert.equal(await unresolved.locator('.activation-name').count(),2);
    assert.equal(await left.locator('[data-stage="Stand Up"]').count(),0);
    assert.equal(await page.locator('#ldmgActivationStatus .health').getAttribute('data-kind'),'warning');
   }else{
    const standUp=left.locator('[data-stage="Stand Up"]');await standUp.waitFor();
    assert.deepEqual(await standUp.locator('.activation-name').allTextContents(),['Torres Strait']);
    assert.equal(await standUp.locator('h3 b').textContent(),'1');
    assert.match(await standUp.locator('.activation-name').getAttribute('title'),/Combined LDMG: TORRES \+ TORRES STRAIT ISLAND/);
    assert.equal(await page.locator('#ldmgActivationStatus .health').getAttribute('data-kind'),'ok');
    assert.match(await page.locator('#ldmgActivationStatus').innerText(),/77 groups checked/);
   }
   assert.equal(requests.length,2);assert(requests.every(u=>new URL(u).searchParams.get('returnGeometry')==='false'));
   const fit=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1);assert(fit,'No horizontal overflow');
   assert.deepEqual(errors,[]);
   console.log('PASS packaged joint LDMG layout and source provenance',viewport,'conflict',conflict);
  }finally{await page.close();}
 }
}finally{await browser.close();await new Promise(r=>server.close(r));}
