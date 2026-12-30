"use strict";
/* src/battle/mass.js — NPC War: THE INFANTRY, HOSTED. Every armed rifleman on
   the field, at every battle size from 1 v 1 to a million a side, is a row in
   the infantry core (src/battle/core/infantry.js) and is fought by its rules
   and only by them. There are no tiers of brain: a man near the lens and a
   man two kilometres off are the same sim.

   What this file is: the core's host on this page.
     THE ROWS     who becomes one (an armed man whose gun the core flies:
                  rifles, carbines, machine guns, marksman rifles, pistols,
                  sub-machine guns) and where he forms up (squads of ten in
                  their wedges, squads side by side, platoons behind)
     THE HOST'S BODIES   everything else on the field stays the page's own
                  object (animals, hulls and their crews, a man with bare
                  hands, a launcher, a shotgun, the man YOU are): each has a
                  row too (an EXTERNAL row), written every step, so the core's
                  men see it, shoot at it and are shot by it
     THE SEAM     the core's rounds that reach one of the page's bodies come
                  back (I.extHits) and are flown into it by fire.js's own
                  anatomy and armour; the page's rounds go through the rows
                  by the core's (fire.js resolveRound -> MASS.traceRows); a
                  bite, a crush or a blow on a man of the core lands as a wound
     THE CLOCK    the core steps on its own fixed 0.1 s clock; everything that
                  draws a row carries it along its velocity in between
     THE PUPPETS  the men near the lens get a rig (makeMan) that SHOWS its
                  row: where he is, how he faces, his posture, his rifle on
                  the mark, the shot, the reload, the wound, the fall. A rig
                  never decides anything, so building one cannot change a
                  battle. The rest are drawn by massdraw.js (CBZ.crowdGPU)
     THE ROUNDS ON SCREEN   every round near the lens is drawn along the line
                  the core flew it, to where it really stopped: the tracer,
                  the crack, the strike on the ground

   PUBLIC (the rest of the page and Gang City's army call these)
     MASS.begin(asBench, how) / MASS.open(o) / MASS.reset()
     MASS.addRows(team, from, n) / removeRows(rows) / orderRows(rows, order, homeOf)
     MASS.step(sdt) (tick.js) / MASS.frame(dt) (tick.js animFrame)
     MASS.count / armies / com / inFight / aliveCount / seedNav (morale, orders, the win check)
     MASS.cands(m, range, out, spot) (physics.js pickTarget: rows as ghosts)
     MASS.hurtGhost(g, dmg, imp) / MASS.hurtPuppet(m, dmg, imp) (damage.js hurtMan)
     MASS.traceRows(r, s0, s1) (fire.js resolveRound)
     MASS.blast(x, z, R, by) (every boom on the page)
     MASS.release(m) / MASS.adopt(m) (player.js: YOU take a man, and hand him back)
     MASS.audit()
   URL: ?fullcap=N (rigs near the lens), ?fullr=M (their radius).
   Every src/battle file shares ONE script scope (see ARCHITECTURE.md). */

const MASS = {
  on: false, I: null, T: null, link: null, total: 0, rows: 0,
  caps: null, opt: {}, sq: null, schedAt: -9, ghosts: new Map(), ghostSweepT: 0,
  cnt: { alive: [0, 0], fighting: [0, 0], routing: [0, 0], beasts: [0, 0], pNow: [0, 0], cx: [0, 0], cz: [0, 0], ax: [0, 0], az: [0, 0], at: -1 },
  pending: [], promoteMs: 4, stats: { promoted: 0, demoted: 0, ghosts: 0, ms: { sync: 0, step: 0, events: 0, sched: 0, draw: 0 } },
  park: new Map(), deadUp: [], lens: null,
  ctx: null, unitOf: null, acc: 0, DT: 0.1, vis: [], ext: [], fullRows: [],
};
(function () {
  MASS.opt = {
    fullcap: parseInt(Q.get("fullcap") || "", 10) || 0,
    fullr: parseFloat(Q.get("fullr") || "") || 0,
  };
})();
// a gun the core flies (one round a pull; the cartridge is in weapons/ballistics.js)
// (and the sword of an ancient army: the core's line of battle, drawn by src/battle/legion.js)
const MASS_GUNS = { carbine: 1, ak47: 1, lmg: 1, sniper: 1, smg: 1, uzi: 1, sidearm: 1, revolver: 1, deagle: 1, gladius: 1 };
// is body i of a side a row of the core? (else the page's own object)
function massIsRow(team, i) {
  const kind = unitIdAt(team, i);
  if (kind !== "men") return false;
  if (vehicleSeatFor(team, i)) return false;              // a crew or a rider: the hull's
  const wid = pickGun(gunChoiceAt(team, i), i);
  return !!MASS_GUNS[wid];
}

// a rifleman who starts in a seat: one of them as soon as he gets out (MASS.landMan)
function massRides(team, i) {
  if (unitIdAt(team, i) !== "men") return false;
  const s = vehicleSeatFor(team, i);
  return !!(s && !s.crew && MASS_GUNS[pickGun(gunChoiceAt(team, i), i)]);
}

/* ---------------------------------------------------------------- begin */
MASS.reset = function () {
  if (MASS.leave) MASS.leave.clear();
  if (CBZ.massDraw && CBZ.massDraw.reset) CBZ.massDraw.reset();
  for (let i = 0; i < NV.length; i++) if (NV[i].mesh) CBZ.scene.remove(NV[i].mesh);
  NV.length = 0; MASS.mute = MASS.quiet = false;
  if (MASS.making) { const o = massMakeObj(MASS.making.r); if (o) massDropObj(o); }
  MASS.park.forEach(function (m) { massDropObj(m); }); MASS.park.clear(); MASS.deadUp.length = 0; MASS.lens = null;
  MASS.on = MASS.fresh = false; MASS.outNow = []; MASS.I = MASS.T = null; MASS.rows = 0; MASS.sq = null; MASS.pending.length = 0;
  MASS.ghosts.clear(); MASS.schedAt = -9; MASS.cnt.at = -1; MASS.acc = 0;
  MASS.sqIds = null; MASS.unitTypes = null; MASS.vis.length = 0; MASS.ext.length = 0;
  if (CBZ.warLegion) CBZ.warLegion.reset();
};
// the field the rows can reach: both armies, the gap, and the room to run
function massExtent() {
  const n = Math.max(SET.redN, SET.blueN), F = massFormation(n);
  const depth = F.deep * F.rowGap + 60, width = F.wide * F.colGap + 60;
  const runR = 2.2 * (HOST.gap || 150) + 120;
  const hx = (HOST.gap || 150) / 2 + 8 + depth + runR, hz = width / 2 + runR;
  return { x0: HOST.cx - hx, x1: HOST.cx + hx, z0: HOST.cz - hz, z1: HOST.cz + hz };
}
/* THE FORMATION. A squad is ten men in a wedge (the leader at the point,
   alpha back on the left, bravo on the right, 4 m between men). Squads stand
   side by side 50 m apart along the front (a platoon's frontage), and past
   a front of ~1.5 km the rest form up behind, 150 m a rank of squads.
   CLOSE LINES (SET.gap, a ride) form up close too: squads 22 m apart, up to
   fourteen across, the rest in ranks 17 m behind, so a thousand come over the ridge in
   waves in front of one man instead of along a mile of it. */
function massFormation(n) {
  const nsq = Math.max(1, Math.ceil(n / 10));
  if (SET.gap && SET.gap <= 100) { const w = Math.min(nsq, 14); return { nsq: nsq, wide: w, deep: Math.ceil(nsq / w), colGap: 22, rowGap: 17 }; }
  const wide = Math.max(1, Math.min(nsq, Math.max(Math.ceil(Math.sqrt(nsq * 2.5)), Math.min(nsq, 30))));
  return { nsq: nsq, wide: wide, deep: Math.ceil(nsq / wide), colGap: 50, rowGap: 150 };
}
function massPlace(team, i, n) {
  if (!HOST.terrainTrue && !(typeof MAP !== "undefined" && MAP && MAP.erg)) return HOST.spawnAt(team, i);    // a venue lays out its own streets
  if (CBZ.warLegion && CBZ.warLegion.of(team)) return CBZ.warLegion.place(team, i, n);      // (centuries side by side, not wedges)
  const F = massFormation(n);
  const sq = (i / 10) | 0, slot = i % 10;
  const col = sq % F.wide, row = (sq / F.wide) | 0;
  const s = team === "red" ? -1 : 1;                      // red forms up on the -x side, facing +x
  const k = slot === 0 ? 0 : slot <= 4 ? slot : slot - 5, sd = slot === 0 ? 0 : slot <= 4 ? -1 : 1;
  const back = row * F.rowGap + (slot === 0 ? 0 : 3 + k * 4);
  const lat = (col - (F.wide - 1) / 2) * F.colGap + sd * (4 + k * 4);
  // the far side is the near side turned 180 degrees about the centre (a fair start)
  return { x: HOST.cx + s * ((HOST.gap || 150) / 2 + 8 + back), z: HOST.cz + s * -lat };
}
/* THE GROUND AND THE COVER, as the core reads them: heights sampled once over
   the field (1.5 m where it fits), and every collider standing on it
   rasterized into a cover grid (its top over the ground, its material and
   how much of it is solid: a container is two thin walls, a crate part wood) */
/* (the samples are laid symmetric about the field's centre, a whole number of
   cells each way: the far side's ground is the near side's turned, sample for
   sample, so neither start line sees the crests a few tenths differently) */
function massGround(ext) {
  const cxF = (ext.x0 + ext.x1) / 2, czF = (ext.z0 + ext.z1) / 2;
  const W = ext.x1 - ext.x0, H = ext.z1 - ext.z0;
  const cell = Math.max(1.5, Math.sqrt(W * H / 3.0e6));
  const hw = Math.ceil(W / 2 / cell), hh = Math.ceil(H / 2 / cell);
  const gw = hw * 2 + 1, gh = hh * 2 + 1, x0 = cxF - hw * cell, z0 = czF - hh * cell;
  const hgt = new Float32Array(gw * gh);
  for (let iz = 0; iz < gh; iz++) for (let ix = 0; ix < gw; ix++) hgt[iz * gw + ix] = HOST.groundAt(x0 + ix * cell, z0 + iz * cell);
  return { x0: x0, z0: z0, cell: cell, w: gw, h: gh, hgt: hgt };
}
const COVER_MATS = ["concrete", "sand", "dirt", "wood", "cinder", "brick", "concrete", "steel", "rha", "snow"];
/* ONE SOLID INTO THE COVER MAP K { x0, z0, cell, w, h, top, mat, fill, walk, page }: how
   high it stands over the ground in every square it covers (`top`: what stops a look and
   a round, what a man gets behind), and whether a body is stopped there (`walk`) by
   something a look goes through: a wire fence (1), and in the city a pane of glass (2: one, not two behind each other) or a
   wall's window (c.eyes = [from, to, sill, lintel] along it). A door is not a wall: in the
   city they open it. K.page: NPC War's downtown, whose house fronts are glass and whose houses are
   empty; there a pane is a wall.
   A THIN WALL IS A WALL. A square used to count when its middle lay inside the solid,
   and in a shop front ten centimetres thick, or a garden wall of thirty, hardly any
   middle does: men saw, shot and walked through most house fronts. Across its thin way a
   wall takes the one row of squares its own middle lies in; along the other the ones it covers. */
