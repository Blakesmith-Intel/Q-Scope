#!/usr/bin/env python3
"""Retain the verified, unchanged production rainfall reference set for the
flood/navigation release. No stale observations are copied, only static
station and geographical reference registries. Never disable TLS or guess.
"""
import argparse,hashlib,io,json,pathlib,subprocess,tarfile,tempfile,urllib.request
HASHES={
 "qld-rainfall-basins-v1.json":"d3cf5714ceb7ae79e80a5d87730453ae59ea5e078d8b046b8e01f968639aa5e1",
 "qscope-rainfall-gauge-inventory-v1.json":"1c28fd1a1a31403fa623f273bbed7ecc68d36cc0a08353671756c6643821b02c",
 "qld-rainfall-forecast-districts-v1.json":"2581be91796a85c04bd47d43057a57de9c488922a252a4739320e4db5cab6945",
 "qld-rainfall-ses-regions-v1.json":"5c64d288a7ebeb07ccf428abbb1fe6e6853f00d7bebdc1bb202617fde8f9cafa",
}
BASE="https://blakesmith-intel.github.io/Q-Scope/data/"
RUN="47392587551"
COMMIT="3bfde2bdd9adffdb4ab5942b8692b1522d87a391"
REPO="Blakesmith-Intel/Q-Scope"
def checked(name,raw):
    if len(raw)>4_000_000 or hashlib.sha256(raw).hexdigest()!=HASHES[name]:
        raise ValueError("Prior production registry hash mismatch: "+name)
    return raw
def validate(data):
    docs={k:json.loads(checked(k,v)) for k,v in data.items()}
    inv=docs["qscope-rainfall-gauge-inventory-v1.json"]
    ses=docs["qld-rainfall-ses-regions-v1.json"]
    dis=docs["qld-rainfall-forecast-districts-v1.json"]
    assert len(inv["stations"])==2491==len(ses["stations"])==ses["matchedStationCount"]
    assert set(inv["stations"])==set(ses["stations"]) and ses["unmatchedStationCount"]==0
    assert len(ses["regions"])==7 and len(dis["districts"])==15
    assert set(dis["stations"])<=set(inv["stations"])
    for sid,entry in ses["stations"].items():
        assert entry["region"] in ses["regions"]
        assert all(entry[k]==inv["stations"][sid][k] for k in ("latitude","longitude"))
    assert "042123" in ses["stations"] and ses["nearestAssignedCount"]==127 and ses["crossBorderCount"]==125
def fetch():
    try:
        result={}
        for name in HASHES:
            req=urllib.request.Request(BASE+name+"?verified="+COMMIT,headers={"User-Agent":"Q-Scope verified static registry reuse"})
            with urllib.request.urlopen(req,timeout=30) as f:result[name]=checked(name,f.read(4_000_001))
        return result
    except Exception as e:
        print("Public registry fetch unavailable; attempting pinned Pages artifact:",e)
    with tempfile.TemporaryDirectory() as td:
        # gh authenticates using the workflow's read-only Actions token.
        subprocess.run(["gh","run","download",RUN,"--repo",REPO,"--name","github-pages-"+RUN+"-1","--dir",td],check=True)
        with tarfile.open(pathlib.Path(td)/"artifact.tar") as archive:
            result={}
            for member in archive.getmembers():
                name=member.name.removeprefix("./")
                if name.startswith("data/") and name[5:] in HASHES:
                    key=name[5:]
                    if key in result or not member.isfile() or member.size>4_000_000:raise ValueError("Invalid artifact member")
                    result[key]=checked(key,archive.extractfile(member).read())
        if set(result)!=set(HASHES):raise ValueError("Missing prior registry")
        return result
def main():
    p=argparse.ArgumentParser();p.add_argument("--out",type=pathlib.Path,required=True);a=p.parse_args()
    data=fetch();validate(data)
    a.out.mkdir(parents=True,exist_ok=True)
    for name,raw in data.items():(a.out/name).write_bytes(raw)
    print("VERIFIED_PRODUCTION_RAINFALL_REGISTRIES",COMMIT,"2491 stations; 0 unassigned; 7 SES regions; 15 forecast districts")
if __name__=="__main__":main()
