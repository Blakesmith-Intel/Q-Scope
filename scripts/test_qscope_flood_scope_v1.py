import unittest
from probe_qscope_flood_scope_v1 import reconcile, evidence, CODES, QLD_CODES
class ScopeTests(unittest.TestCase):
    def test_roster(self):
        self.assertEqual(len(QLD_CODES),39)
        self.assertTrue({"IDQ20900","IDQ20905","IDN36620"}<=CODES)
    def test_lifecycle(self):
        p="IDQ20829"; q="IDQ20831"; a="QLD_RC170"; b="QLD_RC174"
        def step(s,p,t,phase,areas):return reconcile(s,p,"2026-12-04T"+t+":00Z",phase,areas)
        s=step({},p,"01:00","NEW",{a:"NEW"})
        s=step(s,q,"01:00","NEW",{b:"NEW"})
        s=step(s,p,"02:00","UPD",{a:"UPD",b:"NEW"})
        s=step(s,p,"03:00","UPD",{a:"FIN"})
        self.assertEqual(set(s[p]["areas"]),{b})
        s=step(s,p,"04:00","FIN",{b:"FIN"})
        self.assertFalse(s[p]["areas"])
        self.assertTrue(s[q]["areas"])
        self.assertEqual(step(s,p,"02:00","UPD",{a:"UPD"}),s)
        self.assertEqual(step(s,p,"05:00","NEW",{a:"NEW"})[p]["areas"],{a:"NEW"})
    def test_missing_not_final(self):
        with self.assertRaises(ValueError):reconcile({},"IDQ20900","2026-12-04T01:00:00Z","UPD",{})
        with self.assertRaises(ValueError):reconcile({},"IDQ20900","2026-12-04T01:00:00Z","FIN",{"QLD_FL001":"UPD"})
    def test_namespaced_cap_evidence(self):
        x=evidence(b'<alert xmlns="urn:oasis:names:tc:emergency:cap:1.2"><msgType>Update</msgType><info><severity>Unknown</severity><area><geocode><valueName>AAC</valueName><value>QLD_FL001</value></geocode></area></info></alert>')
        self.assertEqual(x["info"][0]["areas"][0]["geocodes"],[["AAC","QLD_FL001"]])
if __name__=="__main__":unittest.main()
