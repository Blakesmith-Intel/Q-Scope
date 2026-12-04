import unittest
from probe_qscope_flood_warning_sources_v1 import classify,summary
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
if __name__=="__main__":unittest.main()
