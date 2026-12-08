/* CASH REGISTERS & VAULT CASH BAGS — before/after verification preset for Gang City.
   Photographically & behaviorally verifies all 5 fixes side-by-side:
   1. Cash Register: Real opening cash drawer stocked with green US dollar bills,
      currency bands, spring clips, and coins + real cash balances across all shop
      kinds (guns, eyewear, transit, daytime bars, food, gas, etc.).
   2. Bank Vault Cash Duffels: Sculpted realistic 3D holdall bags resting flush on
      the vault floor slab clear of shelves & cash cart (was 3-sphere caterpillar
      sunk 15 cm into terrain y=0).
   3. Picking Up Vault Cash Bags While Armed: Standing inside the open vault with
      a drawn Pistol, pressing pickup auto-holsters the firearm and shoulders the
      duffel (BEFORE: permanently refused because isAimingWeapon() was always true
      while armed!).
   4. Bank Cash Room Counting Table Bags: Live pickupable sculpted canvas bank
      treasury sacks on the counting table lower shelf right outside the vault door
      (BEFORE: static low-poly baked spheres, not pickupable).
   5. Daylight Close-Up Studio Comparison: Duffel holdall, dye-stained duffel, and
      tied canvas bank treasury sack up close in daylight. */

const subjects = [
  {
    id: "register-cash-drawer",
    label: "1. Cash Register: Real Cash Drawer Filled With Bills & Coins",
    focus: "BEFORE: flat closed grey box with zero visible cash; guns/eyewear/transit/daytime bars return $0. AFTER: sliding steel cash drawer pops open revealing 5 US-dollar stacks, spring clips & coin cups, live [E] Take $... prompt, and 100% of cash-register shops hold real cash.",
    shot: "register-cash-drawer",
  },
  {
    id: "vault-duffel-closeup",
    label: "2. Bank Vault Cash Duffels: Realistic Model & Flush Floor Placement",
    focus: "BEFORE: low-poly 3-sphere caterpillar with blocky rectangular handles sunk 15 cm into the vault floor (terrain y=0). AFTER: sculpted canvas holdall with folds, leather-wrapped curved handles, straps, brass hardware, and packed dollar stacks seated flush on the slab clear of shelves & cart.",
    shot: "vault-duffel-closeup",
  },
  {
    id: "vault-bag-pickup-armed",
    label: "3. Picking Up Vault Bag While Armed (Auto-Holster + Shoulder Carry)",
    focus: "Player enters open vault holding a drawn Pistol, faces a duffel bag, and picks it up. BEFORE: isAimingWeapon() is always true whenever armed, permanently blocking pickup (carried=null). AFTER: auto-holsters pistol, shoulders the duffel cleanly, and shows On your shoulder card.",
    shot: "vault-bag-pickup-armed",
  },
  {
    id: "cashroom-sacks-pickupable",
    label: "4. Bank Cash Room Counting Table: Realistic Pickupable Treasury Sacks",
    focus: "Right outside the vault door under the counting table. BEFORE: 3 static low-poly baked spheres (not in CBZ.cashBags, zero pickup prompt). AFTER: 3 realistic sculpted canvas bank treasury sacks (pleated neck, navy bands, hemp cord, lead seal, manifest tag) that are live & pickupable.",
    shot: "cashroom-sacks-pickupable",
  },
  {
    id: "studio-bag-comparison",
    label: "5. Daylight Close-Up: Holdall Duffel, Dye-Stained Duffel & Treasury Sack",
    focus: "Macro daylight inspection of the bag 3D assets side-by-side: olive holdall duffel, crimson dye-stained duffel, and tied cotton-duck bank treasury sack.",
    shot: "studio-bag-comparison",
  },
];

