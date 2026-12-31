/* ============================================================
   city/armor.js — HUMAN BODY ARMOR: the prop IS the stat.

   WHY (owner's #1 rule): armor is not a hidden number you "have" — it
   is a VEST you can SEE on a cop, PEEL off a SWAT corpse, and STRAP on
   yourself, where it visibly sits over your chest and a helmet caps
   your head. The armor BAR is just that prop's condition; when the pool
   hits zero the vest has done its job and visibly FALLS OFF ("ARMOR
   GONE"). Best armor (the SWAT plate) is police-issue: LOOT-ONLY — you
   cannot buy your way to the best, you have to take it off a body.

   The live damage pool is CBZ.player._armor (death.js already absorbs
   through it). This module UPGRADES that bare scalar into tiered, visible,
   lootable kits without changing death.js's pool contract:

     • CBZ.ARMOR_KITS        — the kit catalog (points / absorb / look)
     • CBZ.cityEquipArmor    — strap a kit on the PLAYER (mounts the mesh)
     • CBZ.cityArmorDressPed — mount armor on a cop/SWAT (pooled, cheap)
     • CBZ.cityArmorKitOf    — read a ped's kit record
     • CBZ.cityLootArmorFromCorpse — take a body's _armorLoot onto you
     • CBZ.cityArmorBroke    — vest spent → unmount + "Your armor's gone." note

   The meshes are POOLED (bling.js pattern): ONE shared geometry per part
   + ONE shared material per kit finish, acquired/released, so dressing a
   wave of SWAT is draw-call cheap and survives ped promotion/recast.

   Mesh layout against the rig (entities/character.js):
     • torso box at body-local y 1.42 (0.92×0.95×0.5) → a vest is a
       slightly-inflated shell over it, mounted on ch.body.
     • the helmet is entities/headwear.js's ballistic lid, fitted to the
       real head on the "armor" owner (CBZ.headwear.wear).

   Headless-safe: every THREE / rig / API touch is guarded so the harness
   (stub THREE, rigs with empty parts) never throws. A death-reset hook is
   wrapped around CBZ.cityDeathReset so the player's kit/pool/meshes clear
   on respawn (outfits.js wrap pattern).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const THREE = window.THREE;
  const g = CBZ.game;

  // SWAT REDESIGN (city-swat-redesign): the SWAT plate becomes a full carrier
  // (shoulder pads capping the arms). Flip the flag for the bare vest.
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_SWAT_REDESIGN == null) CBZ.CONFIG.CITY_SWAT_REDESIGN = true;
  function redesignOn() { return !CBZ.CONFIG || CBZ.CONFIG.CITY_SWAT_REDESIGN !== false; }

  // ---- KIT CATALOG ----------------------------------------------------------
  // pts    : armor points the piece contributes to the pool (the bar's length).
  // absorb : fraction of an incoming BODY hit the pool eats (chest pieces).
  //          soft=pistol-grade, plate=rifle-grade, swat=best (loot-only).
  // headFrac: with a helmet on, a HEADSHOT only pushes this fraction through to
  //          flesh-equivalent absorb math (lower = better head protection).
  // color  : authored sRGB tactical colour (rendered through CBZ_LOOK PBR).
  const ARMOR_KITS = {
    softVest:     { id: "softVest",     name: "Soft Vest",     slot: "chest", pts: 50,  absorb: 0.55, color: 0x252a34 },
    plateCarrier: { id: "plateCarrier", name: "Plate Carrier", slot: "chest", pts: 100, absorb: 0.72, color: 0x454b38 },
    swatVest:     { id: "swatVest",     name: "SWAT Plate",    slot: "chest", pts: 150, absorb: 0.82, color: 0x1b1e24, lootOnly: true },
    helmet:       { id: "helmet",       name: "Ballistic Helmet", slot: "head", pts: 25, headFrac: 0.25, color: 0x1b1e24 },
  };
  CBZ.ARMOR_KITS = ARMOR_KITS;
  function kit(id) { return typeof id === "string" && Object.hasOwn(ARMOR_KITS, id) ? ARMOR_KITS[id] : null; }

  // default absorb/headFrac when nothing is equipped (mirrors death.js fallbacks)
  const BASE_ABSORB = 0.7, BASE_HEADFRAC = 0.45;

  // ---- pooled meshes (bling.js pattern) ------------------------------------
  const POOL_MAX = 48;
  const geos = {}, pools = {};
  function geoFor(kind) {
    let gm = geos[kind];
    if (gm) return gm;
    if (!THREE || !CBZ.boxGeom) return null;
    if (kind === "vest")        gm = CBZ.boxGeom(1.02, 0.86, 0.62);
    else if (kind === "vestHi") gm = CBZ.boxGeom(1.04, 0.30, 0.64);
    else if (kind === "shPad")  gm = CBZ.boxGeom(0.30, 0.12, 0.44);
    else gm = CBZ.boxGeom(1.0, 0.8, 0.6);
    geos[kind] = gm;
    return gm;
  }
  function acquire(kind) {
    const pool = pools[kind] || (pools[kind] = []);
    let mesh = pool.pop();
    if (!mesh) {
      const gm = geoFor(kind);
      if (!gm || !THREE) return null;
      mesh = new THREE.Mesh(gm, null);
      mesh.castShadow = true; mesh.receiveShadow = false;
      mesh.userData.armorKind = kind;
    }
    mesh.visible = true;
    return mesh;
  }
  function releaseMesh(mesh) {
    if (!mesh) return;
    // the helmet is a headwear LAYER on its rig, not a pooled mesh: taking it
    // off is headwear.wear(rig, null) (the role cap underneath shows again).
    const hwRig = mesh._armorRig;
    if (hwRig) {
      mesh._armorRig = null;
      if (CBZ.headwear) CBZ.headwear.wear(hwRig, null, { owner: "armor" });
      else if (mesh.parent) mesh.parent.remove(mesh);
      return;
    }
    if (mesh._armorBody) { if (CBZ.dutyKit && CBZ.dutyKit.over) CBZ.dutyKit.over(mesh._armorBody, null); restoreArms(mesh._armorBody); mesh._armorBody = null; }
    if (mesh.parent) mesh.parent.remove(mesh);
    const pool = pools[mesh.userData.armorKind];
    if (pool && pool.length < POOL_MAX) pool.push(mesh);
  }

  // ---- shared PBR Cordura ballistic nylon material (CBZ_LOOK + woven bump) --
  // ONE shared vertex-coloured PBR material across all city body armour kits:
  // 100% poolable by pedinstance.js, matte Cordura nylon weave texture, and
  // marked with CBZ.lookMat so tactical blacks/olives never wash out to grey.
  let _corduraBump = null, _corduraMap = null, _armorMat = null;
  function corduraTextures() {
    if (_corduraBump !== null) return { bump: _corduraBump, map: _corduraMap };
    if (typeof document === "undefined" || !document.createElement) {
      _corduraBump = false; _corduraMap = false;
      return { bump: null, map: null };
    }
    const sz = 128;
    const mk = (isBump) => {
      const cv = document.createElement("canvas");
      cv.width = sz; cv.height = sz;
      const ctx = cv.getContext && cv.getContext("2d");
      if (!ctx) return null;
      const img = ctx.createImageData(sz, sz), d = img.data;
      const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
      for (let y = 0; y < sz; y++) for (let x = 0; x < sz; x++) {
        // 1000D Cordura basket-weave + ripstop grid every 16 px
        const bx = (x >> 1) & 1, by = (y >> 1) & 1;
        const weave = (bx ^ by) ? 1 : -1;
        const rip = (x % 16 === 0 || y % 16 === 0) ? 1 : 0;
        const grain = (hash(x, y) - 0.5);
        const v = isBump
          ? 128 + weave * 26 + rip * 18 + grain * 24
          : 242 + weave * 7 + rip * 6 + grain * 14;
        const c = Math.max(isBump ? 0 : 205, Math.min(255, v | 0));
        const idx = (y * sz + x) * 4;
        d[idx] = d[idx + 1] = d[idx + 2] = c; d[idx + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      const tex = new THREE.CanvasTexture(cv);
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.needsUpdate = true;
      return tex;
    };
    _corduraBump = mk(true) || false;
    _corduraMap = mk(false) || false;
    return { bump: _corduraBump || null, map: _corduraMap || null };
  }
  function armorMaterial() {
    if (_armorMat) return _armorMat;
    if (!THREE) return null;
    const tx = corduraTextures();
    _armorMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.88,
      metalness: 0.05,
      bumpMap: tx.bump,
      bumpScale: tx.bump ? 0.009 : 0,
      map: tx.map,
      envMap: CBZ.ENV || null,
      envMapIntensity: 0.48,
    });
    if (CBZ.lookMat) CBZ.lookMat(_armorMat);
    _armorMat._shared = true;
    _armorMat._cbzPbr = true;
    _armorMat.name = "city-armor-cordura";
    if (CBZ.pbrTwins) CBZ.pbrTwins.push(_armorMat);
    return _armorMat;
  }
  CBZ.cityArmorMaterial = armorMaterial;

  // fallback flat material for headless stub rigs without torsoShape
  const _kitMat = {};
  function matFor(kitId, color) {
    let m = _kitMat[kitId];
    if (m) return m;
    if (!CBZ.cmat) return null;
    m = (CBZ.bodyMat || CBZ.cmat)(color != null ? color : 0x252a34);
    _kitMat[kitId] = m;
    return m;
  }
  /* ---- ARMOUR SITS ON TOP OF CLOTHES, AND "ON TOP" IS A MEASUREMENT --------
     OWNER: "outfits with armour on glitch — the outfit and armour glitch
     colors." Exactly the shoulder-yoke fault (entities/character.js), one file
     over: every number above is a TYPED absolute in the adult-male body frame,
     authored against a torso this file cannot see — so a piece lands on a plane
     the GARMENT already owns, and two differently-coloured coplanar faces are
     what "glitch colors" looks like. Measured on the shipped rig:
       • the plate BAND's back face (-0.30) == the jacket shell's back (-0.30);
       • the cummerbund side plate's inner face (0.46) == the chest's side face;
       • the shoulder pad's bottom (1.84) == the upper arm's top face (1.84);
       • and the instant clothes.js's shell moved to 0.62 deep (the head-
         clearance fix in this same wave) the VEST's entire front and back would
         have landed on it — an unoccluded stipple over the whole chest, which
         is the loudest possible version of this bug. That one is why this is
         derived rather than re-typed: a typed clearance is only correct until
         somebody edits the other file.
     So every piece is now clamped against what this rig is ACTUALLY wearing:
     strictly PROUD of the outermost garment surface, or strictly BURIED inside
     it, by at least CHAR_YOKE_CLEAR per face — never ON it. A buried face is as
     safe as a proud one and cannot open a seam, which is why the two pieces
     that were butting the body go inward and only the vest grows. Nothing is
     re-styled: each clamp moves its piece by 0.01-0.02, and only when it would
     otherwise share a plane. Revert with CBZ.CONFIG.CHAR_YOKE_CLEAR = false. */
  function clearance() {
    if (CBZ.CONFIG && CBZ.CONFIG.CHAR_YOKE_CLEAR === false) return 0;
    return (CBZ.CHAR_YOKE_CLEAR != null) ? CBZ.CHAR_YOKE_CLEAR : 0.01;
  }
  function boxDims(mesh) {
    // MEASURE, don't assume: a BoxGeometry keeps .parameters, and a DRESSED
    // mesh keeps its flat original in userData._cbzFlat (clothes.js).
    const g = (mesh && mesh.userData && mesh.userData._cbzFlat && mesh.userData._cbzFlat.g) || (mesh && mesh.geometry);
    const p = g && g.parameters;
    return (p && p.width > 0) ? p : null;
  }
  // The outermost dressed torso surface on THIS rig, in body-local units, plus
  // the two landmarks the furniture butts against. Falls back to the adult-male
  // literals this file used to hard-code, so a stub rig is unchanged.
  function armorFit(ch) {
    const c = clearance();
    let halfW = 0.46, halfD = 0.25, chestHalfW = 0.46, shoulderY = 1.84;
    const s = ch && ch.skinSlots;
    const cb = boxDims(s && s.torso && s.torso[0]);
    if (cb) { halfW = chestHalfW = cb.width / 2; halfD = cb.depth / 2; }
    const jm = ch && ch._jacketMesh;                  // clothes.js's inflated shell
    if (jm && jm.visible) {
      const jb = boxDims(jm);
      if (jb) { halfW = Math.max(halfW, jb.width / 2); halfD = Math.max(halfD, jb.depth / 2); }
    }
    const la = ch && ch.parts && ch.parts.la;         // the shoulder pivot IS the arm's top face
    if (la && la.position && la.position.y > 0) shoulderY = la.position.y;
    /* THE VEST IS NO WIDER THAN THE CHEST (tools/overlap-audit.mjs). The
       authored 1.02 floor put each side face 5 cm (model) OUT from a 0.92
       chest — straight through the upper arms, which hang against the ribs:
       2.8 cm of arm inside the vest standing still, more walking. A carrier
       is worn over the chest and under the arms, so its width is the CHEST's
       plus the clearance, and all of its standoff goes into DEPTH (front and
       back, where a plate actually is). Over a jacket shell the vest's sides
       sit BURIED inside the shell (the law above: buried or proud, never on
       it), and the arms are carried clear of the vest by armClear below. */
    // the side faces must not land on ANY same-facing plane the vest spans:
    // the chest's, a waist's, the pelvis's (a woman's 0.40 pelvis half-width
    // IS her chest's 0.39 + 0.01 — 248 samples of stipple), or a shell's
    const pbx = boxDims(s && s.pelvis && s.pelvis[0]), wbx = boxDims(s && s.torso && s.torso[1]);
    const sidePlanes = [chestHalfW];
    if (pbx) sidePlanes.push(pbx.width / 2);
    if (wbx) sidePlanes.push(wbx.width / 2);
    let vestHalfW = chestHalfW + c;
    for (let pass = 0; pass < 3; pass++) {
      let moved = false;
      for (const pl of sidePlanes) if (Math.abs(vestHalfW - pl) < c) { vestHalfW = pl + c; moved = true; }
      if (!moved) break;
    }
    if (jm && jm.visible && halfW > chestHalfW && Math.abs(halfW - vestHalfW) < c) vestHalfW = halfW - c;
    const vestW = vestHalfW * 2;
    const vestD = Math.max((halfD + c) * 2, (cb ? cb.depth / 2 : 0.25) * 2 + 0.12);
    /* THE VEST'S HEIGHT IS THE BODY'S. It was typed for the adult male
       (centre 1.40, 0.86 tall), so on a woman it reached 5 cm down past her
       hip pivots — where each thigh's top is a dome centred ON the pivot, and
       a running stride put 24 mm of thigh through the vest's back. Top: a
       clearance under the shoulder pivots (the adult male's 1.83, derived).
       Bottom: a clearance over the thigh's joint dome (read off the loft), so
       no stride reaches it — a carrier ends at the belt, which is where one
       does. Clamped to the chest column it is worn over. */
    const chestM = s && s.torso && s.torso[0], waistM = s && s.torso && s.torso[1];
    const chestBot = (cb && chestM && chestM.position) ? chestM.position.y - cb.height / 2 - (wbx ? wbx.height : 0) : 0.945;
    let thighTop = 0;
    const ll = ch && ch.parts && ch.parts.ll, lm = ll && ll.userData && ll.userData.main;
    const LL = lm && lm.geometry && lm.geometry.userData && lm.geometry.userData.limb;
    if (LL && ll.position) thighTop = ll.position.y + lm.position.y + LL.y0 + 0.85 * Math.max(LL.rows[0][1] * LL.sx, LL.rows[0][2] * LL.sz);
    // …and SEATED the thigh lies level, its top a whole half-thickness over the
    // hip pivot (a chair put 6-9 mm of thigh into the vest's hem)
    if (ll && ll.position && ch.profile) thighTop = Math.max(thighTop, ll.position.y + ch.profile.legW / 2);
    const topY = shoulderY - c;
    const botY = Math.max(chestBot + c, thighTop + c);
    const VEST_H = Math.max(0.3, topY - botY);
    let vestY = topY - VEST_H / 2;
    /* THE VEST'S TOP FACE IS A PLANE TOO (probe, 2026-07-29): the width/depth
       clamps above solved the vertical faces and left the horizontal ones
       authored — and on any profile whose chest top lands at 1.830, the vest's
       up-facing lid and the chest's share a plane (measured live on a staffed
       guard: vest.yp == chest.yp @ 1.830). Same law as everything else here:
       bury the face strictly PAST any same-facing garment plane by c. Only
       same-facing pairs are solved — an up-facing lid meeting a down-facing
       underside culls one of the two and cannot stipple. */
    const ups = [], downs = [];
    if (cb && chestM && chestM.position) { ups.push(chestM.position.y + cb.height / 2); downs.push(chestM.position.y - cb.height / 2); }
    if (wbx && waistM.position) { ups.push(waistM.position.y + wbx.height / 2); downs.push(waistM.position.y - wbx.height / 2); }
    const pm = s && s.pelvis && s.pelvis[0];
    if (pbx && pm && pm.position) { ups.push(pm.position.y + pbx.height / 2); downs.push(pm.position.y - pbx.height / 2); }
    if (jm && jm.visible && cb && chestM && chestM.position) {
      const jb2 = boxDims(jm);
      if (jb2) { ups.push(chestM.position.y + jm.position.y + jb2.height / 2); downs.push(chestM.position.y + jm.position.y - jb2.height / 2); }
    }
    if (c > 0) for (let pass = 0; pass < 3; pass++) {
      const top = vestY + VEST_H / 2, bot = vestY - VEST_H / 2;
      let shift = 0;
      for (let i = 0; i < ups.length; i++) if (Math.abs(top - ups[i]) < c) shift = Math.min(shift, ups[i] - c - top);
      for (let i = 0; i < downs.length; i++) if (Math.abs(bot - downs[i]) < c) shift = Math.min(shift, downs[i] - c - bot);
      if (!shift) break;
      vestY += shift;                                // always downward — converges
    }
    const vestTop = vestY + VEST_H / 2;
    // the band's sides sit between the chest's and the vest's (never on
    // either), proud in front; it rides a quarter-metre under the vest's top
    const bandHalf = (chestHalfW + vestHalfW) / 2;
    return {
      vest: [vestW, VEST_H, vestD],
      vestY: vestY,
      bandY: vestTop - 0.25,
      // THE BAND IS DERIVED FROM THE VEST, not from the body. Its authored
      // 0.64-at-z+0.02 was correct RELATIVE to the vest (0.03 proud, 0.01
      // buried) and still landed on the shell, because the shell is a third
      // box sandwiched between them: at only 0.01 of bury there was exactly
      // one plane to hit and it hit it. Matching the vest's depth doubles the
      // bury to 0.02 and puts the back face clear on the proud side of the
      // shell, which holds for any shell this rig can be wearing.
      band: [bandHalf * 2, 0.30, vestD], bandZ: 0.02,
      vestHalfW: vestHalfW, vestTop: vestTop, vestBot: vestY - VEST_H / 2, shoulderY: shoulderY,
    };
  }
  /* ARMS CLEAR OF THE CARRIER: the body owns it now (entities/character.js
     CBZ.humanArmClear), because entities/combatkit.js fits every soldier's
     carrier with the same solve on pages that never load this file. */
  function armClear() { return CBZ.humanArmClear ? CBZ.humanArmClear.apply(null, arguments) : null; }
  CBZ.cityArmorArmClear = armClear;
  /* The half-width PROFILE of what is drawn: max |x| of the meshes' vertices
     in each 2 cm slice of body height (a torso shell is wide at the lats and
     narrow at the waist; one max width over it all is a width no arm can
     clear at the armpit, where the arm cannot swing away from its own
     pivot). `meshes` are children of rig.body (or of a mesh that is). */
  function widthProfile(ch, meshes) {
    const bins = new Map(), q = new THREE.Vector3(), m4 = new THREE.Matrix4();
    for (let i = 0; i < meshes.length; i++) {
      const m = meshes[i], g = m && m.geometry, pos = g && g.attributes && g.attributes.position;
      if (!pos) continue;
      m4.identity();
      let o = m;
      for (; o && o !== ch.body; o = o.parent) { o.updateMatrix(); m4.premultiply(o.matrix); }
      if (o !== ch.body) continue;
      for (let k = 0; k < pos.count; k++) {
        q.fromBufferAttribute(pos, k).applyMatrix4(m4);
        const b = Math.round(q.y / 0.02), ax = Math.abs(q.x);
        if (!(bins.get(b) >= ax)) bins.set(b, ax);
      }
    }
    return function (y) {
      const b = Math.round(y / 0.02);
      return Math.max(bins.get(b) || 0, bins.get(b - 1) || 0, bins.get(b + 1) || 0);
    };
  }
  CBZ.cityArmorWidthProfile = widthProfile;
  function setArmsClear(ch, fit) {
    if (!ch || !fit || !ch.profile) return;
    if (ch._armorArmBase == null) ch._armorArmBase = ch.armOutZ != null ? ch.armOutZ : ch.profile.armOutZ;
    /* against what is DRAWN: the vest and band are torso shells now, a
       flattened plate section wider than the box numbers at the ribs — so the
       width and span come off the mounted meshes' own geometry */
    let top = fit.vestTop, bot = fit.vestBot;
    const kids = ch.body ? ch.body.children : [], worn = [];
    for (let i = 0; i < kids.length; i++) {
      const m = kids[i], kind = m && m.userData && m.userData.armorKind;
      if (!kind || !CHEST_KINDS[kind] || !m.geometry) continue;
      m.geometry.computeBoundingBox();
      const b = m.geometry.boundingBox;
      top = Math.max(top, b.max.y + m.position.y); bot = Math.min(bot, b.min.y + m.position.y);
      worn.push(m);
    }
    const prof = worn.length ? widthProfile(ch, worn) : null;
    const a = armClear(ch, prof ? function (y) { return Math.max(prof(y), y <= fit.vestTop && y >= fit.vestBot ? fit.vestHalfW : 0); } : fit.vestHalfW, top, bot, clearance() || 0.01);
    if (a != null) ch.armOutZ = Math.max(ch._armorArmBase, a);
    ch.armWear = Math.max(0, ch.armOutZ - ch._armorArmBase);   // the seated pose adds it too
  }
  function restoreArms(ch) {
    if (ch && ch._armorArmBase != null) { ch.armOutZ = ch._armorArmBase; ch._armorArmBase = null; ch.armWear = 0; }
  }
  CBZ.cityArmorFit = armorFit;                        // charpanel.js's portrait mirrors it
  /* =========================================================================
     REAL SCULPTED BODY ARMOUR BUILDER (fitted to ch.torsoShape + limbs)
     Replaces the old strapless cylinder/tube-top vest + floating cube shoulder
     pads with anatomically fitted tactical body armour:
       - softVest:     tailored Kevlar patrol vest with V-neck cutout, over-
                       shoulder velcro straps, side elastic waist straps,
                       quilted ballistic panel seams, chest velcro & mic tab.
       - plateCarrier: SAPI shooter's-cut front & back plate bags with crisp
                       split-normal beveled piping, 3D PALS MOLLE webbing,
                       padded shoulder straps + quick-release buckles, 3-band
                       skeletal cummerbund, 3 sculpted beveled rifle mag pouches
                       with polymer mags & bungee tabs, rear drag handle.
       - swatVest:     heavy tactical entry rig in deep matte charcoal-black,
                       beveled SAPI plates, contoured ballistic collarbone/throat
                       yoke, heavy side-plate cummerbund, triple mag shingle,
                       admin pouch, chest/back velcro placard, shoulder PTT mic,
                       tactical radio + whip antenna, rear breaching pack, PLUS
                       curved anatomically wrapped deltoid ballistic pads on the
                       upper arms (swinging with the shoulders).
     All vertex colours are authored sRGB (CBZ_LOOK renders them true); every
     piece carries physical-scale UVs so the 1000D Cordura weave stays uniform.
     ========================================================================= */
  const _add = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  const _sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const _neg = (a) => [-a[0], -a[1], -a[2]];
  const _cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const _dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const _norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
  const _lerp = (a, b, t) => a + (b - a) * t;
  const _sm = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  function _tone(hex, k) {
    let r = (hex >> 16) & 255, g = (hex >> 8) & 255, b = hex & 255;
    if (k > 0) { r += (255 - r) * k; g += (255 - g) * k; b += (255 - b) * k; }
    else { r *= 1 + k; g *= 1 + k; b *= 1 + k; }
    return ((Math.max(0, Math.min(255, r | 0))) << 16) | ((Math.max(0, Math.min(255, g | 0))) << 8) | (Math.max(0, Math.min(255, b | 0)));
  }
  function _scaleOf(ch) {
    const g = ch && ch.group, hs = g && g.userData && g.userData.humanScale;
    return hs > 0 ? hs : ((ch && ch.model && ch.model.scale && ch.model.scale.x) || 0.7);
  }
  function _frame(o, n, up) {
    n = _norm(n);
    const U = up || [0, 1, 0];
    const u = _norm(_add(U, n, -_dot(U, n)));
    return { o: o, t: _cross(u, n), u: u, n: n };
  }
  function _at(F, a, b, c) { return _add(_add(_add(F.o, F.t, a), F.u, b), F.n, c); }

  function ArmorBuilder(uvScale) {
    this.p = []; this.n = []; this.c = []; this.uv = []; this.i = [];
    this.uvs = uvScale || 5.5;
  }
  ArmorBuilder.prototype.v = function (p, n, hex, u, v) {
    this.p.push(p[0], p[1], p[2]);
    const l = Math.hypot(n[0], n[1], n[2]) || 1;
    const nx = n[0] / l, ny = n[1] / l, nz = n[2] / l;
    this.n.push(nx, ny, nz);
    this.c.push(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255);
    if (u == null) {
      // Triplanar-style physical UV projection so Cordura weave never stretches
      const ax = Math.abs(nx), ay = Math.abs(ny), az = Math.abs(nz), s = this.uvs;
      if (az >= ax && az >= ay) { u = p[0] * s; v = p[1] * s; }
      else if (ax >= ay) { u = p[2] * s; v = p[1] * s; }
      else { u = p[0] * s; v = p[2] * s; }
    }
    this.uv.push(u, v);
    return this.p.length / 3 - 1;
  };
  ArmorBuilder.prototype.q = function (a, b, c, d) { this.i.push(a, b, c, a, c, d); };
  ArmorBuilder.prototype.t = function (a, b, c) { this.i.push(a, b, c); };
  ArmorBuilder.prototype.geometry = function () {
    const P = this.p, N = this.n, I = this.i;
    for (let k = 0; k < I.length; k += 3) {
      const a = I[k] * 3, b = I[k + 1] * 3, c = I[k + 2] * 3;
      const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
      const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
      const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
      const d = fx * (N[a] + N[b] + N[c]) + fy * (N[a + 1] + N[b + 1] + N[c + 1]) + fz * (N[a + 2] + N[b + 2] + N[c + 2]);
      if (d < 0) { const s = I[k + 1]; I[k + 1] = I[k + 2]; I[k + 2] = s; }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(new Float32Array(P), 3));
    g.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(N), 3));
    g.setAttribute("color", new THREE.BufferAttribute(new Float32Array(this.c), 3));
    g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(this.uv), 2));
    const nv = P.length / 3;
    g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(I) : new Uint16Array(I), 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    g._shared = true;
    g.userData._bodyLocal = true;
    return g;
  };

  function _box(B, F, a, b, c, w, h, d, hex, hexTop) {
    const C = _at(F, a, b, c), hw = w / 2, hh = h / 2, hd = d / 2;
    const faces = [[F.n, F.t, F.u, hd, hw, hh], [_neg(F.n), F.t, F.u, hd, hw, hh], [F.t, F.u, F.n, hw, hh, hd],
      [_neg(F.t), F.u, F.n, hw, hh, hd], [F.u, F.t, F.n, hh, hw, hd], [_neg(F.u), F.t, F.n, hh, hw, hd]];
    for (let k = 0; k < 6; k++) {
      const f = faces[k], N = f[0], A = f[1], Bv = f[2], o = _add(C, N, f[3]), col = (k === 4 && hexTop != null) ? hexTop : hex;
      const i0 = B.v(_add(_add(o, A, -f[4]), Bv, -f[5]), N, col), i1 = B.v(_add(_add(o, A, f[4]), Bv, -f[5]), N, col);
      const i2 = B.v(_add(_add(o, A, f[4]), Bv, f[5]), N, col), i3 = B.v(_add(_add(o, A, -f[4]), Bv, f[5]), N, col);
      B.q(i0, i1, i2, i3);
    }
  }
  // Beveled pillowed pouch: chamfered front edges + subtle center crown (NOT a razor-sharp box!)
  function _softPouch(B, F, a, b, c0, w, h, d, hex, trimHex, flapHex) {
    const hw = w / 2, hh = h / 2, bev = Math.min(w, h) * 0.14, dMid = d * 0.78;
    const pBack = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    const pMid  = [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
    const pFr   = [[-hw + bev, -hh + bev], [hw - bev, -hh + bev], [hw - bev, hh - bev], [-hw + bev, hh - bev]];
    const Vb = pBack.map((q) => _at(F, a + q[0], b + q[1], c0));
    const Vm = pMid.map((q) => _at(F, a + q[0], b + q[1], c0 + dMid));
    const Vf = pFr.map((q) => _at(F, a + q[0], b + q[1], c0 + d));
    const cFr = _at(F, a, b, c0 + d + Math.min(d * 0.12, bev * 0.45));
    const sideC = trimHex != null ? trimHex : _tone(hex, -0.14);
    // Back face
    B.q(B.v(Vb[0], _neg(F.n), sideC), B.v(Vb[3], _neg(F.n), sideC), B.v(Vb[2], _neg(F.n), sideC), B.v(Vb[1], _neg(F.n), sideC));
    // 4 flat sides + 4 angled front chamfers
    const sideN = [_neg(F.u), F.t, F.u, _neg(F.t)];
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4, sn = sideN[k];
      B.q(B.v(Vb[k], sn, sideC), B.v(Vb[k2], sn, sideC), B.v(Vm[k2], sn, sideC), B.v(Vm[k], sn, sideC));
      const bn = _norm(_add(sn, F.n, 1.35));
      B.q(B.v(Vm[k], bn, sideC), B.v(Vm[k2], bn, sideC), B.v(Vf[k2], bn, hex), B.v(Vf[k], bn, hex));
    }
    // Gently pillowed front face (4 triangles meeting at slightly raised center)
    const ci = B.v(cFr, F.n, hex);
    for (let k = 0; k < 4; k++) {
      const k2 = (k + 1) % 4;
      B.t(ci, B.v(Vf[k], F.n, hex), B.v(Vf[k2], F.n, hex));
    }
    if (flapHex != null) {
      // Sculpted overhanging velcro closure flap + pull tab
      _box(B, F, a, b + hh - h * 0.14, c0 + d + d * 0.04, w * 0.96, h * 0.28, d * 0.14, flapHex);
      _box(B, F, a, b + hh - h * 0.28, c0 + d + d * 0.11, w * 0.28, h * 0.10, d * 0.08, _tone(flapHex, -0.25));
    }
  }
  function _strap(B, pts, nrm, w, h, hex, edgeHex) {
    const rows = [], ec = edgeHex != null ? edgeHex : _tone(hex, -0.18);
    for (let k = 0; k < pts.length; k++) {
      const d = _norm(_sub(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)]));
      let n = nrm[k]; n = _norm(_add(n, d, -_dot(n, d)));
      const s = _norm(_cross(d, n));
      const p = pts[k];
      rows.push([_add(_add(p, s, -w / 2), n, 0), _add(_add(p, s, w / 2), n, 0), _add(_add(p, s, w / 2), n, h), _add(_add(p, s, -w / 2), n, h), n, s]);
    }
    for (let k = 0; k < rows.length - 1; k++) {
      const A = rows[k], C = rows[k + 1];
      B.q(B.v(A[3], A[4], hex), B.v(A[2], A[4], hex), B.v(C[2], C[4], hex), B.v(C[3], C[4], hex));
      B.q(B.v(A[0], _neg(A[4]), ec), B.v(A[1], _neg(A[4]), ec), B.v(C[1], _neg(C[4]), ec), B.v(C[0], _neg(C[4]), ec));
      B.q(B.v(A[1], A[5], ec), B.v(A[2], A[5], ec), B.v(C[2], C[5], ec), B.v(C[1], C[5], ec));
      B.q(B.v(A[0], _neg(A[5]), ec), B.v(A[3], _neg(A[5]), ec), B.v(C[3], _neg(C[5]), ec), B.v(C[0], _neg(C[5]), ec));
    }
    // End caps so strap ends never look hollow
    for (const end of [0, rows.length - 1]) {
      const R = rows[end];
      const dn = _norm(_sub(pts[end], pts[end === 0 ? 1 : rows.length - 2]));
      B.q(B.v(R[0], dn, ec), B.v(R[1], dn, ec), B.v(R[2], dn, ec), B.v(R[3], dn, ec));
    }
  }
  function _tube(B, pts, r, hex, sides) {
    sides = sides || 6;
    let prev = null;
    for (let k = 0; k < pts.length; k++) {
      const d = _norm(_sub(pts[Math.min(pts.length - 1, k + 1)], pts[Math.max(0, k - 1)]));
      const ref = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const e1 = _norm(_cross(d, ref)), e2 = _cross(d, e1);
      const ring = [];
      for (let s = 0; s <= sides; s++) {
        const an = s / sides * Math.PI * 2, nn = _add(_add([0, 0, 0], e1, Math.cos(an)), e2, Math.sin(an));
        ring.push(B.v(_add(pts[k], nn, r), nn, hex));
      }
      if (prev) for (let s = 0; s < sides; s++) B.q(prev[s], prev[s + 1], ring[s + 1], ring[s]);
      prev = ring;
    }
  }
  // Trapezius crest height at (x, z) on torsoShape S
  function _crestY(S, x, z) {
    const width = (y) => {
      const R = S.at(y), b = z >= (R.zc || 0) ? R.zf : R.zb, q = Math.abs(z - (R.zc || 0)) / b;
      return q >= 1 ? 0 : R.a * Math.pow(1 - Math.pow(q, R.n), 1 / R.n);
    };
    let lo = S.shoulderY - 0.25 * S.vs, hi = S.yN;
    if (width(lo) < Math.abs(x)) return lo;
    for (let k = 0; k < 24; k++) { const mid = (lo + hi) / 2; if (width(mid) > Math.abs(x)) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }
  function _shoulderPath(S, xs, zF, yF, zB, yB, clr, n, w, ch) {
    const pts = [], slope = [], e = 0.01, sg = xs < 0 ? -1 : 1;
    for (let k = 0; k <= n; k++) {
      const t = k / n, z = _lerp(zF, zB, t), y0 = _lerp(yF, yB, t);
      const yc = _crestY(S, xs, z);
      const sx = (_crestY(S, xs + e, z) - _crestY(S, xs - e, z)) / (2 * e);
      const yIn = _crestY(S, xs - sg * w / 2, z), yTilt = yc - sg * sx * w / 2;
      const y = Math.max(y0, yc + clr + Math.max(0, yIn - yTilt));
      let zz = z;
      if (ch && y < S.yN) for (const dx of [-w / 2, 0, w / 2]) {
        const f = ch.torsoFrontZ(xs + dx, y), b = ch.torsoBackZ(xs + dx, y);
        if (zz < f + clr && zz > b - clr) zz = (zz > (f + b) / 2) ? Math.max(zz, f + clr) : Math.min(zz, b - clr);
      }
      pts.push([xs, y, zz]); slope.push(y > y0 + 1e-6 ? sx : 0);
    }
    const nrm = [];
    for (let k = 0; k <= n; k++) {
      const d = _norm(_sub(pts[Math.min(n, k + 1)], pts[Math.max(0, k - 1)]));
      let nn = [0, d[2], -d[1]];
      if (nn[1] < 0) nn = _neg(nn);
      nn = _norm(nn);
      nrm.push(_norm([-slope[k] * nn[1], nn[1], nn[2]]));
    }
    return { pts: pts, nrm: nrm };
  }
  // Extra clearance when wearing a visible jacket shell over the bare torso
  function _jacketPad(ch) {
    const jm = ch && ch._jacketMesh;
    if (!jm || !jm.visible) return 0;
    const s = ch.skinSlots && ch.skinSlots.torso && ch.skinSlots.torso[0];
    const cb = boxDims(s), jb = boxDims(jm);
    if (cb && jb && jb.depth > cb.depth) return Math.min(0.055, (jb.depth - cb.depth) / 2 + 0.004);
    return 0.022;
  }
  // Sampled front/back panel surface strictly clear of the real torso (and jacket)
  function _panelSurface(ch, side, wFn, yB, yT, yTopFn, clr, NX, NY, m, bridges, maxBridge) {
    const f = side > 0 ? ch.torsoFrontZ : ch.torsoBackZ;
    const G = [], rawZ = [];
    for (let j = 0; j < NY; j++) {
      const v = j / (NY - 1);
      const w = wFn(v);
      const row = [], rrow = [];
      for (let i = 0; i < NX; i++) {
        const u = i / (NX - 1), x = w * (2 * u - 1);
        const yHi = yTopFn ? yTopFn(u) : yT;
        const y = _lerp(yB, yHi, v);
        let zb = -1e9;
        for (const dy of [-0.018, -0.009, 0, 0.009, 0.018]) for (const dx of [-0.012, 0, 0.012]) {
          const z = side * f(x + dx * m, y + dy * m);
          if (z > zb) zb = z;
        }
        row.push([x, y, zb + clr]);
        rrow.push(zb + clr);
      }
      G.push(row); rawZ.push(rrow);
    }
    // Bridge hollows (sternum, spine groove) while capping max float off body
    const cap = maxBridge != null ? maxBridge : 0.026 * m;
    for (let pass = 0; pass < (bridges || 5); pass++) {
      for (let j = 0; j < NY; j++) for (let i = 1; i < NX - 1; i++) {
        const a = (G[j][i - 1][2] + G[j][i + 1][2]) / 2;
        if (a > G[j][i][2]) G[j][i][2] = Math.min(a, rawZ[j][i] + cap);
      }
      for (let i = 0; i < NX; i++) for (let j = 1; j < NY - 1; j++) {
        const a = (G[j - 1][i][2] + G[j + 1][i][2]) / 2;
        if (a > G[j][i][2]) G[j][i][2] = Math.min(a, rawZ[j][i] + cap);
      }
    }
    for (const row of G) for (const p of row) p[2] *= side;
    function P(u, v) {
      const fu = Math.min(NX - 1.0001, Math.max(0, u * (NX - 1))), fv = Math.min(NY - 1.0001, Math.max(0, v * (NY - 1)));
      const i = Math.floor(fu), j = Math.floor(fv), s = fu - i, t = fv - j;
      const a = G[j][i], b = G[j][i + 1], c = G[j + 1][i], d = G[j + 1][i + 1];
      return [0, 1, 2].map((k) => _lerp(_lerp(a[k], b[k], s), _lerp(c[k], d[k], s), t));
    }
    function N(u, v) {
      const e = 0.04;
      const du = _sub(P(Math.min(1, u + e), v), P(Math.max(0, u - e), v));
      const dv = _sub(P(u, Math.min(1, v + e)), P(u, Math.max(0, v - e)));
      let n = _norm(_cross(du, dv));
      if (n[2] * side < 0) n = _neg(n);
      return n;
    }
    return { P: P, N: N, side: side };
  }
  // Sculpted plate/vest bag with SPLIT CREASE NORMALS between front face & chamfer piping
  function _panelBag(B, S, T, bev, NU, NV, hex, edgeHex, innerHex, quiltCols) {
    const inset = (u, v) => [_lerp(bev, 1 - bev, u), _lerp(bev * 0.75, 1 - bev * 0.75, v)];
    const OUT = (u, v) => {
      const q = inset(u, v), p = S.P(q[0], q[1]), n = S.N(q[0], q[1]);
      let bump = 0;
      if (quiltCols > 0) {
        // Subtle vertical ballistic-panel channel quilting on soft Kevlar vests
        const s = Math.abs(Math.sin(q[0] * Math.PI * quiltCols));
        bump = (Math.pow(s, 0.45) - 0.85) * T * 0.18 * Math.sin(Math.PI * q[1]);
      }
      return _add(p, n, T + bump);
    };
    const outer = [], inner = [];
    for (let j = 0; j <= NV; j++) {
      const ro = [], ri = [];
      for (let i = 0; i <= NU; i++) {
        const u = i / NU, v = j / NV;
        const po = OUT(u, v), no = S.N(u, v);
        // Subtle seam darkening along quilt channels for crisp readable structure
        const col = quiltCols > 0 && Math.abs(Math.sin(u * Math.PI * quiltCols)) < 0.14 && v > 0.08 && v < 0.92
          ? _tone(hex, -0.14) : hex;
        ro.push(B.v(po, no, col));
        ri.push(B.v(S.P(u, v), _neg(no), innerHex));
      }
      outer.push(ro); inner.push(ri);
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) {
      B.q(outer[j][i], outer[j][i + 1], outer[j + 1][i + 1], outer[j + 1][i]);
      B.q(inner[j][i], inner[j + 1][i], inner[j + 1][i + 1], inner[j][i + 1]);
    }
    // Separate perimeter chamfer ring (split normals -> crisp beveled edge piping!)
    const ring = [];
    for (let i = 0; i <= NU; i++) ring.push([i / NU, 0]);
    for (let j = 1; j <= NV; j++) ring.push([1, j / NV]);
    for (let i = NU - 1; i >= 0; i--) ring.push([i / NU, 1]);
    for (let j = NV - 1; j >= 0; j--) ring.push([0, j / NV]);
    const mid = S.P(0.5, 0.5);
    for (let k = 0; k < ring.length - 1; k++) {
      const a = ring[k], b = ring[k + 1];
      const pa = S.P(a[0], a[1]), pb = S.P(b[0], b[1]), oa = OUT(a[0], a[1]), ob = OUT(b[0], b[1]);
      const ea = _norm(_add(_sub(pa, mid), S.N(a[0], a[1]), 0.35));
      const eb = _norm(_add(_sub(pb, mid), S.N(b[0], b[1]), 0.35));
      B.q(B.v(pa, ea, edgeHex), B.v(pb, eb, edgeHex), B.v(ob, eb, edgeHex), B.v(oa, ea, edgeHex));
    }
    return { P: OUT, N: S.N, side: S.side };
  }
  function _bagFrame(O, u, v) { return _frame(O.P(u, v), O.N(u, v)); }
  // 3D thick PALS MOLLE webbing strips with vertical bar-tack stitch ribs
  function _molle(B, O, rows, v0, v1, hHalf, thick, hex, tackHex, NU, m) {
    for (let r = 0; r < rows; r++) {
      const v = _lerp(v0, v1, rows > 1 ? r / (rows - 1) : 0);
      const topO = [], botO = [], topI = [], botI = [];
      for (let i = 0; i <= NU; i++) {
        const u = _lerp(0.05, 0.95, i / NU), n = O.N(u, v);
        const pI = _add(O.P(u, v), n, 0.0005 * m);
        const pO = _add(O.P(u, v), n, thick);
        const col = (i > 0 && i < NU && i % 2 === 0) ? tackHex : hex;
        topO.push(B.v(_add(pO, [0, 1, 0], hHalf), n, col));
        botO.push(B.v(_add(pO, [0, 1, 0], -hHalf), n, col));
        topI.push(_add(pI, [0, 1, 0], hHalf));
        botI.push(_add(pI, [0, 1, 0], -hHalf));
      }
      for (let i = 0; i < NU; i++) {
        B.q(botO[i], botO[i + 1], topO[i + 1], topO[i]);
        // Top & bottom ribbon thickness lips so rows catch directional light cleanly
        const p0t = [B.p[topO[i] * 3], B.p[topO[i] * 3 + 1], B.p[topO[i] * 3 + 2]];
        const p1t = [B.p[topO[i + 1] * 3], B.p[topO[i + 1] * 3 + 1], B.p[topO[i + 1] * 3 + 2]];
        const p0b = [B.p[botO[i] * 3], B.p[botO[i] * 3 + 1], B.p[botO[i] * 3 + 2]];
        const p1b = [B.p[botO[i + 1] * 3], B.p[botO[i + 1] * 3 + 1], B.p[botO[i + 1] * 3 + 2]];
        B.q(B.v(topI[i], [0, 1, 0], tackHex), B.v(topI[i + 1], [0, 1, 0], tackHex), B.v(p1t, [0, 1, 0], tackHex), B.v(p0t, [0, 1, 0], tackHex));
        B.q(B.v(botI[i], [0, -1, 0], tackHex), B.v(p0b, [0, -1, 0], tackHex), B.v(p1b, [0, -1, 0], tackHex), B.v(botI[i + 1], [0, -1, 0], tackHex));
      }
    }
  }
  // Curved contoured ballistic collarbone / throat yoke (SWAT / heavy carrier)
  function _throatYoke(B, ch, S, F0, clr, hex, edgeHex, m) {
    const chinY = (ch.neck && ch.neck.position ? ch.neck.position.y : S.yN + 0.06 * m) - 0.032 * m;
    const y0 = Math.min(S.yN - S.tf - 0.028 * m, chinY - 0.055 * m);
    const y1 = Math.min(y0 + 0.062 * m, chinY);
    if (!(y1 > y0 + 0.015 * m)) return;
    const NA = 12, tC = 0.014 * m;
    const out = [], inn = [];
    for (let j = 0; j < 2; j++) {
      const y = j === 0 ? y0 : y1;
      const rO = [], rI = [];
      for (let i = 0; i <= NA; i++) {
        const u = i / NA * 2 - 1, a = u * 1.38;         // front + sides of collarbone (never behind head)
        const rad = S.nRx * 1.15 + 0.022 * m + (1 - j) * 0.014 * m;
        const x = Math.sin(a) * rad;
        const zBase = Math.max(Math.cos(a) * rad, ch.torsoFrontZ(x, y) + clr + 0.008 * m);
        const nn = _norm([Math.sin(a), 0.18, Math.cos(a)]);
        const pIn = [x, y, zBase];
        const pOut = _add(pIn, nn, tC);
        rI.push(pIn); rO.push(pOut);
      }
      inn.push(rI); out.push(rO);
    }
    for (let i = 0; i < NA; i++) {
      const a0 = (i / NA * 2 - 1) * 1.38, a1 = ((i + 1) / NA * 2 - 1) * 1.38;
      const n0 = _norm([Math.sin(a0), 0.15, Math.cos(a0)]), n1 = _norm([Math.sin(a1), 0.15, Math.cos(a1)]);
      B.q(B.v(out[0][i], n0, hex), B.v(out[0][i + 1], n1, hex), B.v(out[1][i + 1], n1, hex), B.v(out[1][i], n0, hex));
      B.q(B.v(inn[0][i], _neg(n0), edgeHex), B.v(inn[1][i], _neg(n0), edgeHex), B.v(inn[1][i + 1], _neg(n1), edgeHex), B.v(inn[0][i + 1], _neg(n1), edgeHex));
      B.q(B.v(inn[1][i], [0, 1, 0], edgeHex), B.v(out[1][i], [0, 1, 0], edgeHex), B.v(out[1][i + 1], [0, 1, 0], edgeHex), B.v(inn[1][i + 1], [0, 1, 0], edgeHex));
      B.q(B.v(inn[0][i], [0, -1, 0], edgeHex), B.v(inn[0][i + 1], [0, -1, 0], edgeHex), B.v(out[0][i + 1], [0, -1, 0], edgeHex), B.v(out[0][i], [0, -1, 0], edgeHex));
    }
  }

  // ---- BUILD SCULPTED CHEST ARMOUR GEOMETRY (cached per body + kit + jacket)
  const ARMOR_GEO = Object.create(null);
  (CBZ.wornShelves || (CBZ.wornShelves = [])).push(ARMOR_GEO);        // (what nobody wears any more goes: character.js geoForget)
  function buildCityArmorGeo(ch, kitId, opts) { return CBZ.cutWhole ? CBZ.cutWhole(() => armorSteps(ch, kitId, opts)) : null; }
  // (the same with pauses: a vest is 40 to 100 ms in one)
  function* armorSteps(ch, kitId, opts) {
    const S = ch && ch.torsoShape;
    if (!S || !S.at || !ch.torsoFrontZ || !ch.torsoBackZ || !CBZ.bodySection) return null;
    opts = opts || {};
    const m = 1 / _scaleOf(ch);
    const jPad = _jacketPad(ch);
    const k = kit(kitId) || ARMOR_KITS.softVest;
    const baseHex = opts.color != null ? opts.color : k.color;
    const key = S.key + "|" + kitId + "|" + baseHex + "|" + (jPad > 0 ? 1 : 0) + "|" + m.toFixed(4);
    if (ARMOR_GEO[key]) return ARMOR_GEO[key];
    yield;

    const B = new ArmorBuilder(5.2 / m);
    const isSoft = kitId === "softVest";
    const isSwat = kitId === "swatVest";
    const isPlate = !isSoft;

    const mainC = baseHex;
    const trimC = _tone(mainC, -0.32);
    const webC  = _tone(mainC, -0.18);
    const innerC = _tone(mainC, -0.45);
    const buckC = 0x16181c;
    const polyC = 0x22252a;
    const velC  = isSwat ? 0x292e38 : _tone(mainC, -0.26);
    const clr = 0.005 * m + jPad;

    // Vertical span: collarbone notch down to just above the belt line (clears seated thighs!)
    const notch = S.yN - S.tf - 0.025 * S.vs;
    const yT = notch - (isSoft ? 0.006 : 0.015) * m;
    let thighTop = S.pTop + 0.03 * m;
    const ll = ch.parts && ch.parts.ll;
    if (ll && ll.position && ch.profile) thighTop = Math.max(thighTop, ll.position.y + ch.profile.legW / 2 + 0.012);
    const yB = Math.max(yT - (isSoft ? 0.72 : 0.66) * (yT - S.pTop), Math.max(S.pTop + 0.04 * m, thighTop));
    const hw = S.W * (isSoft ? 0.68 : (isSwat ? 0.62 : 0.59));
    const ps = Math.max(0.82, Math.min(1.55, hw / (0.125 * m)));
    const mp = m * ps;
    const md = m * Math.min(ps, 1.08);
    const NX = 10, NY = 8;

    // Width profile per tier: softVest hugs ribs with subtle waist taper & scoop neck;
    // plateCarrier/swatVest have authentic SAPI hexagonal shooter's-cut top bevels
    const wFront = isSoft
      ? (v) => hw * (0.94 + 0.08 * Math.sin(Math.PI * v))
      : (v) => hw * _lerp(1.0, 0.64, _sm((v - 0.58) / 0.42));
    const wBack = isSoft
      ? (v) => hw * (0.96 + 0.06 * Math.sin(Math.PI * v))
      : (v) => hw * 1.03 * _lerp(1.0, 0.84, _sm((v - 0.72) / 0.28));
    // Soft vest has a real U/V scoop neckline so shirt collar/tie shows cleanly!
    const yTopFront = isSoft
      ? (u) => { const d = Math.abs(2 * u - 1); return yT - 0.055 * m * Math.pow(Math.max(0, 1 - d * 1.45), 1.6); }
      : null;

    const Tfront = (isSoft ? 0.015 : (isSwat ? 0.034 : 0.028)) * m;
    const Tback  = Tfront * 0.90;
    const maxBr  = (isSoft ? 0.014 : 0.026) * m;

    const sf = _panelSurface(ch, 1, wFront, yB, yT, yTopFront, clr + 0.003 * m, NX, NY, m, isSoft ? 2 : 5, maxBr); yield;
    const F0 = _panelBag(B, sf, Tfront, isSoft ? 0.045 : 0.075, NX - 1, NY - 1, mainC, trimC, innerC, isSoft ? 4 : 0); yield;
    const sb = _panelSurface(ch, -1, wBack, yB + 0.008 * m, yT + 0.015 * m, null, clr + 0.003 * m, NX, NY, m, isSoft ? 2 : 5, maxBr); yield;
    const B0 = _panelBag(B, sb, Tback, isSoft ? 0.045 : 0.075, NX - 1, NY - 1, mainC, trimC, innerC, isSoft ? 4 : 0);

    // ---- SHOULDER STRAPS OVER THE TRAPEZIUS (never a strapless tube top!) ----
    const sw = (isSoft ? 0.052 : (isSwat ? 0.058 : 0.052)) * mp;
    const sth = (isSoft ? 0.008 : 0.013) * m;
    const xs = Math.max(hw * (isSoft ? 0.66 : 0.58), S.nRx + 0.018 * m + sw / 2);
    const sPaths = {};
    for (const s of [1, -1]) {
      yield;
      const uF = Math.min(0.95, Math.max(0.05, 0.5 + 0.5 * s * xs / Math.max(0.05, wFront(0.96))));
      const uB = Math.min(0.95, Math.max(0.05, 0.5 - 0.5 * s * xs / Math.max(0.05, wBack(0.96))));
      const pf = F0.P(uF, 0.96), pb = B0.P(uB, 0.96);
      let zf = -1e9, zb = 1e9;
      for (const dx of [-sw / 2, 0, sw / 2]) for (const dy of [0, 0.03, 0.06, 0.09]) {
        zf = Math.max(zf, ch.torsoFrontZ(s * xs + dx, pf[1] + dy * m));
        zb = Math.min(zb, ch.torsoBackZ(s * xs + dx, pb[1] + dy * m));
      }
      const zF = Math.max(pf[2] - 0.008 * m, zf + clr + sth);
      const zB = Math.min(pb[2] + 0.008 * m, zb - clr - sth);
      const path = _shoulderPath(S, s * xs, zF, pf[1], zB, pb[1], clr + 0.006 * m, 18, sw, ch);
      sPaths[s] = path;
      _strap(B, path.pts, path.nrm, sw, sth, mainC, trimC);
      // Padded shoulder comfort sleeve on plateCarrier & swatVest
      if (isPlate) {
        const pPts = path.pts.slice(4, 15), pNrm = path.nrm.slice(4, 15);
        _strap(B, pPts.map((p, k) => _add(p, pNrm[k], sth * 0.7)), pNrm, sw * 1.24, 0.009 * m, _tone(mainC, 0.08), trimC);
        // Front quick-release polymer buckle at chest-strap junction
        const bf = _bagFrame(F0, uF, 0.89);
        _box(B, bf, 0, 0, 0.008 * md, sw * 0.82, 0.040 * mp, 0.015 * md, buckC);
        _box(B, bf, 0, 0, 0.015 * md, sw * 0.54, 0.014 * mp, 0.006 * md, _tone(buckC, 0.25));
      } else {
        // Soft vest velcro shoulder adjustment tab
        const bf = _bagFrame(F0, uF, 0.90);
        _box(B, bf, 0, 0, 0.003 * md, sw * 0.88, 0.044 * mp, 0.005 * md, velC);
      }
    }

    // ---- CUMMERBUND / SIDE CLOSURE STRAPS AROUND THE REAL TORSO SECTION ----
    yield;
    const cy0 = yB + 0.014 * m;
    const cy1 = Math.min(cy0 + (isSwat ? 0.145 : (isSoft ? 0.120 : 0.130)) * mp, yT - 0.08 * m);
    const NS = CBZ.bodySection.NS;
    const span = CBZ.bodySection.span(ch, cy0, cy1, 4).map((p) => p.slice());
    for (let pass = 0; pass < 3; pass++) for (let j = 0; j < NS; j++) {
      const a = span[(j + NS - 1) % NS], b = span[j], c = span[(j + 1) % NS];
      const ra = Math.hypot(a[0], a[1]), rb = Math.hypot(b[0], b[1]) || 1, rc = Math.hypot(c[0], c[1]);
      const want = (ra + rc) / 2;
      if (want > rb) span[j] = [b[0] * want / rb, b[1] * want / rb];
    }
    yield;
    const Tc = (isSoft ? 0.008 : (isSwat ? 0.018 : 0.013)) * m;
    const ringAt = (j, off) => { const p = span[j % NS], r = Math.hypot(p[0], p[1]) || 1; return [p[0] * (r + off) / r, p[1] * (r + off) / r]; };
    const outerRing = [];
    for (let j = 0; j < NS; j++) outerRing.push(ringAt(j, clr + Tc));
    const bandF = (deg) => {
      const th = deg * Math.PI / 180, p = CBZ.bodySection.at(outerRing, th);
      return _frame([p[0], (cy0 + cy1) / 2, p[1]], CBZ.bodySection.normal(span, th));
    };
    const buildBand = (yLo, yHi, off, thick, col, edg, sideOnly) => {
      for (let j = 0; j < NS; j++) {
        if (sideOnly) {
          const deg = (j / NS) * 360;
          const inSide = (deg >= 32 && deg <= 148) || (deg >= 212 && deg <= 328);
          if (!inSide) continue;
        }
        const a0 = ringAt(j, off), a1 = ringAt(j + 1, off);
        const b0 = ringAt(j, off + thick), b1 = ringAt(j + 1, off + thick);
        const n0 = CBZ.bodySection.normal(span, j / NS * Math.PI * 2);
        const n1 = CBZ.bodySection.normal(span, (j + 1) / NS * Math.PI * 2);
        B.q(B.v([b0[0], yLo, b0[1]], n0, col), B.v([b1[0], yLo, b1[1]], n1, col), B.v([b1[0], yHi, b1[1]], n1, col), B.v([b0[0], yHi, b0[1]], n0, col));
        B.q(B.v([a0[0], yLo, a0[1]], _neg(n0), innerC), B.v([a1[0], yLo, a1[1]], _neg(n1), innerC), B.v([a1[0], yHi, a1[1]], _neg(n1), innerC), B.v([a0[0], yHi, a0[1]], _neg(n0), innerC));
        for (const [yy, up] of [[yLo, -1], [yHi, 1]]) {
          B.q(B.v([a0[0], yy, a0[1]], [0, up, 0], edg), B.v([a1[0], yy, a1[1]], [0, up, 0], edg), B.v([b1[0], yy, b1[1]], [0, up, 0], edg), B.v([b0[0], yy, b0[1]], [0, up, 0], edg));
        }
      }
    };
    if (isSoft) {
      // Patrol Kevlar vest: two neat horizontal elastic/velcro waist straps on each side
      const hS = (cy1 - cy0) * 0.34;
      buildBand(cy0 + 0.004 * m, cy0 + 0.004 * m + hS, clr, Tc, buckC, trimC, true);
      buildBand(cy1 - 0.004 * m - hS, cy1 - 0.004 * m, clr, Tc, buckC, trimC, true);
      // Chest velcro strip + subtle mic loop + lower waist closure flap
      const fVel = _bagFrame(F0, 0.5, 0.72);
      _box(B, fVel, 0, 0, 0.003 * md, 0.14 * mp, 0.032 * mp, 0.005 * md, velC);
      const fMic = _bagFrame(F0, 0.22, 0.80);
      _box(B, fMic, 0, 0, 0.004 * md, 0.026 * mp, 0.012 * mp, 0.007 * md, buckC);
      const fHem = _bagFrame(F0, 0.5, 0.12);
      _box(B, fHem, 0, 0, 0.003 * md, hw * 1.45, 0.036 * mp, 0.005 * md, trimC);
    } else if (!isSwat) {
      // Tactical Plate Carrier: 3-band skeletal MOLLE cummerbund
      const gap = (cy1 - cy0) / 3, bh = gap * 0.68;
      for (let r = 0; r < 3; r++) buildBand(cy0 + r * gap, cy0 + r * gap + bh, clr, Tc, webC, trimC, false);
      // 3D MOLLE webbing rows on front & back plate bags
      _molle(B, F0, 5, 0.09, 0.62, 0.0115 * m, 0.0042 * m, webC, trimC, 8, m);
      _molle(B, B0, 6, 0.09, 0.80, 0.0115 * m, 0.0042 * m, webC, trimC, 8, m);
      // Upper chest velcro loop admin panel + dark zip border
      const fAd = _bagFrame(F0, 0.5, 0.78);
      _box(B, fAd, 0, 0, 0.0035 * md, 0.145 * mp, 0.056 * mp, 0.006 * md, velC);
      _box(B, fAd, 0, 0.030 * mp, 0.005 * md, 0.135 * mp, 0.008 * mp, 0.004 * md, buckC);
      // 3 sculpted open-top rifle magazine pouches + dark polymer mags + bungee pull tabs
      for (let k = 0; k < 3; k++) {
        const u = _lerp(0.20, 0.80, k / 2);
        const Fm = _bagFrame(F0, u, 0.28);
        _softPouch(B, Fm, 0, 0, 0, 0.072 * mp, 0.118 * mp, 0.044 * md, _tone(mainC, -0.05), trimC, null);
        // Protruding matte polymer AR/M4 magazine + bungee retention cord & pull tab
        _box(B, Fm, 0, 0.072 * mp, 0.020 * md, 0.058 * mp, 0.032 * mp, 0.026 * md, polyC, buckC);
        _box(B, Fm, 0, 0.078 * mp, 0.035 * md, 0.012 * mp, 0.034 * mp, 0.007 * md, buckC);
      }
      // Rear rescue drag handle
      const fh = _bagFrame(B0, 0.5, 0.94);
      _box(B, fh, 0, 0.008 * m, 0.008 * m, 0.115 * mp, 0.028 * mp, 0.014 * m, trimC);
    } else {
      // SWAT Heavy Entry Plate Carrier
      buildBand(cy0, cy1, clr, Tc, mainC, trimC, false);
      // 2 webbing courses around the heavy cummerbund
      for (const f of [0.30, 0.70]) {
        const yy = _lerp(cy0, cy1, f);
        buildBand(yy - 0.011 * m, yy + 0.011 * m, clr + Tc, 0.003 * m, webC, trimC, false);
      }
      yield;
      // Contoured ballistic throat/collarbone yoke
      _throatYoke(B, ch, S, F0, clr, _tone(mainC, 0.06), trimC, m); yield;
      // Crisp 3D MOLLE webbing rows on front & back plates
      _molle(B, F0, 5, 0.09, 0.62, 0.0115 * m, 0.0045 * m, webC, trimC, 8, m);
      _molle(B, B0, 5, 0.09, 0.74, 0.0115 * m, 0.0045 * m, webC, trimC, 8, m);
      // Front upper-chest velcro placard (clean matte dark tactical border + crisp subtle ID strip)
      const fPl = _bagFrame(F0, 0.5, 0.79);
      _box(B, fPl, 0, 0, 0.004 * md, 0.155 * mp, 0.056 * mp, 0.007 * md, velC);
      _box(B, fPl, 0, 0, 0.0085 * md, 0.125 * mp, 0.026 * mp, 0.003 * md, 0x353b47);
      // 3 sculpted flapped tactical rifle mag pouches across lower front
      for (let k = 0; k < 3; k++) {
        const u = _lerp(0.20, 0.80, k / 2);
        const Fm = _bagFrame(F0, u, 0.27);
        _softPouch(B, Fm, 0, 0, 0, 0.072 * mp, 0.122 * mp, 0.048 * md, _tone(mainC, 0.08), trimC, _tone(mainC, -0.10));
        _box(B, Fm, 0, 0.072 * mp, 0.020 * md, 0.056 * mp, 0.024 * mp, 0.024 * md, polyC, buckC);
      }
      // Left shoulder PTT radio mic + cable
      const fPtt = _bagFrame(F0, 0.86, 0.80);
      _softPouch(B, fPtt, 0, 0, 0, 0.038 * mp, 0.052 * mp, 0.022 * md, polyC, buckC, null);
      yield;
      // Side utility/flashbang pouches positioned cleanly behind arm swing
      const fR = bandF(-144);
      _softPouch(B, fR, 0, 0, 0, 0.068 * mp, 0.115 * mp, 0.050 * md, _tone(mainC, 0.06), trimC, buckC);
      const fL = bandF(146);
      _softPouch(B, fL, 0, -0.006 * mp, 0, 0.095 * mp, 0.118 * mp, 0.052 * md, _tone(mainC, 0.06), trimC, buckC);
      // Tactical back: rear placard + compact breaching/hydration pack + radio + slim whip antenna + drag handle
      const bPl = _bagFrame(B0, 0.5, 0.83);
      _box(B, bPl, 0, 0, 0.004 * md, 0.175 * mp, 0.062 * mp, 0.007 * md, velC);
      _box(B, bPl, 0, 0, 0.0085 * md, 0.140 * mp, 0.028 * mp, 0.003 * md, 0x353b47);
      const bPk = _bagFrame(B0, 0.44, 0.42);
      _softPouch(B, bPk, 0, 0, 0, 0.195 * mp, 0.225 * mp, 0.058 * md, _tone(mainC, 0.05), trimC, _tone(mainC, -0.08));
      // Compression straps across rear pack
      _box(B, bPk, 0, 0.045 * mp, 0.060 * md, 0.198 * mp, 0.018 * mp, 0.006 * md, buckC);
      _box(B, bPk, 0, -0.045 * mp, 0.060 * md, 0.198 * mp, 0.018 * mp, 0.006 * md, buckC);
      // Back-left tactical radio + whip antenna
      const bRad = _bagFrame(B0, 0.85, 0.62);
      _softPouch(B, bRad, 0, 0, 0, 0.062 * mp, 0.132 * mp, 0.042 * md, polyC, buckC, null);
      _tube(B, [_at(bRad, -0.014 * mp, 0.066 * mp, 0.022 * md), _at(bRad, -0.022 * mp, 0.30 * mp, 0.058 * md)], 0.0045 * m, buckC, 5);
      // Rear rescue drag handle
      const fh = _bagFrame(B0, 0.5, 0.96);
      _box(B, fh, 0, 0.008 * m, 0.009 * m, 0.120 * mp, 0.028 * mp, 0.014 * m, trimC);
    }

    yield;
    const geo = B.geometry();
    geo.userData.armorMeta = { yB: yB, yT: yT, cy0: cy0, cy1: cy1, hw: hw };
    return (ARMOR_GEO[key] = geo);
  }
  CBZ.cityArmorBuild = buildCityArmorGeo;

  // ---- SCULPTED CURVED DELTOID BALLISTIC SHOULDER PAD (replaces cube blocks!)
  // Anatomically curved 165-deg ballistic brassard hugging the upper-arm loft
  // with tapered shield bottom, padded baffle ribs, edge binding, and elastic
  // bicep cinch strap. Cached per (limb geometry dims, side, colour).
  const DELT_GEO = new Map();
  function buildDeltoidPadGeo(ch, arm, hex) {
    const g = arm && arm.geometry, L = g && g.userData && g.userData.limb, root = arm && arm.parent;
    if (!L || !CBZ.humanLimbHalfAt || !root) return null;
    const out = (root.position && root.position.x < 0) ? -1 : 1;
    const m = 1 / _scaleOf(ch);
    const col = hex != null ? hex : ARMOR_KITS.swatVest.color;
    const key = L.y0.toFixed(4) + "|" + L.sy.toFixed(4) + "|" + L.sx.toFixed(4) + "|" + L.sz.toFixed(4) + "|" + out + "|" + col;
    if (DELT_GEO.has(key)) return DELT_GEO.get(key);
    if (CBZ.cutFirst) CBZ.cutFirst(() => buildDeltoidPadGeo(ch, arm, hex));

    const B = new ArmorBuilder(5.2 / m);
    const r0 = L.rows[0], domeH = Math.max(r0[1] * L.sx, r0[2] * L.sz);          // (the top of the arm is a ball: character.js LIMB_SHAPES.armUp)
    const clr = 0.005 * m, T = 0.015 * m;
    const yTop = L.y0 + domeH * 0.62;
    const yBot = L.y0 - 0.185 * m;
    const trimC = _tone(col, -0.34), baffleC = _tone(col, 0.09), strapC = 0x15171b;
    const NV = 7, NA = 10;
    const outer = [], inner = [];
    for (let j = 0; j <= NV; j++) {
      const vj = j / NV;                                   // 0 = bottom tip, 1 = shoulder top
      const y = _lerp(yBot, yTop, vj);
      const h = CBZ.humanLimbHalfAt(g, Math.min(L.y0, y));
      // Smooth dome taper near shoulder top so the cap follows the deltoid ball
      const domeFrac = y > L.y0 ? Math.min(0.92, (y - L.y0) / Math.max(0.01, domeH)) : 0;
      const domeMul = Math.sqrt(Math.max(0.18, 1 - domeFrac * domeFrac * 0.78));
      // Shield-shaped angular span: narrower rounded point at bottom, fuller over deltoid
      const maxA = (0.92 + 0.56 * Math.sin(Math.pow(vj, 0.72) * Math.PI * 0.88)) * (1 - 0.12 * domeFrac);
      const thick = T * (0.55 + 0.45 * Math.sin(vj * Math.PI)) * (1 + 0.14 * Math.sin(vj * Math.PI * 3));
      const isBaffleSeam = (j === 2 || j === 5);
      const rowO = [], rowI = [];
      for (let i = 0; i <= NA; i++) {
        const ui = i / NA * 2 - 1;                         // -1 = rear, 0 = outer side, +1 = front
        const ang = ui * maxA;
        // Outward normal on the arm's outer hemisphere (+out along X, sin along Z)
        const nx = out * Math.cos(ang), nz = Math.sin(ang);
        const ny = domeFrac * 0.68;
        const nn = _norm([nx, ny, nz]);
        const rx = (h.hx * domeMul + clr), rz = (h.hz * domeMul + clr);
        const pi = [rx * nx, y, h.cz + rz * nz];
        const edgeFade = 1 - 0.55 * Math.pow(Math.abs(ui), 3);
        const po = _add(pi, nn, thick * edgeFade);
        const cV = (j === 0 || j === NV || i === 0 || i === NA) ? trimC : (isBaffleSeam ? trimC : (j === 3 || j === 4 ? baffleC : col));
        rowI.push(B.v(pi, _neg(nn), trimC));
        rowO.push(B.v(po, nn, cV));
      }
      outer.push(rowO); inner.push(rowI);
    }
    for (let j = 0; j < NV; j++) for (let i = 0; i < NA; i++) {
      B.q(outer[j][i], outer[j][i + 1], outer[j + 1][i + 1], outer[j + 1][i]);
      B.q(inner[j][i], inner[j + 1][i], inner[j + 1][i + 1], inner[j][i + 1]);
    }
    // Close perimeter edge binding cleanly around all 4 borders
    const closeEdge = (arrO, arrI) => {
      for (let k = 0; k < arrO.length - 1; k++) {
        const aO = arrO[k], bO = arrO[k + 1], aI = arrI[k], bI = arrI[k + 1];
        const p0 = [B.p[aO * 3], B.p[aO * 3 + 1], B.p[aO * 3 + 2]];
        const p1 = [B.p[bO * 3], B.p[bO * 3 + 1], B.p[bO * 3 + 2]];
        const q0 = [B.p[aI * 3], B.p[aI * 3 + 1], B.p[aI * 3 + 2]];
        const q1 = [B.p[bI * 3], B.p[bI * 3 + 1], B.p[bI * 3 + 2]];
        const en = _norm(_cross(_sub(p1, p0), _sub(q0, p0)));
        B.q(B.v(q0, en, trimC), B.v(q1, en, trimC), B.v(p1, en, trimC), B.v(p0, en, trimC));
      }
    };
    closeEdge(outer[0], inner[0]);
    closeEdge(outer[NV].slice().reverse(), inner[NV].slice().reverse());
    closeEdge(outer.map((r) => r[0]).reverse(), inner.map((r) => r[0]).reverse());
    closeEdge(outer.map((r) => r[NA]), inner.map((r) => r[NA]));

    // Thin black elastic bicep retention band wrapping around the arm near the lower pad
    const yStr = _lerp(yBot, yTop, 0.24), hStr = CBZ.humanLimbHalfAt(g, yStr), sHalf = 0.011 * m, NS = 16;
    let prevR = null;
    for (let i = 0; i <= NS; i++) {
      const a = i / NS * Math.PI * 2, nx = Math.cos(a), nz = Math.sin(a);
      const nn = [nx, 0, nz];
      const p = [(hStr.hx + clr * 0.85) * nx, yStr, hStr.cz + (hStr.hz + clr * 0.85) * nz];
      const r = [B.v(_add(p, [0, 1, 0], sHalf), nn, strapC), B.v(_add(p, [0, 1, 0], -sHalf), nn, strapC)];
      if (prevR) B.q(prevR[1], r[1], r[0], prevR[0]);
      prevR = r;
    }

    const outGeo = B.geometry();
    DELT_GEO.set(key, outGeo);
    return outGeo;
  }
  CBZ.cityArmorDeltoidGeo = buildDeltoidPadGeo;

  function dimGeo(d) { return (CBZ.boxGeom && d) ? CBZ.boxGeom(d[0], d[1], d[2]) : null; }
  function vestGeo(ch, fit, kitId) {
    return buildCityArmorGeo(ch, kitId) || dimGeo(fit.vest);
  }

  if (CBZ.CONFIG && CBZ.CONFIG.CITY_ARMOR_REFIT == null) CBZ.CONFIG.CITY_ARMOR_REFIT = true;
  const CHEST_KINDS = { vest: 1, vestHi: 1 };
  function shoulderCap(ch, arm) {
    const g = arm.geometry, L = g && g.userData && g.userData.limb, root = arm.parent;
    if (!L || !CBZ.humanLimbHalfAt || !root) return null;
    const out = (root.position && root.position.x < 0) ? -1 : 1;
    const h = CBZ.humanLimbHalfAt(g, L.y0 - 0.06 * L.sy);
    const r0 = L.rows[0], domeH = Math.max(r0[1] * L.sx, r0[2] * L.sz);          // (the top of the arm is a ball: character.js LIMB_SHAPES.armUp)
    const stand = 0.025, c = clearance() || 0.01;
    const w = h.hx + stand, top = L.y0 + domeH + c, bot = L.y0 - 0.14;
    return { dims: [w, top - bot, 2 * (h.hz + stand)], x: out * w / 2, y: (top + bot) / 2, z: h.cz };
  }
  function refitRig(ch) {
    if (CBZ.CONFIG && CBZ.CONFIG.CITY_ARMOR_REFIT === false) return false;
    if (!ch || !ch.body || !ch.body.children || !ch.body.children.length) return false;
    let fit = null;
    const kids = ch.body.children;
    for (let i = 0; i < kids.length; i++) {
      const m = kids[i], kind = m && m.userData && m.userData.armorKind;
      if (!kind || !CHEST_KINDS[kind]) continue;
      if (!fit) fit = armorFit(ch);
      if (kind === "vest") {
        const gm = vestGeo(ch, fit, m.userData.kitId);
        if (gm) {
          m.geometry = gm;
          if (gm.userData && gm.userData._bodyLocal) {
            m.material = armorMaterial() || m.material;
            m.position.set(0, 0, 0);
          } else {
            m.position.set(0, fit.vestY, 0);
          }
        }
      }
    }
    if (fit) setArmsClear(ch, fit);
    return !!fit;
  }
  CBZ.cityArmorRefit = refitRig;
  // lazy idempotent wrap (bling.js pattern — outfits.js may load either side of us)
  function wrapRecolor() {
    const orig = CBZ.cityRecolorRig;
    if (typeof orig !== "function" || orig._armorWrapped) return !!(orig && orig._armorWrapped);
    const w = function (ch) { const r = orig.apply(this, arguments); try { refitRig(ch); } catch (e) {} return r; };
    w._armorWrapped = true; w._armorOrig = orig;
    CBZ.cityRecolorRig = w;
    return true;
  }
  let _wRecolor = wrapRecolor();

  /* ---- RATCHET (CLAUDE.md law #5): CBZ.armorFitAudit() ---------------------
     Counts SAME-FACING coplanar face pairs between every mounted chest-armor
     piece and the garment surfaces it is worn over (chest / waist / pelvis /
     jacket shell), across every live armored body including the player. A
     coplanar same-facing pair IS the z-fight stipple the owner reports as
     flicker, so with the recolor wrap above this is structurally 0 — pinned in
     tools/math-gate.mjs. EPS 0.004 sits under the 0.01 clearance law and far
     above float noise. */
  const AUDIT_EPS = 0.004;
  function facePlanes(dims, x, y, z) {
    return { xp: x + dims.width / 2, xn: x - dims.width / 2,
             yp: y + dims.height / 2, yn: y - dims.height / 2,
             zp: z + dims.depth / 2, zn: z - dims.depth / 2 };
  }
  function garmentPlanes(ch) {
    const out = [];
    const s = ch && ch.skinSlots; if (!s) return out;
    function push(mesh, label, extraY, extraZ) {
      if (!mesh || !mesh.position) return;
      const d = boxDims(mesh); if (!d) return;
      out.push({ label, p: facePlanes(d, mesh.position.x, (extraY || 0) + mesh.position.y, (extraZ || 0) + mesh.position.z) });
    }
    push(s.torso && s.torso[0], "chest");
    push(s.torso && s.torso[1], "waist");
    push(s.pelvis && s.pelvis[0], "pelvis");
    const jm = ch._jacketMesh, chest = s.torso && s.torso[0];
    if (jm && jm.visible && chest && chest.position) push(jm, "shell", chest.position.y, chest.position.z);
    return out;
  }
  function auditRig(ch, res) {
    if (!ch || !ch.body || !ch.body.children) return;
    let garments = null;
    for (const m of ch.body.children) {
      const kind = m && m.userData && m.userData.armorKind;
      if (!kind || !CHEST_KINDS[kind]) continue;
      if (!garments) { garments = garmentPlanes(ch); res.armored++; }
      const d = boxDims(m); if (!d) continue;
      const ap = facePlanes(d, m.position.x, m.position.y, m.position.z);
      for (const gp of garments) for (const f in ap) {
        if (Math.abs(ap[f] - gp.p[f]) < AUDIT_EPS) {
          res.coplanar++;
          if (res.sample.length < 6) res.sample.push(kind + "." + f + "==" + gp.label + "." + f + "@" + ap[f].toFixed(3));
        }
      }
    }
  }
  CBZ.armorFitAudit = function () {
    const res = { armored: 0, coplanar: 0, sample: [] };
    const pools = [CBZ.cityCops, CBZ.cityPeds];
    for (const pool of pools) if (pool) for (const p of pool) { if (p && p.char) auditRig(p.char, res); }
    if (CBZ.playerChar) auditRig(CBZ.playerChar, res);
    return res;
  };

  // build the pooled meshes for ONE chest kit + helmet onto a rig, push into out[].
  function mountKitMeshes(an, kitId, out) {
    const k = kit(kitId);
    if (!k || !an) return;
    const fit = armorFit(an.ch);
    // tiny local mounter: pooled part + material + position onto a parent
    function put(parent, kind, mat2, x, y, z) {
      if (!mat2) return null;
      const p = acquire(kind);
      if (!p) return null;
      p.material = mat2; p.position.set(x, y, z); parent.add(p); out.push(p);
      return p;
    }
    if (k.slot === "chest" && an.body && an.body.add) {
      const vest = acquire("vest");
      if (vest) {
        vest.userData.kitId = k.id;
        const gm = vestGeo(an.ch, fit, k.id);
        const bodyLocal = !!(gm && gm.userData && gm.userData._bodyLocal);
        if (gm) vest.geometry = gm;
        vest.material = bodyLocal ? (armorMaterial() || matFor(k.id, k.color)) : matFor(k.id, k.color);
        vest.position.set(0, bodyLocal ? 0 : (fit.vestY != null ? fit.vestY : 1.40), 0);
        an.body.add(vest); out.push(vest);
      }
      // the arms are carried clear of the carrier's sides (armClear above)
      if (vest && an.ch) { vest._armorBody = an.ch; setArmsClear(an.ch, fit); if (CBZ.dutyKit && CBZ.dutyKit.over && vest.geometry && vest.geometry.userData && vest.geometry.userData._bodyLocal) CBZ.dutyKit.over(an.ch, vest.geometry); }
      // SWAT heavy entry carrier -> sculpted curved deltoid ballistic brassards
      // mounted on each upper arm so they swing naturally with the shoulder.
      if (k.id === "swatVest" && redesignOn() && an.ch) {
        const arms = (an.ch.skinSlots && an.ch.skinSlots.arms) || [];
        const padMat = armorMaterial() || matFor(k.id, k.color);
        for (let i = 0; i < arms.length; i++) {
          const a = arms[i];
          if (!a) continue;
          const dg = buildDeltoidPadGeo(an.ch, a, k.color);
          if (dg) {
            const p = put(a, "shPad", padMat, 0, 0, 0);
            if (p) p.geometry = dg;
          } else {
            const cap = shoulderCap(an.ch, a);
            if (!cap) continue;
            const p = put(a, "shPad", matFor(k.id, k.color), cap.x, cap.y, cap.z);
            if (p) { const gp = dimGeo(cap.dims); if (gp) p.geometry = gp; }
          }
        }
      }
    } else if (k.slot === "head" && an.ch && CBZ.headwear) {
      // the ballistic helmet is entities/headwear.js's fitted lid (shell over
      // pads, rails, NVG shroud, chinstrap) on the "armor" owner — it outranks
      // the role cap, which comes back the moment the helmet is taken off. The
      // group rides out[] like any mounted piece so every strip path (recast,
      // corpse loot, ARMOR GONE, respawn) releases it through releaseMesh.
      const grp = CBZ.headwear.wear(an.ch, "ballistic", { owner: "armor", variant: "swat", color: k.color });
      // (the rig rides a plain property, not userData: Object3D.copy JSON-clones
      // userData and a rig is cyclic)
      if (grp) { grp.userData.armorKind = "helmet"; grp._armorRig = an.ch; out.push(grp); }
    }
  }

  // ---- kit math: derive pool/absorb from a {chest,head} kit map -------------
  function kitPts(kitMap) {
    let pts = 0;
    if (!kitMap) return 0;
    const c = kit(kitMap.chest), h = kit(kitMap.head);
    if (c) pts += c.pts | 0;
    if (h) pts += h.pts | 0;
    return pts;
  }
  function kitAbsorb(kitMap) {
    const c = kitMap && kit(kitMap.chest);
    return c && c.absorb != null ? c.absorb : BASE_ABSORB;
  }
  function kitHeadFrac(kitMap) {
    const h = kitMap && kit(kitMap.head);
    return h && h.headFrac != null ? h.headFrac : BASE_HEADFRAC;
  }

  // ============================================================
  //  PLAYER
  // ============================================================
  let _pMeshes = null;   // pooled meshes currently on the player rig

  function playerAnchors() {
    const ch = CBZ.playerChar;
    if (!ch) return null;
    // `ch` rides along so mountKitMeshes can MEASURE the body it is armouring
    // (armorFit) instead of assuming the adult male it was authored against.
    return { ch: ch, body: ch.body, neck: ch.neck };
  }
  function unmountPlayer() {
    if (!_pMeshes) return;
    for (let i = 0; i < _pMeshes.length; i++) releaseMesh(_pMeshes[i]);
    _pMeshes = null;
  }
  // (re)mirror the player's worn kit as meshes — strip then mount from _armorKit.
  function syncPlayerMesh(preview) {
    unmountPlayer();
    const P = CBZ.player; if (!P || !P._armorKit) return;
    const an = playerAnchors();
    if (!an) return;
    const out = [];
    const fit = kit(preview);
    const chest = fit?.slot === "chest" ? fit.id : P._armorKit.chest;
    const head = fit?.slot === "head" ? fit.id : P._armorKit.head;
    if (chest) mountKitMeshes(an, chest, out);
    if (head) mountKitMeshes(an, head, out);
    if (out.length) _pMeshes = out;
  }
  CBZ.cityArmorPlayerResync = () => syncPlayerMesh();
  // A fitting swaps only meshes. Damage, saves and other players read
  // the purchased slots and never the item on trial.
  CBZ.cityArmorTryOn = id => syncPlayerMesh(id);

  // Each piece keeps its own wear. The HUD still draws the aggregate.
  function publishKit(P) {
    const left = P._armorLeft;
    P._armorMax = kitPts(P._armorKit);
    P._armor = left.head + left.chest;
    P._armorAbsorb = kitAbsorb(P._armorKit);
    P._armorHeadFrac = kitHeadFrac(P._armorKit);
    syncPlayerMesh();
    CBZ.cityHudDirty?.();
  }
  CBZ.cityArmorUpgrade = function (id) {
    const P = CBZ.player, k = kit(id);
    if (!P || !k) return false;
    const worn = kit(P._armorKit?.[k.slot]);
    if (!worn || worn.pts < k.pts) return true;
    return worn.id === id && P._armorLeft?.[k.slot] < k.pts;
  };
  CBZ.cityEquipArmor = function (id) {
    const P = CBZ.player, k = kit(id);
    if (!P || !k) return false;
    if (!P._armorKit) P._armorKit = { chest: null, head: null };
    if (!P._armorLeft) P._armorLeft = { chest: 0, head: 0 };
    P._armorKit[k.slot] = id;
    P._armorLeft[k.slot] = k.pts;
    publishKit(P);
    return true;
  };
  CBZ.cityArmorHit = function (amount, headshot) {
    const P = CBZ.player, slot = headshot ? "head" : "chest";
    const k = kit(P?._armorKit?.[slot]), left = P?._armorLeft;
    if (!k || !left || !(amount > 0)) return 0;
    const soaked = Math.min(left[slot], amount * (headshot ? 1 - k.headFrac : k.absorb));
    left[slot] -= soaked;
    P._armor = left.head + left.chest;
    if (left[slot] <= 0) {
      P._armorKit[slot] = null;
      if (P._armor <= 0) CBZ.cityArmorBroke();
      else {
        publishKit(P);
        CBZ.city?.note?.(k.name + " broken", 1.4);
      }
    }
    return soaked;
  };
  CBZ.cityArmorSave = function () {
    const P = CBZ.player;
    if (!P || P.dead || !(P._armor > 0) || !P._armorLeft) return null;
    return { ...P._armorKit, remaining: { ...P._armorLeft } };
  };
  CBZ.cityArmorLoad = function (record) {
    const P = CBZ.player;
    if (!P) return;
    clearPlayerArmor();
    if (!record?.remaining) return;
    for (const slot of ["chest", "head"]) {
      const k = kit(record[slot]), pts = record.remaining[slot];
      if (k?.slot !== slot || !Number.isFinite(pts) || pts <= 0) continue;
      P._armorKit[slot] = k.id;
      P._armorLeft[slot] = Math.min(k.pts, pts);
    }
    publishKit(P);
  };

  // ---- the vest is spent: unmount the prop (it visibly comes off) + flash a
  //      note. Called by death.js the instant the pool drains to 0. Keeps the
  //      kit fractions cleared so you're back to bare-flesh absorb.
  CBZ.cityArmorBroke = function () {
    const P = CBZ.player; if (!P) return;
    P._armor = 0; P._armorMax = 0;
    P._armorKit = { chest: null, head: null };
    P._armorLeft = { chest: 0, head: 0 };
    P._armorAbsorb = BASE_ABSORB; P._armorHeadFrac = BASE_HEADFRAC;
    unmountPlayer();
    if (CBZ.city && CBZ.city.note) CBZ.city.note("Your armor's gone.", 1.8);
    else if (CBZ.city && CBZ.city.big) CBZ.city.big("Your armor's gone.");
    if (CBZ.sfx) try { CBZ.sfx("hit"); } catch (e) {}
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  };

  // ---- PED (cop/SWAT) armor: mount visible meshes + set the soak pool/kit ----
  // kitIds is an ordered list e.g. ["swatVest","helmet"]. Sets ped._armor (the
  // pool police.js's cityHurtCop drains), ped._armorKit (ids → the loot drop),
  // and ped._armorMax. Cheap pooled meshes; re-callable after a recast.
  CBZ.cityArmorDressPed = function (ped, kitIds) {
    if (!ped) return false;
    // strip any previous armor meshes first (recast / re-dress)
    if (ped._armorMeshes) { for (let i = 0; i < ped._armorMeshes.length; i++) releaseMesh(ped._armorMeshes[i]); ped._armorMeshes = null; }
    const ids = Array.isArray(kitIds) ? kitIds : (kitIds ? [kitIds] : []);
    const map = { chest: null, head: null };
    let pts = 0;
    for (let i = 0; i < ids.length; i++) {
      const k = kit(ids[i]); if (!k) continue;
      if (k.slot === "chest") map.chest = k.id;
      else if (k.slot === "head") map.head = k.id;
      pts += k.pts | 0;
    }
    ped._armorKit = ids.slice();          // flat id list — police.js copies this to _armorLoot on death
    ped._armorKitMap = map;
    ped._armorMax = pts;
    ped._armor = pts;                      // the soak pool
    // mount meshes (guarded: harness rigs have no body/neck)
    const ch = ped.char;
    const an = ch ? { ch: ch, body: ch.body, neck: ch.neck } : null;
    if (an) {
      const out = [];
      if (map.chest) mountKitMeshes(an, map.chest, out);
      if (map.head)  mountKitMeshes(an, map.head, out);
      if (out.length) ped._armorMeshes = out;
    }
    return true;
  };

  // the shapes of what cityArmorDressPed would put on this body, cut with pauses (then it finds them)
  CBZ.cityArmorSteps = function* (ch, kitIds) {
    for (const id of kitIds) {
      const k = kit(id); if (!k || !ch) continue;
      if (k.slot === "head") { if (CBZ.headwear) yield* CBZ.headwear.steps(ch, "ballistic", { variant: "swat" }); continue; }
      yield* CBZ.charParts(function () {
        vestGeo(ch, armorFit(ch), k.id);
        if (k.id === "swatVest" && redesignOn()) for (const a of (ch.skinSlots && ch.skinSlots.arms) || []) buildDeltoidPadGeo(ch, a, k.color);
      });
    }
  };

  // ---- read a ped's kit record ----
  CBZ.cityArmorKitOf = function (ped) {
    if (!ped) return null;
    return ped._armorKitMap || (ped._armorKit ? { ids: ped._armorKit.slice() } : null);
  };

  // ---- take a corpse's dropped armor onto the player. Reads body._armorLoot
  //      (a flat id list police.js stamps on a downed cop), equips each piece,
  //      clears the loot so it's a one-time take, returns the ids taken. ----
  CBZ.cityLootArmorFromCorpse = function (body) {
    if (!body || !body._armorLoot || !body._armorLoot.length) return null;
    const took = [];
    for (let i = 0; i < body._armorLoot.length; i++) {
      const id = body._armorLoot[i];
      if (CBZ.cityArmorUpgrade(id) && CBZ.cityEquipArmor(id)) took.push(id);
    }
    if (!took.length) return null;
    body._armorLoot = null;
    body._armorTaken = true;
    // the corpse's worn vest mesh comes OFF — it's on you now
    if (body._armorMeshes) { for (let i = 0; i < body._armorMeshes.length; i++) releaseMesh(body._armorMeshes[i]); body._armorMeshes = null; }
    if (took.length) {
      const names = took.map(function (id) { const k = kit(id); return k ? k.name : id; });
      if (CBZ.city && CBZ.city.big) CBZ.city.big("You took their armor: " + names.join(", "));
      else if (CBZ.city && CBZ.city.note) CBZ.city.note("Took their armor", 2);
      if (CBZ.sfx) try { CBZ.sfx("loot"); } catch (e) {}
    }
    return took.length ? took : null;
  };

  // ---- corpse-armor pickup sweep: a downed cop/SWAT carrying _armorLoot offers
  //      its vest to a player who walks over it. Self-contained (the generic
  //      corpse-loot loop in interact.js only scans cityPeds for deadLoot — cop
  //      corpses live in cityCops and carry _armorLoot, not deadLoot). The PROP
  //      transfers on contact: you see the vest leave the body and appear on you.
  const PICK_R2 = 2.6 * 2.6;
  CBZ.onUpdate(38.5, function () {
    if (!g || g.mode !== "city" || g.state !== "playing") return;
    const P = CBZ.player; if (!P || P.dead || !P.pos) return;
    if (CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()) return;     // cuffed: nobody strips a vest with his hands behind him
    const px = P.pos.x, pz = P.pos.z;
    function trySrc(list) {
      if (!list) return false;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        if (!c || !c.dead || !c._armorLoot || !c._armorLoot.length || !c.pos) continue;
        const dx = c.pos.x - px, dz = c.pos.z - pz;
        if (dx * dx + dz * dz <= PICK_R2) { CBZ.cityLootArmorFromCorpse(c); return true; }
      }
      return false;
    }
    // one take per frame is plenty (you walked onto one body)
    if (trySrc(CBZ.cityCops)) return;
    trySrc(CBZ.cityPeds);
  });

  // also fold armor into the generic body-loot path: when interact.js loots a
  // body that happens to carry _armorLoot, take the vest too (lazy idempotent
  // wrap — bling.js pattern, load-order-proof).
  let _wLoot = false;
  function wrapLoot() {
    const orig = CBZ.cityLootCorpse;
    if (typeof orig !== "function" || orig._armorWrapped) return !!(orig && orig._armorWrapped);
    const w = function (ped) {
      const ret = orig.apply(this, arguments);
      try { if (ret && ped && ped._armorLoot && ped._armorLoot.length) CBZ.cityLootArmorFromCorpse(ped); } catch (e) {}
      return ret;
    };
    w._armorWrapped = true; w._armorOrig = orig;
    CBZ.cityLootCorpse = w;
    return true;
  }
  CBZ.onUpdate(38.6, function () {
    if (!_wLoot) _wLoot = wrapLoot();
    if (!_wRecolor) _wRecolor = wrapRecolor();   // outfits.js can load after us
    // drop the player's mesh when we leave city mode (mirror bling.js) so the
    // jail jumpsuit / survival rig never wears a city vest.
    if (g && g.mode !== "city" && _pMeshes) unmountPlayer();
  });

  // ---- death-reset hook: clear the player's kit + pool + meshes on respawn.
  //      Wrap (never replace) CBZ.cityDeathReset — outfits.js pattern. Also runs
  //      a guarded immediate clear if death.js hasn't loaded yet (it does).
  function clearPlayerArmor() {
    const P = CBZ.player; if (!P) return;
    P._armor = 0; P._armorMax = 0;
    P._armorKit = { chest: null, head: null };
    P._armorLeft = { chest: 0, head: 0 };
    P._armorAbsorb = BASE_ABSORB; P._armorHeadFrac = BASE_HEADFRAC;
    unmountPlayer();
  }
  CBZ.cityArmorResetPlayer = clearPlayerArmor;
  (function wrapDeathReset() {
    const orig = CBZ.cityDeathReset;
    if (typeof orig === "function") {
      if (orig._armorWrapped) return;
      const w = function () { const r = orig.apply(this, arguments); try { clearPlayerArmor(); } catch (e) {} return r; };
      w._armorWrapped = true; w._armorOrig = orig;
      CBZ.cityDeathReset = w;
    } else {
      // death.js loads after us in some orders — install a placeholder that the
      // real one can chain through once it lands (re-wrap on first frame).
      let done = false;
      CBZ.onUpdate(38.7, function () {
        if (done) return CBZ.UNHOOK;
        const o = CBZ.cityDeathReset;
        if (typeof o === "function" && !o._armorWrapped) {
          const w = function () { const r = o.apply(this, arguments); try { clearPlayerArmor(); } catch (e) {} return r; };
          w._armorWrapped = true; w._armorOrig = o;
          CBZ.cityDeathReset = w; done = true;
          return CBZ.UNHOOK;
        }
      });
    }
  })();

  // seed the player fields so death.js's reads are always defined, even before
  // the first equip (death.js has its own fallbacks, but this keeps the bar/HUD
  // honest from frame 0).
  (function seed() {
    const P = CBZ.player;
    if (!P) return;
    if (P._armorKit == null) P._armorKit = { chest: null, head: null };
    if (P._armorMax == null) P._armorMax = 0;
    if (P._armor == null) P._armor = 0;
    if (P._armorAbsorb == null) P._armorAbsorb = BASE_ABSORB;
    if (P._armorHeadFrac == null) P._armorHeadFrac = BASE_HEADFRAC;
  })();
})();
