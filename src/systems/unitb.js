/* ============================================================
   systems/unitb.js: THE DAY OF HOUSING UNIT B.

   Forty eight men sleep in Unit B (world/corridors.js draws their bunks,
   entities/ambientstate.js counts them, entities/crowd.js gives the near ones
   bodies). They were a crowd with nowhere to be: scattered over shops, the
   visiting room and the corridors at typed coordinates, walking straight lines
   at walls and at corridor doors that never opened for them. This file is
   where they live and what they do there:

     05:00  up, a stretch at the foot of the bunk, the unit wakes
     06:33  "Yard." Two lines down the west aisle, front pair at the door
     07:00  the line goes: north corridor, west corridor, the recreation
            gate. Each door on the way is opened from control as the front of
            the line comes to it and shuts behind the last man
     to 13:55  the yard: laps of the track in pairs, a run, sets on the pad,
            handball off the wall, a seat, talk
     15:00  the same walk home
     18:30  stood at the foot of the bunk, counted
     21:00  in it

   THE WALK is one line of points down the middle of the corridors. A man on it
   keeps his own file, a pace behind the man in front; he never plans, never
   meets a wall, and stops for a door that has not opened yet.

   IN A ROOM he goes by the room's own map: a few dozen standable points and
   which of them can see each other, made once from the real colliders. Every
   errand is a walk that exists before he sets off. One that stops getting
   anywhere for a second is dropped for another.

   CBZ.unitB     entities/crowd.js asks it what each man wants (drive), what his
                 body is doing (body), and tells it when he is knocked about
   CBZ.prisonMove.live()   a line is on the move (the corridor doors are held)
============================================================ */
(function () {
  "use strict";
  if (!window.CBZ) return;
  (window.CBZ.definePrison || function (n, f) { f(); })("systems/unitb.js", function () {
  const CBZ = window.CBZ, THREE = window.THREE, S = CBZ.ambient, UB = CBZ.prisonUnitB;
  if (!S || !S.total || !UB || !S.place) return;
  const N = S.total, ACT = S.ACTIVITY, PI = Math.PI, HALF = PI / 2;
  const DORM = 0, YARD = 1;
  const mix = (a, b, t) => a + (b - a) * t, c01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const rnd = Math.random, pick = (a) => a[(rnd() * a.length) | 0];
  const wrap = (a) => { while (a > PI) a -= 2 * PI; while (a < -PI) a += 2 * PI; return a; };
  const pose = () => CBZ.lifePose;
  function sfx(name, x, z, o) { if (CBZ.worldSfx) CBZ.worldSfx(name, x, z, o); }
  function near(x, z, r) { const p = CBZ.player && CBZ.player.pos; return !!p && (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z) < r * r; }
  function unseen(x, z) { return !CBZ.npcTransitionSafe || CBZ.npcTransitionSafe(x, z, { minDistance: 12, maxDistance: 90 }); }
  function raining() { const w = CBZ.weather; return !!(w && w.raining && w.kind !== "ash"); }

  /* ============================================================
     THE HOURS
     ============================================================ */
  const PART = {
    bed: { id: "bed", at: DORM }, wake: { id: "wake", at: DORM },
    lineout: { id: "lineout", at: DORM, line: 1, gate: 7 }, yard: { id: "yard", at: YARD },
    lineback: { id: "lineback", at: YARD, line: 2, gate: 15 }, day: { id: "day", at: DORM },
    count: { id: "count", at: DORM }, eve: { id: "eve", at: DORM }, lock: { id: "lock", at: -1 },
  };
  function hour() {
    const P = CBZ.prisonSchedule;
    if (P && P.hour) return P.hour();
    return CBZ.sunAngle != null ? (CBZ.sunAngle / (PI * 2) * 24 + 6) % 24 : 12;
  }
  function partOf(h) {
    if (CBZ.lockdownActive && CBZ.lockdownActive()) return PART.lock;
    if (h >= 21 || h < 5) return PART.bed;
    if (h < 6.55) return PART.wake;
    if (h < 7) return PART.lineout;
    if (h < 13.9) return PART.yard;
    if (h < 15) return PART.lineback;
    if (h < 18.5) return PART.day;
    if (h < 19.4) return PART.count;
    return PART.eve;
  }
  let part = PART.wake, lastH = -1;

  /* ============================================================
     THE ROOMS: what is solid in each, where a man can stand, what sees what
     ============================================================ */
  const ROOM = [null, null];
  const inside = (c, x, z, p) => x > c.minX - p && x < c.maxX + p && z > c.minZ - p && z < c.maxZ + p;
  function solidsOf(z, grow) {
    const q = S.zones[z], out = [];
    for (const c of CBZ.colliders || []) {
      if (!c || c.maxX < q.x0 - grow || c.minX > q.x1 + grow || c.maxZ < q.z0 - grow || c.minZ > q.z1 + grow) continue;
      if ((c.y0 != null && c.y0 > 1.55) || (c.y1 != null && c.y1 < 0.24)) continue;     // over his head, or a step
      out.push(c);
    }
    return out;
  }
  function clear(zone, x, z, pad) {
    const R = ROOM[zone], q = S.zones[zone];
    if (x < q.x0 || x > q.x1 || z < q.z0 || z > q.z1) return false;
    if (R) for (let i = 0; i < R.solids.length; i++) if (inside(R.solids[i], x, z, pad)) return false;
    return true;
  }
  // does the walk from a to b touch this box? A man already up against it (sat
  // on it, leaning on it) is only stopped by the thing itself, not its margin.
  function crosses(c, x0, z0, dx, dz, pad) {
    if (inside(c, x0, z0, pad) || inside(c, x0 + dx, z0 + dz, pad)) pad = -0.02;
    let t0 = 0, t1 = 1;
    if (Math.abs(dx) < 1e-6) { if (x0 <= c.minX - pad || x0 >= c.maxX + pad) return false; }
    else { let u = (c.minX - pad - x0) / dx, v = (c.maxX + pad - x0) / dx; if (u > v) { const w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 >= t1) return false; }
    if (Math.abs(dz) < 1e-6) { if (z0 <= c.minZ - pad || z0 >= c.maxZ + pad) return false; }
    else { let u = (c.minZ - pad - z0) / dz, v = (c.maxZ + pad - z0) / dz; if (u > v) { const w = u; u = v; v = w; } if (u > t0) t0 = u; if (v < t1) t1 = v; if (t0 >= t1) return false; }
    return true;
  }
  function sees(zone, x0, z0, x1, z1) {
    const L = ROOM[zone].solids, dx = x1 - x0, dz = z1 - z0;
    for (let i = 0; i < L.length; i++) if (crosses(L[i], x0, z0, dx, dz, 0.36)) return false;
    return true;
  }
  function mapRoom(z, sx, sz) {
    const q = S.zones[z], R = ROOM[z] = { solids: solidsOf(z, 1.5), at: [], to: [] };
    const nx = Math.max(2, Math.round((q.x1 - q.x0) / sx)), nz = Math.max(2, Math.round((q.z1 - q.z0) / sz));
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const x = mix(q.x0 + 0.5, q.x1 - 0.5, i / nx), y = mix(q.z0 + 0.5, q.z1 - 0.5, j / nz);
      if (clear(z, x, y, 0.45)) { R.at.push([x, y]); R.to.push([]); }
    }
    const far = Math.hypot(sx, sz) * 1.35;
    for (let a = 0; a < R.at.length; a++) for (let b = a + 1; b < R.at.length; b++) {
      const d = Math.hypot(R.at[a][0] - R.at[b][0], R.at[a][1] - R.at[b][1]);
      if (d < far && sees(z, R.at[a][0], R.at[a][1], R.at[b][0], R.at[b][1])) { R.to[a].push(b, d); R.to[b].push(a, d); }
    }
    R.cost = new Float32Array(R.at.length); R.from = new Int16Array(R.at.length); R.done = new Uint8Array(R.at.length);
  }
  // the points he walks through to get there, or null: there is no such walk
  function route(zone, x0, z0, x1, z1) {
    if (sees(zone, x0, z0, x1, z1)) return [[x1, z1]];
    const R = ROOM[zone], A = R.at, n = A.length;
    R.cost.fill(1e9); R.done.fill(0); R.from.fill(-1);
    for (let i = 0; i < n; i++) { const d = Math.hypot(A[i][0] - x0, A[i][1] - z0); if (d < 16 && sees(zone, x0, z0, A[i][0], A[i][1])) R.cost[i] = d; }
    let end = -1;
    for (;;) {
      let a = -1, best = 1e9;
      for (let i = 0; i < n; i++) if (!R.done[i] && R.cost[i] < best) { best = R.cost[i]; a = i; }
      if (a < 0) return null;
      R.done[a] = 1;
      if (Math.hypot(A[a][0] - x1, A[a][1] - z1) < 16 && sees(zone, A[a][0], A[a][1], x1, z1)) { end = a; break; }
      const L = R.to[a];
      for (let k = 0; k < L.length; k += 2) if (best + L[k + 1] < R.cost[L[k]]) { R.cost[L[k]] = best + L[k + 1]; R.from[L[k]] = a; }
    }
    const raw = [[x1, z1]]; for (let a = end; a >= 0; a = R.from[a]) raw.push(A[a]);
    raw.reverse();
    // straight past every corner that is not one
    const out = []; let px = x0, pz = z0;
    for (let i = 0; i < raw.length;) { let j = raw.length - 1; while (j > i && !sees(zone, px, pz, raw[j][0], raw[j][1])) j--; out.push(raw[j]); px = raw[j][0]; pz = raw[j][1]; i = j + 1; }
    return out;
  }

  /* ============================================================
     THE MEN. Their numbers come off their rows and never change: a lazy man is
     lazy tomorrow. Neighbours in the bunks are the four he spends his day with.
     ============================================================ */
  const men = [], crews = [];
  for (let id = 0; id < N; id++) {
    const h = (k) => S.idHash(id, k);
    men.push({ id: id, crew: id >> 2, fit: h(0x51), soc: 0.25 + 0.75 * h(0x52), lazy: h(0x53), hand: h(0x54), reads: h(0x55) < 0.35, pace: h(0x56),
      bunk: null, top: false, side: 1, slot: -1, lane: 1, off: 0,
      j: null, last: "", part: null, at: false, path: null, pi: 0, t: 0, dur: 0, best: 1e9, stuck: 0, wind: 1, u: 0, r: 0,
      pl: null, ex: null, seat: null, sat: false, abed: false, was: false, stag: h(0x57) });
    if (!crews[id >> 2]) crews[id >> 2] = { zone: -1, x: 0, z: 0, a: 0, until: 0 };
  }
  function findBunks() {
    const all = (CBZ.prisonHousingStacks || []).filter((s) => s && s._housingUnit === "B" && (s.bed || s.bedTop));
    if (!all.length) return false;
    const at = (q) => q.bed || q.bedTop; all.sort((a, b) => at(a).z - at(b).z || at(a).x - at(b).x);
    let k = 0;
    // two bunks facing each other across the aisle: one crew
    for (const s of all) for (const b of [s.bed, s.bedTop]) { if (!b || k >= N) continue; const R = men[k++]; R.bunk = b; R.top = b === s.bedTop; R.side = b.x < (UB.x0 + UB.x1) / 2 ? -1 : 1; }
    return true;
  }
  // the foot of his bunk, on the aisle
  function foot(R, out) {
    const b = R.bunk;
    if (!b) { out.x = mix(UB.x0, UB.x1, 0.5) + ((R.id % 7) - 3) * 0.8; out.z = UB.z1 - 3; out.yaw = PI; return out; }
    out.x = R.side < 0 ? S.zones[DORM].x0 + 0.42 : S.zones[DORM].x1 - 0.42;
    out.z = b.z + (R.top ? 0.46 : -0.46); out.yaw = R.side < 0 ? HALF : -HALF;
    return out;
  }
  const _f = { x: 0, z: 0, yaw: 0 };

  /* ============================================================
     THE WALK
     ============================================================ */
  const WAY = [[-39, -104.6], [-39, -81.2], [-36.1, -78.7], [-35.5, -77.2], [-35.5, -72.7], [-36.2, -72], [-39.3, -72], [-40, -71.3], [-40, 21.2], [-40.8, 22], [-47.2, 22], [-48, 21.2], [-48, -13.3], [-49.1, -14.3], [-74, -14.3]];
  const legs = []; let LEN = 0;
  for (let i = 0; i + 1 < WAY.length; i++) {
    const a = WAY[i], b = WAY[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    legs.push({ x: a[0], z: a[1], hx: (b[0] - a[0]) / l, hz: (b[1] - a[1]) / l, s: LEN, l: l }); LEN += l;
  }
  function legAt(s) { let i = 0; while (i < legs.length - 1 && s > legs[i].s + legs[i].l) i++; return legs[i]; }
  const LANE = 0.58;
  /* where a man `s` metres into the walk is, in his file. dir 2 is the same
     line walked home. Round a corner the heading swings over a metre and a half,
     so two abreast turn as two abreast. */
  function along(dir, s, lane, out) {
    s = s < 0 ? 0 : s > LEN ? LEN : s;
    const f = dir === 2 ? LEN - s : s, a = legAt(f), p = legAt(Math.max(0, f - 0.75)), q = legAt(Math.min(LEN, f + 0.75)), d = Math.max(0, Math.min(a.l, f - a.s));
    let hx = p.hx + q.hx, hz = p.hz + q.hz; const l = Math.hypot(hx, hz) || 1; hx /= l; hz /= l;
    if (dir === 2) { hx = -hx; hz = -hz; }
    out.bx = a.x + a.hx * d; out.bz = a.z + a.hz * d; out.hx = hx; out.hz = hz;
    out.x = out.bx - hz * lane * LANE; out.z = out.bz + hx * lane * LANE;
    return out;
  }
  const _a = { x: 0, z: 0, bx: 0, bz: 0, hx: 0, hz: 0 }, _b = { x: 0, z: 0, bx: 0, bz: 0, hx: 0, hz: 0 };
  function sOf(x, z) {
    let best = 0, bd = 1e9;
    for (const L of legs) { const t = Math.max(0, Math.min(L.l, (x - L.x) * L.hx + (z - L.z) * L.hz)), d = Math.hypot(L.x + L.hx * t - x, L.z + L.hz * t - z); if (d < bd) { bd = d; best = L.s + t; } }
    return best;
  }
  // where the front pair stands, each way: a pace short of the unit's door, a pace short of the yard gate
  const FRONT = [0, sOf(-35.5, UB.z1) - 1.5, LEN - sOf(-48, -12) - 1.7];
  const DOORS = [];
  for (const id of ["prison-unit-b-door", "corridor-spine-w-n--45", "corridor-spine-w-n--8", "corridor-wing-rec-0"]) DOORS.push({ id: id, spec: null, s: 0, held: false });
  function findDoors() {
    const L = CBZ._prisonDoorSpecs || [];
    for (const d of DOORS) if (!d.spec) { d.spec = L.find((q) => q && q.id === d.id) || null; if (d.spec) { const p = d.spec.at(); d.s = sOf(p.x, p.z); } }
  }
  /* CONTROL HAS THE DOORS. One opens while the front of the line is still ten
     metres off and shuts when the last man is clear, so the corridor is never
     open end to end; nobody in the line touches a lock. */
  function hold(d, on) {
    if (!d.spec) return;
    if (d.spec.hold) d.spec.hold(on); else if (on && !d.spec.isOpen()) d.spec.npcSet(true);
    if (d.held !== on) { d.held = on; if (on && d.id !== DOORS[0].id) { const p = d.spec.at(); sfx("switch", p.x, p.z, { y: 2.2, ref: 9, volume: 0.6, pitch: 0.7 }); } }
  }
  const M = { dir: 0, t: 0, gone: false, n: 0 };
  function wants(id) {
    // a man this line is for: in the room it leaves from
    return M.dir > 0 && !S.dead[id] && !S.trip[id] && S.zone[id] === (M.dir === 1 ? DORM : YARD) && part !== PART.lock;
  }
  function order(id, s) { const R = men[id]; R.slot = M.n++; R.lane = R.slot & 1 ? 1 : -1; R.s0 = Math.max(0.4, FRONT[M.dir] - (R.slot >> 1) * 1.0); if (s) S.wayS[id] = R.s0; }
  function muster(dir) {
    M.dir = dir; M.t = 0; M.gone = false; M.n = 0;
    const L = []; along(dir, FRONT[dir], 0, _a);
    for (let id = 0; id < N; id++) if (wants(id)) L.push([Math.hypot(S.posX[id] - _a.x, S.posZ[id] - _a.z), id]);
    L.sort((a, b) => a[0] - b[0]);                      // nearest the door is first in line
    for (const q of L) order(q[1], false);
    called = false;
  }
  let called = false;
  function officer(x, z, r) {
    let g = null, bd = r * r;
    for (const o of CBZ.guards || []) { if (!o || o.dead || !o.group || (o.ko || 0) > 0 || (o.hunt || 0) > 0) continue; const p = o.group.position, d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z); if (d < bd) { bd = d; g = o; } }
    return g;
  }
  function call(text) { along(M.dir, FRONT[M.dir] + 1.5, 0, _a); const g = officer(_a.x, _a.z, 18); if (g && CBZ.prisonSay && near(_a.x, _a.z, 40)) CBZ.prisonSay(g, text, { secs: 2.2 }); }
  function moveTick(dt) {
    if (!M.dir) {
      if (part === PART.lock) return;
      let need = 0; for (let id = 0; id < N; id++) if (!S.dead[id] && !S.trip[id] && S.downT[id] <= 0 && (part.line ? S.zone[id] === part.at : S.zone[id] !== part.at)) need++;
      if (need) muster(part.line || (part.at === YARD ? 1 : 2));
      return;
    }
    M.t += dt;
    let wait = 0, set = 0, going = 0;
    for (let id = 0; id < N; id++) {
      if (S.trip[id]) { going++; continue; }
      if (!wants(id) || S.downT[id] > 0) continue;
      wait++; if (men[id].slot < 0) order(id, false);
      if (!S.explicit[id] || (men[id].at && men[id].j && men[id].j.k === "line")) set++;
    }
    if (part === PART.lock && !going) { cancel(); return; }
    if (!wait && !going) { cancel(); return; }
    if (!called && M.t > 1.5) { called = true; call(M.dir === 1 ? pick(["Unit B. Yard. Two lines.", "Yard. Line it up.", "On your feet. Yard."]) : pick(["Unit B. Back inside.", "Yard's over. Two lines.", "Line it up. Let's go."])); }
    if (!M.gone && M.t > 3.5 && (!part.line || lastH >= part.gate) && (set >= wait * 0.9 || M.t > (M.dir === 2 ? 44 : 18))) { M.gone = true; call(M.dir === 1 ? "Walk. Keep right." : "Walk."); }
    // the doors
    findDoors();
    for (const d of DOORS) {
      if (!d.spec) continue;
      const at = M.dir === 2 ? LEN - d.s : d.s; let need = false;
      if (M.gone) for (let id = 0; id < N && !need; id++) if (!S.dead[id]) { const s = S.trip[id] ? S.wayS[id] : wants(id) && S.downT[id] <= 0 ? men[id].s0 : -1; if (s >= 0 && s > at - 11 && s < at + 1.6) need = true; }
      hold(d, need);
    }
  }
  function cancel() { M.dir = 0; M.gone = false; for (const d of DOORS) if (d.held) hold(d, false); for (const R of men) { R.slot = -1; if (R.j && R.j.k === "line") R.j = null; } }
  /* HIS PACE. Everybody keeps the pace of the front pair; a gap closes, a man
     too close eases off, and one behind a door that has not opened stands. */
  function paceOf(id) {
    const s = S.wayS[id], R = men[id], dir = S.trip[id]; let gap = 99;
    for (let o = 0; o < N; o++) if (o !== id && S.trip[o] === dir && !S.dead[o] && men[o].lane === R.lane) { const g = S.wayS[o] - s; if (g > 0 && g < gap) gap = g; }
    let v = 1.52 + R.pace * 0.06;
    if (S.panic[id] > 0.3) v = 2.6;
    if (gap < 1.0) v *= c01((gap - 0.58) / 0.42); else if (gap > 1.3 && gap < 12) v = Math.min(2.2, v + (gap - 1.3) * 0.35);
    for (const d of DOORS) if (d.spec && !d.spec.isOpen()) { const at = (dir === 2 ? LEN - d.s : d.s) - s; if (at > 0 && at < 1.3 + (R.slot > 1 ? 0.2 : 0)) v = 0; }
    return v;
  }
  // through the far door: he peels off after a few metres, not all on one spot
  function there(id) { const R = men[id], dir = S.trip[id]; return S.wayS[id] > (dir === 1 ? LEN - FRONT[2] + 0.5 : LEN - FRONT[1] + 1) + R.stag * 17; }
  function arrive(id) { const R = men[id]; S.zone[id] = S.trip[id] === 1 ? YARD : DORM; S.trip[id] = 0; R.slot = -1; R.j = null; R.path = null; if (!S.explicit[id]) { const A = ROOM[S.zone[id]].at, q = A[(rnd() * A.length) | 0]; S.place(id, S.zone[id], q[0], q[1], rnd() * 6.28); } }   // (nobody to watch him spread out)

  /* ============================================================
     WHAT THERE IS TO DO
     ============================================================ */
  const seats = [[], []], books = { P: null };
  const TR = { x: -88, z: -58, L: 36, R: 12.72 };                                // (world/prisongrounds.js's track)
  const laneR = (k) => TR.R + 0.61 + k * 1.22;
  const perim = (r) => 2 * TR.L + 2 * PI * r;
  // round it the way everybody goes round one: left turns
  function track(u, r, out) {
    const p = perim(r), L = TR.L, h = PI * r; u = ((u % p) + p) % p;
    if (u < L) { out.x = TR.x + r; out.z = TR.z + L / 2 - u; }
    else if (u < L + h) { const a = (u - L) / r; out.x = TR.x + r * Math.cos(a); out.z = TR.z - L / 2 - r * Math.sin(a); }
    else if (u < 2 * L + h) { out.x = TR.x - r; out.z = TR.z - L / 2 + (u - L - h); }
    else { const a = (u - 2 * L - h) / r; out.x = TR.x - r * Math.cos(a); out.z = TR.z + L / 2 + r * Math.sin(a); }
    return out;
  }
  const _t = { x: 0, z: 0 };
  function onTrack(x, z, r) { let b = 0, bd = 1e9; const p = perim(r); for (let i = 0; i < 48; i++) { track(p * i / 48, r, _t); const d = (_t.x - x) * (_t.x - x) + (_t.z - z) * (_t.z - z); if (d < bd) { bd = d; b = p * i / 48; } } return b; }

  function job(R, k, x, z, yaw, dur, more) {
    const id = R.id, zone = S.zone[id], P = route(zone, S.posX[id], S.posZ[id], x, z);
    if (!P) return false;
    R.path = P; R.pi = 0; R.at = false; R.t = 0; R.dur = dur; R.best = 1e9; R.stuck = 0;
    R.j = Object.assign({ k: k, x: x, z: z, yaw: yaw }, more || null);
    if (k !== "line" && k !== "bed" && k !== "count") R.last = k;
    return true;
  }
  function spotNear(zone, x, z, r, pad) {
    const A = ROOM[zone].at;
    for (let i = 0; i < 9; i++) { const q = A[(rnd() * A.length) | 0], a = q[0] + (rnd() - 0.5) * 2.4, b = q[1] + (rnd() - 0.5) * 2.4; if (Math.hypot(a - x, b - z) < r && clear(zone, a, b, pad || 0.4)) { _f.x = a; _f.z = b; return true; } }
    return false;
  }
  const DO = {
    // his own four, stood round nothing in particular
    talk: function (R, z) {
      const C = crews[R.crew], now = S.clock || 0;
      if (C.zone !== z || now > C.until) {
        if (!spotNear(z, S.posX[R.id], S.posZ[R.id], z === DORM ? 14 : 30, 1.25)) return false;
        if (z === YARD && raining() && !shelter(R)) return false;
        C.zone = z; C.x = _f.x; C.z = _f.z; C.a = rnd() * 6; C.until = now + 40 + rnd() * 50;
      }
      const a = C.a + (R.id & 3) * HALF, d = 0.78 + 0.1 * R.stag;
      return job(R, "talk", C.x + Math.cos(a) * d, C.z + Math.sin(a) * d, Math.atan2(-Math.cos(a), -Math.sin(a)), Math.max(10, C.until - now) + R.stag * 8);
    },
    seat: function (R, z) {
      const L = seats[z]; let best = null, bd = 1e9; const x = S.posX[R.id], y = S.posZ[R.id];
      for (const s of L) { if (s.occupant || s._ub != null || s.tipped) continue; const c = men[R.id ^ 1].seat, d = Math.hypot(s.x - x, s.z - y) - (c && Math.hypot(c.x - s.x, c.z - s.z) < 1.6 ? 9 : 0) + rnd() * 6; if (d < bd) { bd = d; best = s; } }
      if (!best || !CBZ.rest || !CBZ.propSit) return false;
      const e = CBZ.rest.approach(best);
      if (!clear(z, e.x, e.z, 0.12) || !job(R, "seat", e.x, e.z, best.face || 0, 30 + rnd() * 60 + R.lazy * 40)) return false;
      R.seat = best; best._ub = R.id; return true;
    },
    walk: function (R, z) {
      if (z !== YARD) {                                                    // up and down the aisle, along the bunks
        const x = R.side < 0 ? -39.3 : -31.7;
        return job(R, "pace", x, S.posZ[R.id] < -92 ? -80 : -104, 0, 40 + rnd() * 30);
      }
      if (raining()) return false;
      const m = men[R.id ^ 1], with_ = m.j && m.j.k === "walk" && m.at;
      R.r = laneR(R.id & 1 ? 3 : 2); R.u = with_ ? m.u * perim(R.r) / perim(m.r) : onTrack(S.posX[R.id], S.posZ[R.id], R.r) + 3;
      track(R.u, R.r, _t); return job(R, "walk", _t.x, _t.z, 0, 80 + rnd() * 90);
    },
    run: function (R, z) {
      if (z !== YARD || raining()) return false;
      R.r = laneR(R.id & 1 ? 1 : 0); R.u = onTrack(S.posX[R.id], S.posZ[R.id], R.r) + 3;
      track(R.u, R.r, _t); return job(R, "run", _t.x, _t.z, 0, 30 + R.fit * 45);
    },
    // sets on the floor: by the weight pad outside, by his own bunk in here
    sets: function (R, z) {
      if (z === DORM) { foot(R, _f); if (!R.bunk) return false; const x = _f.x - R.side * 1.1; if (!clear(z, x, _f.z, 0.3)) return false; return job(R, "sets", x, _f.z, R.side < 0 ? HALF : -HALF, 99); }
      if (raining() ? !shelter(R) : !pit()) return false;
      return job(R, "sets", _f.x, _f.z, rnd() * 6.28, 99);
    },
    ball: function (R, z) {
      if (z !== YARD || raining() || !ball.open(R)) return false;
      const h = ball.home(ball.slot(R)); if (job(R, "ball", h.x, h.z, PI, 200)) return true;
      ball.leave(R); return false;
    },
    watch: function (R, z) {
      if (z !== YARD || !ball.on() || raining()) return false;
      const x = -101 + rnd() * 12, y = -86.9 + rnd() * 1.4;
      return clear(z, x, y, 0.35) && job(R, "watch", x, y, PI + (rnd() - 0.5) * 0.5, 25 + rnd() * 30);
    },
    // his back to the fence, looking at the yard
    fence: function (R, z) {
      if (z !== YARD || raining()) return false;
      const w = rnd() < 0.5, x = w ? S.zones[YARD].x0 + 0.2 : mix(-108, -60, rnd()), y = w ? mix(-92, -80, rnd()) : S.zones[YARD].z1 - 0.2;
      return clear(z, x, y, 0.3) && job(R, "fence", x, y, w ? HALF : PI, 20 + rnd() * 40);
    },
    lie: function (R, z) { return z === DORM && !!R.bunk && bed(R, 45 + rnd() * 70); },
  };
  function pit() { for (let i = 0; i < 8; i++) { const x = mix(-69, -50.5, rnd()), z = mix(-35, -15.4, rnd()); if (clear(YARD, x, z, 1.15)) { _f.x = x; _f.z = z; return true; } } return false; }
  // the canopy over the weights is the only roof they have
  function shelter() { for (let i = 0; i < 10; i++) { const x = mix(-64.8, -52, rnd()), z = mix(-28.8, -17, rnd()); if (clear(YARD, x, z, 0.4)) { _f.x = x; _f.z = z; return true; } } return false; }
  function bed(R, dur) { foot(R, _f); return job(R, "bed", _f.x, _f.z, _f.yaw, dur); }
  function count(R) { foot(R, _f); return job(R, "count", _f.x, _f.z, _f.yaw, 9999); }

  /* WHAT NEXT. Weighed by who he is, how blown he is, and what he has just
     been doing; the heaviest wins most of the time, not every time. */
  const _w = {};
  function choose(R) {
    const id = R.id, zone = S.zone[id];
    if (wants(id) && R.slot >= 0) { along(M.dir, R.s0, R.lane, _a); if (job(R, "line", _a.x, _a.z, Math.atan2(_a.hx, _a.hz), 9999)) return true; }
    if (part === PART.lock) { if (zone === DORM) return count(R); return job(R, "still", S.posX[id], S.posZ[id], S.heading[id], 6); }
    if (zone === DORM && part === PART.bed && R.bunk) return bed(R, 1e9);
    if (zone === DORM && part === PART.count) return count(R);
    if (zone === DORM && part === PART.wake && !R.woke) { R.woke = true; foot(R, _f); return job(R, "up", _f.x, _f.z, _f.yaw, 7 + R.stag * 5); }
    const y = zone === YARD, g = R.fit * R.wind;
    _w.talk = 0.5 + 1.5 * R.soc; _w.seat = 0.4 + 1.1 * (1 - R.wind) + 0.7 * R.lazy + (R.reads && !y ? 0.8 : 0); _w.walk = y ? 0.5 + 0.9 * R.soc : 0.45;
    _w.run = y && R.fit > 0.45 ? 1.6 * g : 0; _w.sets = R.fit > 0.4 ? (y ? 1.9 : 1.1) * g : 0; _w.ball = y && R.hand > 0.45 ? 2.2 * R.wind : 0; _w.watch = y ? 0.6 : 0;
    _w.fence = y ? 0.4 + 0.5 * (1 - R.soc) : 0; _w.lie = y ? 0 : 0.35 + 0.9 * R.lazy + 0.5 * (1 - R.wind);
    if (R.last && _w[R.last]) _w[R.last] *= 0.2;
    for (let i = 0; i < 6; i++) {
      let best = "", bv = 0; for (const k in _w) { const v = _w[k] * (0.4 + rnd()); if (v > bv) { bv = v; best = k; } }
      if (!best) break;
      if (DO[best](R, zone)) return true;
      _w[best] = 0;
    }
    return job(R, "still", S.posX[id], S.posZ[id], S.heading[id], 3 + rnd() * 3);
  }
  /* SOMETHING HAPPENED OVER THERE. Everybody near enough who can see it stops
     and turns to it; the ones with no stomach for it back off a few steps, the
     hard ones drift in close. A man in a line, asleep, or at the count only
     turns his head, which he does by being stood there. */
  function look(x, z, r, secs, a, b) {
    if (!live) return;
    for (let id = 0; id < N; id++) {
      const R = men[id];
      if (id === a || id === b || !S.explicit[id] || S.dead[id] || S.posed[id] || S.parked[id] || S.trip[id] || S.downT[id] > 0 || S.panic[id] > 0.45 || S.activity[id] === ACT.FIGHT) continue;
      if (R.j && (R.j.k === "line" || R.j.k === "count" || R.j.k === "ball")) continue;
      const dx = x - S.posX[id], dz = z - S.posZ[id], d = Math.hypot(dx, dz); if (d > r || d < 0.4 || !sees(S.zone[id], S.posX[id], S.posZ[id], x, z)) continue;
      drop(R);
      const want = S.nerve[id] > 60 ? Math.min(d, 2.6 + R.stag) : S.nerve[id] < 30 ? Math.max(d, 6.5) : d, k = (d - want) / d;
      let gx = S.posX[id] + dx * k, gz = S.posZ[id] + dz * k; if (!clear(S.zone[id], gx, gz, 0.4)) { gx = S.posX[id]; gz = S.posZ[id]; }
      if (!job(R, "look", gx, gz, Math.atan2(x - gx, z - gz), secs * (0.7 + 0.6 * R.stag))) continue;
      R.j.lag = 0.15 + 0.5 * R.stag; R.j.ex = x; R.j.ez = z;                 // he has to notice first
    }
  }
  function drop(R) {
    if (R.seat) { if (R.seat._ub === R.id) R.seat._ub = null; R.seat = null; }
    if (R.j && R.j.k === "ball") ball.leave(R);
    R.j = null; R.path = null; R.at = false; R.ex = null; R.sat = false;
  }

  /* ============================================================
     ONE MAN, ONE STEP (entities/crowd.js's twenty a second). Fills in where he
     is going and how; the motor there does the walking.
     ============================================================ */
  function drive(id, dt, O) {
    const R = men[id]; if (!live) return false;
    O.face = null; O.strafe = false; O.leg = false; O.stop = 0.12; O.accel = O.decel = 0;
    if (S.trip[id]) {
      const v = paceOf(id), dir = S.trip[id], s = S.wayS[id];
      along(dir, s, R.lane, _a);
      const d = (S.posX[id] - _a.x) * _a.hx + (S.posZ[id] - _a.z) * _a.hz; if (d > 0) S.wayS[id] = s + Math.min(d, 0.3);
      if (there(id)) { arrive(id); return drive(id, dt, O); }
      S.activity[id] = ACT.WALK;
      if (v < 0.08) { S.goalX[id] = S.posX[id]; S.goalZ[id] = S.posZ[id]; O.speed = 0; O.face = Math.atan2(_a.hx, _a.hz); return true; }
      along(dir, S.wayS[id] + 1.1, R.lane, _b); S.goalX[id] = _b.x; S.goalZ[id] = _b.z; O.speed = v; O.leg = true;
      return true;
    }
    const inLine = R.j && R.j.k === "line";
    if (R.part !== part) { R.part = part; if (part !== PART.wake) R.woke = false; if (R.j) drop(R); }
    else if (R.j && !inLine && wants(id) && R.slot >= 0) drop(R);
    if (!R.j && !choose(R)) { S.goalX[id] = S.posX[id]; S.goalZ[id] = S.posZ[id]; O.speed = 0; S.activity[id] = ACT.STAND; return true; }
    const j = R.j;
    if (j.lag > 0) { j.lag -= dt; return drive0(id, O); }
    if (!R.at) {
      const last = R.pi >= R.path.length - 1, p = R.path[R.pi], d = Math.hypot(p[0] - S.posX[id], p[1] - S.posZ[id]);
      if (last ? d < 0.3 : d < 0.6) { if (last) { R.at = true; R.t = 0; } else { R.pi++; R.best = 1e9; } }
      // a second without getting any nearer: another way round, then another idea
      if (d < R.best - 0.05) { R.best = d; R.stuck = 0; } else { R.stuck += dt; if (R.stuck > 1.1) { const q = route(S.zone[id], S.posX[id], S.posZ[id], j.x, j.z); if (q && !R.again) { R.again = true; R.path = q; R.pi = 0; R.best = 1e9; R.stuck = 0; } else { R.again = false; if (d < 1.2 && last) { R.at = true; R.t = 0; } else { drop(R); } return drive0(id, O); } } }
      S.activity[id] = ACT.WALK; S.goalX[id] = p[0]; S.goalZ[id] = p[1];
      O.speed = j.k === "line" ? (M.gone ? 2.4 : 1.7) : j.k === "ball" ? 2.4 : S.speed[id]; O.leg = !last;
      if (j.k === "look") { O.face = Math.atan2(j.ex - S.posX[id], j.ez - S.posZ[id]); O.strafe = true; O.speed = 0.9; }     // (eyes on it the whole way)
      return true;
    }
    R.again = false; R.t += dt; R.wind = Math.min(1, R.wind + dt * (j.k === "seat" || j.k === "bed" ? 0.012 : 0.006));
    O.face = j.yaw; O.strafe = true; O.speed = 1.1; O.stop = 0.1;
    S.goalX[id] = j.x; S.goalZ[id] = j.z; S.activity[id] = ACT.STAND;
    if (j.k === "line") {
      if (M.gone && wants(id)) { S.trip[id] = M.dir; S.wayS[id] = R.s0; R.j = null; R.at = false; return drive(id, dt, O); }
      return true;
    }
    if (j.k === "walk" || j.k === "run") {
      const v = j.k === "run" ? 2.5 + R.fit * 0.7 : 1.12 + 0.2 * men[R.id & ~1].pace;
      track(R.u, R.r, _t); const d = Math.hypot(_t.x - S.posX[id], _t.z - S.posZ[id]);
      if (d < 1.9) R.u += Math.min(v * dt * 1.25, 2.0 - d);
      track(R.u + 0.4, R.r, _t); S.goalX[id] = _t.x; S.goalZ[id] = _t.z;
      O.face = null; O.strafe = false; O.leg = true; O.speed = v; S.activity[id] = ACT.WALK;
      if (j.k === "run") R.wind = Math.max(0, R.wind - dt * 0.016);
      if (d > 7 || R.t > R.dur || (j.k === "run" && R.wind < 0.12) || raining()) { if (j.k === "run") { drop(R); job(R, "blow", S.posX[id] + (TR.x > S.posX[id] ? 1.5 : -1.5), S.posZ[id], S.heading[id], 7); } else drop(R); }
      return true;
    }
    if (j.k === "pace") { drop(R); if (R.t < R.dur && rnd() < 0.8) job(R, "pace", j.x, j.z < -92 ? -80 : -104, 0, 60); return true; }
    if (j.k === "talk") { S.activity[id] = ACT.SOCIAL; S.goalX[id] = j.x; }
    if (j.k === "sets") S.activity[id] = ACT.ACTION;
    if (j.k === "ball") { ball.drive(R, O); return true; }
    if ((j.k === "seat" || j.k === "bed") && R.t > 2.5 && !S.posed[id]) { drop(R); return true; }        // (somebody has it, or there is no body to sit down)
    if (R.t > R.dur) drop(R);
    return true;
  }
  function drive0(id, O) { S.goalX[id] = S.posX[id]; S.goalZ[id] = S.posZ[id]; O.speed = 0; S.activity[id] = ACT.STAND; return true; }

  // after the step: nobody is ever left standing in a wall (or shoved into one)
  function keep(id, px, pz) {
    const x = S.posX[id], z = S.posZ[id];
    if (S.trip[id]) {
      along(S.trip[id], S.wayS[id], 0, _a);
      const rx = -_a.hz, rz = _a.hx, l = (x - _a.bx) * rx + (z - _a.bz) * rz;
      if (Math.abs(l) > 1.3) { const k = l - Math.sign(l) * 1.3; S.posX[id] = x - rx * k; S.posZ[id] = z - rz * k; }
      return;
    }
    const q = S.zone[id];
    if (!live || clear(q, x, z, 0.24) || !clear(q, px, pz, 0.24)) return;
    if (clear(q, x, pz, 0.24)) S.posZ[id] = pz; else if (clear(q, px, z, 0.24)) S.posX[id] = px; else { S.posX[id] = px; S.posZ[id] = pz; }
  }

  /* ============================================================
     HIS BODY (every frame, for a row that has one)
     ============================================================ */
  // the furniture has him, or is letting go of him
  function posed(a) { return !!(a._propSeat || a._propBed || a._propLie || a.char.sitting || a.char.lying || (CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(a))); }
  function up(a, now) {
    if (a._propBed || a._propLie || a.char.lying) { if (CBZ.propWake) CBZ.propWake(a, now ? { instant: true } : null); }
    else if (a._propSeat || a.char.sitting) { if (CBZ.propStand) CBZ.propStand(a, now ? { instant: true } : null); }
  }
  function lay(id, a, now) {
    const R = men[id];
    if (!R.bunk || !CBZ.propSleep || a._propBed) return !!a._propBed;
    if (!CBZ.propSleep(a, R.bunk, now ? { instant: true } : null)) return false;
    return true;
  }
  const busy = (a) => !!(CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(a));
  // called while the furniture owns him: when does he get up?
  function rest(id, a, dt) {
    const R = men[id], j = R.j;
    S.parked[id] = a._propBed && !busy(a) ? 1 : 0;
    if (busy(a)) return;
    const inBed = !!(a._propBed || a._propLie);
    if (S.panic[id] > 0.4 && a.ko <= 0) { up(a, false); drop(R); return; }
    if (inBed) {
      if (!j || j.k !== "bed") R.j = { k: "bed", x: S.posX[id], z: S.posZ[id], yaw: 0 };
      if (part === PART.bed) { R.stagT = 0.5 + R.stag * 14; return; }
      if (part === PART.wake || part === PART.count || part.line || part === PART.yard) { R.stagT = (R.stagT == null ? R.stag * 6 : R.stagT) - dt; if (R.stagT < 0) { R.stagT = null; up(a, false); drop(R); } return; }
      R.t += dt; R.wind = Math.min(1, R.wind + dt * 0.014); if (R.t > R.dur) { up(a, false); drop(R); }
      return;
    }
    R.t += dt; R.wind = Math.min(1, R.wind + dt * 0.012);
    if (R.t > R.dur || R.part !== part || (wants(id) && R.slot >= 0) || (S.zone[id] === YARD && raining())) { readStop(id, a); up(a, false); drop(R); }
  }
  /* A BOOK, at a table, for the ones who read. The paperback is two boards of a
     colour off a short shelf, held where the pose holds it. */
  const COVER = [0x7a2f2a, 0x2f4a63, 0x8a7440, 0x3f5b3c];
  function readTick(id, a) {
    const R = men[id], LP = pose(), L = CBZ.prisonLife; if (!LP || !L || !R.reads || !a.char.sitting || busy(a) || S.zone[id] !== DORM) return;
    if (!books.P) { const g = new THREE.BoxGeometry(1, 1, 1); books.P = L.pool(g, CBZ.cmat ? CBZ.cmat(0xffffff) : new THREE.MeshLambertMaterial({ color: 0xffffff }), 8, {}); books.who = new Array(8).fill(-1); }
    let i = books.who.indexOf(id); if (i < 0) { i = books.who.indexOf(-1); if (i < 0) return; books.who[i] = id; R.turn = 6 + rnd() * 9; }
    const B = LP.play(a, "read"); R.pl = "read"; R.turn -= 0.016; B.p.turn = R.turn < 0.9 && R.turn > 0 ? 1 - R.turn / 0.9 : 0; if (R.turn <= 0) { R.turn = 9 + rnd() * 12; sfx("paper", S.posX[id], S.posZ[id], { y: 0.9, ref: 2, volume: 0.25 }); }
    if (B.p.at) { _e.set(0.95, a.group.rotation.y, 0, "YXZ"); _q.setFromEuler(_e); L.put(books.P, i, B.p.at.x, B.p.at.y + 0.01, B.p.at.z, _q, 0.215, 0.014, 0.17); if (books.P.mesh.setColorAt && !R.cover) { R.cover = true; books.P.mesh.setColorAt(i, _c.setHex(COVER[id & 3])); if (books.P.mesh.instanceColor) books.P.mesh.instanceColor.needsUpdate = true; } }
  }
  function readStop(id, a) { const R = men[id]; if (books.who) { const i = books.who.indexOf(id); if (i >= 0) { books.who[i] = -1; if (CBZ.prisonLife) CBZ.prisonLife.hide(books.P, i); } } R.cover = false; if (R.pl === "read") { R.pl = null; if (pose() && a) pose().stop(a); } }
  const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _c = new THREE.Color();

  function show(R, a, name) { const LP = pose(); if (!LP) return null; if (R.pl === name && (!name || LP.on(a) === name)) return a._lp || null; R.pl = name; if (!name) { LP.stop(a); return null; } return LP.play(a, name); }
  /* SETS. Down onto the floor, reps that slow as they go, up, a breather with
     his hands on his knees, and fewer the next time round. */
  function exercise(R, a, dt) {
    let X = R.ex;
    if (!X) { const kind = R.fit > 0.78 && R.stag < 0.5 ? "shadow" : R.fit > 0.5 ? "pushup" : "stretch"; X = R.ex = { kind: kind, ph: "in", t: 0, n: 0, set: 0, k: 0 }; X.reps = kind === "shadow" ? 8 + R.fit * 6 | 0 : 6 + R.fit * 15 | 0; }
    X.t += dt;
    if (X.kind === "stretch") { const B = show(R, a, "stretch"); if (B) B.p.k = c01(X.t / 6.5); if (X.t > 6.6) { show(R, a, null); if (R.fit > 0.4) { X.kind = "pushup"; X.t = 0; } else R.dur = 0; } return; }
    if (X.ph === "rest") { show(R, a, "blown"); if (X.t > 4 + X.set * 1.5) { show(R, a, null); X.set++; X.t = 0; X.n = 0; X.reps = X.reps * 0.72 | 0; X.ph = "in"; if (X.set > 2 || X.reps < 4 || R.wind < 0.15) { R.dur = 0; R.last = "sets"; } } return; }
    if (X.kind === "shadow") {
      const B = show(R, a, "shadow"); if (!B) return;
      if (X.k < 0) X.k += dt; else { X.k += dt / 1.35; B.p.k = Math.min(1, X.k); if (X.k >= 1) { B.p.k = 0; X.k = -(0.3 + rnd() * 0.9); X.n++; R.wind = Math.max(0, R.wind - 0.02); } }
      if (X.n >= X.reps) { X.ph = "rest"; X.t = 0; X.k = 0; }
      return;
    }
    const B = show(R, a, "pushup"); if (!B) return;
    if (X.ph === "in") { B.p.k = 0; B.p.down = c01(X.t / 1.25); if (X.t >= 1.25) { X.ph = "rep"; X.k = 0; } }
    else if (X.ph === "rep") {
      const f = X.n / Math.max(1, X.reps); B.p.down = 1; B.p.strain = f * f; X.k += dt / (0.85 + 1.0 * f * f * f); B.p.k = Math.pow(Math.sin(PI * c01(X.k)), 0.8);
      if (X.k >= 1) { X.k = f > 0.8 ? -0.25 : 0; X.n++; R.wind = Math.max(0, R.wind - 0.014); if (X.n >= X.reps) { X.ph = "up"; X.t = 0; } }
    } else { B.p.k = 0; B.p.down = 1 - c01(X.t / 1.1); if (X.t > 1.1) { X.ph = "rest"; X.t = 0; } }
  }
  function body(id, a, dt) {
    const R = men[id], j = R.j, act = S.activity[id];
    if (act === ACT.FIGHT && a._boxing) { if (R.pl) show(R, a, null); return; }      // (real blows: entities/crowd.js)
    if (act === ACT.FIGHT) {                       // hands up and throwing, not two arms pumping
      const B = show(R, a, "shadow"); if (B) { R.fk = (R.fk || 0) + dt / 1.15; if (R.fk > 1) R.fk = -0.12 - rnd() * 0.3; B.p.k = Math.max(0, R.fk); }
      return;
    }
    if (act === ACT.FLEE || S.trip[id] || !j || !R.at) { if (R.pl && !(j && j.k === "ball")) show(R, a, null); return; }
    if (j.k === "sets") exercise(R, a, dt);
    else if (j.k === "up") { const B = show(R, a, R.t < 6.5 ? "stretch" : null); if (B) B.p.k = c01(R.t / 6.5); }
    else if (j.k === "blow") show(R, a, R.t < 5.5 ? "blown" : null);
    else if (j.k === "seat") { if (R.t > 0.25 && !R.sat && R.seat && !posed(a)) { R.sat = true; R.t = 0; if (!CBZ.propSit(a, R.seat)) drop(R); else R.seat._ub = null; } }
    else if (j.k === "bed") { if (R.t > 0.2 && !posed(a) && !lay(id, a, false)) drop(R); }
    else if (j.k === "ball") ball.body(R, a, dt);
    else if (S.zone[id] === YARD && raining() && R.wind > 0) { const B = show(R, a, "cold"); if (B) B.p.lookY = Math.sin((S.clock || 0) * 0.7 + id) * 0.3; }
    else if (R.pl) show(R, a, null);
  }
  // his rig goes to somebody nearer, or back in the pool
  function leave(id, a) { readStop(id, a); up(a, true); if (pose()) pose().drop(a); const R = men[id]; R.pl = null; R.ex = null; if (!S.parked[id]) drop(R); }
  function met(id, a) { const R = men[id]; R.pl = null; R.ex = null; if (S.parked[id] && !lay(id, a, true)) { S.parked[id] = 0; foot(R, _f); S.place(id, DORM, _f.x, _f.z, _f.yaw); a.group.position.set(_f.x, 0, _f.z); } }

  /* ============================================================
     HANDBALL. The north wall is six metres of concrete with a line down it,
     and two men on one side of that line. The ball is a ball: it flies, comes
     off the wall and the floor at what a rubber ball gives back, and a man has
     to get to it. He runs to where it is going to be at a height he can hit;
     too far, and it goes by him. The first to seven stays on.
     ============================================================ */
  const ball = (function () {
    const WALL = -97.38, R_ = 0.03, X0 = -99.6, X1 = -90.3, BACK = -89.8, G = 9.8;
    const slots = [null, null], H = { st: "idle", t: 0, by: 0, to: 0, sc: [0, 0], live: false, fl: 0, hitW: false, plan: null, seen: 0 };
    const p = new THREE.Vector3(-95, R_, -92), v = new THREE.Vector3(), _h = new THREE.Vector3();
    let mesh = null;
    function make() { if (mesh) return; mesh = new THREE.Mesh(new THREE.SphereGeometry(R_, 12, 10), CBZ.cmat ? CBZ.cmat(0x2f6fb8) : new THREE.MeshLambertMaterial({ color: 0x2f6fb8 })); mesh.castShadow = true; mesh.userData.dynamic = true; mesh.userData.mover = true; (CBZ.prisonRoot || CBZ.scene).add(mesh); }
    const home = (i) => (i ? { x: -96.9, z: -90.7 } : { x: -93.4, z: -92.4 });
    function open(R) { return slots.indexOf(null) >= 0 || slots.indexOf(R) >= 0; }
    function slot(R) { let i = slots.indexOf(R); if (i < 0) { i = slots.indexOf(null); if (i >= 0) { slots[i] = R; if (H.st !== "idle") reset(); } } return Math.max(0, i); }
    function reset() { H.st = "idle"; H.t = 0; H.sc[0] = H.sc[1] = 0; H.live = false; H.plan = null; for (const q of slots) if (q) q.swing = -1; }
    function leave_(R) { const i = slots.indexOf(R); if (i >= 0) { slots[i] = null; R.swing = -1; reset(); } }
    const body_ = (i) => { const R = slots[i], a = R && CBZ.unitB.actorOf(R.id); return a || null; };
    const ready = () => slots[0] && slots[1] && slots[0].at && slots[1].at && !!body_(0) && !!body_(1);
    /* the return: at a spot on the wall that brings it down away from the other
       man, as well as this one can place it */
    function strike(i, serve) {
      const me = slots[i], o = slots[1 - i], x = S.posX[o.id], away = x > (X0 + X1) / 2 ? -1 : 1;
      const sp = (serve ? 6.4 : 6.8) + me.hand * 2.4 + rnd() * 1.0, tw = (p.z - WALL) / sp, deep = mix(-94.2, -90.6, rnd()), t2 = (deep - WALL) / (sp * 0.82);
      let tx = (X0 + X1) / 2 + away * (0.8 + 3.0 * me.hand * rnd()) + (rnd() - 0.5) * 3.4 * (1 - me.hand);
      let ty = 1.0 + rnd() * 1.5 - (serve ? 0 : 0.5 * me.hand * rnd());
      v.set((tx - p.x) / (tw + t2), (ty - p.y + 0.5 * G * tw * tw) / tw, -sp);
      H.by = i; H.to = 1 - i; H.fl = 0; H.hitW = false; H.live = true; H.plan = null; H.seen = 0.14; H.st = "rally";
      sfx("hit", p.x, p.z, { y: p.y, ref: 6, volume: 0.45, pitch: 1.35 });
    }
    // what the ball does in one slice; tells him what it touched
    function fly(P, V, dt) {
      let hit = 0; V.y -= G * dt; P.x += V.x * dt; P.y += V.y * dt; P.z += V.z * dt;
      if (P.z < WALL + R_ && V.z < 0) { if (P.y < 6 && P.x > -100 && P.x < -80) { P.z = WALL + R_; V.z = -V.z * 0.82; V.x *= 0.94; V.y *= 0.94; hit |= 1; } }
      if (P.y < R_ && V.y < 0) {
        const turf = P.z > -89.7; P.y = R_; V.y = -V.y * (turf ? 0.5 : 0.74); hit |= 2;
        if (V.y > 0.5) { V.x *= 0.88; V.z *= 0.88; }
        else { V.y = 0; const f = 1 - (turf ? 3.2 : 1.1) * dt; V.x *= f; V.z *= f; if (V.x * V.x + V.z * V.z < 0.01) V.x = V.z = 0; }        // (rolling out)
      }
      return hit;
    }
    const sp = new THREE.Vector3(), sv = new THREE.Vector3();
    /* WHERE HE MEETS IT. He runs the flight forward in his head: every moment
       it is past the wall, no more than once off the floor, and between knee and
       shoulder is a place he could hit it. The first he can be at in time. */
    function read(i) {
      const me = slots[i]; sp.copy(p); sv.copy(v); let fl = 0, w = H.hitW, last = null; const x = S.posX[me.id], z = S.posZ[me.id];
      for (let t = 0; t < 2.8; t += 1 / 60) {
        const h = fly(sp, sv, 1 / 60); if (h & 1) w = true; if (h & 2) { if (!w) return null; if (++fl > 1) break; }
        if (!w || t < 0.3 || sp.y < 0.42 || sp.y > 1.4 || sp.z < WALL + 0.9 || sp.z > BACK + 1.8 || sp.x < X0 - 1.4 || sp.x > X1 + 1.4) continue;
        const bx = sp.x - 0.48, bz = sp.z + 0.26, need = Math.max(0, Math.hypot(bx - x, bz - z) - 0.2) / (2.7 + me.fit * 0.8) + 0.3;
        last = { t: t, x: bx, z: bz, y: sp.y, ok: need <= t }; if (last.ok) return last;
      }
      return last;
    }
    function dead(winner) { if (H.st === "dead") return; H.st = "dead"; H.t = 0; H.live = false; H.sc[winner]++; H.serve = winner; H.plan = null; }
    function say(i, t) { const a = body_(i); if (a && CBZ.prisonSay && near(p.x, p.z, 22)) CBZ.prisonSay(a, t, { secs: 1.5 }); }
    function tick(dt) {
      if (!ready()) { if (H.st !== "idle") reset(); }
      else if (H.st === "idle") { H.st = "fetch"; H.got = false; H.pick = 0; H.serve = rnd() < 0.5 ? 0 : 1; H.t = 0; }
      if (!near(-95, -92, 110)) return;
      make();
      // in flight or rolling
      if (H.st === "rally" || H.st === "dead" || H.st === "idle" || (H.st === "fetch" && !H.got)) {
        for (let k = 0; k < 2; k++) {
          if (p.y > R_ + 1e-3 || v.lengthSq() > 1e-4) {
            const h = fly(p, v, dt / 2);
            if (h & 1) { H.hitW = true; sfx("thud", p.x, WALL, { y: p.y, ref: 9, volume: 0.55, pitch: 1.5 }); }
            if (h & 2) { if (v.y > 0.6) sfx("thud", p.x, p.z, { y: 0.1, ref: 4, volume: 0.22, pitch: 2 }); if (H.st === "rally") { H.fl++; if (!H.hitW) dead(H.to); else if (p.x < X0 - 0.4 || p.x > X1 + 0.4 || (H.fl === 1 && p.z > BACK)) dead(H.to); else if (H.fl > 1) dead(H.by); } }
            if (p.x < -110.8 || p.x > -47 || p.z > -13 || p.z < -99.4) { p.x = Math.max(-110.8, Math.min(-47, p.x)); p.z = Math.max(-99.4, Math.min(-13, p.z)); v.x *= -0.3; v.z *= -0.3; }
          }
        }
      }
      if (H.st === "rally") {
        const i = H.to, me = slots[i];
        if (H.plan) H.plan.t -= dt; else if ((H.seen -= dt) <= 0) { H.plan = read(i); if (!H.plan) H.plan = { t: 9, x: S.posX[me.id], z: S.posZ[me.id], y: 1, ok: false }; }
        const q = H.plan;
        if (q) {
          const d = Math.hypot(q.x - S.posX[me.id], q.z - S.posZ[me.id]);
          if (q.t < 0.31 && !(me.swing >= 0) && d < 1.3) { me.swing = 0; }
          if (q.t <= 0) { if (d < 0.62) strike(i, false); else { H.plan.t = 99; } }
        }
      } else if (H.st === "dead") {
        H.t += dt;
        if (H.t > 1.1 && !H.said) { H.said = true; const w = H.serve, a = H.sc[w], b = H.sc[1 - w]; if (a >= 7) say(w, pick(["Seven. Next.", "That's game.", "Who's got next?"])); else if (rnd() < 0.6) say(w, a + " " + b + "."); else say(1 - w, pick(["Out.", "Man.", "That was in.", "Lucky."])); }
        if (H.t > 1.8) { H.said = false; H.got = false; if (H.sc[H.serve] >= 7) { const l = slots[1 - H.serve], w = slots[H.serve]; w.wind = Math.max(0, w.wind - 0.35); l.wind = Math.max(0, l.wind - 0.35); drop(l); if (w.wind < 0.3) drop(w); return; } H.st = "fetch"; H.t = 0; H.pick = 0; }
      } else if (H.st === "fetch") {
        H.t += dt; const me = slots[H.serve], a = body_(H.serve);
        if (!H.got && a) {
          const d = Math.hypot(p.x - S.posX[me.id], p.z - S.posZ[me.id]);
          if (v.lengthSq() < 0.8 && d < 0.72) { H.pick += dt / 0.75; if (H.pick > 0.55) { H.got = true; } } else { H.pick = 0; if (H.t > 16 && unseen(p.x, p.z)) { H.got = true; } }
        } else if (a) { H.pick += dt / 0.75; const h = home(0); if (H.pick > 1.1 && Math.hypot(h.x - S.posX[me.id], h.z - S.posZ[me.id]) < 0.4) { H.st = "serve"; H.t = 0; H.pick = 0; } }
      } else if (H.st === "serve") {
        const me = slots[H.serve], was = H.t; H.t += dt;
        // dropped off the hand, up off the floor, and through it
        const t = H.t, x = S.posX[me.id] + 0.34, z = S.posZ[me.id] - 0.36;
        if (t > 0.7) { const f = t - 0.7, dn = 0.40; p.set(x, f < dn ? 0.98 - 0.5 * G * f * f * 1.2 : Math.min(0.95, 3.3 * (f - dn) - 0.5 * G * (f - dn) * (f - dn) + R_), z); if (f >= dn && was - 0.7 < dn) sfx("thud", x, z, { y: 0.1, ref: 4, volume: 0.25, pitch: 2 }); if (p.y < R_) p.y = R_; }
        if (t > 1.05 && !(me.swing >= 0)) me.swing = 0;
        if (t > 1.36) { p.y = Math.max(0.5, p.y); strike(H.serve, true); }
      }
      // in his hand
      if ((H.st === "fetch" && H.got) || (H.st === "serve" && H.t <= 0.7)) { const a = body_(H.serve), h = a && pose() ? pose().hold(a, "r", _h) : null; if (h) { p.copy(h); v.set(0, 0, 0); } }
      mesh.position.copy(p); mesh.rotation.x += v.z * dt / R_ * 0.4; mesh.rotation.z -= v.x * dt / R_ * 0.4;
    }
    function drive_(R, O) {
      const i = slots.indexOf(R), id = R.id; if (i < 0) { drop(R); return; }
      let g = home(H.st === "rally" ? (H.to === i ? 0 : 1) : H.serve === i ? 0 : 1), v_ = 2.1; O.face = PI;
      if (H.st === "rally") { v_ = 2.6; if (H.to === i && H.plan) { g = H.plan; v_ = 3.1 + R.fit; } else if (H.to !== i) { g = { x: mix(X0, X1, 0.5) + (S.posX[slots[1 - i].id] > -95 ? -1.3 : 1.3), z: -91.4 }; } }
      else if (H.st === "fetch" && H.serve === i && !H.got) { g = { x: p.x, z: p.z + 0.42 }; v_ = 2.0; if (Math.hypot(g.x - S.posX[id], g.z - S.posZ[id]) > 2) O.face = null; }
      if (!clear(YARD, g.x, g.z, 0.28)) g = home(i);
      S.goalX[id] = g.x; S.goalZ[id] = g.z; O.speed = v_; O.strafe = O.face != null; O.stop = 0.06; O.accel = 7; O.decel = 9; S.activity[id] = ACT.ACTION;
      if (R.t > R.dur && H.st === "dead") { R.t = 0; R.dur = 60; }
      if (raining()) drop(R);
      if (!slots[1 - i] && R.t > 30) drop(R);                       // nobody wanted a game
    }
    function pose_(R, a, dt) {
      const i = slots.indexOf(R);
      if (R.swing >= 0) { const B = show(R, a, "slap"); R.swing += dt / 0.55; if (B) { B.p.k = Math.min(1, R.swing); B.p.at = p; } if (R.swing >= 1) { R.swing = -1; show(R, a, null); } return; }
      if (H.st === "fetch" && H.serve === i && H.pick > 0 && H.pick < 1.1) { const B = show(R, a, "reach"); if (B) { B.p.low = 1.25; B.p.side = "r"; B.p.grip = "grip"; if (!B.p.at) B.p.at = new THREE.Vector3(); if (!H.got) B.p.at.copy(p).setY(0.06); B.p.k = Math.sin(PI * Math.min(1, H.pick / 1.1)); } return; }
      // the ball held out in front of him before he lets it drop
      if (H.st === "serve" && H.serve === i && H.t < 0.95) { const B = show(R, a, "reach"); if (B) { B.p.low = 0; B.p.side = "r"; B.p.grip = "grip"; if (!B.p.at) B.p.at = new THREE.Vector3(); B.p.at.set(S.posX[R.id] + 0.34, 0.98, S.posZ[R.id] - 0.36); B.p.k = H.t < 0.7 ? c01(H.t / 0.55) : 1 - c01((H.t - 0.7) / 0.25); } return; }
      if (R.pl) show(R, a, null);
    }
    return { open: open, slot: slot, home: home, leave: leave_, drive: drive_, body: pose_, tick: tick, reset: function () { slots[0] = slots[1] = null; reset(); p.set(-95, R_, -92); v.set(0, 0, 0); }, on: () => H.st !== "idle", state: H, pos: p, slots: slots,
      drop: function () { if (mesh) { if (mesh.parent) mesh.parent.remove(mesh); mesh.geometry.dispose(); mesh = null; } } };
  })();

  /* ============================================================
     THE TICK
     ============================================================ */
  let live = false, acc = 0, slow = 0, talkT = 4;
  function setup() {
    if (!findBunks()) return false;
    mapRoom(DORM, 1.9, 2.0); mapRoom(YARD, 7, 7);
    if (CBZ.rest) { CBZ.rest.seatsIn(UB.x0, UB.x1, UB.z0, UB.z1, 0, seats[DORM]); CBZ.rest.seatsIn(S.zones[YARD].x0, S.zones[YARD].x1, S.zones[YARD].z0, S.zones[YARD].z1, 0, seats[YARD]); }
    // the low row only: nobody is walked up the bleacher to sit
    for (let i = seats[YARD].length - 1; i >= 0; i--) if (seats[YARD][i].cushionH > 0.62 || seats[YARD][i].y > 0.3) seats[YARD].splice(i, 1);
    findDoors();
    return (live = true);
  }
  // put a man where this hour has him, at rest
  function settle(id, h) {
    const R = men[id], a = CBZ.unitB.actorOf(id); drop(R); R.part = part; R.woke = part === PART.wake; R.wind = 0.7 + 0.3 * R.stag;
    if (a) { readStop(id, a); up(a, true); if (pose()) pose().drop(a); R.pl = null; }
    if (part === PART.bed && R.bunk) { const b = R.bunk; S.place(id, DORM, b.x, b.z, b.face || 0); S.parked[id] = 1; if (a) met(id, a); return; }
    const zone = part.at < 0 ? S.zone[id] : (h >= 6.5 && h < 8.2) ? DORM : part.at;
    // a run that starts at the yard bell starts with them stood in line for it
    if (zone === DORM && h >= 6.5 && h < 8.2) { R.slot = id; R.lane = id & 1 ? 1 : -1; along(1, Math.max(0.4, FRONT[1] - (id >> 1) * 1.0), R.lane, _a); S.place(id, DORM, _a.x, _a.z, Math.atan2(_a.hx, _a.hz)); }
    else if (part === PART.count) { foot(R, _f); S.place(id, DORM, _f.x, _f.z, _f.yaw); }
    else { const A = ROOM[zone].at, q = A[(S.idHash(id, 0x71 + (h | 0)) * A.length) | 0]; S.place(id, zone, q[0], q[1], rnd() * 6.28); }
    R.slot = -1; if (a) a.group.position.set(S.posX[id], 0, S.posZ[id]);
  }
  function reset() {
    if (!live && !setup()) return;
    cancel(); ball.reset(); for (const C of crews) C.until = 0; if (books.who) for (let i = 0; i < books.who.length; i++) books.who[i] = -1;
    lastH = hour(); part = partOf(lastH);
    for (const R of men) { if (R.seat) R.seat._ub = null; R.seat = null; R.stagT = null; }
    for (let id = 0; id < N; id++) settle(id, lastH);
  }
  const LINES = ["Fish tonight.", "I got a letter Tuesday.", "He's in the hole till Friday.", "Eight months.", "You owe me two soups.", "They moved him to C.", "My knee's gone.", "Court's the ninth.", "Who took my shower shoes?", "It's the same meal.", "I heard he told.", "Lend me a stamp."];
  function tick(dt) {
    if (!live) { if (!setup()) return; reset(); }
    acc += dt; slow += dt;
    if (acc >= 0.25) {
      const h = hour(), d = lastH < 0 ? 0 : Math.abs(h - lastH), jump = Math.min(d, 24 - d) > 0.6; lastH = h; part = partOf(h);
      // the clock was moved on (a night slept through): nobody walks what nobody sees
      if (jump) { cancel(); for (let id = 0; id < N; id++) if (!S.dead[id] && S.downT[id] <= 0 && !S.trip[id] && unseen(S.posX[id], S.posZ[id])) settle(id, h); }
      moveTick(acc);
      for (let id = 0; id < N; id++) if (!S.explicit[id] && !S.dead[id]) hidden(id, acc);
      acc = 0;
    }
    ball.tick(Math.min(dt, 0.05));
    if ((talkT -= dt) <= 0) {
      talkT = 5 + rnd() * 7;
      const s = (rnd() * N) | 0; for (let i = 0; i < N; i++) { const R = men[(s + i) % N]; if (!R.at || !R.j || (R.j.k !== "talk" && R.j.k !== "walk") || !near(S.posX[R.id], S.posZ[R.id], 9)) continue; const a = CBZ.unitB.actorOf(R.id); if (a && CBZ.prisonSay) CBZ.prisonSay(a, pick(LINES), { secs: 2 }); break; }
    }
  }
  // a man with no body still goes where the line goes and lies where he sleeps
  function hidden(id, dt) {
    const R = men[id];
    if (S.trip[id]) { S.wayS[id] += paceOf(id) * dt; along(S.trip[id], S.wayS[id], R.lane, _a); S.posX[id] = _a.x; S.posZ[id] = _a.z; S.heading[id] = Math.atan2(_a.hx, _a.hz); if (there(id)) arrive(id); return; }
    if (wants(id) && R.slot >= 0) {
      S.parked[id] = 0; along(M.dir, R.s0, R.lane, _a);
      if (unseen(_a.x, _a.z)) { S.place(id, S.zone[id], _a.x, _a.z, Math.atan2(_a.hx, _a.hz)); if (M.gone) { S.trip[id] = M.dir; S.wayS[id] = R.s0; } }
      return;
    }
    const abed = part === PART.bed && S.zone[id] === DORM && !!R.bunk;
    if (abed && !S.parked[id]) { const b = R.bunk; S.place(id, DORM, b.x, b.z, b.face || 0); S.parked[id] = 1; }
    else if (!abed && S.parked[id]) { foot(R, _f); if (unseen(_f.x, _f.z)) S.place(id, DORM, _f.x, _f.z, _f.yaw); }
  }

  CBZ.unitB = {
    drive: drive, keep: keep, body: body, rest: rest, read: readTick, posed: posed, up: up, leave: leave, met: met, drop: function (id) { drop(men[id]); }, look: look, clear: clear, sees: function (z, a, b, c, d) { return live && sees(z, a, b, c, d); },
    tick: tick, reset: reset, actorOf: function () { return null; },             // (entities/crowd.js answers this one: the rig a row is wearing)
    calm: function () { return part === PART.yard || part === PART.day || part === PART.eve; }, part: function () { return part.id; }, ready: function () { return live; },
    men: men, ball: ball, move: M, along: along, doors: DOORS, len: LEN,
    audit: function () {
      const o = { part: part.id, men: N, dorm: 0, yard: 0, walking: 0, abed: 0, seated: 0, move: M.dir, gone: M.gone, by: {}, doors: DOORS.map((d) => d.id + ":" + (d.spec ? (d.held ? "held" : d.spec.isOpen() ? "open" : "shut") : "none")), nodes: ROOM.map((r) => (r ? r.at.length : 0)), seats: seats.map((s) => s.length), ball: ball.state.st + " " + ball.state.sc.join("-") };
      for (let id = 0; id < N; id++) { if (S.dead[id]) continue; if (S.trip[id]) o.walking++; else if (S.zone[id] === DORM) o.dorm++; else o.yard++; if (S.parked[id]) o.abed++; const k = men[id].j ? men[id].j.k : "-"; o.by[k] = (o.by[k] || 0) + 1; }
      return o;
    },
  };
  CBZ.prisonMove = { live: function () { return M.dir > 0; }, audit: CBZ.unitB.audit };
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { cancel(); ball.drop(); books.P = null; books.who = null; });
  });
})();
