#!/usr/bin/env python3
"""Read-only pilot for official public water notice registers.

No media, credentials, geographic estimates, or production publication.
Unknown templates fail closed; water supply and drinking-water quality are
independent scopes. Dates of retrieval are not publisher issue times.
"""
import argparse
import datetime as dt
import json
import re
import urllib.request
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

REDLAND = "https://www.redland.qld.gov.au/Water-supply-and-sewerage/Water-outages"
TABLELANDS = "https://www.trc.qld.gov.au/services-and-facilities/water/bwn/"
UNITY = "https://www.unitywater.com/faults-and-outages/check-for-outages"

class Page(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.hidden = 0
        self.parts = []
        self.links = []
        self.link = None
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag in ("script", "style", "template"):
            self.hidden += 1
        if not self.hidden and tag == "a":
            self.link = [attrs.get("href", ""), []]
    def handle_endtag(self, tag):
        if tag in ("script", "style", "template"):
            self.hidden = max(0, self.hidden-1)
        if tag == "a" and self.link is not None:
            self.links.append((self.link[0], " ".join(self.link[1])))
            self.link = None
    def handle_data(self, data):
        if not self.hidden:
            data = " ".join(data.split())
            if data:
                self.parts.append(data)
                if self.link is not None:
                    self.link[1].append(data)

def parse_page(html):
    p = Page()
    p.feed(html)
    return " ".join(p.parts), p.links

def redland(html):
    text, links = parse_page(html)
    if "Water Service Interruptions" not in text:
        raise ValueError("Missing official register heading")
    count = re.search(r"\b(\d+)\s+Current Notices\b", text, re.I)
    if not count:
        raise ValueError("Missing explicit notice total")
    total = int(count.group(1))
    records = {}
    for href, label in links:
        url = urljoin(REDLAND, href)
        if urlsplit(url).hostname != urlsplit(REDLAND).hostname:
            continue
        if not re.search(r"/Water-outages/(?:water-and-sewerage-\d+|[^/]+)$", urlsplit(url).path, re.I):
            continue
        ref = re.search(r"\bReference\s*(WO\d+)\b", label, re.I)
        typ = re.search(r"\bEvent type\s*(Water|Sewerage|Sewer)\s*[-–]\s*(Planned|Unplanned)\s+Interruption\b", label, re.I)
        location = re.search(r"\bLocation\s*(.*?)\s*Reason\b", label, re.I)
        if not (ref and typ and location):
            raise ValueError("Unrecognised register notice format")
        identifier = ref.group(1).upper()
        record = {"id": identifier, "url": url, "location": location.group(1).strip(), "kind": typ.group(1).lower(), "planned": typ.group(2).lower()=="planned"}
        if identifier in records and records[identifier] != record:
            raise ValueError("Conflicting duplicate notice")
        records[identifier] = record
    if len(records) != total:
        raise ValueError(f"Register count mismatch: {len(records)} of {total}; pagination or markup requires review")
    if re.search(r"\bPage\s+\d+\s+of\s+(?:[2-9]|\d{2,})\b", text, re.I):
        raise ValueError("Register pagination requires review")
    return {"lga":"Redland","scope":"supply","status":"ok","events":[{**v,"kind":"unplanned_supply"} for v in records.values() if v["kind"]=="water" and not v["planned"]],"listed_notices":total}

def tablelands(html):
    text, _ = parse_page(html)
    if "Boil Water Notices" not in text:
        raise ValueError("Missing official advisory heading")

    # Deliberately limited to the existing verified two-property advisory.
    # Do not infer the status of Ravenshoe township or other supply schemes.
    notice = r"\bboil(?:ed)?[- ]water notices?(?:\s*\(BWN\))?"
    subject = r"^\s*(?:the\s+(?:(?:recent|current|ongoing)\s+)?|a\s+)?"+notice
    # Remove the official heading, leaving the first advisory sentence intact.
    text = text.split("Boil Water Notices", 1)[1].lstrip(" .:–-")
    scope = r"(?:the\s+)?(?:two|2)\s+properties\s+(?:connected to|served by|on)\s+the Ravenshoe water supply scheme\b"
    affected = r"\s+(?:for|affecting)\s+"
    active = (r"(?:(?:also\s+)?remain(?:s)?\s+(?:in place|in effect|active)|"
              r"(?:is|are)\s+(?:still\s+|currently\s+)?(?:in place|in effect|active)|"
              r"(?:has|have)\s+(?:just\s+|now\s+)?been\s+(?:issued|reissued)|"
              r"(?:still\s+)?appl(?:y|ies))\b")
    withdrawal = r"(?:lifted|cancelled|canceled|rescinded|withdrawn|revoked)"
    ended = (r"(?:(?:has|have)\s+(?:now\s+)?been\s+|(?:is|are|was|were)\s+(?:now\s+)?)"
             + withdrawal + r"\b|no longer appl(?:y|ies)\b")
    # Require a complete, present withdrawal statement. In particular, a
    # conditional/future lift, partial lift or unrelated locality is not proof.
    end = r"(?:\s+(?:today|effective immediately|with immediate effect))?\s*$"
    active_patterns = (
        subject + r"\s+" + active + affected + scope,
        subject + affected + scope + r"\s+" + active,
        r"^\s*residents\s+(?:at|of|in)\s+" + scope + r"\s+must\s+(?:continue to\s+)?boil\b",
    )
    lifted_patterns = (
        subject + affected + scope + r"\s+(?:" + ended + r")" + end,
        subject + r"\s+(?:" + ended + r")" + affected + scope + end,
        r"^\s*(?:council|we)\s+(?:(?:has|have)\s+)?" + withdrawal + r"\s+(?:the\s+)?" + notice + affected + scope + end,
        r"^\s*residents\s+(?:at|of|in)\s+" + scope + r"\s+(?:are no longer required to|no longer need to)\s+boil(?:\s+(?:tap\s+)?water)?(?:\s+for (?:drinking|consumption))?" + end,
        r"^\s*(?:tap\s+)?water\s+(?:supplied to|at)\s+" + scope + r"\s+is\s+(?:now\s+)?safe to (?:drink|consume) without boiling" + end,
    )
    historical_or_conditional = re.compile(
        r"\b(?:if|unless|when|once|previously|formerly|historical|archived|"
        r"previous notice|previous boil|last year's|last year|proposed|expected|"
        r"scheduled|planned|tomorrow|next week|next month|subject to|pending|"
        r"not yet|in error|incorrectly|hypothetical|example)\b", re.I)
    # Keep evidence local to a sentence, never pair unrelated page-wide words.
    # A repeated statement is one event. Conflicting undated statements are
    # unverified; page order is not reliable evidence of issue chronology.
    states = set()
    for sentence in re.split(r"[.!?]+(?:\s+|$)|[;\n]+", text):
        if not re.search(scope, sentence, re.I) or historical_or_conditional.search(sentence):
            continue
        if any(re.search(pattern, sentence, re.I) for pattern in active_patterns):
            states.add("active")
        if any(re.search(pattern, sentence, re.I) for pattern in lifted_patterns):
            states.add("lifted")
    if states == {"lifted"}:
        return {"lga":"Tablelands","scope":"quality","status":"ok","events":[],"explicitlyLifted":True}
    if states != {"active"}:
        raise ValueError("Advisory wording changed or contradictory; review before reporting")
    return {"lga":"Tablelands","scope":"quality","status":"ok","events":[{"id":"tablelands-ravenshoe-bwn","kind":"boil_water","location":"Specified properties, Ravenshoe water supply scheme","description":"Council reports ongoing property-specific boil-water notices; see official advice for applicability.","url":TABLELANDS}]}

def unity_probe(html):
    text, _ = parse_page(html)
    # Source feasibility only. No numeric counts or LGA allocation until
    # source locality matching and complete listing have been validated.
    start = text.find("Current outages")
    end = text.find("Recently completed", start+1)
    if start < 0 or end < 0:
        raise ValueError("Current/completed section markers absent")
    section = text[start:end]
    return {"scope":"supply","status":"review_required","current_section_present":True,"unplanned_labels":len(re.findall(r"\bUnplanned outage\b",section,re.I)),"reason":"Locality mapping and completeness not yet verified; no operational counts"}


SUNWATER = "https://www.sunwater.com.au/category/recreation-safety-alerts/"

def sunwater_candidates(html):
    """Discover candidate official notices; archive is not an active register."""
    text, links = parse_page(html)
    if "Recreation & Safety Alerts" not in text:
        raise ValueError("Missing Sunwater alert archive heading")
    candidates = {}
    for href, label in links:
        url = urljoin(SUNWATER,href)
        if urlsplit(url).hostname != "www.sunwater.com.au" or not re.search(r"/\d{4}/\d{2}/\d{2}/",urlsplit(url).path):
            continue
        if not re.search(r"\b(?:boil water|drinking water|potable water supply)\b",label,re.I):
            continue
        candidates[url] = {"title":label,"url":url}
    return list(candidates.values())

def sunwater_clare_notice(html):
    """Validate the known locality and current/lifted wording for the pilot.
    Returns evidence, not statewide coverage or a complete active register."""
    text, _ = parse_page(html)
    if not re.search(r"\bClare Township\b",text,re.I):
        raise ValueError("Missing Clare township notice")
    # Cancellation takes precedence over earlier advice on the same page.
    if re.search(r"(?:drinking|boil) water alert lifted|tap water used for drinking is now safe to consume",text,re.I):
        return {"state":"lifted","lga":"Burdekin","location":"Clare township"}
    if re.search(r"Sunwater advises all residents and visitors (?:to|at) (?:the )?Clare(?: Township)? to boil tap water used for drinking",text,re.I):
        return {"state":"active_candidate","lga":"Burdekin","location":"Clare township"}
    raise ValueError("Unrecognised notice wording")

def sunwater(html):
    candidates=sunwater_candidates(html)
    evidence=[]
    for record in candidates[:10]:
        if not re.search(r"\bClare\b",record["title"],re.I):
            continue
        try:
            result=sunwater_clare_notice(fetch(record["url"]))
        except Exception as error:
            result={"state":"unavailable","reason":str(error)[:160]}
        evidence.append({**record,**result})
    # A rolling archive can omit a separate cancellation or older live notice.
    # Keep this supplementary until issue/lift lifecycle discovery is proven.
    return {"scope":"quality","status":"review_required","candidateCount":len(candidates),
            "noticeEvidence":evidence,"events":[],"completeWaterCoverage":False}

SOURCES = {"sunwater":(SUNWATER,sunwater),"redland":(REDLAND,redland),"tablelands":(TABLELANDS,tablelands),"unitywater":(UNITY,unity_probe)}
def fetch(url):
    request = urllib.request.Request(url,headers={"User-Agent":"Q-Scope water public-notice verification","Accept":"text/html"})
    with urllib.request.urlopen(request,timeout=25) as response:
        if urlsplit(response.geturl()).hostname != urlsplit(url).hostname:
            raise ValueError("Unexpected redirect host")
        if response.status != 200 or "text/html" not in response.headers.get("Content-Type",""):
            raise ValueError("Unexpected response")
        data = response.read(3_000_001)
        if len(data)>3_000_000:
            raise ValueError("Response exceeds limit")
        return data.decode(response.headers.get_content_charset() or "utf-8",errors="strict")

def main():
    arg=argparse.ArgumentParser()
    arg.add_argument("--output",default="water-source-evidence.json")
    args=arg.parse_args()
    output={"schema":"qscope-water-source-evidence-v1","operational":False,"sources":{}}
    for name,(url,parser) in SOURCES.items():
        try:
            result=parser(fetch(url))
        except Exception as error:
            result={"status":"unavailable","reason":str(error)[:240]}
        output["sources"][name]={"url":url,"checkedUtc":dt.datetime.now(dt.timezone.utc).isoformat(),**result}
    with open(args.output,"w",encoding="utf-8") as f:
        json.dump(output,f,ensure_ascii=False,indent=2)
    print(json.dumps(output,ensure_ascii=False,indent=2))
    # A trial may legitimately fail due to a public host refusing access;
    # record evidence, not a fabricated success or empty notice list.
if __name__=="__main__":
    main()
