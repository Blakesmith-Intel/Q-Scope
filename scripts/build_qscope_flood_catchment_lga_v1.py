"""One-shot official catchment/LGA cross-reference evidence; not a live feed."""
import datetime as dt
import ftplib
import hashlib
import io
import json
import re
import zipfile
import xml.etree.ElementTree as ET
from urllib.parse import urlencode
from urllib.request import Request,urlopen
from collections import defaultdict
import shapefile
from pyproj import CRS,Transformer
from shapely.geometry import shape
from shapely.ops import transform,unary_union
from shapely import make_valid
from probe_qscope_flood_warning_sources_v1 import bulletin

LGA="https://spatial-gis.information.qld.gov.au/arcgis/rest/services/Boundaries/AdministrativeBoundaries/MapServer/1/query"
# Schedule 10, BoM Queensland flood service specification v3.7 pp147-149.
PILOT={
 "lower-condamine":"IDQ20829","upper-balonne-and-maranoa-rivers":"IDQ20831",
 "border-rivers":"IDQ20835","moonie-river":"IDQ20840","paroo-river":"IDQ20850",
 "bulloo-river":"IDQ20855","thomson-barcoo-cooper":"IDQ20860","diamantina-river":"IDQ20865"
}
def bounded_ftp(ftp,name,limit):
    b=io.BytesIO()
    def add(chunk):
        if b.tell()+len(chunk)>limit:raise ValueError("FTP response too large")
        b.write(chunk)
    ftp.retrbinary("RETR "+name,add)
    return b.getvalue()

def query(params):
    req=Request(LGA+"?"+urlencode(params),headers={"Accept":"application/json","User-Agent":"Q-Scope official geography validation"})
    with urlopen(req,timeout=75) as r:
        data=r.read(80_000_001)
        if len(data)>80_000_000:raise ValueError("LGA response too large")
        p=json.loads(data)
    if "error" in p or p.get("exceededTransferLimit"):raise ValueError("Incomplete LGA response")
    return p

def project(g,crs):
    return make_valid(transform(Transformer.from_crs(crs,3577,always_xy=True).transform,make_valid(g)))

def intersect_areas(catchment,councils):
    result=[]
    for name,g in councils.items():
        if not catchment.intersects(g):continue
        area=catchment.intersection(g).area
        if area<=0:continue
        # Keep small overlaps visible for review, do not silently promote them.
        result.append({"lga":name,"overlapKm2":round(area/1e6,6),
                       "boundaryReview":area<10000})
    return sorted(result,key=lambda x:x["lga"])

def lgas():
    p=query({"where":"1=1","returnIdsOnly":"true","f":"json"})
    ids=sorted(set(p.get("objectIds",[])))
    if len(ids)<78 or len(ids)>500:raise ValueError("Unexpected LGA feature count "+str(len(ids)))
    grouped=defaultdict(list);seen=0
    for i in range(0,len(ids),5):
        batch=ids[i:i+5]
        p=query({"objectIds":",".join(map(str,batch)),"outFields":"lga,lga_code","returnGeometry":"true","outSR":"4326","f":"geojson"})
        features=p.get("features",[])
        if len(features)!=len(batch):raise ValueError("Missing LGA polygon feature")
        for f in features:
            a=f["properties"];name=str(a.get("lga","")).strip()
            if not name or not f.get("geometry"):raise ValueError("Unnamed or missing LGA geometry")
            grouped[name].append(project(shape(f["geometry"]),4326));seen+=1
    result={k:make_valid(unary_union(v)) for k,v in grouped.items()}
    if len(result)!=78:raise ValueError("Expected 78 distinct LGA names; got "+str(len(result))+" "+str(sorted(result)))
    return result

