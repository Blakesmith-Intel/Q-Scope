import unittest
from qscope_water_current_v1 import normalize

def source(state="active_candidate",path="2026/12/03"):
    return {"title":"BOIL WATER ALERT – Clare Township","url":"https://www.sunwater.com.au/"+path+"/boil-water-alert-clare-township/","state":state,"lga":"Burdekin","location":"Clare township"}
def evidence(records):
    return {"checkedUtc":"2026-12-04T17:08:58Z","sources":{"sunwater":{"status":"review_required","checkedUtc":"2026-12-04T17:08:55Z","candidateCount":len(records),"noticeEvidence":records},"tablelands":{"status":"unavailable"}},"guardian":{}}
class Tests(unittest.TestCase):
    def test_active(self):
        self.assertEqual(normalize(evidence([source()]))["sources"]["sunwater"]["events"][0]["location"],"Clare township")
    def test_cancel(self):
        s=normalize(evidence([source(),source("lifted","2026/12/04")]))["sources"]["sunwater"]
        self.assertEqual(s["status"],"ok")
        self.assertEqual(s["events"],[])
    def test_missing_ambiguous_failed(self):
        for records in [[],[source(),source("lifted")],[source(),source("unavailable","2026/12/04")]]:
            self.assertEqual(normalize(evidence(records))["sources"]["sunwater"]["status"],"unavailable")
    def test_retained_positive_and_lift(self):
        old=normalize(evidence([source()]))
        failed=normalize(evidence([]),old)
        s=failed["sources"]["sunwater"]
        self.assertEqual(s["status"],"retained")
        self.assertEqual(s["checkedUtc"],old["sources"]["sunwater"]["checkedUtc"])
        self.assertEqual(s["events"],old["sources"]["sunwater"]["events"])
        lifted=normalize(evidence([source("lifted","2026/12/04")]),failed)
        self.assertEqual(lifted["sources"]["sunwater"]["events"],[])
        older=normalize(evidence([source()]),lifted)
        self.assertEqual(older["sources"]["sunwater"]["status"],"unavailable")
        self.assertEqual(older["sources"]["sunwater"]["events"],[])
    def test_tablelands_explicit_lift(self):
        e=evidence([])
        e["sources"]["tablelands"]={"status":"ok","checkedUtc":e["checkedUtc"],"events":[],"explicitlyLifted":True}
        self.assertEqual(normalize(e)["sources"]["tablelands"]["status"],"ok")
        del e["sources"]["tablelands"]["explicitlyLifted"]
        self.assertEqual(normalize(e)["sources"]["tablelands"]["status"],"unavailable")
if __name__=="__main__":
    unittest.main()
