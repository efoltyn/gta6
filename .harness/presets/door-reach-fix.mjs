/* DOOR LEAF + REACH-THROUGH-WALL FIX — Gang City before/after.
   1. An open street door: the player is put where its open leaf stands.
      BEFORE: no collider, he stands inside the leaf. AFTER: the leaf pushes him out.
   2. A person on the far side of a building wall, 2 m from the player.
      BEFORE: the interaction card offers that person's verbs through the wall.
      AFTER: no card; nothing is reached through a wall. */

const subjects = [
  {
    id: "open-door-leaf",
    label: "1. An open door's leaf is solid",
    focus: "Street door held open; the player is dropped onto the open leaf and the sim runs. BEFORE: no collider on the open leaf, he stands inside it. AFTER: the leaf collider pushes him out beside it.",
    shot: "door",
  },
  {
    id: "reach-through-wall",
    label: "2. Nothing is used through a wall",
    focus: "A person stands inside a building, the player outside, a solid wall between them about 2 m apart. BEFORE: the E card offers that person's verbs through the wall. AFTER: no card.",
    shot: "wall",
  },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const THREE = window.THREE;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); }
    return false;
  };
  const step = (n) => { for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); };

  let S = window.__drSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn"); if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    // the boot card eases out on timers that a frozen frame loop never runs
    try { if (CBZ.bootMeter && CBZ.bootMeter.hide) CBZ.bootMeter.hide(); } catch (_) {}
    if (CBZ.dayPhase) CBZ.dayPhase(0.3);
    step(45);
    const overlay = document.createElement("div");
    overlay.id = "__drOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__drSeq = { overlay, created: [] };
  }

  const P = CBZ.player, A = CBZ.city.arena;
  const doors = (CBZ.cityDoorsGet && CBZ.cityDoorsGet()) || [];
  // a plain ground-floor street door with a single leaf, nearest the player
  function pickDoor(skip) {
    let best = null, bd = Infinity;
    for (const dr of doors) {
      if (dr === skip || dr.demolished || dr.doorY || !dr.pivot || dr.pivot2 || dr.home) continue;
      const d = Math.hypot(dr.wx - P.pos.x, dr.wz - P.pos.z);
      if (d < bd) { bd = d; best = dr; }
    }
    return best;
  }
  function put(x, z, yaw) {
    P.pos.x = x; P.pos.z = z;
    if (P.vel) { P.vel.x = 0; P.vel.z = 0; }
    // a deliberate move: the body net (systems/bodymove.js) must not pull him back through the wall
    if (CBZ.bodyTeleported) CBZ.bodyTeleported(P);
    if (CBZ.cam) CBZ.cam.yaw = yaw;
  }
  const yawFacing = (fx, fz) => Math.atan2(-fx, -fz);
  const subject = input.subject;
  const facts = {}, metrics = {};

  if (subject.shot === "door") {
    const dr = pickDoor();
    if (!dr) return { ok: false, err: "no door" };
    // walk up to it first so its building streams in, then hold it open
    put(dr.wx - dr.inx * 3, dr.wz - dr.inz * 3, yawFacing(dr.inx, dr.inz));
    step(30);
    dr.open = true; dr.stay = true; dr.hold = 99;
    step(60);
    const box = new THREE.Box3().setFromObject(dr.pivot);
    const lc = box.getCenter(new THREE.Vector3());
    // the physics every body walks through (systems/physics.js collideSlide),
    // asked about a body standing where the open leaf is
    const probe = new THREE.Vector3(lc.x, box.min.y, lc.z);
    for (let k = 0; k < 4; k++) CBZ.collideSlide(probe, 0.35, box.min.y, box.min.y + 1.8);
    const gap = Math.hypot(probe.x - lc.x, probe.z - lc.z);
    const inLeaf = gap < 0.2;
    put(probe.x, probe.z, yawFacing(-dr.inx, -dr.inz));
    step(4);
    facts.doorOpen = dr.t.toFixed(2);
    facts.leafColliders = CBZ.doorLeaf ? CBZ.doorLeaf.count() : 0;
    facts.bodyInsideLeaf = inLeaf ? "YES (ghost door)" : "no";
    facts.pushedOutOfLeaf = gap.toFixed(2) + " m";
    metrics.insideLeaf = inLeaf ? 1 : 0;
    metrics.pushOut = +gap.toFixed(2);
    // look at the leaf from a step back in the room
    put(P.pos.x + dr.inx * 1.2, P.pos.z + dr.inz * 1.2, yawFacing(-dr.inx, -dr.inz));
    step(4);
  } else {
    // a door's building: a person 1.6 m inside the wall, 2 m along it from the door,
    // the player just outside the same wall
    let dr = pickDoor();
    if (!dr) return { ok: false, err: "no door" };
    const tx = -dr.inz, tz = dr.inx;
    put(dr.wx - dr.inx * 3, dr.wz - dr.inz * 3, yawFacing(dr.inx, dr.inz));
    step(30);
    const ix = dr.wx + dr.inx * 1.0 + tx * 2.2, iz = dr.wz + dr.inz * 1.0 + tz * 2.2;
    const ox = dr.wx - dr.inx * 0.75 + tx * 2.2, oz = dr.wz - dr.inz * 0.75 + tz * 2.2;
    let rs = 424242;
    const rng = () => { rs = (rs * 1103515245 + 12345) & 0x7fffffff; return rs / 0x7fffffff; };
    const p = CBZ.cityMakePed(ix, iz, rng, { name: "Behind The Wall" });
    if (p) {
      A.root.add(p.group); CBZ.cityPeds.push(p);
      p.pos.set(ix, P.pos.y, iz); p.target.set(ix, P.pos.y, iz); p.pause = 99; p.state = "idle";
      S.created.push(p);
    }
    put(ox, oz, yawFacing(dr.inx, dr.inz));
    step(15);
    if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
    step(4);
    const cur = CBZ.interactions && CBZ.interactions.current ? CBZ.interactions.current() : null;
    const wall = CBZ.wallBetween ? CBZ.wallBetween(P.pos.x, P.pos.z, ix, iz, P.pos.y + 1.25) : "n/a";
    const onHim = !!(cur && cur.target === p);
    facts.distance = Math.hypot(P.pos.x - ix, P.pos.z - iz).toFixed(2) + " m";
    facts.wallBetween = wall === "n/a" ? "n/a (old build)" : (wall ? "yes" : "no");
    facts.cardOnPersonBehindWall = onHim ? "YES (through the wall)" : "no";
    facts.card = cur ? (cur.proposal || cur.kind) : "none";
    metrics.reachedThroughWall = onHim ? 1 : 0;
    const au = CBZ.interactAudit ? CBZ.interactAudit() : null;
    metrics.personDist = +Math.hypot(P.pos.x - ix, P.pos.z - iz).toFixed(2);
    metrics.candidates = au ? au.candidates : -1;
    metrics.cardUp = au && au.showing ? 1 : 0;
    metrics.pedMade = p ? 1 : 0;
    metrics.pedCulled = p && p.culled ? 1 : 0;
    metrics.wallSeen = wall === "n/a" ? -1 : (wall ? 1 : 0);
    if (au) facts.candidatesInReach = au.candidates + (au.showing ? " (card up: " + au.kind + ")" : "");
  }

  const camera = CBZ.camera;
  camera.updateMatrixWorld(true);
  CBZ.stepSim(1 / 60);
  CBZ.renderer.render(CBZ.scene, camera);
  for (const p of S.created.splice(0)) {
    const i = CBZ.cityPeds.indexOf(p); if (i >= 0) CBZ.cityPeds.splice(i, 1);
    if (p.group && p.group.parent) p.group.parent.remove(p.group);
  }

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:22px;font-weight:800;letter-spacing:-.02em;max-width:680px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:92px;left:28px;color:#d6e4ee;font-size:12px;font-weight:550;max-width:660px;line-height:1.45;background:rgba(10,16,24,.55);padding:6px 10px;border-radius:6px";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}: ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:12px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right;background:rgba(10,16,24,.72);padding:8px 12px;border-radius:7px;max-width:440px;line-height:1.4";
  return { ok: true, metrics };
}

export default {
  id: "door-reach-fix",
  title: "Gang City: open doors are solid, nothing is used through a wall",
  description: "Open and swinging door leaves get a collider that follows the leaf (street doors and interior doors). The interaction card drops anything with a wall between you and it; a pane on a counter still lets a hand through its slot.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    insideLeaf: { label: "Player standing inside an open door leaf", better: "lower" },
    pushOut: { label: "Distance pushed from leaf centre (m)", better: "higher" },
    personDist: { label: "Player to person behind wall (m)", better: "lower" },
    candidates: { label: "Interaction candidates in reach", better: "lower" },
    cardUp: { label: "Card showing", better: "lower" },
    pedMade: { label: "Person spawned", better: "higher" },
    pedCulled: { label: "Person culled", better: "lower" },
    wallSeen: { label: "Wall detected between (-1 = old build)", better: "higher" },
    reachedThroughWall: { label: "Card offered on a person behind a wall", better: "lower" },
  },
  subjects,
  stage: stageAll,
};
