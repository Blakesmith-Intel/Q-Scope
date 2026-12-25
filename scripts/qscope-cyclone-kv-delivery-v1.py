#!/usr/bin/env python3
"""Private KV handoff; fixed source key, bounded data, no payload/log/artifact."""
from pathlib import Path
from datetime import datetime, timezone
from urllib.request import Request, urlopen
from urllib.error import HTTPError
import argparse, json, os, re, sys
ROOT="https://api.cloudflare.com/client/v4/accounts"
TTL=1200
KEY="snapshot-v1"
MAX_BYTES=16_000_000
TITLE="qscope-cyclone-private-v1"
ID=re.compile(r"^[a-f0-9]{32}$")
def api(method,path,data=None,ctype="application/json"):
    account=os.environ.get("CLOUDFLARE_ACCOUNT_ID","")
    token=os.environ.get("CLOUDFLARE_API_TOKEN","")
    if not ID.fullmatch(account) or not token: raise RuntimeError("Cloudflare credentials unavailable")
    req=Request(f"{ROOT}/{account}/storage/kv/namespaces{path}",data=data,method=method,
                headers={"Authorization":"Bearer "+token,"Content-Type":ctype,"Accept":"application/json"})
    try:
        with urlopen(req,timeout=30) as r: result=json.loads(r.read(2_000_000))
    except HTTPError as error:
        # No response body, account, token or data in logs.
        raise RuntimeError(f"Cloudflare KV {method} HTTP {error.code}") from None
    if result.get("success") is not True: raise RuntimeError(f"Cloudflare KV {method} rejected")
    return result.get("result")
def create(title):
    result=api("POST","",json.dumps({"title":title}).encode())
    ns=result.get("id") if isinstance(result,dict) else None
    if not isinstance(ns,str) or not ID.fullmatch(ns):raise RuntimeError("Invalid namespace ID")
    return ns
def validate_id(ns):
    if not isinstance(ns,str) or not ID.fullmatch(ns):raise RuntimeError("Invalid namespace ID")
    return ns
def put(ns,source):
    data=source.read_bytes()
    if not (0<len(data)<=MAX_BYTES):raise RuntimeError("Invalid private snapshot size")
    d=json.loads(data)
    generated=datetime.fromisoformat(d["generatedUtc"].replace("Z","+00:00"))
    now=datetime.now(timezone.utc)
    if d.get("schema")!="stormtracker-internal-cyclone-source-v1" or not -300<=(now-generated).total_seconds()<300:
        raise RuntimeError("Private snapshot is invalid or too old to deliver")
    if not isinstance(d.get("products"),list) or not isinstance(d.get("advices"),list):raise RuntimeError("Invalid private snapshot collections")
    api("PUT",f"/{validate_id(ns)}/values/{KEY}?expiration_ttl={TTL}",data,"application/octet-stream")
    print(json.dumps({"privateCacheWrite":"PASS","generatedUtc":d["generatedUtc"],"adviceCount":len(d["advices"]),"trackCount":len(d["products"]),"adviceStatus":d["adviceStatus"],"trackStatus":d["status"],"ttlSeconds":TTL}))
def main():
    p=argparse.ArgumentParser();sub=p.add_subparsers(dest="command",required=True)
    c=sub.add_parser("create-test");c.add_argument("--run",required=True)
    w=sub.add_parser("put");w.add_argument("--namespace",required=True);w.add_argument("--file",type=Path,required=True)
    x=sub.add_parser("delete-test");x.add_argument("--namespace",required=True);x.add_argument("--run",required=True)
    c=sub.add_parser("create-production")
    a=p.parse_args()
    if a.command=="create-test":
        if not re.fullmatch(r"[0-9]+-[0-9]+",a.run):raise RuntimeError("Invalid QA run identifier")
        ns=create("qscope-cyclone-qa-"+a.run)
        print(ns)
    elif a.command=="create-production":
        print(create(TITLE))
    elif a.command=="put":put(a.namespace,a.file)
    else:
        ns=validate_id(a.namespace)
        if not re.fullmatch(r"[0-9]+-[0-9]+",a.run):raise RuntimeError("Invalid QA run identifier")
        meta=api("GET","/"+ns)
        if meta.get("title")!="qscope-cyclone-qa-"+a.run:raise RuntimeError("Refusing to remove non-test namespace")
        api("DELETE","/"+ns);print("QA namespace removed")
if __name__=="__main__":
    try:main()
    except (RuntimeError,ValueError,KeyError,OSError) as e:
        print("Private KV operation failed:",str(e)[:180],file=sys.stderr);sys.exit(2)
