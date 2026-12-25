#!/usr/bin/env python3
"""Private live Queensland cyclone snapshot. Original BoM FTP only; no public upload."""
from __future__ import annotations
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
import argparse, hashlib, importlib.util, json, re, subprocess, xml.etree.ElementTree as ET

HERE=Path(__file__).resolve().parent
spec=importlib.util.spec_from_file_location("cyclone_ingest",HERE/"internal-cyclone-ftp-ingest.py")
legacy=importlib.util.module_from_spec(spec)
spec.loader.exec_module(legacy)
ADVICE=("IDQ20023","IDQ20026","IDQ20029")
TRACK=("IDQ65248","IDQ65249","IDQ65250","IDQ65252")
MAX_BYTES=3000000
INDEX_MAP={"IDQ20023":"IDQ65002","IDQ20026":"IDQ65004","IDQ20029":"IDQ65224"}
def clean(e):
    return re.sub(r"\s+"," "," ".join(e.itertext())).strip() if e is not None else ""
def field(parent,key):
    rows=parent.findall(f"*[ @type='{key}']".replace("[ ","["))
    if len(rows)>1: raise ValueError("Ambiguous advice field "+key)
    return clean(rows[0]) if rows else ""
def lines(parent,key):
    rows=parent.findall(f"*[ @type='{key}']".replace("[ ","["))
    if len(rows)!=1: return []
    children=rows[0].findall("p")
    return [v for v in map(clean,children or rows) if v]
def decode_advice(raw, code, now):
    if code not in ADVICE or not (150<=len(raw)<=MAX_BYTES) or re.search(rb"<!DOCTYPE|<!ENTITY",raw,re.I):
        raise ValueError("Invalid/unsafe advice source")
    root=ET.fromstring(raw)
    if root.tag!="product": raise ValueError("Not BoM product XML")
    amoc=root.find("amoc"); warning=root.find("warning")
    if amoc is None or warning is None or amoc.findtext("identifier")!=code or amoc.findtext("status")!="O":
        raise ValueError("Non-operational or mismatched advice identity")
    if "Bureau of Meteorology" not in (amoc.findtext("source/sender") or ""):
        raise ValueError("Incorrect BoM publisher")
    issued=legacy.utc(amoc.findtext("issue-time-utc"))
    expires=legacy.utc(amoc.findtext("expiry-time"))
    if issued>now+timedelta(minutes=5) or expires<=issued or expires-issued>timedelta(hours=48):
        raise ValueError("Invalid advice issue/expiry")
    if expires<=now:return None
    info=warning.find("warning-info")
    periods=warning.findall("area[@type='region']/forecast-period")
    if info is None or len(periods)!=1:raise ValueError("Ambiguous source advice period")
    period=periods[0]
    incident=amoc.findtext("incident-id") or ""
    disturbance=field(period,"disturbance_id")
    if not re.fullmatch(r"[A-Za-z0-9_.-]{1,80}",incident) or disturbance!=incident:
        raise ValueError("Missing or inconsistent source incident ID")
    title=field(info,"warning_title")
    if not title or not re.search(r"cyclone|tropical low",title,re.I):
        raise ValueError("Invalid cyclone advice title")
    # Final/cancel notices cannot become active advice.
    if re.search(r"\b(final|cancelled|cancellation)\b",title,re.I):return None
    details=lines(period,"details")
    detail_map={}
    for line in details:
        for key in ("Intensity","Location","Movement"):
            if line.lower().startswith(key.lower()+":"):
                detail_map[key.lower()]=line.split(":",1)[1].strip()
    if not detail_map or not field(period,"headline"):raise ValueError("Missing operational advice detail")
    name=field(period,"cyclone_name")
    dist=field(period,"dist_type")
    suffix=incident.rsplit("_",1)[-1]
    label=name or " ".join(filter(None,[dist,suffix if re.fullmatch(r"\d{2}[A-Z]",suffix) else incident]))
    def clip(s,n=2500):return s[:n]
    return {"productId":code,"systemId":incident,"name":clip(label,120),
            "title":clip(title,160),"headline":clip(field(period,"headline"),500),
            "adviceNumber":clip(field(period,"advice_number"),120),
            "issueUtc":legacy.iso(issued),"expiresUtc":legacy.iso(expires),
            "nextAdvice":clip(field(info,"warning_next_issue"),250),
            "warningZone":clip(field(period,"warning_zones"),1000),
            "watchZone":clip(field(period,"watch_zones"),1000),
            "cancelledZone":clip(field(period,"cancellation_zones"),1000),
            "intensity":clip(detail_map.get("intensity",""),800),
            "location":clip(detail_map.get("location",""),800),
            "movement":clip(detail_map.get("movement",""),800),
            "details":[clip(x,1200) for x in details][:12],
            "impacts":[clip(x,1200) for x in lines(period,"impact_body")][:12],
            "recommendedAction":[clip(x,1200) for x in lines(period,"community_alert")][:12],
            "sourceUrl":legacy.FTP_BASE+code+".xml",
            "sourceSha256":hashlib.sha256(raw).hexdigest(),
            "adviceUrl":"https://www.bom.gov.au/cgi-bin/wrap_fwo.pl?"+code+".html",
            "trackMapUrl":"https://www.bom.gov.au/products/"+INDEX_MAP[code]+".shtml"}
