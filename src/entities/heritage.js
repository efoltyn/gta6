/* ============================================================
   entities/heritage.js — WHO IS IN THIS PRISON, AND WHICH CAR HE RUNS WITH.

   OWNER (2026-09-05): different races in the jail game, men only.
   OWNER (2026-09-28): "look at the colorful bands on people's arms. That's
   really dumb. Instead of a colorful band showing what gang you're in, it's
   the race. We already have races. Make races more clear and make more of
   them. And those are the gangs. That's how it is in real life."

   A real US state-prison yard sorts itself into racial "cars": the Southern
   Mexican-American car, the Black car, the White car, the Paisas (Mexican
   nationals, who run apart from the Southsiders), the Asians, and "the
   others" (everyone the big four don't absorb). No armband says which car a
   man is in — his FACE does, his hair, and above all his INK. So this file
   authors people, and every heritage names the car it rides in (`car`); the
   yard politics (systems/prisoncars.js, ai.js) read `CBZ.heritageCar(id)` and
   never paint a colour on anybody.

   SIXTEEN HERITAGES, each a coherent look with real variation inside it —
   a skin RANGE (neighbouring groups overlap, as they do in life), hair colour
   odds, bald odds, facial-hair odds, eye colours, a measured face of
   its own (entities/faces.js), grey-hair odds, tattoo odds + which INK SETS, and how likely the
   jumpsuit top is tied at the waist over a tank (the only way arm ink shows).
   The weights are the shape of a US state prison's men: ~33% Black, ~30%
   White, ~24% Hispanic, ~4% Asian, and the rest.

   One roll (heritageRoll) produces a complete `look` that IS a character.js
   colour object — makeCharacter(look) builds the body, heritageApply(ch, look)
   stamps the tags the wardrobe reads and hands his ink family to
   entities/tattoo.js, which draws the pieces and inks whatever of him is
   bare skin (tank arms, hands, face, throat). Ink multiplies under the skin
   colour, so reactions.js's flash / gore's corpse tint / mugshot's skinTone
   read all keep working.

   THE INK IS THE REAL IDENTIFIER. Each car has its ink cultures, drawn as
   the pieces those cultures wear (tattoo.js). Words are real words, numbers
   are area codes and home states; no real gang's name or symbol is drawn:
     chicano    fine-line black-and-grey: a rose or the two masks in clouds,
                script across the forearm, an area code in old english, a
                rosary at the wrist, throat script, three dots by the eye
     paisa      sparse: his home state in script, a small star or cross
     dots       dotted marks by the eye and down the forearm
     block      area codes in old english, a banner, knuckle letters
     script     one word down the inside of the forearm / on the throat
     teardrop   one teardrop under the eye
     web        a spiderweb over the elbow / on the neck
     blackwork  the heaviest set: barbed wire, skulls, dice, webs on the
                elbows and behind the ear, a packed band at the wrist
     vory       eight-point stars, domes, a dagger, finger rings
     sleeve     irezumi: wind bars, blossoms, a wave sea
     yant       rows of Khom-style script, the nine spires
     batok      geometric linework bands
     tribal     Polynesian bands
     chest      under the shirt: nothing shows on head or arm
   The old "skinhead" heritage is GONE as a race: a subculture is not an
   ethnicity. heritageRoll("skinhead") still answers (old callers) with a
   white man, shaved, in the blackwork set; "skinhead" still paints as an ink
   key, and it paints the blackwork set.

   API
     CBZ.HERITAGE                    the catalogue (id -> def), CBZ.HERITAGE_IDS
     CBZ.HERITAGE_CARS               the six car ids
     CBZ.heritageCar(id)             -> car id ("south" … "others"), null if unknown
     CBZ.heritagesOfCar(car)         -> [heritage ids] riding in that car
     CBZ.heritageRoll(id?, rng?, o?) -> look (a makeCharacter colour object +
                                       {heritage, yardCar, beard, bald, ink, tank};
                                       the rig gets ch.heritage / ch.yardCar / ch.ink —
                                       `yardCar`, because `.car` means a vehicle here)
     CBZ.heritageRollCar(car, rng?, o?) -> a look from that car, weighted
     CBZ.heritageApply(ch, look)     stamp the tags and hand his ink to tattoo.js
     CBZ.heritageCensus()            live counts (preset metric)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const CARS = ["south", "black", "white", "paisa", "asian", "others"];

  // ---- the catalogue -------------------------------------------------------
  // car      the yard car he rides with (one of CARS)
  // weight   share of the anonymous crowd (US state-prison shape, men only; sums to 100)
  // skins    the RANGE — every roll picks one, so brothers still differ. As
  //          skin is measured: pale is pink, olive is yellowest in the middle,
  //          the darkest is nearly without colour. (They were all one orange.)
  // hair     colour pool. How it grows and how it is worn: character.js hairPick
  // bald     odds of a shaved head (no hair mesh at all)
  // beard    odds per facial-hair style (character.js c.beard), first hit wins
  // grey     odds his hair (and beard) has gone grey — the old-timers
  // ink      odds of tattoos at all; sets: which ink set when inked
  // tank     odds the jumpsuit top is tied at the waist over a tank (bare arms)
  // eyes     weighted eye colours (names from CBZ.human.eyeColours)
  // The face itself (nose, lips, lids, jaw) is entities/faces.js: a measured
  // face per heritage and sixty-one brothers and sisters of it (look.face).
  const BLACKHAIR = [0x141010, 0x1a120c, 0x0d0b0a];
  const H = {
    // ---------------------------------------------------------------- BLACK CAR
    black: { name: "Black", car: "black", weight: 29,
      skins: [0x875f46, 0x78533d, 0x6b4a37, 0x583d2e, 0x473126, 0x38271f, 0x2a1d18],
      hair: BLACKHAIR,
      bald: 0.20, beard: { full: 0.20, goatee: 0.28, moustache: 0.06, stubble: 0.15 }, grey: 0.07,
      ink: 0.50, sets: [["block", 3], ["script", 3], ["chest", 2], ["teardrop", 1], ["web", 0.5]], tank: 0.38,
      eyes: [["dark", 8], ["brown", 2]] },
    caribbean: { name: "Afro-Caribbean (Jamaican / Haitian)", car: "black", weight: 4,
      skins: [0x6b4a37, 0x583d2e, 0x473126, 0x38271f, 0x2a1d18, 0x231611],
      hair: BLACKHAIR,
      bald: 0.10, beard: { full: 0.28, goatee: 0.18, stubble: 0.18 }, grey: 0.06,
      ink: 0.35, sets: [["script", 3], ["block", 1], ["chest", 1]], tank: 0.35,
      eyes: [["dark", 8], ["brown", 2]] },
    // ---------------------------------------------------------------- WHITE CAR
    white: { name: "White", car: "white", weight: 25,
      skins: [0xe6beae, 0xeeccbf, 0xe9c4b5, 0xe7c1b2, 0xe0b6a4, 0xdeb3a0, 0xdbae9a],
      hair: [0x4a3526, 0x2a2018, 0x7a4a2e, 0x8f7350, 0x7a3f24, 0x8c7a68, 0x5a4636],
      bald: 0.18, beard: { full: 0.22, goatee: 0.20, stubble: 0.22, moustache: 0.08 }, grey: 0.10,
      ink: 0.55, sets: [["web", 2], ["script", 2], ["blackwork", 1.5], ["teardrop", 0.5]], tank: 0.40,
      eyes: [["brown", 3], ["hazel", 2], ["blue", 3], ["green", 1.5], ["grey", 1]] },
    easteuro: { name: "Eastern European", car: "white", weight: 5,
      skins: [0xe5bfad, 0xe8c4b4, 0xe9c6b6, 0xdfb7a3, 0xedccbe],
      hair: [0x4a3526, 0x2a2018, 0x8c7a68, 0x8f7350, 0x6a5a48],
      bald: 0.32, beard: { stubble: 0.35, goatee: 0.08, full: 0.06 }, grey: 0.10,
      ink: 0.75, sets: [["vory", 4], ["web", 1]], tank: 0.55,
      eyes: [["blue", 4], ["grey", 3], ["green", 2], ["brown", 2], ["hazel", 1]] },
    // ----------------------------------------------------------- SOUTH (SUR) CAR
    latino: { name: "Mexican-American", car: "south", weight: 11,
      skins: [0xdbb59d, 0xd4aa90, 0xcfa388, 0xba8b6f, 0xb18366, 0xad7e62, 0xa07357],
      hair: [0x121315, 0x1a120c, 0x0d0b0a],
      bald: 0.42, beard: { goatee: 0.38, moustache: 0.20, stubble: 0.15 }, grey: 0.05,
      ink: 0.88, sets: [["chicano", 5], ["dots", 1], ["teardrop", 1], ["script", 1]], tank: 0.62,
      eyes: [["dark", 3], ["brown", 5], ["hazel", 2], ["amber", 1]] },
    centralam: { name: "Central American (Salvadoran / Guatemalan / Honduran)", car: "south", weight: 4,
      skins: [0xba8b6f, 0xad7e62, 0xa07358, 0x976b51, 0x845c45],
      hair: [0x0d0b0a, 0x121315, 0x141010],
      bald: 0.28, beard: { goatee: 0.22, moustache: 0.18, stubble: 0.15 }, grey: 0.04,
      ink: 0.60, sets: [["script", 2], ["chicano", 2], ["dots", 2], ["teardrop", 0.5]], tank: 0.50,
      eyes: [["dark", 6], ["brown", 4]] },
    carlatino: { name: "Caribbean Latino (Puerto Rican / Dominican / Cuban)", car: "south", weight: 4,
      skins: [0xe4c3af, 0xd4aa90, 0xba8b6f, 0xa07357, 0x885f46, 0x78533d, 0x583d2e],
      hair: [0x0d0b0a, 0x1a120c, 0x2a2018, 0x3a2a1e],
      bald: 0.12, beard: { goatee: 0.32, full: 0.15, stubble: 0.20, moustache: 0.06 }, grey: 0.06,
      ink: 0.60, sets: [["script", 3], ["chicano", 1], ["web", 1], ["block", 1]], tank: 0.45,
      eyes: [["brown", 5], ["dark", 4], ["hazel", 2], ["green", 0.5]] },
    // ---------------------------------------------------------------- PAISA CAR
    mexican: { name: "Mexican national (Paisa)", car: "paisa", weight: 5,
      skins: [0xba8b6f, 0xad7e62, 0xb28366, 0xa07358, 0x976b51, 0x845c45],
      hair: [0x0d0b0a, 0x141010, 0x1a120c],
      bald: 0.06, beard: { moustache: 0.45, stubble: 0.18, goatee: 0.10 }, grey: 0.12,
      ink: 0.25, sets: [["paisa", 4], ["script", 1]], tank: 0.30,
      eyes: [["dark", 6], ["brown", 4]] },
    // ---------------------------------------------------------------- ASIAN CAR
    eastasian: { name: "East Asian (Chinese / Korean / Japanese)", car: "asian", weight: 1.5,
      skins: [0xe9ceba, 0xe9ceba, 0xe2c4ad, 0xdcb9a0, 0xd6b196],
      hair: [0x0d0b0a, 0x121315],
      bald: 0.05, beard: { stubble: 0.12, goatee: 0.08, moustache: 0.04 }, grey: 0.06,
      ink: 0.40, sets: [["sleeve", 4], ["script", 1]], tank: 0.30,
      eyes: [["dark", 7], ["brown", 3]] },
    seasian: { name: "Southeast Asian (Vietnamese / Cambodian / Laotian / Hmong)", car: "asian", weight: 1.5,
      skins: [0xd2ab8f, 0xcba183, 0xbf9374, 0xb08465, 0x9f7456],
      hair: [0x0d0b0a, 0x121315, 0x141010],
      bald: 0.08, beard: { stubble: 0.12, goatee: 0.10, moustache: 0.08 }, grey: 0.04,
      ink: 0.60, sets: [["yant", 3], ["sleeve", 2], ["script", 2], ["dots", 1]], tank: 0.45,
      eyes: [["dark", 7], ["brown", 3]] },
    filipino: { name: "Filipino", car: "asian", weight: 1,
      skins: [0xd0a78b, 0xc69a7c, 0xb68a6b, 0xb08365, 0xa77a5c],
      hair: [0x0d0b0a, 0x121315, 0x1a120c],
      bald: 0.08, beard: { stubble: 0.14, goatee: 0.14, moustache: 0.10 }, grey: 0.05,
      ink: 0.55, sets: [["batok", 3], ["script", 2], ["tribal", 1]], tank: 0.45,
      eyes: [["dark", 7], ["brown", 3]] },
    // --------------------------------------------------------------- THE OTHERS
    native: { name: "Native American", car: "others", weight: 2.5,
      skins: [0xb9876d, 0xa4745b, 0x9c6d55, 0x91644d, 0x805643],
      hair: [0x0d0b0a, 0x141010],
      bald: 0.04, beard: { stubble: 0.10, moustache: 0.05 }, grey: 0.08,
      ink: 0.40, sets: [["script", 2], ["chest", 2], ["web", 1], ["dots", 1]], tank: 0.35,
      eyes: [["dark", 6], ["brown", 4]] },
    islander: { name: "Pacific Islander (Samoan / Tongan / Hawaiian)", car: "others", weight: 1.5,
      skins: [0xb6876b, 0xa97a5e, 0xa17358, 0x986b52, 0x855c45],
      hair: [0x0d0b0a, 0x141010],
      bald: 0.12, beard: { goatee: 0.30, full: 0.22, stubble: 0.20 }, grey: 0.05,
      ink: 0.88, sets: [["tribal", 1]], tank: 0.72,
      eyes: [["dark", 6], ["brown", 4]] },
    mideast: { name: "Middle Eastern", car: "others", weight: 1.5,
      skins: [0xe1bea9, 0xdbb59d, 0xd6ad93, 0xcca084, 0xb6896b],
      hair: [0x0d0b0a, 0x1a120c, 0x2a2018],
      bald: 0.15, beard: { full: 0.50, stubble: 0.30, goatee: 0.08 }, grey: 0.08,
      ink: 0.12, sets: [["script", 1]], tank: 0.15,
      eyes: [["brown", 5], ["dark", 3], ["hazel", 2], ["green", 1]] },
    southasian: { name: "South Asian", car: "others", weight: 1,
      skins: [0xc39878, 0xaf8464, 0x9e7455, 0x956d4f, 0x825d43, 0x704e39, 0x624432],
      hair: [0x0d0b0a, 0x141010],
      bald: 0.10, beard: { full: 0.38, stubble: 0.30, moustache: 0.18 }, grey: 0.08,
      ink: 0.15, sets: [["script", 1]], tank: 0.20,
      eyes: [["dark", 6], ["brown", 3], ["hazel", 1]] },
    mixed: { name: "Mixed race", car: "others", weight: 2.5,
      skins: [0xdbb59d, 0xd4aa90, 0xba8b6f, 0xa07358, 0x885f46, 0x77533d, 0x6b4a36],
      hair: [0x0d0b0a, 0x1a120c, 0x2a2018, 0x4a3526],
      bald: 0.14, beard: { goatee: 0.24, stubble: 0.20, full: 0.12 }, grey: 0.05,
      ink: 0.50, sets: [["script", 3], ["block", 1], ["web", 1], ["sleeve", 1], ["chest", 1]], tank: 0.40,
      eyes: [["brown", 5], ["dark", 3], ["hazel", 2], ["green", 0.6], ["amber", 0.6]] },
  };
  /* SKIN for whoever is only a colour (a far crowd, a face in the stands): fair
     to dark, one ramp for every file that used to keep a list of its own. */
  const SKIN_TONES = [0xedccbe, 0xe8c4b4, 0xe5bfad, 0xdfb7a3, 0xd6aa92, 0xcc9e84, 0xba8b6f, 0xa27459, 0x845c45, 0x6b4937, 0x4e362a, 0x39271f];
  const IDS = Object.keys(H);
  let totalW = 0;
  for (let i = 0; i < IDS.length; i++) totalW += H[IDS[i]].weight;
  // old ids that are no longer a heritage: id -> {as, over} (applied under the caller's own `over`)
  const ALIAS = {
    skinhead: { as: "white", over: { bald: true, hairStyle: "buzz", ink: "blackwork", tank: true } },
  };

  function heritageCar(id) {
    if (!id) return null;
    if (H[id]) return H[id].car;
    if (ALIAS[id]) return H[ALIAS[id].as].car;
    return null;
  }
  function heritagesOfCar(car) { return IDS.filter((id) => H[id].car === car); }

  // ---- rolling -------------------------------------------------------------
  function pickW(list, r) {
    let t = 0;
    for (let i = 0; i < list.length; i++) t += list[i][1];
    let x = r * t;
    for (let i = 0; i < list.length; i++) { x -= list[i][1]; if (x <= 0) return list[i][0]; }
    return list[list.length - 1][0];
  }
  function pick(list, r) { return list[Math.min(list.length - 1, (r * list.length) | 0)]; }
  function rollId(r, ids) {
    const pool = ids || IDS;
    let tw = totalW;
    if (ids) { tw = 0; for (let i = 0; i < pool.length; i++) tw += H[pool[i]].weight; }
    let x = r * tw;
    for (let i = 0; i < pool.length; i++) { x -= H[pool[i]].weight; if (x <= 0) return pool[i]; }
    return pool[pool.length - 1];
  }
  // a deterministic rng from a name, so a named man looks the same every boot.
  // mulberry32 over an FNV-1a hash. The old one was a bare mod-2^31 LCG: every
  // roll eats a near-fixed number of draws, so the heritage draw sampled the
  // LCG's lattice and a 20k-man census came out with the South car 3 points
  // short and the Islanders 1 point over the weights.
  function seeded(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 0x01000193);
    let s = h >>> 0;
    return function () {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function toRng(rng) { return typeof rng === "function" ? rng : (typeof rng === "string" ? seeded(rng) : Math.random); }
  // grey: the colour pulled most of the way to a cool silver, keeping a hint of what it was
  function greyOf(hex, r) {
    const g = r < 0.5 ? 0x9a9690 : 0xc8c4bc, t = 0.72;
    const a = [hex >> 16 & 255, hex >> 8 & 255, hex & 255], b = [g >> 16 & 255, g >> 8 & 255, g & 255];
    return (Math.round(a[0] + (b[0] - a[0]) * t) << 16) | (Math.round(a[1] + (b[1] - a[1]) * t) << 8) | Math.round(a[2] + (b[2] - a[2]) * t);
  }
  /* o.build "f" / o.age: a woman has her own cuts and no beard; under eighteen
     nobody is bald, bearded, grey or inked; past forty the grey comes with the
     years. Neither given: a man of the yard, his grey head telling his age. */
  function rollFrom(id, r, o) {
    const d = H[id], fem = !!o && o.build === "f", age = o && o.age != null && isFinite(o.age) ? +o.age : null, kid = age != null && age < 18, man = !fem && !kid; let cut = 0;
    const look = {
      heritage: id,
      yardCar: d.car,
      skin: pick(d.skins, r()),
      hair: pick(d.hair, r()),
      hairStyle: (cut = (r() * 4294967296) | 0, null),
      bald: r() < d.bald && man && !(age != null && age < 24),
      beard: null, ink: "", tank: false,
    };
    // facial hair: one style at most, odds independent per style, first hit wins
    const bk = Object.keys(d.beard); let beard = null;
    for (let i = 0; i < bk.length; i++) if (r() < d.beard[bk[i]]) { beard = bk[i]; break; }
    if (r() < d.ink * (fem ? 0.4 : 1)) look.ink = pickW(d.sets, r());
    look.tank = r() < d.tank;
    const EC = (CBZ.human && CBZ.human.eyeColours) || null;
    const eyeName = d.eyes ? pickW(d.eyes, r()) : null;
    if (EC && eyeName && EC[eyeName] != null) look.eye = EC[eyeName];
    // whose face: which of the sixty-one of his heritage (entities/faces.js). Three draws, as his nose, lips
    // and lids took, so that every man who had a name before keeps his hair and his ink
    look.face = Math.min(60, (r() * 61) | 0); r(); r();
    // the old-timers: the hair goes grey (character.js tones the brows and a
    // stubble off c.hair, so they follow)
    const gr = r(), gs = r(), grey = age == null ? (d.grey || 0) : age < 38 ? 0 : Math.min(0.9, (age - 36) / (fem ? 60 : 32));
    if (gr < grey) { look.hair = greyOf(look.hair, gs); if (age == null) look.years = gs < 0.4 ? 1 : 2; }
    if (beard === "full" && (gs * 7) % 1 < 0.55) beard = "boxed";      // (half of them keep it short)
    if (man && !(age != null && age < 20)) look.beard = beard;
    if (kid) look.ink = "";
    look.hairStyle = cutOf(id, cut, { fem: fem, age: age != null ? age : look.years ? 30 + 15 * look.years : null, yard: man });
    return look;
  }
  function heritageRoll(id, rng, over) {
    const r = toRng(rng);
    const inkSeed = typeof rng === "string" ? "ink|" + rng : null;
    const alias = id && ALIAS[id];
    if (alias) id = alias.as;
    if (!id || !H[id]) id = rollId(r());
    const look = rollFrom(id, r, over);
    if (alias) Object.assign(look, alias.over);
    if (over) Object.assign(look, over);
    if (inkSeed && look.inkSeed == null) look.inkSeed = inkSeed;
    return look;
  }
  /* ---- WHO LIVES IN A TOWN -------------------------------------------------
     The weights above are a prison's. Out in the street a person used to be a
     skin off one list and hair off another, a side parting, a name off a third:
     copper hair on the darkest face, a Priya who was a Viking. Now he is
     somebody's child first, and skin, hair, cut, beard, face and name follow. */
  const TOWN = { black: 21, caribbean: 5, white: 35, easteuro: 6, latino: 8, centralam: 3, carlatino: 6, mexican: 4, eastasian: 5, seasian: 3, filipino: 2.5, native: 1.5, islander: 1, mideast: 3, southasian: 4, mixed: 4 };
  const lum = (h) => (0.30 * (h >> 16 & 255) + 0.59 * (h >> 8 & 255) + 0.11 * (h & 255)) / 255;
  const greyHair = (h) => { const r = h >> 16 & 255, b = h & 255; return lum(h) > 0.42 && Math.abs(r - b) < 26; };
  const unit = (n) => { let t = Math.imul((n | 0) ^ 0x9e3779b9, 0x85ebca6b); t ^= t >>> 13; t = Math.imul(t, 0xc2b2ae35); return ((t ^ (t >>> 16)) >>> 0) / 4294967296; };
  for (const id of IDS) { H[id]._l = H[id].skins.map(lum); H[id]._h = H[id].hair.map(lum); }
  /* WHOSE SKIN IS THIS. He may be no more than two colours (a face of the far
     crowd, of the stands, of an old save): then his heritage is one of those such
     skin and hair are found in, the likelier the more of them there are. The same
     colours and the same number `n` are the same man on every machine. `home`:
     the heritages of the country he stands in. */
  function heritageLike(skin, hair, n, home) {
    const L = lum(skin), h = hair == null || greyHair(hair) ? null : lum(hair), W = []; let sum = 0;
    for (const id of IDS) {
      let w = 0; for (const l of H[id]._l) { const d = (L - l) / 0.05; w += Math.exp(-0.5 * d * d); } w /= H[id]._l.length;
      if (h != null) { let k = 0; for (const l of H[id]._h) if (Math.abs(l - h) < 0.075) k++; w *= Math.max(0.004, k / H[id]._h.length); }
      W.push(w = (w + 1e-9) * TOWN[id] * (home && home.indexOf(id) >= 0 ? 40 : 1)); sum += w;
    }
    let x = unit(n) * sum; for (let i = 0; i < IDS.length; i++) if ((x -= W[i]) <= 0) return IDS[i];
    return "mixed";
  }
  /* somebody of the town, of two numbers 0..1: {heritage, skin, hair}. tone: his
     skin off the one ramp (a far crowd has a palette of 256 colours for all).
     yard: one of a prison's, by a prison's weights. */
  const YARD = {}; let townW = 0, yardW = 0; for (const id of IDS) { townW += TOWN[id]; yardW += YARD[id] = H[id].weight; }
  const toneOf = (hex) => { const l = lum(hex); let b = SKIN_TONES[0], d = 9; for (const t of SKIN_TONES) { const e = Math.abs(lum(t) - l); if (e < d) { d = e; b = t; } } return b; };
  function townLook(u, v, tone, yard) {
    const W = yard ? YARD : TOWN; let x = u * (yard ? yardW : townW), id = "white"; for (const k of IDS) { if (x < W[k]) { id = k; x /= W[k]; break; } x -= W[k]; }
    return heritageLook(id, x, v, tone);
  }
  // one of a heritage, of two numbers 0..1
  function heritageLook(id, u, v, tone) {
    const d = H[id] || H.mixed, skin = pick(d.skins, u);
    return { heritage: H[id] ? id : "mixed", skin: tone ? toneOf(skin) : skin, hair: pick(d.hair, v) };
  }
  /* ONE OF THE CROWD, of two numbers 0..1: a stand, a square, a dance floor. Skin off the one ramp, the hair of the same people,
     one head in ten gone grey (v under .9: nobody has). Every place that fills with people had a list of skins and a list of
     hair of its own and drew from each: blond curls on a dark face, and all of them orange. This is the only list. */
  function townFolk(u, v, yard) { const T = townLook(u, Math.min(0.999, v / 0.9), true, yard); if (v > 0.9) T.hair = heritageGrey(T.hair, v > 0.96 ? 2 : 1); return T; }
  /* SOMEBODY, by a number or a word: who stands in a uniform, behind a counter, at the controls. His people, skin, hair and its
     cut, what grows on his chin, his age and a face of his own: all makeCharacter asks for, and the same word is the same
     person on every machine. (One skin and one hair typed in is ONE MAN: every officer, medic, guard and pilot of the game had
     the same face.) o: {fem: of a hundred how many are women, or true/false; age: [from, to]; duty: hair and chin as a service
     lets him wear them; name: he has one, and is of the people whose name it is; heritage; named: give him one} */
  const DUTY = new Set("buzz crop short fade swept slick receding balding cornrows bun lowbun pixie".split(" "));
  function somebody(key, o) {
    o = o || {}; let n = typeof key === "number" ? key | 0 : 2166136261 | 0; if (typeof key !== "number") for (const c of String(key)) n = Math.imul(n ^ c.charCodeAt(0), 16777619);
    const u = (k) => unit(n + k * 7919), fem = typeof o.fem === "boolean" ? o.fem : u(1) * 100 < (o.fem || 0), A = o.age || [22, 56], age = Math.round(A[0] + u(2) * (A[1] - A[0]));
    const L = heritageLook(o.heritage || (o.name && CBZ.heritageOfName(o.name)) || townLook(u(3), 0).heritage, u(4), u(5)), her = L.heritage, grey = u(6) < (age - 40) / 30 ? (age > 61 ? 2 : 1) : 0;
    let cut, k = 0; do cut = cutOf(her, n + 104729 * k, { fem, age }); while (o.duty && !DUTY.has(cut) && ++k < 16); if (o.duty && !DUTY.has(cut)) cut = fem ? "bun" : "crop";
    const chin = fem || age < 20 ? undefined : heritageBeard(her, n), who = { heritage: her, skin: L.skin, hair: grey ? heritageGrey(L.hair, grey) : L.hair, build: fem ? "f" : "m", age, face: (u(7) * 61) | 0, hairStyle: cut, beard: o.duty && chin && chin !== "stubble" && chin !== "moustache" ? undefined : chin };
    if (o.named) who.name = CBZ.townName(u(8), u(9), fem, her, n); return who;
  }
  // his hair's colour, of a number 0..1; how he has it cut; what grows on his chin (a man out in the world is no convict: fewer shaved heads)
  const heritageHair = (id, u) => pick((H[id] || H.mixed).hair, u);
  // ..gone grey (1) or white (2): never one flat white, what he had is still in it
  function heritageGrey(hex, k) {
    const g = k > 1 ? [0xc4, 0xbf, 0xb6] : [0x8c, 0x87, 0x80], t = k > 1 ? 0.88 : 0.66, m = (s, i) => Math.round((hex >> s & 255) * (1 - t) + g[i] * t);
    return m(16, 0) << 16 | m(8, 1) << 8 | m(0, 2);
  }
  function cutOf(id, n, o) { return CBZ.hairPick ? CBZ.hairPick({ heritage: H[id] ? id : "mixed", fem: !!o.fem, age: o.age != null ? o.age : o.kid ? 9 : null, yard: !!o.yard, roll: n }) : o.fem ? "long" : "short"; }
  const heritageCut = (id, n, o) => cutOf(id, n, o || {});
  const heritageEye = (id, n) => pickW((H[id] || H.mixed).eyes, unit(n ^ 0x3779));      // (a name out of CBZ.human.eyeColours)
  function heritageBeard(id, n) {
    const B = (H[id] || H.mixed).beard; let k = 0;
    for (const b in B) if (unit(n + 7919 * ++k) < B[b] * 0.8) return b === "full" && unit(n ^ 0x5bd1) < 0.6 ? "boxed" : b;
    return undefined;
  }
  // a man of a CAR: the heritage inside the car by weight, then the look
  function heritageRollCar(car, rng, over) {
    const r = toRng(rng);
    const ids = heritagesOfCar(car);
    const look = heritageRoll(ids.length ? rollId(r(), ids) : null, r, over);
    if (typeof rng === "string" && look.inkSeed == null) look.inkSeed = "ink|" + rng;
    return look;
  }

  // ---- apply to a built rig ------------------------------------------------
  function heritageApply(ch, look) {
    if (!ch || !look) return false;
    ch.heritage = look.heritage || null;
    ch.yardCar = look.yardCar || heritageCar(look.heritage) || null;
    ch.ink = look.ink || "";
    ch.beardStyle = look.beard || null;
    // his ink: the family is his car's ink culture; entities/tattoo.js draws
    // the pieces (arms, hands, face and neck) and inks whatever is bare
    if (CBZ.tattoo) CBZ.tattoo.assign(ch, ch.ink, { seed: look.inkSeed || null });
    return true;
  }

  function heritageCensus(list) {
    const rows = list || (CBZ.npcs || []).map((n) => n && n.char);
    const out = { actors: 0, byHeritage: {}, byCar: {}, inked: 0, bearded: 0, bald: 0, tank: 0, skins: {} };
    for (let i = 0; i < rows.length; i++) {
      const ch = rows[i]; if (!ch) continue;
      out.actors++;
      if (ch.heritage) {
        out.byHeritage[ch.heritage] = (out.byHeritage[ch.heritage] || 0) + 1;
        const car = ch.yardCar || heritageCar(ch.heritage);
        if (car) out.byCar[car] = (out.byCar[car] || 0) + 1;
      }
      if (ch.ink) out.inked++;
      if (ch.beardStyle) out.bearded++;
      if (ch.skinSlots && ch.skinSlots.hair && !ch.skinSlots.hair.length && !(ch.skinSlots.cap && ch.skinSlots.cap.length)) out.bald++;
      if (ch._prisonOutfitKey === "inmate_tank") out.tank++;
      if (ch.skinTone != null) out.skins[ch.skinTone] = 1;
    }
    out.distinctSkins = Object.keys(out.skins).length;
    delete out.skins;
    return out;
  }

  /* ---- HIS NAME FITS HIS FACE (owner 2026-11-21: "names should match
     races"). A man goes by his surname or a first name the yard uses; both
     come from his own heritage's list, so a Samoan is never "Halloran" and
     an Irishman never "Osei". Deterministic off the rng / seed string. */
  const NAMES = {
    black: ["Washington", "Jefferson", "Booker", "Jackson", "Mosley", "Darnell", "Tyrell", "Jamal", "Marcus", "Dante",
      "Odell", "Lamont", "Reggie", "Terrance", "Deshawn", "Banks", "Freeman", "Robinson", "Malik", "Cedric"],
    caribbean: ["Baptiste", "Desir", "Pierre", "Delroy", "Clive", "Errol", "Fitzroy", "Joseph", "Toussaint", "Winston"],
    white: ["Halloran", "Dobbs", "Pike", "Kessler", "Vance", "Murphy", "Doyle", "Callahan", "Hendricks", "Walsh",
      "Boone", "Cody", "Dale", "Travis", "Wyatt", "Brennan", "Fletcher", "Garrett", "Sullivan", "Marchetti"],
    easteuro: ["Renke", "Volkov", "Petrov", "Novak", "Kowalski", "Dragan", "Sasha", "Bogdan", "Horvat", "Zoran"],
    latino: ["Ortiz", "Chuy", "Ramirez", "Gallegos", "Hector", "Lalo", "Medina", "Flaco", "Ruben", "Salazar",
      "Gilbert", "Rudy", "Navarro", "Cisneros", "Beto"],
    centralam: ["Funes", "Quintanilla", "Chepe", "Melgar", "Ayala", "Wilber", "Orellana", "Nelson", "Bonilla", "Cruz"],
    carlatino: ["Colon", "Rivera", "Santiago", "Yunior", "Papo", "Rosario", "Pagan", "Cepeda", "Wilfredo", "Batista"],
    mexican: ["Don Chava", "Ochoa", "Pancho", "Zavala", "Tomas", "Rangel", "Lupe", "Barajas", "Nacho", "Arellano"],
    eastasian: ["Chen", "Wong", "Park", "Kim", "Lee", "Tanaka", "Liu", "Zhao", "Jin", "Choi"],
    seasian: ["Tran", "Nguyen", "Pham", "Sok", "Vang", "Le", "Phan", "Chea", "Xiong", "Bao"],
    filipino: ["Reyes", "Santos", "Bautista", "Dela Cruz", "Jun", "Mendoza", "Aquino", "Boy", "Villanueva", "Ramos"],
    native: ["Begay", "Yazzie", "Two Bulls", "Tsosie", "Running Horse", "Redcloud", "Littlewolf", "Skenandore", "Whitehorse", "Joe"],
    islander: ["Tavita", "Faleolo", "Tuilagi", "Sione", "Kalani", "Mahe", "Fonoti", "Leota", "Keoni", "Tupou"],
    mideast: ["Haddad", "Nasser", "Khalil", "Saleh", "Rami", "Farouk", "Aziz", "Mansour", "Karim", "Darwish"],
    southasian: ["Singh", "Patel", "Raj", "Gill", "Sandhu", "Sharma", "Dev", "Malik", "Bains", "Kumar"],
    mixed: ["Brooks", "Reed", "Cole", "Jordan", "Monroe", "Ellis", "Dorsey", "Hayes", "Quinn", "Carter"],
  };
  function heritageName(id, rng) {
    const pool = NAMES[id] || NAMES[(H[id] && H[id].car) || ""] || NAMES.mixed;
    const r = toRng(rng);
    return pool[Math.floor(r() * pool.length) % pool.length];
  }
  /* ..AND IN THE STREET HE HAS TWO NAMES, both of one people. A row is a people
     (a heritage may be several): men, women, surnames. */
  const N3 = (m, f, l) => [m.split(" "), f.split(" "), l.split(" ")];
  const PEOPLES = {
    black: [N3("Marcus Andre Terrell Darius Jamal Reggie Lamar Deshawn Curtis Malik Byron Quentin Tyrell Dwight Roland Trey Otis", "Keisha Tasha Monique Ebony Simone Jasmine Tanya Denise Nia Imani Renee Yolanda Danielle Brianna Charisse Kiara Dee", "Booker Mosley Gadsden Pruitt Hollis Broadnax Merriweather Sykes Whitlock Bolden Raines Lockhart Dupree Stokes Pettiford Teague Gantt Tolliver")],
    caribbean: [N3("Delroy Clive Errol Fitzroy Winston Desmond Leroy Neville Garfield Orville", "Marcia Claudette Shanice Sherine Beverley Paulette Denisha Cyd Sonia Norma", "Facey Morrison Bogle Whyte Gayle Gilzean Pinnock Hylton Blackwood Grizzle"),
      N3("Wilner Fabrice Evens Jean-Marc Ronald Frantz Emmanuel Yves", "Fabiola Mirlande Natacha Yolette Roseline Nadege Solange Guerline", "Baptiste Desir Toussaint Laguerre Etienne Estime Dorvil Charlemagne")],
    white: [N3("Travis Cody Wyatt Garrett Dale Trevor Hank Rex Clint Randy Duane Wade", "Heather Tess Bree Laurel Holly Shannon Paige Beth Dolly Wren Ada June", "Dobbs Kessler Hendricks Fletcher Sutter Whitfield Pike Haskell Mercer Tolbert Crane Wexler Hobbs Ashby"),
      N3("Kevin Brian Keith Scott Connor Neil Patrick Gary Dean Owen Fergus Vince", "Megan Erin Caitlin Allison Claire Molly Colleen Maeve Nora Fiona Sheila Kelly", "Halloran Mulcahy Rourke Kinsella Loughran Garrity Scanlon Feeney Shaughnessy Brannigan Dunleavy Hartigan"),
      N3("Nils Anders Erik Karl Otto Emil Walter Sven", "Astrid Greta Ingrid Elsa Britt Hanna Liv Helga", "Lindgren Vogel Engel Keller Dahlberg Lundquist Ostrander Hauser Reinholt Steiger"),
      N3("Sal Vinnie Carmine Dominic Gino Paulie Rocco Enzo", "Gina Carla Bianca Lucia Donna Angela Rita Loretta", "Rossi Marino Bianchi Ferrante Caruso Lombardi Pellegrino Santoro")],
    easteuro: [N3("Bogdan Oleg Andrei Pavel Viktor Yuri Anton Maxim", "Irina Oksana Katya Svetlana Ludmila Natasha Daria Kira", "Sydorenko Kovalenko Marchenko Zadorov Bondar Lysenko Moroz Tkach"),
      N3("Marek Tomasz Piotr Janusz Zoran Dragan Goran Milan", "Dorota Magda Zofia Anka Vesna Milena Jadwiga Mira", "Kowalczyk Wozniak Dudek Novak Horvat Vukelic Moravec Zajac")],
    latino: [N3("Hector Ruben Rudy Gilbert Chuy Beto Raul Javier Ernie Ramon Manny Danny", "Marisol Veronica Yesenia Leticia Graciela Monica Araceli Brenda Maribel Reyna Elena Lola", "Ortiz Gallegos Medina Cisneros Navarro Arredondo Villarreal Zamora Trujillo Escobedo Montoya Delgadillo Cantu Barrientos Ibarra Quintero")],
    centralam: [N3("Wilber Nelson Mauricio Edwin Melvin Osmin Elmer Walter Selvin Franklin", "Reina Blanca Dinora Glenda Suyapa Xiomara Mirna Karla Evelin Marlene", "Quintanilla Melgar Ayala Orellana Bonilla Portillo Alvarenga Zelaya Chicas Menjivar Tobar")],
    carlatino: [N3("Yunior Wilfredo Papo Rafael Orlando Hiram Edgardo Luis Ariel Nico", "Yadira Marisela Ivelisse Damaris Wanda Zoraida Milagros Yanira Lissette Idalia", "Cintron Rivera Santiago Rosario Figueroa Maldonado Cordero Peralta Almonte Valdes Morejon Torres")],
    mexican: [N3("Chava Pancho Tomas Nacho Lupe Rogelio Efrain Jacinto Genaro Martin Cosme", "Guadalupe Socorro Ofelia Lourdes Esperanza Alma Consuelo Rocio Irma Adela Josefina", "Ochoa Zavala Rangel Barajas Zepeda Quezada Cardenas Becerra Tapia Magana Olvera Covarrubias")],
    eastasian: [N3("Wei Jian Tao Feng Ming Hao Norman Gang", "Mei Ling Xia Lan Vivian Yan Fang Joy", "Chen Wong Liu Guo Huang Lin Tang Zhou"),
      N3("Kyungho Taesik Jinho Munsu Byung Chulsoo Hoon Dongwon", "Soojin Hyejin Eunji Haneul Miran Kyungja Yeonhee Boram", "Park Kim Lee Choi Kang Yoon Shin Bae"),
      N3("Kenji Hiro Takeshi Daiki Ryo Shoji Goro Tetsuo", "Aiko Yumi Hana Rina Emi Naoko Keiko Suki", "Kuroda Hoshino Nishida Fujiwara Okabe Tsukada Hamano Shimizu")],
    seasian: [N3("Bao Duc Minh Tuan Hung Khanh Long Vinh", "Linh Thuy Lan Huong Trang Mai Nga Hanh", "Tran Nguyen Pham Phan Vo Dang Bui Ngo"),
      N3("Sok Dara Vanna Kong Tou Chue Pao Sovann", "Bopha Sreymom Kalia Mee Chan Sophea Paj Maly", "Chea Sok Vang Xiong Yang Keo Thao Lor")],
    filipino: [N3("Jun Rommel Dindo Arnel Boyet Nonoy Jayson Reynaldo Edsel Ferdie", "Maricel Analyn Divina Rowena Cherry Marites Luzviminda Jocelyn Aileen Tessie", "Santos Bautista Mendoza Villanueva Ramos Macaraeg Dimaculangan Pangilinan Salonga Catacutan")],
    native: [N3("Ray Wilson Leland Virgil Emerson Lyle Delbert Vernon Tate Marvin", "Lorinda Verna Shawna Winona Charlene Raelene Tansy Delphine Marlena Dawn", "Begay Yazzie Tsosie Benally Redcloud Littlewolf Whitehorse Nez Runningwater Skenandore")],
    islander: [N3("Tavita Sione Kalani Keoni Mahe Ioane Semisi Fetu Manu Lopaka", "Leilani Mele Sina Tiare Malia Losa Nalani Talia Fetia Lupe", "Faleolo Fonoti Leota Moala Kealoha Mahoe Vainuku Taufa Seumalo Aumua")],
    mideast: [N3("Rami Farouk Aziz Karim Nabil Samir Tarek Walid Hassan Yusuf", "Layla Yara Noor Rania Dalia Samira Hala Zeina Farah Nadia", "Haddad Nasser Khalil Barakat Mansour Khoury Shaheen Sayegh Najjar Qasim")],
    southasian: [N3("Raj Vikram Arjun Rohan Deepak Suresh Harpreet Imran Nikhil Ashwin", "Priya Meera Anjali Kavita Sunita Pooja Divya Gita Asha Simran", "Singh Patel Sandhu Sharma Bains Rao Nair Chatterjee Alvi Kaul")],
    mixed: [N3("Cam Jax Jordan Devin Elliot Julian Miles Theo Marlo Dante", "Ivy Zola Val Trish Mona Coco Nyla Suze Fawn Jade", "Brooks Reed Cole Monroe Ellis Dorsey Quinn Carter Lang Marsh Bishop Hale")],
  };
  // a people of his: [men's names, women's, surnames], n the same number his face has
  const heritagePeople = (id, n) => { const L = PEOPLES[id] || PEOPLES.mixed; return L[Math.min(L.length - 1, (unit(n ^ 0x71c9) * L.length) | 0)]; };
  CBZ.heritagePeople = heritagePeople;
  // "First Last" of somebody of the town, of two numbers 0..1; or of a heritage, and his number
  CBZ.townName = function (u, v, fem, id, n) {
    if (!id) { let x = u * townW; id = "white"; for (const k of IDS) { if (x < TOWN[k]) { id = k; u = x / TOWN[k]; break; } x -= TOWN[k]; } n = (u * 4096) | 0; u = (u * 7) % 1; }
    const P = heritagePeople(id, n), F = P[fem ? 1 : 0], i = Math.min(P[2].length - 1, (v * P[2].length) | 0), first = pick(F, u);
    return CBZ.cityNamePair ? CBZ.cityNamePair(first, P[2], i) : first + " " + P[2][i];
  };
  /* ONE OF HIS HOUSE: a wife, a mother, a brother, a child of whoever is called `of`. His surname, and a
     first name of the same people (a surname used to be put behind any first name at all: a mother
     called Greta Okafor). r: a stream, two draws of it as for any name. */
  CBZ.kinName = function (r, fem, of) {
    const w = String(of || "").trim().split(/\s+/), last = w[w.length - 1], u = r(), v = r(); if (w.length < 2) return CBZ.townName(u, v, fem);
    const id = CBZ.heritageOfName(of), L = id ? PEOPLES[id] || [] : [], P = L.find((q) => q[2].includes(last)) || (id ? heritagePeople(id, (v * 4096) | 0) : null);
    return (P ? pick(P[fem ? 1 : 0], u) : CBZ.townName(u, v, fem).split(" ")[0]) + " " + w.slice(1).join(" ");
  };
  /* AND THE OTHER WAY ROUND: somebody who comes with a name (a shopkeeper, a
     contact, a widow) is the child of the people whose name it is. The surname
     says it, a first name if that says nothing; null for a name of no people. */
  const ALSO = { latino: "Mendez Vasquez Soto Reyes Delgado Silva Salazar Diaz Vega Cruz Lopez Garcia Martinez Hernandez Gonzalez Perez Ramirez Moreno Serrano Rojas Fuentes Duarte Carlos Miguel Jorge Diego Mateo Sofia Rosa Ruiz Castillo Salcedo Ortega Sandoval Ferreira", black: "Oduya Dlamini Tillman Okafor Adeyemi Mensah Abara Okonkwo Osei Banda Ndlovu Diallo Chukwu Mwangi Kamau Jefferson Robinson Jackson Kwame Kofi Amara Esi Lomax Griggs", easteuro: "Volkov Petrov Kowalski Ivanov Sokolov Dmitri Sergei Boris Vladimir Ivan Olga Szabo", eastasian: "Ito Watanabe Takahashi Lee Wei Sakura Yui Yuki Kimura", islander: "Kai", mideast: "Hassan Omar Ali Ahmed Fatima Tariq", southasian: "Kaur Gupta Reddy Iyer Kapoor Ravi Sanjay Anil Indira", white: "Dimitriou Fontaine Murphy Walsh Kelly Sullivan Marchetti Moretti Andersson Fischer Weber Schmidt Karlsson Morrow Whitaker Ferris Harlan Greer Abernathy Bell Kincaid Malone Kane Marrow Docherty Lindqvist Saoirse Liam Finn Soren Haines Pryor Lund Holloway Brandt McCabe Dunne Farrow Yates Barlow Costa", carlatino: "Castellano" };
  let whose = null;
  CBZ.heritageOfName = function (name) {
    if (!name) return null;
    if (!whose) {
      whose = { first: new Map(), last: new Map() }; const put = (M, w, id) => { if (!M.has(w)) M.set(w, id); };
      for (const id in PEOPLES) for (const P of PEOPLES[id]) { for (const w of P[2]) put(whose.last, w, id); for (const k of [0, 1]) for (const w of P[k]) put(whose.first, w, id); }
      for (const id in ALSO) for (const w of ALSO[id].split(" ")) { put(whose.last, w, id); put(whose.first, w, id); }
      for (const id in NAMES) for (const w of NAMES[id]) { put(whose.last, w, id); put(whose.first, w, id); }
    }
    const w = String(name).replace(/[^A-Za-z' -]/g, " ").trim().split(/\s+/), last = w.length > 1 ? w[w.length - 1] : "";
    return (last && whose.last.get(last)) || whose.first.get(w[0]) || (w.length === 1 && whose.last.get(w[0])) || null;
  };
  /* is it a woman's? of a first name, or of both (lobbies and bots come with a name and no more) */
  const HERS = new Set("Mia Ava Zoe Ivy Ada Cleo Yuki Nina Wren Iris Vera Luna Ona Lux Esme Faye Indira Pia Suki Mara Tess Anya Lena Quinn Dahlia Noor Vivi Saoirse Wynn Sol Fatima Olga Sofia Rosa Sakura Yui Amara Esi".split(" "));
  CBZ.nameIsHers = (name) => { if (!HERS.all) { HERS.all = 1; for (const id in PEOPLES) for (const P of PEOPLES[id]) for (const w of P[1]) if (!P[0].includes(w)) HERS.add(w); } return HERS.has(String(name || "").trim().split(/\s+/)[0]); };
  CBZ.heritageName = heritageName;
  CBZ.HERITAGE_NAMES = NAMES;

  CBZ.HERITAGE = H;
  CBZ.SKIN_TONES = SKIN_TONES;
  CBZ.HERITAGE_IDS = IDS;
  CBZ.HERITAGE_CARS = CARS;
  CBZ.heritageCar = heritageCar;
  CBZ.heritagesOfCar = heritagesOfCar;
  CBZ.heritageRoll = heritageRoll;
  CBZ.heritageLike = heritageLike;
  CBZ.townLook = townLook;
  CBZ.townFolk = townFolk;
  CBZ.somebody = somebody;
  CBZ.heritageLook = heritageLook;
  CBZ.heritageHair = heritageHair;
  CBZ.heritageGrey = heritageGrey;
  CBZ.heritageCut = heritageCut;
  CBZ.heritageBeard = heritageBeard;
  CBZ.heritageEye = heritageEye;
  CBZ.heritageRollCar = heritageRollCar;
  CBZ.heritageApply = heritageApply;
  CBZ.heritageSeeded = seeded;
  CBZ.heritageCensus = heritageCensus;
})();
