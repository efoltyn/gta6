/* ============================================================
   core/drawcheck.js — WHO DRAWS PAST THE END OF A BUFFER (?debugInstanced=1).

   Chrome logs "glDrawElementsInstanced: Vertex buffer is not big enough for
   the draw call" and names nothing. With ?debugInstanced=1 every draw is
   checked just before three issues it (Object3D.onBeforeRender): an instanced
   mesh whose count is past its instance matrix / instance colour / any
   per-instance attribute, an instanced geometry whose instanceCount is past
   its per-instance attributes, an attribute whose array is gone (freed
   after upload and then re-uploaded empty) or shorter than the index reaches.
   Each offender is logged ONCE with its name and parent chain;
   CBZ.drawCheckAudit() lists them. Without the flag it checks no draw; what is
   always on is below: a shape's box, sphere and normals over plain numbers, and
   the name of whoever makes one with a NaN in it.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return;
  /* A SHAPE'S BOX, ITS SPHERE AND ITS NORMALS, OVER PLAIN NUMBERS (always on).
     three reads every corner through an attribute and a vector, for any kind of
     array; ours are Float32Arrays of three, thousands of shapes and some
     millions of corners in a world's building: 1.1 s of the 18 s before a first
     step on the Mac, five on a phone. The same sums in the same order (what
     goes through a Float32Array there does here), so the same numbers. Whatever
     is not plain (interleaved, packed, morphed, a NaN in it) is three's. */
  const BG = THREE.BufferGeometry.prototype, box0 = BG.computeBoundingBox, sph0 = BG.computeBoundingSphere, nor0 = BG.computeVertexNormals;
  const flat = function (a) {
    if (!a || !a.isBufferAttribute || a.isInterleavedBufferAttribute || a.normalized || a.itemSize !== 3) return null;
    const v = a.array; return v && v.constructor === Float32Array && v.length >= a.count * 3 ? v : null;
  };
  const E = [0, 0, 0, 0, 0, 0];
  function extent(v, n) {
    let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity, all = 0;
    for (let i = 0; i < n; i += 3) {
      const x = v[i], y = v[i + 1], z = v[i + 2]; all += x + y + z;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    E[0] = x0; E[1] = y0; E[2] = z0; E[3] = x1; E[4] = y1; E[5] = z1;
    return n > 0 && all === all && all !== Infinity && all !== -Infinity;
  }
  BG.computeBoundingBox = function () {
    const p = this.attributes.position, v = this.morphAttributes.position ? null : flat(p);
    if (!v || !extent(v, p.count * 3)) return box0.apply(this, arguments);
    if (this.boundingBox === null) this.boundingBox = new THREE.Box3();
    this.boundingBox.min.set(E[0], E[1], E[2]); this.boundingBox.max.set(E[3], E[4], E[5]);
  };
  BG.computeBoundingSphere = function () {
    const p = this.attributes.position, v = this.morphAttributes.position ? null : flat(p);
    if (!v || !extent(v, p.count * 3)) return sph0.apply(this, arguments);
    if (this.boundingSphere === null) this.boundingSphere = new THREE.Sphere();
    const cx = (E[0] + E[3]) * 0.5, cy = (E[1] + E[4]) * 0.5, cz = (E[2] + E[5]) * 0.5;
    let r = 0;
    for (let i = 0, n = p.count * 3; i < n; i += 3) { const x = cx - v[i], y = cy - v[i + 1], z = cz - v[i + 2], d = x * x + y * y + z * z; if (d > r) r = d; }
    this.boundingSphere.center.set(cx, cy, cz); this.boundingSphere.radius = Math.sqrt(r);
  };
  BG.computeVertexNormals = function () {
    const p = this.attributes.position, P = flat(p), I = this.index, had = this.attributes.normal;
    const J = I && !I.normalized && I.itemSize === 1 && I.array && (I.array.constructor === Uint16Array || I.array.constructor === Uint32Array) ? I.array : null;
    const n = I ? I.count : p ? p.count : 0, fresh = !had || had.count !== p.count;
    if (!P || (I && !J) || n % 3 || (!fresh && !flat(had))) return nor0.apply(this, arguments);
    const m = p.count * 3;
    if (fresh) this.setAttribute("normal", new THREE.BufferAttribute(new Float32Array(m), 3));
    const at = this.attributes.normal, N = at.array;
    if (!fresh && I) N.fill(0, 0, m);
    for (let h = 0; h < n; h += 3) {
      const a = (J ? J[h] : h) * 3, b = (J ? J[h + 1] : h + 1) * 3, c = (J ? J[h + 2] : h + 2) * 3;
      const bx = P[b], by = P[b + 1], bz = P[b + 2], ux = P[c] - bx, uy = P[c + 1] - by, uz = P[c + 2] - bz, dx = P[a] - bx, dy = P[a + 1] - by, dz = P[a + 2] - bz;
      const x = uy * dz - uz * dy, y = uz * dx - ux * dz, z = ux * dy - uy * dx;
      if (J) { N[a] += x; N[a + 1] += y; N[a + 2] += z; N[b] += x; N[b + 1] += y; N[b + 2] += z; N[c] += x; N[c + 1] += y; N[c + 2] += z; }
      else { N[a] = N[b] = N[c] = x; N[a + 1] = N[b + 1] = N[c + 1] = y; N[a + 2] = N[b + 2] = N[c + 2] = z; }
    }
    for (let i = 0; i < m; i += 3) { const x = N[i], y = N[i + 1], z = N[i + 2], k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1); N[i] = x * k; N[i + 1] = y * k; N[i + 2] = z * k; }
    at.needsUpdate = true;
  };
  /* NaN GEOMETRY (always on, cheap): three logs "computeBoundingSphere():
     Computed radius is NaN" and names nothing. The first time a geometry
     computes a NaN sphere, say WHO asked (the calling stack) and which
     attribute holds the NaN; CBZ.nanGeometryAudit() lists them. */
  const nanSeen = new WeakSet(), nanFound = [];
  const cbs = THREE.BufferGeometry.prototype.computeBoundingSphere;
  THREE.BufferGeometry.prototype.computeBoundingSphere = function () {
    const out = cbs.apply(this, arguments);
    const bs = this.boundingSphere;
    if (bs && bs.radius !== bs.radius && !nanSeen.has(this)) {
      nanSeen.add(this);
      const p = this.attributes && this.attributes.position;
      let first = -1;
      if (p && p.array) for (let i = 0; i < p.array.length; i++) if (p.array[i] !== p.array[i]) { first = i; break; }
      const st = (new Error().stack || "").split("\n").slice(2, 7).map(function (l) { return l.trim().replace(/^at /, "").replace(/\?[^:)]*/, ""); });
      const r = { name: this.name || this.type, verts: p ? p.count : 0, firstNaN: first, from: st };
      nanFound.push(r);
      console.error("[nan geometry]", JSON.stringify(r));
    }
    return out;
  };
  CBZ.nanGeometryAudit = function () { return nanFound.slice(); };

  let on = false;
  try { on = /[?&]debugInstanced=1\b/.test(location.search); } catch (e) {}
  const seen = new WeakSet(), found = [];
  let installed = false;
  // always answerable: "off" until the check is on (the URL flag, or
  // CBZ.drawCheckOn() in a live world: frames drawn after it are checked)
  CBZ.drawCheckAudit = function () { return installed ? found.slice() : "off (load with &debugInstanced=1 or call CBZ.drawCheckOn())"; };
  CBZ.drawCheckOn = function (mode) { if (mode === "gl") { withGL = true; wrapGL(); } if (!installed) install(); return "on" + (withGL ? " (+gl errors)" : ""); };
  let current = null, glWrapped = false, say = null;      // say: install()'s own report, once it is on
  // the GL's own verdict: after every draw call, gl.getError() (a sync read:
  // debug only), charged to the object three was drawing
  function wrapGL() {
    if (glWrapped) return;
    const r = CBZ.renderer; if (!r || !r.getContext) return;
    const gl = r.getContext(); if (!gl) return;
    glWrapped = true;
    ["drawElementsInstanced", "drawArraysInstanced", "drawElements", "drawArrays"].forEach(function (fn) {
      const f = gl[fn]; if (typeof f !== "function") return;
      gl[fn] = function () {
        const out = f.apply(gl, arguments);
        const e = gl.getError();
        if (e && current && say) say(current, "GL error 0x" + e.toString(16) + " on " + fn + "(" + Array.prototype.slice.call(arguments).join(",") + ")");
        return out;
      };
    });
  }
  // the per-draw gl.getError() read is opt-in on top (CBZ.drawCheckOn("gl")):
  // a sync read per draw call, and nothing the draw checker does may ever be
  // able to change what renders
  let withGL = /[?&]debugGL=1\b/.test(location.search || "");
  function install() {
  installed = true;
  if (withGL) wrapGL();
  const maxIndex = new WeakMap();
  function chain(o) { const a = []; for (let p = o; p && a.length < 6; p = p.parent) a.push(p.name || p.type); return a.join(" < "); }
  function report(o, why) {
    if (seen.has(o)) return; seen.add(o);
    const r = { name: o.name || o.type, why: why, chain: chain(o), builder: (function () { for (let p = o; p; p = p.parent) if (p.userData && p.userData._builder) return p.userData._builder; return null; })() };
    found.push(r); console.error("[drawcheck]", JSON.stringify(r));
  }
  say = report;
  function idxMax(g) {
    let m = maxIndex.get(g);
    if (m != null && m.v === (g.index ? g.index.version : -1)) return m.max;
    let max = -1;
    const a = g.index && g.index.array;
    if (a) for (let i = 0; i < a.length; i++) if (a[i] > max) max = a[i];
    maxIndex.set(g, { v: g.index ? g.index.version : -1, max: max });
    return max;
  }
  const orig = THREE.Mesh.prototype.onBeforeRender;
  THREE.Mesh.prototype.onBeforeRender = function (renderer, scene, camera, geometry) {
    current = this;
    if (withGL && !glWrapped) wrapGL();
    try {
      const g = geometry || this.geometry;
      if (g && g.attributes) {
        let prim = -1;
        if (this.isInstancedMesh) {
          prim = this.count;
          if (this.instanceMatrix && prim > this.instanceMatrix.count) report(this, "count " + prim + " > instanceMatrix " + this.instanceMatrix.count);
          if (this.instanceColor && prim > this.instanceColor.count) report(this, "count " + prim + " > instanceColor " + this.instanceColor.count);
        } else if (g.isInstancedBufferGeometry) prim = g.instanceCount;
        const im = g.index ? idxMax(g) : -1;
        for (const k in g.attributes) {
          const a = g.attributes[k];
          if (!a) continue;
          if (a.isInstancedBufferAttribute) {
            const need = prim >= 0 ? Math.ceil(prim / (a.meshPerAttribute || 1)) : 0;
            if (need > a.count) report(this, "per-instance '" + k + "' " + a.count + " < " + need);
          } else if (!a.isInterleavedBufferAttribute) {
            if (a.array === null) { /* released after upload (core/citystream.js, metro far tiles): fine while on the GPU */ }
            else if (im >= a.count) report(this, "attribute '" + k + "' " + a.count + " <= max index " + im);
          }
        }
      }
    } catch (e) {}
    return orig.apply(this, arguments);
  };
  }
  if (on) install();                 // last: every binding above is initialised
})();
