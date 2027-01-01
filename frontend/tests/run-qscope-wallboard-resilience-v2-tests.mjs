import assert from "node:assert/strict";
import {parseActivationResponse,refreshActivation,readActivationCache,writeActivationCache,reconcileActivationSnapshot,mergeActivationNotices,mergeActivationMirror,activationPanelMessage} from "../src/qscope-sdcc-activation-v1.js";
import {wallboardWarningDetails} from "../src/qscope-wallboard-warning-details-v1.js";
import {parseBomCapProductNotice} from "../src/context-layers/bom-warning-cap-source-v1.js";
import {parseCouncilNotice,parsePoliceRss,councilLinks} from "../../relay/sdcc-activation-relay-v1.js";
const now=Date.parse("2026-12-28T00:00:00Z"),older=now-3600000;
const d=(PROP_DD,Status)=>({attributes:{PROP_DD,Status}});
const raw={features:[d("Cairns","Lean Forward"),d("Townsville","Not Activated"),...Array.from({length:21},(_,i)=>d("Group "+i,"Not Activated"))]};
const original=parseActivationResponse("ddmg",raw,{checkedAt:older});
const memory=new Map(),storage={getItem:k=>memory.get(k),setItem:(k,v)=>memory.set(k,v)};
const first=reconcileActivationSnapshot(null,original);
writeActivationCache("ddmg",first,storage);
const cached=readActivationCache("ddmg",storage,now);
assert.equal(cached.mode,"retained");assert.equal(cached.rows[0].verifiedAt,older);assert.equal(cached.records.length,23);
assert.equal(readActivationCache("ldmg",storage,now),null);
const bad=async()=>({ok:false,status:503});
const retained=await refreshActivation("ddmg",cached,{fetcher:bad,now:()=>now,storage});
assert.equal(retained.rows[0].status,"Lean Forward");assert.match(activationPanelMessage(retained),/retained/);
assert.equal(await refreshActivation("ldmg",null,{fetcher:bad,now:()=>now,storage}),null);
const relay=async url=>url.includes("/sdcc-activations?")?{ok:true,json:async()=>({schema:"QScopeSDCCActivationV1",kind:"ddmg",checkedAt:now,payload:raw})}:{ok:false,status:503};
const restored=await refreshActivation("ddmg",cached,{fetcher:relay,now:()=>now,storage});
assert.equal(restored.mode,"primary");assert.equal(restored.transport,"relay");
const mirror={schema:"QScopePublicActivationMirrorV1",publishedAt:now,datasets:{ddmg:{schema:"QScopeSDCCActivationV1",kind:"ddmg",checkedAt:now-60000,payload:raw}},notices:{}};
const mirrorFetcher=async url=>url.includes("/sdcc-activation-data-v1/")?{ok:true,json:async()=>mirror}:{ok:false,status:503};
const mirrored=await refreshActivation("ddmg",cached,{fetcher:mirrorFetcher,now:()=>now,storage});
assert.equal(mirrored.mode,"mirror");assert.equal(mirrored.rows[0].transport,"mirror");
assert.equal(mirrored.rows[0].verifiedAt,now-60000);
assert.equal(mergeActivationMirror("ddmg",restored,mirror,{now}),restored);
assert.equal(mergeActivationMirror("ddmg",cached,{datasets:{ddmg:{...mirror.datasets.ddmg,checkedAt:now-21*60000}}},{now}),cached);
const partial=parseActivationResponse("ddmg",{features:[d("Townsville","Alert"),d("Cairns","No Status")]},{checkedAt:now});
assert.equal(reconcileActivationSnapshot(cached,partial).rows.length,2);
const absent=parseActivationResponse("ddmg",{features:raw.features.filter(x=>x.attributes.PROP_DD!=="Cairns").concat(d("New Group","Not Activated"))},{checkedAt:now});
assert.equal(reconcileActivationSnapshot(cached,absent).partial,true);
assert.equal(reconcileActivationSnapshot(cached,absent).rows[0].name,"Cairns");
const clear=parseActivationResponse("ddmg",{features:raw.features.map(x=>d(x.attributes.PROP_DD,"Not Activated"))},{checkedAt:now});
assert.equal(reconcileActivationSnapshot(cached,clear).rows.length,0);
const notice={name:"Cairns",status:"Stand Up",source:"QPS public news",sourceType:"QPS",sourceUrl:"https://mypolice.qld.gov.au/news/2026/12/28/test/",verifiedAt:now-1000};
assert.equal(mergeActivationNotices(cached,[notice],{now}).rows[0].status,"Stand Up");
assert.equal(mergeActivationNotices(cached,[{...notice,verifiedAt:older-1}],{now}).rows[0].status,"Lean Forward");
assert.equal(mergeActivationNotices(cached,[notice,{...notice,status:"Stand Down"}],{now}).rows[0].status,"Lean Forward");
assert.equal(mergeActivationNotices(null,[{...notice,verifiedAt:now-49*3600000}],{now}).rows.length,0);
const qps=(text)=>'<rss><channel><title>Queensland Police News</title><item><title>Weather update</title><link>'+notice.sourceUrl+'</link><pubDate>Sun, 27 Dec 2026 23:50:00 GMT</pubDate><content:encoded><![CDATA[<p>'+text+'</p>]]></content:encoded></item></channel></rss>';
assert.equal(parsePoliceRss(qps("The Cairns District Disaster Management Group has moved to Stand Up."),"ddmg")[0].status,"Stand Up");
assert.equal(parsePoliceRss(qps("If the Cairns District Disaster Management Group moves to Stand Up, further advice will be issued."),"ddmg").length,0);
assert.equal(parsePoliceRss(qps("The Cairns Local Disaster Management Group has moved to Stand Up."),"ddmg").length,0);
assert.equal(parsePoliceRss(qps("Disaster recovery funding has been activated."),"ddmg").length,0);
const council={name:"Whitsunday Regional Council",alias:"Whitsunday",groups:["WHITSUNDAY"],host:"www.whitsundayrc.qld.gov.au",prefix:"/news/",index:"https://www.whitsundayrc.qld.gov.au/news/"};
const html='<meta property="article:published_time" content="2026-12-27T23:50:00Z"><h1>Whitsunday LDMG moves to Alert</h1><p>Whitsunday Local Disaster Management Group has moved to Alert.</p>';
assert.equal(parseCouncilNotice(html,council,council.index)[0].status,"Alert");
assert.equal(parseCouncilNotice("<h1>Whitsunday LDMG moves to Alert</h1>",council,council.index).length,0);
assert.deepEqual(councilLinks('<a href="https://bad.example/news/ldmg">LDMG</a><a href="/news/ldmg-activation">LDMG</a>',council),["https://www.whitsundayrc.qld.gov.au/news/ldmg-activation"]);
const xml='<alert><identifier>AusBoM-IDQ21037-2026-12-27T23:50:00Z</identifier><sender>CAP.Message@bom.gov.au</sender><sent>2026-12-27T23:50:00Z</sent><status>Actual</status><msgType>Alert</msgType><info><event>Weather</event><senderName>Bureau of Meteorology</senderName><headline>Severe Weather Warning for Peninsula</headline><description>Heavy rainfall totals of 100 mm are possible. Wind gusts to 90 km/h may occur.</description><expires>2026-12-28T07:00:00Z</expires><area><areaDesc>Peninsula</areaDesc></area></info></alert>';
const cap=parseBomCapProductNotice(xml,{nowMs:now});assert.equal(cap.productCode,"IDQ21037");assert.match(cap.description,/100 mm/);
assert.equal(parseBomCapProductNotice(xml.replace("Severe Weather Warning for Peninsula","General weather forecast"),{nowMs:now}),null);
const poly={productCode:"IDQ21037",official:true,expiresUtc:cap.expiresUtc,hazardAssessment:{hazards:["Heavy rainfall"],highEnd:["Intense rainfall"]},ldmgStatus:"verified",ddmgStatus:"verified",ldmgs:["Cook Shire"],ddmgs:["CAIRNS"]};
const details=wallboardWarningDetails("IDQ21037",{...cap,status:"active"},[poly],{now});
assert.equal(details.keyLines.length,2);assert.match(details.keyLines[0],/100 mm/);assert.deepEqual(details.lg,["Cook Shire"]);assert.deepEqual(details.hazards,[],"Narrative and polygons must not supply wallboard hazards");
const without=wallboardWarningDetails("IDQ21037",{...cap,status:"active",description:""},[poly],{now});assert.equal(without.bulletin,null);assert.deepEqual(without.hazards,[]);
assert.equal(wallboardWarningDetails("IDQ21037",{...cap,status:"listed-active"},[],{now}).bulletin,null);
console.log("PASS activation persistence, independent relay, partial data, explicit negative, dated fallback, QPS/council parsers and advisory details");

