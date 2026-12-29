#!/usr/bin/env python3
"""Build separate verified BoM Rare *depth* reference table cells.

Migration only: the standard IFD catalogue remains untouched. Never derive
rare depths from standard IFDs, neighbouring cells, intensities or coefficients.
"""
import argparse
import datetime as dt
import html
import json
import math
import re
import urllib.parse
import urllib.request
import urllib.error
import email.utils
import time
import subprocess
import os
from pathlib import Path

BASE = "https://www.bom.gov.au/water/designRainfalls/revised-ifd/"
SOURCE = "Bureau of Meteorology 2016 Rare Design Rainfall Depth (mm)"
SCHEMA = "QScopeBoM2016RareRainfallCellsV1"
ODDS = ("100", "200", "500", "1000", "2000")
DURATIONS = (1,2,3,4,5,10,15,20,25,30,45,60,90,120,180,270,360,540,720,1080,1440)
def grid_coord(v):
    return round(math.floor(round(v/.025,8))*.025+.0125,4)
def key(lat,lon):
    return f"{grid_coord(lat):.4f},{grid_coord(lon):.4f}"
def clean(s):
    return re.sub(r"\s+"," ",html.unescape(re.sub(r"<[^>]*>"," ",s))).strip()
def duration(s):
    m=re.fullmatch(r"(\d+(?:\.\d+)?)\s*(min(?:ute)?s?|hours?|hrs?|h|days?|d)",s,re.I)
    if m:
        unit=m[2].lower()
        return float(m[1])*(1 if unit.startswith("min") else 1440 if unit.startswith("d") else 60)
def validate_depths(table):
    if not isinstance(table,dict) or set(table)!=set(map(str,DURATIONS)):
        raise ValueError("Incomplete Rare table: exact published standard durations required")
    for d in DURATIONS:
        row=table[str(d)]
        if set(row)!=set(ODDS):
            raise ValueError("Missing or mixed Rare probabilities")
        vals=[row[o] for o in ODDS]
        if any(type(x) not in (int,float) or not math.isfinite(x) or x<=0 or x>=10000 for x in vals):
            raise ValueError("Invalid Rare design depth")
        if any(a>b for a,b in zip(vals,vals[1:])):
            raise ValueError("Non-monotonic Rare probabilities")
    for o in ODDS:
        vals=[table[str(d)][o] for d in DURATIONS]
        if any(a>b for a,b in zip(vals,vals[1:])):
            raise ValueError("Non-monotonic Rare durations")
    return table
def parse_rare_depth_table(markup,lat,lon):
    if not re.search(r"Rare\s+Design\s+Rainfall\s+Depth",clean(markup),re.I):
        raise ValueError("Official Rare design-depth heading missing")
    coords=[]
    for name,positive,negative in [("Latitude","N","S"),("Longitude","E","W")]:
        m=re.search(r'<span\b[^>]*\bid=["\']ifdReturned'+name+r'["\'][^>]*>(.*?)</span>',markup,re.I|re.S)
        if not m:raise ValueError("BoM returned grid coordinate missing")
        v=re.fullmatch(r"(\d+(?:\.\d+)?)\s*\(\s*([NSEW])\s*\)\]?",clean(m[1]),re.I)
        if not v or v[2].upper() not in (positive,negative):
            raise ValueError("Bad BoM returned grid coordinate")
        coords.append(float(v[1])*(-1 if v[2].upper()==negative else 1))
    if f"{coords[0]:.4f},{coords[1]:.4f}"!=key(lat,lon):
        raise ValueError("BoM returned a different grid cell")
    matches=re.findall(r'<table\b[^>]*\bid=["\']depths["\'][^>]*>[\s\S]*?</table>',markup,re.I)
    if len(matches)!=1:raise ValueError("Unique BoM depth table missing")
    t=matches[0]
    # The explicit depth table ID prevents accidental use of mm/h intensity
    # (which is numerically identical at 60 minutes but wrong elsewhere).
    rows=[[clean(c) for c in re.findall(r"<t[dh]\b[^>]*>(.*?)</t[dh]>",tr,re.S|re.I)] for tr in re.findall(r"<tr\b[^>]*>(.*?)</tr>",t,re.S|re.I)]
    if ["Duration",*["1 in "+o for o in ODDS]] not in rows or "Annual Exceedance Probability (1 in x)" not in clean(t):
        raise ValueError("Exact Rare 1-in-x columns missing")
    depths={}
    for cells in rows:
        if not cells:continue
        minutes=duration(cells[0])
        if minutes not in DURATIONS:continue
        d=str(int(minutes))
        if d in depths or len(cells)!=6 or any(not re.fullmatch(r"\d+(?:\.\d+)?",x) for x in cells[1:]):
            raise ValueError("Duplicate/malformed Rare depth row")
        depths[d]=dict(zip(ODDS,map(float,cells[1:])))
    return validate_depths(depths)
