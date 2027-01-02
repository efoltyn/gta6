/* ============================================================
   city/mode.js — the CITY (GTA-style) game mode.

   Owns the shared CBZ.city namespace (money / respect / kills / the
   player-as-actor), chains CBZ.floorAt onto the flat city ground, runs
   stamina, and registers the mode descriptor (build / reset /
   objective). Sibling city/* modules augment CBZ.city with the wanted
   system, careers, shops, peds, cops, vehicles, death and HUD.

   It reuses the entire engine: the character rig, procedural animation,
   movement, vertical physics (enterable buildings), and the third-person
   camera — exactly like survival mode does.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const g = CBZ.game;

  // the player presented as a uniform "actor" so combat/peds treat it like an NPC
  const playerActor = {
    isPlayer: true,
    get pos() { return CBZ.player.pos; },
    get group() { return CBZ.playerChar.group; },
    get hp() { return CBZ.player.hp; },
    set hp(v) { CBZ.player.hp = v; },
    get dead() { return CBZ.player.dead; },
  };

  let baseFloor = null;     // the floorAt that existed before the city wrapped it

  // CONSERVATIVE urgency filter: a note that matches stays LOUD on the centre
  // flash; everything else routes to the quiet left feed. Tuned to keep genuine
  // danger/health/heat warnings prominent (car on fire, starving, wanted, a hit
  // squad, getting busted, an active deadline) while demoting ambient chatter.
  const NOTE_URGENT = /⚠|on fire|burning|starv|hungry|wanted|busted|jail|cops?|police|hit squad|drive-?by|hostile|warn|danger|surrender|bleeding|critical|dying|deadline|escape|robbed|alarm|shootout|ambush/i;

  // FOURTH-WALL FILTER (owner directive): no prose is allowed to hover in the
  // world. Ambient NARRATION toasts —
  // a stranger "saw that", "reported you", a "Traffic stop nearby", a rival gang
  // "moving into" a district, a soldier who "defected"/"seized control", a
  // bouncer barking at someone ELSE in the line, chapter-rank flavor — all break
  // immersion. Because EVERY origin file funnels through city.note(), we drop
  // these categories at this single chokepoint so no per-file edits are needed.
  // Tuned to suppress only AMBIENT narration: player-triggered feedback (Bought/
  // Sold/Equipped/Looted/Job accepted/heat/money) and URGENT danger still pass.
  // NOTE: this MUST run before the NOTE_URGENT test — "reported you" etc. embed
  // "police"/"cops", which NOTE_URGENT would otherwise promote to a centre flash.
  const NOTE_FOURTH_WALL = new RegExp([
    // --- witnesses / snitching (peds.js, jewelry.js) ---
    // TWO ENTRIES HERE WERE EMOJI, AND REMOVING THE EMOJI BROKE THE REGEX.
    // Commit ea61ace ("Remove every emoji from the game") rewrote
    //     "🗣️",  "👀.*(saw|spun around|made)"
    // as
    //     "",    ".*(saw|spun around|made)"
    // The first left an EMPTY ALTERNATIVE in the joined pattern
    // (`...|Reported:||.*(saw...`), and an empty alternative matches the empty
    // string at position 0 of EVERY input — so NOTE_FOURTH_WALL.test(anything)
    // was `true`, phoneWorthy() returned false on line 103 for every message in
    // the game, and city.note / city.big / phoneNotify / cityFeed all silently
    // deleted 100% of their traffic. The whole game was mute.
    // The second lost its 👀 anchor and became a bare wildcard: ".*made" ate
    // "you're MADE!", "homemade", any sentence containing "saw". Both are
    // restored to what they were guarding — the witness-narration phrasing —
    // with word boundaries instead of an emoji.
    "saw that", "reported you", "pointed you out", "Reported:",
    "\\bspun around\\b", "\\b(?:saw|made) you\\b", "is a narc", "rival-affiliated",
    // --- traffic flavor (vehicles.js) ---
    "Traffic stop", "ticketed", "fleeing the police", "running from (the )?police",
    // --- gang movement / ambient gang life (turf.js, gangs.js) ---
    "is moving into", "defected", "seized (control of|a block|a turf)", "earned .*(pip|rank|stripe)",
    // --- buyers / dealing ambience that just narrates NPC intent (careers.js) ---
    "coming to score", "(buyer|buyers).*(coming|is coming|are coming)",
    "is a regular now", "Word on the street",
    // --- bouncer barks about OTHER guests in the line (club.js) ---
    "bouncer waves a sharp-dressed guest", "turned away at the rope",
    // --- shopkeeper / store ambience (citystaff.js, companies.js feed direct) ---
    "Line out the door",
  ].join("|"), "i");

  // CATEGORY throttle: ambient chatter (witnesses snitching, traffic stops,
  // service dispatch) embeds a UNIQUE ped name each time, so the exact-string
  // de-dup never catches the flood. Bucket each non-urgent note into a category
  // and rate-limit per bucket — flavor survives, the spam dies. cooldowns in ms.
  const NOTE_CAT_CD = { witness: 4500, traffic: 8000, dispatch: 6000, loot: 1500, _default: 1200 };

  // KEYBIND/CONTROL-LEGEND filter (PHONE_NOTIS_V2): "[E] Pay …", "[1-5] piece,
  // LMB place", "press [Z]" are interface mechanics — a real phone never pushes
  // them. They are dropped from the campaign handset at this chokepoint (the
  // interact/hint surfaces own that job).
  const NOTE_KEYBIND = /\[[A-Za-z0-9/\- ]{1,7}\]|\bLMB\b|\bRMB\b|Shift\+|\bWASD\b|\b(?:press|click|tap|hold)\s+(?:(?:the|a)\s+)?(?:[A-Z0-9]|key|button|screen|mouse|trigger)\b/i;

  // A phone is not a replacement for every old toast. Only information that a
  // real contact, bank, dispatcher or newsroom would actually send belongs in
  // it. Moment-to-moment mechanics stay visual/audible (the pickup sound, the
  // weapon in-hand, a guard animation, the cash counter changing) instead of
  // becoming a backlog of "Picked up", "Blocked" and "Equipped" messages.
  const NOTE_PHONE_IMPORTANT = new RegExp([
    // money that affects an account/obligation, not every loose-cash pickup
    "bank", "deposit", "withdr(?:aw|ew)", "account", "loan", "mortgage",
    "payment", "payout", "payroll", "refund", "transfer", "wired",
    "foreclos", "rent due", "tax bill", "insurance",
    // assignments and direct threats
    "contract (?:accepted|complete|completed|failed|blown|paid)",
    "assignment", "dispatch", "bounty", "hit squad", "ambush",
    // public-safety/city news
    "wanted", "police", "swat", "airstrike", "lockdown", "raid",
    "gang war", "civil war", "coup", "reconquest", "partition",
    "warlord", "earthquake", "storm warning", "terror", "shootout",
    // durable world-state changes
    "property", "deed", "home (?:bought|sold|lost)", "business (?:bought|sold)",
  ].join("|"), "i");
  const NOTE_PHONE_MECHANICAL = /\b(?:picked up|recovered|looted|equipped|blocked|winded|guard (?:broken|recovered)|armor gone|wide open|caught him|finished|executed|reloading|dry|combo|headshot|kill ?streak)\b/i;
  const NOTE_PHONE_META = /\b(?:NPC|HUD|UI|reticle|crosshair|respawn(?:ing)?|game over|tutorial|keybind|hotbar|controller|keyboard|mouse|frame ?rate|FPS|first[- ]person|third[- ]person)\b/i;

  function phoneWorthy(msg, opts, headline) {
    const s = String(msg == null ? "" : msg).trim();
    if (!s || NOTE_KEYBIND.test(s) || NOTE_PHONE_META.test(s) || NOTE_FOURTH_WALL.test(s)) return false;
    opts = opts || null;
    // An explicitly named in-world source/app is an authored communication.
    // Generic compatibility labels are not real senders and get classified.
    const from = opts && opts.from != null ? String(opts.from).trim() : "";
    const realSender = from && !/^(?:status|alert|system|objective|messages?)$/i.test(from);
    if (realSender || (opts && opts.app && !/^(?:system|status)$/i.test(String(opts.app)))) return true;
    if (NOTE_PHONE_MECHANICAL.test(s)) return false;
    if (NOTE_PHONE_IMPORTANT.test(s)) return true;
    // big() is the authored headline channel. Keep genuine headlines, but not
    // combat-mechanic shouts that happened to use it historically.
    return !!headline;
  }
  CBZ.cityPhoneWorthy = phoneWorthy;
  function noteCategory(msg) {
    if (/saw that|reported you|Reported:|👀|🗣️/i.test(msg)) return "witness";
    if (/Traffic stop|🚓|🎫|ticketed|fleeing the police|🚨/i.test(msg)) return "traffic";
    if (/dispatched|🚒|🚑/i.test(msg)) return "dispatch";
    if (/Picked up|Looted|\+\$|cash/i.test(msg)) return "loot";
    return "_default";
  }

  function routeLegacyCityPhone(msg, opts, urgent) {
    if (typeof CBZ.cityPhoneNotify !== "function") return null;
    const s = String(msg || "");
    const supplied = opts || null;
    let app = supplied && supplied.app;
    let from = supplied && supplied.from;
    if (!app || !from) {
      if (/bank|deposit|withdr(?:aw|ew)|account|loan|mortgage|payment|payroll|transfer|wired|foreclos|insurance/i.test(s)) {
        app = app || "bank"; from = from || "Meridian Trust";
      } else if (/contract|assignment|dispatch|bounty|hit squad|ambush/i.test(s)) {
        app = app || "missions"; from = from || "Dispatch";
      } else if (/wanted|police|swat|manhunt|lockdown|raid|shootout/i.test(s)) {
        app = app || "news"; from = from || "Scanner";
      } else {
        app = app || "news"; from = from || "City Desk";
      }
    }
    return CBZ.cityPhoneNotify({ app: app, from: from, text: s, priority: urgent ? 2 : 0 });
  }

  const city = {
    built: false,
    arena: null,
    playerActor,
    stats: { topMoney: 0, topKills: 0 },

    floorAt(x, z) { return (g.mode === "city" && city.arena) ? city.arena.groundHeightAt(x, z) : 0; },

    // ---- money ----
    addCash(n) { g.cash = Math.max(0, (g.cash || 0) + n); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); if (CBZ.cityWorldMarkDirty) CBZ.cityWorldMarkDirty(); else if (CBZ.cityWorldCommit) CBZ.cityWorldCommit(); return g.cash; },
    canAfford(n) { return (g.cash || 0) >= n; },
    spend(n) { if ((g.cash || 0) < n) return false; g.cash -= n; if (CBZ.cityHudDirty) CBZ.cityHudDirty(); if (CBZ.cityWorldCommit) CBZ.cityWorldCommit(); return true; },

    // ---- respect (street cred) ----
    addRespect(n) { g.respect = Math.max(0, (g.respect || 0) + n); if (CBZ.cityHudDirty) CBZ.cityHudDirty(); if (CBZ.cityWorldMarkDirty) CBZ.cityWorldMarkDirty(); else if (CBZ.cityWorldCommit) CBZ.cityWorldCommit(); },

    // ---- kills (leaderboard) ----
    // Respect is earned UP the ladder (sizeup.js): pass the victim and the
    // street pays out by THEIR level vs yours — dropping a boss makes a name,
    // stomping a level-1 nobody earns nothing. No victim → the old flat +2.
    addKill(victim) {
      g.kills = (g.kills || 0) + 1;
      const r = CBZ.cityKillRespect ? CBZ.cityKillRespect(victim) : 2;
      if (r > 0) city.addRespect(r); else if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    },

    // Legacy callers still use note(), but city prose now has one destination:
    // an in-world sender/app on the phone. Sounds, animation and the minimal
    // numeric/icon HUD carry immediate mechanics; nothing writes a centre hint,
    // toast or left-side feed.
    note(msg, sec, opts) {
      if (!msg) return;
      // A person's quoted words never become a phone push or a HUD line: they
      // belong over the speaker's head (CBZ.citySay). Shape test shared with
      // systems/hud.js.
      if (CBZ.hudIsSpoken && CBZ.hudIsSpoken(msg)) return;
      const force = !!(opts && opts.urgent);
      if (!phoneWorthy(msg, opts, false)) return;
      if (CBZ.cityCampaignActive && CBZ.cityCampaignActive()) {
        // Campaign information belongs to the player's phone. The closed phone
        // only buzzes; prose never floats over the world.
        if (!CBZ.campaignUI || !CBZ.campaignUI.notify) return;
        if (CBZ.CONFIG && CBZ.CONFIG.PHONE_NOTIS_V2) {
          const s = String(msg);
          // The same 4th-wall drop the ambient path runs below — world
          // narration never reaches the handset either.
          if (NOTE_FOURTH_WALL.test(s) || NOTE_PHONE_META.test(s)) return;
          // Keybinding/control-legend prose ("[E] Pay …", "LMB place") is UI
          // mechanics, not something a person would text — never a phone push.
          if (NOTE_KEYBIND.test(s)) return;
          // Callers can name the in-world sender/app:
          //   city.note(msg, sec, { from: "Zillow", app: "messages" })
          // Unnamed notes are auto-classified (money → Bank, police →
          // Scanner, …) so no push ever reads as a game-system voice.
          if (opts && (opts.app || opts.from) && CBZ.phoneNotify) {
            CBZ.phoneNotify({ app: opts.app, from: opts.from, text: s, priority: force ? 2 : 0, meta: { source: "city.note" } });
          } else {
            CBZ.campaignUI.notify("auto", opts && opts.from, s, { source: "city.note", urgent: force });
          }
          return;
        }
        CBZ.campaignUI.notify("personal", "FIELD PHONE", String(msg));
        return;
      }
      // FOURTH-WALL DROP: neither the world nor the handset accepts these.
      if (NOTE_FOURTH_WALL.test(msg) || NOTE_PHONE_META.test(msg) || NOTE_KEYBIND.test(msg)) return;
      const now = (CBZ.now != null ? CBZ.now : performance.now());   // ms
      const urgent = force || NOTE_URGENT.test(msg);
      // ---- category throttle BEFORE the phone ----
      // Witness/traffic/dispatch chatter carries a unique ped name each time, so
      // the exact-string de-dup can't see the repeat. Gate by category cooldown
      // and, when we drop a flooded note, ask the feed to bump a "(xN)" counter
      // on the matching row instead of letting it stack new rows.
      const cat = noteCategory(msg);
      const cd = NOTE_CAT_CD[cat] || NOTE_CAT_CD._default;
      const catT = (city._catT || (city._catT = {}));
      if ((now - (catT[cat] || -9999)) < cd) return;
      catT[cat] = now;
      // de-dup fallback: drop an identical message seen within ~1.2s. Only the
      // _default bucket relies on this now; the others are already cooled above.
      if (cat === "_default" && msg === city._lastNote && (now - (city._lastNoteT || -9999)) < 1200) return;
      city._lastNote = msg; city._lastNoteT = now;
      routeLegacyCityPhone(msg, opts, urgent);
    },
    big(msg) {
      if (CBZ.hudIsSpoken && CBZ.hudIsSpoken(msg)) return;
      if (!phoneWorthy(msg, null, true)) return;
      const s = String(msg);
      const bankish = /[+\-]?\$\s?[\d,]|\bPAID\b|\bDEPOSIT|\bPAYOUT|\bLOAN\b|\bMORTGAGE\b/i.test(s);
      const scannerish = /wanted|police|swat|manhunt|busted|surrender|curfew|lockdown|airstrike/i.test(s);
      if (CBZ.cityCampaignActive && CBZ.cityCampaignActive()) {
        if (!CBZ.campaignUI || !CBZ.campaignUI.notify) return;
        if (CBZ.CONFIG && CBZ.CONFIG.PHONE_NOTIS_V2 && CBZ.phoneNotify) {
          // Headline channel → the phone's News app (City Desk), except money
          // headlines, which read as Bank pushes ("$X received"), and control
          // legends, which are UI mechanics and never a push at all.
          if (NOTE_KEYBIND.test(s)) return;
          // police-flavored headlines read from the Scanner app, not the paper
          CBZ.phoneNotify(bankish
            ? { app: "bank", text: s, meta: { source: "city.big" } }
            : { app: "news", from: scannerish ? "Scanner" : null, text: s, priority: 1, meta: { source: "city.big" } });
          return;
        }
        CBZ.campaignUI.notify("news", "CITY DESK", String(msg));
        return;
      }
      if (typeof CBZ.cityPhoneNotify === "function") {
        CBZ.cityPhoneNotify(bankish
          ? { app: "bank", from: "Liberty Bank", text: s }
          : { app: "news", from: scannerish ? "Scanner" : "City Desk", text: s });
      }
    },

    forEachActor(fn) {
      if (!CBZ.player.dead) fn(playerActor);
      const p = CBZ.cityPeds; for (let i = 0; i < p.length; i++) if (!p[i].dead) fn(p[i]);
      const c = CBZ.cityCops; for (let i = 0; i < c.length; i++) if (!c[i].dead) fn(c[i]);
    },
  };
  CBZ.city = city;

  /* AND EVERY CITY BOX AFTER THE BUILD. The stamp in build() only reaches
     what the build itself registered. Half the city registers its solids
     LATER, while you play it: the elevators and the climbable fire escapes
     (city/elevators.js builds them on the first city frame), the metro's
     streamed tiles (city/metro.js fabDone), the walk-in fit-outs, demolition
     remnants, debris. None of those carried _city, so after one visit to
     Gang City they stayed solid in every other game, with the city hidden:
     the city has content in the slice cells that overlap the disaster
     island's coordinates (src/city/slice_manifest.js), and any of those
     late boxes stood on the island with nothing drawn. Rule: a box pushed
     while the game is IN the city belongs to the city. Every push site goes
     through Array push (CBZ.colliderAdd/AddMany included), so the list's own
     push carries the stamp, installed once, when the city is built. */
  let stampedList = null;
  function stampLaterCityBoxes() {
    const L = CBZ.colliders;
    if (!L || stampedList === L) return;
    stampedList = L;
    const prev = L.push;
    Object.defineProperty(L, "push", { configurable: true, writable: true, value: function () {
      if (g.mode === "city") {
        for (let i = 0; i < arguments.length; i++) {
          const c = arguments[i];
          if (c && typeof c === "object") c._city = true;
        }
      }
      return prev.apply(this, arguments);
    } });
  }

  // Resolve the chosen origin / returning save coordinates BEFORE buildCity()
  // calls streamBegin(startX, startZ), so non-downtown starts (President at the
  // Mansion, Racer at the Speedway, Pilot at Fort Brandt / Airport, Captain at
  // the Harbor, or returning saves elsewhere) boot ONE slice instead of double-
  // building downtown + origin before Frame 1.
  function resolveBootStreamOrigin(game) {
    const C = CBZ.CITY || { center: { x: 0, z: -700 } };
    const fallback = { x: C.center.x, z: C.center.z };
    if (!game) return fallback;
    if (game.escapedConvict) return fallback;
    const SL = CBZ.SLICES || {};
    const picked = game.cityOrigin || "exec";
    // Returning player with a saved lastPos for the SAME origin (not switching
    // to a different story card, and not explicitly picking a Pilot aircraft):
    // boot directly at their saved coordinates.
    const saved = CBZ.cityContinuePoint?.(game);
    if (saved) return { x: saved.x, y: Number.isFinite(saved.y) ? saved.y : 0, z: saved.z, resume: true };
    const gov = CBZ.frontier && CBZ.frontier.government;                       // (another map, another place for the same house)
    if (picked === "president" && gov) return { x: gov.execmansion[0], z: gov.execmansion[1] };
    if (picked === "president" && SL.estate) return { x: SL.estate.x, z: SL.estate.z };
    if (picked === "captain" && SL.harbor) return { x: SL.harbor.x, z: SL.harbor.z };
    if (picked === "racer") {
      const wo = (CBZ.worldOff && CBZ.worldOff("speedway")) || { dx: 0, dz: 0 };
      return { x: 490 + wo.dx, z: -350 + wo.dz };
    }
    if (picked === "pilot") {
      // a map that declares its own air start flies every pick from there
      // (city/origins.js tryAirborne)
      const AS = CBZ.CITY && CBZ.CITY.airStart;
      if (AS && Number.isFinite(AS.x) && Number.isFinite(AS.z)) return { x: AS.x, z: AS.z };
      const pl = String((CBZ.cityOriginPlane && CBZ.cityOriginPlane()) || game.cityOriginPlane || "");
      if (/B-?2|Spirit|F-?35|B-?52|AH-?64|UH-?60|A400|Apache|Black Hawk/i.test(pl) && SL["fort-brandt"]) {
        return { x: SL["fort-brandt"].x, z: SL["fort-brandt"].z };
      }
      return { x: 0, z: -120 };
    }
    if (CBZ.CITY && CBZ.CITY.playerSpawn === "airport") return { x: 0, z: -120 };
    return fallback;
  }

  // (a build that can stop, and so is reset below: config.js CBZ.steps)
  const build = CBZ.steps(function* () {
    if (city.built) return;
    // every program the live scene already needs starts linking on the GPU
    // now, behind the build (core/fxwarm.js)
    if (CBZ.shaderQueueWorld) { try { CBZ.shaderQueueWorld(); } catch (e) { console.error("[shader queue]", e); } }
    // ... and the people's: the driver takes them one after the other, and a person is
    // not shown before all of his are linked (entities/pedinstance.js). Asked for here,
    // behind the sky and before there is a world to ask for, they have the build to do it in
    if (CBZ.peopleWarmSteps && CBZ.cityOutfitFor) { try { yield* CBZ.peopleWarmSteps(); } catch (e) { console.error("[people warm]", e); } }
    const colStart = CBZ.colliders ? CBZ.colliders.length : 0;
    const platStart = CBZ.platforms ? CBZ.platforms.length : 0;
    const bootOrigin = resolveBootStreamOrigin(g);
    // Authored workers are registered during world construction. The live
    // roster isn't theirs until the following population reset.
    city.buildingArena = true;
    try { city.arena = yield* CBZ.stepped(CBZ.buildCity, CBZ, [bootOrigin.x, bootOrigin.z]); }
    finally { city.buildingArena = false; }
    yield;
    // CITY SLICES (core/slice.js): drop what was drawn past the keep circle
    // before the batch pass ever sees it. No-op without ?slice=.
    if (CBZ.slice && CBZ.slicePrune) {
      if (CBZ.bootStep) CBZ.bootStep("city:slice");
      try { yield* CBZ.stepped(CBZ.slicePrune, CBZ, [city.arena.root, colStart, platStart]); } catch (e) { console.error("[slice prune]", e); }
    }
    // CITY COLLIDER STAMP: the airport rect (x -370..290, z -280..40) — and
    // potentially other city content — OVERLAPS the prison arena's coordinate
    // space around the origin. The meshes hide on mode switch but these AABBs
    // stayed live, so jail rooms had invisible force fields (parked airliners,
    // jet-bridge props) once the campaign started building the city before
    // prison. Stamp everything the city build registered; the shared collide
    // resolver skips stamped boxes outside city mode.
    if (CBZ.colliders) {
      for (let i = colStart; i < CBZ.colliders.length; i++) {
        const c = CBZ.colliders[i];
        if (c && typeof c === "object") c._city = true;
      }
    }
    stampLaterCityBoxes();
    baseFloor = CBZ.floorAt || null;
    // _city marks this wrapper so reset()'s reinstall check below never captures
    // it back into baseFloor. Without the marker, reset() set baseFloor to this
    // very function and every non-city floorAt call recursed to a stack overflow
    // (the prison leg after a city visit crashed the update loop every frame:
    // mouse-look still ran but WASD no longer moved the player).
    /* systems/solidground.js OWNS CBZ.floorAt. The city declares the field it
       was built on and stops there — no wrapper, no capture, no _city marker,
       and therefore none of the recursion the marker existed to prevent. */
    CBZ.registerGroundBase("city", function (x, z) { return city.arena.groundHeightAt(x, z); });
    city.built = true;
  });
  city.build = build;

  /* THE HELD THINGS HAVE A LENS OF THEIR OWN. The gun, the hands, the phone and
     the paper hang on the camera, are drawn last and over a wiped depth buffer
     (systems/fpsmode.js); all they need of the near plane is not to be cut open
     by it. For their sake it stood at 0.1 m in the whole of first person, and a
     phone's depth buffer then tells nothing thinner than 13 mm apart at 150 m,
     54 mm at 300: whole streets of facades traded pixels behind the gun sight.
     Now a mesh that draws nothing goes before them (order 998) and puts the
     close lens in the camera, and one after them all puts the world's back. A
     projection is sent again whenever the shader program changes, so the two
     have a program nothing else has. */
  const HELD_NEAR = 0.1;
  let heldA = null, heldZ = null;
  const _worldP = new THREE.Matrix4(), _heldP = new THREE.Matrix4();
  let heldIn = false;
  function heldLens() {
    if (heldA) return;
    const g0 = new THREE.BufferGeometry();
    g0.setAttribute("position", new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    const m0 = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, depthTest: false, transparent: true, fog: false });
    m0.name = "held-lens"; m0.customProgramCacheKey = function () { return "held-lens"; };
    const make = function (order, fn) {
      const q = new THREE.Mesh(g0, m0);
      q.name = "held-lens"; q.frustumCulled = false; q.renderOrder = order; q.userData.dynamic = true; q.onBeforeRender = fn;
      CBZ.camera.add(q); return q;
    };
    heldA = make(998, function (r, sc, cam) {
      if (cam !== CBZ.camera || heldIn) return;
      // the same picture: only the two numbers that hold the near plane change
      const n = HELD_NEAR, f = cam.far, e = _heldP.copy(_worldP.copy(cam.projectionMatrix)).elements;
      e[10] = -(f + n) / (f - n); e[14] = -2 * f * n / (f - n);
      cam.projectionMatrix.copy(_heldP); heldIn = true;
      r.clearDepth();
    });
    heldZ = make(1e7, function (r, sc, cam) {
      if (cam === CBZ.camera && heldIn) { cam.projectionMatrix.copy(_worldP); heldIn = false; }
    });
  }
  (CBZ.drawBehindCard || (CBZ.drawBehindCard = [])).push(function () { heldLens(); return [heldA]; });
  // is anything held at the eye this frame?
  function heldThings() {
    const kids = CBZ.camera ? CBZ.camera.children : null;
    if (kids) for (let i = 0; i < kids.length; i++) {
      const k = kids[i];
      if (k !== heldA && k !== heldZ && k.visible && !k.isLight && k.type !== "AudioListener" && !k.isAudio) return true;
    }
    return false;
  }

  /* HOW MUCH ROOM THE LENS HAS, and so how far out its near plane may stand.
     A phone's depth buffer has 2^24 steps and spends them by 1/near: at 0.2 m
     two layers of a facade 10 mm apart begin to trade pixels at 150 m, 20 mm
     apart at 212, both inside what a phone shows; at 0.45 they hold to 225 and
     320. The chase camera hangs metres behind you, a man's own eye is as far
     from the wall as his shoulders keep it, and in the open nothing is near
     either. So: the nearest solid, floor, person or car round the lens, over
     what the corner of the picture reaches farther than its middle, in steps,
     down at once, up when it has stayed clear for half a second. A room keeps
     0.2: nothing in it is far enough off to flicker. Only the eye itself goes
     down to 0.1 (a wall at your shoulder, lying in the road); the chase camera
     is held 0.25 m off everything (systems/camera.js). A cabin begins 0.3 m
     from the driver's eye (city/view.js): 0.15 leaves its corners whole. */
  const LENS = [0.1, 0.2, 0.3, 0.45], _near = [];
  let lensAt = 1, lensT = 0;
  let _lensTick = 0, _lensStaticR = 1e9, _lensActorHit = false;
  let _lensSX = NaN, _lensSY = NaN, _lensSZ = NaN;
  let _lensAX = NaN, _lensAY = NaN, _lensAZ = NaN;
  function lensNearList(L, cx, cy, cz, R) {
    if (!L) return false;
    for (let i = 0; i < L.length; i++) {
      const p = L[i] && L[i].pos;
      if (p && Math.abs(p.x - cx) < R && Math.abs(p.z - cz) < R && Math.abs(p.y + 1 - cy) < 2.5) return true;
    }
    return false;
  }
  function lensNearCar(cx, cy, cz, R) {
    const cg = CBZ.carGrid;
    if (cg && cg.cellIndex && cg.bucket) {
      const gx0 = cg.cellIndex(cx - R), gx1 = cg.cellIndex(cx + R);
      const gz0 = cg.cellIndex(cz - R), gz1 = cg.cellIndex(cz + R);
      for (let gx = gx0; gx <= gx1; gx++) {
        for (let gz = gz0; gz <= gz1; gz++) {
          const cell = cg.bucket(gx, gz);
          if (cell && lensNearList(cell, cx, cy, cz, R)) return true;
        }
      }
      if (lensNearList(CBZ.carSleepList, cx, cy, cz, R)) return true;
      return false;
    }
    return lensNearList(CBZ.cityCars, cx, cy, cz, R);
  }
  function lensNear(dt) {
    const cam = CBZ.camera, c = cam.position, P = CBZ.player, eye = !!(CBZ.fpsActive && CBZ.fpsActive());
    if (CBZ.carFpActive && CBZ.carFpActive()) { lensAt = 1; lensT = 0; return 0.15; }
    const t = Math.tan((cam.fov || 60) * Math.PI / 360) / (cam.zoom || 1), K = Math.max(1.3, Math.sqrt(1 + t * t * (1 + cam.aspect * cam.aspect)));
    const top = LENS[3] * K, low = eye ? 0 : 1;
    let r = top, most = 3;
    const tick = (++_lensTick & 3) === 0;
    if (!P || !P.pos) r = 0;
    else if (CBZ.camEnclosed && CBZ.camEnclosed(eye ? dt || 0.016 : 0) > 0.05) most = 1;
    if (r && most) { const f = CBZ.floorAt ? +CBZ.floorAt(c.x, c.z, c.y) || 0 : P.pos.y; if (c.y - f < r) r = Math.max(0, c.y - f); }
    if (r && CBZ.queryCollidersNear) {
      const sdx = c.x - _lensSX, sdy = c.y - _lensSY, sdz = c.z - _lensSZ;
      if (tick || isNaN(_lensSX) || sdx * sdx + sdy * sdy + sdz * sdz > 0.15 * 0.15) {
        _lensSX = c.x; _lensSY = c.y; _lensSZ = c.z;
        const L = CBZ.queryCollidersNear(c.x, c.z, top, _near) || _near;
        let r2 = top * top;
        for (let i = 0; i < L.length; i++) {
          const q = L[i]; if (!q) continue;
          const dx = Math.max(q.minX - c.x, 0, c.x - q.maxX), dz = Math.max(q.minZ - c.z, 0, c.z - q.maxZ), dy = Math.max(q.y0 != null ? q.y0 - c.y : 0, 0, q.y1 != null ? c.y - q.y1 : 0), d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < r2) r2 = d2;
        }
        _lensStaticR = Math.sqrt(r2);
      }
      if (_lensStaticR < r) r = _lensStaticR;
    }
    if (most > 1 && r >= LENS[2] * K) {
      const ch = CBZ.playerChar;
      if (eye ? ch && ch.riding : (Math.abs(P.pos.x - c.x) < 1.1 && Math.abs(P.pos.z - c.z) < 1.1 && Math.abs(P.pos.y + 1 - c.y) < 2.5)) most = 1;                  // (your own mount's neck; your own back)
      else {
        const adx = c.x - _lensAX, ady = c.y - _lensAY, adz = c.z - _lensAZ;
        if (tick || isNaN(_lensAX) || adx * adx + ady * ady + adz * adz > 0.35 * 0.35) {
          _lensAX = c.x; _lensAY = c.y; _lensAZ = c.z;
          const pedsL = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds;
          _lensActorHit = lensNearList(pedsL, c.x, c.y, c.z, 1.1) || lensNearCar(c.x, c.y, c.z, 3.6);
        }
        if (_lensActorHit) most = 1;
      }
    }
    let k = low; while (k < most && r >= LENS[k + 1] * K - 1e-6) k++;
    if (k < lensAt) { lensAt = k; lensT = 0; } else if (k > lensAt) { lensT += dt || 0.016; if (lensT > 0.5 || lensAt < low) { lensAt = k; lensT = 0; } } else lensT = 0;
    return LENS[lensAt];
  }

  /* AND IN THE AIR. It stood at 0.75 m whatever one flew, for the sake of nothing: the lens hangs 15 to 35 m behind an
     aircraft. A buffer that begins at 0.75 tells two level surfaces h apart from H above them only out to h x 8.4 million / H
     metres: the painted ground of a base, four and a half centimetres over the land, was undecided in 48 to 95 of a hundred
     of its pixels from 614 m up, the whole base boiling between sand and asphalt all the way in (owner, 2026-12-23, from the
     B-2). So: a third of the way to his own machine, less the nearer the ground or a wall comes, in steps, down at once
     and up after half a second. Under a parachute, in the cockpit and in a door it is 0.75 as ever.
       lens: metres from the lens to him; clear: metres of air round the lens */
  const AIR = [0.75, 2, 4, 8]; let airAt = 0, airT = 0;
  CBZ.airNear = function (lens, clear) { const r = Math.min(lens * 0.3, clear * 0.7); let k = 0; while (k < 3 && r >= AIR[k + 1]) k++; return AIR[k]; };
  function airNear(dt) {
    const c = CBZ.camera.position, P = CBZ.player, p = P && P.pos; let want = AIR[0];
    if (p && !(CBZ.fpsActive && CBZ.fpsActive()) && !(CBZ.cockpitViewActive && CBZ.cockpitViewActive())) {
      const lens = Math.hypot(c.x - p.x, c.y - p.y, c.z - p.z); let clear = c.y - (CBZ.floorAt ? +CBZ.floorAt(c.x, c.z, c.y) || 0 : 0);
      if (clear > 0 && lens * 0.3 >= AIR[1] && CBZ.queryCollidersNear) {
        const R = AIR[3] / 0.7, L = CBZ.queryCollidersNear(c.x, c.z, R, _near) || _near;
        for (let i = 0; i < L.length; i++) { const q = L[i]; if (!q) continue; const dx = Math.max(q.minX - c.x, 0, c.x - q.maxX), dz = Math.max(q.minZ - c.z, 0, c.z - q.maxZ), dy = Math.max(q.y0 != null ? q.y0 - c.y : 0, 0, q.y1 != null ? c.y - q.y1 : 0), d = Math.hypot(dx, dy, dz); if (d < clear) clear = d; }
      }
      want = CBZ.airNear(lens, clear);
    }
    const k = AIR.indexOf(want); if (k < airAt) { airAt = k; airT = 0; } else if (k > airAt) { if ((airT += dt || 0.016) > 0.5) { airAt = k; airT = 0; } } else airT = 0;
    return AIR[airAt];
  }

  // ---- lighting override: re-aim the sun + shadow box onto the far-off city
  //      (daynight.js @2 and survival's override @93 both run first; we sit
  //      after them at @94 and take over whenever city mode is active). ----
  // The shared rig owns colour, intensity, bounce, aiming and shadow bounds.
  // Keeping a second private set of city keyframes here made the final result
  // depend on whether mode.js or gfx.js happened to write last.
  CBZ.onAlways(94, function (dt) {
    const jail = !!(CBZ.jailHost && CBZ.jailHost.on);       // (its own lamps and its own dark, but this country's air over the wall)
    if (g.mode !== "city" && !jail) return;
    const A = city.arena; if (!A) return;
    // Fog is atmospheric depth over the REAL coast, terrain and buildings.
    // AIRBORNE IS AN ALTITUDE, NOT A VEHICLE (a plane, a heli, a chute, a
    // freefall), and THE AIR IS AROUND THE EYE, NOT THE BODY (a lens hung far
    // above a body on the ground sees the airborne range too). How far a
    // clear day sees from up there, 4200 m skimming the roofs to 11 km at
    // 760 m and above, is core/sight.js's: ONE answer that the fog, the far
    // plane, the streamer, farcull and every scatter read, so nothing can be
    // built, shown or swapped inside the picture (owner 2026-10-11: "I don't
    // like things spawning in view"). sightPublish also refreshes the shared
    // near/far hand-over uniforms for this frame.
    // The fog is the AIR: it ends at sight's `horizon`, which is `far` except
    // on a phone in the air, where `far` (what the phone stands as itself)
    // stops at 1800 m and the air opens with the eye's height (core/sight.js).
    const SG = CBZ.sightPublish();
    const airborne = SG.airborne && !SG.onHill;
    if (CBZ.scene.fog) { CBZ.scene.fog.near = SG.near; CBZ.scene.fog.far = SG.horizon; }
    if (CBZ.camera) {
      // Distant landmarks (Mount Mercy, the metro HLOD tiles) get projection
      // room past the fog through SG.camFar; precision stays with the near
      // plane, not the far one.
      const wantFar = SG.camFar;
      // A 0.1m near plane paired with a 2800m flight far plane throws away
      // most depth precision. At altitude the 0.42m land/sea separation then
      // quantises to the same value and water wins over valid ground: in the
      // air it stands as far out as the machine before the lens allows
      // (airNear, above), on foot close by.
      // ON FOOT, THE NEAR PLANE FOLLOWS THE LENS. Depth resolution at range
      // scales with the near plane (dz ~ z^2 / (near * 2^bits)): at 0.1 m a
      // 24-bit buffer resolves 1.5 mm at 50 m and 6 mm at 100 m, so two
      // facade layers a few millimetres apart trade pixels at street
      // distances, and only while the view moves (owner, iPad). The chase
      // camera is held 0.25 m off anything it backs into (systems/camera.js)
      // and carries nothing closer, so it takes 0.2 m, and more where there is
      // room (lensNear, above). First person has the same rule: what hangs on
      // the camera draws through a close lens of its own (heldLens, above).
      const held = heldThings(), own = !!(CBZ.renderer && CBZ.renderer.isWebGLRenderer);
      if (held && own) heldLens();
      if (heldIn) { CBZ.camera.projectionMatrix.copy(_worldP); heldIn = false; }      // (a picture that broke off half way)
      if (heldA) heldA.visible = heldZ.visible = held && own;
      const wantNear = airborne ? airNear(dt) : (held && !own ? 0.1 : lensNear(dt));
      if (CBZ.camera.far !== wantFar || CBZ.camera.near !== wantNear) {
        CBZ.camera.near = wantNear;
        CBZ.camera.far = wantFar;
        CBZ.camera.updateProjectionMatrix();
      }
    }
  });

  // ---- stamina (SHIFT sprint, same as survival) ----
  CBZ.onUpdate(31, function (dt) {
    if (g.mode !== "city") return;
    const P = CBZ.player, S = CBZ.CITY;
    if (P.stamina === undefined) P.stamina = S.staminaMax;
    // cuffed (systems/cuffedplayer.js): running with your hands behind you blows you faster
    const cufK = CBZ.cuffedPlayer ? CBZ.cuffedPlayer.staminaMul(CBZ.cuffedPlayer.on()) : 1;
    if (P.sprint) P.stamina = Math.max(0, P.stamina - S.staminaDrain * cufK * dt);
    else P.stamina = Math.min(S.staminaMax, P.stamina + S.staminaRegen * dt);
  });

  // ---- ROOFTOP SPAWN: you wake on a building roof, never the street. Broke
  //      (a fresh start) drops you on a low roof; the more money you've got,
  //      the taller the tower you wake up on.
  //      A ROOF WITH A WAY DOWN, AND A PLACE ON IT TO STAND. The list was
  //      filtered on b.hasStairs, a flag nothing sets, so it was always empty
  //      and nobody woke on a roof; and the spot was the middle of the roof
  //      slab, which on a tower was inside its crown. Now the roofs are the
  //      ones a lift stops on (city.elevatorLots whose lift serves the roof:
  //      a crowned roof's lift stops at the top floor, city/elevators.js
  //      cityLiftHasRoof) or a fire escape reaches, and the spot is where the
  //      lift's rider steps out of the roof room (or, with no lift, the
  //      middle), moved to the nearest clear spot of roof: on the slab, no
  //      collider in a body's height (a crown that stands is solid; the
  //      helideck's deck and steps are not ground at the roof's height). ----
  function roofSpot(b, lifted) {
    const wt = b.wt != null ? b.wt : 0.4, y = b.h, R = 0.45;
    let ax = b.roofCx != null ? b.roofCx : b.ox, az = b.roofCz != null ? b.roofCz : b.oz;
    // the lift's slot is the shell's one answer (city/elevators.js keeps it
    // on the group; only a lot that gets a lift is asked, or the flats'
    // planner would plan round a lift that never comes)
    let pk = null;
    if (lifted) { try { pk = CBZ.cityLiftPick ? CBZ.cityLiftPick(b) : null; } catch (e) { pk = null; } }
    if (pk && pk.f) {
      const dep = ((pk.V && pk.V.gdoor) || 2.0) + 0.8;
      ax = b.ox + pk.f.px - pk.f.nx * (wt + dep) + pk.f.tx * pk.lat;
      az = b.oz + pk.f.pz - pk.f.nz * (wt + dep) + pk.f.tz * pk.lat;
    }
    const hx = b.w / 2 - wt - 0.6, hz = b.d / 2 - wt - 0.6;
    const clear = function (x, z) {
      if (Math.abs(x - b.ox) > hx || Math.abs(z - b.oz) > hz) return false;
      if (CBZ.groundAt && Math.abs(CBZ.groundAt(x, z, y + 0.3) - y) > 0.3) return false;      // a hole, a well
      const near = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(x, z, R + 0.6) : CBZ.colliders;
      for (let i = 0; i < near.length; i++) {
        const c = near[i];
        if (c.maxX < x - R || c.minX > x + R || c.maxZ < z - R || c.minZ > z + R) continue;
        if (c.y0 != null && (c.y0 > y + 1.85 || c.y1 < y + 0.3)) continue;
        return false;
      }
      return true;
    };
    for (let r = 0; r <= 24; r++) {
      const n = r ? r * 8 : 1;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2, x = ax + Math.cos(a) * r * 0.5, z = az + Math.sin(a) * r * 0.5;
        if (clear(x, z)) return { x: x, y: y + 0.05, z: z };
      }
    }
    return null;
  }
  function pickSpawnRoof(cash) {
    const A = city.arena, lots = A && A.lots;
    if (!lots) return null;
    const hasRoof = CBZ.cityLiftHasRoof || function () { return true; };
    const lifted = new Set((A.elevatorLots || []).filter(function (l) { return l.building && hasRoof(l.building); }));
    const served = new Set(Array.from(lifted).concat(A.fireEscapeLots || []));
    const roofs = [];
    for (const lot of lots) {
      const b = lot.building;
      if (!b || !b.storeys || !b.group || !b.group.parent || lot.kind === "park" || !served.has(lot)) continue;
      roofs.push({ b: b, storeys: b.storeys, h: b.h || 0, lifted: lifted.has(lot) });
    }
    if (!roofs.length) return null;
    roofs.sort((a, b) => a.h - b.h);
    const motels = roofs.filter((r) => r.storeys <= 2);
    const wealth = Math.max(0, Math.min(1, (cash || 0) / 40000));   // ~$40k = top of the skyline
    let i = Math.min(roofs.length - 1, Math.round(wealth * (roofs.length - 1)));
    if (wealth < 0.06 && motels.length) i = roofs.indexOf(motels[(Math.random() * motels.length) | 0]);
    // a roof with nowhere to stand gives way to the next one down
    for (; i >= 0; i--) { const s = roofSpot(roofs[i].b, roofs[i].lifted); if (s) return s; }
    return null;
  }
  // (a check can ask where a given cash pile wakes: tools, the book's pages)
  CBZ.citySpawnRoof = pickSpawnRoof;

  /* ---- FACE THE STREET: CBZ.cityFaceOpen(player?, opts?) -> yaw | null ----
     The ONE place a spawn picks where the player looks. Samples 16 headings,
     marches each against the real solid colliders in the player's standing
     band (the same boxes the player collides with, so "open" means you could
     walk that way), and scores clear distance plus a bias toward the nearest
     street (A.roads) or, when standing inside a building, toward its door.
     Writes the body yaw, the orbit camera yaw and a level pitch. mode.js
     calls it at the end of every sandbox reset; origins.js calls it for its
     generic placements and restores; death.js's respawn may call it too.
     opts.pitch === false keeps the current camera pitch. Pure CPU, one pass
     over the collider list, no allocation after the first call. */
  const _faceNear = [];
  function cityFaceOpen(P, opts) {
    P = P || CBZ.player;
    if (!P || !P.pos) return null;
    const A = city.arena;
    const px = P.pos.x, pz = P.pos.z, feet = P.pos.y || 0;
    const R = 48, N = 16;
    const cols = CBZ.colliders || [];
    _faceNear.length = 0;
    for (let i = 0; i < cols.length; i++) {
      const c = cols[i];
      if (!c || c.maxX < px - R || c.minX > px + R || c.maxZ < pz - R || c.minZ > pz + R) continue;
      if (c.y1 != null && c.y1 < feet + 0.4) continue;         // below the knees (kerbs, the slab you stand on)
      if (c.y0 != null && c.y0 > feet + 1.9) continue;         // overhead (the next floor, awnings)
      if (px > c.minX && px < c.maxX && pz > c.minZ && pz < c.maxZ) continue;   // a volume you are already inside
      _faceNear.push(c);
    }
    // bias target: a building's door when inside one, else the nearest street
    let bx = null, bz = null, bW = 0, alongRoad = null;
    const inLot = (CBZ.cityNav && CBZ.cityNav.indoorLotAt && A && A.groundHeightAt && feet < A.groundHeightAt(px, pz) + 3)
      ? CBZ.cityNav.indoorLotAt(px, pz) : null;
    const door = inLot && inLot.building && inLot.building.door;
    if (door && door.x != null) { bx = door.x; bz = door.z; bW = 30; }
    else if (A && A.roads && A.roads.length) {
      let best = 140;
      for (let i = 0; i < A.roads.length; i++) {
        const r = A.roads[i]; if (!r) continue;
        const hl = (r.len || 0) / 2;
        let qx, qz;
        if (r.vertical) { qx = r.x; qz = Math.max(r.z - hl, Math.min(r.z + hl, pz)); }
        else { qz = r.z; qx = Math.max(r.x - hl, Math.min(r.x + hl, px)); }
        const d = Math.hypot(qx - px, qz - pz);
        if (d < best) {
          best = d;
          if (d < (r.w || 18) / 2) { alongRoad = r.vertical ? 0 : Math.PI / 2; bx = null; }
          else { alongRoad = null; bx = qx; bz = qz; }
        }
      }
      bW = 18;
    }
    const biasYaw = bx != null ? Math.atan2(bx - px, bz - pz) : null;
    let bestYaw = 0, bestScore = -Infinity;
    for (let k = 0; k < N; k++) {
      const yaw = (k / N) * Math.PI * 2;
      const dx = Math.sin(yaw), dz = Math.cos(yaw);
      let t = R;
      for (let i = 0; i < _faceNear.length; i++) {
        const c = _faceNear[i];
        // 2D slab test, ray from (px,pz) along (dx,dz)
        let t0 = 0, t1 = t;
        if (Math.abs(dx) < 1e-6) { if (px < c.minX || px > c.maxX) continue; }
        else {
          let a = (c.minX - px) / dx, b = (c.maxX - px) / dx;
          if (a > b) { const s = a; a = b; b = s; }
          if (a > t0) t0 = a; if (b < t1) t1 = b;
          if (t0 > t1) continue;
        }
        if (Math.abs(dz) < 1e-6) { if (pz < c.minZ || pz > c.maxZ) continue; }
        else {
          let a = (c.minZ - pz) / dz, b = (c.maxZ - pz) / dz;
          if (a > b) { const s = a; a = b; b = s; }
          if (a > t0) t0 = a; if (b < t1) t1 = b;
          if (t0 > t1) continue;
        }
        if (t0 < t) t = t0;
      }
      let score = t;
      if (biasYaw != null) score += bW * Math.cos(yaw - biasYaw);
      else if (alongRoad != null) score += 12 * Math.abs(Math.cos(yaw - alongRoad));
      if (score > bestScore) { bestScore = score; bestYaw = yaw; }
    }
    const ch = CBZ.playerChar && CBZ.playerChar.group;
    if (ch) ch.rotation.y = bestYaw;
    if (CBZ.cam) {
      CBZ.cam.yaw = bestYaw + Math.PI;
      if (!(opts && opts.pitch === false)) CBZ.cam.pitch = CBZ.CITY_TP ? CBZ.CITY_TP.PITCH : 0.06;
    }
    return bestYaw;
  }
  CBZ.cityFaceOpen = cityFaceOpen;

  // Resolve + place the configured city spawn only after buildCity has run:
  // island_airport.js owns the real geometry and publishes this safe anchor.
  // Keeping the config symbolic avoids duplicating airport coordinates here.
  function preferredAirportSpawn(A) {
    if (!CBZ.CITY || CBZ.CITY.playerSpawn !== "airport") return null;
    const s = A && A.airportSpawn;
    return s && Number.isFinite(s.x) && Number.isFinite(s.z) ? s : null;
  }
  function placePreferredCitySpawn(A, persistRespawn) {
    const s = preferredAirportSpawn(A), P = CBZ.player;
    if (!s || !P || !P.pos) return false;
    const y = Number.isFinite(s.y) ? s.y : (A && A.groundHeightAt ? A.groundHeightAt(s.x, s.z) : 0);
    P.pos.set(s.x, y, s.z); P.vy = 0; P.grounded = true;
    const ch = CBZ.playerChar && CBZ.playerChar.group;
    if (ch) {
      ch.position.copy(P.pos);
      if (Number.isFinite(s.yaw)) ch.rotation.y = s.yaw;
    }
    if (CBZ.cam && Number.isFinite(s.yaw)) CBZ.cam.yaw = s.yaw + Math.PI;
    // An owned home remains an intentional respawn choice. Without one, make
    // the airport the actual WASTED/respawn anchor as well as the entry point.
    if (persistRespawn && !g.cityHome) {
      g.citySpawnPoint = { x: s.x, z: s.z };
      if (g.cityWorld && typeof g.cityWorld === "object") {
        g.cityWorld.spawnPoint = { x: s.x, z: s.z };
        g.cityWorld.lastPos = { x: s.x, y: y, z: s.z };
      }
    }
    return true;
  }

  // Campaign observation gate. Geometry is always built, but the rooftop
  // prologue cannot observe street life hundreds of metres below it and lasts
  // only until the forced prison handoff. Keep the expensive live layers cold
  // for that beat. A future campaign director may replace this hook with a
  // finer per-scene policy; true means the named layer is currently observed.
  if (!CBZ.cityCampaignObservationGate) {
    CBZ.cityCampaignObservationGate = function () {
      if (!(CBZ.cityCampaignActive && CBZ.cityCampaignActive())) return true;
      const c = g.cityCampaign || g.cityCampaignPending;
      if (!c || !c.phase) return false;
      // campaign.js checkpoints the prison phase before wanted.js's bust overlay
      // finishes switching modes. Keep the street cold through that handoff too;
      // otherwise the full roster would hydrate for the overlay's final seconds
      // only to be torn down immediately on entering prison.
      return c.phase !== "prologue_drop" && c.phase.indexOf("prison_") !== 0;
    };
  }

  function campaignLayerObserved(layer) {
    if (!(CBZ.cityCampaignActive && CBZ.cityCampaignActive())) return true;
    if (!CBZ.cityCampaignObservationGate) return true;
    try { return CBZ.cityCampaignObservationGate(layer) !== false; }
    catch (e) { return true; }
  }

  // Peds and crowd own their own deferred rehydration loops. Traffic's public
  // surface is intentionally smaller, so mode.js keeps its one pending bit and
  // invokes the normal canonical spawner if a scene opens observation without
  // crossing a mode-reset boundary.
  let campaignTrafficDeferred = false;
  if (CBZ.onUpdate) CBZ.onUpdate(0.6, function () {
    if (!campaignTrafficDeferred || g.mode !== "city") return;
    if (!campaignLayerObserved("traffic")) return;
    if (CBZ.net && CBZ.net.noSim()) { campaignTrafficDeferred = false; return; }
    campaignTrafficDeferred = false;
    if (CBZ.spawnCityTraffic) CBZ.spawnCityTraffic((CBZ.CITY && CBZ.CITY.traffic) || 0);
  });

  const downtownHere = function (A) { return !CBZ.slice || CBZ.sliceKeepsRect(A.minX, A.maxX, A.minZ, A.maxZ, -(CBZ.slice.view() - 40)); };
  const trafficHere = function (A) { return CBZ.slice && CBZ.sliceTrafficCount ? CBZ.sliceTrafficCount(A, CBZ.CITY.traffic) : CBZ.CITY.traffic; };
  /* The host of the room is gone and the town is his who stayed (net/net.js ownTown): people and
     cars as at a start, he himself and the state of the markets as they were. */
  // (kept: how many people and cars of his street he brings along, so many fewer are made)
  CBZ.cityPopulate = function (kept) {
    const A = city.arena; if (!A) return;
    const books = ["market", "econState", "npcEcon", "corps", "stocks", "forex"].filter(function (k) { return CBZ[k] && CBZ[k].serialize && CBZ[k].apply; });
    const sums = books.map(function (k) { return JSON.stringify(CBZ[k].serialize()); });
    if (CBZ.spawnCityPeds && campaignLayerObserved("peds") && downtownHere(A)) CBZ.spawnCityPeds(Math.max(0, CBZ.CITY.peds - (kept ? kept.people : 0)));
    books.forEach(function (k, i) { if (sums[i]) CBZ[k].apply(JSON.parse(sums[i])); });
    if (CBZ.spawnCityTraffic && campaignLayerObserved("traffic")) CBZ.spawnCityTraffic(Math.max(0, trafficHere(A) - (kept ? kept.cars : 0)));
  };

  /* THE WORLD PUT IN ORDER, once it is built and before anybody walks in it: merged,
     pooled, frozen, its arrays given back. Part of every reset (each of these minds for
     itself what it has done already), or of the menu before it (systems/state.js THE WORLD
     IS BUILT WHILE HE READS THE MENU). */
  const settle = function* (ahead) {
    const A = city.arena; if (!A || !A.root) return;
    // Collapse the city's thousands of static decoration boxes into a handful
    // of merged meshes. Runs ONCE (guarded per-root) — after buildCity built
    // the root but BEFORE spawnCityPeds/Traffic add dynamic rigs to it. The
    // load-time batch pass (core/batch.js) can't reach the city: it's built
    // lazily, long after the page-load event that triggers that pass.
    if (CBZ.bootStep) CBZ.bootStep("city:batch");   // loading meter, see systems/bootprogress.js
    if (CBZ.batchStaticUnder) yield* CBZ.stepped(CBZ.batchStaticUnder, null, [A.root]);
    yield;
    // LOCAL_INSTANCING (city/localinst.js): collapse the repeated static props
    // batch LEFT (emissive/transparent/textured trim) into per-tile
    // InstancedMesh pools. Runs AFTER batch (only sees leftovers) and BEFORE
    // freeze (its pools inherit matrixAutoUpdate=false). Flag-gated + inert off.
    if (CBZ.instanceStaticUnder) yield* CBZ.stepped(CBZ.instanceStaticUnder, null, [A.root]);
    yield;
    // (core/batch.js batchTexturedUnder is NOT run here: measured 2026-09-28
    // it found 9 buckets / 32 meshes in the whole city, because nearly every
    // textured city mesh carries userData or is alone in its tile. It earns
    // its walk in the prison: 26,639 meshes into 188 draws.)
    // Freeze matrix recompute for everything provably static under the root
    // (core/staticfreeze.js) — after the batch pass (its merged output is
    // already frozen), before actors spawn (they arrive with live matrices).
    if (CBZ.freezeStaticUnder) yield* CBZ.stepped(CBZ.freezeStaticUnder, null, [A.root]);
    yield;
    // static surfaces + merged meshes keep one copy (the GPU's) of their
    // non-position arrays (core/citystream.js)
    if (CBZ.freeStaticArrays) { try { yield* CBZ.stepped(CBZ.freeStaticArrays, null, [A.root]); } catch (e) { console.error("[free arrays]", e); } }
    yield;
    // and a phone packs what stands there (core/heldpack.js) before anything of it goes to
    // the card: the first frames opened on 120 MB of walls nobody had looked at yet
    if (CBZ.held && CBZ.held.all) { try { yield* CBZ.stepped(CBZ.held.all, null, [A.root, ahead]); } catch (e) { console.error("[held]", e); } }
  };
  /* THE STREETS ROUND HIM, BEFORE HE IS THERE. The last thing a reset does is to build
     what he will see from where he stands (the streamer's first tick, below): 1.3 s in the
     city, all of it after PLAY. Where the standing choice begins is known before: a life
     that is taken up again where it was left, a new one at its own address. For as long
     as the streamer is asked, he and the lens stand there; nothing else sees them there.
     Another choice, and that corner is built then, as ever. */
  function address() {
    const boot = resolveBootStreamOrigin(g), C = CBZ.CITY || { center: { x: 0, z: -700 } };
    if (boot.resume) return boot;
    let at = { x: boot.x, y: 0, z: boot.z };
    if (boot.x === C.center.x && boot.z === C.center.z && !g.escapedConvict && CBZ.cityOriginWhere) {      // (no place of its own in there: the address)
      try { at = CBZ.cityOriginWhere(g.cityOrigin || "exec") || at; } catch (e) { console.error("[origin where]", e); }
    }
    return at;
  }
  const roundHim = function* () {
    const P = CBZ.player, cam = CBZ.camera, S = CBZ.slice;
    if (!S || !S.stream || !CBZ.streamTick || !P || !P.pos || !cam) return;
    const x = S.x, z = S.z, r = S.r;
    city.startsAt = address();
    for (let done = false; !done;) {
      asIfThere(function () { try { done = CBZ.streamTick(true, 8); } catch (e) { done = true; console.error("[stream ahead]", e); } });
      yield;
    }
    // (and what others build of the world round him: config.js CBZ.atStart)
    // (one that can pause is a generator, and he stands there for each piece of it)
    for (const f of CBZ.atStartList || []) {
      let it = null, over = false;
      const piece = function () { try { if (it) over = !!it.next().done; else { const r = f(); if (r && typeof r.next === "function") it = r; else over = true; } } catch (e) { over = true; console.error("[at start]", e); } };
      while (!over) { asIfThere(piece); yield; }
    }
    if (CBZ.farcullAtStart) asIfThere(function () { try { CBZ.farcullAtStart(); } catch (e) { console.error("[at start]", e); } });
    S.x = x; S.z = z; S.r = r;            // (the reset finds the middle where the build put it; its own first tick moves it to him)
  };
  // (he has chosen somebody else meanwhile, who begins somewhere else)
  city.startMoved = function () { const a = city.startsAt; if (!a) return false; const b = address(); return Math.hypot(a.x - b.x, a.z - b.z) > 60; };
  city.goThere = roundHim;
  function asIfThere(f) {
    const P = CBZ.player, cam = CBZ.camera, at = city.startsAt, pos = P.pos.clone(), eye = cam.position.clone();
    P.pos.set(at.x, at.y, at.z); cam.position.set(at.x, at.y + 2.2, at.z); cam.updateMatrixWorld(true);
    try { f(cam); } finally { P.pos.copy(pos); cam.position.copy(eye); cam.updateMatrixWorld(true); }
  }
  /* A LOOK ROUND, UNSEEN. The first drawing of a place sends it to the card: every wall's
     corners, every sign's paint, the packer's clusters (core/drawpack.js); and the card
     makes itself ready for each kind of thing it has never drawn, which it does when it
     is told to draw and lets nothing past meanwhile. It was all in the first frames
     behind the loading card. The menu does it (systems/state.js, once the programs are
     linked) by the game's own drawing, into one pixel of the canvas behind the title,
     which is drawn again as it was in the same breath: a few things at a time, eighth of
     a turn by eighth, and the next few only when the card has done with these. (Sent
     all at once it stood still for 0.8 s, with the title on it.) */
  const around = function* () {
    const R = CBZ.renderer, A = city.arena, gl = R && R.isWebGLRenderer && R.getContext ? R.getContext() : null;
    if (!gl || !R.setScissor || !city.startsAt || !A || !A.root || !CBZ.scene || !CBZ.player || !CBZ.camera) return;
    const things = [], F = new THREE.Frustum(), M = new THREE.Matrix4();
    A.root.visible = true;
    A.root.traverseVisible(function (o) { if ((o.isMesh || o.isPoints || o.isLine || o.isSprite) && o.layers.mask & 1) things.push(o); });
    A.root.visible = false;
    const done = new Set();
    let lot = 24;
    for (let k = 0; k < 8; k++) {
      let here = null, at = 0;
      do {
        yield;
        const t0 = performance.now();
        let sent = 0;
        asIfThere(function (cam) {
          const q = cam.quaternion.clone(), far = cam.far, near = cam.near, fov = cam.fov, aspect = cam.aspect;
          cam.fov = 75; cam.aspect = 1;                      // (a phone held upright sees 30 degrees across: an eighth is 45)
          cam.quaternion.setFromAxisAngle(cam.up, k * Math.PI / 4); cam.near = 0.2; cam.far = CBZ.sight ? CBZ.sight().camFar : far; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
          const away = [];
          try {
            if (!here) {
              F.setFromProjectionMatrix(M.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
              here = things.filter(function (o) { return !done.has(o) && (o.frustumCulled === false || o.isSprite || F.intersectsObject(o)); });
            }
            const lotNow = new Set(here.slice(at, at + lot)); at += lot; sent = lotNow.size;
            if (!sent) return;
            for (const o of things) if (!lotNow.has(o)) { away.push(o, o.layers.mask); o.layers.mask = 0; } else done.add(o);
            A.root.visible = true; R.setScissor(0, 0, 1, 1); R.setScissorTest(true);
            R.render(CBZ.scene, cam);
          } catch (e) { console.error("[look round]", e); }
          finally {
            for (let i = 0; i < away.length; i += 2) away[i].layers.mask = away[i + 1];
            A.root.visible = false; R.setScissorTest(false);
            cam.quaternion.copy(q); cam.near = near; cam.far = far; cam.fov = fov; cam.aspect = aspect; cam.updateProjectionMatrix();
          }
        });
        if (!sent) break;
        try { R.render(CBZ.scene, CBZ.camera); } catch (e) { console.error("[look round]", e); }
        const took = performance.now() - t0;
        // (has the card done with them? asked between two pictures of the menu)
        let waits = 0;
        if (gl.fenceSync) {
          const f = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0); gl.flush();
          do { yield; waits++; } while (waits < 240 && gl.clientWaitSync(f, 0, 0) === gl.TIMEOUT_EXPIRED);
          gl.deleteSync(f);
        }
        lot = took > 24 || waits > 4 ? Math.max(4, lot >> 1) : took < 14 && waits < 3 ? Math.min(400, lot + (lot >> 1)) : lot;
      } while (at < here.length);
    }
  };
  // and when he still reads the menu: the television, its people and their studio (city/television.js)
  city.lookRound = function* () { yield* around(); if (CBZ.tv && CBZ.tv.rehearse) yield* CBZ.tv.rehearse(); };
  // (what the menu runs: the world, and all of the above)
  const early = function* () { yield* CBZ.stepped(build, null); yield* settle(true); const A = city.arena; if (!A || !A.root) return;
    if (CBZ.cityLiftsBuild && A.lots) yield* CBZ.stepped(CBZ.cityLiftsBuild, null, [A]);       // (they stand on the settled world, as at the first step)
    yield* roundHim();
    city.settled = A.root; A.root.visible = false; };                                          // (not drawn under the menu)

  CBZ.registerMode("city", {
    id: "city",
    label: "City",
    objective: "Make money any way you can, hustle, steal, deal, or go legit. Obey the lights or run them. Cops escalate to 5 stars; get cuffed and you're off to jail.",
    build, early,
    /* WHERE IT MAY STOP: while the world is built and merged, and again once the life is
       on its feet and the first parcels are built round it. Not in between: there the
       purse is empty and not yet given back, and a page that is closed then saves. */
    reset: CBZ.steps(function* (game) {
      CBZ.streetRace?.reset();
      yield* CBZ.stepped(build, null);
      const A = city.arena;
      const campaignMode = !!(CBZ.cityCampaignActive && CBZ.cityCampaignActive());
      if (city.settled !== A.root) yield* settle();
      city.settled = null;
      A.root.visible = true;
      // the finished, batched world: queue whatever programs the builders'
      // queue (core/fxwarm.js) has not, so the GPU links them during pop /
      // traffic instead of inside the first frame.
      if (CBZ.shaderQueue) CBZ.shaderQueue(A.root, { full: true, depth: true });
      yield;
      if (A.reset) A.reset();
      if (CBZ.fx) CBZ.fx.clear();
      if (CBZ.clearGore) CBZ.clearGore();
      // re-install the floor wrapper in case survival rebuilt CBZ.floorAt after us
      // re-declare the base after a reset; registering is idempotent and there
      // is nothing to re-capture, so the old "did somebody else wrap us" dance
      // has no equivalent here
      CBZ.registerGroundBase("city", function (x, z) { return A.groundHeightAt(x, z); });

      // fresh stats for this life
      game.cash = (CBZ.CITY.econ && CBZ.CITY.econ.startCash) || 0;
      game.wanted = 0; game.heat = 0; game.hunger = 100; game.tired = 0;
      game.respect = 0; game.kills = 0; game.busted = false; game.career = null;
      game.elapsed = 0; game.invuln = 0; game.townRun = (game.townRun || 0) + 1;      // (which run of the town this is: all in it is whole again)
      game.cityInv = {}; game.cityMeleeWeapon = null; game.cityMeleeStowed = null; game.cityBank = 0;
      game.cityActivity = null;
      // start unarmed in the ONE engine gun system; fresh mags. Buying/looting a
      // gun unlocks it in fpsmode (systems/fpsmode.js), which drives city gunplay.
      if (CBZ.resetWeaponInventory) CBZ.resetWeaponInventory();
      // NO TEST KIT. The sandbox used to hand every character an RPG (selected),
      // a carbine and a sidearm, so the first click of a new life was a rocket
      // into your own feet and the first cop to see you opened fire. The
      // sandbox starts EMPTY-HANDED here; each origin grants exactly what its
      // story says (city/origins.js applyGrants / grant*), and a returning
      // character gets their own saved arsenal back from the ledger. Guns are
      // bought at the gun store, looted, or earned.
      if (campaignMode && CBZ.unlockWeapon) {
        // Story starts as a professional hit, not a weapon sandbox. One sidearm
        // is enough; later dossiers can grant mission-specific equipment.
        CBZ.unlockWeapon("sidearm", { select: true });
      }
      if (CBZ.fpsResetWeapons) CBZ.fpsResetWeapons();
      if (campaignMode && CBZ.fpsAddAmmo) CBZ.fpsAddAmmo(48, "sidearm");
      if (CBZ.cityWorldBeginRun) CBZ.cityWorldBeginRun(game);

      // The hands pick first or third person (CBZ.viewForHands). The
      // death replay flips to a 3rd-person orbit.
      CBZ.cityCam = CBZ.cityCam || { fp: false, death: null };
      CBZ.cityCam.fp = false; CBZ.cityCam.death = null;

      // clear any stale HQ / hit waypoint so it never bleeds into the new run
      // (defensive — cityGangsReset also clears it, but ownership/order may shift).
      if (CBZ.fullMap && CBZ.fullMap.clearWaypoint) CBZ.fullMap.clearWaypoint("city");

      // reset the new sub-systems BEFORE repopulating
      if (CBZ.cityGangsReset) CBZ.cityGangsReset();
      if (CBZ.cityFamilyReset) CBZ.cityFamilyReset();   // households re-cast after peds spawn
      if (CBZ.cityFamilyTreeReset) CBZ.cityFamilyTreeReset(); // W6: fresh run starts with no kinship edges
      if (CBZ.dayRestart) CBZ.dayRestart();   // a run opens in the morning, never at the last life's hour
      CBZ.cityClockIn?.();                    // ... and a saved life at the hour it was left
      CBZ.cityPeopleIn?.();                   // whoever it knows by name, before anybody new is given one
      if (CBZ.polityReset) CBZ.polityReset(); // P1: fresh run rebuilds the jurisdiction roster, then puts this character's seats back
      if (CBZ.relationsReset) CBZ.relationsReset(); // X6: fresh run reseeds the affinity matrix
      // THE SEVEN SIBLINGS relationsReset WAS ALONE AMONG (found 2026-07-29 by
      // the trash census). Every one of these modules exports a reset and this
      // teardown called exactly one of them, so a NEW LIFE INHERITED THE LAST
      // RUN'S WORLD: the regime you installed, the wars you declared, a live
      // civil war, the crown, border policy, the approval rating and every
      // statecraft policy all survived a fresh start. Each is a null-checked
      // one-liner, so a world that never loaded the module costs a comparison.
      // (each of these comes back as THIS character's book at once: RunStart
      // resets and re-reads the ledger in the same call)
      if (CBZ.regimesRunStart) CBZ.regimesRunStart(); else if (CBZ.regimesReset) CBZ.regimesReset();
      if (CBZ.polwarReset) CBZ.polwarReset();       // no inherited state wars
      if (CBZ.civilwarReset) CBZ.civilwarReset();   // no inherited insurgency
      if (CBZ.crownReset) CBZ.crownReset();         // the throne is not hereditary across lives
      if (CBZ.migrationReset) CBZ.migrationReset(); // borders reopen
      if (CBZ.protectionRunStart) CBZ.protectionRunStart(); // details: this character's, not the last life's
      if (CBZ.approvalRunStart) CBZ.approvalRunStart(); else if (CBZ.approvalReset) CBZ.approvalReset();
      if (CBZ.govRunStart) CBZ.govRunStart(); else if (CBZ.govReset) CBZ.govReset();
      // the presidency's own book, back to THIS character's (after polity has
      // put the seats back): before the origin runs, so a swearing-in below
      // is the last word on it, never a later frame's hydrate
      if (CBZ.presidencyReset) CBZ.presidencyReset();
      if (CBZ.cityBirthsReset) CBZ.cityBirthsReset();     // W11: fresh cadence timer for the birth tick
      if (CBZ.cityMarriageReset) CBZ.cityMarriageReset(); // W13: fresh run starts with zero marriage strain
      if (CBZ.citySocialReset) CBZ.citySocialReset();
      if (CBZ.cityResetOutfit) CBZ.cityResetOutfit();   // clear worn clothes (drip) on a new run
      game.cityDripRewarded = {};                        // re-earn drip respect on a fresh run
      if (CBZ.cityClubReset) CBZ.cityClubReset();        // tear down the velvet-club line/bouncer
      if (CBZ.cityRealEstateReset) CBZ.cityRealEstateReset();
      if (CBZ.cityZillowReset) CBZ.cityZillowReset();
      if (CBZ.cityAdBoardsReset) CBZ.cityAdBoardsReset();  // skyline starts neutral with the books
      if (CBZ.cityRoofLootReset) CBZ.cityRoofLootReset();  // roofs restock with the fresh run
      CBZ.cityArmored?.reset();
      if (CBZ.cityVehiclesReset) CBZ.cityVehiclesReset();
      if (CBZ.cityGlassReset) CBZ.cityGlassReset();   // re-glaze every shattered window

      // spawn population (spawnCityPeds also spawns gangs + seeds families).
      // Multiplayer GUEST: the sim host owns peds/cops/traffic — we render its
      // snapshots as puppets (src/net/networld.js), so nothing spawns locally.
      if (CBZ.bootStep) CBZ.bootStep("city:pop");
      const netGuest = CBZ.net && CBZ.net.noSim();
      const observePeds = campaignLayerObserved("peds");
      const observeTraffic = campaignLayerObserved("traffic");
      // CITY SLICES: the downtown roster lives on the downtown sidewalks. A
      // slice that does not hold downtown spawns none of it (towns, the metro
      // and the countryside populate themselves around the player).
      const sliceDowntown = downtownHere(A);
      if (!netGuest && observePeds && CBZ.spawnCityPeds && sliceDowntown) CBZ.spawnCityPeds(CBZ.CITY.peds);
      else if (!netGuest && !observePeds) {
        // Cancels an in-flight sliced spawn as well as clearing a prior roster.
        // The peds module rehydrates automatically if observation opens without
        // a mode reset; the normal prison->city return also takes the full path.
        if (CBZ.cityDeferPedPopulation) CBZ.cityDeferPedPopulation();
        else if (CBZ.clearCityPeds) CBZ.clearCityPeds();
      }
      // the street (city/streetlife.js) refills itself round the player from
      // the density field, wherever the run starts; a new run starts it clean.
      // It stays local on guests (no promotion to real peds when net.noSim()).
      if (CBZ.streetLife) CBZ.streetLife.reset();
      if (CBZ.clearCityCops) CBZ.clearCityCops();
      if (CBZ.bootStep) CBZ.bootStep("city:traffic");
      if (!netGuest && CBZ.spawnCityTraffic) {
        campaignTrafficDeferred = !observeTraffic;
        CBZ.spawnCityTraffic(observeTraffic ? trafficHere(A) : 0);
      } else {
        campaignTrafficDeferred = false;
      }
      if (CBZ.bootStep) CBZ.bootStep("city:run");
      if (CBZ.cityWantedReset) CBZ.cityWantedReset();
      // ESCAPED CONVICT: you didn't get released — you BROKE OUT. The city should
      // not greet you clean. After cityWantedReset() zeroed the slate, stamp a
      // 3★ floor + matching heat so the manhunt is already on the instant you
      // hit the street (wanted.js holds it ≥3 while g.escapedConvict is set; cops
      // bias toward you). g.escapedFromJail marks THIS run as a jailbreak entry;
      // g.escapedConvict is NOT cleared here — wanted.js owns lifting it via
      // CBZ.cityClearConvict(). Guarded: only when the flag is set.
      if (game.escapedConvict) {
        game.escapedFromJail = true;
        const T = (CBZ.CITY && CBZ.CITY.starHeat) || [0, 300, 650, 1100, 3200, 12000];
        game.heat = Math.max(game.heat || 0, (T[3] || 1100) + 5);
        game.wanted = 3;                       // wanted.js holds this ≥3 while escapedConvict
        game.cityCrimeLabel = "Escaped Convict";
        // (g.cityCopTarget is recomputed each tick by wanted.js maintain() off g.wanted)
        // jail rep → city rep: carry the two jail gang standings onto two city
        // gangs so who you ran with inside still means something out here. Guarded:
        // CBZ.cityGangs is an ARRAY of live city gangs; skip if APIs/gangs absent.
        if (typeof CBZ.gangStanding === "function" && Array.isArray(CBZ.cityGangs) && CBZ.cityGangAddStanding) {
          const cityGangs = CBZ.cityGangs;
          for (let gi = 0; gi < 2 && gi < cityGangs.length; gi++) {
            const js = CBZ.gangStanding(gi) | 0;            // jail standing -100..100
            if (js && cityGangs[gi]) CBZ.cityGangAddStanding(cityGangs[gi].id, Math.max(-100, Math.min(100, js)));
          }
        }
        if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      }
      if (CBZ.cityClearAircraft) CBZ.cityClearAircraft();
      if (CBZ.cityClearPlayerAir) CBZ.cityClearPlayerAir();
      if (CBZ.cityCareersReset) CBZ.cityCareersReset();
      if (CBZ.cityEmpireReset) CBZ.cityEmpireReset();
      if (CBZ.cityLeaderboardReset) CBZ.cityLeaderboardReset();
      if (CBZ.cityPromotionReset) CBZ.cityPromotionReset();

      // place the player — on a rooftop (wealth-scaled), falling back to the
      // street spawn only if no buildings exist yet.
      // ESCAPED CONVICT (owner: "you should be at the jail door with a wanted
      // level, not just spawn into the world"): a jailbreak entry starts ON THE
      // STREET at the law's intake door — CBZ.cityPoliceStation() (the City
      // Hall/bank stand-in every custody flow already uses; there is no
      // dedicated jail building in city coordinates) — stepped a couple of
      // metres out the door along its outward normal. The 3★ manhunt was
      // already stamped above; cityAddStars is guard-called on top (a newer
      // wanted API may own the stamp — the inline heat floor stays the
      // fallback either way, so stars are ≥3 with or without it).
      const P = CBZ.player;
      const airportSpawn = preferredAirportSpawn(A);
      const jailbreakEntry = !!game.escapedConvict;
      let placedAtGate = false, gateX = 0, gateZ = 0;      // gate coords saved for the post-origin re-assert
      // OVER THE WALL: a breakout lands you outside the County Jail's weak
      // gate, the prison you were driven to (games/jail.js anchors), running.
      const JA = jailbreakEntry && CBZ.cityJailAnchors ? CBZ.cityJailAnchors() : null;
      if (JA && JA.weak && JA.weakOut) {
        gateX = JA.weak.x + JA.weakOut.x * 6; gateZ = JA.weak.z + JA.weakOut.z * 6;
        P.pos.set(gateX, 0, gateZ);
        placedAtGate = true;                 // the stars come in the re-assert below, once
      } else if (!airportSpawn && jailbreakEntry && CBZ.cityPoliceStation) {
        const st = CBZ.cityPoliceStation();
        const d = st && st.lot && st.lot.building && st.lot.building.door;
        if (st) {
          const nx = d && d.nx != null ? d.nx : 0, nz = d && d.nz != null ? d.nz : 1;
          const nl = Math.hypot(nx, nz) || 1;
          gateX = st.x + (nx / nl) * 2.4; gateZ = st.z + (nz / nl) * 2.4;
          P.pos.set(gateX, 0, gateZ);
          placedAtGate = true;
        }
      }
      // Skip the whole roof scan for an existing character. It sorted every
      // building and searched for a walkable point just to throw it away.
      const here = CBZ.cityContinuePoint?.(game);
      if (here) P.pos.set(here.x, Number.isFinite(here.y) ? here.y : 0, here.z);
      else if (!placedAtGate) {
        if (airportSpawn) P.pos.set(airportSpawn.x, airportSpawn.y || 0, airportSpawn.z);
        else {
          const roof = pickSpawnRoof(game.cash || 0);
          if (roof) P.pos.set(roof.x, roof.y, roof.z);
          else { const sp = A.spawn; P.pos.set(sp.x, 0, sp.z); }
        }
      }
      P.vy = 0; P.grounded = true; P.maxHp = 200; P.hp = 200; P._hurtT = 0; P.dead = false; P.ko = 0; P.stun = 0;
      P.driving = false; P._vehicle = null; P._death = null;
      P.captureState = "normal"; P.captureT = 0;
      P.stamina = CBZ.CITY.staminaMax; P.sprint = false; P.crouch = false;
      if (P._phys) { P._phys.air = false; P._phys.down = 0; P._phys.kx = P._phys.kz = 0; P._phys._downEl = 0; }
      P._offFeetT = 0; P._kdGrace = 0;
      if (CBZ.playerChar.fall) { CBZ.playerChar.fall.on = false; CBZ.playerChar.fall.phase = ""; CBZ.playerChar.fall.hold = false; }
      CBZ.playerChar.koPose = false; CBZ.playerChar.koT = 0;
      CBZ.playerChar._mMy = CBZ.playerChar._mMz = CBZ.playerChar._mMx = CBZ.playerChar._mMr = 0;
      if (CBZ.playerChar.cuffed) CBZ.playerChar.cuffed = false;
      CBZ.playerChar.group.visible = true;
      CBZ.playerChar.group.position.copy(P.pos);
      // No random yaw: a coin-flip heading is how the first frame of a run was
      // a wall at point-blank range. The final facing is chosen at the end of
      // this reset by CBZ.cityFaceOpen (the longest clear sightline, biased to
      // the nearest street), once origin/restore has settled the position.
      CBZ.playerChar.group.rotation.set(0, 0, 0);
      CBZ.playerChar.group.scale.y = 1;
      // spawn pitch: near-level CITY_TP default, NOT a steep look-down — the
      // armed-3PS look target scales pitch by ~12m of aim lead, so 0.4 here
      // meant "stare at the ceiling" until the player dragged the mouse down.
      if (CBZ.cam) { CBZ.cam.yaw = CBZ.playerChar.group.rotation.y + Math.PI; CBZ.cam.pitch = CBZ.CITY_TP ? CBZ.CITY_TP.PITCH : 0.06; }
      if (CBZ.resetZoom) CBZ.resetZoom();
      if (CBZ.cityDeathReset) CBZ.cityDeathReset();
      // The player rig has just been rebuilt and the death reset strips it.
      if (game.cityWorld?.wornArmor) CBZ.cityArmorLoad?.(game.cityWorld.wornArmor);
      // ORIGIN: grants + ledger selection land here. The legacy one-time scene
      // may temporarily reposition a fresh character. An existing character
      // keeps the place they saved. Campaign missions wrap reset later and
      // can still own authored positions.
      const originResult = CBZ.cityOriginApply ? CBZ.cityOriginApply(game) : null;
      // JAILBREAK OVERRIDE-GUARD: cityOriginApply above RE-POSITIONS the player
      // and may rewind the manhunt from its persistent ledger. Re-assert the
      // wanted state after origin whether this build uses the legacy jail-door
      // spawn or the configured airport spawn.
      if (placedAtGate || (airportSpawn && jailbreakEntry)) {
        if (placedAtGate) P.pos.set(gateX, 0, gateZ);
        game.escapedConvict = true; game.escapedFromJail = true;
        const HT = (CBZ.CITY && CBZ.CITY.starHeat) || [0, 300, 650, 1100, 3200, 12000];
        game.heat = Math.max(game.heat || 0, (HT[3] || 1100) + 5);
        if ((game.wanted | 0) < 3) game.wanted = 3;
        if (originResult) originResult.introActive = false;
        // the THREE-star floor, raised through the one star door so the
        // response is dispatched (cityAddStars ADDS: the old "+3" on top of
        // the floor above made every breakout a 4-5 star manhunt)
        if (CBZ.cityAddStars) { try { CBZ.cityAddStars(0, "Escaped Convict"); } catch (e) {} }
        game.cityCrimeLabel = "Escaped Convict";
        // OUT IN WHAT HE ESCAPED IN. The ledger the origin just restored holds
        // his city clothes; a man over the wall is in the prison orange until
        // he changes (and the police know that orange: wanted.js convictFloor)
        if (game._breakoutJumpsuit) {
          game._breakoutJumpsuit = false;
          if (CBZ.cityWardrobeHydrate) { try { CBZ.cityWardrobeHydrate(); } catch (e) {} }
          if (CBZ.cityWearOutfit) { try { CBZ.cityWearOutfit("inmate", { silent: true }); } catch (e) {} }
        }
        if (CBZ.cityHudDirty) CBZ.cityHudDirty();
      }
      // Returning characters restore lastPos; a first character gets one-time
      // origin staging (exec crash, barfly toss, tenant flat). The airport
      // preference is the sandbox default for everyone ELSE — it must NOT
      // cancel a live origin intro (that used to wipe the exec laptop beat
      // and drop a suited millionaire at the runway with cash still intact).
      // Campaign missions wrap this reset later and remain free to own a
      // required set-piece position such as the prologue helipad.
      const introLive = !!(originResult && originResult.introActive);
      let airportPlaced = false;
      const resume = originResult?.resume;
      CBZ.presidentOffice?.beginRun?.(!!resume);
      if (airportSpawn && !introLive && !placedAtGate && !resume) {
        airportPlaced = placePreferredCitySpawn(A, true);
      }
      // The view is the hands' call (systems/fpsmode.js CBZ.viewForHands):
      // a drawn gun starts you in first person, empty hands in third.
      // FACE THE STREET. An authored origin scene sets its own staged facing
      // and an airport anchor or a saved view already carries its own yaw.
      if (!campaignMode && !introLive && !airportPlaced && !Number.isFinite(resume?.yaw)) CBZ.cityFaceOpen?.(P);
      // Guns ride HOLSTERED on a sandbox start: you own what your story or
      // your save gave you, but you walk into the city with empty hands, so a
      // stray click is a punch and cops do not see a drawn weapon. A number
      // key (or the hotbar) draws.
      if (!campaignMode && !jailbreakEntry) game.cityHolstered = true;
      // CITY SLICES: whatever the origin, save or airport said, a slice
      // starts you in the slice (on its nearest street, facing open space).
      if (CBZ.slice && !CBZ.slice.stream && CBZ.slicePlacePlayer) {
        try { if (CBZ.slicePlacePlayer(A, P) && CBZ.cityFaceOpen) CBZ.cityFaceOpen(P); } catch (e) { console.error("[slice spawn]", e); }
      }
      // STREAMED: wherever the origin/save put the player, build what they can
      // see before the first frame (re-centres the slice on them)
      /* THE EYE COMES WITH THE BODY. The lens was still where the menu had left it,
         and the streamer keeps as much more round you as the lens hangs away from
         you, up to 400 m (core/citystream.js keepR: a crane shot sees from there): the
         first plan built 74 parcels in the city and 23 in Frontier, 3.4 and 0.3 s,
         17 and 2 at a quarter of the speed, and let go of all but 31 and 9 as soon as
         the camera had come. (The camera places itself in the first frame, as ever.) */
      if (CBZ.camera && !campaignMode) CBZ.camera.position.set(P.pos.x, (P.pos.y || 0) + 2.2, P.pos.z);
      if (CBZ.slice && CBZ.slice.stream && CBZ.streamTick) {
        try { while (!CBZ.streamTick(true, 60)) yield; } catch (e) { console.error("[stream first tick]", e); }
      }
      if (resume && CBZ.cityContinueWait) yield* CBZ.cityContinueWait(originResult);
      if (resume && (!CBZ.slice || CBZ.slice.stream)) CBZ.cityContinueSettle?.(originResult);
      // the spawned run (peds, traffic, the first streamed tick): its new
      // programs link now, not inside the first frame (core/fxwarm.js)
      if (CBZ.shaderQueueWorld) { try { CBZ.shaderQueueWorld(); } catch (e) { console.error("[shader queue]", e); } }
      if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    }),
    winStats(game) {
      return [
        { label: "Cash", value: "$" + (game.cash || 0) },
        { label: "Kills", value: game.kills || 0 },
        { label: "Respect", value: game.respect || 0 },
      ];
    },
  });
})();
