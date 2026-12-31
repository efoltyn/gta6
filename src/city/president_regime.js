/* ============================================================
   city/president_regime.js — THE FALL IS VISIBLE ON THE BUILDING.

   PRESIDENT-PLAN.md §2 item 7, verbatim: "The falls are visible on the
   building. Emergency 100 -> dictatorship: the flags change, the detail's
   org flips to the junta, the press leaves the hall. The crown changes it
   again. The player should see what they became from the motor court."

   Before this file the republic could become a dictatorship (regimes.js,
   emergencyPowers 100), a monarchy (crown.js selfCrown), proclaim fascism
   or communism (regimes.js declareDoctrine), or be taken by a junta
   (civilwar.js applyCoupOutcome stamps a "junta general" onto the seat) —
   and the Executive Mansion did not change one pixel. Every one of those
   was a headline in the feed and a string on a canvas in a locked room.

   WHAT THIS FILE OWNS, AND ONLY THIS: one THREE.Group of dressing hung on
   the compound govcomplex.js already built. It authors no regime state, no
   govType write, no second president, no interior, no ped. It READS
   `CBZ.presidency.status().govType` once a second and, when (and only when)
   that answer changes, tears its group down and hangs a different one.

   WHY IT DOES NOT EDIT govcomplex.js: the compound is BUILD-TIME geometry
   inside a builder that runs once at worldgen, merged by core/batch.js into
   the city-wide static buckets. A regime change happens mid-run, hundreds of
   in-game days after that merge. Dressing that can come down has to be its
   own group, added to the arena root AFTER the batch pass — which is exactly
   what city/presidency.js's buildRoom() already does for the Situation Room,
   so this is that shape, not a new one.

   THE GEOMETRY IS READ FROM THE BUILT HOUSE (site.layout, see frame()). The
   derivation below is the history of why, and the fallback numbers for a
   build without that layout (a 2 x 3.2 m shell; the house is now 3 x 4.5 m
   under a colossal order, which is exactly why these can no longer be typed).
   Every offset below was solved from the
   two calls govcomplex.js's execmansion builder actually makes:

     civic(root, cx, cz-34, 56, 34, 2, M.marble, 1, {order:"doric",
           crown:"dome", monumental:true, externalPerron:true}, ...)
       -> shell centre (cx, cz-34), 56 m in x, 34 m in z, TWO storeys at
          buildings.js's FH = 3.2, so rTop = 6.4. The door face is +z, hence
          the FACADE PLANE is z = cz-17 and the hall spans x = cx +/- 28.
     perron(root, cx, cz-17, 56, 9, M.stone, 1)
       -> a PERRON_TOP = 0.30 deck from z = cz-17 out to cz-9.2, then 1.2 m
          of treads to cz-8. 0.30 is the ground a banner has to reach; a
          banner that stops at y = 0 floats 30 cm over a stone deck, which is
          the exact class of bug PRESIDENT-PLAN §1a was written about.

   and from bldCivicOrder() in buildings_civic.js, which stands the order on
   that deck: nCol = 10, colStep = (56-1.6)/10 = 5.44, columns at
   t = -27.2 + i*5.44 (the centre one skipped for the 2.6 m doorway),
   R = 0.42, column axis at z = cz-16.52 (front faces at cz-16.10);
   colBase = 0.30, orderH = max(FH*1.1, rTop-colBase-1.9) = 4.2, so
   entY = 0.30+0.40+3.20+0.34 = 4.24 and the ARCHITRAVE UNDERSIDE is at
   4.29. Banners hang from 4.24 down to 0.24 — under the stone, into the
   deck, nothing floating at either end — and they sit in the MIDDLE of each
   intercolumniation (t = column t + 2.72) so no banner ever intersects a
   doric shaft.

   THE FLAGPOLE BANNERS ARE ON THE WALL ON PURPOSE. The plan asked for
   banners at the order's two stylobate flagpoles (x = cx +/- 26.8). A box
   hung in the air beside a 0.3 m pole is a floater; the outermost pair of
   facade banners (t = +/- 24.48) reads as the same gesture and is attached
   to something. Same reasoning for the gatehouse pair: the booth is 3.0 m
   tall, so its banners are 2.6 m, not the facade's 4.0 m.

   LOAD: index.html, after city/presidency.js. Everything is feature-detected
   — without presidency.js this file reads the polity record directly and
   still dresses the house; without govcomplex.js it does nothing at all.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;
  const g = CBZ.game;
  const CFG = (CBZ.CONFIG = CBZ.CONFIG || {});

  // Self-defaulted at the top of its OWN module, config.js's documented
  // idiom for the realism-pass flag families (`?cfg_PRESIDENT_REGIME_DRESS=0`).
  if (CFG.PRESIDENT_REGIME_DRESS == null) CFG.PRESIDENT_REGIME_DRESS = true;
  function on() { return CFG.PRESIDENT_REGIME_DRESS !== false; }

  function day() { return CBZ.worldDay ? CBZ.worldDay() : 0; }
  function big(t) { if (CBZ.city && CBZ.city.big) { try { CBZ.city.big(t); } catch (e) {} } }
  function feed(t, c) { if (CBZ.cityFeed) { try { CBZ.cityFeed(t, c || "#ffd76a"); } catch (e) {} } }

  // ============================================================
  //  §1  THE PALETTE PER REGIME
  //  One row per thing the compound can become. `hang` is the list of
  //  fittings; the builders below switch on nothing else.
  // ============================================================
  const REGIME = {
    dictatorship: {
      cloth: 0x6e1512, band: 0x16181c, trim: 0xb99347, lamp: 0xffe2a8, sand: 0x9a8a62,
      plate: "portrait",
      hang: { banners: true, gatehouse: true, searchlights: true, barriers: true },
      headline: "New regime's banners go up at the White House",
      note: "Workers hung the new regime's banners on the White House this morning.",
    },
    fascism: {
      cloth: 0x17181c, band: 0x7a1a15, trim: 0xc0a24a, lamp: 0xffe2a8, sand: 0x958a6a,
      plate: "portrait",
      hang: { banners: true, gatehouse: true, searchlights: true, barriers: true },
      headline: "Party banners go up at the White House",
      note: "Party banners are up on the White House, and there are sandbags at the gate.",
    },
    communism: {
      cloth: 0xa8201a, band: 0x7d1512, trim: 0xd9b23c, lamp: 0xffe2a8, sand: 0x9a8a62,
      plate: "emblem",
      hang: { banners: true, gatehouse: true, emblem: true, podium: true, redWater: true },
      headline: "Red banners go up at the White House",
      note: "Red banners are up on the White House, and there's a stage by the fountain.",
    },
    monarchy: {
      cloth: 0x4a2b70, band: 0x2e1a47, trim: 0xd2b04a, lamp: 0xffe9b0, sand: 0x9a8a62,
      plate: "crest",
      hang: { banners: true, gatehouse: true, guardposts: true },
      headline: "Royal banners go up at the White House",
      note: "Purple banners are up on the White House, with guards on both sides of the front steps.",
    },
    junta: {
      cloth: 0x4e5330, band: 0x2a2e1b, trim: 0x8b8f6a, lamp: 0xfff0c8, sand: 0x8c8355,
      plate: "martial",
      hang: { banners: true, gatehouse: true, searchlights: true, barriers: true },
      headline: "Army declares martial law and takes over the White House",
      note: "There's an army checkpoint at the White House gate.",
    },
  };
  const RESTORED = "Regime banners come down at the White House";

  // ============================================================
  //  §2  READING THE REGIME — presidency.js's status() is the contract;
  //  everything here is a documented fallback to the record it reads from,
  //  so a build without that method still dresses the right house.
  // ============================================================
  function countryRec() {
    const P = CBZ.presidency;
    if (P && typeof P.seat === "function") {
      let h = null; try { h = P.seat(); } catch (e) {}
      if (h && h.rec) return h.rec;
    }
    // presidency.js's own countryRecAny(): the first country with an office
    // that is not already a crown, else whatever the registry has.
    if (!CBZ.polity || !CBZ.polity.list) return null;
    const l = CBZ.polity.list("country") || [];
    for (let i = 0; i < l.length; i++) {
      const r = l[i];
      if (r && r.office && r.govType !== "monarchy") return r;
    }
    return l[0] || null;
  }
  function holderJob(rec) {
    const sid = rec && rec.office ? rec.office.holder : null;
    if (!sid || !CBZ.cityLedgerEntry) return "";
    const e = CBZ.cityLedgerEntry(sid);
    return e ? String(e.job || "") : "";
  }
  function leaderName(rec) {
    const sid = rec && rec.office ? rec.office.holder : null;
    if (!sid) return "THE LEADER";
    if (CBZ.officials && CBZ.officials.identityOf) {
      let id = null; try { id = CBZ.officials.identityOf(sid); } catch (e) {}
      if (id && id.name && id.name !== "Someone") return String(id.name).toUpperCase();
    }
    const e = CBZ.cityLedgerEntry ? CBZ.cityLedgerEntry(sid) : null;
    if (e && e.name) return String(e.name).toUpperCase();
    return "THE LEADER";
  }
  // -> { key, govType, seat, rec }. `key` is a REGIME row id or "none".
  function read() {
    const P = CBZ.presidency;
    let govType = null, seat = null;
    if (P && typeof P.status === "function") {
      let s = null; try { s = P.status(); } catch (e) { s = null; }
      if (s) { govType = s.govType || null; if (s.seat != null) seat = !!s.seat; }
    }
    const rec = countryRec();
    if (!govType && rec) govType = rec.govType || null;
    if (seat == null) {
      let h = null;
      if (P && typeof P.seat === "function") { try { h = P.seat(); } catch (e) {} }
      seat = !!h;
    }
    let key = "none";
    if (govType === "monarchy") key = "monarchy";
    else if (govType === "communism") key = "communism";
    else if (govType === "dictatorship" || govType === "fascism" || govType === "emergencyRule") {
      // THE JUNTA TEST, presidency.js tickFallsDay's verbatim: a coup keeps
      // the authoritarian govType and swaps the HOLDER for a "junta general".
      // If status() cannot tell us the holder's job, an authoritarian seat the
      // player does not hold is the junta — which is the fallback the task
      // contract names.
      const junta = /junta|dictator/i.test(holderJob(rec)) || !seat;
      key = junta ? "junta" : (govType === "fascism" ? "fascism" : "dictatorship");
    }
    return { key: key, govType: govType || "none", seat: seat, rec: rec };
  }

  // ============================================================
  //  §3  DRESSING PRIMITIVES. Every fitting is built from its parts into a
  //  KIT and merged when it is done: one mesh for everything opaque (the
  //  colours ride a per-vertex attribute through cmat's shared `vc`
  //  material), one for its glass, one for its lamps. Repeats (the sandbags)
  //  are one InstancedMesh. NO userData on any mesh (that field is what
  //  tells core/batch.js a mesh is interactive).
  // ============================================================
  const D = {
    key: null,          // the REGIME row currently hung ("none" = bare republic)
    group: null,
    cols: [],           // colliders WE pushed, spliced back out on teardown
    plats: [],          // platforms WE pushed
    own: [],            // geometries, materials, instanced meshes WE made (the caches own the rest)
    root: null,         // the arena root we parented to
    builtFor: null,     // the CBZ.govComplexes identity we solved offsets against
    layoutFor: null,    // the house's published layout (site.layout) it was hung on
    pieces: 0,
    lastChangeDay: -1,
    detailTier: null,   // the detail's gearTier before we touched it
    detailFor: null,    // ...and which detail record that reading belongs to
    nation: null,       // the country whose flag the banners fly (city/flags.js)
  };
  function cm(hex, o) {
    if (CBZ.cmat) return CBZ.cmat(hex, o);
    o = o || {};
    return new THREE.MeshLambertMaterial({ color: hex, emissive: o.emissive || 0, emissiveIntensity: o.ei != null ? o.ei : 1, vertexColors: !!o.vc });
  }
  // The ground a fitting stands on. The estate's court is paved 0.10 up and
  // its lawn 0.06 (govcomplex.js files both with the ground oracle), so a
  // fitting stood at y 0 has its feet in the setts.
  function gy(x, z) {
    const f = CBZ.cityGroundHeightAt || CBZ.estateGroundAt;
    if (typeof f === "function") { try { const y = +f(x, z); if (isFinite(y)) return y; } catch (e) {} }
    return 0;
  }
  // a placement: move to (x, y, z), turn by ry about y, then tip by rx about x
  const _rm = new THREE.Matrix4();
  function place(x, y, z, ry, rx) {
    const m = new THREE.Matrix4().makeTranslation(x, y, z);
    if (ry) m.multiply(_rm.makeRotationY(ry));
    if (rx) m.multiply(_rm.makeRotationX(rx));
    return m;
  }
  // a small fixed random, so a rebuilt sandbag line is the same line
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  // a colour made lighter (k > 1) or darker (k < 1)
  function tone(hex, k) {
    const ch = function (sh) { return Math.max(0, Math.min(255, Math.round(((hex >> sh) & 255) * k))); };
    return (ch(16) << 16) | (ch(8) << 8) | ch(0);
  }
  // one see-through pane for every sentry box's glazing (shared, never disposed)
  let _glass = null;
  function glassMat() {
    if (!_glass) {
      _glass = new THREE.MeshLambertMaterial({ color: 0x9db4c2, emissive: 0x1a2630, transparent: true, opacity: 0.32, depthWrite: false });
      _glass._shared = true;
    }
    return _glass;
  }

  // THE KIT. Parts go in with a colour and, optionally, a placement matrix;
  // flush() merges them. Every part is made non-indexed with position,
  // normal and colour only, so any three.js shape merges with any other.
  const _c = new THREE.Color();
  function Kit(name) { this.name = name; this.solid = []; this.glass = []; this.lit = []; this.litHex = 0xffffff; }
  Kit.prototype.put = function (list, hex, geo, m) {
    if (m) geo.applyMatrix4(m);
    let q = geo;
    if (q.index) { q = geo.toNonIndexed(); geo.dispose(); }
    const names = Object.keys(q.attributes);
    for (let i = 0; i < names.length; i++) if (names[i] !== "position" && names[i] !== "normal") q.deleteAttribute(names[i]);
    q.clearGroups();
    const n = q.attributes.position.count, a = new Float32Array(n * 3);
    _c.set(hex);
    for (let i = 0; i < n; i++) { a[i * 3] = _c.r; a[i * 3 + 1] = _c.g; a[i * 3 + 2] = _c.b; }
    q.setAttribute("color", new THREE.BufferAttribute(a, 3));
    list.push(q);
    return q;
  };
  Kit.prototype.add = function (hex, geo, m) { return this.put(this.solid, hex, geo, m); };
  Kit.prototype.box = function (hex, x, y, z, w, h, d, m) {
    if (!(w > 0.001 && h > 0.001 && d > 0.001)) return null;
    const geo = new THREE.BoxGeometry(w, h, d);
    geo.translate(x, y, z);
    return this.add(hex, geo, m);
  };
  // a cylinder (r0 at its top / front end), along "y" unless told "x" or "z"
  Kit.prototype.cyl = function (hex, x, y, z, r0, r1, h, seg, axis, m, list) {
    const geo = new THREE.CylinderGeometry(r0, r1, h, seg || 12);
    if (axis === "z") geo.rotateX(Math.PI / 2);
    else if (axis === "x") geo.rotateZ(-Math.PI / 2);
    geo.translate(x, y, z);
    return this.put(list || this.solid, hex, geo, m);
  };
  // a square bar of side t from point a to point b ([x, y, z] each)
  const _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3(), _q = new THREE.Quaternion();
  Kit.prototype.rod = function (hex, a, b, t, m) {
    _dir.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = _dir.length();
    if (len < 0.005) return null;
    const geo = new THREE.BoxGeometry(t, len, t);
    geo.applyQuaternion(_q.setFromUnitVectors(_up, _dir.multiplyScalar(1 / len)));
    geo.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return this.add(hex, geo, m);
  };
  Kit.prototype.ball = function (hex, x, y, z, r, m) {
    const geo = new THREE.SphereGeometry(r, 10, 6);
    geo.translate(x, y, z);
    return this.add(hex, geo, m);
  };
  Kit.prototype.pane = function (x, y, z, w, h, d, m) {
    const geo = new THREE.BoxGeometry(w, h, d);
    geo.translate(x, y, z);
    return this.put(this.glass, 0xffffff, geo, m);
  };
  Kit.prototype.flush = function (parent) {
    const B = THREE.BufferGeometryUtils, name = this.name;
    const make = function (list, mat, tag, cast) {
      if (!list.length) return;
      const geo = list.length === 1 ? list[0] : B.mergeGeometries(list, false);
      if (!geo) throw new Error("president_regime: could not merge " + name + tag);
      if (geo !== list[0]) for (let i = 0; i < list.length; i++) list[i].dispose();
      geo.computeBoundingSphere();
      const mesh = new THREE.Mesh(geo, mat);
      mesh.name = name + tag;
      mesh.castShadow = cast; mesh.receiveShadow = tag !== "-glass";
      if (tag === "-glass") mesh.renderOrder = 1;
      mesh.matrixAutoUpdate = false; mesh.updateMatrix();
      parent.add(mesh);
      D.own.push(geo);
    };
    make(this.solid, cm(0xffffff, { vc: true }), "", true);
    make(this.glass, glassMat(), "-glass", false);
    make(this.lit, cm(this.litHex, { emissive: this.litHex, ei: 1.5 }), "-lamp", false);
    this.solid = []; this.glass = []; this.lit = [];
  };
  // an empty, named point a harness camera (or another file) can find a
  // fitting by: the stage's lectern and the guard posts move with the plan
  function marker(name, x, y, z) {
    const o = new THREE.Object3D();
    o.name = name; o.position.set(x, y, z);
    D.group.add(o);
    return o;
  }
  function disc(x, y, z, r, hex, seg) {
    const geo = new THREE.CircleGeometry(r, seg || 24);
    geo.rotateX(-Math.PI / 2);
    const m = new THREE.Mesh(geo, cm(hex));
    m.position.set(x, y, z);
    m.receiveShadow = true; m.castShadow = false;
    m.matrixAutoUpdate = false; m.updateMatrix();
    D.group.add(m);
    D.own.push(geo);
    return m;
  }
  // A textured face, hung flat against the +z facade. Its material is FRESH
  // (a map can never go in CBZ.cmat's colour-keyed pool) and therefore ours
  // to dispose; a faint emissive keeps the leader readable after dark without
  // an unlit MeshBasicMaterial that ignores the compound's own light rig.
  function facePlate(x, y, z, w, h, tex) {
    const geo = new THREE.PlaneGeometry(w, h);
    const mat = new THREE.MeshLambertMaterial({ map: tex, emissive: 0x2a2a2a });
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = false; m.receiveShadow = true;
    D.group.add(m);
    D.own.push(geo, mat);
    return m;
  }
  function col(x, z, w, d, y0, y1) {
    const c = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, y0: y0 || 0, y1: y1 == null ? 0 : y1, ref: null };
    (CBZ.colliders = CBZ.colliders || []).push(c);
    D.cols.push(c);
    return c;
  }
  function plat(x, z, w, d, top) {
    const p = { minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, top: top };
    (CBZ.platforms = CBZ.platforms || []).push(p);
    D.plats.push(p);
    return p;
  }

  // ============================================================
  //  §4  THE PLATE TEXTURES — one canvas per (kind|title|name|palette), cached
  //  for the life of the page. A portrait, a crest, a party star and a
  //  stencilled proclamation are not lettering on a stone strip, so the big
  //  board is drawn here; the small NAME board over the doorway is
  //  civicPlaqueTex (buildings_civic.js) at that helper's own 512x96 aspect.
  // ============================================================
  const plateCache = new Map();
  // `title` is the big mark, `name` the band across the foot. civicPlaqueTex
  // is NOT reused for the big plate: it draws a 512x96 strip, and stretching
  // a 5.3:1 texture onto a 1.2:1 board turns carved capitals into a smear.
  // It IS reused, at its own aspect, for the name board over the doorway.
  function plateTex(kind, title, name, R) {
    const key = kind + "|" + title + "|" + name + "|" + R.cloth + "|" + R.trim;
    let t = plateCache.get(key); if (t) return t;
    const W = 320, H = 270;
    const c = document.createElement("canvas"); c.width = W; c.height = H;
    const x = c.getContext("2d");
    const hex = function (n) { return "#" + ("000000" + (n >>> 0).toString(16)).slice(-6); };
    const CLOTH = hex(R.cloth), BAND = hex(R.band), TRIM = hex(R.trim);
    x.fillStyle = BAND; x.fillRect(0, 0, W, H);
    x.fillStyle = CLOTH; x.fillRect(9, 9, W - 18, H - 18);
    x.strokeStyle = TRIM; x.lineWidth = 5; x.strokeRect(15, 15, W - 30, H - 30);

    if (kind === "portrait") {
      // A bust silhouette. Deliberately a SILHOUETTE: a painted face at this
      // texel budget reads as a smear, a hard shoulders-and-head shape reads
      // as a leader on a wall from the motor court 90 m away.
      x.fillStyle = BAND;
      x.beginPath(); x.arc(W / 2, 104, 44, 0, 7); x.fill();
      x.beginPath(); x.moveTo(W / 2 - 78, 214); x.quadraticCurveTo(W / 2, 128, W / 2 + 78, 214);
      x.lineTo(W / 2 + 78, 220); x.lineTo(W / 2 - 78, 220); x.closePath(); x.fill();
      x.strokeStyle = TRIM; x.lineWidth = 3;
      x.beginPath(); x.arc(W / 2, 104, 44, 0, 7); x.stroke();
    } else if (kind === "crest") {
      // A shield under a crown — the monarchy's one readable mark.
      x.fillStyle = TRIM;
      x.beginPath();
      x.moveTo(W / 2 - 56, 92); x.lineTo(W / 2 + 56, 92);
      x.lineTo(W / 2 + 56, 150); x.quadraticCurveTo(W / 2, 216, W / 2 - 56, 150);
      x.closePath(); x.fill();
      x.fillStyle = BAND;
      x.beginPath();
      x.moveTo(W / 2 - 42, 104); x.lineTo(W / 2 + 42, 104);
      x.lineTo(W / 2 + 42, 148); x.quadraticCurveTo(W / 2, 198, W / 2 - 42, 148);
      x.closePath(); x.fill();
      x.fillStyle = TRIM;
      x.beginPath();
      x.moveTo(W / 2 - 52, 82); x.lineTo(W / 2 - 34, 48); x.lineTo(W / 2 - 16, 76);
      x.lineTo(W / 2, 42); x.lineTo(W / 2 + 16, 76); x.lineTo(W / 2 + 34, 48);
      x.lineTo(W / 2 + 52, 82); x.closePath(); x.fill();
    } else if (kind === "martial") {
      // A stencilled proclamation board. Two lines, because "MARTIAL LAW" set
      // on one line inside a 1.2:1 board is 14 px tall and unreadable at the
      // 90 m the motor court actually views this from.
      const lines = String(title).split(" ");
      x.textAlign = "center"; x.textBaseline = "middle";
      x.fillStyle = BAND; x.fillRect(26, 46, W - 52, 130);
      x.fillStyle = TRIM;
      for (let i = 0; i < lines.length; i++) {
        let fs = 54;
        do { x.font = "800 " + fs + "px Impact, Haettenschweiler, Arial Black, sans-serif"; fs -= 2; }
        while (x.measureText(lines[i]).width > W - 78 && fs > 12);
        x.fillText(lines[i], W / 2, 46 + (i + 0.5) * (130 / lines.length));
      }
    } else {
      // emblem: a five-point star in the trim gold on the cloth field.
      x.fillStyle = TRIM;
      x.beginPath();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 30 : 72, a = -Math.PI / 2 + (i / 10) * Math.PI * 2;
        const px = W / 2 + Math.cos(a) * r, py = 124 + Math.sin(a) * r;
        if (i === 0) x.moveTo(px, py); else x.lineTo(px, py);
      }
      x.closePath(); x.fill();
    }

    // the name band across the foot
    x.fillStyle = BAND; x.fillRect(15, H - 62, W - 30, 44);
    x.fillStyle = TRIM; x.textAlign = "center"; x.textBaseline = "middle";
    let fs = 30;
    do { x.font = "700 " + fs + "px Georgia, Times New Roman, serif"; fs -= 2; }
    while (x.measureText(name).width > W - 46 && fs > 10);
    x.fillText(name, W / 2, H - 40);

    t = new THREE.CanvasTexture(c);
    plateCache.set(key, t);
    return t;
  }

  // ============================================================
  //  §5  THE SOLVED COMPOUND FRAME — every number the builders use, derived
  //  once from the live site rect. See the header for the derivation.
  // ============================================================
  function site() {
    const L = CBZ.govComplexes;
    if (!Array.isArray(L)) return null;
    for (let i = 0; i < L.length; i++) if (L[i] && L[i].id === "execmansion" && L[i].rect) return L[i];
    // presidency.site() is the contract; the scan above is what it wraps.
    const P = CBZ.presidency;
    if (P && typeof P.site === "function") { try { return P.site() || null; } catch (e) {} }
    return null;
  }
  // `R` in every hang*() below is the REGIME palette row, so the site rect is
  // deliberately NOT called R here.
  // THE FRAME IS READ, NOT RE-DERIVED. govcomplex.js publishes the front it
  // actually built (site.layout: the facade plane, the civic order's deck,
  // entablature and column stations, the gatehouse, the court) — the numbers
  // this header used to solve by hand from a copy of that file's constants,
  // which is how the banners came to float the day the house grew. The
  // literals below are only the fallback for a build without that layout.
  function frame(s) {
    const cx = s.cx, cz = s.cz, rect = s.rect;
    const L = s.layout || null, O = L && L.order;
    const FACADE = L && isFinite(L.facadeZ) ? L.facadeZ : cz - 17;
    const DECK = O ? O.deck : 0.30;
    const BAN_TOP = O ? O.archUnder - 0.05 : 4.24;
    const G = L && L.gatehouse;
    // the perron: its width is the house's (govcomplex.js perron(H.w)), its
    // cheek walls stand 0.45 outside that, its last tread lands perronD out
    const HOUSE_W = L && L.house && L.house.w > 0 ? L.house.w : 56;
    const PERRON_FOOT = FACADE + (L && L.house && L.house.perronD > 0 ? L.house.perronD : 9);
    // the near edge of the court's planted island (the fountain's ring)
    const C = L && L.court;
    const ISLAND_NEAR = C && C.center && C.r > 0 ? C.center.z - C.r : cz + 5;
    return {
      cx: cx, cz: cz, rect: rect,
      FACADE: FACADE,           // the mansion's front wall plane
      DECK: DECK,               // PERRON_TOP — the ground a banner must reach
      BAN_TOP: BAN_TOP,         // just under the architrave
      // a colossal order carries a long banner; never longer than reaches the deck
      BAN_H: Math.min(8.0, BAN_TOP - DECK - 0.06),
      // 0.20 proud of the wall, clear of the shafts, and clear of the dressed
      // house's rusticated base (layout.houseDress.base.out) where it has one
      BAN_Z: FACADE + Math.max(0.20, (L && L.houseDress && L.houseDress.base && L.houseDress.base.out > 0) ? L.houseDress.base.out + 0.08 : 0),
      PLATE_Z: FACADE + 0.70,   // clear of the cornice, behind the columns
      // the plate hangs ABOVE the balcony's door (president_public.js stands
      // the deck on the first floor, 0.15 over it) and under the architrave;
      // on the old two-storey front there was no room above, so it sat over
      // the entrance at 4.95 as before
      PLATE_Y: (function () {
        const f1 = L && L.floorTops && L.floorTops[1];
        if (!(f1 > 0) || !O) return 4.95;
        const lo = f1 + 3.2, hi = O.archUnder - 0.15;
        return hi - lo > 3.1 ? (lo + hi) / 2 : 4.95;
      })(),
      BAN_T: O && O.midsDX && O.midsDX.length ? O.midsDX : BAN_T_FALLBACK,
      GX: G ? G.x : cx - 8,     // gatehouse booth centre
      GZ: G ? G.z : rect.maxZ - 6,
      GROOF: G ? G.roofY : 3.26,   // booth roof slab top
      BARRIER_Z: L && isFinite(L.barrierZ) ? L.barrierZ : cz + 40,
      FOUNT_Z: L && L.fountain ? L.fountain.z : cz + 18,
      ARCH: O && O.archUnder > 0 ? O.archUnder : null,     // the order's architrave soffit
      // THE GUARD POSTS stand on the court at the foot of the flight, 2.5 m
      // in from each end of it: outside them are the cheek walls and then
      // the 2.8 m flank walks (house w/2 + 1.2 .. + 4.0) the old posts stood
      // in the mouth of.
      POST_DX: HOUSE_W / 2 - 2.5,
      POST_Z: PERRON_FOOT + 1.42,
      // THE STAGE stands on the axis between the car stand and the island.
      // The motorcade's state car stops 3.5 m off the last tread
      // (motorcade.js DOOR_L, v -4.5) and the parked column runs along the
      // ring there, so the old podium at 4 m out stood on the car. Its front
      // stays 3 m off the island's kerb, its back 2.5 m off the car's line.
      STAGE_Z: Math.max(ISLAND_NEAR - 3.0 - STAGE_D / 2, PERRON_FOOT + 6.0 + STAGE_D / 2),
    };
  }
  const STAGE_W = 6.4, STAGE_D = 3.6;
  // the eight mid-intercolumniation tangents of the 56 m front (fallback)
  const BAN_T_FALLBACK = [-24.48, -19.04, -13.60, -8.16, 8.16, 13.60, 19.04, 24.48];

  // ============================================================
  //  §6  THE FITTINGS
  // ============================================================
  // THE BANNERS ARE THE NEW FLAG. setRegime() (build, below) has already
  // made the regime's design the nation's in city/flags.js, so these hang the
  // same flag every pole and desk in the country now flies: vertical, union
  // to the observer's upper left, off a brass rod with a weighted hem.
  function flagId() { return D.nation || (CBZ.flags ? CBZ.flags.home() : "republic"); }
  function hangBanners(F, R) {
    if (!CBZ.flags) return;
    const H = F.BAN_H, W = 1.2;
    for (let i = 0; i < F.BAN_T.length; i++) {
      CBZ.flags.banner(D.group, { x: F.cx + F.BAN_T[i], y: F.BAN_TOP - 0.03, z: F.BAN_Z + 0.03, width: W, length: H - 0.06, id: flagId() });
    }
  }
  function hangGatehouse(F, R) {
    // On the gate lodge (govcomplex.js lodge(): 3.4 x 3.2 on plan, walls to
    // 2.9, a cornice from 2.68, the roof slab to 3.26): a banner either side
    // of the small window on each end wall, hung from just under the cornice
    // and stopping clear of the plinth course, so neither end is in stone.
    if (!CBZ.flags) return;
    for (const s of [-1, 1]) for (const face of [1, -1]) {
      CBZ.flags.banner(D.group, { x: F.GX + s * 1.42, y: 2.64, z: F.GZ + face * 1.735, yaw: face > 0 ? 0 : Math.PI, width: 0.5, length: 2.18, id: flagId() });
    }
  }

  /* A SEARCHLIGHT, from its parts: a base plate bolted to the lodge roof, a
     turntable, a fork whose arms carry the drum on two trunnions, the drum
     with cooling rings round its back half, a chrome bezel round the lit
     lens, the lamp house and vent cap behind, and an aiming handle. The drum
     tips 7 degrees down the approach. `yaw` turns the whole lamp. */
  function searchlight(K, x, y, z, yaw, R) {
    const m = place(x, y, z, yaw);
    const STEEL = 0x2c3034, DRUM = R.band, CHROME = 0x9ca3a9;
    K.box(STEEL, 0, 0.02, 0, 0.58, 0.04, 0.58, m);                                  // base plate
    for (const a of [-1, 1]) for (const b of [-1, 1]) K.cyl(CHROME, a * 0.24, 0.05, b * 0.24, 0.02, 0.02, 0.02, 6, "y", m);
    K.cyl(STEEL, 0, 0.13, 0, 0.19, 0.24, 0.18, 16, "y", m);                         // turntable
    K.box(STEEL, 0, 0.245, 0, 0.84, 0.05, 0.16, m);                                 // fork foot
    for (const s of [-1, 1]) K.box(STEEL, s * 0.395, 0.50, 0, 0.05, 0.50, 0.13, m);  // fork arms
    // the drum and all it carries turn about the trunnion axis, 0.68 up
    const t = place(x, y, z, yaw).multiply(place(0, 0.68, 0, 0, 0.12));
    for (const s of [-1, 1]) K.cyl(CHROME, s * 0.35, 0, 0, 0.045, 0.045, 0.09, 10, "x", t);
    K.cyl(DRUM, 0, 0, 0.04, 0.31, 0.29, 0.56, 18, "z", t);                          // drum
    for (let i = 0; i < 4; i++) K.cyl(DRUM, 0, 0, -0.08 - i * 0.055, 0.33, 0.33, 0.016, 18, "z", t);
    const bezel = new THREE.TorusGeometry(0.30, 0.03, 6, 20);
    bezel.translate(0, 0, 0.32);
    K.add(CHROME, bezel, t);
    K.cyl(R.lamp, 0, 0, 0.315, 0.28, 0.28, 0.02, 20, "z", t, K.lit);                // lens
    K.cyl(DRUM, 0, 0, -0.32, 0.29, 0.24, 0.16, 16, "z", t);                         // lamp house
    K.cyl(STEEL, 0, 0, -0.43, 0.16, 0.11, 0.07, 12, "z", t);                        // vent cap
    for (const s of [-1, 1]) K.box(STEEL, s * 0.09, 0.30, -0.30, 0.02, 0.09, 0.02, t);
    K.box(STEEL, 0, 0.345, -0.30, 0.22, 0.022, 0.022, t);                           // handle
  }
  function hangSearchlights(F, R) {
    // a pair on the gate lodge's flat roof, aimed out of the gate down the
    // approach and splayed a little apart
    const K = new Kit("regime-searchlights");
    K.litHex = R.lamp;
    for (const s of [-1, 1]) searchlight(K, F.GX + s * 1.15, F.GROOF, F.GZ, s * 0.2, R);
    K.flush(D.group);
  }

  /* ONE SANDBAG, made once for the page and shared by every bag (never
     disposed): a filled sack 0.60 x 0.15 x 0.32 m with its edges rounded
     off, fat in the middle and thinner to the ends, pinched at the tied end
     (+x) and flatter underneath where it sits. It is darker under its belly
     and at its ends, where it presses on the next bag, so the joints read
     without a texture. */
  const BAG_L = 0.60, BAG_H = 0.15, BAG_W = 0.32;
  let _bag = null;
  function bagGeo() {
    if (_bag) return _bag;
    let geo = new THREE.BoxGeometry(BAG_L, BAG_H, BAG_W, 3, 2, 2);
    geo.deleteAttribute("normal"); geo.deleteAttribute("uv");
    geo = THREE.BufferGeometryUtils.mergeVertices(geo);
    const P = geo.attributes.position, n = P.count, shade = new Float32Array(n * 3);
    const A = BAG_L / 2, B = BAG_H / 2, C = BAG_W / 2, r = 0.068;
    const ia = A - r, ib = B - r, ic = C - r;
    for (let i = 0; i < n; i++) {
      let x = P.getX(i), y = P.getY(i), z = P.getZ(i);
      // round every edge: pull the corner points onto a rounded box
      const qx = Math.max(-ia, Math.min(ia, x)), qy = Math.max(-ib, Math.min(ib, y)), qz = Math.max(-ic, Math.min(ic, z));
      const dx = x - qx, dy = y - qy, dz = z - qz, dl = Math.hypot(dx, dy, dz);
      if (dl > 1e-6) { x = qx + dx / dl * r; y = qy + dy / dl * r; z = qz + dz / dl * r; }
      const t = x / A, tie = Math.max(0, (t - 0.55) / 0.45);
      y *= (1 - 0.22 * t * t) * (1 - 0.35 * tie * tie);
      z *= (1 - 0.10 * t * t) * (1 - 0.40 * tie * tie);
      if (y < 0) y *= 0.82;
      P.setXYZ(i, x, y, z);
      const up = Math.min(1, Math.max(0, (y / B + 1) / 2));
      const k = (0.70 + 0.30 * up) * (1 - 0.16 * Math.pow(Math.abs(t), 4));
      shade[i * 3] = shade[i * 3 + 1] = shade[i * 3 + 2] = k;
    }
    geo.setAttribute("color", new THREE.BufferAttribute(shade, 3));
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    geo._shared = true;
    _bag = geo;
    return geo;
  }

  /* THE SANDBAG LINE across the motor court, with a 9.2 m gap on the axis so
     the drive from the gate stays open: both lanes of the motorcade
     (motorcade.js §3: x = -2.5 up, x = +2.5 down) run straight up the drive
     into it and bend round the fountain only once clear of the bags. (The
     gap was 6 m and the column cut across the court through the bags 13 m
     off the axis.) Each run is a breastwork of bags:
     six courses in a running bond (every other course starts and ends on a
     half bag); the lower three courses are three bags deep, the upper three
     two deep and stepped back off the gate-side face, and each course's
     front leans back a little. The middle bags of the lower courses are
     buried in the wall and not drawn, except at the two ends. Both runs are
     ONE InstancedMesh; each run is ONE collider (the physics grid does not
     need to know where each bag ends). */
  function hangBarriers(F, R) {
    const GAP = 4.6, END = 23.9, PITCH = 0.60, CP = 0.13;
    const rnd = rng(0x5a9d1), M = [], K = [];
    const e = new THREE.Euler(), q = new THREE.Quaternion(), p = new THREE.Vector3(), sc = new THREE.Vector3();
    const bag = function (x, y, z, len) {
      // hand-laid: a little twist and tilt, tied ends either way round
      e.set((rnd() - 0.5) * 0.06, (rnd() < 0.5 ? 0 : Math.PI) + (rnd() - 0.5) * 0.07, (rnd() - 0.5) * 0.04);
      q.setFromEuler(e);
      sc.set(len / BAG_L * (0.97 + rnd() * 0.03), 0.92 + rnd() * 0.14, 0.95 + rnd() * 0.08);
      M.push(new THREE.Matrix4().compose(p.set(x, y, z), q, sc));
      K.push(0.84 + rnd() * 0.16);
    };
    for (const s of [-1, 1]) {
      const g0 = gy(F.cx + s * (GAP + END) / 2, F.BARRIER_Z);
      for (let k = 0; k < 6; k++) {
        const up = k >= 3, y = g0 + 0.064 + k * CP;
        // rows across the wall; +z is the gate side, the face the line holds
        const rows = up ? [0.03 - (k - 3) * 0.03, -0.33] : [0.33 - k * 0.03, 0, -0.33];
        const a = GAP + (up ? 0.3 : 0), b = END - (up ? 0.3 : 0);
        const nb = Math.max(2, Math.round((b - a) / PITCH)), pt = (b - a) / nb;
        const at = [];                 // [centre, length] pairs along the run
        if (k % 2 === 0) for (let i = 0; i < nb; i++) at.push(a + pt * (i + 0.5), pt);
        else {
          at.push(a + pt * 0.25, pt / 2);
          for (let i = 1; i < nb; i++) at.push(a + pt * i, pt);
          at.push(b - pt * 0.25, pt / 2);
        }
        for (let r = 0; r < rows.length; r++) {
          const buried = !up && r === 1;
          for (let i = 0; i < at.length; i += 2) {
            if (buried && i > 0 && i < at.length - 2) continue;
            bag(F.cx + s * at[i], y, F.BARRIER_Z + rows[r], at[i + 1] * 0.985);
          }
        }
      }
      col(F.cx + s * (GAP + END) / 2, F.BARRIER_Z, END - GAP, 1.02, 0, g0 + 0.80);
      // a squad standard behind the line every 7.6 m, so it is manned by
      // somebody's colours rather than being anonymous earthworks
      if (CBZ.flags) for (const t of [5.85, 13.45, 21.05]) {
        const fx = F.cx + s * t, fz = F.BARRIER_Z - 0.85;
        CBZ.flags.staff(D.group, { x: fx, y: gy(fx, fz), z: fz, flyX: s, flyZ: 0, height: 2.3, outdoor: true, cord: false, finial: "spear", hoist: 0.6, id: flagId() });
      }
    }
    const im = new THREE.InstancedMesh(bagGeo(), cm(0xffffff, { vc: true }), M.length);
    for (let i = 0; i < M.length; i++) {
      im.setMatrixAt(i, M[i]);
      im.setColorAt(i, _c.set(R.sand).multiplyScalar(K[i]));
    }
    im.instanceMatrix.needsUpdate = true;
    if (im.instanceColor) im.instanceColor.needsUpdate = true;
    im.computeBoundingSphere();
    im.name = "regime-sandbags";
    im.castShadow = false; im.receiveShadow = true;
    D.group.add(im);
    D.own.push(im);
  }

  /* A LECTERN, from its parts, facing +z (the court) with the speaker
     behind it: a plinth; a carcass of two side panels and a front panel
     carrying a raised field with gilt beading and the regime's emblem; a
     shelf and a bottom board inside; a reading desk sloping down to the
     speaker with a lip on its low edge; two microphones on goosenecks
     clamped to the desk's high edge and reaching back over it. */
  function lectern(K, x, y, z, R) {
    const m = place(x, y, z);
    const WOOD = 0x553826, DARK = 0x37251a, BLACK = 0x1a1b1d;
    K.box(DARK, 0, 0.03, 0, 0.74, 0.06, 0.58, m);                                   // plinth
    for (const s of [-1, 1]) K.box(WOOD, s * 0.335, 0.58, -0.01, 0.04, 1.04, 0.48, m);
    K.box(WOOD, 0, 0.62, 0.215, 0.71, 1.12, 0.035, m);                               // front panel
    K.box(R.cloth, 0, 0.66, 0.238, 0.50, 0.66, 0.012, m);                            // the field
    K.box(R.trim, 0, 0.997, 0.241, 0.52, 0.016, 0.012, m);
    K.box(R.trim, 0, 0.323, 0.241, 0.52, 0.016, 0.012, m);
    for (const s of [-1, 1]) K.box(R.trim, s * 0.253, 0.66, 0.241, 0.016, 0.69, 0.012, m);
    K.cyl(R.trim, 0, 0.70, 0.247, 0.085, 0.085, 0.012, 20, "z", m);                 // the emblem
    K.box(WOOD, 0, 0.60, -0.02, 0.63, 0.025, 0.40, m);                               // shelf
    K.box(WOOD, 0, 0.09, -0.02, 0.63, 0.06, 0.40, m);                                // bottom board
    // the desk: 15 degrees, high edge to the court, low edge to the speaker
    const dk = place(x, y, z).multiply(place(0, 1.16, -0.02, 0, -0.26));
    K.box(WOOD, 0, 0, 0, 0.76, 0.03, 0.54, dk);
    K.box(DARK, 0, 0.03, -0.265, 0.76, 0.035, 0.02, dk);                             // lip
    for (const s of [-1, 1]) K.box(WOOD, s * 0.335, -0.05, 0, 0.04, 0.08, 0.50, dk); // cheeks
    for (const s of [-1, 1]) {
      K.box(BLACK, s * 0.06, 1.245, 0.215, 0.05, 0.03, 0.06, m);                     // clamp
      const neck = new THREE.QuadraticBezierCurve3(
        new THREE.Vector3(s * 0.06, 1.25, 0.20), new THREE.Vector3(s * 0.06, 1.56, 0.19), new THREE.Vector3(s * 0.035, 1.57, -0.02));
      K.add(BLACK, new THREE.TubeGeometry(neck, 10, 0.0065, 5, false), m);
      K.cyl(BLACK, s * 0.035, 1.57, -0.055, 0.016, 0.014, 0.07, 10, "z", m);          // capsule
      K.ball(0x2b2d31, s * 0.035, 1.57, -0.10, 0.025, m);                            // windscreen
    }
  }

  /* THE SPEAKING STAGE, at the head of the court on the arrival axis (see
     STAGE_Z in frame() for why it is no longer on the car stand). A rally
     stage, not two slabs: a timber deck 0.80 up on a frame hidden by a
     pleated skirt, a fascia board round the deck edge with a gilt line, a
     carpet, and at each end a short flight of carpeted treads with a brass
     nosing and a handrail. The lectern stands at the front facing the court
     (the crowd and the arrival axis); the standards stand behind the
     speaker. Every walkable top is a platform at the height it is drawn
     (treads 0.20 apart, under physics' STEP_UP); the stage body is one
     solid box, so you climb the treads instead of walking into the skirt. */
  function hangPodium(F, R) {
    const x0 = F.cx, z0 = F.STAGE_Z, g0 = gy(x0, z0);
    const W = STAGE_W, DP = STAGE_D, TOP = g0 + 0.80;
    const TIMBER = 0x6b5a47, SKIRT = R.band, FOLD = tone(R.band, 1.18), GILT = R.trim, CARPET = R.cloth, BRASS = 0xb08d4a, RAIL = 0x9a9ea3;
    const K = new Kit("regime-stage");
    K.box(TIMBER, x0, TOP - 0.03, z0, W, 0.06, DP);                                 // deck
    K.box(CARPET, x0, TOP + 0.005, z0, W - 0.5, 0.01, DP - 0.5);                    // carpet
    for (const s of [-1, 1]) {
      K.box(SKIRT, x0, TOP - 0.07, z0 + s * (DP / 2 + 0.015), W + 0.06, 0.14, 0.03);
      K.box(GILT, x0, TOP - 0.10, z0 + s * (DP / 2 + 0.032), W + 0.06, 0.025, 0.006);
      K.box(SKIRT, x0 + s * (W / 2 + 0.015), TOP - 0.07, z0, 0.03, 0.14, DP);
      K.box(GILT, x0 + s * (W / 2 + 0.032), TOP - 0.10, z0, 0.006, 0.025, DP + 0.06);
    }
    // the skirt: the cloth hung under the fascia, and a fold every 0.15 m
    const sh = TOP - 0.14 - (g0 + 0.01), sy = g0 + 0.01 + sh / 2;
    const skirt = function (cx, cz, alongX, len, out) {
      if (alongX) K.box(SKIRT, cx, sy, cz, len, sh, 0.02);
      else K.box(SKIRT, cx, sy, cz, 0.02, sh, len);
      const n = Math.floor(len / 0.15);
      for (let i = 0; i < n; i++) {
        const t = -len / 2 + (i + 0.5) * (len / n);
        if (alongX) K.box(FOLD, cx + t, sy, cz + out * 0.018, 0.07, sh, 0.022);
        else K.box(FOLD, cx + out * 0.018, sy, cz + t, 0.022, sh, 0.07);
      }
    };
    skirt(x0, z0 + DP / 2 - 0.01, true, W - 0.02, 1);
    skirt(x0, z0 - DP / 2 + 0.01, true, W - 0.02, -1);
    skirt(x0 + W / 2 - 0.01, z0, false, DP - 0.04, 1);
    skirt(x0 - W / 2 + 0.01, z0, false, DP - 0.04, -1);
    // a flight at each end, toward the back, and its handrail on the court side
    const zc = z0 - DP / 2 + 0.80, FW = 1.2;
    for (const s of [-1, 1]) {
      for (let j = 1; j <= 3; j++) {
        const top = g0 + 0.20 * j, xin = W / 2 + 0.03 + (3 - j) * 0.30;
        const xc = x0 + s * (xin + 0.15);
        K.box(SKIRT, xc, (g0 + top - 0.012) / 2, zc, 0.30, top - 0.012 - g0, FW);
        K.box(CARPET, xc, top - 0.006, zc, 0.30, 0.012, FW - 0.06);
        K.box(BRASS, x0 + s * (xin + 0.29), top - 0.004, zc, 0.02, 0.01, FW - 0.06);
        plat(xc, zc, 0.30, FW, top);
      }
      const rz = zc + FW / 2 - 0.05;
      const lo = [x0 + s * (W / 2 + 0.78), g0 + 0.20, rz], hi = [x0 + s * (W / 2 - 0.12), TOP, rz];
      K.box(RAIL, lo[0], lo[1] + 0.45, rz, 0.04, 0.9, 0.04);
      K.box(RAIL, hi[0], hi[1] + 0.45, rz, 0.04, 0.9, 0.04);
      K.rod(RAIL, [lo[0], lo[1] + 0.92, rz], [hi[0], hi[1] + 0.92, rz], 0.045);
    }
    plat(x0, z0, W, DP, TOP);
    col(x0, z0, W, DP, 0, TOP);
    const lz = z0 + DP / 2 - 0.75;
    lectern(K, x0, TOP + 0.01, lz, R);
    marker("regime-lectern", x0, TOP + 0.01, lz);
    K.flush(D.group);
    if (CBZ.flags) for (const s of [-1, 1]) {
      CBZ.flags.staff(D.group, { x: x0 + s * 2.3, y: TOP + 0.01, z: z0 - DP / 2 + 0.45, flyX: s, flyZ: 0, height: 2.9, outdoor: true, id: flagId() });
    }
  }
  function tintFountain(F, R) {
    // NOT an edit to govcomplex.js's fountain: a disc 4 cm above each of its
    // two pool surfaces, which is the separation that file's own height ladder
    // documents as the minimum that survives depth quantisation at 200 m.
    //
    // ONE fountain, not two. There is no PRESIDENT_COMPOUND_V2 branch here
    // because the tiered fountain is the only one govcomplex.js builds; the
    // pre-V2 stone stump was behind a flag that defaulted true from the day it
    // shipped, so that branch has never once run in a default build.
    disc(F.cx, 0.63, F.FOUNT_Z, 3.40, R.cloth, 24);   // basin pool sits at 0.59
    disc(F.cx, 1.67, F.FOUNT_Z, 1.12, R.cloth, 20);   // upper dish sits at 1.63
  }
  /* A SENTRY BOX, from its parts, open to the court (+z) so a man can stand
     in the doorway: a stone plinth one step up with a landing before the
     doorway; four corner posts; on the back and both sides a bottom rail, a
     lower panel with a raised field, a sill rail, glazing with a bar down
     and a bar across, a head rail and a frieze; over the doorway a head
     rail and a frieze with a gilt boss; a soffit with an overhang, a fascia
     with a gilt line, a low lead pyramid roof and a ball finial. 1.5 m
     square, 2.4 m to the eaves. The three walls collide; the doorway does
     not; the plinth is the floor. */
  function sentryBox(K, bx, bz, R) {
    const g0 = gy(bx, bz), W = 1.5, DD = 1.5, P = 0.12, FT = g0 + 0.18, EAVE = FT + 2.42;
    // painted timber in the house's ivory; the regime's colours on the
    // panels, the skirting rail and the fascia; gilt lines; a lead roof
    const STONE = 0xb5ad9e, STONE_D = 0x9d9586, BODY = 0xe2d9c6, DARK = R.band, FIELD = R.cloth, GILT = R.trim, LEAD = 0x50565b;
    const pz = bz + 0.14, pw = W + 0.30, pd = DD + 0.58;
    K.box(STONE, bx, (g0 - 0.02 + FT - 0.04) / 2, pz, pw, FT - 0.04 - (g0 - 0.02), pd);
    K.box(STONE_D, bx, FT - 0.02, pz, pw + 0.04, 0.04, pd + 0.04);                 // the nosing course
    for (const a of [-1, 1]) for (const b of [-1, 1]) {
      K.box(BODY, bx + a * (W / 2 - P / 2), (FT + EAVE) / 2, bz + b * (DD / 2 - P / 2), P, EAVE - FT, P);
    }
    // a closed side: (nx, nz) is its outward normal; it stands on the post line
    const side = function (nx, nz) {
      const alongX = nz !== 0, off = (alongX ? DD : W) / 2 - P / 2, span = (alongX ? W : DD) - 2 * P;
      const cx = bx + nx * off, cz = bz + nz * off;
      const piece = function (hex, y0, y1, th, len, out) {
        const L = len == null ? span : len, o = out || 0;
        if (alongX) K.box(hex, cx, (y0 + y1) / 2, cz + nz * o, L, y1 - y0, th);
        else K.box(hex, cx + nx * o, (y0 + y1) / 2, cz, th, y1 - y0, L);
      };
      piece(DARK, FT, FT + 0.12, 0.08);                                          // bottom rail
      piece(BODY, FT + 0.12, FT + 1.0, 0.04);                                    // lower panel
      piece(FIELD, FT + 0.24, FT + 0.88, 0.012, span - 0.26, 0.026);             // its raised field
      piece(BODY, FT + 1.0, FT + 1.1, 0.10);                                     // sill rail
      const g1 = FT + 1.1, g2 = FT + 2.1;
      if (alongX) K.pane(cx, (g1 + g2) / 2, cz, span, g2 - g1, 0.012);
      else K.pane(cx, (g1 + g2) / 2, cz, 0.012, g2 - g1, span);
      piece(BODY, g1, g2, 0.045, 0.035);                                         // bar down
      piece(BODY, FT + 1.72, FT + 1.755, 0.045);                                 // bar across
      piece(BODY, g2, g2 + 0.1, 0.08);                                           // head rail
      piece(BODY, g2 + 0.1, EAVE, 0.05);                                         // frieze
    };
    side(0, -1); side(-1, 0); side(1, 0);
    // the doorway: head rail, frieze, and the gilt boss on it
    const fz = bz + DD / 2 - P / 2;
    K.box(BODY, bx, FT + 2.15, fz, W - 2 * P, 0.10, 0.08);
    K.box(BODY, bx, (FT + 2.2 + EAVE) / 2, fz, W - 2 * P, EAVE - FT - 2.2, 0.05);
    K.cyl(GILT, bx, FT + 2.31, fz + 0.0375, 0.10, 0.10, 0.025, 18, "z");
    // a shelf inside for the log book
    K.box(BODY, bx, FT + 1.0, bz - DD / 2 + P / 2 + 0.12, W - 2 * P, 0.03, 0.2);
    // the roof
    const RW = W + 0.36, RD = DD + 0.36;
    K.box(DARK, bx, EAVE + 0.025, bz, RW, 0.05, RD);                                // soffit
    for (const s of [-1, 1]) {
      K.box(DARK, bx, EAVE + 0.02, bz + s * (RD / 2 + 0.015), RW + 0.06, 0.16, 0.03);
      K.box(GILT, bx, EAVE + 0.085, bz + s * (RD / 2 + 0.032), RW + 0.06, 0.022, 0.006);
      K.box(DARK, bx + s * (RW / 2 + 0.015), EAVE + 0.02, bz, 0.03, 0.16, RD);
      K.box(GILT, bx + s * (RW / 2 + 0.032), EAVE + 0.085, bz, 0.006, 0.022, RD + 0.06);
    }
    const roof = new THREE.ConeGeometry(Math.SQRT2 * RW / 2, 0.40, 4, 1);
    roof.rotateY(Math.PI / 4);
    roof.translate(bx, EAVE + 0.052 + 0.20, bz);
    K.add(LEAD, roof);
    K.cyl(GILT, bx, EAVE + 0.49, bz, 0.022, 0.034, 0.08, 8);
    K.ball(GILT, bx, EAVE + 0.565, bz, 0.055);
    col(bx, bz - DD / 2 + P / 2, W, P, 0, EAVE);
    for (const a of [-1, 1]) col(bx + a * (W / 2 - P / 2), bz, P, DD, 0, EAVE);
    plat(bx, pz, pw + 0.04, pd + 0.04, FT);
  }
  function hangGuardPosts(F, R) {
    const K = new Kit("regime-guardposts");
    for (const s of [-1, 1]) {
      const bx = F.cx + s * F.POST_DX, bz = F.POST_Z;
      sentryBox(K, bx, bz, R);
      marker(s > 0 ? "regime-guardpost-e" : "regime-guardpost-w", bx, gy(bx, bz), bz);
    }
    K.flush(D.group);
  }
  // A HUNG BOARD: a backing board centred at (x, y, z) facing +z, a gilt
  // frame of rails `fw` wide standing 0.055 proud of it, and a darker bead
  // stepping down into the picture. Returns where the picture goes: 12 mm
  // in front of the backing (it must not flicker against it from the gate)
  // with its edges tucked behind the bead.
  function frameBoard(K, x, y, z, w, h, fw, R) {
    K.box(R.band, x, y, z, w, h, 0.05);
    const fz = z + 0.0525, fd = 0.055;
    K.box(R.trim, x, y + h / 2 - fw / 2, fz, w, fw, fd);
    K.box(R.trim, x, y - h / 2 + fw / 2, fz, w, fw, fd);
    K.box(R.trim, x - w / 2 + fw / 2, y, fz, fw, h - 2 * fw, fd);
    K.box(R.trim, x + w / 2 - fw / 2, y, fz, fw, h - 2 * fw, fd);
    const iw = w - 2 * fw, ih = h - 2 * fw, bw = Math.min(0.03, fw * 0.4), bead = tone(R.trim, 0.72), bz = z + 0.041;
    K.box(bead, x, y + ih / 2 - bw / 2, bz, iw, bw, 0.032);
    K.box(bead, x, y - ih / 2 + bw / 2, bz, iw, bw, 0.032);
    K.box(bead, x - iw / 2 + bw / 2, y, bz, bw, ih - 2 * bw, 0.032);
    K.box(bead, x + iw / 2 - bw / 2, y, bz, bw, ih - 2 * bw, 0.032);
    return { w: iw - 2 * bw + 0.02, h: ih - 2 * bw + 0.02, z: z + 0.037 };
  }
  function hangPlate(F, R, name) {
    // THE PORTRAIT BOARD over the balcony door, behind the column plane: a
    // framed board, not a picture pasted on a slab. It hangs from the
    // order's architrave on two steel rods and two struts hold its foot off
    // the wall, so it is fixed to the house at both ends.
    const kind = R.plate;
    const title = kind === "martial" ? "MARTIAL LAW"
      : kind === "crest" ? "THE CROWN"
        : kind === "emblem" ? "THE PEOPLE" : name;
    const board = kind === "martial" ? "BY ORDER OF THE JUNTA"
      : kind === "emblem" ? "THE PEOPLE'S STATE" : name;
    const K = new Kit("regime-plate"), STEEL = 0x34383c;
    const PW = 3.56, PH = 3.02, pz = F.PLATE_Z - 0.06;
    const pic = frameBoard(K, F.cx, F.PLATE_Y, pz, PW, PH, 0.14, R);
    const top = F.PLATE_Y + PH / 2, back = pz - 0.025;
    for (const s of [-1, 1]) {
      const x = F.cx + s * (PW / 2 - 0.35);
      if (F.ARCH && F.ARCH - top > 0.03) K.box(STEEL, x, (top + F.ARCH) / 2, pz, 0.03, F.ARCH - top, 0.03);
      if (back - F.FACADE > 0.04) K.box(STEEL, x, F.PLATE_Y - PH / 2 + 0.3, (back + F.FACADE) / 2, 0.05, 0.05, back - F.FACADE);
    }
    facePlate(F.cx, F.PLATE_Y, pic.z, pic.w, pic.h, plateTex(kind, title, board, R));
    // THE NAME BOARD directly over the doorway, between the inner pair of
    // columns, on two brackets off the wall. Its lettering is civicPlaqueTex
    // at that texture's own 512 x 96, so the capitals are not stretched.
    if (CBZ.civicPlaqueTex) {
      const ny = 3.98, nz = F.BAN_Z - 0.045;
      const lab = frameBoard(K, F.cx, ny, nz, 2.62, 0.62, 0.06, R);
      const nb = nz - 0.025;
      if (nb - F.FACADE > 0.04) for (const s of [-1, 1]) K.box(STEEL, F.cx + s * 0.95, ny, (nb + F.FACADE) / 2, 0.04, 0.16, nb - F.FACADE);
      facePlate(F.cx, ny, lab.z, lab.w, lab.h, CBZ.civicPlaqueTex(name, R.trim));
    }
    K.flush(D.group);
  }

  // ============================================================
  //  §7  BUILD / TEARDOWN
  // ============================================================
  function teardown() {
    if (D.group && D.group.parent) D.group.parent.remove(D.group);
    if (CBZ.colliders) for (let i = 0; i < D.cols.length; i++) {
      const k = CBZ.colliders.indexOf(D.cols[i]);
      if (k >= 0) CBZ.colliders.splice(k, 1);
    }
    if (CBZ.platforms) for (let i = 0; i < D.plats.length; i++) {
      const k = CBZ.platforms.indexOf(D.plats[i]);
      if (k >= 0) CBZ.platforms.splice(k, 1);
    }
    if (D.cols.length && CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} }
    // Only what we MADE. cmat/boxGeom hand out shared, cached, _shared-flagged
    // objects that half the city is also drawing with; disposing those would
    // blank the compound.
    for (let i = 0; i < D.own.length; i++) { try { D.own[i].dispose(); } catch (e) {} }
    D.group = null; D.cols = []; D.plats = []; D.own = [];
    D.root = null; D.builtFor = null; D.layoutFor = null; D.pieces = 0;
  }
  function build(key, rec) {
    teardown();
    D.key = key;
    // the regime's flag becomes the nation's, everywhere it flies
    // (city/flags.js); "none" puts the republic's own back up
    D.nation = (rec && rec.id) || (countryRec() && countryRec().id) || (CBZ.flags ? CBZ.flags.home() : "republic");
    if (CBZ.flags) { try { CBZ.flags.setRegime(D.nation, key, !seen); } catch (e) {} }
    if (key === "none") return true;
    const R = REGIME[key];
    const s = site();
    if (!R || !s) { D.key = null; return false; }
    const A = CBZ.city && CBZ.city.arena;
    const root = (A && A.root) || CBZ.scene;
    if (!root) { D.key = null; return false; }

    D.group = new THREE.Group();
    root.add(D.group);
    D.root = root;
    D.builtFor = CBZ.govComplexes;
    D.layoutFor = s.layout || null;          // the house this was hung on (see the tick)
    D.group.visible = !(s.job && !s.built);

    const F = frame(s);
    const name = leaderName(rec !== undefined ? rec : countryRec());
    if (R.hang.banners) hangBanners(F, R);
    if (R.hang.gatehouse) hangGatehouse(F, R);
    if (R.hang.searchlights) hangSearchlights(F, R);
    if (R.hang.barriers) hangBarriers(F, R);
    if (R.hang.podium) hangPodium(F, R);
    if (R.hang.redWater) tintFountain(F, R);
    if (R.hang.guardposts) hangGuardPosts(F, R);
    hangPlate(F, R, name);

    D.pieces = D.group.children.length;
    if (D.cols.length && CBZ.markCollidersDirty) { try { CBZ.markCollidersDirty(); } catch (e) {} }
    return true;
  }

  // ============================================================
  //  §8  THE DETAIL CHANGES ORG. protection.js's record is the only public
  //  place a bodyguard's kit lives, and its two public, serialized fields are
  //  `gearTier` (which spawnMembers actually READS — GEAR[tier] is the
  //  weapon/ammo/hp the body comes out with) and `legalStatus`. There is no
  //  public uniform/outfit/tint field on a detail at all: the ped's clothes
  //  come from cityPostNpc's "security" archetype, which protection.js does
  //  not parameterise. So the org flip is a REAL one on the field that is
  //  read (rifles under a junta, the prior tier back when the republic
  //  returns) plus the bookkeeping one — and no reach into private state.
  // ============================================================
  function retintDetail(rec, key) {
    if (!rec || !CBZ.protection || !CBZ.protection.get) return null;
    const det = CBZ.protection.get("off_" + rec.id);
    if (!det) return null;
    const hard = (key === "junta" || key === "dictatorship" || key === "fascism");
    // Remember the pre-regime tier PER DETAIL RECORD. mode.js's fresh-run
    // sweep calls an explicit list of *Reset hooks and this file is not on it,
    // so a new life must heal itself: a different detail id means a different
    // republic, and the tier we memorised belongs to the last one.
    if (D.detailFor !== det.id) { D.detailFor = det.id; D.detailTier = null; }
    if (D.detailTier == null) D.detailTier = det.gearTier | 0;
    const wantTier = hard ? 2 : D.detailTier;
    const wantLegal = key === "junta" ? "junta" : hard ? "emergency" : "state";
    let changed = false;
    if ((det.gearTier | 0) !== wantTier) {
      det.gearTier = wantTier;
      const G = CBZ.protection.GEAR;
      if (G && G[wantTier]) det.wageRate = G[wantTier].wage;
      changed = true;
    }
    if (det.legalStatus !== wantLegal) { det.legalStatus = wantLegal; changed = true; }
    // Bodies already standing carry the OLD loadout. Dropping them makes the
    // next spawnMembers pass re-cut them with the new gear — protection.js's
    // own public despawn, not a poke at memberPedRefs.
    if (changed && CBZ.protection.despawnMembers) { try { CBZ.protection.despawnMembers(det); } catch (e) {} }
    return { id: det.id, gearTier: det.gearTier, legalStatus: det.legalStatus };
  }

  // ============================================================
  //  §9  THE PRESS. presidency's interior press corps is another file's; this
  //  is the one-line oracle it can read instead of duplicating the govType
  //  ladder. A dictatorship, a fascist state and a junta have no press pool
  //  in the hall; a crown and a people's state keep the cameras.
  // ============================================================
  function pressAllowed() {
    const k = D.key || read().key;
    return !(k === "dictatorship" || k === "fascism" || k === "junta");
  }

  // ============================================================
  //  §10 THE TICK. ~1 Hz, and the ONLY thing it does at speed is compare one
  //  string. Order 38.782 — measured by grep: 38.76 cashstore, 38.78
  //  presidency, 38.785 president_agenda, 38.79 construction, 38.8 empire.
  //  So this sits between presidency's own tick and the agenda's, and reads a
  //  status() that is already fresh this frame.
  //
  //  presidency.js also publishes an event bus, and `press("emergency")` /
  //  `press("doctrine")` / `press("crown")` are the exact orders that move
  //  govType. Subscribing does not replace the poll (regimes.js, crown.js and
  //  civilwar.js all flip govType with no order behind it) — it just collapses
  //  the up-to-one-second lag on the player's OWN button to a single frame.
  // ============================================================
  let t = 0, seen = false, lastDetail = null;
  if (CBZ.presidency && typeof CBZ.presidency.on === "function") {
    try {
      CBZ.presidency.on("order", function () { t = 99; });
      CBZ.presidency.on("sworn", function () { t = 99; });
    } catch (e) {}
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.782, function (dt) {
    if (!on() || !g) return;
    t += dt;
    if (t < 1.0) return;
    t = 0;
    // LEAVING CITY MODE DROPS THE DRESSING. The group is parented to the arena
    // root, which mode.js throws away; holding a reference to it (and to our
    // own geometries) past the exit is a leak, and re-entry rebuilds against
    // the new root anyway.
    if (g.mode !== "city") { if (D.group) { teardown(); D.key = null; } return; }
    const s = site();
    if (!s) return;
    // THE HOUSE STREAMS (govcomplex.js site.job): the Mansion is built when
    // you come near and, on a phone, let go again when you leave. Found in the
    // play check: a regime that changed while the house was not standing (a
    // save that boots a dictatorship, a coup while you are across the map) was
    // hung from the fallback numbers in frame(), because site.layout did not
    // exist yet, and it was never hung again, so the banners stood off the
    // real front. Now the dressing is hung again whenever the house's
    // published layout changes, and it is shown only while the house stands.
    if (D.group) D.group.visible = !(s.job && !s.built);

    const now = read();
    // A world rebuild replaces CBZ.govComplexes (and with it every offset we
    // solved against) and the arena root; re-hang against the new one.
    const stale = D.group && (D.builtFor !== CBZ.govComplexes || D.layoutFor !== (s.layout || null) ||
      (D.root && D.root !== ((CBZ.city && CBZ.city.arena && CBZ.city.arena.root) || CBZ.scene)));
    if (now.key === D.key && !stale) return;

    const from = D.key;
    // A throw here would take the whole updater chain down with it, and this
    // is decoration: the compound must never be able to stop the frame.
    try {
      if (!build(now.key, now.rec)) return;
    } catch (e) {
      try { console.error("[president_regime] dressing failed", e); } catch (e2) {}
      teardown(); D.key = null; return;
    }
    D.lastChangeDay = day();
    try { lastDetail = retintDetail(now.rec, now.key); } catch (e) { lastDetail = null; }
    // the hall's press pool follows the regime (interior_programs.js owns the rows)
    if (CBZ.presidentInteriorPressSet) { try { CBZ.presidentInteriorPressSet(pressAllowed()); } catch (e) {} }

    // ONE headline per real change. Booting straight into a save that is
    // already a dictatorship is not a change and does not get a headline.
    if (seen && from !== now.key && !stale) {
      if (now.key === "none") { big(RESTORED); feed("The banners are coming down at the White House.", "#8fc1ff"); }
      else {
        const R = REGIME[now.key];
        big(R.headline);
        feed(R.note, "#ffd76a");
      }
    }
    seen = true;
  });

  // ============================================================
  //  §11 PUBLIC API + AUDIT
  // ============================================================
  function audit() {
    const now = read();
    return {
      govType: now.govType,
      mode: D.key || "none",
      seat: now.seat,
      pieces: D.pieces,
      colliders: D.cols.length,
      platforms: D.plats.length,
      lastChangeDay: D.lastChangeDay,
      pressAllowed: pressAllowed(),
      detail: lastDetail,
      dressed: !!D.group,
    };
  }
  CBZ.presidentRegime = {
    mode: function () { return D.key || "none"; },
    pressAllowed: pressAllowed,
    audit: audit,
    // harness/test hooks only — not part of the public contract
    _read: read, _build: build, _teardown: teardown, _dress: D,
  };
  CBZ.presidentRegimeAudit = audit;
})();
