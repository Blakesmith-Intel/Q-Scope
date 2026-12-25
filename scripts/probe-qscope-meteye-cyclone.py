"""Bounded public WMS capability check; no source images persisted."""
import json
import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET

BASE = "https://wvs1.bom.gov.au/mapcache/meteye"
origin = "https://blakesmith-intel.github.io"
def fetch(params):
    url=BASE+"?"+urllib.parse.urlencode(params)
    with urllib.request.urlopen(urllib.request.Request(url,headers={"Origin":origin}),timeout=15) as r:
        return r.status,dict(r.headers),r.read(3_000_000)
def header(h,k):
    return next((v for x,v in h.items() if x.lower()==k.lower()),None)
try:
    status,h,raw=fetch({"SERVICE":"WMS","VERSION":"1.1.1","REQUEST":"GetCapabilities"})
    root=ET.fromstring(raw)
    layer=next((x for x in root.iter("Layer") if x.findtext("Name")=="IDBDM007"),None)
    print("METEYE_CAPABILITIES",json.dumps({"http":status,"cors":header(h,"Access-Control-Allow-Origin"),"root":root.tag,"layerFound":layer is not None,"dimensions":[{"tag":x.tag,"attrs":x.attrib,"value":(x.text or "")[:500]} for x in layer if x.tag in ("Dimension","Extent","BoundingBox","LatLonBoundingBox","SRS")] if layer is not None else []}))
except Exception as e:
    print("METEYE_CAPABILITIES_UNAVAILABLE",str(e)[:240])
try:
    status,h,raw=fetch({"TRANSPARENT":"true","FORMAT":"image/png","LAYERS":"IDBDM007","SERVICE":"WMS","VERSION":"1.1.1","REQUEST":"GetMap","STYLES":"","BASETIME":"202612251238","ISSUETIME":"202612251238","SRS":"EPSG:4326","BBOX":"144,-18,162,0","WIDTH":"256","HEIGHT":"256"})
    print("METEYE_OBSERVED_TILE",json.dumps({"http":status,"cors":header(h,"Access-Control-Allow-Origin"),"type":header(h,"Content-Type"),"png":raw[:8]==b"\x89PNG\r\n\x1a\n","bytes":len(raw),"lastModified":header(h,"Last-Modified")}))
except Exception as e:
    print("METEYE_TILE_UNAVAILABLE",str(e)[:240])
