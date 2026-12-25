#!/usr/bin/env python3
"""Read-only live BoM source probe for isolated cyclone development. No upload/deploy."""
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from tempfile import TemporaryDirectory
import hashlib, json, re, subprocess
from datetime import datetime, timezone
import importlib.util
from xml.etree import ElementTree as ET

ROOT=Path(__file__).resolve().parents[1]
HTTPS="https://www.bom.gov.au/fwo/"
FTP="ftp://ftp.bom.gov.au/anon/gen/fwo/"
INDEX="https://www.bom.gov.au/qld/warnings.shtml"
PRODUCTS=("IDQ20023.xml","IDQ20023.txt","IDQ20023.html","IDQ24500.cap.xml","IDQ65248.gml","IDQ65255.xml","IDQ65002.png")
def request(url):
    with TemporaryDirectory() as temp:
        path=Path(temp)/"product"
        p=subprocess.run(["curl","--silent","--show-error","--location","--max-redirs","2","--connect-timeout","9","--max-time","24","--max-filesize","3000000","--output",str(path),"--write-out","%{http_code} %{content_type} %{url_effective}",url],capture_output=True,text=True)
        meta=p.stdout.strip().split(" ",2)
        raw=path.read_bytes() if path.is_file() else b""
        result={"url":url,"returnCode":p.returncode,"response":p.stdout.strip(),"bytes":len(raw)}
        if p.returncode or (meta and meta[0] not in {"200","226","250"}): return result,None
        if not raw or len(raw)>3000000:return result,None
        result["sha256"]=hashlib.sha256(raw).hexdigest()
        return result,raw
def inspect(target):
    url, filename=target
    report, raw=request(url)
    if raw is None:return report
    s=raw.decode("utf-8",errors="replace")
    if filename=="index":
        a=re.search(r"Warnings\s+current\s*:",s,re.I)
        if a:
            block=s[a.start():].split("</ul>",1)[0]
            report["cycloneLinks"]=[{"url":href,"title":re.sub(r"<[^>]+>","",title).strip()} for href,title in re.findall(r'<a\s+[^>]*href=["\']([^"\']+)["\'][^>]*>(.*?)</a>',block,re.I|re.S) if re.search(r"cyclone",title,re.I)]
        return report
    if filename.endswith((".xml",".gml")):
        try:
            root=ET.fromstring(raw)
            report["root"]=root.tag
            report["elementNames"]=sorted({e.tag.split("}")[-1] for e in root.iter()})[:120]
            report["fieldTypes"]=sorted({e.get("type") for e in root.iter() if e.get("type")})[:80]
            if filename=="IDQ20023.xml":
                def structure(e,p=""):
                    key=e.tag.split("}")[-1]+("["+e.get("type")+"]" if e.get("type") else "")
                    path=p+"/"+key
                    yield (path, sorted(e.attrib.keys()), len(" ".join(e.itertext()).strip()), len(e))
                    for child in e:yield from structure(child,path)
                report["structure"]=list(dict.fromkeys((p,tuple(a),n,c) for p,a,n,c in structure(root)))[:110]
                report["identity"]={e.tag.split("}")[-1]:e.text for e in root.iter() if e.tag.split("}")[-1] in {"identifier","issue-time-utc","expiry-time","status","incident-id"} and not len(e)}
                report["detailsLabels"]=[re.sub(r"\s+"," "," ".join(e.itertext()).strip().split(":",1)[0])[:60] for e in root.iter() if e.tag=="p" and ":" in "".join(e.itertext()) and re.match(r"^(Intensity|Location|Movement)", "".join(e.itertext()).strip(),re.I)]
        except ET.ParseError:report["xml"]="invalid"
    if filename.endswith(".gml") and "tcData" in report.get("root",""):
        try:
            spec=importlib.util.spec_from_file_location("decoder",ROOT/"scripts/decode-bom-issued-cyclone-gml.py")
            decoder=importlib.util.module_from_spec(spec);spec.loader.exec_module(decoder)
            with TemporaryDirectory() as temp:
                path=Path(temp)/filename;path.write_bytes(raw);d=decoder.decode_gml(path)
            report["decoded"]={"productId":d["properties"]["productId"],"issueUtc":d["properties"]["issuedUtc"],"roles":sorted({f["properties"]["role"] for f in d["features"]}),"features":len(d["features"])}
        except Exception as e:report["decode"]="rejected: "+str(e)[:160]
    if filename.endswith(".txt"):
        report["structure"]=[line.split(":",1)[0].strip() for line in s.splitlines() if re.match(r"^[A-Za-z][A-Za-z /-]{2,48}:",line)][:45]
        report["looksLikeAdvice"]=bool(re.search(r"TROPICAL CYCLONE ADVICE|Tropical Cyclone Advice",s))
    if filename.endswith(".html"):
        report["looksLikeAdvice"]=bool(re.search(r"TROPICAL CYCLONE ADVICE|Tropical Cyclone Advice",s))
    return report

targets=[(INDEX,"index")]+[(base+name,name) for base in [HTTPS,FTP] for name in PRODUCTS]
print("Measured UTC:", datetime.now(timezone.utc).isoformat(),flush=True)
with ThreadPoolExecutor(max_workers=8) as pool:
    for report in pool.map(inspect,targets): print(json.dumps(report),flush=True)
