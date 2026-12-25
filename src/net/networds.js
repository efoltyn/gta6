/* ============================================================
   net/networds.js — WHO HAS THE SOUND OFF READS WHAT IS SAID.

   A real player talks (net/netvoice.js); somebody near him has his sound
   off. Then his words stand over his head like anybody's in this world, in
   the one display for that (systems/speech.js), beside his name and the
   loudspeaker.

   THE ONE WHO TALKS WRITES THEM. His own device makes text of his voice and
   sends it to those near him who cannot hear, and only while there is one
   (their state says so: m.q). Nobody else's voice is ever turned into text.
   What makes the text, the first there is:
     the app      Apple's recogniser, on the phone itself (ios Nearby.swift "hear")
     on device    a browser that can do it without sending it anywhere
     the service  the browser's own: Chrome sends the voice to Google, Safari to
                  Apple. He is asked once, in words, before the first of it; no is
                  no. (Settings has the same choice.)
     none         then there are no words, only the loudspeaker. Nothing is made up.
   {t:"ev", e:"said", to, i: which utterance, s: the words so far}
============================================================ */
(function () {
  "use strict";
  if (typeof window === "undefined" || !window.CBZ || !window.CBZ.net) return;
  const CBZ = window.CBZ, net = CBZ.net, voice = CBZ.netVoice, KEY = "cbz_words";
  const EAR = 22;                       // (as far as systems/speech.js shows a line said to be heard)
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const lang = function () { return navigator.language || "en-US"; };
  const near = function () { try { return window.webkit.messageHandlers.near || null; } catch (e) { return null; } };
  const words = CBZ.netWords = { on: false, kind: "", allowed: function (v) {
    if (v !== undefined) { try { localStorage.setItem(KEY, v ? "yes" : "no"); } catch (e) {} if (!v) stop(); said = v ? "yes" : "no"; }
    return said;
  }, possible: function () { return !!(near() || SR); }, heard: function (s) { hear(s); } };
  let said = null; try { said = localStorage.getItem(KEY); } catch (e) {}
  const plain = function (s) { return String(s == null ? "" : s).normalize("NFC").replace(/[<>\p{C}]/gu, " ").replace(/\s+/g, " ").trim(); };

  /* THE APP'S BOX (ios/App/App/Nearby.swift): its recogniser gets the very frames the others
     hear, so there is no second microphone; and it says when the phone itself is turned
     down to nothing, which is "sound off" as well. */
  if (near()) {
    window.CBZNear = function (list) {
      for (const e of list) if (e.on === "heard") { if (words.on) hear(e.s, e.done); } else if (e.on === "volume") CBZ.deviceSilent = !(e.v > 0);
    };
    near().postMessage({ do: "volume" });
    if (voice) voice.onframe = function (b) { if (words.on && words.kind === "app") near().postMessage({ do: "voice", b: b }); };
  }

  // ---- the talker's side -----------------------------------------------------
  let rec = null, choosing = false, utter = 0, last = "", again = 0;
  function deaf() {
    const out = [], P = CBZ.player && CBZ.player.pos; if (!P || !CBZ.netRemoteList) return out;
    for (const R of CBZ.netRemoteList([])) if (R.quiet && R.at && !R.loading && Math.hypot(R.at.x - P.x, R.at.z - P.z) < EAR) out.push(R.id);
    return out;
  }
  function hear(s, done) {              // the words so far, corrected as he goes on
    s = plain(s).slice(-200);
    if (s && s !== last) { last = s; for (const id of deaf()) net.sendEv({ e: "said", to: id, i: utter, s: s }); }
    if (done) { utter++; last = ""; }
  }
  function stop() {
    if (!words.on) return;
    words.on = false; utter++; last = "";
    if (words.kind === "app") { const b = near(); if (b) b.postMessage({ do: "hear", on: false }); }
    if (rec) { const r = rec; rec = null; r.onend = r.onresult = r.onerror = null; try { r.abort(); } catch (e) {} }
  }
  function browser(local) {
    words.kind = local ? "device" : "service";
    const r = rec = new SR(); r.continuous = r.interimResults = true; r.lang = lang(); if (local) r.processLocally = true;
    r.onresult = function (e) {
      let s = "", done = false;
      for (let i = e.resultIndex; i < e.results.length; i++) { s += e.results[i][0].transcript + " "; done = e.results[i].isFinal; }
      again = 0; hear(s, done);
    };
    r.onerror = function (e) { if (/not-allowed|service-not-allowed|language-not-supported/.test(e.error)) { stop(); none = true; } };
    r.onend = function () { if (rec !== r) return; rec = null; words.on = false; if (++again > 6) none = true; };       // (a browser ends it after a silence: the watch below begins anew)
    r.start(voice.track());            // (the microphone that is open already, where the browser takes one)
  }
  let none = false;
  async function start() {
    if (choosing || words.on || none) return;
    choosing = true;
    try {
      if (near()) { words.on = true; words.kind = "app"; near().postMessage({ do: "hear", on: true, lang: lang() }); return; }
      if (!SR) { none = true; return; }
      let local = false;
      if (SR.available) try { local = await SR.available({ langs: [lang()], processLocally: true }) === "available"; } catch (e) {}
      if (!local && said !== "yes") { if (said !== "no") ask(); return; }
      if (!voice.on || words.on) return;
      words.on = true; browser(local);
    } catch (e) { words.on = false; none = true; console.error("[words]", e); }
    finally { choosing = false; }
  }
  setInterval(function () {
    if (!voice || !net.active) { if (words.on) stop(); return; }
    const want = voice.on && deaf().length > 0;
    if (want && !words.on) start(); else if (!want && words.on) stop();
  }, 250);

  /* THE QUESTION, once. */
  let card = null;
  function ask() {
    if (card) return;
    const ua = navigator.userAgent, who = /Edg\//.test(ua) ? "Microsoft" : /Chrom/.test(ua) ? "Google" : /Safari/.test(ua) ? "Apple" : "the maker of your browser";
    card = document.createElement("div");
    card.style.cssText = "position:fixed;left:50%;top:max(56px,calc(env(safe-area-inset-top) + 52px));transform:translateX(-50%);z-index:70;width:min(340px,88vw);box-sizing:border-box;background:rgba(10,14,24,.94);color:#eef3fb;border-radius:14px;padding:14px 16px;font:500 15px/1.4 Fredoka,sans-serif";
    card.innerHTML = "<div>A player near you has the sound off. Show your words over your head? Your voice goes to " + who + " to be written down.</div><div style='display:flex;gap:10px;margin-top:12px'><button type='button'>Allow</button><button type='button'>Refuse</button></div>";
    const held = CBZ.settingsOpen; CBZ.settingsOpen = true;            // (the mouse is let go without a pause: systems/settings.js)
    try { if (document.exitPointerLock) document.exitPointerLock(); } catch (e) {}
    card.querySelectorAll("button").forEach(function (b, i) {
      b.style.cssText = "flex:1;min-height:42px;border:0;border-radius:10px;color:#fff;font:600 16px Fredoka,sans-serif;cursor:pointer;background:" + (i ? "#3a4560" : "#2563eb");
      b.addEventListener("click", function (e) { e.stopPropagation(); card.remove(); card = null; CBZ.settingsOpen = held; words.allowed(!i); if (CBZ.requestLock && CBZ.game.state === "playing") CBZ.requestLock(); });
    });
    document.body.appendChild(card);
  }

  // ---- the reader's side -----------------------------------------------------
  // a long breath is cut as every long line is; what he is saying now is its last piece
  net.onEv("said", function (m) {
    const R = CBZ.netRemoteActor(m.id); if (!R || !R.group || CBZ.soundOn() || !CBZ.speech) return;
    const bits = CBZ.speech.pieces(plain(m.s).slice(-200)); if (!bits.length) return;
    CBZ.speech.say(R, bits[bits.length - 1], { secs: 2.5, ear: EAR, force: true });
  });
  // what he types is said as well, to whoever stands near
  net.on("chat", function (m) {
    const R = m.kind === "say" && CBZ.netRemoteActor(m.id);
    if (R && R.group && CBZ.speech) CBZ.speech.say(R, plain(m.text), { secs: 4, ear: EAR, force: true });
  });
})();
