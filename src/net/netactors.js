/* ============================================================
   net/netactors.js — remote player avatars. Each connected player
   broadcasts their own state (~12Hz); this file turns everyone
   else's stream into a walking, driving, shooting character:
   full rig, his name over it, drawn by net.js's clock and track, a real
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

  /* A REAL PLAYER CARRIES HIS NAME OVER HIS HEAD, and nobody else in this world does.
     Letters, no board, upright and turned to whoever looks, behind a wall when he is. As
     large in the picture near or far (it grows with the distance between 4 and 30 m), so a
     phone can read it wherever one meets people; past 60 m it is gone. In a car it stands
     over the roof.
     TO THE RIGHT OF IT, only while he is heard: a loudspeaker whose waves are as many as he
     is loud (net/netvoice.js loud). It hangs on the name's right end, so the name keeps
     its place when it comes and goes. */
  const TAG_FAR = 60, sheets = new Map();
  function sheet(key, w, h, paint) {
    let m = sheets.get(key); if (m) return m;
    const c = document.createElement("canvas"); c.width = w; c.height = h; paint(c.getContext("2d"));
    const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
    m = new THREE.SpriteMaterial({ map: t, transparent: true, depthWrite: false, toneMapped: false, fog: false });
    m._shared = true; m.userData.wide = w / h; sheets.set(key, m); return m;
  }
  const FONT = "600 44px Fredoka, sans-serif";
  function nameSheet(text, color) {
    const x = document.createElement("canvas").getContext("2d"); x.font = FONT;
    const w = Math.ceil(x.measureText(text).width) + 16;
    return sheet("n|" + text + "|" + color, w, 64, function (x) {
      x.font = FONT; x.textBaseline = "middle"; x.lineJoin = "round"; x.lineWidth = 9; x.strokeStyle = "rgba(0,0,0,.82)"; x.strokeText(text, 8, 34); x.fillStyle = color; x.fillText(text, 8, 34);
    });
  }
  const loudSheet = function (n) {             // n waves, 0..3
    return sheet("loud|" + n, 80, 64, function (x) {
      x.lineJoin = x.lineCap = "round";
      for (const [w, c] of [[9, "rgba(0,0,0,.82)"], [0, "#fff"]]) {
        x.beginPath(); x.moveTo(8, 25); x.lineTo(17, 25); x.lineTo(30, 13); x.lineTo(30, 53); x.lineTo(17, 41); x.lineTo(8, 41); x.closePath();
        if (w) { x.lineWidth = w; x.strokeStyle = c; x.stroke(); } else { x.fillStyle = c; x.fill(); }
        x.strokeStyle = c; x.lineWidth = w ? 5 + w * 0.7 : 5;
        for (let k = 1; k <= n; k++) { x.beginPath(); x.arc(30, 33, 1 + k * 11, -0.72, 0.72); x.stroke(); }
      }
    });
  };
  function tagTick(R, dt) {
    const at = R.at, cam = CBZ.camera, root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    const d = at && cam ? Math.hypot(at.x - cam.position.x, at.y + 1.8 - cam.position.y, at.z - cam.position.z) : 1e9;
    const show = !!root && !R.loading && !R.dead && d < TAG_FAR;
    if (!show) { if (R.tag) R.tag.visible = R.sign.visible = false; return; }
    if (!R.tag) {
      const mk = function (m, order) { const s = new THREE.Sprite(m); s.renderOrder = order; s.name = "player name"; s.raycast = function () {}; return s; };
      R.tag = mk(nameSheet(net.cleanName(R.name), "#ffffff"), 5); R.tag.center.set(0.5, 0);
      R.sign = mk(loudSheet(0), 5); R.tagH = null;
    }
    if (R.tag.parent !== root) { root.add(R.tag); root.add(R.sign); }
    const car = R.driving && R.carVis && R.carVis.userData.vehicleDims;
    const want = R.driving ? (car && car.height || 1.55) + 0.25 : (CBZ.charHeadY ? CBZ.charHeadY(R.ch) : 1.97) - (R.crouch ? 0.45 : 0) + 0.03;
    R.tagH = R.tagH === null ? want : R.tagH + (want - R.tagH) * Math.min(1, dt * 10);
    const h = 0.052 * Math.max(4, Math.min(30, d)) * (cam.fov < 60 ? cam.fov / 60 : 1), w = h * R.tag.material.userData.wide;       // (a scope does not blow it up)
    R.tag.scale.set(w, h, 1); R.tag.position.set(at.x, at.y + R.tagH, at.z);
    R.headY = R.tagH + h - 0.24;            // (what he says stands over his name: systems/speech.js)
    // (it falls slower than it rises, or it would flicker between two syllables)
    const l = CBZ.netVoice ? CBZ.netVoice.loud(R.id) : 0; R.loud = l > (R.loud || 0) ? l : Math.max(0, (R.loud || 0) - dt * 2.2);
    R.sign.visible = R.loud > 0.02; R.tag.visible = true;
    if (R.sign.visible) {
      R.sign.material = loudSheet(R.loud > 0.72 ? 3 : R.loud > 0.45 ? 2 : R.loud > 0.18 ? 1 : 0);
      const sw = h * R.sign.material.userData.wide; R.sign.scale.set(sw, h, 1); R.sign.position.copy(R.tag.position); R.sign.center.set(-(w / 2) / sw, 0);
    }
  }
  function dropTag(R) { for (const s of [R.tag, R.sign]) if (s && s.parent) s.parent.remove(s); if (R.tag) { const m = R.tag.material; m.map.dispose(); m.dispose(); for (const [k, v] of sheets) if (v === m) sheets.delete(k); } R.tag = R.sign = null; }

  function buildRig(R) {
    // A first unordered position can beat the reliable join. Build from
    // the roster once it arrives, including for a late-joining observer.
    const info = net.players.get(R.id);
    R.name = info.name; R.role = info.role;
    const s = styleFor(R.id, R.role);
    const look = info.look && CBZ.playerLookOptions && CBZ.playerLookOptions(info.look);
    const options = Object.assign({ legs: s.legs, torso: s.torso, collar: s.torso, arms: s.torso, skin: s.skin, hair: s.hair, shoes: 0x2b2b2b }, look || {});
    if (Array.isArray(info.body) && info.body.length === 2 &&
        info.body.every(v => Number.isInteger(v) && v >= 0 && v <= 20) && CBZ.careerBuild && CBZ.careerBuild.stats) {
      const stats = CBZ.careerBuild.stats(info.body);
      options.stature = stats.height;
      options.physique = stats.physique;
      // Both the melee target and the rig used by humancontact read bodyMass.
      R._mass = 80 * stats.weight;
    }
    const ch = CBZ.makeCharacter(options);
    if (R._mass > 0) ch._mass = R._mass;
    R.ch = R.char = ch;
    R.group = ch.group;
    R.group.userData._pedOwned = true;
    R.pos = ch.group.position;
    R._deadPosed = false;
    R._lastWepKey = "";
    attach(R.group);
  }

  function attach(group) {
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (root && group.parent !== root) root.add(group);
  }

  function dropRig(R) {
    if (R.group && R.group.parent) R.group.parent.remove(R.group);
    R.ch = R.char = null; R.group = null; R._mass = 0;
  }

  const CAR_PROXY_IN2 = 36 * 36, CAR_PROXY_OUT2 = 30 * 30;
  function dropCar(R) {
    if (R._carProxy && R._carProxy._proxy && CBZ.carInstances) CBZ.carInstances.release(R._carProxy);
    R._carProxy = null;
    if (R.carVis && R.carVis.parent) R.carVis.parent.remove(R.carVis);
    R.carVis = null; R.carModel = undefined; R._b2Vis = false;
  }

  function getR(id) {
    let R = remotes.get(id);
    if (!R) {
      const info = net.players.get(id) || { name: "Player " + id, role: "civ" };
      R = {
        id, name: info.name || "Player " + id, role: info.role || "civ",
        netKind: "player", netId: id, isPlayer: true,
        hp: 200, dead: false, ko: 0, armed: false, weapon: null,
        clock: net.clock(), way: net.track(true), carWay: net.track(), driving: false, loading: true,
        netHurt: function (dmg, fx, fz, reason, imp) {
          const shot = imp && net.isHost() ? CBZ.killReplay?.pack?.(imp) : undefined;
          net.sendEv({ e: "nhurt", to: id, dmg: Math.round(dmg), fx, fz, reason, shot });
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
  // ---- incoming state ------------------------------------------------------
  net.on("state", function (m) {
    if (g.mode !== "city") return;
    const R = getR(m.id);
    if (R.loading && !m.ld) R.way.clear();                 // (he is in: from here on)
    R.loading = !!m.ld;
    const last = R.way.last();
    R.clock.heard(m.n, last && last.x === m.p[0] && last.z === m.p[2]);
    R.way.pushScalar(m.n, m.p[0], m.p[1], m.p[2], m.h || 0, m.s || 0, 0, !!(m.dead || m.ld || m.car || m.fly));
    R.hp = m.hp;
    if (!R.dead && m.dead) R.deadAt = performance.now();
    if (R.dead && !m.dead) { // respawned: rebuild the rig (death pose mangled it)
      if (R.netRag && CBZ.ragdollDrop) try { CBZ.ragdollDrop(R); } catch (e) {}
      if (R.lies && CBZ.bodyFall) CBZ.bodyFall.clear(R);
      R.netRag = R.lies = false; R.fell = null; R.way.clear();
      dropRig(R);
      R._deadPosed = false;
    }
    R.dead = !!m.dead; R.crouch = !!m.cr; R.quiet = !!m.q;
    const wasDriving = R.driving;
    R.driving = !!(m.car || m.fly);
    if (!m.fly && R.fly) { R.fly = null; dropCar(R); R.carWay.clear(); }
    if (m.fly) {
      if (!R.fly || R.fly.type !== m.fly[0]) { dropCar(R); R.carModel = undefined; }
      R.fly = { type: String(m.fly[0]), q: m.fly.slice(4, 8), up: performance.now() };
      R.carWay.pushScalar(m.n, m.fly[1], m.fly[2], m.fly[3], 0, 0, m.fly[8] || 1, false);
    } else if (R.driving) {
      R.carWay.pushScalar(m.n, m.car[1], m.car[5] || 0, m.car[2], m.car[3], 0, m.car[4] || 0, false);
      const look = m.car[0] + "|" + m.cp;
      if (R.carModel !== look) { dropCar(R); R.carModel = look; R.carLook = { m: m.cm, p: m.cp }; }
    } else if (wasDriving) { dropCar(R); R.carWay.clear(); }
    const wkey = m.w || null;
    R.weapon = wkey && wkey !== "fists" ? wkey : null;
    R.armed = !!R.weapon;
    R.aim = !!m.aim;   // holding a gun out (host turns this into NPC gunpoint fear)
  });

  net.on("leave", function (m) {
    const R = remotes.get(m.id);
    if (R) { dropRig(R); dropCar(R); dropTag(R); remotes.delete(m.id); }
  });
  net.on("_offline", function () {
    for (const R of remotes.values()) { dropRig(R); dropCar(R); dropTag(R); }
    remotes.clear();
  });

  // ---- where he is drawn, and how he moves ----------------------------------
  // in the air: the airframe he flies, where and how it lies
  const _q = new THREE.Quaternion();
  let _b2LoadAsked = false;
  function flies(R, t, dt) {
    const c = R.carWay.at(t, dt), F = CBZ.airframes; if (!c) return;
    if (R.fly.type === "b2_spirit" && CBZ.milModels && CBZ.milModels.build) {
      const M = CBZ.milModels;
      if (!R.carVis || !R._b2Vis) {
        if (M.has && M.has("b2_spirit")) {
          let built = null;
          try { built = M.build("b2_spirit"); } catch (e) { built = null; }
          if (built && built.group) {
            if (R.carVis && R.carVis.parent) R.carVis.parent.remove(R.carVis);
            R.carVis = built.group; R._b2Vis = true;
            R.carVis.quaternion.fromArray(R.fly.q);
          }
        } else {
          if (!_b2LoadAsked && M.load) {
            _b2LoadAsked = true;
            try { const p = M.load(["b2_spirit"]); if (p && p.catch) p.catch(function () {}); } catch (e) {}
          }
          if (!R.carVis && F) {
            try { R.carVis = F.build("airliner", {}); } catch (e) { R.carVis = null; }
            if (R.carVis) { R._b2Vis = false; R.carVis.quaternion.fromArray(R.fly.q); }
          }
        }
      }
    } else if (!R.carVis && F) {
      const heli = /^heli-(\w+)/.exec(R.fly.type);
      try { R.carVis = heli ? F.build("heli", { variant: heli[1] }) : F.build(F.types.indexOf(R.fly.type) >= 0 ? R.fly.type : "single", {}); } catch (e) { R.carVis = null; }
      if (R.carVis) { R._b2Vis = false; R.carVis.quaternion.fromArray(R.fly.q); }
    }
    if (!R.carVis) return;
    attach(R.carVis); R.carVis.position.set(c.x, c.y, c.z); R.at = R.carVis.position;
    R.carVis.quaternion.slerp(_q.fromArray(R.fly.q), 1 - Math.exp(-12 * dt));
    if (R.carVis.userData && R.carVis.userData.unitDrive) {
      try { R.carVis.userData.unitDrive({ thr: 0.75, agl: Math.max(0, c.y), speed: 100, vy: 0 }, dt); } catch (e) {}
    } else if (F && F.animate) {
      try { F.animate(R.carVis, R.afs || (R.afs = { gear: 0, power: 0.75, running: true, lights: "on", landing: false }), dt); } catch (e) {}
    }
  }

  if (CBZ.onAlways) CBZ.onAlways(46.2, function (dt) {
    if (!net.active || g.mode !== "city" || remotes.size === 0) return;
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    for (const R of remotes.values()) {
      if (!net.players.has(R.id)) continue;
      const t = R.clock.time(R.driving);
      // --- on foot ---
      if (!R.driving) {
        // A local hit-stop must not stall the remote player's position.
        // Keep the same 100 ms maximum step as the game loop.
        const s = R.way.at(t, CBZ.wallDt == null ? dt : Math.min(0.1, CBZ.wallDt));
        if (!s) continue;
        if (!R.group) buildRig(R);                          // (made while he still loads: it is ready when he is)
        if (root && R.group.parent !== root) root.add(R.group);
        R.group.visible = !R.loading;
        if (R.netRag) { R.at = R.group.position; continue; }          // (his body is falling: city/ragdoll.js has it)
        if (R.lies && CBZ.bodyFall.active(R)) { CBZ.bodyFall.tick(R, dt); R.at = R.group.position; continue; }
        R.group.position.set(s.x, s.y || 0, s.z);
        R.at = R.group.position;
        R.group.rotation.y = s.h;
        if (R.loading) continue;
        if (R.dead) {
          // he falls as he fell on his own machine (netseen.js "fall"); without a word of it, laid down
          if (!R._deadPosed && R.fell && performance.now() - R.fell.t < 1500 && CBZ.cityRagdollNet) { try { R.netRag = !!CBZ.cityRagdollNet(R, R.fell.p, R.fell.d, R.fell.f); } catch (e) {} R._deadPosed = R.netRag; }
          if (!R._deadPosed && performance.now() - R.deadAt > 220 && CBZ.bodyFall) { R.lies = !!CBZ.bodyFall.start(R, { dead: true, hold: true, force: 0 }); R._deadPosed = true; }
        } else if (CBZ.animChar || (CBZ.gait && CBZ.gait.share)) {
          const cam = CBZ.camera && CBZ.camera.position || (CBZ.player && CBZ.player.pos);
          const dx = cam ? s.x - cam.x : 0, dz = cam ? s.z - cam.z : 0;
          if (dx * dx + dz * dz > 400 && CBZ.gait && CBZ.gait.share) CBZ.gait.share(R.ch, s.s || 0, dt, true);
          else if (CBZ.animChar) CBZ.animChar(R.ch, s.s || 0, dt);
        }
        // (a gun in his hand is held up, as anybody's is who means to use it)
        try {
          if (R.aim && !R.dead && CBZ.actorReadyPose) {
            CBZ.actorReadyPose(R, dt);
          } else if (CBZ.syncActorWeapon) {
            const wk = (R.armed ? 1 : 0) + "|" + (R.weapon || "") + "|" + (R.dead ? 1 : 0);
            if (R._lastWepKey !== wk) { R._lastWepKey = wk; CBZ.syncActorWeapon(R); }
          }
        } catch (e) {}
        continue;
      }
      if (R.group) R.group.visible = false;
      if (R.fly) { flies(R, t, dt); continue; }
      // --- driving: hide rig, show their car ---
      const c = R.carWay.at(t, dt);
      if (!c) continue;
      if (!R.carVis) {
        try { R.carVis = CBZ.cityBuildAmbientCarVisual ? CBZ.cityBuildAmbientCarVisual(R.carLook && R.carLook.m || undefined, R.carLook && R.carLook.p) : null; } catch (e) { R.carVis = null; }
        if (R.carVis) {
          const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
          if (root) root.add(R.carVis);
        }
      }
      if (R.carVis) {
        attach(R.carVis);
        R.carVis.position.set(c.x, c.y, c.z);
        R.carVis.rotation.y = c.h;
        R.at = R.carVis.position;
        if (CBZ.carInstances) {
          let cp = R._carProxy;
          if (!cp || cp.group !== R.carVis) {
            if (cp && cp._proxy) CBZ.carInstances.release(cp);
            cp = R._carProxy = { group: R.carVis, pos: R.carVis.position, heading: c.h, v: c.v || 0, _proxy: false, _proxyRec: null };
          } else {
            cp.heading = c.h;
            cp.v = c.v || 0;
          }
          const cam = CBZ.camera && CBZ.camera.position;
          if (cam) {
            const dx = c.x - cam.x, dy = c.y - cam.y, dz = c.z - cam.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (cp._proxy) {
              if (d2 < CAR_PROXY_OUT2) CBZ.carInstances.release(cp);
            } else if (d2 > CAR_PROXY_IN2 && (!CBZ.carMoverD2 || d2 < CBZ.carMoverD2())) {
              CBZ.carInstances.acquire(cp, true);
            }
          }
        }
      }
    }
  });

  if (CBZ.onAlways) CBZ.onAlways(46.35, function (dt) { if (net.active && g.mode === "city") for (const R of remotes.values()) tagTick(R, dt); });
})();
