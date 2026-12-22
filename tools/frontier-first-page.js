/* tools/frontier-first-page.js: the first hour, in the real page. One expression that returns JSON (await it):
   index.html?mode=city&frontier=1&seed=90210, a NEW life (it calls F.arrive itself), after PLAY. It steps the game itself.
     window.__fh = "arrive"   what one sees in the first second
                   "ask"      twelve seconds later, nearer to her: what she wants
                   "coach"    the coach pulling out
                   "ride"     in her truck, she beside one (it puts one at the wheel), on the highway
                   "town"     the same before the motel
                   "ray"      the man with the car, by Rivergate's motel
                   "stopnight" the stop at ten at night, the White House lit behind                            */
(async () => {
  const C = window.CBZ, F = C.frontier, P = C.player, N = F.nell, S = F.stop, what = String(window.__fh || "arrive");
  const step = async (s) => { for (let k = Math.round(s * 30); k > 0; k--) { C.stepSim(1 / 30); if (k % 30 === 0) await new Promise((q) => setTimeout(q, 0)); } }, look = (x, z, p) => { const y = Math.atan2(x - P.pos.x, z - P.pos.z); C.cam.yaw = y + Math.PI; C.cam.pitch = p == null ? 0.05 : p; if (C.playerChar) C.playerChar.group.rotation.y = y; };
  const put = (x, z) => { P.pos.set(x, 0.05, z); P.vy = 0; if (C.bodyTeleported) C.bodyTeleported(P); };
  // (every scene can follow every other in one page: out of the truck first, whatever card is up put away, and she is where she is)
  const card = () => { const k = C.controls; if (k && k.open && k.open()) k.hide(); };
  // (climbing out takes him two seconds, and until then the door has him: a scene that set him down elsewhere at once left him at the truck)
  if (P.driving && C.cityExitVehicle) { C.cityExitVehicle(); await step(3); } card();
  const hurt = C.__fhHurt || (C.__fhHurt = []); if (!C.__fhWrap && C.cityHurtPlayer) { const o = C.cityHurtPlayer; C.__fhWrap = 1; C.cityHurtPlayer = function (d, x, z, why, hs, by) { hurt.push([Math.round(d), why || "", by ? (by.name || by.kind || "?") + ", " + (by.job || by.archetype || "") + (by.weapon ? ", " + by.weapon : "") + (by.inCar ? ", in a car" : "") : "nobody"]); return o.apply(this, arguments); }; } hurt.length = 0;
  if (C.setFPS) C.setFPS(false); C.cityHour(what === "stopnight" ? 22 : 10.3); C.game.wanted = 0; C.game.heat = 0;
  if (C.camFreeLook) C.camFreeLook(false); if (C.carFpSetView) C.carFpSetView(false); const hers = () => C.cityPeds.filter((p) => p._nell && !p.dead).length, seen = () => (C.controls && C.controls.open && C.controls.open()) || "";
  if (what === "ray") {
    C.cityHour(13); const m = (C.cityMotels ? C.cityMotels() : []).map((q) => q.lot.building.door).filter(Boolean).sort((a, b) => Math.hypot(a.x, a.z - 600) - Math.hypot(b.x, b.z - 600))[0];
    put(m.x - m.nx * 46, m.z - m.nz * 46); look(m.x - m.nx * 90, m.z - m.nz * 90); let r = null; for (let i = 0; i < 24 && !r; i++) { await step(0.5); r = C.cityPeds.find((p) => p.name === "Ray" && !p.dead); }
    if (r) { put(r.pos.x - m.nx * 3 + m.nz * 1.2, r.pos.z - m.nz * 3 - m.nx * 1.2); look(r.pos.x, r.pos.z); await step(1.5); look(r.pos.x, r.pos.z); await step(0.3); } card();
    return JSON.stringify({ scene: what, ray: r ? [r.pos.x, r.pos.z].map((v) => +v.toFixed(1)) : false, motel: [m.x, m.z].map(Math.round), at: [P.pos.x, P.pos.z].map((v) => +v.toFixed(1)), driving: !!P.driving, bar: [...document.querySelectorAll("#survVerbs.show .svbtn")].map((b) => b.textContent).reverse() });
  }
  if (what === "stopnight") { put(S.x + 9, S.z + 9); look(S.x + 60, S.z + 60); await step(8); look(740, -900, 0.03); await step(1); card(); return JSON.stringify({ scene: what, at: [P.pos.x, P.pos.z].map((v) => +v.toFixed(1)), driving: !!P.driving, dead: !!P.dead, hurt: hurt.slice(0, 8) }); }
  F.arrive(C.game); await step(what === "arrive" ? 1.2 : what === "coach" ? 7.5 : 5);
  if (what === "coach") { look(S.x + 24, S.z - 11); await step(0.4); }
  if (what === "ask" && N.ped) { put(N.ped.pos.x - 3.2, N.ped.pos.z + 0.6); look(N.ped.pos.x, N.ped.pos.z); await step(8); look(N.ped.pos.x, N.ped.pos.z); await step(0.3); }
  if (/^(ride|town)$/.test(what)) {
    put(N.ped.pos.x - 1.5, N.ped.pos.z); F.nellYes(); await step(1); if (C.cityEnterVehicle) C.cityEnterVehicle(N.car);
    for (let i = 0; i < 40 && !(N.in && P.driving) && N.phase === "go"; i++) { await step(0.5); card(); }
    if (!N.in) return JSON.stringify({ scene: what, err: "she never got in", phase: N.phase, driving: !!P.driving, arc: !!N.ped._cbzArc, state: N.ped.state, at: [N.ped.pos.x, N.ped.pos.z].map((v) => +v.toFixed(1)), truck: [N.car.pos.x, N.car.pos.z].map((v) => +v.toFixed(1)), hurt: hurt.slice(0, 6) });
    const c = N.car, x = what === "town" ? 190 : S.x - 40; c.pos.x = x; c.pos.z = -694; if (c.group) c.group.position.set(x, c.group.position.y, -694); c.heading = -Math.PI / 2; P.pos.x = x; P.pos.z = -694; await step(what === "town" ? 3 : 2.4); card();
    // from her side and a little from the front: she sits on the right, he drives west, so the eye stands north-west of it
    if (C.camFreeLook) C.camFreeLook(true); look(P.pos.x + 16, P.pos.z + 40, 0.02); await step(0.5); look(P.pos.x + 16, P.pos.z + 40, 0.02); await step(0.1);
    // ("ride": out of his own eyes, over to her)
    if (what === "ride" && C.carFpSetView) { C.carFpSetView(true); await step(0.3); look(P.pos.x - 5, P.pos.z - 14, 0.04); await step(0.4); look(P.pos.x - 5, P.pos.z - 14, 0.04); await step(0.1); }
  }
  return JSON.stringify({ scene: what, at: [P.pos.x, P.pos.y, P.pos.z].map((v) => +v.toFixed(1)), cash: C.game.cash, hour: +C.cityHour().toFixed(2), card: seen(), nells: hers(), wheel: N.ped && C.interactions && C.interactions.candidateFor(N.ped) ? C.interactions.wheelOf(C.interactions.candidateFor(N.ped)).map((o) => o.label).slice(0, 4) : null, nell: N.ped ? { phase: N.phase, in: !!N.in, at: [N.ped.pos.x, N.ped.pos.z].map((v) => +v.toFixed(1)), lines: N.k } : null, truck: N.car ? [N.car.pos.x, N.car.pos.z].map((v) => +v.toFixed(1)) : null, driving: !!P.driving, bar: [...document.querySelectorAll("#survVerbs.show .svbtn")].map((b) => b.textContent).reverse(), hurt: hurt.slice(0, 6) });
})()
