#!/usr/bin/env python3
"""Package the separate wallboard and one-link navigation; leave map logic unchanged."""
from pathlib import Path
from shutil import copy2
import subprocess

site=Path("_site")
front=Path("frontend")
for name in ("dashboard.html","src/qscope-wallboard-v1.css","src/qscope-wallboard-v1.js","src/qscope-wallboard-model-v1.js","src/qscope-sdcc-activation-v1.js","src/qscope-wallboard-warning-details-v1.js","src/qscope-wallboard-motion-v1.js","src/qscope-wallboard-flood-warning-v1.js","src/context-layers/qscope-flood-current-v1.js","src/qscope-cyclone-operational-v1.js","src/internal-cyclone-feed-v1.js","src/official-cyclone-track-contract-v1.js","src/context-layers/qscope-ldmg-identity-v1.js"):
    dest=site/name
    dest.parent.mkdir(parents=True,exist_ok=True)
    copy2(front/name,dest)
    if name.endswith(".js"):
        subprocess.run(["node","--check",str(dest)],check=True)
html=(site/"dashboard.html").read_text()
assert html.count('class="panel"')==10
assert html.count('class="panel-icon"')==10
# DDMG and LDMG are the only two panels inside the dedicated left column.
activation=html.split('id="activationColumn"',1)[1].split('id="power"',1)[0]
assert activation.count('id="ddmgActivations"')==1 and activation.count('id="ldmgActivations"')==1
assert activation.count('</section>')==2 and activation.rstrip().endswith('<section class="panel"')
assert html.count('id="warningProductSlots"')==1
assert html.count('class="aep-plot"')==2
for ident in ("powerProviderPage","powerLgaPage","powerPager","powerLgaEmpty","windBomPage","windAimsPage","windPager","aimsStatus","rainBomPage","rainAimsPage","aimsRainStatus","hazardHeading","hazardBody","floodWarningRows","floodWarningPager","floodWarningStatus"):
    assert html.count('id="'+ident+'"')==1
assert 'aepDropClip' in html and 'australian-states' in html
for ident in ("aepPie","aepLegend","aepTotal","aepHourPie","aepHourLegend","aepHourTotal","aepHourPeak","aepHourCoverage","aepDayPeak","aepDayCoverage"):
    assert html.count('id="'+ident+'"')==1
assert 'id="qscopeMapView" class="view-switch" href="./"' in html
# The production map lives inside the root page's iframe. Navigate the TOP
# window, not the iframe, so switching does not leave a hidden map polling.
map_page=site/"live3d-operational-v9.html"
map_html=map_page.read_text(encoding="utf-8")
nav_start=map_html.index('<div id="nav">')
nav_end=map_html.index('</div>',nav_start)
assert 'id="sidebarToggle"' in map_html[nav_start:nav_end]
assert 'id="qscopeDashboardView"' not in map_html
map_html=map_html[:nav_end]+'<a id="qscopeDashboardView" href="./dashboard.html" target="_top" aria-label="Switch to operations dashboard">Dashboard</a>'+map_html[nav_end:]
style='<style>#qscopeDashboardView{display:inline-flex;align-items:center;justify-content:center;flex:0 0 auto;white-space:nowrap;min-height:29px;padding:4px 8px;border:1px solid #40a7ae;border-radius:6px;background:#0a3948;color:#ddfffc;text-decoration:none;font-size:11px;font-weight:700;line-height:1.2}#qscopeDashboardView:focus-visible{outline:2px solid #75eee2;outline-offset:2px}#qscopeDashboardView:hover{background:#145563}@media(max-width:700px){#nav #qscopeDashboardView{font-size:10px;padding:3px 5px}}</style>'
assert map_html.count('</head>')==1
map_page.write_text(map_html.replace('</head>',style+'\n</head>',1),encoding="utf-8")
# Bust only the iframe document cache, never scientific module identities.
index=site/"index.html"
index_html=index.read_text(encoding="utf-8")
assert index_html.count('live3d-operational-v9.html?v=')==1
index.write_text(index_html.replace('live3d-operational-v9.html?v=','live3d-operational-v9.html?v=view-switch-20261120-v2-',1),encoding="utf-8")
# Produce a separate headless copy from the FINAL approved source engine.
# Never modify the operational map module or its cache identity.
map_engine=site/"src/context-layers/river-gauge-layer-v1.js"
engine=map_engine.read_text()
original=engine
def once(old,new):
    global engine
    if engine.count(old)!=1:
        raise RuntimeError("Unexpected flood engine anchor: "+old[:100])
    engine=engine.replace(old,new,1)
