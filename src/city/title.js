/* ============================================================
   city/title.js: WHAT SOMEBODY IS CALLED, IN YOUR OWN WORDS. (Gang City, Frontier, alone or with friends)

   Any words, for anybody: a man of your gang, a friend in the room, an office. It stands behind his name on the card
   (city/interactions.js personHeading), over a friend's head under his name (net/netactors.js), and is saved with him.

     CBZ.givenTitle.set(who, text, { by })   who: a person, a friend's id in the room, or "me". "" takes it away
     CBZ.givenTitle.of(who)                  -> "" or the title
     CBZ.givenTitle.ask(who, name, suggestion)   a field with the suggestion in it; -> what was set, or null
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ; if (!CBZ) return; const g = CBZ.game || (CBZ.game = {}), net = CBZ.net, MOST = 24, THEIRS = new Map();       // (friends: id in the room -> title)
  const clean = function (s) { return String(s == null ? "" : s).replace(/[<>&\u0000-\u001f]/g, "").replace(/\s+/g, " ").trim().slice(0, MOST).trim(); };
  const idOf = function (w) { if (w === "me" || w === CBZ.player || w && w === (CBZ.city && CBZ.city.playerActor)) return "me"; const id = typeof w === "number" || typeof w === "string" ? +w : w && w.netId; return id > 0 ? net && +id === net.id ? "me" : +id : 0; };
  const live = function () { return !!(net && net.active && net.sendEv); };
  function set(who, text, o) {
    if (who == null) return null; const t = clean(text), id = idOf(who), by = clean(o && o.by);
    if (id === "me") { if (t) g.givenTitle = t; else delete g.givenTitle; if (!(o && o.heard) && live()) net.sendEv({ e: "title", to: net.id, x: t }); }
    else if (id) { if (t) THEIRS.set(id, t); else THEIRS.delete(id); if (!(o && o.heard) && live()) net.sendEv({ e: "title", to: id, x: t, by: by || undefined }); }
    else if (typeof who === "object") { if (t) who._title = t; else delete who._title; if (!(o && o.heard) && live() && who.nid != null) net.sendEv({ e: "title", nid: who.nid, x: t }); }
    else return null;
    if (CBZ.interactions && CBZ.interactions.refresh) try { CBZ.interactions.refresh(); } catch (e) {} return t;
  }
  function of(who) { if (who == null) return ""; const id = idOf(who); return id === "me" ? g.givenTitle || "" : id ? THEIRS.get(id) || "" : who._title || ""; }
  function ask(who, name, suggestion) { if (typeof window.prompt !== "function") return set(who, suggestion); let s = null; try { s = window.prompt("What do you call " + (name || "him") + "?", of(who) || suggestion || ""); } catch (e) { s = null; } return s == null ? null : set(who, s); }
  if (net && net.onEv) {
    net.onEv("title", function (m) {
      if (typeof m.x !== "string" || m.id === net.id) return; const by = net.players && net.players.get(m.id), o = { heard: true, by: m.by };
      if (m.nid != null) { const p = (CBZ.cityPeds || []).find(function (q) { return q && q.nid === m.nid; }); if (p) set(p, m.x, o); return; }
      const id = +m.to; if (!(id > 0)) return; if (id !== net.id) { set(id, m.x, o); return; }
      // a friend calls you something: you are told by whom, and it goes round with your own name on it
      if (of("me") !== clean(m.x) && set("me", m.x, o) != null) { if (CBZ.gangChat && m.x) CBZ.gangChat.post(by && by.name || "A friend", "You're " + clean(m.x) + " from now on."); if (live()) net.sendEv({ e: "title", to: net.id, x: clean(m.x) }); }
    });
    // somebody has come in: he hears what you are called
    let n = 0, t = 0; if (CBZ.onAlways) CBZ.onAlways(990.2, function () { if (!net.active || !net.players || CBZ.now - t < 3000) return; t = CBZ.now; const k = net.players.size; if (k > n && g.givenTitle && net.sendEv) net.sendEv({ e: "title", to: net.id, x: g.givenTitle }); n = k; for (const id of THEIRS.keys()) if (!net.players.has(id)) THEIRS.delete(id); });
  }
  CBZ.givenTitle = { set: set, of: of, ask: ask, clean: clean, MOST: MOST };
})();
