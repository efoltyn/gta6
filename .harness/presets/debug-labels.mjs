/* DEBUG LABELS — Settings → Debug shows, over each person, what the code is
   doing with their body (systems/debugview.js).
   Owner 2026-12-12: "debug mode should show red text above players heads
   saying what they are doing in the code so i can see what is triggering and
   causing these weird animations".
   The saved setting is switched on before the page loads (initScript), the
   same as a player who ticked it and reloaded, so updater file names are kept.
     1. street  — five people standing about in front of you
     2. gun-out — the same street a few seconds after you draw a pistol
   HARNESS TRAP: stage() is serialized by toString(); keep all helpers inside. */

async function stageDebugLabels(input) {
  const CBZ = window.CBZ, THREE = window.THREE;
  if (!CBZ || !THREE) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); }
    return false;
  };
  const P = CBZ.player;
  const step = (n) => {
    for (let i = 0; i < n; i++) {
      if (CBZ.game && CBZ.game.state === "paused") { try { CBZ.setState("playing"); } catch (_) {} }
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { CBZ.stepSim(1 / 30); } catch (_) {}
      if (P) { P.dead = false; P.hp = 100; }
    }
  };
  let S = window.__dbgLabels;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") && document.querySelector('[data-mode="city"]'), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) { CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false; CBZ.CONFIG.GANG_PERSIST = false; }
    document.querySelector('[data-mode="city"]').click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn"); if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 300);
    if (!playing) return { ok: false, err: "never reached city playing" };
    await until(() => { const c = document.getElementById("bootload"); return !c || getComputedStyle(c).display === "none"; }, 30000, 50);
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(300);
    if (CBZ.dayPhase) CBZ.dayPhase(0.33);
    step(30);

    // an open street: the longest road under 1.5 km, a fifth of the way
    // along (the spawn can be indoors or upstairs), you facing down it
    const A = CBZ.city.arena;
    const road = (A.roads || []).filter((r) => r && r.len > 60 && r.len < 1500).sort((p, q) => q.len - p.len)[0];
    if (!road) return { ok: false, err: "no road" };
    const rx = road.vertical ? road.x : road.x - road.len * 0.2, rz = road.vertical ? road.z - road.len * 0.2 : road.z;
    const best = { fx: road.vertical ? 0 : 1, fz: road.vertical ? 1 : 0, back: 4.6 };
    P.pos.set(rx, CBZ.floorAt ? (CBZ.floorAt(rx, rz) || 0) : 0, rz);
    if (P.vel) P.vel.set(0, 0, 0);
    step(20);
    const px = P.pos.x, pz = P.pos.z;
    let seed = 4242;
    const rng = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
    const peds = [];
    const spots = [[5, -2.2], [6.5, 1.8], [8.5, -0.4], [10, 2.6], [7.5, -4]];
    for (const [ahead, side] of spots) {
      const x = px + best.fx * ahead + best.fz * side, z = pz + best.fz * ahead - best.fx * side;
      const p = CBZ.cityMakePed ? CBZ.cityMakePed(x, z, rng, {}) : null;
      if (!p) continue;
      if (p.group && !p.group.parent) A.root.add(p.group);
      if (CBZ.cityPeds.indexOf(p) < 0) CBZ.cityPeds.push(p);
      p.pos.set(x, CBZ.floorAt ? (CBZ.floorAt(x, z) || 0) : 0, z);
      if (p.target) p.target.set(x, 0, z);
      p.state = "idle";
      // peds.js reveals a body minted in view only once that is safe ("nobody
      // pops in"); these stand on an empty street the capture is about to
      // look at, so they are accepted as already there
      p._spawnHidden = false; p.enterT = 0;
      if (p.group) p.group.visible = true;
      if (p.group) p.group.rotation.y = Math.atan2(px - x, pz - z);   // facing you
      peds.push(p);
    }
    S = window.__dbgLabels = { best, peds, px, pz };
  }

  const { best } = S;
  const face = () => {
    // you face down the street; the brain reads the player's yaw
    const yaw = Math.atan2(best.fx, best.fz);
    P.yaw = yaw;
    if (CBZ.cam) CBZ.cam.yaw = yaw + Math.PI;   // camera.js: yaw looks along -forward
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.rotation.y = yaw;
  };
  const sub = input.subject.id;
  const g = CBZ.game;
  if (sub === "street") {
    g.cityHolstered = true; if (P) P.holstered = true;
    face(); step(60);
  } else if (sub === "gun-out") {
    if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol");
    if (CBZ.cityAddAmmo) CBZ.cityAddAmmo(30);
    g.cityMeleeWeapon = null; g.cityHolstered = false; if (P) P.holstered = false;
    for (let i = 0; i < 90; i++) { face(); step(1); }
  }
  // street: over your shoulder. gun out: your own eyes (a drawn gun is
  // first person in Gang City), down the street at the people
  const cam = CBZ.camera, fy = (CBZ.floorAt ? (CBZ.floorAt(P.pos.x, P.pos.z) || 0) : 0);
  cam.aspect = (input.width || 1280) / Math.max(1, input.height || 760);
  cam.fov = 62; cam.near = 0.05;
  if (sub === "street") cam.position.set(P.pos.x - best.fx * 3.6 + best.fz * 0.9, fy + 2.3, P.pos.z - best.fz * 3.6 - best.fx * 0.9);
  else cam.position.set(P.pos.x, fy + 1.62, P.pos.z);
  cam.lookAt(P.pos.x + best.fx * 8, fy + 1.3, P.pos.z + best.fz * 8);
  cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  try { if (CBZ.skySync) CBZ.skySync(); } catch (_) {}
  const dv = CBZ.debugView;
  if (dv && dv.refresh) dv.refresh();
  const canvas = CBZ.renderer && CBZ.renderer.domElement;
  for (const ch of Array.from(document.body.children)) {
    if (ch === canvas || ch.id === "debugLabels" || (canvas && ch.contains && ch.contains(canvas))) continue;
    ch.style.visibility = "hidden";
  }
  if (CBZ.renderer.shadowMap) CBZ.renderer.shadowMap.needsUpdate = true;
  CBZ.renderer.render(CBZ.scene, CBZ.camera);
  const texts = dv && dv.texts ? dv.texts() : [];
  const shown = Array.from(document.querySelectorAll("#debugLabels > div")).filter((el) => el.style.display !== "none").length;
  const named = texts.join("\n").split("\n").filter((l) => /←/.test(l));
  const p = cam.position;
  return {
    ok: true, cam: [+p.x.toFixed(1), +p.y.toFixed(1), +p.z.toFixed(1)],
    metrics: {
      labels: shown,
      writerLines: named.length,
      writerLinesWithFiles: named.filter((l) => /\.js:\d+/.test(l)).length,
      handsUp: S.peds.filter((q) => q.char && (q.char.handsUp || q.char.surrender)).length,
      pedsMade: S.peds.length,
    },
    debugStats: dv && dv.stats ? dv.stats() : null,
    notes: texts,
  };
}

