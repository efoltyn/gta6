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
  net.cleanName = function (n, most) { return String(n == null ? "" : n).normalize("NFC").replace(/[^\p{L}\p{M}\p{N} _\-'.]/gu, "").replace(/(\p{M}{2})\p{M}+/gu, "$1").replace(/\s+/g, " ").trim().slice(0, most || 20) || "Stranger"; };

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
    if (obj.t === "world" || obj.t === "state" || obj.t === "voice" || obj.e === "beasts") return true;            // a raw snapshot, or a word already old
    return obj.t === "ev" && obj.e === "to" && obj.d &&                 // a per-guest "to"-wrapped snapshot
      (obj.d.t === "world" || obj.d.t === "state");
  }
  net.send = function (obj) {
    const ws = net.ws;
    if (!ws || ws.readyState !== 1) return;
    if (CBZ.netBackpressure !== false && ws.bufferedAmount > BP_LIMIT && bpShedable(obj)) {
      net._bpDropped++; return;        // shed a stale snapshot rather than deepen the stall
    }
    if (ws.links) ws.links.send(obj, net.players.size);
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
      s.src = SELFDIR + "rooms.js?v=duel1231+truth3";
      s.async = false;
      s.onload = function () { CBZ.rooms ? res(CBZ.rooms) : rej(new Error("rooms.js defined nothing")); };
      s.onerror = function () { roomsLoading = null; rej(new Error("rooms.js did not load")); };
      document.head.appendChild(s);
    });
    return roomsLoading;
  }

  let last = null;                    // how I came into the room I am in
  function attach(sock, opts) {
    net.roomEpoch = (net.roomEpoch || 0) + 1;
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
      const was = net.active, guest = net.guest(), hosted = net.hostId;
      const others = Array.from(net.players.keys()), me = net.id;
      net.active = false;
      net.direct = false;
      net.feat = [];
      net.serverWorld = null;
      net.players.clear();
      net.joining = null;
      // (his page was loaded again: his people are with us in a moment. Otherwise the town is mine from here)
      const gone = sock.room && sock.gone, mine = was && !net.leaving && guest && gone !== "new";
      emit(net._handlers, "_offline", { was: was, mine: mine });
      if (!was || net.leaving) return;
      if (mine) ownTown();
      last.was = sock.seat || null;
      if (gone) comeBack(sock.code, gone, others.filter(function (id) { return id !== hosted && id < me; }).length);
      else if (CBZ.city && CBZ.city.note) CBZ.city.note("You are on your own now", 4);
    };
    /* A ROOM KNOWS WHY IT FAILED and a WebSocket does not — the spec hands an
       error event with nothing in it. So the true sentence rides on the
       socket (`reason`), and the generic one is the fallback the ws path has
       always had. This is the difference between "Connection failed." and
       "Nobody is holding room QK4T." */
    sock.onerror = function () { refused(opts, sock.reason || "Connection failed."); };
  }

  /* THE ROOM GOES ON. Its host has gone (his page was closed, killed, or not heard of for half a
     minute): whoever is still here plays on where he stands with what he has, and takes the
     room up under the same letters, the one who came first before the rest. Who comes back
     by the link finds it, the old host too: then he is a guest in it. */
  function comeBack(code, gone, rank) {
    const o = Object.assign({}, last, { url: "room:" + code + (gone === "new" || rank ? ":back" : gone === "taken" ? "" : ":host:back"), first: gone !== "new", again: true });
    let tries = 0;
    const inTown = function () { return g.mode === "city" && (g.state === "playing" || g.state === "paused"); };
    o.onError = function () {
      if (gone === "new" && ++tries === 1) ownTown();                  // (not there after all)
      o.first = true; if (tries < 20) setTimeout(go, 3000);
    };
    function go() { if (!net.active && !net.joining && !net.leaving && inTown()) net.connect(o); }
    setTimeout(go, gone === "new" ? 0 : 300 + rank * 5000);
  }

  /* THE HOST'S PHONE IS LOCKED. A tab out of sight goes on (core/loop.js), a locked phone stops
     in the middle of a step and nothing is heard of it, and his people stood still for half a
     minute. So he says it when he goes out of sight, and if he then falls silent the town is
     taken on at once. When he wakes he is in the room as whoever holds it then finds him. */
  let hostAway = false;
  net.away = function (on) { if (net.active && net.isHost() && net.ws?.code) net.sendEv({ e: "away", on: on ? 1 : 0 }); };      // (core/loop.js)
  net.on("welcome", function () { hostAway = false; });
  if (CBZ.onAlways) CBZ.onAlways(52.11, function () { if (hostAway && net.active && net.guest() && net.ws.lose && net.ws.silent() > 3000) net.ws.lose(); });

  /* IN PRISON, or in another game altogether, he is not on their street (city/wanted.js toJail), and
     a host's city stands still without him. So he leaves the room, the host too: whoever is there
     takes it on. When he is out his own town is as new, and he comes back into theirs. */
  let elsewhere = null;
  if (CBZ.onAlways) CBZ.onAlways(52.105, function () {
    if (g.state === "title") elsewhere = null;           // (he gave that game up)
    if (g.state !== "playing") return;
    if (g.mode === "city") {
      if (!elsewhere || net.active || net.joining || CBZ.cardUp) return;
      const e = elsewhere; elsewhere = null; net.leaving = false; last.was = null; comeBack(e.code, "left", e.others ? 1 : 0);
    } else if (net.active && net.ws && net.ws.code) { elsewhere = { code: net.ws.code, others: net.players.size }; net.disconnect(); }
  });

  function refused(opts, why) { net.joining = null; if (opts && opts.onError) opts.onError(why); }

  net.rooms = loadRooms;
  net.connect = function (opts) {
    opts = opts || {};
    net.joining = opts.first ? "host" : "guest"; last = opts; net.leaving = false; elsewhere = null;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = opts.url || proto + "//" + location.host + "/ws";
    net.name = opts.name || "Stranger"; net.url = url;
    net.role = opts.role || "civ";
    if (/^(room|near):/i.test(url)) {
      loadRooms().then(function (R) {
        attach(R.open(url, {
          onCode: opts.onCode, name: net.cleanName(opts.name), onRoster: opts.onRoster,
          maxPlayers: opts.maxPlayers, roomName: opts.roomName, token: opts.token, was: opts.was,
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

  // (from here on nobody brings him back: he goes himself, or was put out)
  net.disconnect = function () { net.leaving = true; if (net.ws) try { net.ws.close(); } catch (e) {} };

  /* WHO IS STILL RAISING HIS TOWN hears of it when it stands. The line is laid while the world is
     built (net/netui.js go), half a minute on a phone: what was open, broken, emptied or down when
     he came, and what became of the town meanwhile, was said to a page without a street, and lost.
     It is kept in order and heard behind the loading card, before his first picture. */
  const ABOUT = new Set(["fell", "glass", "goods", "till", "door", "doors", "frx", "airin"]), UNHEARD = [];
  const raised = () => g.mode === "city" && (g.state === "playing" || g.state === "paused");
  net.on("welcome", () => { UNHEARD.length = 0; });
  net.on("_offline", () => { UNHEARD.length = 0; });
  if (CBZ.onAlways) CBZ.onAlways(0.42, function () {
    if (UNHEARD.length && raised()) for (const m of UNHEARD.splice(0)) emit(net._evHandlers, m.e, m);
  });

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
        if (opts && opts.again && net.guest()) leaveTown();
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
        // A reliable room dismissal is final even if the browser misses
        // the remote DataChannel close callback.
        if (net.active && net.ws?.code) {
          if (m.over) { net.ws.gone = "left"; net.ws.close(); } else net.disconnect();
        }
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
        const k = m.t + (m.id || 0), l = lastN.get(k);
        if (l !== undefined && m.n <= l && m.n > l - 5000) {
          // A late sparse world can still have newer rows for other
          // actors. Keep global sky, heat and full player states ordered.
          if (m.t === "world" && m.n < l) emit(net._handlers, "_lateWorld", m);
          break;
        }
        lastN.set(k, m.n); emit(net._handlers, m.t, m); break;
      }
      case "chat": emit(net._handlers, "chat", m); break;
      case "sys": emit(net._handlers, "sys", m); break;
      case "ev":
        if (ABOUT.has(m.e) && !raised()) { if (UNHEARD.push(m) > 2000) UNHEARD.shift(); break; }
        emit(net._evHandlers, m.e, m); break;
      // anything newer (persistence loads etc.) reaches net.on(type, fn) directly
      default: emit(net._handlers, m.t, m); break;
    }
  }

  // Promoted to sim-host mid-session (the old host left): the town goes on round
  // whoever holds it now, everyone keeps their position.
  function becomeHost() {
    if (g.mode !== "city" || g.state === "title") return;
    ownTown();
    if (CBZ.city && CBZ.city.note) CBZ.city.note("You are now the world host", 3.5);
  }
  // Whatever he sits in stays under him while the street is made anew.
  function keepSeat(f) {
    const c = CBZ.player && CBZ.player.driving && CBZ.player._vehicle, was = c && c._persist;
    if (c) c._persist = true;
    try { f(); } catch (e) { console.error("[net] town", e); } finally { if (c) c._persist = was; }
  }
  // the people and the cars are mine: the ones in my sight as they are (networld.js takeStreet), the others my own
  function ownTown() {
    if (g.mode !== "city" || g.state === "title") return;
    emit(net._handlers, "_clearPuppets", { mine: true });
    const c = CBZ.player && CBZ.player._vehicle; if (c) c._netOwned = false;
    keepSeat(function () { if (CBZ.cityPopulate) CBZ.cityPopulate(net.streetKept && net.streetKept()); });
    if (net.takeStreet) net.takeStreet();
  }
  // and the other way: another's people walk here now
  function leaveTown() {
    if (g.mode !== "city" || g.state === "title") return;
    const c = CBZ.player && CBZ.player.driving && CBZ.player._vehicle; if (c) c._netOwned = true;
    keepSeat(function () {
      if (CBZ.clearCityPeds) CBZ.clearCityPeds();
      if (CBZ.clearCityCops) CBZ.clearCityCops();
      if (CBZ.clearCityCars) CBZ.clearCityCars();
    });
  }

  /* ---- WHERE THE OTHERS ARE NOW ------------------------------------------
     Everything that moves on somebody else's machine comes as places with the time they were
     true at (the beat of his screen, by his clock, m.n), and is drawn where it is NOW, not
     where it was: carried on from the last word by as much as that word is old. (They used to
     be drawn late, so that there was a place on both sides to go between: people and cars ran
     a tenth of a second behind on one's own wifi and a sixth across an ocean, which is a car
     two metres from where it stood; and a player went backwards in every twelfth picture.)
       net.clock()         one a sender:  c.heard(m.n);  c.time() -> what time it is with him
       net.track(kind)     one a body:  k.push(m.n, place);  k.at(time, dt, c.trip()) -> place {x, y, z, h, s, v, go}
     tools/net/bench.mjs measures it: how late, how far off, how even, on four kinds of line. */
  // (the moment this picture is of: the beat of the screen, not whenever in it the question comes)
  const frameTime = net.frameTime = function () { const now = performance.now(), f = CBZ.now; return Number.isFinite(f) && f <= now && now - f < 250 ? f : now; };
  /* WHAT TIME IT IS WITH HIM. The word that came quickest says how far his clock is from mine (and
     how long the quickest takes); every other was held up. Nobody is kept back to wait for the
     slow ones: he is drawn at that moment, carried on from his last word (net.track). */
  net.clock = function () {
    let off = null, base = null, other = null, t0 = 0;
    return {
      heard: function (n) {
        const d = performance.now() - n;
        if (off === null || Math.abs(d - off) > 5000) { off = base = d; other = null; }
        else off = d < off ? d : off + (d - off) * 0.001;            // (two clocks drift)
      },
      time: function () {
        const now = frameTime(), dt = Math.max(0, Math.min(100, now - t0)); t0 = now;
        if (base - off > 250) base = off;                            // (the first words lay about while the page was loading: to catch up a second at that pace took four)
        if (off !== null) base += Math.max(-dt * 0.25, Math.min(dt * 0.05, off - base));       // (it runs a little faster or slower, it never leaps)
        return now - (base || 0);
      },
      baseline: function () { return off; },
      // the way of a word from him to me, in ms: what I measure of it and what he measures of mine, whose clocks cancel out; 0 until he has said so
      mate: function (d) { other = d; },
      trip: function () { const r = off === null || other === null ? 0 : (off + other) / 2; return r > 0 && r < 600 ? r : 0; },
    };
  };
  const turnTo = function (a, b) { let d = (b - a) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };
  /* WHERE HE IS NOW, from what was heard of him. His last word carried on at his pace (and along
     his bend), and what that turns out to have been wrong by worked off as a damped spring does
     it: the body on the screen never leaps, whatever comes and however unevenly. One rule for a
     player, a passer-by and a car; they differ in how long a word is good for and how fast an
     error goes. (tuned: tools/net/bench.mjs, which shows what each number buys)
       good, fade  ms a word is carried on in full, and how it dies away after
       spring      1/s: how fast an error goes
       turn        he bends as he goes
       ahead       ms of the time his words took to come that are made up for */
  const WAYS = {
    foot: { good: 180, fade: 70, spring: 40, turn: 0, ahead: 130 },
    body: { good: 230, fade: 120, spring: 18, turn: 1, ahead: 90 },
    car: { good: 260, fade: 160, spring: 22, turn: 1, ahead: 160 },
  };
  net.track = function (kind) {
    const K = WAYS[kind] || WAYS.car, CAP = 8, q = [], P = { x: 0, y: 0, z: 0, h: 0 };
    const out = { x: 0, y: 0, z: 0, h: 0, s: 0, v: 0, go: 0 };       // (go: how fast the body on the screen does go: what his legs keep to)
    const stood = function (a) { return Math.abs(a.s || a.v) < 0.15; };
    let gap = 0, len = 0, shown = false, last = 0, vx = 0, vy = 0, vz = 0, vh = 0;
    let ex = 0, ey = 0, ez = 0, eh = 0, dx = 0, dy = 0, dz = 0, dh = 0;                       // (the error, and its own pace)
    // his place at T, by what is known now
    function carry(T) {
      const a = q[len - 1]; let k = T - a.n;
      if (k < 0) {                                                   // (between two words)
        let i = len - 1; while (i > 0 && q[i].n > T) i--;
        const c = q[i], b = q[i + 1] || c, from = stood(c) ? Math.max(c.n, b.n - 260) : c.n, f = b === c || T <= from ? 0 : (T - from) / (b.n - from);      // (one that stood was not spoken of: he set off a beat before b)
        P.x = c.x + (b.x - c.x) * f; P.y = c.y + (b.y - c.y) * f; P.z = c.z + (b.z - c.z) * f; P.h = c.h + turnTo(c.h, b.h) * f;
        return P;
      }
      const good = Math.max(K.good, Math.min(480, gap * 1.45));       // (told of every third beat, he is carried on that long)
      if (k > good) k = good + K.fade * (1 - Math.exp((good - k) / K.fade));
      k /= 1000;
      const bend = K.turn ? vh * k * 0.5 : 0, c = Math.cos(bend), n = Math.sin(bend);
      P.x = a.x + (vx * c + vz * n) * k; P.z = a.z + (vz * c - vx * n) * k; P.y = a.y + vy * k; P.h = a.h + vh * Math.min(k, 0.12);
      return P;
    }
    // his pace, by his last two places
    function pace() {
      vx = vy = vz = vh = 0;
      const a = q[len - 1]; let b = q[len - 2]; if (b && a.n - b.n < 8 && len > 2) b = q[len - 3];      // (two words of one picture, a blow between them: they say nothing of his pace)
      if (!b || a.stop || b.stop) return;
      let ms = a.n - b.n; gap = ms; if (ms > 260 && stood(b)) ms = gap = 100;                    // (he stood, and was not spoken of: he set off a beat ago. Who drove on as he had said was not spoken of either: that is his pace)
      let u = (a.x - b.x) * 1000 / ms, w = (a.z - b.z) * 1000 / ms, go = Math.hypot(u, w); const say = Math.abs(a.s || a.v);
      if (go > 95) return;                                           // (nobody goes that fast: he was put there)
      if (say > 0.2 && go > 0.2 && Math.abs(go - say) < 0.7) { u *= say / go; w *= say / go; }       // (what he says of his pace is finer than what two places say)
      vx = u; vz = w; vy = Math.max(-3, Math.min(3, (a.y - b.y) * 1000 / ms)); vh = Math.max(-8, Math.min(8, turnTo(b.h, a.h) * 1000 / ms));
    }
    return {
      last: function () { return len ? q[len - 1] : null; },
      length: function () { return len; },
      clear: function () { len = 0; shown = false; },
      pushScalar: function (n, x, y, z, h, s, v, stop) {
        if (len && n <= q[len - 1].n) { if (n > q[len - 1].n - 5000) return; len = 0; shown = false; }
        const was = shown && len; if (was) { carry(last); ex += P.x; ey += P.y; ez += P.z; eh += P.h; }
        let a; if (len < CAP) a = q[len] || (q[len] = {}); else { a = q.shift(); q.push(a); len--; }
        a.n = n; a.x = x; a.y = y || 0; a.z = z; a.h = h || 0; a.s = s || 0; a.v = v || 0; a.stop = !!stop; len++;
        pace();
        if (!was) return;
        carry(last); ex -= P.x; ey -= P.y; ez -= P.z; eh = turnTo(P.h, eh);
        if (a.stop || ex * ex + ey * ey + ez * ez > 9) ex = ey = ez = eh = dx = dy = dz = dh = 0;        // (elsewhere altogether: there he is)
      },
      push: function (n, p) { this.pushScalar(n, p.x, p.y, p.z, p.h, p.s, p.v, p.stop); },
      guess: function (T) { return len ? carry(T) : null; },
      // where a picture drawn ms after the last would have him, if nothing more is heard
      peek: function (ms) {
        if (!len || !shown) return null;
        const t = ms / 1000, w = K.spring, f = Math.exp(-w * t); carry(last + ms);
        return { x: P.x + (ex + (dx + w * ex) * t) * f, y: P.y + (ey + (dy + w * ey) * t) * f, z: P.z + (ez + (dz + w * ez) * t) * f };
      },
      at: function (T, dt, trip) {                                   // (trip: how old his words are when they come)
        if (!len) return null;
        const a = q[len - 1], ox = out.x, oz = out.z, run = shown && dt > 0; last = T += Math.min(trip || 0, K.ahead);
        if (!shown) { ex = ey = ez = eh = dx = dy = dz = dh = 0; shown = true; }
        else if (dt > 0) {
          const w = K.spring, f = Math.exp(-w * dt); let c;
          c = dx + w * ex; ex = (ex + c * dt) * f; dx = (dx - w * c * dt) * f; c = dy + w * ey; ey = (ey + c * dt) * f; dy = (dy - w * c * dt) * f;
          c = dz + w * ez; ez = (ez + c * dt) * f; dz = (dz - w * c * dt) * f; c = dh + w * eh; eh = (eh + c * dt) * f; dh = (dh - w * c * dt) * f;
        }
        carry(T); out.x = P.x + ex; out.y = P.y + ey; out.z = P.z + ez; out.h = P.h + eh; out.s = a.s; out.v = a.v;
        out.go = run ? Math.min(14, Math.hypot(out.x - ox, out.z - oz) / dt) : a.s;
        return out;
      },
    };
  };
  net.ways = WAYS;

  // ---- own avatar state broadcast ------------------------------------------
  // 20–40 times a second in motion, four while idle
  // how often he says where he is; quick: and out of turn as soon as the others have him wrong by this much, in metres
  const TUNE = net.tune = { hz: 0, quick: 0.025, world: 10, flightPredict: true, instantShots: true };       // hz 0: by how many are here (what the host passes on grows with the square of it)
  const rhythm = function () { const n = net.players.size; return TUNE.hz || (n <= 3 ? 40 : n <= 5 ? 30 : 20); };
  const told = net.track("foot");       // (himself as the others know him)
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
        !sameArr(a.car, b.car) || !sameArr(a.fly, b.fly) || !sameArr(a.sb, b.sb) || !sameArr(a.sh, b.sh)) return false;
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
    const on = CBZ.cityMountSaid && CBZ.cityMountSaid(); if (on) m.h = r100(Math.PI / 2 - on.h);      // (in the saddle he looks where it goes; his own rig leans with it)
    const sh = CBZ.shieldNet && CBZ.shieldNet.said(); if (sh) m.sh = sh;      // (his riot shield, systems/shieldhand.js)
    if (net.cannotHear()) m.q = 1;      // (his sound is off: who talks near him writes it down for him, networds.js)
    if (CBZ.cardUp) m.ld = 1;           // (behind his loading card: where he will be, not yet there)
    // Weapons already replicate via w. Only an actual aim should hold someone up.
    if (m.w && !P.dead && !P.driving && CBZ.isADS?.()) m.aim = 1;
    if (P.driving && P._vehicle) {
      const c = P._vehicle;
      m.cm = net.carModel(c.model); m.cp = net.carPaint(c);
      // A passenger sends the car's motion too. Keep the uncommon seat id
      // with the model, which the compact car protocol already carries.
      const chair = CBZ.carPlayerSeat?.(c);
      if (chair && !chair.isDriver && m.cm) {
        if (typeof m.cm === "string") m.cm = {name: m.cm, _catalog: 1};
        m.cm._seat = chair.id;
      }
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
  /* SAID AS SOON AS IT IS SO. Where his own legs or his own wheel put him is settled by order 11,
     and it goes out there: what the street and its people take after that (forty ms on a busy
     host) is not waited for. What moves him later in the frame (a throw, an aircraft, a push)
     is told at the end of it, as is a frame that was not said at the beginning. */
  let spoke = false, begun = false, begunX = 0, begunZ = 0, later = false;
  const ownPlace = function (P) { return P.driving && P._vehicle && P._vehicle.pos || P.pos; };
  if (CBZ.onUpdate) CBZ.onUpdate(11.9, function (dt) {
    const P = CBZ.player; if (!net.active || !P || g.mode !== "city") return;
    const o = ownPlace(P); begun = true; spoke = false; begunX = o.x; begunZ = o.z;
    if (!later && !P._aircraft) speak(dt);
  });
  if (CBZ.onAlways) CBZ.onAlways(52.1, function (dt) {
    if (!net.active || g.mode !== "city") return;
    const P = CBZ.player, o = P && ownPlace(P), first = later || !begun || !!P._aircraft, said = begun && spoke;
    later = !!o && begun && Math.hypot(o.x - begunX, o.z - begunZ) > 0.004; begun = false;
    if (!said) { if (first || later) speak(first ? dt : 0); }
    else if (saidLast && !!saidLast.dead !== !!P.dead) sendHealth();
  });
  function speak(dt) {
    // Hit-stop and slow motion scale simulation dt, but peers still need
    // timely updates. An idle player can resume on the first changed frame.
    if (dt) sendAcc += CBZ.wallDt == null ? dt : CBZ.wallDt;
    const loading = !!CBZ.cardUp, inNow = saidLoading && !loading;       // (the card is gone: everybody hears it with this frame)
    const interval = 1 / rhythm() - 0.004;
    if (sendAcc < interval && !inNow) {
      const P = CBZ.player, pos = P && P.pos, ch = CBZ.playerChar;
      const h = ch && ch.group ? ch.group.rotation.y : 0, ago = performance.now() - saidAt;
      const moved = pos && lastPos && (r100(pos.x) !== lastPos[0] || r100(pos.z) !== lastPos[2]);
      const turned = lastH !== null && Math.abs(turnTo(lastH, h)) > 0.03;
      if (!moved && !turned) return;
      // Out of turn when it matters: the others carry him on from his last word, and he is no
      // longer where that puts him. Twenty words a second in a full room, and a dodge is still
      // told in the picture it is made in.
      const guess = !P._aircraft && ago > 14 && TUNE.quick ? told.guess(frameTime()) : null;
      const lost = guess && (Math.hypot(pos.x - guess.x, pos.z - guess.z) > (P.driving ? 0.15 : TUNE.quick) || Math.abs(turnTo(guess.h, h)) > 0.3);
      if (!lost && ago < interval * 1000) return;
    }
    sendAcc = sendAcc >= interval ? Math.min(sendAcc - interval, interval) : 0;
    if (g.state !== "playing" && g.state !== "paused") return;
    spoke = true; publishState(loading);
  }
  function publishState(loading) {
    const m = ownState(), now = performance.now();
    if (!loading) sendFit(m.w);
    // One repeated position settles the last moving sample before the idle
    // heartbeat. Otherwise the receiver may coast until the next 250 ms tick.
    if (sameState(m, saidLast) && now - saidAt < 250 && !confirmStop) return;
    confirmStop = !m.car && !m.fly && !!lastPos && (m.p[0] !== lastPos[0] || m.p[2] !== lastPos[2]);
    lastPos = m.p;
    lastH = m.h;
    // Aircraft velocity is recovered from position / sample interval. Stamp
    // the physics frame, so variable work before this send doesn't make a
    // cruising jet appear to brake or reverse. Leave pacing on the wall clock.
    // The compact wire uses integer ms and the receiver rejects tied stamps,
    // including on boarding or when a paused/studio clock stalls.
    const prev = saidLast ? saidLast.n : -1, frame = CBZ.now;
    const sampled = Number.isFinite(frame) && frame >= 0 && frame <= now &&
      now - frame < 250 && Math.round(frame) > prev;
    m.n = Math.max(prev + 1, Math.round(sampled ? frame : now));
    saidLast = m; saidAt = now; saidLoading = loading;
    told.pushScalar(m.n, m.p[0], m.p[1], m.p[2], m.h, m.s, 0, !!(m.dead || m.ld));
    net.send(m);
  }
  // Return the resolved HP (after armour, shields, vitals) on the normal
  // pose channel, without waiting for the next render tick. Coalesce
  // pellets handled in one turn. Normal snapshots still repair loss.
  let hurtPending = false;
  function sendHealth() {
    if (hurtPending || !net.active) return;
    hurtPending = true;
    const room=net.ws;
    Promise.resolve().then(function () {
      hurtPending=false;
      if (net.active && net.ws===room && g.mode==="city" && g.state==="playing" && !CBZ.cardUp &&
          (!saidLast || saidLast.hp!==Math.round(CBZ.player.hp) || !!saidLast.dead!==!!CBZ.player.dead))
        publishState(false);
    });
  }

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
    const contact = hit.bodyPoint || hit.point;
    // (a seated player's group is placed in his car, not in the world: no mark is better than one beside him)
    if (contact && a.group && !((a._npcAttached || a.inCar) && a.netKind === "player")) round.p = net.onBody(a, contact);
    if (hit.thru != null) round.sh = 1;                            // (through his shield already: it is not asked again)
    if (a.netKind === "player") {
      if (!hit.head && hit.vitalZone) round.zone=hit.vitalZone;
      if (hit.round) { round.r=hit.round; round.d=Math.round(hit.dist*100); }
      // Send the shot origin with this hit only, never in movement updates.
      const muzzle = hit.muzzle || CBZ.playerMuzzleWorld?.();
      if (muzzle) round.o = [r100(muzzle.x), r100(muzzle.y), r100(muzzle.z)];
      // PvP: tell the victim's client; their own death system applies it.
      net.sendEv(Object.assign({ e: "pvp", to: a.netId, dmg, head: hit.head ? 1 : 0, nl: w.nonlethal ? 1 : 0 }, round));
    } else {
      // puppet NPC: the sim host owns its HP — route the hit there.
      // Keep the target class separate from the weapon. A gun key in
      // k sent every shot on a cop to the pedestrian list.
      net.sendEv(Object.assign(round, { e: "hit", to: net.hostId, k: a.netKind, gun: w.key, nid: a.nid, dmg, head: hit.head ? 1 : 0, nl: w.nonlethal ? 1 : 0 }));
    }
    // Dispatch damage before local wound geometry can hold up the packet.
    if (round.p && !w.nonlethal && CBZ.bodyWound) try {
      net.wounding = true;
      CBZ.bodyWound(a, contact, { cal: cal, head: !!hit.head, wkey: w.key, fromX: CBZ.player.pos.x, fromZ: CBZ.player.pos.z, exact: true });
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
  // Use the winning joint for bleeding and mobility as well as HP.
  // Older clients only send the head flag and contact coordinates.
  const shotZones = new Set(["neck","chest","abdomen","armL","armR","legL","legR"]);
  net.onEv("pvp", function (m) {
    if ((m.to!=null && m.to!==net.id) || !(m.dmg>0) || !Number.isFinite(m.dmg)) return;
    if (m.r && !m.melee) CBZ.endPeerRound?.(m.id,m.r,m.d);
    const beforeHP=CBZ.player.hp;
    const from = net.players.get(m.id);
    const who = from ? from.name : "another player";
    // Equipment or an inbound shot can arrive before the first rig is
    // built. A seated shooter also has a vehicle pose independent of feet.
    const remote = CBZ.netRemoteActor?.(m.id);
    const A = remote?.pos ? remote : null;
    const at = remote?.at || A?.pos;
    const o = m.o;
    const origin = at && Array.isArray(o) && o.length === 3 && o.every(Number.isFinite) &&
      Math.hypot(o[0]-at.x,o[1]-at.y,o[2]-at.z) < 12 ? {x:o[0],y:o[1],z:o[2]} : null;
    const fx = origin?.x ?? at?.x ?? CBZ.player.pos.x + 1;
    const fz = origin?.z ?? at?.z ?? CBZ.player.pos.z;
    net.woundFrom = m.id;                 // (he has drawn this hole already)
    try {
      if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(m.dmg, fx, fz, (m.melee ? "beaten down by " : "shot by ") + who, !!m.head, A, !!m.nl,
        m.melee ? undefined : { kind: "bullet", sheet: !!m.sh, origin, wkey: m.k, cal: m.c, zone: m.head ? "head" : shotZones.has(m.zone) ? m.zone : null, dist: Math.hypot(fx - CBZ.player.pos.x, fz - CBZ.player.pos.z), point: Array.isArray(m.p) && CBZ.playerChar ? net.offBody(CBZ.playerChar, m.p) : undefined });
    } finally { net.woundFrom = 0; }
    if (CBZ.player.hp!==beforeHP) sendHealth();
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

  net.onEv("away", function (m) { if (m.id === net.hostId) hostAway = !!m.on; });

  net.onEv("sheet", function (m) { if (CBZ.shieldNet) CBZ.shieldNet.hear(m); });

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
    // who it was: the round's own man, or his copy here, or at least his name
    const b = Array.isArray(m.by) ? m.by : null, name = b ? net.cleanName(b[0], 40) : "";
    let by = shot?.by || (b && b[2] > 0 && CBZ.netPuppetByNid ? CBZ.netPuppetByNid(b[2]) : null);
    if (by && by.pos && !shot && Math.hypot(by.pos.x - CBZ.player.pos.x, by.pos.z - CBZ.player.pos.z) > 60) by = null;
    // A ROUND STOPS AT MY WALLS. A phone that is host has no houses round a guest who is far off (core/citystream.js), and its police
    // shot through them; and who has just stepped behind a corner here still stands before it there. (A wall he leans on counts as his: city/los.js.)
    const P = CBZ.player, B = by && by.pos && !by.driving ? by.pos : null;
    if (B && P && P.pos && !P.driving && !P.dead && /gunned|shot|street/.test(m.reason || "gunned") && CBZ.clearLineOfFire && Math.hypot(B.x - P.pos.x, B.z - P.pos.z) > 3) {
      const y = (B.y || 0) + 1.4, mine = P.pos.y || 0;
      if (!CBZ.clearLineOfFire(B.x, y, B.z, P.pos.x, mine + 1.55, P.pos.z) && !CBZ.clearLineOfFire(B.x, y, B.z, P.pos.x, mine + 1, P.pos.z)) return;
    }
    if (by && by.pos) { net.hitBy = by; net.hitT = CBZ.now || 0; }      // (somebody to put your hands up to: city/wayout.js)
    if (by && name) { by._whoName = name; by._whoWhat = b[1] ? net.cleanName(b[1], 40) : ""; }
    if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(m.dmg, m.fx, m.fz, m.reason || "gunned down", false, by || name || null, !!m.nl, shot?.hit);
  });

  // ---- my own shots: seen and heard by the others (net/netseen.js "shots") ----
  net.onShot = function (origin, at, w, sight) { if (net.saysShot) net.saysShot(origin, at, w, sight); };

  // ---- hitscan target list (consumed by fpsmode.findActorHit) --------------
  const _targets = [], _aiTargets = [];
  net.targetList = function (seated) {
    _targets.length = 0;
    if (CBZ.netRemoteTargets) CBZ.netRemoteTargets(_targets, seated);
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