async function stageAll(input) {
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return { ok: false, missing: "CBZ/THREE" };
  const THREE = window.THREE;
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const until = async (test, budgetMs, stepMs) => {
    const end = Date.now() + budgetMs;
    while (Date.now() < end) {
      try { if (test()) return true; } catch (_) {}
      await wait(stepMs || 250);
    }
    return false;
  };

  let S = window.__regVaultSeq;
  if (!S) {
    const booted = await until(
      () => CBZ.game && CBZ.stepSim && document.getElementById("playBtn"),
      300000
    );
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
    if (CBZ.setFPS) CBZ.setFPS(false);
    window.requestAnimationFrame = function () { return 0; };
    if (CBZ.dayPhase) CBZ.dayPhase(0.36);       // bright late-morning sun
    if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol");
    if (CBZ.cityAddAmmo) CBZ.cityAddAmmo(60);
    for (let i = 0; i < 45; i++) CBZ.stepSim(1 / 30);
    await wait(250);

    const overlay = document.createElement("div");
    overlay.id = "__regVaultOverlay";
    overlay.style.cssText = "position:fixed;inset:0;pointer-events:none;color:#f4f8fb;text-shadow:0 2px 9px #000;z-index:2147483647;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif";
    overlay.innerHTML = "<div data-side></div><div data-name></div><div data-focus></div><div data-facts></div>";
    document.body.appendChild(overlay);
    S = window.__regVaultSeq = { overlay, vaultOpened: false, studioMeshes: [], bankLot: null, shopLot: null };
  }

  const g = CBZ.game;
  const P = CBZ.player;
  const A = CBZ.city.arena;

  function cleanStudio() {
    for (const m of S.studioMeshes) if (m && m.parent) m.parent.remove(m);
    S.studioMeshes.length = 0;
  }
  function clearCarry() {
    if (CBZ.cashBags && CBZ.cashBags.carried && CBZ.cashBags.carried()) {
      try { CBZ.cashBags.drop(); } catch (_) {}
    }
  }
  function setPlayerVis(vis) {
    if (P && P.group) P.group.visible = vis;
    if (CBZ.playerChar && CBZ.playerChar.group) CBZ.playerChar.group.visible = vis;
  }
  function resetPlayerFlags() {
    g.wanted = 0; g.cityHeat = 0; CBZ.cityMenuOpen = false;
    if (P) { P.dead = false; P.hp = P.maxHp || 100; P.driving = false; P._aircraft = null; }
    setPlayerVis(true);
  }
  function equipGun(on) {
    if (on) {
      if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon("Pistol");
      if (CBZ.cityAddAmmo) CBZ.cityAddAmmo(60);
      g.cityMeleeWeapon = null;
      g.cityHolstered = false;
      if (P) P.holstered = false;
    } else {
      g.cityMeleeWeapon = null;
      g.cityHolstered = true;
      if (P) P.holstered = true;
    }
  }
  function placePlayer(x, y, z, yaw, pitch) {
    P.pos.set(x, y, z);
    if (P.vel) P.vel.set(0, 0, 0);
    P.yaw = yaw;
    if (CBZ.cam) { CBZ.cam.yaw = yaw; CBZ.cam.pitch = pitch != null ? pitch : 0.22; }
    if (P.group) { P.group.position.copy(P.pos); P.group.rotation.y = yaw; }
  }
  function step(n) {
    for (let i = 0; i < (n || 20); i++) {
      if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
      CBZ.stepSim(1 / 30);
    }
  }
  function readCard() {
    const el = document.getElementById("interact");
    if (!el || el.style.display === "none" || !el.classList.contains("show")) {
      return { visible: false, title: "", opts: [] };
    }
    const nameEl = el.querySelector("#iname, .iname, .ihead");
    const opts = Array.from(el.querySelectorAll(".iopt")).map((n) => ({
      key: (n.querySelector(".ikey") && n.querySelector(".ikey").textContent.trim()) || "",
      label: (n.querySelector(".ilab") && n.querySelector(".ilab").textContent.trim()) || n.textContent.trim(),
    }));
    return { visible: true, title: nameEl ? nameEl.textContent.trim() : "", opts };
  }
  function keepInteractHudOnly() {
    const canvas = CBZ.renderer && CBZ.renderer.domElement;
    const inter = document.getElementById("interact");
    for (const child of Array.from(document.body.children)) {
      if (child === canvas || (canvas && child.contains && child.contains(canvas))) continue;
      if (child.id === "__regVaultOverlay") continue;
      if (child === inter || (inter && child.contains && child.contains(inter))) {
        child.style.visibility = "";
        continue;
      }
      child.style.visibility = "hidden";
    }
    if (inter) { inter.style.visibility = "visible"; inter.style.zIndex = "2147483646"; }
  }
  function findBankLot() {
    if (S.bankLot && S.bankLot.building) return S.bankLot;
    const all = (A.shopLots || []).concat(A.lots || []);
    let best = null;
    for (const l of all) {
      if (!l || !l.building || l.demolished) continue;
      if (l.kind === "bank" || (l.building.shop && l.building.shop.kind === "bank")) {
        if (l._bankPlan && l._bankPlan.full && l._vaultRoom) { best = l; break; }
        if (!best && l._vaultRoom) best = l;
      }
    }
    S.bankLot = best;
    return best;
  }
  function findRegisterShop() {
    if (S.shopLot && S.shopLot.building) return S.shopLot;
    const lots = A.shopLots || [];
    // Prefer a classic countertop POS shop (food/pharmacy/hardware/electronics) so the
    // countertop cash register & opening drawer sit cleanly in frame at eye level.
    const pref = ["food", "pharmacy", "hardware", "electronics", "bar", "gas"];
    for (const k of pref) {
      for (const l of lots) {
        if (!l || !l.building || l.demolished || l.kind !== k) continue;
        if (l.building.vendorSpot && !l.building.shopPlan) { S.shopLot = l; return l; }
      }
    }
    for (const l of lots) {
      if (l && l.building && !l.demolished && l.building.vendorSpot && l.kind !== "bank") { S.shopLot = l; return l; }
    }
    return null;
  }
  async function ensureVaultOpen() {
    const bank = findBankLot();
    if (!bank || !bank._vaultRoom) return null;
    const v = bank._vaultRoom;
    const b = bank.building;
    const fy = (b.floorTops && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
    // Stand in bank hall/cash room first so bank.js ensure() + buildDisplays() + fitout run
    placePlayer(v.x - v.inx * 1.4, fy + 0.02, v.z - v.inz * 1.4, Math.atan2(-v.inx, -v.inz), 0.12);
    step(35);
    await wait(350);
    step(15);
    if (!v.open) {
      if (CBZ.cityKeys && CBZ.cityKeys.grant) CBZ.cityKeys.grant(v.id, "Vault Key");
      if (CBZ.cityVaultTry) CBZ.cityVaultTry(v);
      step(45); // let door swing open cleanly
      S.vaultOpened = true;
    }
    // Move vault guard / staff out of the camera line inside the cash room
    for (const p of (CBZ.cityPeds || [])) {
      if (!p || !p.pos || p.dead) continue;
      if (Math.hypot(p.pos.x - v.x, p.pos.z - v.z) < 8) {
        p.pos.set(bank.cx + 18, 0, bank.cz + 18);
        if (p.group) p.group.position.copy(p.pos);
      }
    }
    return { bank, v, b, fy };
  }

  const subject = input.subject;
  cleanStudio();
  resetPlayerFlags();
  const facts = {};
  const metrics = {};
  let camOverride = null;   // { pos:[x,y,z], look:[x,y,z], fov? }

  // =========================================================================
  // 1. CASH REGISTER: REAL CASH + OPENING DRAWER WITH BILLS & COINS
  // =========================================================================
  if (subject.id === "register-cash-drawer") {
    clearCarry();
    equipGun(false);
    // Audit all cash-register shops across the city
    const auditKinds = ["food", "gas", "guns", "eyewear", "bar", "pharmacy", "hardware", "clothing", "jewelry", "pawn", "electronics", "barber", "gym", "drugs", "casino", "transit"];
    let totalRegs = 0, fundedRegs = 0, gunsCash = 0, barCash = 0;
    for (const l of (A.shopLots || [])) {
      if (!l || l.demolished || auditKinds.indexOf(l.kind) < 0) continue;
      totalRegs++;
      const amt = (CBZ.cityTill && CBZ.cityTill.holds) ? (CBZ.cityTill.holds(l, { point: "register" }).amount || 0) : 0;
      if (amt > 0) fundedRegs++;
      if (l.kind === "guns" && amt > gunsCash) gunsCash = amt;
      if (l.kind === "bar" && amt > barCash) barCash = amt;
    }

    const lot = findRegisterShop();
    const b = lot.building;
    const fy = (b.floorTops && b.floorTops[0] != null) ? b.floorTops[0] : 0.14;
    const vs = b.vendorSpot;
    // Move shop clerk and any nearby counter NPCs (cooks/waiters) out of frame so
    // the camera sees the register cleanly & card shows the register's [E] Take prompt.
    for (const p of (CBZ.cityPeds || [])) {
      if (!p || !p.pos || p.dead) continue;
      if (Math.hypot(p.pos.x - vs.x, p.pos.z - vs.z) < 7) {
        p.pos.set(lot.cx + 25, 0, lot.cz + 25);
        if (p.group) p.group.position.copy(p.pos);
      }
    }
    placePlayer(vs.x, fy + 0.02, vs.z, vs.face || 0, 0.2);
    step(25);
    await wait(450);       // allow wall-clock register proximity scan & walk-in fitout
    step(20);

    // Determine exact register faceplate location & outward slide vector
    let rx, ry, rz, ox, oz;
    const reg = CBZ.cityRegisters && CBZ.cityRegisters.forLot ? CBZ.cityRegisters.forLot(lot) : null;
    if (reg) {
      rx = reg.x; ry = reg.y; rz = reg.z; ox = reg.outX; oz = reg.outZ;
      CBZ.cityRegisters.pop(reg, false);
      step(35);            // spring drawer wide open!
    } else {
      // BEFORE build: derive exact same countertop POS location from buildings.js layout
      const door = b.door || { nx: 0, nz: 1 };
      const inx = door.nx, inz = door.nz, tx = -inz, tz = inx;
      const along = Math.abs(inx) > 0.5;
      const halfIn = (along ? b.w : b.d) / 2;
      const lx = inx * (-halfIn + (2 * halfIn - 2.8)) + tx * (-0.7);
      const lz = inz * (-halfIn + (2 * halfIn - 2.8)) + tz * (-0.7);
      rx = (b.ox != null ? b.ox : lot.cx) + lx + inx * 0.20;
      ry = 1.29;
      rz = (b.oz != null ? b.oz : lot.cz) + lz + inz * 0.20;
      ox = inx; oz = inz;
    }

    // Stand player right behind the register facing it so the live interaction card pops up
    const px = rx + ox * 0.78, pz = rz + oz * 0.78;
    const pYaw = Math.atan2(-(rx - px), -(rz - pz));
    placePlayer(px, fy + 0.02, pz, pYaw, 0.35);
    step(15);
    const card = readCard();

    // Test taking cash from a second register (or verifying balance) without emptying the photographed drawer
    const regAmt = (CBZ.cityTill && CBZ.cityTill.holds) ? (CBZ.cityTill.holds(lot, { point: "register" }).amount || 0) : 0;
    const hasDrawerMesh = !!(reg && reg.mesh && reg.cashGroup && reg.cashGroup.visible && reg.slide > 0.8);

    // Macro close-up camera angled above the open cash drawer looking into the 5 bill slots + coin cups
    const sideX = -oz, sideZ = ox;
    camOverride = {
      pos: [rx + ox * 0.62 + sideX * 0.30, ry + 0.44, rz + oz * 0.62 + sideZ * 0.30],
      look: [rx + ox * 0.06, ry - 0.01, rz + oz * 0.06],
      fov: 46,
    };
    // Hide player body during macro close-up so it never occludes the register drawer
    setPlayerVis(false);

    facts.shop = (b.name || lot.kind) + " ($" + regAmt + ")";
    facts.fundedShops = fundedRegs + "/" + totalRegs;
    facts.gunsRegister = "$" + gunsCash;
    facts.barDayRegister = "$" + barCash;
    facts.drawerOpenWithBills = hasDrawerMesh ? "YES" : "NO";
    facts.card = card.opts.map((o) => `[${o.key}] ${o.label}`).join(", ") || "(none)";

    metrics.fundedRegisterPct = totalRegs > 0 ? Math.round((fundedRegs / totalRegs) * 100) : 0;
    metrics.gunsRegisterCash = gunsCash;
    metrics.barDayRegisterCash = barCash;
    metrics.drawerVisualOpenWithCash = hasDrawerMesh ? 1 : 0;

  // =========================================================================
  // 2. BANK VAULT FLOOR DUFFELS: REALISM & FLUSH FLOOR GROUNDING
  // =========================================================================
  } else if (subject.id === "vault-duffel-closeup") {
    clearCarry();
    equipGun(false);
    setPlayerVis(false);
    const info = await ensureVaultOpen();
    const { v, b, fy } = info;
    const bags = (v.bags || []).filter((bg) => bg && !bg.dead && !bg.carried);
    const bag0 = bags[0] || (CBZ.cashBags && CBZ.cashBags.list ? CBZ.cashBags.list().find((bg) => bg.src === v.id) : null);
    const slabY = v.y + 0.012;
    const minBagY = bags.length ? Math.min(...bags.map((bg) => bg.y)) : 0;
    const sunkCm = Math.max(0, Math.round((slabY - minBagY) * 100));

    if (bag0) {
      const tx = -v.inz, tz = v.inx;
      camOverride = {
        pos: [bag0.x - v.inx * 0.95 + tx * 0.65, bag0.y + 0.72, bag0.z - v.inz * 0.95 + tz * 0.65],
        look: [bag0.x, bag0.y + 0.16, bag0.z],
        fov: 44,
      };
    } else {
      camOverride = {
        pos: [v.rx - v.inx * 1.3, v.y + 1.0, v.rz - v.inz * 1.3],
        look: [v.rx, v.y + 0.2, v.rz],
        fov: 50,
      };
    }

    facts.vaultBags = bags.length;
    facts.bagY = minBagY.toFixed(3) + "m (slab " + slabY.toFixed(3) + "m)";
    facts.sunkCm = sunkCm + "cm";
    metrics.vaultBagCount = bags.length;
    metrics.vaultBagSunkCm = sunkCm;

  // =========================================================================
  // 3. VAULT BAG PICKUP WHILE ARMED (THE KILLER GAMEPLAY BUG)
  // =========================================================================
  } else if (subject.id === "vault-bag-pickup-armed") {
    clearCarry();
    setPlayerVis(true);
    const info = await ensureVaultOpen();
    const { v, fy } = info;
    const bags = (v.bags || []).filter((bg) => bg && !bg.dead && !bg.carried);
    const targetBag = bags[0] || (CBZ.cashBags && CBZ.cashBags.list ? CBZ.cashBags.list().find((bg) => bg.src === v.id) : null);
    equipGun(true);        // Draw Pistol — typical bank heist state!
    const px = targetBag.x - v.inx * 0.85, pz = targetBag.z - v.inz * 0.85;
    const yawToBag = Math.atan2(-(targetBag.x - px), -(targetBag.z - pz));
    placePlayer(px, v.y + 0.02, pz, yawToBag, 0.25);
    step(15);

    const cardBeforePick = readCard();
    const sawPickupPrompt = cardBeforePick.opts.some((o) => /Pick up/i.test(o.label));
    // Attempt to pick up the vault bag while holding the drawn Pistol!
    const pickRet = CBZ.cashBags && CBZ.cashBags.pickup ? !!CBZ.cashBags.pickup(targetBag) : false;
    step(28);              // Run pickup reach + shoulder mount + multiple onUpdate ticks!
    const carriedAfter = CBZ.cashBags && CBZ.cashBags.carried ? CBZ.cashBags.carried() : null;
    const cardAfterPick = readCard();

    // Frame player inside the vault showing the carried duffel on shoulder (AFTER) vs stuck empty-handed (BEFORE)
    const tx = -v.inz, tz = v.inx;
    camOverride = {
      pos: [P.pos.x - v.inx * 1.75 + tx * 1.15, v.y + 1.55, P.pos.z - v.inz * 1.75 + tz * 1.15],
      look: [P.pos.x + v.inx * 0.15, v.y + 1.05, P.pos.z + v.inz * 0.15],
      fov: 50,
    };

    facts.promptBeforePick = cardBeforePick.opts.map((o) => `[${o.key}] ${o.label}`).join(", ") || "(none)";
    facts.pickupReturned = pickRet ? "TRUE" : "FALSE";
    facts.carriedAfter28f = carriedAfter ? ("$" + (carriedAfter.amount | 0).toLocaleString()) : "NONE (BLOCKED!)";
    facts.cardAfter = cardAfterPick.opts.map((o) => `[${o.key}] ${o.label}`).join(", ") || "(none)";

    metrics.armedPromptShown = sawPickupPrompt ? 1 : 0;
    metrics.armedPickupSucceeded = carriedAfter ? 1 : 0;

  // =========================================================================
  // 4. BANK CASH ROOM COUNTING TABLE: PICKUPABLE CANVAS TREASURY SACKS
  // =========================================================================
  } else if (subject.id === "cashroom-sacks-pickupable") {
    clearCarry();
    equipGun(false);
    setPlayerVis(false);
    const info = await ensureVaultOpen();
    const { bank, v, b, fy } = info;
    const WP = bank._bankPlan;
    const a0 = WP.vU1 + 0.15, a1 = WP.u3 - 0.10, back = WP.D - WP.wt - 0.2;
    const tablePt = WP.W(back - 1.5, (a0 + a1) / 2);

    // Check live CBZ.cashBags spawned on the counting table shelf
    const liveSacks = (CBZ.cashBags && CBZ.cashBags.list ? CBZ.cashBags.list() : [])
      .filter((bg) => bg && !bg.dead && !bg.carried && Math.hypot(bg.x - tablePt.x, bg.z - tablePt.z) < 2.2);

    // Move any nearby staff/guards in the cash room out of the camera sightline
    for (const p of (CBZ.cityPeds || [])) {
      if (!p || !p.pos || p.dead) continue;
      if (Math.hypot(p.pos.x - tablePt.x, p.pos.z - tablePt.z) < 6) {
        p.pos.set(bank.cx + 22, 0, bank.cz + 22);
        if (p.group) p.group.position.copy(p.pos);
      }
    }
    // Stand player right in front of the counting table looking at the sacks underneath
    const standX = tablePt.x - WP.inx * 1.05, standZ = tablePt.z - WP.inz * 1.05;
    const yawToTable = Math.atan2(-(tablePt.x - standX), -(tablePt.z - standZ));
    placePlayer(standX, fy + 0.02, standZ, yawToTable, 0.35);
    step(15);
    setPlayerVis(false);
    const card = readCard();
    const canPickSack = card.opts.some((o) => /Pick up/i.test(o.label));

    const tx = -WP.inz, tz = WP.inx;
    camOverride = {
      pos: [tablePt.x - WP.inx * 1.45 + tx * 0.45, fy + 0.72, tablePt.z - WP.inz * 1.45 + tz * 0.45],
      look: [tablePt.x, fy + 0.42, tablePt.z],
      fov: 46,
    };

    facts.liveCashRoomSacks = liveSacks.length;
    facts.sackPrompt = card.opts.map((o) => `[${o.key}] ${o.label}`).join(", ") || "(none)";
    metrics.cashRoomLiveSacks = liveSacks.length;
    metrics.cashRoomSackPrompt = canPickSack ? 1 : 0;

  // =========================================================================
  // 5. DAYLIGHT STUDIO CLOSE-UP: ALL 3 CASH BAG MODELS
  // =========================================================================
  } else if (subject.id === "studio-bag-comparison") {
    clearCarry();
    equipGun(false);
    setPlayerVis(false);
    // Clear flat daylight road spot
    const rp = A.randomRoadPoint ? A.randomRoadPoint() : { x: 0, z: 0 };
    const sx = rp.x, sz = rp.z;
    const sy = CBZ.floorAt ? CBZ.floorAt(sx, sz) : 0;
    placePlayer(sx, sy, sz + 3.5, 0, 0.2);
    step(10);

    const root = (A && A.root) || CBZ.scene;
    const mk = CBZ.itemAssetBaked || (CBZ.itemAsset && function (_k, n, r, o) { return CBZ.itemAsset(n, r, o); });
    if (mk && root) {
      // Left: standard vault cash duffel (olive)
      const m1 = mk(null, null, null, { kind: "moneybag", canvas: 0x2f3a2c, flash: 0x5b8bff });
      if (m1) { m1.position.set(sx - 0.56, sy, sz); m1.rotation.y = 0.45; root.add(m1); S.studioMeshes.push(m1); }
      // Center: dye-stained cash duffel (crimson burst)
      const m2 = mk(null, null, null, { kind: "moneybag", canvas: 0x7a2a26, dyed: true, flash: 0xc9a227 });
      if (m2) { m2.position.set(sx + 0.02, sy, sz - 0.06); m2.rotation.y = -0.35; root.add(m2); S.studioMeshes.push(m2); }
      // Right: bank treasury canvas sack (falls back to moneybag on BEFORE where banksack didn't exist)
      let m3 = null;
      try { m3 = mk(null, null, null, { kind: "banksack", canvas: 0xc6b48c }); } catch (_) {}
      if (!m3) m3 = mk(null, null, null, { kind: "moneybag", state: "closed", canvas: 0xc6b48c });
      if (m3) { m3.position.set(sx + 0.58, sy, sz + 0.04); m3.rotation.y = 0.25; root.add(m3); S.studioMeshes.push(m3); }
    }
    camOverride = {
      pos: [sx + 0.04, sy + 0.86, sz + 1.48],
      look: [sx + 0.02, sy + 0.20, sz],
      fov: 40,
    };
    facts.models = "Left: Vault Duffel · Center: Dye-Stained Duffel · Right: Bank Treasury Sack";
  }

  const camera = CBZ.camera;
  if (typeof CBZ.skySync === "function") CBZ.skySync();
  keepInteractHudOnly();
  if (CBZ.interactions && CBZ.interactions.refresh) CBZ.interactions.refresh();
  CBZ.stepSim(1 / 60);
  if (camOverride) {
    if (CBZ.viewScopeRestore) CBZ.viewScopeRestore();
    if (camOverride.fov && camera.fov !== camOverride.fov) { camera.fov = camOverride.fov; camera.updateProjectionMatrix(); }
    camera.position.set(camOverride.pos[0], camOverride.pos[1], camOverride.pos[2]);
    camera.lookAt(camOverride.look[0], camOverride.look[1], camOverride.look[2]);
  }
  camera.updateMatrixWorld(true);
  if (CBZ.renderer.info && CBZ.renderer.info.reset) CBZ.renderer.info.reset();
  CBZ.renderer.render(CBZ.scene, camera);
  setPlayerVis(true);

  const before = input.side === "before";
  const q = (n) => S.overlay.querySelector(`[data-${n}]`);
  q("side").textContent = before ? input.beforeLabel : input.afterLabel;
  q("side").style.cssText = `position:absolute;top:22px;left:26px;padding:7px 11px;border-radius:7px;background:${before ? "#c94c4c" : "#218b60"};font-size:12px;font-weight:900;letter-spacing:.12em`;
  q("name").textContent = subject.label;
  q("name").style.cssText = "position:absolute;top:60px;left:26px;font-size:21px;font-weight:800;letter-spacing:-.02em;max-width:680px";
  q("focus").textContent = subject.focus;
  q("focus").style.cssText = "position:absolute;top:92px;left:28px;color:#d6e4ee;font-size:12px;font-weight:550;max-width:650px;line-height:1.45;background:rgba(10,16,24,.60);padding:6px 10px;border-radius:6px";
  q("facts").textContent = Object.entries(facts).map(([k, v]) => `${k}: ${v}`).join(" · ");
  q("facts").style.cssText = "position:absolute;right:24px;top:24px;font:12px ui-monospace,SFMono-Regular,Menlo,monospace;color:#9fe8c3;text-align:right;background:rgba(10,16,24,.76);padding:8px 12px;border-radius:7px;max-width:450px;line-height:1.4";

  return { ok: true, cam: [camera.position.x, camera.position.y, camera.position.z].map((v) => +v.toFixed(1)), metrics };
}

export default {
  id: "register-vault-cash-fix",
  title: "Gang City: Cash Registers With Real Cash & Realistic Pickupable Vault Bags",
  description: "Adds real cash floats and animated 3D opening cash drawers stocked with US dollar bills & coins to cash registers, fixes armed vault bag pickup and floor grounding, makes bank cash-room sacks pickupable, and overhauls money bag 3D realism.",
  defaultBefore: "local",
  beforeLabel: "BEFORE",
  afterLabel: "AFTER",
  viewport: { width: 1180, height: 700 },
  readyExpression: "window.THREE && window.CBZ && CBZ.CONFIG",
  urlParams: { seed: 90210 },
  stageTimeoutMs: 600000,
  metrics: {
    fundedRegisterPct: { label: "Cash-register shops holding >$0 cash (%)", better: "higher" },
    gunsRegisterCash: { label: "Gun store cash register ($)", better: "higher" },
    barDayRegisterCash: { label: "Bar daytime register float ($)", better: "higher" },
    drawerVisualOpenWithCash: { label: "Register physical cash drawer open w/ bills", better: "higher" },
    vaultBagCount: { label: "Vault floor cash bags spawned", better: "higher" },
    vaultBagSunkCm: { label: "Vault bag floor sink depth (cm)", better: "lower" },
    armedPromptShown: { label: "Armed vault bag Pick up prompt shown", better: "higher" },
    armedPickupSucceeded: { label: "Armed vault bag pickup succeeded (carried)", better: "higher" },
    cashRoomLiveSacks: { label: "Bank cash-room live pickupable sacks", better: "higher" },
    cashRoomSackPrompt: { label: "Bank cash-room sack Pick up prompt shown", better: "higher" },
  },
  subjects,
  stage: stageAll,
};
