"use strict";
/* src/battle/arenas/erg.js — NPC War: THE ERG: open dunes, snow, fields, forest.
   Split out of games/battle.html (docs/npcwar/ARCHITECTURE.md). Every
   src/battle file shares ONE script scope: top-level names here are visible
   to the other battle files. Anything that needs the loaded engine runs in
   CBZ.npcwar.onBoot(), in file order, once the armoury is in.

   ============================================================ THE ERG
   The desert world's terrain is one 15 km plane at 63 m a cell; the war is
   fought in a 1.2 km window over it whose ground is a FUNCTION added to the
   world's own heightAt, faded to nothing at the window's edge. The men, the
   sight lines (terrainLos), the camera floor, the craters and the bombs all
   read MAP.groundAt, so the shape below is real cover, not paint.

   FOUR FORMS, ONE WINDOW.
     dune   SAND. Real dune morphology from one wind. Transverse ridges every
            ~118 m whose crest line bends into barchanoid crescents (horns
            trailing DOWNWIND, cusps between them), and where the sand supply
            runs low the ridge breaks into separate BARCHANS with flat lag
            pans between. Each dune has a long windward (stoss) slope at
            ~11.5 deg that steepens over the brink, a SHARP crest, and a
            slip face at the angle of repose, 32 deg, ending in a small
            avalanche apron. Crest heights run 2.5-12 m.
     drift  SNOW. The same wind making softer forms: lower drifts with a
            rounded brink and a 26 deg lee over a long swell, plus drift
            tails in the lee of every rock and wall (ground.js drift()).
            The surface carries sastrugi in the shader.
     roll   FIELDS and FOREST. Rolling ground, no wind shape at all: three
            octaves of smooth hills (260 / 85 / 30 m).

   THE SKIN is drawn at the resolution the form deserves: a 1.2 km square
   turned onto the wind, 2 m a cell along the wind (so a crest is one sharp
   line of vertices) and 4 m across it, lit per pixel (MeshPhongMaterial)
   so the shader can lay WIND RIPPLES into the normal under a low sun. The
   world's coarse plane gives up the same turned square under it. */
/* THE WIND blows from the sun's side (toward -x, -z), so under the dunes'
   low afternoon sun the long stoss slopes take the light and every slip
   face falls into its own shade: the crest is a hard line between the two. */
const DUNE = { on: false, cx: 0, cz: 0, R0: 420, R1: 585, half: 600,
  wa: 0.42 + Math.PI, wx: Math.cos(0.42 + Math.PI), wz: Math.sin(0.42 + Math.PI), lam: 118, phase: 0, skin: null, pal: null, tab: null };
/* THE FAIR FIELD: THE ERG IS TURNED ABOUT ITS CENTRE.

   The armies start at cx -/+ gap/2 on the x axis. The world's ground under
   the window is a place (a slope, a hill), the dunes come off one wind
   (long stoss one way, a 32 deg slip face the other), and the forest, the
   hedgerows and the rocks are scattered by hash. Every one of those dealt
   the two start lines different ground. Measured on main at 81284c57: red
   stood 7.2 m above blue on the dunes (5-7 m on snow, fields, forest), and
   30 v 30 identical riflemen from the red slot won 8% on the dunes, 0% on
   the fields and 33% on the snow. Phase-tuning the crest train could not
   fix it: a dune is not the same ground from its stoss as from its slip
   face, and the world under it was never touched.

   So the war window is one half of the erg and that half TURNED 180 DEGREES
   about the centre (cx, cz): a point (x, z) on the far half reads the ground
   at (2cx - x, 2cz - z). Point symmetry, not a mirror, and that was
   measured too: on a ground mirrored across the centre line red still won
   8-17%, because the men are HANDED (a squad's flank, a sidestep, the order
   bearings are tried in), and a mirror sends red's right hook into the
   ground blue's LEFT hook gets. Turned, each side's right is the other's
   right, the way every fair RTS map is built; the same armies split 50/50.

   `src` is the half that is kept (field.js picks it by measurement). The
   two halves are blended across a SEAM band either side of the centre line
   (a smoothstep weight a(d) with a(-d) = 1 - a(d), so the blend is itself
   point-symmetric and has no crease), and from R0 to R1 out the turned
   ground fades back into the world's own, so the horizon is the world's.
   Every prop, tree, hedge, bank and drift placed on the kept half while the
   field is dressed is placed again turned (position through the centre,
   yaw + PI, a direction reversed); what lands on the far half on its own is
   dropped. The far half's dunes are dunes off the reversed wind, and the
   skin's ripples and the blowing sand there follow it. FOLD.on is a
   BUILD-TIME flag (field.js sets it around the dressing), so a log felled
   or a crater dug in battle lands where it lands; FOLD.ground (the turned
   ground) stays on for the battle. */
const FOLD = { on: false, ground: false, cx: 0, cz: 0, src: -1, seam: 30, inside: 0 };
// the kept half's share of a point d metres onto the kept side of the line
function foldA(d) {
  const S = FOLD.seam;
  if (d >= S) return 1;
  if (d <= -S) return 0;
  const t = (d + S) / (2 * S);
  return t * t * (3 - 2 * t);
}
// is (x) on the far half?
function foldFar(x) { return (x - FOLD.cx) * FOLD.src < 0; }
/* THE RIDGE BETWEEN THEM. Two lines formed up close (SET.gap, a ride) on open
   ground shoot each other from where they stand, a hundred metres apart in the
   first two seconds (measured on every map). So close lines get one ridge
   across the middle, higher than a man can see over: they climb it from both
   sides and meet over the top at twenty to fifty metres, on the skyline. The
   top is broad and bare: with a sharp crest the two lines lay seventeen metres
   apart and nobody on it lived five seconds. It
   winds, it is higher here than there, and it is its own turned twin through
   the centre (u flips with the point, the rest is even), so it is as fair as
   the fold. Added to the field's own ground, which is laid flatter under it. */
const RIDGE = { h: 0, w: 37, top: 14, len: 230, back: 78 };         // back: how far behind the middle the ranks reach
function ridgeAt(x, z) {
  if (!RIDGE.h) return 0;
  const dx = x - FOLD.cx, dz = z - FOLD.cz;
  const u = Math.abs(dx - 7 * Math.sin(dz * 0.047) - 2.2 * Math.sin(dz * 0.131));
  if (u >= RIDGE.w) return 0;
  const e = Math.min(1, Math.max(0, (RIDGE.len - Math.abs(dz)) / 60)), q = Math.max(0, (u - RIDGE.top) / (RIDGE.w - RIDGE.top)), t = 1 - q * q;
  return RIDGE.h * (0.86 + 0.14 * Math.cos(dz * 0.09)) * t * t * e * e * (3 - 2 * e);
}
// how much of the field's own dunes is left near it (1: all)
function ridgeLay(x, z) {
  if (!RIDGE.h) return 1;
  const d = Math.max(Math.abs(x - FOLD.cx) / RIDGE.back, Math.abs(z - FOLD.cz) / (RIDGE.len + 30));
  if (d >= 1) return 1;
  const t = Math.max(0, (d - 0.8) / 0.2);               // (low as far back as the ranks stand, then the dunes again)
  return 0.24 + 0.76 * t * t * (3 - 2 * t);
}
/* Folds nest: whatever an emitted thing places in turn (a boulder's drift,
   a cluster's stones) is already on its own side, so an inner fold passes
   straight through. */
function foldRun(fn, a, b, c, d, e) {
  FOLD.inside++;
  try { return fn(a, b, c, d, e); } finally { FOLD.inside--; }
}
/* EMIT ONE THING ON A TURNED FIELD: fn(x, z, sign) once on the kept half
   and again turned through the centre with sign -1 (a yaw gains PI, a
   direction is reversed); nothing on the far half, and nothing that would
   overlap its own twin at the centre. Not folding: fn(x, z, 1), as always. */
function foldEmit(x, z, r, fn) {
  if (!FOLD.on || FOLD.inside) return fn(x, z, 1);
  const d = (x - FOLD.cx) * FOLD.src, rr = Math.max(0.5, r || 0);
  if (d < 0) return null;
  if (d <= rr && Math.abs(z - FOLD.cz) <= rr) return null;
  const out = foldRun(fn, x, z, 1);
  foldRun(fn, 2 * FOLD.cx - x, 2 * FOLD.cz - z, -1);
  return out;
}
function foldYaw(yaw, sg) { return sg < 0 ? yaw + Math.PI : yaw; }
/* A SEGMENT (a bank, a berm): the kept half of it, and its turned twin. */
function foldSeg(ax, az, bx, bz, fn) {
  if (!FOLD.on || FOLD.inside) return fn(ax, az, bx, bz);
  const c = FOLD.cx, s = FOLD.src;
  const ka = (ax - c) * s >= 0, kb = (bx - c) * s >= 0;
  if (!ka && !kb) return null;
  if (ka !== kb) {                                     // clip at the line
    const t = (c - ax) / (bx - ax), mz = az + (bz - az) * t;
    if (ka) { bx = c; bz = mz; } else { ax = c; az = mz; }
  }
  const out = foldRun(fn, ax, az, bx, bz);
  foldRun(fn, 2 * c - ax, 2 * FOLD.cz - az, 2 * c - bx, 2 * FOLD.cz - bz);
  return out;
}
/* WHAT THE ERG IS WEARING. `form` is the height function, `surface` what the
   ground layer (ground.js) digs, prints and sprays. Colours are albedo (the
   skin is lit per pixel now); `tint` is what the world's far terrain is worked
   toward so the horizon matches the window. */
