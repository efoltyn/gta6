/* ============================================================
   systems/gore.js — cinematic, visceral death gore for BOTH games.

   One call, CBZ.gore(x, y, z, opts), throws a layered blood event:
     • BLOOD IN THE AIR shaped by the cause (see THE AIRBORNE BLOOD): a
       round's entry back-spatter and exit spray of real-size drops drawn as
       motion streaks, a short soft mist down the shot line, a blade's heavy
       drops; every drop is swept against
       what is really there and leaves its own mark where it stops: the
       floor, a wall, a door frame, the top of a wall, a sill, a ceiling
     • chunky flying GIBS (limbs/torso, gravity + tumble + settle as debris)
     • GROUND BLOOD IS ONLY WHAT LANDED (see BLOOD COLLECTS WHERE IT LANDS):
       every drop that reaches the floor carries its own volume; drops that
       land on wet blood join it, and a spot that keeps being fed becomes a
       pool whose area is its volume over a film ~1.5 mm deep. Nothing stamps
       a pool. Every land mark is a stain FILTERING the drawn floor, one
       instanced draw call (see BLOOD ON THE GROUND IS A STAIN IN THE FLOOR)
     • WALL BLOOD is nothing but those drops' marks (WHERE A DROP STOPS):
       where many land they overlap into a stain, and a heavy one runs
     • WOUNDS BLEED (see A WOUND BLEEDS): a wound is a place on a body with a
       flow in ml/s. It leaves the body where the wound is, wherever that part
       is this frame: dripping from the chin, the fingertips or the hem while
       he stands or walks, and running straight onto the floor under the wound once he lies there.
       vitals.js decides which wounds a blow opens and how fast they flow;
       this file moves the blood.
   plus a short jolt + shake (+ optional slow-mo). Self-contained: shared
   geometry/materials, pooled, hard-capped, distance-LOD'd, driven by one
   always-updater so prison fights, survival deaths and city murders all end
   bloody the same way.

   THE KILL TELLS ITS OWN STORY:
     • a lazy tap on CBZ.cityKillPed reads the CAUSE of every city kill, so
       gore knows HOW someone died without any caller changing a line:
       - HEADSHOT  → a bigger exit spray (more blood, more drops) out of the
         head, onto whatever is behind it. In CITY, only a muzzle-close SHOTGUN can cause
         a full decapitation — the head mesh comes OFF, a flying head tumbles and
         settles, and the neck STUMP is an open wound that bleeds (the restore-on-reuse audit regrows the head on any
         rig recycle). A pistol/SMG headshot never decapitates.
       - BLUNT melee (beaten) → teeth fly; the blood is whatever the blows
         opened (vitals.js lacerations), bleeding where they are
       - BLADE melee (stabbed) → the drops off the blade as it comes out; the
         wound it opened bleeds
       - RUN OVER  → a long tire-smear streak decal drawn along the car's
         travel line (the wheel drags the blood with it)
     • a kill always leaves the body a wound to drain from: the one the
       killing blow opened (vitals.js), or, when nothing tracks one, a hole
       at the struck part (killWound). It pours only once the body is down.

   THE WATER MEDIUM (CBZ.CONFIG.GORE_WATER, default on): every layer above is
   AIR physics — ballistic droplets under gravity that land on floorAt or
   mark the wall they meet, mist that rises. Fire any of it under the
   sea and it is silently WRONG: the spray sinks to the seabed and stamps
   pools nobody will ever see, and the wall scan paints a decal on the hull of
   a passing boat. So gore() and gore.spray() ask CBZ.goreMedium() where the
   wound happened and branch themselves — a shark attack, a drowned ped, a shot
   swimmer and a boat crash all bleed correctly with ZERO caller changes. See
   the WATER MEDIUM block below for the colour science and the chum seam.

   NOTHING HERE IS A CUBE (CBZ.CONFIG.GORE_REALISM_V2, default on — see the
   block at the top of the IIFE): a gunshot throws no generic chunks in any
   mode and the chunks an explosion DOES throw are torn irregular solids. The
   blood in the air is not a mesh at all any more (THE AIRBORNE BLOOD, one
   draw call, not behind the flag).

   PRESERVED public API: CBZ.gore(x,y,z,opts), CBZ.clearGore().
   ADDED public API: CBZ.goreMedium(x,y,z), CBZ.goreBloom(x,y,z,opts),
   CBZ.goreSlick(x,z,amount), CBZ.goreChum/goreChumStop/goreChumList,
   CBZ.goreWound / goreBleed / goreBleedAt (a wound), CBZ.goreBlow (a blow
   landed), CBZ.goreImpact (a body hurt at a point), CBZ.goreAudit(),
   CBZ.goreBleedAudit().

   opts: { dir:{x,z}, amount:0.5..2, skin, cloth, slowmo:secs,
           player:bool, sfx:bool|string, head:bool, explosion:bool,
           pop:bool (the head ACTUALLY came apart — skull frags + heavy mist;
           city kills decide this themselves from the killing weapon),
           melee:"blunt"|"blade", smear:bool, smearLen:units }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  // CITY-GATE for the death-realism pass (owner-filmed: a shootout buried the
  // floor in permanent clothing-colored boxes — "not realistic"). A real kill
  // DROPS the person (ragdoll.js already does the intact body); it does not
  // explode them into cubes. So in CITY mode only: a normal gunshot leaves
  // little-to-no flying gib (reserve dismemberment for explosions or an actual
  // close-shotgun sever), and any gib that DOES spawn FADES OUT
  // and despawns over a few seconds so the battlefield clears. Jail/survival
  // gore stays byte-identical (this flag is read live at every spawn site).
  function cityMode() { return !!(CBZ.game && CBZ.game.mode === "city"); }
  function sharkMode() { return !!(CBZ.game && CBZ.game.mode === "sharksim"); }

  // ---- THE BODY IS NOT MADE OF CUBES (CBZ.CONFIG.GORE_REALISM_V2) -----------
  // The city gate above fixed the city's DEBRIS. It never touched the geometry,
  // and it never reached the prison — where the owner filmed the same shootout
  // and said the same thing: "remove the cubes of blood, it looks so
  // unrealistic." He is describing three different meshes, all of them cubes or
  // near-cubes, and only the first one was ever about the mode:
  //   GIB     BoxGeometry(1,1,1) at scale 0.2-0.5 = a 20-50 cm die, tinted with
  //           the victim's shirt colour, 5-7 of them per gunshot.
  //   DROPLET SphereGeometry(1,5,4) — radius ONE. `size` 0.07-0.18 is therefore
  //           a 14-36 cm faceted ball. A real drop is millimetres; even a
  //           stylised one is a few centimetres, and it is not a sphere in
  //           flight, it is a streak pointing where it is going.
  //   MIST    SphereGeometry(1,4,3) is 12 triangles. At opacity 0.5, lit, and
  //           growing 3.2x, an "aerosol" was a cloud of hard-edged lumps.
  // So the fix is two laws, both live-read so ?cfg_GORE_REALISM_V2=0 reverts
  // the whole pass in one line:
  //   realism()  — the LOOK of the solids: torn irregular chunks instead of
  //                boxes. (The droplets and mist it once also covered are THE
  //                AIRBORNE BLOOD now, which has no legacy path to revert to.)
  //   debrisLaw() — the CITY's death-realism rule, promoted to every mode: a
  //                bullet DROPS a person (ragdoll.js already leaves an intact
  //                body), so it throws no generic chunks at all; an explosion
  //                or an actual sever still does; and anything that does fly
  //                settles, fades and clears instead of decorating the yard.
  function realism() { return !CBZ.CONFIG || CBZ.CONFIG.GORE_REALISM_V2 !== false; }
  function debrisLaw() { return cityMode() || realism(); }
  function survMode() { return !!(CBZ.game && CBZ.islandModeOn(CBZ.game.mode)); }
  const GRAV = 24;
  // What flies is drawn by THE AIRBORNE BLOOD block below (its own colours,
  // authored as the pixel). These three are what callers still hand in as a
  // `color` for gibs and what the pools are nominally stamped with.
  const BLOOD = 0x8a0b10, BLOOD_D = 0x5e070b, BLOOD_BRT = 0xb01218;
  const TOOTH = 0xf2ead8;
  const bits = [];     // flying gibs + severed parts (blood in the air is the AIR pool)
  const splats = [];   // ground blood pools + tire-smear streaks
  const walls = [];    // vertical wall/surface splatter decals
  // the height of the event being drawn — what decalFloorAt seats its marks
  // FROM (the floor under it, not the street below it). null: ground level.
  let seatY = null, seatSolid = false;
  // ARMED FOR THE DURATION OF ONE WET EVENT — see THE WATER MEDIUM block.
  // Read by airDrop/airMist/spawnBit; cleared at both gore() exits and at the
  // top of every frame, so the worst a thrown handler can do is misroute
  // droplets for a single frame.
  let wetEvent = false;

  // ---- KILL-CONTEXT TAP -----------------------------------------------------
  // peds.js loads after us and calls CBZ.gore from inside cityKillPed without
  // saying HOW the victim died. Wrapping cityKillPed (lazily, once it exists)
  // hands gore the victim + impact + cause for the duration of that one call,
  // so cause-aware gore needs zero changes at any kill site. Consumed once per
  // kill (the explosion-stump second gore call keeps stock treatment).
  let killCtx = null, killTapped = false;
  function installKillTap() {
    const orig = CBZ.cityKillPed;
    if (!orig || orig._goreTap) { killTapped = !!orig; return; }
    CBZ.cityKillPed = function (ped, imp, cause) {
      killCtx = { ped, imp, cause, used: false };
      try { return orig(ped, imp, cause); }
      finally { killCtx = null; }
    };
    CBZ.cityKillPed._goreTap = true;
    killTapped = true;
  }

  function scene() { return CBZ.scene; }
  function floorAt(x, z) { return CBZ.floorAt ? CBZ.floorAt(x, z) : 0; }
  function rm(m) { if (!m) return; if (m.parent) m.parent.remove(m); if (m._cut) m.traverse(function (o) { if (o.geometry && o.geometry._cutOwn) o.geometry.dispose(); }); if (m.material && !m.material._shared && m.material.dispose) m.material.dispose(); }

  // ---- shared geometry (one allocation, reused by every bit/decal) ----
  const G_GIB = new THREE.BoxGeometry(1, 1, 1);       // legacy chunk (realism OFF) only
  // TORN FLESH, NOT DICE: three irregular chunk silhouettes baked ONCE at
  // startup and picked at random per piece, so no two chunks share an outline
  // and none of them has a flat square face to catch the light like a box.
  //
  // The jitter is a function of the vertex's DIRECTION, not its index. r128
  // builds every PolyhedronGeometry non-indexed — each triangle carries its own
  // copy of its three corners — so index-keyed jitter would tear the solid open
  // along every edge. Same direction in, same displacement out, seams closed by
  // construction. (filmGeo() below wobbles a water film's outline the same
  // way, by direction.)
  function chunkGeo() {
    const g = new THREE.IcosahedronGeometry(0.5, 0);
    const pos = g.attributes.position;
    const p1 = Math.random() * 6.28, p2 = Math.random() * 6.28, p3 = Math.random() * 6.28;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      const l = Math.hypot(x, y, z) || 1;
      const nx = x / l, ny = y / l, nz = z / l;
      const k = 1 + 0.30 * Math.sin(nx * 5.1 + p1) + 0.24 * Math.sin(ny * 6.3 + p2) + 0.19 * Math.sin(nz * 4.4 + p3);
      pos.setXYZ(i, nx * 0.5 * k, ny * 0.5 * k, nz * 0.5 * k);
    }
    pos.needsUpdate = true;
    g.computeVertexNormals();
    return g;
  }
  const G_CHUNK = [chunkGeo(), chunkGeo(), chunkGeo()];
  function chunk() { return G_CHUNK[(Math.random() * 3) | 0]; }

  // ---- shared materials (cloned only when a unique per-bit color is needed) --
  const matCache = new Map();
  function lambert(color) {
    let m = matCache.get(color);
    if (!m) { m = new THREE.MeshLambertMaterial({ color }); m._shared = true; matCache.set(color, m); }
    return m;
  }

  // GORE_GIB_MEAT — drag a body colour toward wound-dark, so a flying chunk
  // reads as flesh rather than as a piece of the shirt it came off. `k` is how
  // soaked it is. Channels are quantised to 16 before the hex is rebuilt: the
  // lambert() cache is keyed on the colour, and 99 survivors in 12 outfits would
  // otherwise mint a fresh shared material per outfit per soak level.
  // (written through CBZ.CONFIG rather than the `CFG` alias — that alias is
  // declared with the water block further down and is still in its temporal
  // dead zone up here. The alias binds the SAME object, so both agree.)
  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.GORE_GIB_MEAT == null) CBZ.CONFIG.GORE_GIB_MEAT = true;
  function meatOn() { return CBZ.CONFIG.GORE_GIB_MEAT !== false; }
  function bloodied(hex, k) {
    const q = (a, b) => (Math.min(255, Math.round((a + (b - a) * k) / 16) * 16)) & 255;
    const r = q((hex >> 16) & 255, (BLOOD_D >> 16) & 255);
    const g = q((hex >> 8) & 255, (BLOOD_D >> 8) & 255);
    const b = q(hex & 255, BLOOD_D & 255);
    return (r << 16) | (g << 8) | b;
  }

  // a soft radial blood texture, generated once. The WATER slick and the air
  // mist use it; land decals have their own hard-edged atlas (landAtlas below).
  let bloodTex = null;
  function bloodTexture() {
    if (bloodTex) return bloodTex;
    const c = document.createElement("canvas"); c.width = c.height = 64;
    const g = c.getContext("2d");
    const grd = g.createRadialGradient(32, 32, 4, 32, 32, 32);
    grd.addColorStop(0, "rgba(255,255,255,1)");
    grd.addColorStop(0.55, "rgba(255,255,255,0.95)");
    grd.addColorStop(0.82, "rgba(255,255,255,0.45)");
    grd.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = grd; g.beginPath(); g.arc(32, 32, 32, 0, 6.2832); g.fill();
    // a few irregular satellite blobs so a pool isn't a perfect circle
    g.globalCompositeOperation = "lighter";
    for (let i = 0; i < 7; i++) {
      const a = Math.random() * 6.28, r = 16 + Math.random() * 14;
      const bx = 32 + Math.cos(a) * r, by = 32 + Math.sin(a) * r, br = 3 + Math.random() * 6;
      const bg = g.createRadialGradient(bx, by, 0, bx, by, br);
      bg.addColorStop(0, "rgba(255,255,255,0.7)"); bg.addColorStop(1, "rgba(255,255,255,0)");
      g.fillStyle = bg; g.beginPath(); g.arc(bx, by, br, 0, 6.2832); g.fill();
    }
    bloodTex = new THREE.CanvasTexture(c);
    bloodTex.wrapS = bloodTex.wrapT = THREE.ClampToEdgeWrapping;
    return bloodTex;
  }

  /* ============================================================
     BLOOD ON THE GROUND IS A STAIN IN THE FLOOR, NOT A STICKER ON IT.

     OWNER, on the prison fight, 2026-09-27: "blood in the jail game, gum".
     He was reading it exactly. Every pool, landing mark, smear and wall
     splat used to be its own MeshBasicMaterial disc: one flat colour, unlit,
     lifted 4-6 cm off the floor, feathered by a soft radial texture, drawn at
     opacity 0.88 (0.7 on walls). Pushed through core/renderer.js's ACES +
     saturation grade at the prison's exposure (~1.1-1.4) the "dark" decal hex
     0x300203 came out (134-189, 0, 17-24): a raspberry crimson with more blue
     than green, the SAME brightness in a dark cell as under a lamp. Its
     feathered rim then alpha-blended that over pale concrete: 45% coverage is
     (165-190, 105, 112-115), 20% is (180, 152, 155). A smooth round blob,
     glowing an even raspberry, with a bubble-gum pink halo, hovering over the
     floor, and ~25 identical 16-42 cm copies of it around every kill: gum.

     WHAT IT IS NOW. One InstancedMesh draws every land decal in the game
     (floor pools, droplet marks, impact splats, smears, wall splats, drips) in
     ONE draw call, off ONE baked atlas, with ONE shader. The decal does not
     paint a colour; it FILTERS the floor that is already drawn (a 2x multiply
     blend: screen = floor x factor). So:
       * the concrete's own texture, grime and lighting come through, a pool
         in a dark cell is dark and one under a lamp is lit;
       * the hue is set by the filter, not by the tone map, so it cannot be
         graded into raspberry: fresh blood keeps green and blue at a few % of
         red (hue 0-2 deg, pure red), dried blood lets a little more green
         than blue through (hue 5-8 deg, dark red-brown);
       * the 2x headroom is what lets fresh blood carry a GLINT: a thin wet
         highlight off the meniscus at the pool's edge, gone once it dries.
     Every shape is a noise-edged field in the atlas and the edge is a hard
     threshold on it, so there is no feathered rim to go pink. A pool is
     drawn at the size its blood covers and redrawn bigger as more blood
     reaches it (BLOOD COLLECTS WHERE IT LANDS); a drop's mark opens over a
     few hundredths of a second. From the last time blood reached it, it
     dries from the thin edge inward over tens of seconds: deep glossy red ->
     matte dark red-brown with a darker coffee ring, soaked patchily into the
     pores. Spatter lands the size of the drop that made it, stretched along
     its flight by the impact angle (length = width / sin(angle), the
     forensic rule), tail pointing away from the wound. Everything sits
     1.5 cm off the surface with polygonOffset.

     COST: one draw call, one 256x256 texture baked once at load, a fixed
     pool of instance slots (hard cap, recycled far-first), no per-decal
     material, no per-frame allocation. Drying runs on the GPU from one
     clock; the CPU writes a slot's matrix at spawn (and a pool's again when
     its blood has grown it a few per cent), and its alpha only
     when a fade actually changes it.

     The WATER blood (plume / slick / kill cloud) is untouched: slicks keep
     their own pooled meshes + bloodTexture(), and every water branch below
     runs exactly as before.
  ============================================================ */
  // slots: ground marks (landCap, up to 1200) + wall/top marks (wallCap, up to
  // 1400) — all rendered in ONE single InstancedMesh draw call so layered blood
  // splatters & wall drips in a prolonged room shootout never despawn in front
  // of the player and cost ~0 ms CPU/GPU once settled.
  const LD_CAP = CBZ.isMobileDevice ? 960 : 2800;
  // THE SHAPES: [u, v, size] in one 256 x 256 picture. R is the shape; G and B
  // are two noises that repeat across the whole picture (G fine: grass, pores,
  // grit; B broad: how a liquid wanders) and are read in the ground's own metres.
  // A, over the whole picture, is the fine spray behind a wound: hundreds of
  // specks too small for a drop each (sprayPrint; aCell.z at or below -10).
  const CELL_POOL = [0, 0.25, 0.25], CELL_DROP = [0.25, 0.25, 0.25], CELL_DOT = [0.5, 0.25, 0.25], CELL_DRIP = [0.75, 0.25, 0.25];
  const CELL_SMEAR = [0, 0, 0.25], CELL_PRINT = [0.25, 0, 0.25], CELL_TREAD = [0.5, 0, 0.25], CELL_WIPE = [0.75, 0, 0.25];
  const CELL_SPLAT = [[0, 0.5, 0.5], [0.5, 0.5, 0.5]];                   // thrown one way, thrown all round
  const CELL_SPECKS = [0, 0, 1];
  const POOL_THR = 0.42;                 // a pool's edge sits at 0.58 of its half-quad

  // R is 1 where the blood arrives first (the thick middle) falling to 0 where
  // it never reaches. The shader shows R > threshold, so dropping the
  // threshold over time IS the spread, and (R - threshold) IS the depth.
  function ldHash(ix, iy, s) {
    let h = (ix * 374761393 + iy * 668265263 + s * 1442695041) | 0;
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  }
  function ldNoise(x, y, s) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = ldHash(ix, iy, s), b = ldHash(ix + 1, iy, s), c = ldHash(ix, iy + 1, s), d = ldHash(ix + 1, iy + 1, s);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  function ldFbm(x, y, s, oct) {
    let v = 0, a = 0.5, f = 1, n = 0;
    for (let i = 0; i < oct; i++) { v += a * ldNoise(x * f, y * f, s + i * 31); n += a; f *= 2.07; a *= 0.5; }
    return v / n;
  }
  const clamp01 = (v) => (v < 0 ? 0 : (v > 1 ? 1 : v));
  // a filled dot whose field peaks at `top` in the middle
  function ldDot(u, v, cx, cy, r, top) {
    const d = Math.hypot(u - cx, v - cy);
    return d < r ? top * (1 - d / r) : 0;
  }
  // distance from p to segment a->b, and the parameter along it
  function ldSeg(u, v, ax, ay, bx, by, out) {
    const ex = bx - ax, ey = by - ay, l2 = ex * ex + ey * ey || 1;
    const t = clamp01(((u - ax) * ex + (v - ay) * ey) / l2);
    out.t = t; out.d = Math.hypot(u - (ax + ex * t), v - (ay + ey * t));
    return out;
  }
  function ldRand(seed) { let s = seed >>> 0; return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }

  // POOL: how far in from the edge of its quad, on a slightly lopsided round.
  // Its outline is made where it lies (LD_FS): the noises of the ground under it
  // push the edge in and out, so it creeps into the ground's own bays as it
  // grows. A picture of a puddle blown up bigger and bigger was what it did before.
  function fieldPool() {
    return function (u, v) {
      const th = Math.atan2(v, u);
      return clamp01(1 - Math.hypot(u, v) * (1 + 0.07 * Math.sin(th * 2 + 0.7) + 0.05 * Math.sin(th * 3 + 2.1)));
    };
  }
  // PRINT: a shoe, toe toward +v: the ball, the waist, the heel, bars across.
  function fieldPrint() {
    return function (u, v) {
      const ball = 1 - Math.hypot((u - 0.04) / 0.52, (v - 0.36) / 0.56), heel = 1 - Math.hypot(u / 0.4, (v + 0.66) / 0.27);
      const f = Math.max(ball, heel);
      return f <= 0 ? 0 : Math.min(1, f * 2.4) * (Math.sin(v * 27) > -0.35 ? 1 : 0.3);
    };
  }
  // TREAD: a tyre, rolling along v: two shoulders and a rib, broken by the cuts.
  function fieldTread() {
    return function (u, v) {
      const a = Math.abs(u); if (a > 0.86 || Math.abs(v) > 0.94) return 0;
      const groove = Math.min(1, Math.abs(a - 0.36) / 0.09), cut = Math.sin(v * 19 + a * 5) > -0.62 ? 1 : 0.2;
      return Math.min(1, (0.86 - a) * 9) * groove * cut * 0.9;
    };
  }
  // SPLAT: an impact: a torn core, rays thrown out of it with a bead at the
  // tip, and fine satellite spatter. `dir` biases the rays toward +v (the way
  // the blood was travelling); without it they go all round (a wall hit).
  function fieldSplat(seed, dir) {
    const R = ldRand(seed), rays = [], sats = [], _s = { t: 0, d: 0 };
    const nr = 9 + ((R() * 6) | 0);
    for (let i = 0; i < nr; i++) {
      const a = dir ? Math.PI / 2 + (R() + R() + R() - 1.5) * 1.3 : R() * 6.28;
      const L = 0.34 + R() * (dir ? 0.5 : 0.4);
      rays.push([Math.cos(a) * L, Math.sin(a) * L, 0.028 + R() * 0.045, Math.cos(a) * (L + 0.06 + R() * 0.07), Math.sin(a) * (L + 0.06 + R() * 0.07)]);
    }
    for (let i = 0; i < 26; i++) {
      const a = dir ? Math.PI / 2 + (R() - 0.5) * 3.4 : R() * 6.28, r = 0.3 + R() * 0.6;
      sats.push([Math.cos(a) * r, Math.sin(a) * r, 0.01 + R() * R() * 0.035]);
    }
    return function (u, v) {
      const r = Math.hypot(u, v), th = Math.atan2(v, u);
      const rc = 0.24 + (ldFbm(Math.cos(th) * 3 + 5, Math.sin(th) * 3, seed, 3) - 0.5) * 0.16;
      let f = clamp01(1 - r / rc);
      for (let i = 0; i < rays.length; i++) {
        const q = ldSeg(u, v, 0, 0, rays[i][0], rays[i][1], _s);
        const w = rays[i][2] * (1 - q.t * 0.72);
        if (q.d < w) f = Math.max(f, (1 - q.d / w) * (0.62 - q.t * 0.36));
        f = Math.max(f, ldDot(u, v, rays[i][3], rays[i][4], rays[i][2] * 0.9, 0.3));
      }
      for (let i = 0; i < sats.length; i++) f = Math.max(f, ldDot(u, v, sats[i][0], sats[i][1], sats[i][2], 0.28));
      return f;
    };
  }
  // DROP: an oblique landing — a body, a tail narrowing toward +v (the flight
  // direction), a bead thrown off the tail's end, a couple of satellites.
  function fieldDrop(seed) {
    const R = ldRand(seed), bx = (R() - 0.5) * 0.12;
    return function (u, v) {
      const th = Math.atan2(v + 0.3, u);
      const e = Math.hypot(u / 0.3, (v + 0.3) / 0.33) * (1 + (ldFbm(Math.cos(th) * 3, Math.sin(th) * 3, seed, 2) - 0.5) * 0.25);
      let f = clamp01(1 - e);
      if (v > -0.3 && v < 0.58) {
        const k = (v + 0.3) / 0.88, w = 0.21 * Math.pow(1 - k, 1.25);
        if (Math.abs(u) < w) f = Math.max(f, (1 - Math.abs(u) / w) * (0.62 - k * 0.3));
      }
      f = Math.max(f, ldDot(u, v, bx, 0.72, 0.075, 0.45));
      f = Math.max(f, ldDot(u, v, 0.36, -0.38, 0.04, 0.4), ldDot(u, v, -0.33, -0.12, 0.03, 0.4));
      return f;
    };
  }
  // DOT: a drop that fell straight down — round with a scalloped crown edge.
  function fieldDot(seed) {
    const R = ldRand(seed), ph = R() * 6.28, sats = [];
    for (let i = 0; i < 5; i++) { const a = R() * 6.28, r = 0.62 + R() * 0.2; sats.push([Math.cos(a) * r, Math.sin(a) * r, 0.03 + R() * 0.04]); }
    return function (u, v) {
      const r = Math.hypot(u, v), th = Math.atan2(v, u);
      const edge = 0.46 * (1 + 0.09 * Math.sin(th * 11 + ph) + (ldFbm(Math.cos(th) * 3, Math.sin(th) * 3, seed, 2) - 0.5) * 0.3);
      let f = clamp01(1 - r / edge);
      for (let i = 0; i < sats.length; i++) f = Math.max(f, ldDot(u, v, sats[i][0], sats[i][1], sats[i][2], 0.4));
      return f;
    };
  }
  // DRIP: a run down a wall. Arrives top (+v) first, ends in a heavier bead.
  // The quad is thin, so the bead is authored squashed in v.
  function fieldDrip(seed) {
    return function (u, v) {
      if (v < -0.95 || v > 0.97) return 0;
      const xc = 0.1 * Math.sin(v * 2.6 + seed);
      const w = (0.42 + (ldFbm(0, v * 3.5, seed, 2) - 0.5) * 0.3) * Math.min(1, 0.25 + (0.97 - v) / 0.3);
      let m = 1 - Math.abs(u - xc) / w;
      const bead = 1 - Math.hypot((u - xc) / 0.7, (v + 0.82) / 0.1);
      m = Math.max(m, bead);
      if (m <= 0) return 0;
      const arr = 0.1 + 0.9 * (v + 1) / 2;
      return arr * Math.min(1, m * 3);
    };
  }
  // SMEAR: a drag. Arrives at the START (-v, under the body) first, tapers and
  // breaks into striations toward the end, the way a dragged pool thins out.
  function fieldSmear(seed) {
    return function (u, v) {
      if (v < -0.96 || v > 0.96) return 0;
      const k = (1 - v) / 2;                              // 1 at the start, 0 at the end
      const w = (0.3 + 0.55 * Math.pow(k, 0.6)) * Math.sqrt(Math.min(1, (0.96 - Math.abs(v)) / 0.22));
      const m = 1 - Math.abs(u + (ldFbm(v * 2, 0, seed, 2) - 0.5) * 0.2) / w;
      if (m <= 0) return 0;
      const stria = 0.45 + 0.55 * ldFbm(u * 8.5, v * 0.7, seed + 3, 3);
      return (0.1 + 0.9 * k) * Math.min(1, m * 2.6) * (k > 0.88 ? 1 : stria + (1 - stria) * Math.pow(k / 0.88, 2.2));
    };
  }

  /* a length of floor wiped with it: streaks along the way it went, no head and
     no tail, each streak letting go at its own place, so that one laid over the
     end of another goes on */
  function fieldWipe(seed) {
    return function (u, v) {
      const side = 1 - Math.abs(u + (ldFbm(v * 2.2, 0, seed, 2) - 0.5) * 0.24) / (0.6 + 0.34 * ldFbm(v * 3.1, u > 0 ? 5 : 9, seed + 5, 2));
      if (side <= 0) return 0;
      const end = (0.97 - Math.abs(v)) / (0.1 + 0.8 * ldNoise(u * 7 + 20, v > 0 ? 3.5 : 8.5, seed + 11));
      return Math.min(1, side * 3) * Math.max(0, Math.min(1, end)) * (0.22 + 0.78 * clamp01((ldFbm(u * 9, v * 0.55, seed + 3, 3) - 0.3) * 2.3));
    };
  }

  // a noise that repeats after n steps
  function ldTile(x, y, n, s) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, x0 = ix % n, y0 = iy % n, x1 = (x0 + 1) % n, y1 = (y0 + 1) % n;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = ldHash(x0, y0, s), b = ldHash(x1, y0, s), c = ldHash(x0, y1, s), d = ldHash(x1, y1, s);
    return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
  }
  // SPECKS into the alpha channel: thick in the middle, thinning outward, most
  // of them a millimetre, a few of them three
  function fieldSpecks(px, W) {
    const R = ldRand(7331), H = W / 2;
    for (let i = 0; i < 1500; i++) {
      const q = R() * R() * 0.62 + R() * 0.38, a = R() * 6.2832, u = R(), r = 0.5 + 0.55 * u + 2.7 * Math.pow(u, 14);
      const cx = H + Math.cos(a) * q * H * 0.94, cy = H + Math.sin(a) * q * H * 0.94, top = 0.45 + 0.55 * R();
      const x0 = Math.max(1, Math.floor(cx - r - 1)), x1 = Math.min(W - 2, Math.ceil(cx + r + 1)), y0 = Math.max(1, Math.floor(cy - r - 1)), y1 = Math.min(W - 2, Math.ceil(cy + r + 1));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        const f = clamp01(r + 0.6 - Math.hypot(x - cx, y - cy)) * top * (1 - 0.45 * q), k = (y * W + x) * 4 + 3;
        if (f * 255 > px[k]) px[k] = f * 255;
      }
    }
  }
  let ldTex = null;
  function landAtlas() {
    if (ldTex) return ldTex;
    const W = 256, px = new Uint8Array(W * W * 4);
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, u = x / W, v = y / W;
      px[i + 1] = 255 * clamp01(((ldTile(u * 64, v * 64, 64, 3) * 0.6 + ldTile(u * 128, v * 128, 128, 5) * 0.4) - 0.5) * 1.9 + 0.5);
      px[i + 2] = 255 * clamp01(((ldTile(u * 8, v * 8, 8, 7) * 0.55 + ldTile(u * 16, v * 16, 16, 9) * 0.3 + ldTile(u * 32, v * 32, 32, 11) * 0.15) - 0.5) * 1.7 + 0.5);
      px[i + 3] = 0;
    }
    fieldSpecks(px, W);
    const cells = [
      [CELL_POOL, fieldPool()], [CELL_SPLAT[0], fieldSplat(41, true)], [CELL_SPLAT[1], fieldSplat(57, false)],
      [CELL_DROP, fieldDrop(71)], [CELL_DOT, fieldDot(83)], [CELL_DRIP, fieldDrip(97)], [CELL_SMEAR, fieldSmear(101)],
      [CELL_PRINT, fieldPrint()], [CELL_TREAD, fieldTread()], [CELL_WIPE, fieldWipe(131)],
    ];
    for (let k = 0; k < cells.length; k++) {
      const c = cells[k][0], fn = cells[k][1], C = c[2] * W, x0 = c[0] * W, y0 = c[1] * W;
      for (let y = 2; y < C - 2; y++) for (let x = 2; x < C - 2; x++) {              // (an empty border: neighbours never bleed in)
        px[((y0 + y) * W + x0 + x) * 4] = Math.round(255 * clamp01(fn((x + 0.5) / C * 2 - 1, (y + 0.5) / C * 2 - 1)));
      }
    }
    ldTex = new THREE.DataTexture(px, W, W, THREE.RGBAFormat);
    ldTex.wrapS = ldTex.wrapT = THREE.RepeatWrapping;
    ldTex.magFilter = THREE.LinearFilter; ldTex.minFilter = THREE.LinearMipmapLinearFilter; ldTex.generateMipmaps = true;
    ldTex.needsUpdate = true;
    return ldTex;
  }

  // ---- the filter colours, in SCREEN terms (multiplied onto the drawn floor) --
  // Tuned against a pale concrete floor at (190,188,182) on screen:
  //   fresh core (103,5,4)  fresh rim (144,22,18)   hue 0-2 deg — RED
  //   dried core (51,11,7)  dried ring (62,18,12)   hue 5-8 deg — dark red-brown
  // Partial coverage keeps green/blue falling faster than red (pow 0.3), so an
  // antialiased edge or a fading mark goes (167,53,49) salmon-red, never pink.
  const LD_VS = [
    // z: 0 a mark as drawn; 1..2 a POOL (its edge wanders with the ground), the
    // rest of it how much the ground drinks; below 0 a mark that is broken up
    "attribute vec4 aCell;",   // xy atlas offset, w 0 = floor, 1 = wall face, 2 = clipped flat (a top, an underside)
    "attribute vec4 aTime;",   // birth, grow seconds, dry seconds, revealed at birth
    "attribute vec4 aFx;",     // alpha, thickness, edge shrink, final threshold
    // the solid surface's extent round the mark's centre, in metres: on a
    // wall face along its horizontal tangent (N.z, -N.x) and world up (s0, s1,
    // v0, v1); on a clipped flat along world x and z (x0, x1, z0, z1). A drop's
    // mark that overhangs the edge of what it landed on is cut at that edge.
    "attribute vec4 aClip;",
    "uniform float uTime;",
    "varying vec2 vUv;",
    "varying vec2 vB;",        // where its cell starts, 1 = a smear
    "varying vec4 vS;",        // threshold, dry, alpha, thickness
    "varying vec3 vN; varying vec3 vTx; varying vec3 vTy; varying vec3 vView;",
    "varying vec2 vF; varying vec4 vC; varying vec4 vG;",      // vG: the ground's metres, half a quad in metres, aCell.z
    "void main() {",
    "  vUv = aCell.z < -9.0 ? uv : aCell.xy + (aCell.y > 0.49 ? 0.5 : 0.25) * uv;",
    "  vB = vec2(aCell.x, aCell.z > -9.0 && aCell.y < 0.01 && abs(aCell.x - 0.375) > 0.3 ? 1.0 : 0.0);",
    "  float age = max(0.0, uTime - aTime.x);",
    "  float g = aTime.y > 0.0 ? clamp(age / aTime.y, 0.0, 1.0) : 1.0;",
    "  g = aTime.w + (1.0 - aTime.w) * (1.0 - pow(1.0 - g, 2.2));",   // gush, then a slow creep, then stop
    "  vS = vec4(mix(1.0, aFx.w, g) + aFx.z, clamp(age / aTime.z, 0.0, 1.0), aFx.x, aFx.y);",
    "  if (uTime < aTime.x) vS.x = 2.0;",               // still in the air: nothing on the wall yet
    "  mat3 m3 = mat3(modelMatrix) * mat3(instanceMatrix);",
    "  vN = normalize(m3 * vec3(0.0, 0.0, 1.0));",
    "  vec3 ex = m3 * vec3(1.0, 0.0, 0.0), ey = m3 * vec3(0.0, 1.0, 0.0);",
    "  vTx = normalize(ex); vTy = normalize(ey);",
    "  vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);",
    // (counted from the nearest hundred metres, where every noise read below starts
    // over: ten kilometres out a phone's numbers are too coarse for a grain of sand)
    "  vec3 org = floor((modelMatrix * instanceMatrix[3]).xyz / 100.0) * 100.0, near = wp.xyz - org;",
    "  vG = vec4(aCell.w == 1.0 ? vec2(near.x + near.z, near.y) : near.xz, 0.25 * (length(ex) + length(ey)), aCell.z);",
    "  vView = cameraPosition - wp.xyz;",
    // the vertex's place on the face, measured from the mark's centre: linear
    // across the quad, so the interpolated value is exact per fragment, and it
    // rides with the mark when the host (a door leaf) swings about vertical
    "  vC = aClip; vF = vec2(0.0);",
    "  if (aCell.w > 0.5) {",
    "    vec3 d = wp.xyz - (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;",
    "    if (aCell.w > 1.5) vF = d.xz;",
    "    else {",
    "      vec2 th = vec2(vN.z, -vN.x); float tl = length(th);",
    "      vF = vec2(tl > 1e-4 ? dot(d.xz, th / tl) : 0.0, d.y);",
    "    }",
    "  }",
    "  gl_Position = projectionMatrix * viewMatrix * wp;",
    "}",
  ].join("\n");
  const LD_FS = [
    "uniform sampler2D uMap; uniform vec3 uSun;",
    "uniform float uLight;",
    "varying vec2 vUv; varying vec2 vB; varying vec4 vS;",
    "varying vec3 vN; varying vec3 vTx; varying vec3 vTy; varying vec3 vView;",
    "varying vec2 vF; varying vec4 vC; varying vec4 vG;",
    "void main() {",
    // every lookup before the discard/branches: implicit-lod reads want uniform flow
    "  float grit = texture2D(uMap, vG.xy * 1.7).g;",
    "  float n1 = texture2D(uMap, vG.xy * 0.42).b - 0.5, n2 = texture2D(uMap, vG.xy * 1.9 + 0.37).b - 0.5, n3 = texture2D(uMap, vG.xy * 6.3 + 0.71).b - 0.5;",
    // nobody is dragged along a ruler: a smear wanders over its ground, swells and thins (it is drawn narrower for it)
    "  float lu = (vUv.x - vB.x) * 8.0 - 1.0;",
    "  vec2 at = vUv + vec2(vB.y * 0.125 * (clamp(lu * (1.6 + 1.2 * n2) + 0.7 * n1 + 0.6 * n2, -0.98, 0.98) - lu), 0.0);",
    "  vec4 t = texture2D(uMap, at);",
    "  float gx = texture2D(uMap, at + vec2(1.0 / 256.0, 0.0)).r - t.r;",
    "  float gy = texture2D(uMap, at + vec2(0.0, 1.0 / 256.0)).r - t.r;",
    "  float specks = step(vG.w, -9.0), thr = vS.x, f = mix(t.r, t.a, specks), hq = max(vG.z, 0.004);",
    "  float pool = step(0.5, vG.w), soak = pool > 0.5 ? vG.w - 1.0 : -vG.w - 10.0 * specks;",
    // the ground's shape in the pool's edge: bays a hand deep, tongues of two
    // centimetres, and no more than that however big it gets (liquid rounds its rim)
    "  float wander = n1 * min(0.3, 0.2 / hq) * smoothstep(0.1, 0.4, hq) + n2 * min(0.2, 0.045 / hq) * smoothstep(0.03, 0.12, hq) + n3 * min(0.12, 0.008 / hq);",
    // what stands in the mirror of it: sky and cloud, broken up
    "  vec3 V = normalize(vView);",
    "  float mir = texture2D(uMap, V.xz / (V.y + 0.35) * 0.3 + vec2(n2, n3) * 0.012 + 0.21).b;",
    "  f += (pool > 0.5 ? wander : (n2 * 0.5 + n3 * 0.35) * min(1.0, soak * 2.0)) * smoothstep(0.02, 0.2, t.r) - soak * (grit - 0.35) * 0.22;",
    // a long smear over loose ground is dragged grit: it skips, frays and gives out, never a ribbon
    "  f += (1.0 - pool) * soak * smoothstep(0.25, 0.7, hq) * smoothstep(0.02, 0.3, t.r) * (n1 * 1.1 + n2 * 1.0 + n3 * 0.55 - 0.16);",
    // (specks fade in over a wide edge: from across the street they are a haze, not nothing)
    "  float cov = smoothstep(thr, thr + mix(0.018, 0.34, specks), f) * mix(1.0, smoothstep(0.24, 0.62, grit), soak * mix(0.7, 0.10, pool));",
    "  float c = cov * vS.z;",
    // no surface under this texel (past a jamb, corner, window, or kerb drop): nothing
    "  if (vF.x < vC.x || vF.x > vC.y || vF.y < vC.z || vF.y > vC.w) c = 0.0;",
    "  float dist = length(vView);",
    "  c *= 1.0 - smoothstep(48.0, 72.0, dist);",
    "  if (c < 0.004) discard;",
    // how far inside the live edge this texel is: thin rim -> thick middle
    "  float depth = clamp((f - thr) / 0.32, 0.0, 1.0);",
    // a pool is as deep a hand in from its edge as in its middle: its rim is three
    // centimetres wide whatever its size
    "  float rimW = mix(0.3, clamp(0.03 / hq, 0.03, 0.3), pool);",
    "  float rim = clamp((f - thr) / rimW, 0.0, 1.0);",
    "  float body = clamp(mix(depth, smoothstep(0.0, 1.0, rim) * 0.9 + depth * 0.1, pool) * vS.w * (0.72 + 0.56 * grit), 0.0, 1.0);",
    // thin blood dries first; the middle of a pool stays wet longest
    "  float dry = clamp(vS.y * (1.55 - depth * vS.w * 0.75), 0.0, 1.0);",
    "  dry = dry * dry * (3.0 - 2.0 * dry);",
    // Premultiplied crimson body + additive wet glint: reads identically rich
    // wet dark-red on pale Jail concrete AND dark Gang City asphalt (old 2x
    // multiply turned near-black with dead highlights on dark city roads).
    "  vec3 fresh = mix(vec3(0.44, 0.02, 0.016), vec3(0.25, 0.006, 0.007), body);",
    "  vec3 dried = mix(vec3(0.24, 0.044, 0.024), vec3(0.15, 0.024, 0.014), body);",
    "  vec3 col = mix(fresh, dried, dry) * uLight;",
    // (blood the ground drank is darker and duller than blood lying on it)
    "  col *= mix(vec3(1.0), vec3(0.62, 0.95, 0.95), clamp(soak, 0.0, 1.0));",
    // coffee ring: a dried edge is darker than just inside it
    "  col *= 1.0 - dry * (1.0 - clamp(depth / 0.25, 0.0, 1.0)) * 0.28;",
    "  float a = clamp(pow(c, 0.55) * mix(0.80, 0.97, body) * mix(1.0, 0.88, dry), 0.0, 0.97);",
    // WET GLINT: additive specular + Fresnel off the meniscus rim so wet
    // blood catches light cleanly even on dark shaded asphalt.
    "  vec3 addGlint = vec3(0.0);",
    // (what the ground drank does not shine)
    "  float wet = (1.0 - dry) * (1.0 - dry) * (1.0 - min(1.0, soak * 1.4));",
    "  if (wet > 0.02) {",
    "    vec3 N0 = dot(vN, V) < 0.0 ? -vN : vN;",
    // the liquid stands a little proud of the floor and rounds down to it at its
    // edge: that slope is what catches the light all round
    "    vec2 gd = vec2(gx, gy); float gl = length(gd); gd = gl > 1e-4 ? gd / gl : vec2(0.0);",
    "    float tilt = (1.0 - rim) * (1.0 - rim) * mix(0.3, 0.85, pool);",
    "    vec3 N = normalize(N0 - (vTx * gd.x + vTy * gd.y) * tilt + (vTx * n2 + vTy * n3) * 0.05);",
    // the sun in it is a spot, broken by the skin of the pool, with a faint bloom about it
    "    float nh = max(dot(N, normalize(uSun + V)), 0.0), spec = smoothstep(0.15, 0.85, pow(nh, 900.0)) + 0.07 * pow(nh, 60.0);",
    "    float fres = pow(1.0 - max(dot(N, V), 0.0), 3.0);",
    "    float lip = pool * smoothstep(0.05, 0.4, rim) * (1.0 - smoothstep(0.4, 1.0, rim));",
    // the sky in it, more the lower you look across it
    "    float sky = wet * c * mix(smoothstep(0.0, 0.6, body), 0.45 + 0.55 * rim, pool) * min(0.34, (0.05 + 1.1 * fres * fres + 0.5 * fres) * mix(0.35, 1.6, smoothstep(0.42, 0.7, mir)));",
    "    addGlint = (wet * c * (vec3(0.95, 0.86, 0.78) * spec + vec3(0.068, 0.05, 0.045) * lip) + vec3(0.62, 0.68, 0.74) * sky) * uLight;",
    "  }",
    // (light on light adds as light does, not as paint: a sheen greys the red, it does not turn it pink)
    "  gl_FragColor = vec4(sqrt(col * col * a * a + addGlint * addGlint), a);",
    "}",
  ].join("\n");

  // the day's light on a stain and the way the sun stands, on the floor and on a car alike
  const LD_LIGHT = { value: 1 }, LD_SUN = { value: new THREE.Vector3(0.3, 1, 0.22).normalize() };
  let ldMesh = null, ldGeo = null, ldMat = null, ldCell = null, ldTime = null, ldFx = null, ldClipA = null;
  let ldClock = 0, ldMatDirty = false, ldFxDirty = false, ldAttrDirty = false;
  const ldFree = [];                       // free slot indices
  const ldProxies = [];                    // pooled Object3D transforms (records' `m`)
  const _ldZero = new THREE.Matrix4().makeScale(0, 0, 0);
  function landLayer() {
    if (!ldMesh) {
      ldGeo = new THREE.PlaneGeometry(1, 1);
      ldCell = new THREE.InstancedBufferAttribute(new Float32Array(LD_CAP * 4), 4);
      ldTime = new THREE.InstancedBufferAttribute(new Float32Array(LD_CAP * 4), 4);
      ldFx = new THREE.InstancedBufferAttribute(new Float32Array(LD_CAP * 4), 4);
      ldCell.setUsage(THREE.DynamicDrawUsage); ldTime.setUsage(THREE.DynamicDrawUsage); ldFx.setUsage(THREE.DynamicDrawUsage);
      ldGeo.setAttribute("aCell", ldCell); ldGeo.setAttribute("aTime", ldTime); ldGeo.setAttribute("aFx", ldFx);
      ldClipA = new THREE.InstancedBufferAttribute(new Float32Array(LD_CAP * 4), 4);
      ldClipA.setUsage(THREE.DynamicDrawUsage);
      ldGeo.setAttribute("aClip", ldClipA);
      ldMat = new THREE.ShaderMaterial({
        uniforms: { uMap: { value: landAtlas() }, uTime: { value: 0 }, uLight: LD_LIGHT, uSun: LD_SUN },
        vertexShader: LD_VS, fragmentShader: LD_FS,
        transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
        fog: false, lights: false, toneMapped: false,
      });
      ldMat._shared = true;
      ldMesh = new THREE.InstancedMesh(ldGeo, ldMat, LD_CAP);
      ldMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      ldMesh.frustumCulled = false;        // instances span the map; the unit quad's bounds say nothing
      ldMesh.raycast = CBZ.noRay;     // a stain is never a surface: bullets, lenses, feet go through
      ldMesh.castShadow = ldMesh.receiveShadow = false;
      // under every other transparent layer (mist, glass, the sea), so what is
      // drawn over a stain is drawn over the stained floor
      ldMesh.renderOrder = -4;
      if (CBZ.smokeAir) CBZ.smokeAir.own(ldMat); ldMesh.name = "gore-land-decals";
      for (let i = 0; i < LD_CAP; i++) { ldMesh.setMatrixAt(i, _ldZero); ldFree.push(LD_CAP - 1 - i); }
      ldMesh.instanceMatrix.needsUpdate = true;
    }
    const sc = scene();
    if (sc && ldMesh.parent !== sc) sc.add(ldMesh);
    return ldMesh;
  }
  /* WHAT GOES TO THE GPU is the stretch of slots written this frame, not the
     whole pool: one drop on the floor sent 120 KB (five arrays of 960 marks),
     every frame that anything bled. Slots are handed out from the low end, so a
     frame's marks lie together. */
  let ldLo = 1e9, ldHi = -1, ldTop = 0;
  function ldTouch(slot) { if (slot < ldLo) ldLo = slot; if (slot > ldHi) ldHi = slot; }
  function ldSend(a) {                                       // (three empties the list once it is sent; a step nobody drew stays on it)
    let lo = ldLo * a.itemSize, hi = (ldHi + 1) * a.itemSize;
    const U = a.updateRanges; for (let i = 0; i < U.length; i++) { lo = Math.min(lo, U[i].start); hi = Math.max(hi, U[i].start + U[i].count); }
    a.clearUpdateRanges(); a.addUpdateRange(lo, hi - lo); a.needsUpdate = true;
  }
  function ldSetMatrix(slot, m) { ldMesh.setMatrixAt(slot, m); ldMatDirty = true; ldTouch(slot); }
  // claim a slot + a transform proxy. null when the pool is full (the caller
  // recycles the oldest far mark and asks again).
  function ldAlloc() {
    landLayer();
    if (!ldFree.length) return null;
    const slot = ldFree.pop();
    if (slot >= ldTop) { ldTop = slot + 1; ldMesh.count = ldTop; }
    const m = ldProxies.pop() || new THREE.Object3D();
    m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1);
    return { slot, m };
  }
  // write a slot's shape + clocks once, at spawn
  function ldWrite(slot, m, cell, kind, growT, dryT, grow0, thick, thrEnd, alpha, delay) {
    m.updateMatrix();
    ldSetMatrix(slot, m.matrix);
    const i = slot * 4;
    ldCell.array[i] = cell[0]; ldCell.array[i + 1] = cell[1];
    ldCell.array[i + 2] = 0; ldCell.array[i + 3] = kind;
    ldTime.array[i] = ldClock + (delay || 0); ldTime.array[i + 1] = growT; ldTime.array[i + 2] = Math.max(0.5, dryT); ldTime.array[i + 3] = grow0;
    ldFx.array[i] = alpha; ldFx.array[i + 1] = thick; ldFx.array[i + 2] = 0; ldFx.array[i + 3] = thrEnd;
    // unclipped until a wall mark says where its surface ends (ldClip)
    const a = ldClipA.array;
    a[i] = -1e4; a[i + 1] = 1e4; a[i + 2] = -1e4; a[i + 3] = 1e4;
    ldAttrDirty = true;
  }
  function ldGround(slot, z) { ldCell.array[slot * 4 + 2] = z; ldAttrDirty = true; ldTouch(slot); }     // aCell.z
  // a wall mark's solid surface, metres from the mark's centre: s along the
  // face's tangent (nz, -nx), v up (see aClip). Once, at spawn, after ldWrite.
  function ldClip(slot, s0, s1, v0, v1) {
    const i = slot * 4, a = ldClipA.array;
    a[i] = s0; a[i + 1] = s1; a[i + 2] = v0; a[i + 3] = v1;
    ldAttrDirty = true; ldTouch(slot);
  }
  // per-frame: only when a mark's fade/burial/wash actually moved it
  function ldSetFx(slot, alpha, shrink) {
    const i = slot * 4, a = ldFx.array;
    if (Math.abs(a[i] - alpha) > 0.004 || Math.abs(a[i + 2] - shrink) > 0.004) { a[i] = alpha; a[i + 2] = shrink; ldFxDirty = true; ldTouch(slot); }
  }
  function ldRelease(rec) {
    if (!rec || rec.slot == null || rec.slot < 0) return;
    if (ldMesh) {
      ldSetMatrix(rec.slot, _ldZero);
      ldFx.array[rec.slot * 4] = 0;
      ldFxDirty = true;
    }
    ldFree.push(rec.slot);
    if (rec.m && ldProxies.length < LD_CAP) ldProxies.push(rec.m);
    rec.slot = -1;
  }
  /* BLOOD RIDES WHAT IT HIT. (OWNER: "if i get shot in front of a door and
     then the door opens the blood floats like the door is closed ... it should
     stay on door duh".) A wall mark was stamped in WORLD space, so when the
     leaf it landed on swung open the stain stayed hanging in the empty
     doorway. Now every wall mark keeps the drawn mesh behind the collider it
     hit (c.ref: the leaf slab for a door, the wall box for a wall) and its own
     matrix in that mesh's space; when the mesh moves, the mark moves with it,
     and the GPU still draws it in the one instanced call. If the surface goes
     away instead (its collider pulled while the mesh never moved, the mesh
     hidden, or taken out of the scene) the mark goes with it: blood never
     hangs on nothing. */
  const _anM = new THREE.Matrix4();
  // 1 drawn + in a scene, 0 in a scene but hidden, -1 not in any scene
  function refShown(o) {
    let vis = true;
    for (; o; o = o.parent) { if (!o.visible) vis = false; if (o.isScene) return vis ? 1 : 0; }
    return -1;
  }
  function anchorTo(rec, col) {
    const ref = col && col.ref;
    if (!ref || !ref.isObject3D) return rec;
    const shown = refShown(ref);
    if (shown < 0) return rec;                        // a loose raycast proxy: nothing to ride
    ref.updateWorldMatrix(true, false);
    rec.ref = ref; rec.col = col; rec.shown = shown;
    rec.local = new THREE.Matrix4().copy(ref.matrixWorld).invert().multiply(rec.m.matrix);
    rec.last = ref.matrixWorld.elements.slice();
    rec.moved = false; rec.gone = false; rec.vis = 1; rec.chk = Math.random() * 0.5;
    return rec;
  }
  // per frame for an anchored mark: follow the surface; false = the surface
  // left the world, release the mark
  function rideAnchor(w, dt) {
    const ref = w.ref, e = ref.matrixWorld.elements, L = w.last;
    let k = 0;
    for (; k < 16; k++) if (Math.abs(e[k] - L[k]) > 1e-5) break;
    if (k < 16) {
      for (k = 0; k < 16; k++) L[k] = e[k];
      w.moved = true;
      _anM.multiplyMatrices(ref.matrixWorld, w.local);
      if (ldMesh && w.slot >= 0) ldSetMatrix(w.slot, _anM);
      w.m.position.setFromMatrixPosition(_anM);
    }
    w.chk -= dt;
    if (w.chk <= 0) {
      w.chk = 0.5;
      const s = refShown(ref);
      if (s < 0) return false;
      // a door whose collider is pulled but whose leaf SWUNG still has the
      // blood on it; a collider pulled from under a mesh that never moved
      // (a leaf swapped out, a wall knocked down) leaves nothing to stain
      const pulled = !w.moved && CBZ.colliders && CBZ.colliders.indexOf(w.col) < 0;
      w.gone = (w.shown === 1 && s === 0) || pulled;
    }
    w.vis = w.gone ? Math.max(0, w.vis - dt * 4) : Math.min(1, w.vis + dt * 4);
    return true;
  }

  // end of the gore frame: push what changed (one upload each, at most)
  function ldFlush(dt) {
    ldClock += dt;
    if (!ldMesh) return;
    ldMat.uniforms.uTime.value = ldClock;
    let dl = 1.0;
    if (CBZ.dayLight != null && isFinite(CBZ.dayLight)) dl = 0.42 + 0.58 * Math.max(0, Math.min(1, CBZ.dayLight));
    else if (CBZ.sky && typeof CBZ.sky.dayFactor === "number") dl = 0.42 + 0.58 * Math.max(0, Math.min(1, CBZ.sky.dayFactor));
    LD_LIGHT.value = dl;
    const sun = CBZ.sun;
    if (sun && sun.position) { LD_SUN.value.copy(sun.position); if (sun.target) LD_SUN.value.sub(sun.target.position); if (LD_SUN.value.lengthSq() < 1e-6 || LD_SUN.value.y < 0) LD_SUN.value.set(0.3, 1, 0.22); LD_SUN.value.normalize(); }
    if (ldHi >= 0) {
      if (ldMatDirty) ldSend(ldMesh.instanceMatrix);
      if (ldFxDirty || ldAttrDirty) ldSend(ldFx);
      if (ldAttrDirty) { ldSend(ldCell); ldSend(ldTime); ldSend(ldClipA); }
      ldMatDirty = ldFxDirty = ldAttrDirty = false; ldLo = 1e9; ldHi = -1;
    }
  }

  function dist2Cam(x, z) {
    const cam = CBZ.camera && CBZ.camera.position;
    if (!cam) return 0;
    const dx = x - cam.x, dz = z - cam.z; return dx * dx + dz * dz;
  }

  // ============================================================
  //  THE WATER MEDIUM — blood does NOTHING underwater that it does in air.
  //
  //  Nothing outside this file changes to get it. gore()/gore.spray() ask
  //  goreMedium() where the wound is and branch themselves, and airDrop() /
  //  airMist() — which EVERY incidental emitter in this file funnels through
  //  (wounds' drips and beats, cast-off, flung blood, both spray layers) —
  //  redirect blood/mist into a bloom puff while a wet event is in flight.
  //  So the whole file gains the medium, not just the shark that prompted it.
  //
  //  WHAT IT LOOKS LIKE — colour, size, motion, counts — is THE PLUME
  //  block below. Short version: dark translucent maroon that DIMS with depth
  //  (never changes hue: the owner banned brown/olive/green blood 2026-08-30),
  //  blooms small and opens up, diffuses as sqrt(age) to a hard ceiling, fades
  //  smoothly, trails a moving body as a ribbon, one instanced draw call.
  //
  //  FLAG: CBZ.CONFIG.GORE_WATER (default true). Off and every branch below is
  //  skipped, so gore is byte-identically the air system it has always been.
  // ============================================================
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});
  if (CFG.GORE_WATER == null) CFG.GORE_WATER = true;
  function waterOn() { return CBZ.CONFIG.GORE_WATER !== false; }

  const _wdir = { x: 0, y: 0, z: 0 };
  const _cur = { x: 0, z: 0 };

  // the LIVE surface height — the swell moves, so this is re-read, never cached
  // past a fraction of a second. Degrades to the mean sea plane, then to 0.
  function seaY(x, z) {
    if (CBZ.citySeaHeightAt) {
      // an undefined/NaN surface would land straight in a mesh position and
      // take out computeBoundingSphere downstream — coerce, never trust.
      try { const y = CBZ.citySeaHeightAt(x, z); if (typeof y === "number" && isFinite(y)) return y; } catch (e) {}
    }
    return CBZ.waterSeaY ? CBZ.waterSeaY() : (CBZ.SEA_Y != null ? CBZ.SEA_Y : 0);
  }
  // ---- THE ONE WATER QUERY --------------------------------------------------
  // Signed distance below the live surface, or DRY (a sentinel, not NaN) when
  // this column isn't open water at all. Everything medium-aware in the game
  // is a comparison against this one number, which is why it is exported
  // rather than re-derived: gore's medium test, the ragdoll's buoyancy and
  // predator/shark's fallback all read it, so there is exactly one place where
  // "how deep is this" is decided and exactly one place to fix when the water
  // system underneath changes shape.
  //
  // Guarded end to end AND coerced: the water field is another agent's file
  // and may be absent, mid-rebuild, or briefly returning undefined. An
  // undefined surface would make `surface - y` NaN, NaN lands in a mesh
  // position, and every downstream computeBoundingSphere throws — so a bad
  // read degrades to DRY (the air/land path), never to a poisoned number.
  const DRY = -1e9;
  function submRaw(x, y, z) {
    if (!CBZ.citySeaHeightAt) return DRY;
    try {
      if (CBZ.cityWaterAt) { if (!CBZ.cityWaterAt(x, z)) return DRY; }
      else if (CBZ.waterField && CBZ.waterField.isSurfaceWater) { if (!CBZ.waterField.isSurfaceWater(x, z, 0)) return DRY; }
      else return DRY;
      const s = CBZ.citySeaHeightAt(x, z);
      if (typeof s !== "number" || !isFinite(s)) return DRY;
      const d = s - y;
      return isFinite(d) ? d : DRY;
    } catch (e) { return DRY; }
  }
  // public: metres this point sits BELOW the live water surface. 0 in air, 0
  // on land, 0 when the water system is absent. Never NaN, never null,
  // allocation-free.
  //
  // !! NAME COLLISION, FLAGGED FOR THE OWNER: world/water_float.js exports
  // CBZ.waterSubmergenceAt(x, y, z, span) -> a 0..1 FRACTION of a body's span
  // that is under, measured from the body's BASE. This is a different question
  // with a different unit and a nearly identical name, and someone will
  // eventually call the wrong one. These two should be reconciled into one
  // file (metres is the primitive; the 0..1 fraction is metres/span clamped),
  // but water_float.js is not this agent's to edit — so this is recorded here
  // rather than silently duplicated.
  CBZ.waterSubmergence = function (x, y, z) {
    const d = submRaw(x, y, z);
    return d > 0 ? d : 0;
  };
  // a wound counts as wet a little ABOVE the waterline too — a swimmer shot in
  // the shoulder is bleeding into the sea, not into the air over it.
  function inWater(x, y, z) { return submRaw(x, y, z) >= -0.4; }
  // A KILL's medium is not quite a POINT's medium. Every kill site hands gore()
  // a CHEST-HIGH coordinate (peds.js passes pos.y + 1.0), so a swimmer shot at
  // the surface tests a metre of clear air above the swell, reads "air", and
  // rains droplets into the sea — the exact bug this block exists to kill. So
  // a wound is also wet when it sits within a body-height of the surface over
  // water deep enough to be IN rather than to stand in. A knee-deep wader's
  // wound is in the air, and what it throws lands in the water it stands in
  // (seaFloorDepth: no stain on ground under standing water).
  const SWIMMABLE = 1.2;
  function woundInWater(x, y, z) {
    const d = submRaw(x, y, z);
    if (d === DRY) return false;
    if (d >= -0.4) return true;
    if (d < -1.6 || !CBZ.cityWaterDepthAt) return false;
    try { return CBZ.cityWaterDepthAt(x, z) >= SWIMMABLE; } catch (e) { return false; }
  }
  // ---- AEROSOL IS A DRY-AIR EFFECT -----------------------------------------
  // Blood atomised over the SEA does not hang. It is centimetres-to-metres from
  // a surface that takes every droplet, and it LANDS. The "mist" bit in this
  // file is pure air physics — a camera-facing quad born with an UPWARD vy,
  // expanding 3.2x over a 0.45-0.9 s life, and its per-frame updater has no
  // water term in it anywhere. Its only guard was the module `wetEvent` flag,
  // which is armed inside CBZ.gore() and NOWHERE ELSE. So every other emitter
  // in the game hung pink aerosol in the air over open water:
  //   • CBZ.goreImpact(opts.mist) — city/creature_combat.js's biteBlood() fires
  //     it at jawWorld(attacker) on EVERY shark lunge (BITE_SEV.lunge = 1.0, so
  //     `mist` is always true), and a surface-feeding shark's jaw is ABOVE the
  //     swell, so woundInWater() answers "air" and the dry branch runs. This is
  //     the one the owner is looking at.
  //   • CBZ.gore.spray() and CBZ.gore()'s LAYER 2, whenever their wet gate fails
  //     in the shore shallows (cityWaterDepthAt < SWIMMABLE) where the beach
  //     crowd is actually eaten.
  // (owner, watching a shark feed: "the blood clouds in water are great but they
  // float like a mist over the water — blood is never a mist lol")
  //
  // One predicate, enforced at the single choke point all of those already go
  // through (airMist, in THE AIRBORNE BLOOD), so there is no ninth copy of a
  // water check. Ballistic DROPLETS are deliberately NOT banned: they are the
  // half of a breaching bite that is real, and they go INTO the water where
  // they land — see the sea-surface test in updateAir.
  const MIST_AIRGAP = 3.5;      // more clear air than this above the swell = sky, not sea
  // ONE-CELL, ONE-FRAME MEMO. A burst is 5-18 mist bits inside a 35 cm box all
  // fired on the same frame, and "is this column open water" is a property of
  // the COLUMN — asking per bit is 18 walks of isSurfaceWater (overDeck + the
  // shore field) for one fact. Round to a metre and keep the last answer, so a
  // burst pays one query and a burst somewhere else just replaces it. Reset with
  // the other one-frame caches in the updater: the swell and the flood move.
  let _msX = 1e9, _msY = 0, _msZ = 0, _msV = false;
  function mistOverSea(x, y, z) {
    const qx = Math.round(x), qy = Math.round(y), qz = Math.round(z);
    if (qx === _msX && qy === _msY && qz === _msZ) return _msV;
    _msX = qx; _msY = qy; _msZ = qz;
    // submRaw is `surface - y`: positive under water, negative above it, and the
    // DRY sentinel (-1e9) on land or with no water system, which this test
    // rejects by magnitude alone. Allocation-free, one guarded query.
    return (_msV = submRaw(x, y, z) > -MIST_AIRGAP);
  }
  // public: anything can ask which medium a point is in. Deliberately NOT
  // gated on GORE_WATER — it answers honestly; the branch sites read the flag.
  CBZ.goreMedium = function (x, y, z) {
    if (CBZ.predatorMedium) {
      try { return CBZ.predatorMedium(x, y, z) === "water" ? "water" : "air"; } catch (e) {}
    }
    return inWater(x, y, z) ? "water" : "air";
  };

  /* ============================================================
     THE PLUME — blood in seawater, as it looks in real attack footage.
     ------------------------------------------------------------
     Owner, 2026-09-27, on the shipped Shark Sim: "the blood clouds are dumb
     ... really blood is the issue." What he was looking at, measured off the
     code this replaced:
       • COLOUR: 0xb01218 through this renderer's chain (hex read as linear,
         x1.16/0.6 exposure, ACES, sRGB) lands on screen as #EA5C64 — a
         bright candy PINK at 50% alpha. Cartoon blood.
       • SIZE: every puff grew EXPONENTIALLY (sc *= 1 + grow*dt, every frame),
         and the lid added another 35%/s on top. A 1 m haze puff ended its
         6 s life at ~11 m; a kill-cloud shell puff (0.9-2 m, 7-13 s) ended it
         at 50-160 m. A kill was a wall of pink the size of a stadium, and the
         chase camera sat inside it.
       • COUNT: one landed kill fired goreKillCloud (~33 bloom puffs + 16 shell)
         from wildlife_tame AND again from wounds.js's death scan (nobody set
         the once-flag), plus gore()'s two wet blooms, plus every spawnBit
         droplet reborn as a puff, plus a chum handle blooming ~10 puffs every
         0.35 s. Hundreds of sprites, one draw call EACH.
       • ALPHA: stepped 0.5 -> 0.3 -> 0.12 -> gone. Popped in at full strength,
         popped out at the end, never actually faded.

     What real blood in the sea does, and what this now does (the numbers
     are in THE CLOUD IS A LEDGER, below):
       • it is RED from above, below and the side: a deep red, darker where
         it is dense and deeper down (never pink, brown, black, olive or
         green: the owner banned those on 2026-08-30), and it has NO EDGE:
         swirls of thicker and thinner blood falling off softly into the
         water. From above it is UNDER the water, seen through the surface.
       • it BILLOWS from the wound: born small, it opens up in its first
         second and fades in over a quarter second instead of arriving whole.
       • it DIFFUSES for tens of seconds: its radius grows and the blood in it
         spreads thinner, so it fades because it grows. Nothing pops.
       • it TRAILS: a bleeding body (and the jaws that bit it) lays its flow
         where it IS, so a swimming wound leaves a ribbon behind it, dark at
         the wound, that widens, drifts with the current and dissolves.
       • at the surface heavy bleeding leaves a dark STAIN (goreSlick).
       • a lens inside it sees murk, not a red screen: a puff thins to a
         third as the camera enters it, and the blood round the lens thins
         until the cloud covers at most 85% of the view (a cloud seen whole
         from outside it is left as it is).

     COST: TWO instanced draw calls for every puff in the world, the
     absorption and the in-scatter over one shared geometry (it was one
     sprite draw per puff),
     fixed-size typed arrays allocated once, a hard cap (180-440 by quality)
     that recycles the most-spent puff instead of refusing the fresh one, a
     bleeder still inside its own young puff feeding it rather than adding
     one. Fog-correct (the underwater column fogs it like everything else).
     ============================================================ */
  /* COLOUR IS AUTHORED AS THE PIXEL, NOT AS A LIGHT VALUE. The in-game
     chain is not plain ACES: core/renderer.js runs a CustomToneMapping with a
     lift/gamma/gain grade and a SATURATION BOOST, times a live day/night
     exposure from core/gfx.js. That chain took the first cut of this block's
     0x220505 (#6A161B through plain ACES) to a saturated #B01020 in the real
     Shark Sim frame — the exact "bright red smear" the owner hates. So the
     plume and the slicks are toneMapped:false and their colours are the
     sRGB hexes that land on screen (converted to linear once, because the
     output encoding still applies). Fog then mixes toward the scene's own
     already-graded fog colour, so distance and the water column still eat it. */
  /* BLOOD IN WATER ABSORBS. Haemoglobin takes the blue and the green out of
     the light that passes through it, and the film on top is a FILTER on the
     water under it: multiplied onto what is behind it, so nothing it filters
     can brighten or pink the sea. (The cloud under it filters the same way
     and lays its own deep red over that: see THE CLOUD IS A LEDGER below.)
     The film's colour is the hex here, what a full film lets through
     (display sRGB), raised to its density. */
  const SLICK_COL = 0x9e4f45;                             // display sRGB transmittance
  /* ...BUT ONLY WHERE IT IS THICK. A little blood in clear water is a faint,
     nearly neutral brown-grey haze: spread thin, the cloud's own turbidity
     and the water round it hide its colour, and only near the wound, where it
     is dense, does it read red. Filtered red at every density, the thin edge
     of a patch (most of its area) took a third of the green and blue out of
     whatever was under it: over bright sand in the clear shallows, salmon
     pink. So the film's filter is this grey at the thin end, and the red
     comes in as the density goes from 0.35 to 0.9 (the cloud's own filter
     does the same by its optical depth). */
  const SLICK_GREY = 0xcabaab;                            // display sRGB transmittance, the thin end
  // the film's filter: grey to red by density d, raised to d * k
  const BLOOD_FILTER_GLSL = [
    "vec3 cbzBloodFilter(vec3 grey, vec3 red, float d, float k) {",
    "  vec3 c = mix(grey, red, smoothstep(0.35, 0.9, d));",
    "  return pow(clamp(c, vec3(0.001), vec3(1.0)), vec3(d * k));",
    "}",
  ].join("\n");
  function displayColor(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }
  const PUFF_VIS = 0.4, LID_GAP = 0.18; // drawn rim as a fraction of the quad; lid clearance
  const PUFF_MAX = 512;                 // hard allocation; the live cap is puffCap()
  function puffCap() { return CBZ.qScale ? CBZ.qScale(180, 440) : 300; }

  /* ============================================================
     THE CLOUD IS A LEDGER OF BLOOD (owner, 2026-11-22: "attack in water ...
     aka cloud in water").
     ------------------------------------------------------------
     It was a set of authored wisps: a bite a puff or two a metre across for
     two or three seconds, a kill a 4 m plume gone in nine, and the whole
     plume capped at 45% of the view. Attack footage is the other thing: a
     big, dark, deep red cloud billowing out of the wound, trailing behind
     the victim and the animal that has it, hanging in the water and
     thinning over tens of seconds. So every puff now carries the BLOOD in
     it, in litres, and how dark it is follows from that blood spread
     through the water it has taken in:
       • haemoglobin takes green light out of whole blood at ~26,500 /m, so
         a sphere of radius r holding L litres is, through its middle, a
         green optical depth of 12.65 L / r^2; blue goes about as fast, red
         hardly at all. 0.1 L in a metre-wide ball is opaque: dark red. The
         same 0.1 L three metres across is a faint stain.
       • a puff BILLOWS open off the wound (the jet's own turbulence and the
         thrashing: up to a metre in its first second), then spreads by eddy
         diffusion (r grows as sqrt(4 K t); K is a few thousandths of m^2/s:
         Okubo's dye patches a metre to ten across spread at 0.0002-0.003,
         a wave-stirred top layer a little faster; the hundredths this had
         grew a bite into a five-metre haze in twenty seconds), and the
         water slowly takes its blood below seeing (L decays
         over a couple of minutes). It thins because it grows: nothing is
         told to fade until the very end of its life.
       • the flow is a real one: a femoral or carotid artery opened by a bite
         pours ~1.5 L a minute (0.025 L/s) and falls away as the pressure
         goes; a bite's first gush is 0.1-0.3 L; a body a shark tears apart
         puts 1-3 L in the water in its first seconds.
     WHAT IT LOOKS LIKE: RED, FROM EVERY SIDE (2026-11-22, round nine: the
     first cut of this ledger was a filter that took light away and a max-
     blended red where it was thick, and most of a real cloud is thin: in
     the game it read as a grey-brown smoke, half the size of the live
     cloud, black where it was dense). Blood in water sends red light back
     at the eye from above, from below and from the side, and takes the
     green and the blue out of what is behind it. So the cloud is two
     instanced draws over one geometry:
       • the ABSORPTION (multiply): haemoglobin's own filter on the water
         behind the cloud, green and blue taken out, red let through, so a
         thin edge over turquoise, blue water or sand goes toward red and
         never toward pink, grey or green;
       • the IN-SCATTER (alpha-over): the cloud's own deep red laid over
         that, its opacity the blood in the column (1 - e^-k d, past the
         rim below), its red darker where the column is dense, deeper down
         and at night, never black.
     What is drawn is the blood as SEEN: the optical depth of the ledger
     times CLOUD_SEEN, because a cloud of red cells is seen well before its
     green absorption alone would darken the water (they scatter far more
     than they absorb). The colours are display sRGB, as the slick's are.
     NO EDGE ANYWHERE (round ten: a short, hard rim read as red cotton wool,
     clusters of opaque red balls, and the trail as a dotted line of rings).
     Blood in water has no edge: its density falls off smoothly into the
     water, with darker and lighter swirls through it. So every puff is a
     swirl of density with a long soft fall-off (cloudTexture), its opacity
     grows smoothly with it (never a floor, never a threshold), and no puff
     is denser through its middle than CLOUD_D_CAP: past that its opacity
     would saturate almost to its rim and the rim would harden again.
     SEEN FROM ABOVE IT IS UNDER THE WATER (round ten: drawn as a billboard
     slid onto the surface, its top half stood out of the sea as a solid red
     object). Every point of a puff knows how far under the live surface it
     is: what would stand above the water is not drawn, and the rest is
     seen through the surface the way world/water_spec.js's sea sees
     everything under it, with this point's own depth for the column (the
     sea's sheet can only use the bed's): the surface reflects Fresnel's
     share; the water over it takes it away, red first, on the daylight's
     way down to the blood and on its way back up the refracted line of
     sight (CLOUD_VEIL: the live cloud's own 0.3 a metre straight down,
     which is what near-shore water does to a thing's contrast, not the
     sea's clear-water absorption alone); a low look over deep water sees
     nothing under it; and deeper is softer (its texture is read from a
     blurrier level). From under the water it is lit by the daylight that
     reaches its depth (WATER_EXT), and the water between it and the eye is
     the fog. */
  const TAU_PER_L = 12.65;              // green optical depth through a sphere's middle: per litre, per m^2 of radius^2
  const CLOUD_SEEN = 1.3;               // what is drawn: the ledger's optical depth, as seen
  const CLOUD_D_CAP = 0.85;             // seen depth through a puff's middle, at most (its rim stays soft)
  const CLOUD_OVER = 1.15;              // in-scatter opacity per unit of seen depth
  const CLOUD_ABS = [0.03, 0.8, 1.0];   // absorption per unit of seen depth: red passes, green and blue go
  const CLOUD_EDGE = 0xa01313;          // display sRGB: a thin cloud's red, lit
  const CLOUD_CORE = 0x5e090a;          // display sRGB: a dense cloud's red
  const CLOUD_CORE_D = [0.15, 0.85];      // seen depth from which the dense red comes in, to where it has
  const WATER_EXT = [0.37, 0.065, 0.04];// per metre: the sea's own clear water (cbzWaterShade's ab + 0.02): the daylight down to the blood
  const CLOUD_VEIL = [0.32, 0.15, 0.14];// per metre of sight line: what the water over it takes of a cloud seen from above (the live cloud's own 0.3 a metre down, red first)
  const L_TAU = 140;                    // s: the water taking a cloud's blood below seeing
  const CHUM_LPS = 0.025;               // L/s at chum rate 1: a femoral or carotid artery opened (1.5 L/min)
  const LENS_FLOOR = 0.35;              // a cloud the lens is inside still shows this much of itself
  const glslF = (v) => (Math.round(v * 1000) / 1000).toFixed(3);
  const glslV3 = (a) => "vec3(" + a.map(glslF).join(", ") + ")";

  // FOUR SWIRLS, NOT FOUR BALLS: a 2x2 atlas of density, each cell a disc
  // whose coordinates a slow noise field has pushed round (so its outline is
  // ragged and its fall-off long, never a circle) with streaks of thicker
  // and thinner blood through it, fading to nothing well inside the cell.
  // Overlapping, turned and growing at their own rates, the puffs of one
  // cloud make a mass with no seam, no disc and no ring in it. Its mip levels
  // are what a deeper cloud is read from. Value noise over one small table of
  // dice, computed a couple of dozen rows a frame once a sea is drawn (about
  // a quarter second, never a hitch), or all at once if a bite comes first.
  const CT_N = 256, CT_C = 128;
  let cloudTex = null, cloudData = null, cloudLat = null, cloudDens = null, cloudRow = 0, cloudWarm = false;
  function cloudRows(n) {
    if (cloudRow >= 4 * CT_C) return false;
    if (!cloudData) {
      cloudData = new Uint8Array(CT_N * CT_N * 4);
      cloudDens = new Float32Array(CT_C * CT_C);
      cloudLat = new Float32Array(64 * 64);
      let sd = 977;
      for (let i = 0; i < cloudLat.length; i++) { sd = (Math.imul(sd, 1664525) + 1013904223) >>> 0; cloudLat[i] = sd / 4294967296; }
    }
    const L = cloudLat, D = cloudDens;
    const noise = function (x, y) {
      const x0 = Math.floor(x), y0 = Math.floor(y);
      let fx = x - x0, fy = y - y0;
      fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
      const ix = x0 & 63, iy = y0 & 63, ix1 = (ix + 1) & 63, iy1 = (iy + 1) & 63;
      const a = L[iy * 64 + ix], b = L[iy * 64 + ix1], c = L[iy1 * 64 + ix], d = L[iy1 * 64 + ix1];
      return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
    };
    const fbm = function (x, y) {
      return noise(x, y) * 0.5714 + noise(x * 2.03 + 17.1, y * 2.03 + 3.7) * 0.2857 + noise(x * 4.1 + 5.3, y * 4.1 + 29.9) * 0.1429;
    };
    const end = Math.min(4 * CT_C, cloudRow + n);
    for (; cloudRow < end; cloudRow++) {
      const k = (cloudRow / CT_C) | 0, y = cloudRow % CT_C, s = 7.3 + k * 13.1;
      const py = (y + 0.5) / CT_C * 2 - 1;
      for (let x = 0; x < CT_C; x++) {
        const px = (x + 0.5) / CT_C * 2 - 1;
        // the swirl: the disc's own coordinates pushed round by a slow field
        const qx = px + (fbm(px * 1.7 + s, py * 1.7 + 7.7) - 0.5) * 0.75;
        const qy = py + (fbm(px * 1.7 + s + 23.3, py * 1.7 + 41.9) - 0.5) * 0.75;
        const r2 = (qx * qx + qy * qy) / (0.86 * 0.86);
        // a long soft fall-off to nothing, ragged where the swirl pushed it,
        // and nothing near the cell's own border whatever the swirl did
        const e1 = r2 >= 1 ? 0 : 1 - r2, env = e1 * e1 * Math.pow(e1, 0.4);
        const pr = Math.sqrt(px * px + py * py), edge = pr >= 0.97 ? 0 : (pr <= 0.78 ? 1 : 1 - Math.pow((pr - 0.78) / 0.19, 2));
        // thicker and thinner blood through it
        let nn = fbm(qx * 2.6 + s + 5.0, qy * 2.6 - 3.0 + s);
        nn = nn * nn * (3 - 2 * nn);
        D[y * CT_C + x] = env * edge * (0.3 + 0.95 * nn);
      }
      if (y === CT_C - 1) {
        // the cell is done: into the atlas, its densest point full
        let mx = 0;
        for (let i = 0; i < D.length; i++) if (D[i] > mx) mx = D[i];
        const ox = (k & 1) * CT_C, oy = (k >> 1) * CT_C;
        for (let yy = 0; yy < CT_C; yy++) for (let x = 0; x < CT_C; x++) {
          const o = ((oy + yy) * CT_N + ox + x) * 4;
          cloudData[o] = cloudData[o + 1] = cloudData[o + 2] = 255;
          cloudData[o + 3] = Math.round(255 * D[yy * CT_C + x] / (mx || 1));
        }
      }
    }
    return cloudRow < 4 * CT_C;
  }
  function cloudTexture() {
    if (cloudTex) return cloudTex;
    // (what is not worked out yet comes in the next pictures, a cell at a time, while the cloud is still opening:
    // all of it at once was the longest frame of a shark attack)
    cloudRows(8);
    cloudTex = new THREE.DataTexture(cloudData, CT_N, CT_N, THREE.RGBAFormat);
    cloudTex.generateMipmaps = true;
    cloudTex.minFilter = THREE.LinearMipmapLinearFilter;
    cloudTex.magFilter = THREE.LinearFilter;
    cloudTex.wrapS = cloudTex.wrapT = THREE.ClampToEdgeWrapping;
    cloudTex.needsUpdate = true;
    if (cloudRow >= 4 * CT_C) { cloudLat = null; cloudDens = null; }
    return cloudTex;
  }

  // ---- state: parallel typed arrays, swap-remove, never reallocated ----------
  const P_X = new Float32Array(PUFF_MAX), P_Y = new Float32Array(PUFF_MAX), P_Z = new Float32Array(PUFF_MAX);
  const P_VX = new Float32Array(PUFF_MAX), P_VY = new Float32Array(PUFF_MAX), P_VZ = new Float32Array(PUFF_MAX);
  const P_T = new Float32Array(PUFF_MAX), P_LIFE = new Float32Array(PUFF_MAX), P_IN = new Float32Array(PUFF_MAX);
  const P_R0 = new Float32Array(PUFF_MAX), P_RB = new Float32Array(PUFF_MAX), P_K = new Float32Array(PUFF_MAX), P_L = new Float32Array(PUFF_MAX);
  const P_DRAG = new Float32Array(PUFF_MAX), P_RISE = new Float32Array(PUFF_MAX);
  const P_PH = new Float32Array(PUFF_MAX), P_PH2 = new Float32Array(PUFF_MAX), P_FQ = new Float32Array(PUFF_MAX), P_WOB = new Float32Array(PUFF_MAX);
  const P_ROT = new Float32Array(PUFF_MAX), P_SPIN = new Float32Array(PUFF_MAX);
  const P_CX = new Float32Array(PUFF_MAX), P_CZ = new Float32Array(PUFF_MAX), P_CT = new Float32Array(PUFF_MAX);
  const P_SY = new Float32Array(PUFF_MAX), P_SURF = new Uint8Array(PUFF_MAX), P_SH = new Uint8Array(PUFF_MAX), P_ID = new Uint32Array(PUFF_MAX);
  const puffs = { length: 0 };          // goreAudit / clearGore read .length
  const PUFF_FIELDS = [P_X, P_Y, P_Z, P_VX, P_VY, P_VZ, P_T, P_LIFE, P_IN, P_R0, P_RB, P_K, P_L, P_DRAG, P_RISE,
    P_PH, P_PH2, P_FQ, P_WOB, P_ROT, P_SPIN, P_CX, P_CZ, P_CT, P_SY, P_SURF, P_SH, P_ID];
  let puffSeq = 0;
  // a puff's radius at age t: the billow off the wound, then eddy diffusion
  function puffR(i, t) { return P_R0[i] + P_RB[i] * (1 - Math.exp(-t / 0.9)) + Math.sqrt(4 * P_K[i] * t); }
  // the blood still in it
  function puffL(i, t) { return P_L[i] * Math.exp(-t / L_TAU); }
  function puffIndex(id) { if (!id) return -1; for (let k = puffs.length - 1; k >= 0; k--) if (P_ID[k] === id) return k; return -1; }
  // the live cloud, for a probe: where each puff is, its radius, the blood in
  // it, the optical depth through its middle and how dark its depth makes it
  CBZ._gorePlumeState = function () {
    const out = [];
    for (let i = 0; i < puffs.length; i++) {
      const t = P_T[i], f = t / P_LIFE[i], r = puffR(i, t), L = puffL(i, t);
      const fin = t < P_IN[i] ? t / P_IN[i] : 1;
      const depth = P_SY[i] - P_Y[i];
      const tau = TAU_PER_L * L / (r * r) * fin * (f > 0.75 ? 1 - (f - 0.75) / 0.25 : 1);
      out.push({ x: P_X[i], y: P_Y[i], z: P_Z[i], r: r, L: L, tau: tau, seen: Math.min(CLOUD_D_CAP, tau * CLOUD_SEEN), depth: depth, t: t });
    }
    return out;
  };

  // ---- the one draw call ------------------------------------------------------
  let plumeMesh = null, scatMesh = null, plumeGeo = null, aPos = null, aMisc = null;
  const PLUME_VS = [
    "attribute vec4 iPos;",   // xyz centre, w = quad size (m)
    "attribute vec4 iMisc;",  // x seen optical depth through the middle, y the live surface over it, z rotation, w swirl cell 0..3
    "uniform float uAbove; uniform vec2 uCur;",       // (the current round the lens: its way, as long as it is strong, 0..1)
    "varying vec4 vAff; varying float vLitW; varying float vA; varying vec3 vTint; varying float vSee; varying float vBias;",
    "#include <fog_pars_vertex>",
    "void main() {",
    "  float cell = floor(iMisc.w), drawn = fract(iMisc.w) * 1.1;",
    "  vec2 cuv = vec2(mod(cell, 2.0), floor(cell * 0.5 + 0.01)) * 0.5 + (uv * 0.96 + 0.02) * 0.5;",
    "  vec4 mvPosition = modelViewMatrix * vec4(iPos.xyz, 1.0);",
    "  float vz = -mvPosition.z;",
    "  float c = cos(iMisc.z), s = sin(iMisc.z);",
    "  vec2 q = position.xy * iPos.w;",
    "  vec2 rq = vec2(c * q.x - s * q.y, s * q.x + c * q.y);",
    // THE WATER DRAWS IT OUT: longer down the current the older it is, narrower across, its top ahead of its foot. A puff that only
    // grew stayed a ball, and a dozen of them a red bush
    "  vec2 dr = (viewMatrix * vec4(uCur.x, 0.0, uCur.y, 0.0)).xy; float dl = length(dr);",
    "  if (dl > 0.001) { vec2 dn = dr / dl; float k = 1.7 * dl * drawn, al = dot(rq, dn); vec2 ac = rq - dn * al; rq = dn * (al * (1.0 + k) + rq.y * 0.55 * k) + ac / (1.0 + 0.38 * k); }",
    "  mvPosition.xy += rq;",
    "  float lit = rq.y / max(iPos.w, 0.001) + 0.5;",        // how far up the puff this corner is, on screen
    // this corner in the world, and how far under the live surface over the
    // puff it stands: what would stand above the water is not drawn, from
    // either side of it
    "  vec3 wp = iPos.xyz + vec3(viewMatrix[0][0] * rq.x + viewMatrix[0][1] * rq.y, viewMatrix[1][0] * rq.x + viewMatrix[1][1] * rq.y, viewMatrix[2][0] * rq.x + viewMatrix[2][1] * rq.y);",
    "  float lid = iMisc.y - wp.y;",
    "  float h = max(lid, 0.0);",
    "  vA = iMisc.x;",
    "  if (uAbove > 0.5) {",
    // THROUGH THE SURFACE (see NO EDGE ANYWHERE): Fresnel, red taken first
    // over the path down and back up the refracted sight line, a low look
    // over deep water seeing nothing under it, deeper read softer
    "    vec3 toEye = cameraPosition - wp;",
    "    float ndv = clamp(toEye.y / max(length(toEye), 0.001), 0.0, 1.0);",
    "    float F = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);",
    "    float cosT = sqrt(max(0.0, 1.0 - (1.0 - ndv * ndv) / 1.7769));",
    "    vec3 Tv = exp(-" + glslV3(CLOUD_VEIL) + " * h * (1.0 + 1.0 / max(cosT, 0.2)));",
    // (blood that has reached the top is in the surface, not under it: the
    // part within a hand's depth of it shows clear, as the film over it does)
    "    vSee = (1.0 - F * smoothstep(0.0, 0.35, h)) * Tv.g * mix(1.0, smoothstep(0.22, 0.55, ndv), smoothstep(0.3, 1.5, h));",
    "    vTint = max(Tv / max(Tv.g, 0.001), vec3(0.3));",
    "    vBias = clamp(h * 0.7, 0.0, 2.5);",
    /* Then this corner is slid along its own line of sight to just over
       the surface (a few percent of the eye's height over it): the same
       place on screen, now in front of the sea's depth, and still behind
       whatever stands out of the water there (the body floating in it). */
    "    float lift = clamp(0.03 * (cameraPosition.y - iMisc.y), 0.02, 0.3);",
    "    float up = cameraPosition.y - iMisc.y - lift;",
    // (a crest over the puff higher than the eye: left where it is, behind it)
    "    mvPosition.xyz *= up > 0.0 ? clamp(up / max(0.001, cameraPosition.y - wp.y), 0.02, 1.0) : 1.0;",
    "  } else {",
    // UNDER IT: lit by the daylight that reaches this depth (red first); the
    // water between the blood and the eye is the fog. A LENS INSIDE THE
    // CLOUD sees murk, not a red screen.
    "    vTint = max(exp(-" + glslV3(WATER_EXT) + " * h) * exp(-0.05 * h), vec3(0.09));",
    "    vSee = 1.0;",
    "    vBias = 0.0;",
    "    vA *= mix(" + LENS_FLOOR.toFixed(3) + ", 1.0, smoothstep(0.35 * iPos.w, 0.9 * iPos.w + 1.2, vz));",
    "  }",
    "  gl_Position = projectionMatrix * mvPosition;",
    // (the corners were slid along their sight lines by different amounts:
    // their texture, rim and light are spread over the quad as the screen
    // sees it, not weighted by those depths, or the swirl would be dragged
    // toward the nearer corners)
    "  vAff = vec4(cuv, lid, 1.0) * gl_Position.w;",
    "  vLitW = lit * gl_Position.w;",
    "  #ifdef USE_FOG",
    "  vFogDepth = vz;",
    "  #endif",
    "}",
  ].join("\n");
  // the fragment's share of it: the swirl's coordinates, how far under the
  // surface it is, how high up the puff
  const PLUME_FS_AFF = [
    "  float iw = 1.0 / vAff.w;",
    "  vec2 vUv = vAff.xy * iw;",
    "  float vLid = vAff.z * iw;",
    "  float vLit = vLitW * iw;",
  ].join("\n");
  const PLUME_FOG_GLSL = [
    "  float wf = 0.0;",
    "  #ifdef USE_FOG",
    "    #ifdef FOG_EXP2",
    "      wf = 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth);",
    "    #else",
    "      wf = smoothstep(fogNear, fogFar, vFogDepth);",
    "    #endif",
    "  #endif",
    "  wf = clamp(wf, 0.0, 1.0);",
  ].join("\n");
  function plumeReady() {
    const sc = scene();
    if (!sc) return false;
    if (!plumeMesh) {
      const quad = new THREE.PlaneGeometry(1, 1);
      plumeGeo = new THREE.InstancedBufferGeometry();
      plumeGeo.setIndex(quad.index);
      plumeGeo.setAttribute("position", quad.attributes.position);
      plumeGeo.setAttribute("uv", quad.attributes.uv);
      aPos = new THREE.InstancedBufferAttribute(new Float32Array(PUFF_MAX * 4), 4);
      aMisc = new THREE.InstancedBufferAttribute(new Float32Array(PUFF_MAX * 4), 4);
      aPos.setUsage(THREE.DynamicDrawUsage); aMisc.setUsage(THREE.DynamicDrawUsage);
      plumeGeo.setAttribute("iPos", aPos);
      plumeGeo.setAttribute("iMisc", aMisc);
      plumeGeo.instanceCount = 0;
      // 1 — THE ABSORPTION: what the blood takes out of the light behind it
      const mat = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
          map: { value: null },
          uAbove: { value: 0 }, uCur: { value: new THREE.Vector2() },
        }]),
        vertexShader: PLUME_VS,
        fragmentShader: [
          "uniform sampler2D map; uniform float uAbove;",
          "varying vec4 vAff; varying float vLitW; varying float vA; varying vec3 vTint; varying float vSee; varying float vBias;",
          "#include <fog_pars_fragment>",
          "void main() {",
          PLUME_FS_AFF,
          // the seen optical depth through this column of the puff (read
          // softer the deeper it is under the surface)
          "  float tx = texture2D(map, vUv, vBias).a;",
          // what would stand above the water is not drawn: seen from above,
          // the cut is as ragged as the swirl itself (the swell is not flat
          // and the blood at the top spreads along it), never a ruled line
          "  float d = tx * vA * (uAbove > 0.5 ? smoothstep(-0.25, 0.4, vLid + (tx - 0.4) * 0.5) : smoothstep(0.0, 0.25, vLid));",
          "  if (d < 0.004) discard;",
          // what it filters out of the light coming up through the surface
          "  vec3 m = mix(vec3(1.0), exp(-d * " + glslV3(CLOUD_ABS) + "), vSee);",
          // the water column in front of it takes the filter away, not tints it
          PLUME_FOG_GLSL,
          "  m = mix(m, vec3(1.0), wf);",
          "  gl_FragColor = vec4(m, 1.0);",
          "  #include <colorspace_fragment>",
          "}",
        ].join("\n"),
        transparent: true, depthWrite: false, fog: true, toneMapped: false,
        // MULTIPLY, and the canvas keeps its own alpha
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      });
      mat.uniforms.map.value = cloudTexture();
      mat._shared = true; if (CBZ.smokeAir) CBZ.smokeAir.own(mat);
      plumeMesh = new THREE.Mesh(plumeGeo, mat);
      plumeMesh.frustumCulled = false;   // instances span the sea; the quad's own bounds are meaningless
      plumeMesh.renderOrder = 5;
      plumeMesh.name = "gore.plume";
      // 2 — THE IN-SCATTER: the blood's own deep red, laid over (alpha-over)
      // what the absorption left: opaque where the column holds a lot of
      // blood, thin at the edges; darker where it is dense, deeper still
      // down in the water, the tops of the lobes catching the light
      const smat = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
          map: { value: null },
          cEdge: { value: displayColor(CLOUD_EDGE) },
          cCore: { value: displayColor(CLOUD_CORE) },
          uLight: { value: 1 },
        }]),
        vertexShader: PLUME_VS,
        fragmentShader: [
          "uniform sampler2D map; uniform vec3 cEdge; uniform vec3 cCore; uniform float uLight; uniform float uAbove;",
          "varying vec4 vAff; varying float vLitW; varying float vA; varying vec3 vTint; varying float vSee; varying float vBias;",
          "#include <fog_pars_fragment>",
          "void main() {",
          PLUME_FS_AFF,
          "  float tx = texture2D(map, vUv, vBias).a;",
          "  float d = tx * vA * (uAbove > 0.5 ? smoothstep(-0.25, 0.4, vLid + (tx - 0.4) * 0.5) : smoothstep(0.0, 0.25, vLid));",
          "  if (d < 0.004) discard;",
          // its opacity grows smoothly with the blood in the column: no
          // floor, no threshold, so it has no edge; seen from above, what
          // of it the surface and the water over it let through
          "  float a = (1.0 - exp(-d * " + glslF(CLOUD_OVER) + ")) * vSee;",
          "  vec3 c = mix(cEdge, cCore, smoothstep(" + glslF(CLOUD_CORE_D[0]) + ", " + glslF(CLOUD_CORE_D[1]) + ", d)) * vTint;",
          // the light it sends back is the daylight it has: at night it is a
          // dark cloud, not a lamp
          "  c *= (0.82 + 0.18 * smoothstep(0.1, 0.95, vLit)) * uLight;",
          PLUME_FOG_GLSL,
          "  gl_FragColor = vec4(c, a * (1.0 - wf));",
          "  #include <colorspace_fragment>",
          "}",
        ].join("\n"),
        transparent: true, depthWrite: false, fog: true, toneMapped: false,
        // ALPHA-OVER, and the canvas keeps its own alpha
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      });
      smat.uniforms.map.value = cloudTexture();
      // one camera state for both passes
      smat.uniforms.uAbove = mat.uniforms.uAbove;
      smat.uniforms.uCur = mat.uniforms.uCur;
      smat._shared = true; if (CBZ.smokeAir) CBZ.smokeAir.own(smat);
      scatMesh = new THREE.Mesh(plumeGeo, smat);
      scatMesh.frustumCulled = false;
      scatMesh.renderOrder = 5.5;
      scatMesh.name = "gore.plume-red";
    }
    if (plumeMesh.parent !== sc) sc.add(plumeMesh);
    if (scatMesh.parent !== sc) sc.add(scatMesh);
    return true;
  }

  function copyPuff(d, s) { for (let k = 0; k < PUFF_FIELDS.length; k++) PUFF_FIELDS[k][d] = PUFF_FIELDS[k][s]; }
  function killPuff(i) { const last = --puffs.length; if (i !== last) copyPuff(i, last); }

  /* puff(x,y,z, vx,vy,vz, litres, r0, rBillow, K, life, fadeIn) -> id
     the blood a puff carries (L); the radius it is born at; what the jet's
     turbulence opens it by in its first second or so; how fast it spreads
     after that (K, m^2/s). Full: the most-SPENT live puff is recycled, never
     the fresh one refused — the newest blood is the blood the player is
     looking at. */
  function puff(x, y, z, vx, vy, vz, litres, r0, rb, K, life, fadeIn) {
    if (!plumeReady() || !(litres > 0)) return 0;
    PLUME_AUDIT.puffs++; PLUME_AUDIT.litres += litres;
    let i = puffs.length;
    const cap = Math.min(PUFF_MAX, puffCap());
    if (i >= cap) {
      let best = 0, bf = -1;
      for (let k = 0; k < puffs.length; k++) { const f = P_T[k] / P_LIFE[k]; if (f > bf) { bf = f; best = k; } }
      i = best;
    } else puffs.length++;
    // CLAMP AT SPAWN against this puff's own column: a plume born half out of
    // the water is the "mist over the sea" read
    const surf = seaY(x, z);
    const lid = surf - LID_GAP - Math.min(r0, 0.5);
    if (y > lid) y = lid;
    P_X[i] = x; P_Y[i] = y; P_Z[i] = z;
    P_VX[i] = vx; P_VY[i] = vy; P_VZ[i] = vz;
    P_T[i] = 0; P_LIFE[i] = life; P_IN[i] = fadeIn || 0.25;
    P_R0[i] = r0; P_RB[i] = rb; P_K[i] = K; P_L[i] = litres;
    P_DRAG[i] = 0.12 + Math.random() * 0.1;          // water kills momentum in a second
    P_RISE[i] = -0.01 + Math.random() * 0.04;         // blood is a shade denser than the sea: it barely drifts
    P_PH[i] = Math.random() * 6.28; P_PH2[i] = Math.random() * 6.28;
    P_FQ[i] = 0.5 + Math.random() * 0.7; P_WOB[i] = 0.04 + Math.random() * 0.06;
    P_ROT[i] = Math.random() * 6.28; P_SPIN[i] = (Math.random() - 0.5) * 0.25;
    P_CX[i] = 0; P_CZ[i] = 0; P_CT[i] = 0; P_SY[i] = surf; P_SURF[i] = 0;
    P_SH[i] = (Math.random() * 4) | 0; P_ID[i] = ++puffSeq;
    return P_ID[i];
  }

  // a ballistic droplet reborn in the sea: water kills a drop's momentum in
  // centimetres. Most drops just join the cloud they came from — only about a
  // third leave a wisp of their own, or a burst of forty drops is forty clouds.
  function puffFromBit(x, y, z, vx, vy, vz, size, mist) {
    if (Math.random() > (mist ? 0.15 : 0.3)) return;
    puff(x, y, z, vx * 0.08, 0, vz * 0.08, 0.004 + Math.min(0.03, size * 0.05), 0.1, 0.12 + Math.min(0.5, size), 0.005, 8 + Math.random() * 6, 0.2);
  }

  let curT = 0, puffTurn = 0;
  function updatePuffs(dt) {
    const n0 = puffs.length; puffTurn++;
    if (cloudTex && cloudRow < 4 * CT_C) {
      const c = (cloudRow / CT_C) | 0; cloudRows(10);
      if (((cloudRow / CT_C) | 0) !== c) cloudTex.needsUpdate = true;
      if (cloudRow >= 4 * CT_C) { cloudLat = null; cloudDens = null; }
    }
    for (let i = n0 - 1; i >= 0; i--) {
      const t = (P_T[i] += dt);
      if (t >= P_LIFE[i]) { killPuff(i); continue; }
      const dg = Math.pow(P_DRAG[i], dt);
      P_VX[i] *= dg; P_VZ[i] *= dg;
      P_VY[i] = P_RISE[i] + (P_VY[i] - P_RISE[i]) * dg;
      const f = t / P_LIFE[i];
      const rr = puffR(i, t);
      // the surface and current are broad slow fields: staggered re-sample,
      // except a puff near the lid, which tracks the moving swell every frame.
      const nearSurf = P_SURF[i] === 1 || P_Y[i] + rr > P_SY[i] - 1.5;
      // (a big cloud's puffs take turns, four pictures round: the sea's height is a sum of thirty waves)
      if (nearSurf && (n0 < 60 || ((i + puffTurn) & 3) === 0)) P_SY[i] = seaY(P_X[i], P_Z[i]);
      P_CT[i] -= dt;
      if (P_CT[i] <= 0) {
        P_CT[i] = 0.45 + Math.random() * 0.3;
        if (!nearSurf) P_SY[i] = seaY(P_X[i], P_Z[i]);
        if (CBZ.waterField && CBZ.waterField.currentAt) {
          try {
            const c = CBZ.waterField.currentAt(P_X[i], P_Z[i], undefined, _cur);
            P_CX[i] = isFinite(c.x) ? c.x * 0.6 : 0; P_CZ[i] = isFinite(c.z) ? c.z * 0.6 : 0;
          } catch (e) { P_CX[i] = P_CZ[i] = 0; }
        }
      }
      P_PH[i] += dt * P_FQ[i];
      const ph = P_PH[i], wob = P_WOB[i];
      P_X[i] += (P_VX[i] + P_CX[i] + Math.sin(ph) * wob) * dt;
      P_Z[i] += (P_VZ[i] + P_CZ[i] + Math.cos(ph * 0.83 + P_PH2[i]) * wob) * dt;
      P_Y[i] += (P_VY[i] + Math.sin(ph * 0.61 + P_PH2[i]) * wob * 0.4) * dt;
      P_ROT[i] += P_SPIN[i] * dt;
      // THE SURFACE IS A LID: blood arriving there spreads along it. A puff's
      // middle is held a little under the swell (a big cloud hugs the
      // surface and widens along it, it is not shoved metres down as it
      // grows), and the shader cuts what would stand above the water.
      const lid = P_SY[i] - LID_GAP - Math.min(rr, 0.5);
      if (P_Y[i] > lid) {
        P_Y[i] = lid;
        if (P_VY[i] > 0) P_VY[i] = 0;
        if (!P_SURF[i]) {
          // what reaches the top spreads there: part of this puff's blood
          // joins the film over it (the rest hangs on under it)
          P_SURF[i] = 1;
          filmAdd(P_X[i], P_Z[i], puffL(i, t) * 0.3 * (1 - f));
        }
      }
    }
    // ---- write the instance buffers (live count only) ----
    const n = puffs.length;
    if (!plumeGeo) return;
    plumeGeo.instanceCount = n;
    if (!n) return;
    const ap = aPos.array, am = aMisc.array;
    const cp = CBZ.camera && CBZ.camera.position;
    const camSea = cp ? seaY(cp.x, cp.z) : 0;
    const camAtLine = !!cp && Math.abs(cp.y - camSea) < 1.5;
    /* WHICH SIDE OF THE SEA IS THE LENS ON. The sea writes depth and draws in
       the transparent pass (renderOrder -1/0). Drawn before it, the sea's
       sheet veils what is under it by the BED's column and adds a sand
       estimate's colour over it (it cannot know how deep a cloud is, and a
       red one under the turquoise shallows came out teal). So the cloud draws
       after the sea, and from above every corner of a puff is seen through
       the surface by its own depth and then slid along its own sight line to
       just over the surface (see THROUGH THE SURFACE in the shader). Seen
       from above it draws before the film on the surface (3): the blood
       that has reached the top lies over the blood under it. From below,
       last of the water's layers, in front of the surface and its film. */
    const above = !!(cp && cp.y > camSea + 0.05);
    plumeMesh.renderOrder = above ? 2 : 5; scatMesh.renderOrder = above ? 2.5 : 5.5;
    const U = plumeMesh.material.uniforms;
    U.uAbove.value = above ? 1 : 0;
    if (cp && CBZ.waterField && CBZ.waterField.currentAt && (curT -= dt) <= 0) {
      curT = 0.5; let x = 0.25, z = 0.12;                         // (there is always some drift)
      try { const c = CBZ.waterField.currentAt(cp.x, cp.z, undefined, _cur); if (isFinite(c.x) && isFinite(c.z)) { x += c.x * 1.6; z += c.z * 1.6; } } catch (e) {}
      const l = Math.hypot(x, z), m = Math.max(0.35, Math.min(1, l)) / (l || 1); U.uCur.value.set(x * m, z * m);
    }
    {
      const nA = CBZ.nightAmount;
      scatMesh.material.uniforms.uLight.value = 1 - 0.7 * (typeof nA === "number" && isFinite(nA) ? Math.max(0, Math.min(1, nA)) : 0);
    }
    // what each puff covers of the view (its drawn disc over the frustum's
    // cross-section where it is), for the lens budget below
    const cam = CBZ.camera, me = cam && cam.matrixWorld ? cam.matrixWorld.elements : null;
    const tanH = cam && cam.fov ? Math.tan(cam.fov * Math.PI / 360) : 0.6, asp = cam && cam.aspect ? cam.aspect : 1.6;
    let clear = 0, nearN = 0;            // log of the share of the view no puff covers; puffs the lens is in
    for (let i = 0; i < n; i++) {
      const t = P_T[i], f = t / P_LIFE[i];
      const rr = puffR(i, t), sc = rr / PUFF_VIS;
      // its blood through its middle (the optical depth, as seen): it thins
      // because it grows; it fades in over the bloom, and out only at the
      // very end of its life
      const fin = t < P_IN[i] ? t / P_IN[i] : 1;
      let alpha = CLOUD_SEEN * TAU_PER_L * puffL(i, t) / (rr * rr) * fin * (f > 0.75 ? 1 - (f - 0.75) / 0.25 : 1);
      const depth = P_SY[i] - P_Y[i];
      /* NO BAND AT THE WATERLINE. Puffs held under the lid all sit at the
         same height, and from a camera at the surface a row of them reads as
         one long flat smear along the waterline. Blood that has reached the
         top is the slick's job: a puff fades out as its rim nears the lid,
         and fades harder when the lens itself is at the waterline, looking
         along that row edge-on. */
      const rimGap = depth - Math.min(rr, 0.5) - LID_GAP;      // 0 when pinned
      let sf = rimGap / 1.2; sf = sf < 0 ? 0 : (sf > 1 ? 1 : sf);
      alpha *= camAtLine && !(cp.y > camSea) ? 0.45 + 0.55 * sf : 0.7 + 0.3 * sf;
      // (no denser through its middle than the cap: its rim stays soft)
      if (alpha > CLOUD_D_CAP) alpha = CLOUD_D_CAP;
      const o = i * 4;
      ap[o] = P_X[i]; ap[o + 1] = P_Y[i]; ap[o + 2] = P_Z[i]; ap[o + 3] = sc;
      // (the live surface over it: what stands above the water is cut, and
      // from above its depth is the column it is seen through)
      am[o] = alpha; am[o + 1] = P_SY[i]; am[o + 2] = P_ROT[i]; am[o + 3] = P_SH[i] + 0.9 * (1 - Math.exp(-t / 5));
      LC_W[i] = 0; LC_N[i] = 0;
      if (me) {
        // in front of the lens only, thinned as the shader thins it when the
        // lens is inside it
        const rx = P_X[i] - me[12], ry = P_Y[i] - me[13], rz = P_Z[i] - me[14];
        const vz = -(rx * me[8] + ry * me[9] + rz * me[10]);
        if (vz > 0.05) {
          // the lens is in it, or at its edge
          const reach = 1.15 * rr + 0.5;
          if (rx * rx + ry * ry + rz * rz < reach * reach) { LC_N[i] = 1; nearN++; }
          const inLens = LENS_FLOOR + (1 - LENS_FLOOR) * Math.max(0, Math.min(1, (vz - 0.35 * sc) / (0.55 * sc + 1.2)));
          const half = vz * tanH, disc = Math.PI * rr * rr;
          // its seen depth averaged over its disc, and its share of the view
          LC_D[i] = alpha * inLens * 0.5;
          LC_W[i] = Math.min(1, disc / (4 * half * half * asp));
          clear += Math.log(Math.max(1e-6, 1 - (1 - Math.exp(-CLOUD_OVER * LC_D[i])) * LC_W[i]));
        }
      }
    }
    /* THE LENS BUDGET. However many puffs a kill puts round the camera, the
       blood they add up to may cover at most LENS_COVER of the view (each
       puff's opacity over its disc times the share of the screen it covers,
       overlapping as independent cover does: one minus the product of what
       each leaves clear, not their sum, which counted a cloud seen whole
       from a few metres off as several screens). A shark kill right in
       front of the lens fills most of the view, and that is real; a screen
       gone solid is not: what thins is the blood the lens is IN (or at the
       edge of), every such puff by the same factor (the one that brings the
       cover to the budget, never below a quarter), so the murk round the lens
       opens and the cloud beyond keeps its shape and its red. A cloud seen
       whole from outside it, however much of the view it fills, is left as
       it is: thinned, it was a pale pink-and-mauve veil over the bright
       surface. */
    const cover = 1 - Math.exp(clear);
    PLUME_AUDIT.cover = cover;
    if (cover > LENS_COVER && nearN) {
      let lo = 0.25, hi = 1;
      for (let it = 0; it < 10; it++) {
        const k = (lo + hi) * 0.5;
        let cl = 0;
        for (let i = 0; i < n; i++) if (LC_W[i] > 0) cl += Math.log(Math.max(1e-6, 1 - (1 - Math.exp(-CLOUD_OVER * (LC_N[i] ? k : 1) * LC_D[i])) * LC_W[i]));
        if (1 - Math.exp(cl) > LENS_COVER) hi = k; else lo = k;
      }
      for (let i = 0; i < n; i++) if (LC_N[i]) am[i * 4] *= lo;
      PLUME_AUDIT.lensCut++;
    }
    aPos.needsUpdate = true; aMisc.needsUpdate = true;
  }
  const LENS_COVER = 0.85;
  const LC_D = new Float32Array(PUFF_MAX), LC_W = new Float32Array(PUFF_MAX), LC_N = new Uint8Array(PUFF_MAX);   // the lens budget's per-puff scratch

  // ONE BITE, ONE CLOUD. Several producers answer the same bite (wounds.js's
  // chunk burst, goreImpact, the fallback in marine_predation...) inside the
  // same few frames. A second bloom on the same spot is the "red wall" — it
  // is cut to a third instead of stacking.
  let lastBloomX = 1e9, lastBloomY = 0, lastBloomZ = 0, lastBloomT = -1;
  let plumeClock = 0;
  const PLUME_AUDIT = { puffs: 0, blooms: 0, kills: 0, chumPuffs: 0, cover: 0, lensCut: 0, litres: 0, chumLitres: 0 };   // lifetime emit counts (goreAudit)

  // public: an UNDERWATER blood bloom at a wound. `amount` 0.3..3: ~0.5 is a
  // nick, 1 a real bite, 2+ a torn artery. THE GUSH: what a bite or a tear
  // lets out at once (0.05 + 0.09 L an amount, an artery 0.08 L more), thrown
  // out of the wound along `dir` in a handful of puffs that billow open into
  // one dark cloud and hang in the water for half a minute.
  // A FLOOD IS MUD: a spoonful in a ton of it is gone at once, and nobody who drowns bleeds. (city/waterfield.js: the tsunami's, the river's over its banks)
  function inFlood(x, z) { try { return !!(CBZ.cityFloodDepthAt && CBZ.cityFloodDepthAt(x, z) > 0.12) || !!(CBZ.tsuSilt && CBZ.tsuSilt.live && CBZ.tsuSilt.at(x, z) > 0.3); } catch (e) { return false; } }
  CBZ.goreBloom = function (x, y, z, opts) {
    if (!waterOn() || !CBZ.scene || inFlood(x, z)) return;
    opts = opts || {};
    const d2 = dist2Cam(x, z);
    if (CBZ.camera && CBZ.camera.position && d2 > 90 * 90) return;
    const lod = d2 > 45 * 45 ? 0.5 : 1;
    let amt = Math.max(0.3, Math.min(3, opts.amount == null ? 1 : opts.amount));
    {
      const ex = x - lastBloomX, ey = y - lastBloomY, ez = z - lastBloomZ;
      if (plumeClock - lastBloomT < 0.3 && ex * ex + ey * ey + ez * ez < 2.5 * 2.5) amt *= 0.35;
      else { lastBloomX = x; lastBloomY = y; lastBloomZ = z; lastBloomT = plumeClock; }
    }
    const art = !!opts.arterial;
    PLUME_AUDIT.blooms++;
    let dx = 0, dy = 0, dz = 0;
    if (opts.dir) {
      dx = +opts.dir.x || 0; dy = +opts.dir.y || 0; dz = +opts.dir.z || 0;
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (l > 0.001) { dx /= l; dy /= l; dz /= l; } else { dx = dy = dz = 0; }
    }
    const litres = 0.05 + 0.09 * amt + (art ? 0.08 : 0);
    const big = Math.min(1.7, 0.6 + amt * 0.4);
    const nb = Math.max(2, Math.round((2.5 + amt * 1.4 + (art ? 1 : 0)) * lod));
    for (let i = 0; i < nb; i++) {
      const a = Math.random() * 6.28, r = Math.random() * 0.12 * big;
      const sp = (art ? 1.0 : 0.6) + Math.random() * 0.6;
      puff(x + Math.cos(a) * r, y + (Math.random() - 0.5) * 0.15, z + Math.sin(a) * r,
        dx * sp + Math.cos(a) * sp * 0.35, dy * sp * 0.5, dz * sp + Math.sin(a) * sp * 0.35,
        litres / nb, 0.16 + Math.random() * 0.1, (0.3 + Math.random() * 0.35) * big,
        0.005 + Math.random() * 0.004, 24 + Math.random() * 14, 0.18);
    }
    /* FROM ABOVE, THE STAIN IS THE BLOOD AS WELL. A wound near the top puts
       part of what it lets out straight into the top layer (its own budget,
       not the 0.3 s arrival throttle, which a bite would lose to the trail). */
    const topD = seaY(x, z) - y;
    if (topD < 2) filmAdd(x, z, litres * 0.35 * (1 - topD / 2));
  };

  /* ---- THE FILM ON TOP: BLOOD AT THE SURFACE IS A LEDGER, NOT A TIMER -----
     Blood is a little denser than sea water; it does not float. What reads
     from above as a "slick" is the top of the cloud just under the surface,
     so it can never be wider than the blood that is there, and it is gone in
     seconds as that blood mixes down. Every producer (a bite's bloom, a
     bleeder near the top, a kill, a puff reaching the lid, a drop punching
     through, the swash) hands the LITRES it put in the top layer to filmAdd.
     A deposit near a live patch joins it (no second disc on the same blood);
     a patch's area follows the blood in it now (FILM_M2_PER_L a litre) and
     never shrinks back, its density is that blood over that area, and the
     blood mixes away with FILM_TAU. So a body bleeding at the top for a
     minute holds a patch the size of a few seconds of its bleeding, and a
     kill's patch is gone within ten seconds of the last blood reaching it.
     Nothing is laid per tick, and nothing outlives its blood.
     Drawn as a filter (multiply), like the cloud: a faint grey-brown
     darkening of the water where it is thin, red only where it is thick,
     never a red sheet. The old film was a 4 m alpha disc per
     call, held 14 s and faded over 9 more, laid by a dice roll every chum
     tick: a sheet that spread metres wide and kept growing. */
  const FILM_M2_PER_L = 2.4;       // area a litre covers at the threshold of being seen
  const FILM_TAU = 6.2;            // s: the top layer's blood mixing down
  const FILM_L_PER_AMOUNT = 0.16;  // goreSlick's 0.3..3 'amount' as litres at the top
  const FILM_A = 0.72;             // the film's density at its freshest
  const FILM_GONE = 0.004;         // litres: below this the patch is water again
  let slickN = 0;                  // live water films (kept in step by freeSlick)
  function slickCap() { return CBZ.qScale ? CBZ.qScale(8, 20) : 12; }

  /* A FILM LIES ON THE SEA THAT IS DRAWN, ALL OF IT. It was a flat disc set
     6 cm over the swell's height at its middle, and the sea writes depth, so
     wherever the drawn surface rose more than that under its spread (the
     swell across a 3 m patch, the rings and wakes of the wake field, the
     entry rings) the crests came through it as sea-coloured holes in a
     ragged edge. Now it is a fine grid, and while one of the two sanctioned
     sheets is drawn (the island's ocean, the city's sea: city/waterfield.js
     names them) every point of it is moved by THAT SHEET'S OWN VERTEX
     PROGRAM: its source, re-read from the live material, with its uniform
     objects shared by reference. Same swell rows at the same clock, the same
     shoaling and mesh-spacing cut, the same wake field and entry rings, the
     same floods; the only change is that the film's points are where they are
     in the world instead of round the camera. Whatever the sea learns to do,
     the film does too. With no such sheet (a battle arena's own CPU swell)
     the grid is seated point by point on the surface the game reads, which
     is the surface those arenas draw. Two shared materials; a film's own
     numbers go up in onBeforeRender. */
  // ~0.3 m between points on a 2.5 m film: a wake ring 1-2 m long and a hand
  // high, which the sea carries at its own 0.5 m spacing, stays under it
  const FILM_RINGS = 9, FILM_SEG = 56;
  const FILM_LIFT = 0.07;                // m over the drawn surface (both meshes are linear between points)
  const FILM_GEOS = [];                  // free list: a film's grid outlives it
  // a disc of rings, its outline wobbled by randomly phased sines of the
  // direction (no two films share a silhouette, none is a perfect circle);
  // the texture's round falloff is stretched to that outline
  function filmGeo() {
    const g = FILM_GEOS.pop();
    if (g) {
      const P = g.attributes.position.array;
      for (let i = 2; i < P.length; i += 3) P[i] = 0;
      g.attributes.position.needsUpdate = true;
      return g;
    }
    const nv = 1 + FILM_RINGS * FILM_SEG;
    const pos = new Float32Array(nv * 3), uv = new Float32Array(nv * 2), idx = [];
    const p1 = Math.random() * 6.28, p2 = Math.random() * 6.28, p3 = Math.random() * 6.28;
    uv[0] = 0.5; uv[1] = 0.5;
    for (let r = 0; r < FILM_RINGS; r++) {
      const rr = (r + 1) / FILM_RINGS;
      for (let k = 0; k < FILM_SEG; k++) {
        const a = k / FILM_SEG * 6.2832, v = 1 + r * FILM_SEG + k;
        const w = 1 + 0.16 * Math.sin(a * 3 + p1) + 0.13 * Math.sin(a * 5 + p2) + 0.09 * Math.sin(a * 7 + p3);
        pos[v * 3] = Math.cos(a) * rr * w; pos[v * 3 + 1] = Math.sin(a) * rr * w;
        uv[v * 2] = Math.cos(a) * rr * 0.5 + 0.5; uv[v * 2 + 1] = Math.sin(a) * rr * 0.5 + 0.5;
      }
    }
    for (let k = 0; k < FILM_SEG; k++) idx.push(0, 1 + k, 1 + (k + 1) % FILM_SEG);
    for (let r = 0; r + 1 < FILM_RINGS; r++) for (let k = 0; k < FILM_SEG; k++) {
      const a0 = 1 + r * FILM_SEG + k, a1 = 1 + r * FILM_SEG + (k + 1) % FILM_SEG, b0 = a0 + FILM_SEG, b1 = a1 + FILM_SEG;
      idx.push(a0, b0, b1, a0, b1, a1);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.userData.filmGrid = true;
    return geo;
  }

  const FILM_FS = [
    "uniform sampler2D uFilmMap;",
    "uniform vec3 uFilmCol;",
    "uniform vec3 uFilmGrey;",
    "uniform float uFilmA;",
    "varying vec2 vFilmUv;",
    BLOOD_FILTER_GLSL,
    "void main() {",
    "  float a = clamp(texture2D(uFilmMap, vFilmUv).a * uFilmA, 0.0, 1.0);",
    "  if (a < 0.004) discard;",
    "  gl_FragColor = vec4(cbzBloodFilter(uFilmGrey, uFilmCol, a, 1.0), 1.0);",
    "  #include <colorspace_fragment>",
    "}",
  ].join("\n");
  function filmUniforms() {
    return {
      uFilmMap: { value: bloodTexture() },
      uFilmCol: { value: displayColor(SLICK_COL) },
      uFilmGrey: { value: displayColor(SLICK_GREY) },
      uFilmA: { value: 0 },
      uFilmLift: { value: FILM_LIFT },
      uFilmFloor: { value: -1e9 },
    };
  }
  function filmMaterial(vs, uniforms, defines) {
    const m = new THREE.ShaderMaterial({
      name: "gore-film", uniforms: uniforms, vertexShader: vs, fragmentShader: FILM_FS,
      transparent: true, depthWrite: false, depthTest: true, fog: false, toneMapped: false,
      // a FILTER on the water (like the cloud): multiply, canvas alpha kept
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      // the same nudge every sheet riding the sea takes (world/tsunami_sheet.js)
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    });
    if (defines) m.defines = Object.assign({}, defines);
    // rm() never disposes a _shared material; these two live as long as their sea
    m._shared = true;
    if (CBZ.smokeAir) CBZ.smokeAir.own(m);
    return m;
  }
  // the CPU-seated grid: its points carry their own heights (filmSeat)
  let filmFlat = null;
  function filmFlatMat() {
    if (!filmFlat) filmFlat = filmMaterial([
      "varying vec2 vFilmUv;",
      "void main() {",
      "  vFilmUv = uv;",
      "  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);",
      "}",
    ].join("\n"), filmUniforms(), null);
    return filmFlat;
  }
  // the sanctioned sheet in the scene now, if it is one of the shared sea
  // programs (an "arena" or "city" kind: world/water_spec.js waterSeaMaterial)
  function liveSeaMesh() {
    const cands = [CBZ.surv && CBZ.surv.arena && CBZ.surv.arena.ocean, CBZ.citySea];
    for (let i = 0; i < cands.length; i++) {
      const m = cands[i];
      if (!m || !m.isMesh || m.visible === false) continue;
      const ud = m.material && m.material.userData;
      if (!ud || !ud.waterUniforms || (ud.waterKind !== "arena" && ud.waterKind !== "city")) continue;
      let o = m;
      while (o.parent) o = o.parent;
      if (o === CBZ.scene) return m;
    }
    return null;
  }
  // the sea's own vertex program with the film's points in place of the
  // camera disc's, lifted FILM_LIFT, held over a floor, and carrying its uv
  const SEA_MAIN = "void main() {", SEA_PROJ = "  vec4 mvPosition = viewMatrix * vec4(wWorld, 1.0);";
  const SEA_DISC = "vec2 wXZ = vec2(cameraPosition.x + wBase.x, cameraPosition.z + wBase.z);", SEA_WORLD = "vec2 wXZ = wBase.xz;";
  function filmSeaVS(src) {
    if (typeof src !== "string" || src.indexOf(SEA_MAIN) < 0 || src.indexOf(SEA_PROJ) < 0) return null;
    if (src.indexOf(SEA_DISC) >= 0) src = src.replace(SEA_DISC, SEA_WORLD);
    else if (src.indexOf(SEA_WORLD) < 0) return null;
    return src
      .replace(SEA_MAIN, "uniform float uFilmLift;\nuniform float uFilmFloor;\nvarying vec2 vFilmUv;\n" + SEA_MAIN)
      .replace(SEA_PROJ, "  wWorld.y = max(wWorld.y + uFilmLift, uFilmFloor);\n  vFilmUv = uv;\n" + SEA_PROJ);
  }
  let filmSea = null;        // { sea, src, mat } while a shared sea program is drawn
  let filmSeaNo = null;      // a sea material whose program could not be read (not retried)
  // (the frame loop moves every film onto the material filmSync hands it)
  function filmSeaDrop() {
    const old = filmSea;
    filmSea = null;
    if (!old) return;
    if (filmWarmMesh) filmWarmMesh.material = filmFlatMat();
    old.mat.dispose();
  }
  // once a frame while films live: the material every film draws with now
  function filmSync() {
    const sea = liveSeaMesh();
    if (filmSea && (!sea || sea.material !== filmSea.src)) filmSeaDrop();
    if (sea && !filmSea && sea.material !== filmSeaNo) {
      const vs = filmSeaVS(sea.material.vertexShader);
      if (!vs) filmSeaNo = sea.material;
      else {
        // the sea's uniform OBJECTS (its clock, rows, field, wake, rings) and the film's own
        const U = Object.assign({}, sea.material.uniforms, filmUniforms());
        filmSea = { sea: sea, src: sea.material, mat: filmMaterial(vs, U, sea.material.defines) };
      }
    }
    if (filmSea) filmSea.sea = sea;
    return filmSea ? filmSea.mat : filmFlatMat();
  }
  /* THE FIRST KILL DOES NOT COMPILE IT. The film's program is the sea's whole
     vertex program, so it is built the first second a sea is drawn with gore
     on and queued with the game's other programs (core/fxwarm.js
     CBZ.shaderQueue: the driver compiles it off the frame), not compiled on
     the frame of the first kill. The stand-in carries a film grid's
     attributes (position, uv), which is what keys the program. */
  let filmWarmT = 0, filmWarmMesh = null;
  function filmWarm(dt) {
    if ((filmWarmT -= dt) > 0) return;
    filmWarmT = 1;
    if (!waterOn()) return;
    // the cloud's swirls are computed while a sea is drawn and nothing bleeds
    if (!cloudTex && liveSeaMesh()) cloudWarm = true;
    if (!CBZ.shaderQueue) return;
    const mat = filmSync();
    if (!filmSea || (filmWarmMesh && filmWarmMesh.material === mat)) return;
    if (!filmWarmMesh) {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3));
      g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(6), 2));
      filmWarmMesh = new THREE.Mesh(g, mat);
      filmWarmMesh.name = "gore-film-warm";
    }
    filmWarmMesh.material = mat;
    try { CBZ.shaderQueue(filmWarmMesh, { full: true }); } catch (e) {}
  }
  // a film's own numbers, set on the shared material just before it draws
  function filmBeforeRender(renderer, scene, camera, geometry, material) {
    const s = this.userData.film, U = material && material.uniforms;
    if (!s || !U || !U.uFilmA) return;
    U.uFilmA.value = s.drawA || 0;
    U.uFilmFloor.value = s.floorW != null ? s.floorW : -1e9;
    material.uniformsNeedUpdate = true;
  }
  let filmCpuDear = false;           // (per scene: clearGore resets it)
  // where the film lies: on a shared sea program the sheet's rest height (its
  // program adds the swell, rings and wake per point) and a floor; otherwise
  // every point on the surface the game reads. Neither ever goes under the
  // sand the film was born on, or under standing floodwater it is in.
  function filmSeat(s) {
    const m = s.m;
    let floor = s.floorY != null ? s.floorY + 0.03 : -1e9;
    if (CBZ.groundWaterSurfaceY) {
      try { const gw = +CBZ.groundWaterSurfaceY(m.position.x, m.position.z); if (isFinite(gw)) floor = Math.max(floor, gw + FILM_LIFT); } catch (e) {}
    }
    s.floorW = floor;
    const g = m.geometry, P = g.attributes.position.array, nv = P.length / 3;
    if (filmSea && m.material === filmSea.mat) {
      if (s.zSet) {               // heights a CPU seat left in the grid
        for (let i = 2; i < P.length; i += 3) P[i] = 0;
        g.attributes.position.needsUpdate = true;
        s.zSet = false;
      }
      filmSea.sea.updateWorldMatrix(true, false);
      m.position.y = filmSea.sea.matrixWorld.elements[13];
      return;
    }
    const c = Math.cos(m.rotation.z), sn = Math.sin(m.rotation.z), sx = m.scale.x, sy = m.scale.y;
    const ox = m.position.x, oz = m.position.z;
    const base = Math.max(seaY(ox, oz) + FILM_LIFT, floor);
    m.position.y = base;
    if (filmCpuDear) {
      // the surface the game reads is too dear to read at every point (a
      // full sea twin with no sea program found): flat at its middle's height
      if (s.zSet) {
        for (let i = 2; i < P.length; i += 3) P[i] = 0;
        g.attributes.position.needsUpdate = true;
        s.zSet = false;
      }
      return;
    }
    const t0 = performance.now();
    for (let v = 0; v < nv; v++) {
      const lx = P[v * 3] * sx, ly = P[v * 3 + 1] * sy;
      // (the film lies on its back: local x stays x, local y runs along -z)
      const wx = ox + lx * c - ly * sn, wz = oz - (lx * sn + ly * c);
      P[v * 3 + 2] = Math.max(seaY(wx, wz) + FILM_LIFT, floor) - base;
    }
    g.attributes.position.needsUpdate = true;
    s.zSet = true;
    // a battle arena's swell reads all 505 points in ~0.03 ms; a sea twin
    // would take tens of ms a seat: once is enough to know
    if (performance.now() - t0 > 4) filmCpuDear = true;
  }
  // retire a splat: a land mark's slot goes back to its layer, a film's grid to
  // the free list (its material is one of the two shared ones). EVERY splat
  // removal path goes through this, which is also what keeps slickN honest.
  function freeSlick(s) {
    if (!s) return;
    if (s.slot != null) { ldRelease(s); return; }   // a land mark: slot + transform back to the pool
    if (s.water) {
      slickN--;
      if (slickN < 0) slickN = 0;
      if (s.m) s.m.userData.film = null;
      const geo = s.m && s.m.geometry;
      if (geo && geo.userData && geo.userData.filmGrid) {
        if (FILM_GEOS.length < slickCap()) FILM_GEOS.push(geo); else geo.dispose();
      }
    }
    rm(s.m);
  }
  // out of the picture, and not at his heels; or `far` metres off
  function offLens(p, far) { const d2 = dist2Cam(p.x, p.z); return d2 > far * far || d2 > 100 && !!CBZ.sightCanSee && !CBZ.sightCanSee(p.x, p.y, p.z, 1); }
  // full: the patch with the least blood left goes (never the freshest)
  function recycleFarSlick() {
    let worst = -1, least = Infinity;
    for (let i = 0; i < splats.length; i++) {
      const s = splats[i];
      if (!s.water) continue;
      const v = (s.L || 0) - (offLens(s.m.position, 60) ? 1 : 0);
      if (v < least) { least = v; worst = i; }
    }
    if (worst >= 0) { freeSlick(splats[worst]); splats.splice(worst, 1); }
  }
  const SLICK_LOD2 = 130 * 130;   // beyond this a film of blood on water is nothing
  const FILM_AUDIT = { added: 0, joined: 0, made: 0 };
  // Wave-synced surface water blood dye film (rides live sea mesh vertex shader;
  // zero floating opaque underwater billboards).
  function filmAdd(x, z, litres, opts) {
    if (!(litres > 0) || !waterOn() || !CBZ.scene) return;
    if (dist2Cam(x, z) > SLICK_LOD2) return;
    FILM_AUDIT.added += litres;
    let best = null, bd = Infinity;
    for (let i = 0; i < splats.length; i++) {
      const p = splats[i];
      if (!p.water || p.bt > 0) continue;
      const dx = p.m.position.x - x, dz = p.m.position.z - z, d = Math.sqrt(dx * dx + dz * dz);
      if (d < (p.R || 0) + 0.8 && d < bd) { bd = d; best = p; }
    }
    if (best && !(opts && (opts.vx || opts.vz))) {
      const k = litres / (best.L + litres);
      best.m.position.x += (x - best.m.position.x) * k * 0.5;
      best.m.position.z += (z - best.m.position.z) * k * 0.5;
      best.L += litres;
      FILM_AUDIT.joined++;
      return;
    }
    if (slickN >= slickCap()) recycleFarSlick();
    if (splats.length > landCap()) recycleFarSplat();
    const o = opts || {};
    const floorY = isFinite(+o.floorY) ? +o.floorY : null;
    const m = new THREE.Mesh(filmGeo(), filmSync());
    m.rotation.x = -Math.PI / 2;
    m.rotation.z = Math.random() * 6.28;
    m.position.set(x, seaY(x, z), z);
    m.renderOrder = 3; m.scale.set(0.05, 0.05, 1);
    m.frustumCulled = false;
    m.onBeforeRender = filmBeforeRender;
    scene().add(m);
    const bt = Math.max(0, +o.decay || 0);
    slickN++;
    FILM_AUDIT.made++;
    splats.push({
      m, water: true, t: 0, L: litres, R: 0, hold: Infinity, fade: 1, grow: 0, max: 0,
      ax: 0.82 + Math.random() * 0.36, az: 0.82 + Math.random() * 0.36,
      cx: 0, cz: 0, curT: 0, syT: 0,
      bx: +o.vx || 0, bz: +o.vz || 0, bt, bt0: bt || 1, floorY, bedK: filmBedK(x, z),
      drawA: 0, floorW: -1e9,
    });
    m.userData.film = splats[splats.length - 1];
    filmSeat(splats[splats.length - 1]);
  }
  /* OVER A BRIGHT BED IT IS FAINTER STILL. In the clear shallows the sand a
     metre down is the brightest thing under the film, and any filter over it
     shows; in deep water the column under it is dark. The film's density is
     scaled by how much water is under it: two fifths in ankle-deep water,
     all of it from three metres. */
  function filmBedK(x, z) {
    let d = 3;
    if (CBZ.cityWaterDepthAt) { try { const w = +CBZ.cityWaterDepthAt(x, z); if (isFinite(w)) d = w; } catch (e) {} }
    const t = Math.max(0, Math.min(1, (d - 0.6) / 2.4));
    return 0.4 + 0.6 * t * t * (3 - 2 * t);
  }
  /* public: blood ON the water surface (what a boat sees). `amount` is the
     old 0.3..3 scale (a nick .. a kill), taken now as the litres it puts in
     the top layer; opts: { vx, vz, decay, floorY } a film THROWN somewhere
     (the swash lifting blood off the sand and hurling it seaward) instead of
     simply bleeding where it is. */
  CBZ.goreSlick = function (x, z, amount, opts) {
    if (inFlood(x, z)) return null;
    const amt = Math.max(0.3, Math.min(3, amount == null ? 1 : amount));
    filmAdd(x, z, amt * FILM_L_PER_AMOUNT, opts);
  };
  CBZ.goreFilmAudit = function () {
    let n = 0, L = 0, area = 0, seen = 0, maxR = 0, maxA = 0;
    for (let i = 0; i < splats.length; i++) {
      const p = splats[i];
      if (!p.water) continue;
      const ar = Math.PI * (p.R || 0) * (p.R || 0) * p.ax * p.az;
      n++; L += p.L || 0; area += ar; seen += ar * (p.filmA || 0) / FILM_A;
      maxR = Math.max(maxR, (p.R || 0) * Math.max(p.ax, p.az)); maxA = Math.max(maxA, p.drawA || 0);
    }
    // area: every patch's outline; seen: that area weighted by how dense the
    // blood in it still is (what reads as stained water)
    return { films: n, litres: L, area: area, seen: seen, maxR: maxR, maxOpacity: maxA, added: FILM_AUDIT.added, joined: FILM_AUDIT.joined, made: FILM_AUDIT.made,
      cover: PLUME_AUDIT.cover, lensCut: PLUME_AUDIT.lensCut, puffs: puffs.length,
      plumeLitres: PLUME_AUDIT.litres, chumLitres: PLUME_AUDIT.chumLitres,
      // marks that would have been stamped on ground under standing water, sent into it instead
      intoSea: { pools: SEA_AUDIT.pools, drops: SEA_AUDIT.drops, smearsCut: SEA_AUDIT.smearsCut, wall: SEA_AUDIT.wall } };
  };
  // a drop or a stump reaching the top: its few centilitres join the film
  function surfaceSlick(x, z, amt) {
    if (inFlood(x, z)) return null;
    filmAdd(x, z, amt * 0.05);
    return true;
  }

  /* THE KILL CLOUD — a death is a PLUME that clears, not weather.
     ------------------------------------------------------------------
     A bite is a gush (goreBloom). A death is one bigger bloom plus a few
     big lobes round the body holding the litres a torn body lets out, fed
     for a few seconds more by a chum handle as it sinks, and a stain
     overhead. It is the biggest blood event in the game: a deep red mass
     four to five metres across that hangs for about a minute and goes out
     lobe by lobe (measured from above, in node, 2026-11-22: 12-17 m^2 of
     red for the minute after a kill, where the cloud it replaced showed
     under 1 m^2).
     The old one seeded 16 shell
     puffs that grew exponentially to 50-160 m sprites for 7-13 s — a wall of
     pink with the chase camera inside it, which hid the very kill it was for.

     ONCE PER DEATH, enforced here: wildlife_tame, marine_predation and
     wounds.js's death scan can all answer the same death within a frame or
     two, and two kill clouds on one corpse was the default, not the edge
     case. A second call within 4 m and 2 s is refused. */
  const KC_X = new Float32Array(4), KC_Z = new Float32Array(4), KC_T = new Float32Array(4).fill(-99);
  let kcI = 0;
  CBZ.goreKillCloud = function (x, y, z, opts) {
    if (inFlood(x, z)) return null;
    if (!waterOn() || !CBZ.scene) return false;
    if (typeof x !== "number" || typeof y !== "number" || typeof z !== "number") return false;
    if (!isFinite(x) || !isFinite(y) || !isFinite(z)) return false;
    if (!woundInWater(x, y, z)) return false;         // a land death is not this
    opts = opts || {};
    const size = Math.max(0.4, Math.min(3, opts.size == null ? 1 : opts.size));
    const d2 = dist2Cam(x, z);
    if (CBZ.camera && CBZ.camera.position && d2 > 110 * 110) return false;
    for (let k = 0; k < 4; k++) {
      const ex = x - KC_X[k], ez = z - KC_Z[k];
      if (plumeClock - KC_T[k] < 2 && ex * ex + ez * ez < 16) return true;   // already bleeding here
    }
    // KILLS STACK in normal play (thirty eaten in forty seconds): count the
    // recent ones and thin each new plume, so a frenzy is a murky patch of
    // water rather than a red wall.
    let recent = 0;
    for (let k = 0; k < 4; k++) if (plumeClock - KC_T[k] < 6) recent++;
    KC_X[kcI] = x; KC_Z[kcI] = z; KC_T[kcI] = plumeClock; kcI = (kcI + 1) & 3;
    PLUME_AUDIT.kills++;
    const lod = (d2 > 55 * 55 ? 0.5 : 1) / (1 + recent * 0.5);
    // 1 — the bloom at the wound (goreBloom's own merge would cut it if a bite
    //     burst just fired here, so reset that memory: this one is the kill)
    lastBloomT = -1;
    CBZ.goreBloom(x, y, z, { amount: Math.min(2.4, 0.9 + size * 0.7) * (recent ? 0.6 : 1), arterial: true });
    // 2 — the body of it: a few big lobes round the body holding most of the
    //     blood a torn body lets out at once (0.6 + 0.9 L a size: a shark's
    //     kill on a person is ~1.5-2.5 L), opening for a few seconds and
    //     hanging there for a minute as they spread and thin.
    const Lk = (0.6 + 0.9 * size) * (recent ? 0.6 : 1);
    const n = Math.max(2, Math.round((2 + size * 1.5) * lod));
    const rad = 0.3 + size * 0.35;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28, r = rad * (0.3 + Math.random() * 0.7);
      puff(x + Math.cos(a) * r, y + (Math.random() - 0.3) * rad, z + Math.sin(a) * r,
        Math.cos(a) * 0.25, 0.02, Math.sin(a) * 0.25,
        Lk * 0.8 / n, 0.25 + size * 0.12, (0.6 + size * 0.4) * (0.7 + Math.random() * 0.3),
        0.008 + Math.random() * 0.005, 45 + Math.random() * 25, 0.5);
    }
    // 3 — the body keeps leaking while it sinks
    if (opts.trail !== false) {
      try { CBZ.goreChum(x, y, z, 0.8, 10 + size * 6); } catch (e) {}
    }
    // and the stain overhead: from a boat, that dark patch IS the kill (the
    // litres of it that reach the top layer from this depth)
    const kd = seaY(x, z) - y;
    if (kd < 3) filmAdd(x, z, (0.7 + 0.5 * size) * FILM_L_PER_AMOUNT * (recent ? 0.5 : 1) * (1 - kd / 3));
    return true;
  };

  /* ============================================================
     THE AIRBORNE BLOOD — everything that leaves a body through the air.

     OWNER, 2026-09-28: "Blood is very good on the ground, but blood flying
     out of people is very geometric and dumb." What he was looking at, read
     off the code this replaced:
       * A DROP was its own Mesh: SphereGeometry(1,7,5), a 35-facet ball,
         scaled to a 2-5 cm radius and stretched a RANDOM 2-4x (not by its
         speed) into an 8-40 cm faceted dart. Lambert-lit, so each facet
         caught the sun as a flat plane; opaque, with a hard silhouette;
         falling at 24 m/s^2 with no air drag. 22-32 of them per kill, born up
         a 1.2 m vertical column, one draw call each.
       * THE MIST was a camera-facing quad with its OWN new MeshBasicMaterial
         (a material allocated per puff, a draw call per puff) on
         bloodTexture(), whose alpha is solid to 55% of its radius: a DISC.
         Coloured 0x8a0b10/0xb01218 and tone mapped, it came out a bright
         saturated red, and it grew 3.2x in half a second: flat red plates
         swelling in the air.
     Faceted darts and flat discs: that is "geometric".

     WHAT IT IS NOW. One InstancedBufferGeometry draws every drop and every
     puff in the air in ONE draw call. Each instance is a quad built in
     SCREEN space by the vertex shader: it runs from where the drop was one
     exposure ago to where it is now (a real motion streak, length = speed x
     shutter), it is as wide as the drop actually projects (never under ~1.5
     px, with its alpha paying for the difference), and the fragment shader
     cuts a soft capsule out of it. A streak smeared over more pixels is
     fainter, as a photographed one is. Nothing has a facet or a lit face.
       * DROPS are real sizes: 0.3-4.6 mm radius in a gunshot's exit spray
         (heavy, medium, fine: see shotBlood), 1.5-5 mm for a blade's heavy
         drops. Gravity, plus quadratic air drag with the terminal speed a
         drop that size really has. Every drop is swept against the world
         and marks what it meets (WHERE A DROP STOPS, WHAT A DROP LEAVES):
         the floor, a wall face, a frame, a top, an underside, sized by the
         drop and its impact speed, stretched by its impact angle, tail
         pointing the way it was going.
       * MIST is thrown down the shot line, dragged to a stop within a metre
         and gone in 0.2-0.4 s. Each puff is drawn from the hole to where it
         has got to, narrow behind and wide in front, and tears into shreds
         as it ages. A puff that reaches a surface stops at it and leaves a
         fine speckle.
       * Every drop CARRIES ITS BLOOD (AVOL, ml): what lands on the floor is
         what left the body, and the floor adds it up (BLOOD COLLECTS WHERE
         IT LANDS).
     COLOUR is a FILTER, exactly as the stain's is: the air layer MULTIPLIES
     the drawn frame, per channel, with green/blue falling faster than red
     at partial coverage. Worked through core/renderer.js's grade and the
     sRGB framebuffer, the old lit drop came out (255,63,81) on its sunlit
     facets and the old mist (255,80,93): candy pink-red. Alpha-blending any
     honest dark red instead still goes pink over pale concrete and MAUVE
     over sky wherever it is thin (a 0.4 veil of #600609 over sky is hue 287).
     A filter cannot: a drop over pale concrete is (95,7,8), over sky
     (75,6,10), and the thinnest edge of a puff is a darker red, not a pink
     one. It also takes the scene's light for free — a drop in a dark cell or
     at night is as dark as blood there is, it never glows.
     COST: one draw call, one program, no texture, fixed typed arrays, a hard
     cap that recycles, counts LOD'd by distance at spawn, no per-frame
     allocation. Ground marks cost what they always cost (one stain slot).
  ============================================================ */
  const AIR_MAX = 1400;                            // hard allocation; the live cap is airCap()
  function airCap() { return CBZ.qScale ? CBZ.qScale(360, 1400) : 900; }
  const AIR_G = 12;                                // world units/s^2 (a rig is ~2 units tall)
  // How fast blood takes each colour out of what is behind it (the drawn frame is
  // multiplied by exp(-thickness x this)): a drop is thick, a puff mostly air.
  const AIR_K_DROP = [0.95, 3.7, 3.4], AIR_K_MIST = [0.50, 2.1, 2.4];
  const AX = new Float32Array(AIR_MAX), AY = new Float32Array(AIR_MAX), AZ = new Float32Array(AIR_MAX);
  const AVX = new Float32Array(AIR_MAX), AVY = new Float32Array(AIR_MAX), AVZ = new Float32Array(AIR_MAX);
  const AR = new Float32Array(AIR_MAX);            // drop radius / puff start size (m)
  const AS1 = new Float32Array(AIR_MAX);           // puff end size (m)
  const AT = new Float32Array(AIR_MAX), AL = new Float32Array(AIR_MAX), AA = new Float32Array(AIR_MAX);
  const AK = new Float32Array(AIR_MAX);            // drop: quadratic drag g/vt^2; puff: linear drag /s
  const ATR = new Float32Array(AIR_MAX), ABRK = new Float32Array(AIR_MAX);   // stream stretch + breakup
  const AFL = new Float32Array(AIR_MAX), AFT = new Float32Array(AIR_MAX);    // floor cache + re-read timer
  const AFX = new Float32Array(AIR_MAX), AFZ = new Float32Array(AIR_MAX);    // where that floor was read
  const ASEA = new Float32Array(AIR_MAX), AMG = new Float32Array(AIR_MAX);   // sea timer, mark-size override
  const AMK = new Float32Array(AIR_MAX);           // mark-size multiplier (drops that merge on landing)
  const AKIND = new Uint8Array(AIR_MAX), AMARK = new Uint8Array(AIR_MAX);    // 0 drop / 1 mist; leaves a mark
  const AVV = new Int8Array(AIR_MAX), AVG = new Uint16Array(AIR_MAX);        // the car volume it stops in + its generation
  // THE BLOOD IT CARRIES (ml). A drop is a sphere of its radius unless it is
  // a piece of a stream that carries more than it is drawn as (a heavy flow
  // leaves a wound as fewer, fuller drops): what lands is what it carried.
  const AVOL = new Float32Array(AIR_MAX);
  // THE SWEEP: where the drop (or puff) was when its path was last tested
  // against the solids (APX..APZ) and how long until the next test (ASW).
  // Every drop traces the chord it flew since then through sweepHit, so no
  // drop ever passes through a wall, a jamb, a door frame, a leaf or a crate,
  // and a drop through an opening (a doorway, a vent, between bars) flies on
  // to what is beyond it. A test the frame's budget could not afford is not
  // lost: the drop keeps flying, the chord grows, and the next test covers
  // all of it; a drop about to touch the floor is always tested first.
  const APX = new Float32Array(AIR_MAX), APY = new Float32Array(AIR_MAX), APZ = new Float32Array(AIR_MAX);
  const ASW = new Float32Array(AIR_MAX);
  const AIR_FIELDS = [AX, AY, AZ, AVX, AVY, AVZ, AR, AS1, AT, AL, AA, AK, ATR, ABRK, AFL, AFT, AFX, AFZ, ASEA, AMG, AMK, AKIND, AMARK, AVV, AVG, APX, APY, APZ, ASW, AVOL];
  // path tests per frame, at most
  function sweepBudget() { return Math.round(CBZ.qScale ? CBZ.qScale(72, 220) : 140); }
  let airN = 0, airCursor = 0, airShutter = 1 / 120;
  // A STREAM LANDS AS A FEW BIGGER MARKS, NOT SIXTY SMALL ONES: drops that
  // arrive on top of each other merge. An emitter (or a blast) sets these
  // around its own drops — the chance a drop leaves its own mark, and how
  // much bigger that mark is for the ones it absorbed.
  let airMarkP = 1, airMarkK = 1;
  // lifetime counts (goreAudit). drops/mist: emitted; sweeps: chord tests run;
  // swept: chords that met a surface; lands: floor marks; wallMarks: marks on
  // a side face; topMarks: on a top (wallTopMarks: the top of a wall-high
  // solid); underMarks: on an underside; drawnHits: drops stopped by a drawn
  // box no collider stands for; mistStopped / mistSpeckle: puffs a surface
  // stopped and the fine marks they left; drips: runs down a face;
  // marksRefused: hits that found no slot or queue room; marksFar: hits past
  // 40 m that lay no wall mark; wallRecycled: old wall marks given up for new;
  // skippedMarks: floor marks too small to see from where the camera is.
  const AIR_AUDIT = { drops: 0, mist: 0, lands: 0, wallMarks: 0, topMarks: 0, wallTopMarks: 0, underMarks: 0, drawnHits: 0,
    mistStopped: 0, mistSpeckle: 0, drips: 0, marksRefused: 0, marksFar: 0, wallRecycled: 0,
    water: 0, recycled: 0, skippedMarks: 0, sweeps: 0, swept: 0, carDrops: 0, carMarks: 0, glassMarks: 0, wallJoined: 0 };
  // WHY each drop left a body (goreBleedAudit): a round's spray, a blast,
  // blood already on the skin flung off by a blow, cast-off from a swinging
  // bloody fist or blade, a drip from a wound, a torn
  // open wound (goreImpact), a severed piece in flight. Set by the emitter
  // round its own drops (airCause), counted in airDrop.
  const DROP_CAUSE = { spray: 0, blast: 0, flung: 0, castOff: 0, drip: 0, pulse: 0, torn: 0, piece: 0 };
  let airCause = "spray";

  let airMesh = null, airGeo = null, aiPos = null, aiVel = null, aiMisc = null;
  function airReady() {
    const sc = scene();
    if (!sc) return false;
    if (!airMesh) {
      const quad = new THREE.PlaneGeometry(1, 1);
      airGeo = new THREE.InstancedBufferGeometry();
      airGeo.setIndex(quad.index);
      airGeo.setAttribute("position", quad.attributes.position);
      aiPos = new THREE.InstancedBufferAttribute(new Float32Array(AIR_MAX * 4), 4);
      aiVel = new THREE.InstancedBufferAttribute(new Float32Array(AIR_MAX * 4), 4);
      aiMisc = new THREE.InstancedBufferAttribute(new Float32Array(AIR_MAX * 2), 2);
      aiPos.setUsage(THREE.DynamicDrawUsage); aiVel.setUsage(THREE.DynamicDrawUsage); aiMisc.setUsage(THREE.DynamicDrawUsage);
      airGeo.setAttribute("iPos", aiPos);
      airGeo.setAttribute("iVel", aiVel);
      airGeo.setAttribute("iMisc", aiMisc);
      airGeo.instanceCount = 0;
      const mat = new THREE.ShaderMaterial({
        uniforms: {
          uMap: { value: landAtlas() },
          kDrop: { value: new THREE.Vector3(AIR_K_DROP[0], AIR_K_DROP[1], AIR_K_DROP[2]) },
          kMist: { value: new THREE.Vector3(AIR_K_MIST[0], AIR_K_MIST[1], AIR_K_MIST[2]) },
          uPx: { value: 2 / 900 },
        },
        vertexShader: [
          "attribute vec4 iPos;",    // xyz where the drop IS, w radius (m)
          "attribute vec4 iVel;",    // xyz velocity (m/s), w seconds of it to draw behind (shutter)
          "attribute vec2 iMisc;",   // x alpha, y kind (0 drop, 1..2 mist: which of 32 clouds it is, and between two of them its age)
          "uniform float uPx;",      // one pixel, in NDC-y units
          "varying vec2 vQ; varying float vLen; varying float vA; varying float vK; varying float vAge;",
          "void main() {",
          "  float cl = max(0.0, iMisc.y - 1.0) * 32.0; vAge = fract(cl);",
          "  vec4 vh = modelViewMatrix * vec4(iPos.xyz, 1.0);",
          "  vec4 vt = modelViewMatrix * vec4(iPos.xyz - iVel.xyz * iVel.w, 1.0);",
          "  if (vh.z > -0.06) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vA = 0.0; vQ = vec2(9.0); vLen = 0.0; vK = 0.0; return; }",
          "  if (vt.z > -0.06) vt = vh;",
          "  vec4 ch = projectionMatrix * vh;",
          "  vec4 ct = projectionMatrix * vt;",
          // isotropic screen space: x scaled by the aspect so a pixel is square
          "  float asp = projectionMatrix[1][1] / projectionMatrix[0][0];",
          "  vec2 sh = ch.xy / ch.w; sh.x *= asp;",
          "  vec2 st = ct.xy / ct.w; st.x *= asp;",
          "  float rTrue = iPos.w * projectionMatrix[1][1] / ch.w;",
          "  float rad = max(rTrue, uPx * 0.75);",
          "  vec2 d = sh - st; float L = length(d);",
          "  vec2 ax = L > 1e-6 ? d / L : vec2(0.0, 1.0);",
          "  vec2 nx = vec2(ax.y, -ax.x);",                       // (this way round, or the quad faces away and is never drawn)
          "  float along = position.y + 0.5;",                    // 0 = tail, 1 = head
          "  vec2 s = mix(st - ax * rad, sh + ax * rad, along) + nx * (position.x * 2.0) * rad;",
          "  vQ = vec2(position.x * 2.0, (along * (L + 2.0 * rad) - rad) / rad);",
          "  vLen = L / rad;",
          // a drop smaller than the pixel floor pays for it in coverage, and a
          // streak smeared over its length thins as a photographed one does —
          // but only so far: a real mm drop at 5 m is a third of a pixel, and
          // at its honest coverage it is a faint salmon hair, not blood. The
          // floors keep every drop a dense dark-red line. Past ~45 m it thins
          // out with the stains.
          "  float cov = clamp(rTrue / rad, 0.6, 1.0);",
          "  float smear = clamp(2.0 * rad / (L + 2.0 * rad), 0.6, 1.0);",
          "  float far = 1.0 - smoothstep(45.0, 70.0, -vh.z);",
          "  vA = iMisc.x * far * (iMisc.y > 0.5 ? 1.0 : cov * smear);",
          "  vK = iMisc.y > 0.5 ? 1.0 + floor(cl) / 32.0 : 0.0;",
          // (a cloud the lens is inside of is not drawn over the whole view)
          "  if (vK > 0.5) vA *= smoothstep(0.35, 1.3, -vh.z);",
          "  float w = mix(ct.w, ch.w, along);",
          "  float z = mix(ct.z / ct.w, ch.z / ch.w, along);",
          "  s.x /= asp;",
          "  gl_Position = vec4(s * w, z * w, w);",
          "}",
        ].join("\n"),
        fragmentShader: [
          "uniform sampler2D uMap; uniform vec3 kDrop; uniform vec3 kMist;",
          "varying vec2 vQ; varying float vLen; varying float vA; varying float vK; varying float vAge;",
          "void main() {",
          // distance to the streak's axis segment, in radii: 0 on it, 1 at the rim
          "  float d = length(vec2(vQ.x, vQ.y - clamp(vQ.y, 0.0, vLen)));",
          "  vec2 at = vec2(fract(vK * 7.13), fract(vK * 3.71)), g = vQ * vec2(1.0, 1.0 / (1.0 + 0.7 * vLen));",   // (drawn out along its flight)
          "  float n = texture2D(uMap, g * 0.052 + at).b, m = texture2D(uMap, g * 0.13 + at.yx).b;",
          "  float c; vec3 K;",
          "  if (vK < 0.5) {",
          "    c = 1.0 - smoothstep(0.55, 1.0, d);",
          // the drop leads, the blur trails it: the head end is the dense end
          "    c *= vLen > 0.01 ? 0.6 + 0.4 * clamp(vQ.y / vLen, 0.0, 1.0) : 1.0;",
          "    K = kDrop;",
          "  } else {",
          // a cloud has holes and rags in it, and no rim; it is thickest at the hole it came from,
          // and the older it is the more of it is holes
          "    float w = texture2D(uMap, g * 0.31 + at).b;",
          "    float far = clamp((vQ.y + 1.0) / (vLen + 1.0), 0.0, 1.0); d /= mix(0.42, 1.0, far);",
          "    float e = max(0.0, 1.0 - d * (0.80 + 1.3 * (0.5 - n) + 1.1 * (0.5 - m) + 0.7 * (0.5 - w))) * (1.0 - smoothstep(0.5, 0.98, d));",
          "    c = e * mix(1.0, 0.55, far) * (0.04 * (1.0 - vAge) + 1.7 * smoothstep(0.36 + 0.22 * vAge, 0.74 - 0.02 * vAge, n * 0.32 + m * 0.34 + w * 0.34 + e * 0.14));",
          "    K = kMist;",
          "  }",
          "  c *= vA;",
          "  if (c < 0.003) discard;",
          // A FILTER, NOT A PAINT: the screen is MULTIPLIED by this, so blood can
          // only take light away and the scene's own light (a lamp, a dark cell,
          // night) comes through; puffs over each other add up like smoke does.
          "  gl_FragColor = vec4(exp(-c * K), 1.0);",
          "}",
        ].join("\n"),
        transparent: true, depthWrite: false, depthTest: true, fog: false, lights: false, toneMapped: false,
        blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
        blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor,
        blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      });
      mat._shared = true;
      airMesh = new THREE.Mesh(airGeo, mat);
      airMesh.frustumCulled = false;     // instances span the map; the unit quad's bounds are meaningless
      airMesh.raycast = CBZ.noRay;  // blood in the air is never a surface
      airMesh.renderOrder = 4;           // over the stains (-4), under the sea plume (5)
      airMesh.name = "gore.air";
    }
    if (airMesh.parent !== sc) sc.add(airMesh);
    return true;
  }

  function killAir(i) {
    const last = --airN;
    if (i !== last) for (let k = 0; k < AIR_FIELDS.length; k++) AIR_FIELDS[k][i] = AIR_FIELDS[k][last];
  }
  // a free slot, or (full) the next one round the ring: the air is never
  // refused fresh blood, it gives up something that has been flying longer
  function airSlot() {
    const cap = Math.min(AIR_MAX, airCap());
    if (airN < cap) return airN++;
    AIR_AUDIT.recycled++;
    airCursor = (airCursor + 1) % airN;
    return airCursor;
  }

  // a drop radius in metres, skewed small: most of a spray is fine, the odd drop is heavy
  function rMM(lo, hi) { const u = Math.random(); return (lo + (hi - lo) * u * u * u) * 0.001; }
  // how much of an event to throw at this distance from the lens
  function airLod(x, z) {
    const d2 = dist2Cam(x, z);
    return d2 < 15 * 15 ? 1 : (d2 < 30 * 30 ? 0.6 : (d2 < 50 * 50 ? 0.35 : 0.2));
  }
  // a unit vector inside a cone of half-angle `ang` round (dx,dy,dz) → _cv
  const _cv = { x: 0, y: 0, z: 0 };
  function cone(dx, dy, dz, ang) {
    let l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= l; dy /= l; dz /= l;
    let ux, uy, uz;
    if (Math.abs(dy) < 0.9) { ux = -dz; uy = 0; uz = dx; } else { ux = 0; uy = dz; uz = -dy; }
    l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= l; uy /= l; uz /= l;
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    const th = ang * Math.sqrt(Math.random()), ph = Math.random() * 6.2832;
    const ct = Math.cos(th), st = Math.sin(th), cp = Math.cos(ph) * st, sp = Math.sin(ph) * st;
    _cv.x = dx * ct + ux * cp + vx * sp; _cv.y = dy * ct + uy * cp + vy * sp; _cv.z = dz * ct + uz * cp + vz * sp;
    return _cv;
  }

  /* airDrop(x,y,z, vx,vy,vz, r, trail0, brk, markR)
     r: radius in metres. trail0 / brk: a stream drop's stretched streak
     (seconds of velocity) and how long it takes to break up. markR: the
     landing mark's size, when the caller knows it better than the drop does.
     ml: the blood it carries, when that is more than its drawn sphere. */
  function airDrop(x, y, z, vx, vy, vz, r, trail0, brk, markR, ml) {
    // a wound under the sea does not throw drops: it dyes the surface film
    if (wetEvent) { AIR_AUDIT.water++; surfaceSlick(x, z, Math.max(0.15, r * 12)); return -1; }
    if (!airReady()) return -1;
    const i = airSlot();
    r *= +CBZ.CONFIG.GORE_DROP_SCALE || 1;
    AX[i] = x; AY[i] = y; AZ[i] = z; AVX[i] = vx; AVY[i] = vy; AVZ[i] = vz;
    AR[i] = r; AS1[i] = r; AT[i] = 0; AL[i] = 4; AA[i] = 0.95;
    // terminal speed by size (a 1 mm drop ~4 m/s, 3 mm ~8, 5 mm+ ~9): the fine
    // spray slows in the air and drifts down, the heavy drops keep their arc
    const vt = 0.6 + 9 * (1 - Math.exp(-(r * 1000) / 1.1));
    AK[i] = AIR_G / (vt * vt);
    ATR[i] = trail0 || 0; ABRK[i] = brk || 0.12;
    AKIND[i] = 0; AMARK[i] = airMarkP >= 1 || Math.random() < airMarkP ? 1 : 0; AMG[i] = markR || 0; AMK[i] = airMarkK;
    AVV[i] = airVV; AVG[i] = airVV < 0 ? 0 : VV_GEN[airVV];
    AFL[i] = decalFloorAt(x, z, y, true); AFX[i] = x; AFZ[i] = z; AFT[i] = 0.02 + Math.random() * 0.06; ASEA[i] = Math.random() * 0.18;
    APX[i] = x; APY[i] = y; APZ[i] = z; ASW[i] = 0;
    AVOL[i] = ml > 0 ? ml : 4188790 * r * r * r;   // 4/3 pi r^3 (m^3) in ml
    AIR_AUDIT.drops++;
    DROP_CAUSE[airCause]++;
    return i;
  }
  /* airMist(x,y,z, vx,vy,vz, s0, s1, life, alpha) — one soft puff; s0 -> s1
     is its radius (m) from birth to death. */
  function airMist(x, y, z, vx, vy, vz, s0, s1, life, alpha) {
    if (sharkMode()) return -1;
    if (wetEvent) { AIR_AUDIT.water++; puffFromBit(x, y, z, vx, vy, vz, s1 * 0.3, true); return -1; }
    if (waterOn() && mistOverSea(x, y, z)) return -1;   // no aerosol over open water
    if (!airReady()) return -1;
    const i = airSlot();
    AX[i] = x; AY[i] = y; AZ[i] = z; AVX[i] = vx; AVY[i] = vy; AVZ[i] = vz;
    AR[i] = s0; AS1[i] = Math.max(s0, s1); AT[i] = 0; AL[i] = life; AA[i] = alpha;
    AK[i] = 7 + Math.random() * 4;                      // aerosol stops in centimetres
    ATR[i] = 0; ABRK[i] = 0; AKIND[i] = 1; AMARK[i] = 0; AMG[i] = 0; AMK[i] = 1; AVV[i] = -1; AVG[i] = 0;
    // swept like a drop while it still moves: aerosol that reaches a wall
    // stops there (mistStop) instead of drifting through it
    AFL[i] = Math.random(); AFX[i] = x; AFT[i] = y; AFZ[i] = z; ASEA[i] = 0;            // (where it left the hole)
     APX[i] = x; APY[i] = y; APZ[i] = z; ASW[i] = 0; AVOL[i] = 0;
    AIR_AUDIT.mist++;
    return i;
  }

  // ---- WHAT A DROP LEAVES WHERE IT STOPS ---------------------------------------
  /* A drop that met a surface (sweepHit) queues ONE mark, from the drop alone:
       * SIZE: the stain is wider than the drop by the spread factor, which
         grows with the speed it hits at across the surface's normal (a blood
         drop at 2 m/s spreads ~2x, at 8 m/s ~4x; capped at 5.5).
       * SHAPE: length / width = 1 / sin(impact angle) (the forensic rule),
         the long axis along its travel across the surface, the tail the way
         it was going. A square hit is round.
       * PLANE: the surface's own — a side face, a top, an underside — and cut
         at that surface's edge (ldClip), so a drop 1 cm from a jamb leaves the
         part of its mark that is on the jamb.
       * WET ON WET: a drop that lands on a mark still wet on the same face
         joins it (wallWet), so the blood there is the sum of every drop in
         that spot.
       * A RUN: a spot with more blood than a vertical face holds in a bead
         (~1.8 mm radius) runs down it; the run is as long as its spare volume
         spread over a film ~0.2 mm thick and the run's width, and it stops at
         the face's lower edge or the floor. A spot that keeps taking drops
         runs further. A lone fine drop never runs.
       * ON THE FLOOR the drop's blood goes into BLOOD COLLECTS WHERE IT LANDS.
     Marks are laid from a queue, a frame's budget at a time, oldest first, so
     forty drops reaching a wall in one frame cost no frame spike and none is
     dropped; the queue only refuses when it is full (marksRefused). */
  const MQ_MAX = 512, MQ_W = 20;
  const MQ = new Float32Array(MQ_MAX * MQ_W);
  const MQC = new Array(MQ_MAX).fill(null);         // the collider struck: its mesh is what the mark rides
  let mqHead = 0, mqN = 0;
  function markBudget() { return Math.round(CBZ.qScale ? CBZ.qScale(28, 96) : 56); }
  // kind 0 a side face, 1 a top, 2 an underside, 3 the floor (seated by decalFloorAt)
  function queueMark(kind, x, y, z, nx, ny, nz, vx, vy, vz, r, D, a0, a1, b0, b1, col, off, mist, ml) {
    if (mqN >= MQ_MAX) { AIR_AUDIT.marksRefused++; return false; }
    const k = (mqHead + mqN) % MQ_MAX, o = k * MQ_W;
    MQ[o] = kind; MQ[o + 1] = x; MQ[o + 2] = y; MQ[o + 3] = z;
    MQ[o + 4] = nx; MQ[o + 5] = ny; MQ[o + 6] = nz;
    MQ[o + 7] = vx; MQ[o + 8] = vy; MQ[o + 9] = vz;
    MQ[o + 10] = r; MQ[o + 11] = D;
    MQ[o + 12] = a0; MQ[o + 13] = a1; MQ[o + 14] = b0; MQ[o + 15] = b1;
    MQ[o + 16] = off; MQ[o + 17] = mist ? 1 : 0; MQ[o + 18] = ml > 0 ? ml : 4188790 * r * r * r;
    MQC[k] = col || null;
    mqN++;
    return true;
  }
  function flushMarks() {
    let n = markBudget();
    while (mqN > 0 && n-- > 0) {
      const k = mqHead, col = MQC[k];
      MQC[k] = null;
      mqHead = (mqHead + 1) % MQ_MAX; mqN--;
      layMark(k * MQ_W, col);
    }
  }
  // a wall / top / underside mark needs a slot: past the wall budget recycle
  // the FARTHEST wall mark (never erasing fresh layered splatters in the
  // player's current room/gunfight).
  function recycleFarWall() {
    if (!walls.length) return;
    let worst = 0, bestScore = -1;
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i], p = w && w.m && w.m.position;
      const d2 = p ? dist2Cam(p.x, p.z) : 1e9;
      // Strongly prefer marks far from the camera (> 36 m); tie-break by oldest
      const score = (p && offLens(p, 1e6) ? d2 + 1e7 : d2 > 36 * 36 ? d2 + 1e6 : d2) + (w.t || 0) * 10;
      if (score > bestScore) { bestScore = score; worst = i; }
    }
    ldRelease(walls[worst]);
    walls.splice(worst, 1);
    AIR_AUDIT.wallRecycled++;
  }
  function wallSlot() {
    const cap = wallCap();
    while (walls.length >= cap) recycleFarWall();
    const c = claimLand();
    if (!c) AIR_AUDIT.marksRefused++;
    return c;
  }
  function layMark(o, col) {
    const kind = MQ[o], x = MQ[o + 1], y = MQ[o + 2], z = MQ[o + 3];
    const vx = MQ[o + 7], vy = MQ[o + 8], vz = MQ[o + 9], D = MQ[o + 11], mist = MQ[o + 17] > 0, ml = MQ[o + 18];
    if (kind === 3) { floorMark(x, y, z, vx, vy, vz, D, ml); return; }
    // the kill's camera gate: no wall mark past 40 m (nothing there reads)
    if (dist2Cam(x, z) > 40 * 40) { AIR_AUDIT.marksFar++; return; }
    if (seaColumn(x, z)) {
      const w = submRaw(x, y, z);
      if (w !== DRY && w > 0.02) { SEA_AUDIT.wall++; puffFromBit(x, y, z, vx, vy, vz, D, false); return; }
    }
    if (kind === 0) faceMark(x, y, z, MQ[o + 4], MQ[o + 6], vx, vy, vz, MQ[o + 10], D, MQ[o + 12], MQ[o + 13], MQ[o + 14], MQ[o + 15], col, MQ[o + 16], mist, ml);
    else flatMark(kind === 1, x, y, z, vx, vy, vz, D, MQ[o + 12], MQ[o + 13], MQ[o + 14], MQ[o + 15], col, MQ[o + 16], mist);
  }
  /* WET ON WET, ON A WALL. A drop that lands on a mark still wet on the same
     face joins it: the blood there is the sum of both, and it is that sum
     that decides whether it holds as a bead or runs, and how far. One record
     per wet spot (a ring; a spot stops taking more once it has dried). Its
     run is laid again, longer, each time the spot gets enough more to lengthen
     it; the old run's slot goes back. */
  const WW_MAX = 64, WW_WET = 30;                 // spots tracked; s a spot stays wet enough to join
  const WW = [];
  for (let i = 0; i < WW_MAX; i++) WW.push({ on: false, x: 0, y: 0, z: 0, nx: 0, nz: 0, v: 0, t: 0, run: null, ran: 0 });
  let wwCursor = 0;
  function wallWet(px, py, pz, nx, nz, reach, V) {
    let best = null, bd = Infinity;
    for (let i = 0; i < WW_MAX; i++) {
      const e = WW[i];
      if (!e.on || plumeClock - e.t > WW_WET || e.nx * nx + e.nz * nz < 0.9) continue;
      // on the same plane (a few mm), within the spot's reach
      if (Math.abs((px - e.x) * nx + (pz - e.z) * nz) > 0.01) continue;
      const dx = px - e.x, dy = py - e.y, dz = pz - e.z, d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < reach * reach && d2 < bd) { bd = d2; best = e; }
    }
    if (best) { best.v += V; best.t = plumeClock; AIR_AUDIT.wallJoined++; return best; }
    const e = WW[wwCursor]; wwCursor = (wwCursor + 1) % WW_MAX;
    e.on = true; e.x = px; e.y = py; e.z = pz; e.nx = nx; e.nz = nz; e.v = V; e.t = plumeClock; e.run = null; e.ran = 0;
    return e;
  }
  // the cells' shapes in their quads (see the atlas): the DOT's edge sits at
  // 0.46 of the half-quad (diameter 0.46 x the quad), the DROP's body is 0.3
  // of the quad wide and 0.33 of it long, its tail and bead ahead of it
  function faceMark(px, py, pz, nx, nz, vx, vy, vz, r, D, ta0, ta1, ya0, ya1, col, off, mist, ml) {
    const c = wallSlot();
    if (!c) return;
    const m = c.m;
    const ry = Math.atan2(nx, nz);
    const tx = Math.cos(ry), tz = -Math.sin(ry);     // the face's local +x in world
    const u = vx * tx + vz * tz, w = vy;
    const sp = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
    const sinA = Math.abs(vx * nx + vz * nz) / sp;
    const drop = sinA < 0.94 && Math.hypot(u, w) > 0.3;
    const e = drop ? Math.min(5, 1 / Math.max(0.2, sinA)) : 1;
    let sx = drop ? D / 0.3 : D / 0.46;
    const sy = drop ? D * e / 0.33 : sx;
    if (Math.random() < 0.5) sx = -sx;               // mirror: satellites either side
    m.position.set(px + nx * off, py, pz + nz * off);
    m.rotation.set(0, ry, drop ? Math.atan2(-u, w) : Math.random() * 6.28);
    m.scale.set(sx, sy, 1);
    // a heavy drop lies thick and stays wet longer than a fleck
    const thick = Math.min(0.95, 0.45 + D * 14);
    ldWrite(c.slot, m, drop ? CELL_DROP : CELL_DOT, 1, 0.06, 6 + D * 300 + Math.random() * 5, 0.35, thick, 0.1, 1, 0);
    const th = nx * pz - nz * px;                    // this point along (-nz, nx); the mark's s runs the other way
    ldClip(c.slot, th - ta1, th - ta0, ya0 - py, ya1 - py);
    const near = dist2Cam(px, pz) < 24 * 24;
    walls.push(anchorTo({ m, slot: c.slot, t: 0, hold: near ? 60 : 20, fade: 10 }, col));
    if (mist) { AIR_AUDIT.mistSpeckle++; return; }
    AIR_AUDIT.wallMarks++;
    // the spot this drop is now part of, and what it holds all together
    const spot = wallWet(px, py, pz, nx, nz, D * 0.5 + 0.004, (ml > 0 ? ml : 4188790 * r * r * r) * 1e-6);
    dripFrom(spot, D, ta0, ta1, ya0, col, off, near);
  }
  // a top (up) or an underside: the mark lies flat, cut to that surface's
  // extent in world x (x0..x1) and z (z0..z1)
  function flatMark(up, px, py, pz, vx, vy, vz, D, x0, x1, z0, z1, col, off, mist) {
    const c = wallSlot();
    if (!c) return;
    const m = c.m;
    const hs = Math.hypot(vx, vz), sp = Math.hypot(hs, vy) || 1;
    const sinA = Math.abs(vy) / sp;
    const drop = sinA < 0.94 && hs > 0.3;
    const e = drop ? Math.min(5, 1 / Math.max(0.2, sinA)) : 1;
    let sx = drop ? D / 0.3 : D / 0.46;
    const sy = drop ? D * e / 0.33 : sx;
    if (Math.random() < 0.5) sx = -sx;
    const dx = hs > 0 ? vx / hs : 0, dz = hs > 0 ? vz / hs : 0;
    m.position.set(px, py + (up ? off : -off), pz);
    // the quad's +z onto the surface's normal, its +y (the tail) along the travel
    if (up) m.rotation.set(-Math.PI / 2, 0, drop ? Math.atan2(-dx, -dz) : Math.random() * 6.28);
    else m.rotation.set(Math.PI / 2, 0, drop ? Math.atan2(-dx, dz) : Math.random() * 6.28);
    m.scale.set(sx, sy, 1);
    ldWrite(c.slot, m, drop ? CELL_DROP : CELL_DOT, 2, 0.06, 6 + D * 300 + Math.random() * 5, 0.35, Math.min(0.95, 0.45 + D * 14), 0.1, 1, 0);
    if (x0 > -1e3) ldClip(c.slot, x0 - px, x1 - px, z0 - pz, z1 - pz);
    const near = dist2Cam(px, pz) < 24 * 24;
    walls.push(anchorTo({ m, slot: c.slot, t: 0, hold: near ? 60 : 20, fade: 10 }, col));
    if (mist) { AIR_AUDIT.mistSpeckle++; return; }
    if (!up) { AIR_AUDIT.underMarks++; return; }
    AIR_AUDIT.topMarks++;
    if (col && col.y1 != null && col.y1 - (col.y0 || 0) >= 1) AIR_AUDIT.wallTopMarks++;
  }
  // THE RUN of a wet spot down a side face: what the spot holds past one bead
  // (~1.8 mm radius) runs down from it as a film ~0.2 mm thick and the run's
  // width, at a few cm a second, cut to the face, stopping at its lower edge
  // or the floor. A spot that grows lays its run again, longer.
  const DRIP_HOLD = 4.18879 * 0.0018 * 0.0018 * 0.0018;   // m^3 a vertical face holds in one bead
  function dripFrom(spot, D, ta0, ta1, ya0, col, off, near) {
    const V = spot.v;
    if (V <= DRIP_HOLD) return;
    const rEq = Math.cbrt(V / 4.18879);
    const w = Math.min(0.005, Math.max(0.002, rEq * 1.6));
    let L = (V - DRIP_HOLD) / (w * 0.0002);
    const px = spot.x, py = spot.y, pz = spot.z, nx = spot.nx, nz = spot.nz;
    const floorY = decalFloorAt(px + nx * 0.1, pz + nz * 0.1, py, true);
    L = Math.min(L, 0.7, py - ya0 - 0.005, py - floorY - 0.01);
    if (!(L > 0.03)) return;
    if (spot.run && L < spot.ran * 1.15 + 0.01) return;     // not enough more to lengthen what is there
    // the run it had goes back; this one is the whole spot's
    if (spot.run) {
      const k = walls.indexOf(spot.run);
      if (k >= 0) { ldRelease(spot.run); walls.splice(k, 1); }
      spot.run = null;
    }
    const c = wallSlot();
    if (!c) return;
    const m = c.m, yc = py - L * 0.5;
    m.position.set(px + nx * (off + 0.001), yc, pz + nz * (off + 0.001));
    m.rotation.set(0, Math.atan2(nx, nz), 0);         // local +y is world up: it runs DOWN
    // the run's field spans 0.84 of the quad's width and 0.96 of its height
    m.scale.set(w / 0.42, L / 0.96, 1);
    ldWrite(c.slot, m, CELL_DRIP, 1, L / (0.04 + Math.random() * 0.06), 18 + Math.random() * 10, 0, 0.9, 0.05, 1,
      spot.ran > 0 ? 0 : 0.15 + Math.random() * 0.35);
    const th = nx * pz - nz * px;
    ldClip(c.slot, th - ta1, th - ta0, ya0 - yc, 1e4);
    const rec = anchorTo({ m, slot: c.slot, t: 0, hold: near ? 60 : 20, fade: 10 }, col);
    walls.push(rec);
    spot.run = rec; spot.ran = L;
    AIR_AUDIT.drips++;
  }
  // a drop's mark on the floor (or a deck, a step: decalFloorAt): its blood
  // goes into BLOOD COLLECTS WHERE IT LANDS, which joins it to wet blood
  // already there or lays its own mark
  function floorMark(x, y, z, vx, vy, vz, D, ml) {
    const sy0 = seatY, ss0 = seatSolid; seatY = y + 0.02; seatSolid = true;
    try { landVol(x, y, z, ml, vx, vy, vz, D); } finally { seatY = sy0; seatSolid = ss0; }
  }
  // the size of the mark a drop leaves: its diameter times the spread factor
  // for the speed it hits at across the surface (vn), unless the caller set it
  // A drop drawn at its 2.8 mm cap can carry more (a heavy flow leaves a wound
  // as fewer, fuller drops: AVOL); it lands as the sphere that holds what it
  // carries, so a 0.6 ml drip off a chin marks the floor ~3 cm across, not 1.5.
  function markD(i, vn) {
    if (AMG[i]) return AMG[i];
    const r = Math.max(AR[i], Math.cbrt(AVOL[i] * 2.387e-7));
    return 2 * r * AMK[i] * Math.min(5.5, 1.5 + 0.3 * vn);
  }

  // ---- THE EVENTS --------------------------------------------------------------
  // a unit vector round (dx,dy,dz), off it by a 2-D gaussian of `sd` radians
  // per axis (cut at 3 sd) → _cv: a spray is densest down its line and
  // thins out, as a real one does
  function gcone(dx, dy, dz, sd) {
    let l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1;
    dx /= l; dy /= l; dz /= l;
    let ux, uy, uz;
    if (Math.abs(dy) < 0.9) { ux = -dz; uy = 0; uz = dx; } else { ux = 0; uy = dz; uz = -dy; }
    l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1; ux /= l; uy /= l; uz /= l;
    const vx = dy * uz - dz * uy, vy = dz * ux - dx * uz, vz = dx * uy - dy * ux;
    const th = Math.min(3 * sd, sd * Math.sqrt(-2 * Math.log(1 - Math.random() * 0.9999))), ph = Math.random() * 6.2832;
    const ct = Math.cos(th), st = Math.sin(th), cp = Math.cos(ph) * st, sp = Math.sin(ph) * st;
    _cv.x = dx * ct + ux * cp + vx * sp; _cv.y = dy * ct + uy * cp + vy * sp; _cv.z = dz * ct + uz * cp + vz * sp;
    return _cv;
  }
  // how far along (dx,dy,dz) from (x,y,z) the first real surface is, up to
  // len (the same surfaces a drop's sweep meets). Notes the cars on the line
  // for vehicleSpray.
  function lineWallT(x, y, z, dx, dy, dz, len) {
    _vehNoted.length = 0;
    const f = wallFace(x, y, z, dx, dy, dz, len);
    const b = drawnBoxHit(x, y, z, dx, dy, dz, f ? f.t : len);
    return b ? b.t : (f ? f.t : len);
  }
  /* THE FINE SPRAY ON WHAT IS BEHIND HIM. The aerosol of a round leaves
     hundreds of specks no drop flies for: laid as one mark where the line
     meets the first surface, as wide as the cone is there, cut to that
     surface; with nothing behind him it settles along the ground. */
  function sprayPrint(x, y, z, dx, dy, dz, k) {
    const h = sweepHit(x, y, z, x + dx * 4.5, y + dy * 4.5, z + dz * 4.5);
    if (h && dist2Cam(h.x, h.z) < 40 * 40) {
      const w = (0.2 + 0.46 * h.t) * Math.min(1.5, 0.7 + 0.35 * k), thr = Math.min(0.5, 0.05 + 0.09 * h.t / Math.max(0.5, k));
      const c = h.kind === 1 ? null : wallSlot();
      if (h.kind === 1) { layStain(h.x, h.z, CELL_SPECKS, w, w * 1.6, dx, dz, { growT: 0.06, grow0: 0, dryT: 7, thick: 0.6, thr: thr }); return; }
      if (!c) return;
      const m = c.m, off = h.drawn || h.proved ? 0.0045 : 0.0205, sinA = Math.max(0.3, Math.abs(dx * h.nx + dy * h.ny + dz * h.nz));
      if (h.kind === 0) {
        const ry = Math.atan2(h.nx, h.nz), u = dx * Math.cos(ry) - dz * Math.sin(ry);
        m.position.set(h.x + h.nx * off, h.y, h.z + h.nz * off);
        m.rotation.set(0, ry, sinA < 0.9 ? Math.atan2(-u, dy) : Math.random() * 6.28);
      } else { m.position.set(h.x, h.y - off, h.z); m.rotation.set(Math.PI / 2, 0, Math.random() * 6.28); }
      m.scale.set(Math.random() < 0.5 ? -w : w, w / sinA, 1);
      ldWrite(c.slot, m, CELL_SPECKS, h.kind === 0 ? 1 : 2, 0.05, 6 + Math.random() * 4, 0, 0.6, thr, 1, h.t / 11);
      ldGround(c.slot, -10);
      if (h.kind === 0) { const th = h.nx * h.z - h.nz * h.x; ldClip(c.slot, th - h.a1, th - h.a0, h.b0 - h.y, h.b1 - h.y); }
      else if (h.a0 > -1e3) ldClip(c.slot, h.a0 - h.x, h.a1 - h.x, h.b0 - h.z, h.b1 - h.z);
      walls.push(anchorTo({ m, slot: c.slot, t: 0, hold: 60, fade: 10 }, h.c));
      return;
    }
    if (h) return;
    const hl = Math.hypot(dx, dz), fy = decalFloorAt(x, z, y, true), drop = Math.max(0.1, y - fy);
    if (!(hl > 0.2) || drop > 4) return;
    const reach = Math.min(2.1, dy < -0.05 ? drop * hl / -dy : 2.1);
    layStain(x + dx / hl * reach, z + dz / hl * reach, CELL_SPECKS, 0.7 + 0.3 * reach, 1.1 + 1.0 * reach, dx / hl, dz / hl,
      { growT: 0.5, grow0: 0, dryT: 7, thick: 0.6, thr: Math.min(0.55, 0.3 / Math.max(0.6, k)) });
  }
  /* A ROUND THROUGH FLESH. (dx,dy,dz): the shot line, shooter -> victim.
       entry: a small cone of FINE drops thrown back toward the shooter (back
              spatter), and a wisp of mist at the hole
       exit (`through`): the blood the round carries out of the far side, as
              real drops down the bullet's line, a fan of mist with them that
              hangs a moment, and its specks on what is behind him (sprayPrint)
     THE EXIT SPRAY is three populations of the same blood, by how it left:
       heavy   the bulk of it, torn off whole, in a tight cone: most of the
               volume, and the wet core that runs down a wall
       medium  the ring round the core
       fine    the satellites and the long, glancing outliers; drag slows them
               within a metre or two
     Nothing is aimed at a wall. Each drop flies on its own under gravity and
     drag and marks whatever it meets (WHERE A DROP STOPS). `amt` ~0.3 a
     pellet .. ~1 a body .. 1.3+ a head (head/pop scale it further). */
  function shotBlood(x, y, z, dx, dy, dz, amt, through, head, lod, pop) {
    const nE = Math.round((5 + 9 * amt) * lod);
    for (let i = 0; i < nE; i++) {
      const v = cone(-dx, -dy + 0.2, -dz, 0.62);
      const sp = 1.2 + Math.random() * 3.8;
      airDrop(x, y, z, v.x * sp, v.y * sp, v.z * sp, rMM(0.3, 1.7), 0, 0, 0);
    }
    const nEM = lod < 0.5 ? 0 : (amt >= 0.5 ? 2 : 1);
    for (let i = 0; i < nEM; i++) {
      const v = cone(-dx, -dy + 0.15, -dz, 0.5), sp = 0.8 + Math.random() * 2.2;
      airMist(x - dx * 0.03, y - dy * 0.03, z - dz * 0.03, v.x * sp, v.y * sp, v.z * sp,
        0.015, (0.05 + 0.06 * Math.random()) * (0.6 + 0.5 * amt), 0.14 + Math.random() * 0.12, 0.24);
    }
    if (!through) return;
    // the exit hole: through the body along the line, but never past a wall
    // the body is up against (a drop born inside a wall would fly out of it)
    let T = head ? 0.17 : 0.26;
    const tw = lineWallT(x, y, z, dx, dy, dz, T + 0.03);
    if (tw < T + 0.03) T = Math.max(0, tw - 0.04);
    const ex = x + dx * T, ey = y + dy * T, ez = z + dz * T;
    // a car on the line before the wall takes the spray ON its body: one
    // spatter where the line meets it, and its drops stop in its volume
    const vv = lod >= 0.6 ? vehicleSpray(ex, ey, ez, dx, dy, dz, amt, head, lineWallT(ex, ey, ez, dx, dy, dz, 3.4)) : -1;
    airVV = vv;
    const K = Math.min(2.6, amt * (head ? 1.6 : 1) * (pop ? 1.6 : 1)) * lod;
    const nH = Math.round(15 * K), nM = Math.round(46 * K), nF = Math.round(30 * K);
    for (let i = 0, n = nH + nM + nF; i < n; i++) {
      let sd, sp, r;
      if (i < nH) { const q = Math.random(); sd = 0.085; sp = 3.8 + Math.random() * 5; r = (1.4 + q * q * q * 3.2) * 0.001; }
      else if (i < nH + nM) { const q = Math.random(); sd = 0.15; sp = 6 + Math.random() * 6; r = (0.7 + q * q * 1.6) * 0.001; }
      else { sd = 0.27; sp = 8 + Math.random() * 7; r = (0.35 + Math.random() * 0.6) * 0.001; }
      const v = gcone(dx, dy + 0.02, dz, sd);
      airDrop(ex + (Math.random() - 0.5) * 0.03, ey + (Math.random() - 0.5) * 0.03, ez + (Math.random() - 0.5) * 0.03,
        v.x * sp, v.y * sp, v.z * sp, r, i < nH ? 0.012 : 0, 0.05, 0);
    }
    airVV = -1;
    if (vv < 0 && lod >= 0.35) sprayPrint(ex, ey, ez, dx, dy, dz, K);
    const big = (head ? 1.3 : 1) * (pop ? 1.35 : 1) * (0.7 + 0.35 * Math.min(1.4, amt));
    const nXM = lod < 0.35 ? 2 : Math.round((5 + 3 * Math.min(1.4, amt) + (head ? 3 : 0) + (pop ? 4 : 0)) * (lod < 1 ? 0.6 : 1));
    for (let i = 0; i < nXM; i++) {
      // a fan: the widest go least far, the last go farthest down the line
      const q = (i + Math.random()) / nXM, sp = 3 + 10 * q * q, v = gcone(dx, dy + 0.03, dz, 0.16 + 0.26 * (1 - q));
      airMist(ex, ey, ez, v.x * sp, v.y * sp, v.z * sp,
        0.02, (0.075 + 0.1 * q + Math.random() * 0.05) * big, 0.2 + Math.random() * 0.34, (0.42 - 0.2 * q) * (head ? 1.15 : 1));
    }
  }
  // no shot line (a fall, a disaster, an unknown cause): a short burst all round
  function omniBlood(x, y, z, amt, lod) {
    const n = Math.round((4 + 6 * amt) * lod);
    airCause = "torn";
    for (let i = 0; i < n; i++) {
      const v = cone(0, 1, 0, 1.25);
      const sp = 0.8 + Math.random() * 2.6;
      airDrop(x, y, z, v.x * sp, v.y * sp, v.z * sp, rMM(0.4, 3), 0, 0, 0);
    }
    airCause = "spray";
  }
  /* A BODY THAT CAME DOWN FROM HIGH. The skin bursts where he strikes and what
     comes out goes out flat along the ground, all round, farther the faster he
     came: heavy drops that land long and thin, pointing away from him, round a
     torn patch under him. (vx, vz): what way he had on him sideways. At the
     speed of one storey a few drops; from a tower a ring four metres across. */
  function fallBlood(x, y, z, v, vx, vz, body, lod) {
    const k = Math.max(0, Math.min(1.6, (v - 7) / 18));
    if (!(k > 0.02)) { omniBlood(x, y, z, 0.3, lod); return; }
    const fy = decalFloorAt(x, z, y + 0.2, true), hv = Math.hypot(vx || 0, vz || 0), hx = hv > 0.3 ? vx / hv : 0, hz = hv > 0.3 ? vz / hv : 0;
    const n = Math.round((10 + 46 * k) * Math.min(1, lod)), total = (12 + 90 * k) * (body ? Math.min(1, 0.3 + bloodLeft(body)) : 1);
    let w = 0; const share = [];
    for (let i = 0; i < n; i++) { const u = Math.random(), q = 0.15 + u * u * u * 3; share.push(q); w += q; }
    if (body) takeBlood(body, total);
    airCause = "torn";
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.2832, up = 0.1 + Math.random() * 0.38, sp = (1.4 + 3.4 * k) * (0.35 + Math.random() * 0.9), ml = total * 0.55 * share[i] / w;
      const cx = Math.cos(a), cz = Math.sin(a), r0 = 0.1 + Math.random() * 0.2;
      airDrop(x + cx * r0, fy + 0.05 + Math.random() * 0.05, z + cz * r0, cx * sp + hx * hv * 0.25, sp * up, cz * sp + hz * hv * 0.25, dropR(ml), 0.02, 0.1, 0, ml);
    }
    airCause = "spray";
    if (lod >= 0.35) for (let i = 0; i < 2 + 2 * k; i++) { const a = Math.random() * 6.28; airMist(x, fy + 0.1, z, Math.cos(a) * 2, 0.3, Math.sin(a) * 2, 0.05, 0.12 + 0.1 * k, 0.16, 0.13); }
    const S = 0.5 + 0.8 * k, a = Math.random() * 6.28;
    layStain(x, z, CELL_SPLAT[1], S, S, Math.cos(a), Math.sin(a), { growT: 0.09, grow0: 0.3, dryT: 60, thick: 1, thr: 0.07, broken: 0.2 });
    landPour(x, fy, z, total * 0.45, null, body && body.dead ? body : null);
  }
  /* HIT BY A CAR: no round went through him. The blow opens the skin on the side
     the car met and what flies goes the way the car goes, low and flat, ahead
     of him. (The panels wear theirs: goreCarStrike. The road wears what he
     leaves on it as he strikes and slides: touchDown.) */
  function carBlood(x, y, z, dx, dz, v, lod) {
    const k = Math.min(1.3, Math.max(0.15, v / 18)), n = Math.round((7 + 22 * k) * lod);
    airCause = "torn";
    for (let i = 0; i < n; i++) {
      const c = gcone(dx, 0.1, dz, 0.22), sp = (2 + 7 * k) * (0.45 + Math.random() * 0.8), u = Math.random(), ml = 0.03 + u * u * u * 0.5;
      airDrop(x + dx * 0.15 + (Math.random() - 0.5) * 0.3, y - 0.1 + (Math.random() - 0.5) * 0.7, z + dz * 0.15 + (Math.random() - 0.5) * 0.3, c.x * sp, c.y * sp + 0.6, c.z * sp, dropR(ml), 0, 0, 0, ml);
    }
    airCause = "spray";
    if (lod >= 0.35) airMist(x, y, z, dx * 3, 0.3, dz * 3, 0.05, 0.2, 0.22, 0.24);
  }
  // a blast: what it tears out of him goes the way the blast went, low and wide, with him
  function blastBlood(x, y, z, amt, lod, dx, dz) {
    const n = Math.round(30 * amt * lod), way = dx * dx + dz * dz > 0.01;
    airMarkP = 0.5; airMarkK = 1.3; airCause = "blast";
    for (let i = 0; i < n; i++) {
      const v = way ? gcone(dx, 0.22, dz, 0.55) : cone(0, 1, 0, 1.45), u = Math.random(), sp = 1.5 + 9 * u * u;
      airDrop(x + (Math.random() - 0.5) * 0.4, y - 0.55 + Math.random() * 0.9, z + (Math.random() - 0.5) * 0.4,
        v.x * sp, v.y * sp + 0.8, v.z * sp, rMM(0.4, 4), 0, 0, 0);
    }
    airMarkP = 1; airMarkK = 1; airCause = "spray";
    if (lod >= 0.35) for (let i = 0; i < 4; i++) {
      const v = way ? gcone(dx, 0.1, dz, 0.4) : cone(0, 1, 0, 1.4), sp = 3 + Math.random() * 4;
      airMist(x + (Math.random() - 0.5) * 0.3, y - 0.6 + Math.random() * 0.9, z + (Math.random() - 0.5) * 0.3, v.x * sp, v.y * sp, v.z * sp, 0.05, 0.14 + Math.random() * 0.14, 0.14 + Math.random() * 0.14, 0.2);
    }
  }
  /* CAST-OFF. Blood on something that moves leaves it along the way it moves:
     a bloody fist or a blade on the swing, a blade pulled out of a wound, a
     tooth row letting go. `ml` is what is on it to lose; (dx,dy,dz) the way
     it is moving, `sp` how fast. A few drops, 1-3 mm, each carrying its share;
     nothing on it, nothing thrown. */
  function castOff(x, y, z, dx, dy, dz, sp, ml, lod) {
    if (!(ml > 0.01)) return 0;
    const n = Math.max(1, Math.min(6, Math.round(ml / 0.06 * lod)));
    const each = ml / n;
    airCause = "castOff";
    for (let i = 0; i < n; i++) {
      const v = cone(dx, dy, dz, 0.35);
      const s = sp * (0.55 + Math.random() * 0.6);
      const r = Math.min(0.0028, Math.cbrt(each * 2.387e-7));      // the sphere that holds `each` ml
      airDrop(x + (Math.random() - 0.5) * 0.05, y + (Math.random() - 0.5) * 0.05, z + (Math.random() - 0.5) * 0.05,
        v.x * s, v.y * s, v.z * s, r, 0, 0, 0, each);
    }
    airCause = "spray";
    return ml;
  }
  /* A WOUND TORN OPEN BY FORCE (goreImpact on a body opened there: a bite, a
     claw, a round in a mode that hands no shot line, a fall onto rock). Torn
     tissue lets go of the blood in it as the tear happens: a short wide fan
     of drops off the struck side, and a puff only when it was hard enough to
     atomise anything (opts.mist). A blow that opened nothing throws nothing
     from here (see goreBlow / fling). */
  function tornBlood(x, y, z, dx, dy, dz, hasDir, amt, lod, mist) {
    const n = Math.round((2 + 5 * Math.max(0, amt - 0.3)) * lod);
    airCause = "torn";
    for (let i = 0; i < n; i++) {
      const v = hasDir ? cone(dx, dy + 0.35, dz, 0.75) : cone(0, 1, 0, 1.2);
      const sp = 0.8 + Math.random() * (1.4 + amt * 1.6);
      airDrop(x + (Math.random() - 0.5) * 0.08, y + (Math.random() - 0.5) * 0.08, z + (Math.random() - 0.5) * 0.08,
        v.x * sp, v.y * sp, v.z * sp, rMM(0.4, amt < 0.5 ? 1.6 : 3), 0, 0, 0);
    }
    airCause = "spray";
    if (mist && lod >= 0.35) {
      const nm = amt > 1.2 ? 2 : 1;
      for (let i = 0; i < nm; i++) {
        airMist(x, y, z, dx * 1.2 + (Math.random() - 0.5) * 0.6, 0.3, dz * 1.2 + (Math.random() - 0.5) * 0.6,
          0.03, 0.1 + 0.06 * amt, 0.2 + Math.random() * 0.1, 0.22);
      }
    }
  }
  // the dedupe: a player's round runs gore.spray (entry + exit) and, if it
  // kills, CBZ.gore on the same body a moment later — one wound, one spray
  let sprayX = 1e9, sprayZ = 0, sprayT = -9;
  function noteSpray(x, z) { sprayX = x; sprayZ = z; sprayT = plumeClock; }
  function sprayedHere(x, z) {
    return plumeClock - sprayT < 0.3 && Math.abs(x - sprayX) < 1.5 && Math.abs(z - sprayZ) < 1.5;
  }

  // ---- the frame ----------------------------------------------------------------
  // the first real surface on the chord (ox,oy,oz) -> (x,y,z): a collider
  // (wallFace) or a drawn box no collider stands for (drawnBoxHit), whichever
  // is nearer -> a HIT record (see wallFace) or null
  let airSweeps = 0;
  function sweepHit(ox, oy, oz, x, y, z) {
    const sx = x - ox, sy = y - oy, sz = z - oz, sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
    if (!(sl > 1e-4)) return null;
    const ux = sx / sl, uy = sy / sl, uz = sz / sl;
    _vehNoted.length = 0;
    const f = wallFace(ox, oy, oz, ux, uy, uz, sl);
    const b = drawnBoxHit(ox, oy, oz, ux, uy, uz, f ? f.t : sl);
    return b || f;
  }
  // drop i's chord since its last test. true = it met a surface on the way
  // and is finished (its mark is queued where it hit, when it leaves one)
  function sweepDrop(i, x, y, z, vx, vy, vz) {
    airSweeps++; AIR_AUDIT.sweeps++;
    const h = sweepHit(APX[i], APY[i], APZ[i], x, y, z);
    // a car on the chord, nearer than any wall on it, takes the drop ON its body
    if (nearCarN && carOnChord(i, x, y, z, vx, vy, vz, h ? h.t : -1)) return true;
    if (!h) return false;
    AIR_AUDIT.swept++;
    if (h.drawn) AIR_AUDIT.drawnHits++;
    if (AMARK[i]) {
      const vn = Math.abs(vx * h.nx + vy * h.ny + vz * h.nz);
      // a top that IS the floor (a slab, a deck: wide both ways, where the
      // ground layer seats) is the ground layer's: snow, rain and the sea
      // treat it as floor. The top of a wall, a sill, a crate keeps its own
      // clipped mark.
      if (h.kind === 1 && h.a1 - h.a0 > 1.2 && h.b1 - h.b0 > 1.2 &&
          Math.abs(h.y - decalFloorAt(h.x, h.z, h.y + 0.05, true)) < 0.03) {
        queueMark(3, h.x, h.y, h.z, 0, 1, 0, vx, vy, vz, AR[i], markD(i, vn), 0, 0, 0, 0, null, 0, false, AVOL[i]);
        return true;
      }
      if (h.glass) AIR_AUDIT.glassMarks++;
      queueMark(h.kind, h.x, h.y, h.z, h.nx, h.ny, h.nz, vx, vy, vz, AR[i], markD(i, vn),
        h.a0, h.a1, h.b0, h.b1, h.c, h.drawn || h.proved ? 0.004 : 0.02, false, AVOL[i]);
    }
    return true;
  }
  /* A DROP THAT MEETS A CAR. The cars near the lens (a short list made once a
     frame while anything is in the air) are tested against each chord: the
     car's bounding sphere first, then its drawn meshes (vehicleRay). A drop
     that reaches the paint or the glass before any wall stops there, and its
     mark goes on the body through the car decal path (vehicleStamp), within
     its budgets: the car's own cap (VD_PER_CAR, never pushing out a mark it
     already wears), the global cap, and two new car marks a frame. Past a
     budget the drop still stops on the car; it is just not drawn. */
  const NEAR_CARS = [];
  let nearCarN = 0, carMarksFrame = 0;
  const _ccRoots = [];
  function nearCars() {
    nearCarN = 0; carMarksFrame = 0; NEAR_CARS.length = 0;
    const L = CBZ.cityCars, cam = CBZ.camera && CBZ.camera.position;
    if (!airN || !L || !L.length || !cam || !CBZ.surfaceDecal) return;
    for (let i = 0; i < L.length && nearCarN < 6; i++) {
      const c = L[i], g = c && c.group;
      if (!g || !g.parent || c._sleep) continue;
      const dx = g.position.x - cam.x, dz = g.position.z - cam.z;
      if (dx * dx + dz * dz > 35 * 35) continue;
      NEAR_CARS[nearCarN++] = g;
    }
  }
  function carOnChord(i, x, y, z, vx, vy, vz, wallT) {
    const ox = APX[i], oy = APY[i], oz = APZ[i];
    const sx = x - ox, sy = y - oy, sz = z - oz, sl = Math.sqrt(sx * sx + sy * sy + sz * sz);
    if (!(sl > 1e-4)) return false;
    const ux = sx / sl, uy = sy / sl, uz = sz / sl;
    const len = wallT >= 0 ? Math.min(sl, wallT) : sl;
    _ccRoots.length = 0;
    for (let k = 0; k < nearCarN; k++) {
      const g = NEAR_CARS[k];
      if (!g.parent) continue;
      const b = vehBounds(g);
      _vc.copy(b.c).applyMatrix4(g.matrixWorld);
      const px = _vc.x - ox, py = _vc.y - oy, pz = _vc.z - oz;
      let t = px * ux + py * uy + pz * uz; t = t < 0 ? 0 : (t > len ? len : t);
      const qx = px - ux * t, qy = py - uy * t, qz = pz - uz * t;
      if (qx * qx + qy * qy + qz * qz <= (b.r + 0.1) * (b.r + 0.1)) _ccRoots.push(g);
    }
    if (!_ccRoots.length) return false;
    gatherMeshes(_ccRoots, dbFrame);
    const hit = vehicleRay(ox, oy, oz, ux, uy, uz, len);
    _vCars.length = 0; _ccRoots.length = 0;
    if (!hit) return false;
    AIR_AUDIT.carDrops++;
    if (AMARK[i] && carMarksFrame < 2 && vehRecs.length < vdCap()) {
      let mine = 0;
      for (let k = 0; k < vehRecs.length; k++) if (vehRecs[k].root === hit.root) mine++;
      if (mine < VD_PER_CAR) {
        const vn = Math.abs(vx * hit.n.x + vy * hit.n.y + vz * hit.n.z);
        const sp = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1;
        const D = markD(i, vn), sinA = vn / sp;
        const el = sinA < 0.94 ? Math.min(4, 1 / Math.max(0.25, sinA)) : 1;
        if (vehicleStamp(hit, D * 1.15, D * 1.15 * el, el > 1 ? CELL_DROP : CELL_DOT,
          { tx: vx, ty: vy, tz: vz, growT: 0.06, grow0: 0.35, dryT: 8 + D * 300, thick: 0.6, thrEnd: 0.1 })) {
          carMarksFrame++; AIR_AUDIT.carMarks++;
        }
      }
    }
    return true;
  }
  /* AEROSOL AT A WALL. A puff that reaches a surface while it still moves
     stops there (it is a cloud of droplets, and they are now on the wall),
     hangs and fades in front of it, and leaves a fine speckle: a few 1-3 mm
     flecks over the part of the face the puff covered, cut to the face. */
  function mistStop(i, h) {
    const k = 0.03;
    AX[i] = h.x + h.nx * k; AY[i] = h.y + h.ny * k; AZ[i] = h.z + h.nz * k;
    const vx = AVX[i], vy = AVY[i], vz = AVZ[i];
    AVX[i] = 0; AVY[i] = 0; AVZ[i] = 0; ASW[i] = 1e9;
    AIR_AUDIT.mistStopped++;
    const f = AT[i] / AL[i], q = 1 - f;
    const s = AR[i] + (AS1[i] - AR[i]) * (1 - q * q * q);
    const n = 3 + Math.round(6 * Math.min(1, AA[i] / 0.3) * Math.min(1, s / 0.15));
    // in the surface's plane: a side face along (-nz, nx) and up, a flat along x and z
    const flat = h.kind !== 0;
    const t1x = flat ? 1 : -h.nz, t1z = flat ? 0 : h.nx;
    const off = h.drawn || h.proved ? 0.004 : 0.02;
    for (let j = 0; j < n; j++) {
      const a = (Math.random() - 0.5) * 1.4 * s, b = (Math.random() - 0.5) * 1.4 * s;
      const px = h.x + t1x * a, pz = h.z + t1z * a + (flat ? b : 0), py = h.y + (flat ? 0 : b);
      // a fleck past the surface's edge is in the air: nothing to lay
      if (flat) { if (px < h.a0 || px > h.a1 || pz < h.b0 || pz > h.b1) continue; }
      else { const th = h.nx * pz - h.nz * px; if (th < h.a0 || th > h.a1 || py < h.b0 || py > h.b1) continue; }
      const r = (0.5 + Math.random()) * 0.001;
      queueMark(h.kind, px, py, pz, h.nx, h.ny, h.nz, vx * 0.3, vy * 0.3, vz * 0.3, r, 2 * r * 2.2,
        h.a0, h.a1, h.b0, h.b1, h.c, off, true);
    }
  }
  function updateAir(dt) {
    airSweeps = 0; dbFrame++; if (_vStep.size) _vStep.clear();              // (never pin a car that later leaves the world)
    if (!airGeo) { flushMarks(); return; }
    nearCars();
    const sb = sweepBudget();
    // a third of the frame's time smears it (a longer one draws needles)
    airShutter = Math.min(1 / 70, Math.max(1 / 320, dt * 0.3));
    const sea = waterOn();
    for (let i = airN - 1; i >= 0; i--) {
      const t = (AT[i] += dt);
      if (t >= AL[i]) { killAir(i); continue; }
      if (AKIND[i] === 1) {
        const dg = Math.exp(-AK[i] * dt);
        AVX[i] *= dg; AVZ[i] *= dg; AVY[i] = AVY[i] * dg - 0.5 * dt;
        AX[i] += AVX[i] * dt; AY[i] += AVY[i] * dt; AZ[i] += AVZ[i] * dt;
        // the puff's sweep, while it still travels
        if (ASW[i] < 1e8) {
          ASW[i] -= dt;
          if (ASW[i] <= 0 && airSweeps < sb) {
            airSweeps++; AIR_AUDIT.sweeps++;
            const h = sweepHit(APX[i], APY[i], APZ[i], AX[i], AY[i], AZ[i]);
            if (h) mistStop(i, h);
            else {
              APX[i] = AX[i]; APY[i] = AY[i]; APZ[i] = AZ[i];
              const v2 = AVX[i] * AVX[i] + AVY[i] * AVY[i] + AVZ[i] * AVZ[i];
              ASW[i] = v2 < 0.09 ? 1e9 : 0.03;     // hanging in the air: it goes nowhere now
            }
          }
        }
        continue;
      }
      // quadratic drag (implicit, so a fast fine drop can never overshoot), then gravity
      let vx = AVX[i], vy = AVY[i], vz = AVZ[i];
      const f = 1 / (1 + AK[i] * Math.sqrt(vx * vx + vy * vy + vz * vz) * dt);
      vx *= f; vy = vy * f - AIR_G * dt; vz *= f;
      AVX[i] = vx; AVY[i] = vy; AVZ[i] = vz;
      const x = (AX[i] += vx * dt), y = (AY[i] += vy * dt), z = (AZ[i] += vz * dt);
      // A DROP THAT REACHES THE SEA GOES INTO IT (a jittered ~0.2 s stagger;
      // submRaw is one call returning DRY on a map with no water)
      if (sea) {
        ASEA[i] -= dt;
        if (ASEA[i] <= 0) {
          ASEA[i] = 0.16 + Math.random() * 0.08;
          const sub = submRaw(x, y, z);
          if (sub !== DRY && sub >= 0) {
            AIR_AUDIT.water++;
            puffFromBit(x, y, z, vx, vy, vz, AR[i] * 20, false);
            if (Math.random() < 0.3) surfaceSlick(x, z, 0.3);
            killAir(i); continue;
          }
        }
      }
      // the car its spray was headed for: it is on the body now (the spatter
      // decal stands for it), not falling through the bonnet to the road
      const vv = AVV[i];
      if (vv >= 0) {
        if (AVG[i] !== VV_GEN[vv]) AVV[i] = -1;
        else if (inVolume(vv, x, y, z)) { killAir(i); continue; }
      }
      // the floor: a slow field, re-read on a stagger, every frame near it
      AFT[i] -= dt;
      // (the floor stands still, so it is read again where he has got to another spot of it: three centimetres on when he is
      // about to land, a hand's breadth on in the air. Most of what falls from a wound falls straight down, and asked
      // for the same floor in every step of its way: a third of the blood's whole step at five stars, 2026-12-23)
      if (AFT[i] <= 0 || y < AFL[i] + 0.3) {
        const mx = x - AFX[i], mz = z - AFZ[i], m2 = mx * mx + mz * mz, near = y < AFL[i] + 0.3;
        if (m2 > (near ? 0.0009 : 0.0081) || AFT[i] < -0.4) { AFL[i] = decalFloorAt(x, z, y, true); AFX[i] = x; AFZ[i] = z; AFT[i] = 0.08; }
      }
      const landing = y <= AFL[i] && vy < 0;
      // THE SWEEP: the chord flown since the last test. Over the frame's
      // budget it waits (the chord grows); a drop touching down never waits,
      // so the floor beyond a wall can never take a drop the wall should have
      ASW[i] -= dt;
      if (landing || (ASW[i] <= 0 && airSweeps < sb)) {
        if (sweepDrop(i, x, y, z, vx, vy, vz)) { killAir(i); continue; }
        APX[i] = x; APY[i] = y; APZ[i] = z; ASW[i] = 0.025 + Math.random() * 0.02;
      }
      if (landing) {
        if (AMARK[i]) queueMark(3, x, AFL[i], z, 0, 1, 0, vx, vy, vz, AR[i], markD(i, -vy), 0, 0, 0, 0, null, 0, false, AVOL[i]);
        else joinWet(x, AFL[i], z, AVOL[i], 0);     // a drop merged into the others: its blood still lands
        killAir(i); continue;
      }
    }
    flushMarks();
    // ---- the instance buffers (live count only) ----
    const n = airN;
    airGeo.instanceCount = n;
    if (!n) return;
    const cv = CBZ.renderer && CBZ.renderer.domElement;
    airMesh.material.uniforms.uPx.value = 2 / (cv && cv.height ? cv.height : 900);
    const ap = aiPos.array, av = aiVel.array, am = aiMisc.array;
    for (let i = 0; i < n; i++) {
      const o = i * 4, o2 = i * 2, t = AT[i];
      ap[o] = AX[i]; ap[o + 1] = AY[i]; ap[o + 2] = AZ[i];
      av[o] = AVX[i]; av[o + 1] = AVY[i]; av[o + 2] = AVZ[i];
      if (AKIND[i] === 1) {
        const f = t / AL[i], q = 1 - f;
        ap[o + 3] = AR[i] + (AS1[i] - AR[i]) * (1 - q * q * q);   // opens fast, then hangs
        av[o] = AX[i] - AFX[i]; av[o + 1] = AY[i] - AFT[i]; av[o + 2] = AZ[i] - AFZ[i]; av[o + 3] = 0.72;   // from near the hole to where it is
        am[o2] = AA[i] * q * Math.sqrt(q) * (t < 0.03 ? t / 0.03 : 1);
        am[o2 + 1] = 1 + (Math.floor(AFL[i] * 32) + Math.min(0.97, f)) / 32;
      } else {
        let tr = airShutter;
        // a stream drop holds its full stretch (joined to the next) for the
        // first ~60% of its breakup time, then lets go
        if (ATR[i] > 0 && t < ABRK[i]) {
          const u = t / ABRK[i], k = ATR[i] * (u < 0.6 ? 1 : (1 - u) / 0.4);
          if (k > tr) tr = k;
        }
        ap[o + 3] = AR[i];
        av[o + 3] = tr;
        am[o2] = AA[i];
        am[o2 + 1] = 0;
      }
    }
    airSend(aiPos, n); airSend(aiVel, n); airSend(aiMisc, n);
  }
  function airSend(a, n) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }

  // where a severed piece comes to rest it bleeds: what is in it lets go from
  // its cut face, a small wound riding the piece (A WOUND BLEEDS), so the
  // blood under it is what came out of it, where it lies. On the seabed it
  // blooms instead (a decal in the dark under the sea is nobody's).
  function landBleed(b, m) {
    if (b.wet) { const q = m.getWorldPosition(new THREE.Vector3()); CBZ.goreBloom(q.x, q.y, q.z, { amount: 0.4 }); return; }      // (m may be one part of a limb)
    openWound(null, { node: m, site: "piece", exposed: true, lps: b.limb ? 0.006 : 0.002, tau: b.limb ? 10 : 6 });
  }

  // ---- CHUM: a sustained bleed source, and the seam the shark AI reads ------
  // A wounded thing trailing blood is only interesting if something can SMELL
  // it. goreChumList() is that seam: a live, allocation-free array of every
  // bleeding point currently in the water, which the hunt driver reads to
  // decide it has a reason to come. Positions may be numbers or functions, so
  // a moving swimmer trails from wherever it actually is.
  const chum = [], chumOut = [];
  const CHUM_CAP = 20;             // (the bodies, the mouths that bit them, the swimmer)
  function cval(v) { return typeof v === "function" ? (+v() || 0) : (+v || 0); }
  CBZ.goreChum = function (x, y, z, rate, ttl) {
    if (!waterOn() || chum.length >= CHUM_CAP) return null;
    const h = {
      x, y, z, rate: Math.max(0.05, Math.min(1, rate == null ? 0.5 : rate)),
      ttl: Math.max(0.5, Math.min(60, ttl == null ? 8 : ttl)),
      acc: 0, probeT: 0, wet: false, dead: false,
      out: { x: 0, y: 0, z: 0, strength: 0 },
    };
    chum.push(h);
    return h;
  };
  CBZ.goreChumStop = function (h) {
    if (!h) return;
    const i = chum.indexOf(h);
    if (i >= 0) chum.splice(i, 1); else h.dead = true;
  };
  // returns the LIVE array — rebuilt in place every frame, never a fresh one,
  // because the hunt driver polls this per hunter per frame.
  CBZ.goreChumList = function () { return chumOut; };

  /* ============================================================
     A WOUND BLEEDS — one model for every body: the player, an inmate, a
     guard, a ped, a corpse, a bitten swimmer, a severed stump or piece.
     ------------------------------------------------------------
     A wound is a place on a body (a rig part and a point in its space, a
     moving point, or a fixed one) with a FLOW in ml/s. Who sets the flow:
       • systems/vitals.js, for every hole and split it opens (a round, a
         blade, a split lip, nose, brow or scalp). It hands this file each
         bleed (CBZ.goreWound) and writes its flow every tick; it keeps the
         body's blood, so what flows here is what came off his volume there,
         over vitals' own clock. Only what leaves the skin is drawn: a hole in
         the gut or the chest bleeds into its cavity first, and how much comes
         out depends on where the hole is (his low side lets nearly all of it
         out) and how full the cavity is; the inside part is counted, not drawn.
       • this file, for wounds nothing else tracks (CBZ.goreBleed: a bite, a
         stump, a piece of a body, a corpse's killing hole when no vitals
         record holds one): a flow that falls by e every `tau` seconds (clot,
         or a dead heart's ooze running down), taken from the body's own
         volume (takeBlood: vitals' when he has a record, else 5 L on him);
         when that runs out, so does the flow.
     WHERE THE BLOOD GOES, every frame, from where the wound IS this frame:
       • it wets what is over the wound first: bare skin holds ~0.3 ml as a
         film before a drop forms (the film is what a blow flings off:
         CBZ.goreBlow); clothing soaks 25-40 ml before any comes through and
         then keeps wicking a quarter of what passes, outward from the hole,
         until the panel is wet through. That soaked cloth is drawn: the wet
         patch round the hole grows with it (wounds.js CBZ.woundSoak).
       • STANDING, WALKING, FALLING (the wound more than LIE_H above the floor
         under it): what comes through runs to the lowest point it can — the
         chin for the face and scalp, the hand for an arm, the hem for the
         trunk, the shoe for a leg — and leaves there as drops of ~0.05 ml
         (fuller ones when the flow is heavy) with that point's own velocity.
         So a walking bleeder's drops land (speed / drip rate) apart and
         stretched the way he walks, and a man standing still drips onto one
         spot, which becomes a pool (BLOOD COLLECTS WHERE IT LANDS).
       • AN OPENED ARTERY (neck, limb, stump) pulses while there is a heart to
         push it: see pulse(). Everything between the surges runs off him.
       • LYING (the wound within LIE_H of the floor): it runs over the body to
         where the body meets the floor, comes out from under his outline at
         the edge nearest the wound (bodyEdge) and spreads out from there
         (edgePour), growing at the flow. A man killed on his feet bleeds into
         the air as he goes down and pools only once he is down. A corpse
         drains by gravity: faster from a low hole than a high one.
       • dragged while lying, a wet wound smears the floor behind it.
       • in the sea: the cloud's trail (a chum handle riding the wound).
     Bounded: a cap of live wounds (the weakest gives way), a cap of drops a
     frame across all of them (the quality tier), the floor fed a few times a
     second per wound, nothing allocated per frame.
  ============================================================ */
  const BODY_ML = 5000;                 // a body's blood (vitals keeps it as a fraction of this)
  // the part of a wound's flow that comes out through the skin, by where it is
  // (the trunk's share is worked out live from the hole and the cavity: updateWounds)
  const EXT_FRAC = { head: 1, neck: 0.9, chest: 0.35, abdomen: 0.3, armL: 0.95, armR: 0.95, legL: 0.95, legR: 0.95 };
  const LIE_H = 0.4;                    // m: a wound this close to the floor under it is lying on it
  const DRIP_ML = 0.05;                 // a drop that lets go of a chin or a fingertip
  const WOUNDS = [];
  function woundCap() {
    const cap = Math.round(CBZ.qScale ? CBZ.qScale(48, 96) : 64);
    return CBZ.deviceClass === "phone" ? Math.min(24, cap) : cap;
  }
  function dropBudget() {
    const bud = Math.round(CBZ.qScale ? CBZ.qScale(32, 84) : 52);
    return CBZ.deviceClass === "phone" ? Math.min(16, bud) : bud;
  }
  const WOUND_AUDIT = { opened: 0, ended: 0, outMl: 0, internalMl: 0, dripMl: 0, pulseMl: 0, pouredMl: 0,
    unseenMl: 0, wetMl: 0, smears: 0, flungMl: 0, castOffMl: 0, takenMl: 0 };
  const _bw = new THREE.Vector3(), _bn = new THREE.Vector3(), _bd = new THREE.Vector3();
  let woundSeq = 0, dropsLeft = 0, soaksLeft = 0;
  function bodyDead(a) { return !!(a && (a.dead || (a.hp != null && a.hp <= 0))); }
  // one record per body: the player's adapters all mean CBZ.player (as in vitals.js)
  function who(a) { return a && a.isPlayer === true && CBZ.player ? CBZ.player : (a || null); }
  function bodyPos(a) { return a ? (a.isPlayer && CBZ.player ? CBZ.player.pos : (a.pos || (a.group && a.group.position) || null)) : null; }
  // the blood a body still has to lose: vitals' number when he has a record
  // (one body, one volume, ~5 L human blood supply scaled by mass), else kept on
  // the actor. -> what was actually taken (0 once exsanguinated).
  function actorMaxBloodMl(a) {
    if (!a) return BODY_ML;
    const m = a._bcMass || (a.char && a.char.profile && a.char.profile.mass);
    if (m > 35 && m < 160) return Math.round(Math.max(3800, Math.min(6000, m * 68)));
    return BODY_ML;
  }
  function takeBlood(a, ml) {
    if (!a || !(ml > 0)) return ml > 0 ? ml : 0;
    const VT = CBZ.vitals, R = VT && VT.peek ? VT.peek(a) : null;
    if (R) {
      const cap = actorMaxBloodMl(a);
      const t = Math.min(ml, Math.max(0, R.blood * cap));
      R.blood = Math.max(0, R.blood - t / cap);
      return t;
    }
    const v = a._goreML != null ? a._goreML : actorMaxBloodMl(a);
    const t = Math.min(ml, Math.max(0, v));
    a._goreML = Math.max(0, v - t);
    return t;
  }
  function bloodLeft(a) {
    const VT = CBZ.vitals, R = a && VT && VT.peek ? VT.peek(a) : null;
    if (R) return Math.max(0, R.blood);
    if (!a || a._goreML == null) return 1;
    return Math.max(0, a._goreML / actorMaxBloodMl(a));
  }
  CBZ.goreBloodLeft = function (a) { return bloodLeft(who(a)); };
  // what is over a wound: bare skin's film, or the clothes' soak (ml)
  function coverOf(site, zone) {
    if (site === "lip" || site === "nose" || site === "brow" || site === "scalp" || site === "stump" || site === "piece" ||
        site === "mouth" || site === "fixed" || zone === "head" || zone === "neck") return { exposed: true, cap: 0.3, wick: 0 };
    if (zone === "armL" || zone === "armR" || zone === "legL" || zone === "legR") return { exposed: false, cap: 25, wick: 120 };
    return { exposed: false, cap: 40, wick: 260 };
  }
  /* openWound(actor, o) — o: { node, local (Vector3 in node space), dir
     (outward normal in node space), at (function(out) -> bool: a moving
     point), x,y,z (a fixed point), site, zone, kind, artery,
     vb (a vitals bleed: its flow comes from vitals), lps (L/s, own flow),
     tau (s), mouth, exposed } */
  function openWound(actor, o) {
    if (!CBZ.scene) return null;
    actor = who(actor);
    if (WOUNDS.length >= woundCap()) {
      let k = 0, least = Infinity;
      for (let i = 0; i < WOUNDS.length; i++) {
        const w = WOUNDS[i], f = (w.vb ? w.mlps : w.lps * 1000) + w.res * 0.01;
        if (f < least) { least = f; k = i; }
      }
      endWound(WOUNDS[k]); WOUNDS.splice(k, 1);
    }
    const zone = o.zone || "", site = o.site || zone || "body";
    const cov = coverOf(site, zone);
    const deadOpen = bodyDead(actor);
    const resCap = deadOpen ? 0 : (o.kill ? Math.min(cov.cap, 5) : cov.cap);
    const wickCap = deadOpen ? Math.min(cov.wick, 25) : (o.kill ? Math.min(cov.wick, 40) : cov.wick);
    const w = {
      id: ++woundSeq, actor: actor || null, node: o.node || null, local: new THREE.Vector3(), dirL: null,
      at: o.at || null, fixed: o.x != null && !o.node && !o.at, fx: +o.x || 0, fy0: +o.y || 0, fz: +o.z || 0,
      site, zone, kind: o.kind || "", mouth: !!o.mouth,
      vb: o.vb || null, mlps: 0, flow: 0, vtLast: -1, cav: 0, extNow: 1,
      lps: Math.max(0, Math.min(0.06, +o.lps || 0)), tau: Math.max(1, +o.tau || 30),
      ext: o.vb ? (EXT_FRAC[zone] != null ? EXT_FRAC[zone] : 1) : 1,
      exposed: o.exposed != null ? !!o.exposed : cov.exposed, resCap, res: 0,
      out: 0, internal: 0, t: 0, deadT: -1, peak: 0, openDead: bodyDead(actor),
      x: 0, y: 0, z: 0, have: false, nx: 0, nz: 1,
      dpx: 0, dpy: 0, dpz: 0, dvx: 0, dvy: 0, dvz: 0, dpHave: false,
      floorY: 0, floorT: 0, lying: false,
      artery: !!o.artery, jet: 0, beat: Math.random(), surge: 1, sway: 0, pulsed: 0,
      pend: 0, pour: 0, pourT: 0,
      wick: 0, wickCap, soakT: 0, soakShown: 0, side: Math.random() < 0.5 ? -1 : 1,
      entry: null, sx: null, sz: 0, wet: false, probeT: 0, chum: null,
      drips: 0, chin: null, hand: null,
    };
    if (o.local) w.local.copy(o.local);
    if (o.dir) { const l = Math.hypot(o.dir.x || 0, o.dir.y || 0, o.dir.z || 0); if (l > 1e-6) w.dirL = new THREE.Vector3(o.dir.x / l, o.dir.y / l, o.dir.z / l); }
    // A HOLE THROUGH THE SKULL drains, on a man lying down, out of the low side
    // of the head, which touches the floor at a spot a few cm across: the
    // blood comes out there and spreads all round under and beside the head
    // (see the lying branch of updateWounds). A cut on the face, the lip, the
    // brow or the scalp is on top of the head and runs off the skin to the
    // floor beside it like any other wound (bodyEdge).
    w.underHead = zone === "head" && site !== "lip" && site !== "nose" && site !== "brow" && site !== "scalp" &&
      site !== "mouth" && site !== "stump" && w.kind !== "lac";
    // where the blood off the face runs to (the head mesh: see DRIP POINTS)
    const ch = actor ? actorChar(actor) : null;
    if (zone === "head" && w.node && w.node.name === "head") w.chin = w.node;
    else if (ch && zone === "head" && site !== "stump") w.chin = ch.head || null;
    if (ch && ch.parts && (zone === "armL" || zone === "armR")) {
      const up = zone === "armL" ? ch.parts.la : ch.parts.ra;
      w.hand = (up && up.userData && up.userData.cap) || null;
    }
    WOUNDS.push(w);
    WOUND_AUDIT.opened++;
    return w;
  }
  function endWound(w) {
    if (w.chum && CBZ.goreChumStop) { try { CBZ.goreChumStop(w.chum); } catch (e) {} }
    w.chum = null; w.entry = null; w.node = null; w.at = null; w.chin = null; w.hand = null;
    if (w.vb && w.vb.gw === w) w.vb.gw = null;
    w.vb = null;
    WOUND_AUDIT.ended++;
  }
  function woundGone(w) {
    const a = w.actor, g = a && a.group;
    if (a && (a.culled || a._despawned || (g && !g.parent))) return true;
    if (w.node && !w.node.parent) return true;
    return false;
  }
  // where the wound is now -> w.x/y/z (false: nowhere to be)
  function woundPoint(w) {
    if (w.at) { try { if (!w.at(_bw)) return false; } catch (e) { return false; } }
    else if (w.node) { w.node.updateWorldMatrix(true, false); _bw.copy(w.local).applyMatrix4(w.node.matrixWorld); }
    else if (w.fixed) _bw.set(w.fx, w.fy0, w.fz);
    else {
      const p = bodyPos(w.actor);
      if (!p) return false;
      _bw.set(p.x, (p.y || 0) + 1.0, p.z);
    }
    if (!isFinite(_bw.x + _bw.y + _bw.z)) return false;
    w.x = _bw.x; w.y = _bw.y; w.z = _bw.z; w.have = true;
    // the outward normal, level: the wound's own, else out from the body's middle
    let nx = 0, nz = 0;
    if (w.dirL && w.node) { _bn.copy(w.dirL).transformDirection(w.node.matrixWorld); nx = _bn.x; nz = _bn.z; }
    else { const p = bodyPos(w.actor); if (p) { nx = w.x - p.x; nz = w.z - p.z; } }
    const l = Math.hypot(nx, nz);
    if (l > 1e-4) { w.nx = nx / l; w.nz = nz / l; }
    return true;
  }
  /* DRIP POINTS: the lowest point the blood over a wound can run to while he
     is up. In the head mesh's own space (character.js: a 0.6 m skull box
     centred on its origin, the face toward +z) the chin is (0, -0.29, 0.24). */
  const CHIN_L = new THREE.Vector3(0, -0.29, 0.24);
  function dripPoint(w, out) {
    const a = w.actor, p = bodyPos(a);
    if (w.chin && w.chin.parent) { w.chin.updateWorldMatrix(true, false); out.copy(CHIN_L).applyMatrix4(w.chin.matrixWorld); return out; }
    if (w.hand && w.hand.parent) { w.hand.getWorldPosition(out); return out; }
    if (p && (w.zone === "legL" || w.zone === "legR")) { out.set(w.x + w.nx * 0.03, w.floorY + 0.07, w.z + w.nz * 0.03); return out; }
    if (p && !w.exposed) {
      // the trunk: down inside the shirt to the hem, about at the hips
      const s = (a.group && a.group.userData && a.group.userData.humanScale) || 0.7;
      const hem = (p.y || 0) + 0.95 * s / 0.7;
      out.set(w.x + w.nx * 0.05, Math.max(w.floorY + 0.05, Math.min(w.y - 0.12, hem)), w.z + w.nz * 0.05);
      return out;
    }
    out.set(w.x + w.nx * 0.02, w.y - (w.exposed ? 0.02 : 0.1), w.z + w.nz * 0.02);
    return out;
  }
  function dropR(ml) { return Math.min(0.0028, Math.cbrt(ml * 2.387e-7)); }   // the drop that holds `ml`, drawn at most 2.8 mm
  // the blood that came through, leaving a body that is up: drops off the drip point
  function dripOut(w, flowOut, dt) {
    if (w.pend <= 0) return;
    const dv = flowOut > 1.2 ? Math.min(0.6, flowOut / 24) : DRIP_ML;
    if (w.pend < dv) return;
    dripPoint(w, _bd);
    // the point's own velocity (an arm's swing throws a hand's drop forward)
    if (w.dpHave && dt > 0) {
      const k = Math.min(1, dt * 10);
      w.dvx += ((_bd.x - w.dpx) / dt - w.dvx) * k; w.dvy += ((_bd.y - w.dpy) / dt - w.dvy) * k; w.dvz += ((_bd.z - w.dpz) / dt - w.dvz) * k;
    }
    w.dpx = _bd.x; w.dpy = _bd.y; w.dpz = _bd.z; w.dpHave = true;
    if (dist2Cam(_bd.x, _bd.z) > 55 * 55) { WOUND_AUDIT.unseenMl += w.pend; w.pend = 0; return; }
    airCause = "drip";
    while (w.pend >= dv && dropsLeft > 0) {
      dropsLeft--;
      airDrop(_bd.x + (Math.random() - 0.5) * 0.01, _bd.y, _bd.z + (Math.random() - 0.5) * 0.01,
        w.dvx + (Math.random() - 0.5) * 0.06, Math.min(0, w.dvy) - 0.05, w.dvz + (Math.random() - 0.5) * 0.06,
        dropR(dv), 0, 0, 0, dv);
      w.pend -= dv; w.drips++; WOUND_AUDIT.dripMl += dv;
    }
    airCause = "spray";
  }
  /* AN ARTERY. Each beat is a surge: up in a twentieth of a second, away over a
     quarter, nothing until the next. So it is a stream that reaches out, sinks
     back to the skin and reaches out again, never a volley, and it is an arc:
     out to the side of him and down, however the hole points. A bare neck or a
     stump carries an arm's length; through a trouser leg it only wells and hops.
     As he empties the heart goes faster and the reach shorter; when it stops,
     what pressure is left is gone in three seconds and the rest just runs. */
  const PULSE_DEAD = 3;
  function pressure(w, a, dead) {
    if (!w.artery || w.openDead || w.zone === "chest" || w.zone === "abdomen" || (w.vb && w.vb.band > 0.5)) return 0;
    const p = a ? Math.max(0, Math.min(1, (bloodLeft(a) - 0.45) / 0.45)) : 0;
    return dead ? p * 0.7 * Math.max(0, 1 - (w.t - w.deadT) / PULSE_DEAD) : p;
  }
  function pulse(w, p, dt) {
    w.beat += dt * (1.3 + 1.1 * (1 - p));
    if (w.beat >= 1) { w.beat %= 1; w.surge = 0.75 + Math.random() * 0.25; w.sway = (Math.random() - 0.5) * 0.3; }
    const s = w.beat / (1.3 + 1.1 * (1 - p)), wave = s < 0.05 ? s / 0.05 : Math.max(0, 1 - (s - 0.05) / 0.25);
    const sp = (w.exposed ? 3.1 : 1.5) * Math.sqrt(p * wave) * w.surge;
    if (sp < 0.45 || !(w.jet > 0.02) || dropsLeft <= 0) return;
    if (dist2Cam(w.x, w.z) > 55 * 55) { WOUND_AUDIT.unseenMl += w.jet; w.jet = 0; return; }
    const ml = w.jet * Math.min(1, dt * 11), n = Math.min(dropsLeft, Math.max(1, Math.min(Math.ceil(dt * 420), Math.ceil(ml / 0.02))));
    w.jet -= ml;
    let x = w.nx, y = 0.2, z = w.nz;
    if (w.dirL && w.node) { _bn.copy(w.dirL).transformDirection(w.node.matrixWorld); y = Math.max(-0.5, Math.min(0.6, _bn.y)); }
    const c = Math.cos(w.sway), q = Math.sin(w.sway), l = Math.sqrt(1 - y * y), hx = (x * c - z * q) * l, hz = (x * q + z * c) * l;
    airCause = "pulse";
    for (let i = 0; i < n; i++) {
      // (left one after another through the frame, each drawn long enough to reach the next: a rope of it near the
      // hole, beads further out. One in seven tears off the side of it.)
      const off = Math.random() < 0.14, v = cone(hx, y, hz, off ? 0.16 : 0.018), u = sp * (off ? 0.6 + Math.random() * 0.35 : 0.98 + Math.random() * 0.04), ago = dt * (i + 0.5) / n;
      airDrop(w.x + v.x * u * ago, w.y + v.y * u * ago - AIR_G * ago * ago / 2, w.z + v.z * u * ago, v.x * u, v.y * u - AIR_G * ago, v.z * u,
        off ? 0.0011 : 0.0021 + 0.0006 * wave, off ? 0 : Math.min(0.05, 1.6 * dt / n + 0.008), 0.2 + Math.random() * 0.08, 0, ml / n);
    }
    airCause = "spray"; dropsLeft -= n; w.pulsed += ml; WOUND_AUDIT.pulseMl += ml;
  }
  // the floor under the wound (re-read on a stagger, at once when it moved far)
  function woundFloor(w, dt) {
    w.floorT -= dt;
    // the floor (platforms and terrain): a man on a bunk or a crate is not
    // lying on the floor, and what runs off him drips to it
    if (w.floorT <= 0) { w.floorT = 0.12; w.floorY = decalFloorAt(w.x, w.z, w.y, false); }
    return w.floorY;
  }
  /* A BODY THAT SLIDES ON ITS OPEN WOUND (thrown, dragged, crawling) wipes the
     floor with it, exactly where it went: a hand's breadth at a time where it
     came down, longer strokes the further it goes, each with less on it unless
     the wound keeps giving. out: ml/s now. */
  function wipeFloor(w, fy, dt, out) {
    const a = w.actor, down = !!a && w.y - fy < 0.24 && (a._ragActive || a._ragOn || a.ko > 0 || a.downed || a.crawling || bodyDead(a));
    w.wipe = Math.min(1, (w.wipe == null ? 1 : w.wipe) + dt * (0.3 + 0.16 * Math.min(6, out || 0)));
    if (!down || w.lx == null) { w.lx = w.x; w.lz = w.z; w.slid = 0; w.run = null; return; }
    const mx = w.x - w.lx, mz = w.z - w.lz, l = Math.hypot(mx, mz);
    if (l < 0.09 + Math.min(0.26, 0.13 * w.slid)) return;
    const x = (w.x + w.lx) / 2, z = (w.z + w.lz) / 2; w.lx = w.x; w.lz = w.z; w.slid += l;
    if (w.wipe < 0.05 || l > 1.2 || dist2Cam(x, z) > 50 * 50) return;
    const ink = w.wipe; w.wipe *= Math.exp(-0.42 * l);
    const sy0 = seatY, ss0 = seatSolid, q = w.run; seatY = fy + 0.05; seatSolid = true;
    try {
      // straight on, it is one long mark and not a row of short ones
      const X = q ? w.x - q.x0 : 0, Z = q ? w.z - q.z0 : 0, L = Math.hypot(X, Z);
      if (q && q.rec.slot >= 0 && Math.abs(q.fy - fy) < 0.03 && L > q.L && L < 1.1 && (X * q.dx + Z * q.dz) / L > 0.985 && (mx * q.dx + mz * q.dz) / l > 0.95) {
        q.L = L; q.dx = X / L; q.dz = Z / L; drawOut(q.rec, (w.x + q.x0) / 2, (w.z + q.z0) / 2, q.w, L * 1.4 + 0.16, q.dx, q.dz);
      } else {
        const wide = 0.14 + Math.random() * 0.09 + 0.14 * Math.min(1, w.out / 300);
        const rec = layStain(x, z, CELL_WIPE, wide, l * 1.4 + 0.16,      // (its ends fray over a third of it)
          mx / l, mz / l, { growT: 0.05, grow0: 0.6, dryT: 26, thick: 0.2 + 0.6 * ink, thr: 0.08 + 0.55 * (1 - ink), alpha: 0.55 + 0.4 * ink, broken: 0.15 });
        w.run = rec ? { rec, x0: w.x - mx, z0: w.z - mz, L: l, dx: mx / l, dz: mz / l, w: wide, fy } : null;
      }
    } finally { seatY = sy0; seatSolid = ss0; }
    WOUND_AUDIT.smears++;
  }
  let _woundFrame = 0;
  function updateWounds(frameDt) {
    _woundFrame++;
    const _wPhone = CBZ.deviceClass === "phone";
    const _wCam = _wPhone && CBZ.camera && CBZ.camera.position;
    dropsLeft = dropBudget(); soaksLeft = 1;                 // (one shirt gets wetter a frame, the next one in the next)
    for (let i = WOUNDS.length - 1; i >= 0; i--) {
      const w = WOUNDS[i], a = w.actor;
      let dt = frameDt;
      if (_wCam && (((_woundFrame ^ i) & 1) === 1)) {
        const wdx = w.x - _wCam.x, wdz = w.z - _wCam.z;
        if (wdx * wdx + wdz * wdz > 35 * 35) {
          w._stagDt = (w._stagDt || 0) + dt;
          continue;
        }
      }
      if (w._stagDt) { dt = Math.min(0.25, dt + w._stagDt); w._stagDt = 0; }
      if (woundGone(w) || !woundPoint(w)) { endWound(w); WOUNDS.splice(i, 1); continue; }
      w.t += dt;
      const dead = !w.mouth && bodyDead(a);
      // a dead body that is alive again (a respawn, a pooled rig handed to a
      // living man) does not carry the dead man's wound
      if (a && !dead && !w.mouth && (w.openDead || w.deadT >= 0)) { endWound(w); WOUNDS.splice(i, 1); continue; }
      if (dead && w.deadT < 0) w.deadT = w.t;
      const fy = woundFloor(w, dt);
      if (dt > 0) wipeFloor(w, fy, dt, w.flow);
      const lying = w.y - fy < LIE_H || (dead && w.y - fy < 0.85) || !!(a && (a.ko > 0 || a.downed || (a === CBZ.player && a._phys && a._phys.down > 0.2)) && w.y - fy < 0.75);
      w.lying = lying;
      // A CORPSE DRAINS BY GRAVITY: lying, a hole on the down side (low on the
      // body) empties faster than one on top (x1.4 at the floor .. x0.6 at
      // 26 cm up)
      const grav = dead && lying ? Math.max(0.6, Math.min(1.4, 1.5 - 3.5 * (w.y - fy))) : 1;
      // THE FLOW NOW (ml/s, all of it), over the clock that drives it: a
      // vitals wound flows for exactly the time vitals' own clock ran (its
      // tick and this frame need not line up; paused, it does not run)
      let total, fdt = dt;
      if (w.vb) {
        const VT = CBZ.vitals, now = VT && VT.now ? VT.now() : 0;
        if (w.vtLast < 0) w.vtLast = now;
        fdt = Math.max(0, Math.min(0.25, now - w.vtLast)); w.vtLast = now;
        total = w.vb.closed ? 0 : w.mlps * grav;
      } else {
        // a heart that stops under a wound opened in a living man: what is
        // left runs out in seconds (a wound opened on the dead keeps its own)
        const tau = dead && !w.openDead ? Math.min(w.tau, 20) : w.tau;
        w.lps *= Math.exp(-dt / tau);
        total = w.lps * 1000 * grav;
        // what this body still has to give (pieces and jaws are not a body).
        // Every living and post-mortem wound debits the person's finite ~5 L
        // human blood supply; once empty, flow tapers off and stops cleanly.
        if (a && !w.mouth && w.site !== "piece" && total > 0) {
          const want = total * dt, got = takeBlood(a, want);
          WOUND_AUDIT.takenMl += got;
          if (got < want) { total = got / dt; w.lps = total / 1000 / grav; }
        }
      }
      /* WHAT OF IT COMES OUT THROUGH THE SKIN. A hole in a limb, the neck or
         the head: nearly all of it. A hole in the trunk opens a cavity, and the
         blood goes where gravity takes it: into the cavity (the belly holds
         ~1.5 L, the chest ~1.2 L before it is full) or out of the hole. Out
         of a hole that is HIGH on the body (upright, or on top of a man lying
         down) comes ~30% at first, more as the cavity fills (~90% when it is
         full); out of a hole on his LOW side, lying on it or level with the
         floor, comes ~90% whatever the cavity holds. */
      let ext = w.ext;
      if (w.vb && (w.zone === "chest" || w.zone === "abdomen")) {
        const fill = Math.min(1, w.cav / (w.zone === "chest" ? 1200 : 1500));
        const high = 0.3 + 0.6 * fill;
        const up = lying ? Math.max(0, Math.min(1, (w.y - fy) / 0.3)) : 1;   // 0 = his low side, 1 = on top
        ext = 0.9 + (high - 0.9) * up;
      }
      const outF = total * ext;
      if (total > w.peak) w.peak = total;
      w.cav += (total - outF) * fdt;
      w.internal += (total - outF) * fdt; WOUND_AUDIT.internalMl += (total - outF) * fdt;
      const ml = outF * fdt;
      w.extNow = ext; w.flow = outF;
      w.out += ml; WOUND_AUDIT.outMl += ml;
      const done = (w.vb ? w.vb.closed : w.lps < 0.00001) &&
        w.pend < DRIP_ML && w.pour < 0.05 && w.jet < 0.05;
      if (done) { endWound(w); WOUNDS.splice(i, 1); continue; }
      // IN THE SEA: the cloud's trail, riding this wound
      w.probeT -= dt;
      if (w.probeT <= 0) { w.probeT = 0.3; w.wet = seaWound(w.x, w.y, w.z); }
      if (w.wet) {
        WOUND_AUDIT.wetMl += ml + w.pend + w.pour + w.jet; w.pend = w.pour = w.jet = 0;
        if (!w.chum && CBZ.goreChum) {
          try { w.chum = CBZ.goreChum(function () { return w.x; }, function () { return w.y; }, function () { return w.z; }, 0.3, 3); } catch (e) { w.chum = null; }
        }
        if (w.chum) { w.chum.rate = Math.max(0.05, Math.min(1, Math.pow(outF / 1000 / CHUM_LPS, 1 / 1.2))); w.chum.ttl = Math.max(w.chum.ttl, 3.2); }
        w.sx = null;
        continue;
      }
      if (w.chum) { if (CBZ.goreChumStop) { try { CBZ.goreChumStop(w.chum); } catch (e) {} } w.chum = null; }
      // it wets what is over the wound first, and what that cannot hold comes through
      const press = pressure(w, a, dead);
      let thru = ml;
      if (press > 0.03 && outF > 0.3) { const k = ml * (w.exposed ? 0.6 : 0.35); w.jet += k; thru -= k; pulse(w, press, dt); }
      else if (w.jet > 0) { thru += w.jet; w.jet = 0; }
      const room = w.resCap - w.res;
      if (room > 0) { const k = Math.min(room, thru); w.res += k; thru -= k; }
      // a soaked garment keeps wicking a share of what comes through,
      // outward from the hole, until the panel is wet through
      if (!w.exposed && thru > 0 && w.wick < w.wickCap) { const k = Math.min(w.wickCap - w.wick, thru * 0.25); w.wick += k; thru -= k; }
      // THE WET CLOTH is the first blood anyone sees: the patch round the
      // hole (wounds.js's ring) is as big as what the cloth holds
      if (!w.exposed && a && CBZ.woundSoak) {
        w.soakT -= dt;
        const held = w.res + w.wick;
        if (w.soakT <= 0 && soaksLeft > 0 && held > w.soakShown * 1.04 + 0.2) {
          soaksLeft--;
          w.soakT = 0.3;
          let ok = false;
          try { ok = CBZ.woundSoak(a, w.x, w.y, w.z, held, !lying); } catch (e) { ok = false; }
          if (ok) w.soakShown = held; else w.soakT = 2;   // no hole drawn there (yet): ask again later
        }
      }
      if (lying) {
        // ON THE FLOOR: off the body and onto the floor under the wound
        w.pour += thru + w.pend; w.pend = 0;
        w.pourT -= dt;
        if (w.pour > 0 && (w.pourT <= 0 || w.pour > 3)) {
          w.pourT = 0.25;
          if (dist2Cam(w.x, w.z) > 70 * 70) { WOUND_AUDIT.unseenMl += w.pour; w.pour = 0; }
          else {
            // seated on the DRAWN ground beside him, the one a falling drop
            // lands on (decalFloorAt with solids: a yard's surface box, a
            // floor's finish), not the bare floor height under it
            const sy0 = seatY, ss0 = seatSolid; seatY = fy + 0.05; seatSolid = true;
            try {
              // it reaches the floor where the body meets it, at the edge of
              // his outline nearest the wound (bodyEdge), and spreads out from
              // there; a wound with no body round it pours where it is. A
              // hole through the skull lets it out where the head touches the
              // floor: it spreads round the head from under it
              if (w.underHead && w.chin && w.chin.parent) {
                w.chin.getWorldPosition(_bd);
                w.entry = landPour(_bd.x, fy, _bd.z, w.pour, w.entry, dead ? a : null);
              } else if (dead && a) {
                // a dead man's hole feeds the pool it began, or the big one if
                // that has come as far as this
                const cp = a._corpsePool, prev = w.entry && glLive(w.entry) ? w.entry : cp && glLive(cp) && poolReaches(cp, w.x, w.z) ? cp : null;
                w.entry = landPour(w.x, fy, w.z, w.pour, prev, a);
              } else if (bodyEdge(w)) w.entry = edgePour(w, EDGE.x, EDGE.z, EDGE.nx, EDGE.nz, fy, w.pour);
              else w.entry = landPour(w.x + w.nx * 0.04, fy, w.z + w.nz * 0.04, w.pour, w.entry, null);
            } finally { seatY = sy0; seatSolid = ss0; }
            WOUND_AUDIT.pouredMl += w.pour;
            w.pour = 0;
          }
        }
        // moved along the floor: it pools where he is now
        if (w.sx == null) { w.sx = w.x; w.sz = w.z; }
        else if ((w.x - w.sx) ** 2 + (w.z - w.sz) ** 2 > 0.49) { w.sx = w.x; w.sz = w.z; w.entry = null; }
      } else {
        // UP: it runs to the drip point and leaves there, drop by drop
        w.sx = null; w.entry = null;
        if (w.pour > 0) { w.pend += w.pour; w.pour = 0; }
        w.pend += thru;
        dripOut(w, outF, dt);
      }
    }
  }
  /* CBZ.goreWound(actor, o) — a wound whose flow someone else keeps (vitals).
     Returns the record; the owner writes w.mlps (ml/s, all of it) each
     tick and it flows over the owner's clock (CBZ.vitals.now()); w.vb.closed
     ends it. */
  CBZ.goreWound = function (actor, o) { return o ? openWound(actor, o) : null; };
  /* CBZ.goreBleed(actor, opts) — a wound this file keeps the flow of.
     opts: { node, local, dir (outward normal, node space), lps (L/s now),
     tau (s to fall by e), vessel (neck|thigh|arm: which one was opened), mouth
     (the blood on a biter's jaws: opts.at is where the mouth is), at,
     site, zone } */
  CBZ.goreBleed = function (actor, opts) {
    if (!CBZ.scene || !actor || !opts) return null;
    const v = opts.vessel;
    return openWound(actor, {
      node: opts.node || null, local: opts.local || null, dir: opts.dir || null, at: opts.at || null,
      lps: opts.lps, tau: opts.tau, mouth: !!opts.mouth, artery: !!v,
      zone: opts.zone || (v === "neck" ? "neck" : v === "thigh" ? "legL" : v === "arm" ? "armL" : ""),
      site: opts.site || (opts.mouth ? "mouth" : (v || "")), exposed: opts.mouth ? true : undefined,
    });
  };
  // a wound at a fixed point (a body this file has no rig for: a crowd row)
  CBZ.goreBleedAt = function (x, y, z, opts) {
    if (!CBZ.scene) return null;
    opts = opts || NO_OPTS;
    return openWound(opts.actor || null, { x, y, z, lps: opts.lps, tau: opts.tau, site: "fixed", exposed: true });
  };
  CBZ.goreBleedList = function () { return WOUNDS; };
  /* CBZ.bleedOf(actor, out) — HOW HARD SOMEBODY BLEEDS, AND WHERE. Null when he
     does not; else out (or one shared record) with
       mlps   what leaves his skin now, ml/s, all his wounds together
              (a graze under 1, a round through a leg 5 to 10, a lost leg 25 and falling)
       x,y,z  the wound that gives the most, where it is this frame
       wet    that wound is under water
       n      how many wounds run
       left   the blood he still has, 1 = all of it
     The player is any of his actors, or CBZ.player. Nothing is allocated. */
  const BLEED_OUT = { mlps: 0, x: 0, y: 0, z: 0, wet: false, n: 0, left: 1 };
  CBZ.bleedOf = function (actor, out) {
    actor = who(actor);
    if (!actor) return null;
    out = out || BLEED_OUT;
    let sum = 0, top = 0, n = 0;
    for (let i = 0; i < WOUNDS.length; i++) {
      const w = WOUNDS[i];
      if (w.actor !== actor || w.mouth || !w.have || !(w.flow > 0.02)) continue;
      sum += w.flow; n++;
      if (w.flow > top) { top = w.flow; out.x = w.x; out.y = w.y; out.z = w.z; out.wet = !!w.wet; }
    }
    if (!n) return null;
    out.mlps = sum; out.n = n; out.left = bloodLeft(actor);
    return out;
  };

  /* THE BODY AS IT IS DRAWN. A rig's pivots (the hip groups, the neck group,
     the trunk group) are not where its flesh is: a chest-high point is
     nearer the hip pivots than the trunk's, and a lying man's hips-to-neck
     line is not his outline. So everything here is read off the DRAWN body
     meshes (the rig's skinSlots: torso, pelvis, collar, legs, shins, shoes,
     arms, forearms, hands, head): each is a capsule, its centre the middle of
     its geometry's box in the world, its axis the mesh's own long (local Y)
     axis, its half-length and half-width the box's, scaled as drawn. Read at
     most twice a second per body, into fixed arrays (BC_*). */
  const BC_MAX = 24;
  const BC_X = new Float32Array(BC_MAX), BC_Y = new Float32Array(BC_MAX), BC_Z = new Float32Array(BC_MAX);
  const BC_AX = new Float32Array(BC_MAX), BC_AY = new Float32Array(BC_MAX), BC_AZ = new Float32Array(BC_MAX);
  const BC_HL = new Float32Array(BC_MAX), BC_HW = new Float32Array(BC_MAX);
  const BC_M = new Array(BC_MAX).fill(null), BC_Z0 = new Array(BC_MAX).fill("");
  let bcN = 0, bcCh = null, bcT = -9;
  const BC_SLOTS = [["torso", "chest"], ["collar", "chest"], ["pelvis", "abdomen"], ["head", "head"],
    ["legs", "leg"], ["legsLower", "leg"], ["shoes", "leg"], ["arms", "arm"], ["armsLower", "arm"], ["hands", "arm"]];
  const _bcV = new THREE.Vector3();
  function bodyCaps(ch) {
    if (ch === bcCh && plumeClock - bcT < 0.5) return bcN;
    bcCh = ch; bcT = plumeClock; bcN = 0;
    const S = ch && ch.skinSlots;
    if (!S) return 0;
    for (let k = 0; k < BC_SLOTS.length; k++) {
      const L = S[BC_SLOTS[k][0]];
      if (!L) continue;
      for (let j = 0; j < L.length && bcN < BC_MAX; j++) {
        const m = L[j], g = m && m.geometry;
        if (!g || !m.parent || m.visible === false) continue;
        if (!g.boundingBox) g.computeBoundingBox();
        const bb = g.boundingBox;
        if (!bb) continue;
        m.updateWorldMatrix(true, false);
        const e = m.matrixWorld.elements;
        _bcV.set((bb.min.x + bb.max.x) * 0.5, (bb.min.y + bb.max.y) * 0.5, (bb.min.z + bb.max.z) * 0.5).applyMatrix4(m.matrixWorld);
        const sx = Math.hypot(e[0], e[1], e[2]), sy = Math.hypot(e[4], e[5], e[6]), sz = Math.hypot(e[8], e[9], e[10]);
        const i = bcN++;
        BC_X[i] = _bcV.x; BC_Y[i] = _bcV.y; BC_Z[i] = _bcV.z;
        BC_AX[i] = e[4] / (sy || 1); BC_AY[i] = e[5] / (sy || 1); BC_AZ[i] = e[6] / (sy || 1);
        BC_HL[i] = (bb.max.y - bb.min.y) * 0.5 * sy;
        BC_HW[i] = Math.max((bb.max.x - bb.min.x) * sx, (bb.max.z - bb.min.z) * sz) * 0.5;
        BC_M[i] = m;
        // which side a limb is: left meshes are listed first in every slot
        const z = BC_SLOTS[k][1];
        BC_Z0[i] = z === "leg" ? (j === 0 ? "legL" : "legR") : z === "arm" ? (j === 0 ? "armL" : "armR") : z;
      }
    }
    return bcN;
  }
  // distance from (x,y,z) to capsule i's axis segment, minus its half-width
  // (in 3-D for picking a part; on the floor plane for the outline)
  function capDist(i, x, y, z, flat) {
    let ax = BC_AX[i], ay = flat ? 0 : BC_AY[i], az = BC_AZ[i];
    let hl = BC_HL[i];
    if (flat) { const l = Math.hypot(ax, az); hl *= l; if (l > 1e-4) { ax /= l; az /= l; } else { ax = 0; az = 0; } }
    const dx = x - BC_X[i], dy = flat ? 0 : y - BC_Y[i], dz = z - BC_Z[i];
    let t = dx * ax + dy * ay + dz * az; t = t < -hl ? -hl : (t > hl ? hl : t);
    const qx = dx - ax * t, qy = dy - ay * t, qz = dz - az * t;
    return Math.sqrt(qx * qx + qy * qy + qz * qz) - BC_HW[i];
  }
  // a wound opened at (x,y,z) on this body: on the drawn part nearest it
  const _pl = new THREE.Vector3();
  function woundOn(actor, x, y, z, o) {
    const ch = actorChar(actor);
    const n = ch ? bodyCaps(ch) : 0;
    let best = -1, bd = Infinity;
    for (let i = 0; i < n; i++) { const d = capDist(i, x, y, z, false); if (d < bd) { bd = d; best = i; } }
    const node = best >= 0 ? BC_M[best] : null;
    if (node) { _pl.set(x, y, z); node.worldToLocal(_pl); }
    const zone = best >= 0 ? BC_Z0[best] : "";
    return openWound(actor, { node, local: node ? _pl : null, zone, site: o.site || zone, lps: o.lps, tau: o.tau, kill: !!o.kill });
  }
  // is this body already bleeding from a real hole (more than a split lip's
  // trickle: over 1 ml/s out through the skin)?
  function bleedsAlready(actor) {
    actor = who(actor);
    for (let i = 0; i < WOUNDS.length; i++) {
      const w = WOUNDS[i];
      if (w.actor === actor && !w.mouth && w.site !== "piece" && (w.vb ? (w.vb.rate || 0) * BODY_ML * w.ext > 1 : w.lps > 0.001)) return true;
    }
    return false;
  }
  // the bodies near a point (any game's lists, and the player)
  const BODY_LISTS = ["guards", "npcs", "cityPeds", "cityCops", "cityMedics", "bots"];
  function bodyNear(x, y, z, r, deadOnly) {
    let best = null, bd = r * r;
    for (let L = 0; L < BODY_LISTS.length; L++) {
      const list = CBZ[BODY_LISTS[L]];
      if (!list || !list.length) continue;
      for (let i = 0; i < list.length; i++) {
        const a = list[i];
        if (!a || a.culled || (deadOnly && !a.dead)) continue;
        const p = bodyPos(a);
        if (!p || Math.abs((p.y || 0) + 1 - y) > 1.6) continue;
        const d = (p.x - x) * (p.x - x) + (p.z - z) * (p.z - z);
        if (d < bd) { bd = d; best = a; }
      }
    }
    const P = CBZ.player;
    if (!deadOnly && P && P.pos && !P.dead) {
      const d = (P.pos.x - x) * (P.pos.x - x) + (P.pos.z - z) * (P.pos.z - z);
      if (d < bd && Math.abs((P.pos.y || 0) + 1 - y) < 1.6) best = P;
    }
    return best;
  }

  /* ============================================================
     BLOOD AT THE MOMENT OF A BLOW — CBZ.goreBlow(target, attacker, point, o).
     ------------------------------------------------------------
     A blow does not make blood appear. What can leave at the instant of
     impact is only blood that is already there to throw:
       • FLUNG: the wet film on his skin where the blow lands (a face already
         bleeding, the film over a split lip or brow) is thrown off in
         the direction of the blow, as a small fan of drops, more of it the
         harder the blow. A clean face throws nothing: the first punch that
         splits a lip throws nothing, because the blood is not out yet.
       • CAST-OFF: blood on the fist or the blade that swung (it picked some
         up off the last face it hit, or out of the last wound it went into)
         leaves it along the swing, a few drops.
       • A BLADE going in comes out wet: it carries ~0.5 ml out and loses part
         of it on the way out, and the rest on its next swing.
     Whether the blow OPENED anything (a split lip, nose, brow, scalp; a stab)
     is vitals.js's call, made before this runs (the caller's onLand); the
     wound it opened bleeds from the next frame (A WOUND BLEEDS).
     o: { dir {x,z} the blow's travel, dy (lift of the throw), force (~0..2),
          zone, blade, weapon }
  ============================================================ */
  const FLING_R = 0.22;                 // m: the wet surface a blow can take blood off round where it lands
  function handOf(a) {
    if (!a) return null;
    const o = a.isPlayer && CBZ.player ? CBZ.player : a;
    let H = o._gHand;
    if (!H) H = o._gHand = { ml: 0, blade: 0, t: plumeClock };
    // it dries and wipes off over half a minute or so
    const k = Math.exp(-(plumeClock - H.t) / 35);
    H.ml *= k; H.blade *= k; H.t = plumeClock;
    return H;
  }
  function flingFrom(w, px, py, pz, dx, dy, dz, F, lod) {
    const wet = w.exposed ? w.res : w.res * 0.05;        // soaked cloth gives little up
    const take = wet * Math.min(0.85, 0.3 + 0.35 * F);
    if (!(take > 0.015)) return 0;
    w.res -= w.exposed ? take : take * 20;
    if (w.res < 0) w.res = 0;
    const n = Math.max(1, Math.min(14, Math.round(take / 0.03 * lod)));
    const each = take / n;
    airCause = "flung";
    for (let i = 0; i < n; i++) {
      const v = cone(dx, dy, dz, 0.55);
      const sp = (1.4 + Math.random() * 2.6) * (0.6 + 0.5 * F);
      airDrop(px + (Math.random() - 0.5) * 0.04, py + (Math.random() - 0.5) * 0.04, pz + (Math.random() - 0.5) * 0.04,
        v.x * sp, v.y * sp, v.z * sp, dropR(each), 0, 0, 0, each);
    }
    airCause = "spray";
    WOUND_AUDIT.flungMl += take;
    return take;
  }
  // a blow at (px,py,pz) on `target` (or on whatever wounds are there, when
  // the body is not known): the wet blood within reach is flung along (dx,dy,dz)
  function flingAt(target, px, py, pz, dx, dy, dz, F, lod) {
    let got = 0;
    for (let i = 0; i < WOUNDS.length; i++) {
      const w = WOUNDS[i];
      if (!w.have || w.mouth || (target && w.actor !== target)) continue;
      const d2 = (w.x - px) * (w.x - px) + (w.y - py) * (w.y - py) + (w.z - pz) * (w.z - pz);
      // the face is one wet surface: a blow anywhere on it takes the film off it
      const r = w.zone === "head" ? FLING_R * 1.4 : FLING_R;
      if (d2 > r * r) continue;
      got += flingFrom(w, w.x, w.y, w.z, dx, dy, dz, F, lod);
    }
    return got;
  }
  let blowActor = null, blowT = -9, bladeKillActor = null, bladeKillT = -9;
  CBZ.goreBlow = function (target, attacker, point, o) {
    target = who(target);
    if (!CBZ.scene || !target) return;
    o = o || NO_OPTS;
    let dx = o.dir ? (+o.dir.x || 0) : (+o.dirX || 0), dz = o.dir ? (+o.dir.z || 0) : (+o.dirZ || 0);
    const hl = Math.hypot(dx, dz);
    if (hl > 1e-4) { dx /= hl; dz /= hl; } else { dx = 0; dz = 0; }
    const dy = o.dy != null ? o.dy : 0.3;
    // where it landed: the caller's contact, else the wound on the struck zone, else his face
    let px, py, pz, faceOnly = false;
    if (point && point.x != null) { px = point.x; py = point.y; pz = point.z; }
    else {
      let w = null;
      for (let i = 0; i < WOUNDS.length; i++) if (WOUNDS[i].actor === target && WOUNDS[i].have && (!o.zone || WOUNDS[i].zone === o.zone || (o.zone === "jaw" && WOUNDS[i].zone === "head"))) { w = WOUNDS[i]; break; }
      if (w) { px = w.x; py = w.y; pz = w.z; }
      else {
        // no contact point and nothing open where it landed: his face, but
        // only a blow that landed on the face can take blood off it
        const p = bodyPos(target); if (!p) return;
        px = p.x; py = (p.y || 0) + 1.55; pz = p.z;
        faceOnly = !!o.zone && o.zone !== "head" && o.zone !== "jaw";
      }
    }
    if (dist2Cam(px, pz) > 60 * 60 || seaWound(px, py, pz)) return;
    blowActor = target; blowT = plumeClock;
    const F = Math.max(0.2, Math.min(2, o.force != null ? +o.force : 0.7));
    const lod = airLod(px, pz);
    const H = attacker ? handOf(attacker) : null;
    // CAST-OFF of what was on the fist / blade before this blow, along the
    // swing's follow-through and back off it
    if (H) {
      const on = o.blade ? H.blade : H.ml;
      if (on > 0.03) {
        const thrown = castOff(px - dx * 0.12, py + 0.05, pz - dz * 0.12, -dx * 0.6, 0.8, -dz * 0.6, 2.2 + 1.2 * F, on * 0.5, lod);
        if (o.blade) H.blade -= thrown; else H.ml -= thrown;
        WOUND_AUDIT.castOffMl += thrown;
      }
    }
    // FLUNG off him where it landed
    const flung = faceOnly ? 0 : flingAt(target, px, py, pz, dx, dy, dz, F, lod);
    // what the fist or the blade carries away from this one
    if (H) {
      if (o.blade) {
        // the blade comes out wet, and loses part of it on the way out (unless
        // the kill this blade just made already threw that)
        const pick = 0.5 + 0.3 * Math.random();
        const killed = target === bladeKillActor && plumeClock - bladeKillT < 0.3;
        const lost = killed ? pick * 0.4 : castOff(px - dx * 0.05, py, pz - dz * 0.05, -dx, 0.3, -dz, 1.6, pick * 0.4, lod);
        H.blade += pick - lost;
        WOUND_AUDIT.castOffMl += lost;
      } else H.ml = Math.min(0.8, H.ml + flung * 0.3);
    }
  };
  // a blow was just resolved on this body (the kill that follows it in the same
  // instant throws nothing of its own: it is the same blow)
  function blowJustHit(a) { return !!a && a === blowActor && plumeClock - blowT < 0.3; }

  /* CBZ.goreBite(x, y, z, opts) — THE BITE ITSELF. Whoever calls gore at the
     jaw (predator.js's seize, creature combat's biteBlood) has already
     thrown what flies; a bite nobody sprayed for (a dog's, a tame animal's)
     throws what teeth tearing out of flesh throw: the blood on them,
     cast off along the way the wound faces as they let go. The wound itself
     bleeds from then on (wounds.js opens it: goreBleed). In the sea it is the
     cloud's gush.
     opts: { dir (world, out of the wound), amount 0.2..2, arterial } */
  CBZ.goreBite = function (x, y, z, opts) {
    if (!CBZ.scene) return;
    opts = opts || {};
    const d2 = dist2Cam(x, z);
    if (CBZ.camera && CBZ.camera.position && d2 > 70 * 70) return;
    const amt = Math.max(0.2, Math.min(2, opts.amount == null ? 0.8 : opts.amount));
    let dx = opts.dir ? (+opts.dir.x || 0) : 0, dy = opts.dir ? (+opts.dir.y || 0) : 0, dz = opts.dir ? (+opts.dir.z || 0) : 0;
    const dl = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dl > 1e-3) { dx /= dl; dy /= dl; dz /= dl; } else { dx = dy = dz = 0; }
    if (seaWound(x, y, z)) {
      _wdir.x = dx; _wdir.y = dy; _wdir.z = dz;
      CBZ.goreBloom(x, y, z, { amount: 0.5 + amt, arterial: !!opts.arterial, dir: dl > 1e-3 ? _wdir : null });
      return;
    }
    if (landBledHere(x, z)) return;
    noteLandBlood(x, z); noteSpray(x, z);
    biteBX = x; biteBZ = z; biteBT = plumeClock;
    const hl = Math.sqrt(dx * dx + dz * dz);
    castOff(x, y, z, hl > 1e-3 ? dx / hl : 0, 0.5, hl > 1e-3 ? dz / hl : 0, 1.4 + 0.8 * amt, 0.3 + 0.6 * amt,
      airLod(x, z) * (d2 > 40 * 40 ? 0.5 : 1));
  };
  // the land blood a kill or an impact threw at a spot: a bite there in the
  // same instant is the same event (see goreBite)
  let landBX = 1e9, landBZ = 0, landBT = -9;
  function noteLandBlood(x, z) { landBX = x; landBZ = z; landBT = plumeClock; }
  function landBledHere(x, z) { return plumeClock - landBT < 0.35 && Math.abs(x - landBX) < 1.2 && Math.abs(z - landBZ) < 1.2; }
  // and only a BITE's throw stands an impact's down
  let biteBX = 1e9, biteBZ = 0, biteBT = -9;
  function biteSprayedHere(x, z) { return plumeClock - biteBT < 0.35 && Math.abs(x - biteBX) < 1.2 && Math.abs(z - biteBZ) < 1.2; }

  /* where an animal's mouth is now (marine bodies, the canid kit, the
     generic jaw creature_combat keeps), for the blood on its jaws */
  const _mo = { x: 0, y: 0, z: 0, open: 0 };
  CBZ.goreMouthAt = function (a, out) {
    const g = a && a.group;
    if (!g) return false;
    try {
      if (g.userData && g.userData.marineBody && g.userData.aquaticMouth && CBZ.marineMouthWorld && CBZ.marineMouthWorld(g, "bite", _mo)) {
        out.x = _mo.x; out.y = _mo.y; out.z = _mo.z; return true;
      }
      const rig = g.userData && g.userData.canidRig;
      if (rig && CBZ.canid && CBZ.canid.mouthWorld) { CBZ.canid.mouthWorld(rig, _mo); out.x = _mo.x; out.y = _mo.y; out.z = _mo.z; return isFinite(_mo.x + _mo.y + _mo.z); }
      if (CBZ.creatureJawWorld) { const j = CBZ.creatureJawWorld(a); if (j) { out.x = j.x; out.y = j.y; out.z = j.z; return true; } }
    } catch (e) {}
    return false;
  };
  function updateChum(dt) {
    chumOut.length = 0;
    for (let i = chum.length - 1; i >= 0; i--) {
      const c = chum[i];
      c.ttl -= dt;
      if (c.dead || c.ttl <= 0) { chum.splice(i, 1); continue; }
      const x = cval(c.x), y = cval(c.y), z = cval(c.z);
      c.probeT -= dt;
      if (c.probeT <= 0) { c.probeT = 0.4; c.wet = inWater(x, y, z); }
      if (!c.wet) continue;                       // a bleeder on dry land is not chum
      const o = c.out;
      o.x = x; o.y = y; o.z = z;
      o.strength = c.rate * Math.min(1, c.ttl / 3);   // the trail thins as it runs out
      chumOut.push(o);
      /* THE TRAIL IS THE FLOW. A bleeder puts CHUM_LPS x rate^1.2 litres a
         second into the water (rate 1: an artery opened, 1.5 L/min), falling
         away as it runs out. While the wound sits inside the puff it is
         filling, that puff takes the blood and billows (one cloud, not a
         stack of them); when the body has moved out of it, or it is a few
         seconds old, a new puff starts where the wound is now. So a still
         bleeder grows a cloud and a moving one leaves a ribbon behind it that
         widens and thins, and the line of them IS the trail. They start a
         fifth of a metre apart and wider than that (round ten: started 0.45 m
         apart and smaller, they read as a dotted line of rings), each a
         different size and opening at its own rate, so the ribbon is one
         streak of uneven density, never a row of beads. */
      const flow = CHUM_LPS * Math.pow(c.rate, 1.2) * Math.min(1, c.ttl / 3);
      c.lit = (c.lit || 0) + flow * dt;
      c.acc += dt;
      const mx = c.px == null ? 0 : x - c.px, mz = c.pz == null ? 0 : z - c.pz;
      if (c.acc >= 0.25 || mx * mx + mz * mz > 0.2 * 0.2) {
        c.acc = 0;
        if (dist2Cam(x, z) < 90 * 90) {
          let k = puffIndex(c.pid);
          if (k >= 0) {
            const rr = puffR(k, P_T[k]);
            const ex = x - P_X[k], ey = y - P_Y[k], ez = z - P_Z[k];
            if (P_T[k] < 6 && ex * ex + ey * ey + ez * ez < rr * rr * 0.25) P_L[k] += c.lit * Math.exp(P_T[k] / L_TAU);
            else k = -1;
          }
          if (k < 0) {
            // (shed into the body's wake, not thrown as a jet: born small and
            // slow to open, so the line is dark at the wound and thins behind)
            c.pid = puff(x + (Math.random() - 0.5) * 0.24, y + (Math.random() - 0.5) * 0.12, z + (Math.random() - 0.5) * 0.24,
              0, 0, 0, c.lit, (0.15 + c.rate * 0.08) * (0.75 + Math.random() * 0.5), (0.12 + c.rate * 0.14) * (0.6 + Math.random() * 0.8),
              (0.004 + c.rate * 0.004) * (0.7 + Math.random() * 0.6), 20 + c.rate * 20 + Math.random() * 6, 0.3);
            c.px = x; c.pz = z;
          }
          PLUME_AUDIT.chumPuffs++; PLUME_AUDIT.chumLitres += c.lit;
        }
        // a bleeder near the top puts some of what it bleeds into the top
        // layer (most of it at the surface, none from 1.5 m down)
        const cd = seaY(x, z) - y;
        if (cd < 1.5) filmAdd(x, z, c.lit * 0.4 * (1 - Math.max(0, cd) / 1.5));
        c.lit = 0;
      }
    }
  }

  // PERMANENCE / population-pool recycle: when the gib pool is full, evict the
  // OLDEST gib that has LANDED and is FAR from the lens — never a fresh, in-air,
  // or on-screen piece (the GTA pattern: things vanish only off-camera).
  function recycleFarGib() {
    let k = -1, kd = -1;
    for (let i = 0; i < bits.length; i++) {
      const b = bits[i];
      if (b.kind !== "gib" || !b.landed) continue;
      if (offLens(b.m.position, 90)) { k = i; break; }
      // all of them in the picture: the farthest
      const d = dist2Cam(b.m.position.x, b.m.position.z); if (d > kd) { kd = d; k = i; }
    }
    if (k < 0) return false;
    rm(bits[k].m); bits.splice(k, 1); return true;
  }

  /* spawnBit — a SOLID piece in flight: a torn chunk (explosions only), a
     tooth, a skull fragment. Blood in the air is not a bit any more; it is
     THE AIRBORNE BLOOD's pool (airDrop / airMist). `kind` is
     kept in the signature for the callers, and is always "gib". */
  function spawnBit(x, y, z, vx, vy, vz, size, color, kind) {
    // Standing gibs are FADING debris now, not permanent evidence, so the pool
    // can be far smaller — a shootout can never leave a huge persistent pile.
    // With the debris law off (pre-pass revert) jail/survival keep the original
    // "true world" 520-gib budget.
    const city = debrisLaw();
    const real = realism();
    const cap = city ? (CBZ.qScale ? CBZ.qScale(45, 180) : 90) : (CBZ.qScale ? CBZ.qScale(260, 900) : 520);
    if (bits.length > cap) {
      // CITY gibs are fading debris: make room by recycling a far/old LANDED gib
      // instead of refusing to spawn the new piece.
      if (!(city && recycleFarGib())) return null;
    }
    const m = new THREE.Mesh(real ? chunk() : G_GIB, lambert(color));
    // gibs are lumpy with random proportions
    let hh = 0.06;
    if (city) {
      // rest-height: track the piece's half-Y so its BOTTOM rests on the road.
      const sy = size * (0.5 + Math.random());
      m.scale.set(size, sy, size * (0.7 + Math.random() * 0.6));
      hh = sy * 0.5;
    } else {
      m.scale.set(size, size * (0.5 + Math.random()), size * (0.7 + Math.random() * 0.6));
    }
    m.position.set(x, y, z); m.castShadow = false;
    scene().add(m);
    const rec = {
      m, vx, vy, vz, kind: "gib", mat: null,
      sx: (Math.random() - 0.5) * 18, sy: (Math.random() - 0.5) * 18, sz: (Math.random() - 0.5) * 18,
      landed: false, bled: false,
      baseScale: size, rad: hh,
      // sunk in water at spawn → the updater sinks it slowly with drag instead
      // of dropping it like a rock, and it blooms where it settles instead of
      // stamping a ground pool on the seabed. Always false on land.
      wet: wetEvent,
      // a landed chunk is short-lived debris that SHRINKS/SINKS to nothing (see
      // the updater) so the ground clears after combat.
      fade: city,
      // the coverage already down when this piece was thrown, + how much NEW
      // snow it takes to vanish under (see the SNOW BURIES BLOOD block)
      snow0: snowCover(), snowNeed: 0.26 + Math.random() * 0.24,
      life: city ? 5 + Math.random() * 4 : 7 + Math.random() * 6,
    };
    bits.push(rec);
    return rec;
  }

  // recycle the oldest pool that is FAR from the lens (never one underfoot).
  // With the debris law off, jail/survival keep the original drop-the-oldest shift.
  /* WHICH MARK GIVES UP ITS SLOT when the budget is full. It used to be the
     OLDEST mark near the lens, whatever it was: a pool still being fed from a
     body is old by the time a walking bleeder's drip trail and two exit
     sprays have filled the budget, so it was the one recycled, and the next
     pour from the same wound started a new pool from nothing. A headshot's
     pool that should be half a metre across at 45 s read as a fresh 10-20 cm
     patch. Now: a far mark first, then the smallest drop mark (the fine
     satellites of a spray, the oldest of them first), then the oldest pool
     nothing has fed for 20 s, and only then (nothing else left) the oldest
     of all. -> index into splats, or -1 */
  function splatVictim(slotted) {
    let drop = -1, minR = Infinity, dry = -1, farCorpse = -1, any = -1;
    for (let i = 0; i < splats.length; i++) {
      const s = splats[i];
      if (slotted && (s.slot == null || s.slot < 0)) continue;
      if (any < 0) any = i;
      const far = offLens(s.m.position, 90);
      if (far && !s.isCorpsePool) return i;
      if (far && s.isCorpsePool && farCorpse < 0) farCorpse = i;
      if (s.land !== "wet") { const g = s.grow || 0; if (g < minR * 0.8) { minR = g; drop = i; } }
      else if (!s.isCorpsePool && dry < 0 && s.t > 20) dry = i;
    }
    return drop >= 0 ? drop : dry >= 0 ? dry : farCorpse >= 0 ? farCorpse : any;
  }
  function recycleFarSplat() {
    // Never blindly shift() splats[0] (which can delete an active blood pool right
    // under the player and cause it to visually reset!). Always pick a safe victim.
    const i = splatVictim(false);
    if (i >= 0) freeSlick(splats.splice(i, 1)[0]);
  }
  // ============================================================
  //  GROUND DECALS FOLLOW THE GROUND  (CBZ.CONFIG.GORE_SLOPE_DECALS, default on)
  //
  //  OWNER-FILMED, disaster island: "if you're on the mountain it shows FLATS
  //  that FLOAT." Every ground decal in this file was stamped with a hard
  //  `rotation.x = -PI/2` — a horizontal disc — and seated at floorAt(x,z).
  //  That is right on a street and WRONG on terrain: the survival island's
  //  refuge mountain is a 26 m cone over a 36 m radius (world/disaster_arena.js
  //  — about 36 degrees), so a 2 m pool laid flat on it hangs its uphill edge
  //  1.4 m in the air and buries the downhill edge in the hill. What you see is
  //  a red plate floating on the hillside, which is exactly the report.
  //
  //  The fix is geometric, not cosmetic: sample the LOCAL SURFACE NORMAL out of
  //  the same floorAt() field every body in the game already stands on, align
  //  the decal's plane to it, and seat it a few centimetres ALONG that normal.
  //  Flat ground gives n = (0,1,0), whose minimal rotation from the plane's
  //  local +Z is exactly the old `rotation.x = -PI/2` — so streets, roads, jail
  //  floors and the ocean slick are byte-identical, and only terrain changes.
  //
  //  And blood on a slope does not sit where it landed: a pool slides down
  //  the fall line as it grows and draws out along it, and past STEEP what
  //  the slope will not hold leaves as a run (BLOOD COLLECTS WHERE IT LANDS,
  //  glShape), drawn with the run-over streak record.
  //
  //  COST: two extra floorAt() samples per decal SPAWN. The gradient is memoised
  //  on a 4 m grid for one frame — the droplet layer stamps ~20 splats per kill
  //  within a couple of metres of one another, so it is ~one sample per kill.
  //  The HEIGHT is never cached (it moves 3 m across one mountain cell); only
  //  the slowly-varying gradient is.
  // ============================================================
  if (CFG.GORE_SLOPE_DECALS == null) CFG.GORE_SLOPE_DECALS = true;
  function slopeOn() { return CBZ.CONFIG.GORE_SLOPE_DECALS !== false; }
  const STEEP = 0.42;              // rise/run past which blood runs instead of pooling
  const FLATISH = 0.025;           // below this the old flat path runs, untouched
  const SLOPE_CELL = 4;            // metres per memo cell
  const slopeMemo = new Map();
  const _V_Z = new THREE.Vector3(0, 0, 1);
  const _V_N = new THREE.Vector3();
  // dH/dx, dH/dz and the unit normal at (x,z). Step-aware centered stencil:
  // Gang City streetkit kerbs (13 cm road->sidewalk steps) are vertical drops,
  // not hillsides — reject single-sided height jumps so kerbside blood pools
  // lie flat on their slab instead of tilting, hovering 5 cm, and sliding off.
  function groundGrad(x, z) {
    const key = (Math.floor(x / SLOPE_CELL) + 8192) * 65536 + (Math.floor(z / SLOPE_CELL) + 8192);
    let s = slopeMemo.get(key);
    if (s) return s;
    const e = 0.55, h0 = floorAt(x, z);
    const hxp = floorAt(x + e, z), hxm = floorAt(x - e, z);
    const hzp = floorAt(x, z + e), hzm = floorAt(x, z - e);
    const dxp = hxp - h0, dxm = h0 - hxm;
    const dzp = hzp - h0, dzm = h0 - hzm;
    const STEP_CUT = 0.055;
    let stepped = false;
    let gx = 0, gz = 0;
    if (Math.abs(dxp) > STEP_CUT && Math.abs(dxm) < 0.025) { gx = dxm / e; stepped = true; }
    else if (Math.abs(dxm) > STEP_CUT && Math.abs(dxp) < 0.025) { gx = dxp / e; stepped = true; }
    else if (Math.abs(dxp - dxm) > STEP_CUT * 1.4) { gx = 0; stepped = true; }
    else gx = (hxp - hxm) / (2 * e);
    if (Math.abs(dzp) > STEP_CUT && Math.abs(dzm) < 0.025) { gz = dzm / e; stepped = true; }
    else if (Math.abs(dzm) > STEP_CUT && Math.abs(dzp) < 0.025) { gz = dzp / e; stepped = true; }
    else if (Math.abs(dzp - dzm) > STEP_CUT * 1.4) { gz = 0; stepped = true; }
    else gz = (hzp - hzm) / (2 * e);
    if (!isFinite(gx)) gx = 0; if (!isFinite(gz)) gz = 0;
    const g2 = Math.hypot(gx, gz);
    if (g2 > 1.4) { gx *= 1.4 / g2; gz *= 1.4 / g2; }
    const inv = 1 / Math.sqrt(gx * gx + gz * gz + 1);
    s = { gx, gz, nx: -gx * inv, ny: inv, nz: -gz * inv, grade: Math.min(g2, 1.4), stepped };
    if (!stepped && slopeMemo.size < 96) slopeMemo.set(key, s);
    return s;
  }
  // lay a plane decal ON the surface at (x,z), spun by `spin` about its own
  // normal and lifted `lift` clear of it. `s` may be null → the original flat
  // stamp, byte for byte.
  function seatDecal(m, x, z, spin, lift, s) {
    if (!s || s.grade < FLATISH) {
      m.rotation.set(-Math.PI / 2, 0, spin);
      m.position.set(x, decalFloorAt(x, z) + lift, z);
      return;
    }
    m.quaternion.setFromUnitVectors(_V_Z, _V_N.set(s.nx, s.ny, s.nz));
    m.rotateZ(spin);                                     // local +Z is the normal now
    m.position.set(x + s.nx * lift, decalFloorAt(x, z) + s.ny * lift, z + s.nz * lift);
  }
  // A DECAL SEATS ON THE DRAWN GROUND, NOT ON THE WALKABLE FLOOR.
  //  floorAt() is 0 all across the flat city, but the city DRAWS its ground as
  //  a stack of slabs on top of that zero — roads at 0.040/0.065, the block
  //  sidewalk slab at 0.08, lot pads at 0.10 (city/world.js groundDecalY).
  //  A pool stamped at floorAt()+0.05 therefore cleared the asphalt and showed
  //  on the road, but sat 3 cm UNDER the sidewalk and was swallowed by it: land
  //  a fall from a tower on the kerb and you bled invisibly. Ask the city where
  //  its ground is actually drawn; every other mode still answers floorAt.
  //  NOTE the gradient in groundGrad() deliberately keeps sampling floorAt —
  //  the 2 cm slab steps are kerb edges, not slopes, and reading them as
  //  gradient would tip every pool at a block edge onto its side.
  //
  //  A FLOOR IS GROUND TOO. (OWNER, President mode: "blood doesn't show
  //  because the floor is a tiny bit over the ground.") Every shell pours a
  //  foundation slab whose top is 0.14 (buildings.js), the helipad deck is a
  //  0.15 slab, a stage is a riser, an upper storey is a slab 4 m up: all
  //  CBZ.platforms, the surface the player, every ped and every body
  //  (grapple.js, bodyfall.js, ragdoll.js) already stand on through
  //  CBZ.groundAt. This asked only the terrain, so every pool, drop mark and
  //  gib on a floor was laid UNDER the slab it lay on, and on an upper floor
  //  fell to the street. It asks the same platform-aware ground now, from
  //  the height the blood is at (fromY, else the event's seatY): the slab
  //  you are on, never the one above you. `solids` (a falling drop, a slug)
  //  also lands on the top of a solid it falls onto (CBZ.walkGroundAt: a
  //  crate, a table, a step), which a pool spreading from a body must not.
  //  FLOOR_FINISH: an interior's finish (fitout.js: boards, tile, carpet) is
  //  laid up to ~1.8 cm proud of the slab top it stands on.
  const FLOOR_FINISH = 0.012;
  // (seatY: declared at the top of the file)
  function decalFloorAt(x, z, fromY, solids) {
    const A = cityMode() && CBZ.city ? CBZ.city.arena : null;
    let g = NaN;
    if (A && A.groundDecalY) g = +A.groundDecalY(x, z);
    if (!isFinite(g)) g = floorAt(x, z);
    // Airfield aprons/runways draw their concrete plane at ap.y + 0.03 above
    // island terrain (airport_kit.js); seat blood on top of that drawn slab.
    const AP = CBZ.airports;
    if (AP && AP.length) {
      for (let i = 0; i < AP.length; i++) {
        const ap = AP[i], b = ap && ap.bounds;
        if (b && x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) {
          const ay = (ap.y || 0) + 0.03;
          if (ay > g) g = ay;
          break;
        }
      }
    }
    const fy = fromY != null ? fromY : seatY;
    const Q = (solids || (fromY == null && seatSolid)) && fy != null && CBZ.walkGroundAt ? CBZ.walkGroundAt : CBZ.groundAt;
    if (Q) {
      let s = NaN;
      try { s = +Q(x, z, fy == null ? undefined : fy); } catch (e) { s = NaN; }
      if (isFinite(s) && s > g + 0.004) return s + FLOOR_FINISH;
    }
    return g;
  }

  // the land decal budget (read live; the quality tier can move mid-run)
  function landCap() { return CBZ.qScale ? CBZ.qScale(360, CBZ.isMobileDevice ? 560 : 1400) : 720; }
  // the wall/top mark budget: past it the farthest wall mark gives up its slot
  function wallCap() { return Math.round(CBZ.qScale ? CBZ.qScale(200, CBZ.isMobileDevice ? 440 : 1400) : 600); }

  /* BLOOD UNDER THE SEA IS NOT A STAIN ON THE SEA FLOOR. (Shark Sim: the
     automatic bite kills a wader in the clear shallows.) A wader's wound is
     in the air, so the dry branch runs: pools under the body, impact
     splats, the drops that reach the bottom between their water checks, a
     bleeding body's pools, a smear dragged into the sea. Every one of those
     was stamped on the sand the sea stands on and drawn through the clear
     water until the wash took it a frame or two later. Blood that reaches
     ground under standing water is IN the water: a pool, an impact or a
     smear becomes a cloud over the spot (and, that close to the top, the
     film over it); a droplet becomes a wisp. Every ground and wall mark asks
     first. The swash band above mean sea level keeps its marks: a wave
     running over the sand takes them (GORE_SWASH). */
  const SEA_FLOOR_MIN = 0.03;      // m of standing water (mean column) that makes ground sea floor
  const SEA_AUDIT = { pools: 0, drops: 0, smearsCut: 0, wall: 0 };
  /* ONLY A WORLD WITH A SEA HAS A SEA FLOOR. The prison, the arenas and the
     city are stacked on one plane (escape z~0, the islands z~600, the city
     z~-700), and the water queries are the CITY's: at the prison's
     coordinates they answer for the city's own water there. Asked
     "anywhere", they put a few centimetres of sea over the prison yard, and
     a jail corpse laid about half its marks "into the water" (53 ground
     marks where main lays 96 on the same tree). So the islands and the city
     route blood into their sea and nothing else does: in the prison, ground
     is ground, exactly as on main. And in the city only the SEA counts: a
     street under rain or a surge keeps its stain (the wash below takes it,
     as it always has); a cloud "in" five centimetres of rainwater is drawn
     under the road. */
  function seaWorld() {
    // the water stack's own "is there a body of water in this world"
    // (world/water_survival.js), or what it says when that file is absent
    if (typeof CBZ.waterModeOn === "function") { try { return !!CBZ.waterModeOn(); } catch (e) { return false; } }
    const g = CBZ.game;
    return !!g && (cityMode() || !!(CBZ.islandModeOn && CBZ.islandModeOn(g.mode)));
  }
  // the city's open water at (x, z), not what stands on its land
  function citySeaColumn(x, z) {
    if (!CBZ.cityWaterAt || !CBZ.cityWaterAt(x, z)) return false;
    const W = CBZ.waterField;
    if (W && typeof W.coastAt === "function") { const s = +W.coastAt(x, z); if (isFinite(s) && s >= 0) return false; }
    return true;
  }
  // this world's sea at (x, z): the islands' is everywhere they say water,
  // the city's is its open water, and nothing else has one
  function seaColumn(x, z) {
    if (!waterOn() || !seaWorld()) return false;
    try { return cityMode() ? citySeaColumn(x, z) : true; } catch (e) { return false; }
  }
  // a wound in this world's water (the bleeder's and a bite's own test; the
  // kill path keeps main's woundInWater, untouched). Any water the world has,
  // a flooded street with a bull shark in it included: only the marks a
  // street keeps under rain are the sea's business above
  function seaWound(x, y, z) { return waterOn() && seaWorld() && woundInWater(x, y, z); }
  // metres of standing water over where a ground mark at (x, z) would be
  // seated, 0 on dry ground (or on a deck, a crate, a step above the water)
  function seaFloorDepth(x, z) {
    if (!waterOn() || !seaWorld()) return 0;
    try {
      // the islands: the mean column over the ground (the same reading the
      // wash takes, so a wave's crest never decides it), minus anything a
      // mark would be seated on above that ground
      if (!cityMode()) {
        if (!CBZ.survFloodDepthMeanAt) return 0;
        const d = +CBZ.survFloodDepthMeanAt(x, z);
        if (!(d > SEA_FLOOR_MIN)) return 0;
        const bed = CBZ.survSeaBedYAt ? +CBZ.survSeaBedYAt(x, z) : floorAt(x, z);
        const over = (isFinite(bed) ? bed : floorAt(x, z)) + d - decalFloorAt(x, z);
        return over > SEA_FLOOR_MIN ? over : 0;
      }
      // the city: its floor under its sea is a flat 0 nobody draws, so on
      // the open water anything not standing on a solid is in the water
      if (!citySeaColumn(x, z)) return 0;
      const g = floorAt(x, z), seat = decalFloorAt(x, z);
      if (seat <= g + 0.02) {
        const d = CBZ.cityWaterDepthAt ? +CBZ.cityWaterDepthAt(x, z) : 1;
        return isFinite(d) && d > SEA_FLOOR_MIN ? d : 1;
      }
      const w = submRaw(x, seat, z);
      return w !== DRY && w > SEA_FLOOR_MIN ? w : 0;
    } catch (e) {}
    return 0;
  }
  // what the mark would have been, in the water instead
  function bleedIntoSea(x, z, depth, kind, size) {
    const y = decalFloorAt(x, z) + Math.min(0.3, depth * 0.5);
    if (kind === "dot" || kind === "drop" || size < 0.12) {
      SEA_AUDIT.drops++;
      puffFromBit(x, y, z, 0, 0, 0, size, false);
      return;
    }
    SEA_AUDIT.pools++;
    CBZ.goreBloom(x, y, z, { amount: Math.max(0.3, Math.min(3, size * 0.8)) });
  }
  // out of instance slots (walls + ground together): give up the oldest mark,
  // far ones first, and take its slot. Water slicks never hold a slot.
  function claimLand() {
    let c = ldAlloc();
    if (c) return c;
    const pick = splatVictim(true);
    if (pick >= 0) freeSlick(splats.splice(pick, 1)[0]);
    else if (walls.length) ldRelease(walls.shift());
    return ldAlloc();
  }
  // a mark's seat height: flush on a flat floor (polygonOffset does the rest);
  // on terrain a flat quad spans a curved hill, so it keeps the old clearance.
  function landLift(s) { return s && s.grade >= FLATISH ? 0.05 : 0.015; }
  // CLIP GROUND BLOOD AT LEDGES, CURBS, ROOFS, STEPS & PIERS.
  // A ground pool, drop or smear near a rooftop edge, raised platform, step,
  // sidewalk curb or pier would otherwise overhang empty air. Probe the 4
  // cardinal extents against expected slope height: on flat/continuous terrain
  // nothing drops and aCell.w stays 0; when any edge drops > 8 cm (or hits
  // open water), binary-search the exact ledge and clip via LD_FS (aCell.w = 2).
  // It leaves in STOP how far it got each way (-x +x -z +z), and by what it was
  // stopped: 0 nothing, 1 something that stands up (a kerb, a wall), 2 an edge.
  const STOP = { d: [0, 0, 0, 0], k: [0, 0, 0, 0], h: [0, 0, 0, 0] };
  const WAY = [[-1, 0], [1, 0], [0, -1], [0, 1]];
  function clipGroundSlot(slot, cx, cz, cy, radX, radZ, s, pool) {
    STOP.k[0] = STOP.k[1] = STOP.k[2] = STOP.k[3] = 0;
    if (!ldCell || !ldClipA || slot < 0) return;
    const rx = Math.max(0.06, Math.abs(radX)), rz = Math.max(0.06, Math.abs(radZ));
    if (rx < 0.08 && rz < 0.08) return;
    const flat = !s || s.grade < FLATISH;
    const gx = flat ? 0 : s.gx, gz = flat ? 0 : s.gz, tol = flat ? 0.045 : 0.085;
    let kind = 0, low = 0;
    const bad = function (px, pz) {
      const exp = cy + gx * (px - cx) + gz * (pz - cz), h = decalFloorAt(px, pz, exp + 0.14, true);
      kind = 2; low = h;
      if (!isFinite(h)) return true;
      if (exp - h > tol) return true;
      if (flat && h - exp > tol) { kind = 1; return true; }
      return seaFloorDepth(px, pz) > 0;
    };
    let any = false;
    for (let w = 0; w < 4; w++) {
      const dx = WAY[w][0], dz = WAY[w][1];
      let span = dx ? rx : rz, lo = 0, hi = span, k = 0;
      // a wall across the way: blood comes up to it and goes along it
      if (pool && span > 0.1) {
        const h = sweepHit(cx, cy + 0.07, cz, cx + dx * span, cy + 0.07 + (gx * dx + gz * dz) * span, cz + dz * span);
        if (h && h.a1 - h.a0 > 0.4) { k = 1; hi = lo = span = Math.max(0.03, h.t); }
      }
      for (let d = Math.min(0.2, span); ; d = Math.min(span, d + 0.25)) {
        if (bad(cx + dx * d, cz + dz * d)) {
          hi = d; lo = Math.max(0, d - 0.25); k = kind; let lh = low;
          for (let i = 0; i < 5; i++) { const mid = (lo + hi) * 0.5; if (bad(cx + dx * mid, cz + dz * mid)) { hi = mid; k = kind; lh = low; } else lo = mid; }
          STOP.h[w] = lh; lo = Math.max(0.015, lo - 0.008); break;
        }
        if (d >= span - 1e-4) break;
      }
      STOP.k[w] = k; STOP.d[w] = k ? lo : span;
      if (k) any = true;
    }
    const was = ldCell.array[slot * 4 + 3];
    if (!any) {
      if (was !== 0) { ldCell.array[slot * 4 + 3] = 0; ldClip(slot, -1e4, 1e4, -1e4, 1e4); }
      return;
    }
    ldCell.array[slot * 4 + 3] = 2;
    const D = STOP.d, K = STOP.k;
    ldClip(slot, K[0] ? -D[0] : -1e4, K[1] ? D[1] : 1e4, K[2] ? -D[2] : -1e4, K[3] ? D[3] : 1e4);
  }

  /* spawnSplat(x, z, grow, color, linger, o) — one ground mark. `grow` is its
     RADIUS in metres. o.kind picks the shape:
       "wet"   blood lying in a spot that is being fed (BLOOD COLLECTS WHERE IT
               LANDS): drawn at once at the size its volume covers, and made
               bigger by the ledger as more arrives (glShape), never by a clock
       "drop"  a droplet that landed at an angle: tail toward o.dir, stretched
               by o.elong (= 1 / sin(impact angle))
       "dot"   a droplet that fell straight down (default)
     `color` and `linger` are ignored: the shade is the blood's age and depth. */
  function spawnSplat(x, z, grow, color, linger, o) {
    o = o || NO_OPTS;
    const kind = o.kind || "dot";
    const sea = seaFloorDepth(x, z);
    if (sea > 0) { bleedIntoSea(x, z, sea, kind === "wet" && grow < 0.12 ? "dot" : kind, grow); return null; }
    if (splats.length > landCap()) recycleFarSplat();
    const s = slopeOn() ? groundGrad(x, z) : null;
    const g = grow;
    const c = claimLand();
    if (!c) return null;
    const m = c.m;
    const near = dist2Cam(x, z) < 24 * 24;
    const hasDir = o.dirX != null && (o.dirX || o.dirZ);
    let cell, sx, sy, spin = o.spin != null ? o.spin : Math.random() * 6.28, growT, grow0, dryT, thick, thrEnd, hold, fade, rim;
    if (kind === "wet") {
      // the field's edge sits at ~0.58 of the half-quad, so the quad is 3.45x
      // the radius; satellites reach a little past it. No growth clock: the
      // shape is its volume's, and the ledger rewrites it as volume arrives.
      cell = CELL_POOL; spin = o.spin != null ? o.spin : 0;
      sy = g * 3.45 * (o.elong || 1); sx = g * 3.45;
      growT = 0; grow0 = 1; dryT = 70 + Math.random() * 20; thick = 1; thrEnd = POOL_THR;
      hold = near ? 120 : 40; fade = 16; rim = 0.29;
    } else {
      // a droplet's mark, `2g` across; an angled one is longer than it is wide
      // by 1/sin(angle) and throws its tail the way it was going. The cells'
      // shapes in their quads (the atlas spans -1..1 across a quad): the DOT's
      // edge sits at 0.46 of the half-quad, so it is 0.46 of the quad across;
      // the DROP's body is 0.3 of the quad wide and 0.33 of it long (faceMark
      // sizes a wall mark the same way). This divided by twice those, so every
      // floor drop was drawn at half its width: a quarter of its area.
      const drop = kind === "drop" && hasDir;
      cell = drop ? CELL_DROP : CELL_DOT;
      sx = (g * 2) / (drop ? 0.3 : 0.46);
      sy = drop ? (g * 2) * Math.max(1, Math.min(3.4, o.elong || 1)) / 0.33 : sx;
      if (drop) spin = Math.atan2(-o.dirX, -o.dirZ);
      if (Math.random() < 0.5) sx = -sx;                   // mirror: satellites either side
      growT = 0.08; grow0 = 0.35; dryT = 5 + Math.random() * 5; thick = 0.55; thrEnd = 0.1;
      // dried blood stays where it fell; only the decal budget gives a mark up
      hold = near ? 180 : 60; fade = 12; rim = 0.2;
    }
    seatDecal(m, x, z, spin, landLift(s), s);
    m.scale.set(sx, sy, 1);
    ldWrite(c.slot, m, cell, 0, growT, dryT, grow0, thick, thrEnd, 1, 0);
    const soak = soilAt(x, z, m.position.y);
    ldGround(c.slot, kind === "wet" ? 1 + soak : -soak);
    clipGroundSlot(c.slot, x, z, m.position.y - landLift(s), Math.max(Math.abs(sx), Math.abs(sy)) * 0.5, Math.max(Math.abs(sx), Math.abs(sy)) * 0.5, s, kind === "wet");
    const rec = {
      m, slot: c.slot, land: kind, t: 0, grow: g, max: g, hold, fade, rim, spin, soak,
      // snow that falls FROM NOW buries it; a big pool takes more of it than a
      // droplet mark, and the jitter is what makes a field go under raggedly.
      snow0: snowCover(), snowNeed: 0.22 + Math.min(0.30, g * 0.12) + Math.random() * 0.22,
    };
    splats.push(rec);
    return rec;
  }
  /* WHAT LIES UNDER IT. Earth, lawn and sand drink blood: the patch is smaller,
     dull, broken up by the blades and gone brown sooner; a street and a floor
     hold it. Asked once for each two metres of ground: of the picture of the
     lots, else of the drawn surface under it (systems/surfacehit.js). */
  const soilMemo = new Map();
  function soilAt(x, z, y) {
    const key = Math.floor(x / 2) + "," + Math.floor(z / 2) + "," + Math.round(y / 2);
    let k = soilMemo.get(key);
    if (k != null) return k;
    k = 0;
    const g = floorAt(x, z), field = CBZ.battleGround && CBZ.battleGround.surface ? CBZ.battleGround.surface() : null;
    if (field) k = y > g + 0.35 ? 0 : field === "sand" ? 1 : /concrete|asphalt|street|deck|rock|ice|stone/.test(field) ? 0 : 0.85;     // (NPC War knows its own ground)
    else if (!(y > g + 0.35)) {                                 // (a storey, a deck, a crate: none of them drinks)
      let w = null, h = null;
      try { w = CBZ.cityGround && CBZ.cityGround.surfaceAt ? CBZ.cityGround.surfaceAt(x, z) : null; } catch (e) { w = null; }
      try { h = CBZ.surfaceHit && CBZ.surfaceHitKind ? CBZ.surfaceHit(x, y + 0.35, z, 0, -1, 0, 0.8, true) : null; } catch (e) { h = null; }
      const kind = h ? CBZ.surfaceHitKind(h) : null;
      if (kind) k = kind === "dirt" ? 0.85 : kind === "sand" ? 1 : 0;
      else if (w) k = Math.min(1, w.grass + w.earth);
      else if (survMode() || sharkMode()) k = y > g + 0.05 ? 0 : 0.85;
    }
    if (soilMemo.size > 400) soilMemo.clear();
    soilMemo.set(key, k);
    return k;
  }
  // reused option records (no allocation per mark)
  const NO_OPTS = {};
  const _dropO = { kind: "drop", dirX: 0, dirZ: 0, elong: 1 };
  const _wetO = { kind: "wet", spin: 0, elong: 1 };

  /* ============================================================
     BLOOD COLLECTS WHERE IT LANDS.
     ------------------------------------------------------------
     Every drop that reaches the floor, and every pour off a body lying on it,
     arrives here with its volume (ml). The floor keeps a ledger of the wet
     spots on it (GL): where each is, how much blood is in it, how long since
     it was last fed.
       • an arrival that lands on a spot still wet (inside its edge, or
         touching it) JOINS it: the spot's blood is the sum, and its centre
         moves toward where the blood comes in, weighted by volume. No new
         mark, no new slot.
       • otherwise a drop lays its own mark (sized by its impact: markD) and
         becomes a spot of its own; a pour starts a pool.
       • a spot that has been joined is a POOL: drawn at the area its volume
         covers on a sealed floor, a film FILM_H deep (area = volume / depth:
         10 ml ~ 9 cm across, 100 ml ~ 29 cm, 1 L ~ 92 cm), and redrawn bigger
         as more arrives. It grows at the rate blood reaches it and stops when
         that stops; it dries from its last feed.
       • on a slope a pool slides down the fall line as it grows and draws
         out along it (groundGrad); past STEEP, what the slope will not hold
         leaves as a run (spawnStreak) for every ~150 ml it takes in.
     So a man dripping where he stands makes one spot that becomes a pool, a
     man bleeding on the floor makes a pool that comes out from under his
     outline beside the wound and grows away from him (edgePour), a
     walking man makes a line of separate drops, and a hundred drops into one
     pool cost one slot, not a hundred.
  ============================================================ */
  // m: the depth blood spreads to on a flat sealed floor. One depth for every
  // floor: nothing in the world says cheaply whether a spot is sealed
  // concrete or the yard's dirt (where some would soak in: a smaller, darker
  // patch), so dirt is drawn as concrete for now.
  const FILM_H = 0.0015;
  const M2_PER_ML = 1e-6 / FILM_H;     // floor one millilitre covers (~6.7 cm^2)
  const GL_MAX = 512;
  const GL = [];
  for (let i = 0; i < GL_MAX; i++) GL.push({ on: false, pool: false, x: 0, y: 0, z: 0, cx: 0, cz: 0, v: 0, r: 0, k: 1,
    rec: null, t0: 0, tf: 0, dryAt: 0, wetAdd: 0, run: 0, edge: false, ax: 0, az: 0, enx: 0, enz: 1, ro: 0, corpsePool: false, actor: null, stop: false, ax2: 1, az2: 1, edgeW: -1, edgeD: 0, edgeY: 0 });
  const GROUND_AUDIT = { landedMl: 0, joined: 0, marks: 0, pools: 0, promoted: 0, pouredMl: 0, resized: 0, unseenMl: 0, runs: 0 };
  /* Every drop that lands asks which wet spot it touches: 512 records behind
     three pointers each, for every drop, was the dearest thing a wound did.
     Their places and sizes stand side by side here (r < 0: nothing there). */
  const GLX = new Float32Array(GL_MAX), GLZ = new Float32Array(GL_MAX), GLR = new Float32Array(GL_MAX).fill(-1);
  let glHi = 0;
  for (let i = 0; i < GL_MAX; i++) GL[i].i = i;
  const GONE = {};      // whose pool it was, once he is out of the world: still nobody else's, and he is let go of
  let goneT = 0;
  function glLetGo() { for (let i = 0; i < glHi; i++) { const e = GL[i]; if (e.actor && e.actor.culled) e.actor = GONE; } }
  function glPut(e) { const i = e.i; GLX[i] = e.cx; GLZ[i] = e.cz; GLR[i] = e.on ? e.r * e.k : -1; if (e.on && i >= glHi) glHi = i + 1; }
  function glOff(e) { e.on = false; e.rec = null; GLR[e.i] = -1; glDetach(e); }
  // (earth takes in most of what it is given: the same blood reaches half as far)
  function rDrunk(e) { return rOfMl(e.v) * (1 - (e.corpsePool ? 0.12 : 0.32) * ((e.rec && e.rec.soak) || 0)); }
  function rOfMl(ml) { return Math.sqrt(Math.max(0, ml) * M2_PER_ML / Math.PI); }
  function glLive(e) { return e.on && e.rec && e.rec.slot >= 0; }
  function glWet(e) { return plumeClock - e.tf < (e.pool ? 150 : 30) * (e.rec && e.rec.soak > 0.4 ? 0.3 : 1); }
  function glDetach(e) {
    if (e.actor && e.actor._corpsePool === e) e.actor._corpsePool = null;
    e.actor = null; e.corpsePool = false; e.wetAdd = 0; e.stop = false; e.ax2 = e.az2 = 1; e.edgeW = -1;
  }
  // the wet spot an arrival at (x,y,z) reaching `reach` touches
  // (a hole this near a pool's rim runs into it)
  function poolReaches(e, x, z) { const dx = x - e.cx, dz = z - e.cz, R = e.r * e.k + 0.22; return dx * dx + dz * dz < R * R; }
  function glFind(x, y, z, reach, corpseActor) {
    const cp = corpseActor && corpseActor._corpsePool;
    if (cp && cp.on && glLive(cp) && Math.abs(cp.y - y) <= 0.35 && poolReaches(cp, x, z)) return cp;
    let best = null, bd = Infinity;
    const extra = corpseActor ? 0.22 : 0;
    for (let i = 0; i < glHi; i++) {
      const gr = GLR[i]; if (gr < 0) continue;
      const gx = x - GLX[i], gz = z - GLZ[i], gR = gr + reach + extra;
      if (gx * gx + gz * gz >= gR * gR) continue;
      const e = GL[i];
      if (!glLive(e)) { glOff(e); continue; }
      if ((!corpseActor && !glWet(e)) || Math.abs(e.y - y) > (corpseActor ? 0.3 : 0.2)) continue;
      if (corpseActor && !e.pool) continue;
      // Don't hijack another corpse's owned pool if searching for a specific corpse
      if (corpseActor && e.actor && e.actor !== corpseActor) continue;
      const dx = x - e.cx, dz = z - e.cz, R = e.r * e.k + reach + extra, d2 = dx * dx + dz * dz;
      if (d2 < R * R && d2 < bd) { bd = d2; best = e; }
    }
    return best;
  }
  // a free ledger entry, NEVER stealing a live corpse pool when any droplet or
  // non-corpse mark can be recycled instead (old glEntry overwrote live corpse
  // pools once 192 spray drops landed, resetting the pool back to 0 ml!).
  function glEntry() {
    let dropPick = null, dropOld = Infinity;
    let poolPick = null, poolOld = Infinity;
    let farCorpse = null, farD2 = -1;
    let anyPick = GL[0], anyOld = Infinity;
    for (let i = 0; i < GL_MAX; i++) {
      const e = GL[i];
      if (!e.on || !glLive(e)) { glOff(e); return e; }
      if (!e.pool) {
        if (e.tf < dropOld) { dropOld = e.tf; dropPick = e; }
      } else if (!e.corpsePool) {
        if (e.tf < poolOld) { poolOld = e.tf; poolPick = e; }
      } else {
        const d2 = dist2Cam(e.cx, e.cz);
        if (d2 > farD2) { farD2 = d2; farCorpse = e; }
      }
      if (e.tf < anyOld) { anyOld = e.tf; anyPick = e; }
    }
    const pick = dropPick || poolPick || farCorpse || anyPick;
    glDetach(pick);
    return pick;
  }
  // Gradually blend a pool's drying timestamp toward fresh wet proportional to
  // newly added blood (never harshly snapping a dried dark stain back to age=0
  // on every tiny drip, which read as the blood pool flashing/resetting!).
  function glBlendWet(e, rec) {
    if (!ldTime || rec.slot < 0) return;
    const add = e.wetAdd || 0;
    if (!(add > 0)) return;
    if (plumeClock - e.dryAt < 0.30 && add < 12) return;
    const i = rec.slot * 4;
    const oldT = ldTime.array[i];
    if (ldClock > oldT) {
      const blend = Math.min(0.45, (add / Math.max(45, e.v)) * 2.2);
      ldTime.array[i] = oldT + (ldClock - oldT) * blend;
      ldAttrDirty = true; ldTouch(rec.slot);
    }
    e.wetAdd = 0;
    e.dryAt = plumeClock;
  }
  // WHAT A POOL HAS SPREAD OVER IS IN IT: the drops and the little pools under it are its own blood now
  // (each kept its rim, and lay in the big one like a ring on a table)
  function drown(e, out, along) {
    const nx = e.edge ? e.enx : 1, nz = e.edge ? e.enz : 0;
    for (let i = 0; i < glHi; i++) {
      const gr = GLR[i]; if (gr < 0 || gr > out * 0.7 || i === e.i) continue;
      const dx = GLX[i] - e.cx, dz = GLZ[i] - e.cz, u = (dx * nx + dz * nz) / (out - gr), w = (dz * nx - dx * nz) / (along - gr);
      if (u * u + w * w > 0.9) continue;
      const o = GL[i], old = o.rec;
      if (!glLive(o) || Math.abs(o.y - e.y) > 0.03 || (o.corpsePool && o.actor && o.actor !== e.actor)) continue;
      e.v += o.v; glOff(o);
      const k = splats.indexOf(old); if (k >= 0) { freeSlick(old); splats.splice(k, 1); }
    }
  }
  // a spot's drawn shape from its volume (and the slope it is on)
  function glShape(e) {
    if (e.edge) return edgeShape(e);
    // Monotonic radius: a ground blood pool never shrinks/resets smaller
    const R = Math.max(e.r, rDrunk(e));
    const rec = e.rec;
    // keep it on the ground; deeper pooling blood gets richer/darker & glossier
    // in its thick middle as volume grows
    rec.t = 0;
    if (e.corpsePool) { rec.isCorpsePool = true; rec.hold = Math.max(rec.hold, 3600); }
    glBlendWet(e, rec);
    if (ldFx && rec.slot >= 0) {
      const wantThick = Math.min(1.6, 0.95 + Math.min(0.65, e.v / 1600));
      const fi = rec.slot * 4 + 1;
      if (Math.abs(ldFx.array[fi] - wantThick) > 0.02) {
        ldFx.array[fi] = wantThick;
        ldFxDirty = true; ldTouch(rec.slot);
      }
    }
    if (!e.pool) return;
    const s = slopeOn() ? groundGrad(e.x, e.z) : null;
    let cx = e.x, cz = e.z, k = 1, spin = rec.spin || 0, fx = 0, fz = 0;
    if (s && s.grade >= FLATISH) {
      const gl = Math.hypot(s.gx, s.gz) || 1;
      fx = -s.gx / gl; fz = -s.gz / gl;
      const off = Math.min(0.8, R * s.grade * 1.2);
      cx += fx * off; cz += fz * off;
      k = 1 + Math.min(1.2, s.grade * 1.6);
      spin = Math.atan2(-fx, -fz);
    }
    if (R < e.r * 1.008 + 0.0008 && Math.abs(cx - e.cx) + Math.abs(cz - e.cz) < 0.003 && Math.abs(k - e.k) < 0.015) return;
    const m = rec.m;
    // WHAT A KERB OR A WALL KEEPS FROM IT GOES ALONG IT: the side it cannot
    // take on one way it takes on the other
    let ax = 1, az = 1;
    const flat = !s || s.grade < FLATISH;
    if (flat && e.stop) { ax = e.ax2; az = e.az2; }
    const lay = function () {
      const sy0 = seatY, ss0 = seatSolid; seatY = e.y + 0.05; seatSolid = true;
      try { seatDecal(m, cx, cz, spin, landLift(s), s); } finally { seatY = sy0; seatSolid = ss0; }
      m.scale.set(R * 3.45 * ax, R * 3.45 * k * az, 1);
      m.updateMatrix();
      if (ldMesh && rec.slot >= 0) {
        ldSetMatrix(rec.slot, m.matrix);
        clipGroundSlot(rec.slot, cx, cz, m.position.y - landLift(s), R * 1.725 * k * ax, R * 1.725 * k * az, s, true);
      }
    };
    lay();
    if (flat && rec.slot >= 0) {
      const lost = function (w, r) { return STOP.k[w] === 1 && STOP.d[w] < r ? 0.5 * (1 - STOP.d[w] / r) : 0; };
      const lx = lost(0, R) + lost(1, R), lz = lost(2, R) + lost(3, R);
      const wx = Math.min(2.2, 1 / Math.max(0.3, 1 - lz)), wz = Math.min(2.2, 1 / Math.max(0.3, 1 - lx));
      e.stop = lx > 0.02 || lz > 0.02;
      if (Math.abs(wx - ax) > 0.05 || Math.abs(wz - az) > 0.05) { ax += (wx - ax) * 0.5; az += (wz - az) * 0.5; e.ax2 = ax; e.az2 = az; e.stop = true; lay(); }
      // and what comes to an edge goes over it (glFeed)
      e.edgeW = -1;
      for (let w = 0, best = R * 0.95; w < 4; w++) if (STOP.k[w] === 2 && STOP.d[w] < best) { best = STOP.d[w]; e.edgeW = w; e.edgeD = STOP.d[w]; e.edgeY = STOP.h[w]; }
    }
    rec.grow = rec.max = R;
    e.r = R; e.cx = cx; e.cz = cz; e.k = k; glPut(e); drown(e, R, R);
    GROUND_AUDIT.resized++;
    // past STEEP the slope does not hold it: what it will not hold runs on down
    // (ground that drinks takes it in where it lies: only a hard slope sheds a run)
    if (s && s.grade > STEEP && e.v - e.run > 150 && !(rec.soak > 0.4)) {
      spawnStreak(cx, cz, fx, fz, Math.min(5.5, (e.v - e.run) / 150));
      e.run = e.v; GROUND_AUDIT.runs++;
    }
  }
  // an EDGE pool (edgePour): its visible area out from the body's edge is its
  // volume's; it runs downhill like any other
  function edgeShape(e) {
    const rec = e.rec;
    rec.t = 0;
    if (e.corpsePool) { rec.isCorpsePool = true; rec.hold = Math.max(rec.hold, 3600); }
    glBlendWet(e, rec);
    if (ldFx && rec.slot >= 0) {
      const wantThick = Math.min(1.6, 0.95 + Math.min(0.65, e.v / 1600));
      const fi = rec.slot * 4 + 1;
      if (Math.abs(ldFx.array[fi] - wantThick) > 0.02) { ldFx.array[fi] = wantThick; ldFxDirty = true; ldTouch(rec.slot); }
    }
    const R = Math.max(e.r, 0.006, Math.sqrt(e.v * M2_PER_ML / EDGE_VIS));
    const ro = R / EDGE_LONG, along = R * EDGE_LONG;
    let cx = e.ax + e.enx * EDGE_OFF * ro, cz = e.az + e.enz * EDGE_OFF * ro;
    const s = slopeOn() ? groundGrad(cx, cz) : null;
    if (s && s.grade >= FLATISH) {
      const gl = Math.hypot(s.gx, s.gz) || 1, off = Math.min(0.8, R * s.grade * 1.2);
      cx += -s.gx / gl * off; cz += -s.gz / gl * off;
    }
    if (R < e.r * 1.008 + 0.0008 && Math.abs(cx - e.cx) + Math.abs(cz - e.cz) < 0.003) return;
    const m = rec.m;
    const sy0 = seatY, ss0 = seatSolid; seatY = e.y + 0.02; seatSolid = true;
    // local +y out from the edge, local +x along it
    try { seatDecal(m, cx, cz, Math.atan2(-e.enx, -e.enz), landLift(s), s); } finally { seatY = sy0; seatSolid = ss0; }
    m.scale.set(along * 3.45, ro * 3.45, 1);
    m.updateMatrix();
    if (ldMesh && rec.slot >= 0) {
      ldSetMatrix(rec.slot, m.matrix);
      const rad = Math.max(along, ro) * 1.725;
      clipGroundSlot(rec.slot, cx, cz, m.position.y - landLift(s), rad, rad, s, true);
    }
    rec.grow = rec.max = R;
    e.r = R; e.ro = ro; e.k = EDGE_LONG; e.cx = cx; e.cz = cz; glPut(e); drown(e, ro, along);
    GROUND_AUDIT.resized++;
  }
  // turn a single drop's spot into a pool (its mark's slot goes back, the pool takes one)
  function glPromote(e) {
    const old = e.rec;
    _wetO.spin = 0; _wetO.elong = 1;
    const sy0 = seatY, ss0 = seatSolid; seatY = e.y + 0.05; seatSolid = true;
    let rec = null;
    try { rec = spawnSplat(e.x, e.z, Math.max(e.r, rOfMl(e.v)), BLOOD_D, false, _wetO); } finally { seatY = sy0; seatSolid = ss0; }
    if (!rec) return;
    const k = splats.indexOf(old);
    if (k >= 0) { freeSlick(old); splats.splice(k, 1); }
    e.rec = rec; e.pool = true; e.cx = e.x; e.cz = e.z; e.k = 1; e.r = rec.grow; glPut(e);
    GROUND_AUDIT.promoted++;
  }
  function glFeed(e, ml, x, z) {
    // Once a pool is established (r >= 0.14 m), keep its center anchored to the
    // ground where the blood soaked in instead of sliding/jumping the entire
    // puddle sideways when shots hit different limbs!
    if (!e.edge && (!e.pool || e.r < 0.14)) {
      const f = Math.min(0.12, (ml / (e.v + ml)) * 0.35);
      e.x += (x - e.x) * f; e.z += (z - e.z) * f;
    }
    e.v += ml; e.wetAdd = (e.wetAdd || 0) + ml; e.tf = plumeClock;
    GROUND_AUDIT.joined++;
    if (!e.pool) glPromote(e);
    if (glLive(e)) glShape(e);
    if (e.edgeW >= 0 && !overEdge && ml > 0.2) spill(e, ml);
  }
  // half of what still comes runs over the edge it has reached: down a kerb it
  // makes its own pool, down a storey it falls as drops
  let overEdge = false;
  function spill(e, ml) {
    const w = WAY[e.edgeW], over = ml * 0.5, x = e.cx + w[0] * (e.edgeD + 0.05), z = e.cz + w[1] * (e.edgeD + 0.05);
    if (!isFinite(e.edgeY)) return;
    e.v -= over; overEdge = true;
    try {
      if (e.y - e.edgeY < 0.5) landPour(x, e.edgeY, z, over, null, null);
      else { const n = Math.min(3, Math.ceil(over / 0.4)); airCause = "drip"; for (let i = 0; i < n; i++) airDrop(x + (Math.random() - 0.5) * 0.12 * Math.abs(w[1]), e.y - 0.02, z + (Math.random() - 0.5) * 0.12 * Math.abs(w[0]), w[0] * 0.15, -0.1, w[1] * 0.15, dropR(over / n), 0, 0, 0, over / n); airCause = "spray"; }
    } finally { overEdge = false; }
  }
  // join wet blood at (x,y,z) if there is any within `reach`: true = joined
  function joinWet(x, y, z, ml, reach) {
    if (!(ml > 0)) return false;
    const e = glFind(x, y, z, reach + 0.012);     // + the splash's own spread
    if (!e) return false;
    glFeed(e, ml, x, z);
    return true;
  }
  // a drop's blood reaching the floor at (x,y,z), moving (vx,vy,vz), its mark D across
  // the last few drops that reached the floor (goreBleedAudit's `lastLands`:
  // where, how much, when, and whether it joined wet blood) — a trail's spacing
  const LR_N = 48, LR = new Float32Array(LR_N * 5);
  let lrHead = 0, lrN = 0;
  function noteLand(x, z, ml, joined) {
    const o = lrHead * 5;
    LR[o] = x; LR[o + 1] = z; LR[o + 2] = ml; LR[o + 3] = plumeClock; LR[o + 4] = joined ? 1 : 0;
    lrHead = (lrHead + 1) % LR_N; if (lrN < LR_N) lrN++;
  }
  function landVol(x, y, z, ml, vx, vy, vz, D) {
    GROUND_AUDIT.landedMl += ml;
    const joined = joinWet(x, y, z, ml, D * 0.5);
    noteLand(x, z, ml, joined);
    if (joined) return;
    // a 3 mm mark is real, and invisible from across the room: no stain slot
    // for one nobody can see
    if (D < 0.0035 && dist2Cam(x, z) > 8 * 8) { AIR_AUDIT.skippedMarks++; GROUND_AUDIT.unseenMl += ml; return; }
    const hs = Math.hypot(vx, vz), sp = Math.hypot(hs, vy);
    const sinA = Math.abs(vy) / (sp || 1);
    // a drop that had any way on it lands longer than wide, tail the way it went
    _dropO.kind = sinA > 0.985 || hs < 0.25 ? "dot" : "drop";
    _dropO.dirX = hs > 0 ? vx / hs : 0; _dropO.dirZ = hs > 0 ? vz / hs : 0;
    _dropO.elong = 1 / Math.max(0.2, sinA);
    const rec = spawnSplat(x, z, D * 0.5, BLOOD_D, false, _dropO);
    if (!rec) return;
    AIR_AUDIT.lands++; GROUND_AUDIT.marks++;
    const e = glEntry();
    e.on = true; e.pool = false; e.edge = false; e.x = e.cx = x; e.z = e.cz = z; e.y = y; e.v = ml; e.r = D * 0.5; e.k = 1;
    e.rec = rec; e.t0 = e.tf = e.dryAt = plumeClock; e.wetAdd = 0; e.run = 0;
    e.corpsePool = false; e.actor = null; glPut(e);
  }
  // (_corpsePool: the largest of the pools round him)
  function biggest(a, e) { const cp = a._corpsePool; if (!cp || !glLive(cp) || cp.actor !== a || e.v > cp.v) a._corpsePool = e; }
  // blood running off a body lying on the floor, onto the floor at (x,fy,z).
  // `last` is the spot this wound fed last time (the fast path); optional
  // `corpseActor` marks/binds the spot as that dead body's persistent pool.
  function landPour(x, fy, z, ml, last, corpseActor) {
    GROUND_AUDIT.landedMl += ml; GROUND_AUDIT.pouredMl += ml;
    // the pool this wound fed lost its decal slot (the budget gave it up): its
    // blood is still on the floor, so the pool laid in its place starts with it
    const carry = last && !glLive(last) && last.pool && !last.edge && last.v > 0 &&
      (x - last.cx) * (x - last.cx) + (z - last.cz) * (z - last.cz) < 1.5 * 1.5 ? last.v : 0;
    let e = last && last.on && glLive(last) && (corpseActor || glWet(last)) ? last : null;
    if (e) {
      // (a pool that has only begun is left behind by a body still sliding: his blood gathers where he comes to lie)
      const dx = x - e.cx, dz = z - e.cz, R = e.r * e.k + (corpseActor ? Math.min(0.5, 0.08 + e.v * 0.0014) : 0.03);
      if (dx * dx + dz * dz > R * R) e = null;
    }
    if (!e) e = glFind(x, fy, z, 0.03, corpseActor);
    if (e) {
      if (corpseActor) {
        // NEVER flip e.edge true -> false on a live pool (that snapped oval->circle
        // shape/orientation and made edgePour abandon it for a brand-new tiny pool).
        e.corpsePool = true;
        e.actor = corpseActor;
        if (e.rec) { e.rec.isCorpsePool = true; e.rec.hold = Math.max(e.rec.hold, 3600); }
        biggest(corpseActor, e);
      }
      glFeed(e, ml, x, z);
      return e;
    }
    _wetO.spin = 0; _wetO.elong = 1;
    const rec = spawnSplat(x, z, Math.max(0.006, rOfMl(ml + carry)), BLOOD_D, false, _wetO);
    if (!rec) return null;
    GROUND_AUDIT.pools++;
    e = glEntry();
    e.on = true; e.pool = true; e.edge = false; e.x = e.cx = x; e.z = e.cz = z; e.y = decalFloorAt(x, z, fy + 0.05, true); e.v = ml + carry; e.r = rec.grow; e.k = 1;
    e.rec = rec; e.t0 = e.tf = e.dryAt = plumeClock; e.wetAdd = 0; e.run = 0;
    e.corpsePool = !!corpseActor; e.actor = corpseActor || null; glPut(e);
    if (corpseActor) {
      rec.isCorpsePool = true;
      rec.hold = Math.max(rec.hold, 3600);
      biggest(corpseActor, e);
    }
    glShape(e);
    return e;
  }
  /* ============================================================
     POST-MORTEM SHOT / STAB BLOOD POOL EXPANSION (CBZ.goreCorpseShot).
     Every round or blade into a dead body draws from the person's REAL finite
     human blood supply (~4.2-5.8 L scaled by mass, shared with vitals.js):
       1. Immediately pours debited blood beneath the hit into the corpse's
          anchored ground pool (gently re-wetting proportional to fresh blood,
          deepening the dark glossy center, monotonically expanding radius);
       2. Ejects ballistic dark-crimson impact droplets tapering as remaining
          blood runs low;
       3. Opens or boosts a zero-reservoir gravity ooze wound on the corpse
          that keeps creeping the pool wider until the body actually runs out
          of blood (bloodLeft <= 0), at which point blood stops while bullet
          holes themselves keep accumulating on every shot.
     ============================================================ */
  CBZ.goreCorpseShot = function (actor, point, dir, opts) {
    if (!CBZ.scene || !actor || !actor.dead) return null;
    actor = who(actor);
    opts = opts || NO_OPTS;
    const remFrac = bloodLeft(actor);
    if (remFrac <= 0.001) return null;      // body is exsanguinated / out of blood
    const p = (point && point.x != null) ? point : bodyPos(actor);
    if (!p) return null;
    const px = +p.x || 0, py = p.y != null ? +p.y : 0.25, pz = +p.z || 0;
    const d2 = dist2Cam(px, pz);
    if (CBZ.camera && CBZ.camera.position && d2 > 75 * 75) return null;
    const cal = Math.max(0.5, Math.min(2.4, opts.cal != null ? +opts.cal : 1));
    const pelletK = opts.pellets > 1 ? 0.42 : 1.0;
    const headK = opts.head ? 1.45 : 1.0;
    const blade = !!opts.blade;
    // Tapering pressure curve: full surges when fresh, weakening as blood runs low
    const taper = Math.min(1, 0.22 + 0.78 * Math.sqrt(remFrac));
    if (waterOn() && CBZ.goreMedium(px, py, pz) === "water") {
      const takenW = takeBlood(actor, (55 + 30 * cal) * pelletK * headK * taper);
      if (!(takenW > 0)) return null;
      CBZ.goreBloom(px, py, pz, { amount: (0.65 + cal * 0.30) * taper, dir: dir || null });
      CBZ.goreSlick(px, pz, (0.45 + cal * 0.22) * taper);
      return null;
    }
    // Debit real blood volume from this person's finite ~5 L supply
    const wantImm = (blade ? 42 : (38 + 34 * cal) * pelletK * headK) * taper;
    const immMl = takeBlood(actor, opts.ml > 0 ? opts.ml : wantImm);          // (opts.ml: what he lost before anybody was looking, no spray)
    const fy = decalFloorAt(px, pz, py + 0.3, true);
    let pool = actor._corpsePool && glLive(actor._corpsePool) ? actor._corpsePool : null;
    if (immMl > 0.2) {
      const sy0 = seatY, ss0 = seatSolid;
      seatY = fy + 0.05; seatSolid = true;
      try {
        pool = landPour(px, fy, pz, immMl, pool && poolReaches(pool, px, pz) ? pool : null, actor);
      } finally { seatY = sy0; seatSolid = ss0; }
    }

    // Satellite impact droplets spraying off the fresh hole (scaled & debited by remaining blood)
    const afterFrac = bloodLeft(actor);
    if (d2 < 45 * 45 && afterFrac > 0.002 && !(opts.ml > 0)) {
      const dropTaper = Math.min(1, 0.2 + 0.8 * Math.sqrt(afterFrac));
      const nDrops = blade
        ? Math.max(1, Math.round(4 * dropTaper))
        : Math.max(1, Math.min(8, Math.round((3 + cal * 2.5) * pelletK * headK * dropTaper)));
      let bx = 0, by = 0.65, bz = 0;
      if (dir && (dir.x || dir.y || dir.z)) {
        const dl = Math.hypot(dir.x, dir.y, dir.z) || 1;
        bx = -dir.x / dl * 0.45; by = 0.72; bz = -dir.z / dl * 0.45;
      }
      airCause = "spray";
      for (let i = 0; i < nDrops; i++) {
        const dv = takeBlood(actor, (0.16 + Math.random() * 0.48) * dropTaper);
        if (!(dv > 0.02)) break;
        const ang = Math.random() * 6.283;
        const spd = (0.65 + Math.random() * 2.1) * (0.65 + cal * 0.26) * (0.5 + 0.5 * dropTaper);
        const vx = bx * spd + Math.cos(ang) * spd * 0.85;
        const vy = (by + Math.random() * 0.6) * spd * 0.75;
        const vz = bz * spd + Math.sin(ang) * spd * 0.85;
        airDrop(px + (Math.random() - 0.5) * 0.04, Math.max(fy + 0.06, py), pz + (Math.random() - 0.5) * 0.04,
          vx, vy, vz, dropR(dv), 0.02, 0.12, 0, dv);
      }
    }

    // Sustained zero-reservoir gravity ooze while blood remains (automatically
    // stops once updateWounds drains the remaining volume to 0).
    if (bloodLeft(actor) > 0.002) {
      const boostLps = (blade ? 0.011 : (0.009 + 0.010 * cal) * pelletK * headK) * taper;
      let existing = null;
      for (let i = 0; i < WOUNDS.length; i++) {
        const w = WOUNDS[i];
        if (w.actor === actor && w.corpseBoost && !w.vb) { existing = w; break; }
      }
      if (existing) {
        existing.lps = Math.min(0.08, existing.lps + boostLps);
        existing.tau = Math.max(existing.tau, 26);
        existing.fx = px; existing.fy0 = py; existing.fz = pz;
        if (pool) existing.entry = pool;
      } else {
        const w = openWound(actor, {
          x: px, y: Math.max(fy + 0.05, py), z: pz,
          lps: boostLps, tau: 26,
          zone: opts.head ? "head" : "chest",
          site: opts.head ? "head" : "body",
          exposed: true,
        });
        if (w) {
          w.corpseBoost = true;
          w.resCap = 0;
          if (pool) w.entry = pool;
        }
      }
    }
    return pool;
  };
  /* ---- WHERE A LYING BODY'S BLOOD REACHES THE FLOOR ------------------------
     Blood cannot spread between a body and the floor it lies on. From a wound
     on a man lying down it runs over him, under gravity, to where he meets
     the floor, and comes out from under him THERE, at the edge of his
     outline, and spreads outward away from it; his footprint takes none.
     The outline is the drawn body (bodyCaps: a capsule per body mesh,
     flattened onto the floor). Which way it runs: across the part the wound
     is on (its capsule's axis), toward the side the wound sits on (a flank
     wound out of that flank); a wound in the middle of the belly or the back
     (on top, or on the side he lies on) runs to the side the ground falls
     away to, else to one side picked once per wound. Where it comes out: the
     first point along that way from the wound that is outside every capsule
     of his outline, plus a centimetre. EDGE <- where (x,z) and which way out
     (nx,nz). False = no drawn body to go round (a crowd row, a severed piece). */
  const EDGE = { x: 0, z: 0, nx: 0, nz: 1 };
  function insideBody(n, x, z) {
    for (let i = 0; i < n; i++) if (capDist(i, x, 0, z, true) < 0) return true;
    return false;
  }
  /* HIS OUTLINE, from the body's own live part colliders when the contact
     pass keeps them (humancontact.js CBZ.bodyParts.partsOf: 13 capsules read
     off the pose every frame — two trunk halves, head, upper arms, forearms,
     thighs, shins, feet), else from the drawn meshes (bodyCaps). Written into
     the same BC_* arrays (the mesh cache is dropped when it is). */
  const FP_ZONE = ["chest", "chest", "head", "armL", "armL", "armR", "armR", "legL", "legL", "legR", "legR", "legL", "legR"];
  let fpSrc = "";
  function footCaps(ch) {
    const BP = CBZ.bodyParts;
    let P = null;
    if (BP && BP.partsOf) { try { P = BP.partsOf(ch, 0); } catch (e) { P = null; } }
    if (P && P.ok && P.f && P.f.length >= 13 * 7) {
      const f = P.f;
      bcCh = null; bcN = 0;
      for (let i = 0, q = 0; i < 13; i++, q += 7) {
        const ax = f[q + 3] - f[q], ay = f[q + 4] - f[q + 1], az = f[q + 5] - f[q + 2];
        const l = Math.sqrt(ax * ax + ay * ay + az * az);
        BC_X[i] = (f[q] + f[q + 3]) * 0.5; BC_Y[i] = (f[q + 1] + f[q + 4]) * 0.5; BC_Z[i] = (f[q + 2] + f[q + 5]) * 0.5;
        if (l > 1e-5) { BC_AX[i] = ax / l; BC_AY[i] = ay / l; BC_AZ[i] = az / l; } else { BC_AX[i] = 0; BC_AY[i] = 1; BC_AZ[i] = 0; }
        BC_HL[i] = l * 0.5; BC_HW[i] = f[q + 6]; BC_M[i] = null; BC_Z0[i] = FP_ZONE[i];
      }
      fpSrc = "contact";
      return 13;
    }
    fpSrc = "meshes";
    return bodyCaps(ch);
  }
  function bodyEdge(w) {
    const a = w.actor;
    const ch = a ? actorChar(a) : null;
    const n = ch ? footCaps(ch) : 0;
    if (!n) return false;
    // the part the wound is on: its own capsule, else the nearest one
    let pi = -1, bd = Infinity;
    for (let i = 0; i < n; i++) {
      if (BC_M[i] === w.node) { pi = i; break; }
      const d = capDist(i, w.x, w.y, w.z, false);
      if (d < bd) { bd = d; pi = i; }
    }
    let ax = BC_AX[pi], az = BC_AZ[pi];
    const al = Math.hypot(ax, az);
    const round = BC_Z0[pi] === "head" || al < 0.35;
    const sl = slopeOn() ? groundGrad(w.x, w.z) : null;
    const down = !!(sl && sl.grade > 0.05);
    let nx, nz;
    if (!round) {
      ax /= al; az /= al;
      const px = -az, pz = ax;
      const lat = (w.x - BC_X[pi]) * px + (w.z - BC_Z[pi]) * pz;
      let side;
      if (down) side = (px * -sl.gx + pz * -sl.gz) >= 0 ? 1 : -1;     // downhill wins
      else if (Math.abs(lat) > 0.03) side = lat >= 0 ? 1 : -1;
      else side = w.side;
      nx = px * side; nz = pz * side;
    } else {
      nx = w.x - BC_X[pi]; nz = w.z - BC_Z[pi];
      if (down) { nx = -sl.gx; nz = -sl.gz; }
      const l = Math.hypot(nx, nz);
      if (l > 0.01) { nx /= l; nz /= l; } else { nx = w.nx; nz = w.nz; }
    }
    // out from under him: the first point along (nx,nz) outside his outline
    let s = 0;
    w.fpIn = insideBody(n, w.x, w.z); w.fpN = n; w.fpSrc = fpSrc;
    while (s < 1.2 && insideBody(n, w.x + nx * s, w.z + nz * s)) s += 0.02;
    s += 0.01;
    w.fpExit = s;
    EDGE.nx = nx; EDGE.nz = nz; EDGE.x = w.x + nx * s; EDGE.z = w.z + nz * s;
    return true;
  }
  /* edgePour: blood coming out from under a body at (ex,ez), spreading out
     along (nx,nz). The spot it feeds is an EDGE pool: an ellipse 1.25x
     longer along his edge than out from it, whose near rim sits AT the edge
     (5% of it tucked under him so it hugs the outline) and which grows
     outward from there; none of it is spent under the body. Its area is its
     volume over the film depth (pi R^2 for the R it is drawn at). -> the
     spot fed */
  const EDGE_VIS = Math.PI, EDGE_LONG = 1.25, EDGE_OFF = 0.95;
  function edgePour(w, ex, ez, nx, nz, fy, ml) {
    GROUND_AUDIT.landedMl += ml; GROUND_AUDIT.pouredMl += ml;
    let e = w.entry;
    const near = e && e.edge && (ex - e.ax) * (ex - e.ax) + (ez - e.az) * (ez - e.az) <= 0.15 * 0.15;
    // its pool lost its decal slot to the budget: the blood is still there
    const carry = near && !glLive(e) && e.v > 0 ? e.v : 0;
    if (e && (!e.on || !glLive(e) || !glWet(e) || !near)) e = null;
    if (!e) {
      _wetO.spin = Math.atan2(-nx, -nz); _wetO.elong = 1;
      const rec = spawnSplat(ex, ez, Math.max(0.006, rOfMl(ml)), BLOOD_D, false, _wetO);
      if (!rec) return null;
      GROUND_AUDIT.pools++;
      e = glEntry();
      e.on = true; e.pool = true; e.edge = true; e.x = e.cx = e.ax = ex; e.z = e.cz = e.az = ez; e.enx = nx; e.enz = nz;
      // the surface it lies on, read the way a drop's landing is (AFL)
      e.y = decalFloorAt(ex, ez, fy + 0.05, true); e.v = carry; e.r = rec.grow; e.k = 1; e.rec = rec; e.t0 = e.tf = e.dryAt = plumeClock; e.run = 0; glPut(e);
    } else {
      // the body settles: the edge follows it a little
      e.ax += (ex - e.ax) * 0.2; e.az += (ez - e.az) * 0.2;
      let mx = e.enx + (nx - e.enx) * 0.2, mz = e.enz + (nz - e.enz) * 0.2;
      const l = Math.hypot(mx, mz) || 1; e.enx = mx / l; e.enz = mz / l;
    }
    e.v += ml; e.tf = plumeClock;
    GROUND_AUDIT.joined++;
    glShape(e);
    return e;
  }
  /* WHAT THE GPU HAS FOR A MARK: read back from the instance matrix and the
     per-instance values actually written for its slot (not from the model).
     sx/sy: the quad's world size along its local x / y (m); the visible
     blood reaches ~0.58 of each half (radius ~ 0.29 x size); rotY: the
     heading of its local +y on the ground (atan2(x, z)); up: its normal's y
     (1 = lying flat face up); alpha / thr: what the shader is given;
     visible: a live slot, a non-zero quad, alpha > 0, in the scene. */
  const _dm = new THREE.Matrix4(), _dp = new THREE.Vector3(), _dq = new THREE.Quaternion(), _ds = new THREE.Vector3();
  function drawnOf(rec) {
    if (!rec || !ldMesh || rec.slot == null || rec.slot < 0) return { slot: rec ? rec.slot : null, visible: false };
    ldMesh.getMatrixAt(rec.slot, _dm);
    const el = _dm.elements;
    _dm.decompose(_dp, _dq, _ds);
    const i = rec.slot * 4;
    const alpha = ldFx.array[i], thr = ldFx.array[i + 3] + ldFx.array[i + 2];
    const ny = el[9] / (Math.hypot(el[8], el[9], el[10]) || 1);
    return {
      slot: rec.slot, x: +_dp.x.toFixed(3), y: +_dp.y.toFixed(3), z: +_dp.z.toFixed(3),
      sx: +Math.abs(_ds.x).toFixed(3), sy: +Math.abs(_ds.y).toFixed(3),
      rotY: +Math.atan2(el[4], el[6]).toFixed(3), up: +ny.toFixed(2), alpha: +alpha.toFixed(2), thr: +thr.toFixed(3),
      born: +ldTime.array[i].toFixed(2), clock: +ldClock.toFixed(2),
      visible: !!(ldMesh.parent && Math.abs(_ds.x) > 1e-4 && Math.abs(_ds.y) > 1e-4 && alpha > 0.004 && thr < 1 && ldTime.array[i] <= ldClock + 1e-3),
    };
  }
  // the live pools, for goreBleedAudit
  function poolList() {
    const out = [];
    for (let i = 0; i < GL_MAX; i++) {
      const e = GL[i];
      if (!e.on || !glLive(e) || !e.pool) continue;
      // an edge pool: visible area = volume / film depth; how far it reaches
      // out beyond the body's outline, and how long it runs along it
      out.push({ x: +e.cx.toFixed(2), y: +e.y.toFixed(2), z: +e.cz.toFixed(2), ml: +e.v.toFixed(1),
        areaM2: +(e.edge ? e.v * M2_PER_ML : Math.PI * e.r * e.r * e.k).toFixed(4), radiusM: +e.r.toFixed(3),
        edge: !!e.edge, beyondBodyM: e.edge ? +((1 + EDGE_OFF) * e.ro).toFixed(3) : null,
        alongBodyM: e.edge ? +(2 * e.r * EDGE_LONG).toFixed(3) : null,
        edgeAt: e.edge ? [+e.ax.toFixed(2), +e.az.toFixed(2)] : null,
        ageS: +(plumeClock - e.t0).toFixed(1), fedAgoS: +(plumeClock - e.tf).toFixed(1), wet: glWet(e),
        drawn: drawnOf(e.rec) });
    }
    return out;
  }
  // a long blood smear dragged along a travel line (run-over kills, and the
  // downhill run-off above). It is laid at its final length and DRAWN by the
  // shader from the start (under the body) to the end over ~half a second,
  // thinning into striations the way a dragged pool does.
  function spawnStreak(x0, z0, dx, dz, len, width) {
    // a smear dragged into the sea stops at the waterline: the rest of it is
    // a cloud where it went in
    const d0 = seaFloorDepth(x0, z0);
    if (d0 > 0) { bleedIntoSea(x0, z0, d0, "smear", len * 0.3); return null; }
    const d1 = seaFloorDepth(x0 + dx * len, z0 + dz * len);
    if (d1 > 0) {
      let lo = 0, hi = len;
      for (let k = 0; k < 6; k++) {
        const mid = (lo + hi) * 0.5;
        if (seaFloorDepth(x0 + dx * mid, z0 + dz * mid) > 0) hi = mid; else lo = mid;
      }
      SEA_AUDIT.smearsCut++;
      bleedIntoSea(x0 + dx * hi, z0 + dz * hi, d1, "smear", (len - lo) * 0.3);
      len = lo;
      if (len < 0.4) return null;
    }
    return layStain(x0 + dx * len * 0.5, z0 + dz * len * 0.5, CELL_SMEAR, (width || 0.55 + Math.random() * 0.25) / 0.65, len / 0.96, dx, dz,
      { streak: true, growT: Math.min(0.45, len * 0.12), grow0: 0, dryT: 30, thick: 0.85, thr: 0.06, broken: 0.25, len: len, x0: x0, z0: z0 });
  }
  /* layStain(x, z, cell, w, l, dx, dz, o) — one mark of a given shape, w wide
     and l long, its +v along (dx, dz). o: { growT, grow0, dryT, thick, thr,
     alpha, broken (0..1: how much of the ground shows through), streak } */
  function layStain(x, z, cell, w, l, dx, dz, o) {
    if (seaFloorDepth(x, z) > 0) return null;
    if (splats.length > landCap()) recycleFarSplat();
    const c = claimLand();
    if (!c) return null;
    const s = slopeOn() ? groundGrad(x, z) : null;
    seatDecal(c.m, x, z, Math.atan2(-dx, -dz), landLift(s), s);   // local +y axis → world (dx,dz)
    c.m.scale.set(w, l, 1);
    ldWrite(c.slot, c.m, cell, 0, o.growT || 0, o.dryT || 30, o.grow0 != null ? o.grow0 : 1, o.thick || 0.8, o.thr || 0.08, o.alpha || 1, 0);
    const soak = soilAt(x, z, c.m.position.y);
    ldGround(c.slot, -Math.min(1, soak + (o.broken || 0)) - (cell === CELL_SPECKS ? 10 : 0));
    clipGroundSlot(c.slot, x, z, c.m.position.y - landLift(s), (Math.abs(dx) * l + Math.abs(dz) * w) * 0.5, (Math.abs(dz) * l + Math.abs(dx) * w) * 0.5, s, l > 0.7);
    const near = dist2Cam(x, z) < 24 * 24;
    const rec = {
      m: c.m, slot: c.slot, land: "smear", streak: !!o.streak, x0: o.x0, z0: o.z0, dx, dz, t: 0, grow: l, max: l,
      hold: near ? 60 : 28, fade: 14, rim: 0.45, soak,
      snow0: snowCover(), snowNeed: 0.24 + Math.random() * 0.22,
    };
    splats.push(rec);
    return rec;
  }

  // the same mark, longer
  function drawOut(rec, x, z, w, l, dx, dz) {
    const s = slopeOn() ? groundGrad(x, z) : null, m = rec.m;
    seatDecal(m, x, z, Math.atan2(-dx, -dz), landLift(s), s); m.scale.set(w, l, 1); m.updateMatrix(); ldSetMatrix(rec.slot, m.matrix);
    rec.grow = rec.max = l; rec.dx = dx; rec.dz = dz;
    clipGroundSlot(rec.slot, x, z, m.position.y - landLift(s), (Math.abs(dx) * l + Math.abs(dz) * w) * 0.5, (Math.abs(dz) * l + Math.abs(dx) * w) * 0.5, s, l > 0.7);
  }

  // is this collider's struck face a PANE (intact glass, a door's vision
  // glass): a collider whose .ref is a transparent mesh. A drop stops on it
  // like on a wall; the mark is laid at the pane's own face (drawnFace finds
  // it), so it is on the glass, not floating in front of it. Cheap: one
  // material flag read, no allocation.
  function isSeeThroughCol(c) {
    const r = c && c.ref;
    const mat = r && r.material;
    return !!(mat && mat.transparent && (mat.opacity == null || mat.opacity < 0.95));
  }

  /* ============================================================
     WHERE A DROP STOPS. (OWNER, a guard shot by the armoury doorway: the
     blood "doesn't have good physics" ... "why is it so fake instead of just
     physics".)

     Blood on a wall used to be ONE pre-drawn starburst picture, stood on the
     face where an imaginary "slug" landed and then cut to a measured
     rectangle. A sticker: it ignored a vent inside it, missed the door trim,
     never touched the top 45 cm of a wall, and owed its shape to nothing
     that flew. It is gone. Blood on a wall is now only the marks of the drops
     that actually hit it (THE AIRBORNE BLOOD): each drop is swept, chord by
     chord, against what is really there, and where it stops it leaves its own
     small mark, sized by the drop and its impact speed, stretched by its
     impact angle along its travel, on the plane it hit. A dense hit reads as a
     stain because many marks overlap in the core.

     WHAT A CHORD CAN MEET (sweepHit):
       * a COLLIDER (wallFace, below): an opaque face or an intact pane of
         glass (the mark lies on the glass), not a shot-out hole, not a
         vehicle (the car's own meshes take its blood: carOnChord), inside the solid's height band
         (declared, or measured off the drawn mesh: drawnBand), and, when the
         collider names its drawn mesh (c.ref), the chord meets THAT MESH: a
         box whose mesh is not under the chord (a fence between its posts, a
         vent cut in a wall, a group's envelope) is air and the drop flies
         on. Any size of solid takes a drop: a pole, a sill, a table's edge,
         the top of a wall. A side face, a top and an underside each keep the
         mark on their own plane.
       * a DRAWN BOX NO COLLIDER STANDS FOR (THE DRAWN BOXES, below): a door
         frame, an architrave, a sill, a rail.
     ============================================================ */

  /* A BAND-LESS COLLIDER IS NOT A FULL-HEIGHT WALL — IT IS A PROP NOBODY GAVE
     A HEIGHT TO. (OWNER, filming the cell house: "look how blood shows on
     table as if there's an invisible wall.") physics.js's contract is that a
     collider with no y0/y1 blocks at EVERY height, and world/*.js is full of
     waist-high furniture drawn `{ solid: true }` with no band: a 2.2 m mess
     table registers as a box that reaches the ceiling. So the band is asked of
     the thing that is actually drawn: `c.ref` is the Mesh addBox registered
     with the collider, and its world bounds are the honest height of the
     prop (the same read systems/physics.js's colliderVerticalBand and
     city/buildings.js's wallBandOf make). A collider with NO ref stays
     full-height. `visible` is not consulted: core/batch.js keeps the merged
     originals in the graph with visible = false purely as raycast targets,
     and we are asking how tall the prop IS, not whether it is drawn this
     frame. No cache: CBZ.colliders is walked every frame by physics.js, and a
     field stamped onto a few records mid-run splits their hidden class. */
  let splatBounds = null;
  const splatBand = { y0: 0, y1: 0 };
  function drawnBand(c) {
    const r = c.ref;
    if (!r || !(window.THREE && THREE.Box3)) return null;
    if (!splatBounds) splatBounds = new THREE.Box3();
    try {
      splatBounds.setFromObject(r);
      if ((splatBounds.isEmpty && splatBounds.isEmpty()) ||
          !isFinite(splatBounds.min.y) || !isFinite(splatBounds.max.y)) return null;
      splatBand.y0 = splatBounds.min.y; splatBand.y1 = splatBounds.max.y;
      return splatBand;
    } catch (e) { return null; }
  }
  // a collider that names the vehicle it is round (militaryvehicles.js,
  // playeraircraft.js tag their ref-less boxes with c.veh)
  function vehOfCol(c) {
    if (c.veh) return c.veh;
    return c.ref ? vehicleRootOf(c.ref) : null;
  }
  // IS THE DRAWN THING THERE? Raycast the collider's own mesh along the
  // chord near the box's face. 1 = yes (FACEHIT.d: distance along the chord;
  // FACEHIT.n*: the drawn triangle's world normal, facing the chord), 0 = the
  // mesh is not there (air inside the box), -1 = cannot tell (geometry freed
  // after upload, too big a group): the box is trusted.
  const _fRay = new THREE.Raycaster(), _fO = new THREE.Vector3(), _fD = new THREE.Vector3(), _fN = new THREE.Vector3();
  const _fHits = [], _fMeshes = [];
  const FACEHIT = { d: 0, nx: 0, ny: 0, nz: 0, hasN: false };
  function drawnFace(ref, ox, oy, oz, dx, dy, dz, t, len) {
    _fMeshes.length = 0;
    let unknown = false;
    try {
      ref.traverse(function (o) {
        if (unknown || !o.isMesh || !o.geometry) return;
        if (_fMeshes.length >= 64) { unknown = true; return; }
        const P = o.geometry.attributes && o.geometry.attributes.position;
        if (!P || !P.array) { unknown = true; return; }
        _fMeshes.push(o);
      });
    } catch (e) { _fMeshes.length = 0; return -1; }
    if (unknown || !_fMeshes.length) { _fMeshes.length = 0; return -1; }
    const t0 = Math.max(0, t - 0.6);
    _fO.set(ox + dx * t0, oy + dy * t0, oz + dz * t0); _fD.set(dx, dy, dz);
    _fRay.set(_fO, _fD); _fRay.near = 0; _fRay.far = Math.max(0.05, Math.min(len, t + 0.9) - t0);
    if (CBZ.camera) _fRay.camera = CBZ.camera;
    let best = Infinity, bh = null;
    try { ref.updateWorldMatrix(true, true); } catch (e) { /* matrices as they are */ }
    for (let i = 0; i < _fMeshes.length; i++) {
      _fHits.length = 0;
      // (asked only where the ray goes, core/losgrid.js: a house front was 80 to 120 ms of triangles for one drop, looks/tour/sh)
      try { if (CBZ.rayMesh) CBZ.rayMesh(_fMeshes[i], _fRay, _fHits); else _fMeshes[i].raycast(_fRay, _fHits); } catch (e) { _fMeshes.length = 0; _fHits.length = 0; return -1; }
      for (let k = 0; k < _fHits.length; k++) if (_fHits[k].distance < best) { best = _fHits[k].distance; bh = _fHits[k]; }
    }
    _fHits.length = 0; _fMeshes.length = 0;
    if (!(best < Infinity)) return 0;
    FACEHIT.d = t0 + best;
    FACEHIT.hasN = false;
    if (bh && bh.face && bh.object) {
      _fN.copy(bh.face.normal).transformDirection(bh.object.matrixWorld);
      if (_fN.x * dx + _fN.y * dy + _fN.z * dz > 0) _fN.negate();
      FACEHIT.nx = _fN.x; FACEHIT.ny = _fN.y; FACEHIT.nz = _fN.z; FACEHIT.hasN = true;
    }
    return 1;
  }
  /* wallFace(x,y,z, dx,dy,dz, len) — the nearest real surface on the segment
     (x,y,z) + (dx,dy,dz)*t, t in [0,len], (dx,dy,dz) unit, among the
     colliders. -> a reused record (HIT shape):
       { kind: 0 a side face, 1 a top, 2 an underside,
         c: the collider (its mesh is what the mark rides), t, x,y,z,
         nx,ny,nz: the surface normal (a side face's is horizontal),
         a0,a1,b0,b1: the surface's extent, absolute — a side face along its
           tangent (-nz, nx) and up; a top / underside along world x and z,
         proved: the drawn mesh was found under the hit, drawn: false }
     null when it met nothing. Vehicles met on the way are noted for
     vehicleSpray (_vehNoted; the caller clears it). */
  const _wf = { kind: 0, c: null, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, a0: 0, a1: 0, b0: 0, b1: 0, proved: false, drawn: false, glass: false };
  const _wfHit = { hit: false, c: null, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
  const _wfOpts = { minT: 0 };
  function wallFace(x, y, z, dx, dy, dz, len) {
    if (!CBZ.rayColliders || !(len > 0)) return null;
    let minT = 0;
    for (let k = 0; k < 10; k++) {
      _wfOpts.minT = minT;
      const c = CBZ.rayColliders(x, y, z, dx, dy, dz, len, _wfHit, _wfOpts);
      if (!c) return null;
      const H = _wfHit, t = H.t;
      minT = t + 1e-4;
      const vr = vehOfCol(c);
      if (vr) { noteVehicle(vr); continue; }   // the car's own meshes take it (carOnChord)
      // an intact pane (a window, a door's vision glass) is a surface like
      // any other: the drop stops on the glass and its mark is on the glass
      const glass = isSeeThroughCol(c);
      // the solid height band: declared, else measured off the drawn mesh
      let y0 = c.y1 != null ? (c.y0 || 0) : -1e9, y1 = c.y1 != null ? c.y1 : 1e9;
      if (c.y1 == null) { const band = drawnBand(c); if (band) { y0 = band.y0; y1 = band.y1; } }
      if (H.y < y0 - 0.01 || H.y > y1 + 0.01) continue;   // over / under what is drawn: air
      // OPEN / SHATTERED WINDOW: the drop flies through the hole
      if (Math.abs(H.ny) < 0.5 && CBZ.cityShotHole && CBZ.cityShotHole(H.x, H.y, H.z, H.nx, H.nz)) continue;
      let hx = H.x, hy = H.y, hz = H.z, ht = t, nx = H.nx, ny = H.ny, nz = H.nz, proved = false;
      if (c.ref) {
        const r = drawnFace(c.ref, x, y, z, dx, dy, dz, t, len);
        if (r === 0) continue;                   // the box is there, the thing is not: air
        if (r === 1) {
          ht = FACEHIT.d; hx = x + dx * ht; hy = y + dy * ht; hz = z + dz * ht; proved = true;
          if (FACEHIT.hasN) { nx = FACEHIT.nx; ny = FACEHIT.ny; nz = FACEHIT.nz; }
        }
      }
      const kind = ny > 0.7 ? 1 : (ny < -0.7 ? 2 : 0);
      _wf.kind = kind; _wf.c = c; _wf.t = ht; _wf.x = hx; _wf.y = hy; _wf.z = hz;
      _wf.proved = proved; _wf.drawn = false; _wf.glass = glass;
      const ori = !!(c.yaw && c.hw != null);
      if (kind === 0) {
        const hl = Math.hypot(nx, nz) || 1; nx /= hl; nz /= hl;
        _wf.nx = nx; _wf.ny = 0; _wf.nz = nz;
        // the face's span along its tangent, read off the box face the ray
        // entered; a drawn normal well off that face (a round post) has no
        // flat edge to cut at, so the mark is not cut along it
        const bx = H.nx, bz = H.nz, tx = -bz, tz = bx;
        let span, tc;
        if (ori) {
          const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
          span = 2 * (c.hw * Math.abs(tx * co - tz * si) + c.hd * Math.abs(tx * si + tz * co));
          tc = tx * c.cx + tz * c.cz;
        } else {
          span = (c.maxX - c.minX) * Math.abs(tx) + (c.maxZ - c.minZ) * Math.abs(tz);
          tc = tx * (c.minX + c.maxX) * 0.5 + tz * (c.minZ + c.maxZ) * 0.5;
        }
        const al = nx * bx + nz * bz;
        if (al > 0.97) { _wf.a0 = tc - span / 2; _wf.a1 = tc + span / 2; }
        else if (al < -0.97) { _wf.a0 = -tc - span / 2; _wf.a1 = -tc + span / 2; }
        else {
          // ROUND POST / CURVED PROP / ANGLED FACE: clip to the solid's real
          // projected width along the hit's horizontal tangent (-nz, nx) so
          // blood on a lamp pole, hydrant or bollard never sticks out into air.
          const utx = -nz, utz = nx;
          let halfW, uMid;
          if (ori) {
            const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
            halfW = c.hw * Math.abs(utx * co - utz * si) + c.hd * Math.abs(utx * si + utz * co);
            uMid = utx * c.cx + utz * c.cz;
          } else {
            const hx0 = (c.maxX - c.minX) * 0.5, hz0 = (c.maxZ - c.minZ) * 0.5;
            const cx0 = (c.minX + c.maxX) * 0.5, cz0 = (c.minZ + c.maxZ) * 0.5;
            uMid = utx * cx0 + utz * cz0;
            // A near-square thin post (pole, hydrant, bollard, tree trunk) is
            // circular in cross-section: use the inscribed radius so nothing
            // protrudes past the curved silhouette.
            const round = Math.min(hx0, hz0) < 0.7 && Math.max(hx0, hz0) < Math.min(hx0, hz0) * 1.45;
            halfW = round ? Math.min(hx0, hz0) * 0.88 : (hx0 * Math.abs(utx) + hz0 * Math.abs(utz)) * 0.95;
          }
          _wf.a0 = uMid - halfW; _wf.a1 = uMid + halfW;
        }
        _wf.b0 = Math.max(-1e4, y0); _wf.b1 = Math.min(1e4, y1);
      } else {
        _wf.nx = 0; _wf.ny = kind === 1 ? 1 : -1; _wf.nz = 0;
        if (ori) {
          // Clip top/underside marks on an oriented box (angled table/crate/roof)
          // to the exact world-X and world-Z chords through (hx, hz) inside the OBB.
          const co = Math.cos(c.yaw), si = Math.sin(c.yaw);
          const dx0 = hx - c.cx, dz0 = hz - c.cz;
          const lx = dx0 * co - dz0 * si, lz = dx0 * si + dz0 * co;
          const chord = (vx, vz) => {
            let lo = -1e4, hi = 1e4;
            const slab = (p0, v, h) => {
              if (Math.abs(v) < 1e-6) { if (Math.abs(p0) > h) { lo = 1; hi = -1; } return; }
              let a = (-h - p0) / v, b = (h - p0) / v;
              if (a > b) { const w = a; a = b; b = w; }
              if (a > lo) lo = a; if (b < hi) hi = b;
            };
            slab(lx, vx, c.hw); slab(lz, vz, c.hd);
            return lo <= hi ? [lo, hi] : [-0.02, 0.02];
          };
          const cxR = chord(co, si), czR = chord(-si, co);
          _wf.a0 = hx + cxR[0]; _wf.a1 = hx + cxR[1];
          _wf.b0 = hz + czR[0]; _wf.b1 = hz + czR[1];
        } else {
          _wf.a0 = c.minX; _wf.a1 = c.maxX; _wf.b0 = c.minZ; _wf.b1 = c.maxZ;
        }
      }
      return _wf;
    }
    return null;
  }

  /* ============================================================
     THE DRAWN BOXES NO COLLIDER STANDS FOR. A door's frame and architrave,
     a sill, a dado rail, a shelf's edge, a round bar or a pipe (a thin
     cylinder along an axis) are drawn and have no collider, so a
     drop swept against the colliders alone flew straight through them. The
     static batch (core/batch.js batchStaticUnder) then merges them into tile
     buffers that keep no CPU copy (core/citystream.js freeStaticArrays), so
     they cannot be raycast afterwards. Just before it merges a root it hands
     it here (CBZ.goreNoteStatics), and every thin, axis-aligned, opaque box
     mesh that is not a collider's own mesh and does not move is written down
     as its world box (6 floats) in a 2 m grid. A chord tests the boxes in the
     cells it crosses: a slab test each, no raycast, no allocation. A box
     counts only while the group it was built under is drawn (refShown), so a
     hidden prison or a pulled building leaves no invisible trim catching
     blood. Cost: one pass over the root's meshes at batch time (box meshes
     read their 24 corners), ~24 bytes a box plus its grid entries, capped
     per root by the quality tier.
     ============================================================ */
  const DB_CELL = 2;
  let dbN = 0, dbB = new Float32Array(6 * 512), dbQ = new Uint32Array(512), dbO = new Uint16Array(512);
  const dbOwners = [], dbOwnT = [], dbOwnShown = [];   // owners held weakly: a pulled building is not pinned by its trim
  /* THE 2 m CELLS, AS CHAINS IN TYPED ARRAYS. A Map with a list a cell stood at 1.5 MB. A cell is hashed into one of
     16,384 chains and the chains keep no key: a box met from another cell of the same chain is slab-tested like any
     other and cannot be hit unless the chord really crosses it. [box, next] pairs, in the order they were filed. */
  const DB_CHAINS = 16384, dbHead = new Int32Array(DB_CHAINS), dbTail = new Int32Array(DB_CHAINS);
  let dbE = new Int32Array(2 * 1024), dbEn = 1;                     // (pair 0 means "no more")
  function dbChain(ix, iz) { return (Math.imul(ix, 0x9E3779B1) ^ Math.imul(iz, 0x85EBCA77)) >>> 18; }
  let dbQid = 0, dbFrame = 1, dbJail = 0;
  const dbSeen = new WeakSet();
  function dbGrow() {
    const n = dbQ.length * 2;
    const B = new Float32Array(n * 6); B.set(dbB); dbB = B;
    const Q = new Uint32Array(n); Q.set(dbQ); dbQ = Q;
    const O = new Uint16Array(n); O.set(dbO); dbO = O;
  }
  /* Whose owner is gone leaves the book: a street that is let go and comes again is a new street with new boxes, and the old
     ones stood here for good, each time he drove through. Looked at before a root is written down, done when a quarter is dead. */
  function dbLetGo() {
    const live = dbOwners.map(function (w) { const o = w && w.deref ? w.deref() : w; return !!o; });
    let keep = 0; for (let i = 0; i < dbN; i++) if (live[dbO[i]]) keep++;
    if (dbN - keep < 1024 || (dbN - keep) * 4 < dbN) return;
    const to = []; let k = 0;
    for (let i = 0; i < dbOwners.length; i++) if (live[i]) { to[i] = k; dbOwners[k] = dbOwners[i]; dbOwnT[k] = dbOwnT[i]; dbOwnShown[k] = dbOwnShown[i]; k++; }
    dbOwners.length = dbOwnT.length = dbOwnShown.length = k;
    let n = 512; while (n < keep) n *= 2;
    const B = new Float32Array(n * 6), O = new Uint16Array(n); dbHead.fill(0); dbTail.fill(0); dbE = new Int32Array(2 * 1024); dbEn = 1; k = 0;
    for (let i = 0; i < dbN; i++) {
      if (!live[dbO[i]]) continue;
      B.set(dbB.subarray(i * 6, i * 6 + 6), k * 6); O[k] = to[dbO[i]]; dbFile(k++, B);
    }
    dbB = B; dbO = O; dbQ = new Uint32Array(n); dbN = keep;
  }
  function dbFile(i, B) {
    const b = i * 6, ix1 = Math.floor(B[b + 3] / DB_CELL), iz1 = Math.floor(B[b + 5] / DB_CELL);
    for (let ix = Math.floor(B[b] / DB_CELL); ix <= ix1; ix++) for (let iz = Math.floor(B[b + 2] / DB_CELL); iz <= iz1; iz++) {
      const h = dbChain(ix, iz), last = dbTail[h];
      if (last && dbE[2 * last] === i) continue;          // (two of its own cells in one chain)
      if (2 * dbEn >= dbE.length) { const E = new Int32Array(dbE.length * 2); E.set(dbE); dbE = E; }
      dbE[2 * dbEn] = i; dbE[2 * dbEn + 1] = 0;
      if (last) dbE[2 * last + 1] = dbEn; else dbHead[h] = dbEn;
      dbTail[h] = dbEn++;
    }
  }
  // (the jail's root stays when the jail goes: core/prisonlazy.js)
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { const R = CBZ.prisonRoot; dbJail = 0; for (let i = 0; i < dbOwners.length; i++) { const w = dbOwners[i], o = w && w.deref ? w.deref() : w; if (o) for (let q = o; q; q = q.parent) if (q === R) { dbOwners[i] = null; break; } } dbLetGo(); });
  // (it may stop between two of the root's own parts: config.js CBZ.steps)
  const inSteps = CBZ.steps || function (gen) { return function () { const it = gen.apply(this, arguments); let r; do r = it.next(); while (!r.done); return r.value; }; };      // (a page without config.js: in one go)
  CBZ.goreNoteStatics = inSteps(function* (root, list) {      // (list: only these, right under the root: world/prisonkit.js pack)
    if (!root || !root.traverse) return 0;
    dbLetGo();
    const cap = Math.round(CBZ.qScale ? CBZ.qScale(12000, 40000) : 24000);
    const isRef = CBZ.colliderRefHas, refs = new Set();                 // (whose box is it: physics.js)
    if (!isRef) { const C = CBZ.colliders || []; for (let i = 0; i < C.length; i++) { const r = C[i] && C[i].ref; if (r) refs.add(r); } }
    if (!list) try { root.updateMatrixWorld(true); } catch (e) { /* as they are */ }
    const owners = new Map(), jail = root === CBZ.prisonRoot;
    let added = jail ? dbJail : 0;                    // (the jail comes a builder at a time: one cap for all of it)
    const noteW = new THREE.Matrix4();
    const note = function (o) {
      if (added >= cap || !o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || dbSeen.has(o)) return;
      const g = o.geometry, p = g && g.parameters;
      // a box, or a ROUND BAR / PIPE (a thin cylinder along a world axis:
      // its box is its square envelope, a few mm off the round on the
      // diagonals, which is the bar for a drop that hits it)
      const cyl = !!(p && g.type === "CylinderGeometry" && Math.max(p.radiusTop, p.radiusBottom) <= 0.08);
      if (!p || (g.type !== "BoxGeometry" && !cyl) || (isRef ? isRef(o) : refs.has(o))) return;
      const P = g.attributes && g.attributes.position;
      if (!P || !P.array || P.isInterleavedBufferAttribute || P.itemSize !== 3) return;
      const mat = o.material;
      if (!mat || Array.isArray(mat) || mat.transparent || mat.visible === false) return;
      // what swings or rides is not a box in the world; `top` is the group
      // directly under the root that the piece was built in
      let top = o;
      for (let a = o; a && a !== root; a = a.parent) {
        const ud = CBZ.dataOf ? CBZ.dataOf(a) : a.userData; if (ud && (ud.mover || ud.dynamic)) return;
        top = a;
      }
      const e = (CBZ.worldOf ? CBZ.worldOf(o, noteW) : o.matrixWorld).elements, A = P.array, n = P.count;
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let v = 0, q = 0; v < n; v++, q += 3) {
        const ax = A[q], ay = A[q + 1], az = A[q + 2];
        const wx = e[0] * ax + e[4] * ay + e[8] * az + e[12];
        const wy = e[1] * ax + e[5] * ay + e[9] * az + e[13];
        const wz = e[2] * ax + e[6] * ay + e[10] * az + e[14];
        if (wx < x0) x0 = wx; if (wx > x1) x1 = wx;
        if (wy < y0) y0 = wy; if (wy > y1) y1 = wy;
        if (wz < z0) z0 = wz; if (wz > z1) z1 = wz;
      }
      const sx = x1 - x0, sy = y1 - y0, sz = z1 - z0;
      const mn = Math.min(sx, sy, sz), mx = Math.max(sx, sy, sz);
      if (!(mn > 0.003) || mn > 0.3 || mx > 16) return;
      // axis-aligned only: a yawed box's envelope is not its surface
      const det = Math.abs(e[0] * (e[5] * e[10] - e[6] * e[9]) - e[4] * (e[1] * e[10] - e[2] * e[9]) + e[8] * (e[1] * e[6] - e[2] * e[5]));
      const cr = cyl ? Math.max(p.radiusTop, p.radiusBottom) : 0;
      const vol = (cyl ? 4 * cr * cr * p.height : p.width * p.height * p.depth) * det;
      if (!(vol > 0) || sx * sy * sz > vol * 1.03) return;
      const own = top === o ? root : top;
      let oi = owners.get(own);
      if (oi === undefined) {
        if (dbOwners.length >= 65535) return;
        oi = dbOwners.length; dbOwners.push(typeof WeakRef === "function" ? new WeakRef(own) : own); dbOwnT.push(0); dbOwnShown.push(0); owners.set(own, oi);
      }
      if (dbN >= dbQ.length) dbGrow();
      const b = dbN * 6;
      dbB[b] = x0; dbB[b + 1] = y0; dbB[b + 2] = z0; dbB[b + 3] = x1; dbB[b + 4] = y1; dbB[b + 5] = z1;
      dbO[dbN] = oi; dbQ[dbN] = 0;
      dbFile(dbN, dbB);
      dbSeen.add(o);
      dbN++; added++;
    };
    const tired = CBZ.pacer ? CBZ.pacer() : function () { return false; };
    if (list) { list.forEach(note); if (jail) dbJail = added; return added; }
    note(root);
    for (const c of root.children.slice()) { c.traverse(note); if (tired()) { yield; tired(true); } }
    if (jail) dbJail = added;
    return added;
  });
  // the nearest drawn box the segment enters before `len` -> a HIT record
  // (drawn: true, c: null) or null. A segment that starts inside a box (a
  // drop born in the trim) does not hit it.
  const _dbh = { kind: 0, c: null, t: 0, x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0, a0: 0, a1: 0, b0: 0, b1: 0, proved: true, drawn: true, glass: false };
  function drawnBoxHit(ox, oy, oz, dx, dy, dz, len) {
    if (!dbN || !(len > 0)) return null;
    const ex = ox + dx * len, ez = oz + dz * len;
    const ix0 = Math.floor(Math.min(ox, ex) / DB_CELL), ix1 = Math.floor(Math.max(ox, ex) / DB_CELL);
    const iz0 = Math.floor(Math.min(oz, ez) / DB_CELL), iz1 = Math.floor(Math.max(oz, ez) / DB_CELL);
    if ((ix1 - ix0 + 1) * (iz1 - iz0 + 1) > 25) return null;    // a chord is centimetres to a metre long
    const q = ++dbQid, B = dbB;
    let best = len, bi = -1, bax = 0, bsg = 0;
    for (let ix = ix0; ix <= ix1; ix++) for (let iz = iz0; iz <= iz1; iz++) {
      for (let e = dbHead[dbChain(ix, iz)]; e; e = dbE[2 * e + 1]) {
        const k = dbE[2 * e];
        if (dbQ[k] === q) continue;
        dbQ[k] = q;
        const b = k * 6;
        let tn = -Infinity, tf = best, ax = -1, sg = 0;
        if (dx > -1e-9 && dx < 1e-9) { if (ox < B[b] || ox > B[b + 3]) continue; }
        else {
          let ta = (B[b] - ox) / dx, tb = (B[b + 3] - ox) / dx;
          if (ta > tb) { const w = ta; ta = tb; tb = w; }
          if (ta > tn) { tn = ta; ax = 0; sg = dx > 0 ? -1 : 1; }
          if (tb < tf) tf = tb;
          if (tn > tf) continue;
        }
        if (dy > -1e-9 && dy < 1e-9) { if (oy < B[b + 1] || oy > B[b + 4]) continue; }
        else {
          let ta = (B[b + 1] - oy) / dy, tb = (B[b + 4] - oy) / dy;
          if (ta > tb) { const w = ta; ta = tb; tb = w; }
          if (ta > tn) { tn = ta; ax = 1; sg = dy > 0 ? -1 : 1; }
          if (tb < tf) tf = tb;
          if (tn > tf) continue;
        }
        if (dz > -1e-9 && dz < 1e-9) { if (oz < B[b + 2] || oz > B[b + 5]) continue; }
        else {
          let ta = (B[b + 2] - oz) / dz, tb = (B[b + 5] - oz) / dz;
          if (ta > tb) { const w = ta; ta = tb; tb = w; }
          if (ta > tn) { tn = ta; ax = 2; sg = dz > 0 ? -1 : 1; }
          if (tb < tf) tf = tb;
          if (tn > tf) continue;
        }
        if (ax < 0 || tn < 0 || tn >= best) continue;
        const oi = dbO[k];
        if (dbOwnT[oi] !== dbFrame) { dbOwnT[oi] = dbFrame; const ow = dbOwners[oi], o = ow && ow.deref ? ow.deref() : ow; dbOwnShown[oi] = o && refShown(o) === 1 ? 1 : 0; }
        if (!dbOwnShown[oi]) continue;
        best = tn; bi = k; bax = ax; bsg = sg;
      }
    }
    if (bi < 0) return null;
    const b = bi * 6, h = _dbh;
    h.t = best; h.x = ox + dx * best; h.y = oy + dy * best; h.z = oz + dz * best;
    if (bax === 1) {
      h.kind = bsg > 0 ? 1 : 2; h.nx = 0; h.ny = bsg; h.nz = 0;
      h.a0 = B[b]; h.a1 = B[b + 3]; h.b0 = B[b + 2]; h.b1 = B[b + 5];
    } else {
      h.kind = 0; h.ny = 0;
      h.nx = bax === 0 ? bsg : 0; h.nz = bax === 2 ? bsg : 0;
      // along the tangent (-nz, nx): a face across x runs along z, and back
      const u0 = bax === 0 ? h.nx * B[b + 2] : -h.nz * B[b], u1 = bax === 0 ? h.nx * B[b + 5] : -h.nz * B[b + 3];
      h.a0 = Math.min(u0, u1); h.a1 = Math.max(u0, u1);
      h.b0 = B[b + 1]; h.b1 = B[b + 4];
    }
    return h;
  }

  /* ============================================================
     BLOOD ON A VEHICLE LIES ON THE BODY. (OWNER: "BLOOD SPLATTERS ONTO
     VEHICLES LOOK FAKE AS FUCK. THEY TREAT THE VEHICLE AS FLAT SO
     FLOATING, BAD PHYSICS AGAIN.")

     ROOT CAUSE. Nothing in this file knew a car was a car. The only way blood
     reached one was wallFace(): an AABB scan of CBZ.colliders, which for a
     vehicle holds a BOX ROUND THE CAR (police.js's roadblock cruisers are a
     4 x 4 m square on a 1.9 x 4.7 m car; parked hardware a footprint box).
     The splat was a flat vertical quad on that box's face, at a guessed
     height (`y + 0.1..0.4`): 0.6-1.1 m clear of the doors and the bonnet,
     standing upright in the air beside the car — and on a curved panel even
     a quad seated at the right point leaves its edges hanging off the curve.
     Every other car (traffic, parked, the player's) had no collider at all,
     so a spray toward one went THROUGH it to the wall or the road behind.

     WHAT IT IS NOW.
       * The line the blood actually travels (the shot line as a ballistic
         arc under AIR_G, the run-over's contact) is RAYCAST against the
         vehicle's drawn meshes (merged buckets, baked shut doors, glass,
         wheels; never an occupant or another decal). A collider whose ref is
         a vehicle is no longer a wall: wallFace hands it here instead.
       * The mark is a PROJECTED DECAL (systems/surfacedecal.js): the host
         mesh's own triangles inside a box at the hit, clipped to it, so it
         lies on the hood's curve, wraps the fender, follows the windscreen's
         rake. Lift 1.5 mm along the interpolated normal + polygonOffset.
       * Each piece is a child of the mesh it was cut from, so it rides the
         car, swings with a door (a shut door is a baked merge: the live leaf,
         parked off the graph, gets its own piece in its shut pose, so the
         blood is on the leaf the moment it opens), and REFITS when
         crashdeform dents the host (barycentric re-evaluation, no new
         projection).
       * Paint: the floor layer's multiply filter, so the paint's own
         clearcoat and lighting come through. Glass: a thin translucent film
         that runs DOWN the pane (a shader smear along the projected gravity),
         drawn after the glass.
       * A SINGLE DROP that meets a car in flight stops on it and marks it the
         same way, a drop-sized piece (carOnChord), within the budgets: never
         pushing out a mark the car already wears, two new ones a frame.
       * Rain washes it, speed thins it. Per car cap 5, global cap rides the
         quality tier (10 phone .. 36), pooled meshes, materials and buffers.
  ============================================================ */
  const VD_PER_CAR = 5;
  function vdCap() { return Math.round(CBZ.qScale ? CBZ.qScale(10, 36) : 24); }
  const VD_OFF = 0.0015;            // lift along the surface normal (m)
  const VD_IN = 0.16, VD_OUT = 0.06; // the projector reaches this far under / over the hit
  const vehRecs = [];
  const VD_TIME = { value: 0 };     // one clock uniform object shared by every piece
  const VD_AUDIT = { stamps: 0, pieces: 0, glass: 0, refits: 0, misses: 0, released: 0 };

  function isVehicleRoot(o) {
    const u = o && o.userData;
    return !!(u && (u.carVisual || u.bodyKind || u.milKind || u.aircraftDims));
  }
  function vehicleRootOf(o) {
    for (let k = 0; o && k < 8; k++, o = o.parent) if (isVehicleRoot(o)) return o;
    return null;
  }
  // the car record behind a root (cityCars), for wake/speed
  function carOfRoot(root) {
    const L = CBZ.cityCars;
    if (L) for (let i = 0; i < L.length; i++) if (L[i] && L[i].group === root) return L[i];
    return null;
  }
  // root-local bounds, measured once per root (a car never changes size)
  const vehBoundsMemo = new WeakMap();
  const _vb = new THREE.Box3(), _vbm = new THREE.Matrix4(), _vbi = new THREE.Matrix4();
  function vehBounds(root) {
    let b = vehBoundsMemo.get(root);
    if (b) return b;
    root.updateWorldMatrix(true, true);
    _vbi.copy(root.matrixWorld).invert();
    const box = new THREE.Box3();
    vehMeshes(root, _vbList, false);
    for (let i = 0; i < _vbList.length; i++) {
      const m = _vbList[i], g = m.geometry;
      if (!g.boundingBox) g.computeBoundingBox();
      if (!g.boundingBox) continue;
      _vbm.multiplyMatrices(_vbi, m.matrixWorld);
      _vb.copy(g.boundingBox).applyMatrix4(_vbm);
      box.union(_vb);
    }
    _vbList.length = 0;
    if (box.isEmpty()) box.set(new THREE.Vector3(-1, 0, -2.5), new THREE.Vector3(1, 1.6, 2.5));
    const c = box.getCenter(new THREE.Vector3());
    b = { min: box.min.clone(), max: box.max.clone(), c, r: box.getSize(new THREE.Vector3()).length() * 0.5 };
    vehBoundsMemo.set(root, b);
    return b;
  }
  const _vbList = [];
  // the meshes blood can land on: drawn (below the root: a proxied car's
  // group is hidden while its instances draw it), not a body, not a decal,
  // never a floating crack/bullet-hole/livery overlay or interior cabin mesh.
  function vehMeshes(root, out, visOnly) {
    out.length = 0;
    (function walk(o, top) {
      if (!top && visOnly !== false && o.visible === false) return;
      if (o._bulletHole || o.name === "screen-crack" || o.name === "cabin_room" || o.name === "cabin_lite" || o.name === "cabin_screens" || o.name === "cabin_steer") return;
      const u = o.userData;
      if (u && (u.occupant || u.goreDecal || u.decal || u.noHit || u.fx || u.transient || u.roadPaint || u.charRig || u.pilot)) return;
      if (o.isMesh && !o.isSkinnedMesh && !o.isInstancedMesh && o.geometry && o.geometry.attributes &&
          o.geometry.attributes.position && o.material && !Array.isArray(o.material) &&
          o.material.visible !== false && !o.material.polygonOffset) out.push(o);
      const ch = o.children;
      for (let i = 0; i < ch.length; i++) walk(ch[i], false);
    })(root, true);
    return out;
  }

  // ---- which vehicles are near a line ----------------------------------------
  const _vehNoted = [];             // wallFace drops vehicle colliders here
  function noteVehicle(root) { if (_vehNoted.indexOf(root) < 0 && _vehNoted.length < 8) _vehNoted.push(root); }
  const _vehCand = [];
  const _vc = new THREE.Vector3();
  function vehicleCandidates(x, y, z, dx, dy, dz, len) {
    _vehCand.length = 0;
    for (let i = 0; i < _vehNoted.length; i++) _vehCand.push(_vehNoted[i]);
    const L = CBZ.cityCars;
    if (L) {
      const mx = x + dx * len * 0.5, mz = z + dz * len * 0.5, reach = len * 0.5 + 9;
      for (let i = 0; i < L.length && _vehCand.length < 8; i++) {
        const c = L[i], g = c && c.group;
        if (!g || !g.parent || c._sleep) continue;
        const ex = g.position.x - mx, ez = g.position.z - mz;
        if (ex * ex + ez * ez > reach * reach) continue;      // world-space prefilter (cars sit on the root)
        if (_vehCand.indexOf(g) < 0) _vehCand.push(g);
      }
    }
    // the honest test: the line against each car's own bounding sphere
    let n = 0;
    for (let i = 0; i < _vehCand.length; i++) {
      const g = _vehCand[i], b = vehBounds(g);
      g.updateWorldMatrix(true, false);
      _vc.copy(b.c).applyMatrix4(g.matrixWorld);
      const px = _vc.x - x, py = _vc.y - y, pz = _vc.z - z;
      let t = px * dx + py * dy + pz * dz; t = t < 0 ? 0 : (t > len ? len : t);
      const qx = px - dx * t, qy = py - dy * t, qz = pz - dz * t;
      if (qx * qx + qy * qy + qz * qz <= (b.r + 0.6) * (b.r + 0.6)) _vehCand[n++] = g;
    }
    _vehCand.length = n;
    return _vehCand;
  }

  // ---- the ray --------------------------------------------------------------
  const _vRay = new THREE.Raycaster();
  const _vFace = { distance: 0, point: new THREE.Vector3(), face: { normal: new THREE.Vector3() } };
  const _vHits = [], _vCars = [];
  const _vO = new THREE.Vector3(), _vD = new THREE.Vector3(), _vN3 = new THREE.Matrix3();
  const VH = { root: null, mesh: null, p: new THREE.Vector3(), n: new THREE.Vector3(), d: 0, glass: false };
  // the drawn meshes of these roots, world matrices fresh, and the box each
  // fills in the world: once per event, not once per chord of the arc
  // (`now`: for the drops of one step, which meet the same cars where they stand: gathered once a step)
  const _vStep = new Map();
  function gatherMeshes(roots, now) {
    _vCars.length = 0;
    for (let r = 0; r < roots.length; r++) {
      let R = now != null ? _vStep.get(roots[r]) : null;
      if (!R) {
        R = { root: roots[r], M: [], B: [] };
        roots[r].updateWorldMatrix(true, true);
        vehMeshes(roots[r], R.M, true);
        for (let i = 0; i < R.M.length; i++) if (CBZ.rayBox) CBZ.rayBox(R.M[i], R.B); else R.B.push(-Infinity, -Infinity, -Infinity, Infinity, Infinity, Infinity);      // (disaster.html has no core/losgrid.js)
        if (now != null) _vStep.set(roots[r], R);
      }
      _vCars.push(R);
    }
  }
  // nearest drawn vehicle surface on (o, dir) within len, over the gathered
  // meshes. dir unit. -> VH | null
  // (a drop goes a hand's breadth a step and a car is thirty meshes: only
  // those whose box it can reach are asked)
  function vehicleRay(ox, oy, oz, dx, dy, dz, len) {
    let best = null, bestD = len;
    _vO.set(ox, oy, oz); _vD.set(dx, dy, dz);
    _vRay.set(_vO, _vD); _vRay.near = 0; _vRay.far = len;
    if (CBZ.camera) _vRay.camera = CBZ.camera;
    const ex = ox + dx * len, ey = oy + dy * len, ez = oz + dz * len;
    const x0 = Math.min(ox, ex) - 1e-3, x1 = Math.max(ox, ex) + 1e-3, y0 = Math.min(oy, ey) - 1e-3, y1 = Math.max(oy, ey) + 1e-3, z0 = Math.min(oz, ez) - 1e-3, z1 = Math.max(oz, ez) + 1e-3;
    for (let c = 0; c < _vCars.length; c++) {
      const M = _vCars[c].M, B = _vCars[c].B;
      for (let i = 0, q = 0; i < M.length; i++, q += 6) {
        if (B[q] > x1 || B[q + 3] < x0 || B[q + 1] > y1 || B[q + 4] < y0 || B[q + 2] > z1 || B[q + 5] < z0) continue;
        const m = M[i];
        _vHits.length = 0;
        try { if (CBZ.rayMesh) CBZ.rayMesh(m, _vRay, _vHits, _vFace); else m.raycast(_vRay, _vHits); } catch (e) { continue; }
        for (let k = 0; k < _vHits.length; k++) {
          const h = _vHits[k];
          if (h.distance >= bestD || !h.face) continue;
          bestD = h.distance; _vRay.far = bestD; best = h; VH.root = _vCars[c].root; VH.mesh = m;
        }
      }
    }
    _vHits.length = 0;
    if (!best) return null;
    VH.p.copy(best.point); VH.d = bestD;
    _vN3.getNormalMatrix(VH.mesh.matrixWorld);
    VH.n.copy(best.face.normal).applyMatrix3(_vN3).normalize();
    if (VH.n.dot(_vD) > 0) VH.n.negate();                   // the side the blood came from
    VH.glass = vehGlass(VH.mesh);
    return VH;
  }
  // the blood's real path: a slug thrown at `sp` along (dx,dy,dz), falling
  // under AIR_G, marched in short chords. -> VH (with VH.t flight seconds) | null
  function vehicleArc(x, y, z, dx, dy, dz, sp, reach, roots) {
    if (!roots.length) return null;
    gatherMeshes(roots);
    let px = x, py = y, pz = z, vx = dx * sp, vy = dy * sp, vz = dz * sp, run = 0, t = 0;
    const DT = 0.035;
    for (let s = 0; s < 24 && run < reach; s++) {
      const nx = px + vx * DT, ny = py + vy * DT - 0.5 * AIR_G * DT * DT, nz = pz + vz * DT;
      const sx = nx - px, sy = ny - py, sz = nz - pz, sl = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1e-6;
      const h = vehicleRay(px, py, pz, sx / sl, sy / sl, sz / sl, sl);
      if (h) { h.t = t + DT * (h.d / sl); h.run = run + Math.hypot(sx, sz) * (h.d / sl); _vCars.length = 0; return h; }
      run += Math.hypot(sx, sz); t += DT;
      vy -= AIR_G * DT; px = nx; py = ny; pz = nz;
      if (py < -0.5) break;
    }
    _vCars.length = 0;   // never pin a car that later leaves the world
    return null;
  }
  function vehGlass(m) {
    const mat = m && m.material;
    if (!mat) return false;
    if (m.userData && m.userData.carGlass) return true;
    if (mat._bodyPaint || mat._playerCarOwned) return false;
    if (mat.transmission > 0) return true;
    return !!(mat.transparent && (mat.opacity == null || mat.opacity < 0.95));
  }

  // ---- the decal pieces: pooled mesh + geometry + material per look ----------
  const VD_VS = [
    "uniform vec4 uCell; uniform vec4 uT; uniform vec4 uFx;",
    "uniform vec3 uTx; uniform vec3 uTy; uniform float uTime;",
    "varying vec2 vUv; varying vec2 vB; varying vec4 vS;",
    "varying vec3 vN; varying vec3 vTx; varying vec3 vTy; varying vec3 vView;",
    // LD_FS's wall clip: a projected piece is already cut to its host's triangles
    "varying vec2 vF; varying vec4 vC; varying vec4 vG;",
    "void main() {",
    "  vF = vec2(0.0); vC = vec4(-1e4, 1e4, -1e4, 1e4); vG = vec4(position.xz + position.yy, 0.2, 0.0);",
    "  vUv = uCell.xy + uCell.zw * uv; vB = vec2(0.0);",
    "  float age = max(0.0, uTime - uT.x);",
    "  float g = uT.y > 0.0 ? clamp(age / uT.y, 0.0, 1.0) : 1.0;",
    "  g = uT.w + (1.0 - uT.w) * (1.0 - pow(1.0 - g, 2.2));",
    "  vS = vec4(mix(1.0, uFx.w, g) + uFx.z, clamp(age / uT.z, 0.0, 1.0), uFx.x, uFx.y);",
    "  if (uTime < uT.x) vS.x = 2.0;",                  // still in the air: nothing on the panel yet
    "  mat3 m3 = mat3(modelMatrix);",
    "  vN = normalize(m3 * normal); vTx = normalize(m3 * uTx); vTy = normalize(m3 * uTy);",
    "  vec4 wp = modelMatrix * vec4(position, 1.0);",
    "  vView = cameraPosition - wp.xyz;",
    "  gl_Position = projectionMatrix * viewMatrix * wp;",
    "}",
  ].join("\n");
  // GLASS: a thin film you see the cabin through, run down the pane. The
  // field is smeared along the pane's projected gravity (uDown, in cell uv),
  // every tap clamped inside this cell so nothing bleeds in from the atlas.
  const VD_FS_GLASS = [
    "uniform sampler2D uMap; uniform vec4 uCell; uniform vec2 uDown; uniform float uLight; uniform vec3 uSun;",
    "varying vec2 vUv; varying vec4 vS;",
    "varying vec3 vN; varying vec3 vTx; varying vec3 vTy; varying vec3 vView;",
    "float tap(vec2 q) { return texture2D(uMap, clamp(q, uCell.xy, uCell.xy + uCell.zw)).r; }",
    "void main() {",
    "  vec4 t = texture2D(uMap, vUv);",
    "  vec2 st = uDown * uCell.zw * 0.075;",
    "  float f = max(t.r, max(tap(vUv - st) * 0.85, max(tap(vUv - st * 2.0) * 0.68, tap(vUv - st * 3.3) * 0.48)));",
    "  float thr = vS.x;",
    "  float c = smoothstep(thr, thr + 0.03, f) * vS.z;",
    "  float dist = length(vView);",
    "  c *= 1.0 - smoothstep(48.0, 72.0, dist);",
    "  if (c < 0.004) discard;",
    "  float depth = clamp((f - thr) / 0.32, 0.0, 1.0);",
    "  float body = clamp(depth * vS.w * (0.6 + 0.5 * t.g), 0.0, 1.0) * 0.6;",
    "  float dry = clamp(vS.y * (1.4 - depth * 0.6), 0.0, 1.0);",
    "  vec3 fresh = mix(vec3(0.46, 0.035, 0.03), vec3(0.28, 0.012, 0.01), body);",
    "  vec3 dried = mix(vec3(0.30, 0.075, 0.045), vec3(0.17, 0.04, 0.025), body);",
    "  vec3 F = mix(fresh, dried, dry);",
    "  float wet = (1.0 - dry) * (1.0 - dry);",
    "  vec3 V = normalize(vView);",
    "  vec3 N = dot(vN, V) < 0.0 ? -vN : vN;",
    "  float spec = smoothstep(0.15, 0.85, pow(max(dot(N, normalize(uSun + V)), 0.0), 300.0));",
    "  F = mix(F * uLight, vec3(0.9, 0.85, 0.85) * uLight, clamp(wet * spec * 0.5, 0.0, 0.5));",
    "  gl_FragColor = vec4(F, c * (0.34 + 0.46 * body + wet * spec * 0.2));",
    "}",
  ].join("\n");
  const vdFree = { paint: [], glass: [] };
  function vdMaterial(glass) {
    const u = {
      uMap: { value: landAtlas() }, uTime: VD_TIME, uLight: LD_LIGHT, uSun: LD_SUN,
      uCell: { value: new THREE.Vector4() }, uT: { value: new THREE.Vector4() }, uFx: { value: new THREE.Vector4() },
      uTx: { value: new THREE.Vector3(1, 0, 0) }, uTy: { value: new THREE.Vector3(0, 1, 0) },
      uDown: { value: new THREE.Vector2(0, -1) },
    };
    const o = {
      uniforms: u, vertexShader: VD_VS, fragmentShader: glass ? VD_FS_GLASS : LD_FS,
      transparent: true, depthWrite: false, depthTest: true, side: THREE.FrontSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      fog: false, lights: false,
    };
    if (!glass) {
      // laid on like the floor's (LD_FS writes colour x coverage): this kept
      // the old 2x multiply after the floor had left it, and no light reached
      // it at all, so what a car wore was black with a black rim
      o.blending = THREE.CustomBlending; o.blendEquation = THREE.AddEquation; o.toneMapped = false;
      o.blendSrc = THREE.OneFactor; o.blendDst = THREE.OneMinusSrcAlphaFactor;
      o.blendSrcAlpha = THREE.ZeroFactor; o.blendDstAlpha = THREE.OneFactor;
    }
    const m = new THREE.ShaderMaterial(o); if (CBZ.smokeAir) CBZ.smokeAir.own(m);
    m._shared = true;                 // a car being scrapped must not dispose a pooled piece's material
    return m;
  }
  function vdPiece(glass) {
    const L = glass ? vdFree.glass : vdFree.paint;
    let p = L.pop();
    if (!p) {
      const geo = new THREE.BufferGeometry(), mat = vdMaterial(glass);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.matrixAutoUpdate = false;  // the geometry is in the host's own space: identity
      mesh.raycast = CBZ.noRay;  // a stain is never a surface
      mesh.castShadow = mesh.receiveShadow = false;
      mesh.userData.goreDecal = true; // crashdeform / carinstances / the blood's own ray skip it
      mesh.name = glass ? "gore-car-glass" : "gore-car-paint";
      p = { mesh, geo, mat, glass, host: null, d: null, srcGeo: null, ver: -1, pos: null, nrm: null, off: VD_OFF };
    }
    // (a car that burns out paints everything on it black, stains too: a piece
    // that comes back from the pool gets its own material again)
    p.mesh.material = p.mat;
    return p;
  }
  function vdRelease(p) {
    if (p.mesh.parent) p.mesh.parent.remove(p.mesh);
    p.host = null; p.d = null; p.srcGeo = null;
    // The pool reuses the mesh and material, never the old vertex buffers.
    // Let the driver release them when the mark disappears, even if the next
    // crowd encounter needs fewer pieces.
    p.geo.dispose();
    p.geo.deleteAttribute("position"); p.geo.deleteAttribute("normal"); p.geo.deleteAttribute("uv");
    p.pos = p.nrm = null;
    (p.glass ? vdFree.glass : vdFree.paint).push(p);
  }
  function vdFit(p) {
    const ok = CBZ.surfaceDecal.refit(p.d, p.host.geometry, p.off, p.pos, p.nrm);
    p.srcGeo = p.host.geometry;
    p.ver = p.srcGeo.attributes.position.version;
    if (!ok) return false;
    p.geo.attributes.position.needsUpdate = true;
    p.geo.attributes.normal.needsUpdate = true;
    p.geo.computeBoundingSphere();
    return true;
  }

  // ---- stamping -------------------------------------------------------------
  const _bx = new THREE.Vector3(), _by = new THREE.Vector3(), _bz = new THREE.Vector3();
  const _bW = new THREE.Matrix4(), _bWi = new THREE.Matrix4(), _toBox = new THREE.Matrix4(), _hW = new THREE.Matrix4();
  const _hWi = new THREE.Matrix4(), _vt = new THREE.Vector3(), _bs = new THREE.Sphere();
  const _tgt = [], _tgtW = [];
  /* vehicleStamp(hit, sx, sy, cell, o) — a decal sx x sy metres on the body at
     hit.p, facing hit.n. o: { tx,ty,tz travel dir (the cell's +v runs along
     it; else spun at random), growT, dryT, grow0, thick, thrEnd, delay } */
  /* ONE STAMP A FRAME. A mark on a car is cut out of every panel it touches
     (tens of thousands of triangles looked through); a man who met bumper,
     bonnet and glass in one step paid for three. The others wait their turn,
     kept in the car's own space, because it drives on. */
  const vdWait = [];
  let vdDone = false;
  function vehicleStamp(hit, sx, sy, cell, o) {
    const SD = CBZ.surfaceDecal;
    if (!SD || !hit) return null;
    o = o || NO_OPTS;
    const root = hit.root;
    if (vdDone) {
      if (vdWait.length >= 6) return null;
      const inv = _hWi.copy(root.matrixWorld).invert(), c = Object.assign({}, o);
      if (o.tx != null) c.dir = new THREE.Vector3(o.tx, o.ty || 0, o.tz || 0).transformDirection(inv);
      vdWait.push({ root: root, glass: hit.glass, p: hit.p.clone().applyMatrix4(inv), n: hit.n.clone().transformDirection(inv), sx: sx, sy: sy, cell: cell, o: c });
      return true;
    }
    vdDone = true;
    // budgets: this car's oldest mark, then the oldest anywhere, give way
    let mine = 0, oldest = -1;
    for (let i = 0; i < vehRecs.length; i++) if (vehRecs[i].root === root) { mine++; if (oldest < 0) oldest = i; }
    if (mine >= VD_PER_CAR && oldest >= 0) vdDrop(oldest);
    while (vehRecs.length >= vdCap()) vdDrop(0);
    // the projector: z out of the panel, y along the blood's travel in the panel
    _bz.copy(hit.n);
    let have = false;
    if (o.tx != null) {
      _by.set(o.tx, o.ty || 0, o.tz || 0);
      _by.addScaledVector(_bz, -_by.dot(_bz));
      have = _by.lengthSq() > 1e-4;
    }
    if (!have) {
      _by.set(0, 1, 0).addScaledVector(_bz, -_bz.y);
      if (_by.lengthSq() < 1e-4) _by.set(1, 0, 0).addScaledVector(_bz, -_bz.x);
      _by.normalize().applyAxisAngle(_bz, Math.random() * 6.2832);
    }
    _by.normalize();
    _bx.crossVectors(_by, _bz).normalize();
    const vIn = hit.glass ? 0.07 : VD_IN;
    const vOut = hit.glass ? 0.045 : VD_OUT;
    const depth = vIn + vOut;
    _vt.copy(hit.p).addScaledVector(_bz, (vOut - vIn) * 0.5);
    _bW.makeBasis(_bx.clone().multiplyScalar(sx), _by.clone().multiplyScalar(sy), _bz.clone().multiplyScalar(depth));
    _bW.setPosition(_vt);
    _bWi.copy(_bW).invert();
    const bR = 0.5 * Math.sqrt(sx * sx + sy * sy + depth * depth);

    // WHAT IT IS CUT OUT OF: every drawn mesh of this vehicle, plus each door
    // leaf and trunk lid parked off the graph (vehicles.js bakeShutDoors),
    // posed shut — so the blood is already on the leaf when the door or trunk opens
    root.updateWorldMatrix(true, true);
    vehMeshes(root, _tgt, true);
    _tgtW.length = 0;
    for (let i = 0; i < _tgt.length; i++) _tgtW.push(_tgt[i].matrixWorld);
    const vis = (root.userData && root.userData.carVisual) || root;
    const rig = vis._cbzDoorRig || root._cbzDoorRig;
    if (rig && !rig.split) {
      const leaves = rig.lid ? (rig.doors || []).concat([rig.lid]) : (rig.doors || []);
      for (let di = 0; di < leaves.length; di++) {
        const g = leaves[di];
        if (!g || g.parent) continue;
        g.updateMatrix();
        for (let k = 0; k < g.children.length; k++) {
          const m = g.children[k];
          if (!m.isMesh || !m.geometry || !m.geometry.attributes || !m.geometry.attributes.position) continue;
          if (!m.material || Array.isArray(m.material) || m.material.polygonOffset) continue;
          m.updateMatrix();
          _tgt.push(m);
          _tgtW.push(new THREE.Matrix4().multiplyMatrices(vis.matrixWorld, g.matrix).multiply(m.matrix));
        }
      }
    }
    const rec = { root, car: carOfRoot(root), pieces: [], t: 0, hold: o.hold || 75, fade: 14, wash: 0, glass: false };
    const now = ldClock + (o.delay || 0);
    for (let i = 0; i < _tgt.length; i++) {
      const host = _tgt[i], W = _tgtW[i], geo = host.geometry;
      if (!geo.boundingSphere) geo.computeBoundingSphere();
      if (geo.boundingSphere) {
        _bs.copy(geo.boundingSphere).applyMatrix4(W);
        if (_bs.center.distanceTo(_vt) > _bs.radius + bR) continue;
      }
      _toBox.multiplyMatrices(_bWi, W);
      const d = SD.project(geo, _toBox.elements, { minFacing: 0.16, maxTris: 900 });
      if (!d) continue;
      const glass = vehGlass(host);
      const p = vdPiece(glass);
      p.host = host; p.d = d;
      p.off = VD_OFF / Math.max(1e-4, W.getMaxScaleOnAxis());   // the lift is metres in the WORLD
      p.pos = new Float32Array(d.n * 3); p.nrm = new Float32Array(d.n * 3);
      p.geo.setAttribute("position", new THREE.BufferAttribute(p.pos, 3));
      p.geo.setAttribute("normal", new THREE.BufferAttribute(p.nrm, 3));
      p.geo.setAttribute("uv", new THREE.BufferAttribute(d.uv, 2));
      if (!vdFit(p)) { vdRelease(p); continue; }
      // the shader's tangent frame and the pane's down, in the host's space
      _hWi.copy(W).invert();
      const U = p.mesh.material.uniforms;
      U.uTx.value.copy(_bx).transformDirection(_hWi);
      U.uTy.value.copy(_by).transformDirection(_hWi);
      U.uCell.value.set(cell[0], cell[1], cell[2], cell[2]);
      U.uT.value.set(now, o.growT != null ? o.growT : 0.14, Math.max(0.5, o.dryT || 22), o.grow0 != null ? o.grow0 : 0.3);
      U.uFx.value.set(1, glass ? 0.6 : (o.thick || 0.85), 0, o.thrEnd || 0.07);
      // gravity in the box's uv: blood runs down the pane
      const gx = -_bx.y, gy = -_by.y, gl = Math.hypot(gx, gy);
      U.uDown.value.set(gl > 0.05 ? gx / gl : 0, gl > 0.05 ? gy / gl : -1);
      p.mesh.renderOrder = (host.renderOrder | 0) + 1;
      host.add(p.mesh);
      rec.pieces.push(p);
      if (glass) { rec.glass = true; VD_AUDIT.glass++; }
      VD_AUDIT.pieces++;
    }
    _tgt.length = 0; _tgtW.length = 0;
    if (!rec.pieces.length) { VD_AUDIT.misses++; return null; }
    // a proxied car is drawn by carinstances' pools, which cannot draw a
    // ShaderMaterial: wake it (it then declines to re-proxy while it wears blood)
    if (rec.car && rec.car._proxy && CBZ.cityWakeCar) CBZ.cityWakeCar(rec.car);
    VD_AUDIT.stamps++;
    vehRecs.push(rec);
    return rec;
  }
  function vdNext() {
    if (vdDone) { vdDone = false; return; }                  // (this frame had its one)
    while (vdWait.length) {
      const w = vdWait.shift();
      if (refShown(w.root) < 0) continue;
      const M = w.root.matrixWorld;
      w.p.applyMatrix4(M); w.n.transformDirection(M);
      if (w.o.dir) { w.o.dir.transformDirection(M); w.o.tx = w.o.dir.x; w.o.ty = w.o.dir.y; w.o.tz = w.o.dir.z; }
      vehicleStamp(w, w.sx, w.sy, w.cell, w.o);
      return;
    }
  }
  function vdDrop(i) {
    const r = vehRecs[i];
    for (let k = 0; k < r.pieces.length; k++) vdRelease(r.pieces[k]);
    vehRecs.splice(i, 1);
    VD_AUDIT.released++;
  }
  // per frame: follow dents, fade, wash, let go of cars that left the world
  function updateVehicleBlood(dt) {
    VD_TIME.value = ldClock;
    const W = CBZ.weather;
    const rain = W && W.raining ? Math.max(0, (W.intensity || 0) * (1 - (W.snow || 0))) : 0;
    for (let i = vehRecs.length - 1; i >= 0; i--) {
      const r = vehRecs[i];
      if (refShown(r.root) < 0) { vdDrop(i); continue; }
      // (the clock of its fading stands still while he looks at the car)
      if (r.t < r.hold || !r.car || !r.car.pos || offLens(r.car.pos, 70)) r.t += dt;
      // RAIN rinses a car (a few tens of seconds in a downpour); SPEED thins
      // a wet film off the paint, never what has already dried on
      const c = r.car;
      const sp = c ? Math.max(Math.abs(c.v || 0), Math.hypot(c.vx || 0, c.vz || 0)) : 0;
      r.wash = Math.min(1, r.wash + dt * (rain * 0.035 + (r.t < 25 ? Math.max(0, sp - 12) * 0.0025 : 0)));
      const fadeOut = r.t > r.hold ? Math.max(0, 1 - (r.t - r.hold) / r.fade) : 1;
      const a = fadeOut * (1 - r.wash);
      if (a <= 0.003) { vdDrop(i); continue; }
      for (let k = 0; k < r.pieces.length; k++) {
        const p = r.pieces[k], h = p.host;
        // a dent (crashdeform displaces in place, or swaps a same-layout clone):
        // put the blood back on the new surface. A far LOD twin has another
        // layout: refit refuses it and the mark keeps its last fit.
        const g = h.geometry, pa = g && g.attributes && g.attributes.position;
        if (pa && (g !== p.srcGeo || pa.version !== p.ver)) { vdFit(p); VD_AUDIT.refits++; }
        const uFx = p.mesh && p.mesh.material && p.mesh.material.uniforms && p.mesh.material.uniforms.uFx;
        if (!uFx || !uFx.value) { vdRelease(p); r.pieces.splice(k, 1); k--; continue; }
        uFx.value.x = a;
      }
      if (!r.pieces.length) vdDrop(i);
    }
  }

  /* RUN OVER: the body meets the car's nose (or tail, reversing) at the
     bumper, and at speed folds onto the bonnet and into the windscreen.
     Rays come in from outside the car at the victim's side offset, so they
     hit the panels he actually hit. */
  function runOverBlood(car, x, y, z, amt) {
    const g = car && car.group;
    if (!g || !g.parent || !CBZ.surfaceDecal) return;
    const b = vehBounds(g);
    const h0 = car.heading != null ? car.heading : g.rotation.y;
    let fx = Math.sin(h0), fz = Math.cos(h0);
    // which end met him
    const rx = x - g.position.x, rz = z - g.position.z;
    if (rx * fx + rz * fz < 0) { fx = -fx; fz = -fz; }
    const lx = fz, lz = -fx;                            // across the car
    const half = Math.max(1.6, Math.max(Math.abs(b.min.z), Math.abs(b.max.z)));
    const halfW = Math.max(0.6, (b.max.x - b.min.x) * 0.5);
    let side = rx * lx + rz * lz;
    side = Math.max(-halfW * 0.8, Math.min(halfW * 0.8, side));
    const ox = g.position.x + fx * (half + 1.2) + lx * side, oz = g.position.z + fz * (half + 1.2) + lz * side;
    const base = g.position.y;
    gatherMeshes([g]);
    const spd = Math.max(Math.abs(car.v || 0), Math.hypot(car.vx || 0, car.vz || 0));
    // the bumper / grille at the knee-to-hip line
    let h = vehicleRay(ox, base + 0.62, oz, -fx, 0, -fz, half + 2.5);
    if (h) vehicleStamp(h, 0.55 + amt * 0.2, 0.55 + amt * 0.2, CELL_SPLAT[1], { growT: 0.1, grow0: 0.5, dryT: 24 });
    // the body folds onto the bonnet and the head meets the screen: a ray
    // dropping in from above the nose toward the cabin
    if (spd > 9) {
      const dl = Math.hypot(1, 0.75);
      h = vehicleRay(ox + fx * 0.4, base + 2.4, oz + fz * 0.4, -fx / dl, -0.75 / dl, -fz / dl, half + 4);
      if (h) vehicleStamp(h, 0.5 + amt * 0.25, 0.85 + amt * 0.3, CELL_SPLAT[0], { tx: -fx, ty: 0, tz: -fz, growT: 0.08, grow0: 0.6, dryT: 26 });
    }
    _vCars.length = 0;
  }
  /* WHERE HE ACTUALLY HIT IT (city/carstrike.js). The strike knows the
     contact: the point on the panel and the direction INTO the car. A short
     ray from just outside along that line finds the real triangle (bumper,
     bonnet, screen glass, roof) and the mark is laid there, sized to what
     hit it. runOverBlood's three guessed rays stay for a body that got no
     full strike. */
  CBZ.goreCarStrike = function (car, x, y, z, dx, dy, dz, amt) {
    const g = car && car.group;
    if (!g || !g.parent || !CBZ.surfaceDecal) return false;
    const l = Math.hypot(dx, dy, dz);
    if (!(l > 1e-6)) return false;
    dx /= l; dy /= l; dz /= l;
    gatherMeshes([g]);
    const h = vehicleRay(x - dx * 0.45, y - dy * 0.45, z - dz * 0.45, dx, dy, dz, 1.1);
    let ok = false;
    if (h) {
      const a = Math.max(0.2, Math.min(1.2, amt || 0.7));
      const S = 0.4 + a * 0.35;
      vehicleStamp(h, S, S * (dy < -0.5 ? 1.25 : 1), CELL_SPLAT[a > 0.8 ? 0 : 1], { tx: dx, ty: 0, tz: dz, growT: 0.08, grow0: 0.55, dryT: 26 });
      ok = true;
    }
    _vCars.length = 0;
    return ok;
  };
  // washed (city/venue_grounds.js): every mark on this car goes; how many there were
  CBZ.goreWashCar = function (car) {
    const g = car && car.group; let n = 0;
    if (g) for (let i = vehRecs.length - 1; i >= 0; i--) if (vehRecs[i].root === g) { vdDrop(i); n++; }
    return n;
  };
  function nearestCar(x, z, r) {
    const L = CBZ.cityCars;
    let best = null, bd = r * r;
    if (L) for (let i = 0; i < L.length; i++) {
      const c = L[i], g = c && c.group;
      if (!g || !g.parent) continue;
      const dx = g.position.x - x, dz = g.position.z - z, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = c; }
    }
    return best;
  }
  /* the ratchet: `floatMm` is the worst distance, in mm, between any live
     vehicle-blood vertex and the panel triangle it was cut from, on the
     panel's CURRENT shape (so a dent the decal failed to follow shows up). */
  function vehicleAudit() {
    let pieces = 0, glass = 0, worst = 0;
    for (let i = 0; i < vehRecs.length; i++) {
      const r = vehRecs[i];
      for (let k = 0; k < r.pieces.length; k++) {
        const p = r.pieces[k], d = p.d, P = p.host.geometry.attributes.position;
        pieces++; if (p.glass) glass++;
        if (!P || P.count !== d.count) continue;
        for (let v = 0; v < d.n; v++) {
          const i0 = d.src[v * 3], i1 = d.src[v * 3 + 1], i2 = d.src[v * 3 + 2];
          const ax = P.getX(i0), ay = P.getY(i0), az = P.getZ(i0);
          const ex = P.getX(i1) - ax, ey = P.getY(i1) - ay, ez = P.getZ(i1) - az;
          const fx = P.getX(i2) - ax, fy = P.getY(i2) - ay, fz = P.getZ(i2) - az;
          let nx = ey * fz - ez * fy, ny = ez * fx - ex * fz, nz = ex * fy - ey * fx;
          const nl = Math.hypot(nx, ny, nz);
          if (!(nl > 0)) continue;
          const q = v * 3;
          const dist = Math.abs((p.pos[q] - ax) * nx + (p.pos[q + 1] - ay) * ny + (p.pos[q + 2] - az) * nz) / nl;
          if (dist > worst) worst = dist;
        }
      }
    }
    return Object.assign({ live: vehRecs.length, livePieces: pieces, liveGlass: glass, floatMm: +(worst * 1000).toFixed(2), cap: vdCap() }, VD_AUDIT);
  }
  // the drops of a spray whose line met a car stop ON it (the spatter decal
  // already stands for them) instead of falling through the body to the road
  const VV_MAX = 8;
  const VV_INV = new Float32Array(VV_MAX * 16), VV_B = new Float32Array(VV_MAX * 6);
  const VV_GEN = new Uint16Array(VV_MAX);
  let vvCursor = 0, airVV = -1;
  function vehicleVolume(root) {
    const k = vvCursor; vvCursor = (vvCursor + 1) % VV_MAX;
    const b = vehBounds(root);
    _hWi.copy(root.matrixWorld).invert();
    VV_INV.set(_hWi.elements, k * 16);
    VV_B[k * 6] = b.min.x; VV_B[k * 6 + 1] = b.min.y; VV_B[k * 6 + 2] = b.min.z;
    VV_B[k * 6 + 3] = b.max.x; VV_B[k * 6 + 4] = b.max.y; VV_B[k * 6 + 5] = b.max.z;
    VV_GEN[k] = (VV_GEN[k] + 1) & 0xffff;
    return k;
  }
  function inVolume(k, x, y, z) {
    const e = VV_INV, o = k * 16, B = VV_B, q = k * 6;
    const lx = e[o] * x + e[o + 4] * y + e[o + 8] * z + e[o + 12];
    if (lx < B[q] || lx > B[q + 3]) return false;
    const ly = e[o + 1] * x + e[o + 5] * y + e[o + 9] * z + e[o + 13];
    if (ly < B[q + 1] || ly > B[q + 4] * 0.92) return false;
    const lz = e[o + 2] * x + e[o + 6] * y + e[o + 10] * z + e[o + 14];
    return lz >= B[q + 2] && lz <= B[q + 5];
  }
  /* a spray's exit cone toward a car: one spatter where the cone's centre
     line meets the body, flight-delayed, sized by the burst; its drops are
     swallowed by the car's volume. -> the car volume index (or -1). A car
     behind the first wall on the line (wallT) is not reached. */
  function vehicleSpray(ex, ey, ez, dx, dy, dz, amt, head, wallT) {
    if (!CBZ.surfaceDecal) return -1;
    const l = Math.hypot(dx, dy, dz) || 1; dx /= l; dy /= l; dz /= l;
    const reach = Math.min(3.4, wallT);
    const roots = vehicleCandidates(ex, ey, ez, dx, dy, dz, reach + 0.5);
    if (!roots.length) return -1;
    const h = vehicleArc(ex, ey, ez, dx, dy + 0.08, dz, 6.5, reach, roots);
    if (!h || h.run > wallT) return -1;
    const S = (0.32 + 0.3 * Math.min(1.4, amt)) * (head ? 1.3 : 1);
    vehicleStamp(h, S, S * 1.15, CELL_SPLAT[0], { tx: dx, ty: dy, tz: dz, growT: 0.1, grow0: 0.4, dryT: 14 + amt * 10, thick: 0.7, delay: h.t });
    return vehicleVolume(h.root);
  }

  // ---- WHAT TOOK THE HEAD decides if it comes apart ---------------------------
  // (user-filmed: every pistol headshot popped the skull — that's not how a
  // handgun works). The kill context carries the player's weapon key (imp.wkey,
  // fpsmode threads it) or an NPC/cop attacker whose .weapon names the gun:
  // Body parts stay attached for every ordinary bullet. Only a muzzle-close
  // shotgun has enough distributed impulse to sever; sniper/rifle/pistol rounds
  // still get direction, a wound, mist and a hard ragdoll reaction.
  function weaponKey(imp) {
    let k = imp ? (imp.wkey || (imp.attacker && imp.attacker.weapon) || "") : "";
    return ("" + k).toLowerCase();
  }
  // GORE_DECAP_SHOTGUN: the head-off read is independently revertible. Flag off
  // → a muzzle-close shotgun headshot keeps the head on (intact ragdoll + wound).
  function decapShotgunOn() { return !CBZ.CONFIG || CBZ.CONFIG.GORE_DECAP_SHOTGUN !== false; }
  // ---- BLUNT KILL: teeth knocked loose by the killing blow -------------------
  // tiny dry pieces (teeth scatter and STAY — they're the receipt of a
  // beating). The blood is whatever the blows opened (vitals' lacerations),
  // bleeding where it is; the blow itself threw what was already on his face.
  function bluntBurst(x, y, z, dx, dz, hasDir) {
    const n = 4 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const fx = hasDir ? dx * (2.5 + Math.random() * 2.5) : (Math.random() - 0.5) * 4;
      const fz = hasDir ? dz * (2.5 + Math.random() * 2.5) : (Math.random() - 0.5) * 4;
      const b = spawnBit(x, y + 1.1, z,        // y already arrives chest-high — +1.1 = the mouth
        fx + (Math.random() - 0.5) * 2, 2.5 + Math.random() * 3, fz + (Math.random() - 0.5) * 2,
        0.045 + Math.random() * 0.035, TOOTH, "gib");
      if (b) b.bled = true;          // teeth are dry — nothing bleeds where one lands
    }
  }

  /* ---- THE HOLE HE DRAINS FROM ---------------------------------------------
     A kill leaves the body a wound to empty through. When the killing blow
     opened one that something already keeps (vitals.js: the round, the blade,
     the split scalp), that is it, and nothing is added. When nothing does
     (CBZ.aiKill with no cause, an NPC shot by an NPC in a mode with no
     vitals record, a blast, a fall, the island's causes), the hole is opened
     HERE, on the part that was hit, at the point that was hit (no point:
     the kill's own height, chest-high, or the head for a headshot). A dead
     heart pushes nothing, so it is a drain: what a hole of that kind lets
     out by gravity over a few minutes (KILL_DRAIN: ml in all, falling off
     with tau 34 s, sooner from a broken skull; a lying body's low holes drain faster than its high ones,
     see A WOUND BLEEDS). It drips while the body falls, soaks his clothes,
     and comes out from under his outline once he is down. */
  const KILL_DRAIN = { shot: 600, head: 550, blast: 1200, blade: 850, blunt: 140, bite: 850, fall: 1300 };
  // (a skull broken open, a body burst on the ground or by a blast: most of it is out in the first quarter of a minute)
  const KILL_TAU = { shot: 34, head: 20, blast: 16, fall: 13 };
  function killWound(actor, x, y, z, how) {
    if (!actor || bleedsAlready(actor)) return null;
    const ml = KILL_DRAIN[how] || KILL_DRAIN.shot, tau = KILL_TAU[how] || KILL_TAU.shot;
    return woundOn(actor, x, y, z, { lps: ml / tau / 1000, tau: tau, site: how === "head" ? "head" : "", kill: true });
  }

  // ---- NO CORPSE STAIN (owner 2026-10-09: "I don't really like clothes
  // changing colours because of blood. Instead it should just be the blood
  // holes"). A body lying in its pool used to have its torso/legs/arms
  // materials swapped for a darkened-blood lambert, so every corpse went
  // maroon. Deleted: the blood is in the pool under him and in the holes on
  // him (systems/wounds.js), never in the colour of his clothes.

  // walk every body slot of a rig and hand each mesh's current colour to `fn`,
  // swapping in the shared lambert `fn` names back. The ONE place that knows
  // which slots make up a body (corpseTreat rides it).
  const BODY_SLOTS = ["torso", "collar", "legs", "legsLower", "pelvis", "shoes",
    "arms", "armsLower", "hands", "stripes", "belt", "cap", "hair"];
  function eachBodyMesh(ch, slots, fn) {
    const S = ch.skinSlots;
    for (let li = 0; li < slots.length; li++) {
      const list = S[slots[li]]; if (!list) continue;
      for (let mi = 0; mi < list.length; mi++) {
        const mesh = list[mi];
        if (!mesh || !mesh.material || !mesh.material.color) continue;
        fn(mesh);
      }
    }
  }
  /* ============================================================
     THE CORPSE TELLS YOU HOW IT DIED — CBZ.corpseTreat(actor, kind).

     OWNER, second pass: "you bleed when you freeze to death — dumb tiny things
     with blood, make them way more realistic."

     Cutting the blood off the bloodless causes (systems/trauma.js) was only
     half an answer. It left a man who froze solid in a blizzard looking
     EXACTLY like a man who starved, who choked on ash, who drowned, who was
     incinerated — five completely different deaths, one factory-fresh body,
     distinguishable only by a line of text in the corner. The blood was wrong
     because it was the ONLY evidence the engine had, so it got used for
     everything. Deleting it without replacing it just moves the problem.

     So each cause gets its own honest read, and it is the SAME cheap device
     the old corpse stain used: one shared-material swap per corpse, never a
     per-frame tint, never a new mesh, never a shader.
       frost  — rime-pale, blue-white, the colour drained out (blizzard)
       char   — blackened through (lava, wildfire, a nuclear flash, lightning)
       ash    — buried under grey volcanic dust (an ashfall death)
       soak   — dark and sodden, the way clothing goes in water (drowning)
       pallor — grey-green and waxy (radiation sickness, starvation)

     The head takes its OWN target: skin does not go the same colour cloth
     does. Colours are desaturated first (death takes the chroma out before it
     adds anything) and quantised to 16 per channel before hitting the shared
     lambert cache, so ninety-nine survivors in a dozen outfits cannot mint a
     material per body.

     REVERSIBLE, because CBZ.playerChar is not rebuilt between matches the way
     the bots are: every swap records the material it replaced, and
     CBZ.corpseUntreat puts them back (modes/survival.js's reset calls it
     through CBZ.trauma.reset). Also re-points ch.skinTone at the treated head
     colour, because grapple.js's normalizeHead re-asserts skinTone on every
     hit — without that, a charred corpse caught in the next blast would snap
     its face back to living skin.
  ============================================================ */
  if (CBZ.CONFIG.GORE_DEATH_MARKS == null) CBZ.CONFIG.GORE_DEATH_MARKS = true;
  // TUNED AGAINST THE GROUND THEY LAND ON. The blizzard turns the island white
  // (systems/disasters.js progressively whitens the terrain) and the grass is
  // pale — so frost and pallor deliberately stop well short of white, keeping
  // enough of the victim's own colour that the body still reads as a BODY
  // against snow, just a rimed and bloodless one. char is the opposite problem
  // and goes nearly all the way: a burned body should be unmistakable at
  // distance. `desat` runs before the mix — death takes the chroma out before
  // it puts anything on.
  const TREATS = {
    frost:  { to: 0xbcd6ea, k: 0.50, desat: 0.60, head: 0xa8c6de, hk: 0.62 },
    char:   { to: 0x211b17, k: 0.85, desat: 0.88, head: 0x1a1512, hk: 0.88 },
    ash:    { to: 0xa09d95, k: 0.70, desat: 0.82, head: 0x94918a, hk: 0.74 },
    soak:   { to: 0x2f4049, k: 0.45, desat: 0.30, head: 0x3a4c55, hk: 0.40 },
    pallor: { to: 0x8f9c8c, k: 0.42, desat: 0.70, head: 0x9aa695, hk: 0.56 },
  };
  function treatHex(hex, to, k, desat) {
    let r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
    if (desat > 0) {
      const l = r * 0.299 + g * 0.587 + b * 0.114;
      r += (l - r) * desat; g += (l - g) * desat; b += (l - b) * desat;
    }
    r += (((to >> 16) & 255) - r) * k;
    g += (((to >> 8) & 255) - g) * k;
    b += ((to & 255) - b) * k;
    const q = (v) => Math.max(0, Math.min(255, Math.round(v / 16) * 16));
    return (q(r) << 16) | (q(g) << 8) | q(b);
  }
  CBZ.corpseTreat = function (actor, kind) {
    if (!actor || CBZ.CONFIG.GORE_DEATH_MARKS === false) return false;
    const T = TREATS[kind]; if (!T) return false;
    const ch = actorChar(actor);
    if (!ch || !ch.skinSlots || ch._treated) return false;
    const undo = [];
    eachBodyMesh(ch, BODY_SLOTS, function (mesh) {
      undo.push({ m: mesh, mat: mesh.material });
      // still a body: the treated colour shows as authored, like the living one
      mesh.material = (CBZ.bodyMat || lambert)(treatHex(mesh.material.color.getHex(), T.to, T.k, T.desat));
    });
    const head = ch.skinSlots.head && ch.skinSlots.head[0];
    if (head && head.material && head.material.color) {
      const hx = treatHex(head.material.color.getHex(), T.head, T.hk, T.desat);
      undo.push({ m: head, mat: head.material, tone: ch.skinTone });
      head.material = (CBZ.bodyMat || lambert)(hx);
      ch.skinTone = hx;                 // so normalizeHead re-asserts the DEAD tone
    }
    ch._treated = { kind, undo };
    return true;
  };
  CBZ.corpseUntreat = function (actor) {
    const ch = actorChar(actor);
    const t = ch && ch._treated; if (!t) return false;
    for (let i = 0; i < t.undo.length; i++) {
      const u = t.undo[i];
      u.m.material = u.mat;
      if (u.tone !== undefined) ch.skinTone = u.tone;
    }
    ch._treated = null;
    return true;
  };
  CBZ.corpseMark = function (actor) {
    const ch = actorChar(actor);
    return (ch && ch._treated && ch._treated.kind) || null;
  };

  // GORE_WASH — how deep the standing water over (x,z) is, 0 on dry land.
  // Survival asks the MEAN column, not the live crest: during a tsunami the
  // wavy surface swings by metres at wave frequency (see disaster_arena.js's
  // note on why the swimmer's entry test went flat), and reading it here would
  // strobe decals in and out of washing as each swell passed. Elsewhere it
  // falls back to the same submergence query the water medium already uses.
  if (CBZ.CONFIG.GORE_WASH == null) CBZ.CONFIG.GORE_WASH = true;
  function washOn() { return CBZ.CONFIG.GORE_WASH !== false; }
  function washDepthAt(x, z) {
    if (CBZ.game && CBZ.islandModeOn(CBZ.game.mode)) {
      if (!CBZ.survFloodDepthMeanAt) return 0;
      try { const d = CBZ.survFloodDepthMeanAt(x, z); return isFinite(d) ? d : 0; } catch (e) { return 0; }
    }
    const d = submRaw(x, floorAt(x, z), z);
    return (d === DRY || !isFinite(d)) ? 0 : d;
  }

  /* ============================================================
     THE SWASH TAKES THE BLOOD (GORE_SWASH).

     OWNER, 2026-08-27, on the shark game's beach: "when water runs over those
     blood marks currently the blood marks stay there but are hidden while
     water covers and then they are still there after when water moves back."

     He is describing exactly what the code did. A maul on the sand stamps
     ground pools (gore.js LAYER 4 + the landing droplets), the sea washes up
     over them every few seconds, and NOTHING HAPPENED: the ocean mesh drew
     over the decal while the crest was on it, the crest went out, and the same
     crisp arterial mark was still lying there — through wave after wave, for
     the pool's whole 26-75 s clock. Blood on a beach is a stain the SEA TAKES,
     and takes visibly: the sheet lifts it, the backwash carries it out as a
     cloud, and each run-up leaves less behind until the sand is clean.

     WHY GORE_WASH ABOVE COULD NEVER HAVE DONE THIS. It asks washDepthAt, and
     washDepthAt asks the MEAN water column on purpose — a flood is a slow
     thing, and reading the live crest there would strobe every decal in a
     town. But mean sea level over dry sand is BELOW the sand by definition, so
     on a beach that query is 0 forever and no decal above the mean waterline
     was ever a candidate. The two questions are genuinely different:

        GORE_WASH   "is this ground UNDER standing water?"  -> mean column
        GORE_SWASH  "did a wave just RUN OVER this mark?"   -> live crest

     so this reads the crest, and it wants the strobe: each rising edge IS one
     wave, and one wave is one bite out of the stain. Hysteresis (3.5 cm on,
     1 cm off) keeps a crest that hovers at the threshold from counting twice.

     WHAT IT COSTS. Nothing at all outside the island modes (see the gate
     below): one boolean per frame in the city and in the prison. On the island
     it is one live-surface read — five sines out of the shared swell table —
     per candidate decal per ~0.12 s, and a decal outside the tidal band is
     retired after a single query and never asked again (s.swashOff). Measured
     on the disaster island: a kill pool and its spray on the beach leave ~15
     candidates; a pool up on the high ground leaves none.

     A DECAL DOES NOT COME BACK. dilute only rises; when it reaches 1 the mark
     retires. That is the whole point of the read the owner wants: the tide
     goes out and the sand is CLEAN, not merely un-occluded.
  ============================================================ */
  /* ISLAND WORLDS ONLY, AND THAT IS NOT A SHORTCUT — IT IS THE MEASUREMENT.
     This law needs two things: ground with real heights, and a sea that is
     drawn wherever it is higher than that ground. The disaster island has
     both (arena.groundHeightAt is a real bathymetry, and its ocean mesh
     carries uSeaHasLandMask = 0 — measured — so the sand is the only thing
     hiding the water). The city has neither: CBZ.floorAt is a flat 0 over the
     whole map INCLUDING the open sea (waterfield.js:466 measured 0.00 at all
     199 aquatic actors), so a height test there would nominate every street in
     town, and the city sea is hard-discarded at a baked land mask whose edge
     only moves with surge — its beach apron sits at +0.048 with the highest
     crest at -0.06, so water never runs over city sand in the first place.
     Nothing to model, and this way the city pays one boolean per frame. */
  if (CBZ.CONFIG.GORE_SWASH == null) CBZ.CONFIG.GORE_SWASH = true;
  function swashOn() {
    return CBZ.CONFIG.GORE_SWASH !== false
      && !!(CBZ.game && CBZ.islandModeOn && CBZ.islandModeOn(CBZ.game.mode) && CBZ.survSeaHeightAt);
  }
  const SWASH_ON = 0.035;      // m of water over the mark that counts as covered
  const SWASH_OFF = 0.010;     // and how far it must drain before the next wave counts

  // mean sea level in this world — the island publishes its own, the city's
  // is the shared water spec's, and a world with no water at all answers 0.
  function meanSeaY() {
    if (CBZ.survSeaMeanY) {
      try { const v = CBZ.survSeaMeanY(); if (isFinite(v)) return v; } catch (e) {}
    }
    if (CBZ.waterSeaY) { try { const v = CBZ.waterSeaY(); if (isFinite(v)) return v; } catch (e) {} }
    return CBZ.SEA_Y != null ? CBZ.SEA_Y : 0;
  }
  // metres of water standing over the point the decal is actually SEATED at,
  // measured against the LIVE crest — the same surface the ocean mesh is drawn
  // at, which is what makes this test agree with what the player sees covering
  // the mark. Negative on dry sand, and never NaN.
  function swashDepth(x, y, z) {
    try { const s = CBZ.survSeaHeightAt(x, z); return isFinite(s) ? s - y : -1; } catch (e) { return -1; }
  }
  // ONE test per decal, ever: is this mark inside the band a wave can reach?
  // Above it is inland; below it is already submerged, and the standing-water
  // path above owns that one. A tsunami RAISES mean sea level, and a decal
  // this test retired is then picked up by GORE_WASH instead — which is the
  // right division of labour, because a surge is standing water, not a wave.
  function swashBand(s) {
    const m = meanSeaY();
    if (!isFinite(m)) return false;
    // A metre either side of mean sea level covers every crest this world's
    // swell table can raise, with room for a storm's gain on top. Measured at
    // the island's waterline: 0.35 m peak to trough seen from 130 m away, and
    // about half a metre with the lens on it — water_spec.js scales wave
    // amplitude by distance from the CAMERA, so the swell a decal actually
    // meets is the swell the player is standing next to.
    const gap = s.m.position.y - m;
    return gap < 1.2 && gap > -1.2;
  }
  // WHICH WAY IS OUT. The backwash runs down the beach, so the cloud is thrown
  // along the ground's own fall line. On sand flat enough to have no fall line
  // (or with the slope model off) the water itself answers: the deeper side is
  // seaward. Two extra sea reads, only on the frame a wave actually lands.
  const _sea = { x: 0, z: 0 };
  function seawardAt(x, y, z) {
    let dx = 0, dz = 0;
    if (slopeOn()) { const g = groundGrad(x, z); dx = -g.gx; dz = -g.gz; }
    if (Math.hypot(dx, dz) < 0.01) {
      const e = 2;
      dx = swashDepth(x + e, y, z) - swashDepth(x - e, y, z);
      dz = swashDepth(x, y, z + e) - swashDepth(x, y, z - e);
    }
    const l = Math.hypot(dx, dz);
    if (l > 0.001) { _sea.x = dx / l; _sea.z = dz / l; } else { _sea.x = 0; _sea.z = 0; }
    return _sea;
  }
  /* ONE WAVE, ONE BITE. The sheet lifts a share of what is left of the mark,
     that share leaves as a cloud in the water, and the mark keeps the rest —
     thinner (dilute) and smaller (the pool is eaten from its edges). Three or
     four run-ups and there is nothing left, which is about what a real tide
     line does to a stain and, more to the point, is slow enough that you SEE
     it happen instead of watching a decal pop out of existence. */
  let swashEvents = 0;              // every run-up that ever took a bite, this match
  function swashTake(s, depth) {
    const x = s.m.position.x, y = s.m.position.y, z = s.m.position.z;
    swashEvents++;
    const left = 1 - (s.dilute || 0);
    // a sheet you can see your feet through lifts less than a knee-deep run-up
    const bite = Math.min(left, 0.30 + Math.min(0.34, depth * 0.55) + Math.random() * 0.12);
    s.dilute = Math.min(1, (s.dilute || 0) + bite);
    s.grow = Math.max((s.max || s.grow) * 0.34, s.grow * (1 - bite * 0.4));
    s.swashN = (s.swashN || 0) + 1;
    /* A DROPLET DOES NOT MAKE A CLOUD. The spray around a maul lands as
       dozens of marks a hand across (spawnSplat grows of 0.08-0.21); giving
       each one a slick would put twenty clouds in the water for one bite and
       spend the whole slick budget on flecks. Only a real mark — a pool, a
       drip trail, a smear — has enough in it to colour water. The flecks still
       dilute and still go; they just go quietly. */
    if (!waterOn() || (s.max || s.grow) < 0.4) return;
    // THE CLOUD IS THE EVENT. A film on the water where the mark was, thrown
    // seaward at backwash speed and handed to the current after a couple of
    // seconds — and floored at the sand, so when the sheet drains out from
    // under it what is left is a diluted stain on wet sand rather than a decal
    // that sank through the beach chasing a surface that left.
    const amt = Math.max(0.3, Math.min(2.4, (s.max || 1) * 0.55 * (0.55 + bite)));
    const d = seawardAt(x, y, z);
    const sp = 0.9 + Math.random() * 0.7;
    CBZ.goreSlick(x + d.x * 0.2, z + d.z * 0.2, amt,
      { vx: d.x * sp, vz: d.z * sp, decay: 1.5 + Math.random(), floorY: y });
    // and in water with any body to it, the cloud has a third dimension
    if (depth > 0.25) CBZ.goreBloom(x, y + depth * 0.45, z, { amount: Math.min(1.2, amt * 0.6) });
  }

  /* ============================================================
     SNOW BURIES BLOOD (GORE_SNOW_BURY).

     systems/weather.js already lies snow on the world: `cover` is a live 0..1
     coverage scalar that whitens every large up-facing surface through one
     shared uniform, and the blizzard drives it from a dusting during the
     warning to a buried island by the end of the event. Every ground decal in
     this file missed that entirely — gore pools are small unlit transparent
     planes, so the coat scan skips them by design (COAT_MIN_R) — and the
     result was the one thing a whiteout cannot have in it: an island going
     white under fresh snow with crisp arterial red still sitting on top of it,
     un-dimmed, through the whole storm and out the far side.

     THE MODEL IS "SNOW THAT FALLS AFTER YOU BLEED". Each decal remembers the
     coverage that was already on the ground when it landed, and buries against
     the coverage gained SINCE. That is the difference between a physical
     model and a global fade: blood spilled onto an already-white island still
     reads at full strength — which is the shot the blizzard actually wants,
     a red pool on fresh snow — and only the next fall of snow takes it.

     Each decal needs its own depth to disappear under (jittered), so a field
     of pools goes under raggedly the way real drifting does, instead of the
     whole island's gore dimming in lockstep on one number.

     Buried is GONE, not hidden: once it is under, melt does not give it back.
     Meltwater dilutes and drains, which is the same answer GORE_WASH already
     gives standing water, and a resurrect path would mean a storm that leaves
     the battlefield exactly as it found it.

     Vertical wall splatter is deliberately NOT buried — snow does not lie on a
     wall — so after a blizzard the ground is clean and the walls still carry
     what happened. That asymmetry is free here and it is the correct one.

     NOT MODE-GATED, on purpose. `cover` is the shared weather scalar and it is
     zero unless it is actually snowing, so this is inert everywhere it should
     be. Gating it to the island would be the exact disease scrolls/ARCHIVE.md
     names — a shared verb fenced behind a mode that has no say in it.
  ============================================================ */
  if (CBZ.CONFIG.GORE_SNOW_BURY == null) CBZ.CONFIG.GORE_SNOW_BURY = true;
  function snowCover() {
    if (CBZ.CONFIG.GORE_SNOW_BURY === false || !CBZ.weather) return 0;
    const c = CBZ.weather.snowCover;
    return typeof c === "number" && isFinite(c) ? c : 0;
  }
  // 0 = untouched, 1 = fully under. `snow0` is the coverage at spawn, `snowNeed`
  // how much NEW snow this particular decal needs to disappear beneath.
  function buriedBy(rec, cover) {
    if (rec.snowNeed == null) return 0;
    const gained = cover - rec.snow0;
    if (gained <= 0) return 0;
    const k = gained / rec.snowNeed;
    return k > 1 ? 1 : k;
  }

  // ============================================================
  //  REAL DISMEMBERMENT — the body that hits the ground is genuinely MISSING
  //  what came off: the part is hidden on his rig, what is left of it stays on
  //  the joint, cut and closed, and what came off falls in his own clothes (see
  //  WHERE A BODY COMES APART).
  //
  //  RESTORE IS GUARANTEED WHERE IT HAS TO BE: rigs are pooled/recycled and the
  //  player respawns, so every sever is held in a registry and a per-frame audit
  //  restores visibility + removes the stump the moment the actor is culled,
  //  parked, wearing a different rig, or alive again after being severed DEAD.
  //  What it no longer does is regrow a limb off a living victim who simply
  //  survived — see the permanence block on severAudit. CBZ.goreRestoreBody
  //  gives death.js an explicit same-frame restore on player respawn.
  // ============================================================
  const severed = [];                      // { actor, ch, items:[{ key, part, stump }] }
  const SEV_CAP = 48;
  /* ---- WHERE A BODY COMES APART --------------------------------------------
     A limb off, a head off, a head broken open: one knife (cutGeo) for all of
     them. It parts any mesh along any ragged surface, so skin, sleeve and hair
     tear on the same line and each half keeps its own. What that opens is
     closed from the edge it really left (closeLimb, closeNeck, closeSkull):
     skin, fat, bundles of muscle, the bone a little proud of them, or the
     bowl of a broken skull. What is near it is wet (soakOn). What came off
     falls as the thing it is: a limb folds at its elbow and comes to lie, a
     head rolls (PARTS); skull, scalp and rags are one mesh for the whole
     world (SCRAPS).
     The colours are the picture's (fleshTex, painted once) times the vertex's,
     under a wet shine; both materials are shared and never disposed. */
  const TAU = Math.PI * 2;
  const sst = (a, b, v) => { v = clamp01((v - a) / (b - a)); return v * v * (3 - 2 * v); };
  let T_FLESH = null, M_STUMP = null, M_SOAK = null;
  // four pictures of 128 dots: 0 a limb cut across, 1 a neck cut across (its front up the picture), 2 torn tissue, 3 plain
  // (sixty-five thousand dots, each of a dozen noises: 85 ms in the step the first limb came off. Painted some rows at a time before one does: fleshSoon)
  let FLESH = null;
  function fleshTex() { if (!T_FLESH) { if (FLESH) FLESH.finish(); if (!T_FLESH) for (const _ of fleshSteps()); } return T_FLESH; }
  function fleshSoon() {
    if (T_FLESH) return true;
    if (!FLESH && CBZ.inPieces && !CBZ.cardUp) FLESH = CBZ.inPieces(fleshSteps(), { name: "the inside of a wound" });
    return !FLESH;
  }
  function* fleshSteps() {
    const Q = 128, W = 256, px = new Uint8Array(W * W * 4), R = ldRand(4127);
    const put = function (q, x, y, r, g, b) { const i = (((q >> 1) * Q + y) * W + (q & 1) * Q + x) * 4; px[i] = 255 * clamp01(r); px[i + 1] = 255 * clamp01(g); px[i + 2] = 255 * clamp01(b); px[i + 3] = 255; };
    const ring = function (S, r0, n, ph) { for (let i = 0; i < n; i++) { const a = ph + (i + (R() - 0.5) * 0.5) / n * TAU, r = r0 * (0.88 + 0.24 * R()); S.push(Math.cos(a) * r, Math.sin(a) * r, R()); } };
    let cr = 0, cg = 0, cb = 0;
    const to = function (r, g, b, k) { cr += (r - cr) * k; cg += (g - cg) * k; cb += (b - cb) * k; };
    for (let k = 0; k < 2; k++) {
      const S = [];
      if (k) { ring(S, 0.44, 7, 0.4); ring(S, 0.78, 11, 0.1); } else { ring(S, 0.38, 4, 0.3); ring(S, 0.72, 8, 0.1); }
      for (let y = 0; y < Q; y++) { if (y % 8 === 0) yield; for (let x = 0; x < Q; x++) {
        const u = ((x + 0.5) / Q * 2 - 1) * 1.06, v = ((y + 0.5) / Q * 2 - 1) * 1.06, r = Math.hypot(u, v);
        const n = ldFbm(u * 4 + 9, v * 4 + 9, 3, 3), f = ldNoise(u * 26 + 40, v * 26 + 40, 7), wx = u + (n - 0.5) * 0.16, wy = v + (ldFbm(u * 4 + 29, v * 4 + 9, 5, 3) - 0.5) * 0.16;
        let d1 = 9, d2 = 9, id = 0;
        for (let i = 0; i < S.length; i += 3) { const d = Math.hypot(wx - S[i], wy - S[i + 1]); if (d < d1) { d2 = d1; d1 = d; id = i; } else if (d < d2) d2 = d; }
        const m = (0.36 + 0.18 * S[id + 2]) * (0.66 + 0.6 * f);                       // a bundle of muscle, its fibres end on
        cr = m; cg = m * 0.12; cb = m * 0.11;
        to(0.50, 0.25, 0.20, (1 - sst(0.012, 0.085, d2 - d1)) * (0.25 + 0.6 * n));       // the pale sheath between two
        to(0.62, 0.38, 0.19, sst(0.83, 0.90, r + (n - 0.5) * 0.14) * (0.55 + 0.45 * f)); // fat under the skin
        to(0.20, 0.018, 0.018, sst(0.95, 1.01, r));
        if (k) {
          const tr = Math.hypot(u, (v - 0.44) * 1.05), sp = Math.hypot(u, v + 0.30);
          to(0.62, 0.45, 0.38, 1 - sst(0.02, 0.05, Math.abs(tr - 0.18))); to(0.05, 0.004, 0.004, 1 - sst(0.12, 0.16, tr));      // the windpipe
          to(0.60, 0.47, 0.35, (1 - sst(0.23, 0.27, sp)) * (0.75 + 0.25 * f));                                                  // the spine
          for (let s = -1; s < 2; s += 2) { const cd = Math.hypot(u - s * 0.42, v - 0.24); to(0.52, 0.22, 0.19, 1 - sst(0.055, 0.085, cd)); to(0.06, 0.004, 0.005, 1 - sst(0.03, 0.05, cd)); }   // the great vessels
        }
        to(0.19, 0.008, 0.010, sst(0.44, 0.64, ldFbm(u * 2.4 + 20, v * 2.4 + 20, 11, 3)) * (k ? 0.62 : 0.8));     // blood lies over all of it
        put(k, x, y, cr, cg, cb);
      } }
    }
    for (let y = 0; y < Q; y++) { if (y % 8 === 0) yield; for (let x = 0; x < Q; x++) {
      const u = x / Q, v = y / Q, a = ldFbm(u * 5 + 3, v * 5 + 3, 21, 4), s = 1 - Math.abs(2 * ldFbm(u * 9 + 11, v * 5 + 7, 23, 3) - 1), w = ldFbm(u * 4 + 31, v * 4 + 17, 27, 3), f = ldNoise(u * 40, v * 40, 29);
      const m = 0.13 + 0.34 * a;
      cr = m; cg = m * 0.085; cb = m * 0.085;
      to(0.42, 0.12, 0.10, sst(0.80, 0.98, s) * 0.5); to(0.40, 0.20, 0.17, sst(0.62, 0.78, w) * 0.45); to(0.11, 0.004, 0.006, sst(0.5, 0.72, ldFbm(u * 3 + 51, v * 3 + 13, 33, 3)) * 0.85);
      put(2, x, y, cr * (0.8 + 0.4 * f), cg * (0.8 + 0.4 * f), cb * (0.8 + 0.4 * f));
      const p = 0.90 + 0.16 * (ldFbm(u * 14, v * 14, 37, 2) - 0.5); put(3, x, y, p, p, p);
    } }
    T_FLESH = new THREE.DataTexture(px, W, W, THREE.RGBAFormat);
    T_FLESH.magFilter = THREE.LinearFilter; T_FLESH.minFilter = THREE.LinearMipmapLinearFilter; T_FLESH.generateMipmaps = true; T_FLESH.needsUpdate = true;
  }
  function stumpMat() {
    if (!M_STUMP) { M_STUMP = new THREE.MeshPhongMaterial({ color: 0xffffff, map: fleshTex(), vertexColors: true, specular: 0x2c1512, shininess: 52, side: THREE.DoubleSide }); M_STUMP._shared = true; }
    return M_STUMP;
  }
  // skin and cloth made wet: what is under it, darkened toward blood (multiply, as systems/wounds.js soaks a shirt)
  function soakMat() {
    if (!M_SOAK) {
      M_SOAK = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false,
        blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.SrcColorFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
      M_SOAK._shared = true; if (CBZ.smokeAir) CBZ.smokeAir.own(M_SOAK);
    }
    return M_SOAK;
  }

  // what is being built: corners, their colours, their places in the pictures, triangles
  const CB = { P: [], C: [], U: [], I: [] }, RV = [0, 0, 0, 1, 1, 1, 0, 0];
  function cbV(x, y, z, r, g, b, u, v) { CB.P.push(x, y, z); CB.C.push(r, g, b); CB.U.push(u, v); return CB.P.length / 3 - 1; }
  const picU = (q, a) => ((q & 1) + 0.5 + 0.47 * a) * 0.5, picV = (q, b) => ((q >> 1) + 0.5 + 0.47 * b) * 0.5;
  const fold = (t) => Math.abs((((t % 2) + 2) % 2) - 1) * 2 - 1;       // any length, back and forth across a picture
  function cbBuild() {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(CB.P), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(CB.C), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(CB.U), 2));
    g.setIndex(CB.I.slice());
    g.computeVertexNormals(); g.computeBoundingSphere(); g.computeBoundingBox(); g._cutOwn = true;
    CB.P.length = CB.C.length = CB.U.length = CB.I.length = 0;
    return g;
  }
  /* the edges a cut opened, end to end: loops of points in the stump's own axes
     (+y straight out of the cut), the longest first. ca, sa: a point's bearing
     from the loop's middle; len: how far off it is. A scalp has no skin drawn
     under its hair: there the loop goes round by the hair's edge (over). */
  function loopsOf(rim, G, qi, over) {
    const id = new Map(), X = [], Y = [], Z = [], to = [], out = [];
    const node = function (i) {
      const k = Math.round(rim[i] * 4000) + "," + Math.round(rim[i + 1] * 4000) + "," + Math.round(rim[i + 2] * 4000); let n = id.get(k);
      if (n == null) { n = X.length; id.set(k, n); _ctV.set(rim[i], rim[i + 1], rim[i + 2]).sub(G).applyQuaternion(qi); X.push(_ctV.x); Y.push(_ctV.y); Z.push(_ctV.z); to.push([]); }
      return n;
    };
    for (let i = 0; i < rim.length; i += 6) { const a = node(i), b = node(i + 3); if (a !== b) to[a].push(b); }
    const loose = [], into = new Int32Array(X.length), add = (at) => { if (at.length >= 3) out.push(loopAt(at.map((i) => X[i]), at.map((i) => Y[i]), at.map((i) => Z[i]))); };
    for (let i = 0; i < to.length; i++) for (const j of to[i]) into[j]++;
    const walk = function (s) {
      const at = []; let p = s;
      while (to[p].length) { at.push(p); p = to[p].pop(); if (p === s) return add(at); }
      at.push(p); if (at.length > 1) loose.push(at);
    };
    for (let s = 0; s < X.length; s++) if (!into[s]) while (to[s].length) walk(s);
    for (let s = 0; s < X.length; s++) while (to[s].length) walk(s);
    if (loose.length) {
      const hair = [];
      if (over) for (let i = 0; i < over.length; i += 3) { _ctV.set(over[i], over[i + 1], over[i + 2]).sub(G).applyQuaternion(qi); hair.push(_ctV.x, _ctV.y, _ctV.z); }
      const far = (i, j) => Math.hypot(X[i] - X[j], Y[i] - Y[j], Z[i] - Z[j]);
      while (loose.length) {
        let at = loose.shift();
        for (;;) {
          const e = at[at.length - 1]; let k = -1, d = far(e, at[0]);
          for (let i = 0; i < loose.length; i++) { const q = far(e, loose[i][0]); if (q < d) { d = q; k = i; } }
          const nx = k < 0 ? at[0] : loose[k][0];
          if (d > 0.03 && hair.length) {
            // round the gap, bearing by bearing, a little within the hair
            const a0 = Math.atan2(Z[e], X[e]); let w = Math.atan2(Z[nx], X[nx]) - a0; while (w > Math.PI) w -= TAU; while (w < -Math.PI) w += TAU;
            const m = Math.max(2, Math.min(24, Math.ceil(d / 0.018))), r = new Float32Array(m), y = new Float32Array(m);
            for (let i = 0; i < hair.length; i += 3) { let b = Math.atan2(hair[i + 2], hair[i]) - a0; while (b > Math.PI) b -= TAU; while (b < -Math.PI) b += TAU; const c = Math.floor(b / w * m), l = Math.hypot(hair[i], hair[i + 2]); if (c >= 0 && c < m && (!r[c] || l < r[c])) { r[c] = l; y[c] = hair[i + 1]; } }
            for (let c = 0; c < m; c++) if (r[c]) { const b = a0 + w * (c + 0.5) / m, l = r[c] - 0.006; at.push(X.length); X.push(Math.cos(b) * l); Y.push(y[c]); Z.push(Math.sin(b) * l); }
          }
          if (k < 0) break;
          at = at.concat(loose.splice(k, 1)[0]);
        }
        add(at);
      }
    }
    return out.sort((a, b) => b.round - a.round);
  }
  function loopAt(x, y, z) {
    const n = x.length; let cx = 0, cy = 0, cz = 0, round = 0, A = 0;
    for (let i = 0; i < n; i++) { const j = (i + 1) % n, l = Math.hypot(x[j] - x[i], y[j] - y[i], z[j] - z[i]); round += l; cx += (x[i] + x[j]) * l / 2; cy += (y[i] + y[j]) * l / 2; cz += (z[i] + z[j]) * l / 2; A += x[i] * z[j] - x[j] * z[i]; }
    if (A > 0) { x.reverse(); y.reverse(); z.reverse(); }                    // (so that what it is closed with faces +y)
    const k = 1 / (round || 1); cx *= k; cy *= k; cz *= k;
    const L = { n: n, x: x, y: y, z: z, cx: cx, cy: cy, cz: cz, round: round, R: 0, ca: [], sa: [], len: [] };
    for (let i = 0; i < n; i++) { const dx = x[i] - cx, dz = z[i] - cz, l = Math.hypot(dx, dz) || 1e-5; L.ca.push(dx / l); L.sa.push(dz / l); L.len.push(l); L.R += l / n; }
    return L;
  }
  // rings k = 0..K of a loop, and (unless it stays open) its middle; at(k, i) fills RV
  function rings(L, K, at, open) {
    const n = L.n, b = CB.P.length / 3, I = CB.I;
    for (let k = 0; k <= K; k++) for (let i = 0; i < n; i++) { at(k, i); cbV(RV[0], RV[1], RV[2], RV[3], RV[4], RV[5], RV[6], RV[7]); }
    for (let k = 0; k < K; k++) for (let i = 0; i < n; i++) { const j = (i + 1) % n, a = b + k * n + i, c = b + k * n + j; I.push(a + n, a, c, a + n, c, c + n); }
    if (open) return;
    at(K + 1, 0); const m = cbV(RV[0], RV[1], RV[2], RV[3], RV[4], RV[5], RV[6], RV[7]);
    for (let i = 0; i < n; i++) I.push(m, b + K * n + i, b + K * n + (i + 1) % n);
  }
  // a tube standing out of the cut: a broken bone with its marrow, a windpipe. h: how far out; c: its colour outside and at its edge
  function tubeIn(x, y, z, r, h, seed, c) {
    const N = 9, b = CB.P.length / 3, R = ldRand(seed * 7 + 3), lean = R() * TAU, W = [];
    for (let i = 0; i < N; i++) W.push(0.55 + 0.35 * Math.cos(i / N * TAU - lean) + 0.45 * R() * R());
    const K = [[1.15, 0, -0.9, 0.42, 0.13, 0.10], [1.0, 0.5, 0, 0.72, 0.52, 0.44], [0.95, 1, 0, 1.0, 1.0, 1.0], [0.64, 0.92, -0.12, 0.78, 0.66, 0.62], [0.48, 0.4, -0.7, 0.20, 0.035, 0.035]];
    for (let k = 0; k < 5; k++) for (let i = 0; i < N; i++) {
      const a = -i / N * TAU, q = K[k], s = 0.8 + 0.4 * R();
      cbV(x + Math.cos(a) * r * q[0], y + h * W[i] * q[1] + r * q[2], z + Math.sin(a) * r * q[0], c[0] * q[3] * s, c[1] * q[4] * s, c[2] * q[5] * s, picU(3, Math.cos(a) * 0.6), picV(3, Math.sin(a) * 0.6));
      if (k < 4) { const j = (i + 1) % N, p = b + k * N + i, t = b + k * N + j; CB.I.push(p + N, p, t, p + N, t, t + N); }
    }
    for (let i = 1; i < N - 1; i++) CB.I.push(b + 4 * N, b + 4 * N + i, b + 4 * N + i + 1);
  }
  const BONE_C = [0.80, 0.68, 0.51], PIPE_C = [0.62, 0.42, 0.36];
  // a strip of what tore, rooted at the edge, over it and down; pale: a tendon
  function stripIn(L, i, len, wid, pale, seed, over) {
    const S = 4, R = ldRand(seed * 13 + 5), ca = L.ca[i], sa = L.sa[i], w = 0.80 + 0.12 * R(), b = CB.P.length / 3, a0 = over ? 0.7 : 0.15, curl = over ? 1.3 + 1.1 * R() : 0.7 + 1.5 * R(), q = pale ? 3 : 2, u0 = fold(R() * 7), v0 = fold(R() * 7);
    let x = L.cx + (L.x[i] - L.cx) * w, y = L.cy + (L.y[i] - L.cy) * w, z = L.cz + (L.z[i] - L.cz) * w, side = (R() - 0.5) * 0.6;
    for (let k = 0; k <= S; k++) {
      const t = k / S, h = wid * (1 - 0.82 * t) * (0.8 + 0.4 * R()) / 2, a = a0 + curl * t, sh = (0.45 + 0.5 * R()) * (1 - 0.35 * t);
      const tx = -sa + ca * side * t, tz = ca + sa * side * t, c = pale ? [0.60 * sh, 0.36 * sh, 0.30 * sh] : [sh, sh, sh];
      cbV(x - tx * h, y, z - tz * h, c[0], c[1], c[2], picU(q, fold(u0 - 0.2)), picV(q, fold(v0 + t)));
      cbV(x + tx * h, y + h * 0.5 * (R() - 0.5), z + tz * h, c[0], c[1], c[2], picU(q, fold(u0 + 0.2)), picV(q, fold(v0 + t)));
      if (k < S) { const p = b + k * 2; CB.I.push(p, p + 1, p + 2, p + 1, p + 3, p + 2); }
      x += ca * Math.sin(a) * len / S; z += sa * Math.sin(a) * len / S; y += Math.cos(a) * len / S;
    }
  }
  const LIMB_IN = [0, 0.06, 0.13, 0.30, 0.50, 0.72], LIMB_UP = [0, 0.05, -0.08, 0.04, 0.07, 0.02];
  /* A LIMB CUT ACROSS, or a neck. o: seed; stick, how far the bone stands out
     (of the limb's own radius); two: a forearm and a shin have a pair of them;
     neck; clean: a blade went through it */
  function closeLimb(L, o) {
    const R = L.R, s = o.seed % 97, q = o.neck ? 1 : 0, rough = o.clean ? 0.10 : 0.36;
    rings(L, 5, function (k, i) {
      const t = k > 5 ? 1 : LIMB_IN[k], w = 1 - t, px = L.ca[i] * w, pz = L.sa[i] * w;
      const c = (k === 0 ? 0.8 : k === 2 ? 0.6 : 0.8 + 0.45 * ldNoise(px * 4 + 31, pz * 4 + 31, 67)) * (q ? 0.66 : 0.82);
      RV[0] = L.cx + (L.x[i] - L.cx) * w; RV[2] = L.cz + (L.z[i] - L.cz) * w;
      RV[1] = L.cy + (L.y[i] - L.cy) * w * w + R * ((k > 5 ? 0 : LIMB_UP[k]) + (k < 2 ? 0 : (ldNoise(px * 2.6 + 9 + s, pz * 2.6 + 9, 61) - 0.45) * rough));
      RV[3] = RV[4] = RV[5] = c; RV[6] = picU(q, px); RV[7] = picV(q, pz);
    });
    if (o.neck) { tubeIn(L.cx, L.cy, L.cz - 0.30 * R, 0.24 * R, 0.16 * R, s + 1, BONE_C); tubeIn(L.cx, L.cy, L.cz + 0.44 * R, 0.17 * R, 0.16 * R, s + 2, PIPE_C); }
    else if (o.two) { tubeIn(L.cx + 0.27 * R, L.cy, L.cz + 0.05 * R, 0.17 * R, o.stick * R, s + 1, BONE_C); tubeIn(L.cx - 0.30 * R, L.cy, L.cz - 0.10 * R, 0.13 * R, o.stick * R * 0.7, s + 2, BONE_C); }
    else tubeIn(L.cx + 0.03 * R, L.cy, L.cz - 0.10 * R, 0.20 * R, o.stick * R, s + 1, BONE_C);
    if (!o.clean) for (let j = 0, m = 4 + (s % 3); j < m; j++) stripIn(L, Math.floor((j + 0.5 * ldHash(j, s, 71)) / m * L.n) % L.n, R * (o.neck ? 0.16 + 0.34 * ldHash(j, s, 73) : 0.35 + 0.65 * ldHash(j, s, 73)), R * (0.16 + 0.22 * ldHash(j, s, 79)), j % 3 === 2, s * 5 + j, o.neck);
  }
  // a sleeve cut across: its own thickness and its inside, soaked; the limb in it closes it
  function closeCloth(L, c) {
    const IN = [0, 0.005, 0.008, 0.014], UP = [0, -0.001, -0.02, -0.09], K = [0.6, 0.45, 0.2, 0.1];
    rings(L, 3, function (k, i) {
      const w = 1 - Math.min(0.8, IN[k] / L.len[i]), s = K[k];
      RV[0] = L.cx + (L.x[i] - L.cx) * w; RV[1] = L.y[i] + UP[k]; RV[2] = L.cz + (L.z[i] - L.cz) * w;
      RV[3] = 0.16 * s + c.r * s * 0.8; RV[4] = c.g * s * 0.35; RV[5] = c.b * s * 0.35; RV[6] = picU(3, 0); RV[7] = picV(3, 0);
    }, true);
  }
  /* A SKULL BROKEN OPEN: the torn edge of the scalp, the bone broken off in
     plates a little proud of it (two hard faces with the red spongy bone
     between), and what is left inside, low, torn and dark. */
  function closeSkull(L, seed) {
    const s = seed % 89, big = Math.min(1, L.R / 0.16), n = L.n;
    const n1 = (i) => ldNoise(L.ca[i] * 3.1 + 9 + s, L.sa[i] * 3.1 + 9, 83), n2 = (i) => ldNoise(L.ca[i] * 9 + 19, L.sa[i] * 9 + 19 + s, 89);
    const H = [], wet = [];
    for (let i = 0; i < n; i++) { H.push((0.001 + 0.024 * Math.floor(ldNoise(L.ca[i] * 4.6 + 57, L.sa[i] * 4.6 + 57 + s, 93) * 6) / 6 + 0.010 * n2(i)) * (0.5 + 0.5 * big)); wet.push(0.25 + 0.75 * sst(0.30, 0.62, ldNoise(L.ca[i] * 4 + 41, L.sa[i] * 4 + 41 + s, 97))); }
    const place = function (i, din, up, r, g, b, q) {
      const w = 1 - Math.min(0.92, din / Math.max(L.len[i], 0.1 + 0.6 * L.len[i])), px = L.cx + (L.x[i] - L.cx) * w, pz = L.cz + (L.z[i] - L.cz) * w;
      RV[0] = px; RV[2] = pz; RV[1] = L.cy + (L.y[i] - L.cy) * w + up; RV[3] = r; RV[4] = g; RV[5] = b; RV[6] = picU(q, fold(px * 6 + s)); RV[7] = picV(q, fold(pz * 6 + up * 6));
    };
    const bone = (i, din, up, k, all) => { const c = (0.80 + 0.35 * n2(i)) * k, w = all ? 0.55 + 0.45 * wet[i] : wet[i]; place(i, din, up, (0.62 - 0.40 * w) * c, (0.52 - 0.49 * w) * c, (0.38 - 0.355 * w) * c, 3); };
    rings(L, 1, (k, i) => { const c = 0.5 + 0.5 * n2(i); place(i, k ? 0.007 : 0, k ? -0.002 : 0, c, c * 0.8, c * 0.8, 2); }, true);
    rings(L, 1, (k, i) => bone(i, k ? 0.0085 : 0.007, k ? H[i] : -0.004, k ? 1 : 0.55), true);
    rings(L, 2, (k, i) => (k === 1 ? place(i, 0.0115, H[i] - 0.003, 0.30, 0.075, 0.055, 3) : bone(i, k ? 0.0150 : 0.0085, H[i] * (k ? 0.93 : 1) - (k ? 0.001 : 0), 0.95)), true);
    rings(L, 1, (k, i) => bone(i, k ? 0.018 : 0.0150, k ? -0.034 : H[i] * 0.93 - 0.001, k ? 0.30 : 0.75, true), true);
    const D = [0.018, 0.030, 0.050, 0.075, 0.105, 0.135], Y = [-0.032, -0.050, -0.064, -0.074, -0.080, -0.083], C = [0.22, 0.42, 0.62, 0.66, 0.58, 0.5];
    rings(L, 5, function (k, i) {
      const c0 = k > 5 ? 0.45 : C[k] * (0.6 + 0.7 * n1(i));
      if (k > 5) { RV[0] = L.cx; RV[1] = L.cy - 0.084 * big; RV[2] = L.cz; RV[3] = RV[4] = RV[5] = c0; RV[6] = picU(2, fold(L.cx * 6 + s)); RV[7] = picV(2, fold(L.cz * 6)); return; }
      const lump = k ? 0.050 * (ldNoise(L.ca[i] * D[k] * 26 + 9, L.sa[i] * D[k] * 26 + 9 + s, 101) - 0.35) : 0;
      place(i, D[k], (Y[k] + lump) * big, c0, c0 * (0.55 + 0.8 * lump / 0.05), c0 * (0.55 + 0.7 * lump / 0.05), 2);
    });
  }
  // joint geometry per part: stump position (parent-local), the cut face's
  // RADIUS, and `ay` — the joint AXIS, i.e. which way the open face looks along
  // it. A neck stump faces UP and out of the shoulders (+1); a shoulder and a
  // hip both face DOWN, along the limb that left (-1). That one number is what
  // stops a head wearing an upside-down leg wound.
  // Joint radius & axis per cut key. Stump cap is parented DIRECTLY to
  // `part.parent` at `part.position`, so it automatically inherits exact
  // humanScale (~0.70), shoulder/hip/elbow/knee/neck coordinates, and L/R side.
  const STUMPS = {
    head:   { r: 0.16, onBody: true,  ay:  1 },
    la:     { r: 0.13, onBody: true,  ay: -1 },
    ra:     { r: 0.13, onBody: true,  ay: -1 },
    ll:     { r: 0.16, onBody: false, ay: -1 },
    rl:     { r: 0.16, onBody: false, ay: -1 },
    la_low: { r: 0.10, onBody: true,  ay: -1, low: "la" },
    ra_low: { r: 0.10, onBody: true,  ay: -1, low: "ra" },
    ll_low: { r: 0.12, onBody: false, ay: -1, low: "ll" },
    rl_low: { r: 0.12, onBody: false, ay: -1, low: "rl" },
  };
  function zoneArm(k) { return k === "la" || k === "ra" || k === "la_low" || k === "ra_low"; }
  const SEV_LIMBS = ["ll", "rl", "la", "ra"];
  const SEV_ALL = ["head", "la", "ra", "la_low", "ra_low", "ll", "rl", "ll_low", "rl_low"];
  // (CBZ.player itself carries neither a rig nor the word isPlayer: only his adapters do)
  function actorChar(a) { return a ? (a.char || (a.isPlayer || a === CBZ.player ? CBZ.playerChar : null)) : null; }
  // "head" = neck group; "la_low"/"ra_low"/"ll_low"/"rl_low" = forearm/shin child groups
  function partOf(ch, key) {
    if (!ch) return null;
    if (key === "head") return ch.neck || ch.head || null;
    const s = STUMPS[key];
    if (s && s.low) return (ch.low && ch.low[s.low]) || null;
    return ch.parts ? ch.parts[key] : null;
  }

  /* ---- THE MOUTHFUL ----------------------------------------------------
     Owner, 2026-09-01: "how limbs come apart — I hate fake shit." What was
     fake: a shark closed its jaws on a swimmer's leg, the leg came off, and
     the leg FLEW OUT OF THE MOUTH along the bite line and sank — the animal
     that took it never had it. A limb bitten off is in the mouth that bit it.
     So when the sever arrives with `by` (creature_combat's biteWound and the
     kill sites name the biter) and that biter has an authored aquatic mouth,
     the real cloned limb is seated at the mouth's own `grip` socket, ridden
     for a beat while the jaws close on it, then drawn back into the throat
     and gone — swallowed. The joint it left bleeds exactly as before; the
     mouth bleeds too, because there is a piece of a person in it.
     WHO is an ACTOR. The bite seam's `by` is the attacker's species id (a
     string) with the attacker beside it as `byActor`; older callers pass the
     actor itself as `by`. biterActor() reads either, so a string never stands
     in for the mouth that has to hold the limb. */
  const mouthfuls = [];
  const _mfV = new THREE.Vector3();
  function biterActor(o) {
    if (!o) return null;
    const a = (o.byActor && typeof o.byActor === "object") ? o.byActor : ((o.by && typeof o.by === "object") ? o.by : null);
    return a && a.group ? a : null;
  }
  function mouthOf(a) {
    const g = a && a.group, mo = g && g._aquaticMouth;
    return (mo && mo.contract && mo.contract.grip && g.parent) ? mo : null;
  }
  /* A LIMB IS COPIED WITHOUT ITS LUGGAGE. three's clone() writes everything a
     mesh carries in userData out as text and reads it back (its loft, its
     paint, its far twin): 5 to 40 ms a limb, in the frame of a blast. The copy
     points at the same things instead. */
  function copyLimb(part) {
    const bag = [];
    part.traverse(function (o) { bag.push(o, o.userData); o.userData = NO_OPTS; });
    let fly = null;
    try { fly = part.clone(); } catch (e) { fly = null; }
    for (let i = 0; i < bag.length; i += 2) bag[i].userData = bag[i + 1];
    let k = 1;
    if (fly) fly.traverse(function (o) { o.userData = Object.assign({}, bag[k]); k += 2; });
    return fly;
  }
  function stripSockets(fly) {
    const stripQ = [];
    fly.traverse((o) => { if (o !== fly && o.userData && o.userData.isSocket) stripQ.push(o); });
    for (let i = 0; i < stripQ.length; i++) { if (stripQ[i].parent) stripQ[i].parent.remove(stripQ[i]); }
  }
  function holdInMouth(part, by, mo, key, wet, piece) {
    if (mouthfuls.length >= 6) return false;
    const fly = piece || copyLimb(part);
    if (!fly) return false;
    stripSockets(fly);
    fly.visible = true;
    fly.userData.isMouthful = true;               // for the tools: this child of a shark is a meal
    if (CBZ.pedInstanceReveal) CBZ.pedInstanceReveal(fly);
    part.matrixWorld.decompose(fly.position, fly.quaternion, fly.scale);
    scene().add(fly);
    const g = by.group;
    g.updateWorldMatrix(true, false);
    g.attach(fly);                                     // world pose kept; now rides the animal
    const c = mo.contract;
    // root-space (pre-scale) sockets: the grip is where a held thing sits, the
    // throat is half a jaw behind the hinge, inside the buccal sack's bore
    const jawLen = Math.max(0.3, (c.bite.x - c.hinge.x));
    const lift = key === "head" ? 0.10 : 0.05;
    mouthfuls.push({
      m: fly, by: by, mo: mo, key: key, t: 0, wet: !!wet, bledT: 0,
      draw: 0.22, hold: 0.22 + 0.85 + Math.random() * 0.5, swallow: 0.6,
      from: fly.position.clone(),
      seat: new THREE.Vector3(c.grip.x, c.grip.y + lift, 0),
      throat: new THREE.Vector3(c.hinge.x - jawLen * 0.55, c.hinge.y + 0.02, 0),
      q0: fly.quaternion.clone(), s0: fly.scale.clone(),
      spin: (Math.random() - 0.5) * 1.6,
    });
    return true;
  }
  function updateMouthfuls(dt) {
    for (let i = mouthfuls.length - 1; i >= 0; i--) {
      const f = mouthfuls[i], m = f.m;
      const g = f.by && f.by.group;
      if (!m.parent || !g || !g.parent || (f.by.culled) || !g.visible) {
        rm(m);                                       // (shared rig materials: never disposed; the cut's own geometry is)
        mouthfuls.splice(i, 1); continue;
      }
      f.t += dt;
      const end = f.hold + f.swallow;
      if (f.t < f.draw) {
        // drawn onto the tooth line
        const k = f.t / f.draw, e = k * k * (3 - 2 * k);
        m.position.lerpVectors(f.from, f.seat, e);
      } else if (f.t < f.hold) {
        // held: the jaws are closing on it; it jerks with the bite thrash
        const j = Math.sin(f.t * 31) * 0.012;
        m.position.set(f.seat.x + j, f.seat.y + Math.abs(j) * 0.5, f.seat.z + j * 0.6);
        m.rotation.x += f.spin * dt;
      } else if (f.t < end) {
        // swallowed: back into the throat and down to nothing
        const k = (f.t - f.hold) / f.swallow, e = k * k;
        m.position.lerpVectors(f.seat, f.throat, e);
        const sc = 1 - e * 0.92;
        m.scale.set(f.s0.x * sc, f.s0.y * sc, f.s0.z * sc);
      } else {
        rm(m); mouthfuls.splice(i, 1); continue;
      }
      // it bleeds where it is: blooms in the water, drops in the air
      f.bledT -= dt;
      if (f.bledT <= 0 && f.t < f.hold + f.swallow * 0.5) {
        f.bledT = 0.16;
        m.getWorldPosition(_mfV);
        const wet = waterOn() && woundInWater(_mfV.x, _mfV.y, _mfV.z);
        if (wet) { if (CBZ.goreBloom) CBZ.goreBloom(_mfV.x, _mfV.y, _mfV.z, { amount: 0.30 }); }
        else {
          for (let k = 0; k < 2; k++) {
            airDrop(_mfV.x, _mfV.y - 0.05, _mfV.z, (Math.random() - 0.5) * 0.5, -0.2 - Math.random() * 0.6,
              (Math.random() - 0.5) * 0.5, rMM(1.2, 3.4), 0, 0, 0);
          }
        }
      }
    }
  }
  /* WHICH LIMB THE TEETH WERE ON. The death path used to pull a limb out of a
     hat: bitten on the leg, an ARM came off. The kill site knows where the
     mouth closed; the nearest joint to that point is the one that goes. */
  function nearestLimb(ch, p, pool) {
    if (!ch || !p || p.x == null) return null;
    let best = null, bd = 1e9;
    for (let i = 0; i < pool.length; i++) {
      const part = partOf(ch, pool[i]); if (!part) continue;
      part.updateWorldMatrix(true, false);
      part.getWorldPosition(_mfV);
      // the joint is at the part's root; a limb's mass centre is half a part below it
      const d = Math.hypot(_mfV.x - p.x, (_mfV.y - 0.25) - p.y, _mfV.z - p.z);
      if (d < bd) { bd = d; best = pool[i]; }
    }
    return best;
  }
  CBZ.goreMouthfulAudit = function () {
    return { held: mouthfuls.length, keys: mouthfuls.map(function (f) { return f.key; }) };
  };

  const _svm = new THREE.Matrix4();
  const _ctI = new THREE.Matrix4(), _ctV = new THREE.Vector3(), _ctN = new THREE.Vector3(), _ctQ = new THREE.Quaternion();
  const _UPY = new THREE.Vector3(0, 1, 0), _DNY = new THREE.Vector3(0, -1, 0);
  // how far a torn edge wanders at each bearing round it (of the limb's radius): waves that never line up
  function raggedly(seed) {
    const R = ldRand(seed * 31 + 7), p = []; for (let i = 0; i < 6; i++) p.push(R() * TAU);
    return (a) => 0.20 * Math.sin(2 * a + p[0]) + 0.15 * Math.sin(3 * a + p[1]) + 0.10 * Math.sin(5 * a + p[2]) + 0.07 * Math.sin(9 * a + p[3]) + 0.045 * Math.sin(16 * a + p[4]) + 0.03 * Math.sin(27 * a + p[5]);
  }
  // an attribute's numbers, plain, in one row: asked corner by corner each of them opened its row again, and a head has thousands
  function plain(a) {
    if (a.isInterleavedBufferAttribute) { const o = new Float64Array(a.count * 3); for (let i = 0; i < a.count; i++) { o[i * 3] = a.getX(i); o[i * 3 + 1] = a.getY(i); o[i * 3 + 2] = a.getZ(i); } return o; }
    const A = a.array; if (!a.normalized || A instanceof Float32Array) return A;
    const q = A instanceof Int8Array ? 127 : A instanceof Int16Array ? 32767 : A instanceof Uint8Array ? 255 : 65535, o = new Float64Array(A.length);
    for (let i = 0; i < o.length; i++) o[i] = Math.max(A[i] / q, -1);
    return o;
  }
  // a face as it is drawn now (its expression is a morph), in a geometry of its own
  function bakeGeo(o) {
    const g = o.geometry, W = o.morphTargetInfluences, MA = g.morphAttributes;
    if (!W || !MA || !MA.position || !MA.position.length) return g;
    if (CBZ.geoExpandAll && !g.attributes.position.array) CBZ.geoExpandAll(g);
    let on = false; for (let i = 0; i < W.length; i++) if (Math.abs(W[i]) > 0.002) on = true;
    const b = new THREE.BufferGeometry(); for (const k in g.attributes) b.setAttribute(k, g.attributes[k]);
    b.setIndex(g.index); b.boundingSphere = g.boundingSphere;
    if (!on) return b;
    for (const k of ["position", "normal"]) {
      const A = g.attributes[k], M = MA[k]; if (!A || !A.array || !M) continue;
      const P = plain(A), n = A.count * 3, out = new Float32Array(n), rel = g.morphTargetsRelative;
      for (let i = 0; i < n; i++) out[i] = P[i];
      for (let m = 0; m < M.length; m++) {
        const w = W[m] || 0; if (Math.abs(w) < 0.002) continue; const D = plain(M[m]);
        if (rel) for (let i = 0; i < n; i++) out[i] += w * D[i]; else for (let i = 0; i < n; i++) out[i] += w * (D[i] - P[i]);
      }
      b.setAttribute(k, new THREE.BufferAttribute(out, 3));
    }
    return b;
  }
  /* THE KNIFE. f(x, y, z): how far a point of the part's own space is from the
     cut, below nought on the side that leaves; M: the mesh's space into it.
     -> CUT2: [what stays, what leaves], the geometry itself when the cut missed
     it, null when there is none. rim (or null) gets the edge it opened, as
     pairs of points. A cut piece keeps in _d how far each corner is from it. */
  const CUT2 = [null, null];
  // all of a ball well past the line: 1 on the side that stays, -1 on the side that leaves, 0: near it
  function wellPast(B, M, f) {
    const e = M.elements, x = B.center.x, y = B.center.y, z = B.center.z, r = B.radius * M.getMaxScaleOnAxis() * 1.2 + 0.05;
    const d = f(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    return d > r ? 1 : d < -r ? -1 : 0;
  }
  function cutGeo(geo, M, f, rim) {
    const A = geo.attributes, pa = A.position;
    CUT2[0] = geo; CUT2[1] = null;
    if (!pa) return CUT2;
    if (CBZ.geoExpandAll && (!pa.array || (A.normal && !A.normal.array))) CBZ.geoExpandAll(geo);
    if (!pa.array || pa.isInterleavedBufferAttribute) return CUT2;
    const e = M.elements;
    const at = (x, y, z) => f(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
    // (a hand, a shoe: all of it well past the line)
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    const far = wellPast(geo.boundingSphere, M, f); if (far > 0) return CUT2; if (far < 0) { CUT2[0] = null; CUT2[1] = geo; return CUT2; }
    const n = pa.count, D = new Float32Array(n), Q = plain(pa); let inN = 0;
    for (let i = 0; i < n; i++) if ((D[i] = at(Q[i * 3], Q[i * 3 + 1], Q[i * 3 + 2])) >= 0) inN++;
    if (inN === n) return CUT2;
    if (!inN) { CUT2[0] = null; CUT2[1] = geo; return CUT2; }
    const names = Object.keys(A).filter(function (k) { const a = A[k]; return a.array && !a.isInterleavedBufferAttribute; });
    const rows = names.map((k) => A[k].array), wide = names.map((k) => A[k].itemSize), N = names.length;
    const half = function () { return { o: names.map(() => []), map: new Int32Array(n).fill(-1), ix: [], edge: new Map(), N: 0, d: [] }; };
    const S0 = half(), S1 = half(), T = [0, 0, 0];
    const keep = function (S, i) { if (S.map[i] < 0) { S.map[i] = S.N++; S.d.push(Math.abs(D[i])); for (let k = 0; k < N; k++) { const a = rows[k], q = wide[k], o = S.o[k]; for (let c = 0; c < q; c++) o.push(a[i * q + c]); } } return S.map[i]; };
    const mid = function (S, i, j) {                          // where the edge between two corners crosses the line
      const a0 = i < j ? i : j, b0 = i < j ? j : i, key = a0 * n + b0; let v = S.edge.get(key); if (v != null) return v;
      const t = D[a0] / (D[a0] - D[b0]); v = S.N++; S.edge.set(key, v); S.d.push(0);
      for (let k = 0; k < N; k++) { const a = rows[k], q = wide[k], o = S.o[k]; for (let c = 0; c < q; c++) o.push(a[a0 * q + c] * (1 - t) + a[b0 * q + c] * t); }
      return v;
    };
    const P = S0.o[names.indexOf("position")], put = function (v) { const s = pa.normalized ? 1 / 32767 : 1, x = P[v * 3] * s, y = P[v * 3 + 1] * s, z = P[v * 3 + 2] * s; rim.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]); };
    const clip = function (S, up) {
      let k = 0; for (let c = 0; c < 3; c++) if ((D[T[c]] >= 0) === up) k++;
      if (!k) return;
      if (k === 3) { S.ix.push(keep(S, T[0]), keep(S, T[1]), keep(S, T[2])); return; }
      // turned so that the odd corner out comes first
      const odd = k === 1; let r = 0; while (((D[T[r]] >= 0) === up) !== odd) r++;
      const a = T[r], b = T[(r + 1) % 3], c = T[(r + 2) % 3], p = mid(S, a, b), q = mid(S, a, c);
      if (odd) S.ix.push(keep(S, a), p, q); else { const B = keep(S, b), C = keep(S, c); S.ix.push(p, B, C, p, C, q); }
      if (rim && up) { put(odd ? p : q); put(odd ? q : p); }
    };
    const I = geo.index ? geo.index.array : null, nt = (I ? I.length : n) / 3 | 0;
    for (let t = 0; t < nt; t++) { for (let c = 0; c < 3; c++) T[c] = I ? I[t * 3 + c] : t * 3 + c; clip(S0, true); clip(S1, false); }
    for (let s = 0; s < 2; s++) {
      const S = s ? S1 : S0, g = new THREE.BufferGeometry();
      for (let k = 0; k < N; k++) g.setAttribute(names[k], new THREE.BufferAttribute(new rows[k].constructor(S.o[k]), wide[k], A[names[k]].normalized));
      g.setIndex(S.ix); g.computeBoundingSphere(); g.computeBoundingBox(); g._cutOwn = true; g._d = S.d;
      CUT2[s] = g;
    }
    return CUT2;
  }
  // b's triangles after a's (the same record of corners)
  function joinGeo(a, b) {
    const g = new THREE.BufferGeometry(), na = a.attributes.position.count;
    for (const k in a.attributes) {
      const p = a.attributes[k], q = b.attributes[k]; if (!q || q.itemSize !== p.itemSize) return a;
      const out = new p.array.constructor(p.array.length + q.array.length); out.set(p.array); out.set(q.array, p.array.length);
      g.setAttribute(k, new THREE.BufferAttribute(out, p.itemSize, p.normalized));
    }
    const I = Array.from(a.index.array); for (const i of b.index.array) I.push(i + na);
    g.setIndex(I); g.computeBoundingSphere(); g.computeBoundingBox(); g._cutOwn = true; g._d = a._d && b._d ? a._d.concat(b._d) : null;
    return g;
  }
  /* THE WET ROUND A CUT: what is left there again, a hair further out, darkened
     (soakMat): reach metres down from it, further in some places than others, in
     runs. list: [geometry, its matrix, ...] */
  function soakOn(list, reach, seed, cx, cz) {
    const P = [], C = [], s = seed % 83, most = reach * 3.55;
    for (let l = 0; l < list.length; l += 2) {
      const g = list[l], e = list[l + 1].elements, D = g._d, I = g.index && g.index.array; if (!D || !I || !g.attributes.normal) continue;
      const p = plain(g.attributes.position), N = plain(g.attributes.normal), n = g.attributes.position.count, ns = 1 / (Math.hypot(e[0], e[1], e[2]) || 1), K = new Float64Array(n);
      // (most of a head lies farther from the cut than any run reaches: no noise is asked there)
      for (let i = 0; i < n; i++) {
        if (!(D[i] < most)) continue;
        const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
        const wx = e[0] * x + e[4] * y + e[8] * z + e[12], wy = e[1] * x + e[5] * y + e[9] * z + e[13], wz = e[2] * x + e[6] * y + e[10] * z + e[14], l2 = Math.hypot(wx - cx, wz - cz) || 1, ca = (wx - cx) / l2, sa = (wz - cz) / l2;
        const r = reach * (0.20 + 0.75 * ldNoise(ca * 1.7 + 9 + s, sa * 1.7 + 9, 103) + 2.6 * Math.pow(ldNoise(ca * 11 + 29, sa * 11 + 29 + s, 107), 4));
        if (D[i] < r) K[i] = (1 - sst(0.35, 1, D[i] / r)) * (0.72 + 0.4 * ldNoise(wx * 40 + 50, (wy + wz) * 40 + 50, 109));
      }
      for (let t = 0; t < I.length; t += 3) {
        if (K[I[t]] + K[I[t + 1]] + K[I[t + 2]] < 0.04) continue;
        for (let c = 0; c < 3; c++) {
          const i = I[t + c], k = Math.min(1, K[i]), x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2];
          P.push(e[0] * x + e[4] * y + e[8] * z + e[12] + (e[0] * nx + e[4] * ny + e[8] * nz) * ns * 0.0022, e[1] * x + e[5] * y + e[9] * z + e[13] + (e[1] * nx + e[5] * ny + e[9] * nz) * ns * 0.0022, e[2] * x + e[6] * y + e[10] * z + e[14] + (e[2] * nx + e[6] * ny + e[10] * nz) * ns * 0.0022);
          C.push(1 - k * 0.62, 1 - k * 0.955, 1 - k * 0.955);
        }
      }
    }
    if (!P.length) return null;
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(C), 3)); g.computeBoundingSphere(); g._cutOwn = true;
    const m = new THREE.Mesh(g, soakMat()); m.name = "sever-soak"; m.renderOrder = 0.1; m.castShadow = m.receiveShadow = false; m.userData.pedInstSkip = true; m.raycast = NO_RAY;
    return m;
  }
  const NO_RAY = function () {};
  // where along the limb, and how thick it is there: { y, x, z, rx, rz } in the part's space
  function cutAt(part, low, t) {
    const u = part.userData || NO_OPTS, m = low ? part.children.find(function (o) { return o.isMesh && o.geometry && o.geometry.userData && o.geometry.userData.limb; }) : u.main;
    if (!m || !m.geometry || !CBZ.humanLimbHalfAt) return null;
    const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox();
    const y = (!low && u.low ? u.low.position.y : m.position.y + g.boundingBox.min.y) * t, h = CBZ.humanLimbHalfAt(g, y - m.position.y);
    return h ? { y: y, x: m.position.x, z: m.position.z + h.cz, rx: h.hx, rz: h.hz } : null;
  }
  /* THE LINE A LIMB PARTS ALONG: ragged and anywhere for a blast or a jaw, one
     slant for a blade. The cloth over it tears on its own. Kept on the man
     (_cuts), so a body built anew is cut where it was. */
  function limbLine(part, key, actor, o) {
    const low = !!STUMPS[key].low, K = actor._cuts || (actor._cuts = {}), R = Math.random;
    const c = K[key] || (K[key] = { t: o.at != null ? o.at : low ? 0.26 + 0.36 * R() : 0.42 + 0.36 * R(), tx: (R() - 0.5) * (o.clean ? 1.1 : 0.5), tz: (R() - 0.5) * (o.clean ? 1.1 : 0.5), s: 1 + (R() * 9000 | 0), clean: !!o.clean });
    const C = cutAt(part, low, c.t); if (!C) return null;
    const skin = raggedly(c.s), cloth = raggedly(c.s + 77), k = (C.rx + C.rz) / 2 * (c.clean ? 0.10 : 1);
    const line = (own) => function (x, y, z) { const dx = x - C.x, dz = z - C.z, a = Math.atan2(dx, dz); return y - C.y - c.tx * dx - c.tz * dz - k * (skin(a) + own * cloth(a)); };
    return { G: new THREE.Vector3(C.x, C.y, C.z), ax: _DNY, R: (C.rx + C.rz) / 2, skin: line(0), cloth: line(0.9), s: c.s, clean: c.clean, two: low };
  }
  function neckLine(ch, actor, o) {
    const K = actor._cuts || (actor._cuts = {}), R = Math.random, hk = ch.profile && ch.profile.headSize > 0 ? ch.profile.headSize / 0.6 : 1;
    // (over the collar all round and under the jaw)
    const c = K.head || (K.head = { t: 0.02 * R(), tx: (R() - 0.5) * 0.3, tz: -0.33 + (R() - 0.5) * 0.12, s: 1 + (R() * 9000 | 0), clean: !!o.clean });
    const y0 = c.t * hk, r = 0.10 * hk, rag = raggedly(c.s), k = r * (c.clean ? 0.10 : 0.55), z0 = -0.03 * hk;
    return { G: new THREE.Vector3(0, y0, z0), ax: _UPY, R: r, skin: function (x, y, z) { const dz = z - z0; return y0 + c.tx * x + c.tz * dz + k * rag(Math.atan2(x, dz)) - y; }, cloth: null, s: c.s, clean: c.clean, neck: true };
  }
  function isHair(ch, o) { const S = ch.skinSlots || NO_OPTS; return !!(o.material && o.material._cbzHair) || !!(S.hair && S.hair.indexOf(o) >= 0) || !!(S.beard && S.beard.indexOf(o) >= 0); }
  function isSkin(ch, o) { const c = o.material && o.material.color; return !!(c && !o.material.map && ch.skinTone != null && c.getHex() === (ch.skinTone.isColor ? ch.skinTone.getHex() : +ch.skinTone)) || /^(head|hand|armBare|legBare)/.test(o.name || ""); }
  /* EVERY DRAWN PIECE OF A PART, on its own side of the line. by(mesh) -> the
     line it is cut on ({ f, cloth }), true: it stays whole on the body, false:
     it leaves whole. fly: the copy that leaves with what is cut off (or null,
     and take(mesh, geometry, its matrix) gets it). */
  function divide(part, fly, by, take) {
    const stub = new THREE.Group(), src = [], cpy = [], gone = [];
    stub.name = "sever-stub"; stub._cut = true;
    _ctI.copy(part.matrixWorld).invert();
    part.traverse(function (o) { src.push(o); });
    if (fly) fly.traverse(function (o) { cpy.push(o); });
    const D = { stub: stub, open: [], stay: [], left: [] };
    for (let i = 0; i < src.length; i++) {
      const o = src[i], c = cpy[i];
      if (!o.isMesh || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) continue;
      let shown = true; for (let p = o; p && p !== part; p = p.parent) if (p.visible === false) { shown = false; break; }
      if (!shown) continue;
      if (o._baseGeo || o._wset) { if (c) gone.push(c); continue; }              // (a hole in it: it went with the cut)
      const how = o.isSkinnedMesh ? false : by(o), M = new THREE.Matrix4().multiplyMatrices(_ctI, o.matrixWorld);
      let up = how === false ? null : o.geometry, dn = how === false ? o.geometry : null;
      if (how && how !== true) {
        // (what the line does not come near needs no face put in)
        const rim = [], g = o.geometry, q = cutGeo(g.boundingSphere && wellPast(g.boundingSphere, M, how.f) ? g : bakeGeo(o), M, how.f, rim); up = q[0]; dn = q[1];
        if (rim.length) D.open.push({ rim: rim, mesh: o, cloth: !!how.cloth });
        if (up && !up._cutOwn) up = o.geometry; if (dn && !dn._cutOwn) dn = o.geometry;
      }
      if (up) {
        const m = new THREE.Mesh(up, o.material); m.name = o.name; m.castShadow = o.castShadow; m.receiveShadow = o.receiveShadow; m.renderOrder = o.renderOrder;
        if (up === o.geometry && o.morphTargetInfluences) m.morphTargetInfluences = o.morphTargetInfluences.slice();
        M.decompose(m.position, m.quaternion, m.scale);
        if (up._cutOwn) { m.userData.pedInstSkip = true; D.stay.push(up, M); }
        stub.add(m);
      }
      if (dn && take) take(o, dn, M);
      if (c && c.isMesh) {
        if (!dn) gone.push(c);
        else if (dn._cutOwn) { c.geometry = dn; if (c.morphTargetInfluences) c.morphTargetInfluences = undefined; c.userData.pedInstSkip = true; D.left.push(dn, M); }
      }
    }
    for (let i = 0; i < gone.length; i++) if (gone[i].parent) gone[i].parent.remove(gone[i]);
    return D;
  }
  // what the cut opened, closed: one mesh, its own +y straight out of the wound (blood leaves along it)
  function capOn(node, open, K, ax, stick) {
    const q = new THREE.Quaternion().setFromUnitVectors(_UPY, ax), qi = q.clone().invert();
    const how = (i) => ({ seed: (K.s || 1) + i, stick: i ? 0 : stick, two: K.two, neck: K.neck, clean: K.clean });
    let flesh = 0, leg = null;
    for (const w of open) {
      const L = loopsOf(w.rim, K.G, qi);
      for (let i = 0; i < L.length && i < 3; i++) {
        if (w.cloth) { if (i < 2 && L[i].R > 0.02) { closeCloth(L[i], w.mesh.material.color); if (!leg || L[i].R > leg.R) leg = L[i]; } }
        else if (!i || L[i].R > 0.03) { closeLimb(L[i], how(i)); flesh = Math.max(flesh, L[i].R); }
      }
    }
    // (a leg drawn as its trousers alone still has a leg in them)
    if (flesh < 0.03) closeLimb(leg ? within(leg) : loopAround(K.R || 0.1), how(0));
    const m = new THREE.Mesh(cbBuild(), stumpMat());
    m.position.copy(K.G); m.quaternion.copy(q); m.castShadow = m.receiveShadow = false; m.userData.pedInstSkip = true;
    node.add(m);
    return m;
  }
  function within(L) { return loopAt(L.x.map((x) => L.cx + (x - L.cx) * 0.88), L.y.map((y) => L.cy + (y - L.cy) * 0.4 - 0.008), L.z.map((z) => L.cz + (z - L.cz) * 0.88)); }
  function loopAround(r) { const x = [], y = [], z = []; for (let i = 0; i < 16; i++) { x.push(Math.cos(i / 16 * TAU) * r); y.push(0); z.push(Math.sin(i / 16 * TAU) * r); } return loopAt(x, y, z); }
  // one joint, two holders: whatever poses the part that is gone poses what is left of it
  function rideJoint(stub, part) {
    for (const k of ["position", "rotation", "quaternion", "scale"]) Object.defineProperty(stub, k, { configurable: true, enumerable: true, value: part[k] });
    stub.updateMatrix = function () { part.updateMatrix(); this.matrix.copy(part.matrix); this.matrixWorldNeedsUpdate = true; };
  }
  function holdsOwn(actor, ch) { for (let i = 0; i < severed.length; i++) if (severed[i].actor === actor && severed[i].ch === ch) return severed[i]; return null; }
  // the record of what this body has lost, made (and an old far one given back) when there is none -> null: no room
  function severRecord(actor, ch) {
    let r = holdsOwn(actor, ch); if (r) return r;
    if (severed.length >= SEV_CAP) {
      let evict = -1, bestD2 = 18 * 18;
      for (let i = 0; i < severed.length; i++) {
        const sa = severed[i].actor;
        if (sa && (sa.isPlayer ? !(CBZ.player && CBZ.player.dead) : !sa.dead)) continue;
        const sp = bodyPos(sa), sd2 = sp ? dist2Cam(sp.x, sp.z) : 1e9;
        if (sd2 > bestD2) { bestD2 = sd2; evict = i; }
      }
      if (evict < 0) return null;
      restoreRecord(severed[evict]); severed.splice(evict, 1);
    }
    r = { actor, ch, items: [], deadAtSever: !!(actor.isPlayer ? (CBZ.player && CBZ.player.dead) : actor.dead) };
    severed.push(r);
    return r;
  }
  function isKid(a) { return !!(a && CBZ.childSafe && CBZ.childSafe.isChild && CBZ.childSafe.isChild(a)); }
  function lostNow(actor, ch, key) {
    ch._tierN = (ch._tierN | 0) + 1;                           // (his parts are not what they were: entities/pedinstance.js)
    // kept on the man, so that a rig built anew never grows it back
    if (!actor._severedKeys) actor._severedKeys = [];
    if (actor._severedKeys.indexOf(key) < 0) actor._severedKeys.push(key);
  }
  const zoneOf = (key) => key === "head" ? "neck" : key.indexOf("la") === 0 ? "armL" : key.indexOf("ra") === 0 ? "armR" : key.indexOf("ll") === 0 ? "legL" : "legR";
  function severBody(actor, key, opts) {
    opts = opts || {};
    if (!CBZ.scene || !STUMPS[key] || isKid(actor)) return false;
    const ch = actorChar(actor); if (!ch || !ch.group) return false;
    const part = partOf(ch, key); if (!part) return false;
    if (key === "head" && opts.reapply && actor._cuts && actor._cuts.head && actor._cuts.head.broke) return breakHead(actor, { reapply: true });
    { const r = holdsOwn(actor, ch); if (r) for (let i = 0; i < r.items.length; i++) if (r.items[i].key === key) return false; }      // already off
    if (part.visible === false) return false;                 // hidden by something else (LOD)
    // grab the part's world transform BEFORE anything moves this frame
    part.updateWorldMatrix(true, true);
    // the medium this joint is in, whoever asked (a bite calls from outside any gore event)
    const _sm = part.matrixWorld.elements;
    const wetHere = wetEvent || (waterOn() && woundInWater(_sm[12], _sm[13], _sm[14]));
    const r = severRecord(actor, ch); if (!r) return false;
    const realGib = ch._people && CBZ.people && CBZ.people.sever ? CBZ.people.sever(ch, key, opts) : null;
    const J = STUMPS[key], head = key === "head", parent = part.parent || (J.onBody ? (ch.body || ch.group) : ch.group);
    const line = realGib ? null : head ? (ch.neck && ch.neck.children.some((o) => o.isMesh && o.name === "head") ? neckLine(ch, actor, opts) : null) : limbLine(part, key, actor, opts);
    const flies = !opts.noFly && !opts.reapply;
    const fly = realGib && realGib.isObject3D ? realGib : flies && !realGib ? copyLimb(part) : null;
    let stump = null, stub = null;
    if (line && parent) {
      const D = divide(part, fly, head ? (o) => (o.name === "head" ? { f: line.skin } : false) : (o) => (isSkin(ch, o) ? { f: line.skin } : { f: line.cloth, cloth: true }));
      stub = D.stub; rideJoint(stub, part); parent.add(stub);
      const back = head ? _DNY : _UPY, near = dist2Cam(_sm[12], _sm[14]) < 30 * 30, reach = line.R * (line.clean ? 1.1 : 2.2);
      stump = capOn(stub, D.open, line, line.ax, line.clean ? 0.12 : 0.55); stump.name = "sever-stump-" + key;
      const wet = near ? soakOn(D.stay, reach, line.s, line.G.x, line.G.z) : null; if (wet) stub.add(wet);
      if (fly) { fly._cut = true; capOn(fly, D.open, line, back, line.clean ? 0.05 : 0.18); const w2 = near ? soakOn(D.left, reach, line.s + 5, line.G.x, line.G.z) : null; if (w2) fly.add(w2); }
    } else if (parent) {
      // a rig with no limb of ours to cut: the joint itself is the wound
      const g = new THREE.Vector3().copy(part.position);
      if (realGib && realGib.userData && realGib.userData.pivot) { parent.updateWorldMatrix(true, false); g.copy(realGib.userData.pivot).applyMatrix4(_svm.copy(parent.matrixWorld).invert()); }
      if (realGib) { stump = new THREE.Object3D(); stump.position.copy(g); parent.add(stump); } else stump = capOn(parent, [], { G: g, R: J.r, s: 7, neck: head, two: !!J.low }, J.ay < 0 ? _DNY : _UPY, 0.4);
      stump.name = "sever-stump-" + key;
    }
    part.visible = false;
    r.items.push({ key, part, stump, stub });
    lostNow(actor, ch, key); if (head) actor._decapped = true;
    // the great vessel of it stands open, in every mode (in water it feeds the cloud)
    if (stump && (debrisLaw() || survMode() || sharkMode())) {
      const zName = zoneOf(key), lps = head ? 0.032 : key === "ll" || key === "rl" ? 0.025 : 0.015, VT = CBZ.vitals;
      // vitals keeps it where it keeps everybody's (a tourniquet stops it, it can
      // kill him); a neck, and the modes it does not run in, bleed by themselves
      if (!head && VT && VT.amputated && (cityMode() || (CBZ.game && CBZ.game.mode === "escape")))
        VT.amputated(who(actor), { zone: zName, node: stump, lps: lps, by: opts.by || null, critical: !!opts.critical, again: !!opts.reapply, leg: zName.charAt(0) === "l", fromX: opts.fromX, fromZ: opts.fromZ });
      else if (!opts.reapply) openWound(actor, { node: stump, dir: _UPY, site: "stump", artery: true, zone: zName, lps: lps, tau: 25, exposed: true });
    }
    if (zoneArm(key)) {
      ch.armGone = key.charAt(0) === "l" ? -1 : 1; ch._stumpAt = stump; ch._stumpLow = !!J.low;
      // what that hand held falls
      if (key.charAt(0) === "r" && actor && !actor.isPlayer && !actor.dead && !opts.reapply && actor.armed && actor.weapon && CBZ.cityDropWeapon && cityMode() && actor.pos) {
        try { CBZ.cityDropWeapon(actor.pos.x, actor.pos.z, actor.weapon, actor.ammo, { y: actor.pos.y, body: actor }); } catch (e) {}
        actor.armed = false; actor.weapon = null; actor.ammo = 0;
        if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(actor); } catch (e) {} }
      }
    }
    if (key === "ll" || key === "rl" || key === "ll_low" || key === "rl_low") {
      ch.legGone = key.charAt(0) === "l" ? -1 : 1; ch.legHurt = null;
    }
    // ---- INTO THE MOUTH THAT TOOK IT (see THE MOUTHFUL above) --------------
    const biter = biterActor(opts);
    const jaws = !opts.noFly && !opts.boom ? mouthOf(biter) : null;
    if (jaws && holdInMouth(part, biter, jaws, key, wetHere, fly)) { ventAt(_sm[12], _sm[13], _sm[14], 0, 0, wetHere); return true; }
    if (!flies || !fly) return true;
    // ---- WHAT CAME OFF: the real meshes, in the clothes they wore -----------
    // (its hand and weapon mounts are left out; the forearm or shin comes with it, on its joint)
    if (!realGib) { stripSockets(fly); part.matrixWorld.decompose(fly.position, fly.quaternion, fly.scale); if (CBZ.pedInstanceReveal) CBZ.pedInstanceReveal(fly); }
    fly.visible = true;
    scene().add(fly);
    let dx = opts.dir ? opts.dir.x || 0 : 0, dz = opts.dir ? opts.dir.z || 0 : 0;
    const dl = Math.hypot(dx, dz);
    if (dl < 0.01) { const a = Math.random() * TAU; dx = Math.cos(a); dz = Math.sin(a); } else { dx /= dl; dz /= dl; }
    /* HOW IT LEAVES: a blade lets it drop where it was, turned a little by the
       cut; a blast throws it with what is left of the pressure that took it. */
    const p = opts.boom ? (opts.power != null ? opts.power : 0.6) : 0, k = 0.7 + 0.6 * Math.random();
    const out = opts.boom ? (2.2 + 5.5 * p) * k : 0.5 + 0.9 * k, up = opts.boom ? (1.6 + 3.4 * p) * (0.6 + 0.8 * Math.random()) : head ? 0.9 * k : 0.35 * k;
    ventAt(_sm[12], _sm[13], _sm[14], dx, dz, wetHere);
    looseAdd(fly, partShape(fly, key, line, realGib), { x: dx * out + (Math.random() - 0.5) * out * 0.4, y: up, z: dz * out + (Math.random() - 0.5) * out * 0.4 }, (opts.boom ? 3 + 6 * p : 1.6) * k, { wet: wetHere });
    return true;
  }
  // a short wet burst at a joint as it opens (under water it is a bloom)
  function ventAt(x, y, z, dx, dz, wet) {
    const was = wetEvent; wetEvent = wet;
    for (let i = 0; i < 7; i++) { const v = cone(dx, 0.7, dz, 0.8), sp = 0.8 + Math.random() * 1.9; airDrop(x, y, z, v.x * sp, v.y * sp, v.z * sp, rMM(0.9, 2.8), 0, 0, 0); }
    wetEvent = was;
  }

  /* ---- PARTS: WHAT CAME OFF, FALLING ----------------------------------------
     A limb is two or three points on stiff rods (the cut end, the elbow or the
     knee, the hand or the foot), so it tumbles, folds, meets the ground end by
     end, drapes over a kerb and lies still: no bounce, no spin it did not have.
     A head is two, the neck and the skull, and rolls. Points are in metres of
     the world; the meshes are hung on them. */
  const PARTS = [], PART_G = 11.5;
  const partCap = () => (CBZ.deviceClass === "phone" ? 10 : 32);
  const _pA = new THREE.Vector3(), _pB = new THREE.Vector3(), _pX = new THREE.Vector3(), _pY = new THREE.Vector3(), _pZ = new THREE.Vector3();
  // the points of a piece, in its own space: [x, y, z, radius, weight, ...], the joint between the last two when it has one
  function partShape(fly, key, line, whole) {
    if (whole || !line) return { a: [0, 0, 0, 0.07, 1], b: [0, key === "head" ? 0.3 : -0.35, 0, 0.07, 1] };
    const G = line.G;
    if (key === "head") return { a: [G.x, G.y + 0.02, G.z, 0.075, 0.6], b: [0, 0.34, 0.0, 0.165, 2.4] };
    const leg = key.charAt(1) === "l", low = STUMPS[key].low ? null : (fly.userData && fly.userData.low) || lowOf(fly);
    const tip = function (g) { let y = -0.2; g.traverse(function (o) { if (!o.isMesh || !o.geometry || o.name === "sever-soak") return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); y = Math.min(y, o.position.y + o.geometry.boundingBox.min.y * o.scale.y); }); return y; };
    const r = line.R, r2 = leg ? 0.075 : 0.05;
    if (!low) return { a: [G.x, G.y, G.z, r, 1], b: [G.x, tip(fly) + r2, G.z, r2, 0.8] };
    return { a: [G.x, G.y, G.z, r, leg ? 1.6 : 1], b: [low.position.x, low.position.y, low.position.z, r * 0.9, 1], c: [0, tip(low) + r2, 0, r2, 0.7], low: low, bend: leg ? 1 : -1 };
  }
  function lowOf(g) { let best = null; for (const o of g.children) if (!o.isMesh && o.children.some((m) => m.isMesh) && (!best || o.children.length > best.children.length)) best = o; return best; }
  function looseAdd(g, S, v, spin, o) {
    g.updateWorldMatrix(true, true);
    const n = S.c ? 3 : 2, s = g.scale.y, P = new Float64Array(9), V = new Float64Array(9), T = [S.a, S.b, S.c];
    for (let i = 0; i < n; i++) { _pA.set(T[i][0], T[i][1], T[i][2]).applyMatrix4(i === 2 ? S.low.matrixWorld : g.matrixWorld); P[i * 3] = _pA.x; P[i * 3 + 1] = _pA.y; P[i * 3 + 2] = _pA.z; }
    // it turns about its middle, over and over the way it goes
    const ax = -v.z, az = v.x, al = Math.hypot(ax, az) || 1, sx = ax / al * spin + (Math.random() - 0.5) * spin * 0.8, sy = (Math.random() - 0.5) * spin, sz = az / al * spin + (Math.random() - 0.5) * spin * 0.8;
    let mx = 0, my = 0, mz = 0; for (let i = 0; i < n; i++) { mx += P[i * 3] / n; my += P[i * 3 + 1] / n; mz += P[i * 3 + 2] / n; }
    for (let i = 0; i < n; i++) { const x = P[i * 3] - mx, y = P[i * 3 + 1] - my, z = P[i * 3 + 2] - mz; V[i * 3] = v.x + sy * z - sz * y; V[i * 3 + 1] = v.y + sz * x - sx * z; V[i * 3 + 2] = v.z + sx * y - sy * x; }
    const d = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
    _pX.set(1, 0, 0).applyQuaternion(g.quaternion); _pZ.set(0, 0, 1).applyQuaternion(g.quaternion);
    const e = {
      g: g, n: n, P: P, V: V, Q: new Float64Array(9), r: T.slice(0, n).map((q) => q[3] * s), w: T.slice(0, n).map((q) => 1 / q[4]), L: [d(0, 1), n > 2 ? d(1, 2) : 0], S: S, s: s,
      up: S.a[1] >= S.b[1] ? 1 : -1, Zx: _pZ.x, Zy: _pZ.y, Zz: _pZ.z, tw: 0, F: new Float64Array(3), hit: 0, on: [false, false, false],
      t: 0, still: 0, rest: false, lay: 0, sm: 0, ox: P[0], oz: P[2], wet: !!(o && o.wet), dry: !!(o && o.dry), bledAt: null, seaT: 0,
    };
    if (PARTS.length >= partCap()) {
      let k = -1, far = -1; for (let i = 0; i < PARTS.length; i++) { const q = PARTS[i]; if (!q.rest) continue; const d2 = dist2Cam(q.P[0], q.P[2]); if (d2 > far) { far = d2; k = i; } }
      if (k < 0) k = 0; rm(PARTS[k].g); PARTS.splice(k, 1);
    }
    PARTS.push(e);
    // it is made of what everybody is made of, and is drawn with them (entities/pedinstance.js)
    limbRigs.push({ group: g, dead: true, deadT: 9, get _ragActive() { return !e.rest; } });
    return e;
  }
  function partStep(e, h) {
    const P = e.P, V = e.V, Q = e.Q, n = e.n;
    for (let i = 0; i < n; i++) { const k = i * 3; if (e.wet) { const wd = Math.pow(0.2, h); V[k] *= wd; V[k + 1] = V[k + 1] * wd - PART_G * 0.16 * h; V[k + 2] *= wd; } else V[k + 1] -= PART_G * h; Q[k] = P[k]; Q[k + 1] = P[k + 1]; Q[k + 2] = P[k + 2]; P[k] += V[k] * h; P[k + 1] += V[k + 1] * h; P[k + 2] += V[k + 2] * h; e.on[i] = false; }
    const rod = function (a, b, L, least) {
      const i = a * 3, j = b * 3, x = P[j] - P[i], y = P[j + 1] - P[i + 1], z = P[j + 2] - P[i + 2], l = Math.hypot(x, y, z) || 1e-6; if (least && l >= L) return;
      const k = (l - L) / l / (e.w[a] + e.w[b]); P[i] += x * k * e.w[a]; P[i + 1] += y * k * e.w[a]; P[i + 2] += z * k * e.w[a]; P[j] -= x * k * e.w[b]; P[j + 1] -= y * k * e.w[b]; P[j + 2] -= z * k * e.w[b];
    };
    for (let it = 0; it < 5; it++) {
      if (n > 2) { rod(1, 2, e.L[1]); rod(0, 2, (e.L[0] + e.L[1]) * 0.52, true); }
      rod(0, 1, e.L[0]);
      for (let i = 0; i < n; i++) { const k = i * 3, y = e.F[i] + e.r[i]; if (P[k + 1] < y && P[k + 1] > y - 0.6) { P[k + 1] = y; e.on[i] = true; } }
    }
    let top = 0; e.hit = 0;
    for (let i = 0; i < n; i++) {
      const k = i * 3, vy = V[k + 1];
      V[k] = (P[k] - Q[k]) / h; V[k + 1] = (P[k + 1] - Q[k + 1]) / h; V[k + 2] = (P[k + 2] - Q[k + 2]) / h;
      if (e.on[i]) {
        if (vy < -0.4) e.hit = Math.max(e.hit, -vy);
        if (V[k + 1] > 0) V[k + 1] = Math.min(V[k + 1], Math.max(0, -vy) * 0.10);
        const v = Math.hypot(V[k], V[k + 2]), f = Math.min(1, (PART_G * h * 0.75 + Math.max(0, -vy) * 0.35) / (v || 1)); V[k] *= 1 - f; V[k + 2] *= 1 - f;
      }
      top = Math.max(top, V[k] * V[k] + V[k + 1] * V[k + 1] + V[k + 2] * V[k + 2]);
    }
    return top;
  }
  function partPose(e, dt) {
    const P = e.P, S = e.S, g = e.g, hi = e.up > 0 ? 0 : 3, lo = 3 - hi;
    _pY.set(P[hi] - P[lo], P[hi + 1] - P[lo + 1], P[hi + 2] - P[lo + 2]).normalize();
    _pZ.set(e.Zx, e.Zy, e.Zz); if (e.tw) _pZ.applyQuaternion(_ctQ.setFromAxisAngle(_pY, e.tw * dt));
    let ang = 0;
    if (S.low) {
      // the joint bends the one way it can: he is turned so that it does
      _pB.set(P[6] - P[3], P[7] - P[4], P[8] - P[5]).normalize();
      const along = -_pB.dot(_pY); _pB.addScaledVector(_pY, along); const s = _pB.length(); ang = Math.atan2(s, along);
      if (s > 0.02) { _pB.multiplyScalar(-S.bend / s); const k = Math.min(1, dt * 16 * s + (e.rest ? 1 : 0)); if (_pB.dot(_pZ) < -0.9) _pZ.addScaledVector(_pX.crossVectors(_pY, _pZ), 0.3); _pZ.lerp(_pB, k); }
    }
    _pZ.addScaledVector(_pY, -_pZ.dot(_pY)); if (_pZ.lengthSq() < 1e-6) _pZ.set(-_pY.y, _pY.x, 0.01).addScaledVector(_pY, 0); _pZ.normalize();
    e.Zx = _pZ.x; e.Zy = _pZ.y; e.Zz = _pZ.z;
    _pX.crossVectors(_pY, _pZ).normalize(); _pZ.crossVectors(_pX, _pY);
    _svm.makeBasis(_pX, _pY, _pZ); g.quaternion.setFromRotationMatrix(_svm);
    _pA.set(S.b[0], S.b[1], S.b[2]).multiply(g.scale).applyQuaternion(g.quaternion); g.position.set(P[3] - _pA.x, P[4] - _pA.y, P[5] - _pA.z);
    if (S.low) S.low.rotation.set(S.bend * ang, 0, 0);
  }
  const _pw = new THREE.Vector3();
  function updateParts(dt) {
    for (let q = PARTS.length - 1; q >= 0; q--) {
      const e = PARTS[q], P = e.P, V = e.V, n = e.n;
      if (!e.g.parent) { PARTS.splice(q, 1); continue; }
      if (e.rest) continue;
      e.t += dt;
      if (waterOn()) { e.seaT -= dt; if (e.seaT <= 0) { e.seaT = 0.1; const sub = submRaw(P[0], P[1], P[2]), under = sub !== DRY && sub >= 0; if (under && !e.wet) { if (CBZ.waterSplashAt) { try { CBZ.waterSplashAt(P[0], P[1] + sub, P[2], 1.2); } catch (x) {} } for (let i = 0; i < 9; i++) V[i] *= 0.4; } e.wet = under; } }
      for (let i = 0; i < n; i++) e.F[i] = decalFloorAt(P[i * 3], P[i * 3 + 2], P[i * 3 + 1] + 0.25, true);
      const h = Math.min(dt, 1 / 24) / 2; let top = 0;
      const x0 = P[3], y0 = P[4], z0 = P[5];
      for (let k = 0; k < 2; k++) top = partStep(e, h);
      // a wall in its way: it stops there, slides down it and leaves blood on it
      const mv = Math.hypot(P[3] - x0, P[4] - y0, P[5] - z0);
      if (mv > 0.012) {
        const r = e.r[1], ux = (P[3] - x0) / mv, uy = (P[4] - y0) / mv, uz = (P[5] - z0) / mv, H = sweepHit(x0, y0, z0, x0 + ux * (mv + r), y0 + uy * (mv + r), z0 + uz * (mv + r));
        if (H && H.kind === 0) {
          const sp = Math.hypot(V[3], V[4], V[5]);
          if (!e.dry && sp > 1.5) queueMark(H.kind, H.x, H.y, H.z, H.nx, H.ny, H.nz, V[3], V[4], V[5], 0.004, 0.06 + 0.02 * Math.min(4, sp), H.a0, H.a1, H.b0, H.b1, H.c, H.drawn || H.proved ? 0.004 : 0.02, false, 0.4);
          const bx = x0 + ux * Math.max(0, H.t - r) - P[3], bz = z0 + uz * Math.max(0, H.t - r) - P[5];
          for (let i = 0; i < n; i++) { P[i * 3] += bx; P[i * 3 + 2] += bz; const vn = V[i * 3] * H.nx + V[i * 3 + 2] * H.nz; if (vn < 0) { V[i * 3] -= vn * 1.12 * H.nx; V[i * 3 + 2] -= vn * 1.12 * H.nz; } V[i * 3] *= 0.6; V[i * 3 + 2] *= 0.6; }
        }
      }
      // it rolls under itself as it slides across
      { const k = e.up > 0 ? 1 : -1; _pw.set((P[0] - P[3]) * k, (P[1] - P[4]) * k, (P[2] - P[5]) * k).normalize(); const sx = _pw.z, sz = -_pw.x, sl = Math.hypot(sx, sz), on = e.on[1]; const w = on && sl > 0.2 ? (V[3] * sx + V[5] * sz) / sl / Math.max(0.05, e.r[1]) : e.tw; e.tw += (w - e.tw) * Math.min(1, dt * (on ? 14 : 0.5)); if (on) e.tw *= Math.pow(0.2, dt); }
      partPose(e, dt);
      if (!e.dry && !e.wet) partBleeds(e, dt);
      const down = e.on[0] || e.on[1] || e.on[2];
      e.still = down && top < 0.02 ? e.still + dt : 0;
      if (e.still > 0.35 || e.t > 12) { e.rest = true; e.tw = 0; for (let i = 0; i < 9; i++) V[i] = 0; partPose(e, 0.05); if (!e.dry) landBleed({ limb: true, wet: e.wet }, partCut(e)); }
    }
  }
  // where a piece bleeds from: its own cut
  function partCut(e) { let m = null; e.g.traverse(function (o) { if (!m && o.isMesh && o.material === M_STUMP) m = o; }); return m || e.g; }
  /* it sheds a line of drops as it flies, a splash where it first lands, a
     smear for as long as it slides */
  function partBleeds(e, dt) {
    const P = e.P, V = e.V;
    if (e.t < 1.1 && !(e.on[0] || e.on[1])) {
      e.sm -= dt;
      if (e.sm <= 0) { e.sm = 0.035 + Math.random() * 0.03; airMarkP = 0.6; airCause = "piece"; airDrop(P[0], P[1], P[2], V[0] * 0.8 + (Math.random() - 0.5) * 0.5, V[1] * 0.8 + (Math.random() - 0.5) * 0.5, V[2] * 0.8 + (Math.random() - 0.5) * 0.5, rMM(0.9, 2.8), 0, 0, 0); airMarkP = 1; airCause = "spray"; }
      return;
    }
    if (dist2Cam(P[0], P[2]) > 45 * 45 || !e.on[0]) return;
    const sp = Math.hypot(V[0], V[2]), dx = sp > 0.05 ? V[0] / sp : 1, dz = sp > 0.05 ? V[2] / sp : 0;
    if (!e.lay) { e.lay = 1; e.ox = P[0]; e.oz = P[2]; layStain(P[0] + dx * 0.05, P[2] + dz * 0.05, CELL_SPLAT[0], 0.20 + 0.05 * Math.min(3, e.hit), 0.26 + 0.09 * Math.min(4, sp + e.hit * 0.5), dx, dz, { growT: 0.1, grow0: 0.4, dryT: 30, thick: 0.75 }); return; }
    const gx = P[0] - e.ox, gz = P[2] - e.oz, gone = Math.hypot(gx, gz);
    if (gone > 0.22 && e.lay < 9) { e.lay++; layStain((P[0] + e.ox) / 2, (P[2] + e.oz) / 2, CELL_SMEAR, 0.10 + 0.07 * Math.random(), gone * 1.5, gx / gone, gz / gone, { growT: 0.1, grow0: 0.3, dryT: 26, thick: 0.6, thr: 0.07, broken: 0.4 }); e.ox = P[0]; e.oz = P[2]; }
  }

  /* ---- SCRAPS: skull, scalp, rags, plaster -----------------------------------
     Pieces too small to be anybody's part, all in one mesh, moved here on the
     CPU while they fly and never touched again once they lie: one draw call for
     all of them, whatever the body count. The oldest make room. */
  const SCRAPS = [];
  let scrMesh = null, scrP = null, scrN = null, scrC = null, scrU = null, scrV = 0, scrAt = 0, scrTop = 0;
  function scrReady() {
    if (!scrMesh) {
      scrV = CBZ.deviceClass === "phone" ? 6000 : 24000;
      const g = new THREE.BufferGeometry(), at = (n, T, norm) => { const a = new THREE.BufferAttribute(new T(scrV * n), n, !!norm); a.setUsage(THREE.DynamicDrawUsage); return a; };
      g.setAttribute("position", scrP = at(3, Float32Array)); g.setAttribute("normal", scrN = at(3, Int8Array, true)); g.setAttribute("color", scrC = at(3, Uint8Array, true)); g.setAttribute("uv", scrU = at(2, Float32Array));
      g.setDrawRange(0, 0); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6);
      scrMesh = new THREE.Mesh(g, stumpMat()); scrMesh.name = "gore-scraps"; scrMesh.frustumCulled = false; scrMesh.castShadow = false; scrMesh.receiveShadow = false; scrMesh.raycast = NO_RAY; scrMesh.userData.pedInstSkip = true;
    }
    if (scrMesh.parent !== scene()) scene().add(scrMesh);
    return true;
  }
  // P, N: corners (about the piece's own middle, in the world's axes) and their normals; C, U: colours and places in the pictures
  function scrapAdd(P, N, C, U, x, y, z, v, spin, thick, o) {
    const n = P.length / 3; if (!n || n > 1500 || !CBZ.scene) return null; scrReady();
    if (scrAt + n > scrV) scrAt = 0;
    for (let i = SCRAPS.length - 1; i >= 0; i--) { const s = SCRAPS[i]; if (s.at < scrAt + n && s.at + s.n > scrAt) { scrP.array.fill(0, s.at * 3, (s.at + s.n) * 3); scrP.addUpdateRange(s.at * 3, s.n * 3); SCRAPS.splice(i, 1); } }
    const at = scrAt; scrAt += n; scrTop = Math.max(scrTop, scrAt);
    for (let i = 0; i < n * 3; i++) scrC.array[at * 3 + i] = 255 * clamp01(C[i]);
    for (let i = 0; i < n * 2; i++) scrU.array[at * 2 + i] = U[i];
    scrC.addUpdateRange(at * 3, n * 3); scrC.needsUpdate = true; scrU.addUpdateRange(at * 2, n * 2); scrU.needsUpdate = true;
    // which way it is thin: it comes to lie on that side
    let ax = 0, ay = 0, az = 0, r = 0; for (let i = 0; i < n * 3; i += 3) { const s = N[i] * (N[0] || 1e-3) + N[i + 1] * N[1] + N[i + 2] * N[2] < 0 ? -1 : 1; ax += N[i] * s; ay += N[i + 1] * s; az += N[i + 2] * s; r = Math.max(r, Math.hypot(P[i], P[i + 1], P[i + 2])); }
    const al = Math.hypot(ax, ay, az) || 1, R = Math.random;
    const e = { at: at, n: n, P: new Float32Array(P), N: new Float32Array(N), x: x, y: y, z: z, vx: v.x, vy: v.y, vz: v.z, q: new THREE.Quaternion(), wx: (R() - 0.5) * 2 * spin, wy: (R() - 0.5) * 2 * spin, wz: (R() - 0.5) * 2 * spin,
      ax: ax / al, ay: ay / al, az: az / al, r: r, thick: thick, rest: false, t: 0, bled: !!(o && o.dry), drag: (o && o.drag) || 0.15, trl: 0 };
    SCRAPS.push(e); scrDraw(e);
    scrMesh.geometry.setDrawRange(0, scrTop);
    return e;
  }
  function scrDraw(e) {
    const a = scrP.array, b = scrN.array, P = e.P, N = e.N, q = e.q, x2 = q.x + q.x, y2 = q.y + q.y, z2 = q.z + q.z, xx = q.x * x2, xy = q.x * y2, xz = q.x * z2, yy = q.y * y2, yz = q.y * z2, zz = q.z * z2, wx = q.w * x2, wy = q.w * y2, wz = q.w * z2;
    const m0 = 1 - yy - zz, m1 = xy - wz, m2 = xz + wy, m3 = xy + wz, m4 = 1 - xx - zz, m5 = yz - wx, m6 = xz - wy, m7 = yz + wx, m8 = 1 - xx - yy;
    for (let i = 0, k = e.at * 3; i < P.length; i += 3, k += 3) {
      const x = P[i], y = P[i + 1], z = P[i + 2], u = N[i], v = N[i + 1], w = N[i + 2];
      a[k] = e.x + m0 * x + m1 * y + m2 * z; a[k + 1] = e.y + m3 * x + m4 * y + m5 * z; a[k + 2] = e.z + m6 * x + m7 * y + m8 * z;
      b[k] = 127 * (m0 * u + m1 * v + m2 * w); b[k + 1] = 127 * (m3 * u + m4 * v + m5 * w); b[k + 2] = 127 * (m6 * u + m7 * v + m8 * w);
    }
    scrP.addUpdateRange(e.at * 3, e.n * 3); scrP.needsUpdate = true; scrN.addUpdateRange(e.at * 3, e.n * 3); scrN.needsUpdate = true;
  }
  const _sq = new THREE.Quaternion();
  function updateScraps(dt) {
    let live = false;
    for (let i = SCRAPS.length - 1; i >= 0; i--) {
      const e = SCRAPS[i]; if (e.rest) continue; live = true; e.t += dt;
      const dr = Math.pow(e.drag, dt), x0 = e.x, y0 = e.y, z0 = e.z;
      e.vx *= dr; e.vz *= dr; e.vy = e.vy * dr - PART_G * dt; e.x += e.vx * dt; e.y += e.vy * dt; e.z += e.vz * dt;
      const sp = Math.hypot(e.x - x0, e.y - y0, e.z - z0);
      if (sp > 0.03) {
        const H = sweepHit(x0, y0, z0, e.x, e.y, e.z);
        if (H && H.kind === 0) {
          if (!e.bled) queueMark(H.kind, H.x, H.y, H.z, H.nx, H.ny, H.nz, e.vx, e.vy, e.vz, 0.003, 0.03 + e.r * 0.5, H.a0, H.a1, H.b0, H.b1, H.c, H.drawn || H.proved ? 0.004 : 0.02, false, 0.15);
          e.x = H.x + H.nx * 0.02; e.y = H.y; e.z = H.z + H.nz * 0.02; const vn = e.vx * H.nx + e.vz * H.nz; e.vx = (e.vx - 1.2 * vn * H.nx) * 0.3; e.vz = (e.vz - 1.2 * vn * H.nz) * 0.3; e.vy *= 0.4;
        }
      }
      const w = Math.hypot(e.wx, e.wy, e.wz); if (w > 0.01) { _sq.setFromAxisAngle(_pw.set(e.wx / w, e.wy / w, e.wz / w), w * dt); e.q.premultiply(_sq); }
      if (!e.bled && e.t < 0.7) { e.trl -= dt; if (e.trl <= 0) { e.trl = 0.06 + Math.random() * 0.06; airMarkP = 0.35; airCause = "piece"; airDrop(e.x, e.y, e.z, e.vx * 0.8, e.vy * 0.8, e.vz * 0.8, rMM(0.5, 1.6), 0, 0, 0); airMarkP = 1; airCause = "spray"; } }
      const fl = decalFloorAt(e.x, e.z, e.y + 0.3, true);
      if (e.y <= fl + e.r * 0.4 && e.vy < 0) {
        // it slaps down on its flat side and slides a little
        if (!e.bled && !e.down && dist2Cam(e.x, e.z) < 30 * 30) { const s = Math.hypot(e.vx, e.vz) || 1; layStain(e.x, e.z, CELL_SPLAT[1], 0.05 + e.r * 0.9, 0.06 + e.r * 1.1 + 0.02 * s, e.vx / s, e.vz / s, { growT: 0.05, grow0: 0.6, dryT: 24, thick: 0.6 }); }
        e.down = (e.down || 0) + 1; e.vy *= -0.12; e.vx *= 0.45; e.vz *= 0.45; e.wx *= 0.3; e.wy *= 0.3; e.wz *= 0.3;
      }
      if (e.down) {
        _pA.set(e.ax, e.ay, e.az).applyQuaternion(e.q); _sq.setFromUnitVectors(_pA, _pB.set(0, _pA.y < 0 ? -1 : 1, 0)); const k = Math.min(1, dt * 14); _sq.slerp(_ctQ.identity(), 1 - k); e.q.premultiply(_sq);
        const want = fl + e.thick; if (e.y < want) { e.y = want; e.vy = 0; e.vx *= Math.pow(0.02, dt); e.vz *= Math.pow(0.02, dt); }
        if (Math.abs(_pA.y) > 0.985 && e.y < want + 0.01 && Math.hypot(e.vx, e.vz) < 0.25) { e.rest = true; e.y = want; }
      }
      if (e.t > 8) e.rest = true;
      scrDraw(e);
    }
    if (scrMesh) scrMesh.visible = SCRAPS.length > 0;
    return live;
  }
  function scrapsWipe() { SCRAPS.length = 0; scrAt = scrTop = 0; if (scrMesh) { scrMesh.geometry.setDrawRange(0, 0); if (scrMesh.parent) scrMesh.parent.remove(scrMesh); } }

  const _hD = new THREE.Vector3(), _hE = new THREE.Vector3(), _hS = new THREE.Vector3(), _hQ = new THREE.Quaternion(), _hI = new THREE.Quaternion(), _hM = new THREE.Matrix4();
  // the opening c in a neck and all that hangs on it -> what stays, closed and wet, and the pieces that leave it. Nothing of his own is touched.
  function openHead(part, skull, ch, c, hk, near) {
    const n = _hS.fromArray(c.n), G = new THREE.Vector3().fromArray(c.C), q = _hQ.setFromUnitVectors(_UPY, n), qi = _hI.copy(q).invert(), m = _hM.makeRotationFromQuaternion(qi).elements;
    // the head's own space, seen from the opening: x, z round it, y straight out of it
    const m0 = m[0], m1 = m[1], m2 = m[2], m4 = m[4], m5 = m[5], m6 = m[6], m8 = m[8], m9 = m[9], m10 = m[10], Gx = G.x, Gy = G.y, Gz = G.z, ex = c.e[0], ey = c.e[1], ez = c.e[2], rag = raggedly(c.s), hole = c.hole || 0, re = c.re || 0, wob = 0.17 * hk;
    const f = function (x, y, z) {
      const X = x - Gx, Y = y - Gy, Z = z - Gz, a = m0 * X + m4 * Y + m8 * Z, b = m1 * X + m5 * Y + m9 * Z, t = m2 * X + m6 * Y + m10 * Z, w = rag(Math.atan2(t, a));
      if (hole) return Math.sqrt(a * a + b * b + t * t) - hole * (1 + 0.6 * w);
      // (where the shot went in runs into the rest with no horns between)
      const p = wob * w - b, u = Math.hypot(x - ex, y - ey, z - ez) - re * (1 + 0.5 * w), h = clamp01(0.5 + (u - p) / (2 * wob));
      return u + (p - u) * h - wob * h * (1 - h);
    };
    const got = [], inv = new THREE.Matrix4().copy(part.matrixWorld).invert(), under = (m, nm) => { for (let p = m; p && p !== part; p = p.parent) if ((p.name || "").indexOf(nm) === 0) return true; return false; };
    const D = divide(part, null, function (m) {
      if (m === skull || isHair(ch, m)) return { f: f };
      if (!under(m, "face") && !under(m, "eyes")) return false;
      // an eye, a lip, a lid: there or not. What runs over the whole face is cut with it.
      const g = m.geometry; if (!g.boundingSphere) g.computeBoundingSphere();
      _pA.copy(g.boundingSphere.center).applyMatrix4(m.matrixWorld).applyMatrix4(inv);
      const rr = g.boundingSphere.radius * m.matrixWorld.getMaxScaleOnAxis() / part.matrixWorld.getMaxScaleOnAxis();
      return rr > 0.075 * hk && m.name !== "eye" ? { f: f } : f(_pA.x, _pA.y, _pA.z) > rr * 0.5;
    }, function (m, g, M) { if (g._cutOwn && (m === skull || isHair(ch, m))) got.push({ hair: m !== skull, mesh: m, g: g, M: M }); });
    const stub = D.stub; rideJoint(stub, part);
    // his eyes are nobody's now
    for (const m of stub.children) if (m.name === "eye") { m.rotateX((ldHash(c.s, m.id, 5) - 0.7) * 0.7); m.rotateY((ldHash(c.s, m.id, 7) - 0.5) * 0.9); }
    const mine = D.open.filter((w) => w.mesh === skull), over = [].concat(...D.open.filter((w) => w.mesh !== skull && isHair(ch, w.mesh)).map((w) => w.rim)), loops = mine.length ? loopsOf(mine[0].rim, G, qi, over) : [];
    if (near && loops.length && loops[0].R > 0.05 * hk) flapsOut(stub, D, got, loops[0], G, q, qi, c.s, hk, hole);
    for (let i = 0; i < loops.length && i < 3; i++) if (!i || loops[i].R > 0.025) closeSkull(loops[i], c.s + i * 3);
    if (hole) wentIn(D, _pA.fromArray(c.e), _pB.fromArray(c.d), G, qi, hk);
    const cap = new THREE.Mesh(CB.I.length ? cbBuild() : new THREE.BufferGeometry(), stumpMat());
    cap.name = "sever-stump-head"; cap.position.copy(G); cap.quaternion.copy(q); cap.castShadow = cap.receiveShadow = false; cap.userData.pedInstSkip = true; stub.add(cap);
    const wet = near ? soakOn(D.stay, (hole ? 0.10 : 0.17) * hk, c.s, Gx, Gz) : null; if (wet) stub.add(wet);
    return { stub: stub, cap: cap, got: got, n: n, G: G };
  }
  /* THE SAME, ON A BALL, BEFORE THE FIRST ROUND. The first head of a fight cost
     seven times what the tenth did (38 ms and 5, the same head), only because
     its code had never run. With a gun out that opens heads it runs on a ball
     of skin and hair, a few corners first and then more, a little every third
     frame; then one ball every second and a half, since the engine throws away
     what has not run for a while. Nothing is drawn or kept of it. */
  const BALLS = [[6, 5], [8, 6], [10, 8], [12, 10], [16, 12], [16, 12], [20, 14], [20, 14], [16, 12]];
  let ballAt = 0, ballT = 0;
  function practise(dt) {
    ballT -= dt;
    if (ballT > 0 || !CBZ.playerArmed || !CBZ.playerArmed() || !headHit({ wkey: CBZ.currentWeaponId, dist: 1 }, 0)) return;
    const k = BALLS[ballAt], part = new THREE.Group(), W = new THREE.Matrix4(), ball = (r, name) => {
      // (the rows of numbers a real head has: others would teach it nothing)
      const g = new THREE.SphereGeometry(r, k[0], k[1]), n = g.attributes.position.count, m = new THREE.Mesh(g, soakMat());
      g.setAttribute("bodyFx", new THREE.BufferAttribute(new Uint8Array(n * 4), 4, true));
      m.name = name; m.position.set(0, 0.34, -0.01); part.add(m); return m;
    };
    if (ballAt < BALLS.length - 1) { ballAt++; ballT = 0.1; } else ballT = 1.5;
    const skull = ball(0.25, "head"), hair = ball(0.262, "hair"), g = skull.geometry; part.updateMatrixWorld(true);
    g.morphTargetsRelative = true; g.morphAttributes.position = [new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(0.001), 3)]; skull.morphTargetInfluences = [0.5];
    const o = openHead(part, skull, { skinSlots: { hair: [hair] } }, { s: 7 + ballAt, e: [0, 0.36, 0.24], d: [0, 0, -1], n: [0, 0.5, -0.866], C: [0, 0.38, -0.25], hole: 0.068 }, 1, true);
    shatter(o.got, W, o.G, o.n, _hD.set(0, 0, -1), 0.55, 3, 7, NO_RAY);
  }
  /* A HEAD BROKEN OPEN. A handgun's round leaves it whole, a hole each side. A
     rifle's opens the far side of it (hole: how wide, in metres of the head's
     own drawing). A shotgun at arm's length takes a part of it away (power:
     more, the closer it was): what the shot met and the vault above it, further
     down on the side it left by. The rest stays on his neck, open: its torn
     edge, the bone's edge in it, flaps of scalp folded out over them. What is
     gone goes as pieces of his own skull, skin and hair down the line of the
     shot. o: { dir, point (world), power | hole, reapply } */
  function breakHead(actor, o) {
    o = o || NO_OPTS;
    if (!CBZ.scene || isKid(actor)) return false;
    const ch = actorChar(actor), part = ch && ch.neck; if (!part || part.visible === false) return false;
    const skull = part.children.find((m) => m.isMesh && m.name === "head"); if (!skull) return false;
    { const r = holdsOwn(actor, ch); if (r) for (let i = 0; i < r.items.length; i++) if (r.items[i].key === "head") return false; }
    part.updateWorldMatrix(true, true);
    const r = severRecord(actor, ch); if (!r) return false;
    const hk = ch.profile && ch.profile.headSize > 0 ? ch.profile.headSize / 0.6 : 1, K = actor._cuts || (actor._cuts = {}), R = Math.random, near = dist2Cam(part.matrixWorld.elements[12], part.matrixWorld.elements[14]) < 32 * 32;
    let c = o.reapply && K.head && K.head.broke ? K.head : null;
    if (!c) {
      const d = _hD.set(o.dir ? o.dir.x || 0 : 0, o.dir ? o.dir.y || 0 : 0, o.dir ? o.dir.z || 0 : -1).transformDirection(_hM.copy(part.matrixWorld).invert());
      const S = _hS.set(0, 0.34, -0.01).multiplyScalar(hk), e = o.point ? _hE.set(o.point.x, o.point.y, o.point.z).applyMatrix4(_hM) : _hE.copy(S).addScaledVector(d, -0.28 * hk);
      if (e.distanceTo(S) > 0.42 * hk) e.sub(S).setLength(0.30 * hk).add(S);
      c = K.head = { broke: true, s: 1 + (R() * 9000 | 0), d: d.toArray(), e: e.toArray() };
      if (o.hole) {
        // where the line leaves the skull
        const q = e.clone().sub(S), rx = 0.225 * hk, ry = 0.29 * hk, rz = 0.28 * hk, A = (d.x / rx) ** 2 + (d.y / ry) ** 2 + (d.z / rz) ** 2, B = q.x * d.x / rx / rx + q.y * d.y / ry / ry + q.z * d.z / rz / rz, C0 = (q.x / rx) ** 2 + (q.y / ry) ** 2 + (q.z / rz) ** 2 - 1, h = B * B - A * C0;
        const x = h > 0 ? q.addScaledVector(d, (-B + Math.sqrt(h)) / A) : d.clone().multiplyScalar(0.27 * hk);
        c.hole = o.hole * hk; c.n = x.clone().multiplyScalar(1 / x.length()).multiplyScalar(0.6).addScaledVector(d, 0.4).normalize().toArray(); c.C = x.add(S).toArray();
      } else {
        const p = o.power != null ? o.power : 0.8, side = (R() < 0.5 ? -1 : 1) * (0.06 + 0.18 * R());
        c.power = p; c.n = d.clone().multiplyScalar(0.42).add(_pA.set(-d.z * side, 1, d.x * side)).normalize().toArray(); c.re = (0.07 + 0.035 * p) * hk;
        // as far down as where it went in, never lower than the ears
        const u = Math.max(0.19 * hk, Math.min((0.455 - 0.15 * p) * hk, (c.e[0] * c.n[0] + c.e[1] * c.n[1] + c.e[2] * c.n[2] + 0.02 * hk) / c.n[1])); c.C = [0, u, 0];
      }
    }
    const { stub, cap, got, n, G } = openHead(part, skull, ch, c, hk, near), hole = c.hole || 0;
    (part.parent || ch.body || ch.group).add(stub);
    part.visible = false;
    // (with a hole in it it is his head still: rounds and marks find it)
    const own = hole ? stub.children.find((m) => m.name === "head") : null, slot = own && ch.skinSlots ? ch.skinSlots.head : null;
    if (slot) ch.skinSlots.head = [own];
    r.items.push({ key: "head", part: part, stump: cap, stub: stub, slot: slot });
    lostNow(actor, ch, "head"); actor._decapped = !slot;
    if (o.reapply) return true;
    // the heart does not know yet: it comes in beats, each weaker, while he drops
    openWound(actor, { node: cap, dir: _UPY, site: "stump", artery: true, zone: "neck", lps: hole ? 0.010 : 0.034, tau: hole ? 34 : 12, exposed: true });
    if (near) {
      _hD.set(o.dir ? o.dir.x || 0 : 0, o.dir ? o.dir.y || 0 : 0, o.dir ? o.dir.z || 0 : -1).normalize();
      shatter(got, part.matrixWorld, G, n, _hD, hole ? 0.55 : 0.55 + 0.6 * (c.power || 0.8), hole ? 3 : CBZ.deviceClass === "phone" ? 4 : 8, c.s);
    }
    if (!hole) knockHat(ch, _hD);
    return true;
  }
  /* WHERE THE ROUND WENT IN, small and round on the skin of the side it came
     from: a black middle, a raw ring, and what runs out of it. e: that point,
     d: the way it went, both in the head's own space. */
  function wentIn(D, e, d, G, qi, hk) {
    let best = 9, nx = 0, ny = 0, nz = 0, on = null; const V = [0, 0, 0, 0, 0, 0, 0, 0, 0], ox = e.x - d.x * 0.25 * hk, oy = e.y - d.y * 0.25 * hk, oz = e.z - d.z * 0.25 * hk;
    for (let l = 0; l < D.stay.length; l += 2) {
      const g = D.stay[l], m = D.stay[l + 1].elements, I = g.index && g.index.array; if (!I) continue; const P = plain(g.attributes.position);
      for (let t = 0; t < I.length; t += 3) {
        for (let c = 0; c < 3; c++) { const i = I[t + c] * 3, x = P[i], y = P[i + 1], z = P[i + 2]; V[c * 3] = m[0] * x + m[4] * y + m[8] * z + m[12] - ox; V[c * 3 + 1] = m[1] * x + m[5] * y + m[9] * z + m[13] - oy; V[c * 3 + 2] = m[2] * x + m[6] * y + m[10] * z + m[14] - oz; }
        const ax = V[3] - V[0], ay = V[4] - V[1], az = V[5] - V[2], bx = V[6] - V[0], by = V[7] - V[1], bz = V[8] - V[2];
        const px = d.y * bz - d.z * by, py = d.z * bx - d.x * bz, pz = d.x * by - d.y * bx, det = ax * px + ay * py + az * pz; if (Math.abs(det) < 1e-10) continue;
        const u = -(V[0] * px + V[1] * py + V[2] * pz) / det; if (u < 0 || u > 1) continue;
        const qx = -(V[1] * az - V[2] * ay), qy = -(V[2] * ax - V[0] * az), qz = -(V[0] * ay - V[1] * ax), v = (d.x * qx + d.y * qy + d.z * qz) / det; if (v < 0 || u + v > 1) continue;
        const s = (bx * qx + by * qy + bz * qz) / det; if (!(s > 0 && s < best)) continue;
        best = s; on = g; nx = ay * bz - az * by; ny = az * bx - ax * bz; nz = ax * by - ay * bx;
      }
    }
    if (!on || best > 0.5 * hk) return;
    const n = _ctN.set(nx, ny, nz).normalize(); if (n.dot(d) > 0) n.negate();
    const X = new THREE.Vector3(ox, oy, oz).addScaledVector(d, best), q = new THREE.Quaternion().setFromUnitVectors(_UPY, n), R = ldRand(977 + Math.round(best * 9e4)), N = 12, b = CB.P.length / 3, w = [];
    for (let i = 0; i < N; i++) w.push(0.82 + 0.36 * R());
    const K = [[0, -0.001, 0.03, 0.004, 0.004], [0.0062, 0.0006, 0.045, 0.005, 0.006], [0.0082, 0.0022, 0.30, 0.035, 0.030], [0.0125, 0.0006, 0.20, 0.03, 0.026]];
    for (let k = 0; k < 4; k++) for (let i = 0; i < N; i++) {
      const a = -i / N * TAU, r = K[k][0] * (k > 1 ? w[i] : 1) * hk; _ctV.set(Math.cos(a) * r, K[k][1], Math.sin(a) * r).applyQuaternion(q).add(X).sub(G).applyQuaternion(qi);
      cbV(_ctV.x, _ctV.y, _ctV.z, K[k][2], K[k][3], K[k][4], picU(3, Math.cos(a) * 0.4), picV(3, Math.sin(a) * 0.4));
      if (k < 3) { const j = (i + 1) % N, o = b + k * N + i, t = b + k * N + j; CB.I.push(o, o + N, t, t, o + N, t + N); }
    }
    for (let l = 0; l < D.stay.length; l += 2) {
      const g = D.stay[l], m = D.stay[l + 1].elements, A = g._d; if (!A) continue; const P = plain(g.attributes.position), n = g.attributes.position.count;
      for (let i = 0; i < n; i++) { const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], ax = m[0] * x + m[4] * y + m[8] * z + m[12] - X.x, ay = m[1] * x + m[5] * y + m[9] * z + m[13] - X.y, az = m[2] * x + m[6] * y + m[10] * z + m[14] - X.z; A[i] = Math.min(A[i], Math.hypot(ax, Math.max(ay, 0) * 1.6 + Math.min(ay, 0) * 0.45, az) - 0.004); }
    }
  }
  /* FLAPS OF SCALP: here and there round the opening a strip of what stood over
     it was not torn away but folded out, skin and hair and all, its raw side up. */
  function flapsOut(stub, D, got, L, G, q, qi, seed, hk, hole) {
    const R = ldRand(seed * 17 + 11), F = [], N = 48, rr = new Float32Array(N), ry = new Float32Array(N), cnt = new Float32Array(N), n = hole ? 2 : 3 + (seed % 2);
    for (let i = 0; i < n; i++) F.push({ a: (i + 0.7 * R()) / n * TAU, w: (hole ? 0.5 : 0.26) + 0.30 * R(), h: (hole ? 0.035 : 0.06 + 0.06 * R()) * hk, b0: 0.65 + 0.5 * R(), b1: 2.1 + 0.8 * R() });
    const bin = (a) => ((a / TAU % 1 + 1) % 1) * N;
    for (let i = 0; i < L.n; i++) { const k = Math.floor(bin(Math.atan2(L.z[i], L.x[i]))) % N, l = Math.hypot(L.x[i], L.z[i]); if (!cnt[k] || l < rr[k]) { rr[k] = l; ry[k] = L.y[i]; } cnt[k]++; }
    for (let i = 0; i < N; i++) if (!cnt[i]) { let a = 1, b = 1; while (a < N && !cnt[(i - a + N) % N]) a++; while (b < N && !cnt[(i + b) % N]) b++; const p = (i - a + N) % N, s = (i + b) % N, t = a / (a + b); rr[i] = rr[p] + (rr[s] - rr[p]) * t; ry[i] = ry[p] + (ry[s] - ry[p]) * t; }
    const rim = function (a, A) { const x = bin(a) - 0.5, i = Math.floor(x), t = x - i, p = (i + N) % N, s = (i + 1 + N) % N; return A[p] + (A[s] - A[p]) * t; };
    const of = function (a) { let best = null, H = -0.02; for (const p of F) { let d = Math.abs(a - p.a) % TAU; if (d > Math.PI) d = TAU - d; const u = d / p.w, h = p.h * (1 - u * u); if (u < 1 && h > H) { H = h; best = p; } } _fl.p = best; _fl.H = H; return _fl; };
    const T = new THREE.Matrix4().makeRotationFromQuaternion(qi).multiply(new THREE.Matrix4().makeTranslation(-G.x, -G.y, -G.z));
    const f = function (x, y, z) { const a = Math.atan2(z, x), h = y - rim(a, ry), w = of(a); return Math.min(h + 0.002, w.H * (0.86 + 0.28 * ldNoise(a * 9 + 40, seed, 113)) - h); };
    for (const w of got) {
      const M = new THREE.Matrix4().multiplyMatrices(T, w.M), c = cutGeo(w.g, M, f, null), g = c[0]; if (!g || !g._cutOwn || !(g.attributes.position.array instanceof Float32Array) || !g.index) continue;
      if (c[1]) w.g = c[1];
      const P = g.attributes.position.array, V = g.attributes.normal && g.attributes.normal.array, Mi = new THREE.Matrix4().copy(M).invert(), cn = P.length / 3, base = CB.P.length / 3, Rn = 0.24 * hk;
      for (let i = 0; i < cn; i++) {
        _ctV.set(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]).applyMatrix4(M);
        const a = Math.atan2(_ctV.z, _ctV.x), ca = Math.cos(a), sa = Math.sin(a), y0 = rim(a, ry), r0 = rim(a, rr), h = Math.max(0, _ctV.y - y0), b = of(a).p || F[0], s = h * 1.06, k = (b.b1 - b.b0) / b.h, ang = b.b0 + k * s;
        const off = Math.max(-0.02, Math.min(0.05, Math.hypot(_ctV.x, _ctV.z) - r0 + h * h / (2 * Rn)));
        const rad = r0 + (Math.cos(b.b0) - Math.cos(ang)) / k + off * Math.cos(ang), yy = y0 + (Math.sin(ang) - Math.sin(b.b0)) / k - off * Math.sin(ang);
        if (!w.hair) {
          const t = 0.010, xr = rad - Math.cos(ang) * t, xy = yy + Math.sin(ang) * t, sh = 0.75 + 0.5 * ldNoise(a * 14 + 60, h * 60, 127);
          cbV(ca * xr, xy, sa * xr, sh, sh, sh, picU(2, fold(a * 2.2)), picV(2, fold(h * 9)));
        }
        if (V) {
          _ctN.set(V[i * 3], V[i * 3 + 1], V[i * 3 + 2]).transformDirection(M);
          const nr = _ctN.x * ca + _ctN.z * sa, nt = -_ctN.x * sa + _ctN.z * ca, ny = _ctN.y, dl = ang + Math.min(1.1, h / Rn), cd = Math.cos(dl), sd = Math.sin(dl), r2 = nr * cd + ny * sd, y2 = -nr * sd + ny * cd;
          _ctN.set(r2 * ca - nt * sa, y2, r2 * sa + nt * ca).transformDirection(Mi); V[i * 3] = _ctN.x; V[i * 3 + 1] = _ctN.y; V[i * 3 + 2] = _ctN.z;
        }
        _ctV.set(ca * rad, yy, sa * rad).applyMatrix4(Mi); P[i * 3] = _ctV.x; P[i * 3 + 1] = _ctV.y; P[i * 3 + 2] = _ctV.z;
        g._d[i] = 0.01;
      }
      const I = g.index.array; if (!w.hair) for (let i = 0; i < I.length; i += 3) CB.I.push(base + I[i], base + I[i + 2], base + I[i + 1]);
      // back onto what stayed of the same mesh
      const at = stub.children.find((m) => m.material === w.mesh.material && m.name === w.mesh.name && m.geometry._cutOwn && m.geometry.index);
      if (at) { const j = joinGeo(at.geometry, g), k = D.stay.indexOf(at.geometry); if (k >= 0) D.stay[k] = j; at.geometry.dispose(); at.geometry = j; }
    }
  }
  const _fl = { p: null, H: 0 };
  /* WHAT WAS TORN OUT OF IT, in pieces: each is some of his own skull, skin and
     hair outside, bone and blood within (SCRAPS), and goes the way the shot went. */
  function shatter(list, W, G, n, dir, power, K, seed, give) {
    if (!list.length) return;
    const R = ldRand(seed * 19 + 3), S = new THREE.Vector3().copy(G).addScaledVector(n, -0.05), D = [], H = [], s = W.getMaxScaleOnAxis();
    for (let k = 0; k < K; k++) { const v = new THREE.Vector3((R() - 0.5) * 2, (R() - 0.5) * 2, (R() - 0.5) * 2).addScaledVector(n, 0.75).normalize(); D.push(v); H.push({ P: [], N: [], C: [], U: [] }); }
    const col = new THREE.Color(), u0 = picU(3, 0), v0 = picV(3, 0);
    for (const w of list) {
      const g = w.g, A = g.attributes, I = g.index && g.index.array; if (!I || !A.normal) continue;
      const M = w.M.elements, nk = 1 / (Math.hypot(M[0], M[1], M[2]) || 1), n = A.position.count, p = plain(A.position), N = plain(A.normal), V = new Float32Array(n * 6); col.copy(w.mesh.material.color); if (CBZ.lookColor) CBZ.lookColor(col, 1);
      for (let i = 0; i < n; i++) {
        const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2], a = N[i * 3], b = N[i * 3 + 1], c = N[i * 3 + 2];
        V[i * 6] = M[0] * x + M[4] * y + M[8] * z + M[12]; V[i * 6 + 1] = M[1] * x + M[5] * y + M[9] * z + M[13]; V[i * 6 + 2] = M[2] * x + M[6] * y + M[10] * z + M[14];
        V[i * 6 + 3] = (M[0] * a + M[4] * b + M[8] * c) * nk; V[i * 6 + 4] = (M[1] * a + M[5] * b + M[9] * c) * nk; V[i * 6 + 5] = (M[2] * a + M[6] * b + M[10] * c) * nk;
      }
      // (how red a corner is outside, how much bone and how dark inside: once for each, half a dozen triangles meet there)
      const th = w.hair ? 0.022 : 0.013, L = new Float64Array(n * 3).fill(-1);                  // (there is no skin drawn under hair: the bone is this far below it)
      const look = function (i) {
        const q = i / 2, x = V[i] - V[i + 3] * th, y = V[i + 1] - V[i + 4] * th, z = V[i + 2] - V[i + 5] * th;
        if (L[q] < 0) { L[q] = sst(0.30, 0.62, ldNoise(V[i] * 16 + 30, (V[i + 1] + V[i + 2]) * 16 + 30, 137)); L[q + 1] = sst(0.42, 0.62, ldNoise(x * 13 + 70, (y - z) * 13 + 70, 139)); L[q + 2] = 0.8 + 0.4 * ldNoise(x * 40 + 9, (y + z) * 40 + 9, 149); }
        return q;
      };
      for (let t = 0; t < I.length; t += 3) {
        const a = I[t] * 6, b = I[t + 1] * 6, c = I[t + 2] * 6;
        _ctV.set((V[a] + V[b] + V[c]) / 3 - S.x, (V[a + 1] + V[b + 1] + V[c + 1]) / 3 - S.y, (V[a + 2] + V[b + 2] + V[c + 2]) / 3 - S.z).normalize();
        let best = 0, bd = -9; for (let k = 0; k < K; k++) { const d = D[k].dot(_ctV) + 0.16 * ldNoise(_ctV.x * 7 + 20 + k * 3, (_ctV.y + _ctV.z) * 7 + 20, 131); if (d > bd) { bd = d; best = k; } }
        const h = H[best], order = [a, b, c];
        for (let j = 0; j < 3; j++) {
          const i = order[j], bl = L[look(i)], m = 1 - bl * 0.85;
          h.P.push(V[i], V[i + 1], V[i + 2]); h.N.push(V[i + 3], V[i + 4], V[i + 5]); h.C.push(col.r * m + 0.13 * bl, col.g * m * (1 - bl * 0.8) + 0.006 * bl, col.b * m * (1 - bl * 0.8) + 0.007 * bl); h.U.push(u0, v0);
        }
        for (let j = 2; j >= 0; j--) {
          const i = order[j], x = V[i] - V[i + 3] * th, y = V[i + 1] - V[i + 4] * th, z = V[i + 2] - V[i + 5] * th, q = look(i), bo = L[q + 1], c0 = L[q + 2];
          h.P.push(x, y, z); h.N.push(-V[i + 3], -V[i + 4], -V[i + 5]); h.C.push((0.17 + 0.30 * bo) * c0, (0.010 + 0.30 * bo) * c0, (0.012 + 0.21 * bo) * c0); h.U.push(u0, v0);
        }
      }
    }
    const N3 = new THREE.Matrix3().setFromMatrix4(W), q = N3.elements;
    for (let k = 0; k < K; k++) {
      const h = H[k], c = h.P.length / 3; if (c < 9) continue;
      let x = 0, y = 0, z = 0; for (let i = 0; i < c; i++) { x += h.P[i * 3] / c; y += h.P[i * 3 + 1] / c; z += h.P[i * 3 + 2] / c; }
      for (let i = 0; i < c; i++) {
        const j = i * 3, a = h.P[j] - x, b = h.P[j + 1] - y, d = h.P[j + 2] - z, u = h.N[j] / s, v = h.N[j + 1] / s, w = h.N[j + 2] / s;
        h.P[j] = q[0] * a + q[3] * b + q[6] * d; h.P[j + 1] = q[1] * a + q[4] * b + q[7] * d; h.P[j + 2] = q[2] * a + q[5] * b + q[8] * d;
        h.N[j] = q[0] * u + q[3] * v + q[6] * w; h.N[j + 1] = q[1] * u + q[4] * v + q[7] * w; h.N[j + 2] = q[2] * u + q[5] * v + q[8] * w;
      }
      _ctV.set(x, y, z).applyMatrix4(W); _ctN.set(x - S.x, y - S.y, z - S.z).transformDirection(W);
      const v = (2.2 + 5.2 * R()) * power, out = (0.8 + 2.4 * R()) * power, up = 0.4 + 2.0 * R();
      (give || scrapAdd)(h.P, h.N, h.C, h.U, _ctV.x, _ctV.y, _ctV.z, { x: dir.x * v + _ctN.x * out, y: dir.y * v + _ctN.y * out + up, z: dir.z * v + _ctN.z * out }, 5 + 9 * R(), 0.012);
    }
  }
  // his hat, his helmet: off, and down beside him
  function knockHat(ch, dir) {
    const HW = CBZ.headwear; if (!HW || !HW.setHidden || !ch.neck) return;
    for (const g of ch.neck.children) {
      if (g.isMesh || !g.visible || (g.name || "").indexOf("headwear") !== 0) continue;
      g.updateWorldMatrix(true, true);
      const fly = copyLimb(g); if (!fly) continue;
      g.matrixWorld.decompose(fly.position, fly.quaternion, fly.scale); if (CBZ.pedInstanceReveal) CBZ.pedInstanceReveal(fly);
      scene().add(fly);
      looseAdd(fly, { a: [0, 0.52, 0, 0.13, 1], b: [0, 0.34, 0, 0.17, 1.4] }, { x: dir.x * 2.2 + (Math.random() - 0.5), y: 2.0 + Math.random(), z: dir.z * 2.2 + (Math.random() - 0.5) }, 4, { dry: true });
    }
    HW.setHidden(ch, "shot", true);
  }
  /* WHAT THIS ROUND DOES TO A HEAD -> { power } | { hole } | null (it stays
     whole). ctx.imp says what gun it was and from how far (fpsmode threads
     wkey and dist; an NPC's is on him). */
  function headHit(imp, d2, x, z) {
    const k = weaponKey(imp), d = imp && imp.dist != null ? imp.dist : imp && imp.fromX != null && x != null ? Math.hypot(imp.fromX - x, imp.fromZ - z) : 99;
    if (k.indexOf("shotgun") >= 0) return d <= 5.5 && decapShotgunOn() ? { power: Math.max(0.45, Math.min(1, 1.1 - 0.13 * d)) } : null;
    if (d2 > 40 * 40) return null;
    if (/sniper|awm|awp|barrett|m82|marksman|dmr/.test(k)) return { hole: 0.100 };
    if (/rifle|carbine|ak|lmg|m4|m16|saw|minigun|tavor|l85|qbz|scar|g36/.test(k)) return { hole: 0.068 };
    return null;
  }
  // public: a head broken by a gun (o: { dir, point, wkey, dist } or { power } / { hole })
  CBZ.goreHead = function (actor, o) {
    o = o || NO_OPTS; const p = o.point || bodyPos(actor), h = o.power != null || o.hole ? o : headHit(o, p ? dist2Cam(p.x, p.z) : 0, p ? p.x : null, p ? p.z : null);
    return h ? breakHead(actor, { dir: o.dir, point: o.point, power: h.power, hole: h.hole }) : false;
  };

  const limbRigs = CBZ.goreLimbs = [];
  // blood on a car's paint and on its glass: two programs nothing else draws
  let vdWarm = null;
  (CBZ.warmSets || (CBZ.warmSets = [])).push({
    id: "car-blood", order: 9, keep: true,
    ready: function () { return !!CBZ.scene && !!CBZ.warmStandIn; },
    make: function () { return vdWarm || (vdWarm = [CBZ.warmStandIn(vdMaterial(false), "nu"), CBZ.warmStandIn(vdMaterial(true), "nu")]); },
  });
  // the first torn limb's own shaders and picture, ready before it (core/fxwarm.js, THE DECLARED WARM SETS)
  let stumpL = null;
  (CBZ.warmSets || (CBZ.warmSets = [])).push({
    id: "stumps", order: 9, keep: true,
    ready: function () { return !!CBZ.scene && fleshSoon(); },
    make: function () {
      if (!stumpL) {
        const cap = capOn(new THREE.Group(), [], { G: new THREE.Vector3(), R: 0.1, s: 1 }, _UPY, 0.4), g = new THREE.BufferGeometry();
        g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(9), 3)); g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(9).fill(1), 3));
        stumpL = [cap, new THREE.Mesh(g, soakMat())];
      }
      return stumpL;
    },
  });

  function restoreRecord(r) {
    if (!r) return;
    let hadLeg = false;
    for (let i = 0; i < r.items.length; i++) {
      const it = r.items[i];
      if (it.part) it.part.visible = true;
      if (it.stump) rm(it.stump);
      if (it.stub) rm(it.stub);
      if (r.ch && zoneArm(it.key)) { r.ch.armGone = 0; r.ch._stumpAt = null; }
      if (it.key === "ll" || it.key === "rl" || it.key === "ll_low" || it.key === "rl_low") hadLeg = true;
      if (it.key === "head") { if (it.slot && r.ch) r.ch.skinSlots.head = it.slot; if (r.actor) r.actor._decapped = false; if (CBZ.headwear && CBZ.headwear.setHidden && r.ch) CBZ.headwear.setHidden(r.ch, "shot", false); }
    }
    if (r.actor) r.actor._cuts = null;
    r.items.length = 0;
    if (r.actor && r.actor._severedKeys) r.actor._severedKeys.length = 0;
    // a regrown leg can stand again — clear the can't-walk flag (character.js)
    if (hadLeg && r.ch) r.ch.legGone = 0;
  }

  // public: explicit sever + point-guided anatomical sever (swords, machetes, axes, blasts)
  CBZ.goreSever = function (actor, key, opts) { return severBody(actor, key, opts || {}); };
  /* WHAT A BLAST TAKES OFF A MAN. On top of it he comes apart, what was nearest
     it first; at two metres it is a foot or a forearm; further out he stays
     whole. imp: { fromX, fromZ, fromY, blastR (its reach, a grenade's is 6) }. */
  function blastParts(actor, imp, dir) {
    const ch = actorChar(actor), at = bodyPos(actor), R = Math.random; if (!ch || !at || !imp || imp.fromX == null) return 0;
    const q = Math.hypot(at.x - imp.fromX, at.z - imp.fromZ, imp.fromY != null ? Math.max(0, Math.abs(imp.fromY - at.y - 0.8) - 0.9) : 0) * 6 / Math.max(3, imp.blastR || 6);
    if (CBZ.blastMarks) { try { CBZ.blastMarks(actor, { x: imp.fromX, y: imp.fromY != null ? imp.fromY + 0.12 : at.y + 0.15, z: imp.fromZ, q: q }); } catch (e) { console.error(e); } }
    const p = Math.max(0.15, Math.min(1, 1.15 - q / 3.5)) * (0.35 + 0.65 * (CBZ.blastHeft ? CBZ.blastHeft(imp.blastR || 6) : 0.43)), fy = imp.fromY != null ? imp.fromY : at.y + 0.15, pool = SEV_LIMBS.slice();
    let n = q < 0.8 ? 2 + (R() < 0.55 ? 1 : 0) : q < 2.4 ? 1 + (R() < 0.3 ? 1 : 0) : R() < (q < 3.3 ? 0.25 : 0.04) ? 1 : 0, took = 0;
    while (n-- > 0 && pool.length) {
      let best = 0, bd = 1e9;
      for (let i = 0; i < pool.length; i++) { const P = partOf(ch, pool[i] + "_low") || partOf(ch, pool[i]); if (!P) continue; P.getWorldPosition(_mfV); const d = Math.hypot(_mfV.x - imp.fromX, _mfV.y - 0.15 - fy, _mfV.z - imp.fromZ) * (0.7 + 0.6 * R()); if (d < bd) { bd = d; best = i; } }
      const k = pool.splice(best, 1)[0], o = { dir: dir, boom: true, power: p };
      if ((R() > (q < 0.8 ? 0.6 : 0.3) && severBody(actor, k + "_low", o)) || severBody(actor, k, o)) took++;
    }
    if (q < 0.8 && R() < 0.35 && breakHead(actor, { dir: { x: dir ? dir.x : 0, y: 0.8, z: dir ? dir.z : 0 }, power: 0.55 + 0.4 * R() })) took++;
    return took;
  }
  CBZ.goreBlast = blastParts;
  CBZ.goreSeverByPoint = function (actor, point, opts) {
    opts = opts || {};
    if (!actor) return null;
    if (CBZ.childSafe && CBZ.childSafe.isChild && CBZ.childSafe.isChild(actor)) return null;
    const ch = actorChar(actor);
    if (!ch) return null;
    const z = ("" + (opts.zone || "")).toLowerCase();
    let key = null;
    if (z === "head" || z === "jaw" || z === "neck") key = "head";
    else if (point && point.x != null) {
      // Pick the nearest intact limb or sub-limb (forearm/shin/arm/leg/head) to the blade contact point
      let best = null, bd = 1e9;
      for (let i = 0; i < SEV_ALL.length; i++) {
        const k = SEV_ALL[i];
        const p = partOf(ch, k);
        if (!p || p.visible === false) continue;
        // Skip sub-limb if parent limb is already hidden
        const st = STUMPS[k];
        if (st && st.low && ch.parts && ch.parts[st.low] && ch.parts[st.low].visible === false) continue;
        p.updateWorldMatrix(true, false);
        p.getWorldPosition(_mfV);
        const yOff = k === "head" ? 0.14 : (st && st.low ? -0.16 : -0.18);
        const d = Math.hypot(_mfV.x - point.x, (_mfV.y + yOff) - point.y, _mfV.z - point.z);
        if (d < bd) { bd = d; best = k; }
      }
      key = best;
    }
    if (!key) {
      const avail = SEV_ALL.filter((k) => { const p = partOf(ch, k); return p && p.visible !== false; });
      if (avail.length) key = avail[(Math.random() * avail.length) | 0];
    }
    if (!key) return null;
    if (opts.clean == null) opts.clean = !opts.boom;
    const ok = severBody(actor, key, opts);
    return ok ? key : null;
  };
  // public: restore EVERYTHING this actor lost (player respawn / rig handback)
  CBZ.goreRestoreBody = function (actor) {
    if (!actor) return;
    actor._goreML = null;
    actor._corpsePool = null;
    for (let i = severed.length - 1; i >= 0; i--) {
      if (severed[i].actor === actor) { restoreRecord(severed[i]); severed.splice(i, 1); }
    }
  };
  /* ---- AN AMPUTATION IS PERMANENT FOR THE LIFE IT HAPPENED IN --------------
     The audit used to restore any severed record whose actor was ALIVE:

         const alive = a && (a.isPlayer ? !(CBZ.player && CBZ.player.dead) : !a.dead);
         if (!a || alive || a.culled || actorChar(a) !== r.ch) { restoreRecord(r); ... }

     So a shark tore a swimmer's leg off, the flying leg and the stump appeared,
     and within one audit tick (≤0.85 s) the leg POPPED BACK ON and the stump
     vanished while the victim was still swimming — plus ch.legGone cleared, so
     the one-legged collapse ended too. The audit's own comment says its job is
     RIG RECYCLING and player respawn. "This person survived" was never the
     question it was trying to answer; `alive` was just the cheapest proxy for
     "this rig has been handed to somebody else", and it is a wrong one.

     THE NEW RULE, and why it cannot leak a permanently one-legged pooled bot:

     (1) !a / a.culled / actorChar(a) !== r.ch — unchanged, and still the
         backbone. A rig that is gone, reaped, or now worn by a different
         character always hands its parts back.

     (2) a._parked — crowd.js's park() marks a pooled rig as off-map furniture
         (city/crowd.js:1309) BEFORE assign() can hand it to a stranger. This
         is the recycle path that (1) genuinely misses: park keeps the same
         ped object AND the same ch, and assign() then clears dead/culled/
         _parked in one go, so neither `culled` nor the char identity ever
         changes across a full recycle.

     (3) deadAtSever — a body that was a CORPSE when the part came off and is
         alive again did not survive anything; it is a respawn (death.js also
         calls CBZ.goreRestoreBody explicitly, so this is belt-and-braces) or a
         corpse rig put back into service. Restore.

     (4) a._crowd past SEV_RECYCLE2 — the one hole (2) cannot close by itself.
         park() and assign() can run in the SAME frame (crowd.js updatePromotion
         parks in loop 1 and promotes into a freed slot in loop 2), so `_parked`
         is not a latch anything can be guaranteed to observe. What IS
         guaranteed is the geometry: crowd.js parks only past PROMO_OUT2 = 48 m
         from the player, and a walking body cannot cross from inside 38 m to
         past 48 m in one frame. This audit now runs EVERY frame, so a pooled
         rig is always handed back whole while it is still 38-48 m out, long
         before any recycler can claim it — and 38 m of lens distance is where
         a limb reappearing is a couple of pixels. `_crowd` is set once, at
         construction, in crowd.js makePooled(), and it is the game-wide tag
         for "ambient body that will be reused" (hitman/vips/racing/campaign
         all gate on it). Every OTHER actor — named peds, gang members, island
         NPCs, the player — is a real person whose rig is never handed to
         someone else while alive: crowd.js CONSUMES the pool slot the moment a
         promoted body dies (`pool[s] = { ped: makePooled(), idx: -1 }`), and
         peds.js's corpse reap sets p.culled, which is clause (1).

     Cost of running every frame instead of every 0.85 s: severed.length is
     capped at SEV_CAP = 24 and each record is a handful of property reads. */
  const SEV_RECYCLE2 = 38 * 38;
  function severAudit() {
    for (let i = severed.length - 1; i >= 0; i--) {
      const r = severed[i], a = r.actor;
      // (1)+(2) the rig is gone, reaped, parked, or worn by someone else
      if (!a || a.culled || a._parked || actorChar(a) !== r.ch) { restoreRecord(r); severed.splice(i, 1); continue; }
      const alive = a.isPlayer ? !(CBZ.player && CBZ.player.dead) : !a.dead;
      if (!alive) continue;                     // a corpse keeps what was taken off it
      // (3) a corpse that is alive again was respawned or recycled
      if (r.deadAtSever) { restoreRecord(r); severed.splice(i, 1); continue; }
      // (4) a living POOLED body, far enough out that a recycler may claim it
      if (a._crowd && a.pos && dist2Cam(a.pos.x, a.pos.z) > SEV_RECYCLE2) { restoreRecord(r); severed.splice(i, 1); }
    }
  }

  CBZ.gore = function (x, y, z, opts) {
    opts = opts || {};
    if (!CBZ.scene) return;
    // distance gate: a death far from the camera (e.g. the bird's-eye mass
    // sim, or the far side of the island) skips the gibs/flash/shake entirely
    // so hundreds of off-screen kills can't flood the scene or strobe the view.
    const d2 = dist2Cam(x, z);
    if (CBZ.camera && CBZ.camera.position && d2 > 70 * 70) return;
    const far = d2 > 40 * 40;          // mid-distance → spawn fewer particles (LOD)
    const lod = far ? 0.5 : 1;

    // WHICH MEDIUM did this wound happen in? Everything from LAYER 1 down is
    // air physics, and goreMedium() says whether that is a lie. Arming
    // wetEvent here covers the WHOLE event, delayed beats included, so the
    // dismemberment vents below follow the medium for free.
    // opts.medium lets a caller that already knows (a shark's seize, a drowning)
    // state it outright rather than round-tripping through the terrain query.
    const wet = waterOn() && (opts.medium === "water" ||
      (opts.medium !== "air" && woundInWater(x, y, z)));
    wetEvent = wet;

    const amt = opts.amount != null ? opts.amount : 1;
    // the kill-context tap (one per cityKillPed call) tells us HOW they died —
    // consumed once so the explosion-stump second burst keeps stock treatment.
    let ctx = null;
    if (killCtx && !killCtx.used) { killCtx.used = true; ctx = killCtx; }
    /* EXPLICIT VICTIM (opts.actor) — the seam systems/childsafe.js already
       names. The kill-context tap only exists in the CITY: it wraps
       cityKillPed, so a city death arrives here knowing WHO died and gets a
       wound stamped on the body and real dismemberment for free, while every
       survival death arrived anonymous. That is why the island's deaths could
       only ever be drawn with generic flying boxes — there was no body to take
       anything off. A caller that knows its victim now simply says so. */
    if (!ctx && opts.actor) ctx = { ped: opts.actor, imp: opts.imp || null, cause: opts.cause || "", used: true };
    const cause = ctx ? ("" + (ctx.cause || "")).toLowerCase() : "";
    const boom = !!opts.explosion || cause === "explosion";
    const fallCause = !!opts.fall || cause === "fall" || cause === "fell";
    // killed in a car, or of leaving one: the wheel, the post and the glass did it, no round (what they open: city/carstrike.js, wounds.js glassCuts)
    const crashed = cause === "killed in the crash" || cause === "thrown from the car";
    // (thrown down, he is not over the spot his feet are: at a slant his root is a leg's length from him, and the
    // blood burst out of the road a metre beside him. It comes from under his chest.)
    const fallen = (fallCause || crashed) && ctx && ctx.ped ? actorChar(ctx.ped) : null;
    if (fallen && fallen.neck && fallen.parts && fallen.parts.ll && fallen.neck.matrixWorld) {
      const a = fallen.neck.matrixWorld.elements, b = fallen.parts.ll.matrixWorld.elements;
      if (Math.abs(a[12] - x) + Math.abs(a[14] - z) < 6) { x = a[12] * 0.65 + b[12] * 0.35; y = a[13] * 0.65 + b[13] * 0.35; z = a[14] * 0.65 + b[14] * 0.35; }
    }
    const head = !boom && !fallCause && (!!opts.head || cause === "headshot" || (amt >= 1.3 && !opts.melee));
    const big = head || boom;
    // melee kills read by their weapon: blunt knocks teeth loose then bleeds
    // out slow; a blade opens an artery. Run-overs drag a smear down the road.
    const blade = opts.melee === "blade" || cause === "stabbed" || cause === "executed";
    // "beaten to death" (systems/vitals.js: a long beating of a man already out) is a
    // blunt kill too; the exact-match test used to hand it a bullet hole
    const blunt = opts.melee === "blunt" || cause === "beaten" || cause.indexOf("beaten to") === 0 || cause === "finished off";
    // a man who BLED OUT already carries the holes that did it (and a punch
    // left none): the death itself opens no new one
    const bledOut = cause === "bled out";
    const ranOver = !!opts.smear || cause === "run over";
    // BITTEN: a predator kill is neither a blade nor a blunt hit — it is two
    // opposing rows of torn punctures, which systems/wounds.js models properly
    // (CBZ.bodyBite). The kill tap already knows the cause, so routing it here
    // gets every mauling in the game the right wound with ZERO changes at any
    // kill site — the same trick blade/blunt have always used. Deliberately
    // does NOT fire the arterial-arc / bleed-out beats: those are the knife
    // and the beating, and a maul reads wrong with either.
    // NOTE the word boundaries: "beaten"/"beaten to death" are LIVE blunt-kill
    // causes in this game and they contain the substring "eaten". A naive
    // /eaten/ would have quietly turned every beating into a bite wound.
    const bitten = opts.melee === "bite" ||
      /maul|bitten|\bbit\b|savag|devour|\beaten\b|shark|jaws/.test(cause);

    // the corpse CARRIES its killing hit (systems/wounds.js): the kill tap
    // already knows WHO died and HOW, so kills arriving from ANY pipeline
    // (player, ped-vs-ped, cops) stamp an entry wound + clothing soak with
    // zero changes at the kill sites. Guarded + self-gating (distance/caps).
    if (ctx && ctx.ped && CBZ.bodyWound && !bledOut && !boom && !fallCause && !crashed && !ranOver) {      // (none of them leaves a bullet hole)
      // ANCHOR AT THE REAL IMPACT POINT: the kill impulse carries the actual ray
      // hit point (fpsmode threads imp.point) and caliber, so seat the wound THERE
      // on the struck body part — not at the generic gore centre (ped.pos + 1.0)
      // the kill site handed us. Falls back to the gore centre / amount for kills
      // that carry no ray (NPC-vs-NPC rolls, melee, disasters).
      const wp = (ctx.imp && ctx.imp.point && ctx.imp.point.x != null) ? ctx.imp.point : { x, y, z };
      const wcal = (ctx.imp && ctx.imp.cal != null) ? ctx.imp.cal : amt;
      // opts.jaw (bite radius in metres) rides through so a great white leaves
      // a great white's jaw print, not the 0.22 default a dog would leave.
      // opts.dir rides through for the same reason opts.jaw does: wounds.js
      // needs the through-line to place an EXIT mark on the far face. It is
      // read seven lines below to fan the spray, so it was already here — it
      // simply was not handed to the thing that stamps the body.
      CBZ.bodyWound(ctx.ped, wp, {
        head, cal: wcal, jaw: opts.jaw, dir: opts.dir,
        // the fire path's own through-or-not (V.roundExits), so the corpse's
        // exit hole and the exit spray are the same answer
        exit: opts.exit,
        melee: blunt ? "blunt" : (blade ? "blade" : (bitten ? "bite" : null)),
        // the biter, so the death wound is printed by ITS teeth
        by: bitten ? (opts.by || (ctx.imp && ctx.imp.by) || undefined) : undefined,
        byActor: bitten ? (biterActor(opts) || biterActor(ctx.imp)) : undefined,
      });
    }

    let dx = 0, dz = 0, hasDir = false;
    if (opts.dir) { dx = opts.dir.x || 0; dz = opts.dir.z || 0; hasDir = (dx || dz); }
    const dm = Math.hypot(dx, dz) || 1; dx /= dm; dz /= dm;
    // perpendicular axis (for fanning the spray to either side of the shot line)
    const px = -dz, pz = dx;
    const skin = opts.skin != null ? opts.skin : 0xc98a5e;
    const cloth = opts.cloth != null ? opts.cloth : 0xd24a32;
    /* opts.lens === false — THE CALLER ALREADY JOLTED THE CAMERA for this
       exact event, so this death must not jolt it a second time. One event,
       one shake. Nothing else here changes; the blood, the pools and the
       dismemberment are untouched. The case that forced it: a mounted shark
       bite fires its own lens tap in city/wildlife_tame.js and THEN routes the
       kill through surv.hurt → trauma.js → here, so every mouthful shook the
       camera twice — and in Shark Sim a mouthful lands every two seconds. */
    const lens = opts.lens !== false;

    // --- REAL DISMEMBERMENT (severity follows WHAT actually hit them) --------
    //   muzzle-close shotgun headshot → the head can sever; every other round
    //   keeps the body intact; explosion → 1-3 limbs torn off BY PROXIMITY;
    //   muzzle-close shotgun body hit → rarely an arm at the shoulder. Falls/blunt/
    //   blade keep the body whole.
    let popHead = false;
    if (ctx && ctx.ped) {
      const sevDir = hasDir ? { x: dx, z: dz } : null;
      /* opts.limbs — HOW MANY LIMBS THIS DEATH ACTUALLY TEARS OFF, stated by
         the caller instead of inferred from a weapon. The city infers it from
         the kill (a blast's proximity, a muzzle-close shotgun) because it has
         a weapon to infer from; a tornado does not. systems/trauma.js's cause
         table prices it per cause, and this is what replaced the island's
         generic flying boxes: a tornado takes an ARM off — the real mesh,
         cloned from the real rig with the real clothing on it, tumbling and
         leaving a stump — rather than throwing anonymous red cubes. */
      if (opts.limbs != null) {
        // AN EXPLICIT COUNT IS AUTHORITATIVE and skips the inference below.
        // The tornado asks for `explosion` styling (omnidirectional spray, no
        // shot line) AND states its own limb count — without this precedence
        // the blast branch fired as well and severed a third limb off the back
        // of the proximity roll, so "2" quietly meant "2 or 3 or 4".
        const want = Math.min(4, Math.round(opts.limbs));
        const pool = SEV_LIMBS.slice();
        // A BITE TAKES THE LIMB IT CLOSED ON, and the biter keeps it (THE
        // MOUTHFUL). Every other cause still draws from the pool at random.
        const biter = bitten ? (biterActor(opts) || biterActor(ctx.imp)) : null;
        const bp = bitten && ctx.imp && ctx.imp.point && ctx.imp.point.x != null ? ctx.imp.point : null;
        for (let i = 0; i < want && pool.length; i++) {
          let k = bp ? nearestLimb(actorChar(ctx.ped), bp, pool) : null;
          if (!k) k = pool[(Math.random() * pool.length) | 0];
          pool.splice(pool.indexOf(k), 1);
          severBody(ctx.ped, k, { dir: sevDir, boom: !!boom, by: biter });
        }
      } else
      // NOTE: the local `head` flag also trips on amount>=1.3 (a heat heuristic
      // for the mist/spray) — severing the actual head trusts only the explicit
      // signals, or an RPG would decapitate every victim it ALSO de-limbs.
      if (boom || cause === "explosion") {
        if (CBZ.blastScorch && ctx.imp && ctx.imp.fromX != null) {
          try { CBZ.blastScorch(ctx.imp.fromX, (ctx.ped && ctx.ped.pos ? ctx.ped.pos.y : 0), ctx.imp.fromZ, 2.8); } catch (e) {}
        }
        blastParts(ctx.ped, ctx.imp, sevDir);
      } else if (opts.head || cause === "headshot") {
        const hit = headHit(ctx.imp, d2, x, z);
        if (hit) popHead = breakHead(ctx.ped, { dir: opts.dir || sevDir, point: ctx.imp && ctx.imp.point, power: hit.power, hole: hit.hole }) && !!hit.power;
      } else if (ctx.imp && ctx.imp.wkey === "shotgun" && (ctx.imp.dist == null ? 99 : ctx.imp.dist) <= 4.5 && Math.random() < 0.10) {
        severBody(ctx.ped, Math.random() < 0.5 ? "la" : "ra", { dir: sevDir });
      }
    }

    // --- WATER MEDIUM: everything below here is AIR physics ------------------
    // Layers 1-5 and every cause beat are ballistic or ground-frame effects:
    // droplets that arc down onto floorAt, pools stamped on the ground, a wall
    // decal found by a collider ray, a tire smear along a road. Underwater not
    // one of them is right — the spray would sink to the seabed and stamp
    // pools nobody will ever see, and the wall scan would paint blood on the
    // hull of a passing boat. So a wet kill emits the bloom + the surface
    // slick + a chum trail and returns. Dismemberment above already ran: a limb
    // torn off underwater is still torn off. The flash/shake/slow-mo/sfx tail
    // is kept, with the lens jolt cut back — see below.
    if (wet) {
      _wdir.x = hasDir ? dx : 0; _wdir.y = 0; _wdir.z = hasDir ? dz : 0;
      // the burst at the wound, then a second bloom up the body for volume
      // ONE bloom. There used to be a second one "up the body for volume" —
      // two stacked clouds on one wound is the red wall, not volume.
      CBZ.goreBloom(x, y + 0.35, z, { amount: 1.0 * amt + (big ? 0.5 : 0), dir: hasDir ? _wdir : null, arterial: true });
      CBZ.goreSlick(x, z, 0.5 + amt * 0.5 + (big ? 0.3 : 0));
      // THE KILL KEEPS BLEEDING for a beat afterwards. This is the seam a
      // hunting animal reads (CBZ.goreChumList) — it is what makes a body in
      // the water actually pull something toward it instead of being decor.
      CBZ.goreChum(x, y + 0.6, z, Math.min(1, 0.5 + amt * 0.3), 7 + amt * 2);
      if (CBZ.shake && lens) CBZ.shake(0.26 * amt + (opts.player ? 0.4 : 0) + (boom ? 0.2 : 0));
      if (opts.slowmo && CBZ.doSlowmo) CBZ.doSlowmo(opts.slowmo);
      if (opts.sfx && CBZ.sfx) CBZ.sfx(typeof opts.sfx === "string" ? opts.sfx : "hit");
      wetEvent = false;
      return;
    }

    noteLandBlood(x, z);
    // --- LAYERS 1+2: THE BLOOD IN THE AIR (see THE AIRBORNE BLOOD) --------
    // `y` arrives chest-high: the chest is ~+0.35 above it, the head ~+1.1.
    // Only what the killing event itself throws: a round its entry spatter
    // and exit spray + mist down its line, a blast a ring of drops and a dark
    // puff, a fall or an unknown cause a short burst. A BLOW (a fist, a boot,
    // a blade) threw what it threw when it landed (CBZ.goreBlow: blood on his
    // skin flung off, blood off the fist or the blade), and a man who bled
    // out throws nothing at all as he dies. A player's round has usually just
    // sprayed this body through CBZ.gore.spray: that WAS this round's spray,
    // so the kill throws no second one. One round, one spray.
    const victim = ctx && ctx.ped ? ctx.ped : null;
    {
      const al = airLod(x, z) * (far ? 0.6 : 1);
      if (boom) blastBlood(x, y + 0.35, z, amt, al, dx, dz);
      else if (blade) {
        // a blade kill nobody's blow already threw for: the drops off the
        // blade as it comes out of him
        if (!blowJustHit(victim)) {
          castOff(x + dx * 0.15, y + 0.35, z + dz * 0.15, -dx, 0.4, -dz, 1.8, 0.4 + 0.3 * Math.min(1.5, amt), al);
          bladeKillActor = victim; bladeKillT = plumeClock;     // the landing that follows is this same blade
        }
      }
      else if (fallCause) { const V = opts.vel || opts.dir; fallBlood(x, y, z, opts.speed || (ctx && ctx.imp && ctx.imp.speed) || 14, V ? V.x : 0, V ? V.z : 0, victim, al); }
      else if (ranOver && hasDir) carBlood(x, y, z, dx, dz, (ctx && ctx.imp && ctx.imp.car && Math.abs(ctx.imp.car.v || 0)) || ((ctx && ctx.imp && ctx.imp.fling) || 4) * 1.6, al);
      else if (blunt || bledOut || bitten || crashed) { /* the blows and the wounds already did it */ }
      else if (!hasDir) omniBlood(x, y + 0.35, z, amt, al);
      else {
        const hy = head ? 1.1 : 0.35;
        // opts.exit: the fire path's own answer (verbs_strike V.roundExits);
        // absent = the old assumption that a killing round went through
        const through = opts.exit != null ? !!opts.exit : true;
        if (!sprayedHere(x, z)) {
          // where the round met him and the way it was going, up or down, when the kill knows
          const ip = ctx && ctx.imp && ctx.imp.point && ctx.imp.point.x != null ? ctx.imp.point : null, ol = opts.dir ? Math.hypot(opts.dir.x || 0, opts.dir.y || 0, opts.dir.z || 0) : 0;
          const sy = ol > 0 ? Math.max(-0.9, Math.min(0.9, (opts.dir.y || 0) / ol)) : 0, sh = Math.sqrt(1 - sy * sy);
          if (ip && Math.abs(ip.x - x) + Math.abs(ip.z - z) < 1.5) shotBlood(ip.x, ip.y, ip.z, dx * sh, sy, dz * sh, amt, through, head, al, popHead);
          else shotBlood(x - dx * 0.12, y + hy, z - dz * 0.12, dx * sh, sy, dz * sh, amt, through, head, al, popHead);
        }
      }
    }
    // --- LAYER 3: chunky GIBS — limbs/torso, heavier, tumble then settle ------
    // THE DEBRIS LAW: a normal gunshot DROPS the person (ragdoll.js leaves an
    // intact body) — it does not blow them into clothing cubes. So reserve the
    // multi-gib spray for EXPLOSIONS. Actual close-shotgun severing launches the
    // cloned body part above; an ordinary kill gets ZERO generic flying boxes.
    // Jail/survival keep the original chunky spray on every kill, UNLESS the
    // caller prices it: `opts.gib` (0 = none, 1 = stock, >1 = more) is how
    // systems/trauma.js says that a BEATING throws no body chunks while a
    // tornado throws more than a blast does. Absent → stock, byte for byte.
    let ng = Math.round((big ? 7 : 5) * amt * lod * (opts.gib == null ? 1 : Math.max(0, opts.gib)));
    // THE PRISON GETS THE SAME ANSWER (owner, on the escape shootout: "remove
    // the cubes of blood"). debrisLaw() is cityMode() || GORE_REALISM_V2, so the
    // rule the city and then the island each arrived at separately is now one
    // rule for every mode; the survMode() line below still stands for a build
    // that turns the realism flag off.
    // No generic faceted geometric red chunks on explosions either: real clothed
    // limb dismemberment (severBody above) + realistic airborne blood drops/mist
    // (blastBlood) handle RPG/tank/blast deaths without throwing red polyhedra.
    if (debrisLaw()) ng = 0;
    /* THE DISASTER ISLAND GETS THE CITY'S ANSWER (owner: "I hate the blood
       blocks"). The city deleted these for exactly this complaint a wave ago —
       "a shootout buried the floor in permanent clothing-colored boxes, not
       realistic" — and survival kept them, so a handful of deaths on a green
       hillside left a scatter of red LEGO on it. Recolouring them wound-dark
       last round made them read as MEAT bricks, which is not better.
       A generic cube was only ever a stand-in for a body part, and this file
       has had the real thing all along: severBody clones the ACTUAL limb mesh
       off the ACTUAL rig ("Never a generic red cube", its own comment). So the
       island stops throwing boxes and starts taking arms off — see opts.limbs
       above. (Jail/escape used to be exempt here; the owner filmed the prison
       yard with the same complaint, so debrisLaw() above now covers it too and
       this line only stands for a build running GORE_REALISM_V2=0.) */
    else if (survMode()) ng = 0;
    // A TORN-OFF PIECE IS NOT CLEAN LAUNDRY (owner-filmed on the island: the
    // hillside after a disaster read as pastel confetti, not as gore). Four of
    // the seven palette entries were the victim's RAW skin and shirt colours —
    // cream, pale blue, pale pink — so on a white mountain the chunks looked
    // like litter. Every piece now comes off the body already soaked: the skin
    // and cloth entries are dragged most of the way to wound-dark, so the
    // silhouette still says "that was their jacket" while the colour says meat.
    // Quantised before caching so a hundred distinct outfits cannot mint a
    // hundred distinct shared materials.
    const cols = meatOn()
      ? [BLOOD_D, bloodied(cloth, 0.62), BLOOD, bloodied(skin, 0.78), 0xb8443a, BLOOD_D, bloodied(cloth, 0.82)]
      : [skin, cloth, BLOOD, cloth, skin, 0xb8443a, BLOOD_D];
    for (let i = 0; i < ng; i++) {
      const side = (Math.random() - 0.5) * 2, a = Math.random() * 6.28, sp = 3 + Math.random() * 5;
      const omni = boom || !hasDir;
      spawnBit(x, y + 0.5 + Math.random(), z,
        omni ? Math.cos(a) * sp : dx * (5 + Math.random() * 3) + px * side * 3,
        4.5 + Math.random() * 5.5 + (boom ? 3 : 0),
        omni ? Math.sin(a) * sp : dz * (5 + Math.random() * 3) + pz * side * 3,
        0.2 + Math.random() * 0.3, cols[i % cols.length], "gib");
    }

    // --- LAYER 4: THE HOLE HE DRAINS FROM (no pool is stamped) -------------
    // The floor under a kill is what landed there: the spray's drops (each
    // marks where it lands, joining wet blood already there) and the wound
    // he drains from, which drips while he goes down and pools under itself
    // once he is down (killWound / A WOUND BLEEDS). A man shot dead on his
    // feet has no pool until he is on the floor.
    if (victim && (!victim.isPlayer || victim.dead)) {
      const wp = (ctx.imp && ctx.imp.point && ctx.imp.point.x != null) ? ctx.imp.point : null;
      const how = boom ? "blast" : blade ? "blade" : blunt ? "blunt" : bitten ? "bite" : head ? "head" : (!hasDir ? "fall" : "shot");
      // at the hole the body now carries (the same point bodyWound marked above)
      // (a beating bleeds from the face: with no contact point, the head)
      if (fallen && fallen.head && !wp) { fallen.head.getWorldPosition(_bd); killWound(victim, _bd.x, _bd.y, _bd.z, "fall"); }      // (off a height it is his head that bleeds)
      else if (!bledOut) killWound(victim, wp ? wp.x : x, wp ? wp.y : y + (head || blunt ? 0.5 : 0), wp ? wp.z : z, how);
    } else if (!victim && !bledOut) {
      // positional: the body lying nearest this point, if there is one
      const b = bodyNear(x, y, z, 0.7, true);
      if (b) killWound(b, x, y + (head ? 0.5 : 0), z, boom ? "blast" : blade ? "blade" : blunt ? "blunt" : head ? "head" : "shot");
    }

    // (THE WALL BEHIND HIM wears what the exit spray of LAYERS 1+2 throws at
    // it, drop by drop, where each drop lands: see WHERE A DROP STOPS. Past
    // 40 m no wall mark is laid, layMark.)

    // --- CAUSE BEATS: the kill's signature (skipped at distance — pure LOD) ---
    if (!far) {
      if (blunt) bluntBurst(x, y, z, dx, dz, hasDir);
    }
    // run-over smear: the streak starts under the body and is dragged down-range
    // along the car's travel line. Length scales with the impact fling (≈speed).
    // and the car that did it wears him: bumper, bonnet, screen
    if (ranOver && !far) {
      const rc = (ctx && ctx.imp && ctx.imp.car) || nearestCar(x, z, 5);
      // a strike paints its own contacts as they happen (CBZ.goreCarStrike)
      if (rc && !(ctx && ctx.imp && ctx.imp.strike)) runOverBlood(rc, x, y, z, amt);
    }
    // (a struck body is thrown clear and draws its own marks where it lands)
    if (ranOver && hasDir && !(ctx && ctx.imp && ctx.imp.strike)) {
      let sl = opts.smearLen || 0;
      if (!sl && ctx && ctx.imp && ctx.imp.fling) sl = 2.2 + Math.min(6.5, ctx.imp.fling * 0.55);
      if (!sl) sl = 4;
      spawnStreak(x - dx * 0.8, z - dz * 0.8, dx, dz, sl);
    }

    if (CBZ.shake && lens) CBZ.shake(0.26 * amt + (opts.player ? 0.4 : 0) + (boom ? 0.2 : 0));
    if (opts.slowmo && CBZ.doSlowmo) CBZ.doSlowmo(opts.slowmo);
    if (opts.sfx && CBZ.sfx) CBZ.sfx(typeof opts.sfx === "string" ? opts.sfx : "hit");
    wetEvent = false;
  };

  // LOCALIZED FLESH IMPACT — intentionally not a death event. It emits a small
  // directional wet spray/mist with no pool, gibs, flash, slow-mo or kill-context
  // consumption. fpsmode uses this once per connecting pellet; the actual death
  // pipeline calls CBZ.gore exactly once if that hit puts the actor down.
  CBZ.gore.spray = function (point, amount, dir, opts) {
    if (!point || !CBZ.scene) return;
    const d2 = dist2Cam(point.x, point.z);
    if (CBZ.camera && CBZ.camera.position && d2 > 65 * 65) return;
    const amt = Math.max(0.25, Math.min(1.4, amount == null ? 0.7 : amount));
    // WATER: a pellet hitting flesh under the sea doesn't spray, it BLOOMS —
    // one small two-layer plume instead of drops that would rain on the seabed.
    if (waterOn() && CBZ.goreMedium(point.x, point.y, point.z) === "water") {
      CBZ.goreBloom(point.x, point.y, point.z, { amount: 0.45 + amt * 0.55, dir: dir || null });
      return;
    }
    let dx = dir ? (+dir.x || 0) : 0, dy = dir ? (+dir.y || 0) : 0, dz = dir ? (+dir.z || 0) : 0;
    const dl = Math.hypot(dx, dy, dz);
    const al = airLod(point.x, point.z);
    noteSpray(point.x, point.z);
    if (dl < 0.001) { omniBlood(point.x, point.y, point.z, amt * 0.6, al); return; }
    dx /= dl; dy /= dl; dz /= dl;
    // WHAT GOES THROUGH. A full-bore round (0.58 x calibre for a body, 0.95
    // for a head) exits and throws the big spray out of the far side; a
    // buckshot pellet (0.28-0.34) or a spent round stays in, so it is the
    // entry spatter alone. When the fire path knows (opts.exit, decided by
    // verbs_strike's V.roundExits) its answer wins over the amount guess.
    const through = opts && opts.exit != null ? !!opts.exit : amt >= 0.45;
    shotBlood(point.x, point.y, point.z, dx, dy, dz, amt, through, amt >= 0.9, al, false);
  };

  /* ============================================================
     CBZ.goreImpact(x, y, z, opts) — A BODY HURT AT A POINT. NOT A DEATH.

     Everything above this line is a KILL event. This is a body that is HURT
     at (x,y,z): a fall, a slam into a wall, a bite, a claw, a round in a mode
     that keeps no shot line. What blood there is follows the same rules as
     a fist fight's:
       • what was already wet on him there is flung along opts.dir (the way
         he was driven, out of the flesh): flingAt. Driven INTO a surface
         (opts.wall), it is thrown at that surface and marks it.
       • a cut (opts.blade): what the blade, claw or tooth carries off as it
         leaves (castOff). The wound the cut opened is its owner's to open
         (vitals.js for the prison's blades) or opened here when nothing
         keeps one.
       • the skin OPENED here (opts.pool — the callers' own "only an open
         wound stains the ground"): torn tissue lets go of the blood in it as
         the tear happens (tornBlood), and the body now has a WOUND there
         that bleeds at a rate from the amount, on the body found at the
         point (opts.actor, else the nearest body), or at the point itself
         when there is none. It is that wound's blood, landing, that makes
         any pool: nothing is stamped.
       • a bruise (none of the above) leaves nothing.
     No gibs, no dismemberment, no kill-context consumption, no slow-mo.
     Water-aware: a wound taken under the sea blooms.

     opts: { dir:{x,y,z} (away from the surface), amount:0.2..2, mist:bool,
             pool:bool, wall:bool, blade:bool, actor, player:bool,
             sfx:bool|string }
  ============================================================ */
  CBZ.goreImpact = function (x, y, z, opts) {
    if (!CBZ.scene) return;
    opts = opts || {};
    const d2 = dist2Cam(x, z);
    if (CBZ.camera && CBZ.camera.position && d2 > 70 * 70) return;
    const lod = d2 > 40 * 40 ? 0.5 : 1;
    const amt = Math.max(0.2, Math.min(2, opts.amount == null ? 0.7 : opts.amount));
    let dx = opts.dir ? (+opts.dir.x || 0) : 0;
    let dy = opts.dir ? (+opts.dir.y || 0) : 0;
    let dz = opts.dir ? (+opts.dir.z || 0) : 0;
    const dl = Math.hypot(dx, dy, dz);
    const hasDir = dl > 0.001;
    if (hasDir) { dx /= dl; dy /= dl; dz /= dl; }

    // WATER: a body slammed into a reef or beaten in the surf blooms. Same
    // branch gore() takes, for the same reason — droplets are air physics.
    if (waterOn() && woundInWater(x, y, z)) {
      _wdir.x = dx; _wdir.y = dy; _wdir.z = dz;
      CBZ.goreBloom(x, y, z, { amount: 0.5 + amt, dir: hasDir ? _wdir : null });
      if (opts.pool) CBZ.goreSlick(x, z, 0.4 + amt * 0.6);
      if (opts.sfx && CBZ.sfx) CBZ.sfx(typeof opts.sfx === "string" ? opts.sfx : "hit");
      return;
    }
    const al = airLod(x, z) * lod;
    noteLandBlood(x, z);
    const body = opts.actor || bodyNear(x, y, z, 0.9, false) || bodyNear(x, y, z, 0.9, true);
    // what was wet on him there, flung (into the wall he met, when he met one)
    const F = Math.min(2, 0.3 + amt * 0.7);
    if (hasDir) {
      if (opts.wall) flingAt(body, x, y, z, -dx, -dy, -dz, F, al);
      else flingAt(body, x, y, z, dx, dy + 0.2, dz, F, al);
    }
    // (a bite's own throw at this spot this instant, goreBite, is this one)
    if (!biteSprayedHere(x, z)) {
      if (opts.blade) castOff(x, y, z, hasDir ? dx : 0, 0.35, hasDir ? dz : 0, 1.6 + amt, 0.3 + 0.4 * amt, al);
      else if (opts.pool) tornBlood(x, y, z, dx, dy, dz, hasDir, amt, al, !!opts.mist);
    }
    // THE WOUND it opened (unless something that keeps wounds opened one here
    // this instant: a vitals stab already bleeds)
    if (opts.pool || (opts.blade && !(body && bleedsAlready(body)))) {
      const lps = (opts.blade ? 0.004 : 0.002) + 0.006 * Math.max(0, amt - 0.3);
      if (body && !body.isPlayer) woundOn(body, x, y, z, { lps, tau: opts.blade ? 40 : 35 });
      else if (!body) openWound(null, { x, y, z, lps: lps * 0.5, tau: 8, site: "fixed", exposed: true });
    }
    // (the player's own hit is a flinch, systems/eyes.js: never a red rim)
    if (opts.sfx && CBZ.sfx) CBZ.sfx(typeof opts.sfx === "string" ? opts.sfx : "hit");
  };

  // one always-updater drives wounds + gibs + drops + pools + wall marks
  CBZ.onAlways(8, function (dt) {
    if (dt <= 0) return;
    wetEvent = false;                    // bound any leaked wet event to one frame
    // the terrain-gradient memo is a ONE-FRAME cache: a sinkhole opening or a
    // crater collapsing rewrites floorAt under us, and a decal stamped next
    // frame must fit the ground that is there NOW.
    if (slopeMemo.size) slopeMemo.clear();
    _msX = 1e9;                          // and the aerosol-over-sea cell memo (see mistOverSea)
    if (!killTapped) installKillTap();   // peds.js loads after us — tap once it exists
    // the land-decal layer lives in the scene from the first frame, so its one
    // program compiles at load and not in the frame of the first kill
    if (CBZ.scene && (!ldMesh || ldMesh.parent !== CBZ.scene)) landLayer();
    // ...and the air layer's, for the same reason
    if (CBZ.scene && !airMesh) airReady();
    // ...and the water film's, while a sea is drawn
    filmWarm(dt);
    // ...and the cloud's swirls, a couple of dozen rows a frame
    if (cloudWarm && !cloudTex && !cloudRows(24)) cloudTexture();
    // ...and the code that opens a head
    practise(dt);
    // NOTHING PAINTS THE VIEW RED (owner: "the screen turning red ... is
    // dumb"): a kill beside you is the blood on the floor and on the walls.

    // every wound bleeds (drips, beats, pours), the water's bleed sources,
    // then every live plume puff
    plumeClock += dt;
    updateWounds(dt);
    updateChum(dt);
    updatePuffs(dt);
    // the air: every drop and puff flies, lands, stains
    if (CBZ.scene && airMesh && airMesh.parent !== CBZ.scene) airReady();
    updateAir(dt);

    // the dismemberment audit: recycled/respawned rigs get their parts back
    // THE DISMEMBERMENT AUDIT RUNS EVERY FRAME. It used to ride the 0.85 s
    // corpse-stain throttle, which was fine while its rule was "alive → restore"
    // but is not fine now that the rule is a distance one: see clause (4) in
    // severAudit — the guarantee that no pooled rig reaches crowd.js's park/
    // assign swap still missing a leg depends on this test being made on the
    // frame the body crosses SEV_RECYCLE2. At SEV_CAP = 24 records it is free.
    if (severed.length) severAudit();
    if ((goneT += dt) > 1) { goneT = 0; glLetGo(); }
    if (mouthfuls.length) updateMouthfuls(dt);
    if (PARTS.length) updateParts(dt);
    if (SCRAPS.length) updateScraps(dt);

    // The debris law drives the realistic fade/settle/cull path; with it off,
    // jail/survival fall back to the original gib physics (read once per frame).
    const gibCity = debrisLaw();
    // read the shared snow coverage ONCE for the whole sweep (see the burial
    // block) — it is a getter over one integrator, but this loop runs over
    // every live bit and every live decal.
    const snowCoverNow = snowCover();
    for (let i = bits.length - 1; i >= 0; i--) {
      const b = bits[i], m = b.m;
      // AND SNOW COVERS WHAT IS LYING ON IT. A landed chunk is a small solid
      // on the ground, so the same fall of snow that takes the pools takes it
      // — otherwise a whiteout ends with a pristine field and a scatter of red
      // boxes still sitting on top. Each piece carries its own jittered depth,
      // so they go under one at a time rather than blinking out together.
      if (b.landed && b.kind === "gib" && snowCoverNow > 0 && buriedBy(b, snowCoverNow) >= 1) {
        rm(m); bits.splice(i, 1); continue;
      }
      // CITY only: a LANDED gib has come to rest ON the ground — it stops
      // simulating (no jitter) and counts down, FADING/SINKING out near
      // end-of-life so the battlefield clears. Jail/survival never set this
      // early-rest state (b.landed stays in the original physics path below),
      // so they fall through to the byte-identical settle/expire logic.
      if (gibCity && b.landed) {
        b.life -= dt;
        // CITY debris: over the last ~1.6s of life the gib SHRINKS toward zero
        // and SINKS into the road, so it dissolves out of the world instead of
        // popping. Cheap: one scale + y nudge.
        if (b.fade && b.life < 1.6) {
          const k = Math.max(0, b.life / 1.6);   // 1 → 0
          const s = b.baseScale * k;
          m.scale.set(s, s * 0.5, s);            // collapses flat as it goes
          m.position.y -= b.rad * (1 - k) * dt * 1.4;  // settle into the ground
        }
        if (b.life <= 0) { rm(m); bits.splice(i, 1); }
        continue;
      }
      // a gib in the water SINKS — full 24 u/s^2 with no drag reads as a rock,
      // not as a piece of a body. One boolean set at spawn, so the land path
      // never pays for the test and stays byte-identical.
      /* A GIB CROSSES THE SURFACE TOO (2026-09-08, the owner's "the bitten-off
         fin floats in mid-air above water" — the same fix as the severed lobes
         in systems/wounds.js). `wet` was decided ONCE at spawn from the joint's
         medium and then the wrong physics ran for the rest of the flight: a leg
         torn off a swimmer at the surface flew UP out of the water at 3-5 m/s
         and hung there under water gravity and water drag, and a limb taken by
         a head that was out of the water fell through the swell as a dry gib.
         One guarded submRaw on a ~0.1 s stagger keeps the flag honest both
         ways; going in is a splash sized to the piece and the water taking most
         of the speed. Bounded: gibs are capped, and submRaw short-circuits to
         DRY with no water system, so land maps pay one call per gib per tenth. */
      if (b.kind === "gib" && waterOn()) {
        b.seaT = (b.seaT || 0) - dt;
        if (b.seaT <= 0) {
          b.seaT = 0.08 + Math.random() * 0.06;
          const sub = submRaw(m.position.x, m.position.y, m.position.z);
          const under = sub !== DRY && sub >= 0;
          if (under && !b.wet) {
            if (CBZ.waterSplashAt) {
              try { CBZ.waterSplashAt(m.position.x, m.position.y + sub, m.position.z, b.limb ? 1.4 : 0.6); } catch (e) {}
            }
            b.vx *= 0.45; b.vy *= 0.35; b.vz *= 0.45;
          }
          b.wet = under;
        }
      }
      if (b.wet) {
        b.vy -= GRAV * 0.22 * dt;
        const wd = Math.pow(0.25, dt);
        b.vx *= wd; b.vy *= wd; b.vz *= wd;
        b.sx *= wd; b.sy *= wd; b.sz *= wd;   // the tumble drags out too
      } else b.vy -= GRAV * dt;
      m.position.x += b.vx * dt; m.position.y += b.vy * dt; m.position.z += b.vz * dt;
      m.rotation.x += b.sx * dt; m.rotation.y += b.sy * dt; m.rotation.z += b.sz * dt;
      // A TORN-OFF PIECE BLEEDS AS IT FLIES: a severed limb sheds a drop every
      // ~55 ms for its first second in the air (a blast chunk, every ~0.1 s
      // for 0.6 s), carried with the piece's own speed, so
      // a severed arm draws a line of blood through the air and a spatter
      // trail where it went. Dry pieces (teeth, bone: `bled` at spawn) don't.
      if (!b.bled && !b.landed && !b.wet) {
        b.trl = (b.trl || 0) + dt;
        if (b.trl < (b.limb ? 1.0 : 0.6)) {
          b.trlT = (b.trlT || 0) - dt;
          if (b.trlT <= 0) {
            b.trlT = b.limb ? 0.04 + Math.random() * 0.03 : 0.07 + Math.random() * 0.05;
            airMarkP = 0.5; airCause = "piece";
            airDrop(m.position.x, m.position.y, m.position.z,
              b.vx * 0.85 + (Math.random() - 0.5) * 0.6, b.vy * 0.85 + (Math.random() - 0.5) * 0.6, b.vz * 0.85 + (Math.random() - 0.5) * 0.6,
              rMM(0.8, b.limb ? 2.8 : 2), 0, 0, 0);
            airMarkP = 1; airCause = "spray";
          }
        }
      }
      // the DRAWN ground (see decalFloorAt) — a gib resting on floorAt=0 was
      // buried to its eyeballs in the 8 cm sidewalk slab, same bug as the pools
      const fl = decalFloorAt(m.position.x, m.position.z, m.position.y + 0.3, true);
      // rr = the bit's half-height. CITY adds a hair so the piece clears the
      // road paint; jail/survival keep the original bare radius.
      const rr = gibCity ? (b.rad || 0.06) + 0.012 : (b.rad || 0.06);
      if (m.position.y <= fl + rr && b.vy < 0) {
        if (gibCity) {
          // CITY SETTLE: clamp to ground, kill vertical, bleed off horizontal +
          // spin. A slow piece comes to REST this frame; a still-fast one keeps a
          // little tumble/roll before stopping.
          m.position.y = fl + rr; b.vy = 0; b.vx *= 0.22; b.vz *= 0.22; b.sx *= 0.12; b.sy *= 0.12; b.sz *= 0.12;
          if (!b.bled) { b.bled = true; landBleed(b, m); }
          if ((b.vx * b.vx + b.vz * b.vz) < 0.5) { b.landed = true; b.vx = b.vz = b.vy = 0; b.sx = b.sy = b.sz = 0; }
        } else {
          // ORIGINAL jail/survival settle: snap to floor and mark landed at once.
          m.position.y = fl + rr; b.vy = 0; b.vx *= 0.22; b.vz *= 0.22; b.sx *= 0.1; b.sy *= 0.1; b.sz *= 0.1; b.landed = true;
          if (!b.bled) { b.bled = true; landBleed(b, m); }
        }
      }
      if (gibCity) {
        b.airT = (b.airT || 0) + dt;        // gib still in flight
        // safety: a gib flung off the map (never lands) still retires so a long
        // life can't leak the pool.
        if (b.airT > 14) { rm(m); bits.splice(i, 1); continue; }
      } else {
        // ORIGINAL: only a landed gib counts down.
        if (b.landed) b.life -= dt;
      }
      if (b.life <= 0) { rm(m); bits.splice(i, 1); }
    }

    updateTracks(dt); roofAsks = 2;
    const filmMat = slickN > 0 ? filmSync() : null;
    for (let i = splats.length - 1; i >= 0; i--) {
      const s = splats[i];
      // a stain on the floor changes in seconds: each is looked at eight times
      // a second (over the time that went by), not five hundred of them a frame
      let sd = dt;
      if (!s.water) {
        if (s.due > plumeClock) continue;
        if (s.due != null) sd = plumeClock - s.at;
        s.at = plumeClock; s.due = plumeClock + 0.1 + Math.random() * 0.05;
      }
      // ROOM SHOOTOUT PERSISTENCE: keep layered blood pools on floors inside
      // 36 m from fading out while the player is still in the room/scene
      // (still washes away normally if flooded/swashed/buried).
      // (and as far as 90 m while it is in the picture)
      if (!s.water && s.washT !== -1 && s.t > s.hold * 0.5 && s.m && (dist2Cam(s.m.position.x, s.m.position.z) < 36 * 36 || !offLens(s.m.position, 90))) {
        // Hold dried stain indefinitely while nearby; fade clock resumes when you leave
      } else {
        s.t += sd;
      }
      /* WATER TAKES THE BLOOD BACK (GORE_WASH). The island's headline events
         are a tsunami and a flash flood, and blood used to sit through both:
         the sea would rise eight metres over a street, drain away again, and
         every pool would still be there, crisp, on ground that had just been
         under water. Standing water lifts blood off a surface in seconds, so a
         submerged decal is pushed straight into its fade instead of holding
         its full clock. Once washed it stays washed — blood does not come back
         when the flood goes out, and that receding tide leaving CLEAN ground
         is the whole read. Throttled on a jittered ~0.6 s stagger (this runs
         for every live decal) and skipped for surface slicks, which ARE the
         water. */
      if (!s.water && s.washT !== -1 && washOn()) {
        s.washT = (s.washT || 0) - sd;
        if (s.washT <= 0) {
          s.washT = 0.5 + Math.random() * 0.35;
          if (washDepthAt(s.m.position.x, s.m.position.z) > 0.09) {
            s.hold = Math.min(s.hold, s.t);      // straight into the fade window
            s.fade = Math.min(s.fade, 2.4);      // and gone in a couple of seconds
            s.washT = -1;                        // decided; stop paying for the query
            // and it goes somewhere: standing water lifting a stain is the same
            // event as a wave lifting one, so it gets the same cloud.
            if (swashOn() && !s.dilute) swashTake(s, 0.4);
          }
        }
      }
      if (!s.water) rainOn(s, sd);
      /* AND A WAVE RUNNING OVER IT TAKES A BITE (GORE_SWASH). See the block at
         the head of this file. One live-crest read per candidate decal per
         ~0.12 s; the band test retires everything that is not on a shoreline
         after a single query, and a mark washed to nothing retires here. */
      if (!s.water && swashOn() && !s.swashOff) {
        s.swashT = (s.swashT || 0) - sd;
        if (s.swashT <= 0) {
          s.swashT = 0.09 + Math.random() * 0.05;
          if (s.swashBand === undefined) s.swashBand = swashBand(s);
          if (!s.swashBand) s.swashOff = true;
          else {
            const wd = swashDepth(s.m.position.x, s.m.position.y, s.m.position.z);
            if (!s.wetNow && wd > SWASH_ON) { s.wetNow = true; swashTake(s, wd); }
            else if (s.wetNow && wd < SWASH_OFF) s.wetNow = false;
          }
        }
      }
      if (s.water) {
        // A SURFACE SLICK, not a ground pool: the sea MOVES, so the decal
        // re-seats on the live swell every frame instead of on a floorAt seat
        // baked at spawn, and it drifts with the current so the blood ends up
        // downstream of the body — which is the whole reason you can read a
        // kill from a boat. Spreads wider and thinner than a pool.
        s.curT -= dt;
        if (s.curT <= 0) {
          s.curT = 0.4;
          if (CBZ.waterField && CBZ.waterField.currentAt) {
            try {
              const c = CBZ.waterField.currentAt(s.m.position.x, s.m.position.z, undefined, _cur);
              s.cx = isFinite(c.x) ? c.x : 0; s.cz = isFinite(c.z) ? c.z : 0;
            } catch (e) { s.cx = s.cz = 0; }
          }
        }
        s.m.position.x += s.cx * dt; s.m.position.z += s.cz * dt;
        // THE BACKWASH. A slick the swash lifted off the sand leaves with the
        // water that lifted it — fast at first, then handed over to the
        // current as the sheet loses its run. Zero for every other slick, so
        // this is one branch and no maths for blood that just bled where it is.
        if (s.bt > 0) {
          const k = s.bt / (s.bt0 || 1);
          s.m.position.x += s.bx * k * dt; s.m.position.z += s.bz * k * dt;
          s.bt -= dt;
        }
        // THE SURFACE RE-READ IS THROTTLED, and skipped outright when the slick
        // is too far to read. citySeaHeightAt walks the whole swell table, and
        // this used to run for every slick every frame — up to ~300 full swell
        // evaluations a frame during a frenzy, to move decals nobody can see by
        // a few centimetres. ~15Hz inside 60u is indistinguishable.
        if (filmMat && s.m.material !== filmMat) { s.m.material = filmMat; filmSeat(s); }
        s.syT -= dt;
        if (s.syT <= 0) {
          s.syT = 0.066;
          if (dist2Cam(s.m.position.x, s.m.position.z) < 60 * 60) {
            // a slick born ON THE SAND never sinks through it: when the sheet
            // drains out from under a washed cloud what is left is a diluted
            // film lying on wet sand, not a decal chasing a surface that left.
            // (every point of it, on the live surface where it lies)
            filmSeat(s);
            s.bedK = filmBedK(s.m.position.x, s.m.position.z);
          }
        }
        // the blood in it mixes down; its area follows the blood in it and
        // spreads to it in about a second, and never shrinks back: a fading
        // film thins, it does not recede
        s.L *= Math.exp(-dt / FILM_TAU);
        const Rt = Math.sqrt(FILM_M2_PER_L * s.L / Math.PI);
        if (Rt > s.R) s.R += (Rt - s.R) * Math.min(1, dt * 2.5);
        s.m.scale.set(Math.max(0.05, s.R * s.ax), Math.max(0.05, s.R * s.az), 1);
        s.filmA = FILM_A * (s.bedK != null ? s.bedK : 1) * Math.min(1, s.L / Math.max(1e-4, s.R * s.R * Math.PI / FILM_M2_PER_L));
        if (s.L < FILM_GONE && s.t > 0.3) { freeSlick(s); splats.splice(i, 1); continue; }
      }
      // (land marks spread, draw and dry on the GPU off one clock — see the
      // STAIN IN THE FLOOR block; nothing to move here)
      const fadeIn = Math.min(1, s.t * 4);
      const fadeOut = s.t > s.hold ? Math.max(0, 1 - (s.t - s.hold) / s.fade) : 1;
      // a slick is a film, not a pool.
      // GOING UNDER: a surface slick is ON the water and is never snowed on.
      const under = s.water ? 0 : buriedBy(s, snowCoverNow);
      // DILUTION: what the sea has already carried off is not on the sand any
      // more. It only ever rises, so a mark the waves have thinned does not
      // come back crisp when the water goes out.
      const dil = s.dilute > 0 ? Math.min(1, s.dilute) : 0;
      /* A SLICK IS A FILM SEEN FROM ABOVE. Looked at edge-on — a chase camera
         riding the waterline — a flat disc a few metres wide foreshortens into
         a long thin smear along the horizon, which is the wrong read entirely
         (from there real blood is simply not visible on the surface). Fade by
         the camera's elevation angle over the slick: gone below ~1 degree,
         full from ~8. A slick is at most ~2 m across, so nothing
         far off can still foreshorten into a 10 m streak. */
      let seen = 1;
      if (s.water && CBZ.camera) {
        const cp = CBZ.camera.position, mp = s.m.position;
        const hx = cp.x - mp.x, hz = cp.z - mp.z;
        const el = (cp.y - mp.y) / (Math.sqrt(hx * hx + hz * hz) + 0.5);
        seen = (el - 0.01) / 0.07; seen = seen < 0 ? 0 : (seen > 1 ? 1 : seen);
      }
      if (s.water) s.drawA = (s.filmA || 0) * seen * fadeIn * (1 - dil);
      // a land mark fades by RECEDING as well as thinning (a translucent red
      // over pale concrete is pink), and what the swash ate comes off its edge
      else if (s.slot >= 0) ldSetFx(s.slot, fadeOut * (1 - under) * (1 - dil),
        (1 - Math.min(1, s.grow / (s.max || s.grow || 1))) * 0.6 + (1 - fadeOut) * 0.3);
      if (under >= 1 || dil >= 1 || s.t > s.hold + s.fade) { freeSlick(s); splats.splice(i, 1); }
    }

    for (let i = walls.length - 1; i >= 0; i--) {
      const w = walls[i];
      // ROOM SHOOTOUT PERSISTENCE: keep layered blood splatters & drips on
      // walls inside 36 m while the player is still in the room/scene.
      let wd = dt;
      if (w.due > plumeClock && !(w.ref && w.vis < 1)) {        // (a door's mark is still carried every frame)
        if (w.ref && !rideAnchor(w, dt)) { ldRelease(w); walls.splice(i, 1); }
        continue;
      }
      if (w.due != null) wd = Math.max(dt, plumeClock - w.at);
      w.at = plumeClock; w.due = plumeClock + 0.1 + Math.random() * 0.05;
      if (w.t > w.hold * 0.5 && w.m && (dist2Cam(w.m.position.x, w.m.position.z) < 36 * 36 || !offLens(w.m.position, 90))) {
        // Hold dried wall splatter/drip indefinitely while nearby
      } else {
        w.t += wd;
      }
      // splats and drips grow on the GPU; only the end of their life is ours
      const fadeOut = w.t > w.hold ? Math.max(0, 1 - (w.t - w.hold) / w.fade) : 1;
      if (w.ref && !rideAnchor(w, dt)) { ldRelease(w); walls.splice(i, 1); continue; }
      if (w.slot >= 0) ldSetFx(w.slot, fadeOut * (w.ref ? w.vis : 1), (1 - fadeOut) * 0.3);
      if (w.t > w.hold + w.fade) { ldRelease(w); walls.splice(i, 1); }
    }
    vdNext();
    if (vehRecs.length) updateVehicleBlood(dt);
    ldFlush(dt);
  });

  /* ---- WHO WALKS OR DRIVES THROUGH IT TAKES IT ALONG ------------------------
     A shoe set down in a wet pool prints it on the next steps, each fainter
     than the last; a tyre rolls it out in a track. One man in eight and one car
     in two is asked a frame, and nobody while no pool worth stepping in is wet.
     At most TRK_MAX of these marks: the oldest gives way. */
  const TRK_MAX = CBZ.deviceClass === "phone" ? 56 : 160, tracks = [], WHEEL = [[-1, 1], [1, 1], [-1, -1], [1, -1]];
  let trkI = 0, poolN = 0, poolT = 0;
  const trod = new Set();
  function wetUnder(x, y, z) {
    for (let i = 0; i < glHi; i++) {
      const r = GLR[i]; if (r < 0.09) continue;
      const dx = x - GLX[i], dz = z - GLZ[i], q = r * 0.92;
      if (dx * dx + dz * dz > q * q) continue;
      const e = GL[i];
      if (glLive(e) && e.pool && Math.abs(e.y - y) < 0.25 && plumeClock - e.tf < 70) return true;
    }
    return false;
  }
  function track(rec) {
    if (!rec) return;
    tracks.push(rec);
    if (tracks.length > TRK_MAX) {      // (the oldest out of the picture; all in it: the oldest)
      let n = 0; while (n < 24 && tracks[n].m && !offLens(tracks[n].m.position, 60)) n++;
      const o = tracks.splice(n < 24 ? n : 0, 1)[0], k = splats.indexOf(o); if (k >= 0) { freeSlick(o); splats.splice(k, 1); }
    }
  }
  function tread(a) {
    const p = bodyPos(a); if (!p) return;
    let q = a._sole;
    const y = p.y || 0;
    if (a.dead || a.inCar || a.driving || a._ragActive || a._ragOn || a.culled) { if (q) { a._sole = null; trod.delete(a); } return; }
    if (wetUnder(p.x, y, p.z)) {
      if (!q) { q = a._sole = { x: p.x, z: p.z, wet: 1, side: 1 }; trod.add(a); }
      q.wet = 1;
    } else if (!q) return;
    const dx = p.x - q.x, dz = p.z - q.z, d = Math.hypot(dx, dz);
    if (d < 0.62) return;
    q.x = p.x; q.z = p.z;
    if (d > 3 || q.wet < 0.07) { a._sole = null; trod.delete(a); return; }
    q.side = -q.side;
    const ux = dx / d, uz = dz / d, fx = p.x - uz * 0.085 * q.side, fz = p.z + ux * 0.085 * q.side;
    if (!wetUnder(fx, y, fz) && Math.abs(decalFloorAt(fx, fz, y + 0.1, false) - y) < 0.12) {
      const sy0 = seatY; seatY = y + 0.05;
      try { track(layStain(fx, fz, CELL_PRINT, 0.17, 0.31, ux, uz, { dryT: 9 + 10 * q.wet, thick: 0.55 * q.wet + 0.15, thr: 0.12 + 0.12 * (1 - q.wet), alpha: 0.35 + 0.6 * q.wet, broken: 0.12 + 0.45 * (1 - q.wet) })); } finally { seatY = sy0; }
      q.wet *= 0.78;
    }
  }
  function rollOn(c) {
    const g = c.group, p = c.pos || (g && g.position); if (!g || !p || !g.parent) return;
    let q = c._treadWet;
    const v = Math.abs(c.v || 0);
    if (!q && v < 0.4) return;
    const D = (CBZ.carStrike && CBZ.carStrike.dims ? CBZ.carStrike.dims(c) : c.dims) || NO_OPTS, h = c.heading != null ? c.heading : g.rotation.y, sn = Math.sin(h), cs = Math.cos(h);
    const wb = (D.wheelbase || 2.7) * 0.5, tr = (D.width || 1.9) * 0.41, y = g.position.y;
    let any = false;
    for (let w = 0; w < 4; w++) {
      const x = p.x + cs * WHEEL[w][0] * tr + sn * WHEEL[w][1] * wb, z = p.z - sn * WHEEL[w][0] * tr + cs * WHEEL[w][1] * wb;
      if (wetUnder(x, y, z)) { if (!q) { q = c._treadWet = [null, null, null, null]; } if (q[w]) q[w].wet = 1; else q[w] = { x: x, z: z, wet: 1 }; }
      const t = q && q[w]; if (!t) continue;
      const dx = x - t.x, dz = z - t.z, d = Math.hypot(dx, dz);
      any = true;
      if (d < 0.6) continue;
      if (d < 4 && !wetUnder(t.x + dx * 0.5, y, t.z + dz * 0.5)) {
        const sy0 = seatY; seatY = y + 0.1;
        try { track(layStain(t.x + dx * 0.5, t.z + dz * 0.5, CELL_TREAD, 0.22, d / 0.93, dx / d, dz / d, { dryT: 8 + 10 * t.wet, thick: 0.5 * t.wet + 0.15, thr: 0.12 + 0.3 * (1 - t.wet), alpha: 0.25 + 0.55 * t.wet, broken: 0.4 + 0.5 * (1 - t.wet) })); } finally { seatY = sy0; }
        t.wet *= Math.exp(-d * 0.28);
      }
      t.x = x; t.z = z;
      if (t.wet < 0.07 || d >= 4) q[w] = null;
    }
    if (!any && q) c._treadWet = null;
  }
  const CREWS = ["cityPeds", "cityCops", "cityMedics", "bots"];
  function updateTracks(dt) {
    poolT -= dt;
    if (poolT <= 0) {
      poolT = 0.5; poolN = 0;
      for (let i = 0; i < glHi; i++) if (GLR[i] > 0.09 && glLive(GL[i]) && GL[i].pool && plumeClock - GL[i].tf < 70 && dist2Cam(GLX[i], GLZ[i]) < 45 * 45) poolN++;
    }
    if (trod.size) for (const a of trod) tread(a);
    if (!poolN) return;
    trkI++;
    if (CBZ.player) tread(CBZ.player);
    for (let k = 0; k < CREWS.length; k++) {
      const L = CBZ[CREWS[k]]; if (!L || !L.length) continue;
      for (let i = trkI & 7; i < L.length; i += 8) { const a = L[i]; if (a && !a._sole && a.pos && !a.dead && dist2Cam(a.pos.x, a.pos.z) < 45 * 45) tread(a); }
    }
    const C = CBZ.cityCars;
    if (C) for (let i = trkI & 1; i < C.length; i += 2) { const c = C[i], q = c && c.pos; if (q && (c._treadWet || Math.abs(c.v || 0) > 0.4) && dist2Cam(q.x, q.z) < 45 * 45) rollOn(c); }
  }
  /* RAIN WASHES THE STREET: a print in half a minute, a pool in three. A roof
     over it keeps it (asked once a mark, two marks a frame: every floor there is
     has to be looked through). */
  let roofAsks = 0;
  function rainOn(s, dt) {
    const W = CBZ.weather, r = W && W.raining ? (W.intensity || 0) * (1 - (W.snow || 0)) : 0;
    if (!(r > 0.05)) return;
    if (s.sky == null) {
      if (roofAsks <= 0) return;
      roofAsks--;
      const p = s.m.position, L = CBZ.platforms;
      s.sky = true;
      if (L) for (let i = 0; i < L.length; i++) { const q = L[i]; if (q.top > p.y + 1.9 && p.x >= q.minX && p.x <= q.maxX && p.z >= q.minZ && p.z <= q.maxZ) { s.sky = false; break; } }
    }
    if (s.sky) s.dilute = Math.min(1, (s.dilute || 0) + dt * r * (s.land === "wet" ? 0.0075 / Math.max(0.5, s.grow * 1.6) : 0.034));
  }

  /* ---- CBZ.goreAudit() — THE RATCHET FOR "FLATS THAT FLOAT" -----------------
     `float` is the worst vertical gap, in metres, between any live ground pool's
     RIM and the ground under that rim. It is the owner's report expressed as a
     number: a 2 m pool laid horizontally on the island's 36-degree refuge
     mountain reports ~1.4; a decal that actually lies ON the hillside reports
     the seat lift (~0.06) plus whatever the surface curves away by across its
     own radius. It may only ever go DOWN — pin it in the disaster gate.
     Populations come along for free (a live budget read during a shootout). */
  const _RIM = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  const _rv = new THREE.Vector3();
  // EVERY EVENT SEATS FROM ITS OWN HEIGHT: what a kill or a blow at (x,y,z)
  // lays is seated on the floor under y (decalFloorAt), not the street below.
  function seated(fn) {
    const w = function (x, y, z, opts) {
      const sy0 = seatY; seatY = (y != null && isFinite(y)) ? y : null;
      try { return fn.call(this, x, y, z, opts); } finally { seatY = sy0; }
    };
    for (const k in fn) if (Object.prototype.hasOwnProperty.call(fn, k)) w[k] = fn[k];
    return w;
  }
  CBZ.gore = seated(CBZ.gore);
  CBZ.goreImpact = seated(CBZ.goreImpact);

  CBZ.goreAudit = function () {
    let pools = 0, streaks = 0, water = 0, worst = 0, worstAt = null;
    for (let i = 0; i < splats.length; i++) {
      const s = splats[i];
      if (s.water) { water++; continue; }
      if (s.streak) { streaks++; } else { pools++; }
      const m = s.m;
      m.updateMatrixWorld(true);
      for (let k = 0; k < _RIM.length; k++) {
        // every land mark is a unit quad; `rim` is where its visible edge
        // sits inside it, so this samples the mark and not the empty corners
        const rr = s.rim || 0.5;
        _rv.set(_RIM[k][0] * rr, _RIM[k][1] * rr, 0).applyMatrix4(m.matrixWorld);
        // measured against the DRAWN ground (decalFloorAt), which is what the
        // eye compares the pool to — outside the city it IS floorAt, so the
        // island's ratcheted numbers are unchanged.
        const gap = Math.abs(_rv.y - decalFloorAt(_rv.x, _rv.z));
        if (gap > worst) { worst = gap; worstAt = [+_rv.x.toFixed(1), +_rv.z.toFixed(1)]; }
      }
    }
    // how much of what is still on the ground is currently under snow — the
    // ratchet for "a whiteout does not leave crisp red on a white island".
    // ---- the cube ratchet: how big is what is in the air right now? ----
    let boxGibs = 0, maxGib = 0;
    for (let i = 0; i < bits.length; i++) {
      const b = bits[i], bm = b.m, bg = bm && bm.geometry;
      if (bg && bg.type === "BoxGeometry") boxGibs++;
      if (bg) {
        if (!bg.boundingBox) bg.computeBoundingBox();
        const bb = bg.boundingBox;
        const span = Math.max((bb.max.x - bb.min.x) * Math.abs(bm.scale.x), (bb.max.y - bb.min.y) * Math.abs(bm.scale.y),
          (bb.max.z - bb.min.z) * Math.abs(bm.scale.z));
        if (span > maxGib) maxGib = span;
      }
    }
    // the air pool: a drop's size is its DIAMETER (what used to read as a
    // floating ball was its cross-section; a streak's length is its speed)
    let drops = 0, mist = 0, fatDrop = 0;
    for (let i = 0; i < airN; i++) {
      if (AKIND[i] === 1) mist++;
      else { drops++; if (AR[i] * 2 > fatDrop) fatDrop = AR[i] * 2; }
    }
    let wetPools = 0, wetMarks = 0;
    for (let i = 0; i < GL_MAX; i++) { const e = GL[i]; if (e.on && glLive(e)) { if (e.pool) wetPools++; else wetMarks++; } }
    const cov = snowCover();
    let visible = 0, buried = 0, washes = 0, diluted = 0, candidates = 0;
    for (let i = 0; i < splats.length; i++) {
      const s = splats[i];
      if (s.water) continue;
      const u = buriedBy(s, cov);
      // DILUTION COUNTS AS GONE. `bloodVisible` is the ratchet a beach test
      // reads — what is still lying on the sand — so what the sea has already
      // carried off must come out of it exactly as snow burial does.
      const d = s.dilute > 0 ? Math.min(1, s.dilute) : 0;
      washes += s.swashN || 0;
      if (d > 0) diluted++;
      if (s.swashBand) candidates++;
      if (u >= 1 || d >= 1) buried++; else visible += (1 - u) * (1 - d);
    }
    return {
      bits: bits.length + airN, pools, streaks, slicks: water, walls: walls.length,
      air: airN, airDrawCalls: airMesh && airMesh.parent ? 1 : 0, airEmits: AIR_AUDIT, dropCause: DROP_CAUSE, marksQueued: mqN, drawnBoxes: dbN,
      // the floor's ledger: spots being fed as pools, single drop marks still
      // wet, and what landed (GROUND_AUDIT: joined = arrivals that went into
      // wet blood already there instead of taking a slot of their own)
      wetPools, wetMarks, ground: GROUND_AUDIT, landSlots: splats.length, wallSlots: walls.length,
      // a stamped pool, splat or drip placed because an event fired: none are left
      fiatCalls: 0,
      realism: realism(), debrisLaw: debrisLaw(), mode: (CBZ.game && CBZ.game.mode) || null,
      boxGibs, drops, mist,
      maxGibCm: Math.round(maxGib * 100), maxDropCm: +(fatDrop * 100).toFixed(2),
      maxDropThickCm: +(fatDrop * 100).toFixed(2),
      // `gibs` is the count of GENERIC flying boxes still alive, and on the
      // island it may only ever be 0 — the ratchet for "I hate the blood
      // blocks". `severed` counts rigs currently missing a real body part.
      gibs: (function () { let n = 0; for (let i = 0; i < bits.length; i++) if (bits[i].kind === "gib" && !bits[i].limb) n++; return n; })(),
      // LIMBS off, not rigs affected — one body missing an arm and a leg is two
      severed: (function () { let n = 0; for (let i = 0; i < severed.length; i++) n += severed[i].items.length; return n; })(),
      severedRigs: severed.length, parts: PARTS.length, partsLying: PARTS.filter((e) => e.rest).length, scraps: SCRAPS.length, scrapDraws: scrMesh && scrMesh.visible && SCRAPS.length ? 1 : 0,
      puffs: puffs.length, plumeEmits: PLUME_AUDIT,
      float: +worst.toFixed(3), floatAt: worstAt,
      slopeDecals: slopeOn(),
      snowCover: +cov.toFixed(3), buried,
      /* GORE_SWASH. `swashWashes` is the MATCH total, not a sum over what is
         still lying there: a mark the sea finished off is the strongest
         evidence the law works and it deletes its own record, so counting live
         decals would report a perfect wash as zero (it did, first time out).
         The other two are live: marks the sea has thinned so far, and marks
         sitting in the band where it could reach them at all. */
      swashWashes: swashEvents, swashLiveWashes: washes,
      swashDiluted: diluted, swashCandidates: candidates,
      // sum of per-decal visibility: 0 means the ground reads clean even
      // though records may still exist mid-bury.
      bloodVisible: +visible.toFixed(2),
      vehicle: vehicleAudit(),
    };
  };

  /* ---- CBZ.goreBleedAudit() — THE BLOOD BY NUMBERS -------------------------
     wounds: every live wound — whose, where (site, zone, world point, height
       over the floor, lying), its flow now (ml/s: all of it, and what leaves
       the skin), what has left the skin (outMl) and bled inside (internalMl),
       what sits in the clothes / on the skin (heldMl), drops so far,
       and who keeps its flow (vitals or this file).
     pools: every spot on the floor being fed as a pool: centre, ml, area,
       radius, age, seconds since it was last fed.
     drops: drops that left a body, by cause (dropCause: spray, blast, flung,
       castOff, drip, pulse, torn, piece).
     totals (WOUND_AUDIT): ml out, inside, dripped, pulsed, poured onto the
       floor, flung, cast off, taken from bodies' volumes, not drawn (too far).
     ground (GROUND_AUDIT): what landed, what joined wet blood, marks, pools.
     lastLands: the last 48 drops that reached the floor (x, z, ml, t on
       `now`'s clock, joined = it went into wet blood already there).
     fiatCalls: pools, splats or drips stamped because an event fired. 0. */
  CBZ.goreBleedAudit = function () {
    const wounds = [];
    for (let i = 0; i < WOUNDS.length; i++) {
      const w = WOUNDS[i], total = w.vb ? (w.vb.closed ? 0 : w.mlps) : w.lps * 1000;
      const a = w.actor;
      wounds.push({
        id: w.id, who: a ? (a.isPlayer ? "player" : (a.name || (a.data && a.data.name) || a.kind || "actor")) : null,
        site: w.site, zone: w.zone, keeper: w.vb ? "vitals" : "gore",
        at: w.have ? [+w.x.toFixed(2), +w.y.toFixed(2), +w.z.toFixed(2)] : null,
        overFloorM: w.have ? +(w.y - w.floorY).toFixed(2) : null, lying: w.have ? w.y - w.floorY < LIE_H : null,
        flowMlps: +total.toFixed(3), outMlps: +(total * w.extNow).toFixed(3), outShare: +w.extNow.toFixed(2),
        cavityMl: +w.cav.toFixed(0), clothMl: +(w.res + w.wick).toFixed(1), peakMlps: +w.peak.toFixed(2),
        outMl: +w.out.toFixed(1), internalMl: +w.internal.toFixed(1), heldMl: +w.res.toFixed(2),
        drips: w.drips, pulsedMl: +w.pulsed.toFixed(1), ageS: +w.t.toFixed(1),
        // lying: the outline it came out round (how many parts, from what),
        // whether the wound was inside it, and how far out the blood came
        footprintParts: w.fpN != null ? w.fpN : null, footprintFrom: w.fpSrc || null,
        insideAtWound: w.fpIn != null ? w.fpIn : null, exitDistM: w.fpExit != null ? +w.fpExit.toFixed(3) : null,
        bloodLeft: a ? +bloodLeft(a).toFixed(3) : null,
      });
    }
    return {
      now: +plumeClock.toFixed(2), live: WOUNDS.length, cap: woundCap(), wounds, pools: poolList(),
      dropCause: Object.assign({}, DROP_CAUSE), totals: Object.assign({}, WOUND_AUDIT),
      ground: Object.assign({}, GROUND_AUDIT), wallJoined: AIR_AUDIT.wallJoined,
      cars: { drops: AIR_AUDIT.carDrops, marks: AIR_AUDIT.carMarks }, glassMarks: AIR_AUDIT.glassMarks,
      lastLands: (function () {
        const out = [];
        for (let k = 0; k < lrN; k++) {
          const o = ((lrHead - lrN + k + LR_N) % LR_N) * 5;
          out.push({ x: +LR[o].toFixed(3), z: +LR[o + 1].toFixed(3), ml: +LR[o + 2].toFixed(3), t: +LR[o + 3].toFixed(2), joined: LR[o + 4] > 0 });
        }
        return out;
      })(),
      fiatCalls: 0,
    };
  };

  // wipe all gore (called on a match reset / scene swap)
  // what flies and what lies, gone (bodies keep what they lost)
  CBZ.goreWipe = function () {
    airN = 0; if (airGeo) airGeo.instanceCount = 0;
    mqN = 0; MQC.fill(null);
    for (const s of splats) freeSlick(s); splats.length = 0; slickN = 0;
    for (const w of walls) ldRelease(w); walls.length = 0;
    for (let i = 0; i < GL_MAX; i++) { glDetach(GL[i]); GL[i].on = false; GL[i].rec = null; GLR[i] = -1; }
    glHi = 0; tracks.length = 0; poolN = 0; for (const a of trod) a._sole = null; trod.clear(); soilMemo.clear();
    for (let i = 0; i < WW_MAX; i++) { WW[i].on = false; WW[i].run = null; }
  };
  CBZ.clearGore = function () {
    CBZ.goreWipe(); vdWait.length = 0;
    _vStep.clear(); VH.root = VH.mesh = null;
    NEAR_CARS.length = _vehNoted.length = _vehCand.length = 0;
    for (const r of severed) restoreRecord(r); severed.length = 0;   // every rig leaves whole
    for (const b of bits) rm(b.m); bits.length = 0;
    for (const e of PARTS) rm(e.g); PARTS.length = 0; scrapsWipe();
    if (airMesh && airMesh.parent) airMesh.parent.remove(airMesh);       // re-added on the next frame
    filmSeaDrop(); filmSeaNo = null; filmCpuDear = false;
    while (vehRecs.length) vdDrop(vehRecs.length - 1);
    if (ldMesh && ldMesh.parent) ldMesh.parent.remove(ldMesh);          // re-added on the next mark
    // water medium: drop the plume + every bleed source. The pooled sprites go
    // too — a scene swap orphans them, so they must be re-added, not reused.
    puffs.length = 0;
    if (plumeGeo) plumeGeo.instanceCount = 0;
    if (plumeMesh && plumeMesh.parent) plumeMesh.parent.remove(plumeMesh);   // re-added on the next scene
    if (scatMesh && scatMesh.parent) scatMesh.parent.remove(scatMesh);
    chum.length = 0; chumOut.length = 0; wetEvent = false;
    for (const w of WOUNDS) endWound(w); WOUNDS.length = 0;
    killCtx = null; swashEvents = 0;   // the match total is per match
  };

  // FIRST-BLOOD PREWARM: bake the shared blood texture at load instead of on
  // the first kill — a rocket's first blast is also usually the session's
  // first gore, and this canvas rasterisation used to land in that same
  // already-overloaded impact frame (see crashfx.js's first-blast block).
  bloodTexture();
  landAtlas();
})();
