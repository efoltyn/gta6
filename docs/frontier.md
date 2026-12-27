# Frontier

Open `index.html?mode=city&frontier=1` on the development server or launch Frontier from the games portal. Land is sold in the phone's Zillow app: every survey lot is a listing under Land, with its price, its distance and a GPS button, and you can buy it there from anywhere. You can also buy a lot at its green survey sign by the road: walk up and press E, or tap the sign on touch. Building happens at the lot. At the sign of a lot you own, E builds a cabin, hold E builds apartments, and the wheel (Q, or a tap on touch) also has the 24-storey skyscraper. Your deed in Zillow shows the same three buttons; away from the lot they set a route to it instead. Towns, lots, homes and landmarks are destinations on the full map. To rename a town, find its mayor near the town centre, choose Rename and type the new name.

The title offers two starts. The Settler begins in Juniper. The Pilot is the Gang City Pilot story with the same aircraft list, and it begins in the air south of Rivergate, heading north along the main road toward Juniper. Fort Brandt supplies the military aircraft. The survey has no airport, so an airliner or business jet is built for the flight. As in Gang City, the Pilot is a separate character with a separate save.

## Crime: the towns, the round and the chase

**Every town has a crew and a motel.** `world.js` lays out both beside the road into town: `F.motelSites()` (one a town, six more on the open highway; Juniper keeps the one on its street plan) and `F.crewSites()` (a crew house on the other side). `places.js` stands them: `CBZ.cityMotelStand` (`city/motel.js`), and a derelict lot like Gang City's for the crew, so `city/gangs.js` seats a crew in it. With nineteen such lots all thirteen crews have a home. A crew far from you is a list of ranks (`CBZ.CITY.crewBenchM`, 260 m) and stands up out of sight as you come.

**A motel is a business.** Trade `motel`: a till, a clerk at the desk, guests on the walk. Two rooms are let: $45 at the desk until noon (`city/lodging.js`), the door opens to you, and its bed is a full night's rest.

**Registers move by the sale** (`city/shops.js`, THE SALES BOOK). A shop's day is a list of baskets at real prices, dealt once from the seed. The drawer opens on a float, takes each sale, and is dropped into the safe about every two hours. Everything taken is an entry in the same book, so a dollar robbed is a dollar the safe never gets. A shop you can see is attended (`city/customers.js`): people walk in, look round, queue and pay, and only that goes in.

**The round** (`city/racket.js`). Offer protection at a counter with your hands empty, or extort at gunpoint. What the owner says depends on who you are to him. Each day he puts your envelope by out of what he really took. The phone's Rounds app and the map show who pays, what is waiting and who is in trouble.

**The chase** (`city/chase.js`). When one of your shops is robbed the owner calls: how much, and which way he went. The thief has the drawer and your envelope on him. He makes for a parked car, a motel room, his crew's house or the road out; he tires, looks back, and when he is caught he fights or puts his hands up. A motel clerk will tell you which room he is in. Give the money back over the counter and the owner is yours; keep it and he hears the next day; let two robbers go and he stops paying.

Checks, all plain Node: `tools/till-ledger-check.mjs`, `tools/chase-check.mjs`, `tools/racket-check.mjs`, `tools/frontier-motels-check.mjs`. `tools/lib/city-node.mjs` boots the whole page in Node with nothing drawn.

**A crew's house is lived in** (`src/frontier/yards.js`). Fence of roofing iron and boards with the gate standing open, a fire in an oil drum, a sofa under the boarded window with the crew's letters on it, an engine on a chain, two cars, a dog. `lot.building.hang` is where the first men of a house stand or sit; `gangs.js` puts them there. The drive to it, and every other drive off the grid, is `approach.js`'s worn asphalt; a motel's court meets the road by itself (`building.ownDrive`).

**A shop is as full as its trade.** Chairs and stools are loose pieces (`systems/pushables.js`), and their pools are culled by where they stand in the world. The diner and the bar are laid out in `city/fitout_trades.js` for the shell they get. To see a room without a browser: `tools/lib/soft-shot.mjs` draws what stands in the Node city (`tools/lib/city-node.mjs`).

## Arms, the crowd with rifles, and the gold

