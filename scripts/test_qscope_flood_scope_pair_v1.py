import unittest
from validate_qscope_flood_scope_v1 import pair, allocations
class PairTests(unittest.TestCase):
    def fixture(self):
        x={"amoc":{"identifier":"IDQ20829","status":"O","service":"HFW","sub-service":"WFL","product-type":"W","phase":"UPD","issue-time-utc":"2026-12-04T00:05:48Z","expiry-time":"2026-12-07T03:05:48Z"},"sender":"Australian Government Bureau of Meteorology","areas":[{"attributes":{"aac":"QLD_RC170","type":"river-basin","phase":"UPD","description":"Condamine River"}},{"attributes":{"aac":"QLD_RS153","type":"river-site","phase":"UPD"}}]}
        c={"root":"alert","status":"Actual","sent":"2026-12-04T00:05:48Z","info":[{"event":"Riverine Flood","expires":"2026-12-07T03:05:48Z","headline":"Minor Flood Warning for Condamine River","severity":"Minor","areas":[{"geocodes":[["AMOC-AreaCode","QLD_RC170"],["AMOC-AreaCode","QLD_RS153"]]}]}]}
        return x,c
    def test_exact_area_not_parent(self):
        x,c=self.fixture(); e=pair("IDQ20829",x,c)
        self.assertEqual([a["aac"] for a in e["areas"]],["QLD_RC170","QLD_RS153"])
        result=allocations(e,[])
        self.assertIn("Western Downs",result[0]["confirmed"])
        self.assertEqual(result[1]["status"],"unresolved-site")
    def test_scope_conflict(self):
        x,c=self.fixture();c["info"][0]["areas"][0]["geocodes"].pop()
        with self.assertRaises(ValueError):pair("IDQ20829",x,c)
    def test_unknown_not_general(self):
        x,c=self.fixture();c["info"][0]["severity"]="Unknown";c["info"][0]["headline"]="Flood Warning for Condamine River"
        with self.assertRaises(ValueError):pair("IDQ20829",x,c)
    def test_final_even_cap_update(self):
        x,c=self.fixture();x["amoc"]["phase"]="FIN"
        for a in x["areas"]:a["attributes"]["phase"]="FIN"
        c["msgType"]="Update";c["info"][0]["severity"]="Unknown"
        self.assertTrue(all(a["severity"] is None for a in pair("IDQ20829",x,c)["areas"]))
if __name__=="__main__":unittest.main()
