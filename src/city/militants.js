/* ============================================================
   city/militants.js — THE KITES: who they are, where they are, what they know.

   Owner (2026-12-22): "driving in sand biome is boring because there aren't
   random pickup trucks with terrorists or camps of terrorists etc etc make it
   crazy and way way smarter" ... "see how making things realer makes other
   things matter more".

   ONE ORGANISATION, TWO NAMES. The government already keeps a file on people in
   this desert (city/presidency.js §4: faction id "cell", nine names and two
   houses in Dry Gulch). These are that organisation's men outside the town, not
   a second one: `organization = "cell"` is the stamp, so the army, the police and
   the Bureau already know whose they are. Drivers never read the file. They call
   them the Kites, after the birds that circle what stops moving.

   THE PLACE is city/militantcamp.js. This file is the PEOPLE and the knowledge:

   A DAY   Every man has a place for the day, the evening and the night (CAST).
           By day a third of them sleep (they had the night), somebody cooks, one
           has a rifle in pieces on a door across two drums. In the evening they
           sit at the fire. At night two stand at the gate, two lie up on the lip
           of the hollow, one listens to the radio and the rest are asleep. When
           the hour turns they get up and WALK to the next place.

   THEY SEE BY THE SAME LIGHT AS EVERYBODY (brain.sees: cone, range, the dark,
           walls) plus three things that belong to the desert:
             dunes      a crest between two people hides them, whatever the range
             dust       a car driven fast off the road by day is a plume, seen
                        from 420 m
             headlights a lit car at night is seen from 380 m; the same car dark
                        is a sound and a shape at 30
           So by day you come in slowly, by night without lights, and both on foot
           the last of it.

   YOU ARE TOLD BEFORE YOU ARE SHOT AT. Seen inside 62 m of the camp you are
           challenged, twice, with time to go; a drawn gun shortens it; inside the
           wall nobody asks twice. What they remember (`wary`) shortens it too.

   COST. A camp nobody is near is a few numbers. Its people are posts
   (city/citystaff.js: minted past the drawn band, released beyond 320 m, the
   killed stay dead), 13 to a camp and 8 on a phone; one thought for the whole
   camp five times a second, one pair of eyes tested per thought.

   PUBLIC  CBZ.militants = { camps, sees(ped, target, o), raise(camp, foe, why),
     standDown(camp), campAt(x, z, r), roads(), log, on(fn), ORG, NAME, _t }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const MC = CBZ.militantCamp;
  if (!MC) return;
  const CFG = CBZ.CONFIG = CBZ.CONFIG || {};
  if (CFG.MILITANTS == null) CFG.MILITANTS = true;
  const PI = Math.PI, ORG = "cell";
  const phone = function () { return !!CBZ.isMobileDevice; };
  const S = { camps: [], t: 0, log: [], fns: [], road: null };
  const rng = CBZ.seedStream ? CBZ.seedStream("kites") : (function () { let s = 7; return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; })();
  function pick(a) { return a[Math.min(a.length - 1, (rng() * a.length) | 0)]; }
  function PA() { return (CBZ.city && CBZ.city.playerActor) || (CBZ.playerActor && CBZ.playerActor()) || CBZ.player || null; }
  function wrap(a) { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; }
  function say(ped, line, o) { if (ped && !ped.dead && line && CBZ.speech) CBZ.speech.say(ped, line, Object.assign({ ear: 60 }, o || {})); }
  function event(what, d) {
    const e = Object.assign({ what: what, t: S.t }, d || {});
    S.log.push(e); if (S.log.length > 80) S.log.shift();
    for (let i = 0; i < S.fns.length; i++) { try { S.fns[i](e); } catch (err) {} }
    return e;
  }
  function hour() { return CBZ.cityHour ? CBZ.cityHour() : 12; }
  function part(h) { return h < 6 || h >= 22 ? "n" : h < 18 ? "d" : "e"; }

  // ---- WHO -------------------------------------------------------------------
  // [name in the log, job, by day, in the evening, at night]
  const CAST = [
    ["gate day", "militant", "gate0", "sit0", "bed0"],
    ["gate night", "militant", "bed1", "gate0", "gate0"],
    ["second gate", "militant", "gate1", "gate1", "bed2"],
    ["radio", "militant radio operator", "radio", "radio", "radio"],
    ["head", "militant commander", "head", "sit1", "bed5"],
    ["cook", "militant cook", "cook", "cook", "bed3"],
    ["lookout", "militant", "look0", "sit2", "bed4"],
    ["night lookout", "militant", "bed2", "look0", "look0"],
    // (a phone has the eight above)
    ["armourer", "militant armourer", "bench", "sit3", "look1"],
    ["loader", "militant", "stash", "sit4", "gate1"],
    ["idler", "militant", "sit0", "sit5", "bed1"],
    ["driver", "militant driver", "talk0", "talk0", "sit0"],
    ["driver's friend", "militant driver", "talk1", "talk1", "sit3"],
  ];
  // how a man holds himself at a place that is not a sentry's
  const AT = { radio: "tend", cook: "tend", bench: "tend", stash: "tend", head: "foldarms", talk0: "talk", talk1: "foldarms" };
  const AWAKE = /^(gate|look)/;
  function station(c, name) {
    const p = c.place.posts, k = name.replace(/\d+$/, ""), i = +(name.match(/\d+$/) || [0])[0];
    if (k === "sit") return p.sit[i % p.sit.length];
    if (k === "bed") return p.sleep[i % p.sleep.length];
    if (k === "gate" || k === "look" || k === "talk") return p[k][i % p[k].length];
    return p[k];
  }
  function want(m) {
    const h = part(hour());
    return h === "n" ? m.row[4] : h === "d" ? m.row[2] : m.row[3];
  }

  // ---- SEEING ------------------------------------------------------------------
  // the sand between two heads
  function duneBetween(ax, ay, az, bx, by, bz) {
    const L = Math.hypot(bx - ax, bz - az);
    if (L < 12) return false;
    const n = Math.min(24, Math.ceil(L / 7));
    for (let i = 1; i < n; i++) { const t = i / n; if (MC.ground(ax + (bx - ax) * t, az + (bz - az) * t) > ay + (by - ay) * t + 0.15) return true; }
    return false;
  }
  // the car somebody sits in, if any
  function carOf(a) { return a && ((a.isPlayer || a === PA() || a === CBZ.player) ? (CBZ.player && CBZ.player.driving ? CBZ.player._vehicle || null : null) : a.inCar || a._vehicle || null); }
  function onRoad(x, z) {
    const R = roads();
    for (let i = 0; i < R.length; i++) for (let j = 0; j + 1 < R[i].length; j++) {
      const a = R[i][j], b = R[i][j + 1], dx = b.x - a.x, dz = b.z - a.z, l = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / l));
      if (Math.hypot(a.x + dx * t - x, a.z + dz * t - z) < 9) return true;
    }
    return false;
  }
  const ALWAYS = function () { return 1; };
  /* What gives a car away, over and above being looked at: its lamps by night,
     its dust by day. { range, why } or null. */
  function signOf(a) {
    const v = carOf(a);
    if (!v) return null;
    const night = CBZ.nightAmount || 0, sp = Math.abs(v.v || 0);
    if (night > 0.35 && v._lampsOn) return { range: 380, why: "lights" };
    const p = v.pos || a.pos;
    if (night < 0.5 && sp > 11 && p && !onRoad(p.x, p.z)) return { range: 420, why: "dust" };
    return null;
  }
  // does this man see that one: { why, d } or null. o.range: how far he can make out a person (70; a lookout 120)
  function sees(ped, a, o) {
    const p = a && a.pos; if (!ped || !ped.pos || !p) return null;
    const dx = p.x - ped.pos.x, dz = p.z - ped.pos.z, d = Math.hypot(dx, dz), sign = d < 430 ? signOf(a) : null;
    const range = sign ? sign.range : (o && o.range) || 70;
    if (d > range) return null;
    if (d > 12 && duneBetween(ped.pos.x, (ped.pos.y || 0) + 1.6, ped.pos.z, p.x, (p.y || 0) + (sign && sign.why === "dust" ? 3.2 : 1.2), p.z)) return null;
    /* (they asked CBZ.brain.sees, which is not there: it is brain.perception.sees. So nobody in a camp had eyes and everybody had second sight:
       whoever was within seventy-five metres was seen, by night, through the wall of wrecks, by a man with his back to him) */
    const eyes = CBZ.brain && CBZ.brain.perception && CBZ.brain.perception.sees; if (!eyes) return { why: sign ? sign.why : "seen", d: d };
    const q = sign ? { range: range, light: ALWAYS, fovHalf: PI * 0.75 } : { range: range, fovHalf: o && o.wide ? PI : o && o.half };
    return eyes(ped, a, q) ? { why: sign ? sign.why : "seen", d: d } : null;
  }

  // ---- THE ROADS -----------------------------------------------------------------
  function roads() {
    if (S.road) return S.road;
    const F = CBZ.frontier, L = F && F.routes ? F.routes.map(function (r, n) { return F.wayLine(n, 40); }) : CBZ.desertRoads ? CBZ.desertRoads() : [];
    // a point every 40 m: two roads meet anywhere along each other, not only at a corner
    return (S.road = L.map(function (l) { const o = [l[0]]; for (let i = 0; i + 1 < l.length; i++) { const a = l[i], b = l[i + 1], n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 40)); for (let k = 1; k <= n; k++) o.push({ x: a.x + (b.x - a.x) * k / n, z: a.z + (b.z - a.z) * k / n }); } return o; }));
  }

  // ---- STAND A CAMP UP ------------------------------------------------------------
  function camp(site) {
    // (its men from the first minute: a camp nobody has come near yet is still thirteen men, for a bomb and for the record)
    const c = { id: site.id, x: site.x, z: site.z, road: site.road || null, site: site, place: null, men: [], up: false, foe: null, seenT: -1e9, seenX: 0, seenZ: 0,
      warn: 0, warnT: 0, wary: 0, pass: 0, eye: 0, think: 0, dead: false };
    for (let i = 0, n = phone() ? 8 : CAST.length; i < n; i++) c.men.push({ i: i, c: c, row: CAST[i], alive: true, ped: null, at: null, hp: 0, busy: 0 });
    return c;
  }
  function stand(c, root) {
    if (c.place) return c.place;
    c.place = MC.build(c.site, root);
    if (!c.place) return null;
    // the places behind the bags a man gets to with one bend from anywhere in the yard
    c.covers = c.place.posts.cover.filter(function (q) { return [[0, 4.5], [-6, 2], [6, 2], [0, -6]].every(function (y) { const a = c.place.w(y[0], y[1]); return clear(c, a.x, a.z, q.x, q.z) || bend(c, a.x, a.z, q.x, q.z); }); });
    if (CBZ.cityStaffPost && CBZ.cityStaffVenue) {
      const v = "kites:" + c.id;
      CBZ.cityStaffVenue(v, { stations: c.men.length, note: "the Kites' camp, " + c.id });
      c.men.forEach(function (m) { m.post = postOf(c, m, v); if (!m.alive) m.post.lost = true; });
    }
    if (c.dead) { c.place.dead = true; c.place.fire.lit = false; MC.lights(c.place); }
    return c.place;
  }
  // what they took on the roads is in their hands (src/frontier/arms.js)
  function stolen(k) { const A = CBZ.frontier && CBZ.frontier.arms; return A && A.gunOf("kites", k) === "LMG" ? "LMG" : "AK-47"; }
  function postOf(c, m, venue) {
    const st = station(c, want(m));
    return CBZ.cityStaffPost({
      venue: venue, id: venue + ":" + m.i, x: st.x, z: st.z, face: st.face, job: m.row[1], archetype: "militant", near: 210, far: 320,
      opts: { pin: false, kind: "civilian", gender: "m", armed: true, weapon: m.row[0] === "head" ? "Pistol" : stolen(m.i), aggr: 0.66, hp: m.row[0] === "head" ? 170 : 130, wealth: 0.2, behavior: "defensive" },
      at: function () { if (!m.ped) m.at = want(m); return station(c, m.at); },
      seat: function () { return c.up ? null : /^sit/.test(m.at || "") ? station(c, m.at).seat : null; },
      bed: function () { return c.up ? null : /^bed/.test(m.at || "") ? station(c, m.at).bed : null; },
      alive: function () { return m.alive && !c.dead && !m.away; },      // (away: he went after you with a truck, militantroad.js has him)
      after: function (ped) {
        m.ped = ped; m.hp = ped.hp; m.busy = 0; ped._reach = 85;
        ped._goalCD = 1e9;                                  // (he has no errands: the city's goals, aigoals.js, sent one off to rob a drifter)
        ped.organization = ORG; ped._cellRank = m.row[0] === "head" ? "emir" : "runner"; ped._kite = c.id; ped.ammo = 240;
        if (c.up) { alarm(c, m); return; }
        settle(c, m, true);
      },
      release: function (ped) { if (ped && ped._post && CBZ.cityPostRelease) CBZ.cityPostRelease(ped, "released"); if (m.ped === ped) m.ped = null; return !!m.away; },
    });
  }

  /* A FIGHTER, NOT A PASSER-BY. The street's brain takes a shot for what it is to a
     shopper: duck, then run (brain_city.js: "a civilian has no drill for cover").
     A man with a `guard` point is spared that, as a gang on its corner is, and the
     crowd's panic (cityevents.js) breaks nobody whose nerve is above one. Whether
     THESE run is decided here (think(): broke). x null: he is on his own again. */
  function hold(ped, x, z) {
    if (x == null) { ped.guard = null; ped.bravery = null; ped._holdAt = null; if (ped.char) ped.char.crouch = false; return; }
    ped.guard = { x: x, z: z }; ped._holdAt = { x: x, z: z }; ped.bravery = 1.2; ped._braverySrc = ped.aggr; ped.panic = 0; ped._cbResp = null; ped._cbAfter = null; ped._cbUntil = 0;
    if (ped.state === "flee") ped.state = "walk"; ped.fear = 0;
  }
  function hurry(ped, secs) { ped._vHurryMul = 1.9; ped._vHurryT = Math.max(ped._vHurryT || 0, secs || 8); }

  // ---- A MAN AND HIS PLACE -----------------------------------------------------------
  function hands(ped, away) { ped._gunHidden = !!away; ped._holstered = !!away; if (CBZ.syncActorWeapon && away) { try { CBZ.syncActorWeapon(ped); } catch (e) {} } }
  // he has got there (or was put there): the seat, the cot, or the way he stands
  function settle(c, m, placed) {
    const ped = m.ped, st = station(c, m.at), k = m.at.replace(/\d+$/, "");
    m.going = false;
    if (k === "sit" || k === "bed") {
      m.tent = k === "bed" ? st.out : null; m.via = null; hands(ped, true); ped.asleep = k === "bed"; hold(ped, st.x, st.z); ped.pause = 1e5;
      if (placed && (ped._propSeat || ped._propBed)) return;                       // (citystaff put him in it)
      if (CBZ.cityPostRelease) CBZ.cityPostRelease(ped, "rests");
      const ok = k === "sit" ? CBZ.propSit && CBZ.propSit(ped, st.seat) : CBZ.propSleep && CBZ.propSleep(ped, st.bed);
      if (ok) return;
      ped.asleep = false;                                                           // taken: he stands by it
    }
    if (AT[k] || AT[m.at]) { if (CBZ.setCharPose && ped.char) CBZ.setCharPose(ped.char, AT[m.at] || AT[k]); hands(ped, true); } else hands(ped, false);
    post(c, m, st);
  }
  function post(c, m, st, o) {
    const ped = m.ped, sentry = AWAKE.test(m.at || "");
    if (!CBZ.cityPostStand) return;
    hold(ped, st.x, st.z);
    CBZ.cityPostStand(ped, Object.assign({
      x: st.x, z: st.z, face: st.face, kind: sentry ? "sentry" : "guard", radius: 0.8, leash: 22, returnT: 6, relaxed: false,
      senses: 1,          // (whom he shoots at is this file's to say, below. Past `threat` a post falls back on a guard's rule, whoever is WANTED: not these men's business)
      job: m.row[1], tag: "kites:" + c.id + ":" + m.i,
      threat: function () { return foeOf(c, ped); },
      // work is done facing it: only a sentry looks about
      hold: sentry ? null : function (a, yaw, dt) {
        a.path = null; a.finalGoal = null; a.state = "idle"; a.speed = 0; a.pause = Math.max(a.pause || 0, 2);
        const w = c.up ? yaw : st.face, y = a.group.rotation.y;
        a.group.rotation.y = CBZ.lerpAngle ? CBZ.lerpAngle(y, w, 1 - Math.pow(c.up ? 0.02 : 0.2, dt || 0.016)) : w;
      },
    }, o || {}));
  }
  // can he walk straight from a to b? (a man 0.35 m round, and everything of the camp that stands on the ground)
  function clear(c, ax, az, bx, bz) {
    const B = c.place.solids, dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz), n = Math.max(1, Math.ceil(L / 0.45));
    for (let i = 0; i < B.length; i++) {
      const k = B[i], mx = (k.minX + k.maxX) / 2, mz = (k.minZ + k.maxZ) / 2, t0 = Math.max(0, Math.min(1, ((mx - ax) * dx + (mz - az) * dz) / (L * L || 1))), rr = Math.hypot(k.maxX - k.minX, k.maxZ - k.minZ) / 2 + 0.4;
      if (Math.hypot(ax + dx * t0 - mx, az + dz * t0 - mz) > rr) continue;
      const co = Math.cos(k.yaw || 0), si = Math.sin(k.yaw || 0), hw = (k.yaw != null ? k.hw : (k.maxX - k.minX) / 2) + 0.35, hd = (k.yaw != null ? k.hd : (k.maxZ - k.minZ) / 2) + 0.35;
      for (let j = 1; j < n; j++) { const x = ax + dx * j / n - mx, z = az + dz * j / n - mz; if (Math.abs(x * co - z * si) < hw && Math.abs(x * si + z * co) < hd) return false; }
    }
    return true;
  }
  // where he turns, if he cannot: a point of the open yard both halves are clear
  // from; failing that, the one he can get to from which a second bend does it
  function bend(c, ax, az, bx, bz, deep) {
    let best = null, bd = 1e9; const reach = [];
    for (let r = 4.5; r < 19; r += 3.5) for (let i = 0; i < 16; i++) { const a = i * PI / 8 + r, x = c.x + Math.sin(a) * r, z = c.z + Math.cos(a) * r, d = Math.hypot(x - ax, z - az) + Math.hypot(bx - x, bz - z); if (d >= bd || !clear(c, ax, az, x, z)) continue; if (clear(c, x, z, bx, bz)) { bd = d; best = { x: x, z: z }; } else if (!deep) reach.push({ x: x, z: z, d: d }); }
    if (!best && !deep) { reach.sort(function (p, q) { return p.d - q.d; }); for (let i = 0; i < Math.min(14, reach.length); i++) if (bend(c, reach[i].x, reach[i].z, bx, bz, true)) return reach[i]; }
    return best;
  }
  // a tent has one way in: out of a cot he goes by its mouth first, and to it by its mouth
  function send(c, m, st, o) {
    if (m.tent) { const t = m.tent; m.tent = null; m.via = t; m.next = [st, o]; post(c, m, { x: t.x, z: t.z, face: st.face }, Object.assign({}, o || {}, { kind: "guard", radius: 0.8 })); return; }
    const p = m.ped.pos, v = clear(c, p.x, p.z, st.x, st.z) ? null : bend(c, p.x, p.z, st.x, st.z);
    if (v) { m.via = v; m.next = [st, o]; post(c, m, { x: v.x, z: v.z, face: st.face }, Object.assign({}, o || {}, { kind: "guard", radius: 0.8 })); return; }
    m.via = null; post(c, m, st, o);
  }
  function past(c, m) { const p = m.ped, t = m.via; if (!t || Math.hypot(p.pos.x - t.x, p.pos.z - t.z) > 1.4) return; const n = m.next; m.via = null; if (clear(c, p.pos.x, p.pos.z, n[0].x, n[0].z)) post(c, m, n[0], n[1]); else send(c, m, n[0], n[1]); }
  function getUp(ped) {
    ped.asleep = false; ped._iqDuck = false; ped.pause = 0;
    if (CBZ.setCharPose && ped.char && ped.char.pose) CBZ.setCharPose(ped.char, "stand");
    if (ped._propBed) { if (CBZ.propWake) CBZ.propWake(ped); return true; }
    if (ped._propSeat) { if (CBZ.propStand) CBZ.propStand(ped); return true; }
    return false;
  }
  // the hour turned: up, across the camp, and down again
  function shift(c, m) {
    const ped = m.ped, w = want(m);
    if (!ped || ped.dead) return;
    const goal = function () { const s = station(c, m.at); return s.out ? { x: s.out.x, z: s.out.z, face: s.face } : s; };
    if (m.at !== w && !m.going) { getUp(ped); m.at = w; m.going = true; m.goT = 0; hands(ped, false); send(c, m, goal(), { radius: 0.7 }); return; }
    if (!m.going) {
      // (a man who came as a number has no body yet when he is given his place: how he stands is asked again once he has)
      const p = AT[m.at] || AT[m.at.replace(/\d+$/, "")]; if (p && ped.char && ped.char.pose !== p && !ped.rage && CBZ.setCharPose) CBZ.setCharPose(ped.char, p);
      return;
    }
    if (m.via) { m.goT += 0.2; if (m.goT > 30) m.via = null; return; }
    const st = goal(); m.goT += 0.2;
    const d = Math.hypot(ped.pos.x - st.x, ped.pos.z - st.z);
    if (d < 1.3) { settle(c, m, false); return; }
    // held up on the way: he tries again; put there only when nobody is looking
    if (m.goT > 40) { m.goT = 0; if (!CBZ.leave || CBZ.leave.unseen(ped.pos)) { ped.pos.x = st.x; ped.pos.z = st.z; settle(c, m, false); } else post(c, m, st, { radius: 0.7 }); }
  }

  // ---- ALARM -----------------------------------------------------------------------------
  function foeOf(c, ped) {
    const f = c.foe;
    if (!c.up || !f || f.dead || !f.pos) return null;
    if (S.t - c.seenT > 5) return null;                                              // lost him: hold and look, do not shoot at a memory
    return Math.hypot(f.pos.x - ped.pos.x, f.pos.z - ped.pos.z) < 120 ? f : null;
  }
  function alarm(c, m) {
    const ped = m.ped; if (!ped || ped.dead) return;
    getUp(ped); hands(ped, false); m.going = false; m.rest = 0; hurry(ped, 9);
    // a driver goes to the gun on his truck (militantroad.js); the others each to the
    // nearest bags nobody has yet; the gate and the lip stay where they are
    const gun = CBZ.militantRoad && CBZ.militantRoad.gunFor(c, m);
    if (gun) { m.gun = gun; send(c, m, gun, { kind: "guard", radius: 1.0, leash: 30 }); return; }
    if (AWAKE.test(m.at || "")) { send(c, m, station(c, m.at)); return; }
    let best = null, bd = 1e9;
    c.covers.forEach(function (q) {
      if (c.men.some(function (o) { return o !== m && o.cover === q && o.alive && o.ped; })) return;
      const from = m.tent || ped.pos; let d = Math.hypot(q.x - from.x, q.z - from.z); if (!clear(c, from.x, from.z, q.x, q.z)) d += 9;
      const sd = c.foe && c.foe.pos || c.side; if (sd) { const fx = sd.x - c.x, fz = sd.z - c.z, L = Math.hypot(fx, fz) || 1; d -= ((q.x - c.x) * fx + (q.z - c.z) * fz) / L * 0.7; }   // (the side he is on)
      if (d < bd) { bd = d; best = q; }
    });
    m.cover = best; if (best) send(c, m, best, { kind: "guard", radius: 1.2, leash: 26 });
  }
  // (`at`: where it banged, when nobody knows who it was)
  function raise(c, foe, why, at) {
    const fresh = !c.up;
    c.up = true; c.upT = S.t; c.wary = S.t + 420; if (foe) { c.foe = foe; c.seenT = S.t; if (foe.pos) { c.seenX = foe.pos.x; c.seenZ = foe.pos.z; } } else if (at) { c.seenX = at.x; c.seenZ = at.z; }
    const side = foe && foe.pos || at; if (fresh) c.side = side ? { x: side.x, z: side.z } : null;
    if (!fresh) return false;
    c.why = why || "seen"; c.warn = 0;
    c.men.forEach(function (m) { if (m.ped) alarm(c, m); });
    const crier = c.men.filter(function (m) { return m.ped && !m.ped.dead; }).sort(function (a, b) { return near(a.ped) - near(b.ped); })[0];
    if (crier) say(crier.ped, pick(why === "shot" ? ["Shots! Get up, all of you!", "He's down! Up, everyone up!"] : ["Up! Get up, we have company!", "Take him! Now!"]), { force: true });
    event("up", { camp: c.id, why: c.why, foe: foe && (foe === PA() ? "you" : foe.name || foe.kind || "?") });
    return true;
  }
  function standDown(c) {
    if (!c.up) return;
    c.up = false; c.foe = null; c.warn = 0;
    c.men.forEach(function (m) { m.cover = null; if (m.gun) { if (m.gun.on && m.gun.t.mount && m.gun.t.mount.gunner === m.ped) CBZ.gunMount.leave(m.gun.t.mount); m.gun = null; } if (m.ped && !m.ped.dead) { m.ped.rage = null; m.at = null; m.going = false; } });       // (shift() sends each to his place)
    event("down", { camp: c.id });
  }
  function near(ped) { const P = CBZ.player && CBZ.player.pos; return P && ped.pos ? Math.hypot(ped.pos.x - P.x, ped.pos.z - P.z) : 1e9; }

  // ---- WHAT A CAMP THINKS, five times a second -----------------------------------------------
  const FAR = 62, IN = 24;
  const FIRST = ["That's far enough. Turn round.", "Stop there. Nothing here for you.", "You're lost. Go back the way you came."];
  const LAST = ["Last time. Go.", "Walk away while you can.", "I won't say it again."];
  function think(c, dt) {
    const you = PA(), P = CBZ.player && CBZ.player.pos;
    let live = 0;
    for (let i = 0; i < c.men.length; i++) {
      const m = c.men[i], ped = m.ped;
      if (m.alive && (m.post && m.post.lost || ped && ped.dead)) { m.alive = false; m.ped = null; event("lost", { camp: c.id, man: m.row[0] }); if (!c.up) raise(c, killerOf(ped) || null, "shot"); else c.wary = S.t + 900; continue; }
      if (!m.alive) continue;
      live++;
      if (m.away) continue;
      if (!ped) continue;
      // a mate's stray round starts no war in here
      if (ped.rage && ped.rage._kite === c.id) { ped.rage = null; ped.mem = null; if (ped.state === "fight") ped.state = "walk"; }
      if (ped.mem && ped.mem._kite === c.id) ped.mem = null;
      // hit, or already at somebody's throat (peds.js: a body that is hurt turns on who did it)
      if (ped.hp < m.hp - 0.5) { m.hp = ped.hp; raise(c, killerOf(ped), "shot"); }
      else if (ped.hp > m.hp) m.hp = ped.hp;
      if (!c.up && ped.rage && !ped.rage.dead && ped.rage.organization !== ORG) raise(c, ped.rage, "fight");
      if (ped.char) { const low = c.up && !!ped._iqDuck && !!ped._post && !(m.gun && m.gun.on); if (!!ped.char.crouch !== low && (low || ped._iqLow)) { ped.char.crouch = low; ped._iqLow = low; } }     // behind the bags while it is somebody else's turn
      if (ped.pos && P) ped._farDraw = Math.hypot(ped.pos.x - P.x, ped.pos.z - P.z) < 150;      // (they shoot at a hundred metres and a phone drew them at fifty: you were shot at by an empty yard)
      if (m.via) past(c, m);
      if (!c.up) shift(c, m);
      else if (m.gun && CBZ.gunMount && !m.gun.on && m.gun.t.mount && Math.hypot(ped.pos.x - m.gun.x, ped.pos.z - m.gun.z) < 1.8) { if (ped._post && CBZ.cityPostRelease) CBZ.cityPostRelease(ped, "gun"); ped.rage = null; m.gun.on = CBZ.gunMount.man(m.gun.t.mount, ped); if (!m.gun.on) { m.gun = null; } }
    }
    if (!live) { if (!c.dead) over(c); return; }
    // THE LAST OF THEM RUN: the headman is dead and a quarter are left
    if (c.up && live <= Math.max(2, c.men.length * 0.25) && c.men.some(function (m) { return m.row[0] === "head" && !m.alive; })) { broke(c); return; }

    // the eyes: the next man awake looks for you; when they are up, three do
    let saw = null;
    for (let n = 0, tries = 0; n < (c.up ? 3 : 1) && tries < c.men.length; tries++) {
      const m = c.men[c.eye = (c.eye + 1) % c.men.length], ped = m.ped;
      if (!ped || ped.dead || ped.asleep) continue;
      n++;
      const q = P && sees(ped, you, { range: /^look/.test(m.at || "") ? 130 : 75, wide: c.up && !!c.foe || c.warn > 0, half: c.up ? undefined : AT[m.at] === "tend" ? 0.55 : /^sit/.test(m.at || "") ? 0.8 : undefined });      // (a man at his radio looks at his radio. And woken by a bang, with nobody seen, they look out over the bags, each his own way, and not round behind them)
      if (q) { saw = q; c.by = m; c.seenT = S.t; c.seenX = P.x; c.seenZ = P.z; break; }
    }
    if (c.up) {
      if (c.foe && c.foe !== you && c.foe.pos && !c.foe.dead && c.men.some(function (m) { return m.ped && !m.ped.dead && Math.hypot(m.ped.pos.x - c.foe.pos.x, m.ped.pos.z - c.foe.pos.z) < 90; })) c.seenT = S.t;
      if (c.foe && (c.foe.dead || c.foe.removed)) { c.foe = null; }
      if (!c.foe) { const o = others(c); if (o) { c.foe = o; c.seenT = S.t; } else if (saw && !member() && P && (Math.hypot(P.x - c.x, P.z - c.z) < FAR + 12 || CBZ.cityHasGun && CBZ.cityHasGun())) c.foe = you; }          // (somebody shot at them, and there you stand)
      if (S.t - Math.max(c.seenT, c.upT) > 45) standDown(c);
      return;
    }
    if ((c.oT = (c.oT || 0) - dt) <= 0) { c.oT = 1; const o = others(c); if (o) { raise(c, o, "raid"); return; } }
    challenge(c, dt, saw, P, you);
  }
  function broke(c) {
    const x = c.foe && c.foe.pos ? c.foe.pos.x : c.seenX || c.x, z = c.foe && c.foe.pos ? c.foe.pos.z : c.seenZ || c.z; let n = 0;
    c.men.forEach(function (m) {
      const p = m.ped; if (!m.alive) return; m.alive = false; m.away = true; m.ped = null; n++; if (!p || p.dead) return;
      if (m.gun && m.gun.on && m.gun.t.mount && m.gun.t.mount.gunner === p) CBZ.gunMount.leave(m.gun.t.mount); m.gun = null;
      getUp(p); if (p._post && CBZ.cityPostRelease) CBZ.cityPostRelease(p, "ran"); hold(p, null); p.rage = null; p.ammo = 0;
      if (CBZ.cityFleeFrom) CBZ.cityFleeFrom(p, x, z); if (CBZ.leave && CBZ.leave.go) CBZ.leave.go(p, { tag: "kites", hurry: true });
    });
    event("broke", { camp: c.id, n: n }); over(c);
  }
  // who did it, if he lived to know (peds.js struck()). A man dropped by one round
  // out of the dark told nobody: they are all up, and nobody knows whom to shoot
  function killerOf(ped) { const k = ped && (ped.rage || ped.mem); return k && k.pos && k.organization !== ORG ? k : null; }
  // police, soldiers and anybody already shooting at one of theirs
  function others(c) {
    let best = null, bd = 80 * 80;
    for (const L of [CBZ.cityCops, CBZ.cityPeds]) {
      if (!L) continue;
      for (let i = 0; i < L.length; i++) {
        const a = L[i]; if (!a || a.dead || !a.pos || a.organization === ORG || a._kiteHeld) continue;
        const dx = a.pos.x - c.x, dz = a.pos.z - c.z, d2 = dx * dx + dz * dz;
        if (d2 > bd) continue;
        if (L === CBZ.cityCops || a.milRank || a.organization === "military" || a.swat || a.rage && a.rage.organization === ORG) { bd = d2; best = a; }
      }
    }
    return best;
  }
  function member() { return !!CBZ.factions?.isMember?.(ORG); }
  // A visitor with empty hands can stop at a sentry to ask for work.
  // A truck through the barrier or a weapon still gets the old response.
  function recruit(p) {
    const F = CBZ.factions, c = S.camps.find(c => c.id === p?._kite);
    if (!p || p.dead || p.organization !== ORG || !c || c.dead || !F) return false;
    const no = text => { say(p, text, {force:true}); return false; };
    if (c.up || CBZ.cityHasGun?.()) return no("Put that away. Come back when it's quiet.");
    if (["police","army","agency"].some(id=>F.isMember(id))) return no("We know who you work for. Leave them first.");
    if (F.missionDone("cell:tryout")) return F.join(ORG,"recruited");
    if (CBZ.mission?.byId?.("cell:tryout")) return no("Come back when the job is done.");
    if (CBZ.mission?.busy?.()) return no("Finish what you're doing first.");
    CBZ.cityOrders?.refresh?.();
    const job = CBZ.mission?.take?.("cell:tryout");
    if (job && !job.inert) {
      c.pass = S.t + 90;
      return say(p,"Do us this one favour. Then you're in.",{force:true});
    }
    // The desert's own road crews can vouch for someone they've already
    // let through when this world has no eligible job on the board.
    if (S.pass > S.t && (c.grudge || 0) < 1) {
      if (F.join(ORG,"vouched for",{force:true})) {
        say(p,"The road crew knows you. You're with us.",{force:true});
        return true;
      }
    }
    return no("Get a pass from our road crew. Then we'll talk.");
  }
  function challenge(c, dt, saw, P, you) {
    if (!P || S.t < c.pass || member()) { c.warn = 0; return; }
    const d = Math.hypot(P.x - c.x, P.z - c.z), armed = !!(CBZ.cityHasGun && CBZ.cityHasGun());
    if (saw && d < 170 && !c.warn && (!c.spotT || S.t - c.spotT > 60)) {                       // he has been noticed, no more than that
      c.spotT = S.t; event("spotted", { camp: c.id, why: saw.why, d: Math.round(d), by: c.by.row[0] });
      if (d > FAR) say(c.by.ped, pick(saw.why === "lights" ? ["Lights. On the dune.", "Somebody's driving out there."] : saw.why === "dust" ? ["Dust. Somebody's coming.", "Car. Coming fast."] : ["Somebody's out there.", "I see one. On foot."]));
    }
    if (d > FAR + 10) { if (c.warn) event("left", { camp: c.id }); c.warn = 0; return; }
    if (!c.warn) {
      if (!saw || d > FAR) return;
      c.warn = 1; c.warnT = 0; c.warnD = d;
      say(gateMan(c), pick(FIRST), { force: true }); event("warned", { camp: c.id, d: Math.round(d) });
      return;
    }
    if (S.t - c.seenT > 6) { c.warnT = Math.max(0, c.warnT - dt); return; }                      // out of sight: the clock does not run
    if (!armed && !CBZ.player.driving && !c.grudge) {
      const guard = gateMan(c);
      if (guard?.pos && Math.hypot(guard.pos.x - P.x, guard.pos.z - P.z) < 8) {
        if (!c.offer || S.t - c.offer > 35) { say(guard,"Looking for work? Talk to me.",{force:true}); c.offer = S.t; }
        c.warnT = 0; return;
      }
    }
    const going = d > c.warnD + 0.25; c.warnD += (d - c.warnD) * Math.min(1, dt * 1.5);
    c.warnT += dt * (going && d > IN ? 0.15 : 1) * (armed ? 2.2 : 1) * (d < IN ? 3 : 1);
    const grace = S.t < c.wary ? 3 : 9;
    if (c.warn === 1 && c.warnT > grace * 0.5) { c.warn = 2; say(gateMan(c), pick(LAST), { force: true }); }
    if (c.warnT > grace) raise(c, you, d < IN ? "inside" : "stayed");
  }
  function gateMan(c) {
    const P = CBZ.player.pos; let best = null, bd = 1e9;
    c.men.forEach(function (m) { if (!m.ped || m.ped.dead || m.ped.asleep) return; const d = Math.hypot(m.ped.pos.x - P.x, m.ped.pos.z - P.z) + (AWAKE.test(m.at || "") ? 0 : 25); if (d < bd) { bd = d; best = m.ped; } });
    return best;
  }
  // nobody left: the fire burns down and the place is only a place
  function over(c) {
    c.dead = true; c.up = false; c.foe = null; c.deadT = S.t; c.deadDay = CBZ.dayCount ? +CBZ.dayCount() || 0 : 0;
    event("cleared", { camp: c.id });
  }

  // ---- THE FIRST MEETING ---------------------------------------------------------------------------
  /* A man whose car they took, walking the hard shoulder back to the pumps. He is
     a number on the road until you are near; then he walks, and when you stop by
     him he tells you what the desert is. Three things, and each is true: what the
     smoke is, that a man who pays drives on, that lights are seen. Another walks
     it two days later. */
  const TELL = [
    ["They took my car. Two trucks, a gun on each.", "Smoke over the dunes, that's the Kites. Turn round.", "If they stop you, stop. They only want money.", "Or take the old track, behind the pumps. It goes round them."],
    ["Walked since morning. Kites got my truck.", "See smoke out there? Don't go and look.", "I ran. Don't run. Pay them.", "After dark drive slow, lights off. That's how the locals do it."],
  ];
  const W = { on: false, L: null, s: 0, len: 0, side: 1, ped: null, said: 0, sayT: 0, day: -9, n: 0 };
  function graph() {
    const R = roads(); if (S.graph && S.graph.R === R) return S.graph;
    const N = [], E = [];
    R.forEach(function (L) { L.forEach(function (p, i) { N.push(p); E.push([]); if (i) { const k = N.length - 1, d = Math.hypot(p.x - L[i - 1].x, p.z - L[i - 1].z); E[k].push([k - 1, d]); E[k - 1].push([k, d]); } }); });
    // (where two lines meet, and one line's neighbours among themselves)
    for (let i = 0; i < N.length; i++) for (let j = i + 1; j < N.length; j++) { const d = Math.hypot(N[i].x - N[j].x, N[i].z - N[j].z); if (d < 32) { E[i].push([j, d + 1]); E[j].push([i, d + 1]); } }
    return (S.graph = { R: R, N: N, E: E });
  }
  function roadPath(a, b) {                       // along the roads from near a to near b
    const N = graph().N, E = S.graph.E;
    function at(q) { let k = -1, bd = 1e9; N.forEach(function (p, i) { const d = Math.hypot(p.x - q.x, p.z - q.z); if (d < bd) { bd = d; k = i; } }); return k; }
    const s = at(a), t = at(b), D = N.map(function () { return 1e9; }), prev = {}, open = new Set([s]); if (s < 0 || t < 0) return null; D[s] = 0;
    while (open.size) { let u = -1; open.forEach(function (k) { if (u < 0 || D[k] < D[u]) u = k; }); open.delete(u); if (u === t) break; E[u].forEach(function (e) { if (D[u] + e[1] < D[e[0]]) { D[e[0]] = D[u] + e[1]; prev[e[0]] = u; open.add(e[0]); } }); }
    if (D[t] >= 1e9) return null;
    const P = []; for (let k = t; k != null; k = prev[k]) P.unshift({ x: N[k].x, z: N[k].z });
    return P;
  }
  function along(L, s, side) {
    for (let i = 0; i + 1 < L.length; i++) {
      const dx = L[i + 1].x - L[i].x, dz = L[i + 1].z - L[i].z, d = Math.hypot(dx, dz);
      if (s <= d || i + 2 === L.length) { const t = Math.min(1, s / (d || 1)), ux = dx / (d || 1), uz = dz / (d || 1); return { x: L[i].x + dx * t + uz * side, z: L[i].z + dz * t - ux * side, face: Math.atan2(dx, dz) }; }
      s -= d;
    }
    return { x: L[0].x, z: L[0].z, face: 0 };
  }
  function walkerStart() {
    const gas = CBZ.desertGas || (CBZ.frontier && CBZ.frontier.desertGas), from = S.camps.filter(function (c) { return c.road && !c.dead; })[0];
    if (!gas || !from || !CBZ.cityStaffPost) return;
    const L = roadPath(from.road, gas); if (!L) return;
    let len = 0; for (let i = 0; i + 1 < L.length; i++) len += Math.hypot(L[i + 1].x - L[i].x, L[i + 1].z - L[i].z);
    W.L = L; W.len = len; W.s = Math.max(0, len - 620); W.side = 8.5; W.said = 0; W.sayT = 0; W.gas = gas; W.on = true; W.n++;
    if (W.post) W.post.lost = true;
    CBZ.cityStaffVenue("kites:road", { stations: 1, note: "a man walking back to the pumps" });
    W.post = CBZ.cityStaffPost({
      venue: "kites:road", id: "kites:road:" + W.n, x: 0, z: 0, job: "stranded driver", archetype: "resident", near: 230, far: 340,
      opts: { pin: false, kind: "civilian", armed: false, gender: "m", wealth: 0.3, aggr: 0.05 },
      at: function () { return walkerAt(); }, alive: function () { return W.on; },
      after: function (ped) { W.ped = ped; walkOn(ped); },
      release: function (ped) { if (ped && ped._post && CBZ.cityPostRelease) CBZ.cityPostRelease(ped, "released"); W.ped = null; return false; },
    });
  }
  function walkerAt() { return W.s >= W.len - 2 ? { x: W.gas.x + 5, z: W.gas.z - 3.5, face: PI } : along(W.L, W.s, W.side); }
  function walkOn(ped) {
    const q = W.s >= W.len - 14 ? { x: W.gas.x + 5, z: W.gas.z - 3.5, face: PI } : along(W.L, W.s + 12, W.side);
    W.tx = q.x; W.tz = q.z;
    if (CBZ.cityPostStand) CBZ.cityPostStand(ped, { x: q.x, z: q.z, face: q.face, kind: "guard", radius: 1.2, relaxed: true, senses: 20, tag: "kites:road", job: "stranded driver" });
  }
  function walkerTick(dt) {
    if (!W.on) { const d = CBZ.dayCount ? +CBZ.dayCount() || 0 : 0; if (d - W.day >= 2) { W.day = d; walkerStart(); } return; }
    const ped = W.ped;
    if (!ped) { W.s = Math.min(W.len, W.s + 1.25 * dt); return; }
    if (ped.dead) { W.on = false; W.ped = null; return; }
    const P = CBZ.player && CBZ.player.pos; if (!P) return;
    const d = Math.hypot(P.x - ped.pos.x, P.z - ped.pos.z), slow = Math.abs((CBZ.player.driving && CBZ.player._vehicle ? CBZ.player._vehicle.v : 0) || 0) < 5;
    W.sayT -= dt;
    if (d < 13 && slow && W.said < TELL[0].length) {                                             // he stops, turns to you and says it
      if (!W.held) { W.held = true; if (CBZ.cityPostStand) CBZ.cityPostStand(ped, { x: ped.pos.x, z: ped.pos.z, face: Math.atan2(P.x - ped.pos.x, P.z - ped.pos.z), kind: "guard", radius: 1.5, relaxed: true, senses: 20, tag: "kites:road" }); }
      if (ped._post) { const f = Math.atan2(P.x - ped.pos.x, P.z - ped.pos.z); ped._post.fx = Math.sin(f); ped._post.fz = Math.cos(f); }
      if (W.sayT <= 0) { say(ped, TELL[W.n % TELL.length][W.said++], { force: true, secs: 3.6 }); W.sayT = 4.4; if (W.said === 1) event("told", { d: Math.round(d) }); }
      return;
    }
    if (W.held && (d > 18 || W.said >= TELL[0].length && W.sayT < -2)) { W.held = false; walkOn(ped); }
    if (W.held) return;
    if (Math.hypot(ped.pos.x - W.tx, ped.pos.z - W.tz) < 1.6 && W.s < W.len) { W.s = Math.min(W.len, W.s + 12); walkOn(ped); }
    if (W.s >= W.len && d > 260) { W.on = false; if (W.post) W.post.lost = true; }                // somebody gave him a lift
  }

  // ---- THE OLD TRACK ------------------------------------------------------------------------------------
  /* A WAY ROUND. From the pumps to the highway beyond the first camp's tracks,
     behind the dunes the whole way: it may not come within 230 m of a camp or a
     checkpoint, and every metre of it that a man on the road could look at costs
     fourteen. */
  // Gang City's, found once by the search below and kept (the sand is the same for
  // everybody, and the search is not for a frame): x, z every 25 m or so.
  // tools/militants-check.mjs --track prints it again and proves the one here.
  const OLD = [
    5397, 2585, 5395, 2558, 5395, 2531.5, 5395, 2505.5, 5395, 2479, 5395, 2453, 5395, 2426.5, 5395, 2400.5, 5400.5, 2375, 5422.5, 2353, 5439, 2329.5, 5451, 2305,
    5464.5, 2281.5, 5476, 2258, 5491, 2235, 5503, 2209.5, 5514, 2186, 5529.5, 2162.5, 5542, 2138, 5550, 2113.5, 5566, 2090.5, 5577, 2067, 5584, 2041.5, 5592, 2016.5,
    5602, 1992, 5611, 1967.5, 5616.5, 1942, 5622, 1915.5, 5626, 1890.5, 5626, 1864, 5626, 1838, 5628, 1811.5, 5633, 1786, 5633, 1760, 5642, 1734.5, 5652, 1710,
    5664, 1684.5, 5679.5, 1662, 5696.5, 1638.5, 5713, 1614.5, 5724, 1590, 5731, 1565, 5744, 1540.5, 5752, 1515, 5761, 1489.5, 5771, 1465, 5780, 1439.5, 5787, 1415,
    5797, 1390.5, 5808, 1367, 5823.5, 1343.5, 5839, 1320.5, 5854.5, 1298, 5866, 1272.5, 5878, 1248, 5891, 1225.5, 5899, 1201, 5907.5, 1175.5, 5917.5, 1151, 5926.5, 1126.5,
    5932, 1101, 5937, 1075.5, 5942, 1050.5, 5948, 1025, 5955, 999.5, 5962, 975, 5965, 949.5, 5969, 924.5, 5973.5, 899, 5976, 872.5, 5976, 846.5, 5976, 820,
    5976, 794, 5976, 767.5, 5976, 741.5, 5976, 715, 5976, 689, 5976, 662.5, 5976, 636.5, 5976, 610, 5983, 585, 5980.5, 558.5, 5959, 536.5, 5935, 520.5,
    5909, 519, 5882.5, 519, 5856.5, 519, 5830, 519, 5804, 519, 5777.5, 519, 5751.5, 519, 5726, 514, 5704, 492, 5682.5, 470, 5660.5, 448.5, 5638.5, 428,
    5614, 421, 5588, 421, 5561.5, 421, 5535.5, 421, 5509, 421, 5483, 421, 5456.5, 421, 5430.5, 421, 5404, 421, 5378, 421, 5351.5, 421, 5325.5, 421,
    5299, 421, 5273, 421, 5246.5, 421, 5220.5, 421, 5194, 421, 5168, 421, 5141.5, 421, 5115.5, 421, 5089, 421, 5063, 421, 5036.5, 421, 5010.5, 421,
    4984, 421, 4958, 421, 4931.5, 421, 4905.5, 421, 4879, 421, 4853, 421, 4826.5, 421, 4800.5, 421, 4774, 421, 4748, 421, 4721.5, 421, 4695.5, 421,
    4669, 421, 4643, 421, 4616.5, 421, 4590.5, 421, 4564, 421, 4539.5, 429, 4517.5, 451, 4496, 473, 4473, 491, 4447.5, 498, 4421.5, 499, 4399.5, 520,
    4377.5, 542, 4356, 564, 4334, 585.5, 4312, 607.5, 4290, 629.5, 4268.5, 651.5, 4246.5, 673, 4224.5, 695, 4202.5, 717, 4181, 739, 4159, 760.5, 4137, 782.5,
    4128, 807, 4117, 830.5, 4101, 854.5, 4099.5, 880.5, 4080, 903.5, 4065, 928, 4058.5, 953, 4051, 978.5, 4044, 1004, 4038, 1029.5, 4036.5, 1055.5, 4016.5, 1078.5,
    3994.5, 1100, 3974, 1122, 3974, 1148.5, 3974, 1174.5, 3965.5, 1197.5, 3940, 1205, 3915.5, 1214, 3894, 1236, 3872, 1257.5, 3848.5, 1274.5, 3826.5, 1296, 3804.5, 1318,
    3781, 1334.5, 3755.5, 1338, 3733, 1355, 3711, 1376.5, 3689, 1398.5, 3664.5, 1409.5, 3642.5, 1431, 3629, 1441];
  function oldTrack(search) {
    if (!search && S.old !== undefined) return S.old; S.old = null;
    if (!search && !CBZ.frontier && OLD.length) { const L = []; for (let i = 0; i + 3 < OLD.length; i += 2) { const n = Math.max(1, Math.round(Math.hypot(OLD[i + 2] - OLD[i], OLD[i + 3] - OLD[i + 1]) / 5)); for (let k = 0; k < n; k++) L.push({ x: OLD[i] + (OLD[i + 2] - OLD[i]) * k / n, z: OLD[i + 1] + (OLD[i + 3] - OLD[i + 1]) * k / n }); } L.push({ x: OLD[OLD.length - 2], z: OLD[OLD.length - 1] }); return (S.old = L); }
    if (!search) return null;
    const gas = CBZ.desertGas || (CBZ.frontier && CBZ.frontier.desertGas), c = S.camps[0]; if (!gas || !c || !c.road) return null;
    const N = graph().N, base = roadPath(gas, c.road); if (!base) return null; let len = 0; for (let i = 0; i + 1 < base.length; i++) len += Math.hypot(base[i + 1].x - base[i].x, base[i + 1].z - base[i].z);
    let end = null, bd = 1e9;                                                                             // 400 m of road past the junction, still going away from the pumps
    N.forEach(function (p) { const d = Math.hypot(p.x - c.road.x, p.z - c.road.z); if (Math.abs(d - 400) > 60 || Math.hypot(p.x - gas.x, p.z - gas.z) < Math.hypot(c.road.x - gas.x, c.road.z - gas.z) + 200) return; const e = Math.abs(d - 400); if (e < bd) { bd = e; end = p; } });
    if (!end) return null;
    const bar = []; S.camps.forEach(function (o) { bar.push({ x: o.x, z: o.z, r: 230 }); const b = o.group && o.group.block || (CBZ.militantRoad && CBZ.militantRoad._t.blockOf(o)); if (b) bar.push({ x: b.x, z: b.z, r: 230 }); });
    const near = N.filter(function (p) { return p.x > Math.min(gas.x, end.x) - 1700 && p.x < Math.max(gas.x, end.x) + 1700 && p.z > Math.min(gas.z, end.z) - 1700 && p.z < Math.max(gas.z, end.z) + 1700; });
    const L = MC.findPath({ x: gas.x - 6, z: gas.z + 26 }, end, { cell: 7, pad: 1300, bar: bar, cost: function (x, z) {
      const h0 = MC.ground(x, z); if (Math.max(Math.abs(MC.ground(x + 6, z) - h0), Math.abs(MC.ground(x - 6, z) - h0), Math.abs(MC.ground(x, z + 6) - h0), Math.abs(MC.ground(x, z - 6) - h0)) > 1.6) return 300;    // (never over a slip face: a way round it is a way nobody digs a truck out of)
      let d = 1e9, p = null; for (let i = 0; i < near.length; i++) { const e = (near[i].x - x) * (near[i].x - x) + (near[i].z - z) * (near[i].z - z); if (e < d) { d = e; p = near[i]; } } d = Math.sqrt(d);
      if (d > 420) return 0; if (d < 60) return 20; return duneBetween(p.x, MC.ground(p.x, p.z) + 1.5, p.z, x, MC.ground(x, z) + 1.4, z) ? 0 : 14; } });
    return (S.old = L && L.length > 20 ? L : null);
  }
  function oldTrackTick(P) {
    if (S.oldG || S.old === null) return; const gas = CBZ.desertGas || (CBZ.frontier && CBZ.frontier.desertGas); if (!gas || Math.hypot(P.x - gas.x, P.z - gas.z) > 520) return;
    const L = oldTrack(); if (L) S.oldG = MC.oldTrack(L, S.root);
  }

  // ---- THE TICK ----------------------------------------------------------------------------------------
  let acc = 0;
  function tick(dt) {
    if (!CFG.MILITANTS || !S.camps.length || !CBZ.game || CBZ.game.mode !== "city") return;
    S.t += dt; acc += dt;
    if (acc < 0.2) return;
    const step = acc; acc = 0;
    const P = CBZ.player && CBZ.player.pos; if (!P) return;
    for (let i = 0; i < S.camps.length; i++) {
      const c = S.camps[i];
      if (!c.place || c.dead) { if (c.dead && c.place && c.place.fire.lit && S.t - c.deadT > 90) { c.place.fire.lit = false; c.place.dead = true; MC.lights(c.place); } continue; }
      if (Math.hypot(P.x - c.x, P.z - c.z) < 460) think(c, step);
      else if (c.up) standDown(c);
    }
    walkerTick(step); oldTrackTick(P);
  }

  function reset() { S.camps.length = 0; S.road = S.graph = null; S.old = undefined; S.oldG = null; MC.reset(); W.on = false; W.ped = null; W.day = -9; W.post = null; }
  function buildAll(city) {
    if (!CFG.MILITANTS) return;
    reset();
    const root = S.root = (city && city.root) || CBZ.scene;
    MC.sites().forEach(function (site) {
      const c = camp(site); S.camps.push(c);
      const R = { minX: site.x - 40, maxX: site.x + 40, minZ: site.z - 40, maxZ: site.z + 40 };
      if (CBZ.sliceAt) { const j = CBZ.sliceAt(R, function () { stand(c, root); }, { name: "the Kites' camp, " + c.id }); if (j) j.noFree = true; }
      else stand(c, root);
    });
  }
  if (CBZ.addLandmass) CBZ.addLandmass(buildAll, 31.6);      // (after biome_desert.js: its ground and its height)
  if (CBZ.onUpdate) CBZ.onUpdate(41.95, tick);               // (after garrison.js moved the men)

  CBZ.militants = {
    enlist:recruit, member,
    ORG: ORG, NAME: MC.NAME, camps: S.camps, log: S.log, sees: sees, hold: hold, hurry: hurry, raise: raise, standDown: standDown, roads: roads, signOf: signOf, onRoad: onRoad, roadPath: roadPath, oldTrack: oldTrack,
    campAt: function (x, z, r) { return S.camps.find(function (c) { return Math.hypot(c.x - x, c.z - z) < (r || 40); }) || null; },
    on: function (fn) { S.fns.push(fn); },
    walker: W, _t: { S: S, CAST: CAST, think: think, tick: tick, buildAll: buildAll, station: station, want: want, part: part, duneBetween: duneBetween, along: along, stand: stand, clear: clear, bend: bend },
  };
})();
