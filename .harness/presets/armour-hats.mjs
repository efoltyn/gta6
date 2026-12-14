/* Armour & Hats visual preset for ba.
   Captures close-ups of every body-armour system (city/armor.js vests/carriers/SWAT,
   entities/combatkit.js military plate carriers) and every hat & helmet family
   (entities/headwear.js) across male/female bodies and multiple angles (front,
   3/4, side, back) under production lighting and quality level 3. */

const M0 = { build: "m", physique: "average", skin: 0xd9a47a, hair: 0x2a2018, hairStyle: "short" };
const M1 = { build: "m", physique: "muscular", skin: 0x8a5a3a, hair: 0x14100c, hairStyle: "crop" };
const M2 = { build: "m", physique: "heavy", skin: 0xf0c39a, hair: 0x5a3e28, hairStyle: "short", beard: "full" };
const F0 = { build: "f", physique: "average", skin: 0xe6b48c, hair: 0x3a2416, hairStyle: "long" };
const F1 = { build: "f", physique: "slim", skin: 0xf2cbb0, hair: 0xb98a4a, hairStyle: "pony" };
const F2 = { build: "f", physique: "heavy", skin: 0x8a5a3a, hair: 0x14100c, hairStyle: "curly" };

const subjects = [
  // ---- ARMOUR: Gang City / Prison / Gunstore (city/armor.js) ----
  {
    id: "armor-city-front",
    label: "City armour — front (Soft Vest, Plate Carrier, SWAT Plate, SWAT + Helmet)",
    view: "front",
    frame: "torso",
    who: [
      { ...M0, wear: "police", armor: ["softVest"] },
      { ...M0, wear: "street", armor: ["plateCarrier"] },
      { ...M1, wear: "swat", armor: ["swatVest"] },
      { ...M0, wear: "swat", armor: ["swatVest", "helmet"] },
    ],
    focus: "Front silhouette, plate bevels, shoulder straps, webbing, pouches, shoulder pads, fabric texture, and ballistic helmet fit.",
  },
  {
    id: "armor-city-threeq",
    label: "City armour — 3/4 view (Soft Vest, Plate Carrier, SWAT Plate, SWAT + Helmet)",
    view: "threeq",
    frame: "torso",
    who: [
      { ...M0, wear: "police", armor: ["softVest"] },
      { ...M0, wear: "street", armor: ["plateCarrier"] },
      { ...M1, wear: "swat", armor: ["swatVest"] },
      { ...M0, wear: "swat", armor: ["swatVest", "helmet"] },
    ],
    focus: "Three-quarter depth, plate contour, cummerbund wrap, arm clearance, and whether shoulder pads look sculpted or boxy.",
  },
  {
    id: "armor-city-back",
    label: "City armour — back view",
    view: "back",
    frame: "torso",
    who: [
      { ...M0, wear: "police", armor: ["softVest"] },
      { ...M0, wear: "street", armor: ["plateCarrier"] },
      { ...M1, wear: "swat", armor: ["swatVest"] },
      { ...M0, wear: "swat", armor: ["swatVest", "helmet"] },
    ],
    focus: "Back plate bag, drag handle, shoulder strap transition, cummerbund closure, and rear helmet detail.",
  },
  {
    id: "armor-city-women",
    label: "City armour on women (average & heavy) — 3/4 view",
    view: "threeq",
    frame: "torso",
    who: [
      { ...F0, wear: "police", armor: ["softVest"] },
      { ...F0, wear: "street", armor: ["plateCarrier"] },
      { ...F2, wear: "swat", armor: ["swatVest", "helmet"] },
      { ...F1, wear: "street", armor: ["plateCarrier", "helmet"] },
    ],
    focus: "Contouring over female torso without floating gaps, clipping, or blocky distortion.",
  },
  {
    id: "armor-combatkit-threeq",
    label: "Military combat kit (entities/combatkit.js) — 3/4 view",
    view: "threeq",
    frame: "torso",
    who: [
      { ...M0, combat: { loadout: "rifleman", nation: "republic" } },
      { ...M1, combat: { loadout: "gunner", nation: "veridia" } },
      { ...M0, combat: { loadout: "medic", nation: "solara" } },
      { ...F2, combat: { loadout: "rifleman", nation: "kesh" } },
    ],
    focus: "US OCP rifleman, Bundeswehr gunner, Russian 6B47 medic, female heavy soldier (check plate float and pouch sculpting).",
  },
  {
    id: "armor-combatkit-back",
    label: "Military combat kit — back view",
    view: "back",
    frame: "torso",
    who: [
      { ...M0, combat: { loadout: "rifleman", nation: "republic" } },
      { ...M1, combat: { loadout: "officer", nation: "republic" } },
      { ...M0, combat: { loadout: "medic", nation: "solara" } },
      { ...M2, combat: { loadout: "militia", nation: "rebels" } },
    ],
    focus: "Hydration carrier, manpack radio, medic aidbag, militia chest rig harness.",
  },

  // ---- HATS: Everyday & Shop hats (entities/headwear.js) ----
  {
    id: "hats-everyday-threeq",
    label: "Everyday & shop hats — 3/4 close-up",
    view: "threeq",
    frame: "hats",
    who: [
      { ...M0, hat: ["ballcap", "", 0x1f3a6b] },
      { ...M1, hat: ["ballcap", "snap", 0x1b1d22] },
      { ...F1, hat: ["ballcap", "back", 0xa82a2a] },
      { ...F0, hat: ["beanie", "", 0x2c3038] },
      { ...M0, hat: ["fedora", "", 0x3b3a38] },
      { ...M2, hat: ["trilby", "", 0x5c554c] },
    ],
    focus: "Crown proportion, fabric/felt look, bill curve, sweatband seating, ribbon/stitching, hair fit.",
  },
  {
    id: "hats-everyday-side",
    label: "Everyday & shop hats — side profile",
    view: "side",
    frame: "hats",
    who: [
      { ...M0, hat: ["ballcap", "", 0x1f3a6b] },
      { ...M1, hat: ["ballcap", "snap", 0x1b1d22] },
      { ...F1, hat: ["ballcap", "back", 0xa82a2a] },
      { ...F0, hat: ["beanie", "", 0x2c3038] },
      { ...M0, hat: ["fedora", "", 0x3b3a38] },
      { ...M2, hat: ["trilby", "", 0x5c554c] },
    ],
    focus: "Side silhouette: bill projection, crown depth vs narrow head scale, ear clearance, rear seating.",
  },
  {
    id: "hats-brims-threeq",
    label: "Brimmed & specialty hats — 3/4 close-up",
    view: "threeq",
    frame: "hats",
    who: [
      { ...M0, hat: ["cowboy", "", 0x7d5d3b] },
      { ...M1, hat: ["campaign", "sheriff", 0x85724e] },
      { ...F0, hat: ["bucket", "", 0x62684d] },
      { ...F1, hat: ["sun", "", 0xe2ce9c] },
      { ...M2, hat: ["hardhat", "", 0xe4b81e] },
      { ...M0, hat: ["beret", "", 0x6e1b20] },
    ],
    focus: "Cowboy pinch/curl, campaign Montana peaks, bucket brim, sun hat weave/drape, hard hat shell/ribs, beret drape.",
  },
  {
    id: "hats-brims-side",
    label: "Brimmed & specialty hats — side profile",
    view: "side",
    frame: "hats",
    who: [
      { ...M0, hat: ["cowboy", "", 0x7d5d3b] },
      { ...M1, hat: ["campaign", "sheriff", 0x85724e] },
      { ...F0, hat: ["bucket", "", 0x62684d] },
      { ...F1, hat: ["sun", "", 0xe2ce9c] },
      { ...M2, hat: ["hardhat", "", 0xe4b81e] },
      { ...M0, hat: ["beret", "", 0x6e1b20] },
    ],
    focus: "Side profile of brimmed hats, hard hat shell height, beret tilt.",
  },
  {
    id: "hats-uniform-wraps-threeq",
    label: "Uniform caps & cloth wraps — 3/4 close-up",
    view: "threeq",
    frame: "hats",
    who: [
      { ...M0, hat: ["peaked", "police", 0x1b2233, null, "silver"] },
      { ...M1, hat: ["peaked", "captain", 0xeeefe9] },
      { ...M0, hat: ["milcap", "", 0x45503a] },
      { ...M1, hat: ["bandana", "", 0xa0282a] },
      { ...M1, hat: ["durag", "", 0x16181c] },
      { ...M0, hat: ["turban", "", 0x203a68] },
    ],
    focus: "Police peaked cap saddle/peak/badge, captain cap, military patrol cap, bandana folds, durag sheen, turban wraps.",
  },
  {
    id: "hats-helmets-threeq",
    label: "Helmets — 3/4 close-up",
    view: "threeq",
    frame: "hats",
    who: [
      { ...M0, hat: ["ballistic", "swat", 0x1d2024] },
      { ...M1, hat: ["ballistic", "", 0x6b624d] },
      { ...M0, hat: ["b6b47", "", 0x51573c, 0x3b3d2e] },
      { ...M2, hat: ["pasgt", "", 0x4c5236] },
      { ...M0, hat: ["riot", "", 0x15181e] },
      { ...F1, hat: ["moto", "", 0x16181c, 0xb82424] },
    ],
    focus: "Shell silhouette, matte finish vs gloss, rails, NVG shroud, chinstrap, riot visor, full-face moto helmet.",
  },
  {
    id: "hats-helmets-side",
    label: "Helmets — side profile",
    view: "side",
    frame: "hats",
    who: [
      { ...M0, hat: ["ballistic", "swat", 0x1d2024] },
      { ...M1, hat: ["ballistic", "", 0x6b624d] },
      { ...M0, hat: ["b6b47", "", 0x51573c, 0x3b3d2e] },
      { ...M2, hat: ["pasgt", "", 0x4c5236] },
      { ...M0, hat: ["riot", "", 0x15181e] },
      { ...F1, hat: ["moto", "", 0x16181c, 0xb82424] },
    ],
    focus: "Helmet side profile: standoff off skull, ear cut, chinstrap routing, rear counterweight/skirt.",
  },
  {
    id: "fullbody-mix",
    label: "Full-body proportion check — hats & armour together",
    view: "threeq",
    frame: "body",
    who: [
      { ...M0, wear: "police", armor: ["softVest"] },
      { ...M1, wear: "swat", armor: ["swatVest", "helmet"] },
      { ...M0, wear: "street", armor: ["plateCarrier"], hat: ["ballcap", "snap", 0x1b1d22] },
      { ...F0, wear: "street", hat: ["fedora", "", 0x3b3a38] },
      { ...M0, combat: { loadout: "rifleman", nation: "republic" } },
    ],
    focus: "Overall proportion and visual cohesion of hats and body armour on full standing characters.",
  },
];

