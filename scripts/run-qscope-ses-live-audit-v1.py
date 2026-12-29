#!/usr/bin/env python3
"""Read-only scheduled SES inventory/geography audit. Never modifies production.
Only a known temporary transport failure becomes an explicit advisory;
source shape/identity, coverage, parsing and mapping errors still fail the job.
"""
import errno
import json
import os
from pathlib import Path
import runpy
import socket
import sys
import tempfile
from urllib.error import HTTPError, URLError

SCRIPTS=Path(__file__).resolve().parent
TRANSIENT_HTTP={429,500,502,503,504}
TRANSIENT_ERRNO={errno.ECONNRESET,errno.ECONNREFUSED,errno.ETIMEDOUT,errno.ENETUNREACH,errno.EHOSTUNREACH}

def temporary_transport_failure(error):
    if isinstance(error,HTTPError):
        return error.code in TRANSIENT_HTTP
    if isinstance(error,URLError):
        error=error.reason
    if isinstance(error,socket.gaierror):
        return error.errno==socket.EAI_AGAIN
    return isinstance(error,TimeoutError) or (isinstance(error,OSError) and error.errno in TRANSIENT_ERRNO)

def report(message,warning=False):
    print(("::warning title=Live SES audit unverified::" if warning else "")+message)
    if path:=os.environ.get("GITHUB_STEP_SUMMARY"):
        with open(path,"a",encoding="utf-8") as f:
            f.write(("### Advisory — live source audit not completed\n\n" if warning else "### Live SES source audit verified\n\n")+message+"\n")

def run_script(name,*args):
    old=sys.argv
    try:
        sys.argv=[str(SCRIPTS/name),*map(str,args)]
        runpy.run_path(sys.argv[0],run_name="__main__")
    finally:
        sys.argv=old

def validate(base,inventory,ses):
    stations=inventory["stations"]
    allocations=ses["stations"]
    regions=set(ses["regions"])
    assert set(base["stations"])<=set(stations),"Original BoM gauge coverage lost"
    assert inventory["liveStationCount"]>=1500 and inventory["additionalLiveStations"]>=1
    assert set(inventory["additionalLiveStationIds"])==set(stations)-set(base["stations"])
    assert len(regions)==7 and {v["region"] for v in allocations.values()}==regions
    assert ses["matchedStationCount"]==len(allocations)==len(stations)
    assert set(allocations)==set(stations) and ses["unmatchedStationCount"]==0
    assert ses["nearestAssignedCount"]>0 and ses["crossBorderCount"]>0
    assert ses["nearestAssignedCount"]==sum(v.get("assignment")=="nearest" for v in allocations.values())
    assert ses["crossBorderCount"]==sum(bool(v.get("crossBorder")) for v in allocations.values())
    for sid,row in allocations.items():
        assert row["region"] in regions
        assert all(row[k]==stations[sid][k] for k in ("latitude","longitude")),f"Coordinate drift: {sid}"
        if row.get("assignment")=="nearest":
            assert row["state"] in {"QLD","NSW","SA","WA","NT"}
            assert row["crossBorder"] is (row["state"]!="QLD")
    auburn=allocations["042123"]
    assert abs(auburn["latitude"]+25.7448)<0.005 and abs(auburn["longitude"]-150.589)<0.005
    return f'PASS: {len(allocations)} gauges, 7 SES regions, {ses["nearestAssignedCount"]} nearest, {ses["crossBorderCount"]} cross-border; Auburn River TM: {auburn["region"]}. Read-only audit; production unchanged.'

def audit(runner=run_script,reporter=report):
    with tempfile.TemporaryDirectory(prefix="qscope-ses-audit-") as tmp:
        base,inventory,ses=(Path(tmp)/name for name in ("base.json","inventory.json","ses.json"))
        for label,script,args in (
            ("BoM base gauge register","build-bom-rainfall-basins.py",("--out",base)),
            ("BoM current station inventory","build-qscope-live-rainfall-inventory-v1.py",("--base",base,"--out",inventory,"--require-station","042123")),
            ("SES polygons / ABS jurisdiction","build-qscope-ses-nearest-crossborder-v1.py",("--stations",inventory,"--out",ses)),
        ):
            try:
                runner(script,*args)
            except (URLError,OSError) as error:
                if not temporary_transport_failure(error):
                    raise
                reporter(f"{label}: {str(error).replace(chr(10),' ')[:250]}. Live coverage NOT verified. Last SHA-256 pinned production register retained; no changes published.",warning=True)
                return False
        reporter(validate(*(json.loads(p.read_text(encoding="utf-8")) for p in (base,inventory,ses))))
        return True

if __name__=="__main__":
    audit()
