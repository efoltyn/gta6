/* Gang City hands-up animation, for ba / tools/visual-compare.mjs.

   Boots the real Gang City game once per side, freezes rAF, and photographs:
     - STUDIO: 4 Gang City bodies (street man, bare-arm athletic man, street
       woman, hoodie muscular man) driven through CBZ.animChar with
       ch.handsUp = true from front, three-quarter, side, back, close-up, and
       a 4-beat raise/hold timeline strip (0.08s, 0.22s, 0.60s, 1.80s).
     - LIVE CITY: the actual Gang City player (CBZ.playerChar.handsUp = true)
       from front three-quarter and rear chase camera, plus a live Gang City
       ped held at gunpoint (CBZ.cityMarkGunpoint). */

const CAST = [
  { build: "m", physique: "average",  skin: 0xd9a47a, hair: 0x2a2018, hairStyle: "short", wear: "street" },
  { build: "m", physique: "athletic", skin: 0x8a5a3a, hair: 0x14100c, hairStyle: "buzz",  fit: "gym" },
  { build: "f", physique: "average",  skin: 0xe6b48c, hair: 0x3a2416, hairStyle: "pony",  wear: "street" },
  { build: "m", physique: "muscular", skin: 0xc08a5a, hair: 0x1a1410, hairStyle: "short", wear: "hoodie" },
];

const CLOSE_CAST = [
  { build: "m", physique: "athletic", skin: 0x8a5a3a, hair: 0x14100c, hairStyle: "buzz", fit: "gym" },
  { build: "f", physique: "average",  skin: 0xe6b48c, hair: 0x3a2416, hairStyle: "pony", wear: "street" },
];

const subjects = [
  {
    id: "studio-front",
    label: "Hands up — front (4 Gang City builds)",
    kind: "studio",
    view: "front",
    frame: "full",
    who: CAST,
    focus: "Front silhouette: shoulder height, elbow bend, hand openness and palm orientation, natural stance and asymmetry.",
  },
  {
    id: "studio-threeq",
    label: "Hands up — three-quarter (40 deg)",
    kind: "studio",
    view: "threeq",
    frame: "full",
    who: CAST,
    focus: "Three-quarter angle: elbows forward of torso, shoulder sockets closed, hands up beside head/shoulders with open palms.",
  },
  {
    id: "studio-side",
    label: "Hands up — side profile",
    kind: "studio",
    view: "side",
    frame: "full",
    who: CAST,
    focus: "Side profile: shoulder sockets must stay attached (no 20cm forward detachment), natural torso poise and elbow angle.",
  },
  {
    id: "studio-back",
    label: "Hands up — rear view (chase perspective)",
    kind: "studio",
    view: "back",
    frame: "full",
    who: CAST,
    focus: "What the Gang City chase camera sees: shoulder blades, elbows out, hands raised clearly above shoulders.",
  },
  {
    id: "studio-close",
    label: "Hands up — close-up (shoulders, elbows, palms)",
    kind: "studio",
    view: "threeq25",
    frame: "upper",
    who: CLOSE_CAST,
    focus: "Upper-body close-up: bare shoulder joint integrity, elbow bend, wrist rotation, and open splayed fingers.",
  },
  {
    id: "studio-motion",
    label: "Hands up — raise & hold sequence (0.08s / 0.22s / 0.60s / 1.80s)",
    kind: "studio",
    view: "threeq25",
    frame: "full",
    times: [0.08, 0.22, 0.60, 1.80],
    who: [CAST[0], CAST[0], CAST[0], CAST[0]],
    focus: "Left to right: quick initial raise (0.08s), mid-lift (0.22s), settled hands-up (0.60s), live breathing hold (1.80s).",
  },
  {
    id: "city-player-front",
    label: "Gang City live — player hands up (front 3/4)",
    kind: "city-player",
    camMode: "front",
    focus: "The live Gang City player (CBZ.playerChar.handsUp = true) on the street, viewed from front three-quarter.",
  },
  {
    id: "city-player-chase",
    label: "Gang City live — player hands up (chase camera)",
    kind: "city-player",
    camMode: "chase",
    focus: "The live Gang City player (CBZ.playerChar.handsUp = true) from the rear third-person play camera.",
  },
  {
    id: "city-ped-gunpoint",
    label: "Gang City live — ped gunpoint hands up",
    kind: "city-ped",
    focus: "A live Gang City ped held at gunpoint (CBZ.cityMarkGunpoint), checking parity with the improved hands-up pose.",
  },
];

