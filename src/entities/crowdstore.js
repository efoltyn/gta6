/* ============================================================
   entities/crowdstore.js — THE ONE CROWD STORE. Every crowd member in the
   game (a rally, the Capitol mob, a packed arena, the speedway stands, the
   warlord's men) is one ROW here: a few numbers in typed arrays, never an
   object. Drawing goes through entities/crowdgpu.js (the real CBZ.human,
   GPU-instanced); damage, panic and the casualty count go through this file.

   OWNER (2026-10-09): "If it's no matter how many people, you can make these
   crowds massive. All they need as a tracker is whether they're dead or
   alive, because you need kill counts if there's a bombing or something like
   that, so the news can have the number on it."

   THE ROW (struct of arrays, index = row)
     x y z yaw        where they stand, in their group's local space
     vx vz            velocity (m/s, local): the GPU carries them on it between cuts
     clip phase rate  the baked clip (crowdgpu), its phase in cycles and its rate;
                      pnow = 1 when phase is "as of now" (a moving gait)
     look             the crowdgpu look (palette indices: the clothes)
     aff              affiliation index (an ideology, an institution, "fans")
     grp              which group owns the row
     life             0 free, 1 alive, 2 hurt, 3 dead
     own              1 = the group's owner moves it (mob.js); 0 = this file does
     hide             1 = drawn elsewhere (promoted to a full rig) and not hit here
     drawn            1 = the last cut DREW this body (crowdgpu layer.shown): an owner
                      hangs what the person holds on it only then (no floating signs)
     panicT fleeX fleeZ   running from a danger point
   THE FRONT LINE IS REAL. Whoever can be interacted with is a full rig
   with a brain before it matters; that promotion stays with the owner
   (mob.js: the front rows, the verb ring, the aimed-at, the engaged), which
   sets `hide` on the row. A group that can promote passes `promote(row, why)
   -> ped`: then anything that STRIKES a still-instanced row (a round, a
   blast near the lens, a car) promotes it on that same call and lands on
   the rig's own body (wound decal, the reaction, the death) — never a
   statistic now and a mark later. realize(row) is that hand-over.

   GROUPS. group({name, kind, place, who, parent, mode, cap, maxDraw, own,
   life, onLife, onPanic, beforeCut, frame}) -> G. G.add/remove/clear/anim/
   kill/hurt/release/dispose, and for a caller that rebuilds its list every
   frame (the warlord) G.begin()/put()/end(). Each group is ONE crowdgpu layer
   (about 5 draw calls) under its parent.

   THE CUT. A group is re-cut (who is drawn at which LOD) by THIS file, a few
   times a second for a moving crowd and on camera moves for a still one,
   inside a per-frame row budget. Between cuts the GPU walks every body on its
   own velocity and gait, so ten thousand marchers cost ten thousand typed-array
   reads a cut, not a frame.

   DAMAGE (the one path):
     blast(x, z, R, power, o)   every explosion (crashfx applyBlastDamage)
     ring(x, z, r0, r1, pk, o)  a propagating blast band (impactbus waves)
     nuke(x, z, o)              everyone inside the 5 psi ring dies at once;
                                the rest by the measured lethality curve
     ray(ox,oy,oz, dx,dy,dz, maxT)  a round vs every body's capsule (spatial hash)
     shoot(row, o)              that round lands
     runOver(x, z, r, speed, o) a car through them (vehicles.js runOver; o.car = its real footprint)
     carPass (every frame)      every car near the lens among the rows: the lane ahead
                                clears (a dodge group's own walk: S.dodgeT/X/Z), a crawl
                                pushes a body aside, a jog's pace knocks it down; never
                                a wall, never a ghost. cars(), footprint(car) read it.
     flee(r, x, z, secs)        an owner's own scatter: run from (x, z), no onPanic
     crush(x, z, r, o)          a collapse, a tornado core, a crash on the street
   Survivors panic away from the point; a stampede in a dense crowd knocks
   people down and tramples the fallen. A row added with {prot: true} is a
   child: no path above ever hurts it, it runs. ahead(x, z, fx, fz, len, half)
   is the driver's question: how far to the first person in my lane?

   THE COUNT. Every casualty joins an EVENT (cause, place, crowd, by whom),
   counted by affiliation. Events report through the paths that already
   exist: the death ledger (killfeed.js cityLogDeath, one entry carrying the
   count, phrased by newsroom.js), and CBZ.politics.act("kill") per affiliation
   so the right groups react, scaled by the toll. The dead lie where they
   fell for a while; the toll lives on in CBZ.game.crowdToll.

   CAPS per device (rows in the store): desktop 40960, tablet 12288, phone
   4096 (CONFIG.CROWD_CAP overrides).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || CBZ.crowds) return;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  function G_() { return CBZ.game || (CBZ.game = {}); }

  const DEVICE = CBZ.deviceClass || "desktop";
  const CAPS = { desktop: 40960, tablet: 12288, phone: 4096 };
  const CAP = CFG.CROWD_CAP > 0 ? CFG.CROWD_CAP | 0 : (CAPS[DEVICE] || CAPS.desktop);
  const CUT_BUDGET = ({ desktop: 26000, tablet: 9000, phone: 3600 })[DEVICE] || 26000;
  const BODY_TTL = ({ desktop: 600, tablet: 360, phone: 180 })[DEVICE] || 600;
  const DEAD_CAP = ({ desktop: 8000, tablet: 2500, phone: 800 })[DEVICE] || 8000;
  const FREE = 0, ALIVE = 1, HURT = 2, DEAD = 3;
  const TAU = Math.PI * 2;

  // ---------------------------------------------------------------- the rows
  const S = {
    x: new Float32Array(CAP), y: new Float32Array(CAP), z: new Float32Array(CAP), yaw: new Float32Array(CAP),
    vx: new Float32Array(CAP), vz: new Float32Array(CAP),
    phase: new Float32Array(CAP), rate: new Float32Array(CAP), scale: new Float32Array(CAP),
    clip: new Uint8Array(CAP), pnow: new Uint8Array(CAP), look: new Int32Array(CAP).fill(-1),
    aff: new Uint8Array(CAP), grp: new Int16Array(CAP).fill(-1), life: new Uint8Array(CAP),
    own: new Uint8Array(CAP), hide: new Uint8Array(CAP), soft: new Float32Array(CAP),
    prot: new Uint8Array(CAP),       // 1 = a child (systems/childsafe.js: CHILDREN ARE NOT TARGETS): runs, never hurt
    panicT: new Float32Array(CAP), fleeX: new Float32Array(CAP), fleeZ: new Float32Array(CAP),
    hurtT: new Float32Array(CAP), deadT: new Float32Array(CAP), evt: new Int32Array(CAP),
    gear: new Float32Array(CAP), girth: new Float32Array(CAP).fill(1),      // what he has on his head (crowdgpu gearCode), how broad he is
    actT: new Float64Array(CAP),     // store clock when the clip he plays once began (pnow = 2: the clip goes by it)
    kd: new Uint8Array(CAP),         // a living man off his feet: 1 going down or lying, 2 getting up; till nextT nobody else moves him (KNOCKED DOWN)
    nextT: new Float64Array(CAP),    // ...when that is over; for the hurt, when he goes on to the next thing
    reactT: new Float64Array(CAP),   // ...when it has got through to him that he had better run
    slideT: new Float64Array(CAP),   // ...till when he is still flying or sliding
    turn: new Float32Array(CAP),     // rad/s he is turning at (the card turns him between cuts), 0 = as he stands
    posT: new Float64Array(CAP),     // store clock when an owner last wrote x/z (a sleeping far walker is drawn on from there)
    drawn: new Uint8Array(CAP),      // 1 = the last cut DREW this body (crowdgpu layer.shown): what it holds may be drawn with it
    dodgeT: new Float32Array(CAP), dodgeX: new Float32Array(CAP), dodgeZ: new Float32Array(CAP),   // a car coming: step this way (world unit dir)
    wx: new Float32Array(CAP), wy: new Float32Array(CAP), wz: new Float32Array(CAP),
  };
  const gpos = new Int32Array(CAP);                // row's index in its group's list
  const freeRows = new Int32Array(CAP);
  let nFree = 0, hi = 0, live = 0;
  for (let i = CAP - 1; i >= 0; i--) freeRows[nFree++] = i;
  function allocRow() {
    if (!nFree) return -1;
    const r = freeRows[--nFree];
    if (r + 1 > hi) hi = r + 1;
    live++;
    return r;
  }
  function freeRow(r) {
    S.life[r] = FREE; S.grp[r] = -1; S.hide[r] = 0; S.own[r] = 0; S.panicT[r] = 0; S.vx[r] = 0; S.vz[r] = 0;
    S.evt[r] = 0; S.look[r] = -1; S.prot[r] = 0; S.drawn[r] = 0; S.dodgeT[r] = 0; S.gear[r] = 0; S.girth[r] = 1; S.kd[r] = 0; S.slideT[r] = 0; S.reactT[r] = 0;
    freeRows[nFree++] = r; live--;
  }

  // ---------------------------------------------------------------- clips
  // crowdgpu's clip order (its CLIPS table); read from it when it is loaded
  const CLIP_NAMES = ["idle", "walk", "run", "cheer", "fist", "sign", "signWalk", "flag", "flagWalk", "sit", "sitCheer", "down", "limp", "crawl",
    "talk", "talkWalk", "phone", "phoneWalk", "smoke"];
  const CLIP = Object.create(null);
  function readClips() {
    const G = CBZ.crowdGPU;
    const L = G && G.clips ? G.clips() : CLIP_NAMES;
    for (let i = 0; i < L.length; i++) CLIP[L[i]] = i;
  }
  readClips();
  function clipIx(c) { if (typeof c === "number") return c; const i = CLIP[c]; return i == null ? 0 : i; }
  let GAITW = 0, GAITR = 0, GAITC = 0, GAITL = 0;
  function gaits() {
    if (GAITW) return;
    const G = CBZ.crowdGPU;
    const w = G && G.clip ? G.clip("walk") : null, r = G && G.clip ? G.clip("run") : null;
    const c = G && G.clip ? G.clip("crawl") : null, l = G && G.clip ? G.clip("limp") : null;
    GAITW = (w && w.radPerM) || 4.4; GAITR = (r && r.radPerM) || 2.3;
    GAITC = (c && c.radPerM) || 5; GAITL = (l && l.radPerM) || 6;
  }
  function gpuNow() { const G = CBZ.crowdGPU; return G && G.now ? G.now() : 0; }

  // ---------------------------------------------------------------- affiliations
  const AFFS = [{ id: "public", name: "the public", ideology: null, inst: null }];
  const AFF_IX = Object.create(null); AFF_IX.public = 0;
  function aff(o) {
    if (typeof o === "number") return o;
    if (typeof o === "string") o = { id: o };
    if (!o || !o.id) return 0;
    let i = AFF_IX[o.id];
    if (i != null) return i;
    if (AFFS.length >= 255) return 0;
    i = AFFS.length;
    AFFS.push({ id: String(o.id), name: o.name || String(o.id), ideology: o.ideology || null, inst: o.inst || null });
    AFF_IX[o.id] = i;
    return i;
  }

  // ---------------------------------------------------------------- hashing (deterministic rolls)
  function h01(a, b, s) {
    let h = (Math.imul((a | 0) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul((b | 0) + 0x632be5ab, 0xc2b2ae35) ^ ((s | 0) * 0x27d4eb2f)) >>> 0;
    h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12;
    return (h >>> 0) / 4294967296;
  }
  let CLOCK = 0;            // seconds of store time, as of this file's last frame
  // seconds of the frames' time NOW: the clock the card carries people on by (crowdgpu.js), whoever asks
  function time() { const C = CBZ.crowdGPU; return C && C.time ? C.time() : CLOCK; }
  let SEQ = 1;              // event / roll salt

  // ---------------------------------------------------------------- groups
  const GROUPS = [];        // index = S.grp
  function mw(G) {
    // the parent's world matrix if it is not the identity (rows are local)
    const p = G.parent;
    if (!p || p === CBZ.scene || !p.matrixWorld) { G.m = null; return; }
    const e = p.matrixWorld.elements;
    if (e[0] === 1 && e[5] === 1 && e[10] === 1 && e[12] === 0 && e[13] === 0 && e[14] === 0 && e[8] === 0 && e[2] === 0) { G.m = null; return; }
    G.m = e;
  }
  function toWorld(G, r) {
    const e = G.m, x = S.x[r], y = S.y[r], z = S.z[r];
    if (!e) { S.wx[r] = x; S.wy[r] = y; S.wz[r] = z; return; }
    S.wx[r] = e[0] * x + e[4] * y + e[8] * z + e[12];
    S.wy[r] = e[1] * x + e[5] * y + e[9] * z + e[13];
    S.wz[r] = e[2] * x + e[6] * y + e[10] * z + e[14];
  }
  // a world direction into the group's local frame (rigid: the rotation transposed)
  function dirLocal(G, dx, dz, out) {
    const e = G.m;
    if (!e) { out[0] = dx; out[1] = dz; return out; }
    out[0] = e[0] * dx + e[2] * dz; out[1] = e[8] * dx + e[10] * dz;
    const l = Math.hypot(out[0], out[1]) || 1; out[0] /= l; out[1] /= l;
    return out;
  }
  /* A ROW'S MOVE IN THE WORLD goes through the one mover (systems/
     bodymove.js CBZ.bodyMove): a crowd body thrown by a blast or a car, or
     running from one, is swept against the walls every walker meets and slid
     along them, never put through them. (lx, lz) is the row's LOCAL
     displacement; its world spot is refreshed here. */
  const _rowP = { x: 0, y: 0, z: 0 };
  const ROW_O = { posture: "stand", radius: 0.25, cars: false, clearRadius: 0.3 };
  function rowMove(G, r, lx, lz) {
    if (!CBZ.bodyMove) { S.x[r] += lx; S.z[r] += lz; return; }
    mw(G); toWorld(G, r);
    const e = G.m;
    const wdx = e ? e[0] * lx + e[8] * lz : lx, wdz = e ? e[2] * lx + e[10] * lz : lz;
    _rowP.x = S.wx[r]; _rowP.y = S.wy[r]; _rowP.z = S.wz[r];
    CBZ.bodyMove(_rowP, wdx, 0, wdz, ROW_O);
    const ax = _rowP.x - S.wx[r], az = _rowP.z - S.wz[r];
    S.wx[r] = _rowP.x; S.wz[r] = _rowP.z;
    if (e) { S.x[r] += e[0] * ax + e[2] * az; S.z[r] += e[8] * ax + e[10] * az; }
    else { S.x[r] += ax; S.z[r] += az; }
  }
  function modeOk(G) {
    if (!G.mode) return true;
    const m = G_().mode;
    // "street": the pavement crowd (city/streetlife.js), Gang City's and the islands'
    if (G.mode === "street") return !m || m === "city" || m === "archipelago";
    return G.mode === "city" ? (!m || m === "city") : m === G.mode;
  }

  function group(o) {
    o = o || {};
    let slot = GROUPS.indexOf(null);
    if (slot < 0) { if (GROUPS.length >= 32000) return null; slot = GROUPS.length; GROUPS.push(null); }
    const G = {
      ix: slot, name: o.name || "crowd", kind: o.kind || "crowd", place: o.place || null, who: o.who || null,
      side: o.side || null, parent: o.parent || null, mode: o.mode === undefined ? null : o.mode,
      cap: Math.max(1, Math.min(CAP, o.cap | 0 || 4096)), maxDraw: o.maxDraw || 300,
      own: !!o.own, lifeOn: o.life !== false, frame: !!o.frame, aff: aff(o.aff || 0),
      onLife: o.onLife || null, onPanic: o.onPanic || null, beforeCut: o.beforeCut || null, promote: o.promote || null,
      fate: o.fate || null,            // (row, HURT | DEAD, cause, o) -> false: somebody else says who falls here (a crowd of another player's machine)
      onYield: o.onYield || null,      // (n) -> rows the owner gave back for a crowd nearer the player (make())
      seenT: CLOCK, hid: false,
      knock: !!o.knock,                // its people may be knocked off their feet (the owner leaves a row alone while S.kd says so)
      dodge: !!o.dodge,                // the owner steps its people out of a car's way itself (reads S.dodgeT)
      whole: !!o.whole,                // nobody in it is ever drawn from here: whoever is near enough to be seen has a whole body, his owner's (S.hide: it stands for him)
      moving: !!o.moving, beat: !!o.beat, cutDt: o.cutDt || (o.own ? 0.1 : 0.25),
      rows: [], layer: null, dirty: true, lastCut: -1e9, cutX: 1e9, cutZ: 1e9, m: null,
      released: false, dead: 0, hurt: 0, k: 0, gone: false, shown: true,
    };
    G.add = function (x, y, z, yaw, look, clip, phase, rate, opts) { return add(G, x, y, z, yaw, look, clip, phase, rate, opts); };
    G.remove = function (r) { return remove(G, r); };
    G.clear = function () { for (let k = G.rows.length - 1; k >= 0; k--) remove(G, G.rows[k]); };
    G.count = function () { return G.rows.length; };
    G.living = function () { let n = 0; for (let k = 0; k < G.rows.length; k++) if (S.life[G.rows[k]] === ALIVE) n++; return n; };
    G.anim = function (r, clip, phase, rate, now) { if (S.kd[r]) return; S.clip[r] = clipIx(clip); S.phase[r] = phase || 0; S.rate[r] = rate || 0; S.pnow[r] = now ? 1 : 0; };
    G.markDirty = function () { G.dirty = true; };
    // out of sight entirely (a venue the player is far from): not cut, not drawn; still there
    G.show = function (v) { v = !!v; if (v === G.shown) return; G.shown = v; if (!v) { if (G.layer) G.layer.clear(); undrawn(G); } G.dirty = true; };
    G.kill = function (r, cause, opts) { return casualty(r, DEAD, cause || "violence", opts || {}); };
    G.hurt = function (r, cause, opts) { return casualty(r, HURT, cause || "violence", opts || {}); };
    // the owner is done with the living (a mob went home): the hurt and the
    // dead stay where they are, this file looks after them, and the group
    // goes when its last body is cleared
    G.release = function () {
      G.released = true; G.own = false; G.onLife = null; G.onPanic = null; G.beforeCut = null; G.promote = null;
      for (let k = G.rows.length - 1; k >= 0; k--) { const r = G.rows[k]; if (S.life[r] === ALIVE) remove(G, r); else S.own[r] = 0; }
      G.dirty = true;
      if (!G.rows.length) dispose(G);
    };
    G.dispose = function () { dispose(G); };
    // frame mode: a caller that rebuilds its list every frame
    G.begin = function () { G.k = 0; };
    G.put = function (x, y, z, yaw, look, clip, phase, rate, scale, vx, vz) {
      let r;
      if (G.k < G.rows.length) r = G.rows[G.k];
      else { r = add(G, x, y, z, yaw, look, clip, phase, rate, null); if (r < 0) return -1; }
      G.k++;
      S.x[r] = x; S.y[r] = y; S.z[r] = z; S.yaw[r] = yaw; S.look[r] = look | 0;
      S.clip[r] = clipIx(clip); S.phase[r] = phase || 0; S.rate[r] = rate || 0; S.pnow[r] = 0;
      S.scale[r] = scale > 0 ? scale : 1; S.vx[r] = vx || 0; S.vz[r] = vz || 0; S.life[r] = ALIVE; S.hide[r] = 0;
      S.posT[r] = CLOCK;
      return r;
    };
    G.end = function (cam) {
      for (let k = G.rows.length - 1; k >= G.k; k--) remove(G, G.rows[k]);
      cut(G, cam || null);
    };
    G.world = function (r) { mw(G); toWorld(G, r); return { x: S.wx[r], y: S.wy[r], z: S.wz[r] }; };
    GROUPS[slot] = G;
    return G;
  }
  function add(G, x, y, z, yaw, look, clip, phase, rate, opts) {
    if (G.gone || G.rows.length >= G.cap) return -1;
    const r = allocRow(); if (r < 0) return -1;
    S.x[r] = x; S.y[r] = y; S.z[r] = z; S.yaw[r] = yaw || 0; S.look[r] = look == null ? -1 : look | 0;
    S.clip[r] = clipIx(clip || 0); S.phase[r] = phase || 0; S.rate[r] = rate || 0; S.pnow[r] = 0;
    S.scale[r] = opts && opts.scale > 0 ? opts.scale : 1;
    S.aff[r] = opts && opts.aff != null ? aff(opts.aff) : G.aff;
    S.grp[r] = G.ix; S.life[r] = ALIVE; S.own[r] = G.own ? 1 : 0; S.hide[r] = 0;
    S.prot[r] = opts && opts.prot ? 1 : 0;
    S.vx[r] = 0; S.vz[r] = 0; S.panicT[r] = 0; S.hurtT[r] = 0; S.deadT[r] = 0; S.evt[r] = 0; S.turn[r] = 0; S.posT[r] = time();
    gpos[r] = G.rows.length; G.rows.push(r);
    G.dirty = true; if (G.lifeOn) hashAge = 1e9;
    return r;
  }
  function remove(G, r) {
    if (r < 0 || S.grp[r] !== G.ix) return false;
    const k = gpos[r], L = G.rows, last = L[L.length - 1];
    L[k] = last; gpos[last] = k; L.pop();
    if (S.life[r] === DEAD) { G.dead--; deadN--; }
    else if (S.life[r] === HURT) G.hurt--;
    freeRow(r);
    G.dirty = true; if (G.lifeOn) hashAge = 1e9;
    return true;
  }
  function dispose(G) {
    if (G.gone) return;
    for (let k = G.rows.length - 1; k >= 0; k--) remove(G, G.rows[k]);
    G.gone = true;
    if (G.layer) { try { G.layer.dispose(); } catch (e) {} G.layer = null; }
    GROUPS[G.ix] = null;
  }

  // ---------------------------------------------------------------- the spatial hash (world space)
  const CELL = 2, TBL = 1 << 15, MASK = TBL - 1;
  const head = new Int32Array(TBL).fill(-1), nxt = new Int32Array(CAP), stamp = new Int32Array(CAP);
  const usedBuckets = new Int32Array(TBL);
  let usedN = 0, hashLive = -1;
  let hMinX = 1e9, hMaxX = -1e9, hMinZ = 1e9, hMaxZ = -1e9;
  let hashAge = 1e9, hashT = -1e9, qid = 1;
  function cellKey(cx, cz) { return ((Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) >>> 0) & MASK; }
  function buildHash() {
    for (let i = 0; i < usedN; i++) head[usedBuckets[i]] = -1;
    usedN = 0;
    hMinX = 1e9; hMaxX = -1e9; hMinZ = 1e9; hMaxZ = -1e9;
    for (let gi = 0; gi < GROUPS.length; gi++) {
      const G = GROUPS[gi];
      if (!G || !G.lifeOn || !modeOk(G)) continue;
      mw(G);
      const L = G.rows;
      for (let k = 0; k < L.length; k++) {
        const r = L[k], lf = S.life[r];
        if (S.hide[r]) continue;
        toWorld(G, r);
        if (lf !== ALIVE && lf !== HURT) continue;
        const wx = S.wx[r], wz = S.wz[r];
        if (wx < hMinX) hMinX = wx; if (wx > hMaxX) hMaxX = wx;
        if (wz < hMinZ) hMinZ = wz; if (wz > hMaxZ) hMaxZ = wz;
        const c = cellKey(Math.floor(wx / CELL), Math.floor(wz / CELL));
        const prev = head[c];
        if (prev < 0) usedBuckets[usedN++] = c;
        nxt[r] = prev; head[c] = r;
      }
    }
    hashLive = live;
    hashAge = 0; hashT = CLOCK;
  }
  function ensureHash() { if (hashAge > 0.1 || CLOCK - hashT > 0.1) buildHash(); }

  /* A ROUND VS EVERY BODY. The ray is walked through the hash a cell at a
     time (3x3 round each sample, each row tested once); a standing person is
     a vertical capsule (r 0.27 m, hips to shoulders) plus a head sphere, a
     person on the ground a low one. Returns the nearest: {row, dist, head, x, y, z}. */
  const _hit = { row: -1, dist: 0, head: false, x: 0, y: 0, z: 0 };
  function ray(ox, oy, oz, dx, dy, dz, maxT, opts) {
    if (!(maxT > 0)) return null;
    if (live <= 0) return null;
    ensureHash();
    const q = ++qid;
    const hh = Math.hypot(dx, dz);
    const step = hh > 1e-3 ? Math.min(maxT, 1.6 / hh) : maxT + 1;
    let best = -1, bt = maxT, bhead = false, lastC = 0x7fffffff, lastZ = 0x7fffffff;
    const skipG = opts && opts.skip != null ? opts.skip : -1;
    for (let t = 0; t <= maxT + step; t += step) {
      if (t > bt + 2) break;
      const px = ox + dx * t, pz = oz + dz * t;
      const cx = Math.floor(px / CELL), cz = Math.floor(pz / CELL);
      if (cx === lastC && cz === lastZ) continue;
      lastC = cx; lastZ = cz;
      for (let oz2 = -1; oz2 <= 1; oz2++) for (let ox2 = -1; ox2 <= 1; ox2++) {
        let r = head[cellKey(cx + ox2, cz + oz2)];
        while (r >= 0) {
          if (stamp[r] !== q && !S.hide[r]) {
            stamp[r] = q;
            if (S.grp[r] !== skipG) {
              const res = capsule(r, ox, oy, oz, dx, dy, dz, hh, bt);
              if (res >= 0 && res < bt) { bt = res; best = r; bhead = _headHit; }
            }
          }
          r = nxt[r];
        }
      }
      if (hh <= 1e-3) break;
    }
    if (best < 0) return null;
    _hit.row = best; _hit.dist = bt; _hit.head = bhead;
    _hit.x = ox + dx * bt; _hit.y = oy + dy * bt; _hit.z = oz + dz * bt;
    return { row: _hit.row, dist: _hit.dist, head: _hit.head, x: _hit.x, y: _hit.y, z: _hit.z };
  }
  let _headHit = false;
  function capsule(r, ox, oy, oz, dx, dy, dz, hh, maxT) {
    const cx = S.wx[r], cz = S.wz[r], by = S.wy[r];
    const low = S.life[r] === HURT && S.clip[r] !== CLIP.limp || S.kd[r] === 1 && CLOCK > S.actT[r] + 0.6;
    const sit = !low && (S.clip[r] === CLIP.sit || S.clip[r] === CLIP.sitCheer || S.clip[r] === CLIP.coverHead);
    const R = low ? 0.34 : 0.27;
    const y0 = by + (low ? 0.02 : sit ? 0.15 : 0.3), y1 = by + (low ? 0.5 : sit ? 1.2 : 1.5);
    const top = by + (sit ? 1.3 : 1.62);
    let tin, tout;
    if (hh > 1e-3) {
      const h2 = hh * hh;
      const tc = ((cx - ox) * dx + (cz - oz) * dz) / h2;
      const qx = ox + dx * tc - cx, qz = oz + dz * tc - cz, d2 = qx * qx + qz * qz;
      const RR = low ? R : R + 0.05;
      if (d2 > RR * RR) return -1;
      const s = Math.sqrt(RR * RR - d2) / hh;
      tin = tc - s; tout = tc + s;
    } else {
      const qx = ox - cx, qz = oz - cz;
      if (qx * qx + qz * qz > R * R) return -1;
      tin = -1e9; tout = 1e9;
    }
    // the part of [tin, tout] where the ray is between the feet and the crown
    const ytop = low ? y1 : top + 0.13;
    let lo = tin, hi2 = tout;
    if (Math.abs(dy) < 1e-6) { if (oy < y0 || oy > ytop) return -1; }
    else {
      const ta = (y0 - oy) / dy, tb = (ytop - oy) / dy;
      lo = Math.max(lo, Math.min(ta, tb)); hi2 = Math.min(hi2, Math.max(ta, tb));
    }
    if (lo > hi2 || hi2 < 0 || lo > maxT) return -1;
    const t = Math.max(0, lo);
    _headHit = !low && oy + dy * t > y1;
    return t;
  }

  // ---------------------------------------------------------------- events: the count
  const EVENTS = [];
  const EV_JOIN_R = 180, EV_JOIN_T = 25;
  const wheels = function (c) { return CBZ.cityCarCause ? CBZ.cityCarCause(c, "car crash") : "car crash"; };      // (a wreck a bomb threw kills for the bomb)
  function familyOf(cause) {
    const c = String(cause || "");
    if (/nuclear/.test(c)) return "nuke";
    if (/stampede|trampl/.test(c)) return "stampede";
    if (/car bomb/.test(c)) return "blast";
    if (/car|run|ran over|vehicle/.test(c)) return "car";
    if (/gun|shot|murder|police/.test(c)) return "shooting";
    if (/explo|blast|bomb|terror|air|missile|rocket|grenade/.test(c)) return "blast";
    return "violence";
  }
  function newEvent(cause, x, z, G, o) {
    const E = {
      id: SEQ++, family: familyOf(cause), cause: cause, x: x, z: z, t0: CLOCK, t1: CLOCK,
      dead: 0, hurt: 0, byAff: [], causes: Object.create(null), groups: Object.create(null),
      place: null, crowd: null, who: null, side: null, gid: G ? G.ix : -1,
      president: !!(o.byPlayer && CBZ.presidency?.seat?.()), ordered: !!o.ordered,
      byPlayer: !!o.byPlayer, by: o.by || null, rings: o.rings || null, city: o.city || null, est: null,
      said: { dead: 0, hurt: 0 }, priced: 0, pricedAff: [], names: [], street: 0, closed: false, reports: 0,
    };
    if (G) { E.place = G.place; E.crowd = G.kind; E.who = G.who; E.side = G.side; }
    if (o.place) E.place = o.place;
    EVENTS.push(E);
    if (EVENTS.length > 48) EVENTS.shift();
    return E;
  }
  function eventFor(cause, x, z, G, o) {
    if (o.event) return o.event;
    const fam = familyOf(cause);
    const acting = o.byPlayer && (fam === "car" || fam === "shooting");
    const president = acting && !!CBZ.presidency?.seat?.();
    let best = null, bd = 1e18;
    for (let i = EVENTS.length - 1; i >= 0; i--) {
      const E = EVENTS[i];
      if (E.closed || CLOCK - E.t1 > EV_JOIN_T) continue;
      // a stampede joins whatever started it; others join their own kind
      if (fam !== "stampede" && E.family !== fam) continue;
      if (fam !== "stampede" && (E.byPlayer !== !!o.byPlayer || E.ordered !== !!o.ordered)) continue;
      if (acting && E.president !== president) continue;
      if (fam === "shooting" && !o.byPlayer && E.by !== (o.by || null)) continue;
      const d = (E.x - x) * (E.x - x) + (E.z - z) * (E.z - z);
      const R = E.family === "nuke" ? 1e8 : EV_JOIN_R * EV_JOIN_R;
      if (d < R && d < bd) { bd = d; best = E; }
    }
    return best || newEvent(cause, x, z, G, o);
  }

  // the toll that outlives the bodies
  function toll() {
    const g = G_();
    return g.crowdToll || (g.crowdToll = { dead: 0, hurt: 0, events: [] });
  }

  /* HE HAD A NAME. A man in the street is somebody of that town (city/residents.js), and is dead there too.
     (Under a nuclear bomb the homes are asked: the street's dead are among theirs.) */
  function nameOf(E, G, r) {
    const RS = CBZ.residents; if (!RS || E.names.length >= 40 || E.family === "nuke") return;
    const known = G.whoIs ? G.whoIs(r) : null; if (known) { const w = RS.parse(known); if (w) { E.names.push({ name: RS.who(w.h, w.i).name, rank: RS.met(known) ? 4 : 0 }); RS.gone(known); return; } }
    const L = CBZ.crowdGPU && CBZ.crowdGPU.lookOf ? CBZ.crowdGPU.lookOf(S.look[r]) : null, g = L ? (L.build === "f" ? "f" : "m") : null;
    try { const q = RS.passer(S.wx[r], S.wz[r], r + E.id * 7.3, g); if (q && q.name) { q.bury(); E.names.push({ name: q.name, rank: 0 }); } } catch (e) {}
  }

  // ---------------------------------------------------------------- one casualty
  let deadN = 0;
  const _gore = { n: 0, t: -1 };
  function casualty(r, to, cause, o) {
    const lf = S.life[r];
    if (lf === FREE || lf === DEAD || (to === HURT && lf === HURT)) return false;
    const G = GROUPS[S.grp[r]];
    if (!G || G.fate && !G.fate(r, to, cause, o)) return false;
    mw(G); toWorld(G, r);
    // A CHILD IS NOT A TARGET (systems/childsafe.js): the blast, the round, the
    // car never land; the child runs from wherever it came from
    if (S.prot[r]) {
      if (lf === ALIVE) {
        S.panicT[r] = Math.max(S.panicT[r], 10);
        S.fleeX[r] = o.fromX != null ? o.fromX : S.wx[r]; S.fleeZ[r] = o.fromZ != null ? o.fromZ : S.wz[r];
        activate(r);
      }
      return false;
    }
    const E = eventFor(cause, o.x != null ? o.x : S.wx[r], o.z != null ? o.z : S.wz[r], G, o);
    E.t1 = CLOCK; if (o.car && !E.car) E.car = o.car;
    E.causes[cause] = (E.causes[cause] | 0) + 1;
    E.groups[G.ix] = (E.groups[G.ix] | 0) + 1;
    if (!E.place && G.place && E.family !== "nuke") { E.place = G.place; E.crowd = G.kind; E.who = G.who; E.side = G.side; }
    const a = S.aff[r];
    const T = toll();
    if (to === DEAD) {
      if (lf === HURT) { G.hurt--; T.hurt--; if (S.evt[r] === E.id) E.hurt--; }
      E.dead++; E.byAff[a] = (E.byAff[a] | 0) + 1;
      G.dead++; deadN++; T.dead++;
      if (G.name === "street") E.street++;
      nameOf(E, G, r);
      const flat = lf === HURT && S.clip[r] === CLIP.crawl || S.kd[r] === 1, seat = S.clip[r] === CLIP.sit || S.clip[r] === CLIP.sitCheer;
      S.life[r] = DEAD; S.deadT[r] = CLOCK; S.panicT[r] = 0; S.kd[r] = 0;
      if (seat) S.y[r] -= 0.4;                                  // (shot in his seat he goes down where he sat, onto the tread)
      if (flat) { if (S.clip[r] === CLIP.crawl) { S.clip[r] = CLIP.fallFace != null ? CLIP.fallFace : CLIP.down; S.actT[r] = CLOCK - 9; S.pnow[r] = 2; } S.vx[r] = S.vz[r] = 0; }
      else fallDown(r, G, o, E.id);
    } else {
      E.hurt++; G.hurt++; T.hurt++;
      S.life[r] = HURT; S.hurtT[r] = 6 + h01(r, E.id, 3) * 14; S.evt[r] = E.id;
      if (o.fromX != null) { S.fleeX[r] = o.fromX; S.fleeZ[r] = o.fromZ; }
      // he goes down first, and lies there a moment, or gets no further than his knees; then he crawls off or limps (tickActive)
      if (S.kd[r] !== 1) fallDown(r, G, o, E.id, o.thrown ? null : h01(r, E.id, 5) < 0.3 ? "kneel" : null);
      S.kd[r] = 1; S.nextT[r] = Math.max(S.actT[r], CLOCK) + 1.6 + h01(r, E.id, 6) * 3.4;
      activate(r);
    }
    S.own[r] = 0;                     // the hurt and the dead are this file's
    G.dirty = true; hashAge = 1e9;
    if (S.slideT[r] > 0) activate(r);
    // a body down near the lens drains from where it lies: a wound at the
    // body's middle on the floor (this store draws no rig to put it on), that
    // pours into a pool there over the next half minute (systems/gore.js)
    if (to === DEAD && CBZ.goreBleedAt && _gore.n < 40) {
      const cam = CBZ.camera && CBZ.camera.position;
      if (cam && Math.hypot(S.wx[r] - cam.x, S.wz[r] - cam.z) < 60) {
        _gore.n++;
        try { CBZ.goreBleedAt(S.wx[r], (S.wy[r] || 0) + 0.12, S.wz[r], { lps: 0.006 + h01(r, 3, 9) * 0.006, tau: 30 }); } catch (e) {}
      }
    }
    if (G.onLife) { try { G.onLife(r, to, cause, o); } catch (e) {} }
    return true;
  }

  /* THEY FALL. fallDown(r, G, o, seed, how): what he plays from now on, from the way he stands and the way it came: struck
     from before he goes over backward, from behind on his face; `o.thrown` (m/s) he leaves the ground and goes that way,
     whoever runs falls on along his run. `o.delay` s: when the blast gets to him. He turns a little to it, never half round:
     nobody is seen to spin on the spot. */
  const PERIOD = Object.create(null);
  function periodOf(ix) { if (PERIOD[ix]) return PERIOD[ix]; const C = CBZ.crowdGPU, c = C && C.clip ? C.clip(ix) : null; return PERIOD[ix] = (c && c.period) || 1; }
  function playOnce(r, id, at) {
    const ix = CLIP[id]; if (ix == null) { S.clip[r] = CLIP.down; S.pnow[r] = 0; S.phase[r] = 0; S.rate[r] = 0; return 0; }
    S.clip[r] = ix; S.pnow[r] = 2; S.actT[r] = at; const T = periodOf(ix); S.rate[r] = 1 / T; return T;
  }
  function fallDown(r, G, o, seed, how) {
    const at = CLOCK + (o.delay || 0), sp = Math.hypot(S.vx[r], S.vz[r]), thrown = o.thrown > 1.5 ? o.thrown : 0; let back = h01(r, seed, 21) < 0.5, vx = S.vx[r], vz = S.vz[r];
    if (S.posT[r] > 0 && sp > 0) { const a = Math.min(0.6, Math.max(0, CLOCK - S.posT[r])); rowMove(G, r, S.vx[r] * a, S.vz[r] * a); }
    if (o.fromX != null) {
      const dx = S.wx[r] - o.fromX, dz = S.wz[r] - o.fromZ, d = Math.hypot(dx, dz) || 1, l = dirLocal(G, dx / d, dz / d, _fd2), away = Math.atan2(l[0], l[1]);
      const off = Math.atan2(Math.sin(away - S.yaw[r]), Math.cos(away - S.yaw[r])); back = Math.abs(off) > Math.PI / 2;      // (he looks toward it: over backward)
      // (a bullet does not throw anybody: his legs go from under him, and which way he goes over is his own affair)
      const slack = !thrown && sp < 1 && h01(r, seed, 26) < 0.55; if (slack) back = h01(r, seed, 21) < 0.5;
      if (!thrown && sp > 2) back = false;
      const want = back ? off - Math.sign(off) * Math.PI : off; S.yaw[r] += slack ? (h01(r, seed, 22) - 0.5) * 2.4 : Math.max(-0.8, Math.min(0.8, want)) * (thrown ? 1 : 0.6) + (h01(r, seed, 22) - 0.5) * 0.7;
      if (thrown) { vx = l[0] * thrown; vz = l[1] * thrown; }
    }
    const id = how || (thrown ? (back ? "thrownBack" : "thrownFace") : back ? "fallBack" : "fallFace"), T = playOnce(r, id, at);
    S.posT[r] = CLOCK; S.turn[r] = 0;
    // (each at his own height and pace: how long he is in the air, how far he goes)
    if (thrown) { const q = 0.72 + 0.7 * h01(r, seed, 25); S.rate[r] *= q; S.vx[r] = vx; S.vz[r] = vz; S.slideT[r] = at + T * 0.6 / q; }
    else S.rate[r] *= 0.72 + 0.6 * h01(r, seed, 27);
    if (thrown) { /* (his flight is set) */ }
    else if (sp > 1.5) { S.vx[r] = vx * 0.45; S.vz[r] = vz * 0.45; S.slideT[r] = at + T * 0.6; }      // (as a man falls who was running)
    else { S.vx[r] = S.vz[r] = 0; S.slideT[r] = 0; }
  }
  const _fd2 = [0, 0];
  /* KNOCKED DOWN: alive and whole, off his feet: a blast that was near enough, somebody who ran into him, a shot over his head
     and he throws himself down. `lie` s he stays there, then he gets up, and then he does what he was about to do (run, mostly).
     While it lasts (S.kd) his owner leaves him alone; an owner who does not know of it does not say `knock` and has nobody
     knocked down. */
  function knock(r, o) {
    o = o || {}; if (r < 0 || S.life[r] !== ALIVE || S.kd[r] || S.hide[r]) return false; const G = GROUPS[S.grp[r]]; if (!G || !G.knock || CLIP.riseFace == null) return false;
    mw(G); toWorld(G, r); const seed = SEQ++;
    fallDown(r, G, o, seed, o.dive ? "hit" : null);
    S.kd[r] = 1; S.nextT[r] = Math.max(CLOCK, S.actT[r]) + periodOf(S.clip[r]) + (o.lie != null ? o.lie : 0.6 + h01(r, seed, 23) * 2.6);
    activate(r); G.dirty = true; return true;
  }
  // on with it: up from where he lies. How long that takes
  function rise(r) { const c = S.clip[r], back = c === CLIP.fallBack || c === CLIP.thrownBack; S.vx[r] = S.vz[r] = 0; S.slideT[r] = 0; return playOnce(r, back ? "riseBack" : "riseFace", CLOCK); }

  // ---------------------------------------------------------------- panic
  // Membership belongs to the slot until tickActive compacts the list.
  // Freeing or killing a person can be followed by a new occupant before
  // the next 10 Hz tick. Reuse that entry or a single row can run many
  // times, aging its panic repeatedly and overflowing this fixed buffer.
  const act = new Int32Array(CAP), inAct = new Uint8Array(CAP);
  let nAct = 0;
  function activate(r) { if (!inAct[r]) { inAct[r] = 1; act[nAct++] = r; } }
  // TIER-3 BANNERLORD / TOTAL WAR OFF-THREAD WEB WORKER PANIC FLOW-FIELD:
  // When a mortar/RPG/gunfight hits a crowd, an inline Blob Web Worker computes
  // a 48x48 obstacle-aware 2D escape flow-field around nearby building shells
  // off the main thread and transfers the Float32Array back zero-copy.
  const FLOW_N = 48, FLOW_CELL = 5.0; // 240 m x 240 m field around blast
  let _flowWorker = null, _flowWorkerFailed = false, _flowRest = 0;
  let _flowVec = null, _flowX0 = 0, _flowZ0 = 0, _flowExp = 0, _flowSeq = 0;
  function ensureFlowWorker() {
    if (_flowWorker || _flowWorkerFailed || typeof Worker !== "function" || typeof Blob !== "function" || typeof URL === "undefined") return _flowWorker;
    try {
      const code = [
        "self.onmessage = function (e) {",
        "  var d = e.data, N = d.n, C = d.cell, x0 = d.x0, z0 = d.z0, fx = d.fx, fz = d.fz, b = d.blds, nb = b ? b.length : 0;",
        "  var out = new Float32Array(N * N * 2);",
        "  for (var iz = 0; iz < N; iz++) {",
        "    var wz = z0 + (iz + 0.5) * C;",
        "    for (var ix = 0; ix < N; ix++) {",
        "      var wx = x0 + (ix + 0.5) * C;",
        "      var vx = wx - fx, vz = wz - fz;",
        "      var l = Math.hypot(vx, vz) || 1; vx /= l; vz /= l;",
        "      for (var k = 0; k < nb; k += 4) {",
        "        var bx = b[k], bz = b[k + 1], hw = b[k + 2] + 2.8, hd = b[k + 3] + 2.8;",
        "        var dx = wx - bx, dz = wz - bz;",
        "        var ax = Math.abs(dx), az = Math.abs(dz);",
        "        if (ax < hw + 4.5 && az < hd + 4.5) {",
        "          var px = hw + 4.5 - ax, pz = hd + 4.5 - az;",
        "          var nx = 0, nz = 0, push = 0;",
        "          if (px < pz) { nx = dx >= 0 ? 1 : -1; push = px / 4.5; }",
        "          else { nz = dz >= 0 ? 1 : -1; push = pz / 4.5; }",
        "          if (push > 1.8) push = 1.8;",
        "          var tx = -nz, tz = nx;",
        "          if (tx * vx + tz * vz < 0) { tx = -tx; tz = -tz; }",
        "          vx += nx * push * 1.45 + tx * push * 0.9;",
        "          vz += nz * push * 1.45 + tz * push * 0.9;",
        "        }",
        "      }",
        "      var m = Math.hypot(vx, vz) || 1;",
        "      var o = (iz * N + ix) * 2;",
        "      out[o] = vx / m; out[o + 1] = vz / m;",
        "    }",
        "  }",
        "  self.postMessage({ seq: d.seq, x0: x0, z0: z0, vec: out }, [out.buffer]);",
        "};"
      ].join("\n");
      const url = URL.createObjectURL(new Blob([code], { type: "application/javascript" }));
      _flowWorker = new Worker(url);
      _flowWorker.onmessage = function (ev) {
        const m = ev && ev.data;
        clearTimeout(_flowRest);
        _flowRest = setTimeout(function () { if (_flowWorker) { _flowWorker.terminate(); _flowWorker = null; } }, 15000);
        if (!m || m.seq !== _flowSeq || !m.vec) return;
        _flowVec = m.vec; _flowX0 = m.x0; _flowZ0 = m.z0;
      };
      _flowWorker.onerror = function () { _flowWorkerFailed = true; _flowWorker = null; };
      URL.revokeObjectURL(url);
    } catch (e) { _flowWorkerFailed = true; _flowWorker = null; }
    return _flowWorker;
  }
  function dispatchFlowField(fx, fz, secs) {
    const w = ensureFlowWorker();
    if (!w) return;
    const half = FLOW_N * FLOW_CELL * 0.5;
    const x0 = fx - half, z0 = fz - half;
    const shells = CBZ.city && CBZ.city.arena && CBZ.city.arena.root && CBZ.city.arena.root.userData && CBZ.city.arena.root.userData.shells;
    const tmp = [];
    if (shells) {
      for (let i = 0; i < shells.length; i++) {
        const b = shells[i];
        if (!b || b.demolished || b.collapsed) continue;
        if (Math.abs(b.ox - fx) > half + b.w * 0.5 + 8 || Math.abs(b.oz - fz) > half + b.d * 0.5 + 8) continue;
        tmp.push(b.ox, b.oz, b.w * 0.5, b.d * 0.5);
        if (tmp.length >= 256) break;
      }
    }
    const blds = new Float32Array(tmp);
    const seq = ++_flowSeq;
    _flowExp = CLOCK + Math.max(8, secs || 10);
    clearTimeout(_flowRest);
    w.postMessage({ seq: seq, n: FLOW_N, cell: FLOW_CELL, x0: x0, z0: z0, fx: fx, fz: fz, blds: blds }, [blds.buffer]);
  }
  const _flOut = [0, 0];
  function sampleFlow(wx, wz) {
    if (!_flowVec || CLOCK > _flowExp) return null;
    const ix = Math.floor((wx - _flowX0) / FLOW_CELL);
    const iz = Math.floor((wz - _flowZ0) / FLOW_CELL);
    if (ix < 0 || ix >= FLOW_N || iz < 0 || iz >= FLOW_N) return null;
    const o = (iz * FLOW_N + ix) * 2;
    _flOut[0] = _flowVec[o]; _flOut[1] = _flowVec[o + 1];
    return _flOut;
  }

  function panic(x, z, R, o) {
    o = o || {};
    let n = 0;
    const R2 = R * R;
    for (let gi = 0; gi < GROUPS.length; gi++) {
      const G = GROUPS[gi];
      if (!G || !G.lifeOn || !modeOk(G)) continue;
      if (o.only && G !== o.only) continue;      // one crowd only (a gunshot on a street does not end a rally)
      mw(G);
      let hitG = false;
      const L = G.rows;
      for (let k = 0; k < L.length; k++) {
        const r = L[k];
        if (S.life[r] !== ALIVE || S.hide[r]) continue;
        toWorld(G, r);
        const dx = S.wx[r] - x, dz = S.wz[r] - z;
        if (dx * dx + dz * dz > R2) continue;
        /* IT TAKES HIM A MOMENT. Everybody started on the same frame, a crowd of one mind. The sound gets to him, then he has to
           understand it: a third of a second for whoever stands next to it, one or two for most, some look round for four. */
        if (!(S.panicT[r] > 0)) { const d = Math.hypot(dx, dz), u = h01(r, SEQ, 15); S.reactT[r] = CLOCK + d / 340 + (o.quick ? 0.1 : 0.22) + (0.25 + Math.min(1, d / 45) * 1.5) * u + (u > 0.9 ? 1.6 * h01(r, SEQ, 16) : 0); }
        S.panicT[r] = Math.max(S.panicT[r], (o.secs || 9) + h01(r, SEQ, 11) * 6);
        S.fleeX[r] = x; S.fleeZ[r] = z;
        activate(r);                  // an owner runs its own; the clock and the crush are counted here
        hitG = true; n++;
      }
      if (hitG && G.onPanic) { try { G.onPanic(x, z, R); } catch (e) {} }
    }
    if (n >= 16 && !(CBZ.impact && CBZ.impact.later && CBZ.impact.later("crowd.flow", function () { dispatchFlowField(x, z, o.secs || 10); }))) dispatchFlowField(x, z, o.secs || 10);
    return n;
  }

  // ---------------------------------------------------------------- THE HAND-OVER: a struck row becomes a real body
  /* comeBack(r, done): the row's own body goes back to the crowd in plain view. The crowd's form of him comes in over it first,
     and done() takes the body away when that is through. */
  function comeBack(r, done, ped) {
    S.hide[r] = 0; S.soft[r] = CLOCK + 0.5; const C = CBZ.crowdGPU; if (!C || !C.linger) { done(); return; }
    const q = ped ? { r: r, ped: ped } : null; if (q) leaving.push(q);
    C.linger(function () { const i = q ? leaving.indexOf(q) : -1; if (i >= 0) leaving.splice(i, 1); done(); });
  }
  /* ONE MAN, ONE PLACE: until his body is taken away it stands where the crowd's form of him is drawn. Left to its own brain
     it finished its old errand while he walked on, and he came apart in two. */
  const leaving = [];
  if (CBZ.onAlways) CBZ.onAlways(94.9, function () {
    const C = CBZ.crowdGPU, now = C && C.time ? C.time() : CLOCK;
    for (let i = 0; i < leaving.length; i++) {
      const r = leaving[i].r, ped = leaving[i].ped, G = GROUPS[S.grp[r]];
      if (!G || S.life[r] !== ALIVE || S.hide[r] || ped.dead || ped.ko > 0 || !ped.group) { leaving.splice(i--, 1); continue; }
      mw(G); toWorld(G, r);
      const age = S.posT[r] > 0 ? Math.min(0.6, Math.max(0, now - S.posT[r])) : 0, dx = S.wx[r] - ped.pos.x + S.vx[r] * age, dz = S.wz[r] - ped.pos.z + S.vz[r] * age;
      if (Math.abs(dx) + Math.abs(dz) > 3) continue;
      ped.pos.x += dx; ped.pos.z += dz;
      if (ped.group.position !== ped.pos) { ped.group.position.x = ped.pos.x; ped.group.position.z = ped.pos.z; }
      if (!G.m) ped.group.rotation.y = S.yaw[r] + S.turn[r] * Math.min(0.15, age);
    }
  });
  /* realize(r, why) -> ped | null. The owner's promote(r) builds the full rig
     for this person NOW (mob.js frees a slot from the farthest non-front rig
     when its budget is full), so the hit that follows lands on a body that
     can carry it. Null when the group cannot promote (a grandstand, the
     warlord's men) or the row is the store's (the hurt crawling away): those
     resolve here as before. */
  function realize(r, why) {
    if (r < 0 || r >= CAP) return null;
    const lf = S.life[r];
    if (lf !== ALIVE && lf !== HURT) return null;
    const G = GROUPS[S.grp[r]];
    if (!G || !G.promote || !modeOk(G)) return null;
    let ped = null;
    try { ped = G.promote(r, why || "hit"); } catch (e) { ped = null; }
    if (!ped || ped.dead || !ped.pos) return null;
    hashAge = 1e9;                    // hidden now: the hash forgets it
    // the rig's matrices are true this instant (the wound reads the body's parts)
    if (ped.group && ped.group.updateMatrixWorld) { try { ped.group.updateMatrixWorld(true); } catch (e) {} }
    return ped;
  }
  // within this of the lens a blast or a car makes the struck real (the gore
  // and wound band); farther the rows resolve here. Per call, nearest first.
  const REAL_R = 45;
  const REAL_MAX = ({ desktop: 18, tablet: 12, phone: 2 })[DEVICE] || 18;
  function camNear(r, R) {
    const c = CBZ.camera && CBZ.camera.position;
    if (!c) return -1;
    const d = Math.hypot(S.wx[r] - c.x, S.wz[r] - c.z);
    return d <= R ? d : -1;
  }
  /* A ROUND ON A REAL BODY: the same answer a street round gives any ped
     (peds.js hurtActor): the entry hole on the part it hit (wounds.js), the
     bleed and the verdict (vitals.js: dead on the head or the heart, down
     when the hp ran out), the flinch or the spin on the rig (verbs.shot). */
  const _rp = { x: 0, y: 0, z: 0 };
  function roundOnPed(ped, o) {
    if (!ped || ped.dead) return 0;
    const cal = o.cal || 1;
    const fx = o.fromX != null ? o.fromX : ped.pos.x - 1, fz = o.fromZ != null ? o.fromZ : ped.pos.z;
    const py = ped.pos.y || 0;
    if (o.point) { _rp.x = o.point.x; _rp.y = o.point.y; _rp.z = o.point.z; }
    else { _rp.x = ped.pos.x; _rp.y = py + (o.head ? 1.62 : 1.0 + h01(SEQ, 3, 12) * 0.5); _rp.z = ped.pos.z; }
    const att = o.attacker || (o.byPlayer ? CBZ.city?.playerActor || CBZ.player : null);
    // The kill hook runs synchronously inside wound. Tag only this round,
    // never subsequent independent fire by the same officer.
    if (o.ordered) ped._lineOrder = o.by;
    if (CBZ.bodyWound) { try { CBZ.bodyWound(ped, _rp, { head: !!o.head, cal: cal, dir: o.dir || null, fromX: fx, fromZ: fz }); } catch (e) {} }
    const dmg = o.dmg != null ? o.dmg : (o.head ? 160 : 30 + 18 * cal);
    const lethal = (ped.hp || 0) - dmg <= 0;
    const V = CBZ.vitals;
    let out = null;
    if (V && V.wound) {
      ped.hp = Math.max(1, (ped.hp || 0) - dmg);
      try { const res = V.wound(ped, { kind: "bullet", zone: o.head ? "head" : "", head: !!o.head, point: _rp, by: att, critical: lethal, cal: cal, fromX: fx, fromZ: fz }); out = res && res.outcome; } catch (e) {}
    } else {
      ped.hp = (ped.hp || 0) - dmg;
      if (ped.hp <= 0 && CBZ.cityKillPed) { try { CBZ.cityKillPed(ped, { fromX: fx, fromZ: fz, attacker: att, byPlayer: !!o.byPlayer, force: 5, fling: 4 }, o.cause === "gunfire" ? "shot" : (o.cause || "shot")); } catch (e) {} }
    }
    if (o.ordered) ped._lineOrder = null;
    if (!ped.dead && out !== "down" && out !== "dead") {
      // alive: the round lands on his rig (the spin, the stagger)
      let took = false;
      if (CBZ.cityStreetShot) { try { took = !!CBZ.cityStreetShot(ped, fx, fz, _rp, cal); } catch (e) {} }
      if (!took && CBZ.body && CBZ.body.hit) { try { CBZ.body.hit(ped, { fromX: fx, fromZ: fz, force: 3 }); } catch (e) {} }
    }
    return ped.dead ? DEAD : HURT;
  }
  // a blast or a car on a real body: the kill funnel (the ragdoll throws it)
  // or the knock off its feet with the shrapnel in it
  function forceOnPed(ped, to, x, z, o, force, cause) {
    if (!ped || ped.dead) return 0;
    if (to === DEAD) {
      if (CBZ.cityKillPed) { try { CBZ.cityKillPed(ped, { fromX: x, fromZ: z, force: force, fling: force * 0.66, byPlayer: !!o.byPlayer, ran: cause === "car crash" }, cause); } catch (e) {} }
      if (!ped.dead) { ped.hp = 0; ped.dead = true; }
      return DEAD;
    }
    if (cause !== "car crash" && CBZ.bodyWound) {
      _rp.x = ped.pos.x; _rp.y = (ped.pos.y || 0) + 0.7 + h01(SEQ, 5, 13) * 0.8; _rp.z = ped.pos.z;
      try { CBZ.bodyWound(ped, _rp, { cal: 0.8, fromX: x, fromZ: z }); } catch (e) {}
    }
    ped.hp = Math.max(1, (ped.hp || 0) - 40);
    if (CBZ.vitals && CBZ.vitals.wound && cause !== "car crash") { try { CBZ.vitals.wound(ped, { kind: "blast", zone: "", point: _rp, critical: true, cal: 1, fromX: x, fromZ: z }); } catch (e) {} }
    if (!ped.dead && CBZ.body && CBZ.body.hit) { try { CBZ.body.hit(ped, { fromX: x, fromZ: z, force: Math.max(3, force * 0.6) }); } catch (e) {} }
    return ped.dead ? DEAD : HURT;
  }

  // ---------------------------------------------------------------- the damage path
  function liveRows(fn) {
    for (let gi = 0; gi < GROUPS.length; gi++) {
      const G = GROUPS[gi];
      if (!G || !G.lifeOn || !modeOk(G)) continue;
      mw(G);
      const L = G.rows;
      for (let k = L.length - 1; k >= 0; k--) {
        const r = L[k], lf = S.life[r];
        if ((lf !== ALIVE && lf !== HURT) || S.hide[r]) continue;
        toWorld(G, r);
        fn(r, G);
      }
    }
  }
  // the near ones get the real gore (a few per event; explosions visible from
  // long-range sniper/mortar vantages up to 140 m still throw visible gore)
  function goreAt(r, boom) {
    if (!CBZ.gore || _gore.n > 8) return;
    const cam = CBZ.camera && CBZ.camera.position;
    const maxR = boom ? 140 : 45;
    if (!cam || Math.hypot(S.wx[r] - cam.x, S.wz[r] - cam.z) > maxR) return;
    _gore.n++;
    try { CBZ.gore(S.wx[r], S.wy[r] + 1, S.wz[r], { explosion: !!boom, amount: boom ? 1 : 0.8 }); } catch (e) {}
  }

  /* blast(x, z, R, power, o): the lethal core is 0.55 R (crashfx's own rule,
     the owner's "realistic lethality"); past it the dead thin out to the rim
     and the hurt carry on to 1.8 R. Everyone alive out to 5 R (30..260 m)
     runs. o: cause, byPlayer, by, place. */
  function lethalR(R, charge) { return 1.1 + 2.1 * Math.cbrt(charge > 0 ? charge : Math.pow(R / 9.5, 3)); }
  function blast(x, z, R, power, o) {
    o = o || {};
    if (!(R > 0) || live <= 0) return { dead: 0, hurt: 0 };
    const cause = o.cause || "explosion";
    if (/nuclear/.test(cause) && !o.force) return { dead: 0, hurt: 0 };   // nuke() owns the bomb
    /* HOW FAR IT KILLS IN A CROWD. It was 0.55 R and hurt to 1.8 R whatever stood in between: one 227 kg bomb laid down everybody
       for eighty metres in one picture, a carpet from kerb to kerb. A blast kills by its pressure as the cube root of its
       charge (o.charge kg, or what a fireball of R comes from), and its splinters stop in the first who stand in their way:
       LR, dead or dying (a grenade 2.4 m, a mortar round 3.5, a 227 kg bomb 11); to twice that dead and hurt, thinning out; to 3.4 LR
       thrown down, and up again. Everybody else runs. */
    const LR = lethalR(R, o.charge), HR = LR * 2.1, KR = LR * 3.4, HR2 = KR * KR, salt = SEQ++;
    const evAt = { byPlayer: !!o.byPlayer, by: o.by || null, place: o.place || null, fromX: x, fromZ: z, x: x, z: z, delay: 0, thrown: 0 };
    const ev = function (d) { evAt.delay = d / 420; evAt.thrown = d < HR ? (o.thrown || Math.min(11, 4 + LR * 0.55)) * (1 - 0.75 * d / HR) * (0.25 + 1.05 * h01(salt, (d * 977) | 0, 3)) : 0; return evAt; };
    let dead = 0, hurt = 0;
    const real = [];                  // [row, to, camDist] — the struck near the lens become real
    // Long-range player ordnance (RPG/mortar/airstrike into a distant crowd)
    // realizes real flying ragdolls out to 160 m, not just 45 m.
    const realR = o.byPlayer ? (DEVICE === "phone" ? 70 : Math.max(REAL_R, 160)) : REAL_R;
    liveRows(function (r, G) {
      const dx = S.wx[r] - x, dz = S.wz[r] - z, d2 = dx * dx + dz * dz;
      if (d2 > HR2) return;
      const d = Math.sqrt(d2), u = h01(r, salt, 1);
      let to = 0;
      if (d < LR) to = u < 0.95 - 0.3 * d / LR ? DEAD : HURT;
      else if (d < HR) { const k = 1 - (d - LR) / (HR - LR); to = u < 0.5 * k * k ? DEAD : u < 0.12 + 0.68 * k ? HURT : 0; if (S.life[r] === HURT && to) to = DEAD; }
      if (!to) { if (u < 0.95 - 0.6 * d / KR) knock(r, { fromX: x, fromZ: z, delay: d / 400, thrown: d < HR ? 2.5 : 0, lie: 0.8 + u * 4 }); return; }
      if (G.promote) { const cd = camNear(r, realR); if (cd >= 0) { real.push([r, to, cd]); return; } }
      if (casualty(r, to, cause, ev(d))) { if (to === DEAD) { dead++; if (d < LR) goreAt(r, true); } else hurt++; }
    });
    // the nearest of the struck become real bodies this instant and take it
    // there (the ragdoll throws them); past the per-call cap, the store's way
    if (real.length) {
      real.sort(function (a, b) { return a[2] - b[2]; });
      const B = DEVICE === "phone" && CBZ.impact && CBZ.impact.later ? CBZ.impact : null;
      const syncLim = B ? 0 : REAL_MAX;
      for (let k = 0; k < real.length; k++) {
        const r = real[k][0], to = real[k][1];
        if (k < syncLim) {
          const ped = realize(r, "blast");
          if (ped) {
            const d = Math.max(0.5, Math.hypot(ped.pos.x - x, ped.pos.z - z));
            const got = forceOnPed(ped, to, x, z, o, 9 * Math.max(0.3, 1 - d / Math.max(1, HR)) * Math.min(2, power || 1) + 2, cause);
            if (got === DEAD) dead++; else hurt++;
          } else if (casualty(r, to, cause, ev(Math.hypot(S.wx[r] - x, S.wz[r] - z)))) { if (to === DEAD) { dead++; goreAt(r, true); } else hurt++; }
        } else if (k < REAL_MAX && B) {
          B.later("crowd.real", (function (row, targetTo) {
            return function () {
              const lf = S.life[row];
              if (lf !== ALIVE && lf !== HURT) return;
              // (a body in his clothes was 55 to 130 ms where nobody had worn such before, looks/tour/sh: the shape of them
              // is put on in the frames after, a piece at a time, and then it takes him)
              const cut = []; CBZ.lookShapeLater = cut; let ped = null; try { ped = realize(row, "blast"); } finally { CBZ.lookShapeLater = null; }
              if (ped) {
                const hit = function () {
                  if (ped.dead) return; const d = Math.max(0.5, Math.hypot(ped.pos.x - x, ped.pos.z - z));
                  forceOnPed(ped, targetTo, x, z, o, 9 * Math.max(0.3, 1 - d / Math.max(1, HR)) * Math.min(2, power || 1) + 2, cause);
                }, ch = ped.char, on = function () {
                  try { while (cut.length) { if (ped.dead || ped.char !== ch) { cut.length = 0; break; } if (!cut[0].next().done) break; cut.shift(); } } catch (e) { cut.length = 0; }
                  if (cut.length) { if (B.later("crowd.dress", on)) return; for (const it of cut) while (!it.next().done); }
                  hit();
                };
                if (cut.length && B.later("crowd.dress", on)) return;
                on();
              } else {
                casualty(row, targetTo, cause, ev(Math.hypot(S.wx[row] - x, S.wz[row] - z)));
              }
            };
          })(r, to));
          if (to === DEAD) dead++; else hurt++;
        } else if (casualty(r, to, cause, ev(Math.hypot(S.wx[r] - x, S.wz[r] - z)))) { if (to === DEAD) { dead++; goreAt(r, true); } else hurt++; }
      }
    }
    if (CBZ.blastScorch) { try { CBZ.blastScorch(x, (o.y != null ? o.y : 0.02), z, Math.max(1.8, Math.min(9.0, R * 0.42))); } catch (e) {} }
    panic(x, z, Math.min(260, Math.max(38, LR * 14)), { secs: 12, quick: true });
    return { dead: dead, hurt: hurt };
  }
  const _dl = [0, 0];
  // a propagating blast band (impactbus waves): r0..r1 at kill chance pk
  function ring(x, z, r0, r1, pk, o) {
    o = o || {};
    if (live <= 0 || !(r1 > r0)) return { dead: 0, hurt: 0 };
    const cause = o.cause || "explosion", salt = (o.salt | 0) || SEQ++;
    const ev = { byPlayer: !!o.byPlayer, by: o.by || null, fromX: x, fromZ: z, x: x, z: z };
    let dead = 0, hurt = 0;
    liveRows(function (r) {
      const d = Math.hypot(S.wx[r] - x, S.wz[r] - z);
      if (d < r0 || d >= r1) return;
      const u = h01(r, salt, 2);
      const to = u < pk * pk * 0.6 ? DEAD : u < pk * 0.5 ? HURT : 0; ev.delay = (d - r0) / 340;
      if (!to && u < pk * 1.6) knock(r, { fromX: x, fromZ: z, delay: ev.delay });
      if (to && casualty(r, to, cause, ev)) { if (to === DEAD) dead++; else hurt++; }
    });
    if (r1 > 20) panic(x, z, Math.min(400, r1 * 1.8), { secs: 12 });
    return { dead: dead, hurt: hurt };
  }

  /* THE NUKE. Everyone inside the 5 psi ring dies at once; out to 1 psi the
     measured Hiroshima curve (city/nukefx.js nukeLethalAt) decides, and most
     of the rest are hurt. Counted BY RING. Where the bomb fell on a city with
     people in it, the figure is everybody who lives there, not just the
     crowds drawn. */
  const RING_NAMES = ["fireball", "psi20", "psi10", "psi5", "psi2", "psi1"];
  function rings(fireR) {
    if (CBZ.nukeRings) { try { const T = CBZ.nukeRings(fireR); if (T) return T; } catch (e) {} }
    const k = Math.max(0.05, fireR / 126);
    return { fireball: fireR, psi20: 504 * k, psi10: 756 * k, psi5: 1109 * k, psi2: 2016 * k, psi1: 3276 * k };
  }
  function lethal(d, fireR, T) {
    if (CBZ.nukeLethalAt) { try { const v = CBZ.nukeLethalAt(d, fireR); if (isFinite(v)) return Math.max(0, Math.min(1, v)); } catch (e) {} }
    if (d <= T.psi5) return 1;
    if (d <= T.psi2) return 0.5;
    if (d <= T.psi1) return 0.1;
    return 0;
  }
  function ringOf(d, T) { for (let i = 0; i < RING_NAMES.length; i++) if (d <= T[RING_NAMES[i]]) return i; return 6; }
  const _nukeQ = [];
  function runNukeSlice(J, limit, budgetMs) {
    const t0 = performance.now();
    const prevGore = _gore.n;
    _gore.n = 99;                             // no gore storm: the whole field goes at once
    let done = false;
    try {
      let left = limit;
      while (left > 0 && (!budgetMs || performance.now() - t0 < budgetMs)) {
        while (J.gi < GROUPS.length) {
          const G = GROUPS[J.gi];
          if (!G || !G.lifeOn || !modeOk(G)) { J.gi++; J.k = -1; continue; }
          if (J.k < 0) J.k = G.rows.length - 1;
          if (J.k < 0) { J.gi++; continue; }
          mw(G);
          break;
        }
        if (J.gi >= GROUPS.length) { done = true; break; }
        const G = GROUPS[J.gi];
        const r = G.rows[J.k--];
        if (J.k < 0) J.gi++;
        const lf = S.life[r];
        if ((lf !== ALIVE && lf !== HURT) || S.hide[r]) continue;
        toWorld(G, r);
        const d = Math.hypot(S.wx[r] - J.x, S.wz[r] - J.z);
        const ri = ringOf(d, J.T);
        if (ri >= 6) continue;
        const u = h01(r, J.salt, 4);
        let to = 0;
        if (ri <= 3) to = DEAD;
        else { const pk = lethal(d, J.fireR, J.T); to = u < pk ? DEAD : u < pk + (1 - pk) * (ri === 4 ? 0.8 : 0.45) ? HURT : 0; }
        if (S.life[r] === HURT && to) to = DEAD;
        if (to && casualty(r, to, "nuclear blast", J.ev)) {
          if (to === DEAD) { J.dead++; J.E.rings[ri]++; } else J.hurt++;
        }
        left--;
      }
    } finally {
      _gore.n = prevGore;
    }
    return done;
  }
  function drainNukes() {
    if (!_nukeQ.length) return;
    for (let qi = _nukeQ.length - 1; qi >= 0; qi--) {
      const J = _nukeQ[qi];
      if (runNukeSlice(J, J.perFrame, 2.0)) {
        if (!J.visualOnly) {
          panic(J.x, J.z, J.T.psi1 * 1.6, { secs: 20 });
          J.E._draining = Math.max(0, (J.E._draining || 0) - 1);
          J.E.t1 = CLOCK - 2;
        }
        _nukeQ.splice(qi, 1);
      }
    }
  }
  function nuke(x, z, o) {
    o = o || {};
    const fireR = o.fireR > 0 ? o.fireR : 126;
    const T = rings(fireR);
    const visualOnly = !!o.visualOnly;
    const E = newEvent("nuclear blast", x, z, null, { byPlayer: !!o.byPlayer, by: o.by || null });
    E.rings = [0, 0, 0, 0, 0, 0];
    if (visualOnly) {
      E.closed = true;
    } else if (CBZ.residents) {
      // the people who are no body and no row just now, by their homes (city/residents.js): some frames on, and then it is reported
      E.pending = true; CBZ.residents.fall(x, z, T.psi1, { fireR: fireR }, function (q) {
        E.pending = false; E.t1 = CLOCK - 2; if (!(q.population > 0)) return;
        E.est = q; E.city = q.town || null; if (!E.place) E.place = E.city;
      });
    }
    if (!E.place) E.place = o.place || null;
    const ev = { event: E, byPlayer: !!o.byPlayer, by: o.by || null, fromX: x, fromZ: z };
    const maxImm = o.maxImmediate != null ? Math.max(0, o.maxImmediate | 0) : 12;
    const J = {
      x: x, z: z, fireR: fireR, T: T, E: E, ev: ev, salt: SEQ++,
      visualOnly: visualOnly,
      perFrame: visualOnly ? 8 : 64,
      gi: 0, k: -1, dead: 0, hurt: 0,
    };
    const done = maxImm > 0 ? runNukeSlice(J, maxImm, 0) : false;
    if (done) {
      if (!visualOnly) {
        panic(x, z, T.psi1 * 1.6, { secs: 20 });
        E.t1 = CLOCK - 2;                          // report at once
      }
    } else {
      if (!visualOnly) E._draining = (E._draining || 0) + 1;
      _nukeQ.push(J);
    }
    return { dead: J.dead, hurt: J.hurt, rings: E.rings.slice(), event: E.id };
  }

  /* a round lands on a row: a head shot or a second hit kills; a body shot
     kills about half the time and drops the rest. o: head, cal, cause,
     byPlayer, by, fromX, fromZ */
  function shoot(r, o) {
    o = o || {};
    if (r < 0 || r >= CAP) return 0;
    const lf = S.life[r];
    if (lf !== ALIVE && lf !== HURT) return 0;
    // THE STRUCK PERSON BECOMES REAL, on this call: the round lands on the
    // rig's own body (the hole, the spin, the fall), never a number now and
    // a mark later. Only a row its group cannot promote is resolved below.
    const ped = o.noPromote ? null : realize(r, "shot");
    if (ped) {
      shotPed = ped;
      const got = roundOnPed(ped, o);
      if (CLOCK - lastShotPanic > 0.35 || Math.hypot(ped.pos.x - lspX, ped.pos.z - lspZ) > 20) {
        lastShotPanic = CLOCK; lspX = ped.pos.x; lspZ = ped.pos.z;
        panic(o.fromX != null ? o.fromX : ped.pos.x, o.fromZ != null ? o.fromZ : ped.pos.z, 45, { secs: 9 });
      }
      return got;
    }
    shotPed = null;
    const u = h01(r, SEQ++, 6), cal = o.cal || 1;
    const to = lf === HURT ? (u < 0.8 ? DEAD : 0) : (o.head ? (u < 0.95 ? DEAD : HURT) : (u < 0.42 + 0.12 * Math.min(2, cal) ? DEAD : HURT));
    if (!to) return 0;
    const G = GROUPS[S.grp[r]]; if (G) { mw(G); toWorld(G, r); }
    const cause = o.cause || (o.byPlayer ? "gunfire" : "gunfire");
    if (!casualty(r, to, cause, { byPlayer: !!o.byPlayer, by: o.by || null, ordered: !!o.ordered, fromX: o.fromX, fromZ: o.fromZ })) return 0;
    // the people round them run (a crowd under fire breaks)
    const px = S.wx[r], pz = S.wz[r];
    if (CLOCK - lastShotPanic > 0.35 || Math.hypot(px - lspX, pz - lspZ) > 20) {
      lastShotPanic = CLOCK; lspX = px; lspZ = pz;
      panic(o.fromX != null ? o.fromX : px, o.fromZ != null ? o.fromZ : pz, 45, { secs: 9 });
    }
    return to;
  }
  let lastShotPanic = -1e9, lspX = 0, lspZ = 0, shotPed = null;

  /* WHO BRAKES FOR THEM: every driver who means nobody any harm, whatever flags
     his car carries. (It was asked the other way round: only a car with the
     traffic's own `ai` flag and not dealt "reckless" braked. One commuter in
     eight is dealt that; a police car on a call, an escort and a car somebody
     is being driven in carry no `ai` at all; each of them went through a calm
     crowd at the President's gate from one end to the other. Page, storm5: 97
     dead.) Three do not: you at the wheel, somebody who is using the car as a
     weapon or is after somebody with it, and a car nobody steers any more. */
  function willBrake(c) {
    if (c.player && !(CBZ.cityPaxAboard && CBZ.cityPaxAboard(c))) return false;
    if (c._attackCar || c._driveby || c.roadRageTarget) return false;
    return !(c._runaway || c.wreckT > 0 || c._husk || (c._crash && c._crash.on) || (c.npcDriver && c.npcDriver.dead));
  }
  /* WHAT A BODY COSTS. A car that does go in is not a scythe: every one it
     takes down goes under it or over the bonnet, and the next ones stand
     behind him. A fifth of its speed each (a loaded truck less), and with five
     under it in a few seconds it hangs on them: it only crawls until those
     round it have run and the wheels have found the road again. */
  function slow(c, k) { c.v = (c.v || 0) * k; if (c.vx) c.vx *= k; if (c.vz) c.vz *= k; }
  function pay(c, n) {
    if (!c || !(n > 0)) return;
    const CS = CBZ.carStrike, big = Math.sqrt(1500 / Math.max(1500, CS && CS.carMass ? CS.carMass(c) || 1500 : 1500));
    slow(c, Math.pow(0.8, n * big));
    c._under = Math.max(0, (c._under || 0) - (CLOCK - (c._underT || 0)) * 0.6) + n * big; c._underT = CLOCK;
    if (c._under >= 5) c._hung = CLOCK + 3;
    hang(c);
  }
  function hang(c) { const v = Math.abs(c.v || 0); if (c._hung > CLOCK && v > 1.2) slow(c, 1.2 / v); }
  // whose car it was, for whoever asks afterwards
  function carWords(c) {
    return (c.model && c.model.name || "a car") + ", " + (c.player ? "yours" : c._attackCar ? "an attacker's" : c._driveby ? "a gang's" : c.roadRageTarget ? "after somebody" : willBrake(c) ? "somebody's" : "nobody at the wheel") +
      (c.npcDriver && c.npcDriver.name ? ", " + c.npcDriver.name : "") + ", " + Math.round(Math.abs(c.v || 0)) + " m/s";
  }

  // a car through them: o: speed (m/s), byPlayer, car (its footprint: the
  // hull it really has, heading and dims, not a circle round its centre)
  function runOver(x, z, r, speed, o) {
    o = o || {};
    if (o.car && o.car._hung) hang(o.car);
    if (live <= 0 || !(speed > 4)) return 0;
    // It brakes for the people IN ITS LANE, from
    // as far off as it needs to stop (7 m/s^2): this used to stop every such
    // car dead the moment it passed 6 m/s while a march stood anywhere on the
    // map, so with one rally up the whole city's traffic, police and errands
    // crawled at walking pace, restarting from nothing every half second.
    if (o.car && !o.byPlayer && willBrake(o.car)) {
      if (CBZ.road) return 0;                         // (city/roadsense.js holds every such car to the speed it can stop from)
      const F = footprint(o.car, _fpR);
      if (!(F.sp < 60)) return 0;                     // nothing driving goes this fast (a car flung by a blast)
      // ahead() counts from half a metre past its origin: start it a metre
      // behind the bumper so somebody right against the bumper is seen
      const look = Math.min(40, F.sp * F.sp / 14 + 3);
      const a = ahead(F.x + F.fx * (F.hl - 1), F.z + F.fz * (F.hl - 1), F.fx, F.fz, look + 1, F.hw + 0.6);
      if (a < Infinity) {
        const cap = Math.sqrt(2 * 7 * Math.max(0, a - 1 - 1.2));
        if (o.car.v > cap) o.car.v = cap;
        if (o.car.stopT != null && cap < 1) o.car.stopT = Math.max(o.car.stopT, 2.5);
      }
      return 0;
    }
    ensureHash();
    const fp = o.car && o.car.pos ? footprint(o.car, _fpR) : null;
    const q = ++qid, R = fp ? Math.hypot(fp.hl + 0.6, fp.hw + 0.3) + 0.2 : (r || 1.7), salt = SEQ++;
    let n = 0;
    const ev = { byPlayer: !!o.byPlayer, by: o.by || (o.car && !o.byPlayer && o.car.npcDriver) || null, car: o.car ? carWords(o.car) : null, fromX: x, fromZ: z, x: x, z: z };
    const c0x = Math.floor((x - R) / CELL), c1x = Math.floor((x + R) / CELL), c0z = Math.floor((z - R) / CELL), c1z = Math.floor((z + R) / CELL);
    for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
      let rr = head[cellKey(cx, cz)];
      while (rr >= 0) {
        const nx_ = nxt[rr];
        // A real actor can take this row between hash rebuilds. The actor
        // collision pass owns that hit from the moment the rig exists.
        if (stamp[rr] !== q && !S.hide[rr]) {
          stamp[rr] = q;
          const dx = S.wx[rr] - x, dz = S.wz[rr] - z;
          const inHull = fp ? inFoot(fp, dx, dz, 0.25, 0.6) : dx * dx + dz * dz < R * R;
          if (inHull && (S.life[rr] === ALIVE || S.life[rr] === HURT)) {
            const u = h01(rr, salt, 8);
            const to = speed >= 13 ? (u < 0.8 ? DEAD : HURT) : speed >= 8 ? (u < 0.3 ? DEAD : HURT) : HURT;
            // near the lens: a real body goes over the bonnet
            const G = GROUPS[S.grp[rr]], d = Math.hypot(dx, dz) || 1;
            const ped = G && G.promote && n < REAL_MAX && camNear(rr, REAL_R) >= 0 ? realize(rr, "car") : null;
            if (ped) {
              CBZ.mob?.carContact?.(ped, x, z, !!o.byPlayer);
              forceOnPed(ped, to, x, z, o, 4 + speed * 0.5, "car crash"); n++; rr = nx_; continue;
            }
            ev.thrown = Math.min(9, speed * 0.55); ev.fromX = x; ev.fromZ = z;
            if (casualty(rr, to, "car crash", ev)) { n++; if (to === DEAD) goreAt(rr, false); }
          }
        }
        rr = nx_;
      }
    }
    if (n) { panic(x, z, 25, { secs: 8 }); pay(o.car, n); }
    return n;
  }

  // ---------------------------------------------------------------- A CAR AMONG THEM
  /* Every car near the lens against the people round it, every frame (the
     hash is the 10 Hz one), by the car's own footprint (carstrike.js dims,
     its heading), never a circle round its centre. A crowd is PEOPLE, not a
     wall and not ghosts:
       IN ITS PATH  the lane ahead of the bumper, longer the faster it comes:
                    they step out of it, to the side they already stand on
                    (an owner with `dodge` walks its own people by S.dodgeT;
                    anyone else runs a few steps out of the lane)
       UNDER IT     a body the hull reaches: at a crawl he is pushed aside (he
                    steps; a car is 1.4 t); from a jog's pace up he is knocked
                    down and hurt (near the lens the full rig takes it:
                    realize, then vehicles.js creepInto/runOver strike that
                    body), the car pays the momentum, and the people round
                    him run (a small panic, not the whole crowd)
     Past 6 m/s vehicles.js runOver owns the hit (runOver above, the same
     footprint); the lane still clears. A parked car only pushes. */
  const DEF_DIMS = { width: 2, length: 4.4 };
  const _fp = { x: 0, z: 0, fx: 0, fz: 1, hw: 1, hl: 2.2, sp: 0, v: 0 }, _fpR = { x: 0, z: 0, fx: 0, fz: 1, hw: 1, hl: 2.2, sp: 0, v: 0 };
  function footprint(c, out) {
    const CS = CBZ.carStrike;
    const d = (CS && CS.dims ? CS.dims(c) : (c._visualDims || c.dims)) || DEF_DIMS;
    const v = +c.v || 0, h = c.heading || 0, sg = v < 0 ? -1 : 1;
    out.x = c.pos.x; out.z = c.pos.z; out.v = v; out.sp = Math.abs(v);
    out.fx = Math.sin(h) * sg; out.fz = Math.cos(h) * sg;            // the way it is going
    out.hw = Math.max(0.5, (+d.width || 2) * 0.5); out.hl = Math.max(1, (+d.length || 4.4) * 0.5);
    return out;
  }
  // (dx, dz) from the car's centre inside its hull (padded at the side / the front)
  function inFoot(F, dx, dz, padS, padF) {
    const a = dx * F.fx + dz * F.fz, s = dx * F.fz - dz * F.fx;
    return Math.abs(s) < F.hw + padS && a > -F.hl - 0.2 && a < F.hl + padF;
  }
  const _cars = [];
  function carList() {
    _cars.length = 0;
    const L = CBZ.cityCars, cam = camPos();
    if (!L || !L.length || !cam) return _cars;
    for (let i = 0; i < L.length; i++) {
      const c = L[i];
      if (!c || c.dead || !c.pos) continue;
      if (c.group && c.group.visible === false && !c._proxy && !c.player) continue;   // pooled away
      const dx = c.pos.x - cam.x, dz = c.pos.z - cam.z;
      // Keep the local vehicle in the low-speed contact pass even with
      // a detached camera. A chauffeur must still hold at the crowd once
      // speed falls below runOver's threshold, even with a passenger.
      if (dx * dx + dz * dz > 100 * 100 && c !== CBZ.player?._vehicle) continue;
      _cars.push(c);
    }
    return _cars;
  }
  // a world displacement of a row (through the one mover)
  function moveWorld(G, r, wdx, wdz) {
    const l = Math.hypot(wdx, wdz); if (l < 1e-4) return;
    mw(G); const d = dirLocal(G, wdx / l, wdz / l, _dl); rowMove(G, r, d[0] * l, d[1] * l);
  }
  function carPass() {
    if (live <= 0) return;
    const md = G_().mode; if (md && md !== "city" && md !== "archipelago") { _cars.length = 0; return; }
    const M = carList(); if (!M.length) return;
    const _noSim = !!(CBZ.net && CBZ.net.noSim && CBZ.net.noSim());
    let anyNear = hashT < 0 || hashAge > 2 || live !== hashLive;
    for (let k = 0; k < M.length; k++) {
      const c = M[k];
      if (c._hung) hang(c);
      if (anyNear || (_noSim && !c.player)) continue;
      if (Math.abs(+c.v || 0) > 0.05 || c.player) {
        const px = c.pos.x, pz = c.pos.z;
        if (px >= hMinX - 120 && px <= hMaxX + 120 && pz >= hMinZ - 120 && pz <= hMaxZ + 120) anyNear = true;
      }
    }
    if (!anyNear) return;
    ensureHash();
    for (let k = 0; k < M.length; k++) {
      if (_noSim && !M[k].player) continue;
      carAmong(M[k], footprint(M[k], _fp));
    }
  }
  let carSalt = 1;
  const _carEv = { byPlayer: false, by: null, car: null, fromX: 0, fromZ: 0, x: 0, z: 0 };
  function carAmong(c, F) {
    const sp = F.sp, look = sp > 0.4 ? Math.min(22, 1.5 + sp * 1.5) : 0;
    const mx = F.x + F.fx * look * 0.5, mz = F.z + F.fz * look * 0.5;
    const R = Math.hypot(F.hl + look * 0.5, F.hw + 1.2) + 0.5;
    const q = ++qid, salt = carSalt++;
    const lx = F.fz, lz = -F.fx;                  // the car's left-right axis
    let knocked = 0, real = 0;
    // (a man driven somewhere in the back of a car has not run anybody over)
    const ev = _carEv;
    ev.byPlayer = !!c.player && !(CBZ.cityPaxAboard && CBZ.cityPaxAboard(c));
    ev.by = c.player ? null : (c.npcDriver || null);
    ev.car = null; ev.fromX = F.x; ev.fromZ = F.z; ev.x = F.x; ev.z = F.z;
    const _noSim = !!(CBZ.net && CBZ.net.noSim && CBZ.net.noSim());
    const routineAi = !_noSim && willBrake(c);
    let aiAhead = false;
    const c0x = Math.floor((mx - R) / CELL), c1x = Math.floor((mx + R) / CELL), c0z = Math.floor((mz - R) / CELL), c1z = Math.floor((mz + R) / CELL);
    for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
      let rr = head[cellKey(cx, cz)];
      while (rr >= 0) {
        const nx_ = nxt[rr];
        if (stamp[rr] !== q && !S.hide[rr]) {
          stamp[rr] = q;
          const lf = S.life[rr];
          const dx = S.wx[rr] - F.x, dz = S.wz[rr] - F.z;
          const a = dx * F.fx + dz * F.fz, s = dx * lx + dz * lz;
          const G = GROUPS[S.grp[rr]];
          if (G && (lf === ALIVE || lf === HURT)) {
            const side = Math.abs(s) > 0.12 ? (s > 0 ? 1 : -1) : (h01(rr, 5, 77) < 0.5 ? 1 : -1);
            if (Math.abs(s) < F.hw + 0.3 && a > -F.hl - 0.3 && a < F.hl + 0.35) {
              // ---- UNDER IT
              if (routineAi) {
                // normal AI traffic yields and stops instead of flattening a protest
                aiAhead = true;
                const out = F.hw + 0.45 - Math.abs(s);
                moveWorld(G, rr, lx * side * out, lz * side * out);
                S.wx[rr] += lx * side * out; S.wz[rr] += lz * side * out;
              } else if (sp > 6 && lf === ALIVE) { /* vehicles.js runOver has him this frame */ }
              else if (lf === ALIVE && (sp < 2.4 || S.prot[rr])) {
                // pushed aside: out to the hull's side, and he keeps stepping
                const out = F.hw + 0.4 - Math.abs(s);
                moveWorld(G, rr, lx * side * out, lz * side * out);
                S.wx[rr] += lx * side * out; S.wz[rr] += lz * side * out;
                dodge(G, rr, lx * side, lz * side, F, a, 0.9, true);
              } else if (lf === ALIVE) {
                // knocked down; near the lens the rig takes it (the car's strike runs on the body)
                const ped = G.promote && real < REAL_MAX && camNear(rr, REAL_R) >= 0 ? realize(rr, "car") : null;
                if (ped) real++;
                else {
                  const th = 0.5 + sp * 0.12;
                  moveWorld(G, rr, (F.fx * 0.7 + lx * side * 0.7) * th, (F.fz * 0.7 + lz * side * 0.7) * th);
                  const to = sp >= 5 && h01(rr, salt, 9) < 0.12 ? DEAD : HURT;
                  if (!ev.car) ev.car = carWords(c);
                  if (casualty(rr, to, wheels(c), ev)) { knocked++; if (to === DEAD) goreAt(rr, false); }
                }
              } else if (sp > 1.2) {
                // a hurt man on the ground under a moving car
                if (sp >= 3 && casualty(rr, DEAD, wheels(c), ev)) knocked++;
                else moveWorld(G, rr, lx * side * 0.5, lz * side * 0.5);
              }
            } else if (look && lf === ALIVE && a > 0 && a < F.hl + look && Math.abs(s) < F.hw + 1.0) {
              // ---- IN ITS PATH: out of the lane, the near side
              // (a pavement crowd crossing on the walk signal is braked for by
              // the driver, never sent running: only a car that will not stop)
              if (routineAi && a < F.hl + Math.max(9, sp * 1.9)) aiAhead = true;
              // (packed shoulder to shoulder there is nowhere to step to: he stands where he stands)
              else if ((G.dodge || (!routineAi && sp > 3)) && !(sp > 4 && packed(rr, lx * side, lz * side))) dodge(G, rr, lx * side, lz * side, F, a, 0.5 + Math.min(1, sp * 0.08), false);
            }
          }
        }
        rr = nx_;
      }
    }
    if (aiAhead && !_noSim) {
      c.v = Math.abs(c.v || 0) < 0.6 ? 0 : (c.v || 0) * 0.35;
      if (c.stopT != null) c.stopT = Math.max(c.stopT, 2.0);
    }
    if (knocked) {
      pay(c, knocked);
      panic(F.x + F.fx * F.hl, F.z + F.fz * F.hl, 9 + sp, { secs: 6 });
      if (c.player && CBZ.cityCrime && !(c._crowdCrimeT > CLOCK)) { c._crowdCrimeT = CLOCK + 3; try { CBZ.cityCrime(28, { x: F.x, z: F.z, type: "vehicular-assault" }); } catch (e) {} }
      if (c.player && CBZ.shake) { try { CBZ.shake(0.12 + Math.min(0.3, sp * 0.03)); } catch (e) {} }
    }
  }
  // is there no room beside him, on the side he would step to?
  function packed(r, dx, dz) {
    const x = S.wx[r] + dx * 0.75, z = S.wz[r] + dz * 0.75, cx = Math.floor(x / CELL), cz = Math.floor(z / CELL); let n = 0;
    for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) for (let q = head[cellKey(cx + ox, cz + oz)]; q >= 0; q = nxt[q]) {
      if (q === r || S.life[q] !== ALIVE) continue;
      const ex = S.wx[q] - x, ez = S.wz[q] - z; if (ex * ex + ez * ez < 0.36 && ++n >= 2) return true;
    }
    return false;
  }
  // step out of a car's way: the owner's own walk (dodge groups), else a few running steps
  function dodge(G, r, dx, dz, F, a, secs, under) {
    if (G.dodge) {
      S.dodgeT[r] = Math.max(S.dodgeT[r], secs); S.dodgeX[r] = dx; S.dodgeZ[r] = dz;
      return;
    }
    if (S.panicT[r] > 0.3 || (under && S.own[r])) return;           // pushed aside: the owner walks on from there
    S.panicT[r] = Math.max(S.panicT[r], secs + 0.6 + h01(r, 3, 31) * 0.6);
    S.fleeX[r] = F.x + F.fx * a; S.fleeZ[r] = F.z + F.fz * a;     // the lane's centre line: run sideways off it
    activate(r);
  }

  /* crush(x, z, r, o): everything inside the disc comes down at once (a
     building collapsing, a tornado's core, an airliner on the street). o.pk =
     the share killed (default 1; the rest are hurt), o.cause, byPlayer. The
     people round it run. Returns the dead. */
  function crush(x, z, r, o) {
    o = o || {};
    if (live <= 0 || !(r > 0)) return 0;
    const R2 = r * r, pk = o.pk == null ? 1 : o.pk, salt = SEQ++, cause = o.cause || "crushed";
    const ev = { byPlayer: !!o.byPlayer, by: o.by || null, fromX: x, fromZ: z, x: x, z: z };
    let dead = 0;
    liveRows(function (rr) {
      const dx = S.wx[rr] - x, dz = S.wz[rr] - z;
      if (dx * dx + dz * dz > R2) return;
      if (o.contains && !o.contains(S.wx[rr], S.wy[rr], S.wz[rr])) return;
      const to = h01(rr, salt, 12) < pk ? DEAD : HURT;
      if (casualty(rr, to, cause, ev) && to === DEAD) dead++;
    });
    panic(x, z, Math.max(30, r * 3), { secs: 10 });
    return dead;
  }
  /* ahead(x, z, fx, fz, len, half): the distance to the nearest standing or
     crawling person in a lane box running `len` m ahead of (x, z) along the
     unit (fx, fz), `half` m either side, or Infinity. A driver asks it (city/
     vehicles.js): a crowd crossing on the walk signal is braked for, like
     anyone else in the road. */
  function ahead(x, z, fx, fz, len, half) {
    if (live <= 0 || !(len > 0)) return Infinity;
    ensureHash();
    const q = ++qid;
    let best = Infinity;
    const steps = Math.ceil(len / CELL);
    for (let k = 0; k <= steps; k++) {
      const px = x + fx * k * CELL, pz = z + fz * k * CELL;
      const cx = Math.floor(px / CELL), cz = Math.floor(pz / CELL);
      for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
        let r = head[cellKey(cx + ox, cz + oz)];
        while (r >= 0) {
          if (stamp[r] !== q && !S.hide[r]) {
            stamp[r] = q;
            const dx = S.wx[r] - x, dz = S.wz[r] - z, a = dx * fx + dz * fz;
            if (a > 0.5 && a < len && a < best && Math.abs(dz * fx - dx * fz) < half) best = a;
          }
          r = nxt[r];
        }
      }
      if (best < k * CELL - CELL) break;
    }
    return best;
  }

  /* knockNear(x, z, r, o): something heavy flies in among them (systems/loosebody.js): whoever stands there is off his feet. */
  function knockNear(x, z, r, o) {
    if (live <= 0) return 0; ensureHash(); const q = ++qid, cx = Math.floor(x / CELL), cz = Math.floor(z / CELL), n = Math.ceil(r / CELL); let hit = 0;
    for (let i = -n; i <= n; i++) for (let k = -n; k <= n; k++) for (let a = head[cellKey(cx + i, cz + k)]; a >= 0; a = nxt[a]) {
      if (stamp[a] === q) continue; stamp[a] = q; if (S.life[a] !== ALIVE || S.kd[a] || S.hide[a] || (S.wx[a] - x) * (S.wx[a] - x) + (S.wz[a] - z) * (S.wz[a] - z) > r * r || o && o.y != null && o.y > (S.wy[a] || 0) + 1.7) continue; if (knock(a, o)) hit++;
    }
    return hit;
  }
  /* near(x, z, R, out): who of the crowd is within R m of a place, in the shape a walker's motor goes round
     (CBZ.moves: {pos, _mv}). The records are used again at the next call. A resident walked straight through
     whoever was not a body of his own kind. */
  const NEAR = [], NEAR_D = new Float64Array(9); for (let i = 0; i < 8; i++) NEAR.push({ pos: { x: 0, z: 0 }, _mv: { vx: 0, vz: 0, radius: 0.28 } });
  function near(x, z, R, out) {
    out.length = 0; if (live <= 0) return out;
    ensureHash();
    const q = ++qid, now = time();
    for (let cz = Math.floor((z - R) / CELL), c1 = Math.floor((z + R) / CELL); cz <= c1; cz++) for (let cx = Math.floor((x - R) / CELL), c2 = Math.floor((x + R) / CELL); cx <= c2; cx++) {
      for (let r = head[cellKey(cx, cz)]; r >= 0; r = nxt[r]) {
        if (stamp[r] === q) continue; stamp[r] = q; if (S.life[r] !== ALIVE || S.hide[r]) continue;
        const a = Math.min(0.3, Math.max(0, now - S.posT[r])), px = S.wx[r] + S.vx[r] * a, pz = S.wz[r] + S.vz[r] * a;
        const d = (px - x) * (px - x) + (pz - z) * (pz - z); if (d > R * R) continue;
        let k = out.length; if (k === NEAR.length) { if (d >= NEAR_D[k - 1]) continue; k--; } else out.push(null);
        const N = NEAR[k]; for (; k > 0 && NEAR_D[k - 1] > d; k--) { NEAR[k] = NEAR[k - 1]; NEAR_D[k] = NEAR_D[k - 1]; }
        NEAR[k] = N; NEAR_D[k] = d; N.pos.x = px; N.pos.z = pz; N._mv.vx = S.vx[r]; N._mv.vz = S.vz[r];
      }
    }
    for (let i = 0; i < out.length; i++) out[i] = NEAR[i];
    return out;
  }

  // a promoted rig died (mob.js): its body is the rig's; the count is the crowd's
  function noteDead(r, cause, o) {
    if (r < 0 || S.life[r] === DEAD || S.life[r] === FREE) return false;
    const G = GROUPS[S.grp[r]]; if (!G) return false;
    mw(G); toWorld(G, r);
    // only when something is already being counted round here: a lone
    // killing near the march is the ordinary death ledger's story
    // A named victim already logged by cityKillPed is still a death for
    // this crowd, never a second victim of the nearest open incident.
    let open = null;
    for (let i = o && o.logged ? -1 : EVENTS.length - 1; i >= 0; i--) {
      const E = EVENTS[i];
      if (!E.closed && CLOCK - E.t1 < EV_JOIN_T && Math.hypot(E.x - S.wx[r], E.z - S.wz[r]) < EV_JOIN_R) { open = E; break; }
    }
    S.hide[r] = 1;
    if (!open) { S.life[r] = DEAD; S.deadT[r] = CLOCK; G.dead++; deadN++; toll().dead++; return true; }
    return casualty(r, DEAD, cause || open.cause, Object.assign({ event: open }, o || {}));
  }

  // ---------------------------------------------------------------- the store's own motion: the panicked, the hurt, the stampede
  const _ld = [0, 0];
  let actAcc = 0, trampleRR = 0;
  // he is where the card has carried him since he was last written: a new pace begins there
  function carried(G, r) { const a = Math.min(0.6, Math.max(0, CLOCK - S.posT[r])); if (S.posT[r] > 0 && (S.vx[r] || S.vz[r])) rowMove(G, r, S.vx[r] * a, S.vz[r] * a); S.posT[r] = CLOCK; S.turn[r] = 0; }
  function tickActive(dt) {
    let w = 0;
    let crowded = false;
    for (let k = 0; k < nAct; k++) {
      const r = act[k];
      if (!inAct[r]) continue;
      const lf = S.life[r], G = GROUPS[S.grp[r]];
      if (!G || lf === FREE) { inAct[r] = 0; continue; }
      let keep = false;
      if (S.slideT[r] > 0) {                                  // in the air, or on along his run while he falls
        carried(G, r); keep = true;
        if (CLOCK >= S.slideT[r]) { S.slideT[r] = 0; S.vx[r] = S.vz[r] = 0; G.dirty = true; if (G.own && CBZ.floorAt) { mw(G); toWorld(G, r); const y = +CBZ.floorAt(S.wx[r], S.wz[r], S.wy[r] + 1.5); if (isFinite(y) && Math.abs(y - S.wy[r]) < 3) S.y[r] += y - S.wy[r]; } }
      }
      if (lf === DEAD) { if (S.slideT[r] > 0) act[w++] = r; else inAct[r] = 0; continue; }
      if (lf === ALIVE && S.kd[r]) {
        if (CLOCK >= S.nextT[r]) { G.dirty = true; if (S.kd[r] === 1) { S.kd[r] = 2; S.nextT[r] = CLOCK + rise(r); } else { S.kd[r] = 0; S.pnow[r] = 0; S.reactT[r] = 0; S.clip[r] = CLIP.idle; S.rate[r] = 0.25; S.posT[r] = CLOCK; } }
        act[w++] = r; crowded = true; continue;
      }
      if (lf === ALIVE && S.panicT[r] > 0) {
        S.panicT[r] -= dt;
        if (S.own[r]) { keep = S.panicT[r] > 0; crowded = true; }
        else if (CLOCK < S.reactT[r]) keep = true;                       // (he has not understood it yet)
        else if (S.panicT[r] <= 0) { S.vx[r] = 0; S.vz[r] = 0; S.clip[r] = CLIP.idle; S.rate[r] = 0.25; S.pnow[r] = 0; G.dirty = true; }
        else {
          // run from the point, guided by the off-thread obstacle-avoiding flow field when ready
          mw(G); toWorld(G, r);
          const fl = sampleFlow(S.wx[r], S.wz[r]);
          let dx, dz;
          if (fl) { dx = fl[0]; dz = fl[1]; }
          else { dx = S.wx[r] - S.fleeX[r]; dz = S.wz[r] - S.fleeZ[r]; const l0 = Math.hypot(dx, dz) || 1; dx /= l0; dz /= l0; }
          const a = (h01(r, 13, 2) - 0.5) * (fl ? 0.45 : 0.9), c = Math.cos(a), s = Math.sin(a);
          const rx = dx * c - dz * s, rz = dx * s + dz * c;
          const l = dirLocal(G, rx, rz, _ld);
          const seated = S.clip[r] === CLIP.sit || S.clip[r] === CLIP.sitCheer;
          const sp = (seated ? 2.2 : 3.6) + h01(r, 17, 3) * 1.0;
          carried(G, r); S.vx[r] = l[0] * sp; S.vz[r] = l[1] * sp;
          S.yaw[r] = Math.atan2(S.vx[r], S.vz[r]);
          gaits();
          S.phase[r] = ((S.phase[r] + dt * sp * GAITR / TAU) % 1 + 1) % 1;
          S.clip[r] = CLIP.run; S.rate[r] = sp * GAITR / TAU; S.pnow[r] = 1;
          keep = true; crowded = true;
        }
      } else if (lf === HURT) {
        if (S.kd[r]) {                                                         // down; then he crawls off, or gets to his feet and limps
          keep = true;
          if (CLOCK >= S.nextT[r]) {
            G.dirty = true;
            if (S.kd[r] === 1 && h01(r, S.evt[r], 24) < 0.45) { S.kd[r] = 2; S.nextT[r] = CLOCK + (S.clip[r] === CLIP.kneel ? 0.01 : rise(r)); }
            else { S.clip[r] = S.kd[r] === 2 ? CLIP.limp : CLIP.crawl; S.pnow[r] = 1; S.kd[r] = 0; S.phase[r] = 0; }
          }
        } else if (S.hurtT[r] > 0) {
          S.hurtT[r] -= dt;
          mw(G); toWorld(G, r);
          let dx = S.wx[r] - S.fleeX[r], dz = S.wz[r] - S.fleeZ[r];
          const l0 = Math.hypot(dx, dz) || 1; dx /= l0; dz /= l0;
          const l = dirLocal(G, dx, dz, _ld);
          const crawl = S.clip[r] === CLIP.crawl;
          const sp = crawl ? 0.32 : 0.6;
          gaits();
          carried(G, r); S.vx[r] = l[0] * sp; S.vz[r] = l[1] * sp;
          { const want = Math.atan2(S.vx[r], S.vz[r]), off = Math.atan2(Math.sin(want - S.yaw[r]), Math.cos(want - S.yaw[r])); S.yaw[r] += off * Math.min(1, dt * 2.5); }
          const rpm = crawl ? GAITC : GAITL;
          S.phase[r] = ((S.phase[r] + dt * sp * rpm / TAU) % 1 + 1) % 1; S.rate[r] = sp * rpm / TAU; S.pnow[r] = 1;
          if (S.hurtT[r] <= 0) {                                                // this far and no further
            S.vx[r] = 0; S.vz[r] = 0;
            if (crawl) { playOnce(r, "fallFace", CLOCK - 9); } else playOnce(r, "kneel", CLOCK);
            G.dirty = true;
          } else keep = true;
        }
      }
      if (keep) act[w++] = r; else inAct[r] = 0;
    }
    nAct = w;
    if (crowded) trample(dt);
  }
  /* THE STAMPEDE. Running people packed past ~5 to a 0.75 m circle knock each
     other down; a fallen person with runners over them is trampled. Bounded:
     a slice of the runners each tick. */
  function trample(dt) {
    ensureHash();
    const n = nAct, per = Math.min(n, 1600);
    for (let j = 0; j < per; j++) {
      trampleRR = (trampleRR + 1) % Math.max(1, n);
      const r = act[trampleRR];
      if (!inAct[r] || S.hide[r] || S.life[r] !== ALIVE || S.panicT[r] <= 0) continue;
      const sp = Math.hypot(S.vx[r], S.vz[r]);
      if (sp < 2.4 || S.kd[r]) continue;
      const cx = Math.floor(S.wx[r] / CELL), cz = Math.floor(S.wz[r] / CELL);
      let near = 0, fallen = -1;
      for (let oz = -1; oz <= 1; oz++) for (let ox = -1; ox <= 1; ox++) {
        let q = head[cellKey(cx + ox, cz + oz)];
        while (q >= 0) {
          if (q !== r && !S.hide[q]) {
            const dx = S.wx[q] - S.wx[r], dz = S.wz[q] - S.wz[r], d2 = dx * dx + dz * dz;
            if (d2 < 0.5625) { if (S.life[q] === HURT) fallen = q; else near++; }
          }
          q = nxt[q];
        }
      }
      const kdt = dt * n / Math.max(1, per);
      if (fallen >= 0 && h01(fallen, SEQ++, 9) < 0.035 * kdt) casualty(fallen, DEAD, "stampede", { fromX: S.fleeX[r], fromZ: S.fleeZ[r] });
      // (somebody lying in his way, or too many round him: he goes over, mostly to get up again)
      else if (near >= 3 && h01(r, SEQ++, 10) < 0.035 * (near - 2) * kdt) { if (h01(r, SEQ, 14) < 0.12) casualty(r, HURT, "stampede", {}); else knock(r, { lie: 0.4 + h01(r, SEQ, 17) * 1.4 }); }
    }
  }

  // ---------------------------------------------------------------- the bodies go, the count stays
  let cleanT = 0;
  function cleanup() {
    const cam = CBZ.camera && CBZ.camera.position;
    let over = deadN - DEAD_CAP;
    for (let gi = 0; gi < GROUPS.length; gi++) {
      const G = GROUPS[gi]; if (!G || G.frame) continue;
      mw(G);
      const L = G.rows;
      for (let k = L.length - 1; k >= 0; k--) {
        const r = L[k];
        if (S.life[r] !== DEAD) continue;
        const age = CLOCK - S.deadT[r];
        if (age < BODY_TTL && !(over > 0 && age > 20)) continue;
        if (cam) { toWorld(G, r); if (Math.hypot(S.wx[r] - cam.x, S.wz[r] - cam.z) < 40) continue; }
        remove(G, r); over--;
      }
      if (G.released && !G.rows.length) dispose(G);
    }
  }

  // ---------------------------------------------------------------- the report
  function fmt(n) { n = Math.round(n); return n.toLocaleString ? n.toLocaleString("en-US") : String(n); }
  function placeOf(E) {
    if (E.place) return E.place;
    if (CBZ.cityZoneAt) { try { const z = CBZ.cityZoneAt(E.x, E.z); if (z && z.name) return String(z.name).toLowerCase().replace(/\b[a-z]/g, function (c) { return c.toUpperCase(); }); } catch (e) {} }
    return null;
  }
  // everybody: the rows, and whoever was at home. Who was out in the street is drawn there or is not: he counts once
  function deadOf(E) { return E.est ? E.dead + E.est.dead - Math.min(E.street, E.est.out) : E.dead; }
  // the record the news phrases (newsroom.js massHeadline)
  function snapshot(E) {
    const dead = deadOf(E), hurt = Math.max(0, E.hurt) + (E.est ? E.est.hurt : 0);
    let top = null, tn = 0;
    for (const c in E.causes) if (E.causes[c] > tn && c !== "stampede") { tn = E.causes[c]; top = c; }
    return {
      id: E.id, family: E.family, cause: top || E.cause, dead: dead, hurt: hurt, place: placeOf(E), crowd: E.crowd, who: E.who, side: E.side,
      president: E.president, ordered: E.ordered, byPlayer: E.byPlayer, by: E.by, car: E.car || null, city: E.city, rings: E.rings ? E.rings.slice() : null, trampled: E.causes.stampede | 0,
      drawnDead: E.dead, spare: E.est ? Math.max(0, E.est.out - E.street) : 0, names: E.names.concat(E.est ? E.est.names : []), x: E.x, z: E.z,
    };
  }
  function ledgerCause(M) {
    if (M.family === "nuke") return "nuclear blast";
    if (M.family === "stampede") return "stampede";
    if (M.family === "car") return "car crash";
    if (M.family === "shooting") return M.byPlayer ? "murder" : M.by === "police" ? "police" : "gunfire";
    if (M.family === "blast") return /air|missile|rocket/.test(M.cause) ? "airstrike" : /terror|bomb|c4/.test(M.cause) ? "terrorist attack" : "explosion";
    return M.cause || "killed";
  }
  function report(E) {
    E.reports++;
    const M = snapshot(E);
    const nNew = Math.max(0, M.dead - E.said.dead);
    E.said.dead = M.dead; E.said.hurt = M.hurt;
    const T = toll();
    // the death ledger: ONE entry carrying the count (newsroom.js phrases it)
    const label = M.dead === 1 ? "1 person" : fmt(M.dead) + " people";
    if (CBZ.cityLogDeath) {
      const massBy = M.byPlayer ? "You"
        : M.by === "police" ? "Police"
        : M.by === "army" ? "Soldiers"
        : M.by === "fbi" ? "FBI"
        : M.by === "cia" ? "CIA"
        : M.by === "ss" ? "Secret Service"
        : null;
      try { CBZ.cityLogDeath(label, ledgerCause(M), { n: nNew, mass: M, by: massBy }); } catch (e) {}
    } else if (CBZ.news && CBZ.news.push && CBZ.news.massHeadline) {
      try { CBZ.news.push(CBZ.news.massHeadline(M), { kind: M.dead >= 5 ? "breaking" : "story", cat: "NATION", tag: "mass:" + M.id }); } catch (e) {}
    }
    // the record that outlives the bodies
    let rec = null;
    for (let i = 0; i < T.events.length; i++) if (T.events[i].id === E.id) { rec = T.events[i]; break; }
    if (!rec) { rec = { id: E.id }; T.events.push(rec); if (T.events.length > 24) T.events.shift(); }
    rec.family = M.family; rec.cause = M.cause; rec.dead = M.dead; rec.hurt = M.hurt; rec.place = M.place; rec.crowd = M.crowd;
    rec.day = CBZ.worldDay ? (function () { try { return CBZ.worldDay() | 0; } catch (e) { return 0; } })() : 0;
    if (CBZ.news && CBZ.news.massHeadline) { try { rec.h = CBZ.news.massHeadline(M); } catch (e) {} }
    price(E, M);
    if (CBZ.presidency && CBZ.presidency.emit) { try { CBZ.presidency.emit("casualties", { id: E.id, dead: M.dead, hurt: M.hurt, place: M.place, family: M.family, news: false }); } catch (e) {} }
  }
  /* THE COUNTRY REACTS, by who died. Each affiliation's new dead are one
     politics act ("kill", the group or institution as target), its weight
     the size of the toll (log: ten dead is news, ten thousand is a turning
     point). Done by your hand or on an order: blamed. Done by someone else:
     the groups mourn and the government that let it happen pays a little. */
  function price(E, M) {
    const P = CBZ.politics;
    if (!P || !P.act) return;
    const by = E.byPlayer ? "self" : (E.by && /^(police|army|fbi|cia|ss)$/.test(E.by) ? E.by : null);
    let fresh = 0;
    for (let a = 0; a < E.byAff.length; a++) {
      const n = (E.byAff[a] | 0) - (E.pricedAff[a] | 0);
      if (n <= 0) continue;
      E.pricedAff[a] = E.byAff[a] | 0;
      fresh += n;
      const A = AFFS[a];
      const target = A && (A.ideology || A.inst);
      if (!target || !by) continue;
      const scale = Math.min(2.6, Math.log(1 + n) / Math.LN10 / 1.6);
      try { P.act("kill", { target: target, by: by, blame: true, scale: scale, quiet: true, place: M.place || null }); } catch (e) {}
    }
    // the estimated dead past the drawn crowd (a nuke on a city)
    if (M.family === "nuke" && E.est && !E.estPriced) { E.estPriced = true; fresh += Math.max(0, M.dead - E.dead); }
    if (fresh > 0 && P.shock) {
      const k = Math.log(1 + fresh) / Math.LN10;
      try { P.shock(-Math.min(by ? 16 : 9, k * (by ? 4 : 2.2))); } catch (e) {}
    }
  }
  let repAcc = 0;
  function tickEvents() {
    for (let i = 0; i < EVENTS.length; i++) {
      const E = EVENTS[i];
      if (E.closed) continue;
      if (E.pending || E._draining > 0) continue;
      const idle = CLOCK - E.t1;
      const M_dead = deadOf(E);
      // A row with no individual kill entry must also make the ledger.
      // During a continuing incident batch updates, then settle the exact toll.
      const grew = E.reports === 0 ? (M_dead >= 1 || E.hurt >= 5 || E.family === "nuke")
        : (M_dead >= E.said.dead * 1.25 + 1 || E.hurt >= E.said.hurt * 1.5 + 5 ||
          idle > 2 && (M_dead !== E.said.dead || E.hurt !== E.said.hurt));
      if ((idle > 1.2 || CLOCK - E.t0 > 5) && grew && (M_dead + E.hurt) > 0) report(E);
      if (idle > 90) E.closed = true;
    }
  }

  // ---------------------------------------------------------------- THE CUT (drawing through crowdgpu)
  function camPos() { const c = CBZ.camera; return c && c.position ? c.position : null; }
  // nobody in this group is drawn (no layer yet, out of its mode, hidden)
  function undrawn(G) { const rows = G.rows; for (let k = 0; k < rows.length; k++) S.drawn[rows[k]] = 0; }
  // layer instance -> row, for the cut that is being written
  const LROW = new Int32Array(CAP);
  let TAP = null;                 // tools/smooth-page.js: told of every row as it is cut (what the GPU carries on from), null in play
  function cut(G, cam, px) {
    const CG = CBZ.crowdGPU;
    if (!CG || !CG.layer) { undrawn(G); return 0; }
    if (!G.layer) {
      if (CG.ok && !CG.ok()) { undrawn(G); return 0; }
      G.layer = CG.layer({ name: G.name, cap: G.cap, parent: G.parent || CBZ.scene, maxDraw: G.maxDraw });
      if (!G.layer) { undrawn(G); return 0; }
      gaits();
    }
    if (!modeOk(G)) { G.layer.clear(); undrawn(G); G.lastCut = CLOCK; return 0; }
    if (G.beforeCut) { try { G.beforeCut(); } catch (e) {} }
    const L = G.layer, now = gpuNow();
    L.begin();
    if (TAP) TAP(-1, G);
    const rows = G.rows;
    const _look = S.look, _life = S.life, _hide = S.hide, _soft = S.soft, _rate = S.rate;
    const _pnow = S.pnow, _phase = S.phase, _actT = S.actT, _slideT = S.slideT, _posT = S.posT;
    const _x = S.x, _y = S.y, _z = S.z, _vx = S.vx, _vz = S.vz, _yaw = S.yaw, _turn = S.turn;
    const _clip = S.clip, _scale = S.scale, _gear = S.gear, _girth = S.girth, _drawn = S.drawn;
    const isBeat = !!G.beat;
    for (let k = 0; k < rows.length; k++) {
      const r = rows[k];
      _drawn[r] = 0;
      const lk = _look[r];
      if (lk < 0) continue;
      // (his own body is drawn: what the crowd drew of him thins out over it, entities/crowdgpu.js NOBODY CHANGES FORM AT ONCE)
      const lf = _life[r], how = _hide[r] ? 2 : _soft[r] > CLOCK ? 1 : 0;
      const pn = _pnow[r];
      let rate = _rate[r];
      let ph = pn === 1 ? _phase[r] - now * rate : _phase[r];
      if (pn === 2) { const e = CLOCK - _actT[r]; if (e * rate > 1.2) { ph = 1; rate = 0; } else ph = (e - now) * rate; }      // (once, by its own clock; and then he stays as he lies)
      if (lf === DEAD) {
        if (how === 2) continue;
        const sl = _slideT[r] > 0;
        let fly = 0, dvx = 0, dvz = 0;
        if (sl) {
          const dtP = CLOCK - _posT[r];
          fly = dtP <= 0 ? 0 : dtP >= 0.6 ? 0.6 : dtP;
          dvx = _vx[r]; dvz = _vz[r];
        }
        const li = L.add(_x[r] + dvx * fly, _y[r], _z[r] + dvz * fly, _yaw[r], lk, _clip[r], ph, rate, _scale[r], dvx, dvz, _gear[r], 0, r, 0, _girth[r]);
        if (li >= 0) LROW[li] = r;
        continue;
      }
      let x = _x[r], z = _z[r], yaw = _yaw[r], turn = _turn[r];
      const vx = _vx[r], vz = _vz[r];
      const moving = (vx !== 0 || vz !== 0) && _posT[r] > 0;
      if (turn || moving || (isBeat && pn === 1)) {
        const dtP = CLOCK - _posT[r];
        const age = dtP <= 0 ? 0 : dtP >= 0.6 ? 0.6 : dtP;
        if (turn) { const a = age >= 0.15 ? 0.15 : age; yaw += turn * a; turn *= (0.15 - a) / 0.15; }      // (cut in the middle of his turn: the rest of it)
        if (moving) {
          // a moving body is written every few ticks (an owner's far band, this
          // file's 10 Hz runners): draw it on along its velocity from when it
          // was last written (the GPU carries on from here)
          x += vx * age; z += vz * age; if (pn === 1) ph += age * rate;
        } else if (isBeat && pn === 1) ph += age * rate;
      }
      const li = L.add(x, _y[r], z, yaw, lk, _clip[r], ph, rate, _scale[r], vx, vz, _gear[r], turn, r, how, _girth[r]);
      if (li >= 0) { LROW[li] = r; if (TAP) TAP(r, G, x, z, yaw, vx, vz, turn); }
    }
    L.commit(cam && cam.isCamera ? cam : null, px);
    // who the GPU actually drew this cut: what they hold is drawn with them, never before them
    const sh = L.shown, nl = L.count ? L.count() : 0;
    if (sh) for (let li = 0; li < nl; li++) if (sh[li]) { S.drawn[LROW[li]] = 1; G.seenT = CLOCK; }
    G.dirty = false; G.lastCut = CLOCK;
    const c = camPos(); if (c) { G.cutX = c.x; G.cutZ = c.z; }
    if (CBZ.camera && CBZ.camera.fov) G.cutFov = CBZ.camera.fov;
    return rows.length;
  }
  /* A SECOND CAMERA. What a layer holds is cut for the player's eye: whoever is behind him is not in it. So whoever takes a
     picture from somewhere else has the crowds near his lens cut for him, and then again for the player. */
  const _fv = new THREE.Vector3(), _filmed = [];
  function film(cam, px, draw) {
    cam.updateMatrixWorld(); _fv.setFromMatrixPosition(cam.matrixWorld); _filmed.length = 0;
    const far = cam.far * cam.far;
    for (const G of GROUPS) {
      if (!G || G.frame || G.gone || G.whole || !G.shown || !G.rows.length || hiddenUp(G)) continue;
      for (let k = 0; k < G.rows.length; k += 8) { const r = G.rows[k], x = S.wx[r] - _fv.x, z = S.wz[r] - _fv.z; if (x * x + z * z < far) { _filmed.push(G); break; } }
    }
    try { for (const G of _filmed) cut(G, cam, px); return draw(); }
    finally { for (const G of _filmed) cut(G, null); }
  }
  let rr0 = 0;
  function cutAll() {
    const c = camPos();
    let budget = CUT_BUDGET, did = 0;
    const n = GROUPS.length;
    for (let j = 0; j < n; j++) {
      const G = GROUPS[(rr0 + j) % n];
      if (!G || G.frame || G.gone || G.whole || !G.shown) continue;
      if (!G.rows.length) {
        if (G.dirty || G._hadDrawn) { G.dirty = false; G._hadDrawn = false; if (G.layer) G.layer.clear(); }
        continue;
      }
      // UNDER A HIDDEN PARENT (a venue the player is far from hides its
      // group): nothing of it can draw, so it is not cut (the speedway's
      // twelve thousand fans were walked every two seconds from across the map)
      if (hiddenUp(G)) { if (!G.hid) { G.hid = true; if (G.layer) G.layer.clear(); undrawn(G); } continue; }
      if (G.hid) { G.hid = false; G.dirty = true; }
      const age = CLOCK - G.lastCut;
      const mdx = c ? c.x - G.cutX : 0, mdz = c ? c.z - G.cutZ : 0;
      const moved2 = c ? (mdx * mdx + mdz * mdz) : 0;
      const fovNow = CBZ.camera && CBZ.camera.fov ? CBZ.camera.fov : 60;
      const fovJump = G.cutFov ? Math.abs(fovNow - G.cutFov) > 4 : false;
      const moving = G.own || G.moving || anyActive(G);
      const want = moved2 > 64 ? true : G.beat ? !CBZ.crowdGPU.beat || CBZ.crowdGPU.beat() || fovJump : fovJump || G.dirty && age > 0.05 || (moving && age >= G.cutDt - 0.02) || (moved2 > 6.25 && age > 0.2) || (moved2 > 0.25 && age > 0.6) || age > 2;
      if (!want) continue;
      if (G.rows.length > budget && did > 0 && age < 0.6 && !G.beat) continue;
      budget -= G.rows.length; did++;
      G._hadDrawn = true;
      cut(G, null);
    }
    rr0 = n ? (rr0 + 1) % n : 0;
  }
  function hiddenUp(G) {
    for (let o = G.parent, i = 0; o && i < 32; o = o.parent, i++) if (o.visible === false) return true;
    return false;
  }
  /* ROWS GO WHERE THE PLAYER IS. The store is one pool (a tablet's 12,288
     rows); a crowd far from the player that nobody has seen for a while (the
     speedway's stands, a march across the map) gives its rows back to the
     crowd forming near him (the Mansion protest got 317 bodies on a tablet:
     the stands held the other 11,831). make(n, asker): free rows until n are
     free, asking the farthest unseen groups first (their owner's onYield:
     a venue drops its stands and rebuilds them when the player comes back,
     a mob sends people home; the souls the news counts never change). */
  const _yc = [];
  function make(n, asker) {
    if (nFree >= n) return true;
    const c = camPos();
    _yc.length = 0;
    for (let i = 0; i < GROUPS.length; i++) {
      const G = GROUPS[i];
      if (!G || G.gone || G === asker || !G.onYield || !G.rows.length) continue;
      if (!(G.hid || !G.shown || hiddenUp(G) || CLOCK - G.seenT > 8)) continue;
      mw(G); toWorld(G, G.rows[0]);
      G._yd = c ? Math.hypot(S.wx[G.rows[0]] - c.x, S.wz[G.rows[0]] - c.z) : 0;
      _yc.push(G);
    }
    _yc.sort(function (a, b) { return b._yd - a._yd; });
    for (let k = 0; k < _yc.length && nFree < n; k++) {
      try { _yc[k].onYield(n - nFree); } catch (e) { console.error("[crowds] yield", e); }
    }
    _yc.length = 0;
    return nFree >= n;
  }
  function anyActive(G) {
    // a still crowd with people running / crawling in it moves this cut
    if (!nAct) return false;
    const L = G.rows;
    for (let k = 0; k < L.length && k < 4096; k += 7) if (inAct[L[k]]) return true;
    return false;
  }

  // ---------------------------------------------------------------- the frame
  function frame(dt) {
    /* On a phone this works on the crowd's beat (crowdgpu.js), the frame its walkers step: one frame in three
       to six, on the time that has really passed. (One step in three from the loop gives
       it and streetlife.js different frames, and never more than 0.15 s: people were cut a frame or two late.) */
    const CG = CBZ.crowdGPU;
    /* THE SAME FRAME, never the one after: streetlife.js steps its walkers on the beat and cutAll() asks for the beat. Run a
       frame late, no walker was cut again until the camera had gone eight metres: the card carried each one 0.6 s on and left
       him standing, beside his own body when he had become real. Two of everybody (Dec 26 2026). */
    if (CG && CG.time) { if (DEVICE === "phone" && !CG.beat() && CBZ.game && CBZ.game.mode === "city") return; dt = Math.min(0.5, Math.max(0, CG.time() - CLOCK)); CLOCK = CG.time(); }
    else { dt = Math.min(0.25, Math.max(0, dt || 0)); CLOCK += dt; }
    hashAge += dt; _gore.n = 0;
    if (!live && !EVENTS.length && !_nukeQ.length) return;
    if (_nukeQ.length) drainNukes();
    actAcc += dt;
    if (actAcc >= 0.1) { const d = actAcc; actAcc = 0; if (nAct) tickActive(d); }
    carPass();
    repAcc += dt;
    if (repAcc >= 0.5) { repAcc = 0; tickEvents(); }
    cleanT += dt;
    if (cleanT >= 5) { cleanT = 0; cleanup(); }
    cutAll();
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.9, frame);        // (in every step, never one in three: on a phone it picks the crowd's beat itself)

  // ---------------------------------------------------------------- public
  CBZ.crowds = {
    S: S, FREE: FREE, ALIVE: ALIVE, HURT: HURT, DEAD: DEAD, CLIP: CLIP,
    cap: function () { return CAP; }, device: DEVICE, make: make, clock: time, hi: function () { return hi; }, live: function () { return live; }, room: function () { return nFree; },
    film: film, group: group, aff: aff, affOf: function (i) { return AFFS[i] || null; }, clip: clipIx,
    blast: blast, ring: ring, nuke: nuke, ray: ray, shoot: shoot, runOver: runOver, pays: true, willBrake: willBrake, panic: panic, noteDead: noteDead,
    // run row r from (x, z) for `secs` without telling its owner (the owner's
    // own scatter: city/mob.js), counted for the stampede like any runner
    flee: function (r, x, z, secs) {
      if (r < 0 || r >= CAP || S.life[r] !== ALIVE) return false;
      S.panicT[r] = Math.max(S.panicT[r], secs || 8); S.fleeX[r] = x; S.fleeZ[r] = z; activate(r);
      return true;
    },
    // the cars near the lens this frame, and a car's footprint {x,z,fx,fz,hw,hl,sp}
    cars: function () { return _cars; },
    footprint: function (c, out) { return c && c.pos ? footprint(c, out || {}) : null; },
    crush: crush, ahead: ahead, near: near,
    // the hand-over: a struck row as a real body (null = the store resolves it)
    lethalR: lethalR, knock: knock, knockNear: knockNear, realize: realize, comeBack: comeBack, roundOnPed: roundOnPed, lastShotPed: function () { return shotPed; },
    kill: function (r, cause, o) { return casualty(r, DEAD, cause || "violence", o || {}); },
    hurt: function (r, cause, o) { return casualty(r, HURT, cause || "violence", o || {}); },
    life: function (r) { return S.life[r]; },
    alive: function (r) { return S.life[r] === ALIVE; },
    events: function () { return EVENTS.map(snapshot); },
    toll: function () { const T = toll(); return { dead: T.dead, hurt: T.hurt, events: T.events.slice() }; },
    groups: function () { return GROUPS.filter(Boolean).map(function (G) { return { name: G.name, kind: G.kind, place: G.place, rows: G.rows.length, dead: G.dead, hurt: G.hurt, drawn: G.layer ? G.layer.drawn.slice(1) : null }; }); },
    audit: function () {
      let alive = 0, hurt = 0, dead = 0;
      for (let r = 0; r < hi; r++) { const l = S.life[r]; if (l === ALIVE) alive++; else if (l === HURT) hurt++; else if (l === DEAD) dead++; }
      return { device: DEVICE, cap: CAP, rows: live, alive: alive, hurt: hurt, dead: dead, groups: GROUPS.filter(Boolean).length, active: nAct, events: EVENTS.length, cutBudget: CUT_BUDGET, bodyTtl: BODY_TTL };
    },
    _step: frame, _tap: function (f) { TAP = f || null; },
    _report: function () { for (let i = 0; i < EVENTS.length; i++) EVENTS[i].t1 -= 10; tickEvents(); },
    _reset: function () { for (let i = 0; i < GROUPS.length; i++) if (GROUPS[i]) dispose(GROUPS[i]); EVENTS.length = 0; inAct.fill(0); nAct = 0; },
  };
})();
