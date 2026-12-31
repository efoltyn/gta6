/* tools/radio-page.js — ONE VOICE AT NIGHT (city/nightradio.js). Evaluated in the page (Gang City), one scene a call, window.__up = the scene. Every call steps the sim itself.
   Set by hand: the hour (ten in the evening), and two who died by day, through the game's own cityKillPed: one by you and seen by nobody who tells (she is MISSING), one on the road (he is DEAD). Everything it says it says by itself; `told` is all of it.
     car      you sit in a car, the game's own camera behind it: the line on the car, none on a button; the last line is her mother's
     wheel    the same from the driver's seat
     room     the cheap room of the motel: the set on the nightstand beside the lamp, the line over it, the row with the switch
     window   you walk by a lit house and a voice comes out of it
   `clear` counts the buttons the line lies on (0). */
(async () => {
  const C = window.CBZ, P = C.player, g = C.game, R = C.nightRadio, scene = window.__up || "car", DT = 1 / 20, T0 = performance.now(), out = { scene, NOT_REACHED: null }, K = window.__nrK || (window.__nrK = { told: [] });
  if (!K.hook) { K.hook = true; const f = C.speech.say; C.speech.say = function (p, l, o) { const r = f.apply(this, arguments); if (r && o && o.radio) K.told.push(l); return r; }; } K.told.length = 0;
  const step = async (n) => { for (let i = 0; i < n; i++) { C.stepSim(DT); if (i % 40 === 39) await new Promise((r) => setTimeout(r, 0)); } };
  const until = async (s, ok) => { for (let i = 0; i < s / DT; i++) { if (ok()) return true; await step(1); } return !!ok(); };
  const put = (x, z, y) => { P.pos.set(x, y == null ? (C.floorAt ? C.floorAt(x, z, 60) || 0 : 0) : y, z); P.vy = 0; P.grounded = true; P.hp = P.maxHp || 200; if (C.playerChar) C.playerChar.group.position.copy(P.pos); };
  const stay = async (x, z, y) => { let back = -1; for (let i = 0; i < 14; i++) { if (Math.hypot(P.pos.x - x, P.pos.z - z) > 2.5) { put(x, z, y); back++; } await step(5); } return back; };
  const lens = async (a, b) => { const c = C.cineCam; if (!c) return; Object.assign(c, { active: true, rigid: null, snap: true, x: a.x, y: a.y, z: a.z, lx: b.x, ly: b.y, lz: b.z }); await step(2); }, at = async (h) => { C.dayPhase(((h - 6) / 24 + 1) % 1); await step(6); };
  const calm = () => { g.wanted = 0; g.heat = 0; if (C.clearCityCops) C.clearCityCops(); for (const p of C.cityPeds) { p.alarmed = 0; if (p.state === "flee") p.state = "walk"; } };
  if (C.cineCam) C.cineCam.active = false; if (C.setFPS) C.setFPS(false);
  try {
    if (!R) throw new Error("no radio"); const M = C.cityMissed, page = R._page(); page.off.car = page.off.room = 0;
    if (!M._all().some((c) => c.st === "open" && !c.found) || !page.n) {
      await at(16); await step(20); const near = C.cityPeds.filter((p) => !p.dead && p.name && /\w \w/.test(p.name) && !p.child && !p.gang && !p.cop && (p.kind == null || p.kind === "civilian") && !p._parked && !p.culled && !p.vendor).sort((a, b) => Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z) - Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z)); if (near.length < 2) throw new Error("nobody in the street");
      put(near[0].pos.x + 3, near[0].pos.z); await step(2); C.cityKillPed(near[0], { byPlayer: true, fromX: P.pos.x, fromZ: P.pos.z, force: 4 }, "shot"); C.cityKillPed(near[1], { byPlayer: false, attacker: null, force: 2 }, "run over by a car"); calm(); await until(66, () => R._page().n >= 2); calm();
    }
    out.day = { dead: page.n, names: page.who.map((q) => q.join(", ")), missing: M._all().filter((c) => c.st === "open" && !c.found).map((c) => c.n) };
    await at(22); calm(); R._again(); K.told.length = 0; const word = /back in ten minutes/;
    const buttons = () => { const s = document.querySelector("#speech .say.radio"); if (!s) return "no line"; const b = s.getBoundingClientRect(); out.line = s.textContent + " at " + [b.left, b.top, b.right, b.bottom].map(Math.round).join(",") + " of " + innerWidth + "x" + innerHeight; return [...document.querySelectorAll("#tveh button,#tveh .tv-btn,#tbtns button,#hotbar,#tExit,#cRadar,#hudPauseBtn,.svbtn")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 2 && getComputedStyle(e).visibility !== "hidden" && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top; }).map((e) => e.id || e.className); };
    if (scene === "car" || scene === "wheel") {
      if (!P.driving) { const c = (C.cityCars || []).filter((q) => q && !q.dead && !q.player && !q.npcDriver && q.pos && !/motorcycle|boat|helicopter/.test((q.group && q.group.userData.carStyle) || "")).sort((a, b) => Math.hypot(a.pos.x - P.pos.x, a.pos.z - P.pos.z) - Math.hypot(b.pos.x - P.pos.x, b.pos.z - P.pos.z))[0]; if (!c) throw new Error("no car"); await stay(c.pos.x + 2, c.pos.z); C.cityEnterVehicle(c, { instant: true }); await until(5, () => P.driving); if (!P.driving) throw new Error("the car did not take you"); calm(); }
      out.car = P._vehicle && P._vehicle.group && P._vehicle.group.userData.carStyle; if (scene === "wheel" && C.setFPS) C.setFPS(true); await step(20); out.where = (R.where() || {}).k || "nowhere";
      if (!(await until(80, () => word.test(K.told[K.told.length - 1] || "")))) out.NOT_REACHED = "her mother was not heard"; await step(8); out.clear = buttons();
    } else if (scene === "room") {
      if (P.driving && C.cityExitVehicle) C.cityExitVehicle(); if (!C.cityMotels().length && C.cityMotelEnsure) { C.cityMotelEnsure(); await step(5); } const e0 = C.cityMotels()[0]; if (!e0) throw new Error("no motel"); await stay(e0.lot.cx, e0.lot.cz, 0.2); await until(6, () => C.cityMotels().some((e) => e.M && e.M.lets.length)); const e = C.cityMotels().find((q) => q.M && q.M.lets.length); if (!e) throw new Error("not built");
      const r = e.M.lets.find((q) => q.grade === "cheap") || e.M.lets[0], at2 = (x, z, h) => Object.assign(C.cityMotelNight.kit.at(r, [x, z]), { y: (r.gy || 0) + h }), p = at2(-0.9, -0.55, 0.05); await stay(p.x, p.z, p.y); out.where = (R.where() || {}).k || "nowhere"; await until(12, () => K.told.length > 2); P.pos.x = p.x; P.pos.z = p.z; await lens(at2(0.3, 0.9, 1.45), at2(-1.75, 0.1, 0.8)); await step(6); const cur = C.interactions && C.interactions.current && C.interactions.current(); out.row = cur && cur.kind; out.clear = buttons();
    } else if (scene === "window") {
      if (P.driving && C.cityExitVehicle) C.cityExitVehicle(); const A = C.city.arena, X = A.annex || {}, L = [A.homeLots, A.lots, X.homeLots, X.lots].filter(Array.isArray).flat().filter((l) => l && l.building && l.building.w > 0 && C.household.lit(l) === true); out.lit = L.length; let src = null;
      for (const l of L) { const b = l.building, d = b.door || { x: l.cx, z: l.cz + b.d / 2 }, bx = b.ox == null ? l.cx : b.ox, bz = b.oz == null ? l.cz : b.oz, k = Math.hypot(d.x - bx, d.z - bz) || 1, x = d.x + (d.x - bx) / k * 4.5, z = d.z + (d.z - bz) / k * 4.5; P.pos.set(x, P.pos.y, z); if ((R.where() || {}).k === "window") { src = { x, z, fx: (d.x - bx) / k, fz: (d.z - bz) / k }; break; } }
      if (!src) throw new Error("no lit house with a radio on, of " + L.length); out.putBack = await stay(src.x, src.z); out.where = (R.where() || {}).k || "nowhere"; await until(12, () => K.told.length > 2); const v = R._v; await lens({ x: src.x + src.fx * 3.2 + src.fz * 1.6, y: P.pos.y + 2.1, z: src.z + src.fz * 3.2 - src.fx * 1.6 }, { x: v.x, y: v.y + 0.3, z: v.z }); await step(4); out.clear = buttons();
    } else throw new Error("no such scene");
  } catch (e) { out.NOT_REACHED = String((e && e.message) || e); out.stack = String((e && e.stack) || "").split("\n").slice(0, 4); }
  Object.assign(out, { told: K.told.slice(), hour: +C.citySunHour().toFixed(1), took: ((performance.now() - T0) / 1000).toFixed(1) + " s" }); return out;
})()
