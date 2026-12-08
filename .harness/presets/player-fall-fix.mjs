/* PLAYER FALLS OVER TOO EASILY & CAN'T GET UP — BEFORE / AFTER PRESET
   Live Gang City verification of all root causes:
     1. Sprinting into a pedestrian on the sidewalk (BEFORE: flat on back; AFTER: stays upright)
     2. Taking 3 melee punches to the head/jaw (BEFORE: 12-28s KO on floor; AFTER: stays standing)
     3. KO + follow-up ground stomps + 4.5s active get-up (BEFORE: infinite 8s KO reset; AFTER: back up)
     4. Critical bullet knockdown + 3.5s recovery (BEFORE: trapped minutes on pavement; AFTER: back up)
     5. Orphaned fall.hold + KO side-roll rotation.z (BEFORE: stuck sideways/flat; AFTER: upright & moving) */

const subjects = [
  {
    id: "sprint-into-ped",
    label: "1. Sprinting Into Pedestrian (Sidewalk Bump)",
    focus: "Player sprints at 7 m/s into an oncoming pedestrian. BEFORE: normal city sprint speed flips the player flat on their back on the pavement. AFTER: player takes a physical shoulder bump and stays upright on their feet.",
    shot: "sprint-into-ped",
  },
  {
    id: "melee-three-punches",
    label: "2. Taking 3 Street-Fight Punches",
    focus: "Player takes 3 unblocked jaw/head punches in melee. BEFORE: 2-3 punches trigger a 12-28s KO leaving the player flat on the floor. AFTER: player absorbs the flurry and stays upright in the fight.",
    shot: "melee-three-punches",
  },
  {
    id: "ko-stomp-recovery",
    label: "3. KO + Ground Stomps — After 4.5 s Pushing Up",
    focus: "Player is knocked out, takes follow-up ground stomps, then holds Space/W for 4.5 s. BEFORE: every ground blow resets vitals KO timer back to 8s, trapping the player on the ground indefinitely. AFTER: player shakes it off and stands back up.",
    shot: "ko-stomp-recovery",
  },
  {
    id: "critical-wound-recovery",
    label: "4. Critical Bullet Knockdown — After 3.5 s Recovery",
    focus: "Player runs out of HP from a non-lethal arm bullet (critical bleed), then presses W/Space for 3.5 s. BEFORE: R.critical pins P._phys.down forever until bleeding clots (3-10 minutes). AFTER: player gets back up after a short beat to scramble to cover.",
    shot: "critical-wound-recovery",
  },
  {
    id: "stuck-fall-and-roll",
    label: "5. Orphaned Fall Hold & KO Side-Roll Recovery",
    focus: "Player enters a living rig fall with hold=true + KO side-roll (rotation.z = 90 deg), then presses W/Space for 3.0 s. BEFORE: player stays frozen flat or sideways forever (physics.js never resets rotation.z or orphaned fall.hold). AFTER: player stands cleanly upright and walks.",
    shot: "stuck-fall-and-roll",
  },
];

