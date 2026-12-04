#!/usr/bin/env python3
"""Publish limited verified official water notices; Guardian evidence is supplementary."""
import json
import re
import datetime as dt
from pathlib import Path
from urllib.parse import urlsplit
from qscope_water_hybrid_v1 import collect,stamp

def timestamp(value):
    try:
        t=dt.datetime.fromisoformat(value.replace("Z","+00:00"))
        return t if t.tzinfo else None
    except (ValueError,TypeError,AttributeError):return None

def retain_positive(sources,previous):
    if previous.get("schema")!="qscope-water-current-v1" or previous.get("operational") is not True:return
    for key,current in sources.items():
        old=previous.get("sources",{}).get(key,{})
        if old.get("lga")!=current["lga"] or old.get("scope")!="quality":continue
        checked=timestamp(old.get("checkedUtc"))
        attempt=timestamp(current.get("checkedUtc"))
        if not checked or checked>dt.datetime.now(dt.timezone.utc)+dt.timedelta(minutes=2):continue
        old_edition=old.get("sourceEdition")
        new_edition=current.get("sourceEdition")
        older=bool(old_edition and new_edition and new_edition<old_edition)
        if current["status"]=="ok" and not older and attempt and attempt>=checked:continue
        if old.get("events") and old.get("status") in {"ok","retained"}:
            sources[key]={**old,"status":"retained","attemptedUtc":current.get("checkedUtc"),"reason":"Official source not reverified; last positive notice retained"}
        elif old_edition:
            current.update(sourceEdition=old_edition,status="unavailable",events=[])
def normalize(evidence,previous=None):
    src=evidence["sources"]
    sources={}
    t=src.get("tablelands",{})
    sources["tablelands"]={"lga":"Tablelands","scope":"quality","checkedUtc":t.get("checkedUtc"),"status":"unavailable","events":[]}
    if t.get("status")=="ok" and (t.get("events") or t.get("explicitlyLifted") is True):
        sources["tablelands"].update(status="ok",events=t["events"])
    sun=src.get("sunwater",{})
    result={"lga":"Burdekin","scope":"quality","checkedUtc":sun.get("checkedUtc"),"status":"unavailable","events":[]}
    records=sun.get("noticeEvidence",[])
    # Only the known Clare locality is validated for the first release.
    # An empty/ambiguous archive or failed article is never an all-clear.
    by_date={}
    for record in records:
        u=urlsplit(record.get("url",""))
        match=re.match(r"/(\d{4}/\d{2}/\d{2})/",u.path)
        if u.scheme=="https" and u.hostname=="www.sunwater.com.au" and match and re.search(r"\bClare\b",record.get("title",""),re.I):
            by_date.setdefault(match.group(1),[]).append(record)
    if by_date and sun.get("status")=="review_required" and sun.get("candidateCount",0)<=10:
        latest=by_date[max(by_date)]
        if len(latest)==1:
            rec=latest[0]
            if rec.get("state")=="active_candidate" and rec.get("lga")=="Burdekin" and rec.get("location")=="Clare township":
                result.update(status="ok",sourceEdition=max(by_date),events=[{"id":"sunwater-clare","kind":"boil_water","location":"Clare township","url":rec["url"]}])
            elif rec.get("state")=="lifted":
                # Only the monitored Clare notice is resolved, not every supply.
                result.update(status="ok",sourceEdition=max(by_date),events=[])
    sources["sunwater"]=result
    retain_positive(sources,previous or {})
    return {"schema":"qscope-water-current-v1","operational":True,"checkedUtc":evidence.get("checkedUtc") or stamp(),"sources":sources,
            "guardian":{key:{"lga":v["lga"],"status":v["status"],"checkedUtc":v["checkedUtc"],"candidateCount":v.get("candidateCount",0)}
                        for key,v in evidence.get("guardian",{}).items()}}

if __name__=="__main__":
    from argparse import ArgumentParser
    parser=ArgumentParser()
    parser.add_argument("--output",default="water-current.json")
    parser.add_argument("--previous",type=Path)
    args=parser.parse_args()
    previous=json.loads(args.previous.read_text()) if args.previous and args.previous.is_file() else {}
    snapshot=normalize(collect(provider_names={"sunwater","tablelands"}),previous)
    with open(args.output,"w",encoding="utf-8") as f:
        json.dump(snapshot,f,ensure_ascii=False,indent=2)
    print(json.dumps(snapshot,ensure_ascii=False,indent=2))
