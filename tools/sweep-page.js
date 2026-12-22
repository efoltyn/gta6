/* tools/sweep-page.js: THE SMALL WEIRD THINGS, OVER THE WHOLE CITY, IN THE PAGE.

   One expression that returns JSON (await it), for scenes.mjs. It looks at the
   buildings of the running game on a desktop and says what stands where it
   should not, and where:

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --file tools/sweep-page.js --var __sweep \
          --params "device=desktop" --scenes doors_1-3,doors_2-3,doors_3-3,lifts,signs,lamps
     Frontier: --params "device=desktop&frontier=1" --scenes doors_1-6,doors_2-6,...,lifts_1-6,...,signs,lamps

     doors   what stands in the 0.64 m a man needs before and behind each door of
             a building (from the shin to the chin): `solid` stops him, `drawn`
             he would walk through; cars parked across one; and `nothing`, a door
             with no floor in front of or behind it, or a step nobody can take.
             Each building's ground floor is fitted out for the look, as if he
             had walked up to it, and given back
     lifts   the same question inside every lift's car, at every landing, and before its doors
     signs   a sign whose picture is one flat colour, a thing called a sign with
             no picture; the same picture twice on one spot
     lamps   at midnight: a thing called a lamp, bulb or lantern that gives no light
     name_K-N   the Kth of N parts: of the buildings in Gang City; of the towns in
             Frontier, where he is put down in each of its towns in turn and the
             world is stepped, not waited for, until its houses stand

   `asked` says how much it looked at, `towns` how much in each: a sweep that
   asked nothing has found nothing.                                            */
