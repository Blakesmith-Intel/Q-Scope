"""One-off source discovery; no operational warning publication."""
import datetime as dt
import ftplib
import hashlib
import io
import json
import pathlib
import re
import zipfile
import xml.etree.ElementTree as ET
from collections import Counter
import shapefile
from pyproj import CRS
from shapely.geometry import shape
from build_qscope_flood_catchment_lga_v1 import bounded_ftp, lgas, project

ROOT=pathlib.Path(__file__).resolve().parents[1]
CACHE=json.loads((ROOT/"data/flood-catchment-lga-candidate-v1.json").read_text())
# BoM warning products user guide v2.9, pp 15,18-19; include intersecting
# interstate warning products and all adjacent-state watch codes for discovery.
QLD_CODES=set("IDQ20705 IDQ20710 IDQ20712 IDQ20715 IDQ20720 IDQ20725 IDQ20735 IDQ20740 IDQ20745 IDQ20750 IDQ20755 IDQ20765 IDQ20770 IDQ20775 IDQ20785 IDQ20790 IDQ20795 IDQ20800 IDQ20807 IDQ20809 IDQ20811 IDQ20815 IDQ20820 IDQ20827 IDQ20829 IDQ20831 IDQ20833 IDQ20835 IDQ20840 IDQ20842 IDQ20845 IDQ20850 IDQ20855 IDQ20860 IDQ20865 IDQ20870 IDQ20876 IDQ20878 IDQ20879".split())
WATCH_CODES=set("IDQ20900 IDQ20905 IDN36503 IDN36504 IDD20590 IDD20595 IDS20374 IDS20375".split())
CODES=QLD_CODES|WATCH_CODES|{r["attributes"]["PRODUCT_ID"] for r in CACHE["catchments"] if r["product"]=="IDM00017"}
PHASES={"NEW","UPD","FIN","CAN"}

def strip_ns(root):
    for e in root.iter():
        e.tag=e.tag.split("}")[-1]
    return root

def evidence(raw):
    root=strip_ns(ET.fromstring(raw))
    amoc=root.find("amoc")
    if amoc is None:
        # CAP evidence only; retain area codes and official severity for comparison.
        return {"root":root.tag,"identifier":root.findtext("identifier"),"status":root.findtext("status"),"sent":root.findtext("sent"),"msgType":root.findtext("msgType"),"info":[{"headline":i.findtext("headline"),"description":i.findtext("description"),"instruction":i.findtext("instruction"),"severity":i.findtext("severity"),"expires":i.findtext("expires"),"event":i.findtext("event"),"parameters":[[p.findtext("valueName"),p.findtext("value")] for p in i.findall("parameter")],"areas":[{"description":a.findtext("areaDesc"),"geocodes":[[g.findtext("valueName"),g.findtext("value")] for g in a.findall("geocode")]} for a in i.findall("area")]} for i in root.findall("info")]}
    title=[(e.text or "").strip() for e in root.iter("text") if e.get("type")=="warning_title"]
    areas=[]
    for a in root.iter("area"):
        if a.get("type")=="river-obs-site":continue
        areas.append({"attributes":a.attrib,"hazards":[{"attributes":h.attrib,"children":[{"tag":c.tag,"attributes":c.attrib,"text":(c.text or "").strip()} for c in h]} for h in a.iter("hazard")],"texts":[{"type":t.get("type"),"text":" ".join(" ".join(t.itertext()).split())} for t in a.iter("text") if t.get("type") in {"warning","flood_status","warning_prediction"}]})
    return {"root":root.tag,"amoc":{e.tag:(e.text or "").strip() for e in amoc if not len(e)},"sender":amoc.findtext("source/sender"),"titles":title,"areas":areas,"allHazards":[h.attrib for h in root.iter("hazard")]}

def reconcile(previous,product,issued,phase,areas):
    """Candidate state only. Explicit product/area finalisations; stale editions
    cannot resurrect a cancelled warning. Missing/ambiguous areas remain unresolved."""
    if not re.fullmatch(r"ID[A-Z]\d{5}",product) or phase not in PHASES:
        raise ValueError("Unverified edition")
    stamp=dt.datetime.fromisoformat(issued.replace("Z","+00:00"))
    if stamp.tzinfo is None:raise ValueError("Naive issue time")
    if not areas and phase not in {"FIN","CAN"}:raise ValueError("Missing explicit scope")
    if any(not re.fullmatch(r"[A-Z]{2,3}_[A-Z]{2}\d+",a) or v not in PHASES for a,v in areas.items()):raise ValueError("Invalid area")
    if phase in {"FIN","CAN"} and any(v not in {"FIN","CAN"} for v in areas.values()):raise ValueError("Contradictory final")
    state=dict(previous)
    old=state.get(product)
    if old:
        prior=dt.datetime.fromisoformat(old["issued"].replace("Z","+00:00"))
        if stamp<=prior:return state
    current=dict(old["areas"]) if old else {}
    if phase in {"FIN","CAN"}:current={}
    else:
        for a,v in areas.items():
            if v in {"FIN","CAN"}:current.pop(a,None)
            else:current[a]=v
    state[product]={"issued":issued,"phase":phase,"areas":current}
    return state