const ERG_PAL = {
  sand:   { form: "dune",  surface: "sand", sand: 0xc9b088, crest: 0xdac59e, trough: 0xa9916c, slip: 0xcfb890, pan: 0xa39478,
            amp: 0.4, tint: null, tuft: 0x9a8a5a, tufts: 0, rough: 0.96 },
  snow:   { form: "drift", surface: "snow", sand: 0xe4e9ee, crest: 0xf4f7fa, trough: 0xd1d9e1, slip: 0xc7d3df, pan: 0xd6dce1,
            amp: 1, tint: [0.88, 0.91, 0.94], tuft: 0x857e6c, tufts: 160, rough: 0.72 },
  grass:  { form: "roll",  surface: "grass", sand: 0x6c8744, crest: 0x7a9650, trough: 0x5c763a, slip: 0x6c8744, pan: 0x8b8758,
            amp: 1, tint: [0.36, 0.45, 0.25], tuft: 0x5b7832, tufts: 0, rough: 0.93 },
  forest: { form: "roll",  surface: "forest", sand: 0x46372a, crest: 0x4e3e2d, trough: 0x392d21, slip: 0x46372a, pan: 0x403326,
            amp: 0.85, tint: [0.2, 0.27, 0.15], tuft: 0x4f6b2e, tufts: 0, rough: 0.97 },
};
function hash2(ix, iz, salt) {
  let h = (ix * 374761393 + iz * 668265263 + salt * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function vn2(x, z, salt) {
  const ix = Math.floor(x), iz = Math.floor(z);
  let fx = x - ix, fz = z - iz;
  fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, salt), b = hash2(ix + 1, iz, salt);
  const c = hash2(ix, iz + 1, salt), d = hash2(ix + 1, iz + 1, salt);
  return a + (b - a) * fx + (c - a) * fz + (a - b - c + d) * fx * fz;
}
function duneWeight(x, z) {
  // a dune field has no corners: round, ragged, and it thins out over a long way
  const dx = x - DUNE.cx, dz = z - DUNE.cz, a = Math.atan2(dz, dx);
  const r = Math.hypot(dx, dz) * (1 + 0.13 * Math.sin(a * 3 + 1.1) + 0.08 * Math.sin(a * 5 + 4));
  const r0 = DUNE.R0 * 0.72;
  if (r <= r0) return 1;
  if (r >= DUNE.R1) return 0;
  const t = (r - r0) / (DUNE.R1 - r0);
  return 1 - t * t * (3 - 2 * t);
}

/* ---- THE DUNE: one crest k at along-wind coordinate u, across-wind v. ----
   The crest's height comes from the sand supply along it; low supply turns a
   ridge into a chain of crescents (barchans), high supply into a transverse
   ridge with only a sinuous crest. Module scratch (no allocation per call:
   this runs on every terrain-sight sample). */
let _cH = 0, _cU = 0;
function duneCrest(k, v, amp, snow) {
  // supply: this crest's own run, over a regional field — part of the
  // window is a barchan field, part a train of transverse ridges
  const loc = vn2(v * 0.0052 + k * 3.7, k * 0.61, 41), reg = vn2(k * 0.18, v * 0.0017, 39);
  let S = loc * 0.6 + reg * 0.85 - 0.3; S = S < 0 ? 0 : S > 1 ? 1 : S;
  const Lb = 70 + 60 * hash2(k, 7, 43);
  let t = v / Lb + hash2(k, 3, 47); t -= Math.floor(t);
  const c = Math.pow(Math.sin(Math.PI * t), 0.7);
  let iso = 1.35 - 1.7 * S; iso = iso < 0 ? 0 : iso > 1 ? 1 : iso;
  const H = (snow ? 1.2 + 4 * S : 2 + 6 * S) * (1 - iso + iso * c) * amp;
  const warp = (vn2(v * 0.008 + k * 5.1, k * 0.3, 17) - 0.5) * 44 + (vn2(v * 0.03, k * 0.7 + 1, 29) - 0.5) * 9;
  _cH = H;
  _cU = k * DUNE.lam + warp + (1 - c) * (6 + 14 * iso);
}
/* THE CREST TABLE. A crest's height and its along-wind position depend on
   (k, v) only, so the window's dozen crests are sampled once a metre along
   their length when the window is raised and read back by linear
   interpolation: the ground function every sight line samples every 3 m
   costs ~60 ns instead of ~1 us. Off the table it computes directly. */
function duneTable() {
  const P = DUNE.pal, snow = P.form === "drift", amp = P.amp == null ? 1 : P.amp;
  const key = DUNE.cx + "," + DUNE.cz + "," + P.form + "," + amp + "," + DUNE.phase;
  if (DUNE.tab && DUNE.tab.key === key) return DUNE.tab;
  const u0 = DUNE.cx * DUNE.wx + DUNE.cz * DUNE.wz - DUNE.phase, v0 = -DUNE.cx * DUNE.wz + DUNE.cz * DUNE.wx;
  const R = DUNE.half * 1.5;
  const k0 = Math.floor((u0 - R) / DUNE.lam) - 2, nK = Math.ceil(2 * R / DUNE.lam) + 5;
  const vMin = Math.floor(v0 - R), nV = Math.ceil(2 * R) + 2;
  const H = new Float32Array(nK * nV), U = new Float32Array(nK * nV);
  for (let a = 0; a < nK; a++) for (let b = 0; b < nV; b++) {
    duneCrest(k0 + a, vMin + b, amp, snow);
    H[a * nV + b] = _cH; U[a * nV + b] = _cU;
  }
  return (DUNE.tab = { key: key, k0: k0, nK: nK, vMin: vMin, nV: nV, H: H, U: U, snow: snow, amp: amp });
}
function crestAt(T, k, v) {
  const a = k - T.k0, fb = v - T.vMin, b = Math.floor(fb);
  if (a < 0 || a >= T.nK || b < 0 || b >= T.nV - 1) { duneCrest(k, v, T.amp, T.snow); return; }
  const t = fb - b, i = a * T.nV + b;
  _cH = T.H[i] + (T.H[i + 1] - T.H[i]) * t;
  _cU = T.U[i] + (T.U[i + 1] - T.U[i]) * t;
}
const DS = { h: 0, lee: 0, crest: 0, trough: 0, frac: 0 };     // the last sample's anatomy
function duneShape(x, z, amp, snow) {
  const u = x * DUNE.wx + z * DUNE.wz - DUNE.phase, v = -x * DUNE.wz + z * DUNE.wx;
  const k0 = Math.floor(u / DUNE.lam);
  const TL = snow ? 0.53 : 0.6249;                 // tan(26 deg) snow lee, tan(32 deg) angle of repose
  const T = duneTable();
  let best = 0, bH = 1, bdu = 1e9, blee = 0;
  for (let k = k0 - 1; k <= k0 + 1; k++) {
    crestAt(T, k, v);
    const H = _cH;
    if (H < 0.25) continue;
    const du = u - _cU;
    const Lw = H * 4.9;
    let h = 0, lee = 0;
    if (du <= 0) {
      if (du < -Lw) continue;
      const t = 1 + du / Lw;
      h = H * t * t * (1.55 - 0.55 * t);            // the stoss: concave foot, convex brink
    } else {
      const rc = snow ? 3 : 0.35;                    // sand breaks sharp; snow rounds over
      const lin = du < rc ? H - du * du * TL / (2 * rc) : H - TL * (du - rc * 0.5);
      const a0 = H * 0.1;                            // the avalanche apron at the toe
      h = lin > a0 ? lin : a0 * Math.exp((lin - a0) / a0);
      if (h < 0.02) continue;
      lee = lin > a0 ? 1 : Math.max(0, lin / a0);
    }
    if (h > best) { best = h; bH = H; bdu = du; blee = lee; }
  }
  DS.lee = blee;
  DS.crest = Math.exp(-Math.abs(bdu) / (bdu > 0 ? 2.5 : 6));
  DS.trough = best < 0.6 ? 1 - best / 0.6 : 0;
  DS.frac = best / Math.max(0.5, bH);
  // so no slope is a perfect plane: a low cross-lump, and the base level
  const lump = (vn2(x * 0.045, z * 0.045, 53) - 0.5) * 0.5;
  const swell = snow ? (vn2(x * 0.0034, z * 0.0034, 59) - 0.5) * 2 : 0;
  return best - (snow ? 1.6 : 2.8) + lump + swell;
}
function rollShape(x, z, amp) {
  DS.lee = 0; DS.crest = 0; DS.trough = 0;
  const a = (vn2(x / 260, z / 260, 61) - 0.5) * 8;
  const b = (vn2(x / 85, z / 85, 67) - 0.5) * 2.6;
  const c = (vn2(x / 30, z / 30, 71) - 0.5) * 1.1;
  const h = (a + b + c) * amp;
  DS.frac = Math.max(0, Math.min(1, 0.5 + h / 14));
  DS.trough = Math.max(0, Math.min(1, -h / 6));
  return h;
}
function duneDetail(x, z) {
  if (!DUNE.on) return 0;
  const w = duneWeight(x, z);
  if (w <= 0) { DS.h = 0; DS.lee = 0; DS.crest = 0; DS.trough = 0; DS.frac = 0; return 0; }
  const P = DUNE.pal || ERG_PAL.sand;
  const amp = P.amp == null ? 1 : P.amp;
  let h;
  if (P.form === "roll") h = rollShape(x, z, amp);
  else h = duneShape(x, z, amp, P.form === "drift");
  DS.h = h * w;
  return DS.h;
}
/* CREST LINES, for the blowing sand: every crest over 2.5 m inside the box,
   walked along its length. */
function duneCrests(cx, cz, hx, hz, step) {
  const out = [];
  if (!DUNE.pal || DUNE.pal.form === "roll") return out;
  const P = DUNE.pal, snow = P.form === "drift";
  const u0 = cx * DUNE.wx + cz * DUNE.wz - DUNE.phase, v0 = -cx * DUNE.wz + cz * DUNE.wx;
  const R = Math.max(hx, hz);
  for (let k = Math.floor((u0 - R) / DUNE.lam) - 1; k <= Math.floor((u0 + R) / DUNE.lam) + 1; k++) {
    for (let v = v0 - R; v <= v0 + R; v += step) {
      duneCrest(k, v, P.amp == null ? 1 : P.amp, snow);
      if (_cH < (snow ? 1.6 : 2.5)) continue;
      const cu = _cU + DUNE.phase, x = cu * DUNE.wx - v * DUNE.wz, z = cu * DUNE.wz + v * DUNE.wx;
      if (Math.abs(x - cx) > hx || Math.abs(z - cz) > hz) continue;
      // on a turned field the crests are the kept half's, twice (the far
      // half's own crest train is not the ground there any more)
      if (FOLD.ground && (x - FOLD.cx) * FOLD.src < FOLD.seam) continue;    // the blend band has no clean crest
      out.push({ x: x, z: z, y: MAP_GROUND(x, z), h: _cH });
      if (FOLD.ground) {
        const mx = 2 * FOLD.cx - x, mz = 2 * FOLD.cz - z;
        if (Math.abs(mx - cx) <= hx && Math.abs(mz - cz) <= hz) out.push({ x: mx, z: mz, y: MAP_GROUND(mx, mz), h: _cH });
      }
    }
  }
  return out;
}

/* ---- THE FIELDS' PARCELS, shared by the skin shader and fields.js -------
   A turned grid of parcels; each cell's crop is read from a 16 x 16 type
   table, uploaded as a texture so the shader and the layout agree EXACTLY
   (no float hash that could round differently on a GPU).

   NOT A QUILT. The first farmland was sixteen-by-sixteen identical
   rectangles and from the air it read as a patchwork quilt, which is what
   the owner saw. Real parcels are the same shape family but never the same
   size: every grid line is pushed off its nominal position by up to 35% of
   a cell, independently per column and per row, so neighbouring fields
   differ in width and depth and no two corners line up across the field.
   The pushes ride in the same texture (B = the column's, A = the row's), so
   the shader draws the boundary exactly where fields.js builds the hedge. */
const PARCEL = { ang: 0.21, w: 104, d: 78, n: 16, jit: 0.7, types: null, tex: null };
const CROP = { pasture: 0, wheat: 1, maize: 2, plough: 3, stubble: 4 };
// the pushes, in [0, 1): 0.5 is the nominal line (quantised to the texture's byte)
function parcelJit(i, axis) { return Math.round(hash2(i, axis ? 5 : 3, 227) * 255) / 255; }
// where grid line i stands along an axis (0: a / columns, 1: b / rows)
function parcelEdge(i, axis) {
  const w = axis ? PARCEL.d : PARCEL.w;
  return i * w + (parcelJit(i, axis) - 0.5) * PARCEL.jit * w;
}
// the cell index along an axis for coordinate t
function parcelIndex(t, axis) {
  const w = axis ? PARCEL.d : PARCEL.w;
  let i = Math.floor(t / w);
  if (t < parcelEdge(i, axis)) i--;
  else if (t >= parcelEdge(i + 1, axis)) i++;
  return i;
}
function parcelTypes() {
  if (PARCEL.types) return PARCEL.types;
  const t = new Uint8Array(PARCEL.n * PARCEL.n);
  const W = [0.3, 0.22, 0.16, 0.16, 0.16];
  for (let j = 0; j < PARCEL.n; j++) for (let i = 0; i < PARCEL.n; i++) {
    let r = hash2(i, j, 211), k = 0;
    while (k < W.length - 1 && r > W[k]) { r -= W[k]; k++; }
    t[j * PARCEL.n + i] = k;
  }
  PARCEL.types = t;
  return t;
}
function parcelAt(x, z) {
  const rx = x - DUNE.cx, rz = z - DUNE.cz;
  const c = Math.cos(PARCEL.ang), s = Math.sin(PARCEL.ang);
  const a = rx * c + rz * s, b = -rx * s + rz * c;
  const i = parcelIndex(a, 0), j = parcelIndex(b, 1);
  const T = parcelTypes(), n = PARCEL.n;
  const ii = Math.max(0, Math.min(n - 1, i + n / 2)), jj = Math.max(0, Math.min(n - 1, j + n / 2));
  return { i: i, j: j, u: a - parcelEdge(i, 0), v: b - parcelEdge(j, 1), type: T[jj * n + ii], rows: hash2(i, j, 223) < 0.5 ? 0 : 1 };
}

/* ---- THE SKIN ------------------------------------------------------------ */
const ERG_GLSL = [
  "float egH(vec2 p) { p = mod(p, 289.0); vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }",
  "float egN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);",
  "  return mix(mix(egH(i), egH(i + vec2(1.0, 0.0)), f.x), mix(egH(i + vec2(0.0, 1.0)), egH(i + vec2(1.0, 1.0)), f.x), f.y); }",
].join("\n");
// per-form surface work, at <normal_fragment_maps>: it may bend `normal`
// (view space) and re-colour diffuseColor before the lights read either
function ergSurfaceGLSL(form, surface) {
  const head =
    "{ float dist = length(vEW - cameraPosition);\n" +
    "  vec2 rel = vEW.xz - uC;\n" +
    // the turned field (FOLD): the far half wears the kept half's surface,
    // turned through the centre, and its bent normals turn with it
    "  float fS = 1.0; if (uF.x > 0.5 && rel.x * uF.y < 0.0) { rel = -rel; fS = -1.0; }\n" +
    "  vec2 q = vec2(dot(rel, uW), dot(rel, vec2(-uW.y, uW.x)));\n" +
    "  float lee = vED.x, crest = vED.y, trough = vED.z, frac = vED.w;\n" +
    "  vec3 wN = vec3(0.0);\n" +
    "  diffuseColor.rgb *= 0.95 + 0.1 * egN(rel * 0.013) + 0.04 * (egN(rel * 0.07 + 7.0) - 0.5);\n";
  const tail =
    "  wN.xz *= fS;\n" +
    "  normal = normalize(normal + (viewMatrix * vec4(wN, 0.0)).xyz);\n" +
    "  diffuseColor.rgb *= 1.0 - smoothstep(160.0, 800.0, dist) * 0.04; }\n";
  if (form === "dune") return head +
    /* NO DRAWN RIPPLES. Twice now a sine has been laid across the sand to
       be wind ripples (0.7-1.1 m crest to crest out to 120 m, then 9-14 cm
       inside 16 m) and twice the owner has called the result fake: "the
       lines on the sand look super unrealistic" (2026-11-10). A regular
       wave narrower than a few pixels does not read as ripples, it beats
       against the pixel grid into big curved contour bands that crawl as the
       lens moves. Real sand at fighting distance is tone and grain, which is
       what is below; nothing periodic is drawn on it. */
    /* THE SAND ITSELF, at every range: tone drifts over metres (wet-dark
       hollows, pale dry crests, mineral streaks the wind lays along it) and
       the surface is grainy, never one flat colour */
    "  float tone = 0.9 + 0.2 * egN(rel * 0.11 + 3.0) + 0.08 * (egN(rel * 0.37) - 0.5);\n" +
    "  float streak = egN(vec2(q.x * 0.9, q.y * 0.12) + 9.0);\n" +
    "  diffuseColor.rgb *= tone * (1.0 - 0.06 * smoothstep(0.55, 0.85, streak) * (1.0 - lee));\n" +
    "  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.93, 0.9, 0.86), trough * 0.5);\n" +
    // the slip face: grainflow tongues down the fall line
    "  float gf = egN(vec2(q.y * 1.7, q.x * 0.12));\n" +
    "  diffuseColor.rgb *= 1.0 + 0.07 * (gf - 0.5) * lee;\n" +
    "  wN += vec3(-uW.y, 0.0, uW.x) * (egN(vec2(q.y * 1.7 + 0.15, q.x * 0.12)) - gf) * 0.9 * lee * (1.0 - smoothstep(20.0, 80.0, dist));\n" +
    // grain, where the lens is close: a rough surface, not a painted one
    "  float gr = egH(floor(vEW.xz * 60.0));\n" +
    "  float gk = 1.0 - smoothstep(2.0, 9.0, dist);\n" +
    "  diffuseColor.rgb *= 1.0 + (gr - 0.5) * 0.14 * gk;\n" +
    "  wN += vec3(egN(vEW.xz * 9.0) - 0.5, 0.0, egN(vEW.xz * 9.0 + 4.0) - 0.5) * 0.12 * (1.0 - smoothstep(4.0, 30.0, dist));\n" +
    tail;
  if (form === "drift") return head +
    // SASTRUGI: sharp wind-carved ridges along the wind, irregular, in fields
    "  float kS = 1.0 - smoothstep(30.0, 140.0, dist);\n" +
    "  if (kS > 0.0) {\n" +
    "    vec2 s = vec2(q.x * 0.32, q.y * 2.1);\n" +
    "    float field = smoothstep(0.35, 0.7, egN(q * 0.025));\n" +
    "    float r0 = 1.0 - abs(2.0 * egN(s) - 1.0);\n" +
    "    float rx = 1.0 - abs(2.0 * egN(s + vec2(0.06, 0.0)) - 1.0);\n" +
    "    float ry = 1.0 - abs(2.0 * egN(s + vec2(0.0, 0.18)) - 1.0);\n" +
    "    r0 = r0 * r0 * r0; rx = rx * rx * rx; ry = ry * ry * ry;\n" +
    "    float a = 0.11 * kS * field * (1.0 - lee);\n" +
    "    wN -= (vec3(uW.x, 0.0, uW.y) * (rx - r0) / 0.06 * 0.32 + vec3(-uW.y, 0.0, uW.x) * (ry - r0) / 0.18 * 2.1) * a * 0.18;\n" +
    "    diffuseColor.rgb *= 1.0 - 0.05 * r0 * field * kS;\n" +
    "  }\n" +
    // wind crust: glazed patches, a little greyer and smoother
    "  float crust = smoothstep(0.58, 0.78, egN(rel * 0.031 + 3.0));\n" +
    "  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.95, 0.965, 0.99), crust);\n" +
    "  specularStrength *= 1.0 + 2.5 * crust;\n" +
    // the lee holds blue shade (sky-lit hollows)
    "  diffuseColor.rgb *= mix(vec3(1.0), vec3(0.9, 0.95, 1.05), lee * 0.7 + trough * 0.3);\n" +
    // glints: crystals catch the sun from one angle only. Tiny (3 cm cells),
    // within a few paces, and rare: the old ones were 5 cm squares drawn to
    // 40 m and read as confetti on the snow
    "  float gl = egH(floor(vEW.xz * 33.0) + floor(normalize(vEW - cameraPosition).xz * 6.0) * 31.0);\n" +
    "  vSpark = step(0.9985, gl) * (1.0 - smoothstep(2.0, 11.0, dist)) * 0.6;\n" +
    // the surface: powder and crust at two scales, wind-scoured hollows a
    // shade darker, the sun side of every small drift a shade brighter
    "  float pw = egN(rel * 0.06 + 5.0) * 0.6 + egN(rel * 0.4 + 1.0) * 0.4;\n" +
    "  diffuseColor.rgb *= 0.94 + 0.1 * pw;\n" +
    "  wN += vec3(egN(vEW.xz * 1.3) - 0.5, 0.0, egN(vEW.xz * 1.3 + 7.0) - 0.5) * 0.16 * (1.0 - smoothstep(6.0, 60.0, dist));\n" +
    tail;
  if (surface === "forest") return head +
    /* THE FOREST FLOOR IS A CARPET, not a plane with dots on it. The old
       floor was flat tan with one oval "leaf" per 20 cm cell and one stick
       per 1.4 m cell: confetti on a lattice. Litter is continuous: browns
       at three scales (drifts of leaves, the leaves, their edges), darker
       and wetter in the hollows, moss where it stays damp, bare soil where
       the ground is trodden or steep, and the odd stick lying at its own
       angle in a cell that is jittered off the grid so no lattice shows. */
    "  float kL = 1.0 - smoothstep(8.0, 40.0, dist);\n" +
    "  float moss = smoothstep(0.58, 0.78, egN(rel * 0.09 + 11.0) * 0.7 + trough * 0.5);\n" +
    "  float drift = egN(rel * 0.35 + 4.0);\n" +
    "  float leaf1 = egN(vEW.xz * 3.3 + 1.0), leaf2 = egN(vEW.xz * 9.0 + 7.0);\n" +
    "  vec3 litter = mix(vec3(0.3, 0.2, 0.11), vec3(0.5, 0.36, 0.18), leaf1 * 0.7 + leaf2 * 0.3);\n" +
    "  litter = mix(litter, vec3(0.24, 0.17, 0.1), smoothstep(0.55, 0.9, leaf2) * 0.5 * kL);\n" +
    "  vec3 soil = vec3(0.26, 0.21, 0.15) * (0.85 + 0.3 * egN(vEW.xz * 1.7));\n" +
    "  float bare = smoothstep(0.6, 0.85, egN(rel * 0.13 + 21.0));\n" +
    "  vec3 floorC = mix(litter, soil, bare * 0.8);\n" +
    "  floorC *= 0.82 + 0.3 * drift;\n" +
    /* THE LEAVES THEMSELVES, near the lens: two layers of last year's beech leaves, each in
       its own cell at its own angle, pushed off the lattice, copper, tan, brown and grey, with a midrib
       and the shadow it throws on the one below. */
    "  if (kL > 0.01) for (int q = 0; q < 3; q++) { float fq = float(q), cs = 0.085 + 0.03 * fq; vec2 lp = vEW.xz / cs + fq * 17.3; vec2 lc = floor(lp), lf = fract(lp) - 0.5;\n" +
    "    float h1 = egH(lc + 1.7 + fq), h2 = egH(lc + 9.1 + fq), h3 = egH(lc + 23.0 + fq); lf -= (vec2(h2, h3) - 0.5) * 0.3; float an = h1 * 6.283; vec2 ld = vec2(cos(an), sin(an)); vec2 le = vec2(dot(lf, ld), dot(lf, vec2(-ld.y, ld.x)));\n" +
    "    float wd = 0.2 * (1.0 - le.x * le.x * 5.6); float inL = smoothstep(0.02, -0.03, abs(le.y) - wd) * step(abs(le.x), 0.42) * step(0.28, h3 + 0.3 * drift);\n" +
    "    float shd = smoothstep(0.1, 0.0, abs(le.y - 0.05) - wd) * step(abs(le.x), 0.45) * (1.0 - inL);\n" +
    "    vec3 lcol = h2 < 0.35 ? vec3(0.52, 0.33, 0.16) : h2 < 0.7 ? vec3(0.42, 0.29, 0.17) : h2 < 0.9 ? vec3(0.6, 0.45, 0.25) : vec3(0.33, 0.3, 0.25);\n" +
    "    lcol *= 0.72 + 0.5 * h1 + 0.12 * step(0.0, le.y) - 0.25 * smoothstep(0.03, 0.0, abs(le.y));\n" +
    "    floorC = mix(floorC * (1.0 - 0.4 * shd * kL), lcol, inL * kL * (1.0 - bare * 0.65)); }\n" +
    "  float green = smoothstep(0.52, 0.7, egN(rel * 0.055 + 41.0) * 0.75 + 0.3 * egN(vEW.xz * 0.8)) * (1.0 - bare);\n" +
    "  float herb = smoothstep(0.42, 0.62, egN(vEW.xz * 5.0 + 3.0) * 0.6 + egN(vEW.xz * 13.0) * 0.4);\n" +
    "  floorC = mix(floorC, vec3(0.3, 0.37, 0.15) * (0.7 + 0.6 * egN(vEW.xz * 21.0)), green * mix(0.6, herb, kL) * 0.85);\n" +
    "  floorC = mix(floorC, vec3(0.25, 0.33, 0.13) * (0.75 + 0.5 * leaf2), moss * 0.7);\n" +
    "  diffuseColor.rgb = pow(floorC, vec3(1.5)) * 1.05;\n" +
    // sticks: one per ~1.4 m cell at most, the cell's origin pushed by its own hash
    "  vec2 tcf = vEW.xz / 1.4; vec2 tc = floor(tcf); vec2 push = vec2(egH(tc + 3.0), egH(tc + 13.0)) - 0.5;\n" +
    "  vec2 tp = fract(tcf) - 0.5 - push * 0.6; float ta = egH(tc + 5.0) * 3.14;\n" +
    "  vec2 td = vec2(cos(ta), sin(ta)); float along = dot(tp, td), off = abs(dot(tp, vec2(-td.y, td.x)));\n" +
    "  float twig = step(0.6, egH(tc)) * (1.0 - smoothstep(0.006, 0.016, off)) * step(abs(along), 0.18 + 0.14 * egH(tc + 9.0)) * kL;\n" +
    "  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.14, 0.1, 0.07), twig * 0.85);\n" +
    "  wN += vec3(egN(vEW.xz * 3.1) - 0.5, 0.0, egN(vEW.xz * 3.1 + 9.0) - 0.5) * 0.3 * kL;\n" +
    "  wN += vec3(egN(vEW.xz * 12.0) - 0.5, 0.0, egN(vEW.xz * 12.0 + 2.0) - 0.5) * 0.25 * (1.0 - smoothstep(2.0, 10.0, dist));\n" +
    // DAPPLED LIGHT: the canopy map over the stand, broken by sun flecks
    "  vec2 cuv = (rel - uCanopyR.xy) / uCanopyR.zw;\n" +
    "  float cov = (cuv.x > 0.0 && cuv.x < 1.0 && cuv.y > 0.0 && cuv.y < 1.0) ? texture2D(uCanopy, cuv).r : 0.0;\n" +
    "  float fleck = smoothstep(0.58, 0.82, egN(vEW.xz * 0.55 + 3.0) * 0.6 + egN(vEW.xz * 1.9) * 0.4);\n" +
    "  vShade = mix(1.0, min(1.0, 0.55 + 0.6 * fleck), cov);\n" +
    tail;
  // FIELDS: the parcel's crop, by the type table, with rows and furrows.
  // The grid lines are pushed (PARCEL.jit, per column in B, per row in A of
  // the type texture): a coordinate's cell is found by testing its nominal
  // cell and the two beside it against the pushed lines, as parcelIndex does.
  return head +
    "  float pc = cos(uParcel.x), ps = sin(uParcel.x);\n" +
    "  vec2 pa = vec2(rel.x * pc + rel.y * ps, -rel.x * ps + rel.y * pc);\n" +
    "  vec2 cell = floor(pa / uParcel.yz);\n" +
    "  vec2 e0 = pEdge(cell), e1 = pEdge(cell + 1.0);\n" +
    "  if (pa.x < e0.x) { cell.x -= 1.0; } else if (pa.x >= e1.x) { cell.x += 1.0; }\n" +
    "  if (pa.y < e0.y) { cell.y -= 1.0; } else if (pa.y >= e1.y) { cell.y += 1.0; }\n" +
    "  e0 = pEdge(cell); e1 = pEdge(cell + 1.0);\n" +
    "  vec2 loc = pa - e0; vec2 size = e1 - e0;\n" +
    "  vec4 pt = texture2D(uParcelT, (clamp(cell + 8.0, 0.0, 15.0) + 0.5) / 16.0);\n" +
    "  float ty = floor(pt.r * 255.0 + 0.5); float rowAx = pt.g > 0.5 ? 1.0 : 0.0;\n" +
    "  float edge = min(min(loc.x, size.x - loc.x), min(loc.y, size.y - loc.y));\n" +
    "  float rc = mix(loc.x, loc.y, rowAx);\n" +
    "  float kF = 1.0 - smoothstep(40.0, 200.0, dist);\n" +
    "  vec3 turf = vec3(1.0);\n" +
    "  TURF_CALL\n" +
    "  vec3 col = diffuseColor.rgb * mix(vec3(1.0), turf, 0.6);\n" + (CBZ.GRASS_GRAIN_GLSL ? "  col *= mix(vec3(1.0), grassGrainTint(grassGrain(vEW.xz, dist)), 0.62); col = mix(col, vec3(dot(col, vec3(0.4, 0.5, 0.1))) * vec3(1.0, 1.0, 0.8), 0.24);\n" : "") +
    "  if (ty > 0.5 && edge > 2.5) {\n" +
    "    float row = 0.5 + 0.5 * cos(rc / 0.76 * 6.2832);\n" +
    // within a field the ground is never one colour: wet patches, thin soil, headlands
    "    float vary = 0.84 + 0.3 * egN(rel * 0.035 + 2.0) + 0.1 * (egN(rel * 0.17) - 0.5);\n" +
    "    float kN = 1.0 - smoothstep(12.0, 45.0, dist), al = mix(loc.y, loc.x, rowAx);\n" +
    "    float clod = egN(vEW.xz * 5.3) * 0.6 + egN(vEW.xz * 14.0 + 3.0) * 0.4;\n" +
    // underfoot the clods have crumbs and dark cracks between them (three finer sizes, each gone before it would shimmer)
    "    float crumb = 0.5, kC = 1.0 - smoothstep(5.0, 22.0, dist);\n" +
    "    if (kC > 0.0 && (ty < 1.5 || (ty > 2.5 && ty < 3.5))) { float c1 = egN(vEW.xz * 31.0 + 7.0), c2 = egN(vEW.xz * 73.0 - 4.0), c3 = 1.0 - abs(egN(vEW.xz * 9.0 + clod * 1.7) * 2.0 - 1.0); crumb = mix(0.5, clamp(c1 * 0.5 + c2 * 0.32 * (1.0 - smoothstep(3.0, 10.0, dist)) + 0.18 - 0.42 * smoothstep(0.86, 0.99, c3) + (c1 - 0.5) * 0.5, 0.0, 1.0), kC); }\n" +
    "    if (ty < 1.5) { col = mix(vec3(0.6, 0.5, 0.29), vec3(0.72, 0.59, 0.35), smoothstep(8.0, 34.0, dist)) * (0.72 + 0.56 * crumb) * vary * (1.0 - 0.1 * row * kF) * (0.8 + 0.4 * mix(0.5, clod, kN)); }\n" +             // wheat: the dry soil under the crop
    "    else if (ty < 2.5) { col = mix(vec3(0.27, 0.21, 0.15), vec3(0.3, 0.36, 0.16), row * 0.6) * vary; }\n" +   // maize: soil between rows
    "    else if (ty < 3.5) { col = vec3(0.3, 0.23, 0.17) * vary * (0.8 + 0.3 * row) * (0.62 + 0.76 * mix(0.5, clod, kN)) * (0.5 + 1.0 * crumb);\n" +           // ploughed furrows, broken into clods
    "      wN += vec3(egN(vEW.xz * 5.3 + vec2(0.3, 0.0)) - egN(vEW.xz * 5.3 - vec2(0.3, 0.0)), 0.0, egN(vEW.xz * 5.3 + vec2(0.0, 0.3)) - egN(vEW.xz * 5.3 - vec2(0.0, 0.3))) * -0.8 * kN;\n" +
    "      float d = -sin(rc / 0.76 * 6.2832) * 6.2832 / 0.76; vec2 ax = rowAx > 0.5 ? vec2(-ps, pc) : vec2(pc, ps);\n" +
    "      wN -= vec3(ax.x, 0.0, ax.y) * d * 0.035 * kF; }\n" +
    "    else { col = vec3(0.56, 0.5, 0.32) * vary * (1.0 - 0.1 * step(0.8, fract(rc / 4.5)) * kF);\n" +
    // cut straw lying along the drill, the stub rows between
    "      float straw = egN(vec2(al * 2.2, rc * 34.0)) * 0.6 + egN(vec2(al * 5.0 + rc * 9.0, rc * 21.0)) * 0.4; float stub = 0.5 + 0.5 * cos(rc / 0.17 * 6.2832);\n" +
    "      col *= mix(1.0, (0.55 + 0.75 * straw) * (0.88 + 0.2 * stub), kN); }\n" +  // stubble with windrows
    "  }\n" +
    // THE BANKS ARE EARTH: a hedge stands on a bank (aD.w carries the earthwork
    // height on the fields), and a bank is dark soil with rank grass, not
    // the parcel's paint running up it
    "  float bank = smoothstep(0.1, 0.5, frac);\n" +
    "  col = mix(col, vec3(0.22, 0.2, 0.12) * (0.85 + 0.3 * egN(vEW.xz * 0.9)), bank * 0.85);\n" +
    // the farm track along every third boundary
    "  float trk = 1.0 - smoothstep(1.4, 2.2, abs(loc.y - 1.0));\n" +
    "  trk *= step(0.5, mod(cell.y, 3.0)) < 0.5 ? 1.0 : 0.0;\n" +
    "  col = mix(col, vec3(0.42, 0.36, 0.27) * (0.9 + 0.15 * egN(vEW.xz * 0.8)), trk * 0.85);\n" +
    /* THE LAND IS NOT PASTEL. These colours are written as the eye names
       them, and the page lights them as if they were already light energy, so
       every field came out washed to mint and putty. The curve puts them back. */
    "  diffuseColor.rgb = pow(col, vec3(1.72)) * 1.04;\n" +
    tail;
}
let ERG_CANOPY = null;      // the forest's canopy-cover texture (forest.js fills it)
function ergMaterial(P) {
  // PER-PIXEL, LAMBERT-BRIGHT: Phong lights per fragment (so the ripples
  // and sastrugi bent into the normal take the sun) on the same diffuse
  // scale as the Lambert the rest of the page is tuned for; Standard under
  // r128's legacy lights washed the sand to paper. A dull specular: sand
  // and litter barely shine, crusted snow a little.
  const mat = new THREE.MeshPhongMaterial({ vertexColors: true, specular: P.surface === "snow" ? 0x1c1f22 : 0x080808,
    shininess: P.surface === "snow" ? 18 : 6 });
  const form = P.form, surface = P.surface;
  if (!ERG_CANOPY) {
    const d = new Uint8Array(4); d[0] = 0;
    ERG_CANOPY = { tex: new THREE.DataTexture(d, 1, 1, THREE.RGBAFormat), rect: new THREE.Vector4(0, 0, 1, 1) };
    ERG_CANOPY.tex.needsUpdate = true;
  }
  let parcelTex = null;
  if (surface === "grass") {
    const T = parcelTypes(), n = PARCEL.n, d = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = (j * n + i) * 4;
      d[k] = T[j * n + i]; d[k + 1] = hash2(i - n / 2, j - n / 2, 223) < 0.5 ? 0 : 255;
      d[k + 2] = Math.round(parcelJit(i - n / 2, 0) * 255); d[k + 3] = Math.round(parcelJit(j - n / 2, 1) * 255);
    }
    parcelTex = new THREE.DataTexture(d, n, n, THREE.RGBAFormat);
    parcelTex.magFilter = THREE.NearestFilter; parcelTex.minFilter = THREE.NearestFilter;
    parcelTex.needsUpdate = true;
    PARCEL.tex = parcelTex;
  }
  const turfOn = surface === "grass" && !!CBZ.GROUND_TURF_GLSL;
  mat.userData.land = true;                        // (begin.js landOnly: the sand is not lit by its own bounce)
  mat.onBeforeCompile = function (sh) {
    sh.uniforms.uC = { value: new THREE.Vector2(DUNE.cx, DUNE.cz) };
    sh.uniforms.uW = { value: new THREE.Vector2(DUNE.wx, DUNE.wz) };
    sh.uniforms.uF = { value: new THREE.Vector2(FOLD.ground ? 1 : 0, FOLD.src) };
    sh.uniforms.uCanopy = { value: ERG_CANOPY.tex };
    sh.uniforms.uCanopyR = { value: ERG_CANOPY.rect };
    sh.uniforms.uParcel = { value: new THREE.Vector4(PARCEL.ang, PARCEL.w, PARCEL.d, PARCEL.jit) };
    sh.uniforms.uParcelT = { value: parcelTex || ERG_CANOPY.tex };
    sh.vertexShader = "attribute vec4 aD;\nvarying vec4 vED;\nvarying vec3 vEW;\n" +
      sh.vertexShader.replace("#include <project_vertex>",
        "#include <project_vertex>\nvED = aD; vEW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
    if (turfOn && CBZ.grassGrain) sh.uniforms.uGrassGrain = { value: CBZ.grassGrain() };
    let surf = ergSurfaceGLSL(form, surface).replace("TURF_CALL",
      turfOn ? "turf = groundTurf(vEW.xz, dist, 0.35);" : "turf = vec3(0.92 + 0.16 * egN(rel * 0.043) + 0.08 * (egN(vEW.xz * 0.6) - 0.5) * kF);");
    sh.fragmentShader = "varying vec4 vED;\nvarying vec3 vEW;\nuniform vec2 uC;\nuniform vec2 uW;\nuniform vec2 uF;\n" +
      "uniform sampler2D uCanopy;\nuniform vec4 uCanopyR;\nuniform vec4 uParcel;\nuniform sampler2D uParcelT;\n" +
      ERG_GLSL + "\n" + (surface === "sand" ? ergPaintGLSL() : "") +
      // grid line (i, j) of the parcels, pushed: the texel's B is the column's push, A the row's
      "vec2 pEdge(vec2 ij) { vec4 t = texture2D(uParcelT, (clamp(ij + 8.0, 0.0, 15.0) + 0.5) / 16.0);\n" +
      "  return ij * uParcel.yz + (vec2(t.b, t.a) - 0.5) * uParcel.w * uParcel.yz; }\n" +
      (turfOn ? CBZ.GROUND_TURF_GLSL + "\n" + (CBZ.GRASS_GRAIN_GLSL || "") + "\n" : "") +
      sh.fragmentShader
        .replace("void main() {", "void main() {\n  float vSpark = 0.0; float vShade = 1.0;")
        .replace("#include <normal_fragment_maps>", "#include <normal_fragment_maps>\n" + surf + (surface === "sand" ?
          /* the skin's own colours (crest, trough, grain) survive only as a
             ratio on top of the world's paint, and even that fades out over
             the last 300 m, so from the air there is no square */
          "\n{ vec2 d = vEW.xz - uC; vec2 q = vec2(dot(d, uW), dot(d, vec2(-uW.y, uW.x)));" +
          " float e = smoothstep(" + (DUNE.R0 * 0.45).toFixed(1) + ", " + (DUNE.R1 - 40).toFixed(1) + ", length(d));" +
          " vec3 rel = clamp(diffuseColor.rgb / " + (function () { const c = new THREE.Color((DUNE.pal || ERG_PAL.sand).sand); return "vec3(" + c.r.toFixed(4) + "," + c.g.toFixed(4) + "," + c.b.toFixed(4) + ")"; })() + ", 0.6, 1.4);" +
          " diffuseColor.rgb = ergPaint(" + ergSandBase(DUNE.pal || ERG_PAL.sand) + ", vEW.xz) * mix(mix(vec3(1.0), rel * 1.06, 0.5), vec3(1.0), e); }\n" : ""))
        // dappled shade is light the canopy took away: it darkens what the sun
        // and sky put on the floor, both
        .replace("#include <aomap_fragment>", "#include <aomap_fragment>\n" +
          "reflectedLight.directDiffuse *= vShade; reflectedLight.indirectDiffuse *= mix(1.0, vShade, 0.7);")
        .replace("#include <tonemapping_fragment>", "gl_FragColor.rgb += vSpark * vec3(0.9, 0.95, 1.0);\n#include <tonemapping_fragment>");
  };
  mat.customProgramCacheKey = function () { return "npcwar-erg6-" + form + "-" + surface + (turfOn ? "t" : ""); };
  if (CBZ.battleGround) CBZ.battleGround.patchTerrain(mat);
  return mat;
}
/* THE DESERT'S PAINT, one function for every sand ground mesh (the world's
   plane AND the battlefield's own skin), so the two cannot differ in tone. */
function ergPaintGLSL() {
  return "float ergH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n" +
    "float ergN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);" +
    " return mix(mix(ergH(i), ergH(i + vec2(1.0, 0.0)), f.x), mix(ergH(i + vec2(0.0, 1.0)), ergH(i + vec2(1.0, 1.0)), f.x), f.y); }\n" +
    "float ergF(vec2 p) { float a = 0.5, s = 0.0; for (int k = 0; k < 4; k++) { s += a * ergN(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; } return s / 0.9375; }\n" +
    "vec3 ergPaint(vec3 sc, vec2 w) {" +
        " vec2 wp = w + 260.0 * (vec2(ergF(w * 0.0014), ergF(w * 0.0014 + 31.0)) - 0.5);" +
    " float big = ergF(wp * 0.0008 + 5.0);" +
    " float pav = smoothstep(0.42, 0.66, big);" +
    " float dn = 1.0 - smoothstep(0.36, 0.5, big);" +
    " float saw = fract((wp.x * 0.83 + wp.y * 0.55) / 90.0 + 3.0 * ergF(w * 0.0026));" +
    " float duneL = mix(0.96, 1.05, smoothstep(0.0, 0.7, saw)) - 0.07 * smoothstep(0.7, 0.8, saw) * (1.0 - smoothstep(0.9, 1.0, saw));" +
    " float wash = 1.0 - smoothstep(0.0, 0.035, abs(ergF(wp * 0.0022 + 9.0) * 2.0 - 1.0));" +
    " float trk = 0.0;" +
    " for (int k = 0; k < 3; k++) { float a = 0.5 + float(k) * 1.13; vec2 d = vec2(cos(a), sin(a));" +
    "   float c = dot(w, vec2(-d.y, d.x)) + 55.0 * ergN(vec2(dot(w, d) * 0.0018, float(k) * 7.0)) + float(k) * 211.0;" +
    "   float per = 1300.0 + float(k) * 470.0; float q = abs(fract(c / per) - 0.5) * per;" +
    "   trk = max(trk, (1.0 - smoothstep(1.5, 4.5, abs(q - 6.0))) * step(0.35, ergN(vec2(floor(c / per) * 3.1, dot(w, d) * 0.0006)))); }" +
    " sc *= mix(1.0, duneL, dn);" +
    " sc = mix(sc, sc * vec3(0.8, 0.78, 0.76), pav * (0.5 + 0.5 * ergF(w * 0.017)));" +
    " sc = mix(sc, sc * vec3(1.08, 1.07, 1.05), wash * 0.6);" +
    " sc = mix(sc, sc * vec3(1.14, 1.13, 1.1), trk);" +
    " sc *= 0.95 + 0.1 * ergF(w * 0.06);" +
    " return sc; }\n";
}
function ergSandBase(P) { const c = new THREE.Color(P.sand); return "vec3(" + [c.r * 0.9, c.g * 0.895, c.b * 0.88].map(function (v) { return v.toFixed(4); }).join(",") + ")"; }
/* THE SKIN IS THE GROUND. Until this wave the men stood on the analytic
   height function and the eye saw a mesh sampled from it every 2-4 m: two
   different surfaces. Between vertices the triangles cut every corner, so on
   a sharp crest a man floated and in a hollow or on a berm's shoulder his
   feet sank out of sight (a hedge bank 1.7 m across could fall between two
   vertices and never be drawn at all while the men walked up it).

   Now the window is sampled ONCE into height grids, the triangles are built
   from those grids, and MAP.groundAt reads the SAME grids with the SAME
   triangle split (battleGround.bake): the surface a foot rests on is a point
   on a drawn triangle, by construction. Two grids, turned onto the wind like
   the old skin: the fighting ground at 1 m a vertex (a crest is a line, a
   foxhole is a hole, a bank is a bank) out to INNER m each way, and the rest
   of the 1.2 km window at 4 m. The 1 m grid's rim is snapped onto the 4 m
   grid's chords so the two meet without a crack. Both are cut into chunks
   with their own bounds, so the camera and the shadow pass cull by the
   chunk, and the normals come off the grid (central differences), not off
   each chunk's own triangles, so no chunk border shows as a shading seam.
   Earthworks dug while the field was dressed (berms, pits, drifts) are in
   the grids; whatever the battle digs afterwards (craters) is added on top
   by ground.js as before, and its crater mesh reads the same grid. */
const SKIN = { inner: 256, cellIn: 1, cellOut: 4, grids: null };
function ergSkin(world) {
  const P = DUNE.pal || ERG_PAL.sand;
  const roll = P.form === "roll";
  const analytic = MAP_GROUND;                      // the shape + the dressing's earthworks
  const GRD = CBZ.battleGround;
  const W = [DUNE.wx, DUNE.wz], Qv = [-DUNE.wz, DUNE.wx];
  const cx = DUNE.cx, cz = DUNE.cz;
  const sand = new THREE.Color(P.sand), crest = new THREE.Color(P.crest), trough = new THREE.Color(P.trough),
    slip = new THREE.Color(P.slip), pan = new THREE.Color(P.pan), tmp = new THREE.Color();
  // one grid: cell c over half-extent R; heights, colours and the dunes'
  // anatomy (aD) per vertex, in the wind frame (u along, v across)
  function sample(c, R) {
    const n = Math.round(2 * R / c), N = n + 1;
    const h = new Float32Array(N * N), col = new Float32Array(N * N * 3), aD = new Float32Array(N * N * 4);
    for (let j = 0; j < N; j++) {
      const v = -R + j * c;
      for (let i = 0; i < N; i++) {
        const u = -R + i * c;
        const x = cx + u * W[0] + v * Qv[0], z = cz + u * W[1] + v * Qv[1];
        const y = analytic(x, z);                   // duneDetail ran inside: DS is this vertex's anatomy
        const k = j * N + i;
        h[k] = y;
        // on the rolling grounds aD.w is the earthwork under the vertex (a
        // hedge bank, a berm), 0..1 over 0.9 m, so the skin can paint a bank
        // as earth; on the dunes it stays the slope fraction (the shader's `frac`)
        const bank = roll ? Math.min(1, Math.max(0, GRD.deform(x, z) / 0.9)) : 0;
        const far = FOLD.ground && foldFar(x);
        const w = duneWeight(x, z), fx = far ? 2 * FOLD.cx - x : x, fz = far ? 2 * FOLD.cz - z : z;
        const lee = DS.lee * w, cr = DS.crest * w, tr = DS.trough * w;
        tmp.copy(sand);
        if (roll) {
          tmp.lerp(DS.h > 0 ? crest : trough, Math.min(1, Math.abs(DS.h) / 6) * 0.5);
        } else {
          tmp.lerp(crest, cr * 0.55);
          tmp.lerp(slip, lee * 0.45);
          tmp.lerp(trough, tr * 0.6);
          const flat = vn2(fx * 0.012, fz * 0.012, 61);
          if (flat > 0.6) tmp.lerp(pan, Math.min(1, (flat - 0.6) * 4) * tr * 0.7);
        }
        tmp.multiplyScalar(0.96 + vn2(fx * 0.21, fz * 0.21, 71) * 0.06);
        if (w < 1) tmp.lerp(sand, 1 - w);
        col[k * 3] = tmp.r; col[k * 3 + 1] = tmp.g; col[k * 3 + 2] = tmp.b;
        aD[k * 4] = lee; aD[k * 4 + 1] = cr; aD[k * 4 + 2] = tr; aD[k * 4 + 3] = roll ? bank : DS.frac;
      }
    }
    return { c: c, R: R, n: n, N: N, h: h, col: col, aD: aD };
  }
  const outer = sample(SKIN.cellOut, DUNE.half);
  const inner = sample(SKIN.cellIn, SKIN.inner);
  // the fine grid's rim lies on the coarse grid's lines: snap its rim
  // vertices onto the coarse chords so the two meshes share an edge exactly
  (function snapRim() {
    const c = outer.c, N = outer.N, step = Math.round(c / inner.c);
    const at = function (u, v) {                      // the coarse surface along one of its own grid lines
      const fi = (u + outer.R) / c, fj = (v + outer.R) / c;
      const i0 = Math.floor(fi + 1e-6), j0 = Math.floor(fj + 1e-6);
      const ti = fi - i0, tj = fj - j0;
      const a = outer.h[j0 * N + i0];
      if (ti > 1e-6) return a + (outer.h[j0 * N + i0 + 1] - a) * ti;
      if (tj > 1e-6) return a + (outer.h[(j0 + 1) * N + i0] - a) * tj;
      return a;
    };
    for (let k = 0; k <= inner.n; k++) {
      if (k % step === 0) continue;                  // a shared vertex is the same sample already
      const t = -inner.R + k * inner.c;
      inner.h[k] = at(t, -inner.R);                                   // j = 0 row
      inner.h[inner.n * inner.N + k] = at(t, inner.R);                // j = n row
      inner.h[k * inner.N] = at(-inner.R, t);                         // i = 0 column
      inner.h[k * inner.N + inner.n] = at(inner.R, t);                // i = n column
    }
  })();
  SKIN.grids = { inner: inner, outer: outer };
  /* THE GROUND, off the grids: the same triangle split the index buffer uses
     (the diagonal from (i+1, j) to (i, j+1)), the fine grid strictly inside
     its rim, the coarse one out to the window's edge, the shape's own
     function past that (where the window has faded into the world anyway). */
  const gridAt = function (G, u, v) {
    const fu = (u + G.R) / G.c, fv = (v + G.R) / G.c;
    let i = Math.floor(fu), j = Math.floor(fv);
    if (i < 0) i = 0; else if (i > G.n - 1) i = G.n - 1;
    if (j < 0) j = 0; else if (j > G.n - 1) j = G.n - 1;
    const du = fu - i, dv = fv - j, k = j * G.N + i;
    const ha = G.h[k], hb = G.h[k + 1], hc = G.h[k + G.N], hd = G.h[k + G.N + 1];
    if (du + dv <= 1) return ha + (hb - ha) * du + (hc - ha) * dv;
    return hd + (hc - hd) * (1 - du) + (hb - hd) * (1 - dv);
  };
  const IN = SKIN.inner, OUT = DUNE.half;
  let fallback = analytic;
  const skinGround = function (x, z) {
    const rx = x - cx, rz = z - cz;
    const u = rx * W[0] + rz * W[1], v = rx * Qv[0] + rz * Qv[1];
    if (u > -IN && u < IN && v > -IN && v < IN) return gridAt(inner, u, v);
    if (u >= -OUT && u <= OUT && v >= -OUT && v <= OUT) return gridAt(outer, u, v);
    return fallback(x, z);
  };
  // past the window the ground is the shape's own function (no earthworks
  // out there); bake() hands it back, because `analytic` is the ground.js
  // wrapper that now reads the grids itself
  const shape = CBZ.battleGround.bake(skinGround);
  fallback = shape || fallback;
  // normals off the grid: central differences in the wind frame, turned
  // into the world. Consistent across every chunk border.
  function normalAt(G, i, j, out) {
    const N = G.N, k = j * N + i;
    const i0 = i > 0 ? k - 1 : k, i1 = i < G.n ? k + 1 : k;
    const j0 = j > 0 ? k - N : k, j1 = j < G.n ? k + N : k;
    const du = (G.h[i1] - G.h[i0]) / ((i1 - i0) * G.c), dv = (G.h[j1] - G.h[j0]) / (((j1 - j0) / N) * G.c);
    let nx = -(du * W[0] + dv * Qv[0]), nz = -(du * W[1] + dv * Qv[1]);
    const l = Math.sqrt(nx * nx + 1 + nz * nz);
    out[0] = nx / l; out[1] = 1 / l; out[2] = nz / l;
  }
  const mat = ergMaterial(P);
  const nrm = [0, 1, 0];
  let flip = -1;                                    // decided on the first triangle: +1 keep, 0 swap
  const skins = [];
  /* one chunk of a grid: cells [i0, i1) x [j0, j1); `skip(i, j)` drops a cell
     (the coarse grid's cells under the fine grid) */
  function chunk(G, i0, i1, j0, j1, skip) {
    const ni = i1 - i0 + 1, nj = j1 - j0 + 1, nV = ni * nj;
    const pos = new Float32Array(nV * 3), col = new Float32Array(nV * 3), aD = new Float32Array(nV * 4), nor = new Float32Array(nV * 3);
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const k = G.N * j + i, q = (j - j0) * ni + (i - i0);
      const u = -G.R + i * G.c, v = -G.R + j * G.c;
      pos[q * 3] = u * W[0] + v * Qv[0]; pos[q * 3 + 1] = G.h[k]; pos[q * 3 + 2] = u * W[1] + v * Qv[1];
      col[q * 3] = G.col[k * 3]; col[q * 3 + 1] = G.col[k * 3 + 1]; col[q * 3 + 2] = G.col[k * 3 + 2];
      aD[q * 4] = G.aD[k * 4]; aD[q * 4 + 1] = G.aD[k * 4 + 1]; aD[q * 4 + 2] = G.aD[k * 4 + 2]; aD[q * 4 + 3] = G.aD[k * 4 + 3];
      normalAt(G, i, j, nrm);
      nor[q * 3] = nrm[0]; nor[q * 3 + 1] = nrm[1]; nor[q * 3 + 2] = nrm[2];
    }
    const idx = [];
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) {
      if (skip && skip(i, j)) continue;
      const a = (j - j0) * ni + (i - i0), b = a + 1, c = a + ni, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
    if (!idx.length) return null;
    if (flip < 0) {
      // the winding must face up: test the first triangle's normal
      const a = idx[0], c = idx[1], b = idx[2];
      const ax = pos[a * 3], ay = pos[a * 3 + 1], az = pos[a * 3 + 2];
      const e1x = pos[c * 3] - ax, e1y = pos[c * 3 + 1] - ay, e1z = pos[c * 3 + 2] - az;
      const e2x = pos[b * 3] - ax, e2y = pos[b * 3 + 1] - ay, e2z = pos[b * 3 + 2] - az;
      flip = (e1z * e2x - e1x * e2z) < 0 ? 0 : 1;
      void e1y; void e2y;
    }
    if (flip === 0) for (let t = 0; t < idx.length; t += 3) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    g.setAttribute("normal", new THREE.BufferAttribute(nor, 3));
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.setAttribute("aD", new THREE.BufferAttribute(aD, 4));
    g.setIndex(new THREE.BufferAttribute(nV > 65535 ? new Uint32Array(idx) : new Uint16Array(idx), 1));
    g.computeBoundingSphere();
    const m = new THREE.Mesh(g, mat);
    m.position.set(cx, 0, cz);
    m.receiveShadow = true; m.castShadow = true;
    m.userData.terrain = true; m.userData.dynamic = true;
    m.name = "duneSkin";
    CBZ.scene.add(m);
    skins.push(m);
    return m;
  }
  // the fine ground in 4 x 4 chunks
  const CI = 4, ci = inner.n / CI;
  for (let a = 0; a < CI; a++) for (let b = 0; b < CI; b++) chunk(inner, a * ci, (a + 1) * ci, b * ci, (b + 1) * ci, null);
  // the coarse window in 5 x 5 chunks, holed under the fine ground
  const lo = Math.round((outer.R - inner.R) / outer.c), hi = Math.round((outer.R + inner.R) / outer.c);
  const under = function (i, j) { return i >= lo && i < hi && j >= lo && j < hi; };
  const CO = 5, co = outer.n / CO;
  for (let a = 0; a < CO; a++) for (let b = 0; b < CO; b++) chunk(outer, Math.round(a * co), Math.round((a + 1) * co), Math.round(b * co), Math.round((b + 1) * co), under);
  DUNE.skin = skins[0] || null;
  DUNE.skins = skins;
  // the world's own plane gives up the turned window, per fragment
  const T = world && world.terrain;
  if (T && T.material) {
    T.userData.dynamic = true;
    T.material.userData.land = true;
    T.material.onBeforeCompile = function (sh) {
      sh.uniforms.uHole = { value: new THREE.Vector3(DUNE.cx, DUNE.cz, DUNE.half - 4) };
      sh.uniforms.uHoleW = { value: new THREE.Vector2(DUNE.wx, DUNE.wz) };
      sh.vertexShader = "varying vec3 vHoleW;\n" + sh.vertexShader.replace("#include <project_vertex>",
        "#include <project_vertex>\nvHoleW = (modelMatrix * vec4(transformed, 1.0)).xyz;");
      sh.fragmentShader = "varying vec3 vHoleW;\nuniform vec3 uHole;\nuniform vec2 uHoleW;\n" +
        ergPaintGLSL() +
        sh.fragmentShader.replace("void main() {",
        "void main() {\n { vec2 d = vHoleW.xz - uHole.xy; vec2 q = vec2(dot(d, uHoleW), dot(d, vec2(-uHoleW.y, uHoleW.x)));\n" +
        "   if (abs(q.x) < uHole.z && abs(q.y) < uHole.z) discard; }")
        // the erg beyond the skin wears the skin's sand, so the rim has no seam
        // (the salt pan and the mountains past the dune ring keep their own)
        .replace("#include <color_fragment>", "#include <color_fragment>\n" +
          "diffuseColor.rgb *= mix(vec3(0.9, 0.78, 0.65), vec3(1.0), smoothstep(2650.0, 2900.0, length(vHoleW.xz)));" +
          // ON THE SAND THE WHOLE BASIN IS SAND. The desert world's own floor is
          // painted in patches (a salt pan, a dry sea bed, an orange plain) and
          // from an aircraft those read as flat coloured polygons. Everything
          // below the mountains wears the erg's sand, mottled at the scale of
          // kilometres so it is not one flat tone; the mountains are the same stone, darker.
          (P.surface === "sand" ? "\n{ float mt = smoothstep(20.0, 150.0, vHoleW.y);" +
            " vec3 sc = vec3(" + (function () { const c = new THREE.Color(P.sand); return [c.r * 0.9, c.g * 0.895, c.b * 0.88].map(function (v) { return v.toFixed(4); }).join(","); })() + ");" +
            /* THE DESERT OF 1991, FROM THE AIR. Southern Iraq and Kuwait are
               not a postcard of dunes: a flat pale plain to the haze, nothing
               standing on it. What the gun-camera film shows is tone and
               tracks: broad faint patches of darker gravel, low sand ripples
               you only just see, a few pale dry washes, and the long straight
               scars of vehicle tracks crossing each other. Barren, not blank. */
            " sc = ergPaint(sc, vHoleW.xz);" +
            " diffuseColor.rgb = mix(sc, sc * vec3(0.8, 0.79, 0.8), mt); }" : "") +
          (P.tint ? "\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(" + P.tint.map(function (v) { return v.toFixed(3); }).join(",") +
            "), 0.82 * (1.0 - smoothstep(2650.0, 2900.0, length(vHoleW.xz))));" : ""));
    };
    T.material.needsUpdate = true;
  }
  // THE CITY LEAVES THE HORIZON. The desert world is a basin with a 200-tower
  // downtown in the middle of it, and from the erg every low shot framed a
  // grey block skyline behind the war. Everything of the downtown is taken off
  // the scene (its far colliders are two kilometres from any man and stay
  // harmless); the terrain, the inland sea and the desert's own rocks, scrub
  // and mesas stay, and the mountains close the view the way a basin should.
  if (world && world.root) {
    const drop = [];
    world.root.children.forEach(function (o) {
      if (o.name === "terrain") return;
      // THE ERG IS SAND. On the sand nothing else stays: no sea on the
      // horizon, no boulders, no cone bushes, no flat-topped mesas.
      if (P.surface === "sand") { drop.push(o); return; }
      if (o.name === "sea") return;
      if (o.isInstancedMesh && o.count > 0) {
        const mm = new THREE.Matrix4(), pp = new THREE.Vector3();
        o.getMatrixAt(0, mm); pp.setFromMatrixPosition(mm);
        const gt = o.geometry && o.geometry.type || "";
        if (Math.hypot(pp.x, pp.z) > 1100 && !/Cylinder/.test(gt)) return;     // desert dress, out on the erg (its mesas are the desert's: not on snow, not over a farm)
      }
      drop.push(o);
    });
    drop.forEach(function (o) { world.root.remove(o); });
  }
  // THE WOOD'S HORIZON IS WOOD: one coarse desert mountain stood over the tree tops as a pale faceted dome
  if (P.surface === "forest" && world && world.root) world.root.children.forEach(function (o) {
    if (o.name !== "terrain" || !o.geometry) return;
    const a = o.geometry.attributes.position, flat = Math.abs(o.rotation.x) > 1, y0 = DUNE.cy != null ? DUNE.cy : 8;
    for (let i = 0; i < a.count; i++) { const h = flat ? a.getZ(i) : a.getY(i), k = y0 + 14; if (h > k) { const n = k + (h - k) * 0.03; if (flat) a.setZ(i, n); else a.setY(i, n); } }
    a.needsUpdate = true; o.geometry.computeVertexNormals();
  });
  reseatDesertDress(world);
  // UNDER ALL OF IT, SAND. Wherever two ground meshes do not quite meet (the
  // rim of the dune window, the lip of a crater) the gap used to show the
  // bright bottom of the sky; now it shows more sand.
  if (P.surface === "sand") {
    const c = new THREE.Color(P.sand).multiplyScalar(CBZ.npcwar.sky ? CBZ.npcwar.sky.lum : 1);
    const under = new THREE.Mesh(new THREE.PlaneGeometry(80000, 80000),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(c.r * 0.86, c.g * 0.9, c.b * 1.02), fog: true }));
    under.rotation.x = -Math.PI / 2;
    under.position.set(DUNE.cx, -70, DUNE.cz);
    under.name = "sandUnder"; under.userData.dynamic = true; under.frustumCulled = false;
    CBZ.scene.add(under);
  }
}
// the old name, kept for anything that still calls it
function duneSkin(world) { return ergSkin(world); }
/* THE DRESS ON THE NEW SAND. The desert's rocks and scrub were seated on the
   coarse heightAt; inside the window the ground moved under them by metres,
   so each one is re-seated on the ground it actually stands on, the scrub
   cones leave the window, and dry grass tufts (a spray of thin blades,
   instanced) grow where a desert plant would: in the troughs and on the pan,
   never on a live slip face. */
