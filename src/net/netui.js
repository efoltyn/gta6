/* ============================================================
   net/netui.js — the multiplayer face: a JOIN panel that appears
   on the title screen whenever the page is served by a CBZ game
   server (the link IS the server), and the RP chat box
   (T to talk, /me /do /ooc, server messages, join/leave).
   Pure DOM, builds itself, zero impact when offline/solo.
============================================================ */
(function () {
  "use strict";
  if (typeof window === "undefined" || !window.CBZ || !window.CBZ.net) return;
  if (typeof document === "undefined" || !document.body || !document.getElementById) return;
  const CBZ = window.CBZ;
  const net = CBZ.net;
  const g = CBZ.game;

  // ---- styles ---------------------------------------------------------------
  const css = document.createElement("style");
  css.textContent = [
    "#netJoin{position:absolute;right:18px;top:18px;z-index:60;width:300px;background:rgba(10,14,24,.92);border:1px solid #2c3a5c;border-radius:14px;padding:14px 16px;color:#dfe7f5;font-family:Fredoka,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.5)}",
    "#netJoin h3{margin:0 0 2px;font-size:18px;color:#8fd0ff;letter-spacing:.5px}",
    "#netJoin .motd{font-size:12.5px;color:#aab6cf;margin:0 0 8px;line-height:1.35}",
    "#netJoin .cnt{font-size:12px;color:#7fe0a0;margin-bottom:8px}",
    "#netJoin input,#netJoin select{width:100%;box-sizing:border-box;background:#101627;border:1px solid #31405f;border-radius:8px;color:#eef;padding:7px 9px;margin:3px 0 8px;font-family:inherit;font-size:14px}",
    "#netJoin label{font-size:11px;color:#8a96b0;text-transform:uppercase;letter-spacing:.8px}",
    "#netJoinBtn{width:100%;background:#2563eb;border:0;border-radius:9px;color:#fff;font-family:inherit;font-weight:600;font-size:16px;padding:9px 0;cursor:pointer}",
    "#netJoinBtn:hover{background:#3b76f0}",
    "#netJoinErr{color:#ff9b9b;font-size:12.5px;min-height:16px;margin-top:6px}",
    "#netChat{position:absolute;left:14px;bottom:118px;z-index:55;width:380px;max-width:44vw;font-family:Fredoka,sans-serif;pointer-events:none}",
    "#netChatLog{display:flex;flex-direction:column;gap:2px;max-height:200px;overflow:hidden;justify-content:flex-end}",
    "#netChatLog div{font-size:13.5px;line-height:1.3;color:#e8eefb;text-shadow:0 1px 2px #000,0 0 6px rgba(0,0,0,.6);opacity:.96;word-wrap:break-word}",
    "#netChatLog .k-me{color:#d6a6ff}#netChatLog .k-do{color:#ffce7a}#netChatLog .k-ooc{color:#9aa6bd}#netChatLog .k-sys{color:#ffe87a}#netChatLog .nm{color:#8fd0ff;font-weight:600}",
    "#netChatIn{display:none;margin-top:6px;pointer-events:auto;background:rgba(8,12,22,.9);border:1px solid #31405f;border-radius:8px;color:#eef;padding:7px 10px;width:100%;box-sizing:border-box;font-family:inherit;font-size:14px;outline:none}",
    "#netOnline{position:absolute;right:14px;top:12px;z-index:54;color:#9fd0ff;font-family:Fredoka,sans-serif;font-size:13px;text-shadow:0 1px 2px #000;display:none}",
  ].join("\n");
  document.head.appendChild(css);

  // ---- join panel -----------------------------------------------------------
  let info = null;
  const panel = document.createElement("div");
  panel.id = "netJoin";
  panel.style.display = "none";
  document.body.appendChild(panel);

  function namePref(v) {
    try { if (v != null) localStorage.setItem("CBZ_NET_NAME", v); return localStorage.getItem("CBZ_NET_NAME") || ""; } catch (e) { return ""; }
  }

  function count() { return info.players + "/" + info.maxPlayers + " online"; }
  function renderPanel() {
    if (!info) return;
    const roles = info.roles && info.roles.length ? info.roles : [{ id: "civ", label: "Civilian" }];
    panel.innerHTML =
      '<h3>' + esc(info.name) + "</h3>" +
      '<div class="motd">' + esc(info.motd || "") + "</div>" +
      '<div class="cnt">' + count() + "</div>" +
      "<label>Character name</label>" +
      '<input id="netName" maxlength="20" placeholder="Eli Cross" value="' + esc(namePref(null)) + '">' +
      "<label>Role</label>" +
      '<select id="netRole">' + roles.map(function (r) { return '<option value="' + esc(r.id) + '">' + esc(r.label || r.id) + "</option>"; }).join("") + "</select>" +
      (info.passworded ? "<label>Password</label><input id=\"netPass\" type=\"password\">" : "") +
      '<button id="netJoinBtn">Join</button>' +
      '<div id="netJoinErr"></div>';
    panel.querySelector("#netJoinBtn").addEventListener("click", join);
    panel.querySelector("#netName").addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") join(); });
    if (panel.querySelector("#netPass")) panel.querySelector("#netPass").addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") join(); });
  }

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }

  function join() {
    const err = panel.querySelector("#netJoinErr");
    const name = (panel.querySelector("#netName").value || "").trim();
    if (!name) { err.textContent = "Pick a character name first."; return; }
    namePref(name);
    err.textContent = "Connecting";
    panel.style.display = "none";
    net.connect({
      name, first: !info.players,
      role: panel.querySelector("#netRole").value,
      pass: panel.querySelector("#netPass") ? panel.querySelector("#netPass").value : "",
      onWelcome: function (m) {
        err.textContent = "";
        addLine("k-sys", "Connected to " + esc(m.server.name) + " · T to talk · /help for commands");
        if (m.server.motd) addLine("k-sys", esc(m.server.motd));
        online.style.display = "block";
        refreshOnline();
      },
      onError: function (reason) { err.textContent = reason || "Couldn't join."; if (g.state === "title") panel.style.display = "block"; },
    });
    // (the line is laid and the world is built at the same time: systems/state.js)
    // pressed before the last script is in: as soon as it is
    (function go() { if (CBZ.bootComplete) CBZ.enterRoom(); else setTimeout(go, 20); })();
  }

  // The lobby probe. Two things were wrong with it and both were visible in
  // the console on the live site:
  //
  // 1. THE PATH WAS ROOT-ABSOLUTE. "/api/info" resolves against the ORIGIN, so
  //    on GitHub Pages — where the game is served from /gta6/ — it asked
  //    https://efoltyn.github.io/api/info and got a 404 from the domain root.
  //    Relative to the page, it is a sibling of index.html.
  // 2. IT NEVER GAVE UP. A 404 is not a transient hiccup, it means there is no
  //    multiplayer server behind this build at all — but the 4 s interval kept
  //    asking forever, so a static deploy printed a fresh 404 every four
  //    seconds for as long as the title screen was open. That is the console
  //    spam. One failure now stops the poll; nothing else about multiplayer
  //    changes, because a build with no server has no lobby to show either way.
  const _loc = typeof location !== "undefined" ? location : null;
  const _host = (_loc && _loc.hostname) || "";
  const _search = (_loc && _loc.search) || "";
  /* server/server.js writes what it is into every page it serves (window.CBZ_MP_SERVER):
     the panel stands there with the page, no question asked first, and on the pages of one
     game too (frontier.html, gang-city.html), which never ask. */
  const _served = window.CBZ_MP_SERVER || null;
  const _wantMp = /[?&](mp|room|server|net)=/i.test(_search) || !!_served;
  const _staticHost = !_served && ( !_loc || _loc.protocol === "file:" ||
    /(?:^|\.)(?:github\.io|gitlab\.io|netlify\.app|vercel\.app|pages\.dev)$/i.test(_host) ||
    !!CBZ.START_MODE ||
    (!_wantMp && /[?&]mode=/i.test(_search)));
  let probeDead = _staticHost;
  function show(j) {
    if (!j || j.game !== "cell-block-z") return;
    const drawn = !!info; info = j;
    if (g.state !== "title" || net.active || net.joining) return;
    // (a name half typed stays: only the head count is new)
    if (drawn) panel.querySelector(".cnt").textContent = count(); else renderPanel();
    panel.style.display = "block";
  }
  function poll() {
    if (probeDead) return;
    fetch("api/info").then(function (r) {
      if (!r.ok) { probeDead = true; return null; }
      return r.json();
    }).then(show).catch(function () { probeDead = true; });
  }
  // (his save is asked for while he types: the world is not begun before it is known where he stands in it)
  if (_served) { show(_served); if (CBZ.cityWorldStoreReady && !CBZ.isMobileDevice) CBZ.cityWorldStoreReady(); } else if (!probeDead && g.state === "title") poll();
  setInterval(function () {
    if (net.active || net.joining) { panel.style.display = "none"; return; }
    if (g.state === "title") poll(); else panel.style.display = "none";
  }, 4000);

  // ---- chat -----------------------------------------------------------------
  const chat = document.createElement("div");
  chat.id = "netChat";
  chat.innerHTML = '<div id="netChatLog"></div><input id="netChatIn" maxlength="300" placeholder="say…  (/me /do /ooc /players /help)">';
  document.body.appendChild(chat);
  const log = chat.querySelector("#netChatLog");
  const inp = chat.querySelector("#netChatIn");

  const online = document.createElement("div");
  online.id = "netOnline";
  document.body.appendChild(online);
  function refreshOnline() {
    if (!net.active) { online.style.display = "none"; return; }
    online.textContent = "" + (net.server ? net.server.name : "server") + " · " + (net.players.size + 1) + " online";
  }

  function addLine(kind, html) {
    const d = document.createElement("div");
    if (kind) d.className = kind;
    d.innerHTML = html;
    log.appendChild(d);
    while (log.children.length > 9) log.removeChild(log.firstChild);
    d.style.transition = "opacity 1.2s";
    setTimeout(function () { if (!chatOpen) d.style.opacity = "0.25"; }, 14000);
  }

  net.on("chat", function (m) {
    const nm = esc(m.name);
    if (m.kind === "me") addLine("k-me", "* <span class='nm'>" + nm + "</span> " + esc(m.text));
    else if (m.kind === "do") addLine("k-do", "** " + esc(m.text) + " <span class='nm'>(" + nm + ")</span>");
    else if (m.kind === "ooc") addLine("k-ooc", "(( <span class='nm'>" + nm + ":</span> " + esc(m.text) + " ))");
    else addLine("", "<span class='nm'>" + nm + ":</span> " + esc(m.text));
  });
  net.on("sys", function (m) { addLine("k-sys", esc(m.text)); });
  net.on("join", function (m) {
    addLine("k-sys", esc(m.name) + " arrived in the city");
    if (CBZ.city && CBZ.city.note) CBZ.city.note("" + m.name + " joined", 2.2);
    refreshOnline();
  });
  net.on("leave", function (m) {
    const p = net.players.get(m.id);
    addLine("k-sys", (p ? esc(p.name) : "a player") + " left");
    refreshOnline();
  });
  net.on("host", function (m) { refreshOnline(); });
  net.on("deny", function (m) { addLine("k-sys", "" + esc(m.reason || "Removed from server")); });
  net.on("_offline", function () { refreshOnline(); addLine("k-sys", "Connection lost"); });

  let chatOpen = false;
  function openChat() {
    chatOpen = true;
    inp.style.display = "block";
    for (const d of log.children) d.style.opacity = "1";
    if (document.exitPointerLock) document.exitPointerLock();
    setTimeout(function () { inp.focus(); }, 0);
  }
  function closeChat(refocus) {
    chatOpen = false;
    inp.style.display = "none";
    inp.value = "";
    inp.blur();
    if (refocus && CBZ.requestLock) CBZ.requestLock();
  }

  addEventListener("keydown", function (e) {
    if (!net.active || g.mode !== "city" || g.state !== "playing" || chatOpen) return;
    if (e.key.toLowerCase() === "t" || (e.key === "Enter" && !e.repeat)) {
      e.preventDefault();
      openChat();
    }
  });
  inp.addEventListener("keydown", function (e) {
    e.stopPropagation();
    if (e.key === "Enter") {
      const text = inp.value.trim();
      if (text) net.chat(text);
      closeChat(true);
    } else if (e.key === "Escape") closeChat(true);
  });
  // the game's key state must never see chat keystrokes as held keys
  inp.addEventListener("keyup", function (e) { e.stopPropagation(); });
})();