**What a country has is counted** (`src/frontier/arms.js`). Rifles, ammunition, rockets, gun trucks and tanks are goods like any other (`F.GOODS`) and lie in crates one can carry. Countries send each other consignments: a gift to an ally at war (the move "Send weapons"), or a sale (the move "Sell weapons", $18k, $24k or $42k from the buyer's treasury). Each load is a job in the realm's book with a road, a time and a price. It arrives, or somebody takes it.

**On the road it is a real load** (`convoy.js`). Come near one and it is a Longhauler with its crates, soldiers, sometimes a pickup with a gun on the bed. The Kites, an enemy at war with the buyer, and now and then a gang come for it: one pickup across the road, one behind. When they win they open the first crate where it stands, carry its rifles from then on, move four crates to their own bed and drive the lorry home. That stock is in their hands afterwards: camp guards, patrols, drive-bys and soldiers draw their guns from it (`F.arms.gunOf`).

**The job** (`gunrun.js`). Arlen Fitch, in the aircraft boneyard at Marigold and on the phone, pays for a drive: a semi full of rifles, forty year old cartridges that need a new label, and later an Atlas with gun trucks or a tank chained in the hold. Pay follows what arrives. He also buys what you stole, at 42 cents on the dollar.

**The crowd** (`rising.js`). Every ruler has people who want him gone, more of them the less he is liked. By night one of the guards at the army's base puts eight crates out by the road for them, and they come with a pickup and a gun truck (whoever is there first has the crates); you can sell them a lorry load as well. With enough rifles they stand before his house at five in the afternoon and shoot. If his guards fall, the leader of the opposition rules that evening, under another form of state, and a conquered country is free. The Kites do the same with trucks once they hold two hundred rifles, and leave a junta. In Juniper the crowd at the White House does it: rifles come up under the coats, the police line breaks and they go in armed (`city/president_public.js`, `city/president_storm.js`).

**The gold** (`goldhouse.js`, its ground in `gold_plots.js`). Every country has a house with no name, at the end of a track that is on no map: a fence, eight soldiers, a gun truck and a board that says NO ENTRY. Under it are a ramp a van can take, the keeper's room, a vault door and blocks of 400 ounce bars. Juniper has 184,320 of them, about $273 billion at $3,700 an ounce. Get in with the captain's key and the keeper, with two charges, or by ruling the country. A tray is four bars, fifty kilos. Fitch gives eight cents on the dollar, up to $3 million a day. The country that loses gold loses calm, approval and part of its treasury, and whoever conquers a country takes most of its gold. Towns gossip about the house, and Fitch sells the place of one for $5,000.

**Cash and stones.** In Frontier a bank vault holds real vault cash, jewelers keep loose diamonds in the safe, and two armored trucks can be on the roads at a time.

## World and saves

The new survey in `src/frontier/world.js` supplies a new street plan, coastline, elevation mesh, physics sampler, mountain ridges and an explicit set of city builders. The original city mode provides the avatar, vehicle, NPC, commerce, jail and combat systems. The survey includes 16 towns and seven islands. The maps share the runtime and art. Distant buildings are far copies of what the survey itself builds: a town plan belongs to the builder that raises it (`city/metro.js` `builtPlans`), so none of Gang City's towns stands on this map. The other city prologues and multiplayer synchronization of the new survey are outside this build.

The ground and the full map share one land-cover function, `paint()` in `world.js`. It uses Gang City's palette and the geology kit in `world/mountain_detail.js`. Mountain flanks are forested up to a treeline. Steep ground shows granite strata. Snow follows the gullies and leaves the ridges bare, and the north's lowland is snow broken by conifer stands. The mesh decodes its colours through `CBZ.groundLinear`, the same decode as Gang City's ground.

`places.js` connects the highway and town kits and registers homes, wildlife and landmarks. `life.js` adds the survey parcels and their sign, the mayors who rename their towns, construction, and the list of destinations the map reads (`CBZ.frontier.destinations()`). Land ownership uses the Frontier instance of the city market. A local survey record stores names and building choices. Clear it with the game's new-life control. Selling a plot transfers the land while the constructed building remains. The new towers have a physical shell, stairs and a lift. Automatic rental businesses and elections are outside the construction and mayor features.

## Cost and validation

Run `bash tools/frontier-bench.sh /tmp/frontier-results`, then `node tools/frontier-report.mjs /tmp/frontier-results`. Each stage starts a fresh phone-profile browser with seed 90210, settles, steps 120 frames, then collects garbage. Layer 0 includes shared city runtime, avatar, ambient simulation and the central street solver. Add highways at 1, towns at 2, estates at 3, wildlife at 4, military at 5, government at 6 and landmarks at 7. Use `&layer=6&towns=8` against `&layer=6` for the smaller survey. Compare like runs, never sum overlapping cuts. A negative delta is possible with different upload and simulation timings. These are estimates from Chrome, not iOS process metrics.

The travel contract buys a plot, checks rejected builds, funds a test tower, visits every town, bridge, military base and mansion by moving the player directly, loads the fleet and verifies the deed, tower and town name in a fresh page in the same profile. This is a stress run. It does not measure continuous driving, battery life or thermal throttling. Use the `frontier` visual preset for matched views with the public Gang City page.

## Packaging

Use `node tools/build-web-release.mjs --mode frontier --capacitor --out /tmp/frontier-www` to produce the standalone web payload for an iPhone and iPad wrapper. The existing iOS project has a separate app identity. This command does not sign or install an application. The portal build uses the usual `--portal` path.
