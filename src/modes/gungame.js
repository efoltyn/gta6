/* ============================================================
   modes/gungame.js — GUN GAME: weapon-ladder deathmatch on a map you choose.

   THE GAME. You and nine bots start on the same pistol. Every kill climbs the
   killer one rung (pistol, SMG, shotgun, rifle, AK, LMG, sniper, Desert
   Eagle, bare fists). The first to land a kill on the fists rung wins. A
   MELEE kill (F while armed, or any punch) HUMILIATES the victim: they drop a
   rung. That rule is what makes the ladder a race instead of a queue, because
   nobody is ever safely ahead.

   THE ARENA. The mode borrows a world whole (the prison, or the disaster
   island through survival's own build()) and fences a PLAY ZONE inside it: the
   prison's inner compound (yard + south courtyard), or the island's downtown
   ring. The old match spread ten people over the whole 6 ha prison; you
   walked for a minute to find anyone. Spawns, bot movement and the player are
   all held inside the zone.

   THE BOTS.
     NAV    a 1 m walk grid rasterised from CBZ.colliders over the zone (plus
            sea and slope on the island), the main connected region only, A*
            with string-pulling, budgeted per frame.
     THEM   the opponents themselves (who they are, what they see and hear,
            what they decide, their aim, their rounds, their bodies) are
            modes/gungame_bots.js, called through gg.ai.

   IT BORROWS THE GEOMETRY, NEVER THE GAME. The prison's own simulation
   (detection, breakout props, killstreak cards) is gated to mode "escape" at
   its owners (systems/detection.js, systems/interactions.js,
   systems/killstreaks.js); CBZ.gungameAudit().prisonLeak pins it at 0. The
   prison cast is hidden for the match and restored on exit.

   HUD. systems/gungamehud.js draws the ladder track, damage direction,
   promotion pulse, death card and result standings, all off gg.on(type, fn)
   events emitted here: matchstart, matchend, promote, demote, kill, hurt,
   death, respawn, leader, final.

   REUSE: player guns are systems/fpsmode.js (bots register into CBZ.npcs so
   its target scan finds them); bot guns are systems/actorweapons.js; deaths
   are ragdoll via CBZ.body.hit + CBZ.gore + one CBZ.cityKillFeed line; the
   ladder ids are CBZ.FPS_WEAPONS ids. Audit: CBZ.gungameAudit().
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.GUNGAME_BOTS == null) CBZ.CONFIG.GUNGAME_BOTS = 9;
  if (CBZ.CONFIG.GUNGAME_KILLS_PER_RUNG == null) CBZ.CONFIG.GUNGAME_KILLS_PER_RUNG = 1;
  if (CBZ.CONFIG.GUNGAME_RESPAWN_SEC == null) CBZ.CONFIG.GUNGAME_RESPAWN_SEC = 3;

  // ---- THE LADDER -----------------------------------------------------------
  // ids are CBZ.FPS_WEAPONS ids; `name` is the actorweapons/audio name, so one
  // row arms the player, the bot's hands and the gun's voice.
  const DEFAULT_LADDER = [
    { id: "sidearm", name: "Pistol" },
    { id: "smg", name: "SMG" },
    { id: "shotgun", name: "Shotgun" },
    { id: "carbine", name: "Rifle" },
    { id: "ak47", name: "AK-47" },
    { id: "lmg", name: "LMG" },
    { id: "sniper", name: "Sniper" },
    { id: "deagle", name: "Desert Eagle" },
    { id: "fists", name: "Fists", melee: true },
  ];
  if (CBZ.CONFIG.GUNGAME_LADDER == null) CBZ.CONFIG.GUNGAME_LADDER = DEFAULT_LADDER;
  function ladder() { return CBZ.CONFIG.GUNGAME_LADDER || DEFAULT_LADDER; }
  function rungAt(i) { const L = ladder(); return L[Math.max(0, Math.min(L.length - 1, i | 0))]; }
  function rungLabel(r) {
    if (!r) return "?";
    if (r.melee) return "BARE FISTS";
    const w = CBZ.weaponById && CBZ.weaponById(r.id);
    return (w && w.label) || r.name || r.id;
  }
  function rungNeed(i) {
    return i >= ladder().length - 1 ? 1 : Math.max(1, CBZ.CONFIG.GUNGAME_KILLS_PER_RUNG | 0);
  }

  // ---- MAPS -----------------------------------------------------------------
  // Borrowed worlds. `zone` is the play area inside the borrowed world; `phase`
  // pins the time of day for the whole match (a deathmatch is one light, not a
  // 150-second day that turns to night halfway through a duel).
  const MAPS = {
    // THE DOCKS is the one built for this game (modes/gungame_docks.js)
    docks: {
      id: "docks", label: "The Docks",
      phase: 0.435, cliffs: "low", tight: true, zone: null,
      ensure() { const D = CBZ.ggDocks; if (!D || !D.ensure()) return false; this.zone = D.zone; return true; },
      root() { return CBZ.ggDocks ? CBZ.ggDocks.root() : null; },
      floorAt(x, z) { return CBZ.ggDocks.floorAt(x, z); },
      sea() { return -Infinity; },
      sights() { return CBZ.ggDocks.sights; },
    },
    jail: {
      id: "jail", label: "The Jail", cover: 15,
      phase: 0.34,
      // the inner compound: the yard (walls x = +-30, z -8..52) and the south
      // courtyard (walls x = +-44, z 52..128). Measured off CBZ.colliders.
      zone: { kind: "rect", minX: -43.4, maxX: 43.4, minZ: -13.4, maxZ: 127.4 },
      ensure() { return CBZ.ensurePrison ? CBZ.ensurePrison() : !!CBZ.prisonRoot; },
      root() { return CBZ.prisonRoot || null; },
      floorAt() { return 0; },
      sea() { return -Infinity; },
    },
    island: {
      id: "island", label: "Disaster Island", cover: 16,
      phase: 0.40, cliffs: "both",
      zone: null,      // filled from the built arena (a circle over downtown)
      ensure() {
        // ONE island for two modes: survival's own build() keeps surv.built the
        // single truth and installs its floor; never build the arena directly.
        const m = CBZ.modes && CBZ.modes.survival;
        if (m && m.build) { try { m.build(); } catch (e) { console.error("[gungame island]", e); } }
        const A = CBZ.surv && CBZ.surv.arena;
        if (A) this.zone = { kind: "circle", cx: A.center.x, cz: A.center.z, r: A.radius * 0.56 };
        return !!A;
      },
      root() { return (CBZ.surv && CBZ.surv.arena && CBZ.surv.arena.root) || null; },
      floorAt(x, z) {
        const A = CBZ.surv && CBZ.surv.arena;
        return A ? A.groundHeightAt(x, z) : 0;
      },
      sea(x, z) { return CBZ.survSeaHeightAt ? CBZ.survSeaHeightAt(x, z) : 0; },
    },
  };
  function curMap() { return MAPS[g.gungameMap] || MAPS.docks; }
  if (!MAPS[g.gungameMap]) g.gungameMap = "docks";
  CBZ.gungameWorlds = function () {
    return { jail: curMap().id === "jail", island: curMap().id === "island" };
  };

  // ---- zone -----------------------------------------------------------------
  function zoneBox(Z) {
    if (!Z) return null;
    if (Z.kind === "rect") return { minX: Z.minX, maxX: Z.maxX, minZ: Z.minZ, maxZ: Z.maxZ };
    return { minX: Z.cx - Z.r, maxX: Z.cx + Z.r, minZ: Z.cz - Z.r, maxZ: Z.cz + Z.r };
  }
  function inZone(x, z, m) {
    const Z = curMap().zone; m = m || 0;
    if (!Z) return true;
    if (Z.kind === "rect") return x > Z.minX + m && x < Z.maxX - m && z > Z.minZ + m && z < Z.maxZ - m;
    return Math.hypot(x - Z.cx, z - Z.cz) < Z.r - m;
  }
  function clampZone(p, m) {
    const Z = curMap().zone; m = m || 0;
    if (!Z) return;
    if (Z.kind === "rect") {
      p.x = Math.max(Z.minX + m, Math.min(Z.maxX - m, p.x));
      p.z = Math.max(Z.minZ + m, Math.min(Z.maxZ - m, p.z));
    } else {
      const dx = p.x - Z.cx, dz = p.z - Z.cz, d = Math.hypot(dx, dz), lim = Z.r - m;
      if (d > lim && d > 0) { p.x = Z.cx + dx / d * lim; p.z = Z.cz + dz / d * lim; }
    }
  }

  // ---- match state + events ---------------------------------------------------
  const gg = {
    bots: [],
    match: null,          // {t, over}
    playerRung: 0, playerRungKills: 0, playerKills: 0, playerDeaths: 0,
    respawnT: 0,
    spawnProtectT: 0,     // player spawn shield (ends early when you fire)
    hiddenCast: [],
    matchesPlayed: 0,
    winner: null,
    killer: null,         // {name, weapon, x, z} of whoever last killed you
    leader: null,         // name of the current leader
    heatAtStart: 0,
    spawnPool: [],        // kept for the audit + tools: the walkable spawn cells
    nav: null,
  };
  CBZ.gungame = gg;
  const listeners = {};
  gg.on = function (type, fn) { (listeners[type] = listeners[type] || []).push(fn); return fn; };
  gg.off = function (type, fn) { const L = listeners[type]; if (L) { const i = L.indexOf(fn); if (i >= 0) L.splice(i, 1); } };
  function emit(type, data) {
    const L = listeners[type]; if (!L) return;
    for (let i = 0; i < L.length; i++) { try { L[i](data || {}); } catch (e) { console.error("[gungame " + type + "]", e); } }
  }

  const BR = CBZ.brain;       // systems/brain.js: the bots' senses and memory live there
  const rand = Math.random;   // runtime match randomness (FX-class; no world is built here)

  // ---- NAV: a walk grid over the zone -------------------------------------------
  // 1 m cells. A cell is BLOCKED if any collider (grown by a body radius)
  // covers it at body height, if it is outside the zone, or on the island if it
  // is sea or a cliff. Only the largest connected region is walkable, so a
  // spawn can never land in a sealed room. `clear` is the distance in cells to
  // the nearest blocked cell (spawns want room; paths prefer it).
  const CS = 1.0, BODY_R = 0.42;
  function buildNav() {
    const map = curMap(), Z = map.zone, bb = zoneBox(Z);
    if (!bb) return null;
    const x0 = bb.minX, z0 = bb.minZ;
    const w = Math.ceil((bb.maxX - bb.minX) / CS), h = Math.ceil((bb.maxZ - bb.minZ) / CS);
    const N = w * h;
    const blocked = new Uint8Array(N), floor = new Float32Array(N);
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
      const k = j * w + i, x = x0 + (i + 0.5) * CS, z = z0 + (j + 0.5) * CS;
      if (!inZone(x, z, 0.6)) { blocked[k] = 1; continue; }
      const f = map.floorAt(x, z);
      floor[k] = isFinite(f) ? f : 0;
      if (floor[k] < map.sea(x, z) + 0.25) blocked[k] = 1;
    }
    if (map.cliffs) {
      // a step of more than ~0.8 m between neighbouring cells. On the island's
      // slopes the cell itself goes; on built floors ("low") the one at the foot
      // of the step goes, so a deck is walked right up to its edge and a stair
      // one cell wide stays a stair
      const low = map.cliffs === "low";
      const step = function (k, n) {
        const d = floor[k] - floor[n]; if (Math.abs(d) <= 0.8) return;
        const at = low ? (d > 0 ? n : k) : k; if (blocked[at] !== 1) blocked[at] = 2;
      };
      for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
        const k = j * w + i; if (blocked[k] === 1) continue;
        if (i + 1 < w) step(k, k + 1);
        if (j + 1 < h) step(k, k + w);
      }
    }
    const cityOn = g.mode === "city";
    const prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    const cols = [];
    // which cells a wall takes. As a rule every one it touches; on a map drawn
    // with real door widths ("tight") the ones whose middle a body cannot stand
    // in, so a 1.2 m door is a way through. (0.1 of slack either side of the
    // middle: with it no wall, however thin, slips between two middles)
    const lo = map.tight ? (v) => Math.ceil(v / CS - 0.6) : (v) => Math.floor(v / CS);
    const hi = map.tight ? (v) => Math.floor(v / CS - 0.4) : (v) => Math.floor(v / CS);
    for (const c of CBZ.colliders || []) {
      if (!c || c.ggDoor || (c._city && !cityOn) || (c._prison && !prisonOn)) continue;
      if (c.maxX < bb.minX - 2 || c.minX > bb.maxX + 2 || c.maxZ < bb.minZ - 2 || c.minZ > bb.maxZ + 2) continue;
      cols.push(c);
      const i0 = Math.max(0, lo(c.minX - BODY_R - x0)), i1 = Math.min(w - 1, hi(c.maxX + BODY_R - x0));
      const j0 = Math.max(0, lo(c.minZ - BODY_R - z0)), j1 = Math.min(h - 1, hi(c.maxZ + BODY_R - z0));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const k = j * w + i;
        if (c.y0 != null && c.y1 != null) {
          const fl = floor[k];
          if (c.y1 <= fl + 0.4 || c.y0 >= fl + 1.9) continue;   // a kerb you step over / a beam you walk under
        }
        blocked[k] = 1;
      }
    }
    // largest connected region (4-neighbour flood)
    const comp = new Int32Array(N).fill(-1);
    const q = new Int32Array(N);
    let best = -1, bestN = 0, id = 0;
    for (let s = 0; s < N; s++) {
      if (blocked[s] || comp[s] >= 0) continue;
      let qh = 0, qt = 0; q[qt++] = s; comp[s] = id; let n = 0;
      while (qh < qt) {
        const k = q[qh++]; n++;
        const i = k % w, j = (k / w) | 0;
        if (i > 0 && !blocked[k - 1] && comp[k - 1] < 0) { comp[k - 1] = id; q[qt++] = k - 1; }
        if (i < w - 1 && !blocked[k + 1] && comp[k + 1] < 0) { comp[k + 1] = id; q[qt++] = k + 1; }
        if (j > 0 && !blocked[k - w] && comp[k - w] < 0) { comp[k - w] = id; q[qt++] = k - w; }
        if (j < h - 1 && !blocked[k + w] && comp[k + w] < 0) { comp[k + w] = id; q[qt++] = k + w; }
      }
      if (n > bestN) { bestN = n; best = id; }
      id++;
    }
    const walk = new Uint8Array(N);
    for (let k = 0; k < N; k++) walk[k] = comp[k] === best ? 1 : 0;
    // clearance: multi-source BFS from every non-walkable cell, capped at 6
    const clear = new Uint8Array(N).fill(6);
    let qh = 0, qt = 0;
    for (let k = 0; k < N; k++) if (!walk[k]) { clear[k] = 0; q[qt++] = k; }
    while (qh < qt) {
      const k = q[qh++], c1 = clear[k] + 1; if (c1 >= 6) continue;
      const i = k % w, j = (k / w) | 0;
      if (i > 0 && clear[k - 1] > c1) { clear[k - 1] = c1; q[qt++] = k - 1; }
      if (i < w - 1 && clear[k + 1] > c1) { clear[k + 1] = c1; q[qt++] = k + 1; }
      if (j > 0 && clear[k - w] > c1) { clear[k - w] = c1; q[qt++] = k - w; }
      if (j < h - 1 && clear[k + w] > c1) { clear[k + w] = c1; q[qt++] = k + w; }
    }
    const open = [];
    for (let k = 0; k < N; k++) if (walk[k] && clear[k] >= 2) open.push(k);
    return {
      x0, z0, w, h, walk, clear, floor, cols, open, cells: bestN, tight: !!map.tight,
      base: walk.slice(), expo: new Float32Array(N).fill(-1), look: new Float32Array(N), out: new Float32Array(N), gap: new Float32Array(N),
      g: new Float32Array(N), from: new Int32Array(N), stamp: new Uint32Array(N), closed: new Uint32Array(N), gen: 0,
      heap: new Int32Array(N), hf: new Float32Array(N),
    };
  }
  /* A WALL THAT COMES AND GOES (a crane's box set down across a lane): the cells
     under it are taken out of the grid, and given back when it is lifted. */
  gg.navBlock = function (x0, x1, z0, z1, on) {
    const N = gg.nav; if (!N) return;
    for (let j = Math.max(0, Math.floor((z0 - N.z0) / CS)); j <= Math.min(N.h - 1, Math.floor((z1 - N.z0) / CS)); j++)
      for (let i = Math.max(0, Math.floor((x0 - N.x0) / CS)); i <= Math.min(N.w - 1, Math.floor((x1 - N.x0) / CS)); i++) {
        const k = j * N.w + i; N.walk[k] = on ? 0 : N.base[k];
      }
    N.rev = (N.rev || 0) + 1;                             // whoever holds a path plans it again
  };
  function cellOf(N, x, z) {
    const i = Math.floor((x - N.x0) / CS), j = Math.floor((z - N.z0) / CS);
    if (i < 0 || j < 0 || i >= N.w || j >= N.h) return -1;
    return j * N.w + i;
  }
  function cellX(N, k) { return N.x0 + ((k % N.w) + 0.5) * CS; }
  function cellZ(N, k) { return N.z0 + (((k / N.w) | 0) + 0.5) * CS; }
  // nearest walkable cell to a point (spiral out to r cells)
  function snapCell(N, x, z, r) {
    const k0 = cellOf(N, x, z);
    if (k0 >= 0 && N.walk[k0]) return k0;
    const ci = Math.floor((x - N.x0) / CS), cj = Math.floor((z - N.z0) / CS);
    for (let d = 1; d <= (r || 6); d++) {
      for (let dj = -d; dj <= d; dj++) for (let di = -d; di <= d; di++) {
        if (Math.max(Math.abs(di), Math.abs(dj)) !== d) continue;
        const i = ci + di, j = cj + dj;
        if (i < 0 || j < 0 || i >= N.w || j >= N.h) continue;
        const k = j * N.w + i;
        if (N.walk[k]) return k;
      }
    }
    return -1;
  }
  // is the straight walk a->b open? (grid DDA through walkable cells)
  function navLine(N, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az, L = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(L / (CS * 0.5)));
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, k = cellOf(N, ax + dx * t, az + dz * t);
      if (k < 0 || !N.walk[k]) return false;
      // (beside a wall on a tight grid only the middle of the cell is known to be free)
      if (N.tight && N.clear[k] <= 1 && Math.abs((cellX(N, k) - ax) * dz - (cellZ(N, k) - az) * dx) > 0.24 * L) return false;
    }
    return true;
  }
  // A* (8-neighbour, no corner cutting, octile heuristic, soft wall cost) +
  // string pulling. Returns [{x,z}...] excluding the start, or null.
  function findPath(N, sx, sz, tx, tz) {
    const s = snapCell(N, sx, sz, 4), t = snapCell(N, tx, tz, 8);
    if (s < 0 || t < 0) return null;
    if (s === t) return [{ x: tx, z: tz }];
    const gen = ++N.gen;
    const W = N.w, heap = N.heap, hf = N.hf;
    let hn = 0;
    const tx0 = t % W, tz0 = (t / W) | 0;
    const H = (k) => { const di = Math.abs((k % W) - tx0), dj = Math.abs(((k / W) | 0) - tz0); return (di + dj) + (1.4142 - 2) * Math.min(di, dj); };
    const push = (k, f) => {
      let i = hn++; heap[i] = k; hf[i] = f;
      while (i > 0) { const p = (i - 1) >> 1; if (hf[p] <= hf[i]) break; const tk = heap[p], tf = hf[p]; heap[p] = heap[i]; hf[p] = hf[i]; heap[i] = tk; hf[i] = tf; i = p; }
    };
    const pop = () => {
      const top = heap[0]; hn--;
      if (hn > 0) {
        heap[0] = heap[hn]; hf[0] = hf[hn];
        let i = 0;
        for (;;) { const l = i * 2 + 1, r = l + 1; let m = i; if (l < hn && hf[l] < hf[m]) m = l; if (r < hn && hf[r] < hf[m]) m = r; if (m === i) break; const tk = heap[m], tf = hf[m]; heap[m] = heap[i]; hf[m] = hf[i]; heap[i] = tk; hf[i] = tf; i = m; }
      }
      return top;
    };
    N.stamp[s] = gen; N.g[s] = 0; N.from[s] = -1;
    push(s, H(s));
    let found = false, exp = 0;
    const DI = [1, -1, 0, 0, 1, 1, -1, -1], DJ = [0, 0, 1, -1, 1, -1, 1, -1];
    while (hn > 0 && exp < 9000) {
      const k = pop();
      if (N.closed[k] === gen) continue;
      N.closed[k] = gen; exp++;
      if (k === t) { found = true; break; }
      const i = k % W, j = (k / W) | 0, gk = N.g[k];
      for (let d = 0; d < 8; d++) {
        const ni = i + DI[d], nj = j + DJ[d];
        if (ni < 0 || nj < 0 || ni >= W || nj >= N.h) continue;
        const nk = nj * W + ni;
        if (!N.walk[nk] || N.closed[nk] === gen) continue;
        if (d >= 4 && (!N.walk[j * W + ni] || !N.walk[nj * W + i])) continue;   // no corner cutting
        const cl = N.clear[nk];
        const step = (d >= 4 ? 1.4142 : 1) + (cl <= 1 ? 1.2 : cl === 2 ? 0.35 : 0);
        const ng = gk + step;
        if (N.stamp[nk] !== gen || ng < N.g[nk]) {
          N.stamp[nk] = gen; N.g[nk] = ng; N.from[nk] = k;
          push(nk, ng + H(nk));
        }
      }
    }
    if (!found) return null;
    const cells = [];
    for (let k = t; k >= 0; k = N.from[k]) { cells.push(k); if (k === s) break; }
    cells.reverse();
    // string-pull: from each anchor, jump to the farthest cell still in a straight open line
    const out = [];
    let ax = sx, az = sz, i = 0;
    while (i < cells.length - 1) {
      let j = cells.length - 1;
      while (j > i + 1 && !navLine(N, ax, az, cellX(N, cells[j]), cellZ(N, cells[j]))) j--;
      const px = j === cells.length - 1 ? tx : cellX(N, cells[j]);
      const pz = j === cells.length - 1 ? tz : cellZ(N, cells[j]);
      out.push({ x: px, z: pz });
      ax = px; az = pz; i = j;
    }
    if (!out.length) out.push({ x: tx, z: tz });
    // the goal itself may sit in a blocked cell (a target hugging a wall): end on the snapped cell
    const last = out[out.length - 1], lk = cellOf(N, last.x, last.z);
    if (lk < 0 || !N.walk[lk]) { last.x = cellX(N, t); last.z = cellZ(N, t); }
    return out;
  }

  // ---- LINE OF SIGHT against the colliders (+ the mesh blockers to fire) ------
  // CBZ.clearLineOfFire only knows CBZ.losBlockers, which the island never
  // registers, so on the island everybody used to see (and shoot) through
  // towers and wrecks. The walk grid's collider list IS the solid world.
  // physics.js's one collider ray (grid-walked, oriented walls exact, y0/y1
  // bands honoured, a box the eye is inside counts): the same boxes the walk
  // grid was built from, plus anything registered since the match began —
  // not a linear scan of a match-start snapshot per sight line.
  const _ggHit = { hit: false, c: null, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
  // (a man is seen, and shot, through a window)
  const noGlass = (c) => !c.isGlass;
  const GG_RAY = { any: true, inside: true, filter: noGlass }, GG_FAR = { inside: true, filter: noGlass };
  function segBlocked(ax, ay, az, bx, by, bz) {
    return !!CBZ.rayColliders(ax, ay, az, bx - ax, by - ay, bz - az, 1, _ggHit, GG_RAY);
  }
  // flat on the floor (knocked down, out cold): his chest is not where it was
  function lying(a) { const c = a.isPlayer ? CBZ.playerChar : a.char, f = c && c.fall; return !!(f && f.on && f.variant !== "kneel" && f.phase !== "getup"); }
  function eyeY(a) { return (a.pos.y || 0) + (lying(a) ? 0.45 : a.isPlayer ? ((CBZ.player && CBZ.player.crouch) ? 1.05 : 1.55) : a.crouch ? 1.02 : 1.5); }
  function chestY(a) { return (a.pos.y || 0) + (lying(a) ? 0.3 : (a.isPlayer ? CBZ.player && CBZ.player.crouch : a.crouch) ? 0.85 : 1.25); }
  /* SIGHT IS CBZ.brain's (systems/brain.js perception); THE WALLS ARE THIS
     MAP'S. The walk grid's collider list is installed as the brain's occlusion
     for the length of a match (startMatch / gungameExit), so the bots' cone,
     the awareness meter and gunshot hearing through a wall all ask the same
     boxes the bullets do. sees() below is the raw eye-to-chest line (no cone,
     no range) that spawn safety, cover and the trigger ask. */
  function ggOcclusion(ox, oy, oz, tx, ty, tz) {
    const N = gg.nav;
    return !!N && segBlocked(ox, oy, oz, tx, ty, tz);
  }
  function sees(a, b) {
    return !BR.perception.occluded(a.pos.x, eyeY(a), a.pos.z, b.pos.x, chestY(b), b.pos.z);
  }
  // ---- spawns -------------------------------------------------------------------
  /* NOBODY COMES BACK INTO A SIGHT. A spawn is a roomy cell no living enemy has
     a line to, head or chest, however far off he stands; away from where people
     are being shot right now; not out in the open (`expo`, how many metres of
     clear ground look at the cell, worked out the first time a cell is asked
     about); near enough to the fight to be in it again. `face` is the way out of
     there: a lane that runs a good way and leans toward the middle, clear to
     either side, and never a wall within 7 m; a cell that has none is not used.
     The first one of a match also looks at something you will know the place by
     (the map's `sights`), so the lights come on over a view. */
  const _probe = { pos: { x: 0, y: 0, z: 0 }, isPlayer: false };
  const trouble = [];                                     // where shots and deaths were: {x, z, t}
  function troubleAt(x, z) { trouble.push({ x, z, t: gg.match ? gg.match.t : 0 }); if (trouble.length > 24) trouble.shift(); }
  gg.troubleAt = troubleAt;
  const RAYS = 24, AHEAD = 7, _run = new Float32Array(RAYS);
  function exposure(N, k) {
    if (N.expo[k] >= 0) return N.expo[k];
    const x = cellX(N, k), z = cellZ(N, k), y = N.floor[k] + 1.45;
    let sum = 0, far = -1;
    for (let i = 0; i < RAYS; i++) {
      const a = (i / RAYS) * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
      const hit = CBZ.rayColliders(x, y, z, dx * 45, 0, dz * 45, 1, _ggHit, GG_FAR), d = hit ? 45 * _ggHit.t : 45;
      _run[i] = d; sum += d; if (d > far) { far = d; N.look[k] = a; }
    }
    // the way out
    const bb = zoneBox(curMap().zone), mid = bb ? Math.atan2((bb.minX + bb.maxX) / 2 - x, (bb.minZ + bb.maxZ) / 2 - z) : 0; let best = -1e9;
    for (let i = 0; i < RAYS; i++) {
      const a = (i / RAYS) * Math.PI * 2, d = _run[i], side = Math.min(_run[(i + 1) % RAYS], _run[(i + RAYS - 1) % RAYS]), gap = Math.min(d, side);
      let q = Math.min(d, 45) * 0.5 + Math.min(side, 14) * 1.2 + 12 * Math.cos(a - mid) - (gap < AHEAD ? 100 - gap * 8 : 0);
      for (let m = 1; m <= 4; m++) { const c = cellOf(N, x + Math.sin(a) * m, z + Math.cos(a) * m); if (c < 0 || !N.walk[c]) { q -= 8 * (5 - m); break; } }   // (and ground to go out on)
      if (q > best) { best = q; N.out[k] = a; N.gap[k] = gap; }
    }
    return (N.expo[k] = sum / RAYS);
  }
  // something to look at from here, straight ahead with room before it: {a: the angle, open: metres of room}, or null
  function sightFrom(x, y, z) {
    const S = curMap().sights ? curMap().sights() : null; if (!S) return null;
    let got = null;
    for (const s of S) {
      const d = Math.hypot(s.x - x, s.z - z); if (d < s.near || d > s.far) continue;
      const a = Math.atan2(s.x - x, s.z - z); let open = 1e9;
      for (const o of [0, -0.12, 0.12, -0.3, 0.3]) { const hit = CBZ.rayColliders(x, y + 1.45, z, Math.sin(a + o) * 30, 0, Math.cos(a + o) * 30, 1, _ggHit, GG_FAR), room = hit ? 30 * _ggHit.t : 30; open = Math.min(open, Math.abs(o) > 0.2 ? room * 2 : room); if (open < AHEAD * 2) break; }
      if (open < AHEAD * 2 || (got && open <= got.open) || segBlocked(x, y + 1.6, z, s.x, s.y, s.z)) continue;
      got = { a, open };
    }
    return got;
  }
  function seenAt(a, x, y, z) {
    const ex = a.pos.x, ey = eyeY(a), ez = a.pos.z;
    return !segBlocked(ex, ey, ez, x, y + 1.25, z) || !segBlocked(ex, ey, ez, x, y + 1.68, z);
  }
  gg.seenAt = seenAt;
  function spawnPoint(self, first) {
    const N = gg.nav;
    if (!N || !N.open.length) {
      const Z = curMap().zone;
      return Z && Z.kind === "circle" ? { x: Z.cx, z: Z.cz, face: 0 } : { x: 0, z: 40, face: 0 };
    }
    const now = gg.match ? gg.match.t : 0;
    let best = null, bestS = -Infinity;
    // 40 looks; if everyone of them is in somebody's sight, 80 more
    for (let n = 0; n < (first ? 320 : 120) && (n < 40 || !best || best.seen || (first && !best.sight)); n++) {
      const k = N.open[(rand() * N.open.length) | 0];
      if (!N.walk[k]) continue;
      const x = cellX(N, k), z = cellZ(N, k), y = N.floor[k];
      if (self !== "player" && CBZ.npcTransitionSafe && !CBZ.npcTransitionSafe(x, z, { minDistance: 12, maxDistance: 1e6 })) continue;
      let dmin = 1e9;
      const dist = (a) => { dmin = Math.min(dmin, Math.hypot(a.pos.x - x, a.pos.z - z)); };
      if (self !== "player" && !CBZ.player.dead) dist(PLAYER_TGT);
      for (const b of gg.bots) if (!b.dead && b !== self) dist(b);
      let score = Math.min(dmin, 34) - Math.max(0, Math.min(dmin, 90) - 48) * 0.25 - exposure(N, k) * 0.55 + rand() * 3;
      if (dmin < 14) score -= 40;
      if (N.gap[k] < AHEAD) score -= 90;
      const view = first ? sightFrom(x, y, z) : null; if (view) score += 45 + Math.min(30, view.open) * 1.5;
      for (const q of trouble) if (now - q.t < 7 && now >= q.t && Math.hypot(q.x - x, q.z - z) < 13) score -= 9;
      if (score <= bestS && best && !best.seen) continue;   // the sight lines are the dear part: only for a place worth it
      let seen = 0;
      if (self !== "player" && !CBZ.player.dead && seenAt(PLAYER_TGT, x, y, z)) seen++;
      for (const b of gg.bots) if (!b.dead && b !== self && seenAt(b, x, y, z)) seen++;
      score -= seen * 200;
      if (score > bestS) {
        bestS = score;
        best = { x, z, seen, face: view ? view.a : N.out[k], sight: !!view };
      }
    }
    if (!best) { const k = N.open[(rand() * N.open.length) | 0]; exposure(N, k); best = { x: cellX(N, k), z: cellZ(N, k), seen: 0, face: N.out[k], sight: false }; }
    return best;
  }

  gg.spawnPoint = spawnPoint;

  // ---- floor handoff ---------------------------------------------------------------
  function mapFloor(x, z) { return curMap().floorAt(x, z); }
  function installFloor() {
    CBZ.registerGroundBase("gungame", mapFloor);
  }

  // ---- THE ZONE EDGE YOU CAN SEE ---------------------------------------------------
  // The island's play zone is a circle over downtown, and clampZone() holds
  // everybody inside it. Before this, that edge was an invisible wall in the
  // middle of a street: you ran into nothing and stopped. Now the edge is a
  // line of temporary site fencing (the 3.5 x 2 m galvanised mesh panels on
  // concrete feet you see around any closed-off block), stood on the real
  // ground where the circle crosses streets and plazas, left out wherever it
  // would pass through a building (the building is already the wall there) or
  // out over the sea. The jail needs none: its zone IS the compound walls.
  // Visual only: it stands 0.5 m outside the clamp, so it never needs a collider.
  // Shared: one merged mesh infill (prison kit's chain-link skin), one
  // instanced tube frame, one instanced foot. Built once per island.
  const FENCE = { group: null, key: "" };
  function fenceSkin(kind, tint, fallback) {
    const K = CBZ.prisonKit;
    if (K && K.skin) { try { return K.skin(kind, tint); } catch (e) {} }
    return fallback();
  }
  function colliderAt(x, z, fl) {
    const cityOn = g.mode === "city";
    const prisonOn = !CBZ.prisonRoot || CBZ.prisonRoot.visible !== false;
    for (const c of CBZ.colliders || []) {
      if (!c || (c._city && !cityOn) || (c._prison && !prisonOn)) continue;
      if (x < c.minX - 0.15 || x > c.maxX + 0.15 || z < c.minZ - 0.15 || z > c.maxZ + 0.15) continue;
      if (c.y0 != null && c.y1 != null && (c.y1 <= fl + 0.4 || c.y0 >= fl + 1.9)) continue;
      return true;
    }
    return false;
  }
  function buildZoneFence() {
    const map = curMap(), Z = map.zone;
    if (map.id !== "island" || !Z || Z.kind !== "circle") return null;
    const key = Z.cx.toFixed(1) + "," + Z.cz.toFixed(1) + "," + Z.r.toFixed(1);
    if (FENCE.group && FENCE.key === key) return FENCE.group;
    disposeZoneFence();
    const R = Z.r + 0.05, PANEL = 3.45, H = 2.0, LIFT = 0.1;
    const n = Math.max(12, Math.round((Math.PI * 2 * R) / PANEL));
    // post points on the circle: their ground, and whether a panel may stand there
    const px = [], pz = [], py = [], ok = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = Z.cx + Math.cos(a) * R, z = Z.cz + Math.sin(a) * R;
      const y = map.floorAt(x, z);
      px.push(x); pz.push(z); py.push(isFinite(y) ? y : 0);
      ok.push(isFinite(y) && y > map.sea(x, z) + 0.25 && !colliderAt(x, z, y));
    }
    const panels = [];
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      if (!ok[i] || !ok[j] || Math.abs(py[i] - py[j]) > 0.7) continue;
      const mx = (px[i] + px[j]) / 2, mz = (pz[i] + pz[j]) / 2;
      const my = map.floorAt(mx, mz);
      if (!isFinite(my) || colliderAt(mx, mz, my) || my < map.sea(mx, mz) + 0.25) continue;
      panels.push([i, j]);
    }
    if (!panels.length) return null;

    const group = new THREE.Group();
    group.name = "gungame-zone-fence";
    // 1. mesh infill: one merged quad per panel, world-metre UVs (2 m tile, 50 mm diamonds)
    const pos = new Float32Array(panels.length * 12), uv = new Float32Array(panels.length * 8);
    const idx = [];
    let along = 0;
    panels.forEach(function (p, k) {
      const i = p[0], j = p[1];
      const L = Math.hypot(px[j] - px[i], pz[j] - pz[i]);
      const yi = py[i] + LIFT, yj = py[j] + LIFT;
      const v = [px[i], yi + 0.04, pz[i], px[j], yj + 0.04, pz[j], px[j], yj + H - 0.04, pz[j], px[i], yi + H - 0.04, pz[i]];
      pos.set(v, k * 12);
      uv.set([along / 2, 0, (along + L) / 2, 0, (along + L) / 2, H / 2, along / 2, H / 2], k * 8);
      along += L + 0.37;   // panels do not share a mesh phase
      const b = k * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const infill = new THREE.BufferGeometry();
    infill.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    infill.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    infill.setIndex(idx);
    infill.computeVertexNormals();
    const meshMat = fenceSkin("chainlink", 0xb3bac1, function () {
      return new THREE.MeshStandardMaterial({ color: 0xb3bac1, metalness: 0.7, roughness: 0.45, transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false });
    });
    const infillMesh = new THREE.Mesh(infill, meshMat);
    infillMesh.castShadow = false; infillMesh.receiveShadow = false;
    group.add(infillMesh);

    // 2. the frame: a 40 mm galvanised tube round each panel (two stiles, top
    //    and bottom rail) plus a coupler clamp where two panels meet
    const tubeGeo = new THREE.CylinderGeometry(0.02, 0.02, 1, 6, 1, true);
    const galv = fenceSkin("galv", 0xa7afb7, function () { return new THREE.MeshStandardMaterial({ color: 0xa7afb7, metalness: 0.7, roughness: 0.42 }); });
    const tubes = new THREE.InstancedMesh(tubeGeo, galv, panels.length * 4);
    const up = new THREE.Vector3(0, 1, 0), A = new THREE.Vector3(), B = new THREE.Vector3(), d = new THREE.Vector3();
    const q = new THREE.Quaternion(), s = new THREE.Vector3(), m = new THREE.Matrix4();
    let t = 0;
    const tube = function (ax, ay, az, bx, by, bz) {
      A.set(ax, ay, az); B.set(bx, by, bz);
      d.subVectors(B, A); const len = d.length(); d.divideScalar(len || 1);
      q.setFromUnitVectors(up, d);
      s.set(1, len, 1);
      m.compose(A.add(B).multiplyScalar(0.5), q, s);
      tubes.setMatrixAt(t++, m);
    };
    // 3. feet: a cast concrete block per post, 0.62 x 0.14 x 0.2, across the line
    const footGeo = new THREE.BoxGeometry(0.2, 0.14, 0.62);
    const conc = fenceSkin("concrete", 0x8f8b84, function () { return new THREE.MeshStandardMaterial({ color: 0x8f8b84, roughness: 0.92 }); });
    const usedPosts = [];
    panels.forEach(function (p) {
      const i = p[0], j = p[1];
      // the stiles sit 0.06 m in from the panel ends so neighbours clamp side by side
      const ux = (px[j] - px[i]), uz = (pz[j] - pz[i]), L = Math.hypot(ux, uz) || 1;
      const ex = ux / L * 0.06, ez = uz / L * 0.06;
      const ax = px[i] + ex, az = pz[i] + ez, bx = px[j] - ex, bz = pz[j] - ez;
      const ya = py[i] + LIFT, yb = py[j] + LIFT;
      tube(ax, ya, az, ax, ya + H, az);
      tube(bx, yb, bz, bx, yb + H, bz);
      tube(ax, ya + H - 0.02, az, bx, yb + H - 0.02, bz);
      tube(ax, ya + 0.03, az, bx, yb + 0.03, bz);
      if (usedPosts.indexOf(i) < 0) usedPosts.push(i);
      if (usedPosts.indexOf(j) < 0) usedPosts.push(j);
    });
    tubes.count = t;
    tubes.instanceMatrix.needsUpdate = true;
    tubes.castShadow = true; tubes.receiveShadow = false;
    tubes.frustumCulled = false;   // r128 culls an InstancedMesh by its ONE unit tube at the origin
    group.add(tubes);
    const feet = new THREE.InstancedMesh(footGeo, conc, usedPosts.length);
    const e = new THREE.Euler();
    usedPosts.forEach(function (i, k) {
      const a = Math.atan2(pz[i] - Z.cz, px[i] - Z.cx);   // long axis across the fence line
      e.set(0, -a + Math.PI / 2, 0);
      q.setFromEuler(e);
      A.set(px[i], py[i] + 0.07 - 0.015, pz[i]);          // seated, a hair into the ground
      s.set(1, 1, 1);
      m.compose(A, q, s);
      feet.setMatrixAt(k, m);
    });
    feet.instanceMatrix.needsUpdate = true;
    feet.castShadow = true; feet.receiveShadow = true;
    feet.frustumCulled = false;
    group.add(feet);

    group.userData.panels = panels.length;
    group.userData.posts = usedPosts.length;
    FENCE.group = group; FENCE.key = key;
    return group;
  }
  function showZoneFence(on) {
    if (on && !FENCE.group) { try { buildZoneFence(); } catch (e) { console.error("[gungame fence]", e); } }
    const G = FENCE.group;
    if (!G) return;
    if (on) { if (!G.parent && CBZ.scene) CBZ.scene.add(G); G.visible = true; }
    else { G.visible = false; if (G.parent) G.parent.remove(G); }
  }
  function disposeZoneFence() {
    const G = FENCE.group;
    if (!G) return;
    if (G.parent) G.parent.remove(G);
    // materials are the prison kit's shared skins: only our geometry goes
    G.traverse(function (o) { if (o.geometry && o.geometry.dispose) o.geometry.dispose(); });
    FENCE.group = null; FENCE.key = "";
  }

  // ---- DROPPED GUNS ----------------------------------------------------------------------
  // A man shot dead lets go of his gun. It used to stay glued in the ragdoll's
  // fist until he respawned. Now the real held model leaves the hand on the
  // shared weapon body (systems/actorweapons.js: it clatters, bounces and
  // settles flat on a side, clear of the corpse) and lies where he fell. Not a
  // pickup: in a gun game the ladder hands you your gun. Litter is capped; the
  // oldest gun leaves first, and a new match starts on clean ground.
  const DROP_CAP = 8;
  const drops = [];
  function dropBotGun(b, fromX, fromZ) {
    const prop = b._weaponProp;
    const WP = CBZ.weaponPhysics;
    if (!prop || !prop.parent || prop.visible === false || !WP || !WP.drop) return;
    const root = curMap().root() || CBZ.scene;
    try {
      root.attach(prop);                   // keeps the world pose it had in the hand
      b._weaponProp = null; b._weaponPropId = null;   // he is armed afresh on respawn
      let dx = b.pos.x - (fromX != null ? fromX : b.pos.x - 1), dz = b.pos.z - (fromZ != null ? fromZ : b.pos.z);
      const dl = Math.hypot(dx, dz) || 1; dx /= dl; dz /= dl;
      const sp = 0.8 + rand() * 1.4, side = rand() * 1.2 - 0.6;
      WP.drop(prop, {
        vx: dx * sp - dz * side, vy: 1.2 + rand() * 1.2, vz: dz * sp + dx * side,
        source: "gungame-death", sound: "shell", corpseCollision: true,
      });
      drops.push(prop); b._dropped = prop;
      CBZ.unseenThin(drops, DROP_CAP, function (o) { return o.parent && o; }, disposeDrop);
    } catch (e) { console.error("[gungame drop]", e); }
  }
  function disposeDrop(prop) {
    if (!prop) return;
    const WP = CBZ.weaponPhysics;
    if (WP && WP.release) { try { WP.release(prop); } catch (e) {} }
    if (prop.parent) prop.parent.remove(prop);
    prop.traverse(function (o) { if (o.geometry && o.geometry.dispose && !o.geometry._shared) o.geometry.dispose(); });
  }
  function clearDrops() {
    while (drops.length) disposeDrop(drops.pop());
    if (CBZ.fpsDeathDropReset) { try { CBZ.fpsDeathDropReset(); } catch (e) {} }
  }

  // ---- prison cast parking ---------------------------------------------------------
  function hidePrisonCast() {
    restorePrisonCast();
    const park = (a) => {
      if (!a || a._ggBot || !a.group || a.group.visible === false) return;
      a.group.visible = false;
      gg.hiddenCast.push(a);
    };
    for (const n of CBZ.npcs || []) park(n);
    for (const gd of CBZ.guards || []) park(gd);
  }
  function restorePrisonCast() {
    for (const a of gg.hiddenCast) if (a && a.group && !a.escaped) a.group.visible = true;
    gg.hiddenCast.length = 0;
  }

  // ---- bots ---------------------------------------------------------------------------
  // THE OPPONENTS ARE modes/gungame_bots.js (gg.ai): who they are, what they
  // notice, how they aim, move and show it. This file puts them on the map,
  // counts their rungs and says when they are dead.
  const MV = CBZ.moves;
  const PLAYER_TGT = {
    isPlayer: true, name: "You",
    get pos() { return CBZ.player.pos; },
    get dead() { return CBZ.player.dead; },
    get group() { return CBZ.playerChar && CBZ.playerChar.group; },
    get rung() { return gg.playerRung; },
    // what the bots' awareness meter reads off a target (brain.awareness)
    get crouch() { return !!CBZ.player.crouch; },
    get speed() { return playerSpeed; },
  };
  gg.playerTarget = PLAYER_TGT;

  function spawnBots(n) {
    const root = curMap().root() || CBZ.scene;
    gg.ai.deal(n);
    for (let i = 0; i < n; i++) {
      const p = spawnPoint(null);
      const b = gg.ai.make(i, p.x, p.z);
      b.group.rotation.y = p.face;
      root.add(b.group);
      gg.bots.push(b);
      BR.register(b, "gg_bot", { game: "gungame", faction: "ffa", personality: gg.ai.personality(b) });
      CBZ.bots.push(b);   // grapple.js's shared body physics steps CBZ.bots in every non-escape mode
      CBZ.npcs.push(b);   // fpsmode's non-city bullet/punch scan reads CBZ.npcs
      gg.ai.arm(b);
    }
  }
  function despawnBots() {
    for (const b of gg.bots) {
      if (!b.group) continue;
      // pooled armour goes back to its pool BEFORE the rig is disposed
      if (b._armorMeshes && CBZ.cityArmorDressPed) { try { CBZ.cityArmorDressPed(b, []); } catch (e) {} }
      if (b.group.parent) b.group.parent.remove(b.group);
      b.group.traverse(function (o) {
        if (o.geometry && !o.geometry._shared && o.geometry.dispose) try { o.geometry.dispose(); } catch (e) {}
        if (o.material) {
          const m = o.material;
          if (Array.isArray(m)) m.forEach((x) => x && !x._shared && x.dispose && x.dispose());
          else if (!m._shared && m.dispose) try { m.dispose(); } catch (e) {}
        }
      });
      BR.unregister(b); BR.memory.forget(b);
      let i = CBZ.bots.indexOf(b); if (i >= 0) CBZ.bots.splice(i, 1);
      i = CBZ.npcs.indexOf(b); if (i >= 0) CBZ.npcs.splice(i, 1);
    }
    gg.bots.length = 0;
    if (CBZ.corpses) CBZ.corpses.clear("gungame");   // the match is over: its dead go with it
  }
  /* THE BODY STAYS WHERE HE FELL. A respawn used to teleport the same rig
     to a spawn point, so the man you shot vanished off the floor three seconds
     later. Now the dead rig is handed to the corpse keeper (it lies there under
     the corpse law: never on screen, never within 60 m, oldest first past the
     cap) and the bot comes back in a fresh body of the same look. */
  function freshBody(b) {
    if (!CBZ.corpses || !b.char || !b._lookOpts) return false;
    const root = curMap().root() || CBZ.scene;
    CBZ.corpses.keep(b, { tag: "gungame" });
    if (b._weaponProp && b._weaponProp.parent) b._weaponProp.parent.remove(b._weaponProp);
    b._weaponProp = null; b._weaponPropId = null;
    b._armorMeshes = null;                           // they lie on the corpse now
    const ch = CBZ.makeCharacter(b._lookOpts);
    b.char = ch; b.group = ch.group; b.pos = ch.group.position;
    b._phys = null; b._mv = null;
    root.add(ch.group);
    gg.ai.dress(b);
    return true;
  }
  function respawnBot(b) {
    const p = spawnPoint(b);
    // his body is gone from where he fell: the gun beside it has nothing left
    // to rest against, and stops measuring itself against everybody every frame
    const old = b._dropped && b._dropped.userData && b._dropped.userData.weaponBody; if (old) old.corpseCollision = false; b._dropped = null;
    freshBody(b);
    b.dead = false; b.hp = 100; b._hpSeen = 100; b.ko = 0; b.respawnT = 0;
    if (CBZ.vitals) CBZ.vitals.reset(b);          // a fresh body: no bleeds, no daze
    b.pos.set(p.x, mapFloor(p.x, p.z), p.z);
    b.lastX = p.x; b.lastZ = p.z;
    b.group.rotation.set(0, p.face, 0);
    MV.reset(MV.motor(b), b.pos);
    if (b._phys) { b._phys.down = 0; b._phys.air = false; b._phys.kx = 0; b._phys.kz = 0; b._phys.heldBy = null; }
    b.spawnT = 1.2;
    gg.ai.reset(b);
    if (b.group && !b.group.parent) (curMap().root() || CBZ.scene).add(b.group);
    gg.ai.arm(b);
  }

  // ---- who killed whom --------------------------------------------------------------
  function resolveKiller(k) {
    if (!k) return null;
    if (k === "player" || k === CBZ.player || k === PLAYER_TGT) return "player";
    if (k.group && CBZ.playerChar && k.group === CBZ.playerChar.group) return "player";
    if (k._ggBot) return k;
    return null;
  }
  function killerWeaponName(kRec) {
    const r = kRec === "player" ? rungAt(gg.playerRung) : rungAt(kRec.rung);
    return r.melee ? "fists" : (r.name || r.id).toLowerCase();
  }
  function nameOf(kRec) { return kRec === "player" ? "You" : (kRec ? kRec.name : ""); }

  // the last man down, who did it, and what each had in his hand (for the picture of it: modes/gungame_match.js)
  function fell(who, by) {
    const gun = (w) => { if (!w) return null; if (w !== "player") return w.armed && w.weapon || null; const r = rungAt(gg.playerRung); return r.melee ? null : r.id; };
    gg.lastFall = { who, by, gun: gun(who), byGun: gun(by) };
  }

  // ---- deaths (bots) ------------------------------------------------------------------
  // cause "melee" = a humiliation: the victim drops a rung (gun game's knife rule).
  function botDeath(b, killer, cause, headshot, shot) {
    if (!b || b.dead) return;
    const kRec = resolveKiller(killer);
    gg.ai.died(b, kRec === "player" ? PLAYER_TGT : kRec);
    b.dead = true; b.hp = 0; b.ko = 0; b.deaths++;
    troubleAt(b.pos.x, b.pos.z);
    b.respawnT = Math.max(1, +CBZ.CONFIG.GUNGAME_RESPAWN_SEC || 3);
    fell(b, kRec);
    const melee = cause === "melee" || cause === "fists";
    const humiliate = melee;
    let label = cause || (kRec ? killerWeaponName(kRec) : "crossfire");
    if (melee && kRec) {
      const kr = kRec === "player" ? rungAt(gg.playerRung) : rungAt(kRec.rung);
      label = kr.melee ? "fists" : "gun butt";
    }
    const kp = kRec === "player" ? CBZ.player.pos : (kRec ? kRec.pos : null);
    dropBotGun(b, kp ? kp.x : null, kp ? kp.z : null);
    // HE FALLS, HE IS NOT LAUNCHED: the one collapse (systems/bodyfall.js via
    // grapple's knockdown), along the round, legs first, with the speed he was
    // running at still in him. `shot` is what killed him (the part it hit, its
    // line, its weight, how far it came), so a round in the leg, one in the
    // chest on the run and one in the head are three different falls.
    if (CBZ.body) {
      const m = b._mv, fall = { cause: melee ? "beaten" : "shot", vx: m ? m.vx || 0 : 0, vz: m ? m.vz || 0 : 0 };
      if (shot && !melee) { fall.zone = shot.head || headshot ? "head" : shot.zone === "gut" ? "torso" : shot.zone || null; fall.cal = shot.cal || 1; fall.wkey = shot.wkey || ""; fall.dist = shot.dist; fall.point = shot.point || null; }
      else if (!melee) { fall.cal = 1; if (headshot) fall.zone = "head"; }
      const line = shot && shot.dir ? { x: shot.dir.x, z: shot.dir.z } : shot && shot.dirX != null ? { x: shot.dirX, z: shot.dirZ } : null;
      if (kp || line) CBZ.body.knockdown(b, { fromX: kp ? kp.x : 0, fromZ: kp ? kp.z : 0, dir: line, force: 6 + rand() * 3, t: 9999, fall: fall });
      else {
        const yw = b.group ? b.group.rotation.y : 0;
        CBZ.body.knockdown(b, { dir: { x: -Math.sin(yw), z: -Math.cos(yw) }, force: 1, t: 9999 });
      }
    }
    if (CBZ.gore) {
      const gdir = kp ? { x: b.pos.x - kp.x, z: b.pos.z - kp.z } : null;
      CBZ.gore(b.pos.x, b.pos.y + 1.0, b.pos.z, {
        actor: b, dir: gdir, amount: melee ? 0.55 : (headshot ? 1.3 : 1.0),
        head: !!headshot, melee: melee ? "blunt" : undefined,
        cause: melee ? "beaten" : (headshot ? "headshot" : "shot"),
        cloth: b.outfit, skin: b.skin,
      });
    }
    if (CBZ.cityKillFeed) CBZ.cityKillFeed(nameOf(kRec), b.name, label);
    // humiliation: the victim loses a rung
    if (humiliate && b.rung > 0 && kRec) { b.rung--; b.rungKills = 0; }
    if (kRec === "player") {
      emit("kill", { victim: b.name, weapon: label, melee: melee, headshot: !!headshot });
      advancePlayer();
    } else if (kRec) { gg.ai.scored(kRec, b); advanceBot(kRec); }
  }

  // ---- deaths (player) -------------------------------------------------------------
  // No WASTED flow and no permadeath: an arena death is a 3 s respawn with the
  // camera turned on whoever did it.
  function playerDeath(byBot, cause) {
    if (CBZ.player.dead) return;
    CBZ.player.dead = true;
    CBZ.player.hp = 0;
    fell("player", byBot || null);
    gg.playerDeaths++;
    gg.respawnT = Math.max(1, +CBZ.CONFIG.GUNGAME_RESPAWN_SEC || 3);
    const melee = cause === "melee" || cause === "fists";
    const weapon = melee ? (byBot && rungAt(byBot.rung).melee ? "fists" : "gun butt") : (cause || "gunfire");
    gg.killer = byBot ? { name: byBot.name, weapon: weapon, bot: byBot } : null;
    // a shot man falls, he is not launched (it was 4 to 6 m/s straight up): the
    // one collapse, along the round (systems/physics.js, bodyfall.js)
    const a = byBot ? Math.atan2(CBZ.player.pos.z - byBot.pos.z, CBZ.player.pos.x - byBot.pos.x) : rand() * 6.28;
    CBZ.player._death = { vx: 0, vz: 0, vy: 0, t: 0, landed: false, seed: rand() * 6.28,
      dir: { x: Math.cos(a), z: Math.sin(a) }, cause: melee ? "beaten" : "shot", fall: melee ? {} : { cal: 1 } };
    if (CBZ.player._phys) { CBZ.player._phys.air = false; CBZ.player._phys.down = 0; CBZ.player._phys.kx = CBZ.player._phys.kz = 0; }
    if (CBZ.fpsApplyView) CBZ.fpsApplyView(false);   // the death cam takes the lens
    // your gun leaves your hand too, and lies where you fell (fpsmode's shared drop)
    if (CBZ.fpsDeathDrop) { try { CBZ.fpsDeathDrop(); } catch (e) {} }
    if (CBZ.gore && CBZ.player && CBZ.player.pos) {
      const pdir = byBot && byBot.pos ? { x: CBZ.player.pos.x - byBot.pos.x, z: CBZ.player.pos.z - byBot.pos.z } : null;
      CBZ.gore(CBZ.player.pos.x, CBZ.player.pos.y + 1.0, CBZ.player.pos.z, {
        actor: CBZ.playerActor ? CBZ.playerActor() : null, dir: pdir,
        amount: melee ? 0.65 : 1.05, melee: melee ? "blunt" : undefined,
        cause: melee ? "beaten" : "shot", player: true,
      });
    }
    if (CBZ.shake) CBZ.shake(1.0);
    if (CBZ.sfx) CBZ.sfx("ko");
    if (CBZ.doSlowmo) CBZ.doSlowmo(0.4);
    if (CBZ.cityKillFeed) CBZ.cityKillFeed(byBot ? byBot.name : "", "You", weapon, { you: true });
    emit("death", { by: byBot ? byBot.name : "", weapon: weapon });
    if (melee && byBot && gg.playerRung > 0) {
      gg.playerRung--; gg.playerRungKills = 0;
      emit("demote", { rung: gg.playerRung, by: byBot.name });
    }
    if (byBot && byBot._ggBot) { gg.ai.scored(byBot, PLAYER_TGT); advanceBot(byBot); }
  }
  function respawnPlayer() {
    const p = spawnPoint("player");
    reviveAt(p.x, p.z, p.face);
    gg.spawnProtectT = 2.0;
    gg.killer = null;
    grantPlayerRung();
    if (CBZ.fpsReady) CBZ.fpsReady();
    emit("respawn", {});
  }
  function reviveAt(x, z, face) {
    CBZ.player.pos.set(x, mapFloor(x, z), z);
    CBZ.player.vy = 0; CBZ.player.grounded = true;
    CBZ.player.hp = 100; CBZ.player.dead = false; CBZ.player.ko = 0; CBZ.player.stun = 0;
    CBZ.player._death = null;
    if (CBZ.vitals) CBZ.vitals.reset(CBZ.player);
    if (CBZ.player._phys) { CBZ.player._phys.air = false; CBZ.player._phys.down = 0; CBZ.player._phys.kx = CBZ.player._phys.kz = 0; }
    CBZ.player.stamina = (CBZ.SURV && CBZ.SURV.staminaMax) || 100;
    CBZ.playerChar.group.position.copy(CBZ.player.pos);
    CBZ.playerChar.group.rotation.set(0, face, 0);
    CBZ.playerChar.group.scale.y = 1;
    if (CBZ.cam) { CBZ.cam.yaw = face + Math.PI; CBZ.cam.pitch = 0.04; }
    if (CBZ.fps) CBZ.fps.fp = -0.04;
    _ppx = x; _ppz = z; playerSpeed = 0;          // (put there, not run there: the bots aim by your speed)
  }

  // ---- rung advancement -------------------------------------------------------------
  // A rung advance is a FULL HEAL and a fresh gun: it keeps a hot streak hot.
  function grantPlayerRung() {
    const r = rungAt(gg.playerRung);
    if (CBZ.resetWeaponInventory) CBZ.resetWeaponInventory();
    if (!r.melee && CBZ.unlockWeapon) CBZ.unlockWeapon(r.id, { select: true });
    if (CBZ.fpsResetWeapons) CBZ.fpsResetWeapons();
    // the camera follows the rung on its own: a gun is first person, the
    // bare-fists rung third (CBZ.viewForHands)
  }
  function advancePlayer() {
    if (!gg.match || gg.match.over) return;
    gg.playerKills++;
    gg.playerRungKills++;
    if (gg.playerRungKills < rungNeed(gg.playerRung)) return;
    if (gg.playerRung >= ladder().length - 1) { matchWon("player"); return; }
    gg.playerRung++;
    gg.playerRungKills = 0;
    CBZ.player.hp = 100;
    // the old gun goes, out of the hand and onto the floor; the next one comes
    // up and is made ready (fpsmode.js). Nothing says so: you see it
    if (CBZ.fpsTossGun) CBZ.fpsTossGun();
    grantPlayerRung();
    if (CBZ.fpsReady) CBZ.fpsReady();
    const r = rungAt(gg.playerRung);
    emit("promote", { rung: gg.playerRung, weaponId: r.id, label: rungLabel(r) });
    if (r.melee) emit("final", { name: "You", you: true });
  }
  function advanceBot(b) {
    if (!gg.match || gg.match.over || !b || !b._ggBot) return;
    b.kills++;
    b.rungKills++;
    if (b.rungKills < rungNeed(b.rung)) return;
    if (b.rung >= ladder().length - 1) { matchWon(b); return; }
    b.rung++;
    b.rungKills = 0;
    b.hp = 100; b._hpSeen = 100;
    gg.ai.arm(b, true);
    if (rungAt(b.rung).melee) {
      emit("final", { name: b.name, you: false });
      if (!CBZ.ggMatch && CBZ.sfx) CBZ.sfx("alarm");
    }
  }

  // ---- match end ------------------------------------------------------------------
  function matchWon(who) {
    if (!gg.match || gg.match.over) return;
    gg.match.over = true;
    gg.winner = who === "player" ? "You" : who.name;
    emit("matchend", { win: who === "player", winner: gg.winner, who: who });
    if (!CBZ.ggMatch) gg.finish(who === "player");       // (it shows the winner first: modes/gungame_match.js)
  }
  gg.finish = function (win) {
    if (win) { if (CBZ.winGame) CBZ.winGame("gungame"); }
    else if (CBZ.loseGame) CBZ.loseGame("outgunned");
  };
  /* THE END PUTS PEOPLE SOMEWHERE (modes/gungame_match.js): on his feet, whole,
     there, facing that way. */
  gg.standBot = function (b, x, y, z, yaw) {
    if (b.dead || floored(b)) freshBody(b);
    b.dead = false; b.hp = 100; b._hpSeen = 100; b.ko = 0; b.speed = 0; b.foe = null; b.foeSeen = false;
    if (CBZ.vitals) CBZ.vitals.reset(b);
    b.pos.set(x, y, z); b.group.rotation.set(0, yaw, 0); b.group.visible = true;
    if (!b.group.parent) (curMap().root() || CBZ.scene).add(b.group);
    MV.reset(MV.motor(b), b.pos);
    if (b._phys) { b._phys.down = 0; b._phys.air = false; b._phys.kx = b._phys.kz = 0; b._phys.heldBy = null; }
    b.armed = false; b.weapon = null; if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(b);
  };
  gg.standPlayer = function () { if (CBZ.player.dead) reviveAt(CBZ.player.pos.x, CBZ.player.pos.z, CBZ.playerChar.group.rotation.y); if (CBZ.resetWeaponInventory) CBZ.resetWeaponInventory(); };
  // the floor here if a man can stand here, else null; the nearest cell with r clear metres round it
  gg.floorIf = function (x, z) { const N = gg.nav, k = N ? cellOf(N, x, z) : -1; return k >= 0 && N.walk[k] ? mapFloor(x, z) : null; };
  gg.roomNear = function (x, z, r) {
    const N = gg.nav; let best = null, bd = 1e9;
    if (N) for (const k of N.open) { if (!N.walk[k] || N.clear[k] < r) continue; const cx = cellX(N, k), cz = cellZ(N, k), d = (cx - x) * (cx - x) + (cz - z) * (cz - z); if (d < bd) { bd = d; best = { x: cx, z: cz, y: N.floor[k] }; } }
    return best || { x, z, y: mapFloor(x, z) };
  };

  function standings() {
    const rows = [{ name: "You", you: true, rung: gg.playerRung, kills: gg.playerKills }];
    for (const b of gg.bots) rows.push({ name: b.name, rung: b.rung, kills: b.kills });
    rows.sort((a, c) => (c.rung - a.rung) || (c.kills - a.kills));
    return rows;
  }
  CBZ.gungameStandings = standings;

  // Fills the SHARED survival result cards (state.js shows #survwin/#survlose
  // for this mode too); state.js's fillSurvResult restores what we relabel.
  function setText(id, v) { const e = document.getElementById(id); if (e) e.textContent = v; }
  function setLabelAfter(id, v) { const e = document.getElementById(id); if (e && e.nextElementSibling) e.nextElementSibling.textContent = v; }
  CBZ.gungameFillResult = function (win) {
    const rows = standings();
    const L = ladder().length;
    const time = CBZ.fmtTime ? CBZ.fmtTime(gg.match ? gg.match.t : g.elapsed) : "--";
    if (win) {
      const box = document.getElementById("survwin");
      if (box) {
        const logo = box.querySelector(".logo"); if (logo) logo.textContent = "LADDER COMPLETE";
      }
      setText("swPlace", "#1"); setText("swTotal", "of " + rows.length);
      setText("swTime", time); setLabelAfter("swTime", "Match time");
      setText("swDis", gg.playerKills); setLabelAfter("swDis", "Kills");
    } else {
      let place = 1;
      for (let i = 0; i < rows.length; i++) if (rows[i].you) { place = i + 1; break; }
      const box = document.getElementById("survlose");
      if (box) {
        const logo = box.querySelector(".logo"); if (logo) logo.textContent = "OUTGUNNED";
        const sub = box.querySelector(".sub");
        if (sub) sub.textContent = (gg.winner || "Somebody") + " finished the ladder. You reached rung " +
          (gg.playerRung + 1) + " of " + L + ", " + rungLabel(rungAt(gg.playerRung));
      }
      setText("slPlace", "#" + place); setText("slTotal", "of " + rows.length);
      setText("slTime", time); setLabelAfter("slTime", "Match time");
      setText("slDis", gg.playerKills); setLabelAfter("slDis", "Kills");
    }
    if (CBZ.gungameResultCard) { try { CBZ.gungameResultCard(win); } catch (e) { console.error("[gungame result]", e); } }
    if (CBZ.ggMatch) CBZ.ggMatch.vote(document.getElementById(win ? "survwin" : "survlose"), win);
  };

  // ---- damage funnel ---------------------------------------------------------------
  // Bot-fired damage lands here; the player's own guns reach bots through
  // fpsmode's gunHit -> CBZ.aiKill (wrapped below).
  function hurt(actor, dmg, imp) {
    if (!actor || dmg <= 0 || g.mode !== "gungame" || !gg.match || gg.match.over) return;
    imp = imp || {};
    if (!imp.sheet && CBZ.riotShield) { dmg *= CBZ.riotShield.against(actor === PLAYER_TGT || actor.isPlayer ? CBZ.player : actor, imp.fromX != null ? imp.fromX : imp.by && imp.by.pos ? imp.by.pos.x : null, imp.fromZ != null ? imp.fromZ : imp.by && imp.by.pos ? imp.by.pos.z : null, imp.cause, imp.by, imp); if (!(dmg > 0)) return; }
    if (actor === PLAYER_TGT || actor === CBZ.player || actor.isPlayer) {
      if (CBZ.player.dead || g.invuln > 0 || gg.spawnProtectT > 0) return;
      const VT = CBZ.vitals;
      if (imp.cause === "melee" && VT) {
        // A FIST DOES NOT EMPTY A HEALTH BAR: it rocks you, and enough of them
        // put you on the floor (systems/vitals.js). Out cold, the next blow
        // is the finish.
        const by = imp.by;
        const st = VT.state(CBZ.player);
        if (st === "ko" || st === "down") { playerDeath(by, "melee"); return; }
        VT.blunt(CBZ.player, { zone: imp.zone || "head", power: imp.power != null ? imp.power : 0.7, weapon: imp.weapon || "fist",
          heavy: !!imp.heavy, by: by || null, dirX: by ? CBZ.player.pos.x - by.pos.x : 0, dirZ: by ? CBZ.player.pos.z - by.pos.z : 0 });
        if (CBZ.shake) CBZ.shake(0.25);
        emit("hurt", { dmg: 0, fromX: by ? by.pos.x : CBZ.player.pos.x, fromZ: by ? by.pos.z : CBZ.player.pos.z, by: by ? by.name : "" });
        return;
      }
      CBZ.player.hp -= dmg;
      if (CBZ.shake) CBZ.shake(Math.min(0.5, 0.08 + dmg * 0.006));
      const by = imp.by;
      emit("hurt", { dmg: dmg, fromX: by ? by.pos.x : (imp.fromX || CBZ.player.pos.x), fromZ: by ? by.pos.z : (imp.fromZ || CBZ.player.pos.z), by: by ? by.name : "" });
      if (CBZ.player.hp <= 0) playerDeath(by, imp.cause);
    } else {
      if (actor.dead) return;
      actor.hp -= dmg;
      actor._hpSeen = actor.hp;
      gg.ai.hit(actor, imp.by, dmg);
      if (actor.hp <= 0) botDeath(actor, imp.by, imp.cause, imp.head, imp.round ? imp : null);
      // a round that did not finish him lands on his rig (CBZ.verbs.shot);
      // a fist's reaction is the strike's own
      else if (imp.cause !== "melee" && imp.by && imp.by.pos && CBZ.verbs && CBZ.verbs.shot) {
        CBZ.verbs.shot(actor, { fromX: imp.by.pos.x, fromZ: imp.by.pos.z, head: !!imp.head, cal: imp.cal || 1, point: imp.point, dir: imp.dir, wkey: imp.wkey, dist: imp.dist });
      }
    }
  }
  gg.hurt = hurt;
  /* A BLAST IN THE ARENA (a drum, a gas bottle): everybody in the open within R
     is hurt by how near he stood; whoever set it off gets the kill. A wall or a
     floor between keeps a man whole. by: "player", a bot, or null. */
  gg.blast = function (x, y, z, R, dmg, by) {
    const byT = by === "player" ? PLAYER_TGT : by;
    const one = function (a) {
      if (a.dead) return;
      const dx = a.pos.x - x, dy = (a.pos.y || 0) + 1 - y, dz = a.pos.z - z, d = Math.hypot(dx, dy, dz); if (d >= R) return;
      if (d > 1.2 && segBlocked(x, y + 0.35, z, a.pos.x, (a.pos.y || 0) + 1.2, a.pos.z)) return;
      const f = 1 - d / R, hit = dmg * f * Math.sqrt(f);
      if (hit > 4) hurt(a, hit, { by: byT === a ? null : byT || null, cause: "explosion", cal: 2, fromX: x, fromZ: z });
      if (!a.dead && !a.isPlayer && hit > 40 && CBZ.body && CBZ.body.knockdown) CBZ.body.knockdown(a, { fromX: x, fromZ: z, force: 5, t: 1.1 });
    };
    one(PLAYER_TGT);
    for (const b of gg.bots) one(b);
    gg.ai.noise(null, x, z, 80, "gunshot");
  };

  // ---- CBZ.aiKill wrap ---------------------------------------------------------------
  // fpsmode's gunHit and combat.js's melee finish a non-city kill through
  // CBZ.aiKill. For a match bot that becomes a GUNGAME death; everything else
  // passes through untouched.
  const prevAiKill = CBZ.aiKill;
  CBZ.aiKill = function (victim, killer, opts) {
    if (victim && victim._ggBot) {
      if (g.mode === "gungame") {
        // a single round from the gun in hand could not have taken what the
        // bot had left unless it found the head
        const w = CBZ.weaponById && CBZ.weaponById(rungAt(gg.playerRung).id);
        const head = !!(w && victim._hpSeen > (w.damage || 30) * 1.05);
        botDeath(victim, killer, opts && opts.melee ? "melee" : (opts && opts.cause), head, opts && opts.shot);
      } else if (!victim.dead) { victim.dead = true; victim.hp = 0; victim.ko = 0; }
      return;
    }
    return prevAiKill ? prevAiKill(victim, killer, opts) : undefined;
  };

  // ---- PLAYER MELEE --------------------------------------------------------------------
  // F (or the fists rung's left click) swings at the bot in front of you. Two
  // clean hits drop a man; a melee kill humiliates him down a rung. The fists
  // rung punches through this path too, so the final rung is a weapon, not a
  // prison scuffle (combat.js's jail punch took six swings to put a bot down).
  // The swing is CBZ.verbs.strike (systems/verbs_strike.js): the blow lands
  // on the frame your fist reaches a bot's jaw, head, ribs or legs, whiffs if
  // he stepped out of it, and never lands through a wall.
  let meleeCD = 0, meleeCombo = 0;
  function meleeCandidates(out) {
    for (const b of gg.bots) if (!b.dead) out.push(b);
    return out;
  }
  function playerMelee(fromClick) {
    if (g.mode !== "gungame" || g.state !== "playing" || !gg.match || gg.match.over) return false;
    if (CBZ.player.dead || meleeCD > 0) return false;
    const V = CBZ.verbs;
    if (!V || !V.strike) return false;
    const fists = rungAt(gg.playerRung).melee;
    const kind = fists ? ((meleeCombo + 1) % 3 === 0 ? "hook" : (meleeCombo + 1) % 2 ? "jab" : "cross") : "hook";
    // square up to where you are looking; the swing finds whoever is there
    const ch = CBZ.playerChar;
    if (ch && CBZ.cam) ch.group.rotation.y = Math.atan2(-Math.sin(CBZ.cam.yaw), -Math.cos(CBZ.cam.yaw));
    const S = V.strike(V.playerActor ? V.playerActor() : PLAYER_TGT, null, {
      kind, heavy: !fists, candidates: meleeCandidates,
      onLand: function (res) { landMelee(res, fists); },
      onWhiff: function () { if (CBZ.sfx) CBZ.sfx("whoosh", { volume: .55 }); },
    });
    if (!S) return false;
    meleeCD = fists ? 0.42 : 0.6;
    gg.spawnProtectT = 0;
    meleeCombo++;
    // the fists viewmodel swings itself when fpsmode's click path gets ok:true;
    // F / touch have to ask for it
    if (fists && !fromClick && CBZ.fpsPunchAnim) CBZ.fpsPunchAnim();
    return true;
  }
  /* A FIST KNOCKS A MAN OUT, IT DOES NOT EMPTY HIM (systems/vitals.js): a
     few clean ones to the jaw put him on the floor, out cold; a man lying
     there is finished by the next blow (and humiliated down a rung). The
     gun butt is a club, so it gets there faster. */
  const STRIKE_WEAPON = { kick: "kick", roundKick: "kick", lowKick: "kick", knee: "knee", elbow: "elbow", headbutt: "headbutt" };
  function landMelee(res, fists) {
    const best = res.target;
    if (!best || best.dead || gg.bots.indexOf(best) < 0) { res.reaction = "none"; return; }
    if (CBZ.sfx) CBZ.sfx("punch");
    best.hurtBy = PLAYER_TGT; best.hurtT = 0;
    const VT = CBZ.vitals;
    if (!VT) {
      best.hp -= (fists ? 52 : 58) * Math.min(1, res.dmgMul + 0.2); best._hpSeen = best.hp;
      if (best.hp <= 0) { res.reaction = "dead"; botDeath(best, "player", "melee"); }
      return;
    }
    if (floored(best)) { res.reaction = "dead"; botDeath(best, "player", "melee"); return; }
    const out = VT.blunt(best, {
      zone: res.zone || "head", power: (res.power != null ? res.power : 0.7) * (res.blocked ? 0.3 : 1),
      weapon: fists ? (STRIKE_WEAPON[res.kind] || "fist") : "blunt", heavy: !fists || !!res.heavy,
      by: CBZ.player, dirX: res.dir ? res.dir.x : 0, dirZ: res.dir ? res.dir.z : 0,
    });
    if (out === "ko") res.reaction = "none";              // vitals already laid him down
    else if (out === "dead") res.reaction = "dead";
    else if (out === "knockdown") res.reaction = "knockdown";
  }
  // on the floor and no threat: knocked out, down bleeding, tased
  function floored(b) {
    const VT = CBZ.vitals;
    if (!VT || b.dead) return false;
    const st = VT.state(b);
    return st === "ko" || st === "tased" || (st === "down" && !!(VT.peek(b) && VT.peek(b).critical));
  }

  /* ---- THE BODY'S SEAM (systems/vitals.js) in this mode ----
     A man vitals puts on the floor goes down in the shared collapse
     (CBZ.body.knockdown -> bodyfall, the same fall a dead bot takes) for as
     long as vitals says, and gets up when it lets him. A death vitals hands
     out (bled out, a round to the head it decided) is a gun-game death with
     the player's credit when he did it. You, knocked out: flat on your back
     for the count — in whatever view your hands give you (armed is first
     person, knocked down or not) — and the next bot to reach you finishes it. */
  if (CBZ.vitals) CBZ.vitals.on("gungame", {
    hold(a, secs, o) {
      if (!CBZ.body || !a || !a._ggBot) return false;
      CBZ.body.knockdown(a, { fromX: o && o.fromX, fromZ: o && o.fromZ, dir: o && (o.dirX || o.dirZ) ? { x: o.dirX || 0, z: o.dirZ || 0 } : null, force: 2.5, t: secs });
      return true;
    },
    rise(a) { const p = a && a._phys; if (p && p.down > 0.05 && !a.dead) p.down = 0.05; return true; },
    kill(a, cause, o) {
      if (!a || !a._ggBot) return false;
      const melee = cause === "beaten to death" || cause === "beaten";
      botDeath(a, (o && o.by) || (a._vt && a._vt.by) || null, melee ? "melee" : cause, cause === "headshot");
      return true;
    },
    playerKill(cause, o) { playerDeath(o && o.by && o.by._ggBot ? o.by : null, cause === "beaten to death" ? "melee" : cause); },
    playerDown(on, o) {
      const P = CBZ.player;
      if (!P || !CBZ.body) return;
      const ph = CBZ.body.phys({ isPlayer: true });
      const s = Math.min((o && o.secs) || 2.5, 3.5);
      if (on) {
        ph.down = Math.max(ph.down, s);
        ph._downEl = 0;
        P.stun = Math.max(P.stun || 0, s);        // no trigger, no legs
      } else {
        if (ph.down > 0.25) ph.down = 0.25;
        if (P.stun > 0.25) P.stun = 0.25;
        P._kdGrace = Math.max(P._kdGrace || 0, 1.8);
      }
    },
  });
  function meleeTick(dt) {
    meleeCD = Math.max(0, meleeCD - dt);
  }
  // combat.js's jail punch took six swings to put a bot down and knew nothing
  // of the ladder: in a match every punch (fists rung click, third-person
  // unarmed, the grapple verb) is this mode's melee
  const prevPunch = CBZ.punch;
  if (prevPunch) {
    CBZ.punch = function () {
      if (g.mode === "gungame" && gg.match) return { ok: playerMelee(true), msg: "" };
      return prevPunch.apply(this, arguments);
    };
  }
  if (CBZ.grapple && CBZ.grapple.punch) {
    const prevGP = CBZ.grapple.punch;
    CBZ.grapple.punch = function () {
      if (g.mode === "gungame" && gg.match) { playerMelee(false); return; }
      return prevGP.apply(this, arguments);
    };
  }
  if (CBZ.melee && CBZ.melee.adapt) {
    CBZ.melee.adapt("gungame", {
      ready() { return g.mode === "gungame" && g.state === "playing" && !!gg.match && !(CBZ.player && CBZ.player.dead); },
      context(c) { c.dist = 1.6; c.down = false; c.cuffed = false; },
      strike(spec) { return !!playerMelee(true, spec); },
      guard(on) { if (CBZ.player) CBZ.player._blocking = on ? 1 : 0; },
    });
  }
  document.addEventListener("mousedown", function (e) {
    if (e.button !== 0 || g.mode !== "gungame" || g.state !== "playing" || !gg.match || !document.pointerLockElement) return;
    if (CBZ.fps && CBZ.fps.active) return;
    if (CBZ.playerArmed && CBZ.playerArmed()) return;
    e.preventDefault();
    if (CBZ.melee && CBZ.melee.trigger) CBZ.melee.trigger(true);
    else playerMelee(true);
  });
  document.addEventListener("mouseup", function (e) {
    if (e.button === 0 && g.mode === "gungame" && CBZ.melee && CBZ.melee.holding && CBZ.melee.holding()) CBZ.melee.trigger(false);
  });
  window.addEventListener("keydown", function (e) {
    if (e.code !== "KeyV" && e.code !== "KeyF") return;
    if (e.repeat || g.mode !== "gungame" || g.state !== "playing") return;
    if (e.code === "KeyF" && CBZ.playerArmed && CBZ.playerArmed() && CBZ.fps && CBZ.fps.active) return;
    const t = e.target; if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    playerMelee(false);
  });
  gg.melee = playerMelee;
  // TOUCH: a gun-game loadout is one gun, so the SWAP button has nothing to
  // swap. In this mode it becomes the melee button (fist icon); a document
  // capture listener gets there before touch.js's own handler.
  let swapSaved = null;
  const FIST_SVG = '<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><path fill="currentColor" d="M6.2 9.4V7.3c0-1 .8-1.8 1.8-1.8s1.8.8 1.8 1.8v-.6c0-1 .8-1.8 1.8-1.8s1.8.8 1.8 1.8v.2c0-1 .8-1.7 1.8-1.7s1.7.8 1.7 1.7v.9c.2-.8.9-1.3 1.7-1.3 1 0 1.7.8 1.7 1.7v5.2c0 3.6-2.9 6.6-6.6 6.6h-1.2c-2.8 0-5.2-1.8-6.1-4.4l-.9-2.5c-.3-.9.1-1.9 1-2.3.8-.3 1.6-.1 2.1.5z"/></svg>';
  function swapButtonIsMelee(on) {
    const b = document.getElementById("tswap");
    if (!b) return;
    if (on && !swapSaved) { swapSaved = { html: b.innerHTML, label: b.getAttribute("aria-label") }; b.innerHTML = FIST_SVG; b.setAttribute("aria-label", "Melee"); }
    else if (!on && swapSaved) { b.innerHTML = swapSaved.html; if (swapSaved.label != null) b.setAttribute("aria-label", swapSaved.label); swapSaved = null; }
  }
  function swapCapture(e) {
    if (g.mode !== "gungame" || !gg.match) return;
    const t = e.target, b = document.getElementById("tswap");
    if (!b || !t || !(t === b || b.contains(t))) return;
    e.stopPropagation(); e.preventDefault();
    b.classList.add("on"); setTimeout(() => b.classList.remove("on"), 110);
    playerMelee(false);
  }
  document.addEventListener("touchstart", swapCapture, { capture: true, passive: false });
  document.addEventListener("mousedown", swapCapture, true);

  // ---- REGENERATION -------------------------------------------------------------
  // Five seconds out of the fight and you heal, the shooter's standard. It is
  // what makes breaking line of sight a real move, for you and for the bots.
  let playerQuietT = 0;
  gg.on("hurt", function () { playerQuietT = 0; });
  function regen(dt) {
    playerQuietT += dt;
    if (!CBZ.player.dead && playerQuietT > 5 && CBZ.player.hp < 100) CBZ.player.hp = Math.min(100, CBZ.player.hp + 14 * dt);
    for (const b of gg.bots) {
      if (!b.dead && b.hurtT > 5 && b.hp < 100) { b.hp = Math.min(100, b.hp + 14 * dt); b._hpSeen = b.hp; }
    }
  }

  // ---- NOISE: gunfire is heard (through CBZ.brain.perception.noise) --------------------
  // Every registered bot inside the radius hears it; through a wall the
  // radius halves (the map's colliders are the brain's occlusion this match).
  // The brain keeps the nearest/newest sound in memory.heard; what a bot makes
  // of it (a place, give or take) is gungame_bots.js ears().
  let lastRounds = -1;
  function playerShotWatch() {
    const f = CBZ.fps; if (!f || !f.rounds) return;
    const n = f.rounds[f.weapon] | 0;
    if (lastRounds >= 0 && n < lastRounds && !CBZ.player.dead) {
      gg.spawnProtectT = 0;                          // firing ends your spawn shield
      gg.ai.noise(PLAYER_TGT, CBZ.player.pos.x, CBZ.player.pos.z, 66, "gunshot");
    }
    lastRounds = n;
  }

  // ---- THE FRAME -----------------------------------------------------------------------
  let lastLeader = null;
  let playerSpeed = 0, _ppx = 0, _ppz = 0;
  CBZ.onUpdate(23.2, function (dt) {
    if (g.mode !== "gungame" || g.state !== "playing" || !gg.match) return;
    if (!gg.match.over && !(gg.match.hold > 0)) gg.match.t += dt;
    meleeTick(dt);
    if (gg.spawnProtectT > 0) gg.spawnProtectT = Math.max(0, gg.spawnProtectT - dt);
    if (!gg.match.over) regen(dt);

    // the player: speed (how plain he is to the bots), shots (noise), the zone fence
    const P = CBZ.player.pos;
    if (dt > 0) playerSpeed = playerSpeed * 0.8 + (Math.hypot(P.x - _ppx, P.z - _ppz) / dt) * 0.2;
    _ppx = P.x; _ppz = P.z;
    gg.playerSpeed = playerSpeed;
    playerShotWatch();
    if (!CBZ.player.dead && !CBZ.player._death) clampZone(P, 0.5);

    // death cam: third person, turned on whoever did it
    if (CBZ.player.dead && gg.killer && gg.killer.bot && CBZ.cam) {
      const k = gg.killer.bot;
      const want = Math.atan2(-(k.pos.x - P.x), -(k.pos.z - P.z));
      CBZ.cam.yaw = CBZ.lerpAngle ? CBZ.lerpAngle(CBZ.cam.yaw, want, 1 - Math.pow(0.02, dt)) : want;
      CBZ.cam.pitch = CBZ.cam.pitch + (0.18 - CBZ.cam.pitch) * Math.min(1, dt * 3);
    }
    if (CBZ.player.dead && gg.respawnT > 0 && !gg.match.over) {
      gg.respawnT -= dt;
      if (gg.respawnT <= 0) respawnPlayer();
    }

    gg.ai.frame(dt);                                 // the nine of them (gungame_bots.js)

    // the race: announce leader changes
    let lead = { name: "You", rung: gg.playerRung, kills: gg.playerKills, you: true };
    for (const b of gg.bots) if (b.rung > lead.rung || (b.rung === lead.rung && b.kills > lead.kills)) lead = { name: b.name, rung: b.rung, kills: b.kills, you: false };
    if (lead.name !== lastLeader && lead.rung > 0) {
      lastLeader = lead.name; gg.leader = lead.name;
      emit("leader", { name: lead.name, rung: lead.rung, you: lead.you });
    }
  });

  // separation — the shared contact solver
  const sepList = [];
  const playerEntry = { pos: null, _p: true, isPlayer: true, r: 0.55 };
  CBZ.onUpdate(26.2, function (dt) {
    if (g.mode !== "gungame" || !gg.match || !CBZ.humanContact) return;
    sepList.length = 0;
    for (let i = 0; i < gg.bots.length; i++) {
      const b = gg.bots[i];
      // (half way over a wall he is the vault's: put back on the floor here, he never got over)
      if (!b.dead && !b._traversal && !(CBZ.body && CBZ.body.busy(b))) sepList.push(b);
    }
    if (!CBZ.player.dead) { playerEntry.pos = CBZ.player.pos; playerEntry.r = CBZ.player.radius || 0.55; sepList.push(playerEntry); }
    CBZ.humanContact.resolve(sepList, dt, {
      mode: "gungame",
      clamp(a) {
        if (CBZ.collide) CBZ.collide(a.pos, a.r || 0.5, a.pos.y, a.pos.y + 1.7);
        if (!a._p) a.pos.y = mapFloor(a.pos.x, a.pos.z) + (a.hopY || 0);
      },
    });
  });

  // ---- what gungame_bots.js stands on (this map, its walk grid, its walls, the funnel) ----
  gg.core = {
    rungAt, mapFloor, clampZone, cellOf, cellX, cellZ, snapCell, navLine, findPath,
    segBlocked, eyeY, chestY, hurt, floored, respawnBot,
  };

  // ---- the light ------------------------------------------------------------------------
  // One time of day per map, held for the whole match (daynight.js advances
  // the clock at order 2; re-pinning just before it keeps it still).
  CBZ.onAlways(1.9, function () {
    if (g.mode !== "gungame" || !gg.match || !CBZ.dayPhase) return;
    const ph = curMap().phase;
    if (ph != null) CBZ.dayPhase(ph);
  });
  // island: survival's onAlways(93) only lights ITS mode; re-aim the sun and
  // widen the shadow box over the island for a gungame match, and restore the
  // escape shadow box once on the way out.
  let islandLit = false;
  CBZ.onAlways(93.6, function () {
    const onIsland = g.mode === "gungame" && curMap().id === "island" && CBZ.surv && CBZ.surv.arena;
    const sun = CBZ.sun;
    if (!onIsland) {
      if (islandLit && sun && sun.shadow) {
        islandLit = false;
        sun.shadow.camera.left = -70; sun.shadow.camera.right = 70;
        sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
        sun.shadow.camera.far = 260;
        if (sun.shadow.camera.updateProjectionMatrix) sun.shadow.camera.updateProjectionMatrix();
      }
      return;
    }
    const A = CBZ.surv.arena;
    if (sun) {
      if (!islandLit && sun.shadow) {
        islandLit = true;
        sun.shadow.camera.left = -132; sun.shadow.camera.right = 132;
        sun.shadow.camera.top = 132; sun.shadow.camera.bottom = -132;
        sun.shadow.camera.far = 420;
        if (sun.shadow.camera.updateProjectionMatrix) sun.shadow.camera.updateProjectionMatrix();
      }
      sun.position.set(A.center.x + 70, 140, A.center.z - 50);
    }
    if (CBZ.sunTarget) CBZ.sunTarget.position.set(A.center.x, 6, A.center.z);
  });

  // ---- title-card map picker -----------------------------------------------------------
  function refreshNote() {
    const note = document.getElementById("gungameMapNote");
    if (!note) return;
    note.textContent = curMap().label + ". " + ladder().length + " rungs, every kill climbs one. A melee kill drops the victim a rung. Win on bare fists.";
  }
  function setMap(id) {
    g.gungameMap = MAPS[id] ? id : "docks";
    const holder = document.getElementById("gungameMapSelect");
    if (holder) Array.from(holder.children).forEach((c) => c.classList.toggle("active", c.dataset.map === g.gungameMap));
    refreshNote();
  }
  CBZ.setGungameMap = setMap;
  function buildMapButtons() {
    const holder = document.getElementById("gungameMapSelect");
    if (!holder || holder.childElementCount) return;
    Object.keys(MAPS).forEach((id) => {
      const m = MAPS[id];
      const b = document.createElement("button");
      b.type = "button";
      b.className = "gg-map-btn" + (g.gungameMap === id ? " active" : "");
      b.dataset.map = id;
      const s = document.createElement("span"); s.textContent = m.label;
      b.appendChild(s);
      b.addEventListener("click", () => setMap(id));
      holder.appendChild(b);
    });
    refreshNote();
  }
  buildMapButtons();
  CBZ.gungameMaps = function () { return Object.keys(MAPS).map((id) => ({ id: id, label: MAPS[id].label })); };

  // ---- the mode descriptor ----------------------------------------------------------------
  function startMatch() {
    const map = curMap();
    if (!map.ensure()) console.error("[gungame] map failed to build:", map.id);
    installFloor();
    if (CBZ.prisonRoot) {
      CBZ.prisonRoot.visible = map.id === "jail";
      if (CBZ.prisonRoot.visible && CBZ.ensurePrisonBatched && document.readyState === "complete") CBZ.ensurePrisonBatched();
    }
    const A = CBZ.surv && CBZ.surv.arena;
    if (A) {
      A.root.visible = map.id === "island";
      if (map.id === "island" && A.reset) { try { A.reset(); } catch (e) { console.error("[gungame arena reset]", e); } }
    }
    if (CBZ.ggDocks) { CBZ.ggDocks.show(map.id === "docks"); CBZ.ggDocks.reset(); }
    if (map.id === "jail") hidePrisonCast(); else restorePrisonCast();
    clearDrops();
    showZoneFence(map.id === "island");
    if (CBZ.fx) CBZ.fx.clear();
    if (CBZ.clearGore) CBZ.clearGore();
    if (CBZ.killFeedReset) CBZ.killFeedReset();
    if (CBZ.clearSpectate) CBZ.clearSpectate();
    g.koLog = g.koLog || {};
    g.kos = g.kos || 0;
    // no sentence follows you into the arena
    g.detection = 0; g.strikeHeatFloor = 0; g.witnessReportT = 0; g.lastKnown = null;
    if (CBZ.releasePlayerCell) { try { CBZ.releasePlayerCell(); } catch (e) {} }
    gg.heatAtStart = g.detection;
    if (map.phase != null && CBZ.dayPhase) CBZ.dayPhase(map.phase);

    despawnBots();
    const C = CBZ.ggCover;
    if (C) C.hide();
    gg.nav = buildNav();
    // the borrowed maps get something to stand behind (modes/gungame_cover.js)
    if (C && map.cover && gg.nav) {
      if (!map.pieces) map.pieces = C.plan(gg.nav, exposure, map.cover);
      if (map.pieces.length) { C.show(map.pieces, map.root() || CBZ.scene, mapFloor); gg.nav = buildNav(); }
    }
    // the brain's walls, for this match: the same collider boxes the rounds hit
    // (cleared in gungameExit; see the contract gap noted on ggOcclusion)
    BR.perception.setOcclusion(ggOcclusion);
    gg.spawnPool = gg.nav ? gg.nav.open.map((k) => ({ x: cellX(gg.nav, k), z: cellZ(gg.nav, k) })) : [];
    gg.playerRung = 0; gg.playerRungKills = 0; gg.playerKills = 0; gg.playerDeaths = 0;
    gg.respawnT = 0; gg.winner = null; gg.killer = null; gg.leader = null; lastLeader = null; gg.lastFall = null;
    gg.match = { t: 0, over: false };
    trouble.length = 0;
    gg.matchesPlayed++;
    // (you first, on a view; then they are kept out of your sight, and not out of
    // the sight of wherever you stood when the last match ended)
    const p = spawnPoint("player", true);
    reviveAt(p.x, p.z, p.face);
    spawnBots(Math.max(1, CBZ.CONFIG.GUNGAME_BOTS | 0));
    lastRounds = -1;
    CBZ.player.sprint = false; CBZ.player.crouch = false;
    CBZ.player.captureState = "normal"; CBZ.player.captureT = 0;
    if (CBZ.playerChar.cuffed) CBZ.playerChar.cuffed = false;
    if (CBZ.player._bandMesh) CBZ.player._bandMesh.visible = false;
    if (CBZ.resetZoom) CBZ.resetZoom();
    gg.spawnProtectT = 2.0;
    grantPlayerRung();
    if (CBZ.fpsApplyView) CBZ.fpsApplyView(true);   // in your own head from the first picture, not flown in to
    if (CBZ.camHandsSnap) CBZ.camHandsSnap();
    if (CBZ.setObjective) CBZ.setObjective("Gun Game on " + map.label + ". Win on bare fists.");
    swapButtonIsMelee(true);
    playerQuietT = 0;
    emit("matchstart", { map: map.id, label: map.label });
  }

  // clean EXIT (state.js calls this whenever setMode leaves gungame)
  CBZ.gungameExit = function () {
    swapButtonIsMelee(false);
    despawnBots();
    clearDrops();
    showZoneFence(false);
    if (CBZ.ggDocks) CBZ.ggDocks.show(false);
    if (CBZ.ggCover) CBZ.ggCover.hide();
    restorePrisonCast();
    gg.match = null;
    gg.respawnT = 0;
    gg.nav = null;
    gg.ai.clear();
    BR.perception.setOcclusion(null);                 // back to the brain's default walls
    CBZ.player._death = null;
    if (CBZ.resetWeaponInventory) CBZ.resetWeaponInventory();
    if (CBZ.fpsResetWeapons) CBZ.fpsResetWeapons();
  };

  CBZ.registerMode("gungame", {
    id: "gungame",
    label: "Gun Game",
    objective: "Pick a map. Everyone starts on the same pistol and every kill climbs one rung of the weapon ladder. A melee kill knocks the victim down a rung. The last rung is bare fists: land that kill and the match is yours.",
    build() { buildMapButtons(); },
    reset() { startMatch(); },
    winStats() {
      return [
        { label: "Rungs", value: ladder().length + "/" + ladder().length },
        { label: "Kills", value: gg.playerKills },
        { label: "Match time", value: CBZ.fmtTime ? CBZ.fmtTime(gg.match ? gg.match.t : g.elapsed) : "--" },
      ];
    },
  });

  // ---- THE URL DOOR, ANSWERED LATE ----------------------------------------------------------
  // state.js reaches a gungame boot (?mode=, START_MODE, the remembered game)
  // before this file registered the mode, so it leaves it pending instead of
  // normalising it to escape. Answer it once, now.
  if (CBZ.gungameBootPending) {
    CBZ.gungameBootPending = false;
    if (g.state !== "playing" && CBZ.setMode) { try { CBZ.setMode("gungame"); } catch (e) { console.error("[gungame boot]", e); } }
  }

  // ---- audit -----------------------------------------------------------------------------------
  CBZ.gungameAudit = function () {
    const L = ladder();
    let alive = 0, listed = 0, leadBot = null, seeing = 0, pathing = 0, stuck = 0;
    for (const b of gg.bots) {
      if (!b.dead) alive++;
      if (b.foeSeen) seeing++;
      if (b.path) pathing++;
      if (b.stuckT > 0.4) stuck++;
      if (!leadBot || b.rung > leadBot.rung || (b.rung === leadBot.rung && b.kills > leadBot.kills)) leadBot = b;
    }
    for (const n of CBZ.npcs || []) if (n && n._ggBot) listed++;
    const leaderR = Math.max(gg.playerRung, leadBot ? leadBot.rung : 0);
    const N = gg.nav;
    return {
      maps: Object.keys(MAPS),
      map: g.gungameMap || "docks",
      rungs: L.length,
      killsPerRung: Math.max(1, CBZ.CONFIG.GUNGAME_KILLS_PER_RUNG | 0),
      bots: gg.bots.length,
      aliveBots: alive,
      npcListed: listed,
      playerRung: gg.playerRung,
      playerKills: gg.playerKills, playerDeaths: gg.playerDeaths,
      leaderRung: leaderR,
      leaderName: leadBot && leadBot.rung > gg.playerRung ? leadBot.name : "You",
      botKills: gg.bots.reduce((s, b) => s + b.kills, 0),
      seeing: seeing, pathing: pathing, stuck: stuck,
      nav: N ? { w: N.w, h: N.h, cells: N.cells, open: N.open.length, cols: N.cols.length } : null,
      matchT: gg.match ? +gg.match.t.toFixed(1) : 0,
      matchesPlayed: gg.matchesPlayed,
      matchOver: !!(gg.match && gg.match.over),
      spawnPool: gg.spawnPool.length,
      hiddenCast: gg.hiddenCast.length,
      zoneFence: FENCE.group && FENCE.group.visible ? { panels: FENCE.group.userData.panels, posts: FENCE.group.userData.posts } : null,
      droppedGuns: drops.length,
      // THE RATCHET (pin at 0): heat that arrived during a match means the
      // prison's wanted machine reached a deathmatch again, whatever the source.
      prisonLeak: (gg.match && g.mode === "gungame")
        ? Math.max(0, Math.round(((g.detection || 0) - gg.heatAtStart) * 100) / 100)
        : 0,
      borrowedWorlds: { jail: CBZ.prisonBuilt ? CBZ.prisonBuilt() : !!CBZ.prisonRoot, island: !!(CBZ.surv && CBZ.surv.built) },
    };
  };
})();
