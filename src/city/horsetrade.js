/* ============================================================
   city/horsetrade.js: CBZ.horseTrade, WHERE A HORSE CHANGES HANDS.

   A dealer has pens (city/outfitter.js builds them) and a list of what it
   usually has in them. Every slot of that list is one real horse for a few
   days (city/stable.js rolls it from the day), then another; the one you
   bought is gone from it. The horses stand in the pens as horses, a card on
   the rail before each. Up close: buy it, look it over, ride it round.

   The county's adoption pens work the same way: wild ones, a fee instead of
   a price, less the longer nobody has wanted them.

     CBZ.horseTrade.open({ id, name, kind:"sale"|"adopt", deals:[{breed, lift, ages, wild}],
         cells:[{ minX, maxX, minZ, maxZ, hay:{x,z}, card:{x,z,yaw}, gate, by }], gate:{x,z}, desk:{x,z},
         (a cell's gate: outfitter.js penGate; by: what it walks by to get there)
         root, y, man() })                 a dealer in this world; returns it
     .close(id)   .stock(dealer) -> [{ key, slot, rec, ask }]   .offer(horse, dealer)
     .buy(dealer, key)   .sell(dealer, horseId)   .tryOut(dealer, key)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, S = CBZ && CBZ.stable;
  if (!S) return;
  const g = CBZ.game, THREE = window.THREE, DEALERS = new Map(), PHONE = CBZ.deviceClass === "phone";
  const NEAR = PHONE ? 340 : 420, FAR = NEAR + 50;
  const usd = (n) => "$" + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const note = (s, t) => { if (s && CBZ.city && CBZ.city.note) CBZ.city.note(s, t || 3); };
  const text = (s) => { let h = 0; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x5bd1e995) ^ (h >>> 13); return h | 0; };
  const cl = (v, a, b) => (v < a ? a : v > b ? b : v), today = () => Math.floor(S.hours() / 24);
  const say = (d, line) => { const p = d.man && d.man(); if (p && !p.dead && CBZ.citySay) { try { CBZ.citySay(p, line, null, { secs: 2.4, force: true }); return true; } catch (e) {} } return false; };

  /* ---- WHAT IS IN THE PENS TODAY ------------------------------------------- */
  const FEE = [125, 125, 75, 25];
  function stock(d) {
    const day = today(), out = [], sold = S.book().sold;
    d.deals.forEach((q, i) => {
      const home = text(d.id) + i * 131, stay = 3 + S.mix(home, 7) % 4, late = S.mix(home, 8) % stay, turn = Math.floor((day + late) / stay), key = d.id + ":" + i + ":" + turn;
      if (sold[key] != null) return;
      let e = d.kept.get(key);
      if (!e) {
        const seed = S.mix(home, turn), rec = S.roll(Object.assign({ seed }, q)), wait = (day + late) % stay;
        if (d.kind === "adopt") rec.name = "No. " + (1000 + seed % 9000);
        e = { key, slot: i, rec, ask: d.kind === "adopt" ? FEE[Math.min(FEE.length - 1, Math.floor(wait + seed % 2))] : Math.max(350, S.asking(rec, d.markup)) }; d.kept.set(key, e);
      }
      out.push(e);
    });
    for (const k of d.kept.keys()) if (!out.some((e) => e.key === k)) d.kept.delete(k);
    return out;
  }
  const find = (d, key) => stock(d).find((e) => e.key === key) || null;
  // a few days on nobody remembers what stood there
  function sweep() { const b = S.book(), day = today(); for (const k in b.sold) if (day - b.sold[k] > 30) delete b.sold[k]; }

  const SEX = { mare: "mare", gelding: "gelding", stallion: "stallion" };
  const kindOf = (r) => S.breed(r.breed).name + " " + (r.sex === "stallion" && r.age < 4 ? "colt" : r.sex === "mare" && r.age < 4 ? "filly" : SEX[r.sex]);
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  function lines(e, d) {                              // what the card and the voice both say
    const r = e.rec, w = S.words(r), wild = d.kind === "adopt";
    return [r.name, cap(kindOf(r)) + ", " + r.age, wild ? "Half wild. Never ridden." : cap(w.temper) + ". " + cap(w.speed) + ", " + w.stamina + " stamina.", r.race.starts ? r.race.starts + " starts, " + r.race.wins + (r.race.wins === 1 ? " win" : " wins") : "", (wild ? "Fee " : "") + usd(e.ask)];
  }

  /* ---- THE DEAL ------------------------------------------------------------ */
  // (a number in a county pen is not a name; what he is called you write on his papers, city/horse_papers.js)
  const called = (r) => (/^No\. /.test(r.name) ? S.roll({ breed: "mustang", seed: r.seed, sex: r.sex }).name : r.name);
  function buy(d, key, name) {
    const e = find(d, key); if (!e) return null;
    if (!S.pay(e.ask)) { note("You have " + usd((g.cash || 0) + (g.cityBank || 0)) + ".", 2.4); return null; }
    const wild = d.kind === "adopt", rec = Object.assign({}, e.rec, { name: name || called(e.rec) });
    S.book().sold[key] = today();
    const h = S.add(rec, wild ? "adopted" : "bought"); S.equip(h.id, "bridle", "bridle_halter", true); lead(d, h, key);
    if (CBZ.sfx) CBZ.sfx("coin"); if (CBZ.city && CBZ.city.addRespect && e.ask > 40000) CBZ.city.addRespect(8);
    note(h.name + " is yours, by the gate." + (wild ? " Feed " + (h.sex === "mare" ? "her" : "him") + " first, ride later." : ""), 5); if (!name && CBZ.horsePapers) CBZ.horsePapers.open(h.id, { fresh: true }); return h;
  }
  // out of the pen and onto the road: whoever stood in the pen is the one who walks out of it (or, if you rode it round, the one who stands there)
  function lead(d, h, key) {
    const s = d.shows.find((q) => q.key === key), at = d.gate, left = takeLeft(d, key), a = left || s && take(s, h); if (s) drop(d, s);
    h.where = "out"; h.at = { x: at.x, z: at.z }; if (!a) { const b = S.bringOut(h.id, at.x, at.z); if (b) b.stay = true; return; }
    Object.assign(a, { _stableTrial: false, stay: true, home: { x: at.x, z: at.z } }); S.adoptActor(h, a); if (left) h.at = { x: left.pos.x, z: left.pos.z }; else walkOut(d, s.c, a, s.c.gate.out.slice());
    // (what is his and not on him yet, a halter on a wild one, he wears when nobody looks: stable.js dresses him)
    a._tackRig = CBZ.tack && CBZ.tack.horseOf(a.group) || null; if (a._tackRig && CBZ.unseen) CBZ.unseen(a.group, () => { if (S.actor(h.id) === a) a._tackRig = 0; });
  }
  // the body in the pen is an animal of the city's herd from here on, where it stands
  function take(s, h) {
    if (!s.H || !CBZ.cityWildlifeSpawnAt) return null; const a = CBZ.cityWildlifeSpawnAt("horse", s.x, s.z, { horse: Object.assign(S.bodySpec(h), { body: s.H.group }) }); if (!a) return null;
    s.H = null; s.away = true; a.tamed = true; CBZ.wildlifeShow(a); CBZ.wildlifePut(a, s.x, s.z, s.h); return a;
  }
  /* IT COMES OUT ON ITS OWN LEGS: to the gate, which swings in once it is clear of it, through, and along `way`. The others in
     that pen step aside. `done` when it is there. */
  const OUT = [];
  function walkOut(d, c, a, way, done) {
    const G = c.gate; a._jawHeld = OUT; OUT.push({ d, G, a, way: [...c.by, G.in, G.mid, ...way], v: 0, done });
    for (const s of d.shows) if (s.H && s.c !== c && s.c.gate === G) {
      const q = s.c, far = [[q.minX, q.minZ], [q.maxX, q.minZ], [q.minX, q.maxZ], [q.maxX, q.maxZ]].sort((m, n) => Math.hypot(n[0] - G.in.x, n[1] - G.in.z) - Math.hypot(m[0] - G.in.x, m[1] - G.in.z))[0];
      s.mode = "walk"; s.next = null; s.t = 24; s.gx = cl(far[0], q.minX + 1.6, q.maxX - 1.6); s.gz = cl(far[1], q.minZ + 1.6, q.maxZ - 1.6);
    }
  }
  function outTick(dt, P) {
    for (let i = OUT.length - 1; i >= 0; i--) {
      const o = OUT[i], a = o.a, p = a.pos, G = o.G; if (a.dead || a._despawned || a.ridden) { OUT.splice(i, 1); a._jawHeld = null; continue; }
      if (!o.clear && Math.hypot(p.x - G.hinge.x, p.z - G.hinge.z) > 3.5) o.clear = true;
      const q = o.way[0], dx = q.x - p.x, dz = q.z - p.z, r = Math.hypot(dx, dz), last = o.way.length === 1, wait = q === G.mid && G.k < .95 && o.d.on;
      if (r < (last ? q.near || .3 : .7)) { o.way.shift(); if (last) { OUT.splice(i, 1); a._jawHeld = null; a.stay = true; if (o.done) o.done(); } continue; }
      const aim = Math.atan2(dz, dx), off = Math.abs(Math.atan2(Math.sin(aim - a.faceH), Math.cos(aim - a.faceH))), want = wait ? 0 : Math.min(2.4, .5 + r * (last ? 1.1 : 3)) * cl(1.35 - off, .12, 1), h = o.v > .05 ? turn(a.faceH, aim, dt * 1.9) : a.faceH;
      o.v += cl(want - o.v, -dt * 3.4, dt * 1.8); CBZ.wildlifePut(a, p.x + Math.cos(h) * o.v * dt, p.z + Math.sin(h) * o.v * dt, h); if (!CBZ.player._mountedAnimal) shove({ x: p.x, z: p.z, h, d: o.d }, P);
    }
  }
  // a gate shuts again when nobody is in its way, and not on you
  function gateTick(d, dt, P) {
    for (const c of d.cells) {
      const G = c.gate; if (!G || G.at === d.now) continue; G.at = d.now; const o = OUT.find((q) => q.G === G); let to = G.k;
      if (o) { if (o.clear) to = 1; } else if (G.k > 0) {
        const by = (x, z, r) => Math.hypot(x - G.hinge.x, z - G.hinge.z) < r, T = trial && trial.a || null;
        if (!by(P.x, P.z, 3.7) && !(T && by(T.pos.x, T.pos.z, 4.6)) && !d.shows.some((s) => s.H && by(s.x, s.z, 4.2)) && !d.cells.some((q) => q.gate === G && P.x > q.minX - .8 && P.x < q.maxX + .8 && P.z > q.minZ - 1.4 && P.z < q.maxZ + .8)) to = 0;
      }
      if (to !== G.k) G.set(to > G.k ? Math.min(1, G.k + dt / 1.3) : Math.max(0, G.k - dt / 1.6));
    }
  }
  const offer = (h, d) => S.round(S.worth(h) * (.74 + .16 * S.dice(S.mix(text(d.id), h.id * 7 + today()))()));
  function sell(d, id) { const h = S.get(id); if (!h) return 0; const v = S.sell(id, offer(h, d)); if (CBZ.sfx) CBZ.sfx("coin"); note(h.name + " sold for " + usd(v) + ".", 4); return v; }
  // yours that stand here or are in the yard's own boxes
  const yours = (d) => S.owned().filter((h) => { const a = S.actor(h.id); return a && !a.ridden && Math.hypot(a.pos.x - d.desk.x, a.pos.z - d.desk.z) < 26; });

  /* A RIDE ROUND ON IT before you say anything. It is not yours: he calls after you at two hundred metres,
     and past three hundred it is a stolen horse with you on it. */
  let trial = null; const WORN = { bridle: "bridle_halter" };
  function tryOut(d, key) {
    const e = find(d, key), s = d.shows.find((q) => q.key === key); if (!e || trial || !CBZ.cityWildlifeSpawnAt) return false;
    // (as it stands in the pen: in its halter)
    const h = Object.assign({}, e.rec, { tack: WORN }), left = takeLeft(d, key), a = left || s && take(s, h); if (!a) return false;
    Object.assign(a, { tamed: true, petName: h.name, _stableTrial: true, stay: true, horse: S.real(h, true), home: { x: d.gate.x, z: d.gate.z } });
    const T = trial = { d, key, a, rec: e.rec, t: 0, far: 0, up: false, out: !left }, P = CBZ.player.pos;
    const up = () => { T.out = false; if (trial === T && Math.hypot(P.x - a.pos.x, P.z - a.pos.z) < 4 && CBZ.cityMountAnimal) CBZ.cityMountAnimal(a); };
    const near = () => Math.hypot(P.x - s.c.gate.mid.x, P.z - s.c.gate.mid.z) < 9 && !d.cells.some((c) => P.x > c.minX - .3 && P.x < c.maxX + .3 && P.z > c.minZ - .3 && P.z < c.maxZ + .3);
    // (to you in the alley, and no farther than that)
    if (left) up(); else walkOut(d, s.c, a, [s.c.gate.out[0], { get x() { return near() ? P.x : s.c.gate.out[0].x; }, get z() { return near() ? P.z : s.c.gate.out[0].z; }, near: 1.9 }], up);
    say(d, "Bring " + (h.sex === "mare" ? "her" : "him") + " back here."); return true;
  }
  function trialEnd(back) {
    const T = trial; trial = null; if (!T) return;
    T.rec.seen.rode = 1; if (CBZ.cityMountedAnimal && CBZ.cityMountedAnimal() === T.a) CBZ.cityDismount();
    T.a.stay = true; LEFT.push({ d: T.d, key: T.key, rec: T.rec, a: T.a, t: 0 });      // (tame, as on the ride: a wild one walks off or bolts from you)
    if (back) { const r = S.lookOver(T.rec); if (r) note(cap(r.line) + ".", 3.4); }
  }
  /* The one you handed back stands where you left him (still to be bought or ridden again) until nobody looks:
     only then is he gone, and in his pen again when nobody looks there either. */
  const LEFT = [];
  function takeLeft(d, key) { const i = LEFT.findIndex((o) => o.d === d && o.key === key); if (i < 0) return null; const a = LEFT.splice(i, 1)[0].a; return a && !a._despawned && !a.dead ? a : null; }
  function leftTick() {
    for (let i = LEFT.length - 1; i >= 0; i--) {
      const o = LEFT[i], s = o.d.shows.find((q) => q.key === o.key), a = o.a; o.t += .6;
      // (up on him again: that is the ride round again, theft rule and all)
      if (a && a.ridden && !trial) { LEFT.splice(i, 1); trial = { d: o.d, key: o.key, a, rec: o.rec, t: 0, far: 0, up: true }; continue; }
      if (a && a.dead && !a._despawned) { LEFT.splice(i, 1); S.book().sold[o.key] = today(); if (s) drop(o.d, s); continue; }          // (he lies there: none like him in the pen)
      if (a) {
        if (!a._despawned) { a.stay = true; a.goTo = null; if (s) { s.x = a.pos.x; s.z = a.pos.z; } if (!CBZ.unseen({ x: a.pos.x, z: a.pos.z, y: a.pos.y || 0, r: 1.4, h: 2, waited: o.t }) || !free(a)) continue; }          // (the words are where he stands)
      }
      LEFT.splice(i, 1); if (s) drop(o.d, s);          // (the pen is filled again like any other)
    }
  }
  function free(a) { a.tamed = false; const ok = !!CBZ.cityWildlifeFree && CBZ.cityWildlifeFree(a); if (!ok) a.tamed = true; return ok; }
  const missing = (d, s) => s.gone || s.away && !LEFT.some((o) => o.a && o.d === d && o.key === s.key);          // (nobody stands where his words would be)
  function rideOff(T) {                               // horse theft
    trial = null; S.book().sold[T.key] = today(); const h = S.add(T.rec, "stolen"), at = T.a.pos; h.tack = Object.assign({}, WORN); h.at = { x: at.x, z: at.z }; h.where = "out"; T.a._stableTrial = false; S.adoptActor(h, T.a);
    const s = T.d.shows.find((q) => q.key === T.key); if (s) drop(T.d, s);
    if (CBZ.cityCrime) { try { CBZ.cityCrime(90, { type: "theft", x: at.x, z: at.z, instant: true }); } catch (e) {} }
    note("You stole " + h.name + ".", 4); S.keep();
  }
  function trialTick(dt) {
    const T = trial; if (!T) return; const a = T.a, P = CBZ.player.pos; if (a.dead || a._despawned) { const t = T; trial = null; if (a.dead) { S.pay(T.d.kind === "adopt" ? 125 : find(t.d, t.key)?.ask || 0); S.book().sold[T.key] = today(); const s = T.d.shows.find((q) => q.key === T.key); if (s) drop(T.d, s); note("You paid for " + T.rec.name + ".", 4); } return; }
    if (T.out && !a.ridden) return; T.out = false;
    T.t += dt; const up = CBZ.cityMountedAnimal && CBZ.cityMountedAnimal() === a, d = Math.hypot(a.pos.x - T.d.gate.x, a.pos.z - T.d.gate.z);
    if (up) T.up = true;
    if (up && d > 210 && T.far < 1) { T.far = 1; note("That is not your horse. Turn back.", 3); }
    if (up && d > 330) return rideOff(T);
    if (!up && (T.up || T.t > 6)) { T.off = (T.off || 0) + dt; if (T.off > .6) trialEnd(d < 60); }
  }

  /* ---- THE HORSES IN THE PENS ----------------------------------------------
     Each has its part of the pen: it stands, shifts, picks at the hay, walks a few steps, turns an ear
     and then its head to whoever comes to the rail. */
  const rnd = () => Math.random();
  function show(d, e) {
    const c = d.cells[e.slot % d.cells.length]; if (!c || !CBZ.horses) return null;
    const wild = d.kind === "adopt", spec = Object.assign(S.bodySpec(e.rec), { tack: { bridle: wild ? null : WORN.bridle, saddle: null, pad: null } }), H = CBZ.horses.make(spec); if (!H) return null;
    H.group.scale.setScalar(spec.h / 1.55);          // (its own height: the same when it is led out)
    const s = { d, key: e.key, e, H, c, x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2, h: rnd() * 6.28, mode: "stand", t: 2 + rnd() * 9, v: 0, ay: 1.2, ar: .8, y: (d.y || 0) + 1.2, wild };
    H.group.userData.dynamic = true; d.root.add(H.group); d.shows.push(s); return s;
  }
  function drop(d, s) { const i = d.shows.indexOf(s); if (i >= 0) d.shows.splice(i, 1); if (s.H) s.H.dispose(); s.H = null; }
  const turn = (a, b, k) => { const q = Math.atan2(Math.sin(b - a), Math.cos(b - a)); return a + cl(q, -k, k); };
  function live(s, dt, P) {
    const c = s.c, d = s.d; s.t -= dt;
    const px = P.x - s.x, pz = P.z - s.z, pd = Math.hypot(px, pz), shy = s.wild && pd < 4.5;
    if (shy && s.mode !== "walk") { s.mode = "walk"; s.t = 3; const a = Math.atan2(-pz, -px) + (rnd() - .5) * 1.4; s.gx = cl(s.x + Math.cos(a) * 5, c.minX + 1, c.maxX - 1); s.gz = cl(s.z + Math.sin(a) * 5, c.minZ + 1, c.maxZ - 1); s.quick = 1; }
    if (s.t <= 0) {
      const r = rnd(); s.quick = 0;
      if (r < .4) { s.mode = "stand"; s.t = 6 + rnd() * 16; }
      else if (r < .72 && c.hay) { s.mode = "walk"; s.gx = c.hay.x + (rnd() - .5) * 1.6; s.gz = c.hay.z + (rnd() - .5) * .6; s.next = "graze"; s.t = 12; }
      else { s.mode = "walk"; s.next = null; s.gx = c.minX + 1.2 + rnd() * (c.maxX - c.minX - 2.4); s.gz = c.minZ + 1.2 + rnd() * (c.maxZ - c.minZ - 2.4); s.t = 14; }
    }
    let want = 0;
    if (s.mode === "walk") {
      const dx = s.gx - s.x, dz = s.gz - s.z, q = Math.hypot(dx, dz);
      if (q < .5) { s.mode = s.next || "stand"; s.t = s.next ? 12 + rnd() * 26 : 5 + rnd() * 12; s.next = null; }
      else { const aim = Math.atan2(dz, dx), off = Math.abs(Math.atan2(Math.sin(aim - s.h), Math.cos(aim - s.h))); s.h = turn(s.h, aim, dt * (s.quick ? 2.6 : 1.2)); want = (s.quick ? 3 : 1.15) * cl(1.35 - off, .12, 1); }
    }
    s.v += cl(want - s.v, -dt * 2.4, dt * 1.6); s.x = cl(s.x + Math.cos(s.h) * s.v * dt, c.minX + .7, c.maxX - .7); s.z = cl(s.z + Math.sin(s.h) * s.v * dt, c.minZ + .7, c.maxZ - .7);
    const see = pd < 9 && s.mode !== "graze", look = see ? cl(Math.atan2(Math.sin(Math.atan2(pz, px) - s.h), Math.cos(Math.atan2(pz, px) - s.h)), -1.1, 1.1) : 0; s.look = (s.look || 0) + (look - (s.look || 0)) * Math.min(1, dt * 2.2);
    s.H.drive(dt, { x: s.x, y: d.y || 0, z: s.z, heading: s.h, ground: null, alert: shy ? 1 : see ? .55 : 0, graze: s.mode === "graze" ? 1 : 0, rear: 0, lookYaw: s.look });
    if (pd < 2.2 && !CBZ.player._mountedAnimal) shove(s, P);
  }
  // half a ton does not step aside: you do
  function shove(s, P) {
    const ux = Math.cos(s.h), uz = Math.sin(s.h), dx = P.x - s.x, dz = P.z - s.z, a = cl(dx * ux + dz * uz, -.95, 1.05), ex = dx - ux * a, ez = dz - uz * a, q = Math.hypot(ex, ez), R = .62;
    if (q < R && q > 1e-3 && Math.abs(P.y - (s.d.y || 0)) < 1.6) { P.x += ex / q * (R - q); P.z += ez / q * (R - q); }
  }

  /* ---- THE CARDS: one sheet of paper a dealer, a card for every slot -------- */
  const CW = 256, CH = 192;
  function cards(d) {
    if (d.sheet || !THREE || typeof document === "undefined") return; const n = d.cells.length, cv = document.createElement("canvas"); cv.width = CW * 4; cv.height = CH * Math.ceil(n / 4);
    const tx = new THREE.CanvasTexture(cv); tx.anisotropy = 4; d.sheet = { cv, tx, at: "" }; const P = [], U = [], I = [], N = [], rows = Math.ceil(n / 4);
    d.cells.forEach((c, i) => {
      const q = c.card; if (!q) return; const w = .56, h = .42, cx = Math.cos(q.yaw), sx = Math.sin(q.yaw), o = P.length / 3, y = (d.y || 0) + (q.y || 1.34);
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { P.push(q.x + cx * a * w / 2, y + b * h / 2, q.z - sx * a * w / 2); N.push(sx, 0, cx); U.push((i % 4 + (a + 1) / 2) / 4, 1 - (Math.floor(i / 4) + (1 - b) / 2) / rows); }
      I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    });
    const G = new THREE.BufferGeometry(); G.setAttribute("position", new THREE.Float32BufferAttribute(P, 3)); G.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3)); G.setAttribute("uv", new THREE.Float32BufferAttribute(U, 2)); G.setIndex(I);
    d.sheet.mesh = new THREE.Mesh(G, new THREE.MeshLambertMaterial({ map: tx, side: THREE.DoubleSide })); d.sheet.mesh.userData.dynamic = true; d.root.add(d.sheet.mesh);
  }
  function write(d, L) {
    const Q = d.sheet; if (!Q) return; const at = L.map((e) => e.key).join(); if (Q.at === at) return; Q.at = at; const x = Q.cv.getContext("2d"), wild = d.kind === "adopt"; if (!x) return;
    x.fillStyle = "#3b2c1f"; x.fillRect(0, 0, Q.cv.width, Q.cv.height);
    for (let i = 0; i < d.cells.length; i++) {
      const X = i % 4 * CW, Y = Math.floor(i / 4) * CH, e = L.find((q) => q.slot === i); x.save(); x.translate(X, Y);
      x.fillStyle = "#4a3726"; x.fillRect(0, 0, CW, CH); x.fillStyle = wild ? "#e4ead9" : "#efe5cc"; x.fillRect(8, 8, CW - 16, CH - 16); x.textAlign = "center";
      x.fillStyle = wild ? "#2f5137" : "#7a2320"; x.fillRect(8, 8, CW - 16, 26); x.fillStyle = "#f6efdc"; x.font = "bold 16px Georgia, serif"; x.fillText(e ? (wild ? "FOR ADOPTION" : "FOR SALE") : "GONE", CW / 2, 27);
      if (e) {
        const T = lines(e, d), fit = (s, px, y, f) => { x.font = f + px + "px Georgia, serif"; let p = px; while (p > 9 && x.measureText(s).width > CW - 30) { p--; x.font = f + p + "px Georgia, serif"; } x.fillText(s, CW / 2, y); };
        x.fillStyle = "#1c1009"; fit(T[0], 30, 63, "bold "); fit(T[1], 19, 88, "bold "); fit(T[2], 18, 111, "bold "); if (T[3]) fit(T[3], 15, 130, "bold "); x.fillStyle = wild ? "#2f5137" : "#7a2320"; fit(T[4], 33, 168, "bold ");
      }
      x.restore();
    }
    Q.tx.needsUpdate = true;
  }

  /* ---- A DEALER ------------------------------------------------------------ */
  function open(d) { close(d.id); d.shows = []; d.kept = new Map(); d.kind = d.kind || "sale"; d.cx = d.cells.reduce((s, c) => s + c.minX + c.maxX, 0) / d.cells.length / 2; d.cz = d.cells.reduce((s, c) => s + c.minZ + c.maxZ, 0) / d.cells.length / 2; DEALERS.set(d.id, d); return d; }
  function shut(d) { if (trial && trial.d === d) trialEnd(false); for (const s of d.shows.slice()) drop(d, s); d.filled = false; if (d.sheet) { d.root.remove(d.sheet.mesh); d.sheet.mesh.geometry.dispose(); d.sheet.mesh.material.dispose(); d.sheet.tx.dispose(); d.sheet = null; } d.on = false; }
  function close(id) { const d = DEALERS.get(id); if (d) { shut(d); DEALERS.delete(id); } }

  let slow = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(54.4, function (dt) {
    if (g.mode !== "city" || !CBZ.player || !CBZ.player.pos) return; const P = CBZ.player.pos; slow -= dt; const now = slow <= 0; if (now) slow = .6;
    for (const d of DEALERS.values()) {
      if (now) {
        const q = Math.hypot(P.x - d.cx, P.z - d.cz);
        if (d.on ? q > FAR : q > NEAR) { if (d.on && (q > FAR * 3 || !CBZ.unseen || CBZ.unseen({ x: d.cx, y: d.y || 0, z: d.cz, r: 14, h: 2.4 }))) shut(d); continue; }
        if (!d.on) { d.on = true; cards(d); sweep(); }
        const L = stock(d); write(d, L);
        // (a horse off the books is led away, and a new one led in, only while nobody looks; the first filling is done from afar)
        for (const s of d.shows.slice()) { s.gone = !L.some((e) => e.key === s.key) && !(trial && trial.key === s.key); if (s.gone && (s.away || CBZ.unseen({ x: s.x, z: s.z, y: d.y || 0, r: 1.4, h: 2, waited: s.wait = (s.wait || 0) + .6 }))) drop(d, s); }
        const miss = L.find((e) => { if (d.shows.some((s) => s.key === e.key)) return false; if (!d.filled) return true; const c = d.cells[e.slot % d.cells.length]; return !!c && !d.shows.some((s) => s.gone && s.c === c) && CBZ.unseen({ x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2, y: d.y || 0, r: 1.4, h: 2, waited: e.wait = (e.wait || 0) + .6 }); });
        if (miss) { show(d, miss); slow = .12; } else d.filled = true;
      }
      if (d.on) { for (const s of d.shows) if (!s.away) live(s, dt, P); d.now = (d.now | 0) + 1; gateTick(d, dt, P); }
    }
    outTick(dt, P); trialTick(dt);
    if (now) leftTick();
  });
  if (CBZ.onReset) CBZ.onReset(() => { const T = trial; trial = null; for (const o of OUT.splice(0)) o.a._jawHeld = null; for (const a of [T && T.a].concat(LEFT.splice(0).map((o) => o.a))) if (a && !a._despawned && !a.dead) free(a); for (const d of DEALERS.values()) shut(d); });

  /* ---- AT THE RAIL ---------------------------------------------------------- */
  function wire() {
    const I = CBZ.interactions; if (!I || !I.registerFixtures || wire.done) return; wire.done = true; const L = [];
    const asIs = (s) => { const W = CBZ.cityVerbWord; if (W && W.keep) W.keep(s); return s; };
    I.registerFixtures({ id: "horse-sale", kind: "horse-sale", prio: 9, thumb: true,
      list: (c, x, z) => { L.length = 0; for (const d of DEALERS.values()) if (d.on && !trial) for (const s of d.shows) if (!missing(d, s) && Math.hypot(s.x - x, s.z - z) < 7) L.push(s); return L.length ? L : null; },
      reach: () => 5.4, dot: () => .8,
      verbs: [
        { id: "horse-buy", slot: "e", prio: 7, label: (s) => asIs((s.d.kind === "adopt" ? "Adopt " : "Buy ") + usd(s.e.ask)), onSelect: (s) => buy(s.d, s.key) },
        { id: "horse-look", slot: "e", prio: 5, label: "Look over", canShow: (s) => !!S.canLook(s.e.rec), onSelect: (s) => { const r = S.lookOver(s.e.rec); note(r ? cap(r.line) + "." : "You can see no more from here.", 3.2); } },
        { id: "horse-try", slot: "e", prio: 4, label: "Ride", canShow: (s) => s.d.kind === "sale", onSelect: (s) => tryOut(s.d, s.key) },
      ] });
    I.describe("horse-sale", (s) => { const T = lines(s.e, s.d); return { label: T[0] + ", " + T[1], note: T[2] }; });
    const desk = new Map(), at = (d) => { let q = desk.get(d.id); if (!q || q.d !== d) desk.set(d.id, q = { d, x: d.desk.x, z: d.desk.z, y: (d.y || 0) + 1, ay: 1, ar: .5 }); return q; };
    I.registerFixtures({ id: "horse-desk", kind: "horse-desk", prio: 7, thumb: true,
      list: (c, x, z) => { for (const d of DEALERS.values()) if (d.on && d.kind === "sale" && Math.hypot(d.desk.x - x, d.desk.z - z) < 5) return [at(d)]; return null; },
      reach: () => 3.6, dot: () => .4, name: (q) => q.d.name,
      verbs: [{ id: "horse-sell", slot: "e", prio: 8, label: "Sell a horse", canShow: (q) => yours(q.d).length > 0, onSelect: () => {},
        next: (q) => yours(q.d).slice(0, 3).map((h) => ({ id: "horse-sell-" + h.id, label: asIs(h.name + " " + usd(offer(h, q.d))), fn: () => sell(q.d, h.id) })) }] });
  }
  wire(); if (CBZ.onUpdate) CBZ.onUpdate(46.96, () => { if (!wire.done) wire(); });

  CBZ.horseTrade = { open, close, dealers: () => Array.from(DEALERS.values()), get: (id) => DEALERS.get(id) || null, stock, lines, buy, sell, offer, yours, tryOut, trial: () => trial, usd };
})();
