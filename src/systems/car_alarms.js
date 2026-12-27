/* ============================================================
   systems/car_alarms.js — PARKED CARS THAT CRY WHEN THE GROUND OR THE SKY
   HITS THEM.

   CBZ.carAlarm.trip(car, secs)          set one off (false: it has none, or it
                                         went off a moment ago, or is a wreck)
   CBZ.carAlarm.shake(x, z, r, p)        a thump at (x, z): every car within r m
                                         may go, the near ones first
   CBZ.carAlarm.stop(car) / clear() / list()

   What sets them off says so itself: a bolt (systems/stormcell.js), a hailstone
   on the roof (systems/hail.js), a meteor, a house coming down, a boulder. The
   quake is read here, off the ground's own motion, so a street goes off as the
   strong shaking reaches it and falls quiet car by car after it.

   Two of three island cars have an alarm at all, each always the same one
   (horn, siren or warble). The indicators flash with it: amber quads on the
   four corners and their light on the street, one draw, no THREE light. The
   voice is systems/hazard_voices.js's, two seconds at a time, for the four
   nearest that are sounding. Getting in shuts it up; so do the battery under
   water, a fire and being carried off.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.carAlarm || !window.THREE) return;
  const THREE = window.THREE, R = Math.random;
  const MAX = 14, PER = 6, BLINK = 0.36, VOICES = 4;

  const on = [];                                        // { c, t, end, v, ph, say, lit }
  const last = new WeakMap();                           // car -> when it last fell quiet
  let mesh = null, clock = 0, dirty = false;
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _e = new THREE.Euler(0, 0, 0, "YXZ");
  const _c = new THREE.Color(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0);

  function h01(x, z, s) { return CBZ.hash01 ? CBZ.hash01(x, z, s) : R(); }
  function lamps() {
    if (mesh) return mesh;
    const cv = document.createElement("canvas"); cv.width = cv.height = 32;
    const g = cv.getContext("2d"), gr = g.createRadialGradient(16, 16, 1, 16, 16, 16);
    gr.addColorStop(0, "rgba(255,214,150,1)"); gr.addColorStop(0.25, "rgba(255,150,40,0.85)"); gr.addColorStop(1, "rgba(255,96,0,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 32, 32);
    const mat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), mat, MAX * PER);
    for (let i = 0; i < MAX * PER; i++) { mesh.setMatrixAt(i, ZERO); mesh.setColorAt(i, _c.setRGB(1, 1, 1)); }
    mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 3; mesh.name = "car-alarm-lamps"; mesh.userData.dynamic = true; mesh.userData.roadPaint = true;
    CBZ.scene.add(mesh);
    return mesh;
  }
  // the six quads of slot i: two indicators each end, and what they throw on the road
  function draw(i, a, lit) {
    const M = lamps(), sun = CBZ.sun ? CBZ.sun.intensity : 1, dusk = Math.max(0.10, Math.min(1, 1.15 - sun / 1.1));    // an indicator lights the road at dusk, not at noon
    for (let k = 0; k < PER; k++) {
      if (!lit) { M.setMatrixAt(i * PER + k, ZERO); continue; }
      const c = a.c, G = c.group, h = G.rotation.y, d = c._visualDims || c.dims || {}, L = (d.length || 4.3) * 0.5, W = (d.width || 1.8) * 0.5;
      const end = k < 2 || k === 4 ? 1 : -1, side = k & 1 ? 1 : -1, sn = Math.sin(h), cs = Math.cos(h);
      if (k < 4) {
        const al = end * (L + 0.02), sd = side * W * 0.80;
        _p.set(G.position.x + sn * al + cs * sd, G.position.y + (end > 0 ? 0.68 : 0.78), G.position.z + cs * al - sn * sd);
        _q.setFromEuler(_e.set(0, h + (end > 0 ? 0 : Math.PI) + side * end * 0.35, 0)); _s.set(0.62, 0.5, 1);
      } else {
        const al = end * (L + 0.9);
        _p.set(G.position.x + sn * al, G.position.y + 0.05, G.position.z + cs * al);
        _q.setFromEuler(_e.set(-Math.PI / 2, h, 0)); _s.set(3.2, 2.6, 1);
      }
      M.setMatrixAt(i * PER + k, _m.compose(_p, _q, _s));
      const b = k < 4 ? 0.7 + 0.3 * dusk : dusk * 0.8; M.setColorAt(i * PER + k, _c.setRGB(b, b, b));
    }
    dirty = true;
  }

  function able(c) { return !!(c && c.group && c.group.parent && !c.dead && !c.flung && !c.player && !c._husk && !c._onFire && !c._flooded); }
  function drowned(c) { const D = CBZ.debris, g = c.group.position; return !!(D && D.waterTop && D.waterTop(g.x, g.y + 0.5, g.z) > g.y + 0.5); }

  function trip(c, secs) {
    if (!able(c) || !CBZ.game || CBZ.game.mode !== "survival") return false;
    for (let i = 0; i < on.length; i++) if (on[i].c === c) { on[i].end = Math.max(on[i].end, clock + 8); return false; }
    const x = c.x != null ? c.x : c.group.position.x, z = c.z != null ? c.z : c.group.position.z;
    if (on.length >= MAX || h01(x, z, 411) > 0.66) return false;
    const q = last.get(c); if (q != null && clock - q < 25) return false;
    on.push({ c: c, t: 0, end: clock + (secs || 14 + 26 * R()), v: (h01(x, z, 412) * 3) | 0, ph: R() * BLINK, say: 0, lit: false });
    return true;
  }
  function drop(i, chirp) {
    const a = on[i]; last.set(a.c, clock);
    if (chirp && CBZ.hazardVoice && a.c.group) CBZ.hazardVoice("alarm", a.c.group.position.x, a.c.group.position.z, { v: 2, gain: 0.25, dur: 0.2 });
    draw(i, a, false);
    const n = on.length - 1;                             // the last one takes its slot
    if (i !== n) { on[i] = on[n]; draw(i, on[i], on[i].lit); for (let k = 0; k < PER; k++) mesh.setMatrixAt(n * PER + k, ZERO); }
    on.pop();
  }
  function shake(x, z, r, p) {
    const A = CBZ.surv && CBZ.surv.arena, C = A && A.cars; if (!C || !CBZ.game || CBZ.game.mode !== "survival") return 0;
    let n = 0;
    for (let i = 0; i < C.length; i++) {
      const c = C[i]; if (!c || !c.group) continue;
      const d = Math.hypot(c.group.position.x - x, c.group.position.z - z); if (d > r) continue;
      if (R() < p * Math.pow(1 - d / r, 0.6) && trip(c)) n++;
    }
    return n;
  }
  function clear() { for (let i = on.length - 1; i >= 0; i--) draw(i, on[i], false); on.length = 0; if (mesh) { mesh.visible = false; mesh.instanceMatrix.needsUpdate = true; } }

  let quakeT = 0, seen = 0;
  const near = [];
  CBZ.onUpdate(37.9, function (dt) {
    if (!CBZ.game || CBZ.game.mode !== "survival") { if (on.length) clear(); return; }
    clock += dt;
    // THE GROUND: the strong motion sets a street off, block by block
    const Q = CBZ.quake;
    if (Q && Q.eventActive && Q.eventActive()) {
      if ((quakeT -= dt) <= 0) {
        quakeT = 0.25;
        const m = Q.eventSample(), g = m ? m.pga01 || 0 : 0, C = CBZ.surv && CBZ.surv.arena && CBZ.surv.arena.cars;
        if (g > 0.12 && C && C.length) for (let k = 0; k < 3; k++) { seen = (seen + 7) % C.length; if (R() < g * 0.8) trip(C[seen], 10 + 30 * R()); }
      }
    }
    if (!on.length) { if (mesh && mesh.visible) mesh.visible = false; return; }
    const P = CBZ.player && CBZ.player.pos; near.length = 0;
    for (let i = on.length - 1; i >= 0; i--) {
      const a = on[i], c = a.c; a.t += dt;
      if (c.player) { drop(i, true); continue; }
      if (clock > a.end || !able(c)) { drop(i, false); continue; }
      const lit = ((a.t + a.ph) % (BLINK * 2)) < BLINK;
      if (lit !== a.lit) { if (lit && drowned(c)) { drop(i, false); continue; } a.lit = lit; draw(i, a, lit); }
      a.d2 = P ? (c.group.position.x - P.x) * (c.group.position.x - P.x) + (c.group.position.z - P.z) * (c.group.position.z - P.z) : 1e9;
    }
    // the nearest four are the ones you hear
    for (let i = 0; i < on.length; i++) {
      const a = on[i]; let rank = 0;
      for (let j = 0; j < on.length; j++) if (on[j].d2 < a.d2) rank++;
      a.say -= dt;
      if (a.say > 0 || rank >= VOICES) continue;
      a.say = 2;
      if (CBZ.hazardVoice) CBZ.hazardVoice("alarm", a.c.group.position.x, a.c.group.position.z, { v: a.v, gain: 0.75 });
    }
    if (dirty && mesh) { mesh.instanceMatrix.needsUpdate = true; mesh.instanceColor.needsUpdate = true; dirty = false; }
    if (mesh) { mesh.count = on.length * PER; mesh.visible = on.length > 0; }
  });

  CBZ.carAlarm = {
    trip: trip, shake: shake, clear: clear,
    stop: function (c) { for (let i = 0; i < on.length; i++) if (on[i].c === c) { drop(i, true); return true; } return false; },
    list: function () { return on.map(function (a) { return a.c; }); },
  };
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "car-alarms", order: 63, ready: function () { return !!CBZ.game && CBZ.game.mode === "survival"; }, make: function () { return [lamps()]; } });
})();
