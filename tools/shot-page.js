/* shot-page.js: WHAT A SHOT COSTS, frame by frame, in the real game (its own frames, nothing stepped).

   window.__shot = { at: "rivergate" | "coach" | "downtown" | "here" | [x, z],
                     acts: "leg,chest,head,shotgun,panic",     one after the other; also "fp" (first person from there on)
                     secs: 5,        what is watched after each shot
                     hour: 12, dist: 6 }
   All may be left out. Needs a loaded game and you alive (before PLAY: slow-link.js for a slow driver, if wanted).
   It takes the nearest person (or makes one), stands you dist metres off, aims with the real camera at the leg, the
   chest, the head, and pulls the real trigger (CBZ.fpsFire). panic: ten people round you, one of them shot, then two
   in the air. Returns JSON:
     acts[]: { act, hit: hp before and after, dead,
       ms: the longest frames [ms, how long after the trigger], stood: ms in frames over 50,
       tex / geo / prog: [before, after]     heap: [MB before, MB at the most, MB after]
       gl: { texMB, texN, bufMB, bufN, read: [times, ms], wait: [times, ms] (asked the driver and had to wait), rt }
       big: [ every texture or buffer of 256 KB and more: what, size, KB, who made it ]
       canvas: [ number, MB ], bigCanvas: [...]
       lights: [before, after] kinds and numbers, sun casts; errors }
     errors, lost (the picture was lost), stalled (no frame for 3 s)
     shapes, shapesAfter: [geometries in the scene, MB of them in JS], shapesMore: what came since the start, by name
     index: systems/surfacehit.js's own numbers (entries: how much of the world the shot has written down)
   wait counts what blocks: getProgramParameter / getUniformLocation / readPixels / getBufferSubData / getError / finish. */
