/* ============================================================
   systems/nightsight.js — HOW LIT IS THIS SPOT, NOW. (Gang City, Frontier)

   Owner: "way smarter and better darkness which makes flashlights matter...
   see how making things realer makes other things matter more".

   WHAT WAS WRONG. The brain's sight test has always asked for the light on
   the thing it looks at (systems/brain.js lightAt), and city/basewatch.js even
   says "night shrinks every cone". It did not: the only answer ever published
   was the prison's (CBZ.sightScale), which is 1 in any other game and is not
   even built in the city. An officer saw a man in a black field at 2 a.m. at
   the full 48 metres, exactly as at noon, with a torch or without one.

   ONE QUESTION, ONE ANSWER, for the light on the screen and for every eye:

     CBZ.lightAt(x, z, y?)        0..1. 1 is daylight or right under a lamp;
                                  a lit street between lamps ~0.3; a field
                                  under a full moon ~0.25; under none ~0.02.
     CBZ.lightAt.why(x, z, y?)    the same, taken apart (a debug record).

   It is a rig of systems/fixtures.js (the prison's own machine: "any other
   game gets the same by declaring its own"), and what it adds up is what is
   really there:
     sky      daylight, or the moon by phase, height and cloud
     lamps    every street, town and base lamp and every lit ground-floor
              window that is BURNING, read off core/lodlights.js, which already
              holds one record per real lamp in the world and is told when one
              is shot out. So a dead lamp leaves a dark spot here because it
              left one there.
     town     the glow of many lamps together (what stops a side street off a
              lit avenue from being a field)
     rooms    inside a building at night the lights are on
     beams    the player's torch or phone, everybody else's
              (city/nighttorches.js), the headlights of every car near the eye
              (city/carlamps.js), the police helicopter's light

   WHO ASKS
     · every eye that goes through the brain (police noticing you, sentries,
       witnesses, staff): brain.perception.setLight, below. Range x 0.2 in
       true black, x 1 in any light; a lit torch in your hand is light on YOU.
     · a man already chasing you (systems/aitactics.js): CBZ.nightTrack, a
       softer price, so breaking away into the dark works but is not free.
     · the picture: core/lights.js place.{town, room, lit} (the city's ambient
       and the eye's adaptation) come from here, eased, once a frame.
     · systems that want night to be dangerous: ask lightAt(x, z) < 0.15.

   By day nothing here runs but one early return. No per-frame allocation: the
   lamps sit in typed arrays in a 24 m grid, rebuilt (at most once a second)
   only when the list of lamps changes.
   Check: node tools/night-check.mjs
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.fixtures || CBZ.lightAt) return;
  const g = CBZ.game;
  const rig = CBZ.lightRig;

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function smooth(a, b, x) { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); }
  function city() { return !!(g && g.mode === "city"); }

  /* ================================================================ THE LAMPS
     A lamp's own numbers by what kind of light it is (the group it was filed
     under in core/lodlights.js). r: how far along the ground it still shows
     you a man; v: how lit he is under it. Runway lights, tower beacons and
     windows above the ground floor light nothing you stand on. */
  const CELL = 24;
  const L = { ver: -1, n: 0, cap: 0, x: null, y: null, z: null, r: null, v: null, next: null, heads: new Map(), glow: new Map(), at: -1e9 };
  function grow(n) {
    let c = Math.max(256, L.cap);
    while (c < n) c *= 2;
    if (c === L.cap) return;
    for (const k of ["x", "y", "z", "r", "v"]) { const a = new Float32Array(c); if (L[k]) a.set(L[k]); L[k] = a; }
    const nx = new Int32Array(c); if (L.next) nx.set(L.next); L.next = nx;
    L.cap = c;
  }
  function ckey(ix, iz) { return (ix + 32768) * 65536 + (iz + 32768); }
  // the ground under a point, to tell a shop window from a ninth-floor one
  function groundY(x, z) {
    const A = CBZ.city && CBZ.city.arena;
    if (A && typeof A.groundHeightAt === "function") { const y = +A.groundHeightAt(x, z); if (y === y) return y; }
    return 0;
  }
  function addLamp(key, x, y, z, size, gain, blink) {
    if (blink) return;                                      // a beacon, not a lamp
    let r, v, lamp = 0;
    if (key === "city-lamps" || key.lastIndexOf("town-lamps", 0) === 0) { r = key === "city-lamps" ? 19 : 16; v = 0.95; lamp = 1; }
    else if (key.charCodeAt(0) === 112 && key.lastIndexOf("panes:", 0) === 0) {      // "panes:"
      const h = y - groundY(x, z);
      if (h > 4.2 || h < -1) return;
      r = 6.5; v = 0.42; lamp = 0.12;
    } else return;
    put(x, y, z, r, v, lamp);
  }
  function put(x, y, z, r, v, lamp) {
    grow(L.n + 1);
    const i = L.n++;
    L.x[i] = x; L.y[i] = y; L.z[i] = z; L.r[i] = r; L.v[i] = v;
    const k = ckey(Math.floor(x / CELL), Math.floor(z / CELL));
    const h = L.heads.get(k);
    L.next[i] = h == null ? -1 : h;
    L.heads.set(k, i);
    L.glow.set(k, (L.glow.get(k) || 0) + lamp);
  }
  function lamps() {
    const LL = CBZ.lodLights;
    if (!LL || !LL.each || LL.version === L.ver) return;
    const now = CBZ.now || 0;
    // a town streaming in files dozens of groups over a few seconds: read once
    // a second (a shot-out lamp is dark within that second)
    if (now - L.at < 1000 && now >= L.at && L.n) return;
    L.at = now; L.ver = LL.version; L.n = 0;
    L.heads.clear(); L.glow.clear();
    LL.each(addLamp);
    for (let i = 0; i < fronts.length; i++) { const F = fronts[i]; put(F.x, F.y, F.z, F.r, F.v, 0.2); }
  }
  // the lit shop fronts (city/shopglow.js): the wash each throws on its pavement
  let fronts = [];
  // the lamps strike with the dusk (core/daynight.js nightAmount, the same ramp props.js lights them on)
  function burning() { return clamp01(((CBZ.nightAmount || 0) - 0.08) / 0.4); }

  // light off the lamps on (x, z): each one alone, then together (two half
  // lights are more than one, never more than all)
  let nearestLamp = 1e9;
  function lampLevel(x, z, y) {
    lamps();
    let dark = 1, near = 1e9;
    const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL);
    for (let i = ix - 1; i <= ix + 1; i++) for (let j = iz - 1; j <= iz + 1; j++) {
      let k = L.heads.get(ckey(i, j));
      while (k != null && k >= 0) {
        const dx = x - L.x[k], dz = z - L.z[k], d2 = dx * dx + dz * dz, r = L.r[k];
        if (d2 < near && L.v[k] > 0.5) near = d2;
        if (d2 < r * r && (y == null || (y < L.y[k] + 2 && y > L.y[k] - 16))) {
          const t = 1 - Math.sqrt(d2) / r;
          dark *= 1 - L.v[k] * Math.min(1, t * (0.55 + 1.35 * t));
        }
        k = L.next[k];
      }
    }
    nearestLamp = Math.sqrt(near);
    return 1 - dark;
  }
  /* A TOWN'S GLOW, 0..1: how thick the lamps are within a couple of blocks.
     Read off the grid's cell sums, blended between cells, so it has no edge
     you could walk across. */
  function townGlow(x, z) {
    lamps();
    const fx = x / CELL - 0.5, fz = z / CELL - 0.5, ix = Math.floor(fx), iz = Math.floor(fz), tx = fx - ix, tz = fz - iz;
    let n = 0;
    for (let i = -2; i <= 3; i++) {
      const wx = i === -2 ? 1 - tx : i === 3 ? tx : 1;
      for (let j = -2; j <= 3; j++) {
        const c = L.glow.get(ckey(ix + i, iz + j));
        if (c) n += c * wx * (j === -2 ? 1 - tz : j === 3 ? tz : 1);
      }
    }
    return 1 - Math.exp(-n / 9);
  }

  /* ================================================================ INDOORS
     city/citynav.js knows every lot building's footprint. Inside one, at night,
     the lights are on (city/fitout.js lights every room it draws after dark);
     on its roof you are outside. */
  /* Not every room is on a lot (the White House, a base's barracks, a motel, a
     bunker), so where YOU stand is also asked of the world itself: a ceiling
     within reach overhead and walls on at least three sides. A bridge, a
     canopy or a tree is a roof with no walls: outdoors. Five short rays, three
     times a second, and only at night. */
  const YOU = { x: 1e9, y: 0, z: 1e9, in: false };
  let ray = null;
  function hits(ox, oy, oz, dx, dy, dz, far) {
    const blk = CBZ.losBlockers, TH = window.THREE;
    if (!blk || !blk.length || !TH || !TH.Raycaster) return false;
    if (!ray) ray = new TH.Raycaster();
    ray.ray.origin.set(ox, oy, oz); ray.ray.direction.set(dx, dy, dz); ray.near = 0; ray.far = far;
    const h = CBZ.losRaycast ? CBZ.losRaycast(ray, blk) : ray.intersectObjects(blk, false);
    return !!(h && h.length);
  }
  function enclosed(x, y, z) {
    if (!hits(x, y + 1.5, z, 0, 1, 0, 9)) return false;
    let n = 0;
    if (hits(x, y + 1.3, z, 1, 0, 0, 16)) n++;
    if (hits(x, y + 1.3, z, -1, 0, 0, 16)) n++;
    if (hits(x, y + 1.3, z, 0, 0, 1, 16)) n++;
    if (n < 3 && hits(x, y + 1.3, z, 0, 0, -1, 16)) n++;
    return n >= 3;
  }
  function indoors(x, z, y) {
    if (YOU.in && Math.abs(x - YOU.x) < 3 && Math.abs(z - YOU.z) < 3 && (y == null || Math.abs(y - YOU.y) < 3)) return true;
    const N = CBZ.cityNav;
    if (!N || !N.indoorLotAt) return false;
    const lot = N.indoorLotAt(x, z);
    if (!lot || !lot.building) return false;
    const b = lot.building;
    if (y != null && b.h > 0 && y > (Number.isFinite(b.oy) ? b.oy : 0) + b.h - 0.6) return false;
    return !b.park && !b._down;
  }

  /* ================================================================ THE BEAMS
     A beam record: { on, ox, oz (the lens), x, z (where it lands), wall,
     reach, cos (half-angle), oy? }. Anybody who throws light files his once
     (CBZ.nightSight.beam(rec)) and keeps it up to date. */
  const beams = [];
  function inBeam(B, x, z, y) {
    if (!B || !B.on) return false;
    const px = x - B.ox, pz = z - B.oz, d2 = px * px + pz * pz;
    if (d2 > B.reach * B.reach) return false;
    if (y != null && B.oy != null && Math.abs(y + 1 - B.oy) > 5 + 0.12 * Math.sqrt(d2)) return false;
    const bx = B.x - B.ox, bz = B.z - B.oz, bl = Math.sqrt(bx * bx + bz * bz);
    if (bl < 0.6) return d2 < 4;                                           // straight down: the pool at his feet
    // a wall ends it; on open ground it runs on past where its middle lands
    if (B.wall && d2 > (bl + 0.8) * (bl + 0.8)) return false;
    return px * bx + pz * bz > B.cos * Math.sqrt(d2) * bl;
  }
  const HEAD_REACH = 34, HEAD_COS = Math.cos(0.42);
  function inHeadlights(x, z) {
    const cars = CBZ.cityCars;
    if (!cars) return false;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || !c._lampsOn || !c.pos) continue;
      const dx = x - c.pos.x, dz = z - c.pos.z, d2 = dx * dx + dz * dz;
      if (d2 > HEAD_REACH * HEAD_REACH || d2 < 0.01) continue;
      const f = dx * Math.sin(c.heading) + dz * Math.cos(c.heading);
      if (f > 1 && f * f > HEAD_COS * HEAD_COS * d2) return true;
    }
    return false;
  }
  // who holds a torch is the brightest thing in a black yard (the player's own
  // is systems/fixtures.js's own rule)
  function litByBeam(x, z) {
    const y = askY;
    const F = CBZ.playerFlashlight && CBZ.playerFlashlight.beam;
    if (F && inBeam(F, x, z, y)) return true;
    for (let i = 0; i < beams.length; i++) {
      const B = beams[i];
      if (!B.on) continue;
      const hx = x - B.ox, hz = z - B.oz;
      if (hx * hx + hz * hz < 2.25 || inBeam(B, x, z, y)) return true;
    }
    if (inHeadlights(x, z)) return true;
    const P = CBZ.player && CBZ.player.pos;
    if (P && CBZ.cityChopperPaints && Math.abs(P.x - x) < 0.6 && Math.abs(P.z - z) < 0.6) {
      try { if (CBZ.cityChopperPaints()) return true; } catch (e) {}
    }
    return false;
  }

  /* ================================================================ THE RIG */
  // the sky as an eye uses it: the day's own curve, and after it the moon
  function moonNow() {
    const up = +CBZ.sunHeight, W = CBZ.weather;
    if (!rig || !rig.moonLight || !(up < 0)) return 0;
    return rig.moonLight(up, W && W.overcast > 0 ? Math.min(1, W.overcast) : 0);
  }
  function sky() { return Math.max(CBZ.fixtures.daySky(), 0.02 + 0.23 * moonNow()); }
  let askY = null;                       // the height the question was asked at (the rig speaks x, z)
  const MIN_SIGHT = 0.20;                // what is left of a man's range in true black
  const RIG = CBZ.fixtures.rig("city", {
    enabled: city,
    sky: sky,
    outdoor: function (x, z, L0) {
      const on = burning();
      if (on <= 0) return 0;
      if (indoors(x, z, askY)) return 0.92 * on;
      const near = lampLevel(x, z, askY);
      // the glow adds to the moon; a lamp drowns both
      return Math.max(near * on, Math.min(0.42, L0 + 0.20 * townGlow(x, z) * on));
    },
    lit: litByBeam,
    minSight: MIN_SIGHT,
  });

  function lightAt(x, z, y) {
    askY = y == null ? null : y;
    let v = RIG.level(x, z);
    if (v < 0.95 && city()) {
      if (litByBeam(x, z)) v = 0.95;
      else {
        const P = CBZ.player;
        if (P && P.flashlightOn && P.pos) { const dx = x - P.pos.x, dz = z - P.pos.z; if (dx * dx + dz * dz < 2.25) v = 0.95; }
      }
    }
    askY = null;
    return v;
  }
  lightAt.why = function (x, z, y) {
    askY = y == null ? null : y;
    const lamp = lampLevel(x, z, askY), near = nearestLamp;
    const out = { level: 0, sky: sky(), moon: moonNow(), burning: burning(), lamp: lamp, nearestLamp: near < 1e4 ? near : null,
      town: townGlow(x, z), indoors: indoors(x, z, askY), beam: litByBeam(x, z), headlights: inHeadlights(x, z), lamps: L.n };
    out.level = lightAt(x, z, y);
    return out;
  };
  CBZ.lightAt = lightAt;

  // a sensor's range, for a thing at (x, z). The brain asks with the target's
  // place only; the player's own height is known when it is him.
  function scale(obs, x, z) {
    const P = CBZ.player && CBZ.player.pos;
    askY = P && Math.abs(P.x - x) < 0.05 && Math.abs(P.z - z) < 0.05 ? P.y : null;
    const v = RIG.scale(obs, x, z);
    askY = null;
    return v;
  }
  // a man who already has you: half the price (he knows where to look)
  CBZ.nightTrack = function (obs, x, z) { return city() ? 0.5 + 0.5 * scale(obs, x, z) : 1; };

  // THE BRAIN'S LIGHT. The prison keeps its own rig (CBZ.sightScale).
  const P0 = CBZ.brain && CBZ.brain.perception;
  if (P0 && P0.setLight) P0.setLight(function (obs, x, z) {
    if (city()) return scale(obs, x, z);
    return CBZ.sightScale ? CBZ.sightScale(obs, x, z) : 1;
  });

  /* ================================================================ THE PICTURE
     What core/lights.js and core/gfx.js need to know about where the eye is.
     Asked ten times a second, eased every frame: walking out of a lit town is
     a minute of road, not a switch. */
  const want = { town: 0, room: 0, lit: 0 };
  let askT = 0, roomT = 0;
  if (rig && rig.place && CBZ.onAlways) CBZ.onAlways(1.9, function (dt) {
    const pl = rig.place;
    if (!city() || !(rig.nightWeight(+CBZ.sunHeight || 0) > 0 || (CBZ.nightAmount || 0) > 0.05)) {
      if (pl.town || pl.room || pl.lit) pl.town = pl.room = pl.lit = 0;
      askT = 0; YOU.in = false;
      return;
    }
    const P = CBZ.player && CBZ.player.pos, C = CBZ.camera && CBZ.camera.position;
    if (!P || !C) return;
    dt = dt > 0 ? Math.min(dt, 0.25) : 0;
    const first = askT === 0;
    askT -= dt; roomT -= dt;
    if (roomT <= 0) {
      roomT = 0.33;
      YOU.x = P.x; YOU.y = P.y; YOU.z = P.z;
      YOU.in = !(CBZ.player.driving || CBZ.player._aircraft) && enclosed(P.x, P.y, P.z);
    }
    if (askT <= 0) {
      askT = 0.1;
      const on = burning();
      // the eye on foot is the body's; a lens off on its own (a photo, the
      // sky, a drone) is where the lens is
      const far = Math.abs(P.x - C.x) + Math.abs(P.z - C.z) > 60;
      const x = far ? C.x : P.x, z = far ? C.z : P.z, y = far ? C.y : P.y;
      const high = Math.max(0, C.y - groundY(x, z) - 30) / 220;         // the glow is down there, not up here
      const lamp = lampLevel(x, z, null), near = nearestLamp;
      want.room = far ? 0 : indoors(x, z, y) ? on : 0;
      // an alley, a yard, a park between lit streets gets a third of the
      // glow: it stands in the shadow of everything round it
      want.town = on * townGlow(x, z) * (0.34 + 0.66 * smooth(34, 12, near)) * (1 - clamp01(high));
      const beam = CBZ.playerFlashlight && CBZ.playerFlashlight.beam;
      want.lit = Math.max(lamp * on, want.town * 0.12, beam && beam.on ? (beam.kind === "phone" ? 0.22 : 0.36 + 0.36 * clamp01(1 - beam.at / 14)) : 0);
      if (want.lit < 0.6 && litByBeam(x, z)) want.lit = Math.max(want.lit, 0.4);
    }
    const kT = first ? 1 : Math.min(1, dt * 1.1), kR = first ? 1 : Math.min(1, dt * 5);
    pl.town += (want.town - pl.town) * kT;
    pl.room += (want.room - pl.room) * kR;
    pl.lit += (want.lit - pl.lit) * kR;
  });

  CBZ.nightSight = {
    rig: RIG,
    beams: beams,
    beam: function (rec) { if (rec && beams.indexOf(rec) < 0) beams.push(rec); return rec; },
    drop: function (rec) { const i = beams.indexOf(rec); if (i >= 0) { beams[i] = beams[beams.length - 1]; beams.pop(); } },
    shopfronts: function (list) { fronts = list || []; L.ver = -1; L.at = -1e9; },
    inBeam: inBeam,
    inHeadlights: inHeadlights,
    lampLevel: lampLevel,
    townGlow: townGlow,
    indoors: indoors,
    minSight: MIN_SIGHT,
    audit: function () {
      const P = CBZ.player && CBZ.player.pos;
      return { lamps: L.n, cells: L.heads.size, beams: beams.length, place: rig ? rig.place : null, here: P ? lightAt.why(P.x, P.z, P.y) : null };
    },
  };
})();
