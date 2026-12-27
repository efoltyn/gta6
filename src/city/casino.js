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

  // ---- building-local keepClear / stair / lift helpers ---------------------
  function pushKeepClear(b, r) {
    if (!b || !r) return;
    const x0 = Math.min(r.x0, r.x1), x1 = Math.max(r.x0, r.x1);
    const z0 = Math.min(r.z0, r.z1), z1 = Math.max(r.z0, r.z1);
    if (!(x1 - x0 > 0.01 && z1 - z0 > 0.01)) return;
    const list = b.keepClear || (b.keepClear = []);
    for (let i = 0; i < list.length; i++) {
      const q = list[i];
      if (q && q.x0 != null && Math.abs(q.x0 - x0) < 0.02 && Math.abs(q.x1 - x1) < 0.02 &&
          Math.abs(q.z0 - z0) < 0.02 && Math.abs(q.z1 - z1) < 0.02) return;
    }
    list.push({ x0: x0, x1: x1, z0: z0, z1: z1, local: true });
  }
  function ldToLocalRect(F, l0, l1, d0, d1) {
    const ax = F.tx * l0 + F.inx * d0, az = F.tz * l0 + F.inz * d0;
    const bx = F.tx * l1 + F.inx * d1, bz = F.tz * l1 + F.inz * d1;
    return { x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) };
  }
  function localRectToLD(F, r) {
    const lA = r.x0 * F.tx + r.z0 * F.tz, lB = r.x1 * F.tx + r.z1 * F.tz;
    const dA = r.x0 * F.inx + r.z0 * F.inz, dB = r.x1 * F.inx + r.z1 * F.inz;
    return { l0: Math.min(lA, lB), l1: Math.max(lA, lB), d0: Math.min(dA, dB), d1: Math.max(dA, dB) };
  }
  function liftLocalRect(b) {
    if (!b || b.frame) return null;
    const pk = (CBZ.cityLiftPeek && CBZ.cityLiftPeek(b)) || null;
    if (pk && pk.f) {
      const wt = b.wt != null ? b.wt : 0.4;
      const f = pk.f, V = pk.V || { half: 1.45, dep: 2.2 };
      const hl = (V.half || 1.45) + 0.15, dep = (V.dep || 2.2) + 0.85;
      const ax = f.px - f.nx * wt + f.tx * (pk.lat - hl), az = f.pz - f.nz * wt + f.tz * (pk.lat - hl);
      const cx = f.px - f.nx * (wt + dep) + f.tx * (pk.lat + hl), cz = f.pz - f.nz * (wt + dep) + f.tz * (pk.lat + hl);
      return { x0: Math.min(ax, cx), x1: Math.max(ax, cx), z0: Math.min(az, cz), z1: Math.max(az, cz) };
    }
    const sr = b.shaftRects || [];
    const spR = b.stairPlan && b.stairPlan.rect;
    for (let i = 0; i < sr.length; i++) if (sr[i] && sr[i] !== spR) return sr[i];
    return null;
  }
  // Remove any pre-existing generic brown shop counter (e.g. towngen.js or
  // buildings.js) standing inside our back-of-house band before building BOH.
  function clearOldCounter(b, F, bohDep) {
    if (!b || !Array.isArray(b.colliders)) return 0;
    let n = 0;
    for (let i = b.colliders.length - 1; i >= 0; i--) {
      const c = b.colliders[i];
      if (!c || c.door || c.grille || c.crown) continue;
      if (!(c.y0 <= F.slab + 0.25 && c.y1 >= 0.95 && c.y1 <= 1.38)) continue;
      const cx = (c.minX + c.maxX) / 2, cz = (c.minZ + c.maxZ) / 2;
      const ld = toLD(F, cx, cz);
      if (ld.dep < bohDep - 0.55 || ld.dep > F.hDeep - 0.1) continue;
      b.colliders.splice(i, 1);
      if (CBZ.colliders) { const ci = CBZ.colliders.indexOf(c); if (ci >= 0) CBZ.colliders.splice(ci, 1); }
      if (c.ref && c.ref.isMesh) {
        if (!(CBZ.batchWallHide && CBZ.batchWallHide(c.ref))) c.ref.visible = false;
      }
      n++;
    }
    if (n && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return n;
  }
  // True iff segment (aLat,aDep)->(bLat,bDep) crosses wallDep strictly inside
  // one of the solid partition segments [[s0, s1], ...].
  function segCrossesSolidWall(aLat, aDep, bLat, bDep, wallDep, segs) {
    const denom = bDep - aDep;
    if (Math.abs(denom) < 1e-4) return false;
    const t = (wallDep - aDep) / denom;
    if (!(t > 0.001 && t < 0.999)) return false;
    const cLat = aLat + t * (bLat - aLat);
    for (let i = 0; i < segs.length; i++) {
      const s0 = segs[i][0], s1 = segs[i][1];
      if (s1 - s0 > 0.08 && cLat >= s0 + 0.02 && cLat <= s1 - 0.02) return true;
    }
    return false;
  }

  // ============================================================
  //  LAYOUT (eager, once per casino): where every table, machine, stool and
  //  counter stands, plus the colliders/seats/staff that must exist while
  //  you are elsewhere. Nothing is drawn here.
  // ============================================================
  function isCasinoDown(lot) {
    if (!lot) return false;
    const b = lot.building;
    const g0 = b && b.group;
    const rb = g0 && g0.userData && g0.userData.bld;
    if (CBZ.isBuildingDown) {
      if (CBZ.isBuildingDown(lot, b)) return true;
      if (rb && rb !== b && CBZ.isBuildingDown(lot, rb)) return true;
    }
    if (lot.demolished) return true;
    if (b && (b._tornDown || b.fallen)) return true;
    if (rb && (rb._tornDown || rb.fallen)) return true;
    if (g0 && g0.userData && (g0.userData._cbzDown || g0.userData._cbzGroupHidden)) return true;
    if (g0 && !g0.visible && !g0._cbzFarcullHid) return true;
    return false;
  }
  function dropCasinoCols(cols) {
    if (!cols || !cols.length || !CBZ.colliders) return;
    const set = new Set(cols);
    if (CBZ.colliderRemoveMany) CBZ.colliderRemoveMany(set);
    else {
      const C = CBZ.colliders;
      let w = 0;
      for (let i = 0; i < C.length; i++) if (!set.has(C[i])) C[w++] = C[i];
      C.length = w;
      if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    }
    cols.length = 0;
  }
  function layoutInterior(lot) {
    const b = lot.building;
    if (!b || !b.w || !b.d || isCasinoDown(lot)) return 0;
    const F = frameOf(lot);
    if (F.hDeep < 4 || F.hTan < 3.5) return 0;
    const L = { F: F, tables: [], slots: [], stools: [], bar: null, cage: null, boh: null, lamps: [], cols: [] };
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
      const c = { minX: Math.min(a.x, q.x), maxX: Math.max(a.x, q.x), minZ: Math.min(a.z, q.z), maxZ: Math.max(a.z, q.z), y0: 0, y1: F.ff + y1 };
      L.cols.push(c);
      if (CBZ.colliders) CBZ.colliders.push(c);
    };
    const seat = function (lat, dep, dLat, dDep, h) {
      const p = W(F, lat, dep);
      const yaw = yawOf(F, dLat, dDep);
      L.stools.push({ x: p.x, z: p.z, yaw: yaw, h: h });
      const rec = CBZ.propRegisterSeat ? CBZ.propRegisterSeat(p.x, F.ff, p.z, yaw, "stool", lot, { cushion: h, floorBelow: 0 }) : null;
      return { x: p.x, z: p.z, yaw: yaw, rec: rec };
    };
    const tableStools = [], slotStools = [], barStools = [];
    const staff = [];

    // Street door lateral position + entry lane
    const rawDoorLat = b.localDoor ? (b.localDoor.x * F.tx + b.localDoor.z * F.tz)
      : (b.door && b.door.x != null ? toLD(F, b.door.x, b.door.z).lat : 0);
    const doorLat = Math.max(-(F.hTan - 1.0), Math.min(F.hTan - 1.0, rawDoorLat || 0));
    take(doorLat - 1.4, doorLat + 1.4, -F.hDeep, -F.hDeep + 3.0);

    // Reserve any stair core + stair mouth immediately so nothing cuts across them
    const stR = (b.stairPlan && b.stairPlan.rect) ? localRectToLD(F, b.stairPlan.rect) : null;
    const stMouth = (b.stairPlan && b.stairPlan.mouth) ? localRectToLD(F, b.stairPlan.mouth) : null;
    if (stR) take(stR.l0 - 0.15, stR.l1 + 0.15, stR.d0 - 0.15, stR.d1 + 0.15);
    if (stMouth) take(stMouth.l0 - 0.15, stMouth.l1 + 0.15, stMouth.d0 - 0.15, stMouth.d1 + 0.15);
    const stSide = stR ? (((stR.l0 + stR.l1) / 2 >= 0) ? 1 : -1) : 0;
    const stInner = stR ? (stSide > 0 ? stR.l0 : stR.l1) : 0;

    // If a lift is already built on this shell, reserve its footprint up front
    const preLiftRect = liftLocalRect(b);
    if (preLiftRect && b.lift) {
      const lf = localRectToLD(F, preLiftRect);
      take(lf.l0 - 0.15, lf.l1 + 0.15, lf.d0 - 0.15, lf.d1 + 0.15);
    }

    // ---- BACK-OF-HOUSE (BOH) BAND + SCREENED COUNT ROOM --------------------
    // A full-height solid partition separates the public gaming floor from the
    // back-of-house corridor & count room. When a stair core sits in a back
    // corner, the BOH partition terminates cleanly against the stair core's
    // solid inner wall so the stair mouth stays open to the public floor and
    // the count room sits in the opposite back corner with its vault door
    // facing sideways across the BOH corridor — ZERO sightline from the street
    // door to any safe or count-room door.
    const PT = 0.24, DOOR_W = 1.0, DOOR_H = 2.15;
    const totalDepth = 2 * F.hDeep;
    let countSide = stR ? -stSide : (h01(lot.cx, lot.cz, "cntlat") < 0.5 ? -1 : 1);
    let bohD = totalDepth >= 11.5
      ? Math.min(4.4, Math.max(3.3, totalDepth - 8.2))
      : Math.min(3.8, Math.max(3.1, totalDepth * 0.34));
    if (stR) {
      // Keep BOH partition behind stR.d0 so it meets the stair shaft wall cleanly
      const maxToStair = F.hDeep - stR.d0 - 0.05;
      if (maxToStair >= 3.0) bohD = Math.min(bohD, maxToStair);
    }
    const bohDep = F.hDeep - bohD;
    const computeBoh = function (cSide) {
      const bL0 = stR ? Math.min(cSide * F.hTan, stInner) : -F.hTan;
      const bL1 = stR ? Math.max(cSide * F.hTan, stInner) : F.hTan;
      const bW = bL1 - bL0;
      const wRw = Math.min(4.0, Math.max(3.0, bohD - 0.32));
      const wRd = Math.min(4.2, Math.max(2.65, Math.min(bW - 2.25, F.hTan * 0.52)));
      const vDoorLat = cSide * (F.hTan - wRd);
      const vDoorDep = F.hDeep - wRw / 2 - 0.15;
      const farEnd = cSide > 0 ? bL0 : bL1;
      const corrEdge = vDoorLat - cSide * 0.85;
      const minD = Math.min(farEnd, corrEdge) + DOOR_W / 2 + 0.18;
      const maxD = Math.max(farEnd, corrEdge) - DOOR_W / 2 - 0.18;
      let sdLat = farEnd + cSide * 0.95;
      if (minD <= maxD) sdLat = Math.max(minD, Math.min(maxD, sdLat));
      else sdLat = (farEnd + corrEdge) / 2;
      const makeSegs = function (sl) {
        const out = [];
        if (sl - DOOR_W / 2 - bL0 > 0.1) out.push([bL0, sl - DOOR_W / 2]);
        if (bL1 - (sl + DOOR_W / 2) > 0.1) out.push([sl + DOOR_W / 2, bL1]);
        return out;
      };
      // Pick the staff-door position away from entry sightline that guarantees
      // the ray (street door -> vault door) strikes solid partition wall.
      const tryLats = [sdLat];
      if (minD <= maxD) {
        tryLats.push(cSide > 0 ? minD : maxD);
        tryLats.push(cSide > 0 ? maxD : minD);
        tryLats.push((minD + maxD) / 2);
      }
      let bestLat = sdLat, bestSegs = makeSegs(sdLat), bestOk = false;
      for (let ti = 0; ti < tryLats.length; ti++) {
        const cl = tryLats[ti], sg = makeSegs(cl);
        const ok = segCrossesSolidWall(doorLat, -F.hDeep, vDoorLat, vDoorDep, bohDep, sg);
        if (ok && (!bestOk || Math.abs(cl - doorLat) > Math.abs(bestLat - doorLat))) {
          bestLat = cl; bestSegs = sg; bestOk = true;
        }
      }
      return { cSide: cSide, bL0: bL0, bL1: bL1, bW: bW, wRw: wRw, wRd: wRd,
               vDoorLat: vDoorLat, vDoorDep: vDoorDep, sdLat: bestLat, segs: bestSegs, losOk: bestOk };
    };
    let BOH = computeBoh(countSide);
    if (!BOH.losOk && !stR) {
      const flipped = computeBoh(-countSide);
      if (flipped.losOk) { countSide = -countSide; BOH = flipped; }
    }
    const bohL0 = BOH.bL0, bohL1 = BOH.bL1, bohW = BOH.bW;
    const staffDoorLat = BOH.sdLat, bohSegs = BOH.segs;

    // Remove any generic back-wall counter sitting inside our BOH zone
    clearOldCounter(b, F, bohDep);

    // Draw full-height solid BOH partition walls + staff door + rear window liner
    let bohDoorId = null, cageGateId = null;
    if (typeof b.lbox === "function") {
      const topY = (b.floorTops && b.floorTops[1] != null) ? (b.floorTops[1] - 0.04) : (F.slab + (b.FH > 2.4 ? b.FH : 3.2) - 0.04);
      const BOH_WALL = 0x4a1d22, LINER = 0x3a3e46;
      const SOLID = { solid: true, los: true, cast: false };
      const wallBox = function (l0, l1, d0, d1, y0, y1, hex) {
        if (Math.abs(l1 - l0) < 0.04 || Math.abs(d1 - d0) < 0.04 || y1 - y0 < 0.04) return null;
        const r = ldToLocalRect(F, l0, l1, d0, d1);
        return b.lbox((r.x0 + r.x1) / 2, (y0 + y1) / 2, (r.z0 + r.z1) / 2, r.x1 - r.x0, y1 - y0, r.z1 - r.z0, hex, SOLID);
      };
      // Front BOH partition (left/right of staff door + header over doorway)
      for (let si = 0; si < bohSegs.length; si++) {
        wallBox(bohSegs[si][0], bohSegs[si][1], bohDep - PT / 2, bohDep + PT / 2, F.slab, topY, BOH_WALL);
      }
      wallBox(staffDoorLat - DOOR_W / 2, staffDoorLat + DOOR_W / 2, bohDep - PT / 2, bohDep + PT / 2, F.slab + DOOR_H, topY, BOH_WALL);
      // When abutting a stair core, seal the BOH end wall flush to the stair face
      if (stR) {
        wallBox(stInner - stSide * 0.20, stInner, bohDep - PT / 2, F.hDeep, F.slab, topY, BOH_WALL);
      }
      // Solid back-wall liner across BOH so street/alley windows never expose the count room
      wallBox(bohL0, bohL1, F.hDeep - 0.20, F.hDeep, F.slab, topY, LINER);
      L.boh = { bohDep: bohDep, bohL0: bohL0, bohL1: bohL1, segs: bohSegs, staffDoorLat: staffDoorLat, doorW: DOOR_W, doorH: DOOR_H, pt: PT };

      // Hang the ONE staff-only door (locked to public; keyable or forceable for heists)
      if (CBZ.cityUnitDoors && CBZ.cityUnitDoors.add) {
        const dp = W(F, staffDoorLat, bohDep);
        const runX = Math.abs(F.tx) > 0.5;
        const dCol = {
          minX: dp.x - (runX ? DOOR_W / 2 : 0.06), maxX: dp.x + (runX ? DOOR_W / 2 : 0.06),
          minZ: dp.z - (runX ? 0.06 : DOOR_W / 2), maxZ: dp.z + (runX ? 0.06 : DOOR_W / 2),
          y0: F.slab, y1: F.slab + DOOR_H, door: true,
        };
        if (CBZ.colliderAdd) CBZ.colliderAdd(dCol); else if (CBZ.colliders) CBZ.colliders.push(dCol);
        L.cols.push(dCol);
        const root = (b && b.group && b.group.parent) || (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
        bohDoorId = "casino-boh:" + Math.round(dp.x * 10) + ":" + Math.round(dp.z * 10);
        const doorIdRef = bohDoorId;
        const woodMat = CBZ.cmat ? CBZ.cmat(0x2c1b12) : new THREE.MeshLambertMaterial({ color: 0x2c1b12 });
        const brassMat = CBZ.cmat ? CBZ.cmat(0xc9a24a) : new THREE.MeshLambertMaterial({ color: 0xc9a24a });
        const D = CBZ.cityUnitDoors;
        D.add({
          id: bohDoorId, label: "Staff Only", x: dp.x, z: dp.z, floorY: F.ff, col: dCol, root: root,
          runX: runX, w: DOOR_W - 0.04, h: DOOR_H, hex: 0x2c1b12, hinge: -1, side: 1, noForce: false,
          free: function () { return !!(CBZ.cityKeys && CBZ.cityKeys.has && CBZ.cityKeys.has(doorIdRef)); },
          leaf: function (Lw, Hh, hf) {
            const grp = new THREE.Group();
            const G = D.leafGeometry ? D.leafGeometry(Lw, Hh, hf) : null;
            if (G) {
              const wm = new THREE.Mesh(G.wood, woodMat); wm.receiveShadow = true;
              const bm = new THREE.Mesh(G.brass, brassMat); bm.receiveShadow = true;
              grp.add(wm, bm);
            } else {
              const slab = new THREE.Mesh(new THREE.BoxGeometry(Lw, Hh, 0.05), woodMat);
              slab.position.set(Lw / 2, Hh / 2, 0); grp.add(slab);
              const handle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.04, 0.08), brassMat);
              handle.position.set(Lw - 0.11, 1.02, 0); grp.add(handle);
            }
            const plate = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.09, 0.014), brassMat);
            plate.position.set(Lw / 2, 1.56, -0.032 * hf); grp.add(plate);
            return grp;
          },
        });
      }
    }

    // Reserve the entire BOH band + staff door approach so gaming floor stays out
    take(bohL0 - 0.15, bohL1 + 0.15, bohDep - PT / 2 - 0.25, F.hDeep);
    take(staffDoorLat - 1.15, staffDoorLat + 1.15, bohDep - 1.5, bohDep + 1.2);
    pushKeepClear(b, ldToLocalRect(F, bohL0 - 0.1, bohL1 + 0.1, bohDep - PT / 2 - 0.25, F.hDeep));
    pushKeepClear(b, ldToLocalRect(F, staffDoorLat - 1.0, staffDoorLat + 1.0, bohDep - 1.4, bohDep + 0.4));

    // ---- THE COUNT ROOM INSIDE THE BOH (side-facing, screened from door) ---
    let vaultRec = null, fallbackSafe = null;
    if (CBZ.cityVaultRoom && CBZ.CONFIG.CASINO_VAULT_V1 !== false && bohW >= 4.9 && bohD >= 3.2) {
      try {
        vaultRec = CBZ.cityVaultRoom(lot, {
          tier: "count", kind: "casino", face: "side", side: countSide,
          bohD: bohD, rd: BOH.wRd, rw: BOH.wRw,
          name: (b.name || "the house") + " count room",
          till: { src: lot, point: "vault" },
        });
      } catch (e) { vaultRec = null; }
    }
    if (vaultRec) {
      const V = vaultRec;
      // Escort route (keepers.js): gaming floor -> staff door -> BOH corridor -> vault door
      V.route = function (px, pz) {
        const cur = toLD(F, px, pz);
        const way = [];
        if (cur.dep < bohDep) {
          way.push(W(F, staffDoorLat, bohDep - 0.95));
          way.push(W(F, staffDoorLat, bohDep + 0.95));
        }
        way.push({ x: V.x - V.inx * 0.85, z: V.z - V.inz * 0.85 });
        return way;
      };
      // Count clerk stationed inside the BOH corridor just outside the vault door
      const clkX = V.x - V.inx * 1.1, clkZ = V.z - V.inz * 1.1;
      staff.push({ x: clkX, z: clkZ, face: Math.atan2(-V.inx, -V.inz), job: "count clerk", pose: "table",
                   id: "count", wealth: 0.44, outfit: 0x2a2620, vault: V.id, keys: [V.id, bohDoorId] });
    } else if (CBZ.citySafe && b.group) {
      // Compact shell fallback: real floor/strong safe tucked deep inside the BOH
      const sfLat = countSide * (F.hTan - 0.72), sfDep = F.hDeep - 0.85;
      const sfLocal = W(F, sfLat, sfDep);
      try {
        fallbackSafe = CBZ.citySafe({
          parent: b.group, lx: sfLocal.x - F.ox, ly: F.ff, lz: sfLocal.z - F.oz,
          yaw: yawOf(F, -countSide, 0),
          toWorld: function (lx, lz) { return { x: F.ox + lx, z: F.oz + lz }; },
          gy: 0, floorY: F.ff, grade: "strong", of: 18000, refillDays: 3,
          name: (b.name || "Casino") + " BOH safe", venue: "casino",
          id: "casino-safe:" + Math.round(lot.cx) + "," + Math.round(lot.cz),
        });
      } catch (e) { fallbackSafe = null; }
    }

    // Dev-only LOS sanity check: street-door centre -> count-room/safe door
    // MUST intersect a solid segment of the BOH partition.
    {
      const tgt = vaultRec ? { x: vaultRec.x, z: vaultRec.z } : (fallbackSafe ? { x: fallbackSafe.x, z: fallbackSafe.z } : null);
      if (tgt) {
        const tLD = toLD(F, tgt.x, tgt.z);
        if (!segCrossesSolidWall(doorLat, -F.hDeep, tLD.lat, tLD.dep, bohDep, bohSegs)) {
          if (typeof console !== "undefined" && console.warn) {
            console.warn("[casino BOH] street-door LOS check did not hit solid partition on", b.name || (lot.cx + "," + lot.cz));
          }
        }
      }
    }

    // ---- THE CASHIER CAGE: on the PUBLIC HALL face of the BOH partition ----
    // Positioned against the solid partition run away from the staff door,
    // never overlapping the count room or BOH corridor.
    {
      const solidLo = countSide < 0 ? (bohL0 + 0.35) : (staffDoorLat + DOOR_W / 2 + 0.45);
      const solidHi = countSide < 0 ? (staffDoorLat - DOOR_W / 2 - 0.45) : (bohL1 - 0.35);
      const solidSpan = solidHi - solidLo;
      const wallFace = bohDep - PT / 2;
      const cageD = 0.78;
      let cageBack = 1.48;                                      // room for cashier + 0.92 m side gate
      if (wallFace - cageBack - cageD - (-F.hDeep) < 3.2) cageBack = 1.15;
      const cageDep = wallFace - cageBack - cageD / 2;
      if (solidSpan >= 2.2 && cageDep - cageD / 2 > -F.hDeep + 2.4) {
        const cageW = Math.min(4.2, Math.max(2.2, solidSpan - 0.6));
        const cageLat = (solidLo + solidHi) / 2;
        const cp = W(F, cageLat, cageDep);
        const alongX = Math.abs(F.inx) > 0.5;
        const cw = alongX ? cageD : cageW, cd = alongX ? cageW : cageD;
        if (typeof b.lbox === "function") {
          b.lbox(cp.x - F.ox, F.slab + 0.6, cp.z - F.oz, cw, 1.2, cd, 0x2a1c14, { solid: true, cast: false });
        }
        const C = { x: cp.x, z: cp.z, w: cw, d: cd, top: F.slab + 1.2, tx: F.tx, tz: F.tz, inx: F.inx, inz: F.inz };
        const cc = { lat: cageLat, dep: cageDep };
        const hl = cageW / 2, hd = cageD / 2;
        take(cageLat - hl - 0.45, cageLat + hl + 0.45, cageDep - hd - 1.25, wallFace + 0.1);
        pushKeepClear(b, ldToLocalRect(F, cageLat - hl - 0.3, cageLat + hl + 0.3, cageDep - hd - 0.9, wallFace + 0.1));
        L.cage = { x: C.x, z: C.z, C: C };
        lot._cageSpot = { x: C.x, z: C.z, y: F.slab };
        try { cageGateId = cageSolid(lot, F, L.cage, cc, hd, wallFace, -countSide) || null; } catch (e) {}
        // Move the branch cashier/vendor right behind the new cage counter
        const vp = W(F, cageLat, cageDep + hd + 0.55);
        const vFace = yawOf(F, 0, -1);
        b.vendorSpot = { x: vp.x, z: vp.z, face: vFace };
        if (b.vendor && !b.vendor.dead && b.vendor.pos) {
          b.vendor.pos.x = vp.x; b.vendor.pos.z = vp.z;
          if (b.vendor.group && b.vendor.group.position) {
            b.vendor.group.position.x = vp.x; b.vendor.group.position.z = vp.z; b.vendor.group.rotation.y = vFace;
          }
        }
        // Keep fitout's pendant lights & counter CCTV aligned with the real cage
        if (CBZ.fitoutSiteOf) {
          const site = CBZ.fitoutSiteOf(b);
          const f0 = site && site.floors && site.floors[0];
          if (f0 && f0.info) f0.info.counter = { x: cp.x - F.ox, z: cp.z - F.oz, w: cw, d: cd };
        }
        // Exact register position on the cage counter for till interactions
        const rp = W(F, cageLat - hl + 0.55, cageDep);
        b.registerPos = { x: rp.x, y: F.slab + 1.15, z: rp.z, outX: F.inx, outZ: F.inz, width: 0.44, height: 0.11, depth: 0.34 };
      }
    }

    // If an unbuilt liftPick already exists and does NOT clash with BOH/cage,
    // reserve its footprint so slots/bar/tables avoid it; if it clashes, drop
    // the stale pick so elevators.js re-picks clear of b.keepClear.
    if (preLiftRect && !b.lift) {
      const kList = b.keepClear || [];
      let clashes = false;
      for (let ki = 0; ki < kList.length; ki++) {
        const q = kList[ki];
        if (q && q.x0 != null && preLiftRect.x0 < q.x1 + 0.1 && preLiftRect.x1 > q.x0 - 0.1 &&
            preLiftRect.z0 < q.z1 + 0.1 && preLiftRect.z1 > q.z0 - 0.1) { clashes = true; break; }
      }
      if (clashes && b.group && b.group.userData && b.group.userData.liftPick !== undefined) {
        delete b.group.userData.liftPick;
      } else if (!clashes) {
        const lf = localRectToLD(F, preLiftRect);
        take(lf.l0 - 0.15, lf.l1 + 0.15, lf.d0 - 0.15, lf.d1 + 0.15);
      }
    }

    // ---- SLOT BANKS: a wall row, then a back-to-back island if the room is wide
    const s = h01(lot.cx, lot.cz, "slotside") < 0.5 ? -1 : 1;
    let slotWallD0 = 1e9, slotWallD1 = -1e9, slotIslD0 = 1e9, slotIslD1 = -1e9;
    const slotAt = function (lat, dep, dLat, isIsland) {
      if (!free(lat - 0.36, lat + 0.36, dep - 0.34, dep + 0.34)) return false;
      const sl = lat + dLat * 0.75;                              // the stool in front of it
      if (!free(sl - 0.3, sl + 0.3, dep - 0.3, dep + 0.3)) return false;
      take(lat - 0.36, lat + 0.36, dep - 0.34, dep + 0.34); take(sl - 0.3, sl + 0.3, dep - 0.3, dep + 0.3);
      const p = W(F, lat, dep);
      L.slots.push({ x: p.x, z: p.z, yaw: yawOf(F, dLat, 0), hue: L.slots.length });
      CBZ._casinoSlots.push({ x: p.x, y: F.ff != null ? F.ff : F.slab, z: p.z, yaw: yawOf(F, dLat, 0), kind: "sl", lot: lot });
      collide(lat - 0.3, lat + 0.3, dep - 0.3, dep + 0.3, 1.9);
      const stRec = seat(sl, dep, -dLat, 0, 0.68);
      if (stRec) slotStools.push(stRec);
      if (isIsland) { if (dep < slotIslD0) slotIslD0 = dep; if (dep > slotIslD1) slotIslD1 = dep; }
      else { if (dep < slotWallD0) slotWallD0 = dep; if (dep > slotWallD1) slotWallD1 = dep; }
      return true;
    };
    const wallLat = s * (F.hTan - 0.38);
    for (let d = -F.hDeep + 3.2; d <= bohDep - 0.8 && L.slots.length < 10; d += 0.74) slotAt(wallLat, d, -s, false);
    if (slotWallD0 <= slotWallD1) {
      pushKeepClear(b, ldToLocalRect(F, s * F.hTan, s * (F.hTan - 1.55), slotWallD0 - 0.4, slotWallD1 + 0.4));
    }
    if (F.hTan >= 6.2) {
      const iLat = s * (F.hTan - 3.1);
      const nIsland = Math.min(6, Math.floor((bohDep + F.hDeep - 4.4) / 0.74));
      for (let i = 0; i < nIsland; i++) {
        const d = -F.hDeep + 3.6 + i * 0.74;
        if (d > bohDep - 1.0) break;
        if (!free(iLat - 0.7, iLat + 0.7, d - 0.35, d + 0.35)) continue;
        slotAt(iLat + s * 0.37, d, s, true);                     // faces the wall row across its aisle
        slotAt(iLat - s * 0.37, d, -s, true);                    // faces the pit
      }
      if (slotIslD0 <= slotIslD1) {
        pushKeepClear(b, ldToLocalRect(F, iLat - 1.45, iLat + 1.45, slotIslD0 - 0.4, slotIslD1 + 0.4));
      }
    }

    // ---- THE BAR: the other side wall, toward the back ----------------------
    const bs = -s;
    const barHallSpan = Math.max(2.4, (bohDep + F.hDeep) - 3.8);
    const BL = Math.min(4.2, barHallSpan * 0.72);
    for (let d = bohDep - 0.8 - BL / 2; d > -F.hDeep + 3.0 + BL / 2 && !L.bar; d -= 0.5) {
      const wallL = bs * F.hTan, cLat = bs * (F.hTan - 1.35);
      if (!free(wallL, bs * (F.hTan - 2.4), d - BL / 2 - 0.3, d + BL / 2 + 0.3)) continue;
      take(wallL, bs * (F.hTan - 2.4), d - BL / 2 - 0.3, d + BL / 2 + 0.3);
      pushKeepClear(b, ldToLocalRect(F, wallL, bs * (F.hTan - 2.4), d - BL / 2 - 0.3, d + BL / 2 + 0.3));
      const bb = W(F, bs * F.hTan, d), ct = W(F, cLat, d);
      L.bar = { bb: bb, ct: ct, len: BL, yaw: yawOf(F, -bs, 0), cLat: cLat, dep: d, bs: bs };
      collide(bs * (F.hTan - 0.5), wallL, d - BL / 2, d + BL / 2, 2.4);                  // back bar
      collide(cLat - 0.3, cLat + 0.3, d - BL / 2, d + BL / 2, 1.1);                        // counter
      const n = Math.floor((BL - 0.4) / 0.65);
      for (let i = 0; i < n; i++) {
        const stRec = seat(cLat - bs * 0.72, d - BL / 2 + 0.4 + (i + 0.5) * ((BL - 0.8) / n), bs, 0, 0.78);
        if (stRec) barStools.push(stRec);
      }
      const bt = W(F, bs * (F.hTan - 0.75), d);
      staff.push({ x: bt.x, z: bt.z, face: yawOf(F, -bs, 0), job: "bartender", pose: "table", id: "bar", wealth: 0.36, outfit: 0x5a3a22 });
    }

    // ---- THE PIT: blackjack + roulette on a grid, dealers toward the back ---
    const roll = h01(lot.cx, lot.cz, 7734);
    const want = Math.min(6, 2 + Math.floor(roll * 3) + (F.hTan * F.hDeep > 60 ? 2 : 0));
    const cands = [];
    for (let d = -F.hDeep + 4.4; d <= bohDep - 1.8; d += 3.5)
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
      const thisTableStools = [];
      if (!roulette) {
        for (let j = 0; j < 5; j++) {
          const a = Math.PI * (0.15 + 0.7 * j / 4);
          const sl = lat - Math.cos(a) * 1.42, sd = d + 0.45 - Math.sin(a) * 1.34;
          const stRec = seat(sl, sd, lat - sl, d - sd, 0.68);
          if (stRec) thisTableStools.push(stRec);
        }
      } else {
        for (let j = 0; j < 4; j++) {
          const stRec = seat(lat - 0.9 + j * 0.6, d - 1.05, 0, 1, 0.68);
          if (stRec) thisTableStools.push(stRec);
        }
      }
      tableStools.push(thisTableStools);
      const dl = W(F, lat, d + (roulette ? 0.95 : 0.85));
      staff.push({ x: dl.x, z: dl.z, face: yawOf(F, 0, -1), job: "croupier", pose: "deal", id: "deal:" + (L.tables.length - 1), wealth: 0.42, outfit: 0x2a2620 });
      L.lamps.push({ x: p.x, z: p.z, yaw: T.yaw, len: roulette ? 2.2 : 1.8 });
    }
    if (L.tables.length) {
      const t0 = toLD(F, L.tables[0].x, L.tables[0].z);
      const pbDep = Math.min(bohDep - 1.2, t0.dep + 1.9);
      const pbLat = Math.max(-(F.hTan - 1.2), Math.min(F.hTan - 1.2, t0.lat + (t0.lat > 0 ? -1 : 1) * 1.9));
      const pb = W(F, pbLat, pbDep);
      const pbKeys = [];
      if (vaultRec) pbKeys.push(vaultRec.id);
      if (bohDoorId) pbKeys.push(bohDoorId);
      if (cageGateId) pbKeys.push(cageGateId);
      staff.push({ x: pb.x, z: pb.z, face: yawOf(F, t0.lat > 0 ? 1 : -1, -1), job: "pit boss", pose: "foldarms",
                   id: "pit", wealth: 0.55, outfit: 0x1c1e24, vault: vaultRec ? vaultRec.id : null, keys: pbKeys });
    }

    if (CBZ.cityStaffPost) {
      const key = Math.round(lot.cx) + "_" + Math.round(lot.cz);
      const houseName = b.name || "Casino";
      for (let i = 0; i < staff.length; i++) {
        const p = staff[i];
        const keys = p.keys && p.keys.length ? p.keys.slice() : null;
        CBZ.cityStaffPost({
          venue: "casino", id: "casino:" + key + ":" + p.id, job: p.job,
          archetype: p.job === "pit boss" ? "professional" : "merchant",
          x: p.x, z: p.z, face: p.face, pose: p.pose,
          opts: { wealth: p.wealth, outfit: p.outfit, aggr: p.job === "pit boss" ? 0.3 : 0.1 },
          after: (p.vault || keys) ? (function (vid, ks, nm) {
            return function (ped) {
              if (vid) ped._vaultStaff = vid;
              if (ks && CBZ.cityKeys && CBZ.cityKeys.givePed) {
                for (let ki = 0; ki < ks.length; ki++) {
                  if (!ks[ki]) continue;
                  const lbl = ks[ki].indexOf("vault:") === 0 ? ("Count Room Key, " + nm)
                    : ks[ki].indexOf("casino-boh:") === 0 ? ("Staff Key, " + nm) : ("Cage Key, " + nm);
                  CBZ.cityKeys.givePed(ped, ks[ki], lbl);
                }
              }
            };
          })(p.vault, keys, houseName) : null,
        });
      }
      _casinoStations += staff.length;

      // ---- SEATED CASINO PATRONS (gamblers at pit tables, slots, bar) ------
      // Phone-capped so mobile stays light; deterministic via h01 (no Math.random).
      const phone = !!(CBZ.isMobileDevice || CBZ.deviceClass === "phone");
      const maxPatrons = phone ? 3 : 6;
      const patronPicks = [];
      // 1-2 seated gamblers per table (leaving plenty of open stools for player)
      for (let ti = 0; ti < tableStools.length && patronPicks.length < Math.max(1, maxPatrons - 2); ti++) {
        const ts = tableStools[ti];
        if (!ts || !ts.length) continue;
        const idxA = Math.floor(h01(lot.cx + ti * 3.1, lot.cz, "patT1") * ts.length) % ts.length;
        patronPicks.push({ st: ts[idxA], kind: "table" });
        if (!phone && ts.length >= 4 && patronPicks.length < maxPatrons - 2) {
          const idxB = (idxA + 2) % ts.length;
          if (h01(lot.cx + ti * 5.7, lot.cz, "patT2") > 0.35) patronPicks.push({ st: ts[idxB], kind: "table" });
        }
      }
      // 1-2 slot players
      if (slotStools.length && patronPicks.length < maxPatrons) {
        const nSl = Math.min(phone ? 1 : 2, maxPatrons - patronPicks.length, slotStools.length);
        for (let si = 0; si < nSl; si++) {
          const idx = Math.floor(h01(lot.cx + si * 7.3, lot.cz, "patSl") * slotStools.length) % slotStools.length;
          const pick = slotStools[(idx + si * 2) % slotStools.length];
          if (pick && patronPicks.every(function (x) { return x.st !== pick; })) patronPicks.push({ st: pick, kind: "slot" });
        }
      }
      // 1 bar patron
      if (barStools.length && patronPicks.length < maxPatrons) {
        const idx = Math.floor(h01(lot.cx, lot.cz + 4.1, "patBar") * barStools.length) % barStools.length;
        patronPicks.push({ st: barStools[idx], kind: "bar" });
      }
      const OUTFITS = [0x2a2434, 0x3b2226, 0x1e2c3a, 0x3a3224, 0x22342c, 0x2e2a28];
      const ARCHS = ["civilian", "professional", "rich"];
      for (let pi = 0; pi < patronPicks.length; pi++) {
        const pk = patronPicks[pi], st = pk.st;
        const r = h01(lot.cx + pi * 11.3, lot.cz - pi * 4.7, "patR");
        const hi = pk.kind === "table" && r > 0.58;
        CBZ.cityStaffPost({
          venue: "casino", id: "casino:" + key + ":patron:" + pi,
          job: hi ? "high roller" : "patron",
          archetype: hi ? "rich" : ARCHS[pi % ARCHS.length],
          x: st.x, z: st.z, face: st.yaw,
          seat: st.rec || null, pose: st.rec ? null : "sit",
          near: phone ? 55 : 90, far: phone ? 95 : 145,
          opts: { wealth: hi ? 0.82 : (0.35 + r * 0.35), outfit: OUTFITS[pi % OUTFITS.length], aggr: 0.08 },
        });
      }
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
    if (VF && VF.barStool) { VF.barStool(k, 0, 0, h, { pad: 0x5a1a1e, metal: 0xb08a4a, back: true }); return; }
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
    // two carved pedestals on plinths, a rail between them, the apron, the top
    const WD = 0x3a2114, WL = 0x4e2e1c, BR = 0xb08a4a, soft = mob ? 0 : 0.006, sgP = mob ? 14 : 26;
    for (const e of [-1, 1]) {
      const x = e * (Lh - 0.42); k.pill(x, 0.04, 0, 0.5, 0.9, 0.08, WD, "gloss", -Math.PI / 2, 3, 0.05, 0, 0, soft); k.pill(x, 0.1, 0, 0.4, 0.78, 0.05, WL, "gloss", -Math.PI / 2, 3, 0.05, 0, 0, soft);
      for (const q of [-1, 1]) { k.lathe(x, 0.12, q * 0.24, [[0.1, 0], [0.105, 0.03], [0.07, 0.07], [0.062, 0.12], [0.092, 0.22], [0.1, 0.3], [0.075, 0.38], [0.055, 0.42], [0.08, 0.46], [0.09, 0.48]], WL, "gloss", sgP); k.torus(x, 0.565, q * 0.24, 0.058, 0.008, BR, "metal", Math.PI / 2, 0, 0, null, sgP); }
    }
    k.box(0, 0.15, 0, 2 * Lh - 1.1, 0.06, 0.12, WD, "gloss");
    k.box(0, 0.645, 0, 2 * Lh - 0.16, 0.1, 2 * Dh - 0.16, WL, "gloss"); for (const e of [-1, 1]) { k.box(0, 0.645, e * (Dh - 0.078), 2 * Lh - 0.3, 0.05, 0.008, WD, "gloss"); k.box(0, 0.605, e * (Dh - 0.076), 2 * Lh - 0.2, 0.008, 0.01, BR, "metal"); }
    k.pill(0, 0.715, 0, 2 * Lh, 2 * Dh, 0.07, WD, "gloss", -Math.PI / 2, 4, 0.12);
    k.box(0.45, 0.752, 0, 1.56, 0.01, 2 * Dh - 0.14, FELT);                   // layout felt
    // the layout, printed: 3 x 12 numbers from x -0.2, the zero at the wheel
    // end, the outside bets on the players' side (city/screens.js "rlfelt")
    if (CBZ.screens) k.box(0.44, 0.7585, 0, 1.52, 0.003, 1.04, "rlfelt", "print");
    // padded rail round the edge
    const RP = []; for (let i = 0; i <= (mob ? 24 : 44); i++) { const a = i / (mob ? 24 : 44) * Math.PI * 2, c = Math.cos(a), s1 = Math.sin(a), p = 0.16; RP.push([Math.sign(c) * Math.pow(Math.abs(c), p) * Lh, 0.785, Math.sign(s1) * Math.pow(Math.abs(s1), p) * Dh]); }
    k.tube(RP, 0.048, 0x2a1410, "gloss", mob ? 60 : 140, mob ? 6 : 9);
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
  /* A SLOT MACHINE: a gloss cabinet with a player's shelf in front of it (five
     bet buttons and the big one that spins), the note acceptor and the ticket
     mouth under the glass, the game, the pay table between its two speakers,
     and the machine's name on a sign on top with the attendant's lamp.
     opts.reels: a window onto three real reels instead of the game's glass
     (games/casino.js mounts them at local (+-0.144 | 0, 1.34, -0.03), r 0.12). */
  const TRIM = [0xff4a3a, 0x3ab8ff, 0xc06aff, 0x5ae07a];
  function slot(k, S2, ff, opts) {
    wrapKitPack(k);
    const reels = !!(opts && opts.reels), mob = !!CBZ.isMobileDevice, n = S2.hue % 4, lit = !!CBZ.screens;
    k.frame(S2.x, ff, S2.z, S2.yaw);                                // local +Z = the player's side
    const CAB = 0x17171d, IN = 0x23232b, CHR = 0xc4c9d0, on1 = lit ? CBZ.screens.lamp : function (c) { return c; }, LED = on1(TRIM[n]), Z = 0.1;
    k.box(0, 0.04, -0.02, 0.54, 0.08, 0.46, 0x0a0a0c);              // the plinth, set back
    const side = [[-0.28, 0.08], [0.2, 0.08], [0.23, 0.11], [0.23, 0.7], [0.3, 0.79], [0.3, 0.85], [0.13, 0.95], [0.13, 1.72], [0.08, 1.78], [-0.24, 1.78], [-0.28, 1.74]];
    for (const e of [-1, 1]) k.prof(side, e > 0 ? 0.26 : -0.31, e > 0 ? 0.31 : -0.26, CAB, "gloss", mob ? 0 : 0.006);
    // between the cheeks: the base with its shelf, then the head (cut round the reels)
    k.prof([[-0.27, 0.09], [0.215, 0.09], [0.215, 0.7], [0.285, 0.79], [0.285, 0.845], [Z, 0.94], [Z, 1.0], [-0.27, 1.0]], -0.262, 0.262, IN, "gloss");
    if (!reels) k.box(0, 1.385, -0.085, 0.524, 0.77, 0.37, IN, "gloss");
    else {
      k.box(0, 1.385, -0.22, 0.524, 0.77, 0.1, IN, "gloss");
      k.box(0, 1.13, -0.035, 0.524, 0.27, 0.27, IN, "gloss");
      k.box(0, 1.595, -0.035, 0.524, 0.35, 0.27, IN, "gloss");
      for (const e of [-1, 1]) k.box(e * 0.241, 1.34, -0.035, 0.044, 0.16, 0.27, IN, "gloss");
      k.box(0, 1.34, -0.168, 0.44, 0.16, 0.006, 0x050506);
    }
    k.box(0, 1.775, -0.1, 0.52, 0.012, 0.34, CAB, "gloss");
    // the light down each cheek's edge, and the chrome beside it
    for (const e of [-1, 1]) {
      const x = e * 0.285;
      k.box(x, 0.4, 0.2325, 0.014, 0.56, 0.006, LED, "glow"); k.box(x, 1.335, 0.1325, 0.014, 0.75, 0.006, LED, "glow");
      for (const q of [-1, 1]) { k.box(x + q * 0.012, 0.4, 0.232, 0.006, 0.58, 0.01, CHR, "metal"); k.box(x + q * 0.012, 1.335, 0.132, 0.006, 0.77, 0.01, CHR, "metal"); }
    }
    // the belly door: a dark pane in a chrome frame, the machine's name in it, its lock
    k.box(0, 0.4, 0.2165, 0.47, 0.53, 0.006, CHR, "metal"); k.box(0, 0.4, 0.221, 0.45, 0.51, 0.006, 0x08080b, "gloss");
    if (lit) k.box(0, 0.45, 0.2245, 0.42, 0.105, 0.004, "top" + n, "screen");
    k.cyl(0.195, 0.23, 0.225, 0.011, 0.011, 0.01, CHR, "metal", Math.PI / 2, 0, 0, 10);
    k.box(0, 0.2, 0.225, 0.3, 0.014, 0.006, 0x2c2c34, "metal");                              // the cash door's seam
    // the shelf: a chrome lip, its buttons lying on the slope
    k.cyl(0, 0.848, 0.289, 0.011, 0.011, 0.52, CHR, "metal", 0, 0, Math.PI / 2, mob ? 6 : 10);
    const SL = 0.4730, on = function (u, t, h) { return [u, 0.892 + t * 0.4556 + h * 0.8902, 0.1935 - t * 0.8902 + h * 0.4556]; };   // (along, up the slope, off it)
    for (let i = 0; i < 5; i++) {
      const p = on(-0.205 + i * 0.062, 0, 0.003), q = on(-0.205 + i * 0.062, 0, 0.009);
      k.box(p[0], p[1], p[2], 0.054, 0.008, 0.05, CHR, "metal", SL); k.box(q[0], q[1], q[2], 0.044, 0.008, 0.04, on1([0xfff2d0, 0xfff2d0, 0x9fe0ff, 0x9fe0ff, 0xffd46a][i]), "glow", SL);
    }
    { const p = on(0.175, 0, 0.005), q = on(0.175, 0, 0.013), sg = mob ? 14 : 24; k.cyl(p[0], p[1], p[2], 0.046, 0.05, 0.012, CHR, "metal", SL, 0, 0, sg); k.cyl(q[0], q[1], q[2], 0.036, 0.039, 0.014, on1(0xff3b2a), "glow", SL, 0, 0, sg); }
    // the riser under the glass: note acceptor, ticket mouth, the players' card, a jack
    k.box(0.15, 1.05, Z + 0.012, 0.12, 0.062, 0.024, 0x101014, "gloss"); k.box(0.15, 1.044, Z + 0.0255, 0.088, 0.009, 0.004, on1(0x5aff8a), "glow"); k.box(0.15, 1.062, Z + 0.0255, 0.05, 0.006, 0.003, 0xd8dce0);
    k.box(-0.02, 1.05, Z + 0.008, 0.1, 0.04, 0.016, 0x101014, "gloss"); k.box(-0.02, 1.05, Z + 0.0175, 0.078, 0.007, 0.003, on1(0x9ad0ff), "glow");
    k.box(-0.17, 1.05, Z + 0.006, 0.09, 0.05, 0.012, 0x101014, "gloss"); k.box(-0.17, 1.058, Z + 0.0135, 0.062, 0.02, 0.003, on1(0xff7a3a), "glow"); k.box(-0.17, 1.035, Z + 0.0135, 0.05, 0.004, 0.003, 0x000000);
    if (!reels) {
      k.box(0, 1.34, Z + 0.006, 0.522, 0.336, 0.014, CHR, "metal"); k.box(0, 1.34, Z + 0.011, 0.51, 0.324, 0.012, 0x050506, "gloss");
      k.box(0, 1.34, 0.117, 0.5, 0.3125, 0.004, lit ? "slot" + n : 0x7a2a6a, lit ? "screen" : "glow");
    } else {
      // the window: a chrome surround 0.43 x 0.13 onto the reels, their dividers, the pay line
      for (const e of [-1, 1]) {
        k.cyl(0, 1.34 + e * 0.073, Z + 0.004, 0.012, 0.012, 0.47, CHR, "metal", 0, 0, Math.PI / 2, mob ? 6 : 10);
        k.cyl(e * 0.225, 1.34, Z + 0.004, 0.012, 0.012, 0.146, CHR, "metal", 0, 0, 0, mob ? 6 : 10);
        k.box(e * 0.072, 1.34, Z - 0.006, 0.01, 0.13, 0.008, 0x2a2a30, "metal");
      }
      k.box(0, 1.34, 0.1, 0.43, 0.004, 0.003, on1(0xff3a2a), "glow");
      k.box(0, 1.215, Z + 0.001, 0.3, 0.062, 0.004, CHR, "metal"); k.box(0, 1.215, Z + 0.0025, 0.29, 0.052, 0.005, 0x0a0606, "gloss");   // the credit meter's bezel
      if (lit) k.box(0, 1.46, Z + 0.002, 0.42, 0.075, 0.004, "top" + n, "screen");
    }
    // the pay table between two speakers
    k.box(0, 1.63, Z + 0.004, 0.33, 0.21, 0.01, CHR, "metal");
    k.box(0, 1.63, Z + 0.009, 0.316, 0.1975, 0.004, lit ? "pays" : 0x2a5a9a, lit ? "screen" : "glow");
    for (const e of [-1, 1]) { k.cyl(e * 0.212, 1.63, Z + 0.004, 0.034, 0.034, 0.01, 0x0c0c0f, "solid", Math.PI / 2, 0, 0, mob ? 10 : 18); k.torus(e * 0.212, 1.63, Z + 0.008, 0.035, 0.004, CHR, "metal", 0, 0, 0, null, mob ? 10 : 18); k.cyl(e * 0.212, 1.63, Z + 0.0095, 0.012, 0.016, 0.004, CHR, "metal", Math.PI / 2, 0, 0, 10); }
    // the sign on top, the same from behind, and the lamp that calls the attendant
    for (const e of [-1, 1]) k.cyl(e * 0.16, 1.8, -0.06, 0.012, 0.012, 0.06, CHR, "metal", 0, 0, 0, 8);
    k.pill(0, 1.91, -0.06, 0.62, 0.18, 0.09, CHR, "metal", 0, mob ? 5 : 9); k.pill(0, 1.91, -0.06, 0.6, 0.16, 0.1, LED, "glow", 0, mob ? 5 : 9); k.pill(0, 1.91, -0.06, 0.584, 0.144, 0.104, 0x0a0608, "solid", 0, mob ? 5 : 9);
    if (lit) k.box(0, 1.91, -0.06, 0.5, 0.125, 0.11, "top" + n, "screen");
    k.cyl(0.21, 2.01, -0.06, 0.024, 0.03, 0.03, CHR, "metal", 0, 0, 0, 10); k.cyl(0.21, 2.045, -0.06, 0.021, 0.021, 0.045, on1(0xffa63a), "glow", 0, 0, 0, 10); k.cyl(0.21, 2.085, -0.06, 0.021, 0.021, 0.035, 0xf4f4ee, "glow", 0, 0, 0, 10); k.cyl(0.21, 2.105, -0.06, 0.012, 0.022, 0.01, CHR, "metal", 0, 0, 0, 10);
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
  function cageSolid(lot, F, Cg, cc, hd, wallDep, prefGateSide) {
    const K = CBZ.storeFixtureKit, C = Cg.C;
    if (!K || !CBZ.colliders) return null;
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
      if (lot._casinoLay && lot._casinoLay.cols) lot._casinoLay.cols.push(c);
      else (lot._casinoCols || (lot._casinoCols = [])).push(c);
      return c;
    };
    const zf = D / 2 - 0.05;
    wall(-Lc / 2 - 0.04, zf - 0.04, Lc / 2 + 0.04, zf + 0.04, F.slab + 1.0);
    // the clerk's side: the counter's back edge to the wall behind it (the BOH
    // partition when present, else the exterior back wall)
    const inDot = sa * F.inx + ca * F.inz;
    if (inDot > -0.7) return null;
    const back = (wallDep != null ? wallDep : F.hDeep) - (cc.dep + hd);
    if (!(back > 0.5)) return null;
    const zb0 = -D / 2, zb1 = -D / 2 - back;
    const gSide = (prefGateSide === -1 || prefGateSide === 1) ? prefGateSide : (h01(lot.cx, lot.cz, "cagegate") < 0.5 ? -1 : 1);
    const GW = 0.92, gate = back >= GW + 0.5 ? { side: gSide, zc: (zb0 + zb1) / 2 } : null;
    Cg.back = back; Cg.gate = gate;
    for (const sd of [-1, 1]) {
      const x = sd * (Lc / 2 + 0.03);
      if (gate && gate.side === sd) {
        wall(x - 0.04, gate.zc + GW / 2, x + 0.04, zb0, F.slab);
        wall(x - 0.04, zb1, x + 0.04, gate.zc - GW / 2, F.slab);
      } else wall(x - 0.04, zb1, x + 0.04, zb0, F.slab);
    }
    if (!gate || !CBZ.cityUnitDoors || !CBZ.cityUnitDoors.add) return null;
    // the gate: a barred leaf hung in the side run, locked to the public
    const x = gate.side * (Lc / 2 + 0.03), p = toW(x, gate.zc);
    const runAlongX = Math.abs(sa) > 0.5;          // the side run goes along the counter's Z: world X when the frame is turned
    const gh = CAGE_H - 0.1;
    const col = { minX: p.x - (runAlongX ? GW / 2 : 0.05), maxX: p.x + (runAlongX ? GW / 2 : 0.05),
                  minZ: p.z - (runAlongX ? 0.05 : GW / 2), maxZ: p.z + (runAlongX ? 0.05 : GW / 2), y0: F.slab, y1: F.slab + gh };
    if (CBZ.colliderAdd) CBZ.colliderAdd(col); else CBZ.colliders.push(col);
    if (lot._casinoLay && lot._casinoLay.cols) lot._casinoLay.cols.push(col);
    else (lot._casinoCols || (lot._casinoCols = [])).push(col);
    const root = (lot && lot.building && lot.building.group && lot.building.group.parent) || (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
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
    return id;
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
    const L = lot._casinoLay; if (!L || L.group || isCasinoDown(lot)) return;
    const root = (lot.building && lot.building.group && lot.building.group.parent) || (CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene;
    const k = kit(); if (!k || !root) return;
    wrapKitPack(k);
    const F = L.F, ff = F.ff;
    L.tables.forEach(function (T) { if (T.kind === "roulette") roulette(k, T, ff); else blackjack(k, T, ff); });
    L.slots.forEach(function (S2) { slot(k, S2, ff); });
    L.stools.forEach(function (s) { stool(k, s.x, s.z, s.h, s.yaw, ff); });
    L.lamps.forEach(function (Lp) { lampOver(k, Lp, ff, F.ceil); });
    const group = new THREE.Group();
    if (L.cage) cage(k, L.cage, ff, group);
    // Mahogany door casing, brass threshold & baseboard trim on the BOH partition
    if (L.boh) {
      const BH = L.boh, dp = W(F, BH.staffDoorLat, BH.bohDep);
      const yawP = yawOf(F, 0, -1);
      k.frame(dp.x, ff, dp.z, yawP);
      const dw = BH.doorW, dh = BH.doorH, pt = BH.pt + 0.04;
      for (const sd of [-1, 1]) k.box(sd * (dw / 2 + 0.04), dh / 2, 0, 0.08, dh + 0.06, pt, 0x1c1410, "gloss");
      k.box(0, dh + 0.04, 0, dw + 0.16, 0.08, pt, 0x1c1410, "gloss");
      k.box(0, 0.008, 0, dw, 0.016, BH.pt, 0xc9a24a, "metal");
      // Brass dado/wainscot rail along each solid segment of the public BOH wall
      const segs = BH.segs || [[BH.bohL0, BH.bohL1]];
      for (let si = 0; si < segs.length; si++) {
        const s0 = segs[si][0], s1 = segs[si][1], sw = s1 - s0;
        if (sw < 0.15) continue;
        const pm = W(F, (s0 + s1) / 2, BH.bohDep - BH.pt / 2 - 0.015);
        k.frame(pm.x, ff, pm.z, yawP);
        k.box(0, 0.08, 0, sw, 0.16, 0.025, 0x1c1410, "gloss");
        k.box(0, 1.05, 0, sw, 0.05, 0.025, 0xc9a24a, "metal");
      }
    }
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
    if (!lot || !lot.building || lot._gamePkg || lot._casinoLay || isCasinoDown(lot)) return;
    try {
      if (CBZ.interiorBounded) CBZ.interiorBounded(lot.building, function () { return layoutInterior(lot); }, "casino-floor");
      else layoutInterior(lot);
    } catch (e) {}
  }
  /* HOW FAR HE IS, SQUARED: from the middle of the house, or on a phone, whose reach is
     short, from its WALLS as if it were a 28 m one: the wider the house, the nearer to its
     door he stood before the hall behind it was furnished. */
  function away2(lot, P) {
    let dx = Math.abs(P.pos.x - lot.cx), dz = Math.abs(P.pos.z - lot.cz);
    const b = lot.building;
    if (CBZ.isMobileDevice && b && b.w > 28) dx = Math.max(0, dx - (b.w - 28) / 2);
    if (CBZ.isMobileDevice && b && b.d > 28) dz = Math.max(0, dz - (b.d - 28) / 2);
    return dx * dx + dz * dz;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.7, function () {
    const P = CBZ.player, g = CBZ.game;
    if (!P || !P.pos || !g || g.mode !== "city") return;
    const py = P.pos.y || 0;
    const mob = !!CBZ.isMobileDevice;
    if (PENDING_LAY.length) {
      for (let i = PENDING_LAY.length - 1; i >= 0; i--) {
        const lot = PENDING_LAY[i];
        if (!lot || !lot.building || lot._casinoLay || isCasinoDown(lot)) { PENDING_LAY.splice(i, 1); continue; }
        const tops = lot.building.floorTops;
        const slabY = (tops && tops[0] != null) ? tops[0] : 0;
        if (mob && Math.abs(py - slabY) > VERT_BUILD_R) continue;
        if (away2(lot, P) < LAYOUT_R * LAYOUT_R) {
          PENDING_LAY.splice(i, 1);
          runLayout(lot);
          if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
        }
      }
    }
    for (let i = 0; i < LOTS.length; i++) {
      const lot = LOTS[i], L = lot._casinoLay; if (!L) continue;
      if (isCasinoDown(lot)) {
        if (L.group) free(lot);
        dropCasinoCols(L.cols);
        dropCasinoCols(lot._casinoCols);
        continue;
      }
      const slabY = L.F ? L.F.slab : 0;
      const dy = Math.abs(py - slabY);
      const d2 = away2(lot, P);
      if (!L.group && !L.failed && d2 < BUILD_R * BUILD_R && (!mob || dy < VERT_BUILD_R)) {
        try { build(lot); } catch (e) { L.failed = true; }
      } else if (L.group && (d2 > FREE_R * FREE_R || (mob && dy > VERT_FREE_R))) {
        free(lot);
      }
    }
  });
  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (lot, b, realB) {
    const matchB = function (lb, bx, bz) {
      return (b && (lb === b || (Math.abs((lb.ox != null ? lb.ox : bx) - (b.ox || 0)) < 0.05 && Math.abs((lb.oz != null ? lb.oz : bz) - (b.oz || 0)) < 0.05))) ||
        (realB && (lb === realB || (Math.abs((lb.ox != null ? lb.ox : bx) - (realB.ox || 0)) < 0.05 && Math.abs((lb.oz != null ? lb.oz : bz) - (realB.oz || 0)) < 0.05)));
    };
    for (let i = LOTS.length - 1; i >= 0; i--) {
      const L0 = LOTS[i];
      if (!L0) continue;
      if ((lot && L0 === lot) || (L0.building && matchB(L0.building, L0.cx, L0.cz)) || isCasinoDown(L0)) {
        free(L0);
        if (L0._casinoLay) dropCasinoCols(L0._casinoLay.cols);
        dropCasinoCols(L0._casinoCols);
        L0._casinoLay = null;
        L0._casinoDressed = false;
        LOTS.splice(i, 1);
      }
    }
    for (let i = PENDING_LAY.length - 1; i >= 0; i--) {
      const L0 = PENDING_LAY[i];
      if (!L0 || (lot && L0 === lot) || (L0.building && matchB(L0.building, L0.cx, L0.cz)) || isCasinoDown(L0)) PENDING_LAY.splice(i, 1);
    }
  });

  function dressCasino(root, lot) {
    if (!lot || !lot.building || lot._casinoDressed || isCasinoDown(lot)) return;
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