(async () => {
  const C = window.CBZ, T = window.THREE, full = String(window.__sweep || "doors"), [scene, PART] = full.split("_"), [K, N] = (PART || "1-1").split("-").map(Number), out = { scene: full }, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), f1 = (v) => Math.round(v * 10) / 10;
  for (let i = 0; i < 600 && !(C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena); i++) await sleep(200);
  const A = C.city && C.city.arena; if (!A) return JSON.stringify(Object.assign(out, { error: "never started" }));
  C.scene.updateMatrixWorld(true);
  // drawn, or only left out because he is far from it (core/farcull.js)
  const live = (o) => { for (let p = o; p; p = p.parent) { if (p === C.scene) return true; if (p.visible === false && !p._cbzFarcullHid) return false; } return false; }, mat = (o) => (Array.isArray(o.material) ? o.material[0] : o.material);
  // what walks and drives is not street furniture
  const movers = new Set(); for (const L of [C.cityPeds, C.cityCops, C.cityCars, C.cityAnimals]) for (const q of L || []) if (q && q.group) movers.add(q.group); if (C.player && C.player.group) movers.add(C.player.group); if (C.playerChar && C.playerChar.group) movers.add(C.playerChar.group);
  const moves = (o) => { for (let p = o; p; p = p.parent) if (movers.has(p) || (p.userData && (p.userData.isCharacter || p.userData.carVisual || p.userData.humanScale != null))) return true; return false; };
  const LIVEPOOL = /ped|crowd|body|head|hair|shirt|leg|arm|car|wheel|tyre|traffic|rain|snow|smoke|spark|casing|blood/i;
  const nameOf = (o) => { const n = []; for (let p = o; p && n.length < 3 && p !== C.scene; p = p.parent) if (p.name) n.push(p.name); const m = mat(o); return (n.join(" < ") || o.type) + (m && m.color ? " #" + m.color.getHexString() : "") + (m && m.name ? " " + m.name : ""); };
  const group = (L, key) => { const M = new Map(); for (const q of L) { const k = key(q), e = M.get(k); if (e) { e.n++; if (e.at.length < 8) e.at.push(q.at); } else M.set(k, Object.assign({ n: 1 }, q, { at: [q.at] })); } return [...M.values()].sort((a, b) => b.n - a.n); };

  if (scene === "doors" || scene === "lifts") {
    const FT = C.frontier && C.frontier.places ? C.frontier.places : null, S = 4, solidL = [], drawnL = [], nothing = [], cars = [], towns = [], tally = { shells: 0, doors: 0, meshes: 0, triangles: 0, withoutVertices: 0, fitted: 0 }, seenB = new Set(), T0 = performance.now(), P0 = C.player.pos.clone();
    const stops = FT ? FT.map((q) => ({ name: q[0], x: q[1], z: q[2], r: 440 })).filter((q, i, L) => i >= Math.floor((K - 1) * L.length / N) && i < Math.floor(K * L.length / N)) : [{ name: "the city", x: 0, z: 0, r: 1e9 }];
    const raf = window.requestAnimationFrame; let cb = null; window.requestAnimationFrame = (f) => { cb = f; return 0; };
    try { for (const town of stops) {
    const all = () => (A.root.userData.shells || []).filter((b) => b && b.group && b.doors && live(b.group) && !seenB.has(b) && Math.hypot(b.ox - town.x, b.oz - town.z) < town.r);
    if (FT) { const P = C.player; P._aircraft = null; P.driving = false; let n = -1, same = 0; for (let i = 0; i < 240 && (same < 5 || i < 120); i++) { P.pos.x = town.x; P.pos.z = town.z; P.pos.y = (C.floorAt ? +C.floorAt(town.x, town.z, 60) || 0 : 0) + 0.02; P.vy = 0; P.hp = P.maxHp || 100; C.hitstop = C.slowmo = 0; C.stepSim(1 / 30); if (i % 15 === 14) { const m = all().length; same = m === n && m > 0 ? same + 1 : 0; n = m; await sleep(0); } } C.scene.updateMatrixWorld(true); }
    const list0 = all().sort((p, q) => p.ox - q.ox || p.oz - q.oz), shells = FT ? list0 : list0.filter((b, i) => i % N === K - 1), boxes = [], cells = new Map(), own = new Set(), t1 = performance.now(), before = [solidL.length, drawnL.length, nothing.length, tally.doors]; for (const b of shells) seenB.add(b); tally.shells += shells.length;
    // (the ground floor as he would find it)
    const fitted = []; if (scene === "doors" && C.fitoutBuildNow) for (const b of shells) { try { if (C.fitoutBuildNow(b, 0)) { fitted.push(b); tally.fitted++; } } catch (e) { (out.fitErrors || (out.fitErrors = [])).push(String(e.message || e).slice(0, 120)); } if (performance.now() - t1 > 9000) break; } C.scene.updateMatrixWorld(true);
    const sill = (b, d) => (d.col && isFinite(d.col.y0) ? d.col.y0 : d.doorY != null ? d.doorY - 1.5 : b.group.matrixWorld.elements[13]);
    const way = (b, d) => { if (isFinite(d.inx) && isFinite(d.inz)) return [-d.inx, -d.inz]; const ax = d.wx - b.ox, az = d.wz - b.oz; return Math.abs(ax) / b.w > Math.abs(az) / b.d ? [Math.sign(ax), 0] : [0, Math.sign(az)]; };
    const file = (q) => { boxes.push(q); for (let i = Math.floor(q.lo[0] / S); i <= Math.floor(q.hi[0] / S); i++) for (let j = Math.floor(q.lo[2] / S); j <= Math.floor(q.hi[2] / S); j++) { const k = i * 100003 + j; if (!cells.has(k)) cells.set(k, []); cells.get(k).push(q); } };
    // a lift's car at every landing, and the floor before its doors: half a metre either side of the middle
    if (scene === "lifts") for (const el of C.cityElevators ? C.cityElevators() : []) for (const s of el.stops || []) { if (!s || !s.pt || !el.b || shells.indexOf(el.b) < 0 && !shells.some((b) => b.group === el.b.group)) continue; tally.doors++; const y = s.floor != null ? s.floor : s.base; for (const [side, d0, d1] of [["in the car", 0.3, s.door - 0.25], ["before the doors", s.door + 0.45, s.door + 1.3]]) { const a = s.pt(-0.5, d0), c = s.pt(0.5, d1); file({ lo: [Math.min(a.x, c.x), y + 0.35, Math.min(a.z, c.z)], hi: [Math.max(a.x, c.x), y + 2.0, Math.max(a.z, c.z)], side, at: f1((a.x + c.x) / 2) + "," + f1(y) + "," + f1((a.z + c.z) / 2) + " " + (s.name || ""), b: el.b, hits: new Map(), solid: [] }); } }
    else for (const b of shells) for (const d of b.doors) {
      if (!d || !isFinite(d.wx) || d.demolished) continue; tally.doors++; if (d.col) own.add(d.col); const n = way(b, d), y = sill(b, d), at = f1(d.wx) + "," + f1(y) + "," + f1(d.wz);
      for (const s of [1, -1]) { const x = d.wx + n[0] * 0.75 * s, z = d.wz + n[1] * 0.75 * s, across = Math.abs(n[0]) > 0.5, hx = across ? 0.25 : 0.32, hz = across ? 0.32 : 0.25, q = { lo: [x - hx, y + 0.35, z - hz], hi: [x + hx, y + 1.7, z + hz], side: s > 0 ? "outside" : "inside", at, b, hits: new Map(), solid: [] }; file(q);
        if (!d.bay && !d.vehicle && C.groundAt) { const h = +C.groundAt(d.wx + n[0] * 0.8 * s, d.wz + n[1] * 0.8 * s, y + 0.1); if (isFinite(h) && y - h > 0.45) nothing.push({ what: q.side + " a door, " + f1(y - h) + " m down", name: b.name || b.style || "", at }); } }
    }
    // the solids
    for (const c of C.colliders || []) { if (!c || own.has(c) || c.minX == null || (c.ref && moves(c.ref))) continue; const i0 = Math.floor(c.minX / S), i1 = Math.floor(c.maxX / S), j0 = Math.floor(c.minZ / S), j1 = Math.floor(c.maxZ / S), seen = new Set(); const ask = (L) => { for (const q of L || []) if (!seen.has(q)) { seen.add(q); if (c.minX < q.hi[0] - 0.03 && c.maxX > q.lo[0] + 0.03 && c.minZ < q.hi[2] - 0.03 && c.maxZ > q.lo[2] + 0.03 && (c.y0 == null || c.y0 < q.hi[1]) && (c.y1 == null || c.y1 > q.lo[1])) q.solid.push(c); } }; if ((i1 - i0) * (j1 - j0) > 400) ask(boxes); else for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) ask(cells.get(i * 100003 + j)); }
    // the drawn: every triangle of every still mesh, cut to the box
    const cut = (tri, q) => { let L = tri; for (let ax = 0; ax < 3; ax++) for (const sg of [1, -1]) { const lim = sg > 0 ? q.hi[ax] : q.lo[ax], o = []; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length], ia = (a[ax] - lim) * sg <= 0, ib = (b[ax] - lim) * sg <= 0; if (ia) o.push(a); if (ia !== ib) { const t = (lim - a[ax]) / (b[ax] - a[ax]); o.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]); } } L = o; if (L.length < 3) return null; } return L; };
    const v = [[0, 0, 0], [0, 0, 0], [0, 0, 0]]; let t0 = performance.now(); const ball = new T.Vector3(), nearBox = (x, z, r) => { if (!(r < 60)) return true; for (let a = Math.floor((x - r) / S); a <= Math.floor((x + r) / S); a++) for (let b = Math.floor((z - r) / S); b <= Math.floor((z + r) / S); b++) if (cells.has(a * 100003 + b)) return true; return false; };
    const one = (o, M, who) => { const g = o.geometry, p = g.attributes.position, pa = p && !p.isInterleavedBufferAttribute && p.array, X = g.index && g.index.array; if (!pa || (g.index && !X)) { tally.withoutVertices++; return; } const e = M.elements, st = p.itemSize, k = p.normalized && !(pa instanceof Float32Array) ? 1 / (pa instanceof Int16Array ? 32767 : pa instanceof Uint16Array ? 65535 : 127) : 1, n = X ? X.length : p.count;
      for (let i = 0; i + 2 < n; i += 3) { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, z0 = 1e9, z1 = -1e9; for (let c = 0; c < 3; c++) { const w = (X ? X[i + c] : i + c) * st, a = pa[w] * k, b = pa[w + 1] * k, d = pa[w + 2] * k, q = v[c]; q[0] = e[0] * a + e[4] * b + e[8] * d + e[12]; q[1] = e[1] * a + e[5] * b + e[9] * d + e[13]; q[2] = e[2] * a + e[6] * b + e[10] * d + e[14]; if (q[0] < x0) x0 = q[0]; if (q[0] > x1) x1 = q[0]; if (q[1] < y0) y0 = q[1]; if (q[1] > y1) y1 = q[1]; if (q[2] < z0) z0 = q[2]; if (q[2] > z1) z1 = q[2]; } tally.triangles++;
        const i0 = Math.floor(x0 / S), i1 = Math.floor(x1 / S), j0 = Math.floor(z0 / S), j1 = Math.floor(z1 / S), ask = (L) => { if (L) for (const q of L) { if (x0 > q.hi[0] || x1 < q.lo[0] || y0 > q.hi[1] || y1 < q.lo[1] || z0 > q.hi[2] || z1 < q.lo[2]) continue; const poly = cut([v[0].slice(), v[1].slice(), v[2].slice()], q); if (!poly) continue; let h = q.hits.get(who); if (!h) q.hits.set(who, h = { o, lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9], t: 0 }); h.t++; for (const r of poly) for (let c = 0; c < 3; c++) { if (r[c] < h.lo[c]) h.lo[c] = r[c]; if (r[c] > h.hi[c]) h.hi[c] = r[c]; } } };
        if ((i1 - i0 + 1) * (j1 - j0 + 1) > 200) ask(boxes); else for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) ask(cells.get(a * 100003 + b)); } };
    if (boxes.length) { const list = []; C.scene.traverse((o) => { if (o.isMesh && o.geometry && o.geometry.attributes && live(o)) list.push(o); }); const M = new T.Matrix4(), I = new T.Matrix4();
    for (let i = 0; i < list.length; i++) { const o = list[i], m = mat(o); if (!m || (m.transparent && m.opacity < 0.9) || o.isSkinnedMesh || moves(o) || m.visible === false) continue; if (o.isInstancedMesh) { if (LIVEPOOL.test(o.name + " " + (m.name || ""))) continue; if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const bs = o.geometry.boundingSphere, c = new T.Vector3(); for (let j = 0; j < o.count; j++) { o.getMatrixAt(j, I); M.multiplyMatrices(o.matrixWorld, I); c.copy(bs.center).applyMatrix4(M); const r = bs.radius * M.getMaxScaleOnAxis(); if (!(r > 0.02)) continue; let near = false; for (let a = Math.floor((c.x - r) / S); a <= Math.floor((c.x + r) / S) && !near; a++) for (let b = Math.floor((c.z - r) / S); b <= Math.floor((c.z + r) / S) && !near; b++) if (cells.has(a * 100003 + b)) near = true; if (near) one(o, M, o.uuid + ":" + j); } } else { const g = o.geometry; if (!g.boundingSphere) { try { g.computeBoundingSphere(); } catch (e) {} } const bs = g.boundingSphere; if (bs) { ball.copy(bs.center).applyMatrix4(o.matrixWorld); if (!nearBox(ball.x, ball.z, bs.radius * o.matrixWorld.getMaxScaleOnAxis())) continue; } one(o, o.matrixWorld, o.uuid); } if (performance.now() - t0 > 12000) { await sleep(0); t0 = performance.now(); } }
    tally.meshes += list.length; }
    const dim = (h) => [0, 1, 2].map((c) => f1(h.hi[c] - h.lo[c])).join("x"), size = (h) => Math.max(h.hi[0] - h.lo[0], h.hi[2] - h.lo[2]);
    // (a solid nobody signed: its place, height and what is written on it)
    const label = (c) => (c.ref ? nameOf(c.ref) : c.tag || "a solid") + " " + f1(c.maxX - c.minX) + "x" + (c.y1 == null ? "any height" : f1(c.y1 - (c.y0 || 0))) + "x" + f1(c.maxZ - c.minZ) + (c.ref && nameOf(c.ref) !== "Group" ? "" : " [" + Object.keys(c).filter((k) => !/^(minX|maxX|minZ|maxZ|y0|y1|ref)$/.test(k)).map((k) => k + (typeof c[k] === "string" || typeof c[k] === "number" || typeof c[k] === "boolean" ? "=" + c[k] : "")).join(" ").slice(0, 160) + "] at " + f1((c.minX + c.maxX) / 2) + "," + f1((c.minZ + c.maxZ) / 2));
    for (const q of boxes) {
      for (const c of q.solid) solidL.push({ what: q.side, name: label(c), in: q.b.name || q.b.style || "", at: q.at });
      for (const h of q.hits.values()) if (size(h) > 0.06 && h.hi[1] - h.lo[1] > 0.02) drawnL.push({ what: q.side, name: nameOf(h.o) + " " + dim(h) + (q.solid.length ? " (and solid)" : ""), in: q.b.name || q.b.style || "", at: q.at }); }
    for (const c of C.cityCars || []) { const p = c && c.pos; if (!p || c.v > 0.2) continue; for (const q of boxes) if (q.side === "outside" && Math.abs((q.lo[0] + q.hi[0]) / 2 - p.x) < 2.2 && Math.abs((q.lo[2] + q.hi[2]) / 2 - p.z) < 2.2 && Math.abs(q.lo[1] - (p.y || 0)) < 1.5) { cars.push({ name: (c.model && c.model.name) || c.kind || "car", at: q.at, car: f1(p.x) + "," + f1(p.z) }); break; } }
    for (const b of fitted) { try { C.fitoutRebuild(b); } catch (e) {} }
    towns.push({ name: town.name, shells: shells.length, doors: tally.doors - before[3], solid: solidL.length - before[0], drawn: drawnL.length - before[1], nothing: nothing.length - before[2], s: f1((performance.now() - t1) / 1000) }); await sleep(0);
    } } finally { window.requestAnimationFrame = raf; if (cb) raf.call(window, cb); if (FT) C.player.pos.copy(P0); }
    const L = group(solidL, (q) => q.what + q.name.replace(/ at .*/, "") + q.in), D = group(drawnL, (q) => q.what + q.name), Z = group(nothing, (q) => q.what + q.name);
    return JSON.stringify(Object.assign(out, { asked: tally, towns, seconds: f1((performance.now() - T0) / 1000), solid: solidL.length, solids: L.slice(0, 70), drawn: drawnL.length, drawns: D.slice(0, 90), cars, nothing: nothing.length, nothings: Z.slice(0, 30) }));
  }

  if (scene === "signs") {
    const cv = document.createElement("canvas"); cv.width = cv.height = 24; const g = cv.getContext("2d", { willReadFrequently: true }), known = new Map(), flat = [], none = [], twice = [], spots = new Map(); let asked = 0; const c = new T.Vector3(), n = new T.Vector3(); let t0 = performance.now();
    const blank = (t) => { if (known.has(t)) return known.get(t); let r = null; try { const im = t.image; if (im && im.width > 2 && im.height > 2 && (im instanceof HTMLCanvasElement || im instanceof HTMLImageElement || (window.ImageBitmap && im instanceof ImageBitmap))) { g.clearRect(0, 0, 24, 24); g.drawImage(im, 0, 0, 24, 24); const a = g.getImageData(0, 0, 24, 24).data; let lo = [255, 255, 255, 255], hi = [0, 0, 0, 0]; for (let i = 0; i < a.length; i++) { const k = i & 3; if (a[i] < lo[k]) lo[k] = a[i]; if (a[i] > hi[k]) hi[k] = a[i]; } r = hi[3] === 0 ? "empty" : Math.max(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2], hi[3] - lo[3]) < 8 ? "one flat colour" : null; } } catch (e) {} known.set(t, r); return r; };
    const L = []; C.scene.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.geometry && o.geometry.attributes && live(o) && !moves(o)) L.push(o); });
    for (const o of L) { const m = mat(o); if (!m) continue; const called = /sign|board|poster|menu|placard|plaque|banner|billboard/i.test(o.name + " " + (m.name || "") + " " + ((m.map && m.map.name) || "")), gb = o.geometry; if (!gb.boundingSphere) { try { gb.computeBoundingSphere(); } catch (e) { continue; } } if (!gb.boundingSphere) continue; c.copy(gb.boundingSphere.center).applyMatrix4(o.matrixWorld); const at = f1(c.x) + "," + f1(c.y) + "," + f1(c.z);
      if (m.map) { asked++; const b = blank(m.map); if (b && (called || (m.map.isCanvasTexture && gb.type === "PlaneGeometry"))) flat.push({ what: b, name: nameOf(o) + (m.map.name ? " [" + m.map.name + "]" : "") + " " + f1((gb.parameters && gb.parameters.width) || 0) + "x" + f1((gb.parameters && gb.parameters.height) || 0) + ", picture " + m.map.image.width + "x" + m.map.image.height + ", " + Object.keys(o.userData || {}).concat(Object.keys((o.parent && o.parent.userData) || {})).join(" ").slice(0, 120), at }); if (gb.type === "PlaneGeometry" && m.map.isCanvasTexture) { n.set(0, 0, 1).transformDirection(o.matrixWorld); const k = m.map.uuid + "|" + Math.round(n.x * 2) + Math.round(n.y * 2) + Math.round(n.z * 2), S0 = spots.get(k) || []; if (S0.some((q) => q.distanceTo(c) < 0.8)) twice.push({ what: "the same picture twice", name: nameOf(o) + (m.map.name ? " [" + m.map.name + "]" : ""), at }); S0.push(c.clone()); spots.set(k, S0); } }
      else if (called && !(gb.attributes.color && m.vertexColors)) none.push({ what: "called a sign, no picture", name: nameOf(o), at });
      if (performance.now() - t0 > 8000) { await sleep(0); t0 = performance.now(); } }
    const key = (q) => q.what + q.name; return JSON.stringify(Object.assign(out, { asked, meshes: L.length, flat: group(flat, key).slice(0, 60), twice: group(twice, key).slice(0, 40), noPicture: group(none, key).slice(0, 60) }));
  }

  if (scene === "lamps") {
    if (C.dayPhase) C.dayPhase(0.75); for (let i = 0; i < 90; i++) { C.dayPhase(0.75); C.stepSim(1 / 30); if (i % 10 === 9) await sleep(0); } const by = new Map(), c = new T.Vector3(); let asked = 0, lit = 0;
    C.scene.traverse((o) => { if (!o.isMesh || !o.geometry || !live(o) || moves(o)) return; const m = mat(o); if (!m) return; if (!/lamp|lantern|bulb|\blights?\b|glow|\blit\b|luminaire|sconce|neon/i.test((o.name || "") + " " + (m.name || ""))) return; if (/-post\b|clamp|mast-lum|lampbox|lift-lanterns/i.test(o.name)) return;      // (a post and a mast arm hold the lens, which is a piece of its own; a hall lantern is lit while its lift runs)
      asked++; const E = m.emissive, on = m.isMeshBasicMaterial || m.isShaderMaterial || m.isPointsMaterial || m.isSpriteMaterial ? 1 : E ? Math.max(E.r, E.g, E.b) * (m.emissiveIntensity == null ? 1 : m.emissiveIntensity) : 0; if (on > 0.12 || m.onBeforeCompile !== T.Material.prototype.onBeforeCompile) { lit++; return; } const bs = o.geometry.boundingSphere; if (bs) c.copy(bs.center).applyMatrix4(o.matrixWorld); else c.setFromMatrixPosition(o.matrixWorld); const k = nameOf(o), e = by.get(k), at = f1(c.x) + "," + f1(c.y) + "," + f1(c.z); if (e) { e.n++; if (e.at.length < 6) e.at.push(at); } else by.set(k, { n: 1, name: k, light: Math.round(on * 100) / 100, at: [at] }); });
    return JSON.stringify(Object.assign(out, { asked, lit, phase: C.dayPhase ? f1(C.dayPhase() * 100) / 100 : null, dark: [...by.values()].sort((a, b) => b.n - a.n).slice(0, 80) }));
  }
  return JSON.stringify(Object.assign(out, { error: "no such scene" }));
})()
