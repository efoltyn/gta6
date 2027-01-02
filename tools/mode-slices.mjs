/* Per-mode script tree-shaking for portal and standalone releases.
   index.html loads all 805 scripts (~47 MB raw JS) so every mode works in dev;
   a mode-locked release page (gang-city.html, prison-escape.html, shark-sim.html,
   disaster-survival.html, the-isles.html, gun-game.html) only loads the scripts
   its mode (and any cross-mode transition it can trigger, like arrest -> escape)
   can actually execute.

   On iOS Safari, every loaded <script> consumes ~2-3x its source size in
   JavaScriptCore parsed AST/bytecode/JIT RAM even if its module never runs.
   Pruning dead mode scripts directly slashes iPhone Safari jetsam pressure
   with zero gameplay change. */
import { readFileSync, statSync, existsSync } from 'node:fs';
import path from 'node:path';

// ---- Feature groups (exact script paths from index.html) --------------------

const SHARK_ONLY = [
  'src/modes/shark_sim.js',
  'src/modes/shark_title.js',
  'src/modes/shark_life.js',
  'src/modes/shark_motes.js',
  'src/modes/shark_riders.js',
  'src/modes/shark_scent.js',
  'src/modes/shark_turtle.js',
  'src/world/shark_floor.js',
];

const GUNGAME_ONLY = [
  'src/modes/gungame.js',
  'src/systems/gungamehud.js',
  'src/modes/gungame_bots.js',
  'src/modes/gungame_cover.js',
  'src/modes/gungame_docks.js',
  'src/modes/gungame_match.js',
  'src/modes/gungame_poses.js',
  'src/modes/gungame_rounds.js',
];

// Disaster Island geometry (shared by survival, sharksim, gungame, archipelago)
const ISLAND_BASE = [
  'src/world/island_roads.js',
  'src/world/island_plan.js',
  'src/world/island_building.js',
  'src/world/island_rooms.js',
  'src/world/island_night.js',
  'src/world/disaster_arena.js',
  'src/modes/survival.js',
];

// Disaster event engines NOT used by Gang City (Gang City DOES use wildfire.js,
// groundshaft.js, tsunami_runup.js, tsunami_silt.js, tsunami_debris.js, island_dressing.js)
const DISASTER_EVENTS_NON_CITY = [
  'src/world/sinkhole.js',
  'src/world/plume_node.js',
  'src/world/volcanofx.js',
  'src/world/eruption.js',
  'src/world/tsunami_sheet.js',
  'src/world/tsunami_spray.js',
  'src/world/tsunami_scene.js',
  'src/entities/survivorbot.js',
  'src/systems/disasterhurt.js',
  'src/systems/quake.js',
  'src/systems/hurricane.js',
  'src/systems/meteor.js',
  'src/systems/disasters.js',
  'src/systems/tornado.js',
  'src/systems/survival_interact.js',
  'src/systems/survivalhud.js',
  'src/net/survnet.js',
  'src/modes/surv_aid.js',
  'src/modes/surv_camp.js',
  'src/modes/surv_evac.js',
  'src/modes/surv_fire.js',
  'src/modes/surv_kit.js',
  'src/modes/surv_medics.js',
  'src/modes/surv_warn.js',
  'src/systems/surv_crew.js',
  'src/systems/disaster_omens.js',
  'src/systems/hazard_voices.js',
  'src/systems/hail.js',
  'src/systems/stormcell.js',
  'src/systems/rockfall.js',
];

// Extra disaster/tsunami scripts unused by escape/isles/sharksim/gungame
const DISASTER_EVENTS_SHARED_WITH_CITY = [
  'src/world/tsunami_runup.js',
  'src/world/tsunami_silt.js',
  'src/world/tsunami_debris.js',
  'src/systems/wildfire.js',
];

