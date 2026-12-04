import unittest
from check_qscope_navigation_preservation_v1 import verify
class NavigationGuardTests(unittest.TestCase):
    def test_moves_and_renaming_allowed(self):
        a='<details id="one"><button id="report" aria-controls="dialog">Old</button><input id="layer" type="checkbox" checked></details>'
        b='<details id="one"></details><details id="two"><input id="layer" type="checkbox" checked><button id="report" aria-controls="dialog">New</button></details>'
        self.assertEqual(verify(a,b)["retainedIds"],3)
    def test_lost_or_changed_access_fails(self):
        a='<button id="report" aria-controls="dialog">Report</button><select id="period"><option value="24">24 hours</option></select><script src="layer.js?v=1"></script>'
        for b in [a.replace('id="report"','id="other"'),a.replace('aria-controls="dialog"','aria-controls="other"'),a.replace('value="24"','value="12"'),a.replace('src="layer.js?v=1"','src="other.js"')]:
            with self.assertRaises(ValueError):verify(a,b)
if __name__=="__main__":unittest.main()
