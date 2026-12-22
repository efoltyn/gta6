/* tools/run-page.js — A PRESIDENT ON THE RUN, in the real page (city/presrun.js). One scene a call, window.__rn = the
   scene; every call steps the sim itself. The coup is not played: the country is split at once (civilwar "partial"),
   he stands outside.
     call     (a fresh page) the friendly country rings him; the telephone in his hand
     speak    at the Capitol, on the air: the camera, what he can say
     heard    three things said: who comes over (news, soldiers on both sides)
     own      the two trucks that come to him, and the men beside him
     house    his own house from 260 m, the junta on the drive
     node ~/harness/out/gta6/wave3/scenes.mjs <outdir> --origin president --file tools/run-page.js --var __rn
       --scenes call,speak,heard,own,house --params device=phone                                                    */
(async () => {
  const C = window.CBZ, P = C.player, scene = window.__rn || "call", DT = 1 / 20, T0 = performance.now(), N = C.presRun, out = { scene, NOT_REACHED: null }, K = window.__rnK || (window.__rnK = { said: [], news: [] }), wall = () => (performance.now() - T0) / 1000;
  if (!K.hook) { K.hook = true; const f = C.speech.phone; C.speech.phone = function (l) { K.said.push(l); return f.apply(this, arguments); }; const O = C.presidentOffice, n = O.news; O.news = function (l, o) { K.news.push(l + (o && o.sub ? " | " + o.sub : "")); return n.apply(this, arguments); }; }
  const step = async (n) => { for (let i = 0; i < n && wall() < 17; i++) { C.stepSim(DT); P.hp = Math.max(P.hp || 0, 200); if (i % 20 === 19) await new Promise((r) => setTimeout(r, 0)); } }, until = async (s, ok) => { for (let i = 0; i < s / DT && wall() < 17; i++) { if (ok()) return true; await step(1); } return !!ok(); };
  const H = (x, z) => (C.floorAt ? C.floorAt(x, z) : 0), go = (x, z) => P.pos.set(x, H(x, z) + 0.1, z), face = (x, z) => { const a = Math.atan2(x - P.pos.x, z - P.pos.z); C.cam.yaw = a + Math.PI; C.cam.pitch = 0.1; if (C.playerChar) C.playerChar.group.rotation.y = a; };
  const lens = async (x, y, z, lx, ly, lz) => { const c = C.cineCam; if (!c || (C.cineBusy && C.cineBusy())) return; Object.assign(c, { active: true, rigid: null, snap: true, x, y, z, lx, ly, lz }); await step(1); }; if (C.cineCam && C.cineCam.active && !(C.cineBusy && C.cineBusy())) C.cineCam.active = false; if (C.setFPS) C.setFPS(false);
  const cap = () => C.address.places().find((p) => p.id === "capitol") || C.address.places().find((p) => p.id === "cityhall");
  try {
    if (!N) throw new Error("no presRun in this page");
    if (!N.on()) { C.cityHour(11); await step(10); const h = C.gov.holds(), q = cap(); go(q.at.x + 60, q.at.z + 60); await step(4); const r = C.civilwar.coup(h.id, "partial", null), fr = r && r.fracture; if (!fr || !N.start({ general: { name: "General Mensah" }, rebelId: fr.rebelId })) throw new Error("the country does not split: " + JSON.stringify(r && r.outcome)); }
    if (scene === "call") { const f = N.friend(); if (!f) { const id = C.polity.list("country").map((c) => c.id).find((c) => c !== C.gov.holds().id && !/rebels/.test(c)); C.relations.set(C.gov.holds().id, id, 45); out.madeFriend = id; } if (!(await until(55, () => C.phoneApps.ringing && C.phoneApps.ringing()))) out.NOT_REACHED = "nobody rings"; else { C.phoneApps.answer(); await step(30); const c = C.phoneApps.conv && C.phoneApps.conv(); out.call = c && { name: c.name, line: c.line, choices: (c.choices || []).map((q) => q.label) }; } }
    else if (scene === "speak") { if (C.phoneApps.hangup) try { C.phoneApps.hangup(); } catch (e) {} const q = cap(); go(q.at.x, q.at.z); face(q.at.x + Math.sin(q.face), q.at.z + Math.cos(q.face)); await step(14); out.near = (N.near() || {}).id; if (!N.begin()) throw new Error("he does not get on the air"); if (!(await until(9, () => C.address.options()))) out.NOT_REACHED = "nothing to say"; out.can = (C.address.options() || []).map((s) => s.label); const a = C.playerChar.group.rotation.y; await lens(P.pos.x + Math.sin(a) * 6.5 + Math.cos(a) * 2.6, P.pos.y + 2, P.pos.z + Math.cos(a) * 6.5 - Math.sin(a) * 2.6, P.pos.x, P.pos.y + 1.3, P.pos.z); }
    else if (scene === "heard") { for (const v of ["alive", "oath", "mercy", "end"]) { if (!(await until(6, () => C.address.options()))) break; const L = C.address.options(); C.address.choose(Math.max(0, L.findIndex((s) => s.verb === v))); await step(6); } if (!(await until(12, () => N.state().heard))) out.NOT_REACHED = "not heard"; await step(100); }
    else if (scene === "own") { if (!(await until(70, () => N._R() && N._R().told.arrived))) out.NOT_REACHED = "they have not come"; await step(60); const F = N._X.F, st = F && C.army.status(F); out.force = st && { men: st.men, vehicles: st.vehicles, d: Math.round(Math.hypot(st.x - P.pos.x, st.z - P.pos.z)) }; if (st) face(st.x, st.z); await step(2); }
    else if (scene === "house") { const s = C.presidency.site(), n = s.gate.z > s.cz ? 1 : -1; go(s.gate.x, s.cz + n * 262); await step(4); if (!(await until(14, () => N._X.home))) out.NOT_REACHED = "nobody holds it"; await step(120); face(s.cx, s.cz); await lens(s.gate.x + 9, 7, s.gate.z + n * 26, s.cx, 2, s.cz + n * 30); out.junta = (C.army.forces() || []).filter((f) => /junta/.test((f.spec && f.spec.name) || f.name || "")).length; }
    else throw new Error("no such scene");
  } catch (e) { out.NOT_REACHED = String(e && e.message || e); out.stack = String(e && e.stack || "").split("\n").slice(0, 4); }
  Object.assign(out, { moment: !out.NOT_REACHED, state: N && N.state(), said: K.said.slice(-5), news: K.news.slice(-5), alive: !P.dead, wall: +wall().toFixed(1) }); return JSON.stringify(out);
})()
