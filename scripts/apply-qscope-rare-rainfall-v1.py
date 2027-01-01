#!/usr/bin/env python3
"""Final production-only Rare rainfall migration over all approved report overlays.

Keep original IFD assets and historical previews intact for rollback. The root
map imports a NEW runtime generated from the packaged SES/district/export
runtime, then explicitly removes every conventional grading/point lookup.
"""
from pathlib import Path
from shutil import copy2
import re
import subprocess

root=Path("_site")
layers=root/"src/context-layers"
legacy=layers/"significant-rainfall-operational-v1.js"
runtime=layers/"significant-rainfall-rare-operational-v1.js"
page=root/"live3d-operational-v9.html"
engine=root/"src/live3d-operational-v9.js"
index=root/"index.html"

def once(s,old,new):
    assert s.count(old)==1, (old[:100],s.count(old))
    return s.replace(old,new,1)

def span(s,start,end,replacement):
    assert s.count(start)==1 and s.count(end)==1,(start,end)
    a=s.index(start);b=s.index(end,a+len(start))
    return s[:a]+replacement+s[b:]

for name in ("rainfall-rare-table-v1.js","rainfall-rare-consumers-v1.js",
             "rainfall-rare-catalogue-v1.js","rainfall-rare-report-export-v1.js"):
    copy2(Path("frontend/src/context-layers")/name,layers/name)

s=legacy.read_text(encoding="utf-8")
s=once(s,"qualifiesAepRainfallSnapshot,rainfallBand,rainfallReportingStart,validatedRainfallPayload","qualifiesAepRainfallSnapshot,rainfallReportingStart,validatedRainfallPayload")
s=once(s,"createSeverityMarkerLayers,rainfallIconPriority","createSeverityMarkerLayers")
s=span(s,'import {classifyRainfallAep,','import {catchmentForStation,','''import {createRareCatalogue,unverifiedApprovedRareLocations} from "./rainfall-rare-catalogue-v1.js";
import {prepareRareRainfallPeriod,buildRareRainfallReport,rareMapRows,rareMapDisplay,rareMapPriority,rareRainfallDetail,rareDurationLabel} from "./rainfall-rare-consumers-v1.js";
import {rareRainfallDisplay} from "./rainfall-rare-table-v1.js";
''')
s=span(s,'import {rainfallReportExportHtml}', 'export const SIGNIFICANT_RAINFALL_RELAY','''import {rainfallRareReportExportHtml,queenslandRainfallExportGroups} from "./rainfall-rare-report-export-v1.js?v=20270101-qld-export-v1-observation-labels-v1";
''')
s=span(s,'export function rainfallRarityDisplay(aep){','// Shrink ONLY the droplet','''export function rainfallRarityDisplay(grade){return rareRainfallDisplay(grade);}
export function significantRainfallDisplay(record){return rareMapDisplay(record);}
''')
s=once(s,"const fontSize=rarity.short.length>9?9:10;","""const short=record.rare?.odds?"≥1:"+record.rare.odds.toLocaleString("en-AU"):record.rare?.classification==="below-comparison"?"Below 1:100":"Unrated";
 const fontSize=short.length>10?9:10;
 const textColor=[200,500].includes(record.rare?.odds)?"#17242d":"#fff";""")
s=once(s,"'font-family=\"Arial,sans-serif\" font-weight=\"700\" font-size=\"'+fontSize+'\">'+\n rarity.short", "'font-family=\"Arial,sans-serif\" font-weight=\"700\" font-size=\"'+fontSize+'\">'+\n short")
s=once(s,"'<text x=\"60\" y=\"26\" text-anchor=\"middle\" fill=\"#fff\" '+","'<text x=\"60\" y=\"26\" text-anchor=\"middle\" fill=\"'+textColor+'\" '+")
s=once(s,"rainfallReportExportHtml(reportExportGroups)","rainfallRareReportExportHtml(reportExportGroups,reportMode,sesRegionRegistry)")
# On-screen regional views intentionally retain cross-border gauges.
# The export alone requires verified Queensland jurisdiction, regardless
# of grouping mode, and is disabled until at least one row passes.
s=once(s,'  if(reportExportButton)reportExportButton.disabled=reportExportGroups.length===0;',
       '''  const exportScope=queenslandRainfallExportGroups(reportExportGroups,sesRegionRegistry);
  if(reportExportButton){
   reportExportButton.disabled=!exportScope.included;
   reportExportButton.title="Queensland-only HTML: "+exportScope.included+" eligible; "+exportScope.interstate+" interstate and "+exportScope.unverified+" location-unverified excluded.";
  }''')
s=once(s,'if(crossBorderListed)reportSummary.textContent+=" · "+crossBorderListed+\n   " cross-border gauge"+(crossBorderListed===1?"":"s");',
       '''if(crossBorderListed)reportSummary.textContent+=" · "+crossBorderListed+
    " cross-border gauge"+(crossBorderListed===1?"":"s");
  if(exportScope.interstate||exportScope.unverified)reportSummary.textContent+=" · QLD HTML export: "+
    exportScope.included+" eligible"+(exportScope.interstate?" · "+exportScope.interstate+" interstate excluded":"")+
    (exportScope.unverified?" · "+exportScope.unverified+" location-unverified excluded":"");''')
