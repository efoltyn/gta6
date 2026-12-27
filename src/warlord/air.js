/* ============================================================
   warlord/air.js — WHAT YOU READ FROM MILES OFF (W.air)

   A desert is watched, not looked at. Four things that live in the air:

     DUST      every party on the move drags a plume behind it, as tall as it
               is many and as long as it is fast. Two hundred men are a brown
               feather standing on the horizon long before they are men, and a
               plume that leans at you is a column coming at you.
     THE WALL  a sandstorm is a thing with a front edge. It is rolled at dawn
               (events.js), it stands up on the horizon some hours later, it
               crosses the land between, and then you are in it.
     STARS     on a clear night. Polaris stands in the north, over the northern
               mesas, and does not move; the rest turn round it with the hour.
     MIRAGE    water on the far sand at noon, which goes away as you ride at it.

   Colors here are linear (tone mapped and encoded on the way out like every
   built-in material on this page).

   Everything is one buffer each, nothing is lit, nothing allocates per frame.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ = window.CBZ || {};
  const W = CBZ.warlord, THREE = window.THREE;
  if (!W || !THREE) return;
  const S = W.state, TAU = Math.PI * 2, clamp = W.clamp, lerp = W.lerp;
  const A = W.air = {};
  const smooth = function (t) { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
  let root = null, cam = null;
  const ground = function (x, z) { return W.desert ? W.desert.heightAt(x, z) : 0; };
  function wind() { const v = S.flags.ev; return v && v.wx != null ? v : { wx: 1, wz: 0 }; }

  /* ============================================================ DUST */
  const PUFFS = 720;
  let D = null;
  function makeDust() {
    const g = new THREE.BufferGeometry();
    const o = { n: 0, pos: new Float32Array(PUFFS * 3), size: new Float32Array(PUFFS), fade: new Float32Array(PUFFS), life: new Float32Array(PUFFS).fill(9), span: new Float32Array(PUFFS), grow: new Float32Array(PUFFS), rise: new Float32Array(PUFFS), base: new Float32Array(PUFFS) };
    g.setAttribute("position", new THREE.BufferAttribute(o.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aSize", new THREE.BufferAttribute(o.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute("aFade", new THREE.BufferAttribute(o.fade, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { uCol: { value: new THREE.Color(0xd9b98a) }, uPx: { value: 700 }, uFogC: { value: new THREE.Color(0xe0cda8) }, uFogF: { value: 11000 } },
      vertexShader: "attribute float aSize; attribute float aFade; uniform float uPx; varying float vF; varying float vD; varying float vS;\n" +
        "void main(){ vec4 mv = modelViewMatrix * vec4(position, 1.0); vD = -mv.z; vF = aFade; vS = fract(position.x * 0.013 + position.z * 0.017);\n" +
        "gl_PointSize = min(420.0, aSize * uPx / max(1.0, -mv.z)); gl_Position = projectionMatrix * mv; }",
      fragmentShader: "precision mediump float; uniform vec3 uCol; uniform vec3 uFogC; uniform float uFogF; varying float vF; varying float vD; varying float vS;\n" +
        "void main(){ vec2 p = gl_PointCoord - 0.5; float r = length(p) * 2.0; float a = atan(p.y, p.x);\n" +
        "float edge = 0.82 + 0.10 * sin(a * 3.0 + vS * 20.0) + 0.08 * sin(a * 5.0 - vS * 31.0);\n" +
        "float e = 1.0 - smoothstep(0.1, edge, r); if (e <= 0.0) discard;\n" +
        "float near = smoothstep(18.0, 70.0, vD);\n" +
        "vec3 c = mix(uCol * (0.94 + 0.12 * (0.5 - p.y)), uFogC, clamp(vD / uFogF, 0.0, 0.75));\n" +
        "gl_FragColor = vec4(c, e * vF * near);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
    });
    o.mesh = new THREE.Points(g, m);
    o.mesh.frustumCulled = false; o.mesh.renderOrder = 6;
    root.add(o.mesh);
    return o;
  }
  function puff(x, y, z, size, span, grow, rise, fade) {
    const i = D.n; D.n = (D.n + 1) % PUFFS;
    D.pos[i * 3] = x; D.pos[i * 3 + 1] = y; D.pos[i * 3 + 2] = z;
    D.size[i] = size; D.life[i] = 0; D.span[i] = span; D.grow[i] = grow; D.rise[i] = rise; D.base[i] = fade;
  }
  const _p = {}, last = new Map();                       // party id -> { x, z, acc }
  function plume(id, x, z, men, dt) {
    let r = last.get(id);
    if (!r) { r = { x: x, z: z, acc: 0, t: 0 }; last.set(id, r); return; }
    const d = Math.hypot(x - r.x, z - r.z);
    r.t = 0;
    if (d > 60) { r.x = x; r.z = z; return; }                                   // it was somewhere else: no dust between
    const big = 4 + Math.sqrt(men) * 1.9, step = big * 0.55;
    r.acc += d;
    if (r.acc < step) { r.x = x; r.z = z; return; }
    r.acc = 0;
    const j = big * 0.5, y = ground(x, z);
    puff(x + (Math.random() - 0.5) * j, y + big * 0.28, z + (Math.random() - 0.5) * j, big, 7 + Math.sqrt(men) * 0.55, big * 0.16, 0.35 + Math.sqrt(men) * 0.05, clamp(0.13 + men * 0.0016, 0.13, 0.36));
    r.x = x; r.z = z;
  }
  function stepDust(dt) {
    const R = 5200 * 5200;
    const youMen = S.army.length + 1;
    if (youMen > 5 && !(W.camp && W.camp.on && W.camp.on())) { const p = W.campaign.trailAt(W.campaign.tail * 0.8, _p); if (W.campaign.speed() > 1) plume("you", p.x, p.z, youMen, dt); }
    for (let i = 0; i < S.bands.length; i++) {
      const b = S.bands[i];
      if (b.x == null || !(b.spd > 0.4)) continue;
      const dx = b.x - S.you.x, dz = b.z - S.you.z;
      if (dx * dx + dz * dz > R) continue;
      plume(b.id, b.x, b.z, W.bandSize(b), dt);
    }
    const w = wind(), wx = w.wx * 1.6 * dt, wz = w.wz * 1.6 * dt;
    let top = 0;
    for (let i = 0; i < PUFFS; i++) {
      if (D.life[i] >= D.span[i]) { D.fade[i] = 0; continue; }
      D.life[i] += dt; top = i + 1;
      const t = clamp(D.life[i] / D.span[i], 0, 1);
      D.pos[i * 3] += wx * (0.4 + t); D.pos[i * 3 + 2] += wz * (0.4 + t); D.pos[i * 3 + 1] += D.rise[i] * dt * (1 - t * 0.6);
      D.size[i] += D.grow[i] * dt;
      D.fade[i] = D.base[i] * Math.min(1, t * 7) * (1 - t) * (1 - t);
    }
    const g = D.mesh.geometry;
    g.setDrawRange(0, PUFFS);
    g.attributes.position.needsUpdate = g.attributes.aSize.needsUpdate = g.attributes.aFade.needsUpdate = true;
    D.mesh.visible = top > 0;
    const U = D.mesh.material.uniforms, f = CBZ.scene.fog;
    U.uPx.value = window.innerHeight * (CBZ.renderer && CBZ.renderer.getPixelRatio ? CBZ.renderer.getPixelRatio() : 1) / (2 * Math.tan((cam.fov || 60) * Math.PI / 360));
    const lit = clamp((CBZ.sun ? CBZ.sun.intensity : 1) / 1.6, 0.1, 1);
    U.uCol.value.setRGB(0.40 * lit + 0.004, 0.29 * lit + 0.004, 0.165 * lit + 0.006);      // linear, as everything on this page is
    if (f) { U.uFogC.value.copy(f.color); U.uFogF.value = f.far; }
  }

  /* ============================================================ THE WALL
     How far off it is, by the clock on the wall of the day it was rolled on:
     nothing, then a brown line, then a cliff, then the inside of it. The hour
     decides it, so a night run fast or a save reloaded lands in the same storm. */
  const LEAD = 2.4, SPAN = [3.2, 6.4];           // hours it is seen coming; hours it lasts
  function plan() {
    const v = S.flags.ev;
    if (!v || v.wea !== "storm") return null;
    const h = W.hash01(S.day * 5.7, (S.seed | 0) % 811, 4877), h2 = W.hash01(S.day * 9.1, (S.seed | 0) % 433, 4889);
    return { at: 9.2 + h * 6.5, len: lerp(SPAN[0], SPAN[1], h2), p: v.weaP };
  }
  function hourNow() { return S.hour < 6 ? S.hour + 24 : S.hour; }              // the day the storm belongs to starts at dawn
  A.storm = function () {                        // 0..1 how deep in it you are
    const p = plan();
    if (!p) return 0;
    const t = hourNow() - p.at;
    if (t < -0.12 || t > p.len + 0.7) return 0;
    return p.p * smooth((t + 0.12) / 0.3) * (1 - smooth((t - p.len) / 0.7));
  };
  A.front = function () {                        // { d: meters to it, along the wind } while it is coming
    const p = plan();
    if (!p) return null;
    const t = hourNow() - p.at;
    if (t < -LEAD || t > 0.12) return null;
    const v = wind();
    return { d: 5600 * -t / LEAD, x: -v.wx, z: -v.wz, hours: -t, p: p.p };
  };
  A.stormOver = function () { const p = plan(); return !p || hourNow() - p.at > p.len + 0.7; };
  let wall = null;
  function makeWall() {
    const g = new THREE.PlaneGeometry(1, 1, 60, 10);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const u = p.getX(i); p.setZ(i, u * u * 1400); p.setX(i, u * 7600); p.setY(i, (p.getY(i) + 0.5)); }
    const mk = function (seed, off) {
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, side: THREE.DoubleSide,
        uniforms: { uT: { value: 0 }, uK: { value: 0 }, uSeed: { value: seed }, uLo: { value: new THREE.Color() }, uHi: { value: new THREE.Color() } },
        vertexShader: "uniform float uT; uniform float uSeed; varying vec2 vU; varying float vX;\n" +
          "void main(){ vec3 q = position; vU = vec2(q.x, q.y); vX = q.x / 3800.0; float h = 430.0 + 90.0 * sin(q.x * 0.0021 + uSeed) + 50.0 * sin(q.x * 0.0057 - uT * 0.05 + uSeed * 3.0);\n" +
          "q.z += q.y * q.y * -110.0 + sin(q.x * 0.004 + q.y * 5.0 + uT * 0.2) * 30.0; q.y = q.y * h - 30.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(q, 1.0); }",
        fragmentShader: "precision highp float; uniform float uT; uniform float uK; uniform float uSeed; uniform vec3 uLo; uniform vec3 uHi; varying vec2 vU; varying float vX;\n" +
          "float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7)) + uSeed) * 43758.5453); }\n" +
          "float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + 1.0), f.x), f.y); }\n" +
          "float fb(vec2 p){ return ns(p) * 0.5 + ns(p * 2.1) * 0.27 + ns(p * 4.3) * 0.15 + ns(p * 9.1) * 0.08; }\n" +
          "void main(){ vec2 q = vec2(vU.x * 0.0052, vU.y * 2.6 - uT * 0.045); float n = fb(q + vec2(0.0, fb(q * 1.7 + uT * 0.02)));\n" +
          "float topE = smoothstep(1.0, 0.62, vU.y + (n - 0.5) * 0.62); float side = smoothstep(1.0, 0.6, abs(vX));\n" +
          "float roll = smoothstep(0.32, 0.72, n); vec3 c = mix(uLo, uHi, roll * (0.35 + 0.65 * vU.y));\n" +
          "gl_FragColor = vec4(c, uK * topE * side * (0.8 + 0.2 * roll));\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
      });
      const me = new THREE.Mesh(g, m);
      me.frustumCulled = false; me.renderOrder = 4; me.userData.off = off;
      root.add(me);
      return me;
    };
    return [mk(1.3, 260), mk(7.9, 0)];
  }
  let t = 0;
  function stepWall(dt) {
    const f = A.front();
    if (!f) { if (wall) wall[0].visible = wall[1].visible = false; return; }
    if (!wall) wall = makeWall();
    const sun = CBZ.sun ? clamp(CBZ.sun.intensity / 1.6, 0.12, 1) : 1;
    for (let i = 0; i < wall.length; i++) {
      const w = wall[i], d = f.d + 120 + w.userData.off;
      w.visible = true;
      w.position.set(S.you.x + f.x * d, 0, S.you.z + f.z * d);
      w.rotation.y = Math.atan2(f.x, f.z);
      const U = w.material.uniforms;
      U.uT.value = t; U.uK.value = (i ? 0.95 : 0.7) * smooth((LEAD - f.hours) / 0.5) * smooth((f.d + 40) / 300);
      U.uLo.value.setRGB(0.17 * sun, 0.098 * sun, 0.042 * sun); U.uHi.value.setRGB(0.50 * sun, 0.33 * sun, 0.165 * sun);
    }
  }

  /* ============================================================ STARS */
  let stars = null, pole = null;
  function makeStars() {
    const N = 1100, pos = new Float32Array(N * 3), mag = new Float32Array(N);
    for (let i = 0; i < N; i++) {
      // the band of the galaxy is a third of them, thickened round one great circle
      const band = i % 3 === 0;
      let a = W.hash01(i, 1, 6001) * TAU, z = W.hash01(i, 2, 6007) * 2 - 1;
      if (band) z = (W.hash01(i, 2, 6007) + W.hash01(i, 3, 6011) - 1) * 0.22;
      const r = Math.sqrt(1 - z * z);
      const x0 = Math.cos(a) * r, y0 = Math.sin(a) * r;
      const c = 0.42, s = Math.sqrt(1 - c * c);
      pos[i * 3] = x0; pos[i * 3 + 1] = y0 * c - z * s; pos[i * 3 + 2] = y0 * s + z * c;
      const m = W.hash01(i, 4, 6029); mag[i] = band ? 0.35 + m * 0.35 : 0.45 + m * m * m * 1.7;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(pos, 3)); g.setAttribute("aMag", new THREE.BufferAttribute(mag, 1));
    const mk = function (geom, mul) {
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, depthTest: true, blending: THREE.AdditiveBlending,
        uniforms: { uK: { value: 0 }, uT: { value: 0 }, uR: { value: 1 } },
        vertexShader: "attribute float aMag; uniform float uR; uniform float uT; varying float vM;\n" +
          "void main(){ vec4 w = modelMatrix * vec4(position, 0.0); float up = normalize(w.xyz).y; vM = aMag * smoothstep(0.02, 0.24, up) * (0.86 + 0.14 * sin(uT * 3.0 + position.x * 400.0));\n" +
          "vec4 c = projectionMatrix * vec4((viewMatrix * vec4(w.xyz, 0.0)).xyz, 1.0); gl_Position = c.xyww; gl_PointSize = uR * (1.0 + aMag * " + mul + "); }",
        fragmentShader: "precision mediump float; uniform float uK; varying float vM; void main(){ float r = length(gl_PointCoord - 0.5) * 2.0; float e = 1.0 - smoothstep(0.2, 1.0, r); gl_FragColor = vec4(vec3(0.86, 0.91, 1.0), e * vM * uK); }",
      });
      const p = new THREE.Points(geom, m); p.frustumCulled = false; p.renderOrder = -5; root.add(p); return p;
    };
    stars = mk(g, "1.25");
    const g1 = new THREE.BufferGeometry();
    // Polaris, thirty degrees up over the north, with the two that point at it
    const el = 0.52;
    g1.setAttribute("position", new THREE.BufferAttribute(new Float32Array([0, Math.sin(el), -Math.cos(el)]), 3));
    g1.setAttribute("aMag", new THREE.BufferAttribute(new Float32Array([1.9]), 1));
    pole = mk(g1, "1.5");
  }
  const _ax = new THREE.Vector3(0, Math.sin(0.52), -Math.cos(0.52));
  function stepStars() {
    const h = S.hour, night = h > 12 ? smooth((h - 19.3) / 1.3) : 1 - smooth((h - 4.6) / 1.2);
    const k = night * (1 - clamp(A.storm() * 1.6, 0, 1));
    if (k < 0.01) { if (stars) stars.visible = pole.visible = false; return; }
    if (!stars) makeStars();
    stars.visible = pole.visible = true;
    const pr = CBZ.renderer && CBZ.renderer.getPixelRatio ? CBZ.renderer.getPixelRatio() : 1;
    stars.quaternion.setFromAxisAngle(_ax, -(h / 24 + S.day * 0.0027) * TAU);
    for (const p of [stars, pole]) { p.material.uniforms.uK.value = k; p.material.uniforms.uT.value = t; p.material.uniforms.uR.value = 1.5 * pr; }
  }

  /* ============================================================ MIRAGE */
  let mir = null;
  function stepMirage(dt) {
    const v = S.flags.ev, h = S.hour;
    const hot = clamp(1 - Math.abs(h - 13) / 3.2, 0, 1) * (v && v.wea === "heat" ? 1.3 : v && v.wea === "clear" ? 0.8 : 0) * (1 - A.storm());
    const bio = W.desert.biomeAt ? W.desert.biomeAt(S.you.x, S.you.z) : "";
    const want = hot > 0.15 && (bio === "salt" || bio === "gravel" || bio === "dune");
    if (!mir) {
      if (!want) return;
      const g = new THREE.CircleGeometry(1, 40); g.rotateX(-Math.PI / 2);
      const m = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false,
        uniforms: { uK: { value: 0 }, uT: { value: 0 }, uC: { value: new THREE.Color() } },
        vertexShader: "varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "precision mediump float; uniform float uK; uniform float uT; uniform vec3 uC; varying vec2 vP; void main(){ float r = length(vP); float s = 0.75 + 0.25 * sin(vP.y * 60.0 + sin(vP.x * 9.0 + uT) * 2.0 + uT * 3.0); gl_FragColor = vec4(uC, (1.0 - smoothstep(0.45, 1.0, r + 0.08 * sin(vP.x * 14.0 + uT * 1.7))) * s * uK);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
      });
      mir = { mesh: new THREE.Mesh(g, m), x: 0, z: 0, k: 0, on: false, cool: 0 };
      mir.mesh.renderOrder = 3; mir.mesh.frustumCulled = false; root.add(mir.mesh);
    }
    mir.cool -= dt;
    const d = Math.hypot(mir.x - S.you.x, mir.z - S.you.z);
    if (mir.on && (d < 420 || d > 1700 || !want)) mir.on = false;
    if (!mir.on && want && mir.cool <= 0 && mir.k < 0.01) {
      const a = Math.atan2(cam.position.x - S.you.x, cam.position.z - S.you.z) + Math.PI + (Math.random() - 0.5) * 0.9, r = 800 + Math.random() * 500;
      const x = S.you.x + Math.sin(a) * r, z = S.you.z + Math.cos(a) * r, y = ground(x, z);
      if (W.desert.onLand(x, z) && W.desert.slopeAt(x, z) < 0.06 && y < ground(S.you.x, S.you.z) + 6) { mir.x = x; mir.z = z; mir.y = y + 1.2; mir.on = true; mir.cool = 20 + Math.random() * 25; }
      else mir.cool = 0.7;
    }
    mir.k += ((mir.on ? Math.min(0.62, hot * 0.7) : 0) - mir.k) * Math.min(1, dt * (mir.on ? 0.6 : 1.8));
    const M = mir.mesh;
    M.visible = mir.k > 0.01;
    if (!M.visible) return;
    M.position.set(mir.x, mir.y, mir.z); M.scale.set(170, 1, 70); M.rotation.y = Math.atan2(S.you.x - mir.x, S.you.z - mir.z);
    M.material.uniforms.uK.value = mir.k; M.material.uniforms.uT.value = t;
    const dome = CBZ.micro && CBZ.micro.skyDome, sc = CBZ.scene;
    if (dome && dome.material.uniforms) M.material.uniforms.uC.value.copy(dome.material.uniforms.topColor.value).lerp(sc.fog ? sc.fog.color : dome.material.uniforms.bottomColor.value, 0.35);
  }
  // what a thirsty man sees: the false water, if it is up
  A.mirage = function () { return mir && mir.on && mir.k > 0.2 ? { x: mir.x, z: mir.z } : null; };

  A.audit = function () {
    let live = 0;
    if (D) for (let i = 0; i < PUFFS; i++) if (D.life[i] < D.span[i]) live++;
    const f = A.front();
    return { puffs: live, storm: Math.round(A.storm() * 100) / 100, front: f ? Math.round(f.d) : null, stars: !!(stars && stars.visible), mirage: !!A.mirage() };
  };

  W.module("air", Object.assign(A, {
    needs: ["campaign", "desert"],
    boot: function (ctx) {
      root = new THREE.Group(); root.name = "warlordAir"; CBZ.scene.add(root);
      cam = CBZ.camera;
      D = makeDust();
      ctx.micro.onFrame(function (dt) {
        const on = W.phase() === "campaign";
        root.visible = on;
        if (!on) return;
        const g = Math.min(0.4, dt * (W.clock ? W.clock.scale() : 1));
        t += Math.min(0.1, dt);
        stepDust(g); stepWall(dt); stepStars(); stepMirage(Math.min(0.1, dt));
      }, { order: 21, id: "warlord-air" });
      const wipe = function () { last.clear(); D.life.fill(9); D.span.fill(1); if (mir) { mir.on = false; mir.k = 0; } };
      W.on("newgame", wipe); W.on("phase:leave:campaign", wipe);
    },
  }));
})();
