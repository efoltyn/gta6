/* ============================================================
   city/hoof_dirt.js: CBZ.hoofDirt, WHAT A GALLOPING FOOT THROWS UP.

   As a foot leaves the ground (city/wildlife/beast_move.js says when, where
   and on what) it tears a few clods out and flings them up and back, so the
   ones behind run through the dirt of the ones in front. Loose dry ground
   gives dust as well (systems/gpufx.js). A road gives nothing.

   Every clod is one instance in one draw. Its whole flight is worked out in
   the vertex shader from where, when and how fast it left: nothing is moved
   from here, however many are in the air.

     off(x, y, z, heading, v, kg, ground, hind)     one foot leaving
     fling(ground, x, y, z, vx, vy, vz, spread, n, size)     n clods at that speed, each off it by up to
       `spread` m/s; size 1 = a hoof's. A wheel that spins, a board on its edge. Sand falls at once,
       snow is fine and hangs
       ground: "track" | "sand" | "dirt" | "grass" | "snow" | "packed" | "asphalt" | "setts"
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE; if (!CBZ || !THREE || !THREE.InstancedBufferGeometry || !CBZ.scene) return;
  const N = 900, R = Math.random, lin = (c, k) => Math.pow(((c >> k) & 255) / 255, 2.1);
  //           how many   how big   colours                       dust
  const KIND = {
    track: { n: 12, s: .058, c: [0x4a3a2b, 0x5a4734, 0x3b2d21], dust: .5, dc: 0x8d7355 },
    sand: { n: 8, s: .030, c: [0xa88a5e, 0xb99a6c, 0x917650], dust: 1, dc: 0xe6d6b0 },
    dirt: { n: 6, s: .046, c: [0x4a3828, 0x5d4732, 0x3a2b1f], dust: .8, dc: 0x9a8264 },
    grass: { n: 5, s: .055, c: [0x3a2c1c, 0x46552a, 0x32411f], dust: 0 },
    snow: { n: 8, s: .055, c: [0xe9eef3, 0xdfe6ee, 0xf4f7fa], dust: .35, dc: 0xe6ecf2 }, packed: { n: 2, s: .03, c: [0xe2e8ee, 0xcfd6dd, 0x8f8678], dust: 0 },
  };
  let mesh = null, at = 0, now = 0, last = -99, puff = 0; const A = {}, U = { uNow: { value: 0 } };
  function build() {
    const o = new THREE.IcosahedronGeometry(1, 0), P = o.attributes.position, g = new THREE.InstancedBufferGeometry();
    for (let i = 0; i < P.count; i++) { const h = Math.sin(P.getX(i) * 91.7 + P.getY(i) * 47.3 + P.getZ(i) * 13.1) * .5 + .5, k = .62 + .5 * h; P.setXYZ(i, P.getX(i) * k * 1.25, P.getY(i) * k * .72, P.getZ(i) * k); }
    o.computeVertexNormals(); g.setAttribute("position", P); g.setAttribute("normal", o.attributes.normal);
    for (const [k, n] of [["iFrom", 4], ["iVel", 4], ["iCol", 3]]) { A[k] = new THREE.InstancedBufferAttribute(new Float32Array(N * n), n); A[k].setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, A[k]); } for (let i = 0; i < N; i++) A.iFrom.array[i * 4 + 3] = -99;
    g.instanceCount = N;
    const m = new THREE.MeshLambertMaterial({ color: 0xffffff }); m._shared = true;
    m.onBeforeCompile = function (s) {
      s.uniforms.uNow = U.uNow;
      s.vertexShader = "attribute vec4 iFrom, iVel; attribute vec3 iCol; uniform float uNow; varying vec3 vClod; vec3 turnBy( vec3 p, vec3 a, float w ) { return p * cos( w ) + cross( a, p ) * sin( w ) + a * dot( a, p ) * ( 1. - cos( w ) ); }\n" + s.vertexShader
        .replace("#include <beginnormal_vertex>", "float hang = floor( iVel.w ), sz = fract( iVel.w ), gr = 9.8 / ( 1. + 1.1 * hang ), age = uNow - iFrom.w, tl = ( iVel.y + sqrt( max( 0., iVel.y * iVel.y + 2. * gr * .04 ) ) ) / gr, tf = clamp( age, 0., tl ); vec3 ax = normalize( iVel.zxy + vec3( .3, .1, .2 ) ); float w = tf * ( 9. + 160. * fract( sz * 731. ) * .1 ); vec3 objectNormal = turnBy( normal, ax, w );")
        .replace("#include <begin_vertex>", "float live = age < 0. ? 0. : 1. - smoothstep( tl + .9, tl + 1.7, age ); vec3 transformed = turnBy( position, ax, w ) * sz * live; float dr = hang > .5 ? ( 1. - exp( -2.2 * hang * tf ) ) / max( 2.2 * hang * tf, 1e-3 ) : 1. - .16 * tf; transformed += iFrom.xyz + vec3( iVel.x * tf * dr, iVel.y * tf - .5 * gr * tf * tf, iVel.z * tf * dr ); vClod = iCol;");
      s.fragmentShader = "varying vec3 vClod;\n" + s.fragmentShader.replace("#include <color_fragment>", "diffuseColor.rgb *= vClod;");
    };
    m.customProgramCacheKey = () => "hoofdirt2";
    mesh = new THREE.Mesh(g, m); mesh.name = "hoof dirt"; mesh.frustumCulled = false; mesh.visible = false; mesh.userData.dynamic = true; CBZ.scene.add(mesh);
  }
  function off(x, y, z, h, v, kg, ground, hind) {
    const K = KIND[ground], cam = CBZ.camera; if (!K || v < 3.5 || !cam) return; const dx = x - cam.position.x, dz = z - cam.position.z, d2 = dx * dx + dz * dz; if (d2 > 90 * 90) return;
    if (!mesh) build(); const big = Math.min(1.5, Math.pow((kg || 450) / 480, .33)), f = Math.min(1, (v - 3) / 12), fx = Math.cos(h), fz = Math.sin(h);
    let n = K.n * f * (hind ? 1.25 : .7) * (d2 > 1600 ? .5 : 1) * (CBZ.qScale ? CBZ.qScale(.5, 1) : 1) * big; n = Math.floor(n) + (R() < n % 1 ? 1 : 0);
    for (let k = 0; k < n; k++) {
      const i = at; at = (at + 1) % N; const back = .4 + R() * 4.2 * f, up = 1.4 + R() * R() * 5.4 * f + R() * 1.2, side = (R() - .5) * 2.8, c = K.c[(R() * 3) | 0], e = .8 + .4 * R(), j = i * 4;
      A.iFrom.array[j] = x + (R() - .5) * .14; A.iFrom.array[j + 1] = y + .04; A.iFrom.array[j + 2] = z + (R() - .5) * .14; A.iFrom.array[j + 3] = now + R() * .03;
      A.iVel.array[j] = -fx * back - fz * side; A.iVel.array[j + 1] = up; A.iVel.array[j + 2] = -fz * back + fx * side; A.iVel.array[j + 3] = K.s * big * (.22 + .62 * Math.pow(R(), 3));
      A.iCol.array[i * 3] = lin(c, 16) * e; A.iCol.array[i * 3 + 1] = lin(c, 8) * e; A.iCol.array[i * 3 + 2] = lin(c, 0) * e;
    }
    if (n) { A.iFrom.needsUpdate = A.iVel.needsUpdate = A.iCol.needsUpdate = true; last = now; mesh.visible = true; }
    const wet = CBZ.weatherWet ? +CBZ.weatherWet() || 0 : 0;
    if (K.dust && hind && v > 6 && wet < .2 && puff > 0 && CBZ.gpuParticles && d2 < 3600) { puff--; CBZ.gpuParticles.emit("dust", { x: x - fx * .3, y: y + .12, z: z - fz * .3, n: 1, r: .16, rUp: .4, vx: fx * v * .10, vz: fz * v * .10, vy: .35, vr: .35, life: 1.5, size: .30, grow: 1.25 * big, color: K.dc, op: .17 * K.dust * (.4 + .6 * f), drag: 1, buoy: .03 }); }
  }
  let seed = 77003; const Q = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
  function fling(ground, x, y, z, vx, vy, vz, spread, n, size) {
    const K = KIND[ground === "ice" ? "snow" : ground], cam = CBZ.camera; if (!K || !cam || !(n > 0)) return; const dx = x - cam.position.x, dz = z - cam.position.z, d2 = dx * dx + dz * dz; if (d2 > 8100) return;
    if (!mesh) build(); const snow = ground === "snow" || ground === "packed" || ground === "ice", s0 = snow ? KIND.snow.s : K.s; let k = n * (d2 > 1600 ? .5 : 1) * (CBZ.qScale ? CBZ.qScale(.5, 1) : 1); k = Math.min(60, Math.floor(k) + (Q() < k % 1 ? 1 : 0));
    for (let q = 0; q < k; q++) {
      const i = at; at = (at + 1) % N; const j = i * 4, a = Q() * 6.2832, r = spread * Math.sqrt(Q()), c = K.c[(Q() * 3) | 0], e = .85 + .35 * Q(), f = .8 + .4 * Q(), big = Q(), hang = snow ? (big > .8 ? 0 : big > .45 ? 1 : 2) : 0;
      A.iFrom.array[j] = x + (Q() - .5) * .16; A.iFrom.array[j + 1] = y + .03; A.iFrom.array[j + 2] = z + (Q() - .5) * .16; A.iFrom.array[j + 3] = now + Q() * .05;
      A.iVel.array[j] = vx * f + Math.cos(a) * r; A.iVel.array[j + 1] = Math.max(.2, vy * f + (Q() - .4) * spread * .7); A.iVel.array[j + 2] = vz * f + Math.sin(a) * r;
      A.iVel.array[j + 3] = hang + Math.min(.95, s0 * (size || 1) * (hang ? .16 + .2 * Q() : .2 + .55 * big * big * big));
      A.iCol.array[i * 3] = lin(c, 16) * e; A.iCol.array[i * 3 + 1] = lin(c, 8) * e; A.iCol.array[i * 3 + 2] = lin(c, 0) * e;
    }
    if (k > 0) { A.iFrom.needsUpdate = A.iVel.needsUpdate = A.iCol.needsUpdate = true; last = now; mesh.visible = true; }
  }
  if (CBZ.onAlways) CBZ.onAlways(49.95, function (dt) { if (!(dt > 0)) return; now += dt; puff = Math.min(9, puff + dt * 16); U.uNow.value = now; if (now > 900 && now - last > 5) { now = 0; last = -99; A.iFrom && A.iFrom.array.fill(-99) && (A.iFrom.needsUpdate = true); } if (mesh && mesh.visible && now - last > 4) mesh.visible = false; });
  // (a wheel throws it as well as a hoof: its program is there before anybody drives off a road)
  (CBZ.warmSets || (CBZ.warmSets = [])).push({ id: "hoof-dirt", order: 12, ready: function () { return !!(CBZ.game && CBZ.game.mode === "city"); }, make: function () { if (!mesh) build(); return [mesh]; } });
  CBZ.hoofDirt = { off: off, fling: fling, KIND: KIND, count: function () { return mesh && mesh.visible ? 1 : 0; } };
})();
