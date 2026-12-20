/* tools/probes/mem-holders.js — WHO HOLDS VERTEX DATA, read-only, for the warm phone world.

   One expression, evaluated INSIDE the page; it moves nothing, spawns nothing, changes no
   config and steps no frame. It walks the scene once (about 50 ms) and returns compact JSON:

     node <ask.mjs> tools/probes/mem-holders.js

     T        every geometry in the scene, each attribute counted ONCE however many meshes share
              it: cpuMB (arrays still held in JS), gpuMB (GL buffers; 0 when the page has no
              buffer ledger, see below), geometries, attributes
     gl       the renderer's own count of geometries and textures
     cash     the per-material merged meshes of 100,000 vertices and more (a bank vault's shelves
              of cash written out brick by brick): count and MB. Expect n 0 with
              CBZ.CONFIG.MERGE_LEAVES_POOL_RUNS on (core/batch.js A RUN OF ONE GEOMETRY);
              `runs` is CBZ.mergePoolRuns (what the merge left to the pools instead)
     occ      the seated bodies in cars: bodies in the scene, their distinct geometries, MB, how
              many are indexed (all of them with CBZ.CONFIG.OCC_GEO_INDEXED on), KB a body;
              `built` is CBZ.cityOccGeoStats (every body built this session, in the scene or not)
     kits     combat kits (entities/combatkit.js): worn, distinct geometries, MB
     top      the 30 largest holders as [where :: mesh, meshes, geometries, GL buffers, gpuMB, cpuMB]

   gpuMB needs the page's GL buffer ledger (self.__cbzGLAttr, present when the harness loads its
   typed-array tracker); without it gpuMB is 0 and `ledger` says false. cpuMB never needs it. */
(function () {
  var C = window.CBZ, sc = C.scene, root = C.city && C.city.arena && C.city.arena.root;
  var gl = C.renderer.getContext(), K = self.__cbzGLAttr && self.__cbzGLAttr.get(gl);
  var seen = new Set(), seenA = new Set(), by = {}, T = { gpu: 0, cpu: 0, geos: 0, bufs: 0, attrs: 0 };
  // bytes an attribute still holds in JS: a lazy accessor is read through its descriptor,
  // never through `.array` (reading a trim box's array would BUILD it: city/buildings.js lazyAttr)
  function cpuBytes(a, g) {
    var d = Object.getOwnPropertyDescriptor(a, "array");
    if (d && d.get) {
      if (a._cbzGO) return a._cbzArr ? a._cbzArr.byteLength : 0;
      if (g._cbzBoxSource && g._cbzBoxSource.built()) return a.count * a.itemSize * (a === g.index ? 2 : 4);
      return 0;
    }
    var v = d ? d.value : null, n = (v && v.byteLength) || 0;
    if (a._cbzQ && a._cbzQ.q) n += a._cbzQ.q.byteLength;
    if (a._cbzQn) n += a._cbzQn.byteLength;
    return n;
  }
  function gpuBytes(a) { var b = K && K.get(a); if (!b || !b.buffer) return 0; return (b.bytesPerElement || 4) * (a.count * (a.itemSize || a.stride || 1)); }
  function attrsOf(o) {
    var g = o.geometry, as = [];
    for (var n in g.attributes) as.push(g.attributes[n]);
    if (g.index) as.push(g.index);
    if (o.isInstancedMesh) { if (o.instanceMatrix) as.push(o.instanceMatrix); if (o.instanceColor) as.push(o.instanceColor); }
    return as;
  }
  function ownBytes(o) { var n = 0, as = attrsOf(o); for (var i = 0; i < as.length; i++) if (as[i] && !as[i].isInterleavedBufferAttribute) n += cpuBytes(as[i], o.geometry); return n; }
  function topOf(o) { var p = o; while (p.parent && p.parent !== sc) { if (p.parent === root) return { t: p, inRoot: true }; p = p.parent; } return { t: p, inRoot: false }; }
  function kind(o) {
    var tp = topOf(o), t = tp.t, u = t.userData || {};
    var k = (tp.inRoot ? "root/" : "scene/") + (t.name || t.type).replace(/[0-9]+/g, "#").slice(0, 24) + "{" + Object.keys(u).sort().slice(0, 5).join(",").slice(0, 40) + "}";
    var mn = (o.name || (o.isInstancedMesh ? "(inst)" : o.isSkinnedMesh ? "(skinned)" : "(mesh)")).replace(/[0-9]+/g, "#").slice(0, 22);
    return k + " :: " + mn + (o.visible ? "" : "[h]");
  }
  var cash = { n: 0, vertices: 0, mb: 0 }, occ = { bodies: 0, geos: 0, indexed: 0, bytes: 0 }, kits = { worn: 0, geos: 0, bytes: 0 };
  var occSeen = new Set(), kitSeen = new Set();
  sc.traverse(function (o) {
    var g = o.geometry; if (!g || !g.attributes) return;
    var pa = g.attributes.position;
    if (o.isMesh && !o.isInstancedMesh && pa && pa.count >= 100000 && /-vc-merge$|-merged$/.test(o.name || "") && g.attributes.uv) { cash.n++; cash.vertices += pa.count; cash.mb += ownBytes(o); }
    if (o.userData && o.userData.occupant) { occ.bodies++; if (!occSeen.has(g)) { occSeen.add(g); occ.geos++; if (g.index) occ.indexed++; occ.bytes += ownBytes(o); } }
    if (o.userData && o.userData.combatKit === true) { kits.worn++; if (!kitSeen.has(g)) { kitSeen.add(g); kits.geos++; kits.bytes += ownBytes(o); } }
    var k = kind(o), e = by[k] || (by[k] = { n: 0, geos: 0, gpu: 0, cpu: 0, bufs: 0 }); e.n++;
    if (seen.has(g)) return; seen.add(g); e.geos++; T.geos++;
    var as = attrsOf(o);
    for (var i = 0; i < as.length; i++) {
      var a = as[i]; if (!a) continue; if (a.isInterleavedBufferAttribute) a = a.data;
      if (seenA.has(a)) continue; seenA.add(a); T.attrs++;
      var gb = gpuBytes(a), cb = a.isInterleavedBuffer ? ((a.array && a.array.byteLength) || 0) : cpuBytes(a, g);
      if (gb) { e.gpu += gb; T.gpu += gb; e.bufs++; T.bufs++; }
      e.cpu += cb; T.cpu += cb;
    }
  });
  var MB = function (n) { return +(n / 1048576).toFixed(1); };
  var rows = Object.keys(by).map(function (k) { var e = by[k]; return [k, e.n, e.geos, e.bufs, MB(e.gpu), MB(e.cpu)]; });
  rows.sort(function (a, b) { return (b[4] + b[5]) - (a[4] + a[5]); });
  var info = C.renderer.info && C.renderer.info.memory;
  return JSON.stringify({
    T: { cpuMB: MB(T.cpu), gpuMB: MB(T.gpu), geometries: T.geos, attributes: T.attrs, glBuffers: T.bufs }, ledger: !!K,
    gl: info ? { geometries: info.geometries, textures: info.textures } : null,
    cash: { n: cash.n, vertices: cash.vertices, mb: MB(cash.mb), runs: C.mergePoolRuns || null },
    occ: { bodies: occ.bodies, geos: occ.geos, indexed: occ.indexed, mb: MB(occ.bytes), kbEach: occ.geos ? Math.round(occ.bytes / occ.geos / 1024) : 0, built: C.cityOccGeoStats || null },
    kits: { worn: kits.worn, geos: kits.geos, mb: MB(kits.bytes) },
    top: rows.slice(0, 30),
  });
})()
