/* ============================================================
   city/stable.js: CBZ.stable, THE HORSES YOU OWN.

   The book of them, in the city save (g.cityWorld.stable), and the one way a
   horse of yours gets into the world. Who sells them is city/horsetrade.js,
   what they wear city/tackshop.js, where they live city/homestable.js.

   A HORSE
     { id, name, breed, sex, age, coat, seed, marks:{face, socks},
       stats:{speed, accel, wind, heart},     0..1, .5 is ordinary for its breed
       gene:{sound, nerve},                   nobody is told: legs that last, a head that boils over
       seen:{speed, accel, wind, heart, sound, nerve},   what you know of it (1: you know)
       wild,                                  1: caught last month .. 0: rides like a horse
       tack:{saddle, pad, bridle}, state:{hunger, energy, bond, hp}, hurt,
       race:{starts, wins, seconds, thirds, earned}, value, where, at:{x, z} }
     where: "out" (in the world, at `at`) | "home:<place>" | "yard:<store>"

     owned() get(id) add(rec, how) sell(id, price) equip(id, slot, item) feed(id, food)
     brush(id) vet(id) bringOut(id, x, z) putUp(id, place) whistle() home(id) places()
     roll({breed, seed, ...}) worth(rec) asking(rec) real(rec) temper(rec) words(rec)

   Nothing here nags. Hunger and tiredness make him slower, never dead; a groom
   feeds what stands in a stable; a horse left out eats grass.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;
  const cl = (v) => (v < 0 ? 0 : v > 1 ? 1 : v), lerp = (a, b, t) => a + (b - a) * t;
  const note = (s, t) => { if (s && CBZ.city && CBZ.city.note) CBZ.city.note(s, t || 3); };
  const hours = () => (CBZ.worldDay ? CBZ.worldDay() : 0) * 24 + (CBZ.cityHour ? +CBZ.cityHour() || 0 : 12);

  // the same number for the same words, on every machine
  function mix(a, b) { let h = Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); return (h ^ (h >>> 13)) >>> 0; }
  function dice(seed) { let s = mix(seed, 77) || 1; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  const bell = (r) => cl((r() + r() + r()) / 3 * 1.5 - .25);       // most near the middle, a few at both ends

  /* ---- WHAT A HORSE IS ----------------------------------------------------- */
  const COAT_OF = {
    mustang: ["bay", "dark_bay", "sorrel", "buckskin", "roan", "grey", "pinto", "black"],
    quarter: ["sorrel", "sorrel", "bay", "chestnut", "palomino", "buckskin", "roan", "grey"],
    thoroughbred: ["bay", "bay", "dark_bay", "chestnut", "chestnut", "grey", "black"],
    arabian: ["grey", "grey", "bay", "chestnut", "black"],
    paint: ["pinto", "pinto", "pinto", "roan"],
    draft: ["bay", "bay", "dark_bay", "black", "roan"],
    pony: ["pinto", "palomino", "chestnut", "bay", "grey", "black"],
  };
  const NAMES = {
    m: ["Dusty", "Duke", "Ranger", "Buck", "Smoke", "Copper", "Boone", "Cash", "Gunner", "Hondo", "Jasper", "Levi", "Moose", "Otis", "Pecos", "Rusty", "Sarge", "Tex", "Waylon", "Whiskey", "Zeke", "Diesel", "Amos", "Biscuit", "Colt", "Denver", "Flint", "Gus", "Banjo", "Ransom"],
    f: ["Dolly", "Ruby", "Belle", "Cinnamon", "Dakota", "Ginger", "Honey", "June", "Lacey", "Maybelle", "Misty", "Nell", "Opal", "Penny", "Pepper", "Rosie", "Sage", "Sassy", "Scarlett", "Shiloh", "Stella", "Sugar", "Willow", "Clementine", "Birdie", "Magnolia", "Savannah", "Jolene", "Loretta", "Tulsa"],
    run: [["Bold", "Silent", "Midnight", "Copper", "Lucky", "Royal", "Stormy", "Northern", "Second", "Honest", "Velvet", "Iron", "Paper", "Golden", "Running", "Sunday", "Desert", "Crimson"], ["Dancer", "Verdict", "Tempo", "Fortune", "Whisper", "Marshal", "Chance", "Echo", "Reason", "Thunder", "Promise", "Voyage", "Dollar", "Anthem", "Shadow", "Dispatch", "Harbor", "Encore"]],
  };
  const breedRow = (b) => { const B = CBZ.horses && CBZ.horses.BREEDS; return (B && (B[b] || B.quarter)) || { name: "Horse", h: 1.54, kg: 500, top: 16, accel: 5, wind: .7, price: 5000 }; };
  const isRunner = (rec) => rec.breed === "thoroughbred" || rec.breed === "arabian" || rec.breed === "quarter";

  /* One horse out of a number. spec: {breed, seed, sex, age, coat, name, lift (-1..1: how good a place it
     comes from), wild, ages:[from, to]} */
  function roll(spec) {
    const seed = spec.seed | 0, r = dice(seed), breed = spec.breed || "quarter", lift = spec.lift || 0;
    const sexN = r(), sex = spec.sex || (sexN < .46 ? "mare" : sexN < .9 ? "gelding" : "stallion");
    const ages = spec.ages || (breed === "thoroughbred" ? [2, 9] : [3, 19]), age = spec.age != null ? spec.age : Math.round(lerp(ages[0], ages[1], Math.pow(r(), 1.25)));
    const coats = COAT_OF[breed] || COAT_OF.quarter, stat = () => cl(bell(r) + lift * .28);
    const run = breed === "thoroughbred" && NAMES.run, own = NAMES[sex === "mare" ? "f" : "m"], pick = (L) => L[Math.floor(r() * L.length) % L.length];
    const name = spec.name || (run ? pick(run[0]) + " " + pick(run[1]) : pick(own)), coat = spec.coat || pick(coats);
    const rec = {
      id: 0, name: name, breed: breed, sex: sex, age: age, coat: coat, seed: seed,
      marks: { face: pick(["", "star", "strip", "blaze", "blaze"]), socks: Math.floor(r() * 5) },
      stats: { speed: stat(), accel: stat(), wind: stat(), heart: stat() },
      gene: { sound: cl(bell(r) + lift * .1), nerve: cl(bell(r) + (breed === "thoroughbred" || breed === "arabian" ? .12 : breed === "draft" || breed === "pony" ? -.14 : 0)) },
      seen: {}, wild: spec.wild ? +(.75 + .25 * r()).toFixed(2) : 0,
      tack: { saddle: null, pad: null, bridle: null }, state: { hunger: .1, energy: 1, bond: spec.wild ? .02 : .18, hp: 1 }, hurt: 0,
      race: { starts: 0, wins: 0, seconds: 0, thirds: 0, earned: 0 }, value: 0, where: "", at: null, born: null,
    };
    // (a racehorse that is for sale at four has run already, and how it ran says something)
    if (breed === "thoroughbred" && age > 2 && !spec.fresh) {
      const n = Math.round(r() * Math.min(28, (age - 2) * 6)), q = form(rec);
      for (let i = 0; i < n; i++) { const u = r() * (1.5 - q); rec.race.starts++; if (u < .11) rec.race.wins++; else if (u < .24) rec.race.seconds++; else if (u < .38) rec.race.thirds++; }
      rec.race.earned = Math.round((rec.race.wins * 9000 + rec.race.seconds * 3000 + rec.race.thirds * 1500) * (1 + 3 * q * q) / 100) * 100;
    }
    rec.value = worth(rec);
    return rec;
  }
  // how good it is over a mile, all told: 0..1
  const form = (rec) => { const s = rec.stats; return .46 * s.speed + .22 * s.wind + .2 * s.heart + .12 * s.accel; };
  // years take the top off it: a runner is best at four and five, the others stay useful to fifteen
  function prime(rec) {
    const a = rec.age, run = rec.breed === "thoroughbred", best = run ? [3.5, 6] : [5, 12];
    if (a < best[0]) return lerp(.93, 1, cl((a - 2) / (best[0] - 2)));
    return 1 - Math.min(.3, Math.max(0, a - best[1]) * (run ? .022 : .025));
  }
  // what it does, in metres and seconds. As it is today, tired and hungry included
  function real(rec, fresh) {
    const B = breedRow(rec.breed), s = rec.stats, st = rec.state, p = prime(rec);
    const day = fresh ? 1 : (.86 + .14 * st.energy) * (st.hunger > .75 ? .94 : 1) * (rec.hurt > .3 ? .7 : 1) * (.985 + .015 * st.bond);
    return { top: B.top * (.93 + .14 * s.speed) * p * day, accel: B.accel * (.85 + .3 * s.accel) * p * day, wind: B.wind * (.7 + .6 * s.wind) * p, heart: s.heart };
  }

  /* ---- WHAT IT IS WORTH ------------------------------------------------------
     A breed has a price; how good it is multiplies it, and for a racehorse good
     is the whole price: an ordinary one is a used car, the best a house. */
  const STEEP = { thoroughbred: 5.6, arabian: 3.2, quarter: 2.6, paint: 1.6, mustang: 1.4, draft: 1.2, pony: .9 };
  function price(rec, q) {
    const B = breedRow(rec.breed), a = rec.age, run = rec.breed === "thoroughbred";
    let v = B.price * Math.exp((STEEP[rec.breed] || 2) * (q - .5));
    v *= a <= 1 ? .6 : run ? (a <= 5 ? 1 : Math.max(.12, 1 - (a - 5) * .17)) : a <= 10 ? 1 : Math.max(.16, 1 - (a - 10) * .1);
    if (rec.wild) v *= 1 - .6 * rec.wild;
    if (rec.sex === "stallion" && q > .62) v *= 1.25;
    v += rec.race.earned * .22 * (run && a <= 7 ? 1 : .3);
    return v;
  }
  const round = (v) => { const s = v < 1000 ? 25 : v < 10000 ? 100 : v < 100000 ? 500 : 5000; return Math.max(100, Math.round(v / s) * s); };
  function worth(rec) { return round(price(rec, form(rec)) * (1 - .45 * (rec.hurt || 0)) * (.82 + .18 * (rec.state ? rec.state.hp : 1))); }
  /* WHAT THE SELLER ASKS. He goes by what he sees, and he sees badly: his guess is off by up to a
     quarter of the scale, so there is a cheap good horse in every other pen, and a dear bad one. */
  function asking(rec, markup) {
    const r = dice(mix(rec.seed, 4041)), miss = (r() - .5) * .46, looks = rec.coat === "palomino" || rec.coat === "black" || rec.coat === "pinto" ? 1.08 : 1;
    return round(price(rec, cl(form(rec) + miss * (rec.race.starts > 6 ? .35 : 1))) * (markup || 1.12) * looks);
  }

  /* ---- SAID IN WORDS --------------------------------------------------------- */
  const step5 = (v, L) => L[Math.min(L.length - 1, Math.floor(cl(v) * L.length * .9999))];
  const WORD = {
    speed: (v) => step5(v, ["slow", "steady", "quick", "fast", "very fast"]),
    accel: (v) => step5(v, ["heavy off the mark", "gets going", "sharp", "very sharp", "gone like a shot"]),
    wind: (v) => step5(v, ["short of wind", "a mile in him", "stays well", "stays all day", "never seems to tire"]),
    heart: (v) => step5(v, ["quits", "needs asking", "honest", "game", "won't be passed"]),
    sound: (v) => step5(v, ["bad legs", "one foot to watch", "clean legs", "good hard legs", "legs like iron"]),
    nerve: (v) => step5(v, ["asleep", "kind", "keen", "hot", "a handful"]),
  };
  // for him or for her
  const her = (rec, s) => (rec.sex === "mare" ? s.replace(/\bhim\b/g, "her") : s);
  function temper(rec) { return rec.wild > .3 ? "half wild" : WORD.nerve(rec.gene.nerve); }
  /* On a tag: what the seller says. The word is right about the breed and only roughly about the horse */
  function words(rec) {
    const r = dice(mix(rec.seed, 919)), B = breedRow(rec.breed), off = () => (r() - .5) * .34;
    const top = cl((B.top - 10) / 9), w = B.wind;
    return {
      speed: WORD.speed(cl(top * .72 + (rec.stats.speed + off()) * .28)), stamina: step5(cl(w * .66 + (rec.stats.wind + off()) * .3), ["low", "fair", "good", "very good", "endless"]),
      temper: temper(rec),
    };
  }
  const canLook = (rec) => { const n = KNOW.filter((k) => rec.seen[k]).length; return n < KNOW.length && (n < 3 || !!rec.seen.rode); };
  const KNOW = ["speed", "wind", "heart", "sound", "accel", "nerve"];
  /* A GOOD EYE. Every time you look one over you are sure of one more thing about it; the next look
     tells you no more until you have ridden it. Returns the line, or null. */
  function lookOver(rec) {
    const left = KNOW.filter((k) => !rec.seen[k]);
    if (!left.length) return null;
    const n = KNOW.length - left.length; if (n >= 3 && !rec.seen.rode) return null;
    const k = left[mix(rec.seed, 31 + n) % left.length]; rec.seen[k] = 1;
    const v = k === "sound" || k === "nerve" ? rec.gene[k] : rec.stats[k];
    return { key: k, line: her(rec, WORD[k](v)) };
  }

  /* ---- THE BOOK -------------------------------------------------------------- */
  const fresh = () => ({ v: 1, next: 1, list: [], room: {}, sold: {}, homes: {}, t: null });
  function book() {
    const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : g.cityWorld || (g.cityWorld = {});
    const b = w.stable && Array.isArray(w.stable.list) ? w.stable : (w.stable = fresh());
    for (const k of ["room", "sold", "homes"]) if (!b[k]) b[k] = {};
    return b;
  }
  const keep = () => { if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} } };
  const owned = () => book().list;
  const get = (id) => owned().find((h) => h.id === id) || null;
  // `how`: "bought" | "adopted" | "bred" | "won" | "caught"
  function add(rec, how) {
    const b = book(), h = JSON.parse(JSON.stringify(rec));
    h.id = b.next++; h.how = how || "bought"; h.born = hours() - h.age * 24 * YEAR; h.where = h.where || "out";
    b.list.push(h); h.value = worth(h);
    keep(); return h;
  }
  function sell(id, forPrice) {
    const h = get(id), b = book(); if (!h) return 0;
    const v = forPrice != null ? Math.max(0, Math.round(forPrice)) : round(worth(h) * .82);
    unbuild(h); gearOff(h);
    b.list.splice(b.list.indexOf(h), 1);
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(v); else g.cash = (g.cash || 0) + v;
    keep(); return v;
  }

  /* ---- TACK. What you own hangs in your tack room; on a horse it is off its peg. --------- */
  const room = () => book().room;
  const has = (item) => (room()[item] | 0) > 0;
  const stow = (item, n) => { if (item) room()[item] = Math.max(0, (room()[item] | 0) + (n || 1)); };
  function equip(id, slot, item, given) {
    const h = get(id); if (!h || !(slot in h.tack)) return false;
    if (item === h.tack[slot]) return true;
    if (item && !given && !has(item)) return false;
    if (item && !given) stow(item, -1);
    stow(h.tack[slot], 1); h.tack[slot] = item || null;
    dressActor(h); keep(); return true;
  }
  const gearOff = (h) => { for (const k in h.tack) { stow(h.tack[k], 1); h.tack[k] = null; } };
  // saddle it with the best there is on the pegs (whoever leads out a bare horse wants a saddle on it)
  function saddleUp(id) {
    const h = get(id), T = CBZ.tackShop; if (!h || !T) return false;
    let did = false;
    for (const slot of ["pad", "saddle", "bridle"]) { if (h.tack[slot] && h.tack[slot] !== "bridle_halter") continue; const best = Object.keys(room()).filter((k) => has(k) && T.ITEMS[k] && T.ITEMS[k].slot === slot).sort((a, b) => T.ITEMS[b].price - T.ITEMS[a].price)[0]; if (best && best !== h.tack[slot]) did = equip(id, slot, best) || did; }
    return did;
  }

  /* ---- CARE ------------------------------------------------------------------ */
  const FOOD = { Hay: .5, Oats: .42, Carrot: .14, Apple: .14, "Sugar Cube": .04 }, LIKES = { Hay: .01, Oats: .025, Carrot: .035, Apple: .035, "Sugar Cube": .03 };
  function feed(id, food) {
    const h = get(id); if (!h) return false;
    const inv = g.cityInv || {}, k = food || Object.keys(FOOD).find((f) => inv[f] > 0);
    if (!k || !FOOD[k] || !(inv[k] > 0)) return false;
    inv[k]--; if (inv[k] <= 0) delete inv[k];
    fed(id, k); return k;
  }
  function fed(id, k) { const h = get(id); if (!h) return; h.state.hunger = cl(h.state.hunger - (FOOD[k] || .1)); near(h, LIKES[k] || .02); syncActor(h); }
  // closer to you. The first of a day counts, the tenth does not
  function near(h, d) { const st = h.state, day = Math.floor(hours() / 24); if (h._bd !== day) { h._bd = day; h._bn = 0; } const k = 1 / (1 + (h._bn || 0) * 9); h._bn = (h._bn || 0) + d; st.bond = cl(st.bond + d * k); if (h.wild && d > 0) h.wild = Math.max(0, +(h.wild - d * k * 1.6).toFixed(3)); }
  function brush(id) { const h = get(id), t = hours(); if (!h || (h.brushed != null && t - h.brushed < 6)) return false; h.brushed = t; near(h, .06); h.state.hp = cl(h.state.hp + .02); syncActor(h); return true; }
  const vetFee = (h) => Math.round((90 + (1 - h.state.hp) * 520 + (h.hurt || 0) * 900) / 10) * 10;
  function vet(id) { const h = get(id); if (!h || (h.state.hp > .97 && !h.hurt)) return false; const c = vetFee(h); if (!pay(c)) return false; h.state.hp = 1; h.hurt = 0; syncActor(h); keep(); return c; }
  function pay(n) {
    n = Math.max(0, Math.round(n)); const cash = g.cash || 0, bank = g.cityBank || 0; if (cash + bank < n) return false;
    const c = Math.min(cash, n); g.cash = cash - c; g.cityBank = bank - (n - c); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); return true;
  }

  // how he is, in two words
  function status(id) {
    const h = get(id); if (!h) return ""; const s = h.state;
    return h.hurt > .25 || s.hp < .5 ? "Hurt" : s.energy < .3 ? "Worn out" : s.hunger > .62 ? "Hungry" : h.wild > .3 ? "Doesn't trust you" : h.wild ? "Half broken" : s.bond > .75 ? "Yours for life" : s.bond > .4 ? "Knows you" : "Well";
  }

  /* TIME GOES BY, worked out when it is asked for: a night in a stable is the same whether you were there or not */
  const YEAR = 12;                                    // days of the city to a year of a horse's
  function pass(h, dt) {
    const st = h.state, out = h.where === "out";
    if (out) { st.hunger = Math.min(.8, st.hunger + dt / 70); st.energy = cl(st.energy + dt * .07); }
    else { st.hunger = Math.max(.06, st.hunger - dt * .2); st.energy = cl(st.energy + dt * .16); st.hp = cl(st.hp + dt * .006); if (h.hurt) h.hurt = Math.max(0, h.hurt - dt * .003); }
    st.bond = Math.max(Math.min(st.bond, .22), st.bond - dt * .0004);
    if (h.born != null) h.age = Math.floor((hours() - h.born) / 24 / YEAR);
  }
  function tick() {
    const b = book(), t = hours(); if (b.t == null || t < b.t || t - b.t > 24 * 40) b.t = t;
    const dt = t - b.t; if (dt < .05) return;
    b.t = t; for (const h of b.list) { pass(h, dt); syncActor(h); }
  }

  /* ---- IN THE WORLD: an animal of the city's herd like any other (city/wildlife.js), tame, with this
     horse's body on it, so that riding, following and being shot at work as they do. ------------- */
  const LIVE = new Map();                             // id -> actor
  const actorOf = (id) => { const a = LIVE.get(id); return a && !a.dead && !a._despawned ? a : null; };
  const bodySpec = (h) => ({ h: breedRow(h.breed).h * (.97 + .06 * dice(mix(h.seed, 5))()), breed: h.breed, coat: h.coat, sex: h.sex, seed: h.seed, marks: h.marks, age: h.age, tack: Object.assign({}, h.tack) });
  function build(h, x, z) {
    let a = actorOf(h.id); if (a) return a;
    if (!CBZ.cityWildlifeSpawnAt) return null;
    a = CBZ.cityWildlifeSpawnAt("horse", x, z, { horse: bodySpec(h) }); if (!a) return null;
    Object.assign(a, { tamed: true, petName: h.name, stableId: h.id, stay: true, home: { x, z } });
    LIVE.set(h.id, a); syncActor(h); return a;
  }
  // an animal already standing there becomes this horse
  function adoptActor(h, a) { Object.assign(a, { stableId: h.id, tamed: true, petName: h.name, _careId: 0 }); LIVE.set(h.id, a); syncActor(h); return a; }
  function unbuild(h) {
    const a = LIVE.get(h.id); LIVE.delete(h.id); if (!a || a._despawned) return;
    if (a.ridden && CBZ.cityDismount) CBZ.cityDismount();
    a.tamed = false; if (CBZ.cityWildlifeFree) CBZ.cityWildlifeFree(a);
  }
  function dressActor(h) { const a = actorOf(h.id); if (!a) return; if (a._horse) a._horse.tack = Object.assign({}, h.tack); const rig = CBZ.tack && CBZ.tack.horseOf(a.group); a._tackRig = rig || null; if (rig) CBZ.tack.put(a.group, { saddle: h.tack.saddle || null, pad: h.tack.pad || null, bridle: h.tack.bridle || null }); }
  function syncActor(h) {
    const a = actorOf(h.id); if (!a) return;
    a.hunger = Math.min(.6, h.state.hunger); a._starving = 0; a.horse = real(h); a.wild = h.wild;
    if (h.name !== a.petName) a.petName = h.name;
  }
  function bringOut(id, x, z) {
    const h = get(id); if (!h) return null;
    const P = CBZ.player && CBZ.player.pos; if (x == null && P) { x = P.x + 4; z = P.z + 4; }
    const a = build(h, x, z); if (!a) return null;
    if (a.pos.x !== x || a.pos.z !== z) { a.pos.x = x; a.pos.z = z; }
    h.where = "out"; h.at = { x: Math.round(x * 10) / 10, z: Math.round(z * 10) / 10 }; keep(); return a;
  }
  function rename(id, name) { const h = get(id); if (!h || !name) return false; h.name = name; const a = actorOf(id); if (a) a.petName = name; keep(); return true; }
  function putUp(id, place) { const h = get(id); if (!h) return false; unbuild(h); h.where = place; h.at = null; keep(); return true; }

  /* HE COMES WHEN YOU WHISTLE, from as far as he can hear it, which is further the better he knows you.
     Sent for by phone he comes in a trailer, wherever he is. Returns the line that says so. */
  const HEARS = (h) => 60 + 340 * h.state.bond;
  // a horse is never put down, moved or taken away where somebody can see it (core/sight.js)
  const hid = (what) => !CBZ.unseen || CBZ.unseen(what);
  const hidAt = (x, z) => hid({ x, z, r: 1.4, h: 2 });
  function farSpot(d) {                               // clear ground d off that nobody sees, or null
    const P = CBZ.player.pos, yaw = CBZ.cam ? CBZ.cam.yaw || 0 : 0;
    for (const off of [0, .6, -.6, 1.2, -1.2, 2, -2, 3.14]) { const x = P.x + Math.sin(yaw + off) * d, z = P.z + Math.cos(yaw + off) * d; if (clear(x, z, 1.4) && hidAt(x, z)) return { x, z }; }
    return null;
  }
  // called from far off, he is brought nearer only when neither end of it is seen; else he comes on his own legs
  function hurry(a) {
    const P = CBZ.player.pos; if (a.ridden || Math.hypot(a.pos.x - P.x, a.pos.z - P.z) <= 70 || !hid(a.group)) return;
    const s = farSpot(48); if (s) { a.pos.x = s.x; a.pos.z = s.z; }
  }
  const _probe = { x: 0, z: 0 };
  function clear(x, z, r) {                           // dry ground with nothing on it
    if (CBZ.cityWaterAt && CBZ.cityWaterAt(x, z)) return false;
    if (!CBZ.collide) return true;
    const y = CBZ.floorAt ? CBZ.floorAt(x, z) || 0 : 0; _probe.x = x; _probe.z = z; CBZ.collide(_probe, r, y, y + 1.9); return Math.hypot(_probe.x - x, _probe.z - z) < .05;
  }
  function whistle() {
    const P = CBZ.player && CBZ.player.pos; if (!P || g.mode !== "city") return null;
    let best = null, bd = Infinity;
    for (const h of owned()) { if (h.where !== "out" || !h.at) continue; const a = actorOf(h.id), d = Math.hypot((a ? a.pos.x : h.at.x) - P.x, (a ? a.pos.z : h.at.z) - P.z); if (d < bd) { bd = d; best = h; } }
    if (!best) return null; if (CBZ.horseSound) CBZ.horseSound.whistle(P.x, P.z);
    if (bd > HEARS(best) || best.wild > .3) return bd > HEARS(best) ? best.name + " can't hear you." : best.name + " looks up, and stays where " + (best.sex === "mare" ? "she" : "he") + " is.";
    let a = actorOf(best.id);
    if (!a && !hidAt(best.at.x, best.at.z)) { if (!coming.some((c) => c.id === best.id)) coming.push({ id: best.id, t: 0, own: true }); near(best, .01); return best.name + " is coming."; }      // (not put down where you look: he comes from another side)
    if (!a) a = build(best, best.at.x, best.at.z); if (!a) return null;
    hurry(a);
    a.stay = false; a.sitCmd = false; a.goTo = null; a.state = "wander"; a._called = 30; near(best, .01);
    return best.name + " is coming.";
  }
  if (typeof addEventListener === "function") addEventListener("keydown", (e) => {        // H, on foot
    const P = CBZ.player, t = e.target; if (e.code !== "KeyH" || e.repeat || e.defaultPrevented || e.ctrlKey || e.metaKey || g.mode !== "city" || g.state !== "playing" || !P || P.driving || P.dead || P._aircraft || (t && /INPUT|TEXTAREA/.test(t.tagName))) return;
    if ((CBZ.cityMountedAnimal && CBZ.cityMountedAnimal()) || (CBZ.cityRide && CBZ.cityRide.on())) return; const s = whistle(); if (s) note(s, 2);
  });
  const HAUL = 60;
  function send(id) {                                 // the phone: a man brings him
    const h = get(id), P = CBZ.player && CBZ.player.pos; if (!h || !P) return "";
    const a = actorOf(id); if (a && Math.hypot(a.pos.x - P.x, a.pos.z - P.z) < 40) return h.name + " is right here.";
    if (!pay(HAUL)) return "Bringing him costs $" + HAUL + ".";
    coming.push({ id: id, t: 14 }); return "The trailer is on its way with " + h.name + ".";
  }
  const coming = [];

  /* What you can ask of him, standing by him (city/wildlife_tame.js's Orders). */
  // (never more than three words at once: city/interactions.js; what is done with a brush, a saddle and a vet is under Care)
  function orders(a, send) {
    const h = get(a.stableId); if (!h) return []; const p = nearestPlace(a.pos.x, a.pos.z), C = care(a, h);
    return [
      C.length > 1 ? { id: "horse-care", label: "Care", next: () => care(a, h) } : C[0],
      { id: "horse-stay", label: a.stay ? "Follow" : "Stay", fn: () => { a.stay = !a.stay; a.sitCmd = false; a.goTo = null; } },
      p ? { id: "horse-home", label: "Put up here", fn: () => { putUp(h.id, p.id); note(h.name + " is in the stable.", 2.6); } } : send,
    ].filter(Boolean);
  }
  function care(a, h) {
    const L = [], say = (s) => note(s, 2.6), T = CBZ.tackShop, spare = (slot) => T && Object.keys(room()).some((k) => has(k) && T.ITEMS[k] && T.ITEMS[k].slot === slot);
    if (h.hurt > .1 || h.state.hp < .7) L.push({ id: "horse-vet", label: "Send for the vet $" + vetFee(h), fn: () => { say(vet(h.id) ? "Sewn up. " + h.name + " will mend." : "You can't pay the vet."); } });
    if (h.brushed == null || hours() - h.brushed >= 6) L.push({ id: "horse-brush", label: "Brush", fn: () => { brush(h.id); a._petCheckIn = 1; say(h.name + " leans into the brush."); } });
    if (h.tack.saddle) L.push({ id: "horse-bare", label: "Take the saddle off", fn: () => { equip(h.id, "saddle", null); equip(h.id, "pad", null); } });
    else if (spare("saddle")) L.push({ id: "horse-saddle", label: "Saddle up", fn: () => { saddleUp(h.id); } });
    if (CBZ.horsePapers) L.push({ id: "horse-papers", label: "Papers", fn: () => CBZ.horsePapers.open(h.id) });
    return L.slice(0, 3);
  }
  const nearestPlace = (x, z) => places().filter((p) => p.stalls > at(p.id).length && Math.hypot(p.x - x, p.z - z) < (p.reach || 24)).sort((p, q) => Math.hypot(p.x - x, p.z - z) - Math.hypot(q.x - x, q.z - z))[0] || null;

  /* A WILD ONE YOU CAUGHT YOURSELF is yours like any other: it goes in the book as it stands */
  function claim(a) {
    const x = a.home ? a.home.x : a.pos.x, z = a.home ? a.home.z : a.pos.z, look = (a.group.userData.beast || {}).look || {};
    const h = add(roll({ breed: "mustang", seed: mix(Math.round(x * 8), Math.round(z * 8)), coat: look.coat, sex: look.sex, name: a.petName, wild: 1 }), "caught"); if (look.marks) h.marks = look.marks;
    h.wild = .3; h.state.bond = .2; h.where = "out"; h.at = { x: a.pos.x, z: a.pos.z };
    adoptActor(h, a); h._unnamed = 2; return h;
  }

  /* RIDDEN: tired by running, closer for the miles. A horse that is not broken yet sits you down. */
  let ridden = null, rideT = 0, lx = 0, lz = 0, buckAt = 0;
  function riding(dt) {
    const a = CBZ.cityMountedAnimal ? CBZ.cityMountedAnimal() : null, h = a && a.stableId ? get(a.stableId) : null;
    if (!h) { if (ridden) { const o = actorOf(ridden.id); if (o && !o._called) o.stay = true; } ridden = null; return; }      // (he stands where you left him)
    if (ridden !== h) { ridden = h; rideT = 0; lx = a.pos.x; lz = a.pos.z; buckAt = h.wild > .12 ? 1.4 + 5 * dice(mix(h.seed, Math.floor(hours() * 60)))() : 0; if (buckAt) a._buck = 1; }
    const v = Math.min(22, Math.hypot(a.pos.x - lx, a.pos.z - lz) / Math.max(dt, .004)), R = real(h, true); lx = a.pos.x; lz = a.pos.z; rideT += dt;
    const f = v / Math.max(6, R.top); if (f > .45) h.state.energy = Math.max(0, h.state.energy - dt * (f - .4) * (f - .4) * .02 / Math.max(.3, R.wind));
    h.seen.rode = 1; h._mb = (h._mb || 0) + v * dt; if (h._mb > 400) { h._mb = 0; near(h, .02); }
    if (buckAt && rideT > buckAt) {
      const r = dice(mix(h.seed, Math.floor(hours() * 97)))(); near(h, .05); h.wild = Math.max(0, +(h.wild - .13).toFixed(3)); a._buck = 0; buckAt = 0;
      if (h.wild <= .12) { h.wild = 0; note(h.name + " has stopped fighting you.", 4); keep(); }
      else if (r < .35 + h.wild * .6) thrown(a, h);
      else buckAt = rideT + 3 + 6 * r;
    }
    syncActor(h);
  }
  function thrown(a, h) {
    if (CBZ.cityDismount) CBZ.cityDismount();
    const P = CBZ.player; if (P) { P.vy = 3.4; P.grounded = false; if (P.hp > 14) P.hp -= 6; }
    if (CBZ.shake) CBZ.shake(.35);
    if (CBZ.sfx) { try { CBZ.sfx("thud"); } catch (e) {} }
    a.stay = false; note(h.name + " put you on the ground.", 3);
  }

  /* DEAD IS DEAD. One line, his name and how old he was; his saddle goes back on its peg. */
  function died(h) {
    LIVE.delete(h.id); gearOff(h); const b = book(), i = b.list.indexOf(h); if (i >= 0) b.list.splice(i, 1);
    (b.gone = b.gone || []).push({ name: h.name, breed: h.breed, age: h.age, day: Math.floor(hours() / 24), wins: h.race.wins }); if (b.gone.length > 12) b.gone.shift();
    note(h.name + " is dead. " + (h.age > 0 ? h.age + " years old." : ""), 5); keep();
  }

  /* HE IS THERE BEFORE HE COULD BE MADE OUT, and stays till he cannot be any more: as far as two metres and a half are two points
     tall. Nearer than that without a body (you were set down here) he waits until nobody sees the spot. */
  const NEAR = () => Math.max(320, Math.min(900, CBZ.sightTo ? CBZ.sightTo(2.4, 2) : 320)), WAIT = new Map(); let slow = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(54.3, function (dt) {
    if (g.mode !== "city" || !CBZ.player || !CBZ.player.pos) return;
    slow -= dt; const now = slow <= 0; if (now) { slow = .5; for (const a of CBZ.cityWildlife || []) if (a.tamed && !a.stableId && !a._stableTrial && !a.dead && a.species && a.species.id === "horse" && !a.remote) claim(a); }
    if (!g.cityWorld || !g.cityWorld.stable || !g.cityWorld.stable.list.length) { if (LIVE.size) forget(); return; }
    riding(dt); if (!now) return; tick();
    const P = CBZ.player.pos;
    // the one you caught yourself gets its papers when you are both standing still
    for (const h of owned()) if (h._unnamed) { const a = LIVE.get(h.id); if (!a || a.dead) { delete h._unnamed; continue; } if (a.ridden || !CBZ.horsePapers || (CBZ.hmHold && CBZ.hmHold.isOpen && CBZ.hmHold.isOpen()) || Math.hypot(a.pos.x - P.x, a.pos.z - P.z) > 6) continue; if ((h._unnamed -= .5) <= 0) { delete h._unnamed; CBZ.horsePapers.open(h.id, { fresh: true }); } }
    for (let i = coming.length - 1; i >= 0; i--) if ((coming[i].t -= .5) <= 0) {
      const c = coming[i], h = get(c.id); if (!h) { coming.splice(i, 1); continue; }
      let a = actorOf(c.id);
      if (a && !hid(a.group)) { coming.splice(i, 1); a.stay = false; a._called = 30; continue; }   // (he is in sight: he comes himself)
      const s = farSpot(48); if (!s) continue;                                                     // (every way is watched: asked again)
      coming.splice(i, 1); unbuild(h); a = bringOut(c.id, s.x, s.z); if (a) { a.stay = false; a._called = 20; if (!c.own) note(h.name + " is here.", 3); }
    }
    const far0 = NEAR();
    for (const h of owned().slice()) {
      const a = LIVE.get(h.id);
      if (a && (a.dead || a.hp <= 0) && !a._despawned) { died(h); continue; }
      if (a && CBZ.tack && (CBZ.tack.horseOf(a.group) || null) !== a._tackRig) dressActor(h);      // (an animal's body is made when you come near, and again each time: its saddle goes on then)
      if (a && !a._despawned) {
        const hp = cl(a.hp / Math.max(1, a.maxHp)); if (hp < h.state.hp - .02) { h.hurt = cl(Math.max(h.hurt || 0, (1 - hp) * .8)); h.state.hp = hp; } else a.hp = a.maxHp * Math.max(.05, h.state.hp);
        if (a._called) { hurry(a); const d = Math.hypot(a.pos.x - P.x, a.pos.z - P.z); a._called = d < 4.5 ? 0 : Math.max(0, a._called - (d > 70 ? .1 : .5)); if (!a._called) a.stay = true; }      // (he has come: he stands)
        if (h.where === "out") h.at = { x: Math.round(a.pos.x * 10) / 10, z: Math.round(a.pos.z * 10) / 10 };
        if (!a.ridden && Math.hypot(a.pos.x - P.x, a.pos.z - P.z) > far0 + 80 && hid(a.group)) unbuild(h);
      } else if (h.where === "out" && h.at) {
        const d = Math.hypot(h.at.x - P.x, h.at.z - P.z); if (d >= far0) { WAIT.delete(h.id); continue; }
        const w = WAIT.get(h.id) || 0; if (d > far0 - 60 || hid({ x: h.at.x, z: h.at.z, r: 1.4, h: 2, waited: w })) { WAIT.delete(h.id); build(h, h.at.x, h.at.z); } else WAIT.set(h.id, w + .5);
      }
    }
  });
  // another life, another save: none of these bodies is yours
  function forget() { for (const a of LIVE.values()) { a.tamed = false; if (CBZ.cityWildlifeFree) CBZ.cityWildlifeFree(a); } LIVE.clear(); WAIT.clear(); ridden = null; coming.length = 0; }
  if (CBZ.onReset) CBZ.onReset(forget);

  /* WHERE THEY CAN STAND: { id, name, stalls, x, z }, told by whoever keeps the place */
  const PLACES = new Map();
  const place = (p) => { PLACES.set(p.id, p); return p; };
  const places = () => Array.from(PLACES.values()).filter((p) => !p.mine || p.mine());
  const at = (pid) => owned().filter((h) => h.where === pid);
  function home(id) { const h = get(id); return h ? PLACES.get(h.where) || null : null; }

  CBZ.stable = {
    owned, get, add, sell, equip, has, stow, room, saddleUp, feed, fed, status, orders, claim, nearestPlace, brush, vet, vetFee, pay, bringOut, putUp, rename, whistle, send, HAUL, clear,
    place, places, at, home, roll, worth, asking, real, form, temper, words, lookOver, canLook, bodySpec, adoptActor, WORD, FOOD, her,
    actor: actorOf, book, tick, near, dice, mix, round, hours, breed: breedRow, isRunner, keep, forget,
  };
})();
