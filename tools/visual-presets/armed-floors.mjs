/* ARMED BODIES ON FLOORS — Gang City.

   OWNER, 2026-12-09: "people float on second floors of buildings and sink
   their legs underground in buildings, all seems to happen when they are
   tactical with a gun or when I'm pointing a gun, and also weird arm
   movements when they have or don't have a gun."

   Boots the real Gang City, freezes rAF and steps the sim by hand. Every
   number is read off the live bodies; nothing is posed by this preset.

     upper-guards   an occupied building's guards on an UPPER storey, woken by
                    the building alarm, fighting the player who stands in the
                    room on the same floor with a pistol levelled at them
     ground-cops    officers (and a SWAT man) sent at a wanted player standing
                    in the same building's GROUND floor
     aimed-street   armed street men and men with a gun on the belt, the
                    player's pistol levelled at them from 6 m

   Metrics (per subject, worst body over every stepped frame):
     floatCm        body origin above the floor it stands on
                    (CBZ.walkGroundAt asked from just above the body)
     sinkCm         body origin below that floor
     legSinkCm      lowest drawn vertex of either leg below the floor at that
                    vertex (a foot on a lower stair tread is on its tread)
     emptyAimFrames frames an aimed-at armed body held an empty fist up and
                    out in front of him (no gun visible in the hand)
     handJumpCm     largest one-frame move of an armed body's right hand, in
                    his own frame (a snap reads as tens of cm in 1/30 s)
     armFlips       most times one armed body's gun hand went up/down (above
                    two thirds of his height = up): a gun pumping between low
                    ready and the aim while he fights
     gunOutPct      share of aimed-at armed-body frames with the gun visible

   Run:  ba armed-floors --before-ref origin/main
*/

const subjects = [
  { id: "upper-guards", label: "Upper-floor guards, alarmed, gun levelled at them",
    focus: "Woken guards fighting the player on their own storey. Bodies must stand ON that floor: no float above it, no legs through it." },
  { id: "ground-cops", label: "Officers inside a building's ground floor",
    focus: "Police sent at a wanted player inside a building. The ground-floor slab sits above the street: officers must stand on it, not in it." },
  { id: "aimed-street", label: "Armed men with a pistol levelled at them",
    focus: "Anyone with a gun squares up and levels it back. No empty hand raised as if it held a gun; the gun comes out." },
];

