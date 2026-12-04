"""Verify per-area scope using paired BoM product XML and CAP; evidence only."""
import datetime as dt
import json
import pathlib
import re
from collections import defaultdict
from probe_qscope_flood_scope_v1 import reconcile, CACHE

ACTIVE={"NEW","UPD"}
FINAL={"FIN","CAN"}
SEVERITIES={"Minor":"Minor","Moderate":"Moderate","Severe":"Major","Extreme":"Major"}
def stamp(s):
    t=dt.datetime.fromisoformat(s.replace("Z","+00:00"))
    if t.tzinfo is None:raise ValueError("Missing timezone")
    return t
def pair(code,xml,cap):
    a=xml["amoc"]
    if (a.get("identifier")!=code or xml.get("sender")!="Australian Government Bureau of Meteorology"
        or a.get("status")!="O" or a.get("service")!="HFW" or a.get("product-type")!="W"
        or cap.get("status")!="Actual" or cap.get("root")!="alert"):
        raise ValueError("Not a matched official operational product")
    kind={"WFL":"warning","WFT":"watch"}.get(a.get("sub-service"))
    phase=a.get("phase")
    if not kind or phase not in ACTIVE|FINAL:raise ValueError("Unknown product or phase")
    issued=a["issue-time-utc"];expiry=a["expiry-time"]
    if stamp(expiry)<stamp(issued):raise ValueError("Invalid validity")
    # CAP sent time may differ slightly from issue time, but not by hours.
    if abs((stamp(cap["sent"])-stamp(issued)).total_seconds())>300:raise ValueError("CAP edition mismatch")
    wanted={"river-basin","river-site"} if kind=="warning" else {"flood-watch-area"}
    areas={}
    for entry in xml["areas"]:
        v=entry["attributes"]
        if v.get("type") not in wanted or not v.get("phase"):continue
        key=v["aac"]
        if key in areas or v["phase"] not in ACTIVE|FINAL:raise ValueError("Duplicate or unknown phase")
        areas[key]=v
    if not areas:raise ValueError("No explicit phased areas")
    cap_areas={}
    for info in cap["info"]:
        if info.get("event")!="Riverine Flood":raise ValueError("Unexpected CAP event")
        if stamp(info["expires"])!=stamp(expiry):raise ValueError("CAP validity mismatch")
        for block in info["areas"]:
            for name,key in block["geocodes"]:
                if name!="AMOC-AreaCode":continue
                if key in cap_areas:raise ValueError("Multiple CAP entries for area")
                cap_areas[key]=info
    if set(cap_areas)!=set(areas):raise ValueError("CAP/XML area mismatch")
    result=[]
    for key,v in areas.items():
        info=cap_areas[key]
        title=info.get("headline") or ""
        if phase in FINAL and v["phase"] not in FINAL:raise ValueError("Final product with active area")
        if v["phase"] in FINAL:severity=None
        elif kind=="watch":severity="Watch"
        else:
            # CAP standard severity is not alone enough to assert a river stage.
            m=re.search(r"\b(Minor|Moderate|Major) Flood Warning\b",title,re.I)
            if m and SEVERITIES.get(info.get("severity"))==m[1].title():severity=m[1].title()
            elif re.search(r"\bGeneral(?:ised|ized)? Flood Warning\b",title,re.I):severity="General"
            else:raise ValueError("Unclassified active warning severity")
        result.append({"aac":key,"type":v["type"],"phase":v["phase"],"description":v.get("description"),"severity":severity})
    return {"product":code,"kind":kind,"phase":phase,"issued":issued,"expiry":expiry,"areas":result}

def allocations(edition,sites):
    by_aac={(r["product"],r["attributes"]["AAC"]):r for r in CACHE["catchments"]}
    site_index={r["attributes"]["AAC"]:r for r in sites}
    out=[]
    for a in edition["areas"]:
        if not a["severity"]:continue
        key=a["aac"];code=edition["product"]
        if a["type"]=="river-site":
            site=site_index.get(key)
            if not site or site["attributes"]["PRODUCT_ID"]!=code:
                out.append({**a,"confirmed":[],"review":[],"status":"unresolved-site"});continue
            names=[CACHE["councilMapping"][n] for n in site["lgas"]]
            out.append({**a,"confirmed":names if site["locationStatus"]=="unique" else [],"review":names if site["locationStatus"]!="unique" else [],"status":"forecast-site" if site["locationStatus"]=="unique" else "unresolved-site"})
        else:
            layer="IDM00020" if edition["kind"]=="watch" else "IDM00017"
            row=by_aac.get((layer,key))
            if not row or (layer=="IDM00017" and row["attributes"]["PRODUCT_ID"]!=code):
                out.append({**a,"confirmed":[],"review":[],"status":"outside-or-unresolved"});continue
            out.append({**a,"confirmed":[h["council"] for h in row["lgas"] if not h["boundaryReview"]],"review":[h["council"] for h in row["lgas"] if h["boundaryReview"]],"status":"issued-area-applicability"})
    return out

def main():
    src=json.loads(pathlib.Path("flood-scope-evidence.json").read_text())
    output={"operational":False,"checkedUtc":src["checkedUtc"],"editions":[],"unresolved":[],"absentProducts":[],"sampleReplay":[]}
    for row in src["live"]:
        code=row["code"];files={f["name"]:f.get("evidence") for f in row["files"]}
        if not row["listed"]:
            output["absentProducts"].append(code);continue
        try:
            e=pair(code,files[code+".xml"],files[code+".cap.xml"])
            e["allocations"]=allocations(e,src["forecastSites"]["rows"])
            output["editions"].append(e)
        except Exception as ex:output["unresolved"].append({"code":code,"reason":str(ex)})
    # Replay actual official watch sample update and final, not a fabricated
    # current Queensland alert. Initial sample may be AMOC-only.
    samples={s["name"]:s["evidence"] for s in src["samples"]}
    state={}
    for stage in ("Initial","Update","Final"):
        code="IDN36503";prefix=code+"_"+stage
        try:
            e=pair(code,samples[prefix+".xml"],samples[prefix+".cap.xml"])
            state=reconcile(state,code,e["issued"],e["phase"],{a["aac"]:a["phase"] for a in e["areas"]})
            output["sampleReplay"].append({"stage":stage,"phase":e["phase"],"activeCount":len(state[code]["areas"]),"areas":len(e["areas"])})
        except Exception as ex:output["sampleReplay"].append({"stage":stage,"reason":str(ex)})
    print("SCOPE_PAIR_RESULT "+json.dumps(output))
    pathlib.Path("flood-paired-scope-evidence.json").write_text(json.dumps(output,indent=2))
    # This is an evidence gate, not an operational feed. Absence alone is
    # never a cancellation; output explicitly includes missing product codes.
    if output["unresolved"] or not output["editions"]:raise SystemExit("Live product pairing incomplete")
    replay=output["sampleReplay"]
    if not any(x.get("stage")=="Update" and x.get("activeCount",0)>0 for x in replay) or not any(x.get("stage")=="Final" and x.get("activeCount")==0 for x in replay):
        raise SystemExit("Official watch update/final replay incomplete")
if __name__=="__main__":main()
