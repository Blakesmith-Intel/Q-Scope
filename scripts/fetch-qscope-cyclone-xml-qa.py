#!/usr/bin/env python3
"""Ephemeral validation of the exact same public BoM XML products.
Never save the raw byte files or generated snapshots in repository/artifacts.
"""
import json, sys, subprocess
from pathlib import Path
root=Path(sys.argv[1])
snapshot=json.loads((root/"cyclones.json").read_text())
mapping={"IDQ20023":"IDQ65002","IDQ20026":"IDQ65004","IDQ20029":"IDQ65224"}
for advice in snapshot["advices"]:
    code=advice["productId"]
    for product in [code,mapping[code]]:
        subprocess.run(["curl","--silent","--show-error","--fail","--proto","=ftp","--max-time","30","--max-filesize","3000000","ftp://ftp.bom.gov.au/anon/gen/fwo/"+product+".xml","--output",str(root/(product+".xml"))],check=True)