// The Isles (archipelago) exclusive scripts
const ISLES_ONLY = [
  'src/world/island_venue.js',
  'src/world/island_vehicles.js',
  'src/world/archipelago_map.js',
  'src/world/archipelago.js',
  'src/world/island_lodging.js',
  'src/world/island_town.js',
  'src/world/island_police.js',
  'src/world/island_people.js',
  'src/world/island_shops.js',
  'src/world/island_fitkit.js',
  'src/world/island_lots.js',
  'src/world/island_dealers.js',
  'src/world/island_civic.js',
  'src/world/island_homes.js',
  'src/world/island_offices.js',
  'src/world/isles_save.js',
  'src/world/island_bar.js',
  'src/world/island_emergency.js',
  'src/city/islandmoney.js',
  'src/world/isles_goods.js',
  'src/world/isles_harbor.js',
  'src/world/isles_life.js',
  'src/world/isles_lights.js',
  'src/world/isles_moves.js',
  'src/world/isles_pots.js',
  'src/world/isles_sea.js',
  'src/world/isles_weather.js',
  'src/world/isles_wild.js',
];

// Prison Escape exclusive scripts (kept by escape, gungame, city & archipelago
// because city/archipelago arrests transfer to escape via city/prison_bridge.js)
const PRISON_ONLY = [
  'src/world/prisonkit.js',
  'src/world/corridorkit.js',
  'src/world/cellblock.js',
  'src/world/yard.js',
  'src/world/razorwire.js',
  'src/world/towers.js',
  'src/world/clutter.js',
  'src/world/door.js',
  'src/world/exit.js',
  'src/world/roombuild.js',
  'src/world/cafeteria.js',
  'src/world/lounge.js',
  'src/world/armorykit.js',
  'src/world/gunroom.js',
  'src/world/ventilation.js',
  'src/world/escape_routes.js',
  'src/world/southblock.js',
  'src/world/roofs.js',
  'src/world/adminwing.js',
  'src/world/prisonwings.js',
  'src/world/prisongrounds.js',
  'src/world/corridors.js',
  'src/world/prisonlook.js',
  'src/world/prisonoutside.js',
  'src/world/yardfurniture.js',
  'src/entities/guards.js',
  'src/systems/prisondrops.js',
  'src/systems/prisoncars.js',
  'src/systems/prisonschedule.js',
  'src/systems/prisonnight.js',
  'src/systems/prisonrest.js',
  'src/systems/prisontiers.js',
  'src/systems/prisonvoice.js',
  'src/systems/prisoncorpse.js',
  'src/systems/prisonshanks.js',
  'src/systems/prisonlaw.js',
  'src/systems/prisonuniform.js',
  'src/systems/brain_prison.js',
  'src/systems/prisonwarden.js',
  'src/entities/officerbody.js',
  'src/systems/officers.js',
  'src/systems/prisonforce.js',
  'src/systems/celltoss.js',
  'src/systems/prisonsnitch.js',
  'src/systems/prisontrade.js',
  'src/systems/prisonfriends.js',
  'src/systems/prisondoorwatch.js',
  'src/systems/escapeplan.js',
  'src/systems/escapeend.js',
  'src/systems/prisonoutfits.js',
  'src/systems/prisonnav.js',
  'src/entities/custodyposes.js',
  'src/entities/prisonposes.js',
  'src/systems/prisonarrival.js',
  'src/systems/prisonboard.js',
  'src/systems/prisoncell.js',
  'src/systems/prisondiscipline.js',
  'src/systems/prisondummy.js',
  'src/systems/prisonduty.js',
  'src/systems/prisonfights.js',
  'src/systems/prisonhounds.js',
  'src/systems/prisonhurt.js',
  'src/systems/prisonlife.js',
  'src/systems/prisonmedics.js',
  'src/systems/prisonpartner.js',
  'src/systems/prisonplots.js',
  'src/systems/prisonriot.js',
  'src/systems/prisonriotkit.js',
  'src/systems/prisonsheets.js',
  'src/systems/prisonshift.js',
  'src/systems/prisonshift_men.js',
  'src/systems/prisonsound.js',
  'src/systems/prisonsport.js',
  'src/systems/prisonstash.js',
  'src/systems/prisonstory.js',
  'src/systems/prisontell.js',
  'src/systems/prisontruck.js',
  'src/systems/prisonturf.js',
  'src/systems/prisonwire.js',
  'src/systems/prisonwork.js',
  'src/systems/unitb.js',
  'src/world/prisonintake.js',
  'src/world/prisonworks.js',
  'src/world/shiftroom.js',
];