function coverPut(K, c, i0, i1, j0, j1) {
  if (!c || c.minX == null) return false;
  if (!K.page && (c.door || c._door)) return false;
  const cell = K.cell, ex = K.x0, ez = K.z0, wx = c.maxX - c.minX, wz = c.maxZ - c.minZ;
  // (in a street the ground is asked once for one wall; and nine in ten of a tower's boxes are storeys over our heads)
  let g = NaN;
  if (K.flat) {
    if (c.y0 > K.g0 + 5) return false;
    g = HOST.groundAt((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2); if (c.y0 > g + 1.2 || (c.y1 != null && c.y1 - g < 0.15)) return false;
  }
  const see = c.isFence || c.fencePanel || (!K.page && c.noLook) ? 1 : !K.page && (c.pane != null || c.isGlass || (c.ref && c.ref.isGlassRef)) ? 2 : 0, eyes = !K.page && c.eyes;
  const mi = Math.max(1, COVER_MATS.indexOf(c.mat || "concrete"));
  const solid = c.hollow ? Math.min(1, (c.hollow * 2) / Math.max(0.5, Math.min(wx, wz))) : c.fill != null ? c.fill : 1;
  const thin = !c.yaw && Math.min(wx, wz) < 1.2 * cell;
  let x0 = Math.floor((c.minX - ex) / cell), x1 = Math.floor((c.maxX - ex) / cell), z0 = Math.floor((c.minZ - ez) / cell), z1 = Math.floor((c.maxZ - ez) / cell);
  if (thin) {
    const a0 = Math.ceil((c.minX - ex) / cell - 0.5), a1 = Math.floor((c.maxX - ex) / cell - 0.5), b0 = Math.ceil((c.minZ - ez) / cell - 0.5), b1 = Math.floor((c.maxZ - ez) / cell - 0.5);
    const mx = Math.floor(((c.minX + c.maxX) / 2 - ex) / cell), mz = Math.floor(((c.minZ + c.maxZ) / 2 - ez) / cell), nx = wx < 1.2 * cell, nz = wz < 1.2 * cell;
    if (nx && nz && wx < 0.3 && wz < 0.3) return false;                // (a post, a rail's end: nobody is hidden by it, or stopped)
    if (nx || a0 > a1) x0 = x1 = mx; else { x0 = a0; x1 = a1; }
    if (nz || b0 > b1) z0 = z1 = mz; else { z0 = b0; z1 = b1; }
  }
  x0 = Math.max(i0, x0); x1 = Math.min(i1, x1); z0 = Math.max(j0, z0); z1 = Math.min(j1, z1);
  if (x0 > x1 || z0 > z1) return false;
  let any = false;
  for (let iz = z0; iz <= z1; iz++) for (let ix = x0; ix <= x1; ix++) {
    const x = ex + (ix + 0.5) * cell, z = ez + (iz + 0.5) * cell;
    if (!thin && !HOST.colliderContains(c, x, z, c.yaw ? 0.2 : 0)) continue;
    if (!K.flat) g = HOST.groundAt(x, z);
    let t = c.y1 == null ? 2.6 : c.y1 - g;                 // (a solid that names no top is a wall to everybody else on the page: men went through the desert's rocks)
    if (t < 0.15 || c.y0 > g + 1.2) continue;             // a lintel, a roof, a thing under the ground
    const q = iz * K.w + ix;
    any = true;
    if (see) { if (t > 0.55 && K.walk[q] < see) K.walk[q] = see; continue; }
    if (eyes) { const a = wx >= wz ? x : z; if (a > eyes[0] && a < eyes[1] && eyes[2] - g < 1.45 && eyes[3] - g > 1.2) { K.walk[q] = 2; t = Math.max(0.2, eyes[2] - g); } }
    if (t > K.top[q]) { K.top[q] = Math.min(12, t); K.mat[q] = mi; if (K.fill) K.fill[q] = solid; }
  }
  return any;
}
function massCover(ext) {
  const L = CBZ.colliders;
  if (!L || !L.length) return null;
  // (laid symmetric about the field's centre, as the ground is)
  const cxF = (ext.x0 + ext.x1) / 2, czF = (ext.z0 + ext.z1) / 2;
  const hwC = Math.ceil((ext.x1 - ext.x0) / 2), hhC = Math.ceil((ext.z1 - ext.z0) / 2);
  ext = { x0: cxF - hwC, x1: cxF + hwC, z0: czF - hhC, z1: czF + hhC };
  const w = hwC * 2, h = hhC * 2;
  if (w * h > 3.2e7) return null;                         // (past ~5 km square the cover is too fine to hold)
  const K = { x0: ext.x0, z0: ext.z0, cell: 1, w: w, h: h, top: new Float32Array(w * h), mat: new Uint8Array(w * h), mats: COVER_MATS, fill: new Float32Array(w * h), walk: new Uint8Array(w * h), page: true };
  let any = false;
  for (let k = 0; k < L.length; k++) {
    const c = L[k];
    if (!c || c.minX == null || c.maxX < ext.x0 || c.minX > ext.x1 || c.maxZ < ext.z0 || c.minZ > ext.z1) continue;
    if (coverPut(K, c, 0, w - 1, 0, h - 1)) any = true;
  }
  return any ? K : null;
}
/* THE WALLS OF THE CITY, ROUND THE FIGHT. Gang City's army opened the core without any map
   of what stands there (its floor is bare ground: no roof, no wall is in it): soldiers saw,
   shot and walked through houses, from five stars to the war at the border. This is the
   same map as above, a window of 256 metres over the world's own colliders (systems/
   physics.js's grid; what a parked town took out of it, its job in core/citystream.js
   still holds), filled in tiles of 32 metres, a tile or two a frame, the nearest first;
   it goes along when the fight moves and looks again at a tile when the world's solids have changed.
   Outside it nothing stands, as before: nobody is there to see. */
const WALLS = { K: null, N: 256, T: 32, n: 8, built: null, mark: null, at: null, tick: 0, tiles: 0, ms: 0, max: 0, rev: 0, buf: [] };
MASS.walls = WALLS;
function wallsOpen() {
  const N = WALLS.N;
  WALLS.K = { x0: 1e7, z0: 1e7, cell: 1, w: N, h: N, top: new Float32Array(N * N), mat: new Uint8Array(N * N), mats: COVER_MATS, fill: null, walk: new Uint8Array(N * N),
    shut: new Uint8Array(N * N), c8: new Uint8Array((N / 8) * (N / 8)), page: false, flat: true };
  WALLS.built = new Uint8Array(WALLS.n * WALLS.n); WALLS.mark = new Float64Array(WALLS.n * WALLS.n); WALLS.at = null; WALLS.rev++;
  return WALLS.K;
}
function wallsMark() { const g = CBZ.colliderGridWork; return (CBZ.colliders ? CBZ.colliders.length : 0) + (g ? g.dirtied : 0) * 1e-6; }
function wallsMove(x, z) {
  const K = WALLS.K, T = WALLS.T, n = WALLS.n, N = WALLS.N;
  const nx = Math.round((x - N / 2) / T) * T, nz = Math.round((z - N / 2) / T) * T;
  const di = Math.round((nx - K.x0) / T), dj = Math.round((nz - K.z0) / T);
  if (!di && !dj) return;
  if (!WALLS.at || Math.abs(di) >= n || Math.abs(dj) >= n) { K.top.fill(0); K.walk.fill(0); K.shut.fill(0); K.c8.fill(0); WALLS.built.fill(0); }
  else {
    const slide = function (A, w, si, sj) {
      const B = A.slice(); A.fill(0);
      for (let j = 0; j < w; j++) { const f = j + sj; if (f < 0 || f >= w) continue; const a = Math.max(0, -si), b = Math.min(w, w - si); if (b > a) A.set(B.subarray(f * w + a + si, f * w + b + si), j * w + a); }
    };
    slide(K.top, N, di * T, dj * T); slide(K.walk, N, di * T, dj * T); slide(K.shut, N, di * T, dj * T); slide(K.mat, N, di * T, dj * T);
    slide(K.c8, N / 8, di * T / 8, dj * T / 8); slide(WALLS.built, n, di, dj); slide(WALLS.mark, n, di, dj);
  }
  K.x0 = nx; K.z0 = nz; WALLS.at = { x: x, z: z }; WALLS.rev++;
}
function wallsTile(ti, tj) {
  const K = WALLS.K, T = WALLS.T, N = WALLS.N, i0 = ti * T, j0 = tj * T, i1 = i0 + T - 1, j1 = j0 + T - 1;
  for (let j = j0; j <= j1; j++) { const a = j * N + i0; K.top.fill(0, a, a + T); K.walk.fill(0, a, a + T); K.shut.fill(0, a, a + T); }
  const x0 = K.x0 + i0, z0 = K.z0 + j0, L = WALLS.buf;
  K.g0 = HOST.groundAt(x0 + T / 2, z0 + T / 2);
  HOST.queryColliders(x0 + T / 2, z0 + T / 2, T / 2 + 0.5, L);
  const put = function (c) { if (c && !(c.y0 > 3000) && c.maxX > x0 - 1 && c.minX < x0 + T + 1 && c.maxZ > z0 - 1 && c.minZ < z0 + T + 1) coverPut(K, c, i0, i1, j0, j1); };
  for (let k = 0; k < L.length; k++) put(L[k]);
  if (CBZ.streamParkedSolids) CBZ.streamParkedSolids(x0, z0, x0 + T, z0 + T, put);
  for (let b = 0; b < T; b += 8) for (let a = 0; a < T; a += 8) {
    let any = 0;
    for (let j = j0 + b; j < j0 + b + 8; j++) for (let i = i0 + a; i < i0 + a + 8; i++) { const q = j * N + i, t = K.top[q]; if (t > 0 || K.walk[q]) any = 1; if (t > 1.3 || K.walk[q]) K.shut[q] = 1; }
    K.c8[((j0 + b) >> 3) * (N >> 3) + ((i0 + a) >> 3)] = any;
  }
  WALLS.built[tj * WALLS.n + ti] = 1; WALLS.mark[tj * WALLS.n + ti] = wallsMark(); WALLS.tiles++; WALLS.rev++;
}
// once a frame, with where the fight is (city/armyrealm.js cwWalls); `many`: how many tiles this frame may take
MASS.wallsStep = function (x, z, many) {
  const W = WALLS, K = W.K, n = W.n; if (!K) return;
  const t0 = performance.now();
  if (!W.at || Math.hypot(x - (K.x0 + W.N / 2), z - (K.z0 + W.N / 2)) > 44) { const far = !W.at || Math.abs(x - W.at.x) + Math.abs(z - W.at.z) > 200; wallsMove(x, z); if (far) many = 16; }      // (a new place: what stands round them at once, before anybody looks)
  W.tick++;
  const now = wallsMark();
  for (let left = many; left > 0; left--) {
    let best = -1, bd = 1e9;
    for (let q = 0; q < n * n; q++) {
      const stale = W.built[q] && W.mark[q] !== now && left === many && (W.tick % 4) === 0;
      if (W.built[q] && !stale) continue;
      const d = Math.hypot(K.x0 + (q % n + 0.5) * W.T - x, K.z0 + (((q / n) | 0) + 0.5) * W.T - z) + (stale ? 1000 + (W.mark[q] ? 0 : -1) : 0);
      if (d < bd) { bd = d; best = q; }
    }
    if (best < 0) break;
    wallsTile(best % n, (best / n) | 0);
  }
  const ms = performance.now() - t0; W.ms += ms; if (ms > W.max) W.max = ms;
};
/* A SQUAD'S WAY IN THE CITY: to where it is told to go (or, in a fight, to where they are),
   round the houses and through the doors, on the map's own one-metre squares. A field a
   destination, the last few kept, one solved a frame at the most; none where nothing
   stands between. Past the edge of the map it makes for the place on the edge. */
const CITYF = [], CITYF_N = 4;
let cityFAt = -1;
function cityWay(side, x, z, out, sq, fight) {
  const K = WALLS.K, I = MASS.I, Q = I.squads, w = WALLS.N;
  if (!K || sq == null || sq < 0) return false;
  let gx = fight ? Q.thx[sq] : Q.oX[sq], gz = fight ? Q.thz[sq] : Q.oZ[sq];
  if (!fight && !Q.oK[sq]) { const o = I.order[side]; if (!o || o.x !== o.x) return false; gx = o.x; gz = o.z; }
  const px = x - K.x0, pz = z - K.z0;
  if (px < 1 || pz < 1 || px >= w - 1 || pz >= w - 1) return false;
  // (off the map: where the line to it leaves the map)
  let dx = gx - x, dz = gz - z, d = Math.hypot(dx, dz), edge = false;
  if (d < 2) return false;
  const lim = function (p, v, lo, hi) { return v > 0 ? (hi - p) / v : v < 0 ? (lo - p) / v : 1e9; };
  const tt = Math.min(lim(px, dx, 2, w - 2), lim(pz, dz, 2, w - 2));
  if (tt < 1) { gx = x + dx * tt; gz = z + dz * tt; edge = true; d *= tt; }
  if (d < 1.5 || footClear(x, z, gx, gz)) return false;                       // (nothing between: straight on)
  const kx = Math.round(gx / (edge ? 24 : 5)), kz = Math.round(gz / (edge ? 24 : 5));
  let F = null;
  for (let k = 0; k < CITYF.length; k++) if (CITYF[k].kx === kx && CITYF[k].kz === kz && CITYF[k].edge === edge) F = CITYF[k];
  if (!F || F.x0 !== K.x0 || F.z0 !== K.z0 || simT - F.t > 7 || (F.rev !== WALLS.rev && simT - F.t > 1.5)) {
    if (cityFAt === simT) return false;
    cityFAt = simT;
    if (!F) { if (CITYF.length < CITYF_N) CITYF.push(F = { dist: new Uint16Array(w * w) }); else { F = CITYF[0]; for (let k = 1; k < CITYF.length; k++) if (CITYF[k].used < F.used) F = CITYF[k]; } }
    F.kx = kx; F.kz = kz; F.edge = edge; F.x0 = K.x0; F.z0 = K.z0; F.t = simT; F.rev = WALLS.rev; F.C = 1; F.w = w; F.block = K.shut;
    const t0 = performance.now(), sd = FOOT.seeds;
    let n = 0;
    const seed = function (i, j) { i = Math.max(1, Math.min(w - 2, i)); j = Math.max(1, Math.min(w - 2, j)); const k = footOpen(F, i, j); if (k >= 0 && n < sd.length) sd[n++] = k; };
    const gi = Math.floor(gx - K.x0), gj = Math.floor(gz - K.z0);
    seed(gi, gj);
    if (edge) for (let a = -24; a <= 24; a += 4) { if (gi < 4 || gi > w - 5) seed(gi, gj + a); else seed(gi + a, gj); }
    // (no farther than those who go there)
    let u = 0; if (FOOT.until.length < Q.n + 2) FOOT.until = new Int32Array(Q.n + 32);
    const me = footOpen(F, Math.floor(px), Math.floor(pz)); if (me >= 0) FOOT.until[u++] = me;
    for (let q = 0; q < Q.n; q++) {
      if (Q.lead[q] < 0 || !Q.cnt[q] || Math.hypot((fight ? Q.thx[q] : Q.oX[q]) - (fight ? Q.thx[sq] : Q.oX[sq]), (fight ? Q.thz[q] : Q.oZ[q]) - (fight ? Q.thz[sq] : Q.oZ[sq])) > 5) continue;
      const i = Math.floor(STORE.cols.x[Q.lead[q]] - K.x0), j = Math.floor(STORE.cols.z[Q.lead[q]] - K.z0);
      const k = i < 0 || j < 0 || i >= w || j >= w ? -1 : footOpen(F, i, j); if (k >= 0) FOOT.until[u++] = k;
    }
    if (n) CBZ.battleFlow.solve(K.shut, w, w, sd, n, F.dist, null, FOOT.until, u); else F.dist.fill(65535);
    FOOT.solves++; const ms = performance.now() - t0; FOOT.ms += ms; if (ms > (FOOT.max || 0)) FOOT.max = ms;
  }
  F.used = simT;
  return footStep(F, F.dist, x, z, out);
}
// one unit type per training x gun x nation (its doctrine, its rifle, its sight, its kit)
function massUnitType(team, i) {
  const tr = trainingOf(trainAt(team, i));
  const wid = pickGun(gunChoiceAt(team, i), i);
  const nat = nationOf(team);
  const key = tr.id + "|" + wid + "|" + nat;
  const U = MASS.unitTypes || (MASS.unitTypes = new Map());
  let u = U.get(key);
  if (u) return u;
  const C = CBZ.countries, R = C && C.get ? C.get(nat) : null;
  const rifle = R ? R.rifle : null;
  const optic = rifle && rifle.gun === wid ? (rifle.optic || 0) : (wid === "sniper" ? 10 : 0);
  const N = R ? R.kit : (CBZ.combatKit && CBZ.combatKit.nation ? CBZ.combatKit.nation(nat) : null);
  const kit = CBZ.battleInfantry.kitFor(N, tr.id, !!R);
  const typ = MASS.I.unitType({ trn: tr.id, gun: wid, optic: optic, kit: kit, anc: wid === "gladius" ? C.ancient(nat) : undefined });
  u = { kind: "men", wid: wid, tr: tr.id, typ: typ, idx: MASS.unitOf.length, w: (MK.TIER_W[tr.id] || 1) * ((wid === "sniper" || wid === "lmg") ? 1.15 : 1) };
  U.set(key, u);
  MASS.unitOf.push(u);
  return u;
}
function massSquadId(team, sq) {
  const M = MASS.sqIds || (MASS.sqIds = new Map());
  const key = team + ":" + sq;
  let id = M.get(key);
  if (id == null) { id = M.size; M.set(key, id); }
  return id;
}
// (the settings panel writes the caps again after begin: it asks this too)
MASS.closeCap = function (n) { return SET.gap && SET.gap <= 100 ? Math.min(n, (SET.redN + SET.blueN > 300 ? { desktop: 84, tablet: 60, phone: 40 } : { desktop: 120, tablet: 72, phone: 40 })[CBZ.battleLod.device()] || 84) : n; };
MASS.begin = function (asBench, how) {
  const S = typeof SETTINGS !== "undefined" ? SETTINGS.cur : null;
  if (S && !asBench) SETTINGS.clampArmy();
  const cp = CBZ.battleLod.caps();
  MASS.caps = { full: MASS.opt.fullcap || (S && S.fullcap) || cp.full, promote: cp.promote };
  /* CLOSE LINES ARE ALL NEAR THE LENS. The cap was set for armies strung out
     over half a mile, where a few squads stand near anybody; formed up close a
     thousand filled it, 337 whole bodies walked and drawn one by one, and the
     page ran at fifteen frames a second (2026-12-22). The nearest men in front
     of the lens are whole; past them the crowd's drawn body is as tall as his
     own on the glass and nobody can tell. */
  MASS.caps.full = MASS.closeCap(MASS.caps.full);
  MASS.gov = { ms: 16, bad: 0, cuts: 0 };
  if (!MASS.opt.fullr && S) MASS.opt.fullr = S.fullr;
  // EVERY BATTLE WITH RIFLEMEN IN IT: there is no size below which men are fought differently
  let rows = 0;
  if (!asBench && !HOST.water && CBZ.battleInfantry && CBZ.ballistics) {
    for (let i = 0; i < SET.redN && !rows; i++) if (massIsRow("red", i) || massRides("red", i)) rows++;
    for (let i = 0; i < SET.blueN && !rows; i++) if (massIsRow("blue", i) || massRides("blue", i)) rows++;
  }
  MASS.on = rows > 0;
  if (!MASS.on) return false;
  /* a battle of rows is a new war: its armies' ledgers start here (the rows
     add their power below). morale.js's own "a roster nobody has counted is a
     new war" test cannot see rows, and at the first tick it wiped every
     row's p0: the army lost nothing, whatever it lost. */
  if (typeof resetArmies === "function") { resetArmies(); for (let i = 0; i < men.length; i++) men[i]._mc = 0; }
  const total = SET.redN + SET.blueN;
  MASS.total = total;
  /* THE CORE'S STEP. Its rules run on their own clocks (a think every 0.25-0.6 s,
     a round on its flight time), so the step only sets how evenly the work is
     spread: a small war steps with the frame (no frame carries a whole 0.1 s
     of thinks), a huge one in bigger steps (fewer passes over a million rows). */
  MASS.DT = total <= 20000 ? 1 / 30 : total <= 200000 ? 0.05 : 0.1;
  STORE.reserve(total + 16);
  const ext = massExtent();
  MASS.ground = massGround(ext);
  MASS.cover = massCover(ext);
  MASS.I = MASS.T = CBZ.battleInfantry.create(STORE, { ground: MASS.ground, cover: MASS.cover, seed: (lcg() * 0x7ffffffe) | 0 || 1 });
  if (SET.gap && SET.gap <= 100) MASS.I.wave = { wait: 4, every: 12, men: { desktop: 90, tablet: 56, phone: 30 }[CBZ.battleLod.device()] || 90 };       // (a mass this close comes over the crest a hundred at a time: a hundred rifles stop fifty)
  if (!HOST.street) footBuild();
  if (HOST.street) MASS.I.lane = { z0: HOST.street.z0, z1: HOST.street.z1 };      // (a fight down one street: arenas/field.js)
  if (CBZ.warActing) CBZ.warActing.open({ t: () => simT, C: () => STORE.cols, ref: (r) => STORE.ref[r] || null, ghost: massGhost, drop: (m) => dropRifle(m, null),
    ground: (x, z) => HOST.groundAt(x, z), kit: (r) => STORE.cols.anc[r] ? "ancient" : (MASS.unitOf[STORE.cols.unit[r]] || {}).tr });
  MASS.I.armySelf = false;                      // (the page steps one army morale over every body: morale.js)
  MASS.unitOf = [];
  spawnQueue.length = 0;
  MASS.spawnAll();
  MASS.buildSquads();
  if (CBZ.warLegion) CBZ.warLegion.begin();                      // (its men in their places in the line)
  MASS.aheadDone = false;
  // (each army's middle first: the first order is "advance on HIM", not on the world's origin)
  MASS.count(true); MASS.com();
  massOrders(true);
  if (CBZ.massDraw) CBZ.massDraw.begin();
  return true;
};
/* THE WAY ROUND, ON FOOT. A squad on the march goes down a field of its own: the path
   distance to the nearest enemy, on two-metre squares cut from the core's own cover
   (what a man can put his hands on and climb is open, what is higher is shut). The
   riflemen never asked for a way at all: they marched at the middle of the enemy as the crow flies, and
   with a stadium between them two platoons stood at its two walls until the clock ran
   out. The page's field for hulls (physics.js NAV) has four-metre squares, and a hedge
   falls between two of them. Solved by the same solver, a side every second and a half. */
const FOOT = { C: 2, w: 0, h: 0, x0: 0, z0: 0, block: null, dist: null, at: [-9, -9], seeds: new Int32Array(256), until: new Int32Array(64), solves: 0, ms: 0 };
const HULLF = { C: 2, w: 0, h: 0, x0: 0, z0: 0, block: null, dist: [null, null], at: [-9, -9] };
/* A HULL'S WAY: the same map, shut two metres on every side of what stands. The page's own field for
   hulls has squares of four metres and a hedge lies between them; and with a mark a crew drove
   straight at it: a Bradley stood at a hedge for the whole war, 4 m in 80 s. u.target stays what the crew wants;
   this is only where it steers when something is in between. null: straight on. */
const _hw = { x: 0, z: 0 };
MASS.hullWay = function (u) {
  const F = HULLF, s = u.team === "red" ? 0 : 1, C = F.C, w = F.w;
  if (!F.block || u.air) return null;
  if (u._wayT != null && simT < u._wayT && u._wayT - simT < 0.6) return u._way;
  u._wayT = simT + 0.5; u._way = null;
  const dx = u.target.x - u.pos.x, dz = u.target.z - u.pos.z, d = Math.min(60, Math.hypot(dx, dz)), l = Math.hypot(dx, dz) || 1;
  let shut = false; const MW = CBZ.npcwar.machines;      // (a tank does not go round a jeep: wrecks.js)
  for (let k = u.vlen; k <= d && !shut; k += 1.4) { const i = Math.floor((u.pos.x + dx / l * k - F.x0) / C), j = Math.floor((u.pos.z + dz / l * k - F.z0) / C); if (i >= 0 && j >= 0 && i < w && j < w && F.block[j * w + i] && !(MW && MW.mayShove && MW.mayShove(u, u.pos.x + dx / l * k, u.pos.z + dz / l * k))) shut = true; }
  if (!shut) return null;
  if (!F.dist[s] || simT - F.at[s] > 3) {
    F.at[s] = simT; if (!F.dist[s]) F.dist[s] = new Uint16Array(w * w);
    let n = 0; const put = function (x, z) { const i = Math.floor((x - F.x0) / C), j = Math.floor((z - F.z0) / C); if (i < 1 || j < 1 || i >= w - 1 || j >= w - 1 || n >= FOOT.seeds.length) return; const k = footOpen(F, i, j); if (k >= 0) FOOT.seeds[n++] = k; };
    for (let i = 0; i < men.length; i++) { const m = men[i]; if (!m.dead && m.team !== u.team && !m.puppet) put(m.pos.x, m.pos.z); }
    MASS.seedNav(u.team, put);
    if (n) CBZ.battleFlow.solve(F.block, w, w, FOOT.seeds, n, F.dist[s]); else F.dist[s].fill(65535);
  }
  const i = Math.floor((u.pos.x - F.x0) / C), j = Math.floor((u.pos.z - F.z0) / C);
  if (i < 1 || j < 1 || i >= w - 1 || j >= w - 1) return null;
  // (it stands against the thing: the nearest square with a way, backwards if need be)
  let q = j * w + i;
  if (F.block[q] || F.dist[s][q] === 65535) { let b = -1, bd = 1e9; for (let z = -5; z <= 5; z++) for (let x = -5; x <= 5; x++) { const a = i + x, e = j + z; if (a < 1 || e < 1 || a >= w - 1 || e >= w - 1) continue; const k = e * w + a; if (F.block[k] || F.dist[s][k] === 65535) continue; const v = Math.hypot(x, z) * 30 + F.dist[s][k]; if (v < bd) { bd = v; b = k; } } if (b < 0) return null; q = b; if (Math.hypot(b % w - i, ((b / w) | 0) - j) > 1.5) return (u._way = { x: F.x0 + ((b % w) + 0.5) * C, z: F.z0 + (((b / w) | 0) + 0.5) * C }); }
  let k = -1;
  for (const a of [10, 6, 3]) {
    k = CBZ.battleFlow.step(F.dist[s], w, w, q % w, (q / w) | 0, a); if (k < 0) break;
    _hw.x = F.x0 + ((k % w) + 0.5) * C; _hw.z = F.z0 + (((k / w) | 0) + 0.5) * C;
    const ex = _hw.x - u.pos.x, ez = _hw.z - u.pos.z, m = Math.hypot(ex, ez) || 1; let clear = true;
    for (let t = 2; t < m && clear; t += 1.4) if (F.block[Math.floor((u.pos.z + ez / m * t - F.z0) / C) * w + Math.floor((u.pos.x + ex / m * t - F.x0) / C)]) clear = false;
    if (clear) break;
  }
  return k < 0 ? null : (u._way = { x: _hw.x, z: _hw.z });
};
/* WHAT STOOD THERE IS GONE (arenas/cover.js destroy: a sandbag wall blown apart, a tree down). The
   core went on with it: men hid behind nothing and rounds stopped in the air. */
MASS.coverGone = function (rec) {
  const K = MASS.cover, I = MASS.I; if (!K || !I || !HOST || !K.page) return;
  const r = Math.hypot(rec.hw, rec.hd) + 0.8, i0 = Math.max(0, Math.floor(rec.x - r - K.x0)), i1 = Math.min(K.w - 1, Math.floor(rec.x + r - K.x0)), j0 = Math.max(0, Math.floor(rec.z - r - K.z0)), j1 = Math.min(K.h - 1, Math.floor(rec.z + r - K.z0));
  if (i0 > i1 || j0 > j1) return;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) { const q = j * K.w + i; K.top[q] = 0; K.walk[q] = 0; }
  const L = HOST.queryColliders(rec.x, rec.z, r + 1, []);
  for (let k = 0; k < L.length; k++) coverPut(K, L[k], i0, i1, j0, j1);
  if (I.groundChanged) I.groundChanged(rec.x - r, rec.z - r, rec.x + r, rec.z + r);
  if (FOOT.block) FOOT.stale = simT + 1.5;
};
function footBuild() {
  FOOT.block = FOOT.dist = HULLF.block = null; FOOT.stale = 0;
  const K = MASS.cover;
  if (!K) return;
  const R = Math.min(300, (HOST.gap || 150) * 0.5 + 170), C = FOOT.C, w = Math.floor(R * 2 / C);
  FOOT.w = FOOT.h = w; FOOT.x0 = HOST.cx - R; FOOT.z0 = HOST.cz - R;
  const b = new Uint8Array(w * w), c = K.cell, wet = typeof MAP !== "undefined" && MAP && MAP.wet;
  let shut = 0;
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const i0 = Math.floor((FOOT.x0 + i * C - K.x0) / c), j0 = Math.floor((FOOT.z0 + j * C - K.z0) / c), m = Math.ceil(C / c);
    let top = 0;
    for (let a = 0; a < m; a++) for (let e = 0; e < m; e++) { const q = i0 + a, k = j0 + e; if (q < 0 || k < 0 || q >= K.w || k >= K.h) top = 9; else if (K.top[k * K.w + q] > top) top = K.top[k * K.w + q]; }
    let wire = 0; if (K.walk) for (let a = 0; a < m; a++) for (let e = 0; e < m; e++) { const q = i0 + a, k = j0 + e; if (q >= 0 && k >= 0 && q < K.w && k < K.h && K.walk[k * K.w + q]) wire = 1; }
    if (top > 1.3 || wire || (top > 0.55 && wet && wet(FOOT.x0 + (i + 0.5) * C, FOOT.z0 + (j + 0.5) * C))) { b[j * w + i] = 1; shut++; }
  }
  const few = shut < 12, MC_ = CBZ.npcwar.machines;         // (nothing in the way: the straight line is the way)
  if (few && !(MC_ && MC_.wrecks && MC_.wrecks.length)) return;
  // for a hull: what stands over a metre and a quarter is shut (lower, it goes over: vehicles.js vehBreak), and two metres on every side of it (its own half width)
  const hb = new Uint8Array(w * w);
  for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) {
    const i0 = Math.floor((FOOT.x0 + i * C - K.x0) / c), j0 = Math.floor((FOOT.z0 + j * C - K.z0) / c), m = Math.ceil(C / c);
    let top = 0;
    for (let a = 0; a < m; a++) for (let e = 0; e < m; e++) { const q = i0 + a, k = j0 + e; if (q >= 0 && k >= 0 && q < K.w && k < K.h) top = Math.max(top, K.walk[k * K.w + q] ? 2 : K.top[k * K.w + q]); }
    if (top > 1.25) for (let z = -1; z <= 1; z++) for (let x = -1; x <= 1; x++) { const q = i + x, k = j + z; if (q >= 0 && k >= 0 && q < w && k < w) hb[k * w + q] = 1; }
  }
  HULLF.w = HULLF.h = w; HULLF.C = C; HULLF.x0 = FOOT.x0; HULLF.z0 = FOOT.z0; HULLF.block = hb; HULLF.dist = [null, null]; HULLF.at = [-9, -9];
  if (few) return;                                         // (one wreck in the open is in a hull's way, not a man's)
  FOOT.block = b; FOOT.dist = [new Uint16Array(w * w).fill(65535), new Uint16Array(w * w).fill(65535)]; FOOT.at = [-9, -9];
  MASS.I.way = footWay;
}
// a man hard up against a wall stands in a square that is shut, or in a corner that leads
// nowhere: the open square near him (with a way from it, when he asks for one)
function footOpen(F, i, j, dist, px, pz) {
  const w = F.w, at = j * w + i;
  if (!F.block[at] && !(dist && dist[at] === 65535)) return at;
  for (let r = 1; r <= 5; r++) {
    let best = -1, bd = 65535;
    for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) {
      const x = i + a, z = j + b, k = z * w + x;
      if (Math.max(Math.abs(a), Math.abs(b)) !== r || x < 1 || z < 1 || x >= w - 1 || z >= w - 1 || F.block[k]) continue;
      if (!dist) return k;
      if (dist[k] < bd && footClear(px, pz, F.x0 + (x + 0.5) * F.C, F.z0 + (z + 0.5) * F.C)) { bd = dist[k]; best = k; }      // (not the one across the fence)
    }
    if (best >= 0) return best;
  }
  return -1;
}
function footSolve(side) {
  const F = FOOT, w = F.w, C = F.C, t0 = performance.now();
  let n = 0;
  const seed = function (x, z) {
    const i = Math.floor((x - F.x0) / C), j = Math.floor((z - F.z0) / C);
    if (i < 0 || j < 0 || i >= w || j >= w) return;
    if (n >= F.seeds.length) { const g = new Int32Array(n * 2); g.set(F.seeds); F.seeds = g; }
    const k = footOpen(F, i, j); if (k >= 0) F.seeds[n++] = k;
  };
  const team = side ? "blue" : "red";
  for (let i = 0; i < men.length; i++) { const m = men[i]; if (!m.dead && m.team !== team) seed(m.pos.x, m.pos.z); }
  MASS.seedNav(team, seed);
  F.at[side] = simT;
  // (no farther than his own squads: most of the field is nobody's way)
  const Q = MASS.I.squads; let u = 0;
  if (F.until.length < Q.n) F.until = new Int32Array(Q.n + 32);
  for (let q = 0; q < Q.n; q++) {
    if (Q.side[q] !== side || Q.lead[q] < 0 || !Q.cnt[q]) continue;
    const i = Math.floor((STORE.cols.x[Q.lead[q]] - F.x0) / C), j = Math.floor((STORE.cols.z[Q.lead[q]] - F.z0) / C), k = i < 0 || j < 0 || i >= w || j >= w ? -1 : footOpen(F, i, j);
    if (k >= 0) F.until[u++] = k;
  }
  if (n) { CBZ.battleFlow.solve(F.block, w, w, F.seeds, n, F.dist[side], null, F.until, u); F.solves++; }
  F.ms += performance.now() - t0;
}
const FOOT_AHEAD = [9, 6, 4, 2, 1];
function footClear(x, z, gx, gz) {
  const K = MASS.cover, dx = gx - x, dz = gz - z, d = Math.hypot(dx, dz);
  for (let s = 0.8; s <= d; s += 0.7) {
    const i = Math.floor((x + dx * s / d - K.x0) / K.cell), j = Math.floor((z + dz * s / d - K.z0) / K.cell);
    if (i < 0 || j < 0 || i >= K.w || j >= K.h || K.top[j * K.w + i] > 1.3 || K.walk[j * K.w + i]) return false;
  }
  return true;
}
// down a field from (x, z): as far as he has a straight line to
function footStep(F, dist, x, z, out) {
  const C = F.C, w = F.w, i = Math.floor((x - F.x0) / C), j = Math.floor((z - F.z0) / C);
  if (i < 0 || j < 0 || i >= w || j >= w) return false;
  const q = footOpen(F, i, j, dist, x, z);
  if (q < 0) return false;
  // (farther than that it cuts across the corner of a wall, and he stood against it)
  let k = -1;
  for (let a = 0; a < 5; a++) {
    k = CBZ.battleFlow.step(dist, w, w, q % w, (q / w) | 0, FOOT_AHEAD[a] * (C < 2 ? 2 : 1));
    if (k < 0) break;
    out.x = F.x0 + ((k % w) + 0.5) * C; out.z = F.z0 + (((k / w) | 0) + 0.5) * C;
    if (footClear(x, z, out.x, out.z)) return true;
  }
  if (q !== j * w + i) k = q;                              // (out of the corner first)
  if (k < 0) return false;
  out.x = F.x0 + ((k % w) + 0.5) * C; out.z = F.z0 + (((k / w) | 0) + 0.5) * C;
  return true;
}
function footWay(side, x, z, out, sq) {
  const F = FOOT;
  if (!F.dist || (sq >= 0 && MASS.I.squads.oK[sq])) return false;                // (an order of its own is not "the nearest enemy")
  if (F.stale && simT > F.stale) { footBuild(); if (!F.dist) return false; }
  if (simT - F.at[side] > 2.6 && !(simT - F.at[1 - side] < 0.4)) footSolve(side);
  return footStep(F, F.dist[side], x, z, out);
}
/* A HOST THAT FIELDS FORCES AS IT GOES (Gang City's CBZ.army): the core opens
   on an empty field and each force's men are added as rows when it is
   spawned (MASS.addRows). o = { fullcap, fullr, capHint, groundAt } */