def read_catchments(code,raw,councils):
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        def member(ext):
            names=[n for n in z.namelist() if n.lower().endswith("."+ext)]
            if len(names)!=1:raise ValueError("Missing unique "+ext)
            return z.read(names[0])
        crs=CRS.from_wkt(member("prj").decode("utf-8-sig"))
        reader=shapefile.Reader(shp=io.BytesIO(member("shp")),shx=io.BytesIO(member("shx")),dbf=io.BytesIO(member("dbf")),encoding="latin1")
        fields=[f[0] for f in reader.fields[1:]]
        rows=[]
        # Filter by actual positive Queensland intersections, never state-name
        # guesses or centroids. Preserve source attributes for AAC audit.
        qld=unary_union(list(councils.values()))
        for rec in reader.iterShapeRecords():
            g=project(shape(rec.shape.__geo_interface__),crs)
            if not g.intersects(qld):continue
            hits=intersect_areas(g,councils)
            if hits:
                attrs={k:str(v).strip() for k,v in zip(fields,rec.record)}
                rows.append({"attributes":attrs,"lgas":hits})
        return {"product":code,"sha256":hashlib.sha256(raw).hexdigest(),"fields":fields,"sourceCount":len(reader),"qldRecords":rows}

def ftp_bulletins(ftp,index):
    ftp.cwd("/anon/gen/fwo")
    names=set(ftp.nlst())
    evidence=[]
    for item in index.get("warningSummary",{}).get("items",[]):
        slug=item["url"].split("/")[-1].removesuffix(".shtml")
        code=PILOT.get(slug)
        if not code:continue
        row={"code":code,"indexTitle":item["title"],"files":[]}
        for ext in (".xml",".txt",".html"):
            filename=code+ext
            if filename not in names:continue
            try:
                raw=bounded_ftp(ftp,filename,2_000_000)
                record={"filename":filename,"bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest()}
                text=raw.decode("utf-8",errors="replace")
                if ext==".xml":
                    root=ET.fromstring(raw)
                    record["root"]=root.tag
                    record["areaAttributes"]=[a.attrib for a in root.iter() if a.tag.split("}")[-1]=="area"][:40]
                    record["metadata"]=[{"tag":e.tag.split("}")[-1],"text":" ".join((e.text or "").split())[:400],"attributes":e.attrib} for e in root.iter() if e.tag.split("}")[-1] in {"product-id","issue-time-utc","next-routine-issue-time-utc","forecast-period","text","warning-type","event-type"}][:35]
                # Evidence only: actual text including final wording, not a fabricated
                # active result. Compare original issue and geography before release.
                record["titleFound"]=item["title"].casefold() in " ".join(text.split()).casefold()
                record["finalPhrase"]=bool(re.search(r"no further (?:flood )?warnings will be issued for this event",text,re.I))
                record["firstText"]=text[:1600]
                row["files"].append(record)
            except Exception as e:row["files"].append({"filename":filename,"error":str(e)[:200]})
        evidence.append(row)
    return evidence

def main():
    index=json.load(open("flood-warning-source-evidence.json"))
    report={"operational":False,"checkedUtc":dt.datetime.now(dt.timezone.utc).isoformat(),"geometryStatus":"unavailable"}
    with ftplib.FTP("ftp.bom.gov.au",timeout=30) as ftp:
        ftp.login()
        report["ftpBulletins"]=ftp_bulletins(ftp,index)
        print("FTP_BULLETIN_EVIDENCE "+json.dumps(report["ftpBulletins"]))
        ftp.cwd("/anon/home/adfd/spatial/")
        archives={code:bounded_ftp(ftp,code+".zip",30_000_000) for code in ("IDM00017","IDM00020")}
    try:
        councils=lgas()
        report["councilNames"]=sorted(councils)
        report["catchments"]=[read_catchments(code,raw,councils) for code,raw in archives.items()]
        report["geometryStatus"]="candidate"
        for layer in report["catchments"]:
            print("CATCHMENT_LAYER "+json.dumps({k:v for k,v in layer.items() if k!="qldRecords"}|{"qldRecordCount":len(layer["qldRecords"])}))
            for row in layer["qldRecords"]:print("CATCHMENT_JOIN "+json.dumps({"product":layer["product"],**row}))
        print("COUNCIL_NAMES "+json.dumps(report["councilNames"]))
    except Exception as e:
        report["geometryError"]=str(e)[:500];print("GEOMETRY_ERROR "+report["geometryError"])
    with open("flood-catchment-lga-evidence.json","w") as f:json.dump(report,f,indent=2)
    if report["geometryStatus"]!="candidate":raise SystemExit("Geometry validation incomplete")
if __name__=="__main__":main()
