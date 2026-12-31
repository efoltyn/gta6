/* ============================================================
   city/outfits.js — THE WARDROBE: clothing stops being random color
   noise and becomes IDENTITY, STATUS and DISGUISE.

   WHY (make money + show off):
     • STATUS — the tuxedo is the apex drip purchase: thousands of
       dollars worn on your back, and the Velvet's rope opens for the
       cloth alone (drip clears CLUB_DRIP by itself).
     • IDENTITY — every named outfit says WHO wears it (vendor apron,
       dock hi-vis, gang colors, the badge), so the same casting truth
       can dress the whole street: CBZ.cityOutfitFor(spec) is the
       casting hook peds.js adopts with a one-liner.
     • DISGUISE — clothes are the AFFILIATION axis (the [T] mask is the
       ID axis; they compose): a police uniform makes beat cops read
       you as one of theirs at low heat (until one gets close enough to
       clock your face); a crew's colors make their corners read you as
       kin — and their rivals read you as THEM.

   THE LOOK API: a rig built by entities/character.js exposes
   skinSlots (lists of meshes per cloth region). We recolor with the
   clone-on-write paint pattern from entities/player.js — cmat-cached
   materials are cloned before the first tint so a recolor NEVER bleeds
   onto every NPC sharing that cached color.

   STATE (all on CBZ.game, owned here):
     g.cityWornOutfit  — the worn outfit RECORD {id,name,colors,drip,cop,gang}
     g.cityOutfitId    — its id (cheap read for other systems)
     g.cityOutfitsOwned— {id:true} fits you own (re-wear free at the boutique)
     g.cityOutfitBlownT— ms timestamp until which the cop uniform is BLOWN
     g.cityOutfitChanging — seconds left in the corpse-swap change (exposed beat)

   NOTE: g.cityOutfit (no suffix) is economy.js's SLOT→item map for
   wearable PIECES (chains/watches) — a different, composable axis.
   This module's whole-body color fit adds its drip into the same
   CBZ.cityPlayerDrip read via a lazy idempotent wrap (bling.js pattern).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;

  // ============================================================
  //  THE CATALOG — every named fit: a color set + drip + WHO wears it.
  //  price = sold at the boutique fitting room (a status purchase);
  //  cop/gang flags = what the street READS off the cloth.
  // ============================================================
  const CAT = {
    // ---- street basics (the floor — what a nobody wears) ----
    street:    { id: "street",    name: "Street Basics",    tier: "street", who: "everybody",        price: 60,   drip: 0,
                 colors: { legs: 0x39414f, torso: 0x8a939c, collar: 0x6d7682, arms: 0x8a939c, shoes: 0x2b2b2b } },
    hoodie:    { id: "hoodie",    name: "Goon Hoodie",      tier: "street", who: "corner kids",      price: 120,  drip: 2,
                 colors: { legs: 0x23262e, torso: 0x3a3f4a, collar: 0x2a2e36, arms: 0x3a3f4a, shoes: 0x191b20 } },
    tracksuit: { id: "tracksuit", name: "Corner Tracksuit", tier: "street", who: "hustlers",         price: 180,  drip: 3,
                 colors: { legs: 0x20242c, torso: 0x2bb673, collar: 0xeef3f7, arms: 0x2bb673, shoes: 0xf2f2f2 } },
    // ---- NEW STREETWEAR (painted ids in clothes.js; feature-detected — a
    //      missing painter falls back to the flat colors below, never a crash) ----
    // The tank keeps the arms bare, but the structural collar stays fabric.
    // Painting that wide collar box skin-coloured made it read as a rigid slab
    // wrapped around the character's neck (especially in the portrait card).
    // The atlas owns the small neckline cutout; only the actual arms use skin.
    wifebeater: { id: "wifebeater", name: "Ribbed Tank",   tier: "street", who: "corner regulars",   price: 8,    drip: 1,
                 colors: { legs: 0x35383f, torso: 0xe6e3d9, collar: 0xe6e3d9, arms: 0xc99b80, shoes: 0x2b2b2b } },
    puffer:    { id: "puffer", worn: "gilet", wornHex: 0x1d1f26, name: "Block Puffer",     tier: "street", who: "corner crews",     price: 220,  drip: 4,
                 colors: { legs: 0x20242c, torso: 0x1d1f26, collar: 0x14161b, arms: 0x1d1f26, shoes: 0x101216 } },
    denim_jacket: { id: "denim_jacket", name: "Denim Jacket", tier: "street", who: "the block",      price: 160,  drip: 3,
                 colors: { legs: 0x2c3340, torso: 0x3a536e, collar: 0x2c4156, arms: 0x3a536e, shoes: 0x2b2b2b } },
    varsity:   { id: "varsity",   name: "Varsity Jacket",   tier: "street", who: "young money",      price: 280,  drip: 5,
                 colors: { legs: 0x23262e, torso: 0x6e1f2b, collar: 0xe9eaec, arms: 0x1d1f26, shoes: 0xe9eaec } },
    // ---- NEW WORK UNIFORMS (jobFit casts these; painted in clothes.js when
    //      present, else flat fallback) ----
    // torso/collar SYNCED to what clothes.js PAINT.chef actually draws: the
    // jacket white it fills with, and the RED neckerchief it reads off collar.
    // The record used to say cream for both, which put an invisible cream
    // neckerchief on a cream jacket — and, because "chef" is a single-atlas
    // key, whichever of this record and the shop composable built first won.
    chef:      { id: "chef", hat: "toque", cap: true, capColor: 0xf4f2ec, worn: "apron", wornHex: 0xf2f0ea,      name: "Chef Whites",      tier: "work",   who: "line cooks",       price: 0,    drip: 0,
                 colors: { legs: 0x2b2f36, torso: 0xf0efe9, collar: 0x9a2a2a, arms: 0xf0efe9, shoes: 0xd8d8d8 } },
    waiter:    { id: "waiter", worn: "apron", wornHex: 0x141519,    name: "Waiter Blacks",    tier: "work",   who: "wait staff",       price: 0,    drip: 1,
                 colors: { legs: 0x141519, torso: 0x16171c, collar: 0xe9eaec, arms: 0x16171c, shoes: 0x101216 } },
    mailman:   { id: "mailman", hat: "ballcap", cap: true, capColor: 0x274056, worn: "satchel",   name: "Mail Carrier Blues", tier: "work", who: "mail carriers",    price: 0,    drip: 0,
                 colors: { legs: 0x2f4a6b, torso: 0x3a6a96, collar: 0x274056, arms: 0x3a6a96, shoes: 0x2b241c } },
    // A CAPTAIN WEARS A WHITE SHIRT. clothes.js PAINT.pilot paints one (that is
    // the whole look: white shirt, black tie, gold epaulettes) while this record
    // said navy — so the flat fallback described a different uniform and the
    // shoulder yoke stamped a navy band across a white shirt. Same class as the
    // suit collar, one row up the file.
    pilot:     { id: "pilot", hat: "peaked:captain",     name: "Captain's Stripes", tier: "work",  who: "pilots",           price: 0,    drip: 2, cap: true, capColor: 0x151c2e,
                 colors: { legs: 0x1a1c24, torso: 0xeef0f2, collar: 0xd6d9dd, arms: 0xeef0f2, shoes: 0x101216 } },
    janitor:   { id: "janitor", hat: "ballcap", cap: true, capColor: 0x363b42,   name: "Custodian Greys",  tier: "work",   who: "custodians",       price: 0,    drip: 0,
                 colors: { legs: 0x3a3f46, torso: 0x4a5560, collar: 0x363b42, arms: 0x4a5560, shoes: 0x2b2b2b } },
    valet:     { id: "valet", hat: "peaked:chauffeur", cap: true, capColor: 0x6e171c, worn: "keyring",     name: "Valet Vest",       tier: "work",   who: "valets",           price: 0,    drip: 1,
                 colors: { legs: 0x16171c, torso: 0x8a1f24, collar: 0xe9eaec, arms: 0x16171c, shoes: 0x101216, gloves: 0xeeece4 } },
    busdriver: { id: "busdriver", hat: "peaked:chauffeur", cap: true, capColor: 0x1c3a44, worn: "pass", name: "Transit Uniform",  tier: "work",   who: "bus drivers",      price: 0,    drip: 0,
                 colors: { legs: 0x24304a, torso: 0x2f5a6b, collar: 0x1c3a44, arms: 0x2f5a6b, shoes: 0x101216 } },
    // THE WINGSUIT: bought as a thing (city/economy.js), worn for the jump. The cloth between the limbs is city/jumpkit.js
    wingsuit:  { id: "wingsuit", hat: "race", cap: true, capColor: 0xe9e6dd, name: "Wingsuit", tier: "work", who: "people who jump off things", price: 0, drip: 2,
                 colors: { legs: 0x1d2733, torso: 0x1d2733, collar: 0xe2561f, arms: 0x1d2733, shoes: 0x15171b, gloves: 0x15171b, accent: 0xe2561f } },
    coveralls: { id: "coveralls", hat: "ballcap", cap: true, capColor: 0x2a2f3a, worn: "toolbelt", name: "Work Coveralls",   tier: "work",   who: "grease monkeys",   price: 0,    drip: 0,
                 colors: { legs: 0x3a4150, torso: 0x3a4150, collar: 0x2a2f3a, arms: 0x3a4150, shoes: 0x2b241c } },
    // ---- PLACE-SPECIFIC WORK: small, recognizable additions for jobs that
    //      already exist in the world but previously fell through to a tee.
    //      These stay in the one catalog/caster/painter path used by every ped.
    hunter:   { id: "hunter", hat: "ballcap",    name: "Hunter Field Gear", tier: "work", who: "hunters", price: 0, drip: 0, cap: true, capColor: 0xe86d16,
                 colors: { legs: 0x4a4d32, torso: 0x465038, collar: 0xe86d16, arms: 0x465038, shoes: 0x2b241c } },
    ranger:   { id: "ranger", hat: "campaign",    name: "Park Ranger Uniform", tier: "law", who: "park rangers", price: 0, drip: 0, cap: true, capColor: 0x3f4b2e,
                 colors: { legs: 0x3f4b2e, torso: 0xb19a6a, collar: 0x4a5835, arms: 0xb19a6a, shoes: 0x352a1d } },
    hiker:    { id: "hiker",     name: "Trail Layers", tier: "work", who: "hikers", price: 0, drip: 0,
                 colors: { legs: 0x3d4650, torso: 0xb94f2f, collar: 0x27313a, arms: 0xb94f2f, shoes: 0x3a2e20 } },
    farmer:   { id: "farmer", hat: "sun", cap: true, capColor: 0xd8bf86,    name: "Farm Overalls", tier: "work", who: "farm crews", price: 0, drip: 0,
                 colors: { legs: 0x3d5872, torso: 0x76543a, collar: 0xd2b58b, arms: 0x76543a, shoes: 0x3b2c1d } },
    fisherman:{ id: "fisherman", name: "Fisherman's Oilskins", tier: "work", who: "fishing crews", price: 0, drip: 0,
                 colors: { legs: 0xc99928, torso: 0x283d50, collar: 0xe1bd45, arms: 0x283d50, shoes: 0x1d2924 } },
    mariner:  { id: "mariner", hat: "peaked:captain",   name: "Mariner Whites", tier: "work", who: "captains and harbour crews", price: 0, drip: 1, cap: true, capColor: 0xf0f1ed,
                 colors: { legs: 0x19283d, torso: 0xf0f1ed, collar: 0x213a5a, arms: 0xf0f1ed, shoes: 0x10151d } },
    lifeguard:{ id: "lifeguard", hat: "bucket", name: "Lifeguard Reds", tier: "work", who: "lifeguards", price: 0, drip: 0, cap: true, capColor: 0xc8342f,
                 colors: { legs: 0xc8342f, torso: 0xc8342f, collar: 0xf1eee7, arms: 0xc8342f, shoes: 0xe8e8e2 } },
    ski:      { id: "ski",       name: "Ski Instructor Jacket", kit: {shades:"alpine"}, tier: "work", who: "ski crews", price: 0, drip: 1,
                 colors: { legs: 0x202936, torso: 0x286ba6, collar: 0xe67925, arms: 0x286ba6, shoes: 0x171b22 } },
    ski_patrol:{ id: "ski_patrol", name: "Ski Patrol Shell", kit: {shades:"glacier"}, tier: "law", who: "ski patrol", price: 0, drip: 0,
                 colors: { legs: 0x202936, torso: 0xc83232, collar: 0xf2f0e8, arms: 0xc83232, shoes: 0x171b22 } },
    groundcrew:{ id: "groundcrew", hat: "ballcap", name: "Airside Hi-Vis", tier: "work", who: "airport ground crews", price: 0, drip: 0, cap: true, capColor: 0xe2cf31,
                 colors: { legs: 0x24344d, torso: 0xd8ca2f, collar: 0x24344d, arms: 0x24344d, shoes: 0x171b22 } },
    cabincrew:{ id: "cabincrew", name: "Cabin Crew Tailoring", tier: "work", who: "flight attendants", price: 0, drip: 2,
                 colors: { legs: 0x18243a, torso: 0x223552, collar: 0xb52d3c, arms: 0x223552, shoes: 0x10151d } },
    bartender:{ id: "bartender", name: "Bartender Blacks", tier: "work", who: "bartenders", price: 0, drip: 1,
                 colors: { legs: 0x15181d, torso: 0x24282d, collar: 0xd9d7cf, arms: 0x24282d, shoes: 0x101216 } },
    driver:   { id: "driver", hat: "peaked:chauffeur",    name: "Professional Driver", tier: "work", who: "drivers and chauffeurs", price: 0, drip: 1, cap: true, capColor: 0x202733,
                 colors: { legs: 0x202733, torso: 0xc9d3dc, collar: 0x27354a, arms: 0xc9d3dc, shoes: 0x101216 } },
    housekeeping:{ id: "housekeeping", worn: "apron", wornHex: 0xf0eee8, name: "Housekeeping Tunic", tier: "work", who: "household staff", price: 0, drip: 0,
                 colors: { legs: 0x34434b, torso: 0x71939a, collar: 0xe5e2d9, arms: 0x71939a, shoes: 0x20262a } },
    athletic: { id: "athletic",  name: "Trainer Warm-Up Kit", tier: "work", who: "trainers and fighters", price: 0, drip: 1,
                 colors: { legs: 0x1f2936, torso: 0x315f9b, collar: 0xe6e7e3, arms: 0x315f9b, shoes: 0xe8e8e3 } },
    pitcrew:  { id: "pitcrew", hat: "ballcap",   name: "Pit Crew Coveralls", tier: "work", who: "pit crews", price: 0, drip: 1, cap: true, capColor: 0x17253a,
                 colors: { legs: 0x17253a, torso: 0x17253a, collar: 0xc93632, arms: 0x17253a, shoes: 0x11151b } },
    marshal:  { id: "marshal", hat: "ballcap",   name: "Track Marshal Hi-Vis", tier: "work", who: "track marshals", price: 0, drip: 0, cap: true, capColor: 0xe36f22,
                 colors: { legs: 0x26313e, torso: 0xe36f22, collar: 0xf0e44c, arms: 0x26313e, shoes: 0x151a20 } },
    racer:    { id: "racer",     name: "Racing Suit", tier: "work", who: "professional racers", price: 0, drip: 3,
                 colors: { legs: 0xb52d32, torso: 0xb52d32, collar: 0xf1eee7, arms: 0xb52d32, shoes: 0x15171b } },
    jockey:   { id: "jockey", hat: "jockey", footwear: "jockey", name: "Jockey Silks", tier: "work", who: "jockeys", price: 0, drip: 4, cap: true, capColor: 0xb3202a, capAccent: 0xeeeae0,
                 colors: { legs: 0xeeece6, torso: 0xb3202a, collar: 0xeeeae0, arms: 0xeeeae0, shoes: 0x121214, silk: "sash" } },
    // ---- NIGHTLIFE / DRESSES (sprinkled onto a fraction of civilians near the
    //      club; painted dress/sundress in clothes.js when present) ----
    dress:     { id: "dress",     footwear: "court", name: "Evening Dress",    tier: "fit",    who: "the night crowd",  price: 640,  drip: 8,
                 colors: { legs: 0x16171c, torso: 0x6e1f2b, collar: 0x4a141d, arms: 0x6e1f2b, shoes: 0x16171c } },
    sundress:  { id: "sundress",  name: "Summer Dress",     tier: "fit",    who: "day strollers",    price: 240,  drip: 4,
                 colors: { legs: 0xe9d8c8, torso: 0xd98aa6, collar: 0xe2b2c2, arms: 0xd98aa6, shoes: 0xf2f2f2 } },
    // The everyday womenswear the rack never had: before this row the ONLY
    // female-read garments in the whole catalog were two dresses, so a woman
    // who wasn't dressed for a party had nothing but a man's shirt. The
    // painter (clothes.js PAINT.blouse) darts to the waist BOX the rig now
    // actually has — cloth reinforcing the body, not faking it.
    // price 0 ON PURPOSE: shops.js's boutique rack is the NINE CHEAPEST priced
    // fits, so a $90 blouse would silently push the Leather Jacket off a rack
    // I don't own. The player buys blouses as composables (clothes.js ships
    // blouse_white/blush/navy/olive) once economy.js racks them — see report.
    blouse:    { id: "blouse",    footwear: "court", name: "Blouse",           tier: "fit",    who: "the everyday",     price: 0,    drip: 2,
                 colors: { legs: 0x39414f, torso: 0xeceef0, collar: 0xeceef0, arms: 0xeceef0, shoes: 0x2b2b2b } },
    // ---- CHILDREN — never sold, never cast on an adult. The age gate in
    //      cityOutfitFor routes every non-adult band here BEFORE the cop /
    //      gang / job / archetype ladder can put a badge, a hi-vis vest,
    //      crew colors or a tailored suit on a four-year-old. These rows are
    //      TEMPLATES: kidFit clones each one with a per-body palette, so a
    //      playground isn't six identical children. ----
    onesie:    { id: "onesie",    name: "Babygrow",         tier: "kid",    who: "babies",           price: 0,    drip: 0, kid: 1,
                 colors: { legs: 0xbfd8e8, torso: 0xbfd8e8, collar: 0x8aa8c8, arms: 0xbfd8e8, shoes: 0xbfd8e8 } },
    pyjamas:   { id: "pyjamas",   name: "Stripey Pyjamas",  tier: "kid",    who: "the very young",   price: 0,    drip: 0, kid: 1,
                 colors: { legs: 0xe8e2f0, torso: 0xe8e2f0, collar: 0x6a7ac0, arms: 0xe8e2f0, shoes: 0xe8e4dc } },
    romper:    { id: "romper",    name: "Dungaree Romper",  tier: "kid",    who: "toddlers",         price: 0,    drip: 0, kid: 1,
                 colors: { legs: 0x4a6a92, torso: 0x4a6a92, collar: 0xf0e9dc, arms: 0xf0e9dc, shoes: 0xd84a4a } },
    kidtee:    { id: "kidtee",    name: "Tee & Shorts",     tier: "kid",    who: "kids",             price: 0,    drip: 0, kid: 1,
                 colors: { legs: 0x39414f, torso: 0x4aa8d8, collar: 0xf2c53d, arms: 0x4aa8d8, shoes: 0xe8e8e8 } },
    kidhoodie: { id: "kidhoodie", name: "Kid's Hoodie",     tier: "kid",    who: "kids",             price: 0,    drip: 0, kid: 1,
                 colors: { legs: 0x39414f, torso: 0x3a8fd0, collar: 0x2f6ea8, arms: 0x3a8fd0, shoes: 0x2b2b2b } },
    school:    { id: "school",    name: "School Uniform",   tier: "kid",    who: "schoolkids",       price: 0,    drip: 0, kid: 1,
                 colors: { legs: 0x23283a, torso: 0x2b3a5a, collar: 0xeceee8, arms: 0x2b3a5a, shoes: 0x1c1c20 } },
    schoolgirl:{ id: "schoolgirl", name: "School Uniform",  tier: "kid",    who: "schoolkids",       price: 0,    drip: 0, kid: 1,
                 colors: { legs: 0x23283a, torso: 0x2b3a5a, collar: 0xeceee8, arms: 0x2b3a5a, shoes: 0x1c1c20 } },
    pinafore:  { id: "pinafore",  name: "Pinafore Dress",   tier: "kid",    who: "little girls",     price: 0,    drip: 0, kid: 1,
                 colors: { legs: 0xe2a2b8, torso: 0xe2a2b8, collar: 0xf4efe4, arms: 0xf4efe4, shoes: 0xf2f2f2 } },
    // ---- work uniforms (a JOB on your back — casting wears these) ----
    vendor:    { id: "vendor", worn: "bibapron", wornHex: 0xf0ead8,    name: "Vendor Apron",     tier: "work",   who: "counter clerks",   price: 0,    drip: 0,
                 colors: { legs: 0x2e3138, torso: 0xc8553a, collar: 0xf0ead8, arms: 0xc8553a, shoes: 0x2b2b2b } },
    hivis:     { id: "hivis", hat: "hardhat", cap: true, capColor: 0x2f6fb4, worn: "dockbelt",     name: "Dock Hi-Vis",      tier: "work",   who: "dock crews",       price: 0,    drip: 0,
                 colors: { legs: 0x2f4f8a, torso: 0xffb43a, collar: 0x5d6052, arms: 0x5d6052, shoes: 0x4a3a26, gloves: 0xb58a4c } },
    // ---- uniforms everybody KNOWS ON SIGHT (price 0 — never racked; the
    //      casting sprinkles them through the crowd so the street reads like
    //      a working city, not a costume party). Each is the real-world
    //      color grammar: safety orange over jeans, teal scrubs, navy EMS
    //      with the reflective band at the collar, tan turnout with the
    //      yellow trim, county khaki-over-brown. sheriff carries NO cop
    //      flag on purpose: the trust/impersonation machinery stays city
    //      PD's — khaki off a corpse is a look, not a skeleton key. ----
    construction: { id: "construction", worn: "toolbelt", hat: "hardhat", name: "Site Hi-Vis", tier: "work",  who: "construction crews", price: 0, drip: 0, cap: true, capColor: 0xf0c51b,
                 colors: { legs: 0x2e4a6b, torso: 0xff5f08, collar: 0xbfc6c5, arms: 0x1d3352, shoes: 0x4a3a26 } },
    scrubs:    { id: "scrubs", worn: "steth",    name: "Hospital Scrubs",  tier: "work",   who: "nurses",           price: 0,    drip: 0,
                 colors: { legs: 0x3d8a86, torso: 0x3d8a86, collar: 0x2e6b68, arms: 0x3d8a86, shoes: 0xd8d8d8 } },
    doctor:    { id: "doctor", worn: "labcoat",    name: "White Coat",       tier: "work",   who: "doctors",          price: 0,    drip: 1,
                 colors: { legs: 0x39414f, torso: 0xe9e9e9, collar: 0x9ab8d0, arms: 0xe9e9e9, shoes: 0x2b2b2b } },
    ems:       { id: "ems", hat: "ballcap", cap: true, capColor: 0x1b2438, worn: "medbag",       name: "Paramedic Blues",  tier: "work",   who: "EMS crews",        price: 0,    drip: 0,
                 colors: { legs: 0x24304a, torso: 0x24304a, collar: 0xc6d435, arms: 0x24304a, shoes: 0x101216 } },
    firefighter: { id: "firefighter", hat: "firehat", cap: true, capColor: 0x1a1b1d, capAccent: 0xd9b24a, worn: "airtank", name: "Turnout Gear", tier: "work",   who: "firefighters",     price: 0,    drip: 0,
                 colors: { legs: 0xb09a6e, torso: 0xb09a6e, collar: 0xe8d44a, arms: 0xb09a6e, shoes: 0x16110d } },
    security:  { id: "security",  name: "Guard Blacks",     tier: "work",   who: "security guards",  price: 0,    drip: 0, duty: "security",
                 colors: { legs: 0x1c1f26, torso: 0x1c1f26, collar: 0xe8e8e8, arms: 0x1c1f26, shoes: 0x101216 } },
    // ---- the penitentiary (shared with direct Prison Escape) ---------------
    // These are ordinary catalog records, not a second prison-only renderer.
    // systems/prisonoutfits.js casts the live Escape-mode rigs through the same
    // cityRecolorRig -> cityApplyClothes seam used by Gang City's police/SWAT.
    // A JUMPSUIT IS ONE CLOTH: legs == torso (two oranges read as a shirt and
    // trousers that do not match). No belts: a coverall has an elastic waist,
    // and prisonoutfits.js only ever showed a belt on staff anyway.
    inmate:    { id: "inmate", name: "DOC Orange Jumpsuit", tier: "institution", who: "general-population inmates", price: 0, drip: 0,
                 colors: { legs: 0xf27a1f, torso: 0xf27a1f, collar: 0xffa14a, arms: 0xf27a1f, shoes: 0x25282d } },
    inmate_cap: { id: "inmate_cap", hat: "ballcap", name: "DOC Jumpsuit and Yard Cap", tier: "institution", who: "yard inmates with issued caps", price: 0, drip: 0,
                 cap: true, capColor: 0x22252b,
                 colors: { legs: 0xf27a1f, torso: 0xf27a1f, collar: 0xffa14a, arms: 0xf27a1f, shoes: 0x25282d } },
    inmate_tank: { id: "inmate_tank", name: "DOC Jumpsuit Tied at the Waist", tier: "institution", who: "yard inmates, top off, tank under", price: 0, drip: 0,
                 colors: { legs: 0xf27a1f, torso: 0xe6e3d9, collar: 0xe6e3d9, arms: 0xf27a1f, shoes: 0x25282d } },
    inmate_orderly: { id: "inmate_orderly", name: "Inmate Medical Orderly", tier: "institution", who: "infirmary orderlies", price: 0, drip: 0,
                 colors: { legs: 0xf27a1f, torso: 0xe7edf0, collar: 0xf27a1f, arms: 0xe7edf0, shoes: 0x30363d } },
    inmate_chapel: { id: "inmate_chapel", name: "Chapel Trustee Greys", tier: "institution", who: "chapel trustees", price: 0, drip: 0,
                 colors: { legs: 0x505c6b, torso: 0x505c6b, collar: 0xe8e3d8, arms: 0x505c6b, shoes: 0x25282d } },
    corrections: { id: "corrections", hat: "peaked:police", name: "Correctional Officer Uniform", tier: "law", who: "prison officers", price: 0, drip: 0,
                 cap: true, capColor: 0x202b3b, duty: "corrections",
                 colors: { legs: 0x202936, torso: 0x34475d, collar: 0xaab7c2, arms: 0x34475d, shoes: 0x111419, belt: 0x111419 } },
    // THE WARDEN IS NOT A GUARD (owner, 2026-09-28: "the warden just acts like
    // a normal cop"). He wore a navy dress uniform with a peaked cap and a
    // badge, the same silhouette as every officer he commands. He wears a
    // charcoal three-piece: no cap, no badge, a tie. Same pinning as the
    // detail below (id "suit" is the painter key; `uniform` names the role).
    warden:    { id: "suit", uniform: "warden", name: "Warden's Three-Piece", tier: "law", who: "the prison warden", price: 0, drip: 9, formal: "suit",
                 style: null, styleName: "Charcoal 3-Piece Suit",
                 colors: { legs: 0x24272e, torso: 0x2c2f36, collar: 0xf1f2ec, arms: 0x2c2f36, shoes: 0x0c0d10, shirt: 0xf1f2ec, tie: 0x7a1f2b, belt: 0x16171b } },
    sheriff:   { id: "sheriff", hat: "campaign:sheriff",   name: "Sheriff Khakis",   tier: "law",    who: "county deputies",  price: 0,    drip: 0, cop: true, cap: true, capColor: 0x8a7752, duty: "sheriff",
                 colors: { legs: 0x5a4632, torso: 0xb8a070, collar: 0x7a6a4a, arms: 0xb8a070, shoes: 0x2b241c, belt: 0x1a140c } },
    // the city's soldiers wear the Republic's issue (entities/combatkit.js
    // "rifleman": OCP, the ACH, a plate carrier; the cap is under the helmet)
    soldier:   { id: "soldier", hat: "milcap",   name: "Olive Fatigues",   tier: "work",   who: "soldiers",         price: 0,    drip: 0, cap: true, capColor: 0x44503a, kit: "rifleman", nation: "republic",
                 colors: { legs: 0x4a5238, torso: 0x4a5238, collar: 0x3a4030, arms: 0x4a5238, shoes: 0x2b2a22, gloves: 0x3a3a2c } },
    teller:    { id: "teller",    worn: "pass", name: "Teller's Waistcoat", tier: "work",   who: "bank tellers",     price: 0,    drip: 1, footwear: "oxford",
                 colors: { legs: 0x2d3340, torso: 0x2d3340, collar: 0xeef0ee, arms: 0xeef0ee, shoes: 0x14161a, accent: 0x1f5a44 } },
    office:    { id: "office", worn: "pass",    name: "Office Slacks",    tier: "work",   who: "accountants",      price: 0,    drip: 1,
                 colors: { legs: 0x39414f, torso: 0x9ab4c8, collar: 0x7d97ab, arms: 0x9ab4c8, shoes: 0x23262b } },
    // ---- the LAW (never sold — taken off a body; the street reads the badge) ----
    police:    { id: "police", hat: "peaked:police",    name: "Police Uniform",   tier: "law",    who: "beat cops",        price: 0,    drip: 1, cop: true, duty: "police",
                 colors: { legs: 0x1b2a44, torso: 0x24407a, collar: 0x16264a, arms: 0x24407a, shoes: 0x101216, belt: 0x0d111c } },
    // THE DESK OFFICER (games/police.js's precinct staff): the same patrol
    // uniform and duty belt, but NO cop flag: posted staff are not the city
    // force. Taken off one of them it still claims "police" (the corpse swap
    // stamps the body's org, §DISGUISE), and they know their own up close.
    precinct:  { id: "precinct", hat: "peaked:police", name: "Precinct Uniform", tier: "law", who: "desk officers", price: 0, drip: 1, cap: true, capColor: 0x17223c, duty: "police",
                 colors: { legs: 0x1b2a44, torso: 0x24407a, collar: 0x16264a, arms: 0x24407a, shoes: 0x101216, belt: 0x0d111c } },
    // PLAINCLOTHES: a detective at his desk, jacket off. Dress shirt and tie,
    // the gold shield clipped on his belt, a pancake holster on the hip
    // (clothes.js PAINT.detective + entities/dutykit.js "detective").
    detective: { id: "detective", name: "Plainclothes", tier: "law", who: "detectives", price: 0, drip: 3, duty: "detective", footwear: "oxford",
                 colors: { legs: 0x3b3935, torso: 0xc9d6e6, collar: 0xc9d6e6, arms: 0xc9d6e6, shoes: 0x1a1410, tie: 0x6b1f2a } },
    // SWAT redesign: dark-olive carrier over graphite-olive fatigues (torso
    // drives the CARRIER, legs the fatigues — clothes.js PAINT.swat reads both).
    swat:      { id: "swat", hat: "ballistic:swat",      name: "SWAT Fatigues",    tier: "law",    who: "heavy units",      price: 0,    drip: 1, cop: true, duty: "swat",
                 colors: { legs: 0x2e332b, torso: 0x3a4034, collar: 0x22261f, arms: 0x33382e, shoes: 0x101216, belt: 0x0d111c, gloves: 0x17191c } },
    // ---- money fits (boutique racks → the apex tuxedo) ----
    leather:   { id: "leather",   name: "Leather Jacket",   tier: "fit",    who: "the night crowd",  price: 520,  drip: 6,
                 colors: { legs: 0x23262e, torso: 0x241c18, collar: 0x100c0a, arms: 0x241c18, shoes: 0x16110d } },
    tactical:  { id: "tactical",  name: "All Black Tactical", tier: "fit",  who: "professionals",    price: 700,  drip: 7,
                 colors: { legs: 0x121418, torso: 0x121418, collar: 0x0b0c0f, arms: 0x121418, shoes: 0x0b0c0f, gloves: 0x0e0f12 } },
    // formal: "suit"/"tux" — bling.js attaches the FORMAL KIT for the read:
    // suit = a modest white shirt-front sliver on a navy/charcoal body;
    // tux = the full black-tie set (white shirt-front panel + bow-tie +
    // pocket square). colors.gloss puts a patent-leather sheen on the shoes.
    suit:      { id: "suit",      name: "Two-Piece Suit",   tier: "money",  who: "made men",         price: 1200, drip: 9, formal: "suit",
                 colors: { legs: 0x14161c, torso: 0x1c2030, collar: 0x2a3047, arms: 0x1c2030, shoes: 0x0c0d10 } },
    // THE PROTECTIVE DETAIL. Owner: "The President's security wear different
    // coloured suits; they should wear black suits." They wore CAT.suit, which
    // has no style, so clothes.js keyOf picked SUIT_STYLES[rig.id % 23] — Tan,
    // Powder-Blue, All-White — a different suit per body. This record IS the
    // uniform: one pinned style (clothes.js "Detail Black": near-black jacket
    // and trousers, white shirt, black tie), black shoes, and the kit
    // (sunglasses + a coiled earpiece, recolorRig's detailKit). Every
    // secret-service / close-protection / bodyguard / hired-security job casts
    // it through jobFit, so a re-dress can never hand them a random suit back.
    // id stays "suit" because that is the painter key; `uniform` names the role.
    detail:    { id: "suit",      name: "Protective Detail Suit", tier: "law", who: "protective details", price: 0, drip: 9, formal: "suit",
                 uniform: "detail", style: null, kit: { shades: 1, earpiece: 1 },
                 colors: { legs: 0x101115, torso: 0x121318, collar: 0xf1f2ec, arms: 0x121318, shoes: 0x08090c, shirt: 0xf1f2ec, tie: 0x08090c } },
    // THE ROLE SUITS (clothes.js SUIT_STYLES 23-28, pinned by name in
    // pinDetail): the President's navy, the top floor's chalk stripe and
    // navy, the cabinet's charcoal, the staff's off-the-rack grey / black
    president_suit: { id: "suit", uniform: "president", name: "The President's Navy Suit", tier: "money", who: "the President", price: 0, drip: 12, formal: "suit",
                 style: null, colors: { legs: 0x19223a, torso: 0x1b2540, collar: 0xf1f2ec, arms: 0x1b2540, shoes: 0x08090c, shirt: 0xf1f2ec, tie: 0xa3162b, gloss: true } },
    exec_suit: { id: "suit", uniform: "exec", name: "Chalk-Stripe Suit", tier: "money", who: "the top floor", price: 0, drip: 11, formal: "suit",
                 style: null, colors: { legs: 0x272a31, torso: 0x2a2d35, collar: 0xd6e4f2, arms: 0x2a2d35, shoes: 0x08090c, shirt: 0xd6e4f2, tie: 0x1f3f7a, gloss: true } },
    exec_navy: { id: "suit", uniform: "exec", name: "Navy Worsted Suit", tier: "money", who: "the top floor", price: 0, drip: 11, formal: "suit",
                 style: null, colors: { legs: 0x1b2335, torso: 0x1d2639, collar: 0xd6e4f2, arms: 0x1d2639, shoes: 0x0c0d10, shirt: 0xd6e4f2, tie: 0x6e1f2b, gloss: true } },
    // the army's service dress: a tailored coat in army green, dark tie, the
    // peaked cap. For the man who runs it from a desk, not the one in the field.
    service_dress: { id: "suit", uniform: "general", hat: "peaked:officer", name: "Service Dress", tier: "law", who: "generals", price: 0, drip: 0, formal: "suit",
                 cap: true, capColor: 0x4d5029,
                 style: null, colors: { legs: 0x4d5029, torso: 0x55582f, collar: 0xe9e4d2, arms: 0x55582f, shoes: 0x0c0d10, shirt: 0xe9e4d2, tie: 0x2c2c20, belt: 0x16171b } },
    official_suit: { id: "suit", uniform: "official", name: "Cabinet Charcoal", tier: "law", who: "officials", price: 0, drip: 9, formal: "suit",
                 style: null, colors: { legs: 0x292c33, torso: 0x2c2f36, collar: 0xf1f2ec, arms: 0x2c2f36, shoes: 0x0c0d10, shirt: 0xf1f2ec, tie: 0x24405e } },
    staff_grey: { id: "suit", uniform: "staff", name: "Off-the-Rack Grey", tier: "work", who: "staffers", price: 0, drip: 5, formal: "suit",
                 style: null, colors: { legs: 0x585c63, torso: 0x5d6168, collar: 0xf1f2ec, arms: 0x5d6168, shoes: 0x16171b, shirt: 0xf1f2ec, tie: 0x2b3d5c } },
    staff_black: { id: "suit", uniform: "staff", name: "Off-the-Rack Black", tier: "work", who: "staffers", price: 0, drip: 5, formal: "suit",
                 style: null, colors: { legs: 0x1a1b20, torso: 0x1c1d22, collar: 0xf1f2ec, arms: 0x1c1d22, shoes: 0x101114, shirt: 0xf1f2ec, tie: 0x3a3d44 } },
    designer:  { id: "designer",  name: "Designer Drip",    tier: "money",  who: "ballers",          price: 1600, drip: 12,
                 colors: { legs: 0xe9e4da, torso: 0x7a3df0, collar: 0xffd451, arms: 0x7a3df0, shoes: 0xffffff } },
    // THE APEX: priced like a car, and the rope opens for the cloth alone
    // (drip 28 + BASE_DRIP 4 = 32 ≥ CLUB_DRIP 30 — the tuxedo IS entry).
    // True-black jacket, CHARCOAL-SATIN collar (lapel read, not a priest's
    // band), gloss shoes; the white lives in the SHIRT-FRONT panel + square
    // (formal kit meshes), never the collar — that was the priest look.
    // torso/legs SYNCED to PAINT.tuxedo's own values (0x16171c body, 0x14151a
    // trousers). Its comment says the body is deliberately "lifted off true
    // black so shading reads" — so the painter was right and the record was
    // wrong by 0x0c, which is enough to see as a band when the yoke wears it.
    tuxedo:    { id: "tuxedo",    name: "Midnight Tuxedo",  tier: "apex",   who: "old money",        price: 7500, drip: 28, formal: "tux",
                 colors: { legs: 0x14151a, torso: 0x16171c, collar: 0x24262e, arms: 0x16171c, shoes: 0x08090c, gloss: true } },
  };

  /* ---- THE CREWS: ONE CUT EACH ----------------------------------------------------
     Owner: "make all outfits of all roles in gang city much much better". Thirteen
     crews wore one long sleeved vest and one cap in thirteen colours. Told apart
     by colour alone, two reds and two golds were nobody's; what you see at thirty
     metres is a shape. So each crew has its own: a varsity jacket, a hood and a
     rag over the face, an open silk shirt, a padded gilet, a long coat. Two of
     each, so a corner is not one man six times, and a boss you can point at.
       cut      the painted layers (clothes.js PAINT.crew)
       worn     what stands off the body (entities/wornkit.js), in wornHex
       flag     the crew's colour where it shows most
     $c / $a: the crew's own colour / accent out of the config. All marks invented. */
  const BLACK = 0x17181c, WHITE = 0xe9e7e0;
  /* THIRTEEN CREWS, told apart by their cut at thirty metres and by their gold at three.
     leg: how the trousers are cut (wornkit LEG); tr: painted by the trades' painter
     (clothes.js PAINT.trade: jerseys, prints, denim); sex: only he, or only she. */
  const BLACKJ = 0x1f2126, JEANS = 0x3a5a86, DARKJEAN = 0x24344d, SKYJ = 0x6f93b8, SNOW = 0xf2f0ea, GOLDC = 0xd9a93a;
  const CREWS = {
    // Crimson Row: basketball. A jersey to the thigh, jeans that stand on the shoe
    saints: [
      { tr: 1, cut: "jersey", num: 23, torso: "$c", accent: WHITE, collar: BLACK, legs: JEANS, denim: 1, leg: "baggy", shoes: SNOW, hat: "bandana", worn: "longhem", wornHex: "$c", ink: "block" },
      { tr: 1, cut: "hoody", mark: 9, up: 1, torso: "$c", accent: WHITE, legs: BLACK, leg: "baggy", shoes: SNOW, hat: "hood:mask", hatHex: "$c", hatAcc: BLACK },
      { tr: 1, cut: "tank", torso: SNOW, legs: JEANS, denim: 1, leg: "baggy", shoes: 0xc0392b, worn: "boxers+chains", wornHex: "$c", ink: "block", groom: { hair: "cornrows", teeth: "gold" } },
      { tr: 1, cut: "varsity", torso: "$c", accent: 0xe8e2d2, legs: BLACK, leg: "loose", shoes: SNOW, hat: "ballcap:back", hatHex: "$c", worn: "chain", sex: "m" },
      { tr: 1, cut: "crop", mark: 8, num: 7, torso: "$c", accent: WHITE, legs: JEANS, denim: 1, leg: "loose", shoes: SNOW, hat: "ballcap:snap", hatHex: "$c", worn: "chain", sex: "f", groom: { hair: "long" } }],
    // Blue Reapers: tracksuits, three stripes from the shoulder to the shoe
    reapers: [
      { cut: "track", torso: "$c", accent: WHITE, legs: "$c", leg: "loose", shoes: SNOW, hat: "ballcap:back", hatHex: WHITE, hatAcc: "$c", worn: "chain" },
      { tr: 1, cut: "jersey", num: 32, torso: WHITE, accent: "$c", collar: BLACK, legs: DARKJEAN, denim: 1, leg: "baggy", shoes: "$c", hat: "durag", hatHex: "$c", worn: "longhem", wornHex: WHITE, ink: "block" },
      { cut: "track", torso: BLACK, accent: "$c", legs: BLACK, leg: "loose", shoes: SNOW, hat: "hood:mask", hatHex: "$c", hatAcc: "$c" },
      { tr: 1, cut: "tee", mark: 13, torso: "$c", accent: WHITE, legs: 0xb8a070, shorts: 1, socks: WHITE, leg: "baggy", shoes: SNOW, worn: "longhem+chain", ink: "block", groom: { hair: "cornrows" } }],
    // Corona Dorada: silk, open to the belt, over nothing but gold and ink
    kings: [
      { tr: 1, cut: "shirt", open: 1, print: 6, long: 1, torso: "$c", accent: 0x8a5a10, collar: 0x2a1c12, legs: 0xf0ebe0, leg: "slim", shoes: BLACK, foot: "loafer", worn: "hem+chains", shades: 1, ink: "trad" },
      { tr: 1, cut: "waist", torso: BLACK, collar: "$c", brass: 1, legs: BLACK, leg: "slim", shoes: BLACK, foot: "loafer", worn: "chain", hat: "trilby", hatHex: 0xf0ebe0, hatAcc: BLACK, ink: "trad" },
      { tr: 1, cut: "tank", torso: SNOW, legs: 0xf0ebe0, leg: "loose", shoes: SNOW, foot: "loafer", worn: "chains", ink: "trad", groom: { teeth: "gold", beard: "goatee" } },
      { tr: 1, cut: "slip", torso: "$c", shine: 1, print: 7, accent: BLACK, legs: 0x2a2326, len: 0.34, shoes: BLACK, foot: "court", sex: "f", worn: "chain", groom: { hair: "long", lip: 0xa3172b } },
      { t: [2, 2], suit: "Tan Suit", foot: "loafer", hat: "trilby", hatHex: 0xf0ebe0, hatAcc: BLACK, shades: 1 }, { t: [2, 2], suit: "Sand Linen Suit", foot: "loafer", shades: 1 }],
    // Greenstone Boys: winter all year, padding and boots
    stones: [
      { tr: 1, cut: "hoody", mark: 10, up: 1, torso: BLACK, accent: "$c", legs: 0x5a5e48, cargo: 1, leg: "baggy", shoes: 0xb8894a, foot: "work", worn: "gilet", wornHex: "$c", hat: "hood", hatHex: BLACK },
      { cut: "puffer", torso: "$c", legs: DARKJEAN, leg: "baggy", shoes: 0xb8894a, foot: "work", worn: "gilet", hat: "beanie", hatHex: BLACK },
      { tr: 1, cut: "tee", print: 8, torso: 0x4f6a3a, accent: 0x2a3a1f, collar: 0x8a9a5a, legs: BLACK, leg: "baggy", shoes: 0xb8894a, foot: "work", worn: "longhem+chain", wornHex: 0x4f6a3a, hat: "bandana", hatHex: "$c", ink: "block" }],
    // Ashgrove Disciples: long coats and fedoras, and nobody raises his voice
    disciples: [
      { cut: "coat", torso: BLACK, collar: 0x6a6d75, legs: BLACK, leg: "slim", shoes: BLACK, foot: "oxford", worn: "longcoat", wornHex: BLACK, hat: "fedora", hatHex: BLACK, hatAcc: 0x8a8f98, gloves: 0x101114, shades: 1 },
      { cut: "coat", torso: "$c", collar: BLACK, legs: BLACK, shoes: BLACK, foot: "combat", worn: "longcoat+chain", hat: "beanie", hatHex: BLACK, gloves: 0x101114, groom: { beard: "full" } },
      { tr: 1, cut: "waist", torso: 0x2a2d35, collar: 0xc9ccd2, tie: 1, accent: BLACK, rolled: 1, legs: 0x2a2d35, leg: "slim", shoes: BLACK, foot: "oxford", hat: "fedora", hatHex: "$c", hatAcc: BLACK, ink: "block" },
      { t: [2, 2], suit: "Black Suit", worn: "longcoat", hat: "fedora", hatHex: BLACK, hatAcc: 0x8a8f98, gloves: 0x101114, shades: 1 }, { t: [2, 2], suit: "Charcoal 3-Piece Suit", hat: "fedora", hatHex: "$c", hatAcc: BLACK, shades: 1 }],
    // Los Viboras: bare arms, a teal rag, a cane knife down the back
    vipers: [
      { cut: "tee", torso: "$c", accent: 0xe8d9a8, legs: 0xb9ab8c, cargo: 1, leg: "loose", shoes: 0x3a2c1f, foot: "work", worn: "machete+neckrag@e8d9a8", hat: "durag", hatHex: "$c", ink: "trad" },
      { tr: 1, cut: "shirt", open: 2, print: 6, torso: "$c", legs: 0x4c5648, shorts: 1, leg: "loose", shoes: 0x3a2c1f, foot: "sandal", worn: "hem", wornHex: "$c", hat: "straw:old", hatHex: 0xd6bd84, ink: "trad" },
      { tr: 1, cut: "tank", torso: BLACK, legs: "$c", leg: "loose", shoes: SNOW, worn: "machete+chain", hat: "bandana:mask", hatHex: "$c", hatAcc: "$c", ink: "trad", groom: { hair: "buzz" } }],
    // Goldhand Lords: black, and gold wherever it catches the light
    lords: [
      { tr: 1, cut: "bomber", num: 1, torso: BLACK, collar: BLACK, accent: "$c", legs: BLACK, leg: "slim", shoes: "$c", hat: "durag", hatHex: BLACK, worn: "chains", shades: 1, groom: { teeth: "gold" } },
      { tr: 1, cut: "jersey", num: 1, torso: BLACK, accent: "$c", collar: "$c", legs: BLACK, leg: "baggy", shoes: "$c", worn: "longhem", wornHex: BLACK, ink: "block", groom: { hair: "cornrows", teeth: "gold" } },
      { cut: "hoodie", torso: "$c", legs: BLACK, shoes: BLACK, worn: "gilet", wornHex: BLACK, hat: "ballcap:snap", hatHex: BLACK, hatAcc: "$c" },
      { tr: 1, cut: "crop", long: 1, shine: 1, torso: "$c", accent: BLACK, legs: BLACK, legg: 1, leg: "legg", shoes: BLACK, foot: "combat", worn: "chains", sex: "f", groom: { hair: "pony", lip: 0x6a1a2a } }],
    // Bahia Sur: a check shirt shut at the top button only, wide pressed trousers, a rag low on the brow
    surenos: [
      { cut: "check", torso: "$c", collar: SNOW, legs: 0xb39f78, leg: "baggy", shoes: BLACK, worn: "checktails", hat: "headband", hatHex: "$c", shades: 1, groom: { beard: "moustache" } },
      { tr: 1, cut: "tank", torso: SNOW, legs: 0xb39f78, leg: "baggy", shoes: BLACK, foot: "slipon", worn: "belt+chain", hat: "bandana", hatHex: "$c", ink: "geo", groom: { hair: "buzz", beard: "goatee" } },
      { tr: 1, cut: "jersey", num: 13, torso: "$c", accent: SNOW, collar: BLACK, legs: 0x8a8d92, shorts: 1, socks: SNOW, leg: "baggy", shoes: BLACK, worn: "longhem", wornHex: "$c", hat: "bandana:mask", hatHex: "$c", hatAcc: "$c", ink: "geo" },
      { tr: 1, cut: "crop", torso: SNOW, legs: "$c", leg: "loose", shoes: SNOW, worn: "tails", wornHex: "$c", hat: "bandana", hatHex: "$c", sex: "f", groom: { hair: "long", lip: 0x7a1a24 } }],
    // Canon Norte: red work jackets, a trucker's cap, boots with oil on them
    nortenos: [
      { tr: 1, cut: "denimj", num: 1, torso: 0x2b3a52, collar: "$c", accent: "$c", legs: DARKJEAN, denim: 1, leg: "loose", shoes: 0x5a3820, foot: "work", hat: "ballcap:trucker", hatHex: "$c", hatAcc: WHITE },
      { cut: "check", torso: "$c", collar: BLACK, legs: 0x2f3b4c, leg: "loose", shoes: 0x3a2c1f, foot: "work", worn: "checktails", hat: "bandana", hatHex: "$c", groom: { beard: "full" } },
      { tr: 1, cut: "tee", mark: 14, torso: BLACK, accent: "$c", collar: 0xe8a83a, legs: DARKJEAN, denim: 1, leg: "loose", shoes: 0x3a2c1f, foot: "work", worn: "longhem", wornHex: BLACK, hat: "ballcap:back", hatHex: "$c", ink: "trad" }],
    // Arenal Cartel: tan suede, a stockman's hat, a plate of a buckle
    cartel: [
      { cut: "western", torso: "$c", collar: SNOW, legs: 0x3d5572, leg: "slim", shoes: 0x4a2f1c, foot: "cowboy", worn: "buckle", hat: "cowboy:cattleman", hatHex: 0xd9c49a, hatAcc: 0x4a2f1c, groom: { beard: "longstache" } },
      { tr: 1, cut: "shirt", open: 1, print: 9, long: 1, torso: 0xc9a060, accent: 0x8a5a24, legs: BLACK, leg: "slim", shoes: 0x2a1a10, foot: "cowboy", worn: "buckle+chains", hat: "cowboy:boss", hatHex: 0x17171a, hatAcc: 0xd8b04c, shades: 1 },
      { cut: "coat", torso: 0x5b3c25, collar: 0xe2d8c4, legs: 0x3d5572, leg: "slim", shoes: 0x2a1a10, foot: "cowboy", worn: "longcoat", wornHex: 0x5b3c25, hat: "cowboy:gus", hatHex: 0x4a3218, hatAcc: 0xd8b04c },
      { tr: 1, cut: "blouse", print: 1, torso: SNOW, accent: 0xb0402c, collar: 0xd8b04c, skirtc: 0x5b3c25, tights: 1, len: 0.45, flare: 1.4, legs: 0x3a2416, shoes: 0x4a2f1c, foot: "cowboy", worn: "belt", hat: "cowboy:lady", hatHex: 0xe2d8c4, hatAcc: 0x7a2f35, sex: "f", groom: { hair: "long" } },
      { t: [2, 2], suit: "Brown Glen-Check Suit", foot: "cowboy", shoes: 0x2a1a10, hat: "cowboy:cattleman", hatHex: 0xd9c49a, hatAcc: 0x4a2f1c, sex: "m" }, { t: [2, 2], suit: "Black Suit", foot: "cowboy", shoes: 0x2a1a10, hat: "cowboy:boss", hatHex: 0x17171a, hatAcc: 0xd8b04c, shades: 1 }],
    // Carrozza Family: every man of it in a suit and a tie. The soldiers plain; who is made has a coat and a good hat
    cosa: [
      { t: [0, 1], sex: "m", suit: "Black Suit" }, { t: [0, 1], sex: "m", suit: "Charcoal Suit" }, { t: [0, 1], sex: "m", suit: "Navy Pinstripe Suit" }, { t: [0, 1], sex: "m", suit: "Charcoal 3-Piece Suit", hat: "flatcap", hatHex: 0x2b2c33, groom: { beard: "moustache" } },
      { t: [2, 2], sex: "m", suit: "Charcoal Pinstripe Suit", worn: "longcoat", hat: "fedora", hatHex: 0x24252b, hatAcc: "$c" },
      { t: [2, 2], sex: "m", suit: "Navy Double-Breasted Suit", hat: "fedora", hatHex: 0x1a2236, hatAcc: BLACK }, { t: [2, 2], sex: "m", suit: "Black Suit", worn: "longcoat", hat: "fedora", hatHex: BLACK, hatAcc: "$c", gloves: 0x101114 },
      { t: [0, 1], tr: 1, cut: "suit2", torso: 0x2b2c33, collar: SNOW, accent: "$c", legs: 0x2b2c33, foot: "court", shoes: BLACK, sex: "f", groom: { hair: "bob", lip: 0x8a1220 } }, { t: [0, 1], tr: 1, cut: "suit2", torso: BLACK, collar: "$c", accent: BLACK, legs: BLACK, foot: "court", shoes: BLACK, sex: "f", groom: { hair: "pony", lip: 0x6a1a2a } },
      { t: [2, 2], tr: 1, cut: "suit2", torso: "$c", collar: BLACK, accent: BLACK, legs: BLACK, foot: "court", shoes: BLACK, shades: 1, sex: "f", groom: { hair: "bob", lip: 0x8a1220 } }],
    // Iron Saints MC: a leather with no sleeves, the wheel on its back, a chain to the wallet
    angels: [
      { tr: 1, cut: "tee", mark: 9, torso: BLACK, accent: 0xc9c4b4, legs: 0x2f3b4c, denim: 1, wear: 2, shoes: 0x1a1512, foot: "combat", worn: "cut", hat: "bandana", hatHex: BLACK, ink: "trad", groom: { hair: "long", beard: "full" } },
      { tr: 1, cut: "tank", torso: 0x8a8f96, legs: BLACK, leg: "slim", shoes: 0x1a1512, foot: "combat", worn: "cut", shades: 1, ink: "trad", groom: { hair: "buzz", beard: "matted" } },
      { tr: 1, cut: "leathj", num: 1, torso: 0x1d1a19, collar: 0x6b6f75, accent: "$a", legs: 0x2f3b4c, denim: 1, wear: 2, shoes: 0x1a1512, foot: "combat", hat: "pasgt", hatHex: BLACK, groom: { beard: "full" } },
      { tr: 1, cut: "crop", mark: 9, torso: BLACK, accent: "$a", legs: BLACK, legg: 1, shine: 1, leg: "legg", shoes: 0x1a1512, foot: "combat", worn: "cut", sex: "f", hat: "bandana", hatHex: "$a", ink: "trad", groom: { hair: "long" } }],
    // Ironwood Brotherhood: bone shirts to the neck, braces, shaved heads
    brand: [
      { cut: "braces", torso: "$c", accent: 0x8a1f1f, legs: 0x3a4a5e, denim: 1, leg: "skinny", shoes: 0x5a1a1a, foot: "combat", ink: "block", groom: { hair: "buzz", life: 5 } },
      { tr: 1, cut: "bomber", torso: 0x4a5238, collar: SNOW, accent: 0x2a2f20, legs: 0x3a4a5e, leg: "skinny", shoes: 0x1a1512, foot: "combat", ink: "block", groom: { hair: "buzz", life: 5 } },
      { tr: 1, cut: "tank", torso: SNOW, legs: 0x5a5a42, cargo: 1, leg: "loose", shoes: 0x1a1512, foot: "combat", worn: "belt", ink: "block", groom: { hair: "buzz", beard: "goatee", life: 5 } }],
    // yours: its colour on the back, and nothing on a head that was not there before. (playergang.js; in a suit yourself, they wear suits)
    player: [
      { tr: 1, cut: "hoody", mark: 13, torso: "$c", accent: WHITE, legs: DARKJEAN, denim: 1, leg: "loose", shoes: SNOW, worn: "chain" },
      { cut: "track", torso: "$c", accent: WHITE, legs: BLACK, leg: "loose", shoes: SNOW },
      { tr: 1, cut: "bomber", num: 1, torso: BLACK, collar: BLACK, accent: "$c", legs: DARKJEAN, denim: 1, leg: "slim", shoes: 0x1a1512, foot: "combat" },
      { tr: 1, cut: "varsity", torso: "$c", accent: 0xe8e2d2, legs: BLACK, leg: "loose", shoes: SNOW, sex: "m" }],
    // (a crew nobody has drawn yet)
    _: [
      { tr: 1, cut: "hoody", mark: 13, torso: "$c", accent: WHITE, legs: DARKJEAN, denim: 1, leg: "baggy", shoes: SNOW, hat: "bandana", worn: "chain" },
      { tr: 1, cut: "jersey", num: 10, torso: "$c", accent: WHITE, collar: BLACK, legs: BLACK, leg: "baggy", shoes: SNOW, worn: "longhem", hat: "ballcap:back", hatHex: "$c", ink: "block" },
      { cut: "hoodie", torso: 0x2a2c31, legs: 0x23262c, shoes: 0x191b20, worn: "gilet", hat: "ballcap", hatHex: "$c" }],
  };
  /* A BOSS IS IN A SUIT, and you can point at him: a street crew's under a fur, the crew's colour on the hat, the families' in the coat and
     the hat of the house. (A long coat is only its skirts, wornkit.js: over a suit it is of the suit's own cloth.) (A biker and a brawler dress like their men; only the men know which is which.) */
  const CREW_BOSS = {
    _: { suit: "Black Suit", worn: "furcoat+chains", hat: "fedora", hatHex: BLACK, hatAcc: "$c", shades: 1, groom: { teeth: "gold" } },
    cosa: { suit: "Burgundy 3-Piece Suit", worn: "longcoat", hat: "fedora", hatHex: 0x24161a, hatAcc: 0xb9a27a, gloves: 0x101114, groom: { beard: "moustache" } },
    disciples: { suit: "Charcoal Double-Breasted Suit", worn: "longcoat", hat: "fedora", hatHex: BLACK, hatAcc: 0xb9bdc4, gloves: 0x101114 },
    kings: { suit: "All-White Suit", foot: "loafer", shoes: SNOW, hat: "fedora", hatHex: 0xf0ebe0, hatAcc: BLACK, shades: 1, groom: { teeth: "gold", beard: "goatee" } },
    cartel: { suit: "Tan Suit", foot: "cowboy", shoes: 0x2a1a10, hat: "cowboy:boss", hatHex: 0xe9dcc0, hatAcc: 0xd8b04c, groom: { beard: "longstache" } },
    angels: null, vipers: null, brand: null, player: null };
  // how high he stands: 0 to 1 on the corner, 2 a made man, 3 the boss
  const RUNG = { soldier: 1, enforcer: 2, lt: 2, lieutenant: 2, boss: 3 }, FAMILY = "family";
  function rungOf(sp) { const j = sp.job || ""; return sp.isBoss || sp.crewRank === "boss" || !sp.crewRank && /\bboss\b/i.test(j) ? 3 : sp.crewRank ? RUNG[sp.crewRank] || 0 : /lieutenant|\blt\b|enforcer/i.test(j) ? 2 : 0; }
  const _crew = Object.create(null), EXTRAS = ["tr", "mark", "num", "print", "shorts", "socks", "legg", "skirtc", "tights", "len", "flare", "shine", "open", "long", "rolled", "brass", "tie", "denim", "cargo", "wear"];
  function extras(R, c) { for (const k of EXTRAS) if (R[k] != null) c[k] = R[k]; if (R.tr && (R.shorts || R.open || R.skirtc != null || /^(slip|mesh|blouse|crop|tank|jersey)$/.test(R.cut))) c.sheer = 1; return c; }
  function crewRecord(d, v, rung, fem) {
    const cc = d.color != null ? d.color : 0xb079ea, ca = d.accent != null ? d.accent : 0x141820, chief = rung === 3 ? (d.id in CREW_BOSS ? CREW_BOSS[d.id] : CREW_BOSS._) : null;
    let own = d.looks || CREWS[d.id] || CREWS._; const all = own, of = (t) => all.filter((q) => (!q.sex || q.sex === (fem ? "f" : "m")) && (!q.t ? t < 0 : t >= q.t[0] && t <= q.t[1])), made = of(Math.min(rung || 0, 2)); own = made.length ? made : of(-1);      // (who has a suit of his rank wears that)
    const R = chief || own[v % own.length], key = d.id + "|" + (chief ? "boss" : (made.length ? Math.min(rung || 0, 2) : "") + "." + v % own.length) + "|" + cc + "|" + ca + (d.looks ? "|" + d.looks.key : "") + (fem ? "|f" : "");
    if (_crew[key]) return _crew[key];
    const hex = (h, or) => (h === "$c" ? cc : h === "$a" ? ca : h != null ? h : or), torso = hex(R.torso, cc);
    const rec = {
      id: "gang:" + d.id, name: (d.name || d.id) + " Colors", tier: "gang", who: d.name || d.id, price: 0, drip: chief ? 9 : R.suit != null ? 6 : 2, gang: d.id, flag: cc,
      // (a plain rag is the crew's own rag, clothes.js cityAttachBandana, in this
      // colour; under any other hat there is none, not a second one nobody sees)
      cap: !!R.hat && R.hat !== "bandana", hat: R.hat !== "bandana" ? R.hat : undefined, capColor: hex(R.hatHex, cc), capAccent: hex(R.hatAcc), rag: R.hat === "bandana" ? hex(R.hatHex, cc) : false, footwear: R.foot || (R.suit != null ? "oxford" : "sneaker"),
      worn: R.worn, wornHex: R.worn ? hex(R.wornHex, cc) : undefined, kit: R.shades ? { shades: true } : undefined, groom: fem && R.groom ? (R.sex === "f" ? R.groom : undefined) : R.groom, ink: R.ink, leg: R.leg,
      colors: extras(R, { cut: R.cut, up: R.up, torso, arms: torso, collar: hex(R.collar, ca), legs: hex(R.legs, 0x23262c), accent: hex(R.accent, ca), shoes: hex(R.shoes, 0x191b20), gloves: R.gloves }),
    };
    // a suit is the same garment everybody's suit is (clothes.js SUIT_STYLES): cloth, shirt, tie and lapels of that style, polished shoes
    if (R.suit != null) {
      const S = CBZ.citySuitStyles || [], n = typeof R.suit === "number" ? R.suit : Math.max(0, S.findIndex((q) => q.name === R.suit)), body = S[n] ? S[n].body : 0x1c2030;
      if (R.worn) rec.wornHex = body;
      Object.assign(rec, { id: "suit", uniform: "crew", formal: S[n] && S[n].tux ? "tux" : "suit", style: n, hard: 1, name: (d.name || d.id) + " Suit" });
      rec.colors = Object.assign(suitColorsFor(n, { legs: body, torso: body, collar: tone(body, 0.12), arms: body }), { shoes: hex(R.shoes, 0x0c0d10), gloss: true, gloves: R.gloves });
      if (!CBZ.citySuitStyles) return rec;                              // (asked for before the tailor is here: not kept)
    }
    return (_crew[key] = rec);
  }
  // your own crew: the colour it flies, or the suit you gave it (playergang.js keeps both on g.playerGang)
  function ownCrew() {
    const pg = g.playerGang || {}, n = pg.suit; let L; if (n != null) { L = [{ t: [0, 1], suit: n }, { t: [2, 2], suit: n, hat: "fedora", hatHex: BLACK }]; L.key = n; }
    return { id: "player", name: pg.name || "Your", color: pg.color != null ? pg.color : 0x2f6f62, accent: 0x141820, looks: L };
  }
  function crewFit(spec, seed) {
    const d = spec.gang === "player" ? ownCrew() : ((CBZ.CITY && CBZ.CITY.gangs) || []).find(function (g) { return g.id === spec.gang; });
    if (!d) return CAT["gang:" + spec.gang];
    // (the boss's wife is not one of his men)
    if (spec.crewRank === FAMILY) return isFem(spec) && CAT.dress ? femGarment("dress", seed) : suitRecord({ archetype: "mobster", seed });
    return crewRecord(d, h32(seed, 211), rungOf(spec), isFem(spec));
  }
  CBZ.cityCrewFit = crewFit;

  // per-gang colors, generated off the live config so every crew's flag exists
  // exactly once (id: "gang:<gangId>"). Built lazily — config may load later.
  let _gangBuilt = false;
  function buildGangOutfits() {
    if (_gangBuilt) return;
    const defs = (CBZ.CITY && CBZ.CITY.gangs) || [];
    if (!defs.length) return;
    for (const d of defs) {
      const id = "gang:" + d.id;
      if (CAT[id]) continue;
      CAT[id] = crewRecord(d, 0);
    }
    _gangBuilt = true;
  }

  // Pin CAT.detail to its SUIT_STYLES row by NAME (clothes.js owns the table
  // and may load after this file on a slice page). Mutating the catalog row is
  // right here: it is one uniform, every wearer shares it.
  // a role suit is pinned to a NAMED style in clothes.js's table (indices move)
  function pinSuitByName(d, names) {
    if (d.style != null) return d;
    const tbl = CBZ.citySuitStyles;
    if (!tbl || !tbl.length) return d;
    let idx = -1;
    for (let k = 0; k < names.length && idx < 0; k++) {
      for (let i = 0; i < tbl.length; i++) if (tbl[i] && tbl[i].name === names[k]) { idx = i; break; }
    }
    if (idx < 0) return d;
    d.style = idx;
    const st = tbl[idx];
    d.colors.torso = d.colors.arms = st.body;
    if (st.legs != null) d.colors.legs = st.legs;
    if (st.tie != null) d.colors.tie = st.tie;
    return d;
  }
  // Everyone on the detail wears trousers. A longcoat from
  // wornkit is a separate flared shell that joins the legs down to the knees.
  const detailJob = CBZ.cityDetailJob = job => /\b(?:secret[ -]service|close[ -]protection)\b/i.test(job || "");
  function pinDetail() {
    pinSuitByName(CAT.warden, ["Charcoal 3-Piece Suit", "Charcoal Suit"]);
    pinSuitByName(CAT.president_suit, ["President Navy", "Navy Suit"]);
    pinSuitByName(CAT.exec_suit, ["Executive Charcoal Chalk", "Charcoal Pinstripe Suit"]);
    pinSuitByName(CAT.exec_navy, ["Executive Navy", "Navy Suit"]);
    pinSuitByName(CAT.official_suit, ["Cabinet Charcoal", "Charcoal Suit"]);
    pinSuitByName(CAT.service_dress, ["Olive Suit"]);
    pinSuitByName(CAT.staff_grey, ["Staff Grey", "Mid-Grey Suit"]);
    pinSuitByName(CAT.staff_black, ["Staff Black", "Black Suit"]);
    return pinSuitByName(CAT.detail, ["Detail Black", "Black Suit"]);
  }
  // the role suits, by job (a stable pick per body where a role has two cuts)
  function roleSuit(kind, seed) {
    pinDetail();
    if (kind === "exec") return (seed & 1) ? CAT.exec_navy : CAT.exec_suit;
    if (kind === "staff") return (seed & 1) ? CAT.staff_black : CAT.staff_grey;
    return CAT.official_suit;
  }
  pinDetail();

  // ---- worn state ------------------------------------------------------------
  function ownedMap() { if (!g.cityOutfitsOwned) g.cityOutfitsOwned = { street: true }; return g.cityOutfitsOwned; }
  function worn() {
    if (!g.cityWornOutfit) {
      g.cityWornOutfit = CAT.street; g.cityOutfitId = "street"; ownedMap().street = true;
    }
    return g.cityWornOutfit;
  }
  function wornDrip() { const w = g.cityWornOutfit; return (w && w.drip) || 0; }

  // ============================================================
  //  PLAIN-CIVVIE switch + COMPOSITE wiring (clothes.js contract [A]/[B]).
  //  When CBZ.CONFIG.CITY_PLAIN_CIVVIES is on (default — undefined reads ON),
  //  ordinary people render PLAIN: a solid shirt color over blue-jean legs and
  //  shoes, NO painted canvas. ROLE templates (cops/medics/trades/soldiers),
  //  the apex tuxedo, gang colors (solid + bandana mesh) and the business
  //  composite (blazer+shirt+tie) are the deliberate exceptions.
  // ============================================================
  function plainCivvies() {
    const C = CBZ.CONFIG;
    return !C || C.CITY_PLAIN_CIVVIES == null || !!C.CITY_PLAIN_CIVVIES;
  }
  const JEAN = 0x39414f;                              // the default blue-jean leg color
  // a realistic everyday SHIRT palette (websearch: the everyday spread is black/
  // white/heather grey/blues/olive — staples, not costume brights). Used to give
  // plain civilians varied-but-believable shirts without any painted atlas.
  const CIV_SHIRTS = [
    0x202327, 0x2b2f36, 0x3a3f4a,                     // black / charcoal / slate
    0xe9eaec, 0xd6d8db, 0xbfc3c8,                     // white / off-white / light grey
    0x8a939c, 0x6d7682,                               // heather greys
    0x2f4a6b, 0x39557d, 0x4a6a96,                     // navy / blue / mid-blue
    0x3f5a3a, 0x556b3c, 0x6e7a4a,                     // forest / olive / khaki-green
    0x7a3b3b, 0x9c5a3c, 0x5a4a6b,                     // muted brick / rust / dusty purple
  ];
  // a per-spec deterministic-ish shirt pick (uses the rng when given, else the
  // body's existing outfit hex, else a mid grey) — variety without RNG churn.
  function civShirtFor(spec) {
    if (spec && spec.outfit != null) return spec.outfit;       // caster-chosen / spawn tee wins
    const rng = spec && spec.rng;
    if (typeof rng === "function") return CIV_SHIRTS[(rng() * CIV_SHIRTS.length) | 0];
    return 0x8a939c;
  }

  // ---- BUSINESS COMPOSITE: a composed blazer + collared shirt + tie (NOT a
  //      painted suit). Websearch-grounded pairings: navy blazer / white or
  //      light-blue shirt / burgundy tie; charcoal blazer / light-blue shirt /
  //      burgundy or navy tie. The visualIds match clothes.js's COMP table.
  const BIZ_LEGS = { blazer_navy: 0x1a1e2d, blazer_charcoal: 0x272a31, blazer_black: 0x131418, blazer_burgundy: 0x272a31, blazer_forest: 0x272a31 };
  const BIZ_COMPOSITES = [
    { blazer: "blazer_navy",     shirt: "shirt_white_collar",    tie: "tie_burgundy", shirtHex: 0xf2f2f2 },
    { blazer: "blazer_charcoal", shirt: "shirt_white_collar",    tie: "tie_navy",     shirtHex: 0xe9eaec },
    { blazer: "blazer_charcoal", shirt: "shirt_navy_collar",     tie: "tie_burgundy", shirtHex: 0x1c2030 },
    { blazer: "blazer_navy",     shirt: "shirt_charcoal_collar", tie: "tie_silver",   shirtHex: 0x2a2d34 },
    { blazer: "blazer_burgundy", shirt: "shirt_white_collar",    tie: "tie_navy",     shirtHex: 0xf2f2f2 },
    { blazer: "blazer_navy",     shirt: "shirt_white_collar",    tie: "tie_silver",   shirtHex: 0xf2f2f2 },
    { blazer: "blazer_charcoal", shirt: "shirt_white_collar",    tie: "tie_red",      shirtHex: 0xe9eaec },
    { blazer: "blazer_charcoal", shirt: "shirt_charcoal_collar", tie: "tie_burgundy", shirtHex: 0x2a2d34 },
    { blazer: "blazer_navy",     shirt: "shirt_navy_collar",     tie: "tie_royal",    shirtHex: 0x1c2030 },
    { blazer: "blazer_forest",   shirt: "shirt_white_collar",    tie: "tie_forest",   shirtHex: 0xf2f2f2 },
    { blazer: "blazer_burgundy", shirt: "shirt_charcoal_collar", tie: "tie_silver",   shirtHex: 0x2a2d34 },
    { blazer: "blazer_black",    shirt: "shirt_white_collar",    tie: "tie_charcoal", shirtHex: 0xf2f2f2 },
    { blazer: "blazer_navy",     shirt: "shirt_royal_collar",    tie: "tie_navy",     shirtHex: 0x274690 },
    { blazer: "blazer_charcoal", shirt: "shirt_burgundy_collar", tie: "tie_pink",     shirtHex: 0x6e1f2b },
  ];
  // build a business RECORD that carries a composite item list. recolorRig
  // honors rec.composite via CBZ.cityApplyComposite, so the body wears a real
  // composed blazer/shirt/tie instead of the old painted `suit`. We keep the
  // suit's drip/formal flags so the club rope + perception reads are unchanged.
  function bizRecord(spec) {
    const idx = pickBizIdx(spec);
    const c = BIZ_COMPOSITES[idx];
    const base = CAT.suit;
    // the trousers are the jacket's cloth (a blazer over street jeans was half
    // the "staff suits look so fake")
    const legs = BIZ_LEGS[c.blazer] != null ? BIZ_LEGS[c.blazer] : JEAN;
    return {
      id: "biz:" + idx, name: "Business Suit", tier: "money", who: "professionals",
      price: 0, drip: base.drip, formal: "suit",
      colors: { legs: legs, torso: c.shirtHex, collar: c.shirtHex, arms: c.shirtHex, shoes: 0x14161c },
      // feature-detect every composable id: a clothes.js that doesn't ship a
      // given blazer/shirt/tie just drops it from the list (cityApplyComposite
      // ignores unknown ids anyway, but a clean list keeps the drip honest).
      composite: { shirt: c.shirtHex, legs: legs, items: compFilter([c.blazer, c.shirt, c.tie]) },
    };
  }
  // keep only composable ids clothes.js actually knows (graceful when the
  // sibling clothes.js wave hasn't landed a particular garment yet).
  function compFilter(ids) {
    if (!CBZ.cityComposableSpec) return ids.slice();   // can't check → trust the list
    const out = [];
    for (let i = 0; i < ids.length; i++) if (CBZ.cityComposableSpec(ids[i])) out.push(ids[i]);
    return out;
  }
  function pickBizIdx(spec) {
    const rng = spec && spec.rng;
    if (typeof rng === "function") return (rng() * BIZ_COMPOSITES.length) | 0;
    // stable-ish fallback so the same body keeps one look across re-dresses
    const seed = (spec && (spec.seed | 0)) || 0;
    return Math.abs(seed) % BIZ_COMPOSITES.length;
  }

  // ============================================================
  //  PAINTED SUITS — the "suit|N" look (SUIT_STYLES in clothes.js). Higher
  //  archetypes wear a VARIED painted suit instead of the composed blazer so
  //  the rich crowd reads as bespoke, not off-the-rack. We pick a STYLE INDEX
  //  deterministically off the body and hand it to clothes.js two ways for
  //  forward-compat:
  //    • id:"suit"     — the CURRENT clothes.js painted-suit path (keyOf reads
  //      id==="suit"); fires today.
  //    • suitStyle:N   — the parameterized SUIT_STYLES selector the sibling
  //      wave reads; ignored harmlessly by today's clothes.js.
  //  Either way recolorRig's flat fallback still tints a believable suit if no
  //  painter exists, so this never crashes on a partial clothes.js.
  //
  //  STYLE FAMILIES (indices are advisory — clothes.js owns the real table; we
  //  only steer ARCHETYPE→family so the look READS right):
  //    pinstripe (mob), tux/3-piece (old money), colored/DB (affluent),
  //    charcoal/navy notch (generic exec).
  // ============================================================
  // How many styles clothes.js ships. It EXPORTS the table (CBZ.citySuitStyles,
  // clothes.js:1375) — the old guess of 20 was written before that export
  // existed and is 2 short of the real 22, which quietly made the last two
  // tuxedos unreachable from every archetype family below.
  function suitStyleCount() {
    const t = CBZ.citySuitStyles;
    if (t && t.length) return t.length;
    const n = CBZ.citySuitStyleCount && (CBZ.citySuitStyleCount() | 0);
    return n > 0 ? n : 20;
  }

  // ============================================================
  //  THE PORTRAIT WEARS THE SUIT YOU ARE WEARING. (bug: "my character showing
  //  in top left of screen has a suit that is a different color than the
  //  actual character")
  //
  //  ROOT CAUSE, measured — not guessed. clothes.js:1400-1406 picks the
  //  painted-suit style like this:
  //
  //      let si = (rec.style != null) ? (rec.style | 0)
  //             : (ch && ch.group && ch.group.id != null
  //                  ? (ch.group.id % SUIT_STYLES.length) : 0);
  //
  //  The fallback branch is seeded off THE RIG'S THREE.Object3D.id — a global
  //  monotonic counter. The HUD portrait (charpanel.js:554) builds a SECOND
  //  makeCharacter ~2.5 s after boot, so it holds a different Object3D.id than
  //  CBZ.playerChar (entities/player.js:28). Two rigs, two ids, two style
  //  indices, two different suits off a 22-entry table that spans Charcoal,
  //  Tan, Powder-Blue and All-White. They agree only when the ids happen to be
  //  congruent mod 22 — a 1-in-22 coincidence, which is exactly why the
  //  mismatch is PERMANENT rather than flickering: both rigs are internally
  //  stable forever and no redraw can ever reconcile them.
  //
  //  It was never a caching bug, never a stale value, and never two different
  //  fields: both sides read the SAME record through the SAME recolorRig call
  //  (outfits.js:587 for the body, charpanel.js:487 for the portrait). The
  //  painter injected rig identity into a colour decision.
  //
  //  THE FIX: the style belongs to the GARMENT, not to the body wearing it.
  //  Pin it onto the worn RECORD, and clothes.js's first branch — which is
  //  already there and already correct — takes over for every rig alike.
  //
  //  Two live bugs fell out of the same investigation and are fixed with it:
  //   (a) suitRecord() below CHOSE an archetype-appropriate style and wrote it
  //       to `suitStyle`, a field NOTHING has ever read (clothes.js reads
  //       `style`). Every deliberately-cast NPC suit fell through to the rig-id
  //       branch, so a mob captain's pinstripe was a coin flip.
  //   (b) clothes.js ships one buyable look per style ("suit_11" = the Tan
  //       Suit, paintRec {style:11}) but cityWear() dropped paintRec on the
  //       way to wearRecord(CAT.suit) — so buying the Tan Suit put you in a
  //       random one. styleFrom() below carries it through.
  // ============================================================
  function pinSuitStyle(rec, style) {
    if (!rec) return rec;
    // ONLY A SUIT HAS A SUIT STYLE. cityWear routes every painted composable
    // through here — including the tuxedo, whose record must never come back
    // wearing the charcoal two-piece's colours now that the style pin carries
    // colours with it. (Harmless before; a real bug the moment it does.)
    if (rec.id !== "suit") return rec;
    if (rec.style != null && style == null) return rec;          // already pinned
    // honour, in order: an explicit request, the legacy misspelled field, the
    // shop's default. NEVER mutate a CAT entry — it is shared with every other
    // wearer in the world — so clone.
    let s = (style != null) ? style : (rec.suitStyle != null ? rec.suitStyle : 0);
    const n = suitStyleCount();
    s = ((s | 0) % n + n) % n;
    const out = {};
    for (const k in rec) out[k] = rec[k];
    out.style = s;
    // …AND THE COLOURS COME WITH IT. This function used to pin ONLY the index,
    // leaving CAT.suit's static navy sitting in out.colors — so every consumer
    // that reads the record instead of the atlas (the flat fallback when no
    // painter is present, the shoulder yoke, a corpse sample) described a navy
    // suit while the body wore a tan one. The style table IS the suit; derive
    // from it. Guarded: no exported table (a partial clothes.js) leaves the
    // record exactly as it was.
    out.colors = suitColorsFor(s, rec.colors);
    return out;
  }
  // the colour record a SUIT_STYLES entry implies. Mirrors clothes.js PAINT.suit
  // ("legs = st.legs, else a shade under the body") so the flat fallback lands
  // on the same suit the painter would have drawn, and returns the ORIGINAL
  // record untouched when the table is unavailable.
  function suitColorsFor(idx, base) {
    const tbl = CBZ.citySuitStyles;
    const st = tbl && tbl[idx];
    if (!st || st.body == null) return base;
    const body = st.body | 0;
    const legs = st.legs != null ? (st.legs | 0) : tone(body, -0.08);
    const out = {};
    for (const k in (base || {})) out[k] = base[k];
    out.torso = body; out.arms = body; out.legs = legs;
    out.collar = tone(body, 0.12);            // the flat-path accent, in the suit's own family
    out.gloss = !!st.tux;                     // patent shoes belong to the STYLE, not the wearer
    return out;
  }
  // the style a composable's paintRec asked for ({style:N} from clothes.js's
  // paintedLook loop), or null.
  function styleFrom(sp) {
    return (sp && sp.paintRec && sp.paintRec.style != null) ? (sp.paintRec.style | 0) : null;
  }
  // archetype → a small set of preferred style indices (deterministic pick
  // within the set via the seed). Conservative, table-agnostic mapping: the
  // sibling wave's SUIT_STYLES is ordered notch→pinstripe→DB→3-piece→color→tux,
  // so these ranges aim at the right families and degrade to a modulo if the
  // real table is shorter.
  // RE-AIMED against the REAL table now that clothes.js exports it
  // (CBZ.citySuitStyles, 22 entries): 0-3 notch business · 4-5 pinstripe ·
  // 6-7 double-breasted peak · 8-10 three-piece · 11-15 colour/seasonal ·
  // 15-16 patterned · 17-20 tuxedo. The old numbers were written blind and
  // aimed old money at 12 = OLIVE SUIT and 13 = BURGUNDY DINNER JACKET.
  const SUIT_FAMILIES = {
    mobster:   [4, 5, 6, 7],           // pinstripe + double-breasted peak
    made:      [4, 5, 6, 7],
    tycoon:    [8, 9, 17, 18],         // three-piece + black/midnight tuxedo
    billionaire:[8, 9, 17, 20],
    oldmoney:  [8, 9, 17, 18],
    affluent:  [10, 11, 13, 14],       // burgundy 3-piece, tan, dinner, powder blue
    boss:      [0, 1, 2, 3],           // charcoal/navy notch
    exec:      [0, 1, 2, 3],
  };
  function suitStyleFor(spec) {
    const a = (spec && spec.archetype) || "";
    const famKey = (spec && spec.affluent && a !== "tycoon" && a !== "billionaire" && a !== "oldmoney" && a !== "mobster" && a !== "made") ? "affluent" : a;
    const fam = SUIT_FAMILIES[famKey];
    const seed = Math.abs((spec && (spec.seed | 0)) || 0);
    const n = suitStyleCount();
    if (fam && fam.length) {
      // walk the family for the first in-range index (shorter tables degrade
      // gracefully); if none fit, fall through to a plain modulo.
      for (let k = 0; k < fam.length; k++) {
        const idx = fam[(seed + k) % fam.length];
        if (idx < n) return idx;
      }
    }
    return seed % n;
  }
  // build the painted-suit RECORD. colors give the flat fallback its body tint
  // so a missing painter still reads as that suit family (pinstripe→charcoal,
  // colored→tan, etc.); the formal flag + drip keep perception/rope reads.
  const SUIT_FALLBACK_HEX = {
    mobster: 0x23262e, made: 0x23262e,              // dark charcoal pinstripe body
    tycoon: 0x0a0b0e, billionaire: 0x0a0b0e, oldmoney: 0x14161c,  // near-black tux/3-piece
    affluent: 0x3a4a6b, boss: 0x1c2030, exec: 0x1c2030,
  };
  function suitRecord(spec) {
    const style = suitStyleFor(spec);
    const a = (spec && spec.archetype) || "";
    const fbKey = (spec && spec.affluent && a !== "tycoon" && a !== "billionaire" && a !== "oldmoney" && a !== "mobster" && a !== "made") ? "affluent" : a;
    const body = SUIT_FALLBACK_HEX[fbKey] != null ? SUIT_FALLBACK_HEX[fbKey] : 0x1c2030;
    const tux = a === "tycoon" || a === "billionaire" || a === "oldmoney";
    return {
      id: "suit", name: "Tailored Suit", tier: "money", who: "professionals",
      price: 0, drip: tux ? CAT.tuxedo.drip : CAT.suit.drip,
      // `style` is the field clothes.js's keyOf() actually reads (clothes.js:
      // 1402). This used to say `suitStyle`, which NOTHING has ever read — so
      // the archetype family picked just above was discarded and every NPC suit
      // fell back to the rig-id branch. One word; it is the difference between
      // "mob captains wear pinstripe" and "mob captains wear a coin flip".
      formal: tux ? "tux" : "suit", style: style,
      // THE RECORD DESCRIBES THE SUIT IT PICKED. This used to hand back a colour
      // taken from SUIT_FALLBACK_HEX (an ARCHETYPE guess) beside a style index
      // chosen independently — two answers to one question, and the shoulder
      // yoke read the wrong one. suitColorsFor derives from the style itself and
      // keeps the archetype hex as the fallback for a clothes.js with no table.
      colors: suitColorsFor(style, { legs: body, torso: body, collar: tone(body, 0.12), arms: body, shoes: 0x0c0d10, gloss: tux }),
    };
  }
  // tiny hex tone helper (lighten/darken) for the suit collar/lapel read.
  function tone(n, amt) {
    let r = (n >> 16) & 255, gg = (n >> 8) & 255, b = n & 255;
    if (amt > 0) { r += (255 - r) * amt; gg += (255 - gg) * amt; b += (255 - b) * amt; }
    else { r *= 1 + amt; gg *= 1 + amt; b *= 1 + amt; }
    return ((r | 0) << 16) | ((gg | 0) << 8) | (b | 0);
  }

  // ============================================================
  //  THE LOOK API — recolor a built rig (player or NPC) in place.
  //  Clone-on-write: cmat materials are SHARED caches; clone before the
  //  first tint so recoloring one body never repaints the whole street.
  // ============================================================
  function paint(list, color, visible) {
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (!m) continue;
      // A PAINTED GARMENT HAS NO FLAT COLOUR TO SET. clothes.js tags every mesh
      // it dressed with userData._cbzPart, and a Lambert color on a mapped
      // material MULTIPLIES the map — so tinting one does not recolour the
      // garment, it darkens the artwork. recolorRig already guards its own
      // calls with pp; the OTHER callers of this exported function (crowd
      // promotion, the VIP / racer / millionaire fits) do not, and now that the
      // shoulder yoke is canvas cloth too they would smear a drafted VIP's
      // house colour over a painted collar. Visibility is still honoured — that
      // is a different question and always answerable.
      if (color != null && !(m.userData && m.userData._cbzPart) &&
          m.material && m.material.color && m.material.color.setHex) {
        // INK IS SKIN, NOT CLOTH (entities/tattoo.js): a shared ink material
        // tinted to a sleeve colour would print the tattoo on the shirt. The
        // part goes back to plain flat colour; recolorRig's closing refresh
        // puts the ink back on whatever is still bare skin.
        if (m.material._shared && CBZ.tattoo && CBZ.tattoo.isInk(m.material) && CBZ.cmat) m.material = (CBZ.bodyMat || CBZ.cmat)(color);
        else CBZ.paintMesh(m, color);
      }
      if (visible != null) m.visible = visible;
    }
  }
  // GLOSS (the tux's patent-leather shoes): a faint cool sheen via the Lambert
  // emissive. Clone-on-write like paint(), and always RESET when the fit has no
  // gloss — a cloned material persists across re-wears, so a tux→hoodie change
  // must walk the shine back off.
  function sheen(list, on) {
    if (!list) return;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (!m || !m.material || !m.material.emissive || !m.material.emissive.setHex || m.userData.scan) continue;      // (a photographed shoe has its own shine)
      const want = on ? 0x3a3f4c : 0x000000, wi = on ? 0.10 : 1;
      if (m.material.emissive.getHex() === want && m.material.emissiveIntensity === wi) continue;
      const o = CBZ.ownMaterial(m);
      o.emissive.setHex(want);
      o.emissiveIntensity = wi;
    }
  }
  // recolor any character rig's CLOTH to an outfit's colors (skin/face untouched).
  // SAME part mapping as sampleRigColors below — paint(legs/torso/collar/arms/
  // shoes) ↔ sample(legs/torso/collar/arms/shoes) — so a corpse swap is exact:
  // what you sample off them is precisely what painting puts on you.
  //
  // PAINTED CLOTHING (city/clothes.js): when the optional `rec` (the outfit
  // RECORD, not just its colors) is passed and clothes.js knows a painted look
  // for it, the parts it paints get the canvas-textured garment (lapels, badge,
  // apron…) instead of a flat tint; everything it doesn't paint — and the whole
  // rig when clothes.js is absent — falls back to the exact flat-color path.
  // opts.iso isolates the textured material per rig (crowd.js pooled bodies).
  /* NOBODY IS PAINTED ON. What a cut has that stands off the body: a shirt its collar, a
     jumper its ribbed neck, a jacket its lapels and pocket flaps, trousers a belt; and
     where its sleeves end (entities/wornkit.js). Said once here, for every record. */
  const NECK_OF = { pearl: "shirtcollar", shirt: "shirtcollar", polo: "shirtcollar", check: "shirtcollar", braces: "shirtcollar", waist: "shirtcollar", work: "workfront", wind: "workfront", tee: "crewneck", knit: "crewneck", tunic: "standcollar", porter: "standcollar", boiler: "shirtcollar", suit: "suitfront", coat: "coatfront", robe: null, western: "shirtcollar", silk: "shirtcollar", frock: "shirtcollar", denimj: "shirtcollar", bomber: "standcollar", leathj: "peakfront", blazer: "suitfront", mesh: "crewneck" };
  const NECK_ID = { police: "shirtcollar", precinct: "shirtcollar", sheriff: "shirtcollar", security: "shirtcollar", corrections: "shirtcollar", ranger: "shirtcollar", driver: "shirtcollar", pilot: "shirtcollar", mariner: "shirtcollar", mailman: "shirtcollar", busdriver: "shirtcollar", detective: "shirtcollar", office: "shirtcollar", teller: "shirtcollar", farmer: "shirtcollar", coveralls: "shirtcollar", janitor: "shirtcollar", housekeeping: "shirtcollar", ems: "standcollar", chef: "standcollar", chapel: "standcollar", scrubs: null, blouse: "shirtcollar", leather: "workfront", denim_jacket: "workfront", chore: "workfront", varsity: "standcollar", graphic_tee: "crewneck", street: "crewneck", dress: "crewneck", sundress: "crewneck", marshal: "shirtcollar", waiter: "shirtcollar", valet: "shirtcollar", bartender: "shirtcollar", tuxedo: "suitfront" };
  /* AND HOW EACH IS FINISHED at the wrist and over the shoe (character.js ENDS): a jumper is ribbed, a shirt has a cuff with a
     button, a jacket four of them and the shirt's cuff looking out. Unsaid, a plain hem. */
  const BARE_KID = /^(kidtee|romper|pinafore)$/;      // (a child's bare forearms and shins are painted on: nothing is sewn there)
  const END_ID = {};
  for (const [end, ids] of [["cuff", "police precinct sheriff security corrections ranger mailman busdriver office teller farmer marshal detective valet bartender chef coveralls janitor housekeeping soldier tactical swat militant hunter hiker trade civvies pyjamas inmate inmate_cap inmate_chapel schoolgirl pinafore blouse pilot driver"],
    ["rib", "hoodie kidhoodie tracksuit athletic school varsity fisherman onesie vendor ski ski_patrol firefighter"], ["elas", "puffer ems groundcrew wingsuit racer pitcrew jockey"], ["coat", "tuxedo waiter cabincrew designer"], ["jcuff", "denim_jacket"], ["hide", "leather chore doctor"], ["cuff", "mariner"]]) for (const id of ids.split(" ")) END_ID[id] = end;
  const JOGS = /^(tracksuit|athletic|pyjamas|onesie|kidhoodie|hoodie)$/, denim = (h) => { const r = h >> 16 & 255, g = h >> 8 & 255, b = h & 255; return b > r * 1.12 && b > g * 1.04; };
  const hex6 = (h) => ("00000" + (h >>> 0).toString(16)).slice(-6);
  const dimHex = (h, k) => (Math.round((h >> 16 & 255) * k) << 16) | (Math.round((h >> 8 & 255) * k) << 8) | Math.round((h & 255) * k);
  const _fixed = new WeakMap();
  function fixOf(rec, ch) {
    if (!rec || !on("CITY_CLOTH_SHAPE")) return null;
    const suit = rec.formal === "suit" || rec.id === "suit", key = (suit || rec.id === "tuxedo") && CBZ.cityPaintedBodyHex ? CBZ.cityPaintedBodyHex(rec, ch) : null;      // (a suit's cloth is its style's: asked of what was painted)
    let by = _fixed.get(rec); if (!by) _fixed.set(rec, by = new Map()); let F = by.get(key); if (F) return F;
    const c = rec.colors || {}, cut = c.cut, gang = String(rec.id).indexOf("gang:") === 0, none = rec.id === "homeless" || rec.id === "stage" || rec.id === "militant" || rec.tier === "kid" || rec.tier === "institution" || typeof rec.kit === "string" || rec.composite;
    let neck = none ? null : suit ? (rec.uniform === "exec" || gang ? "peakfront" : "suitfront") : cut ? (gang && cut === "tee" && !c.tr ? null : NECK_OF[cut] || null) : NECK_ID[rec.id] || null;
    // Model the cut the atlas actually advertises. Peak lapels project
    // higher, and a satin contrast facing stands out on a dinner jacket.
    const style = suit && rec.style != null ? CBZ.citySuitStyles?.[rec.style] : null;
    if (style?.lapel === "peak" && neck) neck = "peakfront";
    const dress = rec.id === "police" && c.rank === "chief"; if (dress) neck = "suitfront";
    if (rec.id === "comp") { const P0 = CBZ.cityClothesTex ? (CBZ.cityClothesTex(rec, ch) || {}).parts : null; neck = !P0 ? null : c.blazer >= 0 ? "suitfront" : c.bomber >= 0 ? "standcollar" : P0.neck && (P0.neck.collar || P0.neck.tie != null || P0.neck.bow != null) ? "shirtcollar" : "crewneck"; }
    let own = rec.id === "comp" ? (c.blazer >= 0 ? c.blazer : c.bomber >= 0 ? c.bomber : c.shirt) : suit || rec.id === "tuxedo" ? (key != null ? key : c.torso) : cut === "waist" ? (c.collar != null ? c.collar : 0xf2f0e8) : rec.id === "waiter" ? 0xeceae4 : cut === "frock" || rec.id === "bartender" ? (c.collar != null ? c.collar : c.torso) : cut === "western" ? (c.collar != null ? c.collar : c.torso) : c.torso;
    if (style?.lapelCss?.startsWith("#")) own = parseInt(style.lapelCss.slice(1), 16);
    if (rec.id === "chore") own = c.collar;
    if (c.open || c.jkt) neck = null;                       // (a western jacket says what is at its neck itself)
    if (cut === "suit2") { neck = "suitfront"; own = c.torso; }
    const worn = rec.worn, list = [];
    if (cut !== "pearl" && /cloak|shawl|blanket|scarf|furcoat|rigshirt|carrier|riotgear|vest\b|whitecoat|labcoat|furhood|robe|furshrug|neckrag|muffler/.test(worn || "") || (worn && worn.indexOf("gilet") >= 0)) neck = worn === "hivest" ? neck : null;
    const hexW = worn && rec.wornHex != null ? rec.wornHex : own;
    if (neck && own != null) list.push(own === hexW ? neck : neck + "@" + hex6(own));
    // (what is tied round it: read off the garment that was painted, or said by the cut)
    const PP = !none && CBZ.cityClothesTex ? (CBZ.cityClothesTex(rec, ch) || {}).parts : null, N = PP && (PP.tied ? PP.tied : PP.neck);
    const tied = none ? null : cut === "waist" ? (c.tie === 1 ? "tieshort@" + hex6(c.accent) : c.tie === 2 ? "bow@" + hex6(c.accent) : null) : N && N.tie != null ? (N.vest ? "tieshort@" : "tie@") + hex6(N.tie) : N && N.bow != null ? "bow@" + hex6(N.bow) : null;
    if (tied && (neck || suit)) list.push(tied);
    if (PP && PP.neck && PP.neck.pin && neck) list.push(PP.neck.pin === "flag" ? "flagpin" : "lapelpin@" + (PP.neck.pin === "detail" ? "c0262e" : "d4b25a"));
    if (PP && PP.straps != null) list.push((PP.wide ? "veststraps@" : "dressstraps@") + hex6(PP.straps));
    const hasNeck = !!(neck && own != null) || !!c.jkt;
    if (suit && neck || cut === "suit" || cut === "blazer" && c.collar != null || cut === "suit2" || rec.id === "tuxedo" || dress || rec.id === "comp" && c.blazer >= 0) list.unshift("dresscollar@" + hex6((cut === "suit" || cut === "blazer" || cut === "suit2") && c.collar != null ? c.collar : N && N.shirt != null ? N.shirt : 0xecebe6));      // (the shirt's own collar, inside the jacket's)
    // (a shirt that is tucked in shows the belt it is tucked behind; a duty belt is its own)
    if (!none && !rec.duty && !worn && /^(shirt|check|braces|polo|western)$/.test(cut || "") && !(c.skirt)) list.push("belt");
    /* A SHIRT WORN OUT IS ONE SHIRT (character.js humanShirtHem): how far under the belt it hangs,
       in metres. It was a tucked one with a skirt of its own colour tied on under it. */
    const parts = worn ? worn.split("+") : [], loose = parts.indexOf("longhem") >= 0 ? 0.125 : parts.indexOf("hem") >= 0 ? 0.100 : !worn && /^(hoody|tee|knit|cardi|tunic|jersey)$/.test(cut || "") && !c.skirtc && !c.skirt && !rec.duty && !none ? (cut === "hoody" ? 0.090 : 0.105) : rec.id === "street" || rec.id === "comp" && PP && PP.sleeves ? 0.105 : PP && PP.out && !rec.duty && !/toolbelt|dockbelt/.test(worn || "") && !c.skirtc && !c.skirt ? 0.090 : 0;
    const rest = parts.filter((k) => k !== "hem" && k !== "longhem" && k !== "tails" && k !== "checktails"); if (rest.length) list.push(rest.join("+"));
    const rolled = !none && !c.short && (cut === "waist" ? c.rolled : /^(braces)$/.test(cut || ""));
    // (a dress shirt shows a finger's breadth of itself at the wrist)
    const slvHex = rec.id === "chore" ? c.collar : cut === "suit" || suit ? (style?.shirt ?? 0xeceae4) : cut === "waist" ? (c.collar != null ? c.collar : 0xf2f0e8) : cut === "frock" ? (c.collar != null ? c.collar : c.torso) : rec.id === "comp" ? own : c.arms != null && cut !== "varsity" ? c.arms : c.torso;
    // (how his trousers hang, wornkit legs)
    const as = PP && PP.hem ? "hose" : c.legg || c.tights || rec.id === "jockey" ? "close" : c.denim || c.cargo ? undefined : suit || PP && PP.neck && PP.neck.tie != null || /^(suit|suit2|blazer|waist|frock)$/.test(cut || "") || /^(tuxedo|police|precinct|sheriff|security|corrections|warden|detective|usmarshal|detail|official_suit|service_dress|exec_suit|exec_navy|president_suit|staff_grey|staff_black|office|teller|pilot|cabincrew|driver|busdriver|valet|waiter|bartender|mailman|ranger|mariner|doctor|designer|work|collector|henchman)$/.test(rec.id) ? "suit" : undefined;
// (the sleeve's own cut; short, or rolled, where he shows his arms)
    let sew = c.jkt ? (c.jkt === "denim" ? "jcuff" : "hide") : rec.id === "comp" ? (c.blazer >= 0 ? "coat" : c.bomber >= 0 ? "rib" : PP && PP.neck && (PP.neck.collar || PP.neck.tie != null || PP.neck.bow != null) ? "cuff" : "hem") : suit || dress ? "coat" : cut ? CBZ.wornKit && CBZ.wornKit.FINISH[cut] || "hem" : END_ID[rec.id] || "hem"; if (rolled) sew = "roll"; else if (BARE_KID.test(rec.id)) sew = "none";
    // (the shirt under it: a suit's, a dinner jacket's, a blazer's; a coat over a jumper shows none)
    const under = sew === "coat" && (suit || dress || cut === "suit" || rec.id === "tuxedo" || rec.id === "waiter" || rec.id === "comp" || (cut === "suit2" || cut === "blazer") && c.collar != null) ? (cut === "suit" || cut === "suit2" || cut === "blazer" ? (c.collar != null ? c.collar : style?.shirt ?? 0xeceae4) : suit ? (style?.shirt ?? (N && N.shirt != null ? N.shirt : 0xeceae4)) : N && N.shirt != null ? N.shirt : 0xeceae4) : null;
    const lh = c.legs != null ? c.legs : 0x4a4a42, foot = as === "hose" || /^(school|schoolgirl|onesie)$/.test(rec.id) || BARE_KID.test(rec.id) ? "none" : as === "suit" ? "press" : JOGS.test(rec.id) || cut === "track" ? "rib" : c.denim || !as && rec.tier !== "work" && denim(lh) ? "jean" : "hem";
    F = { as, foot, worn: list.length ? list.join("+") : undefined, hex: list.length === 1 && list[0] === neck ? own : hexW, neck: hasNeck, loose, cuffs: [[sew, sew === "roll" ? (slvHex != null ? dimHex(slvHex, 0.92) : 0x808080) : under]] };
    by.set(key, F); return F;
  }
  // how far below the waist his shirt hangs, in metres (0: tucked in)
  function shirtHem(ch, fix) { if (CBZ.humanShirtHem) CBZ.humanShirtHem(ch, fix && fix.loose && !ch.child && ch.group && ch.group.userData.humanScale ? fix.loose / ch.group.userData.humanScale : 0); }
  // hangs on him what fixOf says his clothes have: how long the shirt, the collar, tie and coat over it, the cuffs, the cut of the legs
  function sewOn(ch, fix, rec, c, pp) {
    const s = ch.skinSlots;
    if (ch.profile && ch.profile.child && fix && rec && rec.id === "street") fix = Object.assign({}, fix, { worn: undefined, neck: false });      // (a child's T-shirt keeps its own band)
    shirtHem(ch, fix);
    if (CBZ.wornKit) CBZ.wornKit.wear(ch, fix ? fix.worn : rec && rec.worn, fix ? fix.hex : rec ? rec.wornHex : undefined);
    if (CBZ.wornKit && CBZ.wornKit.cuffs) { CBZ.wornKit.legs(ch, rec && rec.leg, !!c.shorts, fix && fix.as, fix && fix.foot); CBZ.wornKit.cuffs(ch, fix && fix.cuffs); }
    if (CBZ.chaps && (ch._chaps || rec && rec.chaps)) CBZ.chaps.wear(ch, rec && rec.chaps);
    // (a round neck is a ring of ribbing on the shoulders, not a stand-up collar with a ring on it)
    // (_bareNeck, clothes.js: hidden on purpose. The sweep that mends holes in clothes took a hidden band for one, and
    // put everybody in a round neck into a plain jumper)
    if (s.collar) { const crew = !!(fix && fix.neck); if (crew) { ch._bareNeck = true; for (const m of s.collar) if (m) m.visible = false; } else if (ch._crewHid && !(pp && pp.bareNeck)) { ch._bareNeck = false; for (const m of s.collar) if (m) m.visible = true; } ch._crewHid = crew; }
  }
  function recolorRig(ch, c, rec, opts) {
    if (!ch || !ch.skinSlots || !c) return false;
    if (rec && ch.profile && ch.profile.child && grownOnly(rec)) { rec = CAT.kidhoodie || CAT.hoodie || null; if (rec) c = rec.colors; }
    // Old network/save records may still supply the coat variant. Canonicalise
    // before deriving meshes, paint and what the next client receives.
    if (rec && rec.uniform === "detail") {
      if (rec.worn) { rec = pinDetail(); c = rec.colors; }
      if (ch._skirtMesh) ch._skirtMesh.visible = false;
    }
    if (ch.skinSlots.arms?.[1]?.material?.userData?.sleeveFlag) CBZ.combatKit?.sleeveFlag?.(ch, null);
    ch._wears = rec || null; ch._wearsIn = c;                 // (what he has on: net/networld.js dresses him the same on another player's machine)
    ch._dressN = (ch._dressN | 0) + 1;                      // (whoever is dressing him by pieces sees that somebody else has: peds.js THE TAILOR)
    const s = ch.skinSlots;
    // THE RIGHT SHOES FOR THE JOB (entities/footwear.js): boots on officers,
    // slip-ons on inmates, oxfords on suits. Same slot mesh, so the paint
    // below lands on the new shoe.
    if (CBZ.footwear) CBZ.footwear.restyle(ch, rec || null, c);
    // COMPOSITE (business fits): a composed blazer + collared shirt + tie layered
    // on the PLAIN base. cityApplyComposite is idempotent (strips any painted
    // look, flat-tints the base, then layers), so a re-dress never accumulates.
    if (rec && rec.composite && CBZ.cityApplyComposite) {
      CBZ.cityApplyComposite(ch, rec.composite, ch._fw ? { style: ch._fw.style, hex: c.shoes } : null);
      if (rec.western) paint(s.shoes, c.shoes); if (CBZ.chaps && ch._chaps) CBZ.chaps.wear(ch, null);
      if (CBZ.humanDressed) CBZ.humanDressed(ch);
      sheen(s.shoes, !!c.gloss);
      // a composite is never a gang fit → make sure no stale bandana lingers
      if (ch._bandana && CBZ.cityAttachBandana) CBZ.cityAttachBandana(ch, null);
      detailKit(ch, null); CBZ.eyewear?.specs?.(ch, rec);
      if (CBZ.dutyKit) CBZ.dutyKit.wear(ch, null);
      // (what he put together in his closet has a collar, a tie and lapels like anybody's: a President's own suit was the only one without)
      sewOn(ch, fixOf(ch._compRec, ch), null, {}, null);
      if (CBZ.combatKit && ch._combatKit) CBZ.combatKit.strip(ch);
      if (CBZ.charGloves) CBZ.charGloves(ch, null);
      if (CBZ.tattoo) CBZ.tattoo.refresh(ch);
      return true;
    }
    // A direct catalog role must also remove any tie/collar/blazer meshes left
    // by a previous composed business fit. This matters for live recasting and
    // keeps the visual census from photographing yesterday's job on today's.
    if (rec && CBZ.cityClearComposite) CBZ.cityClearComposite(ch);
    const pp = CBZ.cityApplyClothes ? CBZ.cityApplyClothes(ch, rec || null, opts) : null;
    // The PELVIS goes with the legs — it is the top of the trousers, not a
    // separate garment. character.js gives it its own recolor slot and nothing
    // in the game had ever painted it, so it kept whatever colour the rig was
    // BUILT with: the prison orange on the player, the cast colour on an NPC.
    // That is the coloured band people were seeing between shirt and trousers.
    // Painted unconditionally (outside the `pp.legs` guard) because even a
    // painted-texture trouser has a solid pelvis block under it.
    paint(s.pelvis, c.legs);
    if (!pp || !pp.legs) { paint(s.legs, c.legs); paint(s.legsLower, c.legs); }
    if (!pp || !pp.torso) paint(s.torso, c.torso);
    // ARMS. A painter that declares `sleeves` (a tee, a sleeveless dress) has
    // already hung the rig's own flat sleeve + skin (clothes.js flatSleeves).
    // Otherwise the flat sleeve is c.arms and the FOREARM c.forearms when set —
    // a short-sleeved civilian keeps his bare forearm through a re-dress
    // (plainRedress passes it) instead of every re-dress lengthening the tee.
    if (!pp || (!pp.arms && !pp.sleeves)) {
      const ah = c.arms != null ? c.arms : c.torso;
      paint(s.arms, ah); paint(s.armsLower, c.forearms != null ? c.forearms : ah);
    }
    // THE YOKE IS NOT A SECOND COLLAR. character.js's collar box is the
    // SHOULDER YOKE — the top of the torso column, a flat slab that no painted
    // garment ever reaches (applyClothes dresses torso/arms/legs/jacket and
    // never this). Every other slot above respects `pp`: a part the canvas
    // painted is left alone. This line did not, so a PAINTED uniform got a
    // contrasting flat band stamped around its neck on top of the collar the
    // painter had already drawn — `security`'s is 0xe8e8e8 on a 0x1c1f26 shirt,
    // which is the owner's "WHITE NECK ROLL … it disrupts outfits", and the
    // same fault the tuxedo's own comment above calls "the priest look".
    // charpanel.js already hides this box on the PORTRAIT for exactly this
    // reason ("on a plain tee it reads as a rigid white ring around the neck");
    // this is the world-side half of that judgement, and it makes the two agree.
    // Under a painted garment the yoke therefore wears the GARMENT's own cloth
    // colour and disappears into it; a flat (unpainted) fit keeps its accent,
    // which is the only place a collar band was ever the design.
    // One-line revert: CBZ.CONFIG.CITY_YOKE_GARMENT = false.
    //
    // TWO THINGS CHANGED HERE, and both are the same owner bug ("the collar of
    // the player shirt is blue and geometric, not painted like the rest of the
    // shirt"):
    //  (a) c.torso is the CATALOG RECORD's colour, and for a painted garment
    //      that is not necessarily the colour the garment is painted. CAT.suit
    //      says navy 0x1c2030 while clothes.js paints from SUIT_STYLES[n].body,
    //      so EVERY suit — Tan, Powder-Blue, All-White — wore a navy slab. Ask
    //      the garment what it painted (CBZ.cityPaintedBodyHex reads the atlas
    //      itself, so a 23rd suit style is right without being told), and fall
    //      back to c.torso exactly as before when it cannot answer.
    //  (b) when clothes.js DRESSES the yoke (its CLOTH_YOKE_PAINT canvas gives
    //      the slab a collar stand, a neckline and lapels), pp.collar is set and
    //      we must not tint it at all — a colour on a textured Lambert
    //      multiplies the map and would darken the paint.
    const yokeGarment = !CBZ.CONFIG || CBZ.CONFIG.CITY_YOKE_GARMENT !== false;
    if (!pp || !pp.collar) {
      let yokeHex = (c.collar != null ? c.collar : c.torso);
      if (yokeGarment && pp && pp.torso) {
        const painted = CBZ.cityPaintedBodyHex ? CBZ.cityPaintedBodyHex(rec, ch) : null;
        if (painted != null) yokeHex = painted;
        else if (c.torso != null) yokeHex = c.torso;
      }
      paint(s.collar, yokeHex);
    }
    if (CBZ.humanDressed) CBZ.humanDressed(ch);               // (arms, legs and chest: bare or in cloth, entities/character.js)
    paint(s.shoes, c.shoes != null ? c.shoes : 0x2b2b2b);
    sheen(s.shoes, !!c.gloss);
    if (CBZ.footwear && CBZ.footwear.eachFoot) CBZ.footwear.eachFoot(ch);      // (one boot, and something else)
    // GANG colors = a SOLID shirt (painted above by the flat path) + a small
    // BANDANA mesh in the crew's bold FLAG color (the torso color, not the dark
    // accent). clothes.js owns the mesh; any non-gang fit clears a stale bandana
    // so a corpse-swap / re-dress can't leave one on the wrong body.
    if (CBZ.cityAttachBandana) {
      if (rec && rec.gang && rec.rag !== false) CBZ.cityAttachBandana(ch, typeof rec.rag === "number" ? rec.rag : c.torso != null ? c.torso : 0xb079ea);
      else if (ch._bandana) CBZ.cityAttachBandana(ch, null);
    }
    // the protective detail's sunglasses + earpiece; any other fit strips them
    detailKit(ch, rec && rec.kit); CBZ.eyewear?.specs?.(ch, rec);
    if (CBZ.charGloves) CBZ.charGloves(ch, c.gloves);
    // Role headwear is still the rig's existing cap slot: cheap silhouette,
    // no parallel prop system. Every following outfit explicitly clears it.
    // Fit a rifleman's hair to his issued helmet once. The fallback cap
    // stays underneath it and becomes active when the helmet comes off.
    const underHelmet = rec?.kit === "rifleman" && ch !== CBZ.playerChar && CBZ.combatKit;
    if (rec) {
      if (!underHelmet) roleHat(ch, rec);
      paint(s.badge, null, !!(rec.cop || rec.badge));
    }
    // THE DUTY KIT (entities/dutykit.js): rec.duty names it. Belt, holster,
    // radio, torch, cuff case, epaulettes and the metal badge ride the uniform
    // as ONE mesh, and any other fit (or none) takes them off.
    if (CBZ.dutyKit) CBZ.dutyKit.wear(ch, rec || null);
    // WHAT HANGS OVER IT (entities/wornkit.js): rec.worn names it, a coat's
    // skirts, a blanket, a sack; any other fit takes it off.
    const fix = fixOf(rec, ch);
    sewOn(ch, fix, rec, c, pp);
    // THE LIFE BEHIND THE CLOTHES: a record that says what it did to the body
    // (rec.groom) is that person, not only his coat. Your own face stays yours,
    // and so does a dead man's who is left in somebody else's clothes: a body
    // that BECOMES somebody else is put right by redressPed.
    if (rec && rec.groom && CBZ.charGroom && ch !== CBZ.playerChar) CBZ.charGroom(ch, rec.groom);
    // ..and it is on his face when nothing is going on: a crew, a killer and a militant look at you from under
    // their brows, who sleeps in a doorway looks tired. Everybody rested in the same kindly half smile (systems/facial.js).
    if (ch.faceRest && ch !== CBZ.playerChar) { const g = rec && rec.groom; ch.faceRest.mood = !rec ? undefined : g && (g.life === 2 || g.life === 3 || g.life === 6) ? "worn" : g && g.life === 5 || rec.id === "militant" || rec.id === "swat" || rec.hard || String(rec.id).indexOf("gang:") === 0 ? "hard" : undefined; }
    // THE COMBAT KIT (entities/combatkit.js): rec.kit names a soldier's loadout
    // (plate carrier, helmet, eye pro, gloves, knee pads, boots, the nation's
    // camouflage) and it IS armour (systems/armour.js); any other fit strips it.
    // The player's own armour is city/armor.js's vest, so his body never wears
    // a second one.
    if (CBZ.combatKit) {
      if (rec && typeof rec.kit === "string" && ch !== CBZ.playerChar) {
        const kit = { loadout: rec.kit, nation: rec.nation || "republic", seed: ch.group ? ch.group.id : 0 };
        if (underHelmet && opts?.issue) opts.issue.kit = kit;
        else CBZ.combatKit.wear(ch, kit);
      } else {
        if (ch._combatKit) CBZ.combatKit.strip(ch);
        if (rec && (rec.id === "soldier" || rec.uniform === "general")) {
          const posting = ch === CBZ.playerChar && !rec._claimOrg && CBZ.factions?.militaryCountry?.();
          CBZ.combatKit.sleeveFlag?.(ch, posting || rec.nation || "republic");
        }
      }
    }
    if (underHelmet && !opts?.issue) roleHat(ch, rec);
    // (a badge or an office is no place for a number on the throat; a hard life has its own ink)
    if (CBZ.tattoo && CBZ.tattoo.assign && ch !== CBZ.playerChar) {
      const ink = rec && rec.ink !== undefined ? rec.ink : rec && (rec.cop || rec.tier === "law" || rec.uniform || rec.tier === "work" && !rec.trade) && rec.id !== "militant" ? "" : undefined;
      if (ink !== undefined) { if (ch._inkBy !== ink) { ch._inkBy = ink; CBZ.tattoo.assign(ch, ink); } } else if (ch._inkBy !== undefined) { ch._inkBy = undefined; CBZ.tattoo.assign(ch, null, null, true); }
    }
    // INK (entities/tattoo.js): whatever this fit left bare skin — a tee's
    // forearms, a tank's arms, the hands, the throat — wears the body's own
    // tattoos; whatever it covered has just been painted cloth
    if (CBZ.tattoo) CBZ.tattoo.refresh(ch);
    // Role watch follows the outfit immediately (including boot-spawned guards)
    if (CBZ.wristwatch && CBZ.wristwatch.restyle && rec) CBZ.wristwatch.restyle(ch, rec);
    ch._fitOn = { colors: c, rec: rec || null };                 // (what he has on: a repair puts THIS back)
    return true;
  }
  CBZ.cityRecolorRig = recolorRig;

  /* ---- ROLE HEADWEAR: every record that wears a hat names its KIND (rec.hat,
     entities/headwear.js draws it): a patrol cop the peaked police cap, a
     deputy the campaign hat with a star, construction a hard hat, a soldier
     the patrol cap, a pilot or skipper the captain's cap. The hat is fitted
     on the real head and the hair stays, compressed under the crown. A
     record without a hat takes the role hat off (a helmet from armor.js is
     a separate owner and outranks it). Colour: the record's capColor, else
     the colour the rig was built with (police.js builds its own navy). */
  function roleHat(ch, rec) {
    const s = ch && ch.skinSlots;
    if (!s) return;
    const want = !!(rec && (rec.cop || rec.cap));
    const HW = CBZ.headwear;
    if (!HW) {                                    // a page without headwear.js: the old slot toggle
      paint(s.cap, rec && rec.capColor != null ? rec.capColor : null, want);
      return;
    }
    if (!want) { HW.wear(ch, null, { owner: "outfit" }); return; }
    const cur = ch._hw && ch._hw.layers && ch._hw.layers.outfit;
    const kind = rec.hat || HW.kindFor((rec.id || "") + " " + (rec.who || "")) || "peaked:police";
    HW.wear(ch, kind, { owner: "outfit", color: rec.capColor != null ? rec.capColor : (cur ? cur.color : undefined),
      accent: rec.capAccent, metal: /police|corrections/.test(kind) ? "silver" : undefined });
  }
  CBZ.cityRoleHat = roleHat;
  /* THE SAME DRESSING WITH PAUSES (for bodies made in a menu): the shoes, the hat, the
     cloth and the hair are cut one after the other and kept, and then he is dressed in
     them as anybody is. */
  function* begunAgain(ch, fn) {
    let n = 0;                                          // (_dressN: it is still the same dressing)
    yield* CBZ.charParts(function () { n = ch._dressN; fn(); }, function () { ch._dressN = n; });
  }
  CBZ.cityDressSteps = function* (ch, c, rec, issue) {
    const HW = CBZ.headwear;
    if (CBZ.footwear) CBZ.footwear.restyle(ch, rec || null, c);
    yield;
    if (rec && (rec.cop || rec.cap) && HW && HW.steps) { yield* HW.steps(ch, rec.hat || HW.kindFor((rec.id || "") + " " + (rec.who || "")) || "peaked:police"); yield; }
    if (rec && !rec.composite && CBZ.cityApplyClothes) { if (CBZ.cityClothesTex) { CBZ.cityClothesTex(rec, ch); yield; } yield* begunAgain(ch, function () { CBZ.cityApplyClothes(ch, rec); }); yield; }
    if (rec && rec.groom && CBZ.charGroom) { yield* CBZ.charParts(function () { CBZ.charGroom(ch, rec.groom); }, function () { ch._groomed = null; }); yield; }
    yield* begunAgain(ch, function () { CBZ.cityRecolorRig(ch, c, rec, issue ? { issue } : undefined); });
    // A hidden soldier can wait for each part of his real kit. Fit it once
    // after the last retry, restoring the reserve cap below the helmet.
    if (issue?.kit) {
      issue.version = ch._dressN;
      yield;
      yield* CBZ.combatKit.wearSteps(ch, issue.kit);
      yield;
      if (ch._dressN === issue.version) roleHat(ch, rec);
    }
  };
  /* THE HATS OF WORK, made behind the loading card (config.js CBZ.beforePlay): those who
     are out when you arrive have theirs, but the first man to put on his hard hat, or
     the first patrol to turn up in helmets, had it cut and fitted while you looked
     (27 ms in one step, phone profile). One already made costs nothing here. */
  // Civilian hats are already cut in pieces before their wearers are
  // revealed. Only warm the immediate work and response uniforms here.
  if (CBZ.beforePlay) [["hardhat", "m"], ["peaked", "m", "police"], ["peaked", "f", "police"], ["ballistic", "m"], ["milcap", "m"]].forEach(function (h) {
    for (const far of [1, 0]) CBZ.beforePlay(function () { if (CBZ.headwear && CBZ.economyMode && CBZ.economyMode()) CBZ.headwear.geometry(h[0], h[1], h[2] || "", far); });
  });

  /* ..AND EVERY OTHER HAT, a few milliseconds a frame once he is in the street: who it falls to first (a squad
     that turns out in helmets, a beanie at nightfall) had it cut in that very step. With them the faces of the
     middle distance. All of it is a few megabytes, made once. (A phone cuts those it meets most.) */
  const HATS_AHEAD = [["ballistic", "swat"], ["ballistic"], ["beanie"], ["peaked", "police"], ["hood"], ["ballcap"], ["milcap"], ["hardhat"], ["balaclava"], ["peaked", "chauffeur"], ["peaked", "captain"],
    ["b6b47"], ["pasgt"], ["riot"], ["shemagh"], ["shemagh", "veil"], ["ballcap", "trucker"], ["ballcap", "back"], ["ballcap", "snap"], ["bandana"], ["bandana", "mask"], ["headband"], ["flatcap"], ["beret"],
    ["beanie", "fisher"], ["beanie", "slip"], ["beanie", "bobble"], ["hood", "mask"], ["trilby"], ["fedora"], ["cowboy", "cattleman"], ["cowboy", "lady"], ["cowboy", "tele"], ["sun"], ["kerchief"], ["bucket"], ["hardhat", "lamp"], ["durag"], ["trapper"], ["tophat"]];
  let aheadOf = false;
  const aheadSteps = function* () {
    const HU = CBZ.human, HW = CBZ.headwear;
    // the heads a street is full of (a near face is one man's own, and made for him)
    if (HU && HU.geometry && CBZ.faces) for (const tier of [1, 2]) for (const form of ["m", "f", "t"]) for (const heritage of CBZ.faces.HER) { HU.geometry.head(CBZ.faces.idOf({ form, heritage, seed: 61 }), 0, tier, 0, 0); yield; }
    if (HW && HW.ahead) yield* HW.ahead(CBZ.deviceClass === "phone" ? HATS_AHEAD.slice(0, 10) : HATS_AHEAD);
  };
  CBZ.cityHatsAhead = aheadSteps;
  if (CBZ.onUpdate) CBZ.onUpdate(34.86, function () {
    if (aheadOf || CBZ.cardUp || !CBZ.inPieces || !(CBZ.economyMode && CBZ.economyMode())) return;
    aheadOf = true; CBZ.inPieces(aheadSteps(), { name: "hats ahead", later: 2 });
  });

  /* A DRESS REHEARSAL. Bodies, coats, hats and cuts of hair are cut once and then shared,
     and the first eighty people of a city used to pay for nearly all of them: 2.4 s of
     making people cold, 0.5 after sixty others had been dressed (own test, 2026-12-22).
     While he reads the menu (systems/state.js) such sixty are dressed, near and far, and
     sent home: what the streets are full of first (peds.js castForDistrict, vagrantSteps
     and the gangs say who). They stand nowhere, nobody counts them, and no dice of the
     world's are thrown. On a phone what nobody wears goes again (character.js geoForget). */
  const REHEARSE = [["vagrant", "panhandling", 9], ["resident", "", 14], ["resident", "cab driver", 1], ["resident", "street vendor", 2], ["resident", "courier", 1],
    ["resident", "line cook", 1], ["resident", "security guard", 2], ["resident", "mechanic", 1], ["resident", "retail worker", 1], ["resident", "delivery driver", 1],
    ["dealer", "", 2], ["hustler", "", 3], ["tweaker", "", 1], ["tourist", "tourist", 2], ["laborer", "construction worker", 2], ["laborer", "dock worker", 1],
    ["professional", "office worker", 3], ["professional", "nurse", 1], ["professional", "doctor", 1], ["merchant", "bartender", 1], ["tycoon", "", 2]];
  CBZ.cityDressRehearsal = function* () {
    const MC = CBZ.makeCharacter; if (!MC) return;
    let s = 40503; const r = function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    const cast = []; for (const q of REHEARSE) for (let k = 0; k < q[2]; k++) cast.push({ archetype: q[0], job: q[1] || undefined, at: k / q[2] });
    // (every crew's men and the man they answer to; the law)
    const gangs = (CBZ.CITY && CBZ.CITY.gangs) || [];
    for (let k = 0; k < gangs.length; k++) for (let i = 0; i < 3; i++) cast.push({ archetype: i ? "gangster" : "boss", job: i ? "gang soldier" : "gang boss", gang: gangs[k].id, at: 0.2 + i / 4 + k * 0.01 });
    for (let i = 0; i < 2; i++) cast.push({ archetype: "professional", job: "police officer", cop: true, at: 0.3 + i / 3 });
    cast.sort(function (a, b) { return a.at - b.at; });                 // (one of each first: he may press PLAY)
    for (const c of cast) {
      yield;
      try {
        const sex = r() < 0.48 ? "f" : "m", who = CBZ.townLook ? CBZ.townLook(r(), r()) : { skin: 0xba8b6f, hair: 0x2a2018 }, skin = who.skin, hair = who.hair, shirt = (r() * 0xffffff) | 0, seed = (r() * 1e9) | 0;
        const ch = MC({ legs: 0x2a3446, torso: shirt, collar: shirt, arms: shirt, skin: skin, hair: hair, shoes: 0x2b2b2b, shortSleeve: r() < 0.45, build: sex, longHair: sex === "f" && r() < 0.6,
          hairStyle: hairStyleFor({ seed: seed, sex: sex, band: "adult", job: c.job, archetype: c.archetype }) });
        yield;
        const fit = CBZ.cityOutfitFor({ archetype: c.archetype, job: c.job, gang: c.gang, cop: c.cop, rng: r, seed: seed, sex: sex, band: "adult" });
        if (fit && fit.colors) yield* CBZ.cityDressSteps(ch, fit.colors, fit);
        yield;
        if (c.cop && CBZ.cityArmorDressPed) { const p = { char: ch, group: ch.group, pos: ch.group.position }; CBZ.cityArmorDressPed(p, ["softVest"]); CBZ.cityArmorDressPed(p, []); yield; }
        if (ch.setHandLod) ch.setHandLod(2);
      } catch (e) { console.error("[rehearsal] " + c.archetype, e); }
    }
  };

  // ---- THE DETAIL KIT: wraparound shades + a coiled earpiece -------------
  //      THE SHADES are entities/eyewear.js's "agent" pair (CBZ.eyewear): a
  //      half-rim wraparound FITTED to this body's head (front on the nose,
  //      temples 2-3 mm off the skin, bent down behind the ear). They used to
  //      be bars typed here against one measured head, standing 7 cm off it.
  //      THE EARPIECE stays one merged, vertex-coloured mesh per lead length
  //      on ONE shared material: a bud in the left ear and its lead running
  //      behind the jaw down into the collar band. Built in the FACE frame (the
  //      neck pivot; character.js scales the face by headSize/0.60).
  const KIT_COL = { bud: 0xdcd8cf, lead: 0xcfcac0 };
  const _kitGeo = {};
  let _kitMat = null;
  function kitMat() {
    if (!_kitMat) { _kitMat = new THREE.MeshLambertMaterial({ vertexColors: true }); _kitMat._shared = true; }
    return _kitMat;
  }
  function kitPiece(list, g, hex) {                 // non-indexed + a colour per vertex
    const n = g.index ? g.toNonIndexed() : g;
    if (n !== g) g.dispose();
    n.computeVertexNormals();
    const c = new THREE.Color(hex), cnt = n.attributes.position.count, col = new Float32Array(cnt * 3);
    for (let i = 0; i < cnt; i++) { col[i * 3] = c.r; col[i * 3 + 1] = c.g; col[i * 3 + 2] = c.b; }
    list.push({ p: n.attributes.position.array, n: n.attributes.normal.array, c: col });
    n.dispose();
  }
  // a thin bar from a to b (a box whose long axis is the segment)
  function kitBar(list, a, b, w, h, hex) {
    const A = new THREE.Vector3().fromArray(a), B = new THREE.Vector3().fromArray(b);
    const len = A.distanceTo(B), g = new THREE.BoxGeometry(w, h, len);
    const m = new THREE.Matrix4().lookAt(A, B, new THREE.Vector3(0, 1, 0));
    m.setPosition(A.clone().add(B).multiplyScalar(0.5));
    g.applyMatrix4(m);
    kitPiece(list, g, hex);
  }
  // ear: where the left ear of THIS head is (character.js earSpot; a head's
  // side is not where the old box's was), x0 the skull there, yc / zc its middle
  function kitGeometry(mask, lead, ear) {
    const E = ear || { x0: 0.290, yc: 0.305, zc: -0.035 };
    const key = mask + "|" + (lead ? lead.top.toFixed(2) : "-") + "|" + E.x0.toFixed(2) + "|" + E.yc.toFixed(2);
    let g = _kitGeo[key];
    if (g) return g;
    const list = [];
    if (mask & 2) {
      const bud = new THREE.SphereGeometry(0.024, 6, 4);
      bud.translate(E.x0 + 0.034, E.yc, E.zc + 0.012);
      kitPiece(list, bud, KIT_COL.bud);
      if (lead) kitBar(list, [E.x0 + 0.036, E.yc - 0.02, E.zc - 0.012], [0.215, lead.top + 0.045, -0.1], 0.014, 0.014, KIT_COL.lead);   // behind the jaw, down to the collar (it ends just over the band: an aimed or turned head swings it, and a lead through the collar is a lead through the neck)
    }
    let n = 0; for (const q of list) n += q.p.length;
    const P = new Float32Array(n), N = new Float32Array(n), C = new Float32Array(n);
    let o = 0; for (const q of list) { P.set(q.p, o); N.set(q.n, o); C.set(q.c, o); o += q.p.length; }
    g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(P, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(N, 3));
    g.setAttribute("color", new THREE.BufferAttribute(C, 3));
    g.computeBoundingSphere();
    g._shared = true;
    return (_kitGeo[key] = g);
  }
  /* THE LEAD STOPS AT THE COLLAR (tools/overlap-audit.mjs: it once ran 0.36
     down from the bud, 7.6 cm into the chest; ending inside the band it still
     cut the band 5 mm when aiming). It rides the NECK, so it ends just over
     the collar band's real top at the side of the neck (character.js: the band
     stands 0.038 vs over the neck ring), in the face frame, on THIS rig. */
  function kitEar(ch) {
    const H = CBZ.human, F = H && H.headForms && (H.headForms[ch.headForm] || H.headForms.m);
    return F && H.earSpot ? H.earSpot(F) : null;
  }
  function earLead(ch, k) {
    const col = ch.skinSlots && ch.skinSlots.collar && ch.skinSlots.collar[0];
    const S = ch.torsoShape;
    if (!col || !S || !ch.neck || col.parent !== ch.neck.parent) return null;
    // (a body length into the NECK's frame: over the head's size and over the
    // scale the head is drawn at — character.js HEAD_DRAW rides the neck pivot)
    const top = (col.position.y + 0.038 * (S.vs || 1) - ch.neck.position.y) / (k * (ch.neck.scale.y || 1));
    return isFinite(top) ? { top: top } : null;
  }
  function kitMask(kit) { return kit ? ((kit.shades ? 1 : 0) | (kit.earpiece ? 2 : 0)) : 0; }
  function detailKit(ch, kit) {
    if (!ch) return;
    const want = kitMask(kit);
    // the shades: one fitted pair, kept while the fit keeps them
    const sh = ch._detailShades, style = typeof kit?.shades === "string" ? kit.shades : "agent";
    if (!(want & 1) || !ch.neck) {
      if (sh) {
        if (sh.parent) sh.parent.remove(sh);
        ch._detailShades = null;
        CBZ.eyewear?.sync?.(ch);
      }
    } else if (!sh || sh.parent !== ch.neck || sh.userData.eyewear !== style) {
      if (sh && sh.parent) sh.parent.remove(sh);
      const m = CBZ.eyewear ? CBZ.eyewear.make(ch, style) : null;
      if (m) ch.neck.add(m);
      ch._detailShades = m;
      CBZ.eyewear?.sync?.(ch);
    }
    // the earpiece
    const ear = want & 2;
    const cur = ch._detailKit;
    if (cur && cur.userData.mask === ear) return;
    if (cur) { if (cur.parent) cur.parent.remove(cur); ch._detailKit = null; }
    const neck = ch.neck;
    if (!ear || !neck || typeof THREE === "undefined") return;
    const k = ((ch.profile && ch.profile.headSize) || 0.6) / 0.6;
    const m = new THREE.Mesh(kitGeometry(ear, earLead(ch, k), kitEar(ch)), kitMat());
    m.name = "detail-kit";
    m.userData.mask = ear;
    m.userData.clothingPart = "detail-kit";
    m.scale.setScalar(k);
    m.castShadow = false; m.receiveShadow = false;
    neck.add(m);
    ch._detailKit = m;
  }

  CBZ.cityDetailKit = detailKit;
  // ---- EVERY RE-DRESS GOES THROUGH THE EXPORTED NAME ----------------------
  // city/armor.js lazily WRAPS CBZ.cityRecolorRig so that mounted armour is
  // re-solved against whatever the body is wearing NOW — its own comment names
  // "spawn paint, the cop sweep, crowd promotion redress, the player's
  // applyPlayer, corpse swaps" as the consumers that reach it. Three of those
  // called the LOCAL closure instead of the exported name, so the wrap never
  // fired for them and an armoured officer kept a vest fitted to a bare torso.
  // One hop, no recursion (the wrap calls this same function and refitRig never
  // dresses anything), and degrade-safe: no wrap loaded → the local function.
  function dressRig(ch, colors, rec, opts) {
    const f = CBZ.cityRecolorRig;
    return (typeof f === "function" ? f : recolorRig)(ch, colors, rec, opts);
  }

  // ============================================================
  //  CBZ.cityPaintSlot(meshes, color, visible) — THE ONLY SAFE WAY TO TINT
  //  A BODY.
  //
  //  WHY THIS IS EXPORTED, and why it is not optional:
  //  CBZ.cmat() is a GLOBAL material cache keyed on colour, and every material
  //  it hands out is flagged _shared — one object reused by every mesh in the
  //  world that asked for that colour. character.js builds a rig's HANDS (and
  //  shoes, and forearm caps) through cmat, but builds the HEAD through mat(),
  //  which allocates a private material.
  //
  //  So a painter that calls `m.material.color.setHex(h)` with no clone-on-
  //  write does not recolour one actor. It reaches into the shared pool and
  //  repaints that colour EVERYWHERE — on strangers across the map, on the
  //  hands of people who have nothing to do with the fit being applied. Their
  //  heads keep their own private material and do not follow.
  //
  //  That is the bug the owner reported as "HANDS AND FACES ARE DIFFERENT
  //  COLORS AND RACES". It is not a casting bug and there is nothing wrong
  //  with the skin-tone tables: it is one missing clone, copied into four
  //  files. This is that one line, given a name so the fifth copy is never
  //  written.
  //
  //  Adoption is a straight swap for the local `paint` closure every dresser
  //  had already written, and it is degrade-safe:
  //      const paint = CBZ.cityPaintSlot || function (a, h) { ...old... };
  // ============================================================
  CBZ.cityPaintSlot = paint;

  // ---- VISUAL TRUTH: sample what a body is ACTUALLY rendering -------------
  // Peds are painted at spawn from district wardrobes / tourist brights /
  // vagrant rags, and repainted by crowd promotion + vips drafting — so a
  // derived catalog record often looks NOTHING like the body. Read the live
  // color off whatever material each part currently has (shared or cloned —
  // getHex is read-only, we NEVER mutate here).
  function readColor(list) {
    if (!list) return null;
    for (let i = 0; i < list.length; i++) {
      const m = list[i];
      // a PAINTED part (canvas-textured, clothes.js) has no meaningful flat
      // color — skip it so sampling falls back to the catalog record, which
      // carries the painted identity through a corpse swap intact.
      // (an INK skin material — entities/tattoo.js — is flat skin with a
      // chart on it: its colour IS the colour the part shows)
      if (m && m.material && m.material.map && !(CBZ.tattoo && CBZ.tattoo.isInk(m.material))) continue;
      if (m && m.material && m.material.color && m.material.color.getHex) return m.material.color.getHex();
    }
    return null;
  }
  function sampleRigColors(ch) {
    if (!ch || !ch.skinSlots) return null;
    const s = ch.skinSlots;
    const torso = readColor(s.torso);
    if (torso == null) return null;            // harness stub rigs — no sample
    const legs = readColor(s.legs), collar = readColor(s.collar);
    let arms = readColor(s.arms);
    const shoes = readColor(s.shoes);
    // A SWAP NEVER HANDS YOU NAKED ARMS. A body left over from the old crowd
    // promotion paint (or a pre-fix save) can still be wearing its own skin on
    // the whole arm; sampling that into the record would dress the PLAYER in
    // it. Same exact-hex clamp as plainRedress — against the built tone AND
    // the live head color, because crowd promotion paints head+arms with the
    // imposter's own palette hex, not the built tone. (Deliberate skin-arm
    // garments — the painted tank — are canvas meshes, which readColor skips.)
    if (arms != null) {
      const headHex = readColor(s.head);
      if ((ch.skinTone != null && arms === ch.skinTone) || (headHex != null && arms === headHex)) arms = torso;
    }
    return {
      legs: legs != null ? legs : torso,
      torso,
      collar: collar != null ? collar : torso,
      arms: arms != null ? arms : torso,
      shoes: shoes != null ? shoes : 0x2b2b2b,
    };
  }

  // ============================================================
  //  PLAYER WARDROBE (contract [B]) — g.cityFit is the COMPOSITE the player
  //  builds at the clothing store / closet: a base shirt + legs color and a
  //  list of owned visualIds (blazer/tie/collared-shirt/…). The plain default
  //  (white tee, jean legs, no items) IS a valid look. A bought CATALOG fit
  //  (tuxedo, a uniform, gang colors) overrides the composite while worn; the
  //  composite is what the player returns to when they take a catalog fit off.
  // ============================================================
  const FIT_DEFAULT = { shirt: 0xf2f2f2, legs: JEAN, items: [] };
  function fit() {
    if (!g.cityFit || typeof g.cityFit !== "object") g.cityFit = { shirt: FIT_DEFAULT.shirt, legs: FIT_DEFAULT.legs, items: [] };
    if (!Array.isArray(g.cityFit.items)) g.cityFit.items = [];
    if (g.cityFit.shirt == null) g.cityFit.shirt = FIT_DEFAULT.shirt;
    if (g.cityFit.legs == null) g.cityFit.legs = FIT_DEFAULT.legs;
    return g.cityFit;
  }
  function itemsOwned() { if (!g.cityItemsOwned) g.cityItemsOwned = {}; return g.cityItemsOwned; }
  // the composable drip for a visualId (clothes.js owns the value); guarded.
  function compDrip(id) { const sp = CBZ.cityComposableSpec && CBZ.cityComposableSpec(id); return (sp && sp.drip) || 0; }
  function compSlot(id) { const sp = CBZ.cityComposableSpec && CBZ.cityComposableSpec(id); return (sp && sp.slot) || null; }
  // is this composite a fully-painted special (tuxedo)? then it reads as that
  // catalog fit for perception/drip (the rope opens for the cloth alone).
  // One recipe for shop models, trials, owned fits and remote players. A
  // painter (e.g. "suit") is shared by many separately priced garments.
  function garmentRecord(id) {
    const sp = CBZ.cityComposableSpec && CBZ.cityComposableSpec(id);
    if (!sp || !sp.painted) return null;
    const base = CAT[sp.painted] || { id: sp.painted, tier: "fit", who: "you", price: 0 };
    const rec = Object.assign({}, pinSuitStyle(base, styleFrom(sp)), sp.paintRec, {
      itemId: id, name: sp.label, drip: sp.drip, forcePaint: 1,
    });
    const color = sp.color == null ? FIT_DEFAULT.shirt : sp.color;
    rec.colors = Object.assign({ torso: color, collar: color, legs: JEAN, shoes: 0x2b2b2b },
      base.colors, rec.colors);
    if (rec.id === "suit" && CBZ.citySuitStyles?.[rec.style]?.tux) rec.formal = "tux";
    if (rec.id === "varsity") rec.colors.arms = rec.colors.collar;
    else if (sp.paintRec?.colors?.torso != null) rec.colors.arms = rec.colors.torso;
    return rec;
  }
  // (a piece from the western store among them: they are put together in city/westernwear.js)
  function fitRecord(f = fit()) { const base = plainRecord(f), W = CBZ.westernWear; return W && f.items.some((i) => W.BY[i]) ? W.record(f.items, f, base) : base; }
  function plainRecord(f) {
    for (let i = f.items.length - 1; i >= 0; i--) {
      const look = garmentRecord(f.items[i]);
      if (look) return look;
    }
    let drip = 0; for (let i = 0; i < f.items.length; i++) drip += compDrip(f.items[i]);
    return {
      id: "civvies", name: f.items.length ? "Custom Fit" : "Street Clothes",
      tier: "fit", who: "you", price: 0, drip: drip,
      colors: { legs: f.legs, torso: f.shirt, collar: f.shirt, arms: f.shirt, shoes: 0x2b2b2b },
      composite: { shirt: f.shirt, legs: f.legs, items: f.items.slice() },
    };
  }

  // dress the PLAYER rig in the worn outfit (extends recolorRig with the
  // player-only kit: jail stripes hidden, the cop cap/badge ride the uniform —
  // mirrors entities/player.js applyPlayerRole so the two never fight: that
  // one owns jail roles, this one owns the city look, re-applied on re-entry).
  // A trial is visual only. Game saves, access checks, respect, and
  // police disguises keep reading the real outfit until the till settles.
  let trial = null;
  function effective() {
    if (trial) return trial;
    const w = worn();
    return PLAIN_BASE[w.id] && plainCivvies() && !w.swiped && !w.itemId ? fitRecord() : w;
  }
  /* WHAT HE WAS LAST DRESSED FROM, not the id it came out as. The ticks below asked whether the applied id was worn()'s; in a plain
     shirt you wear what your own pieces make up, which has an id of its own, so the two never agreed and you were undressed and
     dressed again seven times a second, for ever. Nobody saw it till something on the head came off and on with it. */
  let _appliedId = null, _appliedOf = null;
  function wearing() { const w = worn(); if (trial) return trial; if (!PLAIN_BASE[w.id]) return w; const f = fit(); return w.id + "|" + f.shirt + "|" + f.legs + "|" + f.items.join(); }
  function applyPlayer() {
    const ch = CBZ.playerChar;
    // OUTFIT REVISION: bump on every application so consumers that cache a
    // "look signature" (the charpanel portrait) redraw even when a change
    // isn't visible in the record fields they hash (patterns, swiped fits,
    // same-id re-dresses). Owner bug: the corner portrait showed a flat
    // blue/tan suit while the body wore pinstripe.
    CBZ.cityOutfitRev = (CBZ.cityOutfitRev || 0) + 1;
    const w = effective();
    if (!ch || !ch.skinSlots || !dressRig(ch, w.colors, w)) return;
    const s = ch.skinSlots;
    paint(s.stripes, null, false);                                   // no city fit has jail stripes
    paint(s.belt, w.colors.belt != null ? w.colors.belt : 0x17191f, true);
    paint(s.badge, null, !!w.cop);                                   // the badge rides the uniform
    roleHat(ch, w);
    // the city look owns the rig now: the jail role's cap (player.js, the
    // "player" owner, same rank as "outfit") comes off with the jumpsuit
    if (CBZ.headwear) CBZ.headwear.wear(ch, null, { owner: "player" });
    _appliedId = w.id; _appliedOf = wearing();
    if (CBZ.cityBlingPlayerDirty) CBZ.cityBlingPlayerDirty();        // chains re-seat over the new fit
  }
  // the catalog ids that mean "no real catalog fit chosen — use the composite"
  const PLAIN_BASE = { street: 1, civvies: 1, basics: 1, hoodie: 1 };

  // ---- equip / remove a composable on the PLAYER (contract [B]) --------------
  function cityOwnsItem(id) {
    if (!id || !CBZ.cityComposableSpec?.(id)) return false;
    // Only a garment with the same catalog id shares that entitlement.
    // Owning "suit" no longer makes every cut, colour and tux free.
    return itemsOwned()[id] === true || (CAT[id]?.id === id && ownedMap()[id] === true);
  }
  CBZ.cityOwnsItem = cityOwnsItem;
  CBZ.cityGrantItem = function (id) {
    if (!id || !CBZ.cityComposableSpec?.(id)) return false;
    if (CAT[id]?.id === id) ownedMap()[id] = true;
    itemsOwned()[id] = true;
    return true;
  };
  function layer(f, id) {
    const slot = compSlot(id);
    // An outfit covers the separates. Choosing a separate reveals the
    // previous layers and replaces just its own slot.
    // (a hat and boots go with a suit as well)
    const keep = slot === "hat" || slot === "feet";
    f.items = f.items.filter(it => compSlot(it) !== slot && (keep || compSlot(it) !== "outfit"));
    f.items.push(id);
    f.legs = JEAN;
    for (const it of f.items) {
      const part = CBZ.cityComposableSpec(it);
      if (part?.legsHex != null) f.legs = part.legsHex;
    }
  }
  function assemble(items, base) {
    const f = { shirt: base.shirt, legs: base.legs, items: base.items.slice() };
    for (const id of items) layer(f, id);
    return fitRecord(f);
  }
  CBZ.cityDisplayGarment = function (id) {
    return CBZ.cityComposableSpec?.(id) ? assemble([id], FIT_DEFAULT) : null;
  };
  CBZ.cityTrialGarments = function (items) {
    if (!items?.length && !trial) return;
    trial = items?.length ? assemble(items, fit()) : null;
    applyPlayer();
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  };
  function cityWear(id) {
    if (!id) return false;
    if (!cityOwnsItem(id)) { CBZ.city && CBZ.city.note("You don't own that yet.", 1.4); return false; }
    layer(fit(), id);
    return wearFitAndPersist();
  }
  CBZ.cityWear = cityWear;
  // take OFF an item (by visualId) or everything in a slot name (e.g. "neck").
  function cityUnwear(slotOrId) {
    const f = fit();
    const before = f.items.length;
    if (CBZ.cityComposableSpec && CBZ.cityComposableSpec(slotOrId)) {
      f.items = f.items.filter(function (it) { return it !== slotOrId; });
    } else {
      f.items = f.items.filter(function (it) { return compSlot(it) !== slotOrId; });
    }
    f.legs = JEAN;
    for (let i = 0; i < f.items.length; i++) { const s2 = CBZ.cityComposableSpec && CBZ.cityComposableSpec(f.items[i]); if (s2 && s2.legsHex != null) f.legs = s2.legsHex; }
    if (f.items.length === before) return false;
    return wearFitAndPersist();
  }
  CBZ.cityUnwear = cityUnwear;
  // set the base shirt color of the composite (the closet color picker).
  CBZ.citySetFitShirt = function (hex) { if (hex == null) return false; fit().shirt = hex | 0; return wearFitAndPersist(); };
  function wearFitAndPersist() {
    const ok = wearRecord(fitRecord());
    if (CBZ.cityWorldCommit) CBZ.cityWorldCommit();   // ride the existing save hook
    return ok;
  }
  CBZ.cityFitGet = function () { return fit(); };

  // ---- wear: set the record, repaint, surface the status change --------------
  function wearRecord(rec, opts) {
    if (!rec || !rec.colors) return false;
    opts = opts || {};
    // PIN THE SUIT STYLE ONTO THE RECORD (see pinSuitStyle's note). This is the
    // whole fix for "the portrait's suit is a different colour": once the worn
    // record names its own style, clothes.js never consults a rig id again, and
    // the HUD portrait rig and the player rig paint the identical garment.
    if (rec.id === "suit" && rec.style == null) rec = pinSuitStyle(rec, null);
    const before = CBZ.cityPlayerDrip ? (CBZ.cityPlayerDrip() | 0) : 0;
    trial = null;
    if (!rec.itemId && !rec.composite && !rec.western && g.cityFit?.items) {
      // A deliberate switch to a uniform or street clothes takes the
      // full look off. Keep any separates the wearer had underneath.
      g.cityFit.items = g.cityFit.items.filter(id => compSlot(id) !== "outfit");
    }
    g.cityWornOutfit = rec;
    g.cityOutfitId = rec.id;
    applyPlayer();
    const after = CBZ.cityPlayerDrip ? (CBZ.cityPlayerDrip() | 0) : 0;
    // respect lands ONCE per fit you first put on (re-wears aren't a flex)
    g.cityOutfitRespected = g.cityOutfitRespected || {};
    if (!g.cityOutfitRespected[rec.id] && rec.drip > 0 && CBZ.city && CBZ.city.addRespect) {
      g.cityOutfitRespected[rec.id] = true;
      CBZ.city.addRespect(Math.max(1, Math.round(rec.drip / 2)));
    }
    if (!opts.silent && CBZ.city) {
      const CLUB = (CBZ.CITY && CBZ.CITY.CLUB_DRIP) || 30, VIP = (CBZ.CITY && CBZ.CITY.VIP_DRIP) || 70;
      // (what a uniform does is shown by the people who see it, not told here)
      if (before < CLUB && after >= CLUB && CBZ.city.big) CBZ.city.big("" + rec.name + ". They'll let you into the club in that.");
      else if (before < VIP && after >= VIP && CBZ.city.big) CBZ.city.big(rec.name + ". That'll get you into the VIP lounge.");
      else CBZ.city.note("Now wearing " + rec.name + ".", 1.8);
    }
    if (CBZ.cityLook) { CBZ.cityLook().outfit = rec.name; }          // legacy style read stays true
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }

  // ---- boutique purchase: pay once, own it, wear it (re-wear free) -----------
  function buyOutfit(id) {
    buildGangOutfits();
    const rec = CAT[id];
    if (!rec || !rec.price) return false;
    if (g.cityOutfitId === id) { CBZ.city && CBZ.city.note("You're already rocking the " + rec.name + ".", 1.4); return false; }
    const owned = ownedMap();
    if (!owned[id]) {
      if (!CBZ.city || !CBZ.city.spend || !CBZ.city.spend(rec.price)) {
        CBZ.city && CBZ.city.note("The " + rec.name + " runs $" + rec.price + ".", 1.8);
        return false;
      }
      owned[id] = true;
      if (CBZ.sfx) CBZ.sfx("coin");
    }
    return wearRecord(rec);
  }

  // ============================================================
  //  §DISGUISE — THE UNIFORM IS A CLAIM ABOUT WHO YOU ARE.
  //
  //  OWNER: "Kill and steal gangs outfit you can walk into gang hq without
  //  them shooting at you same with police precinct and military base".
  //  And: "I really like that logic where up close they realize you are not
  //  one of theirs."
  //
  //  THE CLAIM. Clothes taken off a body say who you are: a set's colours
  //  "gang:<id>", a cop's uniform "police", a soldier's fatigues "army", any
  //  other body its job. claimOf reads it off the worn record and nothing
  //  else, so taking the uniform off (or putting anything else on) ends it.
  //
  //  THE ONE RULE. cityDisguiseTrust(org): you wear that org's claim, you are
  //  under 2 stars, and nobody has found you out. Whatever would turn hostile
  //  on sight at a gang's house, the station or the base asks it first, or
  //  cityDisguiseFriend(person), the same rule asked of one person. The wrong
  //  uniform gets nothing; a badge or a rival set's colours read as the enemy
  //  to a gang (cityDisguiseRead).
  //
  //  WHAT BLOWS IT, all of it your own doing:
  //   (a) somebody watched you strip the body (finishSwap);
  //   (b) 2 stars or more;
  //   (c) a gun drawn in a uniform that does not carry one, with somebody near;
  //   (d) violence: wanted.js burns it on a violent crime, and any of the
  //       org's own people fighting or hunting you have plainly found you out;
  //   (e) THE CLOSE LOOK: from a distance the uniform works. A member of the
  //       org a few metres off, facing you, for a couple of seconds, stops,
  //       looks and asks. Still in front of him a beat later, he calls it out.
  //       Walk on before the beat ends and it holds. Seniors are quicker.
  //  Found out is for that claim and two minutes, and the man who clocked you
  //  knows your face for ten; another org's uniform is clean.
  // ============================================================

  // THE CLAIM. kind/gid let the hot reads compare without building strings.
  function claimOf(rec) {
    if (!rec) return null;
    if (rec.cop) return { org: "police", kind: "police", gid: null, role: rec.id === "swat" ? "SWAT" : rec.id === "sheriff" ? "Deputy" : "Officer", arms: "gun" };
    if (rec.gang) return { org: "gang:" + rec.gang, kind: "gang", gid: rec.gang, role: "Soldier", arms: "gun" };
    // stamped by the corpse swap: what the body you took it off really was
    if (rec._claimRole) {
      const o = rec._claimOrg || null;
      const kind = o === "police" ? "police" : o === "army" ? "army" : (o && o.indexOf("gang:") === 0) ? "gang" : "job";
      return { org: o, kind: kind, gid: kind === "gang" ? o.slice(5) : null, role: rec._claimRole, arms: rec._claimArms || "none" };
    }
    return null;
  }
  // what the PLAYER presents as, or null for "just a person". Cached per
  // record and per stamp (city/agency.js stamps a claim onto the worn record
  // in place after a swap).
  let _claimRec, _claimOrgSeen, _claimRoleSeen, _claim = null;
  function disguise() {
    const w = g.cityWornOutfit;
    if (w !== _claimRec || (w && (w._claimOrg !== _claimOrgSeen || w._claimRole !== _claimRoleSeen))) {
      _claimRec = w; _claimOrgSeen = w ? w._claimOrg : undefined; _claimRoleSeen = w ? w._claimRole : undefined;
      _claim = claimOf(w);
    }
    return _claim;
  }

  // WHOSE IS HE? The same words for a person as claimOf has for cloth.
  function isPolice(p) { return p.kind === "cop" || p._castFit === "precinct" || p._castFit === "detective"; }
  // the garrison's men (milRank), and the war's soldiers (city/army.js: armyUnit;
  // a civilian or street side's men are not soldiers)
  function isArmy(p) { return !!(p.milRank || p.organization === "military" || (p.armyUnit && p.tier !== "civ" && p.tier !== "thug")); }
  function orgOf(p) {
    if (!p) return null;
    if (isPolice(p)) return "police";
    if (p.gang != null) return "gang:" + p.gang;
    if (isArmy(p)) return "army";
    return null;
  }
  // is this person one of the people the claim says you are?
  function memberOf(p, c) {
    if (c.kind === "police") return isPolice(p);
    if (c.kind === "gang") return p.gang != null && p.gang == c.gid;   // == : config ids may be numbers
    if (c.kind === "army") return isArmy(p);
    // a job: the people doing the same job know their own colleagues
    return !!(p.job && c.role && CBZ.cityJobTitle && CBZ.cityJobTitle(p.job) === c.role);
  }
  // senior enough to know the roster: he clocks you quicker
  const SENIOR_GANG = { lt: 1, boss: 1, enforcer: 1 };
  const SENIOR_ARMY = { sergeant: 1, lieutenant: 1, captain: 1, major: 1, colonel: 1, general: 1 };
  const SENIOR_COP = /sergeant|lieutenant|captain|chief|detective/i;
  function senior(p, c) {
    if (c.kind === "police") return !!(p.swat || p.copRank || SENIOR_COP.test(p.job || ""));
    if (c.kind === "gang") return !!(p.isBoss || SENIOR_GANG[p.rank]);
    if (c.kind === "army") return !!SENIOR_ARMY[p.milRank];
    return false;
  }

  function blownNow(c) {
    return !!(g.cityOutfitBlownT && CBZ.now < g.cityOutfitBlownT &&
      g.cityOutfitBlownOrg === c.org && (c.org || g.cityOutfitBlownRole === c.role));
  }
  /* AN ACT NOBODY TIED TO THE CLOTH. A violent crime done in a trusted
     uniform with nobody near enough to see who did it (wanted.js crime():
     outfits' own 22 m) is still reported, a man was shot, and the stars
     come. But what the street describes is a soldier, an officer: the
     manhunt it raises does not see through this uniform. (A manhunt at 2
     stars outranked every uniform, so the general's shot from a roof inside
     the wire took the fatigues off the shooter the moment the gate called it
     in, and nobody ever walked out.) Kept for the one worn record: taking it
     off, or anybody blowing it, ends it. */
  let _anonRec = null;
  function anonymous() {
    if (_anonRec && _anonRec !== g.cityWornOutfit) _anonRec = null;
    return !!_anonRec;
  }
  function trusted(c) { return !!c && ((g.wanted | 0) < 2 || anonymous()) && !blownNow(c); }
  CBZ.cityDisguiseUnseenAct = function () {
    const c = disguise();
    if (!c || !trusted(c)) return false;
    _anonRec = g.cityWornOutfit;
    return true;
  };
  // THE ONE QUERY: "does the world read the player as one of YOURS right now?"
  function disguiseTrust(org) {
    const c = disguise();
    if (!c) return false;
    if (org && c.org !== org) return false;              // the wrong uniform gets nothing
    return trusted(c);
  }
  CBZ.cityDisguise = function () {
    const c = disguise(); if (!c) return null;
    return { org: c.org, role: c.role, trusted: trusted(c) };
  };
  CBZ.cityDisguiseTrust = disguiseTrust;
  CBZ.cityDisguiseOrg = function () { const c = disguise(); return c ? c.org : null; };
  // the same rule asked of one person: does HE take you for one of his own?
  CBZ.cityDisguiseFriend = function (p) {
    const c = disguise();
    return !!(c && p && c.kind !== "job" && memberOf(p, c) && trusted(c));
  };
  // what HE makes of your cloth: "kin" (his own, the cover holding), "foe" (a
  // badge or a rival set's colours to a gang man, or his own colours on a man
  // he has found out), "war" (the colours of a set his own is at war with)
  CBZ.cityDisguiseRead = function (p) {
    const c = disguise();
    if (!c || !p || c.kind === "job") return null;
    if (memberOf(p, c)) return trusted(c) ? "kin" : (blownNow(c) ? "foe" : null);
    if (p.gang != null) {
      if (c.kind === "police") return "foe";
      if (c.kind === "gang") return (CBZ.cityAtWar && CBZ.cityAtWar(c.gid, p.gang)) ? "war" : "foe";
    }
    return null;
  };

  // FOUND OUT. The one who clocked you says so, over his own head.
  function disguiseBlow(by, why) {
    const c = disguise(); if (!c) return false;
    const fresh = !blownNow(c);
    _anonRec = null;
    g.cityOutfitBlownT = CBZ.now + 120000;
    g.cityOutfitBlownOrg = c.org; g.cityOutfitBlownRole = c.role;
    lookEnd();
    // nobody named (a crime reported by wanted.js): the nearest onlooker says it
    if (fresh && !by) by = strippingWitness(_nobody);
    if (fresh && by && by.pos && CBZ.citySay) {
      CBZ.citySay(by, why || ("Wait, you're no " + String(c.role).toLowerCase() + "!"), null, { secs: 2.6, force: true });
    }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return true;
  }
  CBZ.cityDisguiseBlow = disguiseBlow;

  // the worn record's own flags: a cop's shirt, the crew whose colours (gang id)
  function isCopFit() { const w = g.cityWornOutfit; return !!(w && w.cop); }
  function gangFit() { const w = g.cityWornOutfit; return (w && w.gang) || null; }
  // crimes committed IN a police uniform burn hotter (impersonating an officer
  // makes every charge worse) — wanted.js multiplies its heat charge by this.
  function heatMult() { const c = disguise(); return c && c.kind === "police" ? 1.5 : 1; }

  // ---- (e) THE CLOSE LOOK ------------------------------------------------
  const LOOK_R = 3.2, CALL_R = 4.2, NOD_R = 7, SEEN_R = 30, SCAN = 0.2;
  const NOTICE = 2.0, NOTICE_SR = 1.2;   // s face to face before he stops and asks
  const BEAT = 1.6, BEAT_SR = 1.1;       // s after the question before he calls it
  const LK = { who: null, org: undefined, role: undefined, t: 0, stage: 0, beat: 0, scanT: 0, nodT: 0 };
  const LINES = {
    police: { nod: ["Officer.", "Hey.", "Stay safe out there."],
      ask: ["Hold on. Who are you?", "Hey. What precinct are you out of?", "I don't know you. Badge number?"],
      call: ["That's not a cop!", "He's no officer. Grab him!"] },
    gang: { nod: ["Wassup.", "Yo.", "We good."],
      ask: ["Hold up. Who are you?", "Ay. I don't know you.", "Who you roll with?"],
      call: ["He ain't one of us!", "That's not our boy! Get him!"] },
    army: { nod: ["Hey.", "Carry on."],
      ask: ["Hold on. Who are you?", "What unit are you with?", "You. Where's your post?"],
      call: ["He's not one of ours!", "Intruder in uniform!"] },
    job: { nod: [],
      ask: ["Hold on. Who are you?", "Wait, are you new here?"],
      call: ["You don't work here!", "He's not one of us!"] },
  };
  function lineOf(a) { return a[(Math.random() * a.length) | 0]; }
  function faces(a, px, pz) {
    const dx = px - a.pos.x, dz = pz - a.pos.z, d = Math.hypot(dx, dz) || 1;
    const ry = a.group ? a.group.rotation.y : 0;
    return (Math.sin(ry) * dx + Math.cos(ry) * dz) / d > 0.45;
  }
  function inSight(a, P) {
    if (!CBZ.clearLineOfFire) return true;
    try { return !!CBZ.clearLineOfFire(a.pos.x, (a.pos.y || 0) + 1.55, a.pos.z, P.pos.x, (P.pos.y || 0) + 1.55, P.pos.z); } catch (e) { return true; }
  }
  function sayTo(a, line, secs) { if (a && !a.dead && line && CBZ.citySay) CBZ.citySay(a, line, null, { secs: secs || 2.4, force: true }); }
  // he stands and looks while the beat runs. police.js and garrison.js honour
  // _lookAt for the bodies they drive; the hold below does it for everybody
  // else. Refreshed every scan, so it lapses by itself.
  function holdLook(a, PA) { a._lookAt = PA; a._lookUntil = CBZ.now + 700; }
  function lookEnd() {
    const w = LK.who;
    if (w) { w._lookAt = null; w._lookUntil = 0; }
    LK.who = null; LK.t = 0; LK.stage = 0; LK.beat = 0;
  }
  // the base runs its own ladder and its own nods (city/basewatch.js)
  function armyAtBase(c) {
    if (c.kind !== "army" || !CBZ.cityBaseStanding) return false;
    try { const s = CBZ.cityBaseStanding(); return !!(s && s.where && s.where !== "outside"); } catch (e) { return false; }
  }
  // HE CALLS IT. The cover is gone and the org reacts as it would to anyone.
  function callOut(w, c, line) {
    if (c.kind === "army" && armyAtBase(c) && CBZ.cityBaseBlow) {
      lookEnd();
      try { if (CBZ.cityBaseBlow(w, line, 3)) return; } catch (e) {}
    }
    disguiseBlow(w, line);
    const P = CBZ.player, PA = CBZ.city && CBZ.city.playerActor;
    if (!P || !P.pos) return;
    if (c.kind === "police") {
      // impersonating an officer, to an officer's face: the one star that has
      // them come and take you in (real heat, it cools like any other)
      if ((g.wanted | 0) < 1 && CBZ.cityAddStars) { try { CBZ.cityAddStars(1, "Impersonating an Officer"); } catch (e) {} }
      if (w.kind === "cop" && CBZ.cityCopSawCrime) CBZ.cityCopSawCrime(w);
    } else if (c.kind === "gang") {
      // a ringer among them: the set is up, he goes for you, and inside their
      // own house the house gets up
      if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(c.gid, 0.6);
      if (PA && !w.dead) { w.rage = PA; w.state = "fight"; }
      const h = CBZ.cityAccessAt ? CBZ.cityAccessAt(P.pos.x, P.pos.y || 0, P.pos.z) : null;
      if (h && h.rec && h.rec.faction != null && h.rec.faction == c.gid && CBZ.cityOccupyAlarm) CBZ.cityOccupyAlarm(h.lot, PA, h.floor);
    }
  }
  function lookTick(dt) {
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) { if (LK.who) lookEnd(); return; }
    const c = disguise();
    const P = CBZ.player, PA = CBZ.city && CBZ.city.playerActor;
    if (!c || !P || !P.pos || P.dead || P.driving || !PA) { if (LK.who) lookEnd(); return; }
    if (LK.org !== c.org || LK.role !== c.role) { lookEnd(); LK.org = c.org; LK.role = c.role; }
    LK.scanT -= dt;
    if (LK.scanT > 0) return;
    const sdt = Math.min(0.5, SCAN - LK.scanT);
    LK.scanT = SCAN;
    if (!trusted(c)) { if (LK.who) lookEnd(); return; }
    // ON FORT BRANDT the soldiers' look is city/basewatch.js's (the held
    // look, the walk over, the radio): one doubt per man, not two systems
    // asking him the same question. Off the base this close look stands.
    if (armyAtBase(c)) { if (LK.who) lookEnd(); return; }
    const px = P.pos.x, pz = P.pos.z, py = P.pos.y || 0;
    const L = LINES[c.kind] || LINES.job;
    // (c) a gun out in a uniform that does not carry one, and somebody near
    if (c.arms !== "gun") {
      let gun = false;
      try { gun = !!(CBZ.cityHasGun && CBZ.cityHasGun()); } catch (e) { gun = false; }
      const w = gun ? strippingWitness(_nobody) : null;
      if (w) { disguiseBlow(w, "That's not staff, he's armed!"); return; }
    }
    // THE BEAT: he has asked; you are still in front of him, or you walked on
    if (LK.stage === 1) {
      const w = LK.who;
      if (!w || w.dead || (w.ko || 0) > 0 || w.rage) { lookEnd(); return; }
      const d = Math.hypot(w.pos.x - px, w.pos.z - pz);
      if (d > CALL_R || Math.abs((w.pos.y || 0) - py) > 2) { lookEnd(); return; }   // walked on: it holds
      holdLook(w, PA);
      LK.beat += sdt;
      if (LK.beat >= (senior(w, c) ? BEAT_SR : BEAT)) { lookEnd(); w._clockedT = CBZ.now; callOut(w, c, lineOf(L.call)); }
      return;
    }
    // one pass: any of his org already on you, the nearest of them about, and
    // the nearest of them FACING you up close. That last one is who looks: at a
    // door the brass stand in a knot, and the nearest man may have his back to
    // you while the one in front of you is staring straight at you.
    let best = null, bd = NOD_R * NOD_R, onMe = null, look = null, lbd = LOOK_R * LOOK_R;
    for (let q = 0; q < 2 && !onMe; q++) {
      const arr = q === 0 ? CBZ.cityCops : CBZ.cityPeds;
      if (!arr) continue;
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i];
        if (!a || a.dead || a.isPlayer || a._parked || !a.pos || (a.ko || 0) > 0) continue;
        const dx = a.pos.x - px, dz = a.pos.z - pz, d2 = dx * dx + dz * dz;
        if (d2 > SEEN_R * SEEN_R || !memberOf(a, c)) continue;
        // (d) one of them is fighting you or hunting you: you are no colleague
        if (a.rage === PA || (a.sees && a.curTarget === PA)) { onMe = a; break; }
        if (a.inCar || a.state === "fight" || a.state === "flee" || Math.abs((a.pos.y || 0) - py) >= 2) continue;
        if (d2 < bd) { bd = d2; best = a; }
        if (d2 < lbd && faces(a, px, pz)) { lbd = d2; look = a; }
      }
    }
    if (look) { best = look; bd = lbd; }
    if (onMe) { disguiseBlow(onMe, lineOf(L.call)); return; }
    if (best !== LK.who) { if (LK.who) lookEnd(); LK.who = best; }
    if (!best) return;
    const facing = faces(best, px, pz);
    // the man who clocked you before knows your face: back in front of him in
    // the same uniform, he calls it at once
    if ((best._clockedT || -1e9) > CBZ.now - 600000 && facing && inSight(best, P)) {
      lookEnd(); best._clockedT = CBZ.now; callOut(best, c, "That's him again!");
      return;
    }
    if (bd < LOOK_R * LOOK_R && facing && inSight(best, P)) {
      // he asked you once already and here you are again: no second grace
      LK.t += (best._lookAskT || -1e9) > CBZ.now - 30000 ? 9 : sdt;
      if (LK.t >= (senior(best, c) ? NOTICE_SR : NOTICE)) {
        LK.stage = 1; LK.beat = 0; best._lookAskT = CBZ.now;
        holdLook(best, PA);
        sayTo(best, lineOf(L.ask), 2.4);
      }
      return;
    }
    LK.t = Math.max(0, LK.t - sdt);
    // from a distance the uniform works, and now and then one of them says so
    if (facing && L.nod.length && CBZ.now > LK.nodT && (best._lookNodT || -1e9) < CBZ.now - 90000 &&
        inSight(best, P) && !armyAtBase(c)) {
      LK.nodT = CBZ.now + 6000; best._lookNodT = CBZ.now;
      sayTo(best, lineOf(L.nod), 1.6);
    }
  }
  // the man who stopped to ask stands and looks at you, every frame, after
  // every brain has moved him (police.js and garrison.js hold their own)
  CBZ.onUpdate(39.4, function (dt) {
    const w = LK.who, P = CBZ.player;
    if (!w || LK.stage !== 1 || w.dead || !P || !P.pos || g.mode !== "city") return;
    if (w.kind === "cop" || w._post) return;
    if (w._propSeat || w.state === "sit") return;            // seated: he looks up, he does not spin the chair
    const want = Math.atan2(P.pos.x - w.pos.x, P.pos.z - w.pos.z);
    // (a man on a stationed post is turned back to it every frame by his own
    // loop, island_military.js: turn him harder so he still ends up on you)
    const k = w._stationed ? 0.5 : Math.min(1, dt * 7);
    if (w.group) w.group.rotation.y = CBZ.lerpAngle ? CBZ.lerpAngle(w.group.rotation.y, want, k) : want;
    w.speed = 0; w.path = null;
    if (w.state === "walk" || w.state === "wander") w.state = "idle";
    w.pause = Math.max(w.pause || 0, 0.4);
    if (w.target && w.target.set) w.target.set(w.pos.x, 0, w.pos.z);
  });

  CBZ.cityOutfitIsCop = isCopFit;
  // the old cop-only names, kept for their callers: the same one rule
  CBZ.cityOutfitCopTrust = function () { return disguiseTrust("police"); };
  CBZ.cityOutfitBlow = function (byCop) { return disguiseBlow(byCop, null); };
  CBZ.cityOutfitGangId = gangFit;
  CBZ.cityOutfitHeatMult = heatMult;
  CBZ.cityOutfitDrip = wornDrip;
  CBZ.cityOutfitGet = function () { return worn(); };
  // the EFFECTIVE worn record actually PAINTED on the player rig — mirrors
  // applyPlayer's PLAIN_BASE->composite substitution, so charpanel.js's portrait
  // dresses IDENTICALLY to the live body (a default player reads the composite
  // fit, not the raw grey 'street' base record). Falls back to the raw record.
  CBZ.cityOutfitGetEffective = effective;
  // Send compact garment IDs, never executable outfit records or role
  // permissions. The receiving rig resolves all details in its own catalog.
  CBZ.cityWardrobeWire = function () {
    const rec = effective();
    if (rec.western) return rec.western.slice();
    if (rec.itemId) return [rec.itemId];
    if (rec.composite) return rec.composite.items.slice();
    for (const id in CAT) {
      const entry = CAT[id];
      if (entry === rec || (entry.id === rec.id && entry.name === rec.name && entry.style === rec.style)) return id;
    }
    if (rec.id === "suit" && rec.style != null) return ["suit_" + rec.style];
    return rec.id;
  };
  CBZ.cityWardrobeDecode = function (code) {
    if (typeof code === "string") {
      if (code.length > 64 || !Object.hasOwn(CAT, code)) return null;
      return pinSuitStyle(CAT[code], null);
    }
    if (!Array.isArray(code) || code.length > 8 || !CBZ.cityComposableSpec) return null;
    const slots = new Set();
    for (const id of code) {
      if (typeof id !== "string" || id.length > 48) return null;
      const slot = compSlot(id);
      if (!slot || slots.has(slot)) return null;
      slots.add(slot);
    }
    return assemble(code, FIT_DEFAULT);
  };
  CBZ.cityOutfitCatalog = function () { buildGangOutfits(); pinDetail(); return CAT; };
  CBZ.cityWearOutfit = function (id, opts) { buildGangOutfits(); return CAT[id] ? wearRecord(CAT[id], opts) : false; };
  CBZ.cityBuyOutfit = buyOutfit;

  // ============================================================
  //  CAPTURE HOOK. CBZ.cityDisguiseStage("gang" | "police" | "army", gangId?)
  //  dresses the player as if he had just taken that uniform off a body (the
  //  same claim, nobody watching, no stars) and stands him outside that org's
  //  door, facing it: the set's house (occupy.js), the police station
  //  (police.js cityPoliceStation), Fort Brandt's gate. Returns where.
  // ============================================================
  CBZ.cityDisguiseStage = function (kind, gangId) {
    if (g.mode !== "city") return null;
    buildGangOutfits();
    const P = CBZ.player;
    if (!P || !P.pos || P.dead || P.driving) return null;
    let rec = null, door = null, out = null, place = null;
    if (kind === "gang") {
      // the set's house: the one asked for, else the nearest standing one
      const occ = CBZ.cityOccupancies || [];
      let best = null, bd = Infinity;
      for (let i = 0; i < occ.length; i++) {
        const r = occ[i], d = r && r.lot && r.lot.building && r.lot.building.door;
        if (!d || d.x == null || r.preset !== "gang" || !CAT["gang:" + r.faction]) continue;
        if (gangId != null && r.faction != gangId) continue;
        const dd = Math.hypot(d.x - P.pos.x, d.z - P.pos.z);
        if (dd < bd) { bd = dd; best = r; }
      }
      if (!best) return null;
      const d = best.lot.building.door;
      rec = Object.assign({}, CAT["gang:" + best.faction]);
      door = { x: d.x, z: d.z };
      out = { x: -(d.nx != null ? d.nx : 0), z: -(d.nz != null ? d.nz : 1) };   // the door's normal points in
      place = best.label || ("gang:" + best.faction);
    } else if (kind === "police") {
      const st = CBZ.cityPoliceStation ? CBZ.cityPoliceStation() : null;
      if (!st || st.x == null) return null;
      const lot = st.lot || {};
      out = { x: st.x - (lot.cx == null ? st.x : lot.cx), z: st.z - (lot.cz == null ? st.z : lot.cz) };
      rec = Object.assign({}, CAT.police);
      door = { x: st.x, z: st.z };
      place = st.name || "police station";
    } else if (kind === "army") {
      const B = CBZ._militaryBase;
      if (!B || !B.gate || !B.center) return null;
      out = { x: B.gate.x - B.center.x, z: B.gate.z - B.center.z };
      rec = Object.assign({}, CAT.soldier, { _claimRole: "Private", _claimOrg: "army", _claimArms: "gun" });
      door = { x: B.gate.x, z: B.gate.z };
      place = "Fort Brandt";
    } else return null;
    const ol = Math.hypot(out.x, out.z);
    if (ol > 0.01) { out.x /= ol; out.z /= ol; } else { out.x = 0; out.z = 1; }
    // far enough out that nobody at the door is face to face with him yet
    const back = kind === "army" ? 22 : 10;
    const x = door.x + out.x * back, z = door.z + out.z * back;
    if (_pendingSwap) cancelSwap();
    g.wanted = 0; g.heat = 0;
    g.cityOutfitBlownT = 0; g.cityOutfitBlownOrg = null; g.cityOutfitBlownRole = null;
    lookEnd();
    wearRecord(rec, { silent: true });
    let y = 0;
    try { y = CBZ.floorAt ? (CBZ.floorAt(x, z) || 0) : 0; } catch (e) { y = 0; }
    P.pos.set(x, y, z);
    P.speed = 0; P.vy = 0; P.grounded = true;
    if (CBZ.bodyTeleported) CBZ.bodyTeleported(P);
    // facing the door: the camera looks along (-sin, -cos) of its yaw
    if (CBZ.cam) CBZ.cam.yaw = Math.atan2(out.x, out.z);
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.rotation.y = Math.atan2(-out.x, -out.z);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return { kind: kind, org: CBZ.cityDisguiseOrg(), place: place,
      at: { x: Math.round(x), z: Math.round(z) }, door: { x: Math.round(door.x), z: Math.round(door.z) } };
  };

  // ============================================================
  //  AGE + SEX AXES OF THE WARDROBE
  //
  //  entities/character.js builds a REAL body now: a profile per (build, age)
  //  with bands baby/toddler/child/preteen/teen/adult. The wardrobe has to
  //  answer to that, because the casting ladder below is otherwise blind: a
  //  six-year-old standing on a construction lot got the hi-vis vest, a kid
  //  cast "mobster" got the pinstripe suit, and every child in the city was a
  //  small adult in adult cloth.
  //
  //  DEGRADE-SAFE: absent band/age reads ADULT, which is exactly the behavior
  //  every existing caller had before these fields existed.
  //  DETERMINISM: no rng() draws are taken here — appearance rides seed
  //  ARITHMETIC only (CBZ.hashN off spec.seed). Adding a draw to the shared
  //  ped stream would re-deal every later appearance roll (CLAUDE.md), and
  //  taking one only on SOME paths is exactly how that stream gets reordered.
  //  Flags: CITY_CHILD_WARDROBE / CITY_FEM_WARDROBE / CITY_HAIR_CASTING —
  //  each a one-line revert to the pre-change casting.
  // ============================================================
  const CFG = CBZ.CONFIG || (CBZ.CONFIG = {});
  if (CFG.CITY_CHILD_WARDROBE == null) CFG.CITY_CHILD_WARDROBE = true;
  if (CFG.CITY_FEM_WARDROBE == null) CFG.CITY_FEM_WARDROBE = true;
  if (CFG.CITY_HAIR_CASTING == null) CFG.CITY_HAIR_CASTING = true;
  const on = (k) => { const C = CBZ.CONFIG; return !C || C[k] == null || !!C[k]; };

  // deterministic per-body channels off spec.seed. hashN is the repo's own
  // position hash (core/seed.js); the inline fallback keeps this working in a
  // harness that loads outfits.js without seed.js.
  function h32(seed, salt) {
    if (CBZ.hashN) return CBZ.hashN(seed | 0, salt | 0, 0) >>> 0;
    let h = ((seed | 0) ^ Math.imul(salt | 0, 0x9e3779b1)) | 0;
    h = Math.imul(h ^ (h >>> 15), 0x85ebca6b) | 0;
    h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) | 0;
    return (h ^ (h >>> 16)) >>> 0;
  }
  function pickBy(list, seed, salt) { return list[h32(seed, salt) % list.length]; }
  function rollBy(seed, salt) { return h32(seed, salt) % 100; }        // 0..99

  // The band thresholds MIRROR entities/character.js's bandOf() — spec.band is
  // the rig's own answer and always wins; age is only the fallback for callers
  // that have a number but no rig yet.
  const KID_BANDS = { baby: 1, toddler: 1, child: 1, preteen: 1, teen: 1 };
  function bandOf(spec) {
    const b = spec && spec.band;
    if (b && KID_BANDS[b]) return b;
    if (b === "adult") return "adult";
    const a = spec && spec.age;
    if (a == null || !isFinite(a) || a >= 18) return "adult";
    if (a < 1.1) return "baby";
    if (a < 4) return "toddler";
    if (a < 10) return "child";
    if (a < 13) return "preteen";
    return "teen";
  }
  function isFem(spec) {
    const s = spec && (spec.sex || spec.gender);
    return s === "f" || s === "female" || !!(spec && spec.fem);
  }

  // ---- CHILDREN --------------------------------------------------------
  // Palettes, not garments: every kid record is a CAT template cloned with a
  // per-body color set, so the same eight rows dress a whole school without
  // repeating. Kids' clothing is SATURATED and high-contrast in life — that
  // is most of why a child reads as a child from across the street.
  //
  // COLOR PAIRS, NOT TWO INDEPENDENT PICKS: clothes.js caches one painted
  // atlas per (torso, collar) — independent picks would multiply a handful of
  // children into a hundred 128x256 textures. A pair table is one atlas per
  // LOOK, and it lets the accent be CHOSEN to go with the base instead of
  // rolled against it. Anything NOT in the cache key (legs on a garment whose
  // painter doesn't touch the leg row, shoes) is free to vary per body.
  const KID_TEE_PAIRS = [                                    // [tee, motif]
    [0xe0574a, 0xf2c53d], [0x3a8fd0, 0xf0ece2], [0x5aa85a, 0xf2c53d], [0xef8f3a, 0x2f3a4a],
    [0x6f5ad0, 0x35bfb0], [0xd86aa8, 0xf0ece2], [0xf2c53d, 0xe0574a], [0x35bfb0, 0x2f3a4a],
  ];
  const KID_SOFT_PAIRS = [                                   // [pastel ground, binding/stripe]
    [0xbfd8e8, 0x3a6aa0], [0xe8d8ea, 0xb05a90], [0xd8e8c8, 0x4a8a3a],
    [0xf0dcc0, 0xc07a3a], [0xe6e2f0, 0x6a5ad0], [0xcfe6e2, 0x2f8a80],
  ];
  const KID_HOODIE_HUES = [0xe0574a, 0x3a8fd0, 0x5aa85a, 0xef8f3a, 0x6f5ad0, 0x35bfb0, 0x4a4d54, 0x2f3a4a];
  const ROMPER_HUES = [0x4a6a92, 0x8a5a3a, 0x5a7a4a, 0x9a4a5a, 0x6a5a8a, 0x3a6a72];
  const PINAFORE_HUES = [0xe2a2b8, 0x9ac0d8, 0xd8c070, 0x8ab88a, 0xc0a0d0, 0xe0a080, 0xd05a6a, 0x70a8b0];
  const SCHOOL_KNITS = [0x2b3a5a, 0x4a1c28, 0x24402f, 0x2f3238];        // navy / maroon / bottle / charcoal
  const KID_LEGS = [0x39414f, 0x2f3a4a, 0x4a3f36, 0x2b2f36, 0x5a6b7a, 0x6a5a48];
  const KID_SHOES = [0xe8e8e8, 0x2b2b2b, 0xd84a4a, 0x3a6ad0, 0xf0c040];
  const CREAM = 0xf0e9dc;
  function kidColors(id, seed) {
    const legs = pickBy(KID_LEGS, seed, 43), shoes = pickBy(KID_SHOES, seed, 57);
    // NOTE on `collar`: recolorRig flat-tints the NECK BOX with it and the
    // painter reads it as the garment's accent — so every value below has to
    // make sense as a neckline (a tee's contrast rib, a shirt collar, the
    // binding on a babygrow), never as a floating colored ring.
    switch (id) {
      case "onesie": case "pyjamas": {
        const p = pickBy(KID_SOFT_PAIRS, seed, 31);
        return { legs: p[0], torso: p[0], collar: p[1], arms: p[0], shoes: id === "onesie" ? p[0] : 0xe8e4dc };
      }
      case "romper":   { const h = pickBy(ROMPER_HUES, seed, 37);
        return { legs: h, torso: h, collar: CREAM, arms: CREAM, shoes: shoes }; }
      case "kidtee":   { const p = pickBy(KID_TEE_PAIRS, seed, 11);
        // legs is the FLAT fallback only — PAINT.kidtee derives the shorts from
        // the tee color, because c.legs is not part of the cache key.
        return { legs: tone(p[0], -0.6), torso: p[0], collar: p[1], arms: p[0], shoes: shoes }; }
      case "kidhoodie": { const h = pickBy(KID_HOODIE_HUES, seed, 23);
        return { legs: legs, torso: h, collar: tone(h, -0.22), arms: h, shoes: shoes }; }   // hoodie paints no legs → free
      case "school": case "schoolgirl": {
        const knit = pickBy(SCHOOL_KNITS, seed, 67);
        // legs is FIXED for the school fit (PAINT.school paints the leg row from
        // it and it is not in the key) — one grey short/skirt for the uniform.
        return { legs: 0x23283a, torso: knit, collar: 0xeceee8, arms: knit, shoes: 0x1c1c20 };
      }
      case "pinafore": { const h = pickBy(PINAFORE_HUES, seed, 47);
        return { legs: h, torso: h, collar: 0xf4efe4, arms: 0xf4efe4, shoes: shoes }; }
    }
    return null;
  }
  // clone a catalog template with a fresh color set (catalog rows are SHARED —
  // never mutate one; the whole street would change clothes).
  function recolored(base, colors, extra) {
    if (!base) return null;
    const r = Object.assign({}, base, extra || null);
    r.colors = Object.assign({}, base.colors, colors || null);
    return r;
  }
  // Which garments each band actually wears. Before puberty the BODY carries no
  // sex signal at all (character.js: dimorphism fades in from ~11), so for a
  // child the clothes and the hair ARE the read — which is why the pools split
  // by sex earlier and harder than the adult ones do.
  const KID_POOL = {
    baby:    { m: ["onesie", "onesie", "pyjamas"],                 f: ["onesie", "onesie", "pyjamas"] },
    toddler: { m: ["romper", "kidtee", "romper", "pyjamas"],       f: ["romper", "pinafore", "kidtee", "pyjamas"] },
    child:   { m: ["kidtee", "kidtee", "school", "kidhoodie"],     f: ["kidtee", "pinafore", "schoolgirl", "kidhoodie"] },
    preteen: { m: ["kidtee", "school", "kidhoodie", "kidhoodie"],  f: ["kidtee", "schoolgirl", "kidhoodie", "pinafore"] },
  };
  function kidFit(spec, band, seed) {
    const pool = KID_POOL[band];
    if (!pool) return null;
    const list = (isFem(spec) ? pool.f : pool.m).filter(function (id) { return !!CAT[id]; });
    if (!list.length) return null;
    const id = list[h32(seed, 7) % list.length];
    // NOTE: hair is deliberately NOT stamped on the record. A fit record is
    // null for every plain civilian, so a `fit.hairStyle` read would silently
    // give hair to some bodies and not others — CBZ.cityHairStyleFor(spec) is
    // the ONE total answer, and it is what a spawner should call.
    return recolored(CAT[id], kidColors(id, seed));
  }

  // ---- TEENAGERS -------------------------------------------------------
  // A teen is old enough for the street's own clothes, so the adult ladder
  // runs first and only its RESULT is vetoed: a 15-year-old can wear the
  // hoodie, the tracksuit, a summer dress, an apron at a counter job — but
  // never a badge, crew colors, turnout gear or a $7500 tuxedo.
  const MINOR_BAN_ID = {
    police: 1, swat: 1, sheriff: 1, soldier: 1, security: 1, corrections: 1, warden: 1, precinct: 1, detective: 1,
    inmate: 1, inmate_cap: 1, inmate_tank: 1, inmate_orderly: 1, inmate_chapel: 1, firefighter: 1, ems: 1,
    doctor: 1, scrubs: 1, hivis: 1, construction: 1, coveralls: 1, janitor: 1, valet: 1,
    busdriver: 1, mailman: 1, pilot: 1, office: 1, chef: 1, dress: 1,
    hunter: 1, ranger: 1, hiker: 1, farmer: 1, fisherman: 1, mariner: 1, lifeguard: 1,
    ski: 1, ski_patrol: 1, groundcrew: 1, cabincrew: 1, bartender: 1, driver: 1,
    housekeeping: 1, athletic: 1, pitcrew: 1, marshal: 1, racer: 1,
    leather: 1, tactical: 1, designer: 1, suit: 1, tuxedo: 1, homeless: 1, militant: 1, stage: 1, teller: 1, trade: 1, sundress: 1, blouse: 1,
  };
  function minorBanned(rec) {
    if (!rec) return false;                      // null = plain civvies, always fine
    if (rec.cop || rec.gang || rec.formal) return true;
    const t = rec.tier;
    if (t === "law" || t === "money" || t === "apex") return true;
    return !!MINOR_BAN_ID[rec.id];
  }
  // RATCHET (CLAUDE.md law #5) — a pure, live-state-free sweep of the ONE
  // invariant this whole age axis exists to hold: no non-adult band may ever
  // be cast into adult cloth, no matter what job/gang/cop flags the spawner
  // hands it. Returns the number of VIOLATIONS; it may only ever be ZERO.
  // (`CBZ.cityWardrobeAudit()` — pin it at 0 in tools/math-gate.mjs.)
  CBZ.cityWardrobeAudit = function () {
    buildGangOutfits();
    let bad = 0;
    const bands = [["baby", 0.5], ["toddler", 3], ["child", 7], ["preteen", 11], ["teen", 15]];
    const jobs = [null, "construction worker", "police officer", "nurse", "banker", "dock laborer", "lawyer"];
    const gang = (CBZ.CITY && CBZ.CITY.gangs && CBZ.CITY.gangs[0] && CBZ.CITY.gangs[0].id) || "x";
    for (let bi = 0; bi < bands.length; bi++) for (const sex of ["m", "f"]) for (let ji = 0; ji < jobs.length; ji++) {
      for (let s = 0; s < 64; s++) {
        const rec = CBZ.cityOutfitFor({
          band: bands[bi][0], age: bands[bi][1], sex: sex, job: jobs[ji], archetype: "resident",
          gang: gang, vendor: true, kind: "cop", cop: true, swat: !!(s & 1), seed: s,
        });
        if (minorBanned(rec)) bad++;
      }
    }
    return bad;
  };

  /* ---- RATCHET (Block Law #5): CBZ.cityOutfitYokeAudit() ------------------
     THE COLLAR AND THE CLOTH ARE ONE COLOUR, OR THE FIT IS BROKEN.

     OWNER: "the collar of the player shirt is blue and geometric, not painted
     like the rest of the shirt — clearly a bug." Measured here rather than
     argued: for every painted outfit in the catalog (and every SUIT_STYLES
     index, since the suit is where the fault actually lived), compare

       paintedBody — what clothes.js's atlas ACTUALLY paints the torso with
                     (CBZ.cityPaintedBodyHex, read off the canvas), and
       yokeHex     — what the shoulder yoke ends up wearing: the yoke atlas's
                     own body colour when clothes.js dresses it, else the exact
                     hex recolorRig's flat path would stamp on it.

     delta is the RGB distance between them (0-441). Pin worst at 0: a
     painted garment whose collar is a different colour from its own cloth is
     the bug, and the number can only go down. flat counts outfits with no
     painted look at all — those keep a DESIGNED accent collar (the varsity's
     cream trim, the tracksuit's white) and are excluded from worst on purpose.
     Reported beside it: painted (how many outfits have a painted look) so a
     "fix" that simply stops painting cannot pass.

     EXPORT ONLY — this file never calls it; the gate does. It builds every
     atlas it touches, so it wants a real canvas (browser/CDP), and it degrades
     to {ok:false} rather than throwing anywhere else. */
  CBZ.cityOutfitYokeAudit = function () {
    buildGangOutfits();
    const out = { rows: [], painted: 0, flat: 0, worst: 0, ok: !!CBZ.cityPaintedBodyHex };
    if (!out.ok) return out;
    const yokeGarment = !CBZ.CONFIG || CBZ.CONFIG.CITY_YOKE_GARMENT !== false;
    const dist = function (a, b) {
      const dr = ((a >> 16) & 255) - ((b >> 16) & 255);
      const dg = ((a >> 8) & 255) - ((b >> 8) & 255);
      const db = (a & 255) - (b & 255);
      return Math.round(Math.sqrt(dr * dr + dg * dg + db * db));
    };
    const rowFor = function (id, rec) {
      let painted = null, parts = null;
      try {
        painted = CBZ.cityPaintedBodyHex(rec, null);
        const set = CBZ.cityClothesTex ? CBZ.cityClothesTex(rec, null) : null;
        parts = set ? (set.partsY || set.parts) : null;
      } catch (e) { return null; }
      const c = rec.colors || {};
      if (painted == null) {                       // no painted look — the flat accent is the design
        out.flat++;
        return { id: id, paintedBody: null, yokeHex: (c.collar != null ? c.collar : c.torso), delta: 0 };
      }
      out.painted++;
      // what the yoke actually ends up wearing, by the same two branches the
      // dresser takes: the yoke atlas's own colour, or recolorRig's flat tint.
      const yokeHex = (parts && parts.collar) ? painted
        : (yokeGarment && parts && parts.torso && c.torso != null) ? c.torso
        : (c.collar != null ? c.collar : c.torso);
      const d = (yokeHex == null) ? 0 : dist(painted, yokeHex);
      if (d > out.worst) out.worst = d;
      return { id: id, paintedBody: painted, yokeHex: yokeHex, delta: d };
    };
    for (const id in CAT) {
      const r = rowFor(id, CAT[id]);
      if (r) out.rows.push(r);
    }
    // EVERY suit style, not just the catalog row — the catalog has one "suit"
    // and the wardrobe casts twenty-two of them.
    const styles = CBZ.citySuitStyles || [];
    for (let i = 0; i < styles.length; i++) {
      const r = rowFor("suit|" + i, pinSuitStyle(CAT.suit, i));
      if (r) out.rows.push(r);
    }
    return out;
  };
  // NOBODY UNDER EIGHTEEN in anything cut for a grown woman or a night out, whoever dresses them: the
  // casting, a shop, a closet, a save. (recolorRig, the one place a garment is put on, asks this)
  function grownOnly(rec) {
    const c = rec && rec.colors; if (!rec) return false;
    return /^(sundress|blouse|dress|stage|lifeguard)/.test(rec.id || "") || !!c && (/^(slip|sundr|mesh|crop|tank|blouse|flapper|revue|cabaret|gogo|disco|frock)$/.test(c.cut || "") || !!c.open || (c.skirtc != null || c.skirt) && !(c.len >= 0.44));
  }
  CBZ.cityGrownOnly = grownOnly;
  function teenFit(spec, seed) {
    // (ordinary loose clothes, girls and boys alike)
    const roll = rollBy(seed, 73);
    if (isFem(spec)) {
      if (roll < 28) return recolored(CAT.kidhoodie, kidColors("kidhoodie", seed)) || CAT.hoodie || null;
      if (roll < 48) return CAT.denim_jacket || null;
      if (roll < 64) return CAT.varsity || null;
      if (roll < 76) return CAT.tracksuit || null;
      return null;                               // plain tee + jeans
    }
    if (roll < 22) return recolored(CAT.kidhoodie, kidColors("kidhoodie", seed)) || CAT.hoodie || null;
    if (roll < 40) return CAT.tracksuit || null;
    if (roll < 56) return CAT.denim_jacket || null;
    if (roll < 68) return CAT.varsity || null;
    return null;
  }

  // ---- WOMEN -----------------------------------------------------------
  // The body does the heavy lifting now (narrow shoulders, real hips, a waist
  // box, a shorter stature, a different gait), so clothing's job is to
  // REINFORCE the read rather than carry it — and to stop being three hex
  // values away from the man standing next to her. Two things were wrong:
  // the old branch fired for ~34% of women (seed%5 / seed%7) and always in
  // the SAME pink sundress / same wine dress, and it was reachable from only
  // four archetype strings.
  const SUNDRESS_HUES = [
    [0xf0d9a0, 0xd86a8a], [0xbcd6ea, 0x3a6aa0], [0xe8c6d8, 0xb04a7a],
    [0xd8e8c8, 0x5a8a3a], [0xf2dcd0, 0xc06a4a],
    [0xeae4d4, 0x3a8a80], [0xf0c8b8, 0x8a3a4a],
  ];
  const DRESS_HUES = [0x8a2050, 0x1c2438, 0x1d5a44, 0x6e1f2b, 0x2b2f36, 0x7a3a6a, 0xa03a3a, 0x3a4a7a];
  const BLOUSE_HUES = [0xeceef0, 0xe8c6cc, 0x2b3a5a, 0x6a7050, 0xd8dce4, 0xc8a8d0, 0xe8d8b8, 0x4a6a7a];
  const FEM_LEGS = [0x39414f, 0x2b3038, 0x4a4a56, 0x2f3a4a, 0x6a5a48, 0x1c1d22];
  const FEM_SHOES = [0xf2f2f2, 0x2b2b2b, 0xc8a08a, 0x8a3a4a, 0xe0d8c8];
  function femGarment(id, seed) {
    const base = CAT[id];
    if (!base) return null;
    if (id === "sundress") {
      const h = pickBy(SUNDRESS_HUES, seed, 83);
      return recolored(base, { torso: h[0], collar: h[1], arms: h[0], legs: h[0], shoes: pickBy(FEM_SHOES, seed, 84) });
    }
    if (id === "dress") {
      const h = pickBy(DRESS_HUES, seed, 89);
      return recolored(base, { torso: h, collar: tone(h, -0.22), arms: h, legs: h, shoes: 0x16171c });
    }
    if (id === "blouse") {
      const h = pickBy(BLOUSE_HUES, seed, 97);
      return recolored(base, { torso: h, collar: h, arms: h, legs: pickBy(FEM_LEGS, seed, 101), shoes: pickBy(FEM_SHOES, seed, 103) });
    }
    return base;
  }
  // the ordinary-woman roll. ~55% wear something explicitly female, the rest
  // stay PLAIN (a solid shirt + jeans is what most people wear, and a street
  // where every woman is in a dress is its own kind of wrong).
  function femCivvieFit(spec, seed) {
    const roll = rollBy(seed, 109);
    if (roll < 4) return femGarment("sundress", seed);      // a summer dress
    if (roll < 5) return femGarment("blouse", seed);        // a blouse over jeans
    if (roll < 9) return femGarment("dress", seed);         // a day dress
    return null;                                             // (civFit has the rest)
  }
  // archetypes that are "an ordinary person on the street" — the old list had
  // four entries and missed every crowd/tourist/shopper label a spawner uses.
  const CIVVIE_ARCH = {
    "": 1, civilian: 1, resident: 1, tourist: 1, shopper: 1, student: 1,
    pedestrian: 1, local: 1, worker: 1, crowd: 1, beachgoer: 1, jogger: 1,
  };

  // ---- HAIR ------------------------------------------------------------
  // At 30m the back-of-head hair MASS is the single strongest and cheapest sex
  // cue there is — it reads from behind, which no garment detail does. This is
  // the natural place to pick it: the caster already knows sex, age and job,
  // and character.js takes `hairStyle` but deliberately owns no RNG.
  //   CBZ.cityHairStyleFor(spec) → one of character.js's HAIR_STYLES keys: what his people
  // wear at his age (character.js hairPick), unless his work ties it back or shears it.
  const TIED_BACK = /chef|line cook|cook\b|kitchen|nurse|scrubs|doctor|surgeon|paramedic|ambulance|\bems\b|waiter|waitress|server|barista|soldier|military|firefight/i;
  const SHORN = /police|officer|soldier|military|marine|swat|\barmy|troop|sergeant|lieutenant|colonel|sheriff|\bguard\b/i;      // (asked of his kind too: a soldier is often no job but an archetype)
  const served = (spec) => (spec.job || "") + " " + (spec.archetype || "") + " " + (spec.kind || "");
  function hairStyleFor(spec) {
    if (!on("CITY_HAIR_CASTING")) return null;
    spec = spec || {};
    const seed = Math.abs((spec.seed | 0) || 0), band = bandOf(spec), fem = isFem(spec), grown = band === "adult" || band === "teen", coily = spec.heritage ? /^(black|caribbean)$/.test(spec.heritage) : deepSkin(spec.skin);
    if (band === "baby") return "buzz";                       // barely any hair yet
    if (band === "toddler") return pickBy(coily ? ["curly", "buzz", "curly"] : fem ? ["pigtail", "bob", "bob"] : ["crop", "short", "crop"], seed, 131);
    if (grown && fem && (TIED_BACK.test(spec.job || "") || SHORN.test(served(spec)) || spec.cop)) return pickBy(coily ? ["bun", "lowbun", "cornrows", "lowbun"] : ["bun", "lowbun", "ponylow", "pony"], seed, 139);
    if (grown && !fem && (SHORN.test(served(spec)) || spec.cop || spec.kind === "cop" || spec.swat)) return pickBy(["buzz", "fade", "buzz", "crop"], seed, 149);
    if (!CBZ.hairPick) return fem ? "long" : "short";
    const age = spec.age != null && isFinite(spec.age) ? spec.age : { child: 8, preteen: 11, teen: 16 }[band] || 30;
    return CBZ.hairPick({ heritage: spec.heritage, skin: spec.skin, fem: fem, age: age, roll: h32(seed, 141) | 0 });
  }
  CBZ.cityHairStyleFor = hairStyleFor;
  /* THE HEAD GOES WITH THE SKIN. The colour of the hair was dealt without asking whose it
     was, and a side parting to everybody: copper hair, combed flat, on the darkest faces of
     the city. Black and dark brown there, and the cuts such hair is worn in (hairStyleFor).
     And a man may have a beard: not one in a thousand had. */
  function deepSkin(hex) { return hex != null && 0.30 * (hex >> 16 & 255) + 0.59 * (hex >> 8 & 255) + 0.11 * (hex & 255) < 112; }
  /* what he was dealt is one of four (dark brown, brown, black, auburn), and a quarter of the
     fair town was copper-headed. By skin: black and near it on deep and olive skins; on the
     fair ones the browns, and of the last quarter some light brown, some dark blond, some
     auburn. roll 0..1: his own, where in his quarter he fell. */
  CBZ.cityHairColorFor = function (hair, skin, roll) {
    if (deepSkin(skin)) return hair === 0x7a4a2e ? 0x17120f : hair === 0x4a3526 ? 0x241a14 : hair;
    if (hair !== 0x7a4a2e || skin == null) return hair;
    const L = 0.30 * (skin >> 16 & 255) + 0.59 * (skin >> 8 & 255) + 0.11 * (skin & 255), q = roll == null ? 0.2 : roll;
    return L < 172 ? (q < 0.5 ? 0x1c1511 : 0x33241a) : q < 0.36 ? 0x5f4630 : q < 0.72 ? 0x86694a : 0x6b3f28;
  };
  CBZ.cityBeardFor = function (spec) {                       // c.beard for makeCharacter, or nothing (two in five have a day's growth anyway)
    if (!spec || isFem(spec) || bandOf(spec) !== "adult" || spec.cop || spec.kind === "cop" || SHORN.test(served(spec)) || /chef|cook|nurse|doctor|pilot|secret service|butler|valet|president|minister|senator|mayor|official|anchor/i.test(spec.job || "")) return undefined;
    if (spec.heritage && CBZ.heritageBeard) return CBZ.heritageBeard(spec.heritage, spec.seed | 0);
    const k = rollBy(Math.abs(spec.seed | 0), 263); return k < 4 ? "full" : k < 9 ? "boxed" : k < 16 ? "goatee" : k < 21 ? "moustache" : k < 29 ? "stubble" : undefined;
  };

  // ============================================================
  //  CASTING HOOK — what should THIS person be wearing? peds.js (and any
  //  spawner) can adopt the canonical wardrobe with one line:
  //    const fit = CBZ.cityOutfitFor(opts);            // in makePed
  //    if (fit && opts.outfit == null) opts.outfit = fit.colors.torso;
  //  (or pass fit.colors straight into makeCharacter for the full set).
  // ============================================================
  // a JOB you can read at a glance → its uniform. Only trades EVERYBODY
  // recognizes get a fit (the user's rule: paint what you KNOW); every other
  // job stays in street clothes. Specific trades match BEFORE the generic
  // laborer line — the old bare /worker/ regex put office workers in dock
  // hi-vis, which is exactly the "weird clothes" this table retires.
  function jobSeed(job) { let h = 0; for (let i = 0; i < job.length; i++) h = (h * 31 + job.charCodeAt(i)) | 0; return h >>> 0; }
  function jobFit(job) {
    if (!job) return null;
    // specific new uniforms first (they'd otherwise be eaten by broader lines)
    if (/inmate medical|inmate orderly|prison orderly|prison medic/i.test(job)) return CAT.inmate_orderly;
    if (/chapel trustee|inmate chaplain/i.test(job)) return CAT.inmate_chapel;
    if (/prison inmate|\binmate\b|\bconvict\b|\bprisoner\b/i.test(job)) return CAT.inmate;
    if (/prison warden|corrections warden|penitentiary warden|^warden$/i.test(job)) return CAT.warden;
    if (/correctional officer|corrections officer|prison guard|\bjailer\b/i.test(job)) return CAT.corrections;
    if (/\bhunter\b/i.test(job)) return CAT.hunter;
    if (/park ranger|\branger\b/i.test(job)) return CAT.ranger;
    if (/\bhiker\b/i.test(job)) return CAT.hiker;
    if (/farmer|farmhand|rancher|groundskeeper/i.test(job)) return CAT.farmer;
    if (/fisherman|trawlerman|net hand|\bbosun\b|deckhand/i.test(job)) return CAT.fisherman;
    if (/yacht captain|harbourmaster|harbormaster|first mate|\bskipper\b|chief steward|stewardess|\bsteward\b/i.test(job)) return CAT.mariner;
    if (/lifeguard/i.test(job)) return CAT.lifeguard;
    if (/ski patrol/i.test(job)) return CAT.ski_patrol;
    if (/ski instructor|\bskier\b|lift operator/i.test(job)) return CAT.ski;
    if (/ground crew|baggage handler|ramp agent|aircraft marshaller|refueller|catering driver|pushback driver|airfield driver|fuel attendant/i.test(job)) return CAT.groundcrew;
    if (/flight attendant|cabin crew|gate agent|ticket agent/i.test(job)) return CAT.cabincrew;
    if (/\bbartender\b|\bbarkeep\b/i.test(job)) return CAT.bartender;
    if (/cab driver|chauffeur/i.test(job)) return CAT.driver;
    if (/housekeeper|\bnanny\b/i.test(job)) return CAT.housekeeping;
    if (/personal trainer|\bboxer\b/i.test(job)) return CAT.athletic;
    if (/pit crew|crew chief|race mechanic/i.test(job)) return CAT.pitcrew;
    if (/track marshal|gate steward/i.test(job)) return CAT.marshal;
    if (/pro racer|race driver|racing driver|driver for /i.test(job)) return CAT.racer;
    // THE PROTECTIVE DETAIL — one black suit for every body whose job is to
    // stand next to a principal (see CAT.detail). Counter-snipers and bureau
    // field agents are the tactical side: all black, gloved.
    if (/secret service|close protection|bodyguard|protective detail|hired security/i.test(job)) return pinDetail();
    if (/counter-?sniper|intelligence agent|bureau agent/i.test(job)) return CAT.tactical;
    // uniformed police by JOB, not only by kind:"cop" — the President's gate
    // (Uniformed Division), motorcade and checkpoint officers are posted as
    // kind "security" and fell through to a random civilian shirt on re-dress.
    if (/\bdetective\b|plainclothes|plain clothes officer/i.test(job)) return CAT.detective;
    if (/riot (police|squad|officer)|traffic (police|officer|cop|warden)/i.test(job)) return lawFit({ job: job });
    if (/police officer|patrol officer|uniformed division|state trooper|highway patrol/i.test(job)) return CAT.police;
    if (/bank teller|count clerk|loan officer/i.test(job)) return CAT.teller;
    if (/bank manager|pit boss|air traffic controller|yacht broker|receptionist/i.test(job)) return CAT.office;
    if (/cage cashier/i.test(job)) return CAT.waiter || CAT.vendor;
    if (/\bbutler\b/i.test(job)) return CAT.waiter || CAT.vendor;
    if (/\bchef\b|line cook|cook\b|kitchen/i.test(job)) return CAT.chef || CAT.vendor;
    if (/waiter|waitress|server|wait staff|barista/i.test(job)) return CAT.waiter || CAT.vendor;
    if (/mail\s?man|mail carrier|postal|postman|letter carrier/i.test(job)) return CAT.mailman || CAT.hivis;
    if (/pilot|aviator|first officer|flight crew|airline captain/i.test(job)) return CAT.pilot || CAT.office;
    if (/janitor|custodian|cleaner|sanitation/i.test(job)) return CAT.janitor || CAT.security;
    if (/\bvalet\b|parking attendant/i.test(job)) return CAT.valet || CAT.security;
    if (/bus driver|transit|trolley|tram driver/i.test(job)) return CAT.busdriver || CAT.security;
    // casino floor: croupiers/card dealers wear the black-and-whites (the waiter
    // template reads as the classic vest-and-collar dealer). Specific casino
    // terms only, so a street "dealer" (drugs) never trips this. (pit boss keeps
    // the suit via the archetype path — no jobFit here.)
    if (/croupier|card dealer|casino dealer|blackjack dealer|casino floor/i.test(job)) return CAT.waiter || CAT.vendor;
    if (/clerk|cashier|vendor|barber|retail worker|shopkeeper|ticket seller/i.test(job)) return CAT.vendor;
    if (/construction|builder|hardhat|roadwork|quarry worker/i.test(job)) return CAT.construction;
    if (/mechanic|auto shop|garage|chief engineer/i.test(job)) return CAT.coveralls || CAT.construction;
    if (/dock|warehouse|laborer|courier|delivery|yard hand/i.test(job)) return CAT.hivis;
    if (/paramedic|ambulance|\bems\b/i.test(job)) return CAT.ems;
    if (/nurse|scrubs/i.test(job)) return CAT.scrubs;
    if (/doctor|surgeon|physician/i.test(job)) return CAT.doctor;
    if (/firefight/i.test(job)) return CAT.firefighter;
    if (/^(the )?sheriff( of|$)/i.test(job)) return dressed("sheriff:own", CAT.sheriff, { hat: "cowboy:cattleman", capColor: 0xc9b48a, capAccent: 0x3a2615, footwear: "cowboy", name: "The Sheriff's Own Hat", groom: { life: 4, beard: "longstache" }, colors: {} });
    if (/sheriff|deputy/i.test(job)) return CAT.sheriff;
    if (/chief of the general staff/i.test(job)) { pinDetail(); return CAT.service_dress; }
    if (/soldier|military/i.test(job)) return armyFit(job);
    if (/security|guard|bouncer|doorman/i.test(job)) return CAT.security;
    // ELECTED/BENCH OFFICIALS read as suits, not street clothes. vips.js's
    // senator/judge principals carry these exact job strings ("the senator",
    // "holds the bench") and dress through this one wardrobe now — the office
    // row turns into the composed business suit via adultFitFor's bizRecord.
    // THE GOVERNMENT AND THE TOP FLOOR WEAR SUITS, NOT A BLAZER OVER JEANS
    // (the composed business fit's trousers were the street jean): officials
    // the cabinet charcoal, the executive floor and the bar the chalk stripe
    // or navy worsted, the staff the off-the-rack grey or black.
    const sd = jobSeed(job);
    if (/vice president|politician|campaign manager|chief of staff|press secretary|national security adviser|\bminister\b|secretary of|cabinet|\bsenator\b|congress|assembly member|council member|\bmayor\b|governor|ambassador|\bofficial\b/i.test(job)) return roleSuit("official", sd);
    if (/\bjudge\b|holds the bench|magistrate|district attorney|prosecutor|\blawyer\b|attorney|counsel|executive|\bceo\b|chairman|director|banker|bank manager|financier|investor/i.test(job)) return roleSuit("exec", sd);
    if (/\baide\b|staffer|staff assistant|\bsecretary\b|speechwriter|clerk of|press officer|intern|scheduler|analyst/i.test(job)) return roleSuit("staff", sd);
    if (/accountant|office|air traffic controller|yacht broker|receptionist/i.test(job)) return CAT.office;
    return null;
  }
  // THE GATE: age first, everything else after. A child must never reach the
  // cop/gang/job/archetype ladder at all — the ladder has no idea how old
  // anybody is, and that is exactly how a four-year-old ends up in a hi-vis
  // vest. Teens DO run the ladder; their result is vetoed (see minorBanned).
  CBZ.cityOutfitFor = function (spec) {
    buildGangOutfits();
    spec = spec || {};
    const band = bandOf(spec);
    if (band !== "adult" && on("CITY_CHILD_WARDROBE")) {
      const seed = Math.abs((spec.seed | 0) || 0);
      if (band === "teen") {
        const cast = adultFitFor(spec);
        if (cast && !minorBanned(cast)) return cast;   // a teen-appropriate cast stands
        return teenFit(spec, seed);                    // banned, or nothing cast → the teen pool
      }
      const kf = kidFit(spec, band, seed);
      if (kf) return kf;
      // no template available (a stripped catalog) → PLAIN, never an adult fit
      return null;
    }
    const fit = adultFitFor(spec);
    // Country belongs to this issue of the uniform, never the shared catalog.
    if (spec.nation && (fit?.id === "soldier" || fit?.uniform === "general"))
      return Object.assign({}, fit, { nation: spec.nation });
    return fit;
  };
  // Private to the encounter. No civilian is cast into a crew on the
  // basis of their home, their clothing, or their appearance.
  const seaClothes = [
    {cut:"check",torso:0x486a73,collar:0xe5d6bb,legs:0x434733,wear:2,rolled:1,cargo:1,foot:"work",worn:"checktails",hat:"beanie",hatHex:0x3a3d3b},
    {cut:"tee",torso:0xbf8842,collar:0x604936,legs:0x394556,denim:1,wear:2,tr:1,shorts:1,foot:"slipon",worn:"neckrag",wornHex:0x525742},
    {cut:"jersey",num:7,torso:0x445c82,accent:0xe2d5b7,legs:0x74674e,cargo:1,tr:1,wear:1,hat:"ballcap",hatHex:0x77412d},
    {cut:"tank",torso:0xd6c8b1,legs:0x566244,cargo:1,leg:"loose",worn:"belt",foot:"slipon",wear:2},
    {cut:"tee",torso:0x803f39,collar:0xc7b9a1,legs:0x353c40,denim:1,shorts:1,tr:1,wear:2,hat:"bucket",hatHex:0xab9472},
    {cut:"check",torso:0x716950,collar:0x2e383d,legs:0x425164,rolled:1,denim:1,wear:1,worn:"neckrag",wornHex:0x9c553a},
    {cut:"jersey",num:14,torso:0x487263,accent:0xeedcb1,legs:0x313237,tr:1,shorts:1,foot:"slipon",wear:1},
    {cut:"tee",torso:0x343945,legs:0x9e8e6f,leg:"loose",cargo:1,tr:1,worn:"belt",hat:"bandana:mask",hatHex:0x4a5941,wear:2},
    {cut:"tank",torso:0x73795c,legs:0x433934,wear:1,denim:1,worn:"neckrag",wornHex:0xb8a37f,hat:"ballcap",hatHex:0x31435b},
  ];
  function adultFitFor(spec) {
    if (spec.archetype === "skiffCrew") {
      const i = Math.abs(spec.seed | 0) % seaClothes.length;
      return tradeRecord("skiff"+i, {name:"Coastal workwear",tier:"work"}, seaClothes[i], false);
    }
    if (detailJob(spec.job)) return pinDetail();
    if (spec.kind === "cop" || spec.cop) return lawFit(spec);
    if (spec.gang && CAT["gang:" + spec.gang]) return crewFit(spec, Math.abs((spec.seed | 0) || 0));
    const seed = Math.abs((spec.seed | 0) || 0), title = spec.job || "";
    // (who is out for the night is dressed for it, whatever he is by day)
    const a = /clubgoer|club member|vip patron|club girl|out on the town/i.test(title) ? "nightlife" : spec.archetype || "";
    if (/\bjudge\b|magistrate/i.test(title)) return tradeRecord("judge" + (isFem(spec) ? "f" : "m"), { name: "The Robe", tier: "law", who: "the bench", ink: "" }, { cut: "coat", torso: 0x17171a, collar: 0xf0ece0, tie: 1, legs: 0x17171a, foot: isFem(spec) ? "court" : "oxford", worn: "robe+jabot@f0ece0", wornHex: 0x1b1b1f, groom: { life: 4 } }, isFem(spec));
    // the desks that recruit and the men at the top wear their rank, not a jumper
    if (/desk sergeant/i.test(title)) return dressed("rank:sergeant", CAT.police, LAW_RANK.sergeant);
    if (/police commissioner|police chief/i.test(title)) return dressed("rank:chief", CAT.police, LAW_RANK.chief);
    if (/^general$/i.test(title) && CAT.service_dress) { pinDetail(); return CAT.service_dress; }
    if (/army lieutenant|recruiting sergeant/i.test(title)) return dressed("army:desk", CAT.soldier, { kit: undefined, nation: undefined, hat: "beret", capColor: 0x2b3a2a, footwear: "combat", name: "Barrack Fatigues", colors: {} });
    if (spec.vendor || spec.job === "vendor") return tradeFit(spec, seed) || (spec.job !== "vendor" && jobFit(spec.job)) || tradeFit(spec, seed, "keeper of a shop");
    const jf = jobFit(spec.job);
    if (/clubgoer|club member|vip patron|club girl|out on the town/i.test(title)) return tradeFit(spec, seed, "(night)");
    if (a === "military") return armyFit(spec.job, spec.rank);              // (before the trades: a mechanic in the army is a soldier)
    if (a === "dancer" || /\bdancer\b|\bshowgirl\b|\bburlesque\b|\bcabaret\b/i.test(spec.job || "")) return stageFit(spec, seed);
    if (a === "militant" || /\bmilitant\b|\binsurgent\b|\bguerrilla\b|\bterrorist\b/i.test(spec.job || "")) return militantFit(spec, seed);
    // whoever has a row of his own above (an apron, a rig's coveralls, a rag over his face)
    if (a !== "vagrant" && a !== "security") { const t = tradeFit(spec, seed); if (t) return t; }
    if (jf) {
      // An affluent whale with a white-collar job (executive/banker/lawyer/accountant)
      // still dresses upscale (evening gown or colored/DB tailored suit) so spawn and
      // later redress stay visually identical; physical uniforms still win.
      if (spec.affluent && (jf === CAT.office || jf.id === "suit") && a !== "tycoon" && a !== "billionaire" && a !== "oldmoney") {
        if (isFem(spec) && on("CITY_FEM_WARDROBE") && CAT.dress) return femGarment("dress", seed);
        return suitRecord(spec);
      }
      // office/banker/lawyer/analyst is a BUSINESS read — a composed
      // blazer/shirt/tie, not the painted "Office Slacks" slab. Every other
      // job keeps its painted uniform template.
      if (isFem(spec) && (jf === CAT.office || jf.id === "suit" && /^(exec|official|staff)$/.test(jf.uniform || ""))) return herSuit(jf.uniform || "staff", seed);
      if (jf === CAT.office) return bizRecord(spec);
      return jf;
    }
    // a uniformed ARCHETYPE with a job no row names still wears the uniform —
    // this used to return null (random civilian shirt) for every "security"
    // or "military" body posted with an unlisted job string.
    if (a === "security") return CAT.security;

    // sleeping rough. peds.js has three doors into that life (spawnVagrants'
    // camp, aigoals' evictions, cityDealRole) and scenedirector a fourth: one
    // archetype, one wardrobe, dealt off the body's own seed.
    if (a === "vagrant") return roughFit(spec, seed);
    // ---- THE SUITED CROWD: higher archetypes wear VARIED painted suits
    //      (suit|N) so the rich read as bespoke, each one different. The mapping:
    //        mobster/made          → pinstripe
    //        tycoon/old-money      → tux or 3-piece
    //        affluent / upscale    → gown (women) or colored / double-breasted suit (men)
    //        generic boss/exec     → charcoal/navy notch
    //      Desk workers keep the composed blazer+shirt+tie (bizRecord) path. ----
    if (a === "tycoon" || a === "billionaire" || a === "oldmoney") {
      // half wear the apex catalog tux (formal kit), half a varied 3-piece/tux
      // painted suit — so old money isn't a row of identical tuxedos.
      return (seed & 1) ? CAT.tuxedo : suitRecord(spec);
    }
    if (a === "mobster" || a === "made") return suitRecord(spec);    // pinstripe family
    // upscale / affluent elites & wealthy spouses: evening gown for women,
    // colored / double-breasted tailored suit for men — read visually, no label.
    if (spec.affluent || a === "heiress" || a === "mobwife" || a === "mob-wife" ||
        a === "bosswife" || a === "kingpinwife" || a === "tycoonwife" ||
        a === "richwoman" || a === "rich woman") {
      if (isFem(spec) && on("CITY_FEM_WARDROBE") && CAT.dress) return femGarment("dress", seed);
      return suitRecord(Object.assign({}, spec, { affluent: true })); // colored / DB family
    }
    if (a === "boss" || a === "exec") return suitRecord(spec);       // charcoal/navy notch
    // generic desk workers → the COMPOSED suit (blazer + collared shirt + tie).
    if (a === "office" || a === "professional" || a === "businessman" || a === "suit") return isFem(spec) ? herSuit("staff", seed) : bizRecord(spec);
    // ---- STREETWEAR: hustle archetypes cycle through the new painted street
    //      garments so corners aren't all the same tracksuit. Feature-detected —
    //      a missing painter falls back to the flat CAT colors. ----
    if (a === "dealer" || a === "hustler" || a === "cornerkid" || a === "corner" || a === "thug") {
      const street = streetwearFor(seed);
      if (street) return street;
    }
    // ---- NIGHTLIFE: the club crowd. The old line handed CAT.dress to
    //      EVERYBODY with a nightlife archetype — men included, which is how a
    //      bouncer's queue filled up with men in wine-red cocktail dresses.
    //      Women get a varied evening dress; men get the night's own uniform. ----
    if (a === "nightlife" || a === "clubber" || a === "partygoer") return tradeFit(spec, seed, "(night)");
    // ---- ORDINARY WOMEN. The body reads female on its own now (waist box,
    //      hips, stature, gait), so this is REINFORCEMENT: a wider civilian
    //      archetype set, real color variety, and a garment mix that isn't
    //      "everyone in the same pink sundress". ~55% wear something
    //      explicitly female; the rest stay plain, which is also true to life. ----
    if (isFem(spec) && on("CITY_FEM_WARDROBE") && CIVVIE_ARCH[a]) {
      const f = spec.look ? null : femCivvieFit(spec, seed);
      if (f) return f;
    }
    return on("CITY_CIV_WARDROBE") ? civFit(spec, seed) : null;      // everybody else: the street's own clothes, above (off: a flat shirt and jeans)
  }
  // deterministic streetwear pick for the corner archetypes — cycles the new
  // painted ids (and the old tracksuit) so the block reads varied. compFilter
  // logic via CAT presence keeps it crash-proof if an id is absent.
  function streetwearFor(seed) {
    const pool = [CAT.tracksuit, CAT.hoodie, CAT.puffer, CAT.denim_jacket, CAT.varsity]
      .filter(function (r) { return !!r; });
    if (!pool.length) return null;
    return pool[seed % pool.length];
  }

  /* ---- THE LAW AND THE ARMY, BY RANK AND BY JOB ---------------------------------------
     The department has rungs (police.js COP_LADDER) and nobody could see one: a
     chief stood on his step dressed as a rookie. What he is, is on him now:
     stripes, a white shirt, a dress coat with stars. And by the job he is on:
     a yellow vest at a crossing, plates and a visor at a riot. The army's kit
     by role is entities/combatkit.js's; this says which role a job is. */
  const LAW_RANK = {
    corporal:   { colors: { rank: "corporal" } },
    sergeant:   { colors: { rank: "sergeant" } },
    lieutenant: { capColor: 0x17223c, colors: { rank: "lieutenant", torso: 0xeef0f2, arms: 0xeef0f2, collar: 0xeef0f2 } },
    captain:    { hat: "peaked:captain", capColor: 0x17223c, colors: { rank: "captain", torso: 0xeef0f2, arms: 0xeef0f2, collar: 0xeef0f2 } },
    chief:      { hat: "peaked:captain", capColor: 0x141c33, duty: undefined, badge: true, footwear: "oxford", colors: { rank: "chief", torso: 0x18213c, arms: 0x18213c, collar: 0xf1f2ec, legs: 0x18213c } },
  };
  const _law = Object.create(null);
  function dressed(key, base, over) { return _law[key] || (_law[key] = Object.assign({}, base, over, { colors: Object.assign({}, base.colors, over.colors) })); }
  function lawFit(spec) {
    if (spec.swat) return CAT.swat;
    const job = spec.job || "";
    if (/sheriff|deputy/i.test(job)) return CAT.sheriff;                 // (a county man is sworn in like any other, and is not in city blue)
    if (/\briot\b/i.test(job)) return dressed("riot", CAT.police, { hat: "riot", capColor: 0x14161b, worn: "riotgear", colors: { torso: 0x20242c, arms: 0x20242c, legs: 0x1b1e25, collar: 0x14171c, gloves: 0x121417 } });
    if (/traffic|crossing|school patrol/i.test(job)) return dressed("traffic", CAT.police, { capColor: 0xeef0f2, worn: "hivest", colors: { gloves: 0xeef0f2 } });
    // (nobody's shift is one picture: short sleeves by half of them, a cap, a jersey over the vest, a storm jacket)
    if (!spec.rank || spec.rank === "officer") { const k = h32(Math.abs((spec.seed | 0) || 0), 293) % 4; if (k === 1) return dressed("cop:short", CAT.police, { colors: { short: 1, rank: "officer" } }); if (k === 2) return dressed("cop:cap", CAT.police, { hat: "ballcap", capColor: 0x17223c, colors: { short: 1, rank: "officer", torso: 0x1c2740, arms: 0x1c2740, collar: 0x1c2740 } }); if (k === 3) return dressed("cop:storm", CAT.police, { hat: "beanie:fisher", capColor: 0x17223c, worn: "workfront", wornHex: 0x1b2a4a, colors: { rank: "officer", torso: 0x1b2a4a, arms: 0x1b2a4a, collar: 0x1b2a4a, gloves: 0x14161b } }); }
    const R = LAW_RANK[spec.rank];
    return R ? dressed("rank:" + spec.rank, CAT.police, R) : CAT.police;
  }
  function armyFit(job, rank) {
    const t = (job || "") + " " + (rank || "");
    if (/\bgeneral\b|admiral/i.test(t)) { pinDetail(); return CAT.service_dress; }
    if (/medic|corpsman/i.test(t)) return dressed("army:medic", CAT.soldier, { kit: "medic" });
    if (/gunner/i.test(t)) return dressed("army:gunner", CAT.soldier, { kit: "gunner" });
    if (/sniper|marksman/i.test(t)) return dressed("army:marksman", CAT.soldier, { kit: "marksman" });
    if (/lieutenant|captain|major|colonel|commanding|commander|officer/i.test(t)) return dressed("army:officer", CAT.soldier, { kit: "officer" });
    if (/military police|gate|sentry|checkpoint|honou?r guard/i.test(t)) return dressed("army:mp", CAT.soldier, { kit: undefined, nation: undefined, hat: "beret", capColor: 0x7a1a20, duty: "security", footwear: "combat", colors: { belt: 0xe6e4dc, gloves: 0xe6e4dc } });
    if (/mechanic|ground crew|deck|fuel|loader|driver/i.test(t)) return dressed("army:crew", CAT.coveralls, { hat: "milcap", capColor: 0x44503a, worn: "toolbelt", name: "Motor Pool Overalls", colors: { torso: 0x4a5238, arms: 0x4a5238, legs: 0x4a5238, collar: 0x3a4030, clean: 1 } });
    if (/pilot|aviator|aircrew/i.test(t)) return dressed("army:pilot", CAT.coveralls, { hat: "milcap", capColor: 0x3f4a38, worn: undefined, footwear: "combat", name: "Flight Suit", kit: { shades: "aviator" }, colors: { torso: 0x5a6246, arms: 0x5a6246, legs: 0x5a6246, collar: 0x454c36, gloves: 0x5b5340, clean: 1 } });
    return CAT.soldier;
  }

  /* ---- THE STAGE ---------------------------------------------------------------------
     Owner: "make all outfits of all roles ... strippers". Dancers in this city are
     on a stage, in costume: feathers, a top hat and tails, fringe, white boots,
     metal cloth. Glamour and never undress (clothes.js PAINT.stage), adults only.
     Asked for with job "dancer" / "showgirl" / "go-go dancer" / "burlesque" or
     { archetype: "dancer" }. */
  const RUBY = 0xb3122e, EMERALD = 0x0f7a54, SAPPHIRE = 0x1e3fae, GOLD = 0xd9a93a, SILVER = 0xc3c9d4, PINK = 0xe2478f, NOIR = 0x17181c, IVORY = 0xf2ece0;
  const STAGE_F = [
    { cut: "revue", torso: RUBY, accent: GOLD, legs: 0x8e1226, shoes: GOLD, worn: "feathers", wornHex: RUBY, hat: "plume", hatHex: GOLD, hatAcc: RUBY, gloves: RUBY, hair: "bun" },
    { cut: "revue", torso: SAPPHIRE, accent: SILVER, legs: 0x1b3796, shoes: SILVER, worn: "feathers", wornHex: IVORY, hat: "plume", hatHex: SILVER, hatAcc: IVORY, gloves: IVORY, hair: "bun" },
    { cut: "cabaret", torso: RUBY, coat: NOIR, accent: GOLD, legs: 0x232226, worn: "tailcoat", wornHex: NOIR, hat: "tophat", hatHex: NOIR, hatAcc: RUBY, gloves: IVORY, hair: "long" },
    { cut: "cabaret", torso: NOIR, coat: EMERALD, accent: SILVER, legs: 0x232226, worn: "tailcoat", wornHex: EMERALD, hat: "tophat", hatHex: EMERALD, hatAcc: NOIR, gloves: NOIR, hair: "curly" },
    { cut: "flapper", torso: GOLD, accent: NOIR, legs: 0x201e22, worn: "fringe", wornHex: GOLD, hat: "plume:one", hatHex: GOLD, hatAcc: NOIR, gloves: NOIR, hair: "bob" },
    { cut: "flapper", torso: EMERALD, accent: SILVER, legs: 0x201e22, shoes: SILVER, worn: "fringe", wornHex: EMERALD, hat: "plume:one", hatHex: SILVER, hatAcc: IVORY, gloves: IVORY, hair: "bob" },
    { cut: "gogo", torso: PINK, accent: 0xf28c1e, legs: 0x6b4a40, shoes: IVORY, worn: "swing", wornHex: PINK, foot: "cowboy", hair: "long" },
    { cut: "gogo", torso: 0x1aa3b8, accent: 0xf2c21e, legs: 0x5a4a48, shoes: IVORY, worn: "swing", wornHex: 0x1aa3b8, foot: "cowboy", hair: "bob" },
    { cut: "disco", torso: SILVER, accent: 0x7b3fd0, legs: SILVER, shoes: SILVER, foot: "cowboy", hair: "curly" },
  ];
  const STAGE_M = [
    { cut: "show", torso: GOLD, accent: NOIR, legs: NOIR, hat: "tophat", hatHex: NOIR, hatAcc: GOLD, gloves: IVORY },
    { cut: "show", torso: RUBY, accent: NOIR, legs: NOIR, hat: "trilby", hatHex: NOIR, hatAcc: RUBY },
    { cut: "disco", torso: 0x5a2fb0, accent: GOLD, legs: 0x5a2fb0, shoes: IVORY, foot: "cowboy", hair: "afro" },
  ];
  const _stage = Object.create(null);
  function stageFit(spec, seed) {
    const fem = isFem(spec), L = fem ? STAGE_F : STAGE_M, i = h32(seed, 227) % L.length, R = L[i], key = (fem ? "f" : "m") + i;
    return _stage[key] || (_stage[key] = {
      id: "stage", name: fem ? "Revue Costume" : "Showman's Sequins", tier: "fit", who: "the stage", price: 0, drip: 8, footwear: R.foot || (fem ? "court" : "oxford"), worn: R.worn, wornHex: R.wornHex,
      cap: !!R.hat, hat: R.hat, capColor: R.hatHex, capAccent: R.hatAcc,
      colors: { cut: R.cut, torso: R.torso, coat: R.coat, arms: R.coat != null ? R.coat : R.torso, collar: R.torso, accent: R.accent, legs: R.legs, shoes: R.shoes != null ? R.shoes : R.torso === GOLD ? GOLD : NOIR, gloves: R.gloves },
      groom: { hair: R.hair, lip: fem ? 0xa3172b : undefined },
    });
  }

  /* ---- THE MEN OUT OF THE DESERT ---------------------------------------------------
     Owner: "make all outfits of all roles ... terrorists etc etc". A militant is
     told from a soldier by what does not match: a camouflage shirt over work
     trousers, a long pale shirt under a black rig, a carrier with somebody else's
     fit; a face you cannot see. No nation's flag, no faith's sign, no writing:
     they are nobody's in particular. They are met from a car, far off or in its
     headlights, so each has one pale thing that takes the light (the head cloth,
     the long shirt, brass) next to something black. Asked for with
     { archetype: "militant" } (or a job that says so); the man they listen to
     with job "militant commander". */
  const SAND = 0xd9caa0, BONE = 0xcfc3a4, SOOT = 0x1b1b1c;
  const MILITANTS = [
    { cut: "shirt", torso: 0xb9ab86, collar: 0x4c4a38, legs: 0x9d9071, worn: "rigshirt", hat: "shemagh:veil", hatHex: 0x4a4236, foot: "slipon" },
    { cut: "camo", torso: 0x84764f, legs: 0x3b3e35, worn: "rig", hat: "balaclava", hatHex: SOOT, foot: "combat", gloves: 0x24231f },
    { cut: "field", torso: 0x565a3e, collar: SOOT, legs: 0x9a8a62, legsCamo: 1, worn: "belts", hat: "shemagh:veil", hatHex: SAND, foot: "work" },
    { cut: "tee", torso: 0x7c3f33, legs: 0x6d6a4a, legsCamo: 1, worn: "rig", hat: "bandana:mask", hatHex: SOOT, hatAcc: SOOT, foot: "work" },
    { cut: "field", torso: 0x26272a, collar: 0x5a5448, legs: 0x2b2c24, worn: "carrier", hat: "balaclava", hatHex: 0xb7a67c, foot: "combat", gloves: 0x24231f },
    { cut: "shirt", torso: 0x4f5648, collar: SOOT, legs: 0x4a4334, worn: "cloak", hat: "shemagh", hatHex: BONE, foot: "combat", beard: 1 },
    { cut: "camo", torso: 0x6a6c4a, legs: 0x8c7a56, worn: "belts", hat: "headband", hatHex: SOOT, foot: "work", beard: 1, hair: "long" },
    { cut: "field", torso: 0x8b7a55, collar: 0xb9b19a, legs: 0x3f4248, worn: "carrier", hat: "shemagh:veil", hatHex: 0x8c3b2c, foot: "sneaker" },
  ];
  // the man they listen to: a beret, a long coat, dark glasses, a grey beard
  const COMMANDER = { cut: "field", torso: 0x4a4c38, collar: SOOT, legs: 0x4a4c38, worn: "longcoat+coatfront", wornHex: 0x4a4c38, hat: "beret", hatHex: 0x5a1f1f, foot: "combat", shades: 1, beard: 1, beardHex: 0x8d877b, gloves: 0x1c1b19 };
  const _mil = Object.create(null);
  function militantFit(spec, seed) {
    const lead = /commander|leader|emir/i.test(spec.job || ""), i = h32(seed, 223) % MILITANTS.length, R = lead ? COMMANDER : MILITANTS[i], man = !isFem(spec), key = (lead ? "c" : i) + (man ? "m" : "f");
    return _mil[key] || (_mil[key] = {
      id: "militant", name: lead ? "Field Commander's Coat" : "Desert Irregulars", tier: "law", who: "the men out of the desert", price: 0, drip: 0, footwear: R.foot, worn: R.worn, wornHex: R.wornHex,
      cap: true, hat: R.hat, capColor: R.hatHex, capAccent: R.hatAcc, kit: R.shades ? { shades: true } : undefined,
      colors: { cut: R.cut, torso: R.torso, arms: R.torso, collar: R.collar != null ? R.collar : tone(R.torso, -0.3), legs: R.legs, legsCamo: R.legsCamo, shoes: 0x3a2c1f, gloves: R.gloves },
      groom: man && R.beard ? { beard: "full", beardHex: R.beardHex, hair: R.hair } : undefined,
    });
  }

  /* ---- WHO HAD NO CLOTHES OF HIS OWN --------------------------------------------------
     Owner: "make all outfits of all roles in gang city much much better ... everything
     realer". Of the trades written anywhere in the two worlds ninety-eight fell through
     every row of this file (tanker drivers, collectors, burglars, maids, a DJ) and wore
     a plain shirt and jeans, as did every man in the street who was nobody; and every
     keeper of every shop was one man in a red shirt and a white apron. A row here: who
     (asked of his job, his shop's kind and his archetype), what he wears (clothes.js
     PAINT.trade: cut, cloth, wear), what hangs on him (wornkit), what the work or the
     life has done to him (charGroom). One record a row and a cut, made once, so
     everybody dealt the same shares his atlas and his cloth in the crowd's sets. */
  const DENIM = 0x33475f, KHAKI = 0xa89468, SLATE = 0x2f343c, SMOKE = 0x3a3d44, CREAMY = 0xe9e4d4, INKY = 0x17181c;
  const TOUGH = { life: 5, hair: "buzz" }, ROUGHF = { life: 2, teeth: "bad" }, WEATHER = { life: 4, beard: "full" }, CLEAN = {};
  const TRADES = [
    /* ---- THE NIGHT. Whoever is out is dressed for it: sequins, silk, leather, net, fur, open
       collars. Glamour, never undress; grown people only. */
    { re: /^\(night\)/, name: "Out for the Night", who: "the night crowd", tier: "fit", m: [
      { cut: "shirt", open: 1, long: 1, shine: 1, print: 9, torso: 0x8a1f2a, accent: 0x3a0c12, legs: BLACKJ, leg: "slim", foot: "loafer", shoes: 0x17181c, worn: "belt+chain" },
      { cut: "leathj", torso: 0x17181c, collar: 0xf0ece0, legs: BLACKJ, leg: "skinny", foot: "combat", shoes: 0x17181c, worn: "chain", groom: { beard: "stubble" } },
      { cut: "blazer", print: 7, torso: 0x24346a, collar: 0x17181c, legs: BLACKJ, leg: "slim", foot: "oxford", shoes: 0x17181c },
      { cut: "mesh", torso: 0x17181c, legs: 0x3a3d44, leg: "skinny", foot: "combat", shoes: 0x17181c, worn: "chains", groom: { hair: "buzz" } },
      { cut: "shirt", open: 1, long: 1, print: 6, torso: 0xf0ece0, accent: 0x2f8fa0, collar: 0xd8553a, legs: 0xf0ebe0, leg: "slim", foot: "loafer", worn: "hem+chain" },
      { cut: "bomber", print: 1, torso: 0x17181c, accent: 0xc9302c, collar: 0xe8b83a, legs: BLACKJ, leg: "skinny", foot: "sneaker", shoes: 0xf0eee8, worn: "chain" },
      { cut: "waist", torso: 0x5a1f4a, collar: 0x17181c, brass: 1, legs: 0x17181c, leg: "slim", foot: "oxford", worn: "chain", hat: "trilby", hatHex: 0x17181c, hatAcc: 0x8a2f6a }], f: [
      { cut: "slip", print: 7, torso: 0xc9a13e, accent: 0xf0d890, len: 0.32, foot: "platform", shoes: 0xc9a13e, worn: "handbag", wornHex: 0x2a2320, groom: { hair: "long", lip: 0xa3172b } },
      { cut: "slip", shine: 1, torso: 0x8a1220, accent: 0x8a1220, len: 0.52, flare: 1.04, foot: "platform", shoes: 0x17181c, worn: "furshrug", wornHex: 0xe8e2d6, groom: { hair: "bun", lip: 0xa3172b } },
      { cut: "leathj", torso: 0x17181c, collar: 0xe2478f, legs: 0x17181c, legg: 1, shine: 1, leg: "legg", foot: "platform", shoes: 0x17181c, groom: { hair: "long", lip: 0x8a1f4a } },
      { cut: "crop", long: 1, print: 7, torso: 0xb9bec6, accent: 0xf0f2f6, skirtc: 0x17181c, tights: 1, legs: 0x1c1a1e, len: 0.30, flare: 1.10, foot: "platform", shoes: 0xb9bec6, worn: "chain", groom: { hair: "bob", lip: 0x9a2733 } },
      { cut: "slip", print: 7, torso: 0x1f6a5a, accent: 0x7fd0b8, len: 0.30, foot: "platform", shoes: 0x1f6a5a, groom: { hair: "curly", lip: 0xa3172b } },
      { cut: "mesh", torso: 0x17181c, skirtc: 0x8a1f4a, tights: 1, legs: 0x1c1a1e, len: 0.28, flare: 1.5, foot: "platform", shoes: 0x17181c, worn: "chains", groom: { hair: "pony", lip: 0x5a1a4a } },
      { cut: "blazer", print: 7, torso: 0xe2478f, collar: 0x17181c, legs: 0x17181c, legg: 1, leg: "legg", foot: "platform", shoes: 0xe2478f, groom: { hair: "long", lip: 0xc0304a } }] },
    { re: /\bpimp\b|procurer/, name: "Velvet and Fur", hard: 1, who: "who runs the corner", tier: "money", ink: "", m: [
      { cut: "suit", torso: 0x5a2a7a, collar: 0xe8c84a, accent: 0x17181c, legs: 0x5a2a7a, leg: "loose", foot: "platform", shoes: 0xf0ece0, worn: "furcoat+chains", wornHex: 0x6a3a8a, hat: "cowboy:tele", hatHex: 0x5a2a7a, hatAcc: 0xe8c84a, shades: 1, groom: { teeth: "gold", beard: "goatee" } }] },
    { re: /arch:(dealer|hustler|corner|cornerkid)\b|drug dealer/, name: "Corner Clothes", who: "the corner", tier: "street", ink: "block", m: [
      { cut: "hoody", mark: 10, up: 1, torso: 0x2a2c31, accent: 0xc9a13e, legs: 0x24344d, denim: 1, leg: "baggy", foot: "sneaker", shoes: 0xf0eee8, worn: "gilet", wornHex: 0x7a1f2a, hat: "hood", hatHex: 0x2a2c31 },
      { cut: "jersey", num: 34, torso: 0x5a3a8a, accent: 0xf0c23a, collar: 0x17181c, legs: 0x17181c, leg: "baggy", foot: "sneaker", shoes: 0xf0eee8, worn: "longhem", hat: "ballcap:snap", hatHex: 0x17181c },
      { cut: "bomber", torso: 0x3a4a32, collar: 0xf0ece0, accent: 0x20281a, legs: 0x3a5a86, denim: 1, leg: "baggy", foot: "work", shoes: 0xb8894a, worn: "bumbag", wornHex: 0x17181c, hat: "beanie", hatHex: 0x17181c },
      { cut: "track", torso: 0x17181c, accent: 0xe8e6e0, legs: 0x17181c, leg: "loose", foot: "sneaker", shoes: 0xf0eee8, worn: "bumbag+chain", wornHex: 0x2f5a4a, groom: { hair: "cornrows" } },
      { cut: "tee", mark: 9, torso: 0xf0ece0, accent: 0x17181c, legs: 0x6b7076, leg: "baggy", foot: "sneaker", shoes: 0xc0392b, worn: "longhem+chain", hat: "ballcap:back", hatHex: 0xc0392b, groom: { teeth: "gold" } }], f: [
      { cut: "crop", mark: 13, torso: 0x17181c, accent: 0xe2478f, legs: 0x8a8d92, leg: "loose", foot: "sneaker", shoes: 0xf0eee8, worn: "bumbag", wornHex: 0xe2478f, hat: "ballcap:snap", hatHex: 0x17181c, groom: { hair: "pony" } },
      { cut: "hoody", mark: 11, torso: 0x5a3a8a, accent: 0xf0c23a, legs: 0x17181c, legg: 1, leg: "legg", foot: "sneaker", shoes: 0xf0eee8, worn: "hem", groom: { hair: "bun" } }] },
    // ---- those one crosses the street for
    { re: /tweaker|addict|junkie/, name: "Somebody Else's Clothes", who: "the ones who never sleep", tier: "street", ink: "dots", m: [
      { cut: "hood", torso: 0x57534a, collar: 0xb7ae98, legs: 0x46515f, denim: 1, wear: 3, foot: "sneaker", shoes: 0x8a867a, groom: { life: 2, teeth: "bad", hair: "long", beard: "stubble", stoop: 0.12 } },
      { cut: "tank", torso: 0xcbc3ad, legs: 0x3d4048, wear: 3, foot: "slipon", shoes: 0x55504a, groom: { life: 2, teeth: "bad", hair: "buzz", stoop: 0.10 } },
      { cut: "hoodie", torso: 0x4b3a45, legs: 0x3a3d44, wear: 3, foot: "sneaker", shoes: 0x6b675c, hat: "beanie", hatHex: 0x2c3a33, groom: { life: 2, teeth: "bad", beard: "stubble", stoop: 0.12 } }], f: [
      { cut: "hood", torso: 0x6a4d5b, collar: 0xb7ae98, legs: 0x46515f, denim: 1, wear: 3, foot: "sneaker", shoes: 0x8a867a, groom: { life: 2, teeth: "bad", hair: "long", stoop: 0.10 } },
      { cut: "tank", torso: 0xbcb4a4, legs: 0x2f3138, wear: 3, foot: "slipon", shoes: 0x55504a, groom: { life: 2, teeth: "bad", hair: "bob", stoop: 0.08 } }] },
    { re: /burglar|housebreaker|prowler/, name: "Night Work", hard: 1, who: "the ones who come in by the window", tier: "street", ink: "", m: [
      { cut: "knit", torso: 0x1a1c21, legs: 0x202329, cargo: 1, wear: 1, foot: "sneaker", shoes: 0x141518, hat: "beanie", hatHex: 0x121317, gloves: 0x141517, worn: "rucksack", groom: { beard: "stubble" } },
      { cut: "hoodie", up: 1, torso: 0x22262c, legs: 0x1c1f25, wear: 1, foot: "sneaker", shoes: 0x141518, hat: "hood:mask", hatHex: 0x22262c, hatAcc: 0x3a3d42, gloves: 0x141517, worn: "rucksack" }] },
    { re: /terror attacker|gunman|bomber/, name: "Black, and Loaded", hard: 1, who: "whoever has come to do it", tier: "law", ink: "", m: [
      { cut: "hoodie", up: 1, torso: 0x23241f, legs: 0x33352c, cargo: 1, wear: 2, foot: "combat", hat: "balaclava", hatHex: 0x151513, gloves: 0x1b1b19, worn: "carrier" },
      { cut: "work", torso: 0x3c3a2c, collar: 0x1b1b1c, accent: 0x2a2a22, legs: 0x2b2c24, wear: 2, foot: "combat", hat: "shemagh:veil", hatHex: 0x5a5140, gloves: 0x1b1b19, worn: "belts" }] },
    { re: /mugger|\brobber|\bcriminal\b|carjacker|arch:thug\b|getaway/, name: "Hood and Rag", hard: 1, who: "whoever waits in the doorway", tier: "street", ink: "teardrop", m: [
      { cut: "hoodie", up: 1, torso: 0x24262c, legs: 0x2b3442, denim: 1, wear: 2, foot: "sneaker", shoes: 0x17181b, hat: "hood:mask", hatHex: 0x24262c, hatAcc: 0x5a1f22, gloves: 0x1b1b19, groom: { life: 5 } },
      { cut: "work", torso: 0x2b2420, collar: 0x6b675c, accent: 0x17150f, legs: 0x23272e, wear: 2, foot: "combat", hat: "beanie", hatHex: 0x17181c, groom: { life: 5, beard: "stubble" } },
      { cut: "hood", torso: 0x3a4038, collar: 0x8a8474, legs: 0x343c49, denim: 1, wear: 2, foot: "sneaker", shoes: 0x2b2b2b, hat: "ballcap", hatHex: 0x1f2420, groom: { life: 5, beard: "goatee" } },
      { cut: "tank", torso: 0x3a3c42, legs: 0x4a4a3a, cargo: 1, wear: 2, foot: "work", hat: "bandana:mask", hatHex: 0x17181c, hatAcc: 0x17181c, groom: TOUGH }], f: [
      { cut: "hoodie", up: 1, torso: 0x2c2a33, legs: 0x23262c, wear: 1, foot: "sneaker", shoes: 0x17181b, hat: "hood", hatHex: 0x2c2a33, gloves: 0x1b1b19, groom: { life: 5, hair: "pony" } }] },
    { re: /loan shark/, name: "Camel and Gold", hard: 1, who: "who lends it to you", tier: "money", m: [
      { cut: "coat", torso: 0x9c7a49, collar: 0x201a17, legs: 0x26221f, foot: "loafer", shoes: 0x3a2114, worn: "longcoat", shades: 1, gloves: 0x2a1c12, groom: { beard: "goatee" } }] },
    { re: /\bhitman\b|contract killer|hired killer|assassin/, name: "Grey Mackintosh", hard: 1, who: "nobody you would remember", tier: "street", ink: "", m: [
      { cut: "coat", torso: 0x6c6a62, collar: 0x1b1c20, legs: 0x26282d, leg: "slim", foot: "oxford", worn: "longcoat", hat: "fedora", hatHex: 0x34332f, hatAcc: 0x17181c, gloves: 0x111214, shades: 1, groom: { life: 1 } },
      { cut: "coat", torso: 0x24262c, collar: 0x3a3d44, legs: 0x1c1d22, foot: "oxford", worn: "longcoat", gloves: 0x111214, groom: { hair: "buzz", life: 4 } }] },
    { re: /collector|\bmuscle\b|enforcer|holding your people|\bheavy\b/, name: "Black Leather", who: "who comes for it", tier: "street", ink: "block", m: [
      { cut: "coat", torso: 0x1b1a1c, collar: 0x5a1f24, legs: 0x23252b, foot: "combat", worn: "longcoat", gloves: 0x0f1012, groom: TOUGH },
      { cut: "work", torso: 0x1f1c1c, collar: 0x8d9095, accent: 0x2c2826, legs: 0x2b3340, denim: 1, wear: 1, foot: "combat", gloves: 0x0f1012, groom: { life: 5, hair: "buzz", beard: "goatee" } },
      { cut: "leathj", torso: 0x17181c, collar: 0x8a8f96, legs: 0x2b3340, denim: 1, leg: "slim", foot: "combat", gloves: 0x0f1012, hat: "flatcap", hatHex: 0x26282d, groom: { beard: "full", life: 5 } }] },
    { re: /\bbiker\b/, name: "Road Leathers", hard: 1, who: "whoever rides", tier: "street", ink: "trad", m: [
      { cut: "work", torso: 0x1d1a19, collar: 0x8f8b82, accent: 0x2c2826, legs: DENIM, denim: 1, wear: 2, foot: "combat", hat: "headband", hatHex: 0x7a2a22, groom: { life: 4, beard: "full", hair: "long" } },
      { cut: "tee", torso: 0x26282c, mark: 9, accent: 0xb87a3a, legs: 0x2a3340, denim: 1, wear: 2, foot: "combat", hat: "bandana", hatHex: 0x7a1f1f, worn: "cut", groom: { life: 4, beard: "full" } }], f: [
      { cut: "work", torso: 0x1d1a19, collar: 0x7a2a22, accent: 0x2c2826, legs: 0x23262c, wear: 1, foot: "combat", groom: { hair: "long" } }] },
    { re: /drifter|hitchhiker/, name: "Roadside Layers", who: "whoever is on his way", tier: "street", m: [
      { cut: "work", torso: 0x5b4a34, collar: 0x8a8474, accent: 0x7a6a4c, legs: 0x4a4a3f, wear: 2, dust: 1, foot: "work", hat: "cowboy:old", hatHex: 0x5f4e38, worn: "bedroll", groom: { life: 2, beard: "full", hair: "long" } }], f: [
      { cut: "hood", torso: 0x5a5f48, collar: 0x9a937e, legs: 0x46515f, denim: 1, wear: 2, dust: 1, foot: "work", worn: "rucksack", groom: { life: 2, hair: "pony" } }] },
    /* ---- THE COUNTRY (src/frontier, and whoever comes from there). Hats by trade, boots with
       a heel, cloth the sun has had. */
    { re: /\bmayor\b/, name: "Mayor's Good Coat", who: "the mayor", tier: "money", ink: "", m: [
      { cut: "suit", torso: 0x6a5a44, collar: 0xf2ede0, accent: 0x7a2432, legs: 0x4a4034, foot: "cowboy", shoes: 0x3a2416, hat: "cowboy:boss", hatHex: 0xd9d2c0, hatAcc: 0x3a2615, groom: { life: 4, beard: "moustache" } },
      { cut: "suit", torso: 0x3a4658, collar: 0xe9e6dc, accent: 0xb8923a, legs: 0x3a4658, foot: "cowboy", shoes: 0x2a1a10, hat: "cowboy:cattleman", hatHex: 0x4a4038, hatAcc: 0x1b1a19, groom: { life: 4 } }], f: [
      { cut: "suit2", torso: 0x7a3b33, collar: 0xf4f0e6, accent: 0xd8b04c, skirt: 1, legs: 0x2a2326, foot: "court", hat: "cowboy:lady", hatHex: 0xe2d8c4, hatAcc: 0x7a3b33, groom: { hair: "bob" } },
      { cut: "suit2", torso: 0x2f5a4c, collar: 0xf4ecdc, accent: 0xd8b04c, legs: 0x3a3630, foot: "court", groom: { hair: "bun" } }] },
    { re: /preacher|\bpastor|reverend|\bpriest|chaplain/, name: "Preacher's Black", who: "the pulpit", tier: "work", ink: "", m: [
      { cut: "coat", torso: 0x1b1b1e, collar: 0xe9e6dc, legs: 0x1b1b1e, foot: "work", shoes: 0x17130f, worn: "longcoat", hat: "cowboy:flat", hatHex: 0x17171a, hatAcc: 0x35353a, groom: { life: 4, beard: "full" } }], f: [
      { cut: "frock", torso: 0x1f2024, collar: 0xf2f0e8, foot: "court", groom: { hair: "bun", life: 4 } }] },
    { re: /country doctor|town doctor|\bvet\b|veterinar/, name: "Doctor on the Road", who: "the doctor", tier: "work", ink: "", m: [
      { cut: "waist", torso: 0x5a4a38, collar: 0xe9e6dc, accent: 0x3a4a5a, tie: 1, rolled: 1, legs: 0x3f3a34, foot: "work", hat: "cowboy:pinch", hatHex: 0x6b5a45, hatAcc: 0x2a1c12, worn: "satchel+steth", groom: { life: 4, beard: "goatee" } }], f: [
      { cut: "shirt", torso: 0xb9cfe0, long: 1, legs: 0x5a4a38, foot: "work", worn: "satchel+steth", groom: { hair: "pony" } }] },
    { re: /rancher|ranch hand|cattle|stockman|cowhand|cowboy|wrangler|drover|horse (dealer|breaker)/, name: "Ranch Clothes", who: "the ranch", tier: "work", m: [
      { cut: "western", torso: 0x8a6a48, collar: 0x5a7a94, legs: DENIM, denim: 1, wear: 2, dust: 1, foot: "cowboy", shoes: 0x5a3820, hat: "cowboy:cattleman", hatHex: 0x8a6a44, hatAcc: 0x3a2615, worn: "buckle", gloves: 0xa9824a, groom: { life: 4, beard: "longstache" } },
      { cut: "check", torso: 0x5a6f86, collar: 0xd8d2c0, legs: 0x3a4658, denim: 1, wear: 2, dust: 1, foot: "cowboy", shoes: 0x4a2f1c, hat: "straw:cattleman", hatHex: 0xd6bd84, hatAcc: 0x3a2615, worn: "checktails", groom: { life: 4, beard: "stubble" } },
      { cut: "work", torso: 0x6b5236, collar: 0xa8332b, accent: 0x8a7a58, legs: DENIM, denim: 1, wear: 2, dust: 1, foot: "cowboy", shoes: 0x3a2416, hat: "cowboy:gus", hatHex: 0x5a4632, hatAcc: 0x2a1c12, groom: { life: 4, beard: "full" } },
      { cut: "shirt", torso: 0xb9a682, long: 1, legs: 0x4a4334, wear: 2, dust: 1, foot: "cowboy", shoes: 0x5a3820, hat: "cowboy:old", hatHex: 0x77603f, worn: "buckle", groom: { life: 4 } }], f: [
      { cut: "check", torso: 0x8a3b3a, collar: 0xe9e4d4, legs: DENIM, denim: 1, wear: 1, foot: "cowboy", shoes: 0x6a4426, hat: "cowboy:lady", hatHex: 0xc9b08a, hatAcc: 0x7a2f35, worn: "checktails", groom: { hair: "pony" } },
      { cut: "western", torso: 0x7a5a3c, collar: 0xe2d8c4, legs: 0x3a4658, denim: 1, wear: 1, foot: "cowboy", shoes: 0x4a2f1c, hat: "straw:lady", hatHex: 0xdcc890, hatAcc: 0x2f5a4c, worn: "buckle", groom: { hair: "long" } }] },
    { re: /\bfarmer\b|farm ?hand|apple picker|orchard|\bpicker\b/, name: "Field Clothes", who: "the fields", tier: "work", m: [
      { cut: "check", torso: 0x4f6a45, collar: 0xd8d2c0, legs: DENIM, denim: 1, wear: 2, dust: 1, foot: "work", hat: "straw:old", hatHex: 0xc0a468, worn: "checktails", groom: { life: 4, beard: "moustache" } },
      { cut: "braces", torso: 0xb9a682, accent: 0x7a4a2c, legs: 0x4a4f42, wear: 2, dust: 1, foot: "work", hat: "ballcap:trucker", hatHex: 0x4a6a3a, hatAcc: 0xe9e4d4, groom: { life: 4, beard: "stubble" } },
      { cut: "shirt", torso: 0x7d95a8, long: 1, legs: 0x5a4c36, wear: 2, dust: 1, foot: "work", hat: "straw:open", hatHex: 0xd6bd84, hatAcc: 0x3a2615, worn: "hem", groom: { life: 4 } }], f: [
      { cut: "check", torso: 0x8a6a3c, collar: 0xe9e4d4, legs: DENIM, denim: 1, wear: 1, dust: 1, foot: "work", hat: "sun", hatHex: 0xd8bf86, worn: "checktails", groom: { hair: "pony" } },
      { cut: "shirt", torso: 0xc4a08a, long: 1, legs: 0x4a4f42, wear: 1, foot: "work", hat: "kerchief", hatHex: 0x7a2f35, worn: "hem", groom: { hair: "bun" } }] },
    { re: /^(?!.*retired).*(\bminer\b|pit hand|blasting|smelter|foundry)/, name: "Pit Canvas", who: "the face", tier: "work", m: [
      { cut: "braces", torso: 0x6f6a5c, accent: 0x2f2a22, legs: 0x3f3a30, wear: 2, oil: 1, foot: "work", hat: "hardhat:lamp", hatHex: 0xd8a23a, gloves: 0x6b5a34, worn: "toolbelt", groom: { life: 4, beard: "full" } },
      { cut: "work", torso: 0x5a5346, collar: 0x8a8474, accent: 0x3a342a, legs: 0x3a3d42, wear: 2, oil: 1, foot: "work", hat: "hardhat:lamp", hatHex: 0xc8c2b0, gloves: 0x6b5a34, groom: { life: 4, beard: "stubble" } },
      { cut: "tank", torso: 0x8f8a7c, legs: 0x3f3a30, wear: 2, oil: 1, foot: "work", hat: "hardhat:lamp", hatHex: 0xa8432a, gloves: 0x6b5a34, worn: "belt", groom: { hair: "buzz", beard: "goatee", life: 5 } }], f: [
      { cut: "braces", torso: 0x6f7a78, accent: 0x2f2a22, legs: 0x3f3a30, wear: 2, foot: "work", hat: "hardhat:lamp", hatHex: 0xd8a23a, gloves: 0x6b5a34, groom: { hair: "pony" } }] },
    { re: /trapper|fur buyer|mountain guide|hunter/, name: "Skins and Wool", who: "the forest", tier: "work", m: [
      { cut: "work", torso: 0x6b4e30, collar: 0x9a3a2c, accent: 0xa89066, legs: 0x4a4a3a, wear: 2, foot: "work", hat: "trapper", hatHex: 0x5a4632, hatAcc: 0x9a8260, worn: "rucksack", gloves: 0x5a4632, groom: { life: 4, beard: "full", hair: "long" } }], f: [
      { cut: "work", torso: 0x6b4e30, collar: 0x3f5f49, accent: 0xa89066, legs: 0x4a4a3a, wear: 1, foot: "work", hat: "trapper", hatHex: 0x4a4038, hatAcc: 0xa89678, gloves: 0x5a4632, groom: { hair: "pony" } }] },
    { re: /ski instructor|\bskier\b|snowboard/, name: "Slope Colours", who: "the slopes", tier: "fit", m: [
      { shades: "alpine", cut: "wind", torso: 0xb63a34, collar: 0xe8e6e0, accent: 0xe8e6e0, legs: 0x23262b, foot: "combat", hat: "beanie:bobble", hatHex: 0xb63a34, hatAcc: 0xe8e6e0, gloves: 0x17181b, worn: "gilet", wornHex: 0x23262b },
      { shades: "glacier", cut: "wind", torso: 0x2f5f9e, collar: 0xe8c84a, accent: 0xe8c84a, legs: 0x3a3f48, foot: "combat", hat: "beanie:bobble", hatHex: 0xe8c84a, hatAcc: 0x2f5f9e, gloves: 0x17181b },
      { shades: "aurora", cut: "knit", torso: 0xe2ddd0, accent: 0xb63a34, collar: 0x2f4a6a, mark: 7, legs: 0x23262b, foot: "combat", hat: "headband", hatHex: 0x2f5f9e, gloves: 0x2f4a6a }], f: [
      { shades: "aurora", cut: "wind", torso: 0xe9e6e0, collar: 0xc9707c, accent: 0xc9707c, legs: 0x2b2f38, foot: "combat", hat: "beanie:bobble", hatHex: 0xc9707c, hatAcc: 0xf2efe6, gloves: 0x2b2f38, groom: { hair: "long" } },
      { shades: "alpine", cut: "knit", torso: 0x2b7a5c, accent: 0xe8e6e0, collar: 0xe8e6e0, mark: 7, legs: 0x23262b, foot: "combat", hat: "headband", hatHex: 0xe8e6e0, gloves: 0x23262b, groom: { hair: "pony" } }] },
    { re: /lift hand|plough driver|snow|avalanche/, name: "Lift Crew Down", who: "the lift", tier: "work", m: [
      { cut: "wind", torso: 0xd8821e, collar: 0x23262b, accent: 0x23262b, legs: 0x2b2f38, wear: 1, foot: "work", hat: "trapper", hatHex: 0x2b3a2a, hatAcc: 0x8a7a60, gloves: 0x3a2c1f, groom: { life: 4, beard: "full" } }] },
    { re: /dock ?worker|\bdocker\b|stevedore|deckhand|\bsailor|fisherman|old captain|lighthouse|trawler/, name: "Harbour Wool", who: "the quay", tier: "work", m: [
      { cut: "knit", torso: 0x24344d, legs: 0x3a3d44, wear: 2, oil: 1, foot: "work", hat: "beanie:fisher", hatHex: 0x2c3e5c, gloves: 0x6b5a34, worn: "dockbelt", groom: { life: 4, beard: "full" } },
      { cut: "work", torso: 0x2f3a44, collar: 0xb9b4a2, accent: 0x1b1f26, legs: 0x3a4350, denim: 1, wear: 2, foot: "work", hat: "beanie:fisher", hatHex: 0x7a2f25, worn: "dockbelt", groom: { life: 4, beard: "stubble" } },
      { cut: "braces", torso: 0xb9b4a2, accent: 0xd0a02c, legs: 0x8a7430, wear: 2, foot: "work", hat: "flatcap", hatHex: 0x3f4550, gloves: 0x6b5a34, groom: { life: 4, beard: "moustache" } }], f: [
      { cut: "knit", torso: 0x3f5f6a, legs: 0x3a3d44, wear: 1, foot: "work", hat: "beanie:fisher", hatHex: 0x24344d, worn: "dockbelt", groom: { hair: "pony" } }] },
    { re: /trader|money changer|scrap(per)?\b|salvager|surplus dealer|stallholder|fur trader|\bdealer in\b/, name: "Trader's Waistcoat", who: "who has it, or will", tier: "work", m: [
      { cut: "waist", torso: 0x5a3f2a, collar: 0xb9a682, accent: 0xa88a4a, rolled: 1, brass: 1, legs: 0x4a4334, wear: 1, foot: "cowboy", shoes: 0x3a2416, hat: "cowboy:tele", hatHex: 0x2a2826, hatAcc: 0x7a2a22, worn: "keyring", groom: { life: 4, beard: "goatee" } },
      { cut: "work", torso: 0x4a5040, collar: 0x8a6a3c, accent: 0x7a6a4c, legs: 0x3f3a30, wear: 2, foot: "work", hat: "flatcap", hatHex: 0x57513f, worn: "satchel", groom: { life: 4, beard: "full" } }], f: [
      { cut: "cardi", torso: 0x6a4a5a, collar: 0xe2d8c4, legs: 0x4a4334, wear: 1, foot: "work", hat: "kerchief", hatHex: 0x2f5a6a, worn: "satchel", groom: { hair: "long", life: 4 } }] },
    { re: /veteran|soldier on leave|off-duty guard|\brecruit\b/, name: "Half a Uniform", who: "who was in it, or will be", tier: "street", m: [
      { cut: "work", torso: 0x5a6042, collar: 0x23262b, accent: 0x3f4430, legs: DENIM, denim: 1, wear: 1, foot: "combat", hat: "ballcap", hatHex: 0x44503a, groom: { hair: "buzz", life: 5 } },
      { cut: "tee", torso: 0x6b6f58, legs: 0x5a5a42, cargo: 1, wear: 1, foot: "combat", worn: "hem", groom: { hair: "buzz", beard: "stubble" } }] },
    { re: /\btough\b|bailiff|bail bondsman|roadhouse/, name: "Leather and a Look", hard: 1, who: "whoever stands in the way", tier: "street", ink: "block", m: [
      { cut: "coat", torso: 0x3a2618, collar: 0x23262b, legs: 0x2b3340, foot: "cowboy", shoes: 0x1f1510, worn: "longcoat", hat: "cowboy:tele", hatHex: 0x201d1b, hatAcc: 0x4a3218, groom: { life: 5, beard: "goatee" } },
      { cut: "tee", torso: 0x26282c, legs: 0x2b3340, denim: 1, wear: 1, foot: "cowboy", shoes: 0x2a1a10, worn: "cut", groom: { life: 5, hair: "buzz", beard: "full" } }] },
    { re: /\bbather\b|swimmer/, name: "Towel and Shirt", who: "the beach", tier: "street", m: [
      { cut: "shirt", torso: 0x2fb5c4, accent: 0xf2ede0, stripe: 1, legs: 0xe6dcc4, foot: "flipflop", worn: "barcloth" }], f: [
      { cut: "tank", torso: 0xf07a5e, legs: 0xf2ede0, foot: "flipflop", hat: "sun", hatHex: 0xe2cfa0, worn: "barcloth", groom: { hair: "long" } }] },
    { re: /jogger|runner/, name: "Running Things", who: "whoever runs", tier: "fit", m: [
      { cut: "tee", torso: 0x2f5f9e, accent: 0xe8e6e0, mark: 1, legs: 0x1c1f25, shorts: 1, socks: 0xf0eee8, foot: "sneaker", shoes: 0xe8e84a, hat: "headband", hatHex: 0xe8e6e0 },
      { cut: "tank", mark: 11, torso: 0xc6502a, accent: 0xf0ece0, legs: 0x23262c, shorts: 1, foot: "sneaker", shoes: 0x2fc4b8, groom: { hair: "buzz" } },
      { cut: "track", torso: 0x23262c, accent: 0xe8a83a, legs: 0x23262c, leg: "slim", foot: "sneaker", shoes: 0xe8a83a, hat: "beanie:fisher", hatHex: 0xe8a83a }], f: [
      { cut: "crop", torso: 0xe2478f, legs: 0x23262c, legg: 2, accent: 0xe2478f, leg: "legg", foot: "sneaker", shoes: 0xe9e7e0, hat: "headband", hatHex: 0xf2efe6, groom: { hair: "pony" } },
      { cut: "tank", mark: 11, torso: 0x2fa89a, accent: 0xf0ece0, legs: 0x3a3f6a, legg: 2, leg: "legg", foot: "sneaker", shoes: 0xe2674c, hat: "ballcap", hatHex: 0xf2efe6, groom: { hair: "pony" } }] },
    // ---- the heavy trades
    { re: /roughneck|roustabout|driller|derrick|\boil (worker|hand)|refinery|rig hand|\bfitter\b/, name: "Rig Coveralls", who: "the drill floor", tier: "work", m: [
      { cut: "boiler", torso: 0xa8431f, bands: 0xc9c832, legs: 0xa8431f, wear: 2, oil: 1, foot: "work", hat: "hardhat", hatHex: 0xe8e6dc, gloves: 0x6b5a34, groom: { life: 4, beard: "stubble" } },
      { cut: "boiler", torso: 0x2c4664, bands: 0xc9c832, legs: 0x2c4664, wear: 2, oil: 1, foot: "work", hat: "hardhat", hatHex: 0xc8342f, gloves: 0x6b5a34, groom: WEATHER }] },
    { re: /sawmill|\blumber|\blogger|sawyer|\bmill hand|owner of the mill/, name: "Check Shirt and Braces", who: "the saw", tier: "work", m: [
      { cut: "check", torso: 0x8f2f26, collar: 0xd8d2c0, legs: DENIM, wear: 2, dust: 1, foot: "work", hat: "trapper:one", hatHex: 0x5a3a2a, hatAcc: 0xa08a68, worn: "checktails", gloves: 0xa9824a, groom: WEATHER },
      { cut: "braces", torso: 0x6b7056, accent: 0x7a2a22, legs: 0x5a4c36, wear: 2, dust: 1, foot: "work", hat: "ballcap", hatHex: 0x3f5a3a, groom: { life: 4, beard: "longstache" } }], f: [
      { cut: "check", torso: 0x3f5f49, collar: 0xd8d2c0, legs: DENIM, wear: 1, dust: 1, foot: "work", worn: "checktails", groom: { life: 4, hair: "pony" } }] },
    { re: /lorry|tanker|truck driver|long haul|trucker|hauler/, name: "Cab Jacket and Cap", who: "the long roads", tier: "work", m: [
      { cut: "check", torso: 0x39557d, collar: 0xd8d2c0, legs: DENIM, wear: 1, foot: "work", hat: "ballcap:trucker", hatHex: 0x7a2a22, hatAcc: 0xe9e4d4, worn: "gilet", wornHex: 0x5a4c36, groom: { life: 4, beard: "moustache" } },
      { cut: "work", torso: 0x5b4a34, collar: 0x8d9095, accent: 0x8a7a58, legs: 0x3a4048, wear: 1, foot: "cowboy", shoes: 0x4a2f1c, hat: "ballcap:trucker", hatHex: 0x2c3e5c, hatAcc: 0xe0b33a, groom: { life: 4, beard: "stubble" } }], f: [
      { cut: "check", torso: 0x7a3b3b, collar: 0xd8d2c0, legs: DENIM, wear: 1, foot: "work", hat: "ballcap", hatHex: 0x2c3e5c, worn: "gilet", wornHex: 0x3a4a3c }] },
    { re: /plumber|electrician|handyman|locksmith|window (man|cleaner)|repair/, name: "Trade Polo", who: "who mends it", tier: "work", m: [
      { cut: "polo", torso: 0x2f5a82, accent: 0xe0b33a, mark: 5, legs: SMOKE, cargo: 1, wear: 2, foot: "work", hat: "ballcap", hatHex: 0x24415e, worn: "toolbelt", groom: { life: 1 } },
      { cut: "polo", torso: 0x4a4d52, accent: 0xc85a2a, mark: 5, legs: 0x2b2f36, cargo: 1, wear: 2, foot: "work", worn: "toolbelt", groom: { life: 4, beard: "moustache" } }] },
    { re: /\bmover\b|removal|warehouse porter/, name: "Moving Crew", who: "who carries your sofa", tier: "work", m: [
      { cut: "tee", torso: 0xa8481f, accent: 0xf0e9dc, mark: 5, legs: 0x3a4048, cargo: 1, wear: 2, foot: "work", worn: "hem", gloves: 0xb58a4c, groom: { beard: "stubble" } },
      { cut: "tank", torso: 0x3f5a4a, legs: 0x4a4a3f, cargo: 1, wear: 2, foot: "work", hat: "bandana", hatHex: 0xa8481f, gloves: 0xb58a4c }] },
    { re: /courier|delivery driver|parcel|\bdelivery\b/, name: "Parcel Round", who: "who rings twice", tier: "work", m: [
      { cut: "polo", torso: 0x5b3c22, accent: 0xd8a23a, mark: 5, legs: 0x46301c, cargo: 1, wear: 1, foot: "sneaker", shoes: 0x1c1712, hat: "ballcap", hatHex: 0x46301c, hatAcc: 0xd8a23a, worn: "satchel" },
      { cut: "polo", torso: 0x1f4a7a, accent: 0xe9e4d4, mark: 5, legs: SLATE, cargo: 1, wear: 1, foot: "sneaker", shoes: 0x17181b, hat: "ballcap", hatHex: 0x1f4a7a, worn: "satchel" }] },
    { re: /quarry blaster/, name: "Blaster's Canvas", who: "the quarry face", tier: "work", m: [
      { cut: "braces", torso: 0x8a7a58, accent: 0x3a2a1c, legs: 0x4a4334, wear: 2, dust: 1, foot: "work", hat: "hardhat", hatHex: 0xd8a23a, gloves: 0x8a5f34, groom: WEATHER }] },
    // ---- behind a counter
    { re: /gunsmith|kind:guns/, name: "Bench Apron", who: "the gunsmith", tier: "work", m: [
      { cut: "shirt", torso: 0x6b6a4c, legs: 0x3a3428, wear: 2, oil: 1, foot: "work", worn: "leatherapron", groom: { life: 4, beard: "full" } },
      { cut: "check", torso: 0x4a5a3a, collar: 0x2a2c31, legs: 0x3a3d44, wear: 1, foot: "work", worn: "leatherapron", hat: "ballcap", hatHex: 0x2f3a2a, groom: { beard: "goatee", life: 1 } }], f: [
      { cut: "shirt", torso: 0x5a6450, legs: DENIM, denim: 1, wear: 1, foot: "work", worn: "leatherapron", groom: { hair: "pony" } }] },
    { re: /jewell?er|watchmaker|kind:jewelry/, name: "Waistcoat and Loupe", who: "the jeweller", tier: "work", m: [
      { cut: "waist", torso: 0x24332e, collar: 0xf2f0e8, accent: 0x7a2a3a, tie: 1, brass: 1, garter: 1, legs: 0x26282d, foot: "oxford", worn: "loupe", groom: { beard: "goatee" } }], f: [
      { cut: "suit2", torso: 0x24332e, collar: 0xf2f0e8, accent: 0xd8b04c, skirt: 1, legs: 0x2a2326, foot: "court", worn: "loupe", groom: { hair: "bun" } }] },
    { re: /pawn/, name: "Cardigan and Tie", who: "the pawnbroker", tier: "work", m: [
      { cut: "cardi", torso: 0x6a4a2c, collar: 0xd8d2bc, accent: 0x3a5a4a, tie: 1, legs: 0x4a4438, wear: 1, foot: "loafer", worn: "keyring", groom: { life: 4, beard: "moustache" } }], f: [
      { cut: "cardi", torso: 0x5a2f3f, collar: 0xe9e4d4, legs: 0x3a3a40, foot: "court", worn: "keyring", groom: { life: 4 } }] },
    { re: /butcher|fishmonger/, name: "Butcher's Stripes", who: "the butcher", tier: "work", m: [
      { cut: "tunic", torso: 0xeceae2, accent: 0x9aa0a6, mark: 6, legs: 0x2f3b4c, foot: "work", worn: "butcher", groom: { hair: "buzz", life: 1 } }] },
    { re: /\bbaker\b|pastry/, name: "Flour to the Elbows", who: "the baker", tier: "work", m: [
      { cut: "tunic", torso: 0xf0ede2, accent: 0xc9c2b0, legs: 0x8d9095, wear: 2, dust: 1, foot: "slipon", worn: "bibapron", wornHex: 0xf4efe2, hat: "beret", hatHex: 0xf2efe6 }] },
    { re: /barber|hairdresser/, name: "Barber's Tunic", who: "the barber", tier: "work", m: [
      { cut: "tunic", torso: 0xe6ecef, accent: 0x3a5a8a, comb: 1, legs: 0x23262c, foot: "loafer", groom: { beard: "goatee" } }], f: [
      { cut: "tunic", torso: 0x23262c, accent: 0xd8a2b0, comb: 1, legs: 0x23262c, foot: "slipon", groom: { hair: "bob" } }] },
    { re: /stylist|tailor|kind:clothing|dressmaker/, name: "Black, and a Tape Measure", who: "the outfitter", tier: "work", m: [
      { cut: "shirt", torso: 0x1c1d22, long: 1, legs: 0x3f434b, foot: "loafer", worn: "tape", groom: { beard: "goatee" } }], f: [
      { cut: "frock", torso: 0x1d1f26, collar: 0x1d1f26, foot: "court", worn: "tape", groom: { hair: "bob", lip: 0x9a2733 } }] },
    { re: /pharmacist|chemist|optician|examiner/, name: "Dispensary White", who: "the chemist", tier: "work", m: [
      { cut: "shirt", torso: 0xb9cfe0, long: 1, mark: 4, legs: SLATE, foot: "oxford", worn: "whitecoat" }] },
    { re: /boxing trainer|\btrainer\b|\bcoach\b|kind:gym/, name: "Grey Sweats", who: "the corner", tier: "work", m: [
      { cut: "tee", torso: 0x8f9398, accent: 0x23262c, mark: 2, legs: 0x23324c, wear: 1, foot: "sneaker", shoes: 0xe9e7e0, worn: "hem+barcloth", groom: { hair: "buzz", life: 5 } }], f: [
      { cut: "tank", torso: 0x23324c, legs: 0x1c1f25, foot: "sneaker", shoes: 0xe9e7e0, worn: "barcloth", groom: { hair: "pony" } }] },
    { re: /salesman|car dealer|aircraft broker|realtor|promoter|bookie|\bgambler\b|kind:carlot|kind:realtor/, name: "Loud Check Suit", who: "who has just the thing for you", tier: "work", m: [
      { cut: "suit", torso: 0x5c6f86, collar: 0xf0e6d0, accent: 0xc0562a, legs: 0x5c6f86, foot: "loafer", shoes: 0x5a3018, groom: { beard: "moustache" } },
      { cut: "suit", torso: 0x7a6242, collar: 0xdfe6ea, accent: 0x2f5a4a, legs: 0x7a6242, foot: "loafer", shoes: 0x3a2114 }], f: [
      { cut: "suit2", torso: 0xb5432f, collar: 0xf2f0e8, accent: 0xd8b04c, skirt: 1, legs: 0x2a2326, foot: "court", groom: { hair: "bob" } }] },
    { re: /bartender|\bbarman\b|\bbarkeep\b|\bbarmaid\b/, name: "Rolled Sleeves, Cloth on the Shoulder", who: "who pours", tier: "work", m: [
      { cut: "waist", torso: 0x2a2c33, collar: 0xdcd9ce, rolled: 1, legs: 0x1f2126, foot: "oxford", worn: "barcloth", groom: { beard: "full" } },
      { cut: "shirt", torso: 0x23252b, legs: 0x2f343c, foot: "loafer", worn: "barcloth", groom: { beard: "stubble" } }], f: [
      { cut: "waist", torso: 0x23252b, collar: 0xe9e6dc, rolled: 1, legs: 0x1f2126, foot: "loafer", worn: "barcloth", groom: { hair: "pony" } }] },
    { re: /croupier|card dealer|casino dealer|blackjack|cage cashier/, name: "Dealer's Waistcoat", who: "the table", tier: "work", m: [
      { cut: "waist", torso: 0x5e1822, collar: 0xf2f0e8, accent: 0x17181c, tie: 2, brass: 1, garter: 1, legs: 0x1c1d22, foot: "oxford" }], f: [
      { cut: "waist", torso: 0x5e1822, collar: 0xf2f0e8, accent: 0x17181c, tie: 2, brass: 1, garter: 1, legs: 0x1c1d22, foot: "court", groom: { hair: "bun", lip: 0x9a2733 } }] },
    { re: /night porter|\bporter\b|bell(hop|boy)|concierge/, name: "Porter's Jacket", who: "the desk at night", tier: "work", m: [
      { cut: "porter", torso: 0x5a1f2a, accent: 0xd8b04c, legs: 0x1c1d22, foot: "oxford", worn: "keyring" }] },
    { re: /\bmaid\b|chambermaid/, name: "Black Dress, White Apron", who: "the rooms", tier: "work", m: [
      { cut: "waist", torso: 0x24262c, collar: 0xe9e6dc, tie: 0, legs: 0x1c1d22, foot: "oxford", worn: "apron", wornHex: 0xf4f2ea }], f: [
      { cut: "frock", torso: 0x20222a, collar: 0xf4f2ea, foot: "court", worn: "pinny", wornHex: 0xf4f2ea, groom: { hair: "bun" } }] },
    { re: /waitress|diner/, name: "Diner Dress", who: "the coffee", tier: "work", m: [
      { cut: "shirt", torso: 0xe9e6dc, mark: 4, legs: 0x23262c, foot: "slipon", worn: "apron", wornHex: 0x7a2a2f }], f: [
      { cut: "frock", sheer: 1, torso: 0x5f9a92, collar: 0xf6f3ea, mark: 4, foot: "slipon", shoes: 0xf0ede4, worn: "pinny", wornHex: 0xf4f2ea, groom: { hair: "pony" } },
      { cut: "frock", sheer: 1, torso: 0xc9707c, collar: 0xf6f3ea, mark: 4, foot: "slipon", shoes: 0xf0ede4, worn: "pinny", wornHex: 0xf4f2ea, groom: { hair: "bob" } },
      { cut: "frock", sheer: 1, torso: 0xcfa044, collar: 0xf6f3ea, mark: 4, foot: "slipon", shoes: 0xf0ede4, worn: "pinny", wornHex: 0xf4f2ea, groom: { hair: "bun" } }] },
    { re: /street (vendor|seller)|\bstall|hawker/, name: "Stall Apron", who: "the pavement", tier: "work", m: [
      { cut: "check", torso: 0x7a3b3b, collar: 0xd8d2c0, legs: 0x4a4438, wear: 1, foot: "work", hat: "ballcap", hatHex: 0x3f5a3a, worn: "bibapron", wornHex: 0x9a9f8c, groom: { life: 4, beard: "moustache" } },
      { cut: "tee", torso: 0xd8c08a, legs: DENIM, denim: 1, wear: 1, foot: "sneaker", hat: "bucket", hatHex: 0xb8a57a, worn: "bibapron", wornHex: 0x4a6a4a }], f: [
      { cut: "tee", torso: 0xb85a3a, legs: DENIM, denim: 1, wear: 1, foot: "sneaker", hat: "sun", hatHex: 0xd8bf86, worn: "bibapron", wornHex: 0xe2d8bc },
      { cut: "shirt", torso: 0x4a6a7a, legs: 0x4a4438, wear: 1, foot: "work", worn: "bibapron", wornHex: 0x9a9f8c, groom: { hair: "bun" } }] },
    { re: /bookkeeper|librarian|importer|shipbroker|sorter|tally clerk|dispatcher|(?:town|harbour|court) clerk|\bkeeper of the books/, name: "Office Cardigan", who: "the ledger", tier: "work", m: [
      { cut: "cardi", torso: 0x4a5a4c, collar: 0xe6e2d4, accent: 0x6a2f33, tie: 1, legs: 0x4a4438, foot: "loafer", groom: { life: 4 } }], f: [
      { cut: "cardi", torso: 0x7a4a56, collar: 0xf0ece0, legs: 0x33363e, foot: "court", groom: { hair: "bun" } }] },
    { re: /\bclerk\b|cashier|retail|ticket (seller|clerk)|kind:(gas|electronics|transit|drugstore)/, name: "Shop Polo", who: "the till", tier: "work", m: [
      { cut: "polo", torso: 0xa8332b, accent: 0xf0e9dc, mark: 4, legs: KHAKI, foot: "sneaker", shoes: 0x2b2b2b, worn: "hem" },
      { cut: "polo", torso: 0x2f6480, accent: 0xf0e9dc, mark: 4, legs: SLATE, foot: "sneaker", shoes: 0x2b2b2b, worn: "hem" },
      { cut: "polo", torso: 0x3f6f49, accent: 0xe8d44a, mark: 4, legs: SLATE, foot: "sneaker", shoes: 0x2b2b2b, worn: "bibapron", wornHex: 0x2f4a36 }], f: [
      { cut: "polo", torso: 0xa8332b, accent: 0xf0e9dc, mark: 4, legs: SLATE, foot: "sneaker", shoes: 0xe9e7e0 },
      { cut: "cardi", torso: 0x2f6480, collar: 0xf2f0e8, mark: 4, legs: SLATE, foot: "slipon" },
      { cut: "polo", torso: 0x3f6f49, accent: 0xe8d44a, mark: 4, legs: SLATE, foot: "sneaker", worn: "bibapron", wornHex: 0x2f4a36 }] },
    // ---- the night, the news, the road
    { re: /\bdj\b/, name: "Booth Black", who: "the booth", tier: "fit", ink: "geo", m: [
      { cut: "tee", torso: 0x17181c, accent: 0x2fc4b8, mark: 2, legs: 0x23262c, foot: "sneaker", shoes: 0xf0eee8, leg: "skinny", hat: "ballcap:back", hatHex: 0x2fc4b8, worn: "longhem+cans", groom: { beard: "stubble" } }], f: [
      { cut: "crop", mark: 11, torso: 0x17181c, accent: 0x2fc4b8, legs: 0x23262c, legg: 1, shine: 1, leg: "legg", foot: "platform", worn: "cans", groom: { hair: "pony", lip: 0x8a1f4a } }] },
    { re: /musician|singer|band member/, name: "After the Second Set", who: "the band", tier: "fit", m: [
      { cut: "waist", torso: 0x2a2330, collar: 0xe2ddd0, accent: 0xd8b04c, piping: 1, legs: 0x1f2026, foot: "oxford", hat: "trilby", hatHex: 0x1f2026, hatAcc: 0x7a2a3a, groom: { beard: "goatee" } },
      { cut: "silk", torso: 0x24304a, collar: 0x17181c, accent: 0xb9bec6, legs: 0x17181c, foot: "loafer", worn: "tails", groom: { hair: "long" } }] },
    { re: /press correspondent|reporter|journalist|cameraman/, name: "Trench Coat and Pass", who: "the press", tier: "work", m: [
      { cut: "coat", torso: 0xa89066, collar: 0x2f3a4a, legs: 0x34373e, foot: "oxford", worn: "longcoat+pass", groom: { life: 1 } }], f: [
      { cut: "coat", torso: 0xa89066, collar: 0x7a2f3a, legs: 0x26282e, foot: "court", worn: "longcoat+pass", groom: { hair: "bob" } }] },
    { re: /^(?!.*arch:(professional|office|exec)).*federal agent|^agent\b/, name: "Raid Jacket", who: "the bureau", tier: "law", ink: "", m: [
      { cut: "wind", torso: 0x1c2740, collar: 0xe9eaec, accent: 0xe2b53a, mark: 5, legs: 0x2b2e36, foot: "oxford", duty: "detective" }], f: [
      { cut: "wind", torso: 0x1c2740, collar: 0xe9eaec, accent: 0xe2b53a, mark: 5, legs: 0x2b2e36, foot: "loafer", duty: "detective", groom: { hair: "pony" } }] },
    { re: /chief of staff|campaign manager|speechwriter|scheduler/, name: "Jacket Off", who: "the corridor", tier: "work", ink: "", m: [
      { cut: "waist", torso: 0x2c2f38, collar: 0xe3ecf4, accent: 0x7a2432, tie: 1, legs: 0x2c2f38, foot: "oxford", worn: "pass" }], f: [
      { cut: "suit2", torso: 0x4a3a56, collar: 0xf2f0e8, accent: 0x2b2233, legs: 0x2b2e36, foot: "court", worn: "pass", groom: { hair: "bob" } }] },
    { re: /\bstudent\b/, name: "Books and a Hood", who: "the lecture hall", tier: "street", m: [
      { cut: "hood", torso: 0x4a5f86, collar: 0xe6e3da, legs: DENIM, denim: 1, wear: 1, foot: "sneaker", shoes: 0xe9e7e0, worn: "rucksack" },
      { cut: "knit", torso: 0x6a7a5a, legs: KHAKI, foot: "sneaker", shoes: 0x2b2b2b, worn: "rucksack" }], f: [
      { cut: "hood", torso: 0x7a5a78, collar: 0xe6e3da, legs: DENIM, denim: 1, foot: "sneaker", shoes: 0xe9e7e0, worn: "rucksack" },
      { cut: "knit", torso: 0xc98a4a, legs: 0x2f343c, foot: "sneaker", shoes: 0xe9e7e0, worn: "rucksack" }] },
    { re: /tourist|traveller|traveler|sightseer|\bvisitor\b/, name: "Holiday Clothes", who: "who is only here till Sunday", tier: "street", m: [
      { cut: "shirt", print: 6, torso: 0x2f9fa8, accent: 0xf2c65a, collar: 0xf0ece0, legs: KHAKI, shorts: 1, socks: 0xf0eee8, foot: "sandal", hat: "bucket", hatHex: 0xe2d8bc, worn: "hem+camera" },
      { cut: "tee", mark: 12, torso: 0xf0ece0, accent: 0xd8553a, collar: 0x2f5a4c, legs: 0x6a8aa8, shorts: 1, foot: "sneaker", shoes: 0xf0eee8, hat: "ballcap", hatHex: 0xd8553a, worn: "hem+camera" },
      { cut: "polo", torso: 0xe2674c, accent: 0xf6efdc, legs: 0xf0ebe0, shorts: 1, foot: "sandal", hat: "sun", hatHex: 0xd8bf86, worn: "bumbag@24344d+camera" }], f: [
      { cut: "tee", mark: 12, torso: 0xf0e2c4, accent: 0xd8603a, collar: 0x2f8fa0, legs: 0x6a8aa8, shorts: 1, foot: "sandal", hat: "sun", hatHex: 0xe2cfa0, worn: "camera", groom: { hair: "long" } },
      { cut: "sundr", print: 6, torso: 0xf0ece0, accent: 0x2f8fa0, collar: 0xe2674c, foot: "sandal", hat: "sun", hatHex: 0xe2cfa0, worn: "camera", groom: { hair: "pony" } }] },
    { re: /pensioner|retired|old man|old woman/, name: "Sunday Cardigan", who: "the bench", tier: "street", m: [
      { cut: "cardi", torso: 0x7a6a4c, collar: 0xe6e2d4, accent: 0x5a2f33, tie: 1, legs: 0x5a5448, foot: "loafer", hat: "trilby", hatHex: 0x5a4c3a, groom: { life: 4 } },
      { cut: "knit", torso: 0x4a5a72, collar: 0xe6e2d4, accent: 0x8a4a3a, mark: 7, legs: 0x5a5448, foot: "loafer", groom: { life: 4, beard: "moustache" } }], f: [
      { cut: "cardi", torso: 0x8a6a8a, collar: 0xf0ece0, legs: 0x4a4a56, foot: "slipon", groom: { life: 4, hair: "bun" } },
      { cut: "frock", torso: 0x5a6a86, collar: 0xe9e4d4, foot: "slipon", groom: { life: 4, hair: "bob" } }] },
    // (any other shop: a shirt of his own under the shop's apron)
    { re: /^keeper of a shop$/, name: "Shopkeeper's Apron", who: "the counter", tier: "work", m: [
      { cut: "shirt", torso: 0x7d95a8, legs: 0x3a3d44, foot: "loafer", worn: "bibapron", wornHex: 0x2f4a36, groom: { beard: "moustache" } },
      { cut: "check", torso: 0x4a5a3a, collar: 0xd8d2c0, legs: 0x3f3a30, foot: "work", worn: "bibapron", wornHex: 0x6a4a2c, groom: { life: 4, beard: "full" } },
      { cut: "shirt", torso: 0xd8d2bc, accent: 0x6a7a8a, stripe: 1, legs: SLATE, foot: "loafer", worn: "bibapron", wornHex: 0x24344d }], f: [
      { cut: "shirt", torso: 0xc4a08a, legs: SLATE, foot: "slipon", worn: "bibapron", wornHex: 0x2f4a36, groom: { hair: "bun" } },
      { cut: "knit", torso: 0x8a5a4a, legs: DENIM, denim: 1, foot: "slipon", worn: "bibapron", wornHex: 0xd8cdb0, groom: { hair: "pony" } },
      { cut: "shirt", torso: 0x5a7a86, legs: SLATE, foot: "slipon", worn: "bibapron", wornHex: 0x24344d }] },
  ];
  /* THE STREET. Whoever is nobody in particular: shirts that are worn out, a jumper, a
     check over a tee, a zip hood. Few cuts and few cloths, and of these the one nearest
     the colour he was dealt (so the man you saw from afar is the man who comes near). */
  const CIV = {
    m: [
      { cut: "tee", mark: 12, denim: 1, legs: JEANS, leg: "slim", worn: "hem", foot: "sneaker", shoes: 0xf0eee8, cloth: [[0xe4e1d8, 0xd8603a, 0x2b2f36], [0x24262b, 0xe8a83a, 0xe4e1d8]] },
      { cut: "hoody", mark: 13, legs: DARKJEAN, denim: 1, leg: "loose", foot: "sneaker", shoes: 0xf0eee8, worn: "hem", cloth: [[0x6e7681, 0xe4e1d8], [0x8a2f35, 0xf0e6d0]] },
      { cut: "denimj", legs: 0x2b2e34, leg: "slim", foot: "work", cloth: [[0x4f75a0, 0x4f75a0, 0xe4e1d8], [0x2f4a6e, 0x2f4a6e, 0xa8332b]] },
      { cut: "bomber", legs: 0x24272d, leg: "slim", foot: "sneaker", shoes: 0xe9e7e0, cloth: [[0x5a6042, 0x2f3424, 0xe4e1d8], [0x7a2432, 0x2a1016, 0x24262b]] },
      { cut: "polo", legs: KHAKI, leg: "slim", worn: "belt", foot: "loafer", cloth: [[0x2c3e5c, 0xe6e3da], [0x2f7a5a, 0xf0ece0]] },
      { cut: "check", collar: 0xe4e1d8, legs: JEANS, denim: 1, worn: "checktails", foot: "work", cloth: [[0xa8332b], [0x3f6a4a]] },
      { cut: "shirt", print: 6, legs: 0xc9b48a, shorts: 1, worn: "hem", foot: "sandal", shades: 1, cloth: [[0x2f8fa0, 0xf2c65a, 0xf0ece0], [0xd8553a, 0xf6e2b0, 0x2f5a4a]] },
      { cut: "tee", print: 4, legs: 0x3a4658, leg: "slim", foot: "slipon", worn: "hem", cloth: [[0xf0ece0, 0x24344d], [0x24344d, 0xf0ece0]] },
      { cut: "parka", legs: 0x2b2e34, leg: "slim", foot: "work", worn: "furhood", cloth: [[0x55603c, 0, 0x2a2c31], [0x24344d, 0, 0x8a8d92]] },
      { cut: "leathj", legs: BLACKJ, leg: "slim", foot: "combat", cloth: [[0x1d1a19, 0, 0xe4e1d8], [0x5a3622, 0, 0x2a2c31]] },
      { cut: "blazer", legs: 0x3f4550, leg: "slim", foot: "loafer", worn: "pass", cloth: [[0x5a6a86, 0, 0xf0ece0], [0x7a6a4c, 0, 0xdfe6ec]] },
      { cut: "tee", mark: 10, legs: 0x6b7076, shorts: 1, socks: 0xf0eee8, leg: "loose", worn: "longhem", foot: "sneaker", shoes: 0xf0eee8, hat: "ballcap:back", hatHex: 0xa8332b, cloth: [[0xf0c23a, 0x24262b], [0x2fa0a0, 0xf0ece0]] },
      { cut: "shirt", long: 1, stripe: 1, legs: SLATE, leg: "slim", worn: "belt", foot: "oxford", cloth: [[0xdfe3e8, 0x6a86a8], [0xf0dcd0, 0xb0603a]] },
      { cut: "knit", mark: 7, legs: DARKJEAN, denim: 1, leg: "slim", foot: "work", cloth: [[0x2c3e5c, 0xb9474a, 0xe4e1d8], [0x3f5a44, 0xc9a060, 0xe4dcc8]] },
      { cut: "knit", legs: 0x4a3a2c, leg: "slim", foot: "work", worn: "muffler", wornHex: 0xb0402c, cloth: [[0xd8c8a8], [0x4a4d52]] },
      { cut: "work", accent: 0xc9b48a, legs: 0x3f4048, foot: "work", hat: "flatcap", hatHex: 0x57513f, cloth: [[0x6b5236, 0x8a7a58, 0xe4e1d8]] },
      { cut: "cardi", legs: KHAKI, leg: "slim", foot: "loafer", worn: "satchel", cloth: [[0x7a4a2c, 0, 0xe4e1d8], [0x3f5a44, 0, 0xdfe3e8]] },
      { cut: "hood", legs: 0x2b2e34, leg: "slim", foot: "sneaker", worn: "pack", wornHex: 0xd8821e, cloth: [[0x5f7f9a, 0, 0xe4e1d8], [0x2a2c31, 0, 0xc9a23a]] },
      { cut: "jersey", num: 9, collar: 0xf0ece0, legs: JEANS, denim: 1, leg: "loose", foot: "sneaker", shoes: 0xf0eee8, worn: "longhem", hat: "ballcap:snap", hatHex: 0x24262b, cloth: [[0x5a3a8a, 0xf0c23a], [0x1f6a4a, 0xf0ece0]] },
      { cut: "tee", print: 5, legs: 0x4a4334, shorts: 1, foot: "flipflop", worn: "longhem", cloth: [[0xe8a83a, 0xc0392b, 0x2f8fa0], [0x5a3a8a, 0xe2478f, 0x2fb5c4]], groom: { hair: "long", beard: "full" } },
      { cut: "bomber", legs: BLACKJ, leg: "loose", foot: "sneaker", shoes: 0xe9e7e0, worn: "gilet", wornHex: 0xc0502a, hat: "beanie:fisher", hatHex: 0x2a2c31, cloth: [[0x2a2c31, 0x17181c, 0xe4e1d8]] },
      { cut: "suit", accent: 0x2b4a6e, legsSame: 1, leg: "slim", foot: "oxford", cloth: [[0x3a4a66, 0x7a2432, 0xf0ece0], [0x8a7a62, 0x2f5a4c, 0xf0ece0]] },
    ],
    f: [
      { cut: "tee", mark: 12, denim: 1, legs: SKYJ, leg: "skinny", foot: "sneaker", shoes: 0xf0eee8, worn: "handbag", wornHex: 0x8a5a3a, cloth: [[0xf0ece0, 0xc9707c, 0x2f5a6a], [0x24262b, 0xe8a83a, 0xf0ece0]] },
      { cut: "sundr", print: 1, legs: 0x2a2326, foot: "sandal", hat: "sun", hatHex: 0xe2cfa0, cloth: [[0xf2dcc0, 0xd8553a, 0xf0c23a], [0x4f86b8, 0xf6efdc, 0xf0c23a]] },
      { cut: "sundr", len: 0.45, foot: "court", worn: "handbag", wornHex: 0xf0ece0, cloth: [[0xb3293a, 0xf6efdc, 0xb3293a], [0x24344d, 0xf6efdc, 0x24344d]] },
      { cut: "blouse", skirtc: 0x2a2c33, tights: 1, legs: 0x1c1a1e, len: 0.40, flare: 1.08, foot: "court", cloth: [[0xf0ece0, 0], [0xb9474a, 0], [0x3f7a8a, 0]] },
      { cut: "blouse", print: 1, legs: 0xf0ebe0, leg: "slim", foot: "court", cloth: [[0x2f5a4c, 0xe9d9e6, 0xf0c23a], [0xf0e2d8, 0xa8332b, 0x3f6a4a]] },
      { cut: "denimj", legs: 0xf0ebe0, leg: "skinny", foot: "sneaker", shoes: 0xf0eee8, cloth: [[0x6f93b8, 0x6f93b8, 0xf0ece0]] },
      { cut: "crop", legs: JEANS, denim: 1, leg: "loose", foot: "sneaker", shoes: 0xf0eee8, mark: 10, cloth: [[0xf0c23a, 0x24262b], [0xe2478f, 0xf0ece0]] },
      { cut: "tank", legs: 0x24262b, legg: 2, leg: "legg", foot: "sneaker", shoes: 0xe2478f, cloth: [[0x2fa0a0, 0xe2478f], [0x7a5ab0, 0xf0ece0]], groom: { hair: "pony" } },
      { cut: "hoody", mark: 11, legs: 0x2a2c31, legg: 1, leg: "legg", worn: "hem", foot: "sneaker", shoes: 0xf0eee8, cloth: [[0xc9a0c8, 0xf0ece0], [0x2f4a6e, 0xf0c23a]] },
      { cut: "knit", skirtc: 0x7a3b2c, tights: 1, legs: 0x2a2326, len: 0.44, flare: 1.35, foot: "combat", cloth: [[0xe2d8c0], [0x4a5a3c]] },
      { cut: "knit", print: 4, legs: 0x2b2e34, leg: "skinny", foot: "slipon", cloth: [[0xf0ece0, 0x24344d], [0xf0ece0, 0xb3293a]] },
      { cut: "blazer", legs: 0x24272d, leg: "skinny", foot: "court", worn: "handbag", wornHex: 0x1b1c20, cloth: [[0xe0a030, 0, 0xf0ece0], [0x8a5a86, 0, 0xf0ece0], [0xd8cdb8, 0, 0x24262b]] },
      { cut: "leathj", legs: 0x2b3446, denim: 1, leg: "skinny", foot: "combat", cloth: [[0x1d1a19, 0, 0xf0ece0], [0x7a1f2a, 0, 0x24262b]] },
      { cut: "parka", legs: 0x2b2e34, leg: "skinny", foot: "combat", worn: "furhood", cloth: [[0xc9a45a, 0, 0xf0ece0], [0x6a7f8a, 0, 0xf0ece0]] },
      { cut: "tee", mark: 9, legs: 0x6f93b8, shorts: 1, leg: "slim", foot: "sneaker", hat: "ballcap", hatHex: 0xf0ece0, cloth: [[0xf0ece0, 0x24262b], [0xd8553a, 0xf0ece0]] },
      { cut: "check", collar: 0xf0ece0, legs: 0x24262b, legg: 1, leg: "legg", worn: "checktails", foot: "work", cloth: [[0xb3293a], [0x3f7a6a]] },
      { cut: "frock", print: 0, sheer: 1, foot: "court", worn: "belt", cloth: [[0x2f7a5a, 0, 0xf0ece0], [0xc0702a, 0, 0xf0ece0]] },
      { cut: "cardi", legs: SKYJ, denim: 1, leg: "slim", foot: "slipon", worn: "pack", wornHex: 0xc9a23a, cloth: [[0xc9707c, 0, 0xf2efe6], [0x8a9a5a, 0, 0xf2efe6]] },
      { cut: "blouse", print: 9, legs: 0x2f4a6e, leg: "loose", foot: "court", hat: "beret", hatHex: 0xa8332b, cloth: [[0xf0ece0, 0x24344d, 0xf0ece0]] },
      { cut: "coat", collar: 0xe2d8c4, legs: 0x24272d, leg: "skinny", foot: "combat", worn: "longcoat+muffler@b0402c", cloth: [[0xc9a878, 0, 0x24262b], [0x3a3f4a, 0, 0xf0ece0]] },
      { cut: "tank", print: 1, skirtc: 0xf0ece0, len: 0.62, flare: 1.5, foot: "sandal", cloth: [[0x2f8fa0, 0xf6e2b0, 0xe2674c]] },
      { cut: "bomber", legs: 0x1c1a1e, legg: 1, leg: "legg", foot: "combat", cloth: [[0xc97a9a, 0x7a3a5a, 0xf0ece0], [0x5a6042, 0x2f3424, 0xf0ece0]] },
      { cut: "suit2", legs: 0x26282e, foot: "court", cloth: [[0x6a5a4a, 0x2a2018, 0xf0ece2], [0xb5432f, 0x2a2018, 0xf0ece2]] },
    ],
  };
  // A WOMAN'S OWN TAILORING. The Vice President, the press secretary, a judge, the
  // secretary and the woman who reads the news were one figure in one man's suit and tie.
  const HER_SUIT = { official: [[0x7a2432, 0xf4f0e6, 0xd8b04c, 1], [0x2b4a6e, 0xf4f0e6, 0xd8dce2, 1], [0x2f5a4c, 0xf4ecdc, 0xd8b04c, 0]], exec: [[0x1f2638, 0xf0e2d8, 0xd8dce2, 1], [0x4a4c52, 0xb9474a, 0xd8dce2, 0], [0xe2dccb, 0x24262c, 0xd8b04c, 1]], staff: [[0x5a5f68, 0xdfe6ec, 0x2a2c31, 1], [0x4a3f52, 0xf0ece2, 0x2a2c31, 0], [0x26282e, 0xc4d2de, 0x2a2c31, 1]] };
  const _trade = Object.create(null);
  // (where the wearer's own skin shows, it is painted in: the picture is his)
  const BARE = (V) => !!(V.sheer || V.shorts || V.open || V.skirtc != null || /^(slip|sundr|mesh|blouse|crop|tank|jersey)$/.test(V.cut || ""));
  function tradeRecord(key, T, V, fem) {
    if (_trade[key]) return _trade[key];
    const under = V.collar != null ? V.collar : V.cut === "waist" ? 0xf2f0e8 : 0xe9e6dc, flat = V.cut === "waist" ? under : V.torso, legs = V.legs != null ? V.legs : V.cut === "frock" ? 0x2a2326 : DENIM;
    const c = { torso: V.torso, arms: flat, collar: under, legs, shoes: V.shoes != null ? V.shoes : V.foot === "work" ? 0x4a3322 : V.foot === "loafer" ? 0x33231a : V.foot === "slipon" ? 0x33363c : 0x1a1a1d, gloves: V.gloves };
    for (const k of ["cut", "accent", "wear", "mark", "tie", "denim", "cargo", "bands", "oil", "dust", "skirt", "stripe", "long", "rolled", "garter", "piping", "brass", "comb", "up", "sheer", "print", "num", "shorts", "legg", "skirtc", "tights", "len", "flare", "shine", "socks", "open", "tr"]) if (V[k] != null) c[k] = V[k];
    if (BARE(V)) c.sheer = 1;
    return (_trade[key] = {
      id: "trade", name: T.name, tier: T.tier || "street", who: T.who || "the street", price: 0, hard: T.hard, drip: T.tier === "money" ? 6 : 1, footwear: V.foot || "sneaker", trade: key,
      worn: V.worn, wornHex: V.worn ? (V.wornHex != null ? V.wornHex : V.torso) : undefined, cap: !!V.hat, hat: V.hat, capColor: V.hatHex, capAccent: V.hatAcc, duty: V.duty, kit: V.shades || V.ear ? { shades: V.shades || false, earpiece: !!V.ear } : undefined, ink: T.ink, leg: V.leg,
      groom: V.groom && fem && V.groom.beard ? Object.assign({}, V.groom, { beard: undefined }) : V.groom, colors: c,
    });
  }
  /* A UNIFORM SOMEBODY ELSE THOUGHT OF (city/causes.js: what a movement puts its people in). The same words as the trades'
     ({cut, torso, collar, accent, legs, foot, worn, hat, hatHex ...}); `key` names it, and it is made once. */
  CBZ.cityUniform = function (key, name, V) { return tradeRecord("own:" + key, { name: name, who: name }, V, false); };
  function tradeFit(spec, seed, only) {
    const v = spec.vendor, says = only || ((spec.job || "") + (v && v.kind ? " kind:" + v.kind : "") + " arch:" + (spec.archetype || "")).toLowerCase(), fem = isFem(spec);
    for (let i = 0; i < TRADES.length; i++) {
      const T = TRADES[i]; if (!T.re.test(says)) continue;
      const own = fem && T.f || T.m, L = own || T.f, k = h32(seed, 239) % L.length; return tradeRecord(i + (L === T.f ? "f" : "m") + k + (fem && L === T.m ? "f" : ""), T, L[k], fem);
    }
    return null;
  }
  const _apart = (a, b) => { const d = (n) => (a >> n & 255) - (b >> n & 255), x = d(16), y = d(8), z = d(0); return x * x + y * y + z * z; };
  const CIVT = { name: "Street Clothes", tier: "street", who: "everybody" };
  // in the country (src/frontier): the same few cuts, worn harder, and most of the men under a hat
  const CIVC = {
    m: [
      { cut: "check", collar: 0xe4e1d8, legs: DENIM, denim: 1, wear: 1, worn: "checktails", foot: "cowboy", shoes: 0x4a2f1c, hat: "cowboy:cattleman", hatHex: 0x6b5236, hatAcc: 0x2a1c12, cloth: [[0x8a3a35], [0x4a5f43], [0x5a6f86]] },
      { cut: "shirt", long: 1, legs: DENIM, denim: 1, wear: 1, foot: "cowboy", shoes: 0x3a2416, hat: "straw:cattleman", hatHex: 0xd6bd84, hatAcc: 0x3a2615, cloth: [[0xd8cfb4], [0x7d95a8], [0x7a5a3a]] },
      { cut: "work", accent: 0xc9b48a, legs: 0x4a4334, wear: 1, foot: "work", hat: "ballcap:trucker", hatHex: 0x3f5a3a, hatAcc: 0xe9e4d4, cloth: [[0x5b4a34, 0x8a7a58, 0x7d858d], [0x3a5270, 0xc9b48a, 0xe4e1d8]] },
      { cut: "tee", mark: 2, legs: DENIM, denim: 1, wear: 1, worn: "hem", foot: "work", hat: "ballcap:trucker", hatHex: 0x2c3e5c, hatAcc: 0xe0b33a, cloth: [[0x7d858d, 0xe6e3da], [0x7a2f35, 0xe6e3da]] },
      { cut: "braces", accent: 0x4a3322, legs: 0x4a4334, wear: 1, foot: "work", hat: "flatcap", hatHex: 0x57513f, cloth: [[0xb9a682], [0x7d858d]] },
      { cut: "western", collar: 0xe4e1d8, legs: 0x3a4658, denim: 1, wear: 1, foot: "cowboy", shoes: 0x4a2f1c, worn: "buckle", hat: "cowboy:pinch", hatHex: 0xb9a27c, hatAcc: 0x4a3218, cloth: [[0x8a6a48], [0x5b3c25]] },
      { cut: "knit", legs: 0x4a4334, wear: 1, foot: "work", cloth: [[0x5a3a2c], [0x4a5a43]] },
      { cut: "hood", legs: DENIM, denim: 1, wear: 1, foot: "work", cloth: [[0x4d4a45, 0, 0xb9bec4], [0x6a5a44, 0, 0xe4e1d8]] },
    ],
    f: [
      { cut: "check", collar: 0xe4e1d8, legs: DENIM, denim: 1, worn: "checktails", foot: "cowboy", shoes: 0x5a3820, hat: "cowboy:lady", hatHex: 0xc9b08a, hatAcc: 0x7a2f35, cloth: [[0x8a3a35], [0x5a6f86]] },
      { cut: "shirt", long: 1, legs: DENIM, denim: 1, worn: "hem", foot: "work", cloth: [[0xd8cfb4], [0x7d95a8]] },
      { cut: "frock", sheer: 1, foot: "cowboy", shoes: 0x5a3820, cloth: [[0x7a2f35, 0, 0xe9e4d4], [0x5a6f86, 0, 0xe9e4d4], [0xb0703a, 0, 0xf0e6d0]] },
      { cut: "cardi", legs: DENIM, denim: 1, foot: "work", hat: "kerchief", hatHex: 0x2f5a6a, cloth: [[0x8a5a3a, 0, 0xf2efe6]] },
      { cut: "tee", mark: 2, legs: DENIM, denim: 1, foot: "sneaker", hat: "ballcap:trucker", hatHex: 0xc9707c, hatAcc: 0xf2efe6, cloth: [[0xe4e1d8, 0xc9707c], [0x24262b, 0xd8b04c]] },
      { cut: "work", accent: 0xc9b48a, legs: 0x3a4658, denim: 1, foot: "cowboy", shoes: 0x4a2f1c, cloth: [[0x46648a, 0xc9b48a, 0xf0ece2], [0x5a4034, 0x8a6a4a, 0xe9e4d4]] },
    ],
  };
  /* HE KEEPS WHAT HE HAD ON FROM AFAR. Whoever walks up out of the painted crowd is dressed in
     that very shirt, those trousers, those sleeves (look: crowdgpu's record): the cloth gets a
     cut, a collar and a hem of its own, and no colour of it changes. */
  const LOOKS_AS = {
    // (the quiet ones first, as many as `calm` says: nobody of seventy goes out in a skull and a gold chain)
    calm: 4, short: { m: [["tee", "hem"], ["polo", "belt"], ["shirt", "belt", { stripe: 1 }], ["shirt", "hem"], ["tee", "hem", { mark: 12 }], ["tee", "longhem"], ["tee", "longhem", { mark: 13 }], ["polo", "hem"], ["shirt", "hem", { print: 6 }], ["tee", "hem", { print: 4 }], ["tee", "longhem+chain", { mark: 9 }]],
      f: [["tee"], ["polo"], ["shirt", "hem"], ["tee", undefined, { print: 4 }], ["tee", undefined, { mark: 12 }], ["crop", undefined, { mark: 10 }], ["polo", "hem"], ["tee", undefined, { mark: 9 }], ["shirt", "hem", { print: 1 }], ["tee", undefined, { mark: 2 }]] },
    // (long sleeves: by what the painted crowd shows in front, crowdgpu's cut. Closed; 3: an open jacket on a pale shirt; 4: a zip)
    long: { m: [["knit"], ["shirt", "belt", { long: 1, stripe: 1 }], ["check", "checktails"], ["shirt", "belt", { long: 1 }], ["knit", undefined, { print: 4 }], ["work"], ["hoody", "hem"], ["hoody", "hem", { mark: 13 }], ["hoody", "hem", { mark: 9 }]], f: [["knit"], ["blouse"], ["shirt", "hem", { long: 1 }], ["knit", undefined, { print: 4 }], ["blouse", undefined, { print: 1 }], ["hoody", "hem"], ["check", "checktails"], ["hoody", "hem", { mark: 11 }]] },
    open: { m: [["blazer"], ["leathj"], ["cardi"]], f: [["blazer"], ["cardi"], ["leathj"]] },
    zip: { m: [["bomber"], ["work"], ["denimj"]], f: [["denimj"], ["bomber"]] } }, SHIRT_IN = 0xd8d2c3;
  function lookFit(L, fem) {
    const short = L.sleeve === L.skin, own = LOOKS_AS[short ? "short" : L.front === 3 ? "open" : L.front === 4 ? "zip" : "long"][fem ? "f" : "m"], suit = !fem && !short && L.shirt === L.pants, k = h32((L.shirt | 0) ^ Math.imul(L.skin | 0, 31) ^ (L.hair | 0), 271), V = suit ? ["suit"] : own[k % (CBZ.crowdGPU && CBZ.crowdGPU.greyed && CBZ.crowdGPU.greyed(L.hair) ? Math.min(LOOKS_AS.calm, own.length) : own.length)], X = V[2] || {}, dark = (((L.shirt >> 16) & 255) + ((L.shirt >> 8) & 255) + (L.shirt & 255)) < 330;
    const R = { cut: V[0], worn: V[1], torso: L.shirt, leg: (k >> 5) % 3 ? "slim" : "loose", denim: ((L.pants >> 16) & 255) + 24 < (L.pants & 255) ? 1 : undefined, legs: L.pants, collar: suit ? 0xe9e6dc : L.front === 3 && !short ? SHIRT_IN : dark ? 0xd9d5c8 : 0x3a3f48, accent: suit ? 0x7a2432 : V[0] === "denimj" || V[0] === "bomber" ? dimHex(L.shirt, 0.6) : dark ? [0xe8d9b0, 0xe8a83a, 0xd9d5c8][(k >> 7) % 3] : [0x24344d, 0xa8332b, 0x3a3f48][(k >> 7) % 3], wear: 1, foot: suit ? "oxford" : L.shoes === 0xd8d8d8 ? "sneaker" : (k >> 6) & 1 ? "work" : "loafer", shoes: L.shoes };
    Object.assign(R, X); const H = lookHat(L, fem); if (H) { R.hat = H.kind; R.hatHex = H.color; R.hatAcc = 0x2a1c12; }
    return tradeRecord("look" + (fem ? "f" : "m") + [L.shirt, L.pants, L.shoes, short ? 1 : 0, L.front | 0, k % 97, H ? H.kind + H.color : ""].join("."), CIVT, R, fem);
  }
  CBZ.cityLookFit = lookFit;                       // (by his look alone, the same on every machine: net/networld.js)
  // the hat of a walker in the country, near and far the same one (src/entities/crowdgpu.js hats)
  const FELT = [0x6b5236, 0x8a6a44, 0xb9a27c, 0x3a332c, 0xd6bd84];
  function lookHat(L, fem) {
    if (!CBZ.frontier || !on("COUNTRY_HATS")) return null; const k = h32((L.shirt | 0) + Math.imul(L.pants | 0, 7) ^ (L.hair | 0), 281) % 100;
    return k < (fem ? 14 : 44) ? { kind: fem ? "cowboy:lady" : "cowboy:cattleman", color: FELT[h32(L.skin ^ L.shirt, 283) % FELT.length] } : null;
  }
  CBZ.cityLookHat = lookHat;
  // his clothes' shape at once, over the crowd's own paint; the cloth itself is painted when there is time (redressSoon)
  function* shapeSteps(ch, L) {
    const fem = !!(ch.profile && ch.profile.fem), rec = lookFit(L, fem), F = fixOf(rec, ch), K = CBZ.wornKit; yield;
    if (F) shirtHem(ch, F);
    if (F && K) { K.wear(ch, F.worn, F.hex); yield; K.cuffs(ch, F.cuffs); K.legs(ch, rec.leg, false, F.as, F.foot); yield; }
    if (CBZ.footwear) { CBZ.footwear.restyle(ch, rec, rec.colors); yield; }
    yield* CBZ.charParts(function () { roleHat(ch, rec); }); if (ch._groomed && CBZ.charGroom) CBZ.charGroom(ch, null);
  }
  /* ..AND THE GARMENT ITSELF, in pieces once he is out: the print on it, the zip, the seams of the jeans, the shirt in an
     open jacket. He had the collar and the cuffs alone, on a body painted in one colour: of a blazer that was two lapels
     on a chest of the jacket's own cloth, no shirt in it and nothing below the waist. (His sheet is 256 across and lies on
     the pages all of them share, core/texfree.js lookTex; it is painted once a look, in a few milliseconds.) */
  function* garmentSteps(ch, L) {
    const rec = lookFit(L, !!(ch.profile && ch.profile.fem)); if (!CBZ.cityApplyClothes) return;
    const n = ch._dressN, on = begunAgain(ch, function () { CBZ.cityApplyClothes(ch, rec); if (CBZ.humanDressed) CBZ.humanDressed(ch); });
    if (CBZ.cityClothesTex) { CBZ.cityClothesTex(rec, ch); yield; }
    while (ch._lookOn === L && ch._dressN === n) { if (on.next().done) { ch._wears = rec; ch._wearsIn = rec.colors; return; } yield; }      // (not over what somebody else has put on him since)
  }
  // (CBZ.lookShapeLater: a list. Whoever sets it takes the pieces out of it himself: entities/crowdstore.js, peds.js cityTailorLook)
  CBZ.cityLookShape = function (ch, L) {
    if (!ch || !L || !on("CITY_CLOTH_SHAPE") || !on("CITY_CIV_WARDROBE")) return; ch._lookOn = L;
    if (ch._lookJ) { ch._lookJ.drop(); ch._lookJ = null; }
    const it = shapeSteps(ch, L), coat = garmentSteps(ch, L); if (CBZ.lookShapeLater) { CBZ.lookShapeLater.push(it, coat); return; }
    while (!it.next().done);
    if (CBZ.inPieces) ch._lookJ = CBZ.inPieces(coat, { name: "a walker's clothes", soon: true }); else while (!coat.next().done);
  };
  function civFit(spec, seed) {
    if (spec.look) return lookFit(spec.look, isFem(spec));
    const fem = isFem(spec), land = !!CBZ.frontier && h32(seed, 277) % 100 < 70, L = (land ? CIVC : CIV)[fem ? "f" : "m"], old = !land && spec.age >= 55;
    // (the colour he was dealt says the cloth; which of the cuts that have it near is his own)
    // (forty-five of them, and whoever stands beside him has something else on: dealt, not matched to a shirt)
    const i = old ? h32(seed, 241) % 5 : h32(seed, 241) % L.length, V = old ? (fem ? [L[17], L[3], L[19], L[16], L[22]] : [L[16], L[13], L[15], L[4], L[12]])[i] : L[i], best = h32(seed, 251) % V.cloth.length, q = V.cloth[best];
    return tradeRecord("civ" + (land ? "c" : old ? "o" : "") + (fem ? "f" : "m") + i + "." + best, CIVT, Object.assign({}, V, { torso: q[0], accent: q[1] || V.accent, collar: q[2] != null ? q[2] : V.collar, legs: V.legsSame ? q[0] : V.legs, wornHex: V.wornHex }), fem);
  }
  function herSuit(kind, seed) {
    const L = HER_SUIT[kind] || HER_SUIT.staff, k = h32(seed, 257) % L.length, q = L[k];
    return tradeRecord("her" + kind + k, { name: "Tailored Jacket", tier: kind === "staff" ? "work" : "money", who: "the top floor", ink: "" }, { cut: "suit2", torso: q[0], collar: q[1], accent: q[2], skirt: q[3] || undefined, legs: q[3] ? 0x2a2326 : 0x26282e, foot: "court", shoes: 0x17181c }, true);
  }
  // (a named suit on a woman: her own cut of it)
  CBZ.cityHerCut = function (rec, seed) { return rec && rec.id === "suit" && /^(exec|official|staff)$/.test(rec.uniform || "") ? herSuit(rec.uniform, Math.abs(seed | 0)) : rec; };
  Object.assign(CAT, {
    work: tradeRecord("work", { name: "Yard Clothes", tier: "work", who: "who runs a yard" }, { cut: "work", torso: 0x5b4a34, collar: 0x8f9398, accent: 0x8a7a58, legs: 0x3a4048, wear: 1, dust: 1, foot: "work" }),
    usmarshal: tradeRecord("usmarshal", { name: "Marshal's Waistcoat and Star", tier: "law", who: "the marshals", ink: "" }, { cut: "waist", torso: 0x3a2a1c, collar: 0xe2dccb, brass: 1, legs: DENIM, foot: "cowboy", shoes: 0x4a2f1c, duty: "sheriff", hat: "cowboy", hatHex: 0x4a3826, hatAcc: 0x1f1812 }),
    collector: tradeRecord("collector", { name: "Black Leather", tier: "street", who: "who comes for it", ink: "block" }, { cut: "coat", torso: 0x1b1a1c, collar: 0x5a1f24, legs: 0x23252b, foot: "combat", worn: "longcoat", gloves: 0x0f1012, groom: TOUGH }),
    henchman: tradeRecord("henchman", { name: "Dark Coat, No Tie", tier: "money", who: "the house", ink: "block" }, { cut: "coat", torso: 0x24262d, collar: 0x15161a, legs: 0x1c1d22, foot: "oxford", gloves: 0x0f1012, groom: { life: 5, hair: "buzz" } }),
  });

  /* ---- SLEEPING ROUGH ----------------------------------------------------------
     Owner: "bums looking much scarier". They were four shades of drab on the
     cleanest young men in the city: a brown leotard, combed hair, new trainers.
     What frightens at night is real: a shape that is not a body's (a coat to the
     shins, a blanket, a sack), no face under the hood, a beard nobody
     cut, a man bent over with one leg dragging, who smiles and has no teeth.
     Five people. Each row is one record, made once, so everybody dealt the same
     man shares his atlas, his coat and his hood in the crowd's sets.
       look     the painted layers (clothes.js PAINT.homeless)
       worn     what hangs over them (entities/wornkit.js)
       groom    what the life has done to the body (character.js charGroom) */
  const HAIR_ROUGH = [0x2a211a, 0x4a3b2c, 0x6d6456, 0x8d877b, 0x17120f];
  /* TWELVE PEOPLE, not one in twelve colours: what each has over his shoulders is a shape
     of its own (entities/wornkit.js), and so are his feet, his hat and what the years did.
     look: what is painted under it (clothes.js PAINT.homeless). sex: only he, or only she. */
  const BANDAGE = 0xb9ad92;
  const ROUGH = [
    { look: "coat", worn: "wintercoat", hat: "beanie:slip", capColor: 0x4b2c24, gloves: 0x3a332a, foot: "pair", hair: "long", limp: 0.45, tic: "mutter",
      cloth: [{ torso: 0x3b352d, collar: 0x7a6330, legs: 0x2d2c2b }, { torso: 0x3b352d, collar: 0x5c3034, legs: 0x3a3d42 }] },
    { look: "parka", worn: "parka", hat: "hood", capColor: 0x2b2e33, gloves: BANDAGE, foot: "twotaped", hair: "locs", limp: 0, hood: 1, tic: "stare",
      cloth: [{ torso: 0x4a4a36, collar: 0x2b2e33, legs: 0x35393f }, { torso: 0x4a4a36, collar: 0x33292a, legs: 0x4b4437 }] },
    { look: "bed", worn: "blanket", foot: "barefoot", hair: "locs", limp: 0.34, tic: "twitch", life: 6,
      cloth: [{ torso: 0x7c725e, collar: 0xa29a84, legs: 0x4a4d52 }, { torso: 0x51493e, collar: 0x968c74, legs: 0x5a5144 }] },
    { look: "layers", worn: "sack", hat: "bucket", capColor: 0x35352d, gloves: 0x2e2c29, foot: "work", hair: "bob", limp: 0.26, blind: 1, tic: "stare",
      cloth: [{ torso: 0x33363c, collar: 0x6a4a34, legs: 0x463f34 }, { torso: 0x33363c, collar: 0x4d5a48, legs: 0x2f3338 }] },
    { look: "liner", worn: "liner", hat: "hood", capColor: 0x1b1c20, gloves: 0x33302b, foot: "twobags", hair: "long", limp: 0.40, hood: 1, tic: "mutter",
      cloth: [{ torso: 0x26303c, collar: 0x26303c, legs: 0x232a33 }, { torso: 0x3a2a2a, collar: 0x3a2a2a, legs: 0x2a2626 }] },
    // the last one out of some army: a coat a head too long for him
    { look: "layers", worn: "greatcoat", hat: "trapper:one", capColor: 0x4a4a3a, capAccent: 0x7a6a50, gloves: BANDAGE, foot: "oneshoe", hair: "long", limp: 0.55, life: 6, blind: -1, tic: "stare", sex: "m",
      cloth: [{ torso: 0x474a3c, collar: 0x5b5344, legs: 0x3c3a30 }] },
    { look: "coat", worn: "twocoats", foot: "onebag", hair: "locs", limp: 0.30, tic: "mutter", gloves: 0x3a332a,
      cloth: [{ torso: 0x23262b, collar: 0x5a4632, legs: 0x33302b }, { torso: 0x23262b, collar: 0x59402f, legs: 0x3d4238 }] },
    { look: "liner", worn: "tarp", hat: "hood", capColor: 0x2a527c, gloves: BANDAGE, foot: "ragbag", hair: "long", limp: 0.20, hood: 1, tic: "twitch",
      cloth: [{ torso: 0x3a3d42, collar: 0x3a3d42, legs: 0x35322b }] },
    { look: "bed", worn: "sleepbag", hat: "beanie:slip", capColor: 0x3d4a3c, foot: "tworags", hair: "long", limp: 0.42, tic: "mutter",
      cloth: [{ torso: 0x5d5548, collar: 0x8f866f, legs: 0x4a4334 }] },
    { look: "layers", worn: "gutted", hat: "kerchief", capColor: 0x5a3430, hatFor: "f", foot: "twotaped", hair: "locs", limp: 0, tic: "twitch", life: 6,
      cloth: [{ torso: 0x3e3a34, collar: 0x6f6a58, legs: 0x3f3d35 }, { torso: 0x37423e, collar: 0x7a5a3a, legs: 0x33363b }] },
    // he had an office
    { look: "suit", worn: "oldsuit", foot: "barefoot", hair: "long", limp: 0.15, tic: "mutter", sex: "m",
      cloth: [{ torso: 0x3c3f49, collar: 0xa8a08a, legs: 0x3c3f49 }] },
    { look: "layers", worn: "skirtsthree", hat: "kerchief", capColor: 0x4d5245, gloves: 0x3a332a, foot: "ragbag", hair: "long", limp: 0.35, tic: "mutter", sex: "f",
      cloth: [{ torso: 0x59564e, collar: 0x6d3a34, legs: 0x3a332a }] },
    { look: "layers", worn: "housecoat", hat: "beanie:slip", capColor: 0x6b6350, gloves: BANDAGE, foot: "onebag", hair: "locs", limp: 0.25, tic: "stare", sex: "f", blind: 1,
      cloth: [{ torso: 0x8f6a6c, collar: 0x59564e, legs: 0x47433b }] },
  ];
  const _rough = Object.create(null);
  function roughFit(spec, seed) {
    const man = !isFem(spec), own = ROUGH.filter((r) => !r.sex || r.sex === (man ? "m" : "f")), i = h32(seed, 151) % own.length, R = own[i], v = h32(seed, 157) % R.cloth.length, h = h32(seed, 163) % HAIR_ROUGH.length, side = h32(seed, 167) & 1;
    const key = ROUGH.indexOf(R) + "|" + v + "|" + h + "|" + side + "|" + (man ? 1 : 0);
    if (_rough[key]) return _rough[key];
    const c = R.cloth[v], hair = HAIR_ROUGH[h], hat = R.hatFor && R.hatFor !== (man ? "m" : "f") ? undefined : R.hat;
    return (_rough[key] = {
      id: "homeless", name: "Slept-In Layers", tier: "street", who: "the streets", price: 0, drip: 0, footwear: R.foot, worn: R.worn,
      cap: !!hat, hat, capColor: R.capColor, capAccent: R.capAccent,
      colors: { look: R.look, torso: c.torso, arms: c.torso, collar: c.collar, legs: c.legs, shoes: 0x241d17, gloves: R.gloves },
      groom: { hair: R.hair, hairHex: hair, beard: man ? "matted" : null, beardHex: hair, life: R.life || (R.hood ? 3 : 2), blind: R.blind ? (side ? R.blind : -R.blind) : undefined, tic: R.tic, teeth: "bad", stoop: CBZ.wornKit ? CBZ.wornKit.bent(R.worn) : 0.25, limp: R.limp ? { side: side ? 1 : -1, sev: R.limp } : null },
    });
  }

  // ============================================================
  //  RE-DRESS — keep a body's CLOTH true to WHO IT IS RIGHT NOW.
  //
  //  THE GREY-TYCOON BUG: makePed paints the wardrobe exactly once, at
  //  spawn — but a ped's IDENTITY is rewritten after spawn by (a) crowd.js
  //  promotion, whose setLook() repaints the rig in the instanced body's
  //  flat shirt color, then (b) CBZ.cityPedDeal, which can land a BANKED
  //  tycoon/affluent identity on that body, and (c) CBZ.cityRecastForHour,
  //  whose night cast mints affluent whales. None of those repainted — so a
  //  remembered tycoon walked back in wearing the crowd's flat grey shirt.
  //  Fix: wrap both identity chokepoints (the established wrap pattern —
  //  no edits in crowd.js/schedule.js) and re-dress the body afterwards.
  // ============================================================
  // the body's CURRENT shirt tint, read even off a painted material —
  // crowd.js's setLook writes the instanced shirt hex onto whatever material
  // the torso carries, so this is the color the player just SAW walking.
  // Pure white = a painted material's untouched base → spawn-time outfit hex.
  function liveTorsoHex(ped) {
    const s = ped.char && ped.char.skinSlots, list = s && s.torso;
    if (list) for (let i = 0; i < list.length; i++) {
      const m = list[i];
      if (m && m.material && m.material.color && m.material.color.getHex) {
        const h = m.material.color.getHex();
        if (h !== 0xffffff) return h;
      }
    }
    return ped.outfit != null ? ped.outfit : 0x8a939c;
  }
  // a small stable integer per body so a re-dress picks the SAME business
  // composite every time (no blazer-color flicker across promotion/recast).
  function pedSeed(ped) {
    if (ped._fitSeed == null) {
      const nm = ped.name || "";
      let h = 0; for (let i = 0; i < nm.length; i++) h = (h * 31 + nm.charCodeAt(i)) | 0;
      ped._fitSeed = (h ^ (ped.slice | 0) ^ ((ped.outfit | 0) >> 4)) | 0;
    }
    return ped._fitSeed;
  }
  // WHO the body is, age/sex-wise — read off the ped, then off the rig it was
  // actually built from (character.js stamps band/ageYears/profile on it), so
  // a re-dress can never lose a child's age and put them back in adult cloth.
  function pedBand(p) {
    if (!p) return "adult";
    if (p.band) return p.band;
    if (p.char && p.char.band) return p.char.band;
    return bandOf({ age: pedAge(p) });
  }
  function pedAge(p) {
    if (!p) return null;
    if (p.ageYears != null) return p.ageYears;
    return (p.char && p.char.ageYears != null) ? p.char.ageYears : null;
  }
  function pedSex(p) {
    if (!p) return null;
    if (p.gender) return p.gender;
    const pf = p.char && p.char.profile;
    return pf ? (pf.fem ? "f" : "m") : null;
  }
  function fitOf(ped) {
    return CBZ.cityOutfitFor({
      archetype: ped.archetype, affluent: !!ped.affluent, job: ped.job, gang: ped.gang, isBoss: ped.isBoss, crewRank: ped.gang ? ped.isFamily ? FAMILY : ped.rank : null, vendor: ped.vendor,
      nation: ped.nation || CBZ.factions?.militaryCountry?.(ped),
      kind: ped.kind, cop: ped.kind === "cop", swat: ped.swat, rank: ped.copRank || ped.milRank, seed: pedSeed(ped),
      // the age/sex axes ride along on EVERY re-dress too (crowd promotion, the
      // hour recast, a schedule deal-in) — the grey-tycoon bug's age twin.
      sex: pedSex(ped), age: pedAge(ped), band: pedBand(ped), shirt: ped.outfit, look: ped._streetRow != null && ped.char ? ped.char._lookOn : undefined,
    });
  }
  /* THE STREET CHANGES ITS CLOTHES AT DUSK, one person a second, each out of sight. A coat
     painted and a hat cut for him took up to 25 ms in the one step it was done in (own
     bench on the Mac, 2026-12-22), a hitch every second for as long as the hour turns. His
     things are made a piece at a time first, 2 ms a step, and then he is dressed in them;
     asked for twice (a new hour and a new face), he is dressed once. */
  const changing = []; let atHim = null;
  function redressSoon(ped) {
    if (!ped || !ped.char || !CBZ.cityDressSteps) return redressPed(ped);
    if (atHim && atHim.ped === ped) atHim = null;                       // (somebody else by now: begin again)
    // (made this moment and not shown yet: he is shown in this, and not in what he was made in)
    if (ped._spawnHidden && ped._tailorJ && !ped._tailorJ.done && !ped._outfitPinned && CBZ.cityTailor) { const f = fitNow(ped); if (f && f.colors) { CBZ.cityTailor(ped, f); return; } }
    // Pooled replacements can already be visible when a detail is assigned.
    // Clear the previous occupant's dress before the next rendered frame.
    // (whom nobody sees goes first, and has the rest of it at once should he come into sight)
    if (detailJob(ped.job)) { if (seenNow(ped)) return redressPed(ped); const i = changing.indexOf(ped); if (i > 0) changing.splice(i, 1); if (i) changing.unshift(ped); return; }
    if (changing.indexOf(ped) < 0) changing.push(ped);
  }
  const seenNow = (p) => !(p.culled || !p.pos || CBZ.leave && CBZ.leave.unseen && CBZ.leave.unseen(p.pos));
  CBZ.cityRedressSoon = redressSoon;
  const fitNow = (ped) => ped._wornOutfit && !detailJob(ped.job) ? ped._wornOutfit : fitOf(ped);
  CBZ.cityFitNow = fitNow;
  const inHand = (ped) => !!(atHim && atHim.ped === ped) || changing.indexOf(ped) >= 0;      // (he is being dressed: whoever looks round for the undressed leaves him to it)
  /* WHOEVER IS SOMEBODY ELSE NOW (made, crowned, let go) changes his clothes where you do not see it: asked once a second. */
  const later = []; let laterT = 0;
  CBZ.cityRedressUnseen = function (ped) { if (ped && later.indexOf(ped) < 0) later.push(ped); };
  if (CBZ.onUpdate) CBZ.onUpdate(34.84, function (dt) {
    if (!later.length || (laterT -= dt) > 0) return; laterT = 1;
    for (let i = later.length - 1; i >= 0; i--) { const p = later[i]; if (p.dead || p.culled) later.splice(i, 1); else if (p.char && p.pos && (!CBZ.leave || !CBZ.leave.unseen || CBZ.leave.unseen(p.pos))) { later.splice(i, 1); redressSoon(p); } }
  });
  function* changeSteps(ped) {
    if (!ped._outfitPinned && ped.char.skinSlots) {
      const fit = fitNow(ped); yield;
      if (fit && fit.colors) yield* CBZ.cityDressSteps(ped.char, fit.colors, fit);
      yield;
    }
    redressPed(ped);
  }
  if (CBZ.onUpdate) CBZ.onUpdate(34.85, function () {
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return;
    if (!atHim && !changing.length) return;
    const until = performance.now() + 2, seen = (p) => detailJob(p.job) && seenNow(p), all = atHim && seen(atHim.ped) ? atHim.ped : changing.length && seen(changing[0]) ? changing[0] : null;
    if (all && (!atHim || atHim.ped !== all)) { if (atHim) changing.push(atHim.ped); atHim = null; }
    do {
      if (!atHim) { const p = changing.shift(); if (!p) return; if (p.dead || p.culled || p._parked || !p.char) continue; atHim = { ped: p, it: changeSteps(p) }; }
      let done = true;
      try { done = !atHim || atHim.it.next().done; } catch (e) { console.error("[redress]", e); }
      if (done) atHim = null;
    } while (performance.now() < until || all && atHim && atHim.ped === all);
  });
  function redressPed(ped) {
    if (!ped || ped.isPlayer || ped.dead || !ped.char || !ped.char.skinSlots) return;
    const opts = ped._crowd ? { iso: true } : null;   // pooled rigs get isolated materials (setLook tints in place)
    // A BODY WHOSE PAINTED LOOK CANNOT RENDER KEEPS THE DEFAULT LOOK. Set by
    // the integrity sweep below, and only ever after a re-dress has already
    // been TRIED and left a hole — without it a broken atlas and the repair
    // would take turns every sweep and the person would strobe. The plain
    // branch at the bottom is the guaranteed look, so fall straight to it.
    if (ped._outfitPinned) { plainRedress(ped, opts, true); return; }
    // A live posting outranks a civilian outfit carried over by a pool or
    // transfer. The corpse swap below still belongs to the player.
    if (ped._wornOutfit && !detailJob(ped.job)) { dressRig(ped.char, ped._wornOutfit.colors, ped._wornOutfit, opts); return; }
    const fit = fitOf(ped);
    if (ped.char._groomed && !(fit && fit.groom) && CBZ.charGroom) CBZ.charGroom(ped.char, null);      // (somebody else's body now: his own hair again)
    if (fit && fit.colors) { dressRig(ped.char, fit.colors, fit, opts); ped._castFit = fit.id; return; }
    if (ped._castFit || ped._crowd) plainRedress(ped, opts);
  }
  // ---- THE DEFAULT LOOK ----------------------------------------------------
  // An ordinary person in an ordinary shirt over jean legs. This is the branch
  // that was already here for "back to an ordinary person"; it is lifted into a
  // function because it is ALSO the answer to the owner's actual ask — a look
  // that needs no atlas, no painter and no cache entry, so it is the one
  // dressing this game can always perform, whatever else is broken.
  //   `force` fills legs/arms from the DEFAULT rather than from what the rig is
  // currently showing. A body that has just been through cityClothesRepairRig
  // is showing the REPAIR's colours, and sampling those back would make the
  // rescue grey permanent.
  function plainRedress(ped, opts, force) {
    const s = ped.char.skinSlots;
    // keep the shirt the body is visibly wearing (seamless against the
    // instanced crowd swap); liveTorsoHex falls back to the ped's own outfit hex
    const torso = liveTorsoHex(ped);
    let legs = force ? JEAN : readColor(s.legs);
    if (legs == null) legs = 0x363b46;
    // ARMS CONTINUITY: sample what the rig is wearing on the arms right now so a
    // re-dress doesn't pop a promoted body's sleeves to a different color the
    // instant you walk up; only fall back to the torso color when the sample
    // can't be read (no skinSlots / harness stub).
    let arms = force ? torso : readColor(s.arms);
    if (arms == null) arms = torso;
    // …BUT A SLEEVE IS NEVER SKIN. crowd.js's setLook used to copy the
    // imposter's one-mesh skin arm onto the real rig's whole arm, and this
    // continuity read then preserved that naked arm through every later
    // re-dress, forever — the owner's "nil outfit" body (2026-08-16 screenshot:
    // a dressed torso with bare shoulder-to-wrist arms). setLook now paints
    // real sleeves (CITY_CROWD_SLEEVES), and this is the healing half: an
    // UPPER-arm sample that exactly matches the rig's own built skin tone (or
    // its live head color — the promotion repaints the head) is the old broken
    // paint, not a shirt, so it takes the shirt color instead. Exact-hex
    // compares only — a tan shirt that merely resembles skin never trips this.
    if ((!CBZ.CONFIG || CBZ.CONFIG.CITY_CROWD_SLEEVES !== false) && arms != null) {
      const headHex = readColor(s.head);
      if (arms === ped.char.skinTone || (headHex != null && arms === headHex)) arms = torso;
    }
    // …AND A SHORT SLEEVE STAYS SHORT. ~45% of spawns (peds.js) and every
    // crowd promotion (crowd.js setLook) wear the tee short: shirt sleeve to
    // mid-bicep, the rig's own skin forearm. This re-dress painted the forearm
    // the shirt colour, so the first recast after a promotion quietly turned
    // every tee into a long sleeve. A forearm that is exactly this body's skin
    // (built tone, live head, live hands) under a shirt sleeve is kept.
    const colors = { legs, torso, collar: torso, arms, shoes: 0x2b2b2b };
    const fore = force ? null : readColor(s.armsLower);
    if (fore != null && fore !== arms &&
        (fore === ped.char.skinTone || fore === readColor(s.head) || fore === readColor(s.hands))) colors.forearms = fore;
    dressRig(ped.char, colors, { id: "basics", colors }, opts);
    ped._castFit = null;
    return colors;
  }
  CBZ.cityRedressPed = redressPed;
  function ensureCastWraps() {
    const rc = CBZ.cityRecastForHour;
    if (typeof rc === "function" && !rc._fitWrap) {
      const w = function (ped, r) { const changed = rc(ped, r); if (changed) redressSoon(ped); return changed; };
      w._fitWrap = true; CBZ.cityRecastForHour = w;
    }
    const dl = CBZ.cityPedDeal;
    if (typeof dl === "function" && !dl._fitWrap) {
      const w2 = function (ped) { const out = dl(ped); redressSoon(ped); return out; };
      w2._fitWrap = true; CBZ.cityPedDeal = w2;
    }
  }

  // WHO is this body, wardrobe-wise? The named-identity ladder (kept for the
  // PERCEPTION flags: cop/gang/drip/formal have mechanical meaning). A corpse
  // that's been through a swap wears whatever was left on it — that stamped
  // record (p._wornOutfit, set in finishSwap) outranks identity.
  function baseRecordOf(p) {
    if (!p) return null;
    if (p._wornOutfit && (p.dead || !detailJob(p.job))) return p._wornOutfit;
    // AGE FIRST, same law as the casting hook: what a child is wearing is a
    // child's clothes, so the corpse-swap NAME and the formal-kit read can
    // never resolve to a badge, a tux or crew colors on a nine-year-old.
    const band = pedBand(p);
    if (band !== "adult" && on("CITY_CHILD_WARDROBE")) {
      return CBZ.cityOutfitFor({
        archetype: p.archetype, job: p.job, seed: pedSeed(p),
        sex: pedSex(p), age: pedAge(p), band: band,
      });
    }
    if (detailJob(p.job)) return pinDetail();
    if (p.kind === "cop") return lawFit({ swat: p.swat, job: p.job, rank: p.copRank });
    if (p.gang && CAT["gang:" + p.gang]) return crewFit({ gang: p.gang, job: p.job, isBoss: p.isBoss, crewRank: p.isFamily ? FAMILY : p.rank, sex: pedSex(p) }, Math.abs(pedSeed(p) | 0));
    if (p.vendor || !(p.archetype === "vagrant" || p.archetype === "security")) { const sp = { job: p.job, archetype: p.archetype, vendor: p.vendor, sex: pedSex(p) }, n = Math.abs(pedSeed(p) | 0), t = tradeFit(sp, n); if (t) return t; if (p.vendor) return jobFit(p.job) || tradeFit(sp, n, "keeper of a shop"); }
    // uniformed trades: the corpse-swap record carries the NAME of what you
    // saw (you take "Hospital Scrubs", not "their street clothes")
    const jf = jobFit(p.job);
    if (jf) return jf;
    if (p.armyUnit && isArmy(p)) return CAT.soldier;          // a war soldier (city/army.js) wears the issue
    const a = p.archetype || "";
    const seed = pedSeed(p);
    if (a === "tycoon" || a === "billionaire" || a === "oldmoney") return (Math.abs(seed) & 1) ? CAT.tuxedo : suitRecord({ archetype: a, seed });
    if (p.affluent) {
      if (pedSex(p) === "f" && on("CITY_FEM_WARDROBE") && CAT.dress) return femGarment("dress", Math.abs(seed));
      return suitRecord({ archetype: a, affluent: true, seed });
    }
    if (a === "mobster" || a === "made" || a === "boss" || a === "exec") return suitRecord({ archetype: a, seed });
    return band === "adult" && on("CITY_CIV_WARDROBE") && !p.isPlayer ? fitOf(p) : null;      // (the street's own clothes: painted ones cannot be read off him)
  }

  // what is THIS body wearing? (corpse-swap + interact's "Take their X").
  // Identity decides the RECORD (name + cop/gang/drip/formal flags), but the
  // COLOR PAYLOAD is SAMPLED off the live rig — visual truth always wins, so
  // the fit you take is exactly the fit you saw (district wardrobe, tourist
  // brights, a vips repaint and all). Catalog records are never mutated: a
  // sampled result is a fresh copy.
  CBZ.cityOutfitOf = function (p) {
    buildGangOutfits();
    if (!p) return null;
    const rec = baseRecordOf(p);
    const sampled = sampleRigColors(p.char);
    if (rec) {
      if (!sampled) return rec;                // no rig to read — catalog truth
      const copy = Object.assign({}, rec);     // flags (cop/gang/drip/formal) ride along
      const flag = p.char?.skinSlots?.arms?.[1]?.material?.userData?.sleeveFlag;
      if (flag && (copy.id === "soldier" || copy.uniform === "general")) copy.nation = flag;
      copy.colors = Object.assign({}, rec.colors, sampled);  // belt/gloss kept, cloth sampled
      // a COMPOSITE fit (business blazer/shirt/tie): keep the item list so the
      // swap re-renders the real garment, but let the SAMPLED shirt color travel
      // (visual truth) — you take the blazer + tie you saw, in the shirt you saw.
      if (rec.composite) {
        copy.composite = Object.assign({}, rec.composite,
          { shirt: sampled.torso != null ? sampled.torso : rec.composite.shirt });
      }
      return copy;
    }
    // plain civvies: their actual rendered set travels with the swap. swiped:true
    // marks this as an EXPLICIT sampled fit so the plain-base→your-composite
    // substitution (applyPlayer / cityOutfitGetEffective) does NOT fire and
    // overwrite the stolen colors with your default white tee — taking a body's
    // clothes must actually re-dress you (and the portrait) in THEIR colors.
    const torso = sampled ? sampled.torso : (p.outfit != null ? p.outfit : 0x8a939c);
    const colors = sampled || { legs: 0x363b46, torso, collar: torso, arms: torso, shoes: 0x2b2b2b };
    return { id: "civvies", name: "their street clothes", tier: "street", who: "them", price: 0, drip: 0, colors, swiped: true };
  };

  // FORMAL KIT reads (bling.js attaches the meshes off these — its pooled,
  // despawn-safe rig-attachment pipeline): "tux" = white shirt-front panel +
  // bow-tie + pocket square; "suit" = the modest shirt-front sliver.
  CBZ.cityOutfitFormal = function () { const w = g.cityWornOutfit; return (w && w.formal) || null; };
  CBZ.cityOutfitFormalOf = function (p) {
    buildGangOutfits();
    const rec = baseRecordOf(p);
    return (rec && rec.formal) || null;
  };

  // ============================================================
  //  CORPSE SWAP — "Take their clothes" (interact.js). Stripping a body and
  //  changing is a BEAT of vulnerability: ~2.4s where you can't shoot
  //  (CBZ.cityMenuOpen is the engine's existing fire-block chokepoint).
  //  The trade is literal: the corpse is left wearing YOUR old fit.
  // ============================================================
  let _pendingSwap = null, _heldMenu = false, _copDressT = 0;
  CBZ.cityOutfitSwapWithCorpse = function (body) {
    const down = !!(body && (body.dead || (CBZ.cityIsKnockedOut && CBZ.cityIsKnockedOut(body))));
    if (!body || !down || body._clothesTaken) return false;
    if (_pendingSwap || (g.cityOutfitChanging || 0) > 0) return false;
    if (CBZ.player && (CBZ.player.dead || CBZ.player.driving)) return false;
    const theirs = CBZ.cityOutfitOf(body);
    if (!theirs) return false;
    body._clothesTaken = true;
    // §DISGUISE (a) — SEEN TAKING IT. The 2.4 s strip is already a beat of
    // vulnerability; now it is a beat of EXPOSURE too. Anyone alive and near
    // enough to watch means the uniform is burned before you have it on, which
    // is what makes the choice of where you drop somebody matter.
    _pendingSwap = { body, theirs, mine: worn(), witness: strippingWitness(body) };
    g.cityOutfitChanging = 2.4;
    if (!CBZ.cityMenuOpen) { CBZ.cityMenuOpen = true; _heldMenu = true; }   // hands full — can't shoot
    CBZ.city && CBZ.city.note("Stripping the " + theirs.name + " off the body, you're exposed…", 2.2);
    return true;
  };
  function finishSwap() {
    const sw = _pendingSwap; _pendingSwap = null;
    if (!sw) return;
    // the corpse is left in YOUR old fit (colors literally trade bodies —
    // sw.mine is the worn record, and the player rig is always painted from
    // the worn record, so the corpse gets your exact previous visible set).
    if (sw.body) {
      sw.body._wornOutfit = sw.mine;             // identity reads now see the traded cloth
      if (sw.body.char) {
        // the record rides along so the corpse inherits the PAINTED look too
        // (your old tux lands on them with its lapels, not a flat black tint)
        dressRig(sw.body.char, sw.mine.colors, sw.mine);
        sw.body.outfit = sw.mine.colors.torso;   // gore/cloth reads stay true
      }
      // re-mirror the corpse's attachments NOW: a magnate stripped of his tux
      // loses the shirt-front/bow on the spot (or gains yours, if you had one).
      if (CBZ.cityBlingResyncPed && !sw.body.armyUnit) CBZ.cityBlingResyncPed(sw.body);
    }
    // ---- THE ROLE RIDES WITH THE CLOTH -------------------------------------
    // A cop's shirt and a set's colours say who you are by themselves
    // (claimOf). Anything else is stamped with what the body really was: his
    // org in the words the people at the door use (orgOf: a soldier's
    // fatigues claim "army", a desk sergeant's shirt "police") and his true
    // job (cityTrueRole, never his cover). Always a copy: a catalog record is
    // shared, and a claim stamped on it would dress every later wearer.
    const theirs = Object.assign({}, sw.theirs);
    const body = sw.body;
    if (body && !theirs.cop && !theirs.gang) {
      const org = orgOf(body);
      // a war soldier has no rank on the city's ladder: he is a private
      const tr = (org === "army" && body.armyUnit && !body.milRank) ? { title: "Private" } : (CBZ.cityTrueRole ? CBZ.cityTrueRole(body) : null);
      const title = (tr && tr.title) || (org === "army" ? "Soldier" : org === "police" ? "Officer" : null);
      if (title) {
        theirs._claimRole = title;
        theirs._claimOrg = org;
        theirs._claimArms = (org || body.kind === "security" || body.armed) ? "gun" : "none";
      }
    }
    wearRecord(theirs);
    // (a) burned on arrival if somebody watched you take it.
    if (sw.witness) disguiseBlow(sw.witness, "I saw what you did to him.");
  }
  // anyone ALIVE, awake and close enough to have seen the strip. Cops count
  // double-strength (they are the ones who radio it), but any living witness
  // is enough — a uniform whose provenance was observed is not a disguise.
  // With `claim`, only that org's own people (cityDisguiseOrgWitness).
  function strippingWitness(body, claim) {
    const P = CBZ.player; if (!P || !body) return null;
    const px = P.pos.x, pz = P.pos.z, py = P.pos.y || 0;
    for (let q = 0; q < 3; q++) {
      const arr = q === 0 ? CBZ.cityCops : q === 1 ? CBZ.cityPeds : CBZ.cityArmy; if (!arr) continue;
      for (let i = 0; i < arr.length; i++) {
        const a = arr[i];
        if (!a || a.dead || a === body || a.isPlayer || a._parked || (a.ko || 0) > 0) continue;
        if (claim && !memberOf(a, claim)) continue;
        if (a.companion || a.recruited || a.controlled) continue;   // your own people don't tell
        if (a.enterT > 0 || (a.group && !a.group.visible)) continue; // indoors / not rendered
        const dx = a.pos.x - px, dz = a.pos.z - pz;
        if (dx * dx + dz * dz > 22 * 22) continue;
        // a man with his back to you, past arm's reach, is nobody watching
        // either (the bartender wiping the counter on the far side of the
        // street door saw every strip in the alley behind his bar)
        if (dx * dx + dz * dz > 36 && a.group) {
          const ry = a.group.rotation.y, d = Math.hypot(dx, dz) || 1;
          if ((Math.sin(ry) * -dx + Math.cos(ry) * -dz) / d < -0.15) continue;
        }
        // a wall between you is nobody watching
        if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(a.pos.x, (a.pos.y || 0) + 1.55, a.pos.z, px, py + 1.0, pz)) continue;
        return a;
      }
    }
    return null;
  }
  // IS ANYBODY CLOSE ENOUGH TO SEE WHO IS IN THE UNIFORM? The strip's own
  // rule (alive, awake, drawn, within 22 m), with nobody to leave out.
  // city/wanted.js asks it before a violent crime burns a cover: a rifle
  // fired from a roof two hundred metres off burns nobody's fatigues.
  const _nobody = {};
  CBZ.cityDisguiseWitness = function () { return strippingWitness(_nobody); };
  // ...and is one of the org you are dressed as looking? A blow thrown in front
  // of your own "colleagues" is no police work (city/wanted.js crime()).
  CBZ.cityDisguiseOrgWitness = function () { const c = disguise(); return c ? strippingWitness(_nobody, c) : null; };
  CBZ.cityOutfitSwapCancel = cancelSwap;
  function cancelSwap() {
    if (_pendingSwap && _pendingSwap.body) _pendingSwap.body._clothesTaken = false;      // (he still has them on)
    _pendingSwap = null;
    g.cityOutfitChanging = 0;
    if (_heldMenu) { CBZ.cityMenuOpen = false; _heldMenu = false; }
  }

  // ============================================================
  //  PER-FRAME (cheap): keep the player painted, run the change beat, and
  //  lazily wrap CBZ.cityPlayerDrip so the worn FIT counts at every rope/
  //  counter (idempotent, load-order-proof — the bling.js wrap pattern).
  // ============================================================
  // bought JEWELRY (tag:"jewelry": watches/chains/ring/grill) is neither a clothing
  // composite nor a legacy-equipped wearable, so neither playerDrip nor wornDrip
  // counts it. Sum the BEST owned piece per slot (the same pick bling renders) so a
  // sick watch/chain actually moves your club status. Owned == worn (no equip step).
  function jewelryDrip() {
    const e = CBZ.cityEcon; if (!e || !e.ITEMS) return 0;
    const best = {};
    for (const name in e.ITEMS) {
      const it = e.ITEMS[name];
      if (!it || it.tag !== "jewelry" || !it.drip) continue;
      if ((e.count ? e.count(name) : 0) <= 0) continue;
      const sl = it.slot || "_";
      if (!best[sl] || it.drip > best[sl]) best[sl] = it.drip;
    }
    let s = 0; for (const k in best) s += best[k];
    return s;
  }
  function ensureDripWrap() {
    const cur = CBZ.cityPlayerDrip;
    if (typeof cur !== "function" || cur._outfitWrap) return;
    const wrapped = function () { return (cur() | 0) + wornDrip() + jewelryDrip(); };
    wrapped._outfitWrap = true;
    CBZ.cityPlayerDrip = wrapped;
  }

  // ---- PERSIST the player wardrobe via the EXISTING save hook (contract [B]):
  //      g.cityFit + the owned composable set ride into the same world ledger
  //      that worldstate.js writes to localStorage AND netpersist.js syncs to
  //      the server — one collector, no new store. Idempotent lazy wraps
  //      (the bling.js pattern): worldstate.js may load after us.
  //
  //      STAMP BEFORE COMMIT: worldstate's commit() calls save() internally, so
  //      the fields must already be on the live ledger (g.cityWorld) when the
  //      inner commit runs — we stamp first, then delegate, so the very same
  //      save() that writes cash/bank also writes the wardrobe.
  function stampFit() {
    const ledger = g.cityWorld;
    if (!ledger || typeof ledger !== "object") return;
    ledger.cityFit = { shirt: fit().shirt, legs: fit().legs, items: fit().items.slice() };
    ledger.cityItemsOwned = Object.assign({}, itemsOwned());
    ledger.cityOutfitsOwned = Object.assign({}, ownedMap());   // catalog fits (tux etc.) too
    // LEDGER GAP fix: the actual WORN record (a catalog fit — tux/uniform/gang
    // colors — can override the composite while worn) never round-tripped at
    // all before. Without this, switching to a DIFFERENT character kept
    // whatever the outgoing character had g.cityWornOutfit set to (worn()'s
    // "only initialize if falsy" guard never resets it), so the newcomer would
    // visibly wear the last character's tux/uniform until they changed
    // clothes themselves. Plain data (catalog literal or the fitRecord()
    // synthetic record) — safe to structuredClone/JSON-copy whole.
    try { ledger.cityWornOutfit = JSON.parse(JSON.stringify(g.cityWornOutfit || null)); } catch (e) { ledger.cityWornOutfit = null; }
  }
  let _ensureSaveWraps_done = false;
  function ensureSaveWraps() {
    // ONE-SHOT INSTALL (chain-growth fix): the old guard checked the
    // module flag on the CURRENT top-of-chain function, so once any
    // later module wrapped above us the flag vanished from the top and
    // we re-wrapped EVERY tick - ~20 such modules made the commit chain
    // grow unboundedly (stack overflow on save; found by the P5 full-
    // stack harness). A module-local boolean wraps exactly once, ever.
    if (_ensureSaveWraps_done) return;
    _ensureSaveWraps_done = true;
    const commit = CBZ.cityWorldCommit;
    if (typeof commit === "function" && !commit._fitWrap) {
      const w = function () { stampFit(); return commit.apply(this, arguments); };
      w._fitWrap = true; CBZ.cityWorldCommit = w;
      // cityWorldCollect (the MP/persistence collector) points at the same inner
      // commit in worldstate.js — re-point it to the stamping wrap so the server
      // blob carries the wardrobe too.
      if (CBZ.cityWorldCollect && !CBZ.cityWorldCollect._fitWrap) {
        const col = CBZ.cityWorldCollect;
        const wc = function () { stampFit(); return col.apply(this, arguments); };
        wc._fitWrap = true; CBZ.cityWorldCollect = wc;
      }
    }
  }
  // RESTORE side: worldstate.js's beginRun/adopt populate g.cityWorld BEFORE our
  // first city tick (worldstate.js loads after us, so a load-time begin-run wrap
  // would miss the very first entry). Instead hydrate from the live ledger
  // whenever its object REFERENCE changes — covers fresh load, respawn, AND a
  // multiplayer adopt (which swaps the whole g.cityWorld object).
  let _hydratedLedger = null;
  function hydrateFitFromLedger() {
    const ledger = g.cityWorld;
    if (!ledger || ledger === _hydratedLedger) return;
    _hydratedLedger = ledger;
    trial = null;
    g.cityItemsOwned = Object.assign({}, ledger.cityItemsOwned || {});
    // FIX (found during the ledger-gap audit): this used to Object.assign INTO
    // the current ownedMap() (merge), so a fit bought by the OUTGOING
    // character stayed "owned" after switching to a different one — a real
    // cross-character bleed, not just a display bug (cityOwnsItem/cityWear
    // would let the newcomer wear it). REPLACE the set instead — every
    // ledger always at least has "street" seeded by ownedMap()'s own default.
    g.cityOutfitsOwned = Object.assign({ street: true }, ledger.cityOutfitsOwned || {});
    if (ledger.cityFit && typeof ledger.cityFit === "object") {
      g.cityFit = { shirt: ledger.cityFit.shirt, legs: ledger.cityFit.legs, items: Array.isArray(ledger.cityFit.items) ? ledger.cityFit.items.slice() : [] };
    } else {
      g.cityFit = { shirt: FIT_DEFAULT.shirt, legs: FIT_DEFAULT.legs, items: [] };
    }
    // LEDGER GAP fix: restore the actual WORN record too (not just the
    // composite) — a catalog fit (tux/uniform/gang colors) worn by the
    // OUTGOING character must not bleed onto the incoming one. Falls back to
    // null (worn()'s own lazy-init then defaults to Street Basics) when the
    // incoming ledger never wore anything.
    g.cityWornOutfit = (ledger.cityWornOutfit && typeof ledger.cityWornOutfit === "object") ? ledger.cityWornOutfit : null;
    g.cityOutfitId = g.cityWornOutfit ? g.cityWornOutfit.id : null;
    // Old saves grouped colourways by painter. Preserve the identifiable
    // worn suit without granting the player the other cuts or role uniforms.
    const old = g.cityWornOutfit;
    if (!old?.itemId && old?.id === "suit" && !old.swiped && !old.uniform && ownedMap().suit) {
      const id = "suit_" + (old.style | 0);
      if (CBZ.cityComposableSpec?.(id)) itemsOwned()[id] = true;
    }
    // always redress (body) here — a ledger swap changed SOMETHING (composite,
    // owned set, or the worn record itself), whether or not the current base
    // happens to be a "plain" one.
    applyPlayer();
  }
  // exposed so worldstate.js's applyToGame() can force a SYNCHRONOUS
  // hydrate+redress right after a ledger swap/load — this onUpdate(34.8) tick
  // only fires on the NEXT frame, which is late enough that a corner portrait
  // drawn this same frame would flash the pre-restore look (the reported
  // "resets to a white shirt after reload" symptom).
  CBZ.cityWardrobeHydrate = hydrateFitFromLedger;
  // and the stamp on its own: The Isles' save (worldstate.js cityWorldIsles)
  // writes the wardrobe without running Gang City's whole commit chain
  CBZ.cityWardrobeStamp = stampFit;
  CBZ.cityOutfitApplyPlayer = applyPlayer;

  // ============================================================
  //  THE DEFAULT-LOOK GUARANTEE — nobody may RENDER with a hole in them.
  //
  //  OWNER (2026-07-29, verbatim): "there's some weird NPCs that have no
  //  outfit, and it's like invisible where the outfit should be. It's dumb —
  //  instead of just having a default look."
  //
  //  THE PRODUCER WE FOUND is named in entities/character.js: a human rig was
  //  the one live thing in this engine that never tagged itself
  //  `userData.dynamic`, so city/mode.js's build-time static passes were free to
  //  merge its untagged chest / yoke / pelvis out of the scene graph and freeze
  //  what was left. That is fixed there, at the tag.
  //
  //  THIS IS THE FLOOR UNDER IT, because a tag fixes bodies built from now on
  //  and answers for exactly one producer. The garment seam has a second, worse
  //  failure available to it: every painted outfit is ONE material + ONE
  //  CanvasTexture shared by every wearer of the key, wearing alphaTest 0.5, so
  //  anything that kills that texture empties every wearer at once. clothes.js
  //  closes that class structurally (a self-healing cache, a clone bank that
  //  re-clones off the live entry, a dress() that refuses a degenerate box, a
  //  restore() that refuses to hand a dead flat original back to a body). What
  //  neither half can do is cure a body ALREADY walking around broken. So this
  //  is deliberately a REPAIR and not a diagnosis: whatever emptied the region,
  //  the person has their clothes back within a sweep — and the ratchet below
  //  COUNTS it, so the next producer cannot be invisible the way this one was.
  //
  //  IT ADDS NO UPDATE LOOP (CLAUDE.md: reuse an existing cadence). It is one
  //  branch of the onUpdate(34.8) tick this file already runs, on its own
  //  throttle, walking a rotating cursor — SWEEP_N bodies per sweep, so the
  //  whole city is covered every few seconds however big it gets and the
  //  per-frame cost is a constant, not a population multiple.
  //
  //  WHAT IT DELIBERATELY WILL NOT DO: it never un-hides a limb PIVOT, so
  //  gore.js's dismemberment survives it untouched (clothes.js's test is on the
  //  garment MESH, never on its ancestors — a severed leg is not a bare leg);
  //  it skips parked, culled and dead bodies; and on a healthy person it is
  //  seven property reads and no writes.
  //
  //  One-line revert: CBZ.CONFIG.CITY_OUTFIT_GUARANTEE = false.
  // ============================================================
  if (CBZ.CONFIG.CITY_OUTFIT_GUARANTEE == null) CBZ.CONFIG.CITY_OUTFIT_GUARANTEE = true;
  const SWEEP_EVERY = 0.33;        // level.js's retag beat — "it self-heals during play"
  const SWEEP_N = 24;              // bodies inspected per sweep
  let _integT = 0, _integCur = 0, _integRepaired = 0, _integPinned = 0;
  function guaranteeOn() { return CBZ.CONFIG.CITY_OUTFIT_GUARANTEE !== false; }
  // a body that is being a person on screen right now
  function integrityCandidate(p) {
    if (!p || p.isPlayer || p.dead || p._parked || p.culled) return false;
    if (!p.char || !p.char.skinSlots) return false;
    return !!(p.group && p.group.visible !== false);
  }
  function repairOutfit(ped) {
    const ch = ped.char;
    if (!CBZ.cityClothesBare(ch)) return false;
    const base = { torso: liveTorsoHex(ped), legs: JEAN }, was = ch._fitOn || null, shown = was ? null : sampleRigColors(ch);
    if (shown) { const fore = readColor(ch.skinSlots.armsLower); if (fore != null && fore !== shown.arms) shown.forearms = fore; }       // (a short sleeve stays short)
    // (1) give the body back a renderable set of garments. clothes.js owns this:
    //     it strips through the ONE sanctioned strip path first, then installs
    //     live flat materials on anything still drawing nothing.
    if (CBZ.cityClothesRepairRig) CBZ.cityClothesRepairRig(ch, base);
    // (2) put WHAT THEY HAD ON back on top, through the ordinary dressing path — a
    //     repaired officer must still come out looking like an officer, and a
    //     passer-by like himself. (It asked the wardrobe who he is instead: a man
    //     in his own pullover who had been given the trade "construction worker"
    //     after he was dressed came out in a hi-vis vest and other trousers.)
    const opts = ped._crowd ? { iso: true } : null;
    if (was) dressRig(ch, was.colors, was.rec, opts); else if (shown) dressRig(ch, shown, { id: "basics", colors: shown }, opts); else redressPed(ped);
    _integRepaired++;
    // (3) if the identity's OWN look is the thing that cannot render, the body
    //     keeps the default look and is never dressed in that look again. This
    //     is the terminating condition: without it the broken look and this
    //     sweep would take turns and the person would strobe.
    if (CBZ.cityClothesBare(ch)) {
      ped._outfitPinned = 1; _integPinned++;
      if (CBZ.cityClothesRepairRig) CBZ.cityClothesRepairRig(ch, base);
      plainRedress(ped, ped._crowd ? { iso: true } : null, true);
    }
    return true;
  }
  /* EVICTED, STILL IN HIS OFFICE SHIRT. Two doors into the street life write the
     new life on a body and never ask what it wears (aigoals.js tryEvict,
     scenedirector.js stageHobo: the man who jumps you at night was a passer-by
     in a clean tee). This walk already looks at everybody on screen every few
     seconds, so it asks for them, once a life. */
  function fellOnHardTimes(p) {
    // (a cop is dressed when he is made and gets his rank, and his county, a line later)
    if (p.kind === "cop" && !p.swat && !p._wornOutfit) { const now = (p.copRank || "") + "|" + (p.job || ""); if (now !== (p._rankShown || "|")) { p._rankShown = now; redressSoon(p); return; } }
    if (p.archetype !== "vagrant") { if (p._roughAsked) p._roughAsked = false; return; }
    if (p._roughAsked || p._castFit === "homeless" || p._wornOutfit || p._outfitPinned) return;
    p._roughAsked = true;
    redressSoon(p);
  }
  function integritySweep(dt) {
    if (!guaranteeOn() || !CBZ.cityClothesBare) return;
    _integT -= dt;
    if (_integT > 0) return;
    _integT = SWEEP_EVERY;
    // THE PLAYER IS ALWAYS ON SCREEN and is exactly one rig, so he is checked
    // every sweep rather than waiting his turn in the cursor. applyPlayer is
    // idempotent (it re-applies the worn record), so this cannot fight it.
    const pch = CBZ.playerChar;
    if (pch && pch.skinSlots && CBZ.cityClothesBare(pch)) {
      const w = worn();
      if (CBZ.cityClothesRepairRig) CBZ.cityClothesRepairRig(pch, w && w.colors);
      _integRepaired++;
      try { applyPlayer(); } catch (e) {}
    }
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return;
    const peds = CBZ.cityPeds || [], cops = CBZ.cityCops || [];
    const total = peds.length + cops.length;
    if (!total) { _integCur = 0; return; }
    const n = Math.min(SWEEP_N, total);
    for (let k = 0; k < n; k++) {
      if (_integCur >= total) _integCur = 0;
      const i = _integCur++;
      const p = i < peds.length ? peds[i] : cops[i - peds.length];
      if (integrityCandidate(p)) { try { repairOutfit(p); fellOnHardTimes(p); } catch (e) {} }
    }
  }

  /* ---- RATCHET (CLAUDE.md block law #5): CBZ.outfitIntegrityAudit() --------
     Walks every live, visible, unparked rig in cityPeds + cityCops, plus the
     player, and returns:
       rigs      bodies inspected
       bare      bodies currently RENDERING with a missing cloth region. THIS IS
                 THE OWNER'S BUG, COUNTED. Steady state 0 — reachable within one
                 full cursor pass (0.33 s x ceil(rigs / 24)) of any event.
       deadTex   dressed cloth materials whose atlas texture is dead. Steady
                 state 0; nonzero names a disposer that reached a shared clothes
                 texture (clothes.js rebuilds the cache entry on the next dress
                 of that key, so this decays on its own — but it should never be
                 nonzero at all, and if it is, find the disposer).
       repaired  cumulative repairs since load. 0 on a healthy build. A rising
                 number is not the guarantee failing, it is the guarantee
                 WORKING — and it means a producer is still out there.
     Reported beside them, never pinned: `pinned` (bodies whose painted look
     could not be made to render and now keep the default look — expected 0) and
     `setsRebuilt` (clothes.js atlas entries rebuilt from a dead texture —
     expected 0). Both are printed so a "fix" that just stops dressing anybody
     cannot pass: rigs and repaired have to stay honest beside bare.
     RUN AND PINNED 2026-08-04 (seed 90210, 600 sim ticks from a campaign boot,
     the whole live roster): rigs 128, bare 0, deadTex 0, repaired 0, pinned 0,
     setsRebuilt 0, instHeld 476, instHoles 0. bare / deadTex / instHoles are
     pinned at 0 in tools/math-gate.mjs; rigs and instHeld are EVIDENCE, not
     invariants — they move with the population, and they are printed so a "fix"
     that works by dressing nobody, or by switching the instancer off, cannot
     pass.

     WHAT THIS AUDIT COULD NOT SEE UNTIL TODAY, which is why instHeld exists.
     entities/pedinstance.js (default ON since 2026-08-03) stops a body part
     drawing by moving it to a private LAYER and drawing it from an
     InstancedMesh pool instead. clothMeshRenders() — the shared definition
     every line of this file rests on — tested visible / parent / geometry /
     material, and a layer-hidden mesh passes all four. Measured before the fix,
     same seed: 334 garment meshes on that layer, 334 of them called healthy,
     bare 0. So the guarantee that exists to stop a body rendering with a hole
     in it was blind to the newest thing that can put one there, and would have
     stayed blind however many times anybody ran it. clothes.js now asks the
     instancer (CBZ.pedInstanceDraws) and the repair hands the mesh back
     (CBZ.pedInstanceRelease) before rebuilding it. Verified by fault injection:
     parking one live chest's pool slot moves bare 0 -> 1 and instHoles 0 -> 1
     with nothing else about that mesh changed, and the body comes back on its
     own inside a sweep. */
  CBZ.outfitIntegrityAudit = function () {
    const BARE = CBZ.cityClothesBare, MATOK = CBZ.cityClothMatOk;
    const out = {
      rigs: 0, bare: 0, deadTex: 0, repaired: _integRepaired, pinned: _integPinned,
      setsRebuilt: CBZ.cityClothesSetsRebuilt ? CBZ.cityClothesSetsRebuilt() : 0,
      // WHAT THE INSTANCER IS HOLDING. entities/pedinstance.js draws most of
      // the city's garment boxes from pools and hides the originals on a
      // private layer; `instHeld` is how many of this audit's cloth meshes are
      // in its hands right now, and `instHoles` how many of those it is NOT
      // carrying — a garment that renders nothing while every other test in
      // this file calls it healthy. instHoles is the number to pin at 0.
      // Reported beside `bare` rather than folded into it because they are
      // different producers with different repairs, and a merged number would
      // hide which one moved. (instHoles is ALSO counted in `bare` — clothes.js
      // teaches clothMeshRenders about the layer — so bare stays the one
      // question "is anybody rendering with a hole in them".)
      instHeld: 0, instHoles: 0,
      // NAKED ARMS, COUNTED (the owner's 2026-08-16 "nil outfit" body: a
      // dressed torso with skin from shoulder to wrist). A body counts when
      // its UPPER-arm cloth is flat-painted exactly the rig's own built skin
      // tone while the torso wears a real (non-skin) color — the signature the
      // old crowd-promotion setLook left and plainRedress then preserved.
      // Deliberate skin-arm garments don't trip it: the painted tank is canvas
      // (readColor skips maps) and its flat fallback is excluded by fit id;
      // shirtless bodies (boxers/swimmers) fail the dressed-torso half. PIN AT
      // 0 — with CITY_CROWD_SLEEVES on, no producer is left.
      skinArms: 0, skinArmSample: [],
      guarantee: guaranteeOn(), sample: [],
    };
    if (!BARE) return out;
    const SLOTS = ["torso", "collar", "arms", "armsLower", "legs", "legsLower", "pelvis"];
    const seen = [];
    const pools = [CBZ.cityPeds, CBZ.cityCops];
    for (let q = 0; q < pools.length; q++) {
      const arr = pools[q]; if (!arr) continue;
      for (let i = 0; i < arr.length; i++) if (integrityCandidate(arr[i])) seen.push(arr[i]);
    }
    if (CBZ.playerChar && CBZ.playerChar.skinSlots) seen.push({ char: CBZ.playerChar, name: "player" });
    for (let i = 0; i < seen.length; i++) {
      const p = seen[i], ch = p.char, s = ch.skinSlots;
      out.rigs++;
      const holes = BARE(ch);
      if (holes) {
        out.bare++;
        if (out.sample.length < 6) {
          out.sample.push((p.name || p.job || p.kind || "?") + ":" + holes + (ch._clothesKey ? "@" + ch._clothesKey : ""));
        }
      }
      // naked-arm census (see the field doc above): exact-hex compares only.
      // TWO skins to compare against, both exact: the rig's BUILT tone, and the
      // LIVE head color — crowd promotion paints head+arms with the imposter's
      // own palette hex (crowd.js SKINS), which is not the built tone, so an
      // audit that only asked skinTone was blind to the most common producer.
      const tank = p._castFit === "wifebeater" ||
        (ch._clothesKey != null && String(ch._clothesKey).indexOf("wifebeater") === 0) ||
        (ch === CBZ.playerChar && g.cityOutfitId === "wifebeater");
      if (!tank) {
        const armHex = readColor(s.arms), torsoHex = readColor(s.torso), headHex = readColor(s.head);
        const armIsSkin = armHex != null &&
          ((ch.skinTone != null && armHex === ch.skinTone) || (headHex != null && armHex === headHex));
        if (armIsSkin && torsoHex != null && torsoHex !== armHex) {
          out.skinArms++;
          if (out.skinArmSample.length < 6) out.skinArmSample.push((p.name || p.job || p.kind || "?") + (p._crowd ? "/crowd" : ""));
        }
      }
      const DRAWS = CBZ.pedInstanceDraws;
      if (!MATOK && !DRAWS) continue;
      for (let k = 0; k < SLOTS.length; k++) {
        const list = s[SLOTS[k]];
        if (!list) continue;
        for (let j = 0; j < list.length; j++) {
          const mesh = list[j];
          if (!mesh) continue;
          const m = mesh.material;
          if (MATOK && m && m.map && !MATOK(m)) out.deadTex++;
          if (DRAWS) {
            const held = DRAWS(mesh);
            if (held !== null) { out.instHeld++; if (held === false && !(CBZ.cityLimbOff && CBZ.cityLimbOff(mesh))) out.instHoles++; }
          }
        }
      }
    }
    return out;
  };
  let _outfitAcc = 0, _dripWrapDone = false, _castRecastDone = false, _castDealDone = false;
  /* THE ISLES SELL CLOTHES AND KEEP THEM ON YOU (config.js ECONOMY_MODES):
     what you wear is laid over whatever another game painted on the rig, and
     again when something paints it off. Its own people dress themselves. */
  let _isleKey;
  function isleTick(dt) {
    ensureSaveWraps();
    hydrateFitFromLedger();
    const ch = CBZ.playerChar;
    if (_appliedId === null || _appliedOf !== wearing() || !ch || ch._clothesKey !== _isleKey) { applyPlayer(); _isleKey = ch ? ch._clothesKey : null; }
    if (!((g.cityOutfitChanging || 0) > 0)) return;
    if (CBZ.player && CBZ.player.dead) { cancelSwap(); return; }
    g.cityOutfitChanging -= dt;
    if (g.cityOutfitChanging > 0) return;
    g.cityOutfitChanging = 0;
    if (_heldMenu) { CBZ.cityMenuOpen = false; _heldMenu = false; }
    finishSwap();
  }
  CBZ.onThird(34.8, function (dt) {
    if (g.mode !== "city" && CBZ.economyMode && CBZ.economyMode()) { isleTick(dt); return; }
    if (g.mode !== "city") {
      // (who comes into Frontier's jail as a visitor or by a hole in its wall is in his own there: frontier/jail.js)
      if (_appliedId !== null && !(CBZ.jailHost && CBZ.jailHost.guest && CBZ.jailHost.guest())) {
        // leaving the city in PAINTED cloth: strip it (restores the rig's flat
        // geometry+materials) and hand the look back to the mode that owns it —
        // applyPlayerRole would otherwise tint a canvas texture (orange tux).
        if (CBZ.cityApplyClothes && CBZ.playerChar && CBZ.playerChar._clothesKey != null) {
          CBZ.cityApplyClothes(CBZ.playerChar, null);
          if (CBZ.applyPlayerRole && CBZ.player) CBZ.applyPlayerRole(CBZ.player.role);
        }
        _appliedId = null;                        // jail roles own the rig now; repaint on re-entry
      }
      if (_pendingSwap) cancelSwap();
      return;
    }
    if (!_dripWrapDone) { ensureDripWrap(); if (CBZ.cityPlayerDrip && CBZ.cityPlayerDrip._outfitWrap) _dripWrapDone = true; }
    if (!_castRecastDone || !_castDealDone) {
      ensureCastWraps();
      if (CBZ.cityRecastForHour && CBZ.cityRecastForHour._fitWrap) _castRecastDone = true;
      if (CBZ.cityPedDeal && CBZ.cityPedDeal._fitWrap) _castDealDone = true;
    }
    ensureSaveWraps();
    // (asked every step: the record. What a plain shirt is made up of: with the rest, below)
    const w = worn(), dirty = _appliedId === null || !trial && !PLAIN_BASE[w.id] && _appliedOf !== w;
    const changing = (g.cityOutfitChanging || 0) > 0;
    _outfitAcc += dt || 0;
    if (!dirty && !changing && _outfitAcc < 0.15) return;
    dt = _outfitAcc;
    _outfitAcc = 0;
    hydrateFitFromLedger();
    buildGangOutfits();
    if (_appliedId === null || _appliedOf !== wearing()) applyPlayer();
    // §DISGUISE: the close look and the breakers. Nothing to do unless you
    // wear somebody's uniform.
    const _noSim = !!(CBZ.net && CBZ.net.noSim && CBZ.net.noSim());
    if (!_noSim) lookTick(dt);
    // COPS wear the painted uniform too (badge/belt/patches) — makeCop lives
    // in police.js, which we don't edit: a cheap throttled sweep dresses any
    // not-yet-painted cop rig through the same API. One pass per cop, ever
    // (the painted key sticks on the rig), and only when clothes.js is loaded.
    if (!_noSim && CBZ.cityApplyClothes) {
      _copDressT -= dt;
      if (_copDressT <= 0) {
        _copDressT = 0.8;
        const cops = CBZ.cityCops;
        if (cops) for (let i = 0; i < cops.length; i++) {
          const c = cops[i];
          if (c && !c.dead && c.char && c.char.skinSlots && c.char._clothesKey === undefined && !inHand(c)) redressSoon(c);      // (whole, it was 65 to 170 ms a man)
        }
      }
    }
    // …and NOBODY renders with a hole in them (see THE DEFAULT-LOOK GUARANTEE).
    // Its own throttle, this tick — no second update loop.
    integritySweep(dt);
    // the change beat: count it down, then the swap lands
    if ((g.cityOutfitChanging || 0) > 0) {
      if (CBZ.player && CBZ.player.dead) { cancelSwap(); return; }
      g.cityOutfitChanging -= dt;
      if (g.cityOutfitChanging <= 0) {
        g.cityOutfitChanging = 0;
        if (_heldMenu) { CBZ.cityMenuOpen = false; _heldMenu = false; }
        finishSwap();
      }
    }
  });
})();
