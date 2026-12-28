#!/usr/bin/env python3
"""Final root-only navigation overlay, after the existing wallboard packaging."""
from pathlib import Path
from shutil import copy2
import re,subprocess
from html.parser import HTMLParser
from check_qscope_navigation_preservation_v1 import verify
SITE=Path("_site")
VERSION="20261205-flood-nav-v4"
# Parse element boundaries without reserialising any original controls.
class Spans(HTMLParser):
    VOID=set("area base br col embed hr img input link meta param source track wbr".split())
    def __init__(self,html):
        super().__init__(convert_charrefs=False);self.html=html;self.lines=[0]
        for line in html.splitlines(keepends=True):self.lines.append(self.lines[-1]+len(line))
        self.stack=[];self.spans=[];self.feed(html)
    def pos(self):
        a,b=self.getpos();return self.lines[a-1]+b
    def handle_starttag(self,tag,attrs):
        start=self.pos();end=start+len(self.get_starttag_text());a=dict(attrs)
        if tag in self.VOID:self.spans.append((start,end,tag,a))
        else:self.stack.append((start,tag,a))
    def handle_startendtag(self,tag,attrs):
        start=self.pos();self.spans.append((start,start+len(self.get_starttag_text()),tag,dict(attrs)))
    def handle_endtag(self,tag):
        for i in range(len(self.stack)-1,-1,-1):
            start,t,a=self.stack[i]
            if t==tag:
                end=self.html.index(">",self.pos())+1
                self.spans.append((start,end,t,a));del self.stack[i:];return
    def one(self,predicate):
        hits=[x for x in self.spans if predicate(x[2],x[3])]
        if len(hits)!=1:raise ValueError("Unexpected element count: "+str(len(hits)))
        return hits[0]
def by_id(html,id):return Spans(html).one(lambda t,a:a.get("id")==id)
def by_class(html,cls):return Spans(html).one(lambda t,a:cls in a.get("class","").split())
def cut(html,span):
    a,b,*_=span;return html[:a]+html[b:],html[a:b]
def before_close(html,id,fragment):
    a,b,t,_=by_id(html,id)
    end=html.rfind("</"+t,b-30,b)
    if end<a:raise ValueError("Invalid close "+id)
    return html[:end]+fragment+"\n"+html[end:]
def rename(html,id,label,icon):
    a,b,t,_=by_id(html,id);piece=html[a:b]
    m=re.search(r'(<summary\b[^>]*>)[\s\S]*?(</summary>)',piece)
    if not m:raise ValueError("Missing menu heading "+id)
    piece=piece[:m.start()]+m[1]+'<span class="qscope-menu-heading"><span class="qscope-menu-icon" aria-hidden="true">'+icon+'</span>'+label+'</span>'+m[2]+piece[m.end():]
    return html[:a]+piece+html[b:]
