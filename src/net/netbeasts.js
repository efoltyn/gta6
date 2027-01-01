/* ============================================================
   net/netbeasts.js: THE ANIMALS, the same for everybody.

   Every machine stocks its country from the same seed, so an elk has the same
   name everywhere (city/wildlife.js keyOf). What it does after that it does by
   chance, and each machine had a herd of its own: one player shot a stag that
   stood alive in front of the other, and rode a horse that the other could not
   see (he saw him sitting in the air).

     beasts   where they are, six times a second: {k, x, z, heading, what it is
              doing, how fast, whose, a blow}. Who stands nearest to an animal has
              it; the others' copies go where he says. So a wolf that comes for me
              is moved by my machine, and my friend sees it come. An animal that a
              player has tamed is his, wherever it stands. Whom nobody sees is not
              spoken of.
     beast    what happens to one, said once: d a wound, x it is dead (and l, all
              that are, for who comes later), s it is skinned, g it is taken away
              (into a stable), q who is that?, b its body (a player's own horse,
              one born here)
     mount    who sits on which, and whether he is getting down
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, net = CBZ && CBZ.net; if (!net) return;
  const g = CBZ.game, FAR = 240 * 240, NEAR = 260 * 260, DOES = ["wander", "graze", "idle", "flee", "charge", "stalk"];
  const live = function () { return net.active && g.mode === "city"; };
  const all = function () { return CBZ.cityWildlife || []; };
  const named = function (k) { return CBZ.wildlifeByKey ? CBZ.wildlifeByKey.get(k) : null; };
  const actor = function (id) { return CBZ.netRemoteActor ? CBZ.netRemoteActor(id) : null; };
  const d2 = function (p, q) { const x = p.x - q.x, z = p.z - q.z; return x * x + z * z; };
  const seen = function (a) { const p = a.group.position; return !CBZ.cardUp && a.group.visible !== false && (!CBZ.sightCanSee || CBZ.sightCanSee(p.x, p.y + 1, p.z, 2)); };
  const r2 = function (v) { return Math.round((+v || 0) * 100) / 100; };
  let hearing = 0;                         // (inside somebody else's word: nothing of it is said again)

  // ---- who has it ----------------------------------------------------------------
  const others = [];                       // the other players who are out in the town
  const own = function (a) { return !!(a.tamed || a.ridden) && !(a._led && (a._led.own || a._led.rider)); };
  function mine(a) {
    if (own(a)) return true;
    if (a._led) return false;
    // (whoever has it keeps it until the other, nearer by far, has said that he has it now: else nobody would for a while)
    const m = CBZ.player ? d2(CBZ.player.pos, a.pos) : Infinity, k = a._said && performance.now() - a._said.t < 1500 ? 0.5 : 1; let near = m < FAR;
    for (const R of others) { const d = d2(R.at, a.pos); if (d < FAR) { if (d < m * k) return false; near = true; } }
    return near || net.isHost();           // (where nobody is, the host's word holds)
  }
  const byMe = function (w) { const b = w && w.by; return !b || b === CBZ.player || CBZ.city && b === CBZ.city.playerActor || b.animal && own(b); };
  const him = function (id) { const R = actor(id); return { name: R && R.name || "", pos: R && R.at || null }; };      // (who did it: not "the player", which is me here)

  // ---- what happens to one ---------------------------------------------------------
  const dead = new Map();                  // name -> 1 dead, 2 skinned: who is no more in this town
  const bury = function (k, v) { dead.set(k, v); if (dead.size > 3000) dead.delete(dead.keys().next().value); };
  CBZ.beastGone = function (k) { return dead.has(k); };
  CBZ.beastTown = function () { if (!net.guest || !net.guest()) dead.clear(); };      // (another world is stocked)
  CBZ.beastMine = function (a, w) { return hearing > 0 || !live() || !others.length || a.key == null || byMe(w) || mine(a); };
  const say = function (m) { if (live() && net.players.size && !hearing) net.sendEv(Object.assign({ t: "ev", e: "beast" }, m)); };
  CBZ.beastHit = function (a, dmg, hit) { if (a.key != null && others.length) { const p = hit && hit.point; say({ k: a.key, d: Math.round(dmg), p: p ? [r2(p.x), r2(p.y), r2(p.z)] : undefined }); } };
  CBZ.beastDown = function (a, hit, w) {
    if (a.key == null) return;
    if (a.roster || !a.species.aquatic) bury(a.key, 1); const p = a.group.position, d = hit && hit.dir;      // (the fish round each diver are his own: city/sea_life.js)
    say({ k: a.key, x: 1, p: [r2(p.x), r2(p.z), r2(a.heading)], v: d ? [r2(d.x), r2(d.y), r2(d.z)] : undefined, w: w && w.cause || undefined });
  };
  CBZ.beastSkinned = function (a) { if (a.key != null) { if (dead.has(a.key)) bury(a.key, 2); say({ k: a.key, s: 1 }); } };

  CBZ.beastAway = function (a) { if (a.key != null && !a.dead && !a._quit && !dead.has(a.key) && !(a.species && a.species.aquatic)) say({ k: a.key, g: 1 }); };      // (its owner has put it away: it did not die)

  const V = function (p) { return Array.isArray(p) && p.length === 3 && p.every(Number.isFinite) ? { x: p[0], y: p[1], z: p[2] } : null; };
  const near = function (a) { return !!CBZ.player && d2(CBZ.player.pos, a.pos) < NEAR; };
  const drop = function (a) { a.tamed = a.ridden = false; hearing++; try { return !!CBZ.cityWildlifeFree && CBZ.cityWildlifeFree(a); } finally { hearing--; } };      // (mine only: nobody is told)
  // it died with somebody else: here it falls, or if I am not there it is simply no more
  function dies(a, m) {
    const L = a._led; if (L && L.rider) off(L.rider); a._led = null;
    if (!near(a) && drop(a)) return;
    const p = V(m.p); if (p && (L || !seen(a)) && Math.hypot(p.x - a.pos.x, p.y - a.pos.z) < 30) CBZ.wildlifePut(a, p.x, p.y, p.z);      // (said as x, z and heading)
    const c = a.group.position; hearing++;
    try { CBZ.wildlifeDie(a, { point: { x: c.x, y: c.y + 0.6, z: c.z }, dir: V(m.v) }, { by: him(m.id), cause: typeof m.w === "string" ? m.w.slice(0, 40) : "hunted" }); } finally { hearing--; }
  }
  function wounded(a, m) {
    const d = Math.min(5000, m.d), by = him(m.id);
    if (!near(a)) { a.hp = Math.max(1, a.hp - d); return; }
    a.hp = Math.max(a.hp, d + 1); hearing++;          // (whether it dies of it he says himself)
    try { CBZ.cityWildlifeHit(a, { point: V(m.p), from: by.pos, head: false }, { damage: d, by: by }); } finally { hearing--; }
  }
  const asked = new Map();
  function ask(id, k) { const now = performance.now(); if (now - asked.get(k) < 3000) return; if (asked.size > 200) asked.clear(); asked.set(k, now); say({ to: id, k: k, q: 1 }); }
  // a body of somebody else's: his own horse, one that was born with him
  function make(m) {
    const b = m.b; if (named(m.k) || dead.has(m.k) || !Array.isArray(b) || !(CBZ.WILDLIFE_SPECIES || {})[b[0]] || ![b[1], b[2], b[3], b[4]].every(Number.isFinite) || !CBZ.cityWildlifeSpawnAt) return;
    const a = CBZ.cityWildlifeSpawnAt(b[0], b[1], b[2], b[6] && typeof b[6] === "object" ? { horse: b[6] } : undefined); if (!a) return;
    CBZ.wildlifeName(a, m.k); a._made = m.id; a._sizeMul = Math.max(0.2, Math.min(4, b[4])); if (Number.isFinite(b[5]) && b[5] < 1) a.grow = Math.max(0, b[5]);
    CBZ.wildlifeApplyScale(a, a.grow); CBZ.wildlifePut(a, b[1], b[2], b[3]);
  }
  net.onEv("beast", function (m) {
    if (Array.isArray(m.l)) { if (m.id === net.hostId) for (const k of m.l) if (Number.isFinite(k)) bury(Math.abs(k), k < 0 ? 2 : 1); return; }
    if (!Number.isFinite(m.k)) return;
    const a = live() ? named(m.k) : null;
    if (m.x) { bury(m.k, 1); if (a && !a.dead) dies(a, m); }
    else if (m.s) { bury(m.k, 2); if (a && a.dead && a.skinnable) { a.skinnable = false; a.skinned = true; a.skinT = Math.min(a.skinT, 14); } }
    else if (m.g) { if (a && !a.dead && !own(a)) a._quit = true; }              // (it goes when nobody here looks at it)
    else if (m.d > 0) { if (a && !a.dead) wounded(a, m); }
    else if (m.q) {
      if (a && !a.dead) { const p = a.group.position; say({ to: m.id, k: m.k, b: [a.species.id, r2(p.x), r2(p.z), r2(a.heading), a._sizeMul * (a._growMul || 1), a.grow == null ? 1 : r2(a.grow), a._horse || 0] }); }
      else if (dead.has(m.k)) say({ to: m.id, k: m.k, x: 1 });
    } else if (m.b) make(m);
  });
  net.on("welcome", function () { if (!net.isHost()) dead.clear(); });
  net.on("join", function (m) { if (net.isHost() && dead.size) net.sendEv({ t: "ev", e: "beast", to: m.id, l: [...dead].map(function (q) { return q[1] === 2 ? -q[0] : q[0]; }) }); });

  // ---- where they go -----------------------------------------------------------------
  function lead(a, id, his) {
    let L = a._led;
    if (!L) { if (CBZ.wildlifeCalm) CBZ.wildlifeCalm(a); L = a._led = { id: 0, way: null, t: 0, own: false, s: "wander", lies: 0, hit: -1, style: null, rider: null }; }
    if (L.id !== id) { L.id = id; L.way = net.track("body"); }
    L.own = his; a._hush = 0; return L;
  }
  const heard = new Map();                 // who -> the time on his newest word
  net.onEv("beasts", function (m) {
    if (!live() || !Array.isArray(m.l) || !Number.isFinite(m.n) || !net.players.has(m.id)) return;
    const was = heard.get(m.id), R = actor(m.id); if (!R || !R.at || was >= m.n && was < m.n + 5000) return; heard.set(m.id, m.n);      // (an older word after a newer)
    const now = performance.now(), me = CBZ.player && CBZ.player.pos;
    for (const q of m.l) {
      if (!Array.isArray(q) || !q.every(Number.isFinite)) continue;
      const a = named(q[0]), his = q[6] === 1;
      if (!a || a.dead) { if (me && (a || dead.has(q[0]) || (q[1] / 20 - me.x) ** 2 + (q[2] / 20 - me.z) ** 2 < NEAR)) { if (dead.has(q[0])) { if (now - asked.get(q[0]) < 3000) continue; asked.set(q[0], now); say({ to: m.id, k: q[0], x: 1 }); } else if (!a) ask(m.id, q[0]); } continue; }
      if (own(a)) { a._led = null; continue; }                                  // (it is mine)
      if (a._seizing || a._seizedBy) continue;
      const H = a._led;
      if (!his && (!H || H.id !== m.id)) {                                      // (another has it, or I: the nearest it is)
        const d = d2(R.at, a.pos), O = H ? now - H.t < 1000 && actor(H.id) : null;
        if (H ? O && (H.own || O.at && d2(O.at, a.pos) < d) : me && d2(me, a.pos) < d) continue;
      }
      const L = lead(a, m.id, his); L.t = now; L.s = DOES[q[4] % 10] || "idle"; L.lies = q[4] >= 10 ? 1 : 0;
      L.way.pushScalar(m.n, q[1] / 20, 0, q[2] / 20, q[3] / 50, q[5] / 10, 0, false);
      if (q[7] > 0 && L.hit < 0 && q[7] < 15) L.hit = (q[7] - 1) / 20;
    }
  });
  const free = function (a) { const L = a._led; a._led = null; if (L && L.rider) off(L.rider); if (!a.dead) { a.state = "wander"; a.stateT = 1; a._rest = 0; a.spd = a._spd0; } };
  const TAU = Math.PI * 2, turn = function (from, to) { let d = (to - from) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };
  // one picture of one that somebody else has (city/wildlife.js tick). False: it has its own mind again.
  CBZ.beastLed = function (a, dt) {
    const L = a._led, R = net.active && net.players.has(L.id) ? actor(L.id) : null;
    if (L.rider) return true;                                     // (he sits on it: below)
    if (!R || a.tamed || performance.now() - L.t > (L.own ? 8000 : 2500)) { free(a); return false; }
    const me = CBZ.player && CBZ.player.pos;
    if (!L.own && me && R.at && d2(me, a.pos) < 0.64 * d2(R.at, a.pos)) { free(a); return false; }        // (it is nearer to me by far: now I have it)
    const s = L.way.at(R.clock.time(), dt, R.clock.trip()); if (!s) return true;
    const p = a.group.position, dx = s.x - p.x, dz = s.z - p.z, d = Math.hypot(dx, dz);
    // it was somewhere else here: where I can see it, it goes there on its feet
    const k = d < 0.5 || d > 400 || !seen(a) ? 1 : Math.min(1, Math.max(Math.min(16, Math.max(6, d * 0.5)), 1.6 * s.go) * dt / d), far = k < 1 && d > 2;
    const to = far ? Math.atan2(dz, dx) : s.h, h = a.faceH == null ? a.heading : a.faceH;
    CBZ.wildlifePut(a, p.x + dx * k, p.z + dz * k, h + turn(h, to) * Math.min(1, 12 * dt));
    a.state = far ? "flee" : L.s; a.alarm = 0; a._rest = L.lies && !far ? Math.min(2, (a._rest || 0.01) + dt / 20) : 0; a.moving = s.go > 0.1 || far;
    CBZ.wildlifePose(a, dt);
    if (L.hit >= 0 && CBZ.predatorPose) {
      L.hit += dt / 0.4; if (!L.style) L.style = CBZ.creatureStyleFor ? CBZ.creatureStyleFor(a.species) : "bite";
      const on = L.hit < 1; CBZ.predatorPose(a, L.style, on ? L.hit : 1, on ? Math.min(1, Math.sin(Math.PI * L.hit) * 1.6) : 0, on ? dt : 0); if (!on) L.hit = -1;
    }
    return true;
  };

  let about = [], aboutT = 0, rowT = 0, first = 0;
  function rows(now) {
    for (const a of about) {
      const p = a.group.position; a._due = false; if (a.dead || a._quit || a._led && !own(a) || a.ridden) continue;
      // (it is another's, who is nearer, and he says nothing of it: he has none there. After four seconds I speak for it, and he asks who that is)
      if (mine(a)) a._hush = 0; else { if (!a._hush) a._hush = now; if (now - a._hush < 4000) continue; }
      const S = a._said || (a._said = { x: 1e9, z: 0, h: 0, s: 0, t: 0, v: 0 }), ms = now - S.t, h = a.faceH == null ? a.heading : a.faceH;
      const hit = a._atkAnim >= 0 ? Math.floor(a._atkAnim * 20) + 1 : 0, does = Math.max(0, DOES.indexOf(a.state)) + (a._rest ? 10 : 0), gone = Math.hypot(p.x - S.x, p.z - S.z);
      if (ms < 900 && gone < 0.05 && Math.abs(turn(S.h, h)) < 0.05 && does === S.s && !hit && !S.v) continue;
      const v = ms < 1500 && gone < 60 ? Math.round(gone / ms * 1e4) : 0; S.x = p.x; S.z = p.z; S.h = h; S.s = does; S.t = now; S.v = v; a._due = true;
      a._row = [a.key, Math.round(p.x * 20), Math.round(p.z * 20), Math.round(turn(0, h) * 50), does, v, own(a) ? 1 : 0]; if (hit) a._row.push(hit);
    }
    const n = Math.round(net.frameTime());
    for (const R of others) {
      const l = []; for (let i = 0; i < about.length && l.length < 40; i++) { const a = about[(i + first) % about.length]; if (a._due && d2(a.pos, R.at) < FAR) l.push(a._row); }
      if (l.length) net.sendEv({ t: "ev", e: "beasts", to: R.id, n: n, l: l });
    }
    first = (first + 40) % Math.max(1, about.length);
  }

  // ---- who sits on one -----------------------------------------------------------------
  const up = new Set(), sits = new Map(); let satOn = 0, down = false, again = false;
  net.on("join", function () { again = true; });
  net.onEv("mount", function (m) { if (m.k > 0 && Number.isFinite(m.k)) sits.set(m.id, { k: m.k, fresh: !m.a, down: !!m.o }); else sits.delete(m.id); });
  function off(R) {
    const o = R.rode; if (!o) return; R.rode = null; up.delete(R);
    if (o.seat) o.seat.end(); else if (R.ch) { R.ch.riding = null; R.ch.group.rotation.x = R.ch.group.rotation.z = 0; }
    if (o.a) { o.a.ridden = false; if (o.a._led) { o.a._led.rider = null; o.a._led.t = performance.now(); o.a._led.way.clear(); } }
  }
  CBZ.beastRideOff = off;
  // another player who is in the saddle, for this picture (netactors.js). False: he is on his feet, or I do not know his horse yet.
  CBZ.beastRide = function (R, s, dt) {
    const sit = sits.get(R.id); if (!sit || R.dead || R.loading || !CBZ.cityMountShow) { if (R.rode) off(R); return false; }
    const a = named(sit.k); if (!a || a.dead || own(a)) { if (R.rode) off(R); if (!a) ask(R.id, sit.k); return false; }
    if (R.rode && R.rode.a !== a) off(R);
    const o = R.rode || (up.add(R), R.rode = { a: a, fresh: sit.fresh, leaving: false, seat: null }); sit.fresh = false; o.leaving = sit.down;
    const L = lead(a, R.id, true); L.rider = R; L.t = performance.now(); a.ridden = true;
    return CBZ.cityMountShow(o, a, R.ch, s.x, s.y || 0, s.z, Math.PI / 2 - s.h, s.go, dt);
  };

  // ---- the beat ---------------------------------------------------------------------------
  let orphanT = 0;
  if (CBZ.onAlways) CBZ.onAlways(60.7, function (dt) {
    others.length = 0; if (!live()) { satOn = 0; if (up.size) for (const R of [...up]) off(R); return; }
    for (const id of net.players.keys()) { const R = actor(id); if (R && !R.loading && R.at) others.push(R); }
    for (const R of up) if (!sits.has(R.id) || R.dead || R.driving || !net.players.has(R.id)) off(R);
    const M = net.players.size && CBZ.cityMountSaid ? CBZ.cityMountSaid() : null, k = M && M.a.key || 0;
    if (net.players.size && (k !== satOn || again && k || M && M.down !== down)) { const late = k === satOn && again; satOn = k; down = !!(M && M.down); again = false; net.sendEv({ e: "mount", k: k, o: down ? 1 : 0, a: late ? 1 : 0 }); }
    const now = performance.now(), wdt = CBZ.wallDt == null ? dt : CBZ.wallDt;
    if ((orphanT += wdt) > 1) {
      orphanT = 0;
      for (const k of dead.keys()) { const a = named(k); if (a && !a.dead && !own(a) && !seen(a)) { a._led = null; drop(a); } }          // (it died before this country was laid here)
      for (const a of all().slice()) if (a._quit && !a.dead && !own(a) && !seen(a)) { a._led = null; drop(a); }
      for (const a of all().slice()) if (a._made && !a._led && !a.dead && !(a.tamed || a.ridden) && !net.players.has(a._made) && !seen(a)) drop(a);      // (its master has gone, and nobody looks)
    }
    if (!others.length || g.state !== "playing") return;
    if ((aboutT += wdt) > 0.5) { aboutT = 0; about = all().filter(function (a) { if (a.dead || a.external || a.key == null || !a.species || a.species.aquatic) return false; for (const R of others) if (d2(a.pos, R.at) < FAR * 1.2) return true; return false; }); }
    if ((rowT += wdt) >= 0.16) { rowT = 0; if (about.length) rows(now); }
  });
  net.on("leave", function (m) { heard.delete(m.id); sits.delete(m.id); });
  net.on("_offline", function () { heard.clear(); sits.clear(); asked.clear(); about = []; satOn = 0; });
})();
