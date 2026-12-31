#!/usr/bin/env python3
"""Narrow read-only report overlay on the exact packaged production root."""
from pathlib import Path
from shutil import copy2
import subprocess

site=Path("_site")
layers=site/"src/context-layers"
version="20261205-community-impact-v16-independent-power-v1"
name="qscope-community-impact-v1.js"
copy2(Path("frontend/src/context-layers")/name,layers/name)
copy2(Path("frontend/src/context-layers/qscope-water-current-v1.js"),layers/"qscope-water-current-v1.js")
copy2(Path("frontend/src/context-layers/qscope-flood-current-v1.js"),layers/"qscope-flood-current-v1.js")

def replace_once(file,old,new):
    text=file.read_text(encoding="utf-8")
    assert text.count(old)==1,(str(file),old,text.count(old))
    file.write_text(text.replace(old,new,1),encoding="utf-8")

# Each explorer owns its existing snapshot and registers a read-only getter.
# Power is shared through the provider module; no second timer or Worker route.
hooks=[
 ("power-outage-suburb-explorer-v1.js","  return {updateFeatures,updateStatus,destroy};",
  '  registerImpactSource("powerMap",()=>disposed?null:{loaded:hasSnapshot,status,groups,unlocated});\n'),
 ("road-closure-lga-explorer-v1.js"," return {updateFeatures,updateStatus,destroy(){",
  ' registerImpactSource("road",()=>destroyed?null:{groups,loaded,at:lastSuccessfulAt||Number(getLoadedAt()),status:feedStatus});\n'),
 ("road-ownership-report-v1.js"," return {updateFeatures(next){",
  ' registerImpactSource("ownership",()=>destroyed?null:{snapshot,at:lastAt});\n')
]
for module,anchor,hook in hooks:
    p=layers/module
    text=p.read_text(encoding="utf-8")
    assert text.count(anchor)==1,(module,anchor)
    text='import {registerImpactSource} from "./'+name+'?v='+version+'";\n'+text.replace(anchor,hook+anchor,1)
    p.write_text(text,encoding="utf-8")
    subprocess.run(["node","--check",str(p)],check=True)

# Cache changes affect only the shell and affected import chain.
for file,needles in [
 ("index.html",["live3d-operational-v9.html?v="]),
 ("live3d-operational-v9.html",["src/live3d-operational-v9.js?v="]),
 ("src/live3d-operational-v9.js",["flood-road-closures-operational-v1.js?v=","power-outages-operational-v1.js?v="]),
 ("src/context-layers/flood-road-closures-operational-v1.js",["road-closure-lga-explorer-v1.js?v="]),
 ("src/context-layers/road-closure-lga-explorer-v1.js",["road-ownership-report-v1.js?v="]),
 ("src/context-layers/power-outages-operational-v1.js",["power-outage-suburb-explorer-v1.js?v="])
]:
    for needle in needles:
        replace_once(site/file,needle,needle+version+"-")

