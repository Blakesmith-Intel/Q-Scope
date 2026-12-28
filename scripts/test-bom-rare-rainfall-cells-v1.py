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
