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
      'import {fetchLiveCycloneSnapshot,cycloneSystemRows,renderCycloneSystemCard,cycloneTrackEdition}\n from "./qscope-cyclone-operational-v1.js?v=20261227-track-revision-v1-ldmg-identity-v1";\nimport {createCycloneMetEyeOverlay} from "./qscope-cyclone-meteye-v1.js?v=20261227-track-revision-v1";')
    s=once(s,'let visibleIds=new Set(),previousIds=new Set();',
      'let visibleIds=new Set(),previousIds=new Set(),liveData=null;')
    s=once(s,'visibleIds.clear();previousIds.clear();systemCards.replaceChildren();',
      'visibleIds.clear();previousIds.clear();liveData=null;systemCards.replaceChildren();')
    s=once(s,'if(f.role==="uncertainty_area"){\n        const tint=f.areaKey==="72"?shade72:shade120;',
      'if(["uncertainty_area","watch_area","warning_area"].includes(f.role)){\n'
      '        const zone=f.role!=="uncertainty_area";\n'
      '        const tint=f.role==="warning_area"?Cesium.Color.fromCssColorString("#e87529"):f.role==="watch_area"?Cesium.Color.fromCssColorString("#ffc369"):f.areaKey==="72"?shade72:shade120;')
    s=once(s,'for(const f of s.features){\n      if([', 'for(const f of s.features){\n      if(f.expiresUtc&&Date.parse(f.expiresUtc)<=now().getTime())continue;\n      if([')
    s=once(s,'description:provenance,\n            polygon:', 'description:f.geometrySource==="advice-wkt"?"Original BoM advice "+f.sourceProductId+" · issued "+fmt(f.sourceIssueUtc)+" · expires "+fmt(f.expiresUtc):provenance,\n            polygon:')
    s=once(s,'["forecast_fix","forecast_track","uncertainty_area"].includes(f.role)', '["forecast_fix","forecast_track","uncertainty_area","watch_area","warning_area"].includes(f.role)')
    s=once(s,'name:s.cycloneName+" · genuine issued "+f.areaKey+"h likely-tracks area",',
      'name:s.cycloneName+" · "+(zone?f.role.replace("_"," "):"genuine issued "+f.areaKey+"h likely-tracks area"),')
    s=once(s,'material:tint.withAlpha(f.areaKey==="72"?.20:.10),',
      'material:tint.withAlpha(zone?.23:f.areaKey==="72"?.20:.10),')
    s=once(s,'name:s.cycloneName+" original forecast uncertainty edge",',
      'name:s.cycloneName+" original "+(zone?f.role.replace("_"," ")+" edge":"forecast uncertainty edge"),')
    # The line between fixes is a display aid, not original GML or a polygon.
    s=once(s,'name:s.cycloneName+" · "+f.role,\n          description:provenance,polyline:{',
      'name:s.cycloneName+" · "+(f.geometrySource==="published-fix-connector"?"connected published forecast fixes":f.role),\n          description:provenance+(f.geometrySource==="published-fix-connector"?" · Q-Scope connections between BoM fixes; not an official path polygon":""),polyline:{')
    s=once(s,'description:provenance,polyline:{\n                positions:Cesium.Cartesian3.fromDegreesArray(ring.flat()),',
      'description:f.geometrySource==="advice-wkt"?"Original BoM advice "+f.sourceProductId+" · issued "+fmt(f.sourceIssueUtc)+" · expires "+fmt(f.expiresUtc):provenance,polyline:{\n                positions:Cesium.Cartesian3.fromDegreesArray(ring.flat()),')
    s=once(s,'mapStamp.textContent="BoM ISSUED FORECASTS · "+displayed.length+',
      'mapStamp.textContent=(displayed.some(s=>s.features.some(f=>f.geometrySource==="advice-wkt"))?"BoM ISSUED TRACKS & WARNING AREAS · ":"BoM ISSUED FORECASTS · ")+displayed.length+')
    s=once(s,'description:provenance+" · fix "+fmt(f.validUtc),',
      'description:provenance+" · fix "+fmt(f.validUtc)+(f.accuracyKm!=null?" · BoM position accuracy "+f.accuracyKm+" km":"")+(f.categoryLabel?" · "+f.categoryLabel:""),')
    s=once(s,'material:future?forecast:observed.withAlpha(.7)}});',
      'material:f.geometrySource==="published-fix-connector"&&Cesium.PolylineDashMaterialProperty?new Cesium.PolylineDashMaterialProperty({color:forecast,dashLength:16}):future?forecast:observed.withAlpha(.7)}});')
    s=once(s,'(f.category==null?"":" C"+f.category),',
      '(f.category==null?"":f.category===0?" TL":" C"+f.category),')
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
    s=s[:a]+'''      const parsed=await fetchLiveCycloneSnapshot(fetchRef,{nowMs:now().getTime(),signal:controller.signal});
      if(id!==sequence||destroyed||!toggle.checked)return;
      liveData=parsed;
      storms=parsed.storms;
      options();
      const warningText=parsed.adviceStatus==="no-active-products"?"No current warnings":
        ["active","partial"].includes(parsed.adviceStatus)?parsed.advices.length+" verified current advice(s)":"Cyclone advice details unavailable";
      const forecasts=storms.filter(s=>s.geometrySource!=="advice-polygons-only").length;
      const trackText=forecasts?forecasts+" source-issued forecast(s)":parsed.trackStatus==="no-active-products"?"No current issued forecasts":"Cyclone forecast feed unavailable";
      status.textContent=warningText+" · "+trackText+
        (parsed.adviceStatus==="partial"||parsed.trackStatus==="active-partial"?" · Partial source coverage":"");
'''+s[b:]
    # Dark/contrasting connector on street and terrain maps, visible current
    # location, category-coded forecast markers, actual AEST date/time labels.
    s=once(s,'const forecast=Cesium.Color.fromCssColorString("#fff1e4");',
      'const forecast=Cesium.Color.fromCssColorString("#233b83");')
    s=once(s,'const observed=Cesium.Color.fromCssColorString("#9dc0d0");',
      'const observed=Cesium.Color.fromCssColorString("#15c5da");\n'
      '  const categoryTint=c=>Cesium.Color.fromCssColorString(({0:"#69d9ec",1:"#ffdf55",2:"#ffab46",3:"#ff674c",4:"#df58b9",5:"#a96af4"})[c]??"#ffffff");\n'
      '  const shortFix=t=>new Date(t).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",day:"2-digit",month:"short",hour:"2-digit",minute:"2-digit",hour12:false})+" AEST";')
    s=once(s,'Cesium.Color.fromCssColorString("#e87529"):f.role==="watch_area"?Cesium.Color.fromCssColorString("#ffc369")',
      'Cesium.Color.fromCssColorString("#e52e3f"):f.role==="watch_area"?Cesium.Color.fromCssColorString("#e5a021")')
    s=once(s,'material:tint.withAlpha(zone?.23:f.areaKey==="72"?.20:.10),',
      'material:tint.withAlpha(zone?.38:f.areaKey==="72"?.20:.10),')
    s=once(s,'material:tint,width:2,clampToGround:true',
      'material:tint,width:zone?3:2,clampToGround:true')
    s=once(s,'width:future?4:2,clampToGround:true,',
      'width:future?5:3,clampToGround:true,')
    s=once(s,'point:{pixelSize:future?10:6,color:future?forecast:observed,',
      'point:{pixelSize:future?13:17,color:future?categoryTint(f.category):observed,')
    s=once(s,'...(future?{label:{\n            text:(f.leadHours!=null?"+"+f.leadHours+"h":"Forecast")+\n              (f.category==null?"":f.category===0?" TL":" C"+f.category),',
      '...{label:{\n            text:future?((f.leadHours!=null?"+"+f.leadHours+"h":"Forecast")+(f.category==null?"":f.category===0?" TL":" C"+f.category)+(f.validUtc?" · "+shortFix(f.validUtc):"")):(s.cycloneName+" · current"),')
    s=once(s,'disableDepthTestDistance:Number.POSITIVE_INFINITY}}:{})',
      'disableDepthTestDistance:Number.POSITIVE_INFINITY}}')
    s=once(s,'font:"bold 12px system-ui",fillColor:Cesium.Color.WHITE,',
      'font:"bold 11px system-ui",fillColor:Cesium.Color.WHITE,')
    s=once(s,'outlineColor:Cesium.Color.BLACK,outlineWidth:3,','outlineColor:Cesium.Color.BLACK,outlineWidth:2,')
    s=once(s,'pixelOffset:new Cesium.Cartesian2(12,-14),','pixelOffset:new Cesium.Cartesian2(12,-8),')
    s=once(s,'disableDepthTestDistance:Number.POSITIVE_INFINITY}}','disableDepthTestDistance:Number.POSITIVE_INFINITY}}')
    s=once(s,'pointer-events:none;font-size:11px;border:1px solid',
      'pointer-events:none;white-space:pre-line;font-size:11px;border:1px solid')
    s=once(s,'" of "+storms.length+" cyclone systems shown · NOT standalone official warnings";',
      '" of "+storms.length+" cyclone systems shown\\n"+\n'
      '      "Cyan: current / tropical low · Yellow: C1 · Orange: C2 · Red: C3 · Pink: C4 · Purple: C5\\n"+\n'
      '      (displayed.some(s=>s.features.some(f=>f.role==="watch_area"))?"Amber: BoM cyclone watch · ":"")+\n'
      '      (displayed.some(s=>s.features.some(f=>f.role==="warning_area"))?"Red area: BoM cyclone warning · ":"")+\n'
      '      (displayed.some(s=>s.features.some(f=>f.role==="uncertainty_area"))?"Shaded likely-tracks area: source-issued":"Dashed: published forecast fixes · cone: linked official BoM map");')
    # The operational Cesium viewer disables its InfoBox and its custom
    # camera captures pointers. Use a cyclone-only ancestor tap observer.
    s=once(s,'  const layer=new Cesium.CustomDataSource', '''  const detail=el("section");
  detail.id="qscopeCycloneMapDetail";
  detail.setAttribute("role","region");
  detail.setAttribute("aria-label","Cyclone map details");
  detail.hidden=true;
  detail.style.cssText="position:absolute;z-index:calc(var(--stormtracker-control-z,35) + 1);pointer-events:auto;right:12px;top:100px;width:min(420px,calc(100% - 24px));max-height:min(72vh,calc(100% - 120px));overflow:auto;overscroll-behavior:contain;padding:12px;box-sizing:border-box;background:#102e3df5;color:#f1f8fa;border:1px solid #80bfc9;border-radius:8px;box-shadow:0 5px 20px #0008;line-height:1.45;font-size:13px";
  const close=el("button","Close");
  close.type="button";
  close.setAttribute("aria-label","Close cyclone map details");
  close.style.cssText="float:right;margin:0 0 6px 8px;padding:5px 10px;background:#274f5e;border:1px solid #80bfc9;color:#fff;border-radius:4px;cursor:pointer";
  const pickedTitle=el("strong");
  pickedTitle.style.cssText="display:block;font-size:16px;margin:4px 0 8px";
  const pickedBody=el("div");
  detail.append(close,pickedTitle,pickedBody);
  mapPanel.appendChild(detail);
  function closeDetail(){detail.hidden=true;pickedBody.replaceChildren();}
  close.addEventListener("click",closeDetail);
  detail.addEventListener("keydown",event=>{if(event.key==="Escape")closeDetail();});
  const pickData=new WeakMap(),pickAreas=[];
  const layer=new Cesium.CustomDataSource''')
    s=once(s,'  function clearEntities(){\n    layer.entities.removeAll();',
      '  function clearEntities(){\n    closeDetail();pickAreas.length=0;layer.entities.removeAll();')
    s=once(s,'    for(const f of s.features){\n      if(f.expiresUtc',
      '''    for(const f of s.features){
      const add=entity=>{const e=layer.entities.add(entity);pickData.set(e,{s,f});return e;};
      if(["watch_area","warning_area","uncertainty_area"].includes(f.role))pickAreas.push({s,f});
      if(f.expiresUtc''')
    # Bind every rendered entity to its source role and cyclone identity.
    s=s.replace('layer.entities.add({','add({')
    s=once(s,'  function options(){', '''  function showPicked({s,f}){
    const row=cycloneSystemRows(liveData,{nowMs:now().getTime()}).find(r=>r.systemId===s.systemId);
    if(!row||!visibleIds.has(s.systemId)||!toggle.checked||
       Date.parse(s.expiresUtc)<=now().getTime()||
       (f.expiresUtc&&Date.parse(f.expiresUtc)<=now().getTime()))return;
    const role={
      watch_area:"CYCLONE WATCH AREA",warning_area:"CYCLONE WARNING AREA",
      uncertainty_area:"BoM "+f.areaKey+"h likely-tracks area",
      meteye_range:"BoM MetEye forecast range",
      forecast_fix:"Forecast position",observed_fix:"Current / observed position",
      forecast_track:"Forecast track",observed_track:"Observed track"
    }[f.role]??"Cyclone forecast";
    pickedTitle.textContent=role+" · "+s.cycloneName;
    pickedBody.replaceChildren();
    const note=(label,value)=>{if(value){const p=el("p",label+": "+value);p.style.cssText="margin:5px 0";pickedBody.append(p);}};
    if(f.validUtc)note("Valid",fmt(f.validUtc));
    if(f.role==="forecast_fix"&&Number.isFinite(f.leadHours))note("Forecast lead","+"+f.leadHours+"h");
    if(f.geometry?.type==="Point"){
      const [lon,lat]=f.geometry.coordinates;
      note("Position",Math.abs(lat).toFixed(2)+"° "+(lat<0?"S":"N")+", "+Math.abs(lon).toFixed(2)+"° "+(lon<0?"W":"E"));
      note("Intensity",f.categoryLabel??(f.category===0?"Tropical low":f.category==null?null:"Category "+f.category));
      if(f.accuracyKm!=null)note("Estimated position accuracy",f.accuracyKm+" km");
    }
    if(["uncertainty_area","meteye_range"].includes(f.role))note("Meaning","Possible cyclone centre locations, not the extent of hazardous weather");
    if(f.role==="meteye_range")note("Source","Original BoM MetEye forecast imagery; independently updated");
    if(["watch_area","warning_area"].includes(f.role))
      note("Issued",fmt(f.sourceIssueUtc??row.advice?.issueUtc??s.issueUtc));
    const card=renderCycloneSystemCard(documentRef,row,{selectedRole:f.role});
    card.style.cssText="display:grid;gap:5px;padding:8px 0;border-top:1px solid #527783";
    for(const summary of card.querySelectorAll("a,summary"))summary.style.cssText="color:#9cdefb;cursor:pointer";
    const warning=card.querySelector(".cyclone-full-advice:not(.cyclone-official-graphic)");
    if(warning)warning.open=true;
    pickedBody.append(card);
    detail.hidden=false;
  }
  function ringContains(ring,lon,lat){
    let inside=false;
    for(let i=0,j=ring.length-1;i<ring.length;j=i++){
      const [xi,yi]=ring[i],[xj,yj]=ring[j];
      if((yi>lat)!==(yj>lat)&&lon<(xj-xi)*(lat-yi)/(yj-yi)+xi)inside=!inside;
    }
    return inside;
  }
  function areaContains(geometry,lon,lat){
    const parts=geometry.type==="Polygon"?[geometry.coordinates]:geometry.coordinates;
    return parts.some(rings=>ringContains(rings[0],lon,lat)&&!rings.slice(1).some(r=>ringContains(r,lon,lat)));
  }
  function pickCycloneAt(position){
    const movement={position};
    if(!toggle.checked||destroyed)return;
    // Select only our own data source; unrelated layer handlers remain intact.
    const hits=viewer.scene.drillPick(movement.position,12);
    let lineOrArea=null;
    for(const hit of hits){
      const e=hit.id??hit.primitive?.id;
      const data=pickData.get(e);
      if(!data||!layer.entities.contains(e))continue;
      if(data.f.role.endsWith("_fix")){
        // A line or classification pick can overlap a nearby forecast label.
        // Only give the fix precedence at its actual on-screen marker.
        const position=e.position?.getValue(viewer.clock.currentTime);
        const pixel=position&&Cesium.SceneTransforms.worldToWindowCoordinates(viewer.scene,position);
        if(pixel&&Cesium.Cartesian2.distance(pixel,movement.position)<=11){showPicked(data);return;}
        continue;
      }
      lineOrArea??=data;
    }
    // Ground classification primitives can be absent from Cesium's pick
    // buffer. Test the clicked globe position against the original actual
    // polygon rings; give current warning/watch areas precedence over cone.
    const cart=viewer.scene.globe.pick(viewer.camera.getPickRay(movement.position),viewer.scene)
      ??viewer.camera.pickEllipsoid(movement.position);
    if(cart){
      const p=Cesium.Cartographic.fromCartesian(cart),lon=Cesium.Math.toDegrees(p.longitude),lat=Cesium.Math.toDegrees(p.latitude);
      const areas=pickAreas.filter(x=>(!x.f.expiresUtc||Date.parse(x.f.expiresUtc)>now().getTime())&&areaContains(x.f.geometry,lon,lat));
      const zone=areas.find(x=>x.f.role==="warning_area")??areas.find(x=>x.f.role==="watch_area")??areas.find(x=>x.f.role==="uncertainty_area");
      if(zone){showPicked(zone);return;}
      if(lineOrArea){showPicked(lineOrArea);return;}
      // The public MetEye uncertainty area is imagery, not vector geometry.
      // Only a non-transparent pixel of the current associated source image
      // can select the forecast, with native warning areas taking priority.
      const hit=metEye.hitTest(lon,lat);
      const storm=hit&&storms.find(s=>s.systemId===hit.systemId&&cycloneTrackEdition(s)===hit.edition);
      if(storm&&visibleIds.has(storm.systemId)){showPicked({s:storm,f:{role:"meteye_range"}});return;}
    }
    if(lineOrArea)showPicked(lineOrArea);
  }
  // Q-Scope owns pointer gestures in capture phase on #cesiumContainer.
  // Observe the ancestor BEFORE those existing handlers consume events. The
  // camera/measurement/other map handlers keep their existing behaviour.
  // Only a stationary primary pointer on the actual map canvas selects;
  // never select on drag, pinch, cancellation, or a map/UI control.
  const pickCanvas=viewer.scene.canvas,pointerIds=new Set();
  let tap=null;
  const pointerOptions={capture:true,passive:true};
  function pointerDown(event){
    if(pointerIds.size){tap=null;if(event.target===pickCanvas)pointerIds.add(event.pointerId);return;}
    if(!toggle.checked||destroyed||event.target!==pickCanvas||event.button!==0||
       event.shiftKey||event.ctrlKey||event.altKey||event.metaKey||
       documentRef.getElementById("measureToggle")?.checked)return;
    pointerIds.add(event.pointerId);
    tap={id:event.pointerId,x:event.clientX,y:event.clientY};
  }
  function pointerMove(event){
    if(tap?.id===event.pointerId&&Math.hypot(event.clientX-tap.x,event.clientY-tap.y)>=4)tap=null;
  }
  function cancelPointer(event){
    pointerIds.delete(event.pointerId);
    if(tap?.id===event.pointerId)tap=null;
  }
  function pointerUp(event){
    const candidate=tap;
    cancelPointer(event);
    if(!candidate||candidate.id!==event.pointerId||
       Math.hypot(event.clientX-candidate.x,event.clientY-candidate.y)>=4||
       documentRef.getElementById("measureToggle")?.checked)return;
    const rect=pickCanvas.getBoundingClientRect(),x=event.clientX-rect.left,y=event.clientY-rect.top;
    if(x<0||y<0||x>=rect.width||y>=rect.height)return;
    // Run after the existing gesture's release; no preventDefault, no
    // stopPropagation, no changes to Q-Scope's stateful camera controller.
    queueMicrotask(()=>pickCycloneAt(new Cesium.Cartesian2(x,y)));
  }
  const pickListeners=[["pointerdown",pointerDown],["pointermove",pointerMove],
    ["pointerup",pointerUp],["pointercancel",cancelPointer],["lostpointercapture",cancelPointer]];
  for(const [event,handler] of pickListeners)mapPanel.addEventListener(event,handler,pointerOptions);
  function destroyPicking(){
    tap=null;pointerIds.clear();
    for(const [event,handler] of pickListeners)mapPanel.removeEventListener(event,handler,true);
  }
  function options(){''')
    s=once(s,'      mapStamp.remove();container.remove();',
      '      destroyPicking();detail.remove();mapStamp.remove();container.remove();')
    s=once(s,'cone: linked official BoM map");','cone: linked official BoM map")+"\\nSelect cyclone areas or track markers for advice";')
    s=once(s,'  function clearEntities(){',
      '''  let baseStamp="";
  // MetEye includes its own source-issued labels (UTC). Do not duplicate
  // them with our local labels or touch/trace source pixels to remove text.
  // Preserve all clickable point entities; their AEST detail is unchanged.
  function setCycloneLabelPresentation(available,reason){
    if(mapStamp.hidden||!toggle.checked)return;
    for(const entity of layer.entities.values)if(entity.label)entity.label.show=!available;
    mapStamp.dataset.metEye=available?"available":reason??"unavailable";
    mapStamp.textContent=available?
      baseStamp.replace("cone: linked official BoM map","grey: BoM MetEye forecast range (independently updated)")+"\\nBoM image labels: UTC · Select coloured markers for AEST":
      baseStamp+"\\nQ-Scope forecast labels: AEST";
    viewer.scene.requestRender();
  }
  const metEye=createCycloneMetEyeOverlay({Cesium,viewer,documentRef,fetchRef,now,onStatus:setCycloneLabelPresentation});
  function clearEntities(){''')
    s=once(s,'    if(!toggle.checked)return;\n    const displayed=',
      '    if(!toggle.checked){metEye.clear();return;}\n    const displayed=')
    s=once(s,'    if(!displayed.length){\n      focus.disabled=',
      '    if(!displayed.length){\n      metEye.clear();focus.disabled=')
    s=once(s,'    mapStamp.hidden=false;focus.disabled=false;',
      '''    baseStamp=mapStamp.textContent;
    mapStamp.hidden=false;focus.disabled=false;
    // Original vector cone has priority. MetEye is a national raster; do not
    // attach a national image to an ambiguous multi-system selection.
    if(storms.length===1&&displayed.length===1&&displayed[0].geometrySource==="published-forecast-fixes"&&
       !displayed[0].features.some(f=>f.role==="uncertainty_area")){
      const pending=metEye.update(displayed[0]);
      setCycloneLabelPresentation(metEye.available);
      void pending.then(ok=>{
        if(ok&&metEye.available)setCycloneLabelPresentation(true);
      });
    }else{
      metEye.clear();
      setCycloneLabelPresentation(false);
    }''')
    s=once(s,'    focus.disabled=true;clearEntities();','    focus.disabled=true;metEye.clear();clearEntities();')
    s=once(s,'      destroyPicking();detail.remove();','      metEye.destroy();destroyPicking();detail.remove();')
    return s

