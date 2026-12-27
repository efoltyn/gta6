/* ============================================================
   world/archipelago_map.js — THE ISLANDS, AS DATA.

   This file is the whole map of the archipelago game. Nothing here is code
   that builds anything: it is a list world/archipelago.js reads. Edit it,
   reload, and the sea is laid out differently. A custom map is another
   object of the same shape assigned to CBZ.ARCHIPELAGO_MAP before
   world/archipelago.js builds (or ?isles=<id> to start on another island).

   THE SHAPE
     name      what the map is called
     origin    {x, z} world metres the whole map is shifted by. The game's
               other worlds share one coordinate plane (prison z~0, disaster
               island z~600, Gang City z~-700 and the continent round it), so
               the archipelago is laid out far from all of them.
     spawn     the id of the island you start on
     view      the haze: fogNear / fogFar (m). Islands closer than fogFar
               can be seen; one closer than build m (from its shore) is
               built for real, and dropped again past drop m.
     islands   one row per island:
       id      a short name (tools, ?isles=)
       name    what it is called
       x, z    its centre, metres from the origin
       R       its radius (m); the town plan scales with it (200..280)
       style   which town it is (world/island_plan.js STYLES):
                 harbour   the disaster island's harbour town
                 downtown  towers wherever a frontage faces its street
                 estates   villas and houses, no towers
                 works     sheds and yards, a port
       seed    the placement salt: same style, a different town
       airstrip  true: a runway on reclaimed land off the east coast, with
                 a jet waiting on it
       land      what makes it this island and no other. Lengths in layout
                 metres (u east, v south of the centre, on a 240 m island),
                 colors as linear albedo, all of it optional:
         sand, rock, turf {lush, olive, dry}, paint {kind: [hex]}
         rise    how high the plain climbs (4), coast: headlands (0.19 R)
         mountain {form, u, v, r, peak}, hills [{u, v, r, peak, form}]
                 forms: world/island_landforms.js; no mountain: the volcano
         lagoon  {u, v, r, long, yaw, depth, mouth (bearing), channel}
         shelf   {flat, depth, crest}: a coral flat, a reef, then the drop
         styles, maxTowers: which facades its districts wear
         marks   what stands on it and nowhere else (island_landmarks.js)
   Every island also has its harbour, a speedboat on the quay, and (if the
   plan gave it a tower with an open roof) a helicopter on a rooftop pad.

   Islands must stand at least 6 km apart (two full islands at a time is the
   budget: the one you leave and the one you reach).
============================================================ */
(function () {
  "use strict";
  const CBZ = (window.CBZ = window.CBZ || {});
  if (CBZ.ARCHIPELAGO_MAP) return;     // a page or a tool already chose a map
  CBZ.ARCHIPELAGO_MAP = {
    name: "The Windward Isles",
    origin: { x: 0, z: 30000 },
    spawn: "port-royal",
    view: { fogNear: 420, fogFar: 5600, build: 2100, drop: 3300 },
    islands: [
      /* PORT ROYAL: the old colonial harbor, black sand under a smoking volcano. */
      { id: "port-royal", name: "Port Royal", x: 0, z: 0, R: 240, style: "harbour", seed: 0, airstrip: true, land: {
        sand: [0.088, 0.079, 0.072], rock: [0.052, 0.046, 0.042], maxTowers: 0,
        styles: { shop: ["victorian", "stone", "brick"], house: ["victorian", "queenanne", "brickhouse"], villa: ["plantation", "greekrev"] },
        paint: { shop: [0xd9bb7c, 0xc9957c, 0xe2dac6, 0xa3b3a2, 0xc4a9a0, 0xd8c89e, 0x9aabb2, 0xe6dfd0],
          house: [0xe2dac6, 0xd9bb7c, 0xc9957c, 0xa3b3a2, 0xd8c89e, 0x9aabb2], hotel: [0xe2dac6], civic: [0xe6dfd0] },
        marks: [{ kind: "fort", u: 176, v: 150 }],
      } },
      /* HIGHGATE: glass towers under a bald granite sugarloaf, white sand. */
      { id: "highgate", name: "Highgate", x: 6400, z: -2300, R: 250, style: "downtown", seed: 11, airstrip: true, land: {
        sand: [0.52, 0.475, 0.395], rock: [0.17, 0.155, 0.14],
        mountain: { form: "dome", u: 104, v: -146, r: 70, peak: 124 },
        hills: [{ u: -142, v: -128, r: 58, peak: 52, form: "dome" }, { u: -198, v: -16, r: 32, peak: 12 }],
        styles: { shop: ["hightech", "artdeco", "stone", "brutalist"], house: ["techhouse", "desertmod"], tower: ["intl", "postmodern", "sunburst"] },
        paint: { tower: [0x5b6b82, 0x6f7e96, 0x8a98ac, 0x49566b, 0x5e7d86, 0x9aa7b4], shop: [0xb9b8b2, 0x9a9c9c, 0xc8c2b4, 0x8e9498, 0xd2cec4, 0xa9a294] },
        marks: [{ kind: "mast", on: "mountain" }],
      } },
      /* PALM CAY: a coral ring round a lagoon; the highest thing on it is a palm. */
      { id: "palm-cay", name: "Palm Cay", x: -5900, z: -3600, R: 220, style: "estates", seed: 23, airstrip: true, land: {
        sand: [0.60, 0.535, 0.435], rock: [0.21, 0.195, 0.165], rise: 2.3, coast: 0.25,
        turf: { lush: [0.062, 0.104, 0.028], olive: [0.088, 0.110, 0.036], dry: [0.165, 0.145, 0.066] },
        mountain: { form: "dome", u: 158, v: -128, r: 30, peak: 7 },
        hills: [{ u: 196, v: -36, r: 22, peak: 3 }],
        lagoon: { u: -82, v: -112, r: 66, long: 1.25, yaw: -0.5, depth: 2.7, mouth: -2.45, channel: 14, reach: 80 },
        shelf: { flat: 118, depth: 2.5, crest: 0.75 },
        styles: { house: ["desertmod", "ranch", "techhouse"], villa: ["spanish", "plantation", "romanvilla"] },
        paint: { house: [0xeee8da, 0xe6d9c0, 0xd9e0dc, 0xefe2cc, 0xe2cdb6], villa: [0xf0eade, 0xe8dcc6, 0xe6d2bc], shop: [0xe6d9c0, 0xd9e0dc, 0xe2cdb6, 0xeee8da] },
        marks: [{ kind: "stilts" }],
      } },
      /* IRONWORKS: half a red mountain, cut away in benches, and the stacks that burned it. */
      { id: "ironworks", name: "Ironworks", x: 2300, z: 7000, R: 230, style: "works", seed: 37, airstrip: true, land: {
        sand: [0.190, 0.165, 0.140], rock: [0.125, 0.074, 0.046], coast: 0.12,
        turf: { lush: [0.060, 0.070, 0.026], olive: [0.082, 0.080, 0.032], dry: [0.135, 0.105, 0.055] },
        mountain: { form: "quarry", u: -92, v: -104, r: 100, peak: 66 },
        hills: [{ u: 140, v: -146, r: 40, peak: 24 }, { u: 84, v: -170, r: 32, peak: 17 }],
        styles: { works: ["brick", "brutalist"], house: ["brickhouse", "ranch"] },
        paint: { works: [0x8a5a44, 0x7a4a38, 0x6e6a64, 0x9a6a4c, 0x7d7a72, 0x5e625f], shed: [0x8a5a44, 0x6e6a64, 0x7a4a38], shop: [0x8a5a4c, 0x9e7462, 0x8e8a80, 0xa98a6c] },
        marks: [{ kind: "stacks", u: 26, v: -46 }],
      } },
      /* SAINT ANNE: two green spires out of the sea, and terraces to the top of the hill. */
      { id: "saint-anne", name: "Saint Anne", x: -6900, z: 4300, R: 260, style: "harbour", seed: 51, airstrip: true, land: {
        sand: [0.455, 0.335, 0.170], rock: [0.088, 0.076, 0.060], maxTowers: 0, coast: 0.22,
        turf: { lush: [0.034, 0.092, 0.018], olive: [0.052, 0.100, 0.022], dry: [0.098, 0.112, 0.036] },
        mountain: { form: "piton", u: -176, v: -56, r: 62, peak: 142 },
        hills: [{ u: -122, v: -158, r: 50, peak: 101, form: "piton" }, { u: 34, v: -146, r: 86, peak: 32, form: "terrace" }, { u: 152, v: -104, r: 46, peak: 19, form: "terrace" }],
        styles: { shop: ["victorian", "brick", "stone"], house: ["plantation", "victorian", "queenanne", "adobe"] },
        paint: { shop: [0xd8c06a, 0xb7c48c, 0xd88f6c, 0xe6dfd0, 0x8fb0a4, 0xe0b48a], house: [0xe6dfd0, 0xd8c06a, 0x9fc0a0, 0xd89a80, 0xb7c48c, 0x93b4c0] },
        marks: [{ kind: "chapel", u: 34, v: -146 }],
      } },
    ],
  };
})();
