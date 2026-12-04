# Old code in the game

Made by `node tools/old-code.mjs` at 3be73746. A line is **old** when the commit that last changed it was by Opus 4.8, Fable 5, Opus 5, Fable 5.1 or plain Claude, or carries no model tag and is dated before 2026-09-27 (the first Opus 5.5 commit). Blank lines are not counted. Mechanical sweeps skipped: 053013b2.

## Totals

| | lines | old | old share |
|---|---:|---:|---:|
| Whole game (src + css, no vendor) | 942,828 | 402,054 | 43% |
| Gang City (what gang-city.html loads) | 752,168 | 341,341 | 45% |

Who last wrote the lines Gang City runs:

| model | lines | share |
|---|---:|---:|
| Opus 5.5 | 355,453 | 47% |
| Fable 5 | 129,766 | 17% |
| Opus 5 | 111,296 | 15% |
| Opus 4.8 | 48,920 | 7% |
| Fable 5.2 | 36,799 | 5% |
| untagged (before) | 35,979 | 5% |
| untagged (after) | 18,575 | 2% |
| Fable 5.1 | 15,166 | 2% |
| Claude | 214 | 0% |

Gang City files: 769. Untouched since the old models (95%+ old): **135** files, 76,719 lines. Mostly old (60-95%): **214** files, 242,341 lines.

## Gang City features that are still old code

Features (files grouped by folder or name prefix) Gang City loads, at least half old, biggest old line count first.

