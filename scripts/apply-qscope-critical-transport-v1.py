#!/usr/bin/env python3
"""Narrow transport overlay on final accepted assembled map; no weather runtime changes."""
from pathlib import Path
from shutil import copy2
import subprocess,sys
root=Path(sys.argv[1] if len(sys.argv)>1 else "_site")
source=Path("frontend")
def once(s,a,b):
    assert s.count(a)==1, f"Unexpected transport overlay anchor {a}"
    return s.replace(a,b,1)
for name in ("qscope-transport-model-v1.js","qscope-transport-reference-v1.js","qscope-critical-transport-map-v1.js"):
    path=root/"src/context-layers"/name
    copy2(source/"src/context-layers"/name,path)
    subprocess.run(["node","--check",str(path)],check=True)
page=root/"live3d-operational-v9.html"
html=page.read_text()
road='<div class="layer-row flood-road-row">'
controls='''<div class="layer-row"><label><input id="showTransportRail" type="checkbox"> <span class="transport-key" style="color:#ff7878">▣</span> Regional rail cancellations</label><button id="listTransportRail" type="button">List</button></div><div id="transportRailMapStatus" class="note" role="status">Layer off · Queensland Rail Travel</div>
<div class="layer-row"><label><input id="showTransportMarine" type="checkbox"> <span class="transport-key" style="color:#ff9b36">⚓</span> Maritime warnings / port closures</label><button id="listTransportMarine" type="button">List</button></div><div id="transportMarineMapStatus" class="note" role="status">Layer off · MSQ · yellow Advice, orange Watch &amp; Act, red Emergency / closed</div>
'''
# Community impacts controls immediately adjacent to existing road closures.
start=html.index(road);end=html.index("</div>",start)+len("</div>")
html=html[:end]+controls+html[end:]
panel='''<section id="criticalTransportInfo" class="map-info-card significant-rainfall-info" aria-live="polite" hidden>
<header><div><span class="map-info-kicker">OFFICIAL TRANSPORT SOURCE</span><strong id="criticalTransportInfoTitle">Transport impacts</strong></div><button id="closeCriticalTransportInfo" type="button" aria-label="Close transport details">×</button></header>
<div id="criticalTransportInfoRows"></div></section>
'''
html=once(html,'<section id="aimsMarineInfo"',panel+'<section id="aimsMarineInfo"')
css='''<style>#criticalTransportInfoRows{overflow:auto;max-height:min(55vh,520px);padding:.3em .5em}#criticalTransportInfoRows h3{font-size:1em;margin:.45em 0;color:#fff}#criticalTransportInfoRows .transport-detail-record{border-bottom:1px solid #366476;padding:.3em 0 .6em}#criticalTransportInfoRows .transport-detail-line{display:grid;grid-template-columns:42% minmax(0,1fr);gap:.4em;font-size:.85em;padding:.2em 0}#criticalTransportInfoRows .transport-detail-line strong{overflow-wrap:anywhere}#criticalTransportInfoRows .transport-detail-line span{color:#a7c5d3}.transport-key{font-weight:bold}</style>'''
html=once(html,"</head>",css+"\n</head>")
html=once(html,"src/live3d-operational-v9.js?v=","src/live3d-operational-v9.js?v=critical-transport-20261231-")
page.write_text(html)
engine=root/"src/live3d-operational-v9.js";s=engine.read_text()
s='import {initialiseCriticalTransport} from "./context-layers/qscope-critical-transport-map-v1.js?v=20261231";\n'+s
anchor='initialiseOperationalFloodRoadClosures({'
s=once(s,anchor,'try{initialiseCriticalTransport({viewer});}catch(error){console.warn("Q-SCOPE critical transport layer unavailable",error);}\n'+anchor)
engine.write_text(s)
index=root/"index.html";index.write_text(once(index.read_text(),"live3d-operational-v9.html?v=","live3d-operational-v9.html?v=critical-transport-20261231-"))
subprocess.run(["node","--check",str(engine)],check=True)
print("Critical transport map overlay applied; existing road, rainfall and warning logic unchanged")