// Minimal shared src/city/* helpers that non-city modes (escape, sharksim,
// gungame, survival) touch through systems/* or world/*.
const CITY_SHARED_CORE = new Set([
  'src/city/itemicons.js',
  'src/city/itemassets.js',
  'src/city/carryitems.js',
  'src/city/weapon_thumbnails.js',
  'src/city/propuse.js',
  'src/city/economy.js',
  'src/city/clothes.js',
  'src/city/outfits.js',
  'src/city/ladder.js',
  'src/city/killfeed.js',
  'src/city/mode.js',
  'src/city/hud.js',
  'src/city/interactions.js',
  'src/city/verbword.js',
  'src/city/swim.js',
  'src/city/medics.js',
  'src/city/camera.js',
  'src/city/crashfx.js',
  'src/city/waterfield.js',
  'src/city/wildlife_rig.js',
  'src/city/wildlife_species.js',
  'src/city/wildlife/beast_kit.js',
  'src/city/wildlife/beast_move.js',
  'src/city/wildlife/beast_bodies.js',
  'src/city/wildlife/aquatic.js',
  'src/city/wildlife.js',
  'src/city/wildlife_shark.js',
  'src/city/wildlife_orca.js',
  'src/city/marine_predation.js',
  'src/city/animalcare.js',
  'src/city/wildlife_tame.js',
  'src/city/animal_body.js',
  'src/city/wildlife_traits.js',
  'src/city/creature_combat.js',
  'src/city/worldmap.js',
  'src/city/structural.js',
  'src/city/stuntjumps.js',
  'src/city/forms.js',
  'src/city/machinekit.js',
  'src/city/furniture.js',
  'src/city/roomshade.js',
  'src/city/fitout.js',
  'src/city/los.js',
]);

// Car & vehicle subsystem (needed by escape getaway cars & survival island vehicles)
const CITY_VEHICLE_KIT = [
  'src/city/motorbikes.js',
  'src/city/apronkit.js',
  'src/city/buses.js',
  'src/city/caratelier.js',
  'src/city/carbench.js',
  'src/city/carlamps.js',
  'src/city/carparts.js',
  'src/city/carbody.js',
  'src/city/carwheels.js',
  'src/city/carseats.js',
  'src/city/cardash.js',
  'src/city/playercars.js',
  'src/city/crashdeform.js',
  'src/city/crashburst.js',
  'src/city/crashcabin.js',
  'src/city/crashwitness.js',
  'src/city/crashscene.js',
  'src/city/crashparts.js',
  'src/city/carfluids.js',
  'src/city/emergencykit.js',
  'src/city/fueltanker.js',
  'src/city/fuel_hazards.js',
  'src/city/cardyn.js',
  'src/city/crashphys.js',
  'src/city/standing.js',
  'src/city/overrun.js',
  'src/city/carlod.js',
  'src/city/vehicles.js',
  'src/city/carinstances.js',
  'src/city/boarding.js',
];

// Facade kit + building facades (used by disaster_arena.js in survival/sharksim/gungame/archipelago)
function isFacadeScript(f) {
  return f === 'src/city/facade_openings.js' ||
    f === 'src/city/facade_kit.js' ||
    f.startsWith('src/city/facades/');
}

