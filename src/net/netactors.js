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
    const who = CBZ.townFolk ? CBZ.townFolk((id * 0.6180339887) % 1, (id * 0.7548776662) % 1 * 0.9) : { skin: 0xba8b6f, hair: 0x2a2018, heritage: null };
    return {
      color: st.color,
      torso: st.torso != null ? st.torso : base,
      legs: st.legs != null ? st.legs : 0x23262e,
      skin: who.skin, hair: who.hair, heritage: who.heritage,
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
  // his name, and under it what he is called (city/title.js), if he is called something
  const UNDER = "600 32px Fredoka, sans-serif";
  function nameSheet(text, color, title) {
    const x = document.createElement("canvas").getContext("2d"); x.font = FONT;
    let w = x.measureText(text).width; if (title) { x.font = UNDER; w = Math.max(w, x.measureText(title).width); } w = Math.ceil(w) + 16;
    return sheet("n|" + text + "|" + color + (title ? "|" + title : ""), w, title ? 102 : 64, function (x) {
      const line = function (s, y, font, c) { x.font = font; x.strokeText(s, w / 2, y); x.fillStyle = c; x.fillText(s, w / 2, y); };
      x.textAlign = "center"; x.textBaseline = "middle"; x.lineJoin = "round"; x.lineWidth = 9; x.strokeStyle = "rgba(0,0,0,.82)"; line(text, 34, FONT, color); if (title) line(title, 78, UNDER, "#d9dee8");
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
    const title = CBZ.givenTitle ? CBZ.givenTitle.of(R.id) : ""; if (R.tag && R.tagT !== title) dropTag(R);
    if (!R.tag) {
      R.tagT = title;
      const mk = function (m, order) { const s = new THREE.Sprite(m); s.renderOrder = order; s.name = "player name"; s.raycast = function () {}; return s; };
      R.tag = mk(nameSheet(net.cleanName(R.name), "#ffffff", title), 5); R.tag.center.set(0.5, 0);
      R.sign = mk(loudSheet(0), 5); R.tagH = null;
    }
    if (R.tag.parent !== root) { root.add(R.tag); root.add(R.sign); }
    // Keep the name above the canopy, including while the pilot first arrives.
    const dims = R.driving && R.carVis && (R.fly ? R.carVis.userData.aircraftDims : R.carVis.userData.vehicleDims);
    const want = R.driving ? (dims && dims.height || 1.55) + 0.25 : (CBZ.charHeadY ? CBZ.charHeadY(R.ch) : 1.97) - (R.crouch ? 0.45 : 0) + 0.03;
    R.tagH = R.tagH === null ? want : R.tagH + (want - R.tagH) * Math.min(1, dt * 10);
    const h = 0.052 * Math.max(4, Math.min(30, d)) * (cam.fov < 60 ? cam.fov / 60 : 1) * (R.tagT ? 1.6 : 1), w = h * R.tag.material.userData.wide;       // (a scope does not blow it up)
    R.tag.scale.set(w, h, 1); R.tag.position.set(at.x, at.y + R.tagH, at.z);
    R.headY = R.tagH + h - 0.24;            // (what he says stands over his name: systems/speech.js)
    // (it falls slower than it rises, or it would flicker between two syllables)
    const l = CBZ.netVoice ? CBZ.netVoice.loud(R.id) : 0; R.loud = l > (R.loud || 0) ? l : Math.max(0, (R.loud || 0) - dt * 2.2);
    R.sign.visible = R.loud > 0.02; R.tag.visible = true;
    if (R.sign.visible) {
      R.sign.material = loudSheet(R.loud > 0.72 ? 3 : R.loud > 0.45 ? 2 : R.loud > 0.18 ? 1 : 0);
      const sh = h / (R.tagT ? 1.6 : 1), sw = sh * R.sign.material.userData.wide; R.sign.scale.set(sw, sh, 1); R.sign.position.copy(R.tag.position); R.sign.center.set(-(w / 2) / sw, 0);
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
    const options = Object.assign({ legs: s.legs, torso: s.torso, collar: s.torso, arms: s.torso, skin: s.skin, hair: s.hair, heritage: s.heritage || undefined, face: R.id % 61, shoes: 0x2b2b2b, ownEyes: true }, look || {});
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
    if (R.garment) CBZ.cityRecolorRig?.(ch, R.garment.colors, R.garment);
    if (R.displayArmor?.length) dressRemoteArmor(R, R.displayArmor);
    if (R.wears) R.worn = CBZ.cityWearItems?.(ch, R.wears) || null;
  }

  function attach(group) {
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    if (root && group.parent !== root) root.add(group);
  }

  function unseatRemote(R) {
    if (!R._riding) return;
    CBZ.carSeats.releaseRef(R._riding, R);
    if (R._npcAttached) CBZ.npcLife.detach(R);
    R._riding = null;
  }
  function seatRemote(R, car) {
    if (!CBZ.npcLife || !CBZ.carSeats || !CBZ.carSeatPlacement || R.loading) return;
    const slot = R._chair || "driver";
    if (R._riding === car && R._npcAttached?.anchor?.carSeat === slot) {
      R.group.visible = true;
      return;
    }
    unseatRemote(R);
    const place = CBZ.carSeatPlacement(car, slot);
    if (!place || place.anchor.carSeat !== slot || CBZ.carSeats.occupant(car, slot)) return;
    if (!R.group) buildRig(R);
    if (!CBZ.carSeats.claim(car, slot, CBZ.carSeats.remoteOccupant(R.id, R))) return;
    if (!CBZ.npcLife.attach(R, place.parent, place.anchor)) {
      CBZ.carSeats.releaseRef(car, R);
      return;
    }
    R._riding = car;
  }

  function dropRig(R) {
    unseatRemote(R);
    if (R.board) CBZ.snowboardNet.off(R);
    if (R.rode) CBZ.beastRideOff(R);
    if (R.armorForm) dressRemoteArmor(R, []);
    if (R.worn) { CBZ.cityWearItems(null, null, R.worn); R.worn = null; }
    if (R.group && R.group.parent) R.group.parent.remove(R.group);
    R.ch = R.char = null; R.group = null; R._mass = 0;
  }

  const CAR_PROXY_IN2 = 36 * 36, CAR_PROXY_OUT2 = 30 * 30;
  function dropCar(R) {
    unseatRemote(R); R.inCar = null;
    if (R._carProxy && R._carProxy._proxy && CBZ.carInstances) CBZ.carInstances.release(R._carProxy);
    R._carProxy = null;
    if (R.carVis && R.carVis.parent) R.carVis.parent.remove(R.carVis);
    if (R.carVis && R.afs && CBZ.airframes?.rig?.(R.carVis)) {
      // A peer may switch vehicles before the pilot update first observes
      // the group in the scene. Retire the seat and the LOD entry together.
      const seat = R.carVis.userData.pilotRig;
      if (seat?.craft) seat.craft.destroyed = true;
      CBZ.airframes.dispose?.(R.carVis);
    }
    R.carVis = null; R.carModel = undefined; R._airBuild = null; R.afs = null; R.tagH = null;
  }

  function getR(id) {
    let R = remotes.get(id);
    if (!R) {
      const info = net.players.get(id) || { name: "Player " + id, role: "civ" };
      R = {
        id, name: info.name || "Player " + id, role: info.role || "civ",
        netKind: "player", netId: id, isPlayer: true,
        hp: 200, dead: false, ko: 0, armed: false, weapon: null,
        clock: net.clock(), way: net.track("foot"), carWay: net.track("car"), driving: false, loading: true,
        netHurt: function (dmg, fx, fz, reason, imp) {
          const shot = imp && net.isHost() ? CBZ.killReplay?.pack?.(imp) : undefined;
          // (and who it was, by name: his copy over there only knows how he looks)
          const w = imp && imp.by && CBZ.cityWho ? CBZ.cityWho(imp.by) : null;
          net.sendEv({ e: "nhurt", to: id, dmg: Math.round(dmg), fx, fz, reason, shot, by: w ? [w.name, w.what, imp.by.nid | 0] : undefined });
        },
      };
      remotes.set(id, R);
    }
    return R;
  }

  CBZ.netRemoteActor = function (id) { return remotes.get(id) || null; };
  // (seated: also who sits in a car, where his body is. For a bullet, not for a fist or a door)
  CBZ.netRemoteTargets = function (out, seated) {
    for (const R of remotes.values()) if (R.group && !R.dead && !R.loading && (!R.driving || seated && !R.fly && (R._npcAttached || R.inCar))) out.push(R);
    return out;
  };
  // EVERY remote (incl. drivers) — collisions, mow-downs, voice positioning
  CBZ.netRemoteList = function (out) {
    for (const R of remotes.values()) out.push(R);
    return out;
  };
  // A fast aircraft can cross several metres per update. Draw position
  // and attitude on the same sender clock, without the car's interpolation
  // buffer or a second frame-rate-dependent filter on the bank angle.
  // Never feed a prediction back to the authoritative carWay samples.
  function airTrack() {
    const orientation = new THREE.Quaternion(), previous = new THREE.Quaternion();
    const out = { x: 0, y: 0, z: 0, q: new THREE.Quaternion() };
    const velocity = new THREE.Vector3(), bend = new THREE.Vector3();
    const angular = new THREE.Vector3(), rate = new THREE.Vector3();
    let vx = 0, vy = 0, vz = 0, phase = 0, stableMs = 0, speed = 0, lead = 0, turn = 0;
    return {
      // Interceptors consume measured world velocity in metres per second.
      get vx() { return vx * 1000; },
      get vy() { return vy * 1000; },
      get vz() { return vz * 1000; },
      push(n, f, p) {
        previous.copy(orientation);
        orientation.fromArray(f, 4).normalize();
        if (!Number.isFinite(orientation.w)) orientation.copy(previous);
        const ms = p ? n - p.n : 0;
        const dx = ms && (f[1] - p.x) / ms, dy = ms && (f[2] - p.y) / ms, dz = ms && (f[3] - p.z) / ms;
        const observed = Math.hypot(dx, dy, dz), air = f[8] * 0.001; // m/ms
        const valid = ms >= 8 && ms <= 330 && observed <= 0.52 && !(f[8] === 0 && p.v > 5);
        if (valid && ms <= 180) { vx = dx; vy = dy; vz = dz; }
        else vx = vy = vz = 0;

        // A dropped update can leave a long gap. Only bridge it for a plane
        // still flying in the same direction at a credible, steady airspeed.
        const aligned = observed > 0.015 && dx * velocity.x + dy * velocity.y + dz * velocity.z > 0.97 * observed * speed;
        const steady = valid && aligned && air > 0.025 && air < 0.35 && observed > air * 0.22 &&
          observed < air * (ms > 180 ? 1.15 : 2.8) && Math.abs(f[8] - p.v) < f[8] * 0.18 && !/^heli/.test(f[0]);
        bend.set(0, 0, 0);
        // A small teleport can pass the global speed limit yet be impossible
        // along the previous track. Snap the draw pose, preserving telemetry.
        const jump = stableMs && ((observed - air) * ms >= 10 || (observed > 0.06 && !aligned) || f[8] < 5);
        if (!valid || jump || (ms > 180 && !steady)) {
          speed = phase = stableMs = lead = turn = 0;
          velocity.set(0, 0, 0);
          angular.set(0, 0, 0);
          rate.set(0, 0, 0);
          return;
        }

        const stableSpeed = Math.abs(speed - observed) < observed * 0.12;
        speed = steady ? air : observed;
        lead = aligned && (steady || stableSpeed) ? Math.min(18, 2.4 / speed) : 0;
        stableMs = steady ? Math.min(180, stableMs + ms) : 0;
        velocity.set(dx, dy, dz);
        let step = ms;
        if (steady) {
          // A busy sender advances physics and timestamps packets at different
          // instants. Recover the physics step from distance / airspeed, then
          // decay the timing residual without adding a render-frame delay.
          step = Math.max(8, ms * observed / air);
          phase = Math.max(-30, Math.min(30, (phase + ms - step) * Math.exp(-ms / 50)));
          // planeStep flies down local +Z. Use the nose for a coordinated
          // turn only when it matches travel, otherwise follow displacement.
          velocity.set(0, 0, 1).applyQuaternion(orientation);
          if (velocity.x * dx + velocity.y * dy + velocity.z * dz > observed * 0.997) {
            bend.set(0, 0, 1).applyQuaternion(previous);
            bend.subVectors(velocity, bend).multiplyScalar(air / step);
            if (bend.lengthSq() > air * air * 0.002 ** 2) bend.set(0, 0, 0);
            velocity.multiplyScalar(air);
          } else velocity.set(dx, dy, dz).multiplyScalar(air / observed);
        } else phase = 0;

        // Local quaternion delta gives the half-angle rate for a short arc.
        // Resolve q/-q before filtering. A single tap or roll reversal gives
        // much less evidence for a sustained bank than two matching samples.
        previous.conjugate().multiply(orientation);
        const roll = rate.z;
        rate.set(previous.x, previous.y, previous.z).multiplyScalar((previous.w < 0 ? -1 : 1) / step);
        if (rate.lengthSq() < 0.003 ** 2) {
          angular.lerp(rate, steady ? 1 - Math.exp(-step / 40) : 1);
          if (roll * rate.z < 0.2 * Math.max(roll * roll, rate.z * rate.z)) angular.z *= Math.min(0.65, step / 75);
          turn = Math.min(steady ? 125 : 55, (steady ? 0.18 : 0.087) / angular.length());
        } else {
          angular.set(0, 0, 0);
          rate.set(0, 0, 0);
          turn = 0;
        }
      },
      at(t, p, transit) {
        // Half the reciprocal clock sum estimates one-way transit. Grow
        // the coast budget only as a timed track earns confidence. Keep
        // the old 24 m limit without timing and cap timed travel at 60 m.
        const timed = stableMs && transit > 0;
        const extra = timed ? Math.min(180, 0.5 * transit) : lead;
        const age = Math.max(0, t - p.n + extra + phase);
        const max = timed ? 60 : 24;
        const dt = Math.min(age, timed ? Math.min(420, 220 + extra + stableMs) : 125, max / speed);
        const k = 0.4 * dt * dt; // damp acceleration as pilot input can change
        const x = velocity.x * dt + bend.x * k;
        const y = velocity.y * dt + bend.y * k;
        const z = velocity.z * dt + bend.z * k;
        const d2 = x * x + y * y + z * z, scale = d2 > max * max ? max / Math.sqrt(d2) : 1;
        out.x = p.x + x * scale; out.y = p.y + y * scale; out.z = p.z + z * scale;
        const h = Math.min(age, turn);
        out.q.set(angular.x * h, angular.y * h, angular.z * h, 1).normalize().premultiply(orientation);
        return out;
      },
    };
  }

  // Each pilot already measures arrival minus send time. Add the two
  // minimum differences to cancel the unrelated clock origins. This is
  // a round-trip estimate, so never use it to validate a hit or a lock.
  // No separate ping loop: a word now and then, oftener while both fly.
  net.onEv?.("airtime", function (m) {
    if (m.to !== net.id || !Number.isSafeInteger(m.d)) return;
    const r = remotes.get(m.id);
    if (r) r.clock.mate(m.d);                              // (net.js trip(): everybody is drawn as far ahead as his words are old)
    if (!CBZ.player?._aircraft || !r?.fly || r.dead || r.loading || performance.now() - r.fly.up > 500) return;
    const rtt = r.clock.baseline() + m.d;
    if (!(rtt >= 0 && rtt < 1200)) return;
    CBZ.playLog?.packet(rtt);
    r.fly.other = m.d; r.fly.sampled = performance.now();
  });
  // ---- incoming state ------------------------------------------------------
  net.on("state", function (m) {
    CBZ.playLog?.packet();
    if (g.mode !== "city") return;
    const R = getR(m.id);
    if (R.loading && !m.ld) { R.way.clear(); net.came?.(m.id); }                 // (he is in: from here on)
    R.loading = !!m.ld;
    R.clock.heard(m.n);
    const heard = R.heardAt = performance.now();
    if (!R.measure) R.measure = heard + 700;
    else if (heard > R.measure && !R.loading) { R.measure = heard + 1500 + 700 * net.players.size; net.sendEv({ e: "airtime", to: R.id, d: Math.round(R.clock.baseline()) }); }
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
    R.dead = !!m.dead; R.crouch = !!m.cr; R.quiet = !!m.q; R.sb = Array.isArray(m.sb) && m.sb.length === 5 && m.sb.every(Number.isFinite) && !m.dead ? m.sb : null;
    R.sh = Array.isArray(m.sh) && m.sh.length === 3 && m.sh.every(Number.isFinite) ? m.sh : null;
    const wasDriving = R.driving;
    R.driving = !!(m.car || m.fly);
    if (!m.fly && R.fly) { R.fly = null; dropCar(R); R.carWay.clear(); }
    if (m.fly) {
      // A throttle change must never reset the prediction history or
      // cause another model to load. Old peers send just the model ID.
      const label = String(m.fly[0]);
      const cue = /_e[0-9a-f]{2}$/.test(label) ? parseInt(label.slice(-2), 16) : null;
      const type = cue == null ? label : label.slice(0, -4);
      if (!R.fly || R.fly.type !== type) {
        dropCar(R); R.carWay.clear();
        R.fly = { type, motion: airTrack() };
      }
      R.fly.engine = cue;
      R.fly.q = m.fly.slice(4, 8); R.fly.up = performance.now();
      R.fly.motion.push(m.n, m.fly, R.carWay.last());
      if (CBZ.player?._aircraft && net.tune.flightPredict !== false && !R.loading && !R.dead &&
          R.fly.up >= (R.fly.measure || 0) && R.carWay.last()) {
        R.fly.measure = R.fly.up + 1800; R.measure = R.fly.up + 4000;
        net.sendEv({ e: "airtime", to: R.id, d: Math.round(R.clock.baseline()) });
      }
      R.carWay.pushScalar(m.n, m.fly[1], m.fly[2], m.fly[3], 0, 0, m.fly[8] || 0, false);
    } else if (R.driving) {
      R.carWay.pushScalar(m.n, m.car[1], m.car[5] || 0, m.car[2], m.car[3], 0, m.car[4] || 0, false);
      R._chair = typeof m.cm?._seat === "string" && m.cm._seat.length <= 24 ? m.cm._seat : "driver";
      const look = m.car[0] + "|" + m.cp;
      if (R.carModel !== look) { dropCar(R); R.carModel = look; R.carLook = { m: m.cm?._catalog ? m.cm.name : m.cm, p: m.cp }; }
    } else if (wasDriving) { dropCar(R); R.carWay.clear(); }
    const wkey = m.w || null;
    R.weapon = wkey && wkey !== "fists" ? wkey : null;
    R.armed = !!R.weapon;
    R.aim = !!m.aim;   // holding a gun out (host turns this into NPC gunpoint fear)
  });

  // A reliable change event, independent of the movement cadence. The
  // pose and appearance streams may arrive in either order on a new join.
  // Cosmetic only. A remote outfit can never change health, drops or
  // protection. Keep the render proxy apart from the hittable actor.
  function dressRemoteArmor(R, ids) {
    if (!R.ch || !CBZ.cityArmorDressPed) return;
    const model = R.armorForm || { char: R.ch };
    CBZ.cityArmorDressPed(model, ids);
    R.armorForm = ids.length ? model : null;
  }
  const vestIds = [null, "softVest", "plateCarrier", "swatVest"];
  let sentArmor = -1;
  net.onEv?.("wornArmor", function (m) {
    if (g.mode !== "city" || m.id === net.id || !net.players.has(m.id) ||
        !Number.isInteger(m.k) || m.k < 0 || m.k > 7) return;
    const R = getR(m.id);
    if (R.armorCode === m.k) return;
    R.armorCode = m.k;
    R.displayArmor = [vestIds[m.k & 3], m.k & 4 ? "helmet" : null].filter(Boolean);
    dressRemoteArmor(R, R.displayArmor);
  });
  CBZ.onAlways?.(52.16, function () {
    if (!net.active || g.mode !== "city" || !net.players.size) { sentArmor = -1; return; }
    const kit = CBZ.player?._armorKit;
    const k = Math.max(0, vestIds.indexOf(kit?.chest)) | (kit?.head === "helmet" ? 4 : 0);
    if (sentArmor === k) return;
    net.sendEv({ e: "wornArmor", k });
    sentArmor = k;
  });
  // his hands are up (city/wayout.js): one word when they go up, one when they come down. The host's gangsters hold for it (city/peds.js npcAttack)
  let sentHands = false;
  net.onEv?.("hands", function (m) { if (g.mode === "city" && m.id !== net.id && net.players.has(m.id)) getR(m.id).handsUp = !!m.k; });
  CBZ.onAlways?.(52.18, function () {
    if (!net.active || g.mode !== "city" || !net.players.size) { sentHands = false; return; }
    const k = !!(CBZ.cityHandsUp && CBZ.cityHandsUp("gang")) && !CBZ.player.dead; if (k !== sentHands) { net.sendEv({ e: "hands", k: k ? 1 : 0 }); sentHands = k; }
  });
  let lastWardrobe = -1, lastLook = "";
  // his watch, his shades, his chain, his hat and his shoes, by their names (city/bling.js)
  net.onEv?.("wears", function (m) {
    if (g.mode !== "city" || m.id === net.id || !net.players.has(m.id) || !Array.isArray(m.w)) return;
    const R = getR(m.id), w = m.w.slice(0, 12), key = JSON.stringify(w); if (key === R.wearsKey) return;
    R.wearsKey = key; R.wears = w; if (R.ch && CBZ.cityWearItems) R.worn = CBZ.cityWearItems(R.ch, w, R.worn);
  });
  let sentWears = "[0,0,0,0,0,0,0,0,0,0]", wearsT = 0;
  CBZ.onAlways?.(52.17, function (dt) {
    if ((wearsT -= dt || 0.016) > 0) return; wearsT = 0.5;
    if (!net.active || g.mode !== "city" || !net.players.size || !CBZ.cityWornItems) return;
    const w = CBZ.cityWornItems(), key = JSON.stringify(w); if (!w.length || key === sentWears) return;
    net.sendEv({ e: "wears", w }); sentWears = key;
  });
  function resendWardrobe() { sentArmor = -1; sentHands = false; lastWardrobe = -1; lastLook = ""; sentWears = "[0,0,0,0,0,0,0,0,0,0]"; }
  net.on("join", resendWardrobe);
  net.on("welcome", resendWardrobe);
  net.onEv?.("wardrobe", function (m) {
    if (g.mode !== "city" || m.id === net.id || !net.players.has(m.id)) return;
    const rec = CBZ.cityWardrobeDecode?.(m.look);
    if (!rec) return;
    const R = getR(m.id), key = JSON.stringify(m.look);
    if (key === R.garmentKey) return;
    R.garmentKey = key;
    R.garment = rec;
    if (R.ch) CBZ.cityRecolorRig?.(R.ch, rec.colors, rec);
  });
  if (CBZ.onAlways) CBZ.onAlways(52.15, function () {
    if (!net.active || g.mode !== "city" || !net.players.size || !CBZ.cityWardrobeWire ||
        !g.cityWornOutfit || CBZ.cityOutfitRev === lastWardrobe) return;
    const look = CBZ.cityWardrobeWire(), key = JSON.stringify(look);
    if (key !== lastLook) net.sendEv({ e: "wardrobe", look });
    lastWardrobe = CBZ.cityOutfitRev; lastLook = key;
  });

  // Arrival may precede the unreliable pose sample, or the prop may
  // be rebuilt on respawn. Only ever dress the matching held weapon.
  net.onEv?.("gunfit", function (m) {
    if (g.mode !== "city" || !net.players.has(m.id) || m.id === net.id ||
        !Number.isInteger(m.c) || m.c < 0 || m.c > 65535) return;
    if (m.c && (typeof m.w !== "string" || m.w.length > 24 || !CBZ.weaponById?.(m.w))) return;
    const R = getR(m.id);
    R.fitGun = m.c ? m.w : null; R.fitCode = m.c;
  });
  function dressRemote(R) {
    const prop = R._weaponProp;
    if (!prop || !prop.visible || !CBZ.gunModsDressWith || !CBZ.gunModsFromCode) return;
    const id = prop.userData.weaponId;
    const code = R.fitGun === id ? R.fitCode || 0 : 0;
    if ((prop.userData.remoteFit || 0) === code) return;
    CBZ.gunModsDressWith(prop, id, CBZ.gunModsFromCode(id, code));
    prop.userData.remoteFit = code;
  }

  net.on("leave", function (m) {
    const R = remotes.get(m.id);
    m.way = R && !R.fly ? R.carWay.last() : null;            // (his car stays where it was: net/networld.js)
    if (R) { dropRig(R); dropCar(R); dropTag(R); remotes.delete(m.id); }
  });
  net.on("_offline", function () {
    for (const R of remotes.values()) { dropRig(R); dropCar(R); dropTag(R); }
    remotes.clear();
  });

  // ---- where he is drawn, and how he moves ----------------------------------
  // in the air: the airframe he flies, where and how it lies
  const _q = new THREE.Quaternion();
  // Only request known military assets. Older senders call the F-35 "jet".
  // The civilian airframe library has neither jet nor airliner templates.
  const wingBodies = new Map(), airLoads = new Map();
  let airUntil = 0;
  function militaryId(type) {
    if (type === "jet" || type === "f35") return "f35";
    if (CBZ.isFighterUnit?.(type)) return type;
    if (type === "heli-ah64_apache") return "ah64_apache";
    if (type === "heli-uh60_black_hawk") return "uh60_black_hawk";
    return type === "b2_spirit" || type === "a400m" || type === "b52" ? type : null;
  }
  // Until the unit file and rig arrive, keep the right outline and dimensions
  // under the sight. One shared 3D mesh per type, nose +Z like the real unit.
  const approachDims = {
    b2_spirit: [52.43,20.9,5.18], f35: [10.7,15.67,4.38],
    harrier: [9.25,14.12,3.55], f16: [9.96,15.03,4.88], f15: [13.05,19.43,5.63], rafale: [10.9,15.3,5.3],
    b52: [56.4,48.5,12.4], a400m: [42.4,45.1,14.7],
    ah64_apache: [14.63,17.73,4.95], uh60_black_hawk: [16.36,19.76,5.13],
  };
  function approachBody(id) {
    const [span,length,height] = approachDims[id];
    if (!wingBodies.has(id)) {
      const heli = id === "ah64_apache" || id === "uh60_black_hawk";
      const heavy = id === "b52" || id === "a400m";
      const b2 = id === "b2_spirit", y = b2 ? 2.35 : heavy ? 5 : 1.85, points = [];
      // Half-span, leading and trailing Z, thickness at each section.
      const sections = b2
        ? [[0,10.45,-10.45,3.45],[7,5.9,-5.9,1.3],[10.8,3.44,-8.37,1],[17.5,-.91,-4,.35],[26.215,-6.57,-9.66,.16]]
        : heli ? [[0,6,-10,2.5],[.3,5.8,-9.6,1.8],[1.45,3.2,-3.9,1.5]]
        : heavy ? [[0,length/2,-length/2,5],[2,length*.4,-length*.4,4],[2.7,6,-3,1.8],
          [span/2,id==="b52"?-9:1,id==="b52"?-12:-2,.4]]
        : [[0,7.835,-7.835,2],[.8,4.7,-7.3,1.65],[1.6,1.6,-4,.45],[5.35,-.93,-2.45,.15]];
      function face(a,b,c) { points.push(...a,...b,...c); }
      function panel(a,b,c,d) { face(a,b,c); face(c,d,a); }
      for (const sign of [-1,1]) {
        let last;
        for (const [w,front,rear,h] of sections) {
          const x = w * sign, mid = front * .65 + rear * .35;
          const row = [[x,y,front],[x,y+h*.67,mid],[x,y,rear],[x,y-h*.33,mid]];
          if (last) for (let j=0;j<4;j++) panel(last[j],row[j],row[(j+1)%4],last[(j+1)%4]);
          last = row;
        }
        panel(...last);
        if (heavy) {
          panel([0,5,-16],[0,height,-21],[0,height,-23],[0,5,-22]);
          panel([0,7,-17],[sign*8,7,-20],[sign*8,7,-22],[0,7,-21]);
        } else if (heli) {
          panel([0,2,-7],[0,height,-9],[0,height,-10],[0,2,-10]);
          panel([0,3.8,-.15],[sign*span/2,3.8,-.15],[sign*span/2,3.8,.15],[0,3.8,.15]);
          panel([-.15,3.8,0],[-.15,3.8,sign*span/2],[.15,3.8,sign*span/2],[.15,3.8,0]);
        } else if (!b2) {
          panel([sign,2,-3],[sign*1.85,4.38,-5],[sign*1.85,4.38,-6.1],[sign,2,-7]);
          panel([sign,1.8,-4],[sign*3.25,1.8,-5.9],[sign*3.25,1.8,-7.3],[sign,1.8,-6.8]);
        }
      }
      const geom = new THREE.BufferGeometry();
      geom.setAttribute("position", new THREE.Float32BufferAttribute(points,3));
      geom.computeVertexNormals(); geom._shared = true;
      const mat = new THREE.MeshLambertMaterial({color:b2 ? 0x383b40 : 0x737d85, side:THREE.DoubleSide});
      wingBodies.set(id,{geom,mat});
    }
    const {geom,mat} = wingBodies.get(id);
    const mesh = new THREE.Mesh(geom,mat);
    mesh.name = id + "-approach";
    mesh.userData.aircraftDims = {span,length,height};
    mesh.userData.dynamic = mesh.userData.keepFar = true;
    return mesh;
  }
  function outfit(R, id, at) {
    const M = CBZ.milModels;
    if (!R.carVis) {
      R.carVis = approachBody(id);
      R.carVis.quaternion.fromArray(R.fly.q);
      R._airBuild = { steps: null, retry: 0 };
    }
    const work = R._airBuild;
    if (!work || !M || !M.build) return;
    const now = performance.now();
    if (work.retry > now) return;
    if (!M.has || !M.has(id)) {
      if (M.load && !(airLoads.get(id) > now)) {
        airLoads.set(id, now + 10000);
        try { const p = M.load([id]); if (p && p.catch) p.catch(function () {}); } catch (e) {}
      }
      return;
    }
    // Share a single preparation budget across all incoming aircraft. The
    // kit shares its iterator with Fort Brandt, even if a peer leaves midway.
    if (!airUntil) airUntil = now + 1.7;
    if (now >= airUntil) return;
    try {
      if (M.prepare) {
        const it = work.steps || (work.steps = M.prepare(id, {}));
        while (!it.next().done) if (performance.now() >= airUntil) return;
        if (performance.now() >= airUntil) return;
      }
      const built = M.build(id);
      if (built && built.group) {
        const group = built.group, pilot = group.userData.pilot;
        if (pilot && pilot.userData.crewFigure) pilot.visible = true;
        group.userData.dynamic = group.userData.keepFar = true;
        group.position.set(at.x, at.y, at.z);
        group.quaternion.copy(at.q || R.carVis.quaternion);
        // A newly seen aircraft is already up there, not rolling from the
        // origin with its landing gear down. Seed the rig at the first pose.
        if (built.rig && built.rig.settle) built.rig.settle();
        if (R.carVis.parent) R.carVis.parent.remove(R.carVis);
        R.carVis = group;
        R._airBuild = null;
        return;
      }
    } catch (e) { work.steps = null; }
    work.retry = now + 3000;
  }
  // Reconstruct control movement from the same interpolated attitude the
  // observer sees. This keeps the nine-value plane message unchanged.
  const _attitude = new THREE.Euler();
  function airCues(R, c, dt) {
    const s = R.afs || (R.afs = {running:true, pilot:"player", groundT:0});
    const heli = R.fly.type.startsWith("heli-");
    if ((s.groundT -= dt) <= 0 || s.ground == null) {
      s.groundT = 0.12;
      s.ground = CBZ.floorAt ? CBZ.floorAt(c.x,c.z) || 0 : 0;
      if (heli && CBZ.surfaceTopAt) s.ground = Math.max(s.ground, CBZ.surfaceTopAt(c.x,c.z,c.y+0.15,0.5) ?? s.ground);
    }
    const a = _attitude.setFromQuaternion(R.carVis.quaternion,"YXZ");
    const agl = s.agl = Math.max(0, c.y - s.ground);
    const v = s.speed = R.carWay.last().v;
    s.vy = R.fly.motion.vy;
    const first = s.bank == null, inv = first ? 0 : 1 / Math.max(0.004,dt);
    const yaw = a.y - (s.heading || 0);
    s.ail = Math.max(-1,Math.min(1,(a.z - (s.bank || 0))*inv*1.2 + a.z*.4));
    s.elev = Math.max(-1,Math.min(1,((s.pitch || 0)-a.x)*inv*1.5));
    s.rud = Math.max(-1,Math.min(1,Math.sin(yaw)*inv*(agl<2?1.2:.6)));
    s.bank = a.z; s.pitch = a.x; s.heading = a.y;
    if (first) {
      const type = R.fly.type;
      const profile = type === "single" ? "prop" : type === "narrowbody" ? "airliner" : type === "b2_spirit" ? "spirit" :
        type === "f35" ? "jet" : type === "a400m" ? "cargo" : type === "b52" ? "bomber" : type;
      s.row = CBZ.cityWingRow?.(profile);
    }
    const row = s.row;
    const vs = row?.vstall || 20;
    if (first) s.gear = agl < 45 ? 1 : 0;
    if (agl < 30 || (s.vy < -.5 && agl < Math.min(220,Math.max(-10*s.vy, v < vs*1.7 ? 160 : 0)))) s.gear = 1;
    else if (agl > 45 && (s.vy > .5 || agl > 240 || v >= vs*1.7 && s.vy >= 0)) s.gear = 0;
    s.flap = agl < 300 && v < vs*1.8 ? .65 : 0;
    s.lights = agl > 2 ? "on" : "nav"; s.landing = agl < 250;
    const power = heli ? (agl < 1.4 && v < 1 && Math.abs(s.vy)<.2 ? .33 : 1)
      : Math.min(1,.12 + .78*v/(row?.vmax || 210) + Math.min(.3,Math.max(0,s.vy*.02)));
    s.power = s.thr = first ? power : s.power + (power-s.power)*Math.min(1,dt*2.5);
    const engine = R.fly.engine;
    if (engine != null) s.power = s.thr = (engine & 15) / 15;
    s.vector = R.fly.type === "harrier" ? (engine >> 4) / 15 : 0;
    if (s.vector > .2) s.gear = 1;
    s.afterburner = R.fly.type === "harrier" ? 0 : (engine >> 4) / 15;
    s.rotor = heli ? s.power*30/28 : false;
    return s;
  }
  function flies(R, t, dt) {
    const predict = net.tune.flightPredict !== false;
    const rtt = R.fly.up - R.fly.sampled < 4000 ? R.clock.baseline() + R.fly.other : 0;
    const c = predict ? R.fly.motion.at(t, R.carWay.last(), rtt) : R.carWay.at(t, dt, R.clock.trip());
    const F = CBZ.airframes; if (!c) return;
    const unit = militaryId(R.fly.type);
    if (unit) {
      if (!R.carVis || R._airBuild) outfit(R, unit, c);
    } else if (!R.carVis && F) {
      const type = R.fly.type === "airliner" ? "narrowbody" : R.fly.type;
      const heli = type === "heli" || type.startsWith("heli-");
      const variant = heli && F.heliVariants?.includes(type.slice(5)) ? type.slice(5) : "civil";
      try { R.carVis = heli ? F.build("heli", { variant }) : F.build(F.types.includes(type) ? type : "single", {}); } catch (e) { R.carVis = null; }
      if (R.carVis) {
        R.carVis.quaternion.fromArray(R.fly.q);
        if (CBZ.airSeatCosmeticPilot) {
          CBZ.airSeatCosmeticPilot(R.carVis,heli ? "heli" : /body$/.test(type) ? "airliner" : "prop",type);
          if (R.carVis.userData.pilot) R.carVis.userData.pilot.visible = true;
        }
      }
    }
    if (!R.carVis) return;
    attach(R.carVis); R.carVis.position.set(c.x, c.y, c.z); R.at = R.carVis.position;
    if (predict) R.carVis.quaternion.copy(c.q);
    else R.carVis.quaternion.slerp(_q.fromArray(R.fly.q), 1 - Math.exp(-12 * dt));
    if (R.carVis.userData && R.carVis.userData.unitDrive) {
      const ud = R.carVis.userData;
      const cues = airCues(R,c,dt);
      try { ud.unitDrive(cues, dt); } catch (e) {}
      // The B-2 rig banks an AI wing independently of its root. A peer
      // already sends the visible wing attitude, including that bank.
      if (unit === "b2_spirit" && ud.rig?.state?.lean) ud.rig.state.lean.quaternion.identity();
    } else if (!R._airBuild && F && F.animate) {
      const initial = !R.afs, cues = airCues(R,c,dt);
      if (initial && F.poseGear) F.poseGear(R.carVis,cues.gear);
      try { F.animate(R.carVis, cues, dt); } catch (e) {}
    }
  }

  let lookedAt = 0;
  // (his car goes with him: he is at its wheel)
  function hideRide(R, away) {
    if (away && R._carProxy && R._carProxy._proxy && CBZ.carInstances) CBZ.carInstances.release(R._carProxy);
    R.carVis.visible = !away;
  }
  // ms after the last picture: how far each one on foot would have gone in one drawn now (systems/fpsmode.js, a round that lands between two)
  CBZ.netStrideAhead = function (ms) {
    for (const R of remotes.values()) {
      const a = R._strideAhead || (R._strideAhead = new THREE.Vector3()); a.set(0, 0, 0);
      if (R.driving || !R._walkingFrame || R.netRag || R.lies || R.sb || R.rode || !R.group) continue;
      const s = R.way.peek(ms); if (!s) return false;
      a.set(s.x - R.group.position.x, s.y - R.group.position.y, s.z - R.group.position.z);
      if (a.lengthSq() > 4) a.set(0, 0, 0);
    }
    return true;
  };
  if (CBZ.onAlways) CBZ.onAlways(46.2, function (dt) {
    if (!net.active || g.mode !== "city" || remotes.size === 0) return;
    airUntil = 0;
    const root = CBZ.city && CBZ.city.arena && CBZ.city.arena.root;
    const now = performance.now(), slept = now - lookedAt > 1000; lookedAt = now;
    for (const R of remotes.values()) {
      if (!net.players.has(R.id)) continue;
      // Not a word for half a minute: he stands there no longer (his seat in the room is kept). With his next word he does again.
      if (slept) R.heardAt = Math.max(R.heardAt, now - 1000);          // (it was I who was away)
      if (!R.loading && now - R.heardAt > 30000) R.loading = true;
      if (R.driving && R.carVis && R.gone !== R.loading) hideRide(R, R.gone = R.loading);
      const t = R.clock.time();
      // --- on foot ---
      if (!R.driving) {
        // A local hit-stop must not stall the remote player's position.
        // Keep the same 100 ms maximum step as the game loop.
        const wdt = CBZ.wallDt == null ? dt : Math.min(0.1, CBZ.wallDt), s = R.way.at(t, wdt, R.clock.trip());
        if (!s) continue;
        if (!R.group) buildRig(R);                          // (made while he still loads: it is ready when he is)
        if (root && R.group.parent !== root) root.add(R.group);
        R.group.visible = !R.loading;
        if (R.netRag && R._ragSlot == null) { R.netRag = false; R.lies = !!(CBZ.bodyFall && CBZ.bodyFall.active(R)); }      // (a nearer body took his place in the solver)
        if (R.netRag) { R.at = R.group.position; continue; }          // (his body is falling: city/ragdoll.js has it)
        if (R.lies && CBZ.bodyFall.active(R)) { CBZ.bodyFall.tick(R, dt); R.at = R.group.position; continue; }
        const rides = R.sb && !R.dead && !R.loading && CBZ.snowboardNet; if (!rides && R.board) CBZ.snowboardNet.off(R);
        // Start and end of this rendered step. A bullet crossing between
        // them intersects in relative space. Never sweep a spawn or warp.
        const stride = R._strideDelta || (R._strideDelta = new THREE.Vector3());
        stride.set(s.x-R.group.position.x,(s.y||0)-R.group.position.y,s.z-R.group.position.z);
        if (!R._walkingFrame || R.loading || R.dead || stride.lengthSq()>4) stride.set(0,0,0);
        R._walkingFrame = !R.loading && !R.dead;
        R.group.position.set(s.x, s.y || 0, s.z);
        R.at = R.group.position;
        if (rides) { rides.ride(R, s, R.sb, dt); continue; }
        const mounted = !!CBZ.beastRide && CBZ.beastRide(R, s, dt); if (mounted) stride.set(0, 0, 0); else R.group.rotation.y = s.h;      // (on a horse: netbeasts.js)
        if (R.loading) continue;
        if (R.dead) {
          // he falls as he fell on his own machine (netseen.js "fall"); without a word of it, laid down
          if (!R._deadPosed && R.fell && performance.now() - R.fell.t < 1500 && CBZ.cityRagdollNet) {
            const F = R.fell; if (F.at && Math.hypot(F.at[0] - s.x, F.at[2] - s.z) < 6) { R.group.position.set(F.at[0], F.at[1], F.at[2]); R.group.rotation.y = F.h; } R._deathSeed = F.sd || null;
            try { R.netRag = !!CBZ.cityRagdollNet(R, F.p, F.d, F.f, F.z); } catch (e) {} R._deadPosed = R.netRag;
          }
          if (!R._deadPosed && performance.now() - R.deadAt > 220 && CBZ.bodyFall) { R.lies = !!CBZ.bodyFall.start(R, { dead: true, hold: true, force: 0 }); R._deadPosed = true; }
        } else if (!mounted && (CBZ.animChar || (CBZ.gait && CBZ.gait.share))) {
          const cam = CBZ.camera && CBZ.camera.position || (CBZ.player && CBZ.player.pos);
          const dx = cam ? s.x - cam.x : 0, dz = cam ? s.z - cam.z : 0;
          R.ch.crouch = R.crouch; R.ch.handsUp = !!R.handsUp;
          // Crossing back inside 20 m must give the borrowed stride back.
          // share(false) blends from that pose and replants both feet here.
          // His legs keep to the ground he covers here, not to the pace he sent (networld.js, the same rule).
          R.pace = R.pace === undefined ? s.go : R.pace + (s.go - R.pace) * (1 - Math.exp(-14 * wdt));
          const pace = !(s.s >= 0.05) && R.pace < 0.25 ? 0 : R.pace;
          if (CBZ.gait && CBZ.gait.share) CBZ.gait.share(R.ch, pace, wdt, dx * dx + dz * dz > 400);
          else if (CBZ.animChar) CBZ.animChar(R.ch, pace, wdt);
          // A deeply bent knee can roll the toe past the normal stride's
          // contact point. Settle just the legs, keeping the network root,
          // head and gun in place. Leave stair and slope contacts to gait.
          const gait = R.ch._gv;
          if (R.ch._cb > 0.3 && R.ch._gOn && R.ch._ab === "locomotion" &&
              gait?.moving && !gait.stair && !gait.tread && !gait.carried && Math.abs(gait.grad) <= 0.04)
            CBZ.gait?.settlePose?.(R.ch);
        }
        // (a gun in his hand is held up, as anybody's is who means to use it)
        try {
          if (R.aim && !R.dead && CBZ.actorReadyPose) {
            CBZ.actorReadyPose(R, dt);
          } else if (CBZ.syncActorWeapon) {
            const wk = (R.armed ? 1 : 0) + "|" + (R.weapon || "") + "|" + (R.dead ? 1 : 0);
            if (R._lastWepKey !== wk) { R._lastWepKey = wk; CBZ.syncActorWeapon(R); }
          }
          dressRemote(R);
        } catch (e) {}
        if ((R.sh || R.ch._rsh) && CBZ.shieldNet) CBZ.shieldNet.wear(R);
        continue;
      }
      R._walkingFrame = false;
      if (R.group) R.group.visible = false;
      if (R.board) CBZ.snowboardNet.off(R);
      if (R.fly) { flies(R, t, dt); continue; }
      // The same rig travels in the cabin and walks away on exit.
      const c = R.carWay.at(t, dt, R.clock.trip());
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
        const bike = R.carVis.userData.carVisual;
        if (bike?.userData.leanRider) {
          bike.userData.leanRider.visible = true;
          const d = c.h - R.carVis.rotation.y;
          const dy = Math.atan2(Math.sin(d),Math.cos(d));
          const lean = -Math.atan2(dy*(c.v || 0),9.81*Math.max(dt,.001));
          bike.rotation.z += (Math.max(-.78,Math.min(.78,lean))-bike.rotation.z)*(1-Math.exp(-7*dt));
          // The snapshot already carries height. Read the local slope
          // under each tyre to orient the remote body without extra bytes.
          const h = CBZ.cityCarGroundY;
          if (h && CBZ.camera.position.distanceToSquared(R.carVis.position) < 120*120) {
            const sx = .71*Math.sin(c.h), sz = .71*Math.cos(c.h);
            const f = h(c.x+sx,c.z+sz), b = h(c.x-sx,c.z-sz);
            const pitch = Math.abs(c.y-(f+b)*.5)<.65 ? Math.atan2(b-f,1.42) : 0;
            const a = R.carVis.rotation.x;
            R.carVis.rotation.set(a+(pitch-a)*(1-Math.exp(-15*dt)),c.h,0,"YXZ");
          } else R.carVis.rotation.set(0,c.h,0,"YXZ");
        } else R.carVis.rotation.y = c.h;
        R.at = R.carVis.position;
        {
          let cp = R._carProxy;
          if (!cp || cp.group !== R.carVis) {
            if (cp && cp._proxy) CBZ.carInstances?.release(cp);
            const u = R.carVis.userData, m = R.carLook && R.carLook.m;
            cp = R._carProxy = { group: R.carVis, pos: R.carVis.position, heading: c.h, v: c.v || 0, vx: 0, vz: 0, _proxy: false, _proxyRec: null, _netCar: { c: R.id },
              model: net.carModelOf ? net.carModelOf(m) : null, color: R.carLook && R.carLook.p, dims: u.vehicleDims, _bk: u.bodyKind, ai: false };
          } else {
            cp.heading = c.h;
            cp.v = c.v || 0;
          }
          const cam = CBZ.camera && CBZ.camera.position;
          if (!bike?.userData.leanRider && !R.carVis.userData.raceDriver) seatRemote(R, cp);
          // On a motorcycle the machine draws him, and a cabin may have no place for his rig:
          // a round finds him at the height he sits (systems/fpsmode.js, a rider with no body).
          if (!R._npcAttached && !R.group) buildRig(R);
          if (!R._npcAttached) R.group.visible = false;
          R.inCar = R._npcAttached ? null : cp;
          if (R.inCar && cp.headY == null) cp.headY = bike?.userData.leanRider ? 1.38 : (R.carVis.userData.vehicleDims?.height || 1.45) * 0.78;
          if (cam && CBZ.carInstances) {
            const dx = c.x - cam.x, dy = c.y - cam.y, dz = c.z - cam.z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (cp._proxy) {
              if (d2 < CAR_PROXY_OUT2) CBZ.carInstances.release(cp);
            } else if (!cp._kept && d2 > CAR_PROXY_IN2 && (!CBZ.carMoverD2 || d2 < CBZ.carMoverD2())) {
              CBZ.carInstances.acquire(cp, true);
            }
          }
        }
      }
    }
  });

  if (CBZ.onAlways) CBZ.onAlways(46.35, function (dt) { if (net.active && g.mode === "city") for (const R of remotes.values()) tagTick(R, dt); });
})();
