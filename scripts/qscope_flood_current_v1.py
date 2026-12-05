#!/usr/bin/env python3
"""Collect current issued flood warnings from official anonymous FTP.
No geometry retrieval during polling. Never infer warnings from gauges."""
import argparse
import datetime as dt
import ftplib
import json
import pathlib
from probe_qscope_flood_scope_v1 import CODES, QLD_CODES, WATCH_CODES, CACHE, evidence
from build_qscope_flood_catchment_lga_v1 import bounded_ftp
from validate_qscope_flood_scope_v1 import pair, allocations, stamp
from probe_qscope_flood_warning_sources_v1 import get, summary, SUMMARY

ROOT=pathlib.Path(__file__).resolve().parents[1]
SITES=json.loads((ROOT/"data/flood-forecast-site-lga-v1.json").read_text())["rows"]
SCHEMA="qscope-flood-current-v1"
def iso(now):return now.isoformat().replace("+00:00","Z")
def bulletin_details(edition,cap):
    """Already paired official CAP info. Exact area and edition only."""
    active={a["aac"] for a in edition["areas"] if a["severity"]}
    out={}
    for info in cap["info"]:
        for block in info["areas"]:
            for name,key in block["geocodes"]:
                if name=="AMOC-AreaCode" and key in active:
                    out[key]={k:(info.get(k) or "") for k in ("headline","description","instruction")}
    return {"issued":edition["issued"],"areas":out}
def normalize(previous,editions,listed,errors,now,index_titles=None,details=None):
    """Store product tombstones and retain absent/failed active editions as
    explicitly incomplete, not as cancellation. Flood warnings persist until
    explicit resolution; time-bounded watches still expire."""
    state=dict(previous.get("products",{}))
    errors=dict(errors)
    for e in editions:
        code=e["product"]
        if code not in CODES:raise ValueError("Unexpected product")
        issued=stamp(e["issued"])
        if issued>now+dt.timedelta(minutes=5):
            errors[code]="Future issue time";continue
        old=state.get(code)
        if old and issued<stamp(old["issued"]):
            errors[code]="Older edition received";continue
        if old and issued==stamp(old["issued"]):
            if old["edition"]!=e:errors[code]="Conflicting same-time edition"
            continue
        # A full product finalisation clears every previous area for that
        # product. An area-level finalisation removes only that area.
        active=dict(old["active"]) if old else {}
        if e["phase"] in {"FIN","CAN"}:active={}
        else:
            for a in e["areas"]:
                key=a["aac"]
                if a["phase"] in {"FIN","CAN"}:active.pop(key,None)
                else:active[key]={**a,"issued":e["issued"],"expiry":e["expiry"],"kind":e["kind"]}
            # Retain missing previous areas but never present them as current.
            for key in set(active)-{a["aac"] for a in e["areas"]}:
                errors[code]="Prior area not explicitly resolved"
        state[code]={"issued":e["issued"],"edition":e,"active":active}
    # Optional presentation data is kept outside the lifecycle edition.
    # A new field must not cause same-time editions to conflict or resurrect finals.
    for code,d in (details or {}).items():
        p=state.get(code)
        if p and code not in errors and p["issued"]==d["issued"]:
            p={**p,"bulletinDetails":d};state[code]=p
    incomplete=bool(errors) or index_titles is None
    # Cross-check all current Queensland warning index titles (including final
    # listings). Unmatched index means partial coverage, not all-clear.
    titles={t.casefold() for e in editions for t in e.get("titles",[]) if e["product"] in QLD_CODES|WATCH_CODES and e["product"].startswith("IDQ")}
    if index_titles is not None and any(t.casefold() not in titles for t in index_titles):incomplete=True
    rows={name:[] for name in CACHE["councilMapping"].values()}
    unresolved=[]
    for code,p in state.items():
        if p["active"] and code not in listed:
            incomplete=True
            errors.setdefault(code,"Prior active product missing from listing")
        if code in errors:incomplete=True
        for a in p["active"].values():
            if stamp(a["expiry"])<=now:
                incomplete=True
                if a["kind"]=="watch":continue
            # For a stale retained area, keep positive evidence but label it.
            retained=code in errors or code not in listed or stamp(a["expiry"])<=now
            e={"product":code,"kind":a["kind"],"areas":[a]}
            hit=allocations(e,SITES)[0]
            if hit["review"] or hit["status"] in {"unresolved-site","outside-or-unresolved"}:
                incomplete=True
                unresolved.append({"product":code,"aac":a["aac"],"status":hit["status"],"review":hit["review"]})
            for name in hit["confirmed"]:
                rows[name].append({"product":code,"aac":a["aac"],"description":a["description"],"severity":a["severity"],"kind":a["kind"],"scope":hit["status"],"issued":a["issued"],"expiry":a["expiry"],"retained":retained,"source":"https://www.bom.gov.au/qld/warnings.shtml"})
    return {"schema":SCHEMA,"operational":True,"checkedUtc":iso(now),"coverage":"partial" if incomplete else "current",
            "products":state,"rows":rows,"errors":errors,"unresolved":unresolved,"listedProducts":sorted(listed)}

def collect(previous):
    now=dt.datetime.now(dt.timezone.utc)
    editions=[];errors={};listed=set();index_titles=None;details={}
    try:
        index=summary(get(SUMMARY))
        index_titles=[x["title"] for x in index["items"]]
    except Exception as e:errors["index"]=str(e)[:200]
    try:
        with ftplib.FTP("ftp.bom.gov.au",timeout=25) as ftp:
            ftp.login();ftp.cwd("/anon/gen/fwo")
            names=set(ftp.nlst())
            if not names:raise ValueError("Empty FTP listing")
            for code in sorted(CODES):
                if not any(code+s in names for s in (".xml",".cap.xml",".txt",".amoc.xml")):continue
                listed.add(code)
                try:
                    x=evidence(bounded_ftp(ftp,code+".xml",2_000_000))
                    cap=evidence(bounded_ftp(ftp,code+".cap.xml",2_000_000))
                    e=pair(code,x,cap);e["titles"]=x["titles"];editions.append(e);details[code]=bulletin_details(e,cap)
                except Exception as ex:errors[code]=str(ex)[:200]
    except Exception as e:errors["ftp"]=str(e)[:200]
    return normalize(previous,editions,listed,errors,now,index_titles,details)

if __name__=="__main__":
    p=argparse.ArgumentParser();p.add_argument("--previous",type=pathlib.Path);p.add_argument("--output",type=pathlib.Path,required=True);a=p.parse_args()
    previous=json.loads(a.previous.read_text()) if a.previous and a.previous.exists() else {}
    result=collect(previous)
    a.output.write_text(json.dumps(result,ensure_ascii=False,separators=(",",":"))+"\n")
    print("FLOOD_SNAPSHOT "+json.dumps({k:v for k,v in result.items() if k!="products"}))
