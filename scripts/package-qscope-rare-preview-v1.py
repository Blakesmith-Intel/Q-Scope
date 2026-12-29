#!/usr/bin/env python3
"""Build a separate Rare migration preview from a fully packaged Q-Scope root.
Never modify the production package. No deployment or reference gate bypass.
"""
import argparse
from pathlib import Path
import shutil
import re
import subprocess

MODULES=("rainfall-rare-table-v1.js","rainfall-rare-consumers-v1.js","rainfall-rare-catalogue-v1.js","rainfall-rare-report-export-v1.js")
def once(s,a,b):
    if s.count(a)!=1:raise ValueError(f"Expected a single candidate anchor {a[:100]!r}, found {s.count(a)}")
    return s.replace(a,b,1)
def section(s,start,end,replacement):
    a=s.index(start);b=s.index(end,a)
    return s[:a]+replacement+s[b:]

def map_runtime(s):
    s=once(s,'createSeverityMarkerLayers,rainfallIconPriority','createSeverityMarkerLayers')
    s=section(s,'import {classifyRainfallAep,ifdCellKey,ifdCellSupportsDuration,','import {catchmentForStation,',
'''import {rareRainfallDisplay} from "./rainfall-rare-table-v1.js";
import {createRareCatalogueStore} from "./rainfall-rare-catalogue-v1.js";
import {prepareRareRainfallPeriod,buildRareRainfallReport,rareRainfallDetail,rareMapRows,rareMapPriority,rareMapDisplay} from "./rainfall-rare-consumers-v1.js";
''')
    s=re.sub(r'import \{buildSignificantRainfallReport\} from "[^"]+";\n','',s,count=1)
    s=re.sub(r'import \{rainfallReportExportHtml\} from "[^"]+";', 'import {rainfallRareReportExportHtml} from "./rainfall-rare-report-export-v1.js";',s,count=1)
    s=s.replace('rainfallReportExportHtml(reportExportGroups)','rainfallRareReportExportHtml(reportExportGroups,reportMode)')
    s=section(s,'export function rainfallRarityDisplay(aep){','// Shrink ONLY',
'''export function rainfallRarityDisplay(rare){return rareRainfallDisplay(rare);}
export function significantRainfallDisplay(record){return rareMapDisplay(record);}
''')
    s=once(s,'const fontSize=rarity.short.length>9?9:10;','const fontSize=rarity.short.length>11?8:rarity.short.length>9?9:10;')
    s=section(s,' let ifdGrid={schema:',' let basinRegistry=',
''' const rareCatalogue=createRareCatalogueStore({fetchImpl,now});
''')
    s=section(s,' const pendingCells=new Set(),attempts=new Map(),queue=[];',' const say=','')
    s=section(s,'  detailRow(rows,"How unusual here?"','  detailRow(rows,"Interpretation",',
'''  const comparison=rareRainfallDetail(record);
  detailRow(rows,"Rare benchmark",comparison.rarity.description);
  detailRow(rows,"Observed and comparison duration",comparison.duration);
  if(comparison.comparisonDepthMm!=null)detailRow(rows,"Local comparison depth",comparison.comparisonDepthMm.toFixed(1)+" mm");
  if(record.rare?.cell)detailRow(rows,"Rare grid cell",record.rare.cell);
  if(comparison.verifiedUtc)detailRow(rows,"Reference verified",formatted(comparison.verifiedUtc));
  if(comparison.referenceUrl){const ref=document.createElement("a");ref.href=comparison.referenceUrl;ref.target="_blank";ref.rel="noopener noreferrer";ref.textContent="Official BoM Rare depth table";rows.append(ref);}
  else if(record.rare?.reason)detailRow(rows,"Local reference unavailable",record.rare.reason);
''')
    s=once(s,'const model=buildSignificantRainfallReport(visibleRows,reportMode);','const model=buildRareRainfallReport(prepareRareRainfallPeriod(source,period,rareCatalogue.read(),now()),reportMode);')
    s=once(s,'"Notable+ rainfall locations"','"Rare rainfall benchmark report"')
    s=once(s,'const pending=visibleRows.filter(x=>x.aep?.pending).length;','const referenceState=rareCatalogue.status();')
    s=once(s,'(reportMode==="aep"&&pending?" · "+pending+" IFD lookups pending":"");','(reportMode==="aep"&&referenceState.error?" · Rare reference refresh unavailable":"");')
    s=once(s,'model.total+" stations Notable or rarer, from "+model.observedCount+" stations with 50+ mm"+\n   (model.unknownCount?" · "+model.unknownCount+" unrated/checking":""):', 'model.total+" stations meeting a Rare benchmark, from "+model.observedCount+" reporting gauges"+\n   (model.unverifiedCount?" · "+model.unverifiedCount+" wet gauges unrated":""):')
    s=once(s,'rainfallRarityDisplay(station.aep).short+', 'rainfallRarityDisplay(station.rare).short+" · "+rareRainfallDetail(station).duration+')
    s=once(s,'queueIfdLookups();void loadCatchments();','void updateRareCatalogue();void loadCatchments();')
    s=section(s,'  const records=source?.observations?.[period]??[];','  severityLayers.clear();',
'''  const periodModel=prepareRareRainfallPeriod(source,period,rareCatalogue.read(),now());
  visibleRows=rareMapRows(periodModel);
''')
    s=s.replace('rainfallIconPriority(record.aep)','rareMapPriority(record.rare)').replace('rainfallRarityDisplay(record.aep)','rainfallRarityDisplay(record.rare)')
    s=once(s,'  queueIfdLookups();\n','')
    s=section(s,'  const stale=records.filter(record=>',' async function refresh(force=false){',
'''  const stale=periodModel.stale,high=periodModel.heavy,rare=periodModel.rareCount,unknown=periodModel.unverified;
  say("Rainfall "+label+": "+periodModel.significant.length+" gauges ≥50 mm"+
   (high?" · "+high+" ≥100 mm":"")+
   (rare?" · "+rare+" meet Rare benchmark":" · no verified Rare benchmark exceedance")+
   (unknown?" · "+unknown+" wet gauges unrated":"")+
   (failed?" · "+failed+" regional/period BoM source(s) unavailable":"")+
   (stale?" · "+stale+" stale readings excluded":"")+
   " · checked "+formatted(source?.checkedAt),
    failed||stale||unknown?"warning":"ok");
 }
 async function updateRareCatalogue(){
  await rareCatalogue.refresh();
  if(collection.show||reportDialog?.open)render();
 }
''')
    s=once(s,'void updateIfdCatalogue();','void updateRareCatalogue();')
    s=s.replace('  if(renderTimer!==null)clearTimeout(renderTimer);renderTimer=null;\n','').replace('  queue.length=0;\n','')
    for obsolete in ("qld-ifd-point","loadPersistedIfdCells","classifyRainfallAep","queueIfdLookups","radar-ftp-feed/ifd.json","record.aep","station.aep","Notable+","20% AEP"):
        if obsolete in s:raise ValueError("Conventional rainfall classification remains in preview map: "+obsolete)
    return s

