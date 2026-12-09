/* APARTMENT TENANTS — BA PRESET
   Owner: "right now all apartments are empty there should be some with people
   in it and if those people have a gun they should threaten you when you
   break in."

   One apartment block, its first floor of flats. The player kicks a flat's
   door in (the real kick's state: forced + loud) and walks one step in,
   unarmed. Then 2 s of sim.
     armed-tenant    AFTER: a tenant with a pistol is up, gun out, on the
                     trespass ladder at "show" ("Get out or I'll shoot!").
     unarmed-tenant  AFTER: an unarmed tenant is up, asking/warning.
   BEFORE (origin/main): the same building's flats; residents were 45% of the
   flats big enough for a sofa, 3 a floor, 6 citywide, and nobody reacted.
*/

const subjects = [
  { id: "armed-tenant", label: "Break into a flat whose tenant keeps a gun", armed: true,
    focus: "Door kicked in, player one step inside, unarmed, 2 s later. AFTER: the tenant is on his feet with the pistol out, ordering you out." },
  { id: "unarmed-tenant", label: "Break into a flat whose tenant is unarmed", armed: false,
    focus: "Same, an unarmed tenant. AFTER: he is up and telling you to get out (he throws you out if you stay, runs and calls it in if you draw)." },
];

async function stage(input) {
  const CBZ = window.CBZ;
  const T = window.THREE;
  if (!CBZ || !T) return { ok: false, missing: "CBZ/THREE" };
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) { try { if (test()) return true; } catch (_) {} await wait(stepMs || 250); }
    return false;
  };
  const step = (n, dt) => {
    for (let i = 0; i < n; i++) {
      CBZ.hitstop = 0; CBZ.slowmo = 0;
      if (CBZ.player) { CBZ.player.hp = Math.max(CBZ.player.hp || 100, 95); CBZ.player.dead = false; }
      CBZ.stepSim(dt || 1 / 30);
    }
  };

  let S = window.__aptSeq;
  if (!S) {
    const booted = await until(() => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"), 300000);
    if (!booted) return { ok: false, err: "never booted" };
    if (CBZ.CONFIG) CBZ.CONFIG.CITY_HITMAN_CAMPAIGN = false;
    const cityBtn = document.querySelector('[data-mode="city"]');
    if (cityBtn) cityBtn.click();
    const playing = await until(() => {
      if (CBZ.game.state === "playing" && CBZ.city && CBZ.city.arena) return true;
      const b = document.getElementById("playBtn"); if (b) b.click();
      return false;
    }, 240000, 350);
    if (!playing) return { ok: false, err: "never reached city playing" };
    if (CBZ.game.cityCampaign) CBZ.game.cityCampaign.phase = "endless_contracts";
    try { if (CBZ.setQualityLevel) CBZ.setQualityLevel(3); } catch (_) {}
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.42);
    if (CBZ.weather) { CBZ.weather.rain = 0; CBZ.weather.fog = 0; CBZ.weather.clouds = 0.2; }
    await wait(250);
    step(45, 1 / 60);
    // every line said, so the page shows what was said
    const said = [];
    const wrap = (k) => {
      const f = CBZ[k]; if (typeof f !== "function" || f.__aptWrapped) return;
      CBZ[k] = function (p, text) { try { said.push({ p, text: String(text) }); } catch (_) {} return f.apply(this, arguments); };
      CBZ[k].__aptWrapped = true;
    };
    wrap("citySay");
    const overlay = document.createElement("div");
    overlay.id = "__aptOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div><div data-said></div>";
    document.body.appendChild(overlay);
    S = window.__aptSeq = { overlay, said, used: new Set() };
    window.__cbzVisualCompare = { render() { try { CBZ.renderer.render(CBZ.scene, CBZ.camera); } catch (_) {} } };
  }

  const g = CBZ.game, P = CBZ.player, cam = CBZ.camera, sub = input.subject;
  g.wanted = 0; g.cityHeat = 0; P.dead = false; P.hp = P.maxHp || 100; P.driving = false;
  g.cityHolstered = true; P.holstered = true;
  if (CBZ.fpsSetActive) try { CBZ.fpsSetActive(false); } catch (_) {}
  const facts = {}, metrics = {};
  const A = CBZ.city && CBZ.city.arena;
  const lots = ((A && A.lots) || []).filter((l) => l && l.building && /apartments/i.test(l.building.name || "") && (l.building.storeys | 0) >= 3 && !l.demolished);
  const p0 = { x: P.pos.x, z: P.pos.z };
  lots.sort((a, b) => Math.hypot(a.cx - p0.x, a.cz - p0.z) - Math.hypot(b.cx - p0.x, b.cz - p0.z));

  const tenantsOn = (b, fy) => (CBZ.cityPeds || []).filter((p) => p && !p.dead && p._venueStaff === "fitout" && p.pos &&
    Math.abs(p.pos.x - b.ox) < b.w / 2 + 1 && Math.abs(p.pos.z - b.oz) < b.d / 2 + 1 && Math.abs(p.pos.y - fy) < 2.2);

  let pick = null;
  for (let li = 0; li < Math.min(lots.length, 10) && !pick; li++) {
    const lot = lots[li], b = lot.building;
    P.pos.set(b.ox, 0.1, b.oz);
    if (CBZ.streamTick) try { CBZ.streamTick(true); } catch (_) {}
    step(30);
    const doors = (CBZ.cityUnitDoorsOn ? CBZ.cityUnitDoorsOn(b) : []).filter((d) => d && !d.free && /^apt:/.test(d.id || "") && d.floorY > 2 && d.floorY < 4.6);
    if (doors.length < 3) continue;
    doors.sort((a, c) => (a.id < c.id ? -1 : 1));
    // stand in the corridor of that floor (the corridor runs the middle of the plate) and let the floor fit out
    const d0 = doors[0];
    const nx = d0.runX ? 0 : 1, nz = d0.runX ? 1 : 0;
    const sgn = Math.sign((b.ox - d0.x) * nx + (b.oz - d0.z) * nz) || 1;
    P.pos.set(d0.x + nx * sgn * 0.85, d0.floorY + 0.04, d0.z + nz * sgn * 0.85);
    // the fit-out builds the floor, the tenants come home: up to 40 s
    const find = () => {
      const homes = CBZ.fitoutTenants ? CBZ.fitoutTenants() : [];
      for (const t of homes) {
        const h = t._home; if (!h || Math.abs(h.y - d0.floorY) > 0.6 || S.used.has(h.id)) continue;
        if (!!(t.armed || t._beltGun) !== !!sub.armed) continue;
        const d = doors.find((q) => q.id === h.id);
        if (d) return { d, t };
      }
      return null;
    };
    let hit = null;
    for (let k = 0; k < 40 && !hit; k++) { step(30); hit = find(); if (!CBZ.fitoutTenants && k >= 14) break; }
    const live = tenantsOn(b, d0.floorY);
    if (CBZ.fitoutTenants && !hit) continue;          // nobody of that kind on this floor: next block
    let door = hit ? hit.d : null, tenant = hit ? hit.t : null;
    if (!door) { door = doors.find((q) => !S.used.has(q.id)) || doors[0]; }
    pick = { lot, b, door, tenant, live, doors };
  }
  if (!pick) return { ok: false, err: "no apartment block with a floor of flats found" };
  const { b, door } = pick;
  S.used.add(door.id);
  facts.building = (pick.lot.building.name || "") + " @" + Math.round(b.ox) + "," + Math.round(b.oz);
  facts.flatsOnFloor = pick.doors.length;
  facts.tenantsOnFloor = pick.live.length;
  metrics.tenantsOnFloor = pick.live.length;

  // the corridor side of this door, and the way in
  const nx = door.runX ? 0 : 1, nz = door.runX ? 1 : 0;
  const sgn = Math.sign((b.ox - door.x) * nx + (b.oz - door.z) * nz) || 1;   // +sgn = corridor
  const inX = -nx * sgn, inZ = -nz * sgn;
  // THE KICK: what the third kick does (interior_programs.js unit-door-force)
  door.kicks = 3; door.forced = true; door._loudT = (CBZ.now || 0) / 1000;
  if (CBZ.cityUnitDoors && CBZ.cityUnitDoors.setOpen) CBZ.cityUnitDoors.setOpen(door, true);
  step(3);
  S.said.length = 0;
  // one step inside, facing in
  P.pos.set(door.x + inX * 1.15, door.floorY + 0.04, door.z + inZ * 1.15);
  P.yaw = Math.atan2(inX, inZ);
  if (CBZ.cam) { CBZ.cam.yaw = Math.atan2(-inX, -inZ); CBZ.cam.pitch = 0.1; }
  step(60);        // 2 s
  P.pos.set(door.x + inX * 1.15, door.floorY + 0.04, door.z + inZ * 1.15);
  const t = pick.tenant;
  if (t) {
    const e = t._ladder;
    facts.tenantArmed = !!(t.armed || t._beltGun);
    facts.state = t.state;
    facts.ladder = e ? (e.c && e.c.step) || e.act : (t.rage ? "fighting" : "none");
    facts.gunOut = !!(t.armed && !t._holstered && t._weaponProp && t._weaponProp.visible);
    facts.aiming = !!t.poseAimBack;
    metrics.threatened = (e || t.rage) ? 1 : 0;
    if (sub.armed) metrics.gunOut = facts.gunOut ? 1 : 0;
  } else {
    facts.tenant = "nobody home";
    metrics.threatened = 0;
    if (sub.armed) metrics.gunOut = 0;
  }
  const lines = S.said.filter((s) => t ? s.p === t : !!(s.p && s.p.pos && Math.hypot(s.p.pos.x - door.x, s.p.pos.z - door.z) < 12)).map((s) => "“" + s.text + "”");
  facts.said = lines.slice(-2).join(" ") || "(nothing)";

  // camera: in the doorway behind the player's shoulder, on the tenant (else into the flat)
  const look = t && t.pos ? { x: t.pos.x, y: t.pos.y + 1.2, z: t.pos.z } : { x: door.x + inX * 4, y: door.floorY + 1.1, z: door.z + inZ * 4 };
  const tx = door.runX ? 1 : 0, tz = door.runX ? 0 : 1;
  cam.position.set(door.x - inX * 0.05 + tx * 0.3, door.floorY + 1.72, door.z - inZ * 0.05 + tz * 0.3);
  cam.lookAt(look.x, look.y, look.z);
  cam.updateMatrixWorld(true);
  CBZ.stepSim(1 / 60);
  cam.position.set(door.x - inX * 0.05 + tx * 0.3, door.floorY + 1.72, door.z - inZ * 0.05 + tz * 0.3);
  cam.lookAt(look.x, look.y, look.z);
  cam.updateMatrixWorld(true);
  const canvas = CBZ.renderer && CBZ.renderer.domElement;
  for (const child of Array.from(document.body.children)) {
    if (child === canvas || (canvas && child.contains && child.contains(canvas)) || child.id === "__aptOverlay") continue;
    child.style.visibility = "hidden";
  }

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:18px;left:22px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = sub.label;
  q("name").style.cssText = "position:absolute;top:54px;left:22px;font-size:20px;font-weight:800;max-width:700px";
  q("focus").textContent = sub.focus;
  q("focus").style.cssText = "position:absolute;top:84px;left:24px;color:#d6e4ee;font-size:11.5px;max-width:640px;line-height:1.4;background:rgba(10,16,24,.58);padding:6px 10px;border-radius:6px";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}: ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:22px;top:20px;font:11.5px ui-monospace,Menlo,monospace;color:#9fe8c3;text-align:right;background:rgba(10,16,24,.75);padding:7px 11px;border-radius:7px;max-width:420px;line-height:1.4";
  q("said").textContent = facts.said;
  q("said").style.cssText = "position:absolute;left:50%;bottom:40px;transform:translateX(-50%);font-size:22px;font-weight:700;background:rgba(0,0,0,.55);padding:8px 16px;border-radius:8px";
  return { ok: true, metrics };
}

export default {
  id: "apartment-tenants",
  title: "Gang City: tenants at home, and the armed ones threaten you when you break in",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    tenantsOnFloor: { label: "Tenants home on the floor", better: "higher" },
    threatened: { label: "Tenant reacts to the break-in", better: "higher" },
    gunOut: { label: "Armed tenant draws", better: "higher" },
  },
  subjects,
  stage,
};
