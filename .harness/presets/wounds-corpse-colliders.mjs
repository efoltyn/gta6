/* BULLET HOLE PERSISTENCE + DEAD BODY MESH COLLIDERS + GROWING & FINITE BLOOD POOLS
   Live Gang City Before/After visual verification:
     1. Living person shot 14 times (front chest close-up): BEFORE low per-actor decal cap
        erases early upper-chest bullet holes; AFTER all 14 shots stay permanently.
     2. Dead person shot 5 times: exact mesh-seated holes + fresh starting blood pool.
     3. Same dead person shot 30 times: smooth monotonic blood pool expansion with ZERO
        resets/slides + accumulating chest/head/limb bullet holes.
     4. Same dead person shot 80 times: body runs OUT of its finite ~5 L human blood supply
        so the blood pool naturally caps/dries (no infinite ocean, zero pool resets!), while
        bullet holes continue accumulating on every shot.
     5. 3 corpses killed together: 13-capsule mesh colliders separate all 3 cleanly (0 cm overlap). */

const subjects = [
  {
    id: "living-14shots",
    label: "1. Living Person · 14 Shots (Early Holes Stay)",
    focus: "Front chest close-up after 14 shots across upper chest, sternum & belly. BEFORE: low per-actor decal cap erases early upper-chest bullet holes. AFTER: all 14 bullet holes and crimson soak rings stay permanently until hospital treatment.",
    shot: "living-14shots",
  },
  {
    id: "corpse-5shots",
    label: "2. Dead Body · After 5 Post-Mortem Shots",
    focus: "Lying dead pedestrian shot 5 times downward into chest & head. Shows starting bullet holes, blood left (~88%), and growing anchored blood pool.",
    shot: "corpse-5shots",
  },
  {
    id: "corpse-30shots",
    label: "3. Same Dead Body · After 30 Shots (Smooth Growth, No Reset)",
    focus: "Same corpse after 30 total shots. BEFORE: blood pool barely grows or resets/jumps when slots churn. AFTER: the exact same anchored blood pool expands monotonically (0 slot resets, 0 center jumps) as chest/head/limb holes pile up.",
    shot: "corpse-30shots",
  },
  {
    id: "corpse-80shots",
    label: "4. Same Dead Body · 80 Shots (Runs Out of Blood, Holes Keep Growing)",
    focus: "Same corpse after 80 total shots. Body drains its realistic ~5 L human blood supply (bloodLeft=0%) so the blood pool naturally stops growing without ever resetting, while bullet holes keep accumulating on every shot.",
    shot: "corpse-80shots",
  },
  {
    id: "corpse-colliders",
    label: "5. Dead Body Colliders · 3 Corpses Falling Together",
    focus: "3 pedestrians killed together on the same spot. BEFORE: corpses overlap/clip through each other's limbs and torsos. AFTER: 13-capsule mesh colliders separate all 3 dead bodies cleanly (0 cm overlap).",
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
    S = window.__woundsCorpseSeq = {
      overlay, base, corpse: null, corpseBaseMeshes: null, corpseShotIdx: 0,
      corpseFirstSlot: null, corpseSlotResets: 0, corpseMaxR: 0, corpseRadDrops: 0,
    };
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
    if (!CBZ.goreBleedAudit) return { ml: 0, radiusCm: 0, pools: 0, slot: null };
    const ba = CBZ.goreBleedAudit();
    let ml = 0, maxR = 0, n = 0, mainSlot = null, bestMl = -1;
    for (const p of (ba && ba.pools) || []) {
      if (Math.hypot(p.x - x, p.z - z) <= r) {
        ml += p.ml || 0;
        if ((p.radiusM || 0) > maxR) maxR = p.radiusM;
        if ((p.ml || 0) > bestMl) { bestMl = p.ml || 0; mainSlot = p.drawn ? p.drawn.slot : null; }
        n++;
      }
    }
    return { ml: Math.round(ml), radiusCm: Math.round(maxR * 100), pools: n, slot: mainSlot };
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
  let camPos = new THREE.Vector3(S.base.x, 1.5, S.base.z + 2);
  let camLook = new THREE.Vector3(S.base.x, 1.0, S.base.z);
  let facts = {};

  if (id === "living-14shots") {
    const x = S.base.x, z = S.base.z;
    placePlayerAt(x + 4.5, z + 4.5);
    // yaw = 0 faces +Z in character.js; camera on +Z side sees his FRONT chest directly!
    const p = spawnTestPed(x, z, 0, 27271, 0xeee9dc);
    p.controlled = true;
    stepN(10);
    camPos.set(x + 0.05, 1.24, z + 1.32);
    camLook.set(x, 1.15, z);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    camera.updateMatrixWorld(true);
    p.group.updateMatrixWorld(true);

    const baseMeshes = snapshotMeshes(p);
    // 14 distinct chest/sternum/belly hits on FRONT (+Z) side: shots 1-5 on upper chest (y>=1.25), rest lower
    const offsets = [
      [-0.10, 1.34], [0.00, 1.36], [0.10, 1.34], [-0.07, 1.27], [0.07, 1.27],
      [0.00, 1.21], [-0.10, 1.17], [0.10, 1.17], [-0.05, 1.11], [0.05, 1.11],
      [0.00, 1.05], [-0.08, 1.00], [0.08, 1.00], [0.00, 0.94],
    ];
    for (let i = 0; i < offsets.length; i++) {
      await wait(115);
      p.hp = 9999; p.dead = false;
      p.pos.set(x, 0, z);
      p.group.position.set(x, 0, z);
      p.group.rotation.set(0, 0, 0);
      p.group.updateMatrixWorld(true);
      const wp = { x: x + offsets[i][0], y: offsets[i][1], z: z + 0.16 };
      if (CBZ.bodyWound) {
        CBZ.bodyWound(p, wp, { dir: { x: 0, y: 0, z: -1 }, cal: 1.1, exact: false });
      }
      stepN(2);
    }
    stepN(10);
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
  } else if (id === "corpse-5shots" || id === "corpse-30shots" || id === "corpse-80shots") {
    const x = S.base.x + 8, z = S.base.z;
    placePlayerAt(x + 4.5, z + 4.5);
    if (!S.corpse) {
      const c = spawnTestPed(x, z, 0, 27271, 0xf2df74);
      stepN(8);
      S.corpseBaseMeshes = snapshotMeshes(c);
      if (CBZ.vitals && CBZ.vitals.wound) CBZ.vitals.wound(c, { kind: "bullet", point: { x, y: 1.2, z }, cal: 1.0 });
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
    camPos.set(cx + 0.35, 2.35, cz + 1.55);
    camLook.set(cx, 0.10, cz - 0.15);
    camera.position.copy(camPos);
    camera.lookAt(camLook);
    camera.updateMatrixWorld(true);

    const targetShots = id === "corpse-5shots" ? 5 : id === "corpse-30shots" ? 30 : 80;
    const pPel = new THREE.Vector3(), pNeck = new THREE.Vector3(), pHead = new THREE.Vector3();
    const pShL = new THREE.Vector3(), pShR = new THREE.Vector3();
    const pLegL = new THREE.Vector3(), pLegR = new THREE.Vector3();
    const hitPt = new THREE.Vector3();

    while (S.corpseShotIdx < targetShots) {
      await wait(targetShots === 80 ? 55 : 95);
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
      const tChest = 0.18 + ((i * 37) % 100) / 145;
      const lat = (((i * 53) % 100) / 50 - 1) * 0.11;
      if (i % 7 === 3) { hitPt.copy(pHead); isHead = true; }
      else if (i % 7 === 5) { hitPt.lerpVectors(pPel, pLegL, 0.35 + (i % 3) * 0.18); }
      else if (i % 7 === 6) { hitPt.lerpVectors(pPel, pLegR, 0.35 + (i % 3) * 0.18); }
      else { hitPt.lerpVectors(pPel, pNeck, tChest); hitPt.x += lat; }
      hitPt.y += 0.08;

      if (CBZ.corpseHit) {
        CBZ.corpseHit(c, { x: hitPt.x, y: hitPt.y, z: hitPt.z }, { x: 0.02, y: -0.97, z: 0.08 }, 5.0, {
          cal: 1.15, head: isHead, exact: true,
        });
      }
      stepN(5);
      const pmStep = poolMetricsNear(c.group.position.x, c.group.position.z, 3.5);
      if (pmStep.slot != null) {
        if (S.corpseFirstSlot === null) S.corpseFirstSlot = pmStep.slot;
        else if (pmStep.slot !== S.corpseFirstSlot) S.corpseSlotResets++;
      }
      if (pmStep.radiusCm < S.corpseMaxR - 1) S.corpseRadDrops++;
      if (pmStep.radiusCm > S.corpseMaxR) S.corpseMaxR = pmStep.radiusCm;
    }
    stepN(45);
    const cx2 = c.group.position.x, cz2 = c.group.position.z;
    camPos.set(cx2 + 0.35, 2.35, cz2 + 1.55);
    camLook.set(cx2, 0.10, cz2 - 0.15);

    const decals = countVisibleDecals(c, S.corpseBaseMeshes).total;
    const pm = poolMetricsNear(cx2, cz2, 3.5);
    const blPct = CBZ.goreBloodLeft ? Math.round(CBZ.goreBloodLeft(c) * 100) : "n/a";
    facts = {
      shots: targetShots,
      holes: decals,
      poolMl: pm.ml,
      radiusCm: pm.radiusCm,
      bloodLeftPct: blPct,
      resets: S.corpseSlotResets + S.corpseRadDrops,
    };
  } else if (id === "corpse-colliders") {
    const x = S.base.x + 18, z = S.base.z;
    placePlayerAt(x + 5.5, z + 5.5);
    const pile = [
      spawnTestPed(x, z, 0, 31001, 0xe4ddd0),
      spawnTestPed(x + 0.07, z + 0.05, 0.25, 31002, 0x3b72a8),
      spawnTestPed(x - 0.06, z + 0.08, -0.25, 31003, 0xc24c3e),
    ];
    for (const p of pile) p.controlled = true;
    stepN(8);
    for (let k = 0; k < pile.length; k++) {
      const p = pile[k];
      p.controlled = false;
      p.hp = 0; p.dead = true;
      if (CBZ.body && CBZ.body.hit) {
        CBZ.body.hit(p, { dir: { x: 0, z: -1 }, force: 8, knockdown: 9999 });
      }
      stepN(5);
    }
    stepN(220);

    let maxOvCm = 0, minPairDistCm = 999;
    for (let i = 0; i < pile.length; i++) {
      pile[i].group.updateMatrixWorld(true);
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
    camPos.set(x + 2.8, 2.65, z + 2.35);
    camLook.set(x, 0.25, z - 0.35);

    facts = {
      bodies: 3,
      minRootSepCm: minPairDistCm,
      maxOverlapCm: CBZ.bodyParts && CBZ.bodyParts.capsuleOverlap ? maxOvCm : "n/a",
    };
  }

  // Position camera BEFORE CBZ.always so ped-LOD / frustum culling keeps every
  // corpse limb & clothing mesh active, then lock camera again after CBZ.always.
  camera.aspect = input.width / input.height;
  camera.fov = 44; camera.near = 0.08; camera.far = 4000;
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
  if (Array.isArray(CBZ.always)) {
    for (const a of CBZ.always) {
      if (a && a.order >= 95) { try { a.fn(0); } catch (_) {} }
    }
  }
  if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = false;
  for (const child of camera.children) child.visible = false;
  camera.position.copy(camPos);
  camera.lookAt(camLook);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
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
  title: "Blood Pool Stability & Finite Human Blood Supply + Persistent Holes — Gang City",
  description: "Eliminates blood pool resets (GL ledger eviction, edge-to-circle snapping, centroid sliding, harsh dry-age resets, splats.shift deletion) and enforces realistic ~5 L finite blood volume per person so corpses eventually run out of blood while bullet holes keep accumulating.",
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
