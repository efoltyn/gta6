/* ============================================================
   src/deadwater/game.js: the hands on it all.

   One tick runs everything in order. What E and Q do is whatever the moment
   offers (DW.offer), and the same words sit on the same two pills under a
   thumb. Days are kept: cash, kit, what has been raised and which marks are
   on the chart. What is on deck and not yet sold is only as safe as she is.
============================================================ */
DW.def(function () {
  "use strict";
  const CBZ = window.CBZ, THREE = window.THREE, { clamp, c01, sm, ez } = DW, me = DW.me, B = DW.boat, M = DW.mate, S = DW.snd, $ = (s) => document.querySelector(s), KEY = "deadwater.save", touch = !!CBZ.studio.touchDevice;
  CBZ.player = CBZ.player || { pos: new THREE.Vector3() };
  const NAMES = { reef: "Reef Runner", pelican: "Pelican", trawler: "Trawler 7", boxship: "The boxship", aurora: "Aurora" };
  const G = DW.game = { known: {}, current: "reef", cash: 0, sold: {}, state: "title", t: 0, names: NAMES, day: 1, best: 0 };

  // ---- hands ---------------------------------------------------------------------------------------
  const C = CBZ.studio.controls("walk", { buttons: {}, keys: { up: "Space", down: "KeyC", fast: "ShiftLeft", lamp: "KeyF", gauge: "KeyG", line: "KeyR", view: "KeyV", use: "KeyE", body: "KeyQ" } });
  const HUD = CBZ.studio.hud({ health: true, clock: false, score: false, feed: false, note: false, prompt: false, danger: true });
  const bt = {}, tp = {}, TB = {}; if (touch && CBZ.micro.touch && CBZ.micro.touch.root) { const at = (px, side) => "calc(" + px + "px + env(safe-area-inset-" + side + ",0px))", add = (n, label, size, r, b) => { TB[n] = CBZ.micro.touch.addButton({ id: "dw-" + n, label, word: true, size, right: at(r, "right"), bottom: at(b, "bottom"), onDown() { bt[n] = true; tp[n] = true; }, onUp() { bt[n] = false; } }); TB[n].set(false); }; add("up", "UP", 74, 20, 110); add("down", "DOWN", 74, 20, 22); add("fast", "KICK", 74, 108, 22); add("gauge", "GAUGE", 60, 108, 110); add("lamp", "LAMP", 60, 196, 22); add("line", "LINE", 60, 196, 96); }
  const held = (n) => !!bt[n] || C.held(n), tapped = (n) => { if (tp[n]) { tp[n] = false; return true; } return C.tapped(n); };
  // the two pills
  const PILL = {}; for (const [slot, key] of [["use", "E"], ["body", "Q"]]) { const el = $("#" + slot), b = el.querySelector("button"); b.innerHTML = touch ? "<span></span>" : "<kbd>" + key + "</kbd><span></span>"; const P = PILL[slot] = { el, sp: b.querySelector("span"), down: false, hit: false, txt: "", on: false, act: null }; const dn = (e) => { e.preventDefault(); e.stopPropagation(); P.down = true; P.hit = true; }, upp = () => { P.down = false; }; b.addEventListener("pointerdown", dn); window.addEventListener("pointerup", upp); window.addEventListener("pointercancel", upp); b.addEventListener("contextmenu", (e) => e.preventDefault()); }
  if (touch) document.body.classList.add("touch");
  function hands(dt) {
    for (const slot in PILL) {
      const P = PILL[slot], v = DW.verbs[slot], press = P.hit || C.tapped(slot), down = P.down || C.held(slot); P.hit = false; if (press) P.act = v ? v.act : null; if (!down && !press) P.act = null;
      if (v && G.state === "play") { if (press && v.act.tap) v.act.tap(); if (down && v.act.hold && (P.act === v.act || P.act && P.act.group && P.act.group === v.act.group)) { P.act = v.act; v.act.hold(dt); } }
      const txt = v && G.state === "play" ? v.label : ""; if (txt !== P.txt) { P.txt = txt; if (txt) P.sp.textContent = txt; } const on = !!txt; if (on !== P.on) { P.on = on; P.el.style.display = on ? "block" : "none"; } DW.verbs[slot] = null;
    }
  }
  const I = { mx: 0, my: 0, lx: 0, ly: 0, up: false, down: false, fast: false, lamp: false, gauge: false, line: false, view: false };
  function input(dt) {
    C.step(dt); const play = G.state === "play"; I.mx = play ? C.move.x : 0; I.my = play ? C.move.y : 0; const k = me.gauge > 0.5 ? 0.3 : 1; I.lx = play ? C.look.x * k : 0; I.ly = play ? C.look.y * k : 0; for (const n of ["up", "down", "fast", "gauge"]) I[n] = play && held(n); for (const n of ["lamp", "line", "view"]) I[n] = tapped(n) && play;
    if (TB.up) { const sw = play && me.mode === "swim" && !me.out; TB.up.set(sw); TB.down.set(sw); TB.fast.set(sw, me.fast); TB.gauge.set(sw, me.gauge > 0.4); TB.lamp.set(play && (sw || DW.night() > 0.35), me.lamp); TB.line.set(sw && DW.line.on, me.pulls > 0); }
  }

  // ---- what stays from day to day -----------------------------------------------------------------------
  G.save = function () { try { localStorage.setItem(KEY, JSON.stringify({ v: 2, cash: G.cash, sold: G.sold, known: G.known, current: G.current, day: G.day, kit: me.kit, phase: CBZ.dayPhase(), best: G.best, boat: { hull: B.hull, top: me.top || 0, max: B.winch.max, chum: B.chum || 0, patch: B.patches || 0 }, trust: M.trust })); } catch (e) {} };
  const load = () => { try { const s = JSON.parse(localStorage.getItem(KEY) || "null"); return s && s.v === 2 ? s : null; } catch (e) { return null; } };
  G.pay = function (n) { G.cash += n; if (n > 0) { G.best += n; S.coin(); } cashT = 6; };
  G.mark = function (k, own) { if (!G.known[k] || G.known[k] === "Wreck" && own) { G.known[k] = own ? NAMES[k] : "Wreck"; return true; } return false; };
  let cashT = 0, shown = 0;

  function fresh(save) {
    const s = save || { cash: 0, sold: {}, known: { reef: NAMES.reef }, current: "reef", day: 1, kit: {}, best: 0, boat: { hull: 1, top: 0, max: 420, chum: 0, patch: 0 }, trust: 0.6 };
    G.cash = shown = s.cash; G.sold = Object.assign({}, s.sold); G.known = Object.assign({}, s.known); G.current = s.current; G.day = s.day; G.best = s.best || 0; G.t = 0; G.ended = false; G.told = {};
    DW.puffClear(); DW.bubbleClear(); DW.siltClear(); DW.weatherReset(); B.reset(); M.reset(); M.trust = s.trust == null ? 0.6 : s.trust; me.top = s.boat.top; B.hull = s.boat.hull; B.winch.max = s.boat.max; B.chum = s.boat.chum; B.patches = s.boat.patch; me.reset(s.kit); if (DW.jobs) DW.jobs.reset(G.sold); if (DW.life && DW.life.reset) DW.life.reset(); if (DW.dock) DW.dock.reset(); DW.verbs.use = DW.verbs.body = null;
    if (save && DW.dock) { CBZ.dayPhase(0.05); DW.dock.wake(); } else { const q = DW.SITES[0]; B.lieTo(q.x + 3.5, q.z + 4); B.dropShot(); B.shot.w = B.shot.y; B.shot.fall = null; me.yaw = B.rec.heading + 1.9; me.pitch = -0.1; }
    B.group.updateMatrixWorld(true);
  }

  // ---- the door in and the ways out -------------------------------------------------------------------------
  const gate = $("#gate"), h1 = gate.querySelector("h1"), go = $("#go");
  function door(title, buttons) { h1.innerHTML = title; go.innerHTML = ""; for (const [label, fn, two] of buttons) { const b = document.createElement("button"); b.type = "button"; b.textContent = label; if (two) b.className = "b"; b.addEventListener("click", (e) => { e.preventDefault(); S.wake(); fn(); }); go.appendChild(b); } gate.classList.remove("load", "off"); HUD.hide(); if (document.exitPointerLock && !touch) try { document.exitPointerLock(); } catch (e) {} C.show && C.show(false); }
  function enter() { gate.classList.add("off"); G.state = "play"; DW.title = false; HUD.show(); C.show && C.show(true); if (!touch && C.lock) C.lock(); }
  function dive() { fresh(null); enter(); G.first = 3; }
  function resume() { fresh(load()); enter(); }
  function title() { G.state = "title"; DW.title = true; fresh(null); const s = load(); door("Dead<br>Water", s ? [["Continue", resume], ["New", dive, true]] : [["Dive", dive]]); }
  const ENDS = { eaten: "Taken", drowned: "Drowned", bent: "The bends", sunk: "Lost with<br>all hands", gold: "Paid out" };
  G.over = function (why) { if (G.ended || G.state !== "play") return; G.ended = true; G.why = why; G.outT = why === "gold" ? 4.5 : why === "sunk" ? 4 : 2.6; };
  function overStep(dt) { if (!G.ended || G.state !== "play") return; G.outT -= dt; if (G.why !== "gold" && G.why !== "sunk") { me.wake = 1; } if (G.outT > 0) return; G.state = "over"; const s = load(); if (G.why === "gold") door(ENDS.gold, [["Keep diving", () => { G.ended = false; enter(); }], ["New", dive, true]]); else door(ENDS[G.why] || "Lost", [[s ? "Back to the dock" : "Dive again", s ? resume : dive]].concat(s ? [["New", dive, true]] : [])); }

  /* ---- WHAT GETS SAID WHILE IT IS NEW ------------------------------------------------------------------
     The first dive is the lesson, and the man on deck gives it: each thing said
     once, when it is about to matter. */
  function lesson(dt) {
    if (!(G.first > 0) || G.current !== "reef") return; const L = G.told, say = (k, w, o) => { if (L[k]) return false; if (M.say(w, Object.assign({ gap: 3.4 }, o))) { L[k] = G.t; return true; } return false; };
    if (me.mode === "gunwale" && G.t > 1.2) { if (!L.a) say("a", "Reef Runner. She's right under us."); else if (G.t - L.a > 4 && !L.b) say("b", "Compass off the bridge first. Then her wheel, astern of her: that's bronze."); else if (L.b && G.t - L.b > 6) say("c", "Clear your ears as you go. Back over when you're ready."); }
    if (me.mode === "deck" && DW.boat.cargo.length && !L.d) say("d", "Not bad. Run her in to the dock when you've had enough.");
  }

  function chartStep() { const S0 = B.sound; if (S0.wreck && !B.moor) { const w = DW.wreckAt(B.rec.pos); if (w && G.mark(w.key)) S.ping(1.2); if (w) G.current = w.key; } }
  const plot = $("#plot"), pc = plot.getContext("2d"), cash = $("#cash"); let hudT = 0;
  function hudStep(dt) {
    HUD.health(me.health); HUD.danger(c01(me.fear * 0.55 + (DW.life && DW.life.dread || 0))); hudT -= dt; cashT = Math.max(0, cashT - dt); if (hudT > 0) return; hudT = 0.12;
    const on = B.helmed && G.state === "play"; plot.classList.toggle("on", on); if (on) pc.drawImage(B.plot, 0, 0); shown += (G.cash - shown) * 0.35; if (Math.abs(G.cash - shown) < 1) shown = G.cash; const c = G.state === "play" && (cashT > 0 || me.mode === "dock"); cash.classList.toggle("on", c); if (c) cash.textContent = "$" + Math.round(shown).toLocaleString("en-US");
  }
  DW.onAboard = function (it) { if (DW.jobs) DW.jobs.aboard(it); };
  DW.onSaved = function () { CBZ.dayPhase((CBZ.dayPhase() + 0.045) % 1); M.order = null; M.trust = Math.max(0.1, M.trust - 0.1); M.say(["You weren't breathing. You hear me?", "I had to haul you. Like a sack.", "Never do that to me again."][(G.t | 0) % 3], { force: true, secs: 4 }); if (DW.jobs) DW.jobs.dropAll(); };
  DW.onBoard = function () { M.order = null; };

  G.tick = function (dt) {
    if (CBZ.micro.paused) return; dt = Math.min(dt, 0.05); G.t += dt; input(dt); hands(dt); if (DW.title) { me.yaw = B.rec.heading + 2.25 + Math.sin(G.t * 0.07) * 0.35; me.pitch = -0.07; }
    B.step(dt); if (DW.jobs) DW.jobs.pre(dt); me.step(dt, I); if (DW.jobs) DW.jobs.step(dt); M.step(dt); if (DW.life && DW.life.step) DW.life.step(dt); if (DW.dock) DW.dock.step(dt); DW.seaStep(dt); DW.puffStep(dt); DW.bubbleStep(dt); if (G.state === "play") { lesson(dt); chartStep(); overStep(dt); } hudStep(dt);
    const c = DW.dbg; if (c) { CBZ.camera.position.set(...c.at); CBZ.camera.lookAt(...c.look); if (c.fov && CBZ.camera.fov !== c.fov) { CBZ.camera.fov = c.fov; CBZ.camera.updateProjectionMatrix(); } CBZ.camera.updateMatrixWorld(true); }
  };
  CBZ.onAlways(40, G.tick); G.I = I; G.dive = dive; G.resume = resume; G.title = title;
  title();
});
