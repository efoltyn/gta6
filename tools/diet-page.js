/* tools/diet-page.js: DOES A PHONE'S DRAW PACKING (core/drawpack.js) SHOW THE
   RIGHT PIECES WHEN THINGS BREAK, AND WHAT DOES A NEW STREET COST? In the page.

   One expression that returns JSON (await it). With scenes.mjs, twice, once
   packed and once not, and the two sets of JSON side by side:

     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --file tools/diet-page.js --var __diet \
          --params "device=phone&cfg_DRAW_PACK=1" --scenes enter,rockets      (then, if wanted: tower,car,rebuilt)
     node ... --params "device=phone&cfg_DRAW_PACK=0" ...

     window.__diet = "enter"     ten seconds from the moment he is put down at 28,-700 and walks up the street.
                                 "enter_X_Z_DX_DZ": another street, looking along DX,DZ. Run it FIRST: a street is new once
                     "rockets"   a building near there: two of a man's rockets into its wall, then two of a helicopter's, the same places every time
                     "tower"     a tall one brought down
                     "car"       a saloon through a shop window at 60 km/h
                     "rebuilt"   all of it put back

   Time is stepped, not waited for: each scene is over in seconds.

   What comes back:
     holes     what the two rockets opened: the wall, where on it, how wide (`pictureHoles`: as `picture`, at that moment)
     gone      the pieces the building has lost to the helicopter's, by name: the same list with and without packing
     wrong     pieces that are gone and still drawn, or stand and are not: must be empty
     foreign   triangles taken out for this building that are not in it: must be 0
     stillDrawn  triangles taken out for it that the renderer still gets: must be 0 (for "car": broken panes still in their pool)
     strangers triangles missing from a merged tile that nobody took out: must be 0
     picture   (packed only) this very moment drawn both ways: `patches`, places of 8 px where the two pictures
               differ, must be empty (a bar thinner than half a pixel is left out on purpose: that is `pixels`).
               `noise` is the packed picture taken twice; `culprits`: which kind of thing the difference
               goes away with when it alone is drawn whole
     pictures  (packed only) the two frames that were compared and the packed one with the places marked, as
               jpeg data URLs: `holes` after the first two rockets, `end` after all of it
     errors    everything the console was told, with where it came from; `nulls` those that read something off nothing
   and for "enter", by the first second, seconds 1 to 3, and 3 to 10: ms of step, draw (with the GPU waited for) and
   both, middle, one in ten, worst; and what the packing did in that time.                                        */
