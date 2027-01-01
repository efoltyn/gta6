/* ============================================================
   city/interactions.js — THE INTERACTION REGISTRY (the keystone).

   The owner's doctrine: the only controls are movement, shoot, jump,
   inventory, map — and ONE context-sensitive interaction system. No
   dedicated special keys. Everything you can do to a ped / car /
   counter / door is an OPTION RECORD registered here; walk up (or aim)
   and the panel shows exactly what each key will do BEFORE you press it.

   WHY a registry instead of key checks scattered across files:
     • New systems (cuffs, grapple, jobs — next wave) REGISTER options
       instead of adding keydown listeners, so verbs never collide and
       the player always sees them in the one panel.
     • Option gates take a ctx describing the ACTING player (role, items,
       gun drawn) — never window globals — so the same registry serves a
       net player later without rework.

   The pieces:
     • OPTION RECORDS — { id, label|fn(t,ctx), slot "e|i|j|k|l", prio,
       bad, hold, distance, needsGunDrawn, needsItem, role,
       canShow(t,ctx), onSelect(t,ctx) }. canShow is the load-bearing
       dynamic gate, re-evaluated against LIVE target state every refresh.
     • LAYERS — options live on a layer ("ped", "ped:cop", "ped:vendor",
       "corpse", "vehicle", "self"); a candidate carries the layers that
       apply to it ("ped:cop" peds also match plain "ped"), plus
       per-entity options (registerFor) and zone options (registerZone).
     • SLOT EXCLUSIVITY — per key slot the highest-prio passing option
       wins. That's how branch menus (your soldier vs a stranger) stay
       mutually exclusive WITHOUT every gate re-checking its siblings.
     • THE KEY MAP (owner 2026-10-22: "IJKL are great for interaction
       options, always ... E is very very overused ... entering the
       helicopter is F but E is entering other vehicles, it's just dumb").
       One rule per key, the same on every thing and every vehicle:
         E       USE the thing you are looking at: a door, a counter, a
                 lift, a crate, a chair. On a living thing (a person, a dog,
                 a horse) tap E is his first harmless option (never a mug,
                 never an order to hurt him: those keep their own letter).
         hold E  THE HANDS on a person (grab / pick up; with a man in your
                 hands tap E sets him down, hold E ties him). On a thing,
                 its heavier verb where one is authored (`hold:true`).
         F       ENTER / EXIT ANY VEHICLE OR MOUNT: car, truck, bike, boat,
                 helicopter, plane, airliner, the state car, a horse. Every
                 option flagged `ride:true` and the ride router; the way out
                 of any seat is systems/seat_exit.js's, also on F. With a man
                 in your hands, F at a car puts him in the back first
                 (city/restrain.js stow).
         I J K L A LIVING THING'S OPTIONS, best first, on him: his trade,
                 his money, the orders about him, the answers to what he
                 just said. Never a verb the attack button already does
                 (Punch is LMB): those are `wheel:true`.
         Q       the card of the car you sit in.
       Touch collapses all of them into "tap the thing" (systems/touch.js).
     • TARGETING — facing-weighted proximity scoring (the camera ray in
       this engine IS the yaw cone) with HYSTERESIS: the current target
       keeps the panel unless a rival scores meaningfully better, so the
       card never flickers between two close peds.
     • GUNPOINT MODE — aim a drawn gun at someone and the panel flips to
       the needsGunDrawn options only (the hostage demands).

   interact.js registers every street verb into this; vehicles.js's old
   F binding is gone — cars surface here like everything else.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  const g = CBZ.game;
  /* WHERE THE CARD RUNS: Gang City, and the archipelago (CBZ.economyMode).
     On the islands only the sources and zones that say `islands: true` are
     asked (a venue's counters, through registerFixtures({islands: true})):
     the city's people, cars and doors are not there, and the islands' own
     verbs (world/island_vehicles.js) keep their pins. */
  function econ() { return g.mode === "city" || !!(CBZ.economyMode && CBZ.economyMode(g.mode)); }
  const _islErr = new Set();
  function islandFail(s, e) { if (_islErr.has(s)) return; _islErr.add(s); console.error("[interactions on the islands: " + (s.id || "?") + "]", e); }

  CBZ.CONFIG = CBZ.CONFIG || {};
  /* ---- INTERACT_REACH_V2 — DISCOVERABILITY -------------------------------
     OWNER: "SHOW INTERACTION OPTION POPUPS MORE OFTEN."

     The card was rare for two separate, unrelated reasons, and only one of
     them was the distance.

     (1) THE REACH. 3.8 m is the ONE number the whole fabric hangs off — it is
     not local to this file. `interact.js:27` and `roleverbs.js:65` both read
     `I.REACH` at load and hand it to every source they own: the ped scan, the
     nearest car, the stash, the bin, the mailbox, the seat, the bed, the
     wanted poster, the street object. So a person is 1.9 m of body plus arms
     from their own centre and the anchor of a counter or a hydrant sits inside
     its collider — 3.8 m centre-to-centre is barely past touching distance,
     and the card only ever appeared when you had already walked THROUGH the
     thing. 5.2 m is a stride and a half of standoff and it moves every one of
     those sources in one assignment, because they all read this constant.

     (2) THE CONE, which is the more interesting half. See `scoreOf` below —
     a facing test is the right way to disambiguate PEOPLE, who walk into your
     view, and the wrong way to pick a PLACE, which cannot.

     Flag default ON; set CBZ.CONFIG.INTERACT_REACH_V2 = false for the exact
     previous behaviour (3.8 m, hard cone), which is a one-line revert of both
     halves at once. Nothing downstream needs telling either way: they read
     CBZ.interactions.REACH. */
  if (CBZ.CONFIG.INTERACT_REACH_V2 == null) CBZ.CONFIG.INTERACT_REACH_V2 = true;
  const REACH_V2 = CBZ.CONFIG.INTERACT_REACH_V2 !== false;
  const REACH = REACH_V2 ? 5.2 : 3.8;   // baseline interaction reach, shared by every source
  const HOLD_T = 0.38;        // seconds a key is down before the HOLD verb fires
  const HYSTERESIS = 0.9;     // a rival candidate must beat the current one by this (~5 degrees of look)
  // How much of the facing bonus a STATIONARY candidate (a zone) is granted
  // without having to be looked at. See scoreOf. 0 = the old hard cone.
  const ZONE_CONE_FLOOR = REACH_V2 ? 0.5 : 0;

  // RIDES AND SEATS SHOW NO CARD. A car, a plane, a tank: the verb is F and
  // it is pinned on the door (city/boarding.js), so a card would only say it a
  // second time. A chair: E sits, and on touch the chair itself is the button.
  // The candidate stays LIVE either way, so E / F / Q still reach it.
  const SILENT_RIDE = { vehicle: 1, "vehicle:inside": 1, milvehicle: 1 };

  /* ---- THE PILOT OWNS THE KEYBOARD (CBZ.CONFIG.FLIGHT_KEYS_OWNED) ---------
     OWNER, verbatim: "e doesnt work to turn planes because it jumps out."
     At the controls of an aircraft Q/E are the rudder (playeraircraft.js) and
     F is the one exit (systems/seat_exit.js). So in a cockpit the interact
     fabric stands DOWN ENTIRELY: no detection pass, no card, no wheel, no
     touch verbs. Nothing can shadow a flight control and nothing ADVERTISES a
     key the pilot must not press. Ground vehicles are untouched: the gate is
     the aircraft handle itself, not ctx.driving. */
  function pilotingAircraft() {
    if (CBZ.CONFIG.FLIGHT_KEYS_OWNED === false) return false;
    const P = CBZ.player;
    return !!(P && P._aircraft);
  }

  const layers = Object.create(null);   // layer name -> [option, ...]
  const sources = [];                    // candidate finders (peds, cars, zones…)
  const zones = [];                      // point+radius interaction spots
  const descs = Object.create(null);     // kind -> fn(t,ctx) -> {label, note}
  const verbCards = [];                  // multi-verb card providers (see below)
  let seq = 0;
  let dirty = false;                     // force a panel rebuild next pass

  function prep(o) {
    if (!o.id) o.id = "opt" + (++seq);
    if (o.prio == null) o.prio = 0;
    return o;
  }
  function register(layer, opt) {
    prep(opt); opt.layer = layer; if (opt.thumb && /^ped/.test(layer)) THUMB.push(opt);
    (layers[layer] || (layers[layer] = [])).push(opt);
    dirty = true;
    return opt.id;
  }
  // entity-specific options ride on the entity itself (cheap, GC-safe: dies with it)
  function registerFor(entity, opt) {
    if (!entity) return null;
    prep(opt);
    (entity._iopts || (entity._iopts = [])).push(opt);
    dirty = true;
    return opt.id;
  }
  // a ZONE is an interaction spot with no entity (a counter, a rope, a door):
  // { id, kind, find(px,pz,ctx)->target|null, radius?, options:[...], prio? }
  // find returns the thing the options act on (or a truthy token); position for
  // scoring comes from target.pos / target.x,z when present.
  function registerZone(z) {
    prep(z);
    if (z.options) z.options.forEach(prep);
    zones.push(z);
    dirty = true;
    return z.id;
  }
  // a SOURCE feeds candidates: { id, kind, layers:[...], prio, gunpoint?, find(px,pz,ctx,push) }
  // push(target, dist, extra) — extra may carry {layers, kind, zone} overrides.
  function registerSource(s) { prep(s); sources.push(s); return s.id; }
  function describe(kind, fn) { descs[kind] = fn; }
  function unregister(id) {
    for (const k in layers) { const a = layers[k], i = a.findIndex((o) => o.id === id); if (i >= 0) { a.splice(i, 1); dirty = true; return true; } }
    let i = zones.findIndex((z) => z.id === id); if (i >= 0) { zones.splice(i, 1); dirty = true; return true; }
    i = sources.findIndex((s) => s.id === id); if (i >= 0) { sources.splice(i, 1); dirty = true; return true; }
    return false;
  }
  // is an option with this id registered on any layer? An AUDIT probe (the
  // dialogue ratchet's legacy-talk census reads this instead of guessing at
  // registrations from file contents) — never a gameplay gate.
  function hasOption(id) {
    for (const k in layers) { const a = layers[k]; for (let i = 0; i < a.length; i++) if (a[i].id === id) return true; }
    return false;
  }
  // A VERB-CARD PROVIDER: fn(pick, rows, ctx) may return REPLACEMENT rows
  // built from the same gated pool (rows._pass), e.g. city/dialogue.js's two
  // answers. Only rows keyed "e" or "f" stay keys; any other row (a second
  // answer) is moved into the Q wheel, first in line. First provider wins.
  function registerVerbCard(fn) { if (typeof fn === "function") verbCards.push(fn); return verbCards.length; }

  // ---- ctx: the ACTING player, packaged. Gates read THIS, never globals -----
  // (multiplayer-shaped: a net layer can hand a remote player's ctx in later)
  const _ctx = {
    actor: null, pos: null, driving: false, vehicle: null,
    gun: null, gunDrawn: false,
    items: null, role: "", wanted: 0,
    cash: 0, local: true, cuffed: false,
  };
  const _emptyItems = {};
  const _wallOpt = { slotOver: 0 };
  let _gOut = null, _gSrc = null, _gQx = 0, _gQz = 0, _gCtx = null;
  function _push(t, d, extra) {
    if (!t) return;
    if (dismissT > 0 && t === dismissedTarget) return;
    const src = _gSrc;
    const kind = (extra && extra.kind) || src.kind;
    if (walledOff(t, kind, _gCtx)) return;
    _gOut.push({
      t, d: d == null ? 0 : d, kind,
      layers: (extra && extra.layers) || src.layers || [], base: src.prio || 0,
      gunpoint: !!src.gunpoint, held: !!(src.held || (extra && extra.held)), zone: (extra && extra.zone) || null, src, qx: _gQx, qz: _gQz,
    });
  }
  function buildCtx() {
    const P = CBZ.player;
    const it = CBZ.cityCurrentWeapon && CBZ.cityCurrentWeapon();
    // A gun is only "drawn" if it's actually a FIREARM the player is holding —
    // not melee and NOT holstered. cityCurrentWeapon() ignores the holster flag,
    // so we gate on cityHasGun() (the single source of truth: not melee, not
    // holstered, a real equipped gun). Without this, holstering to FISTS still
    // read as gunDrawn — surfacing the "src-gunpoint" target and throwing meek
    // peds' hands up the moment you APPROACHED them unarmed.
    const drawn = !!(it && it.gun) && !!(CBZ.cityHasGun && CBZ.cityHasGun());
    _ctx.actor = P; _ctx.pos = P.pos; _ctx.driving = !!P.driving; _ctx.vehicle = P._vehicle || null;
    _ctx.gun = drawn ? it : null; _ctx.gunDrawn = drawn;
    _ctx.items = g.cityInv || _emptyItems; _ctx.role = g.career || ""; _ctx.wanted = g.wanted | 0;
    _ctx.cash = g.cash | 0; _ctx.local = true;
    // hands behind the back (CBZ.arrest.playerCuffed): only a cuffOk option
    // (the booking desk you are walked to) survives the gate below
    _ctx.cuffed = !!(CBZ.cuffedPlayer && CBZ.cuffedPlayer.on());
    return _ctx;
  }
  function hasItem(ctx, need) {
    if (typeof need === "function") return !!need(ctx);
    return ((ctx.items && ctx.items[need]) | 0) > 0;
  }

  /* ---- GATHER: every source and zone, asked about ONE point --------------
     The detection pass asks about the player's feet. A TAP asks the same
     finders about points along the finger's ray (tapPick below), so anything
     that can be reached with E can be reached with a finger, from across the
     room, with no second registry. `far` = a tap scan: gunpoint sources (an
     aimed gun is not a tap) and your own car are left out. */
  /* NOTHING THROUGH A WALL. Every source finds by distance, so a register,
     a stash, a body or a person on the far side of a wall was in reach and
     offered its verbs. A candidate counts only if a hand can get to it: no
     wall (CBZ.wallBetween, the physics colliders) between your chest and it.
     Your own car's inside and a target with no place of its own are exempt. */
  const _wallCache = typeof WeakMap === "function" ? new WeakMap() : null;
  const _WALL_EPS2 = 0.15 * 0.15;
  function walledOff(t, kind, ctx) {
    if (!CBZ.wallBetween || !ctx || !ctx.pos || ctx.driving || kind === "vehicle:inside") return false;
    const tp = t.pos || (t.group && t.group.position) || (t.x != null && t.z != null ? t : null);
    if (!tp || tp.x == null || tp.z == null) return false;
    const P = ctx.pos;
    // far targets are the big things (a lot, a building) whose point is their middle
    if (Math.hypot(tp.x - P.x, tp.z - P.z) > 6) return false;
    const y = (+P.y || 0) + 1.25;   // over a counter (~1.0-1.1 m), as a hand goes
    if (_wallCache && typeof t === "object") {
      const c = _wallCache.get(t);
      if (c && (scanGen - c.g) < 10 && Math.abs(c.py - y) < 0.15) {
        const dpx = P.x - c.px, dpz = P.z - c.pz, dtx = tp.x - c.tx, dtz = tp.z - c.tz;
        if (dpx * dpx + dpz * dpz <= _WALL_EPS2 && dtx * dtx + dtz * dtz <= _WALL_EPS2) return c.res;
      }
    }
    _wallOpt.slotOver = (+P.y || 0) + 0.7;
    const res = !!CBZ.wallBetween(P.x, P.z, tp.x, tp.z, y, _wallOpt);
    if (_wallCache && typeof t === "object") {
      let c = _wallCache.get(t);
      if (!c) { c = { px: 0, py: 0, pz: 0, tx: 0, tz: 0, g: 0, res: false }; _wallCache.set(t, c); }
      c.px = P.x; c.py = y; c.pz = P.z; c.tx = tp.x; c.tz = tp.z; c.g = scanGen; c.res = res;
    }
    return res;
  }
  const _fixCache = [], _zoneCache = [];
  let _fzCacheGen = -99, _fzCacheX = 1e9, _fzCacheZ = 1e9, _fzCacheY = 1e9, _fzCacheYaw = 1e9;
  let _fzCacheMode = "", _fzCacheDriving = false, _fzCacheGun = false, _fzCacheCuffed = false;
  let _fzCacheSrcLen = -1, _fzCacheZoneLen = -1;
  let _noPedsGen = -99, _noPedsVal = false, _noCopsVal = false;
  function gatherAt(qx, qz, ctx, out, far) {
    _gOut = out; _gQx = qx; _gQz = qz; _gCtx = ctx;
    const mode = g.mode, city = mode === "city";
    if (!far || _noPedsGen !== scanGen) {
      _noPedsGen = scanGen;
      _noPedsVal = !!(CBZ.net && CBZ.net.noSim && CBZ.net.noSim() && !(CBZ.cityPeds && CBZ.cityPeds.length));
      _noCopsVal = _noPedsVal && !(CBZ.cityCops && CBZ.cityCops.length);
    }
    const noPeds = _noPedsVal, noCops = _noCopsVal;
    const yaw = CBZ.cam ? CBZ.cam.yaw : 0;
    const py = (ctx && ctx.pos && ctx.pos.y) || 0;
    let useFzCache = false, fzMiss = false;
    if (!far) {
      let dyaw = Math.abs(yaw - _fzCacheYaw);
      if (dyaw > Math.PI) dyaw = 2 * Math.PI - dyaw;
      const dx = qx - _fzCacheX, dz = qz - _fzCacheZ;
      if ((scanGen - _fzCacheGen) < 8 && dx * dx + dz * dz < 0.0625 && Math.abs(py - _fzCacheY) < 0.5 &&
          dyaw < 0.05 && mode === _fzCacheMode && !!ctx.driving === _fzCacheDriving &&
          !!ctx.gunDrawn === _fzCacheGun && !!ctx.cuffed === _fzCacheCuffed &&
          sources.length === _fzCacheSrcLen && zones.length === _fzCacheZoneLen) {
        useFzCache = true;
      } else {
        fzMiss = true;
        _fixCache.length = 0; _zoneCache.length = 0;
      }
    }
    for (const s of sources) {
      if (!city && !s.islands) continue;
      if (s.driving !== undefined && !!s.driving !== ctx.driving) continue;
      if (far && (s.gunpoint || s.kind === "vehicle:inside")) continue;
      if (s.fixture && !far) {
        if (useFzCache) continue;
        _gSrc = s; _gOut = _fixCache;
        try { s.find(qx, qz, ctx, _push); } catch (e) { if (!city) islandFail(s, e); else throw e; }
        _gOut = out;
        continue;
      }
      if (noPeds && (s.id === "src-ped" || s.id === "src-vendor" || s.id === "src-corpse" || s.id === "src-vendor-gunpoint" || (s.id === "src-gunpoint" && noCops))) continue;
      _gSrc = s;
      try { s.find(qx, qz, ctx, _push); } catch (e) { if (!city) islandFail(s, e); else if (!far) throw e; }
    }
    if (!far) {
      for (let i = 0; i < _fixCache.length; i++) {
        const c = _fixCache[i];
        if (dismissT > 0 && c.t === dismissedTarget) continue;
        out.push(c);
      }
    }
    if (useFzCache) {
      for (let i = 0; i < _zoneCache.length; i++) {
        const c = _zoneCache[i];
        if (dismissT > 0 && c.t === dismissedTarget) continue;
        out.push(c);
      }
      return;
    }
    for (const z of zones) {
      if (!city && !z.islands) continue;
      if (z.driving !== undefined && !!z.driving !== ctx.driving) continue;
      let t = null;
      try { t = z.find(qx, qz, ctx); } catch (e) { if (!city) islandFail(z, e); else if (!far) throw e; }
      if (!t) continue;
      const tx = t.pos ? t.pos.x : (t.x != null ? t.x : qx), tz = t.pos ? t.pos.z : (t.z != null ? t.z : qz);
      const d = Math.hypot(qx - tx, qz - tz);
      if (z.radius != null && d > z.radius) continue;
      if (walledOff(t, z.kind, ctx)) continue;
      const item = { t, d, kind: z.kind || "zone", layers: z.layers || [], base: z.prio || 0, gunpoint: false, zone: z, src: z, qx, qz };
      if (fzMiss) _zoneCache.push(item);
      out.push(item);
    }
    if (fzMiss && dismissT <= 0) {
      _fzCacheGen = scanGen; _fzCacheX = qx; _fzCacheZ = qz; _fzCacheY = py; _fzCacheYaw = yaw;
      _fzCacheMode = mode; _fzCacheDriving = !!ctx.driving; _fzCacheGun = !!ctx.gunDrawn; _fzCacheCuffed = !!ctx.cuffed;
      _fzCacheSrcLen = sources.length; _fzCacheZoneLen = zones.length;
    }
  }

  /* ---- AIMED: the keyboard's look gate, in one place ----------------------
     A wall of guns, a row of display cases, three bank windows: on a keyboard
     you choose one by LOOKING at it, so a fixture only offers itself inside
     a cone. A finger chooses by touching it, so on touch (and for a tap scan)
     the cone is off and every fixture in reach is a candidate. */
  function aimed(ctx, x, z, minDot) {
    if (ctx && ctx.tap) return true;
    if (CBZ.touchMode) return true;
    const P = (ctx && ctx.pos) || (CBZ.player && CBZ.player.pos);
    if (!P) return false;
    const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz);
    if (d < 0.05) return true;
    const yaw = CBZ.cam ? CBZ.cam.yaw : 0;
    return (dx / d) * -Math.sin(yaw) + (dz / d) * -Math.cos(yaw) >= (minDot == null ? 0.55 : minDot);
  }

  /* ---- FIXTURES: the things in a room you choose between -----------------
     The store counters (the gun wall, the racks, the cases, the bank windows,
     the pawn desks, the shelves) each used to run a PRIVATE copy of the same
     loop: a look-pick, a prompt div in the middle of the screen and a
     capture-phase E listener that fought the card for the key. On touch they
     had nothing but that div. They are candidates here now, like a person:
       registerFixtures({ id, kind, prio, list(ctx, qx, qz) -> [fixture] | null,
         reach(f)?, dot(f)?, name(f) -> card title, verbs: [option...] })
     `list` returns the room's fixtures only while the room is live (built,
     the point asked about is inside it); each fixture needs x, z. Verbs are ordinary options
     on the layer `kind`: E is the best one, Q / a tap shows them all. */
  function registerFixtures(spec) {
    const kind = spec.kind || spec.id;
    // (each a number for all of them, or asked of the one)
    const each = function (v, d) { return typeof v === "function" ? v : function () { return v != null ? v : d; }; };
    const reach = each(spec.reach, 3), dot = each(spec.dot, 0.55);
    registerSource({
      id: spec.id, kind: kind, layers: [kind], prio: spec.prio || 8, driving: spec.driving != null ? spec.driving : false,
      islands: !!spec.islands, fixture: true, thumb: spec.thumb, near: spec.near, after: spec.after, look: spec.look, rides: spec.rides, only: spec.only,
      find: function (px, pz, ctx, push) {
        const list = spec.list(ctx, px, pz);
        if (!list) return;
        for (let i = 0; i < list.length; i++) {
          const f = list[i];
          if (!f || f.x == null) continue;
          const d = Math.hypot(f.x - px, f.z - pz);
          if (d > reach(f) || !aimed(ctx, f.x, f.z, dot(f))) continue;
          push(f, d);
        }
      },
    });
    for (const o of spec.verbs || []) { if (o.campaignSafe == null) o.campaignSafe = true; register(kind, o); }
    if (spec.name) describe(kind, function (t, ctx) { return { label: spec.name(t, ctx) || "" }; });
    return spec.id;
  }


  // The authored hitman campaign owns progression while it is active. Keep the
  // physical interaction fabric (vehicles, aircraft, doors, loot, counters,
  // food, etc.) live, but do not let a hidden legacy prompt silently start a
  // second job/fight/activity or a free-roam pedestrian branch underneath the
  // current contract. Explicit campaignSafe/campaignBlocked flags give future
  // registrations a feature-detected override without coupling them here.
  const CAMPAIGN_ACTIVITY_ID = /(^|[-_])(activity|arena|bet|bout|boxing|career|challenge|club|crew|fare|fight|gala|gig|heist|job|mma|paintball|payroll|prospect|race|racer|raceway|recruit|speedway)([-_]|$)/i;
  const CAMPAIGN_ACTIVITY_VENDOR = {
    bar: 1, gym: 1, security: 1, casino: 1, raceway: 1,
    arena: 1, paintball: 1, cityhall: 1, airfield: 1, racepark: 1,
  };
  function campaignOwnsMission() {
    try { return !!(CBZ.cityCampaignOwnsMission && CBZ.cityCampaignOwnsMission()); }
    catch (e) { return false; }
  }
  function campaignAllows(o, t, cand) {
    if (!campaignOwnsMission()) return true;
    if (o.campaignSafe === true) return true;
    if (o.campaignBlocked === true) return false;

    const ls = (cand && cand.layers) || [];
    const vendor = ls.indexOf("ped:vendor") >= 0;
    // All ordinary city-ped/city-cop branches are free-roam side content. A
    // future authored character verb can opt back in with campaignSafe:true.
    if (!vendor && (ls.indexOf("ped") >= 0 || ls.indexOf("ped:civ") >= 0 || ls.indexOf("ped:cop") >= 0)) return false;

    const id = String(o.id || "");
    if (id === "vendor-shop") {
      const kind = t && t.vendor && t.vendor.kind;
      if (kind && CAMPAIGN_ACTIVITY_VENDOR[kind]) return false;
    }
    if (id === "rs-turn-in") return false;
    return !CAMPAIGN_ACTIVITY_ID.test(id);
  }

  // ---- option gating ---------------------------------------------------------
  // gunpoint=true → ONLY needsGunDrawn options (the demands replace street verbs)
  function passes(o, t, ctx, gunpoint, d, cand) {
    if (ctx.cuffed && !o.cuffOk) return false;
    if (o.needsPockets && CBZ.cityPocketsBlocked?.(t)) return false;
    if (!campaignAllows(o, t, cand)) return false;
    if (gunpoint !== !!o.needsGunDrawn) return false;
    if (o.needsGunDrawn && !ctx.gunDrawn) return false;
    if (o.role && ctx.role !== o.role) return false;
    if (o.needsItem && !hasItem(ctx, o.needsItem)) return false;
    if (o.distance != null && d != null && d > o.distance) return false;
    if (o.canShow && !o.canShow(t, ctx)) return false;
    return true;
  }
  function labelOf(o, t, ctx) { return typeof o.label === "function" ? o.label(t, ctx) : o.label; }

  // ---- social weight: does this person consider the player worth hearing? ---
  // Level is the loudest signal (a Lv.1 nobody cannot walk up to a Lv.80 boss
  // and issue meaningful requests), but an existing relationship and permanent
  // named-identity history can earn a hearing.  This is one shared read so the
  // prompt, the dossier and future dialogue all agree about who matters.
  function interactionStanding(t) {
    const pl = CBZ.cityPlayerLevel ? CBZ.cityPlayerLevel() : 1;
    const tl = CBZ.cityLevel ? CBZ.cityLevel(t) : 1;
    const r = t && (t.relPlayer || (CBZ.cityRel && CBZ.cityRel(t)));
    let score = 50 + (pl - tl) * 2.25;
    if (r) score += (r.respect || 0) * 0.28 + (r.loyalty || 0) * 0.22 +
      (r.affection || 0) * 0.10 + (r.fear || 0) * 0.06 - (r.grudge || 0) * 0.25;
    let ident = null;
    if (t && t._identityId && CBZ.cityIdentities && CBZ.cityIdentities.get) ident = CBZ.cityIdentities.get(t._identityId);
    if (ident && ident.history) score += Math.min(12, ident.history.length * 2);
    score = Math.max(0, Math.min(100, Math.round(score)));
    const gap = tl - pl;
    let tier = "commands attention";
    if (score < 15) tier = "ignored";
    else if (score < 32) tier = "unlikely to listen";
    else if (score < 55) tier = "heard";
    else if (score < 75) tier = "matters";
    return { playerLevel: pl, targetLevel: tl, gap, score, tier, canInfluence: score >= 25 || (r && (r.loyalty >= 55 || r.affection >= 65)) };
  }
  CBZ.cityInteractionStanding = interactionStanding;

  // Only consensual/social asks are standing-gated.  Getting in a vehicle,
  // buying an item, surrendering, arresting, looting or committing violence is
  // a physical action and must never become impossible because of a level gap.
  const SOCIAL_ID = /(recruit|hire|favor|prospect|claim-crew|promote|roll|lead|alibi|license|range|meet|petition|endorse|lobby)/i;
  function isHuman(t) { return !!(t && !t.animal && (t.kind === "cop" || t.kind === "security" || t.char || t.vendor || t.relPlayer)); }
  function standingGates(o, t) { return isHuman(t) && !o.bad && SOCIAL_ID.test(String(o.id || "") + " " + String(o.label || "")); }
  function rememberChoice(t, verb, yes) {
    if (!t || !t._identityId || !CBZ.cityIdentities || !CBZ.cityIdentities.get) return;
    const rec = CBZ.cityIdentities.get(t._identityId);
    if (!rec || !Array.isArray(rec.history)) return;
    rec.history.push({ t: yes ? "interaction-yes" : "interaction-no", at: Date.now ? Date.now() : 0, verb: String(verb || "") });
    // Identity history is durable, not an unbounded telemetry log.
    if (rec.history.length > 40) rec.history.splice(0, rec.history.length - 40);
  }

  // GRAMMAR LAW (owner): the target's NAME appears exactly ONCE — as the card
  // title. An option label is a BUTTON: a bare verb phrase, never a sentence,
  // never a question, and NEVER the name again ("Zip Marcus's wrists" → "Zip
  // wrists"). This is the SHARED seam: every registered label — street verbs,
  // restrain, packages, aircraft crew — passes through here, so a caller that
  // still interpolates a name is corrected at display time. Possessives drop
  // clean ("Marcus's wrists" → "wrists"); a bare name drops with its orphaned
  // trailing preposition ("Talk to Marcus" → "Talk"), keeping any emoji tail.
  function stripTargetName(text, t) {
    let s = String(text || "");
    const n = t && t.name ? String(t.name).trim() : "";
    if (n) {
      const sLo = s.toLowerCase();
      if (sLo.indexOf(n.toLowerCase()) < 0 && n.indexOf(" ") < 0) return s.trim() || String(text || "");
      const parts = n.indexOf(" ") >= 0 ? [n].concat(n.split(/\s+/).filter((w) => w.length >= 3)) : [n];
      let touched = false;
      for (let i = 0; i < parts.length; i++) {
        const w = parts[i];
        if (sLo.indexOf(w.toLowerCase()) < 0) continue;
        touched = true;
        const esc = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
        s = s.replace(new RegExp("\\b" + esc + "['’]s\\s*", "gi"), "");
        s = s.replace(new RegExp("\\s*\\b" + esc + "\\b", "gi"), "");
      }
      if (!touched) return s.trim() || String(text || "");
      s = s.replace(/\s{2,}/g, " ").trim();
      s = s.replace(/\s+(?:to|on|with|of|at|for|from)\s*([^\w\s]*)$/i, (m, tail) => (tail ? " " + tail : ""));
    }
    return s.trim() || String(text || "");
  }

  // Resolve a candidate into its KEY ROWS. OWNER DOCTRINE: a card lists ONLY
  // doable actions; declining is walking away, never a "NO" row. The whole
  // gated pool is sorted once by authored priority and split by KEY.
  // A THING:
  //   E tap   the best ordinary verb      (at most one)
  //   E hold  the best `hold:true` verb   (at most one)
  //   F       the best `ride:true` verb   (at most one)
  // A LIVING THING (a person, the man in your hands, a dog, an animal):
  //   I J K L its first four options, best first (finishRows keys them)
  //   E       the hands (rs-hand-*: hold E grab, tap E set him down), else
  //           tap E is his first harmless option
  //   F       the mount (a horse) or the ride he offers (the state car)
  // Everything else in the pool is still reachable: it is the Q wheel's
  // (rows._pass, in this same order). A `wheel:true` verb is never a key:
  // that is where a verb the attack button already does (Punch) lives.
  function isRide(o) { return !!(o && o.ride); }
  const OPT_KEYS = ["i", "j", "k", "l"];
  function living(cand) {
    const ls = cand && cand.layers;
    if (!ls) return false;
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i];
      if (l === "ped" || l === "pedheld" || l === "dog" || l === "animal" || l.indexOf("ped:") === 0) return true;
    }
    return false;
  }
  // A BODY IS STILL A PERSON ON THE CARD: a dead man's Loot / Strip /
  // Unstrap take I J K exactly as a knocked-out man's do. They were a thing's
  // card (one tap E, everything else on the wheel).
  function personRows(cand) {
    return living(cand) || !!(cand && cand.zone && cand.zone.person) || !!(cand && cand.layers && cand.layers.indexOf("corpse") >= 0) || !!(STEP && cand && same(STEP.t, cand.t) && stepLives());      // (what follows from a word: a key each)
  }
  // THE HANDS (city/restrain.js): the only verbs on a person's E. Grab /
  // Pick up is hold E, the man in your hands goes down on tap E and is tied
  // on hold E. Carry is an option (I); Throw is the attack button's (LMB).
  const HAND_E = { "rs-hand-grab": 1, "rs-hand-drop": 1, "rs-hand-cuff": 1 };
  function isHand(o) { return !!(o && HAND_E[o.id]); }
  function choiceScore(o, i, gp) {
    let s = (o.prio || 0) * 10 - i * 0.001;
    if (o.slot === "e") s += 18;                 // authored primary remains primary
    if (!gp && o.bad) s -= 240;                   // conversation before random assault
    if (gp) {
      if (o.id === "gp-rob") s += 500;           // least-destructive demand first
      if (/execute|kill/i.test(o.id || "")) s -= 500;
    }
    return s;
  }
  /* ONE WORD LEADS TO THE NEXT (owner, 2026-12-23: "I hate how there's just these More buttons. You can ask for a haircut,
     and then it adds more interaction options. You can grab someone, and then it adds more").
     Nobody and nothing has more than three words at once, and there is no word for "the rest": what comes after a word is
     hung on whoever it was said to, and while he stands there these are the only words that one has: on the phone's
     column, on the keys, on a tap.
       an option with   next: (t, ctx) => set        (instead of onSelect, or after it)
       from anywhere    CBZ.interactions.then(t, set, o)
         set   [{ id, label, fn, bad, say, next }], four at the most
         o     { name, reach: metres (4.5), secs: how long it stands unanswered (20), armed: with a gun in the hand too, seat: in a car }
     They go when one of them is said (whose own `next`, or a `then` in its fn, hangs the following), when he walks off, when
     the one they hang on is dead or down, and when the time is up. */
  let STEP = null;
  const posOf = (t) => t && (t.pos || (t.x != null ? t : null));
  function then(t, set, o) {
    o = o || {}; const L = (typeof set === "function" ? set(t) : set || []).filter(Boolean); if (!t || !L.length) { STEP = null; dirty = true; return false; }
    if (L.length > 4) console.warn("[one word leads to the next] " + L.length + " words at once: " + L.map((v) => typeof v.label === "function" ? "?" : v.label).join(", "));
    const S = STEP = { t: t, o: o, until: nowS() + (o.secs || 20), was: !!t.dead, opts: null };
    S.opts = L.map((v, i) => ({ fromStep: true, id: v.id || "next-" + i, label: v.label, bad: !!v.bad, harm: !!v.harm, say: v.say, slot: "ef"[i] || "", thumb: true, forceYes: true, campaignSafe: true, prio: 900 - i, canShow: v.canShow, next: v.next, head: !!v.head, nextName: v.nextName || o.name, nextArmed: v.nextArmed || o.armed,
      onSelect: function (q, ctx) { if (STEP === S) STEP = null; if (v.fn) v.fn(q, ctx); } }));
    dirty = true; return true;
  }
  function stepLives() {
    const S = STEP; if (!S) return null; const p = posOf(S.t), P = CBZ.player && CBZ.player.pos;
    const gone = S.t.netKind === "player" && (!CBZ.net?.active || S.t.driving || S.t.loading || CBZ.netRemoteActor?.(S.t.netId) !== S.t);
    if (gone || nowS() > S.until || !P || (S.t.dead && !S.was) || p && Math.hypot(p.x - P.x, (p.z || 0) - P.z) > (S.o.reach || (S.o.person ? REACH + 0.3 : 4.5)) || (!S.o.armed && CBZ.cityHasGun && CBZ.cityHasGun())) { STEP = null; dirty = true; return null; }
    return S;
  }
  const same = (a, b) => a === b || !!a && !!b && a.id != null && a.id === b.id && !a.pos && !b.pos;
  function stepFor(t) { const S = STEP && same(STEP.t, t) ? stepLives() : null; if (!S) return null; const L = S.opts.filter((o) => !o.canShow || o.canShow(t)); return L.length ? L : null; }
  // (a place of its own, so that the keys find it whatever it hangs on: nobody can walk up to the chair he sits in)
  registerZone({ id: "zone-next", islands: true, kind: "next", prio: 90, find: function () { const S = stepLives(); return S ? S.t : null; } });
  // the same for the phone's column: { name, set } or null
  function stepHeading(S) {
    return S.o.person ? personHeading(S.t) : S.o.name || named && named.t === S.t && named.name || "";
  }
  function stepWords(seat) {
    const S = stepLives(); if (!S || !!S.o.seat !== !!seat) return null; const L = stepFor(S.t); if (!L) return null; const ctx = buildCtx();
    return { name: stepHeading(S), set: L.map((o) => ({ id: o.id, label: sayHTML(String(labelOf(o, S.t, ctx) || "")), fn: function () { fireOn({ t: S.t, layers: [], d: 0 }, o); } })) };
  }
  function gatedPool(cand, ctx) {
    const t = cand.t, gp = !!cand.gunpoint;
    if (STEP) { const L = stepFor(t); if (L) { L._raw = L; return L; } }
    let pool = [];
    // `_iOnly`: a person who is his job (the President's staff, an agent of
    // the detail) offers only his own verbs, never the street's. An option
    // flagged `anyone` still reaches him: the President's orders about a man
    // (city/orders.js Attack / Detain) work on literally anyone.
    // (WHOEVER IS IN YOUR HANDS IS IN YOUR HANDS, whatever he does for a living: a press secretary by the collar had one word, "Dismiss")
    const inHands = cand.layers.indexOf("pedheld") >= 0, only = !!(t && t._iOnly) && !inHands;
    // `_iBout`: a man you are in a sanctioned bout with (games/boxing.js).
    // Mid-fight he is your opponent and nothing else: not even the `anyone`
    // verbs (Threaten, Kill) reach him, only what the bout hangs on him.
    const bout = !!(t && t._iBout);
    // WHAT A PERSON OFFERS IS WHAT HE IS: city/roles.js's table (role ->
    // verbs). A guard is bribed and robbed of his card, a keeper sells and is
    // robbed, a stranger is punched, mugged, dipped. The street layer's
    // options pass through it; his own per-entity options never do.
    const R = (!only && t && cand.layers.indexOf("ped") >= 0 && CBZ.cityRoles) ? CBZ.cityRoles : null;
    const role = R ? R.roleOf(t) : null;
    // A knocked-out / unconscious person only accepts physical body verbs
    // (`koOk`: Loot, Unstrap, Strip, Pick up, Cuff, Take card, tactical orders),
    // never awake social/talk/bribe/threaten prompts or per-entity `_iopts`.
    const ko = !!(t && cand.layers && cand.layers.indexOf("ped") >= 0 && CBZ.cityIsKnockedOut && CBZ.cityIsKnockedOut(t));
    for (const ln of cand.layers) {
      // Remote players and battle units have their own authority and
      // equipment. Share only the four orders that act on these bodies.
      if (ln === "ped:security") {
        for (const o of layers.ped || []) if (/^order-(detain|kill|call-off)$/.test(o.id) && (!ko || o.koOk)) pool.push(o);
        continue;
      }
      const a = layers[ln];
      if (!a) continue;
      if (bout) continue;
      if (only) { for (let i = 0; i < a.length; i++) if (a[i].anyone && (!ko || a[i].koOk)) pool.push(a[i]); }
      else if (R) { for (let i = 0; i < a.length; i++) if (R.allows(role, a[i]) && (!ko || a[i].koOk)) pool.push(a[i]); }
      else { for (let i = 0; i < a.length; i++) if (!ko || a[i].koOk) pool.push(a[i]); }
    }
    if (t && t._iopts && !inHands) {
      for (let i = 0; i < t._iopts.length; i++) if (!ko || t._iopts[i].koOk) pool.push(t._iopts[i]);
    }
    if (cand.zone && cand.zone.options) pool = pool.concat(cand.zone.options);
    const pass = [];
    for (let i = 0; i < pool.length; i++) {
      const o = pool[i];
      if (passes(o, t, ctx, gp, cand.d, cand)) pass.push({ o: o, s: choiceScore(o, i, gp) });
    }
    pass.sort((x, y) => y.s - x.s);
    return inOrder(cand, pass.map((x) => x.o));
  }
  /* WHAT ONE SAYS TO A PERSON IS IN ORDER: three words at the most, the others behind the one that leads to them
     (city/peoplewords.js). _raw: all of it, for whoever looks an option up by its id (city/dialogue.js). */
  function inOrder(cand, L) {
    const W = CBZ.peopleWords, ls = cand.layers; if (!W || !ls) return L; const body = ls.indexOf("ped") >= 0 || ls.includes("ped:security") || ls.indexOf("pedheld") >= 0 || ls.indexOf("corpse") >= 0;
    const t = cand.t, gp = !!cand.gunpoint, c = { t: t, kind: cand.kind, layers: ls.slice(), d: cand.d, gunpoint: gp, zone: cand.zone, src: cand.src };      // (his own: the scan's are used again)
    const out = W[body ? "fold" : "things"](c, L, { alive: (o) => passes(o, t, buildCtx(), gp, 0, c), fire: (o) => fireOn(c, o), label: (o) => String(labelOf(o, t, buildCtx()) || "") });
    out._raw = L; return out;
  }
  /* the same for a column by the thumb: [{ id, label, bad, fn }]. Whoever has somebody in his hands asks it (city/restrain.js) */
  function wordsOf(cand) {
    const ctx = buildCtx(); return gatedPool(cand, ctx).filter((o) => !o.speak && !o.silent).map((o) => ({ id: o.id, bad: !!o.bad, label: o.say ? sayHTML(proposalOf(o, cand.t, ctx)) : esc(verbHead(labelOf(o, cand.t, ctx))), fn: function () { fireOn(cand, o); dirty = true; } }));
  }
  function proposalOf(o, t, ctx) {
    // (what one says keeps its question mark: "Any work" is not a question. And the name of whom it is
    // said to: "Good day, Mrs" stood on the button before Mrs Vane)
    const s = String(labelOf(o, t, ctx) || "Continue");
    return o.say ? s.replace(/\.+$/, "") : stripTargetName(s.replace(/[?.!]+$/, ""), t);
  }
  function keyRow(key, hold, o, t, ctx) {
    const proposal = proposalOf(o, t, ctx);
    const standing = standingGates(o, t) ? interactionStanding(t) : null;
    return { key: key, hold: hold, label: o.say ? proposal : verbHead(proposal), bad: !!o.bad, opt: o, decision: "yes", proposal: proposal, standing: standing };
  }
  function resolveRows(cand, ctx) {
    const t = cand.t;
    const all = gatedPool(cand, ctx);
    // A `speak` option is not a verb: it is what the person SAYS when you
    // come up to him (approach() below). It never becomes a row.
    let speak = null;
    const pass = []; pass._raw = all._raw;
    for (let i = 0; i < all.length; i++) { if (all[i].speak) { if (!speak) speak = all[i]; } else pass.push(all[i]); }
    if (!pass.length && !speak) return null;
    let tap = null, hold = null, ride = null;
    // THREE WORDS, IN THE ORDER THEY HAVE, on whatever keys: a person's on I J K (his hands on E), a thing's first on E, what
    // wants a held key on hold E, the others on I J K, a ride on F. The card, the column by the thumb and a tap show this row.
    const rows = [], who = personRows(cand);
    for (const o of pass) {
      if (o.wheel || o.silent && !isRide(o) && !isHand(o)) continue;
      if (isRide(o)) { if (!ride) { ride = o; rows.push(keyRow("f", false, o, t, ctx)); } }
      else if (who ? isHand(o) && o.hold : o.hold && !hold) { if (!hold) { hold = o; rows.push(keyRow("e", true, o, t, ctx)); } }
      else if (!tap && (who ? isHand(o) : true)) { tap = o; rows.push(keyRow("e", false, o, t, ctx)); }
      else rows.push(keyRow("o", false, o, t, ctx));
    }
    rows._pass = pass;   // the full gated pool, best first: the Q wheel reads it
    rows._speak = speak; // what he says as you come up (never a row)
    return rows;
  }

  /* ---- HE SPEAKS AS YOU COME UP. THERE IS NO TALK VERB. ------------------
     OWNER (2026-10-09): "You shouldn't have to press Talk. When you press
     someone to see the interaction options, they should talk if they have
     something to say." An option registered with `speak: true` is that
     line: it fires by itself the moment the person becomes the one you are
     looking at (or tap), once per approach. A man with no speak option says
     nothing and shows only his verbs. No repeat chatter: the same man is not
     re-asked until you have looked away, and then not inside his hold
     (option `speakCD` seconds, default 40). What he says is the line; his
     replies are verbs (E / hold E / the wheel, or the campaign card's pinned
     replies on him). */
  let approachT = null;
  function nowS() { return (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now()) / 1000; }
  // your own hands are at it (a robbery, a dip, a threat: systems/verbs.js deed; on their way to his collar; on his clothes:
  // interact.js atBody): no words until they are done
  const atIt = () => {
    const v = CBZ.verbs, me = CBZ.city && CBZ.city.playerActor; if (!v || !me) return false;
    const S = v.sessionOf && v.sessionOf(me), K = v.pickupOf && v.pickupOf(CBZ.player);
    return !!(v.deed && v.deed(me) || S && !S.tFree && (S.phase === "approach" || S.phase === "align") || K && K.opts.key === "strip");
  };
  // one stands at his back, and he does not know it
  const atBack = (t) => !!(t && t.group && !t.vendor && CBZ.peopleWords && CBZ.peopleWords.behindHim && CBZ.peopleWords.behindHim(t));
  function approach(cand, rows) {
    const t = cand && cand.t;
    if (!t || cand.gunpoint) { approachT = null; return false; }
    if (rows && rows._speak && atBack(t)) return false;
    if (t === approachT) return false;           // same approach: he has had his say
    approachT = t;
    const o = rows && rows._speak;
    if (!o || (t._spokeUntil || 0) > nowS()) return false;
    t._spokeUntil = nowS() + (o.speakCD || 40);
    return fireOn(cand, o);
  }

  // ---- the shared panel (same DOM + look as the jail card — keep it) ---------
  let panel, nameEl, noteEl, optsEl;
  let current = null;          // the live candidate {t, kind, layers, ...}
  let currentRows = [];
  let shownRows = [];          // the rows the card actually draws (click index)
  let currentScore = -1;
  let fingerprint = "";
  let detAcc = 0;
  let dismissedTarget = null, dismissT = 0;

  function dom() {
    if (panel) return;
    panel = document.getElementById("interact");
    nameEl = document.getElementById("interactName");
    noteEl = document.getElementById("interactNote");
    optsEl = document.getElementById("interactOpts");
    // tap/click rows (mobile + mouse) — a click always fires, hold rows included
    if (optsEl) optsEl.addEventListener("click", function (e) {
      if (!econ()) return;
      const rowEl = e.target.closest && e.target.closest(".iopt");
      if (!rowEl || rowEl.dataset.i == null) return;
      const r = shownRows[+rowEl.dataset.i];
      if (r && current) fire(r);
    });
  }
  /* ---- THE WORD ON THE BUTTON (css/city.css "GANG CITY VERBS" styles it) --
     One rule for every surface that prints a verb: the desktop card row, the
     phone pill, the docked iPad button and the touch cluster. The word is
     the VERB only (city/verbword.js CBZ.cityVerbWord): the thing it acts on
     is the noun, and it is right there under your hand (owner, 2026-09-05:
     "sabotage power should just be sabotage"). A price rides along because
     "$40" is what the thumb is deciding on. Case is left as authored
     ("Tell to follow"); CSS never shouts it in capitals. */
  function vw(text) {
    const f = CBZ.cityVerbWord;
    const s = f ? f(text) : String(text || "").split(/\s+[—–-]\s+/)[0].trim();
    return s || "Use";
  }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"); }
  // (WHAT YOU SAY TO SOMEBODY IS NOT A VERB: "I can drive" came out as "I", "Any work?" as
  // "Any". An option marked `say` keeps all its words, on the card, the wheel and the bar)
  function verbText(r) { if (current && r.opt && !r.opt.say) return wordFor(r.opt, r.proposal || r.label, current); return r.opt && r.opt.say ? String(r.proposal || r.label) : vw(r.proposal || r.label); }
  function sayHTML(text) { const s = esc(text); return s.length > 19 ? '<span class="say">' + s + "</span>" : s; }
  function verbHead(text) { return vw(text); }

  /* ---- THE ONE ROW RENDERER --------------------------------------------
     Every #interact card in city mode speaks this grammar (this file's own
     card, dialogue.js's line-plus-verb card, police.js's gun-stop stand-off):
       desktop  [E] Rob            a key chip and the verb, nothing else
       phone    one verb pill per row, thumb-sized
       iPad     the same pill, docked on the right rail
     A hostile verb (bad) wears the warm rim, never red text in a paragraph.
     Row records need { key, proposal } and may carry { label, bad }. */
  // THE CHIP SAYS THE BUTTON YOUR HAND IS ON: the key, or the pad's button
  // while the pad is the last thing touched (systems/gamepad.js)
  function keyChip(key) {
    const k = String(key || "e");
    if (CBZ.padActive && CBZ.padActive() && CBZ.padGlyph) { const gl = CBZ.padGlyph(k); if (gl) return gl; }
    return k.toUpperCase();
  }
  function rowsHTML(rows) {
    const touchVerbs = CBZ.touchMode && (!CBZ.CONFIG || CBZ.CONFIG.TOUCH_VERB_PROMPTS !== false);
    const docked = touchVerbs && CBZ.touchInteractionDocked && CBZ.touchInteractionDocked();
    return rows.map((r, i) => {
      const word = esc(verbText(r));
      const bad = r.bad ? " ibad" : "";
      if (!touchVerbs) {
        return `<div class="iopt${bad}" data-i="${i}"><span class="ikey">${esc(keyChip(r.key))}</span>` +
          `<span class="ilab">${word}</span></div>`;
      }
      if (!docked) return `<div class="iopt tverb tyes${bad}" data-i="${i}"><span class="ilab">${word}</span></div>`;
      return `<div class="iopt tverb tyes${bad}" data-i="${i}">` +
        `<button type="button" class="itouch-act${bad}" aria-label="${word}">${word}</button></div>`;
    }).join("");
  }
  CBZ.cityInteractRowsHTML = rowsHTML;

  // NOTE: #interact's base style is opacity:0; only `.show` lifts it to 1.
  function hidePanel() { dom(); if (panel) { panel.style.display = "none"; panel.classList.remove("show"); } current = null; currentRows = []; shownRows = []; fingerprint = ""; currentScore = -1; }
  // the card goes away but the TARGET stays live: E / F / Q still reach it
  function quietPanel(tag) { dom(); if (panel) { panel.style.display = "none"; panel.classList.remove("show"); } shownRows = []; fingerprint = "quiet:" + tag; }
  function showPanel() { dom(); if (panel) { panel.style.display = "block"; panel.classList.add("show"); } }
  function releasePanel() { dom(); if (panel) { panel.style.display = ""; panel.classList.remove("show"); unplaceCard(); } current = null; currentRows = []; shownRows = []; fingerprint = ""; currentScore = -1; }

  // ONE dispatch for every input: the E / F keys (a row), the Q wheel and a
  // touch tap (an option on a candidate).
  function fireOn(cand, opt) {
    if (!cand || !opt || typeof opt.onSelect !== "function" && !opt.next) return false;
    // A queued tap can arrive after the player dismissed the submenu or
    // selected somebody else. Only the current page can issue a command.
    if (opt.fromStep && !stepFor(cand.t)?.includes(opt)) return false;
    const ctx = buildCtx();
    // Re-check ownership at dispatch too. This closes the sub-100ms window in
    // which a row resolved before a campaign/state change could otherwise fire
    // from the cached panel or a held key.
    if (opt.needsPockets && CBZ.cityPocketsBlocked?.(cand.t)) { dirty = true; return false; }
    if (!campaignAllows(opt, cand.t, cand)) { dirty = true; return false; }
    const t = cand.t, verb = labelOf(opt, t, ctx);
    const standing = standingGates(opt, t) ? interactionStanding(t) : null;
    // Force / violence / deal-taking options always land (punch is separate;
    // tribute/tax/handouts are economic, not "please listen to my speech").
    const forceYes = !!(opt.bad || opt.forceYes || opt.speak || /gp-|mug|rob|shake|pick/i.test(String(opt.id || "")));
    if (standing && !standing.canInfluence && !forceYes) {
      rememberChoice(t, verb, true);
      if (CBZ.cityRelShift) CBZ.cityRelShift(t, "snubbed", 0.35);
      dismissedTarget = t; dismissT = 2.2;
      hidePanel(); dirty = true;
      return false;
    }
    if (!opt.speak) CHOSEN = null;
    if (!opt.head) rememberChoice(t, verb, true);              // (a word that only leads to another is no deed)
    const person = !!opt.next && (isPedCand(cand) || !!(STEP && STEP.t === t && STEP.o.person));
    CBZ.playLog?.interaction(opt.id, cand.kind, !!opt.next);
    if (opt.onSelect) opt.onSelect(t, ctx);
    if (opt.next) then(t, opt.next(t, ctx), { person, name: named && named.t === t && named.name || opt.nextName || (cand.kind ? cardName(cand) : ""), armed: opt.nextArmed });
    dirty = true;              // verbs change state → re-resolve next pass
    return true;
  }
  function fire(r) { if (r && r.opt && current) fireOn(current, r.opt); }

  // ---- targeting --------------------------------------------------------------
  // THE CONE IS A TEST FOR PEOPLE, NOT FOR PLACES (INTERACT_REACH_V2).
  // A ped can walk into your view, so which one you MEAN is genuinely ambiguous
  // and the camera ray is how you say it — that is why the facing weight exists
  // and it stays exactly as it was for anything with a body. A ZONE cannot walk
  // anywhere: a counter, a rope, a pump, a fishing spot, a betting window is
  // where it has always been, and you selected it by WALKING TO IT. Scoring it
  // as if it had to earn your gaze meant the shop counter you were standing at
  // silently lost its card the moment you turned your head to look down the
  // aisle — which is a large share of "the popup feels rare".
  // So a zone keeps the cone as a PREFERENCE, not a gate: half the weight is
  // granted for being where you are standing, half is still earned by looking.
  // Facing a zone dead-on still scores exactly what it scored before, so this
  // can only ever ADD cards, never re-order two things you are looking at.
  // LOOKING AT IT WINS (owner: priority when two things are in range is the
  // thing you are looking at). Facing is now the dominant term: a dead-on look
  // is worth 10, the full proximity range 2.6, and an option source's authored
  // `prio` only breaks ties (a vendor at prio 12 used to out-shout a car you
  // were staring at by 5x the whole facing bonus). A zone keeps its floor.
  function faceOf(tx, tz, fx, fz, px, pz) {
    const dx = tx - px, dz = tz - pz, d = Math.hypot(dx, dz);
    if (d < 0.3) return 1;
    return Math.max(0, (dx / d) * fx + (dz / d) * fz);
  }
  /* NOT LOOKED AT = NOT THE TARGET (keyboard). OWNER, president mode on a
     MacBook: "mug is the only option". A person two metres BEHIND you scored
     on proximity alone (facing clamps at 0, it never goes negative), and the
     pick takes the first candidate that has any verb at all, so the thing
     you were looking at lost E to a stranger at your back whose one street
     verb was Mug. Now a candidate more than ~75 degrees off your view line
     is not a candidate unless you are touching it (a person) or standing at
     it (a zone). The zone's half-a-look floor (INTERACT_REACH_V2) is earned
     the same way: by STANDING AT it, not by being anywhere inside its
     radius, which is how a guest chair across the desk outscored the phone
     you were looking at. Touch never runs this: a finger picks by touching. */
  const LOOK_MIN = 0.25;      // cos(~75 deg): outside this you are not looking at it
  const BODY_NEAR = 1.0;      // m: a person this close is yours whichever way you face
  const ZONE_STAND = 1.6;     // m: standing AT a zone counts as half a look
  function scoreOf(c, fx, fz, px, pz, touch) {
    let s = (c.base || 0) * 0.05 + (REACH - Math.min(REACH, c.d)) * 0.5;
    c.unseen = false;
    const t = c.t;
    const lying = CBZ.ragdollHips && CBZ.ragdollHips(t);      // (a body: where its middle is, not its feet)
    const tx = lying ? lying.cx : t && t.pos ? t.pos.x : (t && t.x != null ? t.x : null);
    const tz = lying ? lying.cz : t && t.pos ? t.pos.z : (t && t.z != null ? t.z : null);
    c.face = 0;
    if (tx != null) {
      let face = faceOf(tx, tz, fx, fz, px, pz);
      c.face = face;
      if (!touch && !c.gunpoint && !c.held && face < LOOK_MIN && c.d > (c.zone ? ZONE_STAND : BODY_NEAR)) c.unseen = true;
      // A DOOR YOU ARE SQUARELY FACING IS WHAT E MEANS. The Oval Office's
      // job applicants waited by its door, and E on the door hired the man
      // beside it instead of opening it (tools/president-walkout.mjs, desktop:
      // card "Hire" at the door, the President shut in). A zone that says
      // faceWins beats a person when you look straight at it.
      if (c.zone && c.zone.faceWins && face > 0.8) s += 14;
      if (c.zone && ZONE_CONE_FLOOR > 0 && c.d <= ZONE_STAND) face = ZONE_CONE_FLOOR + (1 - ZONE_CONE_FLOOR) * face;
      s += face * 10;
    }
    if (c.held || c.kind === "pedheld") {
      // THE PERSON IN YOUR HANDS ALWAYS OWNS THE CARD — beats bystanders and
      // gunpoint targets so grabbing someone immediately shows what you can do
      // to THEM instead of showing options for other people.
      c.unseen = false;
      s += 250;
    }
    if (c.gunpoint) s += 100;   // a drawn gun on someone overrides everything
    return s;
  }
  // THE PICK as one pure step (the detection pass below and
  // tools/interact-pick-check.mjs both run it): score, sort, keep the current
  // target unless a rival clearly beats it, skip what you are not looking at;
  // the first candidate with something to do wins. resolve(c) -> rows | null.
  function pickFrom(list, cur, fx, fz, px, pz, touch, resolve) {
    for (const c of list) c.score = scoreOf(c, fx, fz, px, pz, touch);
    list.sort((a, b) => b.score - a.score);
    /* A DRAWN GUN DOES NOT OUTSHOUT WHAT YOU WALKED UP TO. The gunpoint
       bonus took any man in the 7 m aim cone over everything: at the gun
       store's bench, gun in hand to fit a scope, a man six metres off
       through the wall won and the card was Rob / Extort. A counter, a bench, a
       case (a fixture or a zone) that is NEARER than the man in your sights,
       looked at at least as squarely and with something to do, is what you
       mean: it takes the bonus off him. Touch picks by finger, not by look. */
    if (!touch && list.length > 1 && list[0].gunpoint) {
      const gp = list[0];
      for (const c of list) {
        if (c.gunpoint || c.unseen || c.kind === "vehicle:inside" || !(c.zone || (c.src && c.src.fixture))) continue;
        if (!(c.d + 0.5 < gp.d && c.face >= gp.face - 0.005) || !resolve(c)) continue;
        c.score += 100;
        for (const o of list) if (o.gunpoint) o.score -= 100;
        list.sort((a, b) => b.score - a.score);
        break;
      }
    }
    /* A CARRIED MONEY BAG MUST NOT BLOCK DOORS OR BANK COUNTERS.
       `cashbagheld` uses held:+250 so vehicle-loading and safe-stowing stay on
       [E], but when its only top action is "Put down" (not next to a car/safe),
       a door or bank teller right in front of you wins [E] — so pressing [E] at
       your apartment door opens the door instead of dropping your bag through
       the locked door! */
    if (!touch && list.length > 1 && list[0].kind === "cashbagheld") {
      const bagRows = resolve(list[0]);
      const onlyDrop = !bagRows || !bagRows.length || (bagRows[0].opt && bagRows[0].opt.id === "cashbag-down");
      if (onlyDrop) {
        for (const c of list) {
          if (c === list[0] || c.unseen || c.kind === "vehicle:inside") continue;
          const isDoor = c.kind === "unitdoor" || c.kind === "housedoor" || c.kind === "homedoor";
          const isTeller = (c.kind === "bank-station" && c.t && c.t.kind === "teller") ||
            (c.t && !c.t.dead && ((c.t._venueStaff === "bank" && /teller/i.test(c.t.job || "")) || (c.t.vendor && c.t.vendor.kind === "bank")));
          if (!isDoor && !isTeller) continue;
          if (isDoor && c.t && c.t.open && c.face < 0.82) continue;
          if (c.face < 0.35 && c.d > 1.3) continue;
          if (!resolve(c)) continue;
          c.score = list[0].score + 10;
          list.sort((a, b) => b.score - a.score);
          break;
        }
      }
    }
    // A SILENT_RIDE candidate (a parked car whose only verb is [F], which
    // cityTryNearestRide already handles and whose door/trunk pins are shown in
    // #prisonPrompts) must never hide a visible person or actionable target in
    // reach (e.g. a person walking up beside a car trunk). Keep it as fallback.
    const isSilentOnly = (c, rows) => !!(SILENT_RIDE[c.kind] && rows && rows.length && rows.every((r) => r.key === "f"));
    const held = cur && !cur.unseen ? cur : null;
    let silentFallback = null;
    for (const c of list) {
      if (c.kind === "vehicle:inside" || c.unseen) continue;
      if (held && c !== held && !SILENT_RIDE[held.kind] && c.score < held.score + HYSTERESIS) {
        const r = resolve(held);
        if (r) return { pick: held, rows: r };
      }
      const r = resolve(c);
      if (!r) continue;
      if (isSilentOnly(c, r)) { if (!silentFallback) silentFallback = { pick: c, rows: r }; continue; }
      return { pick: c, rows: r };
    }
    return silentFallback;
  }
  function sameTarget(a, b) { return a && b && a.t === b.t && !!a.gunpoint === !!b.gunpoint; }

  const cands = [];   // reused each pass (zero-alloc steady state)
  let scanGen = 0;         // one per pass: what the touch dock's body verbs were read from
  let insideCand = null;   // the car you are driving, as a wheel target
  CBZ.onThirdDriving(39, function (dt) {
    if (!econ()) { if (current || (panel && panel.style.display)) releasePanel(); return; }
    if (g.state !== "playing" || CBZ.cityMenuOpen || CBZ.player.dead) { if (current) hidePanel(); holdKey = ""; holdPinTap = false; return; }
    // FLIGHT: nothing on the ground is in reach of a cockpit, so the card is
    // both useless and dangerous up here — every row it draws is a key the
    // pilot is flying with. Hiding it is what stops the HUD advertising an [E]
    // the rudder owns, and it takes the touch verb pills (which are these same
    // rows) down with it. See pilotingAircraft() above.
    if (pilotingAircraft()) { if (current) hidePanel(); holdKey = ""; holdPinTap = false; return; }
    if (dismissT > 0) { dismissT -= dt; if (dismissT <= 0) dismissedTarget = null; }
    if (atIt()) { if (current) hidePanel(); cands.length = 0; scanGen++; holdKey = ""; holdPinTap = false; return; }
    pumpHold(dt);
    const detInterval = (CBZ.net && CBZ.net.active) ? (CBZ.player.driving ? 1 / 6 : 1 / 8) : 1 / 12;
    detAcc += dt; if (detAcc < detInterval) return; const took = detAcc; detAcc = 0;   // ~12 Hz SP (8 Hz / 6 Hz driving MP)
    const ctx = buildCtx();
    const px = ctx.pos.x, pz = ctx.pos.z; pace(px, pz, took);
    const yaw = CBZ.cam ? CBZ.cam.yaw : 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw);

    // gather candidates
    cands.length = 0;
    insideCand = null;
    gatherAt(px, pz, ctx, cands, false);
    scanGen++;

    if (!cands.length && !chosen()) { approachT = null; if (current) hidePanel(); return; }

    // YOUR OWN CAR is never the E target (you cannot look at it from the seat,
    // and it would shadow the pump you pulled up to). Its verbs - let them out,
    // drop anchor, hand over the helm - are the Q wheel's: wheel() falls back
    // to it while you drive.
    for (const c of cands) if (c.kind === "vehicle:inside") { insideCand = c; break; }
    const cur = current && cands.find((c) => sameTarget(c, current));
    const own = chosen(), ownRows = own ? resolveRows(own, ctx) : null; if (own && !ownRows) CHOSEN = null;
    const got = ownRows ? { pick: own, rows: ownRows } : pickFrom(cands, cur, fx, fz, px, pz, !!CBZ.touchMode, (c) => resolveRows(c, ctx));
    if (!got) { approachT = null; if (current) hidePanel(); return; }
    const pick = got.pick;
    let rows = got.rows;

    // he says his piece as you come up (before the providers: a line that
    // opens a conversation turns this very card into its replies)
    approach(pick, rows);

    rows = finishRows(pick, rows, ctx);
    current = pick; currentRows = rows; currentScore = pick.score;
    detectTail(pick, rows, ctx);
  });
  // EXTENDED VERB CARDS + the E/F-only key split, shared by the detection
  // pass and the wheel (so a conversation the tap just opened shows its
  // replies on the wheel at once)
  function finishRows(pick, rows, ctx) {
    // EXTENDED VERB CARDS — the airliner two-verb grammar, opened to other
    // systems through registerVerbCard (city/dialogue.js's two-answer card is
    // the second consumer). Runs BEFORE the silent-ride fold so a provider
    // sees every candidate; providers self-gate on pick.t/kind.
    for (let vi = 0; vi < verbCards.length; vi++) {
      let vr = null;
      try { vr = verbCards[vi](pick, rows, ctx); } catch (e) {}
      if (vr && vr.length) { if (!vr._pass) vr._pass = rows._pass; vr._speak = rows._speak; vr._answers = true; rows = vr; break; }
    }

    const pass = rows._pass, sp = rows._speak, dual = rows.dualRide;
    if (personRows(pick)) {
      // A LIVING THING: his options (or a provider's answers: dialogue's two)
      // take I J K in order. Tap E is the
      // first harmless one (an `alias` row, never drawn) unless the hands
      // own E (the man in your hands: set him down).
      const out = []; let n = 0, eTap = false;
      for (let i = 0; i < rows.length; i++) {
        const r = rows[i]; if (r.alias) continue;
        if (r.key === "f" || isHand(r.opt)) { out.push(r); if (r.key === "e" && !r.hold) eTap = true; }
        else if (n < OPT_KEYS.length) out.push(Object.assign({}, r, { key: OPT_KEYS[n++], hold: false }));
      }
      // the alias is the first option that hurts nobody: a tap of E never
      // mugs a man or sends your crew at him (that takes its own letter).
      // `harm` is that rule without the warm rim: an order (city/orders.js
      // Detain, Kill, Threaten) is drawn plain, and is still never a tap of E.
      if (!eTap) for (let i = 0; i < out.length; i++) if (OPT_KEYS.indexOf(out[i].key) >= 0 && !out[i].bad && !(out[i].opt && out[i].opt.harm)) { out.push(Object.assign({}, out[i], { key: "e", alias: true })); break; }
      out._pass = pass; out._speak = sp; out.dualRide = dual; out._answers = rows._answers;
      return out;
    }
    let n = 0; for (let i = 0; i < rows.length; i++) if (rows[i].key === "o") rows[i].key = OPT_KEYS[n++] || "";
    return rows;
  }
  // hands-up ONLY under a genuinely DRAWN firearm (ctx.gunDrawn already gates
  // on cityHasGun: not melee, not holstered, a real gun) — never on an unarmed
  // / holstered approach, even if some gunpoint-flagged source slips through.
  // (On a phone too: it stood behind the card a phone does not draw, and nobody there ever put his hands up.)
  function under(pick, ctx) { if (pick.gunpoint && ctx.gunDrawn && CBZ.cityMarkGunpoint) CBZ.cityMarkGunpoint(pick.t, 0.55); }
  function detectTail(pick, rows, ctx) {

    // WHAT THE CARD SHOWS. The target is live either way (E / F / Q reach it);
    // the card is only drawn when it says something the world does not:
    //   • a ride's F is pinned on its door (city/boarding.js) - no card row
    //   • a pinned verb that owns E right now (a lift button, a ladder) is the
    //     one E on screen, so the card steps back (cityUseOwner below)
    //   • TOUCH: the world is the button. Tapping the thing opens its wheel
    //     (systems/touch.js touchOn): its words are in the column by the thumb.
    // A chair DOES get its [E] Sit on a keyboard: the card is pinned on the
    // chair now (placeCard below), and nothing else ever said the chair was a
    // verb, so the President's chair, the desk and the phone read as scenery.
    // a hold row's chip reads "HOLD E", so the card never shows two bare E's
    // An `alias` row (tap E = a person's [I] option) is never drawn twice; a
    // pinned verb that owns tap-E right now (e.g. car trunk Open/Shut/Take out)
    // takes non-hold E rows off the card while keeping a person's I J K L AND
    // HOLD E (Grab) live so you can interact with both the trunk and the person.
    const pinE = useOwner("e") === "pill";
    let shown = rows.filter((r) => !r.alias && !(r.opt && r.opt.silent) && !(SILENT_RIDE[pick.kind] && r.key === "f") && !(pinE && r.key === "e" && !r.hold))
      .map((r) => (r.hold ? Object.assign({}, r, { key: "hold " + r.key }) : r));
    if (!shown.length || CBZ.touchMode) {
      if (CBZ.touchMode && shown.length) under(pick, ctx);
      quietPanel(pick.kind);
      return;
    }
    const limit = rowLimit(pick);
    if (shown.length > limit) shown = shown.slice(0, limit);
    shownRows = shown;

    // whoever the panel is offering interactions on turns to LOOK at you
    const t = pick.t;
    if (t && t.group && !t.dead && (t.kind || t.vendor) && !(CBZ.cityIsKnockedOut && CBZ.cityIsKnockedOut(t)) && !atBack(t)) t._faceT = 0.45;
    under(pick, ctx);

    // A held person's status is separate from their office. Other ped descriptors
    // include ordinary jobs and ranks, which shouldn't replace or repeat a name.
    const desc = (!isPedCand(pick) || pick.kind === "pedheld") && descs[pick.kind] ? descs[pick.kind](t, ctx) : null;
    const heading = cardName(pick, desc), role = desc && desc.role || "";
    // fingerprint = target + the resolved rows; rebuild DOM only on a real change
    let fp = pick.kind + ":" + (pick.gunpoint ? "G" : "") + heading + "/" + role + "|" +
      (rows[0] && rows[0].proposal || "") + ":" + (rows[0] && rows[0].standing ? rows[0].standing.score : "") + "|";
    for (const r of shown) fp += r.key + (r.hold ? "H" : "") + r.label + (r.bad ? "!" : "") + ";";
    if (CBZ.padActive && CBZ.padActive()) fp += "|pad";
    dom();
    if (noteEl) {
      // NO LINE ON THE CARD (owner, 2026-08-04 + 2026-09-27). No restated
      // question, and no spoken line either: what a person says floats over his
      // head (CBZ.speech via citySay). The card is buttons only.
      noteEl.textContent = "";
      noteEl.style.display = "none";
    }
    if (fp !== fingerprint || dirty) {
      fingerprint = fp; dirty = false;
      // The verb card drops describe()'s "— HIJACKABLE" advertisement suffix:
      // the HIJACK row already says it, and the suffix broke the fourth wall.
      if (nameEl) {
        nameEl.textContent = heading;
        if (role && nameEl.textContent) {
          const rs = document.createElement("span");
          rs.className = "iname-role";
          rs.textContent = String(role);
          nameEl.appendChild(rs);
        }
      }
      // At most E, hold E and F. Everything else is the Q wheel's.
      if (optsEl) optsEl.innerHTML = rowsHTML(shown);
      showPanel();
      cardW = 0;                  // new words, new size: placeCard re-measures
      placeCard();                // on the thing from its first frame, never the corner
    }
  }

  /* ---- THE CARD HAS ONE PLACE (keyboard) -----------------------------------
     It sat in the bottom right corner once (owner: "interaction options show in the bottom right corner"), then beside
     whatever it was about, wherever that lay in the picture, dodging the player, the thing and the HUD (owner, 2026-12-23:
     "interaction options are all over the screen they should be more intentionally ... not avoiding blocking things
     intentional better placement"). Now it stands right of the crosshair, always (systems/touch_layout.js wordPlace): the
     name of whom or what you look at, and under it at most three keys. What hangs on a thing in the world, a car's door, a
     lift's button, stands under it in the same column (systems/interactions.js).
     OFF THE FRAME = NO CARD: a target behind the camera or off the screen has none (E still reaches it), but for the man
     in your hands. Touch never draws this card: its words are in the column by the thumb. */
  const CARD_SLIVER = 1.1;
  let cardW = 0, cardH = 0, cardX = NaN, cardY = NaN, cardHidden = false, cardAudit = null;
  const _cv = window.THREE ? new THREE.Vector3() : null;
  function isPedCand(c) {
    const ls = c && c.layers;
    if (!ls) return false;
    for (let i = 0; i < ls.length; i++) {
      const l = ls[i];
      if (l === "ped" || l === "pedheld" || l.indexOf("ped:") === 0) return true;
    }
    return false;
  }
  function projPt(cam, x, y, z, w, h, out) {
    out.set(x, y, z).project(cam);
    if (!(out.z <= 1) || !isFinite(out.x) || !isFinite(out.y)) return null;
    return { x: (out.x * 0.5 + 0.5) * w, y: (-out.y * 0.5 + 0.5) * h, ndcX: out.x, ndcY: out.y };
  }
  function cardAnchor(c) {
    const a = anchorOf(c);
    if (!a) return null;
    const person = !a.small && isPedCand(c);
    if (!person) return { x: a.x, y: a.y, z: a.z, small: a.small || 0, beside: false, person: false };
    return { x: a.x, y: a.y + 0.15, z: a.z, small: 0, beside: true, person: true, footY: a.y - 1.2 };
  }
  function cardVisible(v) {
    if (cardHidden === !v) return;
    cardHidden = !v;
    panel.style.visibility = v ? "" : "hidden";
  }
  function placeCard() {
    if (CBZ.touchMode && cardX === cardX) unplaceCard();   // went touch: mobile.css docks it
    if (!panel || !current || !shownRows.length || CBZ.touchMode || !econ() || !panel.classList.contains("show")) { cardAudit = null; return; }
    const cam = CBZ.camera, held = !!(current.held || current.kind === "pedheld"), a = cam && _cv && !held ? cardAnchor(current) : null;
    if (a) {
      cam.updateMatrixWorld(); const q = projPt(cam, a.x, a.y, a.z, 1, 1, _cv);
      if (!q || Math.abs(q.ndcX) > CARD_SLIVER || Math.abs(q.ndcY) > CARD_SLIVER) { cardVisible(false); cardAudit = null; return; }
    }
    if (!cardW) { cardW = panel.offsetWidth || 180; cardH = panel.offsetHeight || 60; }
    const at = CBZ.wordPlace ? CBZ.wordPlace() : null, y = at ? at.y : 0, sheet = CBZ.cityPaper ? CBZ.cityPaper.edge() : null;
    let x = at ? at.x : 0; if (sheet != null) x = Math.round(Math.max(8, Math.min(x, sheet - cardW - 14)));      // (beside the sheet in your hands, never over what is written on it)
    cardAudit = { card: { l: x, t: y, r: x + cardW, b: y + cardH } };
    cardVisible(true);
    if (x !== cardX || y !== cardY) { cardX = x; cardY = y; panel.style.transform = "translate3d(" + x + "px," + y + "px,0)"; }
  }
  function unplaceCard() {
    if (!panel) return;
    panel.style.transform = ""; panel.style.visibility = "";
    cardX = cardY = NaN; cardHidden = false; cardW = cardH = 0; cardAudit = null;
  }
  CBZ.interactCardRect = function () { return cardAudit; };
  // where the card stands right now, docked by a phone or beside the thing (systems/speech.js keeps the words off it); null: no card
  let boxT = -1e9, boxR = null;
  CBZ.interactCardBox = function () {
    if (!panel || !current || cardHidden || !panel.classList.contains("show")) return null;
    if (!CBZ.touchMode) { const c = cardAudit && cardAudit.card; return c ? { left: c.l, top: c.t, right: c.r, bottom: c.b } : null; }
    const now = performance.now(); if (now - boxT > 200) { boxT = now; const r = panel.getBoundingClientRect(); boxR = r.width > 2 && r.height > 2 ? { left: r.left, top: r.top, right: r.right, bottom: r.bottom } : null; }
    return boxR;
  };
  CBZ.onAlways(96.2, placeCard);

  /* ---- WHO OWNS E RIGHT NOW: the card, or a verb pinned on a thing --------
     Two surfaces can offer E at once: this card's target (a person, a counter)
     and a BOUND pin from systems/interactions.js (a car trunk, a lift's Call
     button, a van ramp, a ransom). A walk-up person puts all options on I J K L
     and Grab on HOLD E — their tap-E row is only an unshown alias of [I], so a
     world-pinned [E] verb ALWAYS keeps tap [E] while the person keeps I J K L
     and HOLD [E]. Only a card with a REAL non-alias tap [E] verb competes by
     look direction. systems/interactions.js's capture-phase binder asks this
     before it consumes a press. */
  function useOwner(key) {
    key = String(key || "e").toLowerCase();
    const pin = CBZ.prisonPromptShownFor ? CBZ.prisonPromptShownFor(key) : null;
    let hasTap = false, hasAlias = false, hasHold = false;
    for (let i = 0; i < currentRows.length; i++) {
      const r = currentRows[i];
      if (r.key !== key) continue;
      if (r.hold) hasHold = true;
      else if (r.alias) hasAlias = true;
      else hasTap = true;
    }
    if (!pin) return (hasTap || hasAlias || hasHold) ? "card" : null;
    if (!hasTap || !current || !pin.at) return "pill";
    const P = CBZ.player, t = current.t, lying = CBZ.ragdollHips && CBZ.ragdollHips(t);
    const tx = lying ? lying.cx : t && t.pos ? t.pos.x : (t && t.x != null ? t.x : null);
    const tz = lying ? lying.cz : t && t.pos ? t.pos.z : (t && t.z != null ? t.z : null);
    if (!P || !P.pos || tx == null) return "pill";
    const yaw = CBZ.cam ? CBZ.cam.yaw : 0, fx = -Math.sin(yaw), fz = -Math.cos(yaw);
    const fc = faceOf(tx, tz, fx, fz, P.pos.x, P.pos.z);
    const fp = faceOf(pin.at.x, pin.at.z, fx, fz, P.pos.x, P.pos.z);
    return fc > fp + 0.05 ? "card" : "pill";
  }
  CBZ.cityUseOwner = useOwner;

  /* ---- THE KEYS. One key, one meaning (see THE KEY MAP at the top).
     E: tap fires the E verb on keydown; if the target also has a HOLD verb,
     the press arms a timer instead - past HOLD_T the hold verb fires, a quick
     release fires the tap (or the bound world pin, e.g. trunk Open, when tap E
     belongs to the pin and HOLD E belongs to a nearby person). F: the ride verb
     of the thing you are looking at, else the ride router (the nearest car /
     plane / hull). I J K L: the option on that key of the living thing you are
     looking at (fires on keydown, no hold). Q: the card of the car he sits in. */
  let holdKey = "", holdT = 0, holdFired = false, holdPinTap = false;
  function rowFor(key, hold) {
    for (const r of currentRows) if (r.key === key && !!r.hold === !!hold) return r;
    return null;
  }
  function hasHold(key) {
    if (!current || !currentRows || !currentRows.length) return false;
    if (!econ() || g.state !== "playing" || CBZ.cityMenuOpen || (CBZ.player && CBZ.player.dead) || pilotingAircraft()) return false;
    return !!rowFor(String(key || "e").toLowerCase(), true);
  }
  CBZ.cityInteractHasHold = hasHold;
  function pumpHold(dt) {
    if (!holdKey || holdFired) return;
    holdT += dt;
    if (holdT >= HOLD_T) {
      const hold = rowFor(holdKey, true);
      holdFired = true;
      if (hold) fire(hold);
    }
  }
  function cuffed() { return !!(CBZ.cuffedPlayer && CBZ.cuffedPlayer.on()); }
  addEventListener("keydown", function (e) {
    if (!econ() || g.state !== "playing") return;
    if (CBZ.cityMenuOpen || CBZ.player.dead) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // a panel that just used this press (shops.js closes on E) spent it
    if (e.defaultPrevented) return;
    // FLIGHT STAND-DOWN — the pilot owns the keyboard. Q/E are the rudder, F
    // is the exit (seat_exit.js). Nothing here may shadow a flight control.
    if (pilotingAircraft()) { holdKey = ""; holdT = 0; holdFired = false; holdPinTap = false; return; }
    const k = String(e.key || "").toLowerCase();
    if (k === "f") {
      if (e.repeat || cuffed()) return;                       // no hands for a door
      // a mode's own rides first (the President's column and helicopter)
      if (CBZ.cityRideIntercept && CBZ.cityRideIntercept()) { e.preventDefault(); return; }
      const fr = rowFor("f", false);
      if (fr) { e.preventDefault(); fire(fr); return; }
      if (CBZ.cityTryNearestRide && CBZ.cityTryNearestRide()) e.preventDefault();
      return;
    }
    if (OPT_KEYS.indexOf(k) >= 0) {
      if (!current || !currentRows.length) return;
      const t = e.target, tag = t && t.tagName ? t.tagName.toLowerCase() : "";
      if (tag === "input" || tag === "textarea" || tag === "select" || (t && t.isContentEditable)) return;
      const r = rowFor(k, false);
      if (!r) return;
      e.preventDefault();
      if (e.stopImmediatePropagation) e.stopImmediatePropagation();
      if (!e.repeat) fire(r);
      return;
    }
    // Q: the car he sits in (you cannot look at it from the seat). Again: away with it
    if (k === "q" && insideCand && CBZ.player.driving) { e.preventDefault(); if (!e.repeat) { if (CHOSEN) choose(null); else touchOn(insideCand); } return; }
    if (k !== "e" || !current || !currentRows.length) return;
    // the wheel is modal, and an order waiting for its "who" owns E (its pin)
    if (e.repeat) { if (k === holdKey) e.preventDefault(); return; }
    const pinE = useOwner("e") === "pill";
    const tap = pinE ? null : rowFor("e", false), hold = rowFor("e", true);
    if (!tap && !hold && !pinE) return;
    e.preventDefault();
    if (hold) { holdKey = k; holdT = 0; holdFired = false; holdPinTap = pinE; }   // arm; tap decided on keyup
    else if (pinE) { if (CBZ.prisonPromptFire) CBZ.prisonPromptFire("e"); }
    else fire(tap);
  });
  addEventListener("keyup", function (e) {
    const k = String(e.key || "").toLowerCase();
    if (k !== holdKey) return;
    const wasFired = holdFired, wasPinTap = holdPinTap;
    holdKey = ""; holdT = 0; holdFired = false; holdPinTap = false;
    // ...and never on the release of a key that was armed on the ground and let
    // go in the air (hold E on a horse, [F] into the aircraft beside it, release).
    if (wasFired || !econ() || g.state !== "playing" || CBZ.cityMenuOpen || pilotingAircraft()) return;
    if (wasPinTap) { if (CBZ.prisonPromptFire) CBZ.prisonPromptFire(k); return; }
    const tap = rowFor(k, false);
    if (tap) fire(tap);   // released before the threshold → the tap verb
  });

  // Is a live prompt offering an action on this key right now? Every other
  // listener on E / F / I / J / K / L asks before claiming a letter
  // (familypanel.js's L, agency.js's J folder, heists.js's K): a person's
  // options win while you are looking at him.
  function hasSlot(key) {
    if (!current || !currentRows || !currentRows.length) return false;
    if (!econ() || g.state !== "playing" || CBZ.cityMenuOpen || (CBZ.player && CBZ.player.dead)) return false;
    key = String(key || "").toLowerCase();
    for (const r of currentRows) if (r.key === key) return true;
    return false;
  }

  /* ---- ONE LIST, ONE CARD --------------------------------------------------
     OWNER (2026-12-25): "When I walk up to someone it shows me their name and interaction options, when I press on them it shows
     me no name and diff interaction options." There were two lists and two drawings. Now cardOf(cand) says who or what it is
     and its three words, whoever asks: the keys' card, the column by the thumb, a tap. Whether it stands there of itself (he
     walks up) or because he was tapped changes nothing on it.
     listOf(cand) -> [{ opt, label, bad, key }]      cardOf(cand) -> { cand, t, name, set: [{ id, label, fn }] } or null */
  // (three words and the hands: city/peoplewords.js. With somebody in one's hands all there is to do with him)
  function rowLimit(cand) { return cand.layers && cand.layers.indexOf("pedheld") >= 0 ? 7 : 5; }
  function listOf(cand) {
    if (!cand) return []; const ctx = buildCtx(), r0 = resolveRows(cand, ctx), rows = r0 ? finishRows(cand, r0, ctx) : null; if (!rows) return [];
    return rows.filter((r) => r.opt && !r.alias && !r.opt.silent).slice(0, rowLimit(cand)).map((r) => ({ opt: r.opt, label: r.proposal || r.label, bad: !!r.bad, key: r.hold ? "hold " + r.key : r.key }));
  }
  // This is a form of address, never the actor's identity. Keep the full
  // name for contacts, dialogue, saves and the moment a post changes hands.
  // (and what somebody is called in your own words: "Rico Vega, Right hand", city/title.js)
  function personHeading(p) { const n = headingOf(p), t = n && CBZ.givenTitle && CBZ.givenTitle.of(p); return t ? n + ", " + t : n; }
  function headingOf(p) {
    let name = String(p.name || p.data && p.data.name || "").trim();
    if (p.netKind === "player") return name;
    if (p._congress) name = name.replace(/^(?:(?:Republican|Democratic) Leader|Senator|Representative)\s+/i, "");
    const state = p._stateStaff || p._presStaff || p._presOfficer || p._presOffice || p._protOff, plain = p._cover && (!CBZ.citySeesThrough || !CBZ.citySeesThrough(p)) || CBZ.cityPlainclothes && CBZ.cityPlainclothes(p);
    // (in uniform, on his feet or not: "Officer Walsh", city/roles.js)
    if (!state && !plain && CBZ.cityBadgeName) { const b = CBZ.cityBadgeName(p); if (b) return b; }
    if (p.dead || p.restraint || p._custody || p.detained || p.jailed || p.arrested) return name;
    if (plain) return name || "Stranger";
    let title = CBZ.officeTitle && CBZ.officeTitle(p);
    if (title === "CEO" || !title && (p.isCompanyOwner || p._bilFounder)) return name.replace(/^CEO\s+/i, "");
    // Cabinet bodies can carry a military costume and a generated rank
    // even as they walk out after dismissal. Only the appointment counts.
    if (!title && !state && p._protUnit === "mansion") title = "Agent";
    if (!title) return name;
    title = title === "VP" ? "Vice President" : title.replace(/\bSecretary\b/g, "Sec");
    if (!name || name === title) return title;
    const surname = name.replace(/,?\s+(?:Jr\.?|Sr\.?|II|III|IV)$/i, "").split(/\s+/).pop();
    return title + " " + surname;
  }
  function cardName(cand, desc) {
    if (cand.kind === "next" && STEP && STEP.t === cand.t && STEP.o.person) return stepHeading(STEP);
    if (isPedCand(cand) && cand.t) {
      const name = personHeading(cand.t);
      if (name) return name;
    }
    return unseen(roleTitle(cand, desc)).replace(/\s*, \s*HIJACKABLE\s*$/i, "");
  }
  let named = null;                                                             // (whose card stood last: what follows from a word has his name too)
  function cardOf(cand) {
    if (!cand || !cand.t) return null; const H = CBZ.handVerbs, P = CBZ.player, t = cand.t;
    // (with his fists up he has his hands' words for the one before him)
    if (P && ((P._fighting || 0) > 0 || P._blocking) && isPedCand(cand) && !t.dead && !gunUp() && H && H.near && !H.held()) { const r = H.near(); if (r && r.t === t && r.kind === "free") { named = { t: t, name: cardName(cand) }; return { cand: cand, t: t, name: named.name, off: r.off, set: r.set.filter((v) => v.id !== "punch") }; } }
    let L = []; try { L = listOf(cand); } catch (e) { console.error("[card]", e); } if (!L.length) return null;
    // The door already offers this seat. Keep trunk actions, passenger
    // choices and the fallback when another prompt has displaced the door.
    if (cand.kind === "vehicle" && CBZ.boarding?.driverPromptFor?.(t)) {
      L = L.filter(x => !["car-get-in", "car-boost", "car-jack"].includes(x.opt.id));
      if (!L.length) return null;
    }
    named = { t: t, name: cardName(cand) };
    const p = t.pos, off = p && isPedCand(cand) && !cand.held && P && Math.hypot(p.x - P.pos.x, p.z - P.pos.z) > REACH + 0.3 ? {} : null; if (off) for (const x of L) off[x.opt.id] = true;       // (some steps too far: they stand there pale)
    return { cand: cand, t: t, name: named.name, faint: off, set: L.map((x) => ({ id: x.opt.id, label: sayHTML(wordFor(x.opt, x.label, cand)), fn: function () { fireOn(cand, x.opt); } })) };
  }
  const gunUp = () => !!(CBZ.cityHasGun && CBZ.cityHasGun());
  // a person's word is its verb; what a counter or a thing has to say keeps its price and its goods
  function wordFor(o, label, cand) { return o.say || o.head || !isPedCand(cand) || o.counter || o.layer === "ped:vendor" ? String(label) : verbHead(label); }
  /* WHOM HE HAS TOUCHED. A tap (or Q, for the car he sits in) only says who the card is about, also when somebody else stands
     nearer; it stays with him until something is done, he walks off, or he taps elsewhere. One word on a thing just happens. */
  let CHOSEN = null;
  function choose(c) { STEP = null; CHOSEN = c ? { c: c, t: c.t, dead: !!c.t.dead, x: CBZ.player.pos.x, z: CBZ.player.pos.z, d: c.t.pos ? Math.hypot(c.t.pos.x - CBZ.player.pos.x, c.t.pos.z - CBZ.player.pos.z) : 0 } : null; dirty = true; return !!CHOSEN; }
  function chosen() {
    const C = CHOSEN; if (!C) return null; const P = CBZ.player, p = (C.t.pos || C.t.group && C.t.group.position || (C.t.x != null ? C.t : null));
    if (!P || P.dead || CBZ.cityMenuOpen || C.t.dead && !C.dead || C.c.kind === "vehicle:inside" !== !!P.driving || p && Math.hypot(p.x - P.pos.x, p.z - P.pos.z) > REACH * 1.4) { CHOSEN = null; dirty = true; return null; }
    // he has walked on (not towards the one he touched) and stands before somebody else: that one is meant now
    if (!P.driving && Math.hypot(P.pos.x - C.x, P.pos.z - C.z) > 1.2) { const b = before(); if (b && b.t !== C.t && p && Math.hypot(p.x - P.pos.x, p.z - P.pos.z) > Math.max(C.d - 0.3, lies(b.t.pos.x, b.t.pos.z).d + 0.5)) { CHOSEN = null; dirty = true; return null; } }
    if (C.c.kind === "vehicle:inside") { if (insideCand) C.c = insideCand; return C.c; }
    for (let i = 0; i < cands.length; i++) if (cands[i].t === C.t) { C.c = cands[i]; break; } return C.c;
  }
  function touchOn(x) {
    let cand = x && x.layers && x.t ? x : candidateFor(x);
    if (!cand && x) { const p = x.pos || x.group && x.group.position, L = []; if (p) { gatherAt(p.x, p.z, buildCtx(), L, true); cand = L.find((c) => c.t === x) || null; } }       // (some steps off, not among those round him)
    if (!cand) return false;
    const W = asking(); if (W && isPedCand(cand) && about(W) === cand.t) { choose(null); return true; }      // (he has just asked: his answers stand there)
    let spoke = false; { const r = resolveRows(cand, buildCtx()); if (r) spoke = approach(cand, r); }           // (he says his piece first)
    const L = listOf(cand); if (!L.length) return spoke;
    if (L.length === 1 && !isPedCand(cand) && !L[0].bad && !L[0].opt.harm) { choose(null); fireOn(cand, L[0].opt); return true; }
    return choose(cand);
  }
  /* WHOM HE STANDS BEFORE: the nearest one he faces. Whoever runs by or strolls through a street is not asked about everybody he
     passes: beyond an arm's length only when he has slowed down, or keeps step with one who walks. Whose card is up keeps it for half a step more. */
  const TALK = 3.2, ARM = 1.9; let faced = null; const steps = new WeakMap();
  function inStep(t, d) { const now = nowS(), q = steps.get(t); if (!q) { steps.set(t, { d: d, at: now, ok: false }); return false; } if (now - q.at > 0.25) { q.ok = now - q.at < 0.6 && Math.abs(d - q.d) / (now - q.at) < 1.6; q.d = d; q.at = now; } return q.ok; }
  function before() {
    let b = null, bs = 1e9; for (let i = 0; i < cands.length; i++) {
      const c = cands[i], t = c.t; if (c.gunpoint || !t || !t.pos || c.kind === "pedheld" || !isPedCand(c) || isDownCand(c)) continue;
      const q = lies(t.pos.x, t.pos.z), was = t === faced; if (q.d > TALK + 0.6) continue; const step = inStep(t, q.d); if (q.d > (still > 0 || was || step ? TALK + (was ? 0.6 : 0) : ARM) || q.f < (was ? 0.45 : 0.6)) continue;
      const s = nigh(q) - (was ? 0.3 : 0); if (s < bs) { bs = s; b = c; }
    }
    faced = b && b.t; return b;
  }
  // (his own guards stand about him all day: one of them has his card when he turns to that one and stands before him)
  const faces = (t) => { const q = t && t.pos ? lies(t.pos.x, t.pos.z) : null; return !!q && q.d < ARM && q.f > 0.9 && still >= STAND; };
  // the special words of a scene (CBZ.dockWords), and whom they are about
  function asking() { const D = CBZ.dockWords, P = CBZ.player; if (!D || !P || P.driving) return null; for (let i = 0; i < D.length; i++) { if (gunUp() && !D[i].armed) continue; const W = D[i](); if (W) return W; } return null; }
  function about(W) { if (W.t) return W.t; const who = CBZ.cityEar && CBZ.cityEar.who(); if (who) return who; let b = null; for (let i = 0; i < cands.length; i++) { const c = cands[i]; if (isPedCand(c) && (!b || c.d < b.d)) b = c; } return b && b.t; }
  /* ---- THE ONE TAP PIPELINE (touch) ---------------------------------------
     OWNER (2026-09-29): "in touch you can't interact with enough things ...
     When I touch something, I should see interaction options with it."

     A tap is a question to the SAME registry the keys use. systems/touch.js
     casts the finger's ray (and says which body, if any, it hit: a person, a
     car, an animal); tapPick then
       1. takes every live candidate (what is in reach right now), and
       2. asks every source and zone about points ALONG the finger's ray, so
          a counter across the shop, an ATM across the street or a dog down
          the pavement is found exactly as E would find it standing there,
     projects each one's anchor onto the glass and picks the one under the
     finger: the body the ray hit wins outright, otherwise the nearest anchor
     inside a thumb-sized radius (closer things break ties). The answer says
     whether it is in reach now (live: open its verbs) or not (walk there,
     then open them: touch.js). No module keeps a private tap path. */
  const _pp = window.THREE ? new THREE.Vector3() : null;
  function anchorOf(c) {
    const t = c && c.t;
    if (!t) return null;
    let p = t.pos || (t.group && t.group.position) || (t.x != null ? t : null);
    // a zone that answers with a bare token has no place of its own: it is
    // where it was found (the point it was asked about)
    if (!p && c.qx != null) p = { x: c.qx, y: null, z: c.qz };
    if (!p) return null;
    /* A SMALL THING SAYS WHERE IT IS. The +0.9 below is "a counter / a body's
       middle over the floor it stands on": a target that answers with its own
       floor y. A phone or a folder on a desk answered with ITS height, so its
       anchor floated 0.9 m over the desk, above a seated President's eye
       line, and a finger on the phone itself was never within TAP_RADIUS of
       it (owner on iPad: "you press it and can't interact with it"). A target
       with `ay` (world height of the thing itself) is anchored exactly there;
       `ar` is its rough radius, for the verb column beside it. */
    if (t.ay != null && isFinite(t.ay)) return { x: p.x, y: t.ay, z: p.z, small: t.ar || 0.12 };
    const y = (p.y != null ? p.y : (CBZ.player && CBZ.player.pos ? CBZ.player.pos.y : 0));
    const isPed = isPedCand(c);
    return { x: p.x, y: y + (isPed ? 1.2 : 0.9), z: p.z };
  }
  const TAP_RADIUS = 72;          // css px: a thumb, not a cursor
  const TAP_STEPS = [2, 5, 9, 14, 20, 27, 35, 44];   // m along the ground under the finger's ray
  const _tapPool = [], _tapTmp = [];
  function rayPoints(ray, under) {
    const pts = [];
    if (under) pts.push({ x: under.x, z: under.z });
    if (!ray || !ray.origin || !ray.direction) return pts;
    const o = ray.origin, dv = ray.direction, P = CBZ.player && CBZ.player.pos;
    const hz = Math.hypot(dv.x, dv.z);
    if (hz < 1e-4) { pts.push({ x: o.x, z: o.z }); return pts; }
    // the finger's ray stops at the floor you stand on (nothing past it is seen)
    let tMax = Infinity;
    if (P && dv.y < -1e-3) tMax = (P.y + 0.05 - o.y) / dv.y;
    for (const h of TAP_STEPS) {
      const t = h / hz;
      if (t > tMax + 2 / hz) { pts.push({ x: o.x + dv.x * tMax, z: o.z + dv.z * tMax }); break; }
      pts.push({ x: o.x + dv.x * t, z: o.z + dv.z * t });
    }
    return pts;
  }
  const _occHit = {};
  function behindWall(c, a) {
    if (!CBZ.rayColliders) return false;
    const dx = a.x - c.x, dy = a.y - c.y, dz = a.z - c.z, L = Math.hypot(dx, dy, dz);
    if (L < 2.5) return false;
    // the last 1.5 m is the thing's own counter, desk or wall: never the cover
    return !!CBZ.rayColliders(c.x, c.y, c.z, dx / L, dy / L, dz / L, L - 1.5, _occHit, { noCam: true, filter: wallLike });
  }
  // a wall is long: a chair back, a lectern or a pillar box is not what hides a room
  function wallLike(b) { return Math.max(b.maxX - b.minX, b.maxZ - b.minZ) >= 2.5 && (b.y1 == null || b.y0 == null || b.y1 - b.y0 >= 1.9); }
  function tapPick(sx, sy, o) {
    o = o || {};
    const cam = CBZ.camera, P = CBZ.player;
    if (!cam || !_pp || !P || !P.pos) return null;
    if (!econ() || pilotingAircraft()) return null;
    cam.updateMatrixWorld();
    const ctx = buildCtx(); ctx.tap = true;
    const pool = _tapPool; pool.length = 0;
    const seen = new Set();
    const add = function (c, live) {
      if (!c || !c.t || seen.has(c.t)) return;
      // a far token with no place of its own would sit exactly under the
      // finger (it is anchored where it was asked about): only a live one,
      // anchored on you, can be tapped
      if (!live && !(c.t.pos || (c.t.group && c.t.group.position) || c.t.x != null)) return;
      seen.add(c.t); pool.push({ c: c, live: live });
    };
    for (let i = 0; i < cands.length; i++) if (cands[i].kind !== "vehicle:inside") add(cands[i], true);
    const pts = rayPoints(o.ray, o.underPoint);
    for (let k = 0; k < pts.length; k++) {
      _tapTmp.length = 0;
      gatherAt(pts[k].x, pts[k].z, ctx, _tapTmp, true);
      for (let i = 0; i < _tapTmp.length; i++) add(_tapTmp[i], false);
    }
    const w = window.innerWidth || 800, h = window.innerHeight || 600;
    const R = o.radius || TAP_RADIUS;
    let best = null, bs = Infinity;
    for (let i = 0; i < pool.length; i++) {
      const e = pool[i], c = e.c;
      let s;
      if (o.under && c.t === o.under) s = -1000;              // the body under the finger
      else {
        const a = anchorOf(c);
        if (!a) continue;
        _pp.set(a.x, a.y, a.z).project(cam);
        if (_pp.z > 1) continue;
        const x = (_pp.x * 0.5 + 0.5) * w, y = (-_pp.y * 0.5 + 0.5) * h;
        const dpx = Math.hypot(x - sx, y - sy);
        if (dpx > R) continue;
        // a far thing behind a wall is not under the finger: from inside the
        // council chamber a tap on the vote board found the apartment block
        // across the street (its anchor projects onto the board) and walked
        // you out of the session to buy a flat
        // (the physics colliders, not the LOS meshes: an interior partition is
        // a collider, and the chamber's walls are not LOS blockers)
        if (!e.live && behindWall(cam.position, a)) continue;
        s = dpx;
      }
      const tp = c.t.pos || (c.t.group && c.t.group.position) || (c.t.x != null ? c.t : { x: c.qx, z: c.qz });
      const dm = Math.hypot(tp.x - P.pos.x, tp.z - P.pos.z);
      s += dm * 0.6;                                          // the nearer of two close pills
      if (s >= bs) continue;
      // it must have something to do (the same gate E reads)
      if (!resolveRows(c, ctx)) continue;
      bs = s; best = { cand: c, live: e.live, dist: dm };
    }
    pool.length = 0;
    return best;
  }
  // the live candidate for a tapped one now that you are there: the same
  // thing, or (a zone's fresh token) the same finder answering at the same spot
  function liveLike(c) {
    if (!c) return null;
    for (let i = 0; i < cands.length; i++) if (cands[i].t === c.t) return cands[i];
    const a = anchorOf(c);
    if (!a) return null;
    for (let i = 0; i < cands.length; i++) {
      const x = cands[i];
      if (x.src !== c.src) continue;
      const b = anchorOf(x);
      if (b && Math.hypot(a.x - b.x, a.z - b.z) < 1.5) return x;
    }
    return null;
  }
  // the live candidate for a known world object (a ped / car / animal record)
  function candidateFor(obj) {
    if (!obj) return null;
    if (current && current.t === obj) return current;
    for (let i = 0; i < cands.length; i++) if (cands[i].t === obj) return cands[i];
    return null;
  }

  // ---- public API ---------------------------------------------------------------
  /* ---- THE HANDS BY THE THUMB (touch) ------------------------------------
     OWNER (2026-10-22): "The nat disaster game grabbing is really really
     good" — on his phone and iPad. That is the disaster game's dock: the
     man you look at gets Grab / Punch / Shove / Tackle by the right thumb,
     Grab swaps in Throw / Carry / Drop while you hold him, a man who is down
     offers Pick up / Drag. The street now shows the SAME dock from the same
     table (systems/handverbs.js: held() / near() / dock). Everything else a
     person offers stays where it is: tap him, his wheel. The free set steps
     back while a gun is out (the gunpoint demands own that moment); the hold
     set never does (he is in your hands). Who the hands may take on this
     street, and what it costs, is city/restrain.js's (handVerbs.games.city). */
  let handDock = false;
  function handsDockOff() { if (handDock) { handDock = false; const H = CBZ.handVerbs; if (H && H.dock) H.dock.hide(); } }
  /* A BODY ON THE GROUND, BY THE THUMB (owner 2026-12-20, iPhone: Loot and
     Strip needed a tap). A man who is down docked Pick up / Drag while his
     Loot / Strip / Unstrap waited on his tap; a dead man docked nothing
     at all (he is picked up and dragged too, city/restrain.js). Both now dock what their wheel
     offers about the body, read from the same registry and gates as E and
     the tap (gatedPool), beside whatever the hands offer him. */
  const bodyDock = { gen: -1, t: null, set: [] };
  function isDownCand(c) {
    if (!c || !c.t) return false;
    if (c.kind === "corpse") return true;
    return !!(c.layers && c.layers.indexOf("ped") >= 0 && CBZ.cityIsKnockedOut && CBZ.cityIsKnockedOut(c.t));
  }
  // the nearest person of this pass with something of his own to say to you: { cand, t, set } | null
  const askDock = { gen: -1, v: null };
  /* WHAT HE LIVES BY STANDS BY THE THUMB. A man with ten packets in his pocket ("Ask people") stood before people and was
     offered Tackle, Shove, Punch, Grab: Sell was in the wheel behind a tap on the man. An option with `thumb` comes to the
     thumb like something a person asks, for whoever has the trade and the goods. */
  const THUMB = [];
  function trade(ctx) { for (let i = 0; i < THUMB.length; i++) { const o = THUMB[i]; if ((!o.role || ctx.role === o.role) && (!o.needsItem || hasItem(ctx, o.needsItem))) return true; } return false; }
  function roleTitle(cand, d) {
    if (d == null) try { d = descs[cand.kind] && descs[cand.kind](cand.t, buildCtx()); } catch (e) { d = null; }
    return d ? String(d.thumb || d.label || "") : "";
  }
  /* WHO RUNS PAST A THING IS NOT TOLD ABOUT IT: a third of a second of standing, or of a slow walk, before a counter or a
     thing says a word (whoever asks him something may ask him while he runs). */
  const STAND = 0.33, SLOW = 2.4; let still = 0, wasX = NaN, wasZ = NaN;
  // (aboard, a step is a step in the cabin: at a hundred metres a second nobody ever stood, and no word came)
  function pace(x, z, took) { const c = CBZ.cityCabinPlace && CBZ.cityCabinAboard && CBZ.cityCabinAboard() ? CBZ.cityCabinPlace() : null; if (c) { x = c.x; z = c.z; } const v = wasX === wasX ? Math.hypot(x - wasX, z - wasZ) / (took || 0.08) : 9; wasX = x; wasZ = z; still = v < SLOW ? still + took : 0; }
  // how a point lies before him: { d, f: 1 before him, -1 behind him }
  function lies(x, z) { const P = CBZ.player && CBZ.player.pos, yaw = CBZ.cam ? CBZ.cam.yaw : 0; if (!P || x == null) return { d: 0, f: 1 }; const dx = x - P.x, dz = z - P.z, d = Math.hypot(dx, dz); return { d: d, f: d < 0.3 ? 1 : (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / d }; }
  const nigh = function (q) { return q.d + (q.d > 0.6 ? (1 - q.f) * 1.2 : 0); };       // (what he faces before what stands behind him)
  /* WHOEVER STANDS BEHIND A COUNTER IS THERE FOR WHAT HE SELLS. On a phone it hung on his wheel, behind a tap on the man, and
     the bar offered to tackle, shove, punch or grab the grocer. His words stand by the thumb, three at the most (what
     follows from one of them: `next`). A teller who is no keeper: options marked `counter`. */
  function serves(o, c) { return !o.bad && !o.wheel && !o.speak && (o.counter || o.layer === "ped:vendor" && !!c.t.vendor); }
  function offersNear() {
    if (askDock.gen === scanGen) return askDock.v;
    askDock.gen = scanGen; askDock.v = null;
    let ctx = null, bd = 1e9, deals = false; const stands = still >= STAND;
    for (let i = 0; i < THUMB.length && !deals; i++) if (!THUMB[i].role || g.career === THUMB[i].role) { ctx = ctx || buildCtx(); deals = trade(ctx); }
    // (what he lives by is about the one who stands before him, not about his own man four metres behind that one)
    let first = 1e9; if (deals) for (let i = 0; i < cands.length; i++) { const c = cands[i]; if (c.layers && c.layers.indexOf("ped") >= 0 && c.d < first && !isDownCand(c)) first = c.d; }
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i], own = c.t && c.t._iopts || [], desk = stands && !!c.t && !!(c.t.vendor || c.t._venueStaff) && c.d < 3.4;
      const bound = !!(c.t && c.t.restraint && c.t.restraint.state !== "grappled");            // (whom he has tied he has in hand: March, Stuff in, Cut loose)
      if (!own.length && !deals && !desk && !bound || !c.layers || c.layers.indexOf("ped") < 0 || c.gunpoint || c.d > REACH + 0.3 || c.d >= bd || isDownCand(c)) continue;
      ctx = ctx || buildCtx();
      let pool = null; try { pool = gatedPool(c, ctx); } catch (e) { pool = null; }
      const L = (pool || []).filter((o) => !o.silent && (o.thumb && (deals && c.d <= first + 0.5 || bound) || o.offer && own.indexOf(o) >= 0)).slice(0, 4);      // (in their order: city/peoplewords.js, what is his own first)
      const q = lies(c.t.pos ? c.t.pos.x : null, c.t.pos ? c.t.pos.z : null);
      const S = desk && q.f > 0.45 && (pool || []).some((o) => serves(o, c)), rank = c.d + (L.length ? 0 : 10); if (!L.length && !S || rank >= bd) continue;            // (who asks him something before who only sells)
      const W = cardOf(c); if (!W) continue; bd = rank; askDock.v = { cand: c, t: c.t, own: L.some((o) => own.indexOf(o) >= 0), desk: S, s: nigh(q), name: W.name, set: W.set, off: W.off };
    }
    return askDock.v;
  }
  /* A THING WITH WORDS OF ITS OWN. A phone draws no card (detectTail: "the world is the button"), so what stood on one, "Haul
     $900" at a skipper's chart table, "Fill up $45" at the pump, "Sleep" at a bed, was there for a finger that knew where to
     tap, and for nobody else. A zone (or the fixtures of a room) with `thumb` has its words by the thumb while one stands at
     it and does not turn his back on it. Two at most, the likeliest first; the rest is a tap on the thing, as ever. No crime stands
     beside an honest word ("Buy $900", "Smash"), where a thumb slips, unless the option says that it does. An option of its own:
     `thumb: true` (also from the wheel), `false` (never), `(t) => ...` (then).
       thumb: true      on foot, with empty hands. With a gun in the hand only what one does with a gun (options marked `bad`)
       thumb: "armed"   as well with a gun in the hand (a door, a hatch)
       thumb: "last"    a small thing of the street or the room (a bench, a bin): after everybody who stands about
       thumb: "seat"    from the seat of a car (the pump), over the way out, once it stands
       thumb: "held"    while he has somebody in his hands: over Throw, Carry, Drop (the desk at the station)
                        (several words together: "foot seat" at a garage door, "last armed" for the money on his shoulder)
       near: metres     how near that is, where the zone itself reaches further
       after: metres    it stands back as if it were that much further off (the door of an aeroplane behind its "Board")
       three: true      three words instead of two (the chart table, the war map)
       look: false      wherever he looks (his line is in the water; the gun he stands at)
       rides: true      its ride counts as a word: nothing else tells of it. (A car has its own button on its door.)
       only: (t) =>     for which of them (a boat, a motorbike: a hull without doors has no such button) */
  // (a heading says what one cannot see: whose flat it is, what the thing costs. That it is a couch one sees)
  const PLAIN = /^(?:an? |the )?(?:bench|chair|couch|sofa|armchair|stool|seat|bed|double bed|door|front door|back door|container|wardrobe|closet|cupboard|cabinet|locker|dresser|drawers?|nightstand|fridge|table|desk|toilet|shower|bath|sink|window|bin|dumpster|trash can|ladder|gate|shelf|shelves|counter|stairs?|lift|elevator|light|lamp|radio|television|tv)s?$/i;
  const unseen = function (t) { return PLAIN.test(String(t || "").trim()) ? "" : t; };
  // somebody stands there and serves: a drawer that can only be robbed says nothing while he does ("Clear the drawer" was all
  // a bank said to whoever stood before its teller). With a gun in the hand it does
  function served() { for (let i = 0; i < cands.length; i++) { const c = cands[i], t = c.t; if (t && (t.vendor || t._venueStaff) && !t.dead && !(t.ko > 0) && !t.surrender && t.state !== "flee" && c.d < 5) return true; } return false; }
  const thingDock = { gen: -1, v: null, t: null };
  function thingNear() {
    if (thingDock.gen === scanGen) return thingDock.v;
    const was = thingDock.t; thingDock.gen = scanGen; thingDock.v = null; thingDock.t = null; if (still < STAND) return null;
    const P = CBZ.player, seat = !!(P && P.driving), gun = !!(CBZ.cityHasGun && CBZ.cityHasGun()), held = !!(CBZ.handVerbs && CBZ.handVerbs.held && CBZ.handVerbs.held()); let ctx = null, bd = 1e9;
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i], z = c.zone || c.src; if (!z || !z.thumb || c.gunpoint || !c.t) continue;
      const w = z.thumb === true ? "foot" : z.thumb, last = w.indexOf("last") >= 0, armed = w.indexOf("armed") >= 0; if (held ? w.indexOf("held") < 0 : seat ? w.indexOf("seat") < 0 : w === "seat" || w === "held") continue;
      const q = lies(c.t.pos ? c.t.pos.x : c.t.x, c.t.pos ? c.t.pos.z : c.t.z); if (c.d < q.d || c.t.pos == null && c.t.x == null) q.d = c.d; if (z.look === false) q.f = 1; if (z.only && !z.only(c.t)) continue;        // (c.d: to the hull of a big thing, not to its middle)
      if (!seat && (z.near && q.d > z.near || q.d > 0.9 && q.f < -0.35)) continue;
      let s = nigh(q) - (c.base || 0) * 0.02 + (z.after || 0) + (last ? 3 : 0) - (c.t === was ? 0.3 : 0);
      if (c.t.row != null && c.t.y != null && P) s += Math.min(1.2, Math.abs(c.t.y - ((P.pos.y || 0) + 1.62 - Math.tan((CBZ.cam && CBZ.cam.pitch || 0) - 0.1) * q.d)));      // (a rack three rows high: the one at his eye)
      if (s >= bd) continue;
      ctx = ctx || buildCtx(); let pool = null; try { pool = gatedPool(c, ctx); } catch (e) { pool = null; }
      let L = (pool && pool._raw || pool || []).filter(function (o) { const says = typeof o.thumb === "function" ? !!o.thumb(c.t) : o.thumb; return !o.speak && says !== false && (!o.wheel || says) && (!isRide(o) || z.rides) && (!gun || o.bad || armed); });
      if (!gun && L.some(function (o) { return !o.bad; })) L = L.filter(function (o) { return !o.bad || o.thumb; });
      if (!gun && !held && L.length && L.every(function (o) { return o.bad; }) && served()) continue;
      const W = L.length ? cardOf(c) : null; if (!W) continue;
      bd = s; thingDock.t = c.t; thingDock.v = { t: c.t, d: q.d, s: s, last: last, name: W.name, set: W.set };
    }
    return thingDock.v;
  }
  /* WHOM HE HOLDS A GUN ON, AND WHAT HE WANTS OF HIM. "Rob $450" and "Extort" at a counter, "Rob" and "Grab" in the street: the
     hands step back for these demands when a gun comes out, and on a phone nothing stepped forward. The two likeliest, once
     he stands and has the man before him within a room's width. */
  const aimDock = { gen: -1, v: null };
  function aimNear() {
    if (aimDock.gen === scanGen) return aimDock.v;
    aimDock.gen = scanGen; aimDock.v = null; if (still < STAND) return null; let bd = 4.2;
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i]; if (!c.gunpoint || !c.t || !c.t.pos) continue; const q = lies(c.t.pos.x, c.t.pos.z); if (q.d >= bd || q.f < 0.75) continue;
      const W = cardOf(c); if (!W) continue; bd = q.d; aimDock.v = W;
    }
    return aimDock.v;
  }
  // the body verbs for `t` (a man the hands found down), else the nearest body the scan found
  function bodyVerbsFor(t) {
    if (bodyDock.gen === scanGen && (!t || bodyDock.t === t)) return bodyDock;
    bodyDock.gen = scanGen; bodyDock.t = null; bodyDock.set = []; bodyDock.d = 1e9;
    let cand = null;
    for (let i = 0; i < cands.length; i++) {
      const c = cands[i];
      if (c.gunpoint || !isDownCand(c) || (t && c.t !== t)) continue;
      if (!cand || c.d < cand.d) cand = c;
    }
    if (!cand) return bodyDock;
    const W = cardOf(cand); bodyDock.set = W ? W.set : []; bodyDock.name = W ? W.name : "";
    bodyDock.t = cand.t; bodyDock.d = cand.d;
    return bodyDock;
  }
  CBZ.onThirdDriving(46.3, function () {
    const H = CBZ.handVerbs;
    if (!H || !H.dock) return;
    if (!econ() || !CBZ.touchMode) { handsDockOff(); return; }
    const P = CBZ.player;
    const hk = H.game ? H.game() : null;
    if (atIt()) { handsDockOff(); return; }
    // at the booking desk his hands are tied, and he can still say how it is paid
    if (g.state === "playing" && P && !P.dead && CBZ.cityBailWords) { let W = null; try { W = CBZ.cityBailWords(); } catch (e) { W = null; } if (W) { H.dock.show(W.set, { name: W.name }); handDock = true; return; } }
    // (what follows from the word he has just said comes before everything else)
    if (STEP && g.state === "playing" && P && !P.dead && !CBZ.cityMenuOpen) { const W = stepWords(!!P.driving); if (W) { H.dock.show(W.set, { name: W.name, seat: !!P.driving }); handDock = true; return; } }
    if (g.state === "playing" && P && !P.dead && P.driving) { const C = chosen(), W = C && cardOf(C); if (W) { H.dock.show(W.set, { name: W.name, seat: true }); handDock = true; return; } }
    // IN A SEAT the hands have nothing to offer, but whoever rides may still be asked something, or have something to say to
    // whoever drives: a function that says so itself (fn.seated) has its words over the way out
    if (g.state === "playing" && P && !P.dead && P.driving && !P._aircraft && !CBZ.cityMenuOpen && CBZ.dockWords) for (let i = 0; i < CBZ.dockWords.length; i++) {
      const W = CBZ.dockWords[i].seated ? CBZ.dockWords[i]() : null; if (W && W.set.length) { H.dock.show(W.set, { name: W.name || "", seat: true }); handDock = true; return; }
    }
    // (and what the car itself can do where it stands: the pump)
    if (g.state === "playing" && P && !P.dead && P.driving && !P._aircraft && !CBZ.cityMenuOpen) { const W = thingNear(); if (W) { H.dock.show(W.set, { name: W.name, seat: true }); handDock = true; return; } }
    if (g.state !== "playing" || !P || P.dead || CBZ.cityMenuOpen || pilotingAircraft() ||
      (hk && hk.can && !hk.can())) { handsDockOff(); return; }
    // a man whom a crowd has by the arms is not asked whether he would like to
    // strip the one who lies beside him
    // (what he can say to them is what stands there: president_storm.js words)
    if (CBZ.presStorm && CBZ.presStorm.hasHim && CBZ.presStorm.hasHim()) {
      const W = CBZ.presStorm.words ? CBZ.presStorm.words() : null;
      if (W) { H.dock.show(W.set, { name: W.name }); handDock = true; } else handsDockOff();
      return;
    }
    let r = H.held(); const inHands = !!r;
    // WHOM HE HAS TOUCHED comes before whoever stands nearer, and has the same card (not the one he holds: that one's words stand here anyway)
    { const C = chosen(), A = C && !(r && r.t === C.t) && !(CBZ.campaignUI && CBZ.campaignUI.replies && (CBZ.campaignUI.replies() || {}).labels) ? cardOf(C) : null; if (A) { H.dock.show(A.set, { name: A.name, t: A.t, off: A.off, faint: A.faint }); handDock = true; return; } }
    // WHOEVER ASKS YOU SOMETHING, OR LIES BEFORE YOU, has his own answers there and nothing else: a man with a
    // picture of his sister (city/missed.js) stood before a bar that said Strip, and a woman in a hospital bed
    // before Tackle, Shove, Punch, Grab. CBZ.dockWords: functions, each { name, set: [{ id, label, fn }] } or null.
    // (with a gun in the hand only those that are said with one: fn.armed)
    const gunUp = !!(CBZ.cityHasGun && CBZ.cityHasGun());
    // (and whoever has his ear, peds.js cityEar, comes before anybody else who also has something to say)
    const asks = !inHands && !gunUp ? offersNear() : null, his = asks && asks.own && CBZ.cityEar && CBZ.cityEar.who() === asks.t;
    if (!inHands && !his && CBZ.dockWords) for (let i = 0; i < CBZ.dockWords.length; i++) {
      if (gunUp && !CBZ.dockWords[i].armed) continue; const W = CBZ.dockWords[i](); if (!W) continue; if (W.set.length) { H.dock.show(W.set, { name: W.name || "" }); handDock = true; } else handsDockOff(); return;
    }
    // WHAT SOMEBODY ASKS OR OFFERS COMES BEFORE THE FISTS (a woman at the roadside asks
    // "Can you drive?" and the bar said Tackle, Shove, Punch, Grab): the verbs that hang on
    // this very person stand by the thumb, two at most, as Hands up and Resign do, and take the
    // place of as many of the hands'. They are his `_iopts`, through the same gates as E and the wheel.
    // SOMEBODY IS WAITING FOR YOUR ANSWER: the answers are buttons in the same
    // place (campaign_ui.js), so nobody is offered to be tackled over them, not
    // the one who stands beside him and not himself. A man in your hands stays
    // there, with Throw / Carry / Drop.
    if (!r) {
      let A = null; try { A = CBZ.campaignUI && CBZ.campaignUI.replies ? CBZ.campaignUI.replies() : null; } catch (e) { A = null; }
      if (A && A.labels && A.labels.length) { handsDockOff(); return; }
    }
    // (his hands are up and a crew has him: there is nobody to rob, recruit or join)
    if (!inHands && CBZ.cityLadder && CBZ.cityLadder.held && CBZ.cityLadder.held()) { handsDockOff(); return; }
    // (whoever asks him something comes before any thing; whoever only stands there with his trade, or a body on the ground,
    // when he is nearer to where he looks. A small thing waits till nobody is left)
    const fists = (P._fighting || 0) > 0, thing = !P.driving && !fists ? thingNear() : null, body = thing ? bodyVerbsFor(null) : null;
    // (at the desk with somebody in his hands: what the desk is for, and to let him go; what else he can do with him is there again a step away)
    if (thing && inHands) { const S = r.set || [], n = Math.max(1, 4 - thing.set.length); H.dock.show(thing.set.concat(S.length <= n ? S : S.slice(0, n - 1).concat(S[S.length - 1])), { name: thing.name, off: r.off }); handDock = true; return; }
    if (thing && !thing.last && !(asks && (asks.own || asks.s <= thing.s)) && !(body.set.length && body.d < thing.d)) { H.dock.show(thing.set, { name: thing.name }); handDock = true; return; }
    if (asks && asks.desk && !fists) { H.dock.show(asks.set, { name: asks.name, t: asks.t, off: asks.off }); handDock = true; return; }
    // (with a gun in his hand and nobody in its sights he has the same words for whoever he stands before. He had none: to rob a
    // man with a pistol one had to find out that one aims at him first)
    const sights = gunUp && !!(CBZ.isADS && CBZ.isADS() || CBZ.fpsFiring && CBZ.fpsFiring());
    if (!r && !sights && !(gunUp && (P._fighting || 0) > 0)) {
      r = H.near();
      // ONE WORD FOR THE HANDS, "Grab", at arm's length; to strike is the red button's anyway. All of them once he fights.
      // (four pills lay across everybody he came near, from five metres off: owner, 2026-12-23)
      if (r && r.kind === "free" && (P._propSeat || P._propBed)) r = null;      // (from a chair one grabs nobody: the barber stands behind him)
      if (r && r.kind === "free") { const war = (P._fighting || 0) > 0 || P._blocking; if (!war && r.far > 0) r = null; }
      // WHOEVER HE HAS WALKED UP TO, at the distance one speaks at, whether the hands could take him or not. (It was an arm's
      // length, 1.9 m: whoever strolled half a step on had no card, and only a tap found him)
      if ((!r || r.kind === "free" && !((P._fighting || 0) > 0 || P._blocking)) && !P._propSeat && !P._propBed) { const c = before(); r = c ? { t: c.t, set: [], kind: "free", off: {}, far: 0 } : null; }
      // HIS OWN PEOPLE STAND CLOSE TO HIM ALL DAY: the four big buttons lay over
      // the picture the whole time, for tackling the woman who guards him. For
      // them they come with his fists up (a guard, a blow), or when one of them
      // is on the floor and wants picking up. The same for the people of a crowd
      // that is fighting: whoever only watches it is not asked whom to tackle.
      if (r && r.t && r.kind !== "down" && !((P._fighting || 0) > 0 || P._blocking) &&
        ((CBZ.protection && CBZ.protection.his && CBZ.protection.his(r.t) && !faces(r.t)) || (r.t._mob && CBZ.mob && CBZ.mob.brawl && CBZ.mob.brawl(r.t)))) r = null;
    }
    let t = r && r.t, set = r && r.set, card = null;
    if (r && !inHands && r.kind === "free") { let c = null; for (let i = 0; i < cands.length; i++) if (cands[i].t === t && !cands[i].gunpoint) { c = cands[i]; break; } card = cardOf(c); if (card) { set = card.set; r.off = card.off || {}; } else { r = null; t = null; set = null; } }
    // a body has the words it has on the keys (city/peoplewords.js: his pockets, then his collar), dead or out cold;
    // a drawn gun does not hide them (the shooting is over, the pockets are not). Whom only the hands found is picked up;
    // dragged he is from there
    if (!r || (r.kind === "down" && t)) {
      const B = bodyVerbsFor(r ? t : null);
      if (B.set.length && B.t) { t = B.t; set = B.set; card = B; } else if (r) { let c = null; for (let i = 0; i < cands.length; i++) if (cands[i].t === t && !cands[i].gunpoint) { c = cands[i]; break; } card = cardOf(c); set = card ? card.set : r.set.filter((v) => v.id !== "drag"); }
    }
    // SOMEBODY OF THE STATE'S HAS YOU IN HIS SIGHTS: giving up is under the thumb. (A
    // tap on the man himself, forty metres off, while he shoots, is not a way to do it:
    // on a phone nobody could. city/wayout.js offer, null when nobody has you.)
    const up = !inHands && CBZ.wayOut && CBZ.wayOut.offer ? CBZ.wayOut.offer() : null;
    if (up) { H.dock.show(set && set.length ? [up].concat(set) : up.alone, { name: up.name, off: r ? r.off : undefined }); handDock = true; return; }
    // (a man on the ground whom you look at comes first: he wants picking up)
    const ask = r && r.kind === "down" || asks && asks.desk ? null : asks;
    if (ask) { t = t || ask.t; set = set || []; }
    if (!t || ((!set || !set.length) && !ask)) { const W = gunUp && !inHands ? aimNear() || thing : thing; if (W && (W.last || W !== thing)) { H.dock.show(W.set, { name: W.name }); handDock = true; } else handsDockOff(); return; }
    const nm = card ? card.name : cardName({ t: t, kind: inHands ? "pedheld" : "ped", layers: ["ped"] });
    if (ask) { H.dock.show(ask.set, { name: ask.name, t: ask.t, off: ask.off }); handDock = true; return; }
    H.dock.show(set, { name: typeof nm === "string" ? nm : "", t: t, held: inHands, off: r ? r.off : undefined, low: !inHands && !!r && r.kind === "free" });
    handDock = true;
  });
  CBZ.onAlways(96.1, function () { if (handDock && (!econ() || g.state !== "playing")) handsDockOff(); });

  CBZ.interactions = {
    REACH,
    register, registerFor, registerZone, registerSource, describe, unregister,
    registerVerbCard, hasOption,
    ctx: buildCtx,
    current: function () { return current ? { target: current.t, kind: current.kind, gunpoint: !!current.gunpoint, proposal: currentRows[0] && currentRows[0].proposal } : null; },
    currentCand: function () { return current; },
    // what the Q wheel opens on: the looked-at thing, else (driving) your car
    wheelCand: function () { return current || insideCand; },
    hasSlot: hasSlot,
    _raw: function (c) { return gatedPool(c, buildCtx()).filter((o) => !o.speak).map((o) => o.id); },      // (a read, for tools)
    // everything that is possible with him now, on the card or not (city/sayline.js: what one says is done all the same)
    allOf: function (c) { const L = c ? gatedPool(c, buildCtx()) : null; return L && L._raw || L || []; },
    _zones: function () { return zones; },
    listOf: listOf, cardOf: cardOf, touchOn: touchOn, choose: choose, chosen: chosen, fireOn: fireOn,
    // The wheel shares the person card. Things keep their full label here.
    titleOf: function (cand) {
      if (isPedCand(cand)) return cardName(cand);
      if (!cand || !descs[cand.kind]) return "";
      let d = null; try { d = descs[cand.kind](cand.t, buildCtx()); } catch (e) { d = null; }
      return d ? String(d.label || "").replace(/\s*, \s*HIJACKABLE\s*$/i, "") : "";
    },
    // a tap on a person: he says his piece first (once per approach)
    approach: function (cand) { if (!cand) return false; const r = resolveRows(cand, buildCtx()); return r ? approach(cand, r) : false; }, tapPick: tapPick, liveLike: liveLike, candidateFor: candidateFor, anchorOf: anchorOf,
    registerFixtures: registerFixtures, wordsOf: wordsOf, aimed: aimed, then: then, stepOf: function () { const S = stepLives(); return S ? { t: S.t, set: S.opts } : null; },
    pickFrom: pickFrom,   // the pure targeting step (tools/interact-pick-check.mjs)
    useOwner: useOwner,
    rowsFor: function () { return currentRows.map((r) => ({ key: r.key, hold: !!r.hold, id: r.opt && r.opt.id, label: r.label })); },
    refresh: function () { dirty = true; _fzCacheGen = -99; },          // (and what stands around is asked again: a place that has just begun to offer something was up to half a second late in a parked car)
    hide: hidePanel,
  };
  // tiny standalone query for cross-module use (charpanel's [I] guard)
  CBZ.cityInteractHasSlot = hasSlot;
  CBZ.cityInteractActive = function () { return !!(current && currentRows && currentRows.length); };

  // ---- ratchet / probe surface --------------------------------------------
  // The owner's ask ("show interaction option popups MORE OFTEN") is a
  // measurable claim, so publish the numbers that decide it rather than
  // leaving them locked in a closure. `candidates` is what the last detection
  // pass actually found in reach — walk up to a shop counter, a parked car, a
  // bench, a hydrant and it should be non-zero well before you are touching
  // the thing; `showing` is whether a card is up right now. `reach` and
  // `coneFloor` prove which side of the flag the build is on.
  CBZ.interactAudit = function () {
    let zoneCands = 0;
    for (let i = 0; i < cands.length; i++) if (cands[i] && cands[i].zone) zoneCands++;
    return {
      v2: REACH_V2, reach: REACH, coneFloor: ZONE_CONE_FLOOR, hysteresis: HYSTERESIS,
      sources: sources.length, zones: zones.length,
      candidates: cands.length, zoneCandidates: zoneCands,
      showing: !!(current && currentRows && currentRows.length),
      kind: current ? current.kind : null,
    };
  };
})();