once("    !viewer\n    || !CesiumRef","    false // Headless wallboard requires no Cesium")
once("  const severityLayers=createSeverityMarkerLayers({\n    viewer,CesiumRef,owner:\"flood\",priorities:[0,1,2,4,6],visible\n  });\n  const dataSource=severityLayers.dataSource;","  const severityLayers=null;\n  const dataSource={show:false};")
# Keep the engine's authoritative source, diagnostics, event reconciliation,
# history and persistent cache logic. Skip only GPU/DOM rendering.
start=engine.index("    severityLayers.clear();",engine.index("  function render("))
end=engine.index("  async function refresh(",start)
assert "onUpdate(" in engine[start:end]
engine=engine[:start]+"    onUpdate(currentFeatures.slice(),diagnostics);\n  }\n\n"+engine[end:]
start=engine.index("  function setVisible(")
end=engine.index("  function start(",start)
engine=engine[:start]+"  function setVisible() {}\n\n"+engine[end:]
once("severityDataSources:severityLayers.dataSources,","severityDataSources:[],")
# The wallboard scheduler owns the 10-minute observation refresh, so
# enable the existing bounded station-history queue separately. Do not
# call layer.start(), which would create a second observation interval.
once("  let timer = null;", "  let timer = null;\n  let wallboardHistoryRunning=false;")
once("if(!timer||crossingScanTimer||!latestSourceFeatures.length)return;",
     "if(!wallboardHistoryRunning||crossingScanTimer||!latestSourceFeatures.length)return;")
once("      if(!timer)return;", "      if(!wallboardHistoryRunning)return;")
once("  function stop() {", "  function stop() {\n    wallboardHistoryRunning=false;")
once("    checkCrossingReferences:finishCrossingReferenceChecks,",
     "    enableBackgroundHistoryChecks(){wallboardHistoryRunning=true;},\n    checkCrossingReferences:finishCrossingReferenceChecks,")