(async () => {
  const C = window.CBZ, T = window.THREE, P = C.player, R = C.renderer, O = Object.assign({ at: "rivergate", acts: "leg,chest,head,shotgun,panic", secs: 5, hour: 12, dist: 6 }, window.__shot || {});
  const raf = () => new Promise((r) => requestAnimationFrame(r)), frames = async (k) => { for (let i = 0; i < k; i++) await raf(); }, now = () => performance.now(), out = { acts: [], errors: [], lost: 0 };
  const W = window.__shotW || (window.__shotW = {}); W.errs = out.errors; W.out = out;
  const who = () => String(new Error().stack || "").split("\n").map((l) => { const m = l.match(/(src\/[^:?)]+\.js)(?:\?[^:)]*)?:(\d+)/); return m ? m[1].replace("src/", "") + ":" + m[2] : ""; }).filter((x) => x && x.indexOf("vendor/") < 0).slice(0, 4).join(" < ");
  const zero = () => (W.g = { texB: 0, texN: 0, bufB: 0, bufN: 0, readN: 0, readMs: 0, waitN: 0, waitMs: 0, rt: 0, big: [], cN: 0, cB: 0, bigC: [] });
  if (!W.on) {
    W.on = true; zero(); const gl = R.getContext(), G = () => W.g;
    addEventListener("error", (e) => { if (W.errs.length < 12) W.errs.push(String((e.error && e.error.stack) || e.message).slice(0, 500)); }); addEventListener("unhandledrejection", (e) => { if (W.errs.length < 12) W.errs.push("promise " + String((e.reason && e.reason.stack) || e.reason).slice(0, 400)); });
    const ce0 = console.error; console.error = function () { if (W.errs.length < 12) W.errs.push("console " + Array.from(arguments).map(String).join(" ").slice(0, 400)); return ce0.apply(this, arguments); };
    R.domElement.addEventListener("webglcontextlost", () => { W.out.lost++; });
    const bpp = (f, t) => { const c = f === gl.RED || f === gl.RED_INTEGER ? 1 : f === gl.RG ? 2 : f === gl.RGB ? 3 : 4; return c * (t === gl.FLOAT ? 4 : t === gl.HALF_FLOAT ? 2 : 1); };
    const big = (what, size, bytes) => { if (bytes >= 262144 && G().big.length < 40) G().big.push([what, size, Math.round(bytes / 1024) + " KB", who()]); };
    const wrap = (n, f) => { const o = gl[n]; if (typeof o === "function") gl[n] = function () { f.apply(null, arguments); return o.apply(gl, arguments); }; };
    wrap("texStorage2D", (t, lv, f, w, h) => { const b = w * h * 4 * (lv > 1 ? 1.33 : 1); G().texB += b; G().texN++; big("texture", w + "x" + h, b); });
    wrap("texStorage3D", (t, lv, f, w, h, d) => { const b = w * h * d * (f === gl.RGBA32F ? 16 : f === gl.RGBA16F ? 8 : 4); G().texB += b; G().texN++; big("texture array", w + "x" + h + "x" + d, b); });
    wrap("texImage2D", function (t, lv, f, a, b, c, d, e) { const im = arguments.length <= 6 ? arguments[5] : null, w = im ? im.width || 0 : a, h = im ? im.height || 0 : b, B = w * h * (im ? 4 : bpp(d, e)); G().texB += B; G().texN++; big("texture", w + "x" + h, B); });
    wrap("bufferData", (t, d) => { const B = typeof d === "number" ? d : d ? d.byteLength : 0; G().bufB += B; G().bufN++; big("buffer", "", B); });
    wrap("renderbufferStorageMultisample", (t, s, f, w, h) => { G().rt += w * h * 4 * s; big("render buffer", w + "x" + h + " x" + s, w * h * 4 * s); });
    const wait = (n, read) => { const o = gl[n]; if (typeof o === "function") gl[n] = function () { const t = now(), v = o.apply(gl, arguments), d = now() - t; if (read) { G().readN++; G().readMs += d; } else if (d > 0.3) { G().waitN++; G().waitMs += d; } if (d > 8 && G().big.length < 40) G().big.push(["waited " + d.toFixed(0) + " ms in " + n, "", "", who()]); return v; }; };
    for (const n of ["getBufferSubData", "readPixels"]) wait(n, true); for (const n of ["getProgramParameter", "getUniformLocation", "getActiveUniform", "getActiveAttrib", "getAttribLocation", "getProgramInfoLog", "getShaderParameter", "getError", "finish", "linkProgram", "compileShader", "clientWaitSync", "checkFramebufferStatus", "generateMipmap", "drawElements", "drawElementsInstanced", "texSubImage2D"]) wait(n, false);
    const mk = document.createElement; document.createElement = function (n) { const e = mk.apply(document, arguments); if (String(n).toLowerCase() === "canvas") { const by = who(), g0 = G(); g0.cN++; setTimeout(() => { const b = e.width * e.height * 4; g0.cB += b; if (b >= 262144 && g0.bigC.length < 20) g0.bigC.push([e.width + "x" + e.height, Math.round(b / 1024) + " KB", by]); }, 0); } return e; };
  }
  const mem = () => (performance.memory ? performance.memory.usedJSHeapSize / 1048576 : 0), lights = () => { const n = {}; C.scene.traverseVisible((o) => { if (o.isLight && o.layers.mask & 1) { const k = o.type.replace("Light", "") + (o.castShadow ? "+shadow" : ""); n[k] = (n[k] || 0) + 1; } }); return n; }, inf = () => [R.info.memory.textures, R.info.memory.geometries, (R.info.programs || []).length];
  // every shape there is, by the front of its name: [how many, MB of corners held in JS]
  const census = () => { const by = {}, seen = new Set(); let n = 0, B = 0; C.scene.traverse((o) => { const q = o.geometry; if (!q || seen.has(q) || !q.attributes) return; seen.add(q); let b = 0; const add = (a) => { if (!a) return; const v = a._cbzGO ? a._cbzArr : a._cbzPkIndex ? a._cbzPkArr : a.isInterleavedBufferAttribute ? null : a.array; if (v && v.byteLength && !seen.has(v)) { seen.add(v); b += v.byteLength; } }; for (const k in q.attributes) add(q.attributes[k]); add(q.index); for (const k in q.morphAttributes || {}) q.morphAttributes[k].forEach(add); if (o.isInstancedMesh) { add(o.instanceMatrix); add(o.instanceColor); } const k = String(q.name || o.name || q.type).replace(/[|~:0-9].*$/, "").slice(0, 26) || "?", e = by[k] || (by[k] = [0, 0]); e[0]++; e[1] += b; n++; B += b; }); return { n, MB: Math.round(B / 1048576), by }; };
  const more = (a, b) => Object.keys(b.by).map((k) => [k, b.by[k][0] - (a.by[k] ? a.by[k][0] : 0), +((b.by[k][1] - (a.by[k] ? a.by[k][1] : 0)) / 1048576).toFixed(1)]).filter((x) => Math.abs(x[2]) > 0.3 || Math.abs(x[1]) > 15).sort((x, y) => y[2] - x[2]).slice(0, 14);
  const gy = (x, z) => { try { const q = C.floorAt ? +C.floorAt(x, z) : 0; return q === q ? q : 0; } catch (e) { return 0; } }, F0 = C.frontier;
  const put = (x, z, y) => { P.pos.set(x, (y == null ? gy(x, z) : y) + 0.05, z); P.vy = 0; if (C.bodyTeleported) try { C.bodyTeleported(P); } catch (e) {} };
  // aim: the lens itself is turned until the middle of the picture lies on the point
  const D = new T.Vector3(), V = new T.Vector3(); const aimAt = async (pt, secs) => { const t0 = now(); let off = 9; for (let k = 0; now() - t0 < secs * 1000; k++) { const p = pt(); if (!p) return 9; C.camera.updateMatrixWorld(); C.camera.getWorldDirection(D); V.copy(p).sub(C.camera.position); const wantY = Math.atan2(V.x, V.z), haveY = Math.atan2(D.x, D.z), wantP = Math.asin(V.y / V.length()), haveP = Math.asin(D.y); let dy = Math.atan2(Math.sin(wantY - haveY), Math.cos(wantY - haveY)), dp = wantP - haveP; off = Math.hypot(dy, dp); if (k > 12 && off < 0.006) return off; C.cam.yaw += dy * 0.5; C.cam.pitch += (W.pSign || (W.pSign = -1)) * dp * 0.5; if (k % 20 === 19) { if (Math.abs(dp) > (W.pWas == null ? 9 : W.pWas) + 0.01) W.pSign *= -1; W.pWas = Math.abs(dp); } await raf(); } return off; };
  const gun = async (id) => { if (C.unlockWeapon) C.unlockWeapon(id, { select: true }); if (C.setCurrentWeapon) C.setCurrentWeapon(id); if (C.fpsAddAmmo) C.fpsAddAmmo(60, id); await frames(40); if (C.fpsReload) C.fpsReload(); await frames(100); if (C.fpsSetAim) C.fpsSetAim(true); await frames(20); };
  let sd = 7; const rng = () => (sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
  const grown = (p) => p && !p.dead && p.char && p.group && p.group.visible && p.pos && !p.inCar && !p._npcAttached && !p.child && !(p.ageYears < 18), dist = (p) => Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z);
  const person = (far) => { let b = null; for (const p of C.cityPeds || []) if (grown(p) && !p._shotAt && Math.abs(p.pos.y - P.pos.y) < 1.5) { const d = dist(p); if (d < far && (!b || d < b.d)) b = { d, p }; } return b && b.p; };
  const make = (x, z) => { const v = C.cityMakePed(x, z, rng, { kind: "civilian" }); if (!v) return null; ((C.city.arena && C.city.arena.root) || C.scene).add(v.group); C.cityPeds.push(v); return v; };
  const spot = (p, where) => { const ch = p.char, o = where === "head" ? ch.head : where === "leg" ? ch.low.ll || ch.parts.ll : ch.neck, v = new T.Vector3(); if (!o) return null; o.getWorldPosition(v); if (where === "chest") v.y -= 0.22; else if (where === "leg") v.y -= 0.05; else v.y += 0.02; return v; };
  const watch = async (act, fire, secs, v) => {
    await frames(20); const a0 = inf(), L0 = lights(), h0 = mem(), g = zero(), hp = v ? v.hp : 0, n0 = out.errors.length, ms = []; let hm = h0, last = now(); const t0 = last, job = fire();        // (watched while it happens)
    while (now() - t0 < secs * 1000) { const t = await Promise.race([raf(), new Promise((r) => setTimeout(() => r(-1), 3000))]); const q = now(); ms.push([q - last, last - t0]); last = q; hm = Math.max(hm, mem()); P.hp = P.maxHp || 100; if (t === -1) { out.stalled = act; if (C.game && C.game.state !== "playing") break; } if (out.lost) break; }
    await job; const a1 = inf(), mb = (b) => +(b / 1048576).toFixed(2); await new Promise((r) => setTimeout(r, 5));
    const r = { act, aim: W.off, hit: v ? [Math.round(hp), Math.round(v.hp)] : null, dead: v ? !!v.dead : null, d: v ? +dist(v).toFixed(1) : null, frames: ms.length, ms: ms.slice().sort((x, y) => y[0] - x[0]).slice(0, 8).map((x) => x.map(Math.round)), stood: Math.round(ms.reduce((s, x) => s + (x[0] > 50 ? x[0] : 0), 0)), tex: [a0[0], a1[0]], geo: [a0[1], a1[1]], prog: [a0[2], a1[2]], heap: [h0, hm, mem()].map(Math.round),
      gl: { texMB: mb(g.texB), texN: g.texN, bufMB: mb(g.bufB), bufN: g.bufN, read: [g.readN, Math.round(g.readMs)], wait: [g.waitN, Math.round(g.waitMs)], rtMB: mb(g.rt) }, big: g.big, canvas: [g.cN, mb(g.cB)], bigCanvas: g.bigC, lights: [L0, lights()], errors: out.errors.length - n0 };
    if (C.shaderWarmAudit) { const m = C.shaderWarmAudit({ owners: false }); r.byADraw = m.misses.length; r.leftOut = m.defer.drawsHeld; }
    out.acts.push(r); return r;
  };
  const trigger = async (hold) => { if (C.fpsFire) { C.fpsFire(true); await frames(hold || 2); C.fpsFire(false); } };
  try {
    C.loopHold = false; if (C.CONFIG) C.CONFIG.CITY_PERMADEATH = false; if (O.hour != null && C.cityHour) C.cityHour(O.hour);
    const S = { rivergate: [148, 572], downtown: [28, -700] }; let at = Array.isArray(O.at) ? O.at : S[O.at]; if (O.at === "coach") at = F0 && F0.stop ? [F0.stop.x, F0.stop.z] : [648, -683]; if (!at && F0) { const t = (F0.towns || []).find((q) => String(q.name).toLowerCase() === O.at || String(q.id).toLowerCase() === O.at); if (t) at = [t.x, t.z]; }
    if (at) { let y = null; try { if (F0 && F0.height) y = Math.max(0, F0.height(at[0], at[1])); } catch (e) {} put(at[0], at[1], y); } await frames(150); out.at = [P.pos.x, P.pos.z].map(Math.round); out.people = (C.cityPeds || []).filter((p) => grown(p) && dist(p) < 60).length;
    const S0 = census(); out.shapes = [S0.n, S0.MB]; out.index0 = C.surfaceIndexStats ? C.surfaceIndexStats() : null;
    await watch("nothing (to compare)", async () => {}, 4, null); await watch("the pistol comes out", async () => { await gun("sidearm"); }, 4, null);
    for (const act of String(O.acts).split(",").map((x) => x.trim())) {
      if (out.lost || (C.game && C.game.state !== "playing")) break; if (act === "fp") { if (C.setFPS) C.setFPS(true); await frames(30); continue; }
      if (act === "shotgun") await watch("the shotgun comes out", async () => { await gun("shotgun"); }, 3, null);
      if (act === "panic") { if (C.setCurrentWeapon) C.setCurrentWeapon("sidearm"); await frames(60); let k = (C.cityPeds || []).filter((p) => grown(p) && dist(p) < 14).length; for (; k < 10; k++) { const a = k * 0.628; make(P.pos.x + Math.sin(a) * (5 + (k % 3) * 2), P.pos.z + Math.cos(a) * (5 + (k % 3) * 2)); } await frames(90); }
      let v = person(40); if (!v) { v = make(P.pos.x, P.pos.z + O.dist); await frames(60); } if (!v) { out.acts.push({ act, err: "nobody" }); continue; }
      v._shotAt = true; v.controlled = true; v.speed = 0; { const x = v.pos.x, z = v.pos.z, a = Math.atan2(P.pos.x - x, P.pos.z - z); put(x + Math.sin(a) * O.dist, z + Math.cos(a) * O.dist, v.pos.y); } await frames(30);
      const where = act === "leg" || act === "head" ? act : "chest", hold = C.fpsSetAim; if (hold) hold(true); W.off = +(await aimAt(() => spot(v, where), 4)).toFixed(3);
      const r = await watch(act, async () => { await trigger(2); if (act === "panic") { v.controlled = false; await frames(20); C.cam.pitch -= 0.5; await trigger(2); await frames(12); await trigger(2); } }, O.secs, v); r.who = v.name || v.kind; v.controlled = false; await frames(30);
    }
    await watch("ten seconds later", async () => {}, 6, null);
    const S1 = census(); out.shapesAfter = [S1.n, S1.MB]; out.shapesMore = more(S0, S1); out.index = C.surfaceIndexStats ? C.surfaceIndexStats() : null;
  } catch (e) { out.err = String((e && e.stack) || e).slice(0, 500); }
  out.state = C.game && C.game.state; out.gl = C.glContextAudit ? C.glContextAudit().lostCount : null; if (C.drawPack && C.drawPack.odd) out.odd = C.drawPack.odd.slice(0, 5); return JSON.stringify(out);
})()
