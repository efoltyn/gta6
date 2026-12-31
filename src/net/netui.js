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
    "#netJoin{position:fixed;right:max(12px,env(safe-area-inset-right));top:max(12px,env(safe-area-inset-top));z-index:160;box-sizing:border-box;max-height:80dvh;overflow:auto;width:min(326px,calc(100vw - 24px));background:rgba(10,14,24,.92);border:1px solid #2c3a5c;border-radius:14px;padding:14px 16px;color:#dfe7f5;font-family:Fredoka,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.5)}",
    "#netJoin h3{margin:0 0 2px;font-size:18px;color:#8fd0ff;letter-spacing:.5px}",
    "#netJoin .motd{font-size:12.5px;color:#aab6cf;margin:0 0 8px;line-height:1.35}",
    "#netJoin .cnt{font-size:12px;color:#7fe0a0;margin-bottom:8px}",
    "#netJoin input,#netJoin select{width:100%;box-sizing:border-box;background:#101627;border:1px solid #31405f;border-radius:8px;color:#eef;padding:10px 9px;margin:4px 0 9px;font-family:inherit;font-size:16px;min-width:0}",
    "#netJoin label{font-size:11px;color:#8a96b0;text-transform:uppercase;letter-spacing:.8px}",
    "#netJoin button:not(#netShut){width:100%;background:#2563eb;border:0;border-radius:9px;color:#fff;font-family:inherit;font-weight:600;font-size:16px;padding:9px 0;cursor:pointer}",
    "#netJoin button:not(#netShut):hover{background:#3b76f0}",
    "#netJoinErr{color:#ff9b9b;font-size:12.5px;min-height:16px;margin-top:6px}",
    "#netChat{position:absolute;left:14px;bottom:118px;z-index:55;width:380px;max-width:44vw;font-family:Fredoka,sans-serif;pointer-events:none}",
    "body:not(.touch) #netChat{bottom:158px}",                                   // (above the map: what was said ran straight across it)
    "#netChatLog{display:flex;flex-direction:column;gap:2px;max-height:200px;overflow:hidden;justify-content:flex-end}",
    "#netChatLog div{font-size:13.5px;line-height:1.3;color:#e8eefb;text-shadow:0 1px 2px #000,0 0 6px rgba(0,0,0,.6);opacity:.96;word-wrap:break-word}",
    "#netChatLog .k-me{color:#d6a6ff}#netChatLog .k-do{color:#ffce7a}#netChatLog .k-ooc{color:#9aa6bd}#netChatLog .k-sys{color:#ffe87a}#netChatLog .nm{color:#8fd0ff;font-weight:600}",
    "#netOnline{position:absolute;left:50%;top:max(8px,env(safe-area-inset-top));transform:translateX(-50%);z-index:54;color:#dfe7f5;font-family:Fredoka,sans-serif;font-size:13px;text-shadow:0 1px 2px #000;display:none;align-items:center;gap:10px;white-space:pre}",
    "#netInvite{pointer-events:auto;touch-action:manipulation;min-height:38px;border:1px solid #ffffff4d;border-radius:11px;padding:0 10px;background:#0e1521d9;color:white;font:600 14px Fredoka,sans-serif;cursor:pointer}#netInvite[hidden]{display:none}#netOnline{font-size:14px;gap:7px}#netJoin button:not(#netShut){min-height:44px}#netCodeRow #netJoinBtn{width:auto;padding-inline:22px}#netCodeRow input{flex:1}",
    "#netTalk{pointer-events:auto;border:0;border-radius:999px;background:rgba(10,14,24,.62);color:#fff;font:600 14px Fredoka,sans-serif;min-width:62px;min-height:34px;padding:0 14px;cursor:pointer;touch-action:manipulation}#netTalk.on{background:#2fae62}",
    "#title #netDoor{color:#fff;border-color:rgba(255,255,255,.4)}",
    "#netShut{position:absolute;right:8px;top:6px;background:none;border:0;color:#aab6cf;font-size:24px;padding:4px 8px;cursor:pointer}#netCodeRow{display:flex;gap:8px;margin-top:8px}#netCodeRow input{margin:0;text-transform:uppercase;letter-spacing:3px}#netCodeRow button{margin:0}#netFound:not(:empty){display:grid;gap:8px;margin-top:8px}",
  ].join("\n");
  document.head.appendChild(css);

  // ---- the panel on the title -------------------------------------------------
  /* WHO IS THERE TO PLAY WITH, by what this page is:
       server   server/server.js serves it: that is the room (window.CBZ_MP_SERVER is on the page)
       near     the iPhone app: the phones round him, no internet (rooms.js openNear)
       room     any page in a browser: one hosts and gets four letters, the others type them (rooms.js)
     Pages of games that have no city have none of it. */
  let info = window.CBZ_MP_SERVER && window.CBZ_MP_SERVER.game === "cell-block-z" ? window.CBZ_MP_SERVER : null;
  const nearby = (function () { try { return !!window.webkit.messageHandlers.near; } catch (e) { return false; } })();
  const KIND = info ? "server" : nearby ? "near" : "room";
  // Leave joining to the recipient. Only the world seed and a four-character
  // code travel in an invitation. Keep the code out of HTTP request logs.
  const validCode = c => /^[A-HJ-NP-Z2-9]{4}$/.test(c);
  function invitedRoom() {
    if (KIND !== "room") return "";
    const c = new URLSearchParams(window.location?.hash?.slice(1)).get("room")?.toUpperCase();
    return validCode(c) ? c : "";
  }
  function inviteLink() {
    const u = new URL(window.location.href);
    u.search = "";
    if (Number.isFinite(CBZ.WORLD_SEED) && CBZ.WORLD_SEED !== 90210)
      u.searchParams.set("seed", CBZ.WORLD_SEED);
    u.hash = "room=" + code;
    return u.href;
  }
  /* THE PAGE WAS KILLED UNDER HIM (a phone short of memory). This tab still knows which room he was
     in: its letters stand in the field, and he comes back as who he was, the host as the host. */
  const LAST = "cbz_room";
  const lastRoom = (function () {
    try { const r = JSON.parse(sessionStorage.getItem(LAST)); return KIND === "room" && r && validCode(r.code) && Date.now() - r.t < 1800000 ? r : null; } catch (e) { return null; }
  })();
  function keepRoom() {
    if (KIND !== "room" || !net.active || !net.ws || !validCode(net.ws.code)) return;
    try { sessionStorage.setItem(LAST, JSON.stringify({ code: net.ws.code, host: net.isHost(), token: net.ws.token, seat: net.ws.seat, t: Date.now() })); } catch (e) {}
  }
  const invited = invitedRoom() || lastRoom?.code || "";
  let code = "", open = !!invited, finding = false;
  const panel = document.createElement("div");
  panel.id = "netJoin";
  panel.style.display = "none";
  document.body.appendChild(panel);
  const door = document.getElementById("netDoor") || document.createElement("button");      // (index.html, under PLAY)
  door.addEventListener("click", function () { open = true; panelTick(); });

  function namePref(v) {
    try { if (v != null) localStorage.setItem("CBZ_NET_NAME", v); return localStorage.getItem("CBZ_NET_NAME") || ""; } catch (e) { return ""; }
  }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  const $ = function (q) { return panel.querySelector(q); };
  function count() { return info.players + "/" + info.maxPlayers + " online"; }
  function renderPanel() {
    const roles = info && info.roles && info.roles.length ? info.roles : [];
    panel.innerHTML =
      (info ? "<h3>" + esc(info.name) + '</h3><div class="motd">' + esc(info.motd || "") + '</div><div class="cnt">' + count() + "</div>" : '<button id="netShut" type="button" aria-label="Close">×</button>') +
      '<label for="netName">Your name</label>' +
      '<input id="netName" maxlength="20" autocomplete="off" value="' + esc(namePref(null)) + '">' +
      (roles.length ? '<label>Role</label><select id="netRole">' + roles.map(function (r) { return '<option value="' + esc(r.id) + '">' + esc(r.label || r.id) + "</option>"; }).join("") + "</select>" : "") +
      (info && info.passworded ? '<label>Password</label><input id="netPass" type="password">' : "") +
      (KIND === "server" ? '<button id="netJoinBtn" type="button">Join</button>' :
        '<button id="netHostBtn" type="button">Host</button>' +
        (KIND === "near" ? '<div id="netFound"></div>' : '<div id="netCodeRow"><input id="netCode" aria-label="Room code" maxlength="4" autocapitalize="characters" autocomplete="off" placeholder="Code"><button id="netJoinBtn" type="button">Join</button></div>')) +
      '<div id="netJoinErr"></div>';
    if (invited && $("#netCode")) {
      $("#netCode").value = invited;
      $("#netHostBtn").hidden = true;
      $("#netCode").addEventListener("input", () => { $("#netHostBtn").hidden = false; });
    }
    const on = function (q, f) { if ($(q)) $(q).addEventListener("click", f); };
    on("#netShut", function () {
      open = false;
      if ($("#netHostBtn")) $("#netHostBtn").hidden = false;
      panelTick();
    });
    on("#netHostBtn", function () { go({ url: KIND + ":host", first: true }); });
    on("#netJoinBtn", function () {
      if (KIND === "server") { go({ first: !info.players }); return; }
      const c = $("#netCode").value.toUpperCase().replace(/[^A-Z2-9]/g, "");
      if (!validCode(c)) $("#netJoinErr").textContent = "Enter the host’s four-character code.";
      else if (lastRoom?.code === c) goBack();
      else go({ url: "room:" + c });
    });
    for (const i of panel.querySelectorAll("input")) i.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter" && $("#netJoinBtn")) $("#netJoinBtn").click(); });
  }

  const goBack = (failed) => go({ url: "room:" + lastRoom.code + (lastRoom.host ? ":host:back" : ":back"), first: lastRoom.host, token: lastRoom.token, was: lastRoom.seat, failed });
  /* core/samespot.js, whose page died under him in the middle of it: back into the room he
     was in just then. false: he was in none. */
  net.back = function (when, failed) {
    if (!lastRoom || Math.abs(lastRoom.t - when) > 15000) return false;
    if (!namePref(null)) return false;
    open = true; panelTick();
    goBack(failed); return true;
  };
  function go(o) {
    const err = $("#netJoinErr"), typed = $("#netName").value.trim();
    if (!typed) { err.textContent = "Your name first."; $("#netName").focus(); return; }
    const name = net.cleanName(typed); namePref(name);
    if (finding) { finding = false; if (CBZ.rooms) CBZ.rooms.find(null); }
    err.textContent = "Connecting";
    net.connect({
      name: name, url: o.url, first: o.first, token: o.token, was: o.was,
      role: $("#netRole") ? $("#netRole").value : "civ",
      pass: $("#netPass") ? $("#netPass").value : "",
      onCode: function (c) { code = c; refreshOnline(); },
      onWelcome: function (m) {
        err.textContent = "";
        if (KIND === "room") { code = net.ws.code; keepRoom(); }
        if (info) addLine("k-sys", "Connected to " + esc(m.server.name));
        if (m.server.motd) addLine("k-sys", esc(m.server.motd));
        refreshOnline();
      },
      onError: function (reason) { err.textContent = reason || "Couldn't join."; panelTick(); if (o.failed) o.failed(); },
    });
    // (the line is laid and the world is built at the same time: systems/state.js)
    // pressed before the last script is in: as soon as it is
    (function on() { if (CBZ.bootComplete) CBZ.enterRoom(); else setTimeout(on, 20); })();
    panelTick();
  }

  // the phones round him, by the names their players typed
  function foundRow(e) {
    const box = $("#netFound"); if (!box) return;
    const id = "nf-" + e.id, old = box.querySelector('[data-id="' + CSS.escape(e.id) + '"]');
    if (e.on === "lost") { if (old) old.remove(); return; }
    if (old) return;
    const b = document.createElement("button"); b.type = "button"; b.dataset.id = e.id; b.id = id; b.textContent = "Join " + net.cleanName(e.name);
    b.addEventListener("click", function () { go({ url: "near:" + e.id }); }); box.appendChild(b);
  }

  /* A SERVER'S HEAD COUNT is asked every four seconds while the title is up; one failure
     (a page without a server) and it is never asked again. */
  let drawn = false, asked = 0;
  function panelTick() {
    const free = g.state === "title" && !net.active && !net.joining, city = g.mode === "city";
    const show = free && (KIND === "server" || city && open);
    if (show && !drawn) {
      renderPanel(); drawn = true;
      // Load local scripts during code entry. Only Join or Host contacts the broker.
      if (KIND === "room") net.rooms().then(function (r) { if (r.preload) return r.preload(); }).catch(function () {});
    }
    panel.style.display = show ? "block" : "none";
    door.style.display = city && KIND !== "server" ? "" : "none";
    if (KIND === "near" && show !== finding) {
      finding = show;
      net.rooms().then(function (R) { if (finding) { $("#netFound").textContent = ""; R.find(foundRow, namePref(null)); } else R.find(null); }, function () {});
    }
    if (show && KIND === "server" && performance.now() - asked > 3900) {
      asked = performance.now();
      fetch("api/info").then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.game === "cell-block-z") { info = j; $(".cnt").textContent = count(); } else asked = Infinity; }).catch(function () { asked = Infinity; });
    }
  }
  if (KIND === "server") asked = performance.now();
  panelTick();
  setInterval(function () { panelTick(); keepRoom(); }, 1000);
  // (his save is asked for while he types: the world is not begun before it is known where he stands in it)
  if (info && CBZ.cityWorldStoreReady && !CBZ.isMobileDevice) CBZ.cityWorldStoreReady();

  // ---- chat -----------------------------------------------------------------
  const chat = document.createElement("div");
  chat.id = "netChat";
  chat.innerHTML = '<div id="netChatLog"></div>';
  document.body.appendChild(chat);
  const log = chat.querySelector("#netChatLog");

  // who is in, the room's letters, and the one thing to press: Talk (Y). While it is open it says Mute.
  const online = document.createElement("div");
  online.id = "netOnline";
  online.innerHTML = '<span></span><button id="netInvite" type="button" hidden></button><button id="netTalk" type="button">Talk</button>';
  document.body.appendChild(online);
  const talk = online.lastChild, invite = document.getElementById("netInvite");
  let copiedUntil = 0;
  for (const ev of ["pointerdown","touchstart","mousedown"]) invite.addEventListener(ev, e => e.stopPropagation());
  async function copyInvite() {
    invite.blur();
    if (!net.active || !validCode(code) || KIND !== "room") return;
    const url = inviteLink();
    try {
      await navigator.clipboard.writeText(url);
      copiedUntil = performance.now() + 1800;
      refreshOnline();
      setTimeout(refreshOnline, 1850);
    } catch (_) {
      window.prompt("Copy invite link", url);
    }
  }
  invite.addEventListener("click", function (e) { e.stopPropagation(); copyInvite(); });
  // A locked pointer delivers even clicks over the HUD to the canvas.
  // Keep normal copy behavior for selected text and every editable field.
  const copyKeys = /Mac/.test(navigator.platform || "") ? "⌘C" : "Ctrl+C";
  document.addEventListener("pointerlockchange", refreshOnline);
  document.addEventListener("keydown", function (e) {
    if (!net.active || KIND !== "room" || !validCode(code) || g.state !== "playing" ||
        !document.pointerLockElement || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey ||
        e.repeat || e.code !== "KeyC" || e.target?.isContentEditable ||
        /^(INPUT|TEXTAREA|SELECT)$/.test(e.target?.tagName) || window.getSelection?.()?.toString()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    copyInvite();
  }, true);
  function refreshOnline() {
    online.style.display = net.active ? "flex" : "none";
    if (!net.active) return;
    const shareable = KIND === "room" && validCode(code);
    invite.hidden = !shareable;
    if (shareable) {
      invite.textContent = copiedUntil > performance.now() ? "Copied" : code + " · Copy link" + (document.pointerLockElement ? " " + copyKeys : "");
      invite.setAttribute("aria-label", "Copy invite link for room " + code);
    }
    online.firstChild.textContent = (code && !shareable ? code + "  " : "") + (net.players.size + 1) + (net.players.size ? " players" : " player");
    const V = CBZ.netVoice; talk.style.display = V ? "" : "none";
    if (V) { talk.textContent = V.on ? "Mute" : "Talk"; talk.classList.toggle("on", V.on); }
  }
  for (const ev of ["pointerdown", "touchstart", "mousedown", "click"]) talk.addEventListener(ev, function (e) { e.stopPropagation(); if (ev === "click") { CBZ.netVoice.toggle(); talk.blur(); } });
  if (CBZ.netVoice) CBZ.netVoice.onchange = refreshOnline;

  function addLine(kind, html) {
    const d = document.createElement("div");
    if (kind) d.className = kind;
    d.innerHTML = html;
    log.appendChild(d);
    while (log.children.length > 9) log.removeChild(log.firstChild);
    d.style.transition = "opacity 1.2s";
    setTimeout(function () { if (!(CBZ.sayLine && CBZ.sayLine.isOpen)) d.style.opacity = "0.25"; }, 14000);
  }

  net.on("chat", function (m) {
    const nm = esc(m.name);
    if (m.kind === "me") addLine("k-me", "* <span class='nm'>" + nm + "</span> " + esc(m.text));
    else if (m.kind === "do") addLine("k-do", "** " + esc(m.text) + " <span class='nm'>(" + nm + ")</span>");
    else if (m.kind === "ooc") addLine("k-ooc", "(( <span class='nm'>" + nm + ":</span> " + esc(m.text) + " ))");
    else {
      addLine("", "<span class='nm'>" + nm + ":</span> " + esc(m.text));
      // and over his head, where he stands (his own machine shows him his: city/sayline.js)
      const a = m.id != null && m.id !== net.id && CBZ.netRemoteActor ? CBZ.netRemoteActor(m.id) : null;
      if (a && a.pos && !a.dead && CBZ.speech) { try { CBZ.speech.say(a, m.text, { force: true, aloud: true, ear: 24, secs: Math.min(5, 2 + String(m.text).length * 0.045) }); } catch (e) {} }
    }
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
  // (the page goes: say so, or the others see him stand there until the line is given up. After net/netpersist.js, which saves in the same breath)
  addEventListener("pagehide", function () { net.disconnect(); });
  net.on("deny", function (m) { if (g.state !== "title") addLine("k-sys", "" + esc(m.reason || "Removed from server")); });
  net.on("_offline", function (m) { code = ""; copiedUntil = 0; refreshOnline(); if (m.was) addLine("k-sys", "Connection lost"); });

  // (what one says is written on the one line there is for that, alone and in company: city/sayline.js, T)
})();