def fetch_point(lat,lon):
    lat,lon=grid_coord(lat),grid_coord(lon)
    url=BASE+"?"+urllib.parse.urlencode(dict(coordinate_type="dd",latitude=lat,longitude=lon,design="rare",year="2016",caveat="true",conditions="true",sdmin="true",sdhr="true",sdday="true",values="depths"))
    req=urllib.request.Request(url,headers={"User-Agent":"Mozilla/5.0 (Q-Scope rare rainfall reference verifier)","Accept":"text/html"})
    with urllib.request.urlopen(req,timeout=30) as r:
        if r.status!=200 or urllib.parse.urlparse(r.geturl()).hostname!="www.bom.gov.au":raise ValueError("Unexpected official source")
        raw=r.read(6_000_001)
        if len(raw)>6_000_000:raise ValueError("Oversized BoM response")
    markup=raw.decode("utf-8","replace")
    depths=parse_rare_depth_table(markup,lat,lon)
    stamp=re.search(r'<p\b[^>]*\bclass=["\']ifdIssuedOn["\'][^>]*>(.*?)</p>',markup,re.I|re.S)
    return {"latitude":lat,"longitude":lon,"referenceUrl":url,"sourceBaseline":SOURCE,
        "verifiedUtc":dt.datetime.now(dt.timezone.utc).isoformat(),"issuedText":clean(stamp[1]) if stamp else None,
        "depthsMmByMinutes":depths}
# COLLECTION_IMPLEMENTATION

# The same parser/coordinates are used for scheduled maintenance and the
# one-off catch-up. No alternative source, interpolation or IFD fallback.
UTC=dt.timezone.utc
def iso(t):return t.isoformat()
def parse_utc(t):return dt.datetime.fromisoformat(t).astimezone(UTC)

def read_source(standard,obs=None):
    if standard.get("schema")!="StormTrackerBoM2016IFDCellsV1" or not standard.get("cells"):
        raise ValueError("Expected existing exact-cell catalogue")
    source={}
    for k,v in standard["cells"].items():
        if key(v["latitude"],v["longitude"])!=k:
            raise ValueError("Conventional catalogue coordinate/key mismatch")
        source[k]=(v["latitude"],v["longitude"],0)
    wet=set()
    if obs is not None:
        if obs.get("format")!="StormTrackerSignificantRainfallV1":raise ValueError("Invalid observations")
        for rows in obs.get("observations",{}).values():
            for x in rows:
                lat,lon,mm=x.get("latitude"),x.get("longitude"),x.get("mm",0)
                if not all(type(v) in (int,float) and math.isfinite(v) for v in (lat,lon,mm)) or not (-30<lat<-9 and 137<lon<155):continue
                k=key(lat,lon)
                if mm>0:wet.add(k)
                if k not in source or mm>source[k][2]:source[k]=(lat,lon,mm)
    return source,wet

def catalog_cells(existing):
    if existing.get("schema")!=SCHEMA or not isinstance(existing.get("cells"),dict):
        raise ValueError("Invalid separate Rare catalogue")
    cells=dict(existing["cells"])
    for k,v in cells.items():
        if v.get("sourceBaseline")!=SOURCE or key(v["latitude"],v["longitude"])!=k:
            raise ValueError("Unverified retained cell")
        validate_depths(v["depthsMmByMinutes"])
        parse_utc(v["verifiedUtc"])
    return cells