MASS.open = function (o) {
  o = o || {};
  MASS.reset();
  const cp = CBZ.battleLod.caps();
  MASS.caps = { full: o.fullcap || cp.full, promote: cp.promote };
  if (o.fullr) MASS.opt.fullr = o.fullr;
  if (!CBZ.battleInfantry) return false;
  MASS.on = true;
  MASS.DT = 1 / 30;                             // (a city war's forces are small: the core steps with the frame)
  MASS.total = 0;
  STORE.reserve(o.capHint || 256);
  MASS.ground = null; MASS.cover = o.walls ? wallsOpen() : null;
  MASS.I = MASS.T = CBZ.battleInfantry.create(STORE, { groundAt: o.groundAt || HOST.groundAt, cover: MASS.cover, sight: HOST.sightMax, seed: (lcg() * 0x7ffffffe) | 0 || 1 });
  MASS.I.armySelf = false;
  if (o.walls) { MASS.I.way = cityWay; MASS.I.wayMin = 9; }
  MASS.unitOf = [];
  MASS.buildSquads();
  if (CBZ.massDraw) { CBZ.massDraw.capHint = o.capHint || 0; CBZ.massDraw.begin(); }
  return true;
};
function massAddRow(team, i, at, n) {
  const C = STORE.cols, s = team === "blue" ? 1 : 0;
  const u = massUnitType(team, i);
  const r = STORE.alloc(team, "man");
  const p = at || massPlace(team, i, n);
  C.x[r] = p.x; C.z[r] = p.z; C.y[r] = HOST.groundAt(p.x, p.z);
  C.heading[r] = spawnHeading(team, i);
  C.unit[r] = u.idx;
  C.squad[r] = massSquadId(team, (i / 10) | 0);
  STORE.col("spawnI", Int32Array)[r] = i;
  MASS.I.add(r, u.typ, C.squad[r], i % 10, s);
  if (at && CBZ.warLegion) CBZ.warLegion.alone(r);
  C.tier[r] = 2;                                   // no rig until the lens comes
  ARMY[team].p0 += u.w; ARMY[team].men0++;
  MASS.rows++;
  return r;
}
MASS.spawnAll = function () {
  const n = Math.max(SET.redN, SET.blueN);
  for (let i = 0; i < n; i++) {
    for (let s = 0; s < 2; s++) {
      const team = s ? "blue" : "red", N = s ? SET.blueN : SET.redN;
      if (i >= N) continue;
      if (massIsRow(team, i)) massAddRow(team, i, null, N);
      else spawnQueue.push([team, i]);          // the page's own: an animal, a hull and its crew, bare hands, a launcher
    }
  }
  spawnTotal = SET.redN + SET.blueN;
  spawnCount.red = SET.redN; spawnCount.blue = SET.blueN;
};
/* One booked segment of a side (spawn.js SPAWN_BOOK) onto the field: its
   riflemen as rows, everything else the page's own at once. Returns the rows. */
MASS.addRows = function (team, from, n) {
  if (!MASS.on) return [];
  const rows = [];
  STORE.reserve(STORE.rows + n + 16);
  for (let j = 0; j < n; j++) {
    const i = from + j;
    if (!massIsRow(team, i)) {
      const m = spawnOne(team, i);
      if (m && m.row != null) STORE.cols.squad[m.row] = massSquadId(team, m.sq);
      continue;
    }
    rows.push(massAddRow(team, i, HOST.spawnAt(team, i), n));
  }
  MASS.total += n;
  MASS.buildSquads();
  if (CBZ.massDraw && CBZ.massDraw.added) CBZ.massDraw.added(rows);
  return rows;
};
/* A RIFLEMAN WHO GETS OUT OF A HULL (vehicles.js vehPutOnField): from here on he
   is a man of the core like those who walked. He was the page's own body with the
   page's own brain: in the city, five kilometres from anybody, a hundred of them
   were a phone's whole frame; in NPC War thirty-four of them on a dune lost every
   battle against thirty-four who had walked, and hit nobody. Returns false for
   whoever the core does not do (a launcher, bare hands), for the man you are, and
   for a rider of NPC War's convoys, who climbs back in (convoyhost.js). */
MASS.landMan = function (man, x, z, h, hull) {
  const F = man.force; if (!MASS.on || (F ? !F.rows || !F.homeOf : hull && hull.cv) || man.you || man.beast || man.vehicle || !MASS_GUNS[pickGun(gunChoiceAt(man.team, man.i), man.i)]) return false;
  if (VEH.out[man.team + ":" + man.i]) return false;                    // (he is on the field already)
  VEH.out[man.team + ":" + man.i] = true;
  if (man._mc) { ARMY[man.team].p0 -= man._mw; ARMY[man.team].men0--; }      // (counted aboard: morale.js; the row counts him from here)
  const r = massAddRow(man.team, man.i, { x: x, z: z }, 1), C = STORE.cols;
  C.heading[r] = h; if (C.cap) C.cap[r] = Math.max(0.55, Math.min(1, man.hp / (man.maxHp || 1)));
  if (F) { F.rows.push(r); if (F.rowSet) F.rowSet.add(r); }
  massDropObj(man); man.group = null; man.row = null;
  if (CBZ.massDraw && CBZ.massDraw.added) CBZ.massDraw.added([r]);
  (MASS.outNow || (MASS.outNow = [])).push(r); if (F) F.landed = true; else MASS.fresh = true;
  return true;
};
/* INTO A LINE: the men who have just got out, in two ranks across the way to the enemy, staggered, six metres
   from man to man (what those who walk keep), the one who is furthest left going furthest left. */
function massFan(rows, tx, tz) {
  const C = STORE.cols; if (!C.dgs || rows.length < 3) return; let x = 0, z = 0; for (let i = 0; i < rows.length; i++) { x += C.x[rows[i]]; z += C.z[rows[i]]; } x /= rows.length; z /= rows.length;
  let fx = tx - x, fz = tz - z; const l = Math.hypot(fx, fz); if (!(l > 1)) return; fx /= l; fz /= l; const sx = fz, sz = -fx, by = rows.slice().sort(function (a, b) { return (C.x[a] - C.x[b]) * sx + (C.z[a] - C.z[b]) * sz; }), n = by.length;
  for (let i = 0; i < n; i++) { const r = by[i], u = (i - (n - 1) / 2) * 3, v = i & 1 ? -5 : 1; C.dgx[r] = x + sx * u + fx * v; C.dgz[r] = z + sz * u + fz * v; C.dgt[r] = MASS.I ? MASS.I.simT : 0; C.dgs[r] = 2; }
}
function massOut(F) { const L = MASS.outNow; if (!L || !L.length) return null; const a = L.filter(function (r) { return !F || F.rows.indexOf(r) >= 0; }); MASS.outNow = F ? L.filter(function (r) { return a.indexOf(r) < 0; }) : []; return a; }
// once the last of them is out: their squads, and the order they came with
MASS.landed = function (F) { if (!F || !F.landed) return; F.landed = false; MASS.buildSquads(); MASS.orderRows(F.rows, F.order, function (r, i) { return F.homeOf(i); }); const L = massOut(F), o = F.order; if (L && o && !o.dig && o.at) massFan(L, o.at.x, o.at.z); };      // (told to dig in each has his place already)
MASS.removeRows = function (rows) {
  if (!MASS.on) return;
  const C = STORE.cols;
  for (let j = 0; j < rows.length; j++) {
    const r = rows[j];
    const m = STORE.ref[r];
    if (m) { const k = men.indexOf(m); if (k >= 0) men.splice(k, 1); massDropObj(m); STORE.ref[r] = null; }
    MASS.ghosts.delete(r);
    if (MASS.park.has(r)) { massDropObj(MASS.park.get(r)); MASS.park.delete(r); }
    C.life[r] = 3;
    STORE.free(r);
  }
  MASS.buildSquads();
  if (CBZ.massDraw) CBZ.massDraw.died();
};
/* A FORCE'S ORDER ON ITS ROWS: the squads they are in march on the order's
   point (an attack) or on the middle of their homes (hold, move, withdraw) */
const ORDER_K = { hold: 1, move: 2, attack: 3, press: 3, withdraw: 4 };
MASS.orderRows = function (rows, order, homeOf) {
  if (!MASS.on || !MASS.I) return;
  const C = STORE.cols, k = order ? (ORDER_K[order.type] || 0) : 0;
  const acc = new Map();
  for (let j = 0; j < rows.length; j++) {
    const r = rows[j], q = C.sqd ? C.sqd[r] : -1;
    if (q < 0) continue;
    let p = order && order.at ? order.at : null;
    if (homeOf && k && k !== 3) { const h = homeOf(r, C.spawnI[r]); if (h) p = h; }
    if (C.dgs) { C.dgs[r] = order && order.dig && p ? 1 : 0; if (C.dgs[r]) { C.dgx[r] = p.x; C.dgz[r] = p.z; } }
    if (!p) continue;
    const a = acc.get(q) || { x: 0, z: 0, n: 0 };
    a.x += p.x; a.z += p.z; a.n++;
    acc.set(q, a);
  }
  acc.forEach(function (a, q) {
    MASS.I.squadOrder(q, k === 0 ? null : { keep: (order && order.keep) || 0, kind: k === 3 ? (order && order.type === "press" ? "press" : "advance") : k === 2 ? "move" : "hold", x: a.x / a.n, z: a.z / a.n, dig: !!(order && order.dig) });
  });
};

