/* Prison player midsection + wife beater / ribbed tank visual preset for `ba`.
   Boots the real Prison Escape mode and photographs the live player rig
   (CBZ.playerChar) at close range in:
     - standard prison jumpsuit (inmate): front, 3/4 midsection close-up, side, back
     - prison tied-waist tank (inmate_tank): front, 3/4 upper+mid close-up, back
     - ribbed tank / wife beater (wifebeater): front, 3/4 upper+mid close-up, back
   Same camera, pose, lighting and live player rig on before and after. */

const subjects = [
  { id: "inmate-front", label: "Prison player · jumpsuit front", fit: "inmate", view: "front",
    focus: "Full front silhouette of the prison player in the orange jumpsuit: waist-to-hip transition, crotch line, and thigh join." },
  { id: "inmate-mid-3q", label: "Prison player · jumpsuit midsection 3/4", fit: "inmate", view: "mid3q",
    focus: "Close 3/4 inspection of the pelvis, waist tuck, groin seam and hip outline — checking for diaper/padding bulge or hard pelvis step." },
  { id: "inmate-side", label: "Prison player · jumpsuit side profile", fit: "inmate", view: "side",
    focus: "Side profile of torso, waist, pelvis front/seat and upper thigh alignment." },
  { id: "inmate-back", label: "Prison player · jumpsuit back", fit: "inmate", view: "back",
    focus: "Back view of waist, seat and leg join." },
  { id: "inmate-tank-front", label: "Prison player · inmate tank front", fit: "inmate_tank", view: "front",
    focus: "Prison player wearing the tied-waist jumpsuit with ribbed tank (inmate_tank): neckline, straps, armholes, shoulders, waist knot and midsection." },
  { id: "inmate-tank-3q", label: "Prison player · inmate tank 3/4 close", fit: "inmate_tank", view: "upper3q",
    focus: "Close 3/4 of inmate_tank: strap geometry over deltoids/traps, armhole cut, ribbing, skin match and waist transition." },
  { id: "inmate-tank-back", label: "Prison player · inmate tank back", fit: "inmate_tank", view: "back",
    focus: "Back of inmate_tank: racerback / scoop back straps, shoulder blades, and waist band." },
  { id: "wifebeater-front", label: "Prison player · wife beater front", fit: "wifebeater", view: "front",
    focus: "Prison player wearing the ribbed tank / wife beater (wifebeater): neckline, straps, armholes, fabric fit, waist-to-pants transition." },
  { id: "wifebeater-3q", label: "Prison player · wife beater 3/4 close", fit: "wifebeater", view: "upper3q",
    focus: "Close 3/4 of wifebeater: shoulder straps, armhole cutout, ribbing, neck seam and bare-arm transition." },
  { id: "wifebeater-back", label: "Prison player · wife beater back", fit: "wifebeater", view: "back",
    focus: "Back view of wifebeater: back neckline, strap line, torso hem and trousers." },
];