// Static display: explicitly published schedule, source edition matching,
// synonym deduplication, bounded cancellation and no track-only resurrection.
const {compactNextIssue,compactHazards,staticWeatherWarning,staticCycloneWarning,isFinalCycloneAdvice,reconcileWallboardCyclones,verifiedFinalWeatherWarning,weatherHazardsFromHeader,verifiedSoftWeatherWarning,wallboardWeatherProduct,createStaticWarningDeck}=await import('../src/qscope-wallboard-warning-details-v1.js');
const {verifyOriginalWarningNextIssue,verifyOriginalWarningHeader,fetchOriginalWarningNextIssue}=await import('../../relay/bom-warning-ftp-v1.js');
const originalXml='<product><amoc><source><sender>Australian Government Bureau of Meteorology</sender></source><identifier>IDQ21037</identifier><status>O</status><issue-time-utc>2026-12-27T23:50:00Z</issue-time-utc><phase>NEW</phase></amoc><warning><warning-info><text type="warning_next_issue">The next Severe Weather Warning will be issued by 5:00 pm AEST Monday.</text></warning-info></warning></product>';
const originalSchedule=verifyOriginalWarningNextIssue('IDQ21037',originalXml,cap.issuedUtc);assert.deepEqual(originalSchedule,{text:'The next Severe Weather Warning will be issued by 5:00 pm AEST Monday.',final:false});
assert.equal(verifyOriginalWarningNextIssue('IDQ21038',originalXml,cap.issuedUtc),null);
assert.equal(verifyOriginalWarningNextIssue('IDQ21037',originalXml,new Date(now).toISOString()),null);
assert.equal(verifyOriginalWarningNextIssue('IDQ21037',originalXml.replace('Government Bureau','Government Office'),cap.issuedUtc),null);
const terminalXml=originalXml.replace('NEW','CAN').replace(originalSchedule.text,'No further warnings will be issued.');assert.equal(verifyOriginalWarningNextIssue('IDQ21037',terminalXml,cap.issuedUtc).final,true);
assert.equal(verifyOriginalWarningNextIssue('IDQ21037',terminalXml.replace('CAN','NEW'),cap.issuedUtc).final,false);
const p={...cap,status:'active',bulletinIssuedUtc:cap.issuedUtc,nextIssue:originalSchedule.text,nextIssueSource:'https://www.bom.gov.au/fwo/IDQ21037.xml',nextIssueIssuedUtc:cap.issuedUtc};
const model=staticWeatherWarning('IDQ21037','Severe weather',p,[poly],{now});assert.equal(model.id,'IDQ21037');assert.equal(model.next,'By 5:00 pm AEST Monday.');assert.equal(model.groups[0].label,'DDMG');assert.deepEqual(model.groups[1].names,['Cook Shire']);
assert.equal(staticWeatherWarning('IDQ21037','Severe weather',{...p,nextIssueIssuedUtc:new Date(now).toISOString()},[poly],{now}).next,'Not published / verified');assert.equal(staticWeatherWarning('IDQ21037','Severe weather',{...p,nextIssue:undefined},[poly],{now}).next,'Not published / verified');
assert.deepEqual(compactHazards(['Heavy rainfall','Heavy Rain','Intense Rain','Intense rainfall','Damaging wind gusts','Damaging winds']),['Heavy rainfall','Intense rainfall','Damaging winds']);
assert.equal(verifiedFinalWeatherWarning('IDQ21037',{...p,nextIssueFinal:true,nextIssue:'No further warnings will be issued.'}),true);assert.equal(verifiedFinalWeatherWarning('IDQ21037',{...p,nextIssueFinal:true,nextIssue:'No further warnings will be issued.',nextIssueIssuedUtc:new Date(now).toISOString()}),false);
// Scope the dashboard list to the exact, edition-matched public header. The
// separate CAP headline normally describes geography, not warning phenomena.
const headXml=originalXml.replace('<warning-info>','<warning-info><text type="warning_title">Severe Weather Warning</text><text type="warning_phenomena_summary">for HEAVY RAINFALL and DAMAGING WINDS</text>').replace('</warning-info>','</warning-info><area><forecast-period><text type="forecast">Heavy rainfall may lead to flash flooding. Large hailstones may also occur.</text></forecast-period></area>');
const header=verifyOriginalWarningHeader('IDQ21037',headXml,cap.issuedUtc);
assert.equal(header.phenomenaSummary,'for HEAVY RAINFALL and DAMAGING WINDS');
const withHeader={...p,warningHeader:header,warningHeaderSource:'https://www.bom.gov.au/fwo/IDQ21037.xml',warningHeaderIssuedUtc:cap.issuedUtc,description:'Heavy rainfall may lead to flash flooding and giant hail.'};
assert.deepEqual(staticWeatherWarning('IDQ21037','Severe weather',withHeader,[poly],{now,dangerous:3}).hazards,['Heavy rainfall','Damaging winds']);
assert.deepEqual(staticWeatherWarning('IDQ21037','Severe weather',{...withHeader,warningHeaderIssuedUtc:new Date(now).toISOString()},[poly],{now}).hazards,[]);
assert.deepEqual(staticWeatherWarning('IDQ21037','Severe weather',{...withHeader,warningHeaderSource:'https://example.com'},[poly],{now}).hazards,[]);
assert.deepEqual(weatherHazardsFromHeader('for HEAVY, LOCALLY INTENSE RAINFALL, DAMAGING WIND, LARGE HAILSTONES, GIANT HAIL, FLASH FLOODING and TORNADOES'),['Heavy rainfall','Intense rainfall','Damaging winds','Large hailstones','Giant hail','Flash flooding','Tornadoes']);
assert.deepEqual(weatherHazardsFromHeader('for DESTRUCTIVE WINDS, STORM SURGE, COASTAL INUNDATION and DANGEROUS SURF'),['Destructive winds']);
assert.deepEqual(weatherHazardsFromHeader('for DESTRUCTIVE WINDS and HEAVY RAINFALL'),['Heavy rainfall','Destructive winds']);
assert.deepEqual(weatherHazardsFromHeader('for DAMAGING, LOCALLY DESTRUCTIVE WINDS and HEAVY RAINFALL'),['Heavy rainfall','Damaging winds','Destructive winds']);
assert.deepEqual(weatherHazardsFromHeader('for DAMAGING TO VERY DESTRUCTIVE WINDS'),['Damaging winds','Very destructive winds']);
assert.deepEqual(weatherHazardsFromHeader('for VERY DESTRUCTIVE WINDS'),['Very destructive winds']);