async function stageHandsUp(input) {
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
  const hideHud = () => {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.tagName === "SCRIPT" || child.tagName === "STYLE") continue;
      child.style.visibility = "hidden";
    }
  };
  const heal = () => {
    if (CBZ.player) {
      CBZ.player.hp = 100;
      CBZ.player.dead = false;
      if (CBZ.player.stamina != null) CBZ.player.stamina = 100;
    }
  };
  const step = (secs) => {
    const n = Math.max(0, Math.round(secs * 60));
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0;
      CBZ.slowmo = 0;
      try { CBZ.stepSim(1 / 60); } catch (_) {}
      heal();
    }
  };

  let S = window.__handsUpSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && (CBZ.bootComplete || CBZ.game.state === "title") &&
        CBZ.stepSim && document.getElementById("playBtn"),
      300000
    );
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing") return true;
      const button = document.getElementById("playBtn");
      if (button) button.click();
      return CBZ.game.state === "playing";
    }, 120000, 300);
    if (!playing) return { ok: false, err: "never reached playing" };
    if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    await wait(700);
    if (CBZ.setFPS) CBZ.setFPS(false);
    step(1.0);

    // Clean studio scene with 20cm height ruler wall
    const studio = new T.Scene();
    studio.background = new T.Color(0x555a62);
    const wall = new T.Mesh(new T.BoxGeometry(14, 4, 0.2), new T.MeshLambertMaterial({ color: 0x676d76 }));
    wall.position.set(0, 2, -0.9);
    studio.add(wall);
    const floor = new T.Mesh(new T.BoxGeometry(14, 0.2, 8), new T.MeshLambertMaterial({ color: 0x595e66 }));
    floor.position.set(0, -0.1, 2);
    studio.add(floor);
    const lineMat = new T.MeshLambertMaterial({ color: 0x3b4048 });
    const metreMat = new T.MeshLambertMaterial({ color: 0x20242a });
    for (let i = 2; i <= 11; i++) {
      const h = i * 0.2, whole = i % 5 === 0;
      const l = new T.Mesh(new T.BoxGeometry(14, whole ? 0.02 : 0.012, 0.02), whole ? metreMat : lineMat);
      l.position.set(0, h, -0.79);
      studio.add(l);
    }
    studio.add(new T.AmbientLight(0xffffff, 0.42));
    const key = new T.DirectionalLight(0xffffff, 0.56); key.position.set(2.0, 4.2, 5.2); studio.add(key);
    const fill = new T.DirectionalLight(0xdbe8ff, 0.22); fill.position.set(-2.8, 2.4, 3.0); studio.add(fill);
    const rim = new T.DirectionalLight(0xbfd4ff, 0.20); rim.position.set(-1.5, 3.0, -2.5); studio.add(rim);

    const cam = new T.PerspectiveCamera(30, 16 / 10, 0.05, 80);
    const worldCam = new T.PerspectiveCamera(38, 16 / 10, 0.05, 4000);
    const gx = CBZ.player.pos.x, gy = CBZ.player.pos.y, gz = CBZ.player.pos.z;
    S = window.__handsUpSeq = { studio, cam, worldCam, rigs: [], mode: "studio", view: null, gx, gy, gz, ped: null };

    window.__cbzVisualCompare = {
      render() {
        try {
          const r = CBZ.renderer;
          r.setSize(r.domElement.clientWidth || r.domElement.width, r.domElement.clientHeight || r.domElement.height, false);
          const aspect = r.domElement.width / r.domElement.height;
          if (S.mode === "studio") {
            S.cam.aspect = aspect;
            S.cam.updateProjectionMatrix();
            r.render(S.studio, S.cam);
          } else {
            const c = S.view || CBZ.camera;
            c.aspect = aspect;
            c.updateProjectionMatrix();
            try { if (CBZ.skyDome && CBZ.skyDome.parent) CBZ.skyDome.parent.position.copy(c.position); } catch (_) {}
            r.render(CBZ.scene, c);
          }
        } catch (_) {}
      },
    };
  }

  hideHud();
  const sub = input.subject;
  const JEAN = 0x39414f, TEE = 0xf0f0f0;
  function lookOf(w) {
    const c = { build: w.build, skin: w.skin, hair: w.hair, shoes: 0x2b2b2b };
    if (w.physique) c.physique = w.physique;
    if (w.hairStyle) c.hairStyle = w.hairStyle;
    if (w.fit === "gym") {
      if (w.build === "f") Object.assign(c, { torso: 0x8a2f4a, collar: w.skin, arms: w.skin, waist: w.skin, pelvis: 0x20242c, legs: 0x20242c, shins: w.skin });
      else Object.assign(c, { torso: 0x34404c, collar: w.skin, arms: w.skin, pelvis: 0x1d2530, legs: 0x1d2530, shins: w.skin });
    } else {
      Object.assign(c, { torso: TEE, collar: TEE, arms: TEE, legs: JEAN, shortSleeve: true });
    }
    return c;
  }
  function dress(ch, w) {
    if (!w.wear || !CBZ.cityRecolorRig) return;
    try {
      if (w.wear === "street") {
        const colors = { legs: JEAN, torso: TEE, collar: TEE, arms: TEE, shoes: 0x2b2b2b };
        CBZ.cityRecolorRig(ch, colors, { id: "civvies", colors, composite: { shirt: TEE, legs: JEAN, items: [] } });
      } else {
        const cat = CBZ.cityOutfitCatalog ? CBZ.cityOutfitCatalog() : null;
        const rec = cat && cat[w.wear];
        if (rec) CBZ.cityRecolorRig(ch, rec.colors, rec);
      }
    } catch (_) {}
  }

  let metrics = {};

  if (sub.kind === "studio") {
    S.mode = "studio";
    for (const r of S.rigs) if (r && r.group) S.studio.remove(r.group);
    S.rigs.length = 0;

    const who = sub.who;
    const n = who.length;
    const gap = sub.frame === "upper" ? 0.96 : 1.05;
    const yawMap = { front: 0, threeq25: 0.44, threeq: 0.72, side: Math.PI / 2, back: Math.PI };
    const yaw = yawMap[sub.view] || 0;

    for (let i = 0; i < n; i++) {
      const w = who[i];
      const ch = CBZ.makeCharacter(lookOf(w));
      ch.group.userData.dynamic = true;
      ch.group.position.set((i - (n - 1) / 2) * gap, 0, 0.6);
      ch.group.rotation.y = yaw;
      S.studio.add(ch.group);
      ch.group.updateMatrixWorld(true);
      dress(ch, w);
      // Settle into idle first
      for (let k = 0; k < 20; k++) CBZ.animChar(ch, 0, 1 / 60);
      // Trigger hands up
      ch.handsUp = true;
      const secs = sub.times ? sub.times[i] : 1.2;
      const frames = Math.max(1, Math.round(secs * 60));
      for (let k = 0; k < frames; k++) CBZ.animChar(ch, 0, 1 / 60);
      ch.group.updateMatrixWorld(true);
      S.rigs.push(ch);
    }

    const c = S.cam;
    if (sub.frame === "upper") {
      c.position.set(0, 1.48, 3.15);
      c.lookAt(0, 1.44, 0.6);
    } else {
      c.position.set(0, 1.12, 6.7);
      c.lookAt(0, 1.08, 0.6);
    }

    // Measure first figure's arm & hand geometry
    try {
      const ch = S.rigs[0];
      const la = ch.parts.la, ra = ch.parts.ra;
      const lEl = ch.low && ch.low.la, rEl = ch.low && ch.low.ra;
      const handL = la && la.userData.cap;
      metrics = {
        shoulderZOffsetCm: +(Math.abs(la ? la.position.z : 0) * 100).toFixed(1),
        elbowBendDeg: +(Math.abs(lEl ? lEl.rotation.x : 0) * 180 / Math.PI).toFixed(1),
        handOpen: handL && handL.userData.handPose === "open" ? 1 : 0,
      };
    } catch (_) {}
  } else if (sub.kind === "city-player") {
    S.mode = "world";
    const P = CBZ.player, ch = CBZ.playerChar;
    if (!P || !ch) return { ok: false, err: "no player" };
    if (CBZ.game) CBZ.game.cityHolstered = true;
    P.pos.set(S.gx, S.gy + 0.05, S.gz);
    P.vy = 0; P.grounded = true; P.speed = 0;
    ch.handsUp = true; ch.cuffed = false; ch.aimingPose = false; ch.carryPose = false;
    step(1.0);
    const yaw = ch.group.rotation.y || 0;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const px = P.pos.x, py = P.pos.y, pz = P.pos.z;
    const c = S.worldCam;
    if (sub.camMode === "chase") {
      c.fov = 44;
      c.position.set(px - fx * 3.1 + rx * 0.45, py + 1.92, pz - fz * 3.1 + rz * 0.45);
      c.lookAt(px, py + 1.22, pz);
    } else {
      c.fov = 34;
      c.position.set(px + fx * 3.5 + rx * 1.4, py + 1.45, pz + fz * 3.5 + rz * 1.4);
      c.lookAt(px, py + 1.18, pz);
    }
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    S.view = c;
    try {
      const la = ch.parts.la, lEl = ch.low && ch.low.la;
      const handL = la && la.userData.cap;
      metrics = {
        shoulderZOffsetCm: +(Math.abs(la ? la.position.z : 0) * 100).toFixed(1),
        elbowBendDeg: +(Math.abs(lEl ? lEl.rotation.x : 0) * 180 / Math.PI).toFixed(1),
        handOpen: handL && handL.userData.handPose === "open" ? 1 : 0,
      };
    } catch (_) {}
  } else if (sub.kind === "city-ped") {
    S.mode = "world";
    const P = CBZ.player;
    if (CBZ.playerChar) CBZ.playerChar.handsUp = false;
    const peds = CBZ.cityPeds || [];
    let ped = S.ped;
    if (!ped || ped.dead || !ped.char || !ped.group) {
      for (const p of peds) {
        if (p && !p.dead && !p.armed && p.char && p.group && (p.aggr || 0) < 0.5) { ped = p; break; }
      }
      S.ped = ped;
    }
    if (!ped) return { ok: false, err: "no unarmed ped" };
    // Bring the player near this street ped so it is inside the live animation radius.
    if (P && P.pos) {
      P.pos.set(ped.pos.x + 4.5, ped.pos.y + 0.05, ped.pos.z + 4.5);
      P.vy = 0; P.grounded = true; P.speed = 0;
    }
    ped.speed = 0; ped.pause = 2;
    if (CBZ.cityMarkGunpoint) CBZ.cityMarkGunpoint(ped, 4.0);
    else { ped.poseHandsUp = true; ped.surrender = true; ped.surrenderT = 4.0; }
    for (let i = 0; i < 75; i++) {
      ped.surrenderT = 4.0;
      ped.poseHandsUp = true;
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { CBZ.stepSim(1 / 60); } catch (_) {}
      heal();
    }
    const yaw = ped.group.rotation.y || 0;
    const fx = Math.sin(yaw), fz = Math.cos(yaw);
    const rx = Math.cos(yaw), rz = -Math.sin(yaw);
    const px = ped.group.position.x, py = ped.group.position.y, pz = ped.group.position.z;
    const c = S.worldCam;
    c.fov = 34;
    c.position.set(px + fx * 3.1 + rx * 1.1, py + 1.42, pz + fz * 3.1 + rz * 1.1);
    c.lookAt(px, py + 1.16, pz);
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    S.view = c;
    try {
      const la = ped.char.parts.la, lEl = ped.char.low && ped.char.low.la;
      const handL = la && la.userData.cap;
      metrics = {
        shoulderZOffsetCm: +(Math.abs(la ? la.position.z : 0) * 100).toFixed(1),
        elbowBendDeg: +(Math.abs(lEl ? lEl.rotation.x : 0) * 180 / Math.PI).toFixed(1),
        handOpen: handL && handL.userData.handPose === "open" ? 1 : 0,
      };
    } catch (_) {}
  }

  window.__cbzVisualCompare.metrics = () => metrics;
  window.__cbzVisualCompare.render();
  return { ok: true, metrics };
}

export default {
  id: "gang-city-hands-up",
  title: "Gang City: Hands-Up Animation",
  description: "Hands-up surrender pose on Gang City players (4 builds, front/3/4/side/back/close-up/timeline) plus live Gang City player and gunpoint ped.",
  viewport: { width: 1280, height: 800 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    shoulderZOffsetCm: { label: "shoulder Z detachment", unit: "cm" },
    elbowBendDeg: { label: "elbow flexion", unit: "deg" },
    handOpen: { label: "open palm pose", unit: "bool" },
  },
  subjects,
  stage: stageHandsUp,
};
