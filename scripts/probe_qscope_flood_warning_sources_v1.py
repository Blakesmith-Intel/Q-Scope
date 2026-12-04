#!/usr/bin/env python3
"""One-shot evidence for actual issued BoM flood warnings and catchment joins."""
import json
import ftplib
import io
import zipfile
import hashlib
from concurrent.futures import ThreadPoolExecutor
import re
import datetime as dt
from html.parser import HTMLParser
from urllib.parse import urljoin,urlsplit
from urllib.request import Request,urlopen
SUMMARY="https://www.bom.gov.au/qld/warnings.shtml"
BASE="https://hosting.wsapi.cloud.bom.gov.au/arcgis/rest/services/flood/National_Flood_Gauge_Network/FeatureServer"

def get(url):
    req=Request(url,headers={"Accept":"application/json,text/html","User-Agent":"Q-Scope public flood warning source validation"})
    with urlopen(req,timeout=25) as r:
        if r.status!=200 or urlsplit(r.geturl()).hostname!=urlsplit(url).hostname:
            raise ValueError("Unexpected source response")
        raw=r.read(4_000_001)
        if len(raw)>4_000_000:
            raise ValueError("Source size limit")
        return raw.decode("utf-8")

class Links(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.text=[];self.links=[];self.active=None
    def handle_starttag(self,tag,attrs):
        if tag=="a":
            self.active=[dict(attrs).get("href",""),[]]
    def handle_endtag(self,tag):
        if tag=="a" and self.active is not None:
            self.links.append((self.active[0]," ".join(self.active[1])))
            self.active=None
    def handle_data(self,data):
        data=" ".join(data.split())
        if data:
            self.text.append(data)
            if self.active is not None:self.active[1].append(data)

def classify(title):
    # Title-based source evidence only. Do not infer severity from gauge heights
    # or treat final wording as a cancellation without the actual bulletin.
    if re.search(r"\b(?:final|cancelled|cancellation)\b",title,re.I):
        return "lifecycle_review"
    if re.search(r"\bflood watch\b",title,re.I):return "watch"
    m=re.search(r"\b(major|moderate|minor)\b(?=.*flood warning)",title,re.I)
    if m:return m.group(1).lower()
    if re.search(r"\b(?:generalised |general )?flood warning\b",title,re.I):
        return "unclassified_review"
    return None

def summary(html):
    p=Links();p.feed(html)
    text=" ".join(p.text)
    if "Queensland Warnings Summary" not in text:raise ValueError("Unexpected warning index")
    items=[]
    for href,title in p.links:
        label=classify(title)
        if label is None:continue
        url=urljoin(SUMMARY,href)
        u=urlsplit(url)
        if u.hostname!="www.bom.gov.au" or not re.search(r"/(?:qld/warnings/flood/|warning/|fwo/)",u.path):continue
        record={"title":title,"url":url,"classificationCandidate":label}
        if record not in items:items.append(record)
    return {"status":"review_required","items":items,"reason":"Source listing only; original bulletin lifecycle and exact geography still require validation"}

def layer(i):
    data=json.loads(get(BASE+"/"+str(i)+"?f=pjson"))
    if "error" in data or data.get("geometryType")!="esriGeometryPolygon" or not isinstance(data.get("fields"),list):
        raise ValueError("Not a public polygon layer")
    fields=[{"name":f.get("name"),"alias":f.get("alias"),"type":f.get("type")} for f in data["fields"]]
    return {"status":"ok","name":data.get("name"),"fields":fields,"capabilities":data.get("capabilities"),"maxRecordCount":data.get("maxRecordCount")}

def safe(fn):
    try:return fn()
    except Exception as e:return {"status":"unavailable","reason":str(e)[:240]}


def bulletin(item,html):
    p=Links();p.feed(html)
    text=" ".join(p.text)
    # Require the exact listed title in the original bulletin, and affirmative
    # finalisation wording, not a generic footer or a gauge reading.
    title=item["title"]
    if title.lower() not in text.lower():
        raise ValueError("Warning summary and bulletin titles disagree")
    final=re.search(r"\b(?:final|cancelled|cancellation)\b",title,re.I)
    ended=re.search(r"\b(?:no further (?:flood )?(?:warnings|watches) will be issued for this event|this is the final (?:flood )?watch|this flood watch is cancelled)\b",text,re.I)
    # Identify product codes only if unambiguous in bulletin text.
    codes=sorted(set(re.findall(r"\bIDQ\d{5}\b",text)))
    return {**item,"productCodes":codes,"state":"final" if final and ended else "review_required" if final or ended else "active_candidate",
            "finalisationConfirmed":bool(final and ended)}

def reconcile(previous,editions):
    """Lifecycle model keyed by stable verified product URL.
    Retain on retrieval failure; never convert unknown geography to nil.
    """
    current=dict(previous)
    for e in editions:
        if not e or not e.get("url"):continue
        key=e["url"]
        if e.get("state")=="final" and e.get("finalisationConfirmed") is True:
            current.pop(key,None)
        elif e.get("state")=="active_candidate":
            current[key]=e
    return current

def ftp_static():
    # Documented public static products, not live GIS or guessed endpoints.
    result={}
    try:
        with ftplib.FTP("ftp.bom.gov.au",timeout=20) as ftp:
            ftp.login()
            ftp.cwd("/anon/home/adfd/spatial/")
            for code in ("IDM00017","IDM00020"):
                try:
                    data=io.BytesIO()
                    def store(chunk):
                        if data.tell()+len(chunk)>30_000_000:raise ValueError("Archive exceeds limit")
                        data.write(chunk)
                    ftp.retrbinary("RETR "+code+".zip",store)
                    raw=data.getvalue()
                    with zipfile.ZipFile(io.BytesIO(raw)) as z:
                        names=z.namelist()
                        suffixes={n.rsplit(".",1)[-1].lower() for n in names}
                        if not {"shp","shx","dbf","prj"}<=suffixes:raise ValueError("Incomplete shapefile archive")
                        result[code]={"status":"ok","bytes":len(raw),"sha256":hashlib.sha256(raw).hexdigest(),"members":names}
                except Exception as e:
                    result[code]={"status":"unavailable","reason":str(e)[:180]}
    except Exception as e:
        for code in ("IDM00017","IDM00020"):
            result.setdefault(code,{"status":"unavailable","reason":str(e)[:180]})
    return result

def check_bulletins(index):
    def work(item):
        try:return bulletin(item,get(item["url"]))
        except Exception as e:return {**item,"state":"unavailable","reason":str(e)[:180]}
    with ThreadPoolExecutor(max_workers=4) as pool:
        return list(pool.map(work,index.get("items",[])[:24]))

if __name__=="__main__":
    evidence={"operational":False,"checkedUtc":dt.datetime.now(dt.timezone.utc).isoformat(),
              "warningSummary":safe(lambda:summary(get(SUMMARY))),
              "watchCatchments":safe(lambda:layer(0)),
              "warningCatchments":safe(lambda:layer(1))}
    evidence["bulletins"]=check_bulletins(evidence["warningSummary"])
    evidence["staticCatchments"]=ftp_static()
    print(json.dumps(evidence,ensure_ascii=False,indent=2))
    with open("flood-warning-source-evidence.json","w",encoding="utf-8") as f:json.dump(evidence,f,ensure_ascii=False,indent=2)
