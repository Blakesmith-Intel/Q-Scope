#!/usr/bin/env python3
"""Ephemeral validation of the exact same public BoM XML products.
Never save the raw byte files or generated snapshots in repository/artifacts.
"""
import json, sys, subprocess, xml.etree.ElementTree as ET, re
from pathlib import Path
root=Path(sys.argv[1])
snapshot=json.loads((root/"cyclones.json").read_text())
mapping={"IDQ20023":"IDQ65002","IDQ20026":"IDQ65004","IDQ20029":"IDQ65224"}
for advice in snapshot["advices"]:
    code=advice["productId"]
    for product in [code,mapping[code]]:
        subprocess.run(["curl","--silent","--show-error","--fail","--proto","=ftp","--max-time","30","--max-filesize","3000000","ftp://ftp.bom.gov.au/anon/gen/fwo/"+product+".xml","--output",str(root/(product+".xml"))],check=True)

    # Inspect only structural metadata of genuine advice hazard polygons.
    rootxml=ET.parse(root/(code+".xml")).getroot()
    for hazard in rootxml.findall("./warning/area/hazard"):
        fields={n.attrib.get("type"):n for n in hazard if n.tag=="text"}
        poly=fields.get("warning_area_polygons")
        if poly is None: continue
        value=(poly.text or "").strip()
        areas=hazard.findall("./area-list/area")
        # No full geometry or bulletin text in logs; prefix establishes format.
        print("CYCLONE_ADVICE_POLYGON_SHAPE",json.dumps({"code":code,"attributes":hazard.attrib,"phaseValues":sorted({a.attrib.get("phase","") for a in areas}),"textLength":len(value),"prefix":value[:105],"suffix":value[-35:],"fieldAttributes":poly.attrib,"bracketCounts":{"paren":value.count("("),"bracket":value.count("[")}}))