// Gang City mainland-only scripts NOT used by The Isles (archipelago)
const ARCHIPELAGO_DROP_CITY = new Set([
  'src/city/continent.js',
  'src/city/highways.js',
  'src/city/roadbridges.js',
  'src/city/metroplan.js',
  'src/city/metro_fabric.js',
  'src/city/metro_ground.js',
  'src/city/metro.js',
  'src/city/riverwalls.js',
  'src/city/metro_structs.js',
  'src/city/railstock.js',
  'src/city/metro_promote.js',
  'src/city/house_metro.js',
  'src/city/metro_walkin.js',
  'src/city/biome_snow.js',
  'src/city/biome_desert.js',
  'src/city/biome_forest.js',
  'src/city/biome_farmland.js',
  'src/city/countryside.js',
  'src/city/villages.js',
  'src/city/villagekit.js',
  'src/city/towns.js',
  'src/city/townplan.js',
  'src/city/towngen.js',
  'src/city/minicities.js',
  'src/city/island_speedway.js',
  'src/city/speedway_structures.js',
  'src/ui/race_hud.js',
  'src/city/speedway_race.js',
  'src/city/race_season.js',
  'src/city/betslip.js',
  'src/city/island_airport.js',
  'src/city/carparks.js',
  'src/city/airport_kit.js',
  'src/city/outskirts_kit.js',
  'src/city/townkit.js',
  'src/city/airport_fitout.js',
  'src/city/base_fitout.js',
  'src/city/island_military.js',
  'src/city/arena_fights.js',
  'src/city/arena_venue.js',
  'src/city/govcomplex.js',
  'src/city/presidency.js',
  'src/city/politics.js',
  'src/city/causes.js',
  'src/city/desk_handset.js',
  'src/city/president_office.js',
  'src/city/president_meet.js',
  'src/city/president_rings.js',
  'src/city/headsofstate.js',
  'src/city/statevisit.js',
  'src/city/statetalk.js',
  'src/city/statetrouble.js',
  'src/city/oath.js',
  'src/city/motorcade.js',
  'src/city/president_staff.js',
  'src/city/president_book.js',
  'src/city/president_storm.js',
  'src/city/takeover.js',
  'src/city/movement.js',
  'src/city/insiders.js',
  'src/city/generals.js',
  'src/city/exile.js',
  'src/city/president_dock.js',
  'src/city/president_game.js',
  'src/city/warroom.js',
  'src/city/frontline.js',
  'src/city/perimeter.js',
  'src/city/president_public.js',
  'src/city/standoff.js',
  'src/city/president_show.js',
  'src/city/coup.js',
  'src/city/president_regime.js',
  'src/city/polity.js',
  'src/city/officials.js',
  'src/city/approval.js',
  'src/city/elections.js',
  'src/city/countries.js',
  'src/city/borders.js',
  'src/city/relations.js',
  'src/city/regimes.js',
  'src/city/crown.js',
  'src/city/militia.js',
  'src/city/polwar.js',
  'src/city/civilwar.js',
  'src/city/officialdom.js',
  'src/city/candidacy.js',
  'src/city/running.js',
  'src/city/terms_read.js',
  'src/city/laws.js',
  'src/city/terms.js',
  'src/city/sayline.js',
  'src/city/patrons.js',
  'src/city/heldmen.js',
  'src/city/statecraft.js',
  'src/city/power.js',
  'src/city/fortresponse.js',
  'src/city/armyhunt.js',
  'src/city/wayout.js',
  'src/city/armydrone.js',
  'src/city/armylift.js',
  'src/city/armylamps.js',
  'src/city/hitman.js',
  'src/city/hitman_paper.js',
  'src/city/hitman_hands.js',
  'src/city/motel.js',
  'src/city/hitman_room.js',
  'src/city/dossier.js',
  'src/city/hitman_fallout.js',
  'src/city/agency.js',
  'src/city/hitman_m_sawyou.js',
  'src/city/hitman_m_duel.js',
  'src/city/hitman_m_general.js',
  'src/city/hitman_m_army.js',
  'src/city/hitman_m_small.js',
  'src/city/campaign.js',
  'src/city/campaign_ui.js',
  'src/city/cinematics.js',
  'src/city/origins.js',
  'src/city/firstpeople.js',
  'src/city/landlady.js',
  'src/city/comeback.js',
  'src/city/workoff.js',
  'src/city/payback.js',
  'src/city/packet.js',
  'src/city/shopnight.js',
  'src/city/hiding.js',
  'src/city/lampwall.js',
  'src/city/doorman.js',
  'src/city/fare.js',
  'src/city/nightrun.js',
  'src/city/mob.js',
  'src/city/gangops.js',
  'src/city/turf.js',
  'src/city/turftags.js',
  'src/city/playergang.js',
  'src/city/racket.js',
  'src/city/empire.js',
  'src/city/companies.js',
  'src/city/officejobs.js',
  'src/city/millionaires.js',
  'src/city/racing.js',
  'src/city/racedrivers.js',
  'src/city/racecareer.js',
  'src/city/beach.js',
  'src/city/quayside.js',
  'src/city/expansion.js',
  'src/city/bunkers.js',
  'src/city/board_rack.js',
  'src/city/snowboard.js',
  'src/city/newsroom.js',
  'src/city/newsstudio.js',
  'src/city/aerial.js',
  'src/city/television.js',
  'src/city/channels.js',
  'src/city/programmes.js',
  'src/city/jail_desk.js',
  'src/city/jail_visits.js',
  'src/city/doorwork.js',
  'src/city/door_attempt.js',
  'src/city/door_contact.js',
  'src/city/jurisdiction.js',
  'src/city/passport.js',
  'src/city/precinct_site.js',
  'src/city/kingsport_docks.js',
  'src/city/shipping.js',
  'src/city/cape_harbour.js',
  'src/city/foundry_works.js',
  'src/city/farm_town_works.js',
  'src/city/village_works.js',
  'src/city/market_square.js',
  'src/city/town_pavements.js',
  'src/city/lowport_harbour.js',
  'src/city/plots.js',
  'src/city/lair.js',
  'src/city/development.js',
  'src/city/homes.js',
  'src/city/compoundcrew.js',
  'src/city/adboard.js',
  'src/city/wallads.js',
  'src/city/highwayboards.js',
  'src/city/construction.js',
  'src/city/zoning.js',
  'src/city/familytree.js',
  'src/city/births.js',
  'src/city/marriage.js',
  'src/city/familypanel.js',
  'src/city/kinship.js',
  'src/city/childhood.js',
  'src/city/piracy.js',
  'src/city/captain.js',
  'src/city/marina.js',
  'src/city/boatyard.js',
  'src/city/yachts.js',
  'src/city/seacrew.js',
  'src/city/storage.js',
  'src/city/modshop.js',
  'src/city/dealership.js',
  'src/city/zillow.js',
  'src/city/address.js',
  'src/city/transfer.js',
  'src/city/propertyvault.js',
  'src/city/gigs.js',
  'src/city/gigfleet.js',
  'src/city/giglife.js',
  'src/city/regionlife.js',
  'src/city/scenedirector.js',
  'src/city/tsunami.js',
  'src/city/nukefx.js',
  'src/city/strategic.js',
  'src/city/basewatch.js',
  'src/city/arsenal_data.js',
  'src/city/army.js',
  'src/city/squadai.js',
  'src/city/streetkit.js',
  'src/city/street_hardware.js',
  'src/city/cityground.js',
  'src/city/downtown_blocks.js',
  'src/city/house_yard.js',
  'src/city/estates.js',
  'src/city/house_plan.js',
  'src/city/res_plan.js',
  'src/city/interchange.js',
  'src/city/compoundkit.js',
  'src/city/walls.js',
  'src/city/flags.js',
  'src/city/country_setup.js',
  'src/city/paper.js',
  'src/city/contracts.js',
  'src/city/protection.js',
  'src/city/insurance.js',
]);

