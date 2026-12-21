/* THE HUNDRED PEOPLE ON THE ISLAND, CLOSE UP (tools/visual-compare.mjs / ba).

   people-anatomy.mjs photographs bodies in a studio; this one walks up to the
   survivors of a real round: the ones with a full rig, and the ones beyond the
   rig pool who are drawn by the instanced stand-in (entities/survivorbot.js).
   The same bots on the same seed at the same second on both builds.

   ba --preset crowd-real --before-ref origin/main                          */
const subjects = [
  { id: "standin", label: "A bystander past the rig pool", focus: "Whoever has no full rig yet: who the player sees when the street is full, and for a moment beside them.", act: { who: "far", n: 0, d: 3.1, yaw: 0.5 } },
  { id: "standin-side", label: "The same, side on", focus: "The silhouette.", act: { who: "far", n: 0, d: 3.1, yaw: 1.7 } },
  { id: "standin-walk", label: "Walking", focus: "The gait: hip, knee, shoulder, elbow.", act: { who: "farwalk", n: 0, d: 3.3, yaw: 1.3 } },
  { id: "survivor-mia", label: "A survivor", focus: "The first of the crowd with a woman's name.", act: { who: "named", n: 0, d: 2.5, yaw: 0.35 } },
  { id: "survivor-mia-2", label: "Another", focus: "", act: { who: "named", n: 2, d: 2.5, yaw: -0.4 } },
  { id: "survivor-man", label: "A man", focus: "", act: { who: "man", n: 1, d: 2.5, yaw: 0.35 } },
];

async function stage(input) {
  const CBZ = window.CBZ;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, ms, step) => { const end = Date.now() + ms; while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(step || 250); } return false; };
  let S = window.__crowdReal;
  if (!S) {
    if (!(await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") && document.querySelector('[data-mode="survival"]'), 300000))) return { ok: false, err: "never booted" };
    document.querySelector('[data-mode="survival"]').click();
    if (!(await until(() => { if (CBZ.game.state === "playing") return true; document.getElementById("playBtn").click(); return CBZ.game.state === "playing"; }, 180000, 300))) return { ok: false, err: "never played" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(700);
    const o = document.createElement("div");
    o.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,sans-serif";
    document.body.appendChild(o);
    const canvas = CBZ.renderer.domElement;
    for (const c of Array.from(document.body.children)) if (c !== canvas && c !== o && !(c.contains && c.contains(canvas))) c.style.visibility = "hidden";
    S = window.__crowdReal = { o };
    CBZ.modes.survival.reset(CBZ.game);
    if (CBZ.dayPhase) CBZ.dayPhase(0.25);
    for (let i = 0; i < 200; i++) { CBZ.stepSim(1 / 60); if (i % 20 === 0) CBZ.renderer.render(CBZ.scene, CBZ.camera); }
  }
  const FEM = /^(Mia|Ava|Zoe|Ivy|Ada|Cleo|Yuki|Nina|Iris|Vera|Luna|Esme|Faye|Indira|Pia|Suki|Mara|Tess|Anya|Lena|Dahlia|Vivi|Saoirse|Wren|Ona|Lux|Quinn|Noor|Wynn|Sol) /;
  const act = input.subject.act;
  if (act.who === "farwalk") { let n = 0; while (n++ < 900 && !CBZ.bots.some((b) => b && !b.dead && !b.culled && !b._aboard && !b._rigSlot && b.speed > 1)) { CBZ.stepSim(1 / 60); if (n % 20 === 0) CBZ.renderer.render(CBZ.scene, CBZ.camera); } }
  const all = CBZ.bots.filter((b) => b && !b.dead && !b.culled && !b._aboard);
  const list = act.who === "far" ? all.filter((b) => !b._rigSlot && !(b.speed > 0.3)) : act.who === "farwalk" ? all.filter((b) => !b._rigSlot && b.speed > 1)
    : act.who === "named" ? all.filter((b) => b._rigSlot && FEM.test(b.name)) : all.filter((b) => b._rigSlot && !FEM.test(b.name));
  const b = list[Math.min(act.n, list.length - 1)];
  if (!b) return { ok: false, err: "nobody " + act.who };
  const c = CBZ.camera, a = b.group.rotation.y + act.yaw;
  const place = () => {
    c.aspect = input.width / input.height; c.fov = 44; c.near = 0.1; c.far = 20000;
    c.position.set(b.pos.x + Math.sin(a) * act.d, b.pos.y + 1.45, b.pos.z + Math.cos(a) * act.d); c.lookAt(b.pos.x, b.pos.y + 0.92, b.pos.z); c.updateProjectionMatrix(); c.updateMatrixWorld(true);
  };
  const draw = () => { const body = CBZ.playerChar && CBZ.playerChar.group; if (body) body.visible = false; place(); if (CBZ.skySync) CBZ.skySync(); CBZ.renderer.render(CBZ.scene, c); };
  for (let i = 0; i < 6; i++) { draw(); await wait(60); }
  const before = input.side === "before";
  S.o.innerHTML = `<div style="position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em">${before ? input.beforeLabel : input.afterLabel}</div>` +
    `<div style="position:absolute;bottom:22px;left:26px;font-size:22px;font-weight:800">${input.subject.label} · ${b.name}</div>`;
  window.__cbzVisualCompare = { render: draw };
  const ri = CBZ.renderer.info.render || {};
  return { ok: true, note: b.name, metrics: { drawCalls: +(ri.calls || 0), triangles: +(ri.triangles || 0) } };
}

export default {
  id: "crowd-real",
  title: "The hundred people on the island",
  description: "Survivors of a live round, photographed from conversation distance on both builds: the instanced stand-in past the rig pool, and the full rigs.",
  beforeLabel: "BEFORE", afterLabel: "AFTER",
  viewport: { width: 1280, height: 720 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: { drawCalls: { label: "Draw calls", better: "lower" }, triangles: { label: "Triangles", better: "lower" } },
  subjects,
  stage,
};
