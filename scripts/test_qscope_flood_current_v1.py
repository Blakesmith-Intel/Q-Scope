import datetime as dt
import unittest
from qscope_flood_current_v1 import normalize, bulletin_details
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
        self.assertTrue(late["rows"]["Western Downs"][0]["retained"])
        final=edition(phase="FIN",time="2026-12-08T00:00:00Z")
        resolved=normalize(late,[final],{a["product"]},{},NOW+dt.timedelta(days=4),[])
        self.assertEqual(resolved["rows"]["Western Downs"],[])
        watch=edition();watch["kind"]="watch"
        first_watch=normalize({},[watch],{watch["product"]},{},NOW,[])
        expired_watch=normalize(first_watch,[],set(),{},NOW+dt.timedelta(days=4),[])
        self.assertEqual(expired_watch["rows"]["Western Downs"],[])
    def test_index_mismatch_partial_and_roster(self):
        a=normalize({},[],set(),{},NOW,["Unmatched Flood Warning"])
        self.assertEqual(a["coverage"],"partial")
        self.assertEqual(len(a["rows"]),78)
    def test_bulletin_detail_same_edition_and_final(self):
        a=edition()
        first=normalize({},[a],{a["product"]},{},NOW,[])
        info={"headline":"Official warning","description":"River forecast","instruction":"Official advice","areas":[{"geocodes":[["AMOC-AreaCode","QLD_RC170"],["AMOC-AreaCode","QLD_RC999"]]}]}
        detail=bulletin_details(a,{"info":[info]})
        self.assertEqual(set(detail["areas"]),{"QLD_RC170"})
        second=normalize(first,[a],{a["product"]},{},NOW,[],{a["product"]:detail})
        self.assertEqual(second["errors"],{})
        self.assertEqual(second["products"][a["product"]]["bulletinDetails"],detail)
        final=edition(phase="FIN",time="2026-12-04T01:00:00Z")
        third=normalize(second,[final],{a["product"]},{},NOW,[],{a["product"]:detail})
        self.assertNotIn("bulletinDetails",third["products"][a["product"]])
        self.assertEqual(third["rows"]["Western Downs"],[])
if __name__=="__main__":unittest.main()
