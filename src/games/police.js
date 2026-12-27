/* ============================================================
   games/police.js — PRECINCT 13: GET YOUR BOY OUT, as a GAME PACKAGE.

   A paperwork heist ON the engine, inside a police station you walk into
   LEGALLY. Your lieutenant (LT. DECKER) got pinched with the crew's stash.
   Before the 20-minute shift change you must (1) FREE HIM — post steep cash
   bail at the window OR get the charges kicked by the corrupt desk sergeant
   (password bought from the bondsman outside, real cash at the vig) — and
   (2) RECOVER THE STASH from the EVIDENCE CAGE before it's logged out to the
   DA: a valid sign-out needs a CASE NUMBER (lifted from an unattended desk
   file while its owner is at the coffee machine) plus a BADGE glance that
   fools the rookie clerk but never the veteran (READ THE NAMEPLATE). His
   CHARGE METER rises while he keeps talking in the box — slide the lawyer
   card through the viewing-window tray to freeze it. The K-9 by the rear
   exit smells the stash on the way out = alarm, unless you tossed it the
   steak from the break room. The metal detector at the door trips on a
   drawn/metal weapon = immediate heat (real inventory/weapon state).
   Endings: WIN both · PARTIAL one · LOSE (made inside: the desk calls it in
   and the CITY's police want you, city/wanted.js) · LEAVE (walk out empty).

   ─── THERE IS NO PANEL (owner: "No dashboards are needed. Everything can
   be existing.") ────────────────────────────────────────────────────────
   Nothing here opens a card, a list or a result screen. What the old four
   panels did is asked of the person who does it, and he answers out loud:
     • LOU (the booth outside): ask about the sergeant, he names his price,
       "Buy the word" is then his row; the word is a note in his handwriting
       (city/paper.js). A loan is the same: he quotes the vig, you take it,
       the money comes out of his hand with a marker. What you owe him is on
       him too ("Pay Lou back"), and he lends nothing while you owe.
     • CLERK DA SILVA (the glass): ask about bail, she quotes it as of this
       minute, "Post bail" is her row, the receipt comes back through the
       tray. The charge sheet is a sheet she hands you.
     • SGT. KOWALCZYK (the front desk): say the word, he names his price,
       "Pay him" is his row.
     • THE CAGE CLERK (Pye or Mercer, read the nameplate): ask to sign the
       duffel out, show him what you have; if it checks out he unlocks the
       gate, WALKS to the shelf, carries the bag back and holds it out. You
       take it from him and it is on your shoulder (never an inventory row).
       The lock is on the gate ("Pick the lock"), the bag is on its shelf.
     • TINO (the wheelman at the beater): the job is his to tell, the time
       left is his to say, and the ending is "Tell him to drive": he takes
       the bag, Decker gets in, the car LEAVES. Nothing is announced.
   What you ask of a person is on the person (I.registerFor: E / I J K L /
   the wheel / a tap on him). The THINGS (the badge on the lectern, Reyes'
   file, the cage lock, the shelf, the document tray, the fridge, the K-9
   pen) are spots with one verb each (ctx.zone verbs).

   ─── WHAT IS PORTED vs REBUILT ─────────────────────────────────────────
   PORTED (pure logic salvaged verbatim from games/police.html, the 1823-line
   standalone design reference — no THREE, no DOM):
     • the SHIFT CLOCK  (SHIFT_LEN=1200, CASE_NO=4471-B)
     • the DUTY ROSTER rotation (CAGE_SHIFTS / COFFEE pulls / RECORDS_RUN /
       STUDY windows → cageClerkAt / awayAt / rosterAt)
     • CHAIN-OF-CUSTODY validation (custodyCheck: case# + badge-tier truth
       table — PYE takes an escort badge, MERCER the veteran does not)
     • the CHARGE METER climb + freeze, chargeTier ladder
     • BAIL-vs-BOND math (bailQuote 400+8·charges; bondsman password/bribe/
       loan-at-vig constants)
     • the K-9 SMELL check + the deterministic FLUORESCENT flicker schedule
   REBUILT as engine-native (the standalone's shell is DROPPED):
     • the venue — a compact precinct dressed with ctx.box/solid/light, only
       load-bearing props (WHY rule): detector, front desk, bail window,
       visitor podium+badge, roster board, coffee machine, break fridge,
       Reyes' case-file desk, evidence cage+gate+nameplate, interrogation
       viewing window+doc tray, holding bars, rear fire door, K-9 kennel,
       bondsman booth, the crew's extraction beater.
     • the CAST — every officer/clerk/sergeant/bondsman and the boy is a REAL
       city ped via ctx.npc (brain, wardrobe, gunpoint hands-up, cityKillPed
       death). The roster ROTATES them on the visible shift timer by driving
       their pinned staffPost between posts (handle.at()).
     • movement/camera/collision/money/HUD are the ENGINE's — the standalone's
       renderer/input/player controller are gone.

   ─── THE COP-FLAG DECISION (deliberate; documented per the brief) ─────────
   cityOutfitIsCop reads the PLAYER's worn outfit (g.cityWornOutfit.cop) — it
   is a player-impersonation predicate and is NEVER touched by how a package
   dresses peds. The real question is whether the precinct STAFF should read
   as police to the WANTED SYSTEM (i.e. carry kind:"cop"). DECISION: they do
   NOT. Staff are cast as PINNED ctx.npc peds (kind:"staff"), dressed with
   the uniform catalog's NON-cop fits (city/outfits.js CAT.precinct: the
   patrol uniform and duty belt; CAT.detective: plainclothes, shield on the
   belt) — never kind:"cop", never the cop:true "police" catalog fit. This follows the casino precedent (guard blacks,
   "no cop flag"). Consequences, all INTENDED for a legal walk-in:
     • killing a desk clerk is ordinary homicide heat via the ped death
       funnel — NOT an instant 5★ cop-kill (tgt.kind==="cop" path).
     • staff never patrol, gun-stop, join hunts, or deplete the finite police
       force pool — they stay pinned at their posts, which the observation/
       roster model needs.
     • the wanted ramp and the real city police (city/police.js, which we do
       not edit) are untouched: THIS precinct is a bureaucratic obstacle
       course, and "bringing heat in" is handled by the package's own metal
       detector, not by wiring the staff into the force.

   Determinism: BUILD + roster + flicker are byte-identical per seed (fixed
   constants / fixed-seed mulberry / ctx.rand only — multiplayer law #12).
   Runtime dialogue picks go through one reseedable funnel. Revert:
   CBZ.CONFIG.PKG_POLICE = false (nothing mounts; city/police.js untouched).
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE || !CBZ.games) return;
  const THREE = window.THREE;

  CBZ.CONFIG = CBZ.CONFIG || {};
  if (CBZ.CONFIG.PKG_POLICE == null) CBZ.CONFIG.PKG_POLICE = true;

  /* ==========================================================
     1. RANDOM — one runtime funnel (dialogue/flavor). RIGQ lets a
        probe force exact rolls; reseedable so the gate is stable.
        BUILD geometry never uses this (uses fixed consts + ctx.rand).
     ========================================================== */
  function mulberry32(a) {
    return function () {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  let runRng = mulberry32(707707);
  const RIGQ = [];
  function nextRand() { return RIGQ.length ? RIGQ.shift() : runRng(); }
  function seedRng(s) { runRng = mulberry32(s | 0); RIGQ.length = 0; }
  function pick(arr) { return arr.length ? arr[Math.floor(nextRand() * arr.length) % arr.length] : ""; }

  /* ==========================================================
     2. PURE RULES  (salvaged from games/police.html)
        Shift clock · duty roster · custody · charges · bail/bond ·
        K-9 · detector · flicker.  No THREE, no DOM — the live sim,
        simShift(n) and the gate all run THESE.
     ========================================================== */
  const SHIFT_LEN = 1200;            // 20:00 to shift change (seconds)
  const CASE_NO = "4471-B";          // the duffel's valid case number (on Reyes' file)

  // cage clerk rotation across the shift; who runs the log room when.
  const CAGE_SHIFTS = [[0, 420, "PYE"], [420, 840, "MERCER"], [840, 1200, "PYE"]];
  // FRESH POT chime pulls the scheduled officer off post for AWAY seconds.
  const COFFEE = [[160, "REYES"], [320, "PYE"], [480, "VOSS"], [640, "DASILVA"], [800, "MERCER"], [960, "PYE"], [1120, "REYES"]];
  const AWAY = 55;
  const RECORDS_RUN = [520, 585];    // Reyes leaves his desk for the records room
  const STUDY = [[200, 212], [650, 662], [1000, 1012]]; // Brisco reads the wanted board (poster memory)

  // BAIL vs BOND economy (the two money paths).
  const BOND = { PASSWORD: 200, BRIBE: 250, LOAN_NOW: 500, LOAN_OWED: 700 }; // loan = 40% vig
  function bailQuote(charges) { return (charges >= 100) ? null : Math.round(400 + 8 * Math.round(charges)); }
  function chargeTier(c) {
    return c >= 100 ? "RICO REFERRAL" : c >= 70 ? "TRAFFICKING" : c >= 45 ? "POSS. W/ INTENT" : "POSSESSION";
  }
  function awayAt(name, t) { for (const c of COFFEE) if (c[1] === name && t >= c[0] && t < c[0] + AWAY) return true; return false; }
  function cageClerkAt(t) {
    for (const s of CAGE_SHIFTS) if (t >= s[0] && t < s[1]) return awayAt(s[2], t) ? null : s[2];
    return null;
  }
  // who is ON POST RIGHT NOW. `lawyered` frees Voss from the interrogation.
  function rosterAt(t, lawyered) {
    t = Math.max(0, Math.min(SHIFT_LEN, t));
    return {
      frontDesk: "KOWALCZYK",
      lobby: "BRISCO",
      bail: awayAt("DASILVA", t) ? null : "DASILVA",
      cage: cageClerkAt(t),
      bullpenDesk: (awayAt("REYES", t) || (t >= RECORDS_RUN[0] && t < RECORDS_RUN[1])) ? null : "REYES",
      interrogation: (t < 120) ? null : (awayAt("VOSS", t) ? null : (lawyered ? null : "VOSS")),
      k9: "REX",
    };
  }
  // CHAIN OF CUSTODY — the sign-out truth table. PYE (rookie) accepts any
  // badge (tier ≥ 1, the lifted escort badge); MERCER (veteran, 22 years)
  // demands a real precinct star (tier ≥ 2) — READ THE NAMEPLATE.
  function custodyCheck(caseNo, badgeTier, t, lawyered) {
    const clerk = cageClerkAt(t == null ? (S ? S.t : 0) : t);
    if (!clerk) return { clerk: null, caseOk: false, badgeOk: false, accept: false, reason: "post empty" };
    const caseOk = caseNo === CASE_NO;
    const badgeOk = clerk === "PYE" ? (badgeTier | 0) >= 1 : (badgeTier | 0) >= 2;
    return {
      clerk, caseOk, badgeOk, accept: caseOk && badgeOk,
      reason: !caseOk ? "bad case number" : !badgeOk ? (clerk === "MERCER" ? "veteran wants a real star" : "needs any badge") : "ok",
    };
  }
  // K-9 SMELL — pass the pen carrying the stash and REX alarms, UNLESS he is
  // busy with the steak. Pure: the alarm truth from the three facts that matter.
  function k9Alarm(o) { o = o || {}; return !!o.duffel && !(o.steakDeployed && o.dogEating); }
  // METAL DETECTOR — a DRAWN gun or a held melee reads as metal at the gate.
  // A holstered/stowed piece passes (the challenge is bringing iron OUT).
  function armedEntry(w) { w = w || {}; return (!!w.gun && !w.stowed) || !!w.melee; }

  // deterministic fluorescent flicker over the cage (blinds the clerk in the
  // dark windows). Fixed seed → byte-identical schedule for the whole shift.
  const FLICK = (function () {
    const b = mulberry32(1313), ev = []; let t = 6;
    while (t < SHIFT_LEN + 40) { const dark = 1.6 + b() * 0.9; ev.push({ warn: t - 0.8, off: t, on: t + dark }); t += 6 + b() * 7; }
    return ev;
  })();
  function flickerPhaseAt(t) {
    for (const e of FLICK) { if (t >= e.warn && t < e.off) return "warn"; if (t >= e.off && t < e.on) return "dark"; }
    return "lit";
  }

  /* ==========================================================
     3. RUNTIME STATE — the current RUN (fresh each attempt); cross-run
        STATS live in ctx.state (persisted).  S is the live heist.
     ========================================================== */
  let C = null;       // package ctx (once mounted)
  let V = null;       // venue 3D refs
  let S = null;       // the live run (null until started)
  let Sbag = null;    // persisted stats bag
  let near = false, lastCage = "PYE", lastBoard = -1, lastErr = null;

  // debt: what you owe Lou. It outlives the run (he lends nothing while you owe).
  function bag() { return Sbag || (Sbag = C.state(() => ({ attempts: 0, wins: 0, partials: 0, busted: 0, bestTimeLeft: 0, debt: 0 }))); }
  function saveStats() { C && C.saveState(); }
  function fmtT(s) { s = Math.max(0, s); const m = Math.floor(s / 60), ss = Math.floor(s % 60); return String(m).padStart(2, "0") + ":" + String(ss).padStart(2, "0"); }

  function freshRun() {
    return {
      t: 0, started: false, ended: false, ending: null, endWhy: "", detained: false,
      heat: 0, heatPeak: 0, paid: 0, loanGot: 0, loanOwed: 0,
      charges: 35, chargesKicked: false, lawyered: false, talking: false,
      custody: [
        { t: "-1d", item: "E-3298 (9mm pistol)", caseNo: "4466-A", badge: "PCT-STAR", clerk: "MERCER", action: "SIGN-IN" },
        { t: "-4h", item: "E-3312 (duffel, narcotics)", caseNo: CASE_NO, badge: "PCT-STAR", clerk: "PYE", action: "SIGN-IN" },
      ],
      inv: { picks: true, badge: false, caseNo: null, card: true, steak: false, duffel: false },
      password: false, bribed: false, bailPaid: false, releaseAt: null, released: false, following: false,
      steakDeployed: false, dogEatUntil: 0, dogBarkCd: 0,
      cageOpen: false, pickProgress: 0,
      posterMemoryUntil: 0, veteranStrikes: 0,
      deckerLoc: "holding", stashLoc: "cage",
      detectorTrippedT: -1e9, prevZ: 99, extractDone: false,
      fetch: null,          // the cage clerk's walk to the shelf and back ({ who, leg, dir, hold })
      dwalk: null,          // Decker on his feet between two places ({ path, pose, face, line })
      briefed: false,
    };
  }
  function statSpent() { return S ? S.paid + S.loanOwed - S.loanGot : 0; }

  // charge meter climbs while the boy talks; freezes on the lawyer card.
  function chargeTalking() { return !!(S && S.deckerLoc === "interrogation" && !S.lawyered && !S.chargesKicked); }

  /* ==========================================================
     4. BUILD — the venue (deterministic; chunky; every prop a job)
     ========================================================== */
  const PAL = {
    wall: 0x8e9484, wain: 0x555f57, floor: 0x5a5e56, ceil: 0x2c3036, trim: 0x2e333a,
    desk: 0x6d5b41, desktop: 0x84765a, cage: 0x7a838e, bars: 0x39424e, steel: 0x525a64,
    navy: 0x24407a, navyD: 0x1b2a44, detBar: 0x525a64, gold: 0xd8b84a, green: 0x2fd06a,
    brick: 0x5c4a41, asphalt: 0x24272c, beater: 0x6b4f3a, dog: 0x5b4632,
  };
  const WALL_H = 5.0, T = 0.6;
  const LINK = 0.11;                 // one diamond of chain-link, metres (it was 0.6: a garden trellis)
  // the suspended ceiling the rooms are lit from, and an interior partition's thickness
  const CEIL = 3.8, PT = 0.2;

  function build(ctx, venue) {
    C = ctx;
    const g = venue.group;
    // Site venues do not claim a generated lot. Reserve the verified precinct
    // footprint now so later wildlife/nature passes cannot grow through it.
    if (venue.anchor && venue.anchor.bounds && CBZ.worldLayout && CBZ.worldLayout.reserve) {
      CBZ.worldLayout.reserve("pkg:precinct13", venue.anchor.bounds, { pad: 3, kind: "venue", source: "games/police" });
    }
    if (V && V._kioskDoor && CBZ.cityUnitDoors && CBZ.cityUnitDoors.remove) CBZ.cityUnitDoors.remove(V._kioskDoor);
    V = { origin: venue.origin, _venue: venue, g: g, pending: [], specs: {}, staff: {}, decker: null, lou: null, wheel: null, rex: null,
      roster: null, rosterCanvas: null, rosterTex: null, plate: null, plateCanvas: null, plateTex: null,
      cageGate: null, fireDoor: null, cell: null, car: null, card: null, steak: null,
      flickTubes: [], detLamp: null, coffeeLamp: null,
      now: 0, used: false, gateHeld: false, gateOpen: false, leave: null, _cur: {}, _pose: {}, _there: {}, _nav: {} };
    // THE BUILDING TAKES ITS OWN GROUND. Whatever site it is given (the
    // planned one, or the scan below), anything another system already stood
    // inside its walls (a beach's loungers and towels, a bush, a bench) is
    // taken out: hidden, its collider dropped, its seat or bed unregistered.
    // The site is not this file's to choose; its footprint is.
    clearFootprint(venue);
    V_clearT = [2, 15, 45];
    const wallRun = (x, y, z, w, h, d, col) => { B(x, y, z, w, h, d, col || PAL.wall); ctx.solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2); };
    /* PRECINCT 13 (2026-10-31 rebuild). The shell stays the shell (walls are
       walls), but everything a player handles or reads is now a real object
       in real metres on the merged store fixture kit (city/gunstore.js): a
       walk-through metal detector, a two-level front desk with monitors and
       a sign-in clipboard, the bail window's glass, a lectern with a real
       shield badge, a commercial coffee brewer, a two-door fridge, office
       desks with chairs and monitors, a CHAIN-LINK evidence cage (one alpha
       texture) whose gate swings on its hinge, a duffel with straps and
       handles, round-bar holding cells, a steel fire door with its push bar,
       the interrogation table with its cuff bar, a kennel with a gabled
       doghouse, the bondsman's safe, and a sedan for the getaway. ~10 draw
       calls for everything static. */
    const K = CBZ.storeFixtureKit;
    const k = K ? stationKit() : null;
    const B = (x, y, z, w, h, d, col) => { if (k) { k.frame(0, 0, 0, 0); k.box(x, y, z, w, h, d, col, "solid"); } else ctx.box(g, x, y, z, w, h, d, ctx.mat(col)); };
    const print = printer(ctx);   // every sign, poster and board of the station on one sheet
    const chain = chainLinkMat();
    const meshGeos = [];          // chain-link panels, merged into one mesh at the end
    const linkPanel = (x0, z0, x1, z1, y0, y1) => {
      const len = Math.hypot(x1 - x0, z1 - z0), h = y1 - y0;
      const geo = new THREE.PlaneGeometry(len, h);
      const uv = geo.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * len / LINK, uv.getY(i) * h / LINK);
      geo.rotateY(Math.atan2(-(z1 - z0), x1 - x0));
      geo.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
      meshGeos.push(geo);
    };

    // ---- shell: floor slab, perimeter walls (front door gap x[-2,2]), ceiling
    {
      const tile = ctx.canvasTex(256, 256, (cc, w, h) => {
        cc.fillStyle = "#8a8c84"; cc.fillRect(0, 0, w, h);
        const cols = ["#8f9188", "#86887f", "#93958c", "#7f8179"];
        for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { cc.fillStyle = cols[(i * 3 + j * 5) % 4]; cc.fillRect(i * 64 + 1, j * 64 + 1, 62, 62); }
        cc.fillStyle = "rgba(60,62,58,.18)"; for (let i = 0; i < 4; i++) cc.fillRect(i * 64 + 20, ((i * 37) % 64) + 10, 18, 3);
      }, 16, 16);
      const slab = new THREE.Mesh(new THREE.BoxGeometry(32, 0.2, 32), new THREE.MeshLambertMaterial({ map: tile }));
      slab.position.set(0, 0.02, -5); slab.receiveShadow = true; g.add(slab);
    }
    B(0, WALL_H + 0.15, -5, 32, 0.3, 32, PAL.ceil);         // the roof slab
    // YOU STAND ON THEM: the floor slab (top 0.12) and the roof the helipad is
    // painted on (top WALL_H + 0.3). Neither was a walk surface: you stood
    // 12 cm into the tiles, and a body on the roof fell through to the lobby.
    if (CBZ.platforms) {
      const o = venue.origin, oy = g.position.y || 0;
      for (let i = CBZ.platforms.length - 1; i >= 0; i--) if (CBZ.platforms[i].ref === g) CBZ.platforms.splice(i, 1);
      CBZ.platforms.push({ minX: o.x - 16, maxX: o.x + 16, minZ: o.z - 21, maxZ: o.z + 11, top: oy + 0.12, ref: g });
      CBZ.platforms.push({ minX: o.x - 16, maxX: o.x + 16, minZ: o.z - 21, maxZ: o.z + 11, top: oy + WALL_H + 0.3, ref: g });
      if (CBZ.markPlatformsDirty) CBZ.markPlatformsDirty();
    }
    // W: one box of the station's own fabric, merged with the rest of the kit
    const W = (x, y, z, w, h, d, col, kind) => { if (k) { k.frame(0, 0, 0, 0); k.box(x, y, z, w, h, d, col, kind || "solid"); } else B(x, y, z, w, h, d, col); };
    // A SIGN IS A THING: a board with thickness on the wall it is fixed to, its
    // face lettered to fit. (signPanel's bare one-sided card hung in the air
    // in front of the counters, and the WANTED header faced into its wall.)
    // (x, y, z) is the centre of the FACE; ry turns it (0 faces +z).
    const plate = (x, y, z, w, h, bg, fg, lines, ry, o) => {
      o = o || {};
      const ch = 128, cw = Math.max(64, Math.min(1024, Math.round(ch * w / h)));
      print.add(x, y, z, w, h, ry, cw, ch, true, (cc, W2, H2) => {
        cc.fillStyle = bg; cc.fillRect(0, 0, W2, H2);
        if (o.border) { cc.strokeStyle = o.border; cc.lineWidth = 6; cc.strokeRect(5, 5, W2 - 10, H2 - 10); }
        cc.fillStyle = fg; cc.textAlign = "center"; cc.textBaseline = "middle";
        const n = lines.length; let size = Math.floor((H2 - 26) / (n * 1.15));
        cc.font = "bold " + size + "px Arial";
        let widest = 1; for (const L of lines) widest = Math.max(widest, cc.measureText(L).width);
        if (widest > W2 - 30) { size = Math.floor(size * (W2 - 30) / widest); cc.font = "bold " + size + "px Arial"; }
        const lh = size * 1.15, y0 = H2 / 2 - (n - 1) * lh / 2;
        lines.forEach((L, i) => cc.fillText(L, W2 / 2, y0 + i * lh));
      });
      const nx = Math.round(Math.sin(ry || 0)), nz = Math.round(Math.cos(ry || 0));
      W(x - nx * 0.022, y, z - nz * 0.022, nz ? w + 0.08 : 0.04, h + 0.08, nz ? 0.04 : w + 0.08, o.frame || 0x1c1e22);
    };
    // the suspended ceiling: the rooms are 3.8 m high under it (they were 5 m,
    // a warehouse's height, with every sign and screen hung at half of it)
    W(0, CEIL + 0.03, -5, 31.4, 0.06, 29.4, 0xd6d8d0);
    /* THE STREET FRONT. It was a blank wall with a 4 m hole in it. Now: three
       windows a side onto the public lobby, a stone plinth, a portal with the
       station's name over glazed doors that stand open, the two blue lamps a
       police station hangs by its door, and a parapet round the roof the
       helicopter stands on. */
    const STONE = 0x6a6f68, STONE_L = 0xb9bbb0, ALU = 0x2f343a;
    for (const sd of [-1, 1]) {
      const cx = sd * 9;
      B(cx, 0.65, 10, 14, 1.3, T, PAL.wall);                 // under the sills
      B(cx, 3.85, 10, 14, 2.3, T, PAL.wall);                 // over the heads
      for (const pr of [[3.05, 2.1], [7, 2.2], [11, 2.2], [14.95, 2.1]]) B(sd * pr[0], 2.0, 10, pr[1], 1.4, T, PAL.wall);   // piers
      ctx.solid(cx - 7, 10 - T / 2, cx + 7, 10 + T / 2);
      for (const wx of [5, 9, 13]) {
        const x = sd * wx;
        W(x, 2.0, 10, 1.8, 1.4, 0.02, 0, "glass");
        W(x, 1.33, 10, 1.8, 0.06, 0.1, ALU, "metal"); W(x, 2.67, 10, 1.8, 0.06, 0.1, ALU, "metal");       // frame
        for (const e of [-0.87, 0, 0.87]) W(x + e, 2.0, 10, 0.06, 1.4, 0.1, ALU, "metal");                 // jambs + mullion
        W(x, 1.27, 10.36, 2.0, 0.07, 0.2, STONE_L);                                                        // stone sill
        W(x, 2.78, 10.33, 2.0, 0.16, 0.08, STONE_L);                                                       // head course
        W(x, 1.28, 9.66, 1.9, 0.04, 0.12, PAL.trim);                                                       // inside board
      }
    }
    B(0, WALL_H - 0.6, 10, 4.4, 1.4, T, PAL.wall);          // lintel over the door
    // the entrance: sidelights, a transom, two glazed leaves standing open inward
    /* THE LEAVES HANG ON THEIR HINGES (city/interior_programs.js cityUnitDoors: a hand on the push bar, systems/bodydoors.js) and
       fall shut behind whoever came through (streetDoors below). They stood swung in for good, drawn into the wall's own mesh. */
    const DR = CBZ.cityUnitDoors, doorsHang = !!(DR && DR.add); if (V_front) for (const d of V_front) if (DR && DR.remove) DR.remove(d); V_front = null;
    if (doorsHang) {
      const BAR = 0xb9bec4, leaf = (Lw, Hh) => {
        const l = [[Lw - 0.18, 0.22, 0.045, Lw / 2, 0.11, 0, ALU], [Lw - 0.18, 0.09, 0.045, Lw / 2, Hh - 0.045, 0, ALU]];
        for (const x of [0.045, Lw - 0.045]) l.push([0.09, Hh, 0.045, x, Hh / 2, 0, ALU]);
        for (const e of [-1, 1]) { l.push([Lw - 0.24, 0.035, 0.03, Lw / 2, 0.93, e * 0.075, BAR]); for (const x of [0.16, Lw - 0.16]) l.push([0.03, 0.03, 0.06, x, 0.93, e * 0.045, BAR]); }   // the push bars
        return leafFrom(Lw, Hh, l, [[Lw - 0.18, Hh - 0.31, 0.014, Lw / 2, 0.22 + (Hh - 0.31) / 2, 0]]);
      };
      const O = venue.origin; V_front = [];
      for (const e of [-1, 1]) { const col = ctx.solid(Math.min(e * 0.01, e * 1.09), 9.97, Math.max(e * 0.01, e * 1.09), 10.03, 0, 2.38); if (!col) continue; col.door = true; const d = DR.add({ id: "precinct:" + Math.round(O.x) + ":" + Math.round(O.z) + ":" + e, label: "Police", x: O.x + e * 0.529, z: O.z + 10, floorY: (g.position.y || 0) + 0.12, col, runX: true, w: 1.122, h: 2.26, hex: ALU, hinge: e, side: -1, root: g, free: true, leaf }); if (d) { d.at = { x: 0, z: 10, runX: true, w: 2.2 }; V_front.push(d); } }
    }
    for (const e of [-1, 1]) {
      W(e * 1.56, 1.3, 10, 0.86, 2.1, 0.02, 0, "glass");                                   // sidelight
      W(e * 1.56, 0.125, 10, 0.9, 0.25, 0.1, ALU, "metal");                                // its kick rail
      W(e * 1.13, 1.2, 10, 0.07, 2.4, 0.12, ALU, "metal"); W(e * 1.97, 1.2, 10, 0.07, 2.4, 0.12, ALU, "metal");
      ctx.solid(e * 1.1, 9.85, e * 2.0, 10.15);
      // the leaf, swung in against the sidelight: stiles, rails, glass, a push bar
      if (doorsHang) continue;
      const lx = e * 1.07, lz = 9.38;
      for (const zz of [8.87, 9.89]) W(lx, 1.2, zz, 0.045, 2.3, 0.09, ALU, "metal");
      for (const yy of [0.14, 1.05, 2.3]) W(lx, yy, lz, 0.045, yy < 0.2 ? 0.2 : 0.09, 1.02, ALU, "metal");
      W(lx, 1.2, lz, 0.016, 2.1, 0.94, 0, "glass");
      W(lx - e * 0.05, 1.05, lz, 0.03, 0.04, 0.8, 0xb9bec4, "metal");
      ctx.solid(lx - 0.05, 8.85, lx + 0.05, 9.93);
    }
    W(0, 2.44, 10, 4.0, 0.09, 0.12, ALU, "metal");                                         // transom bar
    W(0, 3.07, 10, 3.9, 1.16, 0.02, 0, "glass");
    for (const e of [-0.66, 0.66]) W(e, 3.07, 10, 0.06, 1.18, 0.1, ALU, "metal");
    // the portal: pilasters, an entablature with the name, the two lamps
    for (const e of [-1, 1]) {
      W(e * 2.35, 1.95, 10.42, 0.6, 3.9, 0.24, STONE_L);
      W(e * 2.35, 0.2, 10.45, 0.72, 0.4, 0.3, STONE);
      W(e * 2.35, 3.86, 10.45, 0.72, 0.14, 0.3, STONE_L);
      // the lamp: a bracket off the pilaster, a blue glass lantern under a cap
      W(e * 2.35, 2.95, 10.66, 0.05, 0.05, 0.3, 0x1c1e22, "metal");
      if (k) {
        k.frame(e * 2.35, 0, 10.82, 0);
        k.cyl(0, 2.78, 0, 0.13, 0.1, 0.3, 0x2a5fd0, "glow", 0, 0, 0, 6);
        k.cyl(0, 2.98, 0, 0.04, 0.17, 0.12, 0x1c1e22, "metal", 0, 0, 0, 6);
        k.cyl(0, 2.6, 0, 0.11, 0.05, 0.08, 0x1c1e22, "metal", 0, 0, 0, 6);
        k.cyl(0, 3.07, 0, 0.02, 0.02, 0.08, 0x1c1e22, "metal", 0, 0, 0, 6);
      }
    }
    W(0, 4.3, 10.45, 5.5, 0.74, 0.3, STONE_L);
    W(0, 4.72, 10.48, 5.8, 0.1, 0.4, STONE);
    plate(0, 4.3, 10.625, 5.0, 0.56, "#1b2a44", "#e8e4d4", ["POLICE    PRECINCT 13"], 0, { frame: 0xd8b84a });
    // plinth and parapet, all four sides
    for (const e of [-1, 1]) {
      W(e * 9.15, 0.25, 10.33, 14.3, 0.5, 0.08, STONE);
      W(e * 16.33, 0.25, -5, 0.08, 0.5, 30.6, STONE);
      W(e * 16, 5.55, -5, T, 0.5, 30.6, PAL.wall); W(e * 16, 5.84, -5, T + 0.14, 0.08, 30.74, STONE_L);
    }
    W(0, 0.25, -20.33, 32.6, 0.5, 0.08, STONE);
    for (const zz of [10, -20]) { W(0, 5.55, zz, 31.4, 0.5, T, PAL.wall); W(0, 5.84, zz, 31.4, 0.08, T + 0.14, STONE_L); }
    /* THE ROOF IS THE HELIPAD. Air-1 (city/police.js) parks at the station's
       centre at the height the station record gives its roof; the record gave
       none, so the helicopter stood on the lobby floor, inside. CBZ.cityPrecinct
       now says where the roof is. The pad is painted, the stair hut is how the
       crew gets up to it. */
    {
      const padTex = ctx.canvasTex(256, 256, (cc, w, h) => {
        cc.fillStyle = "#3a3d42"; cc.fillRect(0, 0, w, h);
        cc.strokeStyle = "#e8e8e2"; cc.lineWidth = 9; cc.strokeRect(10, 10, w - 20, h - 20);
        cc.strokeStyle = "#e8c23a"; cc.lineWidth = 8; cc.beginPath(); cc.arc(w / 2, h / 2, 96, 0, Math.PI * 2); cc.stroke();
        cc.fillStyle = "#e8e8e2"; cc.fillRect(92, 76, 16, 104); cc.fillRect(148, 76, 16, 104); cc.fillRect(92, 120, 72, 16);
      });
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(11, 11), new THREE.MeshLambertMaterial({ map: padTex }));
      pad.rotation.x = -Math.PI / 2; pad.position.set(0, WALL_H + 0.312, -5); pad.receiveShadow = true; g.add(pad);
      // the rooftop mechanical penthouse in the back corner: block walls, HVAC louvers, flat cap, solid collider
      W(12.6, WALL_H + 1.5, -16.6, 3.2, 2.4, 3.2, PAL.wall);
      W(12.6, WALL_H + 2.76, -16.6, 3.5, 0.12, 3.5, STONE);
      W(12.6, WALL_H + 1.65, -14.97, 1.8, 1.1, 0.06, 0x3b414a, "metal");
      for (let li = 0; li < 5; li++) W(12.6, WALL_H + 1.25 + li * 0.2, -14.93, 1.64, 0.04, 0.05, ALU, "metal");
      ctx.solid(11.0, -18.2, 14.2, -15.0, WALL_H + 0.3, WALL_H + 2.9);
      // edge lights at the pad's corners
      if (k) for (const ex of [-5.2, 5.2]) for (const ez of [-10.2, 0.2]) { k.frame(ex, 0, ez, 0); k.cyl(0, WALL_H + 0.36, 0, 0.07, 0.09, 0.1, 0x2a2d31, "metal", 0, 0, 0, 8); k.cyl(0, WALL_H + 0.44, 0, 0.05, 0.05, 0.06, 0x7fe8a8, "glow", 0, 0, 0, 8); }
    }
    // rear wall (-Z): the fire door's opening is a door's width (it was a 4 m
    // gap with the door frame standing half inside the wall beside it)
    wallRun(-9, WALL_H / 2, -20, 14, WALL_H, T);
    wallRun(9, WALL_H / 2, -20, 14, WALL_H, T);
    wallRun(-1.5, WALL_H / 2, -20, 1.0, WALL_H, T);
    wallRun(1.5, WALL_H / 2, -20, 1.0, WALL_H, T);
    B(0, 3.6, -20, 2.0, 2.8, T, PAL.wall);
    wallRun(-16, WALL_H / 2, -5, T, WALL_H, 30);            // west wall
    wallRun(16, WALL_H / 2, -5, T, WALL_H, 30);             // east wall
    // the spine behind the booking room (the rear corridor and the fire door are behind it)
    wallRun(0, WALL_H / 2, -14, 8, WALL_H, T);

    /* ---- THE PLAN --------------------------------------------------------
         PUBLIC   the lobby across the front (the desk, the bail window in its
                  booth, the benches, the wanted board in the east alcove),
                  shut off by a wall behind the sergeant and a rail with a
                  gate between the two counters
         STAFF    through the gate: the booking room (its counter, prints and
                  photographs in their bay, the property lockers, the bench
                  with the cuff rail, two desks to write it up at)
         WEST     the detectives' room: the lieutenant's glazed office, the
                  briefing table, the break corner, records, and the evidence
                  cage at the back, out of sight of whoever is not police
         EAST     the cell corridor: two barred cells, at its end the
                  interview room, watched through the glass from the rear
                  corridor, and the room it is recorded in
         BACK     lockers and stores along the rear corridor, the armory
       What stands in them: furnish(). Every post, aisle and prop the heist runs on is where it was. */
    // a partition between two points on one axis, with cased doorways
    const partition = (x0, z0, x1, z1, gaps, col) => {
      const alongX = Math.abs(x1 - x0) > Math.abs(z1 - z0);
      const a0 = alongX ? Math.min(x0, x1) : Math.min(z0, z1), a1 = alongX ? Math.max(x0, x1) : Math.max(z0, z1);
      const at = alongX ? z0 : x0, c0 = col || PAL.wall;
      const put = (s0, s1, ya, yb, c, t) => {
        if (s1 - s0 < 0.02 || yb - ya < 0.02) return;
        const m = (s0 + s1) / 2;
        if (alongX) W(m, (ya + yb) / 2, at, s1 - s0, yb - ya, t, c); else W(at, (ya + yb) / 2, m, t, yb - ya, s1 - s0, c);
      };
      const run = (s0, s1) => {
        if (s1 - s0 < 0.02) return;
        put(s0, s1, 0, CEIL, c0, PT);
        put(s0, s1, 0.1, 1.2, PAL.wain, PT + 0.03);            // the wainscot, both faces
        put(s0, s1, 1.2, 1.24, PAL.trim, PT + 0.05);
        put(s0, s1, 0, 0.1, 0x1c1e22, PT + 0.04);
        if (alongX) ctx.solid(s0, at - PT / 2, s1, at + PT / 2); else ctx.solid(at - PT / 2, s0, at + PT / 2, s1);
      };
      let cur = a0;
      const gs = (gaps || []).slice().sort((p, q) => p.at - q.at);
      for (const gp of gs) {
        const g0 = gp.at - gp.w / 2, g1 = gp.at + gp.w / 2, gh = gp.h || 2.15;
        run(cur, g0);
        put(g0, g1, gh, CEIL, c0, PT);                          // the wall over the door
        put(g0 - 0.06, g0, 0, gh + 0.06, PAL.trim, PT + 0.08);  // the casing
        put(g1, g1 + 0.06, 0, gh + 0.06, PAL.trim, PT + 0.08);
        put(g0, g1, gh, gh + 0.06, PAL.trim, PT + 0.08);
        cur = g1;
      }
      run(cur, a1);
    };
    /* A DOOR HANGS: a leaf on its hinge in a doorway w wide centred (x, z), registered with the city's doors (a hand opens it,
       streetDoors() closes it behind whoever went through and opens it before staff and prisoners). side: which way it swings. */
    const hang = (id, label, x, z, runX, w, h, hinge, side, leaf, at) => {
      if (!doorsHang) return;
      const e = w / 2, col = ctx.solid(runX ? x - e : x - 0.04, runX ? z - 0.04 : z - e, runX ? x + e : x + 0.04, runX ? z + 0.04 : z + e, 0, h);
      if (!col) return;
      col.door = true;
      const O = venue.origin, d = DR.add({ id: "precinct-" + id + ":" + Math.round(O.x) + ":" + Math.round(O.z), label: label, x: O.x + x, z: O.z + z, floorY: (g.position.y || 0) + 0.12,
        col: col, runX: runX, w: w, h: h, hex: 0x4a525e, hinge: hinge, side: side, root: g, free: true, leaf: leaf || steelLeaf });
      if (d) { d.at = at || { x: x, z: z, runX: runX, w: w }; V_front.push(d); }
    };
    // PUBLIC / STAFF
    partition(-15.7, 3.4, -8.6, 3.4);                         // the lobby's wall west of the desk
    partition(-8.7, 1.2, -8.7, 3.4);                          // the desk's return
    partition(-8.7, 1.2, -1.6, 1.2);                          // the wall behind the sergeant
    partition(-1.6, -13.7, -1.6, 1.2, [{ at: -3.0, w: 1.12 }]);   // the detectives' room: its wall, its door
    partition(6.4, 0.6, 6.4, 3.5, [{ at: 2.0, w: 1.1 }]);     // the bail booth: the clerk's door
    partition(6.4, 0.6, 10, 0.6);
    partition(10, -11, 10, 3.5, [{ at: -9.5, w: 1.3 }]);      // the alcove's wall, then the cell corridor's with its way in
    partition(10, -4, 15.7, -4);                              // the end of the public floor
    partition(12.1, -8, 15.7, -8);                            // between the two cells
    partition(6.25, -11, 15.7, -11, [{ at: 11, w: 1.1 }]);    // the interrogation room's fourth wall
    partition(6.25, -17.6, 15.7, -17.6);                      // its back wall; behind it the armory, off the rear corridor
    partition(6, -19.7, 6, -17, [{ at: -18.65, w: 1.06 }]);
    partition(13.55, -17.5, 13.55, -11.1, [{ at: -12.4, w: 0.98 }]);   // the room the interviews are recorded in
    partition(4, -13.7, 4, -10.8);                            // photographs and prints stand in their own bay
    hang("detectives", "Detectives", -1.6, -3.0, false, 1.1, 2.12, 1, 1, glazedLeaf);
    hang("bail", "Bail office", 6.4, 2.0, false, 1.08, 2.12, 1, 1, glazedLeaf);
    hang("holding", "Holding", 10, -9.5, false, 1.28, 2.12, 1, -1, steelLeaf);
    hang("interview", "Interview", 11, -11, true, 1.08, 2.12, -1, -1, steelLeaf);
    hang("recording", "Recording", 13.55, -12.4, false, 0.96, 2.12, 1, 1, steelLeaf);
    hang("armory", "Armory", 6, -18.65, false, 1.04, 2.12, 1, 1, steelLeaf);
    for (const e of [-1, 1]) hang("gate" + e, "Gate", 2.4 + e * 0.425, 3.4, true, 0.84, 0.98, e, -1, gateLeaf, { x: 2.4, z: 3.4, runX: true, w: 1.7 });
    /* THE RAIL: the classic precinct bar between the desk and the bail booth,
       with a gate in it. You may walk through (the heist needs you to), but
       it is the line, and it says so. */
    {
      const RZ = 3.4, RAILC = 0x6d5b41, STEEL = 0x525a64;
      const rail = (x0, x1) => {
        W((x0 + x1) / 2, 1.04, RZ, x1 - x0, 0.06, 0.12, RAILC, "gloss");                 // the cap
        W((x0 + x1) / 2, 0.58, RZ, x1 - x0, 0.7, 0.03, PAL.desk, "gloss");               // the panel
        W((x0 + x1) / 2, 0.14, RZ, x1 - x0, 0.05, 0.05, STEEL, "metal");
        const n = Math.max(1, Math.round((x1 - x0) / 1.3));
        for (let i = 0; i <= n; i++) W(x0 + (x1 - x0) * i / n, 0.52, RZ, 0.07, 1.04, 0.07, STEEL, "metal");
        ctx.solid(x0, RZ - 0.08, x1, RZ + 0.08, 0, 1.1);
      };
      rail(-3.46, 1.55); rail(3.25, 6.3);
      plate(4.75, 0.62, RZ + 0.045, 1.5, 0.26, "#101722", "#e8b23a", ["POLICE PERSONNEL ONLY"]);
    }
    if (k) {
      // institutional wainscot + rubber base on the long interior faces
      const wain = (x, z, len, yaw) => {
        k.frame(x, 0, z, yaw);
        k.box(0, 0.6, 0, len, 1.2, 0.02, PAL.wain, "gloss");
        k.box(0, 1.22, 0.005, len, 0.04, 0.03, PAL.trim, "solid");
        k.box(0, 0.06, 0.01, len, 0.12, 0.02, 0x1c1e22);
      };
      wain(-8.9, -19.69, 13.8, 0); wain(8.9, -19.69, 13.8, 0);
      wain(-15.69, -5, 29.4, Math.PI / 2); wain(15.69, -5, 29.4, -Math.PI / 2);
      wain(-9.1, 9.69, 13.6, Math.PI); wain(9.1, 9.69, 13.6, Math.PI);
      // ceiling troffers: 1.2 x 0.6 lay-in fixtures on a grid (the glow is the lens)
      k.frame(0, 0, 0, 0);
      const troffer = (x, z) => {
        k.box(x, CEIL - 0.02, z, 1.24, 0.06, 0.64, 0xc8ccd0, "metal");
        k.box(x, CEIL - 0.055, z, 1.14, 0.01, 0.54, 0xe8f4ee, "glow");
      };
      for (let x = -12; x <= 12; x += 4) for (let z = -16; z <= 6; z += 4) {
        if (x <= -6 && x >= -12 && z <= -12) continue;              // the cage has its own tube
        if (x === 12 && (z === -8 || z === -4)) continue;           // the cells' bars stand on that line
        troffer(x, z);
      }
      troffer(13.9, -6); troffer(13.9, -9.5); troffer(11, -7);       // one in each cell, one in their corridor
    }

    // ---- METAL DETECTOR arch (the entry contract) at z=+8 -------------------
    if (k) {
      k.frame(0, 0, 8, 0);
      for (const e of [-1, 1]) {
        k.box(e * 1.3, 1.05, 0, 0.14, 2.1, 0.6, 0xb8bcc2, "gloss");                 // the side panels
        k.box(e * 1.23, 1.05, 0, 0.012, 1.9, 0.5, 0x2a2d33, "solid");               // inner sensor faces
        k.box(e * 1.3, 0.04, 0, 0.3, 0.08, 0.7, 0x2a2d33, "metal");                 // feet
        for (let i = 0; i < 6; i++) k.box(e * 1.37, 0.45 + i * 0.25, 0.25, 0.004, 0.08, 0.04, 0x3aff7a, "glow");   // zone LEDs
      }
      k.box(0, 2.2, 0, 2.74, 0.24, 0.62, 0xb8bcc2, "gloss");                        // the header
      k.box(0, 2.2, 0.312, 0.8, 0.12, 0.004, 0x14161a, "gloss");                    // its readout
    }
    V.detLamp = ctx.box(g, 0, 2.36, 8, 0.32, 0.08, 0.12, new THREE.MeshBasicMaterial({ color: PAL.green }));
    ctx.solid(-1.55, 7.7, -1.05, 8.3); ctx.solid(1.05, 7.7, 1.55, 8.3);

    // ---- FRONT DESK — the corrupt sergeant's anchor (never leaves post) -----
    if (k) {
      k.frame(-6, 0, 3.4, 0);                                                        // public side = +z
      const top = K.dressCounter(k, 5.0, 1.4, 1.06, 0, { clad: PAL.desk, trim: 0x8a9098, work: 0x2a2d33, kick: 0x16181c, cladKind: "gloss" });
      k.box(0, top + 0.12, 0.62, 5.2, 0.04, 0.34, 0x84765a, "gloss");                 // the raised transaction ledge
      for (const e of [-1, 1]) k.box(e * 2.55, top + 0.06, 0.62, 0.04, 0.12, 0.3, 0x2a2d33, "metal");
      for (const mx of [-1.4, 0.6]) {                                                  // monitors facing the sergeant
        k.box(mx, top + 0.02, -0.2, 0.22, 0.02, 0.16, 0x1a1c20, "metal");
        k.box(mx, top + 0.24, -0.2, 0.52, 0.32, 0.04, 0x1a1c20, "metal", 0.1, Math.PI, 0);
        k.box(mx, top + 0.24, -0.222, 0.48, 0.28, 0.004, 0x3a5a7a, "glow", 0.1, Math.PI, 0);
      }
      k.box(1.6, top + 0.035, -0.1, 0.22, 0.05, 0.18, 0x1a1c20, "gloss");             // desk phone
      k.box(-0.3, top + 0.15, 0.62, 0.24, 0.006, 0.32, 0xf2eedc);                      // sign-in clipboard
      k.box(-0.3, top + 0.157, 0.5, 0.08, 0.012, 0.03, 0x8a9098, "metal");
      // the BAIL WINDOW (legal release): counter under a glass screen
      k.frame(8.2, 0, 3.4, 0);
      const t2 = K.dressCounter(k, 3.0, 0.8, 0.9, 0, { clad: PAL.desk, trim: 0x8a9098, work: 0x84765a, kick: 0x16181c });
      k.box(0, t2 + 0.6, 0.0, 3.0, 1.2, 0.02, 0, "glass");
      k.box(0, t2 + 1.22, 0.0, 3.1, 0.06, 0.08, PAL.trim, "metal");
      for (const e of [-1, 1]) k.box(e * 1.5, t2 + 0.6, 0.0, 0.05, 1.24, 0.08, PAL.trim, "metal");   // (the middle one stood in front of her face)
      k.cyl(0, t2 + 0.72, 0.012, 0.085, 0.085, 0.012, 0x8a9098, "metal", Math.PI / 2, 0, 0, 16);   // the speak-through
      k.cyl(0, t2 + 0.72, 0.02, 0.06, 0.06, 0.006, 0x2a2d33, "metal", Math.PI / 2, 0, 0, 16);
      k.box(0, t2 + 0.03, 0.05, 0.4, 0.04, 0.3, 0x8a9098, "metal");                    // the deal tray
      // VISITOR PODIUM: a lectern with the visitor log, by the door (out of the
      // bail clerk's eyeline now that she faces the lobby from behind her glass)
      k.frame(PODIUM[0], 0, PODIUM[1], 0);
      k.box(0, 0.04, 0, 0.7, 0.08, 0.6, 0x16181c);
      k.box(0, 0.62, 0, 0.56, 1.1, 0.42, PAL.desk, "gloss");
      k.box(0, 1.2, 0.04, 0.72, 0.04, 0.56, 0x84765a, "gloss", 0.2);
      k.box(-0.12, 1.23, 0.04, 0.32, 0.012, 0.24, 0xf2eedc, "solid", 0.2);
    }
    ctx.solid(-8.5, 2.6, -3.5, 4.2);
    plate(-5.6, 2.7, 1.345, 3.4, 0.7, "#0c1118", "#e8b23a", ["FRONT DESK", "ALL VISITORS SIGN IN"]);   // on the wall behind him
    ctx.solid(6.6, 2.95, 9.8, 3.85);
    // the booth's front: the wall either side of the counter and over the glass
    W(6.6, CEIL / 2, 3.4, 0.2, CEIL, PT, PAL.wall); W(9.8, CEIL / 2, 3.4, 0.2, CEIL, PT, PAL.wall);
    W(8.2, (2.2 + CEIL) / 2, 3.4, 3.4, CEIL - 2.2, PT, PAL.wall);
    plate(8.2, 2.75, 3.545, 2.6, 0.46, "#101722", "#9fd0ff", ["BAIL / BOND WINDOW"]);
    if (k) {                                                                          // behind her: a file cabinet, the cash box safe
      k.frame(9.45, 0, 1.0, Math.PI);
      k.box(0, 0.66, 0, 0.5, 1.32, 0.6, 0x7b828a, "gloss");
      for (let i = 0; i < 4; i++) { k.box(0, 0.2 + i * 0.32, -0.305, 0.44, 0.28, 0.012, 0x8b9299, "gloss"); k.box(0, 0.27 + i * 0.32, -0.32, 0.14, 0.02, 0.02, 0xb9bec4, "metal"); }
      k.frame(7.2, 0, 0.98, Math.PI);
      k.box(0, 0.3, 0, 0.5, 0.6, 0.5, 0x2a3038, "gloss");
      k.box(0, 0.3, -0.255, 0.42, 0.5, 0.012, 0x343c46, "gloss");
      k.cyl(0.08, 0.34, -0.27, 0.05, 0.05, 0.03, 0xb0b6c0, "metal", Math.PI / 2, 0, 0, 14);
      k.box(-0.1, 0.34, -0.275, 0.03, 0.1, 0.025, 0xb0b6c0, "metal");
    }
    ctx.solid(PODIUM[0] - 0.65, PODIUM[1] - 0.45, PODIUM[0] + 0.65, PODIUM[1] + 0.45);
    // the escort BADGE: a gold seven-point shield on the lectern
    V.badgeMesh = badgeModel();
    V.badgeMesh.position.set(PODIUM[0] + 0.18, 1.245, PODIUM[1] + 0.05); V.badgeMesh.rotation.x = -Math.PI / 2 + 0.2; g.add(V.badgeMesh);

    // ---- WANTED BOARD (your own poster; Brisco studies it) ------------------
    // a framed cork board on the alcove's east wall: a header and the posters
    // pinned under it (the old header was a card facing INTO the wall)
    {
      print.add(15.625, 2.0, 0, 2.6, 1.6, -Math.PI / 2, 512, 320, false, (cc, w, h) => {
        cc.fillStyle = "#8a6a44"; cc.fillRect(0, 0, w, h);
        for (let i = 0; i < 900; i++) { cc.fillStyle = (i % 3) ? "rgba(60,40,20,.25)" : "rgba(190,150,100,.3)"; cc.fillRect((i * 97) % w, (i * 53) % h, 2, 2); }
        cc.fillStyle = "#12161d"; cc.fillRect(0, 0, w, 58);
        cc.fillStyle = "#c8402f"; cc.font = "bold 44px Arial"; cc.textAlign = "center"; cc.textBaseline = "middle"; cc.fillText("WANTED", w / 2, 31);
        for (let i = 0; i < 6; i++) {
          const px = 18 + (i % 3) * 164 + ((i * 7) % 5) * 2, py = 72 + Math.floor(i / 3) * 124 + ((i * 5) % 4), pw = 148, ph = 112;
          cc.fillStyle = i === 1 ? "#f4efdc" : "#e6e0cc"; cc.fillRect(px, py, pw, ph);
          cc.fillStyle = "#3a3f46"; cc.fillRect(px + 10, py + 22, 54, 62);                     // the photograph
          cc.fillStyle = "#c9b49a"; cc.beginPath(); cc.arc(px + 37, py + 46, 13, 0, Math.PI * 2); cc.fill();
          cc.fillStyle = "#565c64"; cc.fillRect(px + 20, py + 62, 34, 22);
          cc.fillStyle = "#8c1f1a"; cc.fillRect(px + 10, py + 6, pw - 20, 10);
          cc.fillStyle = "#2a2a2a"; for (let r = 0; r < 5; r++) cc.fillRect(px + 74, py + 26 + r * 12, 40 + ((i + r) * 13) % 26, 4);
          cc.fillRect(px + 10, py + 94, pw - 20, 6);
          cc.fillStyle = "#b02a22"; cc.beginPath(); cc.arc(px + pw / 2, py + 3, 3.5, 0, Math.PI * 2); cc.fill();   // the pin
        }
      });
      W(15.66, 2.0, 0, 0.06, 1.74, 2.76, 0x3a2e24);                                    // the frame
    }

    // ---- BULLPEN (west): coffee machine + break fridge + Reyes' case file ----
    if (k) {
      k.frame(-14.6, 0, -2, Math.PI / 2);                                             // faces +x
      K.dressCounter(k, 2.2, 1.0, 0.9, 0, { clad: 0x5a5e66, trim: 0x8a9098, work: 0x2a2d33, kick: 0x16181c });
      // the commercial brewer: body, hood, two glass decanters on warmers
      k.box(0.3, 1.32, -0.15, 0.5, 0.82, 0.42, 0x22262c, "gloss");
      k.box(0.3, 1.66, 0.12, 0.5, 0.12, 0.22, 0x22262c, "gloss");
      for (const e of [-0.12, 0.12]) {
        k.cyl(0.3 + e, 0.952, 0.12, 0.08, 0.08, 0.012, 0x1a1c20, "metal", 0, 0, 0, 16);
        k.cyl(0.3 + e, 1.04, 0.12, 0.06, 0.075, 0.16, 0, "glass", 0, 0, 0, 14);
        k.cyl(0.3 + e, 1.0, 0.12, 0.068, 0.072, 0.08, 0x3a1e0e, "gloss", 0, 0, 0, 14);
        k.box(0.3 + e, 1.13, 0.12, 0.13, 0.03, 0.13, 0xd8a832, "solid");
      }
      for (let i = 0; i < 4; i++) k.cyl(-0.6 + i * 0.1, 0.95, 0.2, 0.04, 0.035, 0.1, 0xe8e4d8, "solid", 0, 0, 0, 10);   // the mugs
      // break FRIDGE (the steak): two-door upright, handles
      k.frame(-14.6, 0, -5.2, Math.PI / 2);
      k.box(0, 1.05, 0, 1.1, 2.1, 0.7, 0xd8dade, "gloss");
      k.box(0, 1.5, 0.352, 1.08, 0.006, 0.004, 0x8a9098);
      k.box(0, 1.05, 0.352, 0.006, 2.06, 0.004, 0x8a9098);
      for (const e of [-1, 1]) k.box(e * 0.06, 1.2, 0.38, 0.03, 0.6, 0.04, 0xa8acb2, "metal");
      k.box(0, 0.04, 0.3, 1.0, 0.08, 0.08, 0x1c1e22);
    }
    V.coffeeLamp = ctx.box(g, -14.25, 1.5, -1.7, 0.03, 0.03, 0.03, new THREE.MeshBasicMaterial({ color: 0xd23b2a }));
    ctx.solid(-15.25, -3.1, -13.95, -0.9); ctx.solid(-15.2, -5.8, -14, -4.6);
    // Reyes' desk + the case FILE tray (the case number lives here)
    deskCluster(ctx, k, -10, -6, 0);
    deskCluster(ctx, k, -12.6, -9.4, 0);      // Voss
    deskCluster(ctx, k, -9, -9.4, 0);         // Mercer, off the cage
    if (k) {
      k.frame(-10.6, 0.1, -6.4, 0);
      k.box(0, 0.79, 0, 0.36, 0.04, 0.28, 0x2a2d33, "metal");                          // the tray
      for (let i = 0; i < 4; i++) k.box(0.01 * i, 0.815 + i * 0.012, 0.005 * i, 0.32, 0.01, 0.24, [0xd8b870, 0xe8d8a0, 0xd8b870, 0xc8a860][i], "solid", 0, 0.06 * i, 0);
    }
    // ---- DUTY ROSTER board (redraws per shift phase) on the west wall ------
    // A LIVE BOARD IS A SLAB, NOT PAINT: bezel 0.025 off the wall, the roster
    // face 0.025 proud of the bezel, so no two faces share a depth.
    V.roster = ctx.canvasTexLive(512, 320);       // 1.600 == the 2.4 x 1.5 mesh
    V.rosterCanvas = V.roster.canvas; V.rosterTex = V.roster.tex;
    ctx.box(g, -15.65, 2.6, -8, 0.05, 1.72, 2.62, ctx.mat(PAL.trim));           // bezel
    { const m = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.5), new THREE.MeshBasicMaterial({ map: V.rosterTex }));
      m.position.set(-15.60, 2.6, -8); m.rotation.y = Math.PI / 2;
      m.castShadow = false; m.receiveShadow = false; g.add(m); }
    drawRoster(0);

    // ---- EVIDENCE CAGE (north-west): chain-link walls + gate + clerk + plate --
    cageWall(ctx, k, linkPanel, -11, -18, 8, 0.34);    // north
    cageWall(ctx, k, linkPanel, -11, -12, 8, 0.34);    // south
    cageWall(ctx, k, linkPanel, -15, -15, 0.34, 6);    // west
    cageWall(ctx, k, linkPanel, -7, -16.3, 0.34, 3.4); // east upper (gate gap around z -14.5..-13)
    // the cage GATE (dynamic — swings open on its hinge at z -14 on a solved lock)
    {
      const gate = new THREE.Group(); gate.position.set(-7, 0, -14); g.add(gate);
      const fr = ctx.pmat(0x7a838e, 40);
      ctx.box(gate, 0, 3.4, 1.0, 0.06, 0.06, 2.0, fr); ctx.box(gate, 0, 0.12, 1.0, 0.06, 0.06, 2.0, fr);
      ctx.box(gate, 0, 1.76, 0.03, 0.06, 3.3, 0.06, fr); ctx.box(gate, 0, 1.76, 1.97, 0.06, 3.3, 0.06, fr);
      ctx.box(gate, 0, 1.76, 1.0, 0.04, 0.04, 1.9, fr);
      const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.94, 3.22), chain); pl.rotation.y = Math.PI / 2; pl.position.set(0, 1.76, 1.0);
      const uv = pl.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.94 / LINK, uv.getY(i) * 3.22 / LINK);
      gate.add(pl);
      ctx.box(gate, 0.06, 1.15, 1.85, 0.08, 0.2, 0.08, ctx.pmat(0x2a2d33, 30));      // the padlock hasp
      // core/staticfreeze.js bakes every matrix under the city root at build:
      // a thing that MOVES says so (the gate never visibly opened before)
      gate.userData.mover = true;
      V.cageGate = gate;
    }
    V.cageGateCol = ctx.solid(-7.17, -14, -6.83, -12);
    // the STASH duffel on a shelf inside
    if (k) {
      k.frame(-11, 0, -15, 0);
      k.box(0, 0.66, 0, 1.2, 0.04, 0.6, 0x6a6e76, "metal");                           // the shelf it sits on
      for (const e of [-1, 1]) for (const f of [-1, 1]) k.box(e * 0.58, 0.33, f * 0.28, 0.04, 0.66, 0.04, 0x5a5e66, "metal");
    }
    // THE CAGE HOLDS EVIDENCE: steel shelving down two sides, boxed and bagged
    // and labelled (it held one shelf and one bag). The records files stand
    // along its outside, where Reyes goes for them.
    if (k) {
      evidenceRack(k, -13.2, -17.52, 0, 2.6, 11); evidenceRack(k, -10.3, -17.52, 0, 2.6, 23); evidenceRack(k, -8.25, -17.52, 0, 1.3, 37);
      evidenceRack(k, -14.52, -15.2, Math.PI / 2, 2.6, 51);
      for (let i = 0; i < 5; i++) fileCabinet(k, -14.3 + i * 0.95, -11.58, 0, i & 1 ? 0x7b828a : 0x868c84);
    }
    ctx.solid(-14.55, -17.8, -7.55, -17.25); ctx.solid(-14.8, -16.55, -14.25, -13.85);
    ctx.solid(-14.78, -11.82, -10.02, -11.34);
    V.duffel = duffelModel();
    V.duffel.userData.mover = true;              // it leaves the shelf on a shoulder (see staticfreeze note at the gate)
    V.duffel.position.set(-11, 0.68, -15); g.add(V.duffel);
    // clerk desk facing the gate + the NAMEPLATE (swaps PYE/MERCER — READ IT)
    if (k) {
      k.frame(-5.4, 0, -13, -Math.PI / 2);                                             // faces -x (the gate)
      K.dressCounter(k, 2.2, 1.2, 1.06, 0, { clad: PAL.desk, trim: 0x8a9098, work: 0x84765a, kick: 0x16181c, cladKind: "gloss" });
      k.box(0.6, 1.16, -0.3, 0.32, 0.18, 0.26, 0x1a1c20, "gloss");                     // a label printer
      k.box(-0.5, 1.12, -0.2, 0.3, 0.08, 0.22, 0x5a5e66, "metal");                     // evidence bags tray
    }
    ctx.solid(-6.15, -14.1, -4.65, -11.9);
    // The nameplate is the tell you have to READ, so it stands on an easel.
    V.plate = ctx.canvasTexLive(512, 160);        // 3.20 == the 1.4 x 0.44 mesh
    V.plateCanvas = V.plate.canvas; V.plateTex = V.plate.tex;
    for (const px of [-0.55, 0.55]) ctx.box(g, -5.4 + px, 1.30, -12.0, 0.03, 0.42, 0.03, ctx.mat(PAL.steel));
    { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 0.44), new THREE.MeshBasicMaterial({ map: V.plateTex, transparent: true }));
      m.position.set(-5.4, 1.72, -12.0); m.castShadow = false; m.receiveShadow = false; g.add(m); }
    ctx.box(g, -5.4, 1.72, -12.016, 1.46, 0.5, 0.025, ctx.mat(PAL.trim));       // the board the plate is printed on
    drawPlate("PYE");
    // the flickering fluorescent over the gate (the stealth mechanic light):
    // a strip housing with two tubes whose materials flicker
    ctx.box(g, -9, CEIL - 0.04, -14, 2.4, 0.08, 0.5, ctx.pmat(0xc8ccd0, 20));
    for (let q = -1; q <= 1; q += 2) {
      const tube = ctx.cyl(g, -9, CEIL - 0.12, -14 + q * 0.12, 0.025, 0.025, 2.2, new THREE.MeshBasicMaterial({ color: 0x93a695 }), 8);
      tube.rotation.z = Math.PI / 2;
      V.flickTubes.push(tube.material);
    }

    // ---- INTERROGATION (north-east): viewing window + doc tray + the BOY -----
    if (k) {
      k.frame(11, 0, -15, 0);
      k.box(0, 0.76, 0, 1.6, 0.04, 0.9, 0x8a9098, "metal");                             // the steel table
      for (const e of [-1, 1]) for (const f of [-1, 1]) k.box(e * 0.74, 0.38, f * 0.4, 0.05, 0.76, 0.05, 0x5a5e66, "metal");
      k.cyl(0, 0.82, 0, 0.012, 0.012, 0.5, 0xb0b6c0, "metal", 0, 0, Math.PI / 2, 8);    // the cuff bar
      for (const e of [-0.25, 0.25]) k.box(e, 0.8, 0, 0.02, 0.06, 0.02, 0xb0b6c0, "metal");
      for (const f of [-1, 1]) {                                                         // two chairs
        k.box(0, 0.45, f * 0.75, 0.44, 0.04, 0.42, 0x3a3e46, "metal");
        k.box(0, 0.7, f * 0.96, 0.44, 0.46, 0.03, 0x3a3e46, "metal");
        for (const e of [-1, 1]) for (const h2 of [-1, 1]) k.box(e * 0.2, 0.22, f * 0.75 + h2 * 0.19, 0.025, 0.45, 0.025, 0x5a5e66, "metal");
      }
      // the pass-through tray in the viewing window sill
      k.frame(6, 0, -12.4, 0);
      k.box(0, 1.12, 0, 0.6, 0.06, 0.9, 0x5a5e66, "metal");
      k.box(0, 1.16, 0, 0.5, 0.02, 0.8, 0x8a9098, "metal");
    }
    ctx.solid(10.2, -15.45, 11.8, -14.55);       // the table (its two chairs are sat in)
    B(6, 0.55, -14, 0.5, 1.1, 6, PAL.wall); ctx.solid(5.75, -17, 6.25, -11);         // sill (solid below)
    B(6, 4.15, -14, 0.5, 2.0, 6, PAL.wall);                                          // head (solid above)
    { const glass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 2.0, 5.4),
        new THREE.MeshPhongMaterial({ color: 0x7a8a94, specular: 0xffffff, transparent: true, opacity: 0.32, shininess: 120, depthWrite: false }));
      glass.position.set(6, 2.1, -14); glass.renderOrder = 1; g.add(glass); }                    // the one-way glass
    V.docTray = new THREE.Object3D(); V.docTray.position.set(6, 1.16, -12.4); g.add(V.docTray);
    V.card = ctx.box(g, 6.02, 1.172, -12.4, 0.09, 0.002, 0.055, ctx.mat(0xf2eedc), 0.3);   // Ferro's card, once it is in the tray
    V.card.visible = false;

    // ---- HOLDING: two cells off their corridor, each a room with a barred
    //      front, a sliding door, a bench and a steel toilet. (It was one 4 m
    //      screen of bars with both ends open.) The boy starts in the first;
    //      its door is shut on him and slides back when he is walked out.
    V.cell = cellFront(ctx, g, k, W, 12, -8, -4, -5.1);
    V.cell2 = cellFront(ctx, g, k, W, 12, -11, -8, -9.2, true);     // the second stands open till somebody is put in it (city/stationlife.js)
    V.cell2.col = ctx.solid(11.8, -9.72, 12.1, -8.68); colliderOn(V.cell2.col, false);
    if (k) {
      k.frame(15.42, 0, -6, -Math.PI / 2);                // the bench the boy waits on, against the east wall
      k.box(0, 0.45, 0, 2.6, 0.06, 0.44, 0x5a5e66, "metal");
      for (const e of [-1.1, 0, 1.1]) k.box(e, 0.21, 0, 0.06, 0.42, 0.4, 0x3a3e46, "metal");
      k.frame(15.42, 0, -9.5, -Math.PI / 2);
      k.box(0, 0.45, 0, 2.2, 0.06, 0.44, 0x5a5e66, "metal");
      for (const e of [-0.9, 0, 0.9]) k.box(e, 0.21, 0, 0.06, 0.42, 0.4, 0x3a3e46, "metal");
      cellToilet(k, 14.3, -7.66, 0); cellToilet(k, 14.3, -10.66, 0);
    }
    ctx.solid(14.0, -7.9, 14.6, -7.3); ctx.solid(14.0, -10.9, 14.6, -10.3);
    plate(9.855, 2.55, -9.5, 1.3, 0.3, "#0c0f14", "#c8ccd4", ["HOLDING"], -Math.PI / 2);
    plate(11, 2.5, -10.855, 1.2, 0.26, "#0c0f14", "#c8ccd4", ["INTERVIEW 1"]);
    plate(-1.455, 2.5, -3.0, 1.3, 0.28, "#0c0f14", "#c8ccd4", ["DETECTIVES"], Math.PI / 2);

    // ---- BOOKING (through the gate): prints, the mugshot wall, the property
    //      lockers, and the bench you wait on with one wrist on the rail.
    if (k) {
      // the print desk on the detectives' wall: a livescan, its screen, the ink kit
      k.frame(-1.08, 0, -9.5, Math.PI / 2);
      k.box(0, 0.745, 0, 1.6, 0.03, 0.7, PAL.desktop, "gloss");
      for (const e of [-1, 1]) k.box(e * 0.78, 0.365, 0, 0.03, 0.73, 0.66, PAL.desk, "gloss");
      k.box(0, 0.42, -0.32, 1.54, 0.6, 0.02, PAL.desk, "gloss");
      k.box(-0.42, 0.83, 0.02, 0.32, 0.14, 0.34, 0x2a2d33, "gloss");                    // the scanner
      k.box(-0.42, 0.902, 0.06, 0.16, 0.004, 0.12, 0x58e0a0, "glow");                   // its platen
      k.box(-0.42, 0.86, 0.191, 0.2, 0.03, 0.004, 0x14161a, "gloss");
      k.box(0.2, 0.775, -0.2, 0.22, 0.02, 0.16, 0x1a1c20, "metal");                     // monitor
      k.box(0.2, 0.99, -0.22, 0.56, 0.34, 0.04, 0x1a1c20, "metal");
      k.box(0.2, 0.99, -0.198, 0.52, 0.3, 0.004, 0x3a5a7a, "glow");
      k.box(0.2, 0.772, 0.14, 0.44, 0.02, 0.15, 0x2a2d33);                              // keyboard
      k.box(0.62, 0.775, 0.08, 0.14, 0.03, 0.09, 0x121316, "gloss");                    // the ink pad
      for (let i = 0; i < 3; i++) k.box(0.62, 0.763 + i * 0.004, -0.1, 0.2, 0.003, 0.2, 0xf2eedc, "solid", 0, 0.08 * i, 0);   // ten-print cards
      // property lockers on the spine wall
      lockerBank(k, -0.2, -13.47, 0, 5);
      // the mugshot wall: the height chart, and the camera that looks at it
      k.frame(2.6, 0, -11.3, 0);
      for (let i = 0; i < 3; i++) {
        const a = Math.PI / 2 + i * 2.0944;
        k.cyl(0.225 * Math.cos(a), 0.675, -0.225 * Math.sin(a), 0.012, 0.014, 1.42, 0x1c1e22, "metal", 0, a, 0.322, 8);
        k.cyl(0.45 * Math.cos(a), 0.012, -0.45 * Math.sin(a), 0.022, 0.026, 0.024, 0x121316, "solid", 0, 0, 0, 8);
      }
      k.cyl(0, 1.42, 0, 0.018, 0.018, 0.2, 0x2a2d33, "metal", 0, 0, 0, 8);              // centre column
      k.box(0, 1.535, 0, 0.09, 0.04, 0.09, 0x1c1e22, "metal");                          // the head
      k.box(0, 1.61, 0, 0.15, 0.11, 0.09, 0x16181b, "gloss");                           // the camera
      k.cyl(0, 1.61, -0.085, 0.04, 0.045, 0.09, 0x121316, "gloss", Math.PI / 2, 0, 0, 14);
      k.cyl(0, 1.61, -0.132, 0.03, 0.03, 0.004, 0x2e4a66, "glow", Math.PI / 2, 0, 0, 14);
      k.box(0, 1.705, 0.0, 0.08, 0.06, 0.06, 0x16181b, "gloss");                        // flash
      k.box(0, 1.705, -0.032, 0.066, 0.045, 0.004, 0xe8e4d8, "glow");
      // the bench with the cuff rail, on the alcove's wall
      k.frame(9.64, 0, -2.0, -Math.PI / 2);
      k.box(0, 0.45, 0, 3.0, 0.05, 0.42, 0x5a5e66, "metal");
      for (const e of [-1.38, -0.46, 0.46, 1.38]) k.box(e, 0.21, 0, 0.05, 0.43, 0.38, 0x3a3e46, "metal");
      k.cyl(0, 0.78, -0.2, 0.016, 0.016, 2.8, 0xb0b6c0, "metal", 0, 0, Math.PI / 2, 8);
      for (const e of [-1.36, -0.45, 0.45, 1.36]) k.box(e, 0.78, -0.23, 0.03, 0.03, 0.07, 0x8a9098, "metal");
      for (const e of [-0.9, 0, 0.9]) { k.torus(e, 0.735, -0.2, 0.034, 0.006, 0xc8ccd4, "metal", 0, Math.PI / 2, 0); k.torus(e + 0.05, 0.69, -0.2, 0.034, 0.006, 0xc8ccd4, "metal", 0.5, Math.PI / 2, 0); }
    }
    {
      // the height chart: a printed board on the wall, a line every two inches
      print.add(2.6, 1.6256, -13.672, 0.8, 0.8128, 0, 128, 512, false, (cc, w, h) => {
        cc.fillStyle = "#f2f0e6"; cc.fillRect(0, 0, w, h);
        cc.fillStyle = "#16181b"; cc.font = "bold 22px Arial"; cc.textAlign = "left"; cc.textBaseline = "middle";
        // the board shows 4'0" (bottom) to 6'8" (top): 32 inches over its height
        for (let i = 0; i <= 16; i++) {
          const y = h - 8 - i * (h - 16) / 16, foot = (48 + i * 2);
          cc.fillRect(0, y - (i % 6 === 0 ? 2 : 1), i % 6 === 0 ? w : (i % 3 === 0 ? 70 : 44), i % 6 === 0 ? 4 : 2);
          if (i % 3 === 0) cc.fillText(Math.floor(foot / 12) + "'" + (foot % 12) + '"', 76, y - 14);
        }
      });
      W(2.6, 1.625, -13.685, 0.86, 0.87, 0.02, 0x1c1e22);
    }
    ctx.solid(-1.45, -10.32, -0.72, -8.68); ctx.solid(-1.22, -13.7, 0.82, -13.22); ctx.solid(2.3, -11.6, 2.9, -11.0);
    ctx.solid(9.4, -3.52, 9.9, -0.48, 0, 0.5);
    plate(-1.455, 2.5, -9.5, 1.3, 0.3, "#0c1118", "#e8b23a", ["FINGERPRINTS"], Math.PI / 2);

    // ---- THE PUBLIC FLOOR: benches for whoever is waiting, the flags behind the desk
    if (k) {
      slatBench(k, 12.4, -3.6, 0, 2.4); slatBench(k, 10.4, -1.2, Math.PI / 2, 2.4); slatBench(k, -12.2, 3.8, 0, 2.4);
      // (whoever waits sits on them: city/stationlife.js)
      if (CBZ.propRegisterSeat) { const o = venue.origin, y0 = g.position.y || 0; for (const [x, z, a] of [[11.75, -3.6, 0], [13.0, -3.6, 0], [10.4, -0.6, Math.PI / 2], [10.4, -1.8, Math.PI / 2], [-12.8, 3.8, 0], [-11.6, 3.8, 0]]) { let r = null; try { r = CBZ.propRegisterSeat(o.x + x, y0 + 0.12, o.z + z, a, "bench", null, { cushion: 0.34 }); } catch (e) {} if (r) r._precinct = true; } }
    }
    // the flags behind the desk are the game's own (city/flags.js: the stand, the pole, the cloth in its folds)
    if (CBZ.flags && CBZ.flags.staff) {
      const o = venue.origin, nat = CBZ.flags.nationAt ? CBZ.flags.nationAt(o.x, o.z) : "republic";
      let cityId = nat;
      try { const c = CBZ.polity && CBZ.polity.of ? CBZ.polity.of(o.x, o.z) : null; if (c && c.id) cityId = "city:" + c.id; } catch (e) {}
      try { CBZ.flags.staff(g, { x: -8.2, y: 0.12, z: 1.75, flyX: 0, flyZ: 1, id: nat }); CBZ.flags.staff(g, { x: -2.05, y: 0.12, z: 1.75, flyX: 0, flyZ: 1, id: cityId }); } catch (e) {}
    }
    ctx.solid(11.2, -3.9, 13.6, -3.35, 0, 0.5); ctx.solid(10.1, -2.4, 10.66, 0, 0, 0.5); ctx.solid(-13.4, 3.5, -11, 4.06, 0, 0.5);

    // ---- REAR FIRE DOOR: a pair of steel leaves in a frame. The left one is
    //      propped open (the stash route out, past the dog); the right is shut.
    {
      const st = 0x6a4a3a, fr = 0x3a3e46, hw = 0xb0b6c0;
      W(0, 2.16, -20, 2.14, 0.1, T + 0.06, fr, "metal");
      for (const e of [-1.04, 1.04]) W(e, 1.08, -20, 0.08, 2.16, T + 0.06, fr, "metal");
      W(0.5, 1.06, -19.92, 0.98, 2.1, 0.05, st, "metal");                    // the shut leaf
      W(0.5, 1.0, -19.87, 0.8, 0.05, 0.05, hw, "metal");                     // its push bar
      W(-0.975, 1.06, -20.8, 0.05, 2.1, 0.98, st, "metal");                  // the open leaf, swung out
      W(-0.93, 1.0, -20.8, 0.05, 0.05, 0.8, hw, "metal");
      W(-0.9, 0.04, -21.2, 0.12, 0.08, 0.06, 0x16181c);                      // the wedge under it
      plate(0, 2.52, -19.66, 0.62, 0.2, "#1f7a3a", "#f2fff2", ["EXIT"]);
      V.fireDoor = null;
    }
    V.fireDoorCol = ctx.solid(0, -20.15, 1.0, -19.85);
    ctx.solid(-1.03, -21.3, -0.92, -20.3);

    // ---- K-9 KENNEL (rear alley, past the fire door) — the toll booth -------
    penFence(ctx, k, linkPanel, 0, -25.5, 5.6, 0.34);   // outer
    penFence(ctx, k, linkPanel, -2.6, -23.6, 0.34, 4);
    penFence(ctx, k, linkPanel, 2.6, -23.6, 0.34, 4);
    if (k) {                                                                              // the doghouse: plank walls, gabled shingle roof
      k.frame(1.75, 0, -24.65, 0);                                                       // inside the pen (it stood across its fence)
      k.box(0, 0.05, 0, 1.4, 0.1, 1.3, 0x3a2a1c);
      k.box(0, 0.5, -0.6, 1.3, 0.8, 0.06, 0x7a5a3a); k.box(-0.62, 0.5, 0, 0.06, 0.8, 1.2, 0x7a5a3a); k.box(0.62, 0.5, 0, 0.06, 0.8, 1.2, 0x7a5a3a);
      for (const e of [-1, 1]) k.box(e * 0.42, 0.5, 0.6, 0.46, 0.8, 0.06, 0x7a5a3a);   // front either side of the door
      k.box(0, 0.86, 0.6, 0.4, 0.08, 0.06, 0x7a5a3a);
      for (const e of [-1, 1]) k.box(e * 0.36, 1.13, 0, 0.82, 0.05, 1.42, 0x3a2e2a, "solid", 0, 0, -e * 0.62);   // roof planes
      k.cyl(0, 1.38, 0, 0.03, 0.03, 1.44, 0x2a2420, "solid", Math.PI / 2, 0, 0, 6);    // ridge
      k.cyl(-0.8, 0.05, -0.8, 0.14, 0.12, 0.08, 0x8a9098, "metal", 0, 0, 0, 14);       // the water bowl
    }
    buildRex(ctx, g, 0, -24);
    V.steak = ctx.box(g, 0.75, 0.04, -23.5, 0.2, 0.035, 0.14, ctx.mat(0x8a2f2a), 0.5);   // the steak, once it is in the pen
    V.steak.visible = false;

    // ---- BONDSMAN booth (outside the front, east) — both money paths start --
    if (k) {
      k.frame(18.5, 0, 6, Math.PI);                                                    // Lou sits +z, customers -z
      K.dressCounter(k, 2.6, 1.2, 1.06, 0, { clad: 0x4a2e1c, trim: 0xc9a24a, work: 0x2a1c12, kick: 0x16120c, cladKind: "gloss" });
      // his SAFE: a real two-tonne box, dial, three-spoke handle, hinges
      k.frame(20.5, 0, 4.2, 0);
      k.box(0, 0.8, 0, 1.2, 1.5, 1.2, 0x2a3038, "gloss");
      k.box(0, 0.8, 0.605, 0.96, 1.26, 0.02, 0x343c46, "gloss");
      k.cyl(0.1, 1.0, 0.63, 0.09, 0.09, 0.04, 0xb0b6c0, "metal", Math.PI / 2, 0, 0, 20);
      k.cyl(0.1, 1.0, 0.655, 0.03, 0.03, 0.02, 0x2a2d33, "metal", Math.PI / 2, 0, 0, 12);
      for (let i = 0; i < 3; i++) k.cyl(0.1 + Math.cos(i * 2.09) * 0.07, 0.68 + Math.sin(i * 2.09) * 0.07, 0.65, 0.008, 0.008, 0.14, 0xb0b6c0, "metal", Math.PI / 2, 0, 0, 6);
      for (const y of [0.4, 1.2]) k.cyl(-0.47, y, 0.62, 0.025, 0.025, 0.14, 0x8a9098, "metal", 0, 0, 0, 8);
      k.box(0, 0.03, 0, 1.24, 0.06, 1.24, 0x14161a);
    }
    ctx.solid(17.2, 5.3, 19.8, 6.7);
    ctx.solid(19.85, 3.55, 21.15, 4.85);   // safe
    /* LOU'S KIOSK. He was a man behind a counter on the open pavement with a
       two-tonne safe standing beside him. Now the counter is the front of a
       lean-to against the station's wall: a back and a side, a wall in front
       of the safe, his own door, a roof with the sign on it. */
    {
      const KX0 = 16.36, KX1 = 21.9, KZ0 = 3.0, KZF = 6.62, KH = 2.7, CLAD = 0x5a4632, DARK = 0x2a1c12, TRIM = 0xc9a24a;
      const kw = (x0, z0, x1, z1, y0, y1, c, kind) => W((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.max(0.12, x1 - x0), y1 - y0, Math.max(0.12, z1 - z0), c, kind);
      kw(KX0, KZ0, KX1, KZ0, 0, KH, CLAD); ctx.solid(KX0, KZ0 - 0.06, KX1, KZ0 + 0.06);              // back
      kw(KX1, KZ0, KX1, KZF, 0, KH, CLAD); ctx.solid(KX1 - 0.06, KZ0, KX1 + 0.06, KZF);              // side
      kw(19.86, KZF, KX1, KZF, 0, KH, CLAD); ctx.solid(19.86, KZF - 0.06, KX1, KZF + 0.06);          // the wall in front of the safe
      kw(17.16, KZF, 19.86, KZF, 2.12, KH, CLAD);                                                    // over the counter
      W(18.51, 2.02, KZF + 0.02, 2.7, 0.2, 0.2, 0x3a3e46, "metal");                                  // the shutter's box
      for (const x of [17.16, 19.86]) W(x, KH / 2, KZF, 0.12, KH, 0.14, DARK);
      kw(KX0, KZF, 17.1, KZF, 2.1, KH, CLAD);                                                        // over his door
      W(KX0 + 0.02, 1.05, KZF, 0.05, 2.1, 0.14, DARK);                                               // hinge jamb
      const D = CBZ.cityUnitDoors;
      const O = venue.origin || { x: 0, z: 0 };
      if (V._kioskDoor && D && D.remove) D.remove(V._kioskDoor);
      const kCol = ctx.solid(KX0, KZF - 0.06, 17.1, KZF + 0.06, 0, 2.1);
      if (kCol) kCol.door = true;
      if (D && D.add && kCol) {
        V._kioskDoor = D.add({
          id: "lous-kiosk:" + Math.round((O.x + 16.73) * 10) + ":" + Math.round((O.z + KZF) * 10),
          label: "Lou's Kiosk",
          x: O.x + 16.73, z: O.z + KZF, floorY: 0, col: kCol,
          runX: true, w: 0.74, h: 2.1, hex: DARK, hinge: -1, side: -1,
          root: g, free: false,
          leaf: function (Lw, Hh, hf) {
            const grp = new THREE.Group();
            const G = D.leafGeometry ? D.leafGeometry(Lw, Hh, hf) : null;
            if (G) {
              const wm = new THREE.Mesh(G.wood, new THREE.MeshPhongMaterial({ color: DARK, specular: 0x2a2018, shininess: 24 }));
              const bm = new THREE.Mesh(G.brass, new THREE.MeshPhongMaterial({ color: TRIM, specular: 0xffe6a8, shininess: 64 }));
              grp.add(wm, bm);
            } else {
              const m = new THREE.Mesh(new THREE.BoxGeometry(Lw, Hh, 0.05), new THREE.MeshLambertMaterial({ color: DARK }));
              m.position.set(Lw / 2, Hh / 2, 0); grp.add(m);
            }
            return grp;
          },
        });
      } else {
        W(16.73, 1.05, KZF, 0.74, 2.1, 0.05, DARK, "gloss");
        W(17.0, 1.02, KZF + 0.045, 0.03, 0.12, 0.05, TRIM, "metal");
      }
      W((KX0 + KX1) / 2 - 0.02, KH + 0.07, (KZ0 + KZF) / 2 + 0.5, KX1 - KX0 + 0.26, 0.14, KZF - KZ0 + 1.2, 0x24272c);   // the roof, out over the customer
      W((KX0 + KX1) / 2 - 0.02, KH - 0.04, KZF + 1.02, KX1 - KX0 + 0.26, 0.16, 0.06, TRIM, "metal");                    // its edge
      for (const x of [17.3, 20.7]) W(x, KH + 0.36, KZF + 0.7, 0.05, 0.5, 0.05, 0x3a3e46, "metal");                     // the sign's posts
      plate(19.0, KH + 0.62, KZF + 0.75, 3.4, 0.7, "#1a0f18", "#e8b23a", ["LOU'S BONDS", "OPEN ALL NIGHT"], 0, { frame: 0x3a2a1c });
      W(18.5, KH - 0.06, 5.0, 0.3, 0.05, 0.3, 0x3a3e46, "metal"); W(18.5, KH - 0.14, 5.0, 0.14, 0.12, 0.14, 0xffe2b0, "glow");   // the lamp over him
      // posters on the wall in front of the safe, where the queue reads them
      plate(20.88, 1.55, KZF + 0.085, 1.5, 0.9, "#f2eedc", "#7a1f24", ["BAIL BONDS", "24 HRS  CASH ONLY", "NO QUESTIONS"], 0, { frame: 0x3a2a1c });
    }

    // ---- EXTRACTION beater at the curb. Its own group and its own merged
    //      meshes, because the ending is this car LEAVING (see carLeaves).
    V.car = new THREE.Group(); V.car.userData.mover = true; V.car.position.set(CAR[0], 0, CAR[1]); g.add(V.car);
    { let car = null;                                                                      // the street's own muscle car, in brown
      try { car = CBZ.cityBuildPlayerCarVisual && CBZ.cityBuildPlayerCarVisual("muscle", PAL.beater); } catch (e) { car = null; }
      if (car) {
        const low = new THREE.Box3().setFromObject(car).min.y;
        car.rotation.y = -Math.PI / 2; car.position.y = isFinite(low) ? -low : 0; V.car.add(car);   // nose to -x, on its tyres
      } }
    V.extract = { x: CAR[0], z: CAR[1], r: 3.6 };

    if (k) { furnish(ctx, venue, g, k, W, plate, partition, hang, print); k.build(g); }
    print.build(g);
    if (meshGeos.length && THREE.BufferGeometryUtils && THREE.BufferGeometryUtils.mergeBufferGeometries) {
      const merged = THREE.BufferGeometryUtils.mergeBufferGeometries(meshGeos, false);
      meshGeos.forEach((gg) => gg.dispose());
      const m = new THREE.Mesh(merged, chain); m.name = "chainlink"; g.add(m);
    } else meshGeos.forEach((gg) => g.add(new THREE.Mesh(gg, chain)));

    // ---- LIGHTS (budget ≤8): fluoro pools; the flickering cage tube last ----
    ctx.light(0, 3.3, 5.6, 0xdff0e2, 0.9, 20);    // lobby
    ctx.light(-9, 3.3, -5, 0xdff0e2, 0.8, 18);    // the detectives' room
    V.cageLight = ctx.light(-9, 3.3, -14, 0xdff0e2, 0.9, 16); // EVIDENCE (flickers)
    ctx.light(11, 3.3, -14.6, 0xf2ead2, 0.7, 12); // interrogation (warm hot-seat)
    ctx.light(12.6, 3.3, -7, 0x9fb8d0, 0.5, 12);  // holding
    ctx.light(4, 3.3, -6, 0xdff0e2, 0.75, 16);    // booking
    ctx.light(6, 5.4, 12, 0xffb35c, 0.8, 22);     // street sodium over the beater

    // ---- CAST (deferred: real peds land after the site anchor is live) ------
    queueStaff();

    // ---- ZONES: every interaction is an [E] zone (WHY rule) -----------------
    buildZones(ctx);
  }

  /* ---- geometry helpers (real metres, merged through the fixture kit) ---- */
  let _chain = null;
  function chainLinkMat() {
    if (_chain) return _chain;
    const tex = C.canvasTex(64, 64, (cc, w, h) => {
      cc.clearRect(0, 0, w, h);
      cc.strokeStyle = "#aeb4ba"; cc.lineWidth = 5;
      cc.beginPath(); cc.moveTo(0, h / 2); cc.lineTo(w / 2, 0); cc.lineTo(w, h / 2); cc.lineTo(w / 2, h); cc.closePath(); cc.stroke();
    });
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
    // (far off, the mesh thins to a haze instead of being cut away whole)
    _chain = new THREE.MeshLambertMaterial({ map: tex, transparent: true, alphaTest: 0.06, side: THREE.DoubleSide });
    return _chain;
  }
  function badgeModel() {
    // a seven-point star shield, 6 cm, gold with an enamel centre
    const s = new THREE.Shape();
    for (let i = 0; i < 14; i++) {
      const a = Math.PI / 2 + (i / 14) * Math.PI * 2, r = i % 2 ? 0.018 : 0.034;
      if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    s.closePath();
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.004, bevelEnabled: true, bevelThickness: 0.001, bevelSize: 0.001, bevelSegments: 1 });
    const m = new THREE.Mesh(geo, C.pmat(PAL.gold, 90));
    const c = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.002, 16), C.mat(0x1f3a6a));
    c.rotation.x = Math.PI / 2; c.position.z = 0.0055; m.add(c);
    return m;
  }
  function duffelModel() {
    // a 70 cm sports holdall: tube body, end caps, two carry handles, a zip
    const grp = new THREE.Group();
    const body = C.mat(0x1f6f6a), dark = C.mat(0x14302e), webbing = C.mat(0x1a1c20);
    const b = C.cyl(grp, 0, 0.16, 0, 0.16, 0.16, 0.68, body, 14); b.rotation.z = Math.PI / 2; b.scale.set(1, 1, 0.92);
    for (const e of [-1, 1]) { const cap = C.cyl(grp, e * 0.345, 0.16, 0, 0.162, 0.162, 0.02, dark, 14); cap.rotation.z = Math.PI / 2; }
    C.box(grp, 0, 0.318, 0, 0.6, 0.006, 0.02, webbing);                                   // the zip
    for (const e of [-1, 1]) {
      C.box(grp, e * 0.14, 0.16, 0.0, 0.035, 0.33, 0.33, webbing);                      // webbing bands
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.07, 0.008, 6, 12, Math.PI), webbing);
      h.position.set(e * 0.14, 0.32, e * 0.03); h.rotation.y = Math.PI / 2; grp.add(h);
    }
    // it rides people's shoulders: entities/pedinstance.js pools every mesh
    // it finds under a rig (and hides the original on layer 30). The bag
    // draws itself.
    grp.traverse(function (o) { if (o.isMesh) o.userData.pedInstSkip = true; });
    return grp;
  }
  /* ONE SHEET FOR EVERYTHING PRINTED: the signs (lit, they are read across a hall) and the papers on the walls (in the room's
     light) are cells of one texture, two draws for the station. add(): the middle of the face, metres, the way it looks, its
     cell in pixels, and who paints it. */
  function printer(ctx) {
    const items = [], few = CBZ.deviceClass === "phone" ? 0.5 : 1;
    return {
      add: function (x, y, z, w, h, ry, cw, ch, lit, draw) { items.push({ x: x, y: y, z: z, w: w, h: h, ry: ry || 0, cw: cw, ch: ch, lit: lit, draw: draw }); },
      build: function (g) {
        if (!items.length) return;
        const S = 2048, G = 4; let px = G, py = G, row = 0;
        for (const q of items.slice().sort((a, b) => b.ch - a.ch)) {
          if (px + q.cw + G > S) { px = G; py += row + G; row = 0; }
          q.u = px; q.v = py; px += q.cw + G; row = Math.max(row, q.ch);
        }
        let H = 256; while (H < py + row + G) H *= 2;
        const tex = ctx.canvasTex(S * few, H * few, (cc) => {
          cc.scale(few, few);
          for (const q of items) { cc.save(); cc.translate(q.u, q.v); cc.beginPath(); cc.rect(0, 0, q.cw, q.ch); cc.clip(); q.draw(cc, q.cw, q.ch); cc.restore(); }
        });
        for (const lit of [true, false]) {
          const L = items.filter((q) => q.lit === lit); if (!L.length) continue;
          const pos = [], nor = [], uv = [], idx = [];
          for (const q of L) {
            const c = Math.cos(q.ry), s = Math.sin(q.ry), n = pos.length / 3;
            for (const e of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
              pos.push(q.x + e[0] * q.w / 2 * c, q.y + e[1] * q.h / 2, q.z - e[0] * q.w / 2 * s); nor.push(s, 0, c);
              uv.push((q.u + (e[0] > 0 ? q.cw : 0)) / S, 1 - (q.v + (e[1] < 0 ? q.ch : 0)) / H);
            }
            idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
          }
          const geo = new THREE.BufferGeometry();
          geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); geo.setIndex(idx);
          const m = new THREE.Mesh(geo, lit ? new THREE.MeshBasicMaterial({ map: tex }) : new THREE.MeshLambertMaterial({ map: tex }));
          m.name = lit ? "signs" : "papers"; m.castShadow = false; g.add(m);
        }
      },
    };
  }

  // the merged kit the station is drawn with. A phone is spared what is smaller than a hand, and round things get six sides.
  function stationKit() {
    const k = CBZ.storeFixtureKit.create(); if (CBZ.deviceClass !== "phone") return k;
    const box = k.box, cyl = k.cyl, torus = k.torus;
    k.box = function (x, y, z, w, h, d, col, kind, rx, ry, rz) { const m = Math.max(w, h, d); return m < 0.24 || w * h + h * d + w * d < 0.022 ? this : box.call(this, x, y, z, w, h, d, col, kind, rx, ry, rz); };
    k.cyl = function (x, y, z, a, b, h, col, kind, rx, ry, rz, seg) { return Math.max(a * 2, b * 2, h) < 0.17 ? this : cyl.call(this, x, y, z, a, b, h, col, kind, rx, ry, rz, Math.max(a, b) < 0.05 ? 4 : Math.min(6, seg || 6)); };
    k.torus = function (x, y, z, r) { return r < 0.06 ? this : torus.apply(this, arguments); };
    // nobody sees the underside of a desk, the top of a locker over his head or the four-millimetre edge of a notice
    const build = k.build, A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
    k.build = function (root) {
      for (const n in this.parts) (this.parts[n] || []).forEach(function (g, at, list) {
        const P = g.attributes.position, I = g.index, keep = [];
        for (let i = 0, N = I ? I.count : P.count; i < N; i += 3) {
          const a = I ? I.getX(i) : i, b = I ? I.getX(i + 1) : i + 1, c = I ? I.getX(i + 2) : i + 2;
          A.fromBufferAttribute(P, a); B.fromBufferAttribute(P, b); C.fromBufferAttribute(P, c);
          const lo = Math.min(A.y, B.y, C.y), hi = Math.max(A.y, B.y, C.y); B.sub(A); C.sub(A); B.cross(C); const L = B.length();
          if (L < 0.008 || B.y < -0.9 * L && hi < 1.3 || B.y > 0.9 * L && lo > 2.1) continue;
          keep.push(a, b, c);
        }
        g.setIndex(keep); if (!I) { list[at] = g.toNonIndexed(); g.dispose(); }
      });
      return build.call(this, root);
    };
    return k;
  }

  /* THE LEAVES of the rooms' doors (hinge edge at x = 0, the foot at y = 0): steel with a wired light, a half-glazed one, the
     rail's waist-high gate. */
  function leafFrom(L, H, boxes, panes) {
    const K = CBZ.civicRooms && CBZ.civicRooms.kit;
    if (K && K.leafOf) return K.leafOf(boxes, panes);
    const m = new THREE.Mesh(new THREE.BoxGeometry(L, H, 0.045), new THREE.MeshLambertMaterial({ color: boxes[0][6] })), G = new THREE.Group();
    m.position.set(L / 2, H / 2, 0); G.add(m); return G;
  }
  function steelLeaf(L, H) {
    const c = 0x5a646e, m = 0xb9bec4;
    return leafFrom(L, H, [[L, H, 0.045, L / 2, H / 2, 0, c], [0.2, 0.62, 0.052, L * 0.68, 1.5, 0, 0x2a2f36], [0.15, 0.57, 0.056, L * 0.68, 1.5, 0, 0x7f97a4],
      [L - 0.06, 0.26, 0.05, L / 2, 0.17, 0, 0x8f959b], [0.05, 0.22, 0.06, L - 0.09, 1.02, 0, 0x2a2f36], [0.15, 0.028, 0.15, L - 0.12, 1.05, 0, m]]);
  }
  function glazedLeaf(L, H) {
    const c = 0x6d5b41, d = 0x5a4a34, m = 0xb9bec4, t = 0.045;
    return leafFrom(L, H, [[0.11, H, t, 0.055, H / 2, 0, c], [0.11, H, t, L - 0.055, H / 2, 0, c], [L - 0.2, 0.12, t, L / 2, H - 0.06, 0, c], [L - 0.2, 0.22, t, L / 2, 0.11, 0, c], [L - 0.2, 0.13, t, L / 2, 0.97, 0, c],
      [L - 0.2, 0.7, 0.02, L / 2, 0.56, 0, d], [0.05, 0.22, 0.055, L - 0.06, 1.0, 0, m], [0.14, 0.026, 0.14, L - 0.1, 1.03, 0, m]], [[L - 0.21, H - 1.14, 0.01, L / 2, (H - 0.12 + 1.035) / 2, 0]]);
  }
  function gateLeaf(L, H) {
    const c = 0x6d5b41, s = 0x525a64, l = [[L, 0.06, 0.09, L / 2, H - 0.03, 0, c], [L - 0.06, 0.05, 0.04, L / 2, 0.14, 0, s], [L - 0.1, H - 0.28, 0.028, L / 2, H / 2 + 0.02, 0, 0x7a6849]];
    for (const x of [0.025, L - 0.025]) l.push([0.05, H - 0.1, 0.05, x, H / 2, 0, s]);
    return leafFrom(L, H, l);
  }

  /* A PIECE'S OWN FRAME in the station: origin (x, z), its front toward (fx, fz); r to its right along the wall, f out of it,
     heights over the floor. The town halls' and the law offices' pieces (city/civic_rooms.js kit, city/lawoffice.js pieces)
     draw through one of these, so a precinct has the same bench, the same locker and the same gun rack. */
  const FLOOR = 0.12;
  function pieces(ctx, venue, g, k, print) {
    const few = CBZ.deviceClass === "phone", o0 = venue.origin, y0 = (g.position.y || 0) + FLOOR;
    const at = function (x, z, fx, fz) {
      const c = fz, s = fx, yaw = Math.atan2(fx, fz), X = (r, f) => x + r * c + f * s, Z = (r, f) => z - r * s + f * c;
      const kind = (o) => o && o.glow ? "glow" : o && o.glass ? "glass" : "solid";
      const dust = (a, b, d) => few && (Math.max(a, b, d) < 0.2 || a * b + b * d + a * d < 0.016);
      const F = () => k.frame(x, FLOOR, z, yaw), sg = (o) => few ? Math.min(6, (o && o.seg) || 6) : (o && o.seg) || 12;
      const L = {
        a: X, v: Z, fa: fx, fv: fz,
        box: function (r, f, y, w, h, d, col, o) { if (dust(w, h, d)) return; if (o && o.faces) { sides(k, X(r, f), FLOOR + y + h / 2, Z(r, f), fx ? d : w, h, fx ? w : d, col, o.faces, kind(o)); return; } F(); if (o && o.screen && CBZ.screens) k.box(r, y + h / 2, f, w, h, d, o.screen, "screen"); else k.box(r, y + h / 2, f, w, h, d, col, kind(o)); },
        rot: function (r, f, y, w, h, d, ang, col, o) { if (dust(w, h, d)) return; F(); k.box(r, y + h / 2, f, w, h, d, col, kind(o), 0, -ang, 0); },
        cyl: function (r, f, y, dia, h, col, o) { if (dust(dia, h, dia)) return; F(); k.cyl(r, y + h / 2, f, dia / 2, dia / 2 * ((o && o.taper) || 1), h, col, kind(o), 0, 0, 0, sg(o)); },
        hcylR: function (r, f, y, len, dia, col, o) { if (dust(len, dia, dia)) return; F(); k.cyl(r, y, f, dia / 2, dia / 2, len, col, kind(o), 0, 0, Math.PI / 2, sg(o)); },
        hcylF: function (r, f, y, len, dia, col, o) { if (dust(len, dia, dia)) return; F(); k.cyl(r, y, f, dia / 2, dia / 2, len, col, kind(o), Math.PI / 2, 0, 0, sg(o)); },
        beam: function (r0, f0, a0, r1, f1, a1, sv, sl, col, o) {
          const d = new THREE.Vector3(r1 - r0, a1 - a0, f1 - f0), len = d.length(); if (len < 1e-4 || dust(len, sv, sl)) return; d.divideScalar(len);
          const side = new THREE.Vector3(-d.z, 0, d.x); if (side.lengthSq() < 1e-6) side.set(0, 0, 1); side.normalize();
          const up = new THREE.Vector3().crossVectors(side, d), M = new THREE.Matrix4().makeBasis(d, up, side); M.setPosition((r0 + r1) / 2, (a0 + a1) / 2, (f0 + f1) / 2);
          F(); M.premultiply(k.F); k.put(new THREE.BoxGeometry(len, sv, sl), M, col, kind(o), true);
        },
        solid: function (r0, f0, r1, f1, a, b) { const xa = X(r0, f0), xb = X(r1, f1), za = Z(r0, f0), zb = Z(r1, f1); return ctx.solid(Math.min(xa, xb), Math.min(za, zb), Math.max(xa, xb), Math.max(za, zb), FLOOR + (a || 0), FLOOR + (b == null ? 1 : b)); },
        seat: function (r, f, dr, df, what, cushion) {
          if (!CBZ.propRegisterSeat) return;
          let q = null; try { q = CBZ.propRegisterSeat(o0.x + X(r, f), y0, o0.z + Z(r, f), Math.atan2(dr * c + df * s, -dr * s + df * c), what || "chair", null, { cushion: cushion == null ? 0.45 : cushion }); } catch (e) {}
          if (q) q._precinct = true;                                   // (clearFootprint leaves the station's own)
        },
        furn: function (name, r, f, dr, df) { if (/chair/i.test(name)) officeChair(k, X(r, f), Z(r, f), Math.atan2(dr * c + df * s, -dr * s + df * c), FLOOR - 0.1); },
        at: function (r, f, dr, df) { return at(X(r, f), Z(r, f), Math.round(dr * c + df * s), Math.round(-dr * s + df * c)); },
      };
      // a clock: the dial on the station's sheet, the hands the game's (core/clockface.js)
      L.P = { X: (a) => a, Z: (a, b) => b, fy: FLOOR, hang: function (hx, hz, a, b, y, o) {
        print.add(hx + a * o.face, FLOOR + y, hz + b * o.face, o.r * 1.96, o.r * 1.96, Math.atan2(a, b), 96, 96, false, (cc, w) => {
          cc.fillStyle = "#f4f2ea"; cc.fillRect(0, 0, w, w); cc.translate(w / 2, w / 2); cc.fillStyle = "#1c1d20"; cc.textAlign = "center"; cc.textBaseline = "middle"; cc.font = "bold 13px Arial";
          for (let i = 1; i <= 12; i++) { const t = i * Math.PI / 6; cc.fillText(String(i), Math.sin(t) * 35, -Math.cos(t) * 35 + 1); }
        });
        if (CBZ.clock && CBZ.clock.hang) CBZ.clock.hang(Object.assign({ group: g, x: hx, y: FLOOR + y, z: hz, yaw: Math.atan2(a, b) }, o));
      } };
      return L;
    };
    return at;
  }
  // a box of which only some sides are ever seen (bits as city/fitout.js: +x 1, -x 2, top 4, foot 8, +z 16, -z 32)
  const _I = new THREE.Matrix4();
  function sides(k, x, y, z, w, h, d, col, bits, kind) {
    const a = w / 2, b = h / 2, c = d / 2, pos = [], nor = [];
    const quad = (p, q, r, t, n) => { for (const v of [p, q, r, p, r, t]) { pos.push(x + v[0], y + v[1], z + v[2]); nor.push(n[0], n[1], n[2]); } };
    if (bits & 1) quad([a, -b, c], [a, -b, -c], [a, b, -c], [a, b, c], [1, 0, 0]);
    if (bits & 2) quad([-a, -b, -c], [-a, -b, c], [-a, b, c], [-a, b, -c], [-1, 0, 0]);
    if (bits & 4) quad([-a, b, c], [a, b, c], [a, b, -c], [-a, b, -c], [0, 1, 0]);
    if (bits & 8) quad([-a, -b, -c], [a, -b, -c], [a, -b, c], [-a, -b, c], [0, -1, 0]);
    if (bits & 16) quad([-a, -b, c], [a, -b, c], [a, b, c], [-a, b, c], [0, 0, 1]);
    if (bits & 32) quad([a, -b, -c], [-a, -b, -c], [-a, b, -c], [a, b, -c], [0, 0, -1]);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    k.put(g, _I, col, kind, true);
  }
  // five-star base, gas lift, seat, back; whoever sits looks along yaw
  function officeChair(k, x, z, yaw, y, col) {
    const c = col || 0x2a3a4c, few = CBZ.deviceClass === "phone"; k.frame(x, y || 0, z, yaw);
    for (let i = 0; i < 5; i++) { const a = i * 1.2566; k.box(Math.sin(a) * 0.17, 0.06, Math.cos(a) * 0.17, 0.05, 0.03, 0.34, 0x1a1c20, "metal", 0, a, 0); }
    k.cyl(0, 0.25, 0, 0.025, 0.025, 0.4, 0x8a9098, "metal", 0, 0, 0, few ? 5 : 8);
    k.box(0, 0.47, 0, 0.5, 0.08, 0.48, c, "gloss"); k.box(0, 0.8, -0.23, 0.46, 0.52, 0.06, c, "gloss", -0.12);
    if (!few) for (const e of [-1, 1]) { k.box(e * 0.27, 0.58, -0.02, 0.03, 0.2, 0.04, 0x1a1c20, "metal"); k.box(e * 0.27, 0.69, -0.02, 0.06, 0.03, 0.28, 0x1a1c20); }
  }
  // a steel-framed visitor's chair; whoever sits looks along yaw
  function sideChair(k, x, z, yaw, col) {
    k.frame(x, FLOOR, z, yaw);
    k.box(0, 0.44, 0, 0.44, 0.04, 0.42, col || 0x3a3e46, "gloss"); k.box(0, 0.7, -0.21, 0.44, 0.34, 0.03, col || 0x3a3e46, "gloss", -0.1);
    for (const e of [-1, 1]) for (const f of [-1, 1]) k.box(e * 0.2, 0.21, f * 0.18, 0.025, 0.42, 0.025, 0x5a5e66, "metal");
    for (const e of [-1, 1]) k.box(e * 0.2, 0.56, -0.19, 0.025, 0.26, 0.025, 0x5a5e66, "metal");
  }
  /* A DESK AT WORK: his chair on local +z, the screen and what lies on the top (ry in quarter turns: the collider follows it).
     The top is 0.73 m over the floor; it was sunk into the slab to the height of a coffee table. */
  function deskCluster(ctx, k, x, z, ry, n) {
    const c = Math.round(Math.cos(ry)), s = Math.round(Math.sin(ry)), L = CBZ.lawOffice && CBZ.lawOffice.pieces;
    if (k) {
      k.frame(x, 0.1, z, ry);
      k.box(0, 0.74, 0, 1.6, 0.03, 0.8, PAL.desktop, "gloss");
      k.box(0.52, 0.37, 0, 0.42, 0.7, 0.74, PAL.desk, "gloss");                          // drawer pedestal
      for (let i = 0; i < 3; i++) { k.box(0.52, 0.15 + i * 0.22, 0.375, 0.38, 0.19, 0.01, 0x7a6849, "gloss"); k.box(0.52, 0.2 + i * 0.22, 0.385, 0.12, 0.015, 0.012, 0x8a9098, "metal"); }
      k.box(-0.76, 0.37, 0, 0.03, 0.72, 0.74, PAL.desk, "gloss");
      k.box(-0.1, 0.4, -0.38, 1.2, 0.6, 0.02, PAL.desk, "gloss");                        // modesty panel
      k.box(-0.2, 0.765, -0.2, 0.22, 0.02, 0.16, 0x1a1c20, "metal"); k.box(-0.2, 0.83, -0.23, 0.05, 0.12, 0.03, 0x1a1c20, "metal");   // monitor
      k.box(-0.2, 1.0, -0.22, 0.56, 0.34, 0.035, 0x1a1c20, "metal");
      if (CBZ.screens) k.box(-0.2, 1.0, -0.2, 0.52, 0.3, 0.004, CBZ.screens.pick(x, z, "office"), "screen"); else k.box(-0.2, 1.0, -0.2, 0.52, 0.3, 0.004, 0x3a5a7a, "glow");
      k.box(-0.2, 0.765, 0.12, 0.44, 0.02, 0.15, 0x2a2d33, "solid"); k.box(0.12, 0.766, 0.12, 0.06, 0.02, 0.1, 0x2a2d33);   // keyboard, mouse
      const f = Math.floor(Math.abs(x * 7 + z * 3)) % 3;                                  // the files he has out, the tray, the phone, a lamp or a cup
      if (x !== -10) { k.box(0.52, 0.765, 0.02, 0.24, 0.02, 0.31, [0xd8b870, 0xc8a860, 0xe8d8a0][f], "solid", 0, 0.18); k.box(0.52, 0.778, 0.02, 0.2, 0.006, 0.28, 0xf2eedc, "solid", 0, 0.12); }
      k.box(-0.62, 0.785, 0.16, 0.2, 0.05, 0.18, 0x1a1c20, "gloss"); k.box(-0.67, 0.825, 0.16, 0.05, 0.035, 0.19, 0x121316, "gloss");
      if (f !== 1) k.cyl(0.24, 0.805, 0.24, 0.04, 0.036, 0.1, [0x3f6f8f, 0, 0xb3544a][f], "gloss", 0, 0, 0, 10);
      if (f !== 2) { k.cyl(0.66, 0.762, -0.27, 0.08, 0.09, 0.02, 0x1c1e22, "metal", 0, 0, 0, 12); k.cyl(0.66, 0.92, -0.27, 0.01, 0.01, 0.3, 0x1c1e22, "metal", 0, 0, 0, 6); k.cyl(0.6, 1.08, -0.22, 0.03, 0.09, 0.1, 0x2f5a44, "gloss", 0.4, 0, 0.3, 12); }
      officeChair(k, x + 0.75 * s, z + 0.75 * c, ry + Math.PI, 0);
    }
    // the desk itself: its chair is where a body SITS, and a body inside a
    // collider is pushed out of it (systems/bodymove.js)
    const hx = c ? 0.85 : 0.45, hz = c ? 0.45 : 0.85; ctx.solid(x - hx, z - hz, x + hx, z + hz);
  }

  /* WHAT THE ROOMS HOLD. The walls stood and the rooms were bare: three desks in a hall of two hundred square metres, a booking
     room with a table and a tripod, an interview room that was a table in a barn. Every post, aisle and point of the heist
     (POSTS, NODE, deckerWalk, the zones) and the way a prisoner is brought (CBZ.cityPrecinct) stays clear of all this. */
  function furnish(ctx, venue, g, k, W, plate, partition, hang, print) {
    const at = pieces(ctx, venue, g, k, print), few = CBZ.deviceClass === "phone", CR = CBZ.civicRooms && CBZ.civicRooms.kit, LP = CBZ.lawOffice && CBZ.lawOffice.pieces, OK = CBZ.officeKit;
    const look = { wall: PAL.wall, wood: 0x6d5b41, top: 0x84765a, seat: 0x34465c }, STEEL = 0x8f959b, DARK = 0x1c1e22, PAPER = 0xf2eedc;
    const box = (x, y, z, w, h, d, col, o) => { o = o || {}; W(x, y, z, w, h, d, col, o.glow ? "glow" : "solid"); if (o.solid) ctx.solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y - h / 2, y + h / 2); };
    // a paper, map or board on a wall: a frame, the sheet in it
    const board = (x, y, z, w, h, ry, cw, ch, frame, draw) => { const nx = Math.round(Math.sin(ry)), nz = Math.round(Math.cos(ry)); W(x - nx * 0.014, y, z - nz * 0.014, nz ? w + 0.09 : 0.026, h + 0.09, nz ? 0.026 : w + 0.09, frame, "solid"); print.add(x, y, z, w, h, ry, cw, ch, false, draw); };
    const bin = (x, z) => { k.frame(x, FLOOR, z, 0); k.cyl(0, 0.2, 0, 0.16, 0.13, 0.4, 0x4a4f56, "solid", 0, 0, 0, few ? 6 : 12); k.cyl(0, 0.41, 0, 0.165, 0.165, 0.02, DARK, "solid", 0, 0, 0, few ? 6 : 12); };
    const extinguisher = (x, z, fx, fz) => { if (LP) LP.extinguisher(at(x, z, fx, fz)); };
    const clock = (x, z, fx, fz, y) => { if (CR) CR.wallClock(at(x, z, fx, fz), 0, y); };
    const rnd = (i, s) => CBZ.hash01 ? CBZ.hash01(i * 3.7, s * 1.9, 0x13) : (i * 0.37 + s * 0.61) % 1;
    // the ceiling's own camera, a smoked dome with its eye turned to what it watches (city/cctv.js)
    const dome = (x, z, yaw) => { const G = CBZ.cctvGeo; if (!G || !G.dome || few) return; const m = new THREE.Matrix4().makeTranslation(x, CEIL - 0.001, z); k.put(G.dome(yaw, -0.7), m, 0xffffff, "gloss", true, true); };
    // a glazed office wall: wainscot, glass to the head, mullions; one doorway
    const glazed = (x0, z0, x1, z1, gap) => {
      const run = Math.abs(x1 - x0) > 0.1, s0 = run ? Math.min(x0, x1) : Math.min(z0, z1), s1 = run ? Math.max(x0, x1) : Math.max(z0, z1), q = run ? z0 : x0;
      const b = (a0, a1, ya, yb, t, col, kind) => { const m = (a0 + a1) / 2; W(run ? m : q, (ya + yb) / 2, run ? q : m, run ? a1 - a0 : t, yb - ya, run ? t : a1 - a0, col, kind || "solid"); };
      const legs = gap ? [[s0, gap.at - gap.w / 2], [gap.at + gap.w / 2, s1]] : [[s0, s1]];
      b(s0, s1, 2.45, CEIL, 0.1, PAL.wall);
      for (const l of legs) {
        b(l[0], l[1], 0, 1.0, 0.1, PAL.wain); b(l[0], l[1], 1.0, 1.05, 0.14, look.wood); b(l[0], l[1], 1.05, 2.42, 0.012, 0, "glass"); b(l[0], l[1], 2.4, 2.46, 0.13, look.wood);
        const n = Math.max(1, Math.round((l[1] - l[0]) / 1.0)); for (let i = 0; i <= n; i++) { const a = l[0] + 0.03 + (l[1] - l[0] - 0.06) * i / n; b(a - 0.03, a + 0.03, 1.05, 2.4, 0.1, look.wood); }
        if (run) ctx.solid(l[0], q - 0.06, l[1], q + 0.06); else ctx.solid(q - 0.06, l[0], q + 0.06, l[1]);
      }
      if (gap) { b(gap.at - gap.w / 2 - 0.06, gap.at - gap.w / 2, 0, 2.46, 0.14, look.wood); b(gap.at + gap.w / 2, gap.at + gap.w / 2 + 0.06, 0, 2.46, 0.14, look.wood); b(gap.at - gap.w / 2, gap.at + gap.w / 2, 2.13, 2.42, 0.012, 0, "glass"); b(gap.at - gap.w / 2, gap.at + gap.w / 2, 2.1, 2.15, 0.12, look.wood); }
    };
    const sheet = (cc, x, y, w, h, tint) => { cc.fillStyle = "rgba(0,0,0,.25)"; cc.fillRect(x + 3, y + 3, w, h); cc.fillStyle = tint; cc.fillRect(x, y, w, h); };
    const lines = (cc, x, y, w, n, gap, col) => { cc.fillStyle = col || "#6a6a66"; for (let i = 0; i < n; i++) cc.fillRect(x, y + i * gap, w * (0.6 + 0.4 * rnd(i + x, 4)), 2); };
    const cork = (cc, w, h) => { cc.fillStyle = "#a98452"; cc.fillRect(0, 0, w, h); for (let i = 0; i < 500; i++) { cc.fillStyle = i % 2 ? "rgba(80,50,25,.22)" : "rgba(225,195,145,.25)"; cc.fillRect(rnd(i, 1) * w, rnd(i, 2) * h, 2, 2); } };

    // the ceiling is a grid with tiles in it, not a lid
    if (!few) { for (let x = -15; x <= 15.01; x += 1.2) W(x, CEIL - 0.004, -5, 0.025, 0.012, 29.4, 0xb4b8b2); for (let z = -19.4; z <= 9.41; z += 1.2) W(0, CEIL - 0.006, z, 31.4, 0.012, 0.025, 0xb4b8b2); }

    // ------------------------------------------------ THE LOBBY
    if (CR) {
      CR.seatRow(at(-12.2, 7.15, 0, 1), few ? 4 : 7, look.seat); CR.seatRow(at(-12.2, 6.55, 0, -1), few ? 4 : 7, look.seat);
      CR.seatRow(at(7.3, 9.24, 0, -1), 5, look.seat); CR.seatRow(at(10.9, 9.24, 0, -1), 4, look.seat);
      if (!few) CR.writingDesk(at(-15.32, 5.6, 1, 0), 1.5);
      clock(-3.0, 1.31, 0, 1, 2.9);
    }
    if (OK && OK.vending) OK.vending(function (x, y, z, w, h, d, col, o) { return ctx.box(g, x, y, z, w, h, d, ctx.mat(col)); }, -15.27, FLOOR, 8.7, 1, 0, {});
    ctx.solid(-15.7, 8.18, -14.85, 9.22);
    bin(-15.4, 7.8); bin(3.1, 9.3); bin(10.45, 1.6);
    box(0, FLOOR + 0.008, 8.95, 2.0, 0.016, 1.2, 0x2c2f31);                                // the mat
    box(8.2, FLOOR + 0.004, 4.55, 2.4, 0.008, 0.06, 0xd9b23a);                             // wait behind the line
    board(-12.2, 2.05, 3.515, 2.3, 1.15, 0, 512, 256, 0x5a4a34, (cc, w, h) => {            // the neighbourhood's board, over the bench
      cork(cc, w, h); cc.textAlign = "center";
      sheet(cc, 16, 18, 112, 150, "#f4f2ea"); cc.fillStyle = "#1b2a44"; cc.fillRect(16, 18, 112, 34); cc.fillStyle = "#fff"; cc.font = "bold 15px Arial"; cc.fillText("NIGHT WATCH", 72, 41); lines(cc, 28, 66, 88, 9, 10);
      sheet(cc, 146, 26, 128, 96, "#fbe9a6"); cc.fillStyle = "#1d1b19"; cc.font = "bold 19px Arial"; cc.fillText("LOST CAT", 210, 52); cc.fillStyle = "#55483c"; cc.beginPath(); cc.ellipse(206, 88, 26, 14, 0, 0, 7); cc.fill(); cc.beginPath(); cc.arc(234, 76, 11, 0, 7); cc.fill();
      sheet(cc, 292, 16, 92, 128, "#e9eef4"); cc.fillStyle = "#8c1f1a"; cc.font = "bold 14px Arial"; cc.fillText("STOLEN", 338, 38); cc.fillText("BICYCLES", 338, 54); lines(cc, 302, 68, 72, 7, 10);
      sheet(cc, 400, 22, 96, 118, "#eef2e6"); cc.fillStyle = "#2a5a34"; cc.font = "bold 13px Arial"; cc.fillText("YOUTH", 448, 44); cc.fillText("BOXING", 448, 60); lines(cc, 410, 74, 76, 6, 10);
      sheet(cc, 146, 140, 124, 96, "#f4f2ea"); lines(cc, 156, 154, 104, 8, 10); sheet(cc, 24, 184, 96, 54, "#dfe8f2"); lines(cc, 32, 196, 80, 4, 10); sheet(cc, 296, 160, 180, 78, "#f7f4e8"); cc.fillStyle = "#1b2a44"; cc.font = "bold 16px Arial"; cc.fillText("PERMITS  MON  WED", 386, 184); lines(cc, 308, 196, 156, 4, 10);
    });
    board(14.1, 2.05, -3.885, 2.2, 1.3, 0, 512, 304, 0x3a2e24, (cc, w, h) => {              // the men and women who did not come home
      cc.fillStyle = "#1b2a44"; cc.fillRect(0, 0, w, h); cc.strokeStyle = "#c9a24a"; cc.lineWidth = 4; cc.strokeRect(8, 8, w - 16, h - 16); cc.textAlign = "center"; cc.fillStyle = "#e8d8a0"; cc.font = "bold 28px Georgia"; cc.fillText("END OF WATCH", w / 2, 44);
      const N = ["A. MORENO", "J. KOVAC", "R. TIBBS", "L. ANSARI", "P. DOYLE", "M. OYELA", "S. BRANDT", "T. RUIZ"], SK = ["#c49a78", "#dcb08c", "#7a5640", "#b98d6c", "#e0b896", "#5c4030", "#d8a882", "#a87a58"];
      for (let i = 0; i < 8; i++) { const x = 42 + (i % 4) * 112, y = 62 + Math.floor(i / 4) * 116; cc.fillStyle = "#c9a24a"; cc.fillRect(x - 3, y - 3, 78, 86); cc.fillStyle = "#8a98a4"; cc.fillRect(x, y, 72, 80); cc.fillStyle = "#1c2636"; cc.beginPath(); cc.ellipse(x + 36, y + 80, 30, 24, 0, Math.PI, 0); cc.fill(); cc.fillStyle = SK[i]; cc.beginPath(); cc.ellipse(x + 36, y + 40, 13, 17, 0, 0, 7); cc.fill(); cc.fillStyle = "#16202e"; cc.fillRect(x + 19, y + 20, 34, 9); cc.fillStyle = "#e8d8a0"; cc.font = "11px Arial"; cc.fillText(N[i], x + 36, y + 96); }
    });
    extinguisher(9.88 + 0.22, 2.3, 1, 0);

    // ------------------------------------------------ BOOKING
    {
      // the counter a prisoner is brought to: one leg faces him as he comes from the gate, the other the way to the cells
      const KF = CBZ.storeFixtureKit, dress = { clad: PAL.desk, trim: 0x8a9098, work: 0x2a2d33, kick: 0x16181c, cladKind: "gloss" };
      k.frame(5.75, 0, -1.55, 0); const top = KF.dressCounter(k, 3.4, 0.72, 1.1, 0, dress);
      for (const mx of [-0.55, 0.75]) { k.box(mx, top + 0.02, -0.12, 0.2, 0.02, 0.15, DARK, "metal"); k.box(mx, top + 0.09, -0.1, 0.04, 0.14, 0.03, DARK, "metal"); k.box(mx, top + 0.24, -0.1, 0.5, 0.3, 0.035, DARK, "metal"); k.box(mx, top + 0.24, -0.12, 0.46, 0.26, 0.004, CBZ.screens ? CBZ.screens.pick(mx, 3, "office") : 0x3a5a7a, CBZ.screens ? "screen" : "glow", 0, Math.PI, 0); k.box(mx, top + 0.012, -0.28, 0.42, 0.02, 0.13, 0x2a2d33); }
      k.box(0.1, top + 0.03, 0.12, 0.42, 0.06, 0.3, 0x8a9098, "metal"); k.box(0.1, top + 0.062, 0.12, 0.38, 0.004, 0.26, 0x3a3e46);     // what was in his pockets
      k.box(0.02, top + 0.075, 0.1, 0.1, 0.02, 0.08, 0x4a3224); k.torus(0.2, top + 0.07, 0.14, 0.03, 0.004, 0xd8b84a, "metal", Math.PI / 2, 0, 0); k.box(0.12, top + 0.072, 0.2, 0.07, 0.01, 0.13, 0x16181b, "gloss");
      k.box(1.35, top + 0.01, 0.05, 0.22, 0.012, 0.3, PAPER); k.box(1.35, top + 0.02, 0.05, 0.2, 0.008, 0.28, 0xe8d8a0, "solid", 0, 0.1); k.box(-1.3, top + 0.035, -0.05, 0.2, 0.06, 0.18, DARK, "gloss");
      ctx.solid(4.0, -1.95, 7.5, -1.12, 0, 1.2);
      k.frame(4.35, 0, -2.9, -Math.PI / 2); KF.dressCounter(k, 2.0, 0.72, 1.1, 0, dress);
      k.box(-0.7, top + 0.1, -0.05, 0.3, 0.2, 0.28, 0x2a2d33, "gloss"); k.box(-0.7, top + 0.21, 0.0, 0.18, 0.004, 0.14, 0x58e0a0, "glow");      // a second print scanner
      for (let i = 0; i < 3; i++) k.box(0.45 + i * 0.02, top + 0.02 + i * 0.03, -0.02, 0.32, 0.028, 0.24, [0xd8b870, 0xe8d8a0, 0xc8a860][i], "solid", 0, 0.05 * i);
      ctx.solid(3.98, -3.92, 4.74, -1.9, 0, 1.2);
      officeChair(k, 5.3, -2.55, 0, 0); officeChair(k, 6.6, -2.6, 0.3, 0);
      box(6.95, FLOOR + 0.36, -3.95, 0.5, 0.72, 0.62, 0x7b828a, { solid: true }); for (let i = 0; i < 2; i++) box(6.95, FLOOR + 0.2 + i * 0.34, -3.63, 0.44, 0.3, 0.012, STEEL);   // files, behind them
      for (const e of [-0.75, 0.75]) W(5.75 + e, 3.45, -1.45, 0.02, 0.7, 0.02, STEEL, "metal");
      plate(5.75, 2.92, -1.42, 1.9, 0.4, "#0c1118", "#e8b23a", ["BOOKING"]); plate(5.75, 2.92, -1.47, 1.9, 0.4, "#0c1118", "#e8b23a", ["BOOKING"], Math.PI);
      // his things are locked up across the room, his picture is taken in the bay
      lockerBank(k, -1.24, -6.5, Math.PI / 2, 6); ctx.solid(-1.5, -7.72, -0.98, -5.28);
      plate(-1.47, 2.42, -6.5, 1.7, 0.24, "#0c0f14", "#c8ccd4", ["PRISONER PROPERTY"], Math.PI / 2);
      box(2.6, FLOOR + 0.004, -12.6, 0.9, 0.008, 0.06, 0xd9b23a);
      plate(3.88, 2.3, -12.2, 1.1, 0.24, "#0c0f14", "#c8ccd4", ["STAND ON THE LINE"], -Math.PI / 2);
      extinguisher(4.12, -11.4, 1, 0); bin(-1.2, -8.35); bin(9.6, -4.3);
      // two desks along the cells' wall where the arrest is written up, the board of who is in
      deskCluster(ctx, k, 9.45, -5.3, -Math.PI / 2); deskCluster(ctx, k, 9.45, -7.35, -Math.PI / 2);
      board(9.885, 2.1, -6.3, 1.9, 1.0, -Math.PI / 2, 512, 270, STEEL, (cc, w, h) => {
        cc.fillStyle = "#f6f7f5"; cc.fillRect(0, 0, w, h); cc.fillStyle = "#1b2a44"; cc.font = "bold 24px Arial"; cc.textAlign = "left"; cc.fillText("IN CUSTODY", 18, 34);
        cc.fillStyle = "#9aa0a6"; for (let i = 0; i < 6; i++) cc.fillRect(14, 50 + i * 36, w - 28, 2); for (const x of [90, 300, 400]) cc.fillRect(x, 50, 2, 200);
        cc.fillStyle = "#3a3f46"; cc.font = "bold 15px Arial"; ["CELL", "NAME", "IN", "OUT"].forEach((t, i) => cc.fillText(t, [22, 100, 310, 410][i], 76));
        cc.fillStyle = "#1f3f7a"; cc.font = "italic 20px Georgia"; [["1", "Decker", "02:10", ""], ["2", "", "", ""]].forEach((r, i) => r.forEach((t, j) => cc.fillText(t, [36, 104, 312, 412][j], 112 + i * 36)));
      });
      // guns stay out of the cells: the little lockers by the way in, and what everybody is told
      { const L = at(8.75, -10.9, 0, 1); L.box(0, 0.12, 1.0, 1.0, 0.62, 0.22, 0x55606e); for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) { L.box(-0.375 + i * 0.25, 0.235, 1.03 + j * 0.3, 0.22, 0.26, 0.012, 0x66727f); L.box(-0.3 + i * 0.25, 0.25, 1.14 + j * 0.3, 0.02, 0.05, 0.02, 0xd8b84a); } }
      plate(8.75, 2.05, -10.885, 1.3, 0.34, "#8c1f1a", "#fff4e0", ["NO WEAPONS", "PAST THIS POINT"]);
      board(7.05, 1.95, -10.885, 1.05, 1.3, 0, 320, 396, 0x2a2d31, (cc, w, h) => {
        cc.fillStyle = "#f4f2ea"; cc.fillRect(0, 0, w, h); cc.fillStyle = "#1b2a44"; cc.fillRect(0, 0, w, 62); cc.fillStyle = "#fff"; cc.textAlign = "center"; cc.font = "bold 30px Arial"; cc.fillText("YOUR RIGHTS", w / 2, 42);
        cc.fillStyle = "#22262b"; cc.font = "19px Arial"; ["You may keep silent.", "What you say can be", "used against you.", "You may have a lawyer", "with you.", "If you cannot pay one,", "one is given to you.", "You may make one call."].forEach((t, i) => cc.fillText(t, w / 2, 102 + i * 36));
      });
      if (LP && !few) { // the shift's papers by the detectives' door
        board(-1.485, 1.95, -0.4, 1.5, 1.0, Math.PI / 2, 384, 256, 0x5a4a34, (cc, w, h) => { cork(cc, w, h); for (let i = 0; i < 8; i++) { const x = 14 + (i % 4) * 92, y = 14 + Math.floor(i / 4) * 120; sheet(cc, x, y + (i * 7) % 9, 78, 100, ["#f4f2ea", "#fbe9a6", "#e9eef4", "#f4f2ea"][i % 4]); lines(cc, x + 8, y + 18, 62, 7, 11); } });
      }
      dome(2.2, -7.2, 0); dome(-1.5, 5.4, 0);
    }

    // ------------------------------------------------ THE DETECTIVES
    {
      // the lieutenant sees his room through glass
      glazed(-6.2, -1.95, -1.7, -1.95, { at: -5.5, w: 0.98 }); glazed(-6.2, -1.95, -6.2, 1.1);
      hang("lieutenant", "Lieutenant", -5.5, -1.95, true, 0.96, 2.1, -1, 1, glazedLeaf);
      plate(-4.0, 2.25, -2.0, 1.2, 0.2, "#0c0f14", "#e8d8a0", ["LT. HALLORAN"], Math.PI);
      deskCluster(ctx, k, -3.3, -0.4, Math.PI / 2); sideChair(k, -4.55, -0.75, Math.PI / 2); sideChair(k, -4.55, 0.0, Math.PI / 2);
      if (CR) { if (!few) CR.bookcase(at(-4.7, 1.09, 0, -1), 1.6, 5); CR.fileCab(at(-2.15, 1.09, 0, -1), 0); }
      ctx.solid(-2.4, 0.55, -1.9, 1.1, 0, 1.45); clock(-1.71, -0.6, -1, 0, 2.6);
      // two pairs, face to face
      for (const z of [-5.6, -8.4]) { deskCluster(ctx, k, -5.0, z, -Math.PI / 2); deskCluster(ctx, k, -4.14, z, Math.PI / 2); box(-4.57, FLOOR + 0.98, z, 0.03, 0.42, 1.5, 0x4a5f70); }
      if (LP) { LP.lateralFiles(at(-1.71, -7.0, -1, 0), 2); LP.caseBoard(at(-14.75, 0.9, 1, 0)); }
      if (CR) for (let i = 0; i < 3; i++) { CR.fileCab(at(-1.71, -9.3 - i * 0.48, -1, 0), 0); } ctx.solid(-2.25, -10.55, -1.7, -9.05, 0, 1.45);
      board(-1.715, 1.95, -7.0, 1.7, 0.95, -Math.PI / 2, 512, 288, 0x5a4a34, (cc, w, h) => {      // the case they are all on
        cork(cc, w, h); const F = [[60, 60], [190, 40], [320, 70], [130, 170], [270, 180], [420, 150]];
        cc.strokeStyle = "#b02a22"; cc.lineWidth = 2; for (const e of [[0, 1], [1, 2], [0, 3], [3, 4], [2, 4], [2, 5]]) { cc.beginPath(); cc.moveTo(F[e[0]][0] + 24, F[e[0]][1] + 6); cc.lineTo(F[e[1]][0] + 24, F[e[1]][1] + 6); cc.stroke(); }
        F.forEach((q, i) => { sheet(cc, q[0], q[1], 52, 64, "#f4f2ea"); cc.fillStyle = "#8a948f"; cc.fillRect(q[0] + 5, q[1] + 5, 42, 42); cc.fillStyle = ["#c49a78", "#7a5640", "#dcb08c"][i % 3]; cc.beginPath(); cc.ellipse(q[0] + 26, q[1] + 26, 9, 12, 0, 0, 7); cc.fill(); cc.fillStyle = "#33404c"; cc.fillRect(q[0] + 12, q[1] + 38, 28, 9); });
        sheet(cc, 400, 26, 90, 80, "#fbe9a6"); lines(cc, 410, 42, 70, 5, 12); sheet(cc, 24, 200, 74, 60, "#e9eef4"); lines(cc, 32, 214, 58, 3, 12);
      });
      extinguisher(-1.71, -4.2, -1, 0); bin(-6.3, -4.4); bin(-11.3, -4.9); bin(-7.9, -10.2);
      if (CR) CR.bookcase(at(-15.69, -10.6, 1, 0), 1.7, 11);
      // the morning's table by the west wall, the precinct's streets and the week over it
      k.frame(-11.9, FLOOR, 1.45, 0); k.box(0, 0.72, 0, 2.8, 0.04, 1.1, PAL.desktop, "gloss"); for (const e of [-1, 1]) { k.box(e * 1.05, 0.35, 0, 0.08, 0.7, 0.7, 0x3a3e46, "metal"); k.box(e * 1.05, 0.02, 0, 0.1, 0.04, 0.9, 0x3a3e46, "metal"); }
      k.box(0.2, 0.745, 0, 0.8, 0.004, 0.56, 0xe9e2c8, "solid", 0, 0.15); for (const q of [[-0.9, 0.25, 0.2], [-0.7, -0.3, -0.3], [1.0, 0.2, 0.1], [0.95, -0.28, 0.5]]) { k.box(q[0], 0.75, q[1], 0.22, 0.012, 0.3, q[2] > 0.15 ? 0xd8b870 : PAPER, "solid", 0, q[2]); }
      if (!few) for (const q of [[-0.45, 0.35], [0.7, 0.38], [0.55, -0.4]]) k.cyl(q[0], 0.79, q[1], 0.038, 0.034, 0.1, 0xe8e4d8, "solid", 0, 0, 0, 10);
      ctx.solid(-13.3, 0.9, -10.5, 2.0, 0, 0.9);
      for (const x of [-12.8, -11.9, -11.0]) { sideChair(k, x, 0.55, 0, 0x2a3a4c); sideChair(k, x, 2.35, Math.PI, 0x2a3a4c); }
      const seatAt = at(-11.9, 1.45, 0, 1); for (const r of [-0.9, 0, 0.9]) { seatAt.seat(r, -0.9, 0, 1, "chair", 0.46); seatAt.seat(r, 0.9, 0, -1, "chair", 0.46); }
      board(-13.1, 2.05, 3.285, 2.1, 1.35, Math.PI, 512, 330, 0x3a3e46, (cc, w, h) => {           // the precinct, street by street
        cc.fillStyle = "#e8e4d6"; cc.fillRect(0, 0, w, h); cc.fillStyle = "#a9c6d4"; cc.beginPath(); cc.moveTo(0, h); cc.lineTo(0, 236); cc.bezierCurveTo(120, 210, 200, 300, 330, h); cc.fill(); cc.fillStyle = "#b9cf9f"; cc.fillRect(296, 60, 74, 56); cc.fillRect(70, 150, 44, 34);
        cc.strokeStyle = "#fff"; cc.lineWidth = 5; for (let i = 1; i < 12; i++) { cc.beginPath(); cc.moveTo(i * 44, 0); cc.lineTo(i * 44 + 14, h); cc.stroke(); } for (let i = 1; i < 8; i++) { cc.beginPath(); cc.moveTo(0, i * 42); cc.lineTo(w, i * 42 - 12); cc.stroke(); }
        cc.strokeStyle = "#e0a030"; cc.lineWidth = 8; cc.beginPath(); cc.moveTo(0, 60); cc.lineTo(220, 110); cc.lineTo(w, 90); cc.stroke(); cc.strokeStyle = "#8c1f1a"; cc.lineWidth = 4; cc.setLineDash([12, 7]); cc.strokeRect(44, 30, 360, 226); cc.setLineDash([]);
        for (let i = 0; i < 14; i++) { cc.fillStyle = ["#c0392b", "#2f6fb0", "#e0b020"][i % 3]; cc.beginPath(); cc.arc(60 + rnd(i, 11) * 330, 44 + rnd(i, 12) * 200, 6, 0, 7); cc.fill(); }
        cc.fillStyle = "#f7f4e8"; cc.fillRect(w - 150, h - 56, 140, 46); cc.fillStyle = "#1b2a44"; cc.font = "bold 20px Arial"; cc.textAlign = "center"; cc.fillText("PRECINCT 13", w - 80, h - 27);
      });
      board(-10.5, 2.05, 3.285, 1.8, 1.2, Math.PI, 448, 298, STEEL, (cc, w, h) => {
        cc.fillStyle = "#f6f7f5"; cc.fillRect(0, 0, w, h); cc.fillStyle = "#8c1f1a"; cc.font = "bold 24px Arial"; cc.textAlign = "left"; cc.fillText("OPEN CASES", 16, 34); cc.fillStyle = "#1f3f7a"; cc.font = "italic 19px Georgia";
        ["Reyes    E-3312, docks", "Voss     2 burglaries, 9th", "Mercer   court Thursday", "Pye      car park, plates"].forEach((t, i) => cc.fillText(t, 20, 78 + i * 34)); cc.strokeStyle = "#8c1f1a"; cc.lineWidth = 3; cc.beginPath(); cc.ellipse(120, 72, 112, 18, -0.03, 0, 7); cc.stroke(); lines(cc, 20, 226, 300, 4, 15, "#2f7a46");
      });
      plate(-5.4, 2.95, -11.9, 2.0, 0.34, "#0c1118", "#e8b23a", ["PROPERTY AND EVIDENCE"]); for (const e of [-0.8, 0.8]) W(-5.4 + e, 3.47, -11.92, 0.02, 0.66, 0.02, STEEL, "metal");
      dome(-6.2, -12.0, -2.4);
    }

    // ------------------------------------------------ THE INTERVIEW ROOM, and the one it is recorded in
    {
      const pad = (x, z, fx) => { for (let j = 0; j < 2; j++) W(x, 1.62 + j * 0.86, z, fx ? 0.05 : 1.1, 0.8, fx ? 1.1 : 0.05, j ? 0x7c8790 : 0x66717b); };
      for (let i = 0; i < 5; i++) pad(7.2 + i * 1.2, -17.47, 0); for (let i = 0; i < 3; i++) pad(13.42, -14.0 - i * 1.2, 1);
      k.frame(11.45, FLOOR, -15.1, 0); k.box(0, 0.69, 0, 0.26, 0.07, 0.18, DARK, "gloss"); k.box(-0.06, 0.728, 0, 0.1, 0.004, 0.08, 0x3a4a5a, "glow"); k.box(0.09, 0.73, 0.02, 0.02, 0.01, 0.02, 0xd23b2a, "glow");        // the recorder is running
      k.box(-0.95, 0.665, 0.22, 0.24, 0.012, 0.31, 0xd8b870, "solid", 0, 0.2); k.box(-0.95, 0.675, 0.22, 0.2, 0.006, 0.28, PAPER, "solid", 0, 0.14);
      W(11, CEIL - 0.5, -15, 1.3, 0.07, 0.3, 0x2a2d31); W(11, CEIL - 0.54, -15, 1.2, 0.012, 0.22, 0xfff2d8, "glow"); for (const e of [-0.55, 0.55]) W(11 + e, CEIL - 0.24, -15, 0.012, 0.48, 0.012, STEEL, "metal");       // the lamp over the table
      sideChair(k, 7.0, -16.9, 0.6); bin(6.6, -11.45); clock(13.44, -13.45, -1, 0, 2.5); dome(7.2, -16.6, -2.4);
      deskCluster(ctx, k, 15.22, -14.3, -Math.PI / 2);
      if (OK && OK.serverRack && !few) { OK.serverRack(function (x, y, z, w, h, d, col) { W(x, y, z, w, h, d, col); return true; }, 14.7, FLOOR, -16.85, 0, 1, {}); ctx.solid(14.35, -17.4, 15.05, -16.3); }
      if (CR && !few) CR.shelving(at(15.1, -11.11, 0, -1), 1.1, "evidence", 9);
      plate(13.44, 2.45, -12.4, 0.9, 0.2, "#0c0f14", "#c8ccd4", ["RECORDING"], -Math.PI / 2);
    }

    // ------------------------------------------------ THE CELLS' CORRIDOR
    plate(11.88, 3.67, -5.1, 0.34, 0.2, "#e8e4d4", "#16181b", ["1"], -Math.PI / 2); plate(11.88, 3.67, -9.2, 0.34, 0.2, "#e8e4d4", "#16181b", ["2"], -Math.PI / 2);
    box(11.55, FLOOR + 0.004, -7.5, 0.06, 0.008, 6.8, 0xd9b23a);
    { const L = at(11, -4.11, 0, -1); L.box(0, 0.05, 1.15, 0.24, 0.36, 0.1, 0x3a3e46); L.box(-0.05, 0.12, 1.17, 0.06, 0.24, 0.05, DARK); L.box(0.05, 0.105, 1.3, 0.09, 0.12, 0.01, STEEL); plate(11, 1.85, -4.12, 0.7, 0.18, "#0c0f14", "#c8ccd4", ["ONE CALL"], Math.PI); }
    dome(11, -7.5, 0);

    // ------------------------------------------------ THE BACK: the men's lockers, the armory, the stores
    lockerBank(k, -0.4, -14.55, Math.PI, few ? 6 : 10); ctx.solid(-2.4, -14.8, 1.6, -14.3); slatBench(k, 0.6, -15.75, Math.PI, 2.4); ctx.solid(-0.6, -16.05, 1.8, -15.45, 0, 0.5);
    extinguisher(2.35, -19.69, 0, 1); lockerBank(k, 4.35, -14.55, Math.PI, 4); ctx.solid(3.55, -14.8, 5.15, -14.3);
    if (CR) { if (!few) { CR.shelving(at(-9.6, -19.69, 0, 1), 2.6, "evidence", 21); CR.shelving(at(-13.2, -19.69, 0, 1), 2.6, "evidence", 33); } CR.shelving(at(15.69, -18.65, -1, 0), 1.5, "evidence", 41); }
    plate(5.88, 2.42, -18.65, 0.9, 0.24, "#8c1f1a", "#fff4e0", ["ARMORY"], -Math.PI / 2);
    if (LP) { LP.gunRack(at(9.2, -19.69, 0, 1), few ? 1.6 : 3.2, LP.COL); if (!few) LP.gunRack(at(12.9, -19.69, 0, 1), 2.6, LP.COL); }
    lockerBank(k, 10.6, -17.94, Math.PI, few ? 4 : 8); ctx.solid(9.0, -18.2, 12.2, -17.7);
    k.frame(0, 0, 0, 0);
  }
  function cageWall(ctx, k, linkPanel, x, z, w, d) {
    const along = w > d, len = Math.max(w || 0, d || 0);
    const x0 = along ? x - len / 2 : x, x1 = along ? x + len / 2 : x;
    const z0 = along ? z : z - len / 2, z1 = along ? z : z + len / 2;
    linkPanel(x0, z0, x1, z1, 0.12, 3.4);
    if (k) {
      k.frame(x, 0, z, along ? 0 : Math.PI / 2);
      k.cyl(0, 3.45, 0, 0.022, 0.022, len, 0x7a838e, "metal", 0, 0, Math.PI / 2, 8);   // top rail
      k.cyl(0, 0.1, 0, 0.022, 0.022, len, 0x7a838e, "metal", 0, 0, Math.PI / 2, 8);    // bottom rail
      const n = Math.max(1, Math.round(len / 1.5));
      for (let i = 0; i <= n; i++) {
        const t = -len / 2 + i * len / n;
        k.cyl(t, 1.75, 0, 0.03, 0.03, 3.5, 0x6a737e, "metal", 0, 0, 0, 8);             // posts
        k.cyl(t, 0.02, 0, 0.06, 0.06, 0.04, 0x5a5e66, "metal", 0, 0, 0, 8);
      }
    }
    ctx.solid(x - (w || 0.34) / 2, z - (d || 0.34) / 2, x + (w || 0.34) / 2, z + (d || 0.34) / 2);
  }
  function barRun(ctx, k, x, z0, x1, z1) {
    const cz = (z0 + z1) / 2, len = Math.abs(z1 - z0);
    if (k) {
      k.frame(x, 0, cz, Math.PI / 2);
      k.box(0, 0.08, 0, len, 0.1, 0.08, PAL.bars, "metal");                             // floor channel
      for (const y of [1.1, 2.4]) k.box(0, y, 0, len, 0.06, 0.012, PAL.bars, "metal");  // flat cross-straps
      k.box(0, 3.5, 0, len, 0.12, 0.12, PAL.bars, "metal");                             // head channel
      const n = Math.max(2, Math.round(len / 0.13));
      for (let i = 0; i <= n; i++) k.cyl(-len / 2 + i * len / n, 1.8, 0, 0.018, 0.018, 3.4, 0x4a525e, "metal", 0, 0, 0, 8);
    }
    ctx.solid(x - 0.2, Math.min(z0, z1), x + 0.2, Math.max(z0, z1));
  }
  /* A CELL'S FRONT: fixed bars either side of a door's width, the head
     channel and the wall over it up to the ceiling, the door's track, and the
     DOOR: a barred leaf hung on the corridor side that slides along the bars.
     Returns { group, col, zShut, zOpen } (the collider is the doorway's). */
  function cellFront(ctx, g, k, W, x, z0, z1, doorZ, open) {
    const dA = doorZ - 0.52, dB = doorZ + 0.52;
    if (dA - z0 > 0.2) barRun(ctx, k, x, z0, x, dA);
    if (z1 - dB > 0.2) barRun(ctx, k, x, dB, x, z1);
    W(x, 3.5, doorZ, 0.12, 0.12, 1.04, PAL.bars, "metal");                          // head over the doorway
    W(x, (3.56 + CEIL) / 2, (z0 + z1) / 2, PT, CEIL - 3.56, z1 - z0, PAL.wall);     // the wall over the bars
    W(x - 0.11, 3.34, (z0 + z1) / 2, 0.05, 0.07, z1 - z0 - 0.1, 0x3a424e, "metal"); // the track
    W(x - 0.11, 0.02, (z0 + z1) / 2, 0.05, 0.03, z1 - z0 - 0.1, 0x3a424e, "metal"); // the floor guide
    for (const zz of [dA, dB]) W(x, 1.75, zz, 0.07, 3.44, 0.07, PAL.bars, "metal"); // the door posts
    const door = new THREE.Group();
    door.userData.mover = true;                                                      // it slides (core/staticfreeze.js)
    const K = CBZ.storeFixtureKit, kd = K ? stationKit() : null;
    if (kd) {
      kd.frame(0, 0, 0, 0);
      for (const e of [-0.5, 0.5]) kd.box(0, 1.7, e, 0.05, 3.24, 0.05, 0x4a525e, "metal");          // stiles
      for (const y of [0.1, 1.1, 2.4, 3.3]) kd.box(0, y, 0, 0.05, 0.06, 1.04, 0x4a525e, "metal");   // rails
      for (let i = 1; i < 8; i++) kd.cyl(0, 1.7, -0.5 + i * 0.125, 0.018, 0.018, 3.2, 0x4a525e, "metal", 0, 0, 0, 8);
      kd.box(-0.02, 1.1, 0.44, 0.09, 0.26, 0.16, 0x2a2d33, "metal");                                // the lock box
      kd.cyl(-0.07, 1.1, 0.44, 0.022, 0.022, 0.02, 0xb0b6c0, "metal", 0, 0, Math.PI / 2, 10);       // its keyway
      for (const e of [-0.38, 0.38]) { kd.box(0, 3.38, e, 0.04, 0.12, 0.06, 0x3a424e, "metal"); kd.cyl(0, 3.42, e, 0.035, 0.035, 0.03, 0x8a9098, "metal", 0, 0, Math.PI / 2, 10); }   // hangers + rollers
      kd.build(door);
    } else ctx.box(door, 0, 1.7, 0, 0.05, 3.3, 1.04, ctx.mat(PAL.bars));
    const zShut = doorZ, zOpen = doorZ - 1.07;
    door.position.set(x - 0.11, 0, open ? zOpen : zShut); g.add(door);
    const col = open ? null : ctx.solid(x - 0.2, dA, x + 0.1, dB);
    return { group: door, col: col, zShut: zShut, zOpen: zOpen, shut: !open };
  }
  // the stainless combination unit a cell has: a bowl on a pedestal, the basin
  // on the cabinet behind it, two push buttons. Front to local +Z.
  function cellToilet(k, x, z, yaw) {
    const SS = 0xb4b9be;
    k.frame(x, 0, z, yaw);
    k.box(0, 0.5, -0.12, 0.46, 1.0, 0.24, SS, "metal");                             // the cabinet on the wall
    k.box(0, 1.01, -0.1, 0.5, 0.03, 0.3, 0xc4c9ce, "metal");                        // its top
    k.cyl(0, 1.0, -0.08, 0.13, 0.09, 0.07, 0x8f959b, "metal", 0, 0, 0, 14);         // the basin
    for (const e of [-0.15, 0.15]) k.cyl(e, 0.86, 0.005, 0.022, 0.022, 0.02, 0x7a8087, "metal", Math.PI / 2, 0, 0, 10);
    k.cyl(0, 0.2, 0.2, 0.15, 0.11, 0.4, SS, "metal", 0, 0, 0, 14);                  // the pedestal
    k.cyl(0, 0.42, 0.2, 0.2, 0.16, 0.06, 0xc4c9ce, "metal", 0, 0, 0, 16);           // the bowl's rim
    k.cyl(0, 0.452, 0.2, 0.14, 0.14, 0.006, 0x4a5058, "metal", 0, 0, 0, 16);        // the water
  }
  // steel shelving loaded with evidence: bankers boxes with a lid, a label and
  // a strip of red tape, and stacks of sealed bags. Front to local +Z.
  function evidenceRack(k, x, z, yaw, len, seed) {
    k.frame(x, 0, z, yaw);
    const D = 0.5, H = 2.2, n = 5;
    for (const e of [-1, 1]) for (const f of [-1, 1]) k.box(e * (len / 2 - 0.02), H / 2, f * (D / 2 - 0.02), 0.04, H, 0.04, 0x5a5e66, "metal");
    for (let i = 0; i < n; i++) k.box(0, 0.12 + i * 0.5, 0, len, 0.03, D, 0x6a6e76, "metal");
    let sd = (seed >>> 0) || 1;
    const rnd = function () { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; };
    for (let i = 0; i < n - 1; i++) {
      const y0 = 0.135 + i * 0.5;
      let u = -len / 2 + 0.08;
      while (u < len / 2 - 0.44) {
        const r = rnd();
        if (r < 0.7) {
          const c = r < 0.35 ? 0xb58a5a : 0xa57a4c;
          k.box(u + 0.19, y0 + 0.13, 0.02, 0.38, 0.26, 0.4, c);
          k.box(u + 0.19, y0 + 0.272, 0.02, 0.4, 0.05, 0.42, 0x9c7446);              // lid
          k.box(u + 0.14, y0 + 0.13, 0.222, 0.2, 0.09, 0.004, 0xf2eedc);            // label
          k.box(u + 0.19, y0 + 0.215, 0.222, 0.09, 0.025, 0.006, 0x3a2e24);         // hand hole
          k.box(u + 0.3, y0 + 0.06, 0.222, 0.1, 0.03, 0.004, 0xc8402f);             // evidence tape
          u += 0.43;
        } else if (r < 0.88) {
          for (let q = 0; q < 3; q++) k.box(u + 0.17, y0 + 0.018 + q * 0.034, 0.03 + (q & 1) * 0.02, 0.3, 0.03, 0.36, q & 1 ? 0xd8d2bc : 0xcfc8ae);
          k.box(u + 0.17, y0 + 0.104, 0.1, 0.16, 0.004, 0.08, 0xc8402f);
          u += 0.38;
        } else u += 0.3;
      }
    }
  }
  // a four-drawer lateral file, 0.9 wide; front to local +Z
  function fileCabinet(k, x, z, yaw, col) {
    k.frame(x, 0, z, yaw);
    k.box(0, 0.68, 0, 0.9, 1.3, 0.45, col || 0x7b828a, "gloss");
    k.box(0, 0.02, 0, 0.86, 0.04, 0.41, 0x1c1e22);
    for (let i = 0; i < 4; i++) {
      const y = 0.2 + i * 0.315;
      k.box(0, y, 0.228, 0.86, 0.29, 0.012, 0x8b9299, "gloss");
      k.box(0, y + 0.07, 0.24, 0.3, 0.02, 0.02, 0xb9bec4, "metal");
      k.box(-0.3, y + 0.07, 0.236, 0.1, 0.05, 0.004, 0xf2eedc);
    }
  }
  // a bank of n steel lockers on a plinth, sloped tops, louvres, handles, number plates
  function lockerBank(k, x, z, yaw, n) {
    k.frame(x, 0, z, yaw);
    const Wd = 0.4, L = n * Wd, BODY = 0x55606e, DOOR = 0x66727f;
    k.box(0, 0.05, 0, L, 0.1, 0.42, 0x1c1e22);
    k.box(0, 1.0, 0, L, 1.8, 0.45, BODY, "gloss");
    k.box(0, 1.97, -0.03, L, 0.03, 0.5, BODY, "gloss", 0.32);                       // the sloped top
    for (let i = 0; i < n; i++) {
      const u = -L / 2 + (i + 0.5) * Wd;
      k.box(u, 1.0, 0.228, Wd - 0.03, 1.74, 0.01, DOOR, "gloss");
      for (let q = 0; q < 4; q++) k.box(u, 1.62 + q * 0.04, 0.235, Wd - 0.14, 0.012, 0.004, 0x2a2f37);   // louvres
      k.box(u + 0.13, 1.05, 0.245, 0.025, 0.12, 0.025, 0xb9bec4, "metal");          // handle
      k.box(u + 0.13, 0.95, 0.24, 0.04, 0.05, 0.012, 0x8a9098, "metal");            // the hasp
      k.box(u, 1.5, 0.235, 0.09, 0.04, 0.004, 0xe8e4d4);                            // number plate
    }
  }
  // a public bench: oak slats on three iron frames, arms at the ends; front to local +Z
  function slatBench(k, x, z, yaw, len) {
    k.frame(x, 0, z, yaw);
    const IRON = 0x24272c, OAK = 0x8a6238;
    for (const e of [-1, 0, 1]) {
      const u = e * (len / 2 - 0.08);
      for (const zz of [0.2, -0.2]) k.box(u, 0.21, zz, 0.05, 0.42, 0.05, IRON, "metal");
      k.box(u, 0.41, 0, 0.05, 0.04, 0.46, IRON, "metal");
      k.box(u, 0.68, -0.245, 0.05, 0.52, 0.04, IRON, "metal", -0.16);
      if (e) { k.box(u, 0.63, 0.02, 0.05, 0.035, 0.42, IRON, "metal"); k.box(u, 0.53, 0.21, 0.05, 0.2, 0.04, IRON, "metal"); }
    }
    for (let i = 0; i < 4; i++) k.box(0, 0.445, -0.165 + i * 0.115, len, 0.03, 0.1, OAK, "gloss");
    for (let i = 0; i < 3; i++) k.box(0, 0.6 + i * 0.13, -0.232 - i * 0.021, len, 0.1, 0.025, OAK, "gloss", -0.16);
  }
  function penFence(ctx, k, linkPanel, x, z, w, d) {
    const along = w > d, len = Math.max(w, d);
    const x0 = along ? x - len / 2 : x, x1 = along ? x + len / 2 : x;
    const z0 = along ? z : z - len / 2, z1 = along ? z : z + len / 2;
    linkPanel(x0, z0, x1, z1, 0.05, 1.5);
    if (k) {
      k.frame(x, 0, z, along ? 0 : Math.PI / 2);
      k.cyl(0, 1.52, 0, 0.02, 0.02, len, 0x8a9098, "metal", 0, 0, Math.PI / 2, 8);
      const n = Math.max(1, Math.round(len / 1.4));
      for (let i = 0; i <= n; i++) k.cyl(-len / 2 + i * len / n, 0.78, 0, 0.025, 0.025, 1.56, 0x7a838e, "metal", 0, 0, 0, 8);
    }
    ctx.solid(x - w / 2, z - d / 2, x + w / 2, z + d / 2);
  }
  // the getaway: a tired mid-size sedan facing -x (nose at x - 2.1), 4.2 m long
  // REX — a chunky voxel quadruped (a PROP with a mechanic: the smell check),
  // animated via ctx.anim. Built from ctx.box so the package stays self-contained.
  function buildRex(ctx, g, x, z) {
    // THE ONE DOG BODY (city/dogmodel.js): a shepherd in the kennel, lying
    // watchful; on the steak it is up, nose down, tail going.
    if (CBZ.dogModel) {
      const rig = CBZ.dogModel.build("shepherd", 13);
      rig.group.position.set(x, 0, z);
      rig.group.rotation.y = -Math.PI / 2;            // nose toward the alley gate (+z)
      g.add(rig.group);
      CBZ.dogModel.collar(rig, 0x1b1a19);
      V.rex = { group: rig.group, tail: null, base: rig.group.rotation.y, rig: rig };
      const ctl = { x: x, z: z, y: 0, heading: Math.PI / 2, posture: "lie", alert: 0.5, aggr: 0, fear: 0, happy: 0, sniff: 0, lookYaw: 0, lookPitch: 0 };
      ctx.anim(function (dt, tt) {
        const eating = S && S.t < S.dogEatUntil;
        ctl.posture = eating ? "stand" : "lie";
        ctl.sniff = eating ? 1 : 0; ctl.happy = eating ? 0.8 : 0; ctl.alert = eating ? 0 : 0.5;
        ctl.lookYaw = eating ? 0 : Math.sin(tt * 0.35) * 0.5;
        CBZ.dogModel.animate(rig, dt || 0.016, ctl);
      });
      return;
    }
    const body = new THREE.Group(); body.position.set(x, 0, z); g.add(body);
    const m = ctx.mat(PAL.dog), mD = ctx.mat(0x3a2c1e);
    ctx.box(body, 0, 0.7, 0, 1.3, 0.6, 0.6, m);        // torso
    ctx.box(body, 0.75, 0.85, 0, 0.6, 0.55, 0.55, m);  // head/neck
    ctx.box(body, 1.05, 0.9, 0, 0.4, 0.4, 0.45, m);    // snout
    ctx.box(body, 0.95, 1.18, 0.18, 0.16, 0.24, 0.12, mD); // ear
    ctx.box(body, 0.95, 1.18, -0.18, 0.16, 0.24, 0.12, mD);
    for (const lx of [-0.5, 0.5]) for (const lz of [-0.22, 0.22]) ctx.box(body, lx, 0.28, lz, 0.22, 0.56, 0.22, mD); // legs
    const tail = ctx.box(body, -0.75, 0.85, 0, 0.5, 0.16, 0.16, m);
    V.rex = { group: body, tail: tail, base: 0 };
    ctx.anim(function (dt, tt) {
      const eating = S && S.t < S.dogEatUntil;
      body.rotation.y = V.rex.base + (eating ? Math.sin(tt * 6) * 0.12 : Math.sin(tt * 1.1) * 0.05);
      if (tail) tail.rotation.y = Math.sin(tt * (eating ? 9 : 3)) * 0.5;
    });
  }
  function signPanel(ctx, g, x, y, z, w, h, bg, fg, lines, size, ry, hh) {
    const tex = ctx.canvasTex(256, 128, (cc, cw, ch) => {
      cc.fillStyle = bg; cc.fillRect(0, 0, cw, ch);
      cc.fillStyle = fg; cc.textAlign = "center"; cc.textBaseline = "middle";
      cc.font = "bold " + (size || 30) + "px Arial";
      const lh = (size || 30) * 1.2, y0 = ch / 2 - (lines.length - 1) * lh / 2;
      lines.forEach((L, i) => cc.fillText(L, cw / 2, y0 + i * lh));
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(hh ? h : w, hh ? w : h), new THREE.MeshBasicMaterial({ map: tex }));
    mesh.position.set(x, y, z); if (ry) mesh.rotation.y = ry; g.add(mesh);
    return mesh;
  }

  // The heist is READ off this board — who is at the cage, who is away at
  // coffee — so at 512x320 it gets the layout that read demands: a header band
  // carrying the shift clock, then one striped row per post with the post on
  // the left and the name (green = manned, red = a hole you can walk through)
  // on the right. Event-driven: the update loop redraws it on a shift phase
  // change, never per frame.
  function drawRoster(t) {
    if (!V || !V.rosterCanvas) return;
    const r = rosterAt(t, S && S.lawyered);
    const cc = V.roster ? V.roster.cc : V.rosterCanvas.getContext("2d");
    const w = V.rosterCanvas.width, h = V.rosterCanvas.height;
    cc.textBaseline = "alphabetic";
    cc.fillStyle = "#0c1118"; cc.fillRect(0, 0, w, h);
    cc.fillStyle = "#141c27"; cc.fillRect(0, 0, w, 74);                        // header band
    cc.fillStyle = "#e8b23a"; cc.fillRect(0, 74, w, 3);
    cc.strokeStyle = "#e8b23a"; cc.lineWidth = 4; cc.strokeRect(6, 6, w - 12, h - 12);
    cc.fillStyle = "#e8b23a"; cc.font = "bold 34px Arial"; cc.textAlign = "left";
    cc.fillText("DUTY ROSTER", 24, 46);
    cc.font = "bold 19px Arial"; cc.fillStyle = "#9fb2c4"; cc.textAlign = "right";
    cc.fillText("SHIFT CHANGE " + fmtT(SHIFT_LEN - t), w - 24, 46);
    const rows = [["CAGE", r.cage, "AT COFFEE"], ["FRONT DESK", r.frontDesk], ["BAIL", r.bail, "WINDOW SHUT"],
      ["BULLPEN", r.bullpenDesk, "OUT"], ["INTERROGATION", r.interrogation, "EMPTY"], ["LOBBY", r.lobby], ["K-9", r.k9]];
    const top = 92, rh = 31;
    rows.forEach((row, i) => {
      const y = top + i * rh;
      if (i % 2 === 0) { cc.fillStyle = "rgba(255,255,255,.035)"; cc.fillRect(14, y - 20, w - 28, rh - 4); }
      cc.textAlign = "left"; cc.fillStyle = "#8fa0b2"; cc.font = "bold 17px Arial";
      cc.fillText(row[0], 26, y);
      cc.textAlign = "right"; cc.fillStyle = row[1] ? "#7fe8a8" : "#e88a7a"; cc.font = "20px Arial";
      cc.fillText(row[1] || row[2] || "", w - 26, y, w * 0.55);
    });
    if (V.roster) V.roster.paint(); else if (V.rosterTex) V.rosterTex.needsUpdate = true;
  }
  // nameplate at the cage — the tell: PYE (rookie, escort badge OK) vs
  // SGT. MERCER (veteran, real star only). READ IT before you sign out.
  function drawPlate(clerk) {
    if (!V || !V.plateCanvas) return;
    const cc = V.plate ? V.plate.cc : V.plateCanvas.getContext("2d");
    const w = V.plateCanvas.width, h = V.plateCanvas.height;
    cc.clearRect(0, 0, w, h); cc.fillStyle = "#12161d"; cc.fillRect(0, 0, w, h);
    cc.strokeStyle = "#84765a"; cc.lineWidth = 8; cc.strokeRect(6, 6, w - 12, h - 12);
    cc.fillStyle = "rgba(232,178,58,.55)"; cc.fillRect(18, h - 30, w - 36, 3);   // engraved rule
    cc.textAlign = "center"; cc.textBaseline = "middle";
    if (clerk === "MERCER") { cc.fillStyle = "#e8b23a"; cc.font = "bold 58px Arial"; cc.fillText("SGT. MERCER", w / 2, h / 2 - 16, w - 44);
      cc.fillStyle = "#9fb2c4"; cc.font = "24px Arial"; cc.fillText("EVIDENCE, 22 YEARS", w / 2, h / 2 + 38); }
    else if (clerk === "PYE") { cc.fillStyle = "#cdd8e2"; cc.font = "bold 58px Arial"; cc.fillText("OFC. PYE", w / 2, h / 2 - 16, w - 44);
      cc.fillStyle = "#9fb2c4"; cc.font = "24px Arial"; cc.fillText("EVIDENCE, PROBATIONARY", w / 2, h / 2 + 38); }
    else { cc.fillStyle = "#6d7f91"; cc.font = "bold 44px Arial"; cc.fillText("POST EMPTY", w / 2, h / 2); }
    if (V.plate) V.plate.paint(); else if (V.plateTex) V.plateTex.needsUpdate = true;
  }

  /* ==========================================================
     5. CAST — real peds via ctx.npc.  THE COP-FLAG DECISION lives here:
        catalog fits WITHOUT a cop flag (CAT.precinct / CAT.detective), post:"pinned" → kind:"staff". Never
        kind:"cop", never the cop:true "police" catalog fit. See header.
     ========================================================== */
  // POSTS (venue-LOCAL: x, z, facing; facing 0 looks at +z, the street door).
  // Whoever works a counter stands BEHIND it and faces the public. (The
  // sergeant and the bail clerk stood on the public side with their backs to
  // you, the cage clerk stood in front of his own nameplate, and two of the
  // three people "at their desks" sat on nothing inside the one desk.)
  const POSTS = {
    KOWALCZYK: [-6, 2.1, 0], BRISCO: [4, 6.2, Math.PI], DASILVA: [8.2, 2.4, 0],
    PYE_DESK: [-13.6, -7.4, -Math.PI / 2], MERCER_DESK: [-9, -8.65, Math.PI], REYES_DESK: [-10, -5.25, Math.PI],
    VOSS_DESK: [-12.6, -8.65, Math.PI], CAGE: [-4.2, -12.6, -Math.PI / 2], RECORDS: [-12.6, -11.1, Math.PI],
    INTERROGATION: [11, -13.7, Math.PI], WANTED: [14.6, 0.6, Math.PI / 2], COFFEE: [-13, -1.2, -Math.PI / 2],
  };
  const SEAT = { REYES: "REYES_DESK", VOSS: "VOSS_DESK", MERCER: "MERCER_DESK" };   // who sits, and at which post
  // THE AISLES. Nobody walks through a desk: systems/bodymove.js nets every
  // body that crosses a collider, so a straight line between two posts left
  // the walker pinned against the first desk on it (and then popped him 6 m).
  // The room is a handful of clear points and the strides between them; a man
  // changing post takes the shortest way along them (lane()).
  // (D1 is the detectives' door, D2 the booking room just outside it, BW the
  // bail booth's door, L2 the cell corridor, L3 inside the interrogation door.)
  const NODE = { H1: [-7.2, -3.0], HW: [-11.8, -3.2], A1: [-12.5, -7.5], A2: [-10.8, -7.5], A3: [-9, -7.5], H3: [-7.2, -7.5],
    H2: [-7.0, -11.0], C1: [-4.2, -11.3], R1: [-10.8, -11.0], D1: [-1.6, -3.0], D2: [0.2, -3.0], BW: [5.4, 2.0],
    L1: [8.5, -9.5], L2: [11, -9.5], L3: [11, -12.2], B1: [11.4, 5.0] };
  const EDGE = ["COFFEE-HW", "HW-H1", "HW-REYES_DESK", "HW-A1", "A1-A2", "A2-A3", "A3-H3", "H3-H1", "H3-H2", "H2-C1", "C1-CAGE",
    "A1-PYE_DESK", "A1-VOSS_DESK", "A3-MERCER_DESK", "A2-R1", "R1-RECORDS", "R1-H2", "H1-D1", "D1-D2", "D2-BW", "BW-DASILVA",
    "D2-L1", "L1-L2", "L2-L3", "L3-INTERROGATION", "BRISCO-B1", "B1-WANTED"];
  function spot(k) { return NODE[k] || POSTS[k]; }
  let _adj = null;
  function adj() {
    if (_adj) return _adj;
    _adj = {};
    for (const e of EDGE) { const ab = e.split("-"); (_adj[ab[0]] || (_adj[ab[0]] = [])).push(ab[1]); (_adj[ab[1]] || (_adj[ab[1]] = [])).push(ab[0]); }
    return _adj;
  }
  // the points to walk, in order, from one place to another (the first excluded)
  function lane(from, to) {
    if (from === to) return [];
    const A = adj(), dist = {}, prev = {}, open = [from];
    dist[from] = 0;
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[bi]]) bi = i;
      const u = open.splice(bi, 1)[0];
      if (u === to) break;
      const pu = spot(u);
      for (const v of (A[u] || [])) {
        const pv = spot(v), d = dist[u] + Math.hypot(pu[0] - pv[0], pu[1] - pv[1]);
        if (dist[v] == null || d < dist[v]) { dist[v] = d; prev[v] = u; if (open.indexOf(v) < 0) open.push(v); }
      }
    }
    if (prev[to] == null) return [to];            // no aisle between them: straight there
    const out = [];
    for (let k = to; k !== from; k = prev[k]) out.unshift(k);
    return out;
  }
  // the boy: the bench in holding, the far chair in the box, the lobby floor
  const HOLD = [15.36, -6, -Math.PI / 2], BOX = [11, -15.75, 0], LOBBY = [2.5, 3.0];
  // the getaway: where the beater waits and where its driver leans
  const CAR = [10, 14], TINO = [8.9, 12.25, -Math.PI / 2];
  const PODIUM = [14, 7.2];          // the visitor lectern, by the street door
  const WALK = 2.2;                  // m/s, anybody on their feet in here

  function queueStaff() {
    const at = (k) => POSTS[k].slice(0, 2), chair = { cushion: 0.51 };
    // uniformed officers — city/outfits.js CAT.precinct: the patrol uniform and duty belt, NO cop flag.
    qNPC("KOWALCZYK", { role: "sergeant", name: "Sgt. Kowalczyk", outfit: "precinct", skin: 0xdca87e,
      at: at("KOWALCZYK"), face: POSTS.KOWALCZYK[2], post: "pinned", pose: "stand",
      dialogue: ["Visiting hours. Sit or don't.", "Name? Take a number.", "Third double this week. Don't test me."], sayColor: "#dfe7ff" });
    qNPC("BRISCO", { role: "officer", name: "Ofc. Brisco", outfit: "precinct", skin: 0x9a6a48,
      at: at("BRISCO"), face: POSTS.BRISCO[2], post: "pinned", pose: "stand",
      dialogue: ["Move it along, friend.", "That your face on the board?", "Coffee machine ate my dollar again."] });
    qNPC("DASILVA", { role: "clerk", name: "Clerk da Silva", outfit: 0x5a6478, skin: 0xd8a882,
      at: at("DASILVA"), face: POSTS.DASILVA[2], post: "pinned", pose: "stand",
      dialogue: ["Cash only.", "No hoods at my window, sir.", "Next."] });
    qNPC("PYE", { role: "clerk", name: "Ofc. Pye", outfit: "precinct", skin: 0xe8c098,
      at: at("CAGE"), face: POSTS.CAGE[2], post: "pinned", pose: "stand",
      dialogue: ["Rookie on the cage. Lucky me.", "Pal, I just work here.", "Six months in. Still get lost down here."] });
    qNPC("MERCER", { role: "sergeant", name: "Sgt. Mercer", outfit: "precinct", skin: 0xba8a66,
      at: at("MERCER_DESK"), face: POSTS.MERCER_DESK[2], post: "pinned", pose: "sit", seatRef: chair,
      dialogue: ["Twenty-two years. I know a real star from a laminate.", "Son, I've seen every trick twice.", "Eighteen months to my pension."] });
    // detectives — CAT.detective: shirt and tie, shield on the belt (still kind:"staff", not cops).
    qNPC("REYES", { role: "detective", name: "Det. Reyes", outfit: "detective", skin: 0xc08a5e,
      at: at("REYES_DESK"), face: POSTS.REYES_DESK[2], post: "pinned", pose: "sit", seatRef: chair,
      dialogue: ["That desk bites. Walk on.", "Case files are need-to-know."] });
    qNPC("VOSS", { role: "detective", name: "Det. Voss", outfit: "detective", skin: 0xe0b090,
      at: at("VOSS_DESK"), face: POSTS.VOSS_DESK[2], post: "pinned", pose: "sit", seatRef: chair,
      dialogue: ["Your boy in there won't stop talking. Good.", "Every word's another charge."] });
    // LOU the bondsman — loud shirt, a civilian fixer (never a cop).
    qNPC("LOU", { role: "bondsman", name: "Lou", outfit: 0xa04a68, skin: 0xe0b088,
      at: [18.5, 4.4], face: 0, post: "pinned", pose: "stand",
      dialogue: ["Everything's for sale in here. Especially mercy.",
        "The vig keeps me sentimental.", "I bonded out his father too."] });
    // THE BOY — Lt. Decker, crew teal, a civilian in custody (driven manually).
    qNPC("DECKER", { role: "detainee", name: "Lt. Decker", outfit: 0x1f6f6a, skin: 0xc89878,
      at: HOLD.slice(0, 2), face: HOLD[2], post: "pinned", pose: "sit", seatRef: { cushion: 0.48 },
      dialogue: ["Kid. Get me out before they move me downtown.",
        "I didn't say nothing. Yet.", "Ma thinks I'm at work.",
        "Voss keeps smiling at me. I hate that."], sayColor: "#ffe9b8" });
    // THE WHEELMAN — Tino, the same crew teal as the boy (you can see whose car
    // it is). The job is his to tell and the ending is his to drive.
    qNPC("TINO", { role: "driver", name: "Tino", outfit: 0x1f6f6a, skin: 0xb07a52,
      at: TINO.slice(0, 2), face: TINO[2], post: "pinned", pose: "stand",
      dialogue: ["Engine's warm. So is the block.", "I drive. I don't go inside.", "Decker owes me forty bucks. Bring him out."], sayColor: "#ffe9b8" });
  }
  function qNPC(tag, spec) { if (V) V.specs[tag] = spec; if (V && V.pending) V.pending.push(tag); }
  function arenaLive() { return !!(CBZ.city && CBZ.city.arena && CBZ.city.arena.root); }
  function who(tag) { return !V ? null : tag === "LOU" ? V.lou : tag === "DECKER" ? V.decker : tag === "TINO" ? V.wheel : V.staff[tag]; }
  // cast one of them (again: Tino and the boy leave in the car and are back next shift)
  function spawn(tag) {
    const spec = V.specs[tag]; if (!spec || !C.npc) return null;
    const h = C.npc(spec);
    if (tag === "DECKER") V.decker = h; else if (tag === "LOU") V.lou = h; else if (tag === "TINO") V.wheel = h; else V.staff[tag] = h;
    return h;
  }
  function castOff(tag) {
    const h = who(tag); if (!h) return;
    try { h.remove(); } catch (e) {}
    if (tag === "DECKER") V.decker = null; else if (tag === "LOU") V.lou = null; else if (tag === "TINO") V.wheel = null; else delete V.staff[tag];
  }
  function drainCast() {
    if (!V || !V.pending) return;
    if (C.npc && !arenaLive() && !(V._venue && V._venue.group && V._venue.group.parent)) return;
    const pend = V.pending; V.pending = null;   // null first → idempotent
    for (const tag of pend) spawn(tag);
  }
  // PUT somebody somewhere (the next shift, not a walk): systems/bodymove.js
  // nets every body that crosses a collider between two frames unless the
  // move says it is a relocation
  function place(h, x, z, f) {
    if (!h || !h.at) return;
    h.at(x, z, f);
    if (h.ped && CBZ.bodyTeleported) CBZ.bodyTeleported(h.ped);
  }
  function alive(tag) { const h = who(tag); return !h || !h.ped || !h.ped.dead; }   // no body (a bare harness) counts as on duty
  function scared(p) { return !p || p.dead || p.ko > 0 || p.surrender || p.state === "surrender"; }

  /* ==========================================================
     6. THE HANDS, THE VOICE, THE PAPER — how a thing gets from them
        to you. Nothing in this package draws a card.
     ========================================================== */
  function pNear(lx, lz, r) {
    const P = CBZ.player; if (!P || !P.pos || !V) return false;
    const dx = P.pos.x - (V.origin.x + lx), dz = P.pos.z - (V.origin.z + lz);
    return dx * dx + dz * dz < r * r;
  }
  // labels carry a noun or a price: city/verbword.js prints them as authored
  function asIs(s) { const VW = CBZ.cityVerbWord; if (VW && VW.keep) VW.keep(s); return s; }
  function money(n) { return "$" + Math.round(n).toLocaleString("en-US"); }

  // A person's words go over HIS head. No body in the room, no line.
  // ONE BUBBLE HOLDS 56 CHARACTERS (systems/speech.js cuts a longer line back
  // to the sentences that fit, so a price at the end of a long line was never
  // said). So: say() is one short line; tell() is a man giving his terms, one
  // short line after another on the venue's own clock.
  function utter(tag, line, secs) {
    const h = typeof tag === "string" ? who(tag) : tag, p = h && h.ped;
    if (!line || !h) return;
    if (p && !p.dead && CBZ.citySay) {
      const crew = tag === "DECKER" || tag === "TINO";
      try { CBZ.citySay(p, line, crew ? "#ffe9b8" : "#dfe7ff", { secs: secs || 3, force: true }); return; } catch (e) {}
    }
    if (h.say) h.say(line, secs);
  }
  const LATER = [];
  function hush(tag) { for (let i = LATER.length - 1; i >= 0; i--) if (LATER[i].tag === tag) LATER.splice(i, 1); }
  function say(tag, line, secs) { hush(tag); utter(tag, line, secs); }
  function sayLater(tag, line, wait, secs) { LATER.push({ at: V.now + (wait || 2.6), tag: tag, line: line, secs: secs }); }
  function tell(tag, lines) {
    hush(tag); utter(tag, lines[0], 3.2);
    for (let i = 1; i < lines.length; i++) sayLater(tag, lines[i], 3.1 * i, 3.2);
  }
  function sayDue() {
    for (let i = 0; i < LATER.length; i++) if (V.now >= LATER[i].at) { const q = LATER.splice(i--, 1)[0]; utter(q.tag, q.line, q.secs); }
  }
  // REX is not a ped: his bark hangs over the pen
  const _bark = new THREE.Vector3();
  function bark(line) {
    if (!CBZ.speech || !CBZ.speech.say || !V || !V.rex) return;
    V.rex.group.getWorldPosition(_bark);
    try { CBZ.speech.say(_bark, line, { secs: 2.6, headY: 0.95, force: true }); } catch (e) {}
  }

  // OUT OF HIS HAND INTO YOURS (or yours into his): the consequence lands on
  // the grab frame (systems/verbs_pickup.js takeFrom), never before the reach.
  function handed(tag, then) {
    const h = who(tag), p = h && h.ped, Vb = CBZ.verbs;
    let S0 = null, done = false;
    const fin = function () { if (done) return; done = true; then(); };
    if (p && Vb && Vb.takeFrom) { try { S0 = Vb.takeFrom(CBZ.player, p, { at: "wristR", kind: "cash", pose: "card", dur: 0.55, onTaken: fin }); } catch (e) { S0 = null; } }
    if (!S0) fin();
  }
  // a reach to a place in the room: the tray under the glass, the fridge, the
  // padlock. (Its own key each time: the verb drops a second take of the SAME
  // key while the first hand is still coming back, consequence and all.)
  let reachN = 0;
  function reach(lx, y, lz, kind, then, more) {
    const Vb = CBZ.verbs, o = V.origin;
    let P0 = null, done = false;
    const fin = function () { if (done) return; done = true; then(); };
    if (Vb && Vb.pickup) {
      const opts = { pose: "card", key: "pct:" + (++reachN), onTaken: fin };
      if (more) for (const k in more) opts[k] = more[k];
      try { P0 = Vb.pickup(CBZ.player, { x: o.x + lx, y: y, z: o.z + lz, kind: kind }, opts); } catch (e) { P0 = null; }
    }
    if (!P0) fin();
  }
  // a thing in the room leaves it in your hand: taken() on the grab frame,
  // after() once the hand is back
  function take(obj, pose, keep, taken, after) {
    const Vb = CBZ.verbs;
    let P0 = null, a = false, b = false;
    const onTaken = function () { if (a) return; a = true; if (taken) taken(); };
    const onDone = function () { if (b) return; b = true; onTaken(); if (after) after(); };
    if (obj && Vb && Vb.pickup) { try { P0 = Vb.pickup(CBZ.player, obj, { pose: pose, keep: !!keep, onTaken: onTaken, onDone: onDone }); } catch (e) { P0 = null; } }
    if (!P0) onDone();
  }
  function paper(spec) { const K = CBZ.cityPaper; if (K && K.show) { try { return K.show(spec); } catch (e) {} } return false; }
  const INK = "#24407a";

  // ON A SHOULDER. The bag you signed out is the bag on your shoulder, then
  // on the wheelman's: never a row in an inventory. Solved off the arm pivot
  // in the rig's own frame (the recipe is city/inventory.js mountOnBody's:
  // everything under a rig's model is in its 0.70 space, not metres). The
  // LEFT shoulder: a cash duffel from city/inventory.js rides the right.
  const _mv = new THREE.Vector3(), _mp = new THREE.Vector3(), _mq = new THREE.Quaternion(), _ms = new THREE.Vector3();
  function shoulder(ch, mesh) {
    const host = ch && (ch.body || ch.group);
    if (!host || !mesh) return false;
    host.add(mesh);
    if (ch.group) ch.group.updateMatrixWorld(true); else host.updateMatrixWorld(true);
    host.matrixWorld.decompose(_mp, _mq, _ms);
    const declared = (ch.group && ch.group.userData && ch.group.userData.humanScale) || 0;
    const hs = declared > 0.01 ? declared : (Math.abs(_ms.x) > 1e-4 ? _ms.x : 1);
    mesh.scale.setScalar(1 / hs);
    const sh = ch.parts && ch.parts.la;
    if (sh) {
      sh.getWorldPosition(_mv); host.worldToLocal(_mv);
      const side = _mv.x >= 0 ? 1 : -1;
      mesh.position.set(_mv.x + side * 0.02 / hs, _mv.y - 0.52 / hs, _mv.z - 0.24 / hs);
    } else mesh.position.set(-0.26 / hs, 0.8 / hs, -0.24 / hs);
    mesh.rotation.set(0, 0, 1.25);          // the long axis hangs down the back
    mesh.visible = true;
    return true;
  }
  function under(obj, top) { for (let n = obj; n; n = n.parent) if (n === top) return true; return false; }
  function bagOnPlayer() { const ch = CBZ.playerChar; return !!(V && V.duffel && ch && ch.group && under(V.duffel, ch.group)); }
  function shelve() {                        // the bag back on its shelf in the cage
    const d = V.duffel; if (!d) return;
    if (CBZ.pedInstanceReveal) CBZ.pedInstanceReveal(d);
    V.g.add(d); d.position.set(-11, 0.68, -15); d.rotation.set(0, 0, 0); d.scale.setScalar(1); d.visible = true;
  }
  function dropBag() {                       // made with the bag on you: it is on the floor where you stood
    const d = V.duffel, P = CBZ.player; if (!d || !P || !bagOnPlayer()) return;
    if (CBZ.pedInstanceReveal) CBZ.pedInstanceReveal(d);
    V.g.add(d); d.scale.setScalar(1); d.rotation.set(0, 0.7, 0);
    d.position.set(P.pos.x - V.origin.x + 0.45, (P.pos.y || 0) + 0.02, P.pos.z - V.origin.z + 0.3); d.visible = true;
  }
  function colliderOn(c, on) {
    const L = CBZ.colliders; if (!c || !L) return;
    const i = L.indexOf(c);
    if (on && i < 0) L.push(c); else if (!on && i >= 0) L.splice(i, 1); else return;
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
  }
  function gateCollider(on) { colliderOn(V.cageGateCol, on); }
  // THE BOY'S CELL DOOR: shut on him while he is held, slid back along the
  // bars the moment he is walked out (to the box, or released), and left open
  // on the empty cell.
  function cellDoorTick(dt) {
    const d = V.cell2; if (d && d.group) { const want = !!d.want; if (want !== d.shut) { d.shut = want; colliderOn(d.col, want); if (CBZ.sfxAt) CBZ.sfxAt("cell_door", V.origin.x + 12, V.origin.z - 9.2, {}); } const y = (want ? d.zShut : d.zOpen) - d.group.position.z; if (Math.abs(y) > 0.002) d.group.position.z += y * Math.min(1, dt * 5); }
    const c = V.cell; if (!c || !c.group) return;
    const shut = !S || (S.deckerLoc === "holding" && !S.dwalk && !S.released && !S.following);
    if (shut !== c.shut) { c.shut = shut; colliderOn(c.col, shut); }
    const dz = (shut ? c.zShut : c.zOpen) - c.group.position.z;
    if (Math.abs(dz) > 0.002) c.group.position.z += dz * Math.min(1, dt * 5);
  }

  /* ==========================================================
     7. WHAT YOU ASK OF THEM. Each list is one person, best first.
        Ask a man his terms and he says them out loud; for a while after
        (until you walk off, or he has waited long enough) your answer is
        his top row. A person takes I J K L in this order (E is the
        first of them); wheel:true keeps a row off the keys (the Q wheel,
        a tap), bad:true marks the one that ends the job.
     ========================================================== */
  const TALK = { k: null, t: -1e9, tag: null };       // the terms somebody just quoted you
  function quoted(k) { return TALK.k === k && V.now - TALK.t < 45; }
  function quote(k, tag) { TALK.k = k; TALK.t = V.now; TALK.tag = tag; }
  function unquote() { TALK.k = null; }
  function live() { return !!(S && S.started && !S.ended); }
  function armStart() {
    if (S) { if (!S.started) S.started = true; return; }
    if (V && V.used) resetWorld();
    S = freshRun(); S.started = true;
    if (V) V.used = true;
    const s = bag(); s.attempts++; S.loanOwed = s.debt | 0; saveStats();
  }

  /* ---- LOU: the word on the sergeant, and the loan ---- */
  function louDebt() { return bag().debt | 0; }
  const LOU_ASKS = [
    { id: "word-buy", label: () => "Buy password " + money(BOND.PASSWORD), show: () => quoted("word") && !S.password, run: buyWord },
    { id: "loan-take", label: () => "Borrow " + money(BOND.LOAN_NOW), show: () => quoted("loan") && !louDebt(), run: takeLoan },
    { id: "word-ask", label: () => "Ask sergeant", show: () => !S.password && !quoted("word"), run: function () {
      quote("word", "LOU"); tell("LOU", ["The sergeant on the front desk is on the take.", "I sell the word that opens him. " + money(BOND.PASSWORD) + "."]); } },
    { id: "loan-ask", label: () => "Ask for a loan", show: () => !louDebt() && !quoted("loan"), run: function () {
      quote("loan", "LOU"); tell("LOU", [money(BOND.LOAN_NOW) + " in your hand tonight.", money(BOND.LOAN_OWED) + " comes back to me. That's the vig."]); } },
    { id: "loan-pay", label: () => "Repay " + money(louDebt()), show: () => louDebt() > 0, run: payLou },
    { id: "word-again", wheel: true, label: () => "Ask password", show: () => S.password && !S.bribed && !S.released, run: function () {
      tell("LOU", ["Half-caf, extra vig. Say it to the sergeant.", "And bring him " + money(BOND.BRIBE) + "."]); wordNote(); } },
  ];
  function buyWord() {
    if (S.password) return;
    if (!C.wallet.spend(BOND.PASSWORD)) { say("LOU", "You're short. Loans are the other thing I do."); return; }
    S.paid += BOND.PASSWORD; S.password = true; unquote();
    tell("LOU", ["It's on the paper. Say it to the sergeant.", "Bring " + money(BOND.BRIBE) + " for his trouble."]);
    handed("LOU", wordNote);
  }
  // the word is a note in Lou's handwriting
  function wordNote() {
    paper({ key: "pct-word", hand: true, lines: [{ text: "Half-caf, extra vig." }, { gap: 14 },
      { text: "Say it to Sgt. Kowalczyk at the front desk. He wants " + money(BOND.BRIBE) + " with it." }, { gap: 14 },
      { text: "You never met me.", dim: true }] });
  }
  function takeLoan() {
    if (louDebt()) return;
    const s = bag(); s.debt = BOND.LOAN_OWED; saveStats();
    S.loanGot = BOND.LOAN_NOW; S.loanOwed = BOND.LOAN_OWED; unquote();
    say("LOU", "Count it. " + money(BOND.LOAN_OWED) + " comes back to this booth.");
    handed("LOU", function () {
      C.wallet.give(BOND.LOAN_NOW); if (CBZ.sfx) CBZ.sfx("coin");
      paper({ key: "pct-marker", org: "Lou's Bonds", title: "MARKER", ink: "#5a2440",
        lines: [{ k: "ADVANCED", v: money(BOND.LOAN_NOW) }, { k: "THE VIG", v: money(BOND.LOAN_OWED - BOND.LOAN_NOW) }, { k: "OWED TO LOU", v: money(BOND.LOAN_OWED), big: true }],
        foot: "No new paper until this one is square.", sign: "Lou" });
    });
  }
  function payLou() {
    const d = louDebt(); if (!d) return;
    if (!C.wallet.spend(d)) { say("LOU", "That isn't " + money(d) + ". Come back when it is."); return; }
    const s = bag(); s.debt = 0; saveStats();
    S.paid += d; S.loanOwed = 0; S.loanGot = 0;
    say("LOU", "And we're square. Pleasure.", 3);
    handed("LOU", function () { if (CBZ.sfx) CBZ.sfx("coin"); });
  }

  /* ---- CLERK DA SILVA: bail, through the glass ---- */
  function bailOpen() { return !(S.chargesKicked || S.released || S.releaseAt != null); }
  function atWindow() { return rosterAt(S.t, S.lawyered).bail === "DASILVA" && alive("DASILVA") && atPost("DASILVA"); }
  function chargeWords(c) { return c >= 100 ? "A RICO referral" : c >= 70 ? "Trafficking" : c >= 45 ? "Possession with intent" : "Possession"; }
  const BAIL_ASKS = [
    { id: "pay", label: () => "Post bail " + money(bailQuote(S.charges) || 0), show: () => quoted("bail") && bailOpen() && bailQuote(S.charges) != null && atWindow(), run: postBail },
    { id: "ask", label: () => "Ask about bail", show: atWindow, run: askBail },
    { id: "sheet", label: () => "Ask charges", show: atWindow, run: chargeSheet },
  ];
  function askBail() {
    if (!bailOpen()) { say("DASILVA", S.released ? "He's been released. Try the lobby." : "You're square. He's being processed."); return; }
    const q = bailQuote(S.charges);
    if (q == null) { tell("DASILVA", ["It's a RICO referral now. No bail.", "The DA has the file."]); return; }
    quote("bail", "DASILVA");
    const terms = ["Decker. " + chargeWords(S.charges) + ".", "Bail is " + money(q) + ", cash."];
    if (S.talking) terms.push("It goes up every word he says in there.");
    tell("DASILVA", terms);
  }
  function postBail() {
    const q = bailQuote(S.charges);
    if (q == null) { unquote(); say("DASILVA", "Too late. RICO referral. The window's shut on him."); return; }
    if (!C.wallet.spend(q)) { say("DASILVA", "Bail is " + money(q) + ". You're short."); return; }
    S.paid += q; S.bailPaid = true; startRelease(); unquote();
    const tier = chargeTier(S.charges);
    tell("DASILVA", ["Receipt. Processing takes a minute.", "He comes out to the lobby."]);
    // the money goes into the tray under the glass and the receipt comes back out of it
    reach(8.2, 1.0, 3.5, "card", function () {
      if (CBZ.sfx) CBZ.sfx("coin");
      paper({ key: "pct-bail", org: "Precinct 13", title: "BAIL RECEIPT", ink: INK,
        lines: [{ k: "DEFENDANT", v: "DECKER, LT." }, { k: "CHARGE", v: tier }, { k: "RECEIVED, CASH", v: money(q), big: true }],
        foot: "Release in about a minute. Collect him in the lobby.", stamp: "PAID" });
    });
  }
  // his sheet as of this minute: what he is charged with, and what it becomes
  // if he keeps talking (the ladder the bail climbs)
  function chargeSheet() {
    const c = S.charges, q = bailQuote(c), t = chargeTier(c);
    say("DASILVA", "That's his sheet as of right now.");
    reach(8.2, 1.0, 3.5, "card", function () {
      paper({ key: "pct-sheet", org: "Precinct 13", title: "CHARGE SHEET", ink: INK, colw: [0.6, 0.4],
        lines: [{ k: "DEFENDANT", v: "DECKER, LT." }, { k: "CHARGE", v: t, big: true },
          { k: "BAIL TODAY", v: S.chargesKicked ? "NOT FILED" : q == null ? "NONE" : money(q) }, { gap: 8 },
          { cols: ["IF THE INTERVIEW GOES ON", "BAIL"], head: true },
          { cols: ["POSSESSION", "from " + money(680)], mark: t === "POSSESSION" },
          { cols: ["POSS. W/ INTENT", "from " + money(760)], mark: t === "POSS. W/ INTENT" },
          { cols: ["TRAFFICKING", "from " + money(960)], mark: t === "TRAFFICKING" },
          { cols: ["RICO REFERRAL", "no bail"], mark: t === "RICO REFERRAL" }],
        foot: S.lawyered ? "Counsel present. Interview suspended." : "Interviewing officer: Det. Voss. Counsel not yet present." });
    }, { copy: false });
  }

  /* ---- SGT. KOWALCZYK: the front desk, and the word ---- */
  function canBribe() { return S.password && !S.bribed && !S.released && S.releaseAt == null; }
  const SARGE_ASKS = [
    { id: "pay", label: () => "Pay him " + money(BOND.BRIBE), show: () => quoted("bribe") && canBribe(), run: bribe },
    { id: "word", label: () => "Say password", show: () => canBribe() && !quoted("bribe"), run: function () {
      quote("bribe", "KOWALCZYK"); tell("KOWALCZYK", ["Half-caf, extra vig. Huh.", "That order runs " + money(BOND.BRIBE) + ". And a sheet goes missing."]); } },
    { id: "ask", label: () => "Ask Decker", show: () => true, run: function () {
      say("KOWALCZYK", S.bribed ? (S.released ? "Never heard of him. Take him home." : "Paperwork's moving. Slow. Like me.")
        : S.released ? "He's out. Take him and go."
        : S.releaseAt != null ? "He's being processed. Sit."
        : pick(["Decker? Holding. Bail window's the glass.", "Visiting hours. Bench is there.", "You lost? Bail window's the glass."])); } },
  ];
  function bribe() {
    if (!canBribe()) return;
    if (!C.wallet.spend(BOND.BRIBE)) { say("KOWALCZYK", "That phrase costs " + money(BOND.BRIBE) + ". Come back heavy."); return; }
    S.paid += BOND.BRIBE; S.bribed = true; S.chargesKicked = true; S.talking = false; unquote();
    startRelease();
    handed("KOWALCZYK", function () { if (CBZ.sfx) CBZ.sfx("coin"); });
    tell("KOWALCZYK", ["Huh. Decker's arrest sheet never got filed.", "Clerical. Give it a minute."]);
  }

  /* ---- THE EVIDENCE CAGE: the clerk, the gate, the shelf ---- */
  // who is behind the cage desk RIGHT NOW: on the roster, alive, and standing there
  function cageMan() {
    if (!S || S.fetch) return null;
    const c = rosterAt(S.t, S.lawyered).cage;
    return c && alive(c) && atPost(c) ? c : null;
  }
  const CAGE_ASKS = [
    { id: "take", label: () => "Take bag", show: () => !!(S.fetch && S.fetch.dir === 0), run: takeFromClerk },
    { id: "show", label: () => (S.inv.badge ? "Show badge" : "Give number"),
      show: () => quoted("sign") && !!S.inv.caseNo && S.stashLoc === "cage" && !!cageMan(), run: () => signOut() },
    { id: "ask", label: () => "Sign out bag", show: () => S.stashLoc === "cage" && !!cageMan(), run: function () {
      const c = cageMan(); if (!c) return;
      quote("sign", c);
      say(c, S.inv.caseNo ? "Case number and a badge. Let's see them." : "Sign-out needs a case number and a badge, pal."); } },
  ];
  function signOut(instant) {
    const clerk = cageMan();
    if (!clerk) return;   // nobody at the log desk
    if (!S.inv.caseNo) { say(clerk, "Sign-out needs a case number and a badge, pal."); return; }
    const r = custodyCheck(S.inv.caseNo, S.inv.badge ? 1 : 0, S.t, S.lawyered);
    unquote();
    if (!r.accept) {
      if (!r.badgeOk && clerk === "MERCER") {
        S.veteranStrikes++; S.heat += 22; say("MERCER", "Escort badge? Twenty-two years, son. Walk away.");
        if (S.veteranStrikes >= 2) { S.heat = 100; detain(who("MERCER")); }   // the vet makes you on a second try
      } else if (!r.caseOk) { say(clerk, "That case number doesn't check out."); S.heat += 10; }
      else { say(clerk, "No badge, no bag. That does not check out."); S.heat += 6; }
      return;
    }
    S.custody.push({ t: fmtT(S.t), item: "E-3312 (duffel, narcotics)", caseNo: S.inv.caseNo, badge: "VISITOR-ESCORT", clerk, action: "SIGN-OUT" });
    const h = who(clerk);
    if (instant || !h || !h.ped) {            // no body to walk it out (a probe, a bare harness)
      S.inv.duffel = true; S.stashLoc = "hand"; if (V.duffel) V.duffel.visible = false;
      return;
    }
    // HE FETCHES IT: through the gate, to the shelf, back with the bag (driveFetch)
    say(clerk, "E-3312, for the DA run. Wait there.");
    S.fetch = { who: clerk, leg: 0, dir: 1, hold: 0 };
  }
  // he is holding it out to you
  function takeFromClerk() {
    const F = S.fetch; if (!F || F.dir !== 0 || F.taking) return;
    F.taking = true;
    const run = S;
    take(V.duffel, "grip", false, function () {
      if (S !== run) return;
      S.inv.duffel = true; S.stashLoc = "hand";
    }, function () {
      if (S !== run) return;
      fetchOver();
      shoulder(CBZ.playerChar, V.duffel);
      custodyPaper();
    });
  }
  // the form he had you sign: the cage's own log, your line the last on it
  function custodyPaper() {
    const rows = S.custody.map(function (c, i) {
      return { cols: [(c.action === "SIGN-OUT" ? "OUT " : "IN ") + c.t, String(c.item).replace(/\s*\(.*\)/, ""), c.caseNo, c.clerk], mark: i === S.custody.length - 1 };
    });
    paper({ key: "pct-custody", org: "Precinct 13", title: "CHAIN OF CUSTODY", ink: INK, colw: [0.27, 0.25, 0.22, 0.26],
      lines: [{ cols: ["LOG", "EXHIBIT", "CASE", "CLERK"], head: true }].concat(rows, [{ gap: 10 }, { k: "RELEASED ON BADGE", v: "VISITOR-ESCORT" }]),
      foot: "E-3312 leaves the cage for the District Attorney's run.", sign: "DA courier", stamp: "SIGNED OUT" });
  }
  // THE LOCK IS ON THE GATE. Nobody at the desk, or the tube overhead in one
  // of its dark spells, and it gives. In the light, in front of the clerk, it
  // does not: he sees a man with a pick in his padlock.
  function pickLock() {
    if (S.cageOpen || S.fetch) return;
    const c = rosterAt(S.t, S.lawyered).cage, clerk = c && alive(c) ? c : null;
    const blind = !clerk || flickerPhaseAt(S.t) === "dark";
    const run = S;
    reach(-6.94, 1.15, -12.15, "key", function () {
      if (S !== run || S.cageOpen) return;
      if (blind) { S.pickProgress = 3; S.cageOpen = true; if (CBZ.sfx) CBZ.sfx("key"); }
      else { S.heat += 27; say(clerk, "Step AWAY from the cage.", 3); }
    }, { copy: false, pose: "grip" });
  }
  // off the shelf, in your hand, onto your shoulder
  function grabDuffel() {
    if (!S.cageOpen || S.stashLoc !== "cage" || S.fetch) return;
    const run = S;
    take(V.duffel, "grip", false, function () {
      if (S !== run || S.stashLoc !== "cage") return;
      S.inv.duffel = true; S.stashLoc = "hand";
    }, function () { if (S === run && S.inv.duffel) shoulder(CBZ.playerChar, V.duffel); });
  }

  /* ---- the things lying about: the badge, the file, the card, the steak ---- */
  function liftBadge() {
    if (S.inv.badge) return;
    const w = observed();
    if (w) { S.heat += 25; say(w, "Hands off the podium."); return; }
    const run = S;
    take(V.badgeMesh, "card", false, function () { if (S === run) S.inv.badge = true; });
  }
  // Reyes' file: the case number is something you READ, so it is a page in your hands
  function readCase() {
    if (rosterAt(S.t, S.lawyered).bullpenDesk === "REYES" && alive("REYES")) { say("REYES", "That desk bites. Walk on."); S.heat += 8; return; }
    const w = observed();
    if (w) { S.heat += 25; say(w, "Step away from the detective's desk."); return; }
    const run = S;
    reach(-10.6, 0.86, -6.4, "card", function () {
      if (S !== run) return;
      S.inv.caseNo = CASE_NO;
      paper({ key: "pct-case", org: "Precinct 13", title: "CASE FILE", ink: INK,
        lines: [{ k: "CASE", v: CASE_NO, big: true }, { k: "DEFENDANT", v: "DECKER, LT." }, { k: "EXHIBIT", v: "E-3312 DUFFEL" },
          { k: "HELD", v: "EVIDENCE CAGE" }, { k: "DETECTIVE", v: "REYES" }],
        foot: "Exhibit transfers to the District Attorney at shift change. Sign-out at the cage: this case number and a badge." });
    }, { copy: false });
  }
  function slideLawyer() {
    if (!S.inv.card || S.lawyered || S.deckerLoc !== "interrogation") return;
    S.inv.card = false;
    const run = S; let done = false;
    const fin = function () {
      if (done || S !== run) return; done = true;
      S.lawyered = true; S.talking = false;
      if (V.card) V.card.visible = true;
      say("DECKER", "...I want my lawyer. Miss Ferro. Now.", 3.4);
      sayLater("VOSS", "And there goes my afternoon.", 2.8);
    };
    const Vb = CBZ.verbs;
    let P0 = null;
    if (Vb && Vb.putDown && V.card) { try { P0 = Vb.putDown(CBZ.player, V.card, null, { pose: "card", onPlaced: fin, onDone: fin }); } catch (e) { P0 = null; } }
    if (!P0) fin();
  }
  function takeSteak() {
    if (S.inv.steak || S.steakDeployed) return;
    const run = S;
    reach(-14.22, 1.1, -5.2, "box", function () { if (S === run) S.inv.steak = true; }, { pose: "grip" });
  }
  function tossSteak() {
    if (!S.inv.steak) return;
    S.inv.steak = false; S.steakDeployed = true; S.dogEatUntil = S.t + 90;
    if (V.steak) {                              // on the ground in the pen; REX is up and on it (buildRex's animator)
      const gy = CBZ.cityGroundHeightAt ? (+CBZ.cityGroundHeightAt(V.origin.x + 0.75, V.origin.z - 23.5) || 0) : 0;
      V.steak.position.y = Math.max(0.04, gy + 0.03); V.steak.updateMatrix();
      V.steak.visible = true;
    }
  }

  /* ---- THE BOY ---- */
  const DECKER_ASKS = [
    { id: "follow", label: () => "Tell to follow", show: () => S.released && !S.following && !S.dwalk, run: function () {
      S.following = true; say("DECKER", "Right behind you. Walk normal."); } },
    { id: "wait", label: () => "Tell to wait", show: () => S.following, run: function () {
      S.following = false; say("DECKER", "Here? Fine. Don't be long."); } },
  ];

  /* ---- TINO: the job, the clock, the ending ---- */
  function haul() { return !!(S.inv.duffel || (S.released && S.following)); }
  function minutesLeft() { return Math.max(1, Math.ceil((SHIFT_LEN - S.t) / 60)); }
  const TINO_ASKS = [
    { id: "go", label: () => "Drive off", show: haul, run: () => finishRun() },
    { id: "job", label: () => "Ask about the job", show: () => !haul(), run: tellJob },
    { id: "off", wheel: true, bad: true, label: () => "Call it off", show: () => !haul(), run: () => finishRun() },
  ];
  function tellJob() {
    const m = minutesLeft();
    if (!S.briefed) {
      S.briefed = true;
      tell("TINO", ["Decker's in holding. The stash is in evidence.", "Both go downtown at the whistle. " + m + " minutes.",
        "Bail's the straight way. Lou sells the crooked one.", "The bag wants a case number and a badge."]);
    } else {
      say("TINO", S.released ? "Decker's out. Bring him and the bag. " + m + " minutes." : m + " minutes to the whistle. The boy first.");
    }
  }

  /* ---- the asks, on the people themselves ---- */
  // A PERSON in front of you is the card's target before any spot near him,
  // so what you ask of him has to be on HIM (I.registerFor: never filtered by
  // role). `mine` narrows a shared list to the one body it is about now.
  function giveVerbs(tag, asks, mine) {
    const I = CBZ.interactions, h = who(tag), p = h && h.ped;
    if (!p || p._pctVerbs || !I || !I.registerFor) return;
    p._pctVerbs = true;
    asks.forEach(function (a, i) {
      I.registerFor(p, {
        id: "police-" + tag.toLowerCase() + "-" + a.id, prio: 90 - i, forceYes: true, campaignSafe: true,
        wheel: !!a.wheel, bad: !!a.bad,
        label: function () { return asIs(a.label()); },
        canShow: function () { return live() && !scared(p) && (!mine || mine()) && !!a.show(); },
        onSelect: function () { if (live()) a.run(); },
      });
    });
  }
  function giveCastVerbs() {
    giveVerbs("KOWALCZYK", SARGE_ASKS);
    giveVerbs("DASILVA", BAIL_ASKS);
    giveVerbs("PYE", CAGE_ASKS, function () { return (S.fetch ? S.fetch.who : cageMan()) === "PYE"; });
    giveVerbs("MERCER", CAGE_ASKS, function () { return (S.fetch ? S.fetch.who : cageMan()) === "MERCER"; });
    giveVerbs("LOU", LOU_ASKS);
    giveVerbs("DECKER", DECKER_ASKS);
    giveVerbs("TINO", TINO_ASKS);
  }
  function buildZones(ctx) {
    // a spot with one thing to do at it
    const one = function (id, label, show, run) {
      return [{ id: id, slot: "e", label: function () { return asIs(label); }, canShow: function () { return live() && !!show(); }, onSelect: function () { if (live()) run(); } }];
    };
    // THE PEOPLE CARRY THEIR OWN VERBS (giveCastVerbs). A second card hung on
    // the counter in front of a man sat over his face and over what he was
    // saying, so the front desk, the bail window, the cage desk, Lou's booth
    // and the car have no spot of their own: you ask the person. What is left
    // here are the THINGS: a badge, a file, a lock, a shelf, a tray, a fridge.
    ctx.zone({ id: "podium", name: "Visitor log", pos: [PODIUM[0], PODIUM[1] + 1.2], at: [PODIUM[0] + 0.18, PODIUM[1] + 0.05], y: 1.3, r: 1.8,
      verbs: one("lift", "Lift the escort badge", function () { return !S.inv.badge; }, liftBadge) });
    ctx.zone({ id: "case", name: "Det. Reyes' desk", pos: [-10.6, -7.6], at: [-10.6, -6.4], y: 0.95, r: 1.5,
      verbs: one("read", "Read the case file", function () { return true; }, readCase) });
    ctx.zone({ id: "gate", name: "Cage gate", note: "Padlocked", pos: [-6.5, -12.7], at: [-6.97, -12.25], y: 1.15, r: 1.25,
      verbs: one("pick", "Pick the lock", function () { return !S.cageOpen && !S.fetch && S.inv.picks && S.stashLoc === "cage"; }, pickLock) });
    ctx.zone({ id: "grab", name: "Evidence shelf", note: "E-3312", pos: [-11, -14.0], at: [-11, -15], y: 0.9, r: 1.7,
      verbs: one("take", "Take bag", function () { return S.cageOpen && S.stashLoc === "cage" && !S.fetch; }, grabDuffel) });
    ctx.zone({ id: "lawyer", name: "Viewing window", note: "Document tray", pos: [5.0, -12.4], at: [6, -12.4], y: 1.25, r: 1.6,
      verbs: one("slide", "Slide Ferro's card through", function () { return S.inv.card && !S.lawyered && S.deckerLoc === "interrogation"; }, slideLawyer) });
    ctx.zone({ id: "fridge", name: "Break room fridge", pos: [-13.5, -5.2], at: [-14.25, -5.2], y: 1.2, r: 1.5,
      verbs: one("take", "Take the steak", function () { return !S.inv.steak && !S.steakDeployed; }, takeSteak) });
    ctx.zone({ id: "steak", name: "K-9 pen", note: "Rex", pos: [0, -21.3], at: [0, -24], y: 0.8, r: 2.8,
      verbs: one("toss", "Toss the steak", function () { return S.inv.steak; }, tossSteak) });
  }

  /* ==========================================================
     8. RELEASE, THE ENDINGS, THE NEXT SHIFT
     ========================================================== */
  function startRelease() { S.releaseAt = S.t + 22; }
  function releaseTick() {
    if (S.releaseAt != null && !S.released && S.t >= S.releaseAt) {
      S.released = true; S.releaseAt = null; S.talking = false;
      S.deckerLoc = "lobby";
      deckerOut();                    // he WALKS out to the lobby and says so when he gets there
    }
  }
  // the boy on his feet between two places
  function deckerWalk(path, pose, face, line) {
    if (!V.decker || !V.decker.ped) return;
    const o = V.origin, p0 = V.decker.ped.pos;
    S.dwalk = { cur: [p0.x - o.x, p0.z - o.z], path: path.map((p) => p.slice()), pose: pose, face: face, line: line };
    V.decker.pose("stand");
  }
  // out of his cell by its door, up the cell corridor, in at the interrogation
  // room's door and round the table to the far chair
  const CELL_OUT = [[13.2, -5.1], [11, -5.1], [11, -9.5]];
  function deckerToBox() { deckerWalk(CELL_OUT.concat([[11, -12.2], [12.95, -13.4], [12.95, -15.9], BOX]), "sit", BOX[2], null); }
  function deckerOut() {
    if (!V.decker || !V.decker.ped) return;
    const o = V.origin, p = V.decker.ped.pos, cx = p.x - o.x, cz = p.z - o.z;
    const path = (cx > 12 && cz > -8.1) ? CELL_OUT.concat([[8.5, -9.5]])
      : cz < -11 ? ((cx < 12.5 && cz < -14.4) ? [[12.95, -15.9], [12.95, -13.4]] : []).concat([[11, -12.2], [11, -9.5], [8.5, -9.5]])
      : cx > 10 ? [[11, -9.5], [8.5, -9.5]] : [[8.5, -9.5]];
    path.push([1.4, -2.2], LOBBY);              // round the booking counter
    deckerWalk(path, "stand", null, "I'm out. Get me outta here.");
  }

  // AT THE CAR. What you bring Tino is the ending: he says what it was, takes
  // the bag onto his own shoulder, the boy gets in, the car leaves.
  function finishRun() {
    if (!live()) return;
    const dk = V.decker && V.decker.ped;
    if (S.released && S.following && dk && Math.hypot(dk.pos.x - V.origin.x - CAR[0], dk.pos.z - V.origin.z - CAR[1]) > 12) {
      say("TINO", "Decker's still coming. Give him a second."); return;
    }
    const boy = S.released && S.following, stash = S.inv.duffel, m = minutesLeft();
    let kind, lines;
    if (boy && stash) { kind = "WIN"; lines = ["The boy and the bag. Nobody looked up.", m + " minutes on the clock. You walk home slow."]; }
    else if (boy) { kind = "PARTIAL"; lines = ["Decker's in. Half a job.", "The bag rides to the DA at the whistle."]; }
    else if (stash) { kind = "PARTIAL"; lines = ["The bag's in. Half a job.", "Decker watches us go through the bars."]; }
    else { kind = "LEAVE"; lines = ["Empty hands. Decker's going to remember that."]; }
    endRun(kind, lines.join(" "));
    tell("TINO", lines);
    if (boy) sayLater("DECKER", "Drive, Tino. Drive.", 4.4);
    if (stash && V.wheel && V.wheel.ped && V.wheel.ped.char) shoulder(V.wheel.ped.char, V.duffel);   // the bag is his now
    carLeaves(boy, lines.length > 1 ? 6.2 : 3.2);
  }
  function endRun(kind, why) {
    if (!S || S.ended) return;
    S.ended = true; S.ending = kind; S.endWhy = why || ""; S.fetch = null;
    unquote(); V.gateHeld = false;
    const s = bag();
    if (kind === "WIN") { s.wins++; if (CBZ.city && CBZ.city.addRespect) { try { CBZ.city.addRespect(10); } catch (e) {} } }
    else if (kind === "PARTIAL") s.partials++;
    else if (kind === "LOSE") s.busted++;
    if (kind === "WIN" || kind === "PARTIAL") s.bestTimeLeft = Math.max(s.bestTimeLeft, Math.round(SHIFT_LEN - S.t));
    saveStats();
  }
  function nearestStaff() {
    const P = CBZ.player; let best = null, bd = 30;
    if (!P || !P.pos) return null;
    for (const n in V.staff) {
      const h = V.staff[n], p = h && h.ped; if (!p || p.dead) continue;
      const d = Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }
  // MADE. The heat maxed: whoever made you says so, the desk calls it in, and
  // the CITY's police want you (city/wanted.js: the real stars, the real
  // arrest). The bag is on the floor where you stood and Tino does not wait.
  function detain(by) {
    if (!S || S.detained || S.ended) return;
    S.detained = true; S.heat = 100; S.heatPeak = 100;
    const bagOn = bagOnPlayer();
    endRun("LOSE", "Made inside Precinct 13.");
    say(by || nearestStaff(), pick(["That's the face off the board. Call it in.", "He's made. Nobody walks out with him.", "Precinct 13 to dispatch. One at the desk, running."]));
    if (bagOn) dropBag();
    if (CBZ.cityAddStars) { try { CBZ.cityAddStars(Math.max(1, 2 - ((CBZ.cityStars && CBZ.cityStars()) | 0)), "Evidence Tampering"); } catch (e) {} }
    if (CBZ.sfx) CBZ.sfx("alarm");
    say("TINO", "You're burned. I was never here.", 3);
    carLeaves(false, 2.2);
  }
  // the whistle with the job undone
  function shiftChange() {
    if (pNear(V.extract.x, V.extract.z, V.extract.r + 2)) { finishRun(); return; }
    const bagOn = bagOnPlayer();
    endRun("LOSE", "Shift change.");
    tell("KOWALCZYK", ["That's the whistle. Evidence goes to the DA.", "Your boy goes downtown."]);
    if (bagOn) dropBag();
    say("TINO", "That's the whistle. I was never here.", 3);
    carLeaves(false, 2.2);
  }
  // off the block on your own feet: what you carried is what you got
  function walkedOff() {
    if (!S.ended) {
      const boy = S.released && S.following, stash = S.inv.duffel;
      endRun(boy && stash ? "WIN" : (boy || stash) ? "PARTIAL" : "LEAVE", "Out on foot.");
    }
    nextShift();
  }
  // they get in, and the car is what you watch go
  function carLeaves(boy, wait) { if (V.car) V.leave = { t: -(wait || 2), boy: !!boy, v: 0, seated: false }; }
  function carStep(dt) {
    const L = V.leave; L.t += dt;
    if (L.t < 0) return;
    if (!L.seated) {
      L.seated = true;
      const w = V.wheel && V.wheel.ped;
      if (V.duffel && w && under(V.duffel, w.group)) { V.g.add(V.duffel); V.duffel.visible = false; }   // in the car with him
      castOff("TINO"); if (L.boy) castOff("DECKER");
      if (CBZ.sfx) CBZ.sfx("door_close");
    }
    if (L.t < 0.7) return;
    L.v = Math.min(18, L.v + 5.5 * dt);
    V.car.position.x -= L.v * dt;
    if (V.car.position.x < CAR[0] - 80) { V.car.visible = false; V.leave = null; }
  }
  // THE NEXT SHIFT: everything back where the day starts. A bag you carried
  // off on your own shoulder stays there until you are back on the block.
  function nextShift() {
    const keep = bagOnPlayer();
    S = null;
    resetWorld(keep);
  }
  function resetWorld(keepBag) {
    if (!V) return;
    V.used = !!keepBag; V.leave = null; V.gateHeld = false; V.gateOpen = false;
    LATER.length = 0; unquote();
    if (!keepBag) shelve();
    if (V.badgeMesh) V.badgeMesh.visible = true;
    if (V.card) V.card.visible = false;
    if (V.steak) V.steak.visible = false;
    if (V.cageGate) V.cageGate.rotation.y = 0;
    gateCollider(true);
    if (V.car) { V.car.position.set(CAR[0], 0, CAR[1]); V.car.visible = true; }
    if (V.detLamp) V.detLamp.material.color.setHex(PAL.green);
    if (V.pending) return;                       // the cast has not landed yet
    V._cur = {}; V._pose = {}; V._there = {}; V._nav = {};
    for (const tag in V.specs) {                 // whoever left, or died on the last shift, is back on this one
      const h = who(tag);
      if (h && h.ped && h.ped.dead) castOff(tag);
      if (!who(tag)) spawn(tag);
    }
    for (const name in V.staff) {
      const h = V.staff[name], key = officerPost(name, 0), t = key && POSTS[key];
      if (h && h.at && t) { place(h, t[0], t[1], t[2]); h.pose(SEAT[name] === key ? "sit" : "stand"); }
    }
    if (V.decker) { place(V.decker, HOLD[0], HOLD[1], HOLD[2]); V.decker.pose("sit"); }
    if (V.wheel) place(V.wheel, TINO[0], TINO[1], TINO[2]);
    lastCage = "PYE"; lastBoard = -1; drawPlate("PYE"); drawRoster(0);
  }

  /* ==========================================================
     9. UPDATE — distance-gated sim + roster ped drive
     ========================================================== */
  function onTheBlock(lx, lz) { return lx > -18 && lx < 23 && lz > -28 && lz < 17; }
  /* ---- THE FOOTPRINT: the shell's walls (local x -16..16, z -20..10) plus a
     metre. Props streamed in after the build are caught by the re-sweeps
     update() runs a few times early on. */
  const FOOT = { x0: -17, x1: 17, z0: -21, z1: 11 };
  let V_clearT = null, clearClock = 0;
  const _bs = new THREE.Sphere(), _iv = new THREE.Vector3(), _im = new THREE.Matrix4(), _zero = new THREE.Matrix4().makeScale(0, 0, 0);
  // props are small; ground, terrain and merged districts are not touched. Never the precinct itself, a living body (a rig tags itself
  // dynamic) or a vehicle, nor anything that hangs in one
  function* clearDrawn(own, inF) {
    const st = [CBZ.scene]; let n = 0, w = 0;
    while (st.length) {
      const m = st.pop(); if (m === own || (m.userData && (m.userData.dynamic || m.userData.vehicleDims))) continue;
      for (let i = 0; i < m.children.length; i++) st.push(m.children[i]);
      if (++w > 400) { w = 0; yield; }
      if (!m.isMesh || !m.visible || !m.geometry) continue;
      const geo = m.geometry;
      if (m.isInstancedMesh) {
        let hit = 0;
        for (let k = 0; k < m.count; k++) {
          if (++w > 1500) { w = 0; yield; if (k >= m.count) break; }
          m.getMatrixAt(k, _im);
          _im.premultiply(m.matrixWorld);
          _iv.setFromMatrixPosition(_im);
          if (inF(_iv.x, _iv.z) && _iv.y < 6) { m.setMatrixAt(k, _zero); hit++; }
        }
        if (hit) { m.instanceMatrix.needsUpdate = true; n += hit; }
        continue;
      }
      if (!geo.boundingSphere) { try { geo.computeBoundingSphere(); } catch (e) { continue; } }
      if (!geo.boundingSphere) continue;
      _bs.copy(geo.boundingSphere).applyMatrix4(m.matrixWorld);
      if (_bs.radius > 4.5 || _bs.center.y > 6) continue;
      if (!inF(_bs.center.x, _bs.center.z)) continue;
      m.visible = false; m.userData._precinctCleared = true; n++;
    }
    return n;
  }
  function clearFootprint(venue) {
    const o = venue && venue.origin, own = venue && venue.group;
    if (!o) return 0;
    const x0 = o.x + FOOT.x0, x1 = o.x + FOOT.x1, z0 = o.z + FOOT.z0, z1 = o.z + FOOT.z1;
    const inF = (x, z) => x > x0 && x < x1 && z > z0 && z < z1;
    let n = 0;
    // colliders that are not the precinct's own
    const L = CBZ.colliders || [];
    for (let i = L.length - 1; i >= 0; i--) {
      const c = L[i];
      if (!c || c.ref === own || c._precinct) continue;
      const w = c.maxX - c.minX, d = c.maxZ - c.minZ;
      if (!(w < 14 && d < 14)) continue;                       // a building, a wall run: not a prop
      if (!inF((c.minX + c.maxX) / 2, (c.minZ + c.maxZ) / 2)) continue;
      if (CBZ.colliderRemove) CBZ.colliderRemove(c, i); else L.splice(i, 1);
      n++;
    }
    if (n && CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    // meshes and instances: props are small; ground, terrain and merged
    // districts are not touched
    /* (every mesh of the city is asked, each instance of it: 50 ms in the step the station was built in, and again at each later
       look. Now a few hundred a piece, between the steps) */
    if (CBZ.scene) { const it = clearDrawn(own, inF); if (CBZ.inPieces && CBZ.game && CBZ.game.state === "playing" && !CBZ.cardUp) CBZ.inPieces(it, { name: "the station's ground" }); else { let r; while (!(r = it.next()).done) {} n += r.value; } }
    // seats and beds another builder registered inside the walls
    if (CBZ.propUnregister) {
      const gone = [];
      if (CBZ.propSeatsIn) { try { CBZ.propSeatsIn(x0, x1, z0, z1, null, gone); } catch (e) {} }
      if (CBZ.propNearestBed) {
        for (let k = 0; k < 24; k++) {
          const b = CBZ.propNearestBed(o.x, o.z - 5, 24);
          if (!b || !inF(b.x, b.z) || gone.indexOf(b) >= 0) break;
          gone.push(b); CBZ.propUnregister([b]);
        }
      }
      const own2 = gone.filter(function (r) { return r && !r._precinct; });
      if (own2.length) n += CBZ.propUnregister(own2) | 0;
    }
    return n;
  }

  /* THE STATION RECORD. city/police.js's CBZ.cityPoliceStation() returns this
     whenever the precinct is standing, so the arrest arc (city/wanted.js), the
     petty release, the jail's fallback anchor and anybody else read ONE
     record for "the police station": the kerb a unit pulls up at, the door,
     the walk in (path), the booking desk (Sgt. Kowalczyk's front desk) and
     the step you are released onto. */
  CBZ.cityPrecinct = function () {
    if (!V || !V.origin) return null;
    const o = V.origin, w = function (lx, lz) { return { x: o.x + lx, z: o.z + lz }; };
    const door = w(0, 10.3), kerb = w(0, 17), step = w(0, 11.6), inside = w(0, 6.4), desk = w(-5.4, 4.9);
    return {
      x: door.x, z: door.z, precinct: true, name: "Precinct 13",
      // h: the roof Air-1 stands on (city/police.js makeChopper reads it; with
      // none given the helicopter was parked on the lobby floor)
      lot: { cx: o.x, cz: o.z - 5, building: { door: { x: door.x, z: door.z, nx: 0, nz: -1 }, h: WALL_H + 0.3 } },
      kerb: kerb, step: step, inside: inside, desk: desk,
      out: { x: step.x, z: step.z + 1.4, nx: 0, nz: 1 },
      path: [step, inside, desk],
      // who stands at a counter, and where the public waits (city/stationlife.js)
      counters: ["KOWALCZYK", "DASILVA"].map(function (n) { return V.staff[n] && V.staff[n].ped; }).filter(Boolean),
      // who works at a desk, and the way in for somebody they bring: past the arch, to the sergeant, through the gate, along the booking
      // room to the second cell; its door, and the bench in it
      desks: ["REYES", "VOSS", "MERCER"].map(function (n) { return V._there[n] !== false && V.staff[n] && V.staff[n].ped; }).filter(Boolean),
      brings: { from: kerb, way: [w(0.53, 11.6), w(0.4, 7.2), w(-3.2, 5.0), w(1.2, 4.7), w(2.4, 4.3), w(2.4, 2.2), w(1.4, -2.2), w(8.3, -9.4), w(11.0, -9.25), w(12.9, -9.2)], stop: 2, seat: { x: o.x + 15.34, y: 0.12, z: o.z - 9.5, face: -Math.PI / 2, cushion: 0.36 }, door: function (shut) { if (V && V.cell2) V.cell2.want = shut; }, uniform: "precinct" },
      room: { minX: o.x - 15.6, maxX: o.x + 15.6, minZ: o.z - 4, maxZ: o.z + 10 }, set: w(-4.4, 3.2),
    };
  };

  /* A closer on each leaf of the station (the street doors, the rooms', the rail's gate): it shuts when nobody has been in the
     doorway for a moment, whoever opened it. Staff walk through, and whoever is led or carried on somebody else's feet
     (city/custody.js): the door opens before them. */
  let V_front = null, frontT = 0;
  const NEAR = [];
  function streetDoors(dt) {
    const U = CBZ.cityUnitDoors; if (!V_front || !U || (frontT += dt) < 0.12) return;
    const t = frontT, o = V.origin, P = CBZ.player; frontT = 0; NEAR.length = 0;
    if (Math.hypot(P.pos.x - o.x, P.pos.z - o.z + 5) > 45) return;
    for (const L of [CBZ.cityPeds, CBZ.cityCops]) if (L) for (let i = 0; i < L.length; i++) {
      const p = L[i]; if (!p || p.culled || !p.pos || p.inCar) continue;
      const x = p.pos.x - o.x, z = p.pos.z - o.z; if (x > -17 && x < 17 && z > -22 && z < 12) NEAR.push(p);
    }
    for (const d of V_front) {
      const q = d.at, H = q.w / 2 + 0.25; let wide = false, who = null;
      const by = function (p, dead) {
        const x = p.pos.x - o.x - q.x, z = p.pos.z - o.z - q.z, u = Math.abs(q.runX ? x : z), n = Math.abs(q.runX ? z : x);
        if (u > H || n > 1.7) return;
        wide = true; if (!dead && n < 1.25) who = p;
      };
      if (!P.driving) by(P, true);
      for (const p of NEAR) by(p, p.dead);
      if (d.open) { d._idle = wide ? 0 : (d._idle || 0) + t; if (d._idle > 0.7) { d._idle = 0; U.setOpen(d, false, "body"); } }
      else if (who && !d.pendingShut) { d._idle = 0; U.setOpen(d, true, "body", who); }
    }
  }
  function update(ctx, dt) {
    if (!V || (V._venue && ctx.venue !== V._venue)) return;
    if (V_clearT && V_clearT.length) {
      clearClock += (dt > 0 && dt < 0.5) ? dt : 0.05;
      if (clearClock >= V_clearT[0]) { V_clearT.shift(); try { clearFootprint(V._venue); } catch (e) {} }
    }
    if (V.pending && V.pending.length) drainCast();
    if (!dt || dt > 0.4) dt = 0.05;

    const P = CBZ.player, o = V.origin;
    if (!P || !P.pos) return;
    const lx = P.pos.x - o.x, lz = P.pos.z - o.z, d = Math.hypot(lx, lz);
    near = d < 70;
    if (!near) { if (S) walkedOff(); return; }   // across the map: nothing ticks

    V.now += dt;
    streetDoors(dt);
    giveCastVerbs();
    sayDue();
    // the cage gate swings on its hinge (open: the lock gave, or the clerk is
    // through it), and its collider goes with the leaf. It never shuts on you:
    // inside the cage when he comes out, it stays open until you are out too.
    if (V.cageGate) {
      const inCage = lx > -15 && lx < -7.0 && lz > -18 && lz < -12;
      const open = !!(S && (S.cageOpen || (!S.ended && (V.gateHeld || (V.gateOpen && inCage)))));
      if (open !== V.gateOpen) { V.gateOpen = open; gateCollider(!open); }
      const dy = (open ? -1.6 : 0) - V.cageGate.rotation.y;
      if (Math.abs(dy) > 0.002) V.cageGate.rotation.y += dy * Math.min(1, dt * 6);
    }
    cellDoorTick(dt);
    if (V.leave) carStep(dt);
    // flicker tube visuals always cheap while near (telegraphs the dark window)
    if (S && V.flickTubes.length) {
      const ph = flickerPhaseAt(S.t);
      const col = ph === "dark" ? 0x3c443f : ph === "warn" ? 0x6f7b70 : 0xeaf7ec;
      for (const m of V.flickTubes) m.color.setHex(col);
      if (V.cageLight) V.cageLight.intensity = ph === "dark" ? 0.12 : ph === "warn" ? 0.5 : 0.9;
    }
    // a shift that is over stays over until you are off the block
    if (S && S.ended) { if (d > 45 && !V.leave) nextShift(); return; }
    // on the block: the clock is running (Tino tells you so)
    if (!S) { if (onTheBlock(lx, lz) && !V.pending) armStart(); return; }
    if (!S.started) return;
    // terms go stale when you walk away from the person who quoted them
    if (TALK.k) {
      const h = who(TALK.tag), p = h && h.ped;
      if (!p || p.dead || Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) > 7.5) unquote();
    }

    stepSim(dt);
    if (!live()) return;
    driveRoster(dt);
    driveDecker(dt);
    if (V.steak && V.steak.visible && S.t >= S.dogEatUntil) V.steak.visible = false;   // eaten

    // positional mechanics use the REAL player transform (venue-local)
    checkDetector(lx, lz);
    if (live()) checkK9(lx, lz);
  }

  // headless-safe core step (also driven by api.simShift for the gate).
  function stepSim(dt) {
    if (!S || S.ended) return;
    S.t += dt;
    if (S.t >= SHIFT_LEN) { shiftChange(); return; }   // the whistle ends the run unless you are already at the car
    releaseTick();
    // CHARGE METER: climbs while he talks in the box; freezes on the lawyer card.
    S.talking = chargeTalking() && rosterAt(S.t, S.lawyered).interrogation === "VOSS";
    if (S.talking) S.charges = Math.min(100, S.charges + dt * (100 / 900));
    // the boy gets walked to the box at t=120 (if not already released)
    if (S.t >= 120 && S.deckerLoc === "holding" && S.releaseAt == null && !S.released) { S.deckerLoc = "interrogation"; deckerToBox(); }
    // heat decay + being made
    S.heat = Math.max(0, S.heat - dt * 1.6);
    S.heatPeak = Math.max(S.heatPeak, S.heat);
    if (S.heat >= 100) { detain(); return; }
    // boards: the nameplate when the cage changes hands, the roster every 20 s
    // (once: it used to repaint and re-upload every frame of that second)
    const cage = rosterAt(S.t, S.lawyered).cage;
    if (cage !== lastCage) { drawPlate(cage); lastCage = cage; }
    const b = Math.floor(S.t / 20);
    if (b !== lastBoard) { lastBoard = b; drawRoster(S.t); }
  }

  // ROSTER-DRIVEN PED MOVEMENT — the pinned staff WALK between posts on the
  // visible shift timer (coffee pulls, cage swaps, records run, Voss to the
  // box) at a walking pace, in a straight line. handle.at() moves both pos and
  // staffPost; it is called while a body is moving and once on arrival, never
  // while he stands (so he can still turn to look at whoever is talking to him).
  // which post the roster gives him right now (a POSTS key)
  function officerPost(name, t) {
    if (awayAt(name, t)) return "COFFEE";
    switch (name) {
      case "KOWALCZYK": return "KOWALCZYK";
      case "DASILVA": return "DASILVA";
      case "BRISCO": { for (const w of STUDY) if (t >= w[0] && t < w[1]) return "WANTED"; return "BRISCO"; }
      case "REYES": return (t >= RECORDS_RUN[0] && t < RECORDS_RUN[1]) ? "RECORDS" : "REYES_DESK";
      case "VOSS": return (t >= 120 && S && !S.lawyered && !S.released && S.releaseAt == null) ? "INTERROGATION" : "VOSS_DESK";
      case "PYE": return cageClerkAt(t) === "PYE" ? "CAGE" : "PYE_DESK";
      case "MERCER": return cageClerkAt(t) === "MERCER" ? "CAGE" : "MERCER_DESK";
    }
    return null;
  }
  // is he standing at the post the roster gives him (not on his way to it)?
  function atPost(name) { return !V || V._there[name] !== false; }
  // one step toward a point; true once there
  function walkTo(cur, tx, tz, step) {
    const dx = tx - cur[0], dz = tz - cur[1], dd = Math.hypot(dx, dz);
    if (dd <= step || dd < 0.02) { cur[0] = tx; cur[1] = tz; return true; }
    cur[0] += dx / dd * step; cur[1] += dz / dd * step;
    return false;
  }
  function setPose(name, h, want) { if (h.pose && V._pose[name] !== want) { h.pose(want); V._pose[name] = want; } }
  function driveRoster(dt) {
    for (const name in V.staff) {
      const h = V.staff[name]; if (!h || !h.ped || h.ped.dead) continue;
      if (S.fetch && S.fetch.who === name) { driveFetch(h, name, dt); continue; }
      const key = officerPost(name, S.t); if (!key) continue;
      const post = POSTS[key];
      const N = V._nav[name] || (V._nav[name] = { at: key, goal: key, path: [] });
      const cur = V._cur[name] || (V._cur[name] = [post[0], post[1]]);
      if (N.goal !== key) {
        // a new post: finish the stride he is on, then the aisles from there
        const from = N.path.length ? N.path[0] : N.at;
        N.path = (N.path.length ? [from] : []).concat(lane(from, key));
        N.goal = key;
      }
      if (N.path.length) {
        V._there[name] = false;
        const p = spot(N.path[0]), dx = p[0] - cur[0], dz = p[1] - cur[1];
        if (walkTo(cur, p[0], p[1], WALK * dt)) N.at = N.path.shift();
        const done = !N.path.length;
        h.at(cur[0], cur[1], done ? post[2] : (dx || dz) ? Math.atan2(dx, dz) : undefined);
        setPose(name, h, done && SEAT[name] === key ? "sit" : "stand");
        if (done) V._there[name] = true;
      } else if (V._there[name] !== true) {
        V._there[name] = true;
        h.at(cur[0], cur[1], post[2]);
        setPose(name, h, SEAT[name] === key ? "sit" : "stand");
      } else seat(h, cur);
    }
  }
  // shoved off his spot (you walked into him): back on it, facing wherever he was facing
  function seat(h, cur) {
    const o = V.origin, p = h.ped.pos;
    if (Math.abs(p.x - o.x - cur[0]) > 0.04 || Math.abs(p.z - o.z - cur[1]) > 0.04) h.at(cur[0], cur[1]);
  }
  // THE CLERK FETCHES THE BAG. Round the south end of his desk (round YOU,
  // if you are standing in that lane), down the alley to the gate, which
  // swings in for him, to the shelf, the bag onto his shoulder, back out, the
  // gate shut behind him, and up to you at arm's length (dir 0: your row on
  // him is "Take bag").
  function fetchPath() {
    const P = CBZ.player, o = V.origin, px = P.pos.x - o.x, pz = P.pos.z - o.z;
    const z = (px > -7.6 && px < -3.2 && pz > -12.2 && pz < -10.0) ? pz + 1.25 : -11.2;
    return [[-4.2, z], [-6.6, z], [-6.6, -13.0], [-8.3, -13.0], [-10.6, -14.2]];
  }
  function driveFetch(h, name, dt) {
    const F = S.fetch, cur = V._cur[name] || (V._cur[name] = [POSTS.CAGE[0], POSTS.CAGE[1]]);
    if (!F.path) F.path = fetchPath();
    V._there[name] = false;
    setPose(name, h, "stand");
    if (F.dir === 0) { seat(h, cur); return; }       // holding it out: waiting on you
    if (F.hold > 0) { F.hold -= dt; return; }
    let tgt = F.path[F.leg];
    if (F.dir < 0 && F.leg === 0) {
      // out of the alley: the last stretch is to YOU, as far as arm's length
      // (not onto your toes). Wandered off? He waits at the end of his desk.
      const P = CBZ.player, o = V.origin, px = P.pos.x - o.x, pz = P.pos.z - o.z;
      const gap = Math.hypot(px - cur[0], pz - cur[1]);
      if (gap < 6 && px > -6.9 && pz > -11.6) {
        if (gap <= 1.35) tgt = cur;
        else tgt = [px - (px - cur[0]) / gap * 1.3, pz - (pz - cur[1]) / gap * 1.3];
      }
    }
    const dx = tgt[0] - cur[0], dz = tgt[1] - cur[1];
    const there = walkTo(cur, tgt[0], tgt[1], WALK * dt);
    h.at(cur[0], cur[1], (dx || dz) ? Math.atan2(dx, dz) : undefined);
    V.gateHeld = F.leg >= 2;                          // open from the alley in, shut once he is out of it
    if (!there) return;
    if (F.dir > 0) {
      if (F.leg < F.path.length - 1) { F.leg++; return; }
      // at the shelf: the bag comes off it onto his shoulder
      F.dir = -1; F.leg--; F.hold = 0.8;
      h.at(cur[0], cur[1], Math.atan2(-11 - cur[0], -15 - cur[1]));
      if (h.ped.char) shoulder(h.ped.char, V.duffel);
      return;
    }
    if (F.leg > 0) { F.leg--; return; }
    // out front with it
    F.dir = 0; V.gateHeld = false;
    const P = CBZ.player, o = V.origin;
    h.at(cur[0], cur[1], Math.atan2(P.pos.x - o.x - cur[0], P.pos.z - o.z - cur[1]));
    say(name, name === "MERCER" ? "E-3312. Sign for it, then it's yours." : "Transfer to the DA run, right? Sign here.");
  }
  // done at the cage: back round the desk to his post
  function fetchOver() {
    const F = S && S.fetch; if (!F) return;
    const N = V._nav[F.who];
    if (N) { N.at = "C1"; N.goal = "CAGE"; N.path = ["C1", "CAGE"]; }
    V._there[F.who] = false;
    S.fetch = null; V.gateHeld = false;
  }
  function driveDecker(dt) {
    const h = V.decker; if (!h || !h.ped || h.ped.dead) return;
    const o = V.origin, cx = h.ped.pos.x - o.x, cz = h.ped.pos.z - o.z;
    if (S.following) {
      const P = CBZ.player, dx = P.pos.x - o.x - cx, dz = P.pos.z - o.z - cz, dd = Math.hypot(dx, dz);
      if (dd > 2.2) { const sp = Math.min(3.6 * dt, dd - 2.0); h.at(cx + dx / dd * sp, cz + dz / dd * sp, Math.atan2(dx, dz)); }
      return;
    }
    const W = S.dwalk; if (!W) return;
    const cur = W.cur, tgt = W.path[0], dx = tgt[0] - cur[0], dz = tgt[1] - cur[1];
    const there = walkTo(cur, tgt[0], tgt[1], WALK * dt);
    h.at(cur[0], cur[1], (dx || dz) ? Math.atan2(dx, dz) : undefined);
    if (!there) return;
    W.path.shift();
    if (W.path.length) return;
    // arrived: sat down in the box, or stood in the lobby looking for you
    S.dwalk = null;
    const P = CBZ.player;
    h.at(cur[0], cur[1], W.face != null ? W.face : Math.atan2(P.pos.x - o.x - cur[0], P.pos.z - o.z - cur[1]));
    h.pose(W.pose || "stand");
    if (W.line) say("DECKER", W.line, 3.4);
  }

  // METAL DETECTOR — trip on an INWARD crossing (z from >8 to <8) while the
  // REAL weapon state reads a drawn gun or a held melee. Immediate heat. The
  // lamp over the arch goes red; whoever is watching says so.
  function checkDetector(px, pz) {
    if (S.prevZ === 99) { S.prevZ = pz; return; }   // first frame: seed the prior side, never trip on spawn
    const w = liveWeaponState();
    const crossedIn = S.prevZ > 8 && pz <= 8 && px > -1.6 && px < 1.6;
    if (crossedIn && armedEntry(w) && (S.t - S.detectorTrippedT) > 3) {
      S.detectorTrippedT = S.t; S.heat = Math.min(100, S.heat + 45);
      if (CBZ.sfx) CBZ.sfx("alarm");
      const eye = observed(); if (eye) say(eye, "Whoa. What's on your hip?");
      if (V.detLamp) V.detLamp.material.color.setHex(0xc8402f);
      if (S.heat >= 100) detain(eye);
    } else if (V.detLamp && (S.t - S.detectorTrippedT) > 1.5) V.detLamp.material.color.setHex(0x2fd06a);
    if (S) S.prevZ = pz;
  }
  function liveWeaponState() {
    const gg = CBZ.game || {};
    return {
      gun: !!(CBZ.cityHasGun && CBZ.cityHasGun()),
      melee: !!gg.cityMeleeWeapon,
      stowed: !!gg.cityStowedWeapon,
    };
  }

  // K-9 — carrying the stash past the pen alarms, unless REX is on the steak.
  function checkK9(px, pz) {
    if (S.dogBarkCd > 0) S.dogBarkCd -= 0.05;
    const dogD = Math.hypot(px - 0, pz - (-24));
    if (pz < -20.5 && dogD < 6.0) {
      const eating = S.t < S.dogEatUntil;
      if (k9Alarm({ duffel: S.inv.duffel, steakDeployed: S.steakDeployed, dogEating: eating })) {
        bark("WOOF! WOOF! WOOF!"); S.heat = 100; detain();
      } else if (!S.inv.duffel && S.dogBarkCd <= 0) { S.dogBarkCd = 12; S.heat = Math.min(100, S.heat + 4); if (!eating) bark("Grrrrr."); }
    }
  }

  // THE OBSERVATION GATE: an on-post officer who can actually SEE you. It
  // used to be "anyone on duty within 7 m", eyes or no eyes, so lifting a case
  // file behind a clerk's back was exactly as risky as doing it in his face.
  // Now it is CBZ.brain.perception: his cone (the archetype's), the walls and
  // the cage between you, and the dark of the flickering tube (the brain's
  // light hook). Returns the WATCHER's handle (truthy) so he is the one who
  // shouts. No brain loaded: the old 7 m disc.
  const OBS_R = 7;
  const _obsOpts = { range: OBS_R, eyeY: 1.5, targetY: 1.2 };
  function observed() {
    if (!V || !S || !CBZ.player) return null;
    const P = CBZ.player, B = CBZ.brain;
    const pa = (CBZ.city && CBZ.city.playerActor) || P;
    for (const name in V.staff) { const h = V.staff[name]; if (!h || !h.ped || h.ped.dead) continue;
      if (awayAt(name, S.t)) continue;
      if (Math.hypot(h.ped.pos.x - P.pos.x, h.ped.pos.z - P.pos.z) >= OBS_R) continue;
      if (B && B.perception && B.perception.sees) { if (B.perception.sees(h.ped, pa, _obsOpts)) return h; }
      else return h;
    }
    return null;
  }

  /* ==========================================================
     10. REGISTER — SITE venue (no police lotKind exists in towngen;
         city/police.js fronts intake at City Hall). Resolve to open
         ground clear of the built city, deterministic per seed.
     ========================================================== */
  CBZ.games.register({
    id: "police",
    title: "PRECINCT 13",
    venue: {
      site: "precinct13",
      resolve(CBZ) {
        const A = (CBZ.city && CBZ.city.arena) || CBZ._settlementArena;
        if (!A || !A.root) return null;                     // wait until the world can answer
        // THE PLANNED LOT (src/world/worldplan.js sites.precinct, paved by
        // city/precinct_site.js): downtown, its door on the street, its yard
        // beside it. The search below is only for a world with no plan.
        const PS = CBZ.cityPrecinctSite && CBZ.cityPrecinctSite();
        if (PS) return { x: PS.x, z: PS.z, bounds: PS.bounds, site: PS };
        // The world-layout expansion moved the old `A.maxX + 46` apron into
        // open sea. Resolve the whole 48x50m block against the live coast,
        // shared height oracle and placement ledger instead of trusting one
        // legacy bounds number. The scan is a fixed grid sorted nearest-first:
        // deterministic on every client and cheap (only during world build).
        const terrain = A.mapTerrain, shore = terrain && terrain.shoreAt;
        const ground = A.groundHeightAt || CBZ.cityGroundHeightAt;
        const placement = CBZ.placement;
        function boundsAt(x, z) {
          return { minX: x - 24, maxX: x + 24, minZ: z - 30, maxZ: z + 20 };
        }
        function fits(x, z) {
          const b = boundsAt(x, z);
          if (terrain && terrain.bounds && (b.minX < terrain.bounds.minX || b.maxX > terrain.bounds.maxX || b.minZ < terrain.bounds.minZ || b.maxZ > terrain.bounds.maxZ)) return false;
          if (placement && placement.isFree && !placement.isFree(b)) return false;
          const xs = [b.minX + 2, x, b.maxX - 2], zs = [b.minZ + 2, z - 5, b.maxZ - 2];
          let lo = Infinity, hi = -Infinity;
          for (let iz = 0; iz < zs.length; iz++) for (let ix = 0; ix < xs.length; ix++) {
            if (shore && +shore(xs[ix], zs[iz]) < 8) return false;
            const h = ground ? (+ground(xs[ix], zs[iz]) || 0) : 0;
            if (h < lo) lo = h; if (h > hi) hi = h;
          }
          return hi <= 0.65 && hi - lo <= 0.35;
        }
        const centerX = A.center && Number.isFinite(A.center.x) ? A.center.x : ((A.minX + A.maxX) * 0.5 || 0);
        const centerZ = A.center && Number.isFinite(A.center.z) ? A.center.z : ((A.minZ + A.maxZ) * 0.5 || 0);
        const candidates = [];
        // Preserve the old preferred side when it is genuinely valid.
        if (Number.isFinite(A.maxX) && Number.isFinite(A.minZ) && Number.isFinite(A.maxZ)) {
          candidates.push({ x: A.maxX + 46, z: (A.minZ + A.maxZ) * 0.5, rank: -1 });
        }
        const extent = 1800, step = 36;
        for (let dz = -extent; dz <= extent; dz += step) for (let dx = -extent; dx <= extent; dx += step) {
          candidates.push({ x: centerX + dx, z: centerZ + dz, rank: dx * dx + dz * dz });
        }
        candidates.sort(function (a, b) { return a.rank - b.rank || a.z - b.z || a.x - b.x; });
        for (let i = 0; i < candidates.length; i++) {
          const p = candidates[i];
          if (fits(p.x, p.z)) return { x: p.x, z: p.z, bounds: boundsAt(p.x, p.z) };
        }
        return null;                                         // retry after later land registrars
      },
    },
    build(ctx, venue) { build(ctx, venue); },
    // never break the frame loop, but never eat the reason either (api.lastError)
    update(ctx, dt) { try { update(ctx, dt); } catch (e) { if (!lastErr && window.console) console.error("[precinct13]", e); lastErr = e; } },

    /* probe surface — the numeric gate asserts THROUGH this */
    api: {
      // pure rules (the gate's truth tables run these directly)
      rules: {
        SHIFT_LEN, CASE_NO, BOND, CAGE_SHIFTS, COFFEE, RECORDS_RUN, STUDY, AWAY,
        rosterAt, cageClerkAt, awayAt, custodyCheck, bailQuote, chargeTier,
        k9Alarm, armedEntry, flickerPhaseAt,
      },
      rosterAt: (t, lawyered) => rosterAt(t, lawyered),
      custodyCheck: (caseNo, badgeTier, t, lawyered) => custodyCheck(caseNo, badgeTier, t, lawyered),
      bailQuote: (c) => bailQuote(c),
      chargeTier: (c) => chargeTier(c),
      flickerPhaseAt: (t) => flickerPhaseAt(t),
      k9Alarm: (o) => k9Alarm(o),
      armedEntry: (w) => armedEntry(w),
      liveWeaponState: () => liveWeaponState(),

      // run control + inspection (probe drives the heist headlessly)
      startRun() { armStart(); return runView(); },
      state: () => runView(),
      _state: () => S,                       // live object (mutable) for rig-and-observe
      near: () => near,
      origin: () => (V ? { x: V.origin.x, z: V.origin.z } : null),
      cast: () => (V ? { staff: Object.keys(V.staff).length, decker: !!V.decker, lou: !!V.lou, wheel: !!V.wheel, rex: !!V.rex } : null),
      // the bodies and props a rig drives and looks at (handles: .ped, .say, .at)
      who: (tag) => who(tag),
      venue: () => V,
      asks: { LOU: LOU_ASKS, DASILVA: BAIL_ASKS, KOWALCZYK: SARGE_ASKS, CAGE: CAGE_ASKS, DECKER: DECKER_ASKS, TINO: TINO_ASKS },
      quoted: () => (TALK.k && quoted(TALK.k) ? TALK.k : null),
      lastError: () => (lastErr ? String(lastErr && lastErr.stack || lastErr) : null),
      nextShift() { if (S) nextShift(); else resetWorld(); return true; },

      // advance the shift headlessly; charge meter + roster + endings step here.
      simShift(sec) {
        armStart(); const step = 0.25; let n = Math.max(0, Math.round(sec / step));
        for (let i = 0; i < n; i++) { if (S.ended) break; stepSim(step); }
        return runView();
      },
      // rig hooks for the gate (force exact conditions, then observe)
      rig(arr) { if (Array.isArray(arr)) for (const v of arr) RIGQ.push(v); return RIGQ.length; },
      seed(s) { seedRng(s); },
      set(field, val) { armStart(); if (S && field in S) { S[field] = val; return S[field]; } if (S && S.inv && field in S.inv) { S.inv[field] = val; return S.inv[field]; } return undefined; },
      // detector: run the real trip logic against a rigged weapon state
      detectorTrip(w) { return armedEntry(w); },
      // K-9: run the real alarm against a rigged fact set
      k9Trip(o) { return k9Alarm(o); },
      // the rules of each act, run at once (no walk, no reach): what a probe asserts
      act: {
        signOut: () => { armStart(); signOut(true); return runView(); },
        lift: () => { armStart(); liftBadge(); return runView(); },
        stealCase: () => { armStart(); readCase(); return runView(); },
        lawyer: () => { armStart(); slideLawyer(); return runView(); },
        steak: () => { armStart(); S.inv.steak = true; tossSteak(); return runView(); },
        bribe: () => { armStart(); S.password = true; bribe(); return runView(); },
        finish: () => { armStart(); finishRun(); return runView(); },
      },
    },
  });

  function runView() {
    if (!S) return null;
    return {
      t: S.t, timeLeft: SHIFT_LEN - S.t, clock: fmtT(SHIFT_LEN - S.t), started: S.started, ended: S.ended, ending: S.ending, endWhy: S.endWhy,
      heat: Math.round(S.heat), heatPeak: Math.round(S.heatPeak), detained: S.detained,
      charges: Math.round(S.charges), chargeTier: chargeTier(S.charges), chargesKicked: S.chargesKicked,
      talking: S.talking, lawyered: S.lawyered, bailQuote: bailQuote(S.charges),
      cash: C ? C.wallet.cash() : 0, spent: statSpent(), loanOwed: S.loanOwed,
      password: S.password, bribed: S.bribed, bailPaid: S.bailPaid, released: S.released, releasePending: S.releaseAt != null, following: S.following,
      inv: JSON.parse(JSON.stringify(S.inv)), cageOpen: S.cageOpen, pickProgress: S.pickProgress,
      steakDeployed: S.steakDeployed, dogEating: S.t < S.dogEatUntil,
      deckerLoc: S.deckerLoc, stashLoc: S.stashLoc, veteranStrikes: S.veteranStrikes,
      roster: rosterAt(S.t, S.lawyered), flicker: flickerPhaseAt(S.t), custody: S.custody.slice(),
    };
  }
})();