/* ---------------------------------------------------------------- squads (what gets a rig) */
/* A squad is men of the core: they get rigs when you are near and give them
   back when you leave. A hull, an animal and the man you play are the page's
   own bodies and never in one. `ext` says so, but only from the core's next
   step on (massSyncExt); a force is booked into squads before that, so the
   body itself is asked as well. Booked like men, a column's hulls were
   demoted when you drove off: gone from `men`, nobody dead. */
function massOwn(r) { const C = STORE.cols, m = STORE.ref[r]; return !!((C.ext && C.ext[r]) || (m && !m.puppet)); }
MASS.buildSquads = function () {
  const C = STORE.cols;
  let n = 0;
  for (let r = 0; r < STORE.rows; r++) if (C.squad[r] >= n && !massOwn(r)) n = C.squad[r] + 1;
  const mem = new Int32Array(n * 10).fill(-1), cnt = new Uint8Array(n);
  for (let r = 0; r < STORE.rows; r++) {
    const q = C.squad[r];
    if (q < 0 || C.life[r] === 0 || cnt[q] >= 10 || massOwn(r)) continue;
    mem[q * 10 + cnt[q]++] = r;
  }
  MASS.sq = { n: n, mem: mem, cnt: cnt, cx: new Float32Array(n), cz: new Float32Array(n), men: new Int32Array(n),
    tier: new Uint8Array(n).fill(2), want: new Uint8Array(n).fill(2), forced: new Uint8Array(n), hold: new Float32Array(n), building: new Uint8Array(n) };
};

/* ---------------------------------------------------------------- the host's bodies */
// what the core is told about one of the page's own bodies
function massExtOf(m) {
  const E = CBZ.battleInfantry.EXT;
  if (m.vehicle) {
    const ar = m.def && m.def.stats && m.def.stats.armour;
    const thin = ar ? Math.min(ar.front != null ? ar.front : 1e9, ar.side != null ? ar.side : 1e9, ar.rear != null ? ar.rear : 1e9) : 0;
    return { kind: E.vehicle, w: Math.max(m.vwid || 2.5, m.vlen || 5) * 0.75, h: m.vheight || 2.4, mm: thin < 1e9 ? thin : 0 };
  }
  if (m.beast) return { kind: E.beast, w: Math.max(0.4, m.bodyL || 1.6), h: Math.max(0.3, (m.bodyY0 || 0) + (m.bodyH || 1)), mm: 0 };
  return { kind: E.man, w: 0.5, h: 1.8, mm: 0 };
}
const _POST = { stand: 0, crouch: 1, rush: 0, prone: 2 };
// every page body's row, written before the core steps: where it is, how it stands, whether it lives
function massSyncExt() {
  const C = STORE.cols, I = MASS.I, E = MASS.ext;
  E.length = 0;
  for (let i = 0; i < men.length; i++) {
    const m = men[i];
    if (m.puppet || m.row == null || m.row < 0) continue;
    const r = m.row;
    if (!C.ext[r]) { const x = massExtOf(m); I.addExt(r, m.team === "blue" ? 1 : 0, x.kind, x.w, x.h, x.mm); }
    E.push(r);
    C.x[r] = m.pos.x; C.y[r] = m.pos.y; C.z[r] = m.pos.z;
    C.heading[r] = m.vehicle ? (m.h || 0) : m.beast ? (Math.PI / 2 - (m.heading || 0)) : (m.yaw || 0);
    C.vx[r] = m._vx || 0; C.vz[r] = m._vz || 0;
    C.post[r] = m.beast || m.vehicle ? 0 : (m.downed ? 2 : (_POST[m.stance] || 0));
    C.life[r] = m.dead ? 4 : m.fled ? 3 : m.routed ? 2 : 1;
    C.down[r] = m.downed ? 1 : 0;
    C.hp[r] = m.hp;
    if (m.lastShotT > simT - 0.12) C.flashT[r] = m.lastShotT;
  }
  /* THE HOST'S OWN PEOPLE IN THIS WAR (HOST.targets: Gang City's player, for
     a side that is hostile to him): a row each, on the other side of the one
     hostile to him, so the core's men see him and shoot at him; their rounds
     come back through massExtHits into his own hurt. Not a target (nobody
     hostile, or dead): the row stands down (fled), and comes back when he is. */
  if (HOST.targets) {
    const H = MASS.hostRows || (MASS.hostRows = new Map());
    const seen = _hostSeen; seen.clear();
    ["red", "blue"].forEach(function (t, s) {
      _hostOut.length = 0;
      _hostAsk.team = t; _hostAsk.pos.x = teamCOM[t].x; _hostAsk.pos.z = teamCOM[t].z;
      try { HOST.targets(_hostAsk, 1e7, _hostOut, null); } catch (e) {}
      for (let k = 0; k < _hostOut.length; k += 2) {
        const a = _hostOut[k];
        if (!a || seen.has(a)) continue;
        seen.add(a);
        let r = H.get(a);
        if (r == null) { r = STORE.alloc(s ? "red" : "blue", "man"); H.set(a, r); STORE.ref[r] = a; a.row = r; }
        if (!C.ext[r]) I.addExt(r, s ? 0 : 1, CBZ.battleInfantry.EXT.man, 0.5, 1.8, 0);
        C.side[r] = s ? 0 : 1;
        if (a.hostActor) { I.hostRow = r; I.hostSee = a.seenR == null ? 1e9 : a.seenR; }
        C.x[r] = a.pos.x; C.y[r] = a.pos.y; C.z[r] = a.pos.z; C.heading[r] = a.yaw || 0;
        C.vx[r] = 0; C.vz[r] = 0; C.post[r] = a.stance === "crouch" ? 1 : 0; C.life[r] = a.dead ? 4 : 1; C.down[r] = 0;
        E.push(r);
      }
    });
    H.forEach(function (r, a) { if (!seen.has(a)) C.life[r] = 3; });
  }
  MASS.fullRows = E;
}
const _hostSeen = new Set(), _hostOut = [], _hostAsk = { team: "red", pos: { x: 0, y: 0, z: 0 }, yaw: 0, _brain: null };
/* THE ORDERS, on the core: a side advances on the enemy's middle, or holds */
let massOrderT = -9;
function massOrders(now) {
  if (!now && simT - massOrderT < 1) return;
  massOrderT = simT;
  const I = MASS.I;
  ["red", "blue"].forEach(function (t, s) {
    const f = teamCOM[t === "red" ? "blue" : "red"];
    const hold = ORDER[t] === "hold" && !HUNT[t];
    I.order[s] = { kind: hold ? "hold" : "advance", x: hold ? NaN : f.x, z: hold ? NaN : f.z };     // a held line holds where it stands
  });
}

/* ---------------------------------------------------------------- the step */
MASS.step = function (sdt) {
  const t0 = performance.now();
  if (MASS.fresh) { MASS.fresh = false; MASS.buildSquads(); massOrders(true); ['red', 'blue'].forEach(function (t, s) { const L = (MASS.outNow || []).filter(function (r) { return STORE.cols.side[r] === s; }), f = teamCOM[t === 'red' ? 'blue' : 'red']; massFan(L, f.x, f.z); }); MASS.outNow = []; }      // (men out of their hulls: into squads, under their side's order)
  massSyncExt();
  const t1 = performance.now();
  MASS.acc += sdt;
  // the core's own clock: fixed steps of DT, the page's sub-steps accumulated
  let k = 0;
  while (MASS.acc >= MASS.DT && k++ < 4) {
    MASS.acc -= MASS.DT;
    massOrders(false);
    // the army morale the page steps over every man (morale.js: CBZ.brain.morale), into the core
    for (let s = 0; s < 2; s++) { const A = ARMY[s ? "blue" : "red"]; if (A) { MASS.I.army[s].morale = A.morale; MASS.I.army[s].broken = !!A.broken; MASS.I.army[s].shock = A.shock || 0; } }      // (the shock too: infantry.js leaves the last deaths out of it before it lets a squad go)
    const I = MASS.I;
    const cp = CBZ.camera ? CBZ.camera.position : { x: HOST.cx, z: HOST.cz };
    I.camX = cp.x; I.camZ = cp.z; I.shotR = typeof document !== "undefined" ? 260 : 0;
    I.step(MASS.DT);
    MASS.lastStepT = simT;
    if (I.nadeFx.length) massNadeFx(I.nadeFx);
    massEvents(I.events, I.nEv); I.nEv = 0;
    massExtHits(); I.nExt = 0;
    massShots(); I.nShot = 0;
  }
  if (MASS.acc > MASS.DT * 4) MASS.acc = 0;     // a machine that cannot keep up runs the battle slower, never coarser
  MASS.stats.ms.sync += t1 - t0; MASS.stats.ms.step += performance.now() - t1;
};

/* THE CORE'S GRENADES, SEEN. It throws them, flies them and does the wounding;
   the page shows the arm come over, the thing in the air, and the burst (the
   same M67 burst fire.js's own men get, with the core's blast not run twice). */
const NV = [];
function massNadeFx(L) {
  const cam = CBZ.camera && CBZ.camera.position;
  for (let i = 0; i < L.length; i++) {
    const n = L[i], m = n.r >= 0 ? STORE.ref[n.r] : null;
    const d2 = cam ? (n.x1 - cam.x) * (n.x1 - cam.x) + (n.z1 - cam.z) * (n.z1 - cam.z) : 1e9;
    if (n.k === "throw") {
      if (MASS.mute || d2 > 200 * 200) continue;
      if (m && m.puppet && !m.dead && m.char && CBZ.soldier) { try { CBZ.soldier.throwGrenade(m.char, { dur: 1.25 }); } catch (e) {} }
      const y0 = HOST.groundAt(n.x0, n.z0) + 1.75, y1 = HOST.groundAt(n.x1, n.z1) + 0.04;
      NV.push({ x0: n.x0, z0: n.z0, y0: y0, x1: n.x1, z1: n.z1, y1: y1, t0: simT + n.rel, T: Math.max(0.5, n.fly), mesh: null, r: n.r });
      if (MASS.onNade) MASS.onNade(n, m, d2);
      continue;
    }
    // it goes off
    for (let k = NV.length - 1; k >= 0; k--) if (Math.abs(NV[k].x1 - n.x1) + Math.abs(NV[k].z1 - n.z1) < 0.01) { if (NV[k].mesh) CBZ.scene.remove(NV[k].mesh); NV.splice(k, 1); }
    MASS.lastBlast = { t: simT, x: n.x1, z: n.z1, R: 12, W: 0.18 };
    if (MASS.mute || !STUDIO || !STUDIO.boom) continue;
    MASS.quiet = true;
    try { STUDIO.boom({ x: n.x1, y: HOST.groundAt(n.x1, n.z1) + 0.3, z: n.z1 }, { mun: "m67", by: m || (n.r >= 0 ? massGhost(n.r) : null) }); } catch (e) {}
    MASS.quiet = false;
    if (MASS.onNade) MASS.onNade(n, m, d2);
  }
  L.length = 0;
}
function massNadeDraw(dt) {
  for (let i = NV.length - 1; i >= 0; i--) {
    const n = NV[i], t = simT - n.t0;
    if (t < 0) continue;
    if (!n.mesh) { try { n.mesh = nadeMesh(); } catch (e) { n.mesh = null; } if (!n.mesh) { NV.splice(i, 1); continue; } }
    const u = Math.min(1, t / n.T), h = 4.9 * n.T * n.T;            // (the arc a thing thrown for T seconds makes)
    n.mesh.position.set(n.x0 + (n.x1 - n.x0) * u, n.y0 + (n.y1 - n.y0) * u + h * u * (1 - u), n.z0 + (n.z1 - n.z0) * u);
    if (u < 1) n.mesh.rotation.x += dt * 9;
    if (t > n.T + 6) { CBZ.scene.remove(n.mesh); NV.splice(i, 1); }
  }
}
/* ---------------------------------------------------------------- what the core said */
let massShotN = 0;
const _mates7 = [];
function massEvents(E, n) {
  const t0 = performance.now();
  const C = STORE.cols, EV = CBZ.battleInfantry.EV;
  for (let i = 0; i < n; i++) {
    const ty = E[i * 4], a = E[i * 4 + 1] | 0, b = E[i * 4 + 2] | 0, v = E[i * 4 + 3];
    if (ty === EV.kill || ty === EV.down) {
      const team = C.side[a] ? "blue" : "red";
      const killer = b >= 0 ? (STORE.ref[b] || null) : null;
      if (ty === EV.kill) {
        DEADN[team] = (DEADN[team] || 0) + 1;
        const kt = b >= 0 ? (C.side[b] ? "blue" : "red") : (team === "red" ? "blue" : "red");
        if (kt !== team && stats[kt]) stats[kt].kills++;
        if (killer && !killer.dead) { killer.kills = (killer.kills || 0) + 1; if (killer.wid) gunLedger(killer.wid).kills++; }
        const g = MASS.ghosts.get(a);
        if (g) { g.dead = true; g.hp = 0; }
        if (CBZ.massDraw) CBZ.massDraw.died(a);
        if (MASS.park.has(a)) { const pk = MASS.park.get(a); MASS.park.delete(a); massDropObj(pk); }
      }
      if (CBZ.massDraw && CBZ.massDraw.fell) CBZ.massDraw.fell(a, ty === EV.kill);
      if (ARMY[team]) MO.deathShock(ARMY[team], (MASS.unitOf[C.unit[a]] || {}).w || 1);
      // the page's own men standing next to him felt it
      const near = fineNear(C.x[a], C.z[a], 7, _mates7);
      for (let k = 0; k < near.length; k++) {
        const o = near[k];
        if (o.dead || o.team !== team || o.beast || o.puppet) continue;
        o.supp = Math.min(SUPP_CAP, (o.supp || 0) + SUPP_MATE);
      }
      const m = STORE.ref[a];
      if (m && m.puppet) puppetFalls(m, ty === EV.kill, killer || (b >= 0 ? massGhost(b) : null));
      if (ty === EV.down && CBZ.warActing) CBZ.warActing.event("down", a, b);
      if (C.anc[a] && CBZ.warLegion) CBZ.warLegion.falls(a);
    } else if (ty === EV.hit) {
      const m = STORE.ref[a];
      puppetBleeds(m, a, b, v);
      if (m && m.puppet && !m.dead && m.char && CBZ.soldier && CBZ.soldier.hit) {
        // where it took him and the way it was going (the core's own trace), and what it leaves: a limp, a
        // dead arm, a hand on the gut. Never the rig's own knock-down: whether he goes down is the core's to
        // say, and a rig that fell on its own got up again while its man was still shooting.
        if (!massLies(C, a)) {
          try { CBZ.soldier.hit(m.char, { sev: Math.min(0.76, v * 1.2 + 0.15), dirX: Math.sin(C.hda[a]), dirZ: Math.cos(C.hda[a]), zone: v > 0.08 ? _HITZ[C.hz[a]] || undefined : undefined, running: false }); } catch (e) {}
        }
      }
    } else if (ty === EV.vault || ty === EV.dive) {
      const m = STORE.ref[a];
      if (m && m.puppet && !m.dead && m.char && CBZ.soldier && camDist2(m.pos) < 120 * 120) {
        const h = C.heading[a], dx = ty === EV.vault ? C.cpx[a] - C.x[a] : Math.sin(h), dz = ty === EV.vault ? C.cpz[a] - C.z[a] : Math.cos(h), l = Math.hypot(dx, dz) || 1;
        try {
          if (ty === EV.dive) CBZ.soldier.dive(m.char);
          else CBZ.soldier.vault(m.char, { ledgeX: C.x[a] + dx / l * 0.6, ledgeZ: C.z[a] + dz / l * 0.6, top: MASS.I.groundAt(C.x[a], C.z[a]) + v, dirX: dx / l, dirZ: dz / l, span: Math.max(0.3, l - 1.2), dur: C.vlt[a] });
        } catch (e) {}
      }
    } else if (ty === EV.crack) {
      const m = STORE.ref[a];
      if (m && !m.puppet && !m.dead && !m.beast) {
        m.supp = Math.min(SUPP_CAP, (m.supp || 0) + SUPP_SNAP * (0.45 + 0.8 * v));
        if (CBZ.combatIQ && CBZ.combatIQ.suppress) CBZ.combatIQ.suppress(m, 0.4 + 0.4 * v);
      }
    } else if (ty === EV.fled) {
      const team = C.side[a] ? "blue" : "red";
      ARMY[team].fled++;
      const g = MASS.ghosts.get(a);
      if (g) g.fled = true;
      if (MASS.park.has(a)) { const pk = MASS.park.get(a); MASS.park.delete(a); massDropObj(pk); }
      const m = STORE.ref[a];
      if (m && m.puppet) { m.fled = true; m.group.visible = false; }
    } else if (ty === EV.gun) {
      // the gunner is down and his mate has the gun: his own rifle stays where the gun was
      const ua = C.unit[a]; C.unit[a] = C.unit[b]; C.unit[b] = ua;
      const m = STORE.ref[a], o = STORE.ref[b];
      if (o && o._dropped) { const k = dropGuns.indexOf(o._dropped); if (k >= 0) dropGuns.splice(k, 1); if (o._dropped.parent) o._dropped.parent.remove(o._dropped); o._dropped = null; }
      if (m && m.puppet && !m.dead) { if (CBZ.warActing) CBZ.warActing.clear(m); if (m.group.visible && m._weaponProp) dropRifle(m, null); }
      if (m) massArm(m, a);
      const g = MASS.ghosts.get(a), u = MASS.unitOf[C.unit[a]];
      if (g && u) { g.wid = u.wid; g.weapon = GUN_NAME[u.wid]; }
    } else if (ty === EV.rout) {
      const m = STORE.ref[a];
      if (m && m.puppet) m.routed = true;
      if (C.anc[a] && CBZ.warLegion) CBZ.warLegion.runs(a);
    } else if (ty === EV.throw) { if (CBZ.warLegion) CBZ.warLegion.threw(a); }
    else if (ty === EV.shield) { if (!C.anc[a]) massSheet(a, v); else if (CBZ.warLegion) CBZ.warLegion.shieldGone(a); }
    else if (ty === EV.swing || ty === EV.strike) massBlow(ty === EV.swing, a, b, v);
  }
  MASS.stats.ms.events += performance.now() - t0;
}
MASS.events = massEvents;
/* A BLOW AT ARM'S LENGTH, SEEN. The core throws it (EV.swing: it lands v seconds
   from now) and then says how it went (EV.strike: 0 he missed or it was knocked
   aside, 0.5 it met a plate or a helmet, 1 it went in, 2 it put the man on his
   back, 3 a throwing spear went into him). A long gun is swung as one
   (entities/riflefight.js); a knife or a fist is the shared strike layer's; a
   legionary's sword is legion.js's (his blow has no EV.swing: it is thrown as it lands). */