FLOOD='''<details id="floodingDetails" class="card operational-menu-section" aria-label="Flooding">
<summary class="section-title"><span class="qscope-menu-heading"><span class="qscope-menu-icon" aria-hidden="true">≋</span>Flooding</span></summary>
<div class="operational-menu-body">
<div class="operational-subtitle">Issued BoM flood warnings</div>
<div class="layer-row"><label><input type="checkbox" id="showIssuedFloodWarnings"> Flood warnings</label></div>
<div class="layer-row"><label><input type="checkbox" id="showIssuedFloodWatches"> Flood Watches</label></div>
<button type="button" id="openIssuedFloodReport" aria-haspopup="dialog" aria-controls="issuedFloodReport">Flood warning report</button>
<output id="issuedFloodCountdown" class="qscope-source-clock" aria-label="Next flood warning refresh">Paused</output>
<div id="issuedFloodStatus" class="note" role="status">Off by default · official BoM issued warnings</div>
<details class="secondary-menu-details"><summary>Warning colours &amp; scope</summary>
<div class="qscope-flood-keys"><span style="--key:#dc2626">Major</span><span style="--key:#eab308">Moderate</span><span style="--key:#16a34a">Minor</span><span style="--key:#3b82f6">General</span><span class="watch" style="--key:#94a3b8">Flood Watch</span></div>
<p>Issued catchment applicability, not actual inundation or water depth. Forecast-site severity is reported separately. Unverified data is not an all-clear.</p></details>
<div class="operational-subtitle">Observed river gauges</div>
{gauge}
</div></details>'''
DIALOG='''<dialog id="issuedFloodReport" aria-labelledby="issuedFloodTitle"><header><h2 id="issuedFloodTitle">Flood warnings &amp; Flood Watches</h2><button type="button" id="showAllIssuedFloodWarnings" hidden>All warnings</button><button type="button" id="closeIssuedFloodReport">Close</button></header>
<p>Official issued catchments and forecast sites. Gauge observations have a separate report. Catchment boundaries are generalised for display; not actual inundation extent.</p><section id="issuedFloodReportRows"></section></dialog>'''
def reorganise(html):
    original=html
    # The historical toolbar link was inadvertently nested in Map Style.
    # Move the existing anchor intact to the direct toolbar children.
    html,dashboard_toolbar=cut(html,by_id(html,"qscopeDashboardView"))
    html=before_close(html,"nav",dashboard_toolbar)
    if 'id="floodingDetails"' in html:raise ValueError("Already applied")
    # Move complete original gauge group and wind controls, including countdowns.
    html,gauge=cut(html,by_class(html,"severe-weather-flood"))
    a=html.index("<!-- Official station-observed wind; separate from passive radar wind alerts. -->")
    _,b,*_=by_id(html,"aimsRainStatusMap" if 'id="aimsRainStatusMap"' in html else "aimsMarineStatus" if 'id="aimsMarineStatus"' in html else "bomWindObservationsStatus")
    if not a<b:raise ValueError("Wind group boundary")
    wind=html[a:b];html=html[:a]+html[b:]
    for id in ("showBomWindObservations","openBomWindGustReport","bomWindObservationsStatus"):
        if 'id="'+id+'"' not in wind:raise ValueError("Lost wind control")
    if 'id="aimsMarineStatus"' in original:
        for id in ("showAimsMarineObservations","refreshAimsMarine","aimsMarineStatus"):
            if 'id="'+id+'"' not in wind:raise ValueError("Lost AIMS marine control")
    if 'id="aimsRainStatusMap"' in original:
        for id in ("showAimsRainfall","aimsRainPeriod","openAimsRainReport","aimsRainStatusMap"):
            if 'id="'+id+'"' not in wind:raise ValueError("Lost AIMS rainfall control")
    html=before_close(html,"rainfallObservationsDetails",'<div class="operational-subtitle">Observed wind and marine weather</div>'+wind)
    html,shortcut=cut(html,by_id(html,"openQscopeCommunityImpactReport"))
    # Preserve original road/power quick actions and their exact listeners.
    html,incidents=cut(html,by_class(html,"sidebar-shortcuts"))
    html=before_close(html,"communityImpactsDetails",incidents)
    a,*_=by_id(html,"radarStormAnalysisDetails")
    # Keep the existing toolbar Dashboard link for users with controls hidden.
    # The prominent sidebar shortcut targets the same top-level page.
    dashboard='<a id="qscopeDashboardShortcut" href="./dashboard.html" target="_top" aria-label="Open operations dashboard"><span aria-hidden="true">▦</span><span><strong>Dashboard</strong><small>Operations wallboard</small></span><span aria-hidden="true">›</span></a>'
    html=html[:a]+'<div class="qscope-primary-shortcuts">'+dashboard+shortcut+'</div>\n'+html[a:]
    for id,label,icon in (("radarStormAnalysisDetails","Radar &amp; Storms","◉"),("severeWeatherDetails","Weather Warnings","⚠"),("rainfallObservationsDetails","Rainfall &amp; Wind","☂"),("communityImpactsDetails","Community Impacts","▤")):
        html=rename(html,id,label,icon)
    a,*_=by_id(html,"communityImpactsDetails")
    html=html[:a]+FLOOD.replace("{gauge}",gauge)+"\n"+html[a:]
    html=html.replace("</head>",'<link rel="stylesheet" href="./src/qscope-flood-navigation-v1.css?v='+VERSION+'">\n</head>',1)
    html=html.replace("</body>",DIALOG+"\n</body>",1)
    result=verify(original,html)
    for id in ("qscopeDashboardView","qscopeDashboardShortcut","openQscopeCommunityImpactReport","openRoadLgaExplorer","openPowerOutageExplorer","openFloodGaugeReport","openBomWindGustReport","showIssuedFloodWarnings","showIssuedFloodWatches"):
        by_id(html,id)
    a,b,*_=by_id(html,"mapStyleDetails")
    assert not a<=by_id(html,"qscopeDashboardView")[0]<b,"Dashboard must not be hidden inside Map Style"
    print("NAVIGATION_PRESERVATION",result)
    return html
def main():
    page=SITE/"live3d-operational-v9.html";original=page.read_text()
    html=reorganise(original);page.write_text(html)
    for file in ("src/qscope-flood-navigation-v1.css","src/context-layers/qscope-flood-map-v1.js"):
        copy2(Path("frontend")/file,SITE/file)
    runtime=SITE/"src/live3d-operational-v9.js";js=runtime.read_text()
    anchor="initialiseOperationalBomWindObservations({viewer});"
    if js.count(anchor)!=1:raise ValueError("Missing runtime init anchor")
    js='import {mountFloodMap} from "./context-layers/qscope-flood-map-v1.js?v='+VERSION+'";\n'+js.replace(anchor,anchor,1)
    # Mount independently, after the existing module has completed initialization.
    js+='\ntry{mountFloodMap({viewer,CesiumRef:Cesium});}catch(error){console.warn("Issued flood layer unavailable",error);}\n'
    runtime.write_text(js)
    for file,needle in ((SITE/"index.html","live3d-operational-v9.html?v="),(page,"src/live3d-operational-v9.js?v=")):
        s=file.read_text()
        if s.count(needle)!=1:raise ValueError("Cache anchor")
        file.write_text(s.replace(needle,needle+VERSION+"-",1))
    subprocess.run(["node","--check",str(runtime)],check=True)
    subprocess.run(["node","frontend/tests/run-qscope-flood-map-v1-tests.mjs","--packaged"],check=True)
    with (SITE/"BUILD.txt").open("a") as f:f.write("Q-SCOPE FLOOD WARNING MAP AND FIVE-SECTION LOSSLESS NAVIGATION 20261205\n")
if __name__=="__main__":main()
