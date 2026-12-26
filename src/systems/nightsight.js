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
    else if (key.lastIndexOf("estate-lanterns", 0) === 0) { r = 7; v = 0.80; lamp = 0.3; }      // a lantern beside a door (city/shopglow.js)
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
  // (the first dusk would read all of them in the frame it falls in, 7 ms: behind the card)
  if (CBZ.beforePlay) CBZ.beforePlay(function () { if (city()) lamps(); });
  // the lit shop fronts (city/shopglow.js): the wash each throws on its pavement
  let fronts = [];
  // the lamps strike with the dusk (core/daynight.js nightAmount, the same ramp props.js lights them on)
  // the lamps of the town, and what they throw up into the sky: gone in a blackout (core/daynight.js). A fire is not a lamp
  function lampsUp() { return 1 - (CBZ.blackoutNow || 0); }
  function burning() { return clamp01(((CBZ.nightAmount || 0) - 0.08) / 0.4); }

  // light off the lamps on (x, z): each one alone, then together (two half
  // lights are more than one, never more than all)
  let nearestLamp = 1e9;
  function lampLevel(x, z, y) {
    lamps();
    const up = lampsUp(); let dark = 1, near = 1e9;
    const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL);
    for (let i = ix - 1; i <= ix + 1; i++) for (let j = iz - 1; j <= iz + 1; j++) {
      let k = L.heads.get(ckey(i, j));
      while (k != null && k >= 0) {
        const dx = x - L.x[k], dz = z - L.z[k], d2 = dx * dx + dz * dz, r = L.r[k];
        if (d2 < near && L.v[k] > 0.5) near = d2;
        if (d2 < r * r && (y == null || (y < L.y[k] + 2 && y > L.y[k] - 16))) {
          const t = 1 - Math.sqrt(d2) / r;
          dark *= 1 - up * L.v[k] * Math.min(1, t * (0.55 + 1.35 * t));
        }
        k = L.next[k];
      }
    }
    nearestLamp = Math.sqrt(near);
    if (CBZ.bigFlame) dark *= 1 - CBZ.bigFlame.level(x, z, y);       // a gas flare, a burning tank (city/flare.js)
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
    return (1 - Math.exp(-n / 9)) * lampsUp();
  }

  /* ================================================================ INDOORS
     Inside a building, at night, the lights are on; on its roof you are outside.
     Two answers, and either is enough:

     THE FOOTPRINT, of every building there is. It was asked of city/citynav.js,
     which takes one picture of the core city's lots the first time anybody asks:
     the Mansion, the Capitol, the outer districts and every town raised later
     were not in it, and at night their rooms were the open street, a visitor two
     metres off under a burning chandelier a black shape. This list is every lot
     the arena has, and it is taken again when there are more of them. With it
     the rooms whose builders keep a record of their own and no building size: an
     airfield's terminal (its halls are longer than any ray), a motel's rooms.

     THE ROOM ITSELF, where YOU stand: not everything with rooms is on a lot (a
     bunker, a motel, a barracks, a hangar). A lid overhead and walls on at least
     three sides, by the camera's own measure (systems/camera.js clearDist: the
     sight list, the solid walls and slabs, and the lids only a lens knows; the
     sight list alone has no ceiling for most rooms). A bridge, a canopy or a
     tree is a roof with no walls: outdoors. Whoever is between the same walls as
     you is in the same light. Five short rays, three times a second, at night. */
  const LOTS = { of: null, n: -1, at: 0, grid: new Map() }, LC = 48;
  function lotLists(A) { const X = A.annex || {}; return [A.lots, A.shopLots, A.homeLots, X.lots, X.shopLots, X.homeLots]; }
  function putRoom(r) {      // { b, l: its lot, x0..z1, y0, y1, has?(x, z, y) }
    for (let cx = Math.floor(r.x0 / LC); cx <= Math.floor(r.x1 / LC); cx++) for (let cz = Math.floor(r.z0 / LC); cz <= Math.floor(r.z1 / LC); cz++) {
      const k = cx * 100003 + cz, c = LOTS.grid.get(k); if (c) c.push(r); else LOTS.grid.set(k, [r]);
    }
  }
  // a room by two opposite corners in the world, floor and lid
  function putCorners(b, p, q, y0, y1) { if (p && q) putRoom({ b: b, x0: Math.min(p.x, q.x), x1: Math.max(p.x, q.x), z0: Math.min(p.z, q.z), z1: Math.max(p.z, q.z), y0: y0, y1: y1 }); }
  // a terminal: its plan is in the field's own metres, and a field may lie crooked
  function putTerminal(ap) {
    const p = ap.terminal.plan, g = Number.isFinite(ap.y) ? ap.y : 0, c = [[p.x0, p.z0], [p.x1, p.z0], [p.x0, p.z1], [p.x1, p.z1]].map(function (q) { return ap.toWorld(q[0], q[1]); });
    const X = c.map(function (q) { return q.x; }), Z = c.map(function (q) { return q.z; });
    putRoom({ b: ap, x0: Math.min.apply(0, X), x1: Math.max.apply(0, X), z0: Math.min.apply(0, Z), z1: Math.max.apply(0, Z), y0: g - 1, y1: g + (ap.terminal.eave || 9) + 2,
      has: function (x, z) { const l = ap.toLocal(x, z); return l.lx > p.x0 && l.lx < p.x1 && l.lz > p.z0 && l.lz < p.z1; },
      box: function () { const m = ap.toWorld((p.x0 + p.x1) / 2, (p.z0 + p.z1) / 2), a = +ap.yaw || 0; return { cx: m.x, cz: m.z, c: Math.cos(a), s: Math.sin(a), hx: (p.x1 - p.x0) / 2 + 0.3, hz: (p.z1 - p.z0) / 2 + 0.3, y0: g - 1, y1: g + (ap.terminal.eave || 9) + 8 }; } });
  }
  // a motel: raised and struck as you come and go in Frontier, so what stands on its lot is asked at the time
  function putMotel(l) {
    const b = l.building, h = Math.max(l.w || 0, l.d || 0, 60) / 2 + 6;
    putRoom({ b: b, l: l, x0: l.cx - h, x1: l.cx + h, z0: l.cz - h, z1: l.cz + h, y0: -1e9, y1: 1e9, has: function (x, z, y) {
      return !!unitAt(x, z, y);
    }, box: function (x, z, y) { return unitAt(x, z, y); } });
    // the room of it you are in, as a box
    function unitAt(x, z, y) {
      const M = b.motelOf; if (!M) return null;
      const U = CBZ.motelKit && CBZ.motelKit.U, hx = (U && U.HX || 2.15) + 0.1, hz = (U && U.HZ || 3.8) + 0.1, B = M.bays || [], o = M.office && M.office.room;
      for (let i = 0; i < B.length; i++) { const r = B[i], ax = Math.abs(x - r.x), az = Math.abs(z - r.z); if ((r.nz ? ax < hx && az < hz : ax < hz && az < hx) && (y == null || y > r.gy - 0.6 && y < r.gy + 2.6)) return { cx: r.x, cz: r.z, hx: r.nz ? hx : hz, hz: r.nz ? hz : hx, y0: r.gy - 0.5, y1: r.gy + 2.9 }; }
      return o && (x - o.a.x) * (x - o.b.x) < 0 && (z - o.a.z) * (z - o.b.z) < 0 && (y == null || y < (M.gy || 0) + 3) ? { cx: (o.a.x + o.b.x) / 2, cz: (o.a.z + o.b.z) / 2, hx: Math.abs(o.a.x - o.b.x) / 2 + 0.1, hz: Math.abs(o.a.z - o.b.z) / 2 + 0.1, y0: (M.gy || 0) - 0.5, y1: (M.gy || 0) + 3.2 } : null;
    }
  }
  function takeLots(A) {
    const now = CBZ.now || 0;
    if (LOTS.of === A && now - LOTS.at < 2000 && now >= LOTS.at) return;
    LOTS.at = now;
    const lists = lotLists(A), fields = (CBZ.airports || []).filter(function (ap) { return ap.terminal && ap.terminal.plan && ap.toLocal; }); let n = fields.length * 100000;
    for (let i = 0; i < lists.length; i++) if (Array.isArray(lists[i])) n += lists[i].length;
    if (LOTS.of === A && LOTS.n === n) return;
    LOTS.of = A; LOTS.n = n; LOTS.grid.clear();
    const seen = new Set();
    for (let i = 0; i < lists.length; i++) if (Array.isArray(lists[i])) for (const l of lists[i]) {
      const b = l && l.building; if (!b || seen.has(b)) continue;
      seen.add(b);
      if (b.motel || b.motelOf) putMotel(l);
      if (b.room) putCorners(b, b.room.a, b.room.b, -2, 6);
      if (!(b.w > 0 && b.d > 0)) continue;
      const x = Number.isFinite(b.ox) ? b.ox : l.cx, z = Number.isFinite(b.oz) ? b.oz : l.cz; if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
      putRoom({ b: b, l: l, x0: x - b.w / 2 + 0.4, x1: x + b.w / 2 - 0.4, z0: z - b.d / 2 + 0.4, z1: z + b.d / 2 - 0.4, y0: -1e9, y1: b.h > 0 ? (Number.isFinite(b.oy) ? b.oy : 0) + b.h - 0.6 : 1e9 });
    }
    fields.forEach(putTerminal);
  }
  /* A ROOM ITS BUILDER SAYS SOMETHING ABOUT (NS.room): { x0, x1, z0, z1, y0, y1, dark, gone? }. Walls and a lid
     are a lit room to everybody here, and a magazine under four metres of earth was as bright as an office. */
  const OWN = [];
  function ownRoom(x, z, y) { for (let i = 0; i < OWN.length; i++) { const r = OWN[i]; if (!r.gone && x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1 && (y == null || y > r.y0 && y < r.y1)) return r; } return null; }
  // the record of the building round this spot, or null
  function houseAt(x, z, y) {
    const A = CBZ.city && CBZ.city.arena; if (!A) return null;
    const own = OWN.length ? ownRoom(x, z, y) : null; if (own) return own;
    takeLots(A);
    const c = LOTS.grid.get(Math.floor(x / LC) * 100003 + Math.floor(z / LC));
    if (c) for (let i = 0; i < c.length; i++) {
      const r = c[i];
      if (x < r.x0 || x > r.x1 || z < r.z0 || z > r.z1 || r.b.park || r.b._down) continue;
      if (y != null && (y < r.y0 || y > r.y1) || r.has && !r.has(x, z, y)) continue;
      return r;
    }
    // a suburb's house, a terrace: painted until you walk up to it, then a building like any other (city/house_metro.js,
    // city/metro_walkin.js), a dozen at most, perhaps on a street that lies crooked
    const XL = CBZ.structure && CBZ.structure.extraLots;
    if (XL) for (let i = 0; i < XL.length; i++) {
      const l = XL[i], b = l && l.building; if (!b || b._down || !(b.w > 0 && b.d > 0) || !Number.isFinite(b.ox) || !within(l, { x: x, z: z })) continue;
      const oy = Number.isFinite(b.oy) ? b.oy : 0; if (y != null && b.h > 0 && y > oy + b.h - 0.6) continue;
      const a = +b.frameYaw || 0; return { b: b, l: l, x0: b.ox - b.w / 2, x1: b.ox + b.w / 2, z0: b.oz - b.d / 2, z1: b.oz + b.d / 2, y0: oy - 1.5, y1: oy + (b.h || 6), turned: a,
        box: function () { return { cx: b.ox, cz: b.oz, c: Math.cos(a), s: Math.sin(a), hx: b.w / 2 + 0.05, hz: b.d / 2 + 0.05, y0: oy - 1.5, y1: oy + (b.h || 6) + 1 }; } };
    }
    return null;
  }
  function inBuilding(x, z, y) { return !!houseAt(x, z, y); }

  const YOU = { x: 1e9, y: 0, z: 1e9, in: false, lid: 0, x0: 0, x1: 0, z0: 0, z1: 0 };
  const LID = 22, WALL = 26;                 // m: a rotunda, a hangar, a hall
  let ray = null;
  // how far you can go that way before something stops you, up to `far`
  function open(ox, oy, oz, dx, dy, dz, far) {
    if (CBZ.camClearDist) return CBZ.camClearDist(ox, oy, oz, ox + dx * far, oy + dy * far, oz + dz * far, 0.02);
    const blk = CBZ.losBlockers, TH = window.THREE;
    if (!blk || !blk.length || !TH || !TH.Raycaster) return far;
    if (!ray) ray = new TH.Raycaster();
    ray.ray.origin.set(ox, oy, oz); ray.ray.direction.set(dx, dy, dz); ray.near = 0; ray.far = far;
    const h = CBZ.losRaycast ? CBZ.losRaycast(ray, blk) : ray.intersectObjects(blk, false);
    return h && h.length ? h[0].distance : far;
  }
  function enclosed(x, y, z, out) {
    const lid = open(x, y + 1.5, z, 0, 1, 0, LID); if (lid > LID - 0.1) return false;
    const e = y + 1.3, a = open(x, e, z, 1, 0, 0, WALL), b = open(x, e, z, -1, 0, 0, WALL), c = open(x, e, z, 0, 0, 1, WALL), d = open(x, e, z, 0, 0, -1, WALL), M = WALL - 0.1;
    if ((a < M) + (b < M) + (c < M) + (d < M) < 3) return false;
    if (out) { out.x0 = x - b - 0.3; out.x1 = x + a + 0.3; out.z0 = z - d - 0.3; out.z1 = z + c + 0.3; out.lid = y + 1.5 + lid + 0.3; }
    return true;
  }
  /* IS ANYBODY'S LIGHT ON. Where people are, or a place is staffed, it is: a shop,
     a block of flats, an office, a ministry, a base, a motel. Two kinds of house
     are dark at night, and a torch is what you see by in them:
       · somebody else's house with nobody up in it. Whoever sleeps, sleeps in the
         dark; whoever walks in puts the light on, and finds you in it. Your own
         is lit when you come home.
       · one with no power: a derelict nobody holds, or a building so badly hit
         that its floors are going (city/structural.js CRITICAL, or half its
         strength gone).
     Asked for the building YOU are in only: anybody else who is asked about is
     himself the somebody who has the light on. */
  const HERE = { r: null, f: null, y: 0, on: true };      // f: the flat of it, in a block (city/household.js)
  // the box the room's light fills (core/renderer.js cbzRoom): the building's own, or the room measured round you, whose
  // walls are only the nearest ones (so its edge is soft, and the next room is not cut off with a knife)
  const BOX = { cx: 0, cz: 0, c: 1, s: 0, hx: 0, hz: 0, y0: 0, y1: 0, soft: 0 };
  function setBox(y) {
    const r = HERE.r;
    if (r) {
      const q = r.box ? r.box(HERE.x, HERE.z, y) : null; if (q) return Object.assign(BOX, { c: 1, s: 0, soft: 0.1 }, q);
      const b = r.b, oy = Number.isFinite(b.oy) ? b.oy : 0; return Object.assign(BOX, { cx: (r.x0 + r.x1) / 2, cz: (r.z0 + r.z1) / 2, c: 1, s: 0, hx: (r.x1 - r.x0) / 2 + 0.45, hz: (r.z1 - r.z0) / 2 + 0.45, y0: r.y0 > -1e8 ? r.y0 : oy - 1.5, y1: r.y1 < 1e8 ? r.y1 + 0.7 : y + 6, soft: 0.1 });
    }
    return YOU.in ? Object.assign(BOX, { cx: (YOU.x0 + YOU.x1) / 2, cz: (YOU.z0 + YOU.z1) / 2, c: 1, s: 0, hx: (YOU.x1 - YOU.x0) / 2, hz: (YOU.z1 - YOU.z0) / 2, y0: y - 1, y1: YOU.lid, soft: 3 }) : null;
  }
  /* Through their windows: the three nearest houses whose rooms are fitted out (city/fitout.js: as far as their glass shows
     them) and lit. Their painted walls give off their own light; whoever stands in one, its doors and whatever else is plain
     did not, and from the path a lit living room had a black figure in it. Inside its outer walls only: the porch is still
     the night. (One was enough while a room stood from nine metres in; from across a street one looks into three shops.) */
  const PEEK = [0, 1, 2].map(function () { return { cx: 0, cz: 0, c: 1, s: 0, hx: 0, hz: 0, y0: 0, y1: 0, soft: 0.05 }; }), peeks = [], also = [];
  const SEEN = CBZ.roomVeil ? CBZ.roomVeil.far : 34;
  function peekBox() {
    const L = CBZ.fitoutLive ? CBZ.fitoutLive() : null; peeks.length = also.length = 0;
    if (L) for (let i = 0; i < L.length; i++) { const q = L[i]; if (q && q.b && q.b.w > 0 && q.b.d > 0 && Number.isFinite(q.b.ox) && !q.b._down && q.dist < SEEN && (!q.lot || lightsOn({ b: q.b, l: q.lot }))) peeks.push(q); }
    peeks.sort(function (a, b) { return a.dist - b.dist; });
    for (let i = 0; i < Math.min(3, peeks.length); i++) {
      const b = peeks[i].b, oy = Number.isFinite(b.oy) ? b.oy : 0, a = +b.frameYaw || 0;
      Object.assign(PEEK[i], { cx: b.ox, cz: b.oz, c: Math.cos(a), s: Math.sin(a), hx: b.w / 2 - 0.16, hz: b.d / 2 - 0.16, y0: oy - 0.3, y1: oy + (b.h || 4) - 0.1 }); if (i) also.push(PEEK[i]);
    }
    return peeks.length ? PEEK[0] : null;
  }
  function powered(l) {
    const b = l.building, S = CBZ.structure;
    if (b.abandoned && !b.gang) return false;
    if (CBZ.smokeBodies && CBZ.smokeBodies.powerless(b)) return false;      // (it burns: the current has gone)
    if (S && S.dark && S.dark(l)) return false;                 // (the block's power is out)
    if (S && S.state) { const q = S.state(l); if (q && (q.stage >= 4 || q.frac >= 0.5)) return false; }
    return true;
  }
  function within(l, p) { const b = l.building, x = Number.isFinite(b.ox) ? b.ox : l.cx, z = Number.isFinite(b.oz) ? b.oz : l.cz; const a = +b.frameYaw || 0, c = a ? Math.cos(a) : 1, s = a ? Math.sin(a) : 0, dx = p.x - x, dz = p.z - z; return Math.abs(dx * c - dz * s) < b.w / 2 - 0.4 && Math.abs(dx * s + dz * c) < b.d / 2 - 0.4; }
  function yours(l) {
    const h = l.building.home, H = CBZ.cityHome, s = CBZ.game && CBZ.game.citySpawnPoint;
    return !!(h && h.owned || H && H.hasKey && H.hasKey(l) || CBZ.cityOwnsLot && CBZ.cityOwnsLot(l) || s && within(l, s));
  }
  function someoneUp(l) {
    for (const list of [(CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds, CBZ.cityCops]) if (list) for (let i = 0; i < list.length; i++) {
      const a = list[i], p = a && a.pos; if (!p || a.dead || a.ko > 0 || a._propBed || a._propLie || a.inCar) continue;
      if (within(l, p)) return true;
    }
    return false;
  }
  // (a boarding house is a house by its plan and an inn by its use: it has its lights on)
  function aHouse(l) { const H = CBZ.cityHome, b = l.building; return !!b.home && !(b._house && b._house.use === "inn") && !!(b.isHouse || (H && H.isHouse ? H.isHouse(l) : (b.storeys || 9) <= 2)); }
  // (city/household.js is what its windows say to the street: the same answer in here)
  // (r is HERE.r: you are in it; else it is a room somebody looks into from the street, and a shop that has shut is dark)
  function lightsOn(r) { const l = r.l; if (!l) return !r.dark; if (!powered(l)) return false; if (HERE.f) return CBZ.household.flatLit(HERE.f); if (CBZ.household && CBZ.household.shopLit && CBZ.household.shopLit(l) === false) return false; if (!aHouse(l)) return true; return CBZ.household ? CBZ.household.lit(l) !== false : yours(l) || someoneUp(l); }

  function indoors(x, z, y) {
    if (YOU.in && (y == null || Math.abs(y - YOU.y) < 3) && (Math.abs(x - YOU.x) < 3 && Math.abs(z - YOU.z) < 3 || x > YOU.x0 && x < YOU.x1 && z > YOU.z0 && z < YOU.z1)) return true;
    const r = houseAt(x, z, y);
    if (r && CBZ.household && CBZ.household.switchedOff && CBZ.household.switchedOff(r.b,x,z,y)) return false;
    if (!r || HERE.on || r.b !== HERE.r.b) return !!r;
    const f = HERE.f; return f ? x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1 || f.own && !f.own(x, z, 0) || y != null && (y < f.y0 - 0.3 || y > f.y1) : y != null && Math.abs(y - HERE.y) >= 3;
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
      if (d2 > HEAD_REACH * HEAD_REACH) continue;
      if (d2 < 7) return true;                       // the car itself: whoever sits in it, or stands at its door, is seen by its own lamps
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
    if (askY != null && CBZ.hiding && CBZ.hiding.in()) return 0.03;            // (in a wardrobe, under a bed)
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
  /* BY DAY: is the eye under a roof? The open day's sun and shade (core/lights.js cityDay) are not a room's:
     indoors its light is what it was. Eased as an eye gets used to it, out of the door or in. */
  const DAY = { t: 0, on: 0, seen: false, you: { x: 0, y: 0, z: 0, x0: 0, x1: 0, z0: 0, z1: 0, lid: 0 } };
  function byDay(pl, dt) {
    if (!city()) { pl.inside = 0; DAY.seen = false; return; }
    const P = CBZ.player && CBZ.player.pos, C = CBZ.camera && CBZ.camera.position; if (!P || !C) return;
    dt = dt > 0 ? Math.min(dt, 0.25) : 0;
    if ((DAY.t -= dt) <= 0 || !DAY.seen) {
      DAY.t = 0.33;
      // the eye on foot is the body's; a lens off on its own is where the lens is
      const far = Math.abs(P.x - C.x) + Math.abs(P.z - C.z) > 60, x = far ? C.x : P.x, z = far ? C.z : P.z, y = far ? C.y - 1.5 : P.y;
      const out = !far && (CBZ.player.driving || CBZ.player._aircraft);
      DAY.on = houseAt(x, z, y) || !out && !far && enclosed(x, y, z, DAY.you) ? 1 : 0;
    }
    pl.inside += (DAY.on - pl.inside) * (DAY.seen ? Math.min(1, dt * 5) : 1); if (Math.abs(DAY.on - pl.inside) < 0.02) pl.inside = DAY.on;
    DAY.seen = true;
  }
  let askT = 0, roomT = 0;
  if (rig && rig.place && CBZ.onAlways) CBZ.onAlways(1.9, function (dt) {
    const pl = rig.place;
    if (!city() || !(rig.nightWeight(+CBZ.sunHeight || 0) > 0 || (CBZ.nightAmount || 0) > 0.05)) {
      if (pl.town || pl.room || pl.lit) pl.town = pl.room = pl.lit = 0;
      byDay(pl, dt);
      askT = 0; pl.roof = 0; pl.peek = pl.peeks = null; YOU.in = false; HERE.r = HERE.f = null; HERE.on = true; NS.unlit = 0;
      return;
    }
    const P = CBZ.player && CBZ.player.pos, C = CBZ.camera && CBZ.camera.position;
    if (!P || !C) return;
    dt = dt > 0 ? Math.min(dt, 0.25) : 0;
    if (+CBZ.sunHeight > 0) byDay(pl, dt);          // (the last of the sun is still the day's balance)
    const first = askT === 0;
    askT -= dt; roomT -= dt;
    if (roomT <= 0) {
      roomT = 0.33;
      YOU.x = P.x; YOU.y = P.y; YOU.z = P.z;
      const r = houseAt(P.x, P.z, P.y), onFoot = !(CBZ.player.driving || CBZ.player._aircraft);
      YOU.in = onFoot && !r && enclosed(P.x, P.y, P.z, YOU);      // (a footprint already answers: no rays)
      HERE.r = r; HERE.x = P.x; HERE.z = P.z; HERE.y = P.y; HERE.f = r && CBZ.household && CBZ.household.flatAt ? CBZ.household.flatAt(r.b, P, r.l) : null; HERE.on = !r || !onFoot || lightsOn(r);
      pl.roof = r || YOU.in ? 1 : 0;
      pl.peek = r || YOU.in || !onFoot || lampsUp() < 0.5 ? null : peekBox(); pl.peeks = pl.peek ? also : null;
      const bx = setBox(P.y); if (bx) pl.box = bx;                // (kept while the light fades: the eye leaves a room, the room stays where it is)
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
    const u = NS.unlit + ((HERE.on ? 0 : burning()) - NS.unlit) * kR; NS.unlit = u < 0.004 ? 0 : u;
    pl.lit += (want.lit - pl.lit) * kR;
  });

  const NS = CBZ.nightSight = {
    rig: RIG,
    unlit: 0,              // 0..1 you stand in a house at night with no light on
    beams: beams,
    beam: function (rec) { if (rec && beams.indexOf(rec) < 0) beams.push(rec); return rec; },
    // a room of your own: its light is off if you say so. Give the record back to `noRoom` when it is torn down
    room: function (r) { if (r && OWN.indexOf(r) < 0) { r.b = r.b || { room: true }; r.box = r.box || function () { return { cx: (r.x0 + r.x1) / 2, cz: (r.z0 + r.z1) / 2, hx: (r.x1 - r.x0) / 2, hz: (r.z1 - r.z0) / 2, y0: r.y0, y1: r.y1 }; }; OWN.push(r); } return r; },
    noRoom: function (r) { const i = OWN.indexOf(r); if (i >= 0) OWN.splice(i, 1); },
    drop: function (rec) { const i = beams.indexOf(rec); if (i >= 0) { beams[i] = beams[beams.length - 1]; beams.pop(); } },
    shopfronts: function (list) { fronts = list || []; L.ver = -1; L.at = -1e9; },
    inBeam: inBeam,
    inHeadlights: inHeadlights,
    lampLevel: lampLevel,
    townGlow: townGlow,
    indoors: indoors,                    // in a lit room
    inside: function (x, z, y) { return !!houseAt(x, z, y) || indoors(x, z, y); },      // under a roof, lit or not
    // a lot's own: has it power, is it one household's house, is it yours, is somebody awake in it (city/household.js)
    powered: powered, house: aHouse, yours: yours, someoneUp: someoneUp, within: within,
    currentRoom: function () { return HERE.f; },
    unlitBox: function () { return HERE.r && !HERE.on ? (HERE.f && powered(HERE.r.l) ? HERE.f : HERE.r) : null; },     // the building (or the flat) you stand in, when no light is on in it
    // why a spot counts as a room: "building" (a footprint), "walls" (what stands round it), or "" (tools/night-rooms-check.mjs)
    roomAt: function (x, z, y) { return inBuilding(x, z, y) ? "building" : enclosed(x, y || 0, z, null) ? "walls" : ""; },
    minSight: MIN_SIGHT,
    audit: function () {
      const P = CBZ.player && CBZ.player.pos;
      return { lamps: L.n, cells: L.heads.size, beams: beams.length, place: rig ? rig.place : null, here: P ? lightAt.why(P.x, P.z, P.y) : null };
    },
  };
})();
