/* tools/window-page.js — THE MAN AT THE LIT WINDOW. Evaluated in the page (Gang City), one scene a call, window.__up = the scene. Every call steps the sim itself.
   Set by hand: the hour, that you stand opposite a block with flats, that he is up tonight, what he saw.
     man     three in the morning: you in the street, he at his window; the lens at your side, looking up at him. `found` says how many lit windows were looked at
     close   the same, the lens twelve metres before his pane: is it a man in a room
     day     goes on from there: the next noon he comes up to you before his house; the rows are on the screen */
(async () => {
  const C = window.CBZ, P = C.player, g = C.game, scene = window.__up || "man", DT = 1 / 20, T0 = performance.now(), Wn = C.cityWindow, out = { scene, NOT_REACHED: null }, K = window.__wpK || (window.__wpK = {});
  const step = async (n) => { for (let i = 0; i < n; i++) { C.stepSim(DT); if (i % 40 === 39) await new Promise((r) => setTimeout(r, 0)); } };
  const until = async (s, ok) => { for (let i = 0; i < s / DT; i++) { if (ok()) return true; await step(1); } return !!ok(); };
  const put = (x, z) => { P.pos.set(x, C.floorAt ? C.floorAt(x, z, 60) || 0 : 0, z); P.vy = 0; P.grounded = true; P.hp = P.maxHp || 200; if (C.playerChar) C.playerChar.group.position.copy(P.pos); };
  const stay = async (x, z) => { let back = -1; for (let i = 0; i < 14; i++) { if (Math.hypot(P.pos.x - x, P.pos.z - z) > 3 || P.pos.y > 6) { put(x, z); back++; } await step(5); } return back; };
  const lens = async (a, b) => { const c = C.cineCam; if (!c) return; Object.assign(c, { active: true, rigid: null, snap: true, x: a.x, y: a.y, z: a.z, lx: b.x, ly: b.y, lz: b.z }); await step(2); };
  const at = async (h) => { C.dayPhase(((h - 6) / 24 + 1) % 1); await step(4); };
  if (C.cineCam) C.cineCam.active = false; if (C.setFPS) C.setFPS(false); g.wanted = 0; g.heat = 0; if (C.clearCityCops) C.clearCityCops();
  try {
    if (scene === "man" || scene === "close") {
      await at(3); let m = Wn.man();
      if (!m) {
        const A = C.city.arena, L = [...new Set([...(A.homeLots || []), ...(A.lots || [])])].filter((l) => l && l.building && l.building.door && (l.building.storeys | 0) >= 3 && !l.demolished); out.blocks = L.length; out.found = 0; out.flats = 0;
        for (const l of L.slice(0, 10)) { const d = l.building.door, dx = d.x - l.cx, dz = d.z - l.cz, q = Math.hypot(dx, dz) || 1, nx = dx / q, nz = dz / q, x = d.x + nx * 20, z = d.z + nz * 20; await stay(x, z); await step(30); out.found++; for (let i = 0; i < 8 && !m; i++) { m = Wn.man(); if (!m) { C.dayCount(C.dayCount() + 1); await step(24); m = Wn.man(); } } out.flats = C.household.flats().length; if (m) break; }
      }
      if (!m) throw new Error("nobody at a window (" + out.found + " blocks, " + out.flats + " flats known)"); out.man = m.p.name + ", " + (m.y - P.pos.y).toFixed(1) + " m up, " + Math.hypot(m.x - P.pos.x, m.z - P.pos.z).toFixed(0) + " m away"; await step(10);
      if (scene === "man") { const dx = m.x - P.pos.x, dz = m.z - P.pos.z, l = Math.hypot(dx, dz) || 1; await lens({ x: P.pos.x - dx / l * 2.6 + dz / l * 0.9, y: P.pos.y + 1.5, z: P.pos.z - dz / l * 2.6 - dx / l * 0.9 }, { x: m.x, y: m.y - 1, z: m.z }); }
      else await lens({ x: m.x + m.nx * 7 + m.nz * 1.5, y: m.y - 0.6, z: m.z + m.nz * 7 - m.nx * 1.5 }, { x: m.x, y: m.y, z: m.z });
      Wn.saw("burglary", P.pos.x, P.pos.z, null); out.saw = !!(Wn.man() && Wn.man().saw); if (Wn.list()[0]) { K.r = Wn.list()[0]; K.r.mask = 0; K.r.st = "saw"; }
    } else if (scene === "day") {
      const r = Wn.list().find((q) => q.st === "saw") || K.r; if (!r) throw new Error("run man first"); r.st = "saw"; r.mask = 0; if (!Wn.list().includes(r)) Wn.list().push(r); C.dayCount(r.d + 1); await at(12); const a = Math.atan2(r.w.nx, r.w.nz); await stay(r.x + Math.sin(a) * 9 + Math.cos(a) * 6, r.z + Math.cos(a) * 9 - Math.sin(a) * 6);
      if (!(await until(20, () => Wn.caller()))) throw new Error("he did not come out"); if (!(await until(40, () => Wn.caller() && Wn.caller().price))) throw new Error("he did not reach you"); await step(10); const s = Wn.caller(), p = s.p.pos, ex = p.x - P.pos.x, ez = p.z - P.pos.z, l = Math.hypot(ex, ez) || 1; out.log = s.log;
      await lens({ x: P.pos.x - ex / l * 1.5 + ez / l * 0.7, y: P.pos.y + 1.75, z: P.pos.z - ez / l * 1.5 - ex / l * 0.7 }, { x: p.x, y: p.y + 1.4, z: p.z }); const I = C.interactions, cur = I && I.current && I.current(); out.row = cur && cur.target && cur.target.name; if (C.cineCam) C.cineCam.active = false; await step(4);
    } else throw new Error("no such scene");
  } catch (e) { out.NOT_REACHED = String((e && e.message) || e); out.stack = String((e && e.stack) || "").split("\n").slice(0, 4); }
  Object.assign(out, { hour: +C.citySunHour().toFixed(1), took: ((performance.now() - T0) / 1000).toFixed(1) + " s" }); return out;
})()