function massBlow(thrown, a, b, v) {
  const C = STORE.cols, m = STORE.ref[a], o = b >= 0 ? STORE.ref[b] : null;
  const LG = C.anc[a] ? CBZ.warLegion : null, k = LG ? "gladius" : MASS.I.meleeKind ? MASS.I.meleeKind(a) : "butt", RF = CBZ.rifleFight, BF = CBZ.bladeFight;
  const near = m && m.pos && camDist2(m.pos) < 90 * 90;
  const sfx = (n, vol) => { if (near) try { CBZ.sfx(n, { dist: Math.sqrt(camDist2(m.pos)), ghost: true, volume: vol }); } catch (e) {} };
  let dx = b >= 0 ? C.x[b] - C.x[a] : 0, dz = b >= 0 ? C.z[b] - C.z[a] : 1; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
  if (thrown) {
    if (!m || !m.puppet || m.dead || !m.char) return;
    m.yaw = Math.atan2(dx, dz);
    if ((k === "knife" || k === "slash" || k === "whip") && BF && camDist2(m.pos) < 90 * 90 && BF.swing(m, k, o, v)) { m._cqb = true; m._cqbT = 1.2; return; }
    if ((k === "bayonet" || k === "butt") && RF && m._weaponProp && RF.swing(m, k === "butt" ? "butt" : "thrust", o, v)) { m._cqb = true; m._cqbT = 1.2; return; }
    const anim = k === "fist" ? "cross" : k === "butt" ? "butt" : "stab", imp = (CBZ.meleePoses && CBZ.meleePoses.impactP) || 0.45;
    m.char.punchKind = anim; m.char.punchArm = "rear"; m.char.punchDur = m.char.punchT = Math.max(0.36, v / imp);
    m._cqbT = 1.2;
    return;
  }
  const seen = o && (o.puppet || C.ext[b] === 1) && !o.dead && !o.downed && o.char;
  if (LG && v < 3) LG.strikes(a, b, v);
  if (b >= 0 && C.anc[b] && CBZ.warLegion) CBZ.warLegion.struck(b, v);
  if (v <= 0) {
    sfx("whoosh", 0.4);
    if (seen && RF) { if (!RF.parry(o, (a + b) & 1 ? 1 : -1) && BF) BF.parry(o); }
    return;
  }
  // (a sword on a shield's boards; anything else is a body)
  if (LG && v < 1) sfx("door_close", 0.5); else sfx("punch", v >= 1 ? 0.85 : 0.5);
  if (v >= 1 && m && BF && (k === "knife" || k === "slash" || k === "whip")) BF.landed(m);
  if (seen) blowTaken(o, v, k, dx, dz);
  if (C.ext[b] && o && !o.dead && (!o.beast || LG) && !o.vehicle && (m || LG)) hurtMan(o, (v >= 3 ? 70 : k === "gladius" ? 36 : k === "bayonet" ? 34 : k === "knife" ? 26 : k === "slash" ? 17 : k === "butt" ? 20 : k === "whip" ? 18 : 11) * (v < 1 ? 0.25 : 0.8 + lcg() * 0.5), { by: m || massGhost(a), cause: k });
  if (o && o.you && CBZ.shake) CBZ.shake(v >= 1 ? 0.5 : 0.25);
}
/* HE BLEEDS. A round of the core's stopped in a man and nothing showed it: no hole,
   no spray, no blood under him, a field of clean dead. Where it took him and the way
   it was going are the core's own trace (hz, hda); the hole is systems/wounds.js's,
   the blood systems/gore.js's, and it runs on, onto the ground when he is down. */
const _pbP = { x: 0, y: 0, z: 0 }, _pbD = { x: 0, y: 0, z: 0 };
function puppetBleeds(m, r, by, v) {
  if (!m || !m.puppet || m.dead || !m.char || !m.group || !m.group.parent || !(v > 0.04) || camDist2(m.pos) > 80 * 80) return;
  const C = STORE.cols, I = MASS.I, zone = _HITZ[C.hz[r]] || "torso", h = C.hda[r], S = m.char.skinSlots;
  const cut = I.cutT && I.simT - (I.cutT[r] == null ? -9 : I.cutT[r]) < 0.3 ? I.cut[r] : 0;
  _pbD.x = Math.sin(h); _pbD.y = 0; _pbD.z = Math.cos(h);
  // the part itself, wherever his body is by now
  const L = S && (zone === "head" ? S.head : zone === "legL" || zone === "legR" ? S.legs : zone === "armL" || zone === "armR" ? S.arms : S.torso);
  let part = L && L.length ? L[(zone === "legR" || zone === "armR") && L[1] ? 1 : 0] : null;
  if (!part || !part.geometry) part = S && S.torso && S.torso[0];
  if (!part || !part.geometry) return;
  if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
  const B = part.geometry.boundingBox, P = _evV, j = lcg() - 0.5, k = lcg() - 0.5;
  P.set((B.min.x + B.max.x) / 2 + (B.max.x - B.min.x) * 0.5 * j, B.min.y + (B.max.y - B.min.y) * (zone === "gut" ? 0.18 : 0.5 + 0.45 * k), (B.min.z + B.max.z) / 2);
  part.updateWorldMatrix(true, false); part.localToWorld(P);
  const deep = zone === "head" || zone === "torso" || zone === "gut" ? 0.15 : 0.07;
  _pbP.x = P.x - _pbD.x * deep; _pbP.y = P.y; _pbP.z = P.z - _pbD.z * deep;
  const from = by >= 0 ? by : -1, amt = Math.min(1.7, 0.45 + v);
  try {
    if (cut !== 2 && CBZ.bodyWound) CBZ.bodyWound(m, _evW.set(_pbP.x, _pbP.y, _pbP.z), { head: zone === "head", cal: 0.85, mm: 5.6, melee: cut === 1 ? "stab" : cut === 3 || cut === 4 ? "blade" : undefined, dir: _pbD, fromX: from >= 0 ? C.x[from] : m.pos.x - _pbD.x * 50, fromZ: from >= 0 ? C.z[from] : m.pos.z - _pbD.z * 50 });
    if (CBZ.goreImpact) {
      if (cut) { CBZ.goreImpact(_pbP.x, _pbP.y, _pbP.z, { dir: { x: -_pbD.x * 0.4, y: 0.1, z: -_pbD.z * 0.4 }, amount: (cut === 1 ? 0.6 : cut === 3 ? 0.75 : 0.3) * amt, sfx: false }); }
      else {
        CBZ.goreImpact(_pbP.x, _pbP.y, _pbP.z, { dir: _pbD, amount: amt * 0.6, sfx: false });
        if (v > 0.25) CBZ.goreImpact(P.x + _pbD.x * deep, P.y, P.z + _pbD.z * deep, { dir: _pbD, amount: amt, sfx: false });
      }
    }
    if (cut !== 2 && v > 0.12 && CBZ.goreBleed && (m._bleeds | 0) < 4) {
      m._bleeds = (m._bleeds | 0) + 1;
      const q = part.worldToLocal(new THREE.Vector3(_pbP.x, _pbP.y, _pbP.z)), limb = zone.length === 4 && zone !== "head";
      CBZ.goreBleed(m, { node: part, local: q, dir: q.clone().setY(0).normalize(), lps: Math.min(0.05, 0.012 + 0.03 * v), tau: 28, vessel: limb && v > 0.5 ? (zone[0] === "l" ? "thigh" : "arm") : undefined });
    }
  } catch (e) { if (PROBE) console.error("[gore] " + e); }
}
/* What a blow does to the body that takes it (v as above; dx, dz its way). */
function blowTaken(o, v, k, dx, dz) {
  if (v >= 2 && CBZ.verbs && CBZ.verbs.knockdown) { try { CBZ.verbs.knockdown(o, { variant: "back", dir: { x: dx, z: dz }, ko: false, noKo: true, dur: 0.9 }); } catch (e) {} return; }
  // struck: the head goes with the stock, a man folds round a point
  const ch = o.char, hr = ch.hitReact || (ch.hitReact = { on: false, kind: "snap", t: 0, dur: 0.5, lx: 0, lz: -1, side: "L", amt: 1, blow: "straight" });
  const c = Math.cos(o.yaw || 0), s = Math.sin(o.yaw || 0);
  hr.on = true; hr.t = 0; hr.shot = false; hr.tw = 0; hr.amt = v >= 1 ? 0.85 : 0.45; hr.dur = v >= 1 ? 0.7 : 0.42;
  hr.kind = k === "butt" || k === "fist" || k === "whip" || k === "slash" ? "snap" : "fold"; hr.blow = k === "butt" ? "upper" : k === "whip" ? "hook" : "straight";
  hr.lx = dx * c - dz * s; hr.lz = dx * s + dz * c;
}
/* WHO IS FIGHTING WITH HIS RIFLE: nothing in it, and an enemy a few steps off. He
   comes on with the point in front of him; he does not aim an empty rifle. */
function massClose(m, r, tg) {
  const RF = CBZ.rifleFight, BF = CBZ.bladeFight, C = STORE.cols;
  if (!RF) return;
  let on = false;
  if (tg >= 0 && !C.anc[r] && C.mag[r] <= 0 && !m.downed && !m.dead && !m._carry && m._weaponProp && (m._weaponProp.visible || m.char.bf && m.char.bf.on)) {
    const dx = C.x[tg] - C.x[r], dz = C.z[tg] - C.z[r], d2 = dx * dx + dz * dz, cls = MASS.I.types[C.typ[r]].g.cls, tool = BF && MASS.I.closeTool ? MASS.I.closeTool(r) : null;
    on = d2 < (m._cqb ? 36 : 20) && !(C.ext[tg] > 1) && (tool || cls !== "pistol" && cls !== "rocket" && cls !== "grenade");
    if (on) {
      const f = m.char.fall;
      if (!(f && f.on)) {                                  // squared up to him
        // (his own number: the row's heading is the way he is walking, and he backs off and goes round with his face to him)
        if (!m._cqb || m._cqY == null) m._cqY = m.group.rotation.y;
        let dy = Math.atan2(dx, dz) - m._cqY; while (dy > Math.PI) dy -= 2 * Math.PI; while (dy < -Math.PI) dy += 2 * Math.PI;
        m._cqY += dy * 0.2;
      }
      m.yaw = m.group.rotation.y = m._cqY == null ? m.group.rotation.y : m._cqY;
      if (tool) { if (d2 < 16 || m.char.bf && m.char.bf.on) BF.engage(m, STORE.ref[tg] || m.tgt, tool); } else RF.engage(m, STORE.ref[tg] || m.tgt);
    }
  }
  if (!on && m._cqb) { poseFrom(m, 0.35); RF.leave(m); if (BF) BF.leave(m); m._cqY = null; }
  m._cqb = on;
}

/* THE CORE'S ROUNDS THAT REACHED ONE OF OUR BODIES: flown into him here,
   with fire.js's own anatomy, plates and hull armour (traceBody, armsHit) */
const _xr = { by: null, team: "red", tgt: null, A: null, c: null, v0: 0, k: 0, ox: 0, oy: 0, oz: 0, dx: 0, dy: 0, dz: 0, hk: 1, sT: 0,
  l1: Infinity, l1k: 1, l2: Infinity, l2k: 1, tracer: false };
function massExtHits() {
  const I = MASS.I, E = I.extHits, n = I.nExt, F = I.EXT_F, C = STORE.cols;
  for (let k = 0; k < n; k++) {
    const q = k * F;
    const u = STORE.ref[E[q] | 0];
    if (!u || u.dead || u.fled || u.puppet) continue;
    const sh = E[q + 1] | 0, typ = E[q + 10] | 0;
    const t = I.types[typ];
    if (!t) continue;
    const r = _xr;
    r.by = sh >= 0 ? (STORE.ref[sh] || massGhost(sh)) : null;
    r.team = sh >= 0 ? (C.side[sh] ? "blue" : "red") : (u.team === "red" ? "blue" : "red");
    r.c = t.c; r.v0 = t.v0; r.k = t.k; r.A = null;
    r.ox = E[q + 2]; r.oy = E[q + 3]; r.oz = E[q + 4]; r.dx = E[q + 5]; r.dy = E[q + 6]; r.dz = E[q + 7];
    r.hk = Math.hypot(r.dx, r.dz) || 1; r.sT = E[q + 8] + 40; r.l1 = r.l2 = Infinity; r.l1k = r.l2k = 1;
    r.tgt = u;
    const s0 = E[q + 8];
    if (!traceBody(u, r, s0)) continue;
    armsHit(r, u, E[q + 9]);
  }
}
/* THE ROUNDS ON SCREEN: the line each was flown on, to where it stopped,
   drawn at its real speed (fire.js stepRounds draws the page's own the same
   way). The muzzle flash and the report at the shooter; the strike where it
   stopped. */
function massShots() {
  const I = MASS.I, S = I.shots, n = I.nShot, F = CBZ.battleInfantry.SHOT_F;
  const cam = CBZ.camera && CBZ.camera.position;
  for (let k = 0; k < n; k++) {
    const q = k * F;
    const sh = S[q] | 0, typ = S[q + 10] | 0, t = I.types[typ];
    if (!t) continue;
    const ox = S[q + 1], oy = S[q + 2], oz = S[q + 3], dx = S[q + 4], dy = S[q + 5], dz = S[q + 6], stop = S[q + 7];
    const tracer = S[q + 12] >= 100;
    const V = MASS.vis;
    if (V.length < 900) V.push({ ox: ox, oy: oy, oz: oz, dx: dx, dy: dy, dz: dz, hk: Math.hypot(dx, dz) || 1, v0: S[q + 8], k: S[q + 9], stop: stop,
      t0: MASS.lastStepT - MASS.DT, tracer: tracer, c: t.c, mat: S[q + 12] % 100 | 0, hit: S[q + 11] | 0, landed: false });
    // the shooter: his rig fires (the flash, the smoke, the report, his shoulder) or, past the rigs, the flash where he lies
    const m = STORE.ref[sh];
    if ((massShotN++ & 7) === 0) {
      if (shotsRing.length > 90) shotsRing.shift();
      shotsRing.push({ x: ox, z: oz, t: simT, m: m || null });
    }
    if (QUAL.firstShotT < 0) QUAL.firstShotT = Math.round(simT * 10) / 10;
    QUAL.lastShotT = simT;
    stats[STORE.cols.side[sh] ? "blue" : "red"].shots++;
    if (MASS.mute) { V.length = 0; continue; }          // (the battle is being run on behind a dark picture: loop.js warRoll)
    // THE CRACK of a round past the lens, heard as it passes and before the report (fire.js does its own rounds')
    if (cam && fxSnap < 3) {
      const u = (cam.x - ox) * dx + (cam.y - oy) * dy + (cam.z - oz) * dz;
      if (u > 8 && u < stop) {
        const miss = Math.hypot(ox + dx * u - cam.x, oy + dy * u - cam.y, oz + dz * u - cam.z), v = miss < 8 ? CBZ.ballistics.vAt(S[q + 8], S[q + 9], u) : 0;
        if (v > CBZ.ballistics.SOUND * 1.08) {
          fxSnap++;
          try { CBZ.sfx("bullet_snap", { dist: miss, ghost: true, volume: Math.min(0.85, 1.0 - miss / 8.5) * Math.min(1.15, 0.65 + t.c.mm / 16), delay: CBZ.ballistics.tof(S[q + 8], S[q + 9], u) }); } catch (e) {}
        }
      }
    }
    if (cam) {
      const d2 = (ox - cam.x) * (ox - cam.x) + (oz - cam.z) * (oz - cam.z);
      if (m && m.puppet && !m.dead) {
        m.lastShotT = simT; m.shotsF = (m.shotsF || 0) + 1;
        const w = CBZ.weaponById ? CBZ.weaponById(m.wid) : null;
        const A = armOf(m);
        let from = d2 < 130 * 130 && CBZ.actorMuzzle ? CBZ.actorMuzzle(m, _muz) : null;
        if (!from) from = _muz.set(ox, oy, oz);
        try { armsMuzzle(m, A, w, from, dx / (Math.hypot(dx, dz) || 1), dz / (Math.hypot(dx, dz) || 1), d2); } catch (e) {}
      } else if (d2 < 240 * 240 && CBZ.tracer && fxBudget < 26) {
        fxBudget++;
        _evV.set(ox, oy, oz); _evW.set(ox + dx * 1.2, oy + dy * 1.2, oz + dz * 1.2);
        try { CBZ.tracer(_evV, _evW, { muzzle: true, muzzleScale: 0.9, weapon: t.gunId, hit: false, streak: false }); } catch (e) {}
      }
    }
  }
}
let _evV = null, _evW = null;
CBZ.npcwar.onBoot(function () { _evV = V(); _evW = V(); });
// the rounds in the air, drawn on the frame (and the strike when one lands)
function massDrawRounds(dt) {
  const L = MASS.vis;
  if (!L.length) return;
  const B = CBZ.ballistics, cam = CBZ.camera && CBZ.camera.position;
  for (let i = L.length - 1; i >= 0; i--) {
    const r = L[i];
    const t = simT - r.t0;
    let s = (r.k > 1e-4 ? (r.v0 / r.k) * (1 - Math.exp(-r.k * t)) : r.v0 * t) / r.hk;
    if (s >= r.stop) {
      s = r.stop;
      if (!r.landed) {
        r.landed = true;
        // where it stopped: the ground's own puff, a wall's, a man's (the hit is the wound's own gore)
        if (r.hit < 0 && cam) {
          const x = r.ox + r.dx * s, y = r.oy + r.dy * s, z = r.oz + r.dz * s;
          const mat = r.mat > 0 ? COVER_MATS[r.mat] || "concrete" : groundMatAt();
          const gy = Math.max(y, HOST.groundAt(x, z));
          try { armsImpactAt(x, gy, z, 0, 1, 0, mat, r.c, B.vAt(r.v0, r.k, s * r.hk), false); } catch (e) {}
          if (MASS.onLand) MASS.onLand(x, gy, z, r, mat);       // (somebody is standing there: camera/ride.js)
        }
      }
    }
    if (cam && CBZ.roundStreak) {
      const v = B.vAt(r.v0, r.k, s * r.hk);
      const tail = Math.max(0, s - (r.tracer ? Math.min(14, v * 0.016) : Math.min(8, Math.max(2.5, v * 0.011))));
      if (s > tail + 0.2) {
        const hx = r.ox + r.dx * s, hz = r.oz + r.dz * s;
        const dc2 = (hx - cam.x) * (hx - cam.x) + (hz - cam.z) * (hz - cam.z);
        if (r.tracer ? dc2 < 900 * 900 : dc2 < 110 * 110) {
          CBZ.roundStreak(r.ox + r.dx * tail, r.oy + r.dy * tail, r.oz + r.dz * tail, hx, r.oy + r.dy * s, hz, r.tracer, r.c.tracer || 0xff6a30, r.c.mm, dt);
        }
      }
    }
    if (r.landed && t > 0.05 + r.stop * r.hk / Math.max(60, r.v0)) { L[i] = L[L.length - 1]; L.pop(); }
  }
}

