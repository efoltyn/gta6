/* ============================================================
   systems/touch_layout.js — WHERE A FLOATING BUTTON MAY GO.

   Pure rectangle math, no DOM and no THREE, so the page and plain node run
   the same code (tools/verb-cluster-layout-check.mjs proves it on iPad and
   phone sizes). Two callers:

     CBZ.touchLayout.verbColumn(o)   the verbs you get when you tap a person
                                     (city/verbwheel.js). OWNER 2026-09-29:
                                     "look how stupid the buttons look when
                                     you press someone": eight pills on a
                                     circle overlapped each other and sat on
                                     the man's face. Now: one tidy column of
                                     real, measured pills BESIDE him, never
                                     over his head or body, never off screen,
                                     never on another control.
     CBZ.touchLayout.exitSlot(o)     the one way out of a seat (systems/
                                     seat_exit.js #tExit). OWNER: "the button
                                     to get out of chairs or to exit cars is
                                     really high on the screen and weirdly
                                     placed". It now stands on top of the
                                     right-thumb cluster (or beside it when a
                                     short screen has no room above), measured
                                     against whatever cluster is live.

   A rect is { x, y, w, h } in CSS px, y down.
============================================================ */
(function (root) {
  "use strict";

  function overlaps(a, b, pad) {
    pad = pad || 0;
    return a.x < b.x + b.w + pad && a.x + a.w + pad > b.x && a.y < b.y + b.h + pad && a.y + a.h + pad > b.y;
  }
  function inside(r, W, H, m) {
    return r.x >= m.left - 0.5 && r.y >= m.top - 0.5 && r.x + r.w <= W - m.right + 0.5 && r.y + r.h <= H - m.bottom + 0.5;
  }
  function margins(m) {
    m = m || {};
    return { top: m.top != null ? m.top : 12, right: m.right != null ? m.right : 12, bottom: m.bottom != null ? m.bottom : 12, left: m.left != null ? m.left : 12 };
  }
  function clamp(v, lo, hi) { return hi < lo ? lo : Math.max(lo, Math.min(hi, v)); }
  function hits(r, avoid, pad) {
    let n = 0;
    for (let i = 0; i < avoid.length; i++) if (avoid[i] && overlaps(r, avoid[i], pad)) n++;
    return n;
  }

  /* ---- THE VERB COLUMN ------------------------------------------------------
     o.W, o.H        viewport
     o.sizes         [{w,h}] in reading order: the likely verb first, "More" last
     o.body          the person's rect on screen (head to hips); nothing covers it
     o.anchor        {x,y} the point the column is beside (his chest)
     o.avoid         [rect] other controls on the glass (stick, buttons, radar)
     o.gap           px between pills (8)
     o.margin        screen margins (safe areas included by the caller)
     o.prefer        "right" | "left": the side it was on last frame (no flip-flop)
   -> { side, rects:[{x,y,w,h}], cols, score }
     Pills stack top-down in one column; a column taller than the screen
     wraps into a second column further out. The column is centred on the
     anchor's height and slid (never shrunk) to stay on screen and off other
     controls. Places are tried in order (the preferred side, the other side,
     under him, over him, each sliding away from its natural spot) and the
     first that is on screen, clear of his body and clear of every control
     wins. If none is clean the cheapest does, and the costs are ordered:
     off screen > on his face > on another control > on his legs. */
  function verbColumn(o) {
    // one column; if that cannot be placed clean (a tall list on a small
    // phone), the same pills in two, then three, shorter columns
    const n = (o.sizes || []).length;
    let best = null;
    const splits = [Infinity, Math.ceil(n / 2), Math.ceil(n / 3)];
    for (let k = 0; k < splits.length; k++) {
      if (k && splits[k] >= splits[k - 1]) continue;
      const r = solveColumn(o, splits[k]);
      if (r && r.score === 0) return r;
      if (r && (!best || r.score < best.score)) best = r;
    }
    return best;
  }
  function solveColumn(o, perCol) {
    const W = o.W, H = o.H, gap = o.gap != null ? o.gap : 8, m = margins(o.margin);
    const sizes = o.sizes || [];
    const avoid = o.avoid || [];
    const body = o.body || { x: o.anchor.x - 20, y: o.anchor.y - 40, w: 40, h: 80 };
    const ax = o.anchor ? o.anchor.x : body.x + body.w / 2;
    const ay = o.anchor ? o.anchor.y : body.y + body.h / 2;
    const clear = o.clear != null ? o.clear : 14;      // air between his body and the column
    const availH = H - m.top - m.bottom;

    // split into columns that each fit the screen height (and perCol pills)
    const cols = [];
    let cur = [], curH = 0;
    for (let i = 0; i < sizes.length; i++) {
      const h = sizes[i].h;
      const add = cur.length ? gap + h : h;
      if (cur.length && (curH + add > availH || cur.length >= perCol)) { cols.push(cur); cur = []; curH = 0; }
      cur.push(i); curH += cur.length > 1 ? gap + h : h;
    }
    if (cur.length) cols.push(cur);
    const colW = cols.map(function (c) { let w = 0; for (const i of c) w = Math.max(w, sizes[i].w); return w; });
    const colH = cols.map(function (c) { let h = 0; for (let k = 0; k < c.length; k++) h += sizes[c[k]].h + (k ? gap : 0); return h; });
    const blockW = colW.reduce(function (a, b) { return a + b; }, 0) + gap * (cols.length - 1);
    const blockH = Math.max.apply(null, colH.concat([0]));

    function build(x0, y0, outward) {
      // outward: +1 columns grow to the right, -1 to the left
      const rects = new Array(sizes.length);
      let cx = outward > 0 ? x0 : x0 + blockW;
      for (let c = 0; c < cols.length; c++) {
        const w = colW[c];
        const left = outward > 0 ? cx : cx - w;
        let y = y0;
        for (const i of cols[c]) {
          const s = sizes[i];
          // pills hug the person's side: left-aligned on his right, right-aligned on his left
          const x = outward > 0 ? left : left + w - s.w;
          rects[i] = { x: x, y: y, w: s.w, h: s.h };
          y += s.h + gap;
        }
        cx = outward > 0 ? cx + w + gap : cx - w - gap;
      }
      return rects;
    }
    const yLo = m.top, yHi = H - m.bottom - blockH;
    const xLo = m.left, xHi = W - m.right - blockW;
    const yMid = clamp(ay - blockH / 2, yLo, yHi);
    const player = o.player || null;
    // his face is the top third of his body: nothing ever covers it. The player's
    // own body is avoided even more strongly so robbery verbs never cover you.
    const face = { x: body.x, y: body.y, w: body.w, h: Math.max(20, body.h * 0.34) };
    function score(rects) {
      let sc = 0;
      for (const r of rects) {
        if (!inside(r, W, H, m)) sc += 1000;
        if (player && overlaps(r, player, 4)) sc += 800;
        if (overlaps(r, face, 2)) sc += 500;
        if (overlaps(r, body, 2)) sc += 20;
        sc += hits(r, avoid, 4) * 40;
      }
      return sc;
    }
    // y (or x) positions to try: the natural one first, then sliding away from it
    function slides(v0, lo, hi) {
      const out = [clamp(v0, lo, hi)];
      for (let d = 24; d <= Math.max(hi - lo, 0) + 24; d += 24) {
        if (v0 - d >= lo - 23) out.push(clamp(v0 - d, lo, hi));
        if (v0 + d <= hi + 23) out.push(clamp(v0 + d, lo, hi));
      }
      return out;
    }
    const tries = [];
    const sideRight = function () {
      const x0 = clamp(body.x + body.w + clear, xLo, xHi);
      for (const y of slides(yMid, yLo, yHi)) tries.push({ side: "right", rects: build(x0, y, 1) });
      if (player) {
        const xp = clamp(Math.max(body.x + body.w, player.x + player.w) + clear, xLo, xHi);
        if (Math.abs(xp - x0) > 6) for (const y of slides(yMid, yLo, yHi)) tries.push({ side: "right", rects: build(xp, y, 1) });
      }
    };
    const sideLeft = function () {
      const x0 = clamp(body.x - clear - blockW, xLo, xHi);
      for (const y of slides(yMid, yLo, yHi)) tries.push({ side: "left", rects: build(x0, y, -1) });
      if (player) {
        const xp = clamp(Math.min(body.x, player.x) - clear - blockW, xLo, xHi);
        if (Math.abs(xp - x0) > 6) for (const y of slides(yMid, yLo, yHi)) tries.push({ side: "left", rects: build(xp, y, -1) });
      }
    };
    const under = function () {
      const y0 = clamp(body.y + body.h + clear, yLo, yHi);
      for (const x of slides(ax - blockW / 2, xLo, xHi)) tries.push({ side: "below", rects: build(x, y0, 1) });
    };
    const over = function () {
      const y0 = clamp(body.y - clear - blockH, yLo, yHi);
      for (const x of slides(ax - blockW / 2, xLo, xHi)) tries.push({ side: "above", rects: build(x, y0, 1) });
      if (player) {
        const yp = clamp(Math.min(body.y, player.y) - clear - blockH, yLo, yHi);
        if (Math.abs(yp - y0) > 6) for (const x of slides(ax - blockW / 2, xLo, xHi)) tries.push({ side: "above", rects: build(x, yp, 1) });
      }
    };
    // across his chest, under the face: the last resort before his face
    const chest = function () {
      const y0 = clamp(face.y + face.h + clear, yLo, yHi);
      for (const x of slides(ax - blockW / 2, xLo, xHi)) tries.push({ side: "chest", rects: build(x, y0, 1) });
    };
    if (o.prefer === "left") { sideLeft(); sideRight(); } else { sideRight(); sideLeft(); }
    under(); over(); chest();
    let best = null;
    for (let k = 0; k < tries.length; k++) {
      const c = tries[k];
      c.score = score(c.rects);
      c.cols = cols.length;
      if (c.score === 0) return c;
      if (!best || c.score < best.score) best = c;
    }
    return best;
  }

  /* ---- THE WAY OUT ------------------------------------------------------------
     o.W, o.H        viewport
     o.size          {w,h} of the exit button
     o.cluster       [rect] the live right-thumb controls (buttons, pedals, dial)
     o.avoid         [rect] everything else it must not sit on (stick, hotbar,
                     radar, pause, money)
     o.gap           px between it and the cluster (12)
     o.margin        screen margins (safe areas included by the caller)
   -> { x, y, w, h, where, score }
     1. on top of the right-edge column, right-aligned with it: where the
        thumb already is, the way every console game stacks its buttons
        (only while that is below the top 30% of the screen)
     2. beside the cluster at thumb height, just left of it
     3. anywhere down the left edge of the cluster
     With no cluster at all it sits in the bottom-right corner itself. */
  function exitSlot(o) {
    const W = o.W, H = o.H, gap = o.gap != null ? o.gap : 12, m = margins(o.margin);
    const w = o.size.w, h = o.size.h;
    const cl = (o.cluster || []).filter(function (r) { return r && r.w > 0 && r.h > 0; });
    const all = cl.concat((o.avoid || []).filter(Boolean));
    const cands = [];
    if (!cl.length) {
      cands.push({ x: W - m.right - w, y: H - m.bottom - h, where: "corner" });
    } else {
      let R = -1e9, L = 1e9, B = -1e9;
      for (const r of cl) { R = Math.max(R, r.x + r.w); L = Math.min(L, r.x); B = Math.max(B, r.y + r.h); }
      // the right-edge column: controls whose right side is near the cluster's
      let colTop = 1e9;
      for (const r of cl) if (r.x + r.w >= R - 40) colTop = Math.min(colTop, r.y);
      // not up in the top of the screen: that is where it was, and it was wrong
      if (colTop - gap - h >= H * 0.3) cands.push({ x: R - w, y: colTop - gap - h, where: "above" });
      // left of the cluster: at the thumb (bottom), then stepping up its side
      for (let y = B - h; y >= m.top; y -= h + gap) {
        let left = 1e9;
        for (const r of cl) if (r.y < y + h + gap && r.y + r.h > y - gap) left = Math.min(left, r.x);
        if (left > 1e8) left = L;
        cands.push({ x: left - gap - w, y: y, where: "beside" });
      }
    }
    let best = null;
    for (const c of cands) {
      const r = { x: c.x, y: c.y, w: w, h: h };
      let score = inside(r, W, H, m) ? 0 : 100;
      score += hits(r, all, 6);
      const out = { x: Math.round(c.x), y: Math.round(c.y), w: w, h: h, where: c.where, score: score };
      if (score === 0) return out;
      if (!best || score < best.score) best = out;
    }
    return best;
  }

  /* ---- THE FLIGHT DECK --------------------------------------------------------
     OWNER (iPad + iPhone, flying the B-2): "the bomb selection is very slop-
     looking, and it's blocked by the turn-left button." Root cause: the flight
     controls were two layouts that never knew about each other. The thumb
     column (#tvBtns) was a CSS flex stack off the right edge, and the bomb rail
     (#tvAux) was a second stack at a hard-coded right:140/bottom:142, written
     for a column 128 px wide. The rudder pair is 178 px wide, so TURN L sat on
     BOMB and the payload pill on every screen.

     Now every flight control has ONE rect, computed here from ONE table, for
     the helicopter and every fixed-wing aircraft alike. Each row of the table
     says where a control goes ACROSS (against the right edge, left of another
     control, centred over one) and then DROPS it from the bottom of the safe
     area until it rests on nothing: no other control, not the stick, not any
     other HUD rect the caller passes. Things stack the way they would in a
     real cockpit panel instead of being nailed to pixel offsets.

     Two tables: WIDE (one long bottom row; any screen with the width) and TALL
     (two narrow columns; a phone held upright, where the stick owns the
     bottom-left). Each is tried at the screen's own scale and then smaller,
     and the first clean fit wins; if nothing is clean the least bad does.

     o.W, o.H        viewport (CSS px)
     o.safe          {top,right,bottom,left} safe-area insets
     o.present       {id:true} which controls exist right now (see DECK_SIZE)
     o.stores        number of cells in the stores strip
     o.avoid         [rect] the stick and any other HUD the deck must not cover
   -> { table, s, rects:{id:rect}, score }                                    */
  // Sizes at scale 1 (an iPad). Every control is at least 44 px at the
  // smallest scale the solver will use, Apple's minimum touch target.
  /* NO RUDDER / PEDAL PAIR (owner 2026-10-29, the Isles F-35 on a phone:
     "way too many steering buttons, and there's no weapon button"). The
     stick is the whole of the steering: a plane banks to turn and steers
     its nosewheel with the same sideways push on the runway (city/
     aircraftphysics.js planeStep), and a helicopter's sideways push turns
     its nose at the hover and banks it at speed (city/playeraircraft.js
     flyHeliV2). The deck is power, the weapon, and the view. */
  /* THE CAR AND THE PASSENGER SEAT ARE DECKS TOO (owner 2026-12-21, an
     iPhone held sideways in Frontier: "button layout on iPhone is HORRIBLE
     and takes up way too much screen"). The car's controls were the last
     ones still nailed to CSS offsets, sized by screen WIDTH: an iPhone on
     its side is 852 px wide, so it got the iPad sizes on a screen 393 px
     tall, the dial sat in the middle of the road, the TILT / SEAT / VIEW
     column climbed into the speed-limit sign and the fuel line, and the
     way out landed mid-screen beside it. Now every car control, the dial
     and the limit-and-fuel cluster are rows of this same table, at the
     screen's own scale: steering in the left corner, pedals in the right,
     the dial beside the brake, the small pills over the steering. */
  const DECK_SIZE = {
    pwrUp: { w: 100, h: 66 }, pwrDn: { w: 100, h: 66 },
    fire: { w: 84, h: 84 }, bomb: { w: 70, h: 70 }, flare: { w: 62, h: 62 },
    view: { w: 60, h: 57 }, dial: { w: 118, h: 118 },
    steerL: { w: 92, h: 70 }, steerR: { w: 92, h: 70 },
    gas: { w: 88, h: 120 }, brake: { w: 80, h: 84 },
    // (57: at a phone's scale, 0.7 to 0.8, that is a finger; 48 was 34 to 37 px)
    tilt: { w: 88, h: 57 }, seat: { w: 68, h: 57 }, lamps: { w: 72, h: 57 }, horn: { w: 68, h: 57 },
    take: { w: 176, h: 62 }, boost: { w: 84, h: 62 },
  };
  const STORE_CELL = { w: 66, h: 52, gap: 3, pad: 3 };
  const EXIT_SLOT = { w: 136, h: 56 };      // #tExit is not scaled; its slot is not either
  // x rules: "R" against the right margin, "L" against the left margin,
  // {left:[ids]} left of the leftmost present id, {over:[ids]} centred over
  // the first present id, {flush:[ids]} right-aligned with it. y is always the
  // drop; rows sharing `row` drop together and keep one bottom line. `floor`
  // marks the thumb's resting row: if it cannot sit on the bottom margin the
  // table does not fit this screen. `stack` drops from ON TOP of everything
  // already in its column (the strip and the way out cap the cluster; they
  // never wedge into a gap inside it).
  // `right:[ids]` puts a control just right of the rightmost present id.
  // `cluster` is city/carcluster.js's limit-and-fuel readout: its size is the
  // caller's measurement (o.sizes), never scaled here.
  const DECK_TABLES = {
    // THE CAR. Steering on the left floor, the small pills over it; GAS on
    // the right edge, BRAKE inboard of it. The dial sits on the floor beside
    // the brake, between it and the hotbar ("Low"); when the bar is too wide
    // for that, it rides on the brake instead ("High") — never risen out over
    // the road. The limit-and-fuel cluster and the way out cap the right
    // column, under the money.
    driveLow: [
      { id: "gas", x: "R", floor: 1 },
      { id: "brake", x: { left: ["gas"] }, floor: 1 },
      { id: "steerL", x: "L", floor: 1, row: "steer" },
      { id: "steerR", x: { right: ["steerL"] }, floor: 1, row: "steer" },
      { id: "dial", x: { left: ["brake", "gas"] }, floor: 1 },
      { id: "fire", x: { over: ["gas"] }, stack: 1 },
      // the rocket under the tail (city/carrocket.js), a thumb's width from GAS
      { id: "boost", x: { over: ["brake"] }, stack: 1, side: { id: "boost", x: { left: ["brake"] } } },
      { id: "exit", x: "R", stack: 1 },
      { id: "cluster", x: "R", stack: 1 },
      { id: "tilt", x: "L", row: "util", stack: 1 },
      { id: "seat", x: { right: ["tilt"] }, row: "util", stack: 1 },
      { id: "view", x: { right: ["seat", "tilt"] }, row: "util", stack: 1, two: { id: "view", x: "L", row: "util2", stack: 1 } },
      { id: "lamps", x: { right: ["view", "seat", "tilt"] }, row: "util", stack: 1, tall: { id: "-" }, two: { id: "lamps", x: { right: ["view"] }, row: "util2", stack: 1 } },
      // THE HORN over the steering, by the left thumb; by night on an upright phone the lights sit beside it
      { id: "horn", x: "L", row: "horn", stack: 1, two: { id: "horn", x: { right: ["view", "lamps"] }, row: "util2", stack: 1 }, side: { id: "horn", x: { right: ["lamps", "view", "seat", "tilt"] }, row: "util", stack: 1 } },
      { id: "-", x: "L", tall: { id: "lamps", x: { right: ["horn"] }, row: "horn", stack: 1 }, two: { id: "-" } },
    ],
    driveHigh: [
      { id: "gas", x: "R", floor: 1 },
      { id: "brake", x: { left: ["gas"] }, floor: 1 },
      { id: "steerL", x: "L", floor: 1, row: "steer" },
      { id: "steerR", x: { right: ["steerL"] }, floor: 1, row: "steer" },
      { id: "dial", x: { flush: ["brake"] }, stack: 1 },
      { id: "fire", x: { over: ["gas"] }, stack: 1 },
      // the rocket under the tail (city/carrocket.js), a thumb's width from GAS
      { id: "boost", x: { over: ["brake"] }, stack: 1, side: { id: "boost", x: { left: ["brake"] } } },
      { id: "exit", x: "R", stack: 1 },
      { id: "cluster", x: "R", stack: 1 },
      { id: "tilt", x: "L", row: "util", stack: 1 },
      { id: "seat", x: { right: ["tilt"] }, row: "util", stack: 1 },
      { id: "view", x: { right: ["seat", "tilt"] }, row: "util", stack: 1, two: { id: "view", x: "L", row: "util2", stack: 1 } },
      { id: "lamps", x: { right: ["view", "seat", "tilt"] }, row: "util", stack: 1, tall: { id: "-" }, two: { id: "lamps", x: { right: ["view"] }, row: "util2", stack: 1 } },
      // THE HORN over the steering, by the left thumb; by night on an upright phone the lights sit beside it
      { id: "horn", x: "L", row: "horn", stack: 1, two: { id: "horn", x: { right: ["view", "lamps"] }, row: "util2", stack: 1 }, side: { id: "horn", x: { right: ["lamps", "view", "seat", "tilt"] }, row: "util", stack: 1 } },
      { id: "-", x: "L", tall: { id: "lamps", x: { right: ["horn"] }, row: "horn", stack: 1 }, two: { id: "-" } },
    ],
    // THE SHOTGUN SEAT: TAKE THE WHEEL under the right thumb, VIEW inboard,
    // the dial beside them on the floor (or on TAKE when the bar is wide)
    paxLow: [
      { id: "take", x: "R", floor: 1 },
      { id: "view", x: { left: ["take"] }, floor: 1 },
      { id: "dial", x: { left: ["view", "take"] }, floor: 1 },
      { id: "exit", x: "R", stack: 1 },
      { id: "cluster", x: "R", stack: 1 },
    ],
    paxHigh: [
      { id: "take", x: "R", floor: 1 },
      { id: "view", x: { left: ["take"] }, floor: 1 },
      { id: "dial", x: { flush: ["take"] }, stack: 1 },
      { id: "exit", x: "R", stack: 1 },
      { id: "cluster", x: "R", stack: 1 },
    ],
    wide: [
      { id: "pwrUp", x: "R", floor: 1 },
      { id: "fire", x: { left: ["pwrUp"] }, floor: 1 },
      { id: "dial", x: { left: ["fire", "pwrUp"] } },
      { id: "pwrDn", x: { flush: ["pwrUp"] } },
      { id: "bomb", x: { over: ["fire"] } },
      { id: "flare", x: { over: ["fire"] } },
      { id: "view", x: { over: ["dial"] } },
      { id: "stores", x: "R", stack: 1 },
      { id: "exit", x: "R", stack: 1 },
    ],
    tall: [
      { id: "pwrUp", x: "R", floor: 1 },
      { id: "fire", x: { left: ["pwrUp"] }, floor: 1 },
      { id: "pwrDn", x: { flush: ["pwrUp"] } },
      { id: "bomb", x: { over: ["fire"] } },
      { id: "flare", x: { over: ["fire"] } },
      { id: "view", x: "R" },
      { id: "dial", x: "L" },
      { id: "stores", x: "R", stack: 1 },
      { id: "exit", x: "R", stack: 1 },
    ],
  };
  // THE WAY OUT OF A PARKED BOMBER, a phone on its side: over stores, bomb and power it stood 49 px above the glass. There
  // it stands inboard of the dial.
  DECK_TABLES.wideOut = DECK_TABLES.wide.map(function (e) { return e.id === "exit" ? { id: "exit", x: { left: ["dial", "view", "fire", "pwrUp"] } } : e; });
  function deckSize(id, s, nStores, sizes) {
    if (id === "exit") return { w: EXIT_SLOT.w, h: EXIT_SLOT.h };
    if (sizes && sizes[id]) return { w: Math.round(sizes[id].w), h: Math.round(sizes[id].h) };
    if (id === "stores") {
      const n = Math.max(1, nStores | 0);
      return {
        w: Math.round((n * STORE_CELL.w + (n - 1) * STORE_CELL.gap + 2 * STORE_CELL.pad) * s),
        h: Math.round((STORE_CELL.h + 2 * STORE_CELL.pad) * s),
      };
    }
    const z = DECK_SIZE[id];
    return { w: Math.round(z.w * s), h: Math.round(z.h * s) };
  }
  function solveDeck(o, name, s) {
    const W = o.W, H = o.H, m = margins(o.safe && {
      top: 10 + (o.safe.top || 0), right: 12 + (o.safe.right || 0),
      bottom: 12 + (o.safe.bottom || 0), left: 12 + (o.safe.left || 0),
    });
    const gap = Math.round(10 * s);
    const avoid = (o.avoid || []).filter(Boolean);
    const present = o.present || {};
    const rects = {}, placed = [];
    const first = function (ids) { for (const id of ids) if (rects[id]) return rects[id]; return null; };
    function xFor(e, w) {
      if (e.x === "R") return W - m.right - w;
      if (e.x === "L") return m.left;
      if (e.x.right) {
        let hi = -Infinity;
        for (const id of e.x.right) if (rects[id]) hi = Math.max(hi, rects[id].x + rects[id].w);
        return hi === -Infinity ? m.left : hi + gap;
      }
      if (e.x.left) {
        let lo = Infinity;
        for (const id of e.x.left) if (rects[id]) lo = Math.min(lo, rects[id].x);
        return lo === Infinity ? W - m.right - w : lo - gap - w;
      }
      const r = first(e.x.over || e.x.flush);
      if (!r) return W - m.right - w;
      return e.x.over ? r.x + (r.w - w) / 2 : r.x + r.w - w;
    }
    // THE DROP: a group (one control, or a row that keeps one bottom line)
    // starts on the bottom margin and rises past whatever is in the way
    function drop(group, stack) {
      const obst = placed.concat(avoid);
      let yb = H - m.bottom;
      if (stack) for (const r of group) for (const b of placed) {
        if (r.x < b.x + b.w + gap && r.x + r.w + gap > b.x) yb = Math.min(yb, b.y - gap);
      }
      for (let guard = 0; guard < 64; guard++) {
        let hit = null;
        for (const r of group) {
          r.y = yb - r.h;
          for (const b of obst) if (overlaps(r, b, gap - 0.5) && (!hit || b.y < hit.y)) hit = b;
        }
        if (!hit) break;
        yb = hit.y - gap;
      }
      for (const r of group) { r.y = yb - r.h; placed.push(r); }
    }
    // a phone held upright has the height and not the width: what would be the fourth pill in a row has its own
    // over it (`tall`). In the row, it reached under the dial and carried all four up into the middle of the road
    const table = o.H > o.W && o.W < 600 ? DECK_TABLES[name].map((e) => o.two && e.two || e.tall || e)
      // on its side it has the width and not the height: the horn in the row (over it, it met the radar and went up past the edge of the glass)
      : o.W > o.H && o.H < 480 ? DECK_TABLES[name].map((e) => e.side || e) : DECK_TABLES[name];
    for (let i = 0; i < table.length; ) {
      const row = table[i].row, stack = !!table[i].stack;
      const group = [];
      do {
        const e = table[i++];
        if (!present[e.id]) continue;
        const z = deckSize(e.id, s, o.stores, o.sizes);
        const r = { x: xFor(e, z.w), y: 0, w: z.w, h: z.h };
        if (e.floor) r.floor = 1;
        rects[e.id] = r; group.push(r);
      } while (row && i < table.length && table[i].row === row);
      if (group.length) drop(group, stack);
    }
    let score = 0;
    const ids = Object.keys(rects);
    for (let i = 0; i < ids.length; i++) {
      const r = rects[ids[i]];
      r.x = Math.round(r.x); r.y = Math.round(r.y);
      if (!inside(r, W, H, m)) score += 1000;
      if (r.floor) { if (r.y + r.h < H - m.bottom - 0.5) score += 300; delete r.floor; }
      for (let j = i + 1; j < ids.length; j++) if (overlaps(r, rects[ids[j]], 2)) score += 100;
      score += hits(r, avoid, 2) * 50;
    }
    // THE SMALL PILLS BELONG OVER THE STEERING. A row too wide for the gap beside the
    // dial came to rest on top of the dial, in the middle of the car and the road
    // (two things in the hotbar were enough on an upright phone). `lift`: how far
    // the lowest of them hangs over the thumb; a smaller deck without it is better
    let lift = 0;
    const st = rects.steerL, near = st && ["tilt", "seat", "view"].map((id) => rects[id]).filter(Boolean);
    if (near && near.length) lift = Math.max(0, Math.round(st.y - Math.max(...near.map((r) => r.y + r.h)) - gap - 3));
    return { table: name, s: s, rects: rects, score: score, lift: lift };
  }
  const DECK_KINDS = {
    flight: ["wide", "tall", "wideOut"],
    drive: ["driveLow", "driveHigh"],
    pax: ["paxLow", "paxHigh"],
  };
  // o.kind: "flight" (default) | "drive" | "pax"; o.sizes: {id:{w,h}} measured
  // controls (the cluster). Same solver, same rules, one table per context.
  function deck(o) {
    const pair = DECK_KINDS[o.kind] || DECK_KINDS.flight;
    // the screen's own scale: an iPad is 1, a phone ~0.8
    const s0 = clamp(Math.min(o.W, o.H) / 480, 0.74, 1);
    let best = null;
    const keep = (r) => { if (!best || r.score < best.score || r.score === best.score && r.lift < best.lift) best = r; return r.score === 0 && !r.lift; };
    if (o.kind === "drive" || o.kind === "pax") {
      // a seat's tables are preferences, not shapes: full-size controls in
      // the second table beat shrunken ones in the first
      for (let s = s0; s >= 0.7 - 1e-6; s -= 0.04)
        for (const name of pair) if (keep(solveDeck(o, name, +s.toFixed(3)))) return best;
      // still over the dial on the smallest upright phone: VIEW goes up a row, TILT and SEAT stay by the thumb
      if (best && best.lift && !o.two && o.H > o.W) { const r = deck(Object.assign({}, o, { two: 1 })); if (r && r.score <= best.score && r.lift < best.lift) return r; }
      if (best && best.score === 0) return best;
      // nothing fits (a sideways phone under a hotbar that fills the bottom
      // edge): the deck lets go of what only reads out — the cluster goes
      // back to its own corner — before it lets a control leave the glass
      if (o.present && o.present.cluster) {
        const r = deck(Object.assign({}, o, { present: Object.assign({}, o.present, { cluster: 0 }) }));
        if (r && r.score < best.score) { r.dropped = ["cluster"]; return r; }
      }
      return best;
    }
    // a narrow screen (a phone held upright) tries the two-column table first
    for (const name of (o.W < 600 ? ["tall", "wide", "wideOut"] : pair)) {
      for (let s = s0; s >= 0.7 - 1e-6; s -= 0.04) {
        if (keep(solveDeck(o, name, +s.toFixed(3)))) return best;
      }
    }
    return best;
  }
  function flightDeck(o) { return deck(Object.assign({}, o, { kind: "flight" })); }

  /* A fourth pill beside TILT, SEAT and VIEW reaches into the road on the smallest
     phone held sideways (an iPhone SE, 667 px). There the headlight switch waits
     while somebody rides along: SEAT has its place. */
  function lampsFit(W, H, seat) { return !(seat && W > H && W < 700); }
  // no room for BOOST on the smallest phone held sideways: it pushed the way out off the glass (the choice wheel has it there)
  function boostFit(W, H) { return !(W > H && W < 640); }
  /* ---- THE ONE PLACE OF EVERY WORD ------------------------------------------
     OWNER (2026-12-23): "interaction options are all over the screen they should be more intentionally and better layout
     for phone and desktop not blocking things but not avoiding blocking things intentional better placement".
     Whatever can be done is one short column, always here, and it does not step aside for what lies behind it:
       a phone held upright    over the round buttons, their right edge its right edge, the likeliest word lowest
       held sideways, a tablet left of the round buttons, standing on the bar
       in a seat, upright      over the way out, in the water over the buttons of that corner (on its side as on foot)
       a screen with a mouse   right of the crosshair, downward from it, the likeliest on top
     o.W, o.H  the glass     o.fire  FIRE's rect     o.bar, o.exit  the hotbar's and the way out's rects or null
     o.deck    [rect] the controls of a vehicle, null on foot
     -> { x, y, rows }  touch: x the RIGHT edge, y the BOTTOM edge, rows how many words stand there (3 at most)
        mouse: x the LEFT edge, y the TOP edge */
  const WORD_H = function (W, H) { return H <= 480 ? 42 : W >= 700 && H >= 550 ? 58 : 48; };
  function wordPlace(o) {
    const W = o.W, H = o.H;
    if (o.mouse) return { x: Math.round(W / 2 + Math.max(90, Math.min(150, W * 0.08))), y: Math.round(H * 0.5 - 12), rows: 3 };
    const up = W <= 560, small = H <= 560, gap = small ? 9 : 12, inner = small ? 46 : 52, wh = WORD_H(W, H), wg = H <= 480 ? 6 : 8, f = o.fire;
    let x, y; const over = function (q) { x = Math.min(W - 12, Math.round(q.x + q.w)); y = Math.round(q.y - 10); };
    if (o.deck && o.deck.length) {
      let t = null, l = null; for (const r of o.deck) if (r.x + r.w / 2 > W / 2) { if (!t || r.y < t.y) t = r; if (!l || r.x < l.x) l = r; }
      if (up && o.exit) over(o.exit); else if (up) { x = W - 12; y = t ? Math.round(t.y - 10) : H - 214; } else { x = Math.round(l ? l.x - 12 : W - 153); y = Math.round(o.bar ? o.bar.y - 10 : H - 34); }
    } else {
      if (!f) { x = W - (up ? 16 : 28 + (small ? 70 : 84) + gap + inner); y = H - (up ? small ? 230 : 254 : 85); }
      else if (up) { x = Math.round(f.x + f.w); y = Math.round(f.y + f.h - 3 * inner - 2 * gap - 12); }          // (over the taller of the two columns: aim, reload, swap)
      else { x = Math.round(f.x - gap - inner - 12); y = Math.round(o.bar ? o.bar.y - 10 : f.y + f.h); }
    }
    if (o.exit && !(up && o.deck) && o.exit.x < x && o.exit.x + o.exit.w > x - 190 && o.exit.y < y && o.exit.y + o.exit.h > y - 3 * wh - 2 * wg) over(o.exit);
    const fit = Math.max(1, Math.floor((y - (up ? 60 : 44) - 22 + wg) / (wh + wg))); return { x: x, y: y, rows: Math.min(3, fit) };
  }
  const api = { wordPlace: wordPlace, lampsFit: lampsFit, boostFit: boostFit, verbColumn: verbColumn, exitSlot: exitSlot, deck: deck, flightDeck: flightDeck, STORE_CELL: STORE_CELL, overlaps: overlaps, inside: inside };
  if (typeof module === "object" && module && module.exports) module.exports = api;
  if (root) {
    const CBZ = root.CBZ || (root.CBZ = {});
    CBZ.touchLayout = api;
    if (!CBZ.wordPlace && root.document) CBZ.wordPlace = function () { return wordPlace({ W: root.innerWidth, H: root.innerHeight, mouse: true }); };          // (a glass: systems/touch.js)
  }
})(typeof window !== "undefined" ? window : null);
