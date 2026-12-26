/* ============================================================
   units/manifest.js — every unit NPC War can field, by id: what it is
   CALLED (one and many) and its real collective noun. Data only.

   This is the ONLY place a unit's name lives. The war room, the HUD and the
   end card read it (CBZ.unitKit.label(id, n) -> "40 gorillas"), so a side is
   always a number and the real name of the thing: "1 Bengal tiger",
   "200 soldiers", "3 M1 Abrams". Never "RED", never an invented army.

   `group` is the real collective noun and is left OUT where there is none
   (a crash of rhinos, yes; nothing invented for a raccoon). Presets may use
   it ("a troop of gorillas"); plain labels never need it.

   A row here also says the unit has a file: units/species/<id>.js or
   units/vehicles/<id>.js, loaded at START by CBZ.unitKit.need(). `needs`
   lists extra engine files the unit file depends on (studio-root relative).
============================================================ */
(function () {
  "use strict";
  const W = typeof window !== "undefined" ? window : globalThis;
  const CBZ = W.CBZ || (W.CBZ = {});
  function S(name, plural, group) { const r = { kind: "species", name: name, plural: plural }; if (group) r.group = group; return r; }
  // the cat engine (units/kit/felid.js) and the kit it stands on
  const FELID = ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js", "units/kit/felid.js"];
  // men: the unit word follows the size, as an army counts it
  function menGroup(n) {
    return n <= 12 ? "squad" : n <= 50 ? "platoon" : n <= 250 ? "company" : n <= 1000 ? "battalion" : n <= 5000 ? "brigade" : "division";
  }
  // every dog and wild canid is one family: src/units/kit/canid.js (its body
  // lofts through loft.js's sweep, its feet plant through gait.js)
  const CANID = ["units/kit/gait.js", "units/kit/loft.js", "city/wildlife/beast_kit.js", "units/kit/canid.js"];
  // every drone draws on the hull kit's geometry and the drone kit
  const DRONE = ["units/kit/hull.js", "units/kit/drone.js"];
  CBZ.UNIT_MANIFEST = {
    men: { kind: "men", name: "man", plural: "men", group: menGroup },

    // ---- land -------------------------------------------------------------
    gorilla: Object.assign(S("gorilla", "gorillas", "troop"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js"] }),
    bengal_tiger: Object.assign(S("Bengal tiger", "Bengal tigers", "streak"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js"] }),
    lion: Object.assign(S("lion", "lions", "pride"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js"] }),
    white_lion: Object.assign(S("white lion", "white lions", "pride"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js", "units/species/lion.js"] }),
    cheetah: Object.assign(S("cheetah", "cheetahs", "coalition"), { needs: FELID }),
    snow_leopard: Object.assign(S("snow leopard", "snow leopards", "leap"), { needs: FELID }),
    gray_wolf: Object.assign(S("gray wolf", "gray wolves", "pack"), { needs: CANID }),
    arctic_wolf: Object.assign(S("Arctic wolf", "Arctic wolves", "pack"), { needs: CANID }),
    coyote: Object.assign(S("coyote", "coyotes", "pack"), { needs: CANID }),
    black_bear: Object.assign(S("black bear", "black bears", "sloth"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js", "units/species/brown_bear.js"] }),
    brown_bear: Object.assign(S("brown bear", "brown bears", "sloth"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js"] }),
    polar_bear: Object.assign(S("polar bear", "polar bears", "sloth"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js", "units/species/brown_bear.js"] }),
    african_elephant: Object.assign(S("African elephant", "African elephants", "herd"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js"] }),
    white_rhino: Object.assign(S("white rhino", "white rhinos", "crash"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js"] }),
    giraffe: S("giraffe", "giraffes", "tower"),
    zebra: S("zebra", "zebras", "dazzle"),
    bison: Object.assign(S("bison", "bison", "herd"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js"] }),
    moose: Object.assign(S("moose", "moose", "herd"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js", "units/species/bison.js"] }),
    elk: Object.assign(S("elk", "elk", "herd"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js", "units/species/bison.js"] }),
    caribou: Object.assign(S("caribou", "caribou", "herd"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js", "units/species/bison.js"] }),
    whitetail_deer: S("whitetail deer", "whitetail deer", "herd"),
    white_stag: S("white stag", "white stags", "herd"),
    wild_boar: S("wild boar", "wild boar", "sounder"),
    mountain_goat: S("mountain goat", "mountain goats", "herd"),
    bighorn_sheep: S("bighorn sheep", "bighorn sheep", "flock"),
    red_fox: Object.assign(S("red fox", "red foxes", "skulk"), { needs: CANID }),
    raccoon: S("raccoon", "raccoons"),
    cottontail_rabbit: S("cottontail rabbit", "cottontail rabbits", "colony"),
    jackrabbit: S("jackrabbit", "jackrabbits"),
    snowshoe_hare: S("snowshoe hare", "snowshoe hares"),
    cow: S("cow", "cows", "herd"),
    pig: S("pig", "pigs"),
    sheep: S("sheep", "sheep", "flock"),
    goat: S("goat", "goats", "herd"),
    horse: Object.assign(S("horse", "horses", "herd"), { needs: ["units/kit/gait.js", "units/kit/quadrig.js", "units/kit/loft.js"] }),
    // the chicken is the bird kit's (world/birdkit.js), lofted with loft.js
    chicken: Object.assign(S("chicken", "chickens", "flock"), { needs: ["units/kit/loft.js", "world/birdkit.js"] }),
    // the war room's "1000 DOGS": the canid family's dog rows
    dog: Object.assign(S("dog", "dogs", "pack"), { needs: CANID }),

    // ---- water ------------------------------------------------------------
    great_white_shark: S("great white shark", "great white sharks", "shiver"),
    megalodon: S("megalodon", "megalodons"),
    hammerhead_shark: S("great hammerhead", "great hammerheads", "shiver"),
    bull_shark: S("bull shark", "bull sharks", "shiver"),
    orca: S("orca", "orcas", "pod"),
    dolphin: S("dolphin", "dolphins", "pod"),
    humpback_whale: S("humpback whale", "humpback whales", "pod"),
    tuna: S("bluefin tuna", "bluefin tuna", "school"),
    marlin: S("blue marlin", "blue marlin"),
    barracuda: S("great barracuda", "great barracudas", "school"),
    fish: S("mackerel", "mackerel", "school"),
    sardine: S("sardine", "sardines", "school"),
    manta_ray: S("giant manta ray", "giant manta rays"),
    sea_turtle: S("green sea turtle", "green sea turtles", "bale"),

    // ---- vehicles ---------------------------------------------------------
    /* Every vehicle draws itself in its own file. `needs` is the shared kit
       it builds on: units/kit/hull.js (the wheeled-body kit) or city/mil_air.js
       (the airframe loft kit). The same files are Gang City's: Fort Brandt
       parks these units (city/island_military.js). */
    m1_abrams: V("M1 Abrams", "M1 Abrams", "ground", []),
    bradley_ifv: V("M2 Bradley", "M2 Bradleys", "ground", []),
    stryker_apc: V("Stryker", "Strykers", "ground"),
    hmmwv: V("Humvee", "Humvees", "ground", ["units/kit/hull.js"]),
    jltv: V("JLTV", "JLTVs", "ground", ["units/kit/hull.js"]),
    maxxpro_mrap: V("MaxxPro MRAP", "MaxxPro MRAPs", "ground", ["units/kit/hull.js"]),
    m35_truck: V("M35 cargo truck", "M35 cargo trucks", "ground", ["units/kit/hull.js"]),
    fmtv: V("FMTV truck", "FMTV trucks", "ground", ["units/kit/hull.js"]),
    m270_mlrs: V("M142 HIMARS", "M142 HIMARS launchers", "ground", ["units/kit/hull.js"]),   // the id keeps the census name (the model is the M142, one six-round GMLRS pod)
    patriot_launcher: V("Patriot launcher", "Patriot launchers", "ground", ["units/kit/hull.js"]),
    technical: V("technical", "technicals", "ground", ["units/kit/hull.js"]),
    ah64_apache: V("AH-64 Apache", "AH-64 Apaches", "air", ["city/mil_air.js"]),
    uh60_black_hawk: V("UH-60 Black Hawk", "UH-60 Black Hawks", "air", ["city/mil_air.js"]),
    f35: V("F-35", "F-35s", "air", ["city/mil_air.js"]),
    harrier: fighter("AV-8B Harrier II", "Harriers"),
    f16: fighter("F-16 Fighting Falcon", "F-16s"),
    f15: fighter("F-15 Eagle", "F-15s"),
    rafale: fighter("Rafale", "Rafales"),
    mq9_reaper: V("MQ-9 Reaper", "MQ-9 Reapers", "air", ["city/mil_air.js"]),
    b52: V("B-52", "B-52s", "air", ["city/mil_air.js"]),
    b2_spirit: V("B-2 Spirit", "B-2 Spirits", "air", []),            // draws itself (units/vehicles/b2_spirit.js)
    a400m: V("A400M", "A400Ms", "air", []),                         // draws itself (units/vehicles/a400m.js)
    // ---- drones (src/battle/drones.js flies them; units/kit/drone.js: warheads, carriers, weak spots, the Switchblade family)
    fpv_drone: V("FPV strike drone", "FPV strike drones", "air", DRONE),
    switchblade_600: V("Switchblade 600", "Switchblade 600s", "air", DRONE),
    switchblade_300: V("Switchblade 300", "Switchblade 300s", "air", DRONE),
    shahed_136: V("Shahed-136", "Shahed-136s", "air", DRONE),
    shahed_launcher: V("Shahed-136 launcher truck", "Shahed-136 launcher trucks", "ground", ["units/kit/hull.js"]),
  };
  // a vehicle row: `domain` ground|air, `needs` engine files its build uses.
  // A group of vehicles is a platoon (4 tanks) / troop / flight: left to the
  // unit file (`group`), never invented here.
  function fighter(name, plural) {
    return Object.assign(V(name, plural, "air", ["city/mil_air.js"]), { file: "units/vehicles/fighters.js" });
  }
  function V(name, plural, domain, needs) { return { kind: "vehicle", name: name, plural: plural, domain: domain, needs: needs }; }
})();