| feature | what it is | files | lines | old | old share | mostly by | last new-model edit |
|---|---|---:|---:|---:|---:|---|---|
| warlord | THE ACTUAL WAR. THE DONOR IS games/battle.html AND THE REUSE IS THE POINT. | 20 | 42,689 | 38,087 | 89% | Opus 5 | 2026-11-22 |
| city/wildlife | THE WILDLIFE + HUNTING ENGINE (RDR2-style). | 20 | 21,395 | 13,878 | 65% | Opus 5.5 | 2026-12-01 |
| world/water* | THE MARINE HULL REGISTRY + the fleet. | 12 | 16,502 | 9,273 | 56% | Opus 5 | 2026-12-01 |
| sim | Stage M, step M6: HYPERINFLATION (final money step). | 13 | 8,087 | 8,014 | 99% | Fable 5 | 2026-12-01 |
| city/buildings* | every lot becomes a REAL, walkable place or an ABANDONED gang-run derelict. | 2 | 12,073 | 6,602 | 55% | Opus 5.5 | 2026-12-01 |
| city/peds | the city's people, driven by ONE personality spectrum: | 1 | 8,510 | 5,870 | 69% | Fable 5 | 2026-12-01 |
| city/biome* | THE SNOWY MOUNTAIN RANGE biome. | 4 | 7,569 | 5,516 | 73% | Fable 5 | 2026-12-01 |
| city/vehicles | REAL traffic + the cars you steal, drive, garage and sell. | 1 | 8,978 | 5,451 | 61% | Opus 5.5 | 2026-12-01 |
| systems/predator* | THE PREDATOR BLOCK. ONE shared answer to "something is hunting you, and then it takes you." WHY THIS FILE EXIS | 2 | 5,606 | 4,119 | 73% | Opus 5 | 2026-11-22 |
| city/cockpit* | THE COCKPIT GRAMMAR. One vocabulary of eight parts that every airframe in the game dresses differently, plus — | 4 | 4,292 | 3,955 | 92% | Opus 5 | 2026-11-22 |
| net | S5 (BUILD-PLAN.md Stage S): | 9 | 3,903 | 3,827 | 98% | untagged (before) | 2026-12-01 |
| systems/fpsmode | FIRST-PERSON MODE. The armory now unlocks a compact shooter loadout instead of one flat debug pistol: | 1 | 6,270 | 3,812 | 61% | Opus 5.5 | 2026-12-01 |
| city/arena* | IRONJAW ARENA: a real, walk-in fight complex. | 2 | 4,163 | 3,712 | 89% | Opus 5 | 2026-12-01 |
| city/campaign* | THE CONTRACT: canonical hitman campaign. | 2 | 3,809 | 3,260 | 86% | Fable 5 | 2026-11-22 |
| city/gangs | the factions that own the ABANDONED blocks. | 1 | 3,421 | 3,231 | 94% | Fable 5 | 2026-12-01 |
| city/police | the POLICE, now a real force that polices the whole city, not just you. | 1 | 4,055 | 2,994 | 74% | Opus 5.5 | 2026-12-01 |
| city/island* | THE AIRPORT ISLAND (archipelago landmass). | 3 | 4,900 | 2,966 | 61% | Opus 5.5 | 2026-12-01 |
| entities/ai | the "give NPCs life" brain. | 1 | 4,991 | 2,845 | 57% | Opus 5.5 | 2026-11-25 |
| systems/fullmap | shared full-screen navigation map. | 1 | 3,561 | 2,703 | 76% | Opus 5 | 2026-12-01 |
| city/aircraft* | police AIR support. The police searchlight chopper (3+ stars) lives in police.js. | 2 | 3,530 | 2,678 | 76% | Opus 5 | 2026-11-01 |
| city/yachts | THE SUPERYACHT CLASS + THE SMALL-CRAFT FLEET OWNER (2026-07-29, verbatim): | 1 | 2,693 | 2,486 | 92% | Opus 5 | 2026-12-01 |
| systems/touch* | iPad / phone controls (TOUCH_V2). | 3 | 3,354 | 2,451 | 73% | Fable 5 | 2026-11-22 |
| city/marine* | THE SEA EATS ITSELF. FOUR OWNER ASKS, ONE BLOCK: | 2 | 2,927 | 2,303 | 79% | Opus 5 | 2026-12-01 |
| city/strategic | STRATEGIC WEAPONS (part 2): | 1 | 3,214 | 2,303 | 72% | Fable 5 | 2026-10-28 |
| city/piracy | A PERSON IS WORTH SOMETHING TO SOMEBODY. | 1 | 2,354 | 2,262 | 96% | Opus 5 | 2026-10-22 |
| world/terrain* | SOLID MOUNTAINS + EROSION V3. | 2 | 2,460 | 2,246 | 91% | Fable 5 | 2026-12-01 |
| city/outfits | THE WARDROBE: clothing stops being random color noise and becomes IDENTITY, STATUS and DISGUISE. | 1 | 3,037 | 2,244 | 74% | Opus 5.5 | 2026-12-01 |
| city/aigoals | PURPOSE for the crowd (a real utility-AI need layer) The ped brain (city/peds.js) WANDERS and REACTS, but on i | 1 | 2,283 | 2,217 | 97% | Opus 4.8 | 2026-10-14 |
| systems/physics | player movement, gravity, and circle-vs-box collision resolution against the world colliders. | 1 | 3,339 | 2,162 | 65% | Opus 5.5 | 2026-11-24 |
| city/presidency | THE PRESIDENT MODE: one spine over organs that already exist. | 1 | 3,517 | 2,153 | 61% | Opus 5.5 | 2026-11-22 |
| world/cellblock | THE CELL WING. Not set dressing: | 1 | 3,459 | 2,143 | 62% | Opus 5.5 | 2026-12-01 |
| city/continent | THE LAND. One country, built to the WORLD PLAN. | 1 | 3,769 | 2,043 | 54% | Opus 5.5 | 2026-12-01 |
| systems/impactbus | THE ORDNANCE BUS. OWNER DOCTRINE (CLAUDE.md, THE BLOCK LAW): | 1 | 2,106 | 1,953 | 93% | Opus 5 | 2026-10-11 |
| systems/camera | third-person follow camera. | 1 | 2,372 | 1,911 | 81% | Fable 5 | 2026-12-01 |
| city/playeraircraft | THE AIRPOWER YOU FLY YOURSELF. | 1 | 2,715 | 1,909 | 70% | Fable 5 | 2026-12-01 |
| city/roadrules | WHAT ROAD AM I ON, WHAT IS IT POSTED AT, AND — IS AMBIENT TRAFFIC ALLOWED ON IT. | 1 | 2,103 | 1,874 | 89% | Opus 5 | 2026-11-22 |
| city/origins | CHARACTER ORIGINS: 3 opening scenes for CITY mode. | 1 | 2,418 | 1,823 | 75% | Fable 5 | 2026-10-22 |
| city/creature_combat | shared animal-combat system (CBZ) ---------------------------------------------------------------------------- | 1 | 1,783 | 1,702 | 95% | Opus 5 | 2026-12-01 |
| city/candidacy | RUNNING FOR OFFICE. The producer city/elections.js named in its own comments and nobody ever wrote. | 1 | 1,700 | 1,698 | 100% | Opus 5 | 2026-09-29 |
| city/bank | MERIDIAN TRUST: the walk-in branch + the LOAN ENGINE. | 1 | 2,815 | 1,690 | 60% | Fable 5 | 2026-11-22 |
| city/contracts | THE JOB BOARD. What your outfit actually asks you to do. | 1 | 1,629 | 1,624 | 100% | Opus 5 | 2026-09-29 |
| systems/combat* | HOW WELL A PERSON FIGHTS. | 2 | 2,242 | 1,621 | 72% | Fable 5 | 2026-11-25 |
| src/config | CELL BLOCK Z — config.js Global namespace + all tunable constants in one place. | 1 | 1,912 | 1,550 | 81% | Fable 5 | 2026-12-01 |
| city/captain | THE CAPTAIN: a boat, a crew, and the sea as a career. | 1 | 1,600 | 1,543 | 96% | Fable 5 | 2026-11-22 |
| city/occupy | THE OCCUPIED-STRUCTURE BLOCK. | 1 | 1,635 | 1,503 | 92% | Opus 5 | 2026-11-22 |
| city/economy | money, items, the city inventory, the buy/sell layer, and the REALISTIC market: | 1 | 1,612 | 1,500 | 93% | Opus 4.8 | 2026-12-01 |
| city/itemicons | WHAT A THING IN YOUR BAG *IS*. | 1 | 1,755 | 1,483 | 85% | Fable 5 | 2026-12-01 |
| city/structural | THE BUILDING STRUCTURAL LEDGER. | 1 | 1,798 | 1,458 | 81% | Opus 5 | 2026-10-29 |
| systems/audio | local recorded-sample audio for every mode. | 1 | 1,892 | 1,449 | 77% | untagged (before) | 2026-12-01 |
| city/boarding | A DOOR IS A DOOR, AND A PASSENGER IS A PERSON. | 1 | 2,197 | 1,434 | 65% | Fable 5 | 2026-12-01 |
| city/power | THE PROTECTION LAYER. | 1 | 1,495 | 1,424 | 95% | Opus 5 | 2026-11-22 |
| city/social | relationships, family, and hostages. | 1 | 1,517 | 1,380 | 91% | untagged (before) | 2026-10-22 |
| city/marina | THE MARINA + THE BERTH BLOCK (WP-3) OWNER WANT ---------- "I want water to be real, BOATS TO BE LEGIT, YACHTS  | 1 | 1,916 | 1,368 | 71% | Opus 5 | 2026-12-01 |
| systems/economy | cigarettes (the currency), an inventory of contraband items, and the four social actions every actor shares: | 1 | 1,641 | 1,347 | 82% | Fable 5 | 2026-12-01 |
| city/interact | every street verb, registered into the ONE interaction registry (city/interactions.js · CBZ.interactions). | 1 | 1,586 | 1,339 | 84% | Fable 5 | 2026-11-23 |
| city/racket | THE STORE RACKET: rob it or run it. | 1 | 1,370 | 1,324 | 97% | Fable 5 | 2026-11-22 |
| city/factions | THE ROLE LAYER. Who the player IS, and who pays them. | 1 | 1,297 | 1,294 | 100% | Opus 5 | 2026-09-29 |
| city/shops | WHAT A COUNTER IS: the one way goods change hands, what you can ask the person behind it, and the cash a shop  | 1 | 1,654 | 1,277 | 77% | Opus 5 | 2026-11-22 |
| city/swim | BEING IN THE WATER (the WATER V2 swimmer). | 1 | 1,507 | 1,262 | 84% | Opus 5 | 2026-11-22 |
| systems/weather | Dynamic weather. Rain that comes and goes: | 1 | 1,384 | 1,243 | 90% | Fable 5 | 2026-11-22 |
| city/careers | the many ways to make money. | 1 | 1,363 | 1,187 | 87% | untagged (before) | 2026-11-22 |
| world/groundshaft | THE GROUND OPENS, AND IT IS THE SAME HOLE EVERYWHERE. | 1 | 2,036 | 1,180 | 58% | Opus 5.5 | 2026-11-22 |
| core/sky | THE SKY AND THE EDGE OF THE WORLD. | 1 | 1,296 | 1,156 | 89% | untagged (before) | 2026-12-01 |
| city/statecraft | HOLDING OFFICE: the powers of the seat, and the two-way wire to the army. | 1 | 1,218 | 1,126 | 92% | Opus 5 | 2026-10-14 |
| city/crashdeform | REAL crash deformation: | 1 | 1,207 | 1,103 | 91% | untagged (before) | 2026-10-20 |
| city/inventory | THE THINGS YOU DROP, STASH AND CARRY OUT. | 1 | 1,417 | 1,089 | 77% | Fable 5 | 2026-11-22 |
| systems/quadruped_ragdoll | VERLET CORPSE PHYSICS FOR ANIMALS (CBZ) ---------------------------------------------------------------------- | 1 | 1,156 | 1,089 | 94% | Fable 5 | 2026-11-01 |
| city/combat | the city's MELEE + the weapon-acquisition bridge. | 1 | 1,702 | 1,071 | 63% | Opus 5.5 | 2026-12-01 |
| city/civic | THE CIVIC DESK. buildings_civic.js put seven government buildings in the world and furnished them properly: | 1 | 1,107 | 1,065 | 96% | Opus 5 | 2026-11-22 |
| city/civilwar | Stage X, step X6b: CIVIL WAR — the polity literally fractures, and fights itself through P8's own war machiner | 1 | 1,075 | 1,059 | 99% | Fable 5 | 2026-10-08 |
| city/traffic | the ROAD SYSTEM brain: | 1 | 1,546 | 1,041 | 67% | Opus 4.8 | 2026-10-29 |
| city/garrison | A STATIONED JOB IS A JOB THAT REQUIRES YOU TO BE SOMEWHERE. | 1 | 1,127 | 1,031 | 91% | Opus 5 | 2026-11-22 |
| city/kinship | THE PEOPLE YOU CAN SEE BELONG TO EACH OTHER. | 1 | 1,064 | 1,022 | 96% | Fable 5 | 2026-10-22 |
| systems/reactions | Hit reactions. Whenever an actor (guard / warden / npc) loses HP between frames we read it as "they just got h | 1 | 1,180 | 1,010 | 86% | untagged (before) | 2026-12-01 |
| city/level | THE STREET READS YOU: | 1 | 1,020 | 1,004 | 98% | Opus 5 | 2026-10-09 |
| systems/ape_combat | THE APE FIGHTS LIKE AN APE (CBZ) ----------------------------------------------------------------------------  | 1 | 1,031 | 994 | 96% | Opus 5 | 2026-10-11 |
| city/take | TAKE — A TAKE IS A TRANSFER, NOT A ROLL. | 1 | 993 | 993 | 100% | Opus 5 | never |
| city/elections | Stage P, step P4: THE 7-DAY MAYORAL CYCLE (+ governor/president generalizations) — REPLACES officials.js's sil | 1 | 1,057 | 988 | 93% | Fable 5 | 2026-10-08 |
| city/vips | THE PROTECTED CLASS: really-high-level NPCs w/ entourages. | 1 | 1,103 | 975 | 88% | untagged (before) | 2026-11-22 |
| city/modshop | THE MOD GARAGE / WAR-MACHINE WORKSHOP. | 1 | 1,598 | 969 | 61% | Opus 4.8 | 2026-11-22 |
| world/roombuild | the ROOM helper. Two layers: | 1 | 962 | 958 | 100% | Opus 5 | 2026-09-29 |
| world/mountain_detail | THE GEOLOGY KIT (one shared erosion / strata / snow-cover language for every real surface in the world). | 1 | 1,058 | 946 | 89% | Opus 5 | 2026-11-22 |
| city/migration | Stage P, step P9: MIGRATION — policy per country, individual migration evaluation, brain drain/refugee flows,  | 1 | 936 | 936 | 100% | Fable 5 | never |
| city/vehicle_hold | THE WALK-IN HOLD: a ROOM inside a vehicle. | 1 | 935 | 932 | 100% | Fable 5 | 2026-09-29 |
| city/bunkers | HARDENED BUNKERS (the strategic-weapons layer, part 1). | 1 | 1,831 | 927 | 51% | Opus 5.5 | 2026-12-01 |
| city/turf | the GANG TAKEOVER meta (the POINT of Gang City). | 1 | 966 | 924 | 96% | untagged (before) | 2026-11-22 |
| world/detail_kit | THE WORLD-DRESSING TOOLKIT (layer 1 of 5). | 1 | 1,066 | 911 | 85% | Opus 5 | 2026-12-01 |
| city/aircraftimpact | THE PLANE-INTO-BUILDING CATASTROPHE. | 1 | 1,456 | 910 | 63% | Opus 5 | 2026-10-22 |
| city/tsunami | THE SEA COMES ASHORE, IN THE REAL WORLD. | 1 | 942 | 910 | 97% | Fable 5 | 2026-11-22 |
| systems/lightningfx | a lightning strike that looks like LIGHTNING. | 1 | 925 | 908 | 98% | Opus 5 | 2026-11-21 |
| city/loyalty | HIRE, ARM, and EARN the LOYALTY of your crew. | 1 | 905 | 898 | 99% | Opus 5 | 2026-09-29 |
| world/wildnature | WILD NATURE SCATTER (the lush backdrop). | 1 | 1,680 | 891 | 53% | Opus 5.5 | 2026-12-01 |
| city/officials | Stage P, step P2: MAYOR ROSA VALE AS A REAL, SCHEDULED, GUARDED, ASSASSINABLE NPC + THE SUCCESSION MACHINE. | 1 | 934 | 870 | 93% | Fable 5 | 2026-11-22 |
| city/militia | Stage P, step P7: MILITIA — the escalation rung of the ONE PROTECTOR SYSTEM (city/protection.js, P5). | 1 | 871 | 869 | 100% | Fable 5 | 2026-09-29 |
| city/demolition | PERSISTENT BUILDING DESTRUCTION. | 1 | 1,159 | 857 | 74% | Fable 5 | 2026-10-31 |
| city/insurance | INSURANCE. A real trade, a real ladder, a real office whose desks have people at them in the day and nobody in | 1 | 865 | 855 | 99% | Opus 5 | 2026-10-09 |
| city/childhood | GROWING UP. The half of the family sim that was missing: | 1 | 857 | 846 | 99% | Opus 5 | 2026-09-30 |
| city/zillow | the city-wide property + business MARKET (the ledger). | 1 | 1,129 | 842 | 75% | Opus 4.8 | 2026-12-01 |
| city/gigs | the PLAYER GIG ENGINE. | 1 | 846 | 834 | 99% | Opus 4.8 | 2026-09-29 |
| city/airside | THE AIRPORT'S OWN TRAFFIC. | 1 | 1,370 | 823 | 60% | Opus 5 | 2026-12-01 |
| city/cashstore | CASH_STORE_V1: THE PLACE THE MONEY BECOMES YOURS. | 1 | 893 | 821 | 92% | Fable 5 | 2026-11-22 |
| core/mission | THE MISSION BLOCK: one objective primitive for the whole game. | 1 | 825 | 820 | 99% | Opus 5 | 2026-12-01 |
| world/gunroom | THE GUN ROOM. The locked armory with physical weapon-rack slots, and the spine of the whole escape game. | 1 | 1,428 | 817 | 57% | Opus 5.5 | 2026-12-01 |
| city/regimes | Stage P, step P6: THE REGIME STATE MACHINE + first effects (fascist curfew, communist price controls, anarchis | 1 | 819 | 809 | 99% | Fable 5 | 2026-10-22 |
| systems/lockon | MISSILE LOCK-ON. TWO player-facing systems, one file, both flag-gated: | 1 | 812 | 802 | 99% | Fable 5 | 2026-09-28 |
| city/propuse | PROPS WITH PURPOSE: every chair/bench/couch is SITTABLE and every bed is SLEEPABLE (owner order: | 1 | 1,001 | 801 | 80% | Fable 5 | 2026-11-22 |
| city/polwar | Stage P, step P8: STATE/COUNTRY WARS — generalizing the gang-war machinery (city/gangs.js) to whole polities,  | 1 | 982 | 794 | 81% | Fable 5 | 2026-10-11 |
| city/crown | Stage P, step P6b: THE CROWN AS A BLOODLINE. | 1 | 788 | 788 | 100% | Fable 5 | never |
| city/militaryvehicles | STEAL THE HARDWARE: every tank, chopper, jet and truck on the bases is a LIVE, DRIVABLE machine, not a dead pr | 1 | 1,335 | 788 | 59% | Opus 5.5 | 2026-12-01 |
| entities/crowd | bounded real inmates + mathematical society tier. | 1 | 932 | 787 | 84% | Opus 4.8 | 2026-12-01 |
| systems/baseclaim | CBZ.baseClaim: OWNERSHIP (B6, BUILD-PLAN Stage B). | 1 | 783 | 783 | 100% | Fable 5 | never |
| city/bailout | STEPPING OUT OF A FLYING AIRCRAFT. | 1 | 819 | 778 | 95% | Fable 5 | 2026-11-23 |
| systems/navgrid | CBZ.navGrid: ONE WALKABILITY GRID, ONE A*, AND THE FOLLOWER THAT TURNS A GOAL INTO A WALK. | 1 | 1,248 | 775 | 62% | Opus 5 | 2026-12-01 |
| systems/prisontiers | FOUR SECURITY LEVELS OVER ONE COMPOUND. | 1 | 871 | 771 | 89% | Fable 5 | 2026-11-22 |
| world/materials | material factory, box helper, textures. | 1 | 1,315 | 763 | 58% | Opus 5.5 | 2026-12-01 |
| city/waterfield | ONE WATER TRUTH FOR RENDERING + GAMEPLAY. | 1 | 1,092 | 747 | 68% | Fable 5 | 2026-11-22 |
| city/millionaires | THE MONEYED CLASS: make the world richer for a rich player, and give millions of dollars something to DO. | 1 | 769 | 746 | 97% | Opus 4.8 | 2026-11-22 |
| systems/detection | the WANTED / HEAT system. | 1 | 1,154 | 746 | 65% | Opus 4.8 | 2026-11-23 |
| city/gangops | GANGS DO THINGS (C8: the WHY behind held turf). | 1 | 792 | 740 | 93% | Opus 4.8 | 2026-09-29 |
| city/airtraffic | AMBIENT CIVILIAN AIR TRAFFIC. | 1 | 930 | 739 | 79% | Fable 5 | 2026-10-20 |
| city/roleverbs | A ROLE IS A VERB, AND SO IS A THING ON THE STREET. | 1 | 816 | 738 | 90% | Fable 5 | 2026-10-12 |
| systems/platforms_moving | THE MOVING PLATFORM PRIMITIVE WHY THIS EXISTS --------------- `CBZ.platforms` (config.js) is a flat array of W | 1 | 746 | 735 | 99% | Opus 5 | 2026-09-29 |
| city/world | the GTA-style open CITY map. | 1 | 1,109 | 729 | 66% | Opus 5.5 | 2026-12-01 |
| city/boatyard | THE BROKERAGE: buying, owning and anchoring a boat. | 1 | 874 | 723 | 83% | Opus 5 | 2026-11-22 |
| systems/prisonrest | BODIES USE THE FURNITURE. | 1 | 767 | 718 | 94% | Opus 5 | 2026-11-22 |
| city/furniture | THE ONE FURNITURE VOCABULARY (CBZ.furnish). | 1 | 1,316 | 715 | 54% | Opus 5.5 | 2026-11-01 |
| systems/grapple | the survival player's hands, + body physics. | 1 | 1,078 | 706 | 65% | Opus 4.8 | 2026-12-01 |
| css/mobile | on-screen touch controls + responsive HUD (TOUCH_V2 + TOUCH_VERB_PROMPTS + TOUCH_VEHICLE + TOUCH_HUD_TIDY). | 1 | 825 | 705 | 85% | Opus 5 | 2026-11-22 |
| city/ragdoll | verlet point-and-stick corpse physics. | 1 | 1,390 | 704 | 51% | Opus 5.5 | 2026-11-10 |
| city/family | HOUSES THAT MATTER: pools + the people in them. | 1 | 722 | 694 | 96% | Fable 5 | 2026-09-29 |
| core/packages | GAME PACKAGES: the city as a game engine. | 1 | 768 | 668 | 87% | Fable 5 | 2026-12-01 |
| entities/npclife | reusable NPC profiles, placement and attachment. | 1 | 726 | 667 | 92% | untagged (before) | 2026-11-22 |
| city/scenedirector | THE SCENE DIRECTOR (SCENE-1) OWNER WANT / WHY ---------------- A city should AMBUSH you with life: | 1 | 692 | 661 | 96% | Opus 4.8 | 2026-09-29 |
| city/worldmap | THE ARCHIPELAGO REGISTRY. | 1 | 1,103 | 660 | 60% | Opus 5.5 | 2026-12-01 |
| css/campaign | diegetic campaign handset + character dialogue. | 1 | 768 | 646 | 84% | Fable 5 | 2026-11-22 |
| systems/childsafe | CHILDREN ARE NOT TARGETS. | 1 | 653 | 645 | 99% | Opus 5 | 2026-10-09 |
| city/death | cinematic WASTED deaths + hospital respawn, and the BUSTED → jail fade. | 1 | 933 | 644 | 69% | Opus 5.5 | 2026-10-13 |
| city/mode | the CITY (GTA-style) game mode. | 1 | 953 | 641 | 67% | Opus 5.5 | 2026-12-01 |
| world/textures* | THE PROCEDURAL SURFACE LIBRARY. | 2 | 1,217 | 640 | 53% | Opus 5 | 2026-12-01 |
| world/carfx | vehicle-only PBR materials + a cheap fake-reflection environment map. | 1 | 1,119 | 636 | 57% | Opus 5.5 | 2026-12-01 |
| systems/state | screen/state machine, reset, win, and the button wiring for title / pause / win screens. | 1 | 848 | 628 | 74% | Opus 5 | 2026-12-01 |
| city/expansion | the life-game island district. | 1 | 982 | 614 | 63% | Opus 5.5 | 2026-12-01 |
| city/propertyvault | A VAULT YOU BOUGHT, ON LAND YOU BOUGHT. | 1 | 658 | 613 | 93% | Fable 5.1 | 2026-11-01 |
| city/morgue | WHAT A DEATH LEAVES BEHIND, and who comes for it. | 1 | 621 | 612 | 99% | Fable 5 | 2026-10-22 |
| city/squadai | SMART, TEAM-BASED NPC COMBAT (layered, never owns a ped). | 1 | 607 | 606 | 100% | Opus 4.8 | 2026-09-27 |
| systems/prisonfriends | FRIENDSHIP IS OFFERED, NOT BROWSED. | 1 | 667 | 604 | 91% | Fable 5 | 2026-11-22 |
| systems/prisondrops | WHAT A DEAD MAN LEAVES ON THE FLOOR. | 1 | 783 | 602 | 77% | Fable 5 | 2026-11-23 |
| world/hull_loft | CBZ.hullLoft: A HULL IS A LOFTED SURFACE. | 1 | 597 | 597 | 100% | Fable 5.1 | never |
| core/renderer | WebGL renderer, mounted into #game. | 1 | 755 | 590 | 78% | Opus 5 | 2026-12-01 |
| city/seacrew | THE SHIP'S COMPANY OWNER: | 1 | 586 | 586 | 100% | Opus 5 | never |
| systems/holsterprops | every gun VISIBLE on the player's body. | 1 | 796 | 583 | 73% | Fable 5 | 2026-11-22 |
| city/cinematics | authored cinematic scenes with a scripted camera. | 1 | 726 | 579 | 80% | Fable 5 | 2026-11-22 |
| css/hud | in-game heads-up display ============================================================ | 1 | 784 | 568 | 72% | Opus 5.5 | 2026-11-21 |
| city/approval | Stage P, step P3: THE APPROVAL EQUATION (the Shift+P politics panel described below was removed 2026-09-27; | 1 | 598 | 567 | 95% | Fable 5 | 2026-10-12 |
| city/citynav | CBZ.cityNav: the SHARED navigation brain. | 1 | 623 | 566 | 91% | Opus 4.8 | 2026-10-22 |
| systems/airline | AEROPLANES THAT ACTUALLY GO SOMEWHERE. | 1 | 1,044 | 554 | 53% | Opus 5 | 2026-10-22 |
| systems/pieces | the ENABLING ENGINE for player building (F4, MASTER-PLAN Part IV.1). | 1 | 591 | 551 | 93% | Fable 5 | 2026-09-29 |
| city/housing | THE HOUSING MARKET (the WHY behind every job). | 1 | 557 | 546 | 98% | Opus 4.8 | 2026-10-14 |
| city/tells | THE BODY LANGUAGE OF NUMBERS THAT ALREADY EXIST. | 1 | 542 | 542 | 100% | Fable 5 | never |
| city/armor | HUMAN BODY ARMOR: the prop IS the stat. | 1 | 738 | 536 | 73% | Opus 4.8 | 2026-10-11 |
| city/schedule | DAILY TIMETABLES + the OFFLINE LEDGER (the LoD of the online). | 1 | 531 | 516 | 97% | untagged (before) | 2026-09-29 |
| entities/npc | non-guard actors: inmates that wander the prison. | 1 | 760 | 516 | 68% | Opus 4.8 | 2026-12-01 |
| systems/modecaps | THE MODE CAPABILITY BUS. | 1 | 544 | 510 | 94% | Opus 5 | 2026-10-13 |
| city/polity | Stage P, step P1: THE JURISDICTION REGISTRY (country → state → city) + the WORLD-DAY counter. | 1 | 544 | 507 | 93% | Fable 5 | 2026-10-12 |
| city/officejobs | the OFFICE-JOBS spine + the WHY that makes a working office matter. | 1 | 517 | 506 | 98% | Opus 4.8 | 2026-09-27 |
| city/armored | AGENT BRINKS: the ARMORED CASH TRUCK heist target. | 1 | 750 | 498 | 66% | Opus 4.8 | 2026-11-01 |
| city/worldstate | persistent city truth + event bus. | 1 | 663 | 497 | 75% | Opus 4.8 | 2026-12-01 |
| systems/intimidate | CBZ.intimidate "Logic in the NPCs": | 1 | 599 | 495 | 83% | Opus 5 | 2026-11-22 |
| city/dialogue | THE TWO-CHOICE LAW. Every conversation is a line and exactly two answers. | 1 | 563 | 490 | 87% | Fable 5 | 2026-10-11 |
| city/relations | Stage X, step X6: THE AFFINITY MATRIX. | 1 | 490 | 488 | 100% | Fable 5 | 2026-10-22 |
| systems/building | CBZ.building: the WOOD-TIER PIECE CATALOG + CBZ.building.place() (B1, MASTER-PLAN Part IV.2). | 1 | 863 | 481 | 56% | Fable 5 | 2026-12-01 |
| city/regionlife | STREAMING AMBIENT LIFE for the new archipelago. | 1 | 565 | 480 | 85% | Opus 4.8 | 2026-10-09 |
| systems/hunger | Stage X, step X2: HUNGER, everywhere. | 1 | 483 | 478 | 99% | Fable 5 | 2026-10-08 |
| city/companies | NPC COMPANIES + a living real-estate market, now with a REAL, KILLABLE owner behind every firm. | 1 | 484 | 477 | 99% | untagged (before) | 2026-11-22 |
| world/utility_lines | POWER POLES + REAL CATENARY WIRES (layer 2 of 5). | 1 | 647 | 471 | 73% | Opus 5 | 2026-10-31 |
| city/fishing | SOMEBODY FISHES HERE, AND SO CAN YOU. | 1 | 475 | 470 | 99% | Opus 5 | 2026-11-22 |
| city/fortresponse | A BASE THAT ANSWERS FOR ITSELF. | 1 | 541 | 466 | 86% | Opus 5 | 2026-10-11 |
| city/club | THE VELVET CLUB: the city's status apex. | 1 | 812 | 461 | 57% | Fable 5 | 2026-10-22 |
| city/passengerseat | SLIDE ACROSS, AND GO OUT THE DOOR. | 1 | 612 | 450 | 74% | Opus 5 | 2026-09-28 |
| systems/runstats | A RUN IS A RECORD YOU CAN BEAT OWNER: | 1 | 448 | 444 | 99% | Fable 5 | 2026-09-28 |
| core/gfx | THE RENDER-REALISM LAYER. | 1 | 564 | 439 | 78% | Opus 5 | 2026-12-01 |
| systems/reality | fast static-world geometry invariants A visible prop is not "grounded" because its y looks plausible. | 1 | 433 | 433 | 100% | untagged (before) | never |
| city/settlements | SETTLEMENT COMPOSITION + VARIETY (owner: | 1 | 447 | 431 | 96% | Opus 4.8 | 2026-11-22 |
| world/treeaudit | THE TREE CONNECTION LAW (registry + audit) + THE ONE TREE GRAMMAR (geometry factory, §2). | 1 | 430 | 430 | 100% | Fable 5 | never |
| city/placement | THE OCCUPANCY / ANTI-OVERLAP LAYER (CBZ.placement). | 1 | 582 | 424 | 73% | Opus 4.8 | 2026-12-01 |
| city/countries | Stage X, step X3: COUNTRY REGISTRY V2. | 1 | 498 | 423 | 85% | Fable 5 | 2026-11-22 |
| city/construction | the retired player lot-kit that used to open this file is gone (it early-returned; | 1 | 465 | 419 | 90% | Fable 5 | 2026-12-01 |
| city/view | the CITY view controller. | 1 | 457 | 419 | 92% | Fable 5 | 2026-11-22 |
| city/familytree | THE FAMILY TREE: persistent kinship edges that SURVIVE DEATH. | 1 | 426 | 418 | 98% | Fable 5 | 2026-09-29 |
| core/quality | adaptive quality ("smoothmaxx"). | 1 | 612 | 418 | 68% | Opus 4.8 | 2026-12-01 |
| city/giglife | THE VISIBLE GIG ECONOMY (couriers & cabs that DRIVE). | 1 | 428 | 415 | 97% | Opus 4.8 | 2026-09-29 |
| core/profile | query-gated city performance benchmark. | 1 | 414 | 413 | 100% | Fable 5 | 2026-10-09 |
| systems/prisonshanks | the blades the wing was already carrying. | 1 | 436 | 413 | 95% | Opus 5 | 2026-09-27 |
| city/assets | THE PREFAB CATALOG (CBZ.assets). | 1 | 405 | 405 | 100% | Opus 4.8 | never |
| systems/blizzard | THE BLIZZARD CORE (CBZ.blizzard). | 1 | 418 | 405 | 97% | Opus 5 | 2026-10-15 |
| world/rockscliffs | PROCEDURAL FRACTURED ROCKS + SLOPE-AWARE SCATTER. | 1 | 480 | 404 | 84% | untagged (before) | 2026-10-31 |
| city/approach | THE APPROACH BLOCK (how you get IN and OUT of a property) OWNER WANT (2026-08-15) ----------------------- "ing | 1 | 489 | 402 | 82% | Opus 5 | 2026-10-20 |
| systems/bootprogress | THE LOADING METER THAT KEEPS MOVING WHILE THE MAIN THREAD IS DEAD. | 1 | 408 | 402 | 99% | Opus 5 | 2026-09-29 |
| systems/rest | GIVE A BODY A PLACE, SEND IT THERE, PUT IT IN THE POSE. | 1 | 405 | 402 | 99% | Opus 5 | 2026-09-27 |
| city/pelts | THE PELT IS WORN, AND THE HOOD IS THE ANIMAL'S OWN HEAD. | 1 | 496 | 400 | 81% | Fable 5 | 2026-11-01 |
| systems/lockdown | FACILITY LOCKDOWN. THE WARDEN ORDERS IT (systems/prisonwarden.js): | 1 | 482 | 400 | 83% | Fable 5 | 2026-11-23 |
| city/interiorlight | INTERIOR READABILITY behind glass. | 1 | 743 | 392 | 53% | Opus 5.5 | 2026-10-14 |
| city/citystaff | THE PEOPLE WHO WORK AT A PLACE (CBZ.cityStaffPost: | 1 | 494 | 390 | 79% | Opus 5 | 2026-11-22 |
| city/bling | VISIBLE wealth: the street-read made physical. | 1 | 586 | 384 | 66% | Fable 5 | 2026-10-22 |
| systems/bite_angles | EVERY BITE IS A GEOMETRIC CONTEST. | 1 | 379 | 379 | 100% | Fable 5 | never |
| entities/ambientstate | compact ambient population store. | 1 | 380 | 377 | 99% | Opus 4.8 | 2026-11-23 |
| city/medics | THE STRIPE-SHIRT GUYS. | 1 | 454 | 376 | 83% | Fable 5 | 2026-10-22 |
| city/companions | tamed-animal companion defense (trait-derived dispositions) -------------------------------------------------- | 1 | 374 | 374 | 100% | Opus 4.8 | never |
| city/explosives | REMOTE C4: plant a charge on the ground, a wall, or A CAR (it sticks and rides!), then detonate everything at  | 1 | 458 | 374 | 82% | Opus 5 | 2026-09-29 |
| systems/prisonnight | WHAT THE DARK IS WORTH. | 1 | 701 | 374 | 53% | Opus 5.5 | 2026-12-01 |
| city/cctv | THE CCTV LAYER (flag CCTV_V1, default true). | 1 | 675 | 372 | 55% | Fable 5 | 2026-11-02 |
| city/hud | the CITY heads-up display, after the 2026-09-27 HUD PURGE. | 1 | 693 | 366 | 53% | Opus 5.5 | 2026-11-22 |
| systems/controls | THE ONE PLACE THE GAME TELLS YOU HOW TO PLAY IT. | 1 | 451 | 364 | 81% | Opus 5 | 2026-11-22 |
| systems/digsite | GROUND YOU CAN TAKE AWAY A BUCKET AT A TIME. | 1 | 358 | 358 | 100% | Opus 5 | never |
| systems/fixtures | A LIGHT IS A RECORD, AND DARKNESS IS A FACT. | 1 | 461 | 356 | 77% | Opus 5 | 2026-12-01 |
| core/losgrid | broadphase for raycasts against CBZ.losBlockers. | 1 | 512 | 352 | 69% | Fable 5 | 2026-11-22 |
| systems/trauma | BLOOD IS EARNED. (natural-disaster mode) THE REPORT (owner, filmed on the disaster island): | 1 | 396 | 352 | 89% | Opus 5 | 2026-11-25 |
| world/prisongrounds | THE RING GETS A PROGRAMME. | 1 | 637 | 346 | 54% | Fable 5.1 | 2026-12-01 |
| systems/aitactics | SHARED COP-GRADE TACTICAL PRIMITIVES. | 1 | 374 | 345 | 92% | untagged (before) | 2026-09-27 |
| city/officialdom | DEALING WITH OFFICIALS. | 1 | 355 | 338 | 95% | Opus 5 | 2026-09-29 |
| city/cityevents | the CITY EVENT BUS + per-ped PANIC that makes the crowd flee like PEOPLE, not robots. | 1 | 342 | 334 | 98% | Opus 4.8 | 2026-12-01 |
| systems/resources | B7: HARVEST NODES (CITY ONLY). | 1 | 424 | 333 | 79% | Fable 5 | 2026-09-30 |
| world/world_grime | WEAR, PAINT AND PUDDLES (layer 4 of 5). | 1 | 325 | 325 | 100% | Opus 5 | never |
| city/births | W11: BIRTHS, without growing the finite population. | 1 | 325 | 323 | 99% | Fable 5 | 2026-09-29 |
| city/killfeed | central DEATH event bus + a Fortnite-style kill feed. | 1 | 351 | 318 | 91% | Fable 5 | 2026-10-09 |
| city/villagekit | Stage X, step X5: THE VILLAGE HUT/SHACK KIT. | 1 | 553 | 302 | 55% | Fable 5 | 2026-11-22 |
| city/checkpoints | POLICE CHECKPOINTS ON THE HIGHWAY SHOULDER. | 1 | 299 | 299 | 100% | Opus 5 | never |
| systems/taserfx | one visual language for every taser hit. | 1 | 368 | 292 | 79% | untagged (before) | 2026-10-31 |
| city/inheritance | W9: DEATH TRANSFERS WEALTH. | 1 | 290 | 290 | 100% | Fable 5 | never |
| world/roofs | THE PRISON GETS A LID. | 1 | 364 | 289 | 79% | Fable 5 | 2026-09-29 |
| city/snowboard | Mount Mercy snowboard controller. | 1 | 297 | 288 | 97% | Fable 5 | 2026-12-01 |
| systems/airports | AN AIRPORT IS A RECORD, NOT A PLACE. | 1 | 287 | 287 | 100% | Opus 5 | never |
| city/escalators | MOVING ESCALATORS for big PUBLIC interiors. | 1 | 457 | 276 | 60% | Opus 4.8 | 2026-12-01 |
| world/forestlook | WHAT A FOREST LOOKS LIKE, IN ONE PLACE. | 1 | 365 | 272 | 75% | Fable 5 | 2026-09-29 |
| systems/solidground | THE GROUND IS A SOLID, AND ITS STATE IS BASE FIELD MINUS CARVINGS. | 1 | 273 | 270 | 99% | Opus 5 | 2026-09-29 |
| city/river | THE RIVERS. Authored courses, carved as real water. | 1 | 461 | 269 | 58% | Opus 5 | 2026-11-22 |
| systems/fx | shared disaster VFX toolkit (SURVIVAL mode). | 1 | 390 | 266 | 68% | Opus 4.8 | 2026-11-02 |
| systems/skidmarks | pooled per-wheel skid-mark RIBBON TRAILS. | 1 | 259 | 259 | 100% | untagged (before) | never |
| world/corridors | THE CORRIDORS. A prison is a building you walk through, not a yard you cross. | 1 | 460 | 257 | 56% | Fable 5.1 | 2026-12-01 |
| city/keys | A KEY IS A THING SOMEBODY IS CARRYING. | 1 | 265 | 255 | 96% | Fable 5.1 | 2026-11-22 |
| city/adboard | the OUTDOOR-AD MARKET: | 1 | 261 | 251 | 96% | untagged (before) | 2026-12-01 |
| city/drinking | DRUNKENNESS: bars sell more than a heal now. | 1 | 288 | 249 | 86% | Fable 5 | 2026-10-22 |
| city/carcluster | THE INSTRUMENT CLUSTER. | 1 | 271 | 248 | 92% | Opus 5 | 2026-12-01 |
| city/mugshot | A PICTURE OF THE PERSON. | 1 | 265 | 246 | 93% | Opus 5 | 2026-09-29 |
| city/aircraftphysics | SHARED flight-model core for every aircraft in the city: | 1 | 448 | 245 | 55% | untagged (before) | 2026-10-09 |
| city/aim_dossier | in-world observation at the crosshair. | 1 | 257 | 243 | 95% | Fable 5 | 2026-11-22 |
| systems/settings | PAUSE / SETTINGS panel: | 1 | 264 | 243 | 92% | untagged (before) | 2026-09-28 |
| city/roofloot | ROOF STASHES: the money the street can't see. | 1 | 339 | 237 | 70% | untagged (before) | 2026-09-29 |
| systems/dayplan | A DAY IS A LIST OF NAMED BLOCKS. | 1 | 249 | 235 | 94% | Opus 5 | 2026-11-22 |
| systems/bunkerspace | A ROOM UNDER AN INTACT STREET. | 1 | 232 | 232 | 100% | Opus 5 | never |
| city/citytemplates | SIX MINI-CITY RECIPES (pure data). | 1 | 263 | 231 | 88% | Opus 4.8 | 2026-09-29 |
| world/alpine_skin | THE MOUNTAIN SURFACE, SHADED PER PIXEL. | 1 | 280 | 229 | 82% | Fable 5.1 | 2026-09-29 |
| core/groundmask | THE GROUND STOPS BEING DRAWN OVER A HOLE, EVERYWHERE, WITHOUT EVER LOOKING FOR IT. | 1 | 354 | 228 | 64% | Opus 5 | 2026-10-20 |
| core/loop | the master frame loop. | 1 | 294 | 227 | 77% | Opus 4.8 | 2026-12-01 |
| systems/difficulty | "Difficulty ramp". The prison gets meaner the longer you stay loose. | 1 | 226 | 226 | 100% | Opus 4.8 | never |
| systems/navigation | shared route planning for every mode. | 1 | 241 | 226 | 94% | Opus 4.8 | 2026-10-22 |
| city/demographics | Stage X, step X4: POPULATION CONFIG PER COUNTRY. | 1 | 221 | 221 | 100% | Fable 5 | never |
| city/camera | CINEMATIC EXTERIOR DEATH CAM. | 1 | 242 | 214 | 88% | untagged (before) | 2026-10-09 |
| systems/reinforcements | "Guard reinforcements". | 1 | 266 | 210 | 79% | Opus 4.8 | 2026-11-23 |
| world/ventilation | THE DUCT RUNS. OWNER: | 1 | 390 | 205 | 53% | Fable 5 | 2026-11-22 |
| systems/gamepad | XBOX CONTROLLER SUPPORT (GTA V / RDR2 scheme). | 1 | 309 | 203 | 66% | Opus 4.8 | 2026-10-28 |
| city/spawnplaces | PLACE-ANCHORED SPAWNING (SPAWN-2) OWNER COMPLAINT / WHY --------------------- A living city's people come OUT  | 1 | 200 | 200 | 100% | Opus 4.8 | never |
| city/localinst | LOCAL_INSTANCING: collapse repeated STATIC props into per-tile InstancedMesh pools (round-3 teardown lever #1) | 1 | 216 | 199 | 92% | Opus 4.8 | 2026-12-01 |
| core/viewscope | HIDE WHOLE BUILDINGS THE CAMERA CANNOT SEE, EXACTLY. | 1 | 316 | 198 | 63% | Fable 5.1 | 2026-10-14 |
| systems/bodymass | HOW MUCH BODY IS THERE, AND WHAT DOES A PUNCH DO TO IT (CBZ) ------------------------------------------------- | 1 | 264 | 195 | 74% | Opus 5 | 2026-10-11 |
| city/fracture | WALL HOLES THAT PERSIST. | 1 | 359 | 192 | 53% | Opus 5.5 | 2026-11-22 |
| world/yard | the outdoor perimeter. | 1 | 221 | 190 | 86% | Fable 5 | 2026-12-01 |
| city/boatwalk | OUT OF THE SEAT, ONTO YOUR OWN DECK. | 1 | 190 | 189 | 99% | Fable 5 | 2026-09-29 |
| entities/security | Rotating Security Cameras THE LENS IS THE ENTIRE READOUT (owner, verbatim): | 1 | 303 | 189 | 62% | Opus 5.5 | 2026-10-20 |
| world/yardfurniture | THE YARD IS A PRISON YARD. | 1 | 336 | 189 | 56% | Fable 5 | 2026-09-29 |
| city/blobshadows | EVERYTHING TOUCHES THE GROUND. | 1 | 188 | 185 | 98% | untagged (before) | 2026-09-27 |
| systems/prisonoutfits | Prison Escape adopts the shared wardrobe. | 1 | 191 | 185 | 97% | untagged (before) | 2026-09-28 |
| systems/craters | ORDNANCE LEAVES THE GROUND CHANGED. | 1 | 199 | 183 | 92% | Opus 5 | 2026-10-20 |
| systems/simulation | bird's-eye mass-simulation console. | 1 | 183 | 183 | 100% | Opus 4.8 | never |
| systems/dustfx | pooled drift/burnout DUST for cars. | 1 | 176 | 176 | 100% | untagged (before) | never |
| city/wallet | THE MONEY-FLOW LEDGER (conservation of cash). | 1 | 172 | 172 | 100% | Opus 4.8 | never |
| core/prio | the frame-order MAP for CBZ.onUpdate/onAlways. | 1 | 172 | 172 | 100% | Fable 5 | never |
| core/daynight | a slow day→dusk→night→dawn cycle. | 1 | 313 | 171 | 55% | Opus 5.5 | 2026-11-22 |
| systems/tunnels | A TUNNEL IS A HOLE LYING DOWN. | 1 | 167 | 167 | 100% | Opus 5 | never |
| core/lightpin | LIGHT BUDGET + PINNED SHADER LIGHT COUNTS. | 1 | 286 | 158 | 55% | Fable 5 | 2026-12-01 |
| systems/structdamage | CBZ.structDamage: the RAID-TOOL DAMAGE MATRIX for player-built pieces (B5, BUILD-PLAN Stage B). | 1 | 176 | 158 | 90% | Fable 5 | 2026-09-27 |
| city/sizeup | FIGHT OR FOLD: NPCs read levels before they commit. | 1 | 150 | 150 | 100% | Fable 5 | never |
| city/hunger | street survival: HUNGER (slow) + TIREDNESS (night). | 1 | 226 | 149 | 66% | Fable 5 | 2026-10-09 |
| city/identity | the PERMANENT-DEATH REGISTRY. | 1 | 159 | 146 | 92% | untagged (before) | 2026-11-22 |
| city/ticketing | BUY A SEAT, WALK OUT TO THE AEROPLANE, FLY. | 1 | 151 | 146 | 97% | Opus 5 | 2026-09-29 |
| systems/glcontext | THE APP CAN BE INTERRUPTED. | 1 | 229 | 145 | 63% | Opus 5 | 2026-10-14 |
| css/interact_touch | the prison interaction surface on TOUCH, and the prison's over-head speech (systems/interact.js, flag PRISON_I | 1 | 173 | 143 | 83% | untagged (before) | 2026-10-20 |
| entities/coins | cigarette-pack pickups (the yard's loose cash). | 1 | 150 | 143 | 95% | Fable 5 | 2026-09-29 |
| systems/proptypes | THE PROP-TYPE REGISTRY. | 1 | 136 | 136 | 100% | Fable 5 | never |
| city/los | shared "is there a clear line of fire from A to B?" Cops (police.js) and armed NPCs (combat.js / peds.js) call | 1 | 185 | 133 | 72% | untagged (before) | 2026-09-28 |
| systems/basesave | B8: SINGLE-PLAYER PERSISTENCE BRIDGE for player building's piece GEOMETRY. | 1 | 130 | 130 | 100% | Fable 5 | never |
| city/read | WHO YOU ARE TO THEM. OWNER (2026-08-11): | 1 | 241 | 129 | 54% | untagged (before) | 2026-10-22 |
| systems/custom_dialogue | customizable street language. | 1 | 127 | 127 | 100% | Fable 5 | never |
| entities/player | the escapee: model + movement state container ============================================================ | 1 | 143 | 124 | 87% | Opus 4.8 | 2026-11-23 |
| city/official_assets | runtime integration for the exact assets from the official Three.js loader examples supplied for this world. | 1 | 163 | 123 | 75% | Fable 5 | 2026-11-02 |
| city/stuntjumps | deterministic world stunt ramps. | 1 | 123 | 118 | 96% | Fable 5 | 2026-11-22 |
| systems/actorcollide | runs AFTER movement each frame: | 1 | 215 | 115 | 53% | Opus 5.5 | 2026-12-01 |
| world/ground | base terrain, grass yard, concrete cell floor PRISON_GROUND_V2 (owner, verbatim: | 1 | 176 | 111 | 63% | Fable 5 | 2026-11-22 |
| systems/markers | what a prison actor DOES about you when you are close, plus the shared cityTargetsPlayer() hostility predicate | 1 | 117 | 110 | 94% | Fable 5.1 | 2026-11-22 |
| systems/fixedstep | THE SIM ADVANCES IN WHOLE TICKS. | 1 | 106 | 103 | 97% | Opus 5 | 2026-12-01 |
| city/security | private guards for high-value businesses. | 1 | 132 | 102 | 77% | Opus 4.8 | 2026-11-22 |
| systems/chunks | CBZ.chunks: a 16m spatial registry for player- placed pieces (F4, MASTER-PLAN Part IV.1). | 1 | 100 | 100 | 100% | Fable 5 | never |
| css/shark_title | SHARK SIM's own front door. | 1 | 154 | 88 | 57% | Fable 5.1 | 2026-09-30 |
| systems/newlife | title-screen NEW LIFE / clear-save action. | 1 | 84 | 83 | 99% | untagged (before) | 2026-10-22 |
| core/seed | THE METHOD BEHIND THE RANDOMNESS. | 1 | 149 | 80 | 54% | Fable 5 | 2026-09-28 |
| city/pednav | THE CITY'S SIDE OF CBZ.navGrid. | 1 | 83 | 79 | 95% | Opus 5 | 2026-11-22 |
| systems/prisonnav | THE PRISON'S SIDE OF CBZ.navGrid. | 1 | 105 | 78 | 74% | Opus 5 | 2026-12-01 |
| core/staticfreeze | stop recomputing matrices for the static city. | 1 | 76 | 76 | 100% | Fable 5 | never |
| city/promotion | the KILL BUS. (It is no longer a rank ladder.) WHAT THIS FILE IS NOW: | 1 | 72 | 72 | 100% | Opus 5 | never |
| systems/casttraits | shared lightweight human traits. | 1 | 97 | 60 | 62% | Opus 4.8 | 2026-09-27 |
| world/exit | where the escape is WON, and what the way out says. | 1 | 72 | 56 | 78% | Fable 5.1 | 2026-09-29 |
| city/story | city/story.js Retired storyline milestone layer. | 1 | 55 | 55 | 100% | Opus 4.8 | never |
| systems/npcgrid | shared rich-NPC neighbourhood index. | 1 | 47 | 47 | 100% | Opus 4.8 | never |
| systems/spatialgrid | CBZ.makeGrid(cell) A reusable uniform spatial hash for O(n) neighbour queries instead of O(n²). | 1 | 72 | 47 | 65% | Opus 4.8 | 2026-09-30 |
| systems/killstreaks | consecutive knockdowns in the prison. | 1 | 63 | 40 | 63% | Opus 4.8 | 2026-09-30 |
| world/razorwire | concertina on every wall top. | 1 | 63 | 39 | 62% | Fable 5.1 | 2026-09-29 |
| systems/compass | a little arrow that points to your current objective (keycard → yard door → exit gate) with distance, so you a | 1 | 38 | 38 | 100% | Opus 4.8 | never |
| src/main | boot. Everything else has already wired itself onto window.CBZ by the time this runs (it's loaded last); | 1 | 37 | 33 | 89% | Fable 5 | 2026-09-29 |
| css/fonts | THE UI TYPEFACE, BUNDLED. | 1 | 41 | 32 | 78% | Opus 5 | 2026-09-27 |
| entities/vision | the translucent vision-cone "wedge" mesh drawn on the ground in front of each guard. | 1 | 29 | 29 | 100% | Opus 4.8 | never |
| systems/save | persists run stats to localStorage: | 1 | 32 | 29 | 91% | Opus 4.8 | 2026-09-28 |
| core/scene | the Three.js scene + camera + atmospheric fog ============================================================ | 1 | 28 | 28 | 100% | Opus 4.8 | never |
| systems/ambient | footsteps synced to the player's stride. | 1 | 17 | 17 | 100% | Opus 4.8 | never |
| systems/music | sample-backed score beds. | 1 | 17 | 17 | 100% | Opus 4.8 | never |
| css/base | root variables, reset, canvas ============================================================ | 1 | 16 | 16 | 100% | Opus 4.8 | never |

## Gang City features mostly rewritten by the new models

| feature | what it is | files | lines | old | old share | mostly by | last new-model edit |
|---|---|---:|---:|---:|---:|---|---|
| world/island* | CBZ.islandBuilding: THE ISLAND BUILDING, AS DATA. | 20 | 14,925 | 65 | 0% | Opus 5.5 | 2026-12-01 |
| games | DEAD WATER, as a GAME PACKAGE. | 8 | 10,845 | 4,064 | 37% | Fable 5.2 | 2026-12-01 |
| entities/character | the human body + a layered PROCEDURAL animation rig: | 1 | 10,495 | 3,173 | 30% | Opus 5.5 | 2026-12-01 |
| city/hitman* | THE FREELANCE PIPE: one contract producer, one ladder of marks. | 9 | 10,231 | 418 | 4% | Opus 5.5 | 2026-12-01 |
| city/interior_programs | THE INTERIOR ARCHETYPE KIT (intentionality doctrine, owner mandate). | 1 | 9,003 | 2,869 | 32% | Opus 5.5 | 2026-11-22 |
| city/metro* | REAL CITIES AT REAL SCALE: | 5 | 8,992 | 14 | 0% | Opus 5.5 | 2026-12-01 |
| city/president* | THE FALL IS VISIBLE ON THE BUILDING. | 8 | 8,808 | 708 | 8% | Opus 5.5 | 2026-10-28 |
| units/kit | CBZ.canid: THE ONE DOG FAMILY. | 9 | 8,152 | 0 | 0% | Opus 5.5 | 2026-12-01 |
| city/fitout* | THE WORKPLACE FIT-OUT: | 5 | 7,462 | 38 | 1% | Opus 5.5 | 2026-11-22 |
| systems/verbs* | CBZ.verbs: ONE LIBRARY OF WHAT TWO PEOPLE DO TO EACH OTHER WITH THEIR HANDS. | 3 | 7,366 | 21 | 0% | Opus 5.5 | 2026-11-25 |
| systems/gore | cinematic, visceral death gore for BOTH games. | 1 | 7,228 | 2,004 | 28% | Opus 5.5 | 2026-12-01 |
| city/govcomplex | SEATS OF POWER. The complexes that DO NOT FIT INSIDE A CITY BLOCK, placed on their own land OUTSIDE the urban  | 1 | 7,041 | 3,060 | 43% | Opus 5.5 | 2026-12-01 |
| city/facades | "Radiator Crown", 1930: | 33 | 6,794 | 885 | 13% | Opus 5.5 | 2026-11-22 |
| systems/wounds | THE BODY CARRIES THE HITS (universal gore). | 1 | 6,056 | 1,240 | 20% | Opus 5.5 | 2026-11-25 |
| battle/core | THE WAY THROUGH, as a pure function. | 11 | 5,334 | 6 | 0% | Opus 5.5 | 2026-11-10 |
| race | THE DRIVERS. No THREE, no DOM. | 9 | 5,311 | 0 | 0% | Opus 5.5 | 2026-12-01 |
| city/collapse | HOW BUILDINGS BREAK. One structural model for every building in every game: | 1 | 4,663 | 218 | 5% | Opus 5.5 | 2026-11-22 |
| city/props | traffic infrastructure plus an opt-in legacy street-prop layer and shared billboard-label helper. | 1 | 4,407 | 2,115 | 48% | Opus 5.5 | 2026-12-01 |
| world/tsunami* | THE DEBRIS FIELD, SHARED BY BOTH TSUNAMIS. | 6 | 4,378 | 203 | 5% | Opus 5.5 | 2026-12-01 |
| city/clothes | PAINTED CLOTHING: garment structure is PAINTED onto small shared CanvasTextures (the Minecraft-skin technique) | 1 | 4,331 | 2,125 | 49% | Opus 5.5 | 2026-12-01 |
| systems/brain* | THE PRISON AS A CONFIGURATION OF CBZ.brain. | 2 | 4,279 | 21 | 0% | Opus 5.5 | 2026-11-25 |
| city/playercars | promoted player-car visuals. | 1 | 3,988 | 1,663 | 42% | Opus 5.5 | 2026-12-01 |
| city/airport* | EVERY AIRFIELD IN THE GAME, FROM ONE SPEC. | 2 | 3,953 | 165 | 4% | Opus 5.5 | 2026-12-01 |
| world/sea* | SMALL CRAFT IN ANY MODE, AND WHAT A SHARK DOES TO ONE. | 2 | 3,847 | 1,009 | 26% | Opus 5.5 | 2026-11-22 |
| weapons/appearances | the improvised prison blade. | 17 | 3,480 | 306 | 9% | Opus 5.5 | 2026-11-23 |
| city/phone* | THE PHONE IN YOUR HAND (Gang City, every player). | 2 | 3,434 | 39 | 1% | Opus 5.5 | 2026-12-01 |
| weapons | tuning data + run weapon inventory. | 7 | 3,432 | 1,083 | 32% | Opus 5.5 | 2026-11-22 |
| systems/debris | REAL DEBRIS. One fracture path for every game. | 1 | 3,407 | 1 | 0% | Opus 5.5 | 2026-10-29 |
| city/house* | THE HOUSE LOT: a detached house standing on its land. | 3 | 2,995 | 13 | 0% | Fable 5.2 | 2026-12-01 |
| city/metroplan | THE URBAN PLAN. What a real city IS, as data. | 1 | 2,858 | 0 | 0% | Opus 5.5 | 2026-11-22 |
| city/crashfx | the shared IMPACT + BLAST + STRUCTURAL-RUIN picture. | 1 | 2,772 | 1,312 | 47% | Opus 5.5 | 2026-11-22 |
| entities/people | THE BLENDER PEOPLE: real human bodies, skinned, on the game's own rig. | 1 | 2,749 | 1 | 0% | Opus 5.5 | 2026-11-07 |
| systems/wildfire | THE WILDFIRE (CBZ.wildfire). | 1 | 2,725 | 623 | 23% | Opus 5.5 | 2026-12-01 |
| city/agency | THE STORY. A hitman in a motel room, and the Bureau. | 1 | 2,722 | 13 | 0% | Opus 5.5 | 2026-11-22 |
| systems/actorweapons | visible actor-carried guns + muzzle sockets. | 1 | 2,664 | 836 | 31% | Opus 5.5 | 2026-11-23 |
| city/wanted | the 5-star WANTED system, RDR2-style: | 1 | 2,650 | 1,131 | 43% | Opus 5.5 | 2026-12-01 |
| city/protection | THE ONE PROTECTOR SYSTEM, and the President's Secret Service. | 1 | 2,530 | 569 | 22% | Opus 5.5 | 2026-12-01 |
| city/mob | THE CROWD THAT MOVES: | 1 | 2,528 | 2 | 0% | Opus 5.5 | 2026-10-22 |
| systems/humancontact | BODIES ARE SOLID AND HAVE WEIGHT. | 1 | 2,523 | 223 | 9% | Fable 5.2 | 2026-12-01 |
| city/facade* | THE FACADE KIT: president-mode's grammar, opened up. | 3 | 2,513 | 622 | 25% | Opus 5.5 | 2026-12-01 |
| city/gunstore | THE GUN STORE: the guns are the goods. | 1 | 2,392 | 160 | 7% | Fable 5.2 | 2026-12-01 |
| systems/flashflood | A FLASH FLOOD THAT IS ROUTED, NOT SCRIPTED (2026-10-14 rewrite) WHAT WAS WRONG. | 1 | 2,330 | 36 | 2% | Opus 5.5 | 2026-10-20 |
| systems/capture | what happens to your BODY in the prison: | 1 | 2,321 | 699 | 30% | Opus 5.5 | 2026-12-01 |
| city/itemassets | EVERY ITEM IS A REAL OBJECT. | 1 | 2,271 | 554 | 24% | Opus 5.5 | 2026-11-01 |
| city/streetlife | THE PEOPLE ON THE PAVEMENT. | 1 | 2,262 | 4 | 0% | Opus 5.5 | 2026-10-22 |
| city/brain* | the city street as a CONFIGURATION of CBZ.brain. | 2 | 2,255 | 5 | 0% | Opus 5.5 | 2026-12-01 |
| entities/headwear | EVERY HAT AND HELMET, ON EVERY HEAD, IN EVERY GAME. | 1 | 2,244 | 0 | 0% | Opus 5.5 | 2026-11-23 |
| systems/fphands | THE ONE FIRST-PERSON HAND (and the arm behind it). | 1 | 2,206 | 0 | 0% | Opus 5.5 | 2026-11-23 |
| systems/prisonschedule | THE PRISON DAY. A real 24-hour day on the world's own sun (core/daynight.js: | 1 | 2,184 | 897 | 41% | Opus 5.5 | 2026-11-23 |
| entities/moves* | CBZ.moves POSTURE: the one way a person in any game sits down, lies down, gets up, kneels, crouches or climbs  | 2 | 2,181 | 40 | 2% | Opus 5.5 | 2026-10-28 |
| core/batch | one-time static geometry batcher. | 1 | 2,172 | 673 | 31% | untagged (after) | 2026-12-01 |
| entities/meleeposes | CBZ.meleePoses: every strike, guard, slip, hit reaction, fall and get-up the character rig can do. | 1 | 2,160 | 18 | 1% | Opus 5.5 | 2026-11-25 |
| city/airframes | EVERY CIVIL AIRCRAFT IN THE GAME, DRAWN FOR REAL. | 1 | 2,098 | 0 | 0% | Opus 5.5 | 2026-12-01 |
| city/elevators | VERTICAL ACCESS: elevators in the tallest towers + exterior fire-escape stairs on a few mid-rises. | 1 | 1,982 | 563 | 28% | Opus 5.5 | 2026-11-22 |
| city/motorcade | THE PRESIDENTIAL MOTORCADE, DRIVEN FOR REAL. | 1 | 1,979 | 114 | 6% | Opus 5.5 | 2026-12-01 |
| entities/pedinstance | SHADOW-RIG INSTANCING for full-rig people. | 1 | 1,942 | 785 | 40% | Opus 5.5 | 2026-12-01 |
| city/beach | THE CITY BEACH (remade 2026-10-20). | 1 | 1,939 | 328 | 17% | Opus 5.5 | 2026-12-01 |
| systems/interactions | the door, breaker box, security cameras, ventilation (unscrew the grille, crawl the duct), and win check (the  | 1 | 1,898 | 602 | 32% | Opus 5.5 | 2026-12-01 |
| city/compoundkit | THE CITY KIT: what you build on land you own. | 1 | 1,896 | 9 | 0% | Opus 5.5 | 2026-12-01 |
| world/adminwing | ADMINISTRATION, AND A WARDEN WHO LIVES SOMEWHERE. | 1 | 1,877 | 800 | 43% | Opus 5.5 | 2026-12-01 |
| city/playergang | YOUR GANG, IN THE WORLD. | 1 | 1,869 | 682 | 36% | Fable 5.2 | 2026-11-22 |
| city/flags | ONE FLAG SYSTEM. Every nation's flag, everywhere. | 1 | 1,852 | 0 | 0% | Opus 5.5 | 2026-12-01 |
| city/storage | PROPERTY YOU KEEP THINGS IN. | 1 | 1,840 | 137 | 7% | Fable 5.2 | 2026-12-01 |
| entities/tattoo | INK IN SKIN. OWNER (2026-09-29): | 1 | 1,837 | 10 | 1% | Opus 5.5 | 2026-12-01 |
| world/prisonwings | THE COMPOUND GETS ITS REAL SIZE. | 1 | 1,830 | 721 | 39% | Opus 5.5 | 2026-12-01 |
| systems/prisonwarden | THE WARDEN RUNS THE PRISON. | 1 | 1,762 | 5 | 0% | Opus 5.5 | 2026-11-22 |
| city/highways | THE FREEWAY BUILDER. CBZ.buildHighway(root, opts) is the one builder every causeway, approach road and the con | 1 | 1,717 | 97 | 6% | Opus 5.5 | 2026-12-01 |
| entities/guards | patrolling guards: model, waypoints, AI, and the line-of-sight test that feeds the detection system. | 1 | 1,701 | 618 | 36% | Opus 5.5 | 2026-12-01 |
| world/prisonkit | THE COMPOUND'S OUTSIDE, BUILT OF REAL THINGS. | 1 | 1,697 | 577 | 34% | Opus 5.5 | 2026-12-01 |
| city/warroom | THE COMMANDER IN CHIEF. | 1 | 1,688 | 10 | 1% | Opus 5.5 | 2026-11-22 |
| city/newsroom | NEWS ONE. The one news channel, on every TV. | 1 | 1,680 | 7 | 0% | Opus 5.5 | 2026-10-20 |
| systems/gunhands | THE OFF HAND ACTUALLY HOLDS THE GUN, AND IT ACTUALLY RELOADS IT. | 1 | 1,629 | 304 | 19% | Opus 5.5 | 2026-11-22 |
| city/exec_office | THE EXECUTIVE FLOOR of the flagship mega-tower. | 1 | 1,616 | 150 | 9% | Opus 5.5 | 2026-12-01 |
| city/custody | TAKING SOMEBODY IN. The one arrest pipeline. | 1 | 1,598 | 0 | 0% | Opus 5.5 | 2026-10-22 |
| city/politics | THE COUNTRY, AS ONE MODEL. | 1 | 1,557 | 5 | 0% | Opus 5.5 | 2026-10-14 |
| systems/volfx | THE VOLUMETRIC FIRE AND SMOKE (CBZ.volfx), and the shared 3D noise every volume in the game marches (CBZ.volNo | 1 | 1,496 | 18 | 1% | Opus 5.5 | 2026-11-10 |
| city/towngen | a REUSABLE per-biome TOWN generator. | 1 | 1,476 | 662 | 45% | Opus 5.5 | 2026-12-01 |
| city/nukefx | the nuclear (and MOAB) spectacle. | 1 | 1,455 | 407 | 28% | Opus 5.5 | 2026-10-28 |
| entities/crowdstore | THE ONE CROWD STORE. Every crowd member in the game (a rally, the Capitol mob, a packed arena, the speedway st | 1 | 1,426 | 0 | 0% | Opus 5.5 | 2026-11-25 |
| city/fuel* | CARS BURN FUEL, AND THE GAS STATIONS MEAN SOMETHING. | 2 | 1,422 | 231 | 16% | untagged (after) | 2026-12-01 |
| systems/gunfx | THE ROUND YOU SEE. Every game, every gun. | 1 | 1,415 | 423 | 30% | Opus 5.5 | 2026-10-29 |
| city/emergencykit | THE EMERGENCY FLEET, built like real ones. | 1 | 1,414 | 2 | 0% | Opus 5.5 | 2026-10-22 |
| city/storegoods | A SHOP FLOOR THAT READS AS A SHOP. | 1 | 1,373 | 220 | 16% | Opus 5.5 | 2026-12-01 |
| city/carparts | the MANUFACTURER UNIVERSE + modular part library. | 1 | 1,369 | 253 | 18% | Opus 5.5 | 2026-10-22 |
| entities/jewelry_kit | REAL JEWELRY. One kit, every body, every case. | 1 | 1,368 | 0 | 0% | Opus 5.5 | 2026-09-29 |
| entities/watch | THE WRISTWATCH. One real watch, every wrist, every game. | 1 | 1,359 | 0 | 0% | Opus 5.5 | 2026-11-22 |
| city/interactions | THE INTERACTION REGISTRY (the keystone). | 1 | 1,355 | 477 | 35% | Opus 5.5 | 2026-12-01 |
| city/compoundcrew | THE PEOPLE WHO LIVE IN YOUR COMPOUND. | 1 | 1,345 | 5 | 0% | Opus 5.5 | 2026-10-14 |
| city/streetkit | EVERY STREET GRID, BUILT AS ONE THING. | 1 | 1,337 | 8 | 1% | Opus 5.5 | 2026-12-01 |
| world/vegetation | shared scenery-scale vegetation geometry. | 1 | 1,318 | 634 | 48% | Opus 5.5 | 2026-10-31 |
| city/clothingstore | THE WALK-IN CLOTHING STORE: | 1 | 1,311 | 209 | 16% | Opus 5.5 | 2026-12-01 |
| world/basekit | ONE BASE PLANNER AND ONE KIT FOR EVERY MILITARY BASE. | 1 | 1,277 | 3 | 0% | Opus 5.5 | 2026-12-01 |
| systems/arrest | GETTING ARRESTED IS A CONTEST, NOT A CUTSCENE. | 1 | 1,235 | 0 | 0% | Opus 5.5 | 2026-11-23 |
| world/birdkit | CBZ.birdKit: every bird in the game from one kit. | 1 | 1,227 | 0 | 0% | Opus 5.5 | 2026-11-22 |
| world/cafeteria | the mess hall on the west side of the yard, and CBZ.prisonDress, the shared prison dressing kit. | 1 | 1,219 | 272 | 22% | Opus 5.5 | 2026-12-01 |
| city/carbody | a car body is a LOFTED SHELL, not a stack of boxes. | 1 | 1,198 | 0 | 0% | Opus 5.5 | 2026-10-29 |
| city/orders | TELL HIM TO DO IT TO HIM. | 1 | 1,186 | 0 | 0% | Opus 5.5 | 2026-11-22 |
| systems/voice | CBZ.voice: WHAT A PERSON DOES AND SAYS IS THE SITUATION IN FRONT OF HIM. | 1 | 1,162 | 0 | 0% | Opus 5.5 | 2026-11-22 |
| entities/hats | THE HAT LIBRARY (CBZ.hats). | 1 | 1,136 | 4 | 0% | Opus 5.5 | 2026-11-02 |
| city/restrain | RESTRAINT + GRAPPLE: the people-handling layer. | 1 | 1,130 | 431 | 38% | Opus 5.5 | 2026-12-01 |
| systems/vitals | CBZ.vitals: ONE BODY THAT CAN BE HURT, IN EVERY GAME. | 1 | 1,116 | 0 | 0% | Opus 5.5 | 2026-11-25 |
| core/citystream | GANG CITY STREAMS: the whole city never exists at once. | 1 | 1,099 | 0 | 0% | Opus 5.5 | 2026-12-01 |
| entities/gait | CBZ.gait, HOW A HUMAN FOOT MEETS THE GROUND. | 1 | 1,097 | 0 | 0% | Opus 5.5 | 2026-12-01 |
| entities/stickman | STICK CITY: every person a black stick figure, and the only thing that says who they are is the hat. | 1 | 1,068 | 0 | 0% | Opus 5.5 | 2026-11-02 |
| systems/prisonsnitch | TELLING. OWNER (2026-09-28): | 1 | 1,048 | 0 | 0% | Opus 5.5 | 2026-12-01 |
| city/dogs | EVERY DOG IN THE CITY. | 1 | 1,040 | 221 | 21% | Opus 5.5 | 2026-12-01 |
| city/stickup | WHAT A ROBBERY IS MADE OF BESIDES THE GUN: | 1 | 1,018 | 8 | 1% | Fable 5.2 | 2026-11-22 |
| city/carstrike | A CAR HITS A PERSON. The car's real shape against the struck body, every ragdoll substep, until the body is of | 1 | 1,002 | 0 | 0% | Opus 5.5 | 2026-10-22 |
| world/prisonoutside | OUT OF THE WIRE IS NOT OUT. | 1 | 998 | 4 | 0% | Opus 5.5 | 2026-12-01 |
| entities/combatkit | CBZ.combatKit: WHAT A SOLDIER WEARS. | 1 | 979 | 0 | 0% | Opus 5.5 | 2026-11-23 |
| systems/pushables | FURNITURE MOVES WHEN YOU WALK INTO IT. | 1 | 979 | 462 | 47% | Opus 5.5 | 2026-12-01 |
| world/southblock | the big new SOUTH BLOCK that the compound now extends into: | 1 | 976 | 277 | 28% | Opus 5.5 | 2026-12-01 |
| city/realestate | A HOUSE YOU BUY, AS A PLACE. | 1 | 975 | 79 | 8% | Fable 5.2 | 2026-12-01 |
| world/fuel_station | ONE filling station, built for real. | 1 | 958 | 0 | 0% | Opus 5.5 | 2026-12-01 |
| city/plots | LAND YOU OWN, AS A PLACE. | 1 | 956 | 14 | 1% | Opus 5.5 | 2026-12-01 |
| world/corridorkit | THE PRISON'S ONE DOOR KIT, and the pieces a prison corridor is made of. | 1 | 953 | 246 | 26% | Opus 5.5 | 2026-12-01 |
| city/cityground | THE GROUND BETWEEN THE KERB AND THE WALL. | 1 | 946 | 5 | 1% | Opus 5.5 | 2026-11-22 |
| entities/crowdgpu | THE REAL CROWD. Every person past the nearest few full rigs is the SAME human (CBZ.human), GPU-instanced, anim | 1 | 929 | 0 | 0% | Opus 5.5 | 2026-11-23 |
| systems/convoy | CBZ.convoy: ONE DRIVER FOR MILITARY COLUMNS, on any map, in both games. | 1 | 929 | 0 | 0% | Opus 5.5 | 2026-10-11 |
| systems/melee | CBZ.melee: HOW PEOPLE FIGHT, the deciding half. | 1 | 926 | 5 | 1% | Opus 5.5 | 2026-11-24 |
| city/pawnshop | THE PAWN SHOP: other people's things, for sale, and a man who buys yours. | 1 | 915 | 182 | 20% | Opus 5.5 | 2026-12-01 |
| systems/gpufx | CBZ.gpuParticles: THE particle engine. | 1 | 894 | 5 | 1% | Opus 5.5 | 2026-11-02 |
| city/carlod | A FAR CAR IS THE SAME CAR WITH FEWER TRIANGLES. | 1 | 891 | 6 | 1% | Opus 5.5 | 2026-10-29 |
| core/farcull | distance culling for the static city. | 1 | 890 | 325 | 37% | Opus 5.5 | 2026-12-01 |
| city/gunmods | WEAPON ATTACHMENTS (scopes · mags · silencer · grips). | 1 | 887 | 234 | 26% | Opus 5.5 | 2026-11-22 |
| city/playerair | YOUR aviation: a personal helicopter and an attack jet, based out of the home you own. | 1 | 872 | 292 | 33% | Opus 5.5 | 2026-11-01 |
| city/address | THE NATIONAL ADDRESS. | 1 | 867 | 0 | 0% | Opus 5.5 | 2026-10-13 |
| entities/verbposes | THE BODIES OF A TWO-PERSON VERB. | 1 | 855 | 8 | 1% | Opus 5.5 | 2026-11-25 |
| systems/bodyfall | HOW A PERSON GOES DOWN. | 1 | 850 | 5 | 1% | Opus 5.5 | 2026-11-25 |
| systems/interact | THE VERBS ARE ON THE PERSON. | 1 | 843 | 113 | 13% | Opus 5.5 | 2026-12-01 |
| systems/sights | AIMING DOWN THE SIGHTS, FOR REAL. | 1 | 832 | 22 | 3% | Opus 5.5 | 2026-11-22 |
| city/casino | REAL CASINOS (owner: "Casino should be a real building, there should be many. | 1 | 802 | 81 | 10% | Opus 5.5 | 2026-12-01 |
| world/street_furniture | SIGNS, BOLLARDS, ALLEY JUNK (layer 3 of 5). | 1 | 801 | 340 | 42% | Opus 5.5 | 2026-12-01 |
| city/carinstances | PARKED CARS DRAW INSTANCED, NOT ONE BY ONE. | 1 | 796 | 5 | 1% | Opus 5.5 | 2026-10-20 |
| systems/command | CBZ.command: ORDERS, OBEYED OR NOT. | 1 | 786 | 0 | 0% | Opus 5.5 | 2026-10-22 |
| city/street_hardware | THE STEEL ON THE CORNER, AND THE LIGHT IT THROWS ON THE ROAD. | 1 | 782 | 2 | 0% | Opus 5.5 | 2026-10-11 |
| world/treelod | ONE TREE AT EVERY DISTANCE. | 1 | 774 | 6 | 1% | Opus 5.5 | 2026-12-01 |
| systems/playerflashlight | THE PLAYER'S OWN FLASHLIGHT. | 1 | 760 | 0 | 0% | Opus 5.5 | 2026-11-22 |
| city/law | THE CITY'S LAW, AS A CONFIGURATION OF CBZ.brain. | 1 | 757 | 0 | 0% | Opus 5.5 | 2026-10-22 |
| city/jewelry | THE JEWELLER: real pieces under real glass. | 1 | 753 | 250 | 33% | Opus 5.5 | 2026-12-01 |
| world/building_dress | WHAT A CITY ROOF IS MADE OF, AND WHAT STANDS ON IT. | 1 | 749 | 151 | 20% | Opus 5.5 | 2026-11-22 |
| city/shopfloor | WHAT EVERY COUNTER SHOP SHARES: | 1 | 735 | 11 | 1% | Opus 5.5 | 2026-11-22 |
| systems/climb | LADDERS. One climb for every body in every game. | 1 | 735 | 6 | 1% | Opus 5.5 | 2026-10-09 |
| world/worldplan | THE WORLD PLAN. Gang City's country, stated once. | 1 | 731 | 2 | 0% | Fable 5.2 | 2026-11-22 |
| city/interchange | THE GRADE-SEPARATED INTERCHANGE. | 1 | 727 | 5 | 1% | Opus 5.5 | 2026-09-28 |
| systems/prisoncars | THE CARS. A YARD SORTS ITSELF BY RACE. | 1 | 711 | 0 | 0% | Opus 5.5 | 2026-11-22 |
| world/grassfield | REAL GRASS UNDER YOUR FEET. | 1 | 707 | 0 | 0% | Opus 5.5 | 2026-10-14 |
| entities/footwear | SHOES AS REAL OBJECTS, and the ANKLE they hang on. | 1 | 683 | 0 | 0% | Opus 5.5 | 2026-11-23 |
| systems/roadgraph | CBZ.roadGraph: THE ONE WAY A VEHICLE FINDS ITS WAY, on any map. | 1 | 680 | 2 | 0% | Opus 5.5 | 2026-10-11 |
| systems/meshcollider | the drawing IS the collider. | 1 | 655 | 0 | 0% | Opus 5.5 | 2026-09-29 |
| core/fxwarm | SHADER PROGRAMS: queue them early, use them late. | 1 | 652 | 38 | 6% | Opus 5.5 | 2026-12-01 |
| systems/prisondoorwatch | A DOOR OPENED OFF THE CLOCK IS NOTICED. | 1 | 646 | 4 | 1% | Opus 5.5 | 2026-09-30 |
| city/cartrunk | A MAN IN THE TRUNK. OWNER: | 1 | 599 | 6 | 1% | Opus 5.5 | 2026-10-22 |
| city/carwheels | THE CAR WHEEL. One mesh per wheel, built once per (radius, width, style, rimFrac) and shared by every car in t | 1 | 596 | 8 | 1% | Opus 5.5 | 2026-11-22 |
| systems/escapeplan | THE ESCAPE IS A PLAN. | 1 | 593 | 3 | 1% | Opus 5.5 | 2026-11-23 |
| city/airframe_kit | THE SHAPES EVERY CIVIL AIRCRAFT IS CUT FROM. | 1 | 588 | 6 | 1% | Opus 5.5 | 2026-12-01 |
| city/transfer | THE TRANSFER OF POWER. | 1 | 587 | 0 | 0% | Opus 5.5 | 2026-10-14 |
| core/texfree | A PAINTED CANVAS IS KEPT ONCE, ON THE GPU. | 1 | 585 | 0 | 0% | Opus 5.5 | 2026-12-01 |
| entities/dutykit | CBZ.dutyKit: THE ONE OWNER OF POLICE KIT. | 1 | 583 | 7 | 1% | Opus 5.5 | 2026-11-22 |
| systems/strike | CBZ.strike: THE ONE IMPACT RESOLVER. | 1 | 581 | 0 | 0% | Opus 5.5 | 2026-10-11 |
| city/coup | THE SITUATION ROOM. The General shoots the President, then turns to you. | 1 | 578 | 6 | 1% | Opus 5.5 | 2026-10-22 |
| entities/eyewear | SUNGLASSES THAT ARE WORN, NOT STUCK ON. | 1 | 578 | 0 | 0% | Opus 5.5 | 2026-10-11 |
| city/highwaynet | THE HIGHWAY NETWORK, BUILT FROM THE WORLD PLAN. | 1 | 577 | 227 | 39% | Fable 5.2 | 2026-11-22 |
| systems/buildmode | CBZ.buildMode: ghost preview, hotbar, confirm/ rotate/undo/demolish, all calling CBZ.building.place()/remove() | 1 | 567 | 264 | 47% | Opus 5.5 | 2026-09-27 |
| entities/towerwatch | THE MEN IN THE TOWERS. | 1 | 562 | 0 | 0% | Opus 5.5 | 2026-11-23 |
| world/armorykit | CBZ.armoryKit: KIT ON DISPLAY IS THE KIT PEOPLE WEAR. | 1 | 551 | 3 | 1% | Opus 5.5 | 2026-10-20 |
| city/fireorder | THE ORDER TO FIRE ON THE CROWD. | 1 | 534 | 0 | 0% | Opus 5.5 | 2026-10-22 |
| city/pullout | PULLING SOMEBODY OUT OF A CAR. | 1 | 533 | 0 | 0% | Opus 5.5 | 2026-09-30 |
| city/minicities | drop the standalone mini-city RECIPES into the empty map bands as self-registering landmasses with skylines (T | 1 | 532 | 197 | 37% | Opus 5.5 | 2026-11-22 |
| city/newsstudio | THE NEWS ONE STUDIO. The picture behind every TV. | 1 | 525 | 6 | 1% | Opus 5.5 | 2026-10-20 |
| city/speedway_race | RACING AT THE BULLRING, in the world. | 1 | 523 | 7 | 1% | Opus 5.5 | 2026-10-11 |
| systems/helditems | THE CHARGE, THE DETONATOR AND THE FRAG ARE IN YOUR HAND, AND THE ONE USE INPUT DOES WHAT THE THING IN YOUR HAN | 1 | 512 | 4 | 1% | Opus 5.5 | 2026-12-01 |
| entities/soldier | CBZ.soldier, HOW A SOLDIER MOVES. | 1 | 507 | 0 | 0% | Opus 5.5 | 2026-11-10 |
| systems/inventory | THE HOTBAR. It is the whole inventory, in every game that carries things: | 1 | 507 | 29 | 6% | Opus 5.5 | 2026-12-01 |
| city/borders | WHOSE GROUND IS THIS. | 1 | 497 | 5 | 1% | Opus 5.5 | 2026-11-22 |
| systems/dentition | CBZ.dentition: WHAT A MOUTH LEAVES IN A BODY. | 1 | 491 | 0 | 0% | Opus 5.5 | 2026-11-22 |
| entities/searchlight | tower searchlights that sweep the yard. | 1 | 483 | 70 | 14% | Opus 5.5 | 2026-11-22 |
| systems/armour | CBZ.armour: WHAT A ROUND DOES TO A PERSON WEARING KIT. | 1 | 474 | 0 | 0% | Opus 5.5 | 2026-11-10 |
| city/lowport_harbour | LOWPORT'S HARBOUR. Veridia's second town is "Lowport, the harbour town", and it had nothing of a harbour: | 1 | 473 | 1 | 0% | untagged (after) | 2026-12-01 |
| city/keepers | THE PEOPLE BEHIND THE COUNTER. | 1 | 472 | 0 | 0% | Fable 5.2 | 2026-11-22 |
| systems/smokeplume | CBZ.smokePlumes: a fire's smoke as raymarched PLUMES, not point sprites. | 1 | 470 | 5 | 1% | Opus 5.5 | 2026-12-01 |
| core/lodlights | THE CITY AT NIGHT, OUT TO THE HORIZON. | 1 | 465 | 0 | 0% | Opus 5.5 | 2026-12-01 |
| city/cardyn | THE CHASSIS: tyres, gearbox, suspension. | 1 | 464 | 5 | 1% | Opus 5.5 | 2026-10-20 |
| city/basewatch | A BASE IS GUARDED BY PEOPLE, NOT BY A RECTANGLE. | 1 | 463 | 0 | 0% | Opus 5.5 | 2026-12-01 |
| city/carseats | THE ONE SEAT MODEL. OWNER: | 1 | 459 | 4 | 1% | Opus 5.5 | 2026-10-22 |
| systems/breach | THE CHARGE LAW. One law for what an explosive does to a building, published once, read by every game. | 1 | 446 | 80 | 18% | Opus 5.5 | 2026-10-11 |
| css/screens | title / pause / win overlay screens (token pass: | 1 | 443 | 170 | 38% | Opus 5.5 | 2026-10-22 |
| city/airspace | WHAT AN AEROPLANE CAN HIT, EVERYWHERE IN THE WORLD. | 1 | 441 | 19 | 4% | Opus 5.5 | 2026-10-20 |
| city/frontline | THE GROUND WAR IS FOUGHT, IN THE WORLD. | 1 | 432 | 3 | 1% | Opus 5.5 | 2026-10-11 |
| city/dissent | THE COUNTRY TURNS ON ITS PRESIDENT, AND YOU SEE IT COMING. | 1 | 431 | 2 | 0% | Opus 5.5 | 2026-10-11 |
| css/title_hub | THE FRONT DOOR (index.html #title). | 1 | 430 | 0 | 0% | Opus 5.5 | 2026-11-01 |
| core/bakecache | THE WORLD IS BAKED ONCE PER VERSION, NOT ONCE PER VISIT. | 1 | 418 | 4 | 1% | Opus 5.5 | 2026-12-01 |
| city/mil_air | THE AIRFRAME KIT, AND THE THREE CALLS THE CITY MAKES ON A MILITARY AIRFRAME. | 1 | 415 | 0 | 0% | Opus 5.5 | 2026-10-11 |
| systems/speech | SPEECH IS OVER THE SPEAKER'S HEAD. | 1 | 412 | 7 | 2% | Opus 5.5 | 2026-10-22 |
| systems/stairs | CBZ.stairs: THE ONE STAIR SYSTEM, EVERY GAME. | 1 | 412 | 0 | 0% | Opus 5.5 | 2026-11-22 |
| systems/facial | EVERY HUMAN FACE ALIVE, AND CHEAP. | 1 | 410 | 20 | 5% | Opus 5.5 | 2026-11-22 |
| city/ladder | CBZ.cityLadder: the city's body for the DEMAND LADDER. | 1 | 404 | 6 | 1% | Opus 5.5 | 2026-10-22 |
| core/lights | THE LIGHT RIG. One key, one sky/ground ambient, one bounce fill, and the single API every writer routes throug | 1 | 404 | 197 | 49% | Opus 5.5 | 2026-12-01 |
| world/prisonlook | THE CELL HOUSE IS LIT BY ITS LAMPS, AND IT IS MADE OF SOMETHING. | 1 | 404 | 0 | 0% | Opus 5.5 | 2026-12-01 |
| systems/spectator | THE DEAD PLAYER'S CAMERA on the disaster island. | 1 | 403 | 6 | 1% | Opus 5.5 | 2026-10-14 |
| world/lounge | the cops' lounge on the east side of the yard. | 1 | 399 | 192 | 48% | Opus 5.5 | 2026-10-20 |
| city/verbwheel | THE WHEEL: everything you can do to one thing. | 1 | 392 | 1 | 0% | Opus 5.5 | 2026-10-22 |
| core/matrixskip | THE RENDER WALK: what three visits before it draws. | 1 | 389 | 49 | 13% | Opus 5.5 | 2026-12-01 |
| systems/prisontrade | TRADE: TWO POCKETS ON ONE TABLE. | 1 | 385 | 10 | 3% | Opus 5.5 | 2026-11-22 |
| city/fueltanker | HIGH-CRAFT CYLINDRICAL FUEL TANKER TRUCK. | 1 | 382 | 2 | 1% | untagged (after) | 2026-12-01 |
| core/slice | CITY SLICES: boot one piece of Gang City as its own world. | 1 | 376 | 1 | 0% | Opus 5.5 | 2026-11-22 |
| entities/heritage | WHO IS IN THIS PRISON, AND WHICH CAR HE RUNS WITH. | 1 | 374 | 82 | 22% | Opus 5.5 | 2026-11-21 |
| systems/hud | DOM HUD references + the text renderers every mode shares (flashHint / showHint / flashToast / pickupNote / se | 1 | 355 | 160 | 45% | Opus 5.5 | 2026-10-22 |
| systems/bodymove | ONE MOVER FOR A HUMAN BODY, AND THE NET UNDER IT. | 1 | 349 | 5 | 1% | Opus 5.5 | 2026-12-01 |
| city/kingsport_docks | KINGSPORT'S DOCKS, on Kings Harbour. | 1 | 348 | 0 | 0% | Opus 5.5 | 2026-12-01 |
| systems/bodydoors | CBZ.bodyDoors: PEOPLE OPEN DOORS. | 1 | 343 | 0 | 0% | Opus 5.5 | 2026-10-14 |
| entities/poses | SHARED STATIC-POSE REGISTRY for character rigs. | 1 | 341 | 86 | 25% | Opus 5.5 | 2026-10-22 |
| core/prisonlazy | THE PRISON IS BUILT THE FIRST TIME IT IS NEEDED. | 1 | 337 | 1 | 0% | Opus 5.5 | 2026-12-01 |
| city/army | ONE ARMY. Gang City's door to the battle core. | 1 | 336 | 1 | 0% | Opus 5.5 | 2026-10-28 |
| core/sight | WHAT THE CAMERA CAN SEE. | 1 | 336 | 1 | 0% | untagged (after) | 2026-12-01 |
| systems/liftpanel | THE CAR'S FLOOR PANEL. | 1 | 332 | 0 | 0% | Opus 5.5 | 2026-10-22 |
| city/countryside | THE COUNTRY'S PEOPLE: | 1 | 325 | 0 | 0% | Opus 5.5 | 2026-11-22 |
| city/roles | WHO A PERSON IS, AND WHAT YOU CAN DO TO HIM. | 1 | 323 | 10 | 3% | Opus 5.5 | 2026-10-14 |
| city/paper | A SHEET OF PAPER SOMEBODY HANDS YOU. | 1 | 322 | 0 | 0% | Fable 5.2 | 2026-11-22 |
| entities/keycard | THE KEYCARD, and the promise it makes. | 1 | 319 | 87 | 27% | Opus 5.5 | 2026-11-22 |
| systems/seat_exit | THE WAY OUT OF WHATEVER YOU ARE SITTING IN. | 1 | 319 | 4 | 1% | Opus 5.5 | 2026-10-28 |
| entities/handcuffs | CBZ.handcuffs: THE ONE PAIR OF HANDCUFFS. | 1 | 300 | 6 | 2% | Opus 5.5 | 2026-09-28 |
| city/dealership | THE CAR DEALER: the cars on the floor are the stock. | 1 | 294 | 12 | 4% | Fable 5.2 | 2026-12-01 |
| systems/eyes | CBZ.eyes: HOW A HURT BODY SEES. | 1 | 293 | 0 | 0% | Opus 5.5 | 2026-10-11 |
| world/escape_routes | cell-block services + alternate routes. | 1 | 291 | 63 | 22% | Opus 5.5 | 2026-11-22 |
| city/betslip | THE ONE BET SLIP, and it is a piece of paper. | 1 | 281 | 5 | 2% | Fable 5.2 | 2026-11-22 |
| city/zoning | THE WORLD'S ONE ZONING FIELD. | 1 | 278 | 0 | 0% | Opus 5.5 | 2026-10-11 |
| city/carlamps | CARS LIGHT THE ROAD AT NIGHT. | 1 | 275 | 134 | 49% | Opus 5.5 | 2026-10-22 |
| world/props | north-yard kit: a picnic table, the bench/bar/dumbbell/pull-up corner, the grounds crew's drums, and the offic | 1 | 268 | 44 | 16% | Opus 5.5 | 2026-09-29 |
| world/ladderkit | THE LADDER, DRAWN. One rung ladder for every tower. | 1 | 264 | 6 | 2% | Opus 5.5 | 2026-09-28 |
| systems/leave | CBZ.leave: PEOPLE WALK OUT. | 1 | 261 | 0 | 0% | untagged (after) | 2026-10-14 |
| systems/smoketrail | CBZ.smokeTrail: the smoke a moving thing leaves, drawn as shaded TUBES. | 1 | 259 | 8 | 3% | Opus 5.5 | 2026-10-29 |
| systems/prisonlaw | WHY the screws want you, and what happens when a fight breaks out in front of them. | 1 | 241 | 6 | 2% | Opus 5.5 | 2026-09-27 |
| systems/handverbs | THE HANDS' VERBS, ONE COPY FOR EVERY GAME. | 1 | 238 | 9 | 4% | Opus 5.5 | 2026-10-22 |
| systems/surfacedecal | PROJECTED DECALS THAT LIE ON THE MESH. | 1 | 231 | 0 | 0% | Opus 5.5 | 2026-09-30 |
| world/door | THE HOUSING UNIT'S SALLY PORT: | 1 | 229 | 54 | 24% | Opus 5.5 | 2026-12-01 |
| world/treefoot | WHERE A TREE MEETS THE GROUND. | 1 | 222 | 3 | 1% | Opus 5.5 | 2026-10-11 |
| css/city | title-screen section switching for the CITY mode, plus hiding the prison/survival HUD while city mode is activ | 1 | 221 | 60 | 27% | Opus 5.5 | 2026-11-22 |
| city/wealth | WHAT MONEY DOES FOR YOU, and the businesses you own. | 1 | 221 | 72 | 33% | Fable 5.2 | 2026-11-22 |
| entities/jewels | THE JEWELLERY LIBRARY (CBZ.jewels), the hats' sibling: | 1 | 221 | 0 | 0% | Opus 5.5 | 2026-11-02 |
| city/empire | THE CAR TRADE: the dealer buys the car you drove in. | 1 | 220 | 79 | 36% | Fable 5.2 | 2026-11-22 |
| city/unitmodels | ONE UNIT, BUILT FOR THE CITY, ON ANY PAGE. | 1 | 206 | 7 | 3% | Opus 5.5 | 2026-10-22 |
| city/perimeter | SECURED GROUND IS A WALL TO A CROWD. | 1 | 199 | 0 | 0% | Opus 5.5 | 2026-10-22 |
| core/instcull | InstancedMesh pools get REAL frustum culling. | 1 | 199 | 0 | 0% | Opus 5.5 | 2026-11-22 |
| systems/liftcore | THE LIFT, AS A MACHINE. | 1 | 194 | 0 | 0% | Opus 5.5 | 2026-10-22 |
| world/instance_proxy | MANY LIVE MESHES, A FEW DRAW CALLS. | 1 | 191 | 0 | 0% | Opus 5.5 | 2026-10-20 |
| city/dogbrain | WHAT A DOG DECIDES. Pure: | 1 | 174 | 3 | 2% | Opus 5.5 | 2026-10-09 |
| systems/helditem_model | THINGS YOU USE BY HOLDING THEM. | 1 | 174 | 0 | 0% | Opus 5.5 | 2026-09-29 |
| city/turftags | WHO HOLDS THIS BLOCK, SPRAYED ON ITS WALL. | 1 | 161 | 7 | 4% | Fable 5.2 | 2026-12-01 |
| systems/escapeend | HOW A PRISON RUN ENDS. | 1 | 158 | 0 | 0% | Opus 5.5 | 2026-09-28 |
| css/survival_hud | the disaster island's HUD (systems/survivalhud.js) and the spectator camera's touch pad (systems/spectator.js) | 1 | 155 | 0 | 0% | Opus 5.5 | 2026-10-15 |
| systems/cuffedplayer | WHAT A MAN IN CUFFS CAN DO, AND HOW THE ROOM TAKES HIM. | 1 | 155 | 0 | 0% | Opus 5.5 | 2026-10-22 |
| systems/title_hub | the front door's flow: | 1 | 139 | 0 | 0% | Opus 5.5 | 2026-10-14 |
| systems/hotbar_model | WHAT THE HOTBAR IS ALLOWED TO HOLD. | 1 | 130 | 0 | 0% | Opus 5.5 | 2026-10-22 |
| systems/quests | what a man asks you to do when you Talk to him. | 1 | 129 | 42 | 33% | Opus 5.5 | 2026-10-22 |
| core/clusterlights | CBZ.clusterLights: HUNDREDS OF LIGHTS, NO RECOMPILES (Forward+ clustered shading, three r187). | 1 | 123 | 5 | 4% | Opus 5.5 | 2026-11-02 |
| core/drawcheck | WHO DRAWS PAST THE END OF A BUFFER (?debugInstanced=1). | 1 | 119 | 0 | 0% | Opus 5.5 | 2026-09-29 |
| city/prison_bridge | Gang City <-> State Penitentiary arrest bridge. | 1 | 116 | 34 | 29% | Opus 5.5 | 2026-12-01 |
| city/dossier | THE FOLDER. A real one, in your hands. | 1 | 113 | 0 | 0% | Opus 5.5 | 2026-09-27 |
| systems/prisoncorpse | a dead man in the prison goes down like a body. | 1 | 99 | 42 | 42% | Opus 5.5 | 2026-12-01 |
| city/arsenal_data | THE ARSENAL TABLE. Pure data, no behaviour. | 1 | 93 | 5 | 5% | Opus 5.5 | 2026-10-28 |
| city/verbword | THE WORD ON A BUTTON IS A VERB. | 1 | 84 | 0 | 0% | Opus 5.5 | 2026-10-11 |
| css/inventory | THE HOTBAR (systems/inventory.js). | 1 | 80 | 10 | 13% | Opus 5.5 | 2026-10-14 |
| systems/prisonvoice | THE BLOCK ANSWERS WHAT IT SEES. | 1 | 79 | 0 | 0% | Opus 5.5 | 2026-10-22 |
| city/precinct_site | THE PRECINCT'S LOT: where the police station stands, with its yard for the cruisers. | 1 | 73 | 0 | 0% | Opus 5.5 | 2026-11-22 |
| systems/input | keyboard state map, and THE ONE ANSWER to "is there a physical keyboard?" HAS A KEYBOARD: | 1 | 68 | 14 | 21% | Opus 5.5 | 2026-10-14 |
| world/clutter | the yard's wall benches. | 1 | 57 | 23 | 40% | Opus 5.5 | 2026-09-29 |
| core/nozoom | the page NEVER zooms on a phone or tablet. | 1 | 52 | 0 | 0% | Opus 5.5 | 2026-11-21 |
| world/towers | the eight guard towers on the old compound's walls. | 1 | 45 | 16 | 36% | Opus 5.5 | 2026-09-29 |
| city/dogmodel | CBZ.dogModel: the dog API, on the one canid body. | 1 | 38 | 0 | 0% | Opus 5.5 | 2026-11-22 |
| core/rectgrid | A GRID INDEX OVER RECTS, for the build's field scans. | 1 | 34 | 4 | 12% | Opus 5.5 | 2026-09-29 |
| city/weapon_thumbnails | the weapon-slot and torch faces. | 1 | 27 | 12 | 44% | Opus 5.5 | 2026-10-22 |

## Old features outside Gang City

Other modes and side pages. "used by" is the pages that load it.

| feature | what it is | files | lines | old share | mostly by | used by |
|---|---|---:|---:|---:|---|---|
| systems/disasters | the disaster ROUND ENGINE + the roster. | 1 | 6,111 | 61% | Opus 5.5 | disaster.html, index.html |
| modes | SHARK SIM (a real mode on the disaster island). | 5 | 4,947 | 51% | Opus 5.5 | index.html, disaster.html |
| core/studio | THE FRONT DOOR OF THE STUDIO. | 1 | 2,014 | 91% | Opus 5 | games/battle.html, games/bomb-survivor.html, games/warlord.html |
| core/microboot | THE ENGINE WITHOUT THE CITY. | 1 | 1,696 | 70% | Opus 5 | lab.html |
| systems/ordnance | THINGS THAT FALL, AND WHAT THEY DO WHEN THEY LAND. | 1 | 849 | 96% | Opus 5 | no page |
| world/desertcity | THE BASIN: one metropolis alone in a desert. | 1 | 783 | 100% | Opus 5 | no page |
| workers | compact off-screen prison society. | 2 | 596 | 100% | Opus 4.8 | no page |
| systems/airframe | HOW AN AEROPLANE MOVES. | 1 | 534 | 100% | Opus 5 | no page |
| world/airbase | AN AIR BASE, ANYWHERE, WITH AEROPLANES ON IT. | 1 | 535 | 78% | Opus 5 | no page |
| core/interfaces | THE CONTRACTS INDEX. ** NOT LOADED. | 1 | 303 | 100% | Fable 5 | no page |
| systems/radarscope | A RADAR, NOT A MAP. WHY THIS IS NOT src/systems/minimap.js. | 1 | 276 | 100% | Opus 5 | no page |
| src/bootstrap | O1 compat shim (BUILD-PLAN.md Stage O; | 1 | 192 | 100% | Fable 5 | no page |
| core/stage | THE STAGE: the parts of the studio a page needs to put people and machines in a world it did not raise. | 1 | 250 | 65% | Opus 5 | games/battle.html, games/bomb-survivor.html, games/warlord.html |
| systems/survival_interact | jail-style contextual interaction menu for SURVIVAL mode. | 1 | 164 | 62% | Opus 5.5 | disaster.html, index.html |
| integrations | module-world integrations registry. | 1 | 16 | 63% | Fable 5 | no page |

## Files no page loads

142 files, 47,875 lines. "named by" is code (not comments) that still mentions the file: a worker, a lazy load (NPC War units load on demand through units/manifest.js and lab/deps.json, Gang City's wars included) or a tool. **nothing** means no code mentions it at all.

| file | what it is | lines | old share | mostly by | named by |
|---|---|---:|---:|---|---|
| src/units/species/horse.js | THE HORSE (Equus caballus), as NPC War fights it, and the cavalry mount a soldier rides. | 1,801 | 0% | untagged (after) | src/lab/deps.json, src/warlord/mounts.js |
| src/units/species/bison.js | THE AMERICAN BISON (Bison bison), and the shared LARGE-UNGULATE ENGINE (CBZ.ungulateKit) i | 1,778 | 0% | Opus 5.5 | src/lab/deps.json, src/units/manifest.js +3 |
| src/units/vehicles/a400m.js | Airbus A400M Atlas tactical airlifter. | 1,696 | 0% | Opus 5.5 | src/city/mil_air.js, src/lab/deps.json +1 |
| src/units/species/bengal_tiger.js | THE BENGAL TIGER (Panthera tigris tigris). | 1,495 | 0% | untagged (after) | src/lab/deps.json, src/units/kit/gait.js |
| src/units/kit/felid.js | CBZ.felidKit: ONE CAT ENGINE, MANY CATS. | 1,470 | 0% | untagged (after) | src/lab/deps.json, src/units/kit/gait.js +3 |
| src/units/species/lion.js | THE LION (Panthera leo), as NPC War fights it. | 1,404 | 0% | untagged (after) | src/lab/deps.json, src/units/manifest.js +1 |
| src/units/vehicles/b52.js | B-52H Stratofortress strategic bomber (USAF). | 1,363 | 0% | Opus 5.5 | src/city/mil_air.js, src/city/playerair.js +2 |
| src/units/species/african_elephant.js | the African bush elephant, as NPC War fights it. | 1,357 | 0% | untagged (after) | src/lab/deps.json |
| src/units/vehicles/m1_abrams.js | M1A2 SEP v2 ABRAMS main battle tank (USA). | 1,348 | 0% | Opus 5.5 | src/lab/deps.json, tools/npcwar-headless.mjs |
| src/units/vehicles/stryker_apc.js | M1126 STRYKER ICV, 8x8 infantry carrier (USA). | 1,335 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/kit/hull.js | CBZ.hullKit: THE WHEELED-VEHICLE BODY KIT. | 1,273 | 0% | Opus 5.5 | src/lab/deps.json, src/units/manifest.js +9 |
| src/units/vehicles/bradley_ifv.js | M2A3 BRADLEY infantry fighting vehicle (USA). | 1,270 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/vehicles/b2_spirit.js | B-2A Spirit stealth bomber (USAF). | 1,249 | 0% | Opus 5.5 | src/city/playerair.js, src/city/strategic.js +3 |
| src/units/species/brown_bear.js | the brown bear (grizzly), and THE BEAR KIT (CBZ.bearKit) the black bear and the polar bear | 1,211 | 0% | untagged (after) | src/lab/deps.json, src/units/manifest.js +2 |
| src/units/species/white_rhino.js | THE WHITE RHINO (Ceratotherium simum). | 1,183 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/vehicles/uh60_black_hawk.js | UH-60M Black Hawk utility helicopter. | 1,182 | 0% | untagged (after) | src/city/mil_air.js, src/lab/deps.json |
| src/units/species/gorilla.js | THE WESTERN LOWLAND GORILLA, as NPC War fights it. | 1,110 | 0% | untagged (after) | src/lab/deps.json |
| src/units/vehicles/f35.js | F-35A Lightning II (USA), conventional take-off. | 1,077 | 0% | untagged (after) | src/city/mil_air.js, src/city/playerair.js +4 |
| src/units/vehicles/patriot_launcher.js | the Patriot M903 launching station on its M860A1 semitrailer, towed by an M983 HEMTT 8x8 t | 1,067 | 0% | Opus 5.5 | src/lab/deps.json, tools/test-patriot-building-contract.mjs |
| src/units/vehicles/technical.js | THE TECHNICAL: a Toyota Hilux single cab 4x4 (7th generation, the 2005-2015 "Vigo" body) w | 875 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/vehicles/ah64_apache.js | AH-64E Apache Guardian attack helicopter. | 868 | 0% | Opus 5.5 | src/city/airframes.js, src/city/mil_air.js +3 |
| src/systems/ordnance.js | THINGS THAT FALL, AND WHAT THEY DO WHEN THEY LAND. | 849 | 96% | Opus 5 | src/city/nukefx.js, src/city/strategic.js +9 |
| src/units/vehicles/m270_mlrs.js | M142 HIMARS, High Mobility Artillery Rocket System: | 806 | 0% | Opus 5.5 | src/lab/deps.json |
| src/world/desertcity.js | THE BASIN: one metropolis alone in a desert. | 783 | 100% | Opus 5 | src/core/studio.js, src/lab/deps.json +3 |
| src/units/vehicles/mq9_reaper.js | General Atomics MQ-9A Reaper (USAF), flown from a ground control station: | 780 | 0% | Opus 5.5 | src/city/mil_air.js, src/lab/deps.json +1 |
| src/units/kit/drone.js | CBZ.droneKit: WHAT EVERY DRONE SHARES. | 549 | 0% | Opus 5.5 | src/battle/drones.js, src/lab/deps.json +5 |
| src/units/vehicles/fmtv.js | FMTV M1083A1 5-ton 6x6 cargo truck (MTV), with the LTAS armoured cab, troop seats in the b | 547 | 0% | Opus 5.5 | src/lab/deps.json, tools/npcwar-headless.mjs |
| src/world/airbase.js | AN AIR BASE, ANYWHERE, WITH AEROPLANES ON IT. | 535 | 78% | Opus 5 | src/city/island_military.js, src/city/strategic.js +6 |
| src/systems/airframe.js | HOW AN AEROPLANE MOVES. | 534 | 100% | Opus 5 | games/bomb-survivor.html, src/core/studio.js +2 |
| src/lab/ingredients/person.js | lab ingredient "person": | 469 | 0% | Opus 5.5 | src/lab/deps.json, src/lab/ingredients/gun.js +2 |
| src/president/papers.js | THE PAGES OF THE PRESIDENT'S BRIEFING BOOK. | 441 | 0% | Opus 5.5 | src/city/president_book.js, src/city/president_dock.js +5 |
| src/workers/crowd-worker.js | compact off-screen prison society. | 439 | 100% | Opus 4.8 | src/entities/crowd.js, tools/merge-maps/crowd.json |
| src/city/armyrealm.js | GANG CITY'S WAR: THE HOST GLUE. | 432 | 0% | Opus 5.5 | src/battle/core/host.js, src/battle/settings.js +4 |
| src/units/vehicles/m35_truck.js | M35A2 2½-ton 6x6 cargo truck, "deuce and a half", with the M36 ring mount and an M2 .50 ov | 413 | 0% | Opus 5.5 | src/lab/deps.json, src/units/vehicles/fmtv.js |
| src/units/vehicles/maxxpro_mrap.js | NAVISTAR MaxxPro MRAP (Category I/II, USA), with the O-GPK gunner's turret and an M2 .50. | 394 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/vehicles/jltv.js | OSHKOSH L-ATV, the Joint Light Tactical Vehicle (M1278 Heavy Guns Carrier, USA), with a CR | 382 | 0% | Opus 5.5 | src/lab/deps.json, src/world/island_civic.js |
| src/lab/kits/eruption.js | lab kit "eruption": the whole eruption sequence (world/eruption.js on world/volcanofx.js,  | 368 | 0% | Opus 5.5 | disaster.html, index.html +6 |
| src/units/vehicles/hmmwv.js | M1151A1 HMMWV, up-armoured, with the O-GPK gunner's turret and an M2 .50 (USA; | 323 | 0% | Opus 5.5 | src/lab/deps.json, src/world/island_civic.js |
| src/core/interfaces.js | THE CONTRACTS INDEX. ** NOT LOADED. | 303 | 100% | Fable 5 | disaster.html, index.html +4 |
| src/lab/kits/tsunami.js | lab kit "tsunami": a coast, a slope, a street of real buildings and real cars, and the isl | 297 | 0% | Opus 5.5 | index.html, src/city/beach.js +10 |
| src/weapons/appearances/rifles.js | the service rifles that are not their weapon row's own model: | 296 | 1% | Opus 5.5 | src/battle/core/countries.js, src/battle/load.js +1 |
| src/lab/kits/hurricane.js | lab kit "hurricane": a small coast town in the path of a real systems/hurricane.js storm,  | 290 | 0% | Opus 5.5 | disaster.html, index.html +7 |
| src/modes/teammatch.js | THE MATCH: two sides, a clock, and a SWAP. | 289 | 100% | Opus 5 | src/core/studio.js, src/lab/deps.json |
| src/units/species/moose.js | THE MOOSE (Alces alces), as NPC War fights it. | 286 | 0% | Opus 5.5 | src/lab/deps.json, src/units/species/bison.js |
| src/president/holler.js | WHAT PEOPLE SAY, READ OFF WHAT HAPPENED. | 282 | 0% | Opus 5.5 | src/city/president_game.js, src/lab/deps.json +3 |
| src/systems/radarscope.js | A RADAR, NOT A MAP. WHY THIS IS NOT src/systems/minimap.js. | 276 | 100% | Opus 5 | src/core/studio.js, src/lab/deps.json |
| src/lab/kits/strike.js | lab kit "strike": a downtown under attack, on the game's real ordnance path. | 270 | 0% | Opus 5.5 | disaster.html, index.html +43 |
| src/president/ai.js | THE OTHER PRESIDENTS. | 260 | 0% | Opus 5.5 | artifacts/prison-econ-wave/posse/report.html, disaster.html +59 |
| src/units/species/caribou.js | THE CARIBOU (Rangifer tarandus), as NPC War fights it. | 259 | 0% | Opus 5.5 | src/lab/deps.json, src/units/species/bison.js |
| src/units/vehicles/shahed_launcher.js | the Shahed-136 rack truck: | 258 | 0% | Opus 5.5 | src/lab/deps.json, src/units/vehicles/shahed_136.js |
| src/units/species/elk.js | THE ELK / WAPITI (Cervus canadensis), as NPC War fights it. | 244 | 0% | Opus 5.5 | src/lab/deps.json, src/units/species/bison.js |
| src/units/vehicles/fpv_drone.js | the FPV strike drone: | 239 | 0% | Opus 5.5 | src/lab/deps.json, src/units/kit/drone.js +1 |
| src/lab/kits/meteor.js | lab kit "meteor": systems/meteor.js on a small island of its own. | 236 | 0% | Opus 5.5 | disaster.html, index.html +7 |
| src/lab/kits/disaster-spectate.js | lab kit "disaster-spectate": | 223 | 0% | Opus 5.5 | src/lab/deps.json |
| src/lab/kits/sinkhole.js | lab kit "sinkhole": a cover-collapse sinkhole opens in a real street (world/sinkhole.js on | 218 | 0% | Opus 5.5 | disaster.html, index.html +6 |
| src/units/vehicles/shahed_136.js | HESA Shahed-136 (Russian service: | 215 | 0% | Opus 5.5 | src/lab/deps.json, src/units/kit/drone.js +1 |
| src/lab/kits/wildfire.js | lab kit "wildfire": systems/wildfire.js alone on a hillside. | 213 | 0% | Opus 5.5 | disaster.html, index.html +15 |
| src/lab/kits/flood-valley.js | lab kit "flood-valley": | 210 | 0% | Opus 5.5 | src/lab/deps.json, src/systems/flashflood.js |
| src/lab/kits/damage-fairness.js | lab kit "damage-fairness": | 205 | 0% | Opus 5.5 | src/lab/deps.json |
| src/lab/kits/detain.js | lab kit "detain": somebody is cuffed and taken in, and the body never pops out of existenc | 202 | 0% | Opus 5.5 | src/lab/deps.json |
| src/bootstrap.js | O1 compat shim (BUILD-PLAN.md Stage O; | 192 | 100% | Fable 5 | src/integrations/index.js, src/lab/deps.json +1 |
| src/lab/kits/leave.js | lab kit "leave": a person finishes his line and WALKS OUT. | 192 | 0% | untagged (after) | disaster.html, index.html +11 |
| src/lab/kits/window-break.js | lab kit "window-break": | 191 | 0% | Opus 5.5 | src/lab/deps.json |
| src/lab/kits/car-enter-drive.js | lab kit "car-enter-drive": | 185 | 0% | Opus 5.5 | src/lab/deps.json |
| src/lab/kits/collapse.js | lab kit "collapse": real buildings broken by the structural model (city/collapse.js): | 162 | 0% | Opus 5.5 | disaster.html, index.html +25 |
| src/lab/kits/football.js | lab kit "football": the President's military aide carrying the nuclear football, standing, | 161 | 0% | Opus 5.5 | src/lab/deps.json |
| src/workers/sqlitedb-worker.js | S5 (BUILD-PLAN.md Stage S): | 157 | 100% | Fable 5 | disaster.html, index.html +1 |
| src/lab/kits/quake.js | lab kit "quake": a street of real buildings of different structural types and real parked  | 155 | 0% | Opus 5.5 | disaster.html, index.html +13 |
| src/units/species/cheetah.js | the cheetah, Acinonyx jubatus. | 153 | 0% | untagged (after) | src/lab/deps.json, src/units/kit/felid.js |
| src/units/species/snow_leopard.js | the snow leopard, Panthera uncia. | 149 | 0% | untagged (after) | src/lab/deps.json, src/units/kit/felid.js |
| src/lab/kits/heli-roof.js | lab kit "heli-roof": from the street to the rooftop helipad and into the air, on the islan | 146 | 0% | Opus 5.5 | src/lab/deps.json |
| src/lab/kits/tornado.js | lab kit "tornado": a street of real houses, street trees and real parked cars, and ONE tor | 142 | 0% | Opus 5.5 | disaster.html, index.html +11 |
| src/lab/ingredients/car.js | lab ingredient "car": | 129 | 0% | Opus 5.5 | games/race.html, index.html +7 |
| src/lab/kits/humans.js | lab kit "humans": the people line-up a body rebuild is judged on, and the before / after h | 126 | 0% | Opus 5.5 | src/lab/deps.json |
| src/lab/kits/stair-drop.js | lab kit "stair-drop": | 123 | 0% | Opus 5.5 | src/lab/deps.json |
| src/games/_template.js | COPY THIS FILE to make a new game. | 117 | 74% | Fable 5 | src/lab/deps.json, src/world/cellblock.js |
| src/lab/ingredients/house.js | lab ingredient "house": | 115 | 1% | Opus 5.5 | disaster.html, index.html +9 |
| src/lab/kits/island.js | lab kit "island": the Natural Disaster island, built whole (CBZ.buildDisasterArena: | 108 | 0% | Opus 5.5 | games/warlord.html, src/lab/deps.json +3 |
| src/battle/core/realm.js | ONE SIM, ANY PAGE. NPC War's sim (src/battle/*.js: | 107 | 0% | Opus 5.5 | src/battle/convoyhost.js, src/battle/core/host.js +9 |
| src/lab/kits/dismiss.js | lab kit "dismiss": let go of a man who works for you, and watch him leave. | 107 | 0% | Opus 5.5 | src/lab/deps.json |
| src/city/armypage.js | GANG CITY'S PAGE LAYER FOR THE BATTLE SIM. | 103 | 0% | Opus 5.5 | src/city/army.js, src/city/armyrealm.js +4 |
| src/lab/kits/building.js | lab kit "building": one facade grammar on one real lot, inside a real footway and carriage | 101 | 0% | Opus 5.5 | disaster.html, index.html +19 |
| src/units/species/black_bear.js | the American black bear, Ursus americanus. | 90 | 0% | untagged (after) | src/lab/deps.json, src/units/species/brown_bear.js |
| src/units/vehicles/switchblade_600.js | AeroVironment Switchblade 600, the anti-armour loitering munition (USA; | 89 | 0% | Opus 5.5 | src/lab/deps.json, src/units/kit/drone.js +1 |
| src/units/species/polar_bear.js | the polar bear, Ursus maritimus. | 87 | 0% | untagged (after) | src/lab/deps.json, src/units/species/brown_bear.js |
| src/lab/kits/asset.js | lab kit "asset": THE TURNTABLE. | 84 | 0% | Opus 5.5 | src/lab/deps.json |
| src/world/water_pages.js | A PAGE'S OWN SEA, SHADED BY THE ONE WATER. | 80 | 0% | Opus 5.5 | src/core/studio.js, src/lab/deps.json +1 |
| src/lab/kits/car-chair.js | lab kit "car-chair": a real car (city/vehicles.js model on city/cardyn.js's chassis) drive | 79 | 0% | Opus 5.5 | src/lab/deps.json |
| src/lab/ingredients/gun.js | lab ingredient "gun": | 74 | 0% | Opus 5.5 | games/warlord.html, index.html +7 |
| src/lab/ingredients/building.js | lab ingredient "building": | 73 | 0% | Opus 5.5 | disaster.html, index.html +18 |
| src/lab/kits/person-chair.js | lab kit "person-chair": | 68 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/vehicles/switchblade_300.js | AeroVironment Switchblade 300 (Block 20), the small anti-personnel loitering munition (USA | 67 | 0% | Opus 5.5 | src/lab/deps.json, src/units/kit/drone.js |
| src/lab/kits/suit-studio.js | lab kit "suit-studio": | 65 | 0% | Opus 5.5 | src/lab/deps.json |
| src/lab/kits/people.js | lab kit "people": a casting line-up. | 64 | 0% | Opus 5.5 | disaster.html, index.html +20 |
| src/lab/kits/touch-fire.js | lab kit "touch-fire": | 63 | 0% | Opus 5.5 | src/lab/deps.json |
| src/lab/ingredients/island.js | lab ingredient "island": | 62 | 0% | Opus 5.5 | games/warlord.html, src/lab/deps.json +3 |
| src/lab/kits/standoff.js | lab kit "standoff": a gun pointed at a person, and what the person does. | 62 | 0% | Opus 5.5 | src/lab/deps.json |
| src/lab/ingredients/player.js | lab ingredient "player": | 61 | 0% | Opus 5.5 | disaster.html, games/battle.html +33 |
| css/portal.css |  | 59 | 0% | untagged (after) | tools/build-web-release.mjs, tools/portal-view.mjs |
| src/lab/ingredients/street.js | lab ingredient "street": | 59 | 0% | Opus 5.5 | src/lab/deps.json, tools/lab/README.md |
| src/lab/ingredients/chair.js | lab ingredient "chair": | 58 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/barracuda.js | the great barracuda as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/bighorn_sheep.js | the bighorn sheep as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/bull_shark.js | the bull shark as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/cottontail_rabbit.js | the cottontail rabbit as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/cow.js | the cow as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/dolphin.js | the dolphin as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/fish.js | the mackerel as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/giraffe.js | the giraffe as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/goat.js | the goat as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json, src/units/species/mountain_goat.js |
| src/units/species/great_white_shark.js | the great white shark as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/hammerhead_shark.js | the great hammerhead as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/humpback_whale.js | the humpback whale as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/jackrabbit.js | the jackrabbit as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/manta_ray.js | the giant manta ray as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/marlin.js | the blue marlin as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/megalodon.js | the megalodon as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/mountain_goat.js | the mountain goat as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/orca.js | the orca as NPC War fights it. | 38 | 0% | Opus 5.5 | disaster.html, docs/Natural-Disaster-Survival-App-Store-readiness-2026-08-21.html +19 |
| src/units/species/pig.js | the pig as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/raccoon.js | the raccoon as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/sardine.js | the sardine as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/sea_turtle.js | the green sea turtle as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/sheep.js | the sheep as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json, src/units/species/bighorn_sheep.js |
| src/units/species/snowshoe_hare.js | the snowshoe hare as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/tuna.js | the bluefin tuna as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/white_stag.js | the white stag as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/whitetail_deer.js | the whitetail deer as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/wild_boar.js | the wild boar as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/zebra.js | the zebra as NPC War fights it. | 38 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/chicken.js | the chicken as NPC War fights it. | 36 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/white_lion.js | the white lion, as NPC War fights it. | 36 | 0% | untagged (after) | src/lab/deps.json, src/units/species/lion.js |
| src/lab/ingredients/tree.js | lab ingredient "tree": | 33 | 0% | Opus 5.5 | disaster.html, index.html +18 |
| src/units/species/dog.js | the dog as NPC War fields it. | 30 | 0% | Opus 5.5 | src/city/dogmodel.js, src/lab/deps.json |
| src/units/species/gray_wolf.js | the gray wolf (Canis lupus) as NPC War fields it. | 24 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/arctic_wolf.js | the Arctic wolf (Canis lupus arctos) as NPC War fields it. | 23 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/coyote.js | the coyote (Canis latrans) as NPC War fields it. | 23 | 0% | Opus 5.5 | src/lab/deps.json |
| src/units/species/red_fox.js | the red fox (Vulpes vulpes) as NPC War fields it. | 23 | 0% | Opus 5.5 | src/lab/deps.json |
| src/lab/kits/chair-tip.js | lab kit "chair-tip": one loose chair, shoved by hand through the real pushables tip() path | 21 | 0% | Opus 5.5 | src/lab/deps.json |
| src/integrations/index.js | module-world integrations registry. | 16 | 63% | Fable 5 | src/bootstrap.js, src/lab/deps.json |
| src/city/slice_manifest.js | GENERATED by tools/city-slice-trace.mjs — do not edit. | 8 | 0% | Opus 5.5 | src/city/lowport_harbour.js, src/city/mode.js +9 |
| src/lab/kits/empty.js | lab kit "empty": the bare lab world (floor, sky, lights, the real config + frame loop) and | 8 | 0% | Opus 5.5 | src/lab/deps.json |

## Every Gang City file, oldest first

Sorted by old line count. "first written" is the model behind the oldest line still in the file.

| file | what it is | lines | old | old share | first written | mostly by | last new-model edit |
|---|---|---:|---:|---:|---|---|---|
| src/city/buildings.js | every lot becomes a REAL, walkable place or an ABANDONED gang-run derelict. | 10,679 | 5,938 | 56% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/peds.js | the city's people, driven by ONE personality spectrum: | 8,510 | 5,870 | 69% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/city/vehicles.js | REAL traffic + the cars you steal, drive, garage and sell. | 8,978 | 5,451 | 61% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/wildlife.js | THE WILDLIFE + HUNTING ENGINE (RDR2-style). | 5,085 | 4,126 | 81% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/city/wildlife_tame.js | TAME ANY ANIMAL · RIDE THE BIG ONES. | 4,706 | 3,991 | 85% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/systems/fpsmode.js | FIRST-PERSON MODE. The armory now unlocks a compact shooter loadout instead of one flat de | 6,270 | 3,812 | 61% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/systems/predator.js | THE PREDATOR BLOCK. ONE shared answer to "something is hunting you, and then it takes you. | 4,783 | 3,296 | 69% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/city/gangs.js | the factions that own the ABANDONED blocks. | 3,421 | 3,231 | 94% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/entities/character.js | the human body + a layered PROCEDURAL animation rig: | 10,495 | 3,173 | 30% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/govcomplex.js | SEATS OF POWER. The complexes that DO NOT FIT INSIDE A CITY BLOCK, placed on their own lan | 7,041 | 3,060 | 43% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/police.js | the POLICE, now a real force that polices the whole city, not just you. | 4,055 | 2,994 | 74% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/world/water_hulls.js | THE MARINE HULL REGISTRY + the fleet. | 3,830 | 2,870 | 75% | Opus 4.8 | Fable 5.1 | 2026-12-01 |
| src/city/interior_programs.js | THE INTERIOR ARCHETYPE KIT (intentionality doctrine, owner mandate). | 9,003 | 2,869 | 32% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/entities/ai.js | the "give NPCs life" brain. | 4,991 | 2,845 | 57% | Opus 4.8 | Opus 5.5 | 2026-11-25 |
| src/systems/fullmap.js | shared full-screen navigation map. | 3,561 | 2,703 | 76% | Opus 4.8 | Opus 5 | 2026-12-01 |
| src/city/yachts.js | THE SUPERYACHT CLASS + THE SMALL-CRAFT FLEET OWNER (2026-07-29, verbatim): | 2,693 | 2,486 | 92% | Fable 5 | Opus 5 | 2026-12-01 |
| src/city/island_airport.js | THE AIRPORT ISLAND (archipelago landmass). | 2,987 | 2,353 | 79% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/city/biome_snow.js | THE SNOWY MOUNTAIN RANGE biome. | 3,235 | 2,340 | 72% | untagged (before) | Fable 5 | 2026-12-01 |
| src/city/strategic.js | STRATEGIC WEAPONS (part 2): | 3,214 | 2,303 | 72% | Opus 4.8 | Fable 5 | 2026-10-28 |
| src/city/piracy.js | A PERSON IS WORTH SOMETHING TO SOMEBODY. | 2,354 | 2,262 | 96% | Fable 5 | Opus 5 | 2026-10-22 |
| src/city/outfits.js | THE WARDROBE: clothing stops being random color noise and becomes IDENTITY, STATUS and DIS | 3,037 | 2,244 | 74% | untagged (before) | Opus 5.5 | 2026-12-01 |
| src/city/wildlife_orca.js | THE ORCA: markings, the pod, and the blow. | 2,460 | 2,244 | 91% | Opus 5 | Opus 5 | 2026-11-22 |
| src/city/aircraft.js | police AIR support. The police searchlight chopper (3+ stars) lives in police.js. | 2,992 | 2,224 | 74% | Opus 4.8 | Opus 5 | 2026-10-29 |
| src/city/aigoals.js | PURPOSE for the crowd (a real utility-AI need layer) The ped brain (city/peds.js) WANDERS  | 2,283 | 2,217 | 97% | Opus 4.8 | Opus 4.8 | 2026-10-14 |
| src/systems/physics.js | player movement, gravity, and circle-vs-box collision resolution against the world collide | 3,339 | 2,162 | 65% | Opus 4.8 | Opus 5.5 | 2026-11-24 |
| src/city/presidency.js | THE PRESIDENT MODE: one spine over organs that already exist. | 3,517 | 2,153 | 61% | Fable 5 | Opus 5.5 | 2026-11-22 |
| src/world/cellblock.js | THE CELL WING. Not set dressing: | 3,459 | 2,143 | 62% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/clothes.js | PAINTED CLOTHING: garment structure is PAINTED onto small shared CanvasTextures (the Minec | 4,331 | 2,125 | 49% | untagged (before) | Opus 5.5 | 2026-12-01 |
| src/city/props.js | traffic infrastructure plus an opt-in legacy street-prop layer and shared billboard-label  | 4,407 | 2,115 | 48% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/campaign.js | THE CONTRACT: canonical hitman campaign. | 2,174 | 2,109 | 97% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/city/arena_fights.js | IRONJAW ARENA: a real, walk-in fight complex. | 2,263 | 2,050 | 91% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/city/continent.js | THE LAND. One country, built to the WORLD PLAN. | 3,769 | 2,043 | 54% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/systems/gore.js | cinematic, visceral death gore for BOTH games. | 7,228 | 2,004 | 28% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/systems/impactbus.js | THE ORDNANCE BUS. OWNER DOCTRINE (CLAUDE.md, THE BLOCK LAW): | 2,106 | 1,953 | 93% | Opus 4.8 | Opus 5 | 2026-10-11 |
| src/systems/camera.js | third-person follow camera. | 2,372 | 1,911 | 81% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/city/playeraircraft.js | THE AIRPOWER YOU FLY YOURSELF. | 2,715 | 1,909 | 70% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/city/marine_predation.js | THE SEA EATS ITSELF. FOUR OWNER ASKS, ONE BLOCK: | 2,437 | 1,876 | 77% | Fable 5 | Opus 5 | 2026-12-01 |
| src/city/roadrules.js | WHAT ROAD AM I ON, WHAT IS IT POSTED AT, AND — IS AMBIENT TRAFFIC ALLOWED ON IT. | 2,103 | 1,874 | 89% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/city/origins.js | CHARACTER ORIGINS: 3 opening scenes for CITY mode. | 2,418 | 1,823 | 75% | Fable 5 | Fable 5 | 2026-10-22 |
| src/city/wildlife_shark.js | THE SHARK: numbers, depth, and THE FIN. | 2,273 | 1,775 | 78% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/world/water_underwater.js | BEING IN THE WATER, not on it. | 2,266 | 1,714 | 76% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/city/creature_combat.js | shared animal-combat system (CBZ) -------------------------------------------------------- | 1,783 | 1,702 | 95% | Opus 4.8 | Opus 5 | 2026-12-01 |
| src/city/candidacy.js | RUNNING FOR OFFICE. The producer city/elections.js named in its own comments and nobody ev | 1,700 | 1,698 | 100% | Opus 4.8 | Opus 5 | 2026-09-29 |
| src/city/bank.js | MERIDIAN TRUST: the walk-in branch + the LOAN ENGINE. | 2,815 | 1,690 | 60% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/city/playercars.js | promoted player-car visuals. | 3,988 | 1,663 | 42% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/arena_venue.js | IRONJAW ARENA: THE BUILDING. | 1,900 | 1,662 | 87% | Opus 4.8 | Opus 5 | 2026-12-01 |
| src/systems/touch.js | iPad / phone controls (TOUCH_V2). | 1,917 | 1,651 | 86% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/city/contracts.js | THE JOB BOARD. What your outfit actually asks you to do. | 1,629 | 1,624 | 100% | Opus 4.8 | Opus 5 | 2026-09-29 |
| src/world/terrain_overhaul.js | SOLID MOUNTAINS + EROSION V3. | 1,827 | 1,614 | 88% | Fable 5 | Fable 5 | 2026-12-01 |
| src/config.js | CELL BLOCK Z — config.js Global namespace + all tunable constants in one place. | 1,912 | 1,550 | 81% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/city/captain.js | THE CAPTAIN: a boat, a crew, and the sea as a career. | 1,600 | 1,543 | 96% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/city/occupy.js | THE OCCUPIED-STRUCTURE BLOCK. | 1,635 | 1,503 | 92% | Fable 5 | Opus 5 | 2026-11-22 |
| src/city/economy.js | money, items, the city inventory, the buy/sell layer, and the REALISTIC market: | 1,612 | 1,500 | 93% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| src/city/itemicons.js | WHAT A THING IN YOUR BAG *IS*. | 1,755 | 1,483 | 85% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/city/structural.js | THE BUILDING STRUCTURAL LEDGER. | 1,798 | 1,458 | 81% | Fable 5 | Opus 5 | 2026-10-29 |
| src/systems/audio.js | local recorded-sample audio for every mode. | 1,892 | 1,449 | 77% | Opus 4.8 | untagged (before) | 2026-12-01 |
| src/city/boarding.js | A DOOR IS A DOOR, AND A PASSENGER IS A PERSON. | 2,197 | 1,434 | 65% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/city/power.js | THE PROTECTION LAYER. | 1,495 | 1,424 | 95% | Fable 5 | Opus 5 | 2026-11-22 |
| src/city/cockpit.js | THE COCKPIT GRAMMAR. One vocabulary of eight parts that every airframe in the game dresses | 1,594 | 1,418 | 89% | Opus 4.8 | Opus 5 | 2026-10-22 |
| src/systems/combat_iq.js | HOW WELL A PERSON FIGHTS. | 1,563 | 1,382 | 88% | Opus 4.8 | Fable 5 | 2026-10-20 |
| src/city/social.js | relationships, family, and hostages. | 1,517 | 1,380 | 91% | Opus 4.8 | untagged (before) | 2026-10-22 |
| src/city/marina.js | THE MARINA + THE BERTH BLOCK (WP-3) OWNER WANT ---------- "I want water to be real, BOATS  | 1,916 | 1,368 | 71% | Opus 4.8 | Opus 5 | 2026-12-01 |
| src/systems/economy.js | cigarettes (the currency), an inventory of contraband items, and the four social actions e | 1,641 | 1,347 | 82% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/city/interact.js | every street verb, registered into the ONE interaction registry (city/interactions.js · CB | 1,586 | 1,339 | 84% | Opus 4.8 | Fable 5 | 2026-11-23 |
| src/city/cockpit_shapes.js | THE FURNITURE: the physical cockpit you sit inside, for every airframe class, built from O | 1,389 | 1,334 | 96% | Opus 4.8 | Opus 5 | 2026-10-22 |
| src/city/racket.js | THE STORE RACKET: rob it or run it. | 1,370 | 1,324 | 97% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/city/crashfx.js | the shared IMPACT + BLAST + STRUCTURAL-RUIN picture. | 2,772 | 1,312 | 47% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/city/factions.js | THE ROLE LAYER. Who the player IS, and who pays them. | 1,297 | 1,294 | 100% | Opus 4.8 | Opus 5 | 2026-09-29 |
| src/city/shops.js | WHAT A COUNTER IS: the one way goods change hands, what you can ask the person behind it,  | 1,654 | 1,277 | 77% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/city/swim.js | BEING IN THE WATER (the WATER V2 swimmer). | 1,507 | 1,262 | 84% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/systems/weather.js | Dynamic weather. Rain that comes and goes: | 1,384 | 1,243 | 90% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/systems/wounds.js | THE BODY CARRIES THE HITS (universal gore). | 6,056 | 1,240 | 20% | Opus 4.8 | Opus 5.5 | 2026-11-25 |
| src/city/biome_forest.js | THE FOREST BIOME (archipelago landmass). | 1,557 | 1,232 | 79% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| src/warlord/camo.js | THE CAMOUFLAGE LIBRARY. | 1,326 | 1,200 | 90% | Opus 5 | Opus 5 | 2026-10-26 |
| src/city/careers.js | the many ways to make money. | 1,363 | 1,187 | 87% | Opus 4.8 | untagged (before) | 2026-11-22 |
| src/world/groundshaft.js | THE GROUND OPENS, AND IT IS THE SAME HOLE EVERYWHERE. | 2,036 | 1,180 | 58% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/games/ocean.js | DEAD WATER, as a GAME PACKAGE. | 1,696 | 1,171 | 69% | Fable 5 | Fable 5 | 2026-11-22 |
| src/city/biome_desert.js | THE DESERT (an open archipelago biome). | 1,639 | 1,167 | 71% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/core/sky.js | THE SKY AND THE EDGE OF THE WORLD. | 1,296 | 1,156 | 89% | Opus 4.8 | untagged (before) | 2026-12-01 |
| src/city/campaign_ui.js | the diegetic campaign phone + dialogue surface. | 1,635 | 1,151 | 70% | Fable 5 | Fable 5 | 2026-10-28 |
| src/city/wanted.js | the 5-star WANTED system, RDR2-style: | 2,650 | 1,131 | 43% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/statecraft.js | HOLDING OFFICE: the powers of the seat, and the two-way wire to the army. | 1,218 | 1,126 | 92% | Opus 4.8 | Opus 5 | 2026-10-14 |
| src/city/crashdeform.js | REAL crash deformation: | 1,207 | 1,103 | 91% | Opus 4.8 | untagged (before) | 2026-10-20 |
| src/city/inventory.js | THE THINGS YOU DROP, STASH AND CARRY OUT. | 1,417 | 1,089 | 77% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/systems/quadruped_ragdoll.js | VERLET CORPSE PHYSICS FOR ANIMALS (CBZ) -------------------------------------------------- | 1,156 | 1,089 | 94% | Fable 5 | Fable 5 | 2026-11-01 |
| src/city/combat.js | the city's MELEE + the weapon-acquisition bridge. | 1,702 | 1,071 | 63% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/civic.js | THE CIVIC DESK. buildings_civic.js put seven government buildings in the world and furnish | 1,107 | 1,065 | 96% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/city/civilwar.js | Stage X, step X6b: CIVIL WAR — the polity literally fractures, and fights itself through P | 1,075 | 1,059 | 99% | Fable 5 | Fable 5 | 2026-10-08 |
| src/city/traffic.js | the ROAD SYSTEM brain: | 1,546 | 1,041 | 67% | Opus 4.8 | Opus 4.8 | 2026-10-29 |
| src/city/garrison.js | A STATIONED JOB IS A JOB THAT REQUIRES YOU TO BE SOMEWHERE. | 1,127 | 1,031 | 91% | Opus 5 | Opus 5 | 2026-11-22 |
| src/city/kinship.js | THE PEOPLE YOU CAN SEE BELONG TO EACH OTHER. | 1,064 | 1,022 | 96% | untagged (before) | Fable 5 | 2026-10-22 |
| src/systems/reactions.js | Hit reactions. Whenever an actor (guard / warden / npc) loses HP between frames we read it | 1,180 | 1,010 | 86% | Opus 4.8 | untagged (before) | 2026-12-01 |
| src/world/sea_craft.js | SMALL CRAFT IN ANY MODE, AND WHAT A SHARK DOES TO ONE. | 2,515 | 1,009 | 40% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/city/level.js | THE STREET READS YOU: | 1,020 | 1,004 | 98% | Fable 5 | Opus 5 | 2026-10-09 |
| src/sim/hyperinflation.js | Stage M, step M6: HYPERINFLATION (final money step). | 995 | 995 | 100% | Opus 4.8 | Fable 5 | never |
| src/systems/ape_combat.js | THE APE FIGHTS LIKE AN APE (CBZ) --------------------------------------------------------- | 1,031 | 994 | 96% | Opus 4.8 | Opus 5 | 2026-10-11 |
| src/city/take.js | TAKE — A TAKE IS A TRANSFER, NOT A ROLL. | 993 | 993 | 100% | Fable 5 | Opus 5 | never |
| src/city/elections.js | Stage P, step P4: THE 7-DAY MAYORAL CYCLE (+ governor/president generalizations) — REPLACE | 1,057 | 988 | 93% | Fable 5 | Fable 5 | 2026-10-08 |
| src/world/water_impact.js | THE WATER IMPACT BUS. | 1,153 | 987 | 86% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/city/vips.js | THE PROTECTED CLASS: really-high-level NPCs w/ entourages. | 1,103 | 975 | 88% | Opus 4.8 | untagged (before) | 2026-11-22 |
| src/city/modshop.js | THE MOD GARAGE / WAR-MACHINE WORKSHOP. | 1,598 | 969 | 61% | Opus 4.8 | Opus 4.8 | 2026-11-22 |
| src/world/roombuild.js | the ROOM helper. Two layers: | 962 | 958 | 100% | Opus 4.8 | Opus 5 | 2026-09-29 |
| src/world/mountain_detail.js | THE GEOLOGY KIT (one shared erosion / strata / snow-cover language for every real surface  | 1,058 | 946 | 89% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/city/migration.js | Stage P, step P9: MIGRATION — policy per country, individual migration evaluation, brain d | 936 | 936 | 100% | Fable 5 | Fable 5 | never |
| src/city/vehicle_hold.js | THE WALK-IN HOLD: a ROOM inside a vehicle. | 935 | 932 | 100% | Opus 4.8 | Fable 5 | 2026-09-29 |
| src/city/bunkers.js | HARDENED BUNKERS (the strategic-weapons layer, part 1). | 1,831 | 927 | 51% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/city/turf.js | the GANG TAKEOVER meta (the POINT of Gang City). | 966 | 924 | 96% | Opus 4.8 | untagged (before) | 2026-11-22 |
| src/world/detail_kit.js | THE WORLD-DRESSING TOOLKIT (layer 1 of 5). | 1,066 | 911 | 85% | Opus 4.8 | Opus 5 | 2026-12-01 |
| src/city/aircraftimpact.js | THE PLANE-INTO-BUILDING CATASTROPHE. | 1,456 | 910 | 63% | Opus 4.8 | Opus 5 | 2026-10-22 |
| src/city/tsunami.js | THE SEA COMES ASHORE, IN THE REAL WORLD. | 942 | 910 | 97% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/systems/lightningfx.js | a lightning strike that looks like LIGHTNING. | 925 | 908 | 98% | Fable 5 | Opus 5 | 2026-11-21 |
| src/city/loyalty.js | HIRE, ARM, and EARN the LOYALTY of your crew. | 905 | 898 | 99% | Fable 5 | Opus 5 | 2026-09-29 |
| src/systems/prisonschedule.js | THE PRISON DAY. A real 24-hour day on the world's own sun (core/daynight.js: | 2,184 | 897 | 41% | Fable 5 | Opus 5.5 | 2026-11-23 |
| src/sim/bonds.js | Stage M, step M5: BONDS. | 891 | 891 | 100% | Opus 4.8 | Fable 5 | never |
| src/world/wildnature.js | WILD NATURE SCATTER (the lush backdrop). | 1,680 | 891 | 53% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/officials.js | Stage P, step P2: MAYOR ROSA VALE AS A REAL, SCHEDULED, GUARDED, ASSASSINABLE NPC + THE SU | 934 | 870 | 93% | Fable 5 | Fable 5 | 2026-11-22 |
| src/city/militia.js | Stage P, step P7: MILITIA — the escalation rung of the ONE PROTECTOR SYSTEM (city/protecti | 871 | 869 | 100% | Fable 5 | Fable 5 | 2026-09-29 |
| src/city/demolition.js | PERSISTENT BUILDING DESTRUCTION. | 1,159 | 857 | 74% | Opus 4.8 | Fable 5 | 2026-10-31 |
| src/city/insurance.js | INSURANCE. A real trade, a real ladder, a real office whose desks have people at them in t | 865 | 855 | 99% | Fable 5 | Opus 5 | 2026-10-09 |
| src/city/childhood.js | GROWING UP. The half of the family sim that was missing: | 857 | 846 | 99% | Opus 4.8 | Opus 5 | 2026-09-30 |
| src/city/zillow.js | the city-wide property + business MARKET (the ledger). | 1,129 | 842 | 75% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| src/systems/actorweapons.js | visible actor-carried guns + muzzle sockets. | 2,664 | 836 | 31% | Opus 4.8 | Opus 5.5 | 2026-11-23 |
| src/city/gigs.js | the PLAYER GIG ENGINE. | 846 | 834 | 99% | Opus 4.8 | Opus 4.8 | 2026-09-29 |
| src/city/airside.js | THE AIRPORT'S OWN TRAFFIC. | 1,370 | 823 | 60% | Opus 4.8 | Opus 5 | 2026-12-01 |
| src/systems/predator_anim.js | THE LAND BODY LAYER (CBZ) ---------------------------------------------------------------- | 823 | 823 | 100% | Opus 5 | Opus 5 | never |
| src/city/cashstore.js | CASH_STORE_V1: THE PLACE THE MONEY BECOMES YOURS. | 893 | 821 | 92% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/core/mission.js | THE MISSION BLOCK: one objective primitive for the whole game. | 825 | 820 | 99% | Fable 5 | Opus 5 | 2026-12-01 |
| src/world/gunroom.js | THE GUN ROOM. The locked armory with physical weapon-rack slots, and the spine of the whol | 1,428 | 817 | 57% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/regimes.js | Stage P, step P6: THE REGIME STATE MACHINE + first effects (fascist curfew, communist pric | 819 | 809 | 99% | Opus 4.8 | Fable 5 | 2026-10-22 |
| src/net/sqlitedb.js | S5 (BUILD-PLAN.md Stage S): | 842 | 808 | 96% | Fable 5 | Fable 5 | 2026-10-12 |
| src/world/water_spec.js | THE ONE WATER. What the sea is, written once and read by everything: | 4,029 | 805 | 20% | untagged (before) | Opus 5.5 | 2026-12-01 |
| src/systems/lockon.js | MISSILE LOCK-ON. TWO player-facing systems, one file, both flag-gated: | 812 | 802 | 99% | Opus 4.8 | Fable 5 | 2026-09-28 |
| src/city/propuse.js | PROPS WITH PURPOSE: every chair/bench/couch is SITTABLE and every bed is SLEEPABLE (owner  | 1,001 | 801 | 80% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/systems/touch_vehicle.js | contextual TOUCH controls for driving and flying (iPad/phone). | 1,039 | 800 | 77% | Fable 5 | Fable 5 | 2026-10-29 |
| src/world/adminwing.js | ADMINISTRATION, AND A WARDEN WHO LIVES SOMEWHERE. | 1,877 | 800 | 43% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/city/polwar.js | Stage P, step P8: STATE/COUNTRY WARS — generalizing the gang-war machinery (city/gangs.js) | 982 | 794 | 81% | Fable 5 | Fable 5 | 2026-10-11 |
| src/city/crown.js | Stage P, step P6b: THE CROWN AS A BLOODLINE. | 788 | 788 | 100% | Fable 5 | Fable 5 | never |
| src/city/militaryvehicles.js | STEAL THE HARDWARE: every tank, chopper, jet and truck on the bases is a LIVE, DRIVABLE ma | 1,335 | 788 | 59% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/entities/crowd.js | bounded real inmates + mathematical society tier. | 932 | 787 | 84% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| src/entities/pedinstance.js | SHADOW-RIG INSTANCING for full-rig people. | 1,942 | 785 | 40% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/systems/baseclaim.js | CBZ.baseClaim: OWNERSHIP (B6, BUILD-PLAN Stage B). | 783 | 783 | 100% | Fable 5 | Fable 5 | never |
| src/city/bailout.js | STEPPING OUT OF A FLYING AIRCRAFT. | 819 | 778 | 95% | Opus 4.8 | Fable 5 | 2026-11-23 |
| src/sim/inflation.js | Stage M, step M4: INFLATION. | 780 | 778 | 100% | Opus 4.8 | Fable 5 | 2026-09-29 |
| src/city/biome_farmland.js | THE MASSIVE FARMLAND BIOME. | 1,138 | 777 | 68% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| src/systems/navgrid.js | CBZ.navGrid: ONE WALKABILITY GRID, ONE A*, AND THE FOLLOWER THAT TURNS A GOAL INTO A WALK. | 1,248 | 775 | 62% | Opus 4.8 | Opus 5 | 2026-12-01 |
| src/systems/prisontiers.js | FOUR SECURITY LEVELS OVER ONE COMPOUND. | 871 | 771 | 89% | Fable 5 | Fable 5 | 2026-11-22 |
| src/sim/forex.js | Stage M, step M2: THE FOREX MARKET. | 832 | 769 | 92% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/world/materials.js | material factory, box helper, textures. | 1,315 | 763 | 58% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/wildlife_traits.js | EVERY ANIMAL IS AN INDIVIDUAL. | 765 | 762 | 100% | Fable 5 | Opus 5 | 2026-09-27 |
| src/city/cockpit_panel.js | THE GLASS: every instrument face in the game, drawn with 2D canvas primitives, in ONE plac | 833 | 758 | 91% | Fable 5 | Opus 5 | 2026-10-22 |
| src/world/water_float.js | THE FLOAT BLOCK. ONE buoyancy primitive that EVERYTHING that touches water rides: | 824 | 753 | 91% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/sim/centralbank.js | Stage M, step M3: THE CENTRAL BANK. | 751 | 751 | 100% | Fable 5 | Fable 5 | never |
| src/city/waterfield.js | ONE WATER TRUTH FOR RENDERING + GAMEPLAY. | 1,092 | 747 | 68% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/city/millionaires.js | THE MONEYED CLASS: make the world richer for a rich player, and give millions of dollars s | 769 | 746 | 97% | Opus 4.8 | Opus 4.8 | 2026-11-22 |
| src/systems/detection.js | the WANTED / HEAT system. | 1,154 | 746 | 65% | Opus 4.8 | Opus 4.8 | 2026-11-23 |
| src/city/gangops.js | GANGS DO THINGS (C8: the WHY behind held turf). | 792 | 740 | 93% | Opus 4.8 | Opus 4.8 | 2026-09-29 |
| src/city/airtraffic.js | AMBIENT CIVILIAN AIR TRAFFIC. | 930 | 739 | 79% | Opus 4.8 | Fable 5 | 2026-10-20 |
| src/city/roleverbs.js | A ROLE IS A VERB, AND SO IS A THING ON THE STREET. | 816 | 738 | 90% | Opus 4.8 | Fable 5 | 2026-10-12 |
| src/systems/platforms_moving.js | THE MOVING PLATFORM PRIMITIVE WHY THIS EXISTS --------------- `CBZ.platforms` (config.js)  | 746 | 735 | 99% | Opus 4.8 | Opus 5 | 2026-09-29 |
| src/net/networld.js | the shared LIVING CITY. | 741 | 730 | 99% | Opus 4.8 | untagged (before) | 2026-09-28 |
| src/city/world.js | the GTA-style open CITY map. | 1,109 | 729 | 66% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/boatyard.js | THE BROKERAGE: buying, owning and anchoring a boat. | 874 | 723 | 83% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/games/military.js | FORT HALSTEAD · RESTRICTED AREA, as a GAME PACKAGE. | 1,368 | 722 | 53% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/world/prisonwings.js | THE COMPOUND GETS ITS REAL SIZE. | 1,830 | 721 | 39% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/systems/prisonrest.js | BODIES USE THE FURNITURE. | 767 | 718 | 94% | Fable 5 | Opus 5 | 2026-11-22 |
| src/city/furniture.js | THE ONE FURNITURE VOCABULARY (CBZ.furnish). | 1,316 | 715 | 54% | Opus 4.8 | Opus 5.5 | 2026-11-01 |
| src/systems/grapple.js | the survival player's hands, + body physics. | 1,078 | 706 | 65% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| css/mobile.css | on-screen touch controls + responsive HUD (TOUCH_V2 + TOUCH_VERB_PROMPTS + TOUCH_VEHICLE + | 825 | 705 | 85% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/city/ragdoll.js | verlet point-and-stick corpse physics. | 1,390 | 704 | 51% | Opus 4.8 | Opus 5.5 | 2026-11-10 |
| src/systems/capture.js | what happens to your BODY in the prison: | 2,321 | 699 | 30% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/family.js | HOUSES THAT MATTER: pools + the people in them. | 722 | 694 | 96% | Opus 4.8 | Fable 5 | 2026-09-29 |
| src/city/playergang.js | YOUR GANG, IN THE WORLD. | 1,869 | 682 | 36% | Opus 4.8 | Fable 5.2 | 2026-11-22 |
| src/sim/corporations.js | Stage E, step E7: THE FULL 8-COMPANY ROSTER. | 682 | 681 | 100% | Fable 5 | Fable 5 | 2026-09-29 |
| src/core/batch.js | one-time static geometry batcher. | 2,172 | 673 | 31% | Opus 4.8 | untagged (after) | 2026-12-01 |
| src/core/packages.js | GAME PACKAGES: the city as a game engine. | 768 | 668 | 87% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/entities/npclife.js | reusable NPC profiles, placement and attachment. | 726 | 667 | 92% | Opus 4.8 | untagged (before) | 2026-11-22 |
| src/city/buildings_civic.js | the MASONRY + CIVIC building grammar. | 1,394 | 664 | 48% | Opus 4.8 | Opus 5.5 | 2026-09-30 |
| src/city/president_regime.js | THE FALL IS VISIBLE ON THE BUILDING. | 730 | 662 | 91% | Fable 5.1 | Fable 5.1 | 2026-09-30 |
| src/city/towngen.js | a REUSABLE per-biome TOWN generator. | 1,476 | 662 | 45% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/scenedirector.js | THE SCENE DIRECTOR (SCENE-1) OWNER WANT / WHY ---------------- A city should AMBUSH you wi | 692 | 661 | 96% | Opus 4.8 | Opus 4.8 | 2026-09-29 |
| src/city/worldmap.js | THE ARCHIPELAGO REGISTRY. | 1,103 | 660 | 60% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| css/campaign.css | diegetic campaign handset + character dialogue. | 768 | 646 | 84% | Fable 5 | Fable 5 | 2026-11-22 |
| src/weapons/weapon-data.js | tuning data + run weapon inventory. | 688 | 646 | 94% | Opus 4.8 | untagged (before) | 2026-11-22 |
| src/systems/childsafe.js | CHILDREN ARE NOT TARGETS. | 653 | 645 | 99% | Fable 5 | Opus 5 | 2026-10-09 |
| src/city/death.js | cinematic WASTED deaths + hospital respawn, and the BUSTED → jail fade. | 933 | 644 | 69% | Opus 4.8 | Opus 5.5 | 2026-10-13 |
| src/sim/stocks.js | Stage E, step E6: THE EXCHANGE. | 645 | 643 | 100% | Fable 5 | Fable 5 | 2026-09-29 |
| src/city/mode.js | the CITY (GTA-style) game mode. | 953 | 641 | 67% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/world/carfx.js | vehicle-only PBR materials + a cheap fake-reflection environment map. | 1,119 | 636 | 57% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/world/vegetation.js | shared scenery-scale vegetation geometry. | 1,318 | 634 | 48% | Opus 4.8 | Opus 5.5 | 2026-10-31 |
| src/world/terrain.js | PROCEDURAL BACKDROP TERRAIN. | 633 | 632 | 100% | Opus 4.8 | Opus 4.8 | 2026-11-22 |
| src/games/police.js | PRECINCT 13: GET YOUR BOY OUT, as a GAME PACKAGE. | 2,078 | 628 | 30% | Opus 4.8 | Fable 5.2 | 2026-11-22 |
| src/systems/state.js | screen/state machine, reset, win, and the button wiring for title / pause / win screens. | 848 | 628 | 74% | Opus 4.8 | Opus 5 | 2026-12-01 |
| src/systems/wildfire.js | THE WILDFIRE (CBZ.wildfire). | 2,725 | 623 | 23% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/entities/guards.js | patrolling guards: model, waypoints, AI, and the line-of-sight test that feeds the detecti | 1,701 | 618 | 36% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/expansion.js | the life-game island district. | 982 | 614 | 63% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/propertyvault.js | A VAULT YOU BOUGHT, ON LAND YOU BOUGHT. | 658 | 613 | 93% | Opus 4.8 | Fable 5.1 | 2026-11-01 |
| src/city/morgue.js | WHAT A DEATH LEAVES BEHIND, and who comes for it. | 621 | 612 | 99% | Fable 5 | Fable 5 | 2026-10-22 |
| src/city/squadai.js | SMART, TEAM-BASED NPC COMBAT (layered, never owns a ped). | 607 | 606 | 100% | Opus 4.8 | Opus 4.8 | 2026-09-27 |
| src/systems/prisonfriends.js | FRIENDSHIP IS OFFERED, NOT BROWSED. | 667 | 604 | 91% | Fable 5 | Fable 5 | 2026-11-22 |
| src/systems/interactions.js | the door, breaker box, security cameras, ventilation (unscrew the grille, crawl the duct), | 1,898 | 602 | 32% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/systems/prisondrops.js | WHAT A DEAD MAN LEAVES ON THE FLOOR. | 783 | 602 | 77% | Fable 5 | Fable 5 | 2026-11-23 |
| src/world/water_stability.js | HOW A HULL SITS IN MOVING WATER. | 961 | 599 | 62% | Fable 5 | Fable 5.1 | 2026-11-22 |
| src/world/hull_loft.js | CBZ.hullLoft: A HULL IS A LOFTED SURFACE. | 597 | 597 | 100% | Opus 4.8 | Fable 5.1 | never |
| src/world/water_wake.js | WHAT THINGS IN THE WATER DO TO IT. | 1,407 | 594 | 42% | Opus 4.8 | Fable 5.2 | 2026-12-01 |
| src/core/renderer.js | WebGL renderer, mounted into #game. | 755 | 590 | 78% | Opus 4.8 | Opus 5 | 2026-12-01 |
| src/city/seacrew.js | THE SHIP'S COMPANY OWNER: | 586 | 586 | 100% | Fable 5 | Opus 5 | never |
| src/systems/holsterprops.js | every gun VISIBLE on the player's body. | 796 | 583 | 73% | Fable 5 | Fable 5 | 2026-11-22 |
| src/city/cinematics.js | authored cinematic scenes with a scripted camera. | 726 | 579 | 80% | Fable 5 | Fable 5 | 2026-11-22 |
| src/world/prisonkit.js | THE COMPOUND'S OUTSIDE, BUILT OF REAL THINGS. | 1,697 | 577 | 34% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/island_military.js | THE MILITARY BASE ISLAND. | 1,070 | 572 | 53% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/city/protection.js | THE ONE PROTECTOR SYSTEM, and the President's Secret Service. | 2,530 | 569 | 22% | Fable 5 | Opus 5.5 | 2026-12-01 |
| css/hud.css | in-game heads-up display ============================================================ | 784 | 568 | 72% | Opus 4.8 | Opus 5.5 | 2026-11-21 |
| src/city/approval.js | Stage P, step P3: THE APPROVAL EQUATION (the Shift+P politics panel described below was re | 598 | 567 | 95% | Fable 5 | Fable 5 | 2026-10-12 |
| src/city/citynav.js | CBZ.cityNav: the SHARED navigation brain. | 623 | 566 | 91% | Opus 4.8 | Opus 4.8 | 2026-10-22 |
| src/city/elevators.js | VERTICAL ACCESS: elevators in the tallest towers + exterior fire-escape stairs on a few mi | 1,982 | 563 | 28% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/world/water_helm.js | REAL BOAT PHYSICS. A hull is not a car. | 567 | 557 | 98% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/city/itemassets.js | EVERY ITEM IS A REAL OBJECT. | 2,271 | 554 | 24% | Fable 5 | Opus 5.5 | 2026-11-01 |
| src/systems/airline.js | AEROPLANES THAT ACTUALLY GO SOMEWHERE. | 1,044 | 554 | 53% | Opus 5 | Opus 5 | 2026-10-22 |
| src/systems/pieces.js | the ENABLING ENGINE for player building (F4, MASTER-PLAN Part IV.1). | 591 | 551 | 93% | Fable 5 | Fable 5 | 2026-09-29 |
| src/sim/billionaires.js | Stage E, step E8: BILLIONAIRES AS PERSISTENT SHAREHOLDER NPCs. | 547 | 547 | 100% | Opus 4.8 | Fable 5 | never |
| src/city/housing.js | THE HOUSING MARKET (the WHY behind every job). | 557 | 546 | 98% | Opus 4.8 | Opus 4.8 | 2026-10-14 |
| src/city/tells.js | THE BODY LANGUAGE OF NUMBERS THAT ALREADY EXIST. | 542 | 542 | 100% | Fable 5 | Fable 5 | never |
| src/city/armor.js | HUMAN BODY ARMOR: the prop IS the stat. | 738 | 536 | 73% | Opus 4.8 | Opus 4.8 | 2026-10-11 |
| src/city/facade_kit.js | THE FACADE KIT: president-mode's grammar, opened up. | 1,274 | 518 | 41% | Opus 5 | Opus 5.5 | 2026-12-01 |
| src/city/schedule.js | DAILY TIMETABLES + the OFFLINE LEDGER (the LoD of the online). | 531 | 516 | 97% | Opus 4.8 | untagged (before) | 2026-09-29 |
| src/entities/npc.js | non-guard actors: inmates that wander the prison. | 760 | 516 | 68% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| src/systems/modecaps.js | THE MODE CAPABILITY BUS. | 544 | 510 | 94% | Opus 5 | Opus 5 | 2026-10-13 |
| src/city/polity.js | Stage P, step P1: THE JURISDICTION REGISTRY (country → state → city) + the WORLD-DAY count | 544 | 507 | 93% | Fable 5 | Fable 5 | 2026-10-12 |
| src/city/officejobs.js | the OFFICE-JOBS spine + the WHY that makes a working office matter. | 517 | 506 | 98% | Opus 4.8 | Opus 4.8 | 2026-09-27 |
| src/games/airport.js | REDEYE INTERNATIONAL, as a GAME PACKAGE. | 1,065 | 503 | 47% | Fable 5 | Fable 5 | 2026-11-22 |
| src/city/armored.js | AGENT BRINKS: the ARMORED CASH TRUCK heist target. | 750 | 498 | 66% | Opus 4.8 | Opus 4.8 | 2026-11-01 |
| src/city/worldstate.js | persistent city truth + event bus. | 663 | 497 | 75% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| src/sim/npcecon.js | Stage E, step E4: NPC CIRCULATION. | 496 | 495 | 100% | Fable 5 | Fable 5 | 2026-09-29 |
| src/systems/intimidate.js | CBZ.intimidate "Logic in the NPCs": | 599 | 495 | 83% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/city/dialogue.js | THE TWO-CHOICE LAW. Every conversation is a line and exactly two answers. | 563 | 490 | 87% | Opus 4.8 | Fable 5 | 2026-10-11 |
| src/city/relations.js | Stage X, step X6: THE AFFINITY MATRIX. | 490 | 488 | 100% | Fable 5 | Fable 5 | 2026-10-22 |
| src/systems/building.js | CBZ.building: the WOOD-TIER PIECE CATALOG + CBZ.building.place() (B1, MASTER-PLAN Part IV. | 863 | 481 | 56% | Fable 5 | Fable 5 | 2026-12-01 |
| src/city/regionlife.js | STREAMING AMBIENT LIFE for the new archipelago. | 565 | 480 | 85% | Opus 4.8 | Opus 4.8 | 2026-10-09 |
| src/systems/hunger.js | Stage X, step X2: HUNGER, everywhere. | 483 | 478 | 99% | Opus 4.8 | Fable 5 | 2026-10-08 |
| src/city/companies.js | NPC COMPANIES + a living real-estate market, now with a REAL, KILLABLE owner behind every  | 484 | 477 | 99% | Opus 4.8 | untagged (before) | 2026-11-22 |
| src/city/interactions.js | THE INTERACTION REGISTRY (the keystone). | 1,355 | 477 | 35% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/world/utility_lines.js | POWER POLES + REAL CATENARY WIRES (layer 2 of 5). | 647 | 471 | 73% | Opus 5 | Opus 5 | 2026-10-31 |
| src/city/fishing.js | SOMEBODY FISHES HERE, AND SO CAN YOU. | 475 | 470 | 99% | Fable 5 | Opus 5 | 2026-11-22 |
| src/city/fortresponse.js | A BASE THAT ANSWERS FOR ITSELF. | 541 | 466 | 86% | Opus 5 | Opus 5 | 2026-10-11 |
| src/systems/pushables.js | FURNITURE MOVES WHEN YOU WALK INTO IT. | 979 | 462 | 47% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/city/club.js | THE VELVET CLUB: the city's status apex. | 812 | 461 | 57% | Opus 4.8 | Fable 5 | 2026-10-22 |
| src/city/aircraft_doors.js | ELEVATOR-GRAMMAR BOARDING for every flyable aircraft (owner ask: | 538 | 454 | 84% | Opus 4.8 | Fable 5 | 2026-11-01 |
| src/city/passengerseat.js | SLIDE ACROSS, AND GO OUT THE DOOR. | 612 | 450 | 74% | Fable 5 | Opus 5 | 2026-09-28 |
| src/city/cockpit_view.js | THE SEAT. Puts the player's eye where the pilot's eye is, keeps the cockpit from being sli | 476 | 445 | 93% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/systems/runstats.js | A RUN IS A RECORD YOU CAN BEAT OWNER: | 448 | 444 | 99% | Fable 5 | Fable 5 | 2026-09-28 |
| src/core/gfx.js | THE RENDER-REALISM LAYER. | 564 | 439 | 78% | Opus 4.8 | Opus 5 | 2026-12-01 |
| src/net/netpersist.js | FiveM-style persistence client. | 442 | 437 | 99% | untagged (before) | untagged (before) | 2026-09-29 |
| src/games/government.js | CITY HALL AFTER DARK, as a GAME PACKAGE. | 1,841 | 435 | 24% | Fable 5 | Fable 5.2 | 2026-12-01 |
| src/systems/reality.js | fast static-world geometry invariants A visible prop is not "grounded" because its y looks | 433 | 433 | 100% | untagged (before) | untagged (before) | never |
| src/city/restrain.js | RESTRAINT + GRAPPLE: the people-handling layer. | 1,130 | 431 | 38% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/settlements.js | SETTLEMENT COMPOSITION + VARIETY (owner: | 447 | 431 | 96% | Opus 4.8 | Opus 4.8 | 2026-11-22 |
| src/games/casino.js | THE GOLDEN ACE, as a GAME PACKAGE. | 1,264 | 430 | 34% | Fable 5 | Fable 5.2 | 2026-11-22 |
| src/world/treeaudit.js | THE TREE CONNECTION LAW (registry + audit) + THE ONE TREE GRAMMAR (geometry factory, §2). | 430 | 430 | 100% | Fable 5 | Fable 5 | never |
| src/city/marine_frenzy.js | WHAT A KILL LOOKS LIKE FROM A MILE AWAY. | 490 | 427 | 87% | Fable 5 | Opus 5 | 2026-09-27 |
| src/world/textures_surface.js | THE PROCEDURAL SURFACE LIBRARY. | 1,002 | 425 | 42% | untagged (before) | Opus 5.5 | 2026-12-01 |
| src/city/placement.js | THE OCCUPANCY / ANTI-OVERLAP LAYER (CBZ.placement). | 582 | 424 | 73% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| src/city/countries.js | Stage X, step X3: COUNTRY REGISTRY V2. | 498 | 423 | 85% | Fable 5 | Fable 5 | 2026-11-22 |
| src/systems/gunfx.js | THE ROUND YOU SEE. Every game, every gun. | 1,415 | 423 | 30% | Opus 4.8 | Opus 5.5 | 2026-10-29 |
| src/city/construction.js | the retired player lot-kit that used to open this file is gone (it early-returned; | 465 | 419 | 90% | Opus 5 | Fable 5 | 2026-12-01 |
| src/city/view.js | the CITY view controller. | 457 | 419 | 92% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/city/familytree.js | THE FAMILY TREE: persistent kinship edges that SURVIVE DEATH. | 426 | 418 | 98% | Fable 5 | Fable 5 | 2026-09-29 |
| src/core/quality.js | adaptive quality ("smoothmaxx"). | 612 | 418 | 68% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| src/city/giglife.js | THE VISIBLE GIG ECONOMY (couriers & cabs that DRIVE). | 428 | 415 | 97% | Opus 4.8 | Opus 4.8 | 2026-09-29 |
| src/core/profile.js | query-gated city performance benchmark. | 414 | 413 | 100% | Fable 5 | Fable 5 | 2026-10-09 |
| src/systems/prisonshanks.js | the blades the wing was already carrying. | 436 | 413 | 95% | Opus 4.8 | Opus 5 | 2026-09-27 |
| src/city/nukefx.js | the nuclear (and MOAB) spectacle. | 1,455 | 407 | 28% | Fable 5 | Opus 5.5 | 2026-10-28 |
| src/city/assets.js | THE PREFAB CATALOG (CBZ.assets). | 405 | 405 | 100% | Opus 4.8 | Opus 4.8 | never |
| src/systems/blizzard.js | THE BLIZZARD CORE (CBZ.blizzard). | 418 | 405 | 97% | Opus 4.8 | Opus 5 | 2026-10-15 |
| src/world/rockscliffs.js | PROCEDURAL FRACTURED ROCKS + SLOPE-AWARE SCATTER. | 480 | 404 | 84% | untagged (before) | untagged (before) | 2026-10-31 |
| src/city/approach.js | THE APPROACH BLOCK (how you get IN and OUT of a property) OWNER WANT (2026-08-15) -------- | 489 | 402 | 82% | Fable 5 | Opus 5 | 2026-10-20 |
| src/systems/bootprogress.js | THE LOADING METER THAT KEEPS MOVING WHILE THE MAIN THREAD IS DEAD. | 408 | 402 | 99% | Opus 5 | Opus 5 | 2026-09-29 |
| src/systems/rest.js | GIVE A BODY A PLACE, SEND IT THERE, PUT IT IN THE POSE. | 405 | 402 | 99% | Fable 5 | Opus 5 | 2026-09-27 |
| src/city/pelts.js | THE PELT IS WORN, AND THE HOOD IS THE ANIMAL'S OWN HEAD. | 496 | 400 | 81% | Opus 4.8 | Fable 5 | 2026-11-01 |
| src/systems/lockdown.js | FACILITY LOCKDOWN. THE WARDEN ORDERS IT (systems/prisonwarden.js): | 482 | 400 | 83% | Opus 4.8 | Fable 5 | 2026-11-23 |
| src/city/interiorlight.js | INTERIOR READABILITY behind glass. | 743 | 392 | 53% | Opus 4.8 | Opus 5.5 | 2026-10-14 |
| src/city/citystaff.js | THE PEOPLE WHO WORK AT A PLACE (CBZ.cityStaffPost: | 494 | 390 | 79% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/city/bling.js | VISIBLE wealth: the street-read made physical. | 586 | 384 | 66% | Opus 4.8 | Fable 5 | 2026-10-22 |
| src/sim/market.js | Stage E, step E1: the CITY-WIDE PRICE SHIM. | 386 | 383 | 99% | Opus 4.8 | Fable 5 | 2026-09-29 |
| src/systems/bite_angles.js | EVERY BITE IS A GEOMETRIC CONTEST. | 379 | 379 | 100% | Opus 4.8 | Fable 5 | never |
| src/entities/ambientstate.js | compact ambient population store. | 380 | 377 | 99% | Opus 4.8 | Opus 4.8 | 2026-11-23 |
| src/sim/motorsport.js | Stage E, step E10: MOTORSPORT IS CORPORATE. | 377 | 377 | 100% | Fable 5 | Fable 5 | never |
| src/city/medics.js | THE STRIPE-SHIRT GUYS. | 454 | 376 | 83% | Opus 4.8 | Fable 5 | 2026-10-22 |
| src/city/companions.js | tamed-animal companion defense (trait-derived dispositions) ------------------------------ | 374 | 374 | 100% | Opus 4.8 | Opus 4.8 | never |
| src/city/explosives.js | REMOTE C4: plant a charge on the ground, a wall, or A CAR (it sticks and rides!), then det | 458 | 374 | 82% | untagged (before) | Opus 5 | 2026-09-29 |
| src/net/net.js | multiplayer core: connection, protocol, own-state broadcast, damage routing. | 390 | 374 | 96% | Opus 4.8 | untagged (before) | 2026-09-27 |
| src/systems/prisonnight.js | WHAT THE DARK IS WORTH. | 701 | 374 | 53% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/city/cctv.js | THE CCTV LAYER (flag CCTV_V1, default true). | 675 | 372 | 55% | Opus 4.8 | Fable 5 | 2026-11-02 |
| src/sim/econstate.js | Stage E, step E2: the per-jurisdiction EconState. | 370 | 369 | 100% | Fable 5 | Fable 5 | 2026-09-29 |
| src/city/hud.js | the CITY heads-up display, after the 2026-09-27 HUD PURGE. | 693 | 366 | 53% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/systems/controls.js | THE ONE PLACE THE GAME TELLS YOU HOW TO PLAY IT. | 451 | 364 | 81% | untagged (before) | Opus 5 | 2026-11-22 |
| src/city/hitman.js | THE FREELANCE PIPE: one contract producer, one ladder of marks. | 865 | 363 | 42% | Opus 4.8 | Fable 5.2 | 2026-11-22 |
| src/systems/digsite.js | GROUND YOU CAN TAKE AWAY A BUCKET AT A TIME. | 358 | 358 | 100% | Opus 4.8 | Opus 5 | never |
| src/systems/fixtures.js | A LIGHT IS A RECORD, AND DARKNESS IS A FACT. | 461 | 356 | 77% | Fable 5 | Opus 5 | 2026-12-01 |
| src/world/water_survival.js | ONE WATER ORACLE, BOTH WORLDS. | 411 | 356 | 87% | Opus 4.8 | Fable 5 | 2026-10-22 |
| src/core/losgrid.js | broadphase for raycasts against CBZ.losBlockers. | 512 | 352 | 69% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/systems/trauma.js | BLOOD IS EARNED. (natural-disaster mode) THE REPORT (owner, filmed on the disaster island) | 396 | 352 | 89% | Opus 5 | Opus 5 | 2026-11-25 |
| src/world/prisongrounds.js | THE RING GETS A PROGRAMME. | 637 | 346 | 54% | Opus 4.8 | Fable 5.1 | 2026-12-01 |
| src/systems/aitactics.js | SHARED COP-GRADE TACTICAL PRIMITIVES. | 374 | 345 | 92% | Opus 4.8 | untagged (before) | 2026-09-27 |
| src/world/street_furniture.js | SIGNS, BOLLARDS, ALLEY JUNK (layer 3 of 5). | 801 | 340 | 42% | Opus 5 | Opus 5.5 | 2026-12-01 |
| src/city/officialdom.js | DEALING WITH OFFICIALS. | 355 | 338 | 95% | Fable 5 | Opus 5 | 2026-09-29 |
| src/sim/currency.js | Stage M, step M1: THE MULTI-CURRENCY WALLET. | 335 | 335 | 100% | Fable 5 | Fable 5 | never |
| src/city/cityevents.js | the CITY EVENT BUS + per-ped PANIC that makes the crowd flee like PEOPLE, not robots. | 342 | 334 | 98% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| src/systems/resources.js | B7: HARVEST NODES (CITY ONLY). | 424 | 333 | 79% | Opus 4.8 | Fable 5 | 2026-09-30 |
| src/city/beach.js | THE CITY BEACH (remade 2026-10-20). | 1,939 | 328 | 17% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/core/farcull.js | distance culling for the static city. | 890 | 325 | 37% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/world/world_grime.js | WEAR, PAINT AND PUDDLES (layer 4 of 5). | 325 | 325 | 100% | Opus 4.8 | Opus 5 | never |
| src/city/births.js | W11: BIRTHS, without growing the finite population. | 325 | 323 | 99% | Fable 5 | Fable 5 | 2026-09-29 |
| src/city/killfeed.js | central DEATH event bus + a Fortnite-style kill feed. | 351 | 318 | 91% | untagged (before) | Fable 5 | 2026-10-09 |
| src/systems/gunhands.js | THE OFF HAND ACTUALLY HOLDS THE GUN, AND IT ACTUALLY RELOADS IT. | 1,629 | 304 | 19% | Fable 5 | Opus 5.5 | 2026-11-22 |
| src/city/villagekit.js | Stage X, step X5: THE VILLAGE HUT/SHACK KIT. | 553 | 302 | 55% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/city/checkpoints.js | POLICE CHECKPOINTS ON THE HIGHWAY SHOULDER. | 299 | 299 | 100% | Opus 4.8 | Opus 5 | never |
| src/city/wildlife_rig.js | THE ANIMAL BODY RIG, SHARED. | 823 | 297 | 36% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/playerair.js | YOUR aviation: a personal helicopter and an attack jet, based out of the home you own. | 872 | 292 | 33% | Opus 4.8 | Opus 5.5 | 2026-11-01 |
| src/systems/taserfx.js | one visual language for every taser hit. | 368 | 292 | 79% | Opus 4.8 | untagged (before) | 2026-10-31 |
| src/city/inheritance.js | W9: DEATH TRANSFERS WEALTH. | 290 | 290 | 100% | Opus 4.8 | Fable 5 | never |
| src/world/roofs.js | THE PRISON GETS A LID. | 364 | 289 | 79% | Fable 5 | Fable 5 | 2026-09-29 |
| src/city/snowboard.js | Mount Mercy snowboard controller. | 297 | 288 | 97% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/systems/airports.js | AN AIRPORT IS A RECORD, NOT A PLACE. | 287 | 287 | 100% | Opus 5 | Opus 5 | never |
| src/world/southblock.js | the big new SOUTH BLOCK that the compound now extends into: | 976 | 277 | 28% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/escalators.js | MOVING ESCALATORS for big PUBLIC interiors. | 457 | 276 | 60% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| src/world/cafeteria.js | the mess hall on the west side of the yard, and CBZ.prisonDress, the shared prison dressin | 1,219 | 272 | 22% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/world/forestlook.js | WHAT A FOREST LOOKS LIKE, IN ONE PLACE. | 365 | 272 | 75% | Fable 5 | Fable 5 | 2026-09-29 |
| src/systems/solidground.js | THE GROUND IS A SOLID, AND ITS STATE IS BASE FIELD MINUS CARVINGS. | 273 | 270 | 99% | Opus 5 | Opus 5 | 2026-09-29 |
| src/city/river.js | THE RIVERS. Authored courses, carved as real water. | 461 | 269 | 58% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/systems/fx.js | shared disaster VFX toolkit (SURVIVAL mode). | 390 | 266 | 68% | Opus 4.8 | Opus 4.8 | 2026-11-02 |
| src/net/netvoice.js | PROXIMITY VOICE. The single most important RP feature (every FiveM guide agrees): | 264 | 264 | 100% | untagged (before) | untagged (before) | never |
| src/systems/buildmode.js | CBZ.buildMode: ghost preview, hotbar, confirm/ rotate/undo/demolish, all calling CBZ.build | 567 | 264 | 47% | Fable 5 | Opus 5.5 | 2026-09-27 |
| src/weapons/weapon-scale.js | every gun's display size, DERIVED, not typed. | 286 | 260 | 91% | Opus 4.8 | Fable 5 | 2026-10-26 |
| src/systems/skidmarks.js | pooled per-wheel skid-mark RIBBON TRAILS. | 259 | 259 | 100% | untagged (before) | untagged (before) | never |
| src/world/corridors.js | THE CORRIDORS. A prison is a building you walk through, not a yard you cross. | 460 | 257 | 56% | Fable 5 | Fable 5.1 | 2026-12-01 |
| src/city/keys.js | A KEY IS A THING SOMEBODY IS CARRYING. | 265 | 255 | 96% | Opus 4.8 | Fable 5.1 | 2026-11-22 |
| src/city/carparts.js | the MANUFACTURER UNIVERSE + modular part library. | 1,369 | 253 | 18% | Opus 4.8 | Opus 5.5 | 2026-10-22 |
| src/city/adboard.js | the OUTDOOR-AD MARKET: | 261 | 251 | 96% | untagged (before) | untagged (before) | 2026-12-01 |
| src/city/jewelry.js | THE JEWELLER: real pieces under real glass. | 753 | 250 | 33% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/drinking.js | DRUNKENNESS: bars sell more than a heal now. | 288 | 249 | 86% | Fable 5 | Fable 5 | 2026-10-22 |
| src/city/carcluster.js | THE INSTRUMENT CLUSTER. | 271 | 248 | 92% | Fable 5 | Opus 5 | 2026-12-01 |
| src/city/mugshot.js | A PICTURE OF THE PERSON. | 265 | 246 | 93% | Opus 4.8 | Opus 5 | 2026-09-29 |
| src/world/corridorkit.js | THE PRISON'S ONE DOOR KIT, and the pieces a prison corridor is made of. | 953 | 246 | 26% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/city/aircraftphysics.js | SHARED flight-model core for every aircraft in the city: | 448 | 245 | 55% | untagged (before) | untagged (before) | 2026-10-09 |
| src/city/aim_dossier.js | in-world observation at the crosshair. | 257 | 243 | 95% | Fable 5 | Fable 5 | 2026-11-22 |
| src/systems/settings.js | PAUSE / SETTINGS panel: | 264 | 243 | 92% | untagged (before) | untagged (before) | 2026-09-28 |
| src/systems/combat.js | the prison player's fists and shank. | 679 | 239 | 35% | Opus 4.8 | Opus 5.5 | 2026-11-25 |
| src/city/roofloot.js | ROOF STASHES: the money the street can't see. | 339 | 237 | 70% | Opus 4.8 | untagged (before) | 2026-09-29 |
| src/systems/dayplan.js | A DAY IS A LIST OF NAMED BLOCKS. | 249 | 235 | 94% | Fable 5 | Opus 5 | 2026-11-22 |
| src/city/gunmods.js | WEAPON ATTACHMENTS (scopes · mags · silencer · grips). | 887 | 234 | 26% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/systems/bunkerspace.js | A ROOM UNDER AN INTACT STREET. | 232 | 232 | 100% | Opus 4.8 | Opus 5 | never |
| src/city/citytemplates.js | SIX MINI-CITY RECIPES (pure data). | 263 | 231 | 88% | Opus 4.8 | Opus 4.8 | 2026-09-29 |
| src/world/alpine_skin.js | THE MOUNTAIN SURFACE, SHADED PER PIXEL. | 280 | 229 | 82% | Opus 4.8 | Fable 5.1 | 2026-09-29 |
| src/city/fuel.js | CARS BURN FUEL, AND THE GAS STATIONS MEAN SOMETHING. | 287 | 228 | 79% | Opus 4.8 | Opus 5 | 2026-12-01 |
| src/core/groundmask.js | THE GROUND STOPS BEING DRAWN OVER A HOLE, EVERYWHERE, WITHOUT EVER LOOKING FOR IT. | 354 | 228 | 64% | Opus 4.8 | Opus 5 | 2026-10-20 |
| src/net/netactors.js | remote player avatars. | 228 | 228 | 100% | untagged (before) | untagged (before) | never |
| src/city/highwaynet.js | THE HIGHWAY NETWORK, BUILT FROM THE WORLD PLAN. | 577 | 227 | 39% | Opus 4.8 | Fable 5.2 | 2026-11-22 |
| src/core/loop.js | the master frame loop. | 294 | 227 | 77% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| src/systems/difficulty.js | "Difficulty ramp". The prison gets meaner the longer you stay loose. | 226 | 226 | 100% | Opus 4.8 | Opus 4.8 | never |
| src/systems/navigation.js | shared route planning for every mode. | 241 | 226 | 94% | Opus 4.8 | Opus 4.8 | 2026-10-22 |
| src/systems/humancontact.js | BODIES ARE SOLID AND HAVE WEIGHT. | 2,523 | 223 | 9% | Opus 4.8 | Fable 5.2 | 2026-12-01 |
| src/city/demographics.js | Stage X, step X4: POPULATION CONFIG PER COUNTRY. | 221 | 221 | 100% | Fable 5 | Fable 5 | never |
| src/city/dogs.js | EVERY DOG IN THE CITY. | 1,040 | 221 | 21% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/storegoods.js | A SHOP FLOOR THAT READS AS A SHOP. | 1,373 | 220 | 16% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/collapse.js | HOW BUILDINGS BREAK. One structural model for every building in every game: | 4,663 | 218 | 5% | Fable 5 | Opus 5.5 | 2026-11-22 |
| src/world/textures_masonry.js | PROCEDURAL MASONRY (brick + ashlar stone) for the punched-masonry / civic facade family in | 215 | 215 | 100% | Opus 4.8 | Opus 5 | never |
| src/city/camera.js | CINEMATIC EXTERIOR DEATH CAM. | 242 | 214 | 88% | Opus 4.8 | untagged (before) | 2026-10-09 |
| src/systems/reinforcements.js | "Guard reinforcements". | 266 | 210 | 79% | Opus 4.8 | Opus 4.8 | 2026-11-23 |
| src/city/clothingstore.js | THE WALK-IN CLOTHING STORE: | 1,311 | 209 | 16% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/world/ventilation.js | THE DUCT RUNS. OWNER: | 390 | 205 | 53% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/systems/gamepad.js | XBOX CONTROLLER SUPPORT (GTA V / RDR2 scheme). | 309 | 203 | 66% | Opus 4.8 | Opus 4.8 | 2026-10-28 |
| src/city/spawnplaces.js | PLACE-ANCHORED SPAWNING (SPAWN-2) OWNER COMPLAINT / WHY --------------------- A living cit | 200 | 200 | 100% | Opus 4.8 | Opus 4.8 | never |
| src/city/localinst.js | LOCAL_INSTANCING: collapse repeated STATIC props into per-tile InstancedMesh pools (round- | 216 | 199 | 92% | Opus 4.8 | Opus 4.8 | 2026-12-01 |
| src/core/viewscope.js | HIDE WHOLE BUILDINGS THE CAMERA CANNOT SEE, EXACTLY. | 316 | 198 | 63% | Opus 4.8 | Fable 5.1 | 2026-10-14 |
| src/city/minicities.js | drop the standalone mini-city RECIPES into the empty map bands as self-registering landmas | 532 | 197 | 37% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/core/lights.js | THE LIGHT RIG. One key, one sky/ground ambient, one bounce fill, and the single API every  | 404 | 197 | 49% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/systems/bodymass.js | HOW MUCH BODY IS THERE, AND WHAT DOES A PUNCH DO TO IT (CBZ) ----------------------------- | 264 | 195 | 74% | Opus 5 | Opus 5 | 2026-10-11 |
| src/city/fracture.js | WALL HOLES THAT PERSIST. | 359 | 192 | 53% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/net/netui.js | the multiplayer face: | 202 | 192 | 95% | untagged (before) | untagged (before) | 2026-12-01 |
| src/world/lounge.js | the cops' lounge on the east side of the yard. | 399 | 192 | 48% | Opus 4.8 | Opus 5.5 | 2026-10-20 |
| src/world/yard.js | the outdoor perimeter. | 221 | 190 | 86% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/city/boatwalk.js | OUT OF THE SEAT, ONTO YOUR OWN DECK. | 190 | 189 | 99% | Fable 5 | Fable 5 | 2026-09-29 |
| src/entities/security.js | Rotating Security Cameras THE LENS IS THE ENTIRE READOUT (owner, verbatim): | 303 | 189 | 62% | Opus 4.8 | Opus 5.5 | 2026-10-20 |
| src/world/yardfurniture.js | THE YARD IS A PRISON YARD. | 336 | 189 | 56% | Fable 5 | Fable 5 | 2026-09-29 |
| src/city/blobshadows.js | EVERYTHING TOUCHES THE GROUND. | 188 | 185 | 98% | Opus 4.8 | untagged (before) | 2026-09-27 |
| src/systems/prisonoutfits.js | Prison Escape adopts the shared wardrobe. | 191 | 185 | 97% | untagged (before) | untagged (before) | 2026-09-28 |
| src/systems/craters.js | ORDNANCE LEAVES THE GROUND CHANGED. | 199 | 183 | 92% | Opus 5 | Opus 5 | 2026-10-20 |
| src/systems/simulation.js | bird's-eye mass-simulation console. | 183 | 183 | 100% | Opus 4.8 | Opus 4.8 | never |
| src/city/pawnshop.js | THE PAWN SHOP: other people's things, for sale, and a man who buys yours. | 915 | 182 | 20% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/systems/dustfx.js | pooled drift/burnout DUST for cars. | 176 | 176 | 100% | untagged (before) | untagged (before) | never |
| src/city/wallet.js | THE MONEY-FLOW LEDGER (conservation of cash). | 172 | 172 | 100% | untagged (before) | Opus 4.8 | never |
| src/core/prio.js | the frame-order MAP for CBZ.onUpdate/onAlways. | 172 | 172 | 100% | Fable 5 | Fable 5 | never |
| src/core/daynight.js | a slow day→dusk→night→dawn cycle. | 313 | 171 | 55% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| css/screens.css | title / pause / win overlay screens (token pass: | 443 | 170 | 38% | Opus 4.8 | Opus 5.5 | 2026-10-22 |
| src/systems/tunnels.js | A TUNNEL IS A HOLE LYING DOWN. | 167 | 167 | 100% | Opus 5 | Opus 5 | never |
| src/city/gunstore.js | THE GUN STORE: the guns are the goods. | 2,392 | 160 | 7% | Opus 4.8 | Fable 5.2 | 2026-12-01 |
| src/systems/hud.js | DOM HUD references + the text renderers every mode shares (flashHint / showHint / flashToa | 355 | 160 | 45% | Opus 4.8 | Opus 5.5 | 2026-10-22 |
| src/core/lightpin.js | LIGHT BUDGET + PINNED SHADER LIGHT COUNTS. | 286 | 158 | 55% | Opus 4.8 | Fable 5 | 2026-12-01 |
| src/systems/structdamage.js | CBZ.structDamage: the RAID-TOOL DAMAGE MATRIX for player-built pieces (B5, BUILD-PLAN Stag | 176 | 158 | 90% | Fable 5 | Fable 5 | 2026-09-27 |
| src/world/tsunami_debris.js | THE DEBRIS FIELD, SHARED BY BOTH TSUNAMIS. | 940 | 155 | 16% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/world/building_dress.js | WHAT A CITY ROOF IS MADE OF, AND WHAT STANDS ON IT. | 749 | 151 | 20% | Opus 5 | Opus 5.5 | 2026-11-22 |
| src/city/exec_office.js | THE EXECUTIVE FLOOR of the flagship mega-tower. | 1,616 | 150 | 9% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/sizeup.js | FIGHT OR FOLD: NPCs read levels before they commit. | 150 | 150 | 100% | Fable 5 | Fable 5 | never |
| src/city/hunger.js | street survival: HUNGER (slow) + TIREDNESS (night). | 226 | 149 | 66% | Opus 4.8 | Fable 5 | 2026-10-09 |
| src/city/identity.js | the PERMANENT-DEATH REGISTRY. | 159 | 146 | 92% | untagged (before) | untagged (before) | 2026-11-22 |
| src/city/ticketing.js | BUY A SEAT, WALK OUT TO THE AEROPLANE, FLY. | 151 | 146 | 97% | Fable 5 | Opus 5 | 2026-09-29 |
| src/systems/glcontext.js | THE APP CAN BE INTERRUPTED. | 229 | 145 | 63% | Opus 5 | Opus 5 | 2026-10-14 |
| css/interact_touch.css | the prison interaction surface on TOUCH, and the prison's over-head speech (systems/intera | 173 | 143 | 83% | Fable 5 | untagged (before) | 2026-10-20 |
| src/entities/coins.js | cigarette-pack pickups (the yard's loose cash). | 150 | 143 | 95% | Opus 4.8 | Fable 5 | 2026-09-29 |
| src/city/storage.js | PROPERTY YOU KEEP THINGS IN. | 1,840 | 137 | 7% | Opus 4.8 | Fable 5.2 | 2026-12-01 |
| src/systems/proptypes.js | THE PROP-TYPE REGISTRY. | 136 | 136 | 100% | Fable 5 | Fable 5 | never |
| src/city/carlamps.js | CARS LIGHT THE ROAD AT NIGHT. | 275 | 134 | 49% | Fable 5.1 | Opus 5.5 | 2026-10-22 |
| src/city/los.js | shared "is there a clear line of fire from A to B?" Cops (police.js) and armed NPCs (comba | 185 | 133 | 72% | untagged (before) | untagged (before) | 2026-09-28 |
| src/systems/basesave.js | B8: SINGLE-PLAYER PERSISTENCE BRIDGE for player building's piece GEOMETRY. | 130 | 130 | 100% | Fable 5 | Fable 5 | never |
| src/city/read.js | WHO YOU ARE TO THEM. OWNER (2026-08-11): | 241 | 129 | 54% | Fable 5 | untagged (before) | 2026-10-22 |
| src/systems/custom_dialogue.js | customizable street language. | 127 | 127 | 100% | Opus 4.8 | Fable 5 | never |
| src/entities/player.js | the escapee: model + movement state container ============================================ | 143 | 124 | 87% | Opus 4.8 | Opus 4.8 | 2026-11-23 |
| src/city/official_assets.js | runtime integration for the exact assets from the official Three.js loader examples suppli | 163 | 123 | 75% | Opus 4.8 | Fable 5 | 2026-11-02 |
| src/city/stuntjumps.js | deterministic world stunt ramps. | 123 | 118 | 96% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/city/wildlife/aquatic.js | THE MARINE BODY KIT. Every sea animal here is ONE SkinnedMesh on ONE shared material: | 2,884 | 118 | 4% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/systems/actorcollide.js | runs AFTER movement each frame: | 215 | 115 | 53% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/motorcade.js | THE PRESIDENTIAL MOTORCADE, DRIVEN FOR REAL. | 1,979 | 114 | 6% | Fable 5.1 | Opus 5.5 | 2026-12-01 |
| src/systems/interact.js | THE VERBS ARE ON THE PERSON. | 843 | 113 | 13% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/world/ground.js | base terrain, grass yard, concrete cell floor PRISON_GROUND_V2 (owner, verbatim: | 176 | 111 | 63% | Opus 4.8 | Fable 5 | 2026-11-22 |
| src/systems/markers.js | what a prison actor DOES about you when you are close, plus the shared cityTargetsPlayer() | 117 | 110 | 94% | Opus 4.8 | Fable 5.1 | 2026-11-22 |
| src/systems/fixedstep.js | THE SIM ADVANCES IN WHOLE TICKS. | 106 | 103 | 97% | Opus 5 | Opus 5 | 2026-12-01 |
| src/city/security.js | private guards for high-value businesses. | 132 | 102 | 77% | Opus 4.8 | Opus 4.8 | 2026-11-22 |
| src/systems/chunks.js | CBZ.chunks: a 16m spatial registry for player- placed pieces (F4, MASTER-PLAN Part IV.1). | 100 | 100 | 100% | Fable 5 | Fable 5 | never |
| src/city/highways.js | THE FREEWAY BUILDER. CBZ.buildHighway(root, opts) is the one builder every causeway, appro | 1,717 | 97 | 6% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/facade_demo.js | the FACADE KIT's viewing stand. | 95 | 95 | 100% | Opus 4.8 | Opus 5 | never |
| src/city/airport_kit.js | EVERY AIRFIELD IN THE GAME, FROM ONE SPEC. | 3,794 | 93 | 2% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| css/shark_title.css | SHARK SIM's own front door. | 154 | 88 | 57% | Fable 5.1 | Fable 5.1 | 2026-09-30 |
| src/games/boxing.js | SOUTHPAW PALACE: the boxing card at the Ironjaw ring. | 1,416 | 88 | 6% | Fable 5 | Fable 5.2 | 2026-12-01 |
| src/entities/keycard.js | THE KEYCARD, and the promise it makes. | 319 | 87 | 27% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/entities/poses.js | SHARED STATIC-POSE REGISTRY for character rigs. | 341 | 86 | 25% | Fable 5 | Opus 5.5 | 2026-10-22 |
| src/systems/newlife.js | title-screen NEW LIFE / clear-save action. | 84 | 83 | 99% | untagged (before) | untagged (before) | 2026-10-22 |
| src/entities/heritage.js | WHO IS IN THIS PRISON, AND WHICH CAR HE RUNS WITH. | 374 | 82 | 22% | untagged (before) | Opus 5.5 | 2026-11-21 |
| src/city/casino.js | REAL CASINOS (owner: "Casino should be a real building, there should be many. | 802 | 81 | 10% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/facades/sunburst.js | "Radiator Crown", 1930: | 261 | 81 | 31% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/core/seed.js | THE METHOD BEHIND THE RANDOMNESS. | 149 | 80 | 54% | Fable 5 | Fable 5 | 2026-09-28 |
| src/systems/breach.js | THE CHARGE LAW. One law for what an explosive does to a building, published once, read by  | 446 | 80 | 18% | Opus 4.8 | Opus 5.5 | 2026-10-11 |
| src/city/empire.js | THE CAR TRADE: the dealer buys the car you drove in. | 220 | 79 | 36% | Opus 4.8 | Fable 5.2 | 2026-11-22 |
| src/city/pednav.js | THE CITY'S SIDE OF CBZ.navGrid. | 83 | 79 | 95% | Opus 4.8 | Opus 5 | 2026-11-22 |
| src/city/realestate.js | A HOUSE YOU BUY, AS A PLACE. | 975 | 79 | 8% | Opus 4.8 | Fable 5.2 | 2026-12-01 |
| src/systems/prisonnav.js | THE PRISON'S SIDE OF CBZ.navGrid. | 105 | 78 | 74% | Opus 4.8 | Opus 5 | 2026-12-01 |
| src/core/staticfreeze.js | stop recomputing matrices for the static city. | 76 | 76 | 100% | Opus 4.8 | Fable 5 | never |
| src/weapons/flashlight.js | one physical hand torch. | 166 | 75 | 45% | Fable 5 | untagged (before) | 2026-09-28 |
| src/city/airport_capeharbor.js | CAPE HARBOR REGIONAL. | 159 | 72 | 45% | Opus 5 | Opus 5 | 2026-11-22 |
| src/city/promotion.js | the KILL BUS. (It is no longer a rank ladder.) WHAT THIS FILE IS NOW: | 72 | 72 | 100% | Opus 4.8 | Opus 5 | never |
| src/city/wealth.js | WHAT MONEY DOES FOR YOU, and the businesses you own. | 221 | 72 | 33% | Opus 4.8 | Fable 5.2 | 2026-11-22 |
| src/entities/searchlight.js | tower searchlights that sweep the yard. | 483 | 70 | 14% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/city/wildlife/farm.js | farmland livestock batch. | 82 | 67 | 82% | Opus 4.8 | Opus 4.8 | 2026-11-22 |
| src/city/wildlife/snakes.js | slithering serpents. Garter, Rattlesnake, King Cobra, Black Mamba, Green Anaconda. | 70 | 63 | 90% | Opus 4.8 | Opus 4.8 | 2026-11-01 |
| src/world/escape_routes.js | cell-block services + alternate routes. | 291 | 63 | 22% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| css/city.css | title-screen section switching for the CITY mode, plus hiding the prison/survival HUD whil | 221 | 60 | 27% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/systems/casttraits.js | shared lightweight human traits. | 97 | 60 | 62% | Opus 4.8 | Opus 4.8 | 2026-09-27 |
| src/city/wildlife/bigcats.js | the big cats (Panthera & friends). | 65 | 58 | 89% | Opus 4.8 | Opus 4.8 | 2026-10-31 |
| src/city/wildlife/megafauna.js | SAVANNA MEGAFAUNA (big desert/savanna beasts). | 63 | 57 | 90% | Opus 4.8 | Opus 4.8 | 2026-10-31 |
| src/city/wildlife_species.js | THE BESTIARY (species definitions). | 66 | 57 | 86% | Opus 4.8 | Opus 4.8 | 2026-10-31 |
| src/world/exit.js | where the escape is WON, and what the way out says. | 72 | 56 | 78% | Opus 4.8 | Fable 5.1 | 2026-09-29 |
| src/city/story.js | city/story.js Retired storyline milestone layer. | 55 | 55 | 100% | Opus 4.8 | Opus 4.8 | never |
| src/city/wildlife/snow_ungulates.js | snow-biome ungulates batch. | 62 | 55 | 89% | Opus 4.8 | Opus 4.8 | 2026-10-31 |
| src/world/door.js | THE HOUSING UNIT'S SALLY PORT: | 229 | 54 | 24% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/weapons/munitions.js | EVERY ROUND IN THE AIR, DRAWN ONCE. | 960 | 53 | 6% | Opus 4.8 | Opus 5.5 | 2026-11-01 |
| src/city/wildlife/bears.js | BLACK BEAR — Ursus americanus. | 56 | 52 | 93% | Opus 4.8 | Opus 4.8 | 2026-10-31 |
| src/city/facades/brick.js | "Chicago Loft": the brick commercial block, c. | 213 | 51 | 24% | Opus 5 | Opus 5.5 | 2026-11-22 |
| src/core/matrixskip.js | THE RENDER WALK: what three visits before it draws. | 389 | 49 | 13% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/weapons/optics.js | THE riflescope factory (CBZ.createWeaponOptic). | 349 | 49 | 14% | Opus 4.8 | untagged (after) | 2026-09-28 |
| src/city/wildlife/forest_deer.js | forest cervids & critters batch. | 57 | 47 | 82% | Opus 4.8 | Opus 4.8 | 2026-11-22 |
| src/systems/npcgrid.js | shared rich-NPC neighbourhood index. | 47 | 47 | 100% | Opus 4.8 | Opus 4.8 | never |
| src/systems/spatialgrid.js | CBZ.makeGrid(cell) A reusable uniform spatial hash for O(n) neighbour queries instead of O | 72 | 47 | 65% | Opus 4.8 | Opus 4.8 | 2026-09-30 |
| src/world/props.js | north-yard kit: a picnic table, the bench/bar/dumbbell/pull-up corner, the grounds crew's  | 268 | 44 | 16% | Opus 4.8 | Opus 5.5 | 2026-09-29 |
| src/city/facades/intl.js | "Seagram Curtain Wall": | 161 | 43 | 27% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/city/facades/mosque.js | "Grand Mosque", the congregational mosque (Ottoman classical, with a Cairene variant). | 273 | 42 | 15% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/city/wildlife/small_game.js | desert & snow small-game batch. | 47 | 42 | 89% | Opus 4.8 | Opus 4.8 | 2026-10-31 |
| src/systems/prisoncorpse.js | a dead man in the prison goes down like a body. | 99 | 42 | 42% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/systems/quests.js | what a man asks you to do when you Talk to him. | 129 | 42 | 33% | Opus 4.8 | Opus 5.5 | 2026-10-22 |
| src/city/island_speedway.js | THE BULLRING, the place. | 843 | 41 | 5% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/entities/moves_posture.js | CBZ.moves POSTURE: the one way a person in any game sits down, lies down, gets up, kneels, | 1,517 | 40 | 3% | Opus 5 | Opus 5.5 | 2026-10-28 |
| src/systems/killstreaks.js | consecutive knockdowns in the prison. | 63 | 40 | 63% | Opus 4.8 | Opus 4.8 | 2026-09-30 |
| src/weapons/appearances/shank.js | the improvised prison blade. | 153 | 39 | 25% | Opus 4.8 | untagged (after) | 2026-09-28 |
| src/world/razorwire.js | concertina on every wall top. | 63 | 39 | 62% | Opus 4.8 | Fable 5.1 | 2026-09-29 |
| src/city/facades/artdeco.js | "Deco Tower": the 1928-32 setback skyscraper, and, under seven storeys, the moderne shop b | 337 | 38 | 11% | Opus 5 | Opus 5.5 | 2026-10-31 |
| src/city/facades/hightech.js | "Exostructure": the inside-out building (Lloyd's of London, Centre Pompidou, HSBC Hong Kon | 229 | 38 | 17% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/city/facades/neogothic.js | "Cathedral of Commerce": | 216 | 38 | 18% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/core/fxwarm.js | SHADER PROGRAMS: queue them early, use them late. | 652 | 38 | 6% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/systems/compass.js | a little arrow that points to your current objective (keycard → yard door → exit gate) wit | 38 | 38 | 100% | Opus 4.8 | Opus 4.8 | never |
| src/systems/flashflood.js | A FLASH FLOOD THAT IS ROUTED, NOT SCRIPTED (2026-10-14 rewrite) WHAT WAS WRONG. | 2,330 | 36 | 2% | Opus 4.8 | Opus 5.5 | 2026-10-20 |
| src/city/facades/bundled.js | "Bundled Tube": the Sears / Willis Tower, Chicago (SOM: | 184 | 35 | 19% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/city/hitman_room.js | THE MOTEL ROOM IS THE MENU (CBZ.hmRoom). | 2,311 | 35 | 2% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/city/prison_bridge.js | Gang City <-> State Penitentiary arrest bridge. | 116 | 34 | 29% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/wildlife/apes.js | The great ape. ONE species, posed from silverback reference: | 37 | 34 | 92% | Opus 4.8 | Fable 5 | 2026-10-31 |
| src/city/wildlife/canines.js | the wild canids' bestiary rows, plus one hog. | 52 | 33 | 63% | Opus 4.8 | Opus 4.8 | 2026-11-22 |
| src/main.js | boot. Everything else has already wired itself onto window.CBZ by the time this runs (it's | 37 | 33 | 89% | Opus 4.8 | Fable 5 | 2026-09-29 |
| css/fonts.css | THE UI TYPEFACE, BUNDLED. | 41 | 32 | 78% | Opus 5 | Opus 5 | 2026-09-27 |
| src/city/facades/faceted.js | "Faceted Prism": the Bank of China Tower, Hong Kong (I. | 176 | 32 | 18% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/city/facades/megabrace.js | "Braced Tube": the John Hancock Center, Chicago (SOM: | 145 | 31 | 21% | Opus 5 | Opus 5.5 | 2026-11-22 |
| src/city/phone.js | THE PHONE IN YOUR HAND (Gang City, every player). | 1,584 | 31 | 2% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/world/water_buoyancy.js | CITY BOATS SIT IN THE WATER. | 87 | 31 | 36% | Opus 4.8 | Fable 5.2 | 2026-12-01 |
| src/city/facades/pagoda.js | "Tiered Eaves": the East Asian timber frame, a tiered hall / pagoda dressed on the host sh | 198 | 30 | 15% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/city/facades/gothic.js | "Gothic Revival": the pointed civic hall / collegiate front, 1840-1910 (Manchester Town Ha | 191 | 29 | 15% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/city/facades/postmodern.js | "Broken Pediment", 1982-1985. | 229 | 29 | 13% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/entities/vision.js | the translucent vision-cone "wedge" mesh drawn on the ground in front of each guard. | 29 | 29 | 100% | Opus 4.8 | Opus 4.8 | never |
| src/systems/inventory.js | THE HOTBAR. It is the whole inventory, in every game that carries things: | 507 | 29 | 6% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/systems/save.js | persists run stats to localStorage: | 32 | 29 | 91% | Opus 4.8 | Opus 4.8 | 2026-09-28 |
| src/city/facades/stone.js | "Ashlar Bank": the Beaux-Arts commercial palace, c. | 230 | 28 | 12% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/core/scene.js | the Three.js scene + camera + atmospheric fog ============================================ | 28 | 28 | 100% | Opus 4.8 | Opus 4.8 | never |
| src/city/facades/pyramid.js | "Tapered Spire": the Transamerica idea. | 163 | 27 | 17% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/city/facades/victorian.js | "Second Empire": the Italianate / Second Empire town house and block, 1855-1885. | 201 | 27 | 13% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/weapons/appearances/lmg.js | the M249 SAW. An M249 reads as a belt-fed gun because of: | 255 | 27 | 11% | Opus 4.8 | Opus 5.5 | 2026-09-28 |
| src/city/facades/machiya.js | "Machiya": the Kyoto merchant town house (kyo-machiya), Edo to Taisho. | 143 | 25 | 17% | untagged (before) | Opus 5.5 | 2026-10-20 |
| src/city/facades/spanish.js | "Spanish Colonial": the hacienda / Spanish Colonial Revival house, 1915-1940. | 182 | 24 | 13% | untagged (before) | Opus 5.5 | 2026-10-20 |
| src/city/fitout_work.js | THE WORKPLACE FIT-OUT: | 1,743 | 24 | 1% | Fable 5 | Opus 5.5 | 2026-11-22 |
| src/city/facades/pencil.js | "Supertall Slim": the Billionaires' Row pencil. | 143 | 23 | 16% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/world/clutter.js | the yard's wall benches. | 57 | 23 | 40% | Opus 4.8 | Opus 5.5 | 2026-09-29 |
| src/city/facades/brickhouse.js | "Georgian": the red-brick Georgian / Federal house, c. | 150 | 22 | 15% | untagged (before) | Opus 5.5 | 2026-10-20 |
| src/systems/sights.js | AIMING DOWN THE SIGHTS, FOR REAL. | 832 | 22 | 3% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/weapons/appearances/taser.js | the TASER X26 with its cartridge. | 115 | 22 | 19% | Opus 4.8 | untagged (after) | 2026-11-22 |
| src/city/president_public.js | THE PRESIDENT'S PUBLIC LIFE, IN THE WORLD. | 2,675 | 21 | 1% | Fable 5 | Opus 5.5 | 2026-10-28 |
| src/systems/brain_prison.js | THE PRISON AS A CONFIGURATION OF CBZ.brain. | 1,598 | 21 | 1% | Opus 4.8 | Opus 5.5 | 2026-11-25 |
| src/weapons/appearances/shotgun.js | the 12-gauge pump (Remington 870). | 170 | 21 | 12% | Opus 4.8 | Opus 5.5 | 2026-11-23 |
| src/city/facades/desertmod.js | "Desert Modern": the Palm Springs house, 1946-1970. | 138 | 20 | 14% | untagged (before) | Opus 5.5 | 2026-10-20 |
| src/systems/facial.js | EVERY HUMAN FACE ALIVE, AND CHEAP. | 410 | 20 | 5% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/city/airspace.js | WHAT AN AEROPLANE CAN HIT, EVERYWHERE IN THE WORLD. | 441 | 19 | 4% | Fable 5 | Opus 5.5 | 2026-10-20 |
| src/city/facades/queenanne.js | "Queen Anne": the American Queen Anne house, 1880-1910. | 209 | 19 | 9% | untagged (before) | Opus 5.5 | 2026-10-20 |
| src/city/facades/ranch.js | "Ranch": the American ranch house, 1940-1975. | 160 | 19 | 12% | untagged (before) | Opus 5.5 | 2026-10-20 |
| src/city/facades/ziggurat.js | "Zoning Setback Tower", New York 1916-1931. | 185 | 19 | 10% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/weapons/appearances/glauncher.js | the 40mm: a Milkor M32 MGL. | 180 | 19 | 11% | Opus 4.8 | untagged (after) | 2026-11-22 |
| src/city/facades/brutalist.js | "Beton Brut", 1962-1975. | 149 | 18 | 12% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/city/facades/greekrev.js | "Greek Revival": the temple-front house, 1820-1860. | 137 | 18 | 13% | untagged (before) | Opus 5.5 | 2026-10-20 |
| src/city/facades/plantation.js | "Antebellum": the Southern antebellum house, 1820-1860. | 150 | 18 | 12% | untagged (before) | Opus 5.5 | 2026-10-20 |
| src/entities/meleeposes.js | CBZ.meleePoses: every strike, guard, slip, hit reaction, fall and get-up the character rig | 2,160 | 18 | 1% | Opus 4.8 | Opus 5.5 | 2026-11-25 |
| src/systems/volfx.js | THE VOLUMETRIC FIRE AND SMOKE (CBZ.volfx), and the shared 3D noise every volume in the gam | 1,496 | 18 | 1% | Opus 4.8 | Opus 5.5 | 2026-11-10 |
| src/weapons/appearances/carbine.js | the M4 carbine (flat-top, EOTech holo). | 196 | 18 | 9% | Opus 4.8 | untagged (after) | 2026-11-22 |
| src/weapons/appearances/grenade.js | the thrown GRENADE: an M67 frag. | 140 | 18 | 13% | Opus 4.8 | untagged (after) | 2026-09-28 |
| src/weapons/appearances/sniper.js | the bolt sniper (M24 SWS). | 110 | 18 | 16% | Opus 4.8 | Opus 5.5 | 2026-11-23 |
| src/city/facades/techhouse.js | "Modern House": the contemporary house, 2005-today. | 129 | 17 | 13% | untagged (before) | Opus 5.5 | 2026-11-22 |
| src/systems/ambient.js | footsteps synced to the player's stride. | 17 | 17 | 100% | Opus 4.8 | Opus 4.8 | never |
| src/systems/music.js | sample-backed score beds. | 17 | 17 | 100% | Opus 4.8 | Opus 4.8 | never |
| src/weapons/appearances/ak47.js | the AK-47. The street's status rifle; | 127 | 17 | 13% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/weapons/appearances/revolver.js | the .357 Magnum: a Colt Python, 6in. | 186 | 17 | 9% | Opus 4.8 | untagged (after) | 2026-11-22 |
| src/weapons/appearances/sidearm.js | the 9mm (Glock 17) + CBZ.gunKit. | 585 | 17 | 3% | Opus 4.8 | untagged (after) | 2026-11-22 |
| src/weapons/appearances/smg.js | the compact SMG (H&K MP5A2). | 186 | 17 | 9% | Opus 4.8 | untagged (after) | 2026-09-28 |
| css/base.css | root variables, reset, canvas ============================================================ | 16 | 16 | 100% | Opus 4.8 | Opus 4.8 | never |
| src/city/facades/romanvilla.js | "Roman Villa": the Mediterranean villa of the Roman tradition (the villa urbana / the Ital | 130 | 16 | 12% | untagged (before) | Opus 5.5 | 2026-10-20 |
| src/weapons/appearances/bazooka.js | the RPG-7, loaded with a PG-7V. | 325 | 16 | 5% | Opus 4.8 | Opus 5.5 | 2026-09-28 |
| src/weapons/appearances/deagle.js | the .50 Desert Eagle (Mk XIX, 6in). | 97 | 16 | 16% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/weapons/appearances/uzi.js | the IMI MICRO UZI, stock folded. | 159 | 16 | 10% | Opus 4.8 | untagged (after) | 2026-11-22 |
| src/world/towers.js | the eight guard towers on the old compound's walls. | 45 | 16 | 36% | Opus 4.8 | Opus 5.5 | 2026-09-29 |
| src/city/facades/manor.js | "Tudor Manor": the Tudor Revival house, 1890-1940. | 153 | 15 | 10% | untagged (before) | Opus 5.5 | 2026-10-20 |
| src/city/president_office.js | THE PRESIDENT'S OFFICE IS THE GAME. | 2,709 | 15 | 1% | Fable 5.1 | Opus 5.5 | 2026-10-28 |
| src/city/plots.js | LAND YOU OWN, AS A PLACE. | 956 | 14 | 1% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/systems/input.js | keyboard state map, and THE ONE ANSWER to "is there a physical keyboard?" HAS A KEYBOARD: | 68 | 14 | 21% | Opus 4.8 | Opus 5.5 | 2026-10-14 |
| src/systems/verbs.js | CBZ.verbs: ONE LIBRARY OF WHAT TWO PEOPLE DO TO EACH OTHER WITH THEIR HANDS. | 3,561 | 14 | 0% | Fable 5 | Opus 5.5 | 2026-11-25 |
| src/city/agency.js | THE STORY. A hitman in a motel room, and the Bureau. | 2,722 | 13 | 0% | Fable 5 | Opus 5.5 | 2026-11-22 |
| src/city/facades/adobe.js | "Pueblo Adobe": the Pueblo Revival house, 1905-1940 (Santa Fe, Albuquerque, Phoenix). | 132 | 13 | 10% | Opus 5 | Opus 5.5 | 2026-10-20 |
| src/city/dealership.js | THE CAR DEALER: the cars on the floor are the stock. | 294 | 12 | 4% | untagged (before) | Fable 5.2 | 2026-12-01 |
| src/city/weapon_thumbnails.js | the weapon-slot and torch faces. | 27 | 12 | 44% | Fable 5 | Opus 5.5 | 2026-10-22 |
| src/city/shopfloor.js | WHAT EVERY COUNTER SHOP SHARES: | 735 | 11 | 1% | untagged (before) | Opus 5.5 | 2026-11-22 |
| css/inventory.css | THE HOTBAR (systems/inventory.js). | 80 | 10 | 13% | Opus 4.8 | Opus 5.5 | 2026-10-14 |
| src/city/roles.js | WHO A PERSON IS, AND WHAT YOU CAN DO TO HIM. | 323 | 10 | 3% | Fable 5 | Opus 5.5 | 2026-10-14 |
| src/city/warroom.js | THE COMMANDER IN CHIEF. | 1,688 | 10 | 1% | Fable 5 | Opus 5.5 | 2026-11-22 |
| src/entities/tattoo.js | INK IN SKIN. OWNER (2026-09-29): | 1,837 | 10 | 1% | untagged (before) | Opus 5.5 | 2026-12-01 |
| src/systems/prisontrade.js | TRADE: TWO POCKETS ON ONE TABLE. | 385 | 10 | 3% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/city/compoundkit.js | THE CITY KIT: what you build on land you own. | 1,896 | 9 | 0% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/facade_openings.js | THE ONE WINDOW AND THE ONE DOOR. | 1,144 | 9 | 1% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/systems/handverbs.js | THE HANDS' VERBS, ONE COPY FOR EVERY GAME. | 238 | 9 | 4% | Opus 4.8 | Opus 5.5 | 2026-10-22 |
| src/city/carwheels.js | THE CAR WHEEL. One mesh per wheel, built once per (radius, width, style, rimFrac) and shar | 596 | 8 | 1% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/city/hitman_fallout.js | WHAT A KILL LEAVES BEHIND. | 692 | 8 | 1% | Fable 5 | Opus 5.5 | 2026-11-22 |
| src/city/metro.js | REAL CITIES AT REAL SCALE: | 1,672 | 8 | 0% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/phone_apps.js | WHAT THE PHONE DOES. The logic under city/phone.js's screen: | 1,850 | 8 | 0% | untagged (before) | Opus 5.5 | 2026-12-01 |
| src/city/stickup.js | WHAT A ROBBERY IS MADE OF BESIDES THE GUN: | 1,018 | 8 | 1% | Opus 4.8 | Fable 5.2 | 2026-11-22 |
| src/city/streetkit.js | EVERY STREET GRID, BUILT AS ONE THING. | 1,337 | 8 | 1% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/entities/verbposes.js | THE BODIES OF A TWO-PERSON VERB. | 855 | 8 | 1% | Fable 5 | Opus 5.5 | 2026-11-25 |
| src/systems/smoketrail.js | CBZ.smokeTrail: the smoke a moving thing leaves, drawn as shaded TUBES. | 259 | 8 | 3% | Opus 4.8 | Opus 5.5 | 2026-10-29 |
| src/city/house_yard.js | THE HOUSE LOT: a detached house standing on its land. | 1,107 | 7 | 1% | Opus 4.8 | Fable 5.2 | 2026-11-22 |
| src/city/newsroom.js | NEWS ONE. The one news channel, on every TV. | 1,680 | 7 | 0% | Fable 5.1 | Opus 5.5 | 2026-10-20 |
| src/city/speedway_race.js | RACING AT THE BULLRING, in the world. | 523 | 7 | 1% | Opus 4.8 | Opus 5.5 | 2026-10-11 |
| src/city/turftags.js | WHO HOLDS THIS BLOCK, SPRAYED ON ITS WALL. | 161 | 7 | 4% | Opus 4.8 | Fable 5.2 | 2026-12-01 |
| src/city/unitmodels.js | ONE UNIT, BUILT FOR THE CITY, ON ANY PAGE. | 206 | 7 | 3% | Opus 4.8 | Opus 5.5 | 2026-10-22 |
| src/entities/dutykit.js | CBZ.dutyKit: THE ONE OWNER OF POLICE KIT. | 583 | 7 | 1% | Fable 5 | Opus 5.5 | 2026-11-22 |
| src/systems/speech.js | SPEECH IS OVER THE SPEAKER'S HEAD. | 412 | 7 | 2% | Fable 5 | Opus 5.5 | 2026-10-22 |
| src/world/water_wakefield.js | THE WAKE FIELD: everything that disturbs water. | 887 | 7 | 1% | Opus 4.8 | Fable 5.2 | 2026-12-01 |
| src/city/airframe_kit.js | THE SHAPES EVERY CIVIL AIRCRAFT IS CUT FROM. | 588 | 6 | 1% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/carlod.js | A FAR CAR IS THE SAME CAR WITH FEWER TRIANGLES. | 891 | 6 | 1% | Opus 4.8 | Opus 5.5 | 2026-10-29 |
| src/city/cartrunk.js | A MAN IN THE TRUNK. OWNER: | 599 | 6 | 1% | Opus 4.8 | Opus 5.5 | 2026-10-22 |
| src/city/coup.js | THE SITUATION ROOM. The General shoots the President, then turns to you. | 578 | 6 | 1% | Fable 5 | Opus 5.5 | 2026-10-22 |
| src/city/hitman_m_sawyou.js | AUTHORED JOB: "REISS". | 1,190 | 6 | 1% | Fable 5 | Fable 5.2 | 2026-11-22 |
| src/city/ladder.js | CBZ.cityLadder: the city's body for the DEMAND LADDER. | 404 | 6 | 1% | Fable 5 | Opus 5.5 | 2026-10-22 |
| src/city/newsstudio.js | THE NEWS ONE STUDIO. The picture behind every TV. | 525 | 6 | 1% | Fable 5.1 | Opus 5.5 | 2026-10-20 |
| src/entities/handcuffs.js | CBZ.handcuffs: THE ONE PAIR OF HANDCUFFS. | 300 | 6 | 2% | Fable 5 | Opus 5.5 | 2026-09-28 |
| src/systems/climb.js | LADDERS. One climb for every body in every game. | 735 | 6 | 1% | Fable 5 | Opus 5.5 | 2026-10-09 |
| src/systems/prisonlaw.js | WHY the screws want you, and what happens when a fight breaks out in front of them. | 241 | 6 | 2% | Opus 4.8 | Opus 5.5 | 2026-09-27 |
| src/systems/spectator.js | THE DEAD PLAYER'S CAMERA on the disaster island. | 403 | 6 | 1% | Opus 4.8 | Opus 5.5 | 2026-10-14 |
| src/systems/verbs_strike.js | CBZ.verbs.strike and friends: | 2,211 | 6 | 0% | Opus 4.8 | Opus 5.5 | 2026-11-25 |
| src/world/ladderkit.js | THE LADDER, DRAWN. One rung ladder for every tower. | 264 | 6 | 2% | Opus 4.8 | Opus 5.5 | 2026-09-28 |
| src/world/treelod.js | ONE TREE AT EVERY DISTANCE. | 774 | 6 | 1% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/city/arsenal_data.js | THE ARSENAL TABLE. Pure data, no behaviour. | 93 | 5 | 5% | Fable 5 | Opus 5.5 | 2026-10-28 |
| src/city/betslip.js | THE ONE BET SLIP, and it is a piece of paper. | 281 | 5 | 2% | Opus 4.8 | Fable 5.2 | 2026-11-22 |
| src/city/borders.js | WHOSE GROUND IS THIS. | 497 | 5 | 1% | Fable 5 | Opus 5.5 | 2026-11-22 |
| src/city/brain_city.js | the city street as a CONFIGURATION of CBZ.brain. | 1,319 | 5 | 0% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/cardyn.js | THE CHASSIS: tyres, gearbox, suspension. | 464 | 5 | 1% | untagged (before) | Opus 5.5 | 2026-10-20 |
| src/city/carinstances.js | PARKED CARS DRAW INSTANCED, NOT ONE BY ONE. | 796 | 5 | 1% | Opus 4.8 | Opus 5.5 | 2026-10-20 |
| src/city/cityground.js | THE GROUND BETWEEN THE KERB AND THE WALL. | 946 | 5 | 1% | Fable 5 | Opus 5.5 | 2026-11-22 |
| src/city/compoundcrew.js | THE PEOPLE WHO LIVE IN YOUR COMPOUND. | 1,345 | 5 | 0% | Opus 4.8 | Opus 5.5 | 2026-10-14 |
| src/city/fitout_gang.js | THE GANG HIDEOUT, FITTED OUT. | 2,127 | 5 | 0% | Fable 5 | Opus 5.5 | 2026-10-13 |
| src/city/fitout_plans.js | HOW PEOPLE LIVE: the flats. | 898 | 5 | 1% | Fable 5 | Opus 5.5 | 2026-11-22 |
| src/city/hitman_m_duel.js | AUTHORED JOB: THE OTHER RIFLE. | 989 | 5 | 1% | Fable 5 | Fable 5.2 | 2026-11-22 |
| src/city/house_plan.js | A HOUSE IS A FLOOR PLAN (CBZ.cityHouse). | 889 | 5 | 1% | Fable 5 | Fable 5.2 | 2026-11-22 |
| src/city/interchange.js | THE GRADE-SEPARATED INTERCHANGE. | 727 | 5 | 1% | Fable 5 | Opus 5.5 | 2026-09-28 |
| src/city/politics.js | THE COUNTRY, AS ONE MODEL. | 1,557 | 5 | 0% | Fable 5 | Opus 5.5 | 2026-10-14 |
| src/city/president_book.js | THE BRIEFING BOOK ON THE PRESIDENT'S DESK. | 485 | 5 | 1% | Fable 5.1 | Opus 5.5 | 2026-10-28 |
| src/city/president_storm.js | THEY COME FOR HIM IN HIS OWN HOUSE. | 364 | 5 | 1% | Fable 5.1 | Opus 5.5 | 2026-10-28 |
| src/core/clusterlights.js | CBZ.clusterLights: HUNDREDS OF LIGHTS, NO RECOMPILES (Forward+ clustered shading, three r1 | 123 | 5 | 4% | Opus 4.8 | Opus 5.5 | 2026-11-02 |
| src/systems/bodyfall.js | HOW A PERSON GOES DOWN. | 850 | 5 | 1% | Opus 4.8 | Opus 5.5 | 2026-11-25 |
| src/systems/bodymove.js | ONE MOVER FOR A HUMAN BODY, AND THE NET UNDER IT. | 349 | 5 | 1% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/systems/gpufx.js | CBZ.gpuParticles: THE particle engine. | 894 | 5 | 1% | Opus 4.8 | Opus 5.5 | 2026-11-02 |
| src/systems/melee.js | CBZ.melee: HOW PEOPLE FIGHT, the deciding half. | 926 | 5 | 1% | Fable 5 | Opus 5.5 | 2026-11-24 |
| src/systems/prisonwarden.js | THE WARDEN RUNS THE PRISON. | 1,762 | 5 | 0% | Fable 5 | Opus 5.5 | 2026-11-22 |
| src/systems/smokeplume.js | CBZ.smokePlumes: a fire's smoke as raymarched PLUMES, not point sprites. | 470 | 5 | 1% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/city/carseats.js | THE ONE SEAT MODEL. OWNER: | 459 | 4 | 1% | Opus 4.8 | Opus 5.5 | 2026-10-22 |
| src/city/fitout.js | THE WALK-IN FIT-OUT. OWNER: | 1,795 | 4 | 0% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/city/streetlife.js | THE PEOPLE ON THE PAVEMENT. | 2,262 | 4 | 0% | Opus 4.8 | Opus 5.5 | 2026-10-22 |
| src/core/bakecache.js | THE WORLD IS BAKED ONCE PER VERSION, NOT ONCE PER VISIT. | 418 | 4 | 1% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/core/rectgrid.js | A GRID INDEX OVER RECTS, for the build's field scans. | 34 | 4 | 12% | Fable 5 | Opus 5.5 | 2026-09-29 |
| src/entities/hats.js | THE HAT LIBRARY (CBZ.hats). | 1,136 | 4 | 0% | Opus 4.8 | Opus 5.5 | 2026-11-02 |
| src/systems/helditems.js | THE CHARGE, THE DETONATOR AND THE FRAG ARE IN YOUR HAND, AND THE ONE USE INPUT DOES WHAT T | 512 | 4 | 1% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/systems/prisondoorwatch.js | A DOOR OPENED OFF THE CLOCK IS NOTICED. | 646 | 4 | 1% | Fable 5.1 | Opus 5.5 | 2026-09-30 |
| src/systems/seat_exit.js | THE WAY OUT OF WHATEVER YOU ARE SITTING IN. | 319 | 4 | 1% | Fable 5 | Opus 5.5 | 2026-10-28 |
| src/weapons/appearances/c4.js | THE CHARGE AND THE DETONATOR, AS OBJECTS. | 200 | 4 | 2% | Opus 4.8 | Opus 5.5 | 2026-09-29 |
| src/world/prisonoutside.js | OUT OF THE WIRE IS NOT OUT. | 998 | 4 | 0% | Fable 5.1 | Opus 5.5 | 2026-12-01 |
| src/city/dogbrain.js | WHAT A DOG DECIDES. Pure: | 174 | 3 | 2% | untagged (before) | Opus 5.5 | 2026-10-09 |
| src/city/frontline.js | THE GROUND WAR IS FOUGHT, IN THE WORLD. | 432 | 3 | 1% | Fable 5 | Opus 5.5 | 2026-10-11 |
| src/city/fuel_hazards.js | FUEL LEAKS, SHOOTABLE OIL FIRE TRAILS & MASSIVE REALISTIC BLEVE EXPLOSIONS (TANKER TRUCKS  | 1,135 | 3 | 0% | untagged (before) | untagged (after) | 2026-12-01 |
| src/city/metro_ground.js | EVERYTHING ON THE GROUND OF A METRO, AND THE FLOOR. | 3,195 | 3 | 0% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/city/metro_promote.js | A METRO BUILDING THAT GETS HIT BECOMES A REAL ONE. | 361 | 3 | 1% | Fable 5 | Opus 5.5 | 2026-11-22 |
| src/systems/escapeplan.js | THE ESCAPE IS A PLAN. | 593 | 3 | 1% | Fable 5 | Opus 5.5 | 2026-11-23 |
| src/world/armorykit.js | CBZ.armoryKit: KIT ON DISPLAY IS THE KIT PEOPLE WEAR. | 551 | 3 | 1% | Opus 4.8 | Opus 5.5 | 2026-10-20 |
| src/world/basekit.js | ONE BASE PLANNER AND ONE KIT FOR EVERY MILITARY BASE. | 1,277 | 3 | 0% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/world/treefoot.js | WHERE A TREE MEETS THE GROUND. | 222 | 3 | 1% | Fable 5 | Opus 5.5 | 2026-10-11 |
| src/city/dissent.js | THE COUNTRY TURNS ON ITS PRESIDENT, AND YOU SEE IT COMING. | 431 | 2 | 0% | Fable 5 | Opus 5.5 | 2026-10-11 |
| src/city/emergencykit.js | THE EMERGENCY FLEET, built like real ones. | 1,414 | 2 | 0% | Fable 5.1 | Opus 5.5 | 2026-10-22 |
| src/city/fueltanker.js | HIGH-CRAFT CYLINDRICAL FUEL TANKER TRUCK. | 382 | 2 | 1% | untagged (before) | untagged (after) | 2026-12-01 |
| src/city/mob.js | THE CROWD THAT MOVES: | 2,528 | 2 | 0% | Fable 5.1 | Opus 5.5 | 2026-10-22 |
| src/city/street_hardware.js | THE STEEL ON THE CORNER, AND THE LIGHT IT THROWS ON THE ROAD. | 782 | 2 | 0% | Fable 5 | Opus 5.5 | 2026-10-11 |
| src/systems/roadgraph.js | CBZ.roadGraph: THE ONE WAY A VEHICLE FINDS ITS WAY, on any map. | 680 | 2 | 0% | Fable 5.1 | Opus 5.5 | 2026-10-11 |
| src/world/island_dressing.js | THE DISASTER ISLAND'S TOWN, BETWEEN THE BUILDINGS. | 1,837 | 2 | 0% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/world/worldplan.js | THE WORLD PLAN. Gang City's country, stated once. | 731 | 2 | 0% | Fable 5 | Fable 5.2 | 2026-11-22 |
| src/city/army.js | ONE ARMY. Gang City's door to the battle core. | 336 | 1 | 0% | Opus 5 | Opus 5.5 | 2026-10-28 |
| src/city/hitman_m_army.js | THE PROTECTED MAN. (authored jobs "army", "column") OWNER: | 1,203 | 1 | 0% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/city/house_metro.js | A METRO SUBURB'S HOUSE, MADE REAL WHILE YOU ARE ON ITS STREET. | 999 | 1 | 0% | Fable 5 | Opus 5.5 | 2026-12-01 |
| src/city/lowport_harbour.js | LOWPORT'S HARBOUR. Veridia's second town is "Lowport, the harbour town", and it had nothin | 473 | 1 | 0% | Fable 5 | untagged (after) | 2026-12-01 |
| src/city/verbwheel.js | THE WHEEL: everything you can do to one thing. | 392 | 1 | 0% | Fable 5.1 | Opus 5.5 | 2026-10-22 |
| src/core/prisonlazy.js | THE PRISON IS BUILT THE FIRST TIME IT IS NEEDED. | 337 | 1 | 0% | Opus 4.8 | Opus 5.5 | 2026-12-01 |
| src/core/sight.js | WHAT THE CAMERA CAN SEE. | 336 | 1 | 0% | Opus 5 | untagged (after) | 2026-12-01 |
| src/core/slice.js | CITY SLICES: boot one piece of Gang City as its own world. | 376 | 1 | 0% | Opus 4.8 | Opus 5.5 | 2026-11-22 |
| src/entities/people.js | THE BLENDER PEOPLE: real human bodies, skinned, on the game's own rig. | 2,749 | 1 | 0% | untagged (before) | Opus 5.5 | 2026-11-07 |
| src/systems/debris.js | REAL DEBRIS. One fracture path for every game. | 3,407 | 1 | 0% | Opus 4.8 | Opus 5.5 | 2026-10-29 |
| src/systems/verbs_pickup.js | CBZ.verbs.pickup: TAKING A THING, WITH A HAND. | 1,594 | 1 | 0% | Opus 5 | Opus 5.5 | 2026-11-23 |

## What old code looks like (habits)

Each habit's rate per 1,000 lines in old lines vs new lines across the whole game. Above 1x means old code does it more. Useful when reading, not as a test: new files written in the old style (city/dossier.js, the building facades) score as old here, and `git blame -C -C -C` shows they are new.

| habit | old per 1k | new per 1k | old vs new |
|---|---:|---:|---:|
| `CONFIG.` / `CFG.` flags | 5.9 | 0.6 | 9.5x |
| `var` declarations | 4.6 | 0.5 | 8.9x |
| `console.log` | 0.1 | 0.0 | 6.1x |
| `window.CBZ` | 1.7 | 0.3 | 4.8x |
| `async` / `await` | 0.1 | 0.0 | 2.5x |
| decorative banner comments `// ====` / `// ----` | 14.3 | 7.8 | 1.8x |
| `document.createElement` | 0.7 | 0.4 | 1.5x |
| `// TODO` / `FIXME` / `HACK` | 0.0 | 0.0 | 1.5x |
| `== null` / `!= null` | 12.2 | 8.9 | 1.4x |
| `??` nullish | 0.0 | 0.0 | 1.3x |
| template strings | 0.1 | 0.1 | 1.2x |
| `CBZ.surv` (Disaster Island state) | 0.3 | 0.3 | 1.2x |
| `Math.random()` (unseeded) | 1.4 | 1.3 | 1.1x |
| `setTimeout` / `setInterval` | 0.2 | 0.2 | 1.1x |
| `innerHTML =` | 0.1 | 0.1 | 1.0x |
| optional chaining `?.` | 0.0 | 0.0 | 1.0x |
| `catch (e) {}` (silent catch) | 5.0 | 5.1 | 1.0x |
| `const {` destructuring | 0.2 | 0.2 | 0.9x |
| `try {` | 7.3 | 8.3 | 0.9x |
| `.traverse(` | 0.4 | 0.5 | 0.9x |
| `function (` anonymous functions | 21.4 | 28.9 | 0.7x |
| `MeshLambertMaterial` | 0.7 | 1.1 | 0.7x |
| `MeshStandardMaterial` | 0.1 | 0.2 | 0.7x |
| magic hex colours `0x......` | 8.1 | 15.1 | 0.5x |
| `new THREE.` inside a line (allocation) | 7.8 | 15.8 | 0.5x |
| `typeof x === "undefined"` | 0.4 | 0.9 | 0.4x |
| `BoxGeometry` | 0.7 | 1.8 | 0.4x |
| `.forEach(` loops | 1.2 | 3.5 | 0.4x |
| `.clone()` | 0.2 | 0.8 | 0.3x |

### CBZ names only old code uses

Shared names (`CBZ.x`) that appear 8+ times in old lines and never in a new line: systems no new model has touched.

| name | old uses | files |
|---|---:|---|
| CBZ.npcEcon | 111 | city/civilwar.js, city/elections.js, city/migration.js, city/polwar.js +10 |
| CBZ.econState | 70 | city/approval.js, city/countries.js, city/migration.js, city/polwar.js +11 |
| CBZ.market | 69 | city/economy.js, city/regimes.js, city/peds.js, net/netpersist.js +7 |
| CBZ.cityIdentities | 63 | city/aim_dossier.js, city/companies.js, city/gangs.js, city/identity.js +6 |
| CBZ.centralbank | 61 | city/bank.js, net/netpersist.js, sim/centralbank.js, sim/bonds.js +3 |
| CBZ.assets | 50 | city/assets.js, city/placement.js, city/towngen.js, city/villagekit.js +4 |
| CBZ.cityFamilyTree | 49 | city/births.js, city/childhood.js, city/crown.js, city/familytree.js +8 |
| CBZ.inflation | 48 | city/approval.js, net/netpersist.js, sim/econstate.js, sim/bonds.js +4 |
| CBZ.rankKnows | 35 | city/captain.js, city/factions.js, city/garrison.js, city/gangs.js +7 |
| CBZ.bonds | 34 | net/netpersist.js, sim/bonds.js, sim/inflation.js, sim/hyperinflation.js |
| CBZ.demographics | 32 | city/crown.js, city/demographics.js, city/migration.js, city/peds.js +2 |
| CBZ.predatorKit | 31 | city/dogs.js, city/marine_frenzy.js, city/marine_predation.js, city/peds.js +7 |
| CBZ.migration | 30 | city/civilwar.js, city/migration.js, net/netpersist.js, sim/forex.js |
| CBZ.cityVehiclesReset | 29 | city/inventory.js, city/mode.js, city/militaryvehicles.js, city/playeraircraft.js +2 |
| CBZ.stateWall | 28 | city/construction.js, city/presidency.js |
| CBZ.billionaires | 28 | city/economy.js, city/peds.js, city/take.js, sim/billionaires.js +3 |
| CBZ.predatorHunt | 28 | city/dogs.js, city/marine_frenzy.js, city/marine_predation.js, city/peds.js +6 |
| CBZ.sharkBrain | 28 | city/marine_predation.js, city/wildlife_orca.js, city/wildlife_shark.js, city/wildlife.js |
| CBZ.jailTell | 27 | city/explosives.js, systems/detection.js, systems/capture.js, systems/lockdown.js +4 |
| CBZ.cityBerth | 26 | city/approach.js, city/boatyard.js, city/captain.js, city/marina.js +3 |
| CBZ.cityMemberPutInWork | 26 | city/careers.js, city/contracts.js, city/playergang.js, city/racket.js |
| CBZ.survHoles | 26 | modes/survival.js, systems/disasters.js, world/groundshaft.js |
| CBZ.fpsResetWeapons | 25 | city/campaign.js, city/mode.js, city/origins.js, city/wanted.js +5 |
| CBZ.deathPose | 24 | battle/damage.js, net/netactors.js, net/networld.js, systems/ape_combat.js +5 |
| CBZ.rankCan | 24 | city/captain.js, city/careers.js, city/factions.js, city/gangs.js +7 |
| CBZ.hitstop | 22 | core/loop.js, city/vehicles.js, systems/state.js, warlord/deaths.js |
| CBZ.charHeadY | 21 | city/aim_dossier.js, city/gangs.js, city/officejobs.js, city/playergang.js +5 |
| CBZ.heliFleet | 21 | city/airtraffic.js, city/aircraft.js, city/arena_fights.js, city/militaryvehicles.js +6 |
| CBZ.resetWeaponInventory | 21 | city/campaign.js, city/mode.js, city/origins.js, net/netpersist.js +3 |
| CBZ.slowmo | 21 | core/loop.js, systems/state.js, warlord/deaths.js |
| CBZ.cityMarina | 20 | city/boatyard.js, city/captain.js, city/marina.js |
| CBZ.factionMigrated | 20 | city/careers.js, city/factions.js, city/gangs.js, city/level.js +4 |
| CBZ.cityPaintSlot | 20 | city/clothes.js, city/millionaires.js, city/outfits.js, city/vips.js +2 |
| CBZ.noteGangIncident | 20 | entities/ai.js, systems/combat.js, systems/economy.js, systems/fpsmode.js |
| CBZ.cityScorch | 19 | city/airtraffic.js, city/bunkers.js, city/demolition.js, city/gangs.js +4 |
| CBZ.predatorPose | 19 | city/creature_combat.js, city/wildlife.js, systems/ape_combat.js, systems/predator_anim.js +1 |
| CBZ.clearGore | 19 | city/mode.js, modes/survival.js, modes/gungame.js, systems/gore.js +3 |
| CBZ._landmassBuilders | 19 | city/worldmap.js, core/studio.js, systems/bootprogress.js, world/mountain_detail.js +2 |
| CBZ.cityDamageBuilding | 18 | city/airtraffic.js, city/aircraft.js, city/crashfx.js, city/buildings.js +4 |
| CBZ.cityCompanies | 18 | city/citystaff.js, city/companies.js, city/economy.js, city/insurance.js +1 |
| CBZ.crown | 18 | city/crown.js, city/presidency.js, city/regimes.js, net/netpersist.js |
| CBZ.citySurrender | 18 | city/gangops.js, city/loyalty.js, city/racket.js, city/protection.js +1 |
| CBZ.desertCity | 18 | core/studio.js, systems/ordnance.js, world/desertcity.js |
| CBZ.baseAt | 18 | net/netpersist.js, systems/baseclaim.js, systems/building.js, systems/buildmode.js +1 |
| CBZ.roadSpeedLimit | 17 | city/carcluster.js, city/roadrules.js |
| CBZ.cityOfficeDesks | 17 | city/companies.js, city/insurance.js, city/officejobs.js |
| CBZ.onWeaponInventoryChanged | 17 | city/combat.js, city/inventory.js, city/police.js, city/wanted.js +2 |
| CBZ.cityTakeLegacy | 17 | city/family.js, city/gangops.js, city/piracy.js, city/social.js +2 |
| CBZ.roomFurnish | 17 | city/govcomplex.js, city/buildings.js, city/interior_programs.js, config.js +3 |
| CBZ.lightRig | 17 | city/mode.js, core/daynight.js, core/lights.js, core/gfx.js +1 |
| CBZ.COL | 17 | config.js, world/adminwing.js, world/door.js, world/exit.js +3 |
| CBZ.camPitchRange | 17 | systems/camera.js, systems/gamepad.js, systems/fpsmode.js, systems/touch.js |
| CBZ.cityZoneControl | 16 | city/candidacy.js, city/economy.js, city/elections.js, city/turf.js |
| CBZ.cityLockRegister | 16 | city/bunkers.js, city/loyalty.js, world/adminwing.js, world/gunroom.js +1 |
| CBZ.rankHolder | 16 | city/factions.js, city/garrison.js, city/insurance.js, city/militia.js +3 |
| CBZ.addPack | 16 | entities/coins.js, entities/ai.js, systems/prisondrops.js, world/gunroom.js +2 |
| CBZ.prisonRoof | 16 | world/adminwing.js, world/corridors.js, world/corridorkit.js, world/prisongrounds.js +2 |
| CBZ.cityGangHQ | 15 | city/aigoals.js, city/contracts.js, city/gangs.js, city/hud.js +2 |
| CBZ.ordnanceBusSites | 15 | city/aircraft.js, city/combat.js, city/militaryvehicles.js, city/playeraircraft.js +3 |
| CBZ.cityHouseholdJoin | 15 | city/births.js, city/family.js, city/housing.js, city/social.js +1 |
| CBZ.cityPlayerGangExists | 15 | city/careers.js, city/interact.js, city/playergang.js, city/racket.js +1 |
| CBZ.cityTargetsPlayer | 15 | city/hud.js, systems/fullmap.js, systems/markers.js |
| CBZ.duskness | 15 | city/world.js, core/daynight.js, core/lights.js, core/sky.js +3 |
| CBZ.treeAudit | 14 | city/aircraftimpact.js, city/biome_forest.js, city/childhood.js, city/continent.js +8 |
| CBZ.cityZoneOwner | 14 | city/careers.js, city/economy.js, city/elections.js, city/roofloot.js +2 |
| CBZ.civic | 14 | city/civic.js, city/shops.js, city/statecraft.js |
| CBZ.wildlifeScale | 14 | city/creature_combat.js, city/wildlife_traits.js, city/wildlife_orca.js, city/wildlife_shark.js +2 |
| CBZ.structDamage | 14 | city/crashfx.js, systems/baseclaim.js, systems/fpsmode.js, systems/structdamage.js |
| CBZ.tpPresenting | 13 | city/camera.js, systems/camera.js, systems/holsterprops.js, systems/fpsmode.js |
| CBZ.flashToast | 13 | city/campaign.js, systems/detection.js, systems/capture.js, systems/hud.js +2 |
| CBZ.cityGangSetPlayerFriendly | 13 | city/civic.js, city/gangops.js, city/gangs.js, city/playergang.js +1 |
| CBZ.citySuitStyles | 13 | city/clothes.js, city/outfits.js, warlord/outfits.js, warlord/wardrobe.js |
| CBZ.cityWorkAnchors | 13 | city/giglife.js, city/officejobs.js, city/regionlife.js, city/worldmap.js |
| CBZ.propPurposeReset | 13 | city/furniture.js, city/buildings.js, city/interior_programs.js, city/propuse.js |
| CBZ.sharkCanEngulfHull | 13 | city/marine_predation.js, city/wildlife_tame.js, world/sea_craft.js |
| CBZ.cityClearConvict | 13 | city/mode.js, city/prison_bridge.js, city/wanted.js, config.js |
| CBZ.camFreeLook | 13 | city/view.js, systems/camera.js, systems/touch.js |
| CBZ.cityMountedAnimal | 13 | city/wildlife_tame.js, entities/survivorbot.js, modes/shark_sim.js, systems/camera.js +2 |
| CBZ.DIM | 13 | config.js, warlord/props.js, world/prisongrounds.js, world/razorwire.js +3 |
| CBZ.groundBaseAt | 13 | systems/bunkerspace.js, systems/craters.js, systems/digsite.js, systems/solidground.js +2 |
| CBZ.cityScatterInRegion | 12 | city/biome_farmland.js, city/biome_snow.js, city/island_military.js, city/regionlife.js +1 |
| CBZ.scatterRocks | 12 | city/biome_desert.js, world/mountain_detail.js, world/rockscliffs.js, world/terrain.js +1 |
| CBZ.goreChumList | 12 | city/fishing.js, city/marine_predation.js, city/swim.js, games/ocean.js +2 |
| CBZ.cityRankName | 12 | city/gangs.js, city/level.js, city/playergang.js, city/power.js |
| CBZ.carOccupancyReseat | 12 | city/gangs.js, city/traffic.js, city/vehicles.js |
| CBZ.marineHullPending | 12 | city/piracy.js, city/yachts.js, world/water_hulls.js |
| CBZ.citySeaBedDepthAt | 12 | city/swim.js, city/wildlife.js, world/terrain_overhaul.js, world/water_survival.js +1 |
| CBZ.survNavRing | 12 | city/wildlife.js, modes/shark_sim.js, world/water_survival.js |
| CBZ.fixedStep | 12 | core/loop.js, entities/survivorbot.js, net/survnet.js, systems/fixedstep.js |
| CBZ.addCasePressure | 12 | entities/ai.js, entities/guards.js, systems/detection.js, systems/economy.js |
| CBZ.cityHolds | 11 | city/armored.js, city/family.js, city/insurance.js, city/piracy.js +1 |
| CBZ.cityHousing | 11 | city/births.js, city/childhood.js, city/economy.js, city/housing.js +1 |
| CBZ.roadGapRun | 11 | city/biome_farmland.js, city/island_military.js, city/island_airport.js, city/roadrules.js |
| CBZ.vehicleHoldOf | 11 | city/boarding.js, city/vehicle_hold.js |
| CBZ.setRole | 11 | city/campaign.js, city/presidency.js, city/prison_bridge.js, city/wanted.js +1 |
| CBZ.isProtectedActor | 11 | city/childhood.js, city/piracy.js, systems/childsafe.js, systems/fpsmode.js |
| CBZ.propSeatNpc | 11 | city/family.js, city/interior_programs.js, city/propuse.js |
| CBZ._combatIQAdopted | 11 | city/garrison.js, city/gangs.js, city/police.js, city/peds.js +2 |
| CBZ.cityStartGangWar | 11 | city/gangs.js, city/racket.js, city/peds.js, city/turf.js |
| CBZ.marineBleed | 11 | city/marine_frenzy.js, city/marine_predation.js, city/wildlife_tame.js, systems/wounds.js +1 |
| CBZ.predatorStagger | 11 | city/marine_predation.js, city/wildlife_orca.js, systems/predator.js |
| CBZ.predatorMedium | 11 | city/marine_predation.js, city/wildlife_orca.js, city/wildlife_shark.js, city/wildlife_tame.js +2 |
| CBZ.cityPoliceForceAdd | 11 | city/militia.js, city/police.js, city/statecraft.js |
| CBZ.cityTraitShift | 11 | city/social.js, city/vehicles.js |
| CBZ.AB_TEST | 11 | config.js, entities/crowd.js, systems/simulation.js |
| CBZ.cityWildlifeSpawnAt | 11 | city/wildlife.js, modes/shark_title.js, modes/shark_sim.js |
| CBZ.setQualityLevel | 11 | core/profile.js, core/quality.js, systems/settings.js |
| CBZ.npcEmote | 11 | entities/ai.js, entities/guards.js, systems/economy.js, systems/intimidate.js |
| CBZ.chunks | 11 | systems/chunks.js, systems/pieces.js |
| CBZ.marinePodNeeded | 10 | battle/probe.js, city/marine_predation.js, city/wildlife_orca.js |
| CBZ.cityCamps | 10 | city/aigoals.js, city/peds.js, city/props.js |
| CBZ.blastAudit | 10 | city/aircraft.js, city/combat.js, city/militaryvehicles.js, city/playeraircraft.js +3 |
| CBZ.arenaVenue | 10 | city/arena_fights.js, city/arena_venue.js |
| CBZ.fishSpotRegister | 10 | city/beach.js, city/fishing.js, city/marina.js, city/river.js |
| CBZ.treeGrammarLegacy | 10 | city/biome_forest.js, city/continent.js, city/expansion.js, world/treeaudit.js +1 |
| CBZ.cityPropVault | 10 | city/cashstore.js, city/interact.js, city/propertyvault.js |
| CBZ.creatureTonicRoll | 10 | city/creature_combat.js, city/marine_predation.js, city/wildlife_orca.js |
| CBZ.cityOccupyBuilding | 10 | city/gangs.js, city/occupy.js, city/power.js, city/presidency.js |
| CBZ.cityNpcLedger | 10 | city/identity.js, city/schedule.js, net/netpersist.js, net/sqlitedb.js |
| CBZ.roomPlan | 10 | city/buildings.js, city/interior_programs.js, config.js, world/roombuild.js |

### CBZ names that are 90%+ old

| name | old uses | new uses | files |
|---|---:|---:|---:|
| CBZ.cityFeed | 262 | 16 | 46 |
| CBZ.factions | 226 | 9 | 24 |
| CBZ.cityWorldCollect | 157 | 4 | 46 |
| CBZ.marineHulls | 116 | 5 | 19 |
| CBZ.corps | 108 | 7 | 15 |
| CBZ.PRIO | 91 | 8 | 25 |
| CBZ.cityLedgerEntry | 76 | 6 | 22 |
| CBZ.waterField | 66 | 7 | 26 |
| CBZ.registerFacade | 64 | 5 | 34 |
| CBZ.weaponPhysics | 63 | 2 | 11 |
| CBZ.forex | 62 | 2 | 7 |
| CBZ.stocks | 58 | 1 | 11 |
| CBZ.cityFlavor | 49 | 4 | 15 |
| CBZ.cityLedgerLive | 47 | 2 | 13 |
| CBZ.cityCampaignActive | 39 | 2 | 13 |
| CBZ.registerWorkAnchor | 38 | 1 | 13 |
| CBZ.currency | 37 | 2 | 5 |
| CBZ.hunger | 36 | 3 | 9 |
| CBZ.elections | 36 | 3 | 9 |
| CBZ.hashN | 36 | 1 | 10 |
| CBZ.aiTactics | 35 | 1 | 5 |
| CBZ.terrainHeight | 34 | 3 | 13 |
| CBZ.spawnCityTraffic | 34 | 1 | 8 |
| CBZ.cityRefreshTurfHud | 30 | 1 | 6 |

## Whole game by model

| model | lines | share |
|---|---:|---:|
| Opus 5.5 | 466,209 | 49% |
| Opus 5 | 155,575 | 17% |
| Fable 5 | 138,750 | 15% |
| Opus 4.8 | 50,449 | 5% |
| Fable 5.2 | 40,875 | 4% |
| untagged (before) | 36,819 | 4% |
| untagged (after) | 33,690 | 4% |
| Fable 5.1 | 20,247 | 2% |
| Claude | 214 | 0% |

## Look at one file line by line

```
node tools/old-code.mjs --file src/race/race_track.js
```

Prints each line with OLD/new, the model and the date. `docs/old-code/files.csv` has every file with all columns for sorting.