def retry_after(error,now):
    # Preserve server-specified delays; a refused/limited request never
    # results in an immediate retry or another host/transport.
    h=error.headers.get("Retry-After") if isinstance(error,urllib.error.HTTPError) and error.headers else None
    when=now+dt.timedelta(minutes=30)
    if h:
        try:
            candidate=now+dt.timedelta(seconds=max(0,int(h))) if h.strip().isdigit() else email.utils.parsedate_to_datetime(h).astimezone(UTC)
            when=max(when,candidate)
        except (ValueError,TypeError,OverflowError):
            pass
    return when

def collect(standard,obs,existing,*,max_new=48,catch_up=False,interval=5,checkpoint_every=50,publish=lambda x:None,
            fetch=fetch_point,clock=lambda:dt.datetime.now(UTC),monotonic=time.monotonic,sleeper=time.sleep):
    source,wet=read_source(standard,obs)
    cells=catalog_cells(existing)
    old=existing.get("collection") or {}
    now=clock()
    if old.get("operatorReviewRequired"):
        print("RARE_COLLECTION_PAUSED: source refusal requires operator review; no requests made")
        return existing
    if old.get("nextAllowedUtc") and parse_utc(old["nextAllowedUtc"])>now:
        print("RARE_COLLECTION_PAUSED: source backoff until",old["nextAllowedUtc"],"; no requests made")
        return existing
    failures={k:v for k,v in (old.get("cellFailures") or {}).items() if k in source}
    def eligible(k):
        return k not in failures or parse_utc(failures[k]["retryUtc"])<=now
    missing=sorted((k for k in source if k not in cells and eligible(k)),key=lambda k:(-source[k][2],k))
    outdated=sorted((k for k in cells if k in source and eligible(k) and now-parse_utc(cells[k]["verifiedUtc"])>=dt.timedelta(days=30)),key=lambda k:cells[k]["verifiedUtc"])
    cap=min(2500 if catch_up else 48,max(0,max_new))
    reserve=1 if not catch_up and missing and outdated and cap>1 else 0
    candidates=missing[:cap-reserve]+([] if catch_up else outdated[:(reserve if missing else cap)])
    state={"status":"collecting","mode":"catch-up" if catch_up else "maintenance","attemptedThisRun":0,"verifiedThisRun":0,
           "cellFailures":failures,"nextAllowedUtc":None,"operatorReviewRequired":False,"lastError":None}
    if set(existing["cells"])-set(cells):raise ValueError("Refusing to erase verified references")
    def snapshot():
        return {"schema":SCHEMA,"source":SOURCE,"generatedUtc":iso(clock()),"durationPolicy":"next-longer-published-standard-duration","cells":cells,
                "coverage":{"requiredStandardCells":len(standard["cells"]),"verifiedStandardCells":len(set(standard["cells"])&set(cells)),
                            "targetCells":len(source),"verifiedTargetCells":len(set(source)&set(cells)),
                            "wetCells":len(wet),"verifiedWetCells":len(wet&set(cells))},
                "collection":state}
    def checkpoint():
        if not cells:raise ValueError("No verified Rare cells; do not publish")
        result=snapshot()
        publish(result)
        print("RARE_REFERENCE_COVERAGE",json.dumps(result["coverage"]), "attempted",state["attemptedThisRun"],
              "successful",state["verifiedThisRun"],"status",state["status"],flush=True)
        return result

    last=None
    consecutive_invalid=0
    # Strict serial request cadence. Catch-up retrieves only missing cells;
    # maintenance can also revalidate old cells without erasing the last good value.
    for k in candidates:
        if last is not None:sleeper(max(0,max(5,interval)-(monotonic()-last)))
        last=monotonic()
        state["attemptedThisRun"]+=1
        try:
            result=fetch(*source[k][:2])
            if result.get("sourceBaseline")!=SOURCE or key(result["latitude"],result["longitude"])!=k:
                raise ValueError("Unverified returned cell metadata")
            validate_depths(result["depthsMmByMinutes"])
            parse_utc(result["verifiedUtc"])
            cells[k]=result
            failures.pop(k,None)
            state["verifiedThisRun"]+=1
            consecutive_invalid=0
        except (urllib.error.URLError,TimeoutError,ConnectionError) as e:
            state["status"]="paused-source"
            state["lastError"]=f"{type(e).__name__}: {str(e)[:200]}"
            state["nextAllowedUtc"]=iso(retry_after(e,clock()))
            if isinstance(e,urllib.error.HTTPError) and e.code in (401,403):
                state["operatorReviewRequired"]=True
            print("::warning title=Rare collection paused::"+state["lastError"],flush=True)
            break
        except ValueError as e:
            # One malformed/nonexistent grid response is not a nil value.
            # Skip it for now, retain any prior verified cell, never guess it.
            consecutive_invalid+=1
            state["lastError"]=str(e)[:200]
            failures[k]={"error":state["lastError"],"retryUtc":iso(clock()+dt.timedelta(hours=6))}
            print("::warning title=Rare source cell rejected::"+k+" "+state["lastError"],flush=True)
            if consecutive_invalid>=3:
                state["status"]="paused-source"
                state["nextAllowedUtc"]=iso(clock()+dt.timedelta(minutes=30))
                break
        if state["attemptedThisRun"]%checkpoint_every==0:checkpoint()
    if state["status"]=="collecting":
        state["status"]="complete" if set(source)<=set(cells) else "partial"
    return checkpoint()