(async () => {
  const C = window.CBZ, T = window.THREE, P = C.player, scene = String(window.__diet || "rockets"), was = C.CONFIG.DRAW_PACK, packed = !!was && was !== "0" && !!C.drawPack, out = { scene, packed };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, s) => { for (let i = 0; i < s * 5; i++) { if (f()) return true; await sleep(200); } return !!f(); }, r1 = (v) => Math.round(v * 10) / 10;

  /* once a boot: what the console is told, the camera on a stick, a man who cannot be hurt or wanted */
  if (!window.__dietE) {
    const E = (window.__dietE = new Map()), clean = (s) => String(s).replace(/\?v=[^:)\s]*/g, "").replace(/https?:\/\/[^/]*\//g, ""), told = (a) => { const e = a.find((x) => x && x.stack), k = clean(a.map((x) => (x && x.stack ? x.message : typeof x === "string" ? x : "")).join(" ")).slice(0, 200), q = E.get(k); if (q) q.n++; else E.set(k, { n: 1, at: e ? clean(e.stack).split("\n").slice(1, 7).map((l) => l.trim()).join(" < ") : "", scene: window.__diet }); };
    const err = console.error; console.error = function () { told([].slice.call(arguments)); return err.apply(console, arguments); };
    window.addEventListener("error", (e) => told([e.error || e.message])); window.addEventListener("unhandledrejection", (e) => told([e.reason || "rejected"]));
    window.__dietCam = null; for (const at of [94.5, 999.89]) C.onAlways(at, () => { P.hp = P.maxHp || 100; if (C.game) C.game.wanted = 0; const q = window.__dietCam; if (q && C.camera) { C.camera.position.set(q.eye[0], q.eye[1], q.eye[2]); C.camera.lookAt(q.at[0], q.at[1], q.at[2]); C.camera.updateMatrixWorld(true); } });
  }
  if (!await until(() => C.bootComplete && C.game && C.game.state === "playing" && C.city && C.city.arena, 120)) return JSON.stringify(Object.assign(out, { error: "never started" }));
  if (C.dayPhase) C.dayPhase(0.22);
  // the page's own loop, stopped and let go again; and time, stepped by hand: thirty steps a second, a picture every tenth
  const halt = () => { const raf = window.requestAnimationFrame; let cb = null; window.requestAnimationFrame = (f) => { cb = f; return 0; }; return () => { window.requestAnimationFrame = raf; if (cb) raf.call(window, cb); }; };
  const step = async (s, f) => { for (let i = 0; i < s * 30; i++) { C.hitstop = C.slowmo = 0; C.stepSim(1 / 30); if (i % 10 === 9) { C.renderer.render(C.scene, C.camera); await sleep(0); if (f && f()) return true; } } return !!(f && f()); };
  const R = C.renderer, gl = R.getContext(), floor = (x, z) => (C.floorAt ? +C.floorAt(x, z, 3) || 0 : 0), HOME = [28, -700];
  const stand = (x, z) => { P._aircraft = null; P.driving = false; P.pos.x = x; P.pos.z = z; P.pos.y = floor(x, z) + 0.02; P.vy = 0; };
  const view = (ex, ey, ez, ax, ay, az) => { window.__dietCam = { eye: [ex, ey, ez], at: [ax, ay, az] }; };
  const told = () => { const L = [...window.__dietE].map(([k, q]) => ({ what: k, n: q.n, at: q.at, scene: q.scene })); out.nulls = L.filter((q) => /of (null|undefined)|is not (a function|defined|iterable)|(null|undefined) is not/.test(q.what)); out.errors = L.filter((q) => out.nulls.indexOf(q) < 0).slice(0, 8); };

  /* ---- what a new street costs ---------------------------------------------- */
  if (/^enter/.test(scene)) {
    const [x, z, dx, dz] = scene.split("_").slice(1).map(Number).concat([NaN, NaN, NaN, NaN]).slice(0, 4).map((v, i) => (isFinite(v) ? v : [HOME[0], HOME[1], 1, 0][i]));
    out.from = [Math.round(P.pos.x), Math.round(P.pos.z)]; const go = halt(); await sleep(60); const px = new Uint8Array(4), st = [], dr = [], did = []; let last = C.drawPack ? C.drawPack.stats() : null;
    for (let f = 0; f < 300; f++) {
      const X = x + dx * f * 0.1, Z = z + dz * f * 0.1; stand(X, Z); view(X, P.pos.y + 1.65, Z, X + dx * 20, P.pos.y + 1.2, Z + dz * 20); C.hitstop = C.slowmo = 0;
      const a = performance.now(); C.stepSim(1 / 30); const b = performance.now(); R.render(C.scene, C.camera); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const c = performance.now();
      st.push(b - a); dr.push(c - b); if (C.drawPack) { const s = C.drawPack.stats(); did.push([s.buildMs - last.buildMs, s.built - last.built, s.waited, s.waiting, s.bytes]); last = s; }
      if (f % 15 === 14) await sleep(0);      // (what loads in the background gets its turn)
    }
    const q = (v, p) => r1(v.slice().sort((m, n) => m - n)[Math.floor((v.length - 1) * p)]), of = (v) => [q(v, 0.5), q(v, 0.9), q(v, 1)], win = (a, b) => { const D = did.slice(a, b), sum = (i) => D.reduce((n, d) => n + d[i], 0), both = st.slice(a, b).map((v, i) => v + dr[a + i]); return { step: of(st.slice(a, b)), draw: of(dr.slice(a, b)), both: of(both), over50: both.filter((v) => v > 50).length, dividing: D.length ? { ms: r1(sum(0)), worst: r1(Math.max.apply(null, D.map((d) => d[0]))), built: sum(1), stillWaiting: D[D.length - 1][2] + D[D.length - 1][3], sentKB: Math.round(sum(4) / 1024 / (b - a)) } : null }; };
    R.info.autoReset = false; R.info.reset(); R.render(C.scene, C.camera); out.draws = R.info.render.calls; out.triangles = R.info.render.triangles; R.info.autoReset = true;
    out.first = win(0, 30); out.to3 = win(30, 90); out.to10 = win(90, 300); go(); told(); return JSON.stringify(out);
  }

  /* ---- what is drawn of a merged tile ---------------------------------------- */
  // an attribute's numbers as the GPU has them, or will have: the packing's kept index, the game's array, else read back
  const K = self.__cbzGLAttr && self.__cbzGLAttr.get(gl), read = (a) => { if (!a) return null; if (a._cbzPkIndex) return a._cbzPkArr; const v = a._cbzGO ? a._cbzArr : a.array; if (v) return v; const b = K && K.get(a); if (!b || !b.buffer) return null; const Y = { 5126: Float32Array, 5125: Uint32Array, 5123: Uint16Array, 5122: Int16Array, 5121: Uint8Array, 5120: Int8Array }[b.type]; if (!Y) return null; const d = new Y(a.count * a.itemSize); gl.bindBuffer(gl.COPY_READ_BUFFER, b.buffer); gl.getBufferSubData(gl.COPY_READ_BUFFER, 0, d); gl.bindBuffer(gl.COPY_READ_BUFFER, null); return d; };
  const tiles = (x, z, r) => { const L = [], s = new T.Vector3(); C.scene.traverse((o) => { const g = o.isMesh && !o.isInstancedMesh && o.geometry; if (!g || !g._evictable || !g.index || !g.boundingSphere || !g.attributes.position) return; s.copy(g.boundingSphere.center).applyMatrix4(o.matrixWorld); if (Math.hypot(s.x - x, s.z - z) < r + g.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis()) L.push(o); }); return L; };
  const out3 = (I, k) => I[k] === I[k + 1] && I[k] === I[k + 2];
  // the tiles round a place as they are now, to hold the broken ones against
  const keep = (x, z, r) => { const M = window.__dietKept || (window.__dietKept = new Map()); for (const o of tiles(x, z, r)) if (!M.has(o)) { const I = read(o.geometry.index); if (I) M.set(o, { ix: o.geometry.index, I: I.slice() }); } return M.size; };
  const structs = () => (C.collapse._structs || []).filter((S) => !S.disposed), nameOf = (c) => (c.kind ? "floor " + c.ix + "." + c.iz : "wall " + ["-z", "+z", "-x", "+x"][c.f] + " " + c.j) + " storey " + c.s;
  function pieces(S) {
    const I = new Map(), idx = (m) => { if (!I.has(m)) I.set(m, read(m.geometry.index)); return I.get(m); }, pos = new Map(), at = (m) => { if (!pos.has(m)) { const p = m.geometry.attributes.position, a = read(p); pos.set(m, a && { a, n: p.itemSize, q: p.normalized && !(a instanceof Float32Array) ? 1 / (a instanceof Int16Array ? 32767 : a instanceof Uint16Array ? 65535 : a instanceof Int8Array ? 127 : 255) : 1, e: m.matrixWorld.elements }); } return pos.get(m); };
    const r = { building: S.key, storeys: S.ns, pieces: S.chunks.filter((c) => c.mass > 0).length, gone: S.chunks.filter((c) => c.mass > 0 && !c.standing).map(nameOf), wrong: [], foreign: 0, takenOut: 0, stillDrawn: 0, unread: 0 };
    for (const c of S.chunks) if (c.lr) { let bad = 0; for (let k = 0; k < c.lr.length; k += 3) { const L = c.lr[k], X = idx(L.mesh); if (!X) { r.unread++; continue; } for (let t = c.lr[k + 1]; t + 2 < c.lr[k + 2]; t += 3) if (!out3(L.orig, t - L.ia) && out3(X, t) !== !!c.lHid) bad++; } if (bad) r.wrong.push(nameOf(c) + (c.lHid ? " drawn: " : " missing: ") + bad); }
    const reach = Math.hypot(S.hw, S.hd) + 3;
    for (let k = 0; k < S.triHid.length; k += 3) { const L = S.triHid[k], p = at(L.mesh), X = idx(L.mesh); if (!p || !X) { r.unread++; continue; } for (let t = S.triHid[k + 1]; t + 2 < S.triHid[k + 2]; t += 3) { const v = L.orig[t - L.ia] * p.n, x = p.a[v] * p.q, y = p.a[v + 1] * p.q, z = p.a[v + 2] * p.q, e = p.e; r.takenOut++; if (!out3(X, t)) r.stillDrawn++; if (x === 0 && y === 0 && z === 0) continue; if (Math.hypot(e[0] * x + e[4] * y + e[8] * z + e[12] - S.ox, e[2] * x + e[6] * y + e[10] * z + e[14] - S.oz) > reach) r.foreign++; } }
    try { const a = C.collapse.liveAudit(S); if (a) r.audit = { out: a.dead, gone: a.gone, up: a.up, outside: a.read.outside, unread: a.unread }; } catch (e) { r.audit = String(e.message || e); }
    r.wrong = r.wrong.slice(0, 40); return r;
  }
  function strangers() {
    const took = new Map(); for (const S of structs()) for (let k = 0; k < S.triHid.length; k += 3) { const m = S.triHid[k].mesh; if (!took.has(m)) took.set(m, []); took.get(m).push([S.triHid[k + 1], S.triHid[k + 2]]); }
    let n = 0, looked = 0; const who = []; (window.__dietKept || new Map()).forEach((was, o) => { if (o.geometry.index !== was.ix) return; const I = read(was.ix); if (!I) return; looked++; const L = took.get(o) || []; let m = 0; for (let t = 0; t + 2 < I.length; t += 3) if ((I[t] !== was.I[t] || I[t + 1] !== was.I[t + 1] || I[t + 2] !== was.I[t + 2]) && !L.some((q) => t >= q[0] && t < q[1])) m++; if (m) { n += m; who.push(o.name + ": " + m); } });
    return { n, looked, who: who.slice(0, 8) };
  }

  /* ---- the same moment, both ways -------------------------------------------- */
  function both(name) {
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, shot = () => { C.renderFrame(); const a = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; };
    {
      for (let i = 0; i < 600; i++) { C.renderFrame(); const s = C.drawPack.stats(); if (i > 2 && !s.waiting && !s.waited) break; }
      const A = shot(), s = C.drawPack.stats(); C.CONFIG.DRAW_PACK = false; let B; try { C.renderFrame(); B = shot(); } finally { C.CONFIG.DRAW_PACK = was; } const A2 = shot();
      const d = Math.round(w / innerWidth) || 1, cell = 8 * d, nx = Math.ceil(w / cell), diff = (p, q) => { const n = new Uint16Array(nx * Math.ceil(h / cell)); let k = 0; for (let i = 0, y = 0; y < h; y++) for (let x = 0; x < w; x++, i += 4) if (Math.abs(p[i] - q[i]) > 24 || Math.abs(p[i + 1] - q[i + 1]) > 24 || Math.abs(p[i + 2] - q[i + 2]) > 24) { k++; n[Math.floor(y / cell) * nx + Math.floor(x / cell)]++; } const L = []; n.forEach((v, i) => { if (v > cell * cell * 0.4) L.push([(i % nx) * 8, Math.round((h - (Math.floor(i / nx) + 1) * cell) / d), Math.round(v / cell / cell * 100)]); }); return { k, L }; };
      const D = diff(A, B), N = diff(A, A2), r = { pixels: D.k, of: w * h, patches: D.L.length, where: D.L.slice(0, 24), noise: N.k, sent: Math.round(s.sent), whole: Math.round(s.whole), lookedAt: [w, h], scale: d };
      // the two frames themselves, and the packed one with the places marked
      const draw = (p, mark) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"), I = x.createImageData(w, h); for (let y = 0; y < h; y++) I.data.set(p.subarray((h - 1 - y) * w * 4, (h - y) * w * 4), y * w * 4); for (let i = 3; i < I.data.length; i += 4) I.data[i] = 255; x.putImageData(I, 0, 0); if (mark) { x.strokeStyle = "#ff00ff"; x.lineWidth = Math.max(1, d); for (const q of D.L) x.strokeRect(q[0] * d, q[1] * d, 8 * d, 8 * d); } return c.toDataURL("image/jpeg", 0.8); };
      (out.pictures || (out.pictures = {}))[name] = { packed: draw(A), whole: draw(B), marked: draw(A, true) };
      // whose is it? each kind of thing drawn whole in its turn, the rest packed: what it takes away of the difference
      if (D.L.length) {
        const key = (o) => (o.name || (o.parent && o.parent.name) || o.type) + (o.isInstancedMesh ? " (pool)" : "") + " " + ((o.material && (o.material.name || o.material.type)) || "") + (o.material && o.material.transparent ? " see-through" : "") + (o.material && o.material.color ? " #" + o.material.color.getHexString() : ""), kinds = new Map();
        C.drawPack.leave = (o) => { const k = key(o); kinds.set(k, (kinds.get(k) || 0) + 1); return false; }; C.renderFrame(); C.renderFrame(); const T1 = performance.now(), gain = [];
        for (const [k, n] of kinds) { if (performance.now() - T1 > 9000) { r.culpritsCut = kinds.size - gain.length; break; } C.drawPack.leave = (o) => key(o) === k; const q = diff(shot(), B); gain.push([k, n, D.L.length - q.L.length, D.k - q.k]); }
        C.drawPack.leave = null; r.culprits = gain.filter((q) => q[2] > 0 || q[3] > 40).sort((p, q) => q[3] - p[3]).slice(0, 12).map((q) => q[0] + " x" + q[1] + ": " + q[2] + " places, " + q[3] + " pixels"); r.kinds = kinds.size;
      }
      return r;
    }
  }
  const T0 = performance.now(), go = halt();
  const finish = async (S) => { if (S) Object.assign(out, pieces(S)); out.strangers = strangers(); if (packed) out.picture = both("end"); told(); out.seconds = r1((performance.now() - T0) / 1000); go(); return JSON.stringify(out); };

  /* ---- the building ----------------------------------------------------------- */
  const col = [], solid = (x, z, r) => (C.queryCollidersNear ? C.queryCollidersNear(x, z, r, col) || col : []).some((c) => c.minX != null && x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ && !(c.y0 > 2.4) && !(c.y1 < 0.5));
  const used = window.__dietUsed || (window.__dietUsed = new Set());
  function pick(lo, hi, reach, back) {
    const L = (C.city.arena.lots || []).filter((l) => { const b = l.building; return b && b.group && b.storeys >= lo && b.storeys <= hi && b.w && b.d && !b._tornDown && !used.has(b) && Math.hypot(l.cx - HOME[0], l.cz - HOME[1]) < reach; }).sort((a, b) => Math.hypot(a.cx - HOME[0], a.cz - HOME[1]) - Math.hypot(b.cx - HOME[0], b.cz - HOME[1]));
    for (const l of L) { const b = l.building; for (const [nx, nz] of [[b.door && b.door.nx, b.door && b.door.nz], [0, 1], [0, -1], [1, 0], [-1, 0]]) { if (!(Math.abs(nx) + Math.abs(nz) === 1)) continue; const h = nx ? b.w / 2 : b.d / 2; let free = true; for (let q = 4; q <= back && free; q += 4) free = !solid(l.cx + nx * (h + q), l.cz + nz * (h + q), 1); if (free) { used.add(b); return { b, x: l.cx, z: l.cz, nx, nz, h, top: b.h || b.storeys * 3.2, base: floor(l.cx + nx * (h + 4), l.cz + nz * (h + 4)) }; } } }
    return null;
  }
  const near = async (x, z) => { if (Math.hypot(P.pos.x - x, P.pos.z - z) > 60) { stand(x, z); await step(4); } stand(x, z); await step(0.5); };
  const quiet = async (S) => { await step(8, () => S().length && S().every((q) => !q.gen && !q.pending.length && (q.ready || q.failed))); await step(9, () => !C.collapse.active() && !(C.collapse._bodies || []).length); await step(0.5); };

  if (scene === "rockets") {
    await near(HOME[0], HOME[1]); const B = pick(5, 16, 150, 20); if (!B) return go(), JSON.stringify(Object.assign(out, { error: "no building" }));
    const back = 22, sx = B.x + B.nx * (B.h + back), sz = B.z + B.nz * (B.h + back), fh = B.top / B.b.storeys; stand(sx, sz); view(sx, B.base + 3, sz, B.x + B.nx * B.h, B.base + fh * 2.6, B.z + B.nz * B.h); await step(0.7);
    out.tiles = keep(B.x, B.z, 40); out.at = [B.x, B.z, B.b.storeys, B.nx, B.nz].map(r1);
    // the game's own call for a warhead that has arrived, at the wall. A man's rocket opens a hole in the
    // wall it strikes (city/fracture.js keeps the list); a helicopter's takes pieces out of the building (city/collapse.js)
    const fire = (kind, u, s) => C.detonate(B.x + B.nx * (B.h + 0.12) + B.nz * u, B.base + fh * s, B.z + B.nz * (B.h + 0.12) + B.nx * u, kind, { byPlayer: true, kind, dirx: -B.nx, dirz: -B.nz, dir: new T.Vector3(-B.nx, 0, -B.nz), surfNormal: new T.Vector3(B.nx, 0, B.nz) });
    const holes = () => (C.cityFracture && C.cityFracture.serialize ? C.cityFracture.serialize().h : []).map((h) => ["-z", "+z", "-x", "+x"][h.face] + " " + r1(h.u) + "," + r1(h.v) + " r " + r1(h.r)), had = new Set(holes());
    for (const [u, s] of [[-2.5, 1.5], [3, 3.5]]) { fire("rpg", u, s); await step(1); }
    await step(1.5); out.holes = holes().filter((h) => !had.has(h)); if (packed) out.pictureHoles = both("holes");
    for (const [u, s] of [[-6, 2.5], [6.5, 1.5]]) { fire("hydra", u, s); await step(1); }
    await quiet(structs); stand(sx, sz); await step(0.7); const S = structs().find((q) => Math.hypot(q.ox - B.x, q.oz - B.z) < 4);
    if (!S || !(S.chunks || []).some((c) => !c.standing)) { const X = B.x + B.nx * (B.h + 0.12), Z = B.z + B.nz * (B.h + 0.12), l = C.structure && C.structure.lotAt ? C.structure.lotAt(X, Z, 0.85) : null; out.error = "no piece came away"; out.why = { row: C.impact && C.impact.row && C.impact.row("hydra"), lot: l ? [r1(l.cx), r1(l.cz), l.kind, l.building.storeys, (l.building.colliders || []).length] : null, box: [B.b.ox, B.b.oz, B.b.w, B.b.d].map(r1), struct: S ? { ready: S.ready, failed: S.failed, pending: S.pending.length, swapped: S.swapped } : null, structs: structs().map((q) => q.key), asked: !!(C.structure && C.structure.impactSurface && C.structure.impactSurface(X, B.base + fh * 2.5, Z, 8, {})) }; }
    return finish(S);
  }
  if (scene === "tower") {
    await near(HOME[0], HOME[1]); const B = pick(14, 48, 320, 24); if (!B) return go(), JSON.stringify(Object.assign(out, { error: "no tower" }));
    const back = Math.min(95, 24 + B.top * 0.9), sx = B.x + B.nx * (B.h + back), sz = B.z + B.nz * (B.h + back); await near(sx, sz); view(sx, B.base + 9, sz, B.x, B.base + B.top * 0.42, B.z); await step(0.7);
    out.tiles = keep(B.x, B.z, 60); out.at = [B.x, B.z, B.b.storeys, B.nx, B.nz].map(r1);
    C.collapse.damage(B.b, { x: B.x, y: B.base + 4, z: B.z }, Math.max(B.b.w, B.b.d) * 0.7, 1, { x: B.nx, y: 0, z: B.nz }, { frac: true });
    out.fell = await step(6, () => C.collapse.active() > 0); await quiet(structs); await step(1); const S = structs().find((q) => Math.hypot(q.ox - B.x, q.oz - B.z) < 4); if (!S) out.note = "nothing of it is kept"; return finish(S);
  }
  if (scene === "car") {
    await near(HOME[0], HOME[1]); const G = C.cityGlassRecs || [], bld = (g) => (C.city.arena.lots || []).find((l) => l.building && l.building.w && Math.abs(g.x - l.cx) < l.building.w / 2 + 1.2 && Math.abs(g.z - l.cz) < l.building.d / 2 + 1.2);
    let hit = null; for (const g of G.map((g, i) => ({ g, i })).filter(({ g }) => !g.shattered && !g.yaw && g.hh > 0.7 && Math.max(g.hw, g.hd) > 0.8 && g.y < floor(g.x, g.z) + 3 && Math.hypot(g.x - HOME[0], g.z - HOME[1]) < 170).sort((a, b) => Math.hypot(a.g.x - HOME[0], a.g.z - HOME[1]) - Math.hypot(b.g.x - HOME[0], b.g.z - HOME[1]))) {
      const l = bld(g.g); if (!l || used.has(l.building)) continue; const along = g.g.hw < g.g.hd, nx = along ? Math.sign(g.g.x - l.cx) : 0, nz = along ? 0 : Math.sign(g.g.z - l.cz); if (Math.abs((along ? g.g.x - l.cx : g.g.z - l.cz)) < (along ? l.building.w : l.building.d) / 2 - 1.2) continue;
      let free = true; for (let q = 2.2; q <= 17 && free; q += 1.5) free = !solid(g.g.x + nx * q, g.g.z + nz * q, 1.15) && !(C.cityCars || []).some((c) => c.pos && Math.hypot(c.pos.x - g.g.x - nx * q, c.pos.z - g.g.z - nz * q) < 3.4); if (free) { hit = Object.assign(g, { nx, nz, l }); break; } }
    if (!hit) return go(), JSON.stringify(Object.assign(out, { error: "no shop window with a clear run at it" }));
    const { g, nx, nz } = hit, y = floor(g.x + nx * 4, g.z + nz * 4), sx = g.x + nx * 11 + nz * 7, sz = g.z + nz * 11 + nx * 7; used.add(hit.l.building); stand(sx, sz); view(sx, y + 2, sz, g.x, y + 1.3, g.z); await step(0.7);
    out.at = [g.x, g.z, nx, nz].map(r1); out.tiles = keep(g.x, g.z, 30); const round = (q) => Math.hypot(q.x - g.x, q.z - g.z) < 16, before = new Set(G.filter((q) => round(q) && q.shattered));
    const car = C.cityAddParkedCar(g.x + nx * 14, g.z + nz * 14, Math.atan2(-nx, -nz), { modelName: "Bison Vista" }); if (!car) return go(), JSON.stringify(Object.assign(out, { error: "no car" }));
    if (C.cityWakeCar) C.cityWakeCar(car); Object.assign(car, { ai: false, vx: -nx * 16.7, vz: -nz * 16.7, v: 16.7, _runaway: true, wreckT: 9 }); await step(3);
    out.gone = G.map((q, i) => (round(q) && q.shattered && !before.has(q) ? "pane " + i + " at " + r1(q.x) + "," + r1(q.y) + "," + r1(q.z) : null)).filter(Boolean); out.car = [r1((car.pos.x - g.x) * -nx + (car.pos.z - g.z) * -nz), "m past the glass"]; out.holes = C.cityFracture && C.cityFracture.liveCount ? C.cityFracture.liveCount() : null;
    out.stillDrawn = G.filter((q) => round(q) && q.shattered && q.pool && q.inst >= 0).filter((q) => { const a = q.pool.instanceMatrix && q.pool.instanceMatrix.array, o = q.inst * 16; return a && Math.hypot(a[o], a[o + 1], a[o + 2]) > 1e-3; }).length;
    return finish(null);
  }
  if (scene === "rebuilt") {
    C.collapse.reset(); if (C.cityGlassReset) C.cityGlassReset(); await step(1); let n = 0; const who = []; (window.__dietKept || new Map()).forEach((was, o) => { if (o.geometry.index !== was.ix) return; const I = read(was.ix); if (!I) return; let m = 0; for (let t = 0; t < I.length; t++) if (I[t] !== was.I[t]) m++; if (m) { n += m; who.push(o.name + ": " + m); } }); out.notBack = n; out.who = who.slice(0, 8); return finish(null);
  }
  return go(), JSON.stringify(Object.assign(out, { error: "no such scene" }));
})()
