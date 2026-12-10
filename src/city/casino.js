/* ============================================================
   city/casino.js — REAL CASINOS (owner: "Casino should be a real
   building, there should be many. No bullshit fake shit.").

   Every casino LOT in the world becomes a gaming house:
     • EXTERIOR: a framed marquee over the door ringed with bulbs, and a
       mast sign beside the entrance (a lit sign glows; its frame and pole
       do not). One mast collider.
     • INTERIOR (2026-09-27 de-slop, the room was felt-coloured boxes on
       brown boxes, 0.4 m cube "stools" and slot "cabinets" that were a dark
       box with a gold slab): blackjack tables (kidney felt top, padded
       leather rail, dealer's chip tray and shoe, betting spots, cards) and
       roulette tables (wheel bowl with pockets and turret, layout grid,
       padded rail), each ringed by real casino stools; slot machines with
       a cabinet, a lit screen in a bezel, a raked button deck, a topper and
       a stool; a bar (back bar with bottles from club.js's venue fixtures);
       the cashier cage dressed on the room's counter: brass bars, glass,
       windows. Lamps over each table hang from the fit-out ceiling.
     • PLAY: every table and machine laid out here is a station of the one
       casino game (games/casino.js reads CBZ._casinoTables / _casinoSlots):
       you play at the felt, with its croupier, through verbs on the table.
       There is no "Sit" that opens a screen.
     • STAFF: a croupier per table at its dealer side, a bartender, a pit
       boss, a count clerk; cityStaffPost keeps them data until you're near.

   HOW IT RUNS
   An order-90 landmass pass lays every casino out ONCE (tables, seats,
   colliders, staff posts, the count room). The furniture itself is drawn
   lazily: only a casino within ~70 m of you builds its merged fixture
   meshes (a handful of draw calls), and they are freed past ~120 m, so a
   world full of casinos costs nothing until you walk up to one.
   Determinism: layout is CBZ.hash01 (folds WORLD_SEED) off the lot.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;

  CBZ.CONFIG = CBZ.CONFIG || {};

  const GOLD = 0xc9a227;
  const FELT = 0x1d5e3a;
  const BUILD_R = CBZ.isMobileDevice ? 28 : 70;
  const FREE_R = CBZ.isMobileDevice ? 55 : 120;
  const LAYOUT_R = CBZ.isMobileDevice ? 28 : 55;
  const VERT_BUILD_R = 22;
  const VERT_FREE_R = 36;

  CBZ._casinoTables = CBZ._casinoTables || [];   // {x, y, z, yaw, kind: "bj"|"rl", lot}: local +Z of yaw = the players' side
  CBZ._casinoSlots = CBZ._casinoSlots || [];     // {x, y, z, yaw, kind: "sl", lot}
  let _casinoStations = 0;
  const LOTS = [];                 // every laid-out casino (lazy dressing reads these)
  const PENDING_LAY = [];          // mobile: casinos whose interior layout/vault waits until within LAYOUT_R

  function h01(x, z, s) { return CBZ.hash01 ? CBZ.hash01(x, z, s) : 0.5; }
  function kit() { return CBZ.storeFixtureKit ? CBZ.storeFixtureKit.create() : null; }

  // Pack storeFixtureKit's non-indexed Float32 output into compact indexed
  // Uint16 (deduped) + Int8 normalized normal + Uint8 normalized color, drop
  // unused uv on untextured finishes, and drop CPU normal/color after upload.
  function packKitMesh(mesh) {
    if (!mesh || !mesh.isMesh || !mesh.geometry || mesh.geometry._cbzCasinoPacked) return mesh;
    const g = mesh.geometry;
    const pa = g.attributes && g.attributes.position;
    if (!pa || !pa.count) return mesh;
    const na = g.attributes.normal, ca = g.attributes.color, ua = g.attributes.uv;
    const mat = mesh.material;
    const needUV = !!(mat && (mat.map || mat.alphaMap || mat.normalMap || mat.roughnessMap || mat.emissiveMap));
    const needCol = !!(mat && mat.vertexColors && ca);
    const n = pa.count;
    const posSrc = pa.array;
    const nrmSrc = na ? na.array : null;
    const colSrc = ca ? ca.array : null;
    const uvSrc = (needUV && ua) ? ua.array : null;
    const colScale = (ca && ca.normalized) ? 1 : 255;

    // Deduplicate vertices for non-indexed geometries when small enough for Uint16
    if (!g.index && n <= 196605) {
      const idxArr = new Uint32Array(n);
      const map = new Map();
      const uPos = [];
      const uNrm = [];
      const uCol = needCol ? [] : null;
      const uUv = uvSrc ? [] : null;
      let unique = 0;
      for (let i = 0; i < n; i++) {
        const i3 = i * 3;
        const x = posSrc[i3], y = posSrc[i3 + 1], z = posSrc[i3 + 2];
        let nx = 0, ny = 127, nz = 0;
        if (nrmSrc) {
          nx = Math.max(-127, Math.min(127, Math.round(nrmSrc[i3] * 127)));
          ny = Math.max(-127, Math.min(127, Math.round(nrmSrc[i3 + 1] * 127)));
          nz = Math.max(-127, Math.min(127, Math.round(nrmSrc[i3 + 2] * 127)));
        }
        let r = 255, gg = 255, b = 255;
        if (colSrc) {
          r = Math.max(0, Math.min(255, Math.round(colSrc[i3] * colScale)));
          gg = Math.max(0, Math.min(255, Math.round(colSrc[i3 + 1] * colScale)));
          b = Math.max(0, Math.min(255, Math.round(colSrc[i3 + 2] * colScale)));
        }
        const key = (Math.round(x * 2000)) + "," + (Math.round(y * 2000)) + "," + (Math.round(z * 2000)) +
          "|" + nx + "," + ny + "," + nz +
          (needCol ? ("|" + r + "," + gg + "," + b) : "") +
          (uvSrc ? ("|" + Math.round(uvSrc[i * 2] * 1024) + "," + Math.round(uvSrc[i * 2 + 1] * 1024)) : "");
        let id = map.get(key);
        if (id === undefined) {
          id = unique++;
          map.set(key, id);
          uPos.push(x, y, z);
          uNrm.push(nx, ny, nz);
          if (uCol) uCol.push(r, gg, b);
          if (uUv) uUv.push(uvSrc[i * 2], uvSrc[i * 2 + 1]);
        }
        idxArr[i] = id;
      }
      const ng = new THREE.BufferGeometry();
      ng.setAttribute("position", new THREE.BufferAttribute(new Float32Array(uPos), 3));
      ng.setAttribute("normal", new THREE.BufferAttribute(new Int8Array(uNrm), 3, true));
      if (uCol) ng.setAttribute("color", new THREE.BufferAttribute(new Uint8Array(uCol), 3, true));
      if (uUv) ng.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(uUv), 2));
      ng.setIndex(new THREE.BufferAttribute(unique <= 65535 ? new Uint16Array(idxArr) : idxArr, 1));
      ng.computeBoundingSphere();
      ng.computeBoundingBox();
      ng._cbzCasinoPacked = true;
      if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(ng, uCol ? ["normal", "color"] : ["normal"]);
      mesh.geometry = ng;
      g.dispose();
      return mesh;
    }

    // Fallback: pack normal/color in-place and drop unused uv
    if (nrmSrc && !(nrmSrc instanceof Int8Array)) {
      const qn = new Int8Array(n * 3);
      for (let i = 0; i < n * 3; i++) qn[i] = Math.max(-127, Math.min(127, Math.round(nrmSrc[i] * 127)));
      g.setAttribute("normal", new THREE.BufferAttribute(qn, 3, true));
    }
    if (needCol && !(colSrc instanceof Uint8Array)) {
      const qc = new Uint8Array(n * 3);
      for (let i = 0; i < n * 3; i++) qc[i] = Math.max(0, Math.min(255, Math.round(colSrc[i] * colScale)));
      g.setAttribute("color", new THREE.BufferAttribute(qc, 3, true));
    }
    if (!needUV && ua) g.deleteAttribute("uv");
    g._cbzCasinoPacked = true;
    if (CBZ.gpuOnlyAttrs) CBZ.gpuOnlyAttrs(g, needCol ? ["normal", "color"] : ["normal"]);
    return mesh;
  }
  function wrapKitPack(k) {
    if (!k || k._cbzCasinoPackWrap || typeof k.build !== "function") return k;
    k._cbzCasinoPackWrap = true;
    const origBuild = k.build;
    k.build = function (parent) {
      const out = origBuild.call(this, parent);
      if (Array.isArray(out)) for (let i = 0; i < out.length; i++) packKitMesh(out[i]);
      return out;
    };
    return k;
  }

  // ---- THE FRAME: which way is IN. Buildings disagree on what door.nx means
  // (Gang City's doorPt carries the INWARD normal, other builders the outward
  // one), so the answer is measured: from the door point toward the centre.
  function frameOf(lot) {
    const b = lot.building;
    const ox = b.ox != null ? b.ox : lot.cx, oz = b.oz != null ? b.oz : lot.cz;
    const door = b.door || { nx: 0, nz: 1 };
    const axisX = Math.abs(door.nx || 0) > Math.abs(door.nz || 0);
    let sgn;
    if (door.x != null && door.z != null) {
      const d = axisX ? (ox - door.x) : (oz - door.z);
      sgn = Math.abs(d) > 0.05 ? Math.sign(d) : -Math.sign(axisX ? door.nx : (door.nz || 1));
    } else sgn = -Math.sign(axisX ? door.nx : (door.nz || 1));
    const inx = axisX ? sgn : 0, inz = axisX ? 0 : sgn;
    const wt = b.wt != null ? b.wt : 0.3;
    const slab = (b.floorTops && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
    const next = (b.floorTops && b.floorTops[1] != null) ? b.floorTops[1] : slab + (b.FH || 4.6);
    return {
      ox, oz, inx, inz, tx: -inz, tz: inx, wt, slab,
      ff: slab + 0.06,                         // the fit-out's carpet
      ceil: next - 0.212,                      // the fit-out's ceiling plane
      hDeep: (axisX ? b.w : b.d) / 2 - wt, hTan: (axisX ? b.d : b.w) / 2 - wt,
    };
  }
  // (lat, dep) → world; dep is measured from the centre toward the back wall
  function W(F, lat, dep) { return { x: F.ox + F.tx * lat + F.inx * dep, z: F.oz + F.tz * lat + F.inz * dep }; }
  function yawOf(F, dLat, dDep) { return Math.atan2(F.tx * dLat + F.inx * dDep, F.tz * dLat + F.inz * dDep); }
  function toLD(F, x, z) { const dx = x - F.ox, dz = z - F.oz; return { lat: dx * F.tx + dz * F.tz, dep: dx * F.inx + dz * F.inz }; }

  // ---- EXTERIOR: framed marquee with a bulb border + the mast sign ----------
  let _marqueeTex = null, _mastTex = null;
  function casinoMarqueeTex() {
    if (_marqueeTex || typeof document === "undefined") return _marqueeTex;
    const phone = !!(CBZ.isMobileDevice || CBZ.deviceClass === "phone");
    const dw = phone ? 512 : 1024, dh = phone ? 96 : 192;
    const paint = function (x) {
      x.save();
      if (phone) x.scale(0.5, 0.5);
      const gr = x.createLinearGradient(0, 0, 0, 192);
      gr.addColorStop(0, "#240a0e"); gr.addColorStop(1, "#0d0608");
      x.fillStyle = gr; x.fillRect(0, 0, 1024, 192);
      x.strokeStyle = "#f2c43d"; x.lineWidth = 8; x.strokeRect(10, 10, 1004, 172);
      x.textAlign = "center"; x.textBaseline = "middle";
      x.fillStyle = "#ffe27a"; x.font = "900 84px Georgia, 'Times New Roman', serif";
      x.fillText("GOLDEN ACE CASINO", 512, 82);
      x.fillStyle = "#f2a43d"; x.font = "800 30px 'Helvetica Neue', Arial, sans-serif";
      x.fillText("HIGH STAKES  ·  24 HOURS  ·  VIP LOUNGE", 512, 146);
      x.restore();
    };
    if (CBZ.lazyCanvasTexture) {
      _marqueeTex = CBZ.lazyCanvasTexture(dw, dh, paint, { name: "casino-marquee" });
    } else {
      const c = document.createElement("canvas"); c.width = dw; c.height = dh;
      paint(c.getContext("2d"));
      _marqueeTex = new THREE.CanvasTexture(c);
      if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(_marqueeTex);
    }
    _marqueeTex.anisotropy = 4;
    if (THREE.SRGBColorSpace) _marqueeTex.colorSpace = THREE.SRGBColorSpace;
    return _marqueeTex;
  }
  function casinoMastTex() {
    if (_mastTex || typeof document === "undefined") return _mastTex;
    const phone = !!(CBZ.isMobileDevice || CBZ.deviceClass === "phone");
    const dw = phone ? 128 : 256, dh = phone ? 256 : 512;
    const paint = function (x) {
      x.save();
      if (phone) x.scale(0.5, 0.5);
      const gr = x.createLinearGradient(0, 0, 0, 512);
      gr.addColorStop(0, "#2b0c12"); gr.addColorStop(1, "#0e0709");
      x.fillStyle = gr; x.fillRect(0, 0, 256, 512);
      x.strokeStyle = "#f2c43d"; x.lineWidth = 10; x.strokeRect(10, 10, 236, 492);
      x.textAlign = "center"; x.textBaseline = "middle";
      x.fillStyle = "#ffe27a"; x.font = "900 58px Georgia, serif";
      x.fillText("GOLDEN", 128, 120); x.fillText("ACE", 128, 190);
      x.fillStyle = "#e23a3a"; x.font = "900 68px Arial"; x.fillText("♦ ♠", 128, 286);
      x.fillStyle = "#ffffff"; x.font = "900 44px 'Helvetica Neue', Arial, sans-serif";
      x.fillText("CASINO", 128, 380);
      x.fillStyle = "#f2c43d"; x.font = "800 24px Arial"; x.fillText("OPEN 24/7", 128, 444);
      x.restore();
    };
    if (CBZ.lazyCanvasTexture) {
      _mastTex = CBZ.lazyCanvasTexture(dw, dh, paint, { name: "casino-mast" });
    } else {
      const c = document.createElement("canvas"); c.width = dw; c.height = dh;
      paint(c.getContext("2d"));
      _mastTex = new THREE.CanvasTexture(c);
      if (CBZ.freeCanvasAfterUpload) CBZ.freeCanvasAfterUpload(_mastTex);
    }
    _mastTex.anisotropy = 4;
    if (THREE.SRGBColorSpace) _mastTex.colorSpace = THREE.SRGBColorSpace;
    return _mastTex;
  }
  function dressExterior(root, lot) {
    const b = lot.building || {};
    const F = frameOf(lot);
    const k = kit();
    if (!k) return;
    const halfOut = F.hDeep + F.wt;
    const faceW = 2 * (F.hTan + F.wt);
    const boardW = Math.min(faceW - 1.2, 9.2);
    const yaw = yawOf(F, 0, -1);
    const p = W(F, 0, -halfOut - 0.56);                      // clear of facade piers & cornices
    k.frame(p.x, 0, p.z, yaw);
    // Marquee cabinet seated cleanly above the ground storefront (y = 3.55..4.95)
    k.box(0, 4.25, 0, boardW + 0.24, 1.4, 0.36, 0x1c1a17, "metal");
    k.box(0, 3.52, 0.05, boardW + 0.24, 0.08, 0.46, 0x1c1a17, "metal");
    const mob = !!CBZ.isMobileDevice;
    const nb = Math.max(6, Math.round(boardW / (mob ? 0.72 : 0.36)));
    for (let i = 0; i <= nb; i++) {
      const x = -boardW / 2 - 0.05 + i * ((boardW + 0.1) / nb);
      for (const y of [3.60, 4.90]) {
        if (mob) k.box(x, y, 0.21, 0.08, 0.08, 0.05, 0xfff0c0, "glow");
        else k.cyl(x, y, 0.21, 0.05, 0.05, 0.05, 0xfff0c0, "glow", Math.PI / 2, 0, 0, 6);
      }
    }
    for (let j = 1; j < 4; j++) for (const e of [-1, 1]) {
      if (mob) k.box(e * (boardW / 2 + 0.05), 3.60 + j * 0.32, 0.21, 0.08, 0.08, 0.05, 0xfff0c0, "glow");
      else k.cyl(e * (boardW / 2 + 0.05), 3.60 + j * 0.32, 0.21, 0.05, 0.05, 0.05, 0xfff0c0, "glow", Math.PI / 2, 0, 0, 6);
    }
    for (let i = 0; i < (mob ? 5 : 9); i++) k.cyl(-2 + i * (mob ? 1.0 : 0.5), 3.46, 0.15, 0.04, 0.04, 0.03, 0xfff6dc, "glow", 0, 0, 0, 6);
    // Mast pylon stood on the OPPOSITE frontage corner from signAwning's blade sign
    // and turned 90° perpendicular to the facade (classic Vegas street pylon) so
    // BOTH illuminated faces read cleanly up and down the avenue with zero face
    // buried against the brick wall.
    const reach = (b.reach != null && b.reach > 0.8) ? b.reach : 1.5;
    const mastOut = Math.min(reach + 0.55, Math.max(1.55, reach));
    const mp = W(F, -(F.hTan + F.wt - 1.2), -halfOut - mastOut);
    const mgy = CBZ.floorAt ? (+CBZ.floorAt(mp.x, mp.z) || 0) : 0;
    const poleH = 12;
    const mastYaw = yaw + Math.PI / 2;
    const mastW = 2.0, mastH = 4.2, mastD = 0.56;
    k.frame(mp.x, mgy, mp.z, mastYaw);
    k.box(0, 0.15, 0, 0.9, 0.3, 0.9, 0x6a6660);
    k.cyl(0, poleH / 2, 0, 0.22, 0.28, poleH, 0x3a3630, "metal", 0, 0, 0, mob ? 8 : 12);
    k.box(0, poleH - 2.2, 0, mastW + 0.2, mastH + 0.2, mastD, 0x1c1a17, "metal");
    k.box(0, poleH + 0.08, 0, mastW + 0.4, 0.16, mastD + 0.1, 0x1c1a17, "metal");
    const extOut = k.build(root);
    if (Array.isArray(extOut)) for (let i = 0; i < extOut.length; i++) packKitMesh(extOut[i]);
    // Backlit printed marquee face + double-sided mast faces (clear 3 cm proud, zero Z-fighting)
    const mqTex = casinoMarqueeTex();
    if (mqTex) {
      const mqMat = new THREE.MeshBasicMaterial({ map: mqTex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
      const mqMesh = new THREE.Mesh(new THREE.PlaneGeometry(boardW - 0.16, 1.16), mqMat);
      mqMesh.position.set(p.x + Math.sin(yaw) * 0.22, 4.25, p.z + Math.cos(yaw) * 0.22);
      mqMesh.rotation.y = yaw;
      mqMesh.userData.casinoSign = true;
      root.add(mqMesh);
    }
    const msTex = casinoMastTex();
    if (msTex) {
      const msMat = new THREE.MeshBasicMaterial({ map: msTex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
      const msGeo = new THREE.PlaneGeometry(mastW, mastH);
      for (const e of [1, -1]) {
        const mf = new THREE.Mesh(msGeo, msMat);
        mf.position.set(mp.x + Math.sin(mastYaw) * e * (mastD / 2 + 0.04), mgy + poleH - 2.2, mp.z + Math.cos(mastYaw) * e * (mastD / 2 + 0.04));
        mf.rotation.y = e > 0 ? mastYaw : mastYaw + Math.PI;
        mf.userData.casinoSign = true;
        root.add(mf);
      }
    }
    if (CBZ.colliders) CBZ.colliders.push({ minX: mp.x - 0.45, maxX: mp.x + 0.45, minZ: mp.z - 0.45, maxZ: mp.z + 0.45, y0: mgy, y1: mgy + poleH });
    void b;
  }

  // ============================================================
  //  LAYOUT (eager, once per casino): where every table, machine, stool and
  //  counter stands, plus the colliders/seats/staff that must exist while
  //  you are elsewhere. Nothing is drawn here.
  // ============================================================
  function layoutInterior(lot) {
    const b = lot.building;
    if (!b || !b.w || !b.d) return 0;
    const F = frameOf(lot);
    if (F.hDeep < 4 || F.hTan < 3.5) return 0;
    const L = { F: F, tables: [], slots: [], stools: [], bar: null, cage: null, lamps: [] };
    const occ = [];
    const take = function (l0, l1, d0, d1) { occ.push([Math.min(l0, l1), Math.max(l0, l1), Math.min(d0, d1), Math.max(d0, d1)]); };
    const free = function (l0, l1, d0, d1) {
      const a0 = Math.min(l0, l1), a1 = Math.max(l0, l1), c0 = Math.min(d0, d1), c1 = Math.max(d0, d1);
      if (a0 < -F.hTan || a1 > F.hTan || c0 < -F.hDeep || c1 > F.hDeep) return false;
      for (let i = 0; i < occ.length; i++) { const o = occ[i]; if (a1 > o[0] && a0 < o[1] && c1 > o[2] && c0 < o[3]) return false; }
      if (typeof b.clearFloorPoint === "function") {
        const pts = [[(a0 + a1) / 2, (c0 + c1) / 2], [a0, c0], [a1, c0], [a0, c1], [a1, c1]];
        for (let i = 0; i < pts.length; i++) { const p = W(F, pts[i][0], pts[i][1]); if (!b.clearFloorPoint(p.x - F.ox, p.z - F.oz, 0.05)) return false; }
      }
      return true;
    };
    const collide = function (l0, l1, d0, d1, y1) {
      const a = W(F, l0, d0), q = W(F, l1, d1);
      if (CBZ.colliders) CBZ.colliders.push({ minX: Math.min(a.x, q.x), maxX: Math.max(a.x, q.x), minZ: Math.min(a.z, q.z), maxZ: Math.max(a.z, q.z), y0: 0, y1: F.ff + y1 });
    };
    const seat = function (lat, dep, dLat, dDep, h) {
      const p = W(F, lat, dep);
      L.stools.push({ x: p.x, z: p.z, yaw: yawOf(F, dLat, dDep), h: h });
      if (CBZ.propRegisterSeat) CBZ.propRegisterSeat(p.x, F.ff, p.z, yawOf(F, dLat, dDep), "stool", lot, { cushion: h, floorBelow: 0 });
    };
    const staff = [];
    // the entry lane
    take(-1.4, 1.4, -F.hDeep, -F.hDeep + 3.0);

    // ---- THE COUNT ROOM first: everything else lays out around it ----------
    if (CBZ.cityVaultRoom && CBZ.CONFIG.CASINO_VAULT_V1 !== false) {
      try {
        CBZ.cityVaultRoom(lot, { tier: "count", kind: "casino", name: (b.name || "the house") + " count room",
          till: { src: lot, point: "vault" }, lat: (h01(lot.cx, lot.cz, "cntlat") < 0.5 ? -1 : 1) * 2.0 });
      } catch (e) { /* no room for one in this shell */ }
      const V = lot._vaultRoom;
      if (V) {
        // its rect, and the floor in front of its door, in this frame
        const c0 = W(F, 0, 0);
        const lx = V.plx + (V.inx || 0) * V.rd / 2, lz = V.plz + (V.inz || 0) * V.rd / 2;
        const cen = toLD(F, F.ox + lx, F.oz + lz);
        const alongLat = Math.abs((V.inx || 0) * F.tx + (V.inz || 0) * F.tz) > 0.5;   // does the room run along our lateral?
        const hl = alongLat ? V.rd / 2 : V.rw / 2, hd = alongLat ? V.rw / 2 : V.rd / 2;
        take(cen.lat - hl - 0.4, cen.lat + hl + 0.4, cen.dep - hd - 0.4, cen.dep + hd + 0.4);
        const dr = toLD(F, V.x - (V.inx || 0) * 1.2, V.z - (V.inz || 0) * 1.2);
        take(dr.lat - 1.3, dr.lat + 1.3, dr.dep - 1.3, dr.dep + 1.3);
        staff.push({ x: V.rx, z: V.rz, face: Math.atan2(-V.inx, -V.inz), job: "count clerk", pose: "table",
                     id: "count", wealth: 0.44, outfit: 0x2a2620, vault: V.id });
        void c0;
      }
    }

    // ---- THE CAGE: the room's own counter (the clerk behind it is the cashier)
    const KIT = CBZ.storeFixtureKit;
    const C = KIT ? KIT.counterOf(lot) : null;
    if (C) {
      const cc = toLD(F, C.x, C.z);
      const along = Math.abs(C.tx * F.tx + C.tz * F.tz) > 0.5;
      const hl = (along ? Math.max(C.w, C.d) : Math.min(C.w, C.d)) / 2, hd = (along ? Math.min(C.w, C.d) : Math.max(C.w, C.d)) / 2;
      take(cc.lat - hl - 0.4, cc.lat + hl + 0.4, cc.dep - hd - 1.2, F.hDeep);      // counter, queue, clerk side
      L.cage = { x: C.x, z: C.z, C: C };
      lot._cageSpot = { x: C.x, z: C.z, y: F.slab };
      try { cageSolid(lot, F, L.cage, cc, hd); } catch (e) {}
    }

    // ---- SLOT BANKS: a wall row, then a back-to-back island if the room is wide
    const s = h01(lot.cx, lot.cz, "slotside") < 0.5 ? -1 : 1;
    const slotAt = function (lat, dep, dLat) {
      if (!free(lat - 0.36, lat + 0.36, dep - 0.34, dep + 0.34)) return false;
      const sl = lat + dLat * 0.75;                              // the stool in front of it
      if (!free(sl - 0.3, sl + 0.3, dep - 0.3, dep + 0.3)) return false;
      take(lat - 0.36, lat + 0.36, dep - 0.34, dep + 0.34); take(sl - 0.3, sl + 0.3, dep - 0.3, dep + 0.3);
      const p = W(F, lat, dep);
      L.slots.push({ x: p.x, z: p.z, yaw: yawOf(F, dLat, 0), hue: L.slots.length });
      CBZ._casinoSlots.push({ x: p.x, y: F.ff != null ? F.ff : F.slab, z: p.z, yaw: yawOf(F, dLat, 0), kind: "sl", lot: lot });
      collide(lat - 0.3, lat + 0.3, dep - 0.3, dep + 0.3, 1.9);
      seat(sl, dep, -dLat, 0, 0.68);
      return true;
    };
    const wallLat = s * (F.hTan - 0.38);
    for (let d = -F.hDeep + 3.2; d <= F.hDeep - 0.5 && L.slots.length < 10; d += 0.74) slotAt(wallLat, d, -s);
    if (F.hTan >= 6.2) {
      const iLat = s * (F.hTan - 3.1);
      const nIsland = Math.min(6, Math.floor((F.hDeep * 2 - 6) / 0.74));
      for (let i = 0; i < nIsland; i++) {
        const d = -F.hDeep + 3.6 + i * 0.74;
        if (!free(iLat - 0.7, iLat + 0.7, d - 0.35, d + 0.35)) continue;
        slotAt(iLat + s * 0.37, d, s);                          // faces the wall row across its aisle
        slotAt(iLat - s * 0.37, d, -s);                         // faces the pit
      }
    }

    // ---- THE BAR: the other side wall, toward the back ----------------------
    const bs = -s, BL = Math.min(4.2, F.hDeep * 0.9);
    for (let d = F.hDeep - 0.8 - BL / 2; d > -F.hDeep + 3.5 + BL / 2 && !L.bar; d -= 0.5) {
      const wallL = bs * F.hTan, cLat = bs * (F.hTan - 1.35);
      if (!free(wallL, bs * (F.hTan - 2.4), d - BL / 2 - 0.3, d + BL / 2 + 0.3)) continue;
      take(wallL, bs * (F.hTan - 2.4), d - BL / 2 - 0.3, d + BL / 2 + 0.3);
      const bb = W(F, bs * F.hTan, d), ct = W(F, cLat, d);
      L.bar = { bb: bb, ct: ct, len: BL, yaw: yawOf(F, -bs, 0), cLat: cLat, dep: d, bs: bs };
      collide(bs * (F.hTan - 0.5), wallL, d - BL / 2, d + BL / 2, 2.4);                  // back bar
      collide(cLat - 0.3, cLat + 0.3, d - BL / 2, d + BL / 2, 1.1);                        // counter
      const n = Math.floor((BL - 0.4) / 0.65);
      for (let i = 0; i < n; i++) seat(cLat - bs * 0.72, d - BL / 2 + 0.4 + (i + 0.5) * ((BL - 0.8) / n), bs, 0, 0.78);
      const bt = W(F, bs * (F.hTan - 0.75), d);
      staff.push({ x: bt.x, z: bt.z, face: yawOf(F, -bs, 0), job: "bartender", pose: "table", id: "bar", wealth: 0.36, outfit: 0x5a3a22 });
    }

    // ---- THE PIT: blackjack + roulette on a grid, dealers toward the back ---
    const roll = h01(lot.cx, lot.cz, 7734);
    const want = Math.min(6, 2 + Math.floor(roll * 3) + (F.hTan * F.hDeep > 60 ? 2 : 0));
    const cands = [];
    for (let d = -F.hDeep + 4.4; d <= F.hDeep - 1.8; d += 3.5)
      for (let lat = -(F.hTan - 2.2); lat <= F.hTan - 2.2 + 1e-6; lat += 3.4) cands.push([lat, d]);
    cands.sort(function (a, b2) { return (Math.abs(a[0]) + Math.abs(a[1]) * 0.6) - (Math.abs(b2[0]) + Math.abs(b2[1]) * 0.6); });
    for (let i = 0; i < cands.length && L.tables.length < want; i++) {
      const lat = cands[i][0], d = cands[i][1];
      const roulette = (L.tables.length % 3) === 2;
      const hw = roulette ? 1.55 : 1.25;
      if (!free(lat - hw, lat + hw, d - 1.45, d + 1.45)) continue;
      take(lat - hw, lat + hw, d - 1.45, d + 1.45);
      const p = W(F, lat, d);
      const T = { x: p.x, z: p.z, yaw: yawOf(F, 0, -1), kind: roulette ? "roulette" : "blackjack" };   // players face the back
      L.tables.push(T);
      // y is the finished floor the furniture stands on (the felt is 0.773 above
      // it): games/casino.js lays its cards and chips from this
      CBZ._casinoTables.push({ x: p.x, y: F.ff != null ? F.ff : F.slab, z: p.z, yaw: T.yaw, kind: roulette ? "rl" : "bj", lot: lot });
      collide(lat - (roulette ? 1.3 : 1.0), lat + (roulette ? 1.3 : 1.0), d - (roulette ? 0.62 : 0.47), d + (roulette ? 0.62 : 0.45), 0.95);
      // stools: an arc on the players' side (blackjack), both long sides (roulette)
      if (!roulette) {
        for (let j = 0; j < 5; j++) {
          const a = Math.PI * (0.15 + 0.7 * j / 4);
          const sl = lat - Math.cos(a) * 1.42, sd = d + 0.45 - Math.sin(a) * 1.34;
          seat(sl, sd, lat - sl, d - sd, 0.68);
        }
      } else {
        for (let j = 0; j < 4; j++) seat(lat - 0.9 + j * 0.6, d - 1.05, 0, 1, 0.68);
      }
      const dl = W(F, lat, d + (roulette ? 0.95 : 0.85));
      staff.push({ x: dl.x, z: dl.z, face: yawOf(F, 0, -1), job: "croupier", pose: "deal", id: "deal:" + (L.tables.length - 1), wealth: 0.42, outfit: 0x2a2620 });
      L.lamps.push({ x: p.x, z: p.z, yaw: T.yaw, len: roulette ? 2.2 : 1.8 });
    }
    if (L.tables.length) {
      const t0 = toLD(F, L.tables[0].x, L.tables[0].z);
      const pb = W(F, t0.lat + (t0.lat > 0 ? -1 : 1) * 1.9, t0.dep + 1.9);
      staff.push({ x: pb.x, z: pb.z, face: yawOf(F, t0.lat > 0 ? 1 : -1, -1), job: "pit boss", pose: "foldarms", id: "pit", wealth: 0.55, outfit: 0x1c1e24 });
    }

    if (CBZ.cityStaffPost) {
      const key = Math.round(lot.cx) + "_" + Math.round(lot.cz);
      for (let i = 0; i < staff.length; i++) {
        const p = staff[i];
        CBZ.cityStaffPost({
          venue: "casino", id: "casino:" + key + ":" + p.id, job: p.job,
          archetype: p.job === "pit boss" ? "professional" : "merchant",
          x: p.x, z: p.z, face: p.face, pose: p.pose,
          opts: { wealth: p.wealth, outfit: p.outfit, aggr: p.job === "pit boss" ? 0.3 : 0.1 },
          after: p.vault ? (function (id) { return function (ped) { ped._vaultStaff = id; }; })(p.vault) : null,
        });
      }
      _casinoStations += staff.length;
      if (CBZ.cityStaffStations) CBZ.cityStaffStations("casino", _casinoStations);
    }
    lot._casinoTables = L.tables.map(function (t) { return { x: t.x, y: F.slab, z: t.z, lot: lot }; });
    lot._casinoLay = L;
    LOTS.push(lot);
    return L.tables.length;
  }

  // ============================================================
  //  THE FURNITURE (lazy, merged per casino)
  // ============================================================
  function stool(k, x, z, h, yaw, ff) {
    const VF = CBZ.cityVenueFixtures;
    k.frame(x, ff, z, yaw);
    if (VF && VF.barStool) { VF.barStool(k, 0, 0, h, { pad: 0x5a1a1e, metal: 0x2a2620 }); return; }
    k.cyl(0, h / 2, 0, 0.03, 0.03, h, 0xb08a4a, "metal", 0, 0, 0, 8);
    k.cyl(0, h - 0.03, 0, 0.19, 0.19, 0.06, 0x5a1a1e, "solid", 0, 0, 0, 16);
  }
  // kidney top as a flat shape extruded up (local: flat dealer edge at -Z)
  let KID = null;
  function kidneyGeo(scale, h) {
    const s = new THREE.Shape(), N = CBZ.isMobileDevice ? 12 : 18;
    s.moveTo(-1.0 * scale, 0.45 * scale);
    for (let i = 1; i <= N; i++) {
      const a = Math.PI * (i / N);
      s.lineTo(-Math.cos(a) * 1.0 * scale, -(-0.45 + Math.sin(a) * 0.95) * scale + 0.0);
    }
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: h, steps: 1, bevelEnabled: false, curveSegments: CBZ.isMobileDevice ? 6 : 12 });
    g.rotateX(-Math.PI / 2);          // shape y → -z, extrude → +y
    g.computeVertexNormals();
    return g;
  }
  function blackjack(k, T, ff) {
    wrapKitPack(k);
    const mob = !!CBZ.isMobileDevice;
    k.frame(T.x, ff, T.z, T.yaw);                       // local +Z = players' side (toward the door)
    // shape coords: y=+0.45*s is the flat edge → after rotateX it sits at z=-0.45 (dealer)
    k.push(kidneyGeo(0.86, 0.62), 0x2a1c14, "gloss", 0, 0.08, 0);             // cabinet
    k.push(kidneyGeo(0.8, 0.08), 0x0e0c0a, "solid", 0, 0, 0);                  // plinth
    k.push(kidneyGeo(1.0, 0.05), 0x3a2618, "gloss", 0, 0.7, 0);                // top frame
    k.push(kidneyGeo(0.93, 0.02), FELT, "solid", 0, 0.75, 0);                  // felt
    // the padded rail along the arc
    const pts = [];
    const nRail = mob ? 14 : 20;
    for (let i = 0; i <= nRail; i++) { const a = Math.PI * (i / nRail); pts.push(new THREE.Vector3(-Math.cos(a) * 0.97, 0.79, -0.45 + Math.sin(a) * 0.92)); }
    k.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), mob ? 14 : 24, 0.055, mob ? 5 : 6, false), 0x2a1410, "gloss", 0, 0, 0);
    // betting spots, cards, the dealer's chip tray + shoe
    for (let j = 0; j < 5; j++) {
      const a = Math.PI * (0.15 + 0.7 * j / 4), x = -Math.cos(a) * 0.62, z = -0.45 + Math.sin(a) * 0.55;
      k.torus(x, 0.772, z, 0.075, 0.004, 0xe8e2c8, "solid", Math.PI / 2, 0, 0, null, mob ? 10 : 16);
      if (j % 2 === 0) for (let c = 0; c < 2; c++) k.box(x + c * 0.03, 0.773 + c * 0.001, z - 0.02, 0.063, 0.002, 0.088, 0xf4f2ec, "solid", 0, 0.2 * (c - 0.5) + a, 0);
      // one stack cylinder per chip stack instead of 3 individual micro-discs
      k.cyl(x + 0.1, 0.776 + 0.005, z + 0.03, 0.019, 0.019, 0.0102, [0xc0392b, 0x1f4a8a, 0x1c1c1e][j % 3], "solid", 0, 0, 0, 8);
    }
    k.box(0, 0.785, -0.36, 0.62, 0.03, 0.16, 0x2a1c14, "gloss");              // chip tray
    for (let i = 0; i < 8; i++)
      k.cyl(-0.26 + i * 0.075, 0.8 + 0.0119, -0.36, 0.019, 0.019, 0.0238, [0xc0392b, 0x2a7a3a, 0x1f4a8a, 0x1c1c1e, 0xe8e2c8, 0x7a2a8a, 0xc9a24a, 0xc0392b][i], "solid", 0, 0, 0, 8);
    k.box(0.45, 0.83, -0.3, 0.16, 0.1, 0.24, 0x14161a, "gloss", 0, 0.3, 0);    // shoe
    k.box(-0.38, 0.775, -0.2, 0.063, 0.003, 0.088, 0xf4f2ec);                  // the dealer's up card
  }
  // opts.noWheel: leave the wheel head off (games/casino.js spins its own
  // rotor, turret and ball in the bowl's place: local (wheelX(), 0.86, 0)).
  function roulette(k, T, ff, opts) {
    wrapKitPack(k);
    const mob = !!CBZ.isMobileDevice;
    k.frame(T.x, ff, T.z, T.yaw);
    const noWheel = !!(opts && opts.noWheel);
    const Lh = 1.25, Dh = 0.6;
    k.box(0, 0.36, 0, 2 * Lh - 0.2, 0.64, 2 * Dh - 0.2, 0x2a1c14, "gloss");    // cabinet
    k.box(0, 0.04, 0, 2 * Lh - 0.3, 0.08, 2 * Dh - 0.3, 0x0e0c0a);
    k.box(0, 0.715, 0, 2 * Lh, 0.07, 2 * Dh, 0x3a2618, "gloss");               // top frame
    k.box(0.35, 0.752, 0, 2 * Lh - 0.9, 0.01, 2 * Dh - 0.16, FELT);            // layout felt
    // the betting grid: 3 x 12 red/black with the zero at the wheel end
    const gx0 = -0.2, cw = (2 * Lh - 1.1) / 12, ch = 0.22;
    for (let r = 0; r < 3; r++) for (let c = 0; c < 12; c++) {
      const n = c * 3 + (3 - r);
      const red = [1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36].indexOf(n) >= 0;
      k.box(gx0 + (c + 0.5) * cw, 0.759, (r - 1) * ch, cw - 0.012, 0.002, ch - 0.012, red ? 0x9a1c1c : 0x121214);
    }
    k.box(gx0 - 0.07, 0.759, 0, 0.1, 0.002, 3 * ch - 0.012, 0x1d7a3a);
    // padded rail round the edge
    for (const e of [-1, 1]) {
      k.cyl(0, 0.79, e * Dh, 0.05, 0.05, 2 * Lh, 0x2a1410, "gloss", 0, 0, Math.PI / 2, mob ? 6 : 8);
      k.cyl(e * Lh, 0.79, 0, 0.05, 0.05, 2 * Dh, 0x2a1410, "gloss", Math.PI / 2, 0, 0, mob ? 6 : 8);
    }
    // the wheel: wood bowl, pocket ring, cone and turret
    const wx = -Lh + 0.48;
    const wSeg = mob ? 18 : 28;
    k.cyl(wx, 0.8, 0, 0.42, 0.4, 0.1, 0x4a2a16, "gloss", 0, 0, 0, wSeg);
    k.torus(wx, 0.852, 0, 0.405, 0.018, 0x2a1810, "gloss", Math.PI / 2, 0, 0, null, mob ? 18 : 32);   // bowl lip
    if (!noWheel) {
    k.cyl(wx, 0.852, 0, 0.36, 0.36, 0.006, 0x2a1c14, "gloss", 0, 0, 0, wSeg);
    for (let i = 0; i < 37; i++) {
      const a = (i / 37) * Math.PI * 2;
      k.box(wx + Math.cos(a) * 0.29, 0.858, Math.sin(a) * 0.29, 0.045, 0.006, 0.07, i === 0 ? 0x1d7a3a : (i % 2 ? 0x9a1c1c : 0x121214), "solid", 0, -a, 0);
    }
    k.cyl(wx, 0.87, 0, 0.1, 0.24, 0.04, 0xc9a24a, "metal", 0, 0, 0, mob ? 12 : 20);
    k.cyl(wx, 0.92, 0, 0.012, 0.03, 0.08, 0xc9a24a, "metal", 0, 0, 0, 8);
    for (let i = 0; i < 4; i++) k.box(wx, 0.955, 0, 0.12, 0.01, 0.01, 0xc9a24a, "metal", 0, i * Math.PI / 4, 0);
    k.sphere(wx + 0.25, 0.866, 0.1, 0.008, 0xf4f2ec, "gloss");
    } else {
      k.cyl(wx, 0.851, 0, 0.385, 0.385, 0.004, 0x1a0f08, "gloss", 0, 0, 0, mob ? 20 : 32);   // ball track floor under the rotor
      for (let i = 0; i < 8; i++) {                                               // the diamond deflectors on the track
        const a = (i / 8) * Math.PI * 2;
        k.box(wx + Math.cos(a) * 0.37, 0.858, Math.sin(a) * 0.37, 0.022, 0.01, 0.012, 0xc9a24a, "metal", 0, -a, 0);
      }
    }
    // chip stacks and the dolly (1 cylinder per stack)
    for (let i = 0; i < 5; i++) k.cyl(0.9 - i * 0.07, 0.765 + 0.0102, -0.45, 0.019, 0.019, 0.0204, [0xc0392b, 0x2a7a3a, 0x1f4a8a, 0xe8e2c8, 0x7a2a8a][i], "solid", 0, 0, 0, 8);
  }
  const SCREEN = [0x2a5a9a, 0x7a2a6a, 0x2a7a5a, 0x8a5a1a, 0x5a2a8a];
  // opts.reels: a mechanical reel window instead of the video screen (games/
  // casino.js mounts three real spinning reels at local (+-0.15|0, 1.34, 0.02)).
  function slot(k, S2, ff, opts) {
    wrapKitPack(k);
    const reels = !!(opts && opts.reels);
    k.frame(S2.x, ff, S2.z, S2.yaw);                                // local +Z = the player's side
    const cab = 0x1c1c22, trim = 0xc9a24a;
    k.box(0, 0.06, 0, 0.62, 0.12, 0.58, 0x0e0e10);                  // plinth
    k.box(0, 0.5, -0.04, 0.6, 0.76, 0.5, cab, "gloss");             // base cabinet
    k.box(0, 0.93, 0.08, 0.6, 0.08, 0.3, 0x24242a, "gloss", 0.28);  // raked button deck
    for (let i = 0; i < 5; i++) k.box(-0.2 + i * 0.1, 0.975, 0.1, 0.06, 0.012, 0.04, [0xe8e2c8, 0xe8e2c8, 0x9fe0ff, 0xffd46a, 0xff5a5a][i], "glow", 0.28);
    k.box(0.2, 0.84, 0.23, 0.08, 0.05, 0.02, 0x0e0e10, "gloss");    // bill acceptor
    if (!reels) k.box(0, 1.34, -0.1, 0.6, 0.78, 0.4, cab, "gloss");             // head cabinet
    else {                                                          // head cabinet opened round the reel recess
      k.box(0, 1.34, -0.19, 0.6, 0.78, 0.22, cab, "gloss");
      for (const e of [-1, 1]) k.box(e * 0.275, 1.34, 0.0, 0.05, 0.78, 0.2, cab, "gloss");
      k.box(0, 1.65, 0.0, 0.5, 0.16, 0.2, cab, "gloss");
      k.box(0, 1.055, 0.0, 0.5, 0.21, 0.2, cab, "gloss");
    }
    if (!reels) {
      k.box(0, 1.34, 0.105, 0.56, 0.62, 0.02, 0x0e0e10, "gloss");     // bezel
      k.box(0, 1.34, 0.117, 0.5, 0.54, 0.004, SCREEN[S2.hue % SCREEN.length], "glow");
    } else {
      // reel window: a chrome bezel round a 0.13 m slot onto the three reels
      // (22-stop strips at r 0.12, three symbols showing), a pay line across
      // it, the paytable glass above and the credit meter below
      k.box(0, 1.34, -0.17, 0.5, 0.36, 0.02, 0x060608);                              // recess back
      k.box(0, 1.215, 0.05, 0.5, 0.11, 0.1, cab, "gloss");                           // fill under the window
      k.box(0, 1.5, 0.05, 0.5, 0.16, 0.1, cab, "gloss");                             // fill over it
      for (const e of [-1, 1]) {
        k.box(0, 1.34 + e * 0.078, 0.108, 0.48, 0.026, 0.024, 0xb8bcc2, "metal");
        k.box(e * 0.228, 1.34, 0.108, 0.026, 0.182, 0.024, 0xb8bcc2, "metal");
      }
      for (const e of [-1, 1]) k.box(e * 0.072, 1.34, 0.1, 0.008, 0.13, 0.01, 0x2a2a30, "metal");  // reel dividers
      k.box(0, 1.34, 0.118, 0.43, 0.005, 0.002, 0xff3a2a, "glow");                   // the pay line
      k.box(0, 1.5, 0.103, 0.46, 0.13, 0.004, SCREEN[S2.hue % SCREEN.length], "glow"); // paytable glass
      k.box(0, 1.215, 0.103, 0.26, 0.045, 0.004, 0xff4a2a, "glow");                  // credit meter
    }
    for (const e of [-1, 1]) k.box(e * 0.3, 1.2, 0.08, 0.012, 1.3, 0.012, trim, "glow");   // LED edge strips
    k.box(0, 1.86, -0.05, 0.58, 0.26, 0.3, cab, "gloss");           // topper
    k.box(0, 1.86, 0.102, 0.52, 0.2, 0.004, SCREEN[(S2.hue + 2) % SCREEN.length], "glow");
    k.cyl(0.24, 2.06, -0.05, 0.03, 0.03, 0.12, 0xff6a3a, "glow", 0, 0, 0, 8);           // candle
    k.box(-0.2, 1.73, 0.1, 0.1, 0.012, 0.02, trim, "metal");
  }
  function lampOver(k, Lp, ff, ceil) {
    const drop = Math.min(1.9, ceil - ff - 0.2);
    if (drop < 0.2) return;
    k.frame(Lp.x, ff, Lp.z, Lp.yaw);
    const y = ceil - ff - drop;
    for (const e of [-1, 1]) k.cyl(e * (Lp.len / 2 - 0.1), y + drop / 2, 0, 0.004, 0.004, drop, 0x6a6e74, "metal", 0, 0, 0, 4);
    k.box(0, y + 0.07, 0, Lp.len, 0.14, 0.36, 0x1a120c, "gloss");                        // hood
    k.box(0, y + 0.14, 0, Lp.len + 0.04, 0.02, 0.4, 0xc9a24a, "metal");
    k.box(0, y + 0.004, 0, Lp.len - 0.1, 0.006, 0.3, 0xfff0d0, "glow");                  // diffuser
  }
  /* THE CAGE IS A CAGE. OWNER: "you can jump straight thru the cage of a
     casino". It was bars and a pane over the counter's front, none of them
     solid, and nothing at its ends: up on the counter and through the bars,
     or round the end of the counter, and you were in with the cash. Now the
     bars over the counter are a wall from the worktop up (the window slot
     under the glass still passes a hand: physics.js wallBetween lets a
     `grille` above the waist through, as it does counter glass), and bars
     run from each end of the counter back to the room's wall, floor to the
     cage's top rail, with a locked gate in one side for the staff (a cage
     door like any interior door: a key, or force it). Made at layout time
     with the counter's own colliders, so they stand while the furniture
     comes and goes. */
  const CAGE_H = 2.42;                               // floor to the top rail
  function cageSolid(lot, F, Cg, cc, hd) {
    const K = CBZ.storeFixtureKit, C = Cg.C;
    if (!K || !CBZ.colliders) return;
    const Lc = Math.max(C.w, C.d), D = Math.min(C.w, C.d);
    const yawC = K.yawOf(C.tx, C.tz);
    const sa = Math.sin(yawC), ca = Math.cos(yawC);
    // counter frame -> world: +X along the counter, +Z to the customer
    const toW = function (lx, lz) { return { x: C.x + lx * ca + lz * sa, z: C.z - lx * sa + lz * ca }; };
    const yT = F.slab + CAGE_H;
    const wall = function (x0, z0, x1, z1, y0, extra) {
      const a = toW(x0, z0), b = toW(x1, z1);
      const c = { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minZ: Math.min(a.z, b.z), maxZ: Math.max(a.z, b.z), y0: y0, y1: yT, grille: true, noStep: true };
      if (extra) Object.assign(c, extra);
      if (CBZ.colliderAdd) CBZ.colliderAdd(c); else CBZ.colliders.push(c);
      return c;
    };
    const zf = D / 2 - 0.05;
    wall(-Lc / 2 - 0.04, zf - 0.04, Lc / 2 + 0.04, zf + 0.04, F.slab + 1.0);
    // the clerk's side: the counter's back edge to the wall behind it, if the
    // counter faces the room (its customer side toward the street door)
    const inDot = sa * F.inx + ca * F.inz;
    if (inDot > -0.7) return;
    const back = F.hDeep - (cc.dep + hd);
    if (!(back > 0.5)) return;
    const zb0 = -D / 2, zb1 = -D / 2 - back;
    const GW = 0.92, gate = back >= GW + 0.5 ? { side: (h01(lot.cx, lot.cz, "cagegate") < 0.5 ? -1 : 1), zc: (zb0 + zb1) / 2 } : null;
    Cg.back = back; Cg.gate = gate;
    for (const sd of [-1, 1]) {
      const x = sd * (Lc / 2 + 0.03);
      if (gate && gate.side === sd) {
        wall(x - 0.04, gate.zc + GW / 2, x + 0.04, zb0, F.slab);
        wall(x - 0.04, zb1, x + 0.04, gate.zc - GW / 2, F.slab);
      } else wall(x - 0.04, zb1, x + 0.04, zb0, F.slab);
    }
    if (!gate || !CBZ.cityUnitDoors || !CBZ.cityUnitDoors.add) return;
    // the gate: a barred leaf hung in the side run, locked to the public
    const x = gate.side * (Lc / 2 + 0.03), p = toW(x, gate.zc);
    const runAlongX = Math.abs(sa) > 0.5;          // the side run goes along the counter's Z: world X when the frame is turned
    const gh = CAGE_H - 0.1;
    const col = { minX: p.x - (runAlongX ? GW / 2 : 0.05), maxX: p.x + (runAlongX ? GW / 2 : 0.05),
                  minZ: p.z - (runAlongX ? 0.05 : GW / 2), maxZ: p.z + (runAlongX ? 0.05 : GW / 2), y0: F.slab, y1: F.slab + gh };
    if (CBZ.colliderAdd) CBZ.colliderAdd(col); else CBZ.colliders.push(col);
    const root = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
    const brass = CBZ.cmat ? CBZ.cmat(0xc9a24a) : new THREE.MeshLambertMaterial({ color: 0xc9a24a });
    const id = "casino-cage:" + Math.round(p.x * 10) + ":" + Math.round(p.z * 10);
    CBZ.cityUnitDoors.add({
      id: id, label: "the cage gate", x: p.x, z: p.z, floorY: F.ff, col: col, root: root,
      runX: runAlongX, w: GW, h: gh, hex: 0xc9a24a, hinge: -1, side: 1, noForce: false,
      // the cashier's keys open it; the public needs a key or a boot
      free: function () { return !!(CBZ.cityKeys && CBZ.cityKeys.has && CBZ.cityKeys.has(id)); },
      leaf: function (Lw, H, hf) {
        const g = new THREE.Group();
        const G = new THREE.BoxGeometry(1, 1, 1);
        const bar = function (x0, y0, w, h, t) { const m = new THREE.Mesh(G, brass); m.scale.set(w, h, t); m.position.set(x0, y0, 0); g.add(m); };
        bar(0.02, H / 2, 0.04, H, 0.04); bar(Lw - 0.02, H / 2, 0.04, H, 0.04);               // stiles
        for (const yy of [0.06, 1.0, H - 0.04]) bar(Lw / 2, yy, Lw, 0.05, 0.04);          // rails
        const n = Math.max(4, Math.round(Lw / 0.12));
        for (let i = 1; i < n; i++) bar(i * Lw / n, H / 2, 0.016, H, 0.016);               // the bars
        const lock = new THREE.Mesh(G, CBZ.cmat ? CBZ.cmat(0x2a2a2e) : brass);
        lock.scale.set(0.09, 0.16, 0.08); lock.position.set(Lw - 0.1, 1.05, 0.03 * hf); g.add(lock);
        return g;
      },
    });
  }
  function cage(k, Cg, ff, group) {
    wrapKitPack(k);
    const K = CBZ.storeFixtureKit, C = Cg.C;
    const Lc = Math.max(C.w, C.d), D = Math.min(C.w, C.d);
    const yawC = K.yawOf(C.tx, C.tz);
    k.frame(C.x, 0, C.z, yawC);                     // counter frame (+Z = the customer)
    const top = K.dressCounter(k, Lc, D, C.top, ff, { clad: 0x2a1c14, trim: 0xc9a24a, work: 0x1a1612, kick: 0x0e0c0a });
    K.till(k, -Lc / 2 + 0.55, top, D);
    // the cage: real breakable glass over the counter, brass bars, a window per station
    const H = 1.05, y0 = top, zf = D / 2 - 0.05;
    k.box(0, y0 + H + 0.03, zf, Lc + 0.04, 0.06, 0.06, 0xc9a24a, "metal");
    if (CBZ.addBreakableGlass && group) {
      const ca = Math.cos(yawC), sa = Math.sin(yawC);
      CBZ.addBreakableGlass(group, {
        world: true, x: C.x + (zf - 0.01) * sa, y: y0 + H / 2 + 0.2, z: C.z + (zf - 0.01) * ca,
        w: Lc, h: H - 0.4, d: 0.03, yaw: yawC, solid: false, view: true, maxBayW: 2.0,
      });
    } else {
      k.box(0, y0 + H / 2 + 0.2, zf - 0.01, Lc, H - 0.4, 0.01, 0, "glass");
    }
    const nb = Math.round(Lc / (CBZ.isMobileDevice ? 0.20 : 0.12));
    for (let i = 0; i <= nb; i++) k.cyl(-Lc / 2 + i * (Lc / nb), y0 + H / 2, zf, 0.008, 0.008, H, 0xc9a24a, "metal", 0, 0, 0, 6);
    // the bars carry on up to the cage's top rail over the window
    const yTop = (ff - 0.06) + CAGE_H, hUp = yTop - (y0 + H + 0.06);
    if (hUp > 0.05) {
      for (let i = 0; i <= nb; i++) k.cyl(-Lc / 2 + i * (Lc / nb), y0 + H + 0.06 + hUp / 2, zf, 0.008, 0.008, hUp, 0xc9a24a, "metal", 0, 0, 0, 6);
      k.box(0, yTop - 0.03, zf, Lc + 0.04, 0.06, 0.06, 0xc9a24a, "metal");
    }
    // ...and back from each end of the counter to the wall: the cage's sides
    if (Cg.back > 0.5) {
      const zb0 = -D / 2, zb1 = -D / 2 - Cg.back, GW = 0.92, yF = ff - 0.06, hS = CAGE_H;
      for (const sd of [-1, 1]) {
        const x = sd * (Lc / 2 + 0.03);
        const spans = (Cg.gate && Cg.gate.side === sd)
          ? [[Cg.gate.zc + GW / 2, zb0], [zb1, Cg.gate.zc - GW / 2]] : [[zb1, zb0]];
        for (const sp of spans) {
          const len = sp[1] - sp[0];
          if (len < 0.05) continue;
          const zc = (sp[0] + sp[1]) / 2, nn = Math.max(1, Math.round(len / (CBZ.isMobileDevice ? 0.20 : 0.12)));
          for (let i = 0; i <= nn; i++) k.cyl(x, yF + hS / 2, sp[0] + i * len / nn, 0.008, 0.008, hS, 0xc9a24a, "metal", 0, 0, 0, 6);
          for (const yy of [0.05, 1.0, hS - 0.03]) k.box(x, yF + yy, zc, 0.04, 0.05, len, 0xc9a24a, "metal");
        }
        // the posts at each end and either side of the gate
        for (const zz of [zb0, zb1].concat(Cg.gate && Cg.gate.side === sd ? [Cg.gate.zc - GW / 2, Cg.gate.zc + GW / 2] : []))
          k.box(x, yF + hS / 2, zz, 0.06, hS, 0.06, 0xc9a24a, "metal");
      }
    }
    k.box(0, y0 + 0.22, zf, Lc, 0.03, 0.04, 0xc9a24a, "metal");     // window sill rail
    for (let i = 0; i < 3; i++) k.cyl(-0.4 + i * 0.4, top + 0.005 + 0.0136, 0.05, 0.019, 0.019, 0.0272, [0xc0392b, 0x2a7a3a, 0x1c1c1e][i], "solid", 0, 0, 0, 8);
    // the cashier's float on the staff side of the glass: strapped $10,000 stacks
    // (city/itemassets.js's real notes, absorbed into the kit's paper finish)
    if (Lc > 1.6 && CBZ.itemAsset && k.absorb) {
      const xs = Lc / 2 - 0.42, zs = -D / 2 + 0.2;
      for (let i = 0; i < 3; i++) {
        const a = CBZ.itemAsset(null, null, { kind: "cashstack", n: [3, 5, 2][i] });
        if (a) k.absorb(a, xs - i * 0.085, top, zs + (i % 2) * 0.02, 0, (i - 1) * 0.05, 0);
      }
    }
  }

  function build(lot) {
    const L = lot._casinoLay; if (!L || L.group) return;
    const root = (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
    const k = kit(); if (!k || !root) return;
    wrapKitPack(k);
    const F = L.F, ff = F.ff;
    L.tables.forEach(function (T) { if (T.kind === "roulette") roulette(k, T, ff); else blackjack(k, T, ff); });
    L.slots.forEach(function (S2) { slot(k, S2, ff); });
    L.stools.forEach(function (s) { stool(k, s.x, s.z, s.h, s.yaw, ff); });
    L.lamps.forEach(function (Lp) { lampOver(k, Lp, ff, F.ceil); });
    const group = new THREE.Group();
    if (L.cage) cage(k, L.cage, ff, group);
    if (L.bar) {
      const VF = CBZ.cityVenueFixtures, B2 = L.bar;
      k.frame(B2.bb.x, ff, B2.bb.z, B2.yaw);
      if (VF && VF.backBar) VF.backBar(k, B2.len, { seed: Math.round(lot.cx * 7 + lot.cz), h: Math.min(2.5, F.ceil - ff - 0.3) });
      // the front counter: panelled face, brass foot rail, stone top
      k.frame(B2.ct.x, ff, B2.ct.z, B2.yaw);
      k.box(0, 0.52, 0, B2.len, 1.04, 0.56, 0x2a1c14, "gloss");
      k.box(0, 1.07, 0.05, B2.len + 0.1, 0.05, 0.7, 0x16181b, "gloss");
      k.cyl(0, 0.2, 0.36, 0.025, 0.025, B2.len, 0xc9a24a, "metal", 0, 0, Math.PI / 2, 10);
      for (let i = 0; i < 5; i++) k.box(-B2.len / 2 + (i + 0.5) * B2.len / 5, 0.14, 0.33, 0.02, 0.12, 0.08, 0xc9a24a, "metal");
    }
    k.build(group);
    root.add(group);
    L.group = group;
    if (CBZ.interiorTrackFixture) { try { CBZ.interiorTrackFixture("casino-floor", lot.building, group); } catch (e) {} }
  }
  function free(lot) {
    const L = lot._casinoLay; if (!L || !L.group) return;
    const grp = L.group;
    if (grp.parent) grp.parent.remove(grp);
    grp.traverse(function (o) { if (o.isMesh && o.geometry) o.geometry.dispose(); });
    L.group = null;
  }
  function runLayout(lot) {
    if (!lot || !lot.building || lot._gamePkg || lot._casinoLay) return;
    try {
      if (CBZ.interiorBounded) CBZ.interiorBounded(lot.building, function () { return layoutInterior(lot); }, "casino-floor");
      else layoutInterior(lot);
    } catch (e) {}
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.7, function () {
    const P = CBZ.player, g = CBZ.game;
    if (!P || !P.pos || !g || g.mode !== "city") return;
    const py = P.pos.y || 0;
    const mob = !!CBZ.isMobileDevice;
    if (PENDING_LAY.length) {
      for (let i = PENDING_LAY.length - 1; i >= 0; i--) {
        const lot = PENDING_LAY[i];
        if (!lot || !lot.building || lot._casinoLay) { PENDING_LAY.splice(i, 1); continue; }
        const tops = lot.building.floorTops;
        const slabY = (tops && tops[0] != null) ? tops[0] : 0;
        if (mob && Math.abs(py - slabY) > VERT_BUILD_R) continue;
        const dx = P.pos.x - lot.cx, dz = P.pos.z - lot.cz;
        if (dx * dx + dz * dz < LAYOUT_R * LAYOUT_R) {
          PENDING_LAY.splice(i, 1);
          runLayout(lot);
          if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
        }
      }
    }
    for (let i = 0; i < LOTS.length; i++) {
      const lot = LOTS[i], L = lot._casinoLay; if (!L) continue;
      const slabY = L.F ? L.F.slab : 0;
      const dy = Math.abs(py - slabY);
      const dx = P.pos.x - lot.cx, dz = P.pos.z - lot.cz, d2 = dx * dx + dz * dz;
      if (!L.group && !L.failed && d2 < BUILD_R * BUILD_R && (!mob || dy < VERT_BUILD_R)) {
        try { build(lot); } catch (e) { L.failed = true; }
      } else if (L.group && (d2 > FREE_R * FREE_R || (mob && dy > VERT_FREE_R))) {
        free(lot);
      }
    }
  });

  function dressCasino(root, lot) {
    if (!lot || !lot.building || lot._casinoDressed) return;
    // a town parcel's record exists before its shell (city/towngen.js builds
    // the shell as a slice job): no size yet = nothing to dress against (the
    // frame came out NaN). The shell dresses it when it lands.
    const bw = lot.building.w, bd = lot.building.d;
    if (!(bw > 0) || !(bd > 0)) return;
    lot._casinoDressed = true;
    const doBuild = function () {
      try { dressExterior(root, lot); } catch (e) {}
      // a game package (core/packages.js, order-88 claim) owns this interior
      if (lot._gamePkg) return;
      // On mobile, defer ALL casino interiors (including downtown!) until player approaches < 28 m
      if (CBZ.isMobileDevice) {
        PENDING_LAY.push(lot);
        return;
      }
      runLayout(lot);
    };
    if (CBZ.isMobileDevice && CBZ.slice && CBZ.slice.stream && CBZ.sliceAt) {
      const rect = { minX: lot.cx - bw / 2 - 8, maxX: lot.cx + bw / 2 + 8, minZ: lot.cz - bd / 2 - 8, maxZ: lot.cz + bd / 2 + 8 };
      const job = CBZ.sliceAt(rect, doBuild, { name: "casino " + Math.round(lot.cx) + "," + Math.round(lot.cz) });
      if (job) job.noFree = true;
      return;
    }
    doBuild();
  }

  // ---- ORDER-90 DRESS PASS --------------------------------------------------
  CBZ.addLandmass(function (city) {
    const A = city || CBZ._settlementArena || (CBZ.city && CBZ.city.arena) || null;
    const root = (city && city.root) || (A && A.root) || null;
    if (!A || !root) return;
    passArena = A;
    CBZ._casinoTables.length = 0;
    CBZ._casinoSlots.length = 0;
    for (let i = 0; i < LOTS.length; i++) free(LOTS[i]);
    LOTS.length = 0;
    PENDING_LAY.length = 0;
    _casinoStations = 0;
    if (CBZ.cityStaffVenue) CBZ.cityStaffVenue("casino", { stations: 0, note: "one croupier per felt, cage, bar, pit" });
    const seen = new Set();
    const scan = function (arr) {
      if (!arr) return;
      for (const lot of arr) {
        if (!lot || lot.kind !== "casino" || !lot.building) continue;
        const key = Math.round(lot.cx) + "," + Math.round(lot.cz);
        if (seen.has(key)) continue; seen.add(key);
        dressCasino(root, lot);
      }
    };
    scan(A.shopLots); scan(A.lots);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  }, 90);

  CBZ.dressCasino = dressCasino;
  /* A TOWN CASINO WHOSE SHELL LANDS AFTER THE PASS. A town is built when you
     come near it, long after the order-90 pass, and a parcel already in sight
     builds its shell at once (city/towngen.js: not "late"), so nothing ever
     laid its floor out: Sundown Palace was an empty room with a counter. The
     town asks here when its shell lands; before this city's pass has run the
     pass itself will dress it. */
  let passArena = null;
  CBZ.dressCasinoLanded = function (root, lot) {
    const A = CBZ.city && CBZ.city.arena;
    if (!A || passArena !== A || !lot || lot._casinoDressed) return;
    dressCasino(root, lot);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  };
  // the furniture, for the one casino a game package dresses itself
  // (games/casino.js, THE GOLDEN ACE): same tables, slots and lamps as every
  // other casino in the world, drawn into the caller's fixture kit.
  CBZ.casinoFixtures = { blackjack: blackjack, roulette: roulette, slot: slot, stool: stool, lamp: lampOver, cage: cage, wheelX: function () { return -1.25 + 0.48; }, FELT: FELT, GOLD: GOLD };
  CBZ.cityCasinoCage = function (lot) {
    if (!lot || lot.kind !== "casino" || !lot._cageSpot) return null;
    const TL = CBZ.cityTill;
    const held = (TL && TL.holds) ? TL.holds(lot, { point: "vault" }) : null;
    return { spot: lot._cageSpot, holds: held ? held.amount : 0, of: held ? held.of : 0 };
  };
  // EXPORT ONLY (probe/preset): what a casino floor stands
  CBZ.cityCasinoAudit = function () {
    return LOTS.map(function (lot) {
      const L = lot._casinoLay;
      let meshes = 0, verts = 0;
      if (L.group) L.group.traverse(function (o) { if (o.isMesh) { meshes++; verts += o.geometry.attributes.position.count; } });
      return { name: lot.building && lot.building.name, tables: L.tables.length, slots: L.slots.length, stools: L.stools.length,
               bar: !!L.bar, cage: !!L.cage, built: !!L.group, meshes: meshes, verts: verts };
    });
  };
})();