assert.equal(verifyOriginalWarningHeader('IDQ21037',headXml,new Date(now).toISOString()),null);
assert.equal(verifyOriginalWarningHeader('IDQ21038',headXml,cap.issuedUtc),null);
assert.equal(verifyOriginalWarningHeader('IDQ21037',headXml.replace('Government Bureau','Government Office'),cap.issuedUtc),null);
// Actual detailed XML can exceed the CAP bound. This read stays bounded, but
// a 330 KB original warning must still yield the exact matched header.
const largeXml=headXml.replace('</area>','<!--'+'x'.repeat(330000)+'--></area>');
assert.equal(await fetchOriginalWarningNextIssue('IDQ21037',{fetchImpl:async()=>new Response(largeXml)}),largeXml);
assert.deepEqual(verifyOriginalWarningHeader('IDQ21037',largeXml,cap.issuedUtc),header);
const softText='Severe thunderstorms in the warning area have temporarily eased. However, redevelopment remains possible.';
const soft={...p,headline:'Severe Thunderstorm Warning for Queensland Anonymous Locale 1',description:softText,
 warningHeader:{title:'Severe Thunderstorm Warning - Southeast Queensland',phenomenaSummary:'',firstForecast:softText},
 warningHeaderSource:'https://www.bom.gov.au/fwo/IDQ21035.xml',warningHeaderIssuedUtc:cap.issuedUtc};
