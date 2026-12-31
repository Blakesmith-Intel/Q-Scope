// Queensland Department of Resources, Railway stations and sidings, 2024.
// https://services1.arcgis.com/0BLakgVcDpWpuh4i/ArcGIS/rest/services/railway_stations_points/FeatureServer/0
// Coordinates are cartographic station points, not incident locations.
export const RAIL_STATIONS=Object.freeze({
 "brisbane - roma street":[153.019175,-27.465555],
 bundaberg:[152.345236,-24.868215], cairns:[145.770730,-16.925079],
 charleville:[146.244089,-26.406347], longreach:[144.252249,-23.440224],
 "mount isa":[139.484719,-20.726473], rockhampton:[150.512153,-23.390366],
 "townsville - charters towers road":[146.808031,-19.269243],
 croydon:[142.239328,-18.202566], normanton:[141.072204,-17.672764],
 kuranda:[145.638998,-16.818405]
});
// MSQ Port limits, Queensland FoundationData MapServer/26 (Department of Resources 2024).
// Representative interior point of largest published port boundary; not a berth or navigation waypoint.
// Use the actual MSQ dashboard source point in preference; this is a fallback for named port bulletins.
export const PORT_POINTS=Object.freeze({
 "karumba":[140.761489, -17.40162],
 "bundaberg":[152.43335, -24.72225],
 "cape flattery":[145.3076, -14.91515],
 "mourilyan":[146.149796, -17.60102],
 "cooktown":[145.259324, -15.447275],
 "mackay":[149.296316, -21.09824],
 "lucinda":[146.377979, -18.5227],
 "quintell beach":[143.367855, -12.806075],
 "rockhampton":[150.972556, -23.44803],
 "burketown":[139.809163, -17.461215],
 "maryborough":[152.848098, -25.15934],
 "abbot point":[148.272531, -19.949635],
 "brisbane":[153.268921, -27.28792],
 "gladstone":[151.415144, -23.913675],
 "weipa":[141.74311, -12.61416],
 "townsville":[146.88958, -19.18569],
 "cairns":[145.848231, -16.78217],
 "hay point":[149.341645, -21.21572],
 "skardon river":[141.992359, -11.75678],
 "thursday island":[142.210929, -10.576145],
 // Additional named pilotage areas: TMR 2023 AdminBoundariesFramework/MapServer/120.
 "bowen":[148.256382, -20.01986],
 "port douglas":[145.462522, -16.47615],
 "noosa":[153.014842, -26.2726],
 "whitsundays":[148.81324, -20.149025],
 "daintree river":[145.438799, -16.28784],
 "southport":[153.402515, -27.729905],
 // Amrun: MSQ published pilot disembarkation point (passage plan, 2020), representative only.
 "amrun":[141.580167,-12.908333],
});