/* ---------------------------------------------------------------- the seam: the page's hits on our men */
// a round from the page's world (fire.js resolveRound) through the rows; returns where one stopped it
MASS.traceRows = function (r, sMax) {
  if (!MASS.on || !MASS.I || !r.c) return sMax;
  const by = r.by && r.by.row != null ? r.by.row : -1;
  return MASS.I.traceRound(r.ox, r.oy, r.oz, r.dx, r.dy, r.dz, r.v0, r.k, r.c, sMax, by, r.team === "blue" ? 1 : 0);
};
// a bite, a crush, a blow on a man of the core (damage.js hurtMan): a wound, in his capacity
function massHurtRow(r, dmg, imp) {
  if (!MASS.on || !MASS.I) return;
  // a blast reaches the rows through MASS.blast (both hosts call it after their own
  // sweep of bodies), never twice through a rig
  if (imp && (imp.cause === "explosion" || imp.cause === "bomb" || imp.blast)) return;
  const by = imp && imp.by && imp.by.row != null ? imp.by.row : -1;
  const now = Math.min(2, dmg / 100);
  MASS.I.wound(r, now, now > 0.25 ? now * 0.01 : 0, by);
  const m = STORE.ref[r];
  if (m && m.puppet) m.hp = STORE.cols.hp[r];
  massEvents(MASS.I.events, MASS.I.nEv); MASS.I.nEv = 0;
}
MASS.hurtGhost = function (g, dmg, imp) { if (!g.dead && !g.fled && !over) massHurtRow(g.row, dmg, imp); };
MASS.hurtPuppet = function (m, dmg, imp) { if (!m.dead && !m.fled && !over) massHurtRow(m.row, dmg, imp); };

/* ---------------------------------------------------------------- the counts (morale, the win check, the HUD) */
/* WHAT IT COST, by side: on their feet, wounded (down, or carried out of it), dead, taken prisoner, run off the field */
MASS.toll = function () {
  const C = STORE.cols, O = { red: { up: 0, hurt: 0, dead: DEADN.red, held: 0, ran: ARMY.red.fled }, blue: { up: 0, hurt: 0, dead: DEADN.blue, held: 0, ran: ARMY.blue.fled } };
  for (let r = 0; r < STORE.rows; r++) {
    if ((C.life[r] !== 1 && C.life[r] !== 2) || C.kind[r] !== 0) continue;
    const q = C.side[r] ? O.blue : O.red, d = C.down ? C.down[r] : 0;
    if (d === 2) q.held++; else if (d === 1 || (C.tied && C.tied[r] === 1)) q.hurt++; else q.up++;
  }
  return O;
};
MASS.count = function (fresh) {
  const C = STORE.cols, K = MASS.cnt;
  if (!fresh && K.at === simT) return K;
  const LF = C.life, SD = C.side, X = C.x, Z = C.z, KD = C.kind, DN = C.down, UN = C.unit, CP = C.cap;
  let a0 = 0, a1 = 0, f0 = 0, f1 = 0, r0 = 0, r1 = 0, b0 = 0, b1 = 0, p0 = 0, p1 = 0;
  let cx0 = 0, cz0 = 0, cx1 = 0, cz1 = 0, ax0 = 0, az0 = 0, ax1 = 0, az1 = 0;
  for (let r = 0, n = STORE.rows; r < n; r++) {
    const l = LF[r];
    if (l !== 1 && l !== 2) continue;
    const x = X[r], z = Z[r];
    const own = !(C.ext && C.ext[r]);
    const u = own ? MASS.unitOf[UN[r]] : null;
    /* a host body's power is the page's own sum for it (morale.js manWeight:
       a tank is a squad's worth, by its hp), the one its p0 was counted in.
       Counted at 1 a head before, a lone M1 read as 95% destroyed in the
       army arithmetic from the first second, and thirty riflemen it was
       killing took heart from it. */
    const eb = own ? null : STORE.ref[r];
    const w = u ? u.w : eb && eb._mw ? eb._mw : 1;
    const hf = u ? (CP ? CP[r] : 1) : eb && eb.maxHp ? eb.hp / eb.maxHp : 1;
    const p = DN && DN[r] ? 0 : w * (0.45 + 0.55 * Math.max(0, Math.min(1, hf)));
    const fighting = l === 1 && !(DN && DN[r]);
    if (SD[r] === 0) {
      a0++; ax0 += x; az0 += z; p0 += p;
      if (l === 2) r0++; else if (fighting) { f0++; cx0 += x; cz0 += z; }
      if (KD[r] !== 0) b0++;
    } else {
      a1++; ax1 += x; az1 += z; p1 += p;
      if (l === 2) r1++; else if (fighting) { f1++; cx1 += x; cz1 += z; }
      if (KD[r] !== 0) b1++;
    }
  }
  K.alive[0] = a0; K.alive[1] = a1; K.fighting[0] = f0; K.fighting[1] = f1; K.routing[0] = r0; K.routing[1] = r1;
  K.beasts[0] = b0; K.beasts[1] = b1; K.pNow[0] = p0; K.pNow[1] = p1;
  K.cx[0] = cx0; K.cz[0] = cz0; K.cx[1] = cx1; K.cz[1] = cz1; K.ax[0] = ax0; K.az[0] = az0; K.ax[1] = ax1; K.az[1] = az1;
  K.at = simT;
  return K;
};
MASS.armies = function () {
  const K = MASS.count();
  ["red", "blue"].forEach(function (t, s) {
    const A = ARMY[t];
    A.alive = K.fighting[s] + K.routing[s]; A.routing = K.routing[s]; A.pNow = K.pNow[s]; A.beasts = K.beasts[s];
  });
};
MASS.com = function () {
  const K = MASS.count();
  ["red", "blue"].forEach(function (t, s) {
    if (K.fighting[s]) { teamCOM[t].x = K.cx[s] / K.fighting[s]; teamCOM[t].z = K.cz[s] / K.fighting[s]; }
    else if (K.alive[s]) { teamCOM[t].x = K.ax[s] / K.alive[s]; teamCOM[t].z = K.az[s] / K.alive[s]; }
  });
  return { red: K.fighting[0], blue: K.fighting[1], liveRed: K.alive[0], liveBlue: K.alive[1] };
};
MASS.inFight = function (team) {
  const s = team === "red" ? 0 : 1, K = MASS.count();
  const A = ARMY[team];
  if (!K.fighting[s] && K.alive[s] && A && A.noFightT >= BREAK_GRACE) return 0;
  return K.fighting[s] || (K.routing[s] && !(A && A.noFightT >= BREAK_GRACE) ? K.routing[s] : 0);
};
MASS.aliveCount = function (team) { const K = MASS.count(); const s = team === "red" ? 0 : 1; return K.fighting[s] + K.routing[s]; };
MASS.seedNav = function (team, seed) {
  const C = STORE.cols, sd = team === "red" ? 0 : 1;
  for (let r = 0, n = STORE.rows; r < n; r++) {
    if (C.side[r] === sd || C.life[r] !== 1 || (C.ext && C.ext[r])) continue;
    seed(C.x[r], C.z[r]);
  }
};

/* ---------------------------------------------------------------- ghosts (rows the page's brains aim at) */
function massGhost(r) {
  let g = MASS.ghosts.get(r);
  if (g) return g;
  const C = STORE.cols, team = C.side[r] ? "blue" : "red";
  const u = MASS.unitOf[C.unit[r]] || {};
  g = {
    ghost: true, row: r, team: team, i: C.spawnI ? C.spawnI[r] : 0, id: team + (C.spawnI ? C.spawnI[r] : r), sq: C.squad[r],
    pos: new THREE.Vector3(C.x[r], C.y[r], C.z[r]), yaw: C.heading[r], heading: C.heading[r],
    hp: C.hp[r], maxHp: 100, dead: C.life[r] === 4, fled: C.life[r] === 3, routed: C.life[r] === 2,
    speed: 0, coverK: 1, eyeH: 1.52, losY: 1.35, aimY: 1.28, headY: 1.62, rad: 0.45, stance: "stand",
    armed: true, weapon: u.wid ? GUN_NAME[u.wid] : null, wid: u.wid || null, tier: u.tr || "pro",
    beast: false, vehicle: false, air: false, supp: 0, kills: 0, used: simT,
  };
  MASS.ghosts.set(r, g);
  MASS.stats.ghosts++;
  return g;
}
MASS.ghost = massGhost;
const _GPOST = ["stand", "crouch", "prone"];
function massGhostSync() {
  const C = STORE.cols;
  MASS.ghosts.forEach(function (g, r) {
    g.pos.x = C.x[r]; g.pos.y = C.y[r]; g.pos.z = C.z[r];
    g.yaw = g.heading = C.heading[r];
    g.hp = C.hp[r];
    const l = C.life[r];
    g.dead = l === 4; g.fled = l === 3; g.routed = l === 2; g.downed = massLies(C, r);
    g.speed = Math.hypot(C.vx[r], C.vz[r]); g._vx = C.vx[r]; g._vz = C.vz[r];
    const p = C.post[r];
    g.stance = _GPOST[p] || "stand";
    g.eyeH = p === 2 ? 0.33 : p === 1 ? 1.05 : 1.52; g.losY = p === 2 ? 0.25 : p === 1 ? 0.87 : 1.35;
    g.aimY = p === 2 ? 0.22 : p === 1 ? 0.8 : 1.28; g.headY = p === 2 ? 0.3 : p === 1 ? 1.08 : 1.62;
  });
}
// pickTarget (physics.js): rows a page brain could have noticed, as ghosts
let _mcG = null;
/* every fighting row of the core without a rig, by side, in 32 m cells
   (rebuilt every 0.35 s); a page brain's search walks it ring by ring
   outward, or, for a reach of kilometres (a rocket battery), the occupied
   cells themselves */
const MC = 32;
function mcKey(cx, cz) { return (cx + 32768) * 65536 + (cz + 32768); }
MASS.cands = function (m, range, out, spot) {
  if (!_mcG || simT - _mcG.at > 0.35) massCandGrid();
  const sd = m.team === "red" ? 1 : 0, cells = _mcG.side[sd], C = STORE.cols;
  const cx = Math.floor(m.pos.x / MC), cz = Math.floor(m.pos.z / MC), R = Math.ceil(range / MC);
  const r2 = range * range;
  let found = 0;
  const visit = function (a) {
    for (let i = 0; i < a.length && found < 24; i++) {
      const r = a[i];
      if ((C.life[r] !== 1 && C.life[r] !== 2) || STORE.ref[r]) continue;
      const ox = C.x[r] - m.pos.x, oz = C.z[r] - m.pos.z, d2 = ox * ox + oz * oz;
      if (d2 > r2) continue;
      const g = massGhost(r);
      if (CBZ.brain.perception.sees(m, g, spot)) { out.push(g, d2); found++; g.used = simT; }
    }
  };
  if ((2 * R + 1) * (2 * R + 1) > cells.size * 2) { cells.forEach(visit); return; }
  for (let ring = 0; ring <= R && found < 24; ring++) {
    for (let dz = -ring; dz <= ring; dz++) {
      const edge = dz === -ring || dz === ring, step = edge ? 1 : Math.max(1, 2 * ring);
      for (let dx = -ring; dx <= ring; dx += step) { const a = cells.get(mcKey(cx + dx, cz + dz)); if (a) visit(a); if (!ring) break; }
    }
  }
};
/* THE NEAREST ENEMY RIFLEMAN OF THE CORE to a point, within R (no sight
   test: a crew knows roughly where the infantry it is fighting is). Returns
   { x, z, d } or null. vehicles.js asks, for a hull's keep-out. */
const _nf = { x: 0, z: 0, d: 0 };
MASS.nearFoe = function (team, x, z, R) {
  if (!MASS.on || !STORE) return null;
  if (!_mcG || simT - _mcG.at > 0.35) massCandGrid();
  const cells = _mcG.side[team === "red" ? 1 : 0], C = STORE.cols;
  const cx = Math.floor(x / MC), cz = Math.floor(z / MC), n = Math.ceil(R / MC);
  let bd = R * R, hit = false;
  for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) {
    const a = cells.get(mcKey(cx + dx, cz + dz));
    if (!a) continue;
    for (let i = 0; i < a.length; i++) {
      const r = a[i];
      if (C.life[r] !== 1 || C.down[r]) continue;
      const ox = C.x[r] - x, oz = C.z[r] - z, d2 = ox * ox + oz * oz;
      if (d2 < bd) { bd = d2; _nf.x = C.x[r]; _nf.z = C.z[r]; hit = true; }
    }
  }
  if (!hit) return null;
  _nf.d = Math.sqrt(bd);
  return _nf;
};
function massCandGrid() {
  const C = STORE.cols;
  const S = _mcG ? _mcG.side : [new Map(), new Map()];
  S[0].forEach(function (a) { a.length = 0; }); S[1].forEach(function (a) { a.length = 0; });
  for (let r = 0, n = STORE.rows; r < n; r++) {
    if (STORE.ref[r] || C.life[r] !== 1 || C.ext[r] || C.down[r]) continue;
    const k = mcKey(Math.floor(C.x[r] / MC), Math.floor(C.z[r] / MC)), M = S[C.side[r]];
    let a = M.get(k);
    if (!a) { a = []; M.set(k, a); }
    a.push(r);
  }
  _mcG = { side: S, at: simT };
}
// the nearest k fighting rows of a side to a point, as (ghost, d2) pairs (a hull's search)
MASS.nearRows = function (team, x, z, range, out, k) {
  if (!_mcG || simT - _mcG.at > 0.35) massCandGrid();
  const cells = _mcG.side[team === "red" ? 0 : 1], C = STORE.cols;
  const cx = Math.floor(x / MC), cz = Math.floor(z / MC), R = Math.ceil(range / MC), r2 = range * range;
  let found = 0;
  const visit = function (a) {
    for (let i = 0; i < a.length; i++) {
      const r = a[i];
      if (C.life[r] !== 1 || STORE.ref[r]) continue;
      const d2 = (C.x[r] - x) * (C.x[r] - x) + (C.z[r] - z) * (C.z[r] - z);
      if (d2 > r2) continue;
      out.push(massGhost(r), d2); found++;
    }
  };
  if ((2 * R + 1) * (2 * R + 1) > cells.size * 2) { cells.forEach(visit); return; }
  for (let ring = 0; ring <= R && found < k; ring++) {
    for (let dz = -ring; dz <= ring; dz++) {
      const edge = dz === -ring || dz === ring, step = edge ? 1 : Math.max(1, 2 * ring);
      for (let dx = -ring; dx <= ring; dx += step) { const a = cells.get(mcKey(cx + dx, cz + dz)); if (a) visit(a); if (!ring) break; }
    }
  }
};
// the densest knot of a side's men (the air's aim point, air.js densestCellOf): rows and rigs alike
MASS.densest = function (team) {
  if (!_mcG || simT - _mcG.at > 0.35) massCandGrid();
  const C = STORE.cols;
  let best = null, bn = 0;
  _mcG.side[team === "red" ? 0 : 1].forEach(function (a) {
    let n = 0, x = 0, z = 0;
    for (let i = 0; i < a.length; i++) { const r = a[i]; if (C.life[r] !== 1) continue; n++; x += C.x[r]; z += C.z[r]; }
    if (n > bn) { bn = n; best = { x: x / n, z: z / n, n: n }; }
  });
  return best;
};

/* ---------------------------------------------------------------- the puppets */
/* A RIG THAT SHOWS ITS ROW. Built inside a per-frame budget (a rig costs
   milliseconds), hidden, and the whole squad shown on one frame. Each frame
   it is put where the row is (carried along its velocity since the core's
   last step), faced as it faces, in its posture; its rifle is laid on the
   row's mark; it fires when the row fires (massShots), flinches when the row
   is hit, falls when the row falls (puppetFalls). */
const _PSTANCE = ["stand", "crouch", "prone"];
const _HITZ = ["", "head", "torso", "gut", "armL", "armR", "legL", "legR"];      // core/infantry.js HITZ
// lying there shot: not the man with his hands up, nor the one walking himself out (core/human.js)
function massLies(C, r) { return !!C.down[r] && (!CBZ.warActing || CBZ.warActing.lies(C, r)); }
function puppetSync(m, dt) {
  const C = STORE.cols, r = m.row, MV = MASS.I.MOVE;
  if (m.dead) return;
  const age = Math.max(0, Math.min(0.15, simT - (MASS.lastStepT || simT)));
  const x = C.x[r] + C.vx[r] * age, z = C.z[r] + C.vz[r] * age;
  const mv = C.mv[r], over = C.vlt[r] > 0;
  m.speed = Math.hypot(C.vx[r], C.vz[r]);
  // (over a wall his feet are as high as the core has them; otherwise on the drawn ground)
  m.pos.set(x, (HOST.bodyY ? HOST.bodyY(m, x, z) : C.y[r]) + (over ? C.y[r] - MASS.I.groundAt(C.x[r], C.z[r]) : 0), z);
  /* HE FACES WHERE THE CORE FACES HIM. The core turns a body at a man's rate;
     the rig only smooths its thirtieth-of-a-second steps. (Before, the rig
     picked its own facing, his path or his mark, and whipped from one to the
     other whenever he stopped.) */
  let d = C.heading[r] - m.yaw;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  m.yaw += d * Math.min(1, dt * 18);
  m.group.rotation.y = m.yaw;
  const p = C.postT[r] > 0 ? C.postTo[r] : C.post[r];
  const lies = massLies(C, r), st = lies ? "prone" : (((m.speed > 3.0 && mv === MV.rush) || mv === MV.drag) && p === 0 ? "rush" : _PSTANCE[p] || "stand");
  if (m.stance !== st) setStance(m, st === "rush" ? "stand" : st);
  m.stance = st;
  m.downed = lies;
  m.routed = C.life[r] === 2;
  m.hp = C.hp[r];
  m.mag = C.mag[r]; m.reloadT = C.reloadT[r];
  // the rattle on him, 0..1: at 1 his head stays down (the core's supp; its men's pinAt is 0.55 to 2.2)
  m.supK = Math.max(0, Math.min(1, C.supp[r] / 1.3 - 0.15));
  // what he is fighting from: the rig ducks behind it, comes up over it, leans round it (ai/squad.js soldierRig)
  const k = m.downed || over ? 0 : C.cvk[r];
  m.inCover = !!k && mv !== MV.rush && mv !== MV.run;
  if (m.inCover) {
    const P = m.post || (m.post = {});
    P.low = k === 1; P.h = k === 1 && C.cvl[r] > 0 ? C.cvl[r] : undefined; P.x = C.cvx[r]; P.z = C.cvz[r]; P.px = k === 2 ? C.cpx[r] : null; P.pz = C.cpz[r];
  }
  m.up = !k || C.up[r] === 1;
  m.blind = !!k && !m.up && simT - C.flashT[r] < 0.8;
  /* HIS MARK, for the rifle's aim (animFrame lays it on with actorAimAt): only
     while he could be aiming at it. A man running, crawling, going down,
     getting up, changing magazines or ducked carries his rifle; he does not
     run with it laid on somebody behind him. */
  const tg = C.tgt[r];
  m.tgt = tg >= 0 ? (STORE.ref[tg] || massGhost(tg)) : null;
  const free = m.up && !over && !m.downed && !m.routed && C.postT[r] <= 0 && C.reloadT[r] <= 0 && C.aidOn[r] < 0 &&
    (mv === MV.hold || mv === MV.glide || mv === MV.step || mv === MV.walk);
  m.sees = tg >= 0 && C.expo[r] > 0 && free;
  if (!m.sees && free && C.lkT[r] > 0 && simT - C.flashT[r] < 2.5) {
    // covering fire into a place: the rifle is on the place
    const T = m._spot || (m._spot = { ghost: true, spot: true, row: -1, pos: V(), aimY: 0.6, eyeH: 1, losY: 0.6, headY: 0.8, dead: false, fled: false, used: 0 });
    T.team = m.team === "red" ? "blue" : "red"; T.used = simT;
    T.pos.set(C.lkx[r], HOST.groundAt(C.lkx[r], C.lkz[r]), C.lkz[r]);
    m.tgt = T; m.sees = true;
  } else if (!m.sees && st === "prone" && !m.downed && C.reloadT[r] <= 0) {
    /* FLAT, THE RIFLE LIES ALONG THE GROUND IN FRONT OF HIM. The low ready is a
       standing man's carry, muzzle down: on his belly it put the barrel 40 cm
       and more into the sand (tools/npcwar-ground-contact.mjs). */
    const T = m._spot || (m._spot = { ghost: true, spot: true, row: -1, pos: V(), aimY: 0.6, eyeH: 1, losY: 0.6, headY: 0.8, dead: false, fled: false, used: 0 });
    T.team = m.team === "red" ? "blue" : "red"; T.used = simT;
    const ax = x + Math.sin(C.heading[r]) * 30, az = z + Math.cos(C.heading[r]) * 30;
    T.pos.set(ax, HOST.groundAt(ax, az), az);
    m.tgt = T; m.sees = true;
  }
  m.slot = m.speed > 0.3 ? "move" : "fire";
  if (m._cqbT > 0) m._cqbT -= dt;
  massClose(m, r, tg);
  if (m._cqb) { m.sees = false; m._rel = true; }
  // (not the man the lens is in: his rifle, already up by his face, swung across the whole picture)
  if (C.reloadT[r] > 0 && !m._rel && !m._carry && m.char && CBZ.soldier && CBZ.soldier.reload) {
    m._rel = true;
    try { CBZ.soldier.reload(m.char, { dur: Math.min(3, C.reloadT[r]) }); } catch (e) {}
  } else if (C.reloadT[r] <= 0) m._rel = false;
  // a wounded man who starts to drag himself off comes out of the fall he is lying in
  if (m.downed && m.speed > 0.12 && m.char && m.char.fall && m.char.fall.on) { poseFrom(m, 0.7); m.char.fall.on = false; m.char._proneB = 1; }
  if (CBZ.warActing) CBZ.warActing.sync(m, C, r);      // (what he is doing besides fighting: src/battle/acting.js)
}
/* HE GOES DOWN. Dead: the page's death (killMan: the ragdoll, the rifle on the
   ground, the kill cam), told where the round took him, which way it was going
   and how he was moving. Wounded: his legs go from under him (the one fall
   every person in the game has, systems/bodyfall.js) and he lies there; before,
   a man shot down lay down, the way he does to take aim. */
