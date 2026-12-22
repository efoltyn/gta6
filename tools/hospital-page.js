/* tools/hospital-page.js — THOSE WHO LIVED. Evaluated in the page (Gang City), one scene a call, window.__up = the scene. Every call steps the sim itself.
   Set by hand: who was shot (the passer-by nearest to you, handed over as the street would hand him over), the hour, the coat you had on (leather) and the one you wear now (a suit).
     day      eleven in the morning: he lies there, somebody beside him, the officer with his notebook; the lens from the foot of the bed
     bed      the same, you at his bed: the rows are on the screen; the lens over your shoulder
     awake    half past two the day he wakes, and you have the leather jacket on
     night    eleven at night: nobody there; the row with the switch
   `found` says which hospital, how many beds and chairs it has and how many of them are filled. */
(async () => {
  const C = window.CBZ, P = C.player, g = C.game, scene = window.__up || "day", DT = 1 / 20, T0 = performance.now(), H = C.cityHospital, out = { scene, NOT_REACHED: null, said: [] }, K = window.__hpK || (window.__hpK = { said: [] });
  if (!K.hook && C.speech) { K.hook = true; const f = C.speech.say; C.speech.say = function (p, l) { const r = f.apply(this, arguments); K.said.push((p && p.name) + ": " + l + (r ? "" : " (not heard)")); return r; }; } K.said.length = 0;
  const step = async (n) => { for (let i = 0; i < n; i++) { C.stepSim(DT); if (i % 40 === 39) await new Promise((r) => setTimeout(r, 0)); } };
  const until = async (s, ok) => { for (let i = 0; i < s / DT; i++) { if (ok()) return true; await step(1); } return !!ok(); };
  const put = (x, z, y) => { P.pos.set(x, y == null ? 0.2 : y, z); P.vy = 0; P.grounded = true; P.hp = P.maxHp || 200; if (C.playerChar) C.playerChar.group.position.copy(P.pos); };
  const stay = async (x, z, y) => { let back = -1; for (let i = 0; i < 14; i++) { if (Math.hypot(P.pos.x - x, P.pos.z - z) > 2.5 || Math.abs(P.pos.y - (y == null ? P.pos.y : y)) > 2) { put(x, z, y); back++; } await step(5); } return back; };
  const lens = async (a, b) => { const c = C.cineCam; if (!c) return; Object.assign(c, { active: true, rigid: null, snap: true, x: a.x, y: a.y, z: a.z, lx: b.x, ly: b.y, lz: b.z }); await step(2); };
  const at = async (h) => { C.dayPhase(((h - 6) / 24 + 1) % 1); await step(24); }, wear = (id) => { if (C.cityWearOutfit) C.cityWearOutfit(id, { silent: true }); };
  if (C.cineCam) C.cineCam.active = false; if (C.setFPS) C.setFPS(false); g.wanted = 0; g.heat = 0; g.cityMasked = false; if (C.clearCityCops) C.clearCityCops();
  try {
    const A = C.city.arena, lot = [...new Set([...(A.shopLots || []), ...(A.lots || [])])].find((l) => l && l.kind === "hospital" && !l.demolished && l.building); if (!lot) throw new Error("no hospital"); const d = lot.building.door || { x: lot.cx, z: lot.cz };
    let c = H.list().find((q) => q.me && q.st !== "talked");
    if (!c) { wear("leather"); await at(17); await step(30); const near = C.cityPeds.filter((p) => !p.dead && p.name && C.cityMissed.counts(p) && !p._parked && !p.culled && !p.vendor && !p.gang).sort((a, b) => Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z) - Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z))[0]; if (!near) throw new Error("nobody in the street"); if (!H.admit(near, { byPlayer: true, cause: "shot", at: { x: near.pos.x, y: near.pos.y, z: near.pos.z } })) throw new Error("he was not taken in"); if (C.cityUnpostNpc) C.cityUnpostNpc(near); c = H.list().find((q) => q.n === near.name); }
    c.dies = 0; wear(scene === "awake" ? "leather" : "suit"); if (scene === "awake") { c.st = "in"; C.dayCount(c.wake); await at(14.6); } else { c.st = "in"; c.wake = C.dayCount() + 2; await at(scene === "night" ? 23 : 11); }
    out.who = c.n + ", beside him " + c.rel.k + " " + c.rel.n; out.putBack = await stay(d.x + (d.x - lot.cx) * 0.4, d.z + (d.z - lot.cz) * 0.4, 0.2); await until(8, () => H.here() && H.here().at.some((q) => q.c === c)); if (scene === "day" || scene === "bed") await until(6, () => { const q = H.here() && H.here().at.find((x) => x.c === c); return q && q.kin && H.here().cop; });
    const inn = (q) => Math.abs(q.x - lot.cx) < lot.w / 2 + 1 && Math.abs(q.z - lot.cz) < (lot.d || lot.w) / 2 + 1, W = H.here(); out.found = (lot.building.name || "hospital") + ": " + (C.propBeds || []).filter(inn).length + " beds, " + (C.propSeats || []).filter(inn).length + " chairs, " + (W ? W.at.length : 0) + " in bed, " + (W ? W.at.filter((q) => q.kin).length : 0) + " beside them, officer " + !!(W && W.cop);
    const q = W && W.at.find((x) => x.c === c); if (!q) throw new Error("he does not lie there"); const b = q.b, fx = -b.hx, fz = -b.hz, rx = -b.hz, rz = b.hx, y = b.y;
    if (scene === "day") await lens({ x: b.x + fx * 3.1 + rx * 1.3, y: y + 1.75, z: b.z + fz * 3.1 + rz * 1.3 }, { x: b.x, y: y + 0.8, z: b.z });
    else { let side = 1; for (const s of [1, -1]) if (!(q.kin && Math.hypot(q.kin.pos.x - (b.x + rx * s), q.kin.pos.z - (b.z + rz * s)) < 0.9)) { side = s; break; } await stay(b.x + rx * side * 0.95 + fx * 0.3, b.z + rz * side * 0.95 + fz * 0.3, y + 0.05); await step(scene === "awake" ? 50 : 12); await lens({ x: b.x + rx * side * 2.2 + fx * 1.5, y: y + 1.8, z: b.z + rz * side * 2.2 + fz * 1.5 }, { x: b.x + b.hx * 0.4, y: y + 0.85, z: b.z + b.hz * 0.4 }); const I = C.interactions, cur = I && I.current && I.current(); out.row = cur && cur.kind; if (scene === "bed") H.act("ask"); if (C.cineCam && scene !== "awake") C.cineCam.active = false; await step(6); }
  } catch (e) { out.NOT_REACHED = String((e && e.message) || e); out.stack = String((e && e.stack) || "").split("\n").slice(0, 4); }
  Object.assign(out, { said: K.said.filter((l) => !/not heard/.test(l)).slice(-6), stars: g.wanted | 0, hour: +C.citySunHour().toFixed(1), took: ((performance.now() - T0) / 1000).toFixed(1) + " s" }); return out;
})()