def download(code,extension,folder):
    target=folder/(code+"."+extension)
    p=subprocess.run(["curl","--silent","--show-error","--fail","--proto","=ftp","--connect-timeout","10","--max-time","30","--max-filesize",str(MAX_BYTES),"--output",str(target),legacy.FTP_BASE+target.name],capture_output=True)
    if p.returncode==78:return None,"missing"
    if p.returncode or not target.is_file() or target.stat().st_size>MAX_BYTES:return None,"failed"
    return target,"available"
def build_snapshot(now, input_dir=None, fetcher=download):
    decoder=legacy.load_decoder()
    with TemporaryDirectory(prefix="qscope-cyclone-") as temp:
        folder=Path(temp)
        def get(pair):
            code,extension=pair
            if input_dir is not None:
                f=input_dir/(code+"."+extension)
                return pair,(f if f.is_file() else None,"available" if f.is_file() else "missing")
            try:return pair,fetcher(code,extension,folder)
            except (OSError,subprocess.TimeoutExpired):return pair,(None,"failed")
        targets=[(c,"xml") for c in ADVICE]+[(c,"gml") for c in TRACK]
        with ThreadPoolExecutor(max_workers=7) as pool: result=dict(pool.map(get,targets))
        advisors={}; tracks={}; failed_advice=[]; failed_track=[]
        for code,extension in targets:
            path,status=result[code,extension]
            failures=failed_advice if extension=="xml" else failed_track
            if status=="missing":continue
            if status!="available" or path is None:failures.append(code); continue
            try:
                record=decode_advice(path.read_bytes(),code,now) if extension=="xml" else legacy.collect_one(code,path,now,decoder)
                if record is None:continue
                dest=advisors if extension=="xml" else tracks
                old=dest.get(record["systemId"])
                if not old or record["issueUtc"]>old["issueUtc"]:dest[record["systemId"]]=record
            except (OSError,ValueError,ET.ParseError) as e:
                failures.append(code);print("Rejected source",code,type(e).__name__,str(e)[:120])
        # Independent channels. A forecast is not a warning; no stale fallbacks.
        state=lambda items,failed:"active" if items else "source-unavailable" if failed else "no-active-products"
        return {"schema":legacy.SCHEMA,"generatedUtc":legacy.iso(now),
                "status":state(tracks,failed_track),"complete":not failed_track,
                "products":sorted(tracks.values(),key=lambda x:x["systemId"]),
                "failedProductIds":failed_track,"adviceStatus":state(advisors,failed_advice),
                "adviceComplete":not failed_advice,"adviceFailedProductIds":failed_advice,
                "advices":sorted(advisors.values(),key=lambda x:x["systemId"]),
                "notice":"Internal operational use only; official BoM products; do not publish raw or decoded data."}
def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("--out-dir",required=True,type=Path)
    p.add_argument("--input-dir",type=Path)
    p.add_argument("--at-utc")
    p.add_argument("--require-active-pair",action="store_true")
    a=p.parse_args()
    if a.at_utc and not a.input_dir:p.error("--at-utc only with offline input")
    if a.input_dir and not a.input_dir.is_dir():p.error("Input dir missing")
    out=legacy.safe_destination(a.out_dir)
    now=legacy.utc(a.at_utc) if a.at_utc else datetime.now(timezone.utc)
    snapshot=build_snapshot(now,a.input_dir)
    legacy.atomic_private_json(out,snapshot)
    matched={x["systemId"] for x in snapshot["advices"]}&{x["systemId"] for x in snapshot["products"]}
    print(json.dumps({"trackStatus":snapshot["status"],"adviceStatus":snapshot["adviceStatus"],
        "trackProducts":[x["productId"] for x in snapshot["products"]],"adviceProducts":[x["productId"] for x in snapshot["advices"]],
        "matchedSystems":len(matched),"failedTracks":snapshot["failedProductIds"],"failedAdvice":snapshot["adviceFailedProductIds"]}))
    return 2 if (a.require_active_pair and not matched) or not snapshot["complete"] or not snapshot["adviceComplete"] else 0
if __name__=="__main__":raise SystemExit(main())