const _pf = { by: null, core: true, zone: null, dirX: 0, dirZ: 1, vx: 0, vz: 0, lying: false, cause: null, J: 0, dvx: 0, dvz: 0, dvy: 0 };
function puppetFalls(m, dead, by) {
  if (m.dead) return;
  const C = STORE.cols, r = m.row;
  const zone = _HITZ[C.hz[r]] || "torso", dx = Math.sin(C.hda[r]), dz = Math.cos(C.hda[r]);
  if (!dead) {
    // (his rifle falls beside him: held on to, it lay half a metre into the sand under his hand)
    dropRifle(m, null); m.armed = false;
    const lay = m.stance === "prone" && (m._lieK || 0) > 0.5;      // (flat on his front already: he goes slack there, he is not stood up to fall)
    m.downed = true; setStance(m, "prone");
    if (m.char && CBZ.bodyFall && CBZ.bodyFall.floorOnly && camDist2(m.pos) < 200 * 200) {
      // (a man who will drag himself off goes down onto his front)
      const fwd = lay || C.cap[r] > 0.12;
      try { CBZ.bodyFall.floorOnly(m.char, { dirX: fwd ? Math.sin(m.yaw) : dx, dirZ: fwd ? Math.cos(m.yaw) : dz, zone: zone, dead: false, ko: false, hold: true, landed: lay }); } catch (e) {}
      m._woundSet = true;            // (he is on the floor: no second pose for the wound)
    }
    return;
  }
  const L = MASS.lastBlast, blown = L && simT - L.t < 0.05 && Math.hypot(m.pos.x - L.x, m.pos.z - L.z) < L.R;
  _pf.by = by; _pf.zone = zone; _pf.dirX = dx; _pf.dirZ = dz; _pf.lying = !!m.downed;
  _pf.vx = C.vx[r]; _pf.vz = C.vz[r]; _pf.cause = null; _pf.J = 0; _pf.dvx = _pf.dvz = _pf.dvy = 0;
  if (blown) {
    /* thrown by the charge at his distance: the impulse goes with the blast's
       own fall-off (Z = d / W^(1/3)), so the man on top of it flies and the one
       at the edge is knocked over */
    const d = Math.max(0.6, Math.hypot(m.pos.x - L.x, m.pos.z - L.z)), Z = d / Math.cbrt(L.W);
    const dv = Math.min(12, 9 * Math.pow(1.5 / Math.max(0.6, Z), 1.5));
    _pf.cause = "explosion"; _pf.J = dv * 80; _pf.dvx = dx * dv; _pf.dvz = dz * dv; _pf.dvy = dv * 0.45;
  }
  killMan(m, _pf);
}
/* THE FACES. A crowd body has no eyes and no mouth (it is made to be looked at
   from fifty metres), so a man near the lens must be a rig on the frame the
   lens arrives, not a few frames after it. Two things used to break that on
   every cut: the rigs were scheduled for where the lens HAD been, and a rig
   that dropped out of range was destroyed, so coming back to him meant
   building him again, three squads a frame. The picture was a blank man who
   turned into a person. Now:
     PARKED   a rig that is not needed is taken out of the scene and kept, and
              comes back on the frame it is wanted (up to the device's own cap
              of rigs alive)
     AHEAD    a battle that fits under the cap has every one of its men built
              in the quiet of its first seconds (MASS.ahead)
     THE CUT  when the lens jumps, the bodies are settled for the new place
              after it has moved and before the frame is drawn (MASS.lensMoved),
              with a longer budget: one long frame on a cut is not seen */
function massPark(r, m) {
  // (with an air war on, a man is registered as a thing a bomb can find: rebuilt, not parked)
  if (m.ordTgt || !m.group || m.dead || MASS.park.size >= MASS.caps.full) { massDropObj(m); return; }
  const L = squads[m.team] && squads[m.team][m.sq];
  if (L) { const k = L.indexOf(m); if (k >= 0) L.splice(k, 1); }
  if (CBZ.warActing) CBZ.warActing.clear(m);
  if (m.group.parent) m.group.parent.remove(m.group);
  MASS.park.set(r, m);
}
function massUnpark(r) {
  const m = MASS.park.get(r);
  if (!m) return null;
  MASS.park.delete(r);
  CBZ.scene.add(m.group);
  m.tgt = null; m.sees = false; m._rel = false; m._lieK = 0; m._massWait = false;
  if (m.char) { m.char.fall = null; m.char.soldier = null; m._woundSet = false; }
  return m;
}
// a rig that has just come up is already in his posture: he was lying there all along
function massSettlePose(m) {
  const ch = m.char;
  if (!ch || !CBZ.animChar) return;
  if (CBZ.warActing) CBZ.warActing.settle(m);
  try {
    soldierRig(m);
    if (m.downed && CBZ.bodyFall && CBZ.bodyFall.floorOnly && m.speed < 0.12) CBZ.bodyFall.floorOnly(ch, { dirX: Math.sin(m.yaw), dirZ: Math.cos(m.yaw), dead: false, ko: false, hold: true });
    ch._proneB = m.stance === "prone" && !(ch.fall && ch.fall.on) ? 1 : 0;
    m._lieK = m.stance === "prone" || m.downed ? 1 : 0;
    for (let i = 0; i < 5; i++) CBZ.animChar(ch, m.speed, 0.2);
  } catch (e) {}
}
/* A FEW OF EACH SIDE BEFORE THE LENS, behind the curtain (loop.js curtainStep): a soldier's
   cloth, kit, face and gun are a dozen shaders, and the browser built them on the frame the
   first man came near. Each weapon and each side once, eight men at most, drawn a frame or
   two and put away again. */
MASS.standIns = function () {
  const C = STORE.cols, L = [], had = {}, cam = CBZ.camera, d = new THREE.Vector3();
  if (!cam) return L;
  cam.updateMatrixWorld(); cam.getWorldDirection(d);
  for (let r = 0; r < STORE.rows && L.length < 8; r++) {
    const k = C.side[r] + ":" + C.typ[r];
    if (had[k] || C.life[r] !== 1 || STORE.ref[r]) continue;
    had[k] = 1;
    let m = MASS.park.get(r);
    if (!m) { m = massMakeObj(r); if (m) massPark(r, m); }
    if (!m || !m.group || !MASS.park.has(r)) continue;
    const n = L.length;
    m.group.position.set(cam.position.x + d.x * 6 + d.z * (n - 3.5) * 0.7, cam.position.y + d.y * 6 - 1, cam.position.z + d.z * 6 - d.x * (n - 3.5) * 0.7);
    m.group.visible = true; CBZ.scene.add(m.group); L.push(m);
  }
  return L;
};
MASS.ahead = function (ms) {
  const Q2 = MASS.sq, C = STORE.cols;
  if (!Q2 || MASS.total > MASS.caps.full || MASS.aheadDone || (AIR && AIR.on)) return;
  const lim = performance.now() + ms;
  for (let q = 0; q < Q2.n; q++) for (let j = 0; j < Q2.cnt[q]; j++) {
    const r = Q2.mem[q * 10 + j], l = C.life[r];
    if (l !== 1 || STORE.ref[r] || MASS.park.has(r) || MASS.park.size >= MASS.caps.full) continue;
    const m = massMakeSome(r, lim); if (m === undefined) return;
    if (m) massPark(r, m);
    if (performance.now() > lim) return;
  }
  MASS.aheadDone = true;
};
/* AND IF IT STILL RUNS SLOW, FEWER. A second of frames past 21 ms takes a sixth
   of the whole bodies off (the farthest squads first), down to forty. It is
   never given back in the same battle: bodies that come and go are worse to
   look at than fewer of them. (loop.js, with the wall's own frame time) */
MASS.govern = function (ms) {
  const G = MASS.gov;
  if (!G || !MASS.caps || !(ms > 0) || ms > 400 || MASS.rows <= MASS.caps.full) return;
  G.ms += (ms - G.ms) * 0.06;
  G.bad = G.ms > 21 ? G.bad + ms : 0;
  if (G.bad > 1000 && MASS.caps.full > 40) { MASS.caps.full = Math.max(40, Math.round(MASS.caps.full * 5 / 6)); G.bad = -1500; G.cuts++; }
};
/* what building bodies has cost (ms): at each cut, and in the battle's first
   seconds (__battle.bodies() reads it: a long frame is this, or it is not) */
MASS.cost = { cuts: [], start: 0, startMax: 0, ahead: 0, aheadMax: 0, built: 0, parkedBack: 0 };
/* after the camera has moved this frame, before it is drawn (loop.js) */
MASS.lensMoved = function () {
  if (!MASS.on || !MASS.sq || !CBZ.camera) return;
  const p = CBZ.camera.position, L = MASS.lens || (MASS.lens = { x: p.x, z: p.z });
  const far = Math.hypot(p.x - L.x, p.z - L.z);
  L.x = p.x; L.z = p.z;
  if (far < 8) return;
  MASS.schedAt = simT;
  const c0 = performance.now(), b0 = MASS.cost.built, k0 = MASS.cost.parkedBack;
  massSchedule(0);
  massBuild(MASS.caps.promote >= 3 ? 24 : MASS.caps.promote === 2 ? 12 : 8, true);      // (desktop, tablet, phone)
  for (let i = 0; i < men.length; i++) { const m = men[i]; if (m.puppet) puppetSync(m, 1); }
  // and in the clothes for this distance: they used to change into them a few frames after the cut
  CBZ.camera.updateMatrixWorld();
  for (let i = 0; i < men.length; i++) {
    const m = men[i], ch = m.char;
    if (!ch || !ch._autoLod || !m.group.parent || camDist2(m.pos) > 45 * 45) continue;
    m.group.updateMatrixWorld(true); ch._tierWait = 90;
    try { ch._autoLod(true); } catch (e) {}
  }
  // (and nobody changes form over a cut: the last shot's men have nothing to thin out over)
  if (CBZ.massDraw) { const D = CBZ.massDraw; if (D.near && D.near.clear) D.near.clear(); if (D.far && D.far.clear) D.far.clear(); D.frame(0); }
  const K = MASS.cost;
  if (K.cuts.length < 200) K.cuts.push({ t: Math.round(simT * 10) / 10, ms: Math.round((performance.now() - c0) * 10) / 10, built: K.built - b0, back: K.parkedBack - k0, waiting: MASS.pending.length });
};
/* THE DEAD NEAR THE LENS HAVE FACES TOO: a crowd corpse the lens walks up to
   becomes a rig lying the way his fall left him, one a frame, nearest first. */
function massRaiseDead() {
  const C = STORE.cols, D = CBZ.massDraw;
  if (!D || !D.on || !CBZ.camera || !(CBZ.bodyFall && CBZ.bodyFall.start) || corpses.length >= CORPSE_MAX) return;
  const cp = CBZ.camera.position;
  if (simT - (MASS.deadScanT || -9) > 0.5 || (MASS.deadScanT || 0) > simT) {
    MASS.deadScanT = simT; MASS.deadUp.length = 0;
    for (let r = 0, n = STORE.rows; r < n; r++) {
      if (C.life[r] !== 4 || C.tier[r] === 0 || !D.inDead[r]) continue;
      const d2 = (C.x[r] - cp.x) * (C.x[r] - cp.x) + (C.z[r] - cp.z) * (C.z[r] - cp.z);
      if (d2 < 26 * 26) MASS.deadUp.push([d2, r]);
    }
    MASS.deadUp.sort(function (a, b) { return b[0] - a[0]; });
  }
  const it = MASS.deadUp[MASS.deadUp.length - 1];
  if (!it) return;
  const r = it[1];
  if (C.tier[r] === 0 || STORE.ref[r]) { MASS.deadUp.pop(); return; }
  const m = massMakeSome(r, performance.now() + MASS.promoteMs); if (m === undefined) return;
  MASS.deadUp.pop();
  if (!m) return;
  m.row = r; m.yaw = C.heading[r]; m.pos.set(C.x[r], HOST.groundAt(C.x[r], C.z[r]), C.z[r]); m.group.rotation.y = m.yaw;
  const back = D.fellBack && D.fellBack(r), s = back ? -1 : 1;
  m.dead = true; m.hp = 0; m.armed = false; m.dieT = 0;
  try {
    CBZ.bodyFall.start(m, { dirX: Math.sin(m.yaw) * s, dirZ: Math.cos(m.yaw) * s, force: 1, dead: true, hold: true });
    // (a tick is a twentieth of a second at most: what is left of the settling goes on under stepMan)
    for (let i = 0; i < 60 && !CBZ.bodyFall.asleep(m); i++) CBZ.bodyFall.tick(m, 0.05);
    m.bodyfall = !CBZ.bodyFall.asleep(m);
    if (!m.bodyfall) restDead(m, true);
  } catch (e) {}
  if (m._weaponProp) m._weaponProp.visible = false;
  STORE.ref[r] = m; C.tier[r] = 0; m.group.visible = true;
  men.push(m); corpses.push(m);
  diedUnseen(m, r);
  D.died(r);
}
function massBuild(ms, now) {
  const Q2 = MASS.sq, C = STORE.cols;
  const lim = performance.now() + (ms || (CBZ.isMobileDevice ? 9 : MASS.promoteMs));          // (somebody is wanted whole: a phone puts more into him than into those made ahead)
  let squads = 0;
  while (MASS.pending.length && (now || squads < MASS.caps.promote * 2)) {
    const q = MASS.pending[0];
    if (Q2.want[q] !== 0 || Q2.tier[q] === 0) { massAbandon(q); MASS.pending.shift(); Q2.building[q] = 0; continue; }
    let done = true;
    for (let j = 0; j < Q2.cnt[q]; j++) {
      const r = Q2.mem[q * 10 + j];
      const l = C.life[r];
      if ((l !== 1 && l !== 2) || STORE.ref[r]) continue;
      if (performance.now() > lim) { done = false; break; }
      const m = now ? massMakeObj(r) : massMakeSome(r, lim); if (m === undefined) { done = false; break; }
      if (m) { STORE.ref[r] = m; m.group.visible = false; m._massWait = true; }
    }
    if (!done) break;
    massPromote(q);
    MASS.pending.shift(); Q2.building[q] = 0; squads++;
  }
}
function massAbandon(q) {
  const Q2 = MASS.sq, C = STORE.cols;
  for (let j = 0; j < Q2.cnt[q]; j++) {
    const r = Q2.mem[q * 10 + j];
    const m = STORE.ref[r];
    if (m && m._massWait && C.tier[r] !== 0) { massPark(r, m); STORE.ref[r] = null; }
  }
}
/* THE GUN THE ROW HAS NOW. A man is built with the one he was issued; if he has
   picked up another since (EV.gun), that is what is in his hands. */
function massArm(m, r) {
  const u = MASS.unitOf[STORE.cols.unit[r]], w = u && u.wid && u.wid !== m.wid && CBZ.weaponById ? CBZ.weaponById(u.wid) : null;
  if (!w) return;
  m.wid = u.wid; m.weapon = GUN_NAME[u.wid]; m.weaponLook = lookOf(m.team, u.wid);
  m.mag = m.magSize = w.magSize || w.mag || 30;
  if (m._weaponProp) { if (m._weaponProp.parent) m._weaponProp.parent.remove(m._weaponProp); m._weaponProp = null; m._weaponPropId = null; }
  if (m.armed && CBZ.syncActorWeapon) CBZ.syncActorWeapon(m);
  if (m.char && m.char._rsh && CBZ.riotShield) CBZ.riotShield.sling(m, m.wid !== "sidearm");
}
/* THE BALLISTIC SHIELD ON A ROW'S ARM (core/infantry.js G.shd: what it can still take). v: 2 a pistol's round on it, 3 a rifle's, 4 it broke */
function massSheet(r, v) {
  const m = STORE.ref[r], RS = CBZ.riotShield, H = RS && m && m.char && RS.of(m); if (!H) return;
  if (v >= 4) { RS.shatter(H.S); return; } if (v < 2) { RS.drop(m); return; }
  const S = H.S, q = S.rnd ? S.rnd() : 0.5, k = S.rnd ? S.rnd() : 0.4, at = STORE.cols.heading[r]; _evV.set(-Math.sin(at), 0, -Math.cos(at));
  RS.hit(H, { s: (q - 0.5) * 0.44, y: (k - 0.5) * 0.7, round: v >= 3 ? "556" : "9mm", dmg: Math.max(0, S.hp - Math.max(1, STORE.cols.shd[r] / 2)), dir: _evV });
}
function massMakeObj(r) {
  if (MASS.making && MASS.making.r === r) { const it = MASS.making.it; MASS.making = null; let q; do q = it.next(); while (!q.done); return q.value; }          // (begun already: the rest of him now)
  const it = massMakeSteps(r, false); let q; do q = it.next(); while (!q.done); return q.value;
}
/* A PHONE'S SOLDIERS ARE MADE A PIECE AT A TIME (men.js manSteps), till `lim`: undefined, he is not whole yet, ask again for the same row.
   One at a time: whoever was begun is finished first. A machine that makes one in a breath does. */