async function stageArmedFloors(input) {
  const CBZ = window.CBZ;
  const THREE = window.THREE;
  if (!CBZ || !THREE) return { ok: false, err: "missing CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };

  let S = window.__armedFloors;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn");
      if (b) b.click();
      return CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    try { if (CBZ.setFPS) CBZ.setFPS(false); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    try { if (CBZ.dayPhase) CBZ.dayPhase(0.32); } catch (_) {}
    if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol");
    if (CBZ.cityAddAmmo) CBZ.cityAddAmmo(90);
    for (let i = 0; i < 60; i++) CBZ.stepSim(1 / 30);
    await wait(100);
    const badge = document.createElement("div");
    badge.style.cssText = "position:fixed;top:12px;left:12px;z-index:2147483647;pointer-events:none;font:12px -apple-system,BlinkMacSystemFont,sans-serif;color:#f4f8fb;text-shadow:0 2px 8px #000;max-width:560px";
    document.body.appendChild(badge);
    S = window.__armedFloors = { badge, realRender: CBZ.renderer.render, made: [], rngS: 7781 };
  }
  CBZ.renderer.render = S.realRender;

  const g = CBZ.game, P = CBZ.player, A = CBZ.city.arena;
  const rng = () => { S.rngS = (S.rngS * 1103515245 + 12345) & 0x7fffffff; return S.rngS / 0x7fffffff; };
  const canvas = CBZ.renderer.domElement;
  const W = canvas.width || 960, H = canvas.height || 600;

  function hideHud() {
    const cv = CBZ.renderer && CBZ.renderer.domElement;
    for (const child of Array.from(document.body.children)) {
      if (child === S.badge || child === cv || (cv && child.contains && child.contains(cv))) continue;
      if (child.tagName === "SCRIPT" || child.tagName === "STYLE") continue;
      child.style.visibility = "hidden";
    }
  }
  function armPlayer() {
    if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol");
    g.cityMeleeWeapon = null; g.cityHolstered = false;
    if (P) P.holstered = false;
  }
  function heal() {
    if (!P) return;
    P.dead = false; P.hp = P.maxHp || 100; P.ko = 0;
    if (P._phys) { P._phys.down = 0; P._phys.air = false; }
  }
  function cleanup() {
    while (S.made.length) {
      const p = S.made.pop();
      try {
        if (p && p.kind === "cop" && CBZ.cityDismissCop) CBZ.cityDismissCop(p);
        else if (p && CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(p);
        else if (p && p.group && p.group.parent) p.group.parent.remove(p.group);
      } catch (_) {}
    }
    g.wanted = 0; g.cityHeat = 0;
  }
  function placePlayer(x, y, z, faceX, faceZ) {
    P.pos.set(x, y, z);
    if (P.vel && P.vel.set) P.vel.set(0, 0, 0);
    P.vy = 0; P.speed = 0; P.crouch = false; P.prone = false;
    const yaw = Math.atan2(-(faceX - x), -(faceZ - z));   // cam forward = (-sin yaw, -cos yaw)
    if (CBZ.cam) { CBZ.cam.yaw = yaw; CBZ.cam.pitch = 0; }
    P.yaw = yaw;
  }
  function aimAt(t) {
    if (!t || !t.pos || !CBZ.cam) return;
    CBZ.cam.yaw = Math.atan2(-(t.pos.x - P.pos.x), -(t.pos.z - P.pos.z));
  }
  function look(ex, ey, ez, tx, ty, tz, fov) {
    const c = new THREE.PerspectiveCamera(fov || 58, W / H, 0.1, 600);
    c.position.set(ex, ey, ez); c.lookAt(tx, ty, tz); c.updateMatrixWorld(true);
    return c;
  }

  /* ---- THE MEASUREMENT ---------------------------------------------------- */
  const _box = new THREE.Box3();
  function floorUnder(a) {
    const f = CBZ.walkGroundAt || CBZ.groundAt;
    const y = f ? f(a.pos.x, a.pos.z, (a.pos.y || 0) + 0.5) : 0;
    return Number.isFinite(y) ? y : 0;
  }
  // the lowest DRAWN vertex of either leg (visible meshes only) and how far
  // it is under the floor AT THAT POINT (a foot on the tread below is on its
  // tread, not in the floor), with the mesh it belongs to
  function legLow(a) {
    const ch = a.char, p = ch && ch.parts;
    if (!p || !p.ll || !p.rl) return null;
    if (a.group) a.group.updateMatrixWorld(true);
    const fg = CBZ.walkGroundAt || CBZ.groundAt;
    const ry = a.pos.y || 0;
    let worst = -Infinity, best = null;
    for (const leg of [p.ll, p.rl]) {
      let lo = Infinity, lx = 0, lz = 0, low = null;
      leg.traverseVisible(function (o) {
        if (!o.isMesh || !o.geometry || o.isInstancedMesh) return;
        const pa = o.geometry.attributes && o.geometry.attributes.position;
        if (!pa) return;
        const e = o.matrixWorld.elements;
        for (let i = 0; i < pa.count; i++) {
          const x = pa.getX(i), y = pa.getY(i), z = pa.getZ(i);
          const wy = e[1] * x + e[5] * y + e[9] * z + e[13];
          if (wy < lo) { lo = wy; lx = e[0] * x + e[4] * y + e[8] * z + e[12]; lz = e[2] * x + e[6] * y + e[10] * z + e[14]; low = o; }
        }
      });
      if (!low) continue;
      const g = fg ? fg(lx, lz, ry + 0.3) : 0;
      const fl = Number.isFinite(g) ? g : ry;
      if (fl - lo > worst) { worst = fl - lo; best = { y: lo, floor: fl, sink: fl - lo, who: (low.name || (low.parent && low.parent.name) || "mesh") }; }
    }
    return best;
  }
  function gunVisible(a) { return !!(a._weaponProp && a._weaponProp.visible && a._weaponProp.parent); }
  function standing(a) {
    if (!a || a.dead || !(a.ko == null || a.ko <= 0) || a.inCar) return false;
    const ph = a._phys;
    if (ph && (ph.down > 0 || ph.air || ph.heldBy)) return false;
    if (a._traversal || (a.char && (a.char.lying || a.char.sitting))) return false;
    if (a.group && a.group.visible === false) return false;
    return true;
  }
  function tag(a) {
    const ph = a._phys || {};
    return (a.name || a.kind || "?") + "[" + (a.kind || "") + "/" + (a.state || "") + (a._occupyY ? " occY=" + (+a._occupyY).toFixed(2) + (a._floorReal ? " real" : " held") : "") +
      (a.chatT > 0 ? " chat" : "") + (a._npcAttached ? " att" : "") + (a.controlled ? " ctl" : "") + (a._parked ? " parked" : "") +
      (ph.fl ? " fl" + (+ph.fl).toFixed(1) : "") + (a.char && a.char.crouch ? " crouch" : "") + " vis=" + (a.group ? a.group.visible : "?") +
      " par=" + (a.group && a.group.parent ? (a.group.parent.name || a.group.parent.type) : "none") + "]";
  }
  const _hw = new THREE.Vector3(), _inv = new THREE.Matrix4();
  // the right hand in the body's own frame (metres): what the eye sees the arm do
  function handLocal(a) {
    const ra = a.char && a.char.parts && a.char.parts.ra;
    const cap = ra && ra.userData && ra.userData.cap;
    if (!cap || !a.group) return null;
    a.group.updateMatrixWorld(true);
    cap.getWorldPosition(_hw);
    _inv.copy(a.group.matrixWorld).invert();
    return _hw.applyMatrix4(_inv);
  }
  function newM() {
    return { floatCm: 0, sinkCm: 0, legSinkCm: 0, emptyAimFrames: 0, handJumpCm: 0, armFlips: 0, gunOutFrames: 0, aimedFrames: 0, frames: 0,
      why: {}, jumpCause: {}, flipCause: {} };
  }
  // which fields of the state string changed between two frames
  function diffSt(a, b) {
    if (!a) return "new";
    const A = a.split(" "), B = b.split(" "), out = [];
    for (let i = 0; i < B.length; i++) if (A[i] !== B[i]) out.push(B[i]);
    return out.join("+") || "same";
  }
  function sample(M, bodies, aimedSet) {
    M.frames++;
    for (const a of bodies) {
      if (!standing(a)) { a.__hx = null; continue; }
      const fl = floorUnder(a);
      const d = (a.pos.y || 0) - fl;
      if (d > 0 && d * 100 > M.floatCm) { M.floatCm = +(d * 100).toFixed(1); M.why.float = "f" + M.frames + " " + tag(a) + " y=" + a.pos.y.toFixed(2) + " floor=" + fl.toFixed(2); }
      if (d < 0 && -d * 100 > M.sinkCm) { M.sinkCm = +(-d * 100).toFixed(1); M.why.sink = "f" + M.frames + " " + tag(a) + " y=" + a.pos.y.toFixed(2) + " floor=" + fl.toFixed(2) + " at " + a.pos.x.toFixed(1) + "," + a.pos.z.toFixed(1); }
      const lo = legLow(a);
      if (lo && lo.sink * 100 > M.legSinkCm) { M.legSinkCm = +(lo.sink * 100).toFixed(1); M.why.leg = "f" + M.frames + " " + tag(a) + " mesh=" + lo.who + " low=" + lo.y.toFixed(2) + " floorThere=" + lo.floor.toFixed(2) + " y=" + a.pos.y.toFixed(2); }
      const armed = !!(a.armed || a._holster || a._beltGun);
      const h = armed ? handLocal(a) : null;
      // what the body's arm state IS this frame, to name the cause of a jump/flip
      const GDx = CBZ.gunDiscipline;
      const st = "aim" + (GDx && GDx.aiming(a) ? 1 : 0) + " cr" + (a.char && a.char.crouch ? 1 : 0) + " lb" + (a._losBlocked ? 1 : 0) +
        " lo" + (a._gunLowered ? 1 : 0) + " see" + (a.sees ? 1 : 0) + " ab" + (a.poseAimBack ? 1 : 0) + " fl" + (a._flinchT > 0 || (a.char && a.char.flinch) ? 1 : 0) +
        " sp" + ((a.speed || 0) > 0.5 ? 1 : 0) + " cov" + (a._cover || a.coverPt || a._coverT > 0 ? 1 : 0);
      if (h) {
        // standing height of this body (a child is short): hand at chest or above = gun up
        const tall = (a.char && a.char.metric && a.char.metric.height) || 1.75;
        if (a.__hx != null) {
          const j = Math.hypot(h.x - a.__hx, h.y - a.__hy, h.z - a.__hz) * 100;
          if (j > M.handJumpCm) { M.handJumpCm = +j.toFixed(1); M.why.hand = "f" + M.frames + " " + tag(a) + " gun=" + gunVisible(a) + " lv=" + (a._gd ? a._gd.lv : "-") + " [" + a.__st + "] -> [" + st + "] hy " + a.__hy.toFixed(2) + "->" + h.y.toFixed(2); }
          if (j > 20) { const k = a.__st === st ? "same" : diffSt(a.__st, st); M.jumpCause[k] = (M.jumpCause[k] | 0) + 1; }
        }
        a.__hx = h.x; a.__hy = h.y; a.__hz = h.z;
        const up = h.y > tall * 0.66;
        if (a.__up != null && up !== a.__up) {
          a.__flips = (a.__flips || 0) + 1;
          const k = a.__st === st ? "same" : diffSt(a.__st, st); M.flipCause[k] = (M.flipCause[k] | 0) + 1;
          if (a.__flips > M.armFlips) { M.armFlips = a.__flips; M.why.flips = tag(a) + " lv=" + (a._gd ? a._gd.lv : "-") + " [" + a.__st + "] -> [" + st + "]"; }
        }
        a.__up = up; a.__st = st;
      }
      if (aimedSet && aimedSet.has(a) && armed) {
        M.aimedFrames++;
        const vis = gunVisible(a);
        if (vis) M.gunOutFrames++;
        const tall = (a.char && a.char.metric && a.char.metric.height) || 1.75;
        if (h && !vis && h.y > tall * 0.66 && h.z > 0.3) M.emptyAimFrames++;   // an empty fist up and out in front
      }
    }
  }
  function finish(M) {
    return {
      floatCm: M.floatCm, sinkCm: M.sinkCm, legSinkCm: M.legSinkCm,
      emptyAimFrames: M.emptyAimFrames, handJumpCm: M.handJumpCm, armFlips: M.armFlips,
      gunOutPct: M.aimedFrames ? Math.round(100 * M.gunOutFrames / M.aimedFrames) : 0,
      frames: M.frames,
    };
  }
  function whyText(M) {
    const c = (o) => Object.keys(o).sort((x, y) => o[y] - o[x]).slice(0, 6).map((k) => k + "x" + o[k]).join(",");
    return Object.keys(M.why).map((k) => k + ": " + M.why[k]).join(" | ") + " | JUMPS(>20cm) by change: " + c(M.jumpCause) + " | FLIPS by change: " + c(M.flipCause);
  }
  /* WHO MOVED THE GUN ARM. Every updater is wrapped once; for each armed
     body it records how far that updater turned his right arm this frame.
     A frame whose arm moved more than 0.35 rad end to end is credited to the
     updater that moved it most (order:source), so a jump names its writer. */
  function armWatch(bodies) {
    const W = S.armW = { bodies: bodies, pre: [], d: [], end: [], cnt: {} };
    if (!S.armWrapped) {
      S.armWrapped = true;
      for (const u of CBZ.updaters || []) {
        const f = u.fn, tag = u.order + ":" + String(u.source || "?").replace(/^.*\//, "").slice(0, 28);
        u.fn = function () {
          const Wt = S.armW;
          if (!Wt) return f.apply(this, arguments);
          const bs = Wt.bodies;
          for (let i = 0; i < bs.length; i++) { const ra = bs[i].char && bs[i].char.parts && bs[i].char.parts.ra; Wt.pre[i] = ra ? ra.rotation.x : 0; }
          const out = f.apply(this, arguments);
          for (let i = 0; i < bs.length; i++) {
            const ra = bs[i].char && bs[i].char.parts && bs[i].char.parts.ra;
            if (!ra) continue;
            const dd = ra.rotation.x - Wt.pre[i];
            if (dd) { const D = Wt.d[i] || (Wt.d[i] = {}); D[tag] = (D[tag] || 0) + dd; }
          }
          return out;
        };
      }
    }
    return W;
  }
  function armFrameEnd() {
    const W = S.armW;
    if (!W) return;
    for (let i = 0; i < W.bodies.length; i++) {
      const a = W.bodies[i], ra = a.char && a.char.parts && a.char.parts.ra;
      if (!ra) continue;
      const v = ra.rotation.x, D = W.d[i] || {};
      if (W.end[i] != null && Math.abs(v - W.end[i]) > 0.35 && standing(a) && (a.armed || a._holster)) {
        let best = null, bv = 0;
        for (const k in D) if (Math.abs(D[k]) > bv) { bv = Math.abs(D[k]); best = k; }
        const key = (best || "?") + (D[best] > 0 ? "(down)" : "(up)");
        W.cnt[key] = (W.cnt[key] | 0) + 1;
      }
      W.end[i] = v; W.d[i] = {};
    }
  }
  function armWho() {
    const W = S.armW; if (!W) return "";
    const c = W.cnt;
    return " | ARM WRITERS on jumps: " + Object.keys(c).sort((x, y) => c[y] - c[x]).slice(0, 6).map((k) => k + "x" + c[k]).join(", ");
  }
  // (the first half second is not measured: a body this preset just put down
  // may stand in a desk until the game's push-out moves him, the same on both
  // sides, and that is the preset's doing, not the game's)
  const SETTLE_F = 15;
  function step(secs, bodies, M, aimed, aimTarget) {
    const n = Math.round(secs * 30);
    if (!S.armW || S.armW.bodies !== bodies) armWatch(bodies);
    for (let i = 0; i < n; i++) {
      armPlayer(); heal();
      if (aimTarget) aimAt(typeof aimTarget === "function" ? aimTarget() : aimTarget);
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      try { CBZ.stepSim(1 / 30); } catch (e) { S.lastErr = String(e && e.message || e); }
      armFrameEnd();
      if (i >= SETTLE_F) sample(M, bodies, aimed);
    }
  }

  /* ---- THE BUILDING ------------------------------------------------------- */
  function pickOccupied() {
    const REG = CBZ.cityOccupancies || [];
    let best = null;
    for (const rec of REG) {
      if (!rec || !rec.b || !rec.peds) continue;
      const byK = {};
      for (const p of rec.peds) {
        if (!p || p.dead || !p.armed || !(p._occupyFloor >= 1)) continue;
        (byK[p._occupyFloor] = byK[p._occupyFloor] || []).push(p);
      }
      for (const k in byK) {
        if (!best || byK[k].length > best.peds.length) best = { rec, k: +k, peds: byK[k] };
      }
    }
    return best;
  }
  function roomOf(b, k) {
    if (CBZ.interiorFloorRoom) { try { const r = CBZ.interiorFloorRoom(b, k); if (r) return r; } catch (_) {} }
    const tops = Array.isArray(b.floorTops) ? b.floorTops : null;
    return { x0: -b.w / 2 + 1, x1: b.w / 2 - 1, z0: -b.d / 2 + 1, z1: b.d / 2 - 1, y: tops && tops[k] != null ? tops[k] : (k ? k * 3.2 : 0.14) };
  }
  function clearPt(b, lx, lz) {
    if (!b.clearFloorPoint) return true;
    try { return !!b.clearFloorPoint(lx, lz, 0.6); } catch (_) { return true; }
  }
  function roomSpot(b, room, fx, fz) {
    const cx = (room.x0 + room.x1) / 2, cz = (room.z0 + room.z1) / 2;
    for (let t = 0; t < 40; t++) {
      const lx = cx + (t ? (rng() - 0.5) * (room.x1 - room.x0) * 0.7 : (fx || 0));
      const lz = cz + (t ? (rng() - 0.5) * (room.z1 - room.z0) * 0.7 : (fz || 0));
      if (clearPt(b, lx, lz)) return { x: b.ox + lx, z: b.oz + lz };
    }
    return { x: b.ox + cx, z: b.oz + cz };
  }

  const shot = input.subject.id;
  const before = input.side === "before";
  let cam = null, note = "", metrics = {};
  cleanup();
  hideHud();
  for (const L of [CBZ.cityPeds || [], CBZ.cityCops || []]) for (const a of L) if (a) { a.__hx = null; a.__up = null; a.__flips = 0; }

  if (shot === "upper-guards") {
    // stream the block in from the street outside, then walk upstairs
    let pick = pickOccupied();
    if (!pick) {
      for (let i = 0; i < 90 && !pick; i++) { CBZ.stepSim(1 / 30); if (i % 15 === 14) pick = pickOccupied(); }
    }
    if (!pick) return { ok: false, err: "no occupied building with armed upper-floor posts (" + (CBZ.cityOccupancies || []).length + " occupancies)" };
    const b = pick.rec.b, room = roomOf(b, pick.k);
    const fy = room.y;
    const sp = roomSpot(b, room);
    const near = pick.peds.slice().sort((p, q) => Math.hypot(p.pos.x - sp.x, p.pos.z - sp.z) - Math.hypot(q.pos.x - sp.x, q.pos.z - sp.z));
    const tgt = near[0];
    placePlayer(sp.x, fy, sp.z, tgt.pos.x, tgt.pos.z);
    for (let i = 0; i < 20; i++) { heal(); CBZ.stepSim(1 / 30); }
    placePlayer(sp.x, fy, sp.z, tgt.pos.x, tgt.pos.z);
    const actor = (CBZ.city && CBZ.city.playerActor) || P;
    if (CBZ.cityOccupyAlarm) CBZ.cityOccupyAlarm(pick.rec.lot, actor, pick.k);
    const bodies = pick.rec.peds.filter((p) => p && !p.dead && p.armed);
    const aimed = new Set(bodies);
    const M = newM();
    step(8, bodies, M, aimed, () => near.find((p) => p && !p.dead) || tgt);
    metrics = finish(M);
    const live = near.find((p) => p && !p.dead) || tgt;
    const ux = P.pos.x - live.pos.x, uz = P.pos.z - live.pos.z, ul = Math.hypot(ux, uz) || 1;
    const lift = live.pos.y || fy;
    cam = look(live.pos.x + ux / ul * 2.6 + uz / ul * 1.5, lift + 1.45, live.pos.z + uz / ul * 2.6 - ux / ul * 1.5, live.pos.x, lift + 0.75, live.pos.z, 62);
    note = (b.name || pick.rec.id || "building") + " floor " + pick.k + " (y " + fy.toFixed(2) + "), " + bodies.length + " armed posts. " + whyText(M) + armWho();
  }

  if (shot === "ground-cops") {
    let pick = pickOccupied();
    const rec = pick ? pick.rec : (CBZ.cityOccupancies || [])[0];
    if (!rec || !rec.b) return { ok: false, err: "no occupied building" };
    const b = rec.b, room = roomOf(b, 0);
    const fy = room.y;
    const sp = roomSpot(b, room);
    placePlayer(sp.x, fy, sp.z, b.ox, b.oz);
    for (let i = 0; i < 10; i++) { heal(); CBZ.stepSim(1 / 30); }
    const cops = [];
    for (let i = 0; i < 4; i++) {
      const q = roomSpot(b, room);
      const c = CBZ.citySpawnCop ? CBZ.citySpawnCop(q.x, q.z, i === 3) : null;
      if (!c) continue;
      // stand him in the hall where he was sent (a station spawn writes
      // pos.y = the hall's floor exactly like this)
      c.pos.y = fy;
      S.made.push(c); cops.push(c);
    }
    if (!cops.length) return { ok: false, err: "citySpawnCop gave nobody" };
    g.wanted = 2; g.cityHeat = 60;
    const M = newM();
    step(8, cops, M, new Set(cops), () => cops.find((c) => c && !c.dead) || cops[0]);
    metrics = finish(M);
    const c0 = cops.find((c) => c && !c.dead) || cops[0];
    const ux = c0.pos.x - P.pos.x, uz = c0.pos.z - P.pos.z, ul = Math.hypot(ux, uz) || 1;
    cam = look(c0.pos.x + uz / ul * 2.6 - ux / ul * 0.8, fy + 1.0, c0.pos.z - ux / ul * 2.6 - uz / ul * 0.8, c0.pos.x, fy + 0.5, c0.pos.z, 60);
    note = (b.name || rec.id || "building") + " ground floor y " + fy.toFixed(2) + ", " + cops.length + " officers. " + whyText(M) + armWho();
  }

  if (shot === "aimed-street") {
    // the same street on both sides: the road picker draws from Math.random,
    // so it draws from this preset's seeded stream while it picks; a level
    // street (the men must stand where the ground is, not on a hillside road)
    let spot = null;
    const mr = Math.random;
    Math.random = rng;
    try {
      for (let t = 0; t < 120 && !spot; t++) {
        const rp = A.randomRoadPoint ? A.randomRoadPoint() : null;
        if (!rp || !isFinite(rp.x)) continue;
        const g0 = CBZ.walkGroundAt ? CBZ.walkGroundAt(rp.x, rp.z, 5) : 0;
        if (!(Math.abs(g0) < 0.3)) continue;
        if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(rp.x, 1.4, rp.z, rp.x, 1.4, rp.z - 12)) continue;
        spot = rp;
      }
    } finally { Math.random = mr; }
    if (!spot) spot = { x: 0, z: 0 };
    const gy = CBZ.walkGroundAt ? CBZ.walkGroundAt(spot.x, spot.z, 5) : 0;
    placePlayer(spot.x, gy, spot.z, spot.x, spot.z - 10);
    for (let i = 0; i < 6; i++) { heal(); CBZ.stepSim(1 / 30); }
    // clear the stage of bystanders
    for (const L of [CBZ.cityPeds || [], CBZ.cityCops || []]) for (const p of L) {
      if (!p || !p.pos || p.dead) continue;
      if (Math.hypot(p.pos.x - spot.x, p.pos.z - spot.z) < 16) { p.pos.x += 120; p.pos.z += 120; }
    }
    const men = [];
    const lanes = [-2.4, -0.8, 0.8, 2.4];
    for (let i = 0; i < lanes.length; i++) {
      const x = spot.x + lanes[i], z = spot.z - 6;
      const p = CBZ.cityMakePed(x, z, rng, { allowVisibleSpawn: true, armed: true, weapon: i === 3 ? "Rifle" : "Pistol", aggr: 0.55, kind: "civilian", job: "street", face: 0 });
      if (!p) continue;
      if (A.root && p.group && !p.group.parent) A.root.add(p.group);
      if (CBZ.cityPeds.indexOf(p) < 0) CBZ.cityPeds.push(p);
      p._spawnHidden = false; if (p.group) p.group.visible = true;
      { const gq = CBZ.walkGroundAt ? CBZ.walkGroundAt(x, z, gy + 1) : gy; p.pos.y = Number.isFinite(gq) ? gq : gy; }
      p.group.rotation.y = Math.atan2(P.pos.x - x, P.pos.z - z);
      p.state = "idle"; p.speed = 0; p.pause = 99;
      if (p.target && p.target.set) p.target.set(x, 0, z);
      // two of them carry it on the belt (city/brain_city.js's holster record)
      if (i === 1 || i === 2) { p._holster = { weapon: p.weapon, ammo: p.ammo }; p.armed = false; p.weapon = null; if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p); }
      S.made.push(p); men.push(p);
    }
    for (let i = 0; i < 4; i++) { heal(); CBZ.stepSim(1 / 30); }
    const M = newM();
    step(4, men, M, new Set(men), { pos: { x: spot.x, z: spot.z - 6 } });
    metrics = finish(M);
    cam = look(spot.x + 4.2, gy + 1.65, spot.z - 1.2, spot.x, gy + 1.1, spot.z - 6, 56);
    note = men.length + " armed men (2 holstered) aimed at for 4 s. " + whyText(M) + armWho();
  }

  const err = S.lastErr ? " | sim error: " + S.lastErr.slice(0, 120) : "";
  S.badge.innerHTML = "<div style='background:rgba(10,14,20,.82);padding:8px 11px;border-radius:7px'>" +
    "<b>" + (before ? "BEFORE" : "AFTER") + " — " + input.subject.label + "</b><br>" + note + err + "<br>" +
    Object.keys(metrics).map((k) => k + "=" + metrics[k]).join("  ") + "</div>";
  if (cam) {
    // the photo is of THEM: the player's own rig (first-person arm, or lying
    // where a round dropped him) is hidden for this one frame
    const pg = CBZ.playerChar && CBZ.playerChar.group;
    const pv = pg ? pg.visible : null;
    if (pg) pg.visible = false;
    CBZ.renderer.setRenderTarget(null);
    S.realRender.call(CBZ.renderer, CBZ.scene, cam);
    if (pg) pg.visible = pv;
    CBZ.renderer.render = function () {};
  }
  return { ok: true, note: note + err, metrics };
}

export default {
  id: "armed-floors",
  title: "Armed bodies on floors — float, sink, empty-hand aim",
  description: "Gang City armed NPCs and police inside buildings and under the player's levelled gun: height against the real floor, leg geometry through the floor, and the arm/gun state.",
  beforeLabel: "BEFORE (origin/main)",
  afterLabel: "AFTER (fixed)",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 400000,
  metrics: {
    floatCm: { label: "Worst body above its floor (cm)", better: "lower" },
    sinkCm: { label: "Worst body below its floor (cm)", better: "lower" },
    legSinkCm: { label: "Worst leg through the floor (cm)", better: "lower" },
    emptyAimFrames: { label: "Frames aiming an empty hand", better: "lower" },
    handJumpCm: { label: "Largest one-frame hand jump (cm)", better: "lower" },
    armFlips: { label: "Most gun-arm up/down swaps, one body (8 s)", better: "lower" },
    gunOutPct: { label: "Aimed-at armed frames with gun out (%)", better: "higher" },
  },
  subjects,
  stage: stageArmedFloors,
};