/* A ROCK IS NOT A D12, AND NOT A FACETED BALL EITHER. r128's icosahedron
   is non-indexed, so displacing it and asking for normals gave every face
   its own flat normal: a lumpy disco ball in one flat colour. The shell is
   welded first (smooth normals across the lumps), pushed out by noise at
   three scales plus bedding ledges, and PAINTED per vertex by a caller
   (sandstone strata and desert varnish in the erg, encrusting growth and
   silt on the reef, granite and lichen in the north). */
function weldGeo(g) {
  const p = g.attributes.position, seen = new Map(), idx = [], pos = [];
  for (let i = 0; i < p.count; i++) {
    const k = Math.round(p.getX(i) * 1e4) + "," + Math.round(p.getY(i) * 1e4) + "," + Math.round(p.getZ(i) * 1e4);
    let j = seen.get(k);
    if (j === undefined) { j = pos.length / 3; pos.push(p.getX(i), p.getY(i), p.getZ(i)); seen.set(k, j); }
    idx.push(j);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  return out;
}
function lumpRock(detail, salt, flat, paint) {
  const g = weldGeo(new THREE.IcosahedronGeometry(1, detail));
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let k = 0.74 + vn2(x * 1.9 + salt, z * 1.9 + y * 1.6, 83) * 0.38 + vn2(x * 4.7 + y, y * 4.7 + z + salt, 89) * 0.13 +
      vn2(x * 11 + salt, z * 11 + y * 7, 97) * 0.045;
    // joints: rock breaks along planes, so the lump carries creases and
    // faces (ridged noise), not the pillow a smooth sum of octaves makes
    k += (Math.abs(vn2(x * 2.6 + salt * 0.7, z * 2.6 + y * 2.2, 101) - 0.5) * 2 - 0.5) * 0.14;
    k *= 1 + 0.05 * Math.sin(y * 10 + vn2(x * 2 + salt, z * 2, 7) * 3);       // bedding ledges
    p.setXYZ(i, x * k, y * k * (y > 0 ? flat : 1), z * k);
  }
  g.computeVertexNormals();
  const n = g.attributes.normal, col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const c = paint(p.getX(i), p.getY(i), p.getZ(i), n.getY(i));
    col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  return g;
}
function rockGeometry() {
  return lumpRock(2, 0, 0.72, function (x, y, z, ny) {        // 260 instances: 320 tris each
    // desert sandstone: a dark varnished rock, not the pale loaf it was
    const band = Math.sin(y * 7.5 + vn2(x * 1.3, z * 1.3, 5) * 2.4);
    let r = 0.46 + band * 0.05, g = 0.35 + band * 0.03, b = 0.26 + band * 0.02;
    if (band > 0.55) { r += 0.06; g -= 0.01; }                        // an iron-red bed
    const v = 0.85 + vn2(x * 6, z * 6 + y * 3, 13) * 0.3;
    r *= v; g *= v; b *= v;
    if (ny > 0.4) { const k = (ny - 0.4) * 0.6; r -= r * k; g -= g * k; b -= b * k * 0.7; }    // desert varnish, darkest on the sun-facing tops
    const dust = Math.max(0, Math.min(1, (-y - 0.05) * 2.2));         // sand banked at the foot
    r += (0.77 - r) * dust; g += (0.58 - g) * dust; b += (0.36 - b) * dust;
    return [r, g, b];
  });
}
function tuftGeometry() {
  const parts = [];
  for (let b = 0; b < 9; b++) {
    const c = new THREE.ConeGeometry(0.035, 0.55 + hash2(b, 1, 7) * 0.5, 3, 1);
    c.translate(0, (0.55 + hash2(b, 1, 7) * 0.5) / 2, 0);
    const a = b * 2.39996, lean = 0.25 + hash2(b, 2, 7) * 0.5;
    c.rotateX(Math.cos(a) * lean); c.rotateZ(Math.sin(a) * lean);
    c.translate(Math.cos(a) * 0.08, 0, Math.sin(a) * 0.08);
    parts.push(c);
  }
  // merge by hand (r128 BufferGeometryUtils is not on this page)
  const flat = parts.map(function (c) { return c.index ? c.toNonIndexed() : c; });
  let total = 0; flat.forEach(function (c) { total += c.attributes.position.count; });
  const pos = new Float32Array(total * 3), nor = new Float32Array(total * 3);
  let o = 0;
  flat.forEach(function (ci) {
    pos.set(ci.attributes.position.array, o * 3); nor.set(ci.attributes.normal.array, o * 3);
    o += ci.attributes.position.count;
  });
  const out = new THREE.BufferGeometry();
  out.setAttribute("position", new THREE.BufferAttribute(pos.slice(0, o * 3), 3));
  out.setAttribute("normal", new THREE.BufferAttribute(nor.slice(0, o * 3), 3));
  return out;
}
function reseatDesertDress(world) {
  if (!world || !world.root) return;
  const mtx = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), s = new THREE.Vector3();
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  const PAL = DUNE.pal || ERG_PAL.sand;
  world.root.traverse(function (o) {
    if (!o.isInstancedMesh) return;
    const geoT = o.geometry && o.geometry.type;
    const isRock = geoT === "DodecahedronGeometry" || geoT === "DodecahedronBufferGeometry";
    const isScrub = geoT === "ConeGeometry" || geoT === "ConeBufferGeometry";
    if (!isRock && !isScrub) return;
    if (isRock) {
      o.geometry = PAL.surface === "sand" ? rockGeometry() : CBZ.battleDress.geo.boulder(0, true);
      o.material = new THREE.MeshLambertMaterial({ vertexColors: true });
      o.receiveShadow = true;
    }
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, mtx); mtx.decompose(p, q, s);
      const w = duneWeight(p.x, p.z);
      if (isScrub) {
        if (w > 0) o.setMatrixAt(i, zero);      // the cones leave the window
        continue;
      }
      // the old rocks in the battle window make way for the dressing's own;
      // the rest are sunk a third into their sand, which is how stone sits
      // (on the sand every rock inside the dune field goes: the erg is sand)
      if (PAL.surface === "sand" ? w > 0 : (Math.abs(p.x - DUNE.cx) < DUNE.R0 && Math.abs(p.z - DUNE.cz) < DUNE.R0)) { o.setMatrixAt(i, zero); continue; }
      p.y = MAP_GROUND(p.x, p.z) + s.y * 0.12;
      mtx.compose(p, q, s); o.setMatrixAt(i, mtx);
    }
    o.instanceMatrix.needsUpdate = true;
  });
  // dry grass, only where a lens can see it
  const N = PAL.tufts || 0;
  if (!N) return;
  const tuft = new THREE.InstancedMesh(tuftGeometry(), new THREE.MeshLambertMaterial({ color: PAL.tuft }), N);
  let k = 0;
  for (let i = 0; i < N * 3 && k < N; i++) {
    const x = DUNE.cx + (hash2(i, 3, 101) - 0.5) * (DUNE.R0 * 1.8), z = DUNE.cz + (hash2(i, 4, 101) - 0.5) * (DUNE.R0 * 1.8);
    duneDetail(x, z);
    if (DS.lee > 0.2 || DS.crest > 0.5 || vn2(x * 0.02, z * 0.02, 131) < 0.42) continue;
    const sc = 0.7 + hash2(i, 5, 101) * 1.1;
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), hash2(i, 6, 101) * 6.28);
    mtx.compose(p.set(x, MAP_GROUND(x, z) - 0.05, z), q, s.set(sc, sc * (0.8 + hash2(i, 7, 101) * 0.5), sc));
    tuft.setMatrixAt(k++, mtx);
  }
  tuft.count = k;
  tuft.instanceMatrix.needsUpdate = true;
  tuft.castShadow = true; tuft.frustumCulled = false; tuft.userData.dynamic = true;
  CBZ.scene.add(tuft);
}
let MAP_GROUND = function () { return 0; };
