#!/usr/bin/env python3
"""Deterministic source-contract cases. A live retrieval probe is separate."""
import importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location("rare",Path(__file__).with_name("build-bom-rare-rainfall-cells-v1.py"))
m=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)
def fixture():
    head='<h2>Rare Design Rainfall <span>Depth (mm)</span><span>Intensity (mm/h)</span></h2><span id="ifdReturnedLatitude">27.4125 (<abbr>S</abbr>)]</span><span id="ifdReturnedLongitude">153.0125 (<abbr>E</abbr>)]</span>'
    table='<table id="depths"><tr><th>Annual Exceedance Probability (1 in x)</th></tr><tr><th>Duration</th>'+''.join(f'<th>1 in {o}</th>' for o in m.ODDS)+'</tr>'
    for d in m.DURATIONS:
        label=f"{d} min" if d<60 else f"{d/60:g} hour"
        table+=f'<tr><th>{label}</th>'+''.join(f"<td>{10+(d/60)+i:.6f}</td>" for i in range(5))+'</tr>'
    return head+table+'</table>'
f=fixture()
r=m.parse_rare_depth_table(f,-27.4125,153.0125)
assert len(r)==len(m.DURATIONS)
assert r['60']['100']==11
assert r['1440']['2000']==38
def reject(s,lat=-27.4125,lon=153.0125):
    try:m.parse_rare_depth_table(s,lat,lon)
    except ValueError:return
    raise AssertionError("Invalid source accepted")
reject(f,lat=-27.4375)
reject(f.replace('id="depths"','id="intensities"'))
reject(f.replace('Rare Design Rainfall','IFD Design Rainfall'))
reject(f.replace('1 in 2000','1%'))
reject(f.replace('<td>11.000000</td>','<td>0</td>',1))
reject(f.replace('<td>11.000000</td>','<td>991</td>',1))
reject(f.replace('24 hour','25 hour'))
reject(f+f[f.index('<table'):])
print('PASS strict Rare depth header/units, official returned cell, exact 21 rows, monotonic values, no intensity or standard IFD fallback')

# Catch-up and maintenance share the exact same parser and source validator.
import copy
import datetime as dt
from email.message import Message
from urllib.error import HTTPError
now=dt.datetime(2026,12,29,10,0,tzinfo=dt.timezone.utc)
cells={m.key(-27.4125,153.0125+i*.025):{"latitude":-27.4125,"longitude":m.grid_coord(153.0125+i*.025)} for i in range(5)}
standard={"schema":"StormTrackerBoM2016IFDCellsV1","cells":cells}
first=sorted(cells)[0]
def sample(lat,lon):
    return {"latitude":m.grid_coord(lat),"longitude":m.grid_coord(lon),"sourceBaseline":m.SOURCE,
            "verifiedUtc":now.isoformat(),"depthsMmByMinutes":copy.deepcopy(r)}
seed={"schema":m.SCHEMA,"cells":{first:sample(**{"lat":cells[first]["latitude"],"lon":cells[first]["longitude"]})}}
t=[0.0]
starts=[]
checkpoints=[]
def pause(seconds):t[0]+=seconds
def ok(lat,lon):
    starts.append(t[0])
    return sample(lat,lon)
result=m.collect(standard,None,seed,catch_up=True,max_new=2500,checkpoint_every=2,
    publish=lambda x:checkpoints.append(copy.deepcopy(x)),fetch=ok,clock=lambda:now,
    monotonic=lambda:t[0],sleeper=pause)
assert starts==[0,5,10,15],starts
assert result["coverage"]["verifiedTargetCells"]==5 and result["collection"]["status"]=="complete"
assert [x["coverage"]["verifiedTargetCells"] for x in checkpoints]==[3,5,5]
# HTTP 429/503 and refusal halt further requests, save partial good cells
# and record Retry-After; no retry is made during a scheduled maintenance run.
for status in (429,503,403):
    starts.clear();checkpoints.clear();t[0]=0
    def throttled(lat,lon):
        starts.append(t[0])
        if len(starts)==2:
            h=Message();h["Retry-After"]="7200"
            raise HTTPError("https://www.bom.gov.au/",status,"source unavailable",h,None)
        return sample(lat,lon)
    result=m.collect(standard,None,seed,catch_up=True,max_new=50,checkpoint_every=2,
        publish=lambda x:checkpoints.append(copy.deepcopy(x)),fetch=throttled,clock=lambda:now,
        monotonic=lambda:t[0],sleeper=pause)
    assert starts==[0,5] and result["coverage"]["verifiedTargetCells"]==2
    assert result["collection"]["status"]=="paused-source"
    assert result["collection"]["nextAllowedUtc"]==(now+dt.timedelta(hours=2)).isoformat()
    assert result["collection"]["operatorReviewRequired"] is (status==403)
    assert m.collect(standard,None,result,fetch=lambda *a:(_ for _ in ()).throw(AssertionError("called during pause")),
        clock=lambda:now+dt.timedelta(minutes=15))==result
# Three malformed HTML/depth responses stop the run. Isolated rejected
# cells remain unverified; the last known good reference is preserved.
calls=[]
def invalid(*args):calls.append(args);raise ValueError("Official Rare design-depth heading missing")
result=m.collect(standard,None,seed,catch_up=True,max_new=50,fetch=invalid,
    clock=lambda:now,monotonic=lambda:t[0],sleeper=pause)
assert len(calls)==3 and result["coverage"]["verifiedTargetCells"]==1 and len(result["collection"]["cellFailures"])==3
assert result["collection"]["status"]=="paused-source"
assert result["cells"][first]==seed["cells"][first]
print("PASS serial five-second pace, catch-up checkpointing, complete coverage, no re-fetch of verified cells, rate-limit/temporary service/refusal circuit breaker, Retry-After, parser rejection and retained evidence")
