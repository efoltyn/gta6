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
         cells:[{ minX, maxX, minZ, maxZ, hay:{x,z}, card:{x,z,yaw} }], gate:{x,z}, desk:{x,z},
         root, y, man() })                 a dealer in this world; returns it
     .close(id)   .stock(dealer) -> [{ key, slot, rec, ask }]   .offer(horse, dealer)
     .buy(dealer, key)   .sell(dealer, horseId)   .tryOut(dealer, key)
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, S = CBZ && CBZ.stable;
  if (!S) return;
  const g = CBZ.game, THREE = window.THREE, DEALERS = new Map(), PHONE = CBZ.deviceClass === "phone";
  const NEAR = PHONE ? 90 : 150, FAR = NEAR + 50;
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
      if (sold[key]) return;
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
  // the brass plate off its halter, for you to write on. Enter keeps the name on it
  let plate = null;
  const unplate = () => { if (plate) { plate.remove(); plate = null; } };
  function rename(h) {
    if (typeof document === "undefined" || !document.body || !document.body.appendChild) return; unplate();
    const f = plate = document.createElement("form"), i = document.createElement("input"), screw = "radial-gradient(circle at 40% 35%,#fff2c4 0 1px,#8a6420 2px 3px,transparent 4px)";
    f.style.cssText = "position:fixed;left:50%;bottom:24%;transform:translateX(-50%);z-index:70;padding:15px 34px;border-radius:9px;border:1px solid #6d4c14;background:" + screw + " 8px 50%/12px 12px no-repeat," + screw + " calc(100% - 8px) 50%/12px 12px no-repeat,linear-gradient(170deg,#f0d488,#c99b45 45%,#e6c574 70%,#a87a2c);box-shadow:0 6px 22px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.6)";
    i.style.cssText = "width:min(340px,62vw);border:0;outline:0;background:transparent;text-align:center;font:700 27px Georgia,serif;color:#33210b;text-shadow:0 1px 0 rgba(255,240,190,.75);caret-color:#33210b";
    Object.assign(i, { type: "text", maxLength: 22, value: h.name, autocomplete: "off", spellcheck: false }); i.setAttribute("aria-label", "Name"); f.appendChild(i); document.body.appendChild(f);
    const keepIt = () => { if (plate !== f) return; const s = i.value.replace(/[<>]/g, "").trim(); unplate(); if (!s || !S.get(h.id)) return; h.name = s; const a = S.actor(h.id); if (a) a.petName = s; S.keep(); };
    for (const k of ["keydown", "keyup", "keypress"]) i.addEventListener(k, (e) => { e.stopPropagation(); if (k === "keydown" && e.key === "Escape") { i.value = h.name; keepIt(); } });
    f.addEventListener("submit", (e) => { e.preventDefault(); keepIt(); }); i.addEventListener("blur", keepIt);
    if (document.exitPointerLock) { try { document.exitPointerLock(); } catch (e) {} } i.focus(); i.select();
  }
  function buy(d, key, name) {
    const e = find(d, key); if (!e) return null;
    if (!S.pay(e.ask)) { note("You have " + usd((g.cash || 0) + (g.cityBank || 0)) + ".", 2.4); return null; }
    const wild = d.kind === "adopt", rec = Object.assign({}, e.rec, { name: name || (wild ? S.roll({ breed: "mustang", seed: e.rec.seed, sex: e.rec.sex }).name : e.rec.name) });
    S.book().sold[key] = today();
    const h = S.add(rec, wild ? "adopted" : "bought"); S.equip(h.id, "bridle", "bridle_halter", true); lead(d, h, key);
    if (CBZ.sfx) CBZ.sfx("coin"); if (CBZ.city && CBZ.city.addRespect && e.ask > 40000) CBZ.city.addRespect(8);
    note(h.name + " is yours, by the gate." + (wild ? " Feed " + (h.sex === "mare" ? "her" : "him") + " first, ride later." : ""), 5); if (!name) rename(h); return h;
  }
  // out of the pen and onto the road: whoever stood in the pen is the one who stands at the gate
  function lead(d, h, key) { const s = d.shows.find((q) => q.key === key), at = d.gate; if (s) drop(d, s); const a = S.bringOut(h.id, at.x, at.z); if (a) { a.stay = true; if (a.group) a.group.rotation.y = 0; } h.where = "out"; h.at = { x: at.x, z: at.z }; }
  const offer = (h, d) => S.round(S.worth(h) * (.74 + .16 * S.dice(S.mix(text(d.id), h.id * 7 + today()))()));
  function sell(d, id) { const h = S.get(id); if (!h) return 0; const v = S.sell(id, offer(h, d)); if (CBZ.sfx) CBZ.sfx("coin"); note(h.name + " sold for " + usd(v) + ".", 4); return v; }
  // yours that stand here or are in the yard's own boxes
  const yours = (d) => S.owned().filter((h) => { const a = S.actor(h.id); return a && !a.ridden && Math.hypot(a.pos.x - d.desk.x, a.pos.z - d.desk.z) < 26; });

  /* A RIDE ROUND ON IT before you say anything. It is not yours: he calls after you at two hundred metres,
     and past three hundred it is a stolen horse with you on it. */
  let trial = null;
  function tryOut(d, key) {
    const e = find(d, key), s = d.shows.find((q) => q.key === key); if (!e || trial || !CBZ.cityWildlifeSpawnAt) return false;
    const h = Object.assign({}, e.rec, { tack: { saddle: "saddle_trail", pad: "pad_red", bridle: "bridle_work" } });
    const a = CBZ.cityWildlifeSpawnAt("horse", d.gate.x, d.gate.z, { horse: S.bodySpec(h) }); if (!a) return false;
    Object.assign(a, { tamed: true, petName: h.name, _stableTrial: true, stay: true, horse: S.real(h, true), home: { x: d.gate.x, z: d.gate.z } });
    if (s) { s.H.group.visible = false; s.away = true; }
    trial = { d, key, a, rec: e.rec, t: 0, far: 0, up: false };
    const P = CBZ.player.pos; P.x = d.gate.x + 1.3; P.z = d.gate.z; if (CBZ.cityMountAnimal) CBZ.cityMountAnimal(a);
    say(d, "Bring " + (h.sex === "mare" ? "her" : "him") + " back here."); return true;
  }
  function trialEnd(back) {
    const T = trial; trial = null; if (!T) return;
    T.rec.seen.rode = 1; if (CBZ.cityMountedAnimal && CBZ.cityMountedAnimal() === T.a) CBZ.cityDismount();
    T.a.tamed = false; if (!T.a._despawned && CBZ.cityWildlifeFree) CBZ.cityWildlifeFree(T.a);
    const s = T.d.shows.find((q) => q.key === T.key); if (s) { s.away = false; s.H.group.visible = true; }
    if (back) { const r = S.lookOver(T.rec); if (r) note(cap(r.line) + ".", 3.4); }
  }
  function rideOff(T) {                               // horse theft
    trial = null; S.book().sold[T.key] = today(); const h = S.add(T.rec, "stolen"), at = T.a.pos; h.tack = { saddle: "saddle_trail", pad: "pad_red", bridle: "bridle_work" }; h.at = { x: at.x, z: at.z }; h.where = "out"; T.a._stableTrial = false; S.adoptActor(h, T.a);
    const s = T.d.shows.find((q) => q.key === T.key); if (s) drop(T.d, s);
    if (CBZ.cityCrime) { try { CBZ.cityCrime(90, { type: "theft", x: at.x, z: at.z, instant: true }); } catch (e) {} }
    note("You stole " + h.name + ".", 4); S.keep();
  }
  function trialTick(dt) {
    const T = trial; if (!T) return; const a = T.a, P = CBZ.player.pos; if (a.dead || a._despawned) { const t = T; trial = null; if (a.dead) { S.pay(T.d.kind === "adopt" ? 125 : find(t.d, t.key)?.ask || 0); S.book().sold[T.key] = today(); const s = T.d.shows.find((q) => q.key === T.key); if (s) drop(T.d, s); note("You paid for " + T.rec.name + ".", 4); } return; }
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
    const wild = d.kind === "adopt", H = CBZ.horses.make(Object.assign(S.bodySpec(e.rec), { tack: { bridle: wild ? null : "bridle_halter", saddle: null, pad: null } })); if (!H) return null;
    const s = { d, key: e.key, e, H, c, x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2, h: rnd() * 6.28, mode: "stand", t: 2 + rnd() * 9, v: 0, ay: 1.2, ar: .8, y: (d.y || 0) + 1.2, wild };
    H.group.userData.dynamic = true; d.root.add(H.group); d.shows.push(s); return s;
  }
  function drop(d, s) { const i = d.shows.indexOf(s); if (i >= 0) d.shows.splice(i, 1); s.H.dispose(); }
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
        x.fillStyle = "#2a1c12"; fit(T[0], 29, 65, "bold "); fit(T[1], 17, 88, ""); fit(T[2], 15, 109, "italic "); if (T[3]) fit(T[3], 14, 127, ""); x.fillStyle = wild ? "#2f5137" : "#7a2320"; fit(T[4], 33, 168, "bold ");
      }
      x.restore();
    }
    Q.tx.needsUpdate = true;
  }

  /* ---- A DEALER ------------------------------------------------------------ */
  function open(d) { close(d.id); d.shows = []; d.kept = new Map(); d.kind = d.kind || "sale"; d.cx = d.cells.reduce((s, c) => s + c.minX + c.maxX, 0) / d.cells.length / 2; d.cz = d.cells.reduce((s, c) => s + c.minZ + c.maxZ, 0) / d.cells.length / 2; DEALERS.set(d.id, d); return d; }
  function shut(d) { if (trial && trial.d === d) trialEnd(false); for (const s of d.shows.slice()) drop(d, s); if (d.sheet) { d.root.remove(d.sheet.mesh); d.sheet.mesh.geometry.dispose(); d.sheet.mesh.material.dispose(); d.sheet.tx.dispose(); d.sheet = null; } d.on = false; }
  function close(id) { const d = DEALERS.get(id); if (d) { shut(d); DEALERS.delete(id); } }

  let slow = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(54.4, function (dt) {
    if (g.mode !== "city" || !CBZ.player || !CBZ.player.pos) return; const P = CBZ.player.pos; slow -= dt; const now = slow <= 0; if (now) slow = .6;
    for (const d of DEALERS.values()) {
      if (now) {
        const q = Math.hypot(P.x - d.cx, P.z - d.cz);
        if (d.on ? q > FAR : q > NEAR) { if (d.on) shut(d); continue; }
        if (!d.on) { d.on = true; cards(d); sweep(); }
        const L = stock(d); write(d, L);
        for (const s of d.shows.slice()) if (!L.some((e) => e.key === s.key) && !(trial && trial.key === s.key)) drop(d, s);
        const miss = L.find((e) => !d.shows.some((s) => s.key === e.key)); if (miss) { show(d, miss); slow = .12; }
      }
      if (d.on) for (const s of d.shows) if (!s.away) live(s, dt, P);
    }
    trialTick(dt);
  });
  if (CBZ.onReset) CBZ.onReset(() => { trial = null; unplate(); for (const d of DEALERS.values()) shut(d); });

  /* ---- AT THE RAIL ---------------------------------------------------------- */
  function wire() {
    const I = CBZ.interactions; if (!I || !I.registerFixtures || wire.done) return; wire.done = true; const L = [];
    const asIs = (s) => { const W = CBZ.cityVerbWord; if (W && W.keep) W.keep(s); return s; };
    I.registerFixtures({ id: "horse-sale", kind: "horse-sale", prio: 9, thumb: true,
      list: (c, x, z) => { L.length = 0; for (const d of DEALERS.values()) if (d.on && !trial) for (const s of d.shows) if (Math.hypot(s.x - x, s.z - z) < 7) L.push(s); return L.length ? L : null; },
      reach: () => 5.4, dot: () => .8,
      verbs: [
        { id: "horse-buy", slot: "e", prio: 7, label: (s) => asIs((s.d.kind === "adopt" ? "Adopt " : "Buy ") + usd(s.e.ask)), onSelect: (s) => buy(s.d, s.key) },
        { id: "horse-look", slot: "e", prio: 5, label: "Look over", canShow: (s) => !!S.canLook(s.e.rec), onSelect: (s) => { const r = S.lookOver(s.e.rec); note(r ? cap(r.line) + "." : "You can see no more from here.", 3.2); } },
        { id: "horse-try", slot: "e", prio: 4, label: "Ride", canShow: (s) => s.d.kind === "sale", onSelect: (s) => tryOut(s.d, s.key) },
      ] });
    I.describe("horse-sale", (s) => { const T = lines(s.e, s.d); return { label: T[0], note: T[1] + ". " + T[2] + (T[3] ? " " + T[3] + "." : "") }; });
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
