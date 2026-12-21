# Frontier

Open `index.html?mode=city&frontier=1` on the development server or launch Frontier from the games portal. Land is sold in the phone's Zillow app: every survey lot is a listing under Land, with its price, its distance and a GPS button, and you can buy it there from anywhere. You can also buy a lot at its green survey sign by the road: walk up and press E, or tap the sign on touch. Building happens at the lot. At the sign of a lot you own, E builds a cabin, hold E builds apartments, and the wheel (Q, or a tap on touch) also has the 24-storey skyscraper. Your deed in Zillow shows the same three buttons; away from the lot they set a route to it instead. Towns, lots, homes and landmarks are destinations on the full map. To rename a town, find its mayor near the town centre, choose Rename and type the new name.

The title offers two starts. The Settler begins in Juniper. The Pilot is the Gang City Pilot story with the same aircraft list, and it begins in the air south of Rivergate, heading north along the main road toward Juniper. Fort Brandt supplies the military aircraft. The survey has no airport, so an airliner or business jet is built for the flight. As in Gang City, the Pilot is a separate character with a separate save.

## World and saves

The new survey in `src/frontier/world.js` supplies a new street plan, coastline, elevation mesh, physics sampler, mountain ridges and an explicit set of city builders. The original city mode provides the avatar, vehicle, NPC, commerce, jail and combat systems. The survey includes 16 towns and seven islands. The maps share the runtime and art. Distant buildings are far copies of what the survey itself builds: a town plan belongs to the builder that raises it (`city/metro.js` `builtPlans`), so none of Gang City's towns stands on this map. The other city prologues and multiplayer synchronization of the new survey are outside this build.

The ground and the full map share one land-cover function, `paint()` in `world.js`. It uses Gang City's palette and the geology kit in `world/mountain_detail.js`. Mountain flanks are forested up to a treeline. Steep ground shows granite strata. Snow follows the gullies and leaves the ridges bare, and the north's lowland is snow broken by conifer stands. The mesh decodes its colours through `CBZ.groundLinear`, the same decode as Gang City's ground.

`places.js` connects the highway and town kits and registers homes, wildlife and landmarks. `life.js` adds the survey parcels and their sign, the mayors who rename their towns, construction, and the list of destinations the map reads (`CBZ.frontier.destinations()`). Land ownership uses the Frontier instance of the city market. A local survey record stores names and building choices. Clear it with the game's new-life control. Selling a plot transfers the land while the constructed building remains. The new towers have a physical shell, stairs and a lift. Automatic rental businesses and elections are outside the construction and mayor features.

## Cost and validation

Run `bash tools/frontier-bench.sh /tmp/frontier-results`, then `node tools/frontier-report.mjs /tmp/frontier-results`. Each stage starts a fresh phone-profile browser with seed 90210, settles, steps 120 frames, then collects garbage. Layer 0 includes shared city runtime, avatar, ambient simulation and the central street solver. Add highways at 1, towns at 2, estates at 3, wildlife at 4, military at 5, government at 6 and landmarks at 7. Use `&layer=6&towns=8` against `&layer=6` for the smaller survey. Compare like runs, never sum overlapping cuts. A negative delta is possible with different upload and simulation timings. These are estimates from Chrome, not iOS process metrics.

The travel contract buys a plot, checks rejected builds, funds a test tower, visits every town, bridge, military base and mansion by moving the player directly, loads the fleet and verifies the deed, tower and town name in a fresh page in the same profile. This is a stress run. It does not measure continuous driving, battery life or thermal throttling. Use the `frontier` visual preset for matched views with the public Gang City page.

## Packaging

Use `node tools/build-web-release.mjs --mode frontier --capacitor --out /tmp/frontier-www` to produce the standalone web payload for an iPhone and iPad wrapper. The existing iOS project has a separate app identity. This command does not sign or install an application. The portal build uses the usual `--portal` path.
