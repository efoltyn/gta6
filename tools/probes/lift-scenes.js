/* tools/probes/lift-scenes.js: one lift, used, for scenes.mjs (window.__x names
   the scene; run them in this order, one boot):
     lobby    the ground landing of the tower at 27,-760 (or window.__lift =
              "x,z"), the player 2.6 m from the doors
     open     the call button pressed, the doors open
     inside   the player in the car, facing its doors
     up       ridden to the top landing, doors open, the player stepped out
   The JSON says where the car is and what is drawn of the lift: `joined` its
   merged meshes, `pools` its doors, buttons and lamps, `loose` its boxes still
   on their own (each a draw) and how many of those are flagged do-not-draw
   (the tower itself has about 73 such boxes; a lift that failed adds 900).
   Uses the game's own calls (cityLiftCall, cityLiftGoTo); moves the player. */
(async () => {
  const C = window.CBZ, P = C.player, wait = (ms) => new Promise((r) => setTimeout(r, ms)), what = window.__x, [lx, lz] = String(window.__lift || "27,-760").split(",").map(Number);
  const find = () => (C.cityElevators ? C.cityElevators() : []).find((e) => e.b && Math.hypot(e.b.ox - lx, e.b.oz - lz) < 6);
  const stand = (s, o, look) => { P._aircraft = null; P.driving = false; P.pos.x = o.x; P.pos.z = o.z; P.pos.y = (s.floor != null ? s.floor : s.base) + 0.02; P.vy = 0; P.hp = 100; if (C.cam) { C.cam.yaw = Math.atan2(o.x - look.x, o.z - look.z); C.cam.pitch = 0.04; } };
  const until = async (f, ms) => { for (const t = Date.now(); Date.now() - t < ms;) { if (f()) return true; await wait(120); } return false; };
  // the place first: a run that began elsewhere brings downtown in as he comes
  if (what === "lobby") { P._aircraft = null; for (let i = 0; i < 24; i++) { P.pos.x = lx; P.pos.z = lz + 24; P.vy = 0; P.hp = 100; await wait(500); if (i > 8 && find() && find()._liftMeshes) break; } }
  const el = find(); if (!el) return JSON.stringify({ scene: what, error: "no lift at " + lx + "," + lz, lifts: (C.cityElevators ? C.cityElevators() : []).length });
  const m = el.m, g = el.stops[0], top = el.stops[el.stops.length - 1], note = {}, at = (s, dep) => s.pt(0, s.door + dep);
  if (what === "lobby") { stand(g, at(g, 2.6), at(g, 0)); await wait(2500); stand(g, at(g, 2.6), at(g, 0)); await wait(400); }
  if (what === "open") { stand(g, at(g, 1.3), at(g, 0)); await wait(300); note.called = C.cityLiftCall ? C.cityLiftCall() : null; note.opened = await until(() => m.st === "open" && g.rig && g.rig.open > 0.95, 9000); stand(g, at(g, 2.2), at(g, 0)); await wait(250); }
  if (what === "inside") { stand(g, at(g, -1.0), at(g, 1)); await wait(500); }
  if (what === "up") {
    stand(g, at(g, -1.0), at(g, 1)); await wait(200); if (m.st !== "open") { C.cityLiftCall && C.cityLiftCall(); await wait(300); }
    note.sent = C.cityLiftGoTo ? C.cityLiftGoTo(el.stops.length - 1) : null; note.arrived = await until(() => m.at === el.stops.length - 1 && m.st === "open" && top.rig && top.rig.open > 0.9, 40000);
    note.playerY = +P.pos.y.toFixed(1); if (note.arrived) stand(top, at(top, 2.4), at(top, 0)); await wait(700);
  }
  const live = (o) => { for (let p = o; p; p = p.parent) { if (p === C.scene) return true; if (p.visible === false) return false; } return false; };
  const count = (b) => { const q = { joined: 0, joinedShown: 0, pools: 0, loose: 0, looseShown: 0, doNotDraw: 0 }; b.group.traverse((o) => { if (!o.isMesh) return; const u = o.geometry && o.geometry.type === "BoxGeometry" && o.geometry.parameters && o.geometry.parameters.width === 1 && o.geometry.attributes.position.count === 24; if (o.name === "lift-still") { q.joined++; if (o.visible && live(o)) q.joinedShown++; } else if (o.isInstancedMesh && u) q.pools++; else if (u && o.parent === b.group && o.visible) { q.loose++; if (o.geometry._cbzNoDraw) q.doNotDraw++; else if (live(o)) q.looseShown++; } }); return q; };
  let whole = 0; const all = C.cityElevators(); for (const e of all) { let s = 0; e.b.group.traverse((o) => { if (o.name === "lift-still") s++; }); if (s) whole++; }
  const r = C.renderer && C.renderer.info && C.renderer.info.render;
  return JSON.stringify(Object.assign({ scene: what, car: { state: m.st, at: m.at, of: el.stops.length, top: top.name + " " + Math.round(top.base) + " m" }, player: [P.pos.x, P.pos.y, P.pos.z].map((v) => +v.toFixed(1)), thisLift: count(el.b), liftsJoined: whole + " of " + all.length, drawCalls: r ? r.calls : null }, note));
})()
