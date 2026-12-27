/* ============================================================
   systems/handverbs.js — THE HANDS' VERBS, ONE COPY FOR EVERY GAME.

   OWNER (2026-09-30): the jail's Grab must work EXACTLY like the disaster
   game's: press Grab and a new set of buttons swaps in while you hold him.

   These sets used to live inside systems/survival_interact.js, so only the
   disaster dock could show them. They live here now and both games read the
   same table: survival_interact.js docks them by the thumb (touch) or lists
   them on #interact (desktop); systems/interact.js pins them on the person in
   the prison. The bodies are CBZ.verbs' (systems/verbs.js: the collar grip,
   the fireman carry, the drag, the throw the world decides) through
   CBZ.grapple's player wrappers (systems/grapple.js). Nothing here moves a
   body; this file only says which verbs the hands have right now.

     CBZ.handVerbs.held()      -> { t, set, kind } while YOU hold somebody
                                  (kind "hold" | "carry" | "drag"), else null
     CBZ.handVerbs.near()      -> { t, set, kind } for the man in reach of
                                  your hands (kind "free" | "down"), else null
     CBZ.handVerbs.throwWord() -> what a throw is here ("Throw in", "Slam"...)
     CBZ.handVerbs.dock        -> THE THUMB DOCK (#survVerbs): show(set, o) /
                                  hide() — one element, one tap handler, for
                                  every game that docks the hands on touch
     CBZ.handVerbs.games[mode] -> what a game adds to the hands (optional):
                                  cands(out)   who the hands may take there
                                  grabOpts(t, opts, up) -> verbs.js start opts
                                  onHands(t, kind)  a transition happened
                                  thrown(t)    -> onOutcome for the throw
                                  can()        the hands are free right now
                                  downSet(t, set) -> the verbs over a man on the
                                               ground (null = the usual two)
                                  load()       what a weight on you leaves of
                                               the walk (1 = nothing on you)

   THE TRANSITIONS (once each, never per frame): the player's hold on somebody
   becoming "held" / "carried", ending as "dropped", or turning into "thrown",
   go to CBZ.voice.react(target, kind, { by: player actor }) when that exists,
   and to the game's onHands hook. One watcher here covers every game.

   Each set entry is { id, label, fn }. The labels are verbs, never nouns.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;

  const VB = () => CBZ.verbs || null;
  const me = () => (VB() && VB().playerActor ? VB().playerActor() : null);
  const G = () => CBZ.grapple || null;
  let tgt = null;
  // a game's own say over the hands (Gang City: city/restrain.js)
  const GAMES = {};
  function game() { const m = CBZ.game && CBZ.game.mode; return (m && GAMES[m]) || null; }
  // who the hands may take here (undefined = verbs.js's own roster)
  function cands() { const h = game(); return h && h.cands ? h.cands : undefined; }
  // a hand landed on somebody that is not a hold (a shove, a tackle)
  function touched(t, kind) { const h = game(); if (h && h.onHands && t) { try { h.onHands(t, kind); } catch (e) {} } }

  // what the world in front of you makes of a throw
  const THROW_WORD = { water: "Throw in", ledge: "Throw over", rail: "Throw over", wall: "Slam", bed: "Throw", table: "Throw", open: "Throw" };
  function lookDir() { const y = CBZ.cam ? CBZ.cam.yaw : 0; return { x: -Math.sin(y), z: -Math.cos(y) }; }
  function throwWord() {
    const v = VB();
    if (!v || !v.context || !CBZ.player) return "Throw";
    try { const c = v.context(CBZ.player.pos, lookDir(), 2.6); return THROW_WORD[c.kind] || "Throw"; } catch (e) { return "Throw"; }
  }

  const THROW = { id: "throw", label: "Throw", fn: () => G() && G().release(true) };
  // owner (2026-10-19, iPad): "Set down should be Drop." One word, never cut.
  const SET_DOWN = { id: "setDown", label: "Drop", fn: () => G() && G().release(false) };
  const CARRY = { id: "carry", label: "Carry", fn: () => { const v = VB(); if (v && tgt) v.carry(me(), tgt); } };
  const LET_GO = { id: "letGo", label: "Let go", fn: () => G() && G().release(false) };
  const HOLD_VERBS = [THROW, CARRY, SET_DOWN];
  const CARRY_VERBS = [THROW, SET_DOWN];
  const DRAG_VERBS = [LET_GO];
  const FREE_VERBS = [
    { id: "grab", label: "Grab", fn: (t) => G() && G().grab(t || tgt, farOpts(t || tgt)) },
    { id: "punch", label: "Punch", fn: () => G() && G().punch() },
    { id: "shove", label: "Shove", fn: () => G() && G().push() },
    { id: "tackle", label: "Tackle", fn: () => { const v = VB(); if (v && tgt && v.tackle(me(), tgt, farOpts(tgt))) touched(tgt, "tackled"); } },
  ];
  const DOWN_VERBS = [
    { id: "pickUp", label: "Pick up", fn: (t) => G() && G().grab(t || tgt, farOpts(t || tgt)) },
    { id: "drag", label: "Drag", fn: () => { const v = VB(); if (v && tgt) v.drag(me(), tgt, farOpts(tgt)); } },
  ];

  const _R = { t: null, set: null, kind: "", off: {}, far: 0 };
  function held() {
    const v = VB(), pa = me();
    if (!v || !pa) return null;
    const S = v.sessionOf(pa);
    if (!(S && S.a === pa && (v.holding(pa) || (S.verb === "shield" && !S.tFree)))) return null;
    tgt = S.t;
    _R.t = S.t; _R.off = OFF_NONE; _R.far = 0;
    if (S.verb === "drag") { _R.set = DRAG_VERBS; _R.kind = "drag"; }
    else if (S.verb === "carry") { _R.set = CARRY_VERBS; _R.kind = "carry"; }
    else if (S.verb === "shield") { _R.set = HOLD_VERBS; _R.kind = "shield"; }
    else { _R.set = HOLD_VERBS; _R.kind = "hold"; }
    if (_R.set !== DRAG_VERBS) THROW.label = throwWord();
    const h = game();
    if (h && typeof h.heldSet === "function") {
      try {
        const custom = h.heldSet(S, _R);
        if (custom && custom.length) _R.set = custom;
      } catch (e) {}
    }
    return _R;
  }
  /* WHO YOUR HANDS ARE ABOUT (owner: "interaction options don't pop up until
     you're right in front of the person"). The grab's own reach is ~1.6 m, so
     the card used to appear only at arm's length. Now the man you LOOK at
     within LOOK_R (line of sight, view-weighted: verbs.pick opts.look) gets
     his verbs from a normal talking distance. The verbs that walk you in
     (Grab, Pick up, Drag, Tackle: verbs.js opts.far) work from there; the
     ones that need him at your fist (Punch, Shove) wait, greyed, until he
     is in reach (_R.off). */
  const LOOK_R = 5.5, LOOK_DOWN_R = 4.5, LOOK_CONE = 0.8;
  const OFF_FAR = { punch: true, shove: true };
  const OFF_NONE = {};
  function distTo(t) {
    const pa = me(), v = VB();
    const A = pa && v && v.body ? v.body(pa) : null, T = t && v && v.body ? v.body(t) : null;
    if (!A || !A.pos || !T || !T.pos) return 0;
    return Math.hypot(T.pos.x - A.pos.x, T.pos.z - A.pos.z);
  }
  function near() {
    const v = VB(), pa = me();
    if (!v || !pa) return null;
    _R.off = OFF_NONE; _R.far = 0;
    const C = cands();
    const up = v.pick(pa, "grab", { look: true, candidates: C });
    if (up) { tgt = up; _R.t = up; _R.set = FREE_VERBS; _R.kind = "free"; return _R; }
    const dn = v.pick(pa, "carry", { down: true, look: true, candidates: C });
    if (dn) { tgt = dn; _R.t = dn; _R.set = downSet(dn); _R.kind = "down"; return _R; }
    const fu = v.pick(pa, "grab", { look: true, reach: LOOK_R, cone: LOOK_CONE, candidates: C });
    if (fu) { tgt = fu; _R.t = fu; _R.set = FREE_VERBS; _R.kind = "free"; _R.far = distTo(fu); _R.off = OFF_FAR; return _R; }
    const fd = v.pick(pa, "carry", { down: true, look: true, reach: LOOK_DOWN_R, cone: LOOK_CONE, candidates: C });
    if (fd) { tgt = fd; _R.t = fd; _R.set = downSet(fd); _R.kind = "down"; _R.far = distTo(fd); return _R; }
    tgt = null;
    return null;
  }
  // what a game adds to the hands over somebody lying there (modes/surv_aid.js: his wound)
  function downSet(t) {
    const h = game();
    if (h && typeof h.downSet === "function") {
      try { const s = h.downSet(t, DOWN_VERBS); if (s && s.length) return s; } catch (e) {}
    }
    return DOWN_VERBS;
  }
  // the walk-in a menu verb needs to reach the man the card is about
  // (undefined = he is in reach, the verb starts where you stand). A man
  // some other surface chose (the city's hold E, its wheel) is measured.
  function farOpts(t) {
    if (!t) return undefined;
    if (t === _R.t) return _R.far > 0 ? { far: _R.far + 0.5 } : undefined;
    const d = distTo(t);
    return d > 1.5 ? { far: d + 0.5 } : undefined;
  }
  // the one verb a game borrows by id (the prison's Grab on its own cluster)
  function verb(id) {
    const all = FREE_VERBS.concat(DOWN_VERBS, HOLD_VERBS, DRAG_VERBS);
    for (let i = 0; i < all.length; i++) if (all[i].id === id) return all[i];
    return null;
  }
  /* WHAT A BODY IN YOUR HANDS DOES TO YOUR LEGS (systems/physics.js reads it
     into the walk speed). A man dragged by the collar is a slow walk and no
     run; a man over your shoulder is a heavy walk. Nothing in hand: 1. */
  function loadScale() {
    const h = game(), own = h && h.load ? h.load() : 1;          // (a game's own weight on you: somebody's arm over your shoulder)
    if (own < 1) return own;
    const v = VB(), pa = me();
    if (!v || !pa || !v.holding(pa)) return 1;
    const S = v.sessionOf(pa);
    if (!S || S.a !== pa) return 1;
    return S.verb === "drag" ? 0.45 : S.verb === "carry" ? 0.75 : 1;
  }

  /* ---- THE THUMB DOCK (#survVerbs) ---------------------------------------
     The disaster game's touch surface for the hands: the verbs as tappable
     capsules docked left of the right-thumb cluster, the man's name on top.
     Fixed spot + fixed order = muscle memory. It used to be built inside
     survival_interact.js, so only the disaster game could show it; every game
     that docks the hands on touch now calls this one copy. The LOOK is
     css/interact_touch.css (#survVerbs / .svbtn); this builds the element.
       dock.show(set, { name, off, swim, seat })   set = [{ id, label, fn }]
                      seat: he sits in a vehicle, the words stand over its way out
       dock.hide()
     `off[id]` greys a verb that needs him at your fist (a tap does nothing).
     The rebuild key carries the LABELS, so a verb that renames itself in
     place ("Climb out" / "Climb aboard", "Throw" / "Throw in") is redrawn. */
  /* A VERB TAKES NO TOUCH IN THE FIRST QUARTER OF A SECOND it stands there (a
     word that has just come up under a thumb that was already on its way), and
     the row never changes its place while it stands: where it belongs is asked
     when it comes (systems/touch.js byThumb). When another place becomes the
     right one (he draws a gun over a man on the ground) it goes, and comes
     back there.
     A word that stood there a moment ago is not a new one: between two things that lie equally near (a chart table and a
     wheel, on a ship that rocks) the row goes to and fro, every word was younger than that quarter of a second whenever a
     thumb came, and no press ever counted. */
  const FRESH = 250, AGO = 700;
  const D = { el: null, key: "", set: null, off: OFF_NONE, at: 0, born: [], main: null, pins: null, open: "", openT: 0, page: 0, seen: Object.create(null), last: null };
  function bornAt(w, now) { const q = D.seen[w]; if (q && now - q.t < AGO) return q.b; for (const k in D.seen) if (now - D.seen[k].t > AGO) delete D.seen[k]; D.seen[w] = { b: now, t: now }; return now; }
  function dockEl() {
    if (!D.el) {
      D.el = document.createElement("div");
      D.el.id = "survVerbs";
      document.body.appendChild(D.el);
    }
    return D.el;
  }
  /* IN GANG CITY AND ON THE FRONTIER IT IS THE COLUMN OF THE WORDS (css: #survVerbs.wc; its one place: touch_layout.js
     wordPlace). Three at the most, the likeliest lowest. There is no word for "the rest" (owner, 2026-12-23): what
     follows from a word comes after it, city/interactions.js `next`. A word that cannot be used where he stands is not
     there (it stood there pale). What hangs on a thing in the world, a car's door, a lift's button, a boot (systems/
     interactions.js pins), stands in the same column and not on the thing: over what a person or a counter has to say,
     and under the hands (o.low), for whoever stands at a car's door means the car.
       show(set, o) / hide()   whoever has the word        pins(list | null)   [{ id, label, fn }] what hangs on things */
  const col = () => !!(CBZ.game && CBZ.game.mode === "city");
  const over = {};      // (who had more words than there is room for: the likeliest stood there. tools read it: handVerbs.over())
  function columnOf(M, pins, rows) {
    const off = M.o.off || OFF_NONE, all = M.set.filter((v) => !off[v.id]), mine = {}, P = ((all.forEach((v) => { mine[String(v.label).replace(/<[^>]+>/g, "")] = 1; }), pins) || []).filter((v) => !mine[String(v.label).replace(/<[^>]+>/g, "")]).slice(0, all.length ? Math.min(1, Math.max(0, rows - all.length)) : rows);
    if (all.length > rows) over[(M.o.name || "") + ": " + all.map((v) => String(v.label).replace(/<[^>]+>/g, "")).join(" | ")] = 1;
    const L = all.slice(0, rows - P.length);
    return M.o.low ? P.concat(L) : L.concat(P);
  }
  function dockShow(set, o) { D.main = { set: set, o: o || {} }; draw(); }
  function dockHide() { D.main = null; draw(); }
  function dockPins(L) { if (!L && !D.pins) return; D.pins = L && L.length ? L : null; draw(); }
  function away() { if (D.el) { D.el.classList.remove("show"); D.key = ""; D.set = null; if (CBZ.byThumb && CBZ.byThumb.go) CBZ.byThumb.go(D.el); } }
  function draw() {
    const wc = col(), M = D.main || (wc && D.pins ? { set: D.pins, o: {} } : null); if (!M) { away(); return; }
    // (somebody has asked him something: his answers stand in this very place, city/campaign_ui.js)
    if (wc && document.body.classList && document.body.classList.contains("cine-prompt-open")) { away(); return; }
    const o = M.o, now = wall(), el = dockEl(), B = CBZ.byThumb, up = el.classList.contains("show"), swim = !!o.swim, at = wc && CBZ.wordPlace ? CBZ.wordPlace() : null;
    // (an offer stands alone, Accept and Reject: a car door beside it had pushed Reject away)
    const offer = M.set.some((v) => v.label === "Reject"), set = wc ? columnOf(M, D.main && !offer ? D.pins : null, at ? at.rows : 3) : M.set, off = wc ? o.faint || OFF_NONE : o.off || OFF_NONE, nm = o.name || "";
    if (!set.length) { away(); return; }
    let key = (swim ? "swim:" : wc ? "wc:" : "") + nm + "#";
    for (let i = 0; i < set.length; i++) key += set[i].label + (off[set[i].id] ? "~" : "") + "|";
    if (wc && B && B.come && (!up || B.moved(el))) B.come(el);
    for (let i = 0; i < 7; i++) { const was = up && D.set && D.set[i] ? D.set[i].label : null, is = set[i] ? set[i].label : null; if (is != null) { const b = bornAt(is, now); if (was !== is) D.born[i] = b; D.seen[is].t = now; } }
    D.set = set; D.off = off;
    if (D.key !== key) {
      D.key = key;
      // column-reverse: the last child sits on top, so the name rides above
      // the buttons (none in the water: the swim verb has no person)
      el.innerHTML = set.map((v, i) =>
        '<button class="svbtn' + (off[v.id] ? " off" : "") + '" type="button" data-i="' + i + '">' + v.label + "</button>").join("") +
        (nm ? '<div class="sv-who"></div>' : "");
      if (nm) el.querySelector(".sv-who").textContent = nm;
      el.classList.toggle("swim", swim); el.classList.toggle("wc", wc);
    }
    el.classList.add("show");
  }
  function wall() { return typeof performance !== "undefined" && performance.now ? performance.now() : Date.now(); }
  // (what became of the last press, for whoever looks from outside: dock.last(). A verb that broke said nothing to anybody.)
  function dockTap(i) {
    const set = D.set, t = wall(), is = (why) => { D.last = { label: set && set[i] ? set[i].label : "", why: why, t: t }; return why === "ran"; };
    if (!set || !D.el || !D.el.classList.contains("show") || i >= set.length) return is("gone");
    if (D.off[set[i].id]) return is("off");              // he is not at your fist yet
    if (t - D.at < 300) return is("again");
    if (t - (D.born[i] || 0) < FRESH) return is("fresh");
    D.at = t; const v = set[i]; is("ran");
    try { v.fn(); } catch (e) { D.last.why = "broke"; console.error("[by the thumb] " + v.id, e); }
    return true;
  }
  function onDockPress(e) {
    const b = e.target && e.target.closest && e.target.closest("#survVerbs .svbtn");
    if (!b) return;
    e.preventDefault();
    dockTap(+b.dataset.i);
  }
  document.addEventListener("touchstart", onDockPress, { passive: false });
  document.addEventListener("mousedown", onDockPress);

  /* ---- THE TRANSITIONS: held / carried / dropped / thrown ----------------
     Watched off the player's own verb session, so it does not matter which
     surface started it (the dock, hold E, the prison's cluster, the city's
     wheel): each change is told once. A hold that becomes another verb on the
     same man (the cuffs going on, a march) is not a drop. */
  const HAND = { grab: "held", carry: "carried", drag: "carried" };
  let wT = null, wK = "";
  function tell(t, kind) {
    const h = game();
    if (h && h.onHands) { try { h.onHands(t, kind); } catch (e) {} }
    const Vo = t && t.dead ? null : CBZ.voice;
    if (Vo && typeof Vo.react === "function") { try { Vo.react(t, kind, { by: me() }); } catch (e) {} }
  }
  function watch() {
    const v = VB(), pa = v ? me() : null;
    let t = null, k = "", other = null;
    const S = pa ? v.sessionOf(pa) : null;
    if (S && S.a === pa) {
      if (S.verb === "throw") { t = S.t; k = "thrown"; }
      else if (HAND[S.verb] && !S.tFree && S.phase !== "approach") { t = S.t; k = HAND[S.verb]; }
      else other = S.t;
    }
    if (t === wT && k === wK) return;
    if (wT && wK !== "thrown" && t !== wT && other !== wT && !wT.dead) tell(wT, "dropped");
    if (t && (t !== wT || k !== wK)) tell(t, k);
    wT = t; wK = k;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(46.5, watch);

  CBZ.handVerbs = {
    held: held, near: near, verb: verb, over: () => Object.keys(over), loadScale: loadScale, throwWord: throwWord, THROW_WORD: THROW_WORD,
    dock: { show: dockShow, hide: dockHide, pins: dockPins, shown: function () { return !!(D.el && D.el.classList.contains("show")); }, last: function () { return D.last; } },
    games: GAMES, game: game, cands: cands, touched: touched, farOpts: farOpts,
  };
})();