// Newer city-only scripts added after tools/disaster-slice.json was generated
const SURVIVAL_EXTRA_DROP_CITY = new Set([
  'src/city/hungclothes.js',
  'src/city/newsroom.js',
  'src/city/newsstudio.js',
  'src/city/aerial.js',
  'src/city/television.js',
  'src/city/channels.js',
  'src/city/programmes.js',
  'src/city/streetkit.js',
  'src/city/flags.js',
  'src/city/country_setup.js',
  'src/city/keys.js',
  'src/city/house_plan.js',
  'src/city/res_plan.js',
  'src/city/interchange.js',
  'src/city/compoundkit.js',
  'src/city/walls.js',
  'src/city/airframe_kit.js',
  'src/city/airframes.js',
  'src/city/mil_air.js',
  'src/city/army.js',
  'src/city/unitmodels.js',
  'src/city/dogmodel.js',
  'src/city/dogbrain.js',
  'src/city/street_hardware.js',
  'src/city/aircraftphysics.js',
  'src/city/airfight.js',
  'src/city/airfire.js',
  'src/city/airbreak.js',
  'src/city/boxyard.js',
  'src/city/airwound.js',
  'src/city/airpilot.js',
  'src/city/playeraircraft.js',
  'src/city/bailout.js',
  'src/city/aircraft_doors.js',
  'src/city/passengerseat.js',
  'src/city/airspace.js',
  'src/city/aircraftimpact.js',
  'src/city/metro_promote.js',
  'src/city/house_metro.js',
  'src/city/metro_walkin.js',
  'src/city/paper.js',
  'src/city/orders.js',
  'src/city/known.js',
  'src/city/manhunt.js',
  'src/city/hunted.js',
  'src/city/sentmen.js',
  'src/city/cartrunk.js',
  'src/city/carstrike.js',
  'src/city/keepers.js',
  'src/city/bank_fitout.js',
  'src/city/moneywork.js',
  'src/city/boltwork.js',
  'src/city/boxwork.js',
  'src/city/tillwork.js',
  'src/city/heldroom.js',
  'src/city/crewbags.js',
  'src/city/realtor_office.js',
  'src/city/storegoods.js',
  'src/city/dealership.js',
  'src/city/fitout_parts.js',
  'src/city/fitout_plans.js',
  'src/city/fitout_block.js',
  'src/city/penthouse.js',
  'src/city/poolfloor.js',
  'src/city/fitout_house.js',
  'src/city/fitout_work.js',
  'src/city/civic_rooms.js',
  'src/city/civic_upper.js',
  'src/city/downtown_rooms.js',
  'src/city/firehouse.js',
  'src/city/park_kit.js',
  'src/city/gov_rooms.js',
  'src/city/gov_federal.js',
  'src/city/fitout_trades.js',
  'src/city/fitout_rooms.js',
  'src/city/fitout_gang.js',
  'src/city/turftags.js',
  'src/city/zoning.js',
  'src/city/metroplan.js',
  'src/city/countryside.js',
  'src/city/jail_desk.js',
  'src/city/jail_visits.js',
  'src/city/doorwork.js',
  'src/city/door_attempt.js',
  'src/city/door_contact.js',
  'src/city/jurisdiction.js',
  'src/city/passport.js',
  'src/city/precinct_site.js',
  'src/city/kingsport_docks.js',
  'src/city/shipping.js',
  'src/city/cape_harbour.js',
  'src/city/foundry_works.js',
  'src/city/farm_town_works.js',
  'src/city/village_works.js',
  'src/city/market_square.js',
  'src/city/town_pavements.js',
  'src/city/metro_fabric.js',
  'src/city/metro_ground.js',
  'src/city/metro.js',
  'src/city/riverwalls.js',
  'src/city/metro_structs.js',
  'src/city/railstock.js',
  'src/city/racket.js',
  'src/city/stickup.js',
  'src/city/cityground.js',
  'src/city/hitman_paper.js',
  'src/city/hitman_hands.js',
  'src/city/motel.js',
  'src/city/hitman_room.js',
  'src/city/dossier.js',
  'src/city/hitman_fallout.js',
  'src/city/agency.js',
  'src/city/hitman_m_sawyou.js',
  'src/city/hitman_m_duel.js',
  'src/city/hitman_m_general.js',
  'src/city/hitman_m_army.js',
  'src/city/hitman_m_small.js',
  'src/city/lowport_harbour.js',
  'src/city/borders.js',
  'src/city/arsenal_data.js',
  'src/city/basewatch.js',
  'src/city/boatwalk.js',
  'src/city/politics.js',
  'src/city/causes.js',
  'src/city/desk_handset.js',
  'src/city/president_office.js',
  'src/city/president_meet.js',
  'src/city/president_rings.js',
  'src/city/headsofstate.js',
  'src/city/statevisit.js',
  'src/city/statetalk.js',
  'src/city/statetrouble.js',
  'src/city/oath.js',
  'src/city/motorcade.js',
  'src/city/president_staff.js',
  'src/city/president_book.js',
  'src/city/president_storm.js',
  'src/city/takeover.js',
  'src/city/movement.js',
  'src/city/insiders.js',
  'src/city/generals.js',
  'src/city/exile.js',
  'src/city/president_dock.js',
  'src/city/president_game.js',
  'src/city/warroom.js',
  'src/city/frontline.js',
  'src/city/perimeter.js',
  'src/city/president_public.js',
  'src/city/standoff.js',
  'src/city/president_show.js',
  'src/city/coup.js',
  'src/city/president_regime.js',
  'src/city/mob.js',
  'src/city/address.js',
  'src/city/transfer.js',
  'src/city/propertyvault.js',
  'src/city/plots.js',
  'src/city/lair.js',
  'src/city/development.js',
  'src/city/homes.js',
  'src/city/compoundcrew.js',
  'src/city/prison_bridge.js',
]);

