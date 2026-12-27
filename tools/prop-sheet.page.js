/* tools/prop-sheet.page.js: the half of tools/prop-sheet.mjs that runs inside the built game.

   A PROP is what stands together: instance pools with a member at the same spot (a lamp post and its lens), or the
   smallest group of loose meshes with a common parent. Anything indoors, on a person, on a vehicle or over 16 m is not one.
     census({match})      every distinct prop: name, triangles, size, how many stand, where one stands
     sheet(keys, opts)    those props alone on a 1 m checker, two angles each, drawn by the game's own renderer and lights
     builders(list)       the same sheet for props merged into a town's batches: each is [name, function(kit)->Object3D]  */
window.__propSheet = (function () {
  const T = window.THREE, C = window.CBZ, U = new Map();
  const m4 = new T.Matrix4(), v = new T.Vector3(), box = new T.Box3(), b2 = new T.Box3();
  const tris = (g) => Math.round((g.index ? g.index.count : g.attributes.position ? g.attributes.position.count : 0) / 3);
  const NOT = /^(pedinst|city-ped|city-car|car[-_]|cab(in)?_|wheel|gunfx|gore|blood|bullet|casing|spark|smoke|splash|cityInterior|lift-|arena-|.*foot-ao|.*mulch|.*impostor|.*shadow|.*light-pools|.*glow|local-inst|flagstaff|wild-|sky|star|cloud|rain|snowfall|moat|velvet|gov-rooms|roofplant|cctv|breakable-glass|facade|window|far-|.*-far-)/i;
  const skipUp = (o) => { for (let p = o; p; p = p.parent) { const n = p.name || "", d = p.userData || {}; if (d.isPed || d.ped || d.actor || d.car || d.vehicle || d.rig || d.animal || p === C.playerChar?.group || /ped|player|vehicle|aircraft|plane|heli|horse|dog|crowd|car-inst|interior|fitout|hero|jet|cockpit|animal/i.test(n) && !/plane(d|r)/i.test(n)) return true; } return false; };
  function indoors(x, y, z) {
    const A = C.city && C.city.arena, L = A ? [].concat(A.lots || [], (A.annex && A.annex.lots) || []) : [];
    if (!indoors.g) { indoors.g = new Map(); for (const l of L) { const b = l.building; if (!b) continue; const cx = b.x != null ? b.x : l.cx, cz = b.z != null ? b.z : l.cz, w = (b.w || 0) / 2 - 0.2, d = (b.d || 0) / 2 - 0.2; if (!(w > 0 && d > 0)) continue; const r = { x0: cx - w, x1: cx + w, z0: cz - d, z1: cz + d }; for (let i = Math.floor(r.x0 / 40); i <= Math.floor(r.x1 / 40); i++) for (let j = Math.floor(r.z0 / 40); j <= Math.floor(r.z1 / 40); j++) { const k = i + "," + j; (indoors.g.get(k) || indoors.g.set(k, []).get(k)).push(r); } } }
    for (const r of indoors.g.get(Math.floor(x / 40) + "," + Math.floor(z / 40)) || []) if (x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1) return true;
    return false;
  }
  const sig = (g) => { if (g._ps) return g._ps; if (!g.boundingBox) g.computeBoundingBox(); g.boundingBox.getSize(v); return (g._ps = tris(g) + ":" + [v.x, v.y, v.z].map((q) => q.toFixed(2)).join("x")); };
  const colOf = (m) => { m = Array.isArray(m) ? m[0] : m; return m && m.color ? m.color.getHexString() : "-"; };
  function add(key, name, parts, at, n) {
    let e = U.get(key); if (!e) { e = { key, name, parts, n: 0, at, tris: parts.reduce((s, p) => s + tris(p.geo), 0), draws: parts.length }; box.makeEmpty(); for (const p of parts) { if (!p.geo.boundingBox) p.geo.computeBoundingBox(); b2.copy(p.geo.boundingBox).applyMatrix4(p.m); box.union(b2); } e.box = box.clone(); box.getSize(v); e.size = [v.x, v.y, v.z].map((q) => +q.toFixed(2)); U.set(key, e); }
    e.n += n || 1; return e;
  }
  function census(o) {
    o = o || {}; U.clear(); C.scene.updateMatrixWorld(true);
    const pools = [], cells = new Map(), groups = new Map();
    C.scene.traverse((q) => {
      if (!q.isMesh || !q.geometry || !q.geometry.attributes || !q.geometry.attributes.position || q.isSkinnedMesh) return;
      if (q.isInstancedMesh) {
        if (!q.count || !q.instanceMatrix || !q.instanceMatrix.array || !q.instanceMatrix.array.length || NOT.test(q.name) || skipUp(q)) return;
        const s = sig(q.geometry); q.geometry.boundingBox.getSize(v); if (Math.max(v.x, v.y, v.z) > 16) return;
        const id = pools.push({ q, s }) - 1;
        for (let i = 0; i < q.count; i++) { q.getMatrixAt(i, m4); m4.premultiply(q.matrixWorld); const e = m4.elements; if (Math.abs(e[0]) + Math.abs(e[1]) + Math.abs(e[2]) < 1e-3) continue; const k = Math.round(e[12] * 5) + "," + Math.round(e[14] * 5); (cells.get(k) || cells.set(k, []).get(k)).push([id, i]); }
        return;
      }
      if (NOT.test(q.name) || skipUp(q)) return;
      box.setFromObject(q); box.getSize(v); if (Math.max(v.x, v.y, v.z) > 16 || Math.max(v.x, v.y, v.z) < 0.08) return;
      let top = q; for (let p = q.parent; p && p !== C.scene; p = p.parent) { if (p._psBig) break; box.setFromObject(p); box.getSize(v); if (Math.max(v.x, v.y, v.z) > 16) { p._psBig = 1; break; } top = p; }
      (groups.get(top) || groups.set(top, []).get(top)).push(q);
    });
    for (const list of cells.values()) {
      const seen = new Set(), parts = []; let at = null, nm = [];
      for (const [id, i] of list) { const p = pools[id]; if (seen.has(p.s)) continue; seen.add(p.s); p.q.getMatrixAt(i, m4); m4.premultiply(p.q.matrixWorld); if (!at) at = [m4.elements[12], m4.elements[13], m4.elements[14]]; const c = p.q.instanceColor ? p.q.instanceColor.array.slice(i * 3, i * 3 + 3) : null; parts.push({ geo: p.q.geometry, mat: p.q.material, m: m4.clone(), c }); nm.push((p.q.name || p.q.parent && p.q.parent.name || "anon").replace(/[-_]?-?\d+,-?\d+/g, "")); }
      if (!parts.length || (o.outdoor !== false && indoors(at[0], at[1], at[2]))) continue;
      const inv = new T.Matrix4().makeTranslation(-at[0], -at[1], -at[2]); parts.forEach((p) => p.m.premultiply(inv));
      add("I|" + [...seen].sort().join("+"), [...new Set(nm)].join(" + "), parts, at);
    }
    for (const [top, list] of groups) {
      box.makeEmpty(); for (const q of list) { b2.setFromObject(q); box.union(b2); } box.getCenter(v); const at = [v.x, box.min.y, v.z];
      if (o.outdoor !== false && indoors(at[0], at[1], at[2])) continue;
      const parts = list.filter((q) => q.visible !== false).map((q) => ({ geo: q.geometry, mat: q.material, m: new T.Matrix4().makeTranslation(-at[0], -at[1], -at[2]).multiply(q.matrixWorld) })); if (!parts.length) continue;
      add("M|" + list.map((q) => sig(q.geometry)).sort().join("+"), top.name || list[0].name || (top.parent && top.parent.name ? top.parent.name + "/" : "") + "(anon)", parts, at);
    }
    let L = [...U.values()]; if (o.match) { const re = new RegExp(o.match, "i"); L = L.filter((e) => re.test(e.name)); }
    return L.sort((a, b) => b.n - a.n).map((e) => ({ key: e.key.length > 160 ? e.key : e.key, name: e.name, n: e.n, tris: e.tris, draws: e.draws, size: e.size, at: e.at.map((q) => +q.toFixed(1)) }));
  }
  // ---- the studio: the game's renderer and the game's lights on an empty checker
  let S = null;
  function studio() {
    if (S) return S;
    const sc = new T.Scene(), cam = new T.PerspectiveCamera(32, 1, 0.02, 400); sc.background = new T.Color(0x9fb2c0); sc.environment = C.scene.environment || null; if (C.scene.environmentIntensity != null) sc.environmentIntensity = C.scene.environmentIntensity;
    C.scene.traverse((l) => { if (!l.isLight || l.isPointLight || l.isSpotLight || !(l.intensity > 0)) return; const k = l.clone(); k.castShadow = false; if (l.isDirectionalLight && l.position.y < 0) { sc.add(k); return; } if (l.isDirectionalLight) { k.position.set(6, 10, 8); sc.add(k.target); } sc.add(k); });
    const cv = document.createElement("canvas"); cv.width = cv.height = 64; const g = cv.getContext("2d"); g.fillStyle = "#77777a"; g.fillRect(0, 0, 64, 64); g.fillStyle = "#6a6a6d"; g.fillRect(0, 0, 32, 32); g.fillRect(32, 32, 32, 32);
    const tx = new T.CanvasTexture(cv); tx.wrapS = tx.wrapT = T.RepeatWrapping; tx.repeat.set(20, 20); tx.magFilter = T.NearestFilter; const fl = new T.Mesh(new T.PlaneGeometry(40, 40), new T.MeshBasicMaterial({ map: tx })); fl.rotation.x = -Math.PI / 2; fl.position.y = -0.012; sc.add(fl);
    const hold = new T.Group(); sc.add(hold); return (S = { sc, cam, hold, fl });
  }
  function draw(ctx, px, py, W, H, bx, yaw, pitch, zoom) {
    const R = C.renderer, s = studio(); if (R.domElement.height < H) R.setSize(Math.max(R.domElement.width, W), H, false); const c = bx.getCenter(new T.Vector3()), r = Math.max(0.12, bx.getSize(v).length() / 2), d = r / Math.sin(16 * Math.PI / 180) / (zoom || 1);
    s.cam.aspect = W / H; s.cam.near = d * 0.02; s.cam.far = d + 60; s.cam.position.set(c.x + Math.sin(yaw) * Math.cos(pitch) * d, Math.max(0.05, c.y + Math.sin(pitch) * d), c.z + Math.cos(yaw) * Math.cos(pitch) * d); s.cam.lookAt(c); s.cam.updateProjectionMatrix();
    const old = new T.Vector4(), so = new T.Vector4(); R.getViewport(old); R.getScissor(so); const st = R.getScissorTest(), pr = R.getPixelRatio(), sh = R.shadowMap.autoUpdate; R.shadowMap.autoUpdate = false; R.setRenderTarget(null);
    const cw = W / pr, ch = H / pr; R.setViewport(0, 0, cw, ch); R.setScissor(0, 0, cw, ch); R.setScissorTest(true); const ac = R.autoClear; R.autoClear = true; R.render(s.sc, s.cam);
    const el = R.domElement; ctx.drawImage(el, 0, el.height - H, W, H, px, py, W, H); R.autoClear = ac; R.setViewport(old); R.setScissor(so); R.setScissorTest(st); R.shadowMap.autoUpdate = sh;
  }
  function paint(items, o) {
    o = o || {}; const W = o.w || 300, H = o.h || 250, cols = o.cols || 4, yaws = o.yaws || [0.6, 3.7], rows = Math.ceil(items.length / cols), cv = document.createElement("canvas"), cw = W * yaws.length; cv.width = cols * (cw + 6); cv.height = rows * (H + 34); const x = cv.getContext("2d"); x.fillStyle = "#17181a"; x.fillRect(0, 0, cv.width, cv.height); const s = studio();
    items.forEach((it, i) => {
      const px = (i % cols) * (cw + 6), py = Math.floor(i / cols) * (H + 34); while (s.hold.children.length) s.hold.remove(s.hold.children[0]);
      let err = ""; try { it.fill(s.hold); s.hold.updateMatrixWorld(true); const bx = it.box ? it.box.clone() : new T.Box3().setFromObject(s.hold); const L = s.hold.children[0] && s.hold.children[0].userData.look; yaws.forEach((q, k) => { const f = L && L[k], b = f ? new T.Box3(new T.Vector3(...f[0]), new T.Vector3(...f[1])) : bx; draw(x, px + k * W, py + 34, W, H, b, q, f ? 0.16 : k ? 0.42 : 0.2, o.zoom); }); } catch (e) { err = String(e.message || e).slice(0, 80); }
      x.font = "bold 13px sans-serif"; x.fillStyle = err ? "#ff7766" : "#ffd878"; x.fillText((it.id != null ? it.id + "  " : "") + it.name.slice(0, 62), px + 4, py + 14); x.font = "12px sans-serif"; x.fillStyle = "#c8ccd0"; x.fillText(err || it.note || "", px + 4, py + 29);
    });
    while (s.hold.children.length) s.hold.remove(s.hold.children[0]); return cv.toDataURL("image/jpeg", 0.86);
  }
  // a material that fades itself by distance or place would hide a prop standing alone in a studio: draw it without its hook
  const bareOf = new Map(), bare = (m) => { if (Array.isArray(m)) return m.map(bare); if (!m || m.isShaderMaterial || !Object.prototype.hasOwnProperty.call(m, "onBeforeCompile")) return m; let c = bareOf.get(m); if (!c) { c = m.clone(); delete c.onBeforeCompile; delete c.customProgramCacheKey; bareOf.set(m, c); } return c; };
  function sheet(keys, o) {
    return paint(keys.map((k) => { const e = U.get(k); return { name: e ? e.name : "gone", id: o && o.ids ? o.ids[k] : null, box: e && e.box, note: e ? e.tris + " tris  " + e.draws + (e.draws > 1 ? " meshes" : " mesh") + "  " + e.size.join(" x ") + " m  stands " + e.n : "", fill: (h) => { for (const p of e.parts) { const q = new T.InstancedMesh(p.geo, bare(p.mat), 1); q.setMatrixAt(0, p.m); if (p.c) q.setColorAt(0, new T.Color(p.c[0], p.c[1], p.c[2])); q.frustumCulled = false; h.add(q); } } }; }), o);
  }
  function builders(list, o) {
    return paint(list.map(([name, fn, note]) => ({ name, fill: (h) => { const r = fn(h); if (r && r.isObject3D && r !== h) h.add(r); const it = [0, 0]; h.traverse((q) => { if (q.isMesh) { it[0] += tris(q.geometry) * (q.isInstancedMesh ? q.count : 1); it[1]++; } }); list.note = it; }, get note() { const b = list.note || [0, 0]; return b[0] + " tris  " + b[1] + " meshes" + (note ? "  " + note : ""); } })), o);
  }
  return { census, sheet, builders, paint, U, tris };
})();
