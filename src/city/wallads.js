/* ============================================================
   city/wallads.js — WALL BILLBOARDS on downtown's party walls.

   The second wave took the steel roadside billboards off the downtown's
   waterfront and its avenue (highway furniture on a city's main streets),
   and the outdoor-ad market (city/adboard.js) lost those surfaces; it kept
   only the rooftop boards, the bus shelters and the annex's boards. A city
   centre does have big boards, but not on legs in its streets: on its
   walls. Where a tall building stands against a lower neighbour, the part
   of its party wall that rises over the neighbour's roof is a blank brick
   wall facing up the street, and that is where the bulletin goes.

   cityBuildings builds the party walls (b.party: the faces a shell shares
   with its neighbour). For each one whose wall stands at least 3.2 m clear
   over the neighbour's parapet this hangs a real wall bulletin:
     - the face, up to 10 x 5 m at the creative's 2:1, 0.55 m off
       the wall in a steel channel frame with a back panel;
     - stand-off brackets into the wall at the top and bottom of the frame;
     - a grated catwalk along its foot with a guard rail, for the paper crew;
     - floodlight arms over the top edge.
   The face is a market surface (kind "wall", city/adboard.js prices it); its
   walk-up point is on the footway where the party line meets the street, the
   place you stand to look up at it. All the steel of every board is ONE
   merged vertex-coloured mesh; each face is one plane wearing its creative.

   Where the clear part of a brick wall is too small for a bulletin, some
   carry what was there before them: a name painted on the brick (one plane).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const STEEL = 0x4a5056, BACK = 0x2b2f33, GRATE = 0x6c7277, RAIL = 0x8a9096, LAMP = 0x9aa0a4;
  let _steelMat = null;
  function steelMat() {
    if (!_steelMat) { _steelMat = new THREE.MeshLambertMaterial({ color: 0xffffff, vertexColors: true }); _steelMat._shared = true; }
    return _steelMat;
  }
  const NORMAL = [[0, -1], [0, 1], [-1, 0], [1, 0]];     // face index -> outward normal (0 -z, 1 +z, 2 -x, 3 +x)
  const hostBoards = new WeakMap();
  let _downHooked = false;
  function hookDown() {
    if (_downHooked || !CBZ.onBuildingDown) return;
    _downHooked = true;
    CBZ.onBuildingDown(function (lot, b) {
      const target = b || (lot && lot.building);
      if (!target) return;
      const list = hostBoards.get(target);
      if (list) for (let i = 0; i < list.length; i++) if (list[i]) list[i].visible = false;
    });
  }
  hookDown();

  const OLD_NAMES = ["Union Cigar Co", "Kingstead Flour", "Star Steam Laundry", "Hotel Alden", "Coal & Ice", "Merchant Overalls", "Pearl Soap", "Royal Mattress"];
  const PAINTS = [[0x5c584c, 0x1b1a18], [0x1c2826, 0x625d50], [0x37170f, 0x665f4f], [0x5e5847, 0x37170f]];       // field, letters
  const BRICK = { brick: 1, mainstreet: 1, brickhouse: 1, victorian: 1 };
  function painted(city, S, b, side, alongX, n, lineC, a0, a1, y0, y1) {
    const H = Math.min(3.4, y1 - y0), W = Math.min(a1 - a0 - 2, H * 3.2);
    if (!CBZ.shopSign || !CBZ.hash01 || !BRICK[b.dressStyle] || H < 1.7 || W < 4 || CBZ.hash01(b.ox, b.oz, 0x9e05 + side) > 0.6) return;
    const P = PAINTS[(CBZ.hash01(b.ox, b.oz, 0x9e06) * PAINTS.length) | 0], text = OLD_NAMES[(CBZ.hash01(b.ox, b.oz, 0x9e07) * OLD_NAMES.length) | 0];
    const m = CBZ.shopSign.mesh({ text: text, style: "ghost", w: W, h: H, letter: H * (H > 2.4 ? 0.28 : 0.42), lines: H > 2.4 ? 2 : 1, maxText: W - 0.9, panel: P[0], face: P[1], trim: P[1] });
    const at = lineC + (n[0] + n[1]) * 0.012, mid = (a0 + a1) / 2, y = (y0 + y1) / 2;
    m.position.set(alongX ? mid : at, y, alongX ? at : mid); m.rotation.y = Math.atan2(n[0], n[1]);
    m.name = "wall-paint"; m.matrixAutoUpdate = false; m.updateMatrix();
    let list = hostBoards.get(b); if (!list) hostBoards.set(b, list = []);
    list.push(m); (b._roofExtras = b._roofExtras || []).push(m);
    if (b._tornDown || CBZ.isBuildingDown && CBZ.isBuildingDown(S.lot, b)) m.visible = false;
    city.root.add(m);
  }

  /* api (city/props.js, the billboard section): { adBoards, nightAds,
     pickAd(x, z, opts) -> {ad}, adMatFor(ad) -> material,
     regDynAd(mesh, pick, x, y, z) }. Returns how many boards it hung. */
  CBZ.cityWallAds = function (city, api) {
    hookDown();
    if (!city || !city.root || !api || !api.adBoards || !api.adMatFor || !api.pickAd) return 0;
    const st = city.street;
    const shells = [];
    for (const l of city.lots || []) {
      const b = l && l.building;
      if (!b || !b.party || !(b.h > 0) || b.ox == null) continue;
      shells.push({ lot: l, b: b });
    }
    const _c = new THREE.Color();
    function addPart(list, g, hex) {
      _c.setHex(hex);
      const n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
      g.setAttribute("color", new THREE.BufferAttribute(a, 3));
      if (g.attributes.uv) g.deleteAttribute("uv");
      list.push(g.index ? g.toNonIndexed() : g);
    }
    let made = 0;
    for (const S of shells) {
      const b = S.b;
      for (const side of b.party) {
        const n = NORMAL[side];
        const alongX = n[0] === 0;                      // the wall runs along x (a +-z face)
        const lineC = alongX ? b.oz + n[1] * b.d / 2 : b.ox + n[0] * b.w / 2;
        const a0 = alongX ? b.ox - b.w / 2 : b.oz - b.d / 2, a1 = alongX ? b.ox + b.w / 2 : b.oz + b.d / 2;
        // the neighbour on the other side of this wall: it shares the line
        let nb = null;
        for (const T of shells) {
          if (T === S || !T.b.party || T.b.party.indexOf(side ^ 1) < 0) continue;
          const tb = T.b;
          const tl = alongX ? tb.oz - n[1] * tb.d / 2 : tb.ox - n[0] * tb.w / 2;
          if (Math.abs(tl - lineC) > 0.3) continue;
          const t0 = alongX ? tb.ox - tb.w / 2 : tb.oz - tb.d / 2, t1 = alongX ? tb.ox + tb.w / 2 : tb.oz + tb.d / 2;
          if (t1 < a0 + 1 || t0 > a1 - 1) continue;
          nb = tb; break;
        }
        if (!nb) continue;
        const bottom = nb.h + (nb.parapetH != null ? nb.parapetH : 0.8) + 0.9;   // clear of its parapet, with the catwalk
        const top = b.h - 0.5;
        const avail = top - bottom;
        const L = a1 - a0;
        // 2:1, the creative's own proportion (props.js adTextureFor paints
        // 512 x 256), up to a 10 x 5 m face, inside the wall's clear height
        const W = Math.min(L - 5, Math.min(5.0, avail - 0.3) * 2), H = W / 2;
        if (avail < 3.2 || W < 6) { painted(city, S, b, side, alongX, n, lineC, a0, a1, bottom - 0.6, top); continue; }
        // at the wall's street end and as high as it goes: in its middle the neighbour's roof hid it from every pavement
        let walk = null, wAt = 0;
        for (const e of [a0, a1]) {
          const out = e === a0 ? -1 : 1;
          for (const d of [1.5, 2.5, 3.5, 4.5]) {
            const wx = alongX ? e + out * d : lineC, wz = alongX ? lineC : e + out * d;
            if (st && st.regionAt && st.regionAt(wx, wz) === 1) { walk = { x: wx, z: wz, y: st.heightAt(wx, wz) }; wAt = e; break; }
          }
          if (walk) break;
        }
        const along = !walk ? (a0 + a1) / 2 : wAt === a0 ? a0 + W / 2 + 0.8 : a1 - W / 2 - 0.8, y0 = bottom + Math.max(0, avail - H - 0.4), yc = y0 + H / 2;
        // board-space -> world: u along the wall, n out from it
        const nx = n[0], nz = n[1];
        const P = function (u, off) { return { x: (alongX ? along + u : lineC + nx * off), z: (alongX ? lineC + nz * off : along + u) }; };
        const boardParts = [];
        const box = function (u, off, y, du, dn, dy, hex) {
          const q = P(u, off);
          const g = new THREE.BoxGeometry(alongX ? du : dn, dy, alongX ? dn : du);
          g.translate(q.x, y, q.z);
          addPart(boardParts, g, hex);
        };
        const OFF = 0.55;                               // the face's stand-off from the wall
        // back panel and frame
        box(0, OFF - 0.06, yc, W + 0.1, 0.05, H + 0.1, BACK);
        box(0, OFF, y0 + H + 0.09, W + 0.36, 0.22, 0.18, STEEL);
        box(0, OFF, y0 - 0.09, W + 0.36, 0.22, 0.18, STEEL);
        for (const e of [-1, 1]) box(e * (W / 2 + 0.09), OFF, yc, 0.18, 0.22, H + 0.36, STEEL);
        // stand-off brackets, top and bottom, every ~3 m
        const nBr = Math.max(2, Math.round(W / 3) + 1);
        for (let k = 0; k < nBr; k++) {
          const u = -W / 2 + 0.4 + (W - 0.8) * k / (nBr - 1);
          for (const y of [y0 + H - 0.25, y0 + 0.25]) box(u, OFF / 2, y, 0.12, OFF, 0.12, STEEL);
        }
        // the catwalk: grating on arms, a rail along its outer edge
        const cy = y0 - 0.32;
        box(0, OFF + 0.4, cy, W + 0.4, 0.75, 0.05, GRATE);
        for (let k = 0; k < nBr; k++) {
          const u = -W / 2 + 0.4 + (W - 0.8) * k / (nBr - 1);
          box(u, (OFF + 0.78) / 2, cy - 0.07, 0.08, OFF + 0.78, 0.1, STEEL);
        }
        const nPost = Math.max(2, Math.round(W / 2) + 1);
        for (let k = 0; k < nPost; k++) box(-W / 2 - 0.15 + (W + 0.3) * k / (nPost - 1), OFF + 0.75, cy + 0.5, 0.04, 0.04, 1.0, RAIL);
        box(0, OFF + 0.75, cy + 1.0, W + 0.34, 0.05, 0.05, RAIL);
        box(0, OFF + 0.75, cy + 0.55, W + 0.34, 0.03, 0.03, RAIL);
        // floodlight arms over the top edge, lamp heads turned down at the face
        const nLamp = Math.max(2, Math.round(W / 3.5));
        for (let k = 0; k < nLamp; k++) {
          const u = -W / 2 + W * (k + 0.5) / nLamp;
          box(u, OFF, y0 + H + 0.23, 0.06, 0.06, 0.16, STEEL);  // upright on the top channel
          box(u, OFF + 0.45, y0 + H + 0.3, 0.05, 0.9, 0.05, STEEL);
          box(u, OFF + 0.95, y0 + H + 0.22, 0.32, 0.24, 0.14, LAMP);
        }
        const down = !!(b._tornDown || (b.group && b.group.visible === false) || (CBZ.isBuildingDown && CBZ.isBuildingDown(S.lot, b)));
        if (!b._roofExtras) b._roofExtras = [];
        let tracked = hostBoards.get(b);
        if (!tracked) { tracked = []; hostBoards.set(b, tracked); }
        // THE FACE: a market surface
        const fc = P(0, OFF + 0.012);
        const pick = api.pickAd(fc.x, fc.z, { allowWanted: true });
        const m = api.adMatFor(pick.ad);
        const face = new THREE.Mesh(new THREE.PlaneGeometry(W, H), m);
        face.position.set(fc.x, yc, fc.z);
        face.rotation.y = Math.atan2(nx, nz);
        face.userData.adBoard = true; face.userData.dynamic = true;
        face.castShadow = false; face.receiveShadow = true;
        if (down) face.visible = false;
        b._roofExtras.push(face);
        tracked.push(face);
        city.root.add(face);
        if (boardParts.length) {
          const fg = THREE.BufferGeometryUtils?.mergeBufferGeometries?.(boardParts, false);
          if (fg) {
            for (const p of boardParts) p.dispose();
            fg.computeBoundingSphere();
            const frameMesh = new THREE.Mesh(fg, steelMat());
            frameMesh.name = "wall-billboard"; frameMesh.castShadow = true; frameMesh.receiveShadow = true;
            frameMesh.matrixAutoUpdate = false; frameMesh.updateMatrix();
            if (down) frameMesh.visible = false;
            b._roofExtras.push(frameMesh);
            tracked.push(frameMesh);
            city.root.add(frameMesh);
          } else {
            for (const p of boardParts) {
              const pm = new THREE.Mesh(p, steelMat());
              pm.name = "wall-billboard"; pm.castShadow = true; pm.receiveShadow = true;
              pm.matrixAutoUpdate = false; pm.updateMatrix();
              if (down) pm.visible = false;
              b._roofExtras.push(pm);
              tracked.push(pm);
              city.root.add(pm);
            }
          }
        }
        if (api.nightAds) api.nightAds.push(m);
        if (api.regDynAd) api.regDynAd(face, pick, fc.x, yc, fc.z);
        // WHERE YOU RENT IT: on the footway where the party line meets a
        // street (the end of the wall the street sees), looking up at it
        if (!walk) { const q = P(0, 1.5); walk = { x: q.x, z: q.z, y: nb.h }; }
        api.adBoards.push({ mesh: face, mesh2: null, x: walk.x, z: walk.z, y: walk.y, kind: "wall", mat0: m,
          wall: { x: fc.x, y: yc, z: fc.z, w: W, h: H, nx: nx, nz: nz } });
        (city._wallAds = city._wallAds || []).push({ x: fc.x, y: yc, z: fc.z, w: W, h: H, nx: nx, nz: nz, walk: walk, over: nb.h });
        made++;
      }
    }
    return made;
  };
})();