function loadDisasterSlice(sourceRoot) {
  const p = path.join(sourceRoot, 'tools/disaster-slice.json');
  if (!existsSync(p)) return [];
  try {
    const data = JSON.parse(readFileSync(p, 'utf8'));
    return Array.isArray(data.drop) ? data.drop : [];
  } catch (e) {
    return [];
  }
}

export function dropSetForMode(mode, allScripts, sourceRoot) {
  const drop = new Set();
  const add = (list) => { for (const f of list) drop.add(f); };
  const addDir = (prefix) => { for (const f of allScripts) if (f.startsWith(prefix)) drop.add(f); };

  if (mode === 'city') {
    // Keep ALL prison scripts (city/prison_bridge.js transfers arrested players to escape!)
    // Keep wildfire.js, groundshaft.js, tsunami_runup/silt/debris, island_dressing.js
    add(SHARK_ONLY);
    add(GUNGAME_ONLY);
    add(ISLAND_BASE);
    add(DISASTER_EVENTS_NON_CITY);
    add(ISLES_ONLY);
  } else if (mode === 'survival') {
    add(loadDisasterSlice(sourceRoot));
    add(PRISON_ONLY);
    add(SHARK_ONLY);
    add(GUNGAME_ONLY);
    add(ISLES_ONLY);
    add(SURVIVAL_EXTRA_DROP_CITY);
    addDir('src/games/');
    addDir('src/race/');
    addDir('src/sim/');
    addDir('src/warlord/');
    addDir('src/battle/');
    // Keep runtime disaster dependencies (building collapse, nukes, volcano noise, vehicles, outfits)
    for (const keep of [
      'src/city/collapse.js',
      'src/city/nukefx.js',
      'src/city/fitout.js',
      'src/city/outfits.js',
      'src/city/propuse.js',
      'src/systems/volfx.js',
      'src/systems/platforms_moving.js',
      ...CITY_VEHICLE_KIT,
    ]) drop.delete(keep);
  } else if (mode === 'escape') {
    add(SHARK_ONLY);
    add(GUNGAME_ONLY);
    add(ISLAND_BASE);
    add(DISASTER_EVENTS_NON_CITY);
    add(DISASTER_EVENTS_SHARED_WITH_CITY);
    add(ISLES_ONLY);
    addDir('src/games/');
    addDir('src/race/');
    addDir('src/sim/');
    addDir('src/warlord/');
    addDir('src/battle/');
    addDir('src/units/');
    const escKeep = new Set([
      ...CITY_SHARED_CORE,
      ...CITY_VEHICLE_KIT,
      'src/city/explosives.js',
      'src/city/loyalty.js',
      'src/city/social.js',
      'src/city/govcomplex.js',
    ]);
    for (const f of allScripts) {
      if (f.startsWith('src/city/') && !escKeep.has(f)) drop.add(f);
    }
  } else if (mode === 'sharksim') {
    add(PRISON_ONLY);
    add(GUNGAME_ONLY);
    add(ISLES_ONLY);
    add(DISASTER_EVENTS_NON_CITY);
    add(DISASTER_EVENTS_SHARED_WITH_CITY);
    // Keep survivorbot.js so shark_sim can spawn swimmers/victims
    drop.delete('src/entities/survivorbot.js');
    addDir('src/games/');
    addDir('src/race/');
    addDir('src/sim/');
    addDir('src/warlord/');
    addDir('src/battle/');
    addDir('src/units/');
    for (const f of allScripts) {
      if (f.startsWith('src/city/') && !CITY_SHARED_CORE.has(f) && !isFacadeScript(f)) drop.add(f);
    }
  } else if (mode === 'gungame') {
    // Gun Game borrows Prison + Disaster Island geometry
    add(SHARK_ONLY);
    add(ISLES_ONLY);
    add(DISASTER_EVENTS_NON_CITY);
    add(DISASTER_EVENTS_SHARED_WITH_CITY);
    addDir('src/games/');
    addDir('src/race/');
    addDir('src/sim/');
    addDir('src/warlord/');
    addDir('src/battle/');
    addDir('src/units/');
    for (const f of allScripts) {
      if (f.startsWith('src/city/') && !CITY_SHARED_CORE.has(f) && !isFacadeScript(f)) drop.add(f);
    }
  } else if (mode === 'archipelago') {
    // The Isles keeps Prison (city/prison_bridge.js transfers arrested players to escape!)
    add(SHARK_ONLY);
    add(GUNGAME_ONLY);
    add(DISASTER_EVENTS_NON_CITY);
    add(DISASTER_EVENTS_SHARED_WITH_CITY);
    add(ARCHIPELAGO_DROP_CITY);
    addDir('src/games/');
    addDir('src/race/');
    addDir('src/sim/');
    addDir('src/warlord/');
    addDir('src/battle/');
  }

  // The island's houses are furnished from these: a page with the rooms has what stands in them
  if (!drop.has('src/world/island_rooms.js')) for (const f of ['src/city/forms.js', 'src/city/furniture.js', 'src/city/fitout_parts.js', 'src/city/fitout_plans.js']) drop.delete(f);

  // Never drop core/vendor/config/main
  for (const f of [...drop]) {
    if (f.startsWith('src/vendor/') || f.startsWith('src/core/') || f === 'src/config.js' || f === 'src/main.js') {
      drop.delete(f);
    }
  }
  return drop;
}

