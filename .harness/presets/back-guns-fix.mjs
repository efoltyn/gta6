/* BACK-SLUNG GUNS — FLUSH SEATING ON PLAYER BACK
   Before/after visual verification preset for Gang City third-person stowed weapons.
   Covers:
     1. Side profile — single rifle (M4 Carbine) on back
     2. Side profile — two long guns (Carbine + AK-47) stacked on back
     3. Rear 3/4 gameplay angle — two long guns (Carbine + AK-47)
     4. Straight rear view — crossed X alignment (Carbine + AK-47)
     5. Side profile — Sniper + Shotgun (longest weapons)
     6. Side profile — SWAT body armor vest + Carbine (dynamic armor seating) */

const subjects = [
  {
    id: "side-profile-carbine",
    label: "Side Profile — Single Rifle on Back (Carbine)",
    focus: "Tight 90° side profile of the player standing in Gang City with an M4 Carbine slung on their back. BEFORE: hardcoded z=-0.36*s leaves ~11–13 cm of empty air between the rifle and the player's back. AFTER: solved against the real torso surface so the rifle lies flat and snug (~0.5–1.0 cm) against the back.",
    weapons: ["sidearm", "carbine"],
    armor: null,
    view: "side",
  },
  {
    id: "side-profile-two-rifles",
    label: "Side Profile — Two Rifles Stacked (Carbine + AK-47)",
    focus: "Tight 90° side profile with two long guns stowed (Carbine primary on back, AK-47 secondary on back2). BEFORE: the second rifle floats 17–24 cm (nearly a foot) behind the player's back in midair. AFTER: primary hugs the back and the secondary nests cleanly ~5 mm behind the primary where they cross.",
    weapons: ["sidearm", "ak47", "carbine"],
    armor: null,
    view: "side",
  },
  {
    id: "rear-quarter-two-rifles",
    label: "Rear 3/4 Gameplay View — Crossed Rifles (Carbine + AK-47)",
    focus: "Standard third-person rear 3/4 gameplay angle with Carbine and AK-47 slung across the back. BEFORE: a wide visible gap separates both rifles from the back and the primary rifle tilts outward upside-down. AFTER: both rifles hug the back tightly in a clean right-side-up crossed X.",
    weapons: ["sidearm", "ak47", "carbine"],
    armor: null,
    view: "rear34",
  },
  {
    id: "rear-straight-two-rifles",
    label: "Rear Silhouette — Crossed Rifles Alignment (Carbine + AK-47)",
    focus: "Straight-behind view checking horizontal centering, head/arm clearance, and symmetric X framing of Carbine and AK-47 on the back.",
    weapons: ["sidearm", "ak47", "carbine"],
    armor: null,
    view: "rear",
  },
  {
    id: "side-profile-sniper-shotgun",
    label: "Side Profile — Long Weapons (Sniper + Shotgun)",
    focus: "Tight side profile with the longest rifle (Sniper on back) and Shotgun (back2). BEFORE: both float far behind the torso. AFTER: Sniper hugs the back cleanly without clipping head, shoulders, or hips, and Shotgun nests tight behind it.",
    weapons: ["sidearm", "shotgun", "sniper"],
    armor: null,
    view: "side",
  },
  {
    id: "side-profile-swat-armor",
    label: "Side Profile — SWAT Body Armor Vest + Carbine",
    focus: "Tight side profile while wearing a SWAT plate armor vest with Carbine slung on back. BEFORE: gun floats far behind the vest. AFTER: dynamically re-seats ~5–10 mm off the back of the SWAT plate vest with zero clipping and zero floating.",
    weapons: ["sidearm", "carbine"],
    armor: "swatVest",
    view: "side",
  },
];

