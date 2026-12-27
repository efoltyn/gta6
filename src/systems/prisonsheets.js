/* ============================================================
   systems/prisonsheets.js — A ROPE OUT OF SHEETS.

   A Bedsheet Rope is the way down off a tower (entities/towerwatch.js) and it
   could only be found or bought. Now it is made, by hand, out of what the
   place washes every day:

     TAKE   a sheet out of any linen cart, in the wing's store or the laundry.
            He reaches in and stuffs it up his shirt. An officer who sees it
            tells him to leave it.
     KNOT   on his knees at the foot of his bunk, one sheet at a time: rolled
            into a strip, wrung hard, knotted onto the last one and pulled
            until it bites. Four of them reach the ground from a tower rail.
     LYING  what is done so far stays coiled on the bed when he gets up. An
            officer who looks in and sees it takes it.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.game) return;
  const g = CBZ.game, SH = CBZ.prisonSheets = {};
  const NEED = 4, SEG = 14;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const mix = (a, b, u) => a + (b - a) * u;
  const V3 = (x, y, z) => new THREE.Vector3(x || 0, y || 0, z || 0);
  const E = () => CBZ.econ, W = () => CBZ.prisonWork, P = () => CBZ.player;
  const have = () => (g.inventory && g.inventory.Sheet) || 0;
  const pcell = () => (CBZ.cellblock && CBZ.cellblock.playerCell) || null;
  const S = { tied: 0, part: 0, look: 0 };      // sheets already in the rope on the bed; how far into the next one
  function sfx(id, x, z, o) { if (CBZ.worldSfx) { try { CBZ.worldSfx(id, x, z, o); } catch (e) {} } }
  function say(gd, line) { try { if (CBZ.prisonSay) CBZ.prisonSay(gd, line, { secs: 2.2, force: true }); } catch (e) {} }
  // the officer who can see this spot, nearest first
  function eyesOn(x, y, z, r) {
    let b = null, bd = r;
    for (const gd of CBZ.guards || []) {
      if (!gd || !gd.group || gd.dead || gd.ko > 0 || gd.asleep || gd.tied || gd.bribed > 0) continue;
      const p = gd.group.position, d = Math.hypot(p.x - x, p.z - z);
      if (d < bd && CBZ.guardSeesPoint && CBZ.guardSeesPoint(gd, x, y, z)) { b = gd; bd = d; }
    }
    return b;
  }

  /* ==========================================================
     1. THE CLOTH: a rope of short links between two hands, the flat sheet it
        starts as, and the coil of what is finished.
     ========================================================== */
  let bunk = null, lat = 1, root = null, links = null, flat = null, coil = null, loose = null;
  const CLOTH = 0xd8d4c8, _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = V3(), _a = V3(), _b = V3(), _c = V3(), _up = V3(0, 1, 0), _y = V3(0, 1, 0);
  function build() {
    root = links = flat = coil = loose = null; bunk = null;
    const c = pcell(); if (!c || !c.bunk) return;
    bunk = c.bunk; lat = c.dz !== 0 ? 1 : c.dx;
    root = new THREE.Group(); root.userData.dynamic = true;
    const mat = CBZ.cmat(CLOTH), tag = (m) => { m.userData.dynamic = true; m.castShadow = false; m.receiveShadow = true; m.visible = false; root.add(m); return m; };
    links = tag(new THREE.InstancedMesh(new THREE.CylinderGeometry(1, 1, 1, 7), mat, SEG + 2)); links.frustumCulled = false;
    flat = tag(new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1, 1, 1, 1), mat));
    // the coil: two turns a sheet, no two alike
    coil = new THREE.Group(); coil.userData.dynamic = true; root.add(coil);
    for (let i = 0; i < NEED * 2; i++) {
      const r = 0.135 + 0.018 * ((i * 7) % 3) - 0.004 * i, t = tag(new THREE.Mesh(new THREE.TorusGeometry(r, 0.023, 6, 18), mat));
      root.remove(t); coil.add(t);
      t.rotation.x = Math.PI / 2 + 0.09 * Math.sin(i * 2.3); t.rotation.y = 0.08 * Math.cos(i * 1.7);
      t.position.set(0.012 * Math.sin(i * 2.1), 0.024 + 0.030 * Math.floor(i / 2) + 0.012 * (i & 1), 0.012 * Math.cos(i * 1.3));
    }
    coil.position.set(bunk.x - lat * 0.18, bunk.top + 0.055, bunk.z + 0.80);
    loose = tag(new THREE.Mesh(new THREE.BoxGeometry(0.30, 0.045, 0.24), mat));
    (CBZ.prisonRoot || CBZ.scene).add(root);
    drawCoil();
  }
  function drawCoil() { if (coil) for (let i = 0; i < coil.children.length; i++) coil.children[i].visible = i < S.tied * 2; }
  function link(i, a, b, r) {
    _c.subVectors(b, a); const l = _c.length() || 1e-4;
    _q.setFromUnitVectors(_y, _c.multiplyScalar(1 / l));
    links.setMatrixAt(i, _m.compose(_s.addVectors(a, b).multiplyScalar(0.5), _q, _b2.set(r, l * 1.12, r)));
  }
  const _b2 = V3(), _p0 = V3(), _p1 = V3(), HIDE = new THREE.Matrix4().makeScale(0, 0, 0);
  // from hand to hand, hanging by `sag`, thick `r`, with `knot` 0..1 of a knot in the middle
  function strand(A, B, sag, r, knot, twist) {
    links.visible = true;
    const pt = (u, out) => {
      out.lerpVectors(A, B, u); out.y -= sag * 4 * u * (1 - u);
      const w = 0.010 * Math.sin(u * 26 + twist); out.y += w; out.x += 0.010 * Math.cos(u * 26 + twist);
      return out;
    };
    pt(0, _p0);
    for (let i = 0; i < SEG; i++) { pt((i + 1) / SEG, _p1); const u = (i + 0.5) / SEG; link(i, _p0, _p1, r * (0.86 + 0.18 * Math.sin(u * 40 + twist * 2))); _p0.copy(_p1); }
    // the knot: two fat turns across each other
    if (knot > 0.02) {
      pt(0.5, _s2); const k = 0.030 * knot + r * 0.6;
      _k0.set(_s2.x - k, _s2.y - k * 0.7, _s2.z - k); _k1.set(_s2.x + k, _s2.y + k * 0.7, _s2.z + k); link(SEG, _k0, _k1, r * 1.35);
      _k0.set(_s2.x - k, _s2.y + k * 0.7, _s2.z + k); _k1.set(_s2.x + k, _s2.y - k * 0.7, _s2.z - k); link(SEG + 1, _k0, _k1, r * 1.35);
    } else { links.setMatrixAt(SEG, HIDE); links.setMatrixAt(SEG + 1, HIDE); }
    links.instanceMatrix.needsUpdate = true;
  }
  const _s2 = V3(), _k0 = V3(), _k1 = V3();

  /* ==========================================================
     2. KNOTTING THEM
     ========================================================== */
  const ROLL = 2.2, WRING = 2.6, KNOT = 2.4, PULL = 1.5, ALL = ROLL + WRING + KNOT + PULL;
  function job() {
    const zc = bunk.z + 0.42, X = bunk.x + lat * (bunk.latOut + 0.44), top = bunk.top + 0.055, wx = bunk.x + lat * 0.30;
    let t = S.part * ALL, beat = -1, watch = 0.5;
    const R = V3(), L = V3();
    // his right hand is on the -z side of a bunk to his east, +z of one to his west
    const side = (q) => -q * lat;
    const cloth = (n, v, y) => { if (n === beat) return; beat = n; sfx("cloth", wx, zc, { y: y || top, ref: 1.7, volume: v, gap: 0.15 }); };
    return {
      id: "rope", face: Math.atan2(-lat, 0), posture: "kneel", at: { x: X, z: zc },
      tick: function (dt, j, H) {
        t += dt; S.part = Math.min(0.99, t / ALL);
        H.r.on = H.l.on = true; H.r.stiff = H.l.stiff = 26;
        flat.visible = links.visible = false;
        let u;
        if (t < ROLL) {
          // flat on the blanket, and rolled away from him into a strip
          u = t / ROLL;
          const w = Math.sin(t * 6.4), wide = mix(0.52, 0.055, ease(u)), h = mix(0.012, 0.055, ease(u)), far = wx - lat * (0.26 - wide / 2) * 0.6;
          flat.visible = true; flat.position.set(far, top + h / 2, zc); flat.scale.set(wide, h, 0.84); flat.rotation.y = 0.04 * w;
          for (const q of [1, -1]) {
            const hh = q > 0 ? H.r : H.l;
            hh.kind = "palm"; hh.p.set(far + lat * (wide * 0.5 - 0.02) + lat * 0.035 * w * q, top + h + 0.012, zc + side(q) * 0.21);
            hh.n.set(lat * 0.3, 1, 0).normalize(); hh.along.set(-lat, 0.1, 0);
          }
          H.lean = 0.44 + 0.05 * w; H.twist = 0.03 * w;
          cloth(Math.floor(t * 2.0), 0.24);
        } else if (t < ROLL + WRING) {
          // up off the bed by both ends, and wrung: one fist over, one under
          u = (t - ROLL) / WRING;
          const up = ease(u / 0.22), hard = ease(u / 0.9), k = t * 5.2, y = top + 0.03 + 0.27 * up, half = mix(0.36, 0.27, hard), x = wx + lat * 0.10 * up, w = Math.sin(k);
          grips(R, L, x, y, zc, half, 0.012 * w);
          strand(R, L, 0.10 * (1 - hard) * up, mix(0.036, 0.022, hard), 0, k * 2 * hard);
          fists(H, R, L, 0.9 * w, -0.9 * w);
          H.lean = 0.42 - 0.26 * up; H.twist = 0.05 * w; H.side = 0.02 * w;
          cloth(100 + Math.floor(k / Math.PI), 0.16 + 0.14 * hard, y);
        } else if (t < ROLL + WRING + KNOT) {
          // the end goes over, round and through: the hands meet and pass
          u = (t - ROLL - WRING) / KNOT;
          const a = u * Math.PI * 4, near = Math.sin(clamp(u / 0.9, 0, 1) * Math.PI), half = mix(0.27, 0.075, near), y = top + 0.31 + 0.02 * near, x = wx + lat * (0.10 + 0.05 * near);
          grips(R, L, x, y, zc, half, 0);
          R.y += 0.055 * near * Math.sin(a); R.x += lat * 0.045 * near * Math.cos(a);
          L.y -= 0.035 * near * Math.sin(a); L.x -= lat * 0.030 * near * Math.cos(a);
          strand(R, L, 0.05 + 0.10 * near, 0.022, ease((u - 0.35) / 0.5) * 0.75, 40);
          fists(H, R, L, 0.7 * Math.sin(a), 0.5 * Math.cos(a));
          H.lean = 0.16 + 0.08 * near; H.twist = 0.06 * Math.sin(a) * near;
          cloth(200 + Math.floor(u * 5), 0.20, y);
        } else {
          // twice, hard, with his back in it, until it bites
          const v = t - ROLL - WRING - KNOT, c = (v % 0.72) / 0.72, go = v < 1.44, yank = go ? (c < 0.35 ? -ease(c / 0.35) * 0.35 : ease((c - 0.35) / 0.14) * (1 - 0.6 * ease((c - 0.6) / 0.4))) : 0;
          const half = 0.22 + 0.10 * yank, y = top + 0.30 + 0.03 * yank;
          grips(R, L, wx + lat * (0.10 + 0.05 * Math.max(0, yank)), y, zc, half, 0);
          strand(R, L, 0.055 * (1 - Math.max(0, yank)), 0.021, 0.75 + 0.1 * (1 - Math.max(0, yank)), 40);
          fists(H, R, L, 0.35, -0.35);
          H.lean = 0.18 - 0.20 * Math.max(0, yank); H.r.stiff = H.l.stiff = 44;
          if (c > 0.42 && go) cloth(300 + Math.floor(v / 0.72), 0.42, y);
          if (t >= ALL) {
            if (!E() || !E().takeItem("Sheet")) return true;
            S.tied++; S.part = 0; t = 0; beat = -1; drawCoil();
            sfx("cloth", coil.position.x, coil.position.z, { y: top, ref: 1.8, volume: 0.3, gap: 0.1 });
            if (S.tied >= NEED) { S.tied = 0; drawCoil(); E().addItem("Bedsheet Rope", 1); return true; }
            if (!have()) return true;
          }
        }
        // a man on his knees tying sheets together explains himself
        if ((watch -= dt) <= 0) {
          watch = 0.45;
          const gd = eyesOn(X, 0.9, zc, 12);
          if (gd) { caught(gd, true); return true; }
        }
        return false;
      },
      onEnd: function () { if (flat) flat.visible = false; if (links) links.visible = false; },
    };
    function grips(r, l, x, y, z, half, dy) { r.set(x, y + dy, z + side(1) * half); l.set(x, y - dy, z + side(-1) * half); }
    function fists(H, r, l, tr, tl) {
      for (const q of [1, -1]) {
        const hh = q > 0 ? H.r : H.l, a = q > 0 ? tr : tl;
        hh.kind = "handle"; hh.p.copy(q > 0 ? r : l); hh.axis.set(0, 0, 1); hh.n.set(lat * Math.sin(a) * 0.6 - lat * 0.2, Math.cos(a), 0).normalize();
      }
    }
  }
  // it is his now, and so is every sheet you had for it
  function caught(gd, inHand) {
    const x = coil ? coil.position.x : gd.group.position.x, z = coil ? coil.position.z : gd.group.position.z;
    S.tied = 0; S.part = 0; drawCoil();
    if (inHand && E()) while (have()) E().takeItem("Sheet");
    say(gd, inHand ? "Drop it! Step away from the bed." : "Somebody's been tying sheets in here.");
    if (inHand) { if (CBZ.reportCrime) { try { CBZ.reportCrime(35, { type: "escape" }); } catch (e) {} } gd.investigate = gd.investigate || { x: x, z: z, t: 6, scan: 0, type: "contraband", npts: 1 }; }
    if (CBZ.addHeat) CBZ.addHeat(inHand ? 22 : 12);
    sfx("cloth", x, z, { y: 0.8, ref: 2, volume: 0.35, gap: 0.2 });
  }
  // the coil on the bed, when he is not at it
  function lying(dt) {
    if (!(S.tied > 0) || !coil || (S.look -= dt) > 0) return;
    S.look = 0.8;
    const w = W(); if (w && w.job && w.job() === "rope") return;
    const gd = eyesOn(coil.position.x, coil.position.y, coil.position.z, 5.5);
    if (gd) caught(gd, false);
  }

  /* ==========================================================
     3. OUT OF THE CART
     ========================================================== */
  let cart = null, take = null;
  function carts() {
    cart = null;
    const L = CBZ.pushProps, p = P().pos; if (!L) return;
    let bd = 0.8;
    for (const c of L) {
      if (c.kind !== "cart" || c.mode !== "escape") continue;
      const dx = p.x - clamp(p.x, c.x - c.hx, c.x + c.hx), dz = p.z - clamp(p.z, c.z - c.hz, c.z + c.hz), d = Math.hypot(dx, dz);
      if (d < bd) { bd = d; cart = c; }
    }
    return bd;
  }
  CBZ.prisonSheetTake = function () {
    const c = cart, p = P(), V = CBZ.verbs;
    if (!c || take || !E() || have() >= NEED || !W() || !W().free()) return;
    // over the near rim, a forearm in
    const tx = clamp(p.pos.x, c.x - c.hx + 0.28, c.x + c.hx - 0.28), tz = clamp(p.pos.z, c.z - c.hz + 0.28, c.z + c.hz - 0.28);
    const at = V3(tx, c.y1 - 0.09, tz);
    const got = function () {
      E().addItem("Sheet", 1);
      take = { t: 0, x: tx, y: at.y, z: tz };
      sfx("cloth", tx, tz, { y: 1, ref: 2, volume: 0.36, gap: 0.1 });
      const gd = eyesOn(p.pos.x, 1.1, p.pos.z, 10);
      if (gd) { say(gd, "Leave the linen alone."); E().takeItem("Sheet"); take.back = true; if (CBZ.addHeat) CBZ.addHeat(4); }
    };
    if (V && V.touch) V.touch(p, { key: "linen", arm: "r", kind: "palm", point: at, normal: V3(0, 1, 0), onTouch: got }); else got();
  };
  // out of the heap, folded once against his chest, and up his shirt
  function takeTick(dt) {
    if (!take) return;
    take.t += dt;
    const u = take.t / 0.7, ch = CBZ.playerChar;
    if (u >= 1 || !loose || !ch) { if (loose) loose.visible = false; take = null; return; }
    const p = P().pos, y = ch.group.rotation.y, k = take.back ? Math.sin(u * Math.PI) * 0.4 : ease(u / 0.75);
    loose.visible = true;
    loose.position.set(mix(take.x, p.x + Math.sin(y) * 0.16, k), mix(take.y, (p.y || 0) + 1.10, k) + 0.10 * Math.sin(Math.min(1, u) * Math.PI), mix(take.z, p.z + Math.cos(y) * 0.16, k));
    loose.rotation.set(0.9 * k, y, 0.2 * Math.sin(u * 5));
    const s = take.back ? 1 : 1 - 0.8 * ease((u - 0.6) / 0.4); loose.scale.set(s, 1 + 0.6 * k * (1 - k), s);
  }

  CBZ.prisonRopeGo = function () { const w = W(); if (w && !w.busy() && bunk && have()) w.start(job()); };
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push(
    { id: "linen", act: "@prisonSheetTake", was: "(none: a cart full of sheets nobody could touch)", now: "Take a sheet, at a linen cart" },
    { id: "bed-rope", act: "@prisonRopeGo", was: "(none)", now: "Tie sheets, at the foot of your bunk" }
  );
  function prompts() {
    const w = W(), p = P().pos;
    if (!CBZ.prisonPrompt || !w || w.busy() || !w.free() || CBZ.crawling || (p.y || 0) > 1.2) { cart = null; return; }
    const d = carts();
    if (cart && !take && have() < NEED) CBZ.prisonPrompt("linen", "@prisonSheetTake", "Take a sheet", { at: { x: clamp(p.x, cart.x - cart.hx + 0.2, cart.x + cart.hx - 0.2), y: cart.y1, z: clamp(p.z, cart.z - cart.hz + 0.2, cart.z + cart.hz - 0.2) }, d2: d * d + 0.05, key: "e", bind: true, noReach: true });
    if (!root || !bunk || !have()) return;
    const dx = p.x - (bunk.x + lat * (bunk.latOut + 0.44)), dz = p.z - (bunk.z + 0.42), q = dx * dx + dz * dz;
    if (q > 0.5) return;
    // how many the rope still wants, beside the verb
    CBZ.prisonPrompt("bed-rope", "@prisonRopeGo", "Tie sheets", { at: { x: bunk.x + lat * 0.3, y: bunk.top + 0.30, z: bunk.z + 0.42 }, d2: q * 0.8 + 0.02, key: "g", bind: true, group: "bed-rope", noReach: true, sub: Math.min(NEED, S.tied + have()) + " of " + NEED });
  }

  function reset() { S.tied = S.part = S.look = 0; take = null; drawCoil(); if (loose) loose.visible = false; if (flat) flat.visible = false; if (links) links.visible = false; }
  SH.reset = reset;
  SH.lying = () => S.tied;
  SH.audit = () => ({ tied: S.tied, part: +S.part.toFixed(2), have: have(), carts: (CBZ.pushProps || []).filter((c) => c.kind === "cart" && c.mode === "escape").length });
  SH._t = { job: job, carts: carts };
  let poll = null;
  CBZ.onUpdate(41.68, function (dt) {
    if (g.mode !== "escape") return;
    if (!poll && CBZ.jailBoost && CBZ.jailBoost.newRunWatcher) poll = CBZ.jailBoost.newRunWatcher(0.5);
    if (poll && poll()) reset();
    if (g.state !== "playing" || g.role === "cop" || !P() || !P().pos) return;
    dt = Math.min(0.1, dt || 0);
    takeTick(dt); lying(dt); prompts();
  });
  if (CBZ.definePrison) CBZ.definePrison("systems/prisonsheets.js", build);
  if (CBZ.onPrisonDown) CBZ.onPrisonDown(function () { root = links = flat = coil = loose = bunk = cart = take = null; });
})();
