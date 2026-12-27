/* One physical gun, one load of ammunition, one taker. NPCs, the local
   player and visitors to a room all compete for the same cityDrops record.
   Guests only draw replicas. No ammo counts or take requests come from them. */
(function () {
  "use strict";
  const C = window.CBZ;
  const mirrors = new Map(), paid = new Set();
  let serial = 0, attached = null;

  function gun(name) {
    // weaponIdFromName defaults unknown props to pistols, which would turn
    // knives and bats into sources of 9 mm ammunition.
    const id = C.cityGunIdOf?.(name) || C.weaponIdFromName?.(name) || name;
    if (id === "sidearm" && !/^(?:pistol|sidearm|gun)$/i.test(name)) return null;
    const w = C.weaponById?.(id);
    return w && w.holdClass !== "melee" ? w : null;
  }
  function rounds(name, n) {
    const w = gun(name);
    if (!w) return 0;
    const carry = C.ballistics?.GUN[w.id]?.carry || w.mag + (w.reserve || 0);
    // NPCs without a counter get one magazine. Some crew use 999 to mean
    // infinite. A spent magazine stays spent, through any number of owners.
    if (!Number.isFinite(n) || n >= 900) return w.mag;
    return Math.min(carry, Math.max(0, Math.floor(n)));
  }
  function collect(name, n) {
    const w = gun(name);
    if (!w) { C.cityGiveWeapon?.(name); return; }
    const got = C.fpsRecoverWeapon(w.id, n);
    if (!got) return;
    const dst = C.weaponById(got.id);
    const unit = got.id === "shotgun" ? "shell" : got.id === "bazooka" ? "rocket" : "round";
    const load = n ? "+" + n + " " + unit + (n === 1 ? "" : "s") : "Empty";
    C.city?.note?.(dst.label + " · " + load, 1.6);
    C.sfx?.("loot");
    C.cityHudDirty?.();
  }
  function canTake(actor) {
    return actor && !actor.dead && !actor.driving && !actor.loading && !actor.ko &&
      !actor.cuffed && !actor._aircraft && !actor.lies && !actor.netRag;
  }
  function reach(p, d) {
    if (!p || Math.abs(p.y - d.y) >= 1.5) return Infinity;
    const x = p.x - d.x, z = p.z - d.z;
    const d2 = x * x + z * z;
    if (d2 < 2.25 && C.wallBetween?.(p.x, p.z, d.x, d.z, p.y + 0.8)) return Infinity;
    return d2;
  }
  function takeInHand(d, done) {
    const V = C.verbs, w = gun(d.weapon);
    const spare = w && C.hasWeapon(w.id);
    // A pocket search can already be at contact. Starting another take in
    // its callback cuts the reach short and brings a second gun into view.
    if (!V?.pickup || V.pickupOf?.(C.player)?.taken) { done(); return; }
    V.pickup(C.player, d.mesh || {x:d.x, y:d.y, z:d.z, kind:"gun"},
      spare ? {pose:"grip", copy:false, dur:0.46, onTaken:done}
            : {pose:"grip", keep:true, onTaken:done});
  }

  // The host samples the newest received positions, not the delayed rigs.
  // Advertise only within sight, once at spawn and once after the bounce.
  function send(to, d, op) {
    const m = {e:"salvage", to, k:d._lootId, op};
    if (op !== "gone") {
      m.w = d._lootGun;
      m.x = d.x; m.y = d.y; m.z = d.z;
      if (op === "take") m.a = d.ammo;
    }
    C.net.sendEv(m);
  }
  function removed(d) {
    if (d.body?._gunDrop === d) d.body._gunDrop = null;
    if (!d._shown || !C.net?.isHost()) return;
    for (const id of d._shown.keys()) if (id !== d._winner && C.net.players.has(id)) send(id, d, "gone");
    d._shown.clear();
  }
  // Read remote tracks once per sweep, even at a battle with 100 drops.
  const nearby = [];
  function viewers() {
    const net = C.net;
    if (!net?.isHost() || !C.netRemoteActor) return null;
    let count = 0;
    for (const id of net.players.keys()) {
      if (id === net.id) continue;
      const actor = C.netRemoteActor(id);
      if (!actor || actor.loading) continue;
      const pos = actor.way?.last() || actor.at;
      if (!pos) continue;
      const slot = nearby[count] ||= {};
      slot.id = id; slot.actor = actor; slot.pos = pos;
      count++;
    }
    nearby.length = count;
    return count ? nearby : null;
  }
  function tryPickup(d, peers = viewers()) {
    const net = C.net, p = C.player;
    if (!d || d._taking || net?.noSim()) return false;
    let here = reach(p?.pos, d);
    if (here < 2.25 && (!canTake(p) || C.cuffedPlayer?.on())) here = Infinity;
    let best = Math.min(2.25, here), winner = null;
    if (peers && (d._lootGun ??= gun(d.weapon)?.id)) {
      if (!d._lootId) d._lootId = ++serial;
      for (let i = 0; i < peers.length; i++) {
        const {id, actor:r, pos} = peers[i];
        const dx = pos.x - d.x, dz = pos.z - d.z, dist = dx*dx + dz*dz;
        if (dist < best && canTake(r) && reach(pos, d) < best) {
          winner = id; best = dist;
        }
        const state = d._shown?.get(id);
        if (dist < 45*45 && (!state || (state === 1 && d.t > 1.25))) {
          (d._shown ||= new Map()).set(id, d.t > 1.25 ? 2 : 1);
          send(id, d, "show");
        } else if (dist > 60*60 && state) {
          d._shown.delete(id); send(id, d, "gone");
        }
      }
    }
    if (winner != null) {
      d._taking = true; d._winner = winner;
      if (C.cityRemoveDrop(d)) send(winner, d, "take");
      return true;
    }
    if (!(here < 2.25)) return false;
    d._taking = true;
    takeInHand(d, function () {
      if (!canTake(p) || C.cuffedPlayer?.on() || C.net?.noSim()) {
        d._taking = false;
        if (d.mesh) d.mesh.visible = true;
        return;
      }
      if (C.cityRemoveDrop(d)) collect(d.weapon, d.ammo);
    });
    return true;
  }

  function discard(d) {
    d?.mesh?.removeFromParent();
  }
  function clear() {
    nearby.length = 0; mirrors.forEach(discard); mirrors.clear();
  }
  function receive(m) {
    const net = C.net;
    if (!net.guest() || m.id !== net.hostId || m.to !== net.id || C.game.mode !== "city" ||
        !Number.isSafeInteger(m.k) || m.k < 1 || paid.has(m.k)) return;
    let d = mirrors.get(m.k);
    if (m.op === "gone") { discard(d); mirrors.delete(m.k); return; }
    if (!gun(m.w) || ![m.x,m.y,m.z].every(Number.isFinite)) return;
    if (m.op === "show") {
      const root = C.city?.arena?.root;
      if (!root) return;
      if (!d) {
        if (mirrors.size >= 128) {
          const k = mirrors.keys().next().value;
          discard(mirrors.get(k)); mirrors.delete(k);
        }
        const mesh = C.itemAssetPickup?.(m.w, {gun:m.w}, {kind:"gun"});
        if (!mesh) return;
        mesh.userData.transient = true;
        root.add(mesh);
        d = {mesh}; mirrors.set(m.k, d);
      }
      d.mesh.position.set(m.x, m.y + 0.004, m.z);
      return;
    }
    if (m.op !== "take" || !Number.isSafeInteger(m.a) || rounds(m.w, m.a) !== m.a) return;
    paid.add(m.k); mirrors.delete(m.k);
    const item = d || {x:m.x, y:m.y, z:m.z};
    item.weapon = m.w;
    takeInHand(item, function () {
      discard(item);
      if (item.collected || !paid.has(m.k) || !net.guest() || net.hostId !== m.id) return;
      item.collected = true; collect(m.w, m.a);
    });
  }
  function bind() {
    const net = C.net;
    if (!net || net === attached) return;
    attached = net;
    net.onEv("salvage", receive);
    const reset = () => {
      clear(); paid.clear();
      for (const d of C.cityDrops) d._shown?.clear();
    };
    net.on("welcome", reset); net.on("host", reset); net.on("_offline", reset);
    net.on("leave", m => { for (const d of C.cityDrops) d._shown?.delete(m.id); });
  }

  // Only soldiers instantiated in the city realm carry physical pickups.
  // Strategic simulation rows, vehicles and animals never mint weapons.
  function infantry(m) {
    if (C.game.mode !== "city" || !(m.armyUnit || m.force) || !m.armed || m.inVeh || m.vehicle || m.beast ||
        !m.pos || !gun(m.wid) || !C.cityDropWeapon || C.net?.noSim()) return false;
    if (!m._deathDropped) {
      m._deathDropped = true;
      C.cityDropWeapon(m.pos.x, m.pos.z, m.wid, m.mag, {y:m.pos.y, body:m});
    }
    return true;
  }
  C.citySalvage = { rounds, viewers, tryPickup, removed, clear, infantry };
  bind();
  C.onAlways?.(46.1, bind);
})();
