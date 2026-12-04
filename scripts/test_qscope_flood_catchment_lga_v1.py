import unittest
from shapely.geometry import box
from build_qscope_flood_catchment_lga_v1 import intersect_areas
class Tests(unittest.TestCase):
    def test_multiple_councils_and_touch(self):
        result=intersect_areas(box(0,0,2000,2000),{"A":box(-1000,-1000,1000,3000),"B":box(1000,-1000,3000,3000),"Touch":box(2000,0,3000,1000)})
        self.assertEqual([x["lga"] for x in result],["A","B"])
        self.assertEqual([x["overlapKm2"] for x in result],[2,2])
    def test_sliver_review(self):
        self.assertTrue(intersect_areas(box(0,0,1000,1000),{"A":box(999,999,1001,1001)})[0]["boundaryReview"])
if __name__=="__main__":unittest.main()