s=span(s," let ifdGrid="," let basinRegistry=",""" const rareCatalogue=createRareCatalogue({fetchImpl,now});
 let periodModel=null;
""")
s=span(s," const pendingCells=new Set(),attempts=new Map(),queue=[];"," const say=","")
s=span(s,'  detailRow(rows,"How unusual here?",','  detailRow(rows,"Interpretation",','''  const detail=rareRainfallDetail(record);
  detailRow(rows,"Rare benchmark",detail.rarity.description);
  if(record.rare.odds)detailRow(rows,"Annual exceedance benchmark","1 in "+record.rare.odds.toLocaleString("en-AU"));
  detailRow(rows,"Rainfall duration comparison",detail.duration);
  if(record.rare.reason)detailRow(rows,"Reference status",record.rare.reason);
  if(Number.isFinite(detail.comparisonDepthMm))detailRow(rows,"Published design depth",detail.comparisonDepthMm.toFixed(1)+" mm");
  if(record.rare.cell)detailRow(rows,"Rare grid cell",record.rare.cell);
  if(detail.referenceUrl){
   detailRow(rows,"Source",detail.source);
   detailRow(rows,"Reference verified",formatted(detail.verifiedUtc));
   const reference=document.createElement("a");
   reference.href=detail.referenceUrl;reference.target="_blank";reference.rel="noopener noreferrer";
   reference.textContent="Official BoM Rare depth table";rows.append(reference);
  }
''')
s=once(s,"buildSignificantRainfallReport(visibleRows,reportMode)","buildRareRainfallReport(periodModel??prepareRareRainfallPeriod(source,period,rareCatalogue.grid,now()),reportMode)")
s=once(s,'"Notable+ rainfall locations"','"Land & coastal Rare rainfall benchmark locations"')
s=once(s,'"Significant rainfall totals"','"Land & coastal rainfall totals"')
s=once(s,"const pending=visibleRows.filter(x=>x.aep?.pending).length;","const unrated=periodModel?.unverified??0;")
s=once(s,'(reportMode==="aep"&&pending?" · "+pending+" IFD lookups pending":"");','(reportMode==="aep"&&unrated?" · "+unrated+" wet gauges unrated statewide":"");')
s=once(s,'  reportSummary.textContent=filteringDistrict?','''  if(reportMode==="aep"){
   const gaps=unverifiedApprovedRareLocations(rareCatalogue.grid);
   if(gaps.length)reportStatus.textContent+=" · Unverified Rare reference locations: "+gaps.map(g=>g.name+" ("+g.id+")").join(", ");
  }
  reportSummary.textContent=filteringDistrict?''')
s=once(s,'model.total+" stations Notable or rarer, from "+model.observedCount+" stations with 50+ mm"+\n   (model.unknownCount?" · "+model.unknownCount+" unrated/checking":""):','model.total+" stations meeting ≥ 1 in 100 Rare benchmark, from "+model.observedCount+" reporting gauges":')
s=once(s,'rainfallRarityDisplay(station.aep).short+','rainfallRarityDisplay(station.rare).short+\n      (reportMode==="aep"?" · "+rareDurationLabel(station.rare):"")+')
s=once(s,'else if(reportMode==="aep"){queueIfdLookups();void loadCatchments();}','else if(reportMode==="aep"){void updateRareCatalogue();void loadCatchments();}')
s=span(s,"  const records=source?.observations?.[period]??[];","  severityLayers.clear();","""  const exceptions=document.getElementById("rareReferenceExceptions");
  if(exceptions){
   const gaps=unverifiedApprovedRareLocations(rareCatalogue.grid);
   exceptions.hidden=!gaps.length;
   exceptions.textContent=gaps.length?"Unverified Rare reference locations: "+gaps.map(g=>g.name+" ("+g.id+")").join(", ")+". Observed totals retained.":"";
  }
  periodModel=prepareRareRainfallPeriod(source,period,rareCatalogue.grid,now());
  visibleRows=rareMapRows(periodModel);
""")
s=once(s,"rainfallIconPriority(record.aep)","rareMapPriority(record.rare)")
s=once(s,"rainfallRarityDisplay(record.aep).description","rainfallRarityDisplay(record.rare).description")
s=once(s,"  queueIfdLookups();\n","")
s=span(s,"  const stale=records.filter("," async function refresh(force=false){","""  const stale=periodModel.stale,high=periodModel.heavy,rarer=periodModel.rareCount,unknown=periodModel.unverified;
  say("Land & coastal rain (BoM) "+label+": "+periodModel.significant.length+" stations at 50+ mm"+
   (high?" · "+high+" at 100+ mm":"")+
   " · "+rarer+" verified Rare"+
   (unknown?" · "+unknown+" wet gauges unrated":"")+
   (failed?" · "+failed+" regional/period BoM source(s) unavailable":"")+
   (stale?" · "+stale+" stale readings excluded":"")+
   " · checked "+formatted(source?.checkedAt),
    failed||stale||unknown?"warning":"ok");
 }
 async function updateRareCatalogue(){
  const before=rareCatalogue.grid;
  await rareCatalogue.refresh();
  if(before!==rareCatalogue.grid&&(collection.show||reportDialog?.open))render();
 }
""")
s=once(s,"// Show persisted classifications immediately; the shared catalogue loads\n   // independently and is never a prerequisite for the first map paint.\n   void updateIfdCatalogue();","// Independently refresh the verified Rare reference catalogue; retain measured gauge totals.\n   void updateRareCatalogue();")
s=once(s,"  if(renderTimer!==null)clearTimeout(renderTimer);renderTimer=null;\n  queue.length=0;\n","")
# A report opened while the layer is off must still refresh on the normal cadence.
s=once(s,'if(!document.hidden&&collection.show)refresh().catch(()=>{});','if(!document.hidden&&(collection.show||reportDialog?.open))refresh(Boolean(reportDialog?.open)).catch(()=>{});')
# Map/unknown/stale source handling retains the original refresh behaviour.
assert not re.search(r'\b(classifyRainfallAep|queueIfdLookups|updateIfdCatalogue|ifdGrid|loadPersistedIfdCells|persistVerifiedIfdCell|IFD_LOOKUP_CONCURRENCY)\b|qld-ifd-point|/ifd\.json',s)
s=s.replace('"Checking BoM significant rainfall…"','"Checking land & coastal rain (BoM)…"')
s=s.replace('"Significant rainfall unavailable · "','"Land & coastal rain unavailable · BoM · "')
s=s.replace('"Significant rainfall off','"Land & coastal rain off')
runtime.write_text(s,encoding="utf-8")

