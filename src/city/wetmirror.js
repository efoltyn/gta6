/* ============================================================
   city/wetmirror.js — THE LIGHTS THAT LIE IN A WET STREET. (Gang City, Frontier)

   Rain at night darkened the road and gave back nothing: the street was at its
   dullest in the one weather that should make it. The mirror itself is in the
   ground's own shader (systems/weather.js, "WHAT A WET STREET MIRRORS"); this
   file says which lights are in it. They are the ones that are really burning:

     the street lamps and the traffic lights (city/props.js: the eight real
     lights and what they are bound to, then the lamps further down the street),
     a lit shop's window (city/shopglow.js), the headlights of a car that faces
     you and the red of one that does not, an officer's torch, and the wall your
     own beam is on.

   The few that matter from where you stand (ten, five on a phone), chosen five
   times a second by how bright they are, how far, and whether they are ahead of
   the lens; each fades in and out, so nothing pops. A shot-out lamp is out of
   the road as well. Dry ground, daylight, another mode: one early return.
   Nothing is allocated while it runs.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onAlways || !CBZ.weatherMirror) return;
  const M = CBZ.weatherMirror, FAR = 110;

  // half width and half height (m) of the bright thing, and its brightness
  // against a lit wall (1): what the eye sees of a bare lamp is far over that
  const LOOK = {
    lamp: { a: 0.34, b: 0.16, l: 80 }, signal: { a: 0.13, b: 0.13, l: 50 }, shop: { a: 2.3, b: 1.15, l: 1.3 },
    head: { a: 0.62, b: 0.12, l: 60 }, tail: { a: 0.72, b: 0.09, l: 15 }, torch: { a: 0.08, b: 0.08, l: 70 }, spot: { a: 0.5, b: 0.5, l: 1.2 },
  };
  const slots = [];
  for (let i = 0; i < M.max; i++) slots.push({ ref: null, kind: null, k: 0, want: false });
  const CAP = 96, cand = [];
  for (let i = 0; i < CAP; i++) cand.push({ ref: null, kind: null, s: 0 });
  let nc = 0, camX = 0, camY = 0, camZ = 0, fwX = 0, fwZ = -1;

  function put(ref, kind, x, z, l) {
    const dx = x - camX, dz = z - camZ, d = Math.hypot(dx, dz);
    if (d > FAR || nc >= CAP) return;
    // a light behind you is in no puddle you can see; one at your shoulder may be
    const ahead = d < 4 ? 1 : (dx * fwX + dz * fwZ) / d, L = LOOK[kind];
    if (ahead < 0.15) return;
    const c = cand[nc++];
    c.ref = ref; c.kind = kind; c.s = l * L.l * Math.sqrt(L.a * L.b) / (d + 9) * (0.4 + 0.6 * ahead);
  }
  function gather(A, night) {
    nc = 0; const lit = night * (1 - (CBZ.blackoutNow || 0));
    const pool = A._lightPool || [], C = A._lightCandidates || [], cars = CBZ.cityCars || [];
    for (let i = 0; i < pool.length; i++) { const p = pool[i], q = p && p.light; if (q && q.visible && p.boundTo && p.boundTo.kind !== "lamp") put(p, "signal", q.position.x, q.position.z, 1); }
    for (let i = 0; i < C.length; i++) { const c = C[i]; if (c.kind === "lamp" && !(c.ref && c.ref.broken) && !c.dead) put(c, "lamp", c.x, c.z, lit); }
    const F = CBZ.shopGlow && CBZ.shopGlow.fronts ? CBZ.shopGlow.fronts() : null;
    if (F) for (let i = 0; i < F.length; i++) put(F[i], "shop", F[i].x, F[i].z, lit);
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c || !c._lampsOn || !c.pos || !c.group) continue;
      const f = Math.sin(c.heading) * (camX - c.pos.x) + Math.cos(c.heading) * (camZ - c.pos.z), d = Math.hypot(camX - c.pos.x, camZ - c.pos.z) || 1;
      if (f > d * 0.35) put(c, "head", c.pos.x, c.pos.z, (f / d) * (f / d)); else if (f < 0) put(c, "tail", c.pos.x, c.pos.z, 1);
    }
    const T = CBZ.nightTorches && CBZ.nightTorches.lamp ? CBZ.nightTorches.lamp() : null;
    if (T && T.on && T.kind !== "car") put(T, "torch", T.ox, T.oz, 1);
    const B = CBZ.playerFlashlight && CBZ.playerFlashlight.beam;
    if (B && B.on && B.wall) put(B, "spot", B.x, B.z, 1.2);
  }
  /* IS THERE A BUILDING IN FRONT OF IT. One sight line from the lens to the light,
     stopped a stride short (a lamp's own post, a window's own wall). The answer is
     kept with the light for a couple of seconds, and no more than two new ones are
     asked in a pass (one on a phone): asking all of them at once, five times a
     second, was half a frame every sixth frame. Not asked yet = not in the road yet. */
  const NEW = CBZ.isMobileDevice ? 1 : 2, KEEP = CBZ.isMobileDevice ? 3000 : 2000, HIT = {}, known = new WeakMap();
  let asked = 0;
  function behind(c) {
    if (!CBZ.rayColliders || c.kind === "spot") return false;
    const r = c.ref, now = CBZ.now || 0; let K = known.get(r);
    if (!K) { K = { t: -1e9, b: true }; known.set(r, K); }
    if (now - K.t < KEEP && now >= K.t || asked >= NEW) return K.b;
    asked++; K.t = now;
    const p = r.light ? r.light.position : r.pos || r, x = c.kind === "torch" ? r.ox : p.x, z = c.kind === "torch" ? r.oz : p.z, y = c.kind === "torch" ? r.oy : c.kind === "head" || c.kind === "tail" ? (p.y || 0) + 0.9 : p.y;
    const dx = x - camX, dy = y - camY, dz = z - camZ, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    K.b = d >= 6 && !!CBZ.rayColliders(camX, camY, camZ, dx / d, dy / d, dz / d, d - 3.2, HIT);
    return K.b;
  }
  function choose() {
    asked = 0;
    for (const S of slots) S.want = false;
    for (let n = 0; n < slots.length; n++) {        // (brightest first)
      let best = null;
      for (let i = 0; i < nc; i++) if (cand[i].s > 0 && (!best || cand[i].s > best.s)) best = cand[i];
      if (!best) break;
      // what a building stands in front of is not in the road either
      if (behind(best)) { best.s = -1; n--; continue; }
      let S = null;
      for (const q of slots) if (q.ref === best.ref && q.kind === best.kind) { S = q; break; }
      if (!S) for (const q of slots) if (!q.ref) { S = q; break; }
      if (S) { S.ref = best.ref; S.kind = best.kind; S.want = true; }          // (no free place: one is on its way out, next time)
      best.s = -1;
    }
  }
  function hex(v, h, l, b) { v.set(((h >> 16) & 255) / 255 * l, ((h >> 8) & 255) / 255 * l, (h & 255) / 255 * l, b); }
  // where it is now, how big, what colour: straight into the shader's own numbers
  function place(S, i, night) {
    const L = LOOK[S.kind], P = M.pos[i], C = M.col[i], r = S.ref, k = S.k * S.k * L.l;
    if (S.kind === "lamp") { P.set(r.x, r.y - 0.1, r.z, L.a); hex(C, 0xffd29a, k * night * (r.ref && r.ref.broken ? 0 : 1), L.b); }
    else if (S.kind === "signal") { const q = r.light; P.set(q.position.x, q.position.y, q.position.z, L.a); C.set(q.color.r * k, q.color.g * k, q.color.b * k, L.b); if (!q.visible) C.set(0, 0, 0, L.b); }
    else if (S.kind === "shop") { P.set(r.x, r.y, r.z, L.a); hex(C, r.c, k * night, L.b); }
    else if (S.kind === "torch") { P.set(r.ox, r.oy, r.oz, L.a); hex(C, 0xfff1d6, r.on ? k : 0, L.b); }
    else if (S.kind === "spot") { const a = Math.max(0.3, 0.28 * (r.at || 6)); P.set(r.x, Math.max(r.y, 0.4), r.z, a); hex(C, 0xfff1d6, r.on && r.wall ? k * Math.min(1, 9 / (r.at || 9)) : 0, a); }
    else {
      const D = r.group && r.group.userData && r.group.userData.vehicleDims, half = (D && D.length ? D.length : 4.4) / 2, s = S.kind === "head" ? half : -half;
      P.set(r.pos.x + Math.sin(r.heading) * s, (r.group ? r.group.position.y : 0) + (S.kind === "head" ? 0.66 : 0.82), r.pos.z + Math.cos(r.heading) * s, L.a);
      hex(C, S.kind === "head" ? 0xfff0d2 : 0xff2a18, r._lampsOn && !r.dead ? k : 0, L.b);
    }
  }
  let t = 0;
  function off() { if (M.n.value) { M.n.value = 0; for (const S of slots) { S.ref = null; S.k = 0; } } }
  // 90.5: after systems/weather.js has said how wet it is this frame
  CBZ.onAlways(90.5, function (dt) {
    const g = CBZ.game, W = CBZ.weather, A = g && g.mode === "city" && CBZ.city && CBZ.city.arena, cam = CBZ.camera;
    const night = CBZ.nightAmount || 0;
    if (!A || !cam || !W || !((W.wetness || 0) > 0.04) || night < 0.12) { off(); return; }
    dt = Math.min(dt || 0, 0.1);
    if ((t -= dt) <= 0) {
      t = 0.2;
      const e = cam.matrixWorld.elements, l = Math.hypot(e[8], e[10]) || 1;
      camX = cam.position.x; camY = cam.position.y; camZ = cam.position.z; fwX = -e[8] / l; fwZ = -e[10] / l;
      gather(A, night); choose();
    }
    let on = 0;
    for (let i = 0; i < slots.length; i++) {
      const S = slots[i];
      S.k = S.want ? Math.min(1, S.k + dt * 4) : Math.max(0, S.k - dt * 4);
      if (!S.want && S.k <= 0) S.ref = null;
      if (S.ref) { place(S, i, night); on++; } else M.col[i].set(0, 0, 0, 1);
    }
    M.n.value = on;
  });
  CBZ.wetMirror = { state: function () { const o = {}; for (const S of slots) if (S.ref) o[S.kind] = (o[S.kind] || 0) + 1; return { on: M.n.value, of: M.max, kinds: o, seen: nc }; } };
})();
