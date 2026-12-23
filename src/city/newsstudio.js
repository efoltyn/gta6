/* ============================================================
   city/newsstudio.js — THE NEWS ONE STUDIO. The picture behind every TV.

   OWNER: "the TV is super fake and shows a fake person instead of an actual
   character in the game. It doesn't have to be a real character, but right
   now it doesn't look like the characters in the game look."

   The anchor was a 2D cartoon painted into city/newsroom.js's canvas: an
   ellipse head, four rectangles of eyes and brows, a trapezoid suit. Now the
   anchor IS a game character: CBZ.human.build (entities/character.js), a
   heritage.js face, a suit from the one wardrobe (CBZ.human.dress ->
   city/outfits.js + clothes.js), sitting through the rig's own seated pose,
   blinking and looking into the lens through systems/facial.js
   (rig.faceCamera), and moving the mouth to the words he or she is reading
   (rig._say, the same channel the over-head speech lines drive).

   THE SET (its own THREE.Scene, never added to the world). It was a skyline
   painted on a card, two glowing boxes, a "truss" of two bars with box
   lamps, a box for a chair back and a desk of three boxes. Painted grey,
   none of it read. Now it is built from the parts a real studio has, at
   real sizes, fitted round the first anchor's measured frame:
     - THE SET FLOOR: a riser 18 cm off the studio floor, bullnosed, with a
       lit channel in its face. The anchors' feet are on its top (y 0).
     - THE DESK: a 55 mm top with a rounded edge; a three-facet front with a
       recessed lit channel and the NEWS ONE mark set into a panel; a
       recessed kick; solid end pedestals; open knee space behind. On it: a
       sheaf of script pages, a squared stack with a clip, a pen, a mug with
       a handle, an open laptop and a monitor facing the anchor.
     - THE CHAIR: one per anchor, fitted to that body (a back padded in
       channels, a headrest, arms on posts, a gas column, a five-star base on
       casters), moved with the anchor when the second one is fitted.
     - THE LIGHTING: a box truss (four chords, diagonal lacing) hung on wire
       ropes, carrying Fresnels on hook clamps and yokes, with barn doors and
       safety cables, aimed at the anchor; two LED panels in yokes on tripod
       stands where the old glowing boxes were.
     - THE VIDEO WALL: a curved LED wall of 0.5 m cabinets (seams, a frame, a
       plinth) behind the desk. It shows the REAL CITY by the real light (the
       game's downtown across the south harbour, drawn into a small texture
       at most once per light, day and night, per session; once on a phone),
       or, before there is a picture for that light and while downtown is not
       standing to be seen, the channel's graphics by the hour. See "THE
       VIDEO WALL'S PICTURE".
   Lights: three directional and a hemisphere (no point or spot lights:
   core/lightpin.js budgets those for the world scene only).

   COST. The set is merged into six meshes, one per material (vertex
   colours), and each anchor's chair is one mesh. audit() reports the draw
   calls and triangles of the last studio picture (from the renderer) and the
   set's own counts.

   THE PICTURE (one for every TV): two 640x360 WebGLRenderTargets, ping-
   ponged. Each frame draws, one over the other,
     (1) what is behind: the studio with its anchor ("anchor"), or the REAL
         CITY from a field camera on a kerb ("field"), or a canvas of the
         channel's own (o.under: the weather map, a place from the air);
     (2) whoever stands before it (o.stand: "reporter", "weather"): a person of
         the game in a scene of their own, lit by the hour of the place, so the
         reporter is in the picture of the street and never in the street;
     (3) the channel's furniture: its overlay canvas, and the crawl, a strip
         that slides without being painted again (o.strip).
   The TV material then samples the target just drawn. Ping-pong is why a TV
   inside a field shot never samples the target being written.

   A PHONE THAT CANNOT DRAW THE STREET TWICE gets the street as it stood: one
   picture of it a report (S.still), and the reporter moves in front of that.

   WHO DECIDES WHEN: city/television.js. This file never ticks on its own.

   PUBLIC: CBZ.newsStudio = { ok, prepare(overlayTex) -> can it be drawn yet?,
     render(shot, overlayTex, dt, {under, stand, strip}), say(text),
     framing(kind), field(at), fieldSpot, stand(who) -> is he there yet?,
     texture(), audit() }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const RW = 640, RH = 360;
  const VFOV = 26;                       // the studio lens (deg, vertical)
  const FIELD_FOV = 52;
  const FIELD_FAR = 320;
  const FLOOR = -0.18;                   // the studio floor; the riser top (the set floor) is 0

  const S = {
    built: false, failed: false, why: null,
    scene: null, cam: null, fieldCam: null,
    ov: null, ovCam: null, ovMat: null,
    rtA: null, rtB: null, front: null,
    anchors: {}, anchor: null, shift: null,
    framing: "desk",
    wallCtx: null, wallTex: null, wallMat: null, wallRaw: false, wallNight: null, wallBox: null, wallShows: null,
    cityRT: [null, null], cityHave: [false, false], cityCam: null, cityTry: -1e9, cityShots: 0, msCity: 0, msCityMax: 0, desk: null,
    setMeshes: 0, setTris: 0, chairMat: null,
    renders: 0, fieldRenders: 0, ms: 0, msLast: 0, msField: 0, last: 0, calls: 0, tris: 0,
    fieldSpot: null, say: null, firstKey: null,
  };

  function ok() {
    if (S.failed) return false;
    const R = CBZ.renderer;
    if (!R || typeof R.setRenderTarget !== "function") return false;
    if (!CBZ.human || !CBZ.human.build || !CBZ.animChar) return false;
    return typeof document !== "undefined";
  }
  function hour() { try { return CBZ.citySunHour ? +CBZ.citySunHour() : 12; } catch (e) { return 12; } }
  function night() { const h = hour(); return h < 6.5 || h >= 19.5; }

  /* ---- THE KIT: parts in studio space, one mesh per material at the end ---
     Every part is made non-indexed with position, normal, uv and a vertex
     colour, so any three.js shape merges with any other. push()/pop() give a
     local frame (a lamp built at its own origin, then hung on the truss). */
  const _m4 = new THREE.Matrix4(), _q4 = new THREE.Quaternion(), _e4 = new THREE.Euler();
  const _p4 = new THREE.Vector3(), _s4 = new THREE.Vector3(1, 1, 1);
  const _up = new THREE.Vector3(0, 1, 0), _dir = new THREE.Vector3(), _col = new THREE.Color();
  function Kit() { this.b = {}; this.stack = [new THREE.Matrix4()]; }
  Kit.prototype.push = function (x, y, z, rx, ry, rz) {
    _e4.set(rx || 0, ry || 0, rz || 0, "YXZ");
    const m = new THREE.Matrix4().compose(_p4.set(x, y, z), _q4.setFromEuler(_e4), _s4);
    this.stack.push(this.stack[this.stack.length - 1].clone().multiply(m));
  };
  Kit.prototype.pop = function () { if (this.stack.length > 1) this.stack.pop(); };
  Kit.prototype.put = function (key, hex, geo, x, y, z, rx, ry, rz) {
    let g = geo;
    if (g.index) { g = geo.toNonIndexed(); geo.dispose(); }
    _e4.set(rx || 0, ry || 0, rz || 0, "YXZ");
    _m4.compose(_p4.set(x || 0, y || 0, z || 0), _q4.setFromEuler(_e4), _s4);
    _m4.premultiply(this.stack[this.stack.length - 1]);
    g.applyMatrix4(_m4);
    const names = Object.keys(g.attributes);
    for (let i = 0; i < names.length; i++) if (names[i] !== "position" && names[i] !== "normal" && names[i] !== "uv") g.deleteAttribute(names[i]);
    const n = g.attributes.position.count;
    if (!g.attributes.uv) g.setAttribute("uv", new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    const c = new Float32Array(n * 3);
    _col.set(hex);
    for (let i = 0; i < n; i++) { c[i * 3] = _col.r; c[i * 3 + 1] = _col.g; c[i * 3 + 2] = _col.b; }
    g.setAttribute("color", new THREE.BufferAttribute(c, 3));
    g.clearGroups();
    (this.b[key] || (this.b[key] = [])).push(g);
    return g;
  };
  Kit.prototype.box = function (key, hex, w, h, d, x, y, z, rx, ry, rz) {
    if (!(w > 0.0005 && h > 0.0005 && d > 0.0005)) return null;
    return this.put(key, hex, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz);
  };
  // a cylinder along y (rx: PI/2 lays it along z, rz: PI/2 along x)
  Kit.prototype.cyl = function (key, hex, r0, r1, h, seg, x, y, z, rx, ry, rz, open) {
    return this.put(key, hex, new THREE.CylinderGeometry(r0, r1, h, seg || 12, 1, !!open), x, y, z, rx, ry, rz);
  };
  // a round bar from point a to point b (in the current frame)
  Kit.prototype.rod = function (key, hex, a, b, r, seg) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz);
    if (L < 1e-4) return null;
    const g = new THREE.CylinderGeometry(r, r, L, seg || 6, 1, true);
    g.applyQuaternion(_q4.setFromUnitVectors(_up, _dir.set(dx / L, dy / L, dz / L)));
    return this.put(key, hex, g, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  };
  // a ring in the xy plane (around z)
  Kit.prototype.torus = function (key, hex, R, r, seg, tub, arc, x, y, z, rx, ry, rz) {
    return this.put(key, hex, new THREE.TorusGeometry(R, r, seg || 6, tub || 14, arc || Math.PI * 2), x, y, z, rx, ry, rz);
  };
  // a flat w x h face toward +z; uv = [u0, v0, u1, v1] maps it into a picture
  Kit.prototype.quad = function (key, hex, w, h, x, y, z, rx, ry, rz, uv) {
    const g = new THREE.PlaneGeometry(w, h);
    if (uv) { const a = g.attributes.uv; for (let i = 0; i < a.count; i++) a.setXY(i, uv[0] + a.getX(i) * (uv[2] - uv[0]), uv[1] + a.getY(i) * (uv[3] - uv[1])); }
    return this.put(key, hex, g, x, y, z, rx, ry, rz);
  };
  Kit.prototype.disc = function (key, hex, r0, r1, seg, x, y, z, rx, ry, rz) {
    return this.put(key, hex, r0 > 0 ? new THREE.RingGeometry(r0, r1, seg || 20) : new THREE.CircleGeometry(r1, seg || 20), x, y, z, rx, ry, rz);
  };
  // turned about y: prof is [[radius, y], ...] from the bottom up
  Kit.prototype.lathe = function (key, hex, prof, seg, x, y, z) {
    const pts = prof.map(function (p) { return new THREE.Vector2(p[0], p[1]); });
    return this.put(key, hex, new THREE.LatheGeometry(pts, seg || 16), x, y, z);
  };
  // a padded block: a w x h face toward +z, d deep, every edge rounded by r
  Kit.prototype.pad = function (key, hex, w, h, d, r, x, y, z, rx, ry, rz) {
    const a = w / 2, b = h / 2, sh = new THREE.Shape();
    sh.moveTo(-a, -b); sh.lineTo(a, -b); sh.lineTo(a, b); sh.lineTo(-a, b); sh.closePath();
    const bev = Math.max(0.001, Math.min(r, d / 2 - 0.001, a - 0.001, b - 0.001));
    const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.001, d - 2 * bev), bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelOffset: -bev, bevelSegments: 3, curveSegments: 2 });
    g.translate(0, 0, -d / 2 + bev);
    return this.put(key, hex, g, x, y, z, rx, ry, rz);
  };
  // a horizontal slab with the outline pts [[x, z], ...] from y0 to y1, its
  // edges rounded by bev (a bullnose)
  Kit.prototype.slab = function (key, hex, pts, y0, y1, bev) {
    const sh = new THREE.Shape();
    for (let i = 0; i < pts.length; i++) { if (i) sh.lineTo(pts[i][0], -pts[i][1]); else sh.moveTo(pts[i][0], -pts[i][1]); }
    sh.closePath();
    const b = bev || 0;
    const g = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.001, (y1 - y0) - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 3, curveSegments: 2 });
    g.rotateX(-Math.PI / 2);           // shape (x, -z) -> (x, z); the extrusion goes up
    g.translate(0, y0 + b, 0);
    return this.put(key, hex, g);
  };
  // a cable through points (closed: a loop)
  Kit.prototype.tube = function (key, hex, pts, r, closed) {
    const curve = new THREE.CatmullRomCurve3(pts.map(function (p) { return new THREE.Vector3(p[0], p[1], p[2]); }), !!closed);
    return this.put(key, hex, new THREE.TubeGeometry(curve, pts.length * 4, r, 5, !!closed));
  };
  Kit.prototype.mesh = function (key, mat, name) {
    const list = this.b[key];
    if (!list || !list.length) return null;
    const geo = list.length === 1 ? list[0] : THREE.BufferGeometryUtils.mergeGeometries(list, false);
    if (!geo) throw new Error("studio: could not merge " + key);
    if (geo !== list[0]) for (let i = 0; i < list.length; i++) list[i].dispose();
    this.b[key] = [];
    geo.computeBoundingSphere();
    const m = new THREE.Mesh(geo, mat);
    m.name = name;
    m.castShadow = false; m.receiveShadow = false;
    m.matrixAutoUpdate = false; m.updateMatrix();
    return m;
  };

  // a convex outline [[x, z], ...] moved in by d on every side
  function inset(p, d) {
    const n = p.length, L = [], out = [];
    let area = 0;
    for (let i = 0; i < n; i++) { const q = p[i], r = p[(i + 1) % n]; area += q[0] * r[1] - r[0] * q[1]; }
    const s = area > 0 ? 1 : -1;
    for (let i = 0; i < n; i++) {
      const q = p[i], r = p[(i + 1) % n], ex = r[0] - q[0], ez = r[1] - q[1], l = Math.hypot(ex, ez) || 1;
      L.push({ px: q[0] - s * ez / l * d, pz: q[1] + s * ex / l * d, ex: ex / l, ez: ez / l });
    }
    for (let i = 0; i < n; i++) {
      const A = L[(i + n - 1) % n], B = L[i], den = A.ex * B.ez - A.ez * B.ex;
      if (Math.abs(den) < 1e-9) { out.push([B.px, B.pz]); continue; }
      const t = ((B.px - A.px) * B.ez - (B.pz - A.pz) * B.ex) / den;
      out.push([A.px + A.ex * t, A.pz + A.ez * t]);
    }
    return out;
  }
  // a frame on the edge a -> b of an outline: origin mid-edge, x along it, z
  // out of the outline (edges listed round the front from left to right)
  function edgeFrame(K, a, b, y) {
    const ux = b[0] - a[0], uz = b[1] - a[1];
    K.push((a[0] + b[0]) / 2, y || 0, (a[1] + b[1]) / 2, 0, Math.atan2(-uz, ux), 0);
    return Math.hypot(ux, uz);
  }

  /* ---- the set's materials (its own: nothing here is shared with the world) */
  function vc(rough, metal) { return new THREE.MeshStandardMaterial({ vertexColors: true, roughness: rough, metalness: metal }); }
  function lit(map) {
    const m = new THREE.MeshBasicMaterial({ vertexColors: !map, map: map || null });
    m.toneMapped = false;
    return m;
  }

  /* ---- THE VIDEO WALL'S PICTURE ------------------------------------------
     THE REAL CITY when it can be seen: CBZ.scene drawn from a camera across
     the south harbour from downtown, at the real hour, into the wall's own
     target (THREE.screenTarget: the screen's tone curve, as cctv.js's
     feeds). Taken the first time the wall needs a picture for this light,
     never per frame. The city streams and far-culls what is
     away from the player: from the Executive Mansion, 3.8 km out, a picture of
     downtown is black sky and hollow towers. So it is taken only while
     downtown is standing round the player (downtownStanding). Otherwise the
     wall shows the city as last seen by the same light, or, before there is
     one, the channel's graphics by the hour (paintWall); a TV on screen asks
     again every few seconds of picture (a cheap check, no drawing).
     COST. A shot is one more draw of the city, so there are few of them: at
     most one per light (day, night) per session, and on a phone one per
     session; into a small target (512 x 220, 320 x 138 on a phone), with a
     1400 m far plane and the sun's shadow map left alone. The first shot
     after the player reaches downtown can also pay for uploading buffers the
     far-cull had evicted (whoever draws them first pays that). */
  const WALL_W = 1024, WALL_H = 440;           // the wall is 7 x 3 m (the graphics canvas)
  const CITY_FOV = 22;                          // the city camera (deg, vertical): a long lens across the water
  function phone() { return CBZ.deviceClass === "phone"; }
  function downtownStanding() {
    const A = CBZ.city && CBZ.city.arena, C = CBZ.CITY && CBZ.CITY.center, P = CBZ.player, V = vantage();
    if (!A || !C || !P || !P.pos || !V) return false;
    // the camera must stand inside the sky dome (850 m round the player)
    if (Math.hypot(P.pos.x - V.x, P.pos.z - V.z) > 600) return false;
    const lots = A.lots || [];
    let n = 0, up = 0;
    for (let i = 0; i < lots.length; i++) {
      const l = lots[i], b = l && l.building;
      if (!b || Math.abs(l.cx - C.x) > 210 || Math.abs(l.cz - C.z) > 210) continue;
      n++;
      let p = b.group;
      while (p && p.visible !== false && !p.isScene) p = p.parent;
      if (p && p.isScene) up++;
    }
    return n >= 10 && up >= 0.85 * n;
  }
  // 440 m south of downtown and 26 m up, across the water. The lens is aimed
  // at the middle of downtown, which lands a little left of the wall's middle
  // (behind the anchor), and tipped up so the rooftops and the sky fall in the
  // lower half of the wall: the half the desk shot sees.
  let _vant = null;
  function vantage() {
    if (_vant) return _vant;
    const C = CBZ.CITY && CBZ.CITY.center;
    if (!C) return null;
    const x = C.x + 35, y = 26, z = C.z + 440, D = 440;
    const tanH = Math.tan(THREE.MathUtils.degToRad(CITY_FOV / 2)) * WALL_W / WALL_H;
    const yaw = Math.atan2(C.x - x, -(C.z - z)) - Math.atan((0.42 - 0.5) * 2 * tanH);   // bearing: 0 = north (-z)
    _vant = { x: x, y: y, z: z, lx: x + Math.sin(yaw) * D, ly: y + D * Math.tan(THREE.MathUtils.degToRad(2.5)), lz: z - Math.cos(yaw) * D };
    return _vant;
  }
  // one picture per light: [day, night]. A PHONE TAKES NONE: all that the harbour sees
  // went to its GPU for this one picture behind a head on a screen, in one frame, 3.3 s
  // of the 3.9; its wall shows the channel's own graphics.
  function cityShot(k) {
    const R = CBZ.renderer, sc = CBZ.scene;
    if (!R || !sc || !S.wallMat || phone() || !downtownStanding()) return false;
    return shoot(k);
  }
  const _clear = new THREE.Color();
  function shoot(k) {
    const R = CBZ.renderer, sc = CBZ.scene, V = vantage();
    if (!R || !sc || !V) return false;
    if (!S.cityRT[k]) {
      const w = phone() ? 320 : 512, h = Math.round(w * WALL_H / WALL_W);
      const t = new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat });
      t.texture.generateMipmaps = false;
      if (S.wallRaw) THREE.screenTarget(t); else if (THREE.SRGBColorSpace != null) t.texture.colorSpace = THREE.SRGBColorSpace;
      S.cityRT[k] = t;
    }
    if (!S.cityCam) S.cityCam = new THREE.PerspectiveCamera(CITY_FOV, WALL_W / WALL_H, 2, 1400);
    const cm = S.cityCam;
    cm.position.set(V.x, V.y, V.z); cm.lookAt(V.lx, V.ly, V.lz); cm.updateMatrixWorld(true);
    const prevTarget = R.getRenderTarget(), prevAutoClear = R.autoClear, sm = R.shadowMap;
    const prevAuto = sm ? sm.autoUpdate : false, prevNeeds = sm ? sm.needsUpdate : false;
    const fog = sc.fog && sc.fog.isFog ? sc.fog : null, fn = fog ? fog.near : 0, ff = fog ? fog.far : 0;
    R.getClearColor(_clear);
    const prevAlpha = R.getClearAlpha();
    const t0 = now();
    let done = false;
    try {
      if (sm) { sm.autoUpdate = false; sm.needsUpdate = false; }       // the sun's shadow map is left as it is
      // a clear day's haze over the harbour, not a phone's short draw distance;
      // past the far plane, the haze's own colour
      if (fog) {
        if (ff < 1000) { fog.near = Math.max(fn, 480); fog.far = 1000; }
        R.setClearColor(fog.color, 1);
      }
      R.setRenderTarget(S.cityRT[k]);
      R.autoClear = true;
      R.render(sc, cm);
      done = true;
    } catch (e) {
      S.why = String(e && e.message || e);
    } finally {
      if (fog) { fog.near = fn; fog.far = ff; }
      R.setClearColor(_clear, prevAlpha);
      R.autoClear = prevAutoClear;
      R.setRenderTarget(prevTarget || null);
      if (sm) { sm.autoUpdate = prevAuto; sm.needsUpdate = prevNeeds; }
    }
    S.msCity = now() - t0;
    if (S.msCity > S.msCityMax) S.msCityMax = S.msCity;
    if (!done) return false;
    S.cityHave[k] = true;
    S.cityShots++;
    return true;
  }
  function showCity(k) {
    const tex = S.cityRT[k].texture;
    if (S.wallMat.map !== tex) { S.wallMat.map = tex; S.wallMat.needsUpdate = true; }
  }
  // the wall's picture for this hour: the city by this light (taken now if
  // there is none yet and downtown can be seen), else the channel's graphics
  function wallPicture() {
    S.cityTry = _clock;
    const nt = night(), k = nt ? 1 : 0;
    if (S.cityHave[k] || cityShot(k)) { showCity(k); S.wallNight = nt; S.wallShows = "city"; return; }
    if (S.wallShows !== "graphics" || S.wallNight !== nt) paintWall();
  }
  function paintWall() {
    S.wallShows = "graphics";
    if (S.wallMat && S.wallMat.map !== S.wallTex) { S.wallMat.map = S.wallTex; S.wallMat.needsUpdate = true; }
    const c = S.wallCtx, W = WALL_W, H = WALL_H, nt = night();
    S.wallNight = nt;
    const bg = c.createLinearGradient(0, 0, 0, H);
    if (nt) { bg.addColorStop(0, "#020611"); bg.addColorStop(0.55, "#071637"); bg.addColorStop(1, "#0d2556"); }
    else { bg.addColorStop(0, "#0b2a5e"); bg.addColorStop(0.6, "#1a4f95"); bg.addColorStop(1, "#2d6dbd"); }
    c.fillStyle = bg; c.fillRect(0, 0, W, H);
    // light sweeps across the field
    c.save();
    c.globalCompositeOperation = "lighter";
    for (let i = 0; i < 4; i++) {
      const x = W * (0.12 + i * 0.27), g = c.createLinearGradient(x - 90, 0, x + 90, 0);
      g.addColorStop(0, "rgba(120,170,255,0)"); g.addColorStop(0.5, nt ? "rgba(90,140,255,.10)" : "rgba(170,210,255,.12)"); g.addColorStop(1, "rgba(120,170,255,0)");
      c.fillStyle = g;
      c.beginPath(); c.moveTo(x - 60, 0); c.lineTo(x + 70, 0); c.lineTo(x - 40, H); c.lineTo(x - 170, H); c.closePath(); c.fill();
    }
    c.restore();
    // the globe: lines of latitude and longitude over a lit disc, right of the anchor
    const B = S.wallBox || { anchorU: 0.42, markU: 0.2, rowV: 0.55 };
    const gx = W * Math.min(0.86, B.anchorU + 0.36), gy = H * 0.50, gr = H * 0.44;
    const disc = c.createRadialGradient(gx - gr * 0.3, gy - gr * 0.35, gr * 0.1, gx, gy, gr);
    disc.addColorStop(0, nt ? "rgba(60,120,230,.35)" : "rgba(130,190,255,.40)"); disc.addColorStop(1, "rgba(20,60,140,.08)");
    c.fillStyle = disc; c.beginPath(); c.arc(gx, gy, gr, 0, Math.PI * 2); c.fill();
    c.strokeStyle = nt ? "rgba(140,190,255,.30)" : "rgba(200,230,255,.34)"; c.lineWidth = 2;
    for (let i = -3; i <= 3; i++) { c.beginPath(); c.ellipse(gx, gy + i * gr * 0.27, Math.sqrt(Math.max(0, 1 - Math.pow(i * 0.27, 2))) * gr, 3, 0, 0, Math.PI * 2); c.stroke(); }
    for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(gx, gy, Math.abs(Math.cos(i * Math.PI / 6)) * gr + 1, gr, 0, 0, Math.PI * 2); c.stroke(); }
    c.beginPath(); c.arc(gx, gy, gr, 0, Math.PI * 2); c.stroke();
    // the channel's mark in the clear left of the anchor, at shoulder height
    const mx = W * B.markU, my = H * (1 - B.rowV), mw = W * (B.markW || 0.09), mh = mw * (WALL_W / WALL_H) * (3 / 7) * 0.36;
    c.fillStyle = "#c0392b"; c.fillRect(mx - mw / 2, my - mh / 2, mw, mh);
    let fs = Math.max(6, Math.round(mh * 0.56));
    c.font = "bold " + fs + "px Arial, sans-serif";
    while (fs > 6 && c.measureText("NEWS ONE").width > mw * 0.86) { fs--; c.font = "bold " + fs + "px Arial, sans-serif"; }
    c.fillStyle = "#ffffff"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("NEWS ONE", mx, my + 1);
    c.fillStyle = "rgba(255,255,255,.85)"; c.fillRect(mx - mw / 2, my + mh / 2 + 6, mw, 3);
    c.textAlign = "left";
    if (S.wallTex) S.wallTex.needsUpdate = true;
  }
  // the desk's mark: the channel's name, backlit in a panel (painted once)
  function markTexture() {
    const cv = document.createElement("canvas"); cv.width = 512; cv.height = 128;
    const c = cv.getContext("2d");
    const g = c.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, "#13254a"); g.addColorStop(1, "#0a1630");
    c.fillStyle = g; c.fillRect(0, 0, 512, 128);
    c.fillStyle = "#c0392b"; c.fillRect(70, 30, 372, 68);
    c.fillStyle = "#ffffff"; c.font = "bold 50px Arial, sans-serif"; c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText("NEWS ONE", 256, 66);
    c.fillStyle = "rgba(255,255,255,.75)"; c.fillRect(70, 106, 372, 3);
    const t = new THREE.CanvasTexture(cv);
    if (THREE.SRGBColorSpace != null) t.colorSpace = THREE.SRGBColorSpace;
    return t;
  }

  /* ---- THE ANCHOR: a real person off the one human door ----------------- */
  const ANCHORS = {
    // day and night desks, each a stable person (seeded heritage roll)
    day:   { build: "f", outfit: "exec_navy", seed: "newsone|anchor|day" },
    night: { build: "m", outfit: "official_suit", seed: "newsone|anchor|night" },
  };
  function buildAnchor(key) { const it = anchorPieces(key); let r = it.next(); while (!r.done) r = it.next(); return r.value; }
  function* anchorPieces(key) {
    const A = ANCHORS[key];
    const fem = A.build === "f";
    const body = { build: A.build, legs: 0x1d2433, torso: 0x1d2433, collar: 0x1d2433, arms: 0x1d2433, shoes: 0x16161a };
    const look = CBZ.heritageRoll ? CBZ.heritageRoll(null, A.seed) : null;
    if (look) {
      body.skin = look.skin; body.hair = look.hair;
      if (look.eye != null) body.eye = look.eye;
      body.nose = look.nose; body.lips = look.lips; body.eyeShape = look.eyeShape;
      if (!fem) body.hairStyle = look.bald ? "buzz" : "short";       // an anchor is clean-shaven and groomed
    } else { body.skin = 0xc9a07a; body.hair = 0x2a1f18; }
    if (fem) {
      body.longHair = true;
      body.hairStyle = CBZ.cityHairStyleFor ? (CBZ.cityHairStyleFor({ seed: 41, sex: "f", band: "adult", job: "news anchor" }) || "long") : "long";
    }
    const ch = CBZ.human.build(body);
    if (!ch || !ch.group) return null;
    yield;
    try { CBZ.human.dress(ch, A.outfit); } catch (e) {}
    yield;
    ch.sitting = true;
    ch.seatRef = { cushion: SEAT_Y, floorBelow: 0, kind: "exec" };   // upright: a desk chair worn for the camera
    ch._facePlayer = true;           // facial.js leaves the neck to this file (the nod, the turn)
    ch.faceCamera = S.cam;           // and the eyes go to the lens
    ch.group.name = "newsone-anchor";
    S.scene.add(ch.group);
    const rec = { key: key, ch: ch, frame: null, chair: null };
    settle(rec);
    yield;
    rec.frame = measure(rec);
    yield;
    rec.chair = buildChair(rec);
    ch.group.visible = false;
    return rec;
  }
  const SEAT_Y = 0.47;               // the cushion the rig sits on (its seatRef)

  // the anchor's own pose over the seated rig: forearms on the desk, hands
  // that talk, a head that nods on the stresses and drifts between lines
  function pose(ch, t, talking) {
    const P = ch.parts, J = ch.low;
    if (!P || !J) return;
    // a gesture every few seconds while reading: one hand lifts, opens, comes back
    const cyc = 3.8, k = Math.floor(t / cyc), u = (t - k * cyc) / 1.7;
    const g = talking && u < 1 ? Math.pow(Math.sin(Math.PI * u), 2) * (k % 3 === 2 ? 0.55 : 1) : 0;
    const gl = (k & 1) ? g : 0, gr = (k & 1) ? 0 : g;
    const both = talking && (k % 5 === 4) ? g * 0.6 : 0;          // now and then both hands open
    const L = gl + both, Rr = gr + both;
    if (P.la) { P.la.rotation.set(-0.42 - L * 0.32, -0.26 + L * 0.12, 0.15 + L * 0.10); }
    if (P.ra) { P.ra.rotation.set(-0.42 - Rr * 0.32, 0.26 - Rr * 0.12, -0.15 - Rr * 0.10); }
    if (J.la) J.la.rotation.set(-1.22 - L * 0.42, 0, 0);
    if (J.ra) J.ra.rotation.set(-1.22 - Rr * 0.42, 0, 0);
    if (CBZ.human.clampArm) { try { CBZ.human.clampArm(ch); } catch (e) {} }
    if (ch.setHandPose) {
      try { ch.setHandPose("l", L > 0.35 ? "open" : "relaxed"); ch.setHandPose("r", Rr > 0.35 ? "open" : "relaxed"); } catch (e) {}
    }
    if (ch.neck) {
      const nod = talking ? 0.045 * Math.sin(t * 2.3) * Math.max(0, Math.sin(t * 0.9)) : 0;
      ch.neck.rotation.x = 0.02 + nod + 0.015 * Math.sin(t * 0.31);
      ch.neck.rotation.y = 0.05 * Math.sin(t * 0.23) + (gl - gr) * 0.06;
      ch.neck.rotation.z = 0.025 * Math.sin(t * 0.17 + 1);
    }
    if (ch.body) ch.body.rotation.x += 0.035 * (L + Rr);
  }
  function step(rec, dt, t, talking) {
    const ch = rec.ch;
    try { CBZ.animChar(ch, 0, dt); } catch (e) {}
    pose(ch, t, talking);
  }
  function settle(rec) {
    for (let i = 0; i < 45; i++) step(rec, 1 / 30, i / 30, false);
    rec.ch.group.updateMatrixWorld(true);
  }

  /* ---- framing: measured off the seated body, never guessed --------------- */
  const _b = new THREE.Box3(), _v = new THREE.Vector3(), _w = new THREE.Vector3();
  function measure(rec) {
    const ch = rec.ch;
    // the head's centre (the skull + hair box), the elbows, then turn the body
    // a little to the lens and measure again
    function read() {
      ch.group.updateMatrixWorld(true);
      _b.setFromObject(ch.head);
      const hc = _b.getCenter(new THREE.Vector3());
      const el = new THREE.Vector3(), er = new THREE.Vector3();
      (ch.low.la || ch.head).getWorldPosition(el);
      (ch.low.ra || ch.head).getWorldPosition(er);
      return { hc: hc, elY: Math.min(el.y, er.y), elZ: Math.max(el.z, er.z) };
    }
    let m = read();
    const deskY0 = m.elY - 0.045;
    const Fh0 = Math.max(0.9, (m.hc.y - deskY0) / 0.40);
    const d0 = (Fh0 / 2) / Math.tan(THREE.MathUtils.degToRad(VFOV / 2));
    ch.group.rotation.y = 0.7 * Math.atan2(0.2 * Fh0 * RW / RH, d0);
    settle(rec);
    m = read();
    const deskY = m.elY - 0.045;
    const F = { hc: m.hc, deskY: deskY, deskZ: m.elZ - 0.03, cams: {} };
    // desk: head at 30% from the top, desk top at 70% (just under the tag);
    // close: tighter, head at 34%. The anchor sits at 30% from the left so
    // the over-the-shoulder box has the right of the frame.
    [["desk", 1.0, 0.30], ["close", 0.70, 0.34]].forEach(function (row) {
      const Fh = Math.max(0.9, (m.hc.y - deskY) / 0.40) * row[1];
      const Fw = Fh * RW / RH;
      const d = (Fh / 2) / Math.tan(THREE.MathUtils.degToRad(VFOV / 2));
      const cx = m.hc.x + 0.2 * Fw, cy = m.hc.y - (0.5 - row[2]) * Fh;
      F.cams[row[0]] = { pos: new THREE.Vector3(cx, m.hc.y - 0.04, m.hc.z + d), at: new THREE.Vector3(cx, cy, m.hc.z), Fh: Fh, d: d };
    });
    return F;
  }
  // where the frame's top (sign 1) or bottom (-1) edge crosses the plane z,
  // straight ahead of the lens (the lens looks a little down: exact, not the
  // flat-lens guess)
  function edgeY(cam, z, sign) {
    const f = _v.copy(cam.at).sub(cam.pos).normalize();
    const r = _w.copy(f).cross(_up).normalize();
    const u = r.cross(f);                                  // the lens's own up
    const t = Math.tan(THREE.MathUtils.degToRad(VFOV / 2)) * sign;
    const dy = f.y + u.y * t, dz = f.z + u.z * t;
    return cam.pos.y + dy * ((z - cam.pos.z) / dz);
  }

  /* ---- THE CHAIR: a high-backed studio chair fitted to one anchor ---------
     Built in the body's own frame (its group, turned a little to the lens):
     the cushion at the seat the rig sits on, the back just behind the chest
     and the hair, the headrest behind the neck. One mesh; it moves with its
     anchor when useAnchor() fits a second body to the desk. */
  function buildChair(rec) {
    const ch = rec.ch, g = ch.group;
    g.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(g.matrixWorld).invert();
    const loc = function (o) { const v = new THREE.Vector3(); o.getWorldPosition(v); return v.applyMatrix4(inv); };
    const P = ch.parts || {};
    if (!P.ll || !P.rl || !P.la || !P.ra) return null;
    const hipL = loc(P.ll), hipR = loc(P.rl), shL = loc(P.la), shR = loc(P.ra);
    const head = rec.frame.hc.clone().applyMatrix4(inv);
    const hx = (hipL.x + hipR.x) / 2, hz = (hipL.z + hipR.z) / 2;
    const shY = Math.max(shL.y, shR.y);
    const topY = Math.min(head.y - 0.03, shY + 0.30);          // the headrest's top: behind the neck, under the ears
    // the back of the body, in its own frame: the chest, the pelvis, and any
    // hair that hangs below the top of the chair
    const tb = new THREE.Box3(), tmp = new THREE.Box3(), m = new THREE.Matrix4();
    const SL = ch.skinSlots || {};
    [].concat(SL.torso || [], SL.pelvis || [], SL.hair || []).forEach(function (part) {
      if (!part || !part.traverse) return;
      part.traverse(function (o) {
        if (!o.isMesh || !o.geometry || !o.visible) return;
        if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
        m.multiplyMatrices(inv, o.matrixWorld);
        tmp.copy(o.geometry.boundingBox).applyMatrix4(m);
        if (tmp.min.y < topY) tb.union(tmp);
      });
    });
    const backZ = Math.min(tb.isEmpty() ? hz - 0.16 : tb.min.z - 0.015, head.z - 0.13);
    const K = new Kit();
    const LEATHER = 0x1c1d23, SHELL = 0x2b2e35, ALU = 0xa3a8b0, BLACK = 0x111215;
    const BW = 0.52;
    // the seat: a cushion on a pan, on the tilt mechanism, on a gas column
    const sz0 = backZ - 0.03, sz1 = Math.max(hz + 0.22, backZ + 0.48), sd = sz1 - sz0, scz = (sz0 + sz1) / 2;
    K.pad("c", LEATHER, BW - 0.02, sd, 0.085, 0.03, hx, SEAT_Y - 0.0425, scz, -Math.PI / 2);
    K.box("c", SHELL, BW - 0.06, 0.03, sd - 0.06, hx, SEAT_Y - 0.10, scz);
    K.box("c", BLACK, 0.20, 0.06, 0.22, hx, SEAT_Y - 0.145, scz - 0.02);
    K.cyl("c", BLACK, 0.034, 0.034, 0.12, 12, hx, 0.20, scz - 0.02);                       // the column's shroud
    K.cyl("c", ALU, 0.022, 0.022, 0.14, 10, hx, 0.30, scz - 0.02);                          // the gas column
    // the five-star base on casters
    for (let i = 0; i < 5; i++) {
      const a = i * Math.PI * 2 / 5 + 0.3, ex = hx + Math.sin(a) * 0.30, ez = scz - 0.02 + Math.cos(a) * 0.30;
      K.rod("c", ALU, [hx, 0.115, scz - 0.02], [ex, 0.075, ez], 0.022, 6);
      K.box("c", BLACK, 0.03, 0.035, 0.03, ex, 0.058, ez);
      K.cyl("c", BLACK, 0.024, 0.024, 0.022, 10, ex, 0.025, ez, 0, a, Math.PI / 2);
    }
    K.cyl("c", ALU, 0.045, 0.05, 0.05, 12, hx, 0.115, scz - 0.02);
    // the arms: a padded rest on a post each side
    for (let s = -1; s <= 1; s += 2) {
      const ax = hx + s * (BW / 2 + 0.02);
      K.box("c", ALU, 0.025, 0.20, 0.045, ax, SEAT_Y + 0.07, backZ + 0.20);
      K.box("c", ALU, 0.06, 0.022, 0.035, hx + s * (BW / 2 - 0.02), SEAT_Y - 0.07, backZ + 0.20);
      K.box("c", ALU, 0.025, 0.14, 0.03, ax, SEAT_Y - 0.03, backZ + 0.20);
      K.pad("c", LEATHER, 0.07, 0.30, 0.035, 0.014, ax, SEAT_Y + 0.185, backZ + 0.19, -Math.PI / 2);
    }
    // the back, leaned a little: a shell, three padded channels with seams
    // between them, side bolsters, and the headrest over its own seam
    const b0 = SEAT_Y + 0.04, H = Math.max(0.30, shY - 0.05 - b0);       // up to the shoulder blades
    K.push(hx, b0, backZ, -0.06, 0, 0);
    K.box("c", SHELL, BW, H, 0.035, 0, H / 2, -0.085);
    const rows = 3, gap = 0.012, rh = (H - gap * (rows - 1)) / rows;
    for (let i = 0; i < rows; i++) K.pad("c", LEATHER, BW - 0.10, rh, 0.06, 0.022, 0, rh / 2 + i * (rh + gap), -0.035);
    for (let s = -1; s <= 1; s += 2) K.pad("c", LEATHER, 0.055, H, 0.08, 0.022, s * (BW / 2 - 0.028), H / 2, -0.03);
    const hrH = Math.min(0.24, topY - (b0 + H + 0.035));
    if (hrH > 0.07) {
      K.box("c", SHELL, 0.36, hrH + 0.03, 0.035, 0, H + 0.02 + (hrH + 0.03) / 2, -0.085);
      K.pad("c", LEATHER, 0.34, hrH, 0.07, 0.028, 0, H + 0.035 + hrH / 2, -0.035);
    }
    K.pop();
    if (!S.chairMat) S.chairMat = vc(0.5, 0.15);
    const mesh = K.mesh("c", S.chairMat, "newsone-chair-" + rec.key);
    if (!mesh) return null;
    mesh.position.copy(g.position); mesh.rotation.y = g.rotation.y; mesh.updateMatrix();
    mesh.visible = false;
    S.scene.add(mesh);
    return mesh;
  }

  /* ---- the set, fitted to the anchor's measured frame --------------------- */
  // a Fresnel spot on a hook clamp, hanging from a chord at (x, y, z), aimed at t
  function fresnel(K, x, y, z, t) {
    const STEEL = 0xb5b9bf, BODY = 0x17181b;
    K.push(x, y, z, 0, 0, 0);
    K.torus("metal", STEEL, 0.034, 0.0075, 6, 14, 0, 0, 0, 0, 0, Math.PI / 2);       // the hook round the chord
    K.cyl("metal", STEEL, 0.006, 0.006, 0.06, 6, 0, -0.045, 0);                         // its bolt
    K.box("metal", STEEL, 0.03, 0.03, 0.03, 0, -0.07, 0);                               // the spigot block
    // the safety cable: a loop round the chord and through the yoke
    K.tube("metal", STEEL, [[0.05, -0.105, 0.02], [0.055, -0.03, 0.04], [0.055, 0.04, 0], [0.055, -0.03, -0.04], [0.05, -0.105, -0.02]], 0.0032, true);
    const dx = t.x - x, dz = t.z - z, dy = t.y - (y - 0.27), hz = Math.hypot(dx, dz);
    K.push(0, -0.09, 0, 0, Math.atan2(dx, dz), 0);                                     // the yoke pans
    K.box("set", BODY, 0.30, 0.02, 0.04, 0, 0, 0);
    for (let s = -1; s <= 1; s += 2) {
      K.box("set", BODY, 0.02, 0.20, 0.04, s * 0.14, -0.10, 0);
      K.cyl("set", BODY, 0.024, 0.024, 0.022, 10, s * 0.157, -0.18, 0, 0, 0, Math.PI / 2);   // the tilt knobs
    }
    K.push(0, -0.18, 0, Math.atan2(-dy, hz), 0, 0);                                    // and the body tilts
    K.cyl("set", BODY, 0.10, 0.10, 0.22, 16, 0, 0, -0.02, Math.PI / 2);
    K.cyl("set", BODY, 0.08, 0.085, 0.05, 14, 0, 0, -0.155, Math.PI / 2);
    for (let i = 0; i < 3; i++) K.cyl("set", 0x24262b, 0.106, 0.106, 0.008, 16, 0, 0, -0.10 + i * 0.03, Math.PI / 2, 0, 0, true);
    K.box("set", BODY, 0.10, 0.025, 0.15, 0, 0.105, -0.03);                             // the vent hood
    K.torus("set", BODY, 0.108, 0.012, 6, 18, 0, 0, 0, 0.095);                          // the lens ring
    K.disc("glow", 0xfff3dc, 0, 0.088, 20, 0, 0, 0.088);                                // the stepped lens
    K.disc("glow", 0xe6d3ad, 0.048, 0.056, 20, 0, 0, 0.0885);
    K.disc("glow", 0xe6d3ad, 0.070, 0.076, 20, 0, 0, 0.0885);
    // the barn doors on their square frame, open about 32 degrees
    for (let s = -1; s <= 1; s += 2) {
      K.box("set", BODY, 0.25, 0.016, 0.012, 0, s * 0.122, 0.118);
      K.box("set", BODY, 0.016, 0.25, 0.012, s * 0.122, 0, 0.118);
    }
    const a = 0.56;
    K.box("set", BODY, 0.24, 0.004, 0.15, 0, 0.125 + Math.sin(a) * 0.075, 0.122 + Math.cos(a) * 0.075, -a);
    K.box("set", BODY, 0.24, 0.004, 0.15, 0, -0.125 - Math.sin(a) * 0.075, 0.122 + Math.cos(a) * 0.075, a);
    K.box("set", BODY, 0.004, 0.20, 0.12, 0.125 + Math.sin(a) * 0.06, 0, 0.122 + Math.cos(a) * 0.06, 0, a);
    K.box("set", BODY, 0.004, 0.20, 0.12, -0.125 - Math.sin(a) * 0.06, 0, 0.122 + Math.cos(a) * 0.06, 0, -a);
    K.pop(); K.pop(); K.pop();
  }
  // an LED panel in a yoke on a tripod stand, standing at (x, FLOOR, z), aimed at t
  function ledStand(K, x, z, t) {
    const BLK = 0x1a1b1f, ALU = 0xa9aeb5;
    K.push(x, FLOOR, z, 0, 0, 0);
    const hub = 0.60;
    for (let k = 0; k < 3; k++) {
      const a = k * 2.0944 + 0.4, fx = Math.sin(a) * 0.44, fz = Math.cos(a) * 0.44;
      K.rod("metal", BLK, [0, hub, 0], [fx, 0.02, fz], 0.011, 6);
      K.rod("metal", BLK, [0, 0.30, 0], [fx * 0.5, hub * 0.5 + 0.01, fz * 0.5], 0.006, 5);
      K.box("set", 0x0c0c0e, 0.045, 0.02, 0.045, fx, 0.01, fz);
    }
    K.cyl("metal", BLK, 0.022, 0.022, 0.10, 10, 0, hub, 0);
    K.cyl("metal", BLK, 0.018, 0.018, 0.86, 10, 0, 0.68, 0);
    K.cyl("metal", BLK, 0.026, 0.026, 0.05, 10, 0, 1.10, 0);
    K.cyl("metal", ALU, 0.014, 0.014, 0.34, 10, 0, 1.28, 0);
    K.cyl("metal", BLK, 0.008, 0.008, 0.06, 6, 0.04, 1.10, 0, 0, 0, Math.PI / 2);     // the column's lock knob
    const dx = t.x - x, dz = t.z - z, cy = 1.98, dy = t.y - (FLOOR + cy);
    K.push(0, 1.46, 0, 0, Math.atan2(dx, dz), 0);
    K.box("metal", BLK, 0.44, 0.025, 0.035, 0, 0, 0);
    for (let s = -1; s <= 1; s += 2) K.box("metal", BLK, 0.025, 0.52, 0.035, s * 0.21, 0.26, 0);
    K.push(0, cy - 1.46, 0, Math.atan2(-dy, Math.hypot(dx, dz)), 0, 0);
    K.box("set", 0x202227, 0.36, 1.02, 0.05, 0, 0, -0.012);                              // the housing
    K.quad("glow", 0xdbe7ff, 0.32, 0.97, 0, 0, 0.0145);                                 // the LED face
    for (let s = -1; s <= 1; s += 2) {
      K.box("metal", ALU, 0.36, 0.022, 0.012, 0, s * 0.499, 0.016);
      K.box("metal", ALU, 0.022, 1.0, 0.012, s * 0.169, 0, 0.016);
      K.cyl("metal", BLK, 0.03, 0.03, 0.03, 10, s * 0.196, 0, 0, 0, 0, Math.PI / 2);
    }
    for (let i = -2; i <= 2; i++) K.box("set", 0x16171a, 0.018, 0.9, 0.02, i * 0.06, 0, -0.046);   // cooling fins
    K.pop(); K.pop(); K.pop();
  }

  function buildSet(F) {
    const hc = F.hc, deskY = F.deskY, z0 = F.deskZ;
    const cam = F.cams.desk;
    const cx = cam.at.x;
    const K = new Kit();
    let rnd = 9;
    const rand = function () { rnd = (rnd * 16807) % 2147483647; return rnd / 2147483647; };

    // ---- THE STUDIO FLOOR and THE RISER (the set floor, y 0) ----
    K.box("gloss", 0x0b1019, 20, 0.02, 15, cx, FLOOR - 0.01, hc.z - 1.5);
    const dX = hc.x + 0.35, dW = 2.6, dD = 0.82;
    const rx0 = dX - 2.7, rx1 = dX + 2.7, rz0 = hc.z - 1.0, rz1 = z0 + dD + 0.8, chf = 0.65;
    const riser = [[rx0, rz0], [rx1, rz0], [rx1, rz1 - chf], [rx1 - chf, rz1], [rx0 + chf, rz1], [rx0, rz1 - chf]];
    K.slab("gloss", 0x1b2436, riser, -0.075, 0, 0.014);
    K.slab("glow", 0x6f9fe8, inset(riser, 0.018), -0.105, -0.075, 0);                  // the lit channel in its face
    K.slab("set", 0x111722, riser, FLOOR, -0.105, 0);

    // ---- THE DESK ----
    const zb = z0, zf = z0 + dD, wing = 0.14, half = dW / 2, cw = 0.62;
    const top = [[dX - half, zb], [dX + half, zb], [dX + half, zf - wing], [dX + cw, zf], [dX - cw, zf], [dX - half, zf - wing]];
    // the top, bullnosed: dark and glossy, so the pages, the mug and the
    // laptop read against it just above the lower third's white bar
    K.slab("gloss", 0x161b26, top, deskY - 0.055, deskY, 0.02);
    S.desk = { y: deskY, zBack: zb, zFront: zf, x0: dX - half, x1: dX + half };
    const FRONT = 0x172542, KICK = 0x0b101a, yTop = deskY - 0.055 - 0.002, yc = deskY - 0.19;
    const pan = inset(top, 0.055);
    // round the front, left to right: the left pedestal, three facets, the right pedestal
    const edges = [[pan[0], pan[5], "end"], [pan[5], pan[4]], [pan[4], pan[3], "mark"], [pan[3], pan[2]], [pan[2], pan[1], "end"]];
    edges.forEach(function (e) {
      const L = edgeFrame(K, e[0], e[1], 0);
      K.box("set", KICK, L, 0.09, 0.03, 0, 0.045, -0.075);                              // the kick, set in
      if (e[2] === "end") {
        K.box("set", FRONT, L, yTop - 0.09, 0.05, 0, (yTop + 0.09) / 2, -0.025);         // a solid pedestal end
        K.pop();
        return;
      }
      const t = 0.035;
      K.box("set", FRONT, L, yTop - (yc + 0.016), t, 0, (yTop + yc + 0.016) / 2, -t / 2);   // above the channel
      K.box("glow", 0xd63c2c, L, 0.022, 0.012, 0, yc, -0.022);                           // the lit channel, 16 mm in
      K.box("set", 0x070a10, L, 0.034, 0.01, 0, yc, -0.033);
      const lo = 0.09, hi = yc - 0.016;
      if (e[2] !== "mark") {
        K.box("set", FRONT, L, hi - lo, t, 0, (hi + lo) / 2, -t / 2);
      } else {
        // the NEWS ONE mark, backlit in a recess with a bright metal bezel
        const mw = Math.min(0.84, L - 0.24), mh = mw * 0.25, ym = (lo + hi) / 2 + 0.01;
        const hw = mw / 2 + 0.02, hh = mh / 2 + 0.02;
        K.box("set", FRONT, L / 2 - hw, hi - lo, t, -(L / 2 + hw) / 2, (hi + lo) / 2, -t / 2);
        K.box("set", FRONT, L / 2 - hw, hi - lo, t, (L / 2 + hw) / 2, (hi + lo) / 2, -t / 2);
        K.box("set", FRONT, 2 * hw, (ym - hh) - lo, t, 0, (ym - hh + lo) / 2, -t / 2);
        K.box("set", FRONT, 2 * hw, hi - (ym + hh), t, 0, (hi + ym + hh) / 2, -t / 2);
        K.box("set", 0x05070c, 2 * hw, 2 * hh, 0.01, 0, ym, -t - 0.005);                  // the back of the recess
        for (let s = -1; s <= 1; s += 2) {
          K.box("set", 0x0d1424, 2 * hw, 0.004, t, 0, ym + s * (hh - 0.002), -t / 2);     // its walls
          K.box("set", 0x0d1424, 0.004, 2 * hh, t, s * (hw - 0.002), ym, -t / 2);
          K.box("metal", 0xc9ced6, 2 * hw + 0.024, 0.012, 0.006, 0, ym + s * (hh + 0.006), 0.003);   // the bezel
          K.box("metal", 0xc9ced6, 0.012, 2 * hh, 0.006, s * (hw + 0.006), ym, 0.003);
        }
        K.quad("mark", 0xffffff, mw, mh, 0, ym, -0.02);
      }
      K.pop();
    });

    // ---- ON THE DESK ----
    const dy0 = deskY + 0.0006;
    // a sheaf of script pages under the hands, each sheet its own edge
    for (let i = 0; i < 7; i++) {
      K.box("set", i % 2 ? 0xf3f1eb : 0xe4e1d8, 0.21, 0.0011, 0.297, hc.x - 0.04 + (rand() - 0.5) * 0.008,
        dy0 + i * 0.0012, z0 + 0.30 + (rand() - 0.5) * 0.008, 0, 0.05 + (i - 3) * 0.014 + (rand() - 0.5) * 0.01, 0);
    }
    // a squared stack beside them with a binder clip
    const sx = hc.x + 0.37, sz = z0 + 0.33;
    for (let i = 0; i < 14; i++) K.box("set", i % 2 ? 0xf1efe8 : 0xdedad0, 0.21, 0.0012, 0.297, sx + (rand() - 0.5) * 0.003, dy0 + i * 0.0013, sz + (rand() - 0.5) * 0.003, 0, -0.12, 0);
    K.push(sx, dy0 + 0.019, sz, 0, -0.12, 0);
    K.box("metal", 0x141416, 0.032, 0.012, 0.022, 0, 0, -0.14);
    K.rod("metal", 0xb8bcc2, [-0.012, 0.006, -0.15], [-0.012, 0.02, -0.17], 0.0015, 4);
    K.rod("metal", 0xb8bcc2, [0.012, 0.006, -0.15], [0.012, 0.02, -0.17], 0.0015, 4);
    K.pop();
    // a pen
    K.push(hc.x + 0.19, deskY + 0.0058, z0 + 0.47, 0, 0.7, 0);
    K.cyl("metal", 0x1d2a48, 0.0055, 0.0055, 0.12, 10, 0, 0, 0, 0, 0, Math.PI / 2);
    K.cyl("metal", 0xc7cbd2, 0.0057, 0.0057, 0.012, 10, -0.045, 0, 0, 0, 0, Math.PI / 2);
    K.cyl("metal", 0xc7cbd2, 0.0055, 0.0008, 0.02, 10, 0.07, 0, 0, 0, 0, Math.PI / 2);
    K.box("metal", 0xc7cbd2, 0.04, 0.0015, 0.003, -0.03, 0.006, 0);
    K.pop();
    // a mug with a handle and coffee in it
    const mgx = hc.x + 0.58, mgz = z0 + 0.21;
    K.lathe("set", 0xefeee9, [[0, 0], [0.036, 0], [0.040, 0.004], [0.042, 0.012], [0.043, 0.094], [0.0415, 0.099], [0.0395, 0.098], [0.039, 0.093], [0.038, 0.074], [0, 0.074]], 24, mgx, deskY, mgz);
    K.cyl("set", 0x3b2216, 0.038, 0.038, 0.002, 18, mgx, deskY + 0.075, mgz);
    K.cyl("set", 0xc0392b, 0.0433, 0.0433, 0.022, 24, mgx, deskY + 0.064, mgz, 0, 0, 0, true);
    K.torus("set", 0xefeee9, 0.026, 0.0065, 8, 14, Math.PI, mgx + 0.042, deskY + 0.052, mgz, 0, -0.5, -Math.PI / 2);
    // an open laptop at the right, turned to the anchor
    const lx = hc.x + 1.12, lz = z0 + 0.42;
    K.push(lx, deskY, lz, 0, Math.atan2(hc.x - lx, hc.z - lz), 0);
    K.box("metal", 0xb9bec6, 0.32, 0.016, 0.22, 0, 0.008, 0);
    K.box("set", 0x1b1c20, 0.28, 0.002, 0.10, 0, 0.0165, -0.035);
    K.box("set", 0xa9aeb6, 0.10, 0.0015, 0.06, 0, 0.0165, 0.065);
    K.push(0, 0.016, -0.108, -0.27, 0, 0);
    K.box("metal", 0xb9bec6, 0.32, 0.215, 0.007, 0, 0.1075, 0);
    K.quad("glow", 0x9db6d8, 0.29, 0.18, 0, 0.11, 0.0037);
    K.pop(); K.pop();
    // a monitor on a stand, facing the anchor
    const mx = hc.x + 0.80, mz = z0 + 0.62;
    K.push(mx, deskY, mz, 0, Math.atan2(hc.x - mx, hc.z - mz), 0);
    K.box("metal", 0x2a2c31, 0.22, 0.012, 0.17, 0, 0.006, 0);
    K.box("metal", 0x2a2c31, 0.045, 0.30, 0.025, 0, 0.16, -0.05);
    K.box("set", 0x16171b, 0.52, 0.31, 0.022, 0, 0.33, -0.025);
    K.box("set", 0x1e2025, 0.26, 0.18, 0.035, 0, 0.33, -0.05);
    K.quad("glow", 0x31507e, 0.50, 0.285, 0, 0.33, -0.0135);
    K.pop();

    // ---- THE VIDEO WALL: a curved wall of LED cabinets, a frame, a plinth ----
    const bz = hc.z - 2.4, COLS = 14, ROWS = 6, CAB = 0.5, R = 13, wy0 = 0.30;
    const seam = 0.004, WW = COLS * CAB, WH = ROWS * CAB;
    for (let i = 0; i < COLS; i++) {
      const th = (i + 0.5 - COLS / 2) * (CAB / R);
      K.push(cx + R * Math.sin(th), 0, bz + R - R * Math.cos(th), 0, -th, 0);
      for (let r = 0; r < ROWS; r++) {
        const k = 0.74 * (1 + (rand() - 0.5) * 0.06), v = Math.round(k * 255);
        const u0 = (i * CAB + seam) / WW, u1 = ((i + 1) * CAB - seam) / WW;
        const v0 = (r * CAB + seam) / WH, v1 = ((r + 1) * CAB - seam) / WH;
        K.quad("wall", (v << 16) | (v << 8) | v, CAB - 2 * seam, CAB - 2 * seam, 0, wy0 + (r + 0.5) * CAB, 0, 0, 0, 0, [u0, v0, u1, v1]);
      }
      K.box("set", 0x050608, CAB + 0.002, WH, 0.08, 0, wy0 + WH / 2, -0.042);               // the cabinets' backs
      K.box("metal", 0x30343b, CAB + 0.002, 0.05, 0.14, 0, wy0 + WH + 0.025, -0.05);           // the top cap
      K.box("metal", 0x30343b, CAB + 0.002, 0.05, 0.14, 0, wy0 - 0.025, -0.05);                // the bottom trim
      K.box("set", 0x0c1018, CAB + 0.004, wy0 - 0.05 - FLOOR, 0.34, 0, (wy0 - 0.05 + FLOOR) / 2, -0.10);   // the plinth
      if (i === 0 || i === COLS - 1) K.box("metal", 0x30343b, 0.05, WH + 0.10, 0.14, (i === 0 ? -1 : 1) * (CAB / 2 + 0.025), wy0 + WH / 2, -0.05);
      K.pop();
    }
    // where the anchor's shoulders fall on the wall, seen from the lens: the
    // graphics put the channel's mark in the clear left of them
    const s = (bz - cam.pos.z) / (hc.z - cam.pos.z);           // anchor's depth -> the wall's, through the lens
    const headWallX = cam.pos.x + (hc.x - cam.pos.x) * s;
    {
      const markY = cam.pos.y + (hc.y - 0.10 - cam.pos.y) * s;
      const left = cam.pos.x + ((cam.at.x - (cam.Fh * RW / RH) / 2) - cam.pos.x) * s;
      const clear = Math.max(0.5, (headWallX - 0.30 * s) - left);  // frame edge to the shoulder
      const mw = Math.min(0.66, clear * 0.78), wx0 = cx - WW / 2;
      S.wallBox = { anchorU: (headWallX - wx0) / WW, markU: (left + clear / 2 - wx0) / WW, markW: mw / WW,
        rowV: Math.max(0.2, Math.min(0.85, (markY - wy0) / WH)) };
    }

    // ---- THE LIGHTING TRUSS: a box truss on wire ropes, Fresnels below it ----
    const tz = hc.z - 1.45, TL = 6.4, sec = 0.24;
    // the chords just above the top of the desk shot: only the lower halves
    // of the Fresnels (lens, barn doors) hang into the picture
    const yb = edgeY(cam, tz, 1) + 0.19;
    const TRUSS = 0xc3c7cd;
    K.push(cx, yb, tz, 0, 0, 0);
    const ch = [[0, -sec / 2], [0, sec / 2], [sec, -sec / 2], [sec, sec / 2]];
    ch.forEach(function (c) { K.rod("metal", TRUSS, [-TL / 2, c[0], c[1]], [TL / 2, c[0], c[1]], 0.024, 8); });
    const bays = Math.round(TL / 0.30), bl = TL / bays;
    const faces = [[ch[0], ch[1]], [ch[2], ch[3]], [ch[0], ch[2]], [ch[1], ch[3]]];
    for (let i = 0; i < bays; i++) {
      const xa = -TL / 2 + i * bl, xb = xa + bl;
      faces.forEach(function (f, k) {
        const a = (i + k) & 1 ? f[0] : f[1], b = (i + k) & 1 ? f[1] : f[0];
        K.rod("metal", TRUSS, [xa, a[0], a[1]], [xb, b[0], b[1]], 0.010, 5);
      });
    }
    for (let s = -1; s <= 1; s += 2) {
      // the end frames, their couplers, and the wire ropes up into the grid
      const xe = s * TL / 2;
      faces.forEach(function (f) { K.rod("metal", TRUSS, [xe, f[0][0], f[0][1]], [xe, f[1][0], f[1][1]], 0.012, 5); });
      ch.forEach(function (c) { K.box("metal", 0x8d9299, 0.05, 0.05, 0.05, xe - s * 0.025, c[0], c[1]); });
      const xr = s * (TL / 2 - 0.45);
      K.torus("metal", 0x8d9299, 0.03, 0.006, 5, 10, 0, xr, sec + 0.05, 0);
      K.rod("metal", 0x9ba0a6, [xr, sec + 0.08, 0], [xr, 9 - yb, 0], 0.004, 5);
    }
    K.pop();
    // six Fresnels 1.1 m apart, the anchor's head between two of them in the shot
    const aim = new THREE.Vector3(hc.x, hc.y - 0.22, hc.z + 0.05);
    const headTrussX = cam.pos.x + (hc.x - cam.pos.x) * ((tz - cam.pos.z) / (hc.z - cam.pos.z));
    for (let k = -3; k <= 2; k++) {
      const lx = Math.max(cx - TL / 2 + 0.2, Math.min(cx + TL / 2 - 0.2, headTrussX + 0.55 + k * 1.1));
      fresnel(K, lx, yb, tz + sec / 2, aim);
    }
    // two LED panels on stands at the sides, where the old glowing boxes were:
    // beside the riser, clear of the truss's ends
    ledStand(K, Math.min(cx - TL / 2 - 0.3, rx0 - 0.5), hc.z - 0.85, aim);
    ledStand(K, Math.max(cx + TL / 2 + 0.3, rx1 + 0.5), hc.z - 0.85, aim);

    // ---- the meshes: one per material ----
    // the wall shows a canvas or a screen target with one material: both are
    // raw sRGB bytes that the material decodes (THREE.screenTargetMap)
    const cv = document.createElement("canvas"); cv.width = WALL_W; cv.height = WALL_H;
    S.wallCtx = cv.getContext("2d");
    S.wallTex = new THREE.CanvasTexture(cv);
    S.wallRaw = !!(THREE.screenTarget && THREE.screenTargetMap && THREE.NoColorSpace != null);
    if (S.wallRaw) S.wallTex.colorSpace = THREE.NoColorSpace;
    else if (THREE.SRGBColorSpace != null) S.wallTex.colorSpace = THREE.SRGBColorSpace;
    const wallMat = new THREE.MeshBasicMaterial({ map: S.wallTex, vertexColors: true });
    wallMat.toneMapped = false;
    if (S.wallRaw) THREE.screenTargetMap(wallMat);
    S.wallMat = wallMat;
    paintWall();
    const parts = [
      K.mesh("set", vc(0.62, 0.05), "newsone-set"),
      K.mesh("gloss", vc(0.24, 0.08), "newsone-set-gloss"),
      K.mesh("metal", vc(0.38, 0.35), "newsone-set-metal"),
      K.mesh("glow", lit(null), "newsone-set-lit"),
      K.mesh("wall", wallMat, "newsone-wall"),
      K.mesh("mark", lit(markTexture()), "newsone-mark"),
    ];
    S.setMeshes = 0; S.setTris = 0;
    parts.forEach(function (m) {
      if (!m) return;
      S.scene.add(m);
      S.setMeshes++;
      S.setTris += m.geometry.attributes.position.count / 3;
    });

    // THE LIGHTS: key, fill, rim and a sky/ground ambient (directional only:
    // see the header)
    const hemi = new THREE.HemisphereLight(0xc9dbff, 0x20242c, 0.55);
    S.scene.add(hemi);
    const key = new THREE.DirectionalLight(0xfff0dc, 1.25);
    key.position.set(hc.x - 1.6, hc.y + 1.9, hc.z + 3.0);
    const fill = new THREE.DirectionalLight(0xd9e6ff, 0.45);
    fill.position.set(hc.x + 2.6, hc.y + 0.6, hc.z + 2.2);
    const rim = new THREE.DirectionalLight(0x9cc4ff, 0.85);
    rim.position.set(hc.x + 0.6, hc.y + 2.4, hc.z - 3.0);
    const tgt = new THREE.Object3D(); tgt.position.copy(hc); S.scene.add(tgt);
    [key, fill, rim].forEach(function (L) { L.castShadow = false; L.target = tgt; S.scene.add(L); });
  }

  /* THE STUDIO COMES IN PIECES. The first television in view built it, took the wall's
     picture of the city and drew the lot into a texture with ten programs nobody had
     asked for: 3.9 s in one frame (2026-12-22, looks/r49/prog, frame 286). television.js
     asks prepare() once a tick now and keeps its flat picture until that says yes: a
     piece of the building a call, then the programs, and the first picture when they
     are linked. render() by itself still builds what is left of it at once. */
  let job = null, linked = null;
  function build() {
    while (buildStep()) {}
    return S.built;
  }
  function buildStep() {
    if (S.built || S.failed) return false;
    if (!job) job = pieces();
    try { return !job.next().done; } catch (e) { S.failed = true; S.why = String(e && e.message || e); return false; }
  }
  function prepare(overlay) {
    if (S.ready || S.failed || !ok()) return true;                 // (render() has the last word)
    if (!S.built) { buildStep(); return false; }
    if (!linked) {
      if (overlay && S.ovMat.map !== overlay) { S.ovMat.map = overlay; S.ovMat.needsUpdate = true; }
      const ch = S.anchor && S.anchor.ch, H = CBZ.human;
      if (ch) { ch.group.visible = true; try { if (H.faceLod) H.faceLod(ch, true); if (H.faceMid) H.faceMid(ch, false); } catch (e) {} }     // (the lens is close: the near face)
      const ask = CBZ.shaderAskScene || function () { return function () { return true; }; };
      linked = [ask(S.scene, S.cam, S.rtA), ask(S.ov, S.ovCam, S.rtA)];
      return false;
    }
    for (const f of linked) if (!f()) return false;
    return (S.ready = true);
  }
  function* pieces() {
      S.scene = new THREE.Scene();
      S.scene.name = "newsone-studio";
      S.scene.background = new THREE.Color(0x05080f);
      S.cam = new THREE.PerspectiveCamera(VFOV, RW / RH, 0.1, 40);
      S.scene.add(S.cam);                         // facial.js reads its matrixWorld
      S.fieldCam = new THREE.PerspectiveCamera(FIELD_FOV, RW / RH, 0.3, FIELD_FAR);
      const opts = { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat };
      S.rtA = new THREE.WebGLRenderTarget(RW, RH, opts);
      S.rtB = new THREE.WebGLRenderTarget(RW, RH, opts);
      [S.rtA, S.rtB].forEach(function (rt) {
        rt.texture.generateMipmaps = false;
        if (THREE.SRGBColorSpace != null) rt.texture.colorSpace = THREE.SRGBColorSpace;   // like the canvas it replaces
      });
      // the overlay pass: the channel's canvas on a screen quad, the crawl on a strip under it
      S.ov = new THREE.Scene();
      S.ovCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      S.ovMat = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
      S.ovMat.toneMapped = false;
      const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), S.ovMat);
      q.frustumCulled = false; q.renderOrder = 2;
      S.ov.add(q);
      S.stripMat = new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false }); S.stripMat.toneMapped = false;
      S.strip = new THREE.Mesh(q.geometry.clone(), S.stripMat); S.strip.geometry.scale(0.5, 0.5, 1); S.strip.frustumCulled = false; S.strip.renderOrder = 1; S.strip.visible = false; S.ov.add(S.strip);
      // and what is behind it all, when that is a canvas
      S.un = new THREE.Scene(); S.unMat = new THREE.MeshBasicMaterial({ depthTest: false, depthWrite: false }); S.unMat.toneMapped = false;
      const uq = new THREE.Mesh(q.geometry, S.unMat); uq.frustumCulled = false; S.un.add(uq);
      yield;
      // the set is built round whichever anchor is on shift first
      const first = yield* anchorPieces(shiftNow());
      if (!first) throw new Error("no anchor");
      yield;
      S.anchors[first.key] = first;
      S.firstKey = first.key;
      buildSet(first.frame);
      yield;
      S.built = true;
      useAnchor(first.key);
  }
  function shiftNow() { const h = hour(); return h >= 5 && h < 17 ? "day" : "night"; }
  function useAnchor(key) {
    if (S.anchor && S.anchor.key === key) return;
    let rec = S.anchors[key];
    if (!rec) { try { rec = buildAnchor(key); } catch (e) { rec = null; } if (rec) S.anchors[key] = rec; }
    if (!rec) return;
    if (S.anchor) {
      S.anchor.ch.group.visible = false;
      if (S.anchor.chair) S.anchor.chair.visible = false;
    }
    // the set was fitted to the first anchor. The next one sits at the same
    // desk: the chair goes up or down and in or out until THIS body's elbows
    // are on its edge, and the lens follows the head by the same amount.
    const first = S.anchors[S.firstKey];
    if (first && rec !== first && !rec.fitted) {
      rec.fitted = true;
      const F0 = first.frame, F = rec.frame;
      const dy = F0.deskY - F.deskY, dz = F0.deskZ - F.deskZ;
      rec.ch.group.position.y += dy;
      rec.ch.group.position.z += dz;
      if (rec.chair) { rec.chair.position.y += dy; rec.chair.position.z += dz; rec.chair.updateMatrix(); }
      const hy = F.hc.y + dy - F0.hc.y, hz = F.hc.z + dz - F0.hc.z;
      ["desk", "close"].forEach(function (k) {
        const a = F0.cams[k];
        F.cams[k] = { pos: a.pos.clone().add(new THREE.Vector3(0, hy, hz)), at: a.at.clone().add(new THREE.Vector3(0, hy, hz)), Fh: a.Fh, d: a.d };
      });
    }
    if (rec.chair) rec.chair.visible = true;
    S.anchor = rec;
    S.shift = key;
    if (S.say) rec.ch._say = S.say;
    aim();
  }
  function aim() {
    if (!S.anchor) return;
    const c = S.anchor.frame.cams[S.framing] || S.anchor.frame.cams.desk;
    S.cam.position.copy(c.pos);
    S.cam.lookAt(c.at);
    S.cam.updateMatrixWorld(true);
  }
  // each anchor's elbows against the desk top (for audit(): both must rest on it)
  function fit() {
    const out = {};
    if (!S.desk) return out;
    const el = new THREE.Vector3(), er = new THREE.Vector3();
    Object.keys(S.anchors).forEach(function (k) {
      const ch = S.anchors[k].ch;
      if (!ch.low || !ch.low.la || !ch.low.ra) return;
      ch.low.la.getWorldPosition(el); ch.low.ra.getWorldPosition(er);
      const y = Math.min(el.y, er.y) - S.desk.y, zl = el.z, zr = er.z;
      const on = function (z) { return z >= S.desk.zBack - 0.06 && z <= S.desk.zFront; };
      out[k] = { aboveTop: +y.toFixed(3), onDesk: y > 0 && y < 0.09 && on(zl) && on(zr), fitted: k === S.firstKey || !!S.anchors[k].fitted };
    });
    return out;
  }

  /* ---- WHOEVER STANDS: the reporter before the place, the one before the map ----
     One rig each, made the first time it is wanted, a piece a call, in a scene
     that holds nothing else. The lens is fitted to the body: head and chest,
     the person to one side (fx: 0 the left edge, 1 the right). */
  const STANDS = {
    reporter: { build: "m", outfit: "exec_suit", hairStyle: "short", seed: "newsone|reporter", fx: 0.76, tall: 1.18, mic: true },
    weather: { build: "f", outfit: "official_suit", seed: "barometer|weather", fx: 0.83, tall: 1.34 },
  };
  const ST = { scene: null, cam: null, who: Object.create(null), job: null, sun: null, sky: null, rim: null, on: null, hue: [new THREE.Color(), new THREE.Color()] };
  function standScene() {
    if (ST.scene) return;
    ST.scene = new THREE.Scene(); ST.scene.name = "newsone-stand"; ST.cam = new THREE.PerspectiveCamera(VFOV, RW / RH, 0.1, 30); ST.scene.add(ST.cam);
    // as many lights of each kind as the studio has: the same programs draw both
    ST.sky = new THREE.HemisphereLight(0xdfe9ff, 0x4a4438, 0.7); ST.scene.add(ST.sky);
    const t = new THREE.Object3D(); t.position.set(0, 1.5, 0); ST.scene.add(t);
    const L = function (hex, k, x, y, z) { const q = new THREE.DirectionalLight(hex, k); q.position.set(x, y, z); q.target = t; q.castShadow = false; ST.scene.add(q); return q; };
    ST.sun = L(0xfff2dc, 1.2, -1.4, 3.2, 2.4); ST.fill = L(0xdce8ff, 0.4, 2.4, 1.8, 2.2); ST.rim = L(0xbfd4ff, 0.6, 0.8, 2.6, -2.6);
  }
  function* standPieces(key) {
    standScene(); const D = STANDS[key], fem = D.build === "f", look = CBZ.heritageRoll ? CBZ.heritageRoll(null, D.seed) : null;
    const body = { build: D.build, legs: 0x1d2433, torso: 0x1d2433, collar: 0x1d2433, arms: 0x1d2433, shoes: 0x16161a, skin: look ? look.skin : 0xc9a07a, hair: look ? look.hair : 0x2a1f18 };
    if (look) { if (look.eye != null) body.eye = look.eye; body.nose = look.nose; body.lips = look.lips; body.eyeShape = look.eyeShape; }
    if (fem) { body.longHair = true; body.hairStyle = D.hairStyle || "long"; } else body.hairStyle = look && look.bald ? "buzz" : D.hairStyle || "short";
    const ch = CBZ.human.build(body); if (!ch || !ch.group) throw new Error("nobody to stand there"); yield;
    try { CBZ.human.dress(ch, D.outfit); } catch (e) {} yield;
    ch._facePlayer = true; ch.faceCamera = ST.cam; ch.group.name = "newsone-" + key; ST.scene.add(ch.group);
    const R = { key: key, D: D, ch: ch, ready: false, mic: null };
    if (D.mic) R.mic = microphone();
    for (let i = 0; i < 24; i++) standStep(R, 1 / 30, i / 30, false); yield;
    ch.group.updateMatrixWorld(true); _b.setFromObject(ch.head); R.hc = _b.getCenter(new THREE.Vector3());
    const Fh = D.tall, Fw = Fh * RW / RH, d = Fh / 2 / Math.tan(THREE.MathUtils.degToRad(VFOV / 2)), cx = R.hc.x - (D.fx - 0.5) * Fw, cy = R.hc.y - 0.15 * Fh;
    R.pos = new THREE.Vector3(cx, R.hc.y + 0.02, R.hc.z + d); R.at = new THREE.Vector3(cx, cy, R.hc.z);
    ch.group.rotation.y = Math.atan2(R.pos.x - R.hc.x, d) * 0.8; yield;
    standOn(R);
    const H = CBZ.human; try { if (H.faceLod) H.faceLod(ch, true); if (H.faceMid) H.faceMid(ch, false); } catch (e) {}
    const linked = CBZ.shaderAskScene ? CBZ.shaderAskScene(ST.scene, ST.cam, S.rtA) : null;
    while (linked && !linked()) yield;
    R.ready = true; return R;
  }
  // a microphone with the channel's cube on it, in the right hand
  function microphone() {
    const K = new Kit();
    K.cyl("m", 0x15161a, 0.013, 0.016, 0.17, 10, 0, 0, 0); K.put("m", 0x26282d, new THREE.SphereGeometry(0.031, 12, 9), 0, 0.105, 0);
    K.box("m", 0xc21a22, 0.052, 0.05, 0.052, 0, 0.045, 0); for (const s of [-1, 1]) { K.box("m", 0xffffff, 0.034, 0.012, 0.001, 0, 0.05, s * 0.0265); K.box("m", 0xffffff, 0.001, 0.012, 0.034, s * 0.0265, 0.05, 0); }
    const m = K.mesh("m", vc(0.55, 0.1), "newsone-mic"); m.matrixAutoUpdate = true; ST.scene.add(m); return m;
  }
  function standOn(R) {
    ST.on = R; for (const k in ST.who) { const q = ST.who[k]; q.ch.group.visible = q === R; if (q.mic) q.mic.visible = q === R; }
    ST.cam.position.copy(R.pos); ST.cam.lookAt(R.at); ST.cam.updateMatrixWorld(true);
  }
  const _h1 = new THREE.Vector3(), _h2 = new THREE.Vector3();
  function standStep(R, dt, t, talk) {
    const ch = R.ch, P = ch.parts, J = ch.low; try { CBZ.animChar(ch, 0, dt); } catch (e) {} if (!P || !J) return;
    // now and then the free hand says it as well: up, open, down again
    const cyc = 4.2, k = Math.floor(t / cyc), u = (t - k * cyc) / 1.9, q = talk && u < 1 ? Math.pow(Math.sin(Math.PI * u), 2) : 0;
    if (R.mic) {
      if (P.ra) P.ra.rotation.set(-0.50, 0.34, -0.06); if (J.ra) J.ra.rotation.set(-1.72, 0, 0);
      if (P.la) P.la.rotation.set(-0.06 - q * 0.42, -0.1 * q, 0.07 + q * 0.12); if (J.la) J.la.rotation.set(-0.14 - q * 1.12, 0, 0);
      if (ch.setHandPose) { try { ch.setHandPose("r", "grip"); ch.setHandPose("l", q > 0.35 ? "open" : "relaxed"); } catch (e) {} }
    } else {
      // the map is at her right hand: it goes out to it and rests there while she speaks of it
      const m = talk && k % 3 !== 2 ? Math.min(1, Math.max(0, Math.sin(Math.PI * Math.min(1, (t - k * cyc) / 3.6)) * 1.6)) : 0;
      if (P.ra) P.ra.rotation.set(-0.28 - m * 0.42, 0.16 - m * 0.5, -0.10 - m * 0.86); if (J.ra) J.ra.rotation.set(-1.32 + m * 0.72, 0, 0);
      if (P.la) P.la.rotation.set(-0.26 - q * 0.14, -0.2, 0.10); if (J.la) J.la.rotation.set(-1.36 - q * 0.24, 0, 0);
      if (ch.setHandPose) { try { ch.setHandPose("r", m > 0.3 ? "open" : "relaxed"); ch.setHandPose("l", "relaxed"); } catch (e) {} }
    }
    if (CBZ.human.clampArm) { try { CBZ.human.clampArm(ch); } catch (e) {} }
    if (ch.neck) { const n = talk ? 0.05 * Math.sin(t * 2.2) * Math.max(0, Math.sin(t * 0.83)) : 0; ch.neck.rotation.set(0.01 + n + 0.012 * Math.sin(t * 0.29), 0.05 * Math.sin(t * 0.21), 0.02 * Math.sin(t * 0.17 + 1)); }
    if (R.mic && J.ra) {
      ch.group.updateMatrixWorld(true);
      const grip = ch.sockets && (ch.sockets.thirdPersonWeapon || ch.sockets.rightHand) || J.ra; grip.getWorldPosition(_h1); if (R.hc) _h2.copy(R.hc); else ch.head.getWorldPosition(_h2); _h2.y -= 0.09; _h2.z += 0.17;
      // out of the fist, up to the mouth
      _dir.copy(_h2).sub(_h1).normalize(); _dir.y += 0.5; _dir.normalize(); R.mic.position.copy(_h1).addScaledVector(_dir, 0.045); R.mic.quaternion.setFromUnitVectors(_up, _dir);
    }
  }
  function stand(key) {
    if (!S.built || S.failed || !STANDS[key]) return false;
    const R = ST.who[key]; if (R) return R.ready;
    if (!ST.job || ST.job.key !== key) { if (ST.job && ST.job.key !== key) return false; ST.job = { key: key, it: standPieces(key) }; }
    try { const q = ST.job.it.next(); if (q.done) { ST.who[key] = q.value; standOn(q.value); ST.job = null; } } catch (e) { S.why = String(e && e.message || e); delete STANDS[key]; ST.job = null; }
    return false;
  }
  // the light on them is the light of the place: the sun, or the lamp on the camera
  function standLight(outside) {
    const n = outside ? Math.max(0, Math.min(1, CBZ.nightAmount == null ? (night() ? 1 : 0) : CBZ.nightAmount)) : 0;
    ST.sky.intensity = outside ? 0.85 - 0.62 * n : 0.7; ST.sun.intensity = outside ? 1.25 - 0.2 * n : 1.15; ST.sun.color.setHex(n > 0.5 ? 0xf3f6ff : 0xfff0d8); ST.sun.position.set(n > 0.5 ? 0.15 : -1.4, n > 0.5 ? 1.9 : 3.2, n > 0.5 ? 3 : 2.4); ST.fill.intensity = outside ? 0.35 * (1 - n) : 0.45; ST.rim.intensity = outside ? 0.35 + 0.5 * n : 0.8;
  }

  /* ---- the field camera: a kerb near the player, looking down the street -- */
  function groundY(x, z, fromY) {
    try { if (CBZ.groundAt) { const y = +CBZ.groundAt(x, z, fromY); if (isFinite(y)) return y; } } catch (e) {}
    try { if (CBZ.cityGroundHeightAt) return +CBZ.cityGroundHeightAt(x, z) || 0; } catch (e) {}
    return 0;
  }
  // `at`: where it happened, when that is near enough to be standing (the world
  // round the player is all there is); then the lens looks at it
  function field(at) {
    const P = CBZ.player;
    S.stillAt = -1;
    if (!P || !P.pos) return null;
    const near = at && Math.hypot(at.x - P.pos.x, at.z - P.pos.z) < 170, px = near ? at.x : P.pos.x, pz = near ? at.z : P.pos.z, py = P.pos.y || 0;
    const roads = CBZ.city && CBZ.city.roads;
    const RG = CBZ.roadGraph;
    const G = roads && RG && RG.of ? RG.of(roads) : null;
    let spot = null;
    for (let i = 0; i < 8 && !spot && G && RG.snap; i++) {
      const a = Math.random() * Math.PI * 2, r = near ? 22 + Math.random() * 26 : 35 + Math.random() * 60;
      const s = RG.snap(G, px + Math.cos(a) * r, pz + Math.sin(a) * r);
      if (!s || !G.segs[s.si]) continue;
      const sg = G.segs[s.si];
      if (sg.r && (sg.r.district === "highway" || sg.r.elevated || sg.r.bridge)) continue;
      // stand on the kerb, look along the street toward the player's side
      const nx = -sg.uz, nz = sg.ux, side = Math.random() < 0.5 ? 1 : -1;
      const x = s.x + nx * sg.hw * 0.85 * side, z = s.z + nz * sg.hw * 0.85 * side;
      let dx = sg.ux, dz = sg.uz;
      if ((px - x) * dx + (pz - z) * dz < 0) { dx = -dx; dz = -dz; }
      if (near) { const l = Math.hypot(px - x, pz - z) || 1; dx = (px - x) / l; dz = (pz - z) / l; }
      spot = { x: x, z: z, dx: dx, dz: dz };
    }
    if (!spot) {
      const a = Math.random() * Math.PI * 2;
      spot = { x: px + Math.cos(a) * 26, z: pz + Math.sin(a) * 26, dx: -Math.cos(a), dz: -Math.sin(a) };
    }
    const gy = groundY(spot.x, spot.z, py + 3);
    spot.y = gy + 1.9;
    // a slow pan across the street while the shot is up
    spot.yaw = Math.atan2(spot.dx, spot.dz) + (Math.random() - 0.5) * 0.5;
    if (near) spot.yaw = Math.atan2(spot.dx, spot.dz) - 0.2;                       // (what happened to the left of whoever stands on the right)
    spot.pan = (Math.random() < 0.5 ? 1 : -1) * (near ? 0.008 : 0.02);
    spot.t = 0;
    S.fieldSpot = spot;
    return spot;
  }
  function aimField(dt) {
    const s = S.fieldSpot;
    if (!s) return false;
    s.t += dt;
    const yaw = s.yaw + s.pan * s.t, c = S.fieldCam;
    c.position.set(s.x, s.y, s.z);
    c.lookAt(s.x + Math.sin(yaw) * 10, s.y - 0.9, s.z + Math.cos(yaw) * 10);
    c.updateMatrixWorld(true);
    return true;
  }

  /* ---- speaking: the words on screen, read aloud by the anchor's mouth ---- */
  // the line is kept here and handed to whichever anchor is at the desk (the
  // first story arrives before the studio is built; a shift change mid-line)
  function say(text) {
    if (!text) return;
    S.say = { t0: CBZ.now || 0, text: String(text), rate: 13 };
    if (S.anchor) S.anchor.ch._say = S.say;
  }
  function talking() {
    const s = S.anchor && S.anchor.ch._say;
    if (!s) return false;
    return (CBZ.now || 0) - s.t0 < s.text.length / (s.rate || 13) * 1000 + 300;
  }

  /* ---- ONE PICTURE ------------------------------------------------------ */
  let _clock = 0;
  function now() { return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now(); }
  // a phone below the second tier draws the street once a report and keeps it
  function weak() { return CBZ.getQualityLevel ? CBZ.getQualityLevel() < 2 : false; }
  function quad(tex) { if (S.unMat.map !== tex) { S.unMat.map = tex; S.unMat.needsUpdate = true; } return S.un; }
  function render(shot, overlay, dt, o) {
    if (!ok() || !build()) return null;
    o = o || {};
    const R = CBZ.renderer;
    dt = Math.min(0.4, Math.max(0, dt || 0));
    _clock += dt;
    const t0 = now(), shots0 = S.cityShots;
    // the anchor on shift, the wall's picture by the hour (and, while the
    // graphics are up, another try at the city every few seconds)
    if (shot === "anchor") {
      const sh = shiftNow();
      if (sh !== S.shift) useAnchor(sh);
      if (S.wallNight !== night() || (S.wallShows !== "city" && _clock - S.cityTry > 6)) wallPicture();
      const ch = S.anchor.ch;
      ch.group.visible = true;
      step(S.anchor, dt, _clock, talking());
    } else if (S.anchor) S.anchor.ch.group.visible = false;
    if (shot === "field" && !(CBZ.scene && aimField(dt))) shot = "under";
    const W0 = o.stand && ST.who[o.stand] && ST.who[o.stand].ready ? ST.who[o.stand] : null;
    if (W0) { if (ST.on !== W0 || !W0.ch.group.visible) standOn(W0); W0.ch._say = S.say; standLight(o.stand === "reporter"); standStep(W0, dt, _clock, talking()); }
    else if (ST.on) ST.on.ch.group.visible = false;

    const back = S.front === S.rtA ? S.rtB : S.rtA;
    const prevTarget = R.getRenderTarget();
    const prevAutoClear = R.autoClear;
    const sm = R.shadowMap;
    const prevAuto = sm ? sm.autoUpdate : false, prevNeeds = sm ? sm.needsUpdate : false;
    const prevExp = R.toneMappingExposure;
    let drawn = false;
    try {
      if (sm) { sm.autoUpdate = false; sm.needsUpdate = false; }   // never steal or spend the world's shadow refresh
      if (shot === "field" && weak() && S.stillAt < 0) {
        if (!S.still) { S.still = new THREE.WebGLRenderTarget(RW, RH, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, format: THREE.RGBAFormat }); S.still.texture.generateMipmaps = false; if (THREE.SRGBColorSpace != null) S.still.texture.colorSpace = THREE.SRGBColorSpace; }
        R.setRenderTarget(S.still); R.autoClear = true; R.render(CBZ.scene, S.fieldCam); S.fieldRenders++; S.stillAt = _clock;
      }
      R.setRenderTarget(back);
      R.autoClear = true;
      if (shot === "anchor") {
        // the studio has its own lights: a fixed exposure, not the street's
        if (CBZ.toneMappingOn) R.toneMappingExposure = CBZ.renderExposureBase || 1;
        // the studio's own cost, counted by the renderer
        const info = R.info && R.info.render, fresh = !!(R.info && R.info.autoReset);
        const c0 = info && !fresh ? info.calls : 0, n0 = info && !fresh ? info.triangles : 0;
        R.render(S.scene, S.cam);
        if (info) { S.calls = info.calls - c0; S.tris = info.triangles - n0; }
        R.toneMappingExposure = prevExp;
      } else if (shot === "field" && weak()) {
        R.render(quad(S.still.texture), S.ovCam);
      } else if (shot === "field") {
        // Avoid expanding all culled city cars for a small background TV screen
        // and skip live world RT re-renders while the player is driving fast.
        const _sg = CBZ.sight ? CBZ.sight() : null;
        if (!(_sg && _sg.speed > 6)) {
          R.render(CBZ.scene, S.fieldCam);
          S.fieldRenders++;
        } else {
          R.clear(true, true, false);
        }
      } else if (o.under) {
        R.render(quad(o.under), S.ovCam);
      } else {
        R.clear(true, true, false);
      }
      R.autoClear = false;
      if (W0) {
        R.clear(false, true, false);
        if (CBZ.toneMappingOn) R.toneMappingExposure = CBZ.renderExposureBase || 1;
        const bg = ST.scene.background; ST.scene.background = null; R.render(ST.scene, ST.cam); ST.scene.background = bg;
        R.toneMappingExposure = prevExp;
      }
      if (overlay) {
        if (S.ovMat.map !== overlay) { S.ovMat.map = overlay; S.ovMat.needsUpdate = true; }
        // the crawl: a long strip behind its own window in the overlay, slid along
        const st = o.strip; S.strip.visible = !!st;
        if (st) {
          if (S.stripMat.map !== st.tex) { S.stripMat.map = st.tex; S.stripMat.needsUpdate = true; }
          S.strip.position.set((st.x + st.w / 2) / RW * 2 - 1, 1 - (st.y + st.h / 2) / RH * 2, 0); S.strip.scale.set(st.w / RW * 2, st.h / RH * 2, 1);
          st.tex.repeat.set(st.w / st.long, 1); st.tex.offset.set(st.at / st.long, 0);
        }
        R.render(S.ov, S.ovCam);
      }
      drawn = true;
    } catch (e) {
      S.why = String(e && e.message || e);
    } finally {
      R.toneMappingExposure = prevExp;
      R.autoClear = prevAutoClear;
      R.setRenderTarget(prevTarget || null);
      if (sm) { sm.autoUpdate = prevAuto; sm.needsUpdate = prevNeeds; }
    }
    // the picture's own cost: a city shot taken in this call is counted apart (msCity)
    const ms = Math.max(0, now() - t0 - (S.cityShots !== shots0 ? S.msCity : 0));
    if (shot === "field") S.msField = S.msField ? S.msField * 0.8 + ms * 0.2 : ms;
    else { S.ms = S.ms ? S.ms * 0.8 + ms * 0.2 : ms; S.msLast = ms; }
    S.renders++;
    S.last = CBZ.now || 0;
    if (!drawn) return null;
    S.front = back;
    return back.texture;
  }
  // nothing on screen: stop the face work (facial.js skips a hidden rig)
  function idle() { if (S.anchor) S.anchor.ch.group.visible = false; if (ST.on) ST.on.ch.group.visible = false; }

  CBZ.newsStudio = {
    ok: ok,
    render: render,
    idle: idle,
    prepare: prepare,
    say: say,
    talking: talking,
    framing: function (k) { if (k && k !== S.framing && (k === "desk" || k === "close")) { S.framing = k; aim(); } return S.framing; },
    field: field,
    stand: stand,
    fieldSpot: function () { return S.fieldSpot; },
    texture: function () { return S.front ? S.front.texture : null; },
    audit: function () {
      return {
        built: S.built, failed: S.failed, why: S.why, shift: S.shift, framing: S.framing,
        anchors: Object.keys(S.anchors), renders: S.renders, fieldRenders: S.fieldRenders,
        msStudio: +S.ms.toFixed(2), msLast: +S.msLast.toFixed(2), msField: +S.msField.toFixed(2), target: RW + "x" + RH + " x2",
        studioMeshes: S.scene ? (function () { let n = 0; S.scene.traverse(function (o) { if (o.isMesh && o.visible) n++; }); return n; })() : 0,
        // the last studio picture, as the renderer counted it, and the set alone
        drawCalls: S.calls, triangles: S.tris, setMeshes: S.setMeshes, setTriangles: Math.round(S.setTris),
        wall: S.wallShows ? S.wallShows + (S.wallNight ? " night" : " day") : null,
        stands: Object.keys(ST.who), cityShots: S.cityShots, msCity: +S.msCity.toFixed(2), msCityMax: +S.msCityMax.toFixed(2),
        fit: fit(),
      };
    },
    // harness hook only: take the wall's city picture again now (downtown must
    // be standing) and say what it cost; a second call is the warm cost
    _cityShot: function () {
      if (!S.built || !downtownStanding()) return null;
      const R = CBZ.renderer, info = R.info && typeof R.info.reset === "function" ? R.info.render : null, ar = R.info ? R.info.autoReset : true;
      if (info) { R.info.autoReset = false; R.info.reset(); }
      const k = night() ? 1 : 0, okk = shoot(k);
      const out = { ok: okk, ms: +S.msCity.toFixed(2), calls: info ? info.calls : null, triangles: info ? info.triangles : null };
      if (info) R.info.autoReset = ar;
      if (okk) { showCity(k); S.wallNight = night(); S.wallShows = "city"; }
      return out;
    },
  };
})();
