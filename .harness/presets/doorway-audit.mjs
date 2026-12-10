/* DOORWAY AUDIT — Gang City. Every kind of door near the start (doors inside
   buildings, apartment/flat doors, house front doors, shop doors) is opened
   fully; a player-sized body (radius 0.38, feet + 0.42 step line, 1.8 m tall,
   the same numbers updatePlayer's collide() uses) is swept across each
   doorway at 5 cm steps. Measured: how wide the doorway really is to a body,
   how many doorways a body cannot get through at all, and which colliders
   are doing the blocking. */

const subjects = [
  { id: "doorways", label: "Every doorway near the start, opened, a body swept across it", shot: "audit" },
  { id: "doorway-close", label: "The narrowest open doorway, up close", shot: "close" },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); }
    return false;
  };
  const step = (n) => { for (let i = 0; i < n; i++) CBZ.stepSim(1 / 30); };
  let S = window.__daSeq;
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
    try { if (CBZ.bootMeter && CBZ.bootMeter.hide) CBZ.bootMeter.hide(); } catch (_) {}
    if (CBZ.dayPhase) CBZ.dayPhase(0.3);
    step(45);
    const overlay = document.createElement("div");
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__daSeq = { overlay, home: { x: CBZ.player.pos.x, z: CBZ.player.pos.z } };
  }
  const P = CBZ.player;
  const R = P.radius || 0.38, STEP = 0.42, BODY = 1.8;
  const put = (x, z, yaw) => { P.pos.x = x; P.pos.z = z; if (CBZ.bodyTeleported) CBZ.bodyTeleported(P); if (CBZ.cam && yaw != null) CBZ.cam.yaw = yaw; };
  const yawFacing = (fx, fz) => Math.atan2(-fx, -fz);
  const facts = {}, metrics = {};

  if (!S.audit) {
    // the doors: [{x,z,nx,nz,w,floor,kind,open()}]
    const list = [];
    const U = CBZ.cityUnitDoors ? CBZ.cityUnitDoors.all() : [];
    const hx = S.home.x, hz = S.home.z;
    const byDist = (a, b) => a.d - b.d;
    const units = U.filter((d) => d.col && d.floorY < 30).map((d) => ({ d, dd: Math.hypot(d.x - hx, d.z - hz) })).sort((a, b) => a.dd - b.dd).slice(0, 24);
    for (const { d } of units) {
      const c = d.col, thinX = (c.maxX - c.minX) < (c.maxZ - c.minZ);
      list.push({ kind: d.leaf ? "own-leaf" : (/flat|apt|unit/i.test(d.id + d.label) ? "flat" : "room"), rec: d, x: d.x, z: d.z, nx: thinX ? 1 : 0, nz: thinX ? 0 : 1,
        w: thinX ? (c.maxZ - c.minZ) : (c.maxX - c.minX), floor: d.floorY, label: d.label,
        open: () => { CBZ.cityUnitDoors.setOpen(d, true); } });
    }
    const SD = (CBZ.cityDoorsGet && CBZ.cityDoorsGet()) || [];
    const streets = SD.filter((dr) => dr.pivot && !dr.demolished).map((dr) => ({ dr, dd: Math.hypot(dr.wx - hx, dr.wz - hz) })).sort((a, b) => a.dd - b.dd).slice(0, 16);
    for (const { dr } of streets) {
      const c = dr.col, along = Math.abs(dr.inx) > 0.5;
      const w = along ? (c.maxZ - c.minZ) - 0.12 : (c.maxX - c.minX) - 0.12;
      const fy = CBZ.walkGroundAt ? CBZ.walkGroundAt(dr.wx - dr.inx * 1.2, dr.wz - dr.inz * 1.2, (dr.doorY || 1.5) + 0.5) : 0;
      list.push({ kind: dr.home ? "house" : "shop", rec: dr, x: dr.wx, z: dr.wz, nx: dr.inx, nz: dr.inz, w, floor: isFinite(fy) ? fy : 0, label: dr.home ? "house" : "shop",
        open: () => { dr.open = true; dr.stay = true; dr.hold = 99; } });
    }
    // open them all with the player standing on each in turn (streams the building in, door boxes live near him)
    const rows = [];
    for (const e of list) {
      put(e.x - e.nx * 2.5, e.z - e.nz * 2.5, yawFacing(e.nx, e.nz));
      P.pos.y = e.floor;
      step(6);
      e.open();
      step(30);
      put(e.x - e.nx * 2.5, e.z - e.nz * 2.5);
      P.pos.y = e.floor;
      step(3);
      if (e.kind === "shop" || e.kind === "house") e.floor = P.pos.y;
      // the leaf boxes this door owns (systems/doorleaf.js) and where they sit
      const leafs = (CBZ.queryCollidersNear(e.x, e.z, 2.5) || []).filter((c) => c.doorLeaf).map((c) => {
        const ux = -e.nz, uz = e.nx;
        const cx = c.cx != null ? c.cx : (c.minX + c.maxX) / 2, cz = c.cz != null ? c.cz : (c.minZ + c.maxZ) / 2;
        return "u" + ((cx - e.x) * ux + (cz - e.z) * uz).toFixed(2) + " n" + ((cx - e.x) * e.nx + (cz - e.z) * e.nz).toFixed(2) +
          " aabb" + (c.maxX - c.minX).toFixed(2) + "x" + (c.maxZ - c.minZ).toFixed(2) + (c.hw != null ? " obb" + (2 * c.hw).toFixed(2) + "x" + (2 * c.hd).toFixed(2) + " yaw" + (c.yaw * 57.3).toFixed(0) : "") +
          " lcx" + (c._lcx != null ? ((c._lcx - e.x) * ux + (c._lcz - e.z) * uz).toFixed(2) : "-");
      });
      e.leafs = leafs.join(" ; ");
      e.t = e.rec.t;
      // sweep: lateral u across the door's width, at the door plane and 0.3 m either side
      const tx = -e.nz, tz = e.nx, feet = e.floor + STEP, head = e.floor + BODY;
      const probe = new window.THREE.Vector3();
      let clearN = 0, n = 0, centreBlocked = false;
      const blockers = new Map();
      for (let u = -e.w / 2; u <= e.w / 2 + 1e-6; u += 0.05) {
        let ok = true;
        for (const a of [-0.3, 0, 0.3]) {
          const x = e.x + tx * u + e.nx * a, z = e.z + tz * u + e.nz * a;
          probe.set(x, e.floor, z);
          CBZ.collideSlide(probe, R, feet, head);
          const moved = Math.hypot(probe.x - x, probe.z - z);
          if (moved > 0.03) {
            ok = false;
            // who? every box overlapping the body circle, height-gated like collide()
            const q = CBZ.queryCollidersNear(x, z, R + 0.4) || [];
            for (const c of q) {
              if (c.y0 != null && (head <= c.y0 || (c.noStep || (c.y1 - c.y0 >= 0.5 && Math.min(c.maxX - c.minX, c.maxZ - c.minZ) < 0.2) ? feet - STEP : feet) >= c.y1)) continue;
              const cx = Math.max(c.minX, Math.min(x, c.maxX)), cz = Math.max(c.minZ, Math.min(z, c.maxZ));
              if (Math.hypot(cx - x, cz - z) > R) continue;
              const tw = Math.min(c.maxX - c.minX, c.maxZ - c.minZ);
              const tag = (c.doorLeaf ? "LEAF" : c.isGlass ? "glass" : c.grille ? "grille" : c.door ? "doorway" : c.noStep ? "object" : "box") +
                " t" + tw.toFixed(2) + " y" + (c.y0 != null ? (c.y0 - e.floor).toFixed(2) + ".." + (c.y1 - e.floor).toFixed(2) : "full") +
                (c.ref && c.ref.name ? " " + c.ref.name.slice(0, 18) : "");
              blockers.set(tag, (blockers.get(tag) || 0) + 1);
            }
          }
        }
        n++; if (ok) clearN++;
        if (Math.abs(u) < 0.03 && !ok) centreBlocked = true;
      }
      const clearW = clearN * 0.05;
      // the free width is a run of clear centre positions: + 2R is the body that fits
      rows.push({ leafs: e.leafs, t: e.t, kind: e.kind, label: e.label, w: +e.w.toFixed(2), centres: clearN, of: n, passable: clearN > 0, centreBlocked,
        top: Array.from(blockers.entries()).sort((a, b) => b[1] - a[1]).slice(0, 3).map((b) => b[0] + " x" + b[1]).join(" | "), e });
    }
    S.audit = rows;
    S.dump = rows.filter((r) => r.kind === "shop" || r.centreBlocked).map((r) => r.kind + " w" + r.w + " t" + (r.t != null ? (+r.t).toFixed(2) : "?") + " ok" + r.centres + "/" + r.of + " LEAFS[" + (r.leafs || "") + "] TOP[" + r.top + "]").join("\n");
  }
  const rows = S.audit;
  const byKind = {};
  for (const r of rows) { const k = byKind[r.kind] || (byKind[r.kind] = { n: 0, stuck: 0, centre: 0, clear: 0 }); k.n++; if (!r.passable) k.stuck++; if (r.centreBlocked) k.centre++; k.clear += r.centres; }
  facts.dump = S.dump;
  metrics.doorways = rows.length;
  metrics.impassable = rows.filter((r) => !r.passable).length;
  metrics.centreBlocked = rows.filter((r) => r.centreBlocked).length;
  metrics.clearCentres = rows.reduce((a, r) => a + r.centres, 0);
  const tally = new Map();
  for (const r of rows) if (r.top) for (const part of r.top.split(" | ")) { const k = part.replace(/ x\d+$/, ""); tally.set(k, (tally.get(k) || 0) + 1); }
  facts.kinds = Object.entries(byKind).map(([k, v]) => `${k}: ${v.n} (${v.stuck} impassable, ${v.centre} blocked dead centre)`).join(" · ");
  facts.blockers = Array.from(tally.entries()).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, v]) => `${k} @${v} doors`).join(" · ");

  if (input.subject.shot === "close") {
    const worst = rows.slice().sort((a, b) => a.centres - b.centres)[0];
    if (worst) {
      const e = worst.e;
      put(e.x - e.nx * 2.2, e.z - e.nz * 2.2, yawFacing(e.nx, e.nz));
      P.pos.y = e.floor;
      step(4);
      facts.shown = `${worst.kind} "${worst.label}" ${worst.w} m wide: body fits at ${worst.centres}/${worst.of} positions · ${worst.top || "-"}`;
    }
  } else {
    const r0 = rows[0];
    if (r0) { put(r0.e.x - r0.e.nx * 2.2, r0.e.z - r0.e.nz * 2.2, yawFacing(r0.e.nx, r0.e.nz)); P.pos.y = r0.e.floor; step(4); }
  }
  CBZ.camera.updateMatrixWorld(true);
  CBZ.stepSim(1 / 60);
  CBZ.renderer.render(CBZ.scene, CBZ.camera);
  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = input.subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:20px;font-weight:800;max-width:640px";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}: ${v}`).join("\n");
  q("facts").style.cssText = "position:absolute;left:26px;bottom:24px;white-space:pre-wrap;font:11px ui-monospace,Menlo,monospace;color:#9fe8c3;background:rgba(10,16,24,.78);padding:8px 12px;border-radius:7px;max-width:1100px;line-height:1.45";
  return { ok: true, metrics, facts };
}

export default {
  id: "doorway-audit",
  title: "Gang City: can a body get through an open doorway",
  description: "Every door near the start opened; a player-sized body swept across each doorway. Counts impassable doorways and names the colliders in the way.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    doorways: { label: "Doorways tested", better: "higher" },
    impassable: { label: "Open doorways a body cannot get through", better: "lower" },
    centreBlocked: { label: "Open doorways blocked dead centre", better: "lower" },
    clearCentres: { label: "Clear body positions (5 cm steps, all doorways)", better: "higher" },
  },
  subjects,
  stage: stageAll,
};
