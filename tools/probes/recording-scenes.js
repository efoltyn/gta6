/* tools/probes/recording-scenes.js: two pictures for judging a new recording
   (src/city/slice_manifest.js), for scenes.mjs (window.__x names the scene):
     map       the big map over Cape Harbor and Foundry Flats, 4.4 km across
     foundry   Foundry Flats on its horizon: the player on its causeway 900 m
               east, the camera 45 m over him, so nothing of the town is built
               for real and what shows is what the recording says is there
   Moves the player and the camera, changes nothing in the world. */
(async () => {
  const C = window.CBZ, wait = (ms) => new Promise((r) => setTimeout(r, ms)), P = C.player, what = window.__x;
  if (what === "map") {
    const m = C.fullMap; m.open(); await wait(600);
    const want = 4400, W = innerWidth;
    for (let i = 0; i < 4 && m.projection && m.projection.sc > 0; i++) m.view.z *= (W / want) / m.projection.sc, m.view.ox = -800, m.view.oz = 1900, m.view.fitted = true, m.draw && m.draw(), await wait(500);
    return JSON.stringify({ open: m.active, view: { z: +m.view.z.toFixed(2), ox: m.view.ox, oz: m.view.oz }, scale: m.projection && m.projection.sc });
  }
  if (C.fullMap && C.fullMap.active) C.fullMap.close(false);
  const at = { x: -1204, z: 765 }, to = { x: -2104, z: 761 };
  const hold = () => { P.pos.x = at.x; P.pos.z = at.z; P.pos.y = (C.floorAt ? C.floorAt(at.x, at.z, 3) : 0) || 0; P.vy = 0; P.hp = 100; if (C.cam) { C.cam.yaw = Math.atan2(at.x - to.x, at.z - to.z); C.cam.pitch = 0.02; } };
  if (!window.__recCam) {
    window.__recCam = { on: false };
    C.onAlways(999.9, () => { if (!window.__recCam.on) return; hold(); C.camera.position.set(at.x + 20, P.pos.y + 45, at.z); C.camera.lookAt(to.x, 12, to.z); C.camera.updateMatrixWorld(true); });
  }
  window.__recCam.on = true; await wait(16000);
  const live = (o) => { for (let p = o; p; p = p.parent) if (p === C.scene) return true; return false; };
  const near = (b) => Math.hypot(b.ox - to.x, b.oz - to.z) < 200;
  return JSON.stringify({ player: [P.pos.x | 0, P.pos.z | 0], realBuildingsStandingThere: (C.city.arena.root.userData.shells || []).filter((b) => b && b.group && near(b) && live(b.group)).length,
    recordedFarCopies: (C.farReplay || []).filter((f) => Math.hypot(f.x - to.x, f.z - to.z) < 200).length });
})()