function massMakeSome(r, lim) {
  if (!CBZ.isMobileDevice || !CBZ.charParts) return massMakeObj(r);
  let M = MASS.making;
  while (M && M.r !== r) {
    const q = M.it.next();
    if (q.done) { MASS.making = null; if (q.value) { if (STORE.cols.life[M.r] === 1 && !STORE.ref[M.r] && !MASS.park.has(M.r)) massPark(M.r, q.value); else massDropObj(q.value); } M = null; }
    if (performance.now() > lim) return undefined;
  }
  if (!M) M = MASS.making = { r: r, it: massMakeSteps(r, true) };
  for (;;) { const q = M.it.next(); if (q.done) { MASS.making = null; return q.value; } if (performance.now() > lim) return undefined; }
}
function* massMakeSteps(r, soft) {
  const C = STORE.cols, team = C.side[r] ? "blue" : "red", i = C.spawnI[r];
  const kept = massUnpark(r);
  if (kept) { MASS.cost.parkedBack++; massArm(kept, r); return kept; }
  const m = yield* manSteps(team, i, soft);
  MASS.cost.built++;
  if (!m) return null;
  // the rig is a picture of the row: out of every brain the page runs
  const L = squads[team] && squads[team][m.sq];
  if (L) { const k = L.indexOf(m); if (k >= 0) L.splice(k, 1); }
  m.puppet = true;
  massArm(m, r);
  if (!C.shd[r] && m.char && m.char._rsh && CBZ.riotShield) CBZ.riotShield.clear(m);
  return m;
}
function massPromote(q) {
  const Q2 = MASS.sq, C = STORE.cols;
  for (let j = 0; j < Q2.cnt[q]; j++) {
    const r = Q2.mem[q * 10 + j];
    const l = C.life[r];
    const m = STORE.ref[r];
    if (!m || (l !== 1 && l !== 2)) { if (m && m._massWait) { massDropObj(m); STORE.ref[r] = null; } continue; }
    if (!m._massWait && C.tier[r] === 0) continue;                       // (whole already: rigOf)
    m._massWait = false;
    m.row = r;
    m.yaw = C.heading[r]; m.group.rotation.y = m.yaw;
    m._mc = 1; m._mw = (MASS.unitOf[C.unit[r]] || {}).w || 1;
    puppetSync(m, 1);
    if (m.downed && m._weaponProp) { m._weaponProp.visible = false; m.armed = false; }       // (he dropped it where he fell)
    massSettlePose(m);
    if (CBZ.massDraw) CBZ.massDraw.handoff(r, m, true);
    m.group.visible = true;
    C.tier[r] = 0;
    men.push(m);
    const g = MASS.ghosts.get(r);
    if (g) {
      for (let k = 0; k < men.length; k++) if (men[k].tgt === g) men[k].tgt = m;
      MASS.ghosts.delete(r);
    }
    MASS.stats.promoted++;
  }
  Q2.tier[q] = 0;
}
function massDemote(q, w) {
  const Q2 = MASS.sq, C = STORE.cols;
  for (let j = 0; j < Q2.cnt[q]; j++) {
    const r = Q2.mem[q * 10 + j];
    const m = STORE.ref[r];
    if (C.tier[r] !== 0) continue;
    if (!m) { C.tier[r] = w; continue; }
    if (!m.puppet) continue;             // (taken over since the squad was booked: YOU, MASS.release)
    if (m.dead) continue;                // the dead keep their rig where they fell
    if (m.you || (typeof STUDY !== "undefined" && STUDY.m === m)) continue;
    C.tier[r] = w;
    if (CBZ.massDraw) CBZ.massDraw.handoff(r, m, false);
    const k = men.indexOf(m);
    if (k >= 0) men.splice(k, 1);
    let g = null;
    for (let i = 0; i < men.length; i++) if (men[i].tgt === m) men[i].tgt = g || (g = massGhost(r));
    massPark(r, m);
    STORE.ref[r] = null;
    MASS.stats.demoted++;
  }
  Q2.tier[q] = w;
}
function massDropObj(m) {
  if (CBZ.warActing) CBZ.warActing.clear(m);
  const sq = squads[m.team] && squads[m.team][m.sq];
  if (sq) { const k = sq.indexOf(m); if (k >= 0) sq.splice(k, 1); }
  if (m.ordTgt) {
    m.ordTgt.alive = false;
    if (CBZ.ordnance && CBZ.ordnance.removeTarget) { try { CBZ.ordnance.removeTarget(m.ordTgt); } catch (e) {} }
    m.ordTgt = null;
  }
  if (m.group) {
    if (m.group.parent) m.group.parent.remove(m.group);
    try { STUDIO.drop(m.group); } catch (e) {}
  }
}
const _view = { x: 0, z: 1, zoom: 1 };
// squad -> when its crowd's forms began to come in over the bodies it is losing; and who of it loses his
MASS.leave = new Map();
MASS.mayLeave = function (m) { return !!(m.puppet && !m.dead && !m.you && !(typeof STUDY !== "undefined" && STUDY.m === m)); };
function massSchedule(dt) {
  const Q2 = MASS.sq, C = STORE.cols;
  if (!Q2) return;
  if (SET.gap && SET.gap <= 100 && MASS.rows > 300 && !(Q2.hid && Q2.hid.length >= Q2.n)) Q2.hid = new Uint8Array(Q2.n + 16);
  Q2.forced.fill(0);
  if (typeof STUDY !== "undefined" && STUDY.m && STUDY.m.row != null) { const q = C.squad[STUDY.m.row]; if (q >= 0 && q < Q2.n) Q2.forced[q] = 1; }
  if (typeof YOU !== "undefined" && YOU.m && YOU.m.row != null) { const q = C.squad[YOU.m.row]; if (q >= 0 && q < Q2.n) Q2.forced[q] = 1; }
  // the man the lens is on keeps his rig: a demoted subject was a frozen
  // picture the director kept framing until its next cut
  if (typeof cam !== "undefined" && cam && cam.followM && cam.followM.row != null && !cam.followM.dead) { const q = C.squad[cam.followM.row]; if (q >= 0 && q < Q2.n) Q2.forced[q] = 1; }
  const cp = CBZ.camera ? CBZ.camera.position : { x: HOST.cx, z: HOST.cz };
  for (let q = 0; q < Q2.n; q++) {
    let x = 0, z = 0, k = 0, nb = 70 * 70, nr = -1;
    for (let j = 0; j < Q2.cnt[q]; j++) {
      const r = Q2.mem[q * 10 + j], l = C.life[r];
      if (l !== 1 && l !== 2) continue;
      x += C.x[r]; z += C.z[r]; k++;
      const d2 = (C.x[r] - cp.x) * (C.x[r] - cp.x) + (C.z[r] - cp.z) * (C.z[r] - cp.z);
      if (d2 < nb) { nb = d2; nr = r; }
    }
    Q2.men[q] = k;
    // where the squad is, for the lens: its middle, or the man of it who is right
    // here (a wounded man his squad had left behind lay at the lens's feet with no
    // face, because the other nine were a hundred metres on)
    // NOBODY WHOSE FACE CAN BE READ IS A STAND-IN, whatever the cap says. A whole man wears his full face to
    // 19 m (systems/facial.js NEAR_OUT2); past that he and the crowd's body have the same simple head.
    if (nr >= 0 && nb < 22 * 22) Q2.forced[q] = 1;
    /* BEHIND THE RIDGE HE COSTS NOTHING. Three hundred men waiting below the
       crest are nearer than half of those in plain sight; can the lens see the
       nearest of the squad, or the farthest forward? */
    if (Q2.hid) {
      let h = 0;
      if (nr >= 0 && nb > 24 * 24 && MASS.I && MASS.I.lineClear) {
        h = 1;
        for (let j = 0, n = 0; j < Q2.cnt[q] && h && n < 4; j += 3, n++) {
          const r = n === 0 ? nr : Q2.mem[q * 10 + j];
          if ((C.life[r] === 1 || C.life[r] === 2) && MASS.I.lineClear(cp.x, cp.y, cp.z, C.x[r], HOST.groundAt(C.x[r], C.z[r]) + 1.75, C.z[r])) h = 0;
        }
      }
      Q2.hid[q] = h;
    }
    if (nr >= 0) { Q2.cx[q] = C.x[nr]; Q2.cz[q] = C.z[nr]; } else if (k) { Q2.cx[q] = x / k; Q2.cz[q] = z / k; }
  }
  let view = null;
  if (CBZ.camera && CBZ.camera.getWorldDirection && _evV) {
    CBZ.camera.getWorldDirection(_evV);
    const l = Math.hypot(_evV.x, _evV.z);
    // (a lens looking straight down looks at everything round it)
    if (l > 0.35) { _view.x = _evV.x / l; _view.z = _evV.z / l; _view.zoom = CBZ.camera.fov > 0 ? 54 / Math.max(10, CBZ.camera.fov) : 1; view = _view; }
  }
  CBZ.battleLod.schedule(Q2, cp.x, cp.z, dt, { full: MASS.caps.full, mid: 0 }, { fullR: MASS.opt.fullr || 0, midR: 1, view: view, hid: Q2.hid || null });
  // (nearest the lens first: what is built this frame is what the frame shows)
  if (MASS.pending.length > 1) MASS.pending.sort(function (a, b) { return (Q2.cx[a] - cp.x) * (Q2.cx[a] - cp.x) + (Q2.cz[a] - cp.z) * (Q2.cz[a] - cp.z) - (Q2.cx[b] - cp.x) * (Q2.cx[b] - cp.x) - (Q2.cz[b] - cp.z) * (Q2.cz[b] - cp.z); });
  for (let q = 0; q < Q2.n; q++) {
    let w = Q2.want[q] === 0 ? 0 : 2;
    const cur = Q2.tier[q];
    if (w === cur || !Q2.men[q]) { if (w === cur) { Q2.building[q] = 0; if (MASS.leave.size) MASS.leave.delete(q); } continue; }
    if (w === 0) { if (!Q2.building[q]) { Q2.building[q] = 1; MASS.pending.push(q); } }
    else if (cur === 0) {
      /* A BODY IS LET GO WHEN HE STANDS IN THE CROWD (entities/crowdgpu.js, NOBODY CHANGES FORM AT ONCE): half a second in
         which he is both, his crowd's form coming in over him. After a cut of the lens there is nothing to see of it. */
      const D = CBZ.massDraw, since = MASS.leave.get(q);
      if (dt > 0 && D && D.on) {
        if (since == null) { MASS.leave.set(q, D.clk); for (let j = 0; j < Q2.cnt[q]; j++) { const r = Q2.mem[q * 10 + j], m = STORE.ref[r]; if (m && MASS.mayLeave(m)) D.handoff(r, m, false); } continue; }
        if (D.clk - since < 0.52) continue;
        D.farN = 1e6;                                    // (the far ones are laid anew in this frame, with him)
      }
      MASS.leave.delete(q); massDemote(q, w);
    }
    else Q2.tier[q] = w;
  }
}

/* ---------------------------------------------------------------- each frame */
MASS.frame = function (dt) {
  if (!MASS.on) return;
  const t0 = performance.now();
  MASS.count(true);
  massGhostSync();
  MASS.ghostSweepT -= dt;
  if (MASS.ghostSweepT <= 0) {
    MASS.ghostSweepT = 2;
    const used = new Set();
    for (let i = 0; i < men.length; i++) { const t = men[i].tgt; if (t && t.ghost) used.add(t); }
    MASS.ghosts.forEach(function (g, r) { if (!used.has(g) && simT - g.used > 4) MASS.ghosts.delete(r); });
  }
  if (simT - MASS.schedAt >= 0.25 || MASS.schedAt < 0) { MASS.schedAt = simT; massSchedule(0.25); }
  const bt = performance.now();
  massBuild();
  if (!MASS.pending.length) { MASS.ahead(3); massRaiseDead(); }
  const bd = performance.now() - bt;
  MASS.lastBuild = bd;
  if (simT < 5) { MASS.cost.start += bd; if (bd > MASS.cost.startMax) MASS.cost.startMax = bd; } else { MASS.cost.ahead += bd; if (bd > MASS.cost.aheadMax) MASS.cost.aheadMax = bd; }
  for (let i = 0; i < men.length; i++) { const m = men[i]; if (m.puppet) puppetSync(m, dt); }
  massDrawRounds(dt);
  if (NV.length) massNadeDraw(dt);
  const t1 = performance.now();
  MASS.stats.ms.sched += t1 - t0;
  if (CBZ.massDraw) CBZ.massDraw.frame(dt);
  if (CBZ.warLegion) CBZ.warLegion.frame(dt);
  MASS.stats.ms.draw += performance.now() - t1;
};

/* ---------------------------------------------------------------- YOU (player.js) */
// YOU take a man of the core: his rig becomes the page's own man; his row an external body
MASS.release = function (m) {
  if (!MASS.on || !m || !m.puppet || m.row == null) return;
  MASS.I.release(m.row);
  m.puppet = false; m._coreMan = true;
  // the page's man needs his squad list back (the page brain reads it while he is not you)
  const L = squads[m.team] && (squads[m.team][m.sq] = squads[m.team][m.sq] || []);
  if (L && L.indexOf(m) < 0) L.push(m);
  m.hp = Math.max(1, STORE.cols.cap[m.row] * 100); m.maxHp = 100;
  m.mag = STORE.cols.mag[m.row];
};
// and hand him back: the core picks him up where you left him
MASS.adopt = function (m) {
  if (!MASS.on || !m || m.row == null || m.dead || m.fled) return;
  const C = STORE.cols, r = m.row;
  C.x[r] = m.pos.x; C.y[r] = m.pos.y; C.z[r] = m.pos.z;
  C.cap[r] = Math.max(0.05, (m.hp || 0) / (m.maxHp || 100)); C.hp[r] = C.cap[r] * 100;
  C.mag[r] = m.mag || 0;
  MASS.I.adopt(r);
  m.puppet = true; m._coreMan = false;
  const L = squads[m.team] && squads[m.team][m.sq];
  if (L) { const k = L.indexOf(m); if (k >= 0) L.splice(k, 1); }
};
// the man of a side nearest a point, with a rig made for him now (the rifle button)
MASS.takeRow = function (team, x, z) {
  if (!MASS.on) return null;
  const C = STORE.cols, sd = team === "blue" ? 1 : 0;
  let best = -1, bd = 1e18;
  for (let r = 0; r < STORE.rows; r++) {
    if (C.side[r] !== sd || C.life[r] !== 1 || C.down[r] || C.ext[r]) continue;
    const d = (C.x[r] - x) * (C.x[r] - x) + (C.z[r] - z) * (C.z[r] - z);
    if (d < bd) { bd = d; best = r; }
  }
  return best < 0 ? null : MASS.rigOf(best);
};
// one row's rig, made for him now if he has none (the rifle button; a lens that wants this man)
MASS.rigOf = function (best) {
  const C = STORE.cols;
  let m = STORE.ref[best];
  if (m && m.puppet && m._massWait) { STORE.ref[best] = null; massPark(best, m); m = null; }
  if (m && m.puppet) return m;
  m = massMakeObj(best);
  if (!m) return null;
  STORE.ref[best] = m; m.row = best; m._mc = 1; m._mw = (MASS.unitOf[C.unit[best]] || {}).w || 1;
  m.yaw = C.heading[best]; m.group.rotation.y = m.yaw;
  puppetSync(m, 1);
  massSettlePose(m);
  m.group.visible = true;
  C.tier[best] = 0;
  men.push(m);
  const q = C.squad[best];
  /* HIS WHOLE SQUAD WITH HIM. The squad used to be marked whole on the strength
     of this one body, so nothing ever built the rest: the lens went into a man
     and the nine round him stayed the crowd's drawn figures, six metres from his
     eye (tools/npcwar-heads-check.mjs found it). A squad marked whole is whole. */
  const Q2 = MASS.sq;
  if (Q2 && q >= 0 && q < Q2.n && Q2.tier[q] !== 0) {
    for (let j = 0; j < Q2.cnt[q]; j++) {
      const r = Q2.mem[q * 10 + j], l = C.life[r];
      if ((l !== 1 && l !== 2) || STORE.ref[r]) continue;
      const o = massMakeObj(r);
      if (o) { STORE.ref[r] = o; o.group.visible = false; o._massWait = true; }
    }
    massPromote(q);
    Q2.building[q] = 0;
    const k = MASS.pending.indexOf(q);
    if (k >= 0) MASS.pending.splice(k, 1);
  }
  return m;
};

/* ---------------------------------------------------------------- blasts */
/* A BLAST REACHES THE ROWS TOO, by the core's own rule (the charge's
   overpressure at the man's scaled distance, the fragments by the area he
   shows: a man flat on the ground presents a third of a standing one). The
   charge is the munition's (R is its radius; W is solved back from it when
   the boom names no charge). */
MASS.blast = function (x, z, R, by, W) {
  if (!MASS.on || !MASS.I) return;
  const w = W > 0 ? W : 0.18 * Math.pow(Math.max(1, R) / 12, 3);
  MASS.lastBlast = { t: simT, x: x, z: z, R: 12 * Math.cbrt(w / 0.18), W: w };     // (puppetFalls reads it)
  MASS.I.hurt({ kind: "blast", x: x, z: z, W: w, by: by && by.row != null ? by.row : -1 });
  massEvents(MASS.I.events, MASS.I.nEv); MASS.I.nEv = 0;
};
CBZ.npcwar.onBoot(function () {
  const boom = STUDIO && STUDIO.boom;
  if (boom && !boom._mass) {
    STUDIO.boom = function (p, o) {
      const res = boom.apply(this, arguments);
      try { if (MASS.on && p && !MASS.quiet) MASS.blast(p.x, p.z, (res && res.R) || (o && o.radius) || 6, o && o.by, (res && res.W) || (o && o.W) || 0); } catch (e) {}
      return res;
    };
    STUDIO.boom._mass = true;
  }
});
/* the probe's view */
MASS.audit = function () {
  if (!MASS.on) return { on: false };
  const C = STORE.cols;
  let rigs = 0, rows = 0, ext = 0;
  for (let r = 0; r < STORE.rows; r++) {
    if (C.life[r] !== 1 && C.life[r] !== 2) continue;
    if (C.ext[r]) ext++; else { rows++; if (C.tier[r] === 0) rigs++; }
  }
  return { on: true, rows: MASS.rows, alive: rows, rigs: rigs, ext: ext, tiers: { full: rigs, mid: 0, far: rows - rigs },
    caps: MASS.caps, ghosts: MASS.ghosts.size, stats: MASS.stats, simMs: MASS.I ? MASS.I.ms : null, core: MASS.I ? MASS.I.audit() : null };
};
