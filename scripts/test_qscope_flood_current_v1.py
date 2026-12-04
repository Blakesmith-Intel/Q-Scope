import datetime as dt
import unittest
from qscope_flood_current_v1 import normalize
NOW=dt.datetime(2026,12,5,tzinfo=dt.timezone.utc)
def edition(code="IDQ20829",phase="UPD",time="2026-12-04T00:00:00Z",aac="QLD_RC170",severity="Minor"):
    return {"product":code,"phase":phase,"kind":"warning","issued":time,"expiry":"2026-12-07T00:00:00Z","titles":["Minor Flood Warning"],"areas":[{"aac":aac,"type":"river-basin","description":"Official scope","phase":phase,"severity":None if phase=="FIN" else severity}]}
class CurrentTests(unittest.TestCase):
    def test_final_only_matching_product_and_old_issue(self):
        a=edition();b=edition("IDQ20831",aac="QLD_RC174")
        first=normalize({},[a,b],{a["product"],b["product"]},{},NOW,[])
        self.assertEqual(len(first["rows"]["Western Downs"]),2)
        final=edition(phase="FIN",time="2026-12-04T01:00:00Z")
        second=normalize(first,[final,b],{a["product"],b["product"]},{},NOW,[])
        self.assertEqual(len(second["rows"]["Western Downs"]),1)
        self.assertEqual(second["rows"]["Western Downs"][0]["product"],b["product"])
        third=normalize(second,[a,b],{a["product"],b["product"]},{},NOW,[])
        self.assertEqual(len(third["rows"]["Western Downs"]),1)
        self.assertEqual(third["coverage"],"partial")
    def test_missing_not_all_clear(self):
        a=edition(); first=normalize({},[a],{a["product"]},{},NOW,[])
        second=normalize(first,[],set(),{},NOW,[])
        self.assertEqual(second["coverage"],"partial")
        self.assertTrue(second["rows"]["Western Downs"][0]["retained"])
        late=normalize(second,[],set(),{},NOW+dt.timedelta(days=4),[])
        self.assertEqual(late["coverage"],"partial")
        self.assertEqual(late["rows"]["Western Downs"],[])
    def test_index_mismatch_partial_and_roster(self):
        a=normalize({},[],set(),{},NOW,["Unmatched Flood Warning"])
        self.assertEqual(a["coverage"],"partial")
        self.assertEqual(len(a["rows"]),78)
if __name__=="__main__":unittest.main()
