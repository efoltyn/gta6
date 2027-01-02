/* ============================================================
   city/airframes.js — EVERY CIVIL AIRCRAFT IN THE GAME, DRAWN FOR REAL.

   OWNER: "It's all poorly drawn right now, but close. Just redraw it all,
   like you did with cars."

   What was wrong: the airliner was 30 box primitives scaled 1.45x (a 54 m
   "A320"), its windows a single glass slit over an open band, its wing one
   swept slab, its engines boxes with a box for an intake. The private jet had
   a 13.5 m span on a 21.5 m body. The light plane was taperBoxes with a plank
   wing. Nothing had control surfaces, no gear retracted, no light blinked.

   What this is: six real types at real dimensions, each lofted from the kit
   (city/airframe_kit.js):
     narrowbody   A320-class twinjet          37.57 x 35.80 m, h 11.76
     widebody     787-9-class twinjet         62.81 x 60.12 m, h 17.02
     turboprop    ATR 72-class regional       27.17 x 27.05 m, h  7.65
     bizjet       super-midsize business jet  20.92 x 21.00 m, h  6.10
     single       C172-class high-wing single  8.28 x 11.00 m, h  2.72
     heli         light twin helicopter        rotor 9.44 m (civil, police,
                  news, medical and VIP; the player's armed helicopter is
                  the AH-64, units/vehicles/ah64_apache.js)
   Each has a lofted fuselage with its real nose and tail cone and REAL window
   holes (cells cut through the skin with a reveal and glass), NACA-section
   wings with the right planform, flaps and ailerons on hinges, turbofans with
   intakes/fans/cores or turboprops/props with blur discs, retracting gear,
   hinged/plug doors, nav lights, strobes and beacons, and a hollow cabin with
   seats and a flight deck.

   FRAME: nose +Z, port +X, up +Y, wheels on y = 0 (gear down). The airport
   convention (nose +X) is a quarter-turn wrapper: build(type, {noseX:true}).

   COST: every type's geometry is built ONCE and shared by every instance
   (a livery is a material, not a mesh). Per instance: ~20 merged meshes. The
   cabin and flight deck draw only within INTERIOR_R of the camera; the
   perforated skin swaps to the same skin with its window holes filled by
   the same glass beyond NEAR_R — nothing but sub-pixel detail changes.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.airframeKit) return;
  const THREE = window.THREE;
  const KT = CBZ.airframeKit;
  const TAU = Math.PI * 2, HP = Math.PI / 2;
  const clamp = KT.clamp, lerp = KT.lerp;

  const NEAR_R = 150;           // m: perforated skin + small detail within this
  const INTERIOR_R = 75;        // m: cabin furniture and flight deck
  const LOD_HYST = 1.12;

  // ---------------------------------------------------------------------------
  //  MATERIALS — shared by the whole fleet; liveries are cached per colour
  // ---------------------------------------------------------------------------
  const cmat = CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };
  function vmat(role, color, opts) {
    if (CBZ.vehicleMat) { try { const m = CBZ.vehicleMat(role, color, opts); if (m && m.isMaterial) return m; } catch (e) {} }
    return cmat(color, opts);
  }
  function basic(color, opts) {
    const m = new THREE.MeshBasicMaterial(Object.assign({ color: color }, opts || {}));
    m._shared = true;
    return m;
  }
  function lam(color, opts) {
    const m = new THREE.MeshLambertMaterial(Object.assign({ color: color }, opts || {}));
    m._shared = true;
    return m;
  }
  let MAT = null;
  function mats() {
    if (MAT) return MAT;
    const sh = function (m) { if (m) m._shared = true; return m; };
    MAT = {
      paint: sh(vmat("paint", 0xf1f3f5, { roughness: 0.42, metalness: 0.2 })),
      belly: sh(vmat("paint", 0xbfc5cc, { roughness: 0.5, metalness: 0.25 })),
      metal: sh(vmat("metal", 0xaeb5bd)),
      bare: sh(vmat("chrome", 0xd9dde2)),
      dark: sh(vmat("plastic", 0x17191d)),
      inlet: sh(lam(0x0a0c0f)),
      tire: sh(vmat("tire", 0x171819)),
      glass: sh(vmat("glass", 0x0f1a25)),
      liner: sh(lam(0xe3e5e7)),
      floor: sh(lam(0x3d4452)),
      fabric: sh(lam(0x2c3a56)),
      leather: sh(lam(0xcdbb9c)),
      cover: sh(lam(0xeceeef)),
      shell: sh(lam(0x8f969f)),
      panel: sh(lam(0x2a2e34)),
      wood: sh(lam(0x5a3d28)),
      // glass with nothing behind it: nobody is flying her, so no screen is on
      // (the pilot's own panel is the live one, city/cockpit.js). No shine: the
      // cabin's light on a glossy black came out mid grey
      off: sh(lam(0x030405)),
      screen: CBZ.screens ? CBZ.screens.plain() : sh(cmat(0x0b1622, { emissive: 0x12304a, ei: 0.85 })),      // (what plays in the cabin)
      clight: sh(cmat(0xfff3dc, { emissive: 0xffeac4, ei: 0.8 })),
      blade: sh(vmat("metal", 0x24292f)),
      navR: basic(0xff2a1e), navG: basic(0x1eff4a), navW: basic(0xf4f8ff),
      strobe: basic(0xffffff), beacon: basic(0xff1a10), land: basic(0xfff6e0),
    };
    return MAT;
  }
  const _liv = new Map();
  function livMat(hex, role) {
    const k = (role || "paint") + ":" + hex;
    let m = _liv.get(k);
    if (!m) { m = vmat(role || "paint", hex, { roughness: 0.4, metalness: 0.25 }); if (m) m._shared = true; _liv.set(k, m); }
    return m;
  }
  /* A MAIN ROTOR SEEN FROM ABOVE IS NEARLY AIR: a pale breath over what lies under it, never a grey plate. Three hands wrote
     how thick it is (the props' blur, this, city/playeraircraft.js spinRotors) and the thickest won: one number now. */
  CBZ.ROTOR_HAZE = 0.07;
  function blurMat() {
    return new THREE.MeshBasicMaterial({ color: 0x1a1d22, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide });
  }

  // Neutral invented liveries — colour schemes, never a real carrier.
  const LIVERIES = [
    { accent: 0x1f4f9a, accent2: 0x0f2446, belly: 0xc4cad1 },
    { accent: 0xb3262c, accent2: 0x3a0f12, belly: 0xc8ccd2 },
    { accent: 0x167a55, accent2: 0x0a3326, belly: 0xc2c8ce },
    { accent: 0xd08a16, accent2: 0x4a2c06, belly: 0xc6cad0 },
    { accent: 0x5a3a8a, accent2: 0x21143a, belly: 0xc5c9cf },
    { accent: 0x2a8fb0, accent2: 0x0c3444, belly: 0xc6cbd1 },
  ];
  function livery(v) {
    if (v && typeof v === "object") return Object.assign({}, LIVERIES[0], v);
    if (typeof v === "number") {
      // a bare colour: use it as the accent, derive a deep second tone
      const r = (v >> 16) & 255, gg = (v >> 8) & 255, b = v & 255;
      const d = ((r * 0.35) << 16) | ((gg * 0.35) << 8) | (b * 0.35);
      return { accent: v, accent2: d, belly: 0xc4cad1 };
    }
    return LIVERIES[0];
  }

  // ---------------------------------------------------------------------------
  //  THE BUILD CONTEXT — buckets per LOD tier, movers, meta
  // ---------------------------------------------------------------------------
  // On phones, defer baking the heavy cabin interior + flight deck ("int"/"deck")
  // until an instance actually approaches within INTERIOR_R (saves ~6+ MB of
  // hidden JS-only geometry at boot for distant parked airliners).
  let _tierMode = "all"; // "all" | "ext" | "int"
  function Ctx(id) {
    this.id = id;
    this.b = { all: KT.bucket(), near: KT.bucket(), far: KT.bucket(), int: KT.bucket(), deck: KT.bucket() };
    this.movers = [];
    this.meta = { id: id, doors: {}, gear: [], surfaces: [], props: [], fans: [], rotors: [] };
  }
  Ctx.prototype.put = function (tier, key, g) {
    if (_tierMode === "ext" && (tier === "int" || tier === "deck")) {
      if (g && g.dispose) g.dispose();
      return g;
    }
    if (_tierMode === "int" && tier !== "int" && tier !== "deck") {
      if (g && g.dispose) g.dispose();
      return g;
    }
    return this.b[tier].put(key, g);
  };
  function drain(it) { let r = it.next(); while (!r.done) r = it.next(); return r.value; }
  Ctx.prototype.finish = function () { return drain(this.finishSteps()); };
  Ctx.prototype.finishSteps = function* () {
    const root = new THREE.Group();
    root.name = "af:" + this.id;
    const tiers = _tierMode === "ext" ? ["all", "near", "far"]
      : (_tierMode === "int" ? ["int", "deck"] : ["all", "near", "far", "int", "deck"]);
    for (const t of tiers) {
      const baked = yield* this.b[t].bakeSteps();
      let holder = root;
      if (t === "deck") { holder = new THREE.Group(); holder.name = "af:deck"; root.add(holder); }
      for (const k in baked) {
        if (!baked[k]) continue;
        const m = new THREE.Mesh(baked[k], mats().paint);
        m.name = "af:mesh:" + t + ":" + k;
        m.userData.mk = k; m.userData.lod = t;
        m.castShadow = t === "all" || t === "near" || t === "far";
        m.receiveShadow = true;
        holder.add(m);
      }
    }
    yield;
    if (_tierMode !== "int") {
      for (const mv of this.movers) root.add(mv);
    }
    return { template: root, meta: this.meta };
  };
  // Door glass needs an opening through both skins, just like a cabin window.
  // Using the leaf outline as the outer ring keeps its edges on the hinges.
  function doorLeaf(Pd, B, hole, windowHole, wall) {
    const opts = { outer: hole, rings: 5 };
    Pd.put("paint", KT.cell(B, 0, 0, 0, 0, windowHole, -0.003, opts));
    opts.flip = true;
    Pd.put("liner", KT.cell(B, 0, 0, 0, 0, windowHole, -wall, opts));
    Pd.put("liner", KT.reveal(B, windowHole, -0.003, -wall));
    Pd.put("glass", KT.pane(B, windowHole, -wall * 0.35, 3));
    Pd.put("dark", KT.seam(B, windowHole, 0.002, 0.009));
  }

  // Leave the doorway clear of the fixed paint stripe. Narrow pinstripes
  // follow the skin more closely than a full dark panel under every window.
  function waistStripe(C, B, front, aft, t0, t1, doorZ, doorW) {
    const solid = function (a, b) {
      if (a - b < 0.01) return;
      const width = t1 - t0;
      for (const band of [[0.17, 0.54], [0.62, 0.7]]) {
        C.put("all", "accent", KT.solidCell(B, a, b, t0 + width * band[0], t0 + width * band[1], 0.009, { zStep: 0.36, tStep: 0.055 }));
      }
    };
    if (doorW) {
      solid(front, doorZ + doorW * 0.5 + 0.035);
      solid(doorZ - doorW * 0.5 - 0.035, aft);
    } else solid(front, aft);
  }

  // The two folding airstairs have different sill heights and different
  // curved door profiles. Find the angle that puts the lowest edge on the
  // apron, then build level treads and their supports in that open pose.
  function airstairs(C, B, hole, windowHole, z, w, h, sill) {
    const P = parts(), hx = sill[0], hy = sill[1];
    doorLeaf(P, B, hole, windowHole, 0.07);
    P.put("dark", KT.seam(B, hole, 0.004, 0.01));
    P.put("liner", KT.reveal(B, hole, -0.003, -0.07));
    const samples = [];
    let angle = Math.PI;
    for (let i = 0; i <= 36; i++) {
      const dy = h * i / 36, dx = B.halfWidthAt(z, hy + dy) - hx;
      const length = Math.hypot(dx, dy);
      if (length >= hy - 0.042) angle = Math.min(angle, Math.atan2(dy, dx) + Math.asin((hy - 0.042) / length));
      samples.push([dx, dy]);
    }
    const c = Math.cos(angle), s = Math.sin(angle), count = Math.ceil(hy / 0.25);
    const rails = [[], []];
    for (let i = 1; i < count; i++) {
      const y = -hy * i / count;
      let x = 0;
      for (let j = 1; j < samples.length; j++) {
        const [a, b] = samples[j-1], [u, v] = samples[j];
        const y0 = b * c - a * s, y1 = v * c - u * s;
        if (y0 >= y && y >= y1) { x = lerp(a * c + b * s, u * c + v * s, (y - y0) / (y1 - y0)); break; }
      }
      const step = function (key, g, dx, dy) {
        P.put(key, g.translate(x + dx, y + dy, 0).rotateZ(angle).translate(hx, hy, z));
      };
      step("dark", new THREE.BoxGeometry(0.218, 0.04, w - 0.123), 0.165, 0);
      step("metal", new THREE.BoxGeometry(0.03, 0.042, w - 0.117), 0.264, 0);
      for (let j = 0; j < 2; j++) {
        const side = (j ? 1 : -1) * (w / 2 - 0.074);
        step("metal", new THREE.BoxGeometry(0.17, 0.024, 0.022).translate(0, 0, side), 0.08, -0.03);
        rails[j].push([x + 0.11, y - 0.035, side]);
      }
    }
    for (const points of rails) P.put("metal", KT.tube(points, 0.022, 10, 5).rotateZ(angle).translate(hx, hy, z));
    for (const k in P.p) for (const g of P.p[k]) g.translate(-hx, -hy, -z);
    const leaf = moverGroup("af:door:L1", P.p, { stair: true });
    leaf.position.set(hx, hy, z);
    C.movers.push(leaf);
    C.meta.doors.L1 = { kind: "airstair", z: z, sillY: hy, skinX: hx, w: w, h: h, side: 1, open: -angle };
  }

  // a mover: a Group whose meshes come from per-material bucket
  function moverGroup(name, parts, ud) {
    const g = new THREE.Group();
    g.name = name;
    Object.assign(g.userData, ud || {});
    if (_tierMode === "int") {
      for (const k in parts) {
        const list = parts[k];
        if (list) for (let i = 0; i < list.length; i++) if (list[i] && list[i].dispose) list[i].dispose();
      }
      return g;
    }
    for (const k in parts) {
      const geo = KT.merge(parts[k]);
      if (!geo) continue;
      const m = new THREE.Mesh(geo, mats().paint);
      m.name = "afm:" + name + ":" + k; m.userData.mk = k;
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    }
    return g;
  }
  function parts() {
    const p = {};
    return { p: p, put: function (k, g) { (p[k] = p[k] || []).push(g); return g; } };
  }

  // a Group whose local +X runs along the hinge p0->p1, local Y as close to
  // `up` as it can be; geometry given in the parent frame is moved into it
  function hinge(name, p0, p1, up, geoList, key, extra) {
    const X = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
    const U = new THREE.Vector3(up[0], up[1], up[2]);
    const Z = new THREE.Vector3().crossVectors(X, U).normalize();
    const Y = new THREE.Vector3().crossVectors(Z, X).normalize();
    const basis = new THREE.Matrix4().makeBasis(X, Y, Z);
    const g = new THREE.Group();
    g.name = name;
    g.position.set(p0[0], p0[1], p0[2]);
    g.quaternion.setFromRotationMatrix(basis);
    g.updateMatrix();
    const inv = new THREE.Matrix4().copy(g.matrix).invert();
    const list = {};
    list[key] = geoList.map(function (gg) { return gg.applyMatrix4(inv); });
    const mg = moverGroup(name + ":m", list);
    while (mg.children.length) g.add(mg.children[0]);
    g.userData.q0 = [g.quaternion.x, g.quaternion.y, g.quaternion.z, g.quaternion.w];
    g.userData.p0 = [p0[0], p0[1], p0[2]];
    Object.assign(g.userData, extra || {});
    return g;
  }

  // ---------------------------------------------------------------------------
  //  SKIN — regions of the (z, th) parameter plane, some perforated
  // ---------------------------------------------------------------------------
  // region: {z0, z1, t0, t1, hole?, key?, pane?, glassKey?}
  // opts: {zStep, tStep, wall, zone:[zFwd, zAft] (liner inside), noLiner}
  function skin(C, B, regions, o) { drain(skinSteps(C, B, regions, o)); }
  function* skinSteps(C, B, regions, o) {
    // big panes (windscreens, doors' glass) follow the curve with rings;
    // a cabin window is small enough to be a flat fan
    for (const r of regions) if (r.hole && r.paneRings == null && r.hole.length < 30 && (r.z0 - r.z1) > 0.7) r.paneRings = 3;
    const step = { zStep: o.zStep, tStep: o.tStep, rings: 2 };
    const wall = o.wall || 0.1;
    let nth = 0;
    for (const r of regions) {
      if ((++nth & 1) === 0) yield;
      const key = r.key || "paint";
      if (r.hole) {
        C.put("near", key, KT.cell(B, r.z0, r.z1, r.t0, r.t1, r.hole, 0, step));
        C.put("far", key, KT.solidCell(B, r.z0, r.z1, r.t0, r.t1, 0, step));
        if (r.pane !== false) {
          C.put("near", r.glassKey || "glass", KT.pane(B, r.hole, -wall * 0.35, r.paneRings || 1));
          C.put("far", r.glassKey || "glass", KT.pane(B, r.hole, 0.006, r.paneRings || 1));
        }
        C.put("near", r.revealKey || "liner", KT.reveal(B, r.hole, 0, -wall));
      } else {
        C.put("all", key, KT.solidCell(B, r.z0, r.z1, r.t0, r.t1, 0, step));
      }
      // the inside liner, within the pressurised zone
      if (o.zone && r.liner !== false && _tierMode !== "ext") {        // (a phone's outside has no inside: it was made and thrown away)
        const z0 = Math.min(r.z0, o.zone[0]), z1 = Math.max(r.z1, o.zone[1]);
        if (z0 - z1 > 0.05) {
          // The bulkhead may clip the cell margin without touching the
          // opening. A solid liner here sealed the turboprop's rear door.
          const inside = r.hole && ((z0 === r.z0 && z1 === r.z1) ||
            r.hole.every(p => p[0] < z0 && p[0] > z1));
          const lk = r.linerKey || "liner";
          if (inside) C.put("int", lk, KT.cell(B, z0, z1, r.t0, r.t1, r.hole, -wall, Object.assign({ flip: true }, step)));
          else C.put("int", lk, KT.solidCell(B, z0, z1, r.t0, r.t1, -wall, Object.assign({ flip: true }, step)));
        }
      }
    }
  }
  // split a z-band into cells around features {zc, half, hole} (nose first)
  function bandCells(zA, zB, t0, t1, feats, key) {
    const f = feats.slice().sort(function (a, b) { return b.zc - a.zc; });
    const out = [];
    let cur = zA;
    for (let i = 0; i < f.length; i++) {
      const a = f[i];
      let top = Math.min(cur, a.zc + a.half), bot = a.zc - a.half;
      const nx = f[i + 1];
      if (nx && bot < nx.zc + nx.half) bot = (a.zc - a.half + nx.zc + nx.half) / 2;
      if (top < cur - 0.02) out.push({ z0: cur, z1: top, t0: t0, t1: t1, key: key });
      out.push({ z0: top, z1: bot, t0: t0, t1: t1, key: key, hole: a.hole, pane: a.pane, liner: a.liner });
      cur = bot;
    }
    if (cur > zB + 0.02) out.push({ z0: cur, z1: zB, t0: t0, t1: t1, key: key });
    return out;
  }
  // (z, y) on the port side → (z, th); mirror th for starboard
  function zth(B, z, y) { return [z, B.thAtY(z, y)]; }
  function mirT(poly) { return poly.map(function (p) { return [p[0], Math.PI - p[1]]; }).reverse(); }

  // ---------------------------------------------------------------------------
  //  LIFTING SURFACES — wing box + hinged control surfaces
  // ---------------------------------------------------------------------------
  // spec: {st: [{le, c, t}] authored along the span (axis 0 = x for wings,
  //   axis 1 = y for a fin), tipExtra: [...] stations beyond (winglet),
  //   surfaces: [{s0, s1, cf, id, kind}], key, mirror, up, M}
  function stationAt(st, axis, s) {
    for (let i = 1; i < st.length; i++) {
      const a = st[i - 1], b = st[i];
      if (s <= b.le[axis] + 1e-9 || i === st.length - 1) {
        const t = clamp((s - a.le[axis]) / ((b.le[axis] - a.le[axis]) || 1), 0, 1);
        return { le: [lerp(a.le[0], b.le[0], t), lerp(a.le[1], b.le[1], t), lerp(a.le[2], b.le[2], t)],
          c: lerp(a.c, b.c, t), t: lerp(a.t, b.t, t), cam: lerp(a.cam || 0, b.cam || 0, t) };
      }
    }
    return Object.assign({}, st[st.length - 1]);
  }
  function lifting(C, spec) {
    const axis = spec.axis || 0, st = spec.st, surf = spec.surfaces || [];
    const sOf = function (x) { return x.le[axis]; };
    const brk = new Set(st.map(sOf));
    for (const s of surf) { brk.add(s.s0); brk.add(s.s1); }
    const xs = Array.from(brk).sort(function (a, b) { return a - b; });
    const cutAt = function (s, side) {
      for (const q of surf) if ((side < 0 ? s > q.s0 + 1e-6 && s <= q.s1 + 1e-6 : s >= q.s0 - 1e-6 && s < q.s1 - 1e-6)) return 1 - q.cf;
      return 1;
    };
    const list = [];
    for (const s of xs) {
      const base = stationAt(st, axis, s);
      const cl = cutAt(s, -1), cr = cutAt(s, +1);
      list.push(Object.assign({}, base, { cut: cl }));
      if (cr !== cl) list.push(Object.assign({}, base, { cut: cr }));
    }
    for (const e of (spec.tipExtra || [])) list.push(e);
    const up = spec.up || [0, 1, 0];
    const key = spec.key || "paint";
    const main = KT.wing(list, { M: spec.M || 22, up: up });
    C.put(spec.tier || "all", key, main);
    if (spec.mirror) C.put(spec.tier || "all", key, KT.mirrorX(main));
    // control surfaces (flaps, ailerons, elevators, rudder)
    for (const q of surf) {
      const sides = spec.mirror ? [1, -1] : [1];
      for (const sd of sides) {
        const a = stationAt(st, axis, q.s0), b = stationAt(st, axis, q.s1);
        const mk = function (s) {
          const cut = 1 - q.cf;
          const le = [s.le[0], s.le[1], s.le[2] - s.c * cut - 0.025];
          return { le: le, c: s.c * q.cf - 0.03, t: Math.min(0.5, 2 * KT.naca(cut, s.t) / q.cf * 0.92), cam: 0 };
        };
        const inner = [];
        for (const s of xs) if (s > q.s0 + 1e-6 && s < q.s1 - 1e-6) inner.push(mk(stationAt(st, axis, s)));
        const sts = [mk(a)].concat(inner, [mk(b)]);
        // pull the ends in 2 cm so the surface sits in its cut-out
        const pull = function (s0, s1) { const d = [s1.le[0] - s0.le[0], s1.le[1] - s0.le[1], s1.le[2] - s0.le[2]]; const l = Math.hypot(d[0], d[1], d[2]) || 1; for (let k = 0; k < 3; k++) s0.le[k] += d[k] / l * 0.02; };
        pull(sts[0], sts[1]); pull(sts[sts.length - 1], sts[sts.length - 2]);
        let g = KT.wing(sts, { M: 16, up: up });
        let p0 = [sts[0].le[0], sts[0].le[1], sts[0].le[2]], p1 = [sts[sts.length - 1].le[0], sts[sts.length - 1].le[1], sts[sts.length - 1].le[2]];
        if (sd < 0) { g = KT.mirrorX(g); p0 = [-p0[0], p0[1], p0[2]]; p1 = [-p1[0], p1[1], p1[2]]; }
        if (sd < 0 && axis === 0) { const t = p0; p0 = p1; p1 = t; }
        // hinge a little aft of the surface LE, on its chord line
        const aftA = sts[0].c * 0.12, aftB = sts[sts.length - 1].c * 0.12;
        const hp0 = [p0[0], p0[1], p0[2] - (sd < 0 && axis === 0 ? aftB : aftA)];
        const hp1 = [p1[0], p1[1], p1[2] - (sd < 0 && axis === 0 ? aftA : aftB)];
        const name = "af:surf:" + q.kind + ":" + q.id + (spec.mirror ? (sd > 0 ? "P" : "S") : "");
        const hg = hinge(name, hp0, hp1, axis === 1 ? [1, 0, 0] : up, [g], q.key || key,
          { kind: q.kind, side: sd, max: q.max || 0.35, fowler: q.fowler || 0 });
        // which rotation sign carries the trailing edge DOWN (or to port for a rudder)
        const te = new THREE.Vector3(0, 0, -1);
        const qq = new THREE.Quaternion().fromArray(hg.userData.q0);
        const inv = qq.clone().invert();
        const tl = te.clone().applyQuaternion(inv);                 // TE direction in hinge frame
        const r = new THREE.Vector3(tl.x, tl.y * Math.cos(0.1) - tl.z * Math.sin(0.1), tl.y * Math.sin(0.1) + tl.z * Math.cos(0.1)).applyQuaternion(qq);
        const wantAxis = axis === 1 ? 0 : 1;                          // rudder: +x (port); others: y
        const delta = axis === 1 ? r.x - te.x : r.y - te.y;
        hg.userData.sgn = axis === 1 ? (delta > 0 ? 1 : -1) : (delta < 0 ? 1 : -1);
        hg.userData.aft = [tl.x, tl.y, tl.z];
        void wantAxis;
        C.movers.push(hg);
        C.meta.surfaces.push(name);
      }
    }
  }

  // ---------------------------------------------------------------------------
  //  ENGINES
  // ---------------------------------------------------------------------------
  // high-bypass turbofan: lip at (x, y, z), fan radius r, nacelle length len
  function turbofan(C, o, idx) {
    const r = o.r, L = o.len, x = o.x, y = o.y, z = o.z;
    const outer = [[r * 0.985, -0.05 * r], [r * 1.04, -0.22 * r], [r * 1.07, -0.7 * r], [r * 1.06, -L * 0.45],
      [r * 1.0, -L * 0.62], [r * 0.9, -L * 0.74], [r * 0.82, -L * 0.78]];
    const lip = [[r * 0.84, -0.14 * r], [r * 0.88, -0.02 * r], [r * 0.93, 0.0], [r * 0.985, -0.05 * r]];
    // Interior surfaces face the airflow. Carry the liner all the way
    // to the fan backing plate, and meet the lip at its exact radius.
    const duct = [[r * .8, -.72 * r - .02], [r * .83, -.5 * r], [r * .84, -.14 * r]];
    const core = [[r * 0.6, -L * 0.74], [r * 0.6, -L * 0.8], [r * 0.54, -L * 0.9], [r * 0.42, -L]];
    const plug = [[r * 0.34, -L * 0.99], [r * 0.3, -L * 1.03], [r * 0.14, -L * 1.13], [0.001, -L * 1.16]];
    const xfp = function (g) { return g.translate(x, y, z); };
    C.put("all", o.key || "paint", xfp(KT.lathe(outer, 32)));
    C.put("all", "bare", xfp(KT.lathe(lip, 32)));
    C.put("all", "inlet", xfp(KT.lathe(duct, 32)));
    C.put("all", "metal", xfp(KT.lathe(core, 24)));
    C.put("all", "dark", xfp(KT.lathe(plug, 20)));
    // the exhaust annulus you look into from behind
    C.put("all", "inlet", xfp(KT.lathe([[r * .82, -L * .78], [r * .78, -L * .75], [r * .59, -L * .75]], 32)));
    C.put("all", "inlet", xfp(KT.lathe([[r * .42, -L], [r * .39, -L * .995], [r * .32, -L * .995]], 24)));
    // fan face: spinner + blades on a mover that spins with N1
    const P = parts();
    P.put("blade", KT.lathe([[0.001, 0.12 * r], [r * 0.14, 0.02 * r], [r * 0.26, -0.18 * r], [r * 0.3, -0.3 * r]], 18));
    C.put("all", "inlet", KT.lathe([[0, -0.3 * r - 0.02], [r * 0.8, -0.3 * r - 0.02]], 32).translate(x, y, z - 0.42 * r));
    const nb = o.blades || 22;
    for (let i = 0; i < nb; i++) {
      const a = i / nb * TAU;
      const bl = KT.wing([{ le: [0, r * 0.28, 0.03 * r], c: r * 0.2, t: 0.08 }, { le: [0, r * 0.8, 0.0], c: r * 0.28, t: 0.05 }], { M: 8, chordDir: [0.55, 0, -0.83], up: [1, 0, 0], cap: false });
      bl.rotateZ(a);
      P.put("blade", bl);
    }
    const fan = moverGroup("af:fan:" + idx, P.p, { spin: "z" });
    fan.position.set(x, y, z - 0.42 * r);
    C.movers.push(fan);
    C.meta.fans.push(fan.name);
    // pylon from the nacelle crown up into the wing
    if (o.pylon) {
      const p = o.pylon;
      C.put("all", o.key || "paint", KT.wing([
        { le: [x, y + r * 0.9, z - L * 0.18], c: L * 0.66, t: 0.1 },
        { le: [x, p.y, p.z], c: p.c, t: 0.09 },
      ], { M: 14, up: [1, 0, 0] }));
    }
  }
  // propeller: n blades radius r, spinner radius rs, at (x,y,z) facing +Z
  function propeller(C, o, idx) {
    const P = parts(), r = o.r, rs = o.rs || r * 0.12;
    P.put(o.spinKey || "paint", KT.lathe([[0.001, rs * 1.9], [rs * 0.55, rs * 1.5], [rs * 0.92, rs * 0.7], [rs, 0], [rs, -rs * 0.6]], 18));
    const n = o.n || 2;
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU;
      const bl = KT.wing([
        { le: [0, rs * 0.7, 0.04], c: r * 0.085, t: 0.18 },
        { le: [0, r * 0.35, 0.05], c: r * 0.13, t: 0.1 },
        { le: [0, r * 0.8, 0.02], c: r * 0.1, t: 0.07 },
        { le: [0, r, -0.01], c: r * 0.05, t: 0.06 },
      ], { M: 10, chordDir: [0.72, 0, -0.69], up: [0, 0, 1], cap: true });
      bl.rotateZ(a);
      P.put("blade", bl);
    }
    const g = moverGroup("af:prop:" + idx, P.p, { spin: "z", r: r });
    g.position.set(o.x, o.y, o.z);
    const disc = new THREE.Mesh(new THREE.RingGeometry(rs * 1.1, r, 40, 1), mats().paint);
    disc.name = "af:blur:" + idx; disc.userData.mk = "blur";
    disc.position.set(o.x, o.y, o.z - 0.02);
    C.movers.push(g, disc);
    C.meta.props.push({ name: g.name, disc: disc.name, r: r });
  }

  // ---------------------------------------------------------------------------
  //  LANDING GEAR
  // ---------------------------------------------------------------------------
  function wheel(P, x, y, z, r, w) {
    const tyre = [[r * 0.72, w / 2], [r * 0.9, w / 2], [r * 0.99, w * 0.36], [r, 0], [r * 0.99, -w * 0.36], [r * 0.9, -w / 2], [r * 0.72, -w / 2]];
    const g = KT.lathe(tyre, 22); g.rotateY(HP); g.translate(x, y, z);
    P.put("tire", g);
    const hub = KT.lathe([[0.001, w * 0.42], [r * 0.5, w * 0.44], [r * 0.72, w * 0.4], [r * 0.72, -w * 0.4], [r * 0.5, -w * 0.44], [0.001, -w * 0.42]], 16);
    hub.rotateY(HP); hub.translate(x, y, z);
    P.put("metal", hub);
  }
  // o: {id, x, z, top (pivot y), r, w, n wheels (2 or 4), track (wheel sep),
  //     bogie length, axis ("z" retract sideways / "x" retract fore-aft), up}
  function gearLeg(C, o) { return drain(gearLegSteps(C, o)); }
  function* gearLegSteps(C, o) {
    const P = parts();
    const yA = o.r;                                    // axle height (gear down)
    const top = o.top;
    const ox = o.offX || 0;
    // oleo: outer cylinder + chromed slider
    P.put("metal", KT.tube([[ox, top, 0], [ox, yA + o.r * 0.9, 0]], o.strutR || 0.12, 6, 10));
    P.put("bare", KT.tube([[ox, yA + o.r * 1.1, 0], [ox, yA + 0.05, 0]], (o.strutR || 0.12) * 0.72, 4, 10));
    // torque link scissors
    P.put("dark", KT.tube([[ox, yA + o.r * 1.4, 0.06], [ox, yA + o.r * 0.95, o.r * 0.35], [ox, yA + o.r * 0.5, 0.06]], 0.025, 6, 5));
    // drag brace back to the structure
    if (o.brace) P.put("metal", KT.tube([[ox, top - 0.1, 0], [ox + o.brace[0], o.brace[1], o.brace[2]]], (o.strutR || 0.12) * 0.45, 4, 8));
    const n = o.n || 2, wr = o.r, ww = o.w;
    if (n === 4 || n === 6) {
      const bl = o.bogie || 1.6;
      P.put("metal", KT.tube([[ox, yA, bl / 2], [ox, yA, -bl / 2]], 0.09, 2, 8));
      const rows = n === 6 ? [bl / 2, 0, -bl / 2] : [bl / 2, -bl / 2];
      for (const zz of rows) for (const s of [1, -1]) { wheel(P, ox + s * (o.track / 2), yA, zz, wr, ww); yield; }
      P.put("metal", KT.tube([[ox - o.track / 2, yA, rows[0]], [ox + o.track / 2, yA, rows[0]]], 0.06, 2, 6));
      P.put("metal", KT.tube([[ox - o.track / 2, yA, rows[rows.length - 1]], [ox + o.track / 2, yA, rows[rows.length - 1]]], 0.06, 2, 6));
    } else if (n === 2) {
      for (const s of [1, -1]) { wheel(P, ox + s * (o.track / 2), yA, 0, wr, ww); yield; }
      P.put("metal", KT.tube([[ox - o.track / 2, yA, 0], [ox + o.track / 2, yA, 0]], 0.05, 2, 6));
    } else {
      wheel(P, ox + (o.wheelSide || 0) * (ww / 2 + 0.05), yA, 0, wr, ww);
      P.put("metal", KT.tube([[ox, yA, 0], [ox + (o.wheelSide || 0) * (ww + 0.1), yA, 0]], 0.04, 2, 6));
    }
    if (o.spat) {
      // fixed-gear wheel spat (a lofted fairing round the wheel)
      const sp = KT.lathe([[0.001, wr * 1.35], [wr * 0.55, wr * 1.1], [wr * 0.72, 0.1], [wr * 0.62, -wr * 1.0], [0.001, -wr * 1.5]], 16);
      sp.scale(ww * 1.7 / (wr * 1.44), 1.05, 1); sp.translate(ox + (o.wheelSide || 0) * (ww / 2 + 0.05), yA + wr * 0.18, 0);
      P.put(o.spatKey || "paint", sp);
    }
    if (o.legDoor) {
      const d = o.legDoor;
      P.put(o.doorKey || "paint", KT.xf(KT.rbox(0.05, d.h, d.w, 0.02, 1), ox + d.x, yA + wr + d.h / 2 + (d.y || 0), d.z || 0));
    }
    // move everything into a group pivoting at the top of the leg; the leg is
    // two draws (rubber + everything metal), a door is its own paint
    const lp = {};
    for (const k in P.p) {
      const kk = (k === "bare" || k === "dark") ? "metal" : k;
      lp[kk] = (lp[kk] || []).concat(P.p[k].map(function (g) { return g.translate(0, -top, 0); }));
    }
    yield;
    const g = moverGroup("af:gear:" + o.id, lp, { axis: o.axis || "z", up: o.up || 0, fixed: !!o.fixed });
    g.position.set(o.x, top, o.z);
    C.movers.push(g);
    C.meta.gear.push(g.name);
    return g;
  }
  // a gear-bay door on a hinge: closed when the gear is up, open when down
  function gearDoor(C, id, p0, p1, w, open, key, flipSide) {
    const g = KT.xf(KT.rbox(Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]), 0.04, w, 0.015, 1), 0, 0, 0);
    // the plate spans +X in hinge space; its width hangs off the hinge on -Z
    g.translate(Math.hypot(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]) / 2, 0, (flipSide ? 1 : -1) * w / 2);
    const h = new THREE.Group(); h.name = "af:gdoor:" + id;
    const X = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]).normalize();
    const Y = new THREE.Vector3(0, 1, 0); const Z = new THREE.Vector3().crossVectors(X, Y).normalize(); Y.crossVectors(Z, X);
    h.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(X, Y, Z));
    h.position.set(p0[0], p0[1], p0[2]);
    const m = new THREE.Mesh(g, mats().paint); m.userData.mk = key || "belly"; m.name = "afm:" + h.name;
    h.add(m);
    h.userData.q0 = [h.quaternion.x, h.quaternion.y, h.quaternion.z, h.quaternion.w];
    h.userData.open = open;
    C.movers.push(h);
  }

  // ---------------------------------------------------------------------------
  //  LIGHTS
  // ---------------------------------------------------------------------------
  function bead(r) { return new THREE.SphereGeometry(r, 8, 6); }
  function lights(C, L) {
    for (const p of L.navR || []) C.put("all", "navR", KT.xf(bead(0.09), p[0], p[1], p[2]));
    for (const p of L.navG || []) C.put("all", "navG", KT.xf(bead(0.09), p[0], p[1], p[2]));
    for (const p of L.navW || []) C.put("all", "navW", KT.xf(bead(0.08), p[0], p[1], p[2]));
    const S = parts(); for (const p of L.strobe || []) S.put("strobe", KT.xf(bead(0.1), p[0], p[1], p[2]));
    const Bc = parts(); for (const p of L.beacon || []) Bc.put("beacon", KT.xf(bead(0.12), p[0], p[1], p[2], 0, 0, 0, 1.4, 0.7, 1.4));
    const Ld = parts(); for (const p of L.land || []) Ld.put("land", KT.xf(bead(0.13), p[0], p[1], p[2], 0, 0, 0, 1, 1, 0.4));
    if (L.strobe && L.strobe.length) C.movers.push(moverGroup("af:strobe", S.p));
    if (L.beacon && L.beacon.length) C.movers.push(moverGroup("af:beacon", Bc.p));
    if (L.land && L.land.length) C.movers.push(moverGroup("af:land", Ld.p));
  }

  // ---------------------------------------------------------------------------
  //  CABIN FURNITURE
  // ---------------------------------------------------------------------------
  // Octagonal outline, gently domed front and back. Shared vertices matter
  // here: two pads per seat, up to several hundred seats on a single plane.
  // a picture out of city/screens.js on a face of the "screen" material
  function shows(name, g) { if (CBZ.screens) CBZ.screens.map(g.attributes.uv.array, name); return g; }
  function seatPad(w, h, d, r) {
    const x = w / 2, y = h / 2;
    const outline = [[x-r,y], [-x+r,y], [-x,y-r], [-x,-y+r], [-x+r,-y], [x-r,-y], [x,-y+r], [x,y-r]];
    const pos = [], idx = [];
    for (const z of [d * 0.42, -d * 0.42]) for (const p of outline) pos.push(p[0], p[1], z);
    pos.push(0, 0, d * 0.5, 0, 0, -d * 0.5);
    for (let i = 0; i < 8; i++) {
      const j = (i + 1) % 8;
      idx.push(i, j, 16, j+8, i+8, 17, i, i+8, j, j, i+8, j+8);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  // one economy seat block facing +Z, origin at floor under the block centre
  function seatBlock(n, sw, opts) {
    opts = opts || {};
    const P = parts();
    if (_tierMode === "ext") return P.p;
    const cush = opts.cushion || 0.43, depth = opts.depth || 0.46, backH = opts.backH || 0.74;
    const W = n * sw;
    for (let i = 0; i < n; i++) {
      const cx = -W / 2 + sw * (i + 0.5);
      P.put(opts.fabric || "fabric", KT.xf(seatPad(sw - 0.045, depth, 0.11, 0.045), cx, cush - 0.055, 0.04, -HP));
      // Panels are in the inclined back's own frame. Tray and catch face
      // the row behind. The head cover rests against the upholstery.
      const back = function (g, y, front) {
        return g.translate(0, y, front).rotateX(-0.14).translate(cx, cush + backH / 2 - 0.02, -depth / 2 + 0.02);
      };
      P.put(opts.fabric || "fabric", back(seatPad(sw - 0.05, backH, 0.11, 0.065), 0, 0));
      P.put("shell", back(seatPad(sw - 0.045, backH - 0.07, 0.045, 0.04), -0.045, -0.057));
      P.put("cover", back(seatPad(sw - 0.15, 0.17, 0.048, 0.035), backH / 2 - 0.11, 0.052));
      const rear = function (w, h, y, z, name) { const g = new THREE.PlaneGeometry(w, h).rotateY(Math.PI); return back(name ? shows(name, g) : g, y, z); };
      P.put("liner", rear(sw - 0.12, 0.19, -0.14, -0.082));
      P.put("floor", rear(0.075, 0.027, -0.047, -0.085));
      P.put("panel", rear(sw - 0.135, 0.183, 0.096, -0.082));
      P.put("screen", rear(sw - 0.165, 0.154, 0.096, -0.085, i % 3 === 1 ? "match" : "world"));
    }
    for (let i = 0; i <= n; i++) {
      const ax = -W / 2 + sw * i;
      P.put("shell", KT.xf(seatPad(depth * 0.89, 0.052, 0.05, 0.018), ax, cush + 0.2, 0, 0, HP));
      P.put("metal", KT.xf(new THREE.CylinderGeometry(0.017, 0.02, 0.315, 4, 1, true), ax, cush + 0.026, -0.131));
    }
    // legs and the spreader beam
    for (const lx of [-W / 2 + 0.12, W / 2 - 0.12]) {
      P.put("metal", KT.tube([[lx, 0, 0.18], [lx, cush - 0.1, 0.05], [lx, 0, -0.2]], 0.022, 6, 5));
    }
    P.put("metal", KT.tube([[-W / 2 + 0.05, cush - 0.12, 0], [W / 2 - 0.05, cush - 0.12, 0]], 0.028, 2, 6));
    return P.p;
  }
  function place(C, tier, block, x, y, z, ry) {
    if (_tierMode === "ext" && tier === "int") return;
    for (const k in block) for (const g of block[k]) {
      const c = g.clone(); if (ry) c.rotateY(ry); c.translate(x, y, z);
      C.put(tier, k, c);
    }
  }
  function disposeBlock(block) { for (const k in block) for (const g of block[k]) g.dispose(); }
  // a flight-deck pilot seat facing +Z, origin on the floor
  function pilotSeat(P, x, y, z, cushion) {
    P.put("leather", KT.xf(KT.rbox(0.5, 0.12, 0.5, 0.05, 2), x, y + cushion - 0.06, z));
    P.put("leather", KT.xf(KT.rbox(0.5, 0.78, 0.12, 0.05, 2), x, y + cushion + 0.38, z - 0.25, -0.2));
    P.put("leather", KT.xf(KT.rbox(0.3, 0.2, 0.12, 0.04, 2), x, y + cushion + 0.86, z - 0.36, -0.2));
    for (const s of [1, -1]) P.put("dark", KT.xf(KT.rbox(0.06, 0.05, 0.36, 0.02, 1), x + s * 0.28, y + cushion + 0.22, z + 0.02));
    P.put("metal", KT.tube([[x, y + 0.02, z], [x, y + cushion - 0.12, z]], 0.07, 2, 10));
    P.put("dark", KT.xf(KT.rbox(0.42, 0.06, 0.62, 0.02, 1), x, y + 0.04, z + 0.05));
  }
  // flight-deck furniture shared by the jets and the turboprop.
  // dk = {B, floorY, zPanel, zSeat, halfW, eyeY, seatX, cushion, overheadY,
  //       overheadW, screens, pedestal, controls: "sidestick" | "yoke"}
  // The "deck" bucket is what cockpit.js hides while you fly (it draws its own
  // live panel and controls then); the "int" bucket is the room and stays.
  // What was here before: a grey box for a panel whose screens faced the nose
  // (so the crew saw a blank slab), an open gap under it to the sky, no stick
  // or yoke, two rods for thrust levers and glowing blue stripes overhead.
  // This structural wall stays put when the flight instruments switch
  // from the static deck to the live panel. Otherwise the pilot sees the
  // propeller hub or sky through the inside of a hollow engine cowling.
  function cockpitFirewall(C, B, z) {
    if (_tierMode !== "ext") C.put("int", "panel", KT.flat(B.section(z, -0.009, 48), null, z, false));
  }

  function flightDeck(C, dk) {
    if (_tierMode === "ext") return;
    const F = dk.floorY, B = dk.B;
    const D = parts();
    // ---- main instrument panel: a face that leans back toward the nose so
    // it looks up at the pilots' eyes, as wide as the nose is at its top edge
    const pTop = dk.eyeY - 0.34, pBot = F + 0.62, pH = pTop - pBot, pc = (pTop + pBot) / 2;
    const pw = B ? Math.min(dk.halfW * 2 - 0.1, (B.halfWidthAt(dk.zPanel, pTop + 0.05) - 0.1) * 2) : dk.halfW * 2 - 0.1;
    const TILT = 0.2, PD = 0.12;
    // panel-local -> deck: x across, y up from the panel's middle, `out`
    // metres proud of the face toward the crew
    const onPanel = function (g, x, y, out) {
      g.translate(x, y, -PD / 2 - out); g.rotateX(TILT); g.translate(0, pc, dk.zPanel); return g;
    };
    D.put("panel", onPanel(KT.rbox(pw, pH, PD, 0.03, 2), 0, 0, -PD / 2));
    // the displays: PFD and ND in front of each pilot, the engine display in
    // the middle when there are five or more. Each is a dark screen in a
    // raised bezel with its row of knobs under it.
    const sz = Math.min(0.2, pH * 0.72), lim = pw / 2 - sz / 2 - 0.03;
    const scr = [];
    for (const s of [1, -1]) {
      scr.push(s * Math.min(lim, dk.seatX + 0.1));
      scr.push(s * Math.min(lim - sz - 0.04, Math.max(sz * 0.6 + 0.02, dk.seatX - 0.16)));
    }
    if ((dk.screens || 6) >= 5) scr.push(0);
    for (const x of scr) {
      D.put("dark", onPanel(new THREE.BoxGeometry(sz + 0.05, sz + 0.05, 0.025), x, 0.02, 0.0125));
      D.put("off", onPanel(new THREE.PlaneGeometry(sz, sz).rotateY(Math.PI), x, 0.02, 0.026));
      for (let k = 0; k < 4; k++) D.put("shell", onPanel(new THREE.BoxGeometry(0.022, 0.016, 0.018), x - sz * 0.36 + k * sz * 0.24, 0.02 - sz / 2 - 0.045, 0.009));
    }
    // ---- glareshield: the hood over the panel, its autopilot strip and knobs
    const zLip = dk.zPanel - 0.2;
    D.put("dark", KT.xf(KT.rbox(pw * 0.98, 0.09, 0.32, 0.03, 2), 0, pTop + 0.05, dk.zPanel - 0.04));
    D.put("panel", KT.xf(new THREE.BoxGeometry(pw * 0.56, 0.075, 0.03), 0, pTop + 0.02, zLip - 0.005));
    for (const x of [-0.3, -0.12, 0.06, 0.24]) D.put("shell", KT.xf(new THREE.CylinderGeometry(0.017, 0.017, 0.03, 10).rotateX(HP), x * pw / 2.4, pTop + 0.02, zLip - 0.03));
    for (const s of [1, -1]) D.put("panel", KT.xf(new THREE.BoxGeometry(0.22, 0.07, 0.03), s * Math.min(pw / 2 - 0.14, dk.seatX + 0.04), pTop + 0.02, zLip - 0.005));
    // ---- under the panel: knee panel, footwells and the wall that closes
    // the nose off (the hole to the outside was here)
    const zW = dk.zPanel + 0.42, zK = dk.zPanel - 0.09;
    const hwB = Math.max(0.3, (B ? B.halfWidthAt(zW, F + 0.03) : dk.halfW) - 0.04);
    const hwT = Math.max(hwB, (B ? B.halfWidthAt(zW, pBot) : dk.halfW) - 0.04);
    const wall = [[hwB, F], [hwT, pBot + 0.02], [-hwT, pBot + 0.02], [-hwB, F]];
    D.put("panel", KT.flat(wall, null, zW, false));
    D.put("panel", KT.flat(wall, null, zW + 0.02, true));
    D.put("panel", KT.xf(KT.rbox(pw, 0.07, zW - zK, 0.02, 1), 0, pBot - 0.02, (zW + zK) / 2));
    D.put("panel", KT.xf(KT.rbox(0.44, pBot - F - 0.04, zW - zK, 0.03, 1), 0, (F + pBot) / 2 - 0.02, (zW + zK) / 2));
    for (const s of [1, -1]) {
      const xi = dk.seatX + 0.24, xo = Math.max(xi + 0.04, Math.min(pw / 2, (B ? B.halfWidthAt(dk.zPanel + 0.15, F + 0.35) : dk.halfW) - 0.04));
      D.put("panel", KT.xf(KT.rbox(xo - xi, pBot - F - 0.04, zW - zK, 0.03, 1), s * (xi + xo) / 2, (F + pBot) / 2 - 0.02, (zW + zK) / 2));
      // rudder pedals: two per pilot on hanging arms
      for (const q of [-1, 1]) {
        const px = s * dk.seatX + q * 0.1, pz = dk.zPanel + 0.12;
        D.put("dark", KT.xf(KT.rbox(0.08, 0.19, 0.025, 0.01, 1), px, F + 0.17, pz, 0.35));
        D.put("dark", KT.tube([[px, F + 0.25, pz + 0.03], [px, pBot - 0.06, pz + 0.16]], 0.012, 2, 5));
      }
    }
    // ---- the flying controls
    if (dk.controls === "sidestick") {
      // a side-stick on each outboard armrest console
      for (const s of [1, -1]) {
        const x = s * (dk.seatX + 0.44), y = F + 0.72, z = dk.zSeat + 0.22;
        D.put("dark", KT.xf(new THREE.CylinderGeometry(0.04, 0.055, 0.05, 12), x, y + 0.025, z));
        D.put("dark", KT.tube([[x, y + 0.04, z], [x, y + 0.13, z + 0.02]], 0.014, 2, 6));
        D.put("dark", KT.xf(KT.rbox(0.045, 0.13, 0.055, 0.018, 2), x, y + 0.19, z + 0.03, 0.18));
        D.put("shell", KT.xf(new THREE.BoxGeometry(0.02, 0.012, 0.02), x, y + 0.26, z + 0.04));
      }
    } else {
      // a yoke on a column in front of each pilot
      for (const s of [1, -1]) {
        const x = s * dk.seatX, zy = dk.zPanel - 0.19, yy = F + 0.72;
        D.put("dark", KT.tube([[x, F + 0.03, zK + 0.06], [x, F + 0.4, zK - 0.02], [x, yy - 0.05, zy + 0.02]], 0.03, 6, 8));
        D.put("dark", KT.xf(KT.rbox(0.13, 0.085, 0.07, 0.02, 2), x, yy, zy));
        for (const q of [1, -1]) {
          D.put("dark", KT.tube([[x + q * 0.05, yy, zy], [x + q * 0.15, yy - 0.01, zy - 0.01], [x + q * 0.175, yy + 0.09, zy - 0.02]], 0.019, 6, 6));
        }
        D.put("shell", KT.xf(new THREE.BoxGeometry(0.06, 0.025, 0.01), x, yy + 0.01, zy - 0.04));
      }
    }
    // ---- centre pedestal: radios and FMS keyboards up front, the thrust
    // levers in their quadrant, speed brake and flap levers either side
    if (dk.pedestal !== false) {
      const pz0 = zK, pz1 = dk.zSeat + 0.1, len = pz0 - pz1, top = F + 0.64;
      D.put("panel", KT.xf(KT.rbox(0.42, top - F, len, 0.03, 2), 0, (F + top) / 2, (pz0 + pz1) / 2));
      for (const s of [1, -1]) {
        D.put("off", KT.xf(new THREE.PlaneGeometry(0.13, 0.09), s * 0.1, top + 0.012, pz0 - 0.1, -HP));
        D.put("dark", KT.xf(new THREE.BoxGeometry(0.16, 0.02, 0.26), s * 0.1, top + 0.005, pz0 - 0.16));
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) {
          D.put("shell", KT.xf(new THREE.BoxGeometry(0.022, 0.012, 0.018), s * 0.1 - 0.045 + c * 0.03, top + 0.017, pz0 - 0.18 - r * 0.03));
        }
      }
      const zq = pz1 + len * 0.42;
      for (const s of [1, -1]) {
        D.put("panel", KT.xf(new THREE.BoxGeometry(0.015, 0.09, 0.26), s * 0.115, top + 0.045, zq));
        D.put("shell", KT.tube([[s * 0.045, top, zq], [s * 0.045, top + 0.14, zq - 0.06]], 0.011, 2, 5));
        D.put("shell", KT.xf(KT.rbox(0.07, 0.035, 0.045, 0.012, 1), s * 0.045, top + 0.155, zq - 0.065));
        D.put("dark", KT.tube([[s * 0.175, top, zq - 0.02], [s * 0.175, top + 0.1, zq - 0.05]], 0.008, 2, 5));
        D.put(s > 0 ? "dark" : "cover", KT.xf(KT.rbox(0.03, 0.03, 0.05, 0.01, 1), s * 0.175, top + 0.105, zq - 0.055));
      }
    }
    for (const k in D.p) for (const g of D.p[k]) C.put("deck", k, g);
    // ---- the room: seats, armrest consoles, overhead panel
    const R = parts();
    for (const s of [1, -1]) pilotSeat(R, s * dk.seatX, F, dk.zSeat, dk.cushion || 0.5);
    if (dk.overheadY && B) {
      // the overhead panel follows the flight-deck ceiling from just behind
      // the windscreen back over the pilots' heads; its switches stand out of
      // it in rows, each row behind a dark divider
      const compact = dk.overheadW < 0.7;
      const za = dk.zSeat + (compact ? -0.11 : 0.37), zb = za - 1.0;
      const inset = compact ? 0.122 : 0.2;
      const hw = Math.min(0.42, (dk.overheadW || 0.9) / 2) / Math.max(0.5, B.st(B.uOfZ(dk.zSeat)).w);
      R.put("panel", KT.patch(B, za, zb, HP - hw, HP + hw, -inset, 8, 6, true));
      for (let i = 0; i < 4; i++) {
        const z = za - 0.12 - i * 0.24;
        const d0 = B.at(z - 0.11, HP, -inset - 0.005);
        R.put("dark", KT.xf(new THREE.BoxGeometry(Math.max(0.2, (dk.overheadW || 0.9) * 0.85), 0.012, 0.012), 0, d0[1], d0[2]));
        for (let j = 0; j < 8; j++) {
          const p = B.at(z, HP - hw * 0.78 + j * hw * 1.56 / 7, -inset - 0.012);
          R.put("shell", KT.xf(new THREE.BoxGeometry(0.035, 0.022, 0.045), p[0], p[1], p[2]));
          if (j % 2 === 0) { const p2 = B.at(z - 0.07, HP - hw * 0.78 + j * hw * 1.56 / 7, -inset - 0.008); R.put("cover", KT.xf(new THREE.BoxGeometry(0.03, 0.014, 0.025), p2[0], p2[1], p2[2])); }
        }
      }
    }
    // armrest consoles along the side walls, out to where the side-stick sits
    for (const s of [1, -1]) {
      const xo = dk.halfW - 0.02, xi = Math.min(xo - 0.18, dk.seatX + 0.3);
      R.put("panel", KT.xf(KT.rbox(xo - xi, 0.14, 0.78, 0.03, 1), s * (xi + xo) / 2, F + 0.65, dk.zSeat + 0.18));
      R.put("panel", KT.xf(new THREE.BoxGeometry(0.06, 0.6, 0.6), s * (xo - 0.03), F + 0.3, dk.zSeat + 0.18));
    }
    for (const k in R.p) for (const g of R.p[k]) C.put("int", k, g);
  }
  // a partition wall of the section at z, above the floor, with an opening
  function bulkhead(C, B, z, floorY, opening, face, key, off) {
    const sec = B.section(z, off == null ? -0.12 : off, 48).filter(function (p) { return p[1] >= floorY; });
    // close the outline along the floor
    const hw = B.halfWidthAt(z, floorY) - 0.12;
    const out = [[hw, floorY]].concat(sec.filter(function (p) { return p[0] > 0; }).sort(function (a, b) { return a[1] - b[1]; }),
      sec.filter(function (p) { return p[0] <= 0; }).sort(function (a, b) { return b[1] - a[1]; }), [[-hw, floorY]]);
    const holes = [];
    let outline = out;
    if (opening) {
      // cut the door down to the floor by notching the outline
      const w = opening.w / 2, h = floorY + opening.h, ox = opening.x || 0;
      outline = [[hw, floorY]].concat(out.slice(1, out.length - 1), [[-hw, floorY], [ox - w, floorY], [ox - w, h], [ox + w, h], [ox + w, floorY]]);
    }
    C.put("int", key || "liner", KT.flat(outline, holes, z, face > 0));
    C.put("int", key || "liner", KT.flat(outline, holes, z - face * 0.05, face < 0));
  }
  // A cabin monument (galley or lavatory) built from its parts, in the "int"
  // bucket. m = {d0, d1, side, w, h, galley, key}. Its outboard side follows
  // the hull, so a tall unit never pokes out through the skin. A galley has
  // its trolleys in their bays, a worktop in a recess with the water boilers,
  // and ovens and lockers above; a lavatory is a room with walls, its door
  // open, a toilet and a basin. Before, both were one solid box: the galley a
  // black block, the toilet a white block with a flat white door shape on it.
  function monument(C, B, m, FL, wallT, zd) {
    if (_tierMode === "ext") return;
    const z0 = zd(m.d0), z1 = zd(m.d1), zc = (z0 + z1) / 2, dz = z0 - z1, s = m.side > 0 ? 1 : -1;
    const wallX = function (y) { return B.halfWidthAt(zc, y) - wallT - 0.03; };
    // inboard edge, |x|; a unit never crosses the centre line (the two aft
    // galleys used to overlap there)
    const xin = Math.max(0.01, wallX(FL + 1.0) - m.w), mw = wallX(FL + 1.0) - xin;
    let top = FL + m.h;
    while (top > FL + 1.6 && wallX(top) < xin + 0.15) top -= 0.05;
    // the cross-section from the inboard edge out to the hull between two heights
    const section = function (xi, yA, yB) {
      const pts = [[xi, yA]];
      const n = Math.max(2, Math.ceil((yB - yA) / 0.2));
      for (let i = 0; i <= n; i++) { const y = yA + (yB - yA) * i / n; pts.push([Math.max(xi + 0.05, wallX(y)), y]); }
      pts.push([xi, yB]);
      return pts.map(function (p) { return [p[0] * s, p[1]]; });
    };
    const block = function (key, xi, yA, yB, zF, zA) {
      const sec = section(xi, yA, yB);
      const g = KT.sweep(sec, zF, zA).toNonIndexed(); g.computeVertexNormals();
      C.put("int", key, g);
      C.put("int", key, KT.flat(sec, null, zF, true));
      C.put("int", key, KT.flat(sec, null, zA, false));
    };
    // the front face: across it `u`, up it `y`, `dIn` metres in behind it
    // (negative = proud of it toward the aisle)
    const zFace = m.galley && mw > dz * 1.5;                 // a galley across the cabin faces forward
    const W = zFace ? mw : dz, Dp = zFace ? dz : mw;
    const xc = s * (xin + mw / 2);
    const box = function (key, du, dy, dd, u, y, dIn) {
      const g = zFace ? new THREE.BoxGeometry(du, dy, dd) : new THREE.BoxGeometry(dd, dy, du);
      if (zFace) g.translate(xc + u, y, z0 - dIn); else g.translate(s * (xin + dIn), y, zc + u);
      C.put("int", key, g);
    };
    if (m.galley) {
      const rd = Math.min(0.3, Dp * 0.55), yW = FL + 1.0, yU = FL + 1.36;
      block("cover", xin, FL, yW, z0, z1);
      if (zFace) block("liner", xin, yW, yU, z0 - rd, z1); else block("liner", xin + rd, yW, yU, z0, z1);
      block("cover", xin, yU, top, z0, z1);
      // trolleys in their bays, a stack of drawers in what is left over
      const nC = Math.max(1, Math.floor((W - 0.08) / 0.34)), u0 = -W / 2 + 0.05;
      for (let i = 0; i < nC; i++) {
        const u = u0 + 0.17 + i * 0.34;
        box("panel", 0.31, 0.95, 0.01, u, FL + 0.49, -0.004);
        box("shell", 0.29, 0.9, 0.04, u, FL + 0.47, -0.025);
        box("dark", 0.23, 0.025, 0.03, u, FL + 0.86, -0.06);
        box("dark", 0.05, 0.07, 0.015, u, FL + 0.72, -0.05);
        box("cover", 0.29, 0.02, 0.045, u, FL + 0.93, -0.028);
      }
      const uL = u0 + nC * 0.34, left = W / 2 - 0.03 - uL;
      if (left > 0.22) for (let r = 0; r < 4; r++) {
        box("shell", left - 0.03, 0.2, 0.02, uL + left / 2, FL + 0.14 + r * 0.23, -0.01);
        box("dark", 0.08, 0.02, 0.02, uL + left / 2, FL + 0.2 + r * 0.23, -0.025);
      }
      // the worktop and, at the back of the recess, the water boilers
      box("liner", W, 0.035, rd + 0.04, 0, yW + 0.018, rd / 2 - 0.04);
      for (let u = -W / 2 + 0.3; u < W / 2 - 0.15; u += 0.6) {
        box("dark", 0.2, 0.25, Math.min(0.18, rd - 0.04), u, yW + 0.16, rd - Math.min(0.09, rd / 2 - 0.02));
        box("shell", 0.04, 0.06, 0.04, u, yW + 0.07, rd - 0.2);
      }
      // ovens and lockers above the recess
      const hU = top - yU - 0.04;
      for (let i = 0, u = -W / 2 + 0.2; u < W / 2 - 0.15; u += 0.34, i++) {
        if (i % 2 === 0 && hU > 0.42) {
          box("panel", 0.3, 0.3, 0.02, u, yU + 0.2, -0.01);
          box("dark", 0.2, 0.02, 0.03, u, yU + 0.33, -0.03);
          for (let y = yU + 0.42; y + 0.14 < top - 0.02; y += 0.16) box("shell", 0.3, 0.14, 0.02, u, y + 0.07, -0.01);
        } else {
          for (let y = yU + 0.04; y + 0.14 < top - 0.02; y += 0.16) {
            box("shell", 0.3, 0.14, 0.02, u, y + 0.07, -0.01);
            box("dark", 0.04, 0.03, 0.02, u, y + 0.1, -0.025);
          }
        }
      }
    } else {
      // the lavatory: two side walls that follow the hull, a roof, a front
      // wall with a doorway, the door folded back inside
      const t = 0.04, sec = section(xin, FL, top);
      C.put("int", "cover", KT.flat(sec, null, z0, true));
      C.put("int", "cover", KT.flat(sec, null, z0 - t, false));
      C.put("int", "cover", KT.flat(sec, null, z1, false));
      C.put("int", "cover", KT.flat(sec, null, z1 + t, true));
      block("cover", xin, top - 0.04, top, z0, z1);
      const dw = Math.min(0.6, W - 0.16), dh = Math.min(1.86, top - FL - 0.08), side = (W - dw) / 2;
      for (const q of [1, -1]) box("cover", side, top - FL, t, q * (dw / 2 + side / 2), (FL + top) / 2, t / 2);
      box("cover", dw, top - FL - dh, t, 0, (FL + dh + top) / 2, t / 2);
      box("dark", dw + 0.04, 0.036, t + 0.01, 0, FL + dh + 0.012, t / 2);
      box("dark", 0.12, 0.05, 0.01, 0, Math.min(top - 0.04, FL + dh + 0.09), -0.006);
      box("cover", 0.03, dh - 0.02, Math.min(dw, Dp - 0.1), W / 2 - t - 0.02, FL + dh / 2, t + Math.min(dw, Dp - 0.1) / 2);
      box("dark", 0.04, 0.03, 0.08, W / 2 - t - 0.05, FL + 0.95, t + Math.min(dw, Dp - 0.1) - 0.08);
      box("cover", 0.34, 0.38, 0.4, 0, FL + 0.19, Dp - 0.27);
      box("shell", 0.38, 0.04, 0.43, 0, FL + 0.4, Dp - 0.27);
      box("shell", 0.3, 0.32, 0.1, 0, FL + 0.6, Dp - 0.1);
      const ub = -W / 2 + t + 0.13;
      box("shell", 0.25, 0.8, 0.3, ub, FL + 0.4, 0.24);
      box("dark", 0.16, 0.02, 0.18, ub, FL + 0.81, 0.24);
      box("glass", 0.01, 0.42, 0.28, -W / 2 + t + 0.006, FL + 1.3, 0.24);
      box("clight", 0.2, 0.01, 0.2, 0, top - 0.045, Dp / 2);
    }
  }
  // a floor strip following the section width
  function floorStrip(C, B, zF, zA, y, key, inset) {
    const zs = KT.axisSamples(zF, zA, 0.5), pos = [], idx = [];
    for (let i = 0; i < zs.length; i++) {
      const hw = Math.max(0.05, B.halfWidthAt(zs[i], y) - (inset || 0.12));
      pos.push(hw, y, zs[i], -hw, y, zs[i]);
    }
    for (let i = 0; i < zs.length - 1; i++) { const a = i * 2; idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx); g.computeVertexNormals();
    // normals must face up
    if (g.attributes.normal.getY(0) < 0) { const a = g.index.array; for (let i = 0; i < a.length; i += 3) { const t = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t; } g.computeVertexNormals(); }
    g.setAttribute("uv", new THREE.Float32BufferAttribute(new Array(pos.length / 3 * 2).fill(0), 2));
    C.put("int", key || "floor", g);
  }

  // ---------------------------------------------------------------------------
  //  JETLINERS (narrowbody and widebody share one builder)
  // ---------------------------------------------------------------------------
  function jetliner(P) { return _steps ? jetlinerSteps(P) : drain(jetlinerSteps(P)); }
  function* jetlinerSteps(P) {
    const C = new Ctx(P.id);
    const N = P.L / 2, k = P.k;               // nose z; nose/cockpit scale vs the A320
    const zd = function (d) { return N - d; };
    const CY = P.CY, FL = P.floorY;
    yield;
    // ---- fuselage stations: nose (scaled A320 shape), barrel, tail cone
    const S = [];
    // A straight scale-up of the narrowbody put the radome in the
    // widebody crew's approach view. Lower the brow ahead of the glass.
    for (const s of P.nose) {
      const lower = (k - 1) * (s[0] === 1.6 ? 0.62 : s[0] === 2.4 ? 0.39 : s[0] === 0.9 ? 0.35 : 0);
      S.push([zd(s[0] * k), CY + s[1] * k - lower, s[2] * k, s[3] * k, s[4] * k - lower, 2.0]);
    }
    S.push([zd(P.barrel[0]), CY, P.R, P.Rt, P.Rb, 2.05]);
    S.push([zd(P.barrel[1]), CY, P.R, P.Rt, P.Rb, 2.05]);
    for (const s of P.tail) S.push([zd(P.barrel[1] + s[0] * P.tk), CY + s[1] * P.tk, s[2] * P.R, s[3] * P.Rt, s[4] * P.Rb, 2.0]);
    const B = KT.body(S);
    C.meta.body = B;
    const opts = { zStep: P.zStep || 0.3, tStep: TAU / 72, wall: P.wall || 0.12 };
    yield;
    // ---- the skin, zone by zone
    const cw0 = zd(1.96 * k), cw1 = zd(4.7 * k);            // cockpit-window zone
    const bandA = cw1, bandB = zd(P.bandEnd);
    const tailZ = zd(P.L);
    const regions = [];
    yield;
    // the belly colour follows ONE line (just under the door sill) from the
    yield;
    // nose cap to the tail cone, so the livery never steps between zones
    const tSplit = B.thAtY(zd(P.doors.L1.d), FL) - 0.07;
    const ring = function (z0, z1) {
      regions.push({ z0: z0, z1: z1, t0: tSplit, t1: Math.PI - tSplit });
      regions.push({ z0: z0, z1: z1, t0: Math.PI - tSplit, t1: TAU + tSplit, key: "belly" });
    };
    yield;
    // nose cap
    ring(N, cw0);
    yield;
    // flight-deck windows (port polygons; starboard mirrored)
    // The deck height does not scale with fuselage diameter. On the larger
    // nose, drop the sill forward to keep the runway in both pilots' sight.
    const W1 = KT.quadHole([[zd(1.99 * k), 1.52], [zd(3.28 * k), 1.52], [zd(3.24 * k), 0.97], [zd(2.06 * k), 0.965]], 0.16);
    const W2 = KT.quadHole([[zd(2.86 * k), 0.56], [zd(3.25 * k), 0.93], [zd(3.98 * k), 0.66], [zd(3.98 * k), 0.37]], 0.16);
    const W3 = KT.quadHole([[zd(4.1 * k), 0.39], [zd(4.1 * k), 0.63], [zd(4.55 * k), 0.58], [zd(4.55 * k), 0.41]], 0.2);
    const tA0 = 0.2, tAB = 0.95;
    const zc1 = zd(4.05 * k), zc2 = zd(3.4 * k);
    regions.push({ z0: cw0, z1: zc1, t0: tA0, t1: tAB, hole: W2 }, { z0: zc1, z1: cw1, t0: tA0, t1: tAB, hole: W3 });
    regions.push({ z0: cw0, z1: zc2, t0: tAB, t1: HP, hole: W1 }, { z0: zc2, z1: cw1, t0: tAB, t1: HP });
    regions.push({ z0: cw0, z1: zc2, t0: HP, t1: Math.PI - tAB, hole: mirT(W1) }, { z0: zc2, z1: cw1, t0: HP, t1: Math.PI - tAB });
    regions.push({ z0: cw0, z1: zc1, t0: Math.PI - tAB, t1: Math.PI - tA0, hole: mirT(W2) }, { z0: zc1, z1: cw1, t0: Math.PI - tAB, t1: Math.PI - tA0, hole: mirT(W3) });
    regions.push({ z0: cw0, z1: cw1, t0: Math.PI - tA0, t1: Math.PI - tSplit });
    regions.push({ z0: cw0, z1: cw1, t0: Math.PI - tSplit, t1: TAU + tSplit, key: "belly" });
    regions.push({ z0: cw0, z1: cw1, t0: TAU + tSplit, t1: TAU + tA0 });
    yield;
    // cabin band: port and starboard window rows, the L1 door on port
    const L1 = P.doors.L1;
    const zL1 = zd(L1.d);
    const tSill = B.thAtY(zL1, FL), tTop = B.thAtY(zL1, FL + L1.h);
    const t0 = tSplit, t1 = Math.max(tTop + 0.08, B.thAtY(zd(P.win.d0), FL + P.win.y + P.win.h));
    const winT = B.thAtY(zd((P.win.d0 + P.win.d1) / 2), FL + P.win.y);
    const winDT = (B.thAtY(zd((P.win.d0 + P.win.d1) / 2), FL + P.win.y + P.win.h / 2) - B.thAtY(zd((P.win.d0 + P.win.d1) / 2), FL + P.win.y - P.win.h / 2)) / 2;
    const featsP = [], featsS = [];
    const doorT = (tSill + tTop) / 2, doorDT = (tTop - tSill) / 2;
    const doorHole = KT.roundRect(zL1, doorT, L1.w / 2, doorDT, 6, 40);
    featsP.push({ zc: zL1, half: L1.w / 2 + 0.16, hole: doorHole, pane: false });
    const skipAt = function (d) {
      for (const dd in P.doors) { const q = P.doors[dd]; if (Math.abs(d - q.d) < q.w / 2 + 0.26) return true; }
      return false;
    };
    for (let d = P.win.d0; d <= P.win.d1 + 1e-6; d += P.win.pitch) {
      if (skipAt(d)) continue;
      const z = zd(d);
      const hole = KT.roundRect(z, winT, P.win.w / 2, winDT, 3.2, 24);
      featsP.push({ zc: z, half: P.win.pitch / 2, hole: hole });
      featsS.push({ zc: z, half: P.win.pitch / 2, hole: mirT(hole) });
    }
    for (const r of bandCells(bandA, bandB, t0, t1, featsP)) regions.push(r);
    for (const r of bandCells(bandA, bandB, Math.PI - t1, Math.PI - t0, featsS)) regions.push(r);
    regions.push({ z0: bandA, z1: bandB, t0: t1, t1: Math.PI - t1 });
    regions.push({ z0: bandA, z1: bandB, t0: Math.PI - t0, t1: TAU + t0, key: "belly" });
    yield;
    // tail cone
    ring(bandB, tailZ);
    const zone = [zd(1.9 * k), zd(P.aftBulk)];
    yield* skinSteps(C, B, regions, Object.assign({ zone: zone }, opts));
    yield;
    // ---- the L1 door (a plug door on a parallelogram arm), its seams
    {
      const Pd = parts();
      const hole = doorHole;
      const dwin = KT.roundRect(zL1, doorT + doorDT * 0.42, 0.11, winDT * 0.9, 3, 20);
      doorLeaf(Pd, B, hole, dwin, opts.wall - 0.02);
      Pd.put("dark", KT.seam(B, hole, 0.004, 0.012));
      // hinge at the door's FORWARD frame edge, 0.25 m outboard of the skin
      const pz = zL1 + L1.w / 2 + 0.06;
      const sk = B.at(zL1, doorT, 0);
      const px = sk[0] + 0.25, py = sk[1];
      const lp = {};
      for (const kk in Pd.p) lp[kk] = Pd.p[kk].map(function (g) { return g.translate(-sk[0], -py, -zL1); });
      const leaf = moverGroup("af:doorLeaf:L1", lp);
      leaf.position.set(-0.25, 0, -L1.w / 2 - 0.06);
      const arm = new THREE.Group(); arm.name = "af:door:L1";
      arm.position.set(px, py, pz);
      arm.add(leaf);
      // the arm itself
      const armGeo = KT.tube([[0, 0.25, 0], [-0.22, 0.25, -L1.w / 2 - 0.06]], 0.035, 4, 6);
      const am = new THREE.Mesh(armGeo, mats().paint); am.userData.mk = "metal"; am.name = "afm:doorArm:L1";
      arm.add(am);
      C.movers.push(arm);
      C.meta.doors.L1 = { kind: "plug", hinge: [px, py, pz], z: zL1, sillY: FL, w: L1.w, h: L1.h, side: 1, skinX: sk[0] };
    }
    yield;
    // other doors (seams only): service doors, aft doors, cargo doors, exits
    for (const id in P.doors) {
      if (id === "L1") continue;
      const q = P.doors[id], z = zd(q.d);
      const ts = B.thAtY(z, FL), tt = B.thAtY(z, FL + q.h);
      let h = KT.roundRect(z, (ts + tt) / 2, q.w / 2, (tt - ts) / 2, 6, 36);
      if (q.side < 0) h = mirT(h);
      C.put("all", "dark", KT.seam(B, h, 0.004, 0.011));
      // the door's own window
      const dw = KT.roundRect(z, (ts + tt) / 2 + (tt - ts) * 0.21, 0.1, winDT * 0.85, 3, 16);
      C.put("all", "glass", KT.pane(B, q.side < 0 ? mirT(dw) : dw, 0.006, 2));
    }
    for (const q of (P.cargo || [])) {
      const z = zd(q.d);
      const tc = B.thAtY(z, CY - P.Rb * 0.62);
      C.put("all", "dark", KT.seam(B, mirT(KT.roundRect(z, tc, q.w / 2, q.h / 2 / P.Rb, 8, 32)), 0.004, 0.01));
    }
    for (const d of (P.exits || [])) for (const sd of [1, -1]) {
      const z = zd(d);
      let h = KT.roundRect(z, winT, 0.27, winDT * 2.7, 6, 28);
      if (sd < 0) h = mirT(h);
      C.put("all", "dark", KT.seam(B, h, 0.004, 0.009));
    }
    yield;
    // ---- livery: cheatline under the windows, accent on the tail, belly
    for (const sd of [1, -1]) {
      const ta = t0 + 0.03, tb = winT - winDT - 0.05;
      const a0 = sd > 0 ? ta : Math.PI - tb, a1 = sd > 0 ? tb : Math.PI - ta;
      waistStripe(C, B, zd(5.2 * k), zd(P.bandEnd - 1.5), a0, a1, zL1, sd > 0 ? L1.w : 0);
    }
    yield;
    // ---- wings
    const Wg = P.wing;
    const wst = Wg.st.map(function (s) { return { le: [s[0], Wg.y + s[0] * Wg.dih, zd(s[1])], c: s[2], t: s[3], cam: 0.35 }; });
    const tip = wst[wst.length - 1];
    const tipExtra = (Wg.tip || []).map(function (s) { return { le: [s[0], tip.le[1] + s[1], zd(s[2])], c: s[3], t: s[4] || 0.1, cut: 1 }; });
    lifting(C, { st: wst, tipExtra: tipExtra, mirror: true, key: "paint", surfaces: Wg.surfaces, M: 24 });
    yield;
    // wing-root fairing (belly fairing) — the long blister that houses the box
    {
      const f = KT.body([
        [zd(Wg.st[0][1] - 2.2 * k), CY - P.Rb * 0.72, 0.02, 0.02, 0.02, 2],
        [zd(Wg.st[0][1] - 0.8 * k), CY - P.Rb * 0.7, P.R * 0.9, 0.5, 0.35, 2.2],
        [zd(Wg.st[0][1] + Wg.st[0][2] * 0.35), CY - P.Rb * 0.72, P.R * 1.02, 0.6, 0.45, 2.6],
        [zd(Wg.st[0][1] + Wg.st[0][2] * 0.95), CY - P.Rb * 0.7, P.R * 0.98, 0.6, 0.42, 2.6],
        [zd(Wg.st[0][1] + Wg.st[0][2] * 1.5), CY - P.Rb * 0.66, P.R * 0.5, 0.3, 0.2, 2.2],
        [zd(Wg.st[0][1] + Wg.st[0][2] * 1.8), CY - P.Rb * 0.6, 0.02, 0.02, 0.02, 2],
      ]);
      C.put("all", "belly", KT.patch(f, f.z0, f.z1, Math.PI + 0.35, TAU - 0.35, 0, 26, 14));
    }
    yield;
    // flap-track fairings (canoes) under the trailing edge
    for (const fx of (Wg.canoes || [])) for (const sd of [1, -1]) {
      const s = stationAt(wst, 0, fx);
      const zte = s.le[2] - s.c * 0.62, len = s.c * 0.75 + 1.0 * k;
      const g = KT.lathe([[0.001, 0.25 * len], [0.12 * k, 0.1 * len], [0.2 * k, -0.2 * len], [0.14 * k, -0.6 * len], [0.001, -0.75 * len]], 12);
      g.scale(1, 1.6, 1); g.translate(sd * fx, s.le[1] - s.c * s.t * 0.4, zte + 0.2 * len);
      C.put("near", "paint", g);
    }
    yield;
    // ---- engines
    for (let i = 0; i < P.engines.length; i++) {
      const e = P.engines[i];
      for (const sd of [1, -1]) {
        yield;
        const s = stationAt(wst, 0, e.x);
        turbofan(C, { x: sd * e.x, y: e.y, z: zd(e.lipD), r: e.r, len: e.len, key: "paint",
          pylon: { y: s.le[1] - s.c * s.t * 0.3, z: s.le[2] - 0.2, c: s.c * 0.8 } }, i * 2 + (sd > 0 ? 0 : 1));
        // accent inlet cowl band (the livery on the nacelle)
        C.put("all", "accent", KT.lathe([[e.r * 1.075, -0.55 * e.r], [e.r * 1.08, -0.62 * e.r], [e.r * 1.082, -0.95 * e.r], [e.r * 1.076, -1.02 * e.r]], 32).translate(sd * e.x, e.y, zd(e.lipD)));
      }
    }
    yield;
    // ---- tail: fin with rudder, tailplane with elevators
    const Fn = P.fin;
    const finRootY = B.at(zd(Fn.rootD + Fn.rootC * 0.4), HP, 0)[1] - 0.25;
    lifting(C, {
      axis: 1, up: [1, 0, 0], key: "accent", M: 22,
      st: [
        { le: [0, finRootY - 0.4, zd(Fn.rootD - 0.4)], c: Fn.rootC + 0.4, t: 0.11 },
        { le: [0, finRootY, zd(Fn.rootD)], c: Fn.rootC, t: 0.11 },
        { le: [0, P.H - 0.02, zd(Fn.rootD) - Fn.sweep * (P.H - finRootY)], c: Fn.tipC, t: 0.1 },
      ],
      surfaces: [{ s0: finRootY + 0.15, s1: P.H - 0.35, cf: 0.3, id: "rud", kind: "rudder", max: 0.45, key: "accent" }],
    });
    yield;
    // dorsal fillet in front of the fin
    C.put("all", "paint", KT.wing([
      { le: [0, finRootY - 0.2, zd(Fn.rootD - 3.2 * P.tk)], c: 3.4 * P.tk, t: 0.06 },
      { le: [0, finRootY + 0.55 * P.tk, zd(Fn.rootD - 0.1)], c: 0.6, t: 0.1 },
    ], { M: 12, up: [1, 0, 0] }));
    const Ht = P.ht;
    const htRoot = { le: [0, Ht.y, zd(Ht.rootD)], c: Ht.rootC, t: 0.1 };
    const htTip = { le: [Ht.span / 2, Ht.y + (Ht.span / 2) * Ht.dih, zd(Ht.rootD) - Ht.sweep * Ht.span / 2], c: Ht.tipC, t: 0.09 };
    lifting(C, { st: [htRoot, htTip], mirror: true, key: "paint", M: 20,
      surfaces: [{ s0: P.R * 0.55, s1: Ht.span / 2 - 0.25, cf: 0.3, id: "elev", kind: "elevator", max: 0.4 }] });
    // APU exhaust in the tail cone
    C.put("all", "dark", KT.lathe([[0.001, 0.02], [0.18 * P.tk, 0], [0.2 * P.tk, -0.25]], 14).translate(0, CY + P.tail[P.tail.length - 1][1] * P.tk, tailZ + 0.12));
    yield;
    // ---- landing gear (down pose authored; pivots at the top)
    const G = P.gear;
    const noseTop = B.at(zd(G.noseD), -HP, 0)[1] + 0.35;
    yield* gearLegSteps(C, { id: "N", x: 0, z: zd(G.noseD), top: noseTop, r: G.noseR, w: G.noseR * 0.62, n: 2, track: G.noseR * 0.95,
      axis: "x", up: -1.62, strutR: 0.1 * P.k });
    for (const sd of [1, -1]) {
      yield;
      const s = stationAt(wst, 0, G.mainX);
      yield* gearLegSteps(C, { id: sd > 0 ? "MP" : "MS", x: sd * G.mainX, z: zd(G.mainD), top: s.le[1] - s.c * s.t * 0.2,
        r: G.mainR, w: G.mainR * 0.6, n: G.bogie ? 4 : 2, track: G.mainR * 1.28, bogie: G.bogie || 0,
        axis: "z", up: sd * 1.55, strutR: 0.16 * P.k,
        brace: [-sd * 0.7, s.le[1] - 0.8, 0.9], legDoor: { x: sd * 0.3, w: G.mainR * 1.9, h: (s.le[1] - G.mainR) * 0.55, z: 0.3 } });
    }
    yield;
    // nose-gear doors: two long doors either side of the well
    for (const sd of [1, -1]) {
      const y = B.at(zd(G.noseD), -HP, 0)[1] + 0.02;
      gearDoor(C, "N" + (sd > 0 ? "P" : "S"), [sd * 0.34, y, zd(G.noseD - 0.9)], [sd * 0.34, y, zd(G.noseD + 1.3)], 0.32, sd * 1.35, "belly", sd < 0);
    }
    yield;
    // ---- lights
    const wt = tip.le, sharkTop = tipExtra.length ? tipExtra[tipExtra.length - 1].le : wt;
    lights(C, {
      navR: [[wt[0] + 0.05, wt[1] + 0.02, wt[2] - 0.15]],
      navG: [[-wt[0] - 0.05, wt[1] + 0.02, wt[2] - 0.15]],
      navW: [[0, CY + P.tail[P.tail.length - 1][1] * P.tk, tailZ - 0.05], [wt[0], wt[1] + 0.05, wt[2] - tip.c + 0.1], [-wt[0], wt[1] + 0.05, wt[2] - tip.c + 0.1]],
      strobe: [[wt[0] + 0.05, wt[1], wt[2] - 0.35], [-wt[0] - 0.05, wt[1], wt[2] - 0.35], [0, CY + P.tail[P.tail.length - 1][1] * P.tk + 0.1, tailZ - 0.1]],
      beacon: [[0, CY + P.Rt + 0.06, zd(P.L * 0.5)], [0, CY - P.Rb - 0.06, zd(P.L * 0.38)]],
      land: [[P.R * 0.6, CY - P.Rb * 0.8, zd(Wg.st[0][1] + 0.4)], [-P.R * 0.6, CY - P.Rb * 0.8, zd(Wg.st[0][1] + 0.4)], [0, noseTop - 0.6, zd(G.noseD) + 0.25]],
    });
    void sharkTop;
    yield;
    // ---- interior
    cockpitFirewall(C, B, zd(1.9 * k));
    yield* jetlinerCabinSteps(C, B, P, zd);
    const out = yield* C.finishSteps();
    out.meta.dims = { family: P.family, length: P.L, span: P.span, height: P.H, fuselage: P.R * 2 };
    return out;
  }

  // Closed end caps, individual bin seams, recessed pulls and a reading
  // strip. Size to the narrowest part of the hull, including its taper aft.
  function overheadBins(C, B, front, aft, x0, bottom, top, wall) {
    if (_tierMode === "ext") return;
    const edge = function (y) {
      return Math.min(B.halfWidthAt(front, y), B.halfWidthAt(aft, y), B.halfWidthAt((front + aft) / 2, y)) - wall - 0.035;
    };
    const length = front - aft, count = Math.ceil(length / 1.38), pitch = length / count;
    const faceTop = top - 0.045, faceBottom = bottom + 0.03;
    for (const sd of [1, -1]) {
      const profile = [[x0, faceTop], [x0 + 0.025, bottom + 0.23], [x0 + 0.072, faceBottom],
        [x0 + 0.115, bottom], [edge(bottom), bottom], [edge(bottom + 0.18), bottom + 0.18],
        [Math.max(x0 + 0.04, edge(faceTop)), faceTop]].map(p => [sd * p[0], p[1]]);
      if (sd < 0) profile.reverse();
      C.put("int", "cover", KT.sweep(profile, front, aft));
      C.put("int", "shell", KT.flat(profile, null, front, true));
      C.put("int", "shell", KT.flat(profile, null, aft, false));
      const center = (front + aft) / 2;
      C.put("int", "clight", KT.xf(new THREE.BoxGeometry(0.052, 0.017, length), sd * (x0 + 0.205), bottom - 0.005, center));
      C.put("int", "clight", KT.xf(new THREE.BoxGeometry(0.036, 0.032, length), sd * (x0 + 0.008), faceTop + 0.012, center));
      for (let i = 0; i < count; i++) {
        const z = front - i * pitch;
        if (i) C.put("int", "shell", KT.xf(new THREE.PlaneGeometry(0.018, faceTop - bottom - 0.07), sd * (x0 - 0.002), (faceTop + bottom + 0.07) / 2, z, 0, -sd * HP));
        C.put("int", "floor", KT.xf(new THREE.BoxGeometry(0.026, 0.033, 0.19), sd * (x0 + 0.046), bottom + 0.134, z - pitch / 2));
      }
    }
  }
  function* jetlinerCabinSteps(C, B, P, zd) {
    const k = P.k, FL = P.floorY;
    const zCockFront = zd(1.95 * k), zCockWall = zd(P.cockpitWall), zAft = zd(P.aftBulk);
    yield;
    // floor through the whole pressurised length (cockpit included)
    floorStrip(C, B, zCockFront, zAft, FL, "floor", P.wall + 0.02);
    yield;
    // aisle carpet strips
    for (const ax of P.aisles) {
      const g = new THREE.PlaneGeometry(0.46, zd(P.seats.d0 - 0.3) - zd(P.seats.d1 + 0.5));
      g.rotateX(-HP); g.translate(ax, FL + 0.006, (zd(P.seats.d0 - 0.3) + zd(P.seats.d1 + 0.5)) / 2);
      C.put("int", "fabric", g);
    }
    yield;
    // bulkheads: cockpit rear wall (with doorway), the forward nose wall under
    yield;
    // the panel, and the aft pressure bulkhead
    bulkhead(C, B, zCockWall, FL, { w: 0.86, h: 1.98 }, -1, "shell");
    bulkhead(C, B, zAft, FL, null, 1, "liner");
    yield;
    // ceiling panel over the aisle(s) and the overhead bins
    const ceilY = FL + P.ceil;
    const zS0 = zd(P.cockpitWall + 0.3), zS1 = zd(P.aftBulk - 0.3);
    const binZ0 = zd(P.seats.d0 - 0.6), binZ1 = zd(P.seats.d1 + 0.4);
    overheadBins(C, B, binZ0, binZ1, P.binInner, FL + 1.62, ceilY, P.wall);
    C.put("int", "liner", KT.xf(new THREE.PlaneGeometry(P.binInner * 2 + 0.04, zS0 - zS1).rotateX(HP), 0, ceilY, (zS0 + zS1) / 2));
    yield;
    // monuments: galleys and lavatories built from their parts
    for (const m of P.monuments) monument(C, B, m, FL, P.wall, zd);
    yield;
    // the seats
    const seatRecs = [];
    // Keep clear cross-passages at doors and lavatories. At the tapered
    // rear the outer triples become pairs without moving either aisle.
    const blocks = {}, sections = [], doors = Object.values(P.doors);
    let row = 0;
    for (let d = P.seats.d0; d <= P.seats.d1 + 1e-6; d += P.seats.pitch) {
      if (P.exits.some(e => Math.abs(d - e) < 0.55) ||
          doors.some(q => Math.abs(d - q.d) < q.w / 2 + 0.42) ||
          P.monuments.some(m => d >= m.d0 - 0.42 && d <= m.d1 + 0.42)) continue;
      const z = zd(d); if (row % 3 === 0) yield;
      const last = sections[sections.length - 1];
      if (last && last.a - z < 0.65) last.a = z - 0.48;
      else sections.push({ a: z - 0.48, b: z + 0.4 });
      const sw = P.seats.width, edge = B.halfWidthAt(z - 0.3, FL + 0.55) - P.wall;
      for (const b of P.seats.blocks) {
        const reduce = Math.abs(b.x) + b.n * sw / 2 + 0.01 > edge;
        const n = b.n - (reduce ? 1 : 0), x = b.x - (reduce ? Math.sign(b.x) * sw / 2 : 0);
        if (!blocks[n]) blocks[n] = seatBlock(n, sw);
        place(C, "int", blocks[n], x, FL, z, 0);
        for (let i = 0; i < n; i++) {
          const sx = x - n * sw / 2 + sw * (i + 0.5);
          seatRecs.push({ x: sx, y: FL + 0.43, z: z + 0.04, row: row, col: i,
            window: b.x !== 0 && (x > 0 ? i === n - 1 : i === 0), block: x });
        }
      }
      row++;
    }
    for (const n in blocks) disposeBlock(blocks[n]);
    yield;
    // the flight deck
    const dk = { B: B, floorY: FL, zPanel: zd(2.64 * k), zSeat: zd(3.42 * k), halfW: B.halfWidthAt(zd(3.0 * k), FL + 0.9) - 0.12,
      eyeY: FL + 0.52 + 0.8, seatX: 0.52, cushion: 0.52, overheadY: FL + 2.02, overheadW: 0.86,
      controls: P.id === "narrowbody" ? "sidestick" : "yoke" };
    flightDeck(C, dk);
    yield;
    // the cockpit door (hinged, opens into the flight deck)
    {
      const Pd = parts();
      Pd.put("shell", KT.xf(KT.rbox(0.82, 1.95, 0.05, 0.015, 1), 0.41, 0.975, 0));
      Pd.put("dark", KT.xf(new THREE.BoxGeometry(0.04, 0.12, 0.05), 0.72, 1.0, 0.04));
      const g = moverGroup("af:cdoor", Pd.p);
      g.position.set(-0.43, FL, zCockWall + 0.03);
      C.movers.push(g);
    }
    yield;
    // publish the cabin geometry (Z-nose frame; build() converts)
    C.meta.cabin = {
      floorY: FL, seats: seatRecs, abreast: P.seats.blocks.reduce(function (a, b) { return a + b.n; }, 0), rows: row,
      aisles: P.aisles, sections: sections,
      cockpitWallZ: zCockWall, cockpitFrontZ: zd(2.6 * k), aftZ: zAft + 0.3, halfW: P.R - P.wall - 0.25,
      deckHalfW: dk.halfW - 0.1, pilots: [{ x: dk.seatX, z: dk.zSeat, id: "seat-captain", job: "pilot" }, { x: -dk.seatX, z: dk.zSeat, id: "seat-firstofficer", job: "co-pilot" }],
      crew: { x: 0, z: zd(P.doors.L1.d + 1.2) }, deckStand: { x: 0, z: dk.zSeat + 0.1 },
      cushion: 0.43, pilotCushion: 0.52,
      bodyY: [P.CY - P.Rb, P.CY + P.Rt],
    };
  }

  // A320-class nose shape (metres, k = 1): [d, cyOff, halfW, hTop, hBot]
  const NOSE_A = [
    [0.00, -0.40, 0.03, 0.03, 0.03],
    [0.30, -0.40, 0.46, 0.38, 0.38],
    [0.90, -0.46, 0.95, 0.72, 0.74],
    [1.60, -0.54, 1.33, 0.90, 1.00],
    [2.40, -0.60, 1.62, 1.06, 1.20],
    [3.30, -0.36, 1.84, 1.60, 1.58],
    [4.30, -0.10, 1.94, 1.92, 1.92],
    [5.40, 0.00, 1.975, 2.07, 2.02],
  ];

  const TYPES = {};
  TYPES.narrowbody = function () {
    return jetliner({
      id: "narrowbody", family: "narrowbody twinjet (A320 class)", L: 37.57, span: 35.80, H: 11.76,
      R: 1.975, Rt: 2.07, Rb: 2.02, CY: 4.0, floorY: 3.40, k: 1, wall: 0.12,
      nose: NOSE_A, barrel: [6.4, 24.5],
      // tail cone, d beyond the barrel end (scaled by tk), cyOff, and radii as fractions
      tail: [[1.5, 0.05, 0.995, 1.0, 0.98], [4.0, 0.22, 0.92, 0.95, 0.85], [6.5, 0.48, 0.77, 0.83, 0.65],
        [9.0, 0.78, 0.54, 0.63, 0.42], [11.1, 1.02, 0.29, 0.36, 0.22], [12.7, 1.18, 0.1, 0.13, 0.08], [13.07, 1.22, 0.01, 0.01, 0.01]],
      tk: 1, bandEnd: 30.9, aftBulk: 31.3, cockpitWall: 4.62, ceil: 2.18, binInner: 0.93,
      win: { d0: 7.25, d1: 29.3, pitch: 0.533, w: 0.24, h: 0.34, y: 1.0 },
      doors: { L1: { d: 5.85, w: 0.81, h: 1.85 }, R1: { d: 5.85, w: 0.81, h: 1.85, side: -1 },
        L2: { d: 30.35, w: 0.81, h: 1.85 }, R2: { d: 30.35, w: 0.81, h: 1.85, side: -1 } },
      exits: [16.35, 17.15], cargo: [{ d: 8.4, w: 1.8, h: 1.25 }, { d: 25.2, w: 1.8, h: 1.25 }],
      seats: { d0: 7.7, d1: 27.9, pitch: 0.79, width: 0.46, blocks: [{ x: 1.05, n: 3 }, { x: -1.05, n: 3 }] },
      aisles: [0],
      monuments: [
        { d0: 4.7, d1: 5.35, side: 1, w: 0.95, h: 2.05 },
        { d0: 4.7, d1: 6.95, side: -1, w: 0.95, h: 2.05, galley: true },
        { d0: 28.3, d1: 29.3, side: 1, w: 0.92, h: 2.05 },
        { d0: 28.3, d1: 29.3, side: -1, w: 0.92, h: 2.05 },
        // aft galleys: 0.45 m deep, room for half-size trolleys behind the L2/R2 doors
        { d0: 30.8, d1: 31.25, side: 1, w: 1.5, h: 2.0, galley: true },
        { d0: 30.8, d1: 31.25, side: -1, w: 1.5, h: 2.0, galley: true },
      ],
      wing: {
        y: 2.62, dih: Math.tan(5.1 * Math.PI / 180),
        // [x, d of leading edge, chord, t/c]
        st: [[0, 12.35, 7.2, 0.155], [2.0, 13.39, 6.16, 0.15], [6.3, 15.63, 3.92, 0.13], [17.3, 21.35, 1.5, 0.105]],
        tip: [[17.46, 0.14, 21.47, 1.34, 0.1], [17.62, 0.58, 21.7, 1.02, 0.1], [17.72, 1.3, 22.06, 0.78, 0.1], [17.8, 2.43, 22.58, 0.52, 0.1]],
        surfaces: [
          { s0: 2.1, s1: 6.3, cf: 0.28, id: "fi", kind: "flap", max: 0.62, fowler: 0.55 },
          { s0: 6.3, s1: 12.9, cf: 0.28, id: "fo", kind: "flap", max: 0.55, fowler: 0.5 },
          { s0: 12.9, s1: 16.4, cf: 0.25, id: "ail", kind: "aileron", max: 0.35 },
        ],
        canoes: [4.3, 8.3, 11.4],
      },
      engines: [{ x: 5.75, y: 1.62, lipD: 10.3, r: 0.98, len: 4.3 }],
      fin: { rootD: 29.4, rootC: 5.9, tipC: 2.1, sweep: 0.66 },
      ht: { rootD: 32.2, span: 12.45, rootC: 3.6, tipC: 1.45, sweep: 0.62, dih: 0.105, y: 4.62 },
      gear: { noseD: 5.07, noseR: 0.38, mainD: 17.75, mainX: 3.8, mainR: 0.57 },
    });
  };
  TYPES.widebody = function () {
    const k = 1.46;
    return jetliner({
      id: "widebody", family: "widebody twinjet (787-9 class)", L: 62.81, span: 60.12, H: 17.02,
      R: 2.885, Rt: 3.0, Rb: 2.97, CY: 5.45, floorY: 4.72, k: k, wall: 0.15,
      nose: NOSE_A, barrel: [6.4 * k, 45.2],
      tail: [[2.0, 0.05, 0.995, 1.0, 0.98], [5.2, 0.24, 0.92, 0.95, 0.84], [8.5, 0.52, 0.77, 0.83, 0.64],
        [11.8, 0.84, 0.54, 0.62, 0.41], [14.6, 1.1, 0.29, 0.35, 0.21], [16.9, 1.28, 0.1, 0.12, 0.08], [17.61, 1.32, 0.01, 0.01, 0.01]],
      tk: 1, bandEnd: 53.5, aftBulk: 54.0, cockpitWall: 4.62 * k, ceil: 2.45, binInner: 1.39,
      win: { d0: 10.5, d1: 51.2, pitch: 0.62, w: 0.28, h: 0.47, y: 1.02 },
      doors: { L1: { d: 9.4, w: 1.07, h: 1.93 }, R1: { d: 9.4, w: 1.07, h: 1.93, side: -1 },
        L2: { d: 20.2, w: 1.07, h: 1.93 }, R2: { d: 20.2, w: 1.07, h: 1.93, side: -1 },
        L3: { d: 38.1, w: 1.07, h: 1.93 }, R3: { d: 38.1, w: 1.07, h: 1.93, side: -1 },
        L4: { d: 52.8, w: 1.07, h: 1.93 }, R4: { d: 52.8, w: 1.07, h: 1.93, side: -1 } },
      exits: [], cargo: [{ d: 13.6, w: 2.7, h: 1.7 }, { d: 43.0, w: 2.7, h: 1.7 }],
      seats: { d0: 11.0, d1: 50.6, pitch: 0.81, width: 0.46,
        blocks: [{ x: 1.95, n: 3 }, { x: 0, n: 3 }, { x: -1.95, n: 3 }] },
      aisles: [0.97, -0.97],
      monuments: [
        { d0: 7.3, d1: 8.6, side: 1, w: 1.0, h: 2.1 },
        { d0: 7.3, d1: 8.9, side: -1, w: 1.3, h: 2.1, galley: true },
        { d0: 21.0, d1: 22.2, side: 1, w: 1.0, h: 2.1 },
        { d0: 21.0, d1: 22.2, side: -1, w: 1.0, h: 2.1 },
        { d0: 36.35, d1: 37.36, side: 1, w: 1.0, h: 2.1 },
        { d0: 36.35, d1: 37.36, side: -1, w: 1.0, h: 2.1 },
        { d0: 51.2, d1: 52.1, side: 1, w: 1.0, h: 2.1, galley: true },
        { d0: 51.2, d1: 52.1, side: -1, w: 1.0, h: 2.1, galley: true },
      ],
      wing: {
        y: 3.35, dih: Math.tan(6 * Math.PI / 180),
        st: [[0, 20.2, 13.4, 0.15], [2.9, 22.02, 11.2, 0.145], [10.2, 26.6, 6.9, 0.12], [27.4, 37.4, 2.3, 0.1]],
        // raked tip: swept back, no winglet
        tip: [[28.6, 0.12, 38.6, 1.6, 0.095], [29.6, 0.22, 40.0, 0.9, 0.09], [30.06, 0.26, 41.1, 0.45, 0.09]],
        surfaces: [
          { s0: 3.0, s1: 10.2, cf: 0.27, id: "fi", kind: "flap", max: 0.6, fowler: 0.9 },
          { s0: 10.2, s1: 21.5, cf: 0.25, id: "fo", kind: "flap", max: 0.55, fowler: 0.8 },
          { s0: 21.5, s1: 26.4, cf: 0.23, id: "ail", kind: "aileron", max: 0.35 },
        ],
        canoes: [6.8, 12.8, 17.2, 21.0],
      },
      engines: [{ x: 9.9, y: 2.95, lipD: 17.4, r: 1.52, len: 7.3 }],
      fin: { rootD: 49.8, rootC: 8.6, tipC: 3.0, sweep: 0.72 },
      ht: { rootD: 54.9, span: 19.8, rootC: 5.6, tipC: 1.9, sweep: 0.66, dih: 0.12, y: 6.3 },
      gear: { noseD: 7.5, noseR: 0.55, mainD: 30.3, mainX: 4.9, mainR: 0.64, bogie: 1.5 },
      zStep: 0.4,
    });
  };

  // ---------------------------------------------------------------------------
  //  BUSINESS JET — rear-mounted engines, T-tail, integrated airstair door
  // ---------------------------------------------------------------------------
  TYPES.bizjet = function () { return _steps ? bizjetSteps() : drain(bizjetSteps()); };
  function* bizjetSteps() {
    const C = new Ctx("bizjet");
    const L = 20.92, N = L / 2, zd = function (d) { return N - d; };
    const R = 1.09, CY = 1.86, FL = 1.30, k = 0.56;
    const S = [];
    // The people and their seats do not shrink with the airliner's nose.
    // Raise the eyebrow above the windscreen to clear heads and headsets.
    for (const s of NOSE_A) {
      const crown = s[0] === 3.3 ? 0.385 : s[0] === 4.3 ? 0.142 : s[0] === 2.4 ? 0.114 : 0;
      S.push([zd(s[0] * k * 1.25), CY + s[1] * k, s[2] * R / 1.975, s[3] * R / 1.975 * 1.02 + crown, s[4] * R / 1.975, 2.0]);
    }
    S.push([zd(6.2), CY, R, R * 1.03, R, 2.0]);
    S.push([zd(13.6), CY, R, R * 1.03, R, 2.0]);
    S.push([zd(15.2), CY + 0.1, R * 0.95, R * 0.98, R * 0.85, 2.0]);
    S.push([zd(17.0), CY + 0.3, R * 0.72, R * 0.78, R * 0.55, 2.0]);
    S.push([zd(18.9), CY + 0.5, R * 0.42, R * 0.48, R * 0.28, 2.0]);
    S.push([zd(20.4), CY + 0.62, R * 0.12, R * 0.14, R * 0.08, 2.0]);
    S.push([zd(20.92), CY + 0.64, 0.01, 0.01, 0.01, 2.0]);
    const B = KT.body(S);
    const opts = { zStep: 0.2, tStep: TAU / 64, wall: 0.08 };
    const nk = k * 1.25;
    const cw0 = zd(2.3 * nk), cw1 = zd(4.7 * nk);
    const regions = [{ z0: N, z1: cw0, t0: -HP, t1: 3 * HP }];
    const W1 = KT.quadHole([[zd(2.35 * nk), 1.5], [zd(3.33 * nk), 1.5], [zd(3.32 * nk), 0.977], [zd(2.45 * nk), 0.975]], 0.2);
    const W2 = KT.quadHole([[zd(2.9 * nk), 0.55], [zd(3.25 * nk), 0.9], [zd(4.0 * nk), 0.7], [zd(4.0 * nk), 0.36]], 0.2);
    const tA0 = 0.2, tAB = 0.97;
    const zc2 = zd(3.4 * nk);
    regions.push({ z0: cw0, z1: cw1, t0: tA0, t1: tAB, hole: W2 });
    regions.push({ z0: cw0, z1: zc2, t0: tAB, t1: HP, hole: W1 }, { z0: zc2, z1: cw1, t0: tAB, t1: HP });
    regions.push({ z0: cw0, z1: zc2, t0: HP, t1: Math.PI - tAB, hole: mirT(W1) }, { z0: zc2, z1: cw1, t0: HP, t1: Math.PI - tAB });
    regions.push({ z0: cw0, z1: cw1, t0: Math.PI - tAB, t1: Math.PI - tA0, hole: mirT(W2) });
    regions.push({ z0: cw0, z1: cw1, t0: Math.PI - tA0, t1: TAU + tA0 });
    yield;
    // airstair door right behind the flight deck, port
    const dD = 3.55, dW = 0.86, dH = 1.48;
    const zD = zd(dD);
    const tS = B.thAtY(zD, FL), tT = B.thAtY(zD, FL + dH);
    const t0 = tS - 0.08, t1 = tT + 0.06;
    const doorHole = KT.roundRect(zD, (tS + tT) / 2, dW / 2, (tT - tS) / 2, 7, 40);
    const winY = FL + 0.78, winT = B.thAtY(zd(9), winY), winDT = 0.2;
    const fP = [{ zc: zD, half: dW / 2 + 0.12, hole: doorHole, pane: false }], fS = [];
    for (let i = 0; i < 7; i++) {
      const z = zd(5.2 + i * 1.12);
      const h = KT.roundRect(z, winT, 0.2, winDT, 2.6, 26);
      fP.push({ zc: z, half: 0.5, hole: h }); fS.push({ zc: z, half: 0.5, hole: mirT(h) });
    }
    const bandA = cw1, bandB = zd(14.2);
    for (const r of bandCells(bandA, bandB, t0, t1, fP)) regions.push(r);
    for (const r of bandCells(bandA, bandB, Math.PI - t1, Math.PI - t0, fS)) regions.push(r);
    regions.push({ z0: bandA, z1: bandB, t0: t1, t1: Math.PI - t1 });
    regions.push({ z0: bandA, z1: bandB, t0: Math.PI - t0, t1: TAU + t0, key: "belly" });
    regions.push({ z0: bandB, z1: zd(L), t0: -HP, t1: 3 * HP });
    yield* skinSteps(C, B, regions, Object.assign({ zone: [zd(1.9 * nk), zd(14.0)] }, opts));
    yield;
    // livery: a sweeping accent band from the nose along the waist
    for (const sd of [1, -1]) {
      const a0 = sd > 0 ? t0 + 0.03 : Math.PI - (winT - winDT - 0.06), a1 = sd > 0 ? winT - winDT - 0.06 : Math.PI - (t0 + 0.03);
      waistStripe(C, B, zd(1.2), zd(18.5), a0, a1, zD, sd > 0 ? dW : 0);
    }
    yield;
    airstairs(C, B, doorHole, KT.roundRect(zD, (tS + tT) / 2 + (tT - tS) * 0.22, 0.14, 0.13, 3, 18), zD, dW, dH, B.at(zD, tS, 0));
    yield;
    // wings: low, swept, with winglets. The wing box passes UNDER the cabin
    yield;
    // floor inside a belly fairing; at CY - 0.62 R its top stood 0.35 m above
    yield;
    // the floor and the aft cabin had a wing hump running across it.
    const wy = FL - 0.5, dih = Math.tan(3 * Math.PI / 180), sw = Math.tan(27 * Math.PI / 180);
    const wd0 = 8.6;
    const ws = [[0, wd0, 4.5, 0.14], [1.1, wd0 + 1.1 * sw, 3.9, 0.135], [3.6, wd0 + 3.6 * sw, 2.95, 0.12], [9.6, wd0 + 9.6 * sw, 1.25, 0.1]];
    const wst = ws.map(function (s) { return { le: [s[0], wy + s[0] * dih, zd(s[1])], c: s[2], t: s[3], cam: 0.3 }; });
    const tip = wst[wst.length - 1];
    const tipExtra = [[9.78, 0.1, 13.9, 1.12], [9.95, 0.4, 14.1, 0.92], [10.2, 1.0, 14.45, 0.72], [10.5, 1.55, 14.9, 0.5]]
      .map(function (s) { return { le: [s[0], tip.le[1] + s[1], zd(s[2])], c: s[3], t: 0.1 }; });
    lifting(C, { st: wst, tipExtra: tipExtra.slice(0, 2), mirror: true, M: 22, surfaces: [           // (the winglet itself is the accent's, below: it was drawn in both paints)
      { s0: 1.2, s1: 6.2, cf: 0.27, id: "f", kind: "flap", max: 0.6, fowler: 0.25 },
      { s0: 6.2, s1: 9.0, cf: 0.25, id: "ail", kind: "aileron", max: 0.35 },
    ] });
    C.put("all", "accent", KT.wing(tipExtra.slice(1), { M: 16 }));
    C.put("all", "accent", KT.mirrorX(KT.wing(tipExtra.slice(1), { M: 16 })));
    yield;
    // belly fairing round the wing box (its upper edges end inside the
    yield;
    // fuselage, below the cabin floor)
    {
      const f = KT.body([
        [zd(7.0), 0.95, 0.02, 0.02, 0.02, 2], [zd(7.9), 0.93, 0.6, 0.45, 0.22, 2.2], [zd(9.2), 0.92, 0.88, 0.5, 0.31, 2.6],
        [zd(12.0), 0.92, 0.88, 0.5, 0.31, 2.6], [zd(13.6), 0.95, 0.55, 0.42, 0.22, 2.2], [zd(14.6), 1.0, 0.02, 0.02, 0.02, 2],
      ]);
      C.put("all", "belly", KT.patch(f, f.z0, f.z1, Math.PI - 0.6, TAU + 0.6, 0, 26, 14));
    }
    yield;
    // rear engines on stub pylons
    const ex = R + 0.78, ey = CY + 0.42, eL = 3.3, er = 0.56;
    for (const sd of [1, -1]) {
      yield; turbofan(C, { x: sd * ex, y: ey, z: zd(14.3), r: er, len: eL, key: "paint", blades: 20 }, sd > 0 ? 0 : 1);
      C.put("all", "paint", KT.wing([
        { le: [sd * (R * 0.7), ey - 0.05, zd(15.4)], c: 1.7, t: 0.13 },
        { le: [sd * (ex - er * 0.9), ey, zd(15.2)], c: 1.4, t: 0.12 },
      ], { M: 14 }));
    }
    yield;
    // T-tail
    const finRootY = B.at(zd(17.0), HP, 0)[1] - 0.2;
    const finTopY = 6.1 - 0.15;
    lifting(C, { axis: 1, up: [1, 0, 0], key: "accent", M: 20,
      st: [{ le: [0, finRootY - 0.3, zd(15.5)], c: 3.6, t: 0.12 }, { le: [0, finRootY, zd(15.8)], c: 3.3, t: 0.12 },
        { le: [0, finTopY, zd(15.8 + (finTopY - finRootY) * 0.72)], c: 2.0, t: 0.11 }],
      surfaces: [{ s0: finRootY + 0.15, s1: finTopY - 0.2, cf: 0.3, id: "rud", kind: "rudder", max: 0.45, key: "accent" }] });
    const htZ = zd(15.8 + (finTopY - finRootY) * 0.72 + 0.05);
    yield;
    lifting(C, { st: [{ le: [0, 6.1, htZ], c: 1.95, t: 0.1 }, { le: [3.45, 6.1 + 0.08, htZ - 3.45 * 0.38], c: 0.95, t: 0.09 }],
      mirror: true, M: 18, surfaces: [{ s0: 0.25, s1: 3.2, cf: 0.32, id: "elev", kind: "elevator", max: 0.4 }] });
    yield;
    // gear
    gearLeg(C, { id: "N", x: 0, z: zd(2.4), top: CY - R + 0.2, r: 0.27, w: 0.16, n: 2, track: 0.26, axis: "x", up: -1.62, strutR: 0.06 });
    for (const sd of [1, -1]) {
      yield; gearLeg(C, { id: sd > 0 ? "MP" : "MS", x: sd * 1.95, z: zd(11.35), top: wy + 1.95 * dih - 0.05, r: 0.36, w: 0.2, n: 2, track: 0.28,
        axis: "z", up: sd * 1.62, strutR: 0.08, legDoor: { x: sd * 0.14, w: 0.72, h: 0.2, z: 0 } });
    }
    lights(C, {
      navR: [[tip.le[0] + 0.05, tip.le[1], tip.le[2] - 0.1]], navG: [[-tip.le[0] - 0.05, tip.le[1], tip.le[2] - 0.1]],
      navW: [[0, finTopY - 0.2, zd(19.6)]],
      strobe: [[tip.le[0] + 0.06, tip.le[1], tip.le[2] - 0.35], [-tip.le[0] - 0.06, tip.le[1], tip.le[2] - 0.35]],
      beacon: [[0, 6.2, htZ - 1.0], [0, 0.57, zd(10.5)]],
      land: [[0, CY - R + 0.1, zd(2.2)]],
    });
    yield;
    // interior: flight deck, club four, divan, galley, lav
    cockpitFirewall(C, B, zd(1.9 * nk));
    floorStrip(C, B, zd(1.9 * nk), zd(14.0), FL, "floor", 0.1);
    bulkhead(C, B, zd(14.0), FL, null, 1, "wood");
    const dk = { B: B, floorY: FL, zPanel: zd(2.64 * nk), zSeat: zd(3.35 * nk), halfW: B.halfWidthAt(zd(3.0 * nk), FL + 0.8) - 0.08,
      eyeY: FL + 0.46 + 0.8, seatX: 0.42, cushion: 0.46, overheadY: FL + 1.62, overheadW: 0.6, screens: 4, pedestal: true };
    yield;
    flightDeck(C, dk);
    yield;
    const seats = [];
    const club = function (x, z, face) {
      const P = parts();
      P.put("leather", KT.xf(KT.rbox(0.6, 0.14, 0.58, 0.06, 2), 0, 0.4, 0));
      P.put("leather", KT.xf(KT.rbox(0.62, 0.7, 0.16, 0.06, 2), 0, 0.78, -0.32, -0.12));
      for (const s of [1, -1]) P.put("leather", KT.xf(KT.rbox(0.1, 0.22, 0.55, 0.04, 2), s * 0.33, 0.55, -0.02));
      P.put("dark", KT.xf(KT.rbox(0.5, 0.33, 0.45, 0.03, 1), 0, 0.17, -0.02));
      P.put("cover", KT.xf(seatPad(0.39, 0.19, 0.1, 0.053), 0, 1.025, -0.261, -0.12));
      P.put("wood", KT.xf(new THREE.BoxGeometry(0.51, 0.046, 0.46), 0, 0.217, -0.02));
      for (const side of [-1, 1]) P.put("wood", KT.xf(KT.rbox(0.073, 0.027, 0.35, 0.009, 2), side * 0.33, 0.661, 0.032));
      place(C, "int", P.p, x, FL, z, face);
      disposeBlock(P.p);
      seats.push({ x: x, y: FL + 0.47, z: z, face: face });
    };
    const hwc = B.halfWidthAt(zd(8), FL + 0.5) - 0.42;
    // Face across the tables. Aisle between the pairs stays clear.
    for (const s of [1, -1]) {
      club(s * hwc, zd(6.4), Math.PI);
      club(s * hwc, zd(8.1), 0);
      const x = s * (hwc - 0.014), z = zd(7.25);
      C.put("int", "wood", KT.xf(KT.rbox(0.53, 0.062, 0.74, 0.025, 2), x, FL + 0.696, z));
      C.put("int", "bare", KT.xf(new THREE.CylinderGeometry(0.046, 0.06, 0.68, 10), x, FL + 0.34, z));
      C.put("int", "dark", KT.xf(new THREE.CylinderGeometry(0.12, 0.14, 0.031, 10), x, FL + 0.016, z));
      C.put("int", "leather", KT.xf(KT.rbox(0.42, 0.01, 0.626, 0.004, 1), x, FL + 0.731, z));
      for (const side of [-1, 1]) {
        const gx = x + 0.107 * s, gz = z + 0.21 * side;
        C.put("int", "dark", KT.xf(new THREE.CylinderGeometry(0.057, 0.057, 0.009, 10), gx, FL + 0.739, gz));
        C.put("int", "glass", KT.xf(new THREE.CylinderGeometry(0.041, 0.035, 0.105, 10, 1, true), gx, FL + 0.796, gz));
        C.put("int", "bare", KT.xf(new THREE.CylinderGeometry(0.042, 0.042, 0.005, 10, 1, true), gx, FL + 0.849, gz));
      }
      yield;
    }
    // Three upholstered divan seats looking inboard at the walnut credenza.
    C.put("int", "wood", KT.xf(new THREE.BoxGeometry(0.495, 0.31, 1.84), -hwc, FL + 0.155, zd(10.6)));
    for (let i = 0; i < 3; i++) {
      const z = zd(10 + i * 0.6);
      C.put("int", "leather", KT.xf(KT.rbox(0.55, 0.16, 0.59, 0.055, 2), -hwc, FL + 0.38, z));
      C.put("int", "leather", KT.xf(KT.rbox(0.15, 0.6, 0.59, 0.06, 2), -hwc - 0.206, FL + 0.704, z, 0, 0, 0.12));
      seats.push({ x: -hwc + 0.02, y: FL + 0.46, z: z, face: HP });
      C.put("int", "wood", KT.xf(KT.rbox(0.39, 0.66, 0.594, 0.01, 2), 0.74, FL + 0.33, z));
      C.put("int", "bare", KT.xf(new THREE.BoxGeometry(0.034, 0.02, 0.15), 0.536, FL + 0.55, z));
    }
    C.put("int", "liner", KT.xf(new THREE.BoxGeometry(0.411, 0.04, 1.82), 0.74, FL + 0.68, zd(10.6)));
    for (const sd of [-1, 1]) {
      C.put("int", "fabric", KT.xf(seatPad(0.31, 0.31, 0.126, 0.038), -hwc + 0.027, FL + 0.621, zd(10.6 + sd * 0.89), 0.24 * sd, 0, 0.13));
      C.put("int", "wood", KT.xf(new THREE.BoxGeometry(0.044, 0.009, 8.37), sd * 0.239, FL + 0.004, zd(8.17)));
    }
    yield;
    // galley (port, aft of the door): the cabinet under a stone counter with
    yield;
    // its sink and coffee machine, a microwave behind a glass door in the
    yield;
    // cabinet where the top drawers were, a waste flap, a fiddle rail on the
    yield;
    // counter, and over the counter's aft half a shallow locker hung under
    yield;
    // the curve of the hull with a light under it. (It was one brown box;
    yield;
    // then a cabinet of drawers with nothing else.)
    {
      const gx = hwc - 0.05, gz = zd(4.95), fx = gx - 0.28;
      C.put("int", "wood", KT.xf(KT.rbox(0.56, 0.92, 1.1, 0.02, 1), gx + 0.02, FL + 0.46, gz));
      C.put("int", "liner", KT.xf(KT.rbox(0.62, 0.04, 1.14, 0.01, 1), gx, FL + 0.94, gz));
      C.put("int", "bare", KT.xf(new THREE.BoxGeometry(0.012, 0.035, 1.08), fx - 0.035, FL + 0.975, gz));          // the fiddle rail
      for (const dzq of [0.27, -0.27]) for (let r = 0; r < 3; r++) {
        if (r === 2 || (dzq < 0 && r === 1)) continue;                                                   // (the waste flap's and the microwave's places)
        C.put("int", "wood", KT.xf(KT.rbox(0.02, 0.26, 0.5, 0.008, 1), fx - 0.005, FL + 0.17 + r * 0.29, gz + dzq));
        C.put("int", "dark", KT.xf(new THREE.BoxGeometry(0.015, 0.02, 0.14), fx - 0.02, FL + 0.26 + r * 0.29, gz + dzq));
      }
      C.put("int", "bare", KT.xf(KT.rbox(0.02, 0.24, 0.5, 0.008, 1), fx - 0.006, FL + 0.75, gz + 0.27));          // the waste flap
      C.put("int", "dark", KT.xf(new THREE.BoxGeometry(0.014, 0.03, 0.3), fx - 0.02, FL + 0.84, gz + 0.27));
      C.put("int", "dark", KT.xf(KT.rbox(0.02, 0.5, 0.5, 0.01, 1), fx - 0.008, FL + 0.66, gz - 0.27));          // the microwave's door
      C.put("int", "glass", KT.xf(new THREE.BoxGeometry(0.006, 0.3, 0.32), fx - 0.02, FL + 0.68, gz - 0.3));
      C.put("int", "bare", KT.xf(new THREE.BoxGeometry(0.02, 0.36, 0.02), fx - 0.024, FL + 0.66, gz - 0.06));
      C.put("int", "dark", KT.xf(new THREE.BoxGeometry(0.3, 0.012, 0.32), gx, FL + 0.962, gz - 0.25));
      C.put("int", "shell", KT.tube([[gx + 0.2, FL + 0.96, gz - 0.25], [gx + 0.2, FL + 1.1, gz - 0.25], [gx + 0.08, FL + 1.08, gz - 0.25]], 0.012, 6, 5));
      C.put("int", "dark", KT.xf(KT.rbox(0.25, 0.32, 0.22, 0.02, 1), gx + 0.08, FL + 1.12, gz + 0.3));
      // the locker over the counter's aft half, its outboard face under the hull's curve
      const uy0 = FL + 1.2, uy1 = FL + 1.42, ux1 = B.halfWidthAt(gz, uy1) - 0.1, ux0 = ux1 - 0.28, uz = gz - 0.27;
      C.put("int", "wood", KT.xf(KT.rbox(ux1 - ux0, uy1 - uy0, 0.56, 0.012, 1), (ux0 + ux1) / 2, (uy0 + uy1) / 2, uz));
      C.put("int", "wood", KT.xf(KT.rbox(0.018, uy1 - uy0 - 0.04, 0.52, 0.006, 1), ux0 - 0.008, (uy0 + uy1) / 2, uz));
      C.put("int", "bare", KT.xf(new THREE.BoxGeometry(0.018, 0.014, 0.12), ux0 - 0.02, uy0 + 0.04, uz));
      C.put("int", "clight", KT.xf(new THREE.BoxGeometry(0.2, 0.008, 0.5), (ux0 + ux1) / 2, uy0 - 0.005, uz));    // the light under it
    }
    yield;
    // aft lavatory: a partition with a doorway in a trimmed frame and its
    yield;
    // pocket door half out (a recessed pull, the vacant/occupied sign over
    yield;
    // it), and in the room a toilet that is a toilet (pedestal, bowl, seat,
    yield;
    // the lid up against the aft wall, the flush plate), the vanity with its
    yield;
    // basin and tap, a mirror over it, a towel ring, a stone floor. It was a
    yield;
    // flat brown slab across the cabin; then a doorway onto a white box.
    {
      const zb = zd(12.6), dw = 0.62, dh = 1.45;
      bulkhead(C, B, zb, FL, { w: dw, h: dh }, 1, "wood");
      for (const sx of [-1, 1]) C.put("int", "leather", KT.xf(KT.rbox(0.05, dh + 0.03, 0.08, 0.01, 1), sx * (dw / 2 + 0.02), FL + dh / 2, zb - 0.02));
      C.put("int", "leather", KT.xf(KT.rbox(dw + 0.14, 0.06, 0.08, 0.01, 1), 0, FL + dh + 0.03, zb - 0.02));
      C.put("int", "dark", KT.xf(new THREE.BoxGeometry(1.6, 0.1, 0.012), 0, FL + 0.05, zb + 0.008));               // the kick strip
      C.put("int", "wood", KT.xf(KT.rbox(dw, dh - 0.03, 0.035, 0.01, 1), dw / 2 + 0.01, FL + (dh - 0.03) / 2, zb - 0.025));   // the pocket door, half out
      C.put("int", "dark", KT.xf(new THREE.BoxGeometry(0.03, 0.14, 0.04), 0.05, FL + 0.95, zb - 0.025));
      C.put("int", "dark", KT.xf(new THREE.BoxGeometry(0.16, 0.05, 0.01), 0, FL + dh + 0.12, zb + 0.006));
      C.put("int", "clight", KT.xf(new THREE.BoxGeometry(0.12, 0.03, 0.006), 0, FL + dh + 0.12, zb + 0.012));
      // the floor in stone
      C.put("int", "cover", KT.xf(new THREE.BoxGeometry(1.5, 0.012, zb - zd(14.0) - 0.08), 0, FL + 0.006, (zb + zd(14.0)) / 2));
      // the toilet: a pedestal and bowl turned on a lathe, the seat, the lid up, the flush plate
      const tz = zd(13.62);
      const ped = new THREE.LatheGeometry([[0.0, 0.0], [0.13, 0.0], [0.11, 0.08], [0.12, 0.22], [0.17, 0.33], [0.2, 0.4], [0.19, 0.41], [0.0, 0.41]].map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 18);
      C.put("int", "cover", KT.xf(ped, 0, FL, tz, 0, 0, 0, 1, 1, 1.22));
      C.put("int", "shell", KT.xf(new THREE.TorusGeometry(0.17, 0.025, 6, 18).rotateX(Math.PI / 2), 0, FL + 0.425, tz, 0, 0, 0, 1, 1, 1.22));
      C.put("int", "cover", KT.xf(KT.rbox(0.4, 0.5, 0.03, 0.03, 1), 0, FL + 0.68, tz - 0.28, -0.12, 0, 0));   // the lid, up
      C.put("int", "bare", KT.xf(new THREE.BoxGeometry(0.16, 0.1, 0.01), 0, FL + 1.0, zd(14.0) + 0.06));
      const vz = zd(13.05), vx = -(B.halfWidthAt(vz, FL + 0.4) - 0.1 - 0.21);
      C.put("int", "wood", KT.xf(KT.rbox(0.42, 0.8, 0.62, 0.02, 1), vx, FL + 0.4, vz));
      C.put("int", "liner", KT.xf(KT.rbox(0.46, 0.03, 0.66, 0.01, 1), vx, FL + 0.815, vz));
      C.put("int", "cover", KT.xf(new THREE.CylinderGeometry(0.15, 0.11, 0.08, 16), vx + 0.02, FL + 0.8, vz));     // the basin
      C.put("int", "bare", KT.tube([[vx - 0.15, FL + 0.84, vz], [vx - 0.15, FL + 0.98, vz], [vx - 0.05, FL + 0.97, vz]], 0.012, 6, 5));
      const mx = -(B.halfWidthAt(vz, FL + 1.08) - 0.13);                                                         // the mirror, leaning in with the hull
      C.put("int", "bare", KT.xf(new THREE.BoxGeometry(0.012, 0.36, 0.46), mx, FL + 1.08, vz, 0, 0, -0.3));
      C.put("int", "bare", KT.xf(new THREE.TorusGeometry(0.09, 0.012, 5, 14), vx + 0.05, FL + 1.0, vz + 0.38, 0, 0, 0));   // a towel ring
      C.put("int", "clight", KT.xf(new THREE.BoxGeometry(0.3, 0.01, 0.3), 0, FL + 1.5, zd(13.3)));
    }
    for (const sd of [-1, 1]) {
      C.put("int", "wood", KT.xf(KT.rbox(0.101, 0.045, 7.65, 0.01, 1), sd * 0.38, FL + 1.501, zd(8.52), 0, 0, -0.36 * sd));
      C.put("int", "clight", KT.xf(new THREE.BoxGeometry(0.041, 0.021, 7.61), sd * 0.371, FL + 1.48, zd(8.52), 0, 0, -0.36 * sd));
    }
    const out = yield* C.finishSteps();
    out.meta.body = B;
    out.meta.cabin = { floorY: FL, seats: seats, club: true, cameraTop: 1.44, cameraHalfW: 0.31, cockpitWallZ: zd(4.62 * nk), aftZ: zd(12.5), halfW: 0.8,
      pilots: [{ x: dk.seatX, z: dk.zSeat, id: "seat-captain", job: "pilot" }, { x: -dk.seatX, z: dk.zSeat, id: "seat-firstofficer", job: "co-pilot" }],
      cushion: 0.47, pilotCushion: 0.46, bodyY: [CY - R, CY + R] };
    out.meta.dims = { family: "business jet (super-midsize)", length: L, span: 21.0, height: 6.1, fuselage: R * 2 };
    return out;
  }

  // ---------------------------------------------------------------------------
  //  REGIONAL TURBOPROP — high wing, T-tail, six-blade props, rear airstair
  // ---------------------------------------------------------------------------
  TYPES.turboprop = function () { return _steps ? turbopropSteps() : drain(turbopropSteps()); };
  function* turbopropSteps() {
    const C = new Ctx("turboprop");
    const L = 27.17, N = L / 2, zd = function (d) { return N - d; };
    const R = 1.435, CY = 2.2, FL = 1.62, k = 0.74;
    const S = [];
    for (const s of NOSE_A) {
      const crown = s[0] === 3.3 ? 0.196 : s[0] === 4.3 ? 0.076 : s[0] === 2.4 ? 0.042 : 0;
      S.push([zd(s[0] * k), CY + s[1] * k, s[2] * R / 1.975, s[3] * R / 1.975 * 0.98 + crown, s[4] * R / 1.975, 2.0]);
    }
    S.push([zd(5.4), CY, R, R * 1.01, R, 2.05]);
    S.push([zd(18.8), CY, R, R * 1.01, R, 2.05]);
    S.push([zd(21.0), CY + 0.2, R * 0.93, R * 0.98, R * 0.72, 2.0]);
    S.push([zd(23.4), CY + 0.55, R * 0.7, R * 0.8, R * 0.42, 2.0]);
    S.push([zd(25.6), CY + 0.86, R * 0.4, R * 0.5, R * 0.2, 2.0]);
    S.push([zd(26.9), CY + 1.0, R * 0.12, R * 0.14, R * 0.08, 2.0]);
    S.push([zd(27.17), CY + 1.02, 0.01, 0.01, 0.01, 2.0]);
    const B = KT.body(S);
    const opts = { zStep: 0.25, tStep: TAU / 64, wall: 0.08 };
    const cw0 = zd(2.3 * k), cw1 = zd(4.7 * k);
    const regions = [{ z0: N, z1: cw0, t0: -HP, t1: 3 * HP }];
    const W1 = KT.quadHole([[zd(2.46 * k), 1.5], [zd(3.28 * k), 1.5], [zd(3.24 * k), 1.02], [zd(2.66 * k), 1.0]], 0.18);
    const W2 = KT.quadHole([[zd(2.9 * k), 0.55], [zd(3.25 * k), 0.9], [zd(4.0 * k), 0.68], [zd(4.0 * k), 0.36]], 0.18);
    const tA0 = 0.2, tAB = 0.97, zc2 = zd(3.4 * k);
    regions.push({ z0: cw0, z1: cw1, t0: tA0, t1: tAB, hole: W2 });
    regions.push({ z0: cw0, z1: zc2, t0: tAB, t1: HP, hole: W1 }, { z0: zc2, z1: cw1, t0: tAB, t1: HP });
    regions.push({ z0: cw0, z1: zc2, t0: HP, t1: Math.PI - tAB, hole: mirT(W1) }, { z0: zc2, z1: cw1, t0: HP, t1: Math.PI - tAB });
    regions.push({ z0: cw0, z1: cw1, t0: Math.PI - tAB, t1: Math.PI - tA0, hole: mirT(W2) });
    regions.push({ z0: cw0, z1: cw1, t0: Math.PI - tA0, t1: TAU + tA0 });
    // the passenger door is at the REAR on the port side, with its own airstair
    const dD = 19.9, dW = 0.72, dH = 1.75, zD = zd(dD);
    const tS = B.thAtY(zD, FL), tT = B.thAtY(zD, FL + dH);
    const t0 = tS - 0.08, t1 = tT + 0.06;
    const doorHole = KT.roundRect(zD, (tS + tT) / 2, dW / 2, (tT - tS) / 2, 7, 40);
    const winT = B.thAtY(zd(10), FL + 0.98), winDT = 0.13;
    const fP = [{ zc: zD, half: dW / 2 + 0.12, hole: doorHole, pane: false }], fS = [];
    for (let d = 5.0; d <= 19.0; d += 0.76) {
      const z = zd(d);
      const h = KT.roundRect(z, winT, 0.13, winDT, 2.4, 22);
      if (Math.abs(d - dD) > dW / 2 + 0.3) fP.push({ zc: z, half: 0.38, hole: h });
      if (d > 7.0) fS.push({ zc: z, half: 0.38, hole: mirT(h) });
    }
    const bandA = cw1, bandB = zd(20.5);
    for (const r of bandCells(bandA, bandB, t0, t1, fP)) regions.push(r);
    for (const r of bandCells(bandA, bandB, Math.PI - t1, Math.PI - t0, fS)) regions.push(r);
    regions.push({ z0: bandA, z1: bandB, t0: t1, t1: Math.PI - t1 });
    regions.push({ z0: bandA, z1: bandB, t0: Math.PI - t0, t1: TAU + t0, key: "belly" });
    regions.push({ z0: bandB, z1: zd(L), t0: -HP, t1: 3 * HP });
    yield* skinSteps(C, B, regions, Object.assign({ zone: [zd(1.9 * k), zd(20.3)] }, opts));
    yield;
    // forward cargo door (port) and service door (starboard) — seams
    C.put("all", "dark", KT.seam(B, KT.roundRect(zd(4.4), (tS + tT) / 2, 0.65, (tT - tS) / 2 * 0.8, 7, 30), 0.004, 0.01));
    C.put("all", "dark", KT.seam(B, mirT(KT.roundRect(zd(19.9), (tS + tT) / 2, 0.34, (tT - tS) / 2 * 0.75, 7, 30)), 0.004, 0.01));
    for (const sd of [1, -1]) {
      const a0 = sd > 0 ? t0 + 0.02 : Math.PI - (winT - winDT - 0.05), a1 = sd > 0 ? winT - winDT - 0.05 : Math.PI - (t0 + 0.02);
      waistStripe(C, B, zd(1.0), zd(24.5), a0, a1, zD, sd > 0 ? dW : 0);
    }
    yield;
    airstairs(C, B, doorHole, KT.roundRect(zD, winT, 0.105, winDT, 3, 18), zD, dW, dH, B.at(zD, tS, 0));
    yield;
    // Set the wing chord on the crown so the lower spar clears standing
    // passengers and the camera beneath the centre section.
    const wy = CY + R * 1.02, sw = 0.05;
    const ws = [[0, 10.6, 2.57, 0.18], [5.6, 10.6 + 5.6 * sw, 2.57, 0.17], [13.5, 10.9 + 13.5 * sw, 1.42, 0.13]];
    const dih = Math.tan(2.5 * Math.PI / 180);
    const wst = ws.map(function (s) { return { le: [s[0], wy + Math.max(0, s[0] - 5.6) * dih, zd(s[1])], c: s[2], t: s[3], cam: 0.5 }; });
    const tip = wst[wst.length - 1];
    lifting(C, { st: wst, mirror: true, M: 22, surfaces: [
      { s0: 1.5, s1: 3.1, cf: 0.3, id: "fi", kind: "flap", max: 0.6, fowler: 0.2 },
      { s0: 5.0, s1: 9.6, cf: 0.3, id: "fo", kind: "flap", max: 0.55, fowler: 0.2 },
      { s0: 9.6, s1: 12.9, cf: 0.27, id: "ail", kind: "aileron", max: 0.35 },
    ] });
    yield;
    // wing-to-body fairing on top
    const fb = KT.body([[zd(9.8), wy - 0.1, 0.01, 0.01, 0.01, 2], [zd(10.4), wy, 0.9, 0.3, 0.2, 2.2], [zd(13.2), wy, 1.1, 0.34, 0.2, 2.6], [zd(15.2), wy - 0.1, 0.4, 0.2, 0.1, 2], [zd(16.0), wy - 0.08, 0.01, 0.01, 0.01, 2]]);
    C.put("all", "paint", KT.patch(fb, fb.z0, fb.z1, -0.2, Math.PI + 0.2, 0, 24, 12));
    yield;
    // nacelles and six-blade props
    for (const sd of [1, -1]) {
      yield; const nx = sd * 4.05, ny = wy - 0.62;
      const nb = KT.body([[zd(7.95), ny, 0.2, 0.22, 0.22, 2], [zd(8.3), ny, 0.52, 0.55, 0.58, 2.2], [zd(9.3), ny + 0.02, 0.6, 0.66, 0.68, 2.4],
        [zd(11.2), ny + 0.1, 0.56, 0.62, 0.62, 2.4], [zd(13.6), ny + 0.1, 0.44, 0.5, 0.4, 2.2], [zd(15.2), ny + 0.2, 0.18, 0.2, 0.14, 2], [zd(15.6), ny + 0.24, 0.02, 0.02, 0.02, 2]], nx);
      C.put("all", "paint", KT.patch(nb, nb.z0, nb.z1, -HP, 3 * HP, 0, 40, 20));
      // intake scoop under the spinner, exhaust stack on the outboard side
      C.put("all", "inlet", KT.xf(KT.rbox(0.36, 0.2, 0.5, 0.06, 2), nx, ny - 0.62, zd(8.9)));
      C.put("all", "dark", KT.xf(KT.lathe([[0.16, 0.2], [0.18, 0], [0.18, -0.3]], 12), nx + sd * 0.55, ny + 0.2, zd(11.6), 0, sd * 0.5, 0));
      yield; propeller(C, { x: nx, y: ny, z: zd(7.9), r: 1.965, rs: 0.34, n: 6, spinKey: "paint" }, sd > 0 ? 0 : 1);
    }
    yield;
    // T-tail
    const finRootY = B.at(zd(22.4), HP, 0)[1] - 0.2;
    lifting(C, { axis: 1, up: [1, 0, 0], key: "accent", M: 20,
      st: [{ le: [0, finRootY - 0.3, zd(20.6)], c: 4.4, t: 0.12 }, { le: [0, finRootY, zd(21.2)], c: 3.9, t: 0.12 }, { le: [0, 7.5, zd(23.9)], c: 1.95, t: 0.11 }],
      surfaces: [{ s0: finRootY + 0.2, s1: 7.3, cf: 0.3, id: "rud", kind: "rudder", max: 0.45, key: "accent" }] });
    yield;
    lifting(C, { st: [{ le: [0, 7.56, zd(23.7)], c: 1.95, t: 0.1 }, { le: [3.65, 7.56, zd(24.4)], c: 1.15, t: 0.09 }],
      mirror: true, M: 18, surfaces: [{ s0: 0.25, s1: 3.4, cf: 0.33, id: "elev", kind: "elevator", max: 0.4 }] });
    yield;
    // gear: nose, and mains that fold up into the fuselage sponsons
    gearLeg(C, { id: "N", x: 0, z: zd(2.2), top: CY - R + 0.25, r: 0.3, w: 0.18, n: 2, track: 0.3, axis: "x", up: -1.62, strutR: 0.07 });
    for (const sd of [1, -1]) {
      yield; const sp = KT.body([[zd(11.0), 0.95, 0.02, 0.02, 0.02, 2], [zd(11.6), 1.0, 0.42, 0.45, 0.4, 2.2], [zd(14.2), 1.0, 0.5, 0.55, 0.45, 2.4], [zd(15.8), 1.1, 0.3, 0.3, 0.2, 2.2], [zd(16.6), 1.2, 0.02, 0.02, 0.02, 2]], sd * 1.6);
      C.put("all", "belly", KT.patch(sp, sp.z0, sp.z1, -HP, 3 * HP, 0, 28, 16));
      yield; gearLeg(C, { id: sd > 0 ? "MP" : "MS", x: sd * 2.05, z: zd(13.1), top: 1.3, r: 0.44, w: 0.28, n: 2, track: 0.4, axis: "x", up: 1.45, strutR: 0.08 });
    }
    yield;
    lights(C, {
      navR: [[tip.le[0] + 0.04, tip.le[1], tip.le[2] - 0.2]], navG: [[-tip.le[0] - 0.04, tip.le[1], tip.le[2] - 0.2]],
      navW: [[0, CY + 1.0, zd(L) + 0.05]],
      strobe: [[tip.le[0] + 0.05, tip.le[1], tip.le[2] - 0.5], [-tip.le[0] - 0.05, tip.le[1], tip.le[2] - 0.5]],
      beacon: [[0, 7.62, zd(24.3)], [0, CY - R - 0.05, zd(12.5)]],
      land: [[3.0, wy - 0.12, zd(10.6)], [-3.0, wy - 0.12, zd(10.6)]],
    });
    yield;
    // interior: 2+2 at 76 cm
    cockpitFirewall(C, B, zd(1.9 * k));
    floorStrip(C, B, zd(1.9 * k), zd(20.3), FL, "floor", 0.1);
    bulkhead(C, B, zd(4.62 * k), FL, { w: 0.7, h: 1.85 }, -1, "shell");
    bulkhead(C, B, zd(20.3), FL, null, 1, "liner");
    const dk = { B: B, floorY: FL, zPanel: zd(2.64 * k), zSeat: zd(3.4 * k), halfW: B.halfWidthAt(zd(3.0 * k), FL + 0.8) - 0.1,
      eyeY: FL + 0.48 + 0.8, seatX: 0.46, cushion: 0.48, overheadY: FL + 1.7, overheadW: 0.62, screens: 5 };
    yield;
    flightDeck(C, dk);
    yield;
    const seatRecs = [];
    const blk = seatBlock(2, 0.46);
    let row = 0;
    yield;
    for (let d = 5.2; d <= 18.6; d += 0.76) {
      const z = zd(d); if (row % 4 === 0) yield;
      for (const bx of [0.78, -0.78]) {
        place(C, "int", blk, bx, FL, z, 0);
        for (let i = 0; i < 2; i++) seatRecs.push({ x: bx - 0.46 + 0.46 * (i + 0.5), y: FL + 0.43, z: z + 0.04, row: row, col: i, window: i === (bx > 0 ? 1 : 0) });
      }
      row++;
    }
    disposeBlock(blk);
    overheadBins(C, B, zd(4.9), zd(19), 0.54, FL + 1.48, FL + 1.78, 0.08);
    const out = yield* C.finishSteps();
    out.meta.body = B;
    out.meta.cabin = { floorY: FL, seats: seatRecs, abreast: 4, rows: row, cameraTop: 1.76, cameraHalfW: 0.46, cockpitWallZ: zd(4.62 * k), aftZ: zd(20.1), halfW: R - 0.35,
      pilots: [{ x: dk.seatX, z: dk.zSeat, id: "seat-captain", job: "pilot" }, { x: -dk.seatX, z: dk.zSeat, id: "seat-firstofficer", job: "co-pilot" }],
      cushion: 0.43, pilotCushion: 0.48, bodyY: [CY - R, CY + R] };
    out.meta.dims = { family: "regional turboprop (ATR 72 class)", length: L, span: 27.05, height: 7.65, fuselage: R * 2 };
    return out;
  }

  // ---------------------------------------------------------------------------
  //  LIGHT SINGLE — high wing on struts, fixed gear with spats, two doors
  // ---------------------------------------------------------------------------
  TYPES.single = function () {
    const C = new Ctx("single");
    const L = 8.28, N = L / 2 - 0.25, zd = function (d) { return N - d; };
    const CY = 1.32, FL = 0.74;
    const B = KT.body([
      [zd(0.30), CY - 0.05, 0.3, 0.3, 0.32, 2.2],
      [zd(0.55), CY - 0.04, 0.45, 0.354, 0.5, 2.6],
      [zd(1.0), CY - 0.02, 0.5, 0.392, 0.58, 2.8],
      [zd(1.62), CY, 0.54, 0.42, 0.6, 3.0],
      [zd(2.0), CY + 0.08, 0.56, 0.64, 0.6, 3.2],
      [zd(2.45), CY + 0.18, 0.57, 0.62, 0.62, 3.4],
      [zd(3.2), CY + 0.18, 0.56, 0.62, 0.6, 3.4],
      [zd(3.9), CY + 0.1, 0.48, 0.55, 0.5, 3.0],
      [zd(4.8), CY + 0.02, 0.34, 0.38, 0.36, 2.6],
      [zd(6.2), CY + 0.02, 0.2, 0.24, 0.22, 2.2],
      [zd(7.4), CY + 0.06, 0.1, 0.13, 0.12, 2.0],
      [zd(7.75), CY + 0.08, 0.02, 0.02, 0.02, 2.0],
    ]);
    const opts = { zStep: 0.12, tStep: TAU / 64, wall: 0.03 };
    const zW0 = zd(1.62), zW1 = zd(2.2), zDr0 = zd(2.0), zDr1 = zd(3.05);
    const regions = [{ z0: B.z0, z1: zW0, t0: -HP, t1: 3 * HP }];
    // windscreen: one big curved pane over the top front, centre strip
    const ws = KT.quadHole([[zd(1.64), 1.52], [zd(2.18), 1.52], [zd(2.18), 0.62], [zd(1.65), 0.46]], 0.12);
    regions.push({ z0: zW0, z1: zW1, t0: 0.3, t1: HP, hole: ws }, { z0: zW0, z1: zW1, t0: HP, t1: Math.PI - 0.3, hole: mirT(ws) });
    regions.push({ z0: zW0, z1: zW1, t0: Math.PI - 0.3, t1: TAU + 0.3 });
    // doors + door windows, rear side windows, rear window
    const tS = B.thAtY(zd(2.5), FL + 0.05), tT = B.thAtY(zd(2.5), CY + 0.7);
    const doorH = KT.quadHole([[zd(2.22), tS], [zd(2.22), tT], [zd(3.0), tT - 0.03], [zd(3.0), tS]], 0.12);
    const rearW = KT.quadHole([[zd(3.18), 0.25], [zd(3.18), 0.95], [zd(3.85), 0.85], [zd(3.85), 0.35]], 0.25);
    regions.push({ z0: zW1, z1: zDr1 - 0.0, t0: tS - 0.05, t1: tT + 0.05, hole: doorH, pane: false });
    regions.push({ z0: zW1, z1: zDr1, t0: Math.PI - tT - 0.05, t1: Math.PI - tS + 0.05, hole: mirT(doorH), pane: false });
    regions.push({ z0: zW1, z1: zDr1, t0: tT + 0.05, t1: Math.PI - tT - 0.05 });
    regions.push({ z0: zW1, z1: zDr1, t0: Math.PI - tS + 0.05, t1: TAU + tS - 0.05, key: "belly" });
    const zR1 = zd(3.95);
    regions.push({ z0: zDr1, z1: zR1, t0: 0.15, t1: 1.05, hole: rearW }, { z0: zDr1, z1: zR1, t0: Math.PI - 1.05, t1: Math.PI - 0.15, hole: mirT(rearW) });
    const topW = KT.quadHole([[zd(3.12), 1.25], [zd(3.12), Math.PI - 1.25], [zd(4.3), Math.PI - 1.4], [zd(4.3), 1.4]], 0.3);
    regions.push({ z0: zDr1, z1: zd(4.45), t0: 1.05, t1: Math.PI - 1.05, hole: topW });
    regions.push({ z0: zR1, z1: zd(4.45), t0: 0.15, t1: 1.05 }, { z0: zR1, z1: zd(4.45), t0: Math.PI - 1.05, t1: Math.PI - 0.15 });
    regions.push({ z0: zDr1, z1: zd(4.45), t0: Math.PI - 0.15, t1: TAU + 0.15, key: "belly" });
    regions.push({ z0: zd(4.45), z1: B.z1, t0: -HP, t1: 3 * HP });
    skin(C, B, regions, Object.assign({ zone: [zd(1.62), zd(4.2)] }, opts));
    // cheat stripe
    for (const sd of [1, -1]) {
      const a = B.thAtY(zd(5), CY - 0.02), b = B.thAtY(zd(5), CY + 0.08);
      waistStripe(C, B, zd(0.5), zd(7.2), sd > 0 ? a : Math.PI - b, sd > 0 ? b : Math.PI - a, zd(2.61), 0.78);
    }
    // the two doors, hinged at the front edge
    for (const sd of [1, -1]) {
      const Pd = parts(), h = sd > 0 ? doorH : mirT(doorH);
      const dw = KT.quadHole([[zd(2.31), tT - 0.08], [zd(2.91), tT - 0.1], [zd(2.91), B.thAtY(zd(2.6), CY + 0.12)], [zd(2.31), B.thAtY(zd(2.4), CY + 0.08)]], 0.15);
      doorLeaf(Pd, B, h, sd > 0 ? dw : mirT(dw), 0.04);
      Pd.put("dark", KT.seam(B, h, 0.003, 0.007));
      const hp = B.at(zd(2.22), (tS + tT) / 2, 0);
      const hx = sd * Math.abs(hp[0]);
      const lp = {};
      for (const kk in Pd.p) lp[kk] = Pd.p[kk].map(function (g) { return g.translate(-hx, -hp[1], -zd(2.22)); });
      const g = moverGroup("af:door:" + (sd > 0 ? "L" : "R"), lp, { swing: sd });
      g.position.set(hx, hp[1], zd(2.22));
      C.movers.push(g);
      C.meta.doors[sd > 0 ? "L" : "R"] = { kind: "car", z: zd(2.6), sillY: FL, skinX: hx, w: 0.8, h: 0.95, side: sd };
    }
    // high wing on the cabin roof, struts to the lower fuselage
    const wy = CY + 0.72, wd = 2.02;
    const wst = [{ le: [0, wy, zd(wd)], c: 1.63, t: 0.15, cam: 0.8 }, { le: [2.6, wy + 0.08, zd(wd)], c: 1.63, t: 0.15, cam: 0.8 },
      { le: [5.5, wy + 0.17, zd(wd + 0.25)], c: 1.12, t: 0.12, cam: 0.6 }];
    lifting(C, { st: wst, mirror: true, M: 20, tipExtra: [{ le: [5.55, wy + 0.18, zd(wd + 0.3)], c: 1.0, t: 0.1 }],
      surfaces: [{ s0: 0.62, s1: 2.6, cf: 0.3, id: "f", kind: "flap", max: 0.55, fowler: 0.15 }, { s0: 2.75, s1: 5.2, cf: 0.3, id: "ail", kind: "aileron", max: 0.35 }] });
    for (const sd of [1, -1]) {
      C.put("all", "paint", KT.wing([{ le: [sd * 0.52, 0.86, zd(2.62)], c: 0.2, t: 0.25 }, { le: [sd * 2.55, wy - 0.06, zd(2.35)], c: 0.2, t: 0.25 }], { M: 10, up: [0, 0, 1], chordDir: [0, 0, -1] }));
    }
    // tail
    lifting(C, { axis: 1, up: [1, 0, 0], key: "accent", M: 16,
      st: [{ le: [0, CY + 0.08, zd(6.2)], c: 1.55, t: 0.1 }, { le: [0, 2.7, zd(7.25)], c: 0.8, t: 0.09 }],
      surfaces: [{ s0: CY + 0.2, s1: 2.6, cf: 0.4, id: "rud", kind: "rudder", max: 0.45, key: "accent" }] });
    C.put("all", "accent", KT.wing([{ le: [0, CY + 0.15, zd(5.2)], c: 1.0, t: 0.06 }, { le: [0, CY + 0.36, zd(6.25)], c: 0.3, t: 0.08 }], { M: 10, up: [1, 0, 0] }));
    lifting(C, { st: [{ le: [0, CY + 0.06, zd(6.7)], c: 1.1, t: 0.1 }, { le: [1.72, CY + 0.06, zd(6.9)], c: 0.78, t: 0.09 }], mirror: true, M: 14,
      surfaces: [{ s0: 0.2, s1: 1.62, cf: 0.42, id: "elev", kind: "elevator", max: 0.4 }] });
    // fixed gear: nose leg + spring-steel mains with spats
    gearLeg(C, { id: "N", x: 0, z: zd(0.95), top: CY - 0.45, r: 0.19, w: 0.13, n: 1, track: 0, wheelSide: 0, fixed: true, strutR: 0.035, spat: true });
    for (const sd of [1, -1]) {
      const P = parts();
      P.put("metal", KT.tube([[sd * 0.45, 0.82, zd(2.9)], [sd * 0.9, 0.5, zd(2.92)], [sd * 1.24, 0.24, zd(2.95)]], 0.035, 8, 6));
      P.put("dark", KT.xf(new THREE.CylinderGeometry(0.02, 0.02, 0.14, 8), sd * 1.3, 0.21, zd(2.95), 0, 0, HP));
      const ww = KT.lathe([[0.14, 0.07], [0.2, 0.06], [0.215, 0], [0.2, -0.06], [0.14, -0.07]], 18); ww.rotateY(HP); ww.translate(sd * 1.33, 0.215, zd(2.95));
      P.put("tire", ww);
      const sp = KT.lathe([[0.001, 0.3], [0.11, 0.24], [0.16, 0.0], [0.13, -0.26], [0.001, -0.36]], 14); sp.scale(1.1, 1.5, 1.1); sp.translate(sd * 1.33, 0.26, zd(2.95));
      P.put("paint", sp);
      for (const kk in P.p) for (const g of P.p[kk]) C.put("all", kk, g);
    }
    // engine cowl detail: nostril intakes + exhaust
    C.put("all", "inlet", KT.xf(KT.rbox(0.16, 0.1, 0.08, 0.03, 2), 0.2, CY - 0.28, zd(0.36)));
    C.put("all", "inlet", KT.xf(KT.rbox(0.16, 0.1, 0.08, 0.03, 2), -0.2, CY - 0.28, zd(0.36)));
    C.put("all", "dark", KT.tube([[0.18, CY - 0.55, zd(1.2)], [0.2, CY - 0.66, zd(1.45)]], 0.04, 4, 8));
    propeller(C, { x: 0, y: CY - 0.06, z: zd(0.2), r: 0.95, rs: 0.13, n: 2, spinKey: "accent" }, 0);
    lights(C, {
      navR: [[5.57, wy + 0.18, zd(wd + 0.4)]], navG: [[-5.57, wy + 0.18, zd(wd + 0.4)]], navW: [[0, 2.7, zd(7.9)]],
      strobe: [[5.58, wy + 0.18, zd(wd + 0.8)], [-5.58, wy + 0.18, zd(wd + 0.8)]], beacon: [[0, 2.75, zd(7.4)]],
      land: [[1.2, wy - 0.07, zd(wd) + 0.01]],
    });
    // interior: four seats, panel, yokes
    cockpitFirewall(C, B, zW0);
    floorStrip(C, B, zW0, zd(4.1), FL, "floor", 0.04);
    const P = parts();
    for (const sd of [1, -1]) {
      P.put("fabric", KT.xf(KT.rbox(0.44, 0.12, 0.46, 0.05, 2), sd * 0.25, FL + 0.32, zd(2.72)));
      P.put("fabric", KT.xf(KT.rbox(0.44, 0.66, 0.12, 0.05, 2), sd * 0.25, FL + 0.7, zd(2.98), -0.2));
      P.put("metal", KT.tube([[sd * 0.25, FL + 0.02, zd(2.6)], [sd * 0.25, FL + 0.26, zd(2.72)]], 0.03, 2, 6));
    }
    P.put("fabric", KT.xf(KT.rbox(0.95, 0.12, 0.46, 0.05, 2), 0, FL + 0.3, zd(3.62)));
    P.put("fabric", KT.xf(KT.rbox(0.95, 0.6, 0.12, 0.05, 2), 0, FL + 0.66, zd(3.9), -0.18));
    for (const kk in P.p) for (const g of P.p[kk]) C.put("int", kk, g);
    const D = parts();
    D.put("panel", KT.xf(KT.rbox(0.98, 0.34, 0.12, 0.03, 2), 0, CY + 0.2, zd(1.78), -0.12));
    D.put("dark", KT.xf(KT.rbox(1.0, 0.07, 0.22, 0.03, 2), 0, CY + 0.39, zd(1.75)));
    for (const sd of [1, -1]) {
      // Aft-facing instrument fascia in the same tilted frame as the panel.
      const dash = function (g, x, y, offset) {
        return g.translate(x, y, -offset).rotateX(-0.12).translate(0, CY + 0.2, zd(1.78));
      };
      D.put("dark", dash(new THREE.BoxGeometry(0.324, 0.23, 0.02), sd * 0.255, 0.006, 0.068));
      D.put("off", dash(new THREE.PlaneGeometry(0.29, 0.192).rotateY(Math.PI), sd * 0.255, 0.009, 0.08));
      D.put("metal", dash(new THREE.CircleGeometry(0.046, 12).rotateY(Math.PI), 0, 0.06 * sd, 0.075));
      D.put("off", dash(new THREE.CircleGeometry(0.039, 12).rotateY(Math.PI), 0, 0.06 * sd, 0.078));
      // (its hand on the stop at half past seven: nothing drives it)
      D.put("metal", dash(new THREE.BoxGeometry(0.005, 0.03, 0.003).rotateZ(Math.PI / 4), 0.0095, 0.06 * sd - 0.0095, 0.081));
      for (let i = 0; i < 5; i++) D.put("metal", dash(new THREE.BoxGeometry(0.023, 0.015, 0.015), sd * (0.14 + i * 0.056), -0.125, 0.075));
      D.put("dark", KT.tube([[sd * 0.25, CY + 0.12, zd(1.86)], [sd * 0.25, CY + 0.12, zd(2.1)]], 0.015, 2, 6));
      D.put("dark", KT.xf(new THREE.TorusGeometry(0.1, 0.014, 5, 14, Math.PI), sd * 0.25, CY + 0.05, zd(2.12)));
    }
    for (const kk in D.p) for (const g of D.p[kk]) C.put("deck", kk, g);
    const out = C.finish();
    out.meta.body = B;
    out.meta.cabin = { floorY: FL, seats: [{ x: -0.25, y: FL + 0.38, z: zd(2.72) }, { x: -0.24, y: FL + 0.36, z: zd(3.62) }, { x: 0.24, y: FL + 0.36, z: zd(3.62) }],
      pilots: [{ x: 0.25, z: zd(2.72), id: "seat-captain", job: "pilot" }], cushion: 0.38, pilotCushion: 0.38, bodyY: [CY - 0.62, CY + 0.72] };
    out.meta.dims = { family: "light single (C172 class)", length: L, span: 11.0, height: 2.72, fuselage: 1.12 };
    return out;
  };

  // ---------------------------------------------------------------------------
  //  HELICOPTER — the lofted light twin, all civil variants
  // ---------------------------------------------------------------------------
  function heliStations(vip) {
    const L = vip ? 0.55 : 0;
    return [
      [3.62, 0.06, 0.03, 0.03, 0.03, 2.0], [3.45, 0.06, 0.40, 0.34, 0.38, 2.2], [3.05, 0.14, 0.76, 0.62, 0.62, 2.5],
      [2.45, 0.24, 0.98, 0.84, 0.84, 3.0], [1.60, 0.27, 1.08, 0.90, 0.91, 3.6], [0.40, 0.27, 1.10, 0.90, 0.92, 3.8],
      [-0.70 - L, 0.27, 1.08, 0.88, 0.91, 3.6], [-1.55 - L, 0.36, 0.86, 0.74, 0.71, 3.0], [-2.35 - L, 0.52, 0.48, 0.44, 0.30, 2.4],
      [-3.10 - L, 0.60, 0.29, 0.28, 0.22, 2.1], [-4.60 - L * 0.5, 0.66, 0.21, 0.20, 0.17, 2.0], [-6.05, 0.72, 0.15, 0.15, 0.13, 2.0],
      [-6.42, 0.74, 0.09, 0.10, 0.08, 2.0], [-6.52, 0.74, 0.02, 0.02, 0.02, 2.0],
    ];
  }
  function plate(stations, C3, T3) {
    // aerofoil plate along explicit mid-chord stations (fins, stabiliser)
    const S = stations.map(function (s) { return { le: [s.o[0] + C3[0] * s.c / 2, s.o[1] + C3[1] * s.c / 2, s.o[2] + C3[2] * s.c / 2], c: s.c, t: s.t / s.c }; });
    return KT.wing(S, { M: 14, chordDir: [-C3[0], -C3[1], -C3[2]], up: T3 });
  }
  const HELI_PAINT = {
    civil: { body: 0xe8eaed, belly: 0x243742, accent: 0x128794 },
    police: { body: 0xe9edf2, belly: 0x161a24, accent: 0x161a24, accent2: 0x315b96 },
    news: { body: 0x1f5fa8, belly: 0xe8eaec, accent: 0xf2c230 },
    medical: { body: 0xf2f2ef, belly: 0xc8262c, accent: 0xf2c230 },
    vip: { body: 0x1f3b2d, belly: 0xe9e8e2, accent: 0xc9a24a },
  };
  // All furniture follows the same seat list as the passenger attachment
  // points. The stretcher occupies a bay of its own in the medical ship.
  function helicopterCabin(C, H, variant, rear, pax) {
    const vip = variant === "vip", R = parts();
    const box = (m, w, h, d, x, y, z, rx, rz) => R.put(m, KT.xf(new THREE.BoxGeometry(w, h, d), x, y, z, rx || 0, 0, rz || 0));
    const pad = (m, w, h, d, x, y, z, rx) => R.put(m, KT.xf(KT.rbox(w, h, d, 0.035, 3), x, y, z, rx || 0));
    const zWall = rear + 0.014;
    // Close off the forward equipment bay behind the chin glazing.
    R.put("panel", KT.grid(1, 20, (u, v) => {
      const y = -0.296 + 0.803 * v;
      return [(2 * u - 1) * Math.max(0.01, H.halfWidthAt(3.336, y) - 0.011), y, 3.336];
    }, () => [0, 0, 3.5]));
    box("panel", 0.29, 0.46, 0.28, 0, -0.207, 2.636);
    box("panel", 0.42, 0.34, 0.53, 0, -0.071, 2.915);
    floorStrip(C, H, 2.72, zWall, -0.5, "floor", 0.018);
    // Follow the loft into the shoulders. A rectangular partition leaks sky
    // above the seats and pokes through the paint at the corners.
    R.put(vip ? "wood" : "shell", KT.grid(1, 30, (u, v) => {
      const y = -0.505 + 1.645 * v;
      return [(2 * u - 1) * Math.max(0.01, H.halfWidthAt(zWall, y) - 0.013), y, zWall];
    }, () => [0, 0, zWall - 1]));
    const trim = vip ? "wood" : "panel";
    box(trim, 1.18, 0.1, 0.04, 0, 0.927, zWall + 0.017);
    box("clight", 0.51, 0.021, 0.013, 0, 0.918, zWall + 0.041);
    for (const s of [-1, 1]) {
      pilotSeat(R, s * 0.42, -0.5, 1.55, 0.42);
      box(trim, 0.125, 0.079, 1.94, s * 0.47, 1.074, 0.14);
      box("clight", 0.054, 0.009, 1.4, s * 0.47, 1.033, 0.11);
      box(trim, 0.034, 0.02, 1.8, s * 0.28, -0.494, 0.07);
      const x = s * 0.81;
      R.put("dark", KT.tube([[x, 0.88, 1.19], [x, 0.81, 1.12], [x, 0.58, 1.12], [s * 1.05, 0.57, 1.19]], 0.018, 8, 6));
    }
    for (const [x, z, face] of pax) {
      const dir = face ? -1 : 1, cloth = vip ? "leather" : "fabric", width = vip ? 0.55 : 0.465;
      box(trim, width - 0.11, 0.31, 0.34, x, -0.345, z);
      pad(cloth, width, 0.12, 0.46, x, -0.14, z);
      pad(cloth, width, 0.62, 0.13, x, 0.19, z - dir * 0.24, -dir * 0.12);
      box("dark", 0.15, 0.17, 0.04, x, 0.51, z - dir * 0.267);
      pad(cloth, 0.29, 0.2, 0.145, x, 0.618, z - dir * 0.267);
      for (const side of [-1, 1]) {
        box("dark", 0.039, 0.536, 0.014, x + side * 0.128, 0.209, z - dir * 0.169, -dir * 0.12, -side * 0.118);
        box("metal", 0.055, 0.055, 0.02, x + side * 0.108, 0.02, z - dir * 0.14);
        if (vip) {
          box(trim, 0.072, 0.275, 0.17, x + side * 0.295, -0.04, z);
          box("leather", 0.08, 0.052, 0.422, x + side * 0.295, 0.112, z);
        }
      }
    }
    if (vip) {
      box("wood", 0.205, 0.6, 0.445, 0, -0.2, -0.3);
      box("leather", 0.245, 0.04, 0.485, 0, 0.1, -0.3);
      for (const z of [-0.44, -0.16]) {
        R.put("metal", KT.xf(new THREE.CylinderGeometry(0.062, 0.063, 0.01, 16), 0, 0.124, z));
        R.put("dark", KT.xf(new THREE.CircleGeometry(0.05, 16).rotateX(-HP), 0, 0.13, z));
      }
    } else if (variant === "medical") {
      box("panel", 0.41, 0.29, 1.36, 0.375, -0.355, -0.095);
      pad("cover", 0.595, 0.126, 1.834, 0.375, -0.15, -0.095);
      pad("liner", 0.456, 0.13, 0.28, 0.375, -0.03, -0.801, -0.19);
      for (const z of [-0.43, 0.35]) box("fabric", 0.602, 0.14, 0.091, 0.375, -0.15, z);
      for (const x of [0.06, 0.69]) R.put("metal", KT.tube([[x, -0.2, -0.63], [x, -0.02, -0.52], [x, -0.02, 0.53], [x, -0.2, 0.62]], 0.017, 10, 6));
      box("panel", 0.455, 0.3, 0.118, 0.25, 0.52, zWall + 0.058);
      R.put("off", KT.xf(new THREE.PlaneGeometry(0.335, 0.222), 0.22, 0.52, zWall + 0.125));      // (dark until somebody lies here: city/rescue.js draws his heart on it)
      for (let i = 0; i < 3; i++) box("clight", 0.024, 0.017, 0.01, 0.429, 0.46 + i * 0.048, zWall + 0.12);
    } else if (variant === "police" || variant === "news") {
      // Operator displays on the backs of the front seats.
      for (const x of [-0.42, 0.42]) {
        box("panel", 0.417, 0.288, 0.072, x, 0.38, 1.184, -0.2);
        R.put("screen", KT.xf(shows(x < 0 ? "map" : "cam2", new THREE.PlaneGeometry(0.362, 0.22).rotateY(Math.PI)), x, 0.395, 1.131, -0.2));
        for (const k of [-1, 0, 1]) box("shell", 0.035, 0.016, 0.01, x + k * 0.071, 0.281, 1.16);
      }
    }
    for (const k in R.p) for (const g of R.p[k]) C.put("int", k, g);
  }

  function* heliSteps(variant) {
    const vip = variant === "vip";
    const wheels = vip;
    const C = new Ctx("heli-" + variant);
    const H = KT.body(heliStations(vip));
    // skin: cockpit glass as holes, cabin windows, the rest solid; livery split
    const opts = { zStep: 0.2, tStep: TAU / 60, wall: 0.04 };
    const SPLIT = -0.22, HUBY = 1.86, Rr = 4.72;
    const FZ = -6.02;
    const SZ = -5.05 + (vip ? 0.15 : 0);
    const TRX = 0.30, TRY = 1.42, TRZ = FZ - 0.36;
    const DZ = 1.72, DDZ = 0.43, zc0 = 1.26, zc1 = vip ? -1.4 : -1.1;
    const pax = vip ? [[0.45, 0.39, Math.PI], [-0.45, 0.39, Math.PI], [0.45, -0.91, 0], [-0.45, -0.91, 0]]
      : variant === "medical" ? [[-0.46, -0.64, 0]]
      : variant === "news" ? [[-0.40, -0.68, 0], [0.40, -0.68, 0]]
      : [[0.5, -0.68, 0], [0, -0.68, 0], [-0.5, -0.68, 0]];
    const paxSeats = pax.map(([x, z, face]) => ({ x: x, y: -0.08, z: z, face: face }));
    // The phone cabin is built separately. Do not bake and discard a
    // second set of moving parts when only the lining is needed.
    const exterior = _tierMode !== "int";
    const regions = [];
    // The liner must use the same cuts as the outer skin. Extending its
    // forward limit only halfway into a pane sealed the pilot's sightline.
    const W = KT.quadHole([[3.29, 0.18], [3.29, HP - 0.027], [2.23, HP - 0.027], [2.23, 0.14]], 0.14, 8);
    const chin = KT.roundRect(2.68, -0.66, 0.32, 0.286, 3, 22);
    const doorC = KT.roundRect(DZ, 0.02, DDZ, 0.76, 5, 48);
    const doorP = mirT(doorC);
    regions.push({ z0: 3.62, z1: 3.33, t0: -HP, t1: 3 * HP });
    regions.push({ z0: 3.33, z1: 2.18, t0: 0.09, t1: HP, hole: W, paneRings: 4 },
      { z0: 3.33, z1: 2.18, t0: HP, t1: Math.PI - 0.09, hole: mirT(W), paneRings: 4 });
    regions.push({ z0: 3.33, z1: 2.18, t0: Math.PI - 0.09, t1: Math.PI + 0.33 }, { z0: 3.33, z1: 2.18, t0: TAU - 0.33, t1: TAU + 0.09 });
    regions.push({ z0: 3.33, z1: 2.18, t0: Math.PI + 0.33, t1: 3 * HP, hole: mirT(chin), key: "belly" });
    regions.push({ z0: 3.33, z1: 2.18, t0: -HP, t1: -0.33, hole: chin, key: "belly" });
    // The glazing travels with the door. No pane remains across an open sill.
    regions.push({ z0: 2.18, z1: 1.26, t0: -0.80, t1: 0.84, hole: doorC, pane: false },
      { z0: 2.18, z1: 1.26, t0: Math.PI - 0.84, t1: Math.PI + 0.80, hole: doorP, pane: false });
    regions.push({ z0: 2.18, z1: 1.26, t0: 0.84, t1: Math.PI - 0.84 });
    regions.push({ z0: 2.18, z1: 1.26, t0: Math.PI + 0.80, t1: TAU - 0.80, key: "belly" });
    const winZ = vip ? [0.88, 0.02, -0.84] : [0.62, -0.26];
    const cabP = [], cabS = [];
    for (const z of winZ) {
      cabP.push({ zc: z, half: 0.45, hole: KT.roundRect(z, 0.28, 0.27, 0.26, 3.2, 24) });
      cabS.push({ zc: z, half: 0.45, hole: mirT(KT.roundRect(z, 0.28, 0.27, 0.26, 3.2, 24)) });
    }
    // Port boarding door. The two different window layouts have the
    // opening in different bays, clear of the VIP wheel sponson.
    const slideBay = cabP[vip ? 1 : 0], slideZ = slideBay.zc;
    const slideHalf = 0.394, slideLow = vip ? -0.209 : -0.694;
    const slide = KT.roundRect(slideZ, (slideLow + 0.73) / 2, slideHalf, (0.73 - slideLow) / 2, 6, 52);
    const slideFront = slideZ + slideHalf, slideRear = slideZ - slideHalf;
    for (const r of bandCells(zc0, zc1, -0.2, 0.8, cabP)) {
      if (r.hole === slideBay.hole) {
        regions.push({ ...r, t0: -0.8, hole: slide, pane: false });
      } else {
        regions.push(r, { z0: r.z0, z1: r.z1, t0: -0.8, t1: -0.2, key: "belly" });
      }
    }
    for (const r of bandCells(zc0, zc1, Math.PI - 0.8, Math.PI + 0.2, cabS)) regions.push(r);
    regions.push({ z0: zc0, z1: zc1, t0: 0.8, t1: Math.PI - 0.8 });
    regions.push({ z0: zc0, z1: zc1, t0: Math.PI + 0.2, t1: TAU - 0.8, key: "belly" });
    // boom: upper paint, lower belly colour split at the livery line
    regions.push({ z0: zc1, z1: -6.52, t0: SPLIT, t1: Math.PI - SPLIT });
    regions.push({ z0: zc1, z1: -6.52, t0: Math.PI - SPLIT, t1: TAU + SPLIT, key: "belly" });
    if (exterior) {
      yield* skinSteps(C, H, regions, Object.assign({ zone: [3.33, zc1] }, opts)); yield;
    } else {
      for (const q of regions) {
        if (q.z0 > 3.33 || q.z1 < zc1) continue;
        const inside = { ...opts, rings: 2, flip: true };
        C.put("int", "liner", q.hole ? KT.cell(H, q.z0, q.z1, q.t0, q.t1, q.hole, -opts.wall, inside)
          : KT.solidCell(H, q.z0, q.z1, q.t0, q.t1, -opts.wall, inside));
      }
    }
    if (exterior) {
      for (const shape of [W, mirT(W), chin, mirT(chin)]) C.put("near", "dark", KT.seam(H, shape, 0.005, 0.014));
      // cheat line
      for (const s of [1, -1]) {
        const th = s > 0 ? SPLIT : Math.PI - SPLIT;
        const stripes = s > 0 ? [[3.2, 2.18], [zc0, slideFront], [slideRear, -5.6]] : [[3.2, 2.18], [zc0, -5.6]];
        for (const [front, rear] of stripes) {
          C.put("all", "accent", KT.solidCell(H, front, rear, th - 0.05, th + 0.05, 0.009, { zStep: 0.23, tStep: 0.05 }));
        }
      }
      // The distant skin already fills each aperture. Bake the markings
      // and windows into those batches and retire the moving meshes once
      // the door hardware is subpixel. Only the structural shell casts.
      const addDoor = function (node, windowHole, z, half, th) {
        for (const m of node.children) {
          m.userData.lod = "near";
          m.castShadow = m.userData.mk === "paint";
        }
        C.movers.push(node);
        C.put("far", "glass", KT.pane(H, windowHole, 0.012, 2));
        C.put("far", "accent", KT.solidCell(H, z + half, z - half, th - 0.05, th + 0.05, 0.011, opts));
      };
      // cockpit doors: hinged at the forward edge, both sides
      for (const sd of [1, -1]) {
        yield; const hole = sd > 0 ? doorC : doorP;
        const Pd = parts();
        const win = KT.roundRect(DZ + 0.01, sd > 0 ? 0.32 : Math.PI - 0.32, 0.346, 0.326, 4, 30);
        doorLeaf(Pd, H, hole, win, opts.wall);
        Pd.put("dark", KT.seam(H, hole, 0.004, 0.012));
        const theta = sd > 0 ? SPLIT : Math.PI - SPLIT;
        Pd.put("accent", KT.solidCell(H, DZ + DDZ - 0.005, DZ - DDZ + 0.005, theta - 0.05, theta + 0.05, 0.009, { zStep: 0.17, tStep: 0.05 }));
        // Flush lever and hand recess on the aft edge, fixed to the moving leaf.
        const p = H.at(1.53, sd > 0 ? -0.08 : Math.PI + 0.08, 0.012);
        Pd.put("dark", KT.xf(new THREE.BoxGeometry(0.032, 0.047, 0.17), p[0], p[1], p[2]));
        Pd.put("liner", KT.xf(new THREE.BoxGeometry(0.032, 0.016, 0.145), p[0] + sd * 0.013, p[1] + 0.017, p[2]));
        const hp = H.at(DZ + DDZ, sd > 0 ? 0 : Math.PI, 0);
        const lp = {};
        for (const kk in Pd.p) lp[kk] = Pd.p[kk].map(function (g) { return g.translate(-hp[0], -hp[1], -hp[2]); });
        const g = moverGroup("af:door:" + (sd > 0 ? "L" : "R"), lp, { swing: sd });
        g.position.set(hp[0], hp[1], hp[2]);
        addDoor(g, win, DZ, DDZ, theta);
        C.meta.doors[sd > 0 ? "L" : "R"] = { kind: "car", z: DZ, side: sd, skinX: hp[0], sillY: -0.45, w: 2 * DDZ, h: 1.27 };
      }
      yield;
      {
        const Pd = parts();
        doorLeaf(Pd, H, slide, slideBay.hole, opts.wall);
        Pd.put("liner", KT.reveal(H, slide, -0.003, -opts.wall));
        Pd.put("dark", KT.seam(H, slide, 0.009, 0.013));
        Pd.put("accent", KT.solidCell(H, slideFront, slideRear, SPLIT - 0.05, SPLIT + 0.05, 0.009, opts));
        const edge = H.at(slideZ + 0.265, -0.089, 0.02);
        Pd.put("dark", KT.xf(new THREE.BoxGeometry(0.033, 0.143, 0.042), edge[0], edge[1], edge[2]));
        addDoor(moverGroup("af:door:PAX", Pd.p), slideBay.hole, slideZ, slideHalf, SPLIT);
        C.meta.doors.PAX = { kind: "slide", z: slideZ, travel: 0.824, skinX: H.at(slideZ, 0)[0], sillY: H.at(slideZ, slideLow)[1] };
        C.put("all", "dark", KT.line(H, [[slideFront, 0.83], [slideRear - 0.79, 0.83]], 0.018, 0.018));
        for (const h of [...cabP, ...cabS]) if (h !== slideBay) C.put("near", "dark", KT.seam(H, h.hole, 0.005, 0.015));
        for (const side of [-1, 1]) {
          const pad = H.at(-1.188, side > 0 ? 0.14 : Math.PI - 0.14, 0.02);
          if (variant === "medical") {
            // Six-point rescue star formed from three bands on the skin.
            for (let k = 0; k < 3; k++) {
              const g = KT.grid(2, 7, (u, v) => {
                const a = k * Math.PI / 3, dz = 0.11 * (u - 0.5), dy = 0.5 * (v - 0.5);
                const z = pad[2] + dz * Math.cos(a) - dy * Math.sin(a);
                const y = pad[1] + dy * Math.cos(a) + dz * Math.sin(a);
                return [side * (H.halfWidthAt(z, y) + 0.011 + 0.002 * k), y, z];
              }, () => [0, 0, pad[2]]);
              C.put("near", "belly", g);
            }
          } else if (variant === "police" || variant === "news") {
            const stripe = KT.quadHole([[-0.835, 0.40], [-1.2, 0.40], [-1.49, 0.01], [-1.115, 0.01]], 0.05, 3);
            C.put("near", "accent", KT.pane(H, side > 0 ? stripe : mirT(stripe), 0.014, 4));
          }
        }
      }
      yield;
      // engine deck (doghouse), intakes, exhausts, mast
      const DH = KT.body([[1.25, 1.02, 0.02, 0.02, 0.02, 2.2], [1.05, 1.06, 0.42, 0.30, 0.20, 2.6], [0.30, 1.10, 0.62, 0.42, 0.24, 3.2],
        [-0.90, 1.10, 0.62, 0.40, 0.24, 3.2], [-1.80 - (vip ? 0.4 : 0), 1.02, 0.44, 0.28, 0.20, 2.8], [-2.40 - (vip ? 0.45 : 0), 0.90, 0.08, 0.08, 0.08, 2.2]]);
      C.put("all", "paint", KT.patch(DH, 1.25, -2.40 - (vip ? 0.45 : 0), -0.25, Math.PI + 0.25, 0, 30, 18));
      for (const s of [1, -1]) {
        C.put("all", "inlet", KT.pane(DH, KT.roundRect(0.62, s > 0 ? 0.35 : Math.PI - 0.35, 0.26, 0.30, 3, 20), 0.01, 2));
        const ex = new THREE.CylinderGeometry(0.13, 0.16, 0.5, 14, 1, true);
        C.put("all", "dark", KT.xf(ex, s * 0.52, 1.20, -1.55 - (vip ? 0.4 : 0), HP + 0.25, 0, -s * 0.55));
      }
      C.put("all", "paint", KT.xf(new THREE.SphereGeometry(0.42, 18, 10, 0, TAU, 0, HP), 0, 1.40, 0.05, 0, 0, 0, 1, 0.55, 1.15));
      C.put("all", "dark", KT.xf(new THREE.CylinderGeometry(0.11, 0.14, HUBY - 1.40, 12), 0, (HUBY + 1.40) / 2, 0.05));
      C.put("all", "metal", KT.xf(new THREE.CylinderGeometry(0.30, 0.30, 0.06, 20), 0, 1.66, 0.05));
      yield;
      // tail: fin, ventral fin, stabiliser with end plates, tail-rotor gearbox
      C.put("all", "accent", plate([{ o: [0, 0.78, FZ + 0.05], c: 1.05, t: 0.15 }, { o: [0, 1.35, FZ - 0.28], c: 0.82, t: 0.12 }, { o: [0, 1.92, FZ - 0.58], c: 0.56, t: 0.08 }], [0, 0, 1], [1, 0, 0]));
      C.put("all", "belly", plate([{ o: [0, 0.62, FZ + 0.1], c: 0.7, t: 0.1 }, { o: [0, 0.18, FZ - 0.12], c: 0.42, t: 0.07 }], [0, 0, 1], [1, 0, 0]));
      C.put("all", "dark", KT.tube([[0, 0.24, FZ + 0.05], [0, 0.04, FZ - 0.15], [0, 0.05, FZ - 0.45]], 0.028, 10));
      C.put("all", "paint", plate([{ o: [-1.12, 0.70, SZ], c: 0.46, t: 0.06 }, { o: [0, 0.70, SZ + 0.04], c: 0.60, t: 0.09 }, { o: [1.12, 0.70, SZ], c: 0.46, t: 0.06 }], [0, 0, 1], [0, 1, 0]));
      for (const s of [1, -1]) C.put("all", "accent", plate([{ o: [s * 1.13, 0.55, SZ - 0.04], c: 0.34, t: 0.04 }, { o: [s * 1.13, 0.94, SZ - 0.12], c: 0.26, t: 0.03 }], [0, 0, 1], [1, 0, 0]));
      C.put("all", "paint", KT.xf(new THREE.SphereGeometry(0.16, 14, 10), 0.07, TRY, TRZ, 0, 0, 0, 1, 1, 1.3));
      C.put("all", "metal", KT.xf(new THREE.CylinderGeometry(0.065, 0.065, 0.18, 10), 0.225, TRY, TRZ, 0, 0, HP));
      yield;
      // landing gear: skids or the VIP's wheels in sponsons
      if (!wheels) {
        const SY = -1.02, SX = 1.02;
        for (const s of [1, -1]) {
          C.put("all", "dark", KT.tube([[s * SX, SY + 0.02, -1.55], [s * SX, SY, -0.8], [s * SX, SY, 1.2], [s * SX, SY + 0.05, 1.85], [s * SX * 0.98, SY + 0.28, 2.2]], 0.055, 30, 8));
          C.put("all", "dark", KT.xf(new THREE.SphereGeometry(0.055, 10, 8), s * SX, SY + 0.02, -1.55));
        }
        for (const cz of [1.05, -0.95]) C.put("all", "metal", KT.tube([[-SX, SY, cz], [-0.99, -0.72, cz], [-0.74, -0.51, cz], [0, -0.55, cz], [0.74, -0.51, cz], [0.99, -0.72, cz], [SX, SY, cz]], 0.06, 36, 8));
      } else {
        // gearLeg works from y=0 on the runway. This airframe instead
        // revolves about a point just over a metre above its tyre contacts.
        const leg = spec => {
          const drop = 1.085;
          const g = gearLeg(C, { ...spec, top: spec.top + drop });
          g.position.y -= drop;
        };
        for (const s of [1, -1]) {
          const SP = KT.body([[0.95, -0.32, 0.02, 0.02, 0.02, 2.2], [0.70, -0.30, 0.20, 0.20, 0.22, 2.6], [-0.10, -0.26, 0.26, 0.26, 0.28, 3.0], [-1.10, -0.20, 0.22, 0.22, 0.22, 2.8], [-1.60, -0.12, 0.02, 0.02, 0.02, 2.2]], s * 1.08);
          C.put("all", "belly", KT.patch(SP, 0.95, -1.60, -HP, 3 * HP, 0, 26, 18));
          leg({ id: s > 0 ? "MP" : "MS", x: s * 1.08, z: -0.30, top: -0.4, r: 0.255, w: 0.17, n: 1, wheelSide: s, axis: "x", up: 1.5, strutR: 0.06, fixed: false });
        }
        leg({ id: "N", x: 0, z: 2.55, top: -0.32, r: 0.19, w: 0.12, n: 2, track: 0.2, axis: "x", up: -1.5, strutR: 0.05 });
      }
      yield;
      // role equipment
      if (variant === "police") {
        // searchlight on the starboard skid mount + a stabilised camera ball under the chin
        // the searchlight hangs on a gimbal under the belly centre (the beam
        // police.js casts starts here)
        C.put("all", "dark", KT.xf(new THREE.CylinderGeometry(0.12, 0.18, 0.13, 12), 0, -0.646, 0.1));
        C.put("all", "dark", KT.xf(new THREE.CylinderGeometry(0.2, 0.24, 0.3, 16), 0, -0.78, 0.1));
        C.put("all", "land", KT.xf(new THREE.CircleGeometry(0.19, 16).rotateX(HP), 0, -0.935, 0.1));
        C.put("all", "dark", KT.xf(new THREE.SphereGeometry(0.22, 16, 12), 0, -0.52, 3.0));
        C.put("all", "glass", KT.xf(new THREE.CircleGeometry(0.08, 12), 0, -0.52, 3.215));
        C.put("all", "dark", KT.xf(KT.rbox(0.5, 0.14, 0.22, 0.05, 2), 0.95, -0.35, 1.2));        // loudspeaker
      } else if (variant === "news") {
        C.put("all", "metal", KT.xf(new THREE.SphereGeometry(0.28, 18, 12), 0, -0.55, 3.05));
        C.put("all", "glass", KT.xf(new THREE.CircleGeometry(0.11, 14), 0, -0.55, 3.325));
        C.put("all", "dark", KT.xf(new THREE.CylinderGeometry(0.06, 0.08, 0.2, 10), 0, -0.36, 3.05));
        C.put("all", "dark", KT.tube([[0.3, 1.2, -0.5], [0.3, 1.45, -0.7]], 0.02, 4, 6));      // microwave link mast
      } else if (variant === "medical") {
        C.put("all", "metal", KT.xf(KT.rbox(0.26, 0.22, 0.52, 0.04, 1), -1.27, 0.96, 0.1));
        C.put("all", "dark", KT.tube([[-0.68, 1.095, 0.35], [-1.29, 1.04, 0.35], [-1.29, 1.04, -0.15], [-0.68, 1.095, -0.15]], 0.04, 8, 6));
        C.put("near", "dark", KT.tube([[-1.29, 0.90, 0.1], [-1.29, 0.67, 0.1], [-1.34, 0.65, 0.1], [-1.36, 0.70, 0.1]], 0.017, 9, 6));
      }
    }
    yield;
    if (_tierMode !== "ext") {
      helicopterCabin(C, H, variant, zc1, pax); yield;
      // overhead console between the pilots, under the roof behind the windscreen
      C.put("int", "panel", KT.xf(KT.rbox(0.34, 0.07, 0.55, 0.02, 1), 0, 1.03, 1.75));
      for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) C.put("int", "shell", KT.xf(new THREE.BoxGeometry(0.035, 0.02, 0.04), -0.105 + c * 0.07, 0.99, 1.9 - r * 0.15));
      // the flight deck. The "deck" bucket is what cockpit.js hides while you
      // fly (it draws its own live panel, cyclic, collective and pedals). Before:
      // one tilted box for a panel with its screens facing the nose, one box for
      // a console, and nothing to fly with.
      const D = parts();
      const TL = 0.35, PZ = 2.6, PY = 0.16, PDp = 0.1;
      // panel-local -> deck: x across, y up the face, `out` metres toward the crew
      const onP = function (g, x, y, out) { g.translate(x, y, -PDp / 2 - out); g.rotateX(TL); g.translate(0, PY, PZ); return g; };
      D.put("panel", onP(KT.rbox(1.2, 0.34, PDp, 0.03, 2), 0, 0, -PDp / 2));
      for (const x of [0.42, 0.15, -0.15, -0.42]) {
        D.put("dark", onP(new THREE.BoxGeometry(0.21, 0.19, 0.02), x, 0.02, 0.01));
        D.put("off", onP(new THREE.PlaneGeometry(0.17, 0.15).rotateY(Math.PI), x, 0.02, 0.021));
        for (let k = 0; k < 3; k++) D.put("shell", onP(new THREE.BoxGeometry(0.02, 0.014, 0.016), x - 0.05 + k * 0.05, -0.115, 0.008));
      }
      D.put("dark", KT.xf(KT.rbox(1.24, 0.06, 0.26, 0.025, 2), 0, PY + 0.19, PZ + 0.02));
      // centre console from the panel down to the floor, radios on its top
      D.put("panel", KT.xf(KT.rbox(0.22, 0.5, 0.63, 0.03, 2), 0, -0.25, 2.235));
      for (const z of [2.42, 2.2]) {
        D.put("off", KT.xf(new THREE.PlaneGeometry(0.14, 0.07), 0, 0.006, z, -HP));
        for (const x of [-0.06, 0.06]) D.put("shell", KT.xf(new THREE.CylinderGeometry(0.012, 0.012, 0.02, 8), x, 0.01, z - 0.07));
      }
      for (const s of [1, -1]) {
        const x = s * 0.42;
        // cyclic: a stick between the knees
        D.put("dark", KT.xf(new THREE.CylinderGeometry(0.05, 0.07, 0.06, 12), x, -0.45, 2.06));
        D.put("dark", KT.tube([[x, -0.43, 2.06], [x, -0.15, 2.02], [x, 0.02, 1.96]], 0.016, 6, 6));
        D.put("dark", KT.xf(KT.rbox(0.04, 0.12, 0.045, 0.015, 2), x, 0.08, 1.95, -0.15));
        D.put("shell", KT.xf(new THREE.BoxGeometry(0.018, 0.012, 0.018), x, 0.145, 1.955));
        // collective: a lever along the pilot's left side with its twist grip
        const xc = x + 0.29;
        D.put("dark", KT.xf(KT.rbox(0.07, 0.1, 0.12, 0.02, 1), xc, -0.42, 1.28));
        D.put("dark", KT.tube([[xc, -0.4, 1.28], [xc, -0.27, 1.6], [xc, -0.21, 1.76]], 0.018, 6, 6));
        D.put("panel", KT.xf(new THREE.CylinderGeometry(0.026, 0.026, 0.13, 10), xc, -0.185, 1.82, 1.2));
        // pedals
        for (const q of [-1, 1]) {
          const px = x + q * 0.1;
          D.put("dark", KT.xf(KT.rbox(0.07, 0.16, 0.025, 0.01, 1), px, -0.36, 2.48, 0.45));
          D.put("dark", KT.tube([[px, -0.3, 2.51], [px, -0.04, 2.62]], 0.012, 2, 5));
        }
      }
      for (const kk in D.p) for (const g of D.p[kk]) C.put("deck", kk, g);
      yield;
    }
    if (exterior) {
      // rotor: two bars 90 degrees apart (four blades), tail rotor on the port side
      const bladeSt = function () {
        const st = [];
        for (let i = 0; i <= 8; i++) {
          const x = 0.42 + (Rr - 0.42) * i / 8, t = i / 8, tip = t > 0.9 ? (t - 0.9) / 0.1 : 0;
          st.push({ le: [x, -0.07 * t * t - 0.02 * tip, 0.19 * (1 - 0.25 * tip) - 0.04 * tip], c: 0.38 * (1 - 0.25 * tip), t: 0.14 * (1 - 0.35 * t) });
        }
        return st;
      };
      const bar = function (name, withHub) {
        const Pb = parts();
        for (const s of [1, -1]) {
          const b = KT.wing(bladeSt(), { M: 12, up: [0, 1, 0] }); if (s < 0) b.rotateY(Math.PI);
          Pb.put("blade", b);
          // High visibility tip caps and the pitch links at the mast rotate
          // with each independent pair.
          Pb.put("liner", KT.xf(new THREE.BoxGeometry(0.182, 0.039, 0.298), s * (Rr - 0.096), -0.084, -s * 0.034, 0, 0, -s * 0.061));
          Pb.put("blade", KT.tube([[s * 0.16, -0.19, 0], [s * 0.42, -0.01, 0.046]], 0.022, 2, 6));
          Pb.put("blade", KT.xf(new THREE.CylinderGeometry(0.07, 0.085, 0.5, 10), s * 0.36, 0, 0, 0, 0, HP));
        }
        if (withHub) {
          Pb.put("blade", KT.xf(new THREE.CylinderGeometry(0.195, 0.173, 0.067, 10), 0, -0.188, 0));
          Pb.put("blade", new THREE.CylinderGeometry(0.30, 0.30, 0.09, 4).rotateY(Math.PI / 4));
          Pb.put("blade", KT.xf(new THREE.CylinderGeometry(0.12, 0.18, 0.18, 14), 0, 0.12, 0));
        }
        const g = moverGroup(name, Pb.p, { spin: "y" });
        for (const mesh of g.children) if (mesh.userData.mk === "liner") {
          mesh.userData.lod = "near"; mesh.castShadow = false;
        }
        g.position.set(0, HUBY, 0.05);
        return g;
      };
      yield; const r1 = bar("af:rotor:0", true); yield; const r2 = bar("af:rotor:1", false);
      r2.rotation.y = HP;
      const disc = new THREE.Mesh(new THREE.CircleGeometry(Rr, 48), mats().paint);
      disc.rotation.x = -HP; disc.position.set(0, HUBY, 0.05); disc.name = "af:rotorDisc"; disc.userData.mk = "blur";
      const tbar = function (name) {
        const Pb = parts();
        for (const s of [1, -1]) Pb.put("blade", plate([{ o: [0, s * 0.10, 0], c: 0.17, t: 0.03 }, { o: [0, s * 0.80, 0], c: 0.12, t: 0.02 }], [0, 0, 1], [1, 0, 0]));
        Pb.put("blade", KT.xf(new THREE.BoxGeometry(0.048, 0.29, 0.062), 0, 0, 0));
        const g = moverGroup(name, Pb.p, { spin: "x" });
        g.position.set(TRX, TRY, TRZ);
        return g;
      };
      const t1 = tbar("af:trotor:0"), t2 = tbar("af:trotor:1"); t2.rotation.x = HP;
      C.put("all", "dark", KT.xf(new THREE.CylinderGeometry(0.092, 0.092, 0.092, 12), TRX, TRY, TRZ, 0, 0, HP));
      C.movers.push(r1, r2, disc, t1, t2);
      // lights: port red (+X), starboard green, white tail, beacons, strobes
      lights(C, {
        navR: [[1.12, 0.75, SZ]], navG: [[-1.12, 0.75, SZ]],
        navW: [[0, 1.0, -6.5]], beacon: [[0, 1.3, -2.2 - (vip ? 0.45 : 0)], [0, -0.78, 0.2]], strobe: [[0, 1.95, FZ - 0.6], [1.13, 0.95, SZ - 0.1], [-1.13, 0.95, SZ - 0.1]],
        land: [[0.19, -0.60, 2.41], [-0.19, -0.60, 2.41]],
      });
    }
    yield;
    const out = yield* C.finishSteps();
    out.meta.body = H;
    out.meta.heli = { hubY: HUBY, R: Rr, vip: vip, wheels: wheels };
    out.meta.cabin = { floorY: -0.5, seats: paxSeats, litter: variant === "medical" ? { x: 0.375, top: -0.087, z: -0.05, monitor: { x: 0.22, y: 0.52, z: zc1 + 0.143, w: 0.335, h: 0.222 } } : null, pilots: [{ x: -0.42, z: 1.55, id: "seat-captain", job: "pilot" }, { x: 0.42, z: 1.55, id: "seat-firstofficer", job: "co-pilot" }], cushion: 0.42, pilotCushion: 0.42 };
    out.meta.dims = { family: "light twin helicopter", length: 10.14 + 0.45, span: Rr * 2, height: 3.0, fuselage: 2.2 };
    return out;
  }

  // ---------------------------------------------------------------------------
  //  TEMPLATE CACHE, INSTANCES, RIG
  // ---------------------------------------------------------------------------
  const CACHE = new Map();
  /* AN AIRLINER A PIECE AT A TIME. The first one of its kind was 94 to 157 ms in one frame of a phone's drive past the airfield.
     -> a generator; when it ends the template is there and an instance of it costs a clone. (The tier it is made for is this
     file's own switch, so it is set again for every piece: somebody else may build in between.) */
  let _steps = false;
  const HELI = {};                                 // (its liveries' fittings are cut with it: "heli-police" is a type of its own)
  for (const v in HELI_PAINT) HELI["heli-" + v] = function () { return _steps ? heliSteps(v) : drain(heliSteps(v)); };
  const maker = function (id) { return TYPES[id] || HELI[id]; };
  function keep(id, t) {
    t.template.traverse(function (o) { if (o.geometry) o.geometry._shared = true; });
    if (t.meta && t.meta.body) t.meta.body.built();
    CACHE.set(id, t);
  }
  function* templateSteps(id) {
    if (CACHE.has(id) || !maker(id)) return;
    const lazyInt = CBZ.deviceClass === "phone", t = yield* partSteps(id, lazyInt ? "ext" : "all", function () { return CACHE.has(id); });
    if (!t || CACHE.has(id)) return;                // (somebody could not wait and made it whole)
    t.hasInt = !lazyInt;
    keep(id, t);
  }
  function* partSteps(id, mode, off) {
    let it = null;
    for (;;) {
      const p0 = _tierMode, s0 = _steps; let r;
      _tierMode = mode;
      try {
        if (!it) { _steps = true; const q = maker(id)(); _steps = s0; if (q && q.next) it = q; else return q; }
        r = it.next();
      } finally { _tierMode = p0; _steps = s0; }
      if (r.done) return r.value;
      yield;
      if (off && off()) return null;
    }
  }
  // which flight class playeraircraft.js flies each type as
  const FLIGHT_KIND = { narrowbody: "airliner", widebody: "airliner", bizjet: "privatejet", turboprop: "turboprop", single: "prop" };
  function buildTemplate(id, mode) {
    const prev = _tierMode;
    _tierMode = mode || "all";
    try {
      if (maker(id)) return maker(id)();
      throw new Error("airframes: unknown type " + id);
    } finally {
      _tierMode = prev;
    }
  }
  function template(id) {
    let t = CACHE.get(id);
    if (!t) {
      const lazyInt = CBZ.deviceClass === "phone";
      t = buildTemplate(id, lazyInt ? "ext" : "all");
      t.hasInt = !lazyInt;
      keep(id, t);
    }
    return t;
  }
  function ensureInterior(id) {
    const T = CACHE.get(id);
    if (!T || T.hasInt) return;
    T.hasInt = true;
    // (its seats and its flight deck a piece a frame, while he walks up to it)
    if (CBZ.farStand && !CBZ.cardUp && CBZ.game && CBZ.game.state === "playing" && maker(id))
      CBZ.farStand.later((function* () { const part = yield* partSteps(id, "int"); yield; if (part && CACHE.get(id) === T) fitInterior(id, T, part); })());
    else fitInterior(id, T, buildTemplate(id, "int"));
  }
  function fitInterior(id, T, part) {
    const M = mats();
    const added = [];
    while (part.template.children.length) {
      const ch = part.template.children[0];
      ch.traverse(function (o) { if (o.geometry) o.geometry._shared = true; });
      T.template.add(ch);
      added.push(ch);
    }
    if (!added.length) return;
    _live.forEach(function (rig) {
      if (rig.id !== id || !rig.inner) return;
      for (let i = 0; i < added.length; i++) {
        const cl = added[i].clone(true);
        cl.traverse(function (o) {
          if (o.isMesh) {
            const k = o.userData.mk;
            o.material = M[k] || M.paint;
            if (o.userData.lod === "int") {
              o.visible = !!rig.lodInt;
              rig.int.push(o);
            }
          }
          if (o.name === "af:deck") {
            rig.deck = o;
            o.visible = !!rig.lodInt && !rig.deckHidden;
          }
        });
        rig.inner.add(cl);
      }
    });
  }
  const _live = new Set();
  // build(type, opts) -> THREE.Group
  //   opts.livery   colour or {accent, accent2, belly, body}
  //   opts.noseX    wrap so the nose points down local +X (airport convention)
  //   opts.variant  helicopter variant
  function build(type, opts) {
    opts = opts || {};
    const id = type === "heli" ? "heli-" + (opts.variant || "civil") : type;
    const T = template(id);
    const colours = opts.livery != null ? opts.livery : (type === "heli" ? HELI_PAINT[opts.variant || "civil"] : null);
    const lv = livery(colours);
    const M = mats();
    const inner = T.template.clone(true);
    const rig = { id: id, type: type, meta: T.meta, gear: [], gdoors: [], surf: [], props: [], fans: [], rotors: [], trotors: [],
      doors: {}, strobe: null, beacon: null, land: null, deck: null, blur: [], near: [], far: [], int: [], disc: null,
      state: { gear: 1, t: Math.random() * 10, lastRoll: 0, lastPitch: 0, lastHdg: 0, spin: 0, ail: 0, elev: 0, rud: 0, flap: 0 }, lod: -1 };
    const bodyMat = lv.body != null ? livMat(lv.body) : M.paint;
    inner.traverse(function (o) {
      if (o.isMesh) {
        const k = o.userData.mk;
        if (k === "accent") o.material = livMat(lv.accent);
        else if (k === "accent2") o.material = livMat(lv.accent2);
        else if (k === "belly") o.material = livMat(lv.belly);
        else if (k === "paint") o.material = bodyMat;
        else if (k === "blur") { o.material = blurMat(); rig.blur.push(o); }
        else o.material = M[k] || M.paint;
        const lod = o.userData.lod;
        if (lod === "near") rig.near.push(o); else if (lod === "far") rig.far.push(o); else if (lod === "int") rig.int.push(o);
        if (lod === "far") o.visible = false;
        if (k === "strobe" || k === "beacon" || k === "land" || k === "navR" || k === "navG" || k === "navW") o.castShadow = false;
      }
      const n = o.name || "";
      if (n.indexOf("af:gear:") === 0) rig.gear.push(o);
      else if (n.indexOf("af:gdoor:") === 0) rig.gdoors.push(o);
      else if (n.indexOf("af:surf:") === 0) rig.surf.push(o);
      else if (n.indexOf("af:prop:") === 0) rig.props.push(o);
      else if (n.indexOf("af:fan:") === 0) rig.fans.push(o);
      else if (n.indexOf("af:rotor:") === 0) rig.rotors.push(o);
      else if (n.indexOf("af:trotor:") === 0) rig.trotors.push(o);
      else if (n === "af:rotorDisc") { rig.disc = o; o.material.color.setHex(0xa9b1b8); }
      else if (n === "af:strobe") rig.strobe = o;
      else if (n === "af:beacon") rig.beacon = o;
      else if (n === "af:land") rig.land = o;
      else if (n === "af:deck") rig.deck = o;
      else if (n === "af:cdoor") rig.cdoor = o;
      else if (n.indexOf("af:door:") === 0) rig.doors[n.slice(8)] = { node: o, t: 0, spec: T.meta.doors[n.slice(8)] };
    });
    rig.surf.forEach(function (s) { s.userData._q0 = new THREE.Quaternion().fromArray(s.userData.q0); s.userData._p0 = new THREE.Vector3().fromArray(s.userData.p0); });
    rig.gdoors.forEach(function (s) { s.userData._q0 = new THREE.Quaternion().fromArray(s.userData.q0); });
    if (rig.strobe) rig.strobe.visible = false;
    if (rig.beacon) rig.beacon.visible = false;
    if (rig.land) rig.land.visible = false;
    let root = inner;
    if (opts.noseX) {
      root = new THREE.Group();
      inner.rotation.y = HP;
      root.add(inner);
      rig.noseX = true;
    }
    rig.inner = inner;
    root.name = "airframe:" + id;
    root.userData.airframe = rig.id;
    if (colours != null) root.userData.livery = colours;
    Object.defineProperty(root.userData, "_af", { value: rig, enumerable: false, writable: true, configurable: true });
    root.userData.aircraftDims = Object.assign({}, T.meta.dims);
    root.userData.flightKind = FLIGHT_KIND[type] || null;
    // every airframe models its own flight deck (cockpit.js dresses only the
    // live instruments over it)
    root.userData.flightDeck = true;
    rig.root = root;
    // the crew seats, in the shape cockpit.js's eye solver and npclife read
    // (city/island_airport.js replaces this with the full cabin record)
    const cs = cabinSpec(root);
    if (cs) {
      root.userData.cabin = { flightDeck: true, floorTop: cs.floorTop, seats: cs.pilots.map(function (p) {
        return { id: p.id, job: p.job, role: "pilot", kind: "cockpit-seat", cockpit: true, x: p.x, y: p.y, z: p.z, heading: p.heading,
          cushionH: cs.pilotCushion, floorBelow: cs.pilotCushion, reservedForNpc: false, occupant: null };
      }) };
    }
    // publish the parts the rest of the game already speaks to
    if (type === "heli") {
      root.userData.belly = 1.085;
      root.userData.cockpit = { eye: { x: -.42, y: .69, z: 1.62 } };
      root.userData.rotor = rig.rotors[0]; root.userData.rotor2 = rig.rotors[1];
      root.userData.trotor = rig.trotors[0]; root.userData.trotor2 = rig.trotors[1];
      root.userData.rotorDisc = rig.disc;
    }
    _live.add(rig);
    if (CBZ.carLod && CBZ.carLod.watch) CBZ.carLod.watch(root);
    return root;
  }
  function rigOf(grp) { return grp && grp.userData ? grp.userData._af || null : null; }
  // Z-nose local → the root's frame (identity, or the airport's nose-+X turn)
  function toRoot(rig, x, y, z) { return rig && rig.noseX ? { x: z, y: y, z: -x } : { x: x, y: y, z: z }; }

  // ---------------------------------------------------------------------------
  //  ANIMATION
  // ---------------------------------------------------------------------------
  const _q = new THREE.Quaternion(), _ax = new THREE.Vector3(1, 0, 0);
  function poseSurface(s, a) {
    const u = s.userData;
    _q.setFromAxisAngle(_ax, a * (u.sgn || 1));
    s.quaternion.copy(u._q0).multiply(_q);
    if (u.fowler) {
      const f = Math.max(0, a / (u.max || 1)) * u.fowler;
      s.position.copy(u._p0);
      const v = new THREE.Vector3(u.aft[0], u.aft[1], u.aft[2]).applyQuaternion(u._q0);
      s.position.addScaledVector(v, f);
    }
  }
  function poseGear(rig, t) {
    // t: 1 = down and locked, 0 = up
    const e = t * t * (3 - 2 * t);
    for (const g of rig.gear) {
      if (g.userData.fixed) continue;
      const a = (1 - e) * (g.userData.up || 0);
      if (g.userData.axis === "x") g.rotation.set(a, 0, 0); else g.rotation.set(0, 0, a);
      g.visible = t > 0.02;
    }
    for (const d of rig.gdoors) {
      // doors open in the middle of the cycle and stay open with the gear down
      const o = d.userData.open * Math.min(1, t * 3);
      _q.setFromAxisAngle(_ax, o);
      d.quaternion.copy(d.userData._q0).multiply(_q);
    }
  }
  // s: {gear 0..1 target, ail -1..1, elev -1..1, rud -1..1, flap 0..1, power 0..1,
  //     lights: "off" | "nav" | "on", landing: bool, running: bool}
  function animate(grp, s, dt) {
    const rig = rigOf(grp);
    if (!rig) return false;
    const st = rig.state;
    st.t += dt;
    // gear
    if (s.gear != null) {
      const tgt = s.gear ? 1 : 0;
      if (st.gear !== tgt) { st.gear += Math.sign(tgt - st.gear) * Math.min(Math.abs(tgt - st.gear), dt / 7); poseGear(rig, st.gear); }
    }
    // control surfaces ease toward command
    const ease = Math.min(1, dt * 6);
    st.ail += ((s.ail || 0) - st.ail) * ease;
    st.elev += ((s.elev || 0) - st.elev) * ease;
    st.rud += ((s.rud || 0) - st.rud) * ease;
    st.flap += ((s.flap || 0) - st.flap) * Math.min(1, dt * 0.8);
    for (const q of rig.surf) {
      const u = q.userData;
      let a = 0;
      if (u.kind === "aileron") a = st.ail * u.max * (u.side || 1);
      else if (u.kind === "elevator") a = -st.elev * u.max;
      else if (u.kind === "rudder") a = st.rud * u.max;
      else if (u.kind === "flap") a = st.flap * u.max;
      poseSurface(q, a);
    }
    // props, fans and rotors spin with power; blur discs take over the blades
    const power = s.power || 0;
    st.spin += dt * (s.turn != null ? 66 * s.turn : s.running === false ? 0 : (6 + 60 * power));      // (turn: what the engine really does, 0..1)
    const blurA = s.running === false ? 0 : clamp((power - 0.08) * 1.6, 0, 0.42);
    for (let i = 0; i < rig.props.length; i++) {
      rig.props[i].rotation.z = st.spin * (i % 2 ? -1 : 1);
      rig.props[i].visible = blurA < 0.36;
    }
    for (const f of rig.fans) f.rotation.z = st.spin * 1.4;
    for (const b of rig.blur) if (b !== rig.disc) b.material.opacity += (blurA - b.material.opacity) * Math.min(1, dt * 3);
    if (rig.rotors.length && s.rotor !== false) {
      const rr = s.rotor != null ? s.rotor : (s.running === false ? 0 : 0.6 + power);
      st.rspin = (st.rspin || 0) + dt * rr * 28;
      rig.rotors[0].rotation.y = st.rspin; if (rig.rotors[1]) rig.rotors[1].rotation.y = st.rspin + HP;
      for (let i = 0; i < rig.trotors.length; i++) rig.trotors[i].rotation.x = st.rspin * 5.6 + i * HP;
      if (rig.disc) rig.disc.material.opacity += (clamp((rr - 0.3) * 0.12, 0, CBZ.ROTOR_HAZE) - rig.disc.material.opacity) * Math.min(1, dt * 4);
    }
    // lights: beacon with engines running, strobes airborne, landing lights low
    const L = s.lights || "nav";
    if (rig.beacon) rig.beacon.visible = L !== "off" && s.running !== false && (st.t % 1.1) < 0.12;
    if (rig.strobe) { const p = st.t % 1.25; rig.strobe.visible = L === "on" && (p < 0.05 || (p > 0.14 && p < 0.19)); }
    if (rig.land) rig.land.visible = !!s.landing;
    return true;
  }
  // doors: t 0 shut .. 1 open
  function poseDoor(grp, id, t) {
    const rig = rigOf(grp); if (!rig) return;
    const d = rig.doors[id || "L1"] || rig.doors.L || rig.doors[Object.keys(rig.doors)[0]];
    if (!d) return;
    d.t = t;
    const sp = d.spec || {}, n = d.node;
    const e = t * t * (3 - 2 * t);
    if (sp.kind === "plug") {
      // push out and up, then swing forward on the arm keeping the leaf parallel
      const a = -Math.max(0, (e - 0.12) / 0.88) * 2.83;
      n.rotation.y = a;
      const leaf = n.children[0];
      if (leaf) { leaf.rotation.y = -a; leaf.position.set(-0.25 + Math.min(1, e / 0.12) * 0.075, Math.min(1, e / 0.12) * 0.05, -sp.w / 2 - 0.06); }
    } else if (sp.kind === "airstair") {
      n.rotation.z = -e * Math.abs(sp.open || 2.3) * (sp.side || 1);
    } else if (sp.kind === "slide") {
      n.position.x = Math.min(1, e / 0.16) * 0.115;
      n.position.z = -Math.max(0, (e - 0.16) / 0.84) * sp.travel;
    } else if (sp.kind === "car") {
      n.rotation.y = -e * 1.15 * (sp.side || 1);
    }
  }
  function poseCockpitDoor(grp, t) {
    const rig = rigOf(grp); if (!rig || !rig.cdoor) return;
    const e = t * t * (3 - 2 * t);
    rig.cdoor.rotation.y = -e * 1.7;
  }

  // ---------------------------------------------------------------------------
  //  LOD — interior and perforated skin by camera distance, hysteresis
  // ---------------------------------------------------------------------------
  const _cv = new THREE.Vector3(), _gv = new THREE.Vector3();
  let _lodAcc = 0;
  function lodTick(dt, camPos) {
    _lodAcc += dt;
    if (_lodAcc < 0.2) return;
    _lodAcc = 0;
    const cam = camPos || (CBZ.camera && CBZ.camera.position);
    if (!cam) return;
    _cv.copy(cam);
    _live.forEach(function (rig) {
      const g = rig.root;
      if (!g.parent) { if (rig._orphan && rig._orphan > 50) _live.delete(rig); rig._orphan = (rig._orphan || 0) + 1; return; }
      rig._orphan = 0;
      g.getWorldPosition(_gv);
      const d = _gv.distanceTo(_cv) - (rig.meta.dims.length || 10) * 0.35;
      // an airframe that stands where it cannot be seen from far off (one in
      // for maintenance inside a hangar: city/airport_kit.js sets hideBeyond)
      // is not drawn at all past that distance
      if (rig.hideBeyond) {
        const shown = g.visible ? d < rig.hideBeyond * LOD_HYST : d < rig.hideBeyond;
        if (shown !== g.visible) g.visible = shown;
        if (!shown) return;
      }
      const near = rig.lod === 0 ? d < NEAR_R * LOD_HYST : d < NEAR_R;
      const inside = rig.lodInt ? d < INTERIOR_R * LOD_HYST : d < INTERIOR_R;
      if ((near ? 0 : 1) !== rig.lod) {
        rig.lod = near ? 0 : 1;
        for (const m of rig.near) m.visible = near;
        for (const m of rig.far) m.visible = !near;
      }
      if (inside !== rig.lodInt) {
        rig.lodInt = inside;
        if (inside) ensureInterior(rig.id);
        for (const m of rig.int) m.visible = inside;
        if (rig.deck) rig.deck.visible = inside && !rig.deckHidden;
      }
    });
  }
  /* A TYPE NOBODY FLIES IS LET GO (phone). The template is the geometry every
     instance of its type shares (a widebody 5 MB, a narrowbody 4); kept in
     CACHE it outlived the last aeroplane of its type. On a phone a type with
     no live instance for 20 s leaves the cache (its geometry goes with the
     last instance), and the next build() of it makes it again.
     ?cfg_PHONE_AIRFRAME_RELEASE=0 keeps them. */
  let _relAcc = 0;
  const _idleSince = new Map();
  function releaseTick(dt) {
    if (!CBZ.isMobileDevice || (CBZ.CONFIG && CBZ.CONFIG.PHONE_AIRFRAME_RELEASE === false) || !CACHE.size) return;
    if ((_relAcc += dt) < 2) return;
    _relAcc = 0;
    const now = performance.now(), alive = new Set();
    _live.forEach(function (rig) { alive.add(rig.id); });
    CACHE.forEach(function (t, id) {
      if (alive.has(id)) { _idleSince.delete(id); return; }
      const t0 = _idleSince.get(id);
      if (t0 == null) { _idleSince.set(id, now); return; }
      if (now - t0 > 20000) { CACHE.delete(id); _idleSince.delete(id); }
    });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(56, function (dt) { lodTick(dt); releaseTick(dt); });
  // it is coming apart (city/airbreak.js): the detail it has now is the detail it keeps
  function freeze(grp) { const rig = rigOf(grp); if (rig) _live.delete(rig); }
  function dispose(grp) {
    const rig = rigOf(grp);
    if (rig) _live.delete(rig);
    if (grp && grp.traverse) grp.traverse(function (o) {
      if (o.isMesh && o.material && !o.material._shared) { try { o.material.dispose(); } catch (e) {} }
    });
  }

  // ---------------------------------------------------------------------------
  //  CABIN RECORDS in the root frame (what the airport, npclife and cockpit
  //  code read): seats, doors, walkable boxes
  // ---------------------------------------------------------------------------
  function cabinSpec(grp) {
    const rig = rigOf(grp); if (!rig || !rig.meta.cabin) return null;
    const c = rig.meta.cabin, d = rig.meta.doors.L1 || rig.meta.doors.L;
    const R = function (x, y, z) { return toRoot(rig, x, y, z); };
    const hd = rig.noseX ? HP : 0;
    const out = {
      floorTop: c.floorY,
      seats: c.seats.map(function (s) { const p = R(s.x, s.y, s.z); return { x: p.x, y: p.y, z: p.z, heading: (s.face || 0) + hd, row: s.row, col: s.col, window: s.window }; }),
      pilots: (c.pilots || []).map(function (s) { const p = R(s.x, c.floorY + (c.pilotCushion || 0.5), s.z); return { id: s.id, job: s.job, x: p.x, y: p.y, z: p.z, heading: hd }; }),
      rows: c.rows || 0, abreast: c.abreast || 0,
      cushion: c.cushion, pilotCushion: c.pilotCushion,
      bodyY: c.bodyY || null,
    };
    if (d) {
      const p = R(d.skinX + 0.02, d.sillY, d.z);
      out.door = { x: p.x, z: p.z, kind: d.kind, sillY: d.sillY };
      const o = R(d.skinX + 1.6, 0, d.z), i = R(d.skinX - 1.0, 0, d.z - 0.6);
      out.doorOut = { x: o.x, z: o.z }; out.doorIn = { x: i.x, z: i.z };
      const e = R(0.35, 0, d.z - 0.9); out.entry = { x: e.x, z: e.z };
      const ex = R(d.skinX + 3.0, 0, d.z); out.exit = { x: ex.x, z: ex.z };
    }
    if (c.cockpitWallZ != null) {
      // in the Z-nose frame: aft end, bulkhead, deck front; half widths
      const a = R(0, 0, c.aftZ || -5), w = R(0, 0, c.cockpitWallZ), f = R(0, 0, c.cockpitFrontZ || c.cockpitWallZ + 1.5);
      out.walk = { aisles: c.aisles || [0], sections: c.sections, cameraTop: c.cameraTop, cameraHalfW: c.cameraHalfW,
        aft: rig.noseX ? a.x : a.z, wall: rig.noseX ? w.x : w.z, front: rig.noseX ? f.x : f.z,
        halfW: c.halfW || 1, deckHalfW: c.deckHalfW || (c.halfW || 1) * 0.8, doorHalfW: 0.4, wallT: 0.12 };
    }
    if (c.crew) { const p = R(c.crew.x, c.floorY, c.crew.z); out.crew = { x: p.x, y: p.y, z: p.z, heading: Math.PI + hd }; }
    if (c.deckStand) { const p = R(c.deckStand.x, 0, c.deckStand.z); out.deckStand = { x: p.x, z: p.z }; }
    return out;
  }

  // ---------------------------------------------------------------------------
  //  PUBLISH
  // ---------------------------------------------------------------------------
  const DIMS = {
    airliner: { family: "narrowbody twinjet (A320 class)", length: 37.57, span: 35.80, height: 11.76, fuselage: 3.95 },
    widebody: { family: "widebody twinjet (787-9 class)", length: 62.81, span: 60.12, height: 17.02, fuselage: 5.77 },
    turboprop: { family: "regional turboprop (ATR 72 class)", length: 27.17, span: 27.05, height: 7.65, fuselage: 2.87 },
    privatejet: { family: "business jet (super-midsize)", length: 20.92, span: 21.00, height: 6.10, fuselage: 2.18 },
    single: { family: "light single (C172 class)", length: 8.28, span: 11.00, height: 2.72, fuselage: 1.12 },
  };
  CBZ.CITY_AIRCRAFT_DIMS = Object.freeze(DIMS);
  CBZ.airframes = {
    templateSteps: templateSteps,
    build: build, rig: rigOf, animate: animate, poseDoor: poseDoor, poseCockpitDoor: poseCockpitDoor,
    poseGear: function (grp, t) { const r = rigOf(grp); if (r) { r.state.gear = t; poseGear(r, t); } },
    hideDeck: function (grp, on) { const r = rigOf(grp); if (r) { r.deckHidden = !!on; if (r.deck) r.deck.visible = !on && !!r.lodInt; } },
    cabin: cabinSpec, toRoot: toRoot, dispose: dispose, freeze: freeze, lodTick: lodTick,
    template: template, types: Object.keys(TYPES).concat(["heli"]), liveries: LIVERIES, livery: livery,
    heliVariants: ["civil", "police", "news", "medical", "vip"],
    dims: DIMS, NEAR_R: NEAR_R, INTERIOR_R: INTERIOR_R,
  };
})();