html=site/"live3d-operational-v9.html"
anchor='<summary class="section-title">Community Impacts</summary>'
button='<button type="button" id="openQscopeCommunityImpactReport" aria-haspopup="dialog" aria-controls="qscopeCommunityImpactReport">Consolidated LGA Community Impact Report</button>'
replace_once(html,anchor,anchor+"\n"+button)
dialog="""
<dialog id="qscopeCommunityImpactReport" aria-labelledby="qscopeImpactTitle">
  <header><h2 id="qscopeImpactTitle">Consolidated LGA Community Impact Report</h2><button id="closeQscopeCommunityImpactReport" type="button">Close</button></header>
  <p>Queensland · primary infrastructure · confirmed figures. Only applicable electricity distributors are listed. Water impacts reflect available official notices. Nil reported does not necessarily indicate an absence of disruption or water quality issues. Consult the issuing authority. Flood warnings require verified BoM catchment-to-LGA allocation; unavailable data is not an all-clear.</p>
  <p id="qscopeImpactStatus" role="status">Waiting for verified data…</p>
  <div class="impact-controls">
    <label>Find LGA <input id="qscopeImpactSearch" type="search" placeholder="Council name"></label>
    <label>Sort <select id="qscopeImpactSort"><option value="name">LGA name</option><option value="roads">Road closures</option><option value="power">Unplanned power outage customers</option><option value="water">Water impacts</option><option value="flood">Flood warning severity</option></select></label>
    <button type="button" id="qscopeImpactExport">Export filtered CSV</button>
  </div>
  <div class="impact-table"><table><thead><tr><th scope="col">LGA</th><th scope="col">Road closures</th><th scope="col">Unplanned power outage customers</th><th scope="col">Water</th><th scope="col">Flood warning</th></tr></thead><tbody id="qscopeImpactRows"></tbody></table></div>
  <label>Individual LGA report <select id="qscopeImpactLga"></select></label>
  <section id="qscopeImpactDetail" aria-label="Selected LGA report"></section>
</dialog>
<script type="module">
import {mountCommunityImpactReport} from "./src/context-layers/qscope-community-impact-v1.js?v=20261205-community-impact-v16-independent-power-v1";
mountCommunityImpactReport();
</script>
"""
replace_once(html,"</body>",dialog+"\n</body>")
css="""
<style>
#openQscopeCommunityImpactReport{width:100%;margin:5px 0;text-align:left;padding:8px;white-space:normal}
#qscopeCommunityImpactReport:not([open]){display:none}
#qscopeCommunityImpactReport{box-sizing:border-box;width:min(94vw,980px);max-height:90dvh;max-width:94vw;overflow:auto;margin:auto;padding:16px;background:#10242d;color:#edf6fa;border:1px solid #56818e;border-radius:10px;font:14px system-ui,sans-serif;z-index:1000}
#qscopeCommunityImpactReport::backdrop{background:#0009}
#qscopeCommunityImpactReport header{display:flex;justify-content:space-between;align-items:center;gap:10px}
#qscopeCommunityImpactReport h2{font-size:18px;margin:0}
#qscopeCommunityImpactReport button,#qscopeCommunityImpactReport input,#qscopeCommunityImpactReport select{font:inherit;max-width:100%;padding:6px;background:#173541;color:#edf6fa;border:1px solid #638c98;border-radius:5px}
#qscopeCommunityImpactReport label{display:flex;flex-wrap:wrap;align-items:center;gap:5px}
#qscopeCommunityImpactReport .impact-controls{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:10px 0}
#qscopeCommunityImpactReport .impact-table{max-height:42dvh;overflow:auto;margin:10px 0;border:1px solid #345260}
#qscopeCommunityImpactReport table{width:100%;border-collapse:collapse;text-align:left}
#qscopeCommunityImpactReport th,#qscopeCommunityImpactReport td{padding:6px;white-space:nowrap;border-bottom:1px solid #345260}
#qscopeCommunityImpactReport th{position:sticky;top:0;background:#173541}
#qscopeCommunityImpactReport a{color:#7edbdc}
#qscopeImpactDetail{margin-top:8px;border-top:1px solid #345260}
#qscopeImpactDetail p{margin:6px 0}
#qscopeImpactDetail .impact-section-heading{display:flex;align-items:center;gap:9px;margin:16px 0 8px;padding:9px 0 4px;border-top:1px solid #345260;color:#a8e1ea;font-size:15px;font-weight:700}
#qscopeImpactDetail .impact-section-heading svg{flex:0 0 24px;color:#8fd5e6}
</style>
"""
replace_once(html,"</head>",css+"\n</head>")
subprocess.run(["node","--check",str(layers/name)],check=True)
subprocess.run(["node","frontend/tests/run-qscope-community-impact-v1-tests.mjs"],check=True)
assert html.read_text().count('id="qscopeCommunityImpactReport"')==1
assert html.read_text().count("mountCommunityImpactReport();")==1
# Exercise the actual packaged module graph using the same versioned URL as the map.
subprocess.run(["node","frontend/tests/run-qscope-community-impact-v1-tests.mjs","--packaged"],check=True)
with (site/"BUILD.txt").open("a",encoding="utf-8") as f:
    f.write("Q-SCOPE CONSOLIDATED LGA COMMUNITY IMPACT REPORT 20261205; read-only road and published power snapshots\n")
