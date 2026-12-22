/* tools/frontier-people-page.js: who is in the street, in the real page. One expression that returns JSON (await it):
   index.html?mode=city&frontier=1&seed=90210, after PLAY. It steps the game itself; every scene can follow every other.
     window.__tp = "market"   Rivergate, Market Street at one, up the street
                   "cross"    where the two highways meet, at a quarter past one (dark's place)
                   "night"    Market Street at ten at night
                   "dock"     Dock Road at half past seven in the morning
                   "bottoms"  Bottoms Road at six in the evening
                   "southport" | "pinecrest" | "lantern" | "saltflats"   their main streets at one
                   "break"    the school yard at half past ten          "school"   three o'clock: out through the gate
                   "papers"   the queue at Nell's at half past eight    "hall"     before the hiring hall in Southport at one
                   "stop"     waiting for the coach at the crossing     "van"      a man carries boxes from his van to a shop
                   "dog"      Rivergate's dog                            "door"     somebody at his own door at seven, and what he says
                   "guests"   one or two people get out of a car and go into a shop; "back" the same people come out again
                   "who"      no picture: where everybody in the world is, town by town                                */
(async () => {
  const C = window.CBZ, F = C.frontier, P = C.player, what = String(window.__tp || "market");
  const step = async (s) => { for (let k = Math.round(s * 30); k > 0; k--) { C.stepSim(1 / 30); if (k % 30 === 0) await new Promise((q) => setTimeout(q, 0)); } }, H = Math.hypot;
  if (P.driving && C.cityExitVehicle) { C.cityExitVehicle(); await step(0.3); } if (C.controls && C.controls.open && C.controls.open()) C.controls.hide();
  C.game.wanted = 0; C.game.heat = 0; if (C.setFPS) C.setFPS(false);
  // who fires, and at whom (gunfx.js tracer): the last twenty, each man once a second
  const shots = C.__whoShoots || (C.__whoShoots = []); if (!C.__whoWrap && C.tracer) { const o = C.tracer; C.__whoWrap = 1; const say = (q) => !q ? "?" : q === C.player || q.isPlayer ? "HIM" : [q.name || q.kind || "?", q.job || q.archetype || "", q.gang ? "gang" : "", q.kind === "cop" || q.isCop ? "officer" : "", q._crowd ? "street" : "", q._occupySrc || q._venueStaff || "", q._scene || q._sceneRole ? "staged" : "", q.rampage ? "RAMPAGE" : "", q._killer ? "killer" : "", q.animal ? "animal" : "", q.state || ""].filter(Boolean).join(", "); C.tracer = function (a, b, p) { try { const s = p && p.shooter, P = C.player.pos, k = say(s), L = shots[shots.length - 1]; if (!L || L.who !== k || (C.now || 0) - L.t > 1000) { shots.push({ t: C.now || 0, who: p && p.byPlayer ? "HIM" : k, at: say((p && p.targetActor) || (s && (s.rage || s.target && s.target.pos && s.target))), m: a ? Math.round(Math.hypot(a.x - P.x, a.z - P.z)) : null }); if (shots.length > 20) shots.shift(); } } catch (e) {} return o.apply(this, arguments); }; }
  if (what === "who") {
    const by = {}, add = (k, w) => { const q = by[k] || (by[k] = {}); q[w] = (q[w] || 0) + 1; };
    for (const p of C.cityPeds || []) { if (!p || p.dead || !p.pos) continue; let b = "between the towns", bd = 520; F.places.forEach(([n, x, z]) => { const d = H(p.pos.x - x, p.pos.z - z); if (d < bd) { bd = d; b = n; } }); if (p.pos.y < -500 || p._parked || H(p.pos.x, p.pos.z) > 9000) b = "waiting, not in the world"; add(b, p.vendor ? "shops" : p._occupySrc || p.staffPost ? "posts" : p.gang ? "crews" : p._streetRig ? "street" : "others"); }
    return JSON.stringify({ people: (C.cityPeds || []).length, where: by, street: C.streetLife ? C.streetLife.audit().rows : null });
  }
  const see = (x, z, p) => { const y = Math.atan2(x - P.pos.x, z - P.pos.z); C.cam.yaw = y + Math.PI; C.cam.pitch = p == null ? 0.05 : p; if (C.playerChar) C.playerChar.group.rotation.y = y; };
  const put = (x, z) => { P.pos.set(x, Math.max(0, F.height(x, z)) + 0.05, z); P.vy = 0; if (C.bodyTeleported) C.bodyTeleported(P); }, near = (x, z, q) => C.streetLife.inspect().filter((o) => H(o.x - x, o.z - z) < q);
  const E = { break: 10.4, school: 14.85, papers: 8.5, hall: 13.1, stop: 9, van: 11, guests: 11.5, back: 11.5, dog: 11, door: 19 }[what];
  if (E != null) {
    const X = 0, Z = 600, Wk = F.walks(what === "hall" ? 12 : 14), day = C.dayCount ? C.dayCount() : 1; if (/break|school/.test(what) && C.dayCount) { let q = day; while ((q + 1) % 7 > 4) q++; if (q !== day) C.dayCount(q); }
    C.cityHour(E); let at, from, out = {};
    if (/break|school/.test(what)) { at = [X + 72, Z + 34]; from = [X + 60, Z + 14]; } else if (what === "stop") { const q = Wk.places.find((o) => o.type === "bus"); at = [q.x + 1.4, q.z]; from = [q.x - 8, q.z + 9]; }
    else if (/papers|hall/.test(what)) { const d = Wk.doors.find((o) => (what === "papers" ? /GATE NEWS/ : /HIRING/).test(o.name)); at = [d.x + d.nx, d.z + d.nz]; from = [d.x + d.nx * 9 - d.nz * 7, d.z + d.nz * 9 + d.nx * 7]; }
    else if (/van|guests|back/.test(what)) { at = [X + 148, Z - 60]; from = [X + 148, Z - 28]; }
    else if (what === "dog") { const q = F.dogHome(14, 11); at = [q.x, q.z]; from = [q.x + 9, q.z + 5]; out.home = at.map(Math.round); }
    else { const q = (C.cityStaffPosts ? C.cityStaffPosts() : []).find((o) => o.id === "frontier14:door0"); if (!q) return JSON.stringify({ scene: what, err: "nobody posted at his door" }); at = [q.x, q.z]; from = [q.x + Math.sin(q.face) * 3.6, q.z + Math.cos(q.face) * 3.6]; out.who = q; const M = F.data.locals || (F.data.locals = {}), m = M["14:door0"] || (M["14:door0"] = { n: 0, d: -99, k: 1 }); m.n = 2; m.d = -99; }
    // he stands where people stand, on a pavement, never in a lane: put down in front of the traffic he made the accident himself
    const seg = Wk.edges.filter((e) => !e[2]).map((e) => [Wk.nodes[e[0]], Wk.nodes[e[1]]]), foot = (x, z, lo) => { let b = null, bd = 1e9; for (const [p, q] of seg) { const dx = q[0] - p[0], dz = q[1] - p[1], L = dx * dx + dz * dz || 1; for (const t of [Math.max(0, Math.min(1, ((x - p[0]) * dx + (z - p[1]) * dz) / L)), 0, 0.5, 1]) { const u = p[0] + dx * t, v = p[1] + dz * t, d = H(u - x, v - z); if (d < bd && H(u - at[0], v - at[1]) >= (lo || 0)) { bd = d; b = [u, v]; } } } return b || [x, z]; };
    if (!/break|school|van|guests|back/.test(what)) from = foot(from[0], from[1], what === "door" ? 2.2 : 5); const far = foot(at[0] + (from[0] - at[0]) * 4, at[1] + (from[1] - at[1]) * 4, 42);
    // (and what frightens a street is written down: what, how far off, how loud)
    const ev = C.__tpEv || (C.__tpEv = []); ev.length = 0; if (!C.__tpWrap && C.cityPostEvent) { const o = C.cityPostEvent; C.__tpWrap = 1; C.cityPostEvent = function (e) { if (e && e.pos) ev.push([e.type || "?", Math.round(H(e.pos.x - P.pos.x, e.pos.z - P.pos.z)) + " m", e.intensity || 1]); if (ev.length > 40) ev.shift(); return o.apply(this, arguments); }; }
    const kids = () => near(at[0], at[1], 14).filter((o) => o.kid).length, fleeing = () => C.streetLife.inspect().filter((o) => o.mode === 6).length;
    // (from farther off and looking away, so that whoever belongs there can be there; then he walks up)
    if (C.streetLife.reset) C.streetLife.reset(); put(far[0], far[1]); see(far[0] * 2 - at[0], far[1] * 2 - at[1]); await step(6); put(from[0], from[1]); see(at[0], at[1]); await step(1.5);
    if (what === "school") { out.at1452 = kids(); C.cityHour(15.0); const L = []; for (let k = 0; k < 7; k++) { await step(2); L.push(kids()); } out.everyTwoSeconds = L; see(X + 72, Z + 24); }
    if (what === "van") { const V = F.van; V.wait = 0; let s = 0; for (; s < 130 && !(V.phase === "carry" && V.leg === 1 && V.trip > 0); s += 2) { if (V.phase === "carry" && !out.near) { out.near = 1; const j = V.job.door; put(j.x + j.nx * 7 + j.nz * 5, j.z + j.nz * 7 - j.nx * 5); } see(V.job ? V.job.door.x : at[0], V.job ? V.job.door.z : at[1]); await step(V.phase === "carry" ? 0.5 : 2); if (V.phase === "carry") s -= 1.5; } out = { driver: V.man ? [V.man.name, V.man.job || "", V.man._npcAttached ? "seated" : "on foot"] : null, phase: V.phase, trip: V.trip, stack: V.stack.length, shop: V.last, why: V.why, box: !!V.box, secs: s }; if (V.man) see(V.man.pos.x, V.man.pos.z); }
    if (/guests|back/.test(what)) {
      const V = F.visit; F.van.wait = 1e3; if (what === "guests" || !V.phase) { V.phase = ""; V.wait = 0; } let s = 0, near2 = 0; const want = () => V.phase === "visit" && (what === "guests" ? V.leg === 0 : V.leg >= 2);
      for (; s < 190 && !want(); s += 1) { if (V.job && V.phase === "stop" && !near2) { near2 = 1; const j = V.job, q = foot(j.x - j.fx * 8, j.z - j.fz * 8, 6); put(q[0], q[1]); } if (V.job) see(V.job.x, V.job.z, 0.05); await step(1); }
      await step(what === "guests" ? 1.2 : 0.8); const m = V.man; if (m) see((m.pos.x + V.car.pos.x) / 2, (m.pos.z + V.car.pos.z) / 2, 0.05); out = { phase: V.phase, leg: V.leg, why: V.why, car: V.car && V.car.model.name, who: [V.man, V.two].filter(Boolean).map((q) => q.name + " " + [q.pos.x, q.pos.z].map(Math.round)), shop: V.job && V.job.name, door: V.job && [V.job.door.x, V.job.door.z].map(Math.round), carAt: V.car && [V.car.pos.x, V.car.pos.z].map(Math.round), carries: !!V.box, secs: s }; F.van.wait = 20;
    }
    if (what === "dog") { const d = F.townDogs.get(14); out = { dog: d && !d.gone ? [d.breed, d.pos.x.toFixed(1), d.pos.z.toFixed(1)] : null }; if (d && d.pos) { at = [d.pos.x, d.pos.z]; const q = foot(d.pos.x, d.pos.z, 3.4); put(q[0], q[1]); see(d.pos.x, d.pos.z, 0.16); await step(0.8); see(d.pos.x, d.pos.z, 0.16); out.away = +H(d.pos.x - P.pos.x, d.pos.z - P.pos.z).toFixed(1); } }
    if (what === "door") { const q = out.who; out = { there: !!q.ped, name: q.ped && q.ped.name, known: q.ped && q.ped.nameKnown }; see(at[0], at[1]); await step(1.2); }
    await step(0.3); const L = near(at[0], at[1], 14); out.fleeing = fleeing(); out.running = (C.cityPeds || []).filter((q) => q && !q.dead && q.pos && H(q.pos.x - P.pos.x, q.pos.z - P.pos.z) < 14 && (q.speed || 0) > 2.6).map((q) => [q.name, q.state || "", +(q.speed || 0).toFixed(1), q._crowd ? "street" : q.job || ""]).slice(0, 5); out.frights = ev.slice(-6); out.shots = shots.slice(-6).map((q) => q.who + " -> " + q.at + " (" + q.m + " m)"); out.siren = !!(C.streetLife.sheltering && C.streetLife.sheltering()); return JSON.stringify(Object.assign({ scene: what, hour: +C.cityHour().toFixed(2), there: L.length, children: L.filter((o) => o.kid).length, kinds: L.reduce((m, o) => (m[o.kind] = (m[o.kind] || 0) + 1, m), {}), at: [P.pos.x, P.pos.z].map((v) => +v.toFixed(1)) }, out));
  }
  const S = { market: [14, 148, -52, 149, -150, 13], cross: [14, 7, 24, 4, -120, 13.25], night: [14, 148, -52, 149, -150, 22], dock: [14, 160, 60, 150, 150, 7.5], bottoms: [14, -40, 102, -130, 96, 18], southport: [12], pinecrest: [2], lantern: [5], saltflats: [1] }[what];
  if (!S) return JSON.stringify({ scene: what, err: "no such scene" });
  const i = S[0], [, X, Z] = F.places[i]; let a, b, h = S[5] || 13;
  if (S.length > 2) { a = [X + S[1], Z + S[2]]; b = [X + S[3], Z + S[4]]; } else { const L = F.layoutOf(i), m = (L.lanes.find((l) => l.main) || L.lanes[0]).pts, k = Math.round(m.length * 0.35); a = m[k]; b = m[Math.min(m.length - 1, k + Math.round(m.length * 0.3))]; }
  C.cityHour(h); P.pos.set(a[0], Math.max(0, F.height(a[0], a[1])) + 0.05, a[1]); P.vy = 0; if (C.bodyTeleported) C.bodyTeleported(P);
  const look = () => { const y = Math.atan2(b[0] - P.pos.x, b[1] - P.pos.z); C.cam.yaw = y + Math.PI; C.cam.pitch = 0.06; if (C.playerChar) C.playerChar.group.rotation.y = y; };
  // (nobody is made where he can be seen: a look the other way first, as if one had come up the street)
  C.cam.yaw = Math.atan2(b[0] - a[0], b[1] - a[1]); await step(7); look(); await step(5); look(); await step(0.2);
  const N = C.streetLife.inspect(), fx = Math.sin(C.cam.yaw + Math.PI), fz = Math.cos(C.cam.yaw + Math.PI), d = (q) => H(q.x - P.pos.x, q.z - P.pos.z), A = C.streetLife.audit();
  return JSON.stringify({ scene: what, town: F.places[i][0], hour: +C.cityHour().toFixed(2), street: { target: A.target, all: N.length, within60: N.filter((q) => d(q) < 60).length, before: N.filter((q) => d(q) < 90 && ((q.x - P.pos.x) * fx + (q.z - P.pos.z) * fz) / (d(q) || 1) > 0.8).length, rigs: A.rigs, kinds: A.kinds }, sites: C.streetLife.sites().map((s) => [s.key, s.edges, s.spots]), cars80: (C.cityCars || []).filter((c) => c.pos && H(c.pos.x - P.pos.x, c.pos.z - P.pos.z) < 80).length, stepMs: A.stepMs });
})()
