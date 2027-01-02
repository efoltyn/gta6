/* ============================================================
   city/inventory.js — THE THINGS YOU DROP, STASH AND CARRY OUT.

   There is no inventory screen. What you carry is the one bar
   (systems/inventory.js #hotbar: the guns, the blade, the phone, the keys)
   and what is in your hands; what you own is where you left it. This file
   is the physical half of that:

     DROPS    CBZ.cityDropItem: a thing on the ground is a real prop you
              walk up to and pick up (a gun, a blade, a stack, cash).
     CORPSES  what a dead man was carrying lies by him as props.
     DEATH    an armed death costs the gun in your hand: it hits the
              pavement as a pickup (wraps CBZ.cityKillPlayer).
     CHESTS   a box you buy and set down anywhere. Standing at it:
                Put in the <gun in your hands>      E, with a gun out
                Take the <last thing in>            E
                Take everything                     hold E
                Put in what you're carrying         product, valuables, materials
                Take the <thing>                    each thing, round the wheel (Q)
                Pick up the chest                   when it is empty
              and its card says what is inside. Saved in the world ledger
              (w.chests), rebuilt when the arena changes.
     BAGS     CBZ.cashBags: money over $25,000 is a duffel you carry.

   (2026-11-22: this file used to draw a 27-slot grid you rearranged with a
   mouse cursor, hosted by an [I] overlay in city/charpanel.js, and a second
   27-slot grid in an HTML panel for every chest. Both grids, their slot
   arrangement save, their stack caps and their stylesheet are deleted.)

   Feature flag: CBZ.CONFIG.INVENTORY_V2 (config.js, default true).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !CBZ.onUpdate || !window.THREE) return;
  const THREE = window.THREE;
  const g = CBZ.game;
  if (!g) return;

  function on() { return !CBZ.CONFIG || CBZ.CONFIG.INVENTORY_V2 !== false; }
  function econ() { return CBZ.cityEcon || null; }
  function items() { const e = econ(); return (e && e.ITEMS) || {}; }
  function cityNow() { return g.mode === "city"; }
  function playing() { return g.state === "playing"; }
  function arena() { return (CBZ.city && CBZ.city.arena) || null; }
  function arenaRoot() { const a = arena(); return a ? a.root : null; }
  function floorY(x, z) { if (CBZ.floorAt) { try { return CBZ.floorAt(x, z) || 0; } catch (e) {} } return 0; }
  // THE SURFACE A DROPPED THING COMES TO REST ON. floorY is the terrain and
  // knows nothing about roofs, storeys or decks, so a wallet dropped on a
  // roof was drawn at the player's feet and a corpse's cash on the third floor
  // went to the street under it. CBZ.groundAt (systems/physics.js) is the
  // floor the player actually stands on — terrain, slabs, roofs, stairs —
  // asked from just above where the thing left the hand, so it lands on the
  // highest surface at or below that point (over a roof edge: the street).
  function restY(x, z, fromY) {
    if (CBZ.groundAt) {
      try {
        const y = CBZ.groundAt(x, z, fromY != null && isFinite(fromY) ? fromY + 0.4 : undefined);
        if (typeof y === "number" && isFinite(y)) return y;
      } catch (e) {}
    }
    return (fromY != null && isFinite(fromY)) ? fromY : floorY(x, z);
  }
  function note(m, s) { if (CBZ.city && CBZ.city.note) CBZ.city.note(m, s); }
  function sfx(n) { if (CBZ.sfx) { try { CBZ.sfx(n); } catch (e) {} } }
  if (CBZ.weaponPhysics && CBZ.weaponPhysics.adopt) CBZ.weaponPhysics.adopt("inventory-drops");

  // ============================================================
  //  CATALOG GLUE
  // ============================================================
  const CHEST_N = 27;                    // different things one chest holds
  const REACH = 2.2;                     // chest open reach
  const CHEST_COST = 250;

  // the "Chest" item itself — registered into the live catalog at runtime so
  // no shop/economy file needs an edit (ITEMS is exported by reference).
  function registerChestItem() {
    const IT = items();
    // `place:true` is what stops a carried chest being an inert box in the bag
    // — it is the field city/itemicons.js reads to give it the PLACE verb.
    if (IT && !IT.Chest) IT.Chest = { value: CHEST_COST, tag: "tool", place: true };
    else if (IT && IT.Chest && !IT.Chest.place) IT.Chest.place = true;
  }

  // engine weapon id -> city item name (economy.js ITEMS `gun` uses a couple of
  // legacy ids that differ from the engine's, so fix those up explicitly).
  const GUN_NAME_FIX = { sidearm: "Pistol", carbine: "Rifle", taser: "Taser", bazooka: "Rocket Launcher" };
  function gunName(id) {
    if (GUN_NAME_FIX[id]) return GUN_NAME_FIX[id];
    const IT = items();
    for (const name in IT) if (IT[name] && IT[name].gun === id) return name;
    return id;
  }

  // ============================================================
  //  WHAT A CHEST HOLDS: plain JSON entries (never a mesh / THREE ref)
  //    { kind:"item",   name, count }
  //    { kind:"weapon", id, name }             (a gun: weaponInventory truth)
  //    { kind:"weapon", melee:true, name }     (g.cityMeleeWeapon truth)
  // ============================================================

  // is the melee piece on your belt also a counted item in your pockets?
  function meleeShownAsItem() {
    const m = g.cityMeleeWeapon;
    return !!(m && econ() && econ().count(m) > 0);
  }

  // ============================================================
  //  TRUTH MUTATIONS — the only places a chest op touches the stores.
  // ============================================================
  function removeGunFromLoadout(id) {
    const wids = CBZ.weaponInventory; if (!wids) return;
    const at = wids.indexOf(id);
    if (at >= 0) wids.splice(at, 1);
    if (CBZ.currentWeaponId === id) {
      CBZ.currentWeaponId = wids[0] || null;
      if (CBZ.currentWeaponId && CBZ.onWeaponInventoryChanged) { try { CBZ.onWeaponInventoryChanged(CBZ.currentWeaponId, false); } catch (e) {} }
    }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }

  // move `count` of `entry` OUT of the player's truth (into a chest / the ground)
  function truthRemove(entry, count) {
    const E = econ(); if (!E) return false;
    if (entry.kind === "item") return E.take(entry.name, count || entry.count);
    if (entry.melee) { if (g.cityMeleeWeapon === entry.name) g.cityMeleeWeapon = null; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); return true; }
    removeGunFromLoadout(entry.id);
    return true;
  }
  // move `count` of `entry` INTO the player's truth
  function truthAdd(entry, count) {
    const E = econ(); if (!E) return false;
    if (entry.kind === "item") { E.add(entry.name, count || entry.count); return true; }
    if (entry.melee) {
      if (g.cityMeleeWeapon && g.cityMeleeWeapon !== entry.name) { note("Hands full, stash your " + g.cityMeleeWeapon + " first.", 1.8); return false; }
      g.cityMeleeWeapon = entry.name;
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      return true;
    }
    if (CBZ.unlockWeapon) CBZ.unlockWeapon(entry.id, { select: false });
    return true;
  }

  // ============================================================
  //  WORLD ITEM DROPS — CBZ.cityDropItem(x, z, payload)
  //  payload: { name, count } | { weaponId, ammo } | { melee } | { cash }
  //           (+ y?, ttl?)
  //  Kept SEPARATE from peds.js's CBZ.cityDrops so its weapon-only pickup
  //  loop never mishandles an item record. Shared geometry, pooled cmat.
  // ============================================================
  CBZ.cityItemDrops = CBZ.cityItemDrops || [];
  // Drops use recognizable, non-emissive props. No green cube, no light beam,
  // no spinning/bobbing pickup marker: the object on the pavement is the item.
  const DROP_GEO = new Map();
  const DROP_MAT = {};
  const cmat = CBZ.cmat || CBZ.mat || function (c) { return new THREE.MeshLambertMaterial({ color: c }); };
  function sharedMat(key, color) {
    if (!DROP_MAT[key]) {
      DROP_MAT[key] = new THREE.MeshLambertMaterial({ color: color });
      DROP_MAT[key]._shared = true;
    }
    return DROP_MAT[key];
  }
  function boxGeo(sx, sy, sz) {
    const key = "b|" + sx + "|" + sy + "|" + sz;
    let geo = DROP_GEO.get(key);
    if (!geo) { geo = new THREE.BoxGeometry(sx, sy, sz); geo._shared = true; DROP_GEO.set(key, geo); }
    return geo;
  }
  // (the cylinder helper this block used to carry went with the four models it
  // served — city/itemassets.js has its own, and it caches more shapes than a
  // drop path ever needed.)
  function propBox(parent, sx, sy, sz, mat, x, y, z, rx, ry, rz) {
    const m = new THREE.Mesh(boxGeo(sx, sy, sz), mat);
    m.position.set(x || 0, y || 0, z || 0); m.rotation.set(rx || 0, ry || 0, rz || 0);
    m.castShadow = true; parent.add(m); return m;
  }
  // what the degrade crate is painted with. The rest of this palette went to
  // city/itemassets.js with the models that used it.
  const PM = {
    case: sharedMat("case", 0x3a2719), trim: sharedMat("trim", 0x17191d),
    cloth: sharedMat("cloth", 0x354553), steel: sharedMat("steel", 0x929ba5),
  };

  // ---- THE THING ON THE PAVEMENT IS THE THING ------------------------------
  // OWNER (2026-07-28): "if it isn't an asset that can be shrunk, why is it a
  // thing that can be an icon? Make the asset then." Those assets live in
  // city/itemassets.js now, and it is the SAME registry city/itemicons.js
  // photographs for the slot — so a Boar Hide in your bag and a Boar Hide you
  // just threw on the ground are one model instead of two guesses.
  //
  // What that fixed here: every non-gun, non-cash drop in this game was a
  // BACKPACK. You dropped a hide, a fillet, a gold bar, a bottle of pills, and
  // a rucksack appeared on the kerb. The four models below MOVED into the
  // registry (byte-identical dimensions and palettes, so a saved chest is the
  // chest it always was); what is left here is the degrade, and it is
  // deliberately a plain crate — a fallback that looks like a real asset is how
  // you stop noticing the registry never loaded.
  function assetProp(name, row, kind, opts) {
    if (!CBZ.itemAssetPickup) return null;
    let o = null;
    if (kind || opts) { o = opts ? Object.assign({}, opts) : {}; if (kind) o.kind = kind; }
    let m = null;
    try { m = CBZ.itemAssetPickup(name || null, row || null, o); } catch (e) { m = null; }
    // itemAssetPickup seats its asset ON y=0, so the drop sites below must not
    // ALSO apply their old "lift a gun 18 cm off the deck" fudge — that fudge
    // existed because buildActorWeapon's origin is a hand, not a floor.
    if (m) m.userData._assetSeated = true;
    return m;
  }
  function crateDegrade(w, h, d, mat) {
    const g0 = new THREE.Group();
    propBox(g0, w, h, d, mat || PM.case, 0, h * 0.5, 0);
    propBox(g0, w * 1.02, h * 0.12, d * 1.02, PM.trim, 0, h * 0.5, 0);
    return g0;
  }
  function makeBriefcase() { return assetProp("Briefcase of Cash", null, "briefcase", null) || crateDegrade(0.44, 0.34, 0.11, PM.case); }
  // CASH ON THE GROUND IS CASH. A pocket's worth is a folded wad of notes,
  // a take is banded stacks in a heap, a fortune is a zipped duffel. It used
  // to be a BRIEFCASE for every amount — a dead man's $80 appeared beside
  // him as an attache case. Amounts are bucketed so the baked-geometry cache
  // holds a dozen variants, not one per dollar figure.
  function cashOpts(amt) {
    amt = Math.max(1, amt | 0);
    if (amt < 400) return { amount: amt >= 120 ? 200 : 100 };
    return { amount: Math.max(1, Math.min(10, Math.round(amt / 2000))) * 2000 };
  }
  function makeCash(amt) {
    amt = Math.max(0, amt | 0);
    if (amt >= 60000) {
      return assetProp(null, null, "moneybag", { state: "closed" }) || crateDegrade(0.34, 0.30, 0.72, PM.cloth);
    }
    return assetProp(null, null, "cashpile", cashOpts(amt)) || makeBriefcase();
  }
  function makeBackpack() {
    return assetProp(null, null, "backpack", null) || crateDegrade(0.56, 0.66, 0.28, PM.cloth);
  }
  function makeMelee(name) {
    return assetProp(name, null, "melee", null) || crateDegrade(0.16, 0.10, 0.90, PM.steel);
  }
  function makeWeapon(nameOrId) {
    // The registry's `gun` builder IS this function's old body — buildActorWeapon
    // unmounted from the hand and given the pistol's ground-visibility nudge —
    // so the drop and the icon photograph the same object by construction.
    const a = assetProp(nameOrId, { gun: nameOrId }, "gun", null);
    if (a) {
      // Keep the newer ground-weapon contract on the registry wrapper itself.
      // Physics, pickup QA and NPC-drop replacement inspect the drop root; the
      // authored child mesh carrying this id is not an equivalent public seam.
      a.userData.weaponId = String(nameOrId || "sidearm");
      return a;
    }
    let model = null;
    try { if (CBZ.buildActorWeapon) model = CBZ.buildActorWeapon(nameOrId); } catch (e) {}
    if (!model) {
      const g0 = new THREE.Group();
      propBox(g0, 0.18, 0.14, 0.72, PM.steel, 0, 0.13, -0.22);
      propBox(g0, 0.15, 0.32, 0.16, PM.trim, 0, -0.03, 0.12, -0.2, 0, 0);
      model = g0;
    } else {
      // buildActorWeapon returns a hand-mounted transform; the appearance
      // itself is already authored along the ground plane, so unmount it.
      model.position.set(0, 0, 0);
      model.rotation.set(0, 0, 0);
      // REAL-DIMENSION SIZING (weapons/weapon-scale.js): ground drops live in
      // world space, so the world scalar applies directly; the compact-class
      // READ boost covers the old "pistols are missed on pavement" 1.2 nudge,
      // which stays as the module-absent fallback.
      model.scale.setScalar(
        (CBZ.weaponWorldScale && CBZ.weaponWorldScale(model.userData.weaponId || nameOrId)) ||
        (model.userData && model.userData.weaponSlot === "pistol" ? 1.2 : 1.0)
      );
    }
    return model;
  }
  function makePhysicalDrop(payload) {
    let prop = null;
    if (payload.weaponId) prop = makeWeapon(payload.weaponId);
    else if (payload.melee) prop = makeMelee(payload.melee);
    else if (payload.cash != null) prop = makeCash(payload.cash);
    else if (payload.name) {
      // the item ITSELF, from the registry — the line that ends the backpacks.
      prop = assetProp(payload.name, items()[payload.name] || null, null, null);
    }
    if (!prop) {
      // the two names that always had a hand-picked container keep it, and a
      // catalog row the registry somehow could not build still gets a bag.
      if (/^(?:briefcase of cash|cash stack)$/i.test(payload.name || "")) prop = makeBriefcase();
      else if (/^wallet$/i.test(payload.name || "")) prop = assetProp(null, null, "wallet", null) || makeBackpack();
      else prop = makeBackpack();
    }
    prop.userData.transient = true;
    prop.userData._invPhysicalDrop = true;
    return prop;
  }

  CBZ.cityDropItem = function (x, z, payload) {
    payload = payload || {};
    let mesh = null;
    const root = arenaRoot();
    const y0 = restY(x, z, payload.y != null ? payload.y : null);
    const physicalGun = !!(payload.weaponId && CBZ.weaponPhysics &&
      CBZ.weaponPhysics.drop && (!CBZ.CONFIG || CBZ.CONFIG.WEAPON_GROUND_PHYSICS !== false));
    if (root) {
      mesh = makePhysicalDrop(payload);
      // A physical gun leaves hand/hip height and falls. Non-gun items retain
      // their old static placement until they gain an honest body contract.
      const lift = physicalGun ? 0.78 :
        (mesh.userData._assetSeated ? 0.004 : (payload.weaponId || payload.melee ? 0.18 : 0.03));   // seated assets rest ON the surface
      mesh.position.set(x, y0 + lift, z);
      mesh.rotation.y = (x * 7 + z * 13) % 6.28;
      root.add(mesh);
    }
    const rec = {
      x, z, y0, t: 0, ttl: payload.ttl != null ? payload.ttl : 120, mesh,
      name: payload.name || null, count: payload.count || 1,
      weaponId: payload.weaponId || null, ammo: payload.ammo != null ? payload.ammo : 30,
      melee: payload.melee || null, cash: Math.max(0, Math.round(payload.cash || 0)),
    };
    CBZ.cityItemDrops.push(rec);
    if (mesh && physicalGun) {
      const a = (x * 0.731 + z * 1.173) % (Math.PI * 2);
      rec._weaponBody = CBZ.weaponPhysics.drop(mesh, {
        record: rec, source: "inventory-drops",
        vx: Math.cos(a) * 0.7, vy: 1.15, vz: Math.sin(a) * 0.7,
        wx: Math.sin(a * 1.7) * 7.5, wy: Math.cos(a * 0.9) * 5.5, wz: Math.sin(a * 2.3) * 8.5,
      });
    }
  };

  function physicalizeNpcDrop(d) {
    if (!d || d._inv2Physical || !d.mesh) return;
    const old = d.mesh, parent = old.parent || arenaRoot();
    if (!parent) return;
    const y = (typeof d.y === "number" && isFinite(d.y)) ? d.y
      : (d.body && d.body.pos && isFinite(d.body.pos.y) ? d.body.pos.y : floorY(d.x, d.z));
    if (old.parent) old.parent.remove(old);
    const id = CBZ.cityGunIdOf?.(d.weapon) || CBZ.weaponIdFromName?.(d.weapon) || d.weapon || "Pistol";
    // (peds.js laid the registry's own model there already: that one, not a second of the same)
    let prop = old;
    if (old.userData.itemAsset) { old.userData.weaponId = String(id); old.userData._assetSeated = true; }
    else {
      if (old.geometry && old.geometry.dispose && !old.geometry._shared) old.geometry.dispose();
      if (old.material && old.material.dispose && !old.material._shared) old.material.dispose();
      prop = makeWeapon(id);
    }
    prop.userData.transient = true; prop.userData._invPhysicalDrop = true;
    const physicalGun = !!(CBZ.weaponPhysics && CBZ.weaponPhysics.drop &&
      (!CBZ.CONFIG || CBZ.CONFIG.WEAPON_GROUND_PHYSICS !== false));
    const lift = physicalGun ? 0.72 : (prop.userData._assetSeated ? 0.004 : 0.18);
    prop.position.set(d.x, y + lift, d.z);
    prop.rotation.y = (d.x * 7 + d.z * 13) % 6.28;
    parent.add(prop);
    d.mesh = prop; d._inv2Physical = true;
    if (physicalGun) {
      const a = (d.x * 0.619 + d.z * 1.037) % (Math.PI * 2);
      d._weaponBody = CBZ.weaponPhysics.drop(prop, {
        record: d, source: "inventory-drops",
        vx: Math.cos(a) * 0.55, vy: 0.95, vz: Math.sin(a) * 0.55,
        wx: Math.sin(a * 1.4) * 7, wy: Math.cos(a * 0.8) * 5, wz: Math.sin(a * 2.1) * 8,
      });
    }
  }

  // NPC gun drops use the same real weapon appearance as carried actors.
  function installDropWeaponWrap() {
    if (typeof CBZ.cityDropWeapon !== "function" || CBZ.cityDropWeapon._inv2PhysicalWrap) return;
    const orig = CBZ.cityDropWeapon;
    const wrapped = function (x, z, weapon, ammo) {
      const r = orig.apply(this, arguments);
      try {
        if (on()) {
          const arr = CBZ.cityDrops;
          const d = arr && arr[arr.length - 1];
          if (d && d.x === x && d.z === z) physicalizeNpcDrop(d);
        }
      } catch (e) {}
      return r;
    };
    for (const k in orig) if (Object.prototype.hasOwnProperty.call(orig, k)) wrapped[k] = orig[k];
    wrapped._inv2PhysicalWrap = true;
    CBZ.cityDropWeapon = wrapped;
  }
  function removeItemDrop(i) {
    const d = CBZ.cityItemDrops[i];
    if (d && d._weaponBody && CBZ.weaponPhysics && CBZ.weaponPhysics.release) {
      CBZ.weaponPhysics.release(d._weaponBody);
    }
    if (d && d.mesh && d.mesh.parent) d.mesh.parent.remove(d.mesh);   // pooled mat + shared geo: never dispose
    CBZ.cityItemDrops.splice(i, 1);
  }
  function pickupItemDrop(d) {
    const E = econ();
    if (d.cash > 0) {
      if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(d.cash);
      else g.cash = Math.max(0, (g.cash || 0) + d.cash);
      note("Recovered $" + d.cash.toLocaleString() + ".", 1.4);
    } else if (d.weaponId) {
      if (CBZ.unlockWeapon) CBZ.unlockWeapon(d.weaponId, { select: false });
      if (d.ammo > 0 && CBZ.fpsAddAmmo) { try { CBZ.fpsAddAmmo(d.ammo, d.weaponId); } catch (e) {} }
      note("Picked up " + gunName(d.weaponId), 1.4);
    } else if (d.melee) {
      if ((g.cityMeleeWeapon || g.cityMeleeStowed) && (g.cityMeleeWeapon || g.cityMeleeStowed) !== d.melee) { if (E) E.add(d.melee, 1); }   // belt full → into the bag
      else { g.cityMeleeWeapon = d.melee; g.cityMeleeStowed = null; }
      note("Picked up " + d.melee, 1.4);
    } else if (d.name) {
      if (E) E.add(d.name, d.count || 1);
      note("Picked up " + (d.count > 1 ? d.count + "× " : "") + d.name, 1.4);
    }
    sfx("coin");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  // TAKEN WITH A HAND (systems/verbs_pickup.js): it leaves the ground in the
  // hand and is yours on the grab frame. Walking over it does this; so do E,
  // Q and a tap on it (the "ground-item" fixture below), from arm's length.
  function takeItemDrop(d) {
    const P = CBZ.player;
    if (!d || d._taking || !P) return;
    d._taking = true;
    const took = function () {
      pickupItemDrop(d);
      const j = CBZ.cityItemDrops.indexOf(d);
      if (j >= 0) removeItemDrop(j);
    };
    const kind = d.cash > 0 ? "cash" : (d.weaponId ? "gun" : "box");
    if (CBZ.verbs && CBZ.verbs.pickup) {
      CBZ.verbs.pickup(P, d.mesh || { x: d.x, y: d.y0, z: d.z, kind: kind },
        { pose: kind === "cash" ? "card" : "grip", keep: !!(d.weaponId || d.melee), onTaken: took });
    } else took();
  }
  function tickItemDrops(dt) {
    // Replace EVERY NPC gun placeholder. LAZY SWEEP, not just the
    // cityDropWeapon wrap: cityKillPed calls peds.js's INTERNAL dropWeapon()
    // directly (the global alias never runs), so records can land in
    // CBZ.cityDrops without passing any wrappable function — this sweep
    // catches them before the frame renders.
    const npcDrops = CBZ.cityDrops;
    if (npcDrops && npcDrops.length) {
      for (let i = 0; i < npcDrops.length; i++) {
        const d = npcDrops[i];
        if (!d.mesh) continue;
        if (on()) physicalizeNpcDrop(d);
      }
    }
    const drops = CBZ.cityItemDrops;
    if (!drops.length) return;
    const P = CBZ.player;
    for (let i = drops.length - 1; i >= 0; i--) {
      const d = drops[i];
      d.t += dt;
      if (d._taking) continue;           // a hand is already on it
      if (P && !P.dead && !P.driving && !(CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()) && Math.abs(P.pos.y - d.y0) < 2.5 &&
          Math.hypot(P.pos.x - d.x, P.pos.z - d.z) < 1.5) {
        takeItemDrop(d);
        continue;
      }
      if (d.t > d.ttl && (drops.length > 80 && i < 20 || CBZ.unseenAge(d, { x: d.x, y: d.y0, z: d.z, r: 0.5, h: 0.3 }))) removeItemDrop(i);      // (not while one looks at it)
    }
  }
  function clearItemDrops() { for (let i = CBZ.cityItemDrops.length - 1; i >= 0; i--) removeItemDrop(i); }

  // WHAT A BODY LEAVES ON THE GROUND is what fell out of its pockets: the
  // wallet (or, for a man carrying a real amount, the banded stacks), and ONE
  // carried thing that spilled — the baggie, the phone, the keys. It used to
  // be a BRIEFCASE or a BACKPACK conjured beside every corpse in the city,
  // luggage nobody was carrying a second earlier. Worn things (the watch, the
  // ring, the chain) stay on the body, where the loot card finds them. The
  // corpse remains the interaction target, so every loot rule and economy
  // debit stays authoritative; this is only what you SEE.
  const SPILL_KINDS = { drug: 1, pill: 1, phone: 1, key: 1, keycard: 1, cash: 1, ammo: 1, grenade: 1,
                        melee: 1, pick: 1, tool: 1, crowbar: 1, gold: 1, laptop: 1, bomb: 1 };
  function spillName(list) {
    if (!Array.isArray(list) || !CBZ.itemAssetKind) return null;
    for (let i = 0; i < list.length; i++) {
      const n = list[i];
      if (!n || typeof n !== "string") continue;
      let k = null;
      try { k = CBZ.itemAssetKind(n, items()[n] || null, null); } catch (e) { k = null; }
      if (k && SPILL_KINDS[k]) return n;
    }
    return null;
  }
  function corpseProp(dl) {
    const grp = new THREE.Group();
    if (dl.cash > 0) {
      const c = dl.cash >= 1500 ? assetProp(null, null, "cashpile", cashOpts(dl.cash))
        : assetProp("Wallet", items()["Wallet"] || null, "wallet", null);
      if (c) grp.add(c);
    }
    const sp = spillName(dl.items);
    if (sp) {
      const s = assetProp(sp, items()[sp] || null, null, null);
      if (s) { s.position.set(0.30, 0, 0.16); s.rotation.y = 1.1; grp.add(s); }
    }
    return grp.children.length ? grp : null;
  }
  function clearCorpseProp(ped) {
    const prop = ped && ped._invLootProp;
    if (prop && prop.parent) prop.parent.remove(prop);
    if (ped) ped._invLootProp = null;
  }
  function mountCorpseProp(ped) {
    if (!ped || !ped.dead || !ped.deadLoot || ped.deadLoot.looted) { clearCorpseProp(ped); return; }
    if (ped._invLootProp && ped._invLootProp.parent) return;
    const root = arenaRoot(); if (!root || !ped.pos) return;
    const dl = ped.deadLoot;
    if (ped._invLootNone === dl) return;             // nothing fell out of these pockets: never re-ask
    const prop = corpseProp(dl);
    if (!prop) { ped._invLootNone = dl; return; }
    prop.userData.transient = true;
    const a = ((ped.pos.x * 5 + ped.pos.z * 11) % 6.28);
    const px = ped.pos.x + Math.cos(a) * 0.48, pz = ped.pos.z + Math.sin(a) * 0.48;
    prop.position.set(px, restY(px, pz, ped.pos.y) + 0.004, pz);
    prop.rotation.y = a;
    root.add(prop);
    ped._invLootProp = prop;
  }
  /* WHAT FELL OUT OF HIS POCKETS, A MOMENT AFTER HE FELL. It was made in the very step
     he died: a wallet and a phone modelled and joined, 9 ms on top of everything else a
     death sets going (phone profile, 2026-12-22). Now a third of a second later, a thing
     a step, and laid down when both are there. */
  const FALLEN = [];
  if (CBZ.onUpdate) CBZ.onUpdate(36.9, function (dt) {
    const q = FALLEN[0]; if (!q) return;
    for (let i = 0; i < FALLEN.length; i++) FALLEN[i].t -= dt || 0.016;
    if (q.t > 0) return;
    const ped = q.ped, dl = ped && ped.dead && ped.deadLoot;
    if (!dl || dl.looted || q.n >= 2) { FALLEN.shift(); if (ped) mountCorpseProp(ped); return; }
    if (q.n++ === 0) { if (dl.cash > 0) { if (dl.cash >= 1500) assetProp(null, null, "cashpile", cashOpts(dl.cash)); else assetProp("Wallet", items()["Wallet"] || null, "wallet", null); } }
    else { const sp = spillName(dl.items); if (sp) assetProp(sp, items()[sp] || null, null, null); }
  });
  // (the one thing nearly everybody has on him, made in an idle moment)
  if (CBZ.afterBoot) CBZ.afterBoot(function () { if (CBZ.game && CBZ.game.mode === "city") assetProp("Wallet", items()["Wallet"] || null, "wallet", null); });
  function installCorpseLootWraps() {
    if (typeof CBZ.cityKillPed === "function" && !CBZ.cityKillPed._invLootWrap) {
      const origKill = CBZ.cityKillPed;
      const wrappedKill = function (ped) {
        const wasDead = !ped || ped.dead;
        const r = origKill.apply(this, arguments);
        if (!wasDead && ped && ped.dead && !ped._asRow) FALLEN.push({ ped: ped, dl: null, t: 0.3, n: 0 });
        return r;
      };
      for (const k in origKill) if (Object.prototype.hasOwnProperty.call(origKill, k)) wrappedKill[k] = origKill[k];
      wrappedKill._invLootWrap = true;
      CBZ.cityKillPed = wrappedKill;
    }
    if (typeof CBZ.cityLootCorpse === "function" && !CBZ.cityLootCorpse._invLootWrap) {
      const origLoot = CBZ.cityLootCorpse;
      const wrappedLoot = function (ped) {
        const r = origLoot.apply(this, arguments);
        if (ped && ped.deadLoot && ped.deadLoot.looted) clearCorpseProp(ped);
        return r;
      };
      for (const k in origLoot) if (Object.prototype.hasOwnProperty.call(origLoot, k)) wrappedLoot[k] = origLoot[k];
      wrappedLoot._invLootWrap = true;
      CBZ.cityLootCorpse = wrappedLoot;
    }
  }
  let corpsePropT = 0;
  function tickCorpseProps(dt) {
    corpsePropT -= dt; if (corpsePropT > 0) return;
    corpsePropT = 0.5;
    const peds = CBZ.cityPeds || [];
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p) continue;
      if (p.culled || !p.dead || !p.deadLoot || p.deadLoot.looted) clearCorpseProp(p);
      else mountCorpseProp(p);
    }
  }

  // ============================================================
  //  PLAYER DEATH DROP. Wraps CBZ.cityKillPlayer. A death costs the GUN IN
  //  YOUR HAND (it hits the pavement as a real pickup you can run back for)
  //  and a QUARTER of the cash in your pocket (scattered at the spot). The
  //  rest of the loadout and 75% of the pocket ride with you to the hospital,
  //  where death.js bills the pocket; wanted.js's cityDeathPenalty takes the
  //  respect + heat. death.js only lockWeapon()s the hand when this V2 path
  //  is absent, so the gun is never removed twice. Stowed guns (a police
  //  stop, g._copStow) were not in your hand: they stay stowed and police.js
  //  redraws them on respawn.
  // ============================================================
  const DEATH_CASH_DROP = 0.25;
  function installDeathWrap() {
    if (typeof CBZ.cityKillPlayer !== "function" || CBZ.cityKillPlayer._invKPWrap) return;
    const orig = CBZ.cityKillPlayer;
    const wrapped = function (reason, imp) {
      try {
        const P = CBZ.player;
        const seen = imp && imp._invDeathSeen;
        if (!seen && on() && cityNow() && P && !P.dead) {
          if (imp) imp._invDeathSeen = true;
          const px = P.pos.x, pz = P.pos.z, py = P.pos.y;
          const lost = [];
          const cash = Math.max(0, Math.round(g.cash || 0));
          const drop = Math.floor(cash * DEATH_CASH_DROP);
          if (drop > 0) {
            CBZ.cityDropItem(px + (Math.random() - 0.5) * 0.8, pz + (Math.random() - 0.5) * 0.8,
              { cash: drop, y: py, ttl: 300 });
            g.cash = cash - drop;
            lost.push("$" + drop);
          }
          const inHand = !g._copStow && CBZ.currentWeaponId;
          if (inHand && CBZ.weaponInventory && CBZ.weaponInventory.indexOf(inHand) >= 0) {
            // ammo:0: reserves live per-weapon inside fpsmode and survive the
            // drop/re-pickup round-trip; a bonus here would be a death-farm.
            CBZ.cityDropItem(px + (Math.random() - 0.5) * 1.6, pz + (Math.random() - 0.5) * 1.6,
              { weaponId: inHand, ammo: 0, y: py, ttl: 300 });
            const nm = gunName(inHand);
            if (CBZ.lockWeapon) CBZ.lockWeapon(inHand);
            else { CBZ.weaponInventory.splice(CBZ.weaponInventory.indexOf(inHand), 1); CBZ.currentWeaponId = CBZ.weaponInventory[0] || null; }
            lost.push("your " + (nm || "gun"));
          } else if (!inHand && !g._copStow && g.cityMeleeWeapon && !meleeShownAsItem()) {
            // bare-handed but swinging a melee piece: that is what was in your hand
            CBZ.cityDropItem(px + (Math.random() - 0.5) * 1.6, pz + (Math.random() - 0.5) * 1.6,
              { melee: g.cityMeleeWeapon, y: py, ttl: 300 });
            lost.push("your " + g.cityMeleeWeapon);
            g.cityMeleeWeapon = null;
          }
          if (lost.length) note("You dropped " + lost.join(" and ") + " where you fell. Go back for it.", 3);
          if (CBZ.cityHudDirty) CBZ.cityHudDirty();
          commit();
        }
      } catch (e) {}
      return orig.apply(this, arguments);
    };
    // carry every marker other wrappers stamped on the original forward
    for (const k in orig) if (Object.prototype.hasOwnProperty.call(orig, k)) wrapped[k] = orig[k];
    wrapped._invKPWrap = true;
    CBZ.cityKillPlayer = wrapped;
  }

  // ============================================================
  //  PERSISTENCE — the chests, in the worldstate ledger (w.chests)
  // ============================================================
  function cloneEntry(e) { return e ? JSON.parse(JSON.stringify(e)) : null; }
  function persistChests() {
    if (!CBZ.cityWorldEnsure) return;
    const w = CBZ.cityWorldEnsure(); if (!w) return;
    w.chests = chests.map((c) => ({ id: c.id, x: c.x, z: c.z, y: c.y, slots: c.slots.filter(Boolean).map(cloneEntry) }));
  }
  function commit() { if (CBZ.cityWorldCommit) { try { CBZ.cityWorldCommit(); } catch (e) {} } }

  function validEntry(e) {
    if (!e || typeof e !== "object") return null;
    if (e.kind === "item" && typeof e.name === "string" && (e.count | 0) > 0) return { kind: "item", name: e.name, count: e.count | 0 };
    if (e.kind === "weapon" && e.melee && typeof e.name === "string") return { kind: "weapon", melee: true, name: e.name };
    if (e.kind === "weapon" && typeof e.id === "string") return { kind: "weapon", id: e.id, name: e.name || gunName(e.id) };
    return null;
  }

  // ============================================================
  //  CHESTS — placeable world stashes: { id, x, z, mesh, slots[27] }
  // ============================================================
  const chests = [];
  let _chestRoot = null;

  // THE CHEST IN YOUR BAG IS THE CHEST ON THE GROUND: city/itemassets.js's
  // `chest` builder (a banded wooden trunk, same 1.0 x 0.8 x 0.8 footprint),
  // so the item icon is a photograph of the object you are about to place,
  // not a drawing of one. `itemAsset` (not `itemAssetPickup`)
  // because a chest is world-sized already and must not be normalised.
  function buildChestMesh(x, z, y0) {
    const root = arenaRoot(); if (!root) return null;
    const grp = new THREE.Group();
    // the floor it was set down on (a chest in a flat upstairs stays upstairs);
    // records saved before `y` existed fall back to the terrain as before
    const y = (y0 != null && isFinite(y0)) ? restY(x, z, y0) : floorY(x, z);
    grp.position.set(x, y, z);
    let body = null;
    if (CBZ.itemAsset) { try { body = CBZ.itemAsset("Chest", null, { kind: "chest" }); } catch (e) { body = null; } }
    if (body) grp.add(body);
    else {
      const b = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.6, 0.8), cmat(0x5e3f24));
      b.position.y = 0.3; grp.add(b);
      const lid = new THREE.Mesh(new THREE.BoxGeometry(1.04, 0.2, 0.84), cmat(0x6d4a2b));
      lid.position.y = 0.7; grp.add(lid);
      const latch = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.18, 0.06), cmat(0x3a3e44));
      latch.position.set(0, 0.58, 0.44); grp.add(latch);
    }
    grp.userData.transient = true;
    root.add(grp);
    return grp;
  }
  function hydrateChests() {
    if (g._cityChestsHydrated || !CBZ.cityWorldEnsure) return;
    g._cityChestsHydrated = true;
    const w = CBZ.cityWorldEnsure();
    if (!w || !Array.isArray(w.chests)) return;
    for (const rec of w.chests) {
      if (!rec || rec.x == null || rec.z == null) continue;
      const slots = Array.isArray(rec.slots) ? rec.slots.map(validEntry).filter(Boolean) : [];
      chests.push({ id: rec.id || ("c" + chests.length), x: rec.x, z: rec.z, y: rec.y, slots, mesh: buildChestMesh(rec.x, rec.z, rec.y) });
    }
    _chestRoot = arenaRoot();
  }
  function teardownChests() {
    for (const c of chests) { if (c.mesh && c.mesh.parent) c.mesh.parent.remove(c.mesh); c.mesh = null; }
    chests.length = 0;
    g._cityChestsHydrated = false;
  }
  function chestNear(reach) {
    const P = CBZ.player; if (!P) return null;
    const r = reach || REACH;
    let best = null, bd = r * r;
    for (const c of chests) {
      const dx = c.x - P.pos.x, dz = c.z - P.pos.z, dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; best = c; }
    }
    return best;
  }
  function chestEmpty(c) { for (const s of c.slots) if (s) return false; return true; }

  function spotBlocked(x, z) {
    const cs = CBZ.colliders;
    if (!cs) return false;
    const R = 0.6;
    for (let i = 0; i < cs.length; i++) {
      const c = cs[i];
      if (x + R < c.minX || x - R > c.maxX || z + R < c.minZ || z - R > c.maxZ) continue;
      if (c.y0 != null && c.y0 > 1.5) continue;          // height-gated wall above chest height
      return true;
    }
    return false;
  }

  function placeChest(opts) {
    opts = opts || {};
    if (!on() || !cityNow() || !playing()) return false;
    const P = CBZ.player;
    if (!P || P.dead || P.driving) { note("Get out of the vehicle first.", 1.4); return false; }
    const E = econ(); if (!E) return false;
    registerChestItem();
    let paid = false;
    if (E.count("Chest") > 0) { E.take("Chest", 1); }
    else if (opts.buy) {
      if ((g.cash || 0) < CHEST_COST) { note("A chest costs $" + CHEST_COST + ".", 2); sfx("hit"); return false; }
      g.cash -= CHEST_COST; paid = true;
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    } else { note("You don't own a chest.", 1.6); return false; }
    const h = P.heading || 0;
    const x = P.pos.x + Math.sin(h) * 1.6, z = P.pos.z + Math.cos(h) * 1.6;
    if (spotBlocked(x, z)) {
      note("No room here, face an open spot.", 1.8);
      if (paid) { g.cash += CHEST_COST; } else { E.add("Chest", 1); }
      return false;
    }
    const cy = restY(x, z, P.pos.y);
    const c = { id: "c" + Date.now().toString(36) + ((Math.random() * 1e4) | 0), x, z, y: cy, slots: [], mesh: buildChestMesh(x, z, cy) };
    chests.push(c);
    persistChests(); commit();
    return true;
  }
  function pickupEmptyChest(c) {
    if (!chestEmpty(c)) { note("Empty it first.", 1.4); return false; }
    const at = chests.indexOf(c); if (at < 0) return false;
    if (c.mesh && c.mesh.parent) c.mesh.parent.remove(c.mesh);
    chests.splice(at, 1);
    registerChestItem();
    if (econ()) econ().add("Chest", 1);
    persistChests(); commit();
    return true;
  }

  // ============================================================
  //  WHAT IS IN A CHEST, AND THE HANDS THAT MOVE IT. A chest is a box in the
  //  world with things in it. There is no screen: standing at it you put in
  //  the gun in your hands or what you are carrying, and you take things out
  //  by name (E the last thing in, hold E all of it, Q each thing).
  // ============================================================
  function chestList(c) { return c.slots.filter(Boolean); }
  function entryText(e) { return e.kind === "item" && e.count > 1 ? e.count + " " + e.name : e.name; }
  // what the card says is inside, without opening anything
  function chestRead(c) {
    const l = chestList(c);
    if (!l.length) return "empty";
    const head = l.slice(-3).reverse().map(entryText).join(", ");
    return l.length > 3 ? head + " and " + (l.length - 3) + " more" : head;
  }
  function sameEntry(a, b) {
    if (a.kind !== b.kind) return false;
    if (a.kind === "item") return a.name === b.name;
    return a.melee ? (!!b.melee && a.name === b.name) : (!b.melee && a.id === b.id);
  }
  function saveChests() { persistChests(); commit(); }
  // entry leaves you and goes in the box
  function chestPut(c, entry) {
    if (!c || !entry) return false;
    let l = chestList(c);
    const stack = entry.kind === "item" ? l.find((s) => sameEntry(s, entry)) : null;
    if (!stack && l.length >= CHEST_N) { note("It's full.", 1.4); return false; }
    if (!truthRemove(entry, entry.kind === "item" ? entry.count : 1)) return false;
    if (stack) stack.count += entry.count;
    else l.push(cloneEntry(entry));
    c.slots = l;
    sfx("pickup");
    saveChests();
    return true;
  }
  // entry i comes out of the box and is yours
  function chestTake(c, i) {
    const l = chestList(c), e = l[i];
    if (!e) return false;
    if (!truthAdd(e, e.kind === "item" ? e.count : 1)) return false;
    l.splice(i, 1);
    c.slots = l;
    sfx("pickup");
    saveChests();
    return true;
  }
  function chestTakeAll(c) {
    let any = false;
    for (let i = chestList(c).length - 1; i >= 0; i--) if (chestTake(c, i)) any = true;
    return any;
  }
  // the gun you have out
  function heldGun() {
    const id = CBZ.currentWeaponId;
    if (!id || !(CBZ.cityHasGun && CBZ.cityHasGun())) return null;
    if ((CBZ.weaponInventory || []).indexOf(id) < 0) return null;
    return { kind: "weapon", id: id, name: gunName(id) };
  }
  // what you are carrying that a box is for: product, valuables, materials
  const LOOT_TAG = { drug: 1, valuable: 1, resource: 1 };
  function lootOnYou() {
    const inv = g.cityInv || {}, IT = items(), out = [];
    for (const name in inv) {
      const n = inv[name] | 0, it = IT[name];
      if (n > 0 && it && LOOT_TAG[it.tag]) out.push({ kind: "item", name: name, count: n });
    }
    return out;
  }
  function putLoot(c) {
    let any = false;
    for (const e of lootOnYou()) if (chestPut(c, e)) any = true;
    return any;
  }


  let chestWired = false;
  function wireChests() {
    if (chestWired || !CBZ.interactions || !CBZ.interactions.registerFixtures) return;
    chestWired = true;
    if (CBZ.interactions.describe) CBZ.interactions.describe("chest", function (c) { return { label: "Chest", note: chestRead(c) }; });
    CBZ.interactions.registerFixtures({
      id: "chest", thumb: "armed", kind: "chest", prio: 8,
      list: function () { return on() && cityNow() ? chests : null; },
      reach: function () { return REACH; },
      dot: function () { return 0.55; },
      verbs: (function () {
        const V = [
          { id: "chest-put-gun", slot: "e", prio: 6, canShow: function () { return !!heldGun(); },
            label: function () { const h = heldGun(); return "Put in the " + (h ? h.name : "gun"); },
            onSelect: function (c) { const h = heldGun(); if (h) chestPut(c, h); } },
          { id: "chest-take-last", slot: "e", prio: 5, canShow: function (c) { return !heldGun() && chestList(c).length > 0; },
            label: function (c) { const l = chestList(c); return "Take the " + entryText(l[l.length - 1]); },
            onSelect: function (c) { chestTake(c, chestList(c).length - 1); } },
          { id: "chest-take-all", slot: "e", hold: true, prio: 5, canShow: function (c) { return chestList(c).length > 0; },
            label: "Take everything", onSelect: function (c) { chestTakeAll(c); } },
          { id: "chest-put-loot", prio: 4, canShow: function () { return lootOnYou().length > 0; },
            label: "Put in all", onSelect: function (c) { putLoot(c); } },
          { id: "chest-pack", wheel: true, prio: 1, canShow: function (c) { return chestEmpty(c); },
            label: "Pick up the chest", onSelect: function (c) { pickupEmptyChest(c); } },
        ];
        // each thing in it, by name, round the wheel
        for (let n = 0; n < 8; n++) {
          V.push({ id: "chest-take-" + n, wheel: true, prio: 3,
            canShow: function (c) { const l = chestList(c); return !!l[n] && (n !== l.length - 1 || !!heldGun()); },   // (the last one in is E)
            label: function (c) { const e = chestList(c)[n]; return e ? "Take the " + entryText(e) : ""; },
            onSelect: function (c) { chestTake(c, n); } });
        }
        return V;
      })(),
    });
    CBZ.interactions.registerFixtures({
      id: "ground-item", thumb: "armed", kind: "ground-item", prio: 7,
      list: function () {
        const P = CBZ.player;
        return on() && cityNow() && P && !(CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()) ? CBZ.cityItemDrops : null;
      },
      reach: function () { return 2.6; },
      dot: function () { return 0.4; },
      verbs: [{ id: "ground-pickup", slot: "e", prio: 5, forceYes: true, label: "Pick up",
        canShow: (d) => !d._taking && Math.abs(CBZ.player.pos.y - d.y0) < 2.5, onSelect: takeItemDrop }],
    });
  }

  // ============================================================
  //  PER-FRAME — chest prompts, item drops, arena-change hygiene
  // ============================================================
  CBZ.onUpdate(37.4, function (dt) {
    if (!on() || !cityNow()) return;
    registerChestItem();
    // arena swapped underneath us → rebuild chest meshes + drop the loose drops
    const root = arenaRoot();
    if (root && root !== _chestRoot) {
      teardownChests();
      clearItemDrops();
      const oldPeds = CBZ.cityPeds || [];
      for (let i = 0; i < oldPeds.length; i++) clearCorpseProp(oldPeds[i]);
      _chestRoot = root;
    }
    if (root) hydrateChests();
    installDeathWrap();          // death.js defines cityKillPlayer before us, but stay lazy-safe
    installDropWeaponWrap();     // peds.js defines cityDropWeapon before us, ditto

    tickItemDrops(dt);
    tickCorpseProps(dt);
    wireChests();
  });

  // fresh run / mode switch: same lazy reset-chain hook storage.js uses
  function teardownAll() {
    teardownChests();
    clearItemDrops();
    _chestRoot = null;
  }
  function bindResetChain() {
    if (CBZ.cityVehiclesReset && !CBZ.cityVehiclesReset._inv2Wrapped) {
      const orig = CBZ.cityVehiclesReset;
      const wrapped = function () { try { teardownAll(); } catch (e) {} return orig.apply(this, arguments); };
      for (const k in orig) if (Object.prototype.hasOwnProperty.call(orig, k)) wrapped[k] = orig[k];
      wrapped._inv2Wrapped = true;
      CBZ.cityVehiclesReset = wrapped;
      return true;
    }
    return false;
  }
  if (!bindResetChain()) {
    CBZ.onUpdate(37.45, function () {
      if (CBZ.cityVehiclesReset && CBZ.cityVehiclesReset._inv2Wrapped) return;
      bindResetChain();
    });
  }

  installDeathWrap();
  installDropWeaponWrap();
  installCorpseLootWraps();
  registerChestItem();

  // (The ICON CENSUS that lived here was a second CBZ.itemIconAudit that loaded
  // after city/itemicons.js's and replaced it, and it called an iconGlyph()
  // deleted with the empty glyph tables: every call threw. itemicons.js's is
  // the one census.)

  // ============================================================
  //  PUBLIC SURFACE
  // ============================================================
  CBZ.cityInventory = {
    enabled: on,
    placeChest, chestNear, chestPut, chestTake, chestTakeAll, chestRead,
    chests() { return chests; },
  };

  /* ============================================================================
     CASH_BAGS_V1 — MONEY IS A PHYSICAL OBJECT.   [CBZ.cashBags]

     OWNER (2026-08-02, verbatim): "realistic amounts of money — even 10s or
     100s of millions can be in these things — in BAGS that the player can pick
     up and throw (interaction options) and put into the back of a truck…
     this is interaction/animation options and physical assets, not
     choreographed mini-missions. gta is fake, you do the mini missions that
     are choreographed — this is real."

     WHAT WAS WRONG. Every score in this game ended in `CBZ.city.addCash(n)`.
     You blew a vault door open and a NUMBER went up. Nothing left the room,
     nothing was in your hands, nothing could be dropped, stolen back, burned,
     or loaded into anything. The armoured truck came closest — it spills real
     duffel meshes on the tarmac — and then `grabLoot` walks over them and
     converts them to wallet cash on contact, which is the same abstraction
     wearing a mesh.

     THE LAW HERE: a bag is a THING IN THE WORLD with a value riding on it.
     It exists before you touch it, it exists after you drop it, it is still
     there when you come back, and nothing anywhere auto-banks it. The ONLY
     ways its value re-enters the wallet are a deliberate `deposit()` (a bank
     counter) and, in a later wave, a warehouse that counts what you stored.

     THE LEDGER IS STILL city/shops.js's CBZ.cityTill AND THAT IS THE WHOLE
     NON-MINTING ARGUMENT. A bag is SPAWNED by a caller that has already
     `take()`n the money out of a real balance — the vault is poorer by exactly
     what is now sitting on its floor in canvas. `payout()` below is the one
     call every such caller makes, so no site ever chooses between "physical"
     and "abstract" again: under the bag threshold it is notes in your pocket
     (a teller drawer IS notes in your pocket), over it, it is bags.

     THE CARRY IS A REAL COST, and it is expressed in verbs the game already
     owns rather than a new stat: you carry ONE duffel, it goes over your
     shoulder on the real rig, you CANNOT SPRINT with it (`P.sprint = false`,
     the exact line city/death.js writes for a blown leg), and RAISING A GUN
     DROPS IT — a man cannot shoulder a rifle and a duffel at the same time.
     That last rule is what makes a vault run a decision instead of a walk.

     WHY *RAISING*, NOT *CARRYING*, A GUN. The first draft refused the pickup
     while `cityHasGun()` was true, and that is a SOFT-LOCK: nothing in this
     game gives the player a holster key — `g.cityHolstered` is written only by
     wanted.js's surrender and by cinematics.js — so an armed player (i.e. any
     player who just blew a vault) could never have picked a bag up at all. The
     honest gate is the ACTION, not the inventory: `CBZ.isAimingWeapon()` is
     something you are doing this frame and can stop doing, so the cost is a
     decision instead of a wall.

     COST: bags are few by construction (a vault materialises at most
     BAG_CAP_ROOM of them) and the tick early-outs on an empty list. Thrown
     bags integrate ballistically for the second or so they are in the air and
     then go inert — no physics body, no per-frame cost once landed.
     ========================================================================== */
  const CFGB = CBZ.CONFIG || (CBZ.CONFIG = {});
  if (CFGB.CASH_BAGS_V1 == null) CFGB.CASH_BAGS_V1 = true;
  // Below this, money is NOTES IN YOUR HAND (a teller drawer, a register, a
  // wallet off a corpse) and goes straight to the wallet exactly as it always
  // did. At or above it, money is too bulky to pocket and becomes a BAG. The
  // number is the physical fact, not a taste: $25,000 in used $20s is ~1.25 kg
  // and about the volume of a house brick — the last amount a person plausibly
  // walks out with in a jacket.
  const BAG_MIN = 25000;
  /* WHAT A BAG HOLDS IS STRAPS, NOT DOLLARS. A strap is a hundred notes: 113 ml, 100 g, and $10,000 in hundreds, $5,000 in
     fifties, $2,000 in twenties. So a million in hundreds is an attache case, eleven litres and ten kilos; the same case
     holds $200,000 of a till's twenties. Three things to carry it in, and each costs something else:
       briefcase   $1M in hundreds    in one hand; nobody looks twice at it, and it goes across a table to somebody
       backpack    $2.5M              on your back: both hands free, a gun can be up, you can run
       duffel      $5M                over a shoulder: no gun, no running */
  const MAKES = {
    duffel: { straps: 500, name: "Money bag", item: "Duffel Bag" },
    backpack: { straps: 250, name: "Backpack", item: "Backpack", scale: 1.14 },
    briefcase: { straps: 100, name: "Briefcase", item: "Briefcase" },
    football: { straps: 0, name: "Nuclear briefcase" },           // (city/football.js: a country's codes, and nothing else goes in)
  };
  const MIXED = 5000;                                    // a strap of nobody knows what
  const makeOf = (bag) => MAKES[bag && bag.make] || MAKES.duffel;
  const unitOf = (bag) => bag.unit || MIXED;
  const capOf = (bag) => makeOf(bag).straps * unitOf(bag);
  const roomOf = (bag) => Math.max(0, makeOf(bag).straps - (bag.amount || 0) / unitOf(bag));       // straps that still go in
  const BAG_FILL = MAKES.duffel.straps * MIXED;
  // ...but a room full of duffels is a room full of draw calls, so a single
  // haul is capped at this many bags and the per-bag value grows past
  // BAG_FILL when it has to. A $20M reserve is 18 fat bags, not 40 thin ones.
  const BAG_CAP_ROOM = 18;
  const BAG_CAP_WORLD = 90;              // citywide ceiling on live bags
  const BAG_REACH = 2.4;                 // how close you stand to pick one up
  const THROW_V = 8.4, THROW_UP = 3.6;   // a two-handed heave, m/s
  const BAG_G = 18.0;                    // the game's chunky gravity, not 9.81

  /* NOT ONLY MONEY. A crate of apples is carried, set down, thrown, put in a boot, a bed or a van and lost on the road by
     these same rules (src/frontier/goods.js, CBZ.loads): it is a row here with `goods` on it and no amount. Whoever asks
     for money (list, nearest, carried, inVehicleNearest) is told of money only; what lies in a car (inVehicle) is all of it.
     A crate has its own slots, for it does not pack down; crates and duffels do not share a boot. */
  const GOODS_CAP_WORLD = 220;
  const BAGS = [];
  let _bagId = 1, _carried = null, _worn = null;           // in his hands or on his shoulder; on his back, and out of the way
  const onMe = function () { return _carried || _worn; };
  const mine = function (b) { return !!b && (b === _carried || b === _worn); };
  const unhand = function (b) { if (b === _carried) _carried = null; if (b === _worn) _worn = null; };
  const BAG_TALLY = { spawned: 0, value: 0, picked: 0, thrown: 0, deposited: 0, lost: 0, dyed: 0, loaded: 0, skimmed: 0 };

  function bagsOn() { return CFGB.CASH_BAGS_V1 !== false; }
  // where a duffel lies: Gang City's arena, or the island you are on
  function bagRoot() { return (g.mode !== "city" && CBZ.surv && CBZ.surv.arena && CBZ.surv.arena.root) || arenaRoot(); }
  function fmtB(n) { return "$" + Math.round(n || 0).toLocaleString("en-US"); }

  // A FULL BAG LOOKS FULL (itemassets.js moneybag, opts.fill); one stuffed past
  // what a duffel holds is a bigger duffel.
  function bagScaleOf(bag) {
    if (bag.style === "sack") return Math.max(0.92, Math.min(1.16, 0.94 + 0.08 * Math.log10(Math.max(1, bag.amount) / 25000 + 1)));
    return bag.make ? makeOf(bag).scale || 1 : 1 + 0.14 * Math.min(1, Math.max(0, Math.log10(Math.max(1, bag.amount) / capOf(bag))));
  }
  const FILLS = [0, 0.12, 0.3, 0.52, 0.76, 1];          // the shapes there are; between two of them the nearer one is stretched
  function fillOf(bag) { return bag.make === "football" ? 0 : Math.min(1, (bag.amount || 0) / capOf(bag) + (bag.arms ? armStraps(bag) / makeOf(bag).straps : 0)); }
  /* GUNS IN IT. A duffel off a gun shop's wall: bag.arms, a row a gun {n its name, a rounds with it}, each as much room as the
     gun is long (a rifle is 52 straps of notes, a pistol 13). They lie in it, their barrels out of the open mouth, and go
     wherever the bag goes: a shoulder, a trunk, the street, somebody else's hand. */
  const GUN = {}, _gb = THREE ? new THREE.Box3() : null, _gs = THREE ? new THREE.Vector3() : null;
  function gunIn(name) {
    let G = GUN[name]; if (G) return G;
    const e = econ(), it = e && e.ITEMS && e.ITEMS[name], id = it && it.gun || CBZ.cityGunIdOf && CBZ.cityGunIdOf(name) || name;
    let m = null; try { m = CBZ.itemAssetPickup ? CBZ.itemAssetPickup(id, { gun: id }, { kind: "gun" }) : null; } catch (err) { m = null; }
    let long = 0.6; if (m) { m.updateMatrixWorld(true); _gb.setFromObject(m).getSize(_gs); long = Math.max(_gs.x, _gs.y, _gs.z); m.traverse(function (o) { if (o.geometry) o.geometry._shared = true; if (o.material) o.material._shared = true; }); }
    return (GUN[name] = { m: m, long: long, straps: Math.max(11, Math.round(58 * long)), ax: _gs.x >= _gs.z ? "x" : "z" });
  }
  const armStraps = function (bag) { let n = 0; for (const a of bag.arms || []) n += gunIn(a.n).straps; return n; };
  const holdsAny = function (bag) { return !!bag && (bag.amount > 0 || !!(bag.arms && bag.arms.length)); };
  function armRoom(bag, name) { return !!bag && !bag.dead && !bag.goods && bag.style === "duffel" && (1 - fillOf(bag)) * makeOf(bag).straps >= gunIn(name).straps * 0.6; }
  function armPut(bag, name, rounds) { if (!bag || bag.dead || !name) return false; (bag.arms || (bag.arms = [])).push({ n: name, a: rounds | 0 }); refit(bag); return true; }
  // the one asked for by name, or the best there is
  function armTake(bag, name) {
    const L = bag && bag.arms; if (!L || !L.length) return null; const e = econ(), worth = function (a) { return e && e.buyPrice ? e.buyPrice(a.n) || 0 : 0; };
    let i = name ? L.findIndex(function (a) { return a.n === name; }) : 0; if (i < 0) return null; if (!name) for (let k = 1; k < L.length; k++) if (worth(L[k]) > worth(L[i])) i = k;
    const a = L.splice(i, 1)[0]; if (!L.length) bag.arms = null; refit(bag); return a;
  }
  // the ones that show: the last five, thrown in along it, their muzzles over the end of the mouth
  function layArms(bag) {
    const m = bag.mesh; if (!m || !THREE) return; let G = m.userData._arms; const L = bag.open && !bag.worn && bag.arms ? bag.arms.slice(-5) : [], sig = L.map(function (a) { return a.n; }).join("|");
    if (G && G.userData.sig !== sig) { m.remove(G); G = m.userData._arms = null; }
    if (!L.length) return;
    const k = m.userData._bagScale || 1, sh = CBZ.moneyBagShape ? CBZ.moneyBagShape(fillOf(bag), true, bag.make) : { mouthY: 0.24 };
    if (!G) {
      G = m.userData._arms = new THREE.Group(); G.name = "guns in it"; G.userData.sig = sig;
      L.forEach(function (a, i) {
        const g = gunIn(a.n); if (!g.m) return; const o = g.m.clone(true), T = new THREE.Group(), turn = new THREE.Group(), box = new THREE.Box3();
        if (g.ax === "x") o.rotation.y += Math.PI / 2; turn.add(o); turn.updateMatrixWorld(true); box.setFromObject(turn); o.position.x -= (box.min.x + box.max.x) / 2; o.position.y -= (box.min.y + box.max.y) / 2; o.position.z -= (box.min.z + box.max.z) / 2;
        turn.rotation.z = (i % 2 ? 1 : -1) * (0.9 + 0.12 * i); T.add(turn); T.rotation.set((i % 2 ? -1 : 1) * (g.long > 0.7 ? 0.17 : 0.06), (i - 2) * 0.05 + (i % 2 ? Math.PI : 0), 0, "YXZ"); T.position.set((i - (L.length - 1) / 2) * 0.042, (i % 3) * 0.012, (i % 2 ? -1 : 1) * Math.max(0, g.long - 0.6) * 0.3); G.add(T);
      });
      m.add(G);
    }
    G.position.y = sh.mouthY / stretch(bag) - 0.035; G.scale.set(1 / k, 1 / (k * stretch(bag)), 1 / k);
  }
  function bagRow(bag) {
    if (bag.style === "sack") return { kind: "banksack", canvas: bag.tone != null ? bag.tone : 0xc6b48c, dyed: bag.dyed ? bag._soak || 1 : 0 };
    const f = fillOf(bag);
    let q = 0;
    for (let i = 1; i < FILLS.length; i++) if (Math.abs(FILLS[i] - f) < Math.abs(FILLS[q] - f)) q = i;
    if (f > 0 && !q) q = 1;
    bag._fq = q;
    if (bag.make === "backpack") return { kind: "backpack", hex: bag.tone != null ? bag.tone : 0x4d5a68, bare: !!bag.worn, fill: FILLS[q], open: !!bag.open && !bag.worn };
    if (bag.make === "briefcase") return { kind: "stashcase", metal: true, shell: bag.tone, W: 0.37, L: 0.51, HB: 0.118, HL: 0.034, deep: 0.094, inside: "bare", kg: 3, open: bag.open ? 1.85 : 0 };
    return { kind: "moneybag", canvas: bag.tone != null ? bag.tone : 0x2f3a2c, dyed: bag.dyed ? bag._soak || 1 : 0,
      flash: bag.flash != null ? bag.flash : 0xc9a227, fill: FILLS[q], open: !!bag.open && !bag.worn, bare: !!bag.open && !bag.worn, worn: bag.worn || undefined };
  }
  // what the canvas is stretched by to be exactly as full as it is
  function stretch(bag) {
    if (!CBZ.moneyBagShape || bag.style !== "duffel" || bag.goods || bag.make) return 1;
    return CBZ.moneyBagShape(fillOf(bag), bag.open).H / CBZ.moneyBagShape(FILLS[bag._fq || 0], bag.open).H;
  }
  // how large it is drawn: said on the mesh for whoever has it (entities/carry.js), and put on it where it stands
  function sized(bag, m) { const k = m.userData._bagScale || 1; if (bag.mesh === m && (bag.arms || m.userData._arms)) layArms(bag); return (m.userData.size = [k, k * stretch(bag), k]); }
  function fit(bag) { if (bag && bag.mesh) bag.mesh.scale.fromArray(sized(bag, bag.mesh)); }
  // the mesh. `dyed`: the red a burst pack leaves in the canvas, as far as it has soaked (_soak).
  // `style === "sack"` uses the tied treasury canvas sack (bank cash room).
  function bagMesh(bag) {
    let m = null;
    if (bag.goods) {                                    // (drawn by goods.js, all of one sort in one draw: this is only where it is)
      m = new THREE.Object3D(); m.name = "a crate"; m.userData._bagScale = 1; m.userData.transient = true; m.userData.dynamic = true; m.userData._cashBag = bag.id;
      return m;
    }
    const sack = bag.style === "sack";
    const mk = CBZ.itemAssetBaked || (CBZ.itemAsset && function (k, n, r, o) { return CBZ.itemAsset(n, r, o); });
    if (bag.make === "football" && CBZ.football) m = CBZ.football.mesh();
    if (bag.style === "loose" && CBZ.moneyWork && CBZ.moneyWork.looseMesh) m = CBZ.moneyWork.looseMesh(bag);          // the very bundles that fell
    if (!m && mk) { try { m = mk(null, null, null, bag.style === "loose" ? { kind: "cashpile", amount: bag.amount } : bagRow(bag)); } catch (e) { m = null; } }
    if (!m) {
      // degrade: still a real bag-shaped object, never an invisible pickup
      m = new THREE.Group();
      const mat = sharedMat(bag.dyed ? "bagdye" : "bagcanvas", bag.dyed ? 0x7a2a26 : (sack ? 0xc6b48c : 0x2f3a2c));
      propBox(m, sack ? 0.32 : 0.34, sack ? 0.42 : 0.30, sack ? 0.30 : 0.72, mat, 0, sack ? 0.21 : 0.16, 0);
      if (!sack) propBox(m, 0.20, 0.05, 0.20, sharedMat("bagstrap", 0x171a16), 0, 0.36, 0);
    }
    const k = bag.style === "loose" ? 1 : bagScaleOf(bag);
    m.userData._bagScale = k;
    m.scale.fromArray(sized(bag, m));
    m.userData.transient = true;
    m.userData.dynamic = true;
    m.userData._cashBag = bag.id;
    return m;
  }
  /* MORE OR LESS IN IT THAN A MOMENT AGO, OR THE ZIP RUN: the same object, the
     canvas of the nearest shape stretched to exactly this fill. */
  function shape(bag) {
    if (bag.make === "football") return;
    const m = bag.mesh, row = bagRow(bag), now = bag._fq + (bag.worn || (bag.open ? "open" : "shut")) + (bag.dyed ? bag._soak || 1 : ""), b = m.userData._fit !== now && CBZ.itemAssetBaked && CBZ.itemAssetBaked(null, null, null, row);
    if (b) { m.geometry = b.geometry; m.material = b.material; m.userData.hold = b.userData.hold; m.userData._fit = now; }
  }
  function refit(bag) {
    const m = bag.mesh;
    if (!m || bag.goods || bag.style !== "duffel" || !m.isMesh) return;
    shape(bag);
    const up = m.scale.x / (m.userData._bagScale || 1), ch = CBZ.carry && CBZ.carry.who(m);
    m.userData._bagScale = bagScaleOf(bag);
    const z = sized(bag, m);
    if (ch) CBZ.carry(ch, m, Object.assign(holdOf(bag, ch), { now: true })); else m.scale.set(up * z[0], up * z[1], up * z[2]);
  }
  // dollars into it, dollars out of it: the caller has them from somewhere, or puts them somewhere
  function bagPut(bag, n, unit) {
    n = Math.max(0, Math.round(n || 0));
    if (!bag || bag.dead || !n) return 0;
    // (twenties on top of hundreds: what a strap of it is worth is what it is made of)
    if (unit && unit !== unitOf(bag)) bag.unit = (bag.amount + n) / (bag.amount / unitOf(bag) + n / unit);
    bag.amount += n; refit(bag);
    return n;
  }
  function bagDraw(bag, n) {
    n = Math.max(0, Math.min(bag ? bag.amount | 0 : 0, Math.round(n || 0)));
    if (!n || bag.dead) return 0;
    bag.amount -= n; refit(bag);
    return n;
  }
  function bagOpen(bag, open) {
    if (!bag || bag.dead || bag.style !== "duffel" || bag.goods || !!bag.open === !!open) return;
    bag.open = !!open; refit(bag);
  }
  function disposeBagMesh(mesh) {
    if (!mesh) return;
    if (mesh.userData._arms) { mesh.remove(mesh.userData._arms); mesh.userData._arms = null; }      // (the guns' shapes are everybody's)
    if (mesh.parent) mesh.parent.remove(mesh);
    if (mesh.isInstancedMesh) { mesh.dispose(); return; }                 // (its geometry is everybody's)
    mesh.traverse(function (o) {
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) o.geometry.dispose();
      if (o.material && !o.material._shared && o.material.dispose) o.material.dispose();
    });
  }
  function reskin(bag) {
    const who = CBZ.carry && bag.mesh && CBZ.carry.who(bag.mesh), parent = bag.mesh && bag.mesh.parent, root = arenaRoot();
    offBody(bag); disposeBagMesh(bag.mesh);
    bag.mesh = bagMesh(bag);
    if (who && mountOn(bag, who, true)) return;
    if (parent && !who) parent.add(bag.mesh); else if (root) root.add(bag.mesh);
    if (bag.mesh.parent) seatMesh(bag);
  }
  function seatMesh(bag) {
    if (!bag.mesh) return;
    bag.mesh.position.set(bag.x, bag.y, bag.z);
    bag.mesh.rotation.set(0, bag.rot || 0, 0);
    if (bag.tip && bag.tipT < 1) bag.mesh.quaternion.slerp(bag.tip, (1 - bag.tipT) * (1 - bag.tipT));      // (still coming over from how it was held)
    const k = bag.mesh.userData._bagScale || 1;
    fit(bag);                                              // back in world metres
    bag.mesh.updateMatrixWorld(true);
    // anchor card & touch tap right over the physical bag, not floating 0.9 m up
    bag.ay = bag.y + (bag.style === "sack" ? 0.26 : 0.22) * k;
    bag.ar = 0.28 * k;
  }
  /* ON THE BODY, by the one carrier everybody has (entities/carry.js): a duffel across the back on its
     strap, a second one by both its handles, a tied sack against the belly, a crate in both arms. What is
     in it is what it weighs. */
  const _mv = new THREE.Vector3(), _mp = new THREE.Vector3(), _ms = new THREE.Vector3();
  function holdOf(bag, ch) {
    const g0 = bag.goods, back = ch && ch._carry && ch._carry.some((H) => H.kind === "sling" && H.obj !== bag.mesh);        // (one on his back already: this one by its handles)
    if (g0 && CBZ.loads.model && !bag.mesh.userData.forEyes) bag.mesh.userData.forEyes = function () { return CBZ.loads.model(bag.goods); };
    if (g0) return { how: "arms", keep: true, hold: Object.assign({ kg: 13, how: "arms", box: [CR_W - 0.04, CR_H - 0.01, CR_D - 0.04] }, CBZ.loads.look && CBZ.loads.look(g0), g0.hold || null) };
    if (bag.make) return { how: bag.make === "backpack" && !(ch && ch._carry && ch._carry.some((H) => (H.kind === "sling" || H.kind === "back") && H.obj !== bag.mesh)) ? "back" : "hang", keep: true, hold: { kg: Math.min(26, 2 + bag.amount / unitOf(bag) * 0.1 + (bag.arms ? armStraps(bag) * 0.065 : 0)), pack: bag.make === "backpack", strapHex: 0x2b323b }, wear: bag.make === "backpack" ? (how) => dress(bag, how === "back" ? "back" : "") : null };
    return { how: bag.style === "sack" ? "arms" : back || bag.worn === "hung" ? "hang" : "sling", keep: true, hold: { kg: Math.min(26, 2 + bag.amount / unitOf(bag) * 0.1 + (bag.arms ? armStraps(bag) * 0.065 : 0)) }, wear: bag.style === "duffel" && !bag.make ? (how) => dress(bag, how === "sling" ? "slung" : "hung") : null };
  }
  function dress(bag, worn) { if ((bag.worn || "") === worn) return; bag.worn = worn; shape(bag); sized(bag, bag.mesh); }
  function mountOn(bag, ch, now) {
    return !!(CBZ.carry && ch && bag.mesh && CBZ.carry(ch, bag.mesh, Object.assign(holdOf(bag, ch), { now: !!now })));
  }
  function mountOnBody(bag) { return mountOn(bag, CBZ.playerChar); }
  const offBody = (bag) => { const ch = CBZ.carry && bag.mesh && CBZ.carry.who(bag.mesh); if (ch) CBZ.carry.drop(ch, bag.mesh, { leave: true }); if (bag.mesh && bag.mesh.parent) bag.mesh.parent.remove(bag.mesh); dress(bag, ""); };

  /* SPAWN — put `amount` dollars on the ground/shelf at (x,y,z). The CALLER
     has already moved the money out of a real balance; this file never mints.
     opts: {src, srcName, tone, flash, rot, dyed, style, onPickup} */
  function bagSpace(goods) {
    if (!bagsOn()) return false;
    let n = 0;
    for (const b of BAGS) if (!!b.goods === !!goods) n++;
    return n < (goods ? GOODS_CAP_WORLD : BAG_CAP_WORLD);
  }
  function bagSpawn(x, y, z, amount, opts) {
    if (!bagsOn()) return null;
    amount = Math.max(0, Math.round(amount || 0));
    opts = opts || {};
    if (amount <= 0 && !opts.goods && !opts.empty) return null;     // (opts.empty: a duffel somebody brought to fill)
    if (!bagSpace(opts.goods)) return null;
    const bag = {
      goods: opts.goods || null, arms: opts.arms && opts.arms.length ? opts.arms.map(function (a) { return { n: a.n, a: a.a | 0 }; }) : null,
      id: "bag" + (_bagId++), amount: amount, x: x, y: y, z: z,
      ay: y + 0.24, ar: 0.28,
      rot: opts.rot != null ? opts.rot : ((x * 7.13 + z * 3.71) % 6.2832),
      src: opts.src || null, srcName: opts.srcName || "cash",
      unit: opts.unit, note: opts.note, seed: opts.seed,                     // what it is made of: dollars in a bundle, which note
      on: opts.on || null,                                                   // lying on a counter: which way it is served, and how far in it lies
      style: opts.style || "duffel", open: !!opts.open, make: MAKES[opts.make] && opts.make !== "duffel" ? opts.make : null,
      tone: opts.tone, flash: opts.flash, dyed: !!opts.dyed,
      onPickup: typeof opts.onPickup === "function" ? opts.onPickup : null,
      carried: false, held: false, vy: 0, vx: 0, vz: 0, air: false, mesh: null,
      _pickAt: 0,
    };
    bag.mesh = bagMesh(bag);
    const root = bagRoot() || CBZ.scene;
    if (root) { root.add(bag.mesh); seatMesh(bag); }
    BAGS.push(bag);
    if (!bag.goods) { BAG_TALLY.spawned++; BAG_TALLY.value += amount; }
    return bag;
  }

  /* PAYOUT — THE ONE CALL every score makes. It is what stops each site
     choosing for itself between "physical" and "a number", and it is why the
     teller drawer and the reserve vault can share one line of code.
     Returns {bags:[…], cash:N} so a caller can say what happened. */
  function bagPayout(x, y, z, amount, opts) {
    amount = Math.max(0, Math.round(amount || 0));
    const out = { bags: [], cash: 0, total: amount };
    if (amount <= 0) return out;
    opts = opts || {};
    if (!bagsOn() || amount < (opts.min != null ? opts.min : BAG_MIN)) {
      // notes in your hand — the shipped path, byte-identical.
      if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(amount); else g.cash = (g.cash || 0) + amount;
      out.cash = amount;
      return out;
    }
    const cap = Math.max(1, Math.min(BAG_CAP_ROOM, opts.cap || BAG_CAP_ROOM));
    const n = Math.max(1, Math.min(cap, Math.ceil(amount / BAG_FILL)));
    const per = Math.floor(amount / n);
    let left = amount;
    const spots = Array.isArray(opts.spots) && opts.spots.length ? opts.spots : null;
    for (let i = 0; i < n; i++) {
      const a = (i === n - 1) ? left : per;
      left -= a;
      let bx0, by0, bz0, brot = opts.rot;
      if (spots) {
        const sp = spots[i % spots.length];
        const lap = Math.floor(i / spots.length);
        const h = CBZ.hash01 ? CBZ.hash01(sp.x + i * 0.41, sp.z - i * 0.59, "cashbag_sp") : ((i * 0.271) % 1);
        const jit = lap > 0 ? 0.22 * Math.min(2, lap) : 0;
        bx0 = sp.x + Math.cos(h * 6.2832) * jit;
        bz0 = sp.z + Math.sin(h * 6.2832) * jit;
        by0 = sp.y != null ? sp.y : y;
        if (sp.rot != null) brot = sp.rot;
      } else {
        // deterministic scatter around the drop point (a build path must never
        // draw on Math.random — CLAUDE.md's determinism law).
        const h = CBZ.hash01 ? CBZ.hash01(x + i * 0.37, z - i * 0.53, "cashbag") : ((i * 0.137) % 1);
        const h2 = CBZ.hash01 ? CBZ.hash01(x - i * 0.71, z + i * 0.29, "cashbag2") : ((i * 0.311) % 1);
        const ang = h * 6.2832, rad = (opts.spread != null ? opts.spread : 1.6) * (0.35 + h2 * 0.65);
        bx0 = x + Math.cos(ang) * rad; bz0 = z + Math.sin(ang) * rad;
        by0 = opts.onFloor === false ? y : restY(bx0, bz0, y);
      }
      const bOpts = brot !== opts.rot ? Object.assign({}, opts, { rot: brot }) : opts;
      const b = bagSpawn(bx0, by0, bz0, a, bOpts);
      if (b) out.bags.push(b); else { out.cash += a; if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(a); }
    }
    return out;
  }

  function bagNearest(px, pz, reach, py, goods) {
    if (!bagsOn() || !BAGS.length) return null;
    const r = reach || BAG_REACH, r2 = r * r;
    let best = null, bd = r2;
    for (let i = 0; i < BAGS.length; i++) {
      const b = BAGS[i];
      if (b.carried || b.air || b.car || !b.goods !== !goods) continue;
      if (py != null && Math.abs(b.y - py) > 2.4) continue;
      const dx = b.x - px, dz = b.z - pz, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }

  // a hand still on its way to this bag, or on its way down with it, lets go there and then
  function abortReach(bag) {
    const V = CBZ.verbs, who = bag && !bag._letGo && (mine(bag) ? CBZ.player : bag._cbzBy);
    if (!V || !who) return;
    const J = V.workOf ? V.workOf(who) : null, pk = V.pickupOf ? V.pickupOf(who) : null;
    bag._letGo = true;
    if (J && who === CBZ.player && (J.key === "unboot" || J.key === "setdown" || J.key === "stow")) J.stop("stopped");
    if (pk && pk.obj === bag.mesh && pk.abort) pk.abort();
    bag._letGo = false;
  }
  function bagPickup(bag) {
    if (!bagsOn() || !bag || bag.dead || bag.carried || !BAGS.includes(bag)) return false;
    if (_carried) { note(_carried.goods ? "Your hands are full." : "You've already got a bag on your shoulder, put it down first.", 1.8); return false; }
    const P = CBZ.player; if (!P || P.dead) return false;
    const MW = CBZ.moneyWork, body = !!(MW && CBZ.verbs && CBZ.verbs.work && CBZ.playerChar && CBZ.playerChar.parts && bag.mesh && !bag.goods);
    const by = bag._by || bag._cbzBy; if (body && by && by !== P) { const J = CBZ.verbs.workOf(by); if (J) J.stop("stopped"); }        // you take it from under his hands
    if (body && bag.style === "loose") return !!MW.gather(P, bag);
    if (body && bag.open && MW.shut(P, bag, function (b, cut) { if (!cut) bagPickup(b); })) return true;
    if (bag.open) bagOpen(bag, false);
    // BOTH HANDS FOR THE BAG: instead of refusing pickup whenever a firearm is
    // equipped (isAimingWeapon() is true any time a gun isn't holstered!),
    // sling/holster the weapon cleanly so grabbing a vault bag actually works.
    if (CBZ.fpsSetAim) { try { CBZ.fpsSetAim(false); } catch (e) {} }
    if (g.cityMeleeWeapon) { g.cityMeleeWeapon = null; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }
    if (CBZ.playerHolster && ((CBZ.playerArmed && CBZ.playerArmed()) || (CBZ.isAimingWeapon && CBZ.isAimingWeapon()))) {
      try { CBZ.playerHolster(true); } catch (e) {}
    }
    // out of a boot / a bed / off a seat: it stops riding the car and is a
    // bag in the world again, right where it lay, for the hand to close on
    const from = bag.car && body && bag.where === "trunk" ? { car: bag.car, where: bag.where, slot: bag.slot } : null;
    if (bag.car) unseatFromCar(bag, !!from);
    // The bag is claimed now (nobody else can take it, the hand is going for
    // it); it is TAKEN WITH A HAND (systems/verbs_pickup.js): the hand closes
    // on the handles and lifts it, the haul is yours on the grab frame, and it
    // goes up onto the shoulder when the lift ends.
    bag.carried = true; bag.held = true; bag.air = false;
    bag._pickAt = CBZ.now || 0;
    const back = bag.make === "backpack" && !_worn;
    if (back) _worn = bag; else _carried = bag;
    const took = function () {
      if (!bag.goods) BAG_TALLY.picked++;
      sfx(bag.goods ? "pickup" : "coin");
      if (bag.onPickup && !bag._pickedCb) {
        bag._pickedCb = !bag.goods;
        try { bag.onPickup(bag); } catch (e) {}
      }
      if (back) note(bag.amount ? "On your back, " + fmtB(bag.amount) + ". Your hands are free." : "On your back, empty.", 2.0);
      else if (bag.make === "football") note(bag.void ? "The codes were changed. It's only a case." : "You have the nuclear briefcase.", 2.4);
      else if (bag.make === "briefcase") note(bag.amount ? "In your hand, " + fmtB(bag.amount) + "." : "In your hand, empty.", 1.8);
      else if (!bag.goods && !bag._vaultCash) note("Hauling " + fmtB(bag.amount) + ". No sprinting, no gun. Load it in a car, keep it somewhere you own.", 2.6);
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    };
    // out of a car: over the sill into his arms first (city/moneywork.js), and on to him from there
    const put = function () { if (mine(bag) && bag.mesh && !CBZ.carry.who(bag.mesh) && !mountOnBody(bag)) bag._needMount = true; };
    // bent to it, both hands on it, up with it (systems/verbs_pickup.js: it is on him from the frame they close)
    const grab = function () {
      if (CBZ.verbs && CBZ.verbs.pickup && bag.mesh && CBZ.carry) CBZ.verbs.pickup(P, bag.mesh, { carry: holdOf(bag, CBZ.playerChar), onTaken: took, onDone: put });
      else { if (!mountOnBody(bag)) bag._needMount = true; took(); }
    };
    const lost = function (cut) {
      if (!mine(bag)) return;
      if (cut === "far") { seatMesh(bag); grab(); }                    // (no room to stand behind it: from where he is, as it always went)
      else { unhand(bag); bag.carried = false; seatBag(bag, from); }
    };
    if (from && body && CBZ.carry && MW.unboot(P, bag, from.car, { took: took, up: put, lost: lost })) return true;
    if (from) seatMesh(bag);
    grab();
    return true;
  }

  /* IT FALLS: out of a pair of hands or off a shoulder, from exactly where it
     is, turning over as it goes. */
  const _fq = new THREE.Quaternion();
  function bagFall(bag, vx, vy, vz) {
    if (!bag || bag.dead) return null;
    abortReach(bag); unhand(bag);
    const m = bag.mesh, root = bagRoot() || CBZ.scene;
    bag.carried = false; bag._cbzBy = null; bag.kept = null; bag.car = null; bag._needMount = false;
    if (m) {
      m.updateWorldMatrix(true, false);
      m.matrixWorld.decompose(_mp, _fq, _ms);
      offBody(bag);
      if (root) root.add(m);
      m.visible = true;
      bag.x = _mp.x; bag.z = _mp.z; bag.y = Math.max(_mp.y, restY(_mp.x, _mp.z, _mp.y));
      _mv.set(0, 0, 1).applyQuaternion(_fq);
      bag.rot = Math.atan2(_mv.x, _mv.z);
      bag.tip = (bag.tip || new THREE.Quaternion()).copy(_fq); bag.tipT = 0;
    }
    bag.vx = vx || 0; bag.vy = vy || 0; bag.vz = vz || 0; bag.air = true;
    seatMesh(bag);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return bag;
  }

  /* THE BAG ON YOUR SHOULDER IS SOLID. It hangs outboard of the right
     shoulder and down the back, past the 0.38 m body circle, so it used to
     slide through door jambs, walls and the teller glass while you walked.
     Now its own footprint (measured off the mesh, a circle round its middle)
     is pushed out of anything solid in its height band, and the push is
     yours: the bag catches the jamb and turns you off it, like a real one. */
  const BAG_R = 0.17;
  const _bagSw = { hit: false, t: 1, x: 0, z: 0, nx: 0, nz: 0, c: null };
  const _bbx = new THREE.Box3(), _bc = new THREE.Vector3(), _bgp = new THREE.Vector3(), _bprobe = new THREE.Vector3();
  function bagBody(bag, P) {
    const ch = CBZ.playerChar;
    if (!bag.mesh || !bag.mesh.parent || !ch || !ch.group || !CBZ.collideSlide || P.driving) return;
    if (CBZ.carry && CBZ.carry.who(bag.mesh) !== ch) return;               // (out of his hands already, on its way to its place)
    // where the bag hangs relative to the body, from the last drawn pose
    _bbx.setFromObject(bag.mesh);
    if (_bbx.isEmpty()) return;
    _bbx.getCenter(_bc);
    ch.group.getWorldPosition(_bgp);
    const ox = _bc.x - _bgp.x, oz = _bc.z - _bgp.z;
    if (ox * ox + oz * oz > 1.0) return;               // a stale pose (teleport, first frame)
    const y0 = P.pos.y + (_bbx.min.y - _bgp.y), y1 = P.pos.y + (_bbx.max.y - _bgp.y);
    const r = Math.min(BAG_R, 0.5 * Math.min(_bbx.max.x - _bbx.min.x, _bbx.max.z - _bbx.min.z) + 0.04);
    _bprobe.set(P.pos.x + ox, P.pos.y, P.pos.z + oz);
    const bx = _bprobe.x, bz = _bprobe.z;
    CBZ.collideSlide(_bprobe, r, Math.max(y0, P.pos.y + 0.42), y1);
    const dx = _bprobe.x - bx, dz = _bprobe.z - bz;
    if (dx * dx + dz * dz < 1e-8) return;
    P.pos.x += dx; P.pos.z += dz;
    // and the body itself stays out of the wall on the other side
    _bprobe.set(P.pos.x, P.pos.y, P.pos.z);
    CBZ.collideSlide(_bprobe, P.radius || 0.38, P.pos.y + 0.42, P.pos.y + 1.7);
    P.pos.x = _bprobe.x; P.pos.z = _bprobe.z;
  }

  /* where it can be set down: in front of him, else beside or behind him (yaw:
     which way he turns for it); never THROUGH a closed door, a wall or a car or
     down an elevator shaft; at his own feet if there is no room at all */
  const _dsC = [], TRY_DOWN = [[0, 0.85], [0, 0.58], [-1.57, 0.62], [1.57, 0.62], [3.14, 0.66]];
  function downSpot(px, py, pz, yaw) {
    const at = { x: px, y: restY(px, pz, py), z: pz, yaw: yaw };
    for (let i = 0; i < TRY_DOWN.length; i++) {
      const a = yaw + TRY_DOWN[i][0], d = TRY_DOWN[i][1], fx = Math.sin(a), fz = Math.cos(a), tx = px + fx * d, tz = pz + fz * d;
      let blocked = false;
      if (CBZ.rayColliders) { try { blocked = !!CBZ.rayColliders(px, py + 0.55, pz, fx, 0, fz, d + 0.22, null, { noCam: true }); } catch (e) {} }
      if (!blocked && CBZ.carCollidersNear) blocked = CBZ.carCollidersNear(tx, tz, 0.24, null, _dsC).length > 0;
      if (blocked) continue;
      const ty = restY(tx, tz, py);
      if (Math.abs(ty - py) > 1.35) continue;
      at.x = tx; at.z = tz; at.y = ty; at.yaw = a;
      return at;
    }
    if (Math.abs(at.y - py) > 1.35) at.y = py;
    return at;
  }
  /* PUT DOWN, by hand (systems/verbs_pickup.js): off him and onto the floor in
     front of him, or to o.at {x, y, z, yaw}. o: onPlaced, onDone */
  function handDown(bag, who, px, py, pz, yaw, o) {
    const V = CBZ.verbs, ch = bag && bag.mesh && CBZ.carry && CBZ.carry.who(bag.mesh);
    if (!ch || !V || !V.putDown) return false;
    const to = o && o.at, at = to || downSpot(px, py, pz, yaw), rot = to ? to.yaw : at.yaw + (bag.goods ? 0 : 1.45);
    return !!V.putDown(who, bag.mesh, { x: at.x, y: at.y, z: at.z, yaw: rot, root: bagRoot() || CBZ.scene }, { carry: true, onPlaced: function () { bag._letGo = true; if (!bag.dead) layDown(bag, at.x, at.y, at.z, rot); bag._letGo = false; if (o && o.onPlaced) o.onPlaced(bag); }, onDone: o && o.onDone });
  }
  function bagDown() {
    const bag = onMe(), P = CBZ.player, G = CBZ.playerChar && CBZ.playerChar.group;
    if (!bag) return null;
    if (CBZ.verbs && CBZ.verbs.workOf && CBZ.verbs.workOf(P)) return null;                          // (his hands are full of it)
    if (!bag.goods && P && !P.driving && handDown(bag, P, P.pos.x, P.pos.y || 0, P.pos.z, G ? G.rotation.y : 0)) return bag;
    return bagRelease(false);
  }
  // in nobody's hands, on nobody's back and in no car: whoever asks puts it somewhere
  function letGo(b) {
    if (mine(b)) { abortReach(b); unhand(b); }
    if (b.car) unseatFromCar(b);
    offBody(b);
    const root = bagRoot() || CBZ.scene; if (root && b.mesh) { root.add(b.mesh); b.mesh.visible = true; }
    b.by = null; b._cbzBy = null; b.kept = null; b.carried = false; b.air = false; b.fly = null; b.tipT = 1; b._needMount = false;
    b.vx = b.vy = b.vz = 0;
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return b;
  }
  // and there it lies
  function layDown(b, x, y, z, rot) { letGo(b); b.x = x; b.y = y; b.z = z; b.rot = rot || 0; seatMesh(b); return b; }
  // put the carried bag back into the world. `vel` makes it a THROW.
  function bagRelease(vel) {
    const bag = onMe();
    if (!bag) return null;
    const P = CBZ.player;
    const yaw = (CBZ.cam && CBZ.cam.yaw) || 0;
    const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const px = P ? P.pos.x : bag.x, pz = P ? P.pos.z : bag.z;
    const py = P ? (P.pos.y || 0) : bag.y;
    letGo(bag);
    if (vel) {
      bag.x = px + fx * 0.7; bag.z = pz + fz * 0.7; bag.y = py + 1.15;
      // leaving the hands: not through the counter glass or the wall you face
      if (CBZ.sweepCircle && CBZ.sweepCircle({ x: px, z: pz }, { x: bag.x, z: bag.z }, BAG_R, bag.y, bag.y + 0.4, _bagSw)) { bag.x = _bagSw.x; bag.z = _bagSw.z; }
      bag.vx = fx * THROW_V; bag.vz = fz * THROW_V; bag.vy = THROW_UP;
      bag.air = true;
      BAG_TALLY.thrown++;
    } else {
      const at = downSpot(px, py, pz, Math.atan2(fx, fz));
      bag.x = at.x; bag.y = at.y; bag.z = at.z;
      if (bag.goods) for (let i = 0, n = 0; i < BAGS.length && n < 4; i++) {        // on another one, if one stands there: squared up on it, four high
        const b = BAGS[i]; if (b === bag || !b.goods || b.car || b.carried || b.air || Math.abs(b.y - bag.y) > 0.06 || Math.hypot(b.x - bag.x, b.z - bag.z) > 0.42 || bag.y > at.y + 1.0) continue;
        bag.x = b.x; bag.z = b.z; bag.rot = b.rot; bag.y = b.y + CR_H; n++; i = -1;
      }
      bag.vx = bag.vy = bag.vz = 0; bag.air = false;
    }
    seatMesh(bag);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return bag;
  }

  // CONSUME a bag into something else — a truck bed, a warehouse shelf, a
  // stash. THE SEAM THE NEXT WAVE EATS: it returns the dollars and destroys
  // the object, so a cargo hold can hold VALUE without this file knowing what
  // a cargo hold is.
  function bagTake(bag) {
    if (!bag) return 0;
    const amt = bag.amount | 0;
    for (const a of bag.arms || []) armYours(a);              // (the money goes where it goes; the guns in it are not lost with it)
    bag.arms = null;
    abortReach(bag); unhand(bag);
    bag.car = null; bag.where = null;
    offBody(bag); disposeBagMesh(bag.mesh);
    bag.mesh = null; bag.amount = 0; bag.dead = true;
    const i = BAGS.indexOf(bag); if (i >= 0) BAGS.splice(i, 1);
    return amt;
  }
  // a gun out of a bag is yours, with what is in it
  function armYours(a) { const e = econ(); if (e && e.add) e.add(a.n, 1); if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon(a.n); if (a.a > 0 && CBZ.cityAddAmmo) CBZ.cityAddAmmo(a.a); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); }
  // …and the ONE place a bag legitimately becomes wallet money: you handed it
  // over a counter. Nothing calls this by walking near it.
  function bagDeposit(bag) {
    const amt = bagTake(bag);
    if (amt > 0) {
      if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(amt); else g.cash = (g.cash || 0) + amt;
      BAG_TALLY.deposited += amt;
      sfx("coin");
    }
    return amt;
  }
  // A DYE PACK RUINS NOTES, IT DOES NOT DELETE THEM FROM THE UNIVERSE. The bag
  // stays; it is worth less and it LOOKS ruined, which is the point.
  function bagDye(bag, frac) {
    if (!bag || bag.dyed) return 0;
    const burn = Math.round(bag.amount * Math.max(0, Math.min(0.9, frac || 0.2)));
    bag.amount = Math.max(0, bag.amount - burn);
    bag.dyed = true; bag._soak = 0.4; bag._soakT = 0;
    BAG_TALLY.dyed++;
    reskin(bag);
    return burn;
  }

  function bagsClear() {
    for (let i = BAGS.length - 1; i >= 0; i--) { offBody(BAGS[i]); disposeBagMesh(BAGS[i].mesh); }
    BAGS.length = 0; _carried = _worn = null; _kept = false;
  }

  // how much of a given source's money the player has physically had hold of.
  // heists.js reads this instead of keeping its own abstract bag meter.
  function bagsHeldFrom(src) {
    let s = 0;
    for (let i = 0; i < BAGS.length; i++) { const b = BAGS[i]; if (b.src === src && b.held) s += b.amount; }
    return s;
  }

  /* ============================================================================
     BAGS RIDE IN VEHICLES.

     OWNER (2026-12-09): "i can grab a bag from a bank of money but i cant do
     anything with that money or put it into an open truck".

     What was here: the only vehicle a duffel could go into was a hold
     (city/vehicle_hold.js) — the van's cargo bay and the semi's trailer, in
     Gang City only. A pickup's open bed, a car's boot, an armoured truck, any
     car on the islands: nothing. Worse, getting into ANY car with a bag on
     your shoulder dropped it on the tarmac by the door (the tick's old
     `P.driving` branch), so the money could never leave the bank by road.

     THE RULE NOW: any vehicle with room takes a duffel.
       · the TRUNK is city/cartrunk.js's — the boot under a lid, the cargo
         floor behind the last row, a pickup's bed. Its measured box is packed
         with real duffels, lid and all: shut, the car's own body hides them;
         open, or in a bed, you see them.
       · the CAB is where it goes when you get in with it on your shoulder:
         on the seat beside you (or in the back of a van with no live hold).
       · bags ride the car's frame every frame, so they go where it goes;
         a car that leaves the world (scrapped, chopped, cleared) leaves its
         bags on the road where it was — money is never deleted by a despawn.
     Taking one out is the ordinary pickup: the hand closes on it in the box.
     ========================================================================== */
  // one duffel's footprint at the scale it is packed at (bagMesh's fallback
  // box is 0.34 x 0.30 x 0.72, times IN_K)
  const IN_K = 1.12;
  const CAB_CAP = 2, VAN_CAP = 16;
  const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _yAx = new THREE.Vector3(0, 1, 0), _xAx = new THREE.Vector3(1, 0, 0);

  function carFrame(car) {
    if (CBZ.carTrunk && CBZ.carTrunk.frame) return CBZ.carTrunk.frame(car);
    const grp = car && car.group;
    return grp ? ((grp.userData && grp.userData.carVisual) || grp) : null;
  }
  function carDims(car) {
    return (car && (car._visualDims || car.dims || (car.group && car.group.userData && car.group.userData.vehicleDims))) ||
      { width: 2, length: 4.6, height: 1.5 };
  }
  function isTwoWheeler(car) {
    const feel = car && car._playerCarFeel;
    if (feel && feel.class === "motorcycle") return true;
    const bk = String((car && (car._bk || (car.group && car.group.userData && car.group.userData.bodyKind))) || "");
    if (/moto|bike/.test(bk)) return true;
    return carDims(car).width < 1.2;
  }
  // in the world at all: a record the city still has, a body still in a scene
  function carLive(car) {
    return !!(car && !car._scrapped && car.group && car.group.parent &&
      CBZ.cityCars && CBZ.cityCars.indexOf(car) >= 0);
  }
  function carSpeed(car) {
    const s = Math.hypot(car.vx || 0, car.vz || 0);
    return s > 0.01 ? s : Math.abs(car.v || 0);
  }

  // pack a measured box with duffel slots, in the car frame's own metres.
  // A DUFFEL IS SOFT: it packs down to the smallest bag's size (k 0.86) to
  // fit a box, so a saloon's boot takes two or three like a real one, not one.
  const DUF_W = 0.355, DUF_L = 0.75, DUF_H = 0.31, K_MIN = 0.86;
  function packBox(T) {
    const halfX = T.tubX != null ? Math.min(T.halfX, T.tubX - 0.02) : T.halfX;
    const W = Math.max(0, halfX * 2 - 0.06);
    const z0 = (T.z0 != null ? T.z0 : T.zc - T.depth / 2) + 0.03;
    const z1 = (T.z1 != null ? T.z1 : T.zc + T.depth / 2) - 0.03;
    const D = Math.max(0, z1 - z0);
    const top = T.topY != null ? T.topY : T.floorY + 0.42;
    // ACROSS the car (long axis on X) or ALONG it — whichever fits more
    const ac = Math.floor(W / (DUF_L * K_MIN)), ar = Math.floor(D / (DUF_W * K_MIN));
    const lc = Math.floor(W / (DUF_W * K_MIN)), lr = Math.floor(D / (DUF_L * K_MIN));
    let across = ac * ar >= lc * lr, cols = across ? ac : lc, rows = across ? ar : lr;
    if (cols * rows < 1) { across = W >= D; cols = rows = 1; }
    // the pitch each slot really has, and the size a bag packs down to in it
    const pw = W / cols, pd = D / rows;
    const pL = across ? pw : pd, pW = across ? pd : pw;
    // (and under the lid: a shallow boot packs it flatter)
    const k = Math.max(0.55, Math.min(IN_K, pL / DUF_L, pW / DUF_W, (top - T.floorY - 0.03) / DUF_H));
    const lh = DUF_H * k + 0.01;
    const layers = Math.max(1, Math.min(T.kind === "bed" ? 2 : 3, Math.floor((top - T.floorY - 0.02) / lh)));
    const slots = [];
    for (let l = 0; l < layers; l++) {
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          slots.push({
            x: -W / 2 + pw * (c + 0.5), z: z0 + pd * (r + 0.5),
            y: T.floorY + 0.005 + l * lh,
            yaw: across ? Math.PI / 2 : 0,
          });
        }
      }
    }
    return { kind: T.kind, lid: !!T.lid, k: k, hidden: false, slots: slots };
  }
  // what this car can carry, measured once per body (a body swap re-measures)
  function cargoOf(car) {
    if (!car || !car.group || isTwoWheeler(car)) return null;
    const f = carFrame(car);
    if (!f) return null;
    if (car._bagCargo && car._bagCargo.f === f) return car._bagCargo;
    const T = CBZ.carTrunk && CBZ.carTrunk.of ? CBZ.carTrunk.of(car) : null;
    const d = carDims(car);
    // (by its body too: the Hauler measures five metres and a hand less than the line, and a van with twenty-eight places took one crate)
    const big = d.length > 5.2 || (d.height || 0) > 2.1 || /van|truck|bus|box/i.test(String(car.body || (car.model && car.model.body) || ""));
    let trunk = (T && T.halfX > 0.2 && T.depth > 0.25) ? packBox(T) : null;
    if (trunk && !trunk.slots.length) trunk = null;
    // the CAB: the seat beside the driver. A van/truck with no measured trunk
    // carries its load in the back the same way, out of sight behind panels.
    const cabSlots = [];
    const n = (!trunk && big) ? VAN_CAP : CAB_CAP;
    for (let i = 0; i < n; i++) cabSlots.push({ x: 0, y: 0.55 + (i % 4) * 0.05, z: -0.2 - Math.floor(i / 4) * 0.3, yaw: 0 });
    const cab = { kind: big && !trunk ? "back" : "cab", lid: false, k: IN_K, hidden: true, slots: cabSlots };
    // A SEMITRAILER IS NOT A LONG VAN. Its hold is a room behind the tractor (playercars.js holdSpec: deck .95, z -7.2 to 2.2): its crates
    // stand along both walls, two high, with a way between them, so that one can walk in and see what one drives
    if (car.style === "semi" || car.body === "semi") {
      const slots = [];
      for (let r = 0; r < 14; r++) for (let l = 0; l < 2; l++) for (const s of [-1, 1]) slots.push({ x: s * 0.86, z: 1.85 - r * 0.62, y: 0.96 + l * CR_H, yaw: Math.PI / 2 });
      car._bagCargo = { f: f, trunk: null, cab: cab, ctrunk: null, ccab: { kind: "back", lid: false, k: 1, hidden: false, slots: slots } };
      return car._bagCargo;
    }
    car._bagCargo = { f: f, trunk: trunk, cab: cab, ctrunk: trunk ? packCrates(T) : null,
      ccab: big && !trunk ? packCrates({ kind: "back", halfX: d.width / 2 - 0.17, z0: -d.length / 2 + 0.3, z1: Math.min(0.35, d.length * 0.06), floorY: 0.58, topY: Math.min(1.72, (d.height || 2) - 0.3) })
        : { kind: "cab", lid: false, k: 1, hidden: true, slots: [{ x: 0, y: 0.5, z: -0.2, yaw: 0 }] } };
    return car._bagCargo;
  }
  // a crate does not give: so many as stand there, two high in an open bed and three in a van
  const CR_W = 0.6, CR_D = 0.44, CR_H = 0.38;
  function packCrates(T) {
    const halfX = T.tubX != null && T.kind !== "bed" ? Math.min(T.halfX, T.tubX) : T.halfX, W = halfX * 2, z0 = T.z0 != null ? T.z0 : T.zc - T.depth / 2, z1 = T.z1 != null ? T.z1 : T.zc + T.depth / 2, D = z1 - z0;
    let cols = Math.floor((W + 0.03) / CR_W), rows = Math.floor((D + 0.03) / CR_D), yaw = 0;
    const c2 = Math.floor((W + 0.03) / CR_D), r2 = Math.floor((D + 0.03) / CR_W); if (c2 * r2 > cols * rows) { cols = c2; rows = r2; yaw = Math.PI / 2; }
    let k = 1; if (cols * rows < 1) { cols = rows = 1; k = Math.max(0.6, Math.min(1, W / CR_W, D / CR_D)); }
    const layers = T.kind === "bed" ? 2 : T.kind === "back" ? Math.max(1, Math.min(3, Math.floor((T.topY - T.floorY) / CR_H))) : 1, slots = [], pw = Math.min(W / cols, (yaw ? CR_D : CR_W) + 0.05), pd = Math.min(D / rows, (yaw ? CR_W : CR_D) + 0.05);
    // (from the cab back, so that the last one in is the first one out)
    for (let l = 0; l < layers; l++) for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) slots.push({ x: (c - (cols - 1) / 2) * pw, z: z1 - pd * (r + 0.5) - 0.02, y: T.floorY + 0.01 + l * CR_H, yaw: yaw });
    return { kind: T.kind, lid: !!T.lid, k: k, hidden: false, slots: slots.slice(0, 28) };
  }
  // the slots this one goes into; null where the other sort lies already
  function slotsOf(C, where, goods) { return goods ? (where === "trunk" ? C.ctrunk : C.ccab) : where === "trunk" ? C.trunk : C.cab; }
  function other(car, where, goods) { for (let i = 0; i < BAGS.length; i++) { const b = BAGS[i]; if (b.car === car && b.where === where && !b.goods !== !goods) return true; } return false; }
  function inVehicle(car, where) {
    const out = [];
    for (let i = 0; i < BAGS.length; i++) {
      const b = BAGS[i];
      if (b.car === car && (!where || b.where === where)) out.push(b);
    }
    return out;
  }
  function freeSlot(car, where, n) {
    const used = {};
    for (let i = 0; i < BAGS.length; i++) { const b = BAGS[i], K = b.car ? b : b.kept; if (K && K.car === car && K.where === where) used[K.slot] = 1; }
    for (let i = 0; i < n; i++) if (!used[i]) return i;
    return -1;
  }
  function lidShut(car) {
    const C = cargoOf(car);
    if (!C || !C.trunk || !C.trunk.lid) return false;
    const t = CBZ.carTrunk && CBZ.carTrunk.openT ? CBZ.carTrunk.openT(car) : 1;
    return t < 0.6;
  }
  // where a bag lies in a slot, in the world as the car stands; returns the size it is packed down to
  function slotPose(bag, sp, i, f, p, q) {
    const s = sp.slots[i], k = Math.min((bag.mesh && bag.mesh.userData._bagScale) || 1, sp.k);
    f.updateWorldMatrix(true, false);
    f.getWorldQuaternion(_q1);
    q.copy(_q1).multiply(_q2.setFromAxisAngle(_yAx, s.yaw));
    if (bag.style === "sack") {
      // A TIED SACK STANDS 0.42 m: packed, it is laid on its side (0.30 high,
      // 0.42 long), its middle on the slot's, so it fits the same layer a
      // duffel does and never pokes up through a boot lid
      const dz = 0.21 * k;
      p.set(s.x + Math.sin(s.yaw) * dz, s.y + 0.15 * k, s.z + Math.cos(s.yaw) * dz);
      q.multiply(_q2.setFromAxisAngle(_xAx, -Math.PI / 2));
    } else p.set(s.x, s.y, s.z);
    p.applyMatrix4(f.matrixWorld);
    return k;
  }
  // put a bag's mesh where its slot is in the car right now
  function seatInCar(bag, dt) {
    const car = bag.car, C = cargoOf(car);
    const sp = C && slotsOf(C, bag.where, bag.goods);
    const f = carFrame(car);
    if (!sp || !f || !bag.mesh) return false;
    if (bag.slot >= sp.slots.length) {
      // the body was swapped for one with a smaller box: re-pack, else ride in the cab
      const i = freeSlot(car, bag.where, sp.slots.length);
      if (i >= 0) bag.slot = i;
      else { const j = freeSlot(car, "cab", slotsOf(C, "cab", bag.goods).slots.length); if (j < 0) return false; bag.where = "cab"; bag.slot = j; return seatInCar(bag); }
    }
    const s = sp.slots[bag.slot], k = slotPose(bag, sp, bag.slot, f, _mv, bag.mesh.quaternion);
    bag.mesh.position.copy(_mv);
    bag.mesh.scale.set(k, k * stretch(bag), k);
    bag.ay = _mv.y + 0.18 * k; bag.ar = 0.28 * k;
    // shut in a boot it is hidden by the car's own body (cartrunk.js's rule
    // for a man in there); on a seat or behind a van's panels it is out of view
    // DRAWN WHEN THE CAR IS: a parked car past 26 m is drawn as an instance
    // (city/carinstances.js) with its own group hidden — the bed's load must
    // stay in it, not vanish; a car asleep past the fog takes its load with it.
    const drawn = !car._sleep && (car._proxy || (car.group.visible !== false && f.visible !== false));
    bag.mesh.visible = !sp.hidden && drawn;
    // handed up onto it: from where it stood, over the edge, into its place
    if (bag.fly) { const F = bag.fly, s0 = Math.min(1, F.t += (dt || 0) / F.d), e = s0 * s0 * (3 - 2 * s0); if (s0 >= 1) { bag.fly = null; sfx("thud"); } else if (s0 > 0) { _mv.set(F.x + (_mv.x - F.x) * e, F.y + (_mv.y - F.y) * e + Math.sin(s0 * Math.PI) * F.h, F.z + (_mv.z - F.z) * e); bag.mesh.position.copy(_mv); bag.mesh.visible = drawn; } else { _mv.set(F.x, F.y, F.z); bag.mesh.position.copy(_mv); bag.mesh.quaternion.setFromAxisAngle(_yAx, bag.rot || 0); } }
    bag.x = _mv.x; bag.y = _mv.y; bag.z = _mv.z;
    bag.rot = car.group.rotation.y + s.yaw;
    return true;
  }
  function unseatFromCar(bag, byHand) {
    bag.car = null; bag.where = null; bag.slot = -1;
    if (byHand) { if (bag.mesh) bag.mesh.visible = true; return; }
    if (bag.mesh) {
      bag.mesh.rotation.set(0, bag.rot || 0, 0);
      fit(bag);
      bag.mesh.visible = true;
    }
  }
  // the car left the world: its bags are left on the road where it stood
  function spillFromCar(bag) {
    unseatFromCar(bag);
    bag.y = restY(bag.x, bag.z, bag.y);
    bag.vx = bag.vy = bag.vz = 0; bag.air = false;
    seatMesh(bag);
  }

  /* A PLACE IN A VEHICLE, kept for this bag until it lies there: {car, where,
     slot, shut (the lid is down over it), at(p, q) where it will lie in the
     world -> the size it packs down to}. Or the reason why there is none. */
  function berth(bag, car, where) {
    if (!bag || bag.dead) return "none";
    if (!car || !carLive(car)) return "nocar";
    const C = cargoOf(car);
    if (!C) return "noroom";
    if (where === "trunk" && !C.trunk) where = "cab";
    const sp = slotsOf(C, where, bag.goods);
    if (other(car, where, bag.goods)) return "full";
    if (where === "trunk" && CBZ.carTrunk && CBZ.carTrunk.holds && CBZ.carTrunk.holds(car).length) return "body";
    bag.kept = null;
    const i = freeSlot(car, where, sp.slots.length);
    if (i < 0) return "full";
    return bag.kept = { car: car, where: where, slot: i, hidden: sp.hidden, shut: where === "trunk" && lidShut(car),
      at: function (p, q) { const f = carFrame(car); return f && carLive(car) ? slotPose(bag, sp, i, f, p, q) : 0; } };
  }
  // and there it lies, off whoever's shoulder it was on
  function seatBag(bag, K) {
    letGo(bag);
    bag.car = K.car; bag.where = K.where; bag.slot = K.slot;
    seatInCar(bag);
    if (!bag.goods) BAG_TALLY.loaded++;
    return true;
  }
  /* LOAD the bag on your shoulder into a vehicle. where: "trunk" (the box a
     lid or a bed closes over) or "cab" (you got in with it). Money goes into a
     trunk by hand, lid and all (city/moneywork.js). Returns true, or a reason
     string the caller can say. */
  function bagLoad(car, where) {
    const bag = onMe(), K = bag ? berth(bag, car, where) : "nobag";
    if (typeof K === "string") return K;
    const MW = CBZ.moneyWork;
    // (no room to stand behind it, a wall or the next car's bumper: over its corner and in, as it always went)
    const tight = function (cut) { if (cut !== "far" || !mine(bag) || !carLive(car)) return; if (lidShut(car)) CBZ.carTrunk.lid(car, 1); seatBag(bag, K); };
    if (K.where === "trunk" && !bag.goods && MW && MW.stow && MW.stow(CBZ.player, bag, K, { kept: tight })) return true;
    if (K.shut) { bag.kept = null; return "shut"; }
    return seatBag(bag, K);
  }
  /* WHERE WOULD IT GO? The stopped vehicle at your elbow that can take the bag
     on your shoulder: its trunk if you are at the back of it, else the seat. */
  function loadSpotNear(px, pz, py) {
    const cars = CBZ.cityCars;
    if (!cars || !cars.length) return null;
    let best = null, bd = Infinity;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      // (NOT gated on group.visible: a parked car is drawn as an instance with
      // its group hidden — city/carinstances.js — and is just as loadable)
      if (!c || c.player || c.dead || !c.pos || !c.group || c._cineLocked) continue;
      const dx = c.pos.x - px, dz = c.pos.z - pz;
      if (dx * dx + dz * dz > 81) continue;
      if (py != null && Math.abs((c.pos.y || 0) - py) > 2.4) continue;
      if (carSpeed(c) > 1.0) continue;
      // somebody's at the wheel of it: not your car to load
      if (!(c.owned || c.stolen) && ((c.npcDriver && !c.npcDriver.dead) || (CBZ.carNpcDriven && CBZ.carNpcDriven(c)))) continue;
      const C = cargoOf(c);
      if (!C) continue;
      let d = Infinity, where = null;
      const st = C.trunk && CBZ.carTrunk && CBZ.carTrunk.standAt ? CBZ.carTrunk.standAt(c) : null;
      if (st) { d = Math.hypot(st.x - px, st.z - pz); where = "trunk"; if (d > 2.2) { d = Infinity; where = null; } }
      if (!where) {
        // beside it: within reach of its flank
        const dm = carDims(c), h = c.group.rotation.y;
        const lx = dx * -Math.cos(h) - dz * -Math.sin(h), lz = dx * -Math.sin(h) + dz * -Math.cos(h);
        const ox = Math.max(0, Math.abs(lx) - dm.width / 2), oz = Math.max(0, Math.abs(lz) - dm.length / 2);
        const e = Math.hypot(ox, oz);
        if (e < 1.6) { d = e + 0.5; where = "cab"; }
      }
      if (where && d < bd) { bd = d; best = { car: c, where: where }; }
    }
    return best;
  }
  // the nearest bag riding in a vehicle that you could reach in and lift out
  function inVehicleNearest(px, pz, reach, py, goods) {
    let best = null, bd = Infinity;
    for (let i = 0; i < BAGS.length; i++) {
      const b = BAGS[i];
      if (!b.car || b.carried || b.fly || !b.goods !== !goods) continue;
      // the load in the back of a van rides at its middle: reach in from its doors
      const C = b.where === "cab" ? cargoOf(b.car) : null;
      const r = (reach || 2.6) + (C && C.cab.kind === "back" ? 1.0 : 0);
      const dx0 = b.x - px, dz0 = b.z - pz;
      if (dx0 * dx0 + dz0 * dz0 > r * r) continue;
      if (b.car.player) continue;                          // it's moving with you in it
      if (carSpeed(b.car) > 1.0) continue;
      if (py != null && Math.abs(b.y - py) > 2.6) continue;
      if (b.where === "trunk" && lidShut(b.car)) continue;  // open the lid first (cartrunk.js's [E] pin)
      const dx = b.x - px, dz = b.z - pz, d = dx * dx + dz * dz;
      if (d < bd) { bd = d; best = b; }
    }
    return best;
  }
  function placeName(bag) {
    if (!bag || !bag.car) return "";
    const C = cargoOf(bag.car);
    if (bag.where === "cab") return C && C.cab.kind === "back" ? "in the back" : "on the seat";
    const k = C && C.trunk ? C.trunk.kind : "boot";
    return k === "bed" ? "in the bed" : k === "gate" ? "in the back" : "in the boot";
  }

  /* TAKE A STACK. Below BAG_MIN money is notes in your pocket (the header's
     physical fact: ~$25k is what a jacket carries), so you can open a duffel
     and take a pocketful out to SPEND. It is a deliberate verb, one stack a
     press, never a walk-over — a $500k bag is twenty-five handfuls, which is
     why the duffel itself (and a truck, and a place to keep it) is still how
     big money moves. The bag is lighter and smaller by exactly what you took;
     the last stack empties it and the canvas is gone. */
  const STACK = 20000;
  function bagSkim(bag, want) {
    if (!bag || bag.dead || bag.air) return 0;
    const n = Math.min(bag.amount | 0, Math.max(1, want || STACK));
    if (n <= 0) return 0;
    bag.amount -= n;
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(n); else g.cash = (g.cash || 0) + n;
    BAG_TALLY.skimmed += n;
    sfx("coin");
    if (bag.amount <= 0) {
      bagTake(bag);
      note("Pocketed the last " + fmtB(n) + ". The bag's empty.", 2.0);
    } else {
      const m = bag.mesh, ch = m && CBZ.carry && CBZ.carry.who(m);
      if (bag.style === "duffel") refit(bag);
      else if (m) { m.userData._bagScale = bagScaleOf(bag); if (ch) { sized(bag, m); mountOn(bag, ch, true); } else if (!bag.car) fit(bag); }
      note("Pocketed " + fmtB(n) + " · " + fmtB(bag.amount) + " left in the bag.", 2.0);
    }
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    return n;
  }

  // AFTER every car has moved this frame (player drive 11, traffic 37, the
  // collision pass 37.6, late fleet ticks 55.x): bags in vehicles ride them.
  CBZ.onUpdate(58.2, function (dt) {
    if (!BAGS.length) return;
    for (let i = BAGS.length - 1; i >= 0; i--) {
      const b = BAGS[i];
      if (!b.car) continue;
      if (!carLive(b.car)) { spillFromCar(b); continue; }
      if (!seatInCar(b, dt)) { spillFromCar(b); continue; }
      // ON ITS SIDE, OR ON ITS ROOF, AN OPEN BED HOLDS NOTHING (a boot and a van are shut)
      const K = b.car._crash, a = K && K.a ? Math.abs(Math.atan2(Math.sin(K.a), Math.cos(K.a))) : 0;
      if (a > 0.95 && b.where === "trunk" && !b.fly && b.car._bagCargo && b.car._bagCargo.trunk && b.car._bagCargo.trunk.kind === "bed") hurl(b, b.car);
    }
  });
  // off the back of a car that is going somewhere: each its own way
  function hurl(b, car) {
    const h = CBZ.hash01 ? CBZ.hash01(b.x + b.slot * 1.7, b.z, "hurl") : 0.5, a = h * 6.2832;
    unseatFromCar(b); b.vx = (car.vx || 0) * 0.7 + Math.cos(a) * 1.8; b.vz = (car.vz || 0) * 0.7 + Math.sin(a) * 1.8; b.vy = 2.2 + h * 1.6; b.y += 0.15; b.air = true; seatMesh(b);
  }

  /* A BAG YOU BOUGHT IS A BAG YOU HAVE, not a word in a list of things: the pack goes on your back at the counter, a case or a
     folded duffel into your hand. (city/economy.js ITEMS; a second pack stays in its paper until the first is off.) */
  function wearNew(make, o) {
    const P = CBZ.player; if (!P || P.dead || !CBZ.playerChar || !bagSpace(false)) return null;
    if (make === "backpack" ? _worn : _carried) return null;
    const b = bagSpawn(P.pos.x, P.pos.y || 0, P.pos.z, (o && o.amount) || 0, Object.assign({ empty: true, make: make, srcName: "yours" }, o)); if (!b) return null;
    b.carried = b.held = true; b._pickAt = CBZ.now || 0; if (make === "backpack") _worn = b; else _carried = b;
    if (!mountOn(b, CBZ.playerChar, true)) b._needMount = true;
    return b;
  }
  /* WITH YOU, STILL, WHEN YOU COME BACK: what is on you is written into the world ledger, a line each, and is on you again.
     (`_kept`: this world's has been read) */
  let _kept = false, _keepT = 0;
  function keep(dt) {
    const P = CBZ.player, W = g.cityWorld; if (!playing() || !W || !P || P.dead || CBZ.net && CBZ.net.guest && CBZ.net.guest() || !CBZ.playerChar || !CBZ.playerChar.group || !CBZ.playerChar.group.parent) return;
    if ((_keepT += dt) < 0.6) return; _keepT = 0;
    if (!_kept) { _kept = true; for (const r of W.bagsOnYou || []) if (MAKES[r.make] && (r.amount > 0 || r.arms || r.make !== "duffel")) wearNew(r.make, { arms: r.arms, amount: r.amount | 0, unit: r.unit, note: r.note, tone: r.tone, dyed: !!r.dyed }); }
    const row = (b) => ({ make: b.make || "duffel", amount: b.amount | 0, unit: b.unit, note: b.note, tone: b.tone, dyed: b.dyed || undefined, arms: b.arms ? b.arms.map((a) => ({ n: a.n, a: a.a })) : undefined });
    W.bagsOnYou = [_worn, _carried].filter((b) => b && !b.goods && b.style === "duffel").map(row);
    const E = econ(); if (!E || !E.count || !E.take) return;
    for (const k in MAKES) if (E.count(MAKES[k].item) > 0 && !(k === "backpack" ? _worn : onMyHands()) && !(CBZ.verbs && CBZ.verbs.workOf && CBZ.verbs.workOf(P))) { E.take(MAKES[k].item, 1); wearNew(k); break; }
  }
  // (his hands are taken: by another bag, by a gun, by a wheel)
  function onMyHands() { const P = CBZ.player; return !!(_carried || P.driving || CBZ.playerArmed && CBZ.playerArmed()); }
  /* ACROSS TO SOMEBODY ELSE, by its handle (entities/carry.js give). `from`/`to`: a person, or CBZ.player. `bag`: one there is, or
     a number of dollars that the caller has already taken out of what `from` has. -> the bag; it is `to`'s when `o.done` is
     called. What the player is given is in his hand (a pack on his back); what somebody else is given goes with him, and if he
     goes down it falls out of his hand. `o.lost(n)`: then, for whoever counted the money as his already. */
  function bagGive(from, to, bag, make, o) {
    o = o || {}; const P = CBZ.player, you = (p) => p === P || p === "player" || !!p && (p.isPlayer || CBZ.city && CBZ.city.playerActor === p), chOf = (p) => you(p) ? CBZ.playerChar : p && p.char, A = you(from) ? P : from, B = you(to) ? P : to, pos = A.pos;
    if (typeof bag === "number") {
      bag = bagSpawn(pos.x, pos.y || 0, pos.z, bag, { make: make || (bag <= 1e6 ? "briefcase" : "duffel"), unit: 10000, note: 0, srcName: o.srcName || "money", tone: o.tone }); if (!bag) return null;
      bag.carried = true; if (!mountOn(bag, chOf(A), true)) { bag.carried = false; }
    } else { abortReach(bag); unhand(bag); if (A !== P && A._bagInHand === bag) A._bagInHand = null; }
    bag._lost = o.lost || null;
    const end = function () {
      if (bag.dead) return;
      if (you(B)) { offBody(bag); const r = bagRoot() || CBZ.scene; if (r) r.add(bag.mesh); bag.carried = true; bag._cbzBy = null; bag._pickAt = CBZ.now || 0; if (_carried) { layDown(bag, P.pos.x, P.pos.y || 0, P.pos.z, 0); } else { if (bag.make === "backpack" && !_worn) _worn = bag; else _carried = bag; if (!mountOn(bag, CBZ.playerChar, false)) bag._needMount = true; } }
      else { bag._cbzBy = B; bag.carried = true; if (B.char && CBZ.carry && CBZ.carry.who(bag.mesh) !== B.char) mountOn(bag, B.char, false); B._bagInHand = bag; }
      if (o.done) o.done(bag);
    };
    const near = B.pos && Math.hypot(B.pos.x - pos.x, B.pos.z - pos.z) < 3.2, W = near && CBZ.carry && CBZ.carry.give && bag.mesh && CBZ.carry.give(A, B, bag.mesh, Object.assign({ keep: true, wait: 5, onTaken: end }, { how: holdOf(bag, chOf(B)).how }));
    if (!W) { if (CBZ.carry && bag.mesh && CBZ.carry.who(bag.mesh)) offBody(bag); end(); }
    return bag;
  }
  // somebody who comes with money in his hand: the case is there to be seen, and to be taken from him
  function bagHold(p, n, make) {
    if (!p || !p.char || !p.pos || p.dead) return null; const b = bagSpawn(p.pos.x, p.pos.y || 0, p.pos.z, n, { make: make || (n <= 1e6 ? "briefcase" : "duffel"), unit: 10000, note: 0, srcName: "money" }); if (!b) return null;
    b._cbzBy = p; b.carried = true; p._bagInHand = b; mountOn(b, p.char, true); return b;
  }
  // under twenty thousand is notes, from hand to hand: you count them out to him, or he to you. The caller moves the money
  function notesOver(from, to) {
    const V = CBZ.verbs, P = CBZ.player, me = (p) => p === P || !!p && (p.isPlayer || CBZ.city && CBZ.city.playerActor === p); if (!V || !V.takeFrom) return false;
    const A = me(from) ? P : from, B = me(to) ? P : to, o = A === P ? B : A; if (o && o !== P) o._faceT = Math.max(o._faceT || 0, 1.6);
    return !!V.takeFrom(B, A === P ? CBZ.playerChar : A, { at: "wristR", kind: "cash", pose: "card", dur: 0.55 });
  }
  // whoever goes about with a bag that is his: down, or his hands in the air, and it lies there; out of sight for good, and he has got away with it
  let _heldT = 0;
  function heldBags(dt) {
    if ((_heldT += dt) < 0.25) return; _heldT = 0; const P = CBZ.player;
    for (let i = BAGS.length - 1; i >= 0; i--) {
      const b = BAGS[i], p = b._cbzBy; if (!p || p._bagInHand !== b) continue;
      if (p.dead || p.ko > 0 || p.surrender || p.cuffed) { const f = b._lost, n = b.amount | 0; p._bagInHand = null; b._lost = null; bagFall(b, 0.4, 0.2, 0.3); if (f) f(n); continue; }
      const far = P && P.pos && p.pos ? Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) : 0;
      if (far > 130 || p._gone || p._removed || CBZ.cityPeds && CBZ.cityPeds.indexOf(p) < 0) { p._bagInHand = null; bagTake(b); continue; }
      b.x = p.pos.x; b.y = p.pos.y || 0; b.z = p.pos.z;
    }
  }

  let _bagElapsed = 0;
  CBZ.onUpdate(37.42, function (dt) {
    if (!bagsOn()) return;
    // fresh-run rewind (the same g.elapsed trick armored.js/explosives.js use)
    const el = g.elapsed || 0;
    if (el + 0.001 < _bagElapsed) bagsClear();
    _bagElapsed = el;
    // (money is real on the islands too: a vault there drops duffels, CBZ.economyMode)
    if (!(CBZ.economyMode ? CBZ.economyMode(g.mode) : g.mode === "city")) { if (BAGS.length) bagsClear(); return; }
    keep(dt);
    if (!BAGS.length) return;
    heldBags(dt);
    for (let i = 0; i < BAGS.length; i++) {                  // (the red comes through it)
      const b = BAGS[i]; if (!(b._soak < 1)) continue;
      const s = Math.min(1, 0.4 + 0.2 * Math.floor((b._soakT += dt) / 0.3)); if (s !== b._soak) { b._soak = s; reskin(b); }
    }
    const P = CBZ.player;
    // ---- on his back: with him wherever he goes, and in the way of nothing
    if (_worn) {
      if (!P || P.dead) bagFall(_worn, 0, 0, 0);
      else {
        if ((_worn._needMount || _worn.mesh && CBZ.playerChar && CBZ.carry && CBZ.carry.who(_worn.mesh) !== CBZ.playerChar && !(CBZ.verbs && CBZ.verbs.workOf && CBZ.verbs.workOf(P))) && CBZ.playerChar && mountOnBody(_worn)) _worn._needMount = false;
        _worn.x = P.pos.x; _worn.y = P.pos.y; _worn.z = P.pos.z;
      }
    }
    // ---- the carried bag ----------------------------------------------------
    if (_carried) {
      if (!P || P.dead) {
        // you go down, the bag hits the deck where you did. It is not deleted:
        // somebody can come back for it, and so can you.
        if (_carried.goods) bagRelease(false); else bagFall(_carried, 0, 0, 0);
      } else {
        if (_carried._needMount && CBZ.playerChar) { if (mountOnBody(_carried)) _carried._needMount = false; }
        // keep carried bag coords tracking the player so the held card stays anchored
        _carried.x = P.pos.x; _carried.y = P.pos.y; _carried.z = P.pos.z;
        bagBody(_carried, P);
        // ENCUMBRANCE, expressed the way this codebase already expresses it
        // (city/death.js's blown-leg line). No new stat, no new multiplier.
        P.sprint = false;
        // DRAWING a gun again means the bag goes down — you chose the gun.
        const sincePick = (CBZ.now || 0) - (_carried._pickAt || 0);
        const drewGun = sincePick > 0.15 && ((CBZ.playerArmed && CBZ.playerArmed()) || (CBZ.isADS && CBZ.isADS()));
        if (drewGun) {
          if (_carried.goods) bagRelease(false);
          else { const G = CBZ.playerChar && CBZ.playerChar.group, a = G ? G.rotation.y : 0; note("Dropped the bag to bring the gun up.", 1.7); bagFall(_carried, Math.cos(a) * 0.9, 0.3, -Math.sin(a) * 0.9); }
        } else if (P.driving) {
          // getting into a car with a duffel: it goes in WITH you, on the seat
          // beside you, and rides there until you lift it out. (It used to be
          // dropped on the road by the door, so no money ever left by car.)
          const car = P._vehicle;
          const r = car ? bagLoad(car, "cab") : "nocar";
          if (r === true) note(BAGS.some(function (b) { return b.car === car && b.goods && b.where === "cab"; }) ? "It rides beside you." : "The bag's on the seat beside you.", 1.8);
          else {
            const bg = _carried;
            bagRelease(false);
            if (bg && !bg.goods) note(r === "full" ? "No room in here for another bag, it's on the ground by the door." :
              "Nowhere on this to carry it, the bag's on the ground.", 2.2);
          }
        }
      }
    }
    // ---- thrown bags: a second of ballistics, then inert --------------------
    for (let i = 0; i < BAGS.length; i++) {
      const b = BAGS[i];
      if (!b.air) continue;
      b.vy -= BAG_G * dt; b.tipT = Math.min(1, (b.tipT || 0) + dt * 2.6);
      // a thrown bag is a 0.2 m body: walls, doors, teller glass and the
      // ceiling stop it (it used to fly straight through all of them)
      const nx = b.x + b.vx * dt, nz = b.z + b.vz * dt;
      if (CBZ.sweepCircle && CBZ.sweepCircle({ x: b.x, z: b.z }, { x: nx, z: nz }, BAG_R, b.y, b.y + 0.4, _bagSw)) {
        b.x = _bagSw.x; b.z = _bagSw.z;
        const vn = b.vx * _bagSw.nx + b.vz * _bagSw.nz;    // into the wall: a dead canvas bounce
        b.vx = (b.vx - vn * _bagSw.nx * 1.25) * 0.4; b.vz = (b.vz - vn * _bagSw.nz * 1.25) * 0.4;
        sfx("thud");
      } else { b.x = nx; b.z = nz; }
      b.y += b.vy * dt;
      if (CBZ.ceilingOver && b.vy > 0) {
        const cy = CBZ.ceilingOver(b.x, b.z, b.y, b.y + 0.4);
        if (b.y + 0.4 > cy) { b.y = cy - 0.4; b.vy = 0; }
      }
      const fy = restY(b.x, b.z, b.y + 0.25);
      if (b.y <= fy) {
        const hard = Math.hypot(b.vx, b.vz, b.vy);
        b.y = fy; b.air = false; b.vx = b.vy = b.vz = 0; b.tipT = 1;
        if (!b.goods && CBZ.moneyWork && CBZ.moneyWork.jolt) CBZ.moneyWork.jolt(b, -0.5 * hard);
        sfx("thud");
        if (b.goods && CBZ.loads.landed) CBZ.loads.landed(b, hard);
      }
      seatMesh(b);
    }
  });

  /* THE SEAM ANOTHER WAVE CONSUMES. Everything a truck bed, a plane hold or a
     warehouse counter needs, and nothing it does not: list what exists, take
     one out of the world for a value, and put one back. */
  CBZ.cashBags = {
    spawn: bagSpawn,
    canSpawn: bagSpace,
    // one to look at, the way it is with `amount` in it: {zipped, tone, flash, dyed}
    mesh: function (amount, o) { o = o || {}; const b = { amount: amount || 0, open: !o.zipped, tone: o.tone, flash: o.flash, dyed: o.dyed, style: "duffel" }; return bagMesh(b); },
    put: bagPut, draw: bagDraw, open: bagOpen, fill: fillOf, stretch: stretch, redraw: reskin,
    root: function () { return bagRoot() || CBZ.scene; },
    payout: bagPayout,
    list: function () { return BAGS.filter(function (b) { return !b.goods; }); },
    count: function () { let n = 0; for (let i = 0; i < BAGS.length; i++) if (!BAGS[i].goods) n++; return n; },
    nearest: bagNearest,
    pickup: bagPickup,
    carried: function () { return _carried && !_carried.goods ? _carried : null; },
    worn: function () { return _worn; },
    // what he has with him, in his hand or on his back: whoever takes money over a counter or onto a shelf asks this
    onYou: function () { return _carried && !_carried.goods ? _carried : _worn; },
    // one he has with him that more goes into: he takes it off and fills that, before he shakes out another
    spare: function () { const b = _carried && !_carried.goods && roomOf(_carried) >= 1 && _carried.style === "duffel" ? _carried : _worn; return b && !b.dead && b.style === "duffel" && roomOf(b) >= 1 ? b : null; },
    // guns in it (bag.arms): is there room for this one, put it in, take one out {n, a}, and it is the player's; whether there is anything in it at all
    armRoom: armRoom, armPut: armPut, armTake: armTake, armYours: armYours, holds: holdsAny, gun: gunIn,
    room: roomOf, cap: capOf, makeOf: makeOf, MAKES: MAKES, has: function () { return !!(_worn || _carried && !_carried.goods); }, give: bagGive, bring: bagHold, notes: notesOver, wear: wearNew,
    full: function () { return !!_carried; },                    // both hands: a bag, or a crate
    drop: bagDown,
    // into a van's hold (city/vehicle_hold.js) from where he stands
    sling: function (hold) {
      const bag = onMe(), MW = CBZ.moneyWork;
      if (!bag) return false;
      if (hold.open === false) { hold.openRamp(); return false; }      // (not through a shut door)
      if (!bag.goods && MW && MW.intoHold && MW.intoHold(CBZ.player, bag, hold, { lens: { pitch: 0.36, boom: 3.4, up: 1.3 }, kept: function (cut) { if (cut === "far" && mine(bag)) CBZ.vehicleHoldPut(hold, letGo(bag)); } })) return true;
      return !!CBZ.vehicleHoldPut(hold, letGo(bag));
    },
    throw: function () { return bagRelease(true); },
    /* HAND IT TO SOMETHING ELSE. Same release, no "Set down $X" note and no
       floor snap worth trusting — the caller is about to reposition it (into a
       truck bed, onto a shelf) and owns the sentence. This is the seam the
       load-into-the-van verb rides; without it that verb had to drop the bag
       on the tarmac first and then lie about it. */
    stow: function () { return bagRelease(false); },
    hold: holdOf, mount: mountOn, offBody: offBody, fit: fit,   // how it is carried (entities/carry.js); on to somebody, off him again; at its own size
    take: bagTake,
    // ---- in a vehicle (any car, truck, van: boot, bed or seat) ----
    load: bagLoad,                 // (car, "trunk"|"cab") → true | reason
    loadSpotNear: loadSpotNear,    // (x, z, y) → {car, where} | null
    inVehicle: inVehicle,          // (car, where?) → [bags]
    inVehicleNearest: inVehicleNearest,
    cargoOf: cargoOf,
    lidShut: lidShut,
    placeName: placeName,
    berth: berth, seat: seatBag,   // (bag, car, where) → its place | reason;  (bag, place)
    // ---- on somebody else's shoulder, and out of anybody's hands ----
    free: letGo, lay: layDown, down: handDown, fall: bagFall, spot: downSpot,
    // ---- a pocketful out of it ----
    skim: bagSkim,
    STACK: STACK,
    deposit: bagDeposit,
    dye: bagDye,
    heldFrom: bagsHeldFrom,
    clear: bagsClear,
    value: function (b) { return b ? (b.amount | 0) : 0; },
    // how loaded you are, 0..1 — for anything that wants to bend a number
    // rather than read the boolean.
    encumbrance: function () { return _carried ? Math.min(1, 0.55 + _carried.amount / 8e6) : 0; },
    BAG_MIN: BAG_MIN, BAG_FILL: BAG_FILL,
  };

  /* THE SAME HANDS, THE SAME BOOTS, FOR ANYTHING IN A CRATE (src/frontier/goods.js). */
  CBZ.loads = {
    put: function (x, y, z, goods, o) { return bagSpawn(x, y, z, 0, Object.assign({ style: "crate", rot: 0 }, o, { goods: goods })); },
    all: function () { return BAGS; }, W: CR_W, D: CR_D, H: CR_H,
    carried: function () { return _carried && _carried.goods ? _carried : null; },
    pickup: bagPickup, drop: function () { return bagRelease(false); }, throw: function () { return bagRelease(true); }, gone: bagTake, hurl: hurl, load: bagLoad,
    nearest: function (x, z, r, y) { return bagNearest(x, z, r, y, true); },
    inCarNearest: function (x, z, r, y) { return inVehicleNearest(x, z, r, y, true); },
    inCar: function (car, where) { return inVehicle(car, where).filter(function (b) { return b.goods; }); },
    spotNear: loadSpotNear,
    // how many more go in there; -1: nothing of the kind goes in there at all
    room: function (car, where) { const C = cargoOf(car); if (!C) return -1; const w = where === "trunk" && !C.trunk ? "cab" : where, sp = slotsOf(C, w, true); return !sp || other(car, w, true) ? 0 : sp.slots.length - inVehicle(car, w).length; },
    place: function (car) { const C = cargoOf(car); return C ? C.trunk ? "trunk" : "cab" : null; },
    // onto it, from where it stands (or out of another car), d seconds from now
    hand: function (b, car, where, d) {
      const C = cargoOf(car); if (!C || b.carried || b.fly) return false; if (where === "trunk" && !C.trunk) where = "cab"; const sp = slotsOf(C, where, true); if (!sp || other(car, where, true)) return false;
      const i = freeSlot(car, where, sp.slots.length); if (i < 0) return false; const from = { x: b.x, y: b.y, z: b.z, d: 0.55, t: -(d || 0) / 0.55, h: 0.55 };
      if (b.car) unseatFromCar(b); b.car = car; b.where = where; b.slot = i; b.fly = from; return true;
    },
    // off it, onto the ground at a place
    down: layDown,
    // into somebody else's arms (whoever robs you carries it himself); down() takes it out of them again
    arms: function (b, ped) { if (b === _carried || !ped || !ped.char || !CBZ.carry) return false; if (b.car) unseatFromCar(b); b.fly = null; b.air = false; b.carried = true; b.by = ped; return mountOn(b, ped.char); },
    lidShut: lidShut, clear: function () { for (let i = BAGS.length - 1; i >= 0; i--) if (BAGS[i].goods) bagTake(BAGS[i]); },
  };

  /* RATCHET. `orphaned` is the honest failure mode of a physical-money system:
     a bag whose mesh never made it into the scene is money the player can
     never reach, and it is PINNED AT 0. `live`/`value` print beside it so a
     "fix" that simply stops spawning bags cannot pass. `autoBanked` counts
     dollars this file converted to wallet cash WITHOUT a deliberate deposit —
     structurally 0, because the only such path is a sub-BAG_MIN payout, which
     is counted separately as `pocketed`. */
  CBZ.cashBagAudit = function () {
    let live = 0, value = 0, orphaned = 0, carried = 0, dyed = 0, inVehicles = 0;
    for (let i = 0; i < BAGS.length; i++) {
      const b = BAGS[i]; if (b.goods) continue;
      live++; value += b.amount;
      if (b.car) inVehicles++;
      if (!b.mesh || (!b.carried && !b.mesh.parent)) orphaned++;
      if (b.carried) carried++;
      if (b.dyed) dyed++;
    }
    return {
      live: live, value: value, orphaned: orphaned, carried: carried, dyedLive: dyed, inVehicles: inVehicles,
      loaded: BAG_TALLY.loaded, skimmed: BAG_TALLY.skimmed,
      spawned: BAG_TALLY.spawned, spawnedValue: BAG_TALLY.value,
      picked: BAG_TALLY.picked, thrown: BAG_TALLY.thrown,
      deposited: BAG_TALLY.deposited, dyed: BAG_TALLY.dyed,
      cap: BAG_CAP_WORLD, bagMin: BAG_MIN, bagFill: BAG_FILL,
      poseWired: !!CBZ.carry,
    };
  };
})();
