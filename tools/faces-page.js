/* faces-page.js: WHO IS DRAWN IN PIECES. A page script for the real game (it draws the game's own frames).

   window.__faces = { at: "downtown" | "market" | "rivergate" | "mansion" | "church" | "southport" | a Frontier town's name or id | "here" | [x, z],
                      acts: "walk,run,spin,near,fp,aim,shop,car",   what the player does, one after the other
                      secs: 6,          seconds for each
                      night: false,     22.8 o'clock
                      stop: true,       hold the game on the first case: the faulty frame stays on the screen for a picture
                      slow: 0,          ms: every program linked from now on counts as linked only so much later (an iPhone's
                                        driver takes 300 to 2000 ms for what this Mac does in 20)
                      far: 40,          metres
                      any: false }      true: any missing part; false: a head missing while something of him is drawn, or half a body
   All of them may be left out. Needs a loaded city and you alive. Returns JSON:
     frames, people (looked at), split (frames with a case), whole (nobody missing), why: { reason: times }, cases: [..first 40..],
     each case { f: frame, act, who, at: [x, z], d: metres, head: pixels, lod, rig, missing: [[part, path, why, its layer and seat] ..], drawn: [..], n: frames in a row }
   HOW IT KNOWS. three hands every single thing to renderer.renderBufferDirect; that is where this listens. For a set
   (InstancedMesh) it writes down which instances were in the buffer at that moment (after core/drawpack.js), so a part
   counts as drawn only if ITS instance was sent. Why a part was not:
     linking     its program is still with the driver: the game's own frames leave it out (core/fxwarm.js, SHADER_DEFER)
     not walked  three never came to it: a hidden parent, or a list made before it was shown (core/matrixskip.js)
     packed      core/drawpack.js said there is no pixel of it
     hidden layer  it is on the layer nobody draws, and no set has it
     no corners  its geometry is empty, or its buffer is not on the card
   astray, stray: parts that WERE drawn, but more than 2.5 m from him. Weapons and what else he holds are not counted.
     set hidden  its set was switched off (entities/pedinstance.js uploadPool)
     no seat     its set went to the card without him */
