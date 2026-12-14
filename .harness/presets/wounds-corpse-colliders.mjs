/* BULLET HOLE PERSISTENCE + DEAD BODY MESH COLLIDERS + GROWING CORPSE BLOOD POOLS
   Live Gang City Before/After visual verification:
     1. Living person shot 14 times: BEFORE low per-actor decal cap erases early upper-chest
        bullet holes as new shots land; AFTER all 14 shots stay permanently.
     2. Dead person shot 5 times: exact mesh-seated holes + fresh starting blood pool.
     3. Same dead person shot 30 times: BEFORE holes cap/scramble & blood pool stalls;
        AFTER bullet holes cover torso/head/limbs and the dark glossy blood pool grows huge.
     4. 3 corpses killed together in front of a parked car: BEFORE corpses overlap/merge
        into each other & clip into the parked car; AFTER 13-capsule mesh colliders
        separate all 3 bodies cleanly and stop them outside the parked car bumper. */

const subjects = [
  {
    id: "living-14shots",
    label: "1. Living Person · 14 Shots (Early Holes Stay)",
    focus: "Standing pedestrian shot 14 times across upper chest, sternum & belly. BEFORE: low per-actor decal cap steals/erases the first upper-chest bullet holes as later shots land. AFTER: all 14 bullet holes and crimson soak rings stay permanently until hospital treatment.",
    shot: "living-14shots",
  },
  {
    id: "corpse-5shots",
    label: "2. Dead Body · After 5 Post-Mortem Shots",
    focus: "Lying dead pedestrian shot 5 times downward into chest & head. Shows baseline bullet-hole count and starting blood pool before firing 25 more rounds.",
    shot: "corpse-5shots",
  },
  {
    id: "corpse-30shots",
    label: "3. Same Dead Body · After 30 Shots (Pool & Holes Keep Growing)",
    focus: "Same corpse after 25 more shots (30 total). BEFORE: holes cap out/scramble and blood pool stalls tiny. AFTER: exact mesh-seated bullet holes keep piling up across chest/head/limbs and the dark glossy blood pool + spatter expands massively.",
    shot: "corpse-30shots",
  },
  {
    id: "corpse-colliders",
    label: "4. Dead Body Colliders · 3 Corpses + Parked Car",
    focus: "3 pedestrians killed together directly in front of a parked car bumper. BEFORE: corpses merge/overlap straight through each other and clip inside the parked car. AFTER: 13-capsule mesh colliders separate all 3 dead bodies cleanly and stop them outside the car bumper.",
    shot: "corpse-colliders",
  },
];