async function stageBackGuns(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const THREE = window.THREE;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__backGunsOverlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__backGunsSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.playerChar && CBZ.playerChar.body) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.playerChar && CBZ.playerChar.body;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.28);

    // Park player on a clear, flat sunlit street spot with open sky/street behind
    if (CBZ.player && CBZ.player.pos) {
      const px = 0, pz = 18;
      const py = typeof CBZ.groundAt === "function" ? CBZ.groundAt(px, pz, 4) : (typeof CBZ.floorAt === "function" ? CBZ.floorAt(px, pz) : 0);
      CBZ.player.pos.set(px, isFinite(py) ? py : 0, pz);
      if (CBZ.player.vel) CBZ.player.vel.set(0, 0, 0);
      CBZ.player.yaw = 0;
      CBZ.player.facing = 0;
      CBZ.player.crouch = false;
      CBZ.player.prone = false;
      CBZ.player.driving = false;
      if (CBZ.playerChar && CBZ.playerChar.group) {
        CBZ.playerChar.group.position.copy(CBZ.player.pos);
        CBZ.playerChar.group.rotation.set(0, 0, 0);
      }
    }
    for (let i = 0; i < 40; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (CBZ.player && CBZ.player.vel) CBZ.player.vel.set(0, 0, 0);
      CBZ.stepSim(1 / 60);
      if (CBZ.player) { CBZ.player.hp = 100; CBZ.player.dead = false; }
    }
    await wait(150);

    const overlay = document.createElement("div");
    overlay.id = "__backGunsOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__backGunsSeq = { overlay };
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const subject = input.subject;
  const P = CBZ.player;
  const ch = CBZ.playerChar;

  // Reset armor cleanly
  try {
    if (CBZ.cityArmorBroke) CBZ.cityArmorBroke();
    if (subject.armor && CBZ.cityEquipArmor) CBZ.cityEquipArmor(subject.armor);
  } catch (_) {}

  // Set exact inventory and holster so all owned weapons show on mounts (no transfer active)
  try {
    if (Array.isArray(CBZ.weaponInventory)) {
      CBZ.weaponInventory.length = 0;
      for (const id of subject.weapons) CBZ.weaponInventory.push(id);
    }
    CBZ.currentWeaponId = null;
    if (CBZ.game) {
      CBZ.game.cityHolstered = true;
      CBZ.game.cityMeleeWeapon = null;
    }
    if (CBZ.cityHolster) CBZ.cityHolster(true);
    CBZ.weaponTransition = null;
  } catch (_) {}

  // Keep player steady at origin facing +Z, step a few frames so holsterprops mounts and animChar settles
  for (let i = 0; i < 18; i++) {
    CBZ.hitstop = 0; CBZ.slowmo = 0;
    if (P) {
      P.hp = 100; P.dead = false; P.crouch = false; P.prone = false; P.driving = false;
      if (P.vel) P.vel.set(0, 0, 0);
      P.yaw = 0; P.facing = 0;
    }
    if (ch && ch.group) ch.group.rotation.y = 0;
    CBZ.stepSim(1 / 60);
  }
  if (ch && ch.group) {
    ch.group.visible = true;
    ch.group.rotation.y = 0;
    ch.group.updateMatrixWorld(true);
  }

  // Measure live world Z-gap between back surface and stowed back / back2 guns
  const invBody = new THREE.Matrix4().copy(ch.body.matrixWorld).invert();
  const bodyZRange = (meshes) => {
    let minZ = Infinity, maxZ = -Infinity;
    const m = new THREE.Matrix4(), v = new THREE.Vector3();
    for (const o of meshes) {
      if (!o || !o.isMesh || !o.visible || !o.geometry || !o.geometry.attributes || !o.geometry.attributes.position) continue;
      o.updateMatrixWorld(true);
      m.multiplyMatrices(invBody, o.matrixWorld);
      const pa = o.geometry.attributes.position;
      for (let i = 0; i < pa.count; i++) {
        v.fromBufferAttribute(pa, i).applyMatrix4(m);
        if (v.z < minZ) minZ = v.z;
        if (v.z > maxZ) maxZ = v.z;
      }
    }
    return { minZ, maxZ };
  };
  const hs = (ch.group.userData && ch.group.userData.humanScale) || 0.7;
  const surfMeshes = [...(ch.skinSlots.torso || []), ...(ch.skinSlots.pelvis || [])];
  if (ch._jacketMesh && ch._jacketMesh.visible) surfMeshes.push(ch._jacketMesh);
  for (const c of ch.body.children) {
    if (c.isMesh && c.visible && c.userData && (c.userData.armorKind === "vest" || c.userData.armorKind === "vestHi")) surfMeshes.push(c);
  }
  const backSurf = bodyZRange(surfMeshes);
  const mp = CBZ.charMounts ? CBZ.charMounts(ch) : null;
  const gunMeshes = (mnt) => {
    const out = [];
    if (!mnt) return out;
    for (const c of mnt.children) {
      if (!c.visible || (c.userData && c.userData.isMount)) continue;
      c.traverse((o) => { if (o.isMesh && o.visible) out.push(o); });
    }
    return out;
  };
  const b1 = bodyZRange(gunMeshes(mp && mp.back));
  const b2 = bodyZRange(gunMeshes(mp && mp.back2));
  const facts = {};
  if (isFinite(b1.maxZ)) facts.back1GapCm = +((backSurf.minZ - b1.maxZ) * hs * 100).toFixed(1);
  if (isFinite(b2.maxZ)) {
    facts.back2GapCm = +((backSurf.minZ - b2.maxZ) * hs * 100).toFixed(1);
    if (isFinite(b1.minZ)) facts.stackGapCm = +((b1.minZ - b2.maxZ) * hs * 100).toFixed(1);
  }
  if (subject.armor) facts.armor = subject.armor;

  // Frame the player tightly so the back-to-gun contact is unmistakable
  const root = ch.group.position;
  const targetY = root.y + 1.18;
  const targetZ = root.z - 0.08;
  const camera = CBZ.camera;
  camera.aspect = input.width / input.height;
  camera.fov = 38; camera.near = 0.08; camera.far = 4000;
  if (subject.view === "side") {
    // Pure 90° left-side profile (+X looking toward -X)
    camera.position.set(root.x + 1.95, targetY + 0.06, targetZ - 0.04);
    camera.lookAt(root.x, targetY, targetZ - 0.04);
  } else if (subject.view === "rear34") {
    camera.position.set(root.x + 1.15, targetY + 0.25, root.z - 1.85);
    camera.lookAt(root.x, targetY - 0.02, root.z - 0.06);
  } else {
    camera.position.set(root.x, targetY + 0.10, root.z - 2.05);
    camera.lookAt(root.x, targetY, root.z);
  }
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  for (const c of camera.children) c.visible = false;
  if (Array.isArray(CBZ.always)) {
    for (const a of CBZ.always) {
      if (a && a.order >= 95) { try { a.fn(0); } catch (_) {} }
    }
  }
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  hideHud();
  CBZ.renderer.render(CBZ.scene, camera);

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:18px;left:22px;padding:6px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:52px;left:22px;padding:4px 10px;border-radius:7px;background:rgba(10,16,23,.68);font-size:20px;font-weight:800;letter-spacing:-.015em;max-width:740px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:92px;left:22px;padding:6px 10px;border-radius:7px;background:rgba(10,16,23,.62);color:#e4eef6;font-size:11.5px;font-weight:550;max-width:700px;line-height:1.4";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}=${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;bottom:20px;left:22px;padding:7px 11px;border-radius:7px;background:rgba(10,16,23,.84);font:600 12px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;color:#dce8f2";
  return { ok: true, facts };
}

export default {
  id: "back-guns-fix",
  title: "Player Back-Slung Guns — Flush Body-Surface Seating",
  description: "Fixes back-mounted long guns floating 10–24 cm (up to nearly a foot) off the player's back by solving both back and back2 against the rig's real torso/pelvis/jacket/armor surface.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  subjects,
  stage: stageBackGuns,
};