def wallboard_runtime(s):
    s=once(s,'import {loadPersistedIfdCells} from "./context-layers/rainfall-ifd-aep-v1.js";',
'''import {createRareCatalogueStore} from "./context-layers/rainfall-rare-catalogue-v1.js";
import {summariseRareRainfall} from "./context-layers/rainfall-rare-consumers-v1.js";''')
    s=once(s,'wallboardFloodHealth,summariseRain,summariseWind','wallboardFloodHealth,summariseWind')
    s=section(s,'let grid={schema:"StormTrackerBoM2016IFDCellsV1"','function clearRain(){',
'''const rareCatalogue=createRareCatalogueStore();
let rainData=null,rainAt=0,rainRenderedDay=null;
''')
    s=section(s,'async function getGrid(){','function renderRain(){','')
    s=once(s,'summariseRain(rainData,grid,now())','summariseRareRainfall(rainData,rareCatalogue.read(),now())')
    s=once(s,'fmt(s.notable)+" gauges ≥50 mm · "+fmt(s.unknown)+" IFD unverified"','fmt(s.rareCount)+" meet Rare · "+fmt(s.unverified)+" unrated"')
    s=once(s,'(h.notable?fmt(h.notable)+" Notable+":"No verified Notable+ rainfall")+" · "+fmt(h.unverified)+" IFD unverified"','fmt(h.rareCount)+" meet Rare · "+fmt(h.unverified)+" unrated"')
    s=once(s,'const missingIfd=s.unknown||s.hourly.unverified;','const missingRare=s.unverified||s.hourly.unverified||rareCatalogue.status().error;')
    s=once(s,'aepPartial||missingIfd?','aepPartial||missingRare?')
    s=once(s,'"BoM design depths · both periods"','"BoM Rare depth tables · both periods"')
    s=once(s,'missingIfd?"Exact-cell IFD unavailable for some gauges":""','missingRare?"Rare reference coverage incomplete / unavailable":""')
    s=once(s,'getGrid()','rareCatalogue.refresh()')
    if any(x in s for x in ("radar-ftp-feed/ifd.json","loadPersistedIfdCells","missingIfd","summariseRain(","IFD unverified")):raise ValueError("Conventional rainfall reference remains in preview dashboard")
    return s

