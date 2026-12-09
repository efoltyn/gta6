/* BED SLEEP VISIBLE — "when player sleeps in bed they become invisible".
   Gang City: walk the player to the nearest registered bed, take the real
   "Sleep" option (CBZ.propSleep, as city/interact.js's zone-bed does), step
   the sim through the lie sequence, and photograph it from the game's own
   camera plus a fixed witness camera beside the bed. The metrics say whether
   the rig is drawn and, if not, what is hiding it. */

const subjects = [
  { id: "game-cam", label: "Lying in bed — game camera", witness: false },
  { id: "witness", label: "Lying in bed — beside the bed", witness: true },
];

async function stage(input) {
  const CBZ = window.CBZ, T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budget, step) => {
    const end = Date.now() + budget;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(step || 250); }
    return false;
  };
  window.__bedLong = /bedLong/.test(location.search);
  let S = window.__bedSeq;
  if (!S) {
    if (!(await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000))) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn"); if (b) b.click(); return false;
    }, 240000, 300);
    if (!playing) return { ok: false, err: "never playing" };
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.9);
    for (let i = 0; i < 30; i++) CBZ.stepSim(1 / 30);
    const P = CBZ.player;
    const all = (CBZ.propBeds || []).filter((b) => b.kind === "bed" && !b.occupant);
    all.sort((a, b) => Math.hypot(a.x - P.pos.x, a.z - P.pos.z) - Math.hypot(b.x - P.pos.x, b.z - P.pos.z));
    const bed = all[0];
    if (!bed) return { ok: false, err: "no bed registered", n: (CBZ.propBeds || []).length };
    const E = (CBZ.propEntryPoint && CBZ.propEntryPoint(bed)) || { x: bed.x + (bed.hz || 0) * 0.9, z: bed.z - (bed.hx || 0) * 0.9 };
    P.pos.set(E.x, bed.y || 0, E.z);
    if (P.vel) P.vel.set(0, 0, 0);
    for (let i = 0; i < 40; i++) CBZ.stepSim(1 / 30);
    const okSleep = CBZ.propSleep(P, bed);
    for (let i = 0; i < 900; i++) CBZ.stepSim(1 / 30);
    S = window.__bedSeq = { bed, okSleep };
  }
  const P = CBZ.player, ch = CBZ.playerChar, bed = S.bed;
  for (let i = 0; i < 10; i++) CBZ.stepSim(1 / 30);
  if (input.subject.witness) {
    const lx = bed.hz || 0, lz = -(bed.hx || 0);
    CBZ.camera.position.set(bed.x + lx * 2.4 + (bed.hx || 0) * 0.6, (bed.top || bed.y || 0) + 1.6, bed.z + lz * 2.4 + (bed.hz || 0) * 0.6);
    CBZ.camera.lookAt(bed.x, (bed.top || 0) + 0.2, bed.z);
    CBZ.camera.updateMatrixWorld();
  }
  // why is the rig not drawn?
  const g = ch && ch.group;
  const anc = [];
  for (let o = g; o; o = o.parent) anc.push((o.name || o.type) + ":" + (o.visible ? "v" : "HID"));
  let meshes = 0, drawn = 0, hidMeshes = 0, transparent0 = 0;
  if (g) g.traverse((o) => {
    if (!o.isMesh && !o.isSkinnedMesh) return;
    meshes++;
    let vis = true; for (let p = o; p; p = p.parent) if (!p.visible) { vis = false; break; }
    if (vis) drawn++; else hidMeshes++;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (m && (m.visible === false || (m.transparent && m.opacity < 0.05))) transparent0++;
  });
  const wp = g ? g.getWorldPosition(new T.Vector3()) : null;
  const facts = {
    okSleep: !!S.okSleep, lying: !!(ch && ch.lying), propBed: !!P._propBed,
    groupVisible: g ? g.visible : null, inScene: !!(g && g.parent), anc: anc.join(">"),
    meshes, drawn, hidMeshes, transparent0,
    rig: wp ? [wp.x, wp.y, wp.z].map((v) => +v.toFixed(2)) : null,
    ppos: [P.pos.x, P.pos.y, P.pos.z].map((v) => +v.toFixed(2)),
    bed: [bed.x, bed.top, bed.z].map((v) => +(v || 0).toFixed(2)),
    scale: g ? [g.scale.x, g.scale.y, g.scale.z].map((v) => +v.toFixed(2)) : null,
    fps: !!(CBZ.fps && CBZ.fps.active), fpBody: CBZ.fpBodyOn ? CBZ.fpBodyOn() : null,
    ndc: wp ? (() => { const v = wp.clone(); v.y += 0.1; v.project(CBZ.camera); return [v.x, v.y, v.z].map((n) => +n.toFixed(2)); })() : null,
    dir: (() => { const d = CBZ.camera.getWorldDirection(new T.Vector3()); return [d.x, d.y, d.z].map((n) => +n.toFixed(2)); })(),
    yawPitch: CBZ.cam ? [+(CBZ.cam.yaw || 0).toFixed(2), +(CBZ.cam.pitch || 0).toFixed(2)] : null,
    fov: CBZ.camera.fov, near: CBZ.camera.near,
    cover: CBZ.bedCoverAudit ? CBZ.bedCoverAudit() : null,
    cam: [CBZ.camera.position.x, CBZ.camera.position.y, CBZ.camera.position.z].map((v) => +v.toFixed(2)),
  };
  if (window.__bedLong && CBZ.bedCoverWake) {
    CBZ.bedCoverWake(true);
    facts.coverT = [];
    for (let i = 0; i < 4; i++) { for (let j = 0; j < 150; j++) CBZ.stepSim(1 / 30); facts.coverT.push(CBZ.bedCoverAudit().map((c) => [c.occupied, c.moved, c.lowest, c.lowAt, c.spread])); }
  }
  console.log("BEDPROBE " + JSON.stringify(facts));
  CBZ.renderer.render(CBZ.scene, CBZ.camera);
  // HARNESS TRAP: the city keeps ticking between stage() and the screenshot
  // (an unowned bed's owner throws you out), so pin the staged frame itself.
  let img = document.getElementById("__bedFrame");
  if (!img) { img = document.createElement("img"); img.id = "__bedFrame"; img.style.cssText = "position:fixed;inset:0;width:100vw;height:100vh;z-index:2147483646;pointer-events:none"; document.body.appendChild(img); }
  img.src = CBZ.renderer.domElement.toDataURL("image/png");
  await new Promise((r) => { img.onload = img.onerror = r; setTimeout(r, 1500); });
  const mine = (facts.cover || []).find((c) => c.occupied) || null;
  return { ok: true, poseDebug: facts, metrics: {
    drawn, meshes, groupVisible: facts.groupVisible ? 1 : 0,
    bodyOnScreen: facts.ndc && Math.abs(facts.ndc[0]) <= 1 && Math.abs(facts.ndc[1]) <= 1 ? 1 : 0,
    underCover: mine ? 1 : 0, pokingOut: mine ? mine.poking : 0,
    coverTopCm: mine ? Math.round(mine.topAboveMattress * 100) : 0,
  } };
}

export default {
  id: "bed-sleep-visible",
  title: "Gang City: asleep in bed, visible and under the covers",
  description: "Player takes the real Sleep option on the nearest Gang City bed: is he on screen, and is he under the covers? A cloth duvet (systems/bedcover.js) drops over the sleeper and drapes on the bed and the body.",
  readyExpression: "!!(window.CBZ && window.CBZ.game && window.CBZ.stepSim)",
  defaultBefore: "local",
  beforeLabel: "BEFORE", afterLabel: "AFTER",
  viewport: { width: 1100, height: 680 },
  stageTimeoutMs: 480000,
  metrics: {
    bodyOnScreen: { label: "sleeper on screen (game camera)", better: "higher" },
    underCover: { label: "sleeper under a cloth cover", better: "higher" },
    pokingOut: { label: "body points poking through it", better: "lower" },
    coverTopCm: { label: "cover top over the mattress", unit: "cm" },
    drawn: { label: "rig meshes drawn" },
  },
  subjects, stage,
};
