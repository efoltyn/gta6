/* PLAYER ARMS & VAULT REALISM FIX
   Before/after visual preset comparing origin/main vs our root-cause fixes:
     1. Walking beside a building wall (BEFORE: involuntary wallHands arm grab + torso twist; AFTER: clean natural walking arm swing)
     2. Default Cruise Run at 5.0 m/s (BEFORE: 111 deg chin-punching elbow fold & cramped rib-clipping arms; AFTER: crisp 78-82 deg athletic runner carry)
     3. Jump Apex & Landing Absorb (BEFORE: inverted Z signs cross both arms through the chest; AFTER: wide outward athletic balance arms)
     4. Speed Vault over waist wall (BEFORE: 78 deg face-plant, right arm crossed through chest, ~80 deg broken wrist; AFTER: upright pillar arm, 0 deg flat palm, clean leg sweep)
     5. Two-Hand Kong Vault over barrier (BEFORE: flat dive slam, ~76 deg tilted palms, feet clipping barrier; AFTER: 0 deg flat shoulder-width palms, clean knee tuck)
     6. Sprint Wide/Car Vault (BEFORE: fake 360 deg sideways helicopter barrel roll with floating palm & clipping feet; AFTER: athletic two-beat lazy / hood-slide vault)
     7. Two-Hand Mantle climb-up (BEFORE: 44 deg tilted palms + holsterprops wiping right hand pose every frame; AFTER: both palms 0 deg flat on lip in real plant pose)

   Run from worktree:
     ba player-arms-vault-fix --before-ref origin/main
*/