(async () => {
  const C = window.CBZ, T = window.THREE, P = C.player, R = C.renderer, cam = C.camera, O = Object.assign({ at: "here", acts: "walk,run,spin,near,fp,aim,shop,car", secs: 6, stop: true, slow: 0, far: 40, any: false, night: false }, window.__faces || {});
  const raf = () => new Promise((r) => requestAnimationFrame(r)), frames = async (k) => { for (let i = 0; i < k; i++) await raf(); }, k3 = (a, o) => a[o].toFixed(3) + "," + a[o + 1].toFixed(3) + "," + a[o + 2].toFixed(3);
  const W = window.__facesW || (window.__facesW = {}), out = W.out = { frames: 0, people: 0, split: 0, why: {}, cases: [], errs: [] };
  // ---- what the renderer is handed, one frame of the screen at a time
  if (!W.on) {
    W.on = true; const r0 = R.render, b0 = R.renderBufferDirect;
    R.render = function (sc, c) {
      const mine = W.look && sc === C.scene && c === C.camera && !(R.getRenderTarget && R.getRenderTarget()) && !W.in; if (!mine) return r0.apply(this, arguments);
      W.in = true; W.sent = new Map(); W.link = new Set(); W.away = new Set(); const pk = self.__cbzPack; if (pk && !pk._faces) { const f = function (o, q) { const v = pk(o, q); if (v && W.in) W.away.add(o); return v; }; f._faces = true; self.__cbzPack = f; }
      try { return r0.apply(this, arguments); } finally { W.in = false; try { W.look(); } catch (e) { const m = String(e && e.stack || e).slice(0, 300); if (W.out.errs.length < 3) W.out.errs.push(m); } }
    };
    if (b0) R.renderBufferDirect = function (c, sc, g, m, o) {
      const n0 = R.cbzDeferred | 0, v = b0.apply(this, arguments);
      if (W.in && c === C.camera && o) {
        if ((R.cbzDeferred | 0) > n0) { W.link.add(o); return v; }
        if (o.isInstancedMesh) { if (/^pedinst/.test(o.name || "") || (o.parent && o.parent.name === "city-ped-instances")) { const a = o.instanceMatrix.array, s = new Set(); for (let i = 0; i < o.count; i++) s.add(k3(a, i * 16 + 12)); W.sent.set(o, s); } else W.sent.set(o, null); }
        else W.sent.set(o, null);
      }
      return v;
    };
  }
  // a driver as slow as a phone's
  if (O.slow > 0 && R.info && R.info.programs && !W.slow) { const L = R.info.programs, push = L.push; L.push = function (p) { const t = performance.now() + (W.slow || 0), r = p.isReady; if (r) p.isReady = function () { return performance.now() >= t && r.apply(this, arguments); }; return push.apply(this, arguments); }; }
  W.slow = O.slow;
  // ---- who should be there, and is he
  const fr = new T.Frustum(), pm = new T.Matrix4(), sp = new T.Sphere(), runs = new Map();
  const nameOf = (o, ch) => { const F = ch.faceNodes || {}, f = ch.face || {}; if (o === ch.head) return "head"; for (const k in f) if (f[k] === o) return k; for (let q = o; q; q = q.parent) { if (F.near === q || F.far === q) return o.name || "face"; if (q === ch.neck) return o.name || (o.geometry && o.geometry.name) || "on the head"; } return o.name || (o.geometry && o.geometry.name) || "?"; };
  const held = (o, g) => { for (let q = o; q && q !== g; q = q.parent) if (/^part_|gun|weapon|muzzle|phone|torch/i.test(q.name || "") || (q.userData && (q.userData.weapon || q.userData.gun || q.userData.held)) || (q.children.length > 2 && q.children.some((c) => /^part_/.test(c.name || "")))) return true; return false; };
  const recOf = (o) => { const r = o._pinst; return "layer " + (o.layers.mask === 1 ? 0 : o.layers.mask === 1 << 30 ? 30 : "mask " + o.layers.mask) + (r ? ", seat " + r.slot + (r.dead ? " dead" : "") + (r.hidden ? " hid" : "") + (r.parked ? " parked" : "") : ", no seat"); };
  const gone = (g) => { const p = g && g.attributes && g.attributes.position; if (!p || !p.count) return true; const K = self.__cbzGLAttr && R.getContext && self.__cbzGLAttr.get(R.getContext()); if (K && K.get) { const b = K.get(p.isInterleavedBufferAttribute ? p.data : p); if (!b || !b.buffer) return true; } return false; };
  W.act = ""; W.look = () => {
    out.frames++; pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse); fr.setFromProjectionMatrix(pm); const ce = cam.matrixWorld.elements, ph = (window.innerHeight || 800) * cam.projectionMatrix.elements[5] / 2; let bad = 0;
    for (const L of [C.cityPeds, C.cityCops, C.npcs, C.guards, C.bots]) for (const p of L || []) {
      const ch = p && p.char, g = p && p.group; if (!ch || !g || p.isPlayer || ch._people || p.culled) continue; const e = g.matrixWorld.elements, d = Math.hypot(e[12] - ce[12], e[14] - ce[14]); if (d > O.far) continue;
      let shown = true, rooted = false; for (let q = g; q; q = q.parent) { if (q.visible === false) { shown = false; break; } if (q === C.scene) rooted = true; } if (!shown || !rooted) continue;
      sp.center.set(e[12], e[13] + 0.9, e[14]); sp.radius = 0.45; if (!fr.intersectsSphere(sp)) continue;
      const have = [], miss = []; const st = [g];
      while (st.length) {
        const o = st.pop(); if (o.visible === false || o._wset) continue; for (const c of o.children) st.push(c); if (!o.isMesh || !o.geometry || (o.material && o.material.visible === false)) continue;
        const m = o.matrixWorld.elements, gp = o.geometry.attributes && o.geometry.attributes.position; if (!o.geometry.boundingSphere && gp && gp.array) o.geometry.computeBoundingSphere(); const s = o.geometry.boundingSphere; if (!s) continue;
        sp.center.copy(s.center).applyMatrix4(o.matrixWorld); const k = Math.hypot(m[0], m[1], m[2]), rad = s.radius * k; sp.radius = 0.02; if (!fr.intersectsSphere(sp)) continue;
        const dd = Math.hypot(sp.center.x - ce[12], sp.center.y - ce[13], sp.center.z - ce[14]); const off = Math.hypot(sp.center.x - e[12], sp.center.y - e[13] - 0.9, sp.center.z - e[14]); if (rad * 2 * ph / (off > 2.5 ? Math.hypot(d, ce[13] - e[13] - 0.9) : dd) < 4) continue;                    // (four pixels: nobody misses it)
        if (o._wrapGeo || held(o, g)) continue; const far = off > 2.5 ? ", " + off.toFixed(1) + " m from him" : "";
        const r = o._pinst, pool = r && !r.dead && r.slot >= 0 && r.hidden ? r.pool.mesh : null, nm = nameOf(o, ch);
        if (pool) { const set = W.sent.get(pool); if (set && set.has(k3(pool.instanceMatrix.array, r.slot * 16 + 12))) have.push(nm); else miss.push([nm, "set", W.link.has(pool) ? "linking" : set ? "no seat" : r.parked ? "parked" : pool.visible === false ? "set hidden" : W.away.has(pool) ? "packed" : gone(pool.geometry) ? "no corners" : "not walked", recOf(o) + far]); }
        else if (W.sent.has(o)) { have.push(nm); if (far && off < 900) { out.astray = (out.astray || 0) + 1; (out.stray || (out.stray = [])).length < 6 && out.stray.push([out.frames, p.name || p.kind, nm, recOf(o) + far]); } } else miss.push([nm, "single", W.link.has(o) ? "linking" : W.away.has(o) ? "packed" : o.layers.mask !== 1 ? "hidden layer" : gone(o.geometry) ? "no corners" : "not walked", recOf(o) + far]);
      }
      if (have.length + miss.length < 6) continue; out.people++;
      const headGone = miss.some((q) => q[0] === "head"), half = miss.length >= 4 && have.length >= 2, is = have.length && (O.any ? miss.length : headGone || half); if (!is) { runs.delete(p); continue; }
      bad++; for (const q of miss) { const w = q[2] + " (" + q[1] + ")"; out.why[w] = (out.why[w] || 0) + 1; }
      const was = runs.get(p); if (was) { was.n++; continue; }
      const rg = (() => { let r = null; g.traverse((o) => { if (!r && o._pinst && o._pinst.rig) r = o._pinst.rig; }); return r; })(), F = ch.faceRest || {}, c = { f: out.frames, act: W.act, who: p.name || p.kind || "?", at: [+e[12].toFixed(1), +e[14].toFixed(1)], d: +d.toFixed(1), head: Math.round(ch._px || 0), lod: (F.near ? (F.mid ? "mid" : "near") : "far") + (p._handLod ? " hands " + p._handLod : ""), missing: miss.slice(0, 12), drawn: have.slice(0, 12), n: 1, rig: ["selfDrawn", "parked", "light"].filter((k) => rg && rg[k]).join(" ") + (p._npcAttached ? " seated" : "") + (p._street ? " street" : "") + (p.dead ? " dead" : "") }; runs.set(p, c);
      if (out.cases.length < 40) out.cases.push(c); if (O.stop) W.halt = true;
    }
    if (bad) out.split++; if (W.halt) { C.loopHold = true; }
  };
  // ---- the player
  const keys = C.keys || (C.keys = {}), let0 = () => { for (const k of ["w", "a", "s", "d", "shift"]) keys[k] = false; }, turn = (v) => { if (C.cam) C.cam.yaw += v; };
  const gy = (x, z) => { try { const q = C.floorAt ? +C.floorAt(x, z) : 0; return q === q ? q : 0; } catch (e) { return 0; } }, put = (x, z, y) => { P.pos.set(x, (y == null ? gy(x, z) : y) + 0.05, z); P.vy = 0; if (C.bodyTeleported) try { C.bodyTeleported(P); } catch (e) {} };
  const face = (x, z) => { const y = Math.atan2(x - P.pos.x, z - P.pos.z); if (C.cam) { C.cam.yaw = y + Math.PI; C.cam.pitch = -0.03; } };
  const SPOTS = { downtown: [28, -700], market: [-450, -570], church: [38, -760], mansion: [-2175, -4294], rivergate: [148, 572], southport: [-2395, 1930] };
  let sd = 11; const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647, near = () => (C.cityPeds || []).filter((p) => p && !p.dead && p.char && p.group && p.pos && !p.inCar && Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 70);
  const ACT = {
    walk: { on: () => { keys.w = true; }, each: () => turn(0.008) }, run: { on: () => { keys.w = true; keys.shift = true; }, each: () => turn(-0.012) },
    spin: { each: (t) => turn(Math.floor(t / 1.3) % 2 ? -0.075 : 0.075) },
    near: { each: (t, k) => { if (k % 34) return; const L = near(); if (!L.length) return; const p = L[(rnd() * L.length) | 0], a = rnd() * 6.283, d = [2.2, 4, 8, 14, 22][(rnd() * 5) | 0]; put(p.pos.x + Math.sin(a) * d, p.pos.z + Math.cos(a) * d, p.pos.y); face(p.pos.x, p.pos.z); } },
    fp: { on: () => { if (C.setFPS) C.setFPS(true); keys.w = true; }, each: (t) => turn(0.03 * Math.sin(t * 2)), off: () => { if (C.setFPS) C.setFPS(false); } },
    aim: { on: () => { if (C.fpsSetAim) C.fpsSetAim(true); }, each: (t) => turn(0.02 * Math.sin(t * 1.5)), off: () => { if (C.fpsSetAim) C.fpsSetAim(false); } },
    shop: { on: () => { const A = C.city && C.city.arena, L = (A && (A.shopLots && A.shopLots.length ? A.shopLots : A.lots)) || []; let b = null; for (const l of L) { const d = Math.hypot(l.cx - P.pos.x, l.cz - P.pos.z); if (!b || d < b.d) b = { d, l }; } if (b) put(b.l.cx, b.l.cz); }, each: () => turn(0.03) },
    car: { on: async () => { const L = (C.cityCars || []).filter((c) => c && c.pos && c.group && !c.dead && !c.airClass && !c.boat && !c.npcDriver && !c.ai && !c._husk).sort((a, b) => Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z) - Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z)), c = L[0]; if (!c || !C.cityEnterVehicle) return; c.owned = true; const h = c.heading || 0; put(c.pos.x + Math.cos(h) * 1.7, c.pos.z - Math.sin(h) * 1.7); await frames(6); try { C.cityEnterVehicle(c); } catch (e) {} for (let i = 0; i < 200 && !P.driving; i++) await raf(); keys.w = true; }, each: (t, k) => { keys.a = k % 90 < 20; }, off: async () => { let0(); if (P.driving && P._vehicle) { P._vehicle.v = 0; try { C.cityExitVehicle && C.cityExitVehicle(); } catch (e) {} await frames(30); } } },
  };
  try {
    C.loopHold = false; W.halt = false; if (C.CONFIG) C.CONFIG.CITY_PERMADEATH = false;
    if (O.night && C.cityHour) { C.cityHour(22.8); await frames(30); }
    const F0 = C.frontier, twn = ((F0 && F0.towns) || []).find((t) => t && !SPOTS[O.at] && (String(t.id).toLowerCase() === O.at || String(t.name).toLowerCase() === O.at)), at = Array.isArray(O.at) ? O.at : SPOTS[O.at] || (twn ? [twn.x, twn.z] : null); if (at) { let y = null; try { if (C.frontier && C.frontier.height) y = Math.max(0, C.frontier.height(at[0], at[1])); } catch (e) {} put(at[0], at[1], y); await frames(60); }
    out.frames = out.people = out.split = 0; out.cases.length = 0; out.why = {}; runs.clear();
    for (const a of String(O.acts).split(",")) { const q = ACT[a.trim()]; if (!q || W.halt) continue; W.act = a; if (q.on) await q.on(); const t0 = performance.now(); let k = 0; for (; !W.halt; k++) { const t = (performance.now() - t0) / 1000; if (t > O.secs || k > O.secs * 240) break; P.hp = P.maxHp || 200; if (C.game) C.game.wanted = 0; if (q.each) q.each(t, k); await raf(); } let0(); if (q.off && !W.halt) await q.off(); }
  } catch (e) { out.err = String((e && e.stack) || e).slice(0, 400); }
  let0(); W.look = null; out.whole = !out.split; try { const A = C.shaderWarmAudit ? C.shaderWarmAudit({ owners: false }) : null; if (A) out.programs = { all: A.programs, builtByADrawInPlay: A.misses.length, leftOut: A.defer.drawsHeld, asks: A.defer.active }; } catch (e) {}
  if (C.drawPack && C.drawPack.odd) out.odd = C.drawPack.odd.slice(0, 5);
  return JSON.stringify(out);
})()
