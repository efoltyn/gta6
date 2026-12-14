/* Running Shirt-on-Butt & Floating Arm Blood visual preset for ba.
   Captures tight studio comparisons of:
     1. Running / sprinting characters from behind, rear 3/4, and side (verifying
        that the shirt mesh never pokes through the buttocks, hips, or groin when
        pelvisFollowMorphs and counter-rotating pelvis yaw animate a run stride).
     2. Standing waistband seams across physiques (verifying zero jagged waist teeth
        and zero waist gap).
     3. Gunshot, slash, and bleeding blood-soak decals on short-sleeve, bare bicep,
        forearm, and wrist arms — including grazing silhouette views that expose
        any floating edge gap. */

const M_AVG  = { build: "m", physique: "average",  skin: 0xd9a47a, hair: 0x2a2018, hairStyle: "short" };
const M_HVY  = { build: "m", physique: "heavy",    skin: 0xf0c39a, hair: 0x5a3e28, hairStyle: "short" };
const M_MUSC = { build: "m", physique: "muscular", skin: 0x8a5a3a, hair: 0x14100c, hairStyle: "crop" };
const M_OB   = { build: "m", physique: "obese",    skin: 0xe6b48c, hair: 0x3b2a1c, hairStyle: "short" };
const F_AVG  = { build: "f", physique: "average",  skin: 0xe6b48c, hair: 0x3a2416, hairStyle: "pony" };
const F_HVY  = { build: "f", physique: "heavy",    skin: 0x8a5a3a, hair: 0x14100c, hairStyle: "curly" };

const subjects = [
  {
    id: "run-butt-back",
    label: "Sprinting — rear 3rd-person view (shirt vs butt/pelvis)",
    mode: "run",
    view: "back",
    who: [
      { ...M_AVG,  shirt: 0xf0f2f5, pants: 0x252c38, stride: "L" },
      { ...M_HVY,  shirt: 0xe6d45a, pants: 0x222630, stride: "R" },
      { ...M_MUSC, shirt: 0xd84646, pants: 0x1e252e, stride: "L" },
      { ...F_AVG,  shirt: 0xf0f2f5, pants: 0x252c38, stride: "R" },
    ],
    focus: "Exact 3rd-person running camera angle behind the player: shirt mesh must stay completely inside trousers across buttocks and waistband.",
  },
  {
    id: "run-butt-threeq",
    label: "Sprinting — rear 3/4 view (cheek, hip & waistband)",
    mode: "run",
    view: "back3q",
    who: [
      { ...M_AVG,  shirt: 0xf0f2f5, pants: 0x252c38, stride: "L" },
      { ...M_HVY,  shirt: 0xe6d45a, pants: 0x222630, stride: "L" },
      { ...M_OB,   shirt: 0x58a4d8, pants: 0x1f242c, stride: "R" },
      { ...F_HVY,  shirt: 0xf0f2f5, pants: 0x252c38, stride: "L" },
    ],
    focus: "Rear 3/4 view highlighting glute articulation and pelvis counter-rotation without shirt geometry protruding.",
  },
  {
    id: "run-butt-side",
    label: "Sprinting — side profile (butt & front groin/waist)",
    mode: "run",
    view: "side",
    who: [
      { ...M_AVG,  shirt: 0xf0f2f5, pants: 0x252c38, stride: "L" },
      { ...M_HVY,  shirt: 0xe6d45a, pants: 0x222630, stride: "L" },
      { ...F_AVG,  shirt: 0xd84646, pants: 0x252c38, stride: "L" },
      { ...F_HVY,  shirt: 0xf0f2f5, pants: 0x252c38, stride: "R" },
    ],
    focus: "Side profile checking both lower-back/butt and front hip/groin clearance during peak sprint stride.",
  },
  {
    id: "stand-waist-seam",
    label: "Standing — waistband seam check (back & front)",
    mode: "stand",
    view: "mix",
    who: [
      { ...M_AVG,  shirt: 0xf0f2f5, pants: 0x252c38, yaw: Math.PI },
      { ...M_HVY,  shirt: 0xe6d45a, pants: 0x222630, yaw: Math.PI },
      { ...M_OB,   shirt: 0xf0f2f5, pants: 0x252c38, yaw: 0.35 },
      { ...F_AVG,  shirt: 0xd84646, pants: 0x252c38, yaw: Math.PI - 0.35 },
    ],
    focus: "Standing close-up confirming clean, seamless waistband tuck with zero jagged shirt triangles and zero gap.",
  },
  {
    id: "arm-blood-grazing",
    label: "Arm blood — grazing silhouette close-up (T-shirt sleeve, bare bicep, forearm & wrist)",
    mode: "armblood",
    view: "grazing",
    who: [
      { ...M_AVG, shirt: 0xe4e8ec, pants: 0x2d3542, shortSleeve: true, hits: ["sleeve", "bare", "foreMid", "wrist"] },
      { ...F_AVG, shirt: 0xdfe4ea, pants: 0x2d3542, shortSleeve: true, hits: ["bare", "foreMid", "wrist"] },
      { ...M_AVG, shirt: 0x45586e, pants: 0x262b33, shortSleeve: false, hits: ["sleeve", "foreMid", "wrist"] },
    ],
    focus: "Edge-on grazing camera showing whether blood soak stains and bullet holes hug the curved arm skin/sleeve or float out into mid-air.",
  },
  {
    id: "arm-blood-front-threeq",
    label: "Arm blood — front 3/4 close-up (gunshots + bleeding soak + blade slash)",
    mode: "armblood",
    view: "threeq",
    who: [
      { ...M_AVG, shirt: 0xe4e8ec, pants: 0x2d3542, shortSleeve: true, hits: ["sleeve", "bare", "foreMid", "wrist"] },
      { ...M_MUSC, shirt: 0xd8dce0, pants: 0x262b33, shortSleeve: true, hits: ["bare", "slash"] },
      { ...F_AVG, shirt: 0xe4e8ec, pants: 0x2d3542, shortSleeve: true, hits: ["bare", "foreMid", "wrist"] },
    ],
    focus: "Front 3/4 view verifying bare bicep hits land on armBare (not flipped off the short sleeve cuff) and blood conforms cleanly to curved forearms and wrists.",
  },
];

