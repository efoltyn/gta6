/* ============================================================
   city/millionaires.js — THE MONEYED CLASS: make the world richer for a
   rich player, and give millions of dollars something to DO.

   OWNER COMPLAINT
   ---------------
   "I got millions of dollars, make it more interesting for millionaires,
    add more millionaires."

   vips.js already puts 4 walking SUMMITS (Magnate/Don/Senator/Star/Judge)
   on the sidewalk — but that's a TINY rotating cast and it's the very TOP.
   Below them the street is all working-class civvies; the rich district
   doesn't read rich, and once you're loaded there's nothing the loaded
   actually do with each other. This file fills that gap WITHOUT touching
   vips.js / wealth.js — it builds on top of their exports.

   WHY (every piece has a felt, in-world reason)
   ---------------------------------------------
   1) MILLIONAIRES ON THE STREET — the uptown/core blocks are now lined with
      sharp-suited high-net-worth NPCs ("Tycoon" reads over the head), real
      watches/ice on them (= loot if you take them), a few SUPERCARS parked
      at the curb (Bugatti/Ferrari/Lambo), and some walking with a bodyguard.
      WHY: a rich district has to LOOK rich, and rich bodies are rich SCORES.
      Drafted from existing far civilians (zero new rigs where possible),
      capped, and released when they wander far — headcount stays flat-ish.

   2) SHAKE DOWN THE ULTRA-RICH (gunpoint) — put a drawn gun on a tycoon and
      you can demand their fortune: a HUGE payout scaled to their wealth, but
      their bodyguard squares up and it brings real heat. WHY: millions only
      mean something if there's a way to take millions — high risk, high score.

   3) THE FLEX LOOP — millionaires READ your flex/net-worth. Roll up loaded
      (high CBZ.cityFlexLevel / kingpin tier) and they nod, respect, gawk at
      your drip; roll up broke and they sneer and give you a wide berth.
      WHY: wealth should be SEEN and should change how the world treats you —
      the whole point of being rich in a city. Pure reuse of cityFlexLevel.

   4) THE CHARITY GALA + BILLIONAIRE TIER — a recurring black-tie gala in the
      core: sponsor it with a serious donation and buy a wall of RESPECT + a
      lasting flex bump (the philanthropy flex). And one tier ABOVE kingpin:
      cross $1B net worth and the city crowns you — a marquee, once-in-a-game
      recognition + a standing perk note. WHY: a goal BEYOND millions, and a
      classy money-sink that converts cash into status (what the rich buy).

   Everything DERIVES through existing systems: cityMakePed (peds.js) for the
   bodies, cityMakeCar (vehicles.js) for the supercars, the interactions
   registry (interactions.js) for every verb, cityRobPed / valuables → corpse
   & mug loot (economy.js / interact.js), CBZ.cityCrime + cityForceStars for
   heat, CBZ.cityFlexLevel + CBZ.cityEcon.wealthTier/netWorth for the read,
   CBZ.city.addCash/addRespect for payouts, CBZ.cityWealth.flexLevel data.

   GUARDED: no-ops outside city mode and whenever an export it needs is
   missing, so a missing sibling never throws.
   ============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;
  const hyp = Math.hypot;

  let _s = 424242;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }
  const ri = (a, b) => a + ((rng() * (b - a + 1)) | 0);
  const pick = (arr) => arr[(rng() * arr.length) | 0];

  function arena() { return CBZ.city && CBZ.city.arena; }
  function note(t, s) { if (CBZ.city && CBZ.city.note) CBZ.city.note(t, s); }
  function big(t) { if (CBZ.city && CBZ.city.big) CBZ.city.big(t); else note(t, 2.6); }
  // OUT OF VIEW by the engine's one rule (systems/leave.js CBZ.leave.unseen:
  // off the padded screen, behind a wall, or past the farthest a watched rig
  // is drawn), and not inside OFFSCREEN2. 80 m from the camera alone was
  // "beyond peds.js VIS range" once; the top tier draws people to 115 m and
  // holds a watched one to 200, so a cast was re-dressed, posted, teleported
  // and let go in plain sight at 80-200 m.
  function unseen(x, z) {
    if (camD2(x, z) <= OFFSCREEN2) return false;
    return !CBZ.leave || CBZ.leave.unseen({ x: x, z: z });
  }
  function camD2(x, z) {
    const c = CBZ.camera; if (!c) return 1e9;
    const dx = x - c.position.x, dz = z - c.position.z;
    return dx * dx + dz * dz;
  }
  function money(n) { n = Math.round(n || 0); return "$" + n.toLocaleString("en-US"); }
  function netWorth() { return (CBZ.cityEcon && CBZ.cityEcon.netWorth) ? (CBZ.cityEcon.netWorth() | 0) : ((g.cash || 0) + (g.cityBank || 0)); }
  function flexLevel() { return CBZ.cityFlexLevel ? (CBZ.cityFlexLevel() | 0) : 0; }
  function tierId() { return (CBZ.cityEcon && CBZ.cityEcon.wealthTier) ? (CBZ.cityEcon.wealthTier().id || "broke") : "broke"; }

  // ============================================================
  //  THE CAST — believable old/new-money silhouettes. Suits are dark luxe;
  //  valuables are the real economy.js top-tier pieces (so they LOOT right).
  //  guardChance = how often this one walks with private security.
  // ============================================================
  const SUITS = [0x14171f, 0x1b2030, 0x232021, 0x2a2530, 0x1a1d24, 0x2e2622];
  const TYCOONS = [
    { title: "Tycoon",      job: "real-estate money",     wealth: 0.97, cash: [9000, 26000], vals: ["Richard Mille", "Briefcase of Cash"], guard: 0.5,  bag: [180000, 520000] },
    { title: "Heiress",     job: "old family fortune",    wealth: 0.96, cash: [6000, 18000], vals: ["Diamond Necklace", "Designer Bag"],    guard: 0.35, bag: [150000, 420000] },
    { title: "Financier",   job: "runs a hedge fund",     wealth: 0.95, cash: [7000, 20000], vals: ["Patek Philippe", "Cash Stack"],        guard: 0.3,  bag: [160000, 460000] },
    { title: "Developer",   job: "owns the new towers",   wealth: 0.94, cash: [5000, 15000], vals: ["Omega", "Briefcase of Cash"],          guard: 0.25, bag: [120000, 360000] },
    { title: "Mogul",       job: "media empire",          wealth: 0.95, cash: [8000, 22000], vals: ["Patek Philippe", "Gold Chain"],        guard: 0.4,  bag: [170000, 480000] },
  ];
  // supercars at the curb — the richest entries in economy.js's CARS.
  const SUPERCARS = ["Bugatti Veyron", "Ferrari 488", "Ferrari Enzo", "Lamborghini Aventador", "Porsche 911 Turbo"];

  const ONE_OF = ["Falcone Saetta", "Falcone Lido", "Albion Obelisk", "Adler Massiv", "Falcone Vortice", "Vitesse Aurore", "Albion Kestrel", "Albion Menhir", "Vitesse Couronne", "Falcone Artiglio", "Albion Halcyon", "Adler Meridian"];          // and one in seven is a car there is one of

  const TARGET_TYCOONS = 9;     // how many to keep walking the rich blocks
  const TARGET_CARS = 4;        // parked supercars
  const MAX_FRESH = 7;          // hard cap on bodies WE create (vs. draft existing)
  const FAR2 = 130 * 130;       // beyond this from the camera → recycle the tycoon
  const OFFSCREEN2 = 80 * 80;   // the near floor; out of view is unseen() above

  const M = {
    inited: false, tycoons: [], cars: [], fresh: 0,
    spawnCD: 1.5, carCD: 3, scanCD: 0, flexCD: 0, galaCD: 30, gala: null,
    crowned: false, billionaireNoted: false,
  };
  CBZ.cityMillionaires = M;   // read-only peek for siblings

  // ---- district helpers: only seed the WEALTHY blocks ----------------------
  /* IN FRONTIER THE RICH LIVE WHERE THE HOUSES COST SOMETHING: Crown Hill in Rivergate, Reef Lane
     on Lantern Key, Chalet Way in Pinecrest (frontier/town_walks.js F.pavement asks the plan). Nine of
     them walked round the twenty-four lots of the first town, and nowhere else in the country. */
  const TOWNS = !!CBZ.FRONTIER, most = function () { return TOWNS ? (richHere() ? 2 : 0) : TARGET_TYCOONS; };
  function richHere() {
    const F = CBZ.frontier, P = CBZ.player && CBZ.player.pos; if (!F || !F.pavement || !P) return null;
    for (let i = 0; i < 9; i++) { const q = F.pavement(P, rng, true); if (!q) return null; if (hyp(q.x - P.x, q.z - P.z) < 120) return q; }
    return null;                                       // (not one of those streets within a look: nobody walks there for nobody)
  }
  const richBy = function (p) { const F = CBZ.frontier, q = F && F.pavement && F.pavement(p.pos, rng, true); return !!q && hyp(q.x - p.pos.x, q.z - p.pos.z) < 90; };
  function richPoint(A) {
    if (TOWNS) return richHere();
    for (let t = 0; t < 12; t++) {
      const p = A.weightedSidewalkPoint ? A.weightedSidewalkPoint(rng) : A.randomSidewalkPoint();
      const d = A.districtAt ? A.districtAt(p.x, p.z) : null;
      const rich = !d || d.kind === "core" || d.kind === "commercial" || (d.tier && d.tier >= 1.05);
      if (rich && unseen(p.x, p.z)) return p;
    }
    return A.randomSidewalkPoint();
  }
  /* A PARKED CAR STANDS IN A BAY. It was put on any lane of any road in the world, turned any way
     round: four supercars across the highways. Now it takes the place of a car that is parked at a
     kerb near you, where you do not see it change. */
  function kerbSpot() {
    const P = CBZ.player; if (!P || !P.pos || !CBZ.cityScrapCar) return null;
    const L = (CBZ.cityCars || []).filter(function (c) {
      if (!c || !c._kerbParked || c.dead || c.player || c.owned || c.stolen || c._milliCar || !c.pos) return false;
      const d = hyp(c.pos.x - P.pos.x, c.pos.z - P.pos.z); return d > 90 && d < 420 && unseen(c.pos.x, c.pos.z);
    });
    return L.length ? pick(L) : null;
  }

  // ============================================================
  //  THE OFFICE / PENTHOUSE ANCHOR (LE5 + MAGNATE-1)
  // ------------------------------------------------------------
  //  THE #1 COMPLAINT: the magnate + his detail spawned glitching in the MIDDLE
  //  OF THE STREET (weightedSidewalkPoint). That reads broken AND wrong — a man
  //  who owns the new towers belongs IN one, behind a desk on a high floor, not
  //  loitering in a traffic lane. So a fresh tycoon now spawns at a PLACE that
  //  fits his story: the flagship MEGA-TOWER penthouse (CBZ.cityMegaTower) or a
  //  core-district OFFICE lot's lobby. The point is chosen OFF-SCREEN (he never
  //  morphs into view) and carries a y on the interior SLAB so an upper-floor
  //  anchor sits him on the penthouse marble, not sunk into the terrain.
  //
  //  Returns { x, z, y, face, lot, upper } or null. y>0 + upper=true means the
  //  body must be PINNED to that y every frame (peds.js gravity-resets pos.y=0),
  //  which the per-frame park below does. All reads are feature-detected so a
  //  missing buildings.js export just falls through to the sidewalk fallback.
  // ============================================================
  function megaPenthouseAnchor() {
    if (!CBZ.cityMegaTower) return null;
    let mt = null;
    try { mt = CBZ.cityMegaTower(); } catch (e) { return null; }
    if (!mt || !mt.lot) return null;
    const lot = mt.lot, b = lot.building || {};
    // the penthouse interior slab Y — the elevator/tour landing (NOT terrain).
    const floorY = (b.home && b.home.floorY != null) ? b.home.floorY
                 : (mt.penthouseDoor && mt.penthouseDoor.y != null ? mt.penthouseDoor.y : null);
    if (floorY == null || !(floorY > 0)) return null;   // headless / no upper slab → bail to fallback
    const door = mt.penthouseDoor;
    // stand a couple of metres INSIDE the penthouse off the door landing (the door
    // is pushed +1.6 OUT along its normal, so step back inward toward the cab/loft).
    let ax, az, face;
    if (door && door.x != null) {
      const nx = door.nx || 1, nz = door.nz || 0;
      ax = door.x - nx * 3.2; az = door.z - nz * 3.2;
      face = Math.atan2(nx, nz);                     // look back out toward the door/player
    } else {
      ax = lot.cx; az = lot.cz; face = 0;
    }
    return { x: ax, z: az, y: floorY, face: face, lot: lot, upper: true };
  }
  // a core-district OFFICE lot's lobby (ground-floor door) — the second-best
  // "fits his story" spawn when the single penthouse is occupied/onscreen. Ground
  // floor, so y stays 0 (no pinning needed); we still gate it OFF-SCREEN.
  function officeLobbyAnchor(A) {
    const lots = A.lots; if (!lots || !lots.length) return null;
    // a small randomized scan so we don't always pick the same tower; first
    // off-screen office whose lobby is clear wins.
    const start = (rng() * lots.length) | 0;
    for (let s = 0; s < lots.length; s++) {
      const lot = lots[(start + s) % lots.length];
      if (!lot) continue;
      const isOffice = lot.kind === "office" || (lot.building && lot.building.office);
      if (!isOffice) continue;
      const b = lot.building; const door = b && b.door;
      const x = door && door.x != null ? door.x : lot.cx;
      const z = door && door.z != null ? door.z : lot.cz;
      if (!unseen(x, z)) continue;       // never pop into view
      const nx = door && door.nx != null ? door.nx : 0, nz = door && door.nz != null ? door.nz : 1;
      return { x: x, z: z, y: 0, face: Math.atan2(-nx, -nz), lot: lot, upper: false };
    }
    return null;
  }
  // the chooser: penthouse first (the apex story), then an office lobby. Either
  // can be null (occupied / onscreen / absent) → spawnTycoon falls back to a
  // sidewalk richPoint so tycoon spawning NEVER stalls on a sparse-office tick.
  function officeAnchor(A) {
    // don't double-book the penthouse: if a parked magnate already holds it, skip
    // straight to an office lobby for the next one.
    let penthBusy = false;
    for (let i = 0; i < M.tycoons.length; i++) {
      const r = M.tycoons[i]; if (r && r._penthouse && r.ped && !r.ped.dead) { penthBusy = true; break; }
    }
    if (!penthBusy) {
      const ph = megaPenthouseAnchor();
      if (ph && unseen(ph.x, ph.z)) { ph._penthouse = true; return ph; }
    }
    return officeLobbyAnchor(A);
  }

  function isChildPed(p) {
    if (!p) return false;
    if (p.child) return true;
    const band = p.band || (p.char && p.char.band);
    if (band && band !== "adult") return true;
    if (typeof p.ageYears === "number" && isFinite(p.ageYears) && p.ageYears < 18) return true;
    if (p.famRole === "the kid" || p._role === "kid" || p.job === "the kid") return true;
    if (CBZ.cityIsChild && CBZ.cityIsChild(p)) return true;
    if (CBZ.isProtectedActor && CBZ.isProtectedActor(p)) return true;
    return false;
  }

  // ---- drafting an existing far civilian (cheapest: zero new rigs) ----------
  function draftableCiv(p) {
    if (!p || p.dead || p.isPlayer || p.vendor || p.gang || p.kind !== "civilian") return false;
    if (isChildPed(p)) return false;
    if (CBZ.npcLife && CBZ.npcLife.placed && CBZ.npcLife.placed(p)) return false;        // (a soldier, somebody on a post, anybody with a part of his own)
    if (p.controlled || p.companion || p.recruited || p.vagrant || p._crowd || p._parked || p.inCar || p.enterT > 0) return false;
    if (p.vip || p._vipGuard || p._vipStash || p._milli || p._milliGuard) return false;
    if ((p.npcWanted | 0) || p.bounty || p.rage || p.surrender || p.reportState || p.approach || p.ko > 0) return false;
    if (p.isFamily || p.protectGang || p._clubLine || p.hostage || p.kidnapped) return false;
    if (!unseen(p.pos.x, p.pos.z)) return false;
    return true;
  }
  const WAIT = {};
  function draftBody() {
    // (roster and a phone's far records, city/peds.js THE FAR RECORD: the
    // records are the far bodies this draft is for; the one drafted is made
    // whole, his rig built, before he is dressed)
    let best = null, bw = -1;
    const look = function (p, asleep) {
      if (!draftableCiv(p) || (TOWNS && !richBy(p))) return;
      // (a record past the recycle range would be let go as soon as drafted)
      if (asleep && camD2(p.pos.x, p.pos.z) > FAR2 * 0.85) return;
      const w = (p.wealth || 0) + rng() * 0.15;     // the well-dressed read as money
      if (w > bw) { bw = w; best = p; }
    };
    if (CBZ.cityPersonsEach) CBZ.cityPersonsEach(look);
    else { const peds = CBZ.cityPeds || []; for (let i = 0; i < peds.length; i++) look(peds[i], false); }
    // (his body is made before he is woken: 55 to 130 ms of one frame, looks/tour/sh, 24 Dec 2026. WAIT: ask again shortly)
    const now = CBZ.now || 0, W = M.wait; if (W && W.p && W.p._dormant && draftableCiv(W.p) && now - W.t < 5000) best = W.p;
    if (best && best._dormant && CBZ.cityPersonAhead && !CBZ.cityPersonAhead(best)) { if (!W || W.p !== best) M.wait = { p: best, t: now }; if (now - M.wait.t < 5000) return WAIT; }
    M.wait = null;
    if (best && best._dormant && CBZ.cityPersonWake) CBZ.cityPersonWake(best);
    return best;
  }

  // ---- FIT: paint a body's torso/legs into a luxe suit (vips.js pattern) ----
  function paintFit(p, hex) {
    const ss = p.char && p.char.skinSlots; if (!ss || hex == null) return;
    const first = (arr) => (arr && arr[0] && arr[0].material && arr[0].material.color) ? arr[0].material.color.getHex() : null;
    if (!p._milliFit0) p._milliFit0 = { torso: first(ss.torso), collar: first(ss.collar), legs: first(ss.legs) };
    const paint = (arr, h) => { if (h == null) return;
      // CBZ.cityPaintSlot clones a _shared pooled material before tinting.
      // The old inline version did not, so dressing ONE actor repainted that
      // colour across the whole world (hands vs faces diverging).
      if (CBZ.cityPaintSlot) return CBZ.cityPaintSlot(arr, h);
      (arr || []).forEach((m) => { if (m) CBZ.paintMesh(m, h); }); };
    paint(ss.torso, hex); paint(ss.collar, hex); paint(ss.legs, hex); paint(ss.legsLower, hex);
  }
  function restoreFit(p) {
    const f = p._milliFit0; if (!f) return;
    const ss = p.char && p.char.skinSlots; if (!ss) { p._milliFit0 = null; return; }
    const paint = (arr, h) => { if (h == null) return;
      // CBZ.cityPaintSlot clones a _shared pooled material before tinting.
      // The old inline version did not, so dressing ONE actor repainted that
      // colour across the whole world (hands vs faces diverging).
      if (CBZ.cityPaintSlot) return CBZ.cityPaintSlot(arr, h);
      (arr || []).forEach((m) => { if (m) CBZ.paintMesh(m, h); }); };
    paint(ss.torso, f.torso); paint(ss.collar, f.collar); paint(ss.legs, f.legs); paint(ss.legsLower, f.legs);
    p._milliFit0 = null;
  }

  // ---- the LEVEL/title tag: "Tycoon" reads over the head -------------------
  function stampTag(p) {
    if (!p || !p.tag || p.dead || !CBZ.makeLabelSprite) return;
    const want = String(p._milliTitle || "");   // no level over a head (level.js cityHeadLabel)
    if (p._milliTagText === want && p.tag.material === p._milliTagMat) {
      // still keep level.js's cache in sync so its sweep doesn't fight us
      if (CBZ.cityLevel) p._lvlShown = CBZ.cityLevel(p);
      p._lvlMat = p.tag.material;
      return;
    }
    const s = CBZ.makeLabelSprite(want, { color: "#ffe08a" });
    if (!s) return;
    p.tag.material = s.material;
    p._milliTagMat = s.material; p._milliTagText = want;
    if (CBZ.cityLevel) p._lvlShown = CBZ.cityLevel(p);
    p._lvlMat = p.tag.material;
  }

  // ---- casting a tycoon ----------------------------------------------------
  function castTycoon(p, def) {
    if (isChildPed(p)) return;
    // (what he had and did before: he gets it back when the part goes to somebody else. The same accountant was cast three times in half a minute,
    // and carried the last one's money and trade about with him)
    p._milliWas = { cash: p.cash | 0, job: p.job, wealth: p.wealth, vals: p.valuables };
    p._milli = def;
    p._milliTitle = def.title;
    p._milliBag = ri(def.bag[0], def.bag[1]);     // the fortune you shake them down for
    p.archetype = def.title === "Heiress" ? "heiress" : "tycoon"; p.affluent = true; p.job = def.job; p.wealth = def.wealth;
    p.aggr = 0.18;                                  // money doesn't brawl
    p.cash = ri(def.cash[0], def.cash[1]);
    p.valuables = def.vals.slice();                 // economy.js top tiers → loot
    p._drip = null; p._dripKey = null;              // bling.js re-mirrors any worn ice
    p.baseSpeed = 1.45;                             // an unhurried stroll
    p.snitch = 0.35;                                // they DO call it in
    paintFit(p, pick(SUITS));
    if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p);
    // PERMANENT IDENTITY (city/identity.js, feature-detected). Unlike vips.js's
    // 4 fixed slots cycling 1-at-a-time through 5 archetypes, up to
    // TARGET_TYCOONS(9) tycoons walk SIMULTANEOUSLY off only 5 TYCOONS defs, so
    // several live bodies can share one def at once — identity can't live on
    // the def (that would collide two concurrent "Tycoon"s into one id). Each
    // cast is its own individual: mint a fresh identity every time, stamped on
    // the ped so peds.js's death hook (a separate task) can find it via
    // p._identityId.
    if (CBZ.cityIdentities && CBZ.cityIdentities.register) {
      const rec = CBZ.cityIdentities.register("tycoon", p.name || def.title, { title: def.title, job: def.job });
      p._identityId = rec.id;
    }
  }
  function castGuard(q) {
    if (isChildPed(q)) return;
    q._milliGuard = true; q.controlled = true;   // we drive it every frame (vips.js guard pattern)
    q.kind = "security"; q.archetype = "security"; q.job = "close protection";
    q.valuables = [];
    q.aggr = 0.9; q.armed = true; q.weapon = "Pistol"; q.ammo = 40;
    q.hp = q.maxHp = 150; q.baseSpeed = 2.2; q.snitch = 0; q.fear = 0;
    // (far off, and nobody sees him: his suit is cut a piece at a time)
    if (CBZ.cityRedressSoon || CBZ.cityRedressPed) (CBZ.cityRedressSoon || CBZ.cityRedressPed)(q);
    else paintFit(q, 0x12141a);
    if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(q);
  }

  function recordTycoon(p, guard, anchor) {
    const rec = { ped: p, guard: guard || null };
    if (anchor) { rec._officeAt = anchor; rec._penthouse = !!anchor._penthouse; }
    M.tycoons.push(rec);
  }

  // ---- PERMANENT DEATH: retire this tycoon's identity, announce, snapshot --
  // Same shape as vips.js's retireIdentity: idempotent against identity.js's
  // own markDead no-op AND against the onDeathRegister callback below (in case
  // peds.js's cityKillPed hook — a separate task this wave — fires markDead
  // directly via p._identityId before our own scan observes p.dead).
  function retireTycoonIdentity(p) {
    const R = CBZ.cityIdentities;
    if (!R || !R.markDead || !p || !p._identityId) return;
    const before = R.get(p._identityId);
    if (!before || before.status === "dead") return;     // already processed
    const rec = R.markDead(p._identityId, { killedBy: null });
    if (!rec) return;
    rec.finalLevel = CBZ.cityLevel ? CBZ.cityLevel(p) : 0;
    rec.finalLoot = (p.cash || 0) + (p._milliBag || 0);
    if (!rec._milliAnnounced) {
      rec._milliAnnounced = true;
      const title = (p._milliTitle) || rec.title || "Tycoon";
      big("" + title + " " + (rec.name || "") + " has been killed, their fortune is up for grabs, and a new face fills the rich list.");
    }
  }
  // death callback for kind 'tycoon' — registered so the identity still flips
  // to dead/announced exactly once even if peds.js's cityKillPed hook reaches
  // markDead before our own per-frame scan does (whichever fires first wins;
  // the other's announce is a no-op via rec._milliAnnounced).
  if (CBZ.cityIdentities && CBZ.cityIdentities.onDeathRegister) {
    CBZ.cityIdentities.onDeathRegister("tycoon", function (rec) {
      if (rec._milliAnnounced) return;
      rec._milliAnnounced = true;
      big("" + (rec.title || "Tycoon") + " " + (rec.name || "") + " has been killed, their fortune is up for grabs, and a new face fills the rich list.");
    });
  }

  function spawnTycoon() {
    const A = arena(); if (!A || !A.root || !CBZ.cityPeds) return false;
    const def = pick(TYCOONS);
    let p = draftBody(); if (p === WAIT) return null;
    let madeFresh = false;
    let anchor = null;                                 // set only for fresh bodies we place
    if (!p) {
      if (M.fresh >= MAX_FRESH || !CBZ.cityMakePed) return false;
      // FRESH BODY → spawn him at his OFFICE/PENTHOUSE, not the street. The office
      // anchor (penthouse slab or a core office lobby) is the story-correct WHERE;
      // it gracefully returns null when none is off-screen this tick, so we fall
      // back to a sidewalk richPoint and tycoon spawning never stalls.
      anchor = officeAnchor(A);
      const sp = anchor || richPoint(A);
      if (!sp || !unseen(sp.x, sp.z)) return false;
      try {
        p = CBZ.cityMakePed(sp.x, sp.z, rng, { wealth: 0.95, archetype: def.title === "Heiress" ? "heiress" : "tycoon", affluent: true });
        if (!p) return false;
        A.root.add(p.group); CBZ.cityPeds.push(p); M.fresh++; madeFresh = true;
        // lift onto the interior slab if this is an UPPER-floor (penthouse) anchor —
        // peds.js gravity-resets pos.y, so the per-frame park re-pins it; this just
        // gets the first rendered frame right (no one-frame floor-of-the-world pop).
        if (anchor && anchor.upper && anchor.y > 0) p.pos.y = anchor.y;
        if (anchor && anchor.face != null && p.group) p.group.rotation.y = anchor.face;
        // anchor his identity to the tower so that IF he's ever drafted into the
        // ambient brain (aigoals.js) he gravitates home rather than wandering off —
        // his job IS this building. _digs (home) sticks for the penthouse owner;
        // _jobLot is the workplace. (The per-frame park is the authority either way,
        // so these are just belt-and-suspenders for a brain hand-off.)
        if (anchor && anchor.lot) { p._jobLot = anchor.lot; if (anchor.upper) p._digs = anchor.lot; }
      } catch (e) { return false; }
    }
    castTycoon(p, def);
    if (anchor) {
      p._officeAt = anchor;                            // the per-frame park reads this
      // LE5 — TIE HIS WEALTH TO THE MONEY LEDGER. When his tower carries a real
      // NPC account (wallet.js), let the fortune you shake him down for REFLECT
      // that ledger: a man parked atop a money-laden building is a fatter mark
      // than the floor sets by default. Pure READ of CBZ.cityNpcAcct (the contract
      // marks it read-only) — never seeds, never touches ownership, so companies.js
      // / housing.js state is untouched. Feature-detected; missing wallet = no-op.
      if (CBZ.cityNpcAcct && anchor.lot) {
        const till = CBZ.cityNpcAcct(anchor.lot) | 0;
        if (till > 0) {
          // a meaningful slice of the building's cash, floored to the def's bag so
          // the loot never reads SMALLER for sitting on money.
          p._milliBag = Math.max(p._milliBag || 0, Math.min(1500000, Math.round(till * 0.6)));
          p._milliLedgerLot = anchor.lot;              // for the size-up flavor line
        }
      }
    }
    // a private bodyguard for some of them: prefer drafting another far body
    let want = false;
    if (rng() < def.guard) want = true;
    recordTycoon(p, null, anchor); if (want) M.owed = { rec: M.tycoons[M.tycoons.length - 1], t: CBZ.now || 0 };      // (his man comes in a later step)
    return true;
  }
  // the bodyguard he was promised; true: that is settled
  function sendGuard(O) {
    const rec = O.rec, p = rec.ped, anchor = rec._officeAt || null; if (!p || p.dead || M.tycoons.indexOf(rec) < 0 || rec.guard || (CBZ.now || 0) - O.t > 30000) return true;
    {
      const q = draftBody(); if (q === WAIT) return false; let guard = null;
      if (q && q !== p) {
        castGuard(q);
        if (unseen(q.pos.x, q.pos.z) && unseen(p.pos.x, p.pos.z)) {
          q.pos.set(p.pos.x + (rng() - 0.5) * 3, p.pos.y || 0, p.pos.z - 2);
          // a guard placed AT an upper-floor principal must ride the same slab Y,
          // else he stands in mid-air below the penthouse (the park re-pins both).
          if (anchor && anchor.upper && anchor.y > 0) q.pos.y = anchor.y;
        }
        guard = q;
      }
      rec.guard = guard;
    }
    return true;
  }

  function releaseTycoon(rec, hard) {
    const p = rec.ped;
    if (p && !p.dead) {
      p._milli = null; p._milliTitle = null; p._milliBag = 0; p._milliTagText = null; p._milliTagMat = null;
      restoreFit(p);
      p.archetype = "resident"; p.affluent = false; p.state = "walk"; p.path = null; p.pause = 0.4 + rng();
      const was = p._milliWas; if (was) { p.cash = Math.min(p.cash | 0, was.cash); p.job = was.job; p.wealth = was.wealth; if (p.valuables && p.valuables.length) p.valuables = was.vals || []; p._milliWas = null; }
      p._lvlShown = -1; p._lvlMat = null; p._drip = null; p._dripKey = null;
      p._officeAt = null;                              // stop parking him; back to street life
      if (p.pos && p.pos.y > 0.1) p.pos.y = 0;         // drop off any upper slab so he doesn't float
      if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(p);
    }
    const q = rec.guard;
    if (q && !q.dead) {
      q._milliGuard = false; q.controlled = false; q.rage = null;
      q.kind = "civilian"; q.archetype = "resident";
      // null, not "between jobs" — the owner named this exact string as the thing
      // that is wrong with the cast. A released escort goes back to the role
      // caster and gets an occupation.
      q.job = null; q.armed = false; q.weapon = null; q.aggr = 0.22;
      q.state = "walk"; q.path = null; restoreFit(q);
      if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(q);
    }
  }

  // ---- bodyguard driving: trail the principal, fight anyone raging at it ----
  function driveGuard(rec, dt) {
    const p = rec.ped, q = rec.guard;
    if (!q || q.dead) { rec.guard = null; return; }
    if (q._ladder) return;                 // "Drop the gun!" (city/ladder.js) owns him
    q.fear = 0; q.alarmed = 0; q.surrender = false;
    if (q.armed && q.ammo < 4) q.ammo = 40;
    // is anyone (incl. the player) a live threat to the principal?
    let th = q.rage && !q.rage.dead ? q.rage : null;
    if (!th) {
      if (camD2(p.pos.x, p.pos.z) > 80 * 80) return;
      const peds = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds || [];
      for (let i = 0; i < peds.length; i++) {
        const o = peds[i];
        if (!o || o.dead || o === q || o === p) continue;
        if (o.rage === p && hyp(o.pos.x - p.pos.x, o.pos.z - p.pos.z) < 22) { th = o; break; }
      }
      if (!th && p._milliThreat && !p._milliThreat.dead && p._milliThreatT > 0) th = p._milliThreat;
    }
    if (th) {
      q.rage = th; q.state = "fight";
      q.target.set(th.pos.x, 0, th.pos.z); q.path = null;
      return;
    }
    if (q.rage) q.rage = null;
    // hold a trailing post just behind the principal
    const h = p.group ? p.group.rotation.y : 0;
    const fx = p.pos.x - Math.sin(h) * 2.0 + Math.cos(h) * 1.1;
    const fz = p.pos.z - Math.cos(h) * 2.0 - Math.sin(h) * 1.1;
    const d = hyp(fx - q.pos.x, fz - q.pos.z);
    if (d > 50 && unseen(q.pos.x, q.pos.z) && unseen(fx, fz)) {
      q.pos.set(fx, 0, fz); q.path = null;
    } else if (d > 1.3) {
      q.state = "walk"; q.path = null; q.pause = 0; q.target.set(fx, 0, fz);
    } else { q.state = "idle"; q.speed = 0; q.target.set(q.pos.x, 0, q.pos.z); }
  }

  // ============================================================
  //  PARK THE MAGNATE AT HIS OFFICE (MAGNATE-1)
  // ------------------------------------------------------------
  //  A spawned-fresh tycoon carries _officeAt (his penthouse slab or office
  //  lobby). While the player is FAR, we HOLD him there — idle pose, no stroll
  //  path, pinned to the anchor x/z AND (for an upper floor) re-pinned to the
  //  interior slab Y every frame, because peds.js gravity-resets pos.y=0 in its
  //  brain (order 34); THIS runs at 35.8, AFTER the brain, so the pin is what the
  //  frame renders — he stands ON the penthouse marble, never sinks to terrain.
  //  His bodyguard parks beside him on the same slab.
  //
  //  We RELEASE him to the existing stroll/flex/shakedown loop only when the
  //  player has actually REACHED him: within OFFSCREEN2 horizontally AND (for a
  //  penthouse) up on his floor (player pos.y near anchor.y — i.e. they took the
  //  elevator up). That makes meeting/robbing a penthouse magnate a real act —
  //  you go to him — and a ground-floor office magnate releases the instant you
  //  walk up, exactly as a sidewalk tycoon would. Returns true if it parked him
  //  (caller then SKIPS driveGuard's trailing logic for this frame).
  // ============================================================
  function parkAtOffice(rec, dt) {
    const anchor = rec._officeAt; const p = rec.ped;
    if (!anchor || !p || p.dead) return false;
    // a tycoon mid-interaction (raging, fleeing a shakedown, in a fight, fearful,
    // or already "entering" a building) is NOT parked — let his own brain run so
    // the rob/flee/guard-fight plays out uninterrupted.
    if (p.rage || p.state === "flee" || p.state === "fight" || (p.fear || 0) > 1 || (p.enterT || 0) > 0 || p._milliShaken) return false;

    const PA = CBZ.city && CBZ.city.playerActor;
    let reached = false;
    if (PA && !PA.dead) {
      const ddx = PA.pos.x - anchor.x, ddz = PA.pos.z - anchor.z;
      const near = (ddx * ddx + ddz * ddz) <= OFFSCREEN2;
      // upper-floor: also require the player to be ON the floor (elevator-arrived);
      // ground-floor office: anchor.y≈0 so the height test passes trivially.
      const onFloor = !anchor.upper || Math.abs((PA.pos.y || 0) - (anchor.y || 0)) < 3.0;
      reached = near && onFloor;
    }
    if (reached) return false;   // player is here → hand him to the normal loop

    // HOLD: pin to the anchor, idle pose, no stroll path. (pos IS group.position in
    // peds.js, so setting pos here is what renders this frame.)
    p.pos.x = anchor.x; p.pos.z = anchor.z;
    if (anchor.upper && anchor.y > 0) p.pos.y = anchor.y; else p.pos.y = 0;
    if (anchor.face != null && p.group) p.group.rotation.y = anchor.face;
    p.state = "idle"; p.speed = 0; p.path = null; p.pause = Math.max(p.pause || 0, 0.5);
    if (p.target) p.target.set(anchor.x, 0, anchor.z);

    // his guard parks at his shoulder on the same slab (no trailing wander).
    const q = rec.guard;
    if (q && !q.dead) {
      q.fear = 0; q.alarmed = 0; q.surrender = false; if (q.rage) q.rage = null;
      if (q.armed && q.ammo < 4) q.ammo = 40;
      q.pos.x = anchor.x + 1.3; q.pos.z = anchor.z - 0.6;
      q.pos.y = (anchor.upper && anchor.y > 0) ? anchor.y : 0;
      if (anchor.face != null && q.group) q.group.rotation.y = anchor.face;
      q.state = "idle"; q.speed = 0; q.path = null;
      if (q.target) q.target.set(q.pos.x, 0, q.pos.z);
    }
    return true;
  }

  // ============================================================
  //  SUPERCARS at the curb
  // ============================================================
  function spawnSupercar() {
    const A = arena();
    if (!A || !CBZ.cityMakeCar || !CBZ.cityEcon || !CBZ.cityEcon.carByName) return false;
    if (TOWNS) return false;                             // (Frontier's stand in its own streets and yards: frontier/towns.js, carlots.js)
    const old = kerbSpot(); if (!old) return false;
    let model = CBZ.cityEcon.carByName(pick(rng() < 0.15 ? ONE_OF : SUPERCARS)); if (!model) return false;
    if (CBZ.cityEcon.free && !CBZ.cityEcon.free(model)) model = CBZ.cityEcon.carByName(pick(SUPERCARS));
    try {
      const x = old.pos.x, z = old.pos.z, heading = old.heading || 0, v = !!old.vertical;
      CBZ.cityScrapCar(old);
      const c = CBZ.cityMakeCar(x, z, heading, v, model, 0);
      if (!c) return false;
      c._kerbParked = true;
      c.v = 0; c.vx = 0; c.vz = 0; c.dwell = 9999;   // parked, not driving
      c._parked = true; c._milliCar = true;
      M.cars.push(c);
      return true;
    } catch (e) { return false; }
  }

  // ============================================================
  //  THE FLEX LOOP — millionaires READ your wealth & react
  // ------------------------------------------------------------
  //  Roll up loaded (high flex / top tier) → nods + envy gawks. Roll up broke
  //  → a sneer and a wide berth. Pure read of cityFlexLevel + wealthTier.
  // ============================================================
  function flexRead(dt) {
    M.flexCD -= dt; if (M.flexCD > 0) return;
    M.flexCD = 2.4;
    const PA = CBZ.city && CBZ.city.playerActor; if (!PA || PA.dead) return;
    const flex = flexLevel();
    const tid = tierId();
    const loaded = flex >= 6 || tid === "millionaire" || tid === "rich" || tid === "kingpin" || tid === "billionaire";
    const broke = flex < 1 && (tid === "broke" || tid === "hustler");
    let n = 0;
    for (let i = 0; i < M.tycoons.length && n < 2; i++) {
      const rec = M.tycoons[i]; const p = rec.ped;
      if (!p || p.dead || p.rage || p.fear > 1 || p.enterT > 0) continue;
      const d = hyp(p.pos.x - PA.pos.x, p.pos.z - PA.pos.z);
      if (d > 14 || d < 2) continue;
      if (camD2(p.pos.x, p.pos.z) > 60 * 60) continue;
      if (rng() < 0.4) continue;
      // turn to look at the player; brief stand-still using the brain's chatT
      p.group.rotation.y = Math.atan2(PA.pos.x - p.pos.x, PA.pos.z - p.pos.z);
      p.chatT = Math.max(p.chatT || 0, 1.4 + rng() * 1.6);
      p.reactCD = Math.max(p.reactCD || 0, 7);
      if (rng() < 0.35) {
        if (loaded) note("" + (p._milliTitle || "A tycoon") + " gives you a respectful nod, they know real money.", 2.0);
        else if (broke) note("" + (p._milliTitle || "A tycoon") + " looks you up and down and steps wide.", 2.0);
      }
      n++;
    }
  }

  // ============================================================
  //  THE CHARITY GALA — sponsor it: cash → respect + lasting flex.
  //  A money-sink that converts millions into the one thing the rich can't
  //  steal: standing. Surfaces as a zone interaction at a core point.
  // ============================================================
  function galaSpot() {
    const A = arena(); if (!A) return null;
    // anchor it near a clubbing/core lot if we can find one, else a core point
    for (const l of A.shopLots || []) {
      if (l.kind === "club" && l.building && l.building.door) {
        return { x: l.building.door.x, z: l.building.door.z };
      }
    }
    const p = richPoint(A);
    return p ? { x: p.x, z: p.z } : null;
  }
  function galaDonation() {
    // scaled to net worth so it stays a real bite for the loaded (elastic sink)
    const nw = netWorth();
    return Math.max(50000, Math.round(nw * 0.04 / 1000) * 1000);
  }
  function sponsorGala() {
    const amt = galaDonation();
    if ((g.cash || 0) < amt) {
      if ((g.cityBank || 0) >= amt && CBZ.city && CBZ.city.addCash) {
        // pull from the vault automatically
        g.cityBank -= amt;
      } else {
        note("The gala needs " + money(amt) + " on hand to headline. Come back richer.", 2.6);
        return;
      }
    } else {
      if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(-amt); else g.cash = Math.max(0, (g.cash || 0) - amt);
    }
    const resp = Math.max(40, Math.min(400, Math.round(amt / 4000)));
    if (CBZ.city && CBZ.city.addRespect) CBZ.city.addRespect(resp);
    // a lasting philanthropy flex bump — route through wealth.js so it is also
    // PERSISTED (a bare += is lost on the next reload); fall back to the raw
    // bump if wealth.js isn't loaded.
    if (CBZ.cityAddFlex) CBZ.cityAddFlex(2);
    else g.cityFlexBonus = (g.cityFlexBonus || 0) + 2;
    g.cityMilliGala = (g.cityMilliGala || 0) + 1;
    big("You headline the Charity Gala · " + money(amt) + " donated. The city's elite raise a glass to you.");
    note("+" + resp + " respect · the philanthropist's flex sticks.", 2.8);
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.shake) CBZ.shake(0.2);
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    M.galaCD = 90 + rng() * 60;   // the gala moves on; comes back later
  }

  // ============================================================
  //  THE BILLIONAIRE TIER — a goal ABOVE millions. Cross $1B net worth and
  //  the city crowns you, once. A standing recognition (and a note that the
  //  marquee — the Spire / apex purchase — is now within reach).
  // ============================================================
  const BILLION = 1000000000;
  function checkBillionaire() {
    if (M.crowned) return;
    const nw = netWorth();
    if (nw >= BILLION) {
      M.crowned = true; g.cityBillionaire = true;
      big("BILLIONAIRE. The whole city knows your name now, you're not rich, you OWN this place.");
      note("There's nothing left to prove with money. Buy the marquee. Run the skyline.", 3.4);
      if (CBZ.sfx) CBZ.sfx("coin"); if (CBZ.shake) CBZ.shake(0.4);
    } else if (!M.billionaireNoted && nw >= BILLION * 0.5) {
      M.billionaireNoted = true;
      note("Half a billion. The billionaire's club is in sight · " + money(BILLION - nw) + " to go.", 3.0);
    }
  }

  // ============================================================
  //  INTERACTIONS — registered once into the interaction registry.
  // ============================================================
  function isTycoon(p) { return !!(p && p._milli && !p.dead && !isChildPed(p)); }

  function shakeDown(p, ctx) {
    if (!isTycoon(p) || CBZ.cityPocketsBlocked?.(p)) return;
    if (p._milliShaken) { note((p.name || "They") + " has nothing left to give.", 1.8); return; }
    const PA = CBZ.city && CBZ.city.playerActor;
    const rec = M.tycoons.find((r) => r.ped === p);
    const guard = rec && rec.guard;
    const held = !!(ctx && ctx.held);
    // A LIVE BODYGUARD RIGHT THERE: he does not pay, he calls for him. The
    // guard runs the demand ladder (kind "security", CBZ.brain.demand) on the
    // man with the gun: "Drop the gun!" — put it away and it is over, point
    // it at him (or keep it out) and he opens fire. (When you already hold the
    // tycoon as a hostage, they have no choice but to pay.)
    if (!held && guard && !guard.dead && hyp(guard.pos.x - p.pos.x, guard.pos.z - p.pos.z) < 20) {
      if (CBZ.citySay) CBZ.citySay(p, "Security!", null, { secs: 1.8, force: true });
      p.fear = 4; p.state = "flee"; if (CBZ.cityFleeFrom && PA) CBZ.cityFleeFrom(p, PA.pos.x, PA.pos.z);
      if (CBZ.cityCrime) CBZ.cityCrime(90, { x: p.pos.x, z: p.pos.z, type: "armed-robbery" });
      if (!(CBZ.cityLadder && CBZ.cityLadder.begin(guard, "security", { armed: !!guard.armed }))) { p._milliThreat = PA; p._milliThreatT = 12; }
      return;
    }
    // they pay. A huge score scaled to their fortune.
    const bag = p._milliBag || 200000;
    p._milliShaken = true; p.robbed = true; p.valuables = p.valuables || [];
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(bag); else g.cash = (g.cash || 0) + bag;
    big("You shook down the " + (p._milliTitle || "tycoon") + " — " + money(bag) + ".");
    note("The ultra-rich pay to make you disappear. Cops will be looking.", 2.6);
    // real heat: this is grand extortion of a high-profile mark
    if (CBZ.cityCrime) CBZ.cityCrime(170, { x: p.pos.x, z: p.pos.z, type: "armed-robbery" });
    if (!held) {
      p.fear = 5; p.state = "flee"; if (CBZ.cityFleeFrom && PA) CBZ.cityFleeFrom(p, PA.pos.x, PA.pos.z);
    }
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
  }
  CBZ.cityMilliShakeDown = shakeDown;

  function registerInteractions() {
    const I = CBZ.interactions; if (!I || !I.register) return;
    // GUNPOINT-only: demand a tycoon's fortune (huge score, big heat).
    I.register("ped:civ", {
      id: "milli-shakedown", needsPockets: true, slot: "i", prio: 80, bad: true, needsGunDrawn: true,
      canShow: (p) => isTycoon(p) && !p._milliShaken,
      label: (p) => "Shake down " + money(p._milliBag || 0),
      onSelect: shakeDown,
    });
    // THE CHARITY GALA zone: walk up and sponsor it.
    I.registerZone({
      id: "milli-gala", thumb: true, near: 3.4, kind: "milli-gala", radius: 5.5, prio: 7,
      find: function () {
        if (!M.gala) return null;
        if ((M.galaCD || 0) > 0) return null;        // between galas
        return { x: M.gala.x, z: M.gala.z, pos: { x: M.gala.x, y: 0, z: M.gala.z } };
      },
      options: [{
        id: "milli-gala-sponsor", slot: "e", prio: 10,
        label: () => "Sponsor " + money(galaDonation()),
        onSelect: () => sponsorGala(),
      }],
    });
    if (I.describe) I.describe("milli-gala", () => ({ label: "Charity Gala", note: "Donate big · buy the city's respect" }));
  }

  // ============================================================
  //  PER-FRAME — order 35.8 (just after vips.js at 35.7).
  // ============================================================
  let _milliAcc = 0;
  CBZ.onThird(35.8, function (dt) {
    if (g.mode !== "city") return;
    const A = arena(); if (!A || !CBZ.cityPeds || !CBZ.cityPeds.length) return;
    if (CBZ.citySpawnDraining) return;   // wait until the roster is whole

    if (!M.inited) {
      M.inited = true;
      registerInteractions();
      M.gala = galaSpot();
      M.galaCD = 8;     // first gala opens shortly after load
    }
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim()) return;

    // Cheap anchor.upper Y-pin every frame (peds.js resets pos.y=0 in its brain)
    for (let i = 0; i < M.tycoons.length; i++) {
      const rec = M.tycoons[i]; const p = rec.ped, anchor = rec._officeAt;
      if (!p || p.dead || !anchor || !anchor.upper || !(anchor.y > 0)) continue;
      if (p.rage || p.state === "flee" || p.state === "fight" || (p.fear || 0) > 1 || (p.enterT || 0) > 0 || p._milliShaken) continue;
      p.pos.y = anchor.y;
      if (rec.guard && !rec.guard.dead) rec.guard.pos.y = anchor.y;
    }

    _milliAcc += dt || 0;
    if (_milliAcc < 0.2) return;
    dt = _milliAcc;
    _milliAcc = 0;

    // 1) MAINTAIN the millionaire population (drop far/dead, top up gradually)
    M.scanCD -= dt;
    if (M.scanCD <= 0) {
      M.scanCD = 0.5;
      for (let i = M.tycoons.length - 1; i >= 0; i--) {
        const rec = M.tycoons[i]; const p = rec.ped;
        const gone = !p || (CBZ.cityPeds.indexOf(p) < 0);
        const dead = p && p.dead;
        // the PENTHOUSE magnate is a DESTINATION, not a wanderer — he STAYS atop
        // his tower however far the player roams, so riding up to meet (or rob) him
        // always finds him home. He's only recycled if dead/gone, or once SPENT
        // (shaken — he's fled, purpose served). Ground-floor office-lobby magnates
        // (a spawn-location fallback, not a fixed destination) AND street tycoons
        // still recycle on distance so the walking cast keeps rotating near you.
        const anchored = p && rec._officeAt && rec._officeAt.upper && !p._milliShaken;
        const far = p && !dead && !anchored && camD2(p.pos.x, p.pos.z) > FAR2 && rng() < 0.25;
        // a shaken/robbed one has served its purpose — let it wander off when far
        const spent = p && p._milliShaken && unseen(p.pos.x, p.pos.z);
        if (gone) { M.tycoons.splice(i, 1); continue; }
        if (p && isChildPed(p)) { releaseTycoon(rec, true); M.tycoons.splice(i, 1); continue; }
        if (dead) {
          // leave the body as loot; retire the identity PERMANENTLY (a fresh
          // tycoon promoted on next spawnTycoon() is a brand-new individual —
          // see castTycoon's identity mint above) then drop our live record.
          retireTycoonIdentity(p);
          M.tycoons.splice(i, 1);
          continue;
        }
        if (far || spent) {
          if (unseen(p.pos.x, p.pos.z)) { releaseTycoon(rec, false); M.tycoons.splice(i, 1); }
        }
      }
    }
    M.spawnCD -= dt;
    if (M.spawnCD <= 0) {
      M.spawnCD = 1.2 + rng();
      if (M.owed) { if (sendGuard(M.owed)) M.owed = null; else M.spawnCD = 0.2; }
      else if (M.tycoons.length < most() && spawnTycoon() === null) M.spawnCD = 0.2;
    }

    // 2) supercars at the curb
    M.carCD -= dt;
    if (M.carCD <= 0) {
      M.carCD = 4 + rng() * 4;
      // prune dead/gone cars from our list
      for (let i = M.cars.length - 1; i >= 0; i--) {
        const c = M.cars[i];
        if (!c || c.dead || (CBZ.cityCars && CBZ.cityCars.indexOf(c) < 0)) M.cars.splice(i, 1);
      }
      if (M.cars.length < TARGET_CARS) spawnSupercar();
    }

    // 3) park office/penthouse magnates while the player is away, else drive
    //    bodyguards; decay threat memory; keep the tag fresh
    for (let i = 0; i < M.tycoons.length; i++) {
      const rec = M.tycoons[i]; const p = rec.ped;
      if (!p || p.dead) continue;
      if (p._milliThreatT > 0) p._milliThreatT -= dt;
      // a fresh magnate HOLDS at his office until the player reaches him; if parked
      // this frame, the park already posted his guard, so skip the trailing driver.
      const parked = rec._officeAt ? parkAtOffice(rec, dt) : false;
      if (!parked && rec.guard) driveGuard(rec, dt);
      if (camD2(p.pos.x, p.pos.z) < 70 * 70) stampTag(p);
    }

    // 4) the flex loop + gala timer + billionaire watch
    flexRead(dt);
    if (M.galaCD > 0) M.galaCD -= dt;
    checkBillionaire();
  });
})();
