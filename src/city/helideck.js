/* ============================================================
   city/helideck.js — THE ROOFTOP HELIDECK on the flagship tower.

   WHAT WAS WRONG. The city's one landing pad was a painted square laid on
   the roof slab of the tallest tower, ringed by eight orange cubes, with a
   grey stick and a green cube for a mast. The tower's own crown (the braced
   tube's stepped plant storeys, city/facades/megabrace.js) stood on top of
   it: the pad was inside a solid block, and the helicopter parked in there.
   No stair, no net, no edge: nothing a pilot or a passenger could use.

   WHAT A ROOFTOP HELIDECK IS (ICAO Annex 14 vol. II / FAA AC 150/5390-2C,
   the parts a tower deck is built of):
     · a steel or aluminium DECK on a steel frame, clear of the roof below it
       so the downwash and the plant air do not fight; edge beams, posts on a
       grid down to the structure under it;
     · the TLOF markings painted on it: a white edge line, the yellow
       touchdown circle, the white H;
     · a SAFETY NET 1.5 m wide round the edge, just below deck level, on
       outriggers (it catches whoever steps off);
     · green PERIMETER LIGHTS flush with the edge;
     · a WINDSOCK on a mast at the edge, an obstruction light on top;
     · ACCESS: a steel stair from the roof below, arriving at the deck edge
       through a gap in the net.
   HERE: the tower's roof is open (megabrace spec.helideck: a parapet and
   no crown), and the deck stands directly on the actual roof, a low 0.44 m
   frame, the largest clear square beside the lift's roof room and the
   stair's bulkhead, its three wide steps facing the lift door.

   COST: one city, one deck. Merged steel and lights meshes, the marking
   plane, the sock. Platforms for the deck and its steps (systems/stairs.js
   flight). Nothing per frame but the beacon blink.

   CBZ.cityBuildHelideck(b) -> { x, y, z, r } world centre of the pad surface
   (what CBZ.cityHelipad hands the aircraft agent), or null.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const STEEL = 0x30353b, NET = 0x23272b, SOCK = 0xff6a1a;

  // the deck marking: dark aluminium planks, white edge line, yellow
  // touchdown circle, white H. Painted once.
  let _tex = null;
  function markTex() {
    if (_tex) return _tex;
    const N = 512, c = document.createElement("canvas"); c.width = c.height = N;
    const x = c.getContext("2d");
    x.fillStyle = "#4f555c"; x.fillRect(0, 0, N, N);
    // extruded deck planks (the real deck is ribbed aluminium)
    x.fillStyle = "#454a51"; for (let i = 0; i < N; i += 16) x.fillRect(0, i, N, 3);
    x.fillStyle = "#5a6068"; for (let i = 8; i < N; i += 16) x.fillRect(0, i, N, 1);
    // the TLOF edge line
    x.strokeStyle = "#eef2f5"; x.lineWidth = 12; x.strokeRect(14, 14, N - 28, N - 28);
    // the touchdown / positioning circle
    x.strokeStyle = "#f2c81f"; x.lineWidth = 26;
    x.beginPath(); x.arc(N / 2, N / 2, N * 0.27, 0, Math.PI * 2); x.stroke();
    // the H
    x.fillStyle = "#f4f7fa";
    const hw = N * 0.055, hh = N * 0.26, hx = N * 0.12;
    x.fillRect(N / 2 - hx - hw / 2, N / 2 - hh / 2, hw, hh);
    x.fillRect(N / 2 + hx - hw / 2, N / 2 - hh / 2, hw, hh);
    x.fillRect(N / 2 - hx, N / 2 - hw / 2, 2 * hx, hw);
    // the max-weight box in the corner (a real deck carries it)
    x.fillStyle = "#eef2f5"; x.font = "bold 34px Arial, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
    x.fillText("7.5t", N * 0.82, N * 0.18);
    _tex = new THREE.CanvasTexture(c);
    if (THREE.SRGBColorSpace) _tex.colorSpace = THREE.SRGBColorSpace;
    _tex.anisotropy = 4;
    return _tex;
  }

  function mergeInto(group, parts, material, name, shadow) {
    if (!parts.length) return null;
    const BGU = THREE.BufferGeometryUtils;
    const merge = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries);
    let geo = merge ? merge.call(BGU, parts, false) : null;
    if (geo) { for (const g of parts) g.dispose(); }
    const list = geo ? [geo] : parts;
    let first = null;
    for (const g of list) {
      const m = new THREE.Mesh(g, material);
      m.name = name; m.castShadow = !!shadow; m.receiveShadow = true;
      group.add(m);
      if (!first) first = m;
    }
    return first;
  }

  let _beacon = null, _blinkT = 0;
  if (CBZ.onUpdate) CBZ.onUpdate(34.4, function (dt) {
    if (!_beacon || !CBZ.game || CBZ.game.mode !== "city") return;
    _blinkT += dt;
    // an obstruction light: one slow red flash a second
    _beacon.material.emissiveIntensity = (_blinkT % 1.2) < 0.35 ? 1.4 : 0.12;
  });

  CBZ.cityBuildHelideck = function (b) {
    if (!b || !b.group) return null;
    const g = b.group, ox = b.ox, oz = b.oz;
    const roofY = b.h;                                    // the actual roof slab's walk surface
    const wt = b.wt != null ? b.wt : 0.4;
    const slabMinX = -b.w / 2 + wt, slabMaxX = b.w / 2 - wt;
    const slabMinZ = -b.d / 2 + wt, slabMaxZ = b.d / 2 - wt;
    const slabCx = (slabMinX + slabMaxX) / 2, slabCz = (slabMinZ + slabMaxZ) / 2;
    const slabW = slabMaxX - slabMinX, slabD = slabMaxZ - slabMinZ;

    // ---- KEEP CLEAR OF THE ROOFTOP ELEVATOR ROOM & STAIR BULKHEAD ---------
    // Reserve the lift slot now (cityLiftPick caches on b.group.userData so
    // elevators.js builds in the exact same wall slot) and measure the
    // penthouse + a wide 3.4 m doorway apron + the stair bulkhead, so the
    // helideck sits directly on the actual roof beside the elevator room and
    // never blocks or crowds its doors.
    const obs = [];
    let liftDoor = null, stairCtr = null;
    const liftSpot = CBZ.cityLiftPick ? CBZ.cityLiftPick(b) : null;
    if (liftSpot && liftSpot.f) {
      const f = liftSpot.f, off = liftSpot.lat, V = liftSpot.V || { frameLat: 1.02, gdoor: 2.0, dep: 2.2 };
      const lp = function (lat, dep) {
        return { x: f.px - f.nx * (wt + dep) + f.tx * (off + lat), z: f.pz - f.nz * (wt + dep) + f.tz * (off + lat) };
      };
      const a = lp(-(V.frameLat + 1.0), -wt), c = lp(V.frameLat + 1.0, V.gdoor + 3.4);
      obs.push({ x0: Math.min(a.x, c.x), x1: Math.max(a.x, c.x), z0: Math.min(a.z, c.z), z1: Math.max(a.z, c.z) });
      liftDoor = lp(0, V.gdoor + 0.4);
    }
    if (b.stairPlan) {
      if (b.stairPlan.rect) {
        const r = b.stairPlan.rect;
        obs.push({ x0: r.x0 - 1.1, x1: r.x1 + 1.1, z0: r.z0 - 1.1, z1: r.z1 + 1.1 });
        stairCtr = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 };
      }
      if (b.stairPlan.mouth) {
        const r = b.stairPlan.mouth;
        obs.push({ x0: r.x0 - 0.8, x1: r.x1 + 0.8, z0: r.z0 - 0.8, z1: r.z1 + 0.8 });
      }
    }
    function rectHitsObs(x0, x1, z0, z1) {
      for (let i = 0; i < obs.length; i++) {
        const r = obs[i];
        if (x1 > r.x0 && x0 < r.x1 && z1 > r.z0 && z0 < r.z1) return true;
      }
      return false;
    }

    // ---- SOLVE THE LARGEST CLEAR SQUARE HELIDECK ON THE ACTUAL ROOF -------
    const PAD = 0.75;
    const rx0 = slabMinX + PAD, rx1 = slabMaxX - PAD;
    const rz0 = slabMinZ + PAD, rz1 = slabMaxZ - PAD;
    const maxS = Math.min(17.5, rx1 - rx0, rz1 - rz0);
    let cx = slabCx, cz = slabCz, DW = Math.max(10, Math.min(16, maxS)), DD = DW;
    let placed = false;
    for (let s = Math.floor(maxS * 2) / 2; s >= 10 && !placed; s -= 0.5) {
      const hs = s / 2;
      let best = null;
      for (let x = rx0 + hs; x <= rx1 - hs + 1e-4; x += 0.5) {
        for (let z = rz0 + hs; z <= rz1 - hs + 1e-4; z += 0.5) {
          if (rectHitsObs(x - hs, x + hs, z - hs, z + hs)) continue;
          const dLift = liftDoor ? Math.hypot(x - liftDoor.x, z - liftDoor.z) : 99;
          const dStair = stairCtr ? Math.hypot(x - stairCtr.x, z - stairCtr.z) : 99;
          const dCtr = Math.hypot(x - slabCx, z - slabCz);
          const score = Math.min(dLift, dStair) * 1.5 - dCtr * 0.4;
          if (!best || score > best.score) best = { x: x, z: z, score: score };
        }
      }
      if (best) { cx = best.x; cz = best.z; DW = s; DD = s; placed = true; }
    }
    // Low-profile structural steel helideck standing directly on the actual
    // roof (0.44 m total height: visually bold steel frame + girders + ribbed
    // aluminium deck, AND steppable while still featuring a wide 3-step steel
    // access stair straight from the elevator room doorway).
    const FRAME = 0.28, SLAB = 0.16;
    const deckBot = roofY + FRAME, deckTop = deckBot + SLAB;
    const hx = DW / 2, hz = DD / 2;
    const steel = [], net = [], lights = [];
    const box = function (list, x, y, z, w, h, d, rx, rz, ry) {
      const bg = new THREE.BoxGeometry(w, h, d);
      if (rx) bg.rotateX(rx);
      if (rz) bg.rotateZ(rz);
      if (ry) bg.rotateY(ry);
      bg.translate(x, y, z);
      list.push(bg);
    };
    const plat = function (x0, x1, z0, z1, top) {
      const p = { minX: ox + Math.min(x0, x1), maxX: ox + Math.max(x0, x1), minZ: oz + Math.min(z0, z1), maxZ: oz + Math.max(z0, z1), top: top };
      CBZ.platforms.push(p); if (b.platforms) b.platforms.push(p);
      return p;
    };

    // ---- 1. THE FRAME: steel posts, base plates, cross & edge beams -------
    const nX = Math.max(3, Math.round(DW / 4.5) + 1), nZ = Math.max(3, Math.round(DD / 4.5) + 1);
    for (let i = 0; i < nX; i++) for (let j = 0; j < nZ; j++) {
      const px = cx - hx + 0.35 + (DW - 0.7) * i / (nX - 1), pz = cz - hz + 0.35 + (DD - 0.7) * j / (nZ - 1);
      box(steel, px, roofY + FRAME / 2, pz, 0.22, FRAME, 0.22);
      box(steel, px, roofY + 0.025, pz, 0.42, 0.05, 0.42);
    }
    for (let i = 0; i < nX; i++) box(steel, cx - hx + 0.35 + (DW - 0.7) * i / (nX - 1), deckBot - 0.11, cz, 0.18, 0.22, DD - 0.3);
    for (const s of [-1, 1]) {
      box(steel, cx, deckBot - 0.12, cz + s * (hz - 0.09), DW, 0.24, 0.18);
      box(steel, cx + s * (hx - 0.09), deckBot - 0.12, cz, 0.18, 0.24, DD);
    }
    // the deck plate
    box(steel, cx, deckBot + SLAB / 2, cz, DW, SLAB, DD);
    // ---- 2. THE MARKINGS --------------------------------------------------
    {
      const mk = new THREE.Mesh(new THREE.PlaneGeometry(DW - 0.1, DD - 0.1),
        new THREE.MeshLambertMaterial({ map: markTex(), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      mk.rotation.x = -Math.PI / 2; mk.position.set(cx, deckTop + 0.005, cz);
      mk.name = "helideck-marking"; mk.receiveShadow = true;
      g.add(mk);
    }
    plat(cx - hx, cx + hx, cz - hz, cz + hz, deckTop);
    b.helideckRect = { x0: cx - hx, x1: cx + hx, z0: cz - hz, z1: cz + hz };

    // ---- 3. WIDE STEEL ACCESS STEPS FACING THE ELEVATOR ROOM --------------
    // Pick the edge of the helideck that faces the elevator penthouse door so
    // stepping out of the elevator leads directly onto the helideck steps.
    const edges = [
      { ax: "z", s: -1, len: DW, nx: 0, nz: -1 },
      { ax: "z", s: 1,  len: DW, nx: 0, nz: 1 },
      { ax: "x", s: -1, len: DD, nx: -1, nz: 0 },
      { ax: "x", s: 1,  len: DD, nx: 1, nz: 0 },
    ];
    let stepEdge = edges[0];
    if (liftDoor) {
      let bestDot = -Infinity;
      const vx = liftDoor.x - cx, vz = liftDoor.z - cz;
      for (const e of edges) {
        const dot = vx * e.nx + vz * e.nz;
        if (dot > bestDot) { bestDot = dot; stepEdge = e; }
      }
    }
    {
      const SW = 3.2, RUN = 1.05, nT = 3, rise = (deckTop - roofY) / nT, go = RUN / nT;
      const alongX = stepEdge.ax === "z";
      const edgeN = alongX ? cz + stepEdge.s * hz : cx + stepEdge.s * hx;
      const limLo = (alongX ? cx - hx : cz - hz) + SW / 2 + 0.4;
      const limHi = (alongX ? cx + hx : cz + hz) - SW / 2 - 0.4;
      const wantT = liftDoor ? (alongX ? liftDoor.x : liftDoor.z) : (alongX ? cx : cz);
      const tc = Math.max(limLo, Math.min(limHi, wantT));
      const botN = edgeN + stepEdge.s * RUN;
      if (CBZ.stairs && CBZ.stairs.flight) {
        const bottom = alongX ? { x: ox + tc, y: roofY, z: oz + botN } : { x: ox + botN, y: roofY, z: oz + tc };
        const topPt = alongX ? { x: ox + tc, y: deckTop, z: oz + edgeN } : { x: ox + edgeN, y: deckTop, z: oz + tc };
        CBZ.stairs.flight({ bottom: bottom, top: topPt, width: SW, overlap: 0.3, steps: nT, owner: b, plats: b.platforms || undefined, kind: "helideck" });
      }
      for (let i = 0; i < nT; i++) {
        const ty = roofY + (i + 1) * rise - 0.025;
        const tn = botN - stepEdge.s * ((i + 0.5) * go);
        if (alongX) box(steel, tc, ty, tn, SW, 0.05, go + 0.04);
        else box(steel, tn, ty, tc, go + 0.04, 0.05, SW);
      }
      // cheek stringers + short low handrail ends on both sides of the steps
      const hyp = Math.hypot(RUN, deckTop - roofY), tilt = Math.atan2(deckTop - roofY, RUN);
      const midN = (botN + edgeN) / 2, midY = (roofY + deckTop) / 2;
      for (const sg of [-1, 1]) {
        const tSide = tc + sg * (SW / 2 + 0.04);
        if (alongX) {
          box(steel, tSide, midY - 0.04, midN, 0.07, 0.16, hyp, stepEdge.s * tilt, 0);
          box(steel, tSide, midY + 0.88, midN, 0.045, 0.045, hyp, stepEdge.s * tilt, 0);
          box(steel, tSide, roofY + 0.44, botN, 0.045, 0.88, 0.045);
          box(steel, tSide, deckTop + 0.44, edgeN, 0.045, 0.88, 0.045);
        } else {
          box(steel, midN, midY - 0.04, tSide, hyp, 0.16, 0.07, 0, -stepEdge.s * tilt);
          box(steel, midN, midY + 0.88, tSide, hyp, 0.045, 0.045, 0, -stepEdge.s * tilt);
          box(steel, botN, roofY + 0.44, tSide, 0.045, 0.88, 0.045);
          box(steel, edgeN, deckTop + 0.44, tSide, 0.045, 0.88, 0.045);
        }
      }
    }

    // ---- 4. PERIMETER LIGHTS: green, flush, ~2.8 m apart ------------------
    for (const e of edges) {
      const n = Math.max(4, Math.round(e.len / 2.8));
      for (let i = 0; i <= n; i++) {
        const t = -e.len / 2 + 0.25 + (e.len - 0.5) * i / n;
        const lx = e.ax === "z" ? cx + t : cx + e.s * (hx - 0.18);
        const lz = e.ax === "z" ? cz + e.s * (hz - 0.18) : cz + t;
        const cg = new THREE.CylinderGeometry(0.11, 0.13, 0.07, 8);
        cg.translate(lx, deckTop + 0.035, lz);
        lights.push(cg);
      }
    }

    // ---- 5. THE WINDSOCK & FLOODLIGHTS: on the far corner away from lift --
    {
      let farX = cx - hx, farZ = cz - hz, bestD = -1;
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
        const kx = cx + sx * (hx - 0.25), kz = cz + sz * (hz - 0.25);
        const dl = liftDoor ? Math.hypot(kx - liftDoor.x, kz - liftDoor.z) : 0;
        if (dl > bestD) { bestD = dl; farX = kx; farZ = kz; }
      }
      const sx = farX >= cx ? 1 : -1, sz = farZ >= cz ? 1 : -1;
      const mx = cx + sx * (hx + 0.35), mz = cz + sz * (hz + 0.35), m0 = roofY, mH = 3.6;
      box(steel, mx, m0 + mH / 2, mz, 0.09, mH, 0.09);
      box(steel, mx, m0 + 0.04, mz, 0.4, 0.08, 0.4);
      box(steel, mx + 0.25, m0 + mH - 0.15, mz, 0.5, 0.05, 0.05);
      const sock = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.9, 10, 1, true),
        new THREE.MeshLambertMaterial({ color: SOCK, side: THREE.DoubleSide }));
      sock.rotation.z = Math.PI / 2 + 0.25;
      sock.position.set(mx + 0.5 + 0.95, m0 + mH - 0.15 - 0.22, mz);
      sock.name = "helideck-windsock"; g.add(sock);
      _beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6),
        new THREE.MeshLambertMaterial({ color: 0xff3020, emissive: 0xff2a14, emissiveIntensity: 1.0 }));
      _beacon.position.set(mx, m0 + mH + 0.12, mz); _beacon.name = "helideck-beacon"; g.add(_beacon);
      for (const k of [-1, 1]) {
        const fx = cx + k * hx * 0.5, fz = cz + sz * (hz + 0.12);
        box(steel, fx, deckTop + 0.12, fz, 0.08, 0.28, 0.08);
        box(steel, fx, deckTop + 0.30, fz, 0.42, 0.20, 0.20);
      }
    }

    mergeInto(g, steel, CBZ.cmat ? CBZ.cmat(STEEL) : new THREE.MeshLambertMaterial({ color: STEEL }), "helideck-steel", true);
    mergeInto(g, net, new THREE.MeshLambertMaterial({ color: NET }), "helideck-net", false);
    mergeInto(g, lights, new THREE.MeshLambertMaterial({ color: 0x5cff7a, emissive: 0x2fe85a, emissiveIntensity: 1.1 }), "helideck-lights", false);

    return { x: ox + cx, y: deckTop, z: oz + cz, r: Math.min(DW, DD) * 0.42 };
  };
})();
