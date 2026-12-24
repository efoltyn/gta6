/* ============================================================
   net/netactors.js — remote player avatars. Each connected player
   broadcasts their own state (~12Hz); this file turns everyone
   else's stream into a walking, driving, shooting character:
   full rig + name·role tag, drawn by net.js's clock and track, a real
   car visual while they drive, weapon-in-hand, death pose.
   These actors are also REAL combat targets: they're scanned by
   the gun hitscan (PvP) and, on the sim host, offered to cop/ped
   AI as chase/shoot targets (damage routes back over the wire
   via actor.netHurt -> "nhurt" event -> victim's cityHurtPlayer).
============================================================ */
(function () {
  "use strict";
  if (typeof window === "undefined" || !window.CBZ || !window.CBZ.net) return;
  const CBZ = window.CBZ;
  const net = CBZ.net;
  const g = CBZ.game;

  const remotes = new Map(); // id -> R

  const ROLE_STYLE = {
    civ: { color: "#9fd0ff", torso: null },
    police: { color: "#7fb4ff", torso: 0x1d2e55, legs: 0x16213d },
    cop: { color: "#7fb4ff", torso: 0x1d2e55, legs: 0x16213d },
    ems: { color: "#ff8a8a", torso: 0xf2f2f2, legs: 0xb03030 },
    taxi: { color: "#ffd866", torso: 0xc9a227, legs: 0x2b2b2b },
    crook: { color: "#c79bff", torso: 0x232323, legs: 0x2e2e2e },
  };
  const PALETTE = [0x8a3d3d, 0x3d6a8a, 0x3d8a55, 0x7a5fa8, 0xa8743c, 0x4f4f5e, 0x356d6d, 0x96527a];

  function styleFor(id, role) {
    const st = ROLE_STYLE[(role || "civ").toLowerCase()] || ROLE_STYLE.civ;
    const base = PALETTE[id % PALETTE.length];
    return {
      color: st.color,
      torso: st.torso != null ? st.torso : base,
      legs: st.legs != null ? st.legs : 0x23262e,
      skin: [0xe8b48c, 0xc68642, 0x8d5524, 0xf1c27d][id % 4],
      hair: [0x222222, 0x4a2f1d, 0x777777, 0x111111][(id * 3) % 4],
    };
  }

  /* HIS NAME OVER HIS HEAD: letters that turn to whoever looks, no board. (It was the
     street's own sign, city/props.js makeLabelSprite: three metres of steel on a man's
     neck, black from behind.) */
  const tags = new Map();
  function nameTag(text, color) {
    const k = text + "|" + color; let m = tags.get(k);
    if (!m) {
      const c = document.createElement("canvas"); c.width = 256; c.height = 48;
      const x = c.getContext("2d"); x.font = "600 30px Fredoka, sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
      x.lineWidth = 6; x.lineJoin = "round"; x.strokeStyle = "rgba(0,0,0,.8)"; x.strokeText(text, 128, 25, 248); x.fillStyle = color; x.fillText(text, 128, 25, 248);
      m = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, toneMapped: false });
      tags.set(k, m);
    }
    const s = new THREE.Sprite(m); s.scale.set(1.5, 0.28, 1); s.renderOrder = 5; return s;
  }

  function buildRig(R) {
    const s = styleFor(R.id, R.role);
    const ch = CBZ.makeCharacter({ legs: s.legs, torso: s.torso, collar: s.torso, arms: s.torso, skin: s.skin, hair: s.hair, shoes: 0x2b2b2b });
    R.ch = R.char = ch;
    R.group = ch.group;
    R.group.userData._pedOwned = true;
    R.pos = ch.group.position;
    const roleName = (R.role || "").toLowerCase();
    const tagText = R.name + (roleName && roleName !== "civ" ? " · " + roleName.toUpperCase() : "");
    R.tag = nameTag(tagText, s.color);
    R.tag.position.y = (CBZ.charHeadY ? CBZ.charHeadY(ch) : 1.97) + 0.12;
    ch.group.add(R.tag);
    R._deadPosed = false;
    attach(R.group);
  }

  function attach(group) {
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (root && group.parent !== root) root.add(group);
  }

  function dropRig(R) {
    if (R.group && R.group.parent) R.group.parent.remove(R.group);
    R.ch = R.char = null; R.group = null;
  }

  function dropCar(R) {
    if (R.carVis && R.carVis.parent) R.carVis.parent.remove(R.carVis);
    R.carVis = null; R.carModel = undefined;
  }

  function getR(id) {
    let R = remotes.get(id);
    if (!R) {
      const info = net.players.get(id) || { name: "Player " + id, role: "civ" };
      R = {
        id, name: info.name || "Player " + id, role: info.role || "civ",
        netKind: "player", netId: id, isPlayer: true,
        hp: 200, dead: false, ko: 0, armed: false, weapon: null,
        clock: net.clock(), way: net.track(), carWay: net.track(), driving: false, loading: true,
        netHurt: function (dmg, fx, fz, reason) {
          net.sendEv({ e: "nhurt", to: id, dmg: Math.round(dmg), fx, fz, reason });
        },
      };
      remotes.set(id, R);
    }
    return R;
  }

  CBZ.netRemoteActor = function (id) { return remotes.get(id) || null; };
  CBZ.netRemoteTargets = function (out) {
    for (const R of remotes.values()) if (R.group && !R.dead && !R.driving && !R.loading) out.push(R);
    return out;
  };
  // EVERY remote (incl. drivers) — collisions, mow-downs, voice positioning
  CBZ.netRemoteList = function (out) {
    for (const R of remotes.values()) out.push(R);
    return out;
  };
  // proximity-voice 🔊 pip over the speaker's head (netvoice.js drives this)
  CBZ.netSetSpeaking = function (R, on) {
    if (on && !R.speakTag && R.group && CBZ.makeLabelSprite) {
      R.speakTag = CBZ.makeLabelSprite("", { color: "#7fe0a0" });
      R.speakTag.position.y = CBZ.charHeadY ? CBZ.charHeadY(R) : 1.97;
      R.speakTag.scale.set(0.9, 0.9, 1);
      R.group.add(R.speakTag);
    }
    if (R.speakTag) R.speakTag.visible = !!on && !R.dead;
  };

  // ---- incoming state ------------------------------------------------------
  net.on("state", function (m) {
    if (g.mode !== "city") return;
    const R = getR(m.id);
    if (R.loading && !m.ld) R.way.clear();                 // (he is in: from here on)
    R.loading = !!m.ld;
    R.clock.heard(m.n);
    R.way.push(m.n, { x: m.p[0], y: m.p[1], z: m.p[2], h: m.h || 0, s: m.s || 0 });
    R.hp = m.hp;
    if (R.dead && !m.dead) { // respawned: rebuild the rig (death pose mangled it)
      dropRig(R);
      R._deadPosed = false;
    }
    R.dead = !!m.dead;
    const wasDriving = R.driving;
    R.driving = !!m.car;
    if (R.driving) {
      R.carWay.push(m.n, { x: m.car[1], z: m.car[2], h: m.car[3], v: m.car[4] || 0 });
      if (R.carModel !== m.car[0]) { dropCar(R); R.carModel = m.car[0]; }
    } else if (wasDriving) { dropCar(R); R.carWay.clear(); }
    const wkey = m.w || null;
    R.weapon = wkey && wkey !== "fists" ? wkey : null;
    R.armed = !!R.weapon;
    R.aim = !!m.aim;   // holding a gun out (host turns this into NPC gunpoint fear)
  });

  net.on("leave", function (m) {
    const R = remotes.get(m.id);
    if (R) { dropRig(R); dropCar(R); remotes.delete(m.id); }
  });
  net.on("_offline", function () {
    for (const R of remotes.values()) { dropRig(R); dropCar(R); }
    remotes.clear();
  });

  // ---- where he is drawn, and how he moves ----------------------------------
  if (CBZ.onAlways) CBZ.onAlways(46.2, function (dt) {
    if (!net.active || g.mode !== "city" || remotes.size === 0) return;
    for (const R of remotes.values()) {
      const t = R.clock.time();
      // --- on foot ---
      if (!R.driving) {
        const s = R.way.at(t, dt);
        if (!s) continue;
        if (!R.group) buildRig(R);                          // (made while he still loads: it is ready when he is)
        attach(R.group);
        R.group.visible = !R.loading;
        R.group.position.set(s.x, s.y || 0, s.z);
        R.group.rotation.y = s.h;
        if (R.dead) {
          if (!R._deadPosed && CBZ.deathPose) { CBZ.deathPose(R.ch, R.id + 7); R._deadPosed = true; }
        } else if (CBZ.animChar) {
          CBZ.animChar(R.ch, s.s || 0, dt);
        }
        // (a gun in his hand is held up, as anybody's is who means to use it)
        try { if (R.aim && !R.dead && CBZ.actorReadyPose) CBZ.actorReadyPose(R, dt); else if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(R); } catch (e) {}
        continue;
      }
      // --- driving: hide rig, show their car ---
      if (R.group) R.group.visible = false;
      const c = R.carWay.at(t, dt);
      if (!c) continue;
      if (!R.carVis) {
        try { R.carVis = CBZ.cityBuildAmbientCarVisual ? CBZ.cityBuildAmbientCarVisual(R.carModel || undefined) : null; } catch (e) { R.carVis = null; }
        if (R.carVis) {
          const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
          if (root) root.add(R.carVis);
        }
      }
      if (R.carVis) {
        attach(R.carVis);
        R.carVis.position.set(c.x, 0, c.z);
        R.carVis.rotation.y = c.h;
      }
    }
  });

  // ---- remote gunfire fx ----------------------------------------------------
  net.onEv("shot", function (m) {
    if (g.mode !== "city" || !m.o || !m.d) return;
    const from = { x: m.o[0], y: m.o[1], z: m.o[2] };
    if (CBZ.tracer) try { CBZ.tracer(from, { x: m.d[0], y: m.d[1], z: m.d[2] }, { muzzleScale: 1 }); } catch (e) {}
    if (CBZ.sfx) {
      const P = CBZ.player;
      const d = Math.hypot(from.x - P.pos.x, from.z - P.pos.z);
      const vol = Math.max(0.12, Math.min(1, 1.15 - d / 90));
      // gunVoice owns attenuation + the far-field echo bus; m.w (shooter's weapon
      // key, when the net event carries it) makes remote fire ear-readable too.
      try { CBZ.gunVoice ? CBZ.gunVoice(m.w, d) : CBZ.sfx("report", { volume: vol }); } catch (e) { try { CBZ.sfx("report"); } catch (e2) {} }
    }
  });
})();
