/* ============================================================
   net/net.js — multiplayer core: connection, protocol, own-state
   broadcast, damage routing. The model is FiveM-style:
     - a zero-dep Node relay (server/server.js) owns the room
     - every client is authoritative over its OWN avatar
     - the elected sim-host's browser runs the NPC/traffic world
       and broadcasts snapshots; everyone else renders puppets
   Single-player is untouched: when not connected, every hook in
   here is inert and the city runs exactly as before.
============================================================ */
(function () {
  "use strict";
  if (typeof window === "undefined" || !window.CBZ) return;
  const CBZ = window.CBZ;
  const g = CBZ.game;

  const net = {
    active: false,        // connected + welcomed
    id: 0,
    hostId: 0,
    name: "",
    role: "civ",
    server: null,         // {name, motd, tags, maxPlayers}
    feat: [],             // server feature flags from welcome (e.g. "to", "persist")
    serverWorld: null,    // {name, savedAt} when the server holds a saved world
    players: new Map(),   // id -> {id, name, role}
    ws: null,
    _handlers: {},        // msg type -> [fn]
    _evHandlers: {},      // ev subtype -> [fn]
  };
  CBZ.net = net;

  net.isHost = function () { return net.active && net.id === net.hostId; };
  net.guest = function () { return net.active && net.id !== net.hostId; };
  /* ON THE WAY IN (connect() until the welcome). The world is built meanwhile, not after:
     "guest" when somebody is in the room already, so whoever builds asks noSim() and gets
     the right answer before the server has said it. */
  net.joining = null;                 // null | "guest" | "host"
  // suppress the local NPC/traffic/cop simulation? (guests render puppets instead)
  net.noSim = function () { return net.active ? net.id !== net.hostId : net.joining === "guest"; };

  /* A NAME COMES FROM A STRANGER: letters of any script, figures, and what stands inside a
     name; no markup, no invisible or turning marks, twenty of them. (The relays say the
     same again before they hand it on: server/server.js, rooms.js sanitizeName.) */
  net.cleanName = function (n) { return String(n == null ? "" : n).normalize("NFC").replace(/[^\p{L}\p{M}\p{N} _\-'.]/gu, "").replace(/(\p{M}{2})\p{M}+/gu, "$1").replace(/\s+/g, " ").trim().slice(0, 20) || "Stranger"; };

  net.cannotHear = function () { return !!(CBZ.soundOn && !CBZ.soundOn()); };
  // which world this page is: two who stand in different ones cannot meet
  net.where = function () { return (CBZ.FRONTIER ? "Frontier" : CBZ.STICK_LOOK ? "Stick City" : "Gang City") + (CBZ.WORLD_SEED === 90210 || CBZ.WORLD_SEED == null ? "" : " " + CBZ.WORLD_SEED); };

  net.on = function (type, fn) { (net._handlers[type] = net._handlers[type] || []).push(fn); };
  net.onEv = function (sub, fn) { (net._evHandlers[sub] = net._evHandlers[sub] || []).push(fn); };
  function emit(map, key, m) {
    const list = map[key];
    if (list) for (const fn of list) { try { fn(m); } catch (e) { console.error("[net]", key, e); } }
  }

  // BACKPRESSURE GATE (CBZ.netBackpressure, default ON; set false to revert).
  // On a reliable WebSocket everything queued WILL arrive — eventually — so when
  // the send buffer is already deep, queuing ANOTHER world/state snapshot just
  // ships stale positions late and drives the relay toward its multi-MB socket
  // kill (= the desync that breaks a shared world under load). We instead DROP
  // high-frequency IDEMPOTENT snapshots while backed up (the next snapshot fully
  // supersedes a dropped one); reliable events (ev/chat/join/death/kick/…) are
  // NEVER dropped. Net effect: a slow link degrades to stutter, not a dropped
  // connection. Inert under normal load (bufferedAmount stays ~0), so OFF==today
  // everywhere except an actual overload.
  const BP_LIMIT = 64 * 1024;        // bytes queued-but-unsent before we shed snapshots
  net._bpDropped = 0;
  function bpShedable(obj) {
    if (obj.t === "world" || obj.t === "state" || obj.t === "voice") return true;            // a raw snapshot, or a word already old
    return obj.t === "ev" && obj.e === "to" && obj.d &&                 // a per-guest "to"-wrapped snapshot
      (obj.d.t === "world" || obj.d.t === "state");
  }
  net.send = function (obj) {
    const ws = net.ws;
    if (!ws || ws.readyState !== 1) return;
    if (CBZ.netBackpressure !== false && ws.bufferedAmount > BP_LIMIT && bpShedable(obj)) {
      net._bpDropped++; return;        // shed a stale snapshot rather than deepen the stall
    }
    if (ws.links) ws.links.send(obj);
    if (ws.sendObj) ws.sendObj(obj);
    else ws.send(JSON.stringify(obj));
  };
  net.sendEv = function (obj) { obj.t = "ev"; net.send(obj); };
  /* ---- CHAT: /me /do /ooc /players /help ---------------------------------
     netui.js has STYLED three roleplay modes since it shipped (netui.js:153-156,
     three CSS classes, three render branches) and its input placeholder
     advertises all five — but nothing anywhere has ever set `m.kind`. This
     function sent `{t:"chat", text}` flat, and no slash parse existed in the
     repo. Five advertised commands, zero reachable: CLAUDE.md's banned "stat
     fiction", and the cheapest one in the codebase to make true, because the
     rendering half was already written and good.

     THE PARSE BELONGS HERE, NOT IN THE UI. net.chat is the one call every
     client entry point routes through (the textbox today; a gamepad, console
     or bot tomorrow), so parsing in netui.js would have left the same hole for
     the next caller. /players and /help are answered LOCALLY off state this
     file already holds — they never touch the wire. A server that strips
     unknown fields simply delivers a plain line, so nothing can regress. */
  const CHAT_KINDS = { me: 1, do: 1, ooc: 1 };
  function localAnswer(verb) {
    // plain text: netui's sys handler runs every line through esc(), so a
    // pre-escaped entity here would render as its own literal source.
    if (verb === "help") return "/me action · /do scene · /ooc aside · /players · /help" + (net.direct ? " · /direct" : "");
    const names = [];
    try { net.players.forEach(function (p) { if (p && p.name) names.push(p.name); }); } catch (e) {}
    if (!names.length) return "You're the only one here.";
    return names.length + " online: " + names.join(", ");
  }
  net.chat = function (text) {
    let s = String(text == null ? "" : text);
    let kind = null;
    const m = /^\/([a-z]+)[ \t]*([\s\S]*)$/i.exec(s);
    if (m) {
      const verb = m[1].toLowerCase();
      if (CHAT_KINDS[verb]) { kind = verb; s = m[2]; }
      else if (verb === "direct") {
        let text = "Direct links require a compatible browser room and two guests.";
        if (net.direct && net.ws && net.ws.links) {
          const option = m[2].trim().toLowerCase();
          if (option === "on" || option === "off") net.ws.links.set(option === "on", net.id);
          text = "Direct links " + net.ws.links.status() + ". Other opted-in guests may see your IP address. /direct on or /direct off for this room.";
        }
        emit(net._handlers, "sys", { text }); return;
      }
      else if (verb === "players" || verb === "help") { emit(net._handlers, "sys", { text: localAnswer(verb) }); return; }
      // any other slash word is left alone and sent verbatim — swallowing an
      // unknown command silently is how a player loses a message.
    }
    s = s.trim();
    if (!s) return;
    net.send(kind ? { t: "chat", text: s, kind: kind } : { t: "chat", text: s });
  };

  net.hasFeat = function (f) { return net.feat.indexOf(f) >= 0; };
  // targeted relay (servers advertising feat "to"): the server unwraps d and
  // delivers it to that ONE client — what lets the host send per-guest scoped
  // snapshots instead of broadcasting the whole world to everyone.
  net.sendTo = function (id, d) {
    if (!net.hasFeat("to")) return false;
    net.sendEv({ e: "to", id, d });
    return true;
  };

  // ---- connect / disconnect ----------------------------------------------
  /* THE SEAM: A ROOM IS A SOCKET.
     A `room:CODE` url is not a server. It is another player's browser tab
     running server.js's room logic over WebRTC (src/net/rooms.js), and what
     it hands back is an object with the seven WebSocket members this file
     actually uses — readyState, bufferedAmount, send, close, and the four
     handlers. Everything below this function, handle() included, therefore
     never learns which one it is talking to, and neither does the city: the
     day a city page wants rooms it passes a room url and gets them.

     THE WSS PATH IS UNCHANGED for anyone running server/server.js. The only
     structural difference from the old code is that the handler wiring moved
     into attach(), because a room's socket takes a moment to exist (a script
     to fetch, a broker to answer) while a WebSocket exists on the same line
     it is constructed. */
  const SELFDIR = (function () {
    try {
      const s = document.currentScript && document.currentScript.src;
      if (s) return s.replace(/[^/]*$/, "");
    } catch (e) {}
    return "src/net/";
  })();
  let roomsLoading = null;
  function loadRooms() {
    if (CBZ.rooms) return Promise.resolve(CBZ.rooms);
    if (roomsLoading) return roomsLoading;
    roomsLoading = new Promise(function (res, rej) {
      const s = document.createElement("script");
      s.src = SELFDIR + "rooms.js?v=latency1226f";
      s.async = false;
      s.onload = function () { CBZ.rooms ? res(CBZ.rooms) : rej(new Error("rooms.js defined nothing")); };
      s.onerror = function () { roomsLoading = null; rej(new Error("rooms.js did not load")); };
      document.head.appendChild(s);
    });
    return roomsLoading;
  }

  function attach(sock, opts) {
    net.ws = sock;
    sock.onopen = function () {
      const m = { t: "hello", name: net.cleanName(opts.name), role: opts.role, pass: opts.pass || "", v: 1, at: net.where() };
      const look = CBZ.readPlayerLook && CBZ.readPlayerLook();
      if (look) m.look = look;
      const body = CBZ.careerBuild && CBZ.careerBuild.indices && CBZ.careerBuild.indices();
      if (body && (look || body[0] !== 10 || body[1] !== 10)) m.body = body;
      // stable identity across sessions (netpersist.js) — keys the saved character
      if (CBZ.netPid) try { m.pid = CBZ.netPid(); } catch (e) {}
      net.send(m);
    };
    function deliver(m) {
      if (net.ws !== sock || !m || !m.t) return;
      if (sock.links && m.t === "ev" && m.race != null && !net.players.has(m.id)) return;
      if (sock.links && !sock.links.receive(m)) return;
      handle(m, opts);
    }
    sock.onmsgobj = deliver;
    sock.onmessage = function (e) {
      if (net.ws !== sock) return;
      let m;
      try { m = JSON.parse(e.data); } catch (err) { return; }
      deliver(m);
    };
    sock.onclose = function () {
      if (net.ws !== sock) return;                 // (an old line: I am on another one)
      const was = net.active;
      net.active = false;
      net.direct = false;
      net.feat = [];
      net.serverWorld = null;
      net.players.clear();
      net.joining = null;
      emit(net._handlers, "_offline", { was: was });
      if (was && CBZ.city && CBZ.city.note) CBZ.city.note("Disconnected from server, world is now local", 4);
    };
    /* A ROOM KNOWS WHY IT FAILED and a WebSocket does not — the spec hands an
       error event with nothing in it. So the true sentence rides on the
       socket (`reason`), and the generic one is the fallback the ws path has
       always had. This is the difference between "Connection failed." and
       "Nobody is holding room QK4T." */
    sock.onerror = function () { refused(opts, sock.reason || "Connection failed."); };
  }

  function refused(opts, why) { net.joining = null; if (opts && opts.onError) opts.onError(why); }

  net.rooms = loadRooms;
  net.connect = function (opts) {
    opts = opts || {};
    net.joining = opts.first ? "host" : "guest";
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = opts.url || proto + "//" + location.host + "/ws";
    net.name = opts.name || "Stranger";
    net.role = opts.role || "civ";
    if (/^(room|near):/i.test(url)) {
      loadRooms().then(function (R) {
        attach(R.open(url, {
          onCode: opts.onCode, name: net.cleanName(opts.name), onRoster: opts.onRoster,
          maxPlayers: opts.maxPlayers, roomName: opts.roomName,
        }), opts);
      }).catch(function (e) {
        refused(opts, "Rooms are unavailable: " + e.message);
      });
      return;
    }
    let sock;
    try { sock = new WebSocket(url); } catch (e) { refused(opts, "Could not open a connection."); return; }
    attach(sock, opts);
  };

  net.disconnect = function () { if (net.ws) try { net.ws.close(); } catch (e) {} };

  const lastN = new Map();
  function handle(m, opts) {
    switch (m.t) {
      case "welcome":
        net.direct = !!(m.direct && net.ws && net.ws.links);
        net.id = m.id;
        net.hostId = m.hostId;
        net.server = m.server;
        net.feat = m.feat || (m.server && m.server.feat) || [];
        net.serverWorld = m.world || (m.server && m.server.world) || null;
        net.active = true;
        net.joining = null;
        lastN.clear(); // A new room can reuse IDs with a different clock.
        saidLast = null; saidLoading = true; lastPos = null; lastH = null; confirmStop = false;
        net.players.clear();
        for (const p of m.players || []) { p.name = net.cleanName(p.name); net.players.set(p.id, p); }
        emit(net._handlers, "welcome", m);
        if (opts && opts.onWelcome) opts.onWelcome(m);
        break;
      case "deny":
        refused(opts, m.reason || "Join refused.");
        emit(net._handlers, "deny", m);
        break;
      case "join":
        m.name = net.cleanName(m.name);
        net.players.set(m.id, { id: m.id, name: m.name, role: m.role, look: m.look, body: m.body });
        emit(net._handlers, "join", m);
        break;
      case "leave":
        emit(net._handlers, "leave", m);
        net.players.delete(m.id);
        break;
      case "host": {
        const wasHost = net.isHost();
        net.hostId = m.id;
        emit(net._handlers, "host", m);
        if (!wasHost && net.isHost()) becomeHost();
        break;
      }
      // (by the quick line an older place may come after a newer one: it says nothing any more)
      case "state": case "world": {
        const k = m.t + (m.id || 0), l = lastN.get(k); if (l !== undefined && m.n <= l && m.n > l - 5000) break;
        lastN.set(k, m.n); emit(net._handlers, m.t, m); break;
      }
      case "chat": emit(net._handlers, "chat", m); break;
      case "sys": emit(net._handlers, "sys", m); break;
      case "ev": emit(net._evHandlers, m.e, m); break;
      // anything newer (persistence loads etc.) reaches net.on(type, fn) directly
      default: emit(net._handlers, m.t, m); break;
    }
  }

  // Promoted to sim-host mid-session (the old host left): the world reboots
  // around the players — fresh population, everyone keeps their position.
  function becomeHost() {
    if (g.mode !== "city" || g.state === "title") return;
    emit(net._handlers, "_clearPuppets", {});
    if (CBZ.spawnCityPeds) try { CBZ.spawnCityPeds(CBZ.CITY.peds); } catch (e) { console.error(e); }
    if (CBZ.spawnCityTraffic) try { CBZ.spawnCityTraffic(CBZ.CITY.traffic); } catch (e) { console.error(e); }
    if (CBZ.city && CBZ.city.note) CBZ.city.note("You are now the world host", 3.5);
  }

  /* ---- WHERE THE OTHERS ARE NOW ------------------------------------------
     Everything that moves on somebody else's machine comes as places with the time they were
     true at (his clock, m.n). It is drawn a little late, so that there is mostly a place on
     both sides of the moment to go between. HOW late the line itself says: his own rhythm
     and what all but the slowest messages take longer than the quickest (it was 160 ms for
     players and 200 for people whatever the line, measured from when a message happened to
     arrive, so every hiccup of the line was a hiccup of the man).
       net.clock()         one a sender and a rhythm:  c.heard(m.n);  c.time() -> the moment to draw
       net.track()         one a body:  k.push(m.n, place);  k.at(time, dt) -> place {x, y, z, h, s, v}
     When a message is late he goes on as he went, a quarter of a second at the most; when it
     comes the difference is walked off, never jumped, unless it is more than a few steps. */
  let frameAt = 0, frameMs = 20;
  if (CBZ.onAlways) CBZ.onAlways(0.02, function () { const n = performance.now(), d = n - frameAt; frameAt = n; if (d < 400) frameMs += (d - frameMs) * 0.05; });
  net.clock = function (behind) {      // (behind: how much of the sender's rhythm to stay back; the world's people come ten times a second and are kept further back)
    let off = null, iv = 60, stride = 60, late = 15, was = null, lag = null, t0 = 0;
    return {
      heard: function (n, stationary) {
        const now = performance.now(), d = now - n;
        if (off === null || d < off || Math.abs(d - off) > 5000) off = d; else off += (d - off) * 0.001;     // (two clocks drift)
        // (settles where six of seven are in time. What came while my own machine stood still was in time: the line is not to blame, and he would be kept behind for seconds)
        const l = d - off; if (net.tune.calm === false || (now - frameAt < Math.max(45, frameMs * 1.9) && (CBZ.frameWorkMs || 0) <= 38)) late = Math.max(4, late + (l > late ? 3.4 : -0.6));
        if (was !== null && n - was < 400) {
          const gap = n - was;
          iv += (gap - iv) * 0.1;
          // Idle heartbeats are 250 ms apart. They say nothing about
          // how often a running player can send the next position.
          if (!stationary || gap < 200) stride += (gap - stride) * 0.1;
        }
        was = n;
      },
      time: function (driving) {
        // A stride can bridge up to 60 ms. Keep 1/5 of ordinary jitter and
        // all excess, plus a small cushion on very consistent connections
        // where a 30 ms head start would otherwise run ahead of the sender.
        const now = performance.now(), dt = Math.min(100, now - t0); t0 = now;
        const jitter = Math.min(late, 220);
        const want = behind || driving || !TUNE.predict ? iv * (behind || TUNE.behind) + jitter + TUNE.spare
          : Math.max(11 - jitter, jitter * 0.2, jitter - 50) + Math.max(0, stride - 50) * TUNE.behind;
        lag = lag === null ? want : lag + Math.max(-dt * 0.05, Math.min(dt * 0.25, want - lag));              // (the clock he is drawn by runs a little faster or slower, it never leaps)
        return now - (off || 0) - lag;
      },
      late: function () { return lag; },
      baseline: function () { return off; },
    };
  };
  const turnTo = function (a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  // Estimate horizontal velocity once per accepted player update. s is the
  // requested speed, so check it against actual travel before using it.
  function readStride(k, a, p, prev) {
    k.speed = k.lead = 0; k.steady = false;
    // Keep braking distinct from speedless motion until the player has
    // coasted to rest. Reset on a fresh stride or a break in the track.
    if (!p || a.stop || p.stop || a.s > 0 || a.n - p.n > 125) k.brakingUntil = 0;
    else if (p.s > 0) k.brakingUntil = a.n + 240;
    if (!p || a.stop || p.stop) return;
    const ms = a.n - p.n, dx = a.x - p.x, dz = a.z - p.z;
    const d = Math.hypot(dx, dz);
    if (ms < 10 || ms > 125 || !d || d > ms * 0.014) return;
    let x = dx * 1000 / ms, z = dz * 1000 / ms;  // metres per second
    if (prev && !prev.stop) {
      const past = p.n - prev.n, u = p.x - prev.x, v = p.z - prev.z;
      const length = Math.hypot(u, v);
      // Never carry a prior direction through a sudden turn or long gap.
      if (past >= 10 && past <= 125 && dx * u + dz * v > 0.96 * d * length) {
        const speed = 1000 * d / ms, old = 1000 * length / past;  // metres per second
        let estimate = speed;
        if (a.s === 0 && a.n < k.brakingUntil) {
          // After stick release the body coasts through a short braking arc.
          estimate *= 0.74; k.lead = 20;
        } else if (!a.s && speed < old * 0.65) {
          estimate *= speed / old;
        } else if (a.s > 0 && a.s === p.s && Math.abs(speed - a.s) < 1 && speed > old * 0.85 && speed < old * 1.5) {
          // Confident stride. Cap the head start at 21 cm.
          estimate = a.s; k.steady = true; k.lead = 210 / a.s;
        } else if (a.s > 0 && a.s === p.s && speed < old * 0.8) {
          // Still pushing but slowing quickly, e.g. colliding with a wall.
          estimate = Math.max(0, 2 * speed - old);
        } else if (speed > old * 1.2 && speed < a.s) {
          estimate = Math.min(a.s, 2 * speed - old); k.lead = 20;
        } else if (Math.abs(speed - old) < 3) {
          k.steady = !a.s || Math.abs(speed - a.s) < 2;
          k.lead = 180 / speed;
          // Carried or strafing actors may have no speed hint. Use a
          // longer baseline to reduce noise from centimetre quantization.
          if (!a.s) { x = (a.x - prev.x) * 1000 / (ms + past); z = (a.z - prev.z) * 1000 / (ms + past); }
        }
        const scale = Math.min(estimate, 14) / speed;
        x *= scale; z *= scale;
      }
    }
    k.x = x; k.z = z; k.speed = Math.hypot(x, z);
  }
  net.track = function (foot) {
    const gait = foot ? { x: 0, z: 0, speed: 0, lead: 0, steady: false, brakingUntil: 0 } : null;
    const CAP = 14, q = new Array(CAP), out = { x: 0, y: 0, z: 0, h: 0, s: 0, v: 0 };
    let head = 0, len = 0, shown = false, ran = false, ex = 0, ey = 0, ez = 0, eh = 0;
    const at = function (i) { const j = head + i; return q[j >= CAP ? j - CAP : j]; };
    function pushScalar(n, x, y, z, h, s, v, stop) {
      if (len && n <= at(len - 1).n) {
        if (n > at(len - 1).n - 5000) return;
        head = 0; len = 0;
      }
      let idx;
      if (len < CAP) { idx = head + len; if (idx >= CAP) idx -= CAP; len++; }
      else { idx = head; head++; if (head >= CAP) head = 0; }
      let slot = q[idx];
      if (!slot) slot = q[idx] = { n: 0, x: 0, y: 0, z: 0, h: 0, s: 0, v: 0, stop: false };
      slot.n = n; slot.x = x; slot.y = y || 0; slot.z = z;
      slot.h = h || 0; slot.s = s || 0; slot.v = v || 0; slot.stop = !!stop;
      if (gait) readStride(gait, slot, len >= 2 && at(len - 2), len >= 3 && at(len - 3));
    }
    return {
      last: function () { return len ? at(len - 1) : null; },
      length: function () { return len; },
      clear: function () { head = 0; len = 0; shown = false; },
      pushScalar: pushScalar,
      push: function (n, p) {
        pushScalar(n, p.x, p.y, p.z, p.h, p.s, p.v, p.stop);
      },
      at: function (T, dt) {
        const m = len; if (!m) return null;
        if (gait && TUNE.predict && gait.lead && TUNE.lead > 0 && T >= at(m - 2).n) T += Math.min(TUNE.lead, gait.lead);
        let i = m - 1; while (i > 0 && at(i).n > T) i--;
        const a = at(i), b = i + 1 < m ? at(i + 1) : null, ahead = !b && m > 1 && (a.s || a.v) ? Math.min(250, T - a.n) : 0;
        let x = a.x, y = a.y || 0, z = a.z, h = a.h || 0;
        if (b && b.n > a.n && T > a.n) {
          // (one that stood still was not sent: he set off a rhythm before b, not when he stopped)
          const from = Math.max(a.n, b.n - 260), k = T <= from ? 0 : (T - from) / (b.n - from);
          x += (b.x - x) * k; y += ((b.y || 0) - y) * k; z += (b.z - z) * k; h += turnTo(h, b.h || 0) * k;
        } else if (foot && TUNE.predict) {
          if (!b && T > a.n && gait.speed) {
            // Bound even a missed stop to half a metre and 60 ms.
            const k = Math.min(T - a.n, 60, 500 / gait.speed);
            x += gait.x * k / 1000; z += gait.z * k / 1000;
          }
        } else if (ahead > 0) {
          const p = at(m - 2), k = ahead / Math.max(30, a.n - p.n);
          x += (a.x - p.x) * k; y += ((a.y || 0) - (p.y || 0)) * k; z += (a.z - p.z) * k; h += turnTo(p.h || 0, h) * Math.min(1, k);
        }
        // Recover from a short packet gap over multiple frames. Let actual
        // teleports, respawns and transitions to other movement modes snap.
        if (foot && TUNE.predict && shown && dt > 0 && !a.stop) {
          const dx = x - out.x, dz = z - out.z, dist = Math.hypot(dx, dz);
          let speed = 16;
          if (gait.steady && !b && dist < 0.55 && gait.speed > 0.2) {
            // Walk off small errors near stride speed. A late packet should
            // not pull a runner backwards for a single frame.
            const extra = Math.max(2, (dist - gait.speed * dt) * 12);
            speed = dx * gait.x + dz * gait.z < 0 && T - a.n < 80 ? 0 : Math.min(16, gait.speed + extra);
          }
          const step = speed * dt;
          if (dist > step && dist < 2) {
            x = out.x + dx * step / dist;
            z = out.z + dz * step / dist;
          }
        }
        // the word has come after all, and he is not where he was drawn: the difference is walked off
        if (shown && ran && ahead <= 0) { ex = out.x - x; ey = out.y - y; ez = out.z - z; eh = turnTo(h, out.h); if (ex * ex + ey * ey + ez * ez > 9) ex = ey = ez = eh = 0; }
        ran = ahead > 0 && !(foot && TUNE.predict);
        if (ran) ex = ey = ez = eh = 0; else { const f = Math.exp(-9 * (dt || 0.016)); ex *= f; ey *= f; ez *= f; eh *= f; }
        shown = true;
        out.x = x + ex; out.y = y + ey; out.z = z + ez; out.h = h + eh; out.s = a.s || 0; out.v = a.v || 0;
        return out;
      },
    };
  };

  // ---- own avatar state broadcast ------------------------------------------
  // 20–40 times a second in motion, four while idle
  // how often he says where he is, and how much of that rhythm the others stay behind (tuned: looks/net/driver/bench)
  const TUNE = net.tune = { hz: 0, behind: 0.25, spare: 6, world: 10, predict: true, flightPredict: true, lead: 30, instantShots: true };       // hz 0: by how many are here (what the host passes on grows with the square of it)
  const rhythm = function () { const n = net.players.size; return TUNE.hz || (n <= 3 ? 40 : n <= 5 ? 30 : 20); };
  let sendAcc = 0, lastPos = null, lastH = null, confirmStop = false, saidLast = null, saidAt = 0, saidLoading = true;
  const r100 = function (v) { return Math.round(v * 100) / 100; };
  function sameArr(a, b) {
    if (a === b) return true;
    if (!a || !b || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }
  function sameState(a, b) {
    if (!a || !b) return false;
    if (a.h !== b.h || a.s !== b.s || a.hp !== b.hp || a.w !== b.w ||
        a.dead !== b.dead || a.cr !== b.cr || a.q !== b.q || a.ld !== b.ld || a.aim !== b.aim ||
        a.p[0] !== b.p[0] || a.p[1] !== b.p[1] || a.p[2] !== b.p[2] ||
        !sameArr(a.car, b.car) || !sameArr(a.fly, b.fly) || !sameArr(a.sb, b.sb)) return false;
    if (a.car) {
      if (a.cp !== b.cp) return false;
      if (a.cm !== b.cm) {
        if (!a.cm || !b.cm || typeof a.cm !== "object" || typeof b.cm !== "object") return false;
        for (const k in a.cm) if (a.cm[k] !== b.cm[k]) return false;
        for (const k in b.cm) if (!(k in a.cm)) return false;
      }
    }
    return true;
  }
  let wingPose;
  function ownState() {
    const P = CBZ.player;
    const ch = CBZ.playerChar;
    const m = {
      t: "state",
      p: [r100(P.pos.x), r100(P.pos.y), r100(P.pos.z)],
      h: r100(ch && ch.group ? ch.group.rotation.y : 0),
      s: Math.round((P.speed || 0) * 10) / 10,
      hp: Math.round(P.hp || 0),
      w: weaponKey(),
    };
    if (P.dead) m.dead = 1;
    if (P.crouch) m.cr = 1;
    const sb = P._snowboard && CBZ.snowboardNet && CBZ.snowboardNet.said(); if (sb) { m.sb = sb; m.h = r100(CBZ.snowboardNet.facing()); }      // (tilted with the hill, his rig has no heading of its own to read)
    if (net.cannotHear()) m.q = 1;      // (his sound is off: who talks near him writes it down for him, networds.js)
    if (CBZ.cardUp) m.ld = 1;           // (behind his loading card: where he will be, not yet there)
    // holding a gun (host turns this into NPC gunpoint reactions near you)
    if (m.w && CBZ.weaponById && !(CBZ.weaponById(m.w) || {}).melee && !P.dead && !P.driving) m.aim = 1;
    if (P.driving && P._vehicle) {
      const c = P._vehicle;
      m.cm = net.carModel(c.model); m.cp = net.carPaint(c);
      m.car = [c.model ? c.model.name : 0, r100(c.pos.x), r100(c.pos.z), r100(c.heading), Math.round((c.v || 0) * 10) / 10];
      const y = c.group ? c.group.position.y || 0 : 0; if (Math.abs(y) > 0.04) m.car.push(r100(y));
    } else if (P._aircraft && P._aircraft.group) {
      const c = P._aircraft, F = CBZ.airframes, rig = F && F.rig(c.group), r3 = function (v) { return Math.round(v * 1000) / 1000; };
      const unit = c.group.userData?.unitId || c.sourceRec?.unitId;
      const type = c._b2 || unit === "b2_spirit" ? "b2_spirit" :
        CBZ.isFighterUnit?.(unit) || unit === "f35" || unit === "a400m" || unit === "b52" ? unit :
        unit === "ah64_apache" || unit === "uh60_black_hawk" ? "heli-" + unit :
        rig ? rig.id : c.kind === "heli" ? "heli-civil" : c.airClass || "single";
      // The bomber banks its wing on a pivot under the flight root. Send
      // what the pilot actually sees in the same four quaternion fields.
      const root = c.group.quaternion, lean = type === "b2_spirit" && c.group.userData?.rig?.state?.lean;
      // Airport aircraft wrap the +Z body inside a +X stand. Peers and
      // prediction both use +Z, so send the body attitude, not the stand.
      const body = lean || (rig && rig.noseX && rig.inner);
      const q = body ? (wingPose || (wingPose = root.clone())).multiplyQuaternions(root, body.quaternion) : root;
      // Optional two-nibble engine cue on the bounded plane label. Keep
      // the binary nine-field pose and its metre/second speed untouched.
      const cue = type === "harrier" ? c.vector : c.afterburner;
      const code = (Math.round(Math.min(1, cue || 0) * 15) << 4) | Math.round(Math.min(1, c.thr || 0) * 15);
      const wire = (type === "harrier" || code >= 16) ? type + "_e" + code.toString(16).padStart(2, "0") : type;
      m.fly = [wire, r100(c.pos.x), r100(c.pos.y), r100(c.pos.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w), Math.round(c.speed || 0)];
    }
    return m;
  }
  // what is in his hands, by name (the slot's number was sent once: the pistol is slot 0, and nobody saw it)
  function weaponKey() { return CBZ.fpsArmed && CBZ.fpsArmed() && CBZ.currentWeaponId || 0; }
  // The rig is a reliable change event. No extra bytes on movement,
  // including idle heartbeats. Resend on join, clear on an unequip.
  let fitGun = 0, fitCode = 0, fitAgain = false;
  net.on("join", function () { fitAgain = true; });
  net.on("welcome", function () { fitGun = fitCode = 0; fitAgain = true; });
  function sendFit(w) {
    if (!CBZ.gunModsCode || !net.players.size) return;
    const code = w ? CBZ.gunModsCode(w) : 0;
    if (!fitAgain && w === fitGun && code === fitCode) return;
    if (code || fitCode) net.sendEv({ e: "gunfit", w: w || 0, c: code });
    fitGun = w; fitCode = code; fitAgain = false;
  }
  if (CBZ.onAlways) CBZ.onAlways(52.1, function (dt) {
    if (!net.active || g.mode !== "city") return;
    // Hit-stop and slow motion scale simulation dt, but peers still need
    // timely updates. An idle player can resume on the first changed frame.
    sendAcc += CBZ.wallDt == null ? dt : CBZ.wallDt;
    const loading = !!CBZ.cardUp, inNow = saidLoading && !loading;       // (the card is gone: everybody hears it with this frame)
    const interval = 1 / rhythm() - 0.004;
    if (sendAcc < interval && !inNow) {
      const pos = CBZ.player && CBZ.player.pos;
      const ch = CBZ.playerChar;
      const h = ch && ch.group ? ch.group.rotation.y : 0;
      const moved = pos && lastPos && (r100(pos.x) !== lastPos[0] || r100(pos.z) !== lastPos[2]);
      const turned = lastH !== null && Math.abs(turnTo(lastH, h)) > 0.03;
      if ((!moved && !turned) || performance.now() - saidAt < interval * 1000) return;
    }
    sendAcc = sendAcc >= interval ? Math.min(sendAcc - interval, interval) : 0;
    if (g.state !== "playing" && g.state !== "paused") return;
    const m = ownState(), now = performance.now();
    if (!loading) sendFit(m.w);
    // One repeated position settles the last moving sample before the idle
    // heartbeat. Otherwise the receiver may coast until the next 250 ms tick.
    if (sameState(m, saidLast) && now - saidAt < 250 && !confirmStop) return;
    confirmStop = TUNE.predict && !m.car && !m.fly && !!lastPos && (m.p[0] !== lastPos[0] || m.p[2] !== lastPos[2]);
    lastPos = m.p;
    lastH = m.h;
    // Aircraft velocity is recovered from position / sample interval. Stamp
    // the physics frame, so variable work before this send doesn't make a
    // cruising jet appear to brake or reverse. Leave pacing on the wall clock.
    // The compact wire uses integer ms and the receiver rejects tied stamps,
    // including on boarding or when a paused/studio clock stalls.
    const prev = saidLast ? saidLast.n : -1, frame = CBZ.now;
    const sampled = m.fly && Number.isFinite(frame) && frame >= 0 && frame <= now &&
      now - frame < 250 && Math.round(frame) > prev;
    m.n = Math.max(prev + 1, Math.round(sampled ? frame : now));
    saidLast = m; saidAt = now; saidLoading = loading;
    net.send(m);
  });

  // ---- damage routing ------------------------------------------------------
  // Shooting a NET target (remote player avatar or a synced puppet NPC).
  // Called from fpsmode's cityGunHit before any local damage is applied.
  net.localGunHit = function (a, hit, w, dmg) {
    if (dmg == null) {
      const fall = CBZ.weaponFalloffMul ? CBZ.weaponFalloffMul(w, hit.dist) : 1;
      dmg = Math.max(1, Math.round(w.damage * (hit.head ? w.headMult : 1) * fall));
    }
    // where on him, in his own terms, and which round: the hole is where it went in, on every machine
    const cal = w.key === "shotgun" ? 1.6 : Math.max(0.6, Math.min(2, (w.damage || 30) / 34)), round = { c: Math.round(cal * 100) / 100, k: w.key };
    if (hit.point && a.group) round.p = net.onBody(a, hit.point);
    if (a.netKind === "player") {
      // Send the shot origin with this hit only, never in movement updates.
      const muzzle = hit.muzzle || CBZ.playerMuzzleWorld?.();
      if (muzzle) round.o = [r100(muzzle.x), r100(muzzle.y), r100(muzzle.z)];
      // PvP: tell the victim's client; their own death system applies it.
      net.sendEv(Object.assign({ e: "pvp", to: a.netId, dmg, head: hit.head ? 1 : 0, nl: w.nonlethal ? 1 : 0 }, round));
    } else {
      // puppet NPC: the sim host owns its HP — route the hit there.
      net.sendEv(Object.assign({ e: "hit", to: net.hostId, k: a.netKind, nid: a.nid, dmg, head: hit.head ? 1 : 0, nl: w.nonlethal ? 1 : 0 }, round));
    }
    // Dispatch damage before local wound geometry can hold up the packet.
    if (round.p && !w.nonlethal && CBZ.bodyWound) try {
      net.wounding = true;
      CBZ.bodyWound(a, hit.point, { cal: cal, head: !!hit.head, wkey: w.key, fromX: CBZ.player.pos.x, fromZ: CBZ.player.pos.z, exact: true });
    } catch (e) {} finally { net.wounding = false; }
    // local juice so the shot lands NOW (authority follows ~100ms later)
    if (CBZ.body && CBZ.body.flash) try { CBZ.body.flash(a); } catch (e) {}
    if (CBZ.doHitstop) CBZ.doHitstop(hit.head ? 0.085 : 0.05);
    return { head: hit.head, down: false, dmg };
  };

  // a place on a body: across, up and along, from his feet the way he faces
  net.onBody = function (a, p) { const o = a.group.position, h = a.group.rotation.y || 0, x = p.x - o.x, z = p.z - o.z, s = Math.sin(h), c = Math.cos(h), r = function (v) { return Math.round(v * 100) / 100; }; return [r(x * c - z * s), r(p.y - (o.y || 0)), r(x * s + z * c)]; };
  net.offBody = function (a, q) { const o = a.group.position, h = a.group.rotation.y || 0, s = Math.sin(h), c = Math.cos(h); return { x: o.x + q[0] * c + q[2] * s, y: (o.y || 0) + q[1], z: o.z - q[0] * s + q[2] * c }; };

  // incoming PvP damage (someone shot/struck ME)
  net.onEv("pvp", function (m) {
    const from = net.players.get(m.id);
    const who = from ? from.name : "another player";
    const A = CBZ.netRemoteActor ? CBZ.netRemoteActor(m.id) : null;
    const fx = A ? A.pos.x : CBZ.player.pos.x + 1, fz = A ? A.pos.z : CBZ.player.pos.z;
    const o = m.o;
    const origin = A && Array.isArray(o) && o.length === 3 && o.every(Number.isFinite) &&
      Math.hypot(o[0]-fx,o[1]-A.pos.y,o[2]-fz) < 12 ? {x:o[0],y:o[1],z:o[2]} : null;
net.woundFrom = m.id;                 // (he has drawn this hole already)
    try {
      if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(m.dmg, fx, fz, (m.melee ? "beaten down by " : "shot by ") + who, !!m.head, A, !!m.nl,
        m.melee ? undefined : { kind: "bullet", origin, wkey: m.k, cal: m.c, zone: m.head ? "head" : null, dist: Math.hypot(fx - CBZ.player.pos.x, fz - CBZ.player.pos.z), point: Array.isArray(m.p) && CBZ.playerChar ? net.offBody(CBZ.playerChar, m.p) : undefined });
    } finally { net.woundFrom = 0; }
    if (m.melee) {
      // show their swing (CBZ.verbs.strike on their puppet's rig) and, on its
      // impact beat, the blow on your body. The damage above is the sender's
      // decision: nothing here resolves by contact.
      const V = CBZ.verbs, pa = CBZ.city && CBZ.city.playerActor;
      if (A && A.ch && V && V.strike && pa) {
        const heavy = !!m.heavy, kind = heavy ? "hook" : ((A._netCombo = (A._netCombo || 0) + 1) % 2 ? "jab" : "cross");
        V.strike(A, pa, { kind, heavy, lunge: false, onBeat: function () {
          const dx = CBZ.player.pos.x - A.pos.x, dz = CBZ.player.pos.z - A.pos.z, l = Math.hypot(dx, dz) || 1;
          V.react(pa, { zone: "jaw", kind, arm: kind === "jab" ? "l" : "r", dir: { x: dx / l, z: dz / l }, power: heavy ? 0.85 : 0.5 });
        } });
      }
      if (CBZ.body && CBZ.body.knockdown && CBZ.city && CBZ.city.playerActor && Math.random() < 0.3 && !CBZ.body.busy(CBZ.city.playerActor)) {
        CBZ.body.knockdown(CBZ.city.playerActor, { fromX: fx, fromZ: fz, force: 7, t: 1.0 });
      }
    }
  });

  // Melee swing landing on a NET target (remote player or synced puppet) —
  // called from city/combat.js land() before any local damage is applied.
  net.localMeleeHit = function (a, dmg, tier) {
    const heavy = tier !== "light";
    if (a.netKind === "player") {
      net.sendEv({ e: "pvp", to: a.netId, dmg: Math.round(dmg), melee: 1, heavy: heavy ? 1 : 0 });
    } else {
      net.sendEv({ e: "hit", to: net.hostId, k: a.netKind, nid: a.nid, dmg: Math.round(dmg), melee: 1 });
    }
    // local juice so the blow reads NOW (their client owns the damage): the
    // same reaction a landed strike plays on any body
    if (CBZ.verbs && CBZ.verbs.react && a.pos) {
      const dx = a.pos.x - CBZ.player.pos.x, dz = a.pos.z - CBZ.player.pos.z, l = Math.hypot(dx, dz) || 1;
      CBZ.verbs.react(a, { zone: "jaw", kind: heavy ? "hook" : "jab", dir: { x: dx / l, z: dz / l }, power: heavy ? 0.85 : 0.5 });
    }
    if (CBZ.body && CBZ.body.flash) { try { CBZ.body.flash(a); } catch (e) {} }
    if (CBZ.sfx) CBZ.sfx(heavy ? "ko" : "punch");
    if (CBZ.doHitstop) CBZ.doHitstop(heavy ? 0.07 : 0.045);
    return true;
  };

  // incoming NPC damage routed from the host (a cop/ped on the host shot ME)
  net.onEv("nhurt", function (m) {
    if (!net.guest() || m.id !== net.hostId || (m.to != null && m.to !== net.id)) return;
    const shot = m.shot && CBZ.killReplay?.unpack?.(m);
    if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(m.dmg, m.fx, m.fz, m.reason || "gunned down", false, shot?.by || null, !!m.nl, shot?.hit);
  });

  // ---- my own shots: seen and heard by the others (net/netseen.js "shots") ----
  net.onShot = function (origin, at, w, sight) { if (net.saysShot) net.saysShot(origin, at, w, sight); };

  // ---- hitscan target list (consumed by fpsmode.findActorHit) --------------
  const _targets = [], _aiTargets = [];
  net.targetList = function () {
    _targets.length = 0;
    if (CBZ.netRemoteTargets) CBZ.netRemoteTargets(_targets);
    if (CBZ.netPuppetTargets) CBZ.netPuppetTargets(_targets);
    return _targets;
  };

  // host-side: remote players the NPC AI may target/chase/shoot
  net.aiTargets = function () {
    _aiTargets.length = 0;
    if (net.isHost() && CBZ.netRemoteTargets) CBZ.netRemoteTargets(_aiTargets);
    return _aiTargets;
  };
})();