const subjects = [
  {
    id: "walk-by-wall",
    shot: "walk-by-wall",
    label: "1. Walking Past Wall — No Involuntary Arm Grab",
    focus: "BEFORE: walking beside a storefront/wall triggers passive wallHands reach/twist and rib-clipping arms. AFTER: wallHands stays silent while walking freely; crisp, natural arm swing.",
  },
  {
    id: "cruise-run-arms",
    shot: "cruise-run-arms",
    label: "2. Default Cruise Run (5.0 m/s) — Athletic Arm Carry",
    focus: "BEFORE: 111 deg chin-punching elbow fold & cramped arms clipping torso. AFTER: intentional 78-82 deg runner carry, clean outward rib clearance, natural inward forearm angle.",
  },
  {
    id: "jump-apex-arms",
    shot: "jump-apex-arms",
    label: "3. Mid-Jump Apex — Outward Balance Arms (Not Chest-Crossed)",
    focus: "BEFORE: inverted arm rotation.z signs fold both arms inward across the chest on every jump. AFTER: wide outward athletic balance arms.",
  },
  {
    id: "land-absorb-arms",
    shot: "land-absorb-arms",
    label: "4. Landing Absorb — Counterweight Arms (Not Chest-Crossed)",
    focus: "BEFORE: inverted arm rotation.z signs cross both arms into the torso on landing. AFTER: forward-outward athletic counterweight arms.",
  },
  {
    id: "vault-speed",
    shot: "vault-speed",
    label: "5. Speed Vault — Upright Pillar Arm & 0 deg Flat Palm",
    focus: "BEFORE: travTorso face-plants chest to 78 deg, right arm crosses chest, left palm tilts ~80 deg off flat. AFTER: strong pillar arm with 0 deg flat palm, wide right counterbalance, clean leg sweep.",
  },
  {
    id: "vault-kong",
    shot: "vault-kong",
    label: "6. Two-Hand Kong Vault — Shoulder-Width Flat Palms & Clean Tuck",
    focus: "BEFORE: ~76 deg broken-wrist palms, flat dive slam, feet clipping obstacle. AFTER: both palms 0 deg flat on top, proud chest, 0.0 cm foot clipping.",
  },
  {
    id: "vault-lazy-sprint",
    shot: "vault-lazy-sprint",
    label: "7. Sprint Car / Wide Vault — Real Two-Beat Lazy Vault (No 360 Spin)",
    focus: "BEFORE: fake 360 deg sideways helicopter barrel roll with palm ~26 cm off and feet clipping inside. AFTER: athletic two-beat lazy / hood-slide vault with flat palm plant and 0.0 cm clipping.",
  },
  {
    id: "mantle-ledge",
    shot: "mantle-ledge",
    label: "8. Two-Hand Mantle — Both Palms Flat on Lip (No Hand-Pose Wipe)",
    focus: "BEFORE: palms tilted ~44 deg off flat and holsterprops resets right hand to 'relaxed' every frame. AFTER: both hands planted 0 deg flat on the lip in real 'plant' pose.",
  },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, err: "missing CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };

  let S = window.__armsVaultFix;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 240000, 300);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    let clickedPlay = false;
    const playing = await until(() => {
      if (CBZ.game.state === "paused") {
        const res = document.getElementById("resumeBtn");
        if (res) res.click();
        CBZ.game.state = "playing";
      }
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena && CBZ.player && CBZ.playerChar) return true;
      if (!clickedPlay || CBZ.game.state === "menu" || CBZ.game.state === "title") {
        const btn = document.getElementById("playBtn");
        if (btn) { btn.click(); clickedPlay = true; }
      }
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena && CBZ.player && CBZ.playerChar;
    }, 180000, 350);
    if (!playing) return { ok: false, err: "never reached playing (state=" + (CBZ.game && CBZ.game.state) + ")" };

    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    try { if (CBZ.dayPhase) CBZ.dayPhase(0.28); } catch (_) {}
    // Freeze live rAF so CBZ.stepSim is our deterministic clock
    window.requestAnimationFrame = function () { return 0; };
    await wait(600);
    for (let i = 0; i < 45; i++) { CBZ.hitstop = 0; CBZ.slowmo = 0; CBZ.stepSim(1 / 60); }

    // Clear a flat bright test pad well outside city clutter
    const YARD = { x: 960, z: 960 };
    const gy = CBZ.groundAt ? CBZ.groundAt(YARD.x, YARD.z, 0) : 0;
    for (let i = CBZ.colliders.length - 1; i >= 0; i--) {
      const c = CBZ.colliders[i];
      if (!c) continue;
      const cx = (c.minX + c.maxX) * 0.5, cz = (c.minZ + c.maxZ) * 0.5;
      if (Math.abs(cx - YARD.x) > 28 || Math.abs(cz - YARD.z) > 28) continue;
      if (c.ref && c.ref.visible !== false) c.ref.visible = false;
      CBZ.colliders.splice(i, 1);
    }
    // Matte concrete pad so silhouettes & hand contacts read crisply without glare
    const pad = new T.Mesh(
      new T.BoxGeometry(36, 0.2, 36),
      new T.MeshStandardMaterial({ color: 0x626b75, roughness: 0.94, metalness: 0.02 })
    );
    pad.position.set(YARD.x, gy - 0.1, YARD.z);
    pad.receiveShadow = true;
    CBZ.scene.add(pad);

    // Clear any weapons in hand so unarmed player arms & hands are photographed directly
    try {
      if (CBZ.player) { CBZ.player.weapon = null; CBZ.player.curWeapon = 0; }
      if (CBZ.weapons) CBZ.weapons.active = null;
      if (CBZ.selectWeapon) CBZ.selectWeapon(-1);
    } catch (_) {}

    const badge = document.createElement("div");
    badge.id = "__armsVaultBadge";
    badge.style.cssText = "position:fixed;top:14px;left:14px;z-index:2147483647;pointer-events:none;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;color:#f5f8fb;text-shadow:0 2px 8px rgba(0,0,0,.85)";
    document.body.appendChild(badge);

    S = window.__armsVaultFix = {
      YARD, gy, badge, realRender: CBZ.renderer.render,
      tempMeshes: [], tempCols: [],
    };
  }

  CBZ.renderer.render = S.realRender;
  const before = input.side === "before";
  const shot = input.subject.shot;
  const canvas = CBZ.renderer.domElement;
  const W = canvas.width || 1180, H = canvas.height || 700;

  // Hide HUD chrome so the player rig owns the frame
  for (const child of Array.from(document.body.children)) {
    if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
    if (child.id === "__armsVaultBadge") continue;
    child.style.visibility = "hidden";
  }

  // Clean up previous shot props & colliders
  while (S.tempMeshes.length) {
    const m = S.tempMeshes.pop();
    if (m && m.parent) m.parent.remove(m);
  }
  while (S.tempCols.length) {
    const c = S.tempCols.pop();
    const idx = CBZ.colliders.indexOf(c);
    if (idx >= 0) CBZ.colliders.splice(idx, 1);
  }
  if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();

  function addBox(w, h, d, cx, cy, cz, color) {
    const mat = new T.MeshStandardMaterial({ color: color || 0x86929e, roughness: 0.78, metalness: 0.08 });
    const m = new T.Mesh(new T.BoxGeometry(w, h, d), mat);
    m.position.set(S.YARD.x + cx, S.gy + cy + h * 0.5, S.YARD.z + cz);
    m.castShadow = true; m.receiveShadow = true;
    CBZ.scene.add(m);
    S.tempMeshes.push(m);
    const col = {
      minX: m.position.x - w * 0.5, maxX: m.position.x + w * 0.5,
      minZ: m.position.z - d * 0.5, maxZ: m.position.z + d * 0.5,
      y0: S.gy + cy, y1: S.gy + cy + h, ref: m, _city: true,
    };
    CBZ.colliders.push(col);
    S.tempCols.push(col);
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return col;
  }

  function look(ex, ey, ez, tx, ty, tz, fov) {
    const c = new T.PerspectiveCamera(fov || 44, W / H, 0.10, 4000);
    c.position.set(ex, ey, ez);
    c.lookAt(tx, ty, tz);
    c.updateMatrixWorld(true);
    return c;
  }

  function setBadge(title, sub, lines) {
    const tagBg = before ? "#9e2b2b" : "#1f7a44";
    const tagTxt = before ? "BEFORE (origin/main)" : "AFTER (Fixed)";
    const rows = (lines || []).map((l) => "<div style='font-size:12px;margin-top:2px;opacity:.95'>" + l + "</div>").join("");
    S.badge.innerHTML =
      "<div style='display:inline-block;background:rgba(12,16,22,.86);border:1px solid rgba(255,255,255,.16);border-radius:8px;padding:9px 13px;max-width:560px'>" +
      "<div style='display:flex;align-items:center;gap:8px;margin-bottom:4px'>" +
      "<span style='background:" + tagBg + ";color:#fff;font-weight:700;font-size:11px;padding:2px 7px;border-radius:4px;letter-spacing:.04em'>" + tagTxt + "</span>" +
      "<span style='font-weight:700;font-size:14px'>" + title + "</span></div>" +
      "<div style='font-size:12px;color:#d6e0ec;margin-bottom:4px'>" + sub + "</div>" +
      rows + "</div>";
  }

  // Reset player cleanly to yard center facing +Z (yaw = 0)
  const P = CBZ.player;
  const R = CBZ.playerChar;
  if (!P || !R) return { ok: false, err: "missing player or playerChar" };
  try {
    if (CBZ.characterTraversal && CBZ.characterTraversal.cancel) CBZ.characterTraversal.cancel(P, R);
    if (CBZ.verbs && CBZ.verbs.touchRelease) CBZ.verbs.touchRelease(P, "wall");
  } catch (_) {}
  for (const k of Object.keys(CBZ.keys || {})) CBZ.keys[k] = false;
  P._traversal = null;
  P._traverseSurface = null;
  P.pos.set(S.YARD.x, S.gy, S.YARD.z);
  P.vx = 0; P.vy = 0; P.vz = 0; P.speed = 0; P.grounded = true;
  P.dead = false; P.ko = 0; P.driving = false; P.inCar = false;
  P.stamina = 100; P.crouch = false; P.weapon = null;
  if (CBZ.cam) { CBZ.cam.yaw = Math.PI; CBZ.cam.pitch = 0.08; }
  R.traversePose = null; R.airPose = null; R.landPose = null;
  R.slidePose = false; R.pronePose = false; R.crouch = false; R.sitting = false;
  R.group.visible = true;
  R.group.position.copy(P.pos);
  R.group.rotation.set(0, 0, 0);
  if (R.model) { R.model.rotation.set(0, 0, 0); R.model.position.set(0, 0, 0); }
  if (CBZ.charArmTo && CBZ.charArmTo.plantRelease) CBZ.charArmTo.plantRelease(R, "both");
  for (let i = 0; i < 15; i++) CBZ.animChar(R, 0, 1 / 60);

  // Helper to measure palm residual + tilt + foot penetration during a traversal
  function measureTraverse(rig, topY, minZ, maxZ) {
    rig.group.updateMatrixWorld(true);
    const tp = rig.traversePose;
    const plants = (tp && tp._plants) || [];
    const H = CBZ.fpHands;
    const _v = new T.Vector3(), _q = new T.Quaternion();
    let maxResCm = 0, maxTiltDeg = 0, anyPlant = false, rightPose = "none", leftPose = "none";
    if (rig.parts.la && rig.parts.la.userData.cap) leftPose = rig.parts.la.userData.cap.userData.handPose || "none";
    if (rig.parts.ra && rig.parts.ra.userData.cap) rightPose = rig.parts.ra.userData.cap.userData.handPose || "none";
    for (const pl of plants) {
      if (!(pl.w > 0.5)) continue;
      anyPlant = true;
      const hand = (pl.arm === "l" ? rig.parts.la : rig.parts.ra).userData.cap;
      if (hand && H && H.PLANT_CONTACT) {
        const pc = H.PLANT_CONTACT, s = hand.userData.side < 0 ? -1 : 1;
        hand.updateMatrixWorld(true);
        const pp = hand.localToWorld(new T.Vector3(pc[0] * s, pc[1], pc[2]));
        maxResCm = Math.max(maxResCm, pp.distanceTo(pl.p) * 100);
        hand.getWorldQuaternion(_q);
        const up = _v.set(0, 1, 0).applyQuaternion(_q).y;
        maxTiltDeg = Math.max(maxTiltDeg, Math.acos(Math.max(-1, Math.min(1, up))) * 180 / Math.PI);
      }
    }
    let footInCm = 0, bodyClipCm = 0;
    const insideBox = (p, pad) => p.z > minZ - pad && p.z < maxZ + pad && p.x > S.YARD.x - 2.0 && p.x < S.YARD.x + 2.0;
    if (rig.body) {
      const pelv = rig.body.localToWorld(new T.Vector3(0, rig.hipY || 1.27, 0));
      if (insideBox(pelv, 0.04)) bodyClipCm = Math.max(bodyClipCm, Math.max(0, (topY - (pelv.y - 0.09)) * 100));
    }
    if (rig.feet && rig.low) {
      for (const s of ["ll", "rl"]) {
        const hip = rig.parts[s].getWorldPosition(new T.Vector3());
        const kn = rig.low[s].getWorldPosition(new T.Vector3());
        const ft = rig.feet[s].getWorldPosition(new T.Vector3());
        const th = hip.clone().lerp(kn, 0.5), sh = kn.clone().lerp(ft, 0.5);
        if (insideBox(ft, 0.03)) {
          const v = Math.max(0, (topY - (ft.y - 0.07)) * 100);
          footInCm = Math.max(footInCm, v);
          bodyClipCm = Math.max(bodyClipCm, v);
        }
        if (insideBox(kn, 0.03)) bodyClipCm = Math.max(bodyClipCm, Math.max(0, (topY - (kn.y - 0.065)) * 100));
        if (insideBox(th, 0.03)) bodyClipCm = Math.max(bodyClipCm, Math.max(0, (topY - (th.y - 0.075)) * 100));
        if (insideBox(sh, 0.03)) bodyClipCm = Math.max(bodyClipCm, Math.max(0, (topY - (sh.y - 0.055)) * 100));
      }
    }
    const plantedSet = new Set(plants.filter((p) => p.w > 0.05).map((p) => p.arm));
    for (const s of ["l", "r"]) {
      if (plantedSet.has(s)) continue;
      const part = s === "l" ? rig.parts.la : rig.parts.ra;
      const el = part && part.userData && part.userData.low ? part.userData.low.getWorldPosition(new T.Vector3()) : null;
      const hd = part && part.userData && part.userData.cap ? part.userData.cap.getWorldPosition(new T.Vector3()) : null;
      if (el && insideBox(el, 0.02)) bodyClipCm = Math.max(bodyClipCm, Math.max(0, (topY - (el.y - 0.05)) * 100));
      if (hd && insideBox(hd, 0.02)) bodyClipCm = Math.max(bodyClipCm, Math.max(0, (topY - (hd.y - 0.045)) * 100));
    }
    const pitchDeg = Math.abs(rig.body.rotation.x * 180 / Math.PI);
    const modelRollDeg = Math.abs((rig.model ? rig.model.rotation.z : 0) * 180 / Math.PI);
    return {
      anyPlant, maxResCm: +maxResCm.toFixed(1), maxTiltDeg: +maxTiltDeg.toFixed(1),
      footInCm: +footInCm.toFixed(1), bodyClipCm: +bodyClipCm.toFixed(1),
      pitchDeg: +pitchDeg.toFixed(1), modelRollDeg: +modelRollDeg.toFixed(1),
      leftPose, rightPose, style: (tp && tp.style) || (tp && tp.kind) || "none",
    };
  }

  let customCam = null;
  let metrics = {};
  let note = "";

  if (shot === "walk-by-wall") {
    // Long storefront wall right beside the player's left side (+X = 0.90 m)
    addBox(0.5, 2.8, 12.0, 1.15, 0, 2.0, 0x8d7a68);
    // Walk cleanly alongside the storefront sidewalk (+X/+Z grazing angle, clear of wall)
    P.pos.set(S.YARD.x - 0.35, S.gy, S.YARD.z - 1.5);
    R.group.position.copy(P.pos);
    R.group.rotation.y = 0.42;
    if (CBZ.cam) CBZ.cam.yaw = Math.PI + 0.42;
    CBZ.keys.w = true;
    let wallGrabFrames = 0;
    for (let i = 0; i < 24; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      CBZ.stepSim(1 / 60);
      if (R.parts.la && R.parts.la.userData.cap && R.parts.la.userData.cap.userData.handPose === "plant") wallGrabFrames++;
      if (R.parts.ra && R.parts.ra.userData.cap && R.parts.ra.userData.cap.userData.handPose === "plant") wallGrabFrames++;
    }
    CBZ.keys.w = false;
    R.group.updateMatrixWorld(true);
    const armPenCm = Math.max(CBZ.charArmTo.armPen(R, "l"), CBZ.charArmTo.armPen(R, "r")) * 100;
    const elbL = Math.abs(R.low.la.rotation.x * 180 / Math.PI);
    const elbR = Math.abs(R.low.ra.rotation.x * 180 / Math.PI);
    const px = R.group.position.x, py = R.group.position.y, pz = R.group.position.z;
    // Front-three-quarter close-up looking right along the wall at the walking player
    customCam = look(px - 1.75, py + 1.42, pz + 2.20, px + 0.15, py + 1.10, pz + 0.05, 42);
    metrics = { wallGrabFrames, armPenCm: +armPenCm.toFixed(2), maxElbDeg: +Math.max(elbL, elbR).toFixed(1) };
    setBadge("Walking Along Storefront Wall", "Real stepSim walking at an angle beside a storefront wall", [
      "Involuntary wall-plant frames: <b>" + wallGrabFrames + "</b> | Arm body-clip: <b>" + metrics.armPenCm + " cm</b>",
      "Elbow bend L/R: <b>" + elbL.toFixed(0) + "° / " + elbR.toFixed(0) + "°</b> | Torso pitch: <b>" + (R.body.rotation.x * 57.3).toFixed(1) + "°</b>",
    ]);
    note = "wallGrabFrames=" + wallGrabFrames + " armPenCm=" + metrics.armPenCm;

  } else if (shot === "cruise-run-arms") {
    // Player running at Gang City's default cruise speed (5.0 m/s)
    R.group.position.set(S.YARD.x, S.gy, S.YARD.z);
    R.group.rotation.set(0, 0, 0);
    let maxElb = 0, maxPen = 0;
    for (let i = 0; i < 65; i++) {
      CBZ.animChar(R, 5.0, 1 / 60);
      if (i >= 30) {
        maxElb = Math.max(maxElb, -R.low.la.rotation.x * 180 / Math.PI, -R.low.ra.rotation.x * 180 / Math.PI);
        maxPen = Math.max(maxPen, CBZ.charArmTo.armPen(R, "l"), CBZ.charArmTo.armPen(R, "r"));
      }
    }
    // Step to clean peak forward-swing phase (sin(phase) ~ 0.95) so arm pump silhouette is crystal clear
    for (let i = 0; i < 40; i++) {
      CBZ.animChar(R, 5.0, 1 / 60);
      if (Math.sin(R.phase || 0) > 0.92) break;
    }
    R.group.updateMatrixWorld(true);
    const elbL = -R.low.la.rotation.x * 180 / Math.PI, elbR = -R.low.ra.rotation.x * 180 / Math.PI;
    const px = R.group.position.x, py = R.group.position.y, pz = R.group.position.z;
    customCam = look(px + 1.65, py + 1.32, pz + 2.10, px, py + 1.08, pz, 40);
    metrics = { maxElbDeg: +maxElb.toFixed(1), armPenCm: +(maxPen * 100).toFixed(2) };
    setBadge("Default Cruise Run (5.0 m/s)", "Gang City standard WASD run pace — peak arm-pump stride", [
      "Peak elbow bend: <b>" + metrics.maxElbDeg + "°</b> (frame L/R: " + elbL.toFixed(0) + "° / " + elbR.toFixed(0) + "°)",
      "Arm rib/torso penetration: <b>" + metrics.armPenCm + " cm</b> | Outward clearance la.z=<b>" + R.parts.la.rotation.z.toFixed(2) + "</b> ra.z=<b>" + R.parts.ra.rotation.z.toFixed(2) + "</b>",
    ]);
    note = "maxElbDeg=" + metrics.maxElbDeg + " armPenCm=" + metrics.armPenCm;

  } else if (shot === "jump-apex-arms") {
    R.group.position.set(S.YARD.x, S.gy + 0.65, S.YARD.z);
    R.group.rotation.set(0, 0, 0);
    for (let i = 0; i < 30; i++) {
      R.airPose = { t: 0.28, rise: 0.10, fall: 0.05, vx: 0, vz: 4.5 };
      CBZ.animChar(R, 4.5, 1 / 60);
    }
    R.group.updateMatrixWorld(true);
    const laZ = R.parts.la.rotation.z, raZ = R.parts.ra.rotation.z;
    const armPenCm = Math.max(CBZ.charArmTo.armPen(R, "l"), CBZ.charArmTo.armPen(R, "r")) * 100;
    const crossed = (laZ < 0 || raZ > 0) ? 1 : 0;
    const px = R.group.position.x, py = R.group.position.y, pz = R.group.position.z;
    customCam = look(px + 1.35, py + 1.25, pz + 2.35, px, py + 1.05, pz, 42);
    metrics = { crossedArms: crossed, armPenCm: +armPenCm.toFixed(2), laZ: +laZ.toFixed(3), raZ: +raZ.toFixed(3) };
    setBadge("Mid-Jump Apex (airPose)", "Front three-quarter view at jump peak", [
      "Arms crossed into chest: <b>" + (crossed ? "YES (INVERTED Z)" : "NO (OUTWARD)") + "</b> | Body clip: <b>" + metrics.armPenCm + " cm</b>",
      "Shoulder abduction la.z=<b>" + laZ.toFixed(2) + "</b> (+out) | ra.z=<b>" + raZ.toFixed(2) + "</b> (-out)",
    ]);
    note = "crossed=" + crossed + " laZ=" + laZ.toFixed(2) + " raZ=" + raZ.toFixed(2);

  } else if (shot === "land-absorb-arms") {
    R.group.position.set(S.YARD.x, S.gy, S.YARD.z);
    R.group.rotation.set(0, 0, 0);
    for (let i = 0; i < 25; i++) {
      R.landPose = { t: 0.14, dur: 0.34, hard: 0.80, roll: false };
      CBZ.animChar(R, 0, 1 / 60);
    }
    R.group.updateMatrixWorld(true);
    const laZ = R.parts.la.rotation.z, raZ = R.parts.ra.rotation.z;
    const armPenCm = Math.max(CBZ.charArmTo.armPen(R, "l"), CBZ.charArmTo.armPen(R, "r")) * 100;
    const crossed = (laZ < 0 || raZ > 0) ? 1 : 0;
    const px = R.group.position.x, py = R.group.position.y, pz = R.group.position.z;
    customCam = look(px + 1.30, py + 1.15, pz + 2.25, px, py + 0.90, pz, 42);
    metrics = { crossedArms: crossed, armPenCm: +armPenCm.toFixed(2), laZ: +laZ.toFixed(3), raZ: +raZ.toFixed(3) };
    setBadge("Landing Absorb (landPose)", "Front three-quarter view at peak landing squat compression", [
      "Arms crossed into chest: <b>" + (crossed ? "YES (INVERTED Z)" : "NO (OUTWARD)") + "</b> | Body clip: <b>" + metrics.armPenCm + " cm</b>",
      "Shoulder abduction la.z=<b>" + laZ.toFixed(2) + "</b> (+out) | ra.z=<b>" + raZ.toFixed(2) + "</b> (-out)",
    ]);
    note = "crossed=" + crossed + " laZ=" + laZ.toFixed(2) + " raZ=" + raZ.toFixed(2);

  } else if (shot === "vault-speed" || shot === "vault-kong" || shot === "vault-lazy-sprint" || shot === "mantle-ledge") {
    const cfg = shot === "vault-speed"
      ? { w: 2.8, h: 0.95, d: 0.34, cz: 1.47, color: 0x7a8a98, prev: -1, opts: { speed: 7, running: true, sprinting: false, allowTop: false }, stopU: 0.48, title: "One-Hand Speed Vault (0.95 m wall)", camOff: [2.50, 1.85, 1.45] }
      : shot === "vault-kong"
      ? { w: 2.8, h: 0.95, d: 0.60, cz: 1.60, color: 0x8b7d6b, prev: 0, opts: { speed: 7, running: true, sprinting: false, allowTop: false }, stopU: 0.42, title: "Two-Hand Kong Vault (0.95 m barrier)", camOff: [2.55, 1.85, 1.35] }
      : shot === "vault-lazy-sprint"
      ? { w: 3.2, h: 1.00, d: 0.95, cz: 1.775, color: 0x5c7288, prev: 1, opts: { speed: 8, running: true, sprinting: true, allowTop: false }, stopU: 0.42, title: "Sprint Wide / Car Vault (1.0 m x 0.95 m)", camOff: [2.95, 2.05, 1.45] }
      : { w: 2.8, h: 1.55, d: 0.70, cz: 1.50, color: 0x8d857c, prev: -1, opts: { speed: 3, running: false, sprinting: false, allowTop: false }, stopU: 0.34, title: "Two-Hand Mantle Climb-Up (1.55 m ledge)", camOff: [2.20, 2.05, 1.25] };

    const col = addBox(cfg.w, cfg.h, cfg.d, 0, 0, cfg.cz, cfg.color);
    P.pos.set(S.YARD.x, S.gy, S.YARD.z);
    R.group.position.copy(P.pos);
    R.group.rotation.set(0, 0, 0);
    P._traverseStyle = cfg.prev;
    const st = CBZ.characterTraversal.start(P, R, 0, 1, Object.assign({ radius: 0.5, cars: false }, cfg.opts));
    if (!st) return { ok: false, err: "traversal did not start for " + shot };

    let worstBodyClip = 0;
    for (let f = 0; f < 160 && P._traversal; f++) {
      CBZ.characterTraversal.step(P, R, 1 / 60, true);
      const fm = measureTraverse(R, col.y1, col.minZ, col.maxZ);
      worstBodyClip = Math.max(worstBodyClip, fm.bodyClipCm);
      if (R.traversePose && R.traversePose.t >= cfg.stopU) break;
    }

    const m = measureTraverse(R, col.y1, col.minZ, col.maxZ);
    m.worstBodyClipCm = +Math.max(m.bodyClipCm, worstBodyClip).toFixed(1);
    const cx = S.YARD.x, cy = S.gy, cz = S.YARD.z + cfg.cz;
    customCam = look(cx + cfg.camOff[0], cy + cfg.camOff[1], cz + cfg.camOff[2], cx, cy + cfg.h + 0.32, cz - 0.10, 44);
    metrics = {
      palmErrCm: m.anyPlant ? m.maxResCm : 99,
      palmTiltDeg: m.anyPlant ? m.maxTiltDeg : 99,
      footPenCm: m.worstBodyClipCm,
      torsoPitchDeg: m.pitchDeg,
      modelRollDeg: m.modelRollDeg,
    };
    setBadge(cfg.title, "Style: " + m.style + " | Hand poses L/R: " + m.leftPose + " / " + m.rightPose, [
      "Palm error: <b>" + (m.anyPlant ? m.maxResCm + " cm" : "NOT PLANTED") + "</b> | Palm tilt off flat: <b>" + (m.anyPlant ? m.maxTiltDeg + "°" : "-") + "</b>",
      "Full-body obstacle clip (pelvis/legs/arms): <b>" + m.worstBodyClipCm + " cm</b> | Torso pitch: <b>" + m.pitchDeg + "°</b>",
    ]);
    note = "style=" + m.style + " res=" + m.maxResCm + "cm tilt=" + m.maxTiltDeg + "deg bodyClip=" + m.worstBodyClipCm + "cm";
  }

  if (customCam) {
    CBZ.renderer.setRenderTarget(null);
    S.realRender.call(CBZ.renderer, CBZ.scene, customCam);
    CBZ.renderer.render = function () {};
  }

  return { ok: true, note, metrics };
}