def apply(site,front):
    target=site/"src/internal-cyclone-live-qa-v1.js"
    target.write_text(update(target.read_text(encoding="utf-8")),encoding="utf-8")
    for n in ("qscope-cyclone-operational-v1.js","internal-cyclone-feed-v1.js","official-cyclone-track-contract-v1.js","qscope-cyclone-meteye-v1.js"):
        copy2(front/"src"/n,site/"src"/n)
    (site/"src/context-layers").mkdir(parents=True,exist_ok=True)
    copy2(front/"src/context-layers/qscope-ldmg-identity-v1.js",site/"src/context-layers/qscope-ldmg-identity-v1.js")
    # Update the cyclone import plus its operational host entry-point cache
    # key so an existing browser cannot reuse the host's previous import.
    host=site/"src/live3d-operational-v9.js"
    code=host.read_text(encoding="utf-8")
    host.write_text(once(code,'./internal-cyclone-live-qa-v1.js?v=multi-issued-cyclones-20261030-v1',
       './internal-cyclone-live-qa-v1.js?v=multi-issued-cyclones-20261030-v1-cyclone-track-revision-20261227-v1-ldmg-identity-v1'),encoding="utf-8")
    page=site/"live3d-operational-v9.html"
    page.write_text(once(page.read_text(encoding="utf-8"),'./src/live3d-operational-v9.js?v=',
       './src/live3d-operational-v9.js?v=cyclone-track-revision-20261227-v1-ldmg-identity-v1-'),encoding="utf-8")
    index=site/"index.html"
    index.write_text(once(index.read_text(encoding="utf-8"),'live3d-operational-v9.html?v=',
       'live3d-operational-v9.html?v=cyclone-track-revision-20261227-v1-ldmg-identity-v1-'),encoding="utf-8")
    for p in (target,host,site/"src/qscope-cyclone-operational-v1.js"):
        subprocess.run(["node","--check",str(p)],check=True)

if __name__=="__main__":
    parser=argparse.ArgumentParser();parser.add_argument("--site",required=True,type=Path);parser.add_argument("--front",type=Path,default=Path("frontend"))
    args=parser.parse_args()
    apply(args.site,args.front)


