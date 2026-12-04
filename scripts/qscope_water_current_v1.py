#!/usr/bin/env python3
"""Publish limited verified official water notices; Guardian evidence is supplementary."""
import json
import re
from urllib.parse import urlsplit
from qscope_water_hybrid_v1 import collect,stamp

def normalize(evidence):
    src=evidence["sources"]
    sources={}
    t=src.get("tablelands",{})
    sources["tablelands"]={"lga":"Tablelands","scope":"quality","checkedUtc":t.get("checkedUtc"),"status":"unavailable","events":[]}
    if t.get("status")=="ok" and t.get("events"):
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
                result.update(status="ok",events=[{"id":"sunwater-clare","kind":"boil_water","location":"Clare township","url":rec["url"]}])
            elif rec.get("state")=="lifted":
                # Only the monitored Clare notice is resolved, not every supply.
                result.update(status="ok",events=[])
    sources["sunwater"]=result
    return {"schema":"qscope-water-current-v1","operational":True,"checkedUtc":evidence.get("checkedUtc") or stamp(),"sources":sources,
            "guardian":{key:{"lga":v["lga"],"status":v["status"],"checkedUtc":v["checkedUtc"],"candidateCount":v.get("candidateCount",0)}
                        for key,v in evidence.get("guardian",{}).items()}}

if __name__=="__main__":
    from argparse import ArgumentParser
    parser=ArgumentParser()
    parser.add_argument("--output",default="water-current.json")
    args=parser.parse_args()
    snapshot=normalize(collect(provider_names={"sunwater","tablelands"}))
    with open(args.output,"w",encoding="utf-8") as f:
        json.dump(snapshot,f,ensure_ascii=False,indent=2)
    print(json.dumps(snapshot,ensure_ascii=False,indent=2))