export default {
  id: "player-arms-vault-fix",
  title: "Player Arms & Vault / Mantle Realism Fix",
  description: "Eliminates involuntary walking arm grabs (wallHands/doorPalm/pushHands/humancontact), fixes holsterprops wiping right-hand poses, overhauls idle/walk/run/sprint/crouch/jump/land arm positions with zero body clipping and fixed Z signs, fixes charArmTo.plant IK elbow-circle wrist alignment, replaces fake 360-deg helicopter vault spin with real athletic two-beat lazy vault, and brings traverse-hands-check to 377/377 (0.0 cm foot/pelvis clipping).",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (Fixed)",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { mode: "city", seed: 90210, cfg_BOOT_METER: 0 },
  stageTimeoutMs: 300000,
  metrics: {
    wallGrabFrames: { label: "Involuntary wall-grab frames while walking past wall", better: "lower" },
    maxElbDeg: { label: "Cruise-run peak elbow bend (deg, ideal ~78-84)", better: "lower" },
    armPenCm: { label: "Arm penetration into torso/ribs (cm)", better: "lower" },
    crossedArms: { label: "Arms crossed inward through chest on jump/land (0=fixed)", better: "lower" },
    palmErrCm: { label: "Vault/mantle palm residual off surface (cm)", better: "lower" },
    palmTiltDeg: { label: "Vault/mantle palm tilt off flat (deg)", better: "lower" },
    footPenCm: { label: "Full-body obstacle clip (pelvis/thigh/knee/shin/foot/freeArm, cm)", better: "lower" },
    modelRollDeg: { label: "Fake 360-deg helicopter barrel-roll angle (deg)", better: "lower" },
  },
  subjects,
  stage: stageAll,
};
