"""Read Essential Energy's public rendered outage list; no access bypass."""
import argparse
import json
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright

URL = "https://www.essentialenergy.com.au/outages-and-faults/power-outages"
ROW = "li.c-outage-list-view-body__item"
PREFIX = "c-outage-list-view-body__"
QLD = {"goondiwindi regional", "southern downs regional", "western downs regional",
       "toowoomba regional", "balonne shire", "bulloo shire", "paroo shire",
       "maranoa regional", "south burnett regional", "scenic rim regional",
       "gold coast city", "city of gold coast"}
ID = re.compile(r"\bINCD-[A-Z0-9-]+\b", re.I)
def clean(text, labels):
    return re.sub(r"^(?:" + "|".join(re.escape(x) for x in labels) + r")\s*:?\s*", "", text.strip(), flags=re.I).strip()
def utc_time(value):
    value = value.strip()
    for fmt in ("%d %b %Y, %I:%M %p", "%d/%m/%Y %H:%M", "%d %B %Y, %I:%M %p"):
        try:
            return datetime.strptime(value, fmt).replace(tzinfo=ZoneInfo("Australia/Sydney")).astimezone(timezone.utc).isoformat()
        except ValueError:
            pass
    return None
def normalize(raw):
    if not raw["active"] or not raw["unplanned"] or raw["planned"] or raw["restored"] or raw["cancelled"] or raw["scheduled"]:
        return None
    loc = clean(raw["location"], ["Location", "Affected locations"])
    match = ID.search(raw["incident"] or raw["text"])
    count = clean(raw["customers"], ["Customers impacted", "Customers affected", "Customers"])
    count = count.replace(",", "").strip()
    lga = loc.rsplit(",", 1)[-1].strip()
    fields = {k.lower().strip(": "): v for k, v in raw["fields"].items()}
    def field(*names):
        return next((v for k,v in fields.items() if k in names), "")
    start = field("outage start", "outage start time", "time off", "start time")
    est = field("estimated power on", "estimated restoration", "estimated restoration time", "est. time on")
    return {"incident_id": match.group(0).upper() if match else None,
            "locality": loc, "lga": lga, "verified_qld": lga.casefold() in QLD,
            "customers_affected": int(count) if re.fullmatch(r"\d+", count) else None,
            "start_utc": utc_time(start), "estimated_restore_utc": utc_time(est),
            "source_fields": fields, "status": "Active", "type": "UNPLANNED"}
def snapshot(page):
    return page.locator(ROW).evaluate_all("""(rows, prefix) => rows.map(r => {
      const flag = n => r.getAttribute('data-is-'+n) === 'true';
      const value = n => (r.querySelector('.'+prefix+n)?.textContent || '').trim();
      const fields = {};
      for (const label of r.querySelectorAll('[class$="__label"]')) {
        const k = label.textContent.trim();
        const parent = label.parentElement;
        const v = parent.textContent.trim().slice(k.length).trim();
        if (k && v) fields[k] = v;
      }
      return {active:flag('active'),unplanned:flag('unplanned'),planned:flag('planned'),
        restored:flag('restored'),cancelled:flag('cancelled'),scheduled:flag('scheduled'),
        validFlags: ['active','unplanned','planned','restored','cancelled','scheduled'].every(n => ['true','false'].includes(r.getAttribute('data-is-'+n))),
        location:value('location'),customers:value('customers'),incident:value('incident'),
        text:r.textContent.trim(),fields};
    })""", PREFIX)
def collect(page):
    response = page.goto(URL, wait_until="domcontentloaded", timeout=45000)
    if not response or not response.ok:
        raise RuntimeError("Provider page did not return HTTP success")
    if not page.locator(ROW).count():
        for name in ("List View", "List view", "List"):
            option = page.get_by_text(name, exact=True).filter(visible=True)
            if option.count():
                option.first.click(timeout=5000)
                break
    page.wait_for_selector(ROW, state="attached", timeout=60000)
    previous, stable = None, 0
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        raw = snapshot(page)
        if raw and all(x["validFlags"] for x in raw) and raw == previous:
            stable += 1
            if stable >= 5:
                break
        else:
            stable = 0
        previous = raw
        page.wait_for_timeout(1000)
    else:
        raise RuntimeError("Outage list did not stabilize")
    return raw
def build(raw):
    records = [r for row in raw if (r := normalize(row)) is not None]
    qld, unresolved, invalid = {}, 0, 0
    for r in records:
        if not r["verified_qld"]:
            if not r["locality"] or r["locality"].lower() == "area outage" or "," not in r["locality"]:
                unresolved += 1
            continue
        if not r["incident_id"] or r["customers_affected"] is None:
            invalid += 1
            continue
        key = r["incident_id"]
        if key in qld and qld[key] != r:
            raise RuntimeError("Conflicting duplicate Queensland incident: " + key)
        qld[key] = r
    return {"source": URL, "retrieved_at": datetime.now(timezone.utc).isoformat(),
            "status":"validation-only", "coverage":"partial-until-state-allocation-verified",
            "rendered_rows":len(raw),"active_unplanned_rows":len(records),
            "unresolved_location_rows":unresolved,"invalid_qld_rows":invalid,
            "confirmed_qld_records":list(qld.values())}
def self_test():
    raw = dict(active=True,unplanned=True,planned=False,restored=False,cancelled=False,scheduled=False,
               location="Location\nLundavra, Goondiwindi Regional",customers="Customers impacted\n1",
               incident="Incident number\nINCD-308330-Q",text="",fields={"Outage start":"10 Dec 2026, 4:46 pm","Estimated power on":"11 Dec 2026, 5:30 pm"})
    r = normalize(raw)
    assert r["verified_qld"] and r["incident_id"] == "INCD-308330-Q" and r["customers_affected"] == 1
    assert r["start_utc"] == "2026-12-10T05:46:00+00:00"
    assert normalize(dict(raw,planned=True)) is None
    assert normalize(dict(raw,restored=True)) is None
    assert not normalize(dict(raw,location="Location\nNorth Star, Gwydir Shire"))["verified_qld"]
    assert len(build([raw,raw])["confirmed_qld_records"]) == 1
    assert build([dict(raw,customers="unknown")])["invalid_qld_rows"] == 1
    print("Collector normalization tests passed")
def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--output",default="essential-energy-browser-snapshot.json")
    args = parser.parse_args()
    if args.self_test:
        self_test()
        return
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        try:
            raw = collect(browser.new_page())
            result = build(raw)
        finally:
            browser.close()
    Path(args.output).write_text(json.dumps(result,indent=2)+"\n")
    print(json.dumps(result,indent=2))
    if result["invalid_qld_rows"]:
        raise RuntimeError("Queensland record validation failed")
if __name__ == "__main__":
    main()