assert(verifiedSoftWeatherWarning('IDQ21035',soft,{now}));
assert.equal(wallboardWeatherProduct('IDQ21035',soft,{now}).status,'suspended');
assert(verifiedSoftWeatherWarning('IDQ21035',{...soft,warningHeader:undefined},{now}),"Explicit current CAP suspension remains usable when original XML is unavailable");
assert(!verifiedSoftWeatherWarning('IDQ21035',{...soft,description:'Other warning. '+softText,warningHeader:undefined},{now}));
assert(!verifiedSoftWeatherWarning('IDQ21035',{...soft,description:'A new warning.',warningHeader:{...soft.warningHeader,firstForecast:'A new warning. '+softText}},{now}));
assert(!verifiedSoftWeatherWarning('IDQ21035',{...soft,warningHeader:{...soft.warningHeader,phenomenaSummary:'for DESTRUCTIVE WINDS'}},{now}));
assert(!verifiedSoftWeatherWarning('IDQ21035',{...soft,status:'listed-active'},{now}));
assert.equal(wallboardWeatherProduct('IDQ21035',{...soft,expiresUtc:new Date(now-1).toISOString()},{now}).status,'unavailable');
assert.equal(wallboardWeatherProduct('IDQ21035',{...soft,description:'Severe thunderstorms are likely.',warningHeader:{...soft.warningHeader,phenomenaSummary:'for GIANT HAIL',firstForecast:'Severe thunderstorms are likely.'}},{now}).status,'active');
console.log('PASS exact warning-header allowlist, no narrative/geometry hazards, oversized original XML, verified soft suspension, expiry, and reissue');
const advisory={productId:'IDQ20023',systemId:'AU202627_04U',name:'Tropical Low 04U',headline:'Tropical low approaching the coast.',adviceNumber:'TROPICAL CYCLONE ADVICE NUMBER 18',issueUtc:cap.issuedUtc,expiresUtc:cap.expiresUtc,adviceUrl:'https://www.bom.gov.au/warning/tropical-cyclone-advice/IDQ20023',warningZone:'Cooktown to Cape Tribulation',watchZone:'None.',nextAdvice:'The next advice will be issued by 11:00 am AEST.',impacts:['DAMAGING WIND GUSTS are possible. Heavy rainfall may lead to flash flooding.']};
const finalAdvice={...advisory,issueUtc:new Date(now).toISOString(),warningZone:'None.',nextAdvice:'No further advices will be issued for this system.'};
assert(isFinalCycloneAdvice(finalAdvice));assert(!isFinalCycloneAdvice({...finalAdvice,warningZone:'Cooktown'}));assert(!isFinalCycloneAdvice({...finalAdvice,nextAdvice:'If the system weakens, no further advices will be issued.'}));
const snapshot=(adviceStatus,advices)=>({adviceStatus,trackStatus:'active',advices,storms:[{systemId:advisory.systemId,productId:'IDQ65002'}]});
const current=reconcileWallboardCyclones(null,snapshot('active',[advisory]),{now});assert.equal(current.advices.length,1);
const end=reconcileWallboardCyclones(current,snapshot('active',[finalAdvice]),{now});assert.equal(end.advices.length,0);assert.equal(end.confirmedClear,true);assert(end.cancelled.IDQ20023);
assert.equal(reconcileWallboardCyclones(end,snapshot('unavailable',[]),{now}).confirmedClear,false);assert.equal(reconcileWallboardCyclones(end,snapshot('active',[advisory]),{now}).advices.length,0);
const restarted={...advisory,issueUtc:new Date(now+60000).toISOString()};assert.equal(reconcileWallboardCyclones(end,snapshot('active',[restarted]),{now:now+60000}).advices.length,1);
const second={...advisory,productId:'IDQ20026',systemId:'AU202627_05U'};const multiple=reconcileWallboardCyclones(current,snapshot('active',[finalAdvice,second]),{now});assert.deepEqual(multiple.advices.map(x=>x.productId),['IDQ20026']);assert.equal(multiple.confirmedClear,false);
assert.equal(reconcileWallboardCyclones(current,snapshot('partial',[finalAdvice]),{now}).confirmedClear,false);
const cm=staticCycloneWarning({advice:advisory,areaGroups:{warning_area:{ddmgs:['CAIRNS'],ddmgStatus:'verified',ldmgs:['Cook Shire'],ldmgStatus:'verified'}}});assert.equal(cm.id,'IDQ20023 · Advice 18');assert(cm.hazards.includes('Damaging winds'));assert.deepEqual(cm.groups[1].names,['Cook Shire']);assert.equal(cm.groups.length,2);assert.equal(cm.next,'By 11:00 am AEST.');assert.equal(staticCycloneWarning({storm:{productId:'IDQ65002'}}),null);
console.log('PASS static summary fields, exact BoM next issue edition, distinct hazards, explicit final cancellation, stale replay, live reissue and multiple incidents');
// Deterministic display-height model: one card fits, multiple cards rotate,
// long area lists retain every name. A measured real browser is checked
// separately at production acceptance; this tests the pagination logic.
class DeckNode{
 constructor(tag='div'){this.tagName=tag.toUpperCase();this.children=[];this.dataset={};this.className='';this.value='';this.parent=null;this.clientHeight=0;this.clientWidth=340;}
 get textContent(){return this.value+this.children.map(x=>x.textContent).join(' ')}set textContent(v){this.value=String(v);this.children=[];}
 append(...xs){for(const n of xs){n.remove();n.parent=this;this.children.push(n);}}
 replaceChildren(...xs){for(const n of this.children)n.parent=null;this.children=[];this.append(...xs);}
 remove(){if(this.parent){const p=this.parent;p.children=p.children.filter(x=>x!==this);this.parent=null;}}
 cloneNode(deep){const n=new DeckNode(this.tagName);n.className=this.className;n.value=this.value;n.href=this.href;if(deep)n.append(...this.children.map(c=>c.cloneNode(true)));return n;}
 getBoundingClientRect(){return {height:5+this.children.reduce((sum,c)=>sum+12*Math.max(1,Math.ceil(c.textContent.length/42)),0)}}
}
const root=new DeckNode(),pager=new DeckNode();root.clientHeight=160;const doc={createElement:t=>new DeckNode(t)};let clockNow=now;
globalThis.window={matchMedia:()=>({matches:true})};
const deck=createStaticWarningDeck(root,pager,{documentRef:doc,now:()=>clockNow,interval:15000});
const one={id:'IDQ21037',header:'Severe Weather Warning for Peninsula',hazards:['Heavy rainfall'],issued:cap.issuedUtc,next:'By 5 pm AEST',url:model.url,groups:[{label:'DDMG',names:['Cairns'],status:'verified'}]};
deck.set([one],'No warnings');assert(root.textContent.includes('IDQ21037'));assert.equal(pager.dataset.visible,'false');
deck.set([one,{...one,id:'IDQ21038'}],'No warnings');assert.match(pager.textContent,/1 \/ 2/);clockNow+=15000;deck.tick();assert.match(pager.textContent,/2 \/ 2/);assert(root.textContent.includes('IDQ21038'));
const twenty=Array.from({length:20},(_,i)=>'Group '+String(i+1).padStart(2,'0'));deck.set([{...one,groups:[{label:'LDMG',names:twenty,status:'verified'}]}],'No warnings');let all=root.textContent;for(let i=0;i<20;i++){clockNow+=15000;deck.tick();all+=' '+root.textContent;}for(const name of twenty)assert(all.includes(name),name);
deck.set([],'No current cyclone warnings');assert.equal(root.textContent,'No current cyclone warnings');assert.equal(pager.dataset.visible,'false');delete globalThis.window;
console.log('PASS measured static panel packing, auto-rotation, boundary continuations and verified empty state');

