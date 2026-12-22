/* WHO IS OUT AFTER DARK, photographed.

     ba --preset night-danger --before-ref 23a20de6a            Gang City
     ba --preset night-danger --before-ref 23a20de6a --subjects followed,asked

   One in the morning, no moon, $1200 in his pocket, the darkest lived-in block
   of town, the game's own camera. The street is run (not posed) until the thing happens.
     waiting   three men in a dark place, from where you would come (your torch)
     followed  looking back along the street at who is behind you
     asked     the man who talks, and the others where you would run
     corner    a crew on its corner, under the lamp, from down the street
     beggar    the homeless man at arm's length
     bench     woken on a bench by a hand in your pocket
     window    woken in the car
   The before side has none of it: the same place at the same hour.
   What to judge: do they read as people with a reason (spacing, facing, hands),
   is anybody in the ground, in a wall or on top of another, can you see enough. */
const S = (id, label, o) => Object.assign({ id, label, focus: label }, o);
const subjects = [
  S("waiting", "They wait where it is dark", { want: "lurk", torch: true }), S("followed", "Somebody is walking behind you", { want: "follow" }),
  S("asked", "Everything in your pockets", { want: "scene" }), S("corner", "A crew on its corner", { want: "corner" }),
  S("beggar", "He came over", { want: "beggar" }), S("bench", "A hand in your pocket", { want: "bench" }), S("window", "Somebody at the window", { want: "window" }),
];
async function stage(input) {
  const C = window.CBZ, s = input.subject, wait = (n) => new Promise((r) => setTimeout(r, n));
  let M = window.__danger;
  if (!M) {
    C.CONFIG.CITY_HITMAN_CAMPAIGN = false; C.CONFIG.GANG_PERSIST = false;
    for (let i = 0; i < 900 && !C.bootComplete; i++) await wait(200);
    if (C.game.state !== "playing") C.startRun();
    for (let i = 0; i < 600 && C.game.state !== "playing"; i++) await wait(200);
    if (!C.city || !C.city.arena) return { ok: false, err: "the city did not load" };
    window.requestAnimationFrame = () => 0; await wait(300);
    const A = C.city.arena, c = { x: C.player.pos.x, z: C.player.pos.z };
    // one in the morning first, and a moment of it: then "dark" means what the game means by it
    C.dayCount(6); C.dayPhase(((1 - 6) / 24 + 1) % 1); for (let i = 0; i < 20; i++) C.stepSim(1 / 30);
    let at = null, best = -1e9; const G = (x, z) => (A.groundHeightAt ? A.groundHeightAt(x, z) : 0), lightAt = C.lightAt || (() => 0.1);
    for (const l of A.shopLots || []) { if (Math.hypot(l.cx - c.x, l.cz - c.z) > 600) continue; for (let k = 0; k < 8; k++) {
      const x = l.cx + Math.sin(k * 0.785) * ((l.w || 24) / 2 + 6), z = l.cz + Math.cos(k * 0.785) * ((l.d || 24) / 2 + 6), q = C.alleyGapAt ? C.alleyGapAt(x, z) : { inside: false };
      if (q.inside || (C.cityNav && C.cityNav.indoorLotAt && C.cityNav.indoorLotAt(x, z))) continue;
      const D = A.districtAt ? A.districtAt(x, z) : null, v = 1 - lightAt(x, z, G(x, z)) + (D && /projects|industrial/.test(D.kind) ? 0.3 : 0) - Math.hypot(x - c.x, z - c.z) / 3000; if (v > best) { best = v; at = { x, z }; }
    } }
    M = window.__danger = { A, at };
    const canvas = C.renderer.domElement; M.hide = () => { for (const el of document.body.children) if (el !== canvas && !el.contains(canvas)) el.style.visibility = "hidden"; };
  }
  const A = M.A, P = C.player, g = C.game, NS = C.nightStreet, gy = (x, z) => (A.groundHeightAt ? A.groundHeightAt(x, z) : 0);
  C.dayCount(6); C.dayPhase(((1 - 6) / 24 + 1) % 1);
  if (NS) NS.reset(); if (P.driving && C.cityExitVehicle) C.cityExitVehicle(); if (P._propSeat && C.propStand) C.propStand(P, { instant: true });
  if (C.playerFlashlight) C.playerFlashlight.set(false);
  g.cash = 1200; g.wanted = 0; g.tired = 80; g.cityInv = g.cityInv || {}; g.cityInv.Flashlight = 1; if (C.cityHolster) { try { C.cityHolster(true); } catch (e) {} }
  let at = M.at, a = 0;
  P.pos.set(at.x, gy(at.x, at.z) + 0.1, at.z);
  const state = () => (NS ? NS.state() : { pack: null, beggar: null });
  const step = (secs, speed, stop) => { for (let i = 0; i < secs * 30; i++) {
    if (speed) { const x = P.pos.x + Math.sin(a) * speed / 30, z = P.pos.z + Math.cos(a) * speed / 30, q = C.alleyGapAt ? C.alleyGapAt(x, z) : { inside: false }; if (q.inside || Math.abs(gy(x, z) - P.pos.y) > 1.5) a += 0.35; else { a += 0.0008; P.pos.set(x, gy(x, z) + 0.05, z); } P.speed = speed; if (C.cam) C.cam.yaw = a + Math.PI; }
    P.hp = P.maxHp || 200; P.dead = false; g.wanted = 0; try { C.stepSim(1 / 30); } catch (e) {} if (stop && stop()) return true; } return false; };
  step(3, 0);
  let look = null, found = true, who = null; const k = () => NS && NS.pack();
  if (s.want === "corner") {
    const G = (C.cityGangs || []).filter((q) => q && !q.isPlayer && q.turf && q.turf.length && q.members && q.members.length > 3)[0], l = G && G.turf[0];
    if (l) { P.pos.set(l.cx + 26, gy(l.cx + 26, l.cz + 26) + 0.1, l.cz + 26); step(26, 0); const m = (C.cityPeds || []).filter((p) => p._nightCorner); who = m[0]; found = m.length > 1; look = who ? who._nightCorner : { x: l.cx, z: l.cz }; }
  } else if (s.want === "bench" || s.want === "window") {
    if (s.want === "window" && C.cityAddParkedCar) { const car = M.car || (M.car = C.cityAddParkedCar(at.x, at.z, 0.6, { modelName: "Bison Vista", color: 0x6b7280 })); try { C.cityEnterVehicle(car, { instant: true }); } catch (e) {} step(1, 0); }
    if (NS) { const fade = C.hmFade; C.hmFade = (cb) => cb(); for (let i = 0; i < 14 && !k(); i++) { g.cash = 1200; C.dayCount(20 + i); C.dayPhase(((23 - 6) / 24)); NS.reset(); NS.rough(s.want === "bench" ? "bench" : "car"); } C.hmFade = fade; found = !!k(); step(1.6, 0); C.dayCount(6); C.dayPhase(((3 - 6) / 24 + 1) % 1); step(0.1, 0); }
    look = P.pos;
  } else if (NS) {
    NS.force(); let by = false;
    // once they wait somewhere, he walks by twelve metres off, in their sight
    const goBy = () => { const q = k(); let b = null; for (let i = 0; q && i < 24; i++) { const n = i * Math.PI / 12, x = q.x + Math.sin(n) * 12, z = q.z + Math.cos(n) * 12, y = gy(x, z); if (C.alleyGapAt(x, z).inside || Math.abs(y - gy(q.x, q.z)) > 1) continue; const v = C.lightAt(x, z, y) + (C.wallBetween(x, z, q.x, q.z, y + 1.4) ? 1 : 0); if (!b || v < b.v) b = { x, y, z, v }; } if (b) P.pos.set(b.x, b.y + 0.05, b.z); return true; };
    found = step(s.want === "beggar" ? 150 : 260, s.want === "beggar" ? 0.7 : 1.5, () => { const q = state(); if (s.want !== "beggar" && q.pack && q.pack.state === "lurk" && !by) by = goBy(); return s.want === "beggar" ? q.beggar && q.beggar.said : q.pack && q.pack.state === s.want && (s.want !== "lurk" || q.pack.d < 20); });
    if (s.want === "scene") step(1.2, 0); if (s.want === "follow") step(3, 1.5);
    who = s.want === "beggar" ? (C.cityPeds || []).filter((p) => p._nightJob && p._nightJob.kind === "beggar")[0] : k() && k().lead;
  } else step(6, 1.5);
  const at2 = who && who._nightCorner ? who._nightCorner : who ? who.pos : look || { x: P.pos.x - Math.sin(a) * 9, z: P.pos.z - Math.cos(a) * 9 };
  // the game's own camera, turned to them, and a few frames of the street after the
  // turn: what is drawn of a body is chosen by where the camera stood last frame
  if (s.torch && C.playerFlashlight) C.playerFlashlight.set(true);
  const cam = C.camera, off = { scene: 0.45, beggar: 0.45, bench: 0.9, window: 1.1 }[s.want] || 0;
  cam.aspect = input.width / input.height; cam.updateProjectionMatrix();
  for (let i = 0; i < 24; i++) { if (C.cam) { C.cam.yaw = Math.atan2(P.pos.x - at2.x, P.pos.z - at2.z) + off; C.cam.pitch = 0.06; } P.hp = P.maxHp || 200; g.wanted = 0; try { C.stepSim(1 / 60); } catch (e) {} }
  M.hide(); if (C.skySync) C.skySync();
  for (let i = 0; i < 3; i++) C.renderFrame();
  const men = k() ? k().men.map((p) => ({ name: p.name, d: Math.round(Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) * 10) / 10, y: Math.round((p.pos.y - gy(p.pos.x, p.pos.z)) * 100) / 100, seen: !!(p.group && p.group.visible), state: p.state, weapon: p.weapon || null })) : [];
  return { ok: true, found: !!found, at: { x: Math.round(P.pos.x), z: Math.round(P.pos.z) }, lit: C.lightAt ? C.lightAt(P.pos.x, P.pos.z, P.pos.y) : null, state: state(), men, metrics: { men: men.length, drawCalls: C.renderer.info.render.calls } };
}
export default {
  id: "night-danger", title: "Who is out after dark", description: "One in the morning on the darkest block of town.", beforeLabel: "BEFORE", afterLabel: "AFTER", viewport: { width: 1180, height: 664 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG && CBZ.game", urlParams: { seed: 90210, mode: "city" }, stageTimeoutMs: 600000,
  metrics: { men: { label: "Men in the pack" }, drawCalls: { label: "Draw calls" } }, subjects, stage,
};