async function stageWoundsCorpseColliders(input) {
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return { ok: false, missing: "CBZ/THREE" };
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
      if (child.id === "__woundsCorpseOverlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__woundsCorpseSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena && CBZ.player && CBZ.playerChar) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena && CBZ.player && CBZ.playerChar;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(2); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.28);

    // Pick a clean downtown avenue street segment so real parked city cars & bright concrete/asphalt are right here
    const A = CBZ.city.arena;
    const sp = A && A.spawn ? { x: A.spawn.x, z: A.spawn.z } : { x: 0, z: 0 };
    const base = { x: sp.x, z: sp.z - 14 };
    if (CBZ.player && CBZ.player.pos) {
      CBZ.player.pos.set(base.x, 0, base.z + 5);
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(CBZ.player.pos);
    }
    for (const c of (CBZ.cityCars || [])) {
      if (!c || !c.pos) continue;
      if (Math.hypot(c.pos.x - base.x, c.pos.z - base.z) < 42) {
        c.v = 0; c.speed = 0;
        c.pos.x += 70;
        if (c.group) c.group.position.copy(c.pos);
      }
    }
    for (const p of (CBZ.cityPeds || [])) {
      if (!p || !p.pos) continue;
      if (Math.hypot(p.pos.x - base.x, p.pos.z - base.z) < 30) {
        p.pos.x -= 55;
        if (p.group) p.group.position.copy(p.pos);
      }
    }
    for (let i = 0; i < 40; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      CBZ.stepSim(1 / 60);
    }
    await wait(120);

    const overlay = document.createElement("div");
    overlay.id = "__woundsCorpseOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__woundsCorpseSeq = { overlay, base, corpse: null, corpseBaseMeshes: null, corpseShotIdx: 0 };
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const stepN = (n) => {
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      CBZ.stepSim(1 / 60);
    }
  };
  const makeRng = (seed) => {
    let s = seed >>> 0;
    return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  };
  const tintTorso = (p, hex) => {
    if (!p || !p.char || !p.char.skinSlots) return;
    const slots = p.char.skinSlots;
    for (const key of ["shirt", "jacket", "vest", "coat", "torso"]) {
      const arr = slots[key];
      if (!arr) continue;
      for (const sm of arr) {
        sm.traverse((m) => {
          if (m.isMesh && m.material && m.material.color) {
            m.material = m.material.clone();
            m.material.color.setHex(hex);
          }
        });
      }
    }
    // Also tint plain torso/shirt meshes directly under char.body if no slot matched
    if (p.char.body) {
      for (const ch of p.char.body.children) {
        if (ch.isMesh && ch.material && ch.material.color && !(ch.userData && ch.userData.cbzSkinMark)) {
          ch.material = ch.material.clone();
          ch.material.color.setHex(hex);
        }
      }
    }
  };
  const spawnTestPed = (x, z, yaw, seed, shirtHex) => {
    const rng = makeRng(seed);
    const p = CBZ.npcLife.spawnCity("carOccupant", { x, z, rng });
    const y = CBZ.floorAt ? (CBZ.floorAt(x, z) || 0) : 0;
    p.pos.set(x, y, z);
    if (p.group) { p.group.position.set(x, y, z); p.group.rotation.set(0, yaw, 0); p.group.visible = true; }
    p.hp = 9999; p.maxHp = 9999; p.dead = false;
    if (CBZ.cityPeds && !CBZ.cityPeds.includes(p)) CBZ.cityPeds.push(p);
    if (shirtHex != null) tintTorso(p, shirtHex);
    return p;
  };
  const snapshotMeshes = (a) => {
    const ids = new Set();
    if (a && a.group) a.group.traverse((o) => { if (o.isMesh) ids.add(o.uuid); });
    return ids;
  };
  const countVisibleDecals = (a, baseSet) => {
    let n = 0, upper = 0;
    const wp = new THREE.Vector3();
    if (a && a.group) {
      a.group.updateMatrixWorld(true);
      a.group.traverse((o) => {
        if (!o.isMesh || baseSet.has(o.uuid) || !o.visible) return;
        n++;
        o.getWorldPosition(wp);
        if (wp.y >= 1.24) upper++;
      });
    }
    return { total: n, upper };
  };
  const poolMetricsNear = (x, z, r) => {
    if (!CBZ.goreBleedAudit) return { ml: 0, radiusCm: 0, pools: 0 };
    const ba = CBZ.goreBleedAudit();
    let ml = 0, maxR = 0, n = 0;
    for (const p of (ba && ba.pools) || []) {
      if (Math.hypot(p.x - x, p.z - z) <= r) {
        ml += p.ml || 0;
        if ((p.radiusM || 0) > maxR) maxR = p.radiusM;
        n++;
      }
    }
    return { ml: Math.round(ml), radiusCm: Math.round(maxR * 100), pools: n };
  };
  const placePlayerAt = (x, z) => {
    if (CBZ.player && CBZ.player.pos) {
      CBZ.player.pos.set(x, 0, z);
      if (CBZ.playerChar && CBZ.playerChar.group) {
        CBZ.playerChar.group.position.set(x, 0, z);
        CBZ.playerChar.group.visible = false;
      }
    }
  };

  const subject = input.subject;
  const id = subject.id;
  const camera = CBZ.camera;
  camera.aspect = input.width / input.height;
  camera.fov = 44; camera.near = 0.08; camera.far = 4000;
  for (const child of camera.children) child.visible = false;

  let facts = {};

  if (id === "living-14shots") {
    const x = S.base.x, z = S.base.z;
    placePlayerAt(x, z + 3.0);
    // yaw = 0 faces -Z in character.js; stand camera on -Z side looking at his FRONT chest!
    const p = spawnTestPed(x, z, 0, 27271, 0xeee9dc);
    p.controlled = true;
    stepN(10);
    camera.position.set(x + 0.04, 1.22, z - 1.38);
    camera.lookAt(x, 1.16, z);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    p.group.updateMatrixWorld(true);

    const baseMeshes = snapshotMeshes(p);
    // 14 distinct chest/sternum/belly hits on FRONT (-Z) side: shots 1-5 on upper chest (y>=1.25), rest lower
    const offsets = [
      [-0.10, 1.34], [0.00, 1.36], [0.10, 1.34], [-0.07, 1.27], [0.07, 1.27],
      [0.00, 1.21], [-0.10, 1.17], [0.10, 1.17], [-0.05, 1.11], [0.05, 1.11],
      [0.00, 1.05], [-0.08, 1.00], [0.08, 1.00], [0.00, 0.94],
    ];
    for (let i = 0; i < offsets.length; i++) {
      await wait(125);
      p.hp = 9999; p.dead = false;
      p.pos.set(x, 0, z);
      p.group.position.set(x, 0, z);
      p.group.rotation.set(0, 0, 0);
      p.group.updateMatrixWorld(true);
      const wp = { x: x + offsets[i][0], y: offsets[i][1], z: z - 0.16 };
      if (CBZ.bodyWound) {
        CBZ.bodyWound(p, wp, { dir: { x: 0, y: 0, z: 1 }, cal: 1.1, exact: false });
      }
      stepN(2);
    }
    stepN(12);
    p.pos.set(x, 0, z);
    p.group.position.set(x, 0, z);
    p.group.rotation.set(0, 0, 0);
    p.group.updateMatrixWorld(true);
    const counts = countVisibleDecals(p, baseMeshes);
    facts = {
      shots: 14,
      decalsOnBody: counts.total,
      upperChestDecals: counts.upper,
      alive: !p.dead,
    };
  } else if (id === "corpse-5shots" || id === "corpse-30shots") {
    const x = S.base.x + 8, z = S.base.z;
    placePlayerAt(x, z + 3.4);
    if (!S.corpse) {
      const c = spawnTestPed(x, z, 0, 27271, 0xf2df74);
      stepN(8);
      S.corpseBaseMeshes = snapshotMeshes(c);
      c.hp = 0; c.dead = true;
      if (CBZ.body && CBZ.body.hit) {
        CBZ.body.hit(c, { dir: { x: 0, z: -1 }, force: 6, knockdown: 9999 });
      }
      stepN(160);
      S.corpse = c;
      S.corpseShotIdx = 0;
    }
    const c = S.corpse;
    const cx = c.group.position.x, cz = c.group.position.z;
    camera.position.set(cx + 0.35, 2.35, cz + 1.55);
    camera.lookAt(cx, 0.10, cz - 0.15);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    // Sample across the REAL lying torso (interpolated pelvis -> neck), shoulders, head, and thighs!
    const targetShots = id === "corpse-5shots" ? 5 : 30;
    const pPel = new THREE.Vector3(), pNeck = new THREE.Vector3(), pHead = new THREE.Vector3();
    const pShL = new THREE.Vector3(), pShR = new THREE.Vector3();
    const pLegL = new THREE.Vector3(), pLegR = new THREE.Vector3();
    const hitPt = new THREE.Vector3();

    while (S.corpseShotIdx < targetShots) {
      await wait(110);
      c.group.updateMatrixWorld(true);
      const i = S.corpseShotIdx++;
      c.char.body.getWorldPosition(pPel);
      c.char.neck.getWorldPosition(pNeck);
      c.char.head.getWorldPosition(pHead);
      c.char.parts.la.getWorldPosition(pShL);
      c.char.parts.ra.getWorldPosition(pShR);
      c.char.parts.ll.getWorldPosition(pLegL);
      c.char.parts.rl.getWorldPosition(pLegR);

      let isHead = false;
      const slot = i % 10;
      if (slot === 0) { hitPt.lerpVectors(pPel, pNeck, 0.65); }                    // upper center chest
      else if (slot === 1) { hitPt.lerpVectors(pPel, pNeck, 0.45); hitPt.x -= 0.08; } // left chest
      else if (slot === 2) { hitPt.lerpVectors(pPel, pNeck, 0.45); hitPt.x += 0.08; } // right chest
      else if (slot === 3) { hitPt.copy(pHead); isHead = true; }                  // head
      else if (slot === 4) { hitPt.lerpVectors(pPel, pNeck, 0.22); }              // belly
      else if (slot === 5) { hitPt.lerpVectors(pPel, pNeck, 0.78); hitPt.x -= 0.09; } // left collar
      else if (slot === 6) { hitPt.lerpVectors(pPel, pNeck, 0.78); hitPt.x += 0.09; } // right collar
      else if (slot === 7) { hitPt.lerpVectors(pPel, pLegL, 0.55); }              // left thigh
      else if (slot === 8) { hitPt.lerpVectors(pPel, pLegR, 0.55); }              // right thigh
      else { hitPt.lerpVectors(pShL, pShR, (i % 3) * 0.4 + 0.1); }                // shoulder line
      hitPt.x += Math.sin(i * 2.3) * 0.035;
      hitPt.z += Math.cos(i * 1.9) * 0.035;
      hitPt.y += 0.08;

      if (CBZ.corpseHit) {
        CBZ.corpseHit(c, { x: hitPt.x, y: hitPt.y, z: hitPt.z }, { x: 0.03, y: -0.97, z: 0.12 }, 5.5, {
          cal: 1.15, head: isHead, exact: true,
        });
      }
      stepN(4);
    }
    stepN(45);
    const cx2 = c.group.position.x, cz2 = c.group.position.z;
    camera.position.set(cx2 + 0.35, 2.35, cz2 + 1.55);
    camera.lookAt(cx2, 0.10, cz2 - 0.15);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    const decals = countVisibleDecals(c, S.corpseBaseMeshes).total;
    const pm = poolMetricsNear(cx2, cz2, 3.5);
    facts = {
      shots: targetShots,
      decalsOnCorpse: decals,
      poolMl: pm.ml,
      poolRadiusCm: pm.radiusCm,
    };
  } else if (id === "corpse-colliders") {
    const x = S.base.x + 18, z = S.base.z;
    placePlayerAt(x, z + 4.8);
    // Find a real road car, wake it cleanly from any proxy/sleep pool so its full mesh & collider are active!
    const car = (CBZ.cityCars || []).find((c) => c && c.pos && c.group && (c.dims || c.spec) &&
      c.kind !== "boat" && c.kind !== "plane" && c.kind !== "heli" && c.kind !== "jet");
    let carFrontZ = z - 0.55;
    if (car) {
      if (CBZ.carInstances && CBZ.carInstances.release) try { CBZ.carInstances.release(car); } catch (_) {}
      if (CBZ.carLodRestore) try { CBZ.carLodRestore(car); } catch (_) {}
      car._sleep = false; car._proxy = false; car._proxyRetry = 1e9;
      car.v = 0; car.speed = 0; car.throttle = 0; car.npcDriver = null; car.parked = true;
      car.heading = 0;
      const len = (car.dims && car.dims.length) || (car.spec && car.spec.length) || 4.4;
      car.pos.set(x, 0, z - 0.55 - len * 0.5);
      if (car.group) {
        if (!car.group.parent && CBZ.scene) CBZ.scene.add(car.group);
        car.group.position.copy(car.pos);
        car.group.rotation.set(0, 0, 0);
        car.group.visible = true;
        car.group.updateMatrixWorld(true);
      }
      carFrontZ = car.pos.z + len * 0.5;
    }
    // Spawn 3 pedestrians tightly clustered directly in front of the parked car bumper
    const pile = [
      spawnTestPed(x, z, 0, 31001, 0xe4ddd0),
      spawnTestPed(x + 0.07, z + 0.05, 0.25, 31002, 0x3b72a8),
      spawnTestPed(x - 0.06, z + 0.08, -0.25, 31003, 0xc24c3e),
    ];
    for (const p of pile) p.controlled = true;
    stepN(8);
    // Kill all 3 straight back toward the parked car bumper onto the SAME spot!
    for (let k = 0; k < pile.length; k++) {
      const p = pile[k];
      p.controlled = false;
      p.hp = 0; p.dead = true;
      if (CBZ.body && CBZ.body.hit) {
        CBZ.body.hit(p, { dir: { x: 0, z: -1 }, force: 11, knockdown: 9999 });
      }
      stepN(5);
    }
    stepN(220);

    let maxOvCm = 0, minPairDistCm = 999, carClipCm = 0;
    const hv = new THREE.Vector3(), bv = new THREE.Vector3();
    for (let i = 0; i < pile.length; i++) {
      pile[i].group.updateMatrixWorld(true);
      pile[i].char.head.getWorldPosition(hv);
      pile[i].char.body.getWorldPosition(bv);
      const pen = Math.max(0, carFrontZ - Math.min(hv.z, bv.z, pile[i].group.position.z));
      if (pen * 100 > carClipCm) carClipCm = Math.round(pen * 100);
      for (let j = i + 1; j < pile.length; j++) {
        const d = Math.hypot(
          pile[i].group.position.x - pile[j].group.position.x,
          pile[i].group.position.z - pile[j].group.position.z
        );
        if (d * 100 < minPairDistCm) minPairDistCm = Math.round(d * 100);
        if (CBZ.bodyParts && CBZ.bodyParts.capsuleOverlap) {
          const ov = { depth: 0 };
          if (CBZ.bodyParts.capsuleOverlap(pile[i].char, pile[j].char, 3, 3, ov)) {
            if (ov.depth * 100 > maxOvCm) maxOvCm = Math.round(ov.depth * 100);
          }
        }
      }
    }
    camera.position.set(x + 3.1, 2.75, z + 2.55);
    camera.lookAt(x, 0.45, z - 0.75);
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);

    facts = {
      bodies: 3,
      minRootSepCm: minPairDistCm,
      maxOverlapCm: CBZ.bodyParts && CBZ.bodyParts.capsuleOverlap ? maxOvCm : "n/a",
      carClipCm,
    };
  }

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
  q("name").style.cssText = "position:absolute;top:52px;left:22px;padding:4px 10px;border-radius:7px;background:rgba(10,16,23,.74);font-size:19px;font-weight:800;letter-spacing:-.015em;max-width:780px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:92px;left:22px;padding:6px 10px;border-radius:7px;background:rgba(10,16,23,.68);color:#e4eef6;font-size:11.5px;font-weight:550;max-width:740px;line-height:1.4";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}=${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;bottom:20px;left:22px;padding:7px 11px;border-radius:7px;background:rgba(10,16,23,.88);font:600 12px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;color:#dce8f2";
  return { ok: true, facts };
}

export default {
  id: "wounds-corpse-colliders",
  title: "Bullet Hole Persistence, Corpse Colliders & Growing Blood Pools — Gang City",
  description: "Fixes early bullet holes vanishing on ~4th shot (now persist until hospital/death cleanup), adds 13-capsule mesh colliders for dead bodies against each other, walls/poles, pushables & parked cars, and ensures post-mortem shots land on exact corpse meshes while continuously growing bullet holes and blood pools.",
  defaultBefore: "local",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (Fixed)",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  subjects,
  stage: stageWoundsCorpseColliders,
};