const SCRIPT_LINE_RE = /^[ \t]*<script\s+src="(src\/[^"?]+)(?:\?[^"]*)?"[^>]*><\/script>[ \t]*\r?\n?/gm;

// Each generated file only assigns its table when !CBZ.FRONTIER. The shared
// city entry point can still select either world via ?frontier=1.
export const CITY_FAR_TABLES = new Set(['src/city/far_things.js', 'src/city/far_roofs.js']);
// ... and these two only when CBZ.FRONTIER. Gang City held their text for nothing, 2.4 MB.
export const FRONTIER_FAR_TABLES = new Set(['src/frontier/far_things.js', 'src/frontier/far_roofs.js']);

export function pruneHtmlForMode(html, mode, { sourceRoot, frontier = false }) {
  const allScripts = [];
  for (const m of html.matchAll(SCRIPT_LINE_RE)) allScripts.push(m[1]);
  const drop = dropSetForMode(mode, allScripts, sourceRoot);
  if (mode === 'city') for (const p of frontier ? CITY_FAR_TABLES : FRONTIER_FAR_TABLES) drop.add(p);
  const kept = [];
  const dropped = [];
  let keptBytes = 0;
  let droppedBytes = 0;
  const pruned = html.replace(SCRIPT_LINE_RE, (line, src) => {
    const abs = path.join(sourceRoot, src);
    const sz = existsSync(abs) ? statSync(abs).size : 0;
    if (drop.has(src)) {
      dropped.push(src);
      droppedBytes += sz;
      return '';
    }
    kept.push(src);
    keptBytes += sz;
    return line;
  });
  return { html: pruned, kept, dropped, keptBytes, droppedBytes };
}
