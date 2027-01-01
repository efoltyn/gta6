/* ============================================================
   net/netseen.js — WHAT HAPPENS IN THE ROOM HAPPENS FOR EVERYBODY.

   Where people and cars are goes in snapshots (netactors.js, networld.js).
   This is what HAPPENS to them and to the town: it is said once, by the one
   on whose machine it happened, and everybody's own game does the rest with
   the same code that did it there.
     boom   a detonation, with the numbers it was called with. The same charge
            at the same place opens the same wall, breaks the same glass and
            hurts whoever stands there: each his own player and his own street.
            (The host's people die on his word: networld.js "rag" and rows.)
     shots  every round fired by anybody: a flash, a tracer, a crack, dust where it lands
     wound  a round or a blade that went into somebody: the hole, the blood
     rocket, thrown   a rocket or a grenade on its way, a can of smoke
     dent   metal that was hit: where on the car, which way, how hard
     fall   a player who goes down dead: his body falls here as it fell there
     down   one of the host's people who collapses (systems/bodyfall.js), with the
            round that did it: the same fall, the same side, the same sprawl
     fell   a lamp, a tree, a sign, a yard of fence somebody drove down (city/standing.js)
     plane  one of the light aircraft over the town is brought down. Where they
            are needs no word: all fly by one clock, the host's.
   {t:"ev", e:"boom"|"dent"|"fell"|"fall"|"plane", ..}
============================================================ */
(function () {
  "use strict";
  if (typeof window === "undefined" || !window.CBZ || !window.CBZ.net || !window.THREE) return;
  const CBZ = window.CBZ, net = CBZ.net, g = CBZ.game;
  const r2 = function (v) { return Math.round((+v || 0) * 100) / 100; };
  const live = function () { return net.active && g.mode === "city" && g.state === "playing"; };
  let hearing = 0;                       // (inside somebody else's word: nothing of it is said again)

  // Mine owners alone test motion and produce the normal boom event.
  // Other players see the same idle/armed prop without a second trigger.
  const mineViews = new Map();
  function hideMine(key) {
    const m=mineViews.get(key);
    if (m) { m.removeFromParent(); mineViews.delete(key); }
  }
  function removeMines() { for(const k of mineViews.keys()) hideMine(k); }
  net.on("_offline",removeMines);
  net.on("welcome",removeMines);
  net.on("leave",m=>{for(let i=0;i<3;i++)hideMine(m.id+":"+i);});
  // A stationary mine has no pending movement update after a pause.
  // Replay its current pose on join even while the owner has paused.
  net.on("join",()=>{if(g.state==="playing" || g.state==="paused")CBZ.cityShareMines?.();});
  CBZ.netMineUpdate=function(slot,p) {
    if (!net.active || !net.players.size || g.mode!=="city") return;
    net.sendEv({e:"mineView",s:slot,p:p&&p.map(x=>Math.round(x*1000)/1000)});
  };
  net.onEv("mineView",function(m){
    if (!net.active || m.id===net.id || !net.players.has(m.id) || !Number.isInteger(m.s) || m.s<0 || m.s>=3) return;
    const key=m.id+":"+m.s, p=m.p;
    if (p==null) {hideMine(key);return;}
    if (!Array.isArray(p)||p.length!==8||!p.every(Number.isFinite)||p.some(v=>Math.abs(v)>1e6)||!CBZ.cityMineMesh||!CBZ.scene) return;
    let prop=mineViews.get(key);
    if (!prop) {
      prop=CBZ.cityMineMesh();
      prop.traverse(o=>{o.userData.mover=true;});
      mineViews.set(key,prop);
    }
    if (!prop.parent) CBZ.scene.add(prop);
    prop.position.fromArray(p);
    prop.quaternion.fromArray(p,3).normalize();
    CBZ.setMineArmed(prop,p[7]===1);
  });

  // ---- detonations -------------------------------------------------------------
  const SAID = [], KEEP = ["power", "radius", "scale", "charge", "dirx", "dirz", "mass", "speed", "energy", "frontal", "kind", "airburst", "cause", "lb", "contact", "door", "byPlayer"];
  // the same thing twice (a tank that both machines let go up): within a breath and a few steps it is one
  function known(k, x, y, z) {
    const now = performance.now();
    while (SAID.length && now - SAID[0].t > 900) SAID.shift();
    for (const s of SAID) if (s.k === k && Math.hypot(s.x - x, s.y - y, s.z - z) < 2.5) return true;
    SAID.push({ t: now, k: k, x: x, y: y, z: z }); return false;
  }
  let deep = 0, shotSeq = 0, activeRound = null;
  // Damage stays with each player's simulation. Only the structural result
  // is transferable to a peer that has no geometry yet. A sequence belongs
  // to its shooter, so the host's first shell and a guest's first shell differ.
  const rounds = new Map(), requests = new Set();
  const inRoom = () => net.active && g.mode === "city" && (g.state === "playing" || g.state === "paused");
  const roundKey = (src, seq) => src + ":" + seq;
  function round(src, seq, x, y, z) {
    bindBlows();
    if (!atHouses) keepBlows();
    const key = roundKey(src, seq);
    const r = {src, seq, key, x, y, z, cut:null};
    if (rounds.size >= 128) rounds.delete(rounds.keys().next().value);
    rounds.set(key, r);
    return r;
  }
  // Never use a rendered mesh, interpolated puppet or camera visibility to
  // place an occupant. Freeze the same network poses for a delayed lot reply.
  function poses() {
    const out = [];
    for (const id of net.players.keys()) {
      const actor = CBZ.netRemoteActor?.(id);
      if (!actor || actor.loading || actor.dead) continue;
      const p = actor.way?.last?.() || actor.pos;
      if (p) out.push({id, x:p.x, y:p.y, z:p.z});
    }
    return out;
  }
  net.houseOccupants = function (b, players = poses()) {
    if (!b || !CBZ.structure?.insideBuilding) return [];
    const ids = [];
    for (const p of players) if (CBZ.structure.insideBuilding(b, p.x, p.y, p.z)) ids.push(p.id);
    return ids;
  };
  function occupants(r, b) {
    net.lastHouseImpact = {src:r.src, seq:r.seq, x:b.ox, z:b.oz, inside:net.houseOccupants(b, r.poses)};
  }
  // A remote site can supply dimensions only. The host owns the impact
  // point, charge, direction, material response and any damage to its player.
  net.missingSurface = function (x, y, z, W, opts) {
    const r = activeRound;
    if (!r || !net.isHost() || !sameImpact(r,{x,y,z}) || !(W > 0 && Number.isFinite(W))) return;
    r.poses = poses();
    r.missing = { direct:true, W, ke:opts.ke || 0, dirx:opts.dirx, dirz:opts.dirz, door:!!opts.contact };
  };
  function requestOrConfirm(r) {
    if (!r) return;
    if (net.isHost()) {
      if (r.cut) net.sendEv({e:"wallCut",src:r.src,seq:r.seq,w:r.cut});
      else if (r.missing) net.sendEv({e:"cutCheck",src:r.src,seq:r.seq});
    } else if (requests.delete(r.key)) sendSite(r);
  }
  function sendSite(r) {
    if (!r.site || r.sent) return;
    r.sent = true;
    const msg = {t:"ev",e:"cutSite",src:r.src,seq:r.seq,b:r.site};
    if (!net.sendTo?.(net.hostId, msg)) net.sendEv(msg);
  }
  net.onEv("cutCheck", function (m) {
    if (!inRoom() || m.id !== net.hostId || !net.guest() || !Number.isSafeInteger(m.seq) ||
        !(m.src === net.id || m.src === net.hostId || net.players.has(m.src))) return;
    bindBlows();
    const key = roundKey(m.src, m.seq), r = rounds.get(key);
    if (r) return sendSite(r);
    // A direct peer channel can outrun the shooter's reliable channel.
    if (requests.size >= 128) requests.delete(requests.values().next().value);
    requests.add(key);
  });
  net.onEv("cutSite", function (m) {
    if (!inRoom() || !net.isHost() || !net.players.has(m.id)) return;
    bindBlows();
    const r = rounds.get(roundKey(m.src,m.seq)), a = m.b;
    if (!r?.missing || r.cut || !Array.isArray(a) || a.length !== 7 || !a.every(Number.isFinite)) return;
    const [ox,gy,oz,w,h,d,frameYaw] = a;
    if (!(w > 0 && w <= 512 && d > 0 && d <= 512 && h > 0 && h <= 1024)) return;
    const b = {ox,gy,oz,w,h,d,frameYaw}, o = r.missing;
    const hit = CBZ.structure?.surfaceContact?.(b, r.x, r.y, r.z, o.W);
    if (!hit) return;
    const row = cutRow(b,r,hit.radius,4.2*o.W,hit.normal,o);
    row[9] = r.key;
    if (!queueCut(r,row)) return;
    occupants(r,b);
    requestOrConfirm(r);
  });
  function sameImpact(r, p) {
    return Math.abs(r.x-p.x)<.011 && Math.abs(r.y-p.y)<.011 && Math.abs(r.z-p.z)<.011;
  }
  // Keep separate rounds in a burst distinct, even at the same point.
  // Only attach a path when a guest could be caught by this detonation.
  function closeToGuest(x,z) {
    for (const id of net.players.keys()) {
      const r=CBZ.netRemoteActor?.(id);
      if (!r || r.dead || r.loading) continue;
      const p=r.way?.last?.() || r.pos;
      if (p && (p.x-x)**2+(p.z-z)**2<180*180) return true;
    }
    return false;
  }
  function saysBoom(name, place) {
    const f = CBZ[name]; if (typeof f !== "function" || f._seen) return;
    const w = function () {
      if (deep || hearing || !live() || !net.players.size) { deep++; try { return f.apply(this, arguments); } finally { deep--; } }
      const a = place(arguments), o = a.o || {};
      let localRound = null;
      if (!o.quiet && !o.noDamage && !(name === "cityExplosion" && o._impact)) {
        const y = a.y == null ? -999 : a.y;
        const path = o.replay && net.isHost() ? o.replay : null;
        // Multiple peers can independently observe one wreck catching fire.
        // Keep the spatial deduplication for wrecks, while giving separate
        // projectiles their own sequence even if they hit the same point.
        const wreck = a.k === "carcook" || a.k === "crashAirliner" || a.k === "crashSmall" ||
          a.k === "crashJet" || (a.k === "tank" && !o.byPlayer && o.dirx == null && o.dirz == null);
        const seq = path ? (path._netSeq ||= ++shotSeq) :
          name === "detonate" && !wreck && CBZ.structure?.surfaceContact ? ++shotSeq : undefined;
        if (!known(seq ? "round:"+net.id+":"+seq : a.k, a.x, y, a.z)) {
          const q = {}; for (const k of KEEP) if (typeof o[k] === "number" ? isFinite(o[k]) : typeof o[k] === "string" || o[k] === true) q[k] = typeof o[k] === "number" ? Math.round(o[k] * 1000) / 1000 : o[k];
          for (const k of ["normal", "dir"]) if (o[k] && isFinite(o[k].x)) q[k] = [r2(o[k].x), r2(o[k].y), r2(o[k].z)];
          if (o.vel && o.speed == null) q.speed = r2(Math.hypot(o.vel.x || 0, o.vel.y || 0, o.vel.z || 0));
          const shot = path && closeToGuest(a.x,a.z) ? CBZ.killReplay?.pack?.(o) : undefined;
          if (seq && name === "detonate") localRound = round(net.id, seq, a.x, a.y, a.z);
          net.sendEv({ e: "boom", seq, shot, air: o.airSample, k: a.k, p: [r2(a.x), a.y == null ? null : r2(a.y), r2(a.z)], o: q });
        }
      }
      deep++;
      activeRound = localRound;
      try { return f.apply(this, arguments); }
      finally {
        activeRound = null;
        deep--;
        requestOrConfirm(localRound);
      }
    };
    w._seen = true; CBZ[name] = w;
  }
  // A fast target can travel past the blast before the boom arrives.
  // Keep less than a second of this pilot's own flight, on the same
  // performance.now() clock used for outgoing state.n. No network pings.
  const flight = new Array(96);
  let piloting = null, head = 0, count = 0;
  function resetFlight() { piloting = null; head = count = 0; }
  net.on("_offline", resetFlight);
  net.on("welcome", resetFlight);
  CBZ.onAlways?.(52.09, function () {
    const p = CBZ.player, c = net.active && p?._aircraft;
    if (!c || c.destroyed || c.onGround || p.dead) { if (piloting) resetFlight(); return; }
    if (c !== piloting) { resetFlight(); piloting = c; }
    const point = c.pos || p.pos;
    const row = flight[head] || (flight[head] = {});
    row.t = performance.now(); row.x = point.x; row.y = point.y; row.z = point.z;
    head = (head+1) % flight.length;
    count = Math.min(flight.length, count+1);
  });
  // Only advance an incoming round across an uninterrupted local flight.
  // Preserve every recorded turn. No path through an exit, gap or teleport.
  net.cannonPath = function (craft, now, ms) {
    if (craft !== piloting || !count || !(ms > 0 && ms <= 90)) return null;
    const start = now - ms, p = craft.pos;
    const path = [{t:now,x:p.x,y:p.y,z:p.z}];
    for (let i=1; i<=count; i++) {
      const a = flight[(head+flight.length-i) % flight.length];
      const b = path[path.length-1], dt = b.t - a.t;
      if (dt < 0 || dt > 65 || Math.hypot(b.x-a.x,b.y-a.y,b.z-a.z) > 0.6 + dt * 0.52) return null;
      if (!dt) continue;
      if (a.t <= start) {
        const k = (start-a.t)/dt;
        path.push({t:start,x:a.x+(b.x-a.x)*k,y:a.y+(b.y-a.y)*k,z:a.z+(b.z-a.z)*k});
        return path.reverse();
      }
      path.push(a);
    }
    return null;
  };
  function blastPose(m, c) {
    if (!m.air) return c.pos || CBZ.player.pos;
    if (!Array.isArray(m.air) || m.air[0] !== net.id || c !== piloting) return null;
    const t = m.air[1], age = performance.now() - t;
    if (!Number.isFinite(t) || age < -1 || age > 800) return null;
    let next;
    for (let i=1; i<=count; i++) {
      const row = flight[(head+flight.length-i) % flight.length];
      if (row.t > t) { next = row; continue; }
      if (!next || next.t - row.t > 100) return t - row.t <= 35 ? row : null;
      const k = (t - row.t) / (next.t - row.t);
      return {x:row.x+(next.x-row.x)*k, y:row.y+(next.y-row.y)*k, z:row.z+(next.z-row.z)*k};
    }
    return next && next.t - t <= 1 ? next : null;
  }
  net.onEv("boom", function (m) {
    if (!inRoom() || !Array.isArray(m.p) || m.id === net.id || (m.id !== net.hostId && !net.players.has(m.id))) return;
    const x = +m.p[0], y = m.p[1], z = +m.p[2], o = {}; if (!isFinite(x) || !isFinite(z) || (y != null && !Number.isFinite(y))) return;
    const seq=Number.isSafeInteger(m.seq) && m.seq>0 ? m.seq : null;
    if (seq) {
      bindBlows();
      if (rounds.has(roundKey(m.id,seq))) return;
    }
    if (known(seq ? "round:"+m.id+":"+seq : m.k, x, y == null ? -999 : y, z)) return;
    for (const k of KEEP) if (m.o && m.o[k] != null) o[k] = m.o[k];
    for (const k of ["normal", "dir"]) if (m.o && Array.isArray(m.o[k])) o[k] = { x: +m.o[k][0], y: +m.o[k][1], z: +m.o[k][2] };
    if (o.power > 60) o.power = 60;
    const R = CBZ.netRemoteActor(m.id); if (R) o.by = R;
    if (seq && m.id === net.hostId && m.shot && CBZ.player?.pos && Math.hypot(CBZ.player.pos.x-x,CBZ.player.pos.z-z)<180) {
      const shot = CBZ.killReplay?.unpack?.(m);
      if (shot?.hit.replay) { o.by = shot.by; o.replay = shot.hit.replay; }
    }
    if (seq && m.k && m.k !== "stuck") {
      activeRound = round(m.id, seq, x, y, z);
    }
    hearing++;
    // (it went off while his line was down: the walls are open, but he was not there to be hurt)
    const safe = g.invuln; if (m.late) g.invuln = 1;
    try {
      if (m.k === "stuck") { if (CBZ.contactBreach) CBZ.contactBreach(x, y, z, o); }
      else if (m.k && CBZ.detonate) {
        const craft = o.airburst && Number.isFinite(y) && m.id !== net.id &&
          (m.k === "aam" || m.k === "hellfire" || m.k === "hydra") && CBZ.player?._aircraft;
        const hp = craft && craft.hp;
        CBZ.detonate(x, y, z, String(m.k), o);
        // The native ground blast can already reach a low pilot through
        // cityHurtPlayer. Only supply the missing airborne coupling.
        if (craft && CBZ.cityRemoteAirburst && CBZ.player?._aircraft === craft &&
            !craft.destroyed && !craft.onGround && craft.hp === hp) {
          const pos = blastPose(m, craft);
          if (pos) CBZ.cityRemoteAirburst(x, y, z, m.k, pos);
        }
      }
      else if (CBZ.cityExplosion) { if (y != null) o.y = y; CBZ.cityExplosion(x, z, o); }
    } finally { if (m.late) g.invuln = safe; const r = activeRound; activeRound = null; hearing--; requestOrConfirm(r); }
  });

  // ---- in-flight bomb drops (visual only on remotes; "boom" syncs impact) ------
  net.onBombDrop = function (b) {
    if (!live() || !net.players.size || !b || !b.sol || b.remote) return;
    net.sendEv({
      e: "drop",
      k: b.kind,
      p: [r2(b.x0), r2(b.y0), r2(b.z0)],
      v: [r2(b.vx), r2(b.vy), r2(b.vz)],
      t: +(b.sol.t || 0).toFixed(2),
    });
  };
  net.onEv("drop", function (m) {
    if (!live() || !CBZ.strategicRelease || typeof m.k !== "string" || !Array.isArray(m.p) || !Array.isArray(m.v)) return;
    const x = +m.p[0], y = +m.p[1], z = +m.p[2], vx = +m.v[0], vy = +m.v[1], vz = +m.v[2];
    if (!isFinite(x) || !isFinite(y) || !isFinite(z) || !isFinite(vx) || !isFinite(vy) || !isFinite(vz)) return;
    hearing++;
    try {
      CBZ.strategicRelease(m.k, { x: x, y: y, z: z }, { vx: vx, vy: vy, vz: vz }, { remote: true, noImpact: true });
    } catch (e) {} finally { hearing--; }
  });

  /* WHAT THE HOUSES HAVE TAKEN, blow by blow (city/collapse.js damage: the one that cuts them),
     kept from the first shot of the day, whether anybody is here yet or not. Whoever comes
     later has his own houses take the same blows and finds the same holes. */
  const BLOWS = [], MAX_BLOWS = 260;
  let restoring = null, atHouses = false, blowArena = null, blowWorld = null;
  /* THE RECORD OF THIS TOWN: its holes, and what is down, out, taken and emptied (below). It is the
     town's, not the line's: kept from the first step in it, alone or not, and kept on when the host
     goes and the town is mine, so that whoever comes later, he too, finds the same. It ends with the
     town. A new run may keep the same arena. (Not by its ledger: a guest is handed another whenever
     the host's politics move, net/netnation.js, and lost every hole he had seen.) */
  const fresh = [];                      // what else is forgotten with the town
  const mine = Math.random().toString(36).slice(2, 8) + "/"; let own = 0;       // (every blow and every taking has its own name: none is done twice to who comes back)
  function bindBlows() {
    const arena = CBZ.city?.arena;
    if ((blowArena && blowArena !== arena) || (blowWorld && blowWorld !== g.townRun)) {
      BLOWS.length = 0;
      clearRounds();
      clearCuts();
      for (const f of fresh) f();
    }
    blowArena = arena;
    blowWorld = g.townRun;
  }
  const inTown = () => g.mode === "city" && (g.state === "playing" || g.state === "paused");
  // (into somebody else's town: his record is on its way)
  const asGuest = (f) => net.on("welcome", () => { if (!net.isHost()) f(); });
  function cutRow(b, p, r, e, d, o) {
    const s = {};
    for (const k in o || {}) {
      const v = o[k], t = typeof v;
      if (t === "number" ? isFinite(v) : t === "boolean" || t === "string")
        s[k] = t === "number" ? Math.round(v * 1000) / 1000 : v;
    }
    return [r2(b.ox), r2(b.oz), r2(p.x), r2(p.y), r2(p.z), r2(r), r2(e),
      d ? [r2(d.x), r2(d.y), r2(d.z)] : 0, s];
  }
  function keepBlows() {
    const K = CBZ.collapse, f = K && K.damage; if (!f || f._seen) return; atHouses = true;
    K.damage = function (b, p, r, e, d, o) {
      const q = f.apply(this, arguments);
      if (q && b && b.ox != null && p) {
        bindBlows();
        // Preserve the original shooter and sequence through streaming. A
        // second town snapshot can include this same reliable event.
        const row = restoring || cutRow(b, p, r, e, d, o);
        if (activeRound && o?.direct && sameImpact(activeRound,p)) {
          const shot = activeRound;
          shot.cut = row;
          row[9] = shot.key;
          if (net.isHost()) occupants(shot,b);
          else shot.site = [b.ox,b.gy||0,b.oz,b.w,b.h||((b.storeys||1)*(b.FH||3.2)),b.d,b.frameYaw||0];
        }
        if (!row[9]) row[9] = mine + ++own;
        BLOWS.push(row); if (BLOWS.length > MAX_BLOWS) BLOWS.shift();
      }
      return q;
    };
    K.damage._seen = true;
  }
  if (CBZ.onAlways) CBZ.onAlways(0.4, function () { if (!atHouses) keepBlows(); });
  // The town snapshot often arrives before the guest has streamed the bank.
  // Keep only unconsumed cuts, never the blast that hurt the people inside.
  // Index by metre of frontage so an idle retry walks the lot list just once.
  const waitingCuts = new Map(), liveCuts = new Set();
  let lastLots = null, nextCuts = 0, rescan = 0, delay = 500;
  function clearCuts() {
    waitingCuts.clear(); liveCuts.clear(); lastLots = null;
    nextCuts = rescan = 0; delay = 500;
  }
  function clearRounds() {
    rounds.clear(); requests.clear(); SAID.length = 0; net.lastHouseImpact = null;
  }
  for (const event of ["welcome", "_offline", "host"]) {
    net.on(event, clearCuts);
    net.on(event, clearRounds);
  }
  function replayCuts() {
    const A = CBZ.city?.arena;
    bindBlows();
    if (!waitingCuts.size) return 0;
    const now = performance.now();
    nextCuts = now + 500;
    if (!A || !CBZ.collapse?.damage) return 0;
    // The structural index is cached until lots stream in or out. Back off
    // full scans of an unchanged list but still notice groups built in place.
    const lots = CBZ.structure?.allLots?.() || [].concat(A.lots || [], A.annex?.lots || []);
    if (lots === lastLots && now < rescan) return 0;
    delay = lots === lastLots ? Math.min(delay * 2, 4000) : 500;
    lastLots = lots;
    rescan = now + delay;
    let n = 0, attempted = 0;
    hearing++;
    try {
      for (const lot of lots) {
        const b = lot?.building;
        if (!b || !Number.isFinite(b.ox) || !Number.isFinite(b.oz)) continue;
        // Same footprint tolerance as the original join replay, including
        // when rounding the transmitted origin crosses a metre boundary.
        const x = Math.floor(b.ox);
        for (let i = x - 1; i <= x + 1; i++) {
          const bucket = waitingCuts.get(i);
          if (!bucket) continue;
          for (const w of bucket) {
            if (Math.abs(b.ox - w[0]) >= 0.6 || Math.abs(b.oz - w[1]) >= 0.6) continue;
            const gone = lot.demolished || b._tornDown || CBZ.isBuildingDown?.(lot, b) || CBZ.cityDemolition?.has?.(lot);
            if (!gone && !b.group?.isObject3D) continue;
            liveCuts.delete(w);
            bucket.delete(w);
            if (!bucket.size) waitingCuts.delete(i);
            if (gone) continue;
            const d = w[7];
            try {
              restoring = w;
              if (CBZ.collapse.damage(b, { x: w[2], y: w[3], z: w[4] }, w[5], w[6],
                  d ? { x: d[0], y: d[1], z: d[2] } : null, { ...w[8], historical:true })) n++;
            } catch (e) { console.error("[net] house", e); } finally { restoring = null; }
            // Cutting a fresh shell allocates its chunk grid. Spread large
            // snapshots across updates, including when peers join on a phone.
            if (++attempted >= 4) { lastLots = null; nextCuts = 0; return n; }
          }
        }
        if (!waitingCuts.size) break;
      }
    } finally { hearing--; if (!waitingCuts.size) clearCuts(); }
    return n;
  }
  // A rebuilt address starts with intact walls, even for a peer that has
  // never visited it. Retire both queued and already-applied wall history.
  net.clearHouseDamage = function (x, z) {
    const here = w => Math.abs(w[0]-x) < 0.6 && Math.abs(w[1]-z) < 0.6;
    for (let i = BLOWS.length - 1; i >= 0; i--) if (here(BLOWS[i])) BLOWS.splice(i,1);
    const col = Math.floor(x);
    for (let i = col - 1; i <= col + 1; i++) {
      const bucket = waitingCuts.get(i);
      if (!bucket) continue;
      for (const w of bucket) if (here(w)) { bucket.delete(w); liveCuts.delete(w); }
      if (!bucket.size) waitingCuts.delete(i);
    }
  };
  net.houseBlows = function () {
    bindBlows();
    // A player can join before the host ever visits the district.
    return liveCuts.size ? BLOWS.concat([...liveCuts]).slice(-MAX_BLOWS) : BLOWS;
  };
  function addCut(w) {
    if (!Array.isArray(w) || w.length < 7 || !w.slice(0, 7).every(Number.isFinite) ||
        !(w[5] > 0 && w[6] > 0) || (w[7] && (!Array.isArray(w[7]) || w[7].length !== 3 || !w[7].every(Number.isFinite)))) return false;
    const x = Math.floor(w[0]);
    if (!waitingCuts.has(x)) waitingCuts.set(x, new Set());
    waitingCuts.get(x).add(w);
    return true;
  }
  net.houseStrike = function (list) {
    bindBlows();
    if (!Array.isArray(list)) return 0;
    const recent = [...liveCuts];
    clearCuts();
    const seen = new Set(recent.concat(BLOWS).map(w => w[9]).filter(Boolean));
    for (const w of list.slice(-MAX_BLOWS)) if (!w?.[9] || !seen.has(w[9])) addCut(w);
    for (const w of recent) { addCut(w); liveCuts.add(w); }
    return waitingCuts.size ? replayCuts() : 0;
  };
  net.onEv("wallCut", function (m) {
    if (!inRoom() || !net.guest() || m.id !== net.hostId) return;
    bindBlows();
    const r = rounds.get(roundKey(m.src ?? m.id, m.seq)), w = m.w;
    if (!r || r.cut || w?.[8]?.direct !== true || !sameImpact(r,{x:w[2],y:w[3],z:w[4]})) return;
    queueCut(r,w);
  });
  function queueCut(r,w) {
    if (!addCut(w)) return false;
    r.cut = w;
    // Live strikes have their own allowance, so a burst cannot evict a
    // late-join hit on a bank the guest hasn't approached yet.
    liveCuts.add(w);
    if (liveCuts.size > MAX_BLOWS) {
      const old = liveCuts.values().next().value, x = Math.floor(old[0]);
      liveCuts.delete(old);
      const bucket = waitingCuts.get(x);
      bucket.delete(old);
      if (!bucket.size) waitingCuts.delete(x);
    }
    nextCuts = rescan = 0;
    return true;
  }
  CBZ.onAlways?.(46.309, function () {
    if (waitingCuts.size && live() && performance.now() >= nextCuts) replayCuts();
  });

  // ---- gunfire --------------------------------------------------------------------
  /* A GUNFIGHT IS THE SAME FIGHT FOR EVERYBODY IN EARSHOT. Every shot this game draws for a
     gun goes through one call (systems/gunfx.js CBZ.tracer); my own goes by net.onShot. Player rounds leave immediately. NPC rounds
     are gathered for a twentieth of a second, each with its moment in it, and go to those
     who can see or hear them. There they are fired again by the same call, out of the gun in
     that man's hand, with the same end: into the target, or past him and into the wall.
       a shot: [who, weapon, from x y z, to x y z, end, target, flash, ms]
       who     nid of the host's man, 0 the sender himself, -1 nobody one knows
       end     1 it hit, 0 it went past, 2 it stopped at `to`, 3/4 a flown round (4 luminous),
               5 a shot charge with up to four more visual endpoints at [12] */
  const EARSHOT = 420, EARSHOT2 = EARSHOT * EARSHOT, R1 = function (v) { return Math.round(v * 10) / 10; };
  let shots = [], wounds = [], since = 0;
  function sayShot(s) { if (!shots.length && !wounds.length) since = performance.now(); if (shots.length < 90) { s.push(Math.round(performance.now() - since)); shots.push(s); } }
  net.saysShot = function (o, at, w, sight) {
    if (!live() || !net.players.size || w.explosive || w.melee) return;
    // into a man: there. Into a wall: a hand short of it, and let fly, so that it finds the wall itself
    const a = sight && sight.actor, dx = at.x - o.x, dy = at.y - o.y, dz = at.z - o.z, l = Math.hypot(dx, dy, dz) || 1, k = a ? 1 : Math.max(0.2, (l - 0.4) / l);
    // Send the actual
    // post-spread launch line, not a confirmed victim or a stray.
    const flight = sight && sight.flight;
    const volley = sight && sight.volley;
    const reach = flight || volley ? 1 : k;
    const kind = volley ? 5 : flight ? (sight.tracer ? 4 : 3) : a ? 1 : 0;
    const round = [0, w.key || "pistol", r2(o.x), r2(o.y), r2(o.z), r2(o.x + dx * reach), r2(o.y + dy * reach), r2(o.z + dz * reach), kind, a ? a.netKind === "player" ? -a.netId : a.nid || 0 : 0, sight && sight.suppressed ? 2 : 10];
    if (net.tune && net.tune.instantShots === false) {
      sayShot(round);
      if (volley) round.push(volley);
      else if (flight && sight.serial) round.push(sight.serial);
      return;
    }
    round.push(0);
    if (volley) round.push(volley);
    else if (flight && sight.serial) round.push(sight.serial);
    sendShots([round], [], 1);
  };
  // A peer outside the damage exchange still sees the same bullet stop.
  // The victim already gets this distance in pvp. Observers never apply HP.
  net.roundLanded = function (serial, hit) {
    if (!live() || !net.players.size) return;
    const victim = hit.actor?.netKind === "player" ? hit.actor.netId : 0;
    if (victim && net.players.size===1 && net.players.has(victim)) return;
    net.sendEv({e:"roundEnd", r:serial, cm:Math.round(hit.dist*100), victim});
  };
  net.onEv("roundEnd", function (m) {
    if (m.victim!==net.id && m.id!==net.id && live() && net.players.has(m.id))
      CBZ.endPeerRound?.(m.id,m.r,m.cm);
  });
  function saysTracer() {
    const f = CBZ.tracer; if (typeof f !== "function" || f._seen) return;
    const w = function (from, to, o) {
      const r = f.apply(this, arguments);
      if (!r || hearing || !live() || !net.isHost() || !net.players.size || o && (o.byPlayer || o.shooter === CBZ.player)) return r;
      const S = o && o.shooter, T = o && o.targetActor, L = r.len || 0;
      sayShot([S && S.nid || -1, String(o && o.weapon || S && S.weapon || "").slice(0, 16), r2(from.x), r2(from.y), r2(from.z), r2(r.ox + r.dx * L), r2(r.oy + r.dy * L), r2(r.oz + r.dz * L),
        o && o.hit === true ? 1 : o && o.hit === false ? 0 : 2, !T ? 0 : T === CBZ.player || T.isPlayer && !T.netKind ? -net.id : T.netKind === "player" ? -T.netId : T.nid || 0, o && o.muzzle === false ? 0 : Math.round((o && o.muzzleScale != null ? o.muzzleScale : 0.9) * 10)]);
      return r;
    };
    w._seen = true; CBZ.tracer = w;
  }
  const _n = {};
  function saysWound() {
    const f = CBZ.bodyWound; if (typeof f !== "function" || f._seen) return;
    const w = function (a, p, o) {
      if (!hearing && !net.wounding && live() && net.players.size && a && p && isFinite(p.x)) {
        const me = a.isPlayer && !a.netKind, G = me ? CBZ.playerChar && CBZ.playerChar.group : a.group;
        if (G && (me || net.isHost() && a.nid) && wounds.length < 60) {
          _n.group = G; const q = net.onBody(_n, p); o = o || {};
          if (!shots.length && !wounds.length) since = performance.now();
          wounds.push([me ? 0 : a.nid, q[0], q[1], q[2], r2(o.cal || o.caliber || 1), (o.head ? 1 : 0) | (o.melee === "blade" ? 2 : o.melee ? 4 : 0) | (o.exact ? 8 : 0), o.wkey || 0, o.fromX != null ? R1(o.fromX) : o.dir ? R1(p.x - o.dir.x * 5) : null, o.fromZ != null ? R1(o.fromZ) : o.dir ? R1(p.z - o.dir.z * 5) : null, net.woundFrom || 0]);
        }
      }
      return f.apply(this, arguments);
    };
    w._seen = true; CBZ.bodyWound = w;
  }
  if (CBZ.onAlways) CBZ.onAlways(60.4, function () {
    if (!shots.length && !wounds.length) return;                    // (what was fired in this step, with it: the blow it dealt is on its way already)
    const S = shots, W = wounds; shots = []; wounds = [];
    if (live()) sendShots(S, W);
  });
  function sendShots(S, W, flash) {
    if (!net.isHost() || !net.hasFeat("to")) { net.sendEv({ e: "shots", flash: flash, l: S, h: W }); return; }
    for (const id of net.players.keys()) {
      const R = CBZ.netRemoteActor(id), at = R && !R.loading && R.at; if (!at) continue;
      const ax = at.x, az = at.z, l = [];
      for (let i = 0; i < S.length; i++) {
        const s = S[i];
        const dx1 = s[2] - ax, dz1 = s[4] - az, dx2 = s[5] - ax, dz2 = s[7] - az;
        if (dx1 * dx1 + dz1 * dz1 < EARSHOT2 || dx2 * dx2 + dz2 * dz2 < EARSHOT2) l.push(s);
      }
      if (l.length > 40) {
        l.sort(function (a, b) {
          const dax = a[2] - ax, daz = a[4] - az, dbx = b[2] - ax, dbz = b[4] - az;
          return (dax * dax + daz * daz) - (dbx * dbx + dbz * dbz);
        });
        l.length = 40;
      }
      if (l.length || W.length) net.sendTo(id, { t: "ev", e: "shots", flash: flash, l: l, h: W });
    }
  }
  const due = [];                        // they are fired here with the same time between them
  let immediate = 0, immediateTracers = 0;
  function clearPeerShots(id) {
    for (let i = due.length - 1; i >= 0; i--) {
      if (id == null || due[i].by === id) due.splice(i, 1);
    }
    if (id == null) immediate = immediateTracers = 0;
    CBZ.clearPeerRounds?.(id);
  }
  net.on("leave", m => clearPeerShots(m.id));
  for (const event of ["welcome", "_offline"]) net.on(event, () => clearPeerShots());
  function playShot(d) {
    hearing++;
    try { fire(d); } catch (e) { console.error("[net] shot", e); } finally { hearing--; }
  }
  net.onEv("shots", function (m) {
    if (!live()) return; const now = performance.now();
    if (Array.isArray(m.l)) {
      const nL = Math.min(m.l.length, 90);
      for (let i = 0; i < nL; i++) {
        const s = m.l[i];
        if (!Array.isArray(s) || s.length <= 11 || due.length >= 300) continue;
        const d = { t: now + Math.min(120, +s[11] || 0), s, by: m.id };
        // A live player round is already due. Limit work in message callbacks
        // during a burst (and cap shotgun pellet bursts) while preserving NPC volley spacing.
        const pellets = /shotgun/i.test(String(s[1] || "")) ? 7 : 1;
        if (m.flash === 1 && m.l.length === 1 && s[0] === 0 && s[11] === 0 &&
            immediate < 4 && immediateTracers + pellets <= 8 && !hearing && net.tune.receiveShots !== false) {
          immediate++;
          immediateTracers += pellets;
          playShot(d);
        } else due.push(d);
      }
    }
    if (Array.isArray(m.h)) {
      const nH = Math.min(m.h.length, 60);
      for (let i = 0; i < nH; i++) {
        const w = m.h[i];
        if (Array.isArray(w) && w[9] !== net.id) wound(w, m.id);
      }
    }
  });
  const _nidCache = new Map();
  function findHostNid(n) {
    const c = _nidCache.get(n);
    if (c && c.nid === n && c.group && c.group.parent !== null) return c;
    const peds = CBZ.cityPeds;
    if (peds) {
      for (let i = 0; i < peds.length; i++) {
        const p = peds[i];
        if (p && p.nid === n) { if (_nidCache.size > 512) _nidCache.clear(); _nidCache.set(n, p); return p; }
      }
    }
    const cops = CBZ.cityCops;
    if (cops) {
      for (let i = 0; i < cops.length; i++) {
        const p = cops[i];
        if (p && p.nid === n) { if (_nidCache.size > 512) _nidCache.clear(); _nidCache.set(n, p); return p; }
      }
    }
    if (c) _nidCache.delete(n);
    return null;
  }
  const manOf = function (n, by) { return n > 0 ? CBZ.netPuppetByNid(n) || (net.isHost() ? findHostNid(n) : null) : n === 0 ? CBZ.netRemoteActor(by) : null; };
  const _f = { x: 0, y: 0, z: 0 }, _t = { x: 0, y: 0, z: 0 }, _mz = new THREE.Vector3();
  function fire(d) {
    const s = d.s, S = manOf(s[0], d.by), P = CBZ.player.pos, T = s[9] === -net.id ? CBZ.player : s[9] < 0 ? CBZ.netRemoteActor(-s[9]) : s[9] > 0 ? manOf(s[9], d.by) : null;
    _f.x = +s[2]; _f.y = +s[3]; _f.z = +s[4]; _t.x = +s[5]; _t.y = +s[6]; _t.z = +s[7];
    if (!isFinite(_f.x + _f.y + _f.z + _t.x + _t.y + _t.z)) return;
    const flight = !s[0] && (s[8] === 3 || s[8] === 4);
    const volley = !s[0] && s[8] === 5 && s[1] === "shotgun" && Array.isArray(s[12]);
    const suppressed = !s[0] && s[10] === 2;
    if (S && S.group) {
      const has = CBZ.weaponIdFromName ? CBZ.weaponIdFromName(s[1]) : s[1]; if (s[0] > 0 && s[1] && (CBZ.weaponIdFromName ? CBZ.weaponIdFromName(S.weapon) : S.weapon) !== has) { S.weapon = s[1]; S.armed = true; if (CBZ.syncActorWeapon) try { CBZ.syncActorWeapon(S); } catch (e) {} }
      S.firedAt = performance.now();                        // (his gun is up while he shoots, and a moment after: networld.js, netactors.js)
      // out of the gun in his hand, if that is about where it was fired from
      if (!flight && !volley && CBZ.actorMuzzle && S.group.visible && S.weapon) try { const q = CBZ.actorMuzzle(S, _mz); if (q && Math.hypot(q.x - _f.x, q.y - _f.y, q.z - _f.z) < 2.2) { _f.x = q.x; _f.y = q.y; _f.z = q.z; } } catch (e) {}
    }
    const far = Math.hypot(_f.x - P.x, _f.z - P.z), hit = s[8] === 1 ? true : s[8] === 0 ? false : undefined, weapon = String(s[1] || "");
    const o = { shooter: S || undefined, weapon: weapon, targetActor: hit === true ? T || undefined : undefined, hit: hit, muzzleScale: s[10] / 10 || 0.9 };
    if (flight && CBZ.weaponById) {
      const w = CBZ.weaponById(weapon);
      if (w && w.v0 > 0 && !w.pellets && !w.explosive) {
        if (Number.isInteger(s[12]) && s[12]>0 && s[12]<=65535) {
          o.round=s[12]; o.peer=d.by;
        }
        o.flight = w; o.tracer = s[8] === 4; o.land = false;
      }
    }
    if (volley) { o.land = false; o.tracer = false; }
    o.suppressed = suppressed;
    if (!(s[10] > 0)) { o.muzzle = false; o.brass = false; }
    if (CBZ.tracer) {
      CBZ.tracer(_f, _t, o);
      // A choke changes the actual pattern. Replay exactly what was
      // drawn at the muzzle, without inventing six strays past cover.
      if (volley) {
        const p = s[12];
        for (let i = 0; i + 2 < Math.min(12, p.length); i += 3) {
          const x = p[i], y = p[i + 1], z = p[i + 2];
          if (!Number.isInteger(x) || !Number.isInteger(y) || !Number.isInteger(z) ||
              x * x + y * y + z * z > 10000 * 10000) continue;
          CBZ.tracer(_f, { x: _f.x + x / 100, y: _f.y + y / 100, z: _f.z + z / 100 },
            { shooter: S || undefined, weapon, muzzle: false, brass: false, land: false, tracer: false, suppressed });
        }
      } else if (/shotgun/i.test(weapon)) { const L = Math.hypot(_t.x - _f.x, _t.y - _f.y, _t.z - _f.z); for (let i = 0; i < 6; i++) { const a = i * 1.047, k = L * 0.035; CBZ.tracer(_f, { x: _t.x + Math.cos(a) * k, y: _t.y + Math.sin(a) * k, z: _t.z + Math.sin(a) * k * 0.6 }, { shooter: S || undefined, weapon: weapon, hit: false, muzzle: false, brass: false }); } }
    }
    if (CBZ.gunVoice) CBZ.gunVoice(weapon, far, _f.x, _f.z, suppressed); else if (CBZ.sfx) CBZ.sfx("report");
  }
  const _w = { x: 0, y: 0, z: 0 };
  function wound(w, by) {
    const A = manOf(w[0], by); if (!A || !A.group || !CBZ.bodyWound) return;
    const p = net.offBody(A, [+w[1], +w[2], +w[3]]), fl = w[5] | 0, dx = w[7] != null ? p.x - w[7] : 0, dz = w[8] != null ? p.z - w[8] : 0, l = Math.hypot(dx, dz) || 1;
    hearing++;
    try {
      CBZ.bodyWound(A, p, { cal: +w[4] || 1, head: !!(fl & 1), melee: fl & 2 ? "blade" : fl & 4 ? "blunt" : undefined, exact: !!(fl & 8), wkey: w[6] || undefined, fromX: w[7] != null ? w[7] : undefined, fromZ: w[8] != null ? w[8] : undefined });
      if (!(fl & 6) && CBZ.gore && CBZ.gore.spray) { _w.x = dx / l; _w.z = dz / l; CBZ.gore.spray(p, 0.6, _w); }
    } finally { hearing--; }
  }
  if (CBZ.onAlways) CBZ.onAlways(46.36, function () {
    immediate = 0; immediateTracers = 0;
    if (!due.length) return; const now = performance.now();
    for (let i = 0; i < due.length; i++) if (due[i].t <= now) { const d = due[i]; due.splice(i--, 1); if (live()) playShot(d); }
  });
  net.isHearing = function () { return hearing > 0; };
  net.shotsHeard = function () { return due.length; };

  // ---- what flies: a rocket, a grenade, a can of smoke --------------------------------
  const v3 = function (p) { return [r2(p.x), r2(p.y), r2(p.z)]; }, un = function (a) { return { x: +a[0], y: +a[1], z: +a[2] }; };
  CBZ.rocketSaid = function (from, to, dur, sag, o) {
    if (hearing || !live() || !net.players.size) return;
    const end = o.homing && o.seek ? (function () { try { return o.seek() || to; } catch (e) { return to; } })() : to;
    net.sendEv({ e: "rocket", f: v3(from), p: v3(end), d: r2(dur), s: r2(sag || 0), plain: o.plain ? 1 : 0 });
  };
  net.onEv("rocket", function (m) { if (!live() || !CBZ.rocketFly || !Array.isArray(m.f) || !Array.isArray(m.p)) return; hearing++; try { CBZ.rocketFly(un(m.f), un(m.p), Math.max(0.05, Math.min(20, +m.d || 1)), +m.s || 0, { plain: !!m.plain }); } finally { hearing--; } });
  CBZ.thrownSaid = function (b) {
    if (hearing || !live() || !net.players.size || !net.isHost() && b.mine === false) return;
    net.sendEv({ e: "thrown", p: v3(b), v: [r2(b.vx), r2(b.vy), r2(b.vz)], f: r2(b.fuse), c: b.kind === "can" ? b.color : null, k: b.dice });
  };
  net.onEv("thrown", function (m) {
    if (!live() || !CBZ.cityLobExplosive || !Array.isArray(m.p) || !Array.isArray(m.v)) return;
    const l = Math.hypot(m.v[0], m.v[1], m.v[2]) || 1;
    CBZ.cityLobExplosive(+m.p[0], +m.p[1], +m.p[2], m.v[0] / l, m.v[1] / l, m.v[2] / l, { speed: Math.min(60, l), up: 0, smoke: m.c != null ? String(m.c) : undefined, fuse: Math.max(0.2, Math.min(12, +m.f || 3)), dice: m.k | 0, mine: false, net: true });
  });

  // ---- metal ---------------------------------------------------------------------
  // where and which way in the car's own terms: there it stands a little further on
  const _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _d = new THREE.Vector3(), _v = new THREE.Vector3();
  function whose(car) { return car === CBZ.player._vehicle ? { me: 1 } : net.isHost() && car.nid ? { nid: car.nid } : null; }
  function saysDent() {
    const f = CBZ.cityCarImpact; if (typeof f !== "function" || f._seen) return;
    const w = function (car, pt, dir, energy, o) {
      if (!hearing && live() && net.players.size && car && car.group && pt && dir && energy >= 1.2) {
        const id = whose(car), now = performance.now();
        if (now - (car._dentT || -1e9) > 250) { car._dentT = now; car._dentN = 0; }
        if (id && car._dentN++ < 6) {
          car.group.updateWorldMatrix(true, false); _m.copy(car.group.matrixWorld).invert();
          _p.set(pt.x, pt.y, pt.z).applyMatrix4(_m); _d.set(dir.x || 0, dir.y || 0, dir.z || 0).transformDirection(_m);
          const vel = o && o.vel || { x: car.vx || 0, z: car.vz || 0 }; _v.set(vel.x || 0, 0, vel.z || 0); const s = _v.length(); if (s > 0.01) _v.transformDirection(_m).multiplyScalar(s);
          const word = { p: [r2(_p.x), r2(_p.y), r2(_p.z)], d: [r2(_d.x), r2(_d.y), r2(_d.z)], v: [r2(_v.x), r2(_v.z)], f: r2(energy), r: o && o.r ? r2(o.r) : 0 };
          // a crash folds the end it hit (city/crashphys.js foldOf: in the car's own terms already)
          if (o && o.depth != null) word.k = r2(o.depth);
          if (o && o.fold) { const F = o.fold; word.o = [r2(F.p.x), r2(F.p.z), r2(F.n.x), r2(F.n.z), r2(F.half), r2(F.depth), F.side ? 1 : 0, r2(F.reach)]; }
          // what it has broken so far (crashphys.js breakParts): lamps, wheels, the bonnet, the glass
          if (car._parts) word.q = { p: car._parts, h: car.engineHp == null ? 100 : Math.round(car.engineHp), f: car._flats | 0 };
          if (id.nid && energy > 4) { const L = car._dents || (car._dents = []); L.push(word); if (L.length > 8) L.shift(); }      // (for whoever sees this car later)
          const d = Object.assign({ e: "dent" }, id, word); if (id.nid && net.isHost()) net.toSeers(id.nid, d); else net.sendEv(d);
        }
      }
      return f.apply(this, arguments);
    };
    w._seen = true; CBZ.cityCarImpact = w;
  }
  net.onEv("dent", function (m) {
    if (!live() || !Array.isArray(m.p) || !Array.isArray(m.d) || !CBZ.cityCarImpact) return;
    const R = m.me ? CBZ.netRemoteActor(m.id) : null, C = m.me ? null : CBZ.netPuppetCar(m.nid), group = R ? R.carVis : C && C.group;
    if (!group) return;
    if (C && !C.car) { const L = net.carLook(C.nid) || {}; if (+m.f > 4 || Math.hypot(+m.v[0] || 0, +m.v[1] || 0) > 4) { (L.d || (L.d = [])).push(m); if (L.d.length > 8) L.d.shift(); if (C._deferred && C._laid) (C._late || (C._late = [])).push(m); } if (C._deferred) return; }      // (it has no body yet: it gets the dent with it)
    dent(m, group, R || C, C, false);
  });
  net.dentsOf = function (C, list) { for (const m of list || []) if (Array.isArray(m.p) && Array.isArray(m.d) && Array.isArray(m.v) && CBZ.cityCarImpact) dent(m, C.group, C, C, true); };
  function dent(m, group, own, C, old) {
    const car = C ? C.car || C : own._carProxy; if (!car || car.group !== group) return; car._kept = true;
    if (m.q && m.q.p && CBZ.crashPhys) { car._parts = Object.assign(CBZ.crashPhys.newParts(), m.q.p); car.engineHp = m.q.h; car._flats = m.q.f | 0; car.dims = car.dims || group.userData.vehicleDims; }
    group.updateWorldMatrix(true, false); _m.copy(group.matrixWorld);
    _p.fromArray(m.p).applyMatrix4(_m); _d.fromArray(m.d).transformDirection(_m); _v.set(+m.v[0] || 0, 0, +m.v[1] || 0); const s = _v.length(); if (s > 0.01) _v.transformDirection(_m).multiplyScalar(s);
    hearing++;
    try {
      CBZ.cityCarImpact(car, { x: _p.x, y: _p.y, z: _p.z }, { x: _d.x, y: _d.y, z: _d.z }, Math.min(40, +m.f || 0), { r: m.r || undefined, vel: { x: _v.x, z: _v.z }, depth: m.k,
        fold: Array.isArray(m.o) ? { p: { x: +m.o[0], y: 0, z: +m.o[1] }, n: { x: +m.o[2], y: 0, z: +m.o[3] }, half: +m.o[4], depth: +m.o[5], side: !!m.o[6], reach: +m.o[7] } : undefined });
      if (m.q && CBZ.carDents && CBZ.carDents.show) CBZ.carDents.show(car);
      if (old) return;
      if (m.f > 3 && CBZ.sfx) CBZ.sfx("crash", { dist: Math.hypot(_p.x - CBZ.player.pos.x, _p.z - CBZ.player.pos.z), volume: Math.min(1, m.f / 14) });
    } finally { hearing--; }
  }

  /* A LAMP, A TREE, A YARD OF FENCE, THE FRONT OF A HOUSE knocked down (city/standing.js): your own car's by you, everybody else's by the host.
     Whoever hears it lets the same thing fall the same way; a tree of the wild is found by where it stands. */
  function saysFell() {
    const T = CBZ.standing; if (!T || T.tell) return;
    T.tell = function (x, z, dx, dz, v, own, hole) {
      if (hearing || !inTown() || net.active && !(own || net.isHost())) return;
      bindBlows(); lies(DOWN, [x, z, dx, dz].concat(hole ? [v].concat(hole) : []).map(r2));
      if (live() && net.players.size) net.sendEv({ e: "fell", p: [r2(x), r2(z)], d: [r2(dx), r2(dz)], v: r2(v), h: hole ? hole.map(r2) : undefined });
    };
  }
  if (CBZ.onAlways) CBZ.onAlways(0.41, saysFell);
  /* What is down stays down for whoever comes later: the host's list goes to him who joins, and what lies in a street that is not
     built here yet falls when it is (nobody is looking: he is just coming to it).
       a row: x z, the way it went, and for the front of a house his pace and his hole (y w h kg) */
  const DOWN = [], LATE = [], tries = new WeakMap(); let lateT = 0;
  function lies(L, a) { if (L.some(function (b) { return b.length === a.length && Math.abs(b[0] - a[0]) < 0.3 && Math.abs(b[1] - a[1]) < 0.3; })) return; L.push(a); if (L.length > 300) L.shift(); }
  net.on("join", function (m) { bindBlows(); if (net.isHost() && inTown() && DOWN.length && m.id !== net.id) net.sendEv({ e: "fell", to: m.id, all: DOWN }); });
  fresh.push(function () { DOWN.length = LATE.length = 0; }); asGuest(function () { DOWN.length = LATE.length = 0; });
  // (a house is cut when it stands)
  const frontAt = function (x, z) { const S = CBZ.structure, l = S && S.lotAt && S.lotAt(x, z, 3); return !!l && (!S.hasShell || S.hasShell(l)) && !(S.raising && S.raising(l)); };
  if (CBZ.onAlways) CBZ.onAlways(46.37, function (dt) {
    if (!LATE.length || (lateT -= dt || 0.016) > 0 || !live() || !CBZ.standing) return; lateT = 0.5; const p = CBZ.player.pos;
    for (let i = LATE.length - 1; i >= 0; i--) {
      const a = LATE[i], d = Math.hypot(a[0] - p.x, a[1] - p.z), hole = a.length > 8; if (d > 420) continue; let ok = false;
      if (!hole || frontAt(a[0], a[1])) { hearing++; try { ok = CBZ.standing.fell(a[0], a[1], a[2], a[3], hole ? a[4] : 0.5, hole ? a.slice(5, 9) : null); } finally { hearing--; } }
      if (ok || d < 60 && (tries.set(a, (tries.get(a) || 0) + 1), tries.get(a) > 20)) LATE.splice(i, 1);
    }
  });
  net.onEv("fell", function (m) {
    if (!live() || !CBZ.standing || m.to != null && m.to !== net.id) return;
    bindBlows();
    if (Array.isArray(m.all)) { if (m.id === net.hostId) for (const a of m.all.slice(0, 300)) if (Array.isArray(a) && (a.length === 4 || a.length === 9) && a.every(isFinite)) { lies(LATE, a.map(Number)); lies(DOWN, a.map(Number)); } return; }
    if (!Array.isArray(m.p) || !Array.isArray(m.d)) return; const row = [+m.p[0], +m.p[1], +m.d[0], +m.d[1]]; if (!row.every(isFinite)) return;
    const v = Math.min(60, Math.abs(+m.v) || 0), hole = Array.isArray(m.h) && m.h.length === 4 && m.h.every(isFinite) ? m.h.map(Number) : null; if (hole) row.push(v, ...hole);
    lies(DOWN, row.slice());
    if (hole && !frontAt(row[0], row[1])) { lies(LATE, row); return; }
    hearing++; try { if (!CBZ.standing.fell(row[0], row[1], row[2], row[3], v, hole)) lies(LATE, row); } finally { hearing--; }
  });

  /* HIS AEROPLANE INTO A HOUSE. The bang is said like any other ("boom"); the hole in the outline of the machine, the floors
     that burn, and whether the tower stands (city/structural.js airHit) were on his page alone. What is not built here takes it
     as a record at once, and the hole when it is. Kept with the town for whoever comes later.
       a row: x z of the lot, { the strike } */
  const PLANES = [], HOLES = []; let holeT = 0;
  const STRIKE = ["x", "y", "z", "dx", "dz", "v", "mass", "span", "fus", "tail", "roll", "fuel"];
  const lotOf = function (q) { return lotsHere().find(function (l) { return Math.abs(l.cx - q[0]) < 0.6 && Math.abs(l.cz - q[1]) < 0.6; }); };
  function saysPlane() {
    const S = CBZ.structure; if (!S || !S.airHit || S.onStrike) return;
    S.onStrike = function (lot, o) {
      if (hearing || !inTown()) return; bindBlows(); const w = { cls: o.cls }; for (const k of STRIKE) if (Number.isFinite(o[k])) w[k] = r2(o[k]);
      const row = [r2(lot.cx), r2(lot.cz), w]; PLANES.push(row); if (PLANES.length > 24) PLANES.shift(); say({ e: "airin", l: [row] });
    };
  }
  if (CBZ.onAlways) CBZ.onAlways(0.43, saysPlane);
  function strike(q, old) {
    const S = CBZ.structure, l = S && S.airHit && lotOf(q); if (!l || l.demolished) return !!l; if (S.raising && S.raising(l)) return false;
    hearing++; try { S.airHit(l, Object.assign({}, q[2], { told: true, old: old })); } finally { hearing--; } return !S.hasShell || S.hasShell(l);
  }
  net.onEv("airin", function (m) {
    if (!inRoom() || m.id === net.id || m.to != null && m.to !== net.id || !Array.isArray(m.l)) return; bindBlows();
    for (const q of m.l.slice(0, 24)) {
      if (!Array.isArray(q) || !Number.isFinite(q[0]) || !Number.isFinite(q[1]) || !q[2] || typeof q[2].cls !== "string" || !STRIKE.slice(0, 5).every(function (k) { return Number.isFinite(q[2][k]); })) continue;
      const w = { cls: q[2].cls }; for (const k of STRIKE) if (Number.isFinite(q[2][k])) w[k] = q[2][k];
      const row = [q[0], q[1], w]; if (m.to != null && PLANES.some(function (p) { return p[0] === row[0] && p[1] === row[1] && p[2].y === w.y && p[2].v === w.v; })) continue;
      PLANES.push(row); if (PLANES.length > 24) PLANES.shift(); if (!strike(row, m.to != null)) HOLES.push(row);
    }
  });
  net.on("join", function (m) { bindBlows(); if (net.isHost() && inTown() && PLANES.length && m.id !== net.id) net.sendEv({ e: "airin", to: m.id, l: PLANES }); });
  const noPlanes = function () { PLANES.length = HOLES.length = 0; }; fresh.push(noPlanes); asGuest(noPlanes);
  if (CBZ.onAlways) CBZ.onAlways(46.375, function (dt) {
    if (!HOLES.length || (holeT -= dt || 0.016) > 0 || !live()) return; holeT = 0.7;
    for (let i = HOLES.length - 1; i >= 0; i--) if (strike(HOLES[i], true)) HOLES.splice(i, 1);
  });

  /* A PANE THAT IS OUT IS OUT FOR EVERYBODY, also for him who was a mile off when it went and
     walks in by it an hour later, and for whoever joins. He who broke it says which (its middle,
     in centimetres); what only came of hearing somebody else's shot or blast is not said again. */
  const PANES = new Set(), OUT = new Map(), outNow = []; let outT = 0;
  const paneKey = function (x, y, z) { return Math.round(x * 100) + "," + Math.round(y * 100) + "," + Math.round(z * 100); };
  function paneOut(k) { PANES.delete(k); PANES.add(k); if (PANES.size > 1200) PANES.delete(PANES.values().next().value); }
  CBZ.cityGlassTell = function (gp) {
    if (g.mode !== "city" || g.state !== "playing") return; bindBlows();
    const k = paneKey(gp.x, gp.y, gp.z), known = PANES.has(k); paneOut(k);
    if (!known && !hearing && live() && net.players.size) outNow.push(k);
  };
  net.on("join", function (m) { bindBlows(); if (net.isHost() && inTown() && PANES.size && m.id !== net.id) net.sendEv({ e: "glass", to: m.id, l: [...PANES] }); });
  const whole = function () { PANES.clear(); OUT.clear(); outNow.length = 0; }; fresh.push(whole); asGuest(whole);
  net.onEv("glass", function (m) {
    if (!inRoom() || m.id === net.id || m.to != null && m.to !== net.id || !Array.isArray(m.l)) return; bindBlows();
    for (const k of m.l.slice(0, 1200)) if (typeof k === "string" && /^-?\d+,-?\d+,-?\d+$/.test(k)) { paneOut(k); OUT.set(k, k.split(",").map(function (v) { return v / 100; })); }
    outT = 0;
  });
  if (CBZ.onAlways) CBZ.onAlways(46.38, function (dt) {
    if (outNow.length && live()) net.sendEv({ e: "glass", l: outNow.splice(0, 400) });
    if (!OUT.size || (outT -= dt || 0.016) > 0 || !live() || !CBZ.cityBreakPane) return; outT = 0.7;
    const p = CBZ.player.pos; let near = false; for (const a of OUT.values()) if (Math.hypot(a[0] - p.x, a[2] - p.z) < 420) { near = true; break; }
    if (!near) return;
    let n = 0; for (const gp of CBZ.cityGlassRecs) {
      const k = paneKey(gp.x, gp.y, gp.z); if (!OUT.has(k)) continue; OUT.delete(k); if (gp.shattered) continue;
      // (its shards fall for him who stands by; further off it is simply gone)
      const by = Math.hypot(gp.x - p.x, gp.z - p.z) < 60; hearing++;
      try { CBZ.cityBreakPane(gp, { x: gp.x, y: gp.y, z: gp.z, dx: gp.ys || 0, dz: gp.yc != null ? gp.yc : 1, power: by ? 1 : 0, bits: !by, told: true }); } finally { hearing--; }
      if (++n >= 12) { outT = 0; break; }
    }
  });

  /* ONE OF IT, FOR ONE OF THEM. A ring in a case, a gun on a wall (city/jewelry.js, gunstore.js): he
     who reaches for it says so as his hand goes out, and it is his; it is gone from the other's shop.
     Two hands in one instant: the host's, else the lower number's, and the other closes on nothing.
       CBZ.goodsKinds[name] = set  set(key, gone) -> true once that shop stands here and it is done
       net.goods.reach(name, key)  may I? (and from now on nobody else)
       net.goods.got(name, key)    is it still mine, now that my hand is there?
       net.goods.back(name, key)   I have put it back */
  const KINDS = CBZ.goodsKinds = CBZ.goodsKinds || {}, HELD = new Map(), WAITS = new Map(); let waitT = 0;
  const idOf = function (n, k) { return n + "|" + k; }, before = function (a, b) { return a === net.hostId || b !== net.hostId && a < b; };
  const ME = 0, say = function (m) { if (inRoom() && net.players.size) net.sendEv(m); };        // (my number in the room changes with the room)
  net.goods = {
    reach: function (n, k) {
      if (!inTown()) return true; bindBlows(); const i = idOf(n, k), h = HELD.get(i);
      if (h && h.by !== ME && performance.now() - h.t < 1500) return false;
      HELD.delete(i); HELD.set(i, { by: ME, t: performance.now() }); if (HELD.size > 600) HELD.delete(HELD.keys().next().value);
      say({ e: "goods", n: n, k: k, on: 1 }); return true;
    },
    got: function (n, k) { const h = inTown() && HELD.get(idOf(n, k)); return !h || h.by === ME; },
    back: function (n, k) { const i = idOf(n, k), h = HELD.get(i); if (!inTown() || !h || h.by !== ME) return; HELD.delete(i); say({ e: "goods", n: n, k: k, on: 0 }); },
  };
  function goods(n, k, on, by) {
    if (typeof n !== "string" || typeof k !== "string" || k.length > 60 || !Object.hasOwn(KINDS, n)) return; const i = idOf(n, k), h = HELD.get(i);
    if (on && h && h.by === ME && performance.now() - h.t < 1500 && before(net.id, by)) return;
    if (on) HELD.set(i, { by: by, t: performance.now() }); else if (h && h.by === by) HELD.delete(i);
    if (KINDS[n](k, !!on)) WAITS.delete(i); else { WAITS.set(i, [n, k, !!on]); if (WAITS.size > 600) WAITS.delete(WAITS.keys().next().value); }
  }
  net.onEv("goods", function (m) {
    if (!inRoom() || m.id === net.id || m.to != null && m.to !== net.id) return; bindBlows();
    if (Array.isArray(m.l)) { if (m.id === net.hostId) for (const q of m.l.slice(0, 600)) if (Array.isArray(q)) goods(q[0], q[1], 1, m.id); return; }
    goods(m.n, m.k, m.on, m.id);
  });
  if (CBZ.onAlways) CBZ.onAlways(46.39, function (dt) { if (!WAITS.size || (waitT -= dt || 0.016) > 0 || !live()) return; waitT = 0.8; WAITS.forEach(function (q, i) { if (KINDS[q[0]](q[1], q[2])) WAITS.delete(i); }); });

  /* MONEY OUT OF A DRAWER, A SAFE, A VAULT is out of it for everybody (city/shops.js take). */
  const TILLS = [];
  const lotsHere = function () { const A = CBZ.city && CBZ.city.arena; return CBZ.structure && CBZ.structure.allLots ? CBZ.structure.allLots() : A && A.lots || []; };
  function tillKey(src) {
    if (Number.isFinite(src.cx) && Number.isFinite(src.cz)) return ["l", r2(src.cx), r2(src.cz)];
    const q = (CBZ.cityRegisters ? CBZ.cityRegisters.list() : []).find(function (r) { return r.bankDrawer === src; }); return q ? ["d", r2(q.x), r2(q.z)] : null;
  }
  function tillAt(k) {
    const near = function (x, z) { return Math.abs(x - k[1]) < 0.1 && Math.abs(z - k[2]) < 0.1; };
    if (k[0] === "l") return lotsHere().find(function (l) { return near(l.cx, l.cz); }) || null;
    const q = (CBZ.cityRegisters ? CBZ.cityRegisters.list() : []).find(function (r) { return r.bankDrawer && near(r.x, r.z); }); return q ? q.bankDrawer : null;
  }
  const TOOK = new Set();
  const takes = function (row) { TILLS.push(row); if (TILLS.length > 80) TILLS.shift(); if (row[4]) { TOOK.add(row[4]); if (TOOK.size > 400) TOOK.delete(TOOK.values().next().value); } };
  CBZ.netTill = function (src, n, point, o) {
    if (!inTown() || net.active && o.by !== "player" && !net.isHost()) return; const k = tillKey(src); if (!k) return; bindBlows();
    const row = [k, n, point, (o.rob ? 1 : 0) | (o.hit ? 2 : 0) | (o.hand === 1 ? 4 : 0), mine + ++own]; takes(row);
    say({ e: "till", l: [row] });
  };
  net.onEv("till", function (m) {
    if (!inRoom() || m.id === net.id || m.to != null && m.to !== net.id || !Array.isArray(m.l) || !CBZ.cityTill) return; bindBlows();
    for (const q of m.l.slice(0, 80)) {
      if (!Array.isArray(q) || !Array.isArray(q[0]) || !(q[1] > 0) || !Number.isFinite(q[1]) || typeof q[2] !== "string") continue;
      if (TOOK.has(q[4])) { if (!TILLS.some(function (t) { return t[4] === q[4]; })) TILLS.push(q); continue; }
      const src = tillAt(q[0]); if (src) CBZ.cityTill.take(src, { point: q[2], max: q[1], by: "net", rob: !!(q[3] & 1), hit: !!(q[3] & 2), hand: q[3] & 4 ? 1 : 0 });
      takes(q);
    }
  });
  net.on("join", function (m) {
    bindBlows(); if (!net.isHost() || !inTown() || m.id === net.id) return;
    if (HELD.size) net.sendEv({ e: "goods", to: m.id, l: [...HELD.keys()].map(function (i) { const c = i.indexOf("|"); return [i.slice(0, c), i.slice(c + 1)]; }) });
    if (TILLS.length) net.sendEv({ e: "till", to: m.id, l: TILLS });
  });
  fresh.push(function () { HELD.clear(); WAITS.clear(); TILLS.length = 0; TOOK.clear(); });
  // (what was taken from the shops of my own town stands in his, unless his list says otherwise)
  asGuest(function () { WAITS.clear(); HELD.forEach(function (h, i) { const c = i.indexOf("|"); WAITS.set(i, [i.slice(0, c), i.slice(c + 1), false]); }); HELD.clear(); TILLS.length = 0; });

  // the glass, the lamps and the dirt of two cars that met (city/crashburst.js)
  const paint = function (c) { return c ? net.carPaint(c) : undefined; };
  function saysBurst() {
    const B = CBZ.crashBurst, f = B && B.hit; if (!f || f._seen) return;
    B.hit = function (o) {
      if (!hearing && live() && net.players.size && o && o.ebs > 1 && (net.isHost() || o.a === CBZ.player._vehicle || o.b === CBZ.player._vehicle)) {
        const q = { a: paint(o.a), b: paint(o.b) }; for (const k in o) if (typeof o[k] === "number" && isFinite(o[k])) q[k] = r2(o[k]);
        for (const k of ["va", "vb"]) if (o[k]) q[k] = [r2(o[k].x), r2(o[k].z)];
        net.sendEv({ e: "burst", o: q });
      }
      return f.apply(this, arguments);
    };
    B.hit._seen = true;
  }
  net.onEv("burst", function (m) {
    const q = m.o; if (!live() || !q || !CBZ.crashBurst || !isFinite(q.x) || !isFinite(q.z) || Math.hypot(q.x - CBZ.player.pos.x, q.z - CBZ.player.pos.z) > 160) return;
    const o = Object.assign({}, q); for (const k of ["a", "b"]) o[k] = q[k] != null ? { color: q[k] } : null; for (const k of ["va", "vb"]) o[k] = Array.isArray(q[k]) ? { x: +q[k][0], z: +q[k][1] } : null;
    hearing++; try { CBZ.crashBurst.hit(o); } finally { hearing--; }
  });

  // ---- a player goes down -----------------------------------------------------------
  // (city/ragdoll.js: my own body has begun to fall. The place, the heading, the seed of the fall and where it hit me go along: networld.js "rag")
  CBZ.netFell = function (p, d, imp, zone, me) {
    if (!live() || !net.players.size) return;
    const g = me && me.group;
    net.sendEv({ e: "fall", p: p ? [r2(p.x), r2(p.y), r2(p.z)] : 0, d: d ? [r2(d.x), r2(d.y), r2(d.z)] : 0, f: r2(imp), z: zone || 0, sd: me ? me._deathSeed : null, h: g ? r2(g.rotation.y) : null, at: g ? [r2(g.position.x), r2(g.position.y), r2(g.position.z)] : 0 });
  };
  net.onEv("fall", function (m) { const R = CBZ.netRemoteActor(m.id); if (R) R.fell = { p: m.p || null, d: m.d || null, f: Math.min(30, +m.f || 6), z: typeof m.z === "string" ? m.z : null, sd: +m.sd || 0, h: +m.h || 0, at: Array.isArray(m.at) && m.at.every(isFinite) ? m.at : null, t: performance.now() }; });

  // ---- the host's people go down --------------------------------------------------------
  const FALL = ["dirX", "dirZ", "force", "vx", "vz", "dead", "ko", "hold", "dur", "landed", "fromX", "fromZ", "zone", "cal", "wkey", "dist", "cause", "variant", "side", "style", "alreadyLying"];
  function saysDown() {
    const F = CBZ.bodyFall, f = F && F.start; if (!f || f._seen) return;
    F.start = function (a, o) {
      if (!hearing && live() && net.isHost() && net.players.size && a && a.nid && (a.dead || a.ko > 0 || o && o.dead)) {
        const q = {}; for (const k of FALL) { const v = o && o[k], t = typeof v; if (t === "number" ? isFinite(v) : t === "string" || v === true) q[k] = t === "number" ? r2(v) : v; }
        const gr = a.group, p = gr ? gr.position : a.pos, r = f.apply(this, arguments);
        if (r) net.toSeers(a.nid, { e: "down", nid: a.nid, o: q, sd: a._deathSeed, h: gr ? r2(gr.rotation.y) : 0, p: [r2(p.x), r2(p.y), r2(p.z)] });
        return r;
      }
      return f.apply(this, arguments);
    };
    F.start._seen = true;
  }
  net.onEv("down", function (m) {
    const P = live() && net.guest() && CBZ.netPuppetByNid(m.nid); if (!P || P.netRag || !CBZ.bodyFall || P.dead && P.lies && !(m.o && m.o.dead)) return;      // (a knock-down heard after his death)
    if (Array.isArray(m.p)) P.group.position.set(+m.p[0], +m.p[1], +m.p[2]);
    P.group.rotation.y = +m.h || 0; if (m.sd != null) P._deathSeed = m.sd;
    if (m.o && m.o.dead) P.dead = true;
    P.lies = !!CBZ.bodyFall.start(P, m.o || {});
  });

  // ---- the light aircraft over the town ------------------------------------------------
  const sky = function () { return CBZ.airTrafficNet; };
  net.onEv("plane", function (m) { if (live() && sky()) { hearing++; try { sky().down(m.no, m.o || {}); } finally { hearing--; } } });
  net.on("world", function (m) {
    if (!net.guest()) return;
    if (m.sky != null && sky()) sky().clock(m.sky);
    // (how long the word was under way is counted in; a little off is drawn in, so nobody is shaken in his seat)
    if (Number.isFinite(m.rope) && CBZ.ropeTime) { const H = CBZ.netRemoteActor(net.hostId), t = m.rope + (H ? H.clock.trip() : 0) / 1000, a = CBZ.ropeTime(), d = t - a; CBZ.ropeTime(Math.abs(d) > 1 ? t : a + d * 0.1); }
    if (m.day != null && CBZ.dayPhase) { const a = CBZ.dayPhase(), d = ((m.day - a) % 1 + 1.5) % 1 - 0.5; if (Math.abs(d) > 0.0015) CBZ.dayPhase(Math.abs(d) > 0.02 ? m.day : a + d * 0.2); }      // (the same sun: put right at once, or a little at a time)
  });
  net.sky = function () { return { rope: CBZ.ropeTime ? r2(CBZ.ropeTime()) : undefined, sky: sky() ? r2(sky().clock()) : undefined, day: CBZ.dayPhase ? Math.round(CBZ.dayPhase() * 1e5) / 1e5 : undefined }; };

  /* HUNG IN AT THE JOIN, outside everything else that has hung itself into the same calls
     (a dozen files wrap the explosion after the page has loaded). */
  net.on("welcome", function () {
    _nidCache.clear();
    saysBoom("detonate", function (a) { return { x: +a[0], y: a[1], z: +a[2], k: a[3] || "", o: a[4] }; });
    saysBoom("cityExplosion", function (a) { return { x: +a[0], y: a[2] && a[2].y, z: +a[1], k: "", o: a[2] }; });
    saysBoom("contactBreach", function (a) { return { x: +a[0], y: a[1], z: +a[2], k: "stuck", o: a[3] }; });
    saysTracer(); saysWound(); saysDent(); saysBurst(); saysFell(); saysDown();
    if (sky()) sky().onDown = function (no, o) { if (!hearing && live() && net.players.size) net.sendEv({ e: "plane", no: no, o: o }); };
  });
})();
