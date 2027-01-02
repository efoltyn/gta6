/* ============================================================
   city/supper.js — SUPPER AT THE LANDLADY'S TABLE, SEVEN TO EIGHT. (the towns)

   A boarding house (city/lodging.js, city/innhour.js) has a room with a table
   opposite the hatch (city/house_plan.js), its window on the street, and it
   stood empty. At seven she calls. Four to six people come down, the same ones
   for some days, and there is a plate for whoever sits down with them: in the
   price for her guests, eight dollars for anybody else.

   WHAT THEY TALK ABOUT is what happened in and around THIS town, out of the
   same books the radio reads (city/nightradio.js): who did not come home, who
   was found, who lies in the hospital, whose delivery never came, whose shop
   was cleaned out. But the radio reads, and people talk. One was there and says
   what he saw. One knows better and is wrong. One says nothing.
   With nothing in the books they talk about the town (frontier/locals.js).

   WHEN IT WAS YOU you can see it before anybody says a word: the forks go
   down. If one of them was told what the man had on and you still have it on,
   he looks at you and at nobody else, says nothing, and after a while he gets
   up: "I'm not hungry." Between his chair and the door there is time for one
   word or for money. Then he is at the telephone.

   PUBLIC: CBZ.citySupper = { on(), here(), book(lot), who(lot), act(what), step(dt) }
   LOAD: after city/innhour.js, city/nightgoods.js.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !CBZ.onUpdate || !THREE) return;
  const g = CBZ.game || (CBZ.game = {}), CFG = CBZ.CONFIG || (CBZ.CONFIG = {});
  const LAID = 18.8, FROM = 19, TILL = 20.1, GONE = 21.4, NEAR = 45, TOWN = 420, PRICE = 8, HUSH = 100;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }, hash = function (a, b, c) { return CBZ.hash01 ? CBZ.hash01(a, b, c) : 0.5; }, hyp = function (a, b) { return Math.hypot(a.x - b.x, a.z - b.z); };
  const hour = function () { return CBZ.citySunHour ? CBZ.citySunHour() : 12; }, night = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; }, MM = function () { return CBZ.cityMissed; }, F = function () { return CBZ.frontier; };
  const on = function () { const h = hour(); return CFG.SUPPER !== false && h >= FROM && h < TILL; }, first = function (n) { return String(n || "").split(" ")[0]; }, PA = function () { return (CBZ.city && CBZ.city.playerActor) || CBZ.player; };
  const He = function (c) { return c.g === "f" ? "She" : "He"; }, his = function (c) { return c.g === "f" ? "Her" : "His"; }, nice = function (s) { return String(s || "").toLowerCase().replace(/(^|[\s&-])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); }); };

  /* ---- the hands: the spoon goes down, comes up, and down */
  const damp = function (a, b, r, dt) { return a + (b - a) * (1 - Math.exp(-r * dt)); };
  if (CBZ.charPoses && !CBZ.charPoses.supper) CBZ.charPoses.supper = function (ch, dt) {
    const t = (ch._sup = (ch._sup == null ? 0 : ch._sup) + dt) % 5.2, up = t < 0.9 ? 0 : t < 1.6 ? (t - 0.9) / 0.7 : t < 2.3 ? 1 : t < 3 ? (3 - t) / 0.7 : 0, k = up * up * (3 - 2 * up), p = ch.parts || {}, J = ch.low || {}, r = 9;
    if (p.ra) { p.ra.rotation.x = damp(p.ra.rotation.x, -0.66 - 0.42 * k, r, dt); p.ra.rotation.z = damp(p.ra.rotation.z, 0.02 + 0.16 * k, r, dt); } if (J.ra) J.ra.rotation.x = damp(J.ra.rotation.x, -0.92 - 1.05 * k, r, dt);
    if (p.la) { p.la.rotation.x = damp(p.la.rotation.x, -0.72, r, dt); p.la.rotation.z = damp(p.la.rotation.z, 0.06, r, dt); } if (J.la) J.la.rotation.x = damp(J.la.rotation.x, -0.88, r, dt);
    if (ch.neck) ch.neck.rotation.x = damp(ch.neck.rotation.x, 0.24 - 0.12 * k, r, dt);
  };

  /* ---- what they know: the books, as far as this town goes. [{ k, me, c, says: { saw, better, plain } }], the heaviest first */
  function town(lot) { const f = F(); return f && f.townHere ? safe(function () { return f.townHere(lot.cx, lot.cz); }, -1) : -1; }
  function book(lot) {
    const out = [], M = MM(), at = { x: lot.cx, z: lot.cz }, near = function (c) { return hyp(c, at) < TOWN; }, n = night(), dressed = function (c) { return wears(c); };
    for (const c of M && M._all ? safe(M._all, []) : []) {
      if (!near(c) || c.lives || c.st === "closed") continue; const lost = c.st === "open" && !c.found && !c.knows && !c.masked, d = n - c.day; if (d > 3) continue;
      const how = { shot: "Shot", "ran down": "Run over", stabbed: "Stabbed", beat: "Beaten to death", killed: "Killed" }[c.how] || "Killed", when = d < 1 ? "today" : d < 2 ? "last night" : "the other day";
      out.push({ k: c.id, me: !!c.me, c: c, w: lost ? 3 : 4, hot: dressed(c) && (c.saw | 0) > 0, says: {
        plain: lost ? [c.n + " did not come home."].concat(c.went >= 0 ? [his(c) + " " + c.rel.k + " was asking at every door."] : []) : ["They found " + c.n + ". " + how + ", " + when + "."],
        saw: !(c.saw | 0) ? null : c.mask ? ["I was across the road. He had a mask on."] : c.me ? ["I was across the road. A man in " + (c.wore || "dark clothes") + "."] : c.by === "police" ? ["It was the police. I was standing there."] : c.by ? ["It was one of the " + c.by.replace(/^the /i, "") + ". You did not hear that here."] : null,
        better: lost ? [He(c) + " has gone to the coast. They all do."] : ["There were two of them. There are always two."] } });
    }
    for (const c of CBZ.cityHospital && CBZ.cityHospital.list ? safe(CBZ.cityHospital.list, []) : []) { if (!near(c)) continue; out.push({ k: "h" + c.id, me: !!c.me, c: c, w: 2, hot: dressed(c), says: { plain: [first(c.n) + " is in the hospital. " + (c.st === "in" ? He(c) + " has not opened " + his(c).toLowerCase() + " eyes." : c.st === "awake" ? He(c) + " is awake." : He(c) + " has talked.")], saw: null, better: ["He'll walk again. My brother did."] } }); }
    const f = F(), NG = CBZ.nightGoods, D = f && (f.data || f.mem0) || {}, B = NG && NG.short ? safe(NG.short, {}) : {}, T = f && f.towns && f.towns[town(lot)], shops = T && T.shops ? T.shops.map(function (l) { return l.building && l.building.name; }) : [];
    for (const s in B) if (shops.indexOf(s) >= 0) { const w = Object.keys(B[s])[0]; if (!w) continue; const mine = !!(D.lifted && D.lifted[s + "|" + w] >= n - 1); out.push({ k: "g" + s, me: mine, w: 1.5, hot: false, says: { plain: ["No " + w.toLowerCase() + " at " + nice(s) + ". It never came off the van."], saw: null, better: ["He forgot to order it. He always does."] } }); }
    const bad = f && f.badName ? safe(function () { return f.badName(town(lot)); }, null) : null; if (bad) out.push({ k: "b" + bad, me: true, w: 2.5, hot: false, says: { plain: ["Somebody cleaned out " + bad + "."], saw: null, better: ["Boys. It's always boys."] } });
    return out.sort(function (a, b) { return b.w - a.w; });
  }
  const PLAIN = { "ordinary clothes": 1 };
  function wears(c) { const o = g.cityWornOutfit, M = MM(); return !!(c.me && c.look && !c.mask && !g.cityMasked && o && o.id === c.look && !PLAIN[M && M.wore ? M.wore(o) : ""]); }

  /* ---- who sits there: the same people for three or four days */
  function who(lot) {
    const a = Math.round(lot.cx), b = Math.round(lot.cz), n = 4 + Math.floor(hash(a + night(), b, 0x8a1) * 2.99), out = [];
    for (let i = 0; i < n; i++) { const stay = Math.floor((night() + i * 1.7) / (3 + i % 2)), r = CBZ.seedStream ? CBZ.seedStream("supper:" + a + ":" + b + ":" + i + ":" + stay) : Math.random, gd = hash(a + stay * 3.1, b + i * 7.7, 0x8a2) < 0.35 ? "f" : "m"; out.push({ g: gd, n: CBZ.cityMintName ? CBZ.cityMintName(r, gd) : "Tom Reyes", s: "supper:" + a + ":" + b + ":" + i + ":" + stay, old: hash(b + stay, a + i, 0x8a3) }); }
    return out;
  }

  /* ---- the room: the table's chairs, and the way in */
  let R = null, S = null;
  function room(lot) {
    const b = lot.building, plan = b._house; if (R && R.lot === lot && R.plan === plan) return R; const r = plan && plan.floors[0].rooms.filter(function (q) { return q.type === "mess"; })[0]; if (!r || !r.doors[0]) return null;
    const a = +b.frameYaw || 0, c = Math.cos(a), s = Math.sin(a), ox = b.ox || 0, oz = b.oz || 0, G = plan.F, W = function (d, t) { const p = G.P(d, t); return { x: ox + p.x * c + p.z * s, z: oz - p.x * s + p.z * c }; }, sd = r.sd || 1, ts = sd > 0 ? r.t0 : r.t1, dr = r.doors[0], y = plan.tops[0] + ((b.group && b.group.position && b.group.position.y) || 0);
    const inn = function (q, pad) { const dx = q.x - ox, dz = q.z - oz, lx = dx * c - dz * s, lz = dx * s + dz * c, d = G.dOf(lx, lz), t = G.tOf(lx, lz); return d > r.d0 - pad && d < r.d1 + pad && t > r.t0 - pad && t < r.t1 + pad && Math.abs((q.y == null ? y : q.y) - y) < 1.6; };
    const seats = (CBZ.propSeats || []).filter(function (q) { return q && inn(q, 0); }); if (seats.length < 4) return null; let mx = 0, mz = 0; for (const q of seats) { mx += q.x / seats.length; mz += q.z / seats.length; }
    return (R = { lot: lot, plan: plan, y: y, seats: seats, mid: { x: mx, z: mz }, has: inn, door: W(dr.a, ts + sd * 0.1), inside: W(dr.a, ts + sd * 0.8), hall: W(dr.a, ts - sd * 0.8), far: W(Math.min(plan.F.D - 1, dr.a + 7), ts - sd * 0.8) });
  }
  const unseen = function (q) { return !CBZ.leave || !CBZ.leave.unseen || CBZ.leave.unseen(q); };

  /* ---- the plates */
  let PM = null; function plate(s) {
    PM = PM || { p: new THREE.MeshLambertMaterial({ color: 0xe9e4d8 }), f: new THREE.MeshLambertMaterial({ color: 0x8a5a34 }), g: new THREE.MeshLambertMaterial({ color: 0x9fb8bd }), pg: new THREE.CylinderGeometry(0.115, 0.085, 0.016, 18), fg: new THREE.SphereGeometry(0.075, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2), gg: new THREE.CylinderGeometry(0.03, 0.026, 0.1, 10) };
    const G = new THREE.Group(), a = Math.atan2(R.mid.x - s.x, R.mid.z - s.z), f = s.face != null && Math.cos(s.face - a) > 0.2 ? s.face : a, x = s.x + Math.sin(f) * 0.58, z = s.z + Math.cos(f) * 0.58, p = new THREE.Mesh(PM.pg, PM.p), e = new THREE.Mesh(PM.fg, PM.f), w = new THREE.Mesh(PM.gg, PM.g);
    p.position.y = 0.008; e.position.y = 0.014; e.scale.set(1, 0.42, 1); w.position.set(Math.cos(f) * 0.17, 0.05, -Math.sin(f) * 0.17); G.add(p, e, w); G.position.set(x, R.y + 0.742, z); G.userData.food = e; const A = CBZ.city && CBZ.city.arena; if (A && A.root) A.root.add(G); return G;
  }

  // the table is laid, a plate to every chair, where nobody looks at it, and cleared the same way
  function lay(s) { const T = S, go = function () { if (S === T && !T.laid.get(s)) T.laid.set(s, plate(s)); }; if (CBZ.unseen) CBZ.unseen({ x: s.x, y: R.y + 0.7, z: s.z, r: 0.8, h: 0.3 }, go); else go(); }
  function lift(G, now) { const off = function () { if (G.parent) G.parent.remove(G); }; if (now || !CBZ.unseen) off(); else CBZ.unseen(G, off); }

  /* ---- they come down */
  function open(lot) {
    const r = room(lot); if (!r) return; const L = who(lot); S = { lot: lot, n: night(), at: [], cook: false, acts: null, act: null, i: 0, t: 0, eaten: new Set(), you: null, quiet: 0, log: [], laid: new Map() }; r.seats.forEach(lay);
    const free = r.seats.filter(function (q) { return !q.occupant; }); for (let i = 0; i < L.length && i < free.length - 1; i++) S.at.push({ who: L[i], seat: free[(i * 2 + (i >= Math.ceil(free.length / 2) ? 1 : 0)) % free.length], p: null, st: "wait" });
    const seen = new Set(); for (const q of S.at) { if (seen.has(q.seat)) q.seat = free.filter(function (x) { return !seen.has(x); })[0]; seen.add(q.seat); }
  }
  function come(q) {
    const r = R, sit = unseen({ x: q.seat.x, y: r.y, z: q.seat.z }), from = sit ? q.seat : [r.far, r.hall].filter(function (p) { return unseen({ x: p.x, y: r.y, z: p.z }); })[0]; if (!from || !CBZ.cityPostNpc) return;
    const p = safe(function () { return CBZ.cityPostNpc(from.x, from.z, { src: "supper", job: "guest", archetype: "resident", kind: "civilian", gender: q.who.g, name: q.who.n, floorY: r.y, aggr: 0.2 + q.who.old * 0.3, wealth: 0.3, rng: CBZ.seedStream ? CBZ.seedStream(q.who.s) : undefined, age: q.who.old > 0.6 ? 55 + Math.round(q.who.old * 20) : undefined }); }, null); if (!p) return;
    p._allowForcedReveal = true; p.controlled = true; p.path = null; p._supper = q; q.p = p; if (sit) seated(q); else { q.st = "walk"; q.way = [r.hall, r.inside, { x: (q.seat.x * 2 + r.inside.x) / 3, z: (q.seat.z * 2 + r.inside.z) / 3 }]; q.t = 0; }
  }
  function seated(q) { q.st = safe(function () { return CBZ.propSit && CBZ.propSit(q.p, q.seat, { instant: q.st !== "walk" }); }, false) ? "sit" : "stand"; q.p.controlled = true; if (q.p.char) { q.p.char._sup = hash(q.seat.x, q.seat.z, 0x8a4) * 5; } }
  const eats = function (q, yes) { const ch = q.p && q.p.char; if (ch) ch.sitPose = yes && q.st === "sit" && !S.eaten.has(q) ? "supper" : null; };
  function walk(q, dt) {
    const p = q.p, to = q.way[0]; q.t += dt; if (hyp(p.pos, to) < 0.35 || q.t > 9) { q.way.shift(); q.t = 0; if (!q.way.length) { if (q.st === "walk") seated(q); else q.st = "out"; } return; }
    p.controlled = true; p.path = null; p.state = "walk"; p.moveOrder = { x: to.x, z: to.z, speed: 1.25, stop: 0.2, leg: true, t: CBZ.now || 1 };
  }
  function gone(q) { const p = q.p; q.p = null; if (!p || p.dead) return; if (p.char) p.char.sitPose = null; p._supper = null; p.controlled = false; if (p._propSeat && CBZ.propStand) safe(function () { CBZ.propStand(p); }, 0); if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }, 0); }
  function clear() { if (!S) return; for (const q of S.at) gone(q); for (const G of S.laid.values()) lift(G, S.lot.demolished || g.mode !== "city"); S = null; }

  /* ---- what is said, and by whom */
  const say = function (p, line, secs) { if (!p || p.dead) return; S.log.push(first(p.name) + ": " + line); safe(function () { return CBZ.speech.say(p, line, { secs: secs || Math.max(2.4, line.length * 0.06), ear: 11, force: S.sat }); }, 0); };
  function talk() {
    const L = S.at.filter(function (q) { return q.st === "sit"; }); if (L.length < 2) return null; const h = function (k) { return Math.floor(hash(S.lot.cx + night() * 3.3, S.lot.cz + k, 0x8a5) * 97); }, A = [], pick = function (k) { return L[(h(1) + k) % L.length]; };
    const B = book(S.lot).slice(0, 3); let k = 0;
    for (const e of B) {
      const a = pick(k), b = pick(k + 1), c = pick(k + 2); k += 2; const lines = []; for (const t of e.says.plain) lines.push([a, t]); if (e.says.better) lines.push([b, e.says.better[0]]); if (e.says.saw && c !== a && c !== b) lines.push([c, e.says.saw[0]]);
      A.push({ e: e, hush: e.me, lines: lines, eye: e.me && e.hot ? L.filter(function (q) { return q !== a && q !== b && q !== c; })[0] || c : null });
    }
    const f = F(), T = f && f.localTalk && f.localTalk[town(S.lot)] || []; for (let i = 0; i < 2 && T.length; i++) A.push({ e: null, lines: [[pick(k++), T[(night() + i) % T.length]]] });
    if (!A.length) A.push({ e: null, lines: [[pick(0), "Quiet day."], [pick(1), "Good."]] });
    // the one who knows the coat says none of it
    for (const x of A) if (x.eye) for (const y of A) y.lines = y.lines.filter(function (l) { return l[0] !== x.eye; });
    return A.filter(function (x) { return x.lines.length || x.eye; });
  }
  function table(dt) {
    const L = S.at.filter(function (q) { return q.st === "sit" && q.p && !q.p.dead; }); if (!S.sat && !(R.has(CBZ.player.pos, 1.2))) { for (const q of L) eats(q, true); return; }           // (they talk when there is somebody to hear it)
    if (!S.acts) { S.acts = talk(); if (!S.acts) return; S.i = 0; S.t = -2.5; S.j = 0; }
    S.t += dt; const A = S.acts[S.i], quiet = !!(A && A.hush && S.t < 3 + A.lines.length * 3.6 && S.t > -0.2) || S.up; for (const q of L) eats(q, !quiet);
    if (!A || S.up) return;
    // the forks go down first, and one of them looks at you
    if (A.hush && S.t > 0 && S.t < HUSH) for (const q of L) if (q.p.char && CBZ.faceMood) { if (q === A.eye) { q.p.mem = PA(); CBZ.faceMood(q.p.char, "fear", 1, 600); } else if (S.t < 2.6 && !A.eye) CBZ.faceMood(q.p.char, "n", 1, 300); }
    const at = A.hush ? 2.8 : 0; if (S.t >= at + S.j * 3.6 && S.j < A.lines.length) { const l = A.lines[S.j++]; say(l[0].p, l[1]); return; }
    if (S.j >= A.lines.length && S.t > at + A.lines.length * 3.6 + (A.eye ? 1.5 : 2.5)) { if (A.eye && A.eye.st === "sit" && !A.eye.word) { rise(A.eye, A.e); return; } S.i++; S.t = -1.5 - 3 * hash(S.i, night(), 0x8a6); S.j = 0; if (S.i >= S.acts.length) S.acts = []; }
  }

  /* ---- he gets up: he knows the coat */
  function rise(q, e) { S.up = { q: q, e: e, t: 0, ph: "up" }; eats(q, false); say(q.p, "I'm not hungry.", 2.6); }
  function up(dt) {
    const U = S.up, q = U.q, p = q.p; U.t += dt; if (!p || p.dead || p.ko > 0) { S.up = null; return; } if (p.char && CBZ.faceMood) CBZ.faceMood(p.char, "fear", 1, 500);
    if (U.ph === "up" && U.t > 3.2) { U.ph = "go"; q.st = "leave"; q.way = [R.inside, R.hall, R.far]; q.t = 0; p.char.sitPose = null; if (CBZ.propStand) safe(function () { CBZ.propStand(p); }, 0); p.controlled = true; return; }
    if (U.ph === "sits") { S.up = null; S.i++; S.t = -2; S.j = 0; return; }
    if (U.ph === "go" && q.st === "out") { U.ph = "rings"; U.t = 0; }
    if (U.ph === "rings" && U.t > 9) { U.ph = "done"; S.up = null; S.i++; S.t = -1; S.j = 0; const M = MM(), c = U.e.c; if (M) { if (M.told && c.st === "open") safe(function () { M.told(c); }, 0); if (M.accuse) M.accuse(M.charge ? M.charge(c) : "murder", { x: R.lot.building.door.x, z: R.lot.building.door.z }); if (M.cleared) safe(function () { M.cleared(c); }, 0); } if (p && unseen(p.pos)) gone(q); }
  }
  // one word or money, while he is between his chair and the door
  function act(what) {
    const U = S && S.up; if (!U || U.ph !== "up" && U.ph !== "go") return false; const q = U.q, p = q.p, r = hash(q.seat.x + night(), q.seat.z, 0x8a7), gun = !!(CBZ.cityHasGun && CBZ.cityHasGun()); let ok = false;
    if (what === "money") { const C = CBZ.city; if (!C || !C.spend || !C.spend(HUSH)) return false; p.cash = (p.cash | 0) + HUSH; ok = r < 0.75; say(p, ok ? "I never saw you. The meat is good tonight." : "Keep it. I knew him."); } else { ok = r < (gun ? 0.8 : 0.5); say(p, ok ? "I didn't say anything. I'm sitting down." : "No. Not at this table."); }
    q.word = true; if (ok) { U.ph = "sits"; if (q.st === "leave") { q.st = "walk"; q.way = [R.inside, { x: (q.seat.x * 2 + R.inside.x) / 3, z: (q.seat.z * 2 + R.inside.z) / 3 }]; q.t = 0; } } else if (U.ph === "up") U.t = 9; return true;
  }
  (CBZ.dockWords = CBZ.dockWords || []).push(function () { const U = S && S.up; if (!U || U.q.word || U.ph !== "up" && U.ph !== "go" || !R.has(CBZ.player.pos, 3)) return null; const L = [{ id: "supper-sit", label: "Sit down", fn: function () { act("word"); } }]; if ((g.cash | 0) >= HUSH) L.push({ id: "supper-money", label: "Give $" + HUSH, fn: function () { act("money"); } }); return { name: first(U.q.p.name), set: L }; });

  // a chair nobody has and nobody is on his way to: by the thumb as well (on a phone it was a tap on the chair, and the bar offered to tackle whoever sat beside it)
  function chair() {
    const P = CBZ.player; if (!S || !R || !P || !P.pos || P.dead || P._propSeat || P._propBed || !R.has(P.pos, 0.4) || CBZ.propArcActive && CBZ.propArcActive(P)) return null; let best = null, bd = 1.5;
    for (const q of R.seats) { if (q.occupant || S.at.some(function (w) { return w.seat === q && /^(wait|walk|sit)$/.test(w.st); })) continue; const d = hyp(q, P.pos); if (d < bd) { bd = d; best = q; } } return best;
  }
  CBZ.dockWords.push(function () { const q = chair(); return q ? { name: S.lot.building.vendor && S.lot.building.vendor.name || "", set: [{ id: "supper-chair", label: "Sit down", fn: function () { if (CBZ.propSit) CBZ.propSit(CBZ.player, q); } }] } : null; });

  /* ---- your own plate */
  function yours(dt) {
    const P = CBZ.player, s = P._propSeat, at = s && R.seats.indexOf(s) >= 0; S.sat = !!at; if (!at) { if (S.you && !S.you.full) S.you.t = 0; return; } if (!S.you) S.you = { t: 0, plate: null, asked: false };
    const Y = S.you, v = S.lot.building.vendor; Y.t += dt; if (Y.no || Y.full) return; if (Y.t < 1.6) return;
    if (!Y.plate) {
      const L = CBZ.cityLodgingRental ? safe(CBZ.cityLodgingRental, null) : null, hers = !!(L && L.lot === S.lot); if (!hers) { const C = CBZ.city; if (!C || !C.spend || !C.spend(PRICE)) { Y.no = true; say(v, "No money, no plate."); return; } if (v) v.cash = (v.cash | 0) + PRICE; say(v, "That's eight, for who doesn't sleep here."); } Y.plate = S.laid.get(s); if (!Y.plate) S.laid.set(s, Y.plate = plate(s)); return;
    }
    if (Y.t > 3.4) { Y.full = true; const E = CBZ.cityEcon; if (E && E.add && CBZ.cityEat) { E.add("Supper", 1); if (!CBZ.cityEat("Supper")) E.take("Supper", 1); } if (Y.plate.userData.food) Y.plate.userData.food.scale.multiplyScalar(0.55); }
  }

  let acc = 0;
  function step(dt) {
    if ((acc += dt || 0) < 0.1) return; const d = acc; acc = 0; if (g.mode !== "city") { if (S) clear(); return; } const h = hour(), I = CBZ.cityInn, at = I && I.at ? I.at() : null, P = CBZ.player && CBZ.player.pos; if (!P) return;
    if (S && (S.lot.demolished || S.n !== night() || hyp({ x: S.lot.cx, z: S.lot.cz }, P) > NEAR * 2 || h < LAID - 0.1 || h > GONE + 1)) { clear(); R = null; }
    if (!S) { if (at && CFG.SUPPER !== false && h >= LAID && h < TILL && !(CBZ.game.state && CBZ.game.state !== "playing")) open(at.lot); if (!S) return; }
    if (!R) return; if (h >= FROM && !S.cook) { S.cook = true; const b = S.lot.building, v = b.vendor, inHouse = Math.abs(P.x - b.ox) < b.w / 2 + 1 && Math.abs(P.z - b.oz) < b.d / 2 + 1; if (v && !v.dead && inHouse) say(v, "Supper! Sit where there's a chair."); }
    const over = h >= TILL; if (over && S.up == null && !S.bye) { S.bye = true; for (const q of S.at) eats(q, false); }
    for (const q of S.at) {
      if (!q.p) { if (!over && q.st === "wait") come(q); continue; } if (q.p.dead || q.p.ko > 0 || q.p.rage) { q.st = "lost"; continue; }
      if (q.st === "walk" || q.st === "leave") walk(q, d); if (over && q.st === "sit" && h > TILL + 0.1 + 0.12 * hash(q.seat.x, q.seat.z, 0x8a8)) { q.st = "leave"; q.way = [R.inside, R.hall, R.far]; q.t = 0; if (CBZ.propStand) safe(function () { CBZ.propStand(q.p); }, 0); q.p.controlled = true; }
      if ((q.st === "out" || over && h > GONE) && !(S.up && S.up.q === q) && unseen(q.p.pos)) gone(q);
    }
    yours(d); if (S.up) up(d); if (!over) table(d);
  }
  CBZ.onUpdate(41.99, step);
  CBZ.citySupper = { on: on, here: function () { return S; }, room: function () { return R; }, book: book, who: who, act: act, step: step, clear: clear };
})();
