// THE ISLAND BANK ROBBED AT GUNPOINT, played in the live page (The Isles).
// Body of an async view: runs once, leaves its verdict in window.__robbery,
// returns a camera on the strongroom door. Finds everything by use / role.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const step = async (n, each) => { for (let i = 0; i < n; i++) { if (each && each(i) === false) return i; CBZ.stepSim(1 / 30); if (i % 30 === 29) await wait(0); } return n; };
const R = window.__robbery || (window.__robbery = { log: [], pass: {} });
const log = (s) => { R.log.push(s); };
const I = CBZ.island, P = CBZ.player, g = CBZ.game;
const bank = I && I.buildings.filter((b) => b.use === "bank").sort((a, b) => (a.storeys || 0) - (b.storeys || 0))[0];
if (!bank) { R.err = "no bank on " + (I && I.arena && I.arena.id); return { pos: [0, 50, 0], look: [0, 0, 1] }; }
const yaw = bank.rotY || 0, nx = Math.round(Math.sin(yaw)), nz = Math.round(Math.cos(yaw)), tx = nz, tz = -nx;
const ld = bank.ld || bank.d, lw = bank.lw || bank.w;
const at = (depth, lat) => ({ x: bank.ox + lat * tx + (-ld / 2 + depth) * nx, z: bank.oz + lat * tz + (-ld / 2 + depth) * nz });
const fy = (bank.gy || 0) + ((bank.interior && bank.interior.fyOf) ? bank.interior.fyOf[0] : 0.1);
const vaultList = CBZ.cityVaults ? CBZ.cityVaults() : [];
const near = (p, r) => p && p.pos && Math.hypot(p.pos.x - bank.ox, p.pos.z - bank.oz) < r;
let v = vaultList.find((x) => Math.hypot(x.x - bank.ox, x.z - bank.oz) < Math.max(lw, ld));
if (!R.ran) {
  R.ran = true;
  R.island = I.arena && I.arena.id; R.bank = { x: +bank.ox.toFixed(1), z: +bank.oz.toFixed(1), name: bank.name };
  // late morning: the bank is open and its people are at their posts
  if (CBZ.dayPhase) CBZ.dayPhase(0.42);
  // across the street with your back to the bank first: the staff come to
  // their posts where nobody sees them (world/island_people.js), then in
  const street = at(-14, 0);
  P.pos.set(street.x, I.groundAt(street.x, street.z) + 0.2, street.z); P.vy = 0;
  if (CBZ.cam) CBZ.cam.yaw = Math.atan2(nx, nz);
  await step(240, () => { if (CBZ.cam) CBZ.cam.yaw = Math.atan2(nx, nz); });
  const hall = at(3.0, 0);
  P.pos.set(hall.x, fy + 0.2, hall.z); P.vy = 0;
  await step(60);
  v = v || (CBZ.cityVaults ? CBZ.cityVaults() : []).find((x) => Math.hypot(x.x - bank.ox, x.z - bank.oz) < Math.max(lw, ld));
  const staff = (CBZ.cityPeds || []).filter((p) => !p.dead && near(p, Math.max(lw, ld)) && (p._venueStaff === "bank" || (v && p._vaultStaff === v.id)));
  const keyOf = (p) => !!(v && CBZ.cityKeys && CBZ.cityKeys.pedHas && CBZ.cityKeys.pedHas(p, v.id));
  R.vault = v ? { id: v.id, open: v.open, holds: (CBZ.cityTill && CBZ.cityTill.holds && v.till) ? CBZ.cityTill.holds(v.till.src, { point: v.till.point || "vault" }).amount : null } : null;
  R.staff = staff.map((p) => ({ job: p.job, key: keyOf(p), vault: p._vaultStaff || null }));
  log("staff " + JSON.stringify(R.staff));
  R.pass.staffPosted = staff.length >= 2 && !!v;
  // a pistol, drawn
  if (CBZ.unlockWeapon) CBZ.unlockWeapon("sidearm", { select: true });
  g.cityHolstered = false; g.cityMeleeWeapon = null;
  await step(4);
  R.armed = !!(CBZ.cityHasGun && CBZ.cityHasGun());
  log("armed " + R.armed);
  // THE GUARDS: a drawn gun in the bank and they step up ("Drop the gun!")
  // and fire inside a few seconds (systems/brain.js security); a man who
  // means to hold up the staff has to deal with them (below)
  const guards = staff.filter((p) => p.armed && /guard/i.test(p.job || ""));
  const cash0 = g.cash || 0, wanted0 = g.wanted || 0;
  const aim = (p) => { const dx = p.pos.x - P.pos.x, dz = p.pos.z - P.pos.z; if (CBZ.cam) { CBZ.cam.yaw = Math.atan2(-dx, -dz); if (CBZ.cam.pitch != null) CBZ.cam.pitch = -0.05; } };
  // stand where you can see him from the public side and put the gun on him
  const standBy = (p, dist) => {
    const hx = hall.x, hz = hall.z, dx = hx - p.pos.x, dz = hz - p.pos.z, d = Math.hypot(dx, dz) || 1;
    const k = Math.min(dist, d);
    P.pos.set(p.pos.x + dx / d * k, fy + 0.2, p.pos.z + dz / d * k); P.vy = 0;
  };
  const rowsOn = (p) => {
    const IA = CBZ.interactions;
    const cand = IA && IA.currentCand ? IA.currentCand() : null;
    const on = !!(cand && cand.t === p);
    const rows = on && IA.wheelOf ? IA.wheelOf(cand) : [];
    return { cand: cand, on: on, rows: rows };
  };
  const fireRow = (p, id) => {
    const IA = CBZ.interactions, r = rowsOn(p);
    const row = r.rows.find((x) => x.opt && x.opt.id === id);
    if (!row) return { fired: false, on: r.on, labels: r.rows.map((x) => x.label) };
    return { fired: !!IA.fireOn(r.cand, row.opt), on: true, label: row.label };
  };
  const hold = async (p, n) => step(n, () => { aim(p); });
  // 1) A TELLER: no key; he says so and points at who has it
  const teller = staff.find((p) => /teller/i.test(p.job || ""));
  if (teller) {
    standBy(teller, 2.6); await hold(teller, 25);
    const f = fireRow(teller, "keep-vault");
    await hold(teller, 30);
    R.teller = { job: teller.job, key: keyOf(teller), row: f, pointsAt: teller._pointAt ? (teller._pointAt.job || "someone") : null, said: teller._lastSay || null };
    log("teller " + JSON.stringify(R.teller));
    R.pass.tellerRefuses = !!(f.fired && !v.open && !keyOf(teller));
    // 1b) his drawer: on an island it is the window's own card ("Clear the
    // drawer", world island-drawer), offered while he has his hands up
    const IA = CBZ.interactions, cur = IA && IA.current ? IA.current() : null;
    const cand = IA && IA.currentCand ? IA.currentCand() : null;
    const rows = cand && IA.wheelOf ? IA.wheelOf(cand) : [];
    const dRow = rows.find((x) => x.opt && /drawer/.test(String(x.opt.id || "")));
    R.drawer = { current: cur ? cur.kind : null, labels: rows.map((x) => x.label).slice(0, 8), fired: false };
    if (dRow) { R.drawer.fired = !!IA.fireOn(cand, dRow.opt); await hold(teller, 30); }
    R.drawer.cashGain = (g.cash || 0) - cash0;
    log("drawer " + JSON.stringify(R.drawer));
  }
  // 2) THE MAN WITH THE KEY
  const keyman = staff.find((p) => !p.dead && keyOf(p) && /manager/i.test(p.job || "")) || staff.find((p) => !p.dead && keyOf(p));
  R.keyman = keyman ? keyman.job : null;
  if (keyman && v) {
    standBy(keyman, 3.0); await hold(keyman, 10);
    // the guards go down (shot) with the gun back on the man with the key
    for (const gd of guards) { try { CBZ.cityKillPed(gd, { attacker: P }, "shot"); } catch (e) { log("kill threw " + e.message); } }
    R.guardsDown = guards.map((p) => p.job + (p.dead ? " down" : " standing"));
    await hold(keyman, 15);
    let f = fireRow(keyman, "keep-vault");
    R.keyRow = f;
    log("keyman row " + JSON.stringify(f));
    const trail = [];
    let t = 0;
    for (; t < 1800 && !v.open; t++) {
      aim(keyman);
      // stay within reach of him (the gun has to stay on him)
      if (Math.hypot(keyman.pos.x - P.pos.x, keyman.pos.z - P.pos.z) > 7) standBy(keyman, 4);
      CBZ.stepSim(1 / 30);
      if (t % 30 === 29) {
        await wait(0);
        const st = CBZ.cityKeeper && CBZ.cityKeeper.state ? CBZ.cityKeeper.state(keyman) : null;
        trail.push([t, st && st.mode, st && st.fear, +Math.hypot(keyman.pos.x - v.x, keyman.pos.z - v.z).toFixed(1)]);
        // still stalling and no longer asked: ask again, as a player would
        if (st && st.mode === "post" && !st.demand && t % 90 === 89) { f = fireRow(keyman, "keep-vault"); trail.push(["ask", f.fired]); }
      }
    }
    R.walk = trail.slice(-14);
    R.openedAfter = v.open ? +(t / 30).toFixed(1) : null;
    R.pass.vaultOpened = !!v.open;
    log("vault open " + v.open + " after " + R.openedAfter + " s");
    await step(60);
    const st2 = CBZ.cityKeeper && CBZ.cityKeeper.state ? CBZ.cityKeeper.state(keyman) : null;
    R.keymanAfter = st2;
  }
  // 3) THE MONEY: the duffels on the strongroom floor; gun away, pick one up
  const bags = CBZ.cashBags ? CBZ.cashBags.list().filter((b) => v && Math.hypot(b.x - v.rx, b.z - v.rz) < 6) : [];
  R.bags = bags.map((b) => b.amount | 0);
  if (bags.length) {
    g.cityHolstered = true;
    const b = bags[0];
    P.pos.set(b.x, fy + 0.2, b.z + 0.6); P.vy = 0;
    await step(20);
    let picked = false;
    try { picked = !!CBZ.cashBags.pickup(b); } catch (e) { R.pickErr = String(e && e.message || e); }
    await step(20);
    const c = CBZ.cashBags.carried();
    R.carried = c ? c.amount | 0 : 0;
    R.pass.moneyTaken = !!(picked || c) && R.carried > 0;
  }
  R.player = { dead: !!P.dead, hp: P.hp != null ? Math.round(P.hp) : null };
  R.wanted = { before: wanted0, after: g.wanted || 0 };
  R.alarm = !!(CBZ.cityPanicAt && CBZ.cityPanicAt(bank.ox, bank.oz) > 0);
  log("wanted " + JSON.stringify(R.wanted));
}
// the camera: in the cash room, looking through the strongroom door
v = v || (CBZ.cityVaults ? CBZ.cityVaults() : []).find((x) => Math.hypot(x.x - bank.ox, x.z - bank.oz) < Math.max(lw, ld));
if (!v) return { pos: [bank.ox, fy + 30, bank.oz + 1], look: [bank.ox, fy, bank.oz], clipY: fy + 2.4 };
const dx = v.rx - v.x, dz = v.rz - v.z, d = Math.hypot(dx, dz) || 1;
const ex = v.x - dx / d * 2.3, ez = v.z - dz / d * 2.3;
return { pos: [ex + (-dz / d) * 0.4, fy + 1.7, ez + (dx / d) * 0.4], look: [v.rx, fy + 0.8, v.rz], fov: 74,
  stand: [P.pos.x, P.pos.y, P.pos.z], steps: 2, showPlayer: false };