async function stagePlayerFallFix(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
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
      if (child.id === "__playerFallOverlay") continue;
      child.style.visibility = "hidden";
    }
  };

  let S = window.__playerFallSeq;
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
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.28);

    // Pick a wide-open spot on the airport tarmac (step 12m out along -Z clear of the hangar wall!)
    const A = CBZ.city.arena;
    const sp = A && A.spawn ? { x: A.spawn.x, z: A.spawn.z } : { x: 0, z: 0 };
    const base = { x: sp.x, z: sp.z - 12 };
    if (CBZ.player && CBZ.player.pos) {
      CBZ.player.pos.set(base.x, 0, base.z);
      if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.position.copy(CBZ.player.pos);
    }
    for (let i = 0; i < 45; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      CBZ.stepSim(1 / 60);
    }
    await wait(150);

    const overlay = document.createElement("div");
    overlay.id = "__playerFallOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__playerFallSeq = { overlay, base };
    window.__cbzVisualCompare = {
      render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} },
    };
  }

  const P = CBZ.player;
  const ch = CBZ.playerChar;
  const g = ch.group;
  const keys = CBZ.keys || {};
  const clearKeys = () => { for (const k of ["w", "a", "s", "d", " ", "shift", "control", "c"]) keys[k] = false; };
  const stepN = (n) => {
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      CBZ.stepSim(1 / 60);
    }
  };
  const resetPlayer = () => {
    clearKeys();
    // Move any nearby cars away so traffic doesn't interfere with deterministic tests
    for (const c of (CBZ.cityCars || [])) {
      if (!c || !c.pos) continue;
      if (Math.hypot(c.pos.x - S.base.x, c.pos.z - S.base.z) < 25) { c.v = 0; c.pos.x += 40; if (c.group) c.group.position.copy(c.pos); }
    }
    if (CBZ.cityWantedReset) try { CBZ.cityWantedReset(); } catch (_) {}
    P.pos.set(S.base.x, 0, S.base.z);
    P.vy = 0; P.grounded = true; P.dead = false; P.hp = 200; P.maxHp = 200;
    P.ko = 0; P.stun = 0; P.hitT = 0; P._kdGrace = 0; P._offFeetT = 0;
    P.crouch = false; P.prone = false; P.sprint = false; P.captureState = "normal";
    P._cityArrested = false; P._death = null;
    if (P._phys) { P._phys.air = false; P._phys.down = 0; P._phys.kx = 0; P._phys.kz = 0; P._phys._downEl = 0; }
    if (ch.fall) { ch.fall.on = false; ch.fall.phase = ""; ch.fall.hold = false; ch.fall.dead = false; }
    ch.koPose = false; ch.koT = 0;
    ch._mMy = ch._mMz = ch._mMx = ch._mMr = 0;
    g.visible = true;
    g.position.copy(P.pos);
    g.rotation.set(0, 0, 0);
    if (CBZ.cam) { CBZ.cam.yaw = Math.PI; CBZ.cam.pitch = 0.1; }
    if (CBZ.vitals) CBZ.vitals.reset(P);
    if (CBZ.cityDeathReset) try { CBZ.cityDeathReset(); } catch (_) {}
    if (CBZ.game) CBZ.game.invuln = 0; // ensure real damage/knockdowns aren't swallowed by spawn grace
    // Ensure deterministic RNG for vitals/humancontact during comparison
    let seed = 4242;
    const detRng = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    if (CBZ.bodyImpact) CBZ.bodyImpact.rng = () => 0.08;
    if (CBZ.vitals) CBZ.vitals.rng = detRng;
    stepN(10);
  };

  const snapPlayer = (extra) => {
    g.updateMatrixWorld(true);
    const vH = new window.THREE.Vector3();
    if (ch.head) ch.head.getWorldPosition(vH);
    const rotXDeg = Math.round(((g.rotation.x || 0) * 180) / Math.PI);
    const rotZDeg = Math.round(((g.rotation.z || 0) * 180) / Math.PI);
    const phDown = P._phys ? +Math.max(0, P._phys.down || 0).toFixed(2) : 0;
    const fallOn = !!(ch.fall && ch.fall.on);
    const fallHold = !!(ch.fall && ch.fall.hold);
    const vState = CBZ.vitals ? CBZ.vitals.state(P) : "ok";
    const R = CBZ.vitals && CBZ.vitals.peek ? CBZ.vitals.peek(P) : null;
    const koT = R ? +Math.max(0, R.koT || 0).toFixed(1) : 0;
    const standing = !fallOn && phDown <= 0.05 && (P.ko || 0) <= 0.05 && Math.abs(rotXDeg) < 25 && Math.abs(rotZDeg) < 25 && vState === "ok";
    return Object.assign({
      standing,
      vitals: vState,
      headY: +vH.y.toFixed(2),
      rotX: rotXDeg + "deg",
      rotZ: rotZDeg + "deg",
      phDown: phDown + "s",
      fallOn,
      fallHold,
      koT: koT + "s",
    }, extra || {});
  };

  const subject = input.subject;
  let facts = {};
  resetPlayer();

  if (subject.shot === "sprint-into-ped") {
    // Place an oncoming pedestrian 4.5 m ahead along -Z (wide-open tarmac) and sprint straight into them at full city sprint speed
    let ped = (CBZ.cityPeds || []).find((p) => p && !p.dead && !p.inCar && p.group);
    if (ped) {
      ped.pos.set(P.pos.x, P.pos.y, P.pos.z - 4.5);
      ped.group.position.copy(ped.pos);
      ped.group.rotation.set(0, 0, 0);
      ped._bcMass = 105; // solid pedestrian walking toward the player
      if (ped._phys) { ped._phys.down = 0; ped._phys.air = false; }
      ped.ko = 0;
    }
    if (CBZ.cam) CBZ.cam.yaw = 0; // W moves -Z (open tarmac)
    keys.w = true; keys.shift = true;
    // Sprint for 0.85s (ped walks toward player at 2.0 m/s so closing speed ~9.0 m/s)
    for (let f = 0; f < 52; f++) {
      if (ped && !ped.dead && !(ped.ko > 0) && !(ped._phys && ped._phys.down > 0) && ped.pos.z < P.pos.z - 0.7) {
        ped.pos.z += 2.0 / 60;
        ped.group.position.copy(ped.pos);
      }
      stepN(1);
    }
    clearKeys();
    stepN(10);
    facts = snapPlayer({ speedEnd: +(P.speed || 0).toFixed(1) });
  } else if (subject.shot === "melee-three-punches") {
    // Deliver 3 solid street-fight jaw/head punches (0.35s apart) through the real Gang City damage pipeline
    const fx = P.pos.x, fz = P.pos.z - 0.9;
    for (let i = 0; i < 3; i++) {
      const zone = i % 2 === 0 ? "jaw" : "head";
      if (CBZ.cityHurtPlayer) {
        CBZ.cityHurtPlayer(18, fx, fz, "punched", false, { pos: { x: fx, y: 0, z: fz }, kind: "ped" }, false, { zone, power: 0.9, heavy: i === 2, kind: "fist" });
      } else if (CBZ.vitals) {
        CBZ.vitals.blunt(P, { zone, power: 0.9, heavy: i === 2, weapon: "fist" });
      }
      stepN(20);
    }
    stepN(18);
    facts = snapPlayer({ punches: 3, hp: Math.round(P.hp || 0) });
  } else if (subject.shot === "ko-stomp-recovery") {
    // Knock player out via vitals blunt blows, then apply 3 ground stomps while down, then hold Space+W for 4.5s
    const fx = P.pos.x, fz = P.pos.z - 0.8;
    for (let i = 0; i < 14; i++) {
      if (CBZ.vitals && CBZ.vitals.state(P) === "ko") break;
      if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(14, fx, fz, "punched", false, { pos: { x: fx, y: 0, z: fz }, kind: "ped" }, false, { zone: "jaw", power: 0.95, heavy: true, kind: "fist" });
      stepN(6);
    }
    // 3 follow-up stomps while down (0.5s apart)
    for (let s = 0; s < 3; s++) {
      stepN(30);
      if (CBZ.vitals) CBZ.vitals.blunt(P, { zone: "head", power: 0.85, weapon: "stomp" });
    }
    // Now hold W + Space for 4.5s trying to get up and move away (along -Z open tarmac)
    if (CBZ.cam) CBZ.cam.yaw = 0;
    const x0 = P.pos.x, z0 = P.pos.z;
    keys.w = true; keys[" "] = true;
    stepN(270);
    clearKeys();
    const movedM = +Math.hypot(P.pos.x - x0, P.pos.z - z0).toFixed(1);
    facts = snapPlayer({ movedM: movedM + "m" });
  } else if (subject.shot === "critical-wound-recovery") {
    // Non-lethal arm bullet depletes HP -> triggers R.critical in Gang City, then press W + Space for 3.5s
    P.hp = 10;
    if (CBZ.cam) CBZ.cam.yaw = 0;
    const fx = P.pos.x, fz = P.pos.z - 5;
    if (CBZ.cityHurtPlayer) {
      CBZ.cityHurtPlayer(20, fx, fz, "shot", false, null, false, { zone: "armL", cal: 0.9, kind: "bullet" });
    }
    stepN(20);
    const x0 = P.pos.x, z0 = P.pos.z;
    keys.w = true; keys[" "] = true;
    stepN(210);
    clearKeys();
    const movedM = +Math.hypot(P.pos.x - x0, P.pos.z - z0).toFixed(1);
    facts = snapPlayer({ movedM: movedM + "m", hp: Math.round(P.hp || 0) });
  } else if (subject.shot === "stuck-fall-and-roll") {
    // Reproduce orphaned living floorOnly (hold=true on before) + KO side-roll rotation.z = PI/2, then press W+Space for 3.0s
    if (CBZ.cam) CBZ.cam.yaw = 0;
    if (CBZ.bodyFall && CBZ.bodyFall.floorOnly) {
      CBZ.bodyFall.floorOnly(ch, { dirX: 0, dirZ: -1, zone: "torso", dead: false, ko: false, dur: 0.8 });
    } else if (CBZ.meleePoses && CBZ.meleePoses.startFall) {
      CBZ.meleePoses.startFall(ch, { variant: "back", side: 1, ko: false, hold: true, dur: 0.8 });
    }
    // Also simulate a brief KO roll onto side (rotation.z = PI/2) whose timer just expired
    P.ko = 0.25;
    g.rotation.z = Math.PI / 2;
    stepN(25);
    const x0 = P.pos.x, z0 = P.pos.z;
    keys.w = true; keys[" "] = true;
    stepN(180);
    clearKeys();
    const movedM = +Math.hypot(P.pos.x - x0, P.pos.z - z0).toFixed(1);
    facts = snapPlayer({ movedM: movedM + "m" });
  }

  // Frame the player cleanly in third-person from the open tarmac side (-Z / +X) so no hangar wall ever blocks the camera
  const camera = CBZ.camera;
  camera.aspect = input.width / input.height;
  camera.fov = 48; camera.near = 0.2; camera.far = 4000;
  g.visible = true;
  for (const child of camera.children) child.visible = false;
  camera.position.set(P.pos.x + 2.4, P.pos.y + 1.85, P.pos.z - 3.2);
  camera.lookAt(P.pos.x, P.pos.y + 0.85, P.pos.z);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld(true);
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
  q("name").style.cssText = "position:absolute;top:52px;left:22px;padding:4px 10px;border-radius:7px;background:rgba(10,16,23,.72);font-size:20px;font-weight:800;letter-spacing:-.015em;max-width:760px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:92px;left:22px;padding:6px 10px;border-radius:7px;background:rgba(10,16,23,.66);color:#e4eef6;font-size:11.5px;font-weight:550;max-width:720px;line-height:1.4";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}=${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;bottom:20px;left:22px;padding:7px 11px;border-radius:7px;background:rgba(10,16,23,.88);font:600 12px/1.35 ui-monospace,SFMono-Regular,Menlo,monospace;color:#dce8f2";
  return { ok: true, facts };
}

export default {
  id: "player-fall-fix",
  title: "Player Knockdown & Get-Up Fix — Gang City",
  description: "Prevents the player from falling flat on ordinary pedestrian bumps / quick melee flurries, and fixes stuck-on-ground traps (infinite KO stomp reset, multi-minute critical bleed lock, broken busy/lying checks, orphaned fall.hold, and stuck rotation.z).",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  subjects,
  stage: stagePlayerFallFix,
};