// Approved activation posture view: preserve records, distinct source
// editions, and the operational order; never surface missing data as inactive.
const {activationDisplayGroups}=await import('../src/qscope-sdcc-activation-v1.js');
const postureRows=[{...original.rows[0],name:'Douglas',status:'Alert'},{...original.rows[0],name:'Torres',status:'Stand Up'},{...original.rows[0],name:'Torres Strait Island',status:'Stand Up'},{...original.rows[0],name:'Hope Vale',status:'Lean Forward'},{...original.rows[0],name:'Cook',status:'Lean Forward'},{...original.rows[0],name:'Wujal Wujal',status:'Alert'},{...original.rows[0],name:'Another',status:'Stand Down'},{...original.rows[0],name:'Unknown',status:'No status'}];
const posture=activationDisplayGroups({mode:'primary',checkedAt:older,rows:postureRows});
assert.deepEqual(posture.map(g=>g.stage),['Stand Up','Lean Forward','Alert','Stand Down']);assert.deepEqual(posture[0].records.map(r=>r.name),['Torres','Torres Strait Island']);assert.equal(posture.flatMap(g=>g.records).length,7);assert.equal(posture[0].batches.length,1);
const partialPosture=activationDisplayGroups({mode:'fallback',checkedAt:older,rows:[{...postureRows[1]},{...postureRows[2],source:notice.source,sourceUrl:notice.sourceUrl,sourceType:'QPS',verifiedAt:notice.verifiedAt}]});
assert.equal(partialPosture[0].batches.length,2);assert(partialPosture[0].batches.every(b=>b.stale));assert.equal(partialPosture[0].batches[1].records[0].verifiedAt,notice.verifiedAt);assert.equal(activationDisplayGroups(null).length,0);
// The exact four severe-warning slots contribute at most one page each.
// This differs deliberately from the accepted cyclone pagination.
const root2=new DeckNode(),pager2=new DeckNode();root2.clientHeight=160;globalThis.window={matchMedia:()=>({matches:true})};const seen=[];
const onePerId=createStaticWarningDeck(root2,pager2,{documentRef:doc,now:()=>clockNow,interval:15000,singleProduct:true,onPage:id=>seen.push(id)});
const weatherIds=['IDQ21033','IDQ21035','IDQ21037','IDQ21038'];
const large={...one,groups:[{label:'DDMG',names:['Cairns'],status:'verified'},{label:'LDMG',names:Array.from({length:78},(_,i)=>'Long Regional Council Name '+i),status:'verified'}]};
onePerId.set(weatherIds.map(id=>({...large,id})),'No warnings');assert.equal(root2.children.length,1);assert.match(pager2.textContent,/1 \/ 4 active/);assert(root2.textContent.includes('IDQ21033'));assert(root2.textContent.includes('Next issue'));assert(!root2.textContent.includes('Long Regional Council Name'));assert(!root2.textContent.includes('areas cont.'));
for(let i=1;i<4;i++){clockNow+=15000;onePerId.tick();assert(root2.textContent.includes(weatherIds[i]));assert.equal(root2.children.length,1);assert.match(pager2.textContent,new RegExp((i+1)+' / 4 active'));}
clockNow+=15000;onePerId.tick();assert.equal(seen.at(-1),'IDQ21033');
onePerId.set([one],'No warnings');assert.equal(seen.at(-1),'IDQ21037');assert(root2.textContent.includes('Cairns'));assert.match(pager2.textContent,/1 \/ 1 active/);clockNow+=15000;onePerId.tick();assert.equal(seen.at(-1),'IDQ21037');
onePerId.set([],'No current warnings');assert.equal(root2.textContent,'No current warnings');assert.equal(seen.at(-1),null);delete globalThis.window;
console.log('PASS ordered posture groups, preserved per-record provenance, exactly one page per active weather ID, overflow mapping omission, rotation and cancellation');

