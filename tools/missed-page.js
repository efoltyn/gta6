/* tools/missed-page.js — SOMEBODY WAITS FOR HIM. Evaluated in the page (Gang City), one scene a call, window.__up = the scene. Every call steps the sim itself.
   `asks` first; `you`, `sheet` and `known` go on from what it left. Set by hand: who dies (the passer-by nearest to you, through the game's own cityKillPed), the hour, a leather jacket.
     asks    half past eight in the evening: she shows his picture to somebody; the lens at the two of them. `log` is what was said
     you     she has come to you: the rows are on the screen; the lens over your shoulder
     sheet   the next morning: the sheet on the lamp post, the lens a metre and a half before it
     known   an officer sees you in the jacket: he speaks to you */
(async () => {
  const C = window.CBZ, P = C.player, g = C.game, scene = window.__up || "asks", DT = 1 / 20, T0 = performance.now(), M = C.cityMissed, out = { scene, NOT_REACHED: null };
  const step = async (n) => { for (let i = 0; i < n; i++) { C.stepSim(DT); if (i % 40 === 39) await new Promise((r) => setTimeout(r, 0)); } };
  const until = async (s, ok) => { for (let i = 0; i < s / DT; i++) { if (ok()) return true; await step(1); } return !!ok(); };
  const put = (x, z) => { P.pos.set(x, C.floorAt ? C.floorAt(x, z, 60) || 0 : 0, z); P.vy = 0; P.grounded = true; P.hp = P.maxHp || 200; if (C.playerChar) C.playerChar.group.position.copy(P.pos); };
  const stay = async (x, z) => { let back = -1; for (let i = 0; i < 14; i++) { if (Math.hypot(P.pos.x - x, P.pos.z - z) > 3) { put(x, z); back++; } await step(5); } return back; };
  const lens = async (a, b) => { const c = C.cineCam; if (!c) return; Object.assign(c, { active: true, rigid: null, snap: true, x: a.x, y: a.y, z: a.z, lx: b.x, ly: b.y, lz: b.z }); await step(2); };
  const at = async (h) => { C.dayPhase(((h - 6) / 24 + 1) % 1); await step(4); }, calm = () => { g.wanted = 0; g.heat = 0; if (C.clearCityCops) C.clearCityCops(); for (const p of C.cityPeds) { p.alarmed = 0; if (p.state === "flee") p.state = "walk"; } };
  // the lens beside two people, square to the line between them
  // (on the side where nothing stands between, and nearer if it must)
  const free = (e, q) => !(C.wallBetween && C.wallBetween(e.x, e.z, q.x, q.z, (q.y || 0) + 1.5)) && (!C.clearLineOfFire || C.clearLineOfFire(e.x, e.y, e.z, q.x, (q.y || 0) + 1.4, q.z));
  const beside = (a, b, d) => { const x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, y = (a.y || 0), at = (k) => ({ x: x + dz / l * k, y: y + 1.6, z: z - dx / l * k }), e = [d, -d, d * 0.7, -d * 0.7, d * 0.5, -d * 0.5].map(at).find((q) => free(q, a) && free(q, b)); out.lens = e ? "free" : "nowhere free"; return [e || at(d), { x, y: y + 1.3, z }]; };
  if (C.cineCam) C.cineCam.active = false; if (C.setFPS) C.setFPS(false);
  try {
    if (scene === "asks") {
      const A = C.city.arena, L = (A.lots || []).filter((l) => l && l.building && l.building.door && !l.demolished), c = A.center || (C.city && C.city.center) || { x: 0, z: 0 }, l = L.sort((a, b) => Math.hypot(a.cx - c.x, a.cz - c.z) - Math.hypot(b.cx - c.x, b.cz - c.z))[3] || L[0], d = l.building.door;
      if (C.cityWearOutfit) C.cityWearOutfit("leather", { silent: true }); await at(17); const w = C.cityErrand && C.cityErrand.wayIn(l), q = (w && w.out) || d; out.putBack = await stay(q.x, q.z); await step(120);
      const near = C.cityPeds.filter((p) => !p.dead && p.name && !p.child && !p.gang && !p.cop && (p.kind == null || p.kind === "civilian") && !p._parked && !p.culled && !p.vendor).sort((a, b) => Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z) - Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z))[0]; if (!near) throw new Error("nobody in the street");
      // under the nearest lamp, so that one sees them
      const N = near.pos, lampAt = (A._lightCandidates || []).filter((q) => q.ref && q.ref.px != null && !q.ref.broken).sort((a, b) => Math.hypot(a.x - N.x, a.z - N.z) - Math.hypot(b.x - N.x, b.z - N.z))[0]; if (lampAt && Math.hypot(lampAt.x - N.x, lampAt.z - N.z) < 90) { const t = lampAt.ref, a = t.ang + Math.PI; N.x = t.px + Math.sin(a) * 1.6; N.z = t.pz + Math.cos(a) * 1.6; out.lamp = true; }
      put(near.pos.x + 3, near.pos.z); await step(4); const had = M._all().length; C.cityKillPed(near, { byPlayer: true, fromX: P.pos.x, fromZ: P.pos.z, dir: { x: -1, y: 0, z: 0 }, force: 6 }, "shot"); const k = M._all().find((x) => x.n === near.name); if (!k) throw new Error("nobody misses " + near.name + " (" + had + " cases)"); out.dead = k.n; out.comes = k.rel.k + " " + k.rel.n; out.saw = k.saw;
      put(k.x + 24, k.z + 6); calm(); await at(20.5); calm(); if (!(await until(12, () => M.seeker()))) throw new Error("she did not come"); // (a man who saw it from his window calls down to her, and then she asks nobody: that is window-page.js. Here he keeps quiet)
      const CW = C.cityWindow, calls = CW && CW.calls; if (CW) CW.calls = () => null; let s0 = M.seeker(), end = ""; const asked = await until(70, () => { const q = M.seeker(); if (q) { s0 = q; end = q.ph + " " + q.t.toFixed(0) + " s, " + (q.p.dead ? "dead" : q.p.state) + (q.p.rage ? ", in a rage" : ""); } return q && q.ph === "hear" && q.t > 1 || !q; }); if (CW) CW.calls = calls;
      if (!asked || !M.seeker()) out.NOT_REACHED = "she asked nobody; last: " + end; out.log = s0.log;
      const s = M.seeker(); if (s) { out.log = s.log; out.ph = s.ph; const b = s.who && s.who.pos ? s.who.pos : { x: s.p.pos.x + 1, y: s.p.pos.y, z: s.p.pos.z }; const [a1, b1] = beside(s.p.pos, b, 2.6); await lens(a1, b1); }
    } else if (scene === "you") {
      const s = M.seeker(); if (!s) throw new Error("run asks first"); s.c.knows = 0; s.c._w = []; s.heard = true;        // (nobody tells her before she has come to you)
      put(s.p.pos.x + 5, s.p.pos.z); if (!(await until(60, () => M.seeker() && M.seeker().ph === "you" && M.seeker().t > 0.8))) throw new Error("she did not come to you (" + (M.seeker() ? M.seeker().ph : "gone") + ")");
      const p = s.p.pos, dx = p.x - P.pos.x, dz = p.z - P.pos.z, l = Math.hypot(dx, dz) || 1; await lens({ x: P.pos.x - dx / l * 1.5 + dz / l * 0.7, y: P.pos.y + 1.75, z: P.pos.z - dz / l * 1.5 - dx / l * 0.7 }, { x: p.x, y: p.y + 1.4, z: p.z }); const I = C.interactions, cur = I && I.current && I.current(); out.row = cur && cur.target && cur.target.name; out.log = s.log; if (C.cineCam) C.cineCam.active = false; await step(4);
    } else if (scene === "sheet") {
      const c = M._all().find((x) => x.st !== "closed"); if (!c) throw new Error("run asks first"); c.st = "open"; c.knows = 0; c.nights = Math.max(1, c.nights); c.went = C.dayCount(); C.dayCount(C.dayCount() + 1); await at(9); calm(); put(c.x + 20, c.z); await step(20); const u = M.sheets()[0]; if (!u || !u.G) throw new Error(c.post && c.post.none ? "no lamp post within 45 m" : "no sheet hangs"); const a = c.post.a, x = u.x + Math.sin(a) * 1.5, z = u.z + Math.cos(a) * 1.5; put(u.x + Math.sin(a) * 1.4 + Math.cos(a) * 1.2, u.z + Math.cos(a) * 1.4 - Math.sin(a) * 1.2); await step(6); out.post = { x: u.x, z: u.z }; await lens({ x, y: u.y + 0.05, z }, { x: u.x, y: u.y, z: u.z });
    } else if (scene === "known") {
      const c = M._all()[0]; if (!c) throw new Error("run asks first"); c.st = "police"; c.me = 1; c.cleared = 0; c.look = "leather"; c.wore = "a leather jacket"; c.tell = C.dayCount(); if (C.cityWearOutfit) C.cityWearOutfit("leather", { silent: true }); calm(); await at(12); const k = C.citySpawnCop(P.pos.x + 7, P.pos.z, false); k.pos.x = P.pos.x + 7; k.pos.z = P.pos.z; out.wears = g.cityWornOutfit && g.cityWornOutfit.id; out.between = !!(C.wallBetween && C.wallBetween(k.pos.x, k.pos.z, P.pos.x, P.pos.z, P.pos.y + 1.5)); if (!(await until(6, () => (g.wanted | 0) > 0))) out.NOT_REACHED = "he did not know you"; out.stars = g.wanted | 0; out.officer = Math.hypot(k.pos.x - P.pos.x, k.pos.z - P.pos.z).toFixed(1) + " m from you" + (k.dead ? ", dead" : ""); const [a1, b1] = beside(P.pos, k.pos, 4.5); await lens(a1, b1);
    } else throw new Error("no such scene");
  } catch (e) { out.NOT_REACHED = String((e && e.message) || e); out.stack = String((e && e.stack) || "").split("\n").slice(0, 4); }
  Object.assign(out, { hour: +C.citySunHour().toFixed(1), hp: Math.round(P.hp), took: ((performance.now() - T0) / 1000).toFixed(1) + " s" }); return out;
})()