export default {
  id: "debug-labels",
  title: "Settings → Debug: what the code is doing with each body",
  description: "Red text over each person: who they are and what their brain decided, the body and arm branch character.js ran this frame, the flags those branches read, and which updater (file:line) moved their arms, legs, torso and root, in run order.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER · DEBUG ON",
  viewport: { width: 1280, height: 760 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90326 },
  stageTimeoutMs: 600000,
  initScript: function () {
    try {
      const k = "CBZ_SETTINGS_V1";
      const o = JSON.parse(localStorage.getItem(k) || "{}") || {};
      o.debug = true;
      localStorage.setItem(k, JSON.stringify(o));
    } catch (e) {}
  },
  metrics: {
    labels: { label: "Labels on screen", better: "higher" },
    writerLines: { label: "'moved by' lines" },
    writerLinesWithFiles: { label: "'moved by' lines naming a file" },
    handsUp: { label: "People with hands up" },
    pedsMade: { label: "People placed" },
  },
  subjects: [
    { id: "street", label: "Five people standing in front of you, gun away",
      focus: "Each label: who and what the brain decided; the body/arm branch that ran; the flags it read; and which code moved each part." },
    { id: "gun-out", label: "The same people three seconds after you draw a pistol",
      focus: "Whatever raises their hands shows up by name: the state, the flags, and the updater that wrote the arms last." },
  ],
  stage: stageDebugLabels,
};