headless=map_engine.with_name("river-gauge-wallboard-v1.js")
headless.write_text(engine)
assert map_engine.read_text()==original
subprocess.run(["node","--check",str(headless)],check=True)
assert not any(x in html for x in ("<button","<select","<input","<iframe"))
# Verify SDCC activation parsing and fail-safe semantics against the packaged module.
subprocess.run(["node","--input-type=module","-e",r'''
import assert from "node:assert/strict";
import {ACTIVATION_REFRESH_MS,activationRequest,parseActivationResponse,fetchActivations,activationPanelMessage} from "./_site/src/qscope-sdcc-activation-v1.js";
const d=(name,Status)=>({attributes:{PROP_DD:name,Status}});
const l=(LGA_CODE,LGA_NAME,Status)=>({attributes:{LGA_CODE,LGA_NAME,Status}});
const active=[d("Cairns","Lean Forward"),d("Townsville","Stand Up"),d("Brisbane","Alert"),d("Ipswich","Stand Down")];
const dp={features:[...active,...Array.from({length:19},(_,i)=>d("Other "+i,"Not Activated"))]};
let parsed=parseActivationResponse("ddmg",dp);
assert.equal(parsed.total,23);assert.equal(parsed.partial,false);
assert.deepEqual(parsed.rows.map(x=>x.name),["Townsville","Cairns","Brisbane","Ipswich"]);
const lp={features:[l(1,"TORRES","Stand Up"),l(2,"COOK","Lean Forward"),...Array.from({length:76},(_,i)=>l(i+3,"OTHER "+i,"Not Activated"))]};
assert.equal(parseActivationResponse("ldmg",lp).total,78);
assert.equal(parseActivationResponse("ldmg",lp).rows.length,2);
assert.equal(parseActivationResponse("ldmg",lp).partial,false);
const clear={features:Array.from({length:23},(_,i)=>d("District "+i,"Not Activated"))};
assert.match(activationPanelMessage(parseActivationResponse("ddmg",clear)),/no current activations/);
assert.match(activationPanelMessage(parsed,true),/retained/);
assert.match(activationPanelMessage(null,true),/unavailable/);
assert.equal(parseActivationResponse("ddmg",{features:[d("A","No Status")]}).partial,true);
assert.equal(parseActivationResponse("ddmg",{features:[d("A","Not Activated")]}).partial,true);
for(const payload of [{features:[]},{error:{code:403}}, {...dp,exceededTransferLimit:true},{features:[d("Cairns","Alert"),d("Cairns","Stand Up")]}]) assert.throws(()=>parseActivationResponse("ddmg",payload));
assert.equal(ACTIVATION_REFRESH_MS,300000);
for(const kind of ["ldmg","ddmg"]){
 const url=new URL(activationRequest(kind));
 assert.equal(url.hostname,"services-ap1.arcgis.com");
 assert.equal(url.searchParams.get("returnGeometry"),"false");
 assert.equal(url.searchParams.get("where"),"1=1");
 assert(!url.searchParams.has("token"));
 const result=await fetchActivations(kind,async(url,opts)=>{assert.equal(opts.credentials,"omit");return {ok:true,json:async()=>kind==="ldmg"?lp:dp};});
 assert.equal(result.partial,false);
}
await assert.rejects(fetchActivations("ddmg",async()=>({ok:false,status:503})));
console.log("SDCC activation source, schema, severity ordering, no activation, partial coverage and errors PASS");
'''],check=True)
# Verify the published module graph using the same files the browser imports.
subprocess.run(["node","--input-type=module","-e",
'import {formatCountdown,summariseRoads,summariseRain,summariseWind,summariseFloods,wallboardFloodHealth} from "./_site/src/qscope-wallboard-model-v1.js"; if(formatCountdown(61000,0)!=="01:01")throw Error("countdown"); if(summariseRoads([],null).total!==0)throw Error("road count"); if(summariseFloods([],[],null).total!==0)throw Error("flood count"); if(summariseWind([]).total!==0)throw Error("wind count"); const r=summariseRain({observations:{since9am:[],last24Hours:[]}},{}); if(r.total||r.notable)throw Error("rain count"); if(wallboardFloodHealth({}, {pending:12},{}).kind!=="ok")throw Error("routine checks are not a source fault"); if(wallboardFloodHealth({partial:true},{},{}).kind!=="warning")throw Error("partial data"); if(wallboardFloodHealth({kind:"error"},{},{}).kind!=="error")throw Error("actual source failure"); if(wallboardFloodHealth({historyScreeningAlertsAffected:2},{},{notable:4}).message.indexOf("2 signals")<0)throw Error("active signal checks");'],check=True)
# Verify the power LGA display distinguishes absence, partial nil, retained
# nil, verified statewide nil and recovery without inventing any counts.
subprocess.run(["node","--input-type=module","-e",r'''
import assert from "node:assert/strict";
import {powerLgaDisplay} from "./_site/src/qscope-wallboard-model-v1.js";
for(const status of ["unavailable","partial","retained"]){
 const result=powerLgaDisplay({status,rows:[]});
 assert.equal(result.kind,"unavailable");
 assert.equal(result.empty,"Provider LGA data temporarily unavailable");
}
assert.equal(powerLgaDisplay({status:"current",rows:[]}).empty,"No affected LGAs reported");
for(const status of ["current","partial","retained"]){
 const result=powerLgaDisplay({status,rows:[{name:"Cairns",count:10}]});
 assert.equal(result.kind,"ranked");
 assert.equal(result.empty,"");
}
assert.equal(powerLgaDisplay({status:"partial",rows:[{name:"Cairns",count:10}]}).source,"Partial provider LGA listing");
assert.equal(powerLgaDisplay({status:"retained",rows:[]}).source,"Last verified provider LGA listing");
console.log("Power LGA empty, partial, retained, verified nil and restoration states PASS");
'''],check=True)
# Exercise both reporting periods against actual packaged classifiers.
subprocess.run(["node","--input-type=module","-e",r'''
import assert from "node:assert/strict";
import {summariseRain} from "./_site/src/qscope-wallboard-model-v1.js";
import {ifdCellKey} from "./_site/src/context-layers/rainfall-ifd-aep-v1.js";
const now=Date.parse("2026-12-03T05:00:00Z");
const at=new Date(now).toISOString();
const row=(id,mm,period,extra={})=>({id,name:id,mm,period,latitude:-27.5,longitude:153.1,sourceCreatedAt:at,region:"seast",...extra});
const depths={"20":20,"10":25,"5":30,"2":40,"1":50};
const daily={"20":50,"10":60,"5":70,"2":80,"1":90};
const grid={source:"BoM IFD synthetic test fixture",cells:{[ifdCellKey(-27.5,153.1)]:{depthsMmByMinutes:{"60":depths,"360":daily}}}};
const hour=[row("a",32,"lastHour"),row("a",32,"lastHour"),row("b",19,"lastHour"),row("c",55,"lastHour"),row("d",35,"lastHour",{latitude:-26}),row("e",0,"lastHour"),row("f",45,"lastHour",{sourceCreatedAt:new Date(now-91*60000).toISOString()}),row("g",22,"lastHour")];
const since=[row("a",49,"since9am"),row("b",55,"since9am"),row("c",95,"since9am")];
const s=summariseRain({observations:{since9am:since,lastHour:hour,last24Hours:[]}},grid,now);
const count=(bands,key)=>bands.find(x=>x.key===key).count;
assert.equal(s.total,3);assert.equal(s.wet,3);assert.equal(s.peak.mm,95);assert.equal(s.notable,2);assert.equal(count(s.aep,"20"),1);assert.equal(count(s.aep,"1"),1);
assert.equal(s.hourly.included,3);assert.equal(s.hourly.notable,3);
assert.equal(count(s.hourly.aep,"5"),1);assert.equal(count(s.hourly.aep,"20"),1);assert.equal(count(s.hourly.aep,"1"),1);
assert.equal(s.hourly.unverified,1);assert.equal(s.hourly.stale,1);assert.equal(count(s.hourly.aep,"unknown"),0);
assert.equal(s.hourly.total,6);assert.equal(s.hourly.wet,5);assert.equal(s.hourly.peak.mm,55);
const ordinary=summariseRain({observations:{since9am:[],lastHour:[row("ordinary",19,"lastHour"),row("dry",0,"lastHour")],last24Hours:[]}},grid,now);
assert.equal(ordinary.hourly.included,0);assert.equal(ordinary.hourly.total,2);assert.equal(ordinary.hourly.wet,1);assert.equal(ordinary.hourly.peak.mm,19);
const empty=summariseRain({observations:{since9am:[],lastHour:[],last24Hours:[]}},grid,now);
assert.equal(empty.hourly.total,0);assert.equal(empty.hourly.included,0);assert.equal(empty.hourly.peak,null);assert.equal(empty.peak,null);assert.equal(empty.wet,0);
const rollover=Date.parse("2026-12-02T23:05:00Z"),oldAt="2026-12-02T22:55:00Z";
const r=summariseRain({observations:{since9am:[row("x",70,"since9am",{sourceCreatedAt:oldAt})],lastHour:[row("x",32,"lastHour",{sourceCreatedAt:oldAt})],last24Hours:[]}},grid,rollover);
assert.equal(r.notable,0);assert.equal(r.hourly.notable,1);
console.log("Wallboard dual-period AEP: threshold, dedupe, stale, missing IFD and 9am rollover passed");
'''],check=True)
# Exercise the actual entry module without network access. This catches named
# import errors and proves every panel receives its own real countdown node.
subprocess.run(["node","--input-type=module","-e",r'''
import assert from "node:assert/strict";
const nodes=new Map();
function node(tag="div"){
 return {tag,textContent:"",children:[],dataset:{},style:{},
  append(...xs){this.children.push(...xs);},
  replaceChildren(...xs){this.children=xs;},
  closest(){return this;},
  classList:{toggle(){}},setAttribute(){}};
}
globalThis.document={hidden:true,createElement:node,addEventListener(){},
 getElementById(id){if(!nodes.has(id))nodes.set(id,node());return nodes.get(id);}};
globalThis.window={addEventListener(){}};
Object.defineProperty(globalThis,"localStorage",{value:{getItem(){return null;},setItem(){}},configurable:true});
const realInterval=globalThis.setInterval;
const {createRiverGaugeLayer}=await import("./_site/src/context-layers/river-gauge-wallboard-v1.js");
const headless=createRiverGaugeLayer();assert.equal(typeof headless.enableBackgroundHistoryChecks,"function");headless.enableBackgroundHistoryChecks();headless.stop();
globalThis.setInterval=()=>1;
globalThis.fetch=()=>{throw Error("Unexpected background or clock-only request");};
await import("./_site/src/qscope-wallboard-v1.js");
for(const id of ["ddmgActivationStatus","ldmgActivationStatus","powerStatus","warningStatus","cycloneStatus","floodWarningStatus","windStatus","aimsStatus","floodStatus","rainStatus","aimsRainStatus","aepStatus","roadStatus"]){
 const footer=nodes.get(id);assert.equal(footer.children.length,2,id);
 assert.equal(footer.children[1].className,"countdown",id);
 assert.equal(footer.children[1].children[1].textContent,"Paused",id);
}
assert.equal(nodes.get("warningStatus").children[1].children.length,3);
globalThis.setInterval=realInterval;
console.log("All thirteen source countdowns mounted across ten wallboard panels; hidden clocks do not fetch");
'''],check=True)
with (site/"BUILD.txt").open("a") as f:
    f.write("\nQ-SCOPE OPERATIONS WALLBOARD V1 2026-11-20: ten source-backed panels, independent refresh clocks, bidirectional same-tab navigation; map logic unchanged.\n")


# Update only the final accepted cyclone renderer, without changing map camera or other layers.
subprocess.run(["python3","scripts/apply-qscope-live-cyclone-v1.py","--site","_site"],check=True)