export async function stageArmourHats(input) {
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

  let S = window.__armourHatsSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.renderer && CBZ.makeCharacter && CBZ.headwear && CBZ.cityArmorDressPed && CBZ.combatKit &&
        CBZ.game && (CBZ.bootComplete || CBZ.game.state === "title"),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(300);

    const studio = new T.Scene();
    studio.background = new T.Color(0x6d747e);
    if (CBZ.ENV) studio.environment = CBZ.ENV;
    const wall = new T.Mesh(new T.BoxGeometry(16, 5, 0.2), new T.MeshLambertMaterial({ color: 0x767d87 }));
    wall.position.set(0, 2.2, -1.1);
    studio.add(wall);
    const floor = new T.Mesh(new T.BoxGeometry(16, 0.2, 8), new T.MeshLambertMaterial({ color: 0x5c626a }));
    floor.position.set(0, -0.1, 2);
    floor.receiveShadow = true;
    studio.add(floor);

    // Match the game's daytime lighting (src/core/lights.js)
    const hemi = new T.HemisphereLight(0xeaf4ff, 0x6f7a55, 0.85);
    studio.add(hemi);
    const sun = new T.DirectionalLight(0xfff4e0, 1.05);
    sun.position.set(2.8, 5.2, 4.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.left = -4; sun.shadow.camera.right = 4;
    sun.shadow.camera.top = 3; sun.shadow.camera.bottom = -1;
    studio.add(sun);
    const rim = new T.DirectionalLight(0xc2d8ff, 0.28);
    rim.position.set(-3.2, 2.6, -2.5);
    studio.add(rim);

    const cam = new T.PerspectiveCamera(28, 16 / 10, 0.05, 80);
    S = window.__armourHatsSeq = { studio, cam, rigs: [] };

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
  for (const r of S.rigs) S.studio.remove(r.group);
  S.rigs = [];

  const subject = input.subject;
  const who = subject.who;
  const n = who.length;
  const frame = subject.frame || "torso";
  const gap = frame === "hats" ? 0.44 : frame === "torso" ? 0.72 : 0.88;
  const yaw = subject.view === "threeq" ? -0.56
    : subject.view === "side" ? -Math.PI / 2
    : subject.view === "back" ? Math.PI
    : 0;

  const JEAN = 0x39414f, TEE = 0xd8dce0;
  const _v = new T.Vector3();
  let totalArmorTris = 0, totalHatTris = 0;

  for (let i = 0; i < n; i++) {
    const w = who[i];
    const look = {
      build: w.build,
      physique: w.physique || "average",
      skin: w.skin,
      hair: w.hair,
      hairStyle: w.hairStyle || "short",
      beard: w.beard || undefined,
      torso: TEE, collar: TEE, arms: TEE, legs: JEAN, shoes: 0x222428,
      shortSleeve: w.wear === "street",
    };
    const ch = CBZ.makeCharacter(look);
    ch.group.userData.dynamic = true;
    ch.group.position.set((i - (n - 1) / 2) * gap, 0, 0.5);
    ch.group.rotation.y = yaw;
    S.studio.add(ch.group);
    ch.group.updateMatrixWorld(true);

    // Dress outfit
    if (w.wear === "street" && CBZ.cityRecolorRig) {
      const colors = { legs: JEAN, torso: TEE, collar: TEE, arms: TEE, shoes: 0x222428 };
      try { CBZ.cityRecolorRig(ch, colors, { id: "civvies", colors, composite: { shirt: TEE, legs: JEAN, items: [] } }); } catch (_) {}
    } else if (w.wear && CBZ.cityOutfitCatalog && CBZ.cityRecolorRig) {
      const cat = CBZ.cityOutfitCatalog();
      const rec = cat && cat[w.wear];
      if (rec) try { CBZ.cityRecolorRig(ch, rec.colors, rec); } catch (_) {}
    }

    // Mount city armor
    if (w.armor && CBZ.cityArmorDressPed) {
      try { CBZ.cityArmorDressPed({ char: ch }, w.armor); } catch (_) {}
    }

    // Mount military combatKit
    if (w.combat && CBZ.combatKit) {
      try { CBZ.combatKit.wear(ch, w.combat); } catch (_) {}
    }

    // Mount explicit hat
    if (w.hat && CBZ.headwear) {
      const [kind, variant, color, accent, metal] = w.hat;
      try {
        CBZ.headwear.wear(ch, kind, {
          owner: "outfit",
          variant: variant || undefined,
          color: color != null ? color : undefined,
          accent: accent != null ? accent : undefined,
          metal: metal || undefined,
        });
      } catch (_) {}
    }

    ch.group.updateMatrixWorld(true);

    // Align head heights for hat close-ups
    if (frame === "hats") {
      try {
        ch.head.getWorldPosition(_v);
        ch.group.position.y += 1.62 - _v.y;
        ch.group.updateMatrixWorld(true);
      } catch (_) {}
    }

    // Count tris on armour & headwear
    ch.group.traverse((o) => {
      if (!o.isMesh || !o.visible || !o.geometry) return;
      const t = o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3;
      if (o.userData.armorKind || o.userData.combatKit) totalArmorTris += t;
      if (o.userData.hatRole) totalHatTris += t;
    });

    S.rigs.push(ch);
  }

  const c = S.cam;
  if (frame === "hats") {
    c.position.set(0, 1.67, 3.65);
    c.lookAt(0, 1.64, 0.5);
  } else if (frame === "torso") {
    c.position.set(0, 1.38, 4.35);
    c.lookAt(0, 1.30, 0.5);
  } else {
    c.position.set(0, 1.04, 6.9);
    c.lookAt(0, 0.96, 0.5);
  }

  const metrics = {
    armorTris: Math.round(totalArmorTris),
    hatTris: Math.round(totalHatTris),
  };
  window.__cbzVisualCompare.metrics = () => metrics;
  window.__cbzVisualCompare.render();
  return { ok: true, metrics };
}

export default {
  id: "armour-hats",
  title: "Armour & Hats — Before / After Realism Pass",
  description: "Close-up studio inspection of Gang City body armour (soft vest, plate carrier, SWAT plate), military combat kit, and every hat and helmet family.",
  viewport: { width: 1400, height: 820 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 420000,
  metrics: {
    armorTris: { label: "visible armour triangles", unit: "tris" },
    hatTris: { label: "visible headwear triangles", unit: "tris" },
  },
  subjects,
  stage: stageArmourHats,
};
