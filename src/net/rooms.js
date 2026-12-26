/* ============================================================
   net/rooms.js — A ROOM IS SOMEBODY'S BROWSER TAB.

   THE BUG THIS FILE FIXES. games/warlord.html is deployed on GitHub Pages
   and its MULTIPLAYER button opened a WebSocket to `wss://<host>/ws`. Pages
   is a static file host: nothing has ever answered on that path, the error
   text told a phone user to run `node server/server.js`, and so nobody has
   ever played this game's multiplayer from the link it ships behind. The
   transport was not slow or flaky. It was absent.

   WHAT IS TRUE NOW. One of the players IS the server. The room owner's
   browser opens a PeerJS peer under a well-known id (`cbz-<CODE>`), every
   guest opens a WebRTC DataConnection to it, and this file runs — inside
   that tab — the exact room logic server/server.js runs in node:

       hello -> welcome (id, hostId, feat, server, players)
       name dedupe, pid reconnect dedupe, deny (full)
       join / leave broadcast
       host election = oldest joinedAt, re-elected on leave
       t:"state"  stamped with the sender id, broadcast, SHEDABLE
       t:"world"  refused from anyone who is not the elected sim host
       t:"ev"     reliable; `to`-wrapped point-to-point behind RESERVED_EV
       chat + /me /do /ooc /players /help /kick /announce

   Same verbs, same fields, same semantics — because src/net/net.js's
   handle() is not allowed to know which one it is talking to. The only
   thing a room cannot do is PERSIST (there is no disk in a tab), so `feat`
   is ["to"] and the wsave/csave/wload/cload verbs are dropped exactly where
   server.js writes them to disk.

   SIGNALLING, AND WHAT IT COSTS. PeerJS's public cloud broker (0.peerjs.com,
   no account) is used ONLY to exchange the two SDP blobs that open the
   DataChannel. After that the game traffic is peer-to-peer and the broker is
   out of the path — a room survives the broker going down; it just cannot
   admit new players. That is the whole reason this is not "a free server":
   there is no free server, there is a phone with a code on it.

   THE ROOM DIES WITH THE TAB. Not a bug and not fixable without a server:
   the relay IS that tab. Say it in the UI, do not pretend otherwise.

   ICE. PeerJS defaults to Google's public STUN, which is enough for the
   ordinary home/mobile NAT pair. Symmetric NAT on BOTH ends (some corporate
   and carrier-grade networks) needs a TURN relay, which nobody can give away
   for free — so the seam is `CBZ.iceServers` (set it in a page, or drop a
   `<meta name="cbz-ice" content='[...]'>` in the HTML) and MULTIPLAYER.md
   names the cases that fail without one.

   PLAIN NODE. Everything above the transport — makeRelay() — is pure: it
   takes connection objects with {send, close, buffered} and never touches
   the DOM, WebRTC or a timer. tools/test-rooms.mjs runs it against fake
   connections, so the room protocol is tested without a browser or an
   internet connection.
============================================================ */
(function (G) {
  "use strict";

  /* ------------------------------------------------------------------ CODES
     Four characters, and NOT base36: I/1 and O/0 are the two pairs a person
     reads aloud wrong, and a room code exists to be read aloud. 32^4 is a
     million rooms, which is far past what one signalling broker will ever
     hold at once, and a collision is not silent — PeerJS refuses a taken id
     and open() rolls again. */
  const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  function newCode() {
    let s = "";
    const buf = (G.crypto && G.crypto.getRandomValues)
      ? G.crypto.getRandomValues(new Uint8Array(4)) : null;
    for (let i = 0; i < 4; i++) {
      const n = buf ? buf[i] : Math.floor(Math.random() * 256);
      s += ALPHABET[n % ALPHABET.length];
    }
    return s;
  }
  /* A TYPED CODE IS A HUMAN'S CODE. Lowercase, spaces and dashes are
     corrected rather than refused — refusing "ab cd" because it is not
     "ABCD" is an interface being right at somebody. The four glyphs the
     alphabet leaves out (I 1 O 0) are dropped rather than substituted:
     neither member of either pair is ever in a real code, so there is no
     "did you mean" to make, and a silent substitution would turn a typo into
     a different valid code — which is how you join a stranger's room. */
  const OK = {};
  for (let i = 0; i < ALPHABET.length; i++) OK[ALPHABET[i]] = 1;
  function cleanCode(s) {
    const up = String(s == null ? "" : s).toUpperCase();
    let out = "";
    for (let i = 0; i < up.length && out.length < 4; i++) if (OK[up[i]]) out += up[i];
    return out;
  }

  /* ====================================================== THE ROOM PROTOCOL
     server/server.js:676-935, moved into a tab. Deliberately a near-literal
     port: this is the one file in the repo where "consistency with the
     existing code" IS the requirement, because net.js's handle() dispatches
     on these exact verbs and fields and cannot be allowed to notice which
     end it is attached to. Where a line differs from server.js it says so. */
  const FEAT = ["to"];                            // no "persist": a tab has no disk
  const RESERVED_EV = { to: 1, wsave: 1, csave: 1, wload: 1, cload: 1 };
  /* 256 KB, half server.js's 512 KB. A node socket buffers into process
     memory; an RTCDataChannel buffers into the browser's own send queue and
     starts dropping the whole channel far sooner, so the shed threshold has
     to sit lower than the one that kills the connection. */
  const BP_LIMIT = 256 * 1024;

  const sanitizeName = function (n) {
    return String(n == null ? "" : n).normalize("NFC").replace(/[^\p{L}\p{M}\p{N} _\-'.]/gu, "").replace(/(\p{M}{2})\p{M}+/gu, "$1").replace(/\s+/g, " ").trim().slice(0, 20) || "Stranger";
  };

  function makeRelay(opts) {
    opts = opts || {};
    const maxPlayers = opts.maxPlayers || 8;
    const info = {
      name: opts.name || "A ROOM", motd: opts.motd || "", tags: opts.tags || ["room"],
      maxPlayers: maxPlayers,
    };
    const players = new Map();      // id -> {id, name, role, pid, conn, admin, joinedAt}
    let nextId = 1;
    let hostId = null;
    let bpDropped = 0;

    function bpShedable(msg) {
      if (msg.t === "world" || msg.t === "state" || msg.t === "voice") return true;
      return msg.t === "ev" && msg.e === "to" && msg.d &&
        (msg.d.t === "world" || msg.d.t === "state");
    }
    function buffered(p) {
      try { return (p.conn.buffered && p.conn.buffered()) || 0; } catch (e) { return 0; }
    }
    function send(p, msg) {
      if (bpShedable(msg) && buffered(p) > BP_LIMIT) { bpDropped++; return; }
      try {
        if (msg.t === "world" && p.conn.sendWorld) p.conn.sendWorld(msg);
        else if (p.conn.sendObj) p.conn.sendObj(msg);
        else p.conn.send(JSON.stringify(msg));
      } catch (e) {}
    }
    // All backlogged guests share one deadline. Never put a combat event
    // or an ordered message on this timer.
    const batches = new Set();
    function flushBatches() {
      for (const flush of batches) flush();
      batches.clear();
    }
    function batch(flush, severe) {
      if (!batches.size) setTimeout(flushBatches, severe ? 33 : 9);
      batches.add(flush);
    }
    function broadcast(msg, exceptId, preStr) {
      let str = preStr || null;
      const shed = bpShedable(msg);
      players.forEach(function (p) {
        if (p.id === exceptId) return;
        if (shed && buffered(p) > BP_LIMIT) { bpDropped++; return; }
        try {
          if (msg.t === "world" && p.conn.sendWorld) p.conn.sendWorld(msg);
          else if (p.conn.sendObj) p.conn.sendObj(msg);
          else p.conn.send(str === null ? (str = JSON.stringify(msg)) : str,
            msg.t === "state" && players.size >= 6 ? batch : undefined);
        } catch (e) {}
      });
    }
    function near(a, b) { return !!a.at && !!b.at && Math.abs(a.at[0] - b.at[0]) < 60 && Math.abs(a.at[2] - b.at[2]) < 60; }
    function pickHost() {
      let oldest = null;
      players.forEach(function (p) { if (!oldest || p.joinedAt < oldest.joinedAt) oldest = p; });
      return oldest ? oldest.id : null;
    }
    function setHost(id) {
      if (hostId === id) return;
      hostId = id;
      if (id != null) broadcast({ t: "host", id: id });
    }
    function onLeave(p) {
      if (!players.has(p.id)) return;
      players.delete(p.id);
      broadcast({ t: "leave", id: p.id });
      if (hostId === p.id) setHost(pickHost());
      if (opts.onRoster) try { opts.onRoster(roster()); } catch (e) {}
    }
    function roster() {
      const out = [];
      players.forEach(function (p) {
        out.push({ id: p.id, name: p.name, role: p.role, host: p.id === hostId });
      });
      out.sort(function (a, b) { return a.id - b.id; });
      return out;
    }

    function handleCommand(p, text) {
      const parts = text.slice(1).split(" ");
      const cmd = (parts.shift() || "").toLowerCase();
      const arg = parts.join(" ").trim();
      switch (cmd) {
        case "me": case "do": case "ooc":
          if (arg) broadcast({ t: "chat", id: p.id, name: p.name, kind: cmd, text: arg });
          break;
        case "help":
          send(p, { t: "sys", text: "/me <action>, /do <scene>, /ooc <text>, /players" + (p.admin ? ", /kick <name>, /announce <text>" : "") });
          break;
        case "players": {
          const list = roster().map(function (q) { return q.name + (q.host ? " (host)" : ""); }).join(", ");
          send(p, { t: "sys", text: players.size + "/" + maxPlayers + ": " + list });
          break;
        }
        case "kick": {
          if (!p.admin) { send(p, { t: "sys", text: "The room owner only." }); break; }
          let target = null;
          players.forEach(function (q) { if (q.name.toLowerCase() === arg.toLowerCase()) target = q; });
          if (!target) { send(p, { t: "sys", text: 'No player named "' + arg + '".' }); break; }
          if (target.id === p.id) { send(p, { t: "sys", text: "That's you." }); break; }
          send(target, { t: "deny", reason: "Removed by the room owner." });
          try { target.conn.close(); } catch (e) {}
          onLeave(target);
          break;
        }
        case "announce":
          if (!p.admin) { send(p, { t: "sys", text: "The room owner only." }); break; }
          if (arg) broadcast({ t: "sys", text: "[ROOM] " + arg });
          break;
        default:
          send(p, { t: "sys", text: "Unknown command /" + cmd + ". Try /help." });
      }
    }

    /* join(conn) -> {message(str), gone()}. conn is {send(str), close(),
       buffered()}; it may be a DataConnection wrapper or a loopback into the
       owner's own client. The relay never learns which. */
    function join(conn) {
      let p = null;
      let saidHello = false;
      let dead = false;

      function message(str) {
        if (dead) return;
        let m;
        try { m = JSON.parse(str); } catch (e) { return; }
        if (!m || typeof m.t !== "string") return;
        handleMsg(m, str.length, str);
      }

      function messageObj(obj) {
        if (dead || !obj || typeof obj.t !== "string") return;
        const m = Object.assign({}, obj);
        if (m.t === "ev" && m.e === "to" && m.d && typeof m.d === "object") m.d = Object.assign({}, m.d);
        handleMsg(m, -1, null);
      }

      function handleMsg(m, rawLen, rawStr) {

        if (!saidHello) {
          if (m.t !== "hello") { try { conn.close(); } catch (e) {} return; }
          saidHello = true;
          if (players.size >= maxPlayers) {
            try { conn.send(JSON.stringify({ t: "deny", reason: "This room is full." })); } catch (e) {}
            try { conn.close(); } catch (e) {}
            return;
          }
          // (the first one's world is the room's)
          if (!players.size) info.at = m.at || "";
          else if (info.at && m.at && m.at !== info.at) {
            try { conn.send(JSON.stringify({ t: "deny", reason: "They are in " + info.at + ". Open that game to meet them." })); } catch (e) {}
            try { conn.close(); } catch (e) {}
            return;
          }
          const role = typeof m.role === "string" ? m.role.slice(0, 16) : "civ";
          const pid = (typeof m.pid === "string" && m.pid) ? m.pid.slice(0, 64) : null;
          /* RECONNECT DEDUPE, same reason as server.js: a phone whose radio
             blipped comes back with the same stable pid before WebRTC has
             finished noticing the old DataChannel is gone. Without this the
             ghost keeps its seat, keeps its name, and — if it was the sim
             host — the island stays frozen behind a dead tab. */
          if (pid) {
            const stale = [];
            players.forEach(function (q) { if (q.pid === pid && q.conn !== conn) stale.push(q); });
            for (const q of stale) { try { q.conn.close(); } catch (e) {} onLeave(q); }
          }
          let name = sanitizeName(m.name);
          let taken = true;
          while (taken) {
            taken = false;
            players.forEach(function (q) { if (q.name === name) taken = true; });
            if (taken) name += "_";
          }
          p = { id: nextId++, name: name, role: role, pid: pid, conn: conn, admin: false, joinedAt: Date.now() };
          // Only bounded numeric choices belong in the roster. Never relay
          // arbitrary makeCharacter options from an untrusted join.
          if (Array.isArray(m.look) && m.look.length === 9 && m.look.every(v => Number.isInteger(v) && v >= 0 && v <= 255)) p.look = m.look.slice();
          if (Array.isArray(m.body) && m.body.length === 2 && m.body.every(v => Number.isInteger(v) && v >= 0 && v <= 20)) p.body = m.body.slice();
          players.set(p.id, p);
          if (hostId == null) hostId = p.id;
          if (p.id === hostId) p.admin = true;
          const others = [];
          players.forEach(function (q) { if (q.id !== p.id) others.push({ id: q.id, name: q.name, role: q.role, look: q.look, body: q.body }); });
          send(p, {
            t: "welcome", id: p.id, hostId: hostId, feat: FEAT, direct: !!opts.direct, stateBytes: conn.stateBytes || undefined, eventBytes: conn.eventBytes || undefined, rideBytes: conn.rideBytes || undefined, stateGroup: conn.stateGroup || undefined,
            server: {
              name: info.name, motd: info.motd, tags: info.tags,
              maxPlayers: maxPlayers, feat: FEAT,
            },
            players: others,
          });
          broadcast({ t: "join", id: p.id, name: p.name, role: p.role, look: p.look, body: p.body }, p.id);
          if (opts.onRoster) try { opts.onRoster(roster()); } catch (e) {}
          return;
        }
        if (!p) return;

        switch (m.t) {
          case "link": {
            if (!opts.direct || p.id === hostId) break;
            if (typeof m.on === "boolean") {
              if (!!p.direct === m.on) break;
              p.direct = m.on;
              players.forEach(function (q) {
                if (q === p || !q.direct) return;
                send(q, { t: "link", id: p.id, start: m.on, stop: !m.on });
                if (m.on) send(p, { t: "link", id: q.id, start: true });
              });
            } else if (p.direct && m.body && (rawLen >= 0 ? rawLen : JSON.stringify(m).length) <= 16384) {
              const q = players.get(m.to);
              if (q && q !== p && q.direct) send(q, { t: "link", id: p.id, body: m.body });
            }
            break;
          }
          /* A WORD goes to those within earshot (net/netvoice.js), and to nobody whose line is behind. */
          case "voice":
            if (typeof m.b !== "string" || m.b.length > 600) break;
            m.id = p.id;
            players.forEach(function (q) { if (q !== p && near(p, q)) send(q, m); });
            break;
          case "state":
            m.id = p.id;
            if (Array.isArray(m.p)) p.at = m.p;
            broadcast(m, p.id);
            break;
          case "world":
            if (p.id === hostId) broadcast(m, p.id, rawStr);
            break;
          case "ev":
            if (m.e === "to") {
              const tgt = players.get(m.id), d = m.d;
              const okT = d && typeof d === "object" &&
                (d.t === "ev" ? !RESERVED_EV[d.e] : (d.t === "world" && p.id === hostId));
              if (tgt && okT) { d.id = p.id; send(tgt, d); }
              break;
            }
            /* THE PERSISTENCE VERBS HAVE NOWHERE TO GO. server.js writes
               wsave/csave to server/worlds/*.json and answers wload/cload off
               it. A tab has no disk, so they are dropped here rather than
               relayed — relaying them would put one player's save in another
               player's world, which is worse than not saving. */
            if (m.e === "wsave" || m.e === "csave" || m.e === "wload" || m.e === "cload") break;
            m.id = p.id;
            if (m.to != null) {
              const target = players.get(m.to);
              if (target) send(target, m);
            } else broadcast(m, p.id);
            break;
          case "chat": {
            const text = String(m.text || "").slice(0, 300).trim();
            if (!text) break;
            if (text[0] === "/") { handleCommand(p, text); break; }
            broadcast({ t: "chat", id: p.id, name: p.name, kind: m.kind || "say", text: text });
            break;
          }
          default: break;
        }
      }

      function gone() {
        if (dead) return;
        dead = true;
        if (p) onLeave(p);
      }

      return { message: message, messageObj: messageObj, gone: gone };
    }

    return {
      join: join,
      roster: roster,
      count: function () { return players.size; },
      hostId: function () { return hostId; },
      dropped: function () { return bpDropped; },
      // Keep the historical world cadence for mixed rooms and busy links.
      compactRoom: function () {
        if (players.size < 2) return false;
        for (const p of players.values()) if (p.id !== hostId && !(p.conn.compactReady && p.conn.compactReady())) return false;
        return true;
      },
      closeAll: function (reason) {
        players.forEach(function (p) {
          try { p.conn.send(JSON.stringify({ t: "deny", reason: reason || "The room closed." })); } catch (e) {}
          try { p.conn.close(); } catch (e) {}
        });
        players.clear();
        hostId = null;
      },
    };
  }

  /* ================================================================ ICE
     One place, three sources, in the order a page can override them. */
  function iceServers() {
    try { if (G.CBZ && Array.isArray(G.CBZ.iceServers) && G.CBZ.iceServers.length) return G.CBZ.iceServers; } catch (e) {}
    try {
      const meta = G.document && G.document.querySelector('meta[name="cbz-ice"]');
      if (meta && meta.content) {
        const a = JSON.parse(meta.content);
        if (Array.isArray(a) && a.length) return a;
      }
    } catch (e) {}
    return null;                                  // PeerJS's own default STUN
  }
  function peerOpts() {
    const ice = iceServers();
    /* PeerJS merges `config` shallowly over its default, so handing it an
       iceServers array replaces the default STUN list entirely — which is
       what you want when you are paying for TURN and do not want a race
       against a public STUN server that may be down. */
    const o = ice ? { config: { iceServers: ice, sdpSemantics: "unified-plan" } } : {};
    // CBZ.peerServer = {host, port, path, secure}: a broker of one's own instead of PeerJS's public one
    return Object.assign(o, G.CBZ && G.CBZ.peerServer || {});
  }

  /* ============================================================ LOADING PEERJS
     Resolved off THIS file's own URL, because the two pages that use it sit
     at different depths (/games/warlord.html and /index.html) and a root-
     relative path would be wrong for one of them and for every checkout
     served from a subdirectory — which is exactly what GitHub Pages is. */
  const SELF = (function () {
    try {
      if (G.document && G.document.currentScript && G.document.currentScript.src) return G.document.currentScript.src;
    } catch (e) {}
    return "";
  })();
  const VENDOR = SELF ? new URL("../../assets/vendor/peerjs.min.js", SELF).href : "assets/vendor/peerjs.min.js";
  let peerLoading = null;
  function loadPeerJS() {
    if (G.Peer) return Promise.resolve(G.Peer);
    if (peerLoading) return peerLoading;
    peerLoading = new Promise(function (res, rej) {
      if (!G.document) return rej(new Error("no document"));
      const s = G.document.createElement("script");
      s.src = VENDOR;
      s.async = false;
      s.onload = function () { G.Peer ? res(G.Peer) : rej(new Error("peerjs loaded but defined no Peer")); };
      s.onerror = function () { peerLoading = null; rej(new Error("could not load " + VENDOR)); };
      G.document.head.appendChild(s);
    });
    return peerLoading;
  }

  /* ====================================================== THE SOCKET SHAPE
     net.js drives a WebSocket through exactly seven members. This is those
     seven and nothing else, so net.js's handle() and every caller downstream
     of it cannot tell a room from a relay. */
  function makeSocket() {
    const sock = {
      readyState: 0,                 // 0 CONNECTING, 1 OPEN, 3 CLOSED
      bufferedAmount: 0,
      reason: "",                    // the TRUE sentence, for net.js's onError
      code: "",                      // the room code, once it is known
      room: true,
      onopen: null, onmessage: null, onclose: null, onerror: null,
      send: function () {},
      close: function () {},
    };
    sock._up = function () {
      if (sock.readyState !== 0) return;
      sock.readyState = 1;
      if (sock.onopen) try { sock.onopen(); } catch (e) { console.error("[rooms]", e); }
    };
    sock._in = function (data) {
      if (sock.readyState === 3) return;
      const str = typeof data === "string" ? data : (function () {
        try { return JSON.stringify(data); } catch (e) { return null; } })();
      if (str == null) return;
      if (sock.onmessage) try { sock.onmessage({ data: str }); } catch (e) { console.error("[rooms]", e); }
    };
    sock._inObj = function (m) {
      if (sock.readyState === 3 || !m || !m.t) return;
      if (sock.onmsgobj) try { sock.onmsgobj(m); } catch (e) { console.error("[rooms]", e); }
      else if (sock.onmessage) {
        try { sock.onmessage({ data: JSON.stringify(m) }); } catch (e) { console.error("[rooms]", e); }
      }
    };
    sock._fail = function (why) {
      sock.reason = why || sock.reason || "The room could not be reached.";
      if (sock.onerror) try { sock.onerror({ message: sock.reason }); } catch (e) {}
      sock._down();
    };
    sock._down = function () {
      if (sock.readyState === 3) return;
      if (sock.links) sock.links.clear();
      sock.readyState = 3;
      if (sock.onclose) try { sock.onclose(); } catch (e) {}
    };
    return sock;
  }

  /* A PeerJS DataConnection, in the shape makeRelay() takes.
     bufferedAmount: the RTCDataChannel's own byte count is the real number
     and it is what the shed threshold is written against. PeerJS's
     `bufferSize` is a COUNT OF QUEUED MESSAGES in its own pre-channel queue,
     so when the channel is not up yet it is scaled by a nominal frame size
     rather than compared to a byte limit — a count of 3 is not 3 bytes. */
  function connBytes(c) {
    try {
      if (c.dataChannel && typeof c.dataChannel.bufferedAmount === "number") return c.dataChannel.bufferedAmount;
    } catch (e) {}
    return (c.bufferSize || 0) * 600;
  }
  /* ============================================================ TWO LINES
     One line that loses nothing and keeps the order (firm) holds everything back
     behind a lost packet until it has been sent again: a third of a second on
     which nobody moves and no shot arrives. So there is a second beside it that
     loses what is lost and waits for nothing (quick).
       places, voice     by the quick one alone: the next is there at once
       shots and blows   by both, whichever comes first counts ("!number|" before it)
       all the rest      by the firm one
     The quick one is used from the moment the other end has been heard on it: an
     older game never answers, and everything goes the old way. Both ends of every
     kind of room have one of these; nothing above knows of it.
       pair(firm, quick, take) -> {send(str), firm(str), quick(str), stop()}      */
  const loose = function (s) {
    if (s.length < 13 || s.charCodeAt(0) !== 123 || s.charCodeAt(2) !== 116) return false;
    const c = s.charCodeAt(6);
    return (c === 115 && s.startsWith('{"t":"state"')) ||
           (c === 119 && s.startsWith('{"t":"world"')) ||
           (c === 118 && s.startsWith('{"t":"voice"'));
  };
  // The single player tracer can overtake other reliable messages. Keep
  // the delayed extra copy for damage. NPC volleys stay on the ordered line.
  function priority(s, small) {
    if (s.length >= 900 || !/"t":"ev"/.test(s)) return 0;
    if (/"e":"(pvp|hit|shot|blast|boom|drop)"/.test(s)) return 2;
    if (small && /"e":"nhurt"/.test(s)) return 2;
    // Cannon rounds are already a stream. Race both channels without
    // retransmitting the whole burst a third time.
    if (small && /"e":"airgun"/.test(s)) return 3;
    return /"e":"shots"/.test(s) && /"flash":1\b/.test(s) ? 1 : 0;
  }
  // A hit and its tracer are sent on both channels, with a third copy
  // for loss, so repeated JSON keys cost bandwidth three times. Preserve
  // every coordinate and optional field. JSON.stringify escapes all raw
  // control characters. LF/CR stay out of the table for the pair delimiter.
  const fields = [
    '"t":"ev"', '"e":"shots","flash":1,"l":[[0,', '"e":"pvp","to":',
    '"e":"hit","to":', '"e":"nhurt","to":', ']],"h":[]', ',"dmg":',
    ',"head":', ',"nl":', ',"k":', ',"c":', ',"p":[', ',"o":[', ',"id":',
    ',"race":', ',"shot":', ',"fx":', ',"fz":', ',"reason":', ',"nid":',
    ',"to":', ',"seq":', ',"normal":', ',"dir":', ',"at":', ',"heavy":',
    ',"melee":', ',"w":', ',"v":'
  ];
  const tokens = Object.create(null), expansions = [];
  fields.forEach(function (field, i) {
    const code = i + 1 + (i >= 9 ? 1 : 0) + (i >= 11 ? 1 : 0);
    tokens[field] = String.fromCharCode(code);
    expansions[code] = field;
  });
  const fieldPattern = new RegExp(fields.join("|").replace(/\[/g, "\\["), "g");
  const tokenPattern = /[\x01-\x09\x0b\x0c\x0e-\x1f]/g;
  function packEvent(s) {
    if (s.length >= 900 || /[\x00-\x1f]/.test(s)) return s;
    const short = s.replace(fieldPattern, field => tokens[field]);
    return short.length < s.length - 1 ? "~" + short : s;
  }
  function unpackEvent(s) {
    if (s.length > 900) return null;
    const full = s.slice(1).replace(tokenPattern, code => expansions[code.charCodeAt(0)]);
    return full.length < 900 && full.startsWith("{") ? full : null;
  }
  function pair(firm, quick, take, canPack, congested) {
    let heard = false, n = 0, tries = 0, stopped = false; const got = new Set(), order = [];
    const hello = function () { if (tries++ < 40) quick(heard ? "ok" : "hi"); if (heard || tries >= 40) { clearInterval(timer); } };
    const timer = setInterval(hello, 250); hello();
    // Old games treat the prefix as an opaque ID. Only pack after seeing
    // the peer advertise support in metadata or one of its own event IDs.
    let packs = false, pending = null, through = 0;
    // A delayed ordered copy can arrive thousands of shots after quick.
    // Keep only IDs ahead of a gap. If the two lines diverge
    // by an entire window, wait for firm rather than evicting live IDs.
    const ahead = new Set();
    const one = function (s, ordered) {
      if (s.charCodeAt(0) !== 33) return take(s);                       // "!"
      const i = s.indexOf("|");
      if (i < 2 || i > 18) return;
      const k = s.slice(1, i), id = k[0] === "p" ? Number(k.slice(1)) : 0;
      let body = s.slice(i + 1);
      if (body[0] === "~") {
        // A quick packet can beat welcome. Local support is enough to
        // decode it, but sending still requires the peer's acknowledgement.
        if (!canPack || !(body = unpackEvent(body))) return;
      }
      if (id > 0 && Number.isSafeInteger(id)) {
        packs = true;
        if (id <= through || ahead.has(id)) return;
        if (id - through > 4096) {
          if (!ordered) return;
          // A failed send can leave a permanent gap. Firm is ordered,
          // except that a tracer can follow its hit in the same message.
          through = id - 2;
          for (const n of ahead) if (n <= through) ahead.delete(n);
        }
        ahead.add(id);
        while (ahead.delete(through + 1)) through++;
      } else {
        // Pre-packing peers use opaque IDs.
        if (got.has(k)) return;
        got.add(k); order.push(k); if (order.length > 400) got.delete(order.shift());
      }
      take(body);
    };
    const once = function (s, ordered) {
      // A literal newline cannot occur inside JSON.stringify output.
      const split = s[0] === "!" ? s.indexOf("\n!") : -1;
      if (split < 0) return one(s, ordered);
      one(s.slice(0, split), ordered);
      one(s.slice(split + 1), ordered);
    };
    const retry = function (s) {
      if (G.CBZ && G.CBZ.netTwice === false) return;
      setTimeout(function () { if (!stopped) quick(s); }, 18);
    };
    const flush = function () {
      if (!pending) return;
      const s = pending; pending = null;
      // Only an unpaired flash takes this path. On a saturated uplink
      // spare its third copy. All damage still gets the delayed retry.
      quick(s);
      if (!congested || !congested()) retry(s);
      firm(s);
    };
    return {
      send: function (s, batch) {
        if (!heard || (G.CBZ && G.CBZ.netQuick === false)) return firm(s);
        // Never fall back loose snapshots onto ordered firm when quick is open
        // but congested ("drop" is truthy); only fall back when quick returns false.
        if (loose(s)) { if (!quick(s, batch)) firm(s); return; }
        const small = canPack && canPack() && G.CBZ?.net?.tune?.eventBytes !== false;
        const action = priority(s, small);
        if (action) {
          const join = pending && action === 2 && /"e":"(pvp|hit)"/.test(s);
          s = "!p" + (++n) + "|" + (small ? packEvent(s) : s);
          if (join && s.length + pending.length < 900) {
            s += "\n" + pending; pending = null;
          } else if (pending) flush();
          if (action === 1 && (small || packs) && G.CBZ?.net?.tune?.pack !== false) {
            // The ray resolves synchronously after its tracer. A miss waits
            // only for this stack to unwind. Never hold the damage itself.
            pending = s; Promise.resolve().then(flush); return;
          }
          quick(s);
          if (action !== 3) retry(s);
        }
        firm(s);
      },
      firm: function (s) { once(s, true); },
      quick: function (s) { if (!heard) { heard = true; quick("ok"); } if (s === "hi") quick("ok"); else if (s !== "ok") once(s); },
      stop: function () { stopped = true; pending = null; clearInterval(timer); },
      two: function () { return heard; },
    };
  }
  // World rows are mostly decimal numbers. Two common characters per byte,
  // with 15 followed by two nibbles for other ASCII. Each packet stands alone.
  const digits = "0123456789.,-[]";
  const codes = new Uint8Array(128).fill(15);
  const digitCodes = new Uint8Array(digits.length);
  for (let i = 0; i < digits.length; i++) {
    const cc = digits.charCodeAt(i);
    codes[cc] = i;
    digitCodes[i] = cc;
  }
  const _packBuf = new Uint8Array(60000);
  function packWorld(s) {
    if (s.length < 512 || s.length > 60000 || !s.startsWith('{"t":"world"')) return null;
    const bytes = _packBuf;
    bytes[0] = 1; bytes[1] = s.length >> 8; bytes[2] = s.length;
    const limit = s.length * 2;
    let j = 6;
    for (let i = 0; i < s.length; i++) {
      const c = s.charCodeAt(i);
      if (c >= 128) return null;
      const k = codes[c];
      if (j & 1) bytes[j >> 1] |= k; else bytes[j >> 1] = k << 4;
      j++;
      if (k === 15) {
        if (j + 2 >= limit) return null;
        const hi = c >> 4, lo = c & 15;
        if (j & 1) bytes[j >> 1] |= hi; else bytes[j >> 1] = hi << 4;
        j++;
        if (j & 1) bytes[j >> 1] |= lo; else bytes[j >> 1] = lo << 4;
        j++;
      }
    }
    return j < limit - 2 ? bytes.subarray(0, (j + 1) >> 1) : null;
  }
  const worldDecoder = typeof TextDecoder === "function" && new TextDecoder();
  const _unpackChars = new Uint8Array(60000);
  function unpackWorld(bytes) {
    if (!worldDecoder || bytes[0] !== 1 || bytes.length < 259 || bytes.length > 60000) return null;
    const size = bytes[1] * 256 + bytes[2];
    if (size > 60000 || size < 512 || size > (bytes.length - 3) * 2) return null;
    const maxNib = bytes.length * 2;
    let j = 6;
    for (let i = 0; i < size; i++) {
      let b = bytes[j >> 1];
      const k = (j++ & 1) ? (b & 15) : (b >> 4);
      let ch;
      if (k < 15) {
        ch = digitCodes[k];
      } else {
        b = bytes[j >> 1];
        const hi = (j++ & 1) ? (b & 15) : (b >> 4);
        b = bytes[j >> 1];
        const lo = (j++ & 1) ? (b & 15) : (b >> 4);
        ch = hi * 16 + lo;
      }
      if (ch > 127 || j > maxNib) return null;
      _unpackChars[i] = ch;
    }
    if (((j + 1) >> 1) !== bytes.length) return null;
    const s = worldDecoder.decode(_unpackChars.subarray(0, size));
    return s.startsWith('{"t":"world"') ? s : null;
  }

  // Reliable appearance bursts share the same uplink as player actions.
  // Give each packet its own 16 KiB LZ window seeded with common keys so
  // even one new pedestrian is cheap. Keep PeerJS's string transport:
  // ASCII JSON has no raw controls, so 0..31 can introduce a backreference.
  // The seed and token layout are versioned together by metaBytes.
  const META_PREFIX = '{"t":"ev","e":"meta","peds":[';
  const META_SEED = META_PREFIX + '{"l":{"l":{"legs":,"torso":,"collar":,"arms":,"skin":,"hair":,"shoes":,' +
    '"shortSleeve":true,"build":"m","hairStyle":"short","beard":"stubble"},"s":,"f":0},"i":,"nm":"",' +
    '"o":,"s":,"c":0,"sw":0}],"cars":[{"i":,"m":"","p":}],"gone":[],"id":1}';
  const META_MAX = 262144;
  const metaTable = new Int32Array(4096);
  function packMeta(s) {
    if (!s.startsWith(META_PREFIX) || s.length > META_MAX || /[^\x20-\x7e]/.test(s)) return null;
    const input = META_SEED + s;
    let out = "#" + String.fromCharCode(s.length >>> 14, (s.length >>> 7) & 127, s.length & 127);
    let start = META_SEED.length;
    metaTable.fill(-1);
    for (let i=0; i+3<input.length; i++) {
      const word = input.charCodeAt(i) | input.charCodeAt(i+1)<<8 | input.charCodeAt(i+2)<<16 | input.charCodeAt(i+3)<<24;
      const h = Math.imul(word, 0x9e3779b1) >>> 20, prev = metaTable[h], dist = i-prev;
      metaTable[h] = i;
      if (i < start || prev < 0 || dist > 16383) continue;
      const limit = Math.min(162,input.length-i);
      let n = 0;
      while (n < limit && input.charCodeAt(prev+n) === input.charCodeAt(i+n)) n++;
      if (n < 4) continue;
      out += input.slice(start,i);
      out += n < 35 ? String.fromCharCode(n-3, dist>>>7, dist&127)
                    : String.fromCharCode(0, n-35, dist>>>7, dist&127);
      start = i+n;
    }
    out += input.slice(start);
    return out.length < s.length ? out : null;
  }
  function unpackMeta(s) {
    if (!worldDecoder || s[0]!=="#" || s.length < 5 || s.length > META_MAX || /[^\x00-\x7f]/.test(s)) return null;
    const size = s.charCodeAt(1)<<14 | s.charCodeAt(2)<<7 | s.charCodeAt(3);
    if (size < s.length || size > META_MAX || size > (s.length-4)*41) return null;
    const bytes = new Uint8Array(META_SEED.length + size);
    let p = 0;
    for (;p<META_SEED.length;p++) bytes[p]=META_SEED.charCodeAt(p);
    for (let i=4; i<s.length;) {
      const c = s.charCodeAt(i++);
      if (c>=32) { bytes[p++]=c; continue; }
      const n = c ? c+3 : s.charCodeAt(i++)+35;
      if (i+2>s.length || p+n>bytes.length) return null;
      const dist = s.charCodeAt(i++)<<7 | s.charCodeAt(i++);
      if (!dist || dist>p) return null;
      for (let j=0;j<n;j++,p++) bytes[p]=bytes[p-dist];
    }
    if (p!==bytes.length) return null;
    const out = worldDecoder.decode(bytes.subarray(META_SEED.length));
    return out.startsWith(META_PREFIX) ? out : null;
  }

  // The city sends three lists of grid-aligned rows. A mask names the
  // columns that changed since the preceding row IN THIS SAME LIST, and
  // a signed varint carries each difference. No packet depends on an ACK,
  // a previous frame, or delivery order. Unrecognized shapes stay on v1.
  const WORLD_KEYS = new Set(["t","n","pd","cp","cr","w","sky","day","id"]);
  const ROW_LIMIT = 4096;
  function packRows(m) {
    if (!m || m.t !== "world" || !Array.isArray(m.pd) || !Array.isArray(m.cp) || !Array.isArray(m.cr) ||
        m.pd.length + m.cp.length + m.cr.length > ROW_LIMIT ||
        !Number.isInteger(m.n) || m.n < 0 || m.n > 0xffffffff) return null;
    for (const k in m) if (!WORLD_KEYS.has(k)) return null;
    const bytes = _packBuf;
    let at = 2;
    function put(v) {
      let z = (v << 1) ^ (v >> 31);
      while (z >= 128) { bytes[at++] = z | 128; z >>>= 7; }
      bytes[at++] = z;
    }
    bytes[0] = 0; // 1 is packed JSON and 2..50 are on-foot samples.
    bytes[1] = 0;
    for (let i=0; i<4; i++) bytes[at++] = m.n >>> (i*8);
    function field(v, scale, bit) {
      if (v === undefined) return true;
      if (!fits(v, scale, 1 << 26)) return false;
      bytes[1] |= bit; put(Math.round(v * scale)); return true;
    }
    if (!field(m.w,1,1) || !field(m.sky,100,2) || !field(m.day,100000,4) || !field(m.id,1,8)) return null;
    function rows(list, car) {
      const len = car ? 5 : 7;
      let id=0, x=0, z=0, h=0, s=0, flags=0, hp=100, y=0;
      put(list.length);
      for (const r of list) {
        if (at > bytes.length - 36 || !Array.isArray(r) || (r.length !== len && r.length !== len+1)) return false;
        const ni=r[0], nx=Math.round(r[1]*10), nz=Math.round(r[2]*10), nh=Math.round(r[3]*100), ns=Math.round(r[4]*10);
        const nf=car?0:r[5], np=car?100:r[6], ny=r.length===len?0:Math.round(r[len]*20);
        if (!Number.isInteger(ni) || ni<0 || ni>0xffffff || nx/10!==r[1] || nz/10!==r[2] ||
            nh/100!==r[3] || ns/10!==r[4] || !Number.isInteger(nf) || !Number.isInteger(np) ||
            (r.length>len && (!ny || ny/20!==r[len])) ||
            Math.max(Math.abs(nx),Math.abs(nz),Math.abs(nh),Math.abs(ns),Math.abs(nf),Math.abs(np),Math.abs(ny))>0xffffff) return false;
        let mask=0;
        const tag=at++;
        if (ni!==id+1) { mask|=1; put(ni-id); }
        if (nx!==x) { mask|=2; put(nx-x); }
        if (nz!==z) { mask|=4; put(nz-z); }
        if (nh!==h) { mask|=8; put(nh-h); }
        if (ns!==s) { mask|=16; put(ns-s); }
        if (nf!==flags) { mask|=32; put(nf-flags); }
        if (np!==hp) { mask|=64; put(np-hp); }
        if (ny!==y) { mask|=128; put(ny-y); }
        bytes[tag]=mask;
        id=ni; x=nx; z=nz; h=nh; s=ns; flags=nf; hp=np; y=ny;
      }
      return true;
    }
    return rows(m.pd,false) && rows(m.cp,false) && rows(m.cr,true) ? bytes.subarray(0,at) : null;
  }
  function unpackRows(bytes) {
    if (bytes[0]!==0 || bytes.length<9 || bytes.length>60000 || bytes[1]>15) return null;
    let at=6, left=ROW_LIMIT;
    function get() {
      let v=0;
      for (let shift=0;shift<=21;shift+=7) {
        const b=bytes[at++];
        v|=(b&127)<<shift;
        if (b<128) return (v>>>1)^-(v&1);
      }
      at=bytes.length+1;
      return 0;
    }
    const m={t:"world", n:(bytes[2]|bytes[3]<<8|bytes[4]<<16|bytes[5]<<24)>>>0};
    if (bytes[1]&1) m.w=get();
    if (bytes[1]&2) m.sky=get()/100;
    if (bytes[1]&4) m.day=get()/100000;
    if (bytes[1]&8) m.id=get();
    function rows(car) {
      const n=get();
      if (n<0 || n>left || at+n>bytes.length) return null;
      left-=n;
      const list=new Array(n);
      let id=0, x=0, z=0, h=0, s=0, flags=0, hp=100, y=0;
      for(let j=0;j<n;j++) {
        const k=bytes[at++];
        if (car && (k&96)) return null;
        id+= k&1 ? get() : 1;
        if (k&2) x+=get();
        if (k&4) z+=get();
        if (k&8) h+=get();
        if (k&16) s+=get();
        if (k&32) flags+=get();
        if (k&64) hp+=get();
        if (k&128) y+=get();
        if (at>bytes.length || id<0 || id>0xffffff ||
            Math.max(Math.abs(x),Math.abs(z),Math.abs(h),Math.abs(s),Math.abs(flags),Math.abs(hp),Math.abs(y))>0xffffff) return null;
        const r = car ? [id,x/10,z/10,h/100,s/10] : [id,x/10,z/10,h/100,s/10,flags,hp];
        if (y) r.push(y/20);
        list[j]=r;
      }
      return list;
    }
    m.pd=rows(false); m.cp=rows(false); m.cr=rows(true);
    return m.pd && m.cp && m.cr && at===bytes.length ? m : null;
  }

  // One independent, exact player sample. Positions and heading already
  // travel in hundredths, speed in tenths. Keep the original JSON whenever
  // the author adds a field or exceeds the negotiated format.
  const FLAGS = ["cr", "dead", "aim", "ld", "q"];
  const STATE_KEYS = new Set(["t", "p", "h", "s", "hp", "w", "n", "id"].concat(FLAGS));
  function fits(v, scale, limit) {
    if (typeof v !== "number") return false;
    const i = Math.round(v * scale);
    return i >= -limit && i < limit && i / scale === v;
  }
  // The high bits of the flags byte carry the optional vehicle type.
  // Include the model and paint every time so losses, a repaint or a seat
  // change cannot leave somebody driving the previous vehicle.
  const CAR_KEYS = new Set([...STATE_KEYS, "car", "cm", "cp"]);
  const FLY_KEYS = new Set([...STATE_KEYS, "fly"]);
  const CAR = 32, RAISED = 64, PLANE = 96, SHARED = 128;
  const fixedSize = [0, 20, 24, 24];
  const planeName = /^[a-zA-Z0-9_-]{1,64}$/;
  function modelName(m) {
    if (m && typeof m === "object" && !Array.isArray(m)) {
      for (const k in m) if (m[k] !== null && typeof m[k] === "object") return null;
      m = m.name;
    }
    return m === 0 || (typeof m === "string" && m.length <= 96) ? m : null;
  }
  function packState(s, rides) {
    if (s.length > (rides ? 1024 : 256) || !s.startsWith('{"t":"state"')) return null;
    let a; try { a = JSON.parse(s); } catch (_) { return null; }
    if (!Array.isArray(a.p) || a.p.length !== 3 || !a.p.every(v => fits(v,100,2147483648)) ||
        !fits(a.h,100,32768) || !fits(a.s,10,32768) || !fits(a.hp,1,65536) || a.hp < 0 ||
        !fits(a.n,1,4294967296) || a.n < 0 ||
        ("id" in a && (!fits(a.id,1,65536) || a.id < 1)) ||
        (a.w !== 0 && (typeof a.w !== "string" || !/^[a-zA-Z0-9_-]{1,48}$/.test(a.w)))) return null;
    let kind = 0, label = "", keys = STATE_KEYS;
    if (rides && Array.isArray(a.car)) {
      const c = a.car, name = modelName(a.cm);
      if (name === null || c[0] !== name || (c.length !== 5 && c.length !== 6) ||
          !fits(a.cp,1,16777216) || a.cp < 0 || !fits(c[1],100,2147483648) ||
          !fits(c[2],100,2147483648) || !fits(c[3],100,2147483648) ||
          !fits(c[4],10,32768) || (c.length === 6 && !fits(c[5],100,2147483648))) return null;
      keys = CAR_KEYS; kind = c.length === 5 ? CAR : RAISED;
      label = JSON.stringify(a.cm);
      if (label.length > 768 || /[^\x20-\x7e]/.test(label)) return null;
    } else if (rides && Array.isArray(a.fly)) {
      const f = a.fly;
      if (f.length !== 9 || typeof f[0] !== "string" || !planeName.test(f[0]) ||
          !fits(f[8],1,32768)) return null;
      for (let i = 1; i <= 3; i++) if (!fits(f[i],100,2147483648)) return null;
      for (let i = 4; i <= 7; i++) if (!fits(f[i],1000,32768)) return null;
      keys = FLY_KEYS; kind = PLANE; label = f[0];
    }
    for (const key in a) if (!keys.has(key)) return null;
    let flags = kind;
    for (let i = 0; i < FLAGS.length; i++) {
      if (!(FLAGS[i] in a)) continue;
      if (a[FLAGS[i]] !== 1) return null;
      flags |= 1 << i;
    }
    const at = 26 + (a.w ? a.w.length : 0);
    // A driver generally shares x/z/heading with the car, a pilot shares
    // xyz with the plane. Elide only values identical in this same packet.
    const r = kind === PLANE ? a.fly : a.car;
    if (kind && r[1] === a.p[0] && (kind === PLANE ?
        r[2] === a.p[1] && r[3] === a.p[2] : r[2] === a.p[2] && r[3] === a.h)) flags |= SHARED;
    const base = flags & SHARED ? at - 12 : at;
    const end = base + fixedSize[kind >> 5];
    const bytes = new Uint8Array(end + label.length), v = new DataView(bytes.buffer);
    // Marker 1 belongs to world snapshots. 2..50 also encode weapon length.
    bytes[0] = at - 24; bytes[1] = flags;
    v.setUint16(2,a.id || 0); v.setUint32(4,a.n);
    for (let i = 0; i < 3; i++) v.setInt32(8+i*4, Math.round(a.p[i]*100));
    v.setInt16(20,Math.round(a.h*100)); v.setInt16(22,Math.round(a.s*10)); v.setUint16(24,a.hp);
    for (let i = 26; i < at; i++) bytes[i] = a.w.charCodeAt(i-26);
    if (kind) {
      if (!(flags & SHARED)) for (let i = 0; i < 3; i++) v.setInt32(at+4*i,Math.round(r[i+1]*100));
      if (kind === PLANE) {
        for (let i = 0; i < 4; i++) v.setInt16(base+12+i*2,Math.round(r[i+4]*1000));
        v.setInt16(base+20,r[8]);
      } else {
        v.setInt16(base+12,Math.round(r[4]*10));
        v.setUint32(base+14,a.cp);
        if (kind === RAISED) v.setInt32(base+18,Math.round(r[5]*100));
      }
      v.setUint16(end-2,label.length);
      for (let i = 0; i < label.length; i++) bytes[end+i] = label.charCodeAt(i);
    }
    return bytes;
  }
  function unpackState(bytes) {
    if (bytes.length < 26 || bytes[0] < 2 || bytes[0] > 50) return null;
    const kind = bytes[1] & 96, at = bytes[0] + 24, shared = bytes[1] & SHARED;
    if (shared && !kind) return null;
    const base = shared ? at - 12 : at, end = base + fixedSize[kind >> 5];
    if (kind ? bytes.length <= end || bytes.length > end+768 : bytes.length !== at) return null;
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
    let w = "";
    for (let i = 26; i < at; i++) w += String.fromCharCode(bytes[i]);
    if (w && !/^[a-zA-Z0-9_-]+$/.test(w)) return null;
    const a = {t:"state", p:[v.getInt32(8)/100,v.getInt32(12)/100,v.getInt32(16)/100],
      h:v.getInt16(20)/100,s:v.getInt16(22)/10,hp:v.getUint16(24),w:w||0};
    for (let i = 0; i < FLAGS.length; i++) if (bytes[1] & (1 << i)) a[FLAGS[i]] = 1;
    if (kind) {
      if (v.getUint16(end-2) !== bytes.length-end) return null;
      let label = "";
      for (let i = end; i < bytes.length; i++) {
        if (bytes[i] < 32 || bytes[i] > 126) return null;
        label += String.fromCharCode(bytes[i]);
      }
      const first = shared ? a.p[0] : v.getInt32(at)/100;
      const second = shared ? a.p[kind === PLANE ? 1 : 2] : v.getInt32(at+4)/100;
      const third = shared ? (kind === PLANE ? a.p[2] : a.h) : v.getInt32(at+8)/100;
      if (kind === PLANE) {
        if (!planeName.test(label)) return null;
        a.fly = [label,first,second,third,v.getInt16(base+12)/1000,v.getInt16(base+14)/1000,
          v.getInt16(base+16)/1000,v.getInt16(base+18)/1000,v.getInt16(base+20)];
      } else {
        try { a.cm = JSON.parse(label); } catch (_) { return null; }
        const name = modelName(a.cm);
        a.cp = v.getUint32(base+14);
        if (name === null || a.cp > 0xffffff) return null;
        a.car = [name,first,second,third,v.getInt16(base+12)/10];
        if (kind === RAISED) a.car.push(v.getInt32(base+18)/100);
      }
    }
    a.n = v.getUint32(4);
    if (v.getUint16(2)) a.id = v.getUint16(2);
    return JSON.stringify(a);
  }

  // One datagram, no inter-packet history. A nonzero length carries a
  // full state. Zero introduces a length and change masks, one bit per
  // byte relative to the preceding state in this same datagram.
  function packGroup(parts, size) {
    const out = new Uint8Array(size);
    out[0] = 255;
    let pos = 1, prev;
    for (const part of parts) {
      const start = pos;
      if (prev) {
        out[pos++] = 0; out[pos++] = part.length;
        let mask = 0;
        for (let i = 0; i < part.length && pos < start + part.length; i++) {
          if (!(i & 7)) mask = pos++;
          if (prev[i] !== part[i]) {
            out[mask] |= 1 << (i & 7);
            out[pos++] = part[i];
          }
        }
      }
      if (!prev || pos >= start + part.length) {
        pos = start;
        out[pos++] = part.length;
        out.set(part, pos); pos += part.length;
      }
      prev = part;
    }
    return out.subarray(0,pos);
  }
  function unpackGroup(bytes) {
    if (bytes.length > 1060 || bytes[0] !== 255) return null;
    const states = [];
    let prev;
    for (let i = 1; i < bytes.length;) {
      if (states.length >= 16) return null;
      const size = bytes[i++];
      let part;
      if (size) {
        if (i + size > bytes.length) return null;
        part = bytes.subarray(i,i+size); i += size;
      } else {
        const len = bytes[i++];
        if (!len || !prev) return null;
        part = new Uint8Array(len);
        let mask = 0;
        for (let j = 0; j < len; j++) {
          if (!(j & 7)) mask = bytes[i++];
          if (mask & (1 << (j & 7))) part[j] = bytes[i++];
          else if (j >= prev.length) return null;
          else part[j] = prev[j];
        }
        if (i > bytes.length) return null;
      }
      const state = unpackState(part);
      if (!state) return null;
      states.push(state);
      prev = part;
    }
    return states.length >= 2 ? states : null;
  }

  /* A PeerJS connection with its second channel. "negotiated": both ends make it under one
     number, so PeerJS, which takes every announced channel for a connection, never sees it. */
  function twoLines(c, take, guest, takeWorld) {
    // The guest advertises in PeerJS metadata. The owner acknowledges in
    // welcome, so a new guest joining an older room keeps sending strings.
    let rides = !guest && c.metadata?.rideBytes === 1;
    let events = !guest && c.metadata?.eventBytes === 1;
    let compact = !guest && c.metadata && c.metadata.stateBytes === 1;
    const binary = !guest && c.metadata && c.metadata.worldBytes === 1;
    const meta = !guest && c.metadata?.metaBytes === 1;
    let q = null; try { q = c.peerConnection.createDataChannel("quick", { negotiated: true, id: 77, ordered: false, maxRetransmits: 0 }); } catch (e) {}
    // The owner's uplink can carry over a thousand small state messages
    // a second in an eight-player room. Combine independent samples only
    // on an active link, leaving light traffic alone.
    const groups = !guest && c.metadata?.stateGroup === 1;
    // SCTP can report an empty application queue while packets are still
    // waiting in the OS or router. Compare arrival time with the best
    // transit time on this connection. The two clock origins cancel.
    let feedback = false, lastSample = -1, floor = Infinity, asked = -Infinity;
    let lastStamp = -1, rising = 0, pressure = 0, batchUntil = 0;
    function observeWorld(stamp) {
      if (!feedback || stamp <= lastStamp || !G.performance) return;
      const now = performance.now(), elapsed = now - lastSample;
      if (elapsed > 2500) { floor = Infinity; rising = 0; }
      lastSample = now; lastStamp = stamp;
      const lag = now - stamp;
      floor = Math.min(lag, floor + elapsed * 0.002);
      rising = lag - floor > 28 ? rising + 1 : 0;
      if (rising >= 2 && now - asked > 700 && q.readyState === "open") {
        asked = now;
        try { q.send("slow"); } catch (_) {}
      }
    }
    const pending = [];
    let size = 1, busySince = -1, until = 0, sampleStart = 0, samples = 0;
    function flushState() {
      if (!pending.length) return;
      const bytes = pending.length === 1 ? pending[0] : packGroup(pending, size);
      pending.length = 0; size = 1;
      if (q.readyState === "open" && q.bufferedAmount <= 1600) {
        try { q.send(bytes); } catch (_) { /* discardable movement */ }
      }
    }
    function congested() {
      if (batchUntil && performance.now() < batchUntil) return true;
      if (busySince < 0 || q.bufferedAmount < 1400) return false;
      const now = performance.now();
      return now < until && now - busySince >= 200;
    }
    function queueState(data, batch) {
      const now = performance.now();
      // A full moving room generates over 100 updates/s per guest. Start
      // sharing packet overhead before the first feedback round trip.
      // Only six or more players reach this function. Short bursts and
      // an idle room do not incur a timer.
      if (now - sampleStart > 70) { sampleStart = now; samples = 0; }
      if (++samples >= 7) until = Math.max(until, now + 130);
      if (now < pressure || q.bufferedAmount >= 1600) batchUntil = until = Math.max(pressure, now + 1000);
      if (q.bufferedAmount < 96) busySince = -1;
      else if (busySince < 0) busySince = now;
      if (busySince >= 0 && now - busySince >= 90) until = Math.max(until, now + 700);
      if (!pending.length && now >= until) return false;
      if (size + data.length + 1 > 1060 || pending.length >= 16) flushState();
      if (!pending.length) batch(flushState, congested());
      pending.push(data);
      size += 1 + data.length;
      return true;
    }
    const P = pair(function (s) {
      if (meta && G.CBZ.net?.tune?.metaBytes !== false) s = packMeta(s) || s;
      try { c.send(s); } catch (e) {}
    }, function (s, batch) {
      if (!q || q.readyState !== "open") return false;
      const isWorld = s.charCodeAt(6) === 119 && s.startsWith('{"t":"world"');
      if (s.length > 60000) return isWorld ? "drop" : false;
      // Tight shed budget for bulky world snapshots so they never starve urgent
      // pvp, shots, or state packets; return "drop" (truthy) to avoid HoL on firm.
      if (q.bufferedAmount > (isWorld ? 12288 : 65536)) return "drop";
      try {
        const data = isWorld ? binary && G.CBZ.net?.tune?.worldBytes !== false && packWorld(s)
          : compact && G.CBZ.net?.tune?.stateBytes !== false && packState(s, rides && G.CBZ.net?.tune?.rideBytes !== false);
        if (batch && groups && data && data.length <= 255 && !isWorld &&
            G.CBZ.net?.tune?.stateGroup !== false && queueState(data, batch)) return true;
        q.send(data || s);
        return true;
      } catch (e) { return false; }
    }, function (s) {
      if (guest && s[0] === "#") {
        s = unpackMeta(s);
        if (!s) return;
      }
      if (guest && s.startsWith('{"t":"welcome"')) {
        try {
          const welcome = JSON.parse(s);
          compact = welcome.stateBytes === 1;
          events = welcome.eventBytes === 1;
          rides = welcome.rideBytes === 1;
          feedback = welcome.stateGroup === 1;
        } catch (_) {}
      }
      take(s);
    }, () => events, congested);
    if (events) P.eventBytes = 1;
    if (groups) P.stateGroup = 1;
    if (rides && compact) P.rideBytes = 1;
    // The host's loopback already supplies a world object and the guest
    // can deliver objects. Stay off the JSON path for negotiated rooms.
    if (binary && c.metadata.worldRows === 1) P.sendWorld = function (msg) {
      if (P.two() && q && q.readyState === "open" && G.CBZ.netQuick !== false &&
          G.CBZ.net?.tune?.worldBytes !== false && G.CBZ.net?.tune?.worldRows !== false) {
        if (q.bufferedAmount > (batchUntil && performance.now() < batchUntil ? 1500 : 12288)) return;
        const data = packRows(msg);
        if (data) {
          try { q.send(data); return; } catch (_) {}
        }
      }
      P.send(JSON.stringify(msg));
    };
    if (compact) P.stateBytes = 1;
    P.compactReady = function () {
      return compact && binary && P.two() && q && q.readyState === "open" && q.bufferedAmount < 4096 &&
        G.CBZ.netQuick !== false && G.CBZ.net?.tune?.stateBytes !== false && G.CBZ.net?.tune?.worldBytes !== false;
    };
    if (q) {
      // A negotiated channel usually starts in "connecting", so the probe
      // in pair() could not go out. Try as soon as SCTP opens. The timer
      // still handles packet loss and a peer that starts listening later.
      if (q.readyState === "connecting") q.onopen = function () {
        if (!P.two()) try { q.send("hi"); } catch (_) {}
      };
      q.binaryType = "arraybuffer";
      q.onmessage = function (e) {
        if (groups && e.data === "slow") { pressure = performance.now() + 4000; return; }
        if (typeof e.data === "string") P.quick(e.data);
        else if (e.data instanceof ArrayBuffer) {
          const bytes = new Uint8Array(e.data);
          if (guest && compact && bytes[0] === 255) {
            const states = unpackGroup(bytes);
            if (states) for (const state of states) P.quick(state);
            return;
          }
          if (guest && bytes[0] === 0) {
            const m = unpackRows(bytes);
            if (m) {
              observeWorld(m.n);
              if (!P.two()) P.quick("ok");
              if (takeWorld) takeWorld(m);
              else P.quick(JSON.stringify(m));
            }
            return;
          }
          const s = bytes[0] >= 2 && compact ? unpackState(bytes) : guest && unpackWorld(bytes);
          if (s) P.quick(s);
        }
      };
    }
    // Both relay and guest consult this only for discardable snapshots.
    // An ordered transfer must not silence a healthy unordered channel.
    // Its own world/voice limits above still apply.
    P.buffered = function () {
      return P.two() && q && q.readyState === "open" && G.CBZ.netQuick !== false ? q.bufferedAmount : connBytes(c);
    };
    const stop = P.stop;
    P.stop = function () { pending.length = 0; if (q) q.onopen = q.onmessage = null; stop(); };
    P.close = function () { P.stop(); try { c.close(); } catch (e) {} };
    return P;
  }

  // Optional guest-to-guest shortcut. Only the room owner introduces a pair.
  // The owner's ordered channel carries signaling, never the public broker.
  // A direct copy races the normal route, which stays up even during ICE failure.
  function shortcuts(sock, config) {
    const links = new Map(), recent = new Map();
    let enabled = false, seq = 0, me = 0;
    function signal(id, body) {
      if (sock.readyState === 1) sock.send(JSON.stringify({ t: "link", to: id, body: body }));
    }
    function drop(id) {
      const q = links.get(id);
      if (!q) return;
      links.delete(id);
      clearTimeout(q.timer);
      q.pc.close();
    }
    function clear() { enabled = false; for (const id of links.keys()) drop(id); }
    function eligible(m, destination) {
      if (m.t === "state") return Array.isArray(m.p) && Number.isFinite(m.n);
      if (m.t !== "ev") return false;
      if (m.e === "airgun") return m.to === destination && !m.ai && Number.isSafeInteger(m.s) &&
        Number.isSafeInteger(m.n) && Array.isArray(m.b) && m.b.length === 6 && m.b.every(Number.isSafeInteger);
      if (m.e === "pvp") return m.to === destination && Number.isFinite(m.dmg);
      return m.e === "shots" && m.to == null && Array.isArray(m.l) && m.l.length === 1 &&
        Array.isArray(m.l[0]) && m.l[0][0] === 0 && Array.isArray(m.h) && !m.h.length;
    }
    function start(id, offer) {
      drop(id);
      const pc = new G.RTCPeerConnection(config);
      const q = { pc, chain: Promise.resolve(), channel: null, pending: [] };
      links.set(id, q);
      const current = () => links.get(id) === q;
      const fail = () => { if (current()) drop(id); };
      q.timer = setTimeout(fail, 15000);
      pc.onconnectionstatechange = () => { if (pc.connectionState === "failed") fail(); };
      pc.onicecandidate = e => { if (current() && e.candidate) signal(id, { ice: e.candidate }); };
      function attach(ch) {
        if (!current() || q.channel || ch.label !== "play") { ch.close(); return; }
        q.channel = ch;
        ch.onopen = () => clearTimeout(q.timer);
        ch.onclose = fail;
        ch.onmessage = function (e) {
          if (!current() || typeof e.data !== "string" || e.data.length > 900) return;
          let m; try { m = JSON.parse(e.data); } catch (_) { return; }
          if (!m || !eligible(m, me) || (m.t === "ev" && !Number.isSafeInteger(m.race))) return;
          m.id = id; // identity comes from the host introduction, never from the payload
          sock._in(m);
        };
      }
      pc.ondatachannel = e => attach(e.channel);
      async function describe() {
        await pc.setLocalDescription();
        if (current()) signal(id, { desc: pc.localDescription });
      }
      // Ordered signaling can still arrive while setRemoteDescription is pending.
      q.receive = function (body) {
        q.chain = q.chain.then(async function () {
          if (!current()) return;
          if (body.ice) {
            if (pc.remoteDescription) await pc.addIceCandidate(body.ice);
            else if (q.pending.length < 64) q.pending.push(body.ice);
          } else if (body.desc && body.desc.type === (offer ? "answer" : "offer") && !pc.remoteDescription) {
            await pc.setRemoteDescription(body.desc);
            for (const ice of q.pending) await pc.addIceCandidate(ice);
            q.pending.length = 0;
            if (!offer && current()) await describe();
          }
        }).catch(fail);
      };
      if (offer) {
        attach(pc.createDataChannel("play", { ordered: false, maxRetransmits: 0 }));
        q.chain = describe().catch(fail);
      }
    }
    return {
      clear,
      set: function (on, id) {
        me = id;
        if (!on) clear();
        enabled = on;
        sock.send(JSON.stringify({ t: "link", on }));
      },
      status: function () {
        let count = 0;
        for (const q of links.values()) if (q.channel && q.channel.readyState === "open") count++;
        return enabled ? "on, " + count + " connected" : "off";
      },
      receive: function (m) {
        if (m.t === "leave") { drop(m.id); recent.delete(m.id); }
        if (m.t === "link") {
          if (!enabled) return false;
          if (m.start) {
            try { start(m.id, me < m.id); } catch (_) { drop(m.id); }
          } else if (m.stop) drop(m.id);
          else if (m.body && links.has(m.id)) links.get(m.id).receive(m.body);
          return false;
        }
        // Keep deduplication after /direct off for late copies on the normal line.
        if (m.t === "ev" && Number.isSafeInteger(m.race) && (m.e === "pvp" || m.e === "shots" || m.e === "airgun")) {
          let r = recent.get(m.id);
          if (!r) recent.set(m.id, r = { high: 0, ids: new Set() });
          if (r.ids.has(m.race) || m.race <= r.high - 512) return false;
          r.ids.add(m.race);
          r.high = Math.max(r.high, m.race);
          if (r.ids.size > 512) for (const n of r.ids) if (n <= r.high - 512) r.ids.delete(n);
        }
        return true;
      },
      send: function (m) {
        if (!links.size || (m.t !== "state" && m.t !== "ev")) return;
        let data;
        for (const [id, q] of links) {
          const ch = q.channel;
          if (!ch || ch.readyState !== "open" || ch.bufferedAmount > 4096 || !eligible(m, id)) continue;
          if (!data) {
            if (m.t === "ev") m.race = ++seq;
            data = JSON.stringify(m);
            if (data.length > 900) return;
          }
          try { ch.send(data); } catch (_) { /* owner still delivers */ }
        }
      },
    };
  }

  /* THE OWNER IS PLAYER #1 THROUGH A LOOPBACK. Not a special case in
     the relay — a connection object whose send() lands in this same
     tab. It is deferred by a microtask so a welcome can never arrive
     inside the caller's own send() frame, which is the one difference
     between a loopback and a wire that a protocol can notice. */
  function serve(sock, name, opts) {
    const relay = sock._relay = makeRelay({ name: name, direct: !!opts.direct, onRoster: opts.onRoster, maxPlayers: opts.maxPlayers });
    const handle = relay.join({
      send: function (str) { Promise.resolve().then(function () { sock._in(str); }); },
      sendObj: function (obj) {
        const copy = Object.assign({}, obj);
        Promise.resolve().then(function () { sock._inObj(copy); });
      },
      close: function () { sock._down(); },
      buffered: function () { return 0; },
    });
    sock.send = function (str) { handle.message(str); };
    sock.sendObj = function (obj) { handle.messageObj(obj); };
    sock._up();
    return { relay: relay, handle: handle };
  }

  /* ============================================================ NEARBY
     Two iPhones beside each other, no router and no internet: Apple's own
     session over Bluetooth and direct Wi-Fi (ios/App/App/Nearby.swift). A web
     page cannot open that, so this is there in the app only. The app's side
     is a post box and knows nothing of the game:
       page -> app   webkit.messageHandlers.near.postMessage({do: "host" | "find" | "join" | "send" | "drop" | "stop", ..})
       app -> page   CBZNear([{on: "ready" | "found" | "lost" | "open" | "msg" | "close" | "fail", id, name, s, why}, ..])
     One phone hosts: the room logic above runs in it, exactly as in a tab.
       near:host     be found, and be the room
       near:<id>     join the one that find() named */
  const nearBox = function () { try { return G.webkit.messageHandlers.near || null; } catch (e) { return null; } };
  let nearEar = null, nearFind = null;
  const post = function (m) { const b = nearBox(); if (b) b.postMessage(m); };
  const others = G.CBZNear;             // (net/networds.js listens at the same box)
  G.CBZNear = function (list) {
    if (others) others(list);
    for (const e of list) {
      if ((e.on === "found" || e.on === "lost") && nearFind) nearFind(e);
      else if (nearEar) nearEar(e);
    }
  };
  function find(cb, name) { nearFind = cb; post({ do: cb ? "find" : "stop", name: name || "" }); }
  function openNear(url, opts) {
    const sock = makeSocket(), asHost = /^near:host$/i.test(url), him = url.slice(5), conns = new Map();
    let own = null, up = false, mineOut = null;
    const wrap = function (id, take) {
      const go = function (k) { return function (s) { post({ do: "send", to: id, s: (k ? "~" : "") + s, loose: k }); return true; }; };      // ("~": it came by the quick line)
      const P = pair(go(0), go(1), take); P.close = function () { P.stop(); post({ do: "drop", to: id }); }; P.buffered = function () { return 0; };
      P.got = function (s) { if (s.charCodeAt(0) === 126) P.quick(s.slice(1)); else P.firm(s); }; return P;
    };
    const timer = setTimeout(function () { if (!up) sock.close(asHost ? "Bluetooth and Wi-Fi are off." : "They did not answer."); }, 25000);
    const live = function () { up = true; clearTimeout(timer); };
    nearFind = null;
    nearEar = function (e) {
      if (e.on === "fail") { if (!up) sock.close(e.why || "Bluetooth and Wi-Fi are off."); return; }
      if (asHost) {
        if (e.on === "ready" && !own) { live(); own = serve(sock, opts.name || "Nearby", opts); }
        else if (e.on === "open" && own) { let h = null; const w = wrap(e.id, function (s) { if (h) h.message(s); }); h = own.relay.join(w); conns.set(e.id, { w: w, gone: function () { w.stop(); h.gone(); } }); }
        else if (e.on === "msg" && conns.has(e.id)) conns.get(e.id).w.got(e.s);
        else if (e.on === "close" && conns.has(e.id)) { conns.get(e.id).gone(); conns.delete(e.id); }
      } else if (e.id === him) {
        if (e.on === "open") { live(); mineOut = sock._lines = wrap(him, function (s) { sock._in(s); }); sock.send = mineOut.send; sock._up(); }
        else if (e.on === "msg") { if (mineOut) mineOut.got(e.s); }
        else if (e.on === "close") { if (up) { done(); sock._down(); } else sock.close("There is no place left."); }
      }
    };
    const mine = nearEar;
    function done() { clearTimeout(timer); if (mineOut) mineOut.stop(); conns.forEach(function (c) { c.w.stop(); }); if (nearEar === mine) nearEar = null; post({ do: "stop" }); }
    sock.close = function (why) {
      if (sock.readyState === 3) return;
      if (own) { const o = own; own = null; o.relay.closeAll("The room is closed."); }
      done();
      if (why && !up) sock._fail(why); else sock._down();
    };
    post(asHost ? { do: "host", name: opts.name || "" } : { do: "join", id: him, name: opts.name || "" });
    return sock;
  }

  /* ============================================================ OPEN
     url forms:
       room:CODE          join that room
       room:CODE:host     create that room (a fresh code is rolled if taken)
       room:host          create a room, roll the code
     Returns the socket shape SYNCHRONOUSLY so net.js can attach its handlers
     before anything arrives — every real event is deferred past that. */
  function open(url, opts) {
    opts = opts || {};
    if (/^near:/i.test(url)) return openNear(url, opts);
    const sock = makeSocket();
    const parts = String(url || "").split(":");
    parts.shift();                                     // "room"
    let code = cleanCode(parts[0] === "host" ? "" : parts[0] || "");
    const asHost = parts.indexOf("host") > 0 || parts[0] === "host";
    let peer = null, relay = null, handle = null;
    let opened = false;
    const timeout = setTimeout(function () {
      if (!opened) sock._fail(asHost
        ? "Could not reach the room service to open a room. Check the connection and try again."
        : "No room answered on code " + (code || "????") + ". Check the code, and check the owner still has the game open.");
    }, opts.timeoutMs || 25000);

    function done() { opened = true; clearTimeout(timeout); }

    loadPeerJS().then(function (Peer) {
      if (sock.readyState === 3) return;
      if (asHost) startHost(Peer, 0);
      else startGuest(Peer);
    }).catch(function (e) {
      sock._fail("The peer-to-peer library did not load (" + e.message + "). Multiplayer needs it; single player is unaffected.");
    });

    /* ---- THE OWNER: a peer under a known id, the relay, and a loopback ---- */
    function startHost(Peer, tries) {
      if (!code || tries) code = newCode();
      sock.code = code;
      peer = new Peer("cbz-" + code, peerOpts());
      peer.on("open", function () {
        done();
        sock.code = code;
        if (opts.onCode) try { opts.onCode(code); } catch (e) {}
        const own = serve(sock, opts.roomName || ("ROOM " + code), Object.assign({}, opts, { direct: true }));
        relay = own.relay; handle = own.handle;
      });
      peer.on("connection", function (c) {
        let h = null, w = null;
        c.on("open", function () { if (!relay || w) return; w = twoLines(c, function (s) { if (h) h.message(s); }); h = relay.join(w); });
        c.on("data", function (d) { if (w) w.firm(typeof d === "string" ? d : JSON.stringify(d)); });
        const gone = function () { if (w) w.stop(); if (h) h.gone(); h = null; };
        c.on("close", gone); c.on("error", gone);
      });
      peer.on("error", function (err) {
        const t = err && err.type;
        if (t === "unavailable-id" && tries < 5) {
          try { peer.destroy(); } catch (e) {}
          startHost(Peer, tries + 1);                  // that code is taken; roll another
          return;
        }
        if (t === "peer-unavailable") return;          // a guest that gave up: not our problem
        if (!opened) sock._fail(brokerText(t, err));
      });
      peer.on("disconnected", function () {
        /* THE BROKER DROPPED US, NOT THE PLAYERS. Existing DataChannels are
           peer-to-peer and keep running; only NEW joins need the broker, so
           reconnect quietly instead of tearing the room down. */
        try { peer.reconnect(); } catch (e) {}
      });
    }

    /* ---- A GUEST: one DataConnection to the owner ---- */
    function startGuest(Peer) {
      if (!code) { sock._fail("That is not a room code — four letters and numbers."); return; }
      sock.code = code;
      // PeerJS otherwise fetches a broker-assigned ID before opening its socket.
      // Guest IDs never need to be human-readable or survive a reconnect.
      const id = G.crypto && G.crypto.randomUUID ? "guest-" + G.crypto.randomUUID() : undefined;
      peer = new Peer(id, peerOpts());
      peer.on("open", function () {
        const c = peer.connect("cbz-" + code, { reliable: true, metadata: { code: code, worldBytes: worldDecoder ? 1 : 0, worldRows: 1, metaBytes: worldDecoder ? 1 : 0, stateBytes: 1, eventBytes: 1, rideBytes: 1, stateGroup: 1 } });
        let w = null;
        c.on("open", function () {
          done();
          w = sock._lines = twoLines(c, function (s) { sock._in(s); }, true, sock._inObj);
          sock.send = w.send;
          if (G.RTCPeerConnection && c.peerConnection && c.peerConnection.getConfiguration) try {
            const cfg = c.peerConnection.getConfiguration();
            sock.links = shortcuts(sock, { iceServers: cfg.iceServers, iceTransportPolicy: cfg.iceTransportPolicy });
          } catch (_) { /* A browser without readable ICE settings stays on the host route. */ }
          Object.defineProperty(sock, "bufferedAmount", { get: w.buffered, configurable: true });
          sock.close = function () { w.close(); sock._down(); };
          sock._up();
        });
        c.on("data", function (d) { if (w) w.firm(typeof d === "string" ? d : JSON.stringify(d)); });
        c.on("close", function () { if (w) w.stop(); sock._down(); });
        c.on("error", function () { if (!opened) sock._fail("The room refused the connection."); });
      });
      peer.on("error", function (err) {
        const t = err && err.type;
        if (t === "peer-unavailable") {
          sock._fail("Nobody is holding room " + code + ". The room lives in the owner's tab — if they closed it, the room is gone.");
          return;
        }
        if (!opened) sock._fail(brokerText(t, err));
      });
    }

    function brokerText(t, err) {
      if (t === "browser-incompatible") return "This browser cannot do peer-to-peer (no WebRTC).";
      if (t === "network" || t === "server-error" || t === "socket-error" || t === "socket-closed") {
        return "Could not reach the room service. It needs an internet connection — a room is two browsers finding each other, not a server you run.";
      }
      if (t === "unavailable-id") return "That room code is already in use.";
      return "Peer-to-peer failed" + (t ? " (" + t + ")" : "") + (err && err.message ? ": " + err.message : ".");
    }

    sock.close = function () {
      clearTimeout(timeout);
      if (handle) { try { handle.gone(); } catch (e) {} handle = null; }
      if (relay) { try { relay.closeAll("The room owner left."); } catch (e) {} relay = null; }
      if (peer) { try { peer.destroy(); } catch (e) {} peer = null; }
      sock._down();
    };
    return sock;
  }

  const API = {
    open: open,
    preload: loadPeerJS,
    near: function () { return !!nearBox(); },
    find: find,
    isRoomUrl: function (u) { return /^room:/i.test(String(u || "")); },
    newCode: newCode,
    cleanCode: cleanCode,
    pair: pair,                         // (the two lines, for tools/test-two-lines.mjs)
    makeRelay: makeRelay,               // pure, for tools/test-rooms.mjs
    iceServers: iceServers,
    FEAT: FEAT,
    BP_LIMIT: BP_LIMIT,
    ALPHABET: ALPHABET,
  };

  if (typeof module === "object" && module && module.exports) module.exports = Object.assign({ eventBytes: 1, packEvent, unpackEvent, metaBytes: 1, packMeta, unpackMeta, packRows, unpackRows, packWorld, unpackWorld, packState, unpackState, packGroup, unpackGroup, twoLines, shortcuts }, API);
  G.CBZ = G.CBZ || {};
  G.CBZ.rooms = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
