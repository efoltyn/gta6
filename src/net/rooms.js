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
   out of the path — a room survives the broker going down. When it is down or
   slow the same blobs go, encrypted, by two public MQTT brokers (spareWays),
   so players still come in and back. That is the whole reason this is not "a
   free server": there is no free server, there is a phone with a code on it.

   THE ROOM DIES WITH THE TAB. Not a bug and not fixable without a server:
   the relay IS that tab. Say it in the UI, do not pretend otherwise.

   ICE. Google's and Cloudflare's public STUN, which is enough for the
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
      if (msg.t === "world" || msg.t === "state" || msg.t === "voice" || msg.e === "beasts") return true;
      return msg.t === "ev" && msg.e === "to" && msg.d &&
        (msg.d.t === "world" || msg.d.t === "state");
    }
    function buffered(p) {
      try { return (p.conn.buffered && p.conn.buffered()) || 0; } catch (e) { return 0; }
    }
    function send(p, msg) {
      if (bpShedable(msg) && buffered(p) > BP_LIMIT) { bpDropped++; return; }
      try {
        if (msg.t === "world" && p.conn.sendWorld) { if (p.conn.sendWorld(msg) === false) bpDropped++; }      // (networld.js says it again)
        else if (p.conn.sendObj) p.conn.sendObj(msg);
        else p.conn.send(JSON.stringify(msg));
      } catch (e) {}
    }
    // One deadline per class, so a guest with a congested downlink
    // cannot choose the delay for everyone. Combat always bypasses this.
    const calm = new Set(), busy = new Set();
    function batch(flush, severe) {
      const waiting = severe ? busy : calm;
      if (!waiting.size) setTimeout(function () {
        for (const f of waiting) f();
        waiting.clear();
      }, severe ? 33 : 9);
      waiting.add(flush);
    }
    function broadcast(msg, exceptId, preStr) {
      let str = preStr || null;
      const shed = bpShedable(msg);
      // The same state fans out to as many as seven links. Reuse its
      // immutable encoding, keeping ride support separate for older peers.
      const cache = msg.t === "state" && players.size > 2 ? {} : null;
      players.forEach(function (p) {
        if (p.id === exceptId) return;
        if (shed && buffered(p) > BP_LIMIT) { bpDropped++; return; }
        try {
          if (msg.t === "world" && p.conn.sendWorld) p.conn.sendWorld(msg);
          else if (p.conn.sendObj) p.conn.sendObj(msg);
          else p.conn.send(str === null ? (str = JSON.stringify(msg)) : str,
            msg.t === "state" && players.size >= 6 ? batch : undefined, cache);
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
          if (conn.named) conn.named(p.id);
          if (hostId == null) hostId = p.id;
          if (p.id === hostId) p.admin = true;
          const others = [];
          players.forEach(function (q) { if (q.id !== p.id) others.push({ id: q.id, name: q.name, role: q.role, look: q.look, body: q.body }); });
          send(p, {
            t: "welcome", id: p.id, hostId: hostId, feat: FEAT, direct: !!opts.direct, pieces: 1, stateBytes: conn.stateBytes || undefined, eventBytes: conn.eventBytes || undefined, duelBytes: conn.duelBytes || undefined, rideBytes: conn.rideBytes || undefined, again: conn.again || undefined, stateGroup: conn.stateGroup || undefined,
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
            // An idle guest repeats a health change on quick. Drop the
            // duplicate before updating proximity or fanning out again.
            if (conn.duelBytes && Number.isFinite(m.n)) {
              if (m.n <= p.lastState && m.n > p.lastState - 5000) break;
              p.lastState = m.n;
            }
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
        // A close callback can synchronously call gone(). Clear the roster
        // first, so a dying room never elects a new simulation owner.
        const closing = Array.from(players.values());
        players.clear();
        hostId = null;
        closing.forEach(function (p) {
          try { p.conn.send(JSON.stringify({ t: "deny", over: 1, reason: reason || "The room closed." })); } catch (e) {}
          try { p.conn.close(true); } catch (e) {}
        });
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
    // PeerJS's own list, and a second STUN server: without one that answers a phone never learns its outside address
    try { return G.peerjs.util.defaultConfig.iceServers.concat({ urls: "stun:stun.cloudflare.com:3478" }); } catch (e) {}
    return null;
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

  /* ========================================================== THE SPARE WAYS
     PeerJS knows one broker. Here its signalling socket gets two more ways: public MQTT brokers
     (the ones Trystero's MQTT strategy uses, github.com/dmotz/trystero), for the same offer,
     answer and candidates. It is one PeerJS connection whichever way they came: a word heard
     twice is dropped. The host listens on all; a guest turns to the spares when PeerJS's broker
     has not brought an answer in SPARE_MS, or is gone. The name of the topic and the key are made
     from the room code, so a broker sees neither code nor addresses in the clear; but a code is
     four letters, and who tries all million of them reads it. */
  const SPARES = ["wss://broker.emqx.io:8084/mqtt", "wss://broker.hivemq.com:8884/mqtt"];
  const SPARE_MS = 2000, LINE_MS = 5000, CLAIM_MS = 1500, FIRST_MS = 3000;
  const roomKeys = new Map();
  function roomKey(code) {
    if (!roomKeys.has(code)) roomKeys.set(code, (async function () {
      const S = G.crypto.subtle, text = new TextEncoder();
      const from = await S.importKey("raw", text.encode(code), "PBKDF2", false, ["deriveBits"]);
      const root = new Uint8Array(await S.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: text.encode("cbz-room-1"), iterations: 600000 }, from, 256));
      const part = function (n) { const b = new Uint8Array(33); b.set(root); b[32] = n; return S.digest("SHA-256", b); };
      const name = Array.from(new Uint8Array(await part(1)).slice(0, 16), function (b) { return b.toString(16).padStart(2, "0"); }).join("");
      return { topic: "cbz/" + name + "/", key: await S.importKey("raw", await part(2), "AES-GCM", false, ["encrypt", "decrypt"]) };
    })());
    return roomKeys.get(code);
  }

  // One MQTT 3.1.1 line that hears one topic. is(true): it hears; is(false): it is over, said once.
  function mqtt(url, topic, take, is) {
    const ws = new G.WebSocket(url, "mqtt"), text = new TextEncoder();
    let buf = new Uint8Array(0), ping = 0, pong = true, over = false;
    const str = function (s) { const b = text.encode(s); return [b.length >> 8, b.length & 255, ...b]; };
    function put(head, ...parts) {
      let n = 0; for (const p of parts) n += p.length;
      const size = [head]; let l = n;
      do { size.push(l > 127 ? l & 127 | 128 : l); l >>= 7; } while (l);
      const out = new Uint8Array(size.length + n); out.set(size);
      let at = size.length; for (const p of parts) { out.set(p, at); at += p.length; }
      if (ws.readyState === 1) ws.send(out);
    }
    const line = { up: false, stop, say: function (to, bytes) { put(0x30, str(to), bytes); } };
    function stop() {
      if (over) return;
      over = true; line.up = false; clearTimeout(limit); clearInterval(ping);
      ws.onopen = ws.onmessage = ws.onclose = null; ws.close();
    }
    const end = function () { if (!over) { stop(); is(false); } };
    const limit = setTimeout(end, LINE_MS);
    ws.binaryType = "arraybuffer";
    ws.onopen = function () { put(0x10, str("MQTT"), [4, 2, 0, 120], str("c" + newCode() + newCode() + newCode() + newCode())); };
    ws.onclose = end;
    ws.onmessage = function (e) {
      if (!(e.data instanceof ArrayBuffer)) { end(); return; }
      const all = new Uint8Array(buf.length + e.data.byteLength);
      all.set(buf); all.set(new Uint8Array(e.data), buf.length); buf = all;
      while (!over && buf.length > 1) {
        let n = 0, at = 1, b = 128;
        for (let k = 0; b & 128; k += 7) { if (k > 21) { end(); return; } if (at >= buf.length) return; b = buf[at++]; n |= (b & 127) << k; }
        if (n > 65536) { end(); return; }
        if (buf.length < at + n) return;
        const kind = buf[0] >> 4, body = buf.slice(at, at + n); buf = buf.slice(at + n);
        if (kind === 2) { if (body[1]) end(); else put(0x82, [0, 1], str(topic), [0]); }
        else if (kind === 9) {
          if (body[2] & 128) { end(); return; }
          clearTimeout(limit); line.up = true;
          ping = setInterval(function () { if (!pong) { end(); return; } pong = false; put(0xc0); }, 50000);
          is(true);
        }
        else if (kind === 13) pong = true;
        else if (kind === 3) take(body.slice(2 + (body[0] << 8 | body[1])));
      }
    };
    return line;
  }

  function spareWays(p, code, asHost) {
    const s = p.socket;
    // (a broker of one's own stays the only one)
    if (!s || !G.WebSocket || !(G.crypto && G.crypto.subtle) || G.CBZ && G.CBZ.peerServer) return p;
    const MAIN = -1, room = "cbz-" + code, me = newCode() + newCode() + newCode();
    const emit = s.emit.bind(s), start = s.start.bind(s), send = s.send.bind(s), close = s.close.bind(s);
    let id = null, token, turn = 0;                     // (turn: what was begun before the last close counts no more)
    let main = false, lost = false, told = false, asked = false, called = false, began = 0, wait = 0, tries = 0;
    let keys = null, lines = [], trying = 0, lineWait = [], calling = Promise.resolve(), hearing = Promise.resolve();
    const heard = new Map(), seen = new Map(), said = [], early = [];          // peer -> ways he came by; word -> when; {m, at, main}; {m, way}: come before the room was open
    const later = function (fn, ms) { const t = turn; setTimeout(function () { if (t === turn) fn(); }, ms); };
    const spare = function () { return lines.some(function (l) { return l && l.up; }); };
    const message = function (m) { return emit("message", m); };
    const open = function () {
      if (told) return;
      told = true; message({ type: "OPEN" });
      for (const e of early.splice(0)) hear(e.m, e.way);
    };

    function whisper(way, to, m) {
      const t = turn;
      calling = calling.then(async function () {
        if (t !== turn || !lines[way] || !lines[way].up) return;
        const where = keys.topic + to, iv = G.crypto.getRandomValues(new Uint8Array(12)), text = new TextEncoder();
        const shut = new Uint8Array(await G.crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: text.encode(where) }, keys.key, text.encode(JSON.stringify(m))));
        const out = new Uint8Array(12 + shut.length); out.set(iv); out.set(shut, 12);
        if (t === turn && lines[way] && lines[way].up) lines[way].say(where, out);
      }).catch(function () {});
    }
    // PeerJS's broker is told a word once: a page of an older release takes a second offer for a new one.
    function say(e, way) {
      if (way !== MAIN) whisper(way, e.m.dst === room ? "h" : e.m.dst, { type: e.m.type, payload: e.m.payload, src: id });
      else if (main && !e.main) { e.main = true; send(e.m); }
    }
    function again(to, way) {
      const now = clock();
      while (said.length && now - said[0].at > 30000) said.shift();
      for (const e of said) if (!to || e.m.dst === to) say(e, way);
    }
    function hear(m, way) {
      if (!told) { if (early.length < 200) early.push({ m, way }); return; }
      const q = m.payload, from = m.src;
      if (!q || typeof q !== "object" || typeof from !== "string") { if (way === MAIN) message(m); return; }
      const word = from + "|" + m.type + "|" + q.connectionId + "|" + (q.candidate ? q.candidate.candidate + q.candidate.sdpMid : ""), now = clock();
      let ways = heard.get(from); if (!ways) heard.set(from, ways = new Set());
      const anew = !ways.has(way); ways.add(way);
      for (const [w, t] of seen) { if (now - t < 60000) break; seen.delete(w); }
      // (an offer said over: he has not heard the answer)
      if (seen.has(word)) { if (asHost && (anew || m.type === "OFFER")) again(from, way); return; }
      seen.set(word, now);
      if (!asHost && m.type === "ANSWER") later(function () { dropLines(); }, 20000);      // (the last candidates are through by then)
      message(m);
    }
    function dropLines() { const old = lines; lines = []; trying = 0; for (const l of old) if (l) l.stop(); }

    // The host by a spare way asks first whether another holds the room. Of two who ask, one gives way.
    function look() {
      if (told || !spare()) return;
      if (!asHost) { open(); return; }
      const rest = lost ? 0 : FIRST_MS - (clock() - began);
      if (rest > 0) { later(look, rest); return; }
      if (asked) return;
      asked = true;
      for (let i = 0; i < lines.length; i++) whisper(i, "h", { type: "WHO", me });
      later(function () { if (spare()) open(); else asked = false; }, CLAIM_MS);
    }
    function take(way, t, bytes) {
      hearing = hearing.then(async function () {
        if (t !== turn) return;
        const text = new TextEncoder();
        const m = JSON.parse(new TextDecoder().decode(await G.crypto.subtle.decrypt({ name: "AES-GCM", iv: bytes.slice(0, 12), additionalData: text.encode(keys.topic + (asHost ? "h" : id)) }, keys.key, bytes.slice(12))));
        if (t !== turn || !m) return;
        if (m.type === "WHO") { if (asHost && m.me !== me && (told || asked && me < m.me)) whisper(way, "h", { type: "HELD", to: m.me }); }
        else if (m.type === "HELD") { if (asHost && m.to === me && !told) message({ type: "ID-TAKEN" }); }
        else if ((m.type === "OFFER" ? asHost : m.type === "ANSWER" ? !asHost : m.type === "CANDIDATE") && (asHost ? m.src !== room : m.src === room)) hear(m, way);
      }).catch(function () {});                         // (not of this room, or broken)
    }
    function call() {
      if (called) return;
      called = true; trying = SPARES.length;
      const t = turn;
      roomKey(code).then(function (k) {
        if (t !== turn) return;
        if (!asHost && heard.size) { trying = 0; return; }
        keys = k; for (let i = 0; i < SPARES.length; i++) dial(i);
      }, function () { if (t === turn) { trying = 0; gone(); } });
    }
    function dial(i) {
      const t = turn; let pending = true;
      const settled = function () { if (pending) { pending = false; trying = Math.max(0, trying - 1); } };
      const is = function (up) {
        if (t !== turn) return;
        settled();
        if (up) {
          lineWait[i] = 0;
          if (asked && !told) whisper(i, "h", { type: "WHO", me });
          look();
          if (!asHost && !heard.size) again(null, i);
          return;
        }
        lines[i] = null;
        if (asHost) { const ms = lineWait[i] = Math.min(60000, (lineWait[i] || 4000) * 2); later(function () { trying++; dial(i); }, ms * (0.5 + Math.random() / 2)); }
        gone();
      };
      try { lines[i] = mqtt(SPARES[i], keys.topic + (asHost ? "h" : id), function (b) { take(i, t, b); }, is); } catch (e) { later(function () { is(false); }, 0); }
    }

    // PeerJS hears that the broker is gone when no way is left and none is still being tried.
    function gone() { if (lost && !trying && !spare()) emit("disconnected"); }
    function away() {
      main = false; lost = true; tries++; close();
      if (!asHost && heard.size) return;                // (the two have met: nothing more is needed of it)
      wait = Math.min(8000, wait ? wait * 2 : 500);
      later(function () { if (spare() || trying) begin(); }, wait);
      call(); look(); gone();
    }
    function begin() {
      start(id, token); watch();
    }
    // The broker's line stands open and it says nothing: with a spare to go on by, it is dialled anew.
    function watch() {
      const n = ++tries;
      (function look() { later(function () { if (n !== tries || main) return; if (spare()) away(); else look(); }, 6000 * Math.min(3, n)); })();
    }
    // "No such peer" from PeerJS's broker is not the last word while a spare way may still bring him.
    let missing = false;
    function absent(m) {
      if (heard.has(m.src)) return;
      if (asHost) { message(m); return; }
      if (missing) return;
      call();
      const t0 = clock(); missing = true;
      (function ask() {
        if (heard.has(m.src)) { missing = false; return; }
        if (trying || spare() && clock() - t0 < 1000) { later(ask, 250); return; }
        missing = false; message(m);
      })();
    }

    s.emit = function (type, m) {
      if (type === "disconnected") { away(); return true; }
      if (type !== "message" || !m) return emit(type, m);
      if (m.type === "OPEN") { main = true; lost = false; wait = 0; open(); if (!heard.size) again(null, MAIN); }
      else if (m.type === "ERROR") away();              // (full, or broken)
      else if (m.type === "EXPIRE" || m.type === "LEAVE") absent(m);
      else if (m.type === "OFFER" || m.type === "ANSWER" || m.type === "CANDIDATE") hear(m, MAIN);
      else return message(m);
      return true;
    };
    s.send = function (m) {
      const e = { m, at: clock(), main: false }, ways = heard.get(m.dst);
      said.push(e);
      if (ways) { for (const w of ways) say(e, w); return; }
      say(e, MAIN);
      if (!asHost) for (let i = 0; i < lines.length; i++) say(e, i);
    };
    function enter() {
      began = clock();
      if (asHost) { call(); return; }
      later(function () { if (!heard.size) call(); }, SPARE_MS);
      for (let k = 1; k < 5; k++) later(function () { if (!heard.size) for (let i = 0; i < lines.length; i++) again(null, i); }, SPARE_MS + k * 3000);
    }
    s.start = function (name, tok) { id = name; token = tok; enter(); begin(); };
    s.close = function () {
      turn++; dropLines(); close(); early.length = 0;
      main = lost = told = asked = called = missing = false; wait = 0;
    };
    if (p.id) {                                         // (PeerJS dialled as it was made)
      id = p.id; token = p.options.token; enter(); watch();
    }
    return p;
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
           (c === 101 && s.startsWith('{"t":"ev","e":"beasts"')) ||
           (c === 118 && s.startsWith('{"t":"voice"'));
  };
  // The single player tracer can overtake other reliable messages. Keep
  // the delayed extra copy for damage.
  function priority(s, small) {
    if (s.length >= 900 || !/"t":"ev"/.test(s)) return 0;
    if (/"e":"(pvp|hit|shot|blast|boom|drop)"/.test(s)) return 2;
    if (small && /"e":"nhurt"/.test(s)) return 2;
    // Cannon rounds are already a stream. Race both channels without
    // retransmitting the whole burst a third time.
    if (small && /"e":"airgun"/.test(s)) return 3;
    if (/"e":"shots"/.test(s) && /"flash":1\b/.test(s)) return 1;
    // What is seen once and hangs on nothing said before it. One word lost on
    // the ordered line holds up all behind it, so these get a second copy on
    // the quick one, 18 ms on: said at once it is lost in the same packet.
    return small && /"e":"(shots|rag|down|fall|roundEnd|rocket|thrown|carhit|ran)"/.test(s) ? 4 : 0;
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
  // Duel v1. The same hit may cross the uplink three times. Send the
  // integer values and exact hundredths once per copy without JSON keys.
  // Each signed digit costs one ASCII byte, including over PeerJS. Keep
  // LF out of the alphabet because it separates a hit from its tracer.
  const duelZones = ["neck","chest","abdomen","armL","armR","legL","legR"];
  const duelKeys = new Set(["t","e","zone","to","dmg","head","nl","c","k","p","sh","o","r","d","id","race"]);
  const flashKeys = new Set(["t","e","flash","l","h","id","race"]);
  function packDuel(s) {
    let m;
    try { m = JSON.parse(s); } catch (_) { return null; }
    if (!m || m.t !== "ev" || (m.e !== "pvp" && m.e !== "shots")) return null;
    const shot = m.e === "shots", keys = shot ? flashKeys : duelKeys;
    for (const k in m) if (!keys.has(k)) return null;
    let out = "@", ok = true;
    function put(x, scale = 1) {
      if (typeof x !== "number") { ok = false; return; }
      const v = Math.round(x * scale);
      if (v / scale !== x || Math.abs(v) > 0x3fffffff) { ok = false; return; }
      let z = (v << 1) ^ (v >> 31);
      while (z >= 32) { out += String.fromCharCode(64 + (z & 31)); z >>>= 5; }
      out += String.fromCharCode(32 + z);
    }
    function point(p) {
      if (!Array.isArray(p) || p.length !== 3) { ok = false; return; }
      for (const v of p) put(v, 100);
    }
    const flags = ("id" in m ? 2 : 0) | ("race" in m ? 4 : 0);
    let gun;
    if (shot) {
      if (m.flash !== 1 || !Array.isArray(m.h) || m.h.length || !Array.isArray(m.l) || m.l.length !== 1) return null;
      const l = m.l[0];
      if (!Array.isArray(l) || l[0] !== 0 || (l.length !== 12 && l.length !== 13)) return null;
      gun = l[1];
      put(flags | 1 | (l.length === 13 ? 8 : 0));
      for (let i = 2; i < l.length; i++) put(l[i], i < 8 ? 100 : 1);
    } else {
      gun = m.k;
      put(flags | ("p" in m ? 8 : 0) | ("sh" in m ? 16 : 0) | ("o" in m ? 32 : 0) |
          ("r" in m ? 64 : 0) | ("d" in m ? 128 : 0) | ("zone" in m ? 256 : 0));
      put(m.to); put(m.dmg); put(m.head); put(m.nl); put(m.c, 100);
      if ("p" in m) point(m.p);
      if ("sh" in m) put(m.sh);
      if ("o" in m) point(m.o);
      if ("r" in m) put(m.r);
      if ("d" in m) put(m.d);
      if ("zone" in m) {
        const i = duelZones.indexOf(m.zone);
        if (i < 0) return null;
        put(i);
      }
    }
    if ("id" in m) put(m.id);
    if ("race" in m) put(m.race);
    return ok && typeof gun === "string" && /^[\x20-\x7e]{1,64}$/.test(gun) ? out + gun : null;
  }
  function unpackDuel(s) {
    if (s.length > 200 || s[0] !== "@") return null;
    let i = 1, ok = true;
    function get() {
      let z = 0;
      for (let shift = 0; shift <= 30 && i < s.length; shift += 5) {
        const c = s.charCodeAt(i++) - 32;
        if (c < 0 || c > 63 || (shift === 30 && c > 1)) break;
        z |= (c & 31) << shift;
        if (c < 32) return (z >>> 1) ^ -(z & 1);
      }
      ok = false; return 0;
    }
    function point() { return [get()/100, get()/100, get()/100]; }
    const f = get(), shot = f & 1;
    if (!ok || f < 0 || f > (shot ? 15 : 511)) return null;
    let m;
    if (shot) {
      const l = [0, "", ...point(), ...point(), get(), get(), get(), get()];
      if (f & 8) l.push(get());
      m = {t:"ev", e:"shots", flash:1, l:[l], h:[]};
    } else {
      m = {t:"ev", e:"pvp", to:get(), dmg:get(), head:get(), nl:get(), c:get()/100};
      if (f & 8) m.p = point();
      if (f & 16) m.sh = get();
      if (f & 32) m.o = point();
      if (f & 64) m.r = get();
      if (f & 128) m.d = get();
      if (f & 256) {
        m.zone = duelZones[get()];
        if (!m.zone) return null;
      }
    }
    if (f & 2) m.id = get();
    if (f & 4) m.race = get();
    const gun = s.slice(i);
    if (!ok || !/^[\x20-\x7e]{1,64}$/.test(gun)) return null;
    if (shot) m.l[0][1] = gun; else m.k = gun;
    return JSON.stringify(m);
  }
  const memory = function () { return { n: 0, through: 0, ahead: new Set(), got: new Set(), order: [], caps: null }; };
  function pair(firm, quick, take, canPack, congested, canDuel, said) {
    // (numbers of actions outlive a line: the copy sent again on the next one is known here)
    said = said || memory();
    let heard = false, tries = 0, stopped = false; const got = said.got, order = said.order, ahead = said.ahead;
    const hello = function () { if (tries++ < 40) quick(heard ? "ok" : "hi"); if (heard || tries >= 40) { clearInterval(timer); } };
    const timer = setInterval(hello, 250); hello();
    // Old games treat the prefix as an opaque ID. Only pack after seeing
    // the peer advertise support in metadata or one of its own event IDs.
    let packs = false, pending = null;
    // A delayed ordered copy can arrive thousands of shots after quick.
    // Keep only IDs ahead of a gap. If the two lines diverge
    // by an entire window, wait for firm rather than evicting live IDs.
    const one = function (s, ordered) {
      if (s.charCodeAt(0) !== 33) return take(s);                       // "!"
      const i = s.indexOf("|");
      if (i < 2 || i > 18) return;
      const k = s.slice(1, i), id = k[0] === "p" ? Number(k.slice(1)) : 0;
      let body = s.slice(i + 1);
      if (body[0] === "@") {
        if (!canDuel || !(body = unpackDuel(body))) return;
      } else if (body[0] === "~") {
        // A quick packet can beat welcome. Local support is enough to
        // decode it, but sending still requires the peer's acknowledgement.
        if (!canPack || !(body = unpackEvent(body))) return;
      }
      if (id > 0 && Number.isSafeInteger(id)) {
        packs = true;
        if (id <= said.through || ahead.has(id)) return;
        if (id - said.through > 4096) {
          if (!ordered) return;
          // A failed send can leave a permanent gap. Firm is ordered,
          // except that a tracer can follow its hit in the same message.
          said.through = id - 2;
          for (const n of ahead) if (n <= said.through) ahead.delete(n);
        }
        ahead.add(id);
        while (ahead.delete(said.through + 1)) said.through++;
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
    const retry = function (s, harm) {
      if (G.CBZ && G.CBZ.netTwice === false) return;
      const again = function () { if (!stopped) quick(s); };
      setTimeout(again, 18);
      if (harm) setTimeout(again, 85);                   // (a line that drops out does so for 30 to 90 ms; waiting for the sure one is 300)
    };
    const flush = function () {
      if (!pending) return;
      const s = pending; pending = null;
      // Only an unpaired flash takes this path. On a saturated uplink
      // spare its third copy. All damage still gets the delayed retry.
      quick(s);
      if (!congested || !congested()) retry(s, /\n!/.test(s));
      firm(s);
    };
    return {
      send: function (s, batch, cache) {
        if (!heard || (G.CBZ && G.CBZ.netQuick === false)) return firm(s);
        // Never fall back loose snapshots onto ordered firm when quick is open
        // but congested ("drop" is truthy); only fall back when quick returns false.
        if (loose(s)) { if (!quick(s, batch, cache)) firm(s); return; }
        const small = canPack && canPack() && G.CBZ?.net?.tune?.eventBytes !== false;
        const action = priority(s, small);
        if (action) {
          const join = pending && action === 2 && /"e":"(pvp|hit)"/.test(s);
          const duel = small && canDuel && canDuel() && (action === 1 || /"e":"pvp"/.test(s)) && packDuel(s);
          s = "!p" + (++said.n) + "|" + (duel || (small ? packEvent(s) : s));
          if (join && s.length + pending.length < 900) {
            s += "\n" + pending; pending = null;
          } else if (pending) flush();
          if (action === 1 && (small || packs) && G.CBZ?.net?.tune?.pack !== false) {
            // The ray resolves synchronously after its tracer. A miss waits
            // only for this stack to unwind. Never hold the damage itself.
            pending = s; Promise.resolve().then(flush); return;
          }
          if (action !== 4) quick(s);
          if (action < 3 || action === 4 && !(congested && congested())) retry(s, action === 2);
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
  // metaBytes keeps the original layout. metaSeed peers also read the
  // dictionary variant, signaled by bit six of the first length byte.
  const META_PREFIX = '{"t":"ev","e":"meta","peds":[';
  const META_SEED = META_PREFIX + '{"l":{"l":{"legs":,"torso":,"collar":,"arms":,"skin":,"hair":,"shoes":,' +
    '"shortSleeve":true,"build":"m","hairStyle":"short","beard":"stubble"},"s":,"f":0},"i":,"nm":"",' +
    '"o":,"s":,"c":0,"sw":0}],"cars":[{"i":,"m":"","p":}],"gone":[],"id":1}';
  const META_MAX = 262144;
  const metaTable = new Int32Array(4096);
  // metaSeed=1 reserves 1..19 for frequent literals and 20..21 for
  // two-byte codes. 22 and 23 store a decimal, 0 and 24..31 are LZ.
  // These are exact substrings, never palette indices
  // into a mutable game asset. Freeze their wire order across releases.
  const META_WORDS = ["", META_PREFIX, '{"l":{"l":{"legs":', ',"torso":', ',"collar":', ',"arms":',
    ',"skin":',',"hair":',',"shoes":',',"i":',',"nm":"',',"o":',',"s":',',"c":0,"sw":0}',
    '],"cars":[],"gone":[],"id":1}',',"build":"m"',',"build":"f"',',"hairStyle":"','},"s":null,"f":0', '},"s":',
    ',"shortSleeve":true',',"longHair":true',',"physique":"',',"age":',',"beard":"',',"f":0}',',"f":{"id":"',
    ',"c":{"torso":',',"legs":',',"g":"Pistol"',',"g":"',',"m":"',',"p":','{"i":','],"cars":[','],"gone":[],"id":1}',
    '],"gone":[','],"id":1}',',"name":"',',"tier":"',',"who":"',',"price":',',"drip":',',"footwear":"',
    ',"trade":"',',"worn":"',',"wornHex":',',"cap":true',',"cap":false',',"hat":"',',"capColor":',
    ',"colors":{"torso":',',"cut":"',',"accent":',',"mark":',',"denim":1',',"sheer":1',',"leg":"',',"formal":true',
    ',"style":"',',"stature":"',',"uniform":true',',"shirt":',',"tie":',',"kit":"',',"shades":true',',"earpiece":true',
    ',"m":{"name":"',',"value":',',"rarity":',',"color":',',"body":"',',"detailStyle":"',',"d":[',
    'short"','crop"','pony"','afro"','curly"','buzz"','bun"','long"','bob"','stubble"','average"','slim"','athletic"',
    'Bison ','Kotori ','Voltra ','Sentinel ','trade"','work"','street"','sneaker"','suit"','Street Clothes"','everybody"',
    ...[0x2b2b2b,0x2c3e5c,0x23262b,0xc9a23a,0xe8e6e0,0x8a939c,0x2f6bd6,0x6e2b33,0xeebd98,0xd8d8d8,
      0x33573b,0xc08a5a,0x121315,0x4a5568,0x6b4a32,0x5a3c28,0xe8b58c,0x2a2018,0x8a5a3a,0xd8a177,
      0xb8a070,0x1d2430,0xf0c39a,0x27374d,0x39414f,0x4a3526,0x2e4a6b,0x2d4a6b,0x241a14,0x08090c,
      0x17181c,0xf2cbb0,0xb5825a,0xa8744a,0xb67b52,0xa87049,0x9c6a45,0xbc855a,0xb0784e,0xc49870,
      0x7a4a2e,0x6b4028,0x101010,0xffffff,0xff7a1a].map(String)];
  function metaWord(s,i) {
    return s.charCodeAt(i) | s.charCodeAt(i+1)<<8 | s.charCodeAt(i+2)<<16 | s.charCodeAt(i+3)<<24;
  }
  const metaIndex = new Map();
  for(let i=1;i<META_WORDS.length;i++) {
    const key=metaWord(META_WORDS[i],0);
    if (!metaIndex.has(key)) metaIndex.set(key,[]);
    metaIndex.get(key).push(i);
  }
  for(const choices of metaIndex.values()) choices.sort((a,b)=>META_WORDS[b].length-META_WORDS[a].length);
  function packMeta(s, seeded) {
    if (!s.startsWith(META_PREFIX) || s.length > META_MAX || /[^\x20-\x7e]/.test(s)) return null;
    const input = seeded ? s : META_SEED + s;
    let out = "#" + String.fromCharCode((s.length >>> 14) | (seeded ? 64 : 0), (s.length >>> 7) & 127, s.length & 127);
    let start = seeded ? 0 : META_SEED.length;
    metaTable.fill(-1);
    for (let i=0; i+3<input.length; i++) {
      const word = metaWord(input,i);
      const h = Math.imul(word, 0x9e3779b1) >>> 20, prev = metaTable[h], dist = i-prev;
      metaTable[h] = i;
      if (i < start) continue;
      let n = 0;
      if (prev >= 0 && dist <= 16383) {
        const limit = Math.min(seeded ? 139 : 162,input.length-i);
        while (n < limit && input.charCodeAt(prev+n) === input.charCodeAt(i+n)) n++;
      }
      const choices=seeded && metaIndex.get(word);
      if (choices) {
        let code=0;
        for (const j of choices) if (input.startsWith(META_WORDS[j],i)) { code=j; break; }
        // A short greedy match often swallows the next key's prefix.
        // Favor the static code unless LZ covers several more fields.
        if (code && n<=META_WORDS[code].length+18) {
          out += input.slice(start,i);
          out += code<20 ? String.fromCharCode(code) : String.fromCharCode(20+((code-20)>>>7),(code-20)&127);
          start=i+META_WORDS[code].length;
          continue;
        }
      }
      // A custom color or a character seed is often a long decimal.
      // Keep leading zeros literal so even substrings of IDs are lossless.
      if (seeded && n<5 && (word&255)>=49 && (word&255)<=57) {
        let value=0;
        for (let j=i;j<i+10 && j<input.length;j++) {
          const digit=input.charCodeAt(j)-48;
          if (digit<0 || digit>9) break;
          value=value*10+digit;
        }
        if (value>=100000) {
          out+=input.slice(start,i);
          out+=value<268435456 ? String.fromCharCode(22) : String.fromCharCode(23,Math.floor(value/268435456));
          out+=String.fromCharCode(value>>>21&127,value>>>14&127,value>>>7&127,value&127);
          start=i+String(value).length;
          continue;
        }
      }
      if (n < (seeded ? 5 : 4)) continue;
      out += input.slice(start,i);
      const long=seeded ? 12 : 35;
      out += n < long ? String.fromCharCode(n+32-long, dist>>>7, dist&127)
                     : String.fromCharCode(0, n-long, dist>>>7, dist&127);
      start = i+n;
    }
    out += input.slice(start);
    return out.length < s.length ? out : null;
  }
  function unpackMeta(s) {
    if (!worldDecoder || s[0]!=="#" || s.length < 5 || s.length > META_MAX || /[^\x00-\x7f]/.test(s)) return null;
    const seeded=s.charCodeAt(1)&64;
    const size = (s.charCodeAt(1)&63)<<14 | s.charCodeAt(2)<<7 | s.charCodeAt(3);
    if (size < s.length || size > META_MAX || size > (s.length-4)*41) return null;
    const offset=seeded ? 0 : META_SEED.length;
    const bytes = new Uint8Array(offset + size);
    let p = 0;
    for (;p<offset;p++) bytes[p]=META_SEED.charCodeAt(p);
    for (let i=4; i<s.length;) {
      const c = s.charCodeAt(i++);
      if (c>=32) { bytes[p++]=c; continue; }
      if (seeded && c && c<24) {
        let word;
        if (c<22) word=META_WORDS[c<20 ? c : 20+(c-20)*128+s.charCodeAt(i++)];
        else {
          let value=0;
          for(let j=0;j<c-18;j++) value=value*128+s.charCodeAt(i++);
          if (!(value>=100000 && value<=9999999999)) return null;
          word=String(value);
        }
        if (!word || p+word.length>bytes.length) return null;
        for(let j=0;j<word.length;j++) bytes[p++]=word.charCodeAt(j);
        continue;
      }
      const long=seeded ? 12 : 35;
      const n = c ? c+long-32 : s.charCodeAt(i++)+long;
      if (i+2>s.length || p+n>bytes.length) return null;
      const dist = s.charCodeAt(i++)<<7 | s.charCodeAt(i++);
      if (!dist || dist>p) return null;
      for (let j=0;j<n;j++,p++) bytes[p]=bytes[p-dist];
    }
    if (p!==bytes.length) return null;
    const out = worldDecoder.decode(bytes.subarray(offset));
    return out.startsWith(META_PREFIX) ? out : null;
  }

  // A guest can confirm an immutable world dictionary on the quick channel.
  // Never wait for an ACK, or depend on the preceding packet. If confirmations
  // dry up, send self-contained packets again. Full sequence numbers distinguish
  // reused slots even after a long delay. Stop seeding before varint wrap.
  const ROW_SEQ_MAX = 0x7ffffff, ROW_HISTORY = 128, ROW_BASE = 32, ROW_SEED = 16;
  const ROW_SLOTS = 1024, ROW_FIRST = ROW_SLOTS * 9;
  function rowHistory() {
    const frames = new Array(8);
    let scratch;
    return {
      sent:0, confirmed:0, wait:0, reply:null,
      find(seq) {
        const frame = frames[seq & 7];
        return frame && frame.seq === seq ? frame.rows : null;
      },
      ack(s) {
        if (typeof s !== "string" || s.length > 11 || !/^\$w[1-9]\d*$/.test(s)) return;
        const seq = +s.slice(2);
        if (seq > this.confirmed && seq <= this.sent && this.find(seq)) this.confirmed = seq;
      },
      begin(seq, base) {
        const prior = frames[seq & 7];
        if (prior && prior.seq >= seq) return null;
        if (!scratch) scratch = new Int32Array(ROW_FIRST + 3);
        if (base) scratch.set(base);
        else scratch.fill(0);
        return scratch;
      },
      finish(seq) {
        const slot = seq & 7, prior = frames[slot];
        frames[slot] = {seq, rows:scratch};
        scratch = prior && prior.rows;
      }
    };
  }

  // Nine words per slot: tagged ID (zero means empty), seven quantized
  // fields and the next ID in that list. A collision only costs compression.
  // No retained references to mutable simulation rows or decoded arrays.
  function rememberRow(table, link, slot, key, id, x, z, h, s, flags, hp, y) {
    table[link]=id+1;
    table[slot]=key; table[slot+1]=x; table[slot+2]=z;
    table[slot+3]=h; table[slot+4]=s; table[slot+5]=flags;
    table[slot+6]=hp; table[slot+7]=y; table[slot+8]=0;
  }

  // Low values dominate both row masks and zigzag deltas. A fixed
  // prefix code costs no dictionary bytes and can be skipped on expansion.
  // Five 4-bit, eleven 5-bit, sixteen 7-bit and 224 10-bit symbols exactly
  // fill the 1024 decoding slots. The first six header bytes stay readable.
  const ROW_BITS=64, rowPacked=new Uint8Array(60000);
  const rowCode=new Uint16Array(256), rowWidth=new Uint8Array(256), rowByte=new Uint8Array(1024);
  rowWidth.fill(10); rowWidth.fill(7,0,32);
  for (const x of [0,3,5,7,8,14,15,16,20,22,30]) rowWidth[x]=5;
  for (const x of [1,2,4,6,18]) rowWidth[x]=4;
  let rowPrefix=0;
  for (const n of [4,5,7,10]) for (let x=0;x<256;x++) if (rowWidth[x]===n) {
    rowCode[x]=rowPrefix>>>(10-n);
    rowByte.fill(x,rowPrefix,rowPrefix+(1<<(10-n)));
    rowPrefix+=1<<(10-n);
  }
  function packRowBits(bytes,end) {
    let at=8, bits=0, n=0;
    for (let i=6;i<end;i++) {
      const x=bytes[i], w=rowWidth[x];
      bits=bits<<w|rowCode[x]; n+=w;
      while (n>=8) { n-=8; rowPacked[at++]=bits>>>n; }
      if (at>=end) return null;
    }
    if (n) rowPacked[at++]=bits<<(8-n);
    if (at>=end) return null;
    rowPacked.set(bytes.subarray(0,6));
    rowPacked[1]|=ROW_BITS|ROW_HISTORY;
    rowPacked[6]=end; rowPacked[7]=end>>>8;
    return rowPacked.subarray(0,at);
  }
  function unpackRowBits(bytes) {
    const end=bytes[6]|bytes[7]<<8;
    if (end<=bytes.length || end>60000 || end-6>(bytes.length-8)*2) return null;
    const raw=_unpackChars;
    raw.set(bytes.subarray(0,6));
    let at=8, bits=0, n=0;
    for (let i=6;i<end;i++) {
      while (n<10 && at<bytes.length) { bits=bits<<8|bytes[at++]; n+=8; }
      const x=rowByte[(n<10 ? bits<<(10-n) : bits>>>(n-10))&1023];
      n-=rowWidth[x];
      if (n<0) return null;
      raw[i]=x;
    }
    return at===bytes.length && n<8 && !(bits&((1<<n)-1)) ? raw.subarray(0,end) : null;
  }

  // The packet-local version uses deltas from the previous row in the
  // same list. With a confirmed base, predict the next ID from list order
  // and the remaining fields from that entity. All corrections are exact.
  const WORLD_KEYS = new Set(["t","n","pd","cp","cr","w","sky","day","id"]);
  const ROW_LIMIT = 4096;
  // Two sizes of the same rows. Marker 0: places in tenths of a metre, all an older guest
  // reads. Marker 252 (worldFine): hundredths. A walker covers 14 cm between two snapshots:
  // in tenths he went 10, 20, 10, 20 and was drawn hurrying and dawdling all his way.
  const ROW_FINE = 252;
  function packRows(m, history, independent, fine) {
    const G1 = fine ? 100 : 10, GY = fine ? 50 : 20;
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
    bytes[0] = fine ? ROW_FINE : 0; // 1 is packed JSON and 2..50 are on-foot samples.
    bytes[1] = 0;
    for (let i=0; i<4; i++) bytes[at++] = m.n >>> (i*8);
    function field(v, scale, bit) {
      if (v === undefined) return true;
      if (!fits(v, scale, 1 << 26)) return false;
      bytes[1] |= bit; put(Math.round(v * scale)); return true;
    }
    if (!field(m.w,1,1) || !field(m.sky,100,2) || !field(m.day,100000,4) || !field(m.id,1,8)) return null;
    const count=m.pd.length + m.cp.length + m.cr.length;
    const active=history && count && history.sent < ROW_SEQ_MAX;
    const ref=active && !independent && history.sent-history.confirmed < 4 ? history.confirmed : 0;
    const base=ref && history.find(ref);
    // Stagger dictionary refreshes across the flight and city update
    // cycles. Let the last seed join the confirmed history first, or the
    // first large snapshot can disappear on a high-latency connection.
    // After a lost ACK, seed again without delaying any world updates.
    const due=active && (history.wait<=0 || (count>=100 && history.wait<=1));
    const seed=due && (history.sent===history.confirmed || history.wait<=-4) ? history.sent+1 : 0;
    const next=seed && history.begin(seed,base);
    function moveCost(v) { return v===0 ? 0 : v>=-64 && v<64 ? 1 : 2; }
    let floor=at;
    if (base || seed) bytes[1]|=ROW_HISTORY;
    if (base) { bytes[1]|=ROW_BASE; put(ref); }
    if (seed) { bytes[1]|=ROW_SEED; put(seed); }
    function rows(list, kind) {
      const car=kind===2;
      let link=ROW_FIRST+kind;
      const len = car ? 5 : 7;
      let id=0, x=0, z=0, h=0, s=0, flags=0, hp=100, y=0;
      put(list.length); floor++;
      for (const r of list) {
        if (at > bytes.length - 36 || !Array.isArray(r) || (r.length !== len && r.length !== len+1)) return false;
        const ni=r[0], nx=Math.round(r[1]*G1), nz=Math.round(r[2]*G1), nh=Math.round(r[3]*100), ns=Math.round(r[4]*10);
        const nf=car?0:r[5], np=car?100:r[6], ny=r.length===len?0:Math.round(r[len]*GY);
        if (!Number.isInteger(ni) || ni<0 || ni>0xffffff || typeof r[1]!=="number" || typeof r[2]!=="number" || nh/100!==r[3] || ns/10!==r[4] || !Number.isInteger(nf) || !Number.isInteger(np) ||
            (r.length>len && typeof r[len]!=="number") ||
            !(Math.max(Math.abs(nx),Math.abs(nz),Math.abs(nh),Math.abs(ns),Math.abs(nf),Math.abs(np),Math.abs(ny))<=0xffffff)) return false;
        let mask=0;
        const slot=(ni & (ROW_SLOTS-1))*9, key=(kind+1)*0x1000000+ni;
        let expected=id+1;
        if (base) {
          // Lower bound on packet-local size. Repack marginal cases without
          // a dependency; discontinuous changes (teleports, new areas) can
          // be cheaper in the packet-local representation.
          if (!seed) floor+=1+(ni!==id+1)+moveCost(nx-x)+moveCost(nz-z)+(nh!==h)+(ns!==s)+(nf!==flags)+(np!==hp)+(ny!==y);
          if (base[link]) expected=base[link]-1;
          if (base[slot]===key) {
            x=base[slot+1]; z=base[slot+2]; h=base[slot+3]; s=base[slot+4];
            flags=base[slot+5]; hp=base[slot+6]; y=base[slot+7];
          }
        }
        if (next) rememberRow(next,link,slot,key,ni,nx,nz,nh,ns,nf,np,ny);
        link=slot+8;
        const tag=at++;
        if (ni!==expected) { mask|=1; put(ni-id); }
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
    if (!rows(m.pd,0) || !rows(m.cp,1) || !rows(m.cr,2))
      return base ? packRows(m,history,true,fine) : null;
    if (base && !seed && at>=floor) return packRows(m,history,true,fine);
    if (seed) {
      history.finish(seed);
      history.sent=seed;
      history.wait=2+(seed&1);
    } else if (active) history.wait--;
    return (active && at>=32 && packRowBits(bytes,at)) || bytes.subarray(0,at);
  }
  function unpackRows(bytes, history) {
    if (history) history.reply=null;
    const fine = bytes[0]===ROW_FINE, G1 = fine ? 100 : 10, GY = fine ? 50 : 20;
    if ((bytes[0]!==0 && !fine) || bytes.length<9 || bytes.length>60000) return null;
    const mode=bytes[1]&240;
    if (mode && (!history || !(mode&ROW_HISTORY) || !(mode&(ROW_BASE|ROW_SEED|ROW_BITS)))) return null;
    if (mode&ROW_BITS) {
      bytes=unpackRowBits(bytes);
      if (!bytes) return null;
    }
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
    const ref=mode&ROW_BASE ? get() : 0;
    const base=ref>0 && history.find(ref);
    if ((mode&ROW_BASE) && !base) return null;
    const seed=mode&ROW_SEED ? get() : 0;
    const next=seed>ref && history.begin(seed,base);
    if ((mode&ROW_SEED) && !next) return null;
    function rows(kind) {
      const car=kind===2;
      let link=ROW_FIRST+kind;
      const n=get();
      if (n<0 || n>left || at+n>bytes.length) return null;
      left-=n;
      const list=new Array(n);
      let id=0, x=0, z=0, h=0, s=0, flags=0, hp=100, y=0;
      for(let j=0;j<n;j++) {
        const k=bytes[at++];
        if (car && (k&96)) return null;
        id = k&1 ? id+get() : base && base[link] ? base[link]-1 : id+1;
        const slot=(id & (ROW_SLOTS-1))*9, key=(kind+1)*0x1000000+id;
        if (base && base[slot]===key) {
          x=base[slot+1]; z=base[slot+2]; h=base[slot+3]; s=base[slot+4];
          flags=base[slot+5]; hp=base[slot+6]; y=base[slot+7];
        }
        if (k&2) x+=get();
        if (k&4) z+=get();
        if (k&8) h+=get();
        if (k&16) s+=get();
        if (k&32) flags+=get();
        if (k&64) hp+=get();
        if (k&128) y+=get();
        if (at>bytes.length || id<0 || id>0xffffff ||
            Math.max(Math.abs(x),Math.abs(z),Math.abs(h),Math.abs(s),Math.abs(flags),Math.abs(hp),Math.abs(y))>0xffffff) return null;
        if (next) rememberRow(next,link,slot,key,id,x,z,h,s,flags,hp,y);
        link=slot+8;
        const r = car ? [id,x/G1,z/G1,h/100,s/10] : [id,x/G1,z/G1,h/100,s/10,flags,hp];
        if (y) r.push(y/GY);
        list[j]=r;
      }
      return list;
    }
    m.pd=rows(0); m.cp=rows(1); m.cr=rows(2);
    if (!m.pd || !m.cp || !m.cr || at!==bytes.length) return null;
    if (seed) {
      history.finish(seed);
      history.reply="$w"+seed;
    }
    return m;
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

  // The relay already groups movement on busy links. For peers that opt in,
  // use a previous sample of the SAME player, but only after this particular
  // recipient has decoded it. Missing ACKs merely cost bytes. The two rings
  // are per connection, never persist across rejoins, and check the full
  // serial before reading a slot. A stale packet cannot evict a newer base.
  function stateHistory() {
    const ring = new Array(128), bases = new Map();
    let head = 0, mask = 0, lastReply = -Infinity;
    function pack(parts, size) {
      // Stop using the extension instead of wrapping an active serial.
      if (head === 0xffffffff || size + 4 > 1060) return null;
      const seq = ++head, out = new Uint8Array(size + 4);
      out[0] = 254;
      new DataView(out.buffer).setUint32(1, seq);
      let p = 5;
      for (const part of parts) {
        const base = bases.get(part[2] * 256 + part[3]);
        const start = p;
        if (base && part.length <= 64 && part.length === base.part.length && seq - base.seq <= 96) {
          // Zero, distance, entry, changed blocks, then one byte mask
          // and the changed values for each nonempty block of eight.
          out[p++] = 0; out[p++] = seq - base.seq; out[p++] = base.index;
          const blocks = p++;
          out[blocks] = 0;
          for (let i = 0; i < part.length && p < start + part.length; i += 8) {
            const at = p++;
            let edits = 0;
            for (let j = i; j < Math.min(i + 8, part.length); j++) {
              if (base.part[j] === part[j]) continue;
              edits |= 1 << (j - i);
              out[p++] = part[j];
            }
            if (edits) { out[blocks] |= 1 << (i >> 3); out[at] = edits; }
            else p--;
          }
        }
        if (p === start || p >= start + part.length) {
          p = start; out[p++] = part.length; out.set(part,p); p += part.length;
        }
      }
      ring[seq & 127] = { seq, parts: parts.slice() };
      return out.subarray(0,p);
    }
    function ack(s) {
      if (s.length > 22) return;
      const split = s.indexOf("/", 2);
      if (split < 3) return;
      const seq = Number(s.slice(2,split)), seen = Number(s.slice(split+1));
      if (!Number.isInteger(seq) || seq > head || seq <= head - 96 || !Number.isInteger(seen)) return;
      for (let i = 0; i < 32 && i < seq; i++) {
        if (!(seen & (1 << i))) continue;
        const slot = ring[(seq-i) & 127];
        if (slot?.seq !== seq-i) continue;
        for (let index = 0; index < slot.parts.length; index++) {
          const part = slot.parts[index], id = part[2]*256 + part[3];
          if ((bases.get(id)?.seq || 0) >= slot.seq) continue;
          if (bases.size >= 16 && !bases.has(id)) bases.delete(bases.keys().next().value);
          bases.set(id,{ seq:slot.seq, part, index });
        }
      }
    }
    function unpack(bytes) {
      if (bytes.length < 7 || bytes.length > 1060 || bytes[0] !== 254) return null;
      const seq = new DataView(bytes.buffer,bytes.byteOffset).getUint32(1);
      if (!seq || head - seq >= 128 || ring[seq & 127]?.seq === seq) return null;
      const parts = [], states = [];
      for (let i = 5; i < bytes.length;) {
        if (parts.length >= 16) return null;
        const size = bytes[i++];
        let part;
        if (size) {
          if (i + size > bytes.length) return null;
          part = bytes.subarray(i,i+size); i += size;
        } else {
          const back = bytes[i++], index = bytes[i++], blocks = bytes[i++];
          const slot = ring[(seq-back) & 127];
          if (!back || back > 96 || slot?.seq !== seq-back || !slot.parts[index]) return null;
          part = slot.parts[index].slice();
          if (part.length > 64 || blocks >> Math.ceil(part.length/8)) return null;
          for (let b = 0; b < 8; b++) {
            if (!(blocks & (1 << b))) continue;
            const changes = bytes[i++];
            if (!changes) return null;
            for (let j = 0; j < 8; j++) {
              if (!(changes & (1 << j))) continue;
              if (b*8+j >= part.length) return null;
              part[b*8+j] = bytes[i++];
            }
          }
          if (i > bytes.length) return null;
        }
        const state = unpackState(part);
        if (!state) return null;
        parts.push(part); states.push(state);
      }
      ring[seq & 127] = { seq, parts };
      if (seq > head) {
        mask = seq-head >= 32 ? 0 : mask << (seq-head);
        head = seq;
      }
      if (head-seq < 32) mask |= 1 << (head-seq);
      return states;
    }
    function reply(now) {
      if (!head || now - lastReply < 210) return null;
      lastReply = now;
      return "$s" + head + "/" + (mask >>> 0);
    }
    return { pack, unpack, ack, reply };
  }

  /* A PeerJS connection with its second channel. "negotiated": both ends make it under one
     number, so PeerJS, which takes every announced channel for a connection, never sees it. */
  /* THE HOST'S HAND. What one guest does reaches another through the host's page, and
     that page is in the middle of a picture most of the time: a long one held up everybody's
     steps and shots. So the host's quick lines live in a worker of their own. It says at once
     to the others what comes from one of them (where he is; his shots and blows, which carry
     a number of their own, "race"), and gives everything to the page as before. The page
     then leaves out only what has been said. A browser that cannot give a line away
     keeps it on the page. From six players on the page puts words together, and it stays so. */
  function handWork(self) {
    const lines = new Map(); let told = false;
    const tell = function () { told = false; const l = []; for (const [k, L] of lines) l.push(k, L.sent, L.q.bufferedAmount); self.postMessage({ buffer: l }); };
    const send = function (L, d) { try { L.q.send(d); return true; } catch (_) { return false; } };
    const pass = function (from, data) {
      if (!from.id || lines.size > 4) return null;
      let bytes = null, said = null, n = -1;
      if (typeof data !== "string") {
        bytes = new Uint8Array(data);
        if (bytes.length < 26 || bytes.length > 1060 || bytes[0] < 2 || bytes[0] > 50) return null;
        n = new DataView(data).getUint32(4); bytes = bytes.slice(); bytes[2] = from.id >> 8; bytes[3] = from.id;
      } else if (data.length > 900) return null;
      else if (data.startsWith("!p")) data = "^" + from.id + data;
      else if (data.startsWith('{"t":"state"')) {              // (what the short form has no room for: a shield, a snowboard)
        let m; try { m = JSON.parse(data); } catch (_) { return null; }
        if (m.t !== "state" || !Number.isFinite(m.n)) return null;
        n = m.n; m.id = from.id; data = JSON.stringify(m);
      } else return null;
      if (n >= 0) { if (n <= from.n && n > from.n - 5000) return null; from.n = n; said = []; }
      for (const [k, L] of lines) {
        if (L === from || !L.id || L.q.readyState !== "open" || L.q.bufferedAmount > 1600 || (bytes ? !L.states || (bytes[1] & 96) && !L.rides : !said && !L.words)) continue;
        if (send(L, bytes || data) && said) said.push(k);
      }
      return said;
    };
    self.onmessage = function (e) {
      const m = e.data; let L = lines.get(m.k);
      if (m.q) {
        const q = m.q; lines.set(m.k, L = { q, sent: 0, id: 0, n: -1, states: m.states, rides: m.rides, words: m.words });
        q.binaryType = "arraybuffer";
        q.onopen = function () { self.postMessage({ k: m.k, state: "open" }); };
        q.onclose = function () { lines.delete(m.k); self.postMessage({ k: m.k, state: "closed" }); };
        q.onmessage = function (e) { const d = e.data, said = pass(L, d); self.postMessage({ k: m.k, d, said }, typeof d === "string" ? [] : [d]); };
        if (q.readyState === "open") q.onopen();
      } else if (!L) return;
      else if (m.id) L.id = m.id;
      else { L.sent += m.d.length; send(L, m.d); if (!told) { told = true; self.setTimeout(tell, 0); } }
    };
  }
  let hand = null, handOff = false, lineNo = 0, said = null;       // (said: whom the hand has told already what the page is just hearing)
  const handed = new Map();
  function giveLine(q, meta) {
    if (handOff || typeof Worker !== "function") return q;
    const k = ++lineNo;
    try {
      if (!hand) {
        const url = URL.createObjectURL(new Blob(["(" + handWork + ")(self)"], { type: "text/javascript" }));
        hand = new Worker(url); URL.revokeObjectURL(url);
        hand.onmessage = function (e) {
          const m = e.data;
          if (m.buffer) { for (let i = 0; i < m.buffer.length; i += 3) { const l = handed.get(m.buffer[i]); if (l) { l.done = m.buffer[i + 1]; l.waits = m.buffer[i + 2]; } } return; }
          const l = handed.get(m.k); if (!l) return;
          if (m.state) { l.readyState = m.state; if (m.state === "closed") handed.delete(m.k); else if (l.onopen) l.onopen(); return; }
          said = m.said; try { if (l.onmessage) l.onmessage({ data: m.d }); } finally { said = null; }
        };
      }
      hand.postMessage({ k, q, states: meta.stateBytes === 1, rides: meta.rideBytes === 1, words: meta.passes === 1 }, [q]);
    } catch (_) { handOff = true; return q; }
    const l = {
      k, readyState: "connecting", sent: 0, done: 0, waits: 0, onopen: null, onmessage: null,
      get bufferedAmount() { return this.waits + this.sent - this.done; },
      send: function (d) {
        if (this.readyState !== "open") throw new Error("closed");
        this.sent += d.length;
        if (typeof d === "string") hand.postMessage({ k, d }); else { d = d.slice(); hand.postMessage({ k, d }, [d.buffer]); }
      },
      named: function (id) { hand.postMessage({ k, id }); },
    };
    handed.set(k, l);
    return l;
  }
  // What one guest may be told of another without the host's page having looked at it.
  function eligible(m, destination) {
    if (m.t === "state") return Array.isArray(m.p) && Number.isFinite(m.n);
    if (m.t !== "ev") return false;
    if (m.e === "airgun") return m.to === destination && !m.ai && Number.isSafeInteger(m.s) &&
      Number.isSafeInteger(m.n) && Array.isArray(m.b) && m.b.length === 6 && m.b.every(Number.isSafeInteger);
    if (m.e === "pvp") return m.to === destination && Number.isFinite(m.dmg);
    return m.e === "shots" && m.to == null && Array.isArray(m.l) && m.l.length === 1 &&
      Array.isArray(m.l[0]) && m.l[0][0] === 0 && Array.isArray(m.h) && !m.h.length;
  }
  // "^3!p12|..": what the third one said, by the host's hand.
  function passedOn(s, me, take) {
    const at = s.indexOf("!"), id = Number(s.slice(1, at));
    if (!(id > 0) || id === me) return;
    for (const part of s.slice(at + 1).split("\n!")) {
      let body = part.slice(part.indexOf("|") + 1), m;
      body = body[0] === "@" ? unpackDuel(body) : body[0] === "~" ? unpackEvent(body) : body;
      try { m = JSON.parse(body); } catch (_) { continue; }
      if (!m || m.t !== "ev" || !eligible(m, me) || !Number.isSafeInteger(m.race)) continue;
      m.id = id; take(JSON.stringify(m));
    }
  }

  function twoLines(c, take, guest, takeWorld, seat) {
    // The guest advertises in PeerJS metadata. The owner acknowledges in
    // welcome, so a new guest joining an older room keeps sending strings.
    const history = guest || c.metadata?.rowHistory === 1 ? rowHistory() : null;
    const poses = guest || c.metadata?.stateHistory === 1 ? stateHistory() : null;
    let rides = !guest && c.metadata?.rideBytes === 1;
    let events = !guest && c.metadata?.eventBytes === 1;
    let duels = events && c.metadata.duelBytes === 1;
    let compact = !guest && c.metadata && c.metadata.stateBytes === 1;
    const binary = !guest && c.metadata && c.metadata.worldBytes === 1;
    const meta = !guest && c.metadata?.metaBytes === 1;
    let q = null; try { q = c.peerConnection.createDataChannel("quick", { negotiated: true, id: 77, ordered: false, maxRetransmits: 0 }); } catch (e) {}
    if (q && !guest) q = giveLine(q, c.metadata || {});
    let me = 0;
    // The owner's uplink can carry over a thousand small state messages
    // a second in an eight-player room. Combine independent samples only
    // on an active link, leaving light traffic alone.
    const groups = !guest && c.metadata?.stateGroup === 1;
    // SCTP can report an empty application queue while packets are still
    // waiting in the OS or router. Compare arrival time with the best
    // transit time on this connection. The two clock origins cancel. A
    // long frame at either end holds up some of them, a full line every
    // one: so by the quickest of the last eight.
    let feedback = false, lastSample = -1, floor = Infinity, asked = -Infinity;
    const recent = []; let lastStamp = -1, pressure = 0, batchUntil = 0;
    function observeWorld(stamp) {
      if (!feedback || stamp <= lastStamp || !G.performance) return;
      const now = performance.now(), elapsed = now - lastSample;
      if (elapsed > 2500) { floor = Infinity; recent.length = 0; }
      lastSample = now; lastStamp = stamp;
      const lag = now - stamp;
      floor = Math.min(lag, floor + elapsed * 0.002);
      recent.push(lag); if (recent.length > 8) recent.shift();
      if (recent.length === 8 && Math.min(...recent) - floor > 28 && now - asked > 700 && q.readyState === "open") {
        asked = now;
        try { q.send("slow"); } catch (_) {}
      }
    }
    const caps = guest && seat && seat.said.caps;           // (what he said he reads when we first met)
    if (caps) { me = caps.id; compact = caps.stateBytes === 1; events = caps.eventBytes === 1; duels = caps.duelBytes === 1; rides = caps.rideBytes === 1; feedback = caps.stateGroup === 1; }
    const pending = [];
    // On a new burst the relay has neither an acknowledged baseline nor
    // delay feedback yet. Amortize headers until the first round trips.
    let ramp = 0, queuedWorld = null;
    let size = 1, busySince = -1, until = 0, sampleStart = 0, samples = 0;
    function flushState() {
      if (!pending.length) return;
      const delta = poses && G.CBZ.net?.tune?.stateHistory !== false && poses.pack(pending,size);
      let bytes = delta || (pending.length === 1 ? pending[0] : packGroup(pending, size));
      const world = queuedWorld;
      queuedWorld = null; pending.length = 0; size = 1;
      if (q.readyState !== "open" || q.bufferedAmount > 1600) return;
      // Keep the combined packet below our normal size limit. Both
      // sections remain independently decodable after a lost packet.
      if (world && delta && 3 + bytes.length + world.length <= 1060) {
        const joined = new Uint8Array(3 + bytes.length + world.length);
        joined[0] = 253; joined[1] = bytes.length >> 8; joined[2] = bytes.length;
        joined.set(bytes,3); joined.set(world,3+bytes.length);
        bytes = joined;
      }
      try {
        q.send(bytes);
        if (world && bytes[0] !== 253) q.send(world);
      } catch (_) { /* discardable movement and world snapshots */ }
    }
    function congested() {
      // Duels never enter queueState (six or more players). Honour the
      // receiver's delay report there too, skipping only the third copy
      // of an unpaired tracer. Both hit paths and the hit retry stay live.
      if (duels && pressure && performance.now() < pressure) return true;
      if ((batchUntil || ramp) && performance.now() < Math.max(batchUntil,ramp)) return true;
      if (busySince < 0 || q.bufferedAmount < 1400) return false;
      const now = performance.now();
      return now < until && now - busySince >= 200;
    }
    function queueState(data, batch) {
      const now = performance.now();
      // A full moving room generates over 100 updates/s per guest. Start
      // sharing packet overhead before the first feedback round trip.
      // Only six or more players reach this function. Start collecting
      // bases at the third sample. Older peers only benefit from grouping
      // once enough senders are active to share a packet regularly.
      if (now - sampleStart > 70) { sampleStart = now; samples = 0; }
      if (++samples >= (poses ? 3 : 7)) {
        if (poses && now >= until) ramp = now + 1500;
        until = Math.max(until, now + 130);
      }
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
    // A stationary victim may send nothing for another 250 ms. Let a
    // health drop bypass the 9/33 ms movement batch and repeat it once
    // unless a newer pose superseded it. These are still disposable
    // snapshots, with the original stamp, never additional damage.
    const health = new Map();
    function hurt(data) {
      const id = (data[2] << 8) | data[3], hp = (data[24] << 8) | data[25];
      const n = ((data[4] << 24) | (data[5] << 16) | (data[6] << 8) | data[7]) >>> 0;
      let prior = health.get(id);
      if (!prior) {
        if (health.size >= 32) health.clear();
        health.set(id, {n, hp});
        return false;
      }
      if (n <= prior.n && n > prior.n - 5000) return false;
      const hit = hp < prior.hp;
      prior.n = n; prior.hp = hp;
      if (hit) setTimeout(function () {
        if (health.get(id) === prior && prior.n === n && q.readyState === "open" && q.bufferedAmount < 1600) {
          try { q.send(data); } catch (_) {}
        }
      }, 32);
      return hit;
    }
    const P = pair(function (s) {
      if (meta && G.CBZ.net?.tune?.metaBytes !== false) s = packMeta(s, c.metadata.metaSeed === 1) || s;
      if (seat) seat.put(s); else try { c.send(s); } catch (e) {}
    }, function (s, batch, cache) {
      if (!q || q.readyState !== "open") return false;
      const isWorld = s.charCodeAt(6) === 119 && s.startsWith('{"t":"world"');
      if (s.length > 60000) return isWorld ? "drop" : false;
      // Tight shed budget for bulky world snapshots so they never starve urgent
      // pvp, shots, or state packets; return "drop" (truthy) to avoid HoL on firm.
      if (q.bufferedAmount > (isWorld ? 12288 : 65536)) return "drop";
      try {
        let data;
        if (isWorld) data = binary && G.CBZ.net?.tune?.worldBytes !== false && packWorld(s);
        else if (compact && G.CBZ.net?.tune?.stateBytes !== false) {
          const ride = rides && G.CBZ.net?.tune?.rideBytes !== false;
          const key = ride ? "ride" : "plain";
          if (cache && key in cache) data = cache[key];
          else {
            data = packState(s, ride);
            if (cache) cache[key] = data;
          }
        }
        const urgent = duels && data && !isWorld && data.length <= 255 &&
          G.CBZ.net?.tune?.duelBytes !== false && hurt(data);
        if (!urgent && said && (data || s.startsWith('{"t":"state"')) && !isWorld && said.includes(q.k)) return true;
        if (!urgent && batch && groups && data && data.length <= 255 && !isWorld &&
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
          duels = welcome.duelBytes === 1;
          rides = welcome.rideBytes === 1;
          feedback = welcome.stateGroup === 1;
          me = welcome.id;
          if (seat) seat.met(welcome);
        } catch (_) {}
      }
      // (a blast from while the line was down: the wall is open, nobody is hurt by it now)
      if (seat && seat.late && s.startsWith("{") && /"e":"boom"/.test(s)) s = '{"late":1,' + s.slice(1);
      take(s);
    }, () => events, congested, () => duels && G.CBZ.net?.tune?.duelBytes !== false, seat && seat.said);
    if (seat) { const firm = P.firm; P.firm = function (s) { s = seat.hear(s); if (s) firm(s); }; }
    if (q && q.named) P.named = q.named;
    if (duels) P.duelBytes = 1;
    if (events) P.eventBytes = 1;
    if (groups) P.stateGroup = 1;
    if (rides && compact) P.rideBytes = 1;
    // The host's loopback already supplies a world object and the guest
    // can deliver objects. Stay off the JSON path for negotiated rooms.
    if (binary && c.metadata.worldRows === 1) P.sendWorld = function (msg) {
      // A long frame may put a newer world ahead of the timer. Its rows
      // can be disjoint from the previous update.
      if (queuedWorld) flushState();
      if (P.two() && q && q.readyState === "open" && G.CBZ.netQuick !== false &&
          G.CBZ.net?.tune?.worldBytes !== false && G.CBZ.net?.tune?.worldRows !== false) {
        if (q.bufferedAmount > (batchUntil && performance.now() < batchUntil ? 1500 : 12288)) return false;
        const data = packRows(msg, G.CBZ.net?.tune?.rowHistory === false ? null : history, false, c.metadata.worldFine === 1);
        if (data) {
          if (poses && pending.length && !queuedWorld && data.length <= 740 &&
              G.CBZ.net?.tune?.stateHistory !== false && G.CBZ.net?.tune?.bundleWorld !== false) {
            queuedWorld = data.slice(); // packRows reuses its scratch buffer
            return;
          }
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
        if (seat) seat.heard();
        if (!guest && typeof e.data === "string") {
          if (history && e.data.startsWith("$w")) { history.ack(e.data); return; }
          if (poses && e.data.startsWith("$s")) { poses.ack(e.data); return; }
        }
        if (groups && e.data === "slow") { pressure = performance.now() + 4000; return; }
        if (guest && typeof e.data === "string" && e.data[0] === "^") passedOn(e.data, me, take);
        else if (typeof e.data === "string") P.quick(e.data);
        else if (e.data instanceof ArrayBuffer) {
          let bytes = new Uint8Array(e.data), world;
          if (guest && bytes[0] === 253) {
            const split = 3 + (bytes[1] << 8) + bytes[2];
            if (bytes.length > 1060 || bytes[3] !== 254 || (bytes[split] !== 0 && bytes[split] !== ROW_FINE)) return;
            world = bytes.subarray(split);
            bytes = compact ? bytes.subarray(3,split) : world;
          }
          if (guest && compact && (bytes[0] === 255 || bytes[0] === 254)) {
            const states = bytes[0] === 255 ? unpackGroup(bytes) : poses.unpack(bytes);
            if (states && bytes[0] === 254) {
              const ack = poses.reply(performance.now());
              if (ack && q.readyState === "open") try { q.send(ack); } catch (_) {}
            }
            if (states) for (const state of states) P.quick(state);
            if (!world) return;
            bytes = world;
          }
          if (guest && (bytes[0] === 0 || bytes[0] === ROW_FINE)) {
            const m = unpackRows(bytes, history);
            if (m) {
              if (history?.reply && q.readyState === "open") {
                try { q.send(history.reply); } catch (_) {}
                history.reply = null;
              }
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
    P.stop = function () { health.clear(); queuedWorld = null; pending.length = 0; if (q) q.onopen = q.onmessage = null; stop(); };
    P.close = function (drain) {
      P.stop();
      const close = function () { try { c.close(); } catch (e) {} };
      // Deliver the owner's final reliable message before tearing down
      // SCTP. The room is already closed to new messages and connections.
      if (drain && !guest) setTimeout(close, 200);
      else close();
    };
    return P;
  }

  /* ONE SEAT, WHATEVER LINE LEADS TO IT. A phone that is locked, goes from Wi-Fi to the
     mobile net or stands in a lift loses its line; its player is still in the room. So the
     seat is kept and he comes back to it by a new line: the same number, the same place, nobody
     else hears of it. What must not be lost (a car given, a wall gone, words) is counted by
     both ends, kept until the other says he has it, and said again on the next line. What only
     mattered at the moment (a shot, a blow) is not said late.
       "$a12"            I have twelve of yours (once a second: that also says the line lives)
       "$late" "$now"    what stands between them is old
       "-"               one there was that nobody needs any more
       "$new"            I do not know you (the page there was loaded again): come in anew
     Only between two who both know this (metadata.seat, welcome.again); otherwise as before. */
  const GONE_MS = 6000;                    // a host not heard of for so long, whom the broker does not know either
  const QUIET = 3000, SEAT_MS = 300000, HOST_MS = 30000, HELD_MAX = 4e6;
  /* NOT ALL AT ONCE. The two channels share one line, and it takes only so much before the other end
     has answered: 24 KB on the sure one (thirty countries, a street of new faces) kept every step and
     shot off the line for half a second. So the sure one gets 24 bytes a ms, and a long word goes in
     pieces ("$+" there is more of it, "$=" the last): a second for those 24 KB, and nobody waits. What
     is more than that would carry in a second goes quicker: a town for one who is only coming in. */
  const PIECE = 1000, STEADY = 24, AT_ONCE = 2000;
  const PASSING = /"e":"(?:shots|shot|pvp|hit|nhurt|airgun|airhit|airtime|rocket|thrown|drop|burst|roundEnd|eye|rag|down|fall|sheet|ran)"/;
  const passing = function (s) {
    if (s.charCodeAt(0) === 33) return !/"e":"(?:boom|blast)"/.test(s);          // "!": an action, packed or not
    return PASSING.test(s) || /"e":"carReq"/.test(s) && !/"have":1/.test(s);
  };
  const clock = function () { return G.performance ? G.performance.now() : Date.now(); };
  function takeSeat(take, guest, takeWorld, knows, ended) {
    const out = [];                       // {s, t}: said, and not yet known to have come (t: when; long ago, if he was away)
    let base = 0, sent = 0, held = 0;     // how many he has; how many this line was given
    let got = 0, c = null, P = null, synced = true, at = clock(), silent = 0, tick = at, beat = at, over = false, aged = false, no = 0;
    let part = 0, rate = STEADY, purse = AT_ONCE, paid = at, due = 0, wait = 0, heardPart = "";
    const pieces = function () { return guest ? !!(seat.said.caps && seat.said.caps.pieces) : !!(c && c.metadata && c.metadata.pieces); };
    const raw = function (s) { if (c) try { c.send(s); } catch (e) {} };
    const away = function () { return !c || knows && clock() - at > QUIET; };
    function heard() {
      const was = away(); at = clock(); silent = 0;
      if (was) pump();
    }
    function pump(waited) {
      if (over || !c || !synced || away()) return;
      const now = clock();
      purse += (now - paid) * rate; paid = now;
      if (!waited && !wait) purse = Math.min(AT_ONCE, purse);                         // (saved up while there was nothing to say; a sleepy timer is made up for)
      while (sent < base + out.length) {
        if (purse <= 0) {
          rate = Math.max(rate, due / 1000);
          if (!wait) wait = setTimeout(function () { wait = 0; pump(true); }, 12);
          return;
        }
        const e = out[sent - base], old = knows && now - e.t > QUIET;
        if (!part && old !== aged) { aged = old; raw(old ? "$late" : "$now"); }
        let s = old && !part && (passing(e.s) || loose(e.s)) ? "-" : e.s;
        if (s.length - part > PIECE && pieces()) { s = "$+" + s.slice(part, part += PIECE); }
        else { if (part) s = "$=" + s.slice(part); part = 0; sent++; due -= e.s.length; }
        purse -= s.length; raw(s);
      }
      rate = STEADY; due = 0;
      if (aged) { aged = false; raw("$now"); }
      if (knows === false) { base = sent = 0; out.length = 0; held = 0; }      // (null: he has not said yet)
    }
    function end(why) {
      if (over) return;
      over = true; clearInterval(timer); clearTimeout(wait);
      const old = P; if (old) old.close();
      c = null; out.length = 0;
      ended(why);
    }
    const seat = {
      said: memory(), late: false, heard,
      put: function (s) {
        if (over) return;
        out.push({ s, t: away() ? -Infinity : clock() }); held += s.length; due += s.length;
        if (held > HELD_MAX) { end("lost"); return; }
        pump();
      },
      // "": it was between the two seats, not for the game
      hear: function (s) {
        heard();
        if (s.charCodeAt(0) === 36) {                                       // "$"
          if (s[1] === "+") { heardPart += s.slice(2); return ""; }
          if (s[1] === "=") { s = heardPart + s.slice(2); heardPart = ""; got++; return s; }
          if (s === "$late" || s === "$now") seat.late = s === "$late";
          else if (s === "$new") end("new");
          else if (/^\$a\d+$/.test(s)) {
            const n = +s.slice(2);
            if (n < base || n > base + out.length) return "";
            for (const e of out.splice(0, n - base)) held -= e.s.length;
            base = n; if (sent < n) { sent = n; part = 0; }
            if (!synced) { synced = true; sent = n; part = 0; due = held; pump(); }
          }
          return "";
        }
        got++;
        return s === "-" ? "" : s;
      },
      met: function (welcome) {
        seat.said.caps = welcome; knows = welcome.again === 1;
        if (!knows) pump();
      },
    };
    // Time asleep is not time without a word: a locked phone hears nothing and thinks nothing.
    const timer = setInterval(function () {
      const now = clock(); silent += Math.min(Math.max(0, now - tick), 500); tick = now;
      if (!knows || over) return;
      if (now - beat > 900) { beat = now; raw("$a" + got); }
      if (silent > (guest ? HOST_MS : SEAT_MS)) end("lost");
      else if (port.watch) port.watch(silent);
    }, 250);
    const port = {
      use: function (line, again) {
        const old = P;
        c = line; if (old) old.close();                                    // (closing says so at once: c is the new one by then)
        P = twoLines(line, take, guest, takeWorld, seat);
        at = clock(); silent = 0; seat.late = aged = false; heardPart = ""; part = 0;
        if (no && P.named) P.named(no);
        if (again) { synced = false; raw("$a" + got); }
        else for (const k of ["stateBytes", "eventBytes", "duelBytes", "rideBytes", "stateGroup"]) if (P[k]) port[k] = P[k];
        if (P.sendWorld) port.sendWorld = function (m) { return away() ? false : P.sendWorld(m); };
      },
      // (his number in the room: what the hand says of him bears it)
      named: function (id) { no = id; if (P && P.named) P.named(id); },
      from: function (line, d) { if (line === c && !over) P.firm(typeof d === "string" ? d : JSON.stringify(d)); },
      // said: he closed it himself. Otherwise the line is gone and he may come by another.
      lost: function (line, said) {
        if (line !== c || over) return;
        if (said || !knows) { end("left"); return; }
        c = null; P.stop();
      },
      send: function (s, batch, cache) {
        if (over) return;
        if (!away()) P.send(s, batch, cache);
        else if (!loose(s) && !passing(s)) seat.put(s);
      },
      buffered: function () { return away() ? 0 : P.buffered(); },
      compactReady: function () { return away() || P.compactReady(); },
      line: function () { return c; },
      silent: function () { return silent; },
      end,
      close: function (drain) {
        if (over) return;
        // (over for all: only the last word, that it is, counts now. Who goes himself leaves nothing unsaid.)
        if (drain && sent < base + out.length) raw(out[out.length - 1].s); else { purse = Infinity; pump(); }
        over = true; clearInterval(timer); clearTimeout(wait); out.length = 0;
        if (P) P.close(drain);
      },
    };
    if (knows) port.again = 1;
    return port;
  }
  // A line's own end is told from a line that broke: whoever closes says so while the way is still good.
  function follow(c, port) {
    let ice = ""; try { ice = c.peerConnection.iceConnectionState; } catch (e) {}
    c.on("iceStateChanged", function (s) { ice = s; });
    const gone = function () { port().lost(c, ice === "connected" || ice === "completed"); };
    c.on("close", gone); c.on("error", function () { port().lost(c, false); });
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
      send: function (m, others) {
        if (m.t === "ev" && (links.size || others > 1) && eligible(m, m.to)) m.race = ++seq;
        if (!links.size || (m.t !== "state" && m.t !== "ev")) return;
        let data;
        for (const [id, q] of links) {
          const ch = q.channel;
          if (!ch || ch.readyState !== "open" || ch.bufferedAmount > 4096 || !eligible(m, id)) continue;
          if (!data) {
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
    const timer = setTimeout(function () { if (!up) sock.close(asHost ? "Bluetooth and Wi-Fi are off." : "They didn't answer."); }, 25000);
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
        else if (e.on === "close") { if (up) { done(); sock._down(); } else sock.close("The room's full."); }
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
       room:CODE             join that room
       room:host             create a room, roll the code
       room:CODE:host        create that room (a fresh code is rolled if taken)
       room:CODE:host:back   hold that room again; if somebody holds it by now, join him
       room:CODE:back        join it; if nobody holds it any more, hold it
     Returns the socket shape SYNCHRONOUSLY so net.js can attach its handlers
     before anything arrives — every real event is deferred past that.
     sock.gone, when it goes down by itself:
       "left"   the host closed the room       "lost"    nothing heard of him for half a minute
       "new"    his page was loaded again      "taken"   (host) another holds the room by now
     sock.seat is the key to his place in it. opts.was: the one he had before, which is
     given up as he comes in, or he would stand there twice. */
  function open(url, opts) {
    opts = opts || {};
    if (/^near:/i.test(url)) return openNear(url, opts);
    const sock = makeSocket();
    const parts = String(url || "").split(":");
    parts.shift();                                     // "room"
    let code = cleanCode(parts[0] === "host" ? "" : parts[0] || "");
    const asHost = parts.indexOf("host") > 0 || parts[0] === "host", back = parts.indexOf("back") > 0 && !!code;
    let peer = null, relay = null, handle = null, pulse = null;
    let opened = false, tried = "";
    // (the broker gives a name back to whoever shows the token it was taken with: a page loaded again holds its room again)
    const token = opts.token || newCode() + newCode() + newCode() + newCode();
    const timeout = setTimeout(function () {
      if (!opened) sock._fail(tried || (asHost
        ? "Could not reach the room service to open a room. Check the connection and try again."
        : "No room answered on code " + (code || "????") + ". Check the code, and check the owner still has the game open."));
    }, opts.timeoutMs || (back ? 40000 : 25000));
    const drop = function (p) { if (p) try { p.destroy(); } catch (e) {} };
    let leave = null;                                  // (what is still going when it comes to nothing)
    const fail = sock._fail;
    sock._fail = function (why) { fail(why); if (leave) leave(); drop(peer); peer = null; };

    function done() { opened = true; clearTimeout(timeout); }

    loadPeerJS().then(function (Peer) {
      if (sock.readyState === 3) return;
      if (asHost) startHost(Peer, 0);
      else startGuest(Peer);
    }).catch(function (e) {
      sock._fail("The multiplayer library didn't load (" + e.message + "). You can still play single player.");
    });

    /* ---- THE OWNER: a peer under a known id, the relay, and a loopback ---- */
    function startHost(Peer, tries) {
      if (!code || tries) code = newCode();
      sock.code = code; sock.token = token;
      const me = peer = spareWays(new Peer("cbz-" + code, Object.assign(peerOpts(), { token: token })), code, true);
      const seats = new Map();
      let again = null, wait = 250;
      // The broker is asked again slowly: offline, every try fails in the same millisecond.
      function reach(now) {
        clearTimeout(again);
        again = setTimeout(function () {
          if (peer !== me || sock.readyState === 3 || !me.disconnected) return;
          wait = Math.min(8000, wait * 2);
          try { me.reconnect(); } catch (e) {}
        }, now ? 0 : wait);
      }
      // A broker that still holds the name for a dead line of his gives it to his token, and
      // says nothing. Let go of it, it is free, and the next time it answers.
      if (back) setTimeout(function () { if (peer === me && !opened && sock.readyState === 0) { peer = null; drop(me); setTimeout(function () { if (!peer && sock.readyState === 0) startHost(Peer, 0); }, 300); } }, 6000);
      me.on("open", function () {
        wait = 250;
        if (opened) return;                            // (the broker is back: the room was never gone)
        done();
        if (opts.onCode) try { opts.onCode(code); } catch (e) {}
        const own = serve(sock, opts.roomName || ("ROOM " + code), Object.assign({}, opts, { direct: true }));
        relay = own.relay; handle = own.handle;
        // Slept: the line to the broker looks open and is dead, and nobody could come in or back.
        let last = clock();
        pulse = setInterval(function () { const now = clock(); if (now - last > 8000 && !me.disconnected) me.disconnect(); last = now; }, 1000);
        if (G.addEventListener) G.addEventListener("online", wake);
      });
      const wake = function () { wait = 250; if (me.disconnected) reach(true); else me.disconnect(); };
      leave = function () { clearTimeout(again); clearInterval(pulse); if (G.removeEventListener) G.removeEventListener("online", wake); };
      me.on("connection", function (c) {
        if (sock.readyState === 3) { c.close(); return; }
        let port = null;
        c.on("open", function () {
          if (!relay || port) return;
          const m = c.metadata || {}, key = typeof m.seat === "string" && m.seat.length < 65 ? m.seat : "";
          const known = key && seats.get(key), was = !known && typeof m.was === "string" && seats.get(m.was);
          if (was) was.end("left");
          if (known) { port = known; port.use(c, true); }
          else if (key && m.again) {
            try { c.send("$new"); } catch (e) {}
            setTimeout(function () { try { c.close(); } catch (e) {} }, 1000);
            return;
          } else {
            let h = null;
            port = takeSeat(function (s) { if (h) h.message(s); }, false, null, !!key, function () { seats.delete(key); if (h) h.gone(); });
            const close = port.close;                  // (put out by the relay: his key opens nothing any more)
            port.close = function (drain) { seats.delete(key); close(drain); };
            if (key) seats.set(key, port);
            port.use(c); h = relay.join(port);
          }
          follow(c, function () { return port; });
        });
        c.on("data", function (d) { if (port) port.from(c, d); });
      });
      me.on("error", function (err) {
        const t = err && err.type;
        if (peer !== me) return;
        if (t === "unavailable-id") {
          if (opened) { sock.gone = "taken"; sock.close(); return; }
          peer = null; drop(me);
          if (back) startGuest(Peer);                  // somebody holds it: he is the one to join
          else if (tries < 5) startHost(Peer, tries + 1);          // that code is taken; roll another
          else sock._fail(brokerText(t, err));
          return;
        }
        if (t === "peer-unavailable") return;          // a guest that gave up: not our problem
        if (!opened) { if (!back) sock._fail(brokerText(t, err)); else { peer = null; drop(me); setTimeout(function () { if (!peer && sock.readyState === 0) startHost(Peer, 0); }, 1500); } }
      });
      me.on("disconnected", function () {
        /* THE BROKER DROPPED US, NOT THE PLAYERS. Existing DataChannels are
           peer-to-peer and keep running; only NEW joins need the broker, so
           reconnect quietly instead of tearing the room down. */
        if (opened && peer === me && sock.readyState !== 3) reach(false);
      });
    }

    /* ---- A GUEST: one DataConnection to the owner, and another when that one breaks ---- */
    function startGuest(Peer) {
      if (!code) { sock._fail("That's not a room code. It should be four letters and numbers."); return; }
      sock.code = code;
      const key = sock.seat = newCode() + newCode() + newCode() + newCode() + newCode() + newCode();
      let line = null, next = 0, wait = 600;
      const port = takeSeat(function (s) { sock._in(s); }, true, sock._inObj, null, function (why) { sock.gone = why; finish(); });
      function finish() {
        port.close();
        sock._down();
        if (line) { line.stop(); line = null; }
        if (G.removeEventListener) G.removeEventListener("online", online);
        leave = null;
        // Closing the DataConnection alone leaves the guest's signalling
        // socket and keepalive running on every subsequent visit.
        const old = peer; peer = null; drop(old);
      }
      function dial(first) {
        // PeerJS otherwise fetches a broker-assigned ID before opening its socket.
        // Guest IDs never need to be human-readable or survive a reconnect.
        const id = "guest-" + (G.crypto && G.crypto.randomUUID ? G.crypto.randomUUID() : newCode() + newCode() + newCode() + newCode() + newCode() + newCode());
        const p = spareWays(new Peer(id, peerOpts()), code, false);
        let up = false, limit = 0;
        const it = { stop: function () { clearTimeout(limit); if (line === it) line = null; if (p !== peer) drop(p); } };
        const fail = function (why) {
          if (up || !first) { if (line === it) { it.stop(); next = clock() + wait; wait = Math.min(4000, wait * 1.6); } return; }
          if (opened || sock.readyState === 3) return;
          if (back) { if (peer === p) { tried = why; peer = null; leave(); drop(p); startHost(Peer, 0); } }
          else sock._fail(why);
        };
        if (first) peer = p;
        line = it;
        if (!first || back) limit = setTimeout(function () { fail("No room answered on code " + code + "."); }, 8000);
        p.on("open", function () {
          if (up || line !== it) return;
          const c = p.connect("cbz-" + code, { reliable: true, metadata: { code: code, seat: key, again: first ? undefined : 1, was: first && opts.was || undefined, worldBytes: worldDecoder ? 1 : 0, worldRows: 1, worldFine: 1, passes: 1, pieces: 1, rowHistory: 1, stateHistory: 1, metaSeed: 1, metaBytes: worldDecoder ? 1 : 0, stateBytes: 1, eventBytes: 1, duelBytes: 1, rideBytes: 1, stateGroup: 1 } });
          c.on("open", function () {
            if (up || line !== it) return;
            up = true; line = null; clearTimeout(limit);
            if (!first) {
              const old = peer; peer = p; wait = 600;
              port.use(c, true); follow(c, function () { return port; });
              drop(old);
              return;
            }
            done();
            port.use(c); follow(c, function () { return port; });
            sock._lines = port; sock.silent = port.silent; sock.lose = function () { port.end("lost"); };
            sock.send = port.send;
            if (G.RTCPeerConnection && c.peerConnection && c.peerConnection.getConfiguration) try {
              const cfg = c.peerConnection.getConfiguration();
              sock.links = shortcuts(sock, { iceServers: cfg.iceServers, iceTransportPolicy: cfg.iceTransportPolicy });
            } catch (_) { /* A browser without readable ICE settings stays on the host route. */ }
            Object.defineProperty(sock, "bufferedAmount", { get: port.buffered, configurable: true });
            sock.close = finish;
            sock._up();
          });
          c.on("data", function (d) { port.from(c, d); });
          c.on("error", function () {
            // The broker brought the two together and no way from one to the other was found.
            fail("These two connections won't reach each other directly. Put both on the same Wi-Fi, or switch one of them between Wi-Fi and mobile data, and join again.");
          });
          if (first) c.on("iceStateChanged", function (s) {
            if (s === "checking") tried = "Room " + code + " answered, but these two connections won't reach each other directly. Put both on the same Wi-Fi, or switch one of them between Wi-Fi and mobile data, and join again.";
          });
        });
        p.on("error", function (err) {
          const t = err && err.type;
          // (the broker has nobody of that name: his page is dead, not his line. A locked phone keeps its name)
          if (t === "peer-unavailable" && !first && port.silent() > GONE_MS) { port.end("lost"); return; }
          fail(t === "peer-unavailable"
            ? "There's no open room " + code + ". If the owner closed their tab, the room's gone."
            : brokerText(t, err));
        });
      }
      // The old line stays until the new one speaks. If it wakes first, the new one is let go.
      port.watch = function (silent) {
        if (silent < 600 && port.line()) { if (line) line.stop(); wait = 600; next = 0; return; }
        if ((silent > 1500 || !port.line()) && !line && clock() >= next) dial(false);
      };
      const online = function () { next = 0; if (opened && port.silent() > 400 && !line) dial(false); };
      if (G.addEventListener) G.addEventListener("online", online);
      leave = function () { leave = null; port.close(); if (line) line.stop(); if (G.removeEventListener) G.removeEventListener("online", online); };
      dial(true);
    }

    function brokerText(t, err) {
      if (t === "browser-incompatible") return "This browser doesn't support multiplayer (no WebRTC).";
      if (t === "network" || t === "server-error" || t === "socket-error" || t === "socket-closed") {
        return "Couldn't reach the room service. You need an internet connection to play online.";
      }
      if (t === "unavailable-id") return "That room code is already in use.";
      return "Peer-to-peer failed" + (t ? " (" + t + ")" : "") + (err && err.message ? ": " + err.message : ".");
    }

    sock.close = function () {
      clearTimeout(timeout);
      if (leave) leave();
      const draining = relay && relay.count() > 1;
      if (relay) { try { relay.closeAll("The room owner left."); } catch (e) {} relay = null; }
      if (handle) { try { handle.gone(); } catch (e) {} handle = null; }
      if (peer) {
        const old = peer; peer = null;
        if (draining) setTimeout(function () { drop(old); }, 240); else drop(old);
      }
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

  if (typeof module === "object" && module && module.exports) module.exports = Object.assign({ duelBytes: 1, packDuel, unpackDuel, eventBytes: 1, packEvent, unpackEvent, metaBytes: 1, packMeta, unpackMeta, stateHistory, rowHistory, takeSeat, packRows, unpackRows, packWorld, unpackWorld, packState, unpackState, packGroup, unpackGroup, twoLines, shortcuts }, API);
  G.CBZ = G.CBZ || {};
  G.CBZ.rooms = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