def map_html(s):
    s=once(s,'AEP Notable+ report','Rare rainfall report')
    s=s.replace('Show 50+ mm observed rainfall and its local rarity explained','Show 50+ mm gauges and shorter verified Rare rainfall bursts').replace('Show BoM rain gauges reporting at least 50 mm','Show 50+ mm gauges and verified Rare bursts below 50 mm')
    s=once(s,'<strong>Measured rainfall</strong>','<strong>Measured rainfall</strong><span><b style="color:#65b6de">●</b> Under 50 mm · Rare benchmark met</span>')
    legacy=r'<strong>How unusual is it here\?</strong>.*?<p>Less rare = below the 20% benchmark\. Unrated = local comparison unavailable\.</p>'
    match=re.search(legacy,s,flags=re.S)
    if not match or s.count('<strong>How unusual is it here?</strong>')!=1:
        raise ValueError("Expected exactly one original rainfall rarity key")
    s=s[:match.start()]+(
'''          <strong>BoM Rare design-depth benchmark</strong>
          <div><i style="background:#39734e"></i><span>1 in 100</span><b>1%</b></div>
          <div><i style="background:#c39b31"></i><span>1 in 200</span><b>0.5%</b></div>
          <div><i style="background:#d47b26"></i><span>1 in 500</span><b>0.2%</b></div>
          <div><i style="background:#d44953"></i><span>1 in 1,000</span><b>0.1%</b></div>
          <div><i style="background:#a25ac7"></i><span>1 in 2,000</span><b>0.05%</b></div>
          <p>Observed rainfall compared with a published local depth. An unmatched duration uses the next longer published row. Below comparison is not a flood all-clear; unrated means the reference is unverified.</p>
''')+s[match.end():]
    return s.replace("</title>"," — Rare rainfall PREVIEW</title>",1)

def package(site,out,source):
    site=site.resolve();out=out.resolve()
    if site==out or site in out.parents or out.exists() or out==Path.cwd(): raise ValueError("Use a new sibling output directory; never alter the production package")
    shutil.copytree(site,out,ignore=shutil.ignore_patterns("preview"))
    layers=out/"src/context-layers"
    for module in MODULES:shutil.copy2(source/"frontend/src/context-layers"/module,layers/module)
    mapfile=layers/"significant-rainfall-operational-v1.js";mapfile.write_text(map_runtime(mapfile.read_text()))
    board=out/"src/qscope-wallboard-v1.js";board.write_text(wallboard_runtime(board.read_text()))
    page=out/"live3d-operational-v9.html";page.write_text(map_html(page.read_text()))
    html=out/"dashboard.html";html.write_text(html.read_text().replace("Awaiting verified IFD references","Awaiting verified Rare references").replace(" AEP rainfall</h2>"," Rare rainfall</h2>").replace("</title>"," — Rare rainfall PREVIEW</title>",1))
    for js in (mapfile,board,*[layers/m for m in MODULES]):subprocess.run(["node","--check",str(js)],check=True)
    (out/"RARE_PREVIEW_ONLY.txt").write_text("STAGING ONLY. No operational switch. Requires complete independently verified coverage and operator acceptance.\n")
    print("RARE_PREVIEW_PACKAGE_ONLY",out)

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--site",type=Path,required=True);p.add_argument("--out",type=Path,required=True)
    a=p.parse_args();package(a.site,a.out,Path.cwd())