// Shared presentation phase: late first loads, revised bulletins, resizing
// and background suspension must never start a private warning timer.
const {createWallboardRotationClock,WALLBOARD_ROTATION_MS}=await import('../src/qscope-wallboard-warning-details-v1.js');
assert.equal(WALLBOARD_ROTATION_MS,15000);
let elapsed=0;const shared=createWallboardRotationClock(()=>elapsed);
const weatherRoot=new DeckNode(),weatherPager=new DeckNode(),cycloneRoot=new DeckNode(),cyclonePager=new DeckNode();
weatherRoot.clientHeight=cycloneRoot.clientHeight=160;
const resizeCallbacks=[];
globalThis.window={matchMedia:()=>({matches:true})};
globalThis.ResizeObserver=class{constructor(fn){resizeCallbacks.push(fn);}observe(){}};
const options={documentRef:doc,rotationPhase:shared.phase};
let activeId;
const weatherDeck=createStaticWarningDeck(weatherRoot,weatherPager,{...options,singleProduct:true,onPage:id=>activeId=id});
const tropicalDeck=createStaticWarningDeck(cycloneRoot,cyclonePager,options);
const weatherRecords=weatherIds.map(id=>({...one,id}));
const cycloneRecords=[{...one,id:'CYCLONE A'},{...one,id:'CYCLONE B'}];
function checkPhase(at,expected){
 elapsed=at;const phase=shared.tick();assert.equal(phase,expected);
 weatherDeck.tick();tropicalDeck.tick();
 assert.equal(activeId,weatherIds[expected%4]);
 assert.match(cycloneRoot.textContent,new RegExp('CYCLONE '+(expected%2?'B':'A')));
}
elapsed=3700;weatherDeck.set(weatherRecords,'No warnings');
elapsed=11200;tropicalDeck.set(cycloneRecords,'No cyclone warnings');
checkPhase(14999,0);checkPhase(15000,1);
elapsed=18750;weatherDeck.set(weatherRecords.map(r=>({...r,header:r.header+' · revised'})),'No warnings');
assert.equal(activeId,weatherIds[1]);assert.match(weatherRoot.textContent,/revised/);
elapsed=24000;tropicalDeck.set(cycloneRecords,'No cyclone warnings');
weatherRoot.clientWidth=300;cycloneRoot.clientWidth=300;resizeCallbacks.forEach(fn=>fn());
checkPhase(29999,1);checkPhase(30000,2);checkPhase(45000,3);checkPhase(60000,4);
checkPhase(105000,7); // resume after three missed boundaries, no drift
weatherDeck.set([one],'No warnings');assert.equal(activeId,one.id);
weatherDeck.set([],'No warnings');assert.equal(activeId,null);
weatherDeck.set(weatherRecords,'No warnings');assert.equal(activeId,weatherIds[3]);
checkPhase(120000,8);
delete globalThis.ResizeObserver;delete globalThis.window;
console.log('PASS shared 15-second wallboard phase, asynchronous warning loads/reissues, resizing, cancellations and suspension');

