#!/usr/bin/env python3
"""Build separate verified BoM Rare *depth* reference table cells.

Migration only: the standard IFD catalogue remains untouched. Never derive
rare depths from standard IFDs, neighbouring cells, intensities or coefficients.
"""
import argparse
import concurrent.futures
import datetime as dt
import html
import json
import math
import re
import urllib.parse
import urllib.request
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
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--standard",required=True)
    p.add_argument("--stations")
    p.add_argument("--existing")
    p.add_argument("--out",required=True)
    p.add_argument("--max-new",type=int,default=48)
    p.add_argument("--workers",type=int,default=4)
    a=p.parse_args()
    standard=json.loads(Path(a.standard).read_text())
    if standard.get("schema")!="StormTrackerBoM2016IFDCellsV1" or not standard.get("cells"):raise ValueError("Expected existing exact-cell catalogue")
    source={k:(v["latitude"],v["longitude"],0) for k,v in standard["cells"].items() if key(v["latitude"],v["longitude"])==k}
    # Prioritise wet current gauges, including any not yet in the standard catalogue.
    wet=set()
    if a.stations and Path(a.stations).is_file():
        obs=json.loads(Path(a.stations).read_text())
        if obs.get("format")!="StormTrackerSignificantRainfallV1":raise ValueError("Invalid observations")
        for rows in obs.get("observations",{}).values():
            for x in rows:
                lat,lon,mm=x.get("latitude"),x.get("longitude"),x.get("mm",0)
                if not all(type(v) in (int,float) and math.isfinite(v) for v in (lat,lon,mm)) or not (-30<lat<-9 and 137<lon<155):continue
                k=key(lat,lon)
                if mm>0:wet.add(k)
                if k not in source or mm>source[k][2]:source[k]=(lat,lon,mm)
    existing=json.loads(Path(a.existing).read_text()) if a.existing and Path(a.existing).is_file() else {"schema":SCHEMA,"cells":{}}
    if existing.get("schema")!=SCHEMA or not isinstance(existing.get("cells"),dict):raise ValueError("Invalid separate Rare catalogue")
    cells=dict(existing["cells"])
    for k,v in cells.items():
        if v.get("sourceBaseline")!=SOURCE or key(v["latitude"],v["longitude"])!=k:raise ValueError("Unverified retained cell")
        validate_depths(v["depthsMmByMinutes"])
    now=dt.datetime.now(dt.timezone.utc)
    missing=sorted((k for k in source if k not in cells),key=lambda k:(-source[k][2],k))
    # Periodic recheck after filling the catalogue; do not overwrite a cell on failure.
    outdated=sorted((k for k in cells if k in source and now-dt.datetime.fromisoformat(cells[k]["verifiedUtc"])>=dt.timedelta(days=30)),key=lambda k:cells[k]["verifiedUtc"])
    cap=min(48,max(0,a.max_new))
    reserve=1 if missing and outdated and cap>1 else 0
    candidates=missing[:cap-reserve]+outdated[:(reserve if missing else cap)]
    def work(k):
        try:return k,fetch_point(*source[k][:2]),None
        except Exception as e:return k,None,f"{type(e).__name__}: {str(e)[:150]}"
    failures=[]
    with concurrent.futures.ThreadPoolExecutor(max_workers=min(4,max(1,a.workers))) as ex:
        for k,result,error in ex.map(work,candidates):
            if result:cells[k]=result
            else:failures.append((k,error))
    result={"schema":SCHEMA,"source":SOURCE,"generatedUtc":now.isoformat(),"durationPolicy":"next-longer-published-standard-duration","cells":cells,
        "coverage":{"requiredStandardCells":len(standard["cells"]),"verifiedStandardCells":len(set(standard["cells"])&set(cells)),"targetCells":len(source),"verifiedTargetCells":len(set(source)&set(cells)),"wetCells":len(wet),"verifiedWetCells":len(wet&set(cells))}}
    if not cells:raise SystemExit("No verified Rare cells; do not publish")
    if set(existing["cells"])-set(cells):raise ValueError("Refusing to erase verified references")
    Path(a.out).write_text(json.dumps(result,separators=(",",":"))+"\n")
    print("RARE_REFERENCE_COVERAGE",json.dumps(result["coverage"]),"attempted",len(candidates),"successful",len(candidates)-len(failures),"failures",json.dumps(failures[:10]))
if __name__=="__main__":main()
