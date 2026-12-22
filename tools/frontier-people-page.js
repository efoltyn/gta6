/* tools/frontier-people-page.js: who is in the street, in the real page. One expression that returns JSON (await it):
   index.html?mode=city&frontier=1&seed=90210, after PLAY. It steps the game itself; every scene can follow every other.
     window.__tp = "market"   Rivergate, Market Street at one, up the street
                   "cross"    where the two highways meet, at a quarter past one (dark's place)
                   "night"    Market Street at ten at night
                   "dock"     Dock Road at half past seven in the morning
                   "bottoms"  Bottoms Road at six in the evening
                   "southport" | "pinecrest" | "lantern" | "saltflats"   their main streets at one
                   "who"      no picture: where everybody in the world is, town by town                                */
(async () => {
  const C = window.CBZ, F = C.frontier, P = C.player, what = String(window.__tp || "market");
  const step = async (s) => { for (let k = Math.round(s * 30); k > 0; k--) { C.stepSim(1 / 30); if (k % 30 === 0) await new Promise((q) => setTimeout(q, 0)); } }, H = Math.hypot;
  if (P.driving && C.cityExitVehicle) { C.cityExitVehicle(); await step(0.3); } if (C.controls && C.controls.open && C.controls.open()) C.controls.hide();
  C.game.wanted = 0; C.game.heat = 0; if (C.setFPS) C.setFPS(false);
  if (what === "who") {
    const by = {}, add = (k, w) => { const q = by[k] || (by[k] = {}); q[w] = (q[w] || 0) + 1; };
    for (const p of C.cityPeds || []) { if (!p || p.dead || !p.pos) continue; let b = "between the towns", bd = 520; F.places.forEach(([n, x, z]) => { const d = H(p.pos.x - x, p.pos.z - z); if (d < bd) { bd = d; b = n; } }); if (p.pos.y < -500 || p._parked || H(p.pos.x, p.pos.z) > 9000) b = "waiting, not in the world"; add(b, p.vendor ? "shops" : p._occupySrc || p.staffPost ? "posts" : p.gang ? "crews" : p._streetRig ? "street" : "others"); }
    return JSON.stringify({ people: (C.cityPeds || []).length, where: by, street: C.streetLife ? C.streetLife.audit().rows : null });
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
