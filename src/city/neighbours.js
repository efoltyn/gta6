/* ============================================================
   city/neighbours.js: THE PEOPLE IN THE FLATS, WHO STAY THE SAME AND REMEMBER.
   (Gang City, Frontier)

   A flat's tenant used to be somebody else each time you came up the stairs. Now a
   flat has one, with a name and a face: whoever is in 4B is in 4B tomorrow, and
   when he is dead his windows stay dark. Knock and he answers like a man who has
   met you before.

   WHAT HE THINKS OF YOU (-3 .. 3, saved with your home, only for those who have
   met you):
     a hello by day          a little better, once a day
     knuckles at three       a little worse, once a night
     you broke in            much worse
     you did not give him away to the men at your door    he owes you
     she stood at your door and you did not open          she knows

   WHAT THAT IS WORTH AT NIGHT, when somebody is at your own door
   (city/motelcaller.js, city/homedoor.js):
     somebody kicks at it    whoever lives beside you may shout that the police are
                             coming; the better he knows you the surer
     you are wanted          they ask in the corridor first. A good neighbour has
                             never heard of you; one you wronged gives your number

   AND WHO LIVES BESIDE YOU is somebody all year: a couple who fight some nights, a
   man people come looking for, or only somebody who wants to sleep. The first two
   are the people of a motel's thin wall (city/motelnight.js), always the same ones.

   API  CBZ.cityNeighbours
     who(bx, bz, U)     { name, gender, seed }: that flat's tenant
     trust(id) nudge(id, d) gone(id)
     beside(lot)        the unit next to your own flat, or null
     tenantAt(door)     the tenant behind this door who is home now (a body), or null
     knock(door)        you knock
     hears(lot)         does he shout; -> { name, ped } | null
     police(lot)        what your neighbours do to the odds that they come for you
     nature(lot)        "couple" | "bag" | ""  what lives beside you
     busy(id)           tonight that flat is city/motelnight.js's
     room(B, U, F, plan) city/fitout_plans.js has drawn that flat: its clear floor
     after(lot, kind, why, told)   how a night at your door ended
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate || !CBZ.game) return;
  const g = CBZ.game, hash = function (a, b, s) { return CBZ.hash01 ? CBZ.hash01(a, b, s) : 0.5; };
  const nightNo = function () { return CBZ.dayCount ? CBZ.dayCount() | 0 : 0; };
  const book = function () { return g.cityNeighbours || (g.cityNeighbours = {}); };
  const mem = function (id) { const B = book(); return B[id] || (B[id] = { t: 0 }); };
  const trust = function (id) { const m = book()[id]; return m ? m.t || 0 : 0; };
  function nudge(id, d) { if (!id) return 0; const m = mem(id); m.t = Math.max(-3, Math.min(3, Math.round(((m.t || 0) + d) * 100) / 100)); return m.t; }
  const gone = function (id) { const m = book()[id]; return !!(m && m.gone) || !!(CBZ.residents && CBZ.residents.lost(id)); };
  const MN = function () { return CBZ.cityMotelNight; };

  const names = Object.create(null);                         // unit -> who
  // (once: whoever goes through everybody in the country for the phone's list of names, city/folks.js, asks without having each of them kept)
  function who(bx, bz, U, once) {
    const id = U.id; let w = names[id]; if (w) return w;
    const gender = hash(bx + (U.n | 0) * 3.1, bz + (U.floor | 0) * 7.7, 0x3a1) < 0.5 ? "f" : "m", seed = "tenant:" + id;
    const R = CBZ.residents, her = U.her !== undefined ? U.her : R && R.people ? R.people(id) : null;      // (whose child: the town's own share of peoples)
    let nm = null; try { nm = CBZ.cityMintName && CBZ.seedStream ? CBZ.cityMintName(CBZ.seedStream(seed + ":name"), gender, her ? her.id : null, her ? her.n : 0) : null; } catch (e) { nm = null; }
    w = { name: nm, gender: gender, seed: seed }; if (!once) names[id] = w; return w;
  }

  /* ---- who lives beside you: the flat nearest to your own door on your storey that somebody has */
  const flats = new Map();                                   // lot -> { U, id, rec, M }
  function beside(lot) {
    const had = flats.get(lot); if (had) return had.U;
    const b = lot && lot.building, my = b && CBZ.cityHomeDoor ? CBZ.cityHomeDoor.unit(lot) : null, S = my && CBZ.fitoutSiteOf ? CBZ.fitoutSiteOf(b) : null, fl = S && S.floors ? S.floors[my.floor] : null, L = (fl && fl.info && fl.info.units) || [];
    let best = null, bd = 9; for (const U of L) {
      if (!U || U.id === my.id || U.home || U.hotel || !U.door) continue; const d = Math.hypot(U.door.x - my.door.x, U.door.z - my.door.z); if (d >= bd) continue;
      const T = CBZ.fitoutTenancy ? CBZ.fitoutTenancy(b.ox || 0, b.oz || 0, U) : null; if (T) { bd = d; best = U; }
    }
    if (best) flats.set(lot, { U: best, id: best.id, rec: null, M: null }); return best;
  }
  function nature(lot) {
    const U = beside(lot); if (!U || gone(U.id)) return ""; const t = U.plan && U.plan.tenant, m = book()[U.id];
    return (t === "family" || t === "messy") && !(m && m.left) ? "couple" : t === "dealer" ? "bag" : "";
  }
  // is it one of those nights
  function tonight(lot, n) { const k = nature(lot); return k && hash(lot.cx * 0.3 + n * 4.1, lot.cz * 0.3 - n * 2.9, 0x3a4) < (k === "couple" ? 0.34 : 0.3) ? k : null; }
  function busy(id) { if (!MN() || !MN().hours()) return false; let r = false; flats.forEach(function (f, lot) { if (f.id === id && tonight(lot, nightNo())) r = true; }); return r; }

  /* the fit-out has drawn the flat beside yours (city/fitout_plans.js): where one can stand in it. city/motelnight.js does the rest */
  function room(B, U, F, plan) {
    const lot = B.lot; if (!lot || !MN() || !CBZ.cityHomeDoor || !CBZ.cityHomeDoor.room(lot) || beside(lot) !== U || !plan.living) return false;
    const f = flats.get(lot), nx = -U.inX, nz = -U.inZ, o = F.P(0, 0), x = B.ox + o.x, z = B.oz + o.z, rm = function (p) { const dx = B.ox + p.x - x, dz = B.oz + p.z - z; return [dx * nz - dz * nx, dx * nx + dz * nz]; };
    const L = plan.living, ok = function (d, t, m) { const p = F.P(d, t); return B.clear(p.x, p.z, m); }, far = function (a, b) { return Math.hypot(a[0] - b[0], a[1] - b[1]); };
    const clear = function (a, b) { const n = Math.max(1, Math.ceil(far(a, b) / 0.2)); for (let i = 1; i < n; i++) if (!ok(a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, 0.22)) return false; return true; };
    const mouth = [Math.min(L.d1 - 0.3, L.d0 + 0.35), 0], cand = []; for (let d = L.d0 + 0.35; d <= L.d1 - 0.35; d += 0.3) for (let t = F.tLo + 0.4; t <= F.tHi - 0.4; t += 0.3) if (ok(d, t, 0.3) && clear(mouth, [d, t])) cand.push([d, t]);
    if (cand.length < 2) return false;
    const p0 = cand.reduce(function (a, b) { return far(b, mouth) > far(a, mouth) ? b : a; }), p1 = cand.reduce(function (a, b) { return Math.abs(far(b, p0) - 1.3) < Math.abs(far(a, p0) - 1.3) ? b : a; }), p2 = cand.reduce(function (a, b) { return Math.min(far(b, p0), far(b, p1)) > Math.min(far(a, p0), far(a, p1)) ? b : a; });
    const P = function (q) { return rm(F.P(q[0], q[1])); }, s0 = P(p0), s1 = P(p1), s2 = P(p2), door = CBZ.cityUnitDoors ? CBZ.cityUnitDoors.on(B.b, U.y != null ? U.y : B.y0, 1).filter(function (d) { return d.id === U.id; })[0] : null; if (!door) return false;
    f.rec = { flat: true, label: U.label, x: x, z: z, gy: door.floorY, nx: nx, nz: nz, door: door, site: lot, walk: { x: x + nx * 0.75, z: z + nz * 0.75 }, out: [[0, 0.75], [0.95, 0.85], [-0.95, 0.85]], sill: [0, -0.9], via: P(mouth), room: s1,
      spots: { couple: [[s0, s1], [s2, s1], [s0, s1]], bag: [[s0], [s2], [s1]], hiding: [[s0], [s1], [s0]] }, bag: s2, bagY: 0.16,
      inside: function (q) { const y = q.y || 0; return y > door.floorY - 0.8 && y < door.floorY + 2.8 && q.x > B.ox + U.x0 && q.x < B.ox + U.x1 && q.z > B.oz + U.z0 && q.z < B.oz + U.z1; } };
    door.motelRoom = f.rec; const b = B.b, k = B.k;
    f.M = MN().place(lot, { flat: true, any: true, lets: [], names: function () { return couple(f.id, B.ox, B.oz, U); }, kind: function (n) { return tonight(lot, n); }, get next() { return f.rec && (!CBZ.fitoutLiveOn || CBZ.fitoutLiveOn(b, k)) ? f.rec : null; } });
    return true;
  }
  // the two of them have one surname
  function couple(id, bx, bz, U) {
    const w = who(bx, bz, U); let other = null; try { other = w.name && CBZ.kinName && CBZ.seedStream ? CBZ.kinName(CBZ.seedStream("tenant:" + id + ":other"), w.gender !== "f", w.name) : null; } catch (e) { other = null; }
    return w.gender === "m" ? [w.name, other] : [other, w.name];
  }

  /* ---- a door in the corridor */
  function tenantAt(d) {
    if (!d || d.open || !CBZ.fitoutTenants) return null; const L = CBZ.fitoutTenants();
    for (let i = 0; i < L.length; i++) { const p = L[i], h = p && p._home; if (h && !h.house && !h.room && h.id === d.id && !p.dead && !p.rage && !p._ladder && p.state !== "flee" && p.state !== "fight") return p; }
    return null;
  }
  const yours = function (d) { return CBZ.cityHomeDoor ? CBZ.cityHomeDoor.storey(d) : null; };
  function knock(d) {
    const p = tenantAt(d); if (!p) return false;
    const h = CBZ.citySunHour ? CBZ.citySunHour() : 12, n = nightNo(), late = h >= 22 || h < 7, u = yours(d), t = trust(d.id), first = d._kn !== n + (late ? 0.5 : 0), K = MN() && MN().kit; d._kn = n + (late ? 0.5 : 0);
    if (CBZ.sfxAt) CBZ.sfxAt("hit", d.x, d.z, { volume: 0.35 });
    const m = u ? mem(d.id) : book()[d.id]; let say;
    if (m && m.owes && !late) { say = "You told them nothing. I heard. Here."; const w = m.owes; m.owes = 0; if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(w); if (CBZ.sfx) CBZ.sfx("coin"); }
    else if (t <= -1) say = late ? "Go away, or I call the police." : "I've got nothing to say to you.";
    else if (late) { say = first ? (t >= 1 ? "What's wrong? Is somebody after you?" : "Do you know what time it is?") : "I'm not opening this door."; if (first && u) nudge(d.id, t >= 1 ? -0.1 : -0.3); }
    else if (!u) say = first ? "Yes? Who is it?" : "I don't know you.";
    else if (!first) say = "Something else?";
    else { say = t >= 1 ? "Morning. All quiet on your side?" : m && m.met ? "Hello again." : "Hello. " + String(u.label || "").replace(/^Unit /, "") + ", isn't it? I'm " + String(p.name || "").split(" ")[0] + "."; if (h >= 12 && t >= 1) say = "Evening. All quiet on your side?"; m.met = 1; nudge(d.id, 0.5); }
    if (K) K.speak(p, say, true); return true;
  }

  /* ---- what they do for you, or to you, at night */
  function hears(lot) {
    const U = beside(lot); if (!U || gone(U.id)) return null; const T = CBZ.fitoutTenancy ? CBZ.fitoutTenancy(lot.building.ox || 0, lot.building.oz || 0, U) : null; if (!T || !T.in) return null;
    const t = trust(U.id); if (t < 0 || hash(lot.cx + nightNo() * 1.9, lot.cz, 0x3a7) > (t >= 1 ? 0.85 : 0.3)) return null;
    const p = CBZ.fitoutTenants ? CBZ.fitoutTenants().filter(function (q) { return q._home && q._home.id === U.id && !q.dead; })[0] : null; return { name: who(lot.building.ox || 0, lot.building.oz || 0, U).name, ped: p || null };
  }
  function police(lot) { const U = beside(lot), t = U && !gone(U.id) ? trust(U.id) : 0; return t <= -1 ? 0.25 : t >= 1 ? -0.15 : 0; }
  function after(lot, kind, why, told) {
    const U = beside(lot); if (!U) return;
    if (kind === "help") { if (why === "she got away" || why === "words at the door") { mem(U.id).left = 1; nudge(U.id, -2); } else if (why === "they went back") nudge(U.id, -0.6); }
    else if (kind === "askers") { if (why === "they believed you") { nudge(U.id, 2); mem(U.id).owes = 300; } else if (/^they have/.test(why)) mem(U.id).gone = nightNo() || 1; }
  }

  // who is dead stays so: the flat is empty from then on
  const watch = []; let t = 0; CBZ.onUpdate(41.95, function (dt) {
    if ((t += dt || 0) < 1) return; t = 0; if (g.mode !== "city") return;
    for (const p of watch) if (p.ped.dead && (!CBZ.residents || !CBZ.residents.byId(p.id) || CBZ.residents.lost(p.id))) mem(p.id).gone = nightNo() || 1;
    watch.length = 0;
    if (CBZ.fitoutTenants) for (const p of CBZ.fitoutTenants()) if (p._home && p._home.id && !p._home.house && !p._home.room) watch.push({ ped: p, id: p._home.id });
    flats.forEach(function (f, lot) { const R = MN() && MN()._rec.get(lot); if (R) for (const p of R.peds) watch.push({ ped: p, id: f.id }); });
  });
  CBZ.cityNeighbours = { who: who, trust: trust, nudge: nudge, gone: gone, beside: beside, tenantAt: tenantAt, knock: knock, hears: hears, police: police, nature: nature, busy: busy, room: room, after: after, reset: function () { flats.clear(); watch.length = 0; } };
})();