h=page.read_text(encoding="utf-8")
h=once(h,"AEP Notable+ report","Rare AEP report")
h=once(h,"●</span> Significant rain</label>","●</span> Land &amp; coastal · Significant rain</label>")
h=once(h,">Export current view</button>",">Export Queensland HTML</button>")
h=once(h,"Show 50+ mm observed rainfall and its local rarity explained","Show land &amp; coastal rain gauges (BoM) at 50+ mm or meeting a verified Rare benchmark")
h=once(h,'<span><b class="significant-red">●</b> 100+ mm</span></div>','<span><b class="significant-red">●</b> 100+ mm</span><span><b style="color:#65b6de">●</b> Under 50 mm · Rare benchmark met</span></div>')
h=span(h,'        <div class="rainfall-rarity-key"','        \n      </details>\n      <!-- SIG_RAIN_ROW_END -->','''        <div class="rainfall-rarity-key" aria-label="BoM Rare design rainfall benchmark">
          <strong>BoM Rare table · highest benchmark met</strong>
          <div><i style="background:#39734e"></i><span>1 in 100</span><b>1%</b><span>AEP</span></div>
          <div><i style="background:#c39b31"></i><span>1 in 200</span><b>0.5%</b><span>AEP</span></div>
          <div><i style="background:#d47b26"></i><span>1 in 500</span><b>0.2%</b><span>AEP</span></div>
          <div><i style="background:#d44953"></i><span>1 in 1,000</span><b>0.1%</b><span>AEP</span></div>
          <div><i style="background:#a25ac7"></i><span>1 in 2,000</span><b>0.05%</b><span>AEP</span></div>
          <p>Below 1:100 = below the 1-in-100 published comparison row. Unrated = no verified exact-cell comparison.</p>
          <p id="rareReferenceExceptions" hidden></p>
          <p>Since 9 am uses the next-longer published duration; fixed 1 h and 24 h use exact rows. <b>Not flood severity.</b></p>
        </div>
''')
h=once(h,"AEP describes local rainfall rarity, not flood severity.","Rare AEP describes the highest BoM design-depth benchmark met at the stated comparison duration, not flood severity. No calculated or neighbouring reference is used.")
h=once(h,"src/live3d-operational-v9.js?v=","src/live3d-operational-v9.js?v=20261230-rare-v1-qld-export-20270101-v1-observation-labels-v1-")
page.write_text(h,encoding="utf-8")
engine.write_text(once(engine.read_text(),"significant-rainfall-operational-v1.js?v=","significant-rainfall-rare-operational-v1.js?v=20261230-rare-v1-qld-export-20270101-v1-observation-labels-v1-"))
index.write_text(once(index.read_text(),"live3d-operational-v9.html?v=","live3d-operational-v9.html?v=20261230-rare-v1-qld-export-20270101-v1-observation-labels-v1-"))
with (root/"BUILD.txt").open("a",encoding="utf-8") as f:
    f.write("Q-SCOPE BOM RARE DESIGN DEPTH MIGRATION: map/popups/regional report/export and two wallboard pies share exact-cell Rare grades; no conventional IFD runtime lookup or interpolation; HTML export verified Queensland only.\n")
subprocess.run(["node","--check",str(runtime)],check=True)
print("Q_SCOPE_RARE_OPERATIONAL_OVERLAY_OK")
