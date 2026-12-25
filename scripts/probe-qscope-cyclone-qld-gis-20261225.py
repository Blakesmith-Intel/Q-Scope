#!/usr/bin/env python3
"""Read-only, bounded public cyclone transport audit. No data publication."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from urllib.parse import urlencode, urlsplit
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import json, re, xml.etree.ElementTree as ET

PROD="https://spatial-gis.information.qld.gov.au/arcgis/rest/services/EventsIncidents/CycloneActive/MapServer"
UAT="https://uat-spatial-gis.information.qld.gov.au/arcgis/rest/services/EventsIncidents/CycloneActive/MapServer"
ORG="https://services1.arcgis.com/vkTwD8kHw2woKBqV/arcgis/rest/services"
QLDCAP="https://publiccontent-qld-alerts.s3.ap-southeast-2.amazonaws.com/content/Feeds/StormFloodCycloneWarnings/StormWarnings_capau.xml"
WMO="https://severeweather.wmo.int/v2/cap-alerts/au-bom-en/rss.xml"
RELAY="https://stormtracker-bom-relay.stormtracker-bom-relay.workers.dev/bom-official-warning-editions"
ORIGIN="https://blakesmith-intel.github.io"
LIMIT=5_000_000
def req(url, params=None):
    if params: url+="?"+urlencode(params)
    try:
        with urlopen(Request(url,headers={"Origin":ORIGIN,"Accept":"*/*","User-Agent":"QScope source validation (read-only)"}),timeout=15) as r:
            b=r.read(LIMIT+1)
            if len(b)>LIMIT: return {"status":"oversize"},None
            return {"status":r.status,"cors":r.headers.get("Access-Control-Allow-Origin"),"contentType":r.headers.get("Content-Type"),"bytes":len(b)},b
    except HTTPError as e: return {"status":e.code},None
    except Exception as e: return {"status":type(e).__name__,"detail":str(e)[:100]},None

def js(url,params=None):
    meta,raw=req(url,params)
    if raw:
        try:
            d=json.loads(raw)
            if "error" in d:
                meta["arcgisError"]=d["error"].get("code")
                return meta,None
            return meta,d
        except Exception: meta["parse"]="not-json"
    return meta,None

def describe_layer(base,l):
    i=l["id"]; url=f"{base}/{i}"
    m,d=js(url,{"f":"json"})
    result={"id":i,"name":l["name"],"reach":m}
    if not d:return result
    result.update(geometry=d.get("geometryType"),fields=[f["name"] for f in d.get("fields",[])],timeInfo=d.get("timeInfo"))
    if not d.get("geometryType"):return result
    qm,q=js(url+"/query",{"f":"json","where":"1=1","returnGeometry":"false","returnCountOnly":"true"})
    result["countReach"]=qm
    if q is not None: result["count"]=q.get("count")
    # Bounded attribute-only sample, report metadata rather than full rows.
    if q and q.get("count",0):
        sm,s=js(url+"/query",{"f":"json","where":"1=1","returnGeometry":"false","outFields":"*","resultRecordCount":3})
        result["sampleReach"]=sm
        if s:
            keys=re.compile(r"storm|cyclone|disturb|event|system|issue|time|date|valid|name|product|area|extent|type|category|forecast",re.I)
            result["sampleIdentity"]=[{k:str(v)[:120] for k,v in f.get("attributes",{}).items() if keys.search(k)} for f in s.get("features",[])[:3]]
    return result

def arcgis(base):
    m,d=js(base,{"f":"json"})
    r={"url":base,"reach":m}
    if not d:return r
    layers=d.get("layers",[])
    r["layers"]=[{"id":l["id"],"name":l["name"]} for l in layers]
    selected=[l for l in layers if re.search(r"fix|track|cyclone|warning|zone|wind|cone|forecast",l["name"],re.I) and not re.search(r"river|historical",l["name"],re.I)]
    with ThreadPoolExecutor(max_workers=5) as pool:r["details"]=list(pool.map(lambda l:describe_layer(base,l),selected[:12]))
    return r

def search():
    m,d=js("https://www.arcgis.com/sharing/rest/search",{"q":"orgid:vkTwD8kHw2woKBqV AND (cyclone OR tropical)","f":"json","num":100})
    return {"reach":m,"total":d.get("total") if d else None,"items":[{k:x.get(k) for k in ("title","type","url","id","access")} for x in (d or {}).get("results",[])][:30]}
def directory():
    m,d=js(ORG,{"f":"json"})
    return {"reach":m,"cycloneServices":[x for x in (d or {}).get("services",[]) if re.search(r"cyclone|tropical|bom|weather",x.get("name",""),re.I)]}
def cap(url):
    m,b=req(url)
    if not b:return {"reach":m}
    try:r=ET.fromstring(b)
    except ET.ParseError:return {"reach":m,"parse":"not-xml"}
    local=lambda e:e.tag.rsplit("}",1)[-1]
    def field(e,key):return next((v.text for v in e if local(v)==key),None)
    alerts=[e for e in r.iter() if local(e)=="alert"]
    hits=[]
    for a in alerts:
        for i in a:
            if local(i)!="info":continue
            if not re.search(r"cyclone|tropical low",str(field(i,"event"))+" "+str(field(i,"headline")),re.I):continue
            hits.append({"identifier":field(a,"identifier"),"sender":field(a,"sender"),"sent":field(a,"sent"),"msgType":field(a,"msgType"),"event":field(i,"event"),"expires":field(i,"expires"),"web":field(i,"web"),"parameterNames":[field(p,"valueName") for p in i if local(p)=="parameter"],"areas":[{"description":field(t,"areaDesc"),"polygons":sum(local(c)=="polygon" for c in t)} for t in i if local(t)=="area"]})
    items=[e for e in r.iter() if local(e)=="item"]
    relevant=[{"title":field(i,"title"),"link":field(i,"link")} for i in items if re.search(r"cyclone|tropical low",str(field(i,"title")),re.I)]
    return {"reach":m,"root":local(r),"alerts":len(alerts),"cycloneAlerts":hits,"rssItems":len(items),"cycloneItems":relevant}

def relay():
    m,d=js(RELAY)
    return {"reach":m,"indexStatus":(d or {}).get("indexStatus"),"cycloneWarnings":(d or {}).get("cycloneWarnings")}

def map_sources(item):
    base="https://www.arcgis.com/sharing/rest/content/items/"+item
    m,d=js(base,{"f":"json"})
    dm,data=js(base+"/data",{"f":"json"})
    def layers(rows):
        out=[]
        for l in rows:
            out.append({k:l.get(k) for k in ("id","title","url","itemId","layerType","visibility")})
            out.extend(layers(l.get("layers",[])))
        return out
    return {"reach":m,"dataReach":dm,"title":(d or {}).get("title"),"description":str((d or {}).get("snippet",""))[:200],"layers":layers((data or {}).get("operationalLayers",[]))}
def live_cap():
    m,b=req(WMO)
    if not b:return {"reach":m}
    r=ET.fromstring(b)
    link=None
    for i in r.findall(".//item"):
        if re.search(r"cyclone|tropical low",i.findtext("title") or "",re.I):
            link=i.findtext("link");break
    if not link or urlsplit(link).hostname!="severeweather.wmo.int":return {"reach":m,"current":False}
    cm,cb=req(link)
    if not cb:return {"reach":cm}
    t=ET.fromstring(cb);local=lambda e:e.tag.rsplit("}",1)[-1]
    names=lambda e:[local(c) for c in e]
    f=lambda e,key:next((c.text for c in e if local(c)==key),None)
    out={"reach":cm,"url":link,"rootFields":names(t)}
    for i in t:
        if local(i)!="info":continue
        out["infoFields"]=names(i)
        out["sender"]=f(t,"sender");out["identifier"]=f(t,"identifier");out["sent"]=f(t,"sent");out["expires"]=f(i,"expires");out["event"]=f(i,"event")
        out["parameters"]=[{f(x,"valueName"):str(f(x,"value"))[:180]} for x in i if local(x)=="parameter"]
        out["resources"]=[{k:f(x,k) for k in ("resourceDesc","mimeType","uri")} for x in i if local(x)=="resource"]
        out["descriptionLength"]=len(f(i,"description") or "")
        out["descriptionFieldMatches"]={k:bool(re.search(k,f(i,"description") or "",re.I)) for k in ("Intensity","Location","Movement","Next advice","04U","watch","warning")}
        out["areas"]=[{"name":f(x,"areaDesc"),"polygonCount":sum(local(c)=="polygon" for c in x)} for x in i if local(x)=="area"]
    return out
def wider_search():
    m,d=js("https://www.arcgis.com/sharing/rest/search",{"q":"(title:cyclone OR title:tropical) AND (Bureau of Meteorology OR BOM OR Queensland) AND (type:\"Feature Service\" OR type:\"Map Service\" OR type:\"WFS\")","f":"json","num":100})
    return {"reach":m,"total":(d or {}).get("total"),"items":[{k:x.get(k) for k in ("title","type","url","id","owner","access")} for x in (d or {}).get("results",[])][:45]}
def main():
    checks={"productionArcGIS":lambda:arcgis(PROD),"uatArcGIS":lambda:arcgis(UAT),"qdmaLandWarnings":lambda:arcgis(ORG+"/BOM_Land_Warnings_RO/FeatureServer"),"qdmaCatalogue":directory,"qdmaPublicPortalSearch":search,"queenslandCAP":lambda:cap(QLDCAP),"wmoCAP":lambda:cap(WMO),"existingRelay":relay,"qdmaCycloneWebMap":lambda:map_sources("6fc87b5c050d4eaf951666e92e8e659f"),"liveWmoCap":live_cap,"widerPublicSearch":wider_search}
    with ThreadPoolExecutor(max_workers=8) as p:
        futures={k:p.submit(f) for k,f in checks.items()}
        report={}
        for k,f in futures.items():
            try:report[k]=f.result()
            except Exception as e:report[k]={"error":type(e).__name__,"detail":str(e)[:120]}
    for name, value in report.items():print("CYCLONE_PATH_PROBE",name,json.dumps(value,separators=(",",":")))
if __name__=="__main__":main()