def site_join(raw,councils):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        def member(ext):
            n=[n for n in z.namelist() if n.lower().endswith("."+ext)]
            if len(n)!=1:raise ValueError("Missing "+ext)
            return z.read(n[0])
        crs=CRS.from_wkt(member("prj").decode("utf-8-sig"))
        reader=shapefile.Reader(shp=io.BytesIO(member("shp")),shx=io.BytesIO(member("shx")),dbf=io.BytesIO(member("dbf")),encoding="latin1")
        fields=[f[0] for f in reader.fields[1:]]
        rows=[]
        for rec in reader.iterShapeRecords():
            attrs={k:str(v).strip() for k,v in zip(fields,rec.record)}
            point=project(shape(rec.shape.__geo_interface__),crs)
            if point.geom_type!="Point":raise ValueError("Unexpected site geometry")
            hits=sorted(n for n,g in councils.items() if g.covers(point))
            if hits or attrs.get("AAC","").startswith("QLD_"):
                rows.append({"attributes":attrs,"lgas":hits,"locationStatus":"unique" if len(hits)==1 else "review"})
        return {"sha256":hashlib.sha256(raw).hexdigest(),"fields":fields,"sourceCount":len(reader),"rows":rows}

def main():
    out={"operational":False,"checkedUtc":dt.datetime.now(dt.timezone.utc).isoformat(),"codes":sorted(CODES),"live":[],"samples":[]}
    with ftplib.FTP("ftp.bom.gov.au",timeout=30) as ftp:
        ftp.login()
        ftp.cwd("/anon/gen/fwo")
        names=set(ftp.nlst())
        for code in sorted(CODES):
            found=[n for n in (code+".xml",code+".cap.xml",code+".amoc.xml",code+".txt") if n in names]
            row={"code":code,"listed":found,"files":[]}
            # Inspect XML and CAP when actually offered; never assume absence is cancellation.
            for n in found:
                if not n.endswith(".xml"):continue
                try:
                    raw=bounded_ftp(ftp,n,2_000_000)
                    row["files"].append({"name":n,"sha256":hashlib.sha256(raw).hexdigest(),"evidence":evidence(raw)})
                except Exception as e:row["files"].append({"name":n,"error":str(e)[:200]})
            out["live"].append(row)
            print("SCOPE_LIVE "+json.dumps(row))
        for folder in ("Flood_Watch","Flood_Warning"):
            try:
                ftp.cwd("/anon/sample/catalogue/Warnings/"+folder)
                listing=sorted(ftp.nlst())
                print("SAMPLE_LIST "+json.dumps({"folder":folder,"names":listing}))
                # Prefer QLD and documented interstate lifecycle sample archives.
                choices=[n for n in listing if re.match(r"ID(?:Q|N|T)\d{5}.*\.(?:zip|xml)$",n,re.I)]
                for n in choices[:8]:
                    try:
                        raw=bounded_ftp(ftp,n,15_000_000)
                        if n.lower().endswith(".zip"):
                            with zipfile.ZipFile(io.BytesIO(raw)) as z:
                                files=[(i.filename,z.read(i)) for i in z.infolist() if i.filename.lower().endswith(".xml") and i.file_size<2_000_000][:24]
                        else:files=[(n,raw)]
                        for name,data in files:
                            record={"folder":folder,"archive":n,"name":name,"sha256":hashlib.sha256(data).hexdigest(),"evidence":evidence(data)}
                            out["samples"].append(record)
                            print("SCOPE_SAMPLE "+json.dumps(record))
                    except Exception as e:print("SAMPLE_ERROR "+json.dumps({"name":n,"error":str(e)[:200]}))
            except Exception as e:print("SAMPLE_ERROR "+json.dumps({"folder":folder,"error":str(e)[:200]}))
        ftp.cwd("/anon/home/adfd/spatial")
        raw=bounded_ftp(ftp,"IDM00018.zip",30_000_000)
    out["forecastSites"]=site_join(raw,lgas())
    sites=out["forecastSites"]
    print("FORECAST_SITE_SUMMARY "+json.dumps({k:v for k,v in sites.items() if k!="rows"}|{"qldRows":len(sites["rows"]),"statusCounts":dict(Counter(x["locationStatus"] for x in sites["rows"]))}))
    for row in sites["rows"]:print("FORECAST_SITE_JOIN "+json.dumps(row))
    pathlib.Path("flood-scope-evidence.json").write_text(json.dumps(out,indent=2))
if __name__=="__main__":main()
