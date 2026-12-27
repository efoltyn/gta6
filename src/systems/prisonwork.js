/* ============================================================
   systems/prisonwork.js: PATIENT WORK WITH YOUR HANDS.

   Getting out of a prison is slow work done in stolen time. Everything in
   here is that work, and it is done by a body: he kneels at the thing, one
   hand on the tool, the other braced, and the thing changes under the tool
   where the tool is. Moving stops it. What is done stays done.

   1. THE RIG  CBZ.prisonWork.start(job)
        One driver for every hands-on job in the jail: this file's wall, the
        four screws of a vent grille (systems/interactions.js), the bars of the
        culvert grate (systems/escapeplan.js), a hand up inside a mattress
        (systems/prisonstash.js), a dummy laid in a bunk (systems/
        prisondummy.js). It owns the body (CBZ.moves.kneel, or flat on his
        belly), moves two hand targets a job names every frame through
        CBZ.verbs.touch (so the hands are on the thing in first AND third
        person), holds a drawn tool in the right hand with its tip on the
        work, and lets go the moment he is told to move, hit, held or killed.

   2. THE WALL OF YOUR CELL
        Under the window of A-1, between the bunk and the pan: seven blocks
        with old mortar (world/cellblock.js leaves the opening, this file
        fills it). Scrape a block's joint all the way round, work it out with
        both hands and stack it. Behind it is a rubble core you dig, first on
        your knees and then on your belly with your arms down the hole, and at
        the end the outer face, which you shove out into the court. A spoon
        does it in nights. A pickaxe does it in one, and the whole wing hears.

   3. THE GRIT
        What comes out of a wall has to go somewhere. It fills your pockets;
        when they are full it piles on the floor, where anybody can see it.
        Walk the yard and it runs out of your trouser cuffs a little at a
        time (walk past an officer doing it and he looks at your boots), or
        put it down the pan a handful at a time.

   4. BEING FOUND
        Nobody is told anything. An officer finds the wall by LOOKING at it:
        from where he is standing, in the light there is, for long enough.
        Blocks out is a hole. Blocks back in is dark joints up close. Joints
        packed with soap and grit is a wall.

   CBZ.prisonWork.holeState(), .found(gd, thoroughness), .audit()
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE || !CBZ.onUpdate) return;
  const g = CBZ.game;
  const W = CBZ.prisonWork = {};
  const V3 = (x, y, z) => new THREE.Vector3(x || 0, y || 0, z || 0);
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  const inEscape = () => !!(g && g.mode === "escape");
  const live = () => inEscape() && g.state === "playing";
  const P = () => CBZ.player;
  const has = (n) => !!(CBZ.econ && CBZ.econ.hasItem && CBZ.econ.hasItem(n));
  const wsfx = (n, x, z, o) => { if (CBZ.worldSfx) { try { CBZ.worldSfx(n, x, z, o); } catch (e) {} } };
  const hash = (a, b, s) => (CBZ.hash01 ? CBZ.hash01(a, b, s) : Math.abs(Math.sin(a * 12.9898 + b * 78.233 + s) * 43758.5453) % 1);
  function say(gd, line, secs) { if (gd && CBZ.prisonSay) { try { CBZ.prisonSay(gd, line, { force: true, secs: secs || 2 }); } catch (e) {} } }
  function upright(gd) { return !!(gd && gd.group && !gd.dead && !(gd.ko > 0) && !gd.asleep && !gd.tied); }
  W.upright = upright;
  // a wing full of men talking covers more than a wing asleep
  function quiet() { const s = CBZ.prisonSchedule; return s && s.is && (s.is("blackout") || s.is("night")) ? 1 : 0.6; }
  W.noise = function (x, z, r, type) {
    if (CBZ.guardHear) { try { return CBZ.guardHear(x, z, r * quiet(), { type: type || "scrape", player: true }); } catch (e) {} }
    return 0;
  };

  /* ==========================================================
     GRIT IN THE AIR AND ON THE GROUND. One instanced mesh of crumbs for
     every job (mortar, filings, what runs out of a cuff), one of dabs lying
     on the yard. No allocation once built.
     ========================================================== */
  const CR = 72, DAB = 60;
  let crumbs = null, dabs = null, cAt = 0, dAt = 0;
  const cp = [], dp = [], _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = V3(), _p = V3(), _e = new THREE.Euler();
  function buildCrumbs() {
    const root = CBZ.prisonRoot || CBZ.scene;
    if (crumbs && crumbs.parent) return;
    const mk = (geo, n, col) => {
      const m = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: 0xffffff }), n);
      m.frustumCulled = false; m.castShadow = false; m.receiveShadow = true; m.userData.dynamic = true;
      _m.makeScale(0, 0, 0);
      const c = new THREE.Color(col);
      for (let i = 0; i < n; i++) { m.setMatrixAt(i, _m); m.setColorAt(i, c); }
      m.visible = false;
      root.add(m);
      return m;
    };
    crumbs = mk(new THREE.DodecahedronGeometry(1, 0), CR, 0x918c82);
    const disc = new THREE.CircleGeometry(1, 7); disc.rotateX(-Math.PI / 2);
    dabs = mk(disc, DAB, 0xa39d90);
    cp.length = dp.length = 0;
    for (let i = 0; i < CR; i++) cp.push({ on: false, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, f: 0, r: 0, t: 0, a: 0 });
    for (let i = 0; i < DAB; i++) dp.push({ on: false, t: 0, x: 0, y: 0, z: 0, r: 0 });
  }
  const _col = new THREE.Color();
  W.crumbs = function (x, y, z, n, o) {
    if (!crumbs) buildCrumbs();
    o = o || {};
    for (let i = 0; i < n; i++) {
      const c = cp[cAt];
      c.on = true; c.t = 0; c.x = x + (Math.random() - 0.5) * (o.spread || 0.05); c.y = y; c.z = z + (Math.random() - 0.5) * (o.spreadZ || 0.02);
      c.vx = (o.vx || 0) + (Math.random() - 0.5) * 0.35; c.vy = (o.vy || 0) + Math.random() * 0.25; c.vz = (o.vz || 0) + (Math.random() - 0.3) * 0.25;
      c.f = o.floor || 0; c.r = (o.r || 0.006) * (0.6 + Math.random() * 0.9); c.a = Math.random() * 6;
      if (o.color != null) crumbs.setColorAt(cAt, _col.setHex(o.color)); else crumbs.setColorAt(cAt, _col.setHex(0x918c82));
      cAt = (cAt + 1) % CR;
    }
    if (crumbs.instanceColor) crumbs.instanceColor.needsUpdate = true;
    crumbs.visible = true;
  };
  W.dab = function (x, y, z, r) {
    if (!dabs) buildCrumbs();
    const d = dp[dAt];
    d.on = true; d.t = 0; d.x = x; d.y = y; d.z = z; d.r = r;
    dAt = (dAt + 1) % DAB; dabs.visible = true;
  };
  function crumbTick(dt) {
    if (crumbs && crumbs.visible) {
      let n = 0;
      for (let i = 0; i < CR; i++) {
        const c = cp[i];
        if (!c.on) continue;
        c.t += dt; c.vy -= 9.8 * dt;
        c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
        if (c.y < c.f + c.r * 0.6) { c.y = c.f + c.r * 0.6; c.vy = Math.abs(c.vy) * 0.18; c.vx *= 0.4; c.vz *= 0.4; }
        const k = c.t > 3.2 ? 1 - (c.t - 3.2) / 0.8 : 1;
        if (k <= 0) { c.on = false; _m.makeScale(0, 0, 0); crumbs.setMatrixAt(i, _m); n++; continue; }
        _e.set(c.a, c.a * 1.7, 0); _q.setFromEuler(_e); _s.setScalar(c.r * k); _p.set(c.x, c.y, c.z);
        crumbs.setMatrixAt(i, _m.compose(_p, _q, _s)); n++;
      }
      crumbs.instanceMatrix.needsUpdate = true;
      if (!n) crumbs.visible = false;
    }
    if (dabs && dabs.visible) {
      let n = 0;
      for (let i = 0; i < DAB; i++) {
        const d = dp[i];
        if (!d.on) continue;
        d.t += dt; n++;
        const k = d.t > 26 ? 1 - (d.t - 26) / 6 : Math.min(1, 0.4 + d.t * 3);     // scuffed in, in the end
        if (k <= 0) { d.on = false; _m.makeScale(0, 0, 0); dabs.setMatrixAt(i, _m); continue; }
        _q.identity(); _s.set(d.r * k, 1, d.r * k * 0.8); _p.set(d.x, d.y, d.z);
        dabs.setMatrixAt(i, _m.compose(_p, _q, _s));
      }
      dabs.instanceMatrix.needsUpdate = true;
      if (!n) dabs.visible = false;
    }
  }

  /* ==========================================================
     THE TOOLS. What is in your bag is what is in your hand. Local +Z runs
     from the grip (the origin) to the tip; `len` is that distance.
     rate: how fast it eats mortar. loud: metres a stroke carries at night.
     turn: how well it turns a screw (1 = a proper flat blade).
     ========================================================== */
  const TOOLS = W.TOOLS = {
    Spoon:           { rate: 0.70, loud: 5.0, len: 0.115, turn: 0.5 },
    "Razor Blade":   { rate: 0.55, loud: 4.0, len: 0.05,  turn: 0.7 },
    Lockpick:        { rate: 0.75, loud: 4.5, len: 0.10,  turn: 0.8 },
    "Hacksaw Blade": { rate: 0.80, loud: 6.0, len: 0.17,  turn: 0.9 },
    Shiv:            { rate: 1.00, loud: 5.5, len: 0.13,  turn: 1.0 },
    Shank:           { rate: 1.05, loud: 5.5, len: 0.13,  turn: 1.0 },
    Hatchet:         { rate: 2.20, loud: 15,  len: 0.16,  turn: 0.7 },
    Pickaxe:         { rate: 3.40, loud: 19,  len: 0.22,  turn: 0.5 },
    "Wire Cutters":  { rate: 0,    loud: 5.5, len: 0.165, turn: 0 },        // (no use on a wall or a screw: systems/prisonwire.js)
  };
  const DIG_ORDER = ["Pickaxe", "Hatchet", "Shank", "Shiv", "Hacksaw Blade", "Lockpick", "Spoon", "Razor Blade"];
  const TURN_ORDER = ["Shank", "Shiv", "Hacksaw Blade", "Lockpick", "Razor Blade", "Hatchet", "Spoon", "Pickaxe"];
  // the quiet tool first at night: nobody swings a pickaxe at two in the morning by accident
  W.toolFor = function (kind) {
    const L = kind === "turn" ? TURN_ORDER : DIG_ORDER;
    if (kind !== "turn" && quiet() === 1) {
      for (const n of L) if (TOOLS[n].loud < 10 && has(n)) return n;
    }
    for (const n of L) if (has(n)) return n;
    return null;
  };
  const toolMesh = {};
  function makeTool(name) {
    if (toolMesh[name]) return toolMesh[name];
    const G = W.model(name);
    G.visible = false;
    (CBZ.prisonRoot || CBZ.scene).add(G);
    return toolMesh[name] = G;
  }
  // a fresh copy (one lying on a mess hall table: systems/prisondrops.js), for the things nobody else models
  W.makes = function (name) { return name === "Spoon" || name === "Wire Cutters"; };
  W.model = function (name) {
    const G = new THREE.Group(), T = TOOLS[name] || TOOLS.Shiv;
    const steel = CBZ.cmat(0xaeb6bc), dark = CBZ.cmat(0x2b2f34), rag = CBZ.cmat(0xb9ad95), wood = CBZ.cmat(0x7a5a38);
    const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x || 0, y || 0, z || 0); m.castShadow = true; m.userData.dynamic = true; G.add(m); return m; };
    if (name === "Spoon") {
      add(new THREE.BoxGeometry(0.011, 0.0025, 0.15), steel, 0, 0, -0.01);
      const b = new THREE.SphereGeometry(0.019, 12, 8); b.scale(1, 0.32, 1.5); add(b, steel, 0, -0.002, T.len - 0.026);
    } else if (name === "Hacksaw Blade") {
      add(new THREE.BoxGeometry(0.0014, 0.013, 0.24), steel, 0, 0, 0.05);
      const r = new THREE.CylinderGeometry(0.011, 0.012, 0.09, 8); r.rotateX(Math.PI / 2); add(r, rag, 0, 0, -0.03);
    } else if (name === "Razor Blade") {
      add(new THREE.BoxGeometry(0.0012, 0.022, 0.04), steel, 0, 0, T.len - 0.02);
      add(new THREE.BoxGeometry(0.010, 0.016, 0.05), rag, 0, 0, 0.005);
    } else if (name === "Lockpick") {
      const r = new THREE.CylinderGeometry(0.0022, 0.0026, 0.15, 6); r.rotateX(Math.PI / 2); add(r, steel, 0, 0, T.len - 0.075);
      add(new THREE.BoxGeometry(0.010, 0.004, 0.06), dark, 0, 0, -0.01);
    } else if (name === "Hatchet" || name === "Pickaxe") {
      const pick = name === "Pickaxe", h = new THREE.CylinderGeometry(0.015, 0.018, pick ? 0.62 : 0.36, 8); h.rotateX(Math.PI / 2 - 0.15); add(h, wood, 0, -0.02, pick ? -0.16 : -0.06);
      if (pick) { const c = new THREE.ConeGeometry(0.02, 0.34, 6); c.rotateX(-Math.PI / 2 + 0.9); c.scale(1, 1, 1); add(c, dark, 0, -0.05, T.len - 0.06); add(new THREE.BoxGeometry(0.05, 0.06, 0.07), dark, 0, 0.03, T.len - 0.10); }
      else add(new THREE.BoxGeometry(0.018, 0.13, 0.07), steel, 0, -0.05, T.len - 0.03);
    } else if (name === "Wire Cutters") {
      // two halves on one rivet: a red grip, a long arm, a beveled jaw. userData.jaw(k): 0 wide open .. 1 shut
      const red = CBZ.cmat(0x9c2f24), piv = T.len - 0.032, half = [];
      for (const s of [1, -1]) {
        const h = new THREE.Group(); h.position.z = piv; h.userData.dynamic = true; G.add(h); half.push(h);
        const part = (geo, mat) => { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.userData.dynamic = true; h.add(m); return m; };
        const jaw = new THREE.BufferGeometry();                  // flat on the inside edge, sloped to a point outside
        jaw.setAttribute("position", new THREE.BufferAttribute(new Float32Array([
          0, -0.005, -0.004, s * 0.013, -0.005, -0.004, 0, 0.005, -0.004, s * 0.013, 0.005, -0.004, 0, -0.0015, 0.032, s * 0.004, -0.0015, 0.032, 0, 0.0015, 0.032, s * 0.004, 0.0015, 0.032,
        ]), 3));
        const f = [0, 1, 5, 0, 5, 4, 2, 6, 7, 2, 7, 3, 1, 3, 7, 1, 7, 5, 0, 4, 6, 0, 6, 2, 4, 5, 7, 4, 7, 6, 0, 2, 3, 0, 3, 1];
        if (s < 0) for (let i = 0; i < f.length; i += 3) { const q = f[i + 1]; f[i + 1] = f[i + 2]; f[i + 2] = q; }
        jaw.setIndex(f); const hard = jaw.toNonIndexed(); hard.computeVertexNormals(); part(hard, steel);
        const arm = part(new THREE.BoxGeometry(0.010, 0.007, 0.05), dark); arm.position.set(-s * 0.007, 0, -0.026); arm.rotation.y = s * 0.12;
        const grip = new THREE.CylinderGeometry(0.0065, 0.0075, 0.105, 8); grip.rotateX(Math.PI / 2); const gm = part(grip, red); gm.position.set(-s * 0.013, 0, -0.098); gm.rotation.y = s * 0.05;
      }
      const rv = new THREE.CylinderGeometry(0.0055, 0.0055, 0.014, 10); add(rv, steel, 0, 0, piv);
      G.userData.jaw = function (k) { const a = 0.30 * (1 - clamp(k, 0, 1)); half[0].rotation.y = a; half[1].rotation.y = -a; };
      G.userData.jaw(0.8);
    } else {                                                    // a shiv, a shank: ground steel in a rag grip
      const bl = new THREE.BufferGeometry(), L = T.len;
      bl.setAttribute("position", new THREE.BufferAttribute(new Float32Array([
        -0.0018, -0.011, 0.02, 0.0018, -0.011, 0.02, 0, 0.012, 0.02, 0, -0.002, L,
      ]), 3));
      bl.setIndex([0, 1, 3, 1, 2, 3, 2, 0, 3, 0, 2, 1]); bl.computeVertexNormals();
      add(bl, steel);
      const r = new THREE.CylinderGeometry(0.0125, 0.0135, 0.10, 8); r.rotateX(Math.PI / 2); add(r, rag, 0, 0, -0.028);
    }
    G.userData.dynamic = true;
    return G;
  };

  /* ==========================================================
     1. THE RIG
        job: { id, at:{x,z}, y, face, posture:"kneel"|"prone", tool,
               tick(dt, J, H)  -> true when finished. Fills H:
                 H.tip, H.dir      the tool's tip and which way it points
                 H.r / H.l  {p, n, along|axis, kind, on}  a bare hand
                 H.lean, H.twist   extra bend and turn of the trunk (rad)
               onEnd(finished) }
     ========================================================== */
  let J = null;
  const H = { tip: V3(), dir: V3(0, 0, -1), tool: false, lean: 0, twist: 0, side: 0,
    r: { p: V3(), n: V3(0, 0, 1), along: V3(0, 1, 0), axis: V3(1, 0, 0), kind: "palm", on: false },
    l: { p: V3(), n: V3(0, 0, 1), along: V3(0, 1, 0), axis: V3(1, 0, 0), kind: "palm", on: false } };
  const cur = { r: { p: V3(), set: false, kind: "" }, l: { p: V3(), set: false, kind: "" }, tip: V3(), dir: V3(), tset: false, lean: 0, twist: 0, side: 0 };
  W.H = H;
  W.busy = function () { return !!J; };
  W.job = function () { return J ? J.id : null; };
  const wantsMove = () => { const k = CBZ.keys || {}; return !!(k.w || k.a || k.s || k.d || k[" "]); };
  function bodyFree() {
    const p = P();
    return !!(p && p.pos && !p.dead && !(p.ko > 0) && !p.driving && !p._doorArc && !p._traversal && !p._swim && !(p.stun > 0.2) && !CBZ.crawling &&
      !(CBZ.verbs && CBZ.verbs.playerHeld && CBZ.verbs.playerHeld()) && !(CBZ.cuffedPlayer && CBZ.cuffedPlayer.on && CBZ.cuffedPlayer.on()) &&
      !(CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(p)));
  }
  W.free = bodyFree;
  function own(on) {
    const p = P();
    if (on) { p._doorArc = true; p._doorArcOwner = "work"; p.vy = 0; p.speed = 0; }
    else if (p._doorArcOwner === "work") { p._doorArc = false; p._doorArcOwner = null; }
  }
  W.start = function (job) {
    if (!live() || !job || !bodyFree()) return false;
    if (J) finish(false);
    const p = P(), ch = CBZ.playerChar;
    if (CBZ.playerArmed && CBZ.playerArmed() && CBZ.playerHolster) { job._holstered = true; CBZ.playerHolster(true); }
    J = job; J.ph = "go"; J.t = 0; J.pht = 0; J.hp = p.hp;
    cur.r.set = cur.l.set = cur.tset = false; cur.lean = cur.twist = cur.side = 0;
    H.lean = H.twist = H.side = 0; H.r.on = H.l.on = false; H.tool = false;
    J.y = job.y || 0;
    if (job.posture === "prone") { proneStart(ch); return true; }
    if (CBZ.moves && CBZ.moves.kneel) {
      const ok = CBZ.moves.kneel(p, { at: { x: job.at.x, z: job.at.z }, face: job.face, onAbort: function () { if (J === job) finish(false, true); } });
      if (!ok) { J = null; return false; }
    }
    return true;
  };
  function release() {
    if (CBZ.verbs && CBZ.verbs.touchOf) for (const k of ["work-r", "work-l"]) { const t = CBZ.verbs.touchOf(P(), k); if (t && t.release) t.release(); }
    if (J && J._mesh) J._mesh.visible = false;
  }
  function finish(done, bodyTaken) {
    const j = J, p = P();
    if (!j) return;
    release();
    J = null;
    own(false);
    p.crouch = false;
    const ch = CBZ.playerChar;
    if (j.posture === "prone") { p.prone = false; if (ch) ch.pronePose = false; p.crouch = !bodyTaken; }
    else if (!bodyTaken && CBZ.moves && CBZ.moves.stand) CBZ.moves.stand(p, p.dead || p.ko > 0 ? { instant: true } : {});
    if (j._holstered && CBZ.playerHolster && !j.chain) { try { CBZ.playerHolster(false); } catch (e) {} }
    if (j.onEnd) { try { j.onEnd(done); } catch (e) { console.warn("prisonwork end", e); } }
  }
  W.stop = function () { finish(false); };

  // flat on his belly with his arms down the hole
  function proneStart(ch) {
    const p = P();
    own(true);
    J.from = { x: p.pos.x, z: p.pos.z, yaw: ch ? ch.group.rotation.y : 0 };
  }
  function turnTo(a, b, k) { let d = b - a; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; return a + d * k; }
  function pronePlace(dt, x, z, yaw, speed) {
    const p = P(), ch = CBZ.playerChar;
    p.pos.set(x, J.y, z); p.vy = 0; p.speed = speed; p.prone = true; p.crouch = false;
    if (!ch) return;
    ch.slidePose = false; ch.pronePose = true; ch.crouch = false;
    ch.group.rotation.y = yaw; ch.group.rotation.x = 0;
    if (CBZ.animChar) CBZ.animChar(ch, speed, dt);
    const sink = ((CBZ.charProneSink && CBZ.charProneSink(ch)) || 0.62) * (ch._proneB || 0);
    ch.group.position.set(x, J.y - sink, z);
  }

  const _w = V3(), _n = V3();
  function hand(side, dt) {
    const h = H[side], c = cur[side], key = "work-" + side;
    if (!h.on) { c.set = false; return; }
    if (!c.set || c.kind !== h.kind) { c.p.copy(h.p); c.set = true; c.kind = h.kind; }
    else c.p.lerp(h.p, 1 - Math.exp(-(h.stiff || 22) * dt));
    if (CBZ.verbs && CBZ.verbs.touch) CBZ.verbs.touch(P(), { key: key, arm: side, kind: h.kind, point: c.p, normal: h.n, along: h.kind === "handle" ? null : h.along,
      axis: h.kind === "handle" ? h.axis : null, sustain: true, step: false });
  }
  function rigTick(dt) {
    if (!J) return;
    const p = P(), ch = CBZ.playerChar;
    if (!live()) { if (!inEscape() || g.state === "idle") finish(false, true); return; }
    J.t += dt; J.pht += dt;
    // hit, held, cuffed, dead: hands off it (entities/moves_posture.js holds a 0.15 stun on a body it is moving: not a blow)
    if (p.dead || p.ko > 0 || p.stun > 0.2 || p.hp < J.hp - 0.5 || (CBZ.verbs && CBZ.verbs.playerHeld && CBZ.verbs.playerHeld())) { finish(false, p.dead || p.ko > 0); return; }
    J.hp = Math.max(p.hp, J.hp - 0.2 * dt);
    if (J.ph === "go") {
      if (J.posture === "prone") {
        const u = ease(J.pht / 0.9), f = J.from;
        pronePlace(dt, f.x + (J.at.x - f.x) * u, f.z + (J.at.z - f.z) * u, turnTo(f.yaw, J.face, ease(J.pht / 0.5)), 0.7 * (1 - u));
        if (wantsMove() && J.pht > 0.4) { finish(false); return; }
        if (u >= 1) { J.ph = "work"; J.pht = 0; }
        return;
      }
      const st = CBZ.moves.posture(p);
      if (st === "kneel") { J.ph = "work"; J.pht = 0; own(true); p.crouch = true; }
      else if (st === "stand" && J.pht > 0.2) { finish(false, true); return; }
      else return;
    }
    if (wantsMove() && !J.committed) { finish(false); return; }
    H.tool = false; H.r.on = H.l.on = false; H.r.stiff = H.l.stiff = 22; H.lean = H.twist = H.side = 0;
    if (J.posture === "prone") pronePlace(dt, J.at.x + (J.dx || 0), J.at.z + (J.dz || 0), J.face, J.v || 0);     // (v: he is crawling under a fence)
    else { p.speed = 0; p.crouch = true; if (ch && CBZ.animChar) CBZ.animChar(ch, 0, dt); }
    const j = J;
    let done = false;
    try { done = j.tick(dt, j, H); } catch (e) { console.warn("prisonwork " + j.id, e); done = true; }
    if (J !== j) return;
    if (done) { finish(true); return; }
    const k = 1 - Math.exp(-9 * dt);
    cur.lean += (H.lean - cur.lean) * k; cur.twist += (H.twist - cur.twist) * k; cur.side += (H.side - cur.side) * k;
    if (H.tool && j.tool) {
      const T = TOOLS[j.tool] || TOOLS.Shiv;
      if (!cur.tset) { cur.tip.copy(H.tip); cur.dir.copy(H.dir); cur.tset = true; }
      else { const q = 1 - Math.exp(-26 * dt); cur.tip.lerp(H.tip, q); cur.dir.lerp(H.dir, q).normalize(); }
      const m = makeTool(j.tool); j._mesh = m; m.visible = true;
      _w.copy(cur.tip).addScaledVector(cur.dir, -T.len);
      m.position.copy(_w);
      m.up.set(0, 1, 0); m.lookAt(_n.copy(cur.tip).addScaledVector(cur.dir, 0.2));
      if (j.roll) m.rotateZ(j.roll);
      // the fist closes round the handle: the bar runs along the tool, the back of the hand up and out
      const r = H.r; r.on = true; r.kind = "handle"; r.stiff = 60;
      r.p.copy(_w); r.axis.copy(cur.dir); r.n.set(0.55 * Math.cos(j.face), 0.8, -0.55 * Math.sin(j.face)).addScaledVector(cur.dir, -r.n.dot(cur.dir)).normalize();
    } else { cur.tset = false; if (j._mesh) j._mesh.visible = false; }
    hand("r", dt); hand("l", dt);
  }
  // the trunk goes with the arm: after animChar, before the hands (91.6)
  function trunk() {
    if (!J || J.ph !== "work") return;
    const ch = CBZ.playerChar;
    if (!ch || !ch.body || J.posture === "prone") return;
    ch.body.rotation.x += cur.lean; ch.body.rotation.y += cur.twist; ch.body.rotation.z += cur.side;
    if (CBZ.lockCharacterHips) CBZ.lockCharacterHips(ch);
    if (ch.neck) ch.neck.rotation.x -= cur.lean * 0.45;
  }

  /* ==========================================================
     2. THE WALL. Seven blocks (2, 3, 2), a rubble core, an outer face.
     ========================================================== */
  const BD = 0.20, CORE = 0.52, CROSS = 0.55;
  const S = { joint: [], out: [], order: [2, 3, 4, 5, 6, 0, 1], depth: 0, heave: 0, through: false, up: true, paste: 0,
    pocket: 0, floor: 0, found: null, foundT: 0, patched: 0, work: 0, pan: 0, tip: 0 };
  let HX = null, blocks = null, jointMesh = null, coreMesh = null, outer = null, pile = null, chunks = null, facing = null;
  const JN = 4;
  const JW = 0.013;
  const pcell = () => (CBZ.cellblock && CBZ.cellblock.playerCell) || null;
  function resetWall(hard) {
    S.joint = [0, 0, 0, 0.14, 0, 0, 0]; S.out = [false, false, false, false, false, false, false];
    S.depth = 0; S.heave = 0; S.through = false; S.up = true; S.paste = 0; S.found = null; S.foundT = 0; S.floor = 0;
    if (hard) { S.pocket = 0; S.patched = 0; S.pan = 0; S.work = 0; S.tip = 0; }
    draw();
  }
  W.pocket = () => S.pocket;
  const mortarMat = () => (S.patched ? CBZ.cmat(0xc0c2bf) : CBZ.cmat(0x3a3b3c));

  function tint(geo, all, front) {
    const n = geo.attributes.position.count, c = new Float32Array(n * 3), N = geo.attributes.normal;
    for (let i = 0; i < n; i++) { _col.setHex(front != null && N.getZ(i) > 0.5 ? front : all); c[i * 3] = _col.r; c[i * 3 + 1] = _col.g; c[i * 3 + 2] = _col.b; }
    geo.setAttribute("color", new THREE.BufferAttribute(c, 3));
    return geo;
  }
  function take(b) { b.held = true; b.inn.visible = false; b.m.visible = true; }
  function buildHole() {
    const h = CBZ.cellBackHole;
    for (const k in toolMesh) delete toolMesh[k];
    crumbs = dabs = null;
    HX = null;
    if (!h || !CBZ.addBox) return;
    HX = h;
    const root = CBZ.prisonRoot || CBZ.scene, WALL = (CBZ.COL && CBZ.COL.WALL) || 0x9aa3ad;
    const cx = (h.x0 + h.x1) / 2, w = h.x1 - h.x0, ht = h.y1 - h.y0, ch = ht / 3, z1 = h.z1, z0 = h.z0;
    // the opening is masonry until it is a hole, and nobody but a crawling man goes through it then
    if (CBZ.colliders) { CBZ.colliders.push({ minX: h.x0, maxX: h.x1, minZ: z0, maxZ: z1, y0: h.y0, y1: h.y1, noClimb: true }); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
    const dyn = (m) => { m.userData.dynamic = true; m.castShadow = false; m.receiveShadow = true; if (m.parent !== root) root.add(m); return m; };
    // IN THE WALL it is the wall: core/batch.js's own output by name and make
    // (white, the paint in the vertices), so core/gfx.js and the block courses
    // of world/prisonlook.js (0.4 x 0.2 from the world's origin, which is what
    // the hole is cut to) treat it as the masonry either side of it.
    const inMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }), outMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true });
    const wallMat = (x, y, z, bw, bh, bd) => { const m = new THREE.Mesh(tint(new THREE.BoxGeometry(bw, bh, bd), WALL), inMat); m.position.set(x, y, z); m.name = "batch-wall"; return dyn(m); };
    blocks = [];
    const put = (x0, x1, row) => {
      const inn = wallMat((x0 + x1) / 2, h.y0 + ch * (row + 0.5), z1 - BD / 2, x1 - x0 - 0.001, ch - 0.001, BD);
      // OUT OF IT it is one block: painted on the face that was in the room, bare on the rest
      const m = dyn(new THREE.Mesh(tint(new THREE.BoxGeometry(x1 - x0 - 0.012, ch - 0.012, BD), 0x96989a, 0x5f727f), outMat));
      m.position.copy(inn.position); m.visible = false;
      blocks.push({ m: m, inn: inn, x0: x0, x1: x1, y0: h.y0 + ch * row, y1: h.y0 + ch * (row + 1), hx: m.position.x, hy: m.position.y, hz: m.position.z, w: x1 - x0, k: 0 });
    };
    put(h.x0, cx, 0); put(cx, h.x1, 0);
    put(h.x0, h.x0 + w / 4, 1); put(h.x0 + w / 4, h.x1 - w / 4, 1); put(h.x1 - w / 4, h.x1, 1);
    put(h.x0, cx, 2); put(cx, h.x1, 2);
    S.order = [3, 5, 6, 2, 4, 0, 1];
    // where a block goes when it is out: two stacks, one each side of the hole, turned end on
    const slot = [];
    for (let i = 0; i < 4; i++) slot.push({ x: h.x1 + 0.135, y: h.y0 + ch * (i + 0.5), z: z1 + 0.25, r: 1.571 + (i % 2 ? 0.05 : -0.04) });
    for (let i = 0; i < 3; i++) slot.push({ x: h.x0 - 0.135, y: h.y0 + ch * (i + 0.5), z: z1 + 0.25, r: 1.571 + (i % 2 ? -0.06 : 0.03) });
    S.order.forEach((b, i) => { blocks[b].slot = slot[i]; });
    // the joints: four strips a block, grown along the edge as the tool goes round
    jointMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ color: 0xffffff }), blocks.length * JN);
    jointMesh.frustumCulled = false; dyn(jointMesh);
    for (let i = 0; i < blocks.length * JN; i++) { _m.makeScale(0, 0, 0); jointMesh.setMatrixAt(i, _m); jointMesh.setColorAt(i, _col.setHex(0x26272a)); }
    // the core: a rough face that goes back as it is dug, and the sides of the hole behind it
    const cg = new THREE.PlaneGeometry(w, ht, 12, 9), pa = cg.attributes.position, col = new Float32Array(pa.count * 3);
    for (let i = 0; i < pa.count; i++) {
      const edge = Math.min(1, Math.min(w / 2 - Math.abs(pa.getX(i)), ht / 2 - Math.abs(pa.getY(i))) / 0.09);
      const r = hash(i * 1.7, 3.1, 611);
      pa.setZ(i, (r - 0.5) * 0.07 * edge - 0.05 * edge);
      const s = 0.36 + 0.34 * hash(i * 2.3, 9.2, 612);
      col[i * 3] = s; col[i * 3 + 1] = s * 0.96; col[i * 3 + 2] = s * 0.88;
    }
    cg.setAttribute("color", new THREE.BufferAttribute(col, 3)); cg.computeVertexNormals();
    coreMesh = dyn(new THREE.Mesh(cg, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true })));
    coreMesh.position.set(cx, h.y0 + ht / 2, z1 - BD - 0.002);
    const lin = new THREE.MeshLambertMaterial({ color: 0x5c5a55, side: THREE.DoubleSide });
    facing = new THREE.Group(); facing.userData.dynamic = true; root.add(facing);
    const side = (x, y, sw, sh, rx, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(sw, sh), lin); m.position.set(x, y, (z0 + z1) / 2); m.rotation.set(rx, ry, 0); m.userData.dynamic = true; m.receiveShadow = true; facing.add(m); };
    const dep = z1 - z0 - 0.004;
    side(cx, h.y0 + 0.003, w, dep, -Math.PI / 2, 0); side(cx, h.y1 - 0.003, w, dep, Math.PI / 2, 0);
    side(h.x0 + 0.003, h.y0 + ht / 2, dep, ht, 0, Math.PI / 2); side(h.x1 - 0.003, h.y0 + ht / 2, dep, ht, 0, -Math.PI / 2);
    // the court side: one face, the same paint, until it goes
    outer = wallMat(cx, h.y0 + ht / 2, z0 + 0.14, w, ht, 0.28);
    // what it leaves lying in the court
    chunks = new THREE.Group(); chunks.userData.dynamic = true; root.add(chunks);
    for (let i = 0; i < 9; i++) {
      const r = 0.07 + 0.09 * hash(i, 1, 621), geo = new THREE.DodecahedronGeometry(r, 0); geo.scale(1.25, 0.7, 1);
      const m = new THREE.Mesh(geo, CBZ.cmat(i % 3 ? 0x8c8a83 : WALL)); m.userData.dynamic = true; m.castShadow = true; m.receiveShadow = true;
      m.userData.rest = { x: cx + (hash(i, 2, 622) - 0.5) * 1.1, y: 0.06 + r * 0.5, z: z0 - 0.18 - hash(i, 3, 623) * 0.65, a: hash(i, 4, 624) * 6 };
      chunks.add(m);
    }
    // the grit on the floor under it
    const pg = new THREE.SphereGeometry(1, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), pp = pg.attributes.position;
    for (let i = 0; i < pp.count; i++) { const y = pp.getY(i), k = 0.78 + 0.44 * hash(pp.getX(i) * 9, pp.getZ(i) * 9, 631); pp.setXYZ(i, pp.getX(i) * k, Math.pow(y, 1.7), pp.getZ(i) * k); }
    pg.computeVertexNormals();
    pile = dyn(new THREE.Mesh(pg, new THREE.MeshLambertMaterial({ color: 0x8f8a7f, flatShading: true })));
    pile.position.set(cx, (h.floor || 0) + 0.002, z1 + 0.17); pile.visible = false;
    resetWall(true);
  }

  // how open it is to the eye: 0 a wall .. 1 a hole
  function showing() {
    if (!HX) return 0;
    let out = 0;
    for (let i = 0; i < S.out.length; i++) if (S.out[i] && !S.up) out++;
    if (out) return 1;
    let j = 0;
    for (const v of S.joint) j += v;
    return clamp(j / 7, 0, 1) * (S.paste > 0 ? 0.08 : 0.45);
  }
  const anyOut = () => S.out.indexOf(true) >= 0;
  const loose = () => S.out.every(Boolean);

  const E4 = [0, 0, 0, 0];
  function edges(b) { return E4[0] = b.w, E4[1] = b.y1 - b.y0, E4[2] = b.w, E4[3] = b.y1 - b.y0, E4; }
  // the point at fraction t round block b's joint, top left going clockwise
  function jointAt(b, t, out) {
    const e = edges(b), L = e[0] + e[1] + e[2] + e[3];
    let d = clamp(t, 0, 1) * L;
    if (d <= e[0]) return out.set(b.x0 + d, b.y1, 0);
    d -= e[0]; if (d <= e[1]) return out.set(b.x1, b.y1 - d, 0);
    d -= e[1]; if (d <= e[2]) return out.set(b.x1 - d, b.y0, 0);
    d -= e[2]; return out.set(b.x0, b.y0 + Math.min(d, e[3]), 0);
  }
  function draw() {
    if (!HX || !blocks) return;
    const z = HX.z1 + 0.0012, dark = S.paste > 0 ? 0x8d949c : 0x26272a;
    for (let i = 0; i < blocks.length; i++) {
      const b = blocks[i];
      const seated = !S.out[i] || S.up;
      const e = edges(b).slice(), L = e[0] + e[1] + e[2] + e[3];
      let d = (S.out[i] ? 1 : S.joint[i]) * L;
      for (let s = 0; s < JN; s++) {
        const k = clamp(d, 0, e[s]); d -= e[s];
        if (k <= 0 || !seated) { _m.makeScale(0, 0, 0); jointMesh.setMatrixAt(i * JN + s, _m); continue; }
        _q.identity();
        if (s === 0) { _p.set(b.x0 + k / 2, b.y1, z); _s.set(k, JW, 0.004); }
        else if (s === 1) { _p.set(b.x1, b.y1 - k / 2, z); _s.set(JW, k, 0.004); }
        else if (s === 2) { _p.set(b.x1 - k / 2, b.y0 + JW / 2, z); _s.set(k, JW, 0.004); }
        else { _p.set(b.x0, b.y0 + k / 2, z); _s.set(JW, k, 0.004); }
        jointMesh.setMatrixAt(i * JN + s, _m.compose(_p, _q, _s));
        jointMesh.setColorAt(i * JN + s, _col.setHex(dark));
      }
      if (!b.held) { b.inn.visible = seated; b.m.visible = !seated; b.inn.position.z = b.hz - (S.out[i] ? 0.004 : 0); if (seated) { b.m.position.set(b.hx, b.hy, b.hz - (S.out[i] ? 0.004 : 0)); b.m.rotation.y = 0; } else { b.m.position.set(b.slot.x, b.slot.y, b.slot.z); b.m.rotation.y = b.slot.r; } }
    }
    jointMesh.instanceMatrix.needsUpdate = true;
    if (jointMesh.instanceColor) jointMesh.instanceColor.needsUpdate = true;
    const opened = S.through;
    coreMesh.visible = !opened; coreMesh.position.z = HX.z1 - BD - 0.002 - S.depth;
    outer.visible = !opened;
    chunks.visible = opened || S.heave > 1;
    if (pile) { const f = S.floor; pile.visible = f > 0.02; const r = 0.09 + 0.20 * Math.min(1.6, f); pile.scale.set(r * 1.5, 0.03 + 0.09 * Math.min(1.6, f), r); }
  }

  // grit goes in your pockets while there is room, then on the floor
  function takeGrit(n) {
    const room = Math.max(0, 1 - S.pocket), a = Math.min(room, n);
    S.pocket += a; S.floor += n - a;
  }

  const _a = V3(), _b = V3();
  const wallFace = Math.PI;                              // facing -z, the wall
  function cx() { return (HX.x0 + HX.x1) / 2; }
  function digJob(tool) {
    const T = TOOLS[tool], zf = HX.z1;
    let mode = null, mt = 0, beat = 0, heard = 0, bi = -1, grip = 0, jab = V3(), n = 0;
    const next = function () {
      if (anyOut() && S.up) return "clear";               // blocks back in the hole: out they come first
      for (const i of S.order) if (!S.out[i]) { bi = i; return S.joint[i] < 1 ? "scrape" : "pull"; }
      return S.depth < 0.24 ? "core" : null;
    };
    return {
      id: "dig", tool: tool, face: wallFace, posture: "kneel", at: { x: cx() + 0.05, z: zf + 0.66 },
      tick: function (dt, j, H) {
        if (!mode) { mode = next(); mt = 0; if (!mode) return true; }
        mt += dt; S.work = 1;
        const l = H.l;
        if (mode === "scrape") {
          const b = blocks[bi], hard = S.patched ? 1.7 : 1;
          beat += dt * 2.1 * Math.min(1.5, 0.75 + T.rate * 0.3);
          const ph = beat % 1, back = Math.sin(ph * Math.PI * 2);
          jointAt(b, clamp(S.joint[bi] + 0.012 + back * 0.028, 0, 1), _a);
          H.tool = true; H.tip.set(_a.x, _a.y, zf - 0.006 - 0.01 * Math.max(0, back));
          H.dir.set((cx() - _a.x) * -0.35 - 0.18, -0.32, -1).normalize();
          j.roll = back * 0.25;
          l.on = true; l.kind = "palm"; l.p.set(b.x0 - 0.12, b.y1 + 0.16, zf + 0.004); l.n.set(0, 0, 1); l.along.set(0.25, 1, 0);
          H.lean = 0.16 + (0.45 - _a.y) * 0.45 + back * 0.025; H.twist = back * 0.05;
          const before = S.joint[bi];
          S.joint[bi] = Math.min(1, S.joint[bi] + dt * T.rate / (9 * hard));
          takeGrit((S.joint[bi] - before) * 0.06);
          if (S.paste) S.paste = 0;
          if (Math.floor(beat) !== n) { n = Math.floor(beat); wsfx("shell", _a.x, zf, { y: _a.y, ref: 1.6, volume: 0.12, gap: 0.1, pitch: 0.62 }); wsfx("step", _a.x, zf, { y: _a.y, ref: 1.8, volume: 0.22, gap: 0.1 }); W.crumbs(_a.x, _a.y, zf + 0.012, 3, { vz: 0.16, floor: HX.floor || 0 }); draw(); }
          if (S.joint[bi] >= 1) { mode = null; draw(); }
        } else if (mode === "pull") {
          const b = blocks[bi], sl = b.slot;
          // hands on both ends of it, rock it, draw it, set it down
          const T1 = 0.35, T2 = 1.25, T3 = 1.75, T4 = 2.55, u = mt;
          take(b);
          const rock = u > T1 && u < T2 ? Math.sin((u - T1) * 11) * 0.05 * (0.5 + (u - T1)) : 0;
          const draw1 = ease((u - T1) / (T3 - T1)), carry = ease((u - T3) / (T4 - T3));
          const zo = b.hz + 0.03 * ease((u - T1) / (T2 - T1)) + (BD + 0.12) * ease((u - T2) / (T3 - T2));
          b.m.position.set(b.hx + (sl.x - b.hx) * carry, b.hy + (sl.y - b.hy) * carry + Math.sin(carry * Math.PI) * 0.07 + 0.02 * draw1 * (1 - carry), zo + (sl.z - zo) * carry);
          b.m.rotation.y = rock * (1 - carry) + sl.r * carry;
          const c = Math.cos(b.m.rotation.y), s = Math.sin(b.m.rotation.y), hw = b.w / 2 + 0.002, off = 0.045;
          const front = BD / 2 - off;
          for (const q of [1, -1]) {
            const hh = q > 0 ? H.r : H.l; hh.on = true; hh.kind = "palm"; hh.stiff = 40;
            // before it is proud of the wall there is nothing to hold but its face
            const proud = clamp((b.m.position.z - b.hz) / 0.05, 0, 1), sx = q * (hw * proud + (b.w * 0.30) * (1 - proud)), sz = front * proud + (BD / 2 + 0.003) * (1 - proud);
            hh.p.set(b.m.position.x + sx * c + sz * s, b.m.position.y - 0.01, b.m.position.z - sx * s + sz * c);
            hh.n.set(q * c * proud + s * (1 - proud), 0, -q * s * proud + c * (1 - proud)).normalize();
            hh.along.set(-s * 0.6, 0.55, -c * 0.9);
          }
          H.lean = 0.24 + (0.45 - b.hy) * 0.35 - 0.16 * ease((u - T2) / 0.5) * (1 - carry) + 0.12 * carry; H.twist = rock * 0.8 - Math.sign(sl.x - b.hx) * 0.45 * carry;
          if (Math.floor(u / 0.29) !== n) { n = Math.floor(u / 0.29); if (u > T1 && u < T3) { wsfx("step", b.hx, zf, { y: b.hy, ref: 2.2, volume: 0.4, gap: 0.1 }); W.crumbs(b.hx, b.y1, zf + 0.01, 4, { spread: b.w, vz: 0.1, floor: HX.floor || 0 }); } }
          if (u >= T4) {
            b.held = false; S.out[bi] = true; S.up = false; mode = null; mt = 0; draw();
            wsfx("thud", sl.x, sl.z, { y: 0.1, ref: 2.4, volume: 0.34, gap: 0.2 }); W.noise(cx(), zf, 6, "scrape");
          }
          return false;
        } else if (mode === "clear") {
          if (setBlocks(dt, mt, false, H)) { mode = null; mt = 0; }
          return false;
        } else if (mode === "core") {
          // stab, twist, rake it back; every fourth stroke the other hand scoops
          beat += dt * 1.35 * Math.min(1.5, 0.75 + T.rate * 0.3);
          const ph = beat % 1, k = Math.floor(beat);
          if (k !== n) {
            n = k;
            jab.set(cx() + (hash(k, 1, 641) - 0.5) * 0.44, HX.y0 + 0.18 + hash(k, 2, 642) * 0.30, 0);
            wsfx("step", jab.x, zf, { y: jab.y, ref: 2.0, volume: 0.42, gap: 0.1 }); wsfx("shell", jab.x, zf, { y: jab.y, ref: 1.4, volume: 0.10, gap: 0.1, pitch: 0.5 });
            W.crumbs(jab.x, jab.y, HX.z1 - BD - S.depth + 0.02, 5, { vz: 0.55, vy: 0.2, spread: 0.12, floor: HX.y0 + 0.01, r: 0.009 });
          }
          const zc = HX.z1 - BD - S.depth, drive = ph < 0.28 ? ease(ph / 0.28) : 1 - ease((ph - 0.42) / 0.5);
          H.tool = true; H.tip.set(jab.x - 0.03 * (1 - drive), jab.y - 0.05 * ease((ph - 0.3) / 0.5), zc + 0.10 - 0.12 * drive);
          H.dir.set(-0.16, -0.22, -1).normalize(); j.roll = 0.9 * ease((ph - 0.28) / 0.2) * (1 - ease((ph - 0.7) / 0.3));
          l.on = true; l.kind = "palm";
          if (k % 4 === 3) { const q = Math.sin(Math.min(1, ph * 1.1) * Math.PI); l.p.set(cx() - 0.18, HX.y0 + 0.05 + 0.03 * (1 - q), zf + 0.12 - (0.24 + S.depth) * q); l.n.set(0, 1, 0.1); l.along.set(0, 0, -1); }
          else { l.p.set(HX.x0 - 0.10, HX.y1 + 0.10, zf + 0.004); l.n.set(0, 0, 1); l.along.set(0.2, 1, 0); }
          H.lean = 0.40 + S.depth * 0.6 + drive * 0.09; H.twist = 0.10 - drive * 0.16;
          const d0 = S.depth;
          S.depth = Math.min(0.24, S.depth + dt * T.rate * CORE / 100); takeGrit((S.depth - d0) / CORE * 3.7);
          coreMesh.position.z = HX.z1 - BD - 0.002 - S.depth;
          if (pile && S.floor > 0) draw();
          if (S.depth >= 0.24) return true;
        }
        heard += dt;
        if (heard > 2.2) { heard = 0; W.noise(cx(), zf, T.loud, "scrape"); }
        return false;
      },
      onEnd: function (done) {
        for (const b of blocks) b.held = false;
        draw();
        if (done && loose() && S.depth >= 0.24) W.start(burrowJob(tool));
      },
    };
  }
  // the deep half, on his belly with his arms down the hole
  function burrowJob(tool) {
    const T = TOOLS[tool], zf = HX.z1;
    let beat = 0, n = -1, heard = 0, push = 0, jab = V3(cx(), HX.y0 + 0.2, 0);
    const reach = () => clamp(S.depth - 0.24, 0, CORE);
    return {
      id: "dig", tool: tool, face: wallFace, posture: "prone", y: HX.floor || 0, at: { x: cx(), z: zf + 0.98 }, dz: 0,
      tick: function (dt, j, H) {
        S.work = 1;
        j.dz = -reach() * 0.95 - 0.10;
        const zc = HX.z1 - BD - S.depth, l = H.l, r = H.r;
        if (S.depth < CORE) {
          beat += dt * 1.25 * Math.min(1.5, 0.75 + T.rate * 0.3);
          const ph = beat % 1, k = Math.floor(beat);
          if (k !== n) {
            n = k; jab.set(cx() + (hash(k, 3, 643) - 0.5) * 0.46, HX.y0 + 0.16 + hash(k, 4, 644) * 0.28, 0);
            wsfx("step", jab.x, zf, { y: jab.y, ref: 1.7, volume: 0.36, gap: 0.1 });
            W.crumbs(jab.x, jab.y, zc + 0.02, 5, { vz: 0.6, vy: 0.15, spread: 0.12, floor: HX.y0 + 0.01, r: 0.009 });
          }
          const drive = ph < 0.3 ? ease(ph / 0.3) : 1 - ease((ph - 0.44) / 0.5);
          H.tool = true; H.tip.set(jab.x, jab.y, zc + 0.10 - 0.12 * drive); H.dir.set(-0.12, 0.05, -1).normalize();
          j.roll = 0.9 * ease((ph - 0.3) / 0.2) * (1 - ease((ph - 0.7) / 0.3));
          l.on = true; l.kind = "palm"; const q = k % 3 === 2 ? Math.sin(ph * Math.PI) : 0;
          l.p.set(cx() - 0.22, HX.y0 + 0.012, zc + 0.30 + 0.16 * q); l.n.set(0, 1, 0); l.along.set(0.1, 0, -1);
          const d0 = S.depth, hard = S.patched ? 1.4 : 1;
          S.depth = Math.min(CORE, S.depth + dt * T.rate * CORE / (100 * hard)); takeGrit((S.depth - d0) / CORE * 3.7);
          coreMesh.position.z = HX.z1 - BD - 0.002 - S.depth;
          if (pile && S.floor > 0) draw();
          heard += dt; if (heard > 2.2) { heard = 0; W.noise(cx(), zf, T.loud * 0.8, "scrape"); }
          return false;
        }
        // only the outer face left: both palms on it, and shove
        push += dt;
        const cyc = push % 1.15, load = cyc < 0.45 ? ease(cyc / 0.45) : 1 - ease((cyc - 0.55) / 0.35), hit = Math.floor(push / 1.15);
        for (const q of [1, -1]) { const hh = q > 0 ? r : l; hh.on = true; hh.kind = "palm"; hh.p.set(cx() + q * 0.15, HX.y0 + 0.30, zc + 0.015 - 0.03 * load * (1 + hit * 0.4)); hh.n.set(0, 0, 1); hh.along.set(-q * 0.2, 1, 0); }
        j.dz = -reach() * 0.95 - 0.10 - 0.05 * load;
        S.heave = hit; outer.position.z = HX.z0 + 0.14 - 0.012 * hit - 0.006 * load;
        if (hit !== n && cyc > 0.4) { n = hit; wsfx("thud", cx(), HX.z0, { y: 0.4, ref: 3, volume: 0.4, gap: 0.2 }); W.crumbs(cx(), HX.y1 - 0.03, HX.z0 + 0.2, 6, { spread: 0.6, floor: HX.y0 }); if (CBZ.shake) CBZ.shake(0.04); }
        if (hit >= 3 && cyc > 0.42) {
          S.through = true; S.heave = 0; dropT = 0; draw();
          wsfx("collapse", cx(), HX.z0 - 0.4, { y: 0.2, ref: 3.2, volume: 0.30, gap: 0.3 }); W.crumbs(cx(), HX.y0 + 0.3, HX.z0 - 0.1, 16, { vz: -0.9, spread: 0.7, floor: 0.06, r: 0.016 });
          W.noise(cx(), HX.z0 - 1, 17, "crash");
          return true;
        }
        return false;
      },
      onEnd: function () { if (outer) outer.position.z = HX.z0 + 0.14; draw(); },
    };
  }
  let dropT = 9;
  function chunkTick(dt) {
    if (!chunks || !S.through || dropT > 1.2) return;
    dropT += dt;
    const fl = 0.06;
    chunks.children.forEach(function (m, i) {
      const R = m.userData.rest, u = clamp(dropT / 0.55, 0, 1), sx = cx() + (i % 3 - 1) * 0.24, sy = HX.y0 + 0.12 + Math.floor(i / 3) * 0.2, b = clamp((dropT - 0.55) / 0.25, 0, 1);
      m.position.set(sx + (R.x - sx) * u, Math.max(R.y, sy + (R.y - sy) * u * u) + Math.sin(b * Math.PI) * 0.03, HX.z0 + 0.1 + (R.z - HX.z0 - 0.1) * u);
      m.rotation.set(R.a * u * 0.6, R.a, 0.2 * u);
      if (m.position.y < fl) m.position.y = fl;
    });
  }

  // one block after another, out of the hole (put = false) or back into it
  const SETT = 0.62;
  function setBlocks(dt, t, put, H) {
    const L = put ? S.order.slice().reverse() : S.order;
    const list = L.filter((i) => S.out[i]);
    const at = Math.floor(t / SETT), u = (t % SETT) / SETT;
    if (at >= list.length) { for (const i of list) blocks[i].held = false; S.up = put; draw(); return true; }
    for (let k = 0; k < list.length; k++) {
      const b = blocks[list[k]], sl = b.slot;
      take(b);
      let v = k < at ? 1 : k > at ? 0 : u;                                  // 0 where it started .. 1 where it goes
      const p = put ? 1 - v : v, lift = Math.sin(clamp(v, 0, 1) * Math.PI);  // p: 0 in the wall .. 1 on the stack
      const slide = ease(clamp(p / 0.35, 0, 1)), carry = ease(clamp((p - 0.25) / 0.75, 0, 1)), zo = b.hz - 0.004 + (BD + 0.10) * slide;
      b.m.position.set(b.hx + (sl.x - b.hx) * carry, b.hy + (sl.y - b.hy) * carry + 0.06 * lift, zo + (sl.z - zo) * carry);
      b.m.rotation.y = sl.r * carry;
      if (k === at) {
        const c = Math.cos(b.m.rotation.y), s = Math.sin(b.m.rotation.y), hw = b.w / 2 + 0.002;
        for (const q of [1, -1]) { const hh = q > 0 ? H.r : H.l; hh.on = true; hh.kind = "palm"; hh.stiff = 26; const sz = 0.05; hh.p.set(b.m.position.x + q * hw * c + sz * s, b.m.position.y - 0.01, b.m.position.z - q * hw * s + sz * c); hh.n.set(q * c, 0, -q * s); hh.along.set(-s * 0.6, 0.5, -c * 0.9); }
        H.lean = 0.26 + (0.45 - b.m.position.y) * 0.3; H.twist = -Math.sign(sl.x - b.hx) * 0.42 * carry;
        if (u + dt / SETT >= 1) wsfx("thud", b.m.position.x, b.m.position.z, { y: 0.2, ref: 2, volume: 0.24, gap: 0.12 });
      }
    }
    // the joints are drawn only on seated blocks; while they are in the air there are none
    jointMesh.visible = false; if (at === list.length - 1 && u + dt / SETT >= 1) jointMesh.visible = true;
    return false;
  }
  // put it back, and if there is soap, make it a wall again
  function coverJob(outside) {
    const zf = HX.z1;
    let ph = "set", mt = 0, n = -1;
    const soap = !outside && has("Soap") && (S.pocket > 0.02 || S.floor > 0.02);
    return {
      id: "cover", face: outside ? 0 : wallFace, posture: "kneel", at: { x: cx() + 0.03, z: outside ? HX.z0 - 0.66 : zf + 0.66 },
      tick: function (dt, j, H) {
        mt += dt;
        if (ph === "set") {
          if (S.up) { ph = soap ? "paste" : null; mt = 0; return !ph; }
          const done = setBlocks(dt, mt, true, H);
          if (outside) {                                       // reached back down the hole for them
            const q = Math.sin(((mt / SETT) % 1) * Math.PI);
            for (const s of [1, -1]) { const hh = s > 0 ? H.r : H.l; hh.p.set(cx() - s * 0.16, HX.y0 + 0.28, HX.z0 + 0.10 + 0.26 * q); hh.n.set(0, 0, -1); hh.along.set(s * 0.2, 1, 0); }
            H.lean = 0.5 + 0.12 * q; H.twist = 0;
          }
          if (done) { ph = soap ? "paste" : null; mt = 0; return !ph; }
          return false;
        }
        // a wet bar worked into the joints with the thumb, grit pressed in after it
        const T = 4.2, u = mt / T, i = Math.min(6, Math.floor(u * 7)), b = blocks[S.order[i]];
        jointAt(b, (u * 7) % 1, _a);
        H.r.on = true; H.r.kind = "press"; H.r.p.set(_a.x, _a.y, zf + 0.004); H.r.n.set(0, 0, 1); H.r.along.set(0, 1, 0);
        H.l.on = true; H.l.kind = "palm"; H.l.p.set(HX.x0 - 0.12, HX.y1 + 0.14, zf + 0.004); H.l.n.set(0, 0, 1); H.l.along.set(0.2, 1, 0);
        H.lean = 0.22 + (0.45 - _a.y) * 0.45; H.twist = Math.sin(mt * 9) * 0.03;
        if (Math.floor(mt / 0.42) !== n) { n = Math.floor(mt / 0.42); wsfx("cloth", _a.x, zf, { y: _a.y, ref: 1.2, volume: 0.16, gap: 0.2 }); }
        for (let s = 0; s < JN; s++) for (let q = 0; q < i; q++) jointMesh.setColorAt(S.order[q] * JN + s, _col.setHex(0x8d949c));
        if (jointMesh.instanceColor) jointMesh.instanceColor.needsUpdate = true;
        if (u < 1) return false;
        if (CBZ.econ.takeItem) CBZ.econ.takeItem("Soap");
        const use = Math.min(S.pocket, 0.12); S.pocket -= use; S.floor = Math.max(0, S.floor - 0.12 + use);
        S.paste = 1; draw();
        return true;
      },
      onEnd: function () { for (const b of blocks) b.held = false; jointMesh.visible = true; draw(); },
    };
  }
  // the pile on the floor, into your pockets with the edge of a hand
  function sweepJob() {
    const n0 = S.floor, px = cx(), pz = HX.z1 + 0.17, take = Math.min(n0, 1 - S.pocket);
    let n = -1;
    return {
      id: "sweep", face: wallFace, posture: "kneel", at: { x: px + 0.05, z: HX.z1 + 0.80 },
      tick: function (dt, j, H) {
        const T = 0.8 + take * 2.4, u = j.pht / T, s = Math.sin(j.pht * 6.2), k = Math.floor(j.pht * 6.2 / Math.PI);
        for (const q of [1, -1]) { const hh = q > 0 ? H.r : H.l; hh.on = true; hh.kind = "palm"; hh.p.set(px + q * (0.20 - 0.10 * Math.max(0, s)), (HX.floor || 0) + 0.012, pz + 0.02 * q); hh.n.set(0, 1, 0); hh.along.set(-q * 0.6, 0, -1); }
        H.lean = 0.62; H.twist = s * 0.05;
        if (k !== n) { n = k; wsfx("step", px, pz, { y: 0.1, ref: 1.6, volume: 0.22, gap: 0.1 }); W.crumbs(px, 0.03, pz, 2, { spread: 0.3, floor: HX.floor || 0 }); }
        const d = Math.min(take * dt / T, S.floor); S.floor -= d; S.pocket = Math.min(1, S.pocket + d); draw();
        return u >= 1;
      },
    };
  }

  /* 3. DOWN THE PAN: a handful at a time. The cistern has to fill again, and
     too much at once stops it up. */
  function panJob(c) {
    const px = cx2().x, pz = cx2().z;
    let done = 0;
    return {
      id: "flush", face: wallFace, posture: "kneel", at: { x: px, z: pz + 0.86 },
      tick: function (dt, j, H) {
        const t = j.pht, tipT = clamp((t - 0.35) / 0.9, 0, 1), press = t > 1.55;
        H.r.on = H.l.on = true; H.r.kind = H.l.kind = "palm";
        if (!press) {
          for (const q of [1, -1]) { const hh = q > 0 ? H.r : H.l; hh.p.set(px + q * 0.07, 0.72 - 0.05 * tipT, pz + 0.16); hh.n.set(q * 0.4, -0.3, 1).normalize(); hh.along.set(-q * 0.7, -0.3, -0.6); }
          if (tipT > 0 && tipT < 1) { W.crumbs(px, 0.66, pz + 0.05, 2, { spread: 0.10, floor: 0.40, vy: -0.4 }); const d = Math.min(S.pocket, 0.36 * dt / 0.9); S.pocket -= d; }
        } else {
          H.l.on = false; H.r.kind = "press"; H.r.p.set(px + 0.13, 0.86, pz - 0.09); H.r.n.set(0, 0, 1); H.r.along.set(0, 1, 0);
          if (!done && t > 1.8) { done = 1; S.pan += 1; wsfx("water", px, pz, { y: 0.5, ref: 3.4, volume: 0.6, gap: 0.5 }); wsfx("splash", px, pz, { y: 0.5, ref: 2, volume: 0.25, gap: 0.5 }); if (S.pan > 2.4) W.noise(px, pz, 11, "water"); }
        }
        H.lean = press ? 0.10 : 0.26;
        return t > 2.3;
      },
    };
  }
  const _pan = { x: 0, z: 0 };
  function cx2() { const c = pcell(); _pan.x = c.x + (c.hx - 0.55); _pan.z = c.z - (c.hz - 0.32); return _pan; }

  /* THE YARD TAKES IT. It runs out of your cuffs while you walk on the
     ground outside: a few crumbs a step and a pale smear where they land. */
  let cuffT = 0, cuffSide = 1;
  function inYard(x, z) {
    const w = CBZ.WORLD || {}, y = w.northYard;
    if (y && x > y.x0 + 1 && x < y.x1 - 1 && z > y.z0 + 1 && z < y.z1 - 1) return !underRoof(x, z);
    const s = w.southBlock;
    return !!(s && x > s.x0 + 1 && x < s.x1 - 1 && z > s.z0 + 1 && z < s.z1 - 1 && !underRoof(x, z));
  }
  let roofAt = -1, roofVal = true;
  const _hit = { hit: false };
  function underRoof(x, z) {
    // asked four times a second at most; anything solid over his head is indoors
    if (Math.abs((g.elapsed || 0) - roofAt) < 0.25) return roofVal;
    roofAt = g.elapsed || 0; roofVal = false;
    const RR = CBZ.prisonRoofs;
    if (Array.isArray(RR)) for (const r of RR) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) { roofVal = true; break; }
    return roofVal;
  }
  function gritTick(dt) {
    const p = P();
    if (S.pan > 0) S.pan = Math.max(0, S.pan - dt / 22);
    if (!(S.pocket > 0.004) || J || !p || p.dead || CBZ.crawling || (p.pos.y || 0) > 0.6) return;
    const sp = p.speed || 0;
    if (sp < 0.5 || !inYard(p.pos.x, p.pos.z)) return;
    const k = Math.min(1.7, sp / 2.2);
    S.pocket = Math.max(0, S.pocket - dt * 0.062 * k);
    if ((cuffT -= dt * k) <= 0) {
      cuffT = 0.2; cuffSide = -cuffSide;
      const yaw = CBZ.playerChar ? CBZ.playerChar.group.rotation.y : 0, x = p.pos.x + Math.cos(yaw) * 0.11 * cuffSide - Math.sin(yaw) * 0.08, z = p.pos.z - Math.sin(yaw) * 0.11 * cuffSide - Math.cos(yaw) * 0.08;
      W.crumbs(x, (p.pos.y || 0) + 0.09, z, 4, { spread: 0.05, spreadZ: 0.05, floor: (p.pos.y || 0) + 0.004, r: 0.007 });
      W.dab(x, (p.pos.y || 0) + 0.012, z, 0.035 + Math.random() * 0.045);
    }
  }

  /* ==========================================================
     4. WHO SEES WHAT. A look adds up on the officer doing the looking.
     ========================================================== */
  let lookT = 0;
  const _eye = V3();
  function sees(gd, x, y, z) { try { return !!(CBZ.guardSeesPoint && CBZ.guardSeesPoint(gd, x, y, z, 1)); } catch (e) { return false; } }
  function lookTick(dt) {
    if ((lookT -= dt) > 0) return;
    const step = 0.25; lookT = step;
    if (!HX || g.role === "cop") return;
    const show = showing(), digging = J && J.id === "dig", floor = S.floor > 0.25 ? Math.min(1, S.floor) * 0.7 : 0;
    const p = P(), leaking = S.pocket > 0.02 && !J && (p.speed || 0) > 0.5 && inYard(p.pos.x, p.pos.z);
    const dark = CBZ.prisonSchedule && CBZ.prisonSchedule.is && CBZ.prisonSchedule.is("blackout") ? 0.45 : 1;
    const zc = HX.z1 + 0.05, xc = cx();
    for (const gd of CBZ.guards || []) {
      if (!upright(gd) || gd.bribed > 0) continue;
      const gp = gd.group.position, d = Math.hypot(gp.x - xc, gp.z - zc);
      let see = 0;
      if (d < 9 && !S.found && (gp.y || 0) < 1.6) {
        // blocks out reads across the cell; dark joints want a man bent over them
        const range = show >= 1 ? 9 : 0.8 + show * 4.5;
        if (show > 0.02 && d < range && gp.z > HX.z1 && sees(gd, xc, HX.y0 + 0.35, zc)) see = show * (1 - d / (range + 3));
        if (floor && d < 7.5 && gp.z > HX.z1 && sees(gd, xc, 0.15, zc + 0.15)) see = Math.max(see, floor * (1 - d / 9) * 0.8);
        if (digging && d < 9 && gp.z > HX.z1 && sees(gd, p.pos.x, 0.7, p.pos.z)) see = Math.max(see, 1.3);
      }
      gd._wallLook = Math.max(0, (gd._wallLook || 0) + (see > 0 ? see * dark * step : -0.12 * step));
      if (gd._wallLook > 0.8) { gd._wallLook = 0; found(gd); }
      // grit running out of your trousers in front of him
      if (leaking) {
        const dy = Math.hypot(gp.x - p.pos.x, gp.z - p.pos.z);
        if (dy < 8.5 && sees(gd, p.pos.x, 0.3, p.pos.z)) {
          gd._bootLook = (gd._bootLook || 0) + step * (1.2 - dy / 9);
          if (gd._bootLook > 2.0) { gd._bootLook = -30; boots(gd); }
        }
      }
      if (gd._bootLook < 0) gd._bootLook = Math.min(0, gd._bootLook + step);
    }
  }
  // he does not know what it is, only that a man's cuffs are full of mortar: somebody goes and looks at the cell
  function boots(gd) {
    say(gd, "What's that on your boots?", 2.2);
    if (CBZ.addHeat) CBZ.addHeat(9);
    S.tip = 6;
  }
  function tipTick(dt) {
    if (!(S.tip > 0) || (S.tip -= dt) > 0) return;
    S.tip = 0;
    sendToCell();
  }
  function sendToCell() {
    const c = pcell(); if (!c) return null;
    let best = null, bd = 1e9;
    for (const gd of CBZ.guards || []) {
      if (!upright(gd) || gd.hunt > 0 || gd._duty || gd._escort || gd._shakedown || gd.post === "tower" || (gd.investigate && gd.investigate.t > 0)) continue;
      const d = Math.hypot(gd.group.position.x - c.x, gd.group.position.z - c.z);
      if (d < bd) { bd = d; best = gd; }
    }
    if (best) best.investigate = { x: c.x + 0.2, z: c.z + 0.6, t: 12, scan: 0, type: "cell", npts: 2 };
    return best;
  }
  W.sendToCell = sendToCell;
  // FOUND. He says so, you are for it, and the masons are in before you are back
  function found(gd) {
    if (S.found) return false;
    S.found = true; S.foundT = 0;
    if (J && J.id !== "") finish(false);
    say(gd, anyOut() ? "There's a hole in this wall!" : (S.floor > 0.25 && showing() < 0.3 ? "Where's all this grit from?" : "This wall's been dug at."), 2.4);
    if (CBZ.reportCrime) { try { CBZ.reportCrime(anyOut() ? 70 : 40, { type: "escape" }); } catch (e) {} }
    if (CBZ.addHeat) CBZ.addHeat(anyOut() ? 48 : 26);
    return true;
  }
  /* What an officer with his hands on that wall turns up. thoroughness 0..1:
     a glance from the bars .. a man on his knees with a torch. */
  W.find = function (th) {
    if (!HX || S.found) return null;
    const show = showing();
    if (show >= 1) return "hole";
    if (S.floor > 0.12) return "grit";
    if (show > 0.02 && th > (S.paste ? 0.86 : 0.35)) return anyOut() ? "hole" : "wall";
    return null;
  };
  W.discover = found;
  function patchTick(dt) {
    if (!S.found) return;
    S.foundT += dt;
    const p = P(), c = pcell();
    if (S.foundT < 25 || !c || Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 14) return;
    S.patched++;
    const pk = S.pocket, pt = S.patched;
    resetWall(false); S.pocket = pk; S.patched = pt; S.joint[3] = 0;
    for (const b of blocks) { tint(b.inn.geometry, 0xc4c8c6); tint(b.m.geometry, 0xb4b6b5); }     // new block, new mortar, no paint
  }

  /* ==========================================================
     THE HOLE AS A WAY THROUGH (systems/interactions.js crawls it: `through`
     is a mouth that opens straight into the other mouth, no duct between).
     ========================================================== */
  let mouthIn = null, mouthOut = null;
  function mouths() {
    if (mouthIn && mouthIn.hx === HX) return;
    const x = cx(), y = HX.y0 + 0.3, sill = HX.y0 + 0.02;
    mouthIn = { x: x, z: HX.z1 + 0.9, y: 0, name: "Court", through: true, hx: HX, mouth: { kind: "wall", x: x, z: HX.z1, y: y, nx: 0, nz: 1, sill: sill } };
    mouthOut = { x: x, z: HX.z0 - 0.9, y: 0, name: "Cell", through: true, mouth: { kind: "wall", x: x, z: HX.z0, y: y, nx: 0, nz: -1, sill: sill } };
    mouthIn.dest = mouthOut; mouthOut.dest = mouthIn;
  }
  W.through = function () { return !!(HX && S.through); };
  W.open = function () { return !!(HX && S.through && !S.up); };

  CBZ.prisonDigGo = function () {
    if (!HX || J) return;
    const p = P(), inside = p.pos.z > HX.z1;
    if (S.through) {
      mouths();
      if (S.up) { W.start(inside ? clearJob() : clearJob(true)); return; }
      if (CBZ.prisonCrawl) CBZ.prisonCrawl(inside ? mouthIn : mouthOut);
      return;
    }
    const tool = W.toolFor("dig");
    if (!tool || !inside) return;
    W.start(S.depth >= 0.24 && loose() && !S.up ? burrowJob(tool) : digJob(tool));
  };
  function clearJob(outside) {
    const j = coverJob(outside);
    j.id = "clear"; let mt = 0;
    j.tick = function (dt, jj, H) { mt += dt; return setBlocks(dt, mt, false, H); };
    return j;
  }
  CBZ.prisonDigCover = function () { if (HX && !J && anyOut() && !S.up) W.start(coverJob(P().pos.z < HX.z0)); };
  CBZ.prisonDigSweep = function () { if (HX && !J && S.floor > 0.05 && S.pocket < 0.95) W.start(sweepJob()); };
  CBZ.prisonGritFlush = function () { if (!J && S.pocket > 0.02 && S.pan < 3) W.start(panJob()); };

  function prompts() {
    if (!HX || J || CBZ.crawling || !CBZ.prisonPrompt || g.role === "cop") return;
    const p = P(), x = cx();
    if (!p || (p.pos.y || 0) > 1.4 || !bodyFree()) return;
    const inside = p.pos.z > HX.z1, dx = p.pos.x - x, dz = p.pos.z - (inside ? HX.z1 + 0.6 : HX.z0 - 0.6), d2 = dx * dx + dz * dz;
    if (d2 < 1.7 && (inside || S.through)) {
      const at = { x: x, y: HX.y1 + 0.12, z: inside ? HX.z1 + 0.06 : HX.z0 - 0.06 };
      const tool = W.toolFor("dig");
      let verb = "Scrape", sub = "";
      if (S.through) verb = S.up ? "Pull out" : "Crawl";
      else if (loose()) verb = "Dig"; else if (anyOut() && S.up) verb = "Pull out";
      if (!S.through && !tool) sub = "needs something hard";
      CBZ.prisonPrompt("dig", "@prisonDigGo", verb, { at: at, d2: d2 * 0.9, key: "e", bind: true, sub: sub, group: "dig", row: 0, noReach: true });
      if (anyOut() && !S.up) CBZ.prisonPrompt("dig-cover", "@prisonDigCover", "Put back", { at: at, d2: d2 * 0.9 + 0.01, key: "f", bind: true, group: "dig", row: 1, noReach: true });
      else if (inside && S.floor > 0.05 && S.pocket < 0.95) CBZ.prisonPrompt("dig-sweep", "@prisonDigSweep", "Sweep up", { at: at, d2: d2 * 0.9 + 0.01, key: "f", bind: true, group: "dig", row: 1, noReach: true });
    }
    if (inside && S.pocket > 0.02 && S.pan < 3) {
      const q = cx2(), px = p.pos.x - q.x, pz = p.pos.z - (q.z + 0.7), pd = px * px + pz * pz;
      if (pd < 1.1) CBZ.prisonPrompt("grit-flush", "@prisonGritFlush", "Flush the grit", { at: { x: q.x, y: 0.75, z: q.z }, d2: pd * 0.9, key: "f", bind: true, group: "pan", row: 1, noReach: true });
    }
  }
  (CBZ._prisonPromptSites || (CBZ._prisonPromptSites = [])).push(
    { id: "dig", act: "@prisonDigGo", was: "(none: a hatch in the cell floor)", now: "Scrape / Dig / Pull out / Crawl, over the wall" },
    { id: "dig-cover", act: "@prisonDigCover", was: "(none)", now: "Put back, over the hole" },
    { id: "dig-sweep", act: "@prisonDigSweep", was: "(none)", now: "Sweep up, over the grit" },
    { id: "grit-flush", act: "@prisonGritFlush", was: "(none)", now: "Flush the grit, over the pan" }
  );

  /* ==========================================================
     5. FOUR SCREWS, AND SIX BARS. The vent grilles and hatch lids (systems/
        interactions.js) and the culvert's welded grate (systems/escapeplan.js)
        are worked on this rig. A screw that is out stays out, a bar that is
        through stays through: come back to it another night.
     ========================================================== */
  let screwHead = null;
  function screwAt(p, n, k, turn) {
    if (!screwHead || !screwHead.parent) {
      const c = new THREE.CylinderGeometry(0.011, 0.007, 0.022, 10); c.rotateX(Math.PI / 2);
      const s = new THREE.BoxGeometry(0.018, 0.0028, 0.002); s.translate(0, 0, 0.0112);
      screwHead = new THREE.Group(); screwHead.userData.dynamic = true;
      for (const q of [[c, 0xb4bcc4], [s, 0x202326]]) { const m = new THREE.Mesh(q[0], CBZ.cmat(q[1])); m.userData.dynamic = true; screwHead.add(m); }
      (CBZ.prisonRoot || CBZ.scene).add(screwHead);
    }
    screwHead.visible = k != null;
    if (k == null) return;
    screwHead.position.copy(p).addScaledVector(n, 0.004 + 0.024 * k);
    screwHead.lookAt(_n.copy(screwHead.position).add(n)); screwHead.rotateZ(turn);
  }
  const _c0 = V3(), _nn = V3(), _tt = V3(), _uu = V3();
  W.grille = function (v, tool, o) {
    o = o || {};
    const m = v.mouth, floor = m.kind === "floor", p = P();
    const f = m.y || 0;
    let face, at, corner;
    if (floor) {
      let ox = p.pos.x - m.x, oz = p.pos.z - m.z; const l = Math.hypot(ox, oz) || 1; ox /= l; oz /= l;
      // square to the nearest side of the lid
      if (Math.abs(ox) > Math.abs(oz)) { ox = Math.sign(ox); oz = 0; } else { oz = Math.sign(oz); ox = 0; }
      const e = (m.size || 0.77) * 0.5, sc = e * 0.98;
      face = Math.atan2(-ox, -oz); at = { x: m.x + ox * (e + 0.44), z: m.z + oz * (e + 0.44) };
      _tt.set(-oz, 0, ox);
      const tx = -oz, tz = ox;
      // the near two first, then the far two at a stretch
      corner = (i, out) => { const a = i % 2 ? 1 : -1, b = i < 2 ? 1 : -1; return out.set(m.x + tx * a * sc * 0.86 + ox * b * sc * 0.86, f + 0.048, m.z + tz * a * sc * 0.86 + oz * b * sc * 0.86); };
      _nn.set(0, 1, 0);
    } else {
      face = Math.atan2(-m.nx, -m.nz); at = { x: m.x + m.nx * 0.62, z: m.z + m.nz * 0.62 };
      const tx = -m.nz, tz = m.nx;
      corner = (i, out) => { const a = i % 2 ? 1 : -1, b = i < 2 ? 1 : -1; return out.set(m.x + tx * a * 0.52 + m.nx * 0.045, m.y + b * 0.38, m.z + tz * a * 0.52 + m.nz * 0.045); };
      _nn.set(m.nx, 0, m.nz);
    }
    const nrm = _nn.clone(), T = tool ? TOOLS[tool] || TOOLS.Shiv : null;
    if (v.screws == null) v.screws = 0;
    if (v.bent == null) v.bent = 0;
    let beat = 0, n = -1, look = 0;
    const tan = V3(-Math.cos(face), 0, Math.sin(face));             // his right, along the thing
    return {
      id: "grille", tool: tool, face: face, posture: "kneel", y: f, at: at,
      tick: function (dt, j, H) {
        look += dt; if (look > 0.2) { look = 0; if (o.seen && o.seen()) { screwAt(null, null, null); W.stop(); return false; } }
        if (T) {
          const i = Math.min(3, Math.floor(v.screws)), k = v.screws - i;
          beat += dt * 1.35;
          const ph = beat % 1, tw = ph < 0.62 ? ease(ph / 0.62) : 1 - ease((ph - 0.62) / 0.38), c = Math.floor(beat);
          corner(i, _c0);
          v.screws = Math.min(4, v.screws + (ph < 0.62 ? dt * T.turn / (2.4 * 0.62) : 0));
          const ang = (c + (ph < 0.62 ? tw : 1)) * -1.5;
          screwAt(_c0, nrm, k, ang);
          H.tool = true; H.tip.copy(_c0).addScaledVector(nrm, 0.013 + 0.024 * k + (ph >= 0.62 ? 0.006 * Math.sin((ph - 0.62) / 0.38 * Math.PI) : 0));
          H.dir.copy(nrm).multiplyScalar(-1); if (floor) H.dir.addScaledVector(_uu.set(Math.sin(face), 0, Math.cos(face)), 0.35).normalize(); else H.dir.y -= 0.12;
          j.roll = -1.3 * tw;
          H.l.on = true; H.l.kind = "palm"; H.l.n.copy(nrm);
          if (floor) { H.l.p.set(m.x + (at.x - m.x) * 0.45, f + 0.05, m.z + (at.z - m.z) * 0.45).addScaledVector(tan, -0.16); H.l.along.set(Math.sin(face), 0, Math.cos(face)); }
          else { H.l.p.set(m.x + nrm.x * 0.05, m.y + 0.10, m.z + nrm.z * 0.05).addScaledVector(tan, -0.24); H.l.along.set(0, 1, 0); }
          const side = (_c0.x - at.x) * tan.x + (_c0.z - at.z) * tan.z;
          H.twist = -side * 0.55; H.side = 0; H.lean = floor ? 0.62 + (i > 1 ? 0.18 : 0) : 0.10 + (1.0 - _c0.y) * 0.45;
          if (c !== n) { n = c; wsfx("click", _c0.x, _c0.z, { y: _c0.y, ref: 1.6, volume: 0.20, gap: 0.2, pitch: 0.7 }); W.noise(_c0.x, _c0.z, 2.6, "scrape"); }
          if (Math.floor(v.screws) > i) {
            wsfx("shell", _c0.x, _c0.z, { y: f, ref: 2.2, volume: 0.20, gap: 0.2, pitch: 1.4 }); W.crumbs(_c0.x + nrm.x * 0.03, _c0.y, _c0.z + nrm.z * 0.03, 1, { floor: f, r: 0.010, color: 0xb4bcc4 });
            if (i >= 3) return true;
          }
          return false;
        }
        // bare hands: fingers behind the edge of the sheet and his weight on it, over and over
        beat += dt / 1.3;
        const ph = beat % 1, pull = ph < 0.55 ? ease(ph / 0.55) : 1 - ease((ph - 0.55) / 0.3), c = Math.floor(beat);
        v.bent = Math.min(1, v.bent + dt / 7.5);
        for (const q of [1, -1]) {
          const hh = q > 0 ? H.r : H.l; hh.on = true; hh.kind = "handle"; hh.stiff = 30; hh.axis.copy(tan); hh.n.copy(nrm);
          if (floor) hh.p.set(m.x + (at.x - m.x) * 0.62, f + 0.055 + 0.03 * pull * v.bent, m.z + (at.z - m.z) * 0.62).addScaledVector(tan, q * 0.20);
          else hh.p.set(m.x, m.y + 0.36, m.z).addScaledVector(nrm, 0.06 + 0.05 * pull * v.bent).addScaledVector(tan, q * 0.28);
        }
        H.lean = (floor ? 0.62 : 0.30) - 0.34 * pull; H.twist = 0.05 * Math.sin(beat * 9) * pull;
        if (c !== n && ph > 0.4) { n = c; wsfx("shell", m.x, m.z, { y: m.y, ref: 7, volume: 0.5, gap: 0.2, pitch: 0.7 }); W.noise(m.x, m.z, 9, "metal"); if (CBZ.shake) CBZ.shake(0.03); }
        return v.bent >= 1;
      },
      onEnd: function (done) { screwAt(null, null, null); if (o.onEnd) o.onEnd(done); },
    };
  };

  // a bar at a time with a bare blade and a rag round one end of it
  W.sawGrate = function (v, o) {
    o = o || {};
    const m = v.mouth, G = v.grate, p = P(), f = m.y || 0, e = (m.size || 1.45) * 0.5;
    let ox = p.pos.x - m.x, oz = p.pos.z - m.z;
    if (Math.abs(ox) > Math.abs(oz)) { ox = Math.sign(ox) || 1; oz = 0; } else { oz = Math.sign(oz) || 1; ox = 0; }
    const face = Math.atan2(-ox, -oz), fx = Math.sin(face), fz = Math.cos(face), rx = -Math.cos(face), rz = Math.sin(face);
    let beat = 0, n = -1, look = 0, loud = 0;
    return {
      id: "saw", tool: "Hacksaw Blade", face: face, posture: "kneel", y: f, at: { x: m.x + ox * (e + 0.30), z: m.z + oz * (e + 0.30) },
      tick: function (dt, j, H) {
        look += dt; if (look > 0.2) { look = 0; if (o.seen && o.seen()) { W.stop(); return false; } }
        const N = G.count, i = Math.min(N - 1, Math.floor(G.done)), k = G.done - i;
        beat += dt * 1.9;
        const ph = beat % 1, st = Math.sin(ph * Math.PI * 2), c = Math.floor(beat * 2);
        // the cut goes round the frame on his side of it: across from left to right
        const lat = (i / (N - 1) - 0.5) * e * 1.35;
        _c0.set(m.x + ox * e * 0.72 + rx * lat, f + 0.052 - 0.012 * k, m.z + oz * e * 0.72 + rz * lat);
        G.done = Math.min(N, G.done + dt / 4.2);
        H.tool = true; H.tip.copy(_c0); H.tip.x += fx * (0.075 + 0.055 * st); H.tip.z += fz * (0.075 + 0.055 * st);
        H.dir.set(fx, -0.10, fz).normalize(); j.roll = 0;
        H.l.on = true; H.l.kind = "palm"; H.l.p.set(_c0.x + fx * 0.02 - rx * 0.24, f + 0.055, _c0.z + fz * 0.02 - rz * 0.24); H.l.n.set(0, 1, 0); H.l.along.set(fx, 0, fz);
        H.lean = 0.66 + 0.05 * st; H.twist = 0.09 * st - lat * 0.4;
        if (c !== n) { n = c; wsfx("shell", _c0.x, _c0.z, { y: f, ref: 3.4, volume: c % 2 ? 0.24 : 0.16, gap: 0.08, pitch: c % 2 ? 0.55 : 0.48 }); W.crumbs(_c0.x, _c0.y, _c0.z, 2, { floor: f, r: 0.004, color: 0xc9b9a0, vy: 0.1 }); }
        loud += dt; if (loud > 1.6) { loud = 0; W.noise(_c0.x, _c0.z, 11, "metal"); }
        if (Math.floor(G.done) > i) { G.show(); wsfx("metal_hit", _c0.x, _c0.z, { y: f, ref: 3, volume: 0.22, gap: 0.2 }); }
        return G.done >= N;
      },
      onEnd: o.onEnd,
    };
  };

  W.holeState = function () { return { joint: S.joint.slice(), out: S.out.filter(Boolean).length, up: S.up, depth: +S.depth.toFixed(3), through: S.through, paste: S.paste, pocket: +S.pocket.toFixed(3), floor: +S.floor.toFixed(3), found: !!S.found, patched: S.patched, showing: +showing().toFixed(3) }; };
  W._S = S; W._draw = draw; W._jobs = { dig: digJob, burrow: burrowJob, cover: coverJob };
  // the pockets are turned out: the grit is on the floor and somebody goes to look at the wall
  W.frisked = function () { if (S.pocket < 0.15) return false; S.pocket = 0; S.tip = 4; return true; };
  W.audit = function () { return Object.assign({ on: !!HX, job: W.job(), phase: J ? J.ph : null, tool: J ? J.tool : null, t: J ? +J.t.toFixed(2) : 0 }, HX ? W.holeState() : {}); };

  let poll = null;
  CBZ.onUpdate(41.6, function (dt) {
    if (!inEscape()) return;
    if (!poll && CBZ.jailBoost && CBZ.jailBoost.newRunWatcher) poll = CBZ.jailBoost.newRunWatcher(0.5);
    if (poll && poll()) { if (J) finish(false, true); resetWall(true); for (const gd of CBZ.guards || []) { gd._wallLook = 0; gd._bootLook = 0; } }
    dt = Math.min(0.1, dt || 0);
    S.work = 0;
    rigTick(dt); gritTick(dt); crumbTick(dt); chunkTick(dt); lookTick(dt); tipTick(dt); patchTick(dt); prompts();
  });
  CBZ.onUpdate(91.45, trunk);
  CBZ.onAlways(41.6, function () { if (J && (!inEscape() || g.state === "idle")) finish(false, true); });

  /* A SPOON ON A MESS HALL TABLE, beside each of the two trays somebody left
     (world/cafeteria.js). Nobody counts them back in. */
  let laid = false;
  CBZ.onUpdate(41.86, function () {
    if (laid || !inEscape() || !CBZ.prisonPlaceItem) return;
    laid = true;
    for (const q of [[-23.86, 0.797, 8.03], [-21.66, 0.797, 16.38]]) { try { CBZ.prisonPlaceItem("Spoon", q[0], q[1], q[2]); } catch (e) {} }
  });

  if (CBZ.definePrison) CBZ.definePrison("systems/prisonwork.js", buildHole);
})();
