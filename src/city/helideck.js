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
   The crown is one plant storey here (megabrace spec.helideck), and its lid
   (the host's b.kitDeck) is what the frame stands on.

   COST: one city, one deck. Three meshes of merged steel / net / lights, the
   marking plane, the sock. Platforms for the deck, the net, the two flights
   and their landings (systems/stairs.js flight), y-banded guard colliders
   beside the open side of the stair. Nothing per frame but the beacon blink.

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
    const roofY = b.h;                                    // the roof slab's walk surface
    const slabCx = (b.roofCx != null ? b.roofCx : ox) - ox, slabCz = (b.roofCz != null ? b.roofCz : oz) - oz;
    const slabW = b.slabW || b.w - 1, slabD = b.slabD || b.d - 1;
    // the lid it stands on: the crown's (megabrace spec.helideck), or a frame
    // straight off the roof slab on a shell that has no crown
    const K = b.kitDeck || { cx: slabCx, cz: slabCz, w: slabW * 0.78, d: slabD * 0.78, y: roofY, tierW: slabW * 0.78, tierD: slabD * 0.78 };
    const cx = K.cx, cz = K.cz, DW = K.w, DD = K.d;
    const FRAME = 0.85, SLAB = 0.22;
    const deckBot = K.y + FRAME, deckTop = deckBot + SLAB;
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
    const solid = function (x0, x1, y0, y1, z0, z1) {
      const c = { minX: ox + Math.min(x0, x1), maxX: ox + Math.max(x0, x1), minZ: oz + Math.min(z0, z1), maxZ: oz + Math.max(z0, z1), y0: y0, y1: y1, ref: null };
      CBZ.colliders.push(c); if (b.colliders) b.colliders.push(c);
      return c;
    };

    // ---- WHERE THE STAIR GOES: the widest strip between the crown and the
    // edge of the roof slab, along an x face or a z face of the crown ------
    const tw = (K.tierW || DW - 0.3) / 2, td = (K.tierD || DD - 0.3) / 2;
    const sides = [
      { ax: "x", s: -1, m: (cx - tw) - (slabCx - slabW / 2) },
      { ax: "x", s: 1, m: (slabCx + slabW / 2) - (cx + tw) },
      { ax: "z", s: -1, m: (cz - td) - (slabCz - slabD / 2) },
      { ax: "z", s: 1, m: (slabCz + slabD / 2) - (cz + td) },
    ];
    // the -x side first (the lift and the stair core surface on that side of
    // the roof), then the widest
    sides.sort(function (p, q) { return (q.m >= 1.6 && q.ax === "x" && q.s < 0 ? 1 : 0) - (p.m >= 1.6 && p.ax === "x" && p.s < 0 ? 1 : 0) || q.m - p.m; });
    const ST = sides[0].m >= 1.3 ? sides[0] : null;
    // the stair's numbers, worked out now: the net leaves a gap over it
    const SW = 1.1, SGAP = 0.3;                           // lane width; air off the crown cap
    const onX = !!ST && ST.ax === "x";                    // the stair runs along z (an x face)
    const runAxisHalf = onX ? td : tw, runC = onX ? cz : cx;
    const RISE = deckTop - roofY, rise = RISE / 2;
    const run = Math.max(3.2, rise / Math.tan(37 * Math.PI / 180));
    const LAND = 1.2;
    const start = runC - runAxisHalf + 0.6;               // the bottom nosing
    const t1 = start + run, t2 = t1 + LAND, t3 = t2 + run, t4 = t3 + LAND;
    const stairFits = !!ST && t4 <= runC + runAxisHalf + 0.3 && !!(CBZ.stairs && CBZ.stairs.flight);

    // ---- 1. THE FRAME: posts on a grid, edge and cross beams ----------------
    const nX = Math.max(2, Math.round(DW / 5) + 1), nZ = Math.max(2, Math.round(DD / 5) + 1);
    for (let i = 0; i < nX; i++) for (let j = 0; j < nZ; j++) {
      const px = cx - hx + 0.4 + (DW - 0.8) * i / (nX - 1), pz = cz - hz + 0.4 + (DD - 0.8) * j / (nZ - 1);
      box(steel, px, K.y + FRAME / 2, pz, 0.26, FRAME, 0.26);
      box(steel, px, K.y + 0.03, pz, 0.5, 0.06, 0.5);                       // base plate
    }
    for (let i = 0; i < nX; i++) box(steel, cx - hx + 0.4 + (DW - 0.8) * i / (nX - 1), deckBot - 0.17, cz, 0.22, 0.34, DD - 0.4);
    for (const s of [-1, 1]) {
      box(steel, cx, deckBot - 0.2, cz + s * (hz - 0.1), DW, 0.4, 0.2);         // edge beams
      box(steel, cx + s * (hx - 0.1), deckBot - 0.2, cz, 0.2, 0.4, DD);
    }
    // the deck plate, a kerb lip at its edge
    box(steel, cx, deckBot + SLAB / 2, cz, DW, SLAB, DD);
    // ---- 2. THE MARKINGS ------------------------------------------------------
    {
      const mk = new THREE.Mesh(new THREE.PlaneGeometry(DW - 0.1, DD - 0.1),
        new THREE.MeshLambertMaterial({ map: markTex(), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
      mk.rotation.x = -Math.PI / 2; mk.position.set(cx, deckTop + 0.005, cz);
      mk.name = "helideck-marking"; mk.receiveShadow = true;
      g.add(mk);
    }
    plat(cx - hx, cx + hx, cz - hz, cz + hz, deckTop);

    // ---- 3. THE SAFETY NET: 1.5 m on outriggers, below deck level, on every
    // edge but the stair's; a platform under it (it catches you) -------------
    const NW = 1.5, netY = deckTop - 0.32;
    const edges = [
      { ax: "z", s: -1, len: DW }, { ax: "z", s: 1, len: DW },
      { ax: "x", s: -1, len: DD }, { ax: "x", s: 1, len: DD },
    ];
    for (const e of edges) {
      const along = e.ax === "z";                           // the edge runs along x
      // the edge's run in its own tangent: an x-running edge takes the corners
      const a0 = along ? cx - hx - NW : cz - hz, a1 = along ? cx + hx + NW : cz + hz;
      let segs = [[a0, a1]];
      if (ST && e.ax === ST.ax && e.s === ST.s) {
        // over the upper flight and the top landing: no net, the stair is there
        segs = stairFits ? [[a0, t2 - 0.2], [t4 + 0.2, a1]] : [];
      }
      const no = (along ? hz : hx);                        // the edge's offset off the deck centre
      for (const sg of segs) {
        const s0 = sg[0], s1 = sg[1], len = s1 - s0;
        if (len < 0.8) continue;
        const sc = (s0 + s1) / 2;
        // the net itself: wires along the edge and across it, a mesh you can
        // see the roof through (a solid sheet read as a grey ledge)
        const nW = 6, nC = Math.max(4, Math.round(len / 0.32));
        if (along) {
          for (let k = 0; k < nW; k++) box(net, sc, netY, cz + e.s * (no + 0.12 + (NW - 0.24) * k / (nW - 1)), len, 0.025, 0.025);
          for (let k = 0; k <= nC; k++) box(net, s0 + len * k / nC, netY, cz + e.s * (no + NW / 2), 0.025, 0.025, NW);
          box(steel, sc, netY + 0.05, cz + e.s * (no + NW), len, 0.08, 0.08);
          plat(s0, s1, cz + e.s * no, cz + e.s * (no + NW), netY + 0.02);
        } else {
          for (let k = 0; k < nW; k++) box(net, cx + e.s * (no + 0.12 + (NW - 0.24) * k / (nW - 1)), netY, sc, 0.025, 0.025, len);
          for (let k = 0; k <= nC; k++) box(net, cx + e.s * (no + NW / 2), netY, s0 + len * k / nC, NW, 0.025, 0.025);
          box(steel, cx + e.s * (no + NW), netY + 0.05, sc, 0.08, 0.08, len);
          plat(cx + e.s * no, cx + e.s * (no + NW), s0, s1, netY + 0.02);
        }
        // outriggers from the edge beam out to the rim
        const n = Math.max(2, Math.round(len / 2.2));
        for (let i = 0; i <= n; i++) {
          const t = s0 + len * i / n;
          if (along) box(steel, t, netY - 0.06, cz + e.s * (no + NW / 2), 0.07, 0.12, NW);
          else box(steel, cx + e.s * (no + NW / 2), netY - 0.06, t, NW, 0.12, 0.07);
        }
      }
    }

    // ---- 4. PERIMETER LIGHTS: green, flush, ~3 m apart --------------------------
    for (const e of edges) {
      const n = Math.max(3, Math.round(e.len / 3));
      for (let i = 0; i <= n; i++) {
        const t = -e.len / 2 + 0.25 + (e.len - 0.5) * i / n;
        const lx = e.ax === "z" ? cx + t : cx + e.s * (hx - 0.18);
        const lz = e.ax === "z" ? cz + e.s * (hz - 0.18) : cz + t;
        const cg = new THREE.CylinderGeometry(0.11, 0.13, 0.07, 8);
        cg.translate(lx, deckTop + 0.035, lz);
        lights.push(cg);
      }
    }

    // ---- 5. THE WINDSOCK: a mast at the far corner of the net, a red light --
    {
      const sx = ST && ST.ax === "x" ? -ST.s : 1, sz = ST && ST.ax === "z" ? -ST.s : 1;
      const mx = cx + sx * (hx + NW * 0.7), mz = cz + sz * (hz + NW * 0.7), m0 = netY, mH = 3.4;
      box(steel, mx, m0 + mH / 2, mz, 0.09, mH, 0.09);
      box(steel, mx, m0 + 0.04, mz, 0.4, 0.08, 0.4);
      // the swivel arm and the sock's mouth ring
      box(steel, mx + 0.25, m0 + mH - 0.15, mz, 0.5, 0.05, 0.05);
      const sock = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.9, 10, 1, true),
        new THREE.MeshLambertMaterial({ color: SOCK, side: THREE.DoubleSide }));
      sock.rotation.z = Math.PI / 2 + 0.25;                // blown out and drooping a little
      sock.position.set(mx + 0.5 + 0.95, m0 + mH - 0.15 - 0.22, mz);
      sock.name = "helideck-windsock"; g.add(sock);
      _beacon = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6),
        new THREE.MeshLambertMaterial({ color: 0xff3020, emissive: 0xff2a14, emissiveIntensity: 1.0 }));
      _beacon.position.set(mx, m0 + mH + 0.12, mz); _beacon.name = "helideck-beacon"; g.add(_beacon);
      // two floodlights on the net rim, aimed across the deck
      for (const k of [-1, 1]) {
        const fx = cx + k * hx * 0.5, fz = cz + sz * (hz + NW - 0.15);
        box(steel, fx, netY + 0.2, fz, 0.08, 0.35, 0.08);
        box(steel, fx, netY + 0.42, fz, 0.42, 0.22, 0.2, 0, 0, 0);
      }
    }

    // ---- 6. THE STAIR from the roof to the deck edge -------------------------
    // two flights with a landing between, along the crown face, in the strip
    // between the crown and the roof edge; the top landing reaches the deck
    if (ST) {
      const faceN = onX ? cx + ST.s * tw : cz + ST.s * td;  // the crown face (its normal coordinate)
      const laneC = faceN + ST.s * (SGAP + SW / 2);         // lane centre line
      const laneIn = faceN + ST.s * SGAP, laneOut = faceN + ST.s * (SGAP + SW);
      const P = function (n, t, y) { return onX ? { x: ox + n, y: y, z: oz + t } : { x: ox + t, y: y, z: oz + n }; };
      const L = function (n0, n1, a0, a1, top) { return onX ? plat(n0, n1, a0, a1, top) : plat(a0, a1, n0, n1, top); };
      // a box in stair terms: n across the lane, t along the run; `ang` lifts
      // the +t end (a stringer or a rail on the slope)
      const B = function (list, n, y, t, wn, h, wt, ang) {
        if (onX) box(list, n, y, t, wn, h, wt, ang ? -ang : 0, 0);
        else box(list, t, y, n, wt, h, wn, 0, ang || 0);
      };
      if (stairFits) {
        CBZ.stairs.flight({ bottom: P(laneC, start, roofY), top: P(laneC, t1, roofY + rise), width: SW, overlap: 0.35, owner: b, plats: b.platforms || undefined, kind: "helideck" });
        L(laneIn, laneOut, t1 - 0.02, t2 + 0.02, roofY + rise);
        CBZ.stairs.flight({ bottom: P(laneC, t2, roofY + rise), top: P(laneC, t3, deckTop), width: SW, overlap: 0.35, owner: b, plats: b.platforms || undefined, kind: "helideck" });
        // the top landing, and the bridge from it over the crown cap to the deck
        L(laneIn, laneOut, t3 - 0.02, t4, deckTop);
        L(faceN - ST.s * 0.4, laneIn + ST.s * 0.02, t3 + 0.1, t4, deckTop);
        // the steel: stringers, treads, the open-side rail, the landings' frames
        const fl = [[start, t1, roofY, roofY + rise], [t2, t3, roofY + rise, deckTop]];
        for (const F of fl) {
          const a0 = F[0], a1 = F[1], y0 = F[2], y1 = F[3], len = a1 - a0, hyp = Math.hypot(len, y1 - y0);
          const tilt = Math.atan2(y1 - y0, len), ym = (y0 + y1) / 2, am = (a0 + a1) / 2;
          for (const sgn of [-1, 1]) B(steel, laneC + sgn * (SW / 2 - 0.04), ym - 0.12, am, 0.07, 0.26, hyp, tilt);
          const nT = Math.max(8, Math.round((y1 - y0) / 0.19)), tr = len / nT;
          for (let i = 0; i < nT; i++) B(steel, laneC, y0 + (i + 1) * (y1 - y0) / nT - 0.02, a0 + (i + 0.5) * tr, SW - 0.12, 0.035, tr + 0.02);
          // handrail + mid rail on the open side, a wall rail on the crown side
          B(steel, laneOut - ST.s * 0.03, ym + 0.95, am, 0.05, 0.05, hyp, tilt);
          B(steel, laneOut - ST.s * 0.03, ym + 0.48, am, 0.035, 0.035, hyp, tilt);
          B(steel, laneIn + ST.s * 0.05, ym + 0.9, am, 0.04, 0.04, hyp, tilt);
          const nB = Math.max(2, Math.round(len / 1.2));
          for (let i = 0; i <= nB; i++) {
            const f = i / nB;
            B(steel, laneOut - ST.s * 0.03, y0 + (y1 - y0) * f + 0.48, a0 + len * f, 0.04, 0.96, 0.04);
          }
          // the open side holds a body on the flight (banded, like the fire escapes)
          const nS = Math.max(2, Math.ceil(len / 0.8));
          for (let i = 0; i < nS; i++) {
            const s0 = i / nS, s1 = (i + 1) / nS;
            const ya = y0 + (y1 - y0) * s0, yb = y0 + (y1 - y0) * s1;
            const n0 = laneOut, n1 = laneOut + ST.s * 0.08;
            if (onX) solid(n0, n1, Math.max(y0 + 0.1, ya - 0.6), yb + 1.05, a0 + len * s0, a0 + len * s1);
            else solid(a0 + len * s0, a0 + len * s1, Math.max(y0 + 0.1, ya - 0.6), yb + 1.05, n0, n1);
          }
        }
        // posts under the mid landing and the top landing, down to the roof
        for (const pr of [[t1, t2, roofY + rise], [t3, t4, deckTop]]) {
          const am = (pr[0] + pr[1]) / 2, ly = pr[2];
          B(steel, laneC, ly - 0.06, am, SW, 0.12, pr[1] - pr[0]);
          for (const sgn of [-1, 1]) for (const e of [pr[0] + 0.1, pr[1] - 0.1]) B(steel, laneC + sgn * (SW / 2 - 0.06), (roofY + ly) / 2, e, 0.1, ly - roofY, 0.1);
          B(steel, laneOut - ST.s * 0.03, ly + 0.95, am, 0.05, 0.05, pr[1] - pr[0]);
          B(steel, laneC, ly + 0.95, pr[1] + 0.03, SW, 0.05, 0.05);
          if (onX) solid(laneOut, laneOut + ST.s * 0.08, ly - 0.5, ly + 1.05, pr[0], pr[1]);
          else solid(pr[0], pr[1], ly - 0.5, ly + 1.05, laneOut, laneOut + ST.s * 0.08);
        }
        // the bridge plate from the top landing onto the deck
        B(steel, (faceN - ST.s * 0.4 + laneIn) / 2, deckTop - 0.06, (t3 + t4) / 2 + 0.05, Math.abs(laneIn - faceN) + 0.4, 0.12, t4 - t3 - 0.1);
      } else {
        // HARNESS TRAP: a crown face too short for two flights; the deck is
        // still built and the aircraft still lands, but no stair is laid.
        if (window.console) console.warn("[helideck] no room for the access stair on", b.name || "tower");
      }
    }

    mergeInto(g, steel, CBZ.cmat ? CBZ.cmat(STEEL) : new THREE.MeshLambertMaterial({ color: STEEL }), "helideck-steel", true);
    mergeInto(g, net, new THREE.MeshLambertMaterial({ color: NET }), "helideck-net", false);
    mergeInto(g, lights, new THREE.MeshLambertMaterial({ color: 0x5cff7a, emissive: 0x2fe85a, emissiveIntensity: 1.1 }), "helideck-lights", false);

    return { x: ox + cx, y: deckTop, z: oz + cz, r: Math.min(DW, DD) * 0.42 };
  };
})();
