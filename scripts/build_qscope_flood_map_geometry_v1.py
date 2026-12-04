"""Display geometry derived from the same reviewed archives as the LGA join."""
import argparse,ftplib,hashlib,io,json,pathlib,zipfile
import shapefile
from pyproj import CRS,Transformer
from shapely.geometry import shape,mapping
from shapely.ops import transform
from build_qscope_flood_catchment_lga_v1 import bounded_ftp,project
from probe_qscope_flood_scope_v1 import CACHE
HASHES={"IDM00017":"6c6c02d03d2cc2504d8f2c767c58c02f3ba4e5f209c3361edb775875a5e88bb0","IDM00020":"a83cf8404a307d62483e862ea41d7ec218a5278056765b87426a5d4f9814417c"}
def decode(code,raw):
    if hashlib.sha256(raw).hexdigest()!=HASHES[code]:raise ValueError("Geometry archive changed; review join and geometry together")
    wanted={r["attributes"]["AAC"]:r for r in CACHE["catchments"] if r["product"]==code}
    result={}
    with zipfile.ZipFile(io.BytesIO(raw)) as z:
        def member(ext):
            names=[n for n in z.namelist() if n.lower().endswith("."+ext)]
            if len(names)!=1:raise ValueError("Missing "+ext)
            return z.read(names[0])
        crs=CRS.from_wkt(member("prj").decode("utf-8-sig"))
        rd=shapefile.Reader(shp=io.BytesIO(member("shp")),shx=io.BytesIO(member("shx")),dbf=io.BytesIO(member("dbf")),encoding="latin1")
        fields=[f[0] for f in rd.fields[1:]]
        to_wgs=Transformer.from_crs(3577,4326,always_xy=True).transform
        for rec in rd.iterShapeRecords():
            attrs={k:str(v).strip() for k,v in zip(fields,rec.record)}
            aac=attrs["AAC"]
            if aac not in wanted:continue
            if aac in result or attrs!=wanted[aac]["attributes"]:raise ValueError("Geometry identity mismatch "+aac)
            # Only display geometry is simplified; allocation uses exact original shapes.
            g=transform(to_wgs,project(shape(rec.shape.__geo_interface__),crs).simplify(100,preserve_topology=True))
            if g.geom_type not in {"Polygon","MultiPolygon"} or g.is_empty or not g.is_valid:raise ValueError("Invalid polygon "+aac)
            result[aac]={"type":"Feature","properties":{"aac":aac,"product":attrs.get("PRODUCT_ID"),"name":attrs["DIST_NAME"],"layer":code},"geometry":mapping(g)}
    if set(result)!=set(wanted):raise ValueError("Geometry roster mismatch")
    return list(result.values())
def main():
    p=argparse.ArgumentParser();p.add_argument("--output",type=pathlib.Path,required=True);a=p.parse_args()
    features=[]
    with ftplib.FTP("ftp.bom.gov.au",timeout=30) as ftp:
        ftp.login();ftp.cwd("/anon/home/adfd/spatial")
        for code in HASHES:features+=decode(code,bounded_ftp(ftp,code+".zip",30_000_000))
    a.output.write_text(json.dumps({"schema":"qscope-flood-geometry-v1","type":"FeatureCollection","archiveHashes":HASHES,"displayToleranceMetres":100,"features":features},separators=(",",":"))+"\n")
    print("FLOOD_MAP_GEOMETRY",len(features),a.output.stat().st_size)
if __name__=="__main__":main()
