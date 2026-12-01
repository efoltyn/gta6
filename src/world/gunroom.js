/* ============================================================
   world/gunroom.js - THE GUN ROOM. The locked armory with physical
   weapon-rack slots, and the spine of the whole escape game.

   OWNER (CLAUDE.md LAW 1, verbatim): "it's not about getting cigarettes and
   opening the dumb chests — it's getting a keycard which already gets you
   into a very cool armory room." And on why he ran the jail for hours:
   "the jail is dumb but I ran to get the keycard relentlessly… that's what
   makes it a game."

   THE GUN-ROOM GRAMMAR, and every line below serves one of its three rules:
     (a) IT WAS LOCKED, and you could SEE what was behind the lock. A locked
         door with something visible behind it out-motivates any quest marker.
     (b) IT WAS THE BEST-MADE ROOM IN THE GAME. Polish spread evenly creates
         no gradient, so nothing pulls; polish spent ASYMMETRICALLY here is
         what makes the player walk toward this door instead of a chest.
     (c) THE REWARD CHANGED HIS CATEGORY — "the only character with a gun in
         the jail" — not a bigger number.

   WHAT THIS FILE FIXES, and all three were arithmetic, not taste:
     1. YOU COULD NOT SEE IN. The "barred gate" was a SOLID 0.6 x 6 x 3.0 slab
        with two decorative cross-bars stuck on the front. Rule (a) — the whole
        reason the room works — was never actually shipped. The gate is now a
        real welded barred leaf over a fully transparent collider pane: the
        collider rect, the LOS blocker and the mover are BYTE-IDENTICAL (only
        `material` changed), so nothing about detection or physics moves, and
        you can finally see the rack from the yard.
     2. THE SIGNAGE WAS INSIDE THE DOOR. The red ARMORY band sat at x=19 with
        a 0.2 depth (18.9..19.1) — i.e. buried INSIDE the gate slab (18.7..19.3)
        — and the status lamp sat at x=20, INSIDE the room behind that slab.
        Both were invisible in the only state that matters: locked. They are
        now on the outside wall face where they read from across the yard.
     3. THE CROSS-BARS DID NOT RIDE THE GATE. They were scene-level static
        boxes, so opening the gate left two bars hanging in the empty doorway.
        core/batch.js's walk() never descends into a Mesh and always skips a
        `userData.mover` subtree, so parenting them to the gate both fixes the
        bug and keeps them out of the static merge for free.

   AND WHAT IT ADDS — A LADDER OF DOORS, because one door is a lock and two
   doors are a game. Behind the rack's five slots there is now an INNER CAGE
   holding the one long gun the rack does not: the BOLT SNIPER. Its own barred
   gate answers to a HIGHER tier than the keycard — the Warden's own
   "Gun-Room Key", which systems/economy.js has been handing out through
   bribe / pickpocket / corpse loot since the day it shipped and which, until
   now, OPENED NOTHING. That item was a stat fiction by CLAUDE.md's own
   definition; it has a door now. Second route: a Hacksaw Blade, ground
   through the padlock over ~6 s of held [E] — which is what gives the yard
   crates something to be FOR (see world/crates.js).

   DRAW-CALL DISCIPLINE. Static opaque dressing uses plain addBox and is
   merged by core/batch.js exactly like the rest of the prison shell. The two
   MOVERS cannot be batched (by design), so every bar of each gate is WELDED
   into ONE BufferGeometry at build time: a whole barred gate is 1 draw call,
   not 14. Only genuinely emissive / transparent pieces (lamps, light cones,
   floor pools) cost a call each, and there are ten of them in the room.

   Flag: CBZ.CONFIG.PRISON_ARMORY_SPINE (default true) is the one-line revert
   for ALL of the above — the room falls back to the exact geometry, the exact
   floor tone, the exact band/lamp coordinates and the exact pack positions it
   shipped with. world/crates.js, entities/keycard.js and systems/quests.js
   read the same flag (declared HERE, in the owning file, per CLAUDE.md's
   config.js Edit-race rule).
============================================================ */
(function () {
  "use strict";
  // SHOW DON'T TELL (JAIL_SHOW_DONT_TELL, declared in entities/ai.js, gated by
  // systems/capture.js). Returns true when the line was suppressed.
  function tellHint(m, s) { if (CBZ.jailTell) return CBZ.jailTell.hint(m, s); if (CBZ.flashHint) try { CBZ.flashHint(m, s); } catch (e) {} return false; }

  const CBZ = window.CBZ;
  // This file's CONFIG defaults are published at parse: other files read
  // them before (or without) the prison ever being built.
  if (CBZ.CONFIG.PRISON_ARMORY_SPINE == null) CBZ.CONFIG.PRISON_ARMORY_SPINE = true;
  if (CBZ.CONFIG.PRISON_ARMORY_KEY_ONLY == null) CBZ.CONFIG.PRISON_ARMORY_KEY_ONLY = true;
  if (CBZ.CONFIG.PRISON_ARMORY_FULL_RACK == null) CBZ.CONFIG.PRISON_ARMORY_FULL_RACK = true;
  if (CBZ.CONFIG.PRISON_RACK_EMPTIES == null) CBZ.CONFIG.PRISON_RACK_EMPTIES = true;
  // systems/capture.js's show-don't-tell ledger; declared here first (at
  // parse) as it always was, so both files share the one object.
  CBZ._jailShowRaw = CBZ._jailShowRaw || { toasts: [], hints: [], narrations: [] };
  // Built when the prison is first needed, as if at this script's parse
  // point (core/prisonlazy.js). Body left at its old indent.
  CBZ.definePrison("world/gunroom.js", function () {
  const THREE = window.THREE;
  const { addBox, roomShell } = CBZ;
  const ROOT = CBZ.prisonRoot || CBZ.scene;

  CBZ.CONFIG = CBZ.CONFIG || {};
  const SPINE = !!CBZ.CONFIG.PRISON_ARMORY_SPINE;

  /* ---- 2026-08-05: THE ARMORY IS A KEY DOOR, NOT A PRICE ------------------
     OWNER: "The armory door needs a key card… It's dumb that an amount of
     money can get you into the armory."

     Both gates in this room now pass `power:false` to the shared lock, so the
     loyalty ledger's buy-your-way-in route is off HERE and nowhere else. The
     line they print collapses from four clauses that the HUD truncated —
     "needs a Keycard, the police, $204,167 more, or 10 more guns un…" — to the
     card the door actually reads. Both, not just the outer one the owner was
     standing at: they are two locks in one room and fixing one would have left
     the identical cash quote six metres inside it.

     Nothing else about the door moves. The keycard route, the police route and
     the cop-role bypass are byte-for-byte what they were, because those are
     things the door physically respects; route 4 was the only one that wasn't.
     PRISON_ARMORY_KEY_ONLY=false hands the ledger route back to both gates. */
  // undefined (not false) when reverted, so the lock's own default path runs
  const LOCK_POWER = CBZ.CONFIG.PRISON_ARMORY_KEY_ONLY === false ? undefined : false;

  // ------------------------------------------------------------------
  //  shared palette + the three build helpers (hoisted above the shell so
  //  the gate itself can use them — they were previously declared after it)
  // ------------------------------------------------------------------
  const mats = {
    dark: new THREE.MeshLambertMaterial({ color: 0x161a20 }),
    black: new THREE.MeshLambertMaterial({ color: 0x080a0c }),
    bore: new THREE.MeshLambertMaterial({ color: 0x010203 }),
    steel: new THREE.MeshLambertMaterial({ color: 0x48515c }),
    worn: new THREE.MeshLambertMaterial({ color: 0x747f8c }),
    tan: new THREE.MeshLambertMaterial({ color: 0x8b6a42 }),
    polymer: new THREE.MeshLambertMaterial({ color: 0x232a24 }),
    brass: new THREE.MeshLambertMaterial({ color: 0xd6a33b }),
    redShell: new THREE.MeshLambertMaterial({ color: 0x9d2523 }),
    skin: (CBZ.lookMat || function (m) { return m; })(new THREE.MeshLambertMaterial({ color: 0xf0c39a })),   // skin shows as authored (world/materials.js)
    // added for the room build-out; the weapon-appearance builders only ever
    // read the names above, so extra keys are inert to them.
    bar: new THREE.MeshLambertMaterial({ color: 0x39424e }),
    rubber: new THREE.MeshLambertMaterial({ color: 0x1b1e23 }),
    olive: new THREE.MeshLambertMaterial({ color: 0x3f4a33 }),
    kevlar: new THREE.MeshLambertMaterial({ color: 0x2b3a2c }),
  };

  const isPhone = CBZ.deviceClass === "phone";
  const isMob = !!CBZ.isMobileDevice;
  function packGeo(g, keepUv) {
    if (!g || !g.attributes) return g;
    if (!keepUv && g.attributes.uv) g.deleteAttribute("uv");
    const na = g.attributes.normal;
    if (na && na.array instanceof Float32Array && na.itemSize === 3) {
      const s = na.array, d = new Int8Array(s.length);
      for (let i = 0; i < s.length; i++) {
        const v = Math.round((s[i] < -1 ? -1 : s[i] > 1 ? 1 : s[i]) * 127);
        d[i] = v < -127 ? -127 : v > 127 ? 127 : v;
      }
      g.setAttribute("normal", new THREE.BufferAttribute(d, 3, true));
    }
    const ca = g.attributes.color;
    if (ca && ca.array instanceof Float32Array && ca.itemSize === 3) {
      const s = ca.array, d = new Uint8Array(s.length);
      for (let i = 0; i < s.length; i++) {
        const v = Math.round((s[i] < 0 ? 0 : s[i] > 1 ? 1 : s[i]) * 255);
        d[i] = v < 0 ? 0 : v > 255 ? 255 : v;
      }
      g.setAttribute("color", new THREE.BufferAttribute(d, 3, true));
    }
    if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(g, ["normal", "color"]);
    return g;
  }
  function quantPosGeo(g, mesh, lim) {
    if (!g || !mesh || !g.attributes || !g.attributes.position) return;
    const pa = g.attributes.position;
    if (!(pa.array instanceof Float32Array) || pa.itemSize !== 3 || pa.count < 3) return;
    if (mesh.children && mesh.children.length) return;
    if (mesh.position.x !== 0 || mesh.position.y !== 0 || mesh.position.z !== 0) return;
    if (mesh.rotation.x !== 0 || mesh.rotation.y !== 0 || mesh.rotation.z !== 0) return;
    if (mesh.scale.x !== 1 || mesh.scale.y !== 1 || mesh.scale.z !== 1) return;
    const arr = pa.array, len = pa.count * 3;
    let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < len; i += 3) {
      const x = arr[i], y = arr[i + 1], z = arr[i + 2];
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
    }
    const maxHalf = Math.max((maxX - minX) * 0.5, (maxY - minY) * 0.5, (maxZ - minZ) * 0.5);
    if (!isFinite(maxHalf) || maxHalf > (lim || 32)) return;
    const cx = (minX + maxX) * 0.5, cy = (minY + maxY) * 0.5, cz = (minZ + maxZ) * 0.5;
    const s = Math.max(maxHalf, 1), inv = 32767 / s;
    const q = new Int16Array(len);
    for (let i = 0; i < len; i += 3) {
      let qx = Math.round((arr[i] - cx) * inv), qy = Math.round((arr[i + 1] - cy) * inv), qz = Math.round((arr[i + 2] - cz) * inv);
      q[i] = qx < -32767 ? -32767 : qx > 32767 ? 32767 : qx;
      q[i + 1] = qy < -32767 ? -32767 : qy > 32767 ? 32767 : qy;
      q[i + 2] = qz < -32767 ? -32767 : qz > 32767 ? 32767 : qz;
    }
    g.setAttribute("position", new THREE.BufferAttribute(q, 3, true));
    mesh.position.set(cx, cy, cz);
    mesh.scale.setScalar(s);
    g.computeBoundingBox(); g.computeBoundingSphere();
  }
  function packMeshes(out) {
    if (!out) return out;
    if (Array.isArray(out)) {
      for (let i = 0; i < out.length; i++) {
        const m = out[i];
        if (m && m.geometry) {
          packGeo(m.geometry, !!(m.material && m.material.map));
          quantPosGeo(m.geometry, m, 32);
        }
      }
    } else if (out.geometry) {
      packGeo(out.geometry, !!(out.material && out.material.map));
      quantPosGeo(out.geometry, out, 32);
    }
    return out;
  }
  const _rackVcMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
  _rackVcMat._shared = true;
  const _rm3 = new THREE.Matrix3(), _rv = new THREE.Vector3();

  function box(parent, sx, sy, sz, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = false;
    parent.add(m);
    return m;
  }

  function cyl(parent, r, len, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, isMob ? 8 : 12), mat);
    m.position.set(x || 0, y || 0, z || 0);
    m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = false;
    parent.add(m);
    return m;
  }

  /* WELD — merge an authored list of boxes into ONE mesh.
     `specs` is [[x,y,z,w,h,d], …] in the RESULT mesh's own local frame.
     This exists for exactly one reason: core/batch.js cannot merge anything
     under a mover (it returns before descending), so a barred gate built the
     obvious way is fourteen live draw calls forever. Welded, it is one — and
     because the weld happens at build time the gate stays a single Object3D
     that rides its parent's transform with no bookkeeping. Degrades to a
     Group of plain meshes if BufferGeometryUtils is somehow absent. */
  function weld(specs, material, cast) {
    const BGU = THREE.BufferGeometryUtils;
    const geos = [];
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const g = new THREE.BoxGeometry(s[3], s[4], s[5]);
      g.applyMatrix4(m4.makeTranslation(s[0], s[1], s[2]));
      geos.push(g);
    }
    if (BGU && BGU.mergeBufferGeometries && geos.length) {
      const merged = BGU.mergeBufferGeometries(geos);
      if (merged) {
        for (let i = 0; i < geos.length; i++) geos[i].dispose();
        packGeo(merged, !!(material && material.map));
        const mesh = new THREE.Mesh(merged, material);
        mesh.castShadow = cast !== false;
        mesh.receiveShadow = true;
        return mesh;
      }
    }
    const grp = new THREE.Group();
    for (let i = 0; i < geos.length; i++) {
      const m = new THREE.Mesh(geos[i], material);
      m.castShadow = cast !== false;
      m.receiveShadow = true;
      grp.add(m);
    }
    return grp;
  }

  /* STENCIL — paint sprayed through a cut stencil onto the block wall. It
     was a 3x5 pixel font built from boxes, which read as a video-game sign.
     Now it is what a facility actually paints: heavy condensed capitals with
     the stencil BRIDGES left in every letter (the ties that hold the cut-out
     card together), soft overspray on the edges and the odd dry patch, on a
     transparent decal laid 15 mm off the wall, in the plane x = const with
     the text running along +Z (the reading direction for somebody standing
     in the yard looking east). One plane, one lazy canvas. */
  function stencil(text, x, yMid, zMid, w, h, color) {
    const CW = isPhone ? 512 : 1024, CHh = Math.max(48, Math.round(CW * h / w));
    const css = "#" + ("000000" + (color >>> 0).toString(16)).slice(-6);
    const paint = function (g, cv) {
      const W = cv.width, H = cv.height;
      const sc = W / 1024;
      g.clearRect(0, 0, W, H);
      let size = Math.round(H * 0.78);
      g.textAlign = "center"; g.textBaseline = "middle";
      for (;;) {
        g.font = "900 " + size + "px Impact, 'Arial Black', 'Helvetica Neue', Arial, sans-serif";
        if (g.measureText(text).width + size * 0.12 * text.length <= W * 0.94 || size < 12) break;
        size -= 2;
      }
      // letter-spaced by hand (canvas letterSpacing is not everywhere)
      const gap = size * 0.12, widths = [];
      let total = 0;
      for (const ch of text) { const cw = g.measureText(ch).width; widths.push(cw); total += cw + gap; }
      total -= gap;
      g.filter = "blur(" + (1.2 * sc).toFixed(2) + "px)";                      // overspray
      g.fillStyle = css;
      let cx = (W - total) / 2;
      for (let i = 0; i < text.length; i++) { g.fillText(text[i], cx + widths[i] / 2, H * 0.5); cx += widths[i] + gap; }
      g.filter = "none";
      // the bridges: two horizontal ties cut through every letter
      g.globalCompositeOperation = "destination-out";
      const bh = Math.max(2, size * 0.05);
      g.fillRect(0, H * 0.5 - size * 0.17 - bh / 2, W, bh);
      g.fillRect(0, H * 0.5 + size * 0.17 - bh / 2, W, bh);
      // a dry roller: a few faint passes where the paint did not take
      let s = 1337;
      const rnd = function () { s = (s * 16807) % 2147483647; return s / 2147483647; };
      g.globalAlpha = 0.35;
      for (let i = 0; i < 40; i++) g.fillRect(rnd() * W, rnd() * H, (2 + rnd() * 30) * sc, Math.max(1, (1 + rnd() * 3) * sc));
      g.globalAlpha = 1;
      g.globalCompositeOperation = "source-over";
    };
    let t;
    if (CBZ.lazyCanvasTexture) t = CBZ.lazyCanvasTexture(CW, CHh, paint, { name: "armory-stencil" });
    else { const c = document.createElement("canvas"); c.width = CW; c.height = CHh; paint(c.getContext("2d"), c); t = new THREE.CanvasTexture(c); if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(t); }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({
      map: t, transparent: true, alphaTest: 0.35, depthWrite: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.position.set(x, yMid, zMid);
    m.rotation.y = -Math.PI / 2;                     // face the yard (-x), read along +z
    m.castShadow = false; m.receiveShadow = true;
    m.userData.sign = true;
    ROOT.add(m);
    return m;
  }

  // ------------------------------------------------------------------
  //  THE SHELL
  // ------------------------------------------------------------------
  roomShell({
    x0: 19, x1: 29, z0: -6, z1: 8, h: 6,
    // Rule (b): the floor is the largest surface in the room and the cheapest
    // thing to make read as a hardened facility — dark rubber matting instead
    // of the same blue-grey concrete every other prison room has.
    wall: 0x515a66, floor: null, skin: null,
    door: { side: "W", center: 1, width: 3.0 },
  });
  /* FINISHES (2026-09-27). A sealed, dark epoxy-coated slab instead of a flat
     charcoal plane; block walls (world/prisonlook.js paints an unskinned slab
     as block) with a darker painted dado and a vinyl base; and a CLOSED
     ceiling at 3.6 m with vapour-tight fittings, instead of a 6 m void with
     two fake light cones standing in it. The outer gate rides up the wall
     plane at x 18.7..19.3, so the ceiling starts just inside it. */
  if (CBZ.prisonDress && CBZ.prisonDress.finish) {
    const PDk = CBZ.prisonDress;
    PDk.floor(19, 29, -6, 8, "slab", 0x5a6068, { rough: 0.45 });
    PDk.trim({ x0: 19.25, x1: 28.75, z0: -5.75, z1: 7.75 }, [{ side: "W", a0: -0.5, a1: 2.5 }],
      { dado: 0x3f4751, dadoH: 1.25, base: 0x1d1f22, rail: 0x2c323a });
    PDk.ceiling({ x0: 19.32, x1: 28.75, z0: -5.75, z1: 7.75 }, 3.6,
      { id: "armory", kind: "slab", tint: 0xc4c7c9, lights: "vapor", nx: 2, nz: 3, along: "z" });
  }

  // (the blank red "ARMORY" band at 5.4 m is gone: a sign with nothing on
  // it. The word is stencilled on the wall beside the reader, below.)

  // ------------------------------------------------------------------
  //  THE DOOR. OWNER (2026-09-29): "the armory ... the doors to get into
  //  those areas are the old type, not the new really realistic type."
  // ------------------------------------------------------------------
  // It was a 3 x 6 m welded barred leaf over an invisible collider slab that
  // rose six metres into the ceiling. An armory door is the most ordinary
  // door in a jail made heavier: a single detention steel leaf in a steel
  // frame, set in the block wall, a card reader on the jamb, a vision lite
  // you can put your face to. The opening is 1.2 m now; the block either
  // side fills the 3 m hole the shell left for the old gate. It swings IN,
  // into the room, hinged on the south jamb, clear of the vests on the
  // west wall and the packs by the door.
  const CK = CBZ.corridorKit;
  const DZ0 = 0.4, DZ1 = 1.6, DOOR_H = 2.4, WALL_X = 19, WALL_T = 0.5;
  CK.infill({ axis: "z", a0: -0.5, a1: 2.5, c0: DZ0, c1: DZ1, fixed: WALL_X, t: WALL_T, top: 6, head: DOOR_H,
    color: 0x515a66, skin: null });
  const doorSet = CK.doorSet({ axis: "z", a0: DZ0, a1: DZ1, fixed: WALL_X, t: WALL_T, h: DOOR_H, open: -1, hinge: 1,
    frame: 0x2e353e, build: CK.detentionLeaf({ color: 0x3f4855 }) });
  const gate = doorSet.leaves[0].pivot;
  const gateSlab = doorSet.leaves[0].slab;
  // the reader the keycard actually answers to, on the yard face of the
  // lock jamb; its LED is the door's status lamp
  const reader = CK.cardReader(WALL_X - WALL_T / 2, 1.2, DZ0 - 0.075 - 0.28, -1, 0);
  const lamp = reader.led;
  CK.intercom(WALL_X - WALL_T / 2, 1.45, DZ1 + 0.075 + 0.3, -1, 0);
  // the painted sign beside it
  stencil("ARMORY", 18.665, 3.72, 4.82, 2.9, 0.78, 0xd9dee5);

  const armory = {
    gate, lamp, set: doorSet, slab: gateSlab, reader: reader, open: false, t: 0, slots: [],
    collider: CK.leafCollider(doorSet, DZ0, DZ1, 0, DOOR_H, gateSlab || gate),   // the leaf's slab, floor to head
    _colIn: false,
  };
  armory.collider.door = true;
  if (CBZ.colliderAdd) CBZ.colliderAdd(armory.collider);
  else { CBZ.colliders.push(armory.collider); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
  armory._colIn = true;
  if (CBZ.losBlockers && gateSlab) CBZ.losBlockers.push(gateSlab);

  // ------------------------------------------------------------------
  //  THE RACK — a weapon is supported by the hardware it is displayed on.
  //
  //  The old "shelves" sat ABOVE the weapon receivers while a second glowing
  //  pad floated half a metre below. Nothing touched anything. Keep the warm
  //  backboard and two-row inventory, but give every slot one slotted upright
  //  and one measured shelf whose top is used to seat that model's own bounds.
  // ------------------------------------------------------------------
  /* THE BACKBOARD is a slatwall rack built out to the wall. It was a plain
     0.55 m brown block standing 0.67 m off the east wall (a void behind the
     guns); now the carcass runs back to the wall face (28.75) and its front
     is a slatwall in a steel frame: grooves every 15 cm, end stiles, a
     cornice and a plinth. Front face unchanged at x = 27.525. */
  {
    const bb = addBox(28.1375, 1.75, 1, 1.225, 2.7, 11.6, 0x3c2f22, {});
    if (CBZ.prisonKit) CBZ.prisonKit.skinBox(bb, "concrete", 0x4a3a28);
    // the carcass is furniture to the wall now: nobody walks in behind it
    if (CBZ.colliders) CBZ.colliders.push({ minX: 27.525, maxX: 28.75, minZ: -4.8, maxZ: 6.8, ref: bb, rack: true, noBreach: true });
    if (CBZ.prisonDress && CBZ.prisonDress.Paint) {
      const R = new CBZ.prisonDress.Paint(), FX = 27.525, STEEL = 0x2b313a;
      for (let y = 0.55; y < 3.05; y += 0.15) R.box(FX - 0.002, y, 1, 0.006, 0.018, 11.5, 0x1f1811);   // slat grooves
      for (const e of [-1, 1]) R.box(FX - 0.02, 1.75, 1 + e * 5.78, 0.05, 2.7, 0.06, STEEL);          // end stiles
      R.box(FX - 0.03, 3.13, 1, 0.08, 0.08, 11.72, STEEL);                                             // cornice
      R.box(FX - 0.02, 0.45, 1, 0.05, 0.1, 11.62, STEEL);                                              // plinth rail
      R.box(FX + 0.3, 0.2, 1, 0.66, 0.4, 11.6, 0x1d2126);                                              // the base under it
      packMeshes(R.mesh(0, 0, 0));
    }
  }
  for (let i = -2; i <= 2; i++)
    addBox(27.44, 1.75, 1 + i * 2.0, 0.09, 2.30, 0.08, 0x11161c, { cast: false });

  function fallbackGun() {
    const g = new THREE.Group();
    box(g, 0.15, 0.10, 0.54, mats.steel, 0, 0.04, -0.3);
    box(g, 0.12, 0.23, 0.12, mats.dark, 0, -0.15, -0.02, -0.2);
    g.userData.muzzle = new THREE.Vector3(0, 0.06, -0.62);
    return g;
  }

  // REAL-DIMENSION SIZING (weapons/weapon-scale.js): the rack hangs in world
  // space, so the world-scale scalar applies directly — the racked gun is now
  // the SAME length as the drawn one (it used to be ~30% longer and shrink on
  // pickup). The compact-class READ boost inside the module is the same rule
  // the old SMALL list encoded, so handguns still read at rack distance; the
  // legacy pair stays as the module-absent fallback.
  const SMALL = { sidearm: 1, taser: 1, revolver: 1, deagle: 1, uzi: 1 };
  function rackScale(id) {
    return (CBZ.weaponWorldScale && CBZ.weaponWorldScale(id)) || (SMALL[id] ? 1.25 : 1.05);
  }
  function buildRackModel(id) {
    const builder = CBZ.weaponAppearance && CBZ.weaponAppearance[id];
    // Appearance builders serve held weapons too, and many deliberately add a
    // skin-coloured hand around the grip. A display context reuses the same
    // canonical gun geometry while refusing that held-only material. The
    // traverse is a defensive backstop for a future builder that bypasses the
    // supplied helpers.
    const displayBox = function () {
      if (arguments[4] === mats.skin) return null;
      return box.apply(null, arguments);
    };
    const displayCyl = function () {
      if (arguments[3] === mats.skin) return null;
      return cyl.apply(null, arguments);
    };
    const model = builder ? builder({ THREE, box: displayBox, cyl: displayCyl, mat: mats, display: true }) : fallbackGun();
    model.traverse(function (o) { if (o.material === mats.skin) o.visible = false; });
    // Bake static opaque weapon display parts into one packed vertex-colored mesh
    // (cuts ~250 dynamic unmerged meshes down to ~14, Int8 normals + Uint8 colors + Uint16 indices).
    model.position.set(0, 0, 0);
    model.rotation.set(0, 0, 0);
    model.scale.set(1, 1, 1);
    model.updateMatrixWorld(true);
    const take = [];
    model.traverse(function (o) {
      if (!o.isMesh || !o.visible || o.isInstancedMesh || o.isSkinnedMesh) return;
      const mt = o.material;
      if (!mt || Array.isArray(mt) || mt.visible === false || mt.map || mt.transparent) return;
      if (mt.emissive && mt.emissive.getHex() !== 0) return;
      const g = o.geometry;
      if (!g || !g.attributes || !g.attributes.position || !g.attributes.normal) return;
      take.push(o);
    });
    if (take.length > 1) {
      let nv = 0, ni = 0;
      for (let i = 0; i < take.length; i++) {
        const g = take[i].geometry;
        nv += g.attributes.position.count;
        ni += g.index ? g.index.count : g.attributes.position.count;
      }
      const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 3), col = new Uint8Array(nv * 3);
      const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
      let vo = 0, io = 0;
      for (let i = 0; i < take.length; i++) {
        const o = take[i], g = o.geometry, P = g.attributes.position, N = g.attributes.normal;
        const c = o.material.color;
        const cr = Math.round((c.r < 0 ? 0 : c.r > 1 ? 1 : c.r) * 255);
        const cg = Math.round((c.g < 0 ? 0 : c.g > 1 ? 1 : c.g) * 255);
        const cb = Math.round((c.b < 0 ? 0 : c.b > 1 ? 1 : c.b) * 255);
        _rm3.getNormalMatrix(o.matrixWorld);
        for (let j = 0; j < P.count; j++) {
          _rv.set(P.getX(j), P.getY(j), P.getZ(j)).applyMatrix4(o.matrixWorld);
          const q = (vo + j) * 3;
          pos[q] = _rv.x; pos[q + 1] = _rv.y; pos[q + 2] = _rv.z;
          _rv.set(N.getX(j), N.getY(j), N.getZ(j)).applyMatrix3(_rm3).normalize();
          nor[q] = Math.round((_rv.x < -1 ? -1 : _rv.x > 1 ? 1 : _rv.x) * 127);
          nor[q + 1] = Math.round((_rv.y < -1 ? -1 : _rv.y > 1 ? 1 : _rv.y) * 127);
          nor[q + 2] = Math.round((_rv.z < -1 ? -1 : _rv.z > 1 ? 1 : _rv.z) * 127);
          col[q] = cr; col[q + 1] = cg; col[q + 2] = cb;
        }
        if (g.index) { const I = g.index.array; for (let j = 0; j < I.length; j++) idx[io++] = I[j] + vo; }
        else for (let j = 0; j < P.count; j++) idx[io++] = vo + j;
        vo += P.count;
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      geo.setAttribute("normal", new THREE.BufferAttribute(nor, 3, true));
      geo.setAttribute("color", new THREE.BufferAttribute(col, 3, true));
      geo.setIndex(new THREE.BufferAttribute(idx, 1));
      geo.computeBoundingBox(); geo.computeBoundingSphere();
      if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(geo, ["normal", "color"]);
      for (let i = 0; i < take.length; i++) {
        const o = take[i];
        if (o.parent) o.parent.remove(o);
        if (o.geometry && !o.geometry._shared) o.geometry.dispose();
      }
      const baked = new THREE.Mesh(geo, _rackVcMat);
      baked.castShadow = false;
      quantPosGeo(geo, baked, 8);
      model.add(baked);
    }
    model.scale.setScalar(rackScale(id));
    model.rotation.set(0, 0, 0);
    return model;
  }

  /* ==================================================================
     EVERY GUN IN THE GAME IS IN THIS ROOM (PRISON_ARMORY_FULL_RACK).

     OWNER: "the armory needs to have all the guns."

     CBZ.FPS_WEAPONS declares fourteen and this room is the ISSUE store for
     thirteen of them. The armory carried six — five on the rack and the bolt
     sniper in the cage — so seven weapons the game fully models, animates and
     gives a voice to existed nowhere a player could ever pick one up in the
     prison. That is the gun-room grammar failing its own rule (c): the room is
     supposed to be where a CATEGORY changes hands.

     THE FOURTEENTH IS CONTRABAND AND IS DELIBERATELY ABSENT. `shank` is the one
     weapon in the roster nobody issues (weapons/appearances/shank.js: "Nobody
     issued it, nobody finished it"), and systems/economy.js:114 syncShankWeapon
     un/locks it off the Shiv row of the bag on every addItem/takeItem — so its
     rack IS the inventory, and a blade on a guard's wall would be the bug.
     Recorded HERE because its NOT being recorded here is the whole fault:
     tools/prison-polish-check.mjs counted the roster against this wall and
     called the room short by one (missing=["shank"]) for months.

     They are placed by what they are, not dumped in a row:
       · THE RACK (nine, open the moment the keycard turns) — every gun a screw
         could plausibly be holding: three handguns, three long guns, two
         machine pistols and the taser. The four new ones go on the LOWER shelf
         run, which the rack has always had and never used, so the board, the
         brackets and the five original positions are untouched.
       · THE CAGE (four GUNS, behind the Warden's key or a hacksaw) — the ones
         that change what game you are playing: the bolt sniper on its plinth,
         plus the M249, the RPG and the 40mm on a wall rack beside it. REACH and
         EXPLOSIVES are the categorical tier; that is why they are the ones
         behind the second door rather than the first.
         The demolition crate built further down shares the cage as a fourteenth
         slot — 9 rack + 4 cage guns + it — but it is an ITEM slot (`slot.item`,
         a count into the bag), not a weapon unlock. So the tier is asserted over
         GUN slots: a bare `gatedSlots === 4` reads 5 the moment the cage stocks
         anything that is not a rifle, and this file's own RATCHET below says
         gatedSlots may only go UP. Count guns.
     Flag false → the exact five-and-one the room shipped with.
     ================================================================== */
  const FULL = SPINE && CBZ.CONFIG.PRISON_ARMORY_FULL_RACK !== false;

  const rackData = [
    // ---- TOP row: shelfY is the physical top each model is seated onto ----
    { id: "sidearm", z: -3.0, shelfY: 1.82, name: "9MM SIDEARM" },
    { id: "shotgun", z: -1.0, shelfY: 1.82, name: "12G PUMP" },
    { id: "carbine", z: 1.0, shelfY: 1.82, name: "M4 CARBINE" },
    { id: "smg", z: 3.0, shelfY: 1.82, name: "COMPACT SMG" },
    { id: "taser", z: 5.0, shelfY: 1.82, name: "X26 TASER" },
  ];
  if (FULL) {
    // ---- LOWER row -----------------------------------------------------
    rackData.push(
      { id: "revolver", z: -3.0, shelfY: 0.62, name: ".357 MAGNUM" },
      { id: "ak47", z: -1.0, shelfY: 0.62, name: "AK-47" },
      { id: "uzi", z: 1.0, shelfY: 0.62, name: "MICRO UZI" },
      { id: "deagle", z: 3.0, shelfY: 0.62, name: ".50 DESERT EAGLE" }
    );
  }

  /* THE RACK STOPS A BODY (owner 2026-09-05: "gun shelves have no colliders,
     you can run through them"). One collider for the shelf column and one
     for the heavy rack's bracket stack; the take verb reaches over them. */
  if (CBZ.colliders) {
    CBZ.colliders.push({ minX: 26.55, maxX: 27.55, minZ: -4.7, maxZ: 6.7, rack: true, noBreach: true });
    if (FULL) CBZ.colliders.push({ minX: 24.45, maxX: 25.2, minZ: -3.95, maxZ: -2.25, rack: true, noBreach: true });
  }
  function makeSlot(data) {
    const model = buildRackModel(data.id);
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    const spanZ = Math.max(0.70, bounds.max.z - bounds.min.z);
    const shelfLen = Math.min(1.76, spanZ + 0.18);
    const pad = addBox(27.13, data.shelfY, data.z, 0.64, 0.07, shelfLen,
      0x11161c, { cast: false, emissive: 0x030507, ei: 0.35 });
    // Two turned-up retainers make the support legible at rack distance and
    // stop it reading as another stripe painted behind the gun.
    const end = Math.max(0.18, shelfLen / 2 - 0.10);
    addBox(26.83, data.shelfY + 0.09, data.z - end, 0.07, 0.18, 0.09, 0x11161c, { cast: false });
    addBox(26.83, data.shelfY + 0.09, data.z + end, 0.07, 0.18, 0.09, 0x11161c, { cast: false });
    // Slot ownership toggles this model's VISIBILITY at runtime. Keep its parent
    // matrix live when the rest of the static prison set is frozen.
    model.userData.dynamic = true;
    // Back surface is x=27.525. Seat the model from its own AABB: bottom on the
    // shelf, longitudinal centre in the bay, rear-most part just proud of the
    // board. No per-weapon eyeballed offsets and no intersections by accident.
    model.position.set(27.42 - bounds.max.x, data.shelfY + 0.045 - bounds.min.y,
      data.z - (bounds.min.z + bounds.max.z) * 0.5);
    ROOT.add(model);
    const slot = { id: data.id, name: data.name, pad, model, taken: false, cool: 0, x: 26.2, z: data.z };
    armory.slots.push(slot);
    return slot;
  }
  rackData.forEach(makeSlot);

  /* ---- AN EMPTY BRACKET IS THE RECEIPT (PRISON_RACK_EMPTIES) ---------------
     OWNER: "when I take a gun it turns green under it, instead of just removing
     the gun from the wall as it should do."

     He is describing a UI tell standing in for a physical fact. The rifle stayed
     bolted to the wall after you took it, shrunk by 8% (invisible at rack
     distance) with a green pad glowing under it — a status LED explaining a
     thing the world could simply have shown by not having the rifle there any
     more. Two wrong readings fall out of it: the rack still looks fully stocked
     after you have cleared it, and green — the colour every door lamp in this
     room uses for OPEN — reads as "available" on the one gun that is gone.

     The gun leaves the wall. The pad goes DARK, because an unlit bracket is what
     an empty bracket looks like, and the lit ones now genuinely mean "there is a
     weapon here". Flag false = the old shrink-and-glow, byte for byte. */
  function refreshSlotVisual(slot) {
    // weapon slots read ownership off the weapon roster; an ITEM slot (the
    // demolition crate) owns its own `taken` — items live in the bag, and the
    // bag emptying (a charge SPENT) must not restock the crate mid-run.
    const owned = slot.item ? !!slot.taken : !!(CBZ.hasWeapon && CBZ.hasWeapon(slot.id));
    if (!slot.item) slot.taken = owned;
    if (CBZ.CONFIG.PRISON_RACK_EMPTIES === false) {
      slot.pad.material.color.setHex(owned ? 0x254f35 : 0x11161c);
      slot.pad.material.emissive.setHex(owned ? 0x0b3b1b : 0x080b10);
      slot.model.visible = true;
      slot.model.scale.setScalar(rackScale(slot.id) * (owned ? 0.92 : 1));
      return;
    }
    slot.model.visible = !owned;
    slot.model.scale.setScalar(rackScale(slot.id));
    slot.pad.material.color.setHex(owned ? 0x0b0e12 : 0x11161c);
    slot.pad.material.emissive.setHex(owned ? 0x000000 : 0x080b10);
  }

  function pickupSlot(slot) {
    if (slot.item) {
      // an ITEM slot: a COUNT into the mode's bag (systems/economy.js
      // itemStore — g.inventory here, g.cityInv in a city), never a weapon
      // unlock. Stocked once; the crate refills with the rack on a new run.
      if (slot.taken) return;
      const S = CBZ.econ && CBZ.econ.itemStore ? CBZ.econ.itemStore() : null;
      if (!S) return;
      S.add(slot.item, slot.grant || 1);
      slot.taken = true;
      refreshSlotVisual(slot);
      CBZ.sfx("pickup");
      if (CBZ.pickupNote) { try { CBZ.pickupNote(slot.name + " ×" + (slot.grant || 1), { rare: true }); } catch (e) {} }
      else tellHint("Took " + (slot.grant || 1) + " charges.", 2.2);
      return;
    }
    const owned = CBZ.hasWeapon && CBZ.hasWeapon(slot.id);
    if (owned && CBZ.currentWeaponId === slot.id) return;
    const first = owned ? false : (CBZ.unlockWeapon && CBZ.unlockWeapon(slot.id, { select: true }));
    if (owned && CBZ.setCurrentWeapon) CBZ.setCurrentWeapon(slot.id);
    refreshSlotVisual(slot);
    CBZ.sfx(first ? "pickup" : "equip");
    // THE QUIET PICKUP NOTE, not a shout. systems/hud.js:130-151 records the
    // owner hating "LUXURY WATCH in red huge on screen"; a rifle off a rack is
    // the same event. The boxed hotbar chip lighting up IS "equipped", so that
    // half of the line is deleted outright.
    if (CBZ.pickupNote) { try { CBZ.pickupNote(slot.name, { rare: true }); } catch (e) {} }
    // (fallback only — pickupNote owns this normally.) "Q/wheel" is a keyboard
    // and a mouse; a thumb has the swap button, which the hotbar already shows.
    else tellHint((first ? "Picked up " : "Equipped ") + slot.name +
      ".", 1.8);
  }

  // ==================================================================
  //  RULE (b): THE BEST-MADE ROOM IN THE GAME
  // ==================================================================
  // Everything below is DRESSING: no colliders, no userData, cast:false on
  // the smalls, so core/batch.js folds the opaque half into the existing
  // static merge. The transparent/emissive pieces (10 of them) are the only
  // ones that cost a draw call, and they are the ones doing the pulling.
  const inner = { gate: null, leaf: null, lamp: null, collider: null, open: false, t: 0, saw: 0, sawMsg: 0 };

  /* ---- A PIECE OF FURNITURE IS ONE COLLIDER ------------------------------
     MEASURED (tools/visual-presets/prison-rooms.mjs, baseline
     artifacts/visual-comparisons/prison-rooms-audit): this room was 221 props,
     88 solid, 8 used and 125 DEAD in 140 m2 — the worst dead COUNT in the
     compound. But the top of that list is not decoration, it is the
     FURNITURE: the sniper's plinth (1.026 m3), the heavy rack's backboard
     (0.849), the workbench apron (0.624) and the bench top itself (0.288)
     were every one of them drawn with `{}` and no `solid`, so the best-made
     room in the game was a room you walked straight through.
     `unit()` puts ONE collider over a whole piece of furniture and everything
     standing on it. That is the honest physics — a bench is one bench, not
     eleven independent boxes — and it is what stops the vise, the stripped
     gun, the parts tray and the ammunition being filed as scenery.
     WHAT IT DELIBERATELY DOES NOT TOUCH: the five rack slots, the two gates,
     the cage panes, the lock ladder, the pads or any weapon model.
     tools/prison-polish-check.mjs measures those and they are the reason the
     room exists. Nor the rubber matting (3 cm — the floor's own surface, the
     same class as a painted line) or the luminaire housings and task strip
     (they are the light; rule (b)'s whole pull is that wash over the guns). */
  // PRISON_PROP_HONESTY_V1 (declared world/cellblock.js, which parses first)
  // is the one-line revert: off, and every collider added below goes away and
  // the room is walk-through dressing again exactly as it shipped.
  const HONEST = CBZ.CONFIG && CBZ.CONFIG.PRISON_PROP_HONESTY_V1 !== false;
  const unit = function (x0, z0, x1, z1, y1) {
    if (!HONEST) return null;
    const c = { minX: x0, maxX: x1, minZ: z0, maxZ: z1, y0: 0, y1: y1 };
    (CBZ.colliders || (CBZ.colliders = [])).push(c);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return c;
  };

  if (SPINE) {
    // (the two "luminaires" — a housing at 5.6 m, a translucent cone down to a
    // painted pool of light on the floor — are gone: the room has a ceiling
    // and real fittings now, and a visible light cone indoors is a stage prop)
    // task strip washing the rack backboard from just above it
    // (fixed to the 3.6 m ceiling — it hung 21 cm under it on nothing — and
    // on the lights-out circuit, like every other lamp in the building)
    addBox(27.50, 3.55, 1, 0.26, 0.10, 11.2, 0x2b313a, { cast: false });
    const taskLens = addBox(27.42, 3.475, 1, 0.10, 0.05, 11.0, 0xffe6b0, { emissive: 0xffb347, ei: 0.9, cast: false });
    if (CBZ.prisonDress && CBZ.prisonDress.fixture) CBZ.prisonDress.fixture(taskLens, 27.42, 1, 0xffe6b0, 0xffb347, 6, "room");

    // ---- rubber matting: a runner down the rack lane, a pad at the bench
    addBox(26.5, 0.075, 1, 2.0, 0.03, 11.4, 0x1b1e23, { cast: false });
    addBox(23.5, 0.075, 6.5, 3.4, 0.03, 1.6, 0x1b1e23, { cast: false });

    // ---- pegboard + hung tools, south wall over the bench
    addBox(23.5, 2.30, 7.66, 3.2, 1.70, 0.06, 0x2f3742, { cast: false });
    for (let i = 0; i < 9; i++) addBox(22.1 + i * 0.36, 1.62, 7.60, 0.05, 0.05, 0.10, 0x8b95a1, { cast: false });
    /* the tools on it, drawn as tools (they were nine boxes: a "wrench" was
       a 9 cm square stick with a bar on top, a "clamp" a 30 cm tile). Each
       hangs flat on the board off its peg, at its real size. */
    if (CBZ.prisonDress && CBZ.prisonDress.Paint) {
      const T = new CBZ.prisonDress.Paint(), FZ = 7.625, STEEL = 0x9aa3ad, DARK = 0x39424e;
      const flat = (x, y, w, h, col, rz, dz) => { const g = new THREE.BoxGeometry(w, h, 0.012); if (rz) g.rotateZ(rz); g.translate(x, y, FZ - 0.012 - (dz || 0)); T.add(g, col); };
      const ring = (x, y, r, t, col, arc) => T.add(new THREE.TorusGeometry(r, t, 5, 14, arc || Math.PI * 2).translate(x, y, FZ - 0.014), col);
      for (const k of [0, 1]) {                                                 // two combination wrenches
        const x = 22.2 + k * 0.12, L = 0.24 - k * 0.04;
        flat(x, 2.62, 0.024, L, STEEL);
        ring(x, 2.62 + L / 2 + 0.018, 0.02, 0.007, STEEL);
        ring(x, 2.62 - L / 2 - 0.016, 0.022, 0.007, STEEL, Math.PI * 1.4);
      }
      for (const s2 of [-1, 1]) {                                               // pliers: two red-gripped handles
        flat(22.95 + s2 * 0.022, 2.6, 0.022, 0.16, 0xa8322a, s2 * 0.12);
        flat(22.95 - s2 * 0.006, 2.745, 0.018, 0.08, 0x5a616a, -s2 * 0.1);
      }
      ring(22.95, 2.69, 0.012, 0.006, 0x5a616a);
      const hh = new THREE.CylinderGeometry(0.014, 0.017, 0.3, 10); hh.translate(23.6, 2.6, FZ - 0.03); T.add(hh, 0x8a6a45);   // hammer
      flat(23.6, 2.765, 0.13, 0.034, DARK, 0, 0.016);
      flat(23.66, 2.775, 0.03, 0.03, DARK, 0.5, 0.016);
      flat(24.3, 2.72, 0.022, 0.3, STEEL);                                      // F-clamp bar
      flat(24.36, 2.86, 0.12, 0.025, DARK); flat(24.36, 2.62, 0.12, 0.025, DARK);
      const sc = new THREE.CylinderGeometry(0.007, 0.007, 0.1, 6); sc.translate(24.41, 2.575, FZ - 0.02); T.add(sc, STEEL);
      const hd = new THREE.CylinderGeometry(0.014, 0.014, 0.07, 8); hd.translate(24.41, 2.51, FZ - 0.02); T.add(hd, 0x6e4a22);
      for (let i = 0; i < 3; i++) {                                             // screwdrivers on a rack
        const x = 24.85 + i * 0.07;
        const gr = new THREE.CylinderGeometry(0.014, 0.012, 0.1, 8); gr.translate(x, 2.84, FZ - 0.03); T.add(gr, [0xc9a227, 0xa8322a, 0x2f5d8a][i]);
        const sh = new THREE.CylinderGeometry(0.004, 0.004, 0.14, 6); sh.translate(x, 2.72, FZ - 0.03); T.add(sh, STEEL);
      }
      flat(24.92, 2.9, 0.24, 0.02, DARK, 0, 0.01);
      packMeshes(T.mesh(0, 0, 0));
    }

    // ---- the workbench, with a gun stripped down on it. A room reads as a
    // WORKED room when something on the table is mid-job, not when the table
    // is tidy.
    unit(21.90, 6.65, 25.10, 7.55, 1.30);   // the bench, and the job laid out on it
    addBox(23.5, 0.92, 7.10, 3.20, 0.10, 0.90, 0x6e4a22, {});                 // top
    addBox(23.5, 0.74, 7.10, 3.00, 0.26, 0.80, 0x3c2f22, { cast: false });    // apron / drawer bank
    addBox(22.10, 0.44, 7.10, 0.14, 0.86, 0.80, 0x39424e, { cast: false });   // legs
    addBox(24.90, 0.44, 7.10, 0.14, 0.86, 0.80, 0x39424e, { cast: false });
    /* THE JOB ON THE BENCH (2026-10-20). It was a "receiver", a "grip stub",
       a "slide" and a "magazine", four boxes, and a vise that was two more.
       Now: a real 4 in bench vise bolted through the top (swivel base, body,
       jaws with steel plates, the screw and its T-bar), and the room's own M4
       model (the one on the rack, weapons/appearances) laid on its side on a
       cleaning mat with a spare barrel beside it. */
    if (CBZ.armoryKit) {
      const AK = CBZ.armoryKit;
      const bin = AK.bin(), W = new AK.Pen(bin, AK.yawM(22.20, 0.97, 7.05, 0), true), VG = 0x2f4a6b, VS = 0x8b95a1;
      W.cyl(0, 0.012, 0, 0.075, 0.08, 0.024, VG, 18);                  // swivel base
      W.box(0, 0.06, 0, 0.11, 0.07, 0.15, VG);                          // body
      W.box(0, 0.115, -0.05, 0.12, 0.05, 0.04, VG);                     // fixed jaw
      W.box(0, 0.115, 0.045, 0.12, 0.05, 0.04, VG);                     // moving jaw
      for (const jz of [-0.029, 0.024]) W.box(0, 0.12, jz, 0.115, 0.04, 0.006, VS);   // the steel jaw plates
      W.cyl(0, 0.075, 0.12, 0.009, 0.009, 0.16, VS, 8, Math.PI / 2);    // the screw
      W.cyl(0, 0.075, 0.2, 0.006, 0.006, 0.17, VS, 8, 0, Math.PI / 2);  // T-bar handle
      for (const bx of [-0.09, 0.09]) W.cyl(bx, 0.006, 0, 0.012, 0.012, 0.012, VS, 6);   // bolt heads
      const MAT = new AK.Pen(bin, AK.yawM(23.35, 0.97, 7.05, 0), false);
      MAT.box(0, 0.003, 0, 1.0, 0.006, 0.4, 0x1f3a2c);                  // the cleaning mat
      packMeshes(bin.flush(ROOT));
      const gun = buildRackModel("carbine");
      gun.rotation.set(Math.PI / 2, Math.PI / 2, 0);                     // barrel along the bench, on its side
      gun.updateMatrixWorld(true);
      const gb = new THREE.Box3().setFromObject(gun);
      gun.position.set(23.30 - (gb.min.x + gb.max.x) / 2, 0.976 - gb.min.y, 7.0 - (gb.min.z + gb.max.z) / 2);
      ROOT.add(gun);
    }
    addBox(24.20, 0.99, 7.05, 0.34, 0.05, 0.26, 0x2f3742, { cast: false });   // parts tray
    for (let i = 0; i < 5; i++) {
      cyl(ROOT, 0.017, 0.048, mats.brass, 24.10 + (i % 3) * 0.09, 1.03, 6.98 + ((i / 3) | 0) * 0.09, Math.PI / 2, 0, 0);
    }
    addBox(24.62, 1.00, 7.10, 0.22, 0.06, 0.30, 0x9d2523, { cast: false });   // rag

    // ---- ammo shelving, north wall beside the cage
    unit(25.28, -5.75, 27.42, -5.05, 1.86);   // the shelving, and every can on it
    /* angle-post steel shelving and M2A1 cans (CBZ.armoryKit), where there
       were two planks on two boards and eight brown/green boxes. */
    if (CBZ.armoryKit) {
      const AK = CBZ.armoryKit, bin = AK.bin();
      const sh = AK.shelving(bin, 26.35, -5.42, 0, { len: 2.1, deep: 0.6, h: 1.84, n: 4 });
      for (let r = 0; r < 3; r++) {
        for (let i = 0; i < 6; i++) {
          if (r === 1 && i === 4) continue;                              // one drawn: the gap is the story
          AK.ammoCan(bin, 25.52 + i * 0.335, sh.tops[r], -5.42 + ((i + r) % 2 ? 0.08 : -0.08), 0);
        }
      }
      AK.ammoCan(bin, 25.6, sh.tops[3], -5.42, 0);                       // two high at the end of the top
      AK.ammoCan(bin, 25.6, sh.tops[3] + 0.2, -5.42, 0.04);
      packMeshes(bin.flush(ROOT));
    }

    /* ==================================================================
       THE ARMOUR (owner, 2026-10-20: "armor on people is very real, but
       armor in the armor room is not very real"). The three "plate
       carriers" here were Paint boxes: a box front, a box back, box straps.
       Now every piece of armour in this room IS the armour people wear:
       entities/combatkit.js's fitted carrier and entities/headwear.js's
       lids, harvested off the one human body by CBZ.armoryKit and put on
       real hardware at real size:
         - west wall, north of the door: three carriers hung by their drag
           handles on J-hooks, and over them a steel shelf of helmets;
         - the north-west corner: two dress-form mannequins in full kit;
         - south of the door: a floor rack of five riot shields;
         - the west wall's south run: a bank of eight gear lockers.
       ================================================================== */
    if (CBZ.armoryKit) {
      const AK = CBZ.armoryKit, bin = AK.bin(), E = Math.PI / 2;
      const TAC = { loadout: "swat" }, OLIVE = { loadout: "rifleman", nation: "veridia" };
      const BLACK_LID = { kind: "ballistic", variant: "swat", color: 0x1b1d1f };
      const OD_LID = { kind: "ballistic", color: 0x4c5135 };
      const RIOT = { kind: "riot", color: 0x14161b };
      AK.hungCarrier(bin, 19.25, 1.80, -1.40, E, TAC);
      AK.hungCarrier(bin, 19.25, 1.80, -2.30, E, TAC);
      AK.hungCarrier(bin, 19.25, 1.80, -3.20, E, OLIVE);
      // the helmet shelf over them: a 32 cm steel shelf on four gussets
      const SP = new AK.Pen(bin, null, true), SHC = 0x4a525c, SY = 2.12;
      SP.box(19.41, SY - 0.01, -2.30, 0.32, 0.02, 2.7, 0x5d6670);        // deck
      SP.box(19.565, SY - 0.03, -2.30, 0.012, 0.05, 2.7, SHC);            // front lip
      for (const gz of [-1.0, -1.85, -2.75, -3.6]) {
        SP.box(19.27, SY - 0.17, gz, 0.03, 0.3, 0.04, SHC);               // wall strip
        SP.bar([19.28, SY - 0.3, gz], [19.54, SY - 0.03, gz], 0.012, SHC, 6);   // the gusset's brace
      }
      AK.helmet(bin, 19.41, SY, -1.20, E, BLACK_LID);
      AK.helmet(bin, 19.41, SY, -1.88, E, BLACK_LID);
      AK.helmet(bin, 19.41, SY, -2.62, E, RIOT);
      AK.helmet(bin, 19.41, SY, -3.38, E, OD_LID);
      AK.mannequin(bin, 20.10, -4.95, 0, { loadout: "swat", helmet: BLACK_LID });
      AK.mannequin(bin, 21.00, -4.95, 0, { loadout: "rifleman", nation: "veridia", helmet: RIOT });
      const rk = AK.shieldRack(bin, 19.61, 2.60, E, 5);
      if (CBZ.colliders) CBZ.colliders.push({ minX: 19.25, maxX: 19.27 + rk.hz * 2, minZ: 2.60 - rk.hx, maxZ: 2.60 + rk.hx, rack: true, noBreach: true });
      AK.lockers(bin, 19.25 + 0.2335, 6.0, E, 8);
      packMeshes(bin.flush(ROOT));
    }

    // ==================================================================
    //  THE INNER CAGE — the second door, and the reason there is a ladder
    // ==================================================================
    // x 21.6..25.2, z -5.75..-2.2 (the room's own north wall is its back
    // wall), 3.0 tall. It is BARRED on the west and the front so it reads
    // from the doorway through the outer gate's bars: two locks deep, and
    // you can see the prize through both of them.
    const CX0 = 21.6, CX1 = 25.2, CZ0 = -5.75, CZ1 = -2.2, CH = 3.0;
    const GX0 = 22.55, GX1 = 24.25;      // the inner gate leaf spans this
    const CXM = (CX0 + CX1) / 2, CZM = (CZ0 + CZ1) / 2, CZD = CZ1 - CZ0;

    // Collider panes: one transparent box per barred face. Same trick as the
    // outer gate — the physics rect and the look are decoupled, so a barred
    // wall stops a body without being a slab.
    const pane = function (x, z, w, d) {
      const p = addBox(x, CH / 2, z, w, CH, d, 0x39424e, { solid: true });
      p.material.transparent = true;
      p.material.opacity = 0.05;
      p.material.depthWrite = false;
      p.castShadow = false;
      p.receiveShadow = false;
      return p;
    };
    pane(CX0, CZM, 0.12, CZD);                      // west face (barred)
    pane((CX0 + GX0) / 2, CZ1, GX0 - CX0, 0.12);    // front-left (barred)
    pane((GX1 + CX1) / 2, CZ1, CX1 - GX1, 0.12);    // front-right (barred)
    addBox(CX1, CH / 2, CZM, 0.14, CH, CZD, 0x39424e, { solid: true });  // east face: solid steel

    /* THE CAGE, REMADE (owner, 2026-09-29: bars that stay must "look
       correct and animate and work correctly"). A weapons cage is a real
       armory fitting and it keeps its bars — you see the prize through them
       — but they were square 10 cm sticks at 33-45 cm (an arm goes through
       that, and so does a rifle). Now the prison's one bar spec
       (CBZ.corridorKit.BARS): 25 mm round bars at 125 mm, flat straps every
       half metre, square-tube posts, channel rails, a bar roof. ONE mesh,
       and it casts. */
    const B = CK.BARS, BC = 0x39424e;
    const CP = new CK.Paint();
    const barsAlongZ = function (x, z0, z1) {
      const n = Math.max(2, Math.round((z1 - z0) / B.pitch));
      for (let k = 1; k < n; k++) CP.cyl(x, CH / 2, z0 + k * (z1 - z0) / n, B.r, CH - 0.2, BC, 8);
      for (let k = 1; k < 6; k++) CP.box(x, 0.1 + k * (CH - 0.2) / 6, (z0 + z1) / 2, B.strapT, B.strap, z1 - z0, BC);
      CP.box(x, 0.05, (z0 + z1) / 2, 0.06, 0.1, z1 - z0, BC);
      CP.box(x, CH - 0.05, (z0 + z1) / 2, 0.06, 0.1, z1 - z0, BC);
    };
    const barsAlongX = function (z, x0, x1) {
      const n = Math.max(2, Math.round((x1 - x0) / B.pitch));
      for (let k = 1; k < n; k++) CP.cyl(x0 + k * (x1 - x0) / n, CH / 2, z, B.r, CH - 0.2, BC, 8);
      for (let k = 1; k < 6; k++) CP.box((x0 + x1) / 2, 0.1 + k * (CH - 0.2) / 6, z, x1 - x0, B.strap, B.strapT, BC);
      CP.box((x0 + x1) / 2, 0.05, z, x1 - x0, 0.1, 0.06, BC);
      CP.box((x0 + x1) / 2, CH - 0.05, z, x1 - x0, 0.1, 0.06, BC);
    };
    barsAlongZ(CX0, CZ0 + 0.1, CZ1);                  // west face
    barsAlongX(CZ1, CX0, GX0 - 0.06);                 // front, either side of the gate
    barsAlongX(CZ1, GX1 + 0.06, CX1);
    for (const p of [[CX0, CZ1], [CX1, CZ1], [CX0, CZ0 + 0.1], [CX1, CZ0 + 0.1], [GX0 - 0.03, CZ1], [GX1 + 0.03, CZ1]])
      CP.box(p[0], CH / 2, p[1], 0.08, CH, 0.08, BC);                                // square-tube posts
    // the roof: bars across on flat straps
    for (let x = CX0 + 0.2; x < CX1 - 0.1; x += B.pitch * 2) CP.cyl(x, CH + 0.02, CZM, B.r, CZD, BC, 8, Math.PI / 2);
    for (let k = 0; k < 4; k++) CP.box(CXM, CH + 0.02, CZ0 + 0.4 + k * (CZD - 0.8) / 3, CX1 - CX0, B.strapT, B.strap, BC);
    packMeshes(CP.mesh(ROOT, true));

    // the swinging leaf, on the kit's barred leaf; a padlock on a hasp
    // instead of the kit's lock box, because the saw is cutting a PADLOCK.
    const pivot = new THREE.Group();
    pivot.position.set(GX0, 0, CZ1);
    pivot.userData.mover = true;
    ROOT.add(pivot);
    const GW = GX1 - GX0;
    const leaf2 = CK.barLeaf({ color: BC })(pivot, GW, CH - 0.06, 1, 0);
    {
      const PL = new CK.Paint();
      PL.box(GW - 0.04, 1.42, 0.07, 0.1, 0.05, 0.02, 0x8b95a1);                         // the hasp
      PL.box(GW - 0.04, 1.3, 0.085, 0.07, 0.085, 0.03, 0x6e6a5e);                         // padlock body
      PL.add(new THREE.TorusGeometry(0.022, 0.006, 6, 12, Math.PI).translate(GW - 0.04, 1.345, 0.085), 0x9aa2aa);   // shackle
      packMeshes(PL.mesh(pivot, true));
    }
    const cageLamp = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.006, 12).rotateX(Math.PI / 2),
      new THREE.MeshLambertMaterial({ color: 0xffb347, emissive: 0xff7a1a, emissiveIntensity: 1.0 }));
    cageLamp.position.set(GW - 0.1, 1.2, 0.053);
    pivot.add(cageLamp);

    inner.gate = pivot;
    inner.leaf = leaf2;
    inner.lamp = cageLamp;
    inner.collider = { minX: GX0, maxX: GX1, minZ: CZ1 - 0.09, maxZ: CZ1 + 0.09, ref: leaf2, y0: 0, y1: CH, door: true };
    if (CBZ.colliderAdd) CBZ.colliderAdd(inner.collider);
    else { CBZ.colliders.push(inner.collider); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
    inner._colIn = true;

    // ---- what is actually IN the cage. Rule (c): a CATEGORY, not a number.
    // The rack gives you a sidearm, a pump, a carbine, an SMG and a taser —
    // every one of them a ~50 m gun in a yard the towers watch from 40 m up.
    // The cage gives you REACH, which is a different game.
    // the plinth is furniture: one collider over it, its cap and the two
    // cradle posts. The slot's own pickup point is (23.40, -3.30), a metre
    // clear of it, so the prize does not get walled off by its own stand.
    unit(22.40, -4.98, 24.40, -4.02, 1.10);
    addBox(23.40, 0.32, -4.50, 1.90, 0.60, 0.90, 0x2b313a, {});               // plinth
    addBox(23.40, 0.64, -4.50, 2.02, 0.06, 1.02, 0x39424e, { cast: false });  // plinth cap
    // cradle posts, set where the rifle ACTUALLY lies: the sniper model runs
    // local z -1.32..0.50 and is yawed 90°, so at scale 1.05 about x=23.40 its
    // body spans 22.01..23.93 — a post at 24.1 would have been holding air.
    addBox(22.45, 0.86, -4.50, 0.10, 0.40, 0.16, 0x48515c, { cast: false });
    addBox(23.60, 0.86, -4.50, 0.10, 0.40, 0.16, 0x48515c, { cast: false });
    const cagePad = addBox(23.40, 0.30, -4.02, 0.60, 0.11, 0.05, 0x202833, { cast: false, emissive: 0x080b10, ei: 0.5 });
    const cageGun = buildRackModel("sniper");
    cageGun.userData.dynamic = true;
    cageGun.rotation.set(0.04, Math.PI / 2, 0);   // broadside to the gate: the readable silhouette
    cageGun.position.set(23.40, 1.06, -4.50);
    ROOT.add(cageGun);
    armory.slots.push({
      id: "sniper", name: "BOLT SNIPER", pad: cagePad, model: cageGun,
      taken: false, cool: 0, x: 23.40, z: -3.30, gated: true,
    });
    // ---- THE REST OF THE CATEGORICAL TIER (PRISON_ARMORY_FULL_RACK) --------
    // A wall rack on the cage's one SOLID face (x=25.2), so the three heaviest
    // things in the game hang broadside to the gate and read through both sets
    // of bars beside the rifle on its plinth. Guns lie along Z at x≈24.55,
    // clear of the plinth (z -4.95..-4.05) and inside the cage (z -5.75..-2.2).
    if (FULL) {
      const HX = 24.55, HZ = -3.10;
      /* a steel-framed pegboard panel on the cage's solid face (it was a
         20 cm brown block): hardboard in a square-tube frame, and every gun
         on two rubber-sleeved hook arms instead of a slab "bracket" */
      if (HONEST) unit(24.88, HZ - 0.81, 25.13, HZ + 0.81, 3.0);
      const HB = CBZ.armoryKit ? CBZ.armoryKit.bin() : null;
      const HP = HB ? new CBZ.armoryKit.Pen(HB, null, true) : null;
      if (HP) {
        HP.box(25.10, 1.66, HZ, 0.008, 2.56, 1.56, 0x3f444b);                         // the board
        if (!isPhone) {
          for (let gy = 0.5; gy < 2.92; gy += 0.1) for (let gz = -0.7; gz <= 0.71; gz += 0.1)
            if ((Math.round(gy * 10) + Math.round(gz * 10)) % 2 === 0) HP.box(25.095, gy, HZ + gz, 0.002, 0.012, 0.012, 0x1d2024);   // pegholes
        }
        for (const e of [-1, 1]) HP.box(25.08, 1.66, HZ + e * 0.79, 0.04, 2.62, 0.04, 0x2b313a);   // frame stiles
        for (const yy of [0.35, 2.97]) HP.box(25.08, yy, HZ, 0.04, 0.04, 1.62, 0x2b313a);        // rails
      } else addBox(24.98, 1.66, HZ, 0.20, 2.62, 1.62, 0x3c2f22, { cast: false });
      const heavy = [
        { id: "lmg", y: 2.42, name: "M249 LMG" },
        { id: "bazooka", y: 1.62, name: "RPG LAUNCHER" },
        { id: "glauncher", y: 0.82, name: "40MM LAUNCHER" },
      ];
      for (let i = 0; i < heavy.length; i++) {
        const h = heavy[i];
        if (HP) for (const e of [-0.42, 0.42]) {                                       // two padded hook arms
          HP.bar([25.09, h.y - 0.16, HZ + e], [24.50, h.y - 0.10, HZ + e], 0.009, 0x2b313a, 6);
          HP.bar([24.50, h.y - 0.10, HZ + e], [24.47, h.y - 0.01, HZ + e], 0.011, 0x14161a, 6);
          HP.cyl(24.80, h.y - 0.13, HZ + e, 0.016, 0.016, 0.5, 0x14161a, 8, 0, Math.PI / 2 - 0.1);   // rubber sleeve
        } else addBox(24.74, h.y - 0.20, HZ, 0.44, 0.08, 1.30, 0x14181d, { cast: false });
        const pad = addBox(24.90, h.y - 0.44, HZ, 0.10, 0.09, 1.30, 0x202833, { cast: false, emissive: 0x080b10, ei: 0.5 });
        const model = buildRackModel(h.id);
        model.userData.dynamic = true;
        model.position.set(HX, h.y, HZ + 0.40);
        ROOT.add(model);
        armory.slots.push({
          id: h.id, name: h.name, pad: pad, model: model,
          taken: false, cool: 0, x: 23.90, z: HZ, gated: true,
        });
      }
      if (HB) packMeshes(HB.flush(ROOT));
    }
    // ammunition for it, because a locked rifle with no rounds is a prop
    // (a wooden munitions crate and two M2A1 cans on it; they were two boxes
    // with four brass pegs standing on the lid)
    unit(24.24, -5.14, 25.0, -4.58, 0.7);
    if (CBZ.armoryKit) {
      const AK = CBZ.armoryKit, CB = AK.bin();
      const top = AK.crate(CB, 24.62, 0, -4.86, 0, 0.72, 0.44, 0.52).top;
      AK.ammoCan(CB, 24.45, top, -4.88, 0.1);
      AK.ammoCan(CB, 24.80, top, -4.82, -0.15);
      AK.crate(CB, 22.15, 0, -3.30, 0, 0.72, 0.56, 0.52, 0x3a4129);      // the demolition crate (below)
      packMeshes(CB.flush(ROOT));
    } else {
      addBox(24.62, 0.22, -4.86, 0.72, 0.44, 0.52, 0x3f4a33, {});
      addBox(22.15, 0.29, -3.30, 0.72, 0.58, 0.52, 0x2e3328, {});
    }
    // ---- THE DEMOLITION CRATE. world/door.js has promised for a week that
    // the yard door's 5 lb price is paid with "a charge you had to steal from
    // the armory", and adminwing.js offers "or 5 lb of C4" on three of its
    // locks — while no C4 existed anywhere in the pen. This is that charge:
    // an ITEM slot (a count into the bag via systems/economy.js itemStore,
    // not a weapon unlock), behind the same two cage routes as the rifle.
    // Three bricks: one for the yard door with two to decide with — the
    // 7 lb control console needs a pair set together (det cord adds).
    unit(21.77, -3.58, 22.53, -3.02, 0.62);   // the olive crate (drawn with the ammo above)
    const c4Pad = addBox(22.15, 0.30, -2.80, 0.60, 0.11, 0.05, 0x202833, { cast: false, emissive: 0x080b10, ei: 0.5 });
    const c4Disp = new THREE.Group();
    for (let i = 0; i < 3; i++) {
      const brick = CBZ.cityC4Mesh ? CBZ.cityC4Mesh()
        : new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.1, 0.24), new THREE.MeshLambertMaterial({ color: 0x2e3328 }));
      brick.position.set((i - 1) * 0.06, 0.62 + i * 0.12, (i - 1) * 0.04);
      brick.rotation.y = -0.4 + i * 0.45;
      c4Disp.add(brick);
    }
    c4Disp.position.set(22.15, 0, -3.30);
    c4Disp.userData.dynamic = true;
    ROOT.add(c4Disp);
    armory.slots.push({
      id: "c4", name: "C4 CHARGES", item: "C4 Charge", grant: 3,
      pad: c4Pad, model: c4Disp, taken: false, cool: 0, x: 22.15, z: -2.80, gated: true,
    });
    // a warm shrine light so the prize reads from outside two sets of bars
    // (bolted up under the cage's roof bars — it floated 9 cm below them —
    // and on the lights-out circuit)
    addBox(23.40, 2.93, -4.50, 0.34, 0.14, 0.90, 0x2b313a, { cast: false });
    const shrine = addBox(23.40, 2.835, -4.50, 0.28, 0.05, 0.76, 0xffe6b0, { emissive: 0xffb347, ei: 1.0, cast: false });
    if (CBZ.prisonDress && CBZ.prisonDress.fixture) CBZ.prisonDress.fixture(shrine, 23.40, -4.50, 0xffe6b0, 0xffb347, 3.5, "room");
    // a painted caution line across the cage mouth, flush on the slab
    addBox(23.40, 0.062, -1.55, 3.60, 0.006, 0.1, 0xb89a2a, { cast: false });
  }

  function innerColSet(on) {
    if (!inner.collider) return;
    if (on) {
      if (inner._colIn) return;
      if (CBZ.colliderAdd) CBZ.colliderAdd(inner.collider);
      else { if (CBZ.colliders.indexOf(inner.collider) === -1) { CBZ.colliders.push(inner.collider); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
      inner._colIn = true;
    } else {
      if (!inner._colIn) return;
      if (CBZ.colliderRemove) CBZ.colliderRemove(inner.collider);
      else { const i = CBZ.colliders.indexOf(inner.collider); if (i >= 0) { CBZ.colliders.splice(i, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
      inner._colIn = false;
    }
  }
  inner.setOpen = function (v, quiet) {
    if (!inner.gate) return false;
    v = !!v;
    if (v === inner.open) return v;
    inner.open = v;
    if (v) {
      // solid until the leaf has swung 40% clear (the tick below), like every door
      if (inner.lamp) { inner.lamp.material.color.setHex(0x39ff88); inner.lamp.material.emissive.setHex(0x14c258); }
      if (CBZ.prisonPromptClear) CBZ.prisonPromptClear("gunroom-cage");
    } else {
      inner.saw = 0;          // the leaf swings home in the tick below
      innerColSet(true);
      if (inner.lamp) { inner.lamp.material.color.setHex(0xffb347); inner.lamp.material.emissive.setHex(0xff7a1a); }
    }
    if (!quiet) {
      if (v) CBZ.sfx("key");
      CBZ.sfx(v ? "door_open" : "door_close");
    }
    return v;
  };

  /* ---- ONE OWNER FOR THE OUTER GATE'S STATE -------------------------------
     The tick below used to inline the open — flip the flag, splice the
     collider, paint the lamp, ring the cue — as five statements inside an
     `if (L.open)`. That is precisely why this door had no close: the verb
     existed only as a branch. Same five statements, named, and they now run
     BOTH ways. systems/state.js's reset calls armory.reset(). */
  armory.solid = function (on) {
    on = !!on;
    if (on === armory._colIn) return;
    if (on) {
      if (CBZ.colliderAdd) CBZ.colliderAdd(armory.collider);
      else { const i = CBZ.colliders.indexOf(armory.collider); if (i < 0) { CBZ.colliders.push(armory.collider); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
    } else {
      if (CBZ.colliderRemove) CBZ.colliderRemove(armory.collider);
      else { const i = CBZ.colliders.indexOf(armory.collider); if (i >= 0) { CBZ.colliders.splice(i, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); } }
    }
    armory._colIn = on;
    const L = CBZ.losBlockers, sl = armory.slab;
    if (L && sl) { const li = L.indexOf(sl); if (on && li < 0) L.push(sl); else if (!on && li >= 0) L.splice(li, 1); }
  };
  armory.setOpen = function (v, quiet) {
    v = !!v;
    if (v === armory.open) return v;
    armory.open = v;
    if (!v) armory.solid(true);            // shut is solid at once; open clears as it swings (tick)
    armory.lamp.material.color.setHex(v ? 0x39ff88 : 0xff3b3b);
    armory.lamp.material.emissive.setHex(v ? 0x14c258 : 0xff0000);
    if (!quiet && CBZ.sfx) CBZ.sfx(v ? "door_open" : "door_close");
    return v;
  };
  // a new run: shut, home, red (systems/state.js calls this)
  armory.reset = function () {
    armory.open = false; armory.t = 0; armory.set.set(0);
    armory.solid(true);
    armory.lamp.material.color.setHex(0xff3b3b); armory.lamp.material.emissive.setHex(0xff0000);
  };

  armory.inner = inner;
  // The contract the rest of the game may hold on the second door. Anything
  // that earns the right to open it (a scripted beat, a warden's death, a
  // future loyalty tier) calls setOpen(true) and nothing else.
  CBZ.gunroomInner = inner;

  armory.resetSlots = function () {
    // a new run restocks the crate exactly as it re-arms the rack (the bag it
    // fed, g.inventory, was reset by the same state.js pass that calls this)
    armory.slots.forEach((slot) => { slot.cool = 0; if (slot.item) slot.taken = false; refreshSlotVisual(slot); });
    // state.js resets the OUTER gate through this same hook (it calls
    // a.resetSlots() at the end of its armory block), so the inner cage rides
    // the existing seam and systems/state.js needs no edit at all.
    inner.setOpen(false, true);
    inner.t = 0; if (inner.gate) inner.gate.rotation.y = 0;   // a reset snaps home (behind the fade)
    inner.sawMsg = 0; inner.heard = false;
  };

  // the incidental contraband. It used to sit at (24,1) — dead centre of the
  // sightline through the door, i.e. the first thing you saw when you looked
  // into the GUN room was a stack of cigarettes. Same three stashes, same
  // values, now tucked along the side wall where they belong.
  const PACKS = SPINE
    ? [[20.3, 3.4, 20], [20.3, 5.2, 15], [20.3, 7.0, 15]]
    : [[24, 1, 20], [24, 4, 15], [24, -2, 15]];
  if (CBZ.addPack) PACKS.forEach((p) => CBZ.addPack(p[0], p[1], p[2]));

  // key-gated opening + rack pickups
  CBZ.onUpdate(41, function (dt) {
    // Register with the lock ledger LAZILY: index.html loads this file at :447
    // and city/loyalty.js at :925, so CBZ.cityLockRegister does not exist at
    // this module's parse time. Doing it on the first tick costs one boolean.
    if (!armory._lockReg && CBZ.cityLockRegister) {
      armory._lockReg = true;
      CBZ.cityLockRegister("prison-armory");
      if (inner.gate) CBZ.cityLockRegister("prison-armory-cage");
    }
    /* THE LEAF TRAVELS BOTH WAYS. This ramp used to live inside the "already
       open" branch and only ever counted UP, so a gate that closed would have
       stayed drawn in its pocket six metres overhead. Same 1.6 rate, same
       authored rate, one direction added; the leaf SWINGS now. */
    {
      const want = armory.open ? 1 : 0;
      if (armory.t !== want) {
        const step = dt * 1.6;
        armory.t = want > armory.t ? Math.min(want, armory.t + step) : Math.max(want, armory.t - step);
        armory.set.set(armory.t);
        // solid until the leaf has swung 40% clear (it used to vanish from
        // the physics the frame the reader went green)
        if (armory.open && armory.t >= 0.4) armory.solid(false);
      }
    }
    /* THE CAGE LEAF SWINGS WHATEVER THE OUTER DOOR IS DOING. It used to swing
       only inside the "armory fully open" branch, so a cage unlocked with the
       armory door pulled shut behind you went see-through (collider gone, leaf
       still across the mouth). Both ways at 1.9, solid until 40% clear. */
    if (inner.gate) {
      const want = inner.open ? 1 : 0;
      if (inner.t !== want) {
        const step = dt * 1.9;
        inner.t = want > inner.t ? Math.min(want, inner.t + step) : Math.max(want, inner.t - step);
        inner.gate.rotation.y = -inner.t * Math.PI / 2;   // swings out into the room, square to the front
        if (inner.open && inner.t >= 0.4 && inner._colIn) innerColSet(false);
      }
    }
    if (!armory.open) {
      const dx = CBZ.player.pos.x - 19, dz = CBZ.player.pos.z - 1;
      // LAW 3 (systems/interactions.js): a gate the player shut himself is not
      // re-opened by the fact that he is still standing on its reader.
      const latched = !!(CBZ.prisonDoorLatched && CBZ.prisonDoorLatched("prison-armory"));
      const near = dx * dx + dz * dz < 14 && !latched;
      if (near) {
        /* §THE ORIGINAL GUN ROOM, MIGRATED TO THE SHARED LOCK.
           OWNER (the keycard story, CLAUDE.md LAW 1): "the jail is dumb but I
           ran to get the keycard relentlessly… that's what makes it a game."
           THIS is the door he ran for, and it is the archetype the loyalty
           ledger's lock was written from — so it adopts the law rather than
           staying the one special case that inspired it.

           The KEYCARD STILL WINS. `have` is the file's own original condition,
           byte-for-byte, and the lock returns immediately on it — a key is a
           key and no amount of power takes that away.

           What the lock adds here is now only the POLICE route (the uniform
           the door would believe) — `power:false` since 2026-08-05 declines
           the crew-strong-enough-to-take-it route, per the owner's call at the
           top of this file. That was always the honest answer in the prison
           anyway: in here you have no people, so the ledger route was
           unreachable while still quoting a cash price at the player. The key
           is the way, which is exactly the story. */
        const have = !!(CBZ.game.hasKey || (CBZ.prisonStaffKey ? CBZ.prisonStaffKey() : CBZ.game.role === "cop"));
        const L = CBZ.cityLock
          ? CBZ.cityLock({ id: "prison-armory", verb: "press", label: "The armory door", have: have, keys: ["Keycard"], orgs: ["police"], power: LOCK_POWER })
          : { open: have, line: "The armory door needs a Keycard." };
        if (L.open) {
          armory.setOpen(true);
          // the cage swinging open in front of you is the line (the
          // narration that used to caption it is deleted).
        } else {
          // KEPT, and it is the one hint in this file that earns its place: a
          // locked door's REASON is not visible from outside it, and this is
          // the whole keycard gradient the owner ran the jail hundreds of times
          // for (doctrine LAW 1). Declared on the audit so the number is honest.
          CBZ.flashHint(L.line || "The armory door needs a Keycard.", 1.4);
        }
      }
    } else if (armory.t >= 1) {   // still travelling = the room is not open yet
      // ---- THE SECOND DOOR ------------------------------------------------
      // Only live once you are actually inside the armory, which is what makes
      // it a LADDER and not two locks on the same threshold.
      if (inner.gate) {
        if (!inner.open) {
          // stand-off point is just OUTSIDE the cage mouth (23.40, -1.55) —
          // the same shape as the outer door's own proximity test
          const ix = CBZ.player.pos.x - 23.40, iz = CBZ.player.pos.z + 1.55;
          const nearCage = ix * ix + iz * iz < 5.3;
          if (nearCage) {
            const econ = CBZ.econ;
            const keyed = !!(econ && econ.hasItem && econ.hasItem("Gun-Room Key"));
            const L = CBZ.cityLock
              ? CBZ.cityLock({ id: "prison-armory-cage", verb: "press", label: "The inner cage", have: keyed, keys: ["Gun-Room Key"], power: LOCK_POWER })
              : { open: keyed, line: "" };
            // LAW 3 again: the key still works, it just does not work BY
            // ITSELF on a cage you deliberately shut and are still stood at.
            const latched = !!(CBZ.prisonDoorLatched && CBZ.prisonDoorLatched("prison-armory-cage"));
            if (L.open && !latched) {
              inner.setOpen(true);
              // the lock turning and the door opening say both halves of this.
            } else if (!L.open) {
              // ROUTE TWO — graft. A hacksaw blade is the only item in the
              // prison's tool list that had never had a verb; it has one now,
              // and it is what makes the yard crates serve this door.
              const saw = !!(econ && econ.hasItem && econ.hasItem("Hacksaw Blade"));
              const pressing = !!(CBZ.keys && CBZ.keys["e"]);
              // "[E]" is unactionable on a touchscreen; systems/interactions.js
              // owns the shared prison pill band, so adopt it if it is there.
              // Degrade-safe: with no touch layer this is a no-op and the
              // polled key above is still the whole interaction.
              // "Saw", held, over the padlocked leaf. The cage is the noun.
              // The saw's progress is the hairline on this pill, over the
              // padlock: the time is the play here (six loud seconds in the
              // armoury), so it gets a readout, on the lock, not the HUD.
              const reach = saw && (!CBZ.prisonPrompt || CBZ.prisonPrompt("gunroom-cage", "e", "Saw", { at: { x: 23.40, y: 1.55, z: -1.55 }, hold: true, prog: inner.saw / 6, skip: [inner.collider] }));
              if (!saw && CBZ.prisonPromptClear) CBZ.prisonPromptClear("gunroom-cage");
              if (reach && pressing) {
                inner.saw += dt;
                if (CBZ.shake && inner.saw % 0.5 < dt) CBZ.shake(0.03);
                // SIX LOUD SECONDS, AND THE WING HEARS THEM. Steel on steel
                // carries out of the gun room: every stroke rings from the
                // padlock, and any officer in earshot comes to look. The
                // first one to hear it makes it a crime.
                if (inner.saw % 0.8 < dt) {
                  if (CBZ.worldSfx) { try { CBZ.worldSfx("shell", 23.40, -1.55, { y: 1.5, ref: 9, volume: 0.6, gap: 0.3 }); } catch (e) {} }
                  const gl = CBZ.guards || [];
                  let heard = false;
                  for (let k = 0; k < gl.length; k++) {
                    const q = gl[k];
                    if (!q || !q.group || q.dead || q.ko > 0 || q.asleep || q.tied) continue;
                    const hx = q.group.position.x - 23.40, hz = q.group.position.z + 1.55;
                    if (hx * hx + hz * hz > 18 * 18) continue;
                    q.investigate = { x: CBZ.player.pos.x, z: CBZ.player.pos.z, t: 14, scan: 0, type: "noise" };
                    q.alert = Math.max(q.alert || 0, 0.7);
                    heard = true;
                  }
                  if (heard && !inner.heard) {
                    inner.heard = true;
                    if (CBZ.reportCrime) { try { CBZ.reportCrime(30, { type: "steal" }); } catch (e) {} }
                    if (CBZ.addHeat) { try { CBZ.addHeat(15); } catch (e) {} }
                  }
                }
                if (inner.saw >= 6) {
                  if (econ && econ.takeItem) econ.takeItem("Hacksaw Blade");   // the blade snaps
                  // THE BLADE IS GONE BUT THE PADLOCK IS TOO. Remembered
                  // because the close verb asks "would you have been allowed
                  // to open this" — and a man who cut the shackle off is
                  // allowed, for the rest of the run, with nothing in his bag.
                  inner.sawed = true;
                  inner.setOpen(true);
                  // the shackle falling off the hasp is the event.
                }
              } else {
                inner.saw = Math.max(0, inner.saw - dt * 2);
                if (inner.sawMsg <= 0) {
                  inner.sawMsg = 1.6;
                  // The hand-written line WINS over `L.line` here (it used to
                  // be the fallback). The lock can only name routes it was
                  // told about, and the cage's second route is a hacksaw —
                  // which is not a key, an org or a power rung, so no
                  // generated sentence can ever mention it. This one does, in
                  // fewer characters than the ledger's used to take.
                  // "[E]" names a key an iPad does not have, and the pill
                  // raised above already says "Saw the padlock" in words —
                  // so on touch the sentence keeps the FACT and drops the
                  // instruction, exactly as crates.js/prisondrops.js do.
                  // The instruction is on the padlock now (the prompt above);
                  // the sentence keeps only the fact.
                  tellHint("Padlocked.", 1.5);
                }
              }
            }
          } else {
            inner.saw = Math.max(0, inner.saw - dt * 2);
            if (CBZ.prisonPromptClear) CBZ.prisonPromptClear("gunroom-cage");
          }
          if (inner.sawMsg > 0) inner.sawMsg -= dt;
        }
      }

      // shared gate: at most one rack pickup every ~0.35s, so walking past a
      // row of weapons collects them one-at-a-time instead of all at once
      // (which used to fire a burst of swap sounds).
      armory._pickCD = Math.max(0, (armory._pickCD || 0) - dt);
      let best = null, bestD = 5.2;
      for (const slot of armory.slots) {
        slot.cool = Math.max(0, slot.cool - dt);
        // a caged slot is not on offer until its own door is open — the
        // pickup radius alone would otherwise reach straight through the bars
        if (slot.gated && !inner.open) continue;
        // Only AUTO-COLLECT weapons you don't own yet. Standing on a rack you
        // already own must NOT keep re-equipping it — that was overriding the
        // Q / scroll weapon switch every frame (switch, then snap back).
        // (an emptied ITEM slot is out of the running the same way)
        if (slot.item ? slot.taken : (CBZ.hasWeapon && CBZ.hasWeapon(slot.id))) continue;
        const dx = CBZ.player.pos.x - slot.x, dz = CBZ.player.pos.z - slot.z;
        const d2 = dx * dx + dz * dz;
        if (d2 < bestD && slot.cool <= 0) { best = slot; bestD = d2; }
      }
      if (best && armory._pickCD <= 0 && !best._taking) {
        best.cool = 1.2;
        armory._pickCD = 0.35;
        // TAKEN WITH A HAND (systems/verbs_pickup.js): the gun comes off the
        // bracket in the hand; it is yours on the grab frame
        const slot = best;
        slot._taking = true;
        const took = function () { slot._taking = false; pickupSlot(slot); };
        if (CBZ.verbs && CBZ.verbs.pickup) CBZ.verbs.pickup(CBZ.player, slot.model, { pose: "grip", keep: !slot.item, onTaken: took });
        else took();
      }
    }
  });

  /* RATCHET. `seeThrough` is the gun-room grammar's one hard invariant and is
     pinned at 1: a locked door you cannot see past is a wall, and a wall
     motivates nobody. `innerRoutes` and `gatedSlots` may only go UP; `bespoke`
     counts locks in this room that do NOT go through CBZ.cityLock (pinned 0). */
  CBZ.gunroomAudit = function () {
    let gated = 0;
    for (let i = 0; i < armory.slots.length; i++) if (armory.slots[i].gated) gated++;
    const m = armory.gate && armory.gate.material;
    return {
      spine: SPINE,
      seeThrough: (m && m.transparent && m.opacity < 0.2) ? 1 : 0,
      doors: inner.gate ? 2 : 1,
      innerRoutes: inner.gate ? 2 : 0,          // the Warden's key · a hacksaw blade
      bespoke: 0,
      rackSlots: armory.slots.length,
      gatedSlots: gated,
      // what actually SPAWNED, not what the table lists: entities/coins.js's
      // PRISON_GROUND_CIGS turns every addPack in the game into a no-op
      // (cigarettes are earned, not swept off a floor), and an audit that
      // reports three stashes nobody can pick up is a lie a later phase reads.
      cigPacks: PACKS.filter(function () { return !!(CBZ.CONFIG && CBZ.CONFIG.PRISON_GROUND_CIGS); }).length,
      outerOpen: !!armory.open,
      innerOpen: !!inner.open,
    };
  };

  // ---- ratchet declaration (see CBZ.prisonPromptAudit in interactions.js).
  // The saw pill adopts the prompt wave's contract; declaring the site here is
  // what lets its audit count us — an undeclared site is invisible to the
  // ratchet, which is the whole reason there is only one census array.
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push(
    { id: "gunroom-cage", act: "e", was: "hold [E] to saw the padlock" }
  );

  /* ---- AND A WAY TO SHUT THEM (systems/interactions.js's door registry) ----
     Two declarations, one per leaf of the ladder. Both credentials are the
     tick's own: the outer gate reads the Keycard (or the uniform), the inner
     cage wants the Warden's key — or the memory of the hacksaw that already
     beat it, since the blade snaps and a man who cut a padlock off does not
     lose the right to swing the gate he opened. `autoR` values are the square
     roots of this file's own proximity tests (14 and 5.3). */
  (CBZ._prisonDoorSpecs || (CBZ._prisonDoorSpecs = [])).push({
    id: "prison-armory", label: "the armory door", autoR: 3.75, keys: ["Keycard"],
    at: function () { return { x: 19, y: 2.0, z: 1 }; },
    pick: function () { return [gate]; },
    col: function () { return armory.collider; },
    isOpen: function () { return !!armory.open; },
    permanent: function () { return false; },
    canUse: function () { return !!(CBZ.game && (CBZ.game.hasKey || (CBZ.prisonStaffKey ? CBZ.prisonStaffKey() : CBZ.game.role === "cop"))); },
    set: function (v) { armory.setOpen(v); return armory.open === !!v; },
  });
  if (inner.gate) {
    (CBZ._prisonDoorSpecs || (CBZ._prisonDoorSpecs = [])).push({
      id: "prison-armory-cage", label: "the inner cage", autoR: 2.3,
      keys: function () { return inner.sawed ? null : ["Gun-Room Key"]; },
      // a blade in hand: the tick's "Saw" pill is the verb on the padlock
      beat: function () {
        const e = CBZ.econ;
        return !!(!inner.open && !inner.sawed && e && e.hasItem && e.hasItem("Hacksaw Blade") && !e.hasItem("Gun-Room Key"));
      },
      at: function () { return { x: 23.40, y: 1.4, z: -1.55 }; },
      pick: function () { return [inner.gate]; },
      col: function () { return inner.collider; },
      isOpen: function () { return !!inner.open; },
      permanent: function () { return false; },
      canUse: function () {
        const econ = CBZ.econ;
        if (CBZ.prisonStaffKey && CBZ.prisonStaffKey()) return true;
        return !!(inner.sawed || (econ && econ.hasItem && econ.hasItem("Gun-Room Key")));
      },
      set: function (v) { inner.setOpen(v); return inner.open === !!v; },
    });
  }

  CBZ.armory = armory;
  /* THE ONE LINE THIS FILE KEEPS, DECLARED. CBZ.jailShowAudit().hints reads
     this list. It is state a player cannot see from where he is standing:
     WHY a locked door is locked. (The saw's "Sawing the padlock... N%" hint
     is gone: its progress is a hairline on the Saw pill over the padlock.) */
  CBZ._jailShowRaw.hints.push("gunroom:locked-reason");
  });
})();
