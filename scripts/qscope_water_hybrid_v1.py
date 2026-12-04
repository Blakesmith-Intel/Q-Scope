#!/usr/bin/env python3
"""Bounded hybrid water source trial. One JSON snapshot, no social media.
Only verified positive provider notices are published into the trial model.
Guardian is supplementary: new record formats require positive validation.
No claims of comprehensive coverage, no production publication.
"""
import datetime as dt
import json
import re
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urlsplit
from qscope_water_source_probe_v1 import SOURCES, fetch

DIRECTORY = "https://www.qld.gov.au/community/disasters-emergencies/disasters/resources-translations/local-government-disaster-dashboards"
# Fixed inventory subset observed in the successful public browser probe.
# Do not guess endpoints for untested councils. Expand from government inventory.
GUARDIAN = {
    "Tablelands": ("https://dashboard.trc.qld.gov.au", ("imsBulletin", "dashOutages")),
    "Redland": ("https://dashboard.redland.qld.gov.au", ("dashOutages",)),
    "Burdekin": ("https://disaster.burdekin.qld.gov.au", ("imsBulletin", "dashOutages")),
    "Richmond": ("https://dashboard.richmond.qld.gov.au", ("imsBulletin", "dashOutages")),
    "Barcaldine": ("https://disaster.barcaldinerc.qld.gov.au", ("bulletin", "outages")),
}
WATER = re.compile(r"\b(?:water supply|water outage|water interruption|water disruption|water quality|boil[ -]water|drinking[ -]water|do not consume|do not use water)\b", re.I)

def stamp():
    return dt.datetime.now(dt.timezone.utc).isoformat()

def fetch_json(url):
    req = urllib.request.Request(url, headers={"Accept":"application/json","User-Agent":"Q-Scope public water notice validation"})
    with urllib.request.urlopen(req, timeout=18) as response:
        if response.geturl() != url or response.status != 200 or "json" not in response.headers.get("Content-Type","").lower():
            raise ValueError("Unexpected public endpoint response")
        raw = response.read(1_500_001)
        if len(raw) > 1_500_000:
            raise ValueError("Response exceeds limit")
        return json.loads(raw)

def guardian_evidence(payload):
    # The browser probe observed JSON FeatureCollections for bulletins and
    # JSON-encoded strings for outages. Decode once; never interpret HTML,
    # generic error text or an empty string as a valid empty collection.
    if isinstance(payload,str):
        try:
            payload=json.loads(payload)
        except (TypeError, ValueError):
            raise ValueError("Unrecognised JSON string payload")
    if isinstance(payload,dict) and isinstance(payload.get("features"),list):
        records=payload["features"]
    elif isinstance(payload,list):
        records=payload
    else:
        raise ValueError("Unrecognised public outage schema")
    if not all(isinstance(record,dict) for record in records):
        raise ValueError("Unrecognised record structure")
    candidates=[]
    for record in records:
        # Evidence only; never auto-promote keyword hits, planned works,
        # generic advice, expired bulletins or records with unknown fields.
        if WATER.search(json.dumps(record,ensure_ascii=False)):
            props=record.get("properties")
            temporal=record.get("temporal")
            candidates.append({
                "recordKeys":sorted(record.keys()),
                "propertyKeys":sorted(props.keys()) if isinstance(props,dict) else [],
                "temporalKeys":sorted(temporal.keys()) if isinstance(temporal,dict) else [],
            })
    return {"status":"review_required" if candidates else "supplementary_checked",
            "recordCount":len(records),"candidateCount":len(candidates),
            "candidateSchemas":candidates[:10],
            "events":[], "completeWaterCoverage":False,
            "reason":"No water all-clear inferred from supplementary dashboard data"}

def provider_job(entry):
    name,(url,parser)=entry
    try:
        result=parser(fetch(url))
    except Exception as error:
        result={"status":"unavailable","reason":str(error)[:200]}
    return name,{"url":url,"checkedUtc":stamp(),**result}

def guardian_job(entry):
    lga,origin,name=entry
    url=origin+"/dashboard/"+name
    try:
        result=guardian_evidence(fetch_json(url))
    except Exception as error:
        result={"status":"unavailable","reason":str(error)[:200],"events":[],"completeWaterCoverage":False}
    return lga+":"+name,{"lga":lga,"url":url,"checkedUtc":stamp(),**result}

def collect(provider_names=None):
    jobs=[(lga,origin,endpoint) for lga,(origin,endpoints) in GUARDIAN.items() for endpoint in endpoints]
    with ThreadPoolExecutor(max_workers=4) as pool:
        provider=dict(pool.map(provider_job,((key,value) for key,value in SOURCES.items() if provider_names is None or key in provider_names)))
        guardian=dict(pool.map(guardian_job,jobs))
    return {"schema":"qscope-water-source-evidence-v1","operational":False,
            "checkedUtc":stamp(),"directory":DIRECTORY,"sources":provider,"guardian":guardian}

if __name__=="__main__":
    from argparse import ArgumentParser
    parser=ArgumentParser()
    parser.add_argument("--output",default="water-source-evidence.json")
    args=parser.parse_args()
    snapshot=collect()
    with open(args.output,"w",encoding="utf-8") as f:
        json.dump(snapshot,f,ensure_ascii=False,indent=2)
    print(json.dumps(snapshot,ensure_ascii=False,indent=2))