// Flood ranking is severity-first, with local gauge datum and the exact
// station threshold; raw metres never rank one station above another.
const {summariseFloods}=await import('../src/qscope-wallboard-model-v1.js');
const station=(id,name,height,stage,extra={})=>({id,properties:{name,state:"QLD",basin:"Test River",STORMTRACKER_OFFICIAL_OBSERVED_AT:now,STORMTRACKER_HEIGHT_METRES:height,STORMTRACKER_FLOOD_CLASS:stage,...extra}});
const floodFixture=[
 station("bom:029001","High gauge datum",11.1,"major"),
 station("bom:029005","Greater exceedance",6,"major",{STORMTRACKER_TENDENCY:"rising"}),
 station("bom:029027","Moderate higher reading",13,"moderate",{STORMTRACKER_TENDENCY:"falling"}),
 station("bom:029007","Minor",3.2,"minor",{STORMTRACKER_TENDENCY:"steady"}),
 station("bom:029013","Crossing",4,"below-minor",{STORMTRACKER_PLOT_CROSSING:{type:"B",heightMetres:3.5}}),
 station("bom:029023","Fast rise",1,"below-minor",{STORMTRACKER_DISPLAY_STATE:"rapid-rise",STORMTRACKER_RAPID_RISE:true,STORMTRACKER_RISE_RATE_M_PER_H:.9}),
 station("bom:029031","Slower rise",1,"below-minor",{STORMTRACKER_DISPLAY_STATE:"rapid-rise",STORMTRACKER_RAPID_RISE:true,STORMTRACKER_RISE_RATE_M_PER_H:.5}),
 station("bom:029032","Below minor",8,"below-minor"),
 station("bom:029037","Stale",20,"major",{STORMTRACKER_OFFICIAL_OBSERVED_AT:now-24*3600000}),
 station("bom:029038","Unverified",20,"major",{STORMTRACKER_CLASSIFICATION_UNVERIFIED:true}),
 station("bom:029045","Interstate",20,"major",{state:"NSW"}),
 station("bom:029054","Datum conflict",20,"major",{STORMTRACKER_DISPLAY_STATE:"unverified"}),
 station("bom:029075","Missing tendency",4.1,"minor",{basin:""}),
];
const rankedFlood=summariseFloods(floodFixture,[...floodFixture.slice(4,7),floodFixture[1]],null,now);
assert.deepEqual(rankedFlood.top.map(r=>r.name),["Greater exceedance","High gauge datum","Moderate higher reading","Minor","Missing tendency"]);
assert.deepEqual(summariseFloods(floodFixture.slice(4,7),floodFixture.slice(4,7),null,now).top.map(r=>r.name),["Crossing","Fast rise","Slower rise"]);
assert(rankedFlood.notable>rankedFlood.top.length,"The summary still counts all qualifying current gauges");
assert.equal(rankedFlood.top[0].height,6);assert.equal(rankedFlood.top[0].exceedance,2);
assert.equal(rankedFlood.top[0].catchment,"Test River");assert.equal(rankedFlood.top[4].catchment,"Catchment unavailable");
assert.deepEqual(rankedFlood.top.slice(0,4).map(r=>r.tendency),["rising","unknown","falling","steady"]);
const extras=Array.from({length:15},(_,i)=>station("awrc:fixture-"+i,"Extra "+i,2,"minor"));
assert.equal(summariseFloods([...floodFixture,...extras],floodFixture.slice(4,7),null,now).top.length,5);
assert.equal(summariseFloods(floodFixture,floodFixture.slice(4,7),null,now+24*3600000).top.length,0);
console.log("PASS flood top five: severity before local threshold exceedance, catchment/tendency, dedupe, cross-border exclusion, verified current signals and cap");