async function stagePlayerMidsection(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const until = async (test, budgetMs, stepMs) => {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const groundAt = (x, z) => {
    try {
      const y = CBZ.floorAt ? CBZ.floorAt(x, z) : 0;
      return Number.isFinite(y) ? y : 0;
    } catch (_) { return 0; }
  };
  const setHud = (visible) => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__playerMidOverlay") continue;
      child.style.visibility = visible ? "" : "hidden";
    }
  };

  let S = window.__playerMidGallery;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn") && document.querySelector('[data-mode="escape"]'),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    document.querySelector('[data-mode="escape"]').click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing") return true;
      const button = document.getElementById("playBtn");
      if (button) button.click();
      return CBZ.game.state === "playing";
    }, 180000, 300);
    if (!playing) return { ok: false, err: "never reached playing" };
    await until(() => {
      const card = document.getElementById("bootload");
      return !card || getComputedStyle(card).display === "none";
    }, 20000, 50);
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(500);
    // Step a few frames so prisonoutfits and initial rig transforms settle
    for (let i = 0; i < 15; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0; CBZ.stepSim(1 / 60);
    }
    if (!CBZ.playerChar) return { ok: false, err: "missing playerChar" };

    const overlay = document.createElement("div");
    overlay.id = "__playerMidOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-fit></div>";
    document.body.appendChild(overlay);
    S = window.__playerMidGallery = { overlay };
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const subject = input.subject;
  const ch = CBZ.playerChar;
  if (CBZ.invOpen && CBZ.toggleInventory) CBZ.toggleInventory();
  try { if (CBZ.fpsSetAim) CBZ.fpsSetAim(false); } catch (_) {}
  try { if (CBZ.fpsSetActive) CBZ.fpsSetActive(false); } catch (_) {}
  if (CBZ.dayPhase) CBZ.dayPhase(0.25);
  if (CBZ.game) { CBZ.game.prisonHolstered = true; CBZ.game.cityHolstered = true; }
  if (CBZ.applyPlayerRole) CBZ.applyPlayerRole("inmate");

  // Hide all other actors so only the player is framed cleanly in the yard
  for (const a of [...(CBZ.guards || []), ...(CBZ.npcs || [])]) {
    if (a && a.group) a.group.visible = false;
  }

  // Dress the live player in the requested fit via the real wardrobe
  const cat = CBZ.cityOutfitCatalog ? CBZ.cityOutfitCatalog() : null;
  const rec = cat && cat[subject.fit];
  if (rec && rec.colors && typeof CBZ.cityRecolorRig === "function") {
    ch._clothesKey = null;
    ch._clothesMat = null;
    ch._prisonOutfitKey = null;
    CBZ.cityRecolorRig(ch, rec.colors, rec);
    const p = CBZ.cityPaintSlot, s = ch.skinSlots;
    if (p && s) {
      p(s.stripes, null, false);
      p(s.belt, null, false);
      p(s.badge, null, false);
    }
    ch._prisonOutfitKey = subject.fit;
  }

  const x = 0, z = 30, y = groundAt(x, z);
  ch.group.visible = true;
  ch.group.position.set(x, y, z);
  ch.group.rotation.set(0, 0, 0);
  if (CBZ.player) {
    CBZ.player.pos.set(x, y, z); CBZ.player.vy = 0; CBZ.player.grounded = true;
    CBZ.player.dead = false; CBZ.player.hp = 100;
  }
  try { if (CBZ.animChar) CBZ.animChar(ch, 0, 1 / 60); } catch (_) {}
  ch.group.updateMatrixWorld(true);

  setHud(false);
  const cams = {
    front:   { x: 0,    y: y + 1.25, z: z + 3.4,  ax: 0, ay: y + 1.05, az: z, fov: 32 },
    mid3q:   { x: 1.05, y: y + 1.05, z: z + 1.75, ax: 0, ay: y + 0.92, az: z, fov: 30 },
    upper3q: { x: 1.15, y: y + 1.38, z: z + 1.95, ax: 0, ay: y + 1.18, az: z, fov: 30 },
    side:    { x: 3.1,  y: y + 1.20, z: z + 0.15, ax: 0, ay: y + 1.02, az: z, fov: 32 },
    back:    { x: 0,    y: y + 1.25, z: z - 3.4,  ax: 0, ay: y + 1.05, az: z, fov: 32 },
  };
  const locked = input.referenceStage && input.referenceStage.camera;
  const cam = locked || cams[subject.view || "front"];
  const camera = CBZ.camera;
  camera.aspect = input.width / input.height;
  camera.fov = cam.fov || 32; camera.near = 0.15; camera.far = 20000;
  camera.position.set(cam.x, cam.y, cam.z);
  camera.lookAt(cam.ax, cam.ay, cam.az);
  camera.updateProjectionMatrix();
  if (typeof CBZ.skySync === "function") CBZ.skySync();

  const before = input.side === "before";
  const q = (name) => S.overlay.querySelector(`[data-${name}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:18px;left:22px;padding:6px 10px;border-radius:6px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:22px;font-size:22px;font-weight:800;letter-spacing:-.02em";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:92px;left:23px;width:440px;color:#c0cfda;font-size:11px;line-height:1.35;font-weight:600";
  q("fit").textContent = "FIT · " + (ch._prisonOutfitKey || subject.fit);
  q("fit").style.cssText = "position:absolute;top:132px;left:23px;color:#f2c86d;font-size:10px;font-weight:800;letter-spacing:.08em";

  CBZ.renderer.render(CBZ.scene, camera);
  return {
    ok: true,
    camera: { x: cam.x, y: cam.y, z: cam.z, ax: cam.ax, ay: cam.ay, az: cam.az, fov: cam.fov || 32 },
    metrics: {},
  };
}

export default {
  id: "prison-player-midsection",
  title: "Prison Player — Midsection & Wife Beater Before / After",
  description: "Close-range front, 3/4, side and back inspection of the live prison player rig in standard orange jumpsuit, tied-waist inmate tank, and ribbed wife beater tank.",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1000, height: 680 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 81526 },
  stageTimeoutMs: 420000,
  pairNote: "Same Escape mode · seed · live playerChar · camera · lighting · pose",
  subjects,
  stage: stagePlayerMidsection,
};
