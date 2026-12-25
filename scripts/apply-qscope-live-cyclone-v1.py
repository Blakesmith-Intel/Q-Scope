#!/usr/bin/env python3
"""Patch ONLY the final packaged cyclone renderer and copy shared source contracts."""
from pathlib import Path
from shutil import copy2
import argparse, subprocess

def once(s,a,b):
    if s.count(a)!=1:raise RuntimeError("Unexpected cyclone anchor: "+a[:100])
    return s.replace(a,b,1)

def update(s):
    s=once(s,'import {validateInternalCycloneSnapshot}\n from "./internal-cyclone-feed-v1.js";',
      'import {fetchLiveCycloneSnapshot,cycloneSystemRows,renderCycloneSystemCard,cycloneAccessToken,cycloneAccessRequired,createCycloneAccessControl}\n from "./qscope-cyclone-operational-v1.js?v=20261225-private-v2";')
    s=once(s,'let visibleIds=new Set(),previousIds=new Set();',
      'let visibleIds=new Set(),previousIds=new Set(),liveData=null;\n  const accessRow=el("div");container.appendChild(accessRow);\n  function updateAccessRow(){accessRow.replaceChildren(createCycloneAccessControl(documentRef,()=>{clear();updateAccessRow();if(toggle.checked)void refresh();}));}')
    s=once(s,'visibleIds.clear();previousIds.clear();systemCards.replaceChildren();',
      'visibleIds.clear();previousIds.clear();liveData=null;systemCards.replaceChildren();')
    s=once(s,'if(f.role==="uncertainty_area"){\n        const tint=f.areaKey==="72"?shade72:shade120;',
      'if(["uncertainty_area","watch_area","warning_area"].includes(f.role)){\n'
      '        const zone=f.role!=="uncertainty_area";\n'
      '        const tint=f.role==="warning_area"?Cesium.Color.fromCssColorString("#e87529"):f.role==="watch_area"?Cesium.Color.fromCssColorString("#ffc369"):f.areaKey==="72"?shade72:shade120;')
    s=once(s,'name:s.cycloneName+" · genuine issued "+f.areaKey+"h likely-tracks area",',
      'name:s.cycloneName+" · "+(zone?f.role.replace("_"," "):"genuine issued "+f.areaKey+"h likely-tracks area"),')
    s=once(s,'material:tint.withAlpha(f.areaKey==="72"?.20:.10),',
      'material:tint.withAlpha(zone?.23:f.areaKey==="72"?.20:.10),')
    s=once(s,'name:s.cycloneName+" original forecast uncertainty edge",',
      'name:s.cycloneName+" original "+(zone?f.role.replace("_"," ")+" edge":"forecast uncertainty edge"),')
    s=once(s,'''    for(const s of storms){
      const card=el("section");''','''    const all=cycloneSystemRows(liveData,{nowMs:now().getTime()});
    for(const item of all){
      const s=item.storm;
      if(!s){systemCards.appendChild(renderCycloneSystemCard(documentRef,item));continue;}
      const card=el("section");''')
    s=once(s,'''      const notice=el("p","Warnings for "+s.cycloneName+
        ": separately issued BoM bulletins, not verified by this forecast source.");''',
      '''      const notice=el("p",item.advice?"Matching source-issued cyclone advice":"No matching current cyclone advice verified; track alone is not a warning.");''')
    s=once(s,'card.append(name,source,mapLabel,focusOne,notice,warningLink);',
      'card.append(name,source,mapLabel,focusOne,notice,renderCycloneSystemCard(documentRef,item),warningLink);')
    a=s.index("      // This path needs a real browser-accessible feed;")
    b=s.index("    }catch(error){",a)
    s=s[:a]+'''      if(!cycloneAccessToken()){clear();if(!accessRow.children.length)updateAccessRow();status.textContent="Unlock private cyclone data to show original BoM advice and tracks.";return;}
      updateAccessRow();
      const parsed=await fetchLiveCycloneSnapshot(fetchRef,{nowMs:now().getTime(),signal:controller.signal});
      if(id!==sequence||destroyed||!toggle.checked)return;
      liveData=parsed;
      storms=parsed.storms;
      options();
      const warningText=parsed.adviceStatus==="no-active-products"?"No current warnings":
        ["active","partial"].includes(parsed.adviceStatus)?parsed.advices.length+" verified current advice(s)":"Cyclone advice details unavailable";
      const trackText=storms.length?storms.length+" source-issued forecast(s)":parsed.trackStatus==="no-active-products"?"No current issued forecasts":"Cyclone forecast feed unavailable";
      status.textContent=warningText+" · "+trackText+
        (parsed.adviceStatus==="partial"||parsed.trackStatus==="active-partial"?" · Partial source coverage":"");
'''+s[b:]
    s=once(s,'      clear();\n      status.textContent="Cyclone forecast feed unavailable — warning status not checked. Check BoM.\\n"+','      clear();\n      if(cycloneAccessRequired(error)){updateAccessRow();status.textContent="Cyclone access key rejected. Unlock private cyclone data.";return;}\n      status.textContent="Cyclone forecast feed unavailable — warning status not checked. Check BoM.\\n"+')
    s=once(s,'timer=null;clear();reload.disabled=true;','timer=null;clear();accessRow.replaceChildren();reload.disabled=true;')
    return s

def apply(site,front):
    target=site/"src/internal-cyclone-live-qa-v1.js"
    target.write_text(update(target.read_text(encoding="utf-8")),encoding="utf-8")
    for n in ("qscope-cyclone-operational-v1.js","internal-cyclone-feed-v1.js","official-cyclone-track-contract-v1.js"):
        copy2(front/"src"/n,site/"src"/n)
    # Only change the already accepted cyclone module import cache key.
    host=site/"src/live3d-operational-v9.js"
    code=host.read_text(encoding="utf-8")
    host.write_text(once(code,'./internal-cyclone-live-qa-v1.js?v=multi-issued-cyclones-20261030-v1',
       './internal-cyclone-live-qa-v1.js?v=multi-issued-cyclones-20261030-v1-private-20261225-v2'),encoding="utf-8")
    for p in (target,host,site/"src/qscope-cyclone-operational-v1.js"):
        subprocess.run(["node","--check",str(p)],check=True)

if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("--site",required=True,type=Path);parser.add_argument("--front",type=Path,default=Path("frontend"))
    args=parser.parse_args()
    apply(args.site,args.front)
