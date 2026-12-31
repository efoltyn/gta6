/* ============================================================
   city/carlamps.js — CARS LIGHT THE ROAD AT NIGHT.

   WHY: at midnight the ambient fleet drove with the same two emissive
   bars it wears at noon and threw no light on anything. A night street
   with unlit cars is a diorama; a real one is defined by headlight pools
   sliding along the asphalt and red tail glow in the queue at the light.

   HOW (no dynamic lights — r128 recompiles every shader when the light
   count changes, and a SpotLight per car is exactly the boot stall
   core/renderer.js already fought): two merged meshes of additive
   ground decals, each car's pool a small grid draped over the drawn
   street (see ON THE REAL GROUND below).
     • HEAD pool: one elongated warm cone per near car, from the front
       bumper 24 m down the road, widening and fading.
     • TAIL pool: a short red glow behind the rear bumper, brighter while
       the brake lamps are on (vehicles.js's setBrake flag).
   A SMASHED LAMP THROWS NOTHING (car._parts.lamps, city/crashphys.js): one
   left and the beam is that side's half, narrower and off the centre line
   (`_lampSide`: +1 only its left burns, -1 only its right, 0 both); none and
   `_lampsOn` is false, the road is dark and so is the car for whoever watches
   it. A broken tail lamp takes its half of the red.
   Both fade in with CBZ.nightAmount (lamps come on at dusk, not at a
   clock tick) and are hidden outright by day, so the daytime cost is one
   early return. On top of the decals the SHARED lamp materials
   (world/carfx.js 'lightFront'/'lightTail') get their emissive pushed up
   at night in one write each, so the bulbs themselves read lit.

   A DECAL LIGHTS THE ROAD AND NOTHING THAT STANDS ON IT. Two real lamps do
   that, inside core/lightpin.js's budget: the car YOU drive has the player's
   own pair on its nose (systems/playerflashlight.js KIND.car), and the passing car that matters most to where you are
   has the street's one spare (city/nighttorches.js). `_lampsOn` on a car is
   the word that its lamps burn: both read it, and so does every eye
   (systems/nightsight.js: stand in a car's headlights and you are lit).

   Slots are refreshed every frame for cars inside LAMP_GATE of the
   camera (a 40 + 9 vertex write per slot, zero allocation; the ground
   under a pool is re-sampled only when its car moved/turned); the cap keeps
   the pool bounded no matter how big the fleet gets. Gang City and the isles;
   headless builds no meshes and the update no-ops.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;

  const CAP = 48;                 // per pool
  /* THE LIGHT ON THE ROAD COMES UP WITH THE DISTANCE. It was all there at 75 m and not at all a metre before:
     from the chase camera a bright patch 75 pixels wide and 25 high, out of nothing, before every car that
     came. From LAMP_FAR it grows to its full strength at LAMP_NEAR (an army's column: from 220 m). */
  const LAMP_NEAR = 58, LAMP_FAR = 104, ARMY_NEAR = 170, ARMY_FAR = 220;
  const HEAD_LEN = 24, HEAD_W = 8.5, TAIL_LEN = 2.6, TAIL_W = 2.4;
  const HEAD_GAIN = 0.34;         // additive, before the tone map: a road lit, not a white sheet at the bumper
  const NIGHT_ON = 0.18;          // nightAmount at which lamps begin to show

  /* ON THE REAL GROUND. The pools used to be flat quads at car y + 0.08, and
     the streetkit footway/kerb top is 0.18 (road 0.05): a 6 m wide cone from
     a car in the kerb lane puts its outer ~1.2 m on the footway, and a turning
     car throws its whole beam across it, and there the light went UNDER the
     pavement. Each pool is now a small grid draped over the DRAWN ground
     (world.js's groundDecalY, the same oracle gore.js and street_hardware.js
     seat their decals on): every grid vertex takes the highest ground in its
     3x3 neighbourhood, so a cell straddling the kerb rides at footway height
     (it hovers <= 0.13 m over the gutter, invisible for a soft additive glow)
     and nothing is ever buried. Slopes are followed, not staircased. */
  const HNW = 5, HNL = 8;         // head grid: 2.1 m across x 3.4 m along at 8.5 x 24 m
  const TNW = 3, TNL = 3;         // tail grid
  const HV = HNW * HNL, TV = TNW * TNL;
  const EPS = 0.025;              // seat over the drawn surface (street_hardware seatY: 0.02) + polygonOffset below
  const DECK = 0.35;              // ground under the car this far from its wheels = it is on a deck/ferry: flat pool at the car
  const RESAMPLE_D2 = 0.3 * 0.3, RESAMPLE_DH = 0.03, RESAMPLE_BUDGET = 16;

  let head = null, tail = null, built = false;
  let lampFront = null, lampTail = null, baseFront = 1.15, baseTail = 1.1;
  let lastNight = -1;
  const gH = new Float32Array(HV), gT = new Float32Array(TV);   // raw samples, reused

  function coneTexture() {
    const W = 64, H = 128, cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext("2d"), img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) {
      const t = y / (H - 1);                       // 0 = near end (bumper), 1 = far end
      const halfW = 0.20 + 0.72 * t;               // the cone opens up as it travels
      const fall = Math.pow(1 - t, 2.1) * (0.30 + 0.70 * Math.min(1, t * 9));   // dark right at the bumper lip, peak two metres ahead, a long tail
      for (let x = 0; x < W; x++) {
        const u = (x / (W - 1)) * 2 - 1;
        const lat = Math.exp(-Math.pow(u / halfW, 2) * 2.2);
        const a = Math.max(0, Math.min(1, fall * lat));
        const i = (y * W + x) * 4;
        img.data[i] = 255; img.data[i + 1] = 244; img.data[i + 2] = 214; img.data[i + 3] = Math.round(a * 255);
      }
    }
    g.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    // canvas row 0 is the bumper end. With the default flipY that row lands
    // at v = 1, and the old quad put v = 1 at the FAR end, so the beam was
    // drawn backwards (narrow hot spot 10 m out, fanning back to nothing at
    // the bumper). No flip: v = t, the grid below writes v = t.
    tex.flipY = false;
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
    return tex;
  }
  // the tail lamps' red on the ground: brightest right under the bumper, gone
  // in two metres (row 0 = the bumper, as above). It was a round blob centred
  // a metre and a half behind the car, and on a dark road that is a red ball
  // following it.
  function glowTexture() {
    const W = 32, H = 64, cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext("2d"), img = g.createImageData(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = y / (H - 1), u = (x / (W - 1)) * 2 - 1, i = (y * W + x) * 4;
      const a = Math.pow(1 - t, 2.4) * Math.exp(-u * u * 3.2) * (1 - Math.pow(Math.abs(u), 6));
      img.data[i] = 255; img.data[i + 1] = 34; img.data[i + 2] = 26; img.data[i + 3] = Math.round(255 * Math.max(0, a));
    }
    g.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(cv);
    tex.flipY = false;
    tex.minFilter = THREE.LinearFilter; tex.magFilter = THREE.LinearFilter;
    return tex;
  }
  // one merged mesh of CAP draped grids (nw across, nl along); positions are
  // rewritten in world space each frame (48 x 40 verts, one small upload),
  // unused slots fall off the end of the draw range.
  function pool(tex, color, nw, nl) {
    const vps = nw * nl, ips = (nw - 1) * (nl - 1) * 6;
    const pos = new Float32Array(CAP * vps * 3), uv = new Float32Array(CAP * vps * 2);
    const idx = new Uint16Array(CAP * ips);
    for (let s = 0, k = 0; s < CAP; s++) {
      const b = s * vps;
      for (let j = 0; j < nl; j++) for (let i = 0; i < nw; i++) {
        const v = b + j * nw + i;
        uv[v * 2] = i / (nw - 1); uv[v * 2 + 1] = j / (nl - 1);
      }
      for (let j = 0; j < nl - 1; j++) for (let i = 0; i < nw - 1; i++) {
        const a = b + j * nw + i, c = a + nw;
        idx[k++] = a; idx[k++] = c; idx[k++] = a + 1;
        idx[k++] = a + 1; idx[k++] = c; idx[k++] = c + 1;
      }
    }
    const geo = new THREE.BufferGeometry();
    const pa = new THREE.BufferAttribute(pos, 3);
    pa.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("position", pa);
    geo.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
    const ca = new THREE.BufferAttribute(new Uint8Array(CAP * vps * 3).fill(255), 3, true); ca.setUsage(THREE.DynamicDrawUsage);      // how far each one has come up
    geo.setAttribute("color", ca);
    geo.setIndex(new THREE.BufferAttribute(idx, 1));
    geo.setDrawRange(0, 0);
    const mat = new THREE.MeshBasicMaterial({
      map: tex, color: color, transparent: true, opacity: 0, vertexColors: true,
      blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
    });
    mat._shared = true;
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = false; m.receiveShadow = false; m.frustumCulled = false;
    m.matrixAutoUpdate = false;                     // positions are world space
    m.renderOrder = 2;                              // after the road paint decals
    m.userData.roadPaint = true;                    // batch-exempt (core/batch.js drops polygonOffset)
    m.userData.nw = nw; m.userData.nl = nl; m.userData.ips = ips; m.userData.up = new Uint8Array(CAP).fill(255);
    m.visible = false;
    CBZ.scene.add(m);
    return m;
  }
  function build() {
    if (built) return; built = true;
    if (!THREE.BufferGeometry || !THREE.BufferAttribute || !CBZ.scene || typeof document === "undefined") return;
    head = pool(coneTexture(), 0xfff1c8, HNW, HNL);
    head.name = "city-car-headlamp-pools";
    tail = pool(glowTexture(), 0xff3a3a, TNW, TNL);
    tail.name = "city-car-tail-glow";
    try {
      lampFront = CBZ.vehicleMat ? CBZ.vehicleMat("lightFront") : null;
      lampTail = CBZ.vehicleMat ? CBZ.vehicleMat("lightTail") : null;
      if (lampFront && lampFront.emissiveIntensity != null) baseFront = lampFront.emissiveIntensity;
      if (lampTail && lampTail.emissiveIntensity != null) baseTail = lampTail.emissiveIntensity;
    } catch (e) { lampFront = lampTail = null; }
  }

  // a car with its lamps on: something is driving it (ambient AI, an NPC, the
  // player) and it is drawn. Parked fixtures and wrecks sit dark.
  function lit(c) {
    // drawn = its own meshes or the instanced pools (city/carinstances.js)
    if (!c || !c.pos || !c.group || (!c.group.visible && !c._proxy && !((c._farBody || c._deferred) && CBZ.farForms && CBZ.farForms.has(c))) || c.dead) return false;
    if (c.lightsOff) return false;                 // switched off by whoever drives it (CBZ.carLights below)
    if (c.player) return true;
    if (c._propParked || c.abandoned || c._husk) return false;
    return !!(c.ai || c.npcDriver);
  }

  // world position of grid vertex (i, j) of a W x L footprint whose near-end
  // centre is (ox, oz), facing heading h (local x = right, local z = forward)
  let wx = 0, wz = 0;
  function at(ox, oz, h, W, L, nw, nl, i, j) {
    const lx = (i / (nw - 1) - 0.5) * W, lz = (j / (nl - 1)) * L;
    const c = Math.cos(h), s = Math.sin(h);
    wx = ox + lx * c + lz * s; wz = oz - lx * s + lz * c;
    return lz;
  }
  // sample the drawn ground under a footprint into out[] (nw x nl), then
  // dilate: each vertex = max of its 3x3 neighbourhood + EPS, floored so a
  // drop-off (seawall, a lower terrain shelf) never pulls the pool down a
  // cliff. dst is the car's cached height block at offset o.
  function drapeHeights(f, gy, ox, oz, h, W, L, nw, nl, raw, dst, o) {
    for (let j = 0; j < nl; j++) for (let i = 0; i < nw; i++) {
      const lz = at(ox, oz, h, W, L, nw, nl, i, j);
      let y = +f(wx, wz);
      const lo = gy - 0.25 - 0.2 * lz;               // 20 % grade under the car's own ground
      if (!(y >= lo)) y = lo;                        // also catches NaN
      raw[j * nw + i] = y;
    }
    for (let j = 0; j < nl; j++) for (let i = 0; i < nw; i++) {
      let m = -Infinity;
      for (let dj = -1; dj <= 1; dj++) {
        const jj = j + dj; if (jj < 0 || jj >= nl) continue;
        for (let di = -1; di <= 1; di++) {
          const ii = i + di; if (ii < 0 || ii >= nw) continue;
          const v = raw[jj * nw + ii]; if (v > m) m = v;
        }
      }
      dst[o + j * nw + i] = m + EPS;
    }
  }
  function writeSlot(m, slot, ox, oz, h, W, L, ys, o, flatY, up) {
    const nw = m.userData.nw, nl = m.userData.nl, U = m.userData.up;
    if (U[slot] !== up) { U[slot] = up; const v = nw * nl * 3, C = m.geometry.attributes.color; C.array.fill(up, slot * v, (slot + 1) * v); C.needsUpdate = true; }
    const arr = m.geometry.attributes.position.array;
    let p = slot * nw * nl * 3;
    for (let j = 0; j < nl; j++) for (let i = 0; i < nw; i++) {
      at(ox, oz, h, W, L, nw, nl, i, j);
      arr[p++] = wx; arr[p++] = ys ? ys[o + j * nw + i] : flatY; arr[p++] = wz;
    }
  }

  CBZ.onUpdate(37.7, function () {
    const g = CBZ.game;
    // the isles' cars are the same city/vehicles.js records (world/island_vehicles.js)
    const isles = !!(g && g.mode === "archipelago");
    if (!g || (g.mode !== "city" && !isles)) { if (head && head.visible) { head.visible = tail.visible = false; } return; }
    if (!built) build();
    if (!head) return;
    const night = Math.max(0, Math.min(1, CBZ.nightAmount || 0));
    const k = night <= NIGHT_ON ? 0 : Math.min(1, (night - NIGHT_ON) / 0.35);
    if (k !== lastNight) {
      lastNight = k;
      head.material.opacity = HEAD_GAIN * k;
      tail.material.opacity = 0.30 * k;
      if (lampFront) lampFront.emissiveIntensity = baseFront + 1.9 * k;
      if (lampTail) lampTail.emissiveIntensity = baseTail + 1.2 * k;
      // braking is twice as bright by night as by day it is: the tail lamps came up at dusk and the brake lamps did not,
      // so who braked in the dark went a shade darker
      CBZ.carBrakeGlow = 2.2 + 2.6 * k; if (CBZ.carBrakeMats) CBZ.carBrakeMats.forEach(function (m) { if (m && m._shared && m.emissiveIntensity != null) m.emissiveIntensity = CBZ.carBrakeGlow; });
    }
    if (k <= 0) {
      if (head.visible) { head.visible = tail.visible = false; }
      for (const c of CBZ.cityCars || []) c._lampsOn = false;
      return;
    }
    head.visible = tail.visible = true;
    const A = isles ? null : CBZ.city && CBZ.city.arena;
    const IA = isles && CBZ.surv ? CBZ.surv.arena : null;   // the island's drawn ground (road tops included)
    const f = A && typeof A.groundDecalY === "function" ? A.groundDecalY : (IA && typeof IA.groundAt === "function" ? IA.groundAt : null);
    const cam = CBZ.camera.position;
    let n = 0, budget = RESAMPLE_BUDGET;
    const own = CBZ.cityCars || [], hulls = CBZ.nightHulls || [];       // (and the army's hulls, city/armylamps.js: they go first)
    for (let i = 0; i < own.length + hulls.length && n < CAP; i++) {
      const c = i < hulls.length ? hulls[i] : own[i - hulls.length];
      if (c && !!c.lightsOff !== !!c._lensOff) lenses(c, !!c.lightsOff);
      if (!lit(c)) { if (c) c._lampsOn = false; continue; }
      const dx = c.pos.x - cam.x, dz = c.pos.z - cam.z;
      const dist = Math.sqrt(dx * dx + dz * dz), d1 = c.army ? ARMY_FAR : LAMP_FAR, d0 = c.army ? ARMY_NEAR : LAMP_NEAR;
      if (dist > d1) { c._lampsOn = false; continue; }      // (a column is seen coming: from 220 m)
      const u = dist < d0 ? 1 : (d1 - dist) / (d1 - d0), up = Math.round(255 * u * u * (3 - 2 * u));
      const HL = c.army ? 42 : HEAD_LEN;
      const gone = c._parts ? c._parts.lamps : 0, front = (gone & 1 ? 0 : 1) + (gone & 2 ? 0 : 1), rear = (gone & 4 ? 0 : 1) + (gone & 8 ? 0 : 1);
      c._lampSide = front === 1 ? (gone & 1 ? -1 : 1) : 0; const tailSide = rear === 1 ? (gone & 4 ? -1 : 1) : 0;
      c._lampsOn = k > 0.3 && front > 0;             // census flag: "lit" means visibly lit, not a 2% dusk fade
      const dims = c._dims || (c.group.userData && c.group.userData.vehicleDims) || null;
      const half = dims && dims.length ? dims.length * 0.5 : 2.2;
      const w = dims && dims.width ? dims.width : 2.0;
      const h = c.heading, fx = Math.sin(h), fz = Math.cos(h);
      const carY = c.group.position.y;
      const brake = c._brakeOn ? 1.6 : 1;            // tail glow grows on the brakes
      const hs = c._lampSide * w * 0.37, ts = tailSide * w * 0.3;       // (+x of the car is (cos h, -sin h))
      const hx = c.pos.x + fx * (half - 0.2) + fz * hs, hz = c.pos.z + fz * (half - 0.2) - fx * hs;
      const tx = c.pos.x - fx * (half - 0.1) + fz * ts, tz = c.pos.z - fz * (half - 0.1) - fx * ts;
      const HW = Math.max(HEAD_W, w * 3) * (front === 2 ? 1 : front ? 0.6 : 0.001), TW = Math.max(TAIL_W, w * 1.15) * brake * (rear === 2 ? 1 : rear ? 0.55 : 0.001), TL = TAIL_LEN * brake;
      // re-drape when the car has moved / turned / changed tail size since the
      // last sample; over the per-frame budget a car keeps its last drape
      let ys = c._lampY || null;
      const stale = !ys || c._lampBrake !== brake || c._lampGone !== gone ||
        (c.pos.x - c._lampX) * (c.pos.x - c._lampX) + (c.pos.z - c._lampZ) * (c.pos.z - c._lampZ) > RESAMPLE_D2 ||
        Math.abs(h - c._lampH) > RESAMPLE_DH;
      if (f && stale && (budget > 0 || !ys)) {
        budget--;
        const gc = +f(c.pos.x, c.pos.z);
        if (Number.isFinite(gc) && Math.abs(gc - carY) <= DECK) {
          if (!ys) ys = c._lampY = new Float32Array(HV + TV);
          drapeHeights(f, gc, hx, hz, h, HW, HL, HNW, HNL, gH, ys, 0);
          drapeHeights(f, gc, tx, tz, h + Math.PI, TW, TL, TNW, TNL, gT, ys, HV);
          c._lampFlat = false;
        } else c._lampFlat = true;                   // on a deck / ferry / off the drawn ground
        c._lampX = c.pos.x; c._lampZ = c.pos.z; c._lampH = h; c._lampBrake = brake; c._lampGone = gone;
      }
      const drape = f && ys && !c._lampFlat ? ys : null;
      for (let twice = c.army ? 2 : 1; twice > 0 && n < CAP; twice--) {           // (an army truck lights the road like two cars)
        writeSlot(head, n, hx, hz, h, HW, HL, drape, 0, carY + EPS + 0.03, up);
        writeSlot(tail, n, tx, tz, h + Math.PI, TW, TL, drape, HV, carY + EPS + 0.03, up);
        n++;
      }
    }
    head.geometry.setDrawRange(0, n * head.userData.ips);
    tail.geometry.setDrawRange(0, n * tail.userData.ips);
    head.geometry.attributes.position.needsUpdate = true;
    tail.geometry.attributes.position.needsUpdate = true;
  });

  /* THE SWITCH. car.lightsOff: whoever drives it has his lamps off. The beams, the
     road before him, the glow behind and c._lampsOn (what a sentry, a cop and
     systems/nightsight.js see) all go with it, and the lenses go dull on this
     one car. So a car can be driven in the dark, and is worth it where somebody
     watches the road. The player's switch is CBZ.carLights(on?); an NPC's car
     takes the field. You find your lamps on again in the next car. */
  let offFront = null, offTail = null;
  function lenses(c, off) {
    if (!c || !c.group || !lampFront || !!c._lensOff === !!off) return;
    if (!offFront) { offFront = lampFront.clone(); offTail = (lampTail || lampFront).clone(); offFront.emissiveIntensity = baseFront * 0.12; offTail.emissiveIntensity = baseTail * 0.12; offFront._shared = offTail._shared = true; }
    c._lensOff = !!off;
    c.group.traverse(function (o) { if (!o.isMesh || Array.isArray(o.material)) return; const m = o.material; if (off) { if (m === lampFront) o.material = offFront; else if (m === lampTail) o.material = offTail; } else if (m === offFront) o.material = lampFront; else if (m === offTail) o.material = lampTail; });
  }
  CBZ.carLights = function (on) {
    const P = CBZ.player, c = P && P.driving ? P._vehicle : null; if (!c || c.airClass || c.boat) return null;
    c.lightsOff = on == null ? !c.lightsOff : !on; told = 1e9;
    if (CBZ.sfx) { try { CBZ.sfx("switch"); } catch (e) {} }
    return !c.lightsOff;
  };

  // the switch at the wheel: L (on a phone the LIGHTS button, systems/touch_vehicle.js)
  let told = 0, darkT = 0, warnT = 0, seenT = 0, fineT = 0;
  function typing(e) { const t = e.target, n = t && t.tagName ? t.tagName.toLowerCase() : ""; return n === "input" || n === "textarea" || n === "select" || !!(t && t.isContentEditable); }
  if (typeof addEventListener === "function") addEventListener("keydown", function (e) {
    const g = CBZ.game; if (!g || g.state !== "playing" || CBZ.cityMenuOpen || e.repeat || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (String(e.key || "").toLowerCase() !== "l" || typing(e)) return;
    if (CBZ.carLights() !== null) e.preventDefault();
  });
  /* AN OFFICER WHO SEES A CAR WITHOUT LIGHTS tells its driver so. Who puts them on
     has heard the end of it; who drives on past him gets a ticket's worth
     (city/wanted.js "red-light", a traffic violation), as for speed
     (city/roadrules.js). Whoever is chased already is past being told. */
  CBZ.onUpdate(37.8, function (dt) {
    const g = CBZ.game, P = CBZ.player, c = P && P.driving && !P.dead && !P._aircraft ? P._vehicle : null;
    if (!c || !g || g.state !== "playing" || !(lastNight > 0.3)) { darkT = warnT = 0; return; }
    if (fineT > 0) fineT -= dt;
    // (once: that there is a switch at all; a phone has the button on the glass)
    if (told < 1e8 && !CBZ.touchMode && c._lampsOn && (told += dt) > 5) { told = 1e9; if (CBZ.city && CBZ.city.note) CBZ.city.note("[L] headlights", 1.6); }
    if (!c.lightsOff || (g.wanted | 0) > 0) { darkT = warnT = 0; return; }
    if ((seenT -= dt) > 0) return; seenT = 0.4;
    const LAW = CBZ.cityLaw, eye = LAW && LAW.copWitness && Math.abs(c.v || 0) > 2 ? LAW.copWitness(c.pos.x, c.pos.z) : null;
    if (warnT > 0) warnT += 0.4;
    if (!eye) { darkT = Math.max(0, darkT - 0.1); return; }
    darkT += 0.4;
    if (!warnT && darkT > 0.7) { warnT = 0.01; if (CBZ.speech && CBZ.speech.say) { try { CBZ.speech.say(eye, "Turn your lights on!", { force: true, ear: 60 }); } catch (er) {} } }
    else if (warnT > 6 && fineT <= 0) { fineT = 60; warnT = 0; darkT = 0; if (CBZ.cityCrime) CBZ.cityCrime(18, { type: "red-light", x: c.pos.x, z: c.pos.z }); if (CBZ.city && CBZ.city.note) CBZ.city.note("Driving without lights.", 2.2); }
  });

  CBZ.carLampAudit = function () {
    let on = 0;
    for (const c of CBZ.cityCars || []) if (c && c._lampsOn) on++;
    return { lit: on, cap: CAP, night: CBZ.nightAmount || 0, built: !!head };
  };
})();