export async function stageRunShirtArmBlood(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const deadline = Date.now() + budgetMs;
    while (Date.now() < deadline) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 200);
    }
    return false;
  };
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.tagName === "SCRIPT" || child.tagName === "STYLE") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__runShirtArmBloodSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.renderer && CBZ.makeCharacter && CBZ.bodyWound && CBZ.woundSoak &&
        CBZ.game && (CBZ.bootComplete || CBZ.game.state === "title"),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(300);

    const studio = new T.Scene();
    studio.background = new T.Color(0x747c86);
    if (CBZ.ENV) studio.environment = CBZ.ENV;
    const wall = new T.Mesh(new T.BoxGeometry(16, 5, 0.2), new T.MeshLambertMaterial({ color: 0x7e8690 }));
    wall.position.set(0, 2.2, -1.1);
    studio.add(wall);
    const floor = new T.Mesh(new T.BoxGeometry(16, 0.2, 8), new T.MeshLambertMaterial({ color: 0x5f666f }));
    floor.position.set(0, -0.1, 2);
    floor.receiveShadow = true;
    studio.add(floor);

    const hemi = new T.HemisphereLight(0xeaf4ff, 0x6f7a55, 0.90);
    studio.add(hemi);
    const sun = new T.DirectionalLight(0xfff4e0, 1.05);
    sun.position.set(2.6, 4.8, 4.4);
    sun.castShadow = true;
    studio.add(sun);
    const rim = new T.DirectionalLight(0xc2d8ff, 0.35);
    rim.position.set(-3.0, 2.6, -2.5);
    studio.add(rim);

    const cam = new T.PerspectiveCamera(27, 16 / 10, 0.05, 80);
    S = window.__runShirtArmBloodSeq = { studio, cam, actors: [], origScene: CBZ.scene, origCam: CBZ.camera };

    window.__cbzVisualCompare = {
      render() {
        try {
          const r = CBZ.renderer;
          r.setSize(r.domElement.clientWidth || r.domElement.width, r.domElement.clientHeight || r.domElement.height, false);
          S.cam.aspect = r.domElement.width / r.domElement.height;
          S.cam.updateProjectionMatrix();
          r.render(S.studio, S.cam);
        } catch (_) {}
      },
    };
  }

  hideHud();
  for (const a of S.actors) {
    try { if (CBZ.woundsForget) CBZ.woundsForget(a); } catch (_) {}
    S.studio.remove(a.group);
  }
  S.actors = [];

  // Point CBZ.scene / CBZ.camera at studio while spawning wounds so wounds.js
  // distance checks and scene guards pass cleanly.
  CBZ.scene = S.studio;
  CBZ.camera = S.cam;

  const subject = input.subject;
  const who = subject.who;
  const n = who.length;
  const isArm = subject.mode === "armblood";
  const gap = isArm ? 0.62 : 0.72;

  let maxShirtButtMm = 0;
  let maxArmBloodFloatMm = 0;

  // Helpers for exact live geometry measurements
  const _ray = new T.Ray(), _v0 = new T.Vector3(), _v1 = new T.Vector3(), _v2 = new T.Vector3(), _hit = new T.Vector3();
  const _tri = new T.Triangle(), _cp = new T.Vector3(), _vp = new T.Vector3(), _inv = new T.Matrix4(), _lp = new T.Vector3();

  function measureShirtPokeMm(ch) {
    const pel = ch.skinSlots && ch.skinSlots.pelvis && ch.skinSlots.pelvis[0];
    const ts = ch.torsoShape;
    if (!pel || !ts) return 0;
    pel.updateMatrix();
    const m = pel.matrix, g = pel.geometry, pos = g.attributes.position, cnt = pos.count;
    const pv = new Float32Array(cnt * 3);
    const morphs = g.morphAttributes && g.morphAttributes.position;
    const inf = pel.morphTargetInfluences || [];
    for (let i = 0; i < cnt; i++) {
      let x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (morphs) for (let k = 0; k < morphs.length; k++) {
        const w = inf[k] || 0; if (!w) continue;
        x += morphs[k].getX(i) * w; y += morphs[k].getY(i) * w; z += morphs[k].getZ(i) * w;
      }
      _v0.set(x, y, z).applyMatrix4(m);
      pv[i * 3] = _v0.x; pv[i * 3 + 1] = _v0.y; pv[i * 3 + 2] = _v0.z;
    }
    const pIdx = g.index;
    let worst = 0;
    for (const tm of (ch.skinSlots.torso || [])) {
      const tpos = tm.geometry.attributes.position;
      for (let i = 0; i < tpos.count; i++) {
        const tx = tpos.getX(i) + tm.position.x, ty = tpos.getY(i) + tm.position.y, tz = tpos.getZ(i) + tm.position.z;
        if (ty >= ts.pTop - 0.001) continue;
        const rT = Math.hypot(tx, tz); if (rT < 0.02) continue;
        _ray.origin.set(0, ty, 0); _ray.direction.set(tx / rT, 0, tz / rT);
        let rPel = -1;
        for (let t = 0; t < pIdx.count; t += 3) {
          const a = pIdx.getX(t) * 3, b = pIdx.getX(t + 1) * 3, c = pIdx.getX(t + 2) * 3;
          const y0 = pv[a + 1], y1 = pv[b + 1], y2 = pv[c + 1];
          if ((y0 < ty && y1 < ty && y2 < ty) || (y0 > ty && y1 > ty && y2 > ty)) continue;
          _v0.set(pv[a], y0, pv[a + 2]); _v1.set(pv[b], y1, pv[b + 2]); _v2.set(pv[c], y2, pv[c + 2]);
          if (_ray.intersectTriangle(_v0, _v1, _v2, false, _hit)) {
            const d = Math.hypot(_hit.x, _hit.z);
            if (d > rPel) rPel = d;
          }
        }
        if (rPel > 0) worst = Math.max(worst, (rT - rPel) * 700);
      }
    }
    return worst;
  }

  function minDistToArmWorld(ch, armPivot, worldPt) {
    let best = Infinity;
    armPivot.traverse((o) => {
      if (!o.isMesh || !o.geometry || (o.renderOrder > 0 && o.renderOrder < 1)) return;
      if (o.name && o.name.indexOf("hand_") === 0) return;
      _inv.copy(o.matrixWorld).invert();
      _lp.copy(worldPt).applyMatrix4(_inv);
      const pa = o.geometry.attributes.position, idx = o.geometry.index ? o.geometry.index.array : null;
      const nt = idx ? idx.length / 3 : pa.count / 3;
      let b2 = Infinity;
      for (let t = 0; t < nt; t++) {
        const i0 = idx ? idx[t * 3] : t * 3, i1 = idx ? idx[t * 3 + 1] : t * 3 + 1, i2 = idx ? idx[t * 3 + 2] : t * 3 + 2;
        _v0.fromBufferAttribute(pa, i0); _v1.fromBufferAttribute(pa, i1); _v2.fromBufferAttribute(pa, i2);
        _tri.set(_v0, _v1, _v2); _tri.closestPointToPoint(_lp, _cp);
        const d = _cp.distanceTo(_lp); if (d < b2) b2 = d;
      }
      if (b2 * 700 < best) best = b2 * 700;
    });
    return best;
  }

  for (let i = 0; i < n; i++) {
    const w = who[i];
    const look = {
      build: w.build,
      physique: w.physique || "average",
      skin: w.skin,
      hair: w.hair,
      hairStyle: w.hairStyle || "short",
      torso: w.shirt, collar: w.shirt, arms: w.shirt,
      legs: w.pants, shoes: 0x1e2024,
      shortSleeve: w.shortSleeve != null ? w.shortSleeve : true,
    };
    const ch = CBZ.makeCharacter(look);
    ch.group.userData.dynamic = true;
    const gx = (i - (n - 1) / 2) * gap;
    ch.group.position.set(gx, 0, 0.5);

    let yaw = 0;
    if (w.yaw != null) yaw = w.yaw;
    else if (subject.view === "back") yaw = Math.PI;
    else if (subject.view === "back3q") yaw = Math.PI - 0.58;
    else if (subject.view === "side") yaw = -Math.PI / 2;
    else if (subject.view === "grazing") yaw = 0.08;
    else if (subject.view === "threeq") yaw = -0.58;
    ch.group.rotation.y = yaw;

    S.studio.add(ch.group);
    const actor = { char: ch, group: ch.group, pos: ch.group.position, dead: false };
    S.actors.push(actor);

    if (subject.mode === "run") {
      // Peak sprint stride matching animChar + gait.js (strong hip flexion/extension + pelvis yaw)
      const sgn = w.stride === "R" ? -1 : 1;
      ch.body.rotation.x = 0.22;
      ch.body.rotation.y = 0.09 * sgn;
      ch.parts.ll.rotation.x = -0.88 * sgn;
      ch.parts.rl.rotation.x =  0.66 * sgn;
      if (ch.low && ch.low.ll) ch.low.ll.rotation.x = sgn > 0 ? 0.52 : 1.05;
      if (ch.low && ch.low.rl) ch.low.rl.rotation.x = sgn > 0 ? 1.05 : 0.52;
      ch.parts.la.rotation.x =  0.65 * sgn;
      ch.parts.ra.rotation.x = -0.78 * sgn;
      if (ch.low && ch.low.la) ch.low.la.rotation.x = -0.95;
      if (ch.low && ch.low.ra) ch.low.ra.rotation.x = -1.15;
      const pel = ch.skinSlots && ch.skinSlots.pelvis && ch.skinSlots.pelvis[0];
      if (pel) {
        pel.rotation.y = -0.15 * sgn;
        if (pel.onBeforeRender) pel.onBeforeRender();
      }
      ch.group.updateMatrixWorld(true);
      maxShirtButtMm = Math.max(maxShirtButtMm, measureShirtPokeMm(ch));
    } else if (subject.mode === "stand") {
      ch.group.updateMatrixWorld(true);
      maxShirtButtMm = Math.max(maxShirtButtMm, measureShirtPokeMm(ch));
    } else if (subject.mode === "armblood") {
      // Slightly abduct arms so both outer arm silhouettes sit clear against the studio backdrop
      ch.parts.la.rotation.set(-0.12, 0, 0.24);
      ch.parts.ra.rotation.set(-0.12, 0, -0.24);
      if (ch.low && ch.low.la) ch.low.la.rotation.x = -0.18;
      if (ch.low && ch.low.ra) ch.low.ra.rotation.x = -0.18;
      ch.group.updateMatrixWorld(true);

      // Position camera near studio before stamping wounds
      S.cam.position.set(0, 1.12, 2.55);
      S.cam.lookAt(0, 1.08, 0.5);
      S.cam.updateMatrixWorld(true);

      // Stamp wounds on the outer (+X) face of left arm (la, on screen left in front/grazing view)
      // AND front/outer face of right arm (ra) so grazing view shows edge-on silhouette clearly!
      const laUpper = ch.skinSlots.arms[0];
      const laBare = laUpper && laUpper.userData && laUpper.userData.bare;
      const laLower = ch.skinSlots.armsLower[0];
      const stampSite = (mesh, ly, ang, opts, ml) => {
        if (!mesh || !mesh.geometry) return;
        const lh = CBZ.humanLimbHalfAt ? CBZ.humanLimbHalfAt(mesh.geometry, ly) : { hx: 0.06, hz: 0.06, cz: 0 };
        const lx = Math.cos(ang) * lh.hx, lz = lh.cz + Math.sin(ang) * lh.hz;
        const wp = new T.Vector3(lx, ly, lz).applyMatrix4(mesh.matrixWorld);
        const outW = new T.Vector3(Math.cos(ang), 0, Math.sin(ang)).transformDirection(mesh.matrixWorld);
        const from = wp.clone().addScaledVector(outW, 2.0);
        // Reset burst timer so every deterministic demo hit lands cleanly
        actor._woundT = -1e9; actor._woundBurst = 0;
        CBZ.bodyWound(actor, Object.assign({
          x: wp.x, y: wp.y, z: wp.z,
          fromX: from.x, fromZ: from.z,
          dir: { x: -outW.x, y: -outW.y, z: -outW.z },
        }, opts));
        if (ml > 0) CBZ.woundSoak(actor, wp.x, wp.y, wp.z, ml, true);
      };

      const ang = subject.view === "grazing" ? 0.0 : 0.72; // 0.0 = outer edge (+X), 0.72 = front-outer 3/4
      for (const h of (w.hits || [])) {
        if (h === "sleeve")  stampSite(laUpper, 0.16, ang, { cal: 1.4, wkey: "ak" }, 35);
        if (h === "bare")    stampSite(laBare || laUpper, -0.10, ang, { cal: 1.4, wkey: "ak" }, 40);
        if (h === "foreMid") stampSite(laLower, 0.01, ang, { cal: 1.4, wkey: "ak" }, 40);
        if (h === "wrist")   stampSite(laLower, -0.13, ang, { cal: 1.3, wkey: "ak" }, 35);
        if (h === "slash")   stampSite(laLower, -0.02, ang, { melee: "blade", slash: true, bladeMm: 42 }, 40);
      }

      ch.group.updateMatrixWorld(true);
      ch.parts.la.traverse((o) => {
        if (!o.isMesh || !o.geometry || !(o.renderOrder > 0 && o.renderOrder < 1)) return;
        o.updateMatrixWorld(true);
        const pos = o.geometry.attributes.position;
        for (let vi = 0; vi < pos.count; vi++) {
          _vp.fromBufferAttribute(pos, vi).applyMatrix4(o.matrixWorld);
          maxArmBloodFloatMm = Math.max(maxArmBloodFloatMm, minDistToArmWorld(ch, ch.parts.la, _vp));
        }
      });
    }
  }

  const c = S.cam;
  if (isArm) {
    c.position.set(0.08, 1.12, 2.38);
    c.lookAt(0.08, 1.08, 0.5);
  } else if (subject.mode === "stand") {
    c.position.set(0, 1.00, 3.35);
    c.lookAt(0, 0.96, 0.5);
  } else {
    c.position.set(0, 1.04, 3.65);
    c.lookAt(0, 0.94, 0.5);
  }

  const metrics = {
    shirtButtPokeMm: +maxShirtButtMm.toFixed(1),
    armBloodFloatMm: +maxArmBloodFloatMm.toFixed(1),
  };
  window.__cbzVisualCompare.metrics = () => metrics;
  window.__cbzVisualCompare.render();
  return { ok: true, metrics };
}

export default {
  id: "run-shirt-arm-blood",
  title: "Running Shirt-on-Butt & Floating Arm Blood — Before / After",
  description: "Verifies running/standing shirt-to-pelvis waist tuck (zero shirt poking out of the buttocks during sprint) and conformal arm blood decal wrapping (zero floating blood stains on sleeves, bare biceps, forearms, and wrists).",
  viewport: { width: 1400, height: 820 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 420000,
  metrics: {
    shirtButtPokeMm: { label: "max shirt protrusion past pelvis", unit: "mm", lowerIsBetter: true },
    armBloodFloatMm: { label: "max arm blood decal float gap", unit: "mm", lowerIsBetter: true },
  },
  subjects,
  stage: stageRunShirtArmBlood,
};
