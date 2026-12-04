import unittest
from probe_qscope_flood_warning_sources_v1 import classify,summary,bulletin,reconcile
class Test(unittest.TestCase):
    def test_titles(self):
        for text,expected in [("Initial Minor Flood Warning for X","minor"),("Moderate Flood Warning for X","moderate"),("Major Flood Warning for X","major"),("Flood Watch for X","watch"),("Final Flood Warning for X","lifecycle_review"),("Flood Warning for X","unclassified_review"),("Severe Weather Warning",None)]:
            self.assertEqual(classify(text),expected)
    def test_summary(self):
        r=summary('<h1>Queensland Warnings Summary</h1><a href="/qld/warnings/flood/x.shtml">Minor Flood Warning for X</a><a href="https://example.com/qld/warnings/flood/x.shtml">Major Flood Warning</a>')
        self.assertEqual(len(r["items"]),1)
        self.assertEqual(r["items"][0]["classificationCandidate"],"minor")
        self.assertEqual(r["status"],"review_required")
    def test_fail_closed(self):
        with self.assertRaises(ValueError):summary("<h1>Error</h1>")
    def test_final_removes_only_matching_product(self):
        a={"title":"Final Flood Warning for A","url":"https://www.bom.gov.au/qld/warnings/flood/a.shtml"}
        b={"title":"Minor Flood Warning for B","url":"https://www.bom.gov.au/qld/warnings/flood/b.shtml"}
        old={a["url"]:{**a,"state":"active_candidate"},b["url"]:b}
        e=bulletin(a,"<h1>Final Flood Warning for A</h1><p>No further warnings will be issued for this event.</p>")
        self.assertEqual(e["state"],"final")
        self.assertEqual(reconcile(old,[e]),{b["url"]:b})
        self.assertEqual(reconcile(old,[{"url":a["url"],"state":"unavailable"}]),old)
        self.assertEqual(reconcile(old,[bulletin(a,"<h1>Final Flood Warning for A</h1>")]),old)
        self.assertEqual(reconcile(old,[bulletin(a,"<h1>Final Flood Warning for A</h1>"),{"url":b["url"],"state":"unavailable"}]),old)
    def test_final_watch(self):
        a={"title":"Final Flood Watch for A","url":"https://www.bom.gov.au/qld/warnings/flood/watch.shtml"}
        self.assertEqual(bulletin(a,"<h1>Final Flood Watch for A</h1> This is the final Flood Watch.")["state"],"final")
if __name__=="__main__":unittest.main()
