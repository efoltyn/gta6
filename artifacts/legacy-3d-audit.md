# Legacy 3D Primitive Builder Audit

Scanned 492 JS files in `src/city/` and `src/world/`; found 82 geometry builders.

| Rank | Score | File | Primitives (Box/Cyl) | Lambert | PBR | Tex | ModernKit | Last Git Edit |
|---:|---:|---|---:|---:|---:|---:|---:|---|
| 1 | **598** | `src/city/itemassets.js` | 460 (456/4) | 3 | 0 | 0 | 5 | 2026-11-01 |
| 2 | **254** | `src/world/water_hulls.js` | 220 (216/4) | 4 | 0 | 1 | 6 | 2026-11-01 |
| 3 | **164** | `src/world/southblock.js` | 117 (103/14) | 16 | 0 | 0 | 0 | 2026-10-29 |
| 4 | **144** | `src/city/airport_kit.js` | 186 (123/63) | 55 | 8 | 16 | 1 | 2026-11-22 |
| 5 | **108** | `src/city/airside.js` | 77 (75/2) | 34 | 0 | 0 | 0 | 2026-09-29 |
| 6 | **101** | `src/city/marina.js` | 96 (63/33) | 17 | 3 | 0 | 1 | 2026-11-22 |
| 7 | **97** | `src/world/cellblock.js` | 85 (54/31) | 8 | 0 | 1 | 2 | 2026-11-23 |
| 8 | **90** | `src/city/interior_programs.js` | 75 (71/4) | 9 | 0 | 1 | 1 | 2026-11-22 |
| 9 | **84** | `src/world/prisongrounds.js` | 72 (53/19) | 1 | 0 | 0 | 2 | 2026-09-29 |
| 10 | **84** | `src/world/prisonwings.js` | 83 (54/29) | 7 | 2 | 0 | 1 | 2026-11-22 |
| 11 | **81** | `src/city/storegoods.js` | 63 (63/0) | 4 | 0 | 1 | 0 | 2026-11-22 |
| 12 | **80** | `src/world/fuel_station.js` | 86 (85/1) | 4 | 0 | 3 | 4 | 2026-11-22 |
| 13 | **73** | `src/city/house_yard.js` | 52 (52/0) | 2 | 0 | 0 | 0 | 2026-11-22 |
| 14 | **63** | `src/world/cafeteria.js` | 67 (59/8) | 14 | 2 | 2 | 1 | 2026-10-29 |
| 15 | **62** | `src/world/adminwing.js` | 53 (48/5) | 4 | 0 | 2 | 0 | 2026-11-22 |
| 16 | **59** | `src/world/props.js` | 47 (30/17) | 2 | 0 | 1 | 0 | 2026-09-29 |
| 17 | **58** | `src/world/corridorkit.js` | 46 (42/4) | 4 | 0 | 1 | 0 | 2026-11-22 |
| 18 | **50** | `src/city/fitout_plans.js` | 124 (124/0) | 0 | 0 | 0 | 0 | 2026-11-22 |
| 19 | **49** | `src/city/lowport_harbour.js` | 35 (34/1) | 3 | 0 | 0 | 0 | 2026-11-22 |
| 20 | **48** | `src/world/prisonkit.js` | 104 (73/31) | 4 | 6 | 5 | 4 | 2026-11-22 |
| 21 | **45** | `src/world/gunroom.js` | 44 (37/7) | 17 | 0 | 3 | 0 | 2026-10-31 |
| 22 | **43** | `src/city/presidency.js` | 35 (34/1) | 5 | 0 | 1 | 0 | 2026-11-22 |
| 23 | **39** | `src/world/yardfurniture.js` | 37 (33/4) | 1 | 0 | 1 | 1 | 2026-09-29 |
| 24 | **35** | `src/city/cctv.js` | 25 (6/19) | 1 | 0 | 0 | 0 | 2026-11-02 |
| 25 | **33** | `src/city/buildings.js` | 69 (52/17) | 36 | 4 | 9 | 8 | 2026-11-22 |
| 26 | **31** | `src/city/villagekit.js` | 22 (12/10) | 9 | 0 | 0 | 0 | 2026-11-22 |
| 27 | **29** | `src/city/clothingstore.js` | 78 (77/1) | 0 | 0 | 0 | 1 | 2026-11-22 |
| 28 | **29** | `src/city/island_airport.js` | 21 (14/7) | 9 | 0 | 0 | 0 | 2026-10-22 |
| 29 | **29** | `src/world/lounge.js` | 21 (20/1) | 1 | 0 | 0 | 0 | 2026-10-20 |
| 30 | **24** | `src/world/armorykit.js` | 17 (10/7) | 4 | 0 | 0 | 0 | 2026-10-20 |