def publish_snapshot(result,path,worktree=None):
    # Atomic local replacement. Git checkpoints always use a fast-forward push,
    # never force or overwrite another publisher. Only the isolated data branch.
    dest=Path(path);tmp=dest.with_suffix(".tmp")
    tmp.write_text(json.dumps(result,separators=(",",":"))+"\n",encoding="utf-8")
    os.replace(tmp,dest)
    if worktree is None:return
    wd=Path(worktree).resolve()
    if dest.resolve()!=wd/"rare-rainfall.json":raise ValueError("Checkpoint destination is not the isolated catalogue file")
    def git(*args,**kw):return subprocess.run(["git","-C",str(wd),*args],check=True,**kw)
    git("add","--","rare-rainfall.json")
    names=git("diff","--cached","--name-only",capture_output=True,text=True).stdout.splitlines()
    if not names:return
    if names!=["rare-rainfall.json"]:raise ValueError("Unexpected staged data in checkpoint")
    git("commit","-m",f"Checkpoint verified BoM Rare reference cells ({result['coverage']['verifiedTargetCells']}/{result['coverage']['targetCells']})")
    git("push","origin","HEAD:refs/heads/rare-rainfall-reference-v1")

def main():
    p=argparse.ArgumentParser()
    p.add_argument("--standard",required=True)
    p.add_argument("--stations")
    p.add_argument("--existing")
    p.add_argument("--out",required=True)
    p.add_argument("--max-new",type=int,default=48)
    p.add_argument("--catch-up",action="store_true")
    p.add_argument("--interval",type=float,default=5)
    p.add_argument("--checkpoint-every",type=int,default=50)
    p.add_argument("--publish-worktree")
    a=p.parse_args()
    if a.interval<5 or not math.isfinite(a.interval):p.error("One request at a time, at least 5 seconds between starts")
    if not 1<=a.checkpoint_every<=100:p.error("Checkpoint every 1–100 attempts")
    standard=json.loads(Path(a.standard).read_text())
    obs=json.loads(Path(a.stations).read_text()) if a.stations and Path(a.stations).is_file() else None
    existing=json.loads(Path(a.existing).read_text()) if a.existing and Path(a.existing).is_file() else {"schema":SCHEMA,"cells":{}}
    if a.publish_worktree and Path(a.out).resolve()!=Path(a.publish_worktree).resolve()/"rare-rainfall.json":
        p.error("Only isolated catalogue can be published")
    # Capture the existing bytes before mutating the checkout. If paused, do not
    # rewrite the source or attempt to force data through a refused connection.
    result=collect(standard,obs,existing,max_new=a.max_new,catch_up=a.catch_up,interval=a.interval,
                   checkpoint_every=a.checkpoint_every,publish=lambda r:publish_snapshot(r,a.out,a.publish_worktree))
    print("RARE_COLLECTION_FINAL",json.dumps(result["coverage"]),json.dumps({k:v for k,v in result.get("collection",{}).items() if k!="cellFailures"}))
if __name__=="__main__":main()
