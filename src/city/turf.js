/* ============================================================
   city/turf.js — the GANG TAKEOVER meta (the POINT of Gang City).

   Jail's game is ESCAPE. Gang City's game is TAKEOVER: every gang is trying
   to own the whole map, zone by zone. A zone flips to a gang when that gang
   controls it — by WIPING the holders (clear/out-number them on the ground),
   BUYING OUT a weakly-held zone, or OUT-RECRUITING (poaching the holders'
   members by paying more than their current crew). Members DEFECT to whoever
   pays / wins. Gangs hold shifting ALLIANCES (it's NOT constant war) that
   drift over time and react to attacks — allies don't fight and gang up on the
   leader. The population is FINITE (no respawns); a live HEADCOUNT is shown
   like a survival countdown, with a real KILL FEED. Owning every zone = WIN.

   This file owns:
     - ZONES derived from the lot grid (CBZ.cityZones / cityZoneOwner / cityZoneControl)
     - the takeover DIRECTOR (a cheap, time-sliced CBZ.onUpdate loop)
     - the ALLIANCE / relations graph (CBZ.cityAlliances)
     - CBZ.cityTakeoverLeader() + the WIN check
   It draws NOTHING. Who holds a district is the colours on the people
   standing in it and the tag on its walls (city/turftags.js); a district
   changing hands is a line of news (CBZ.news) like any other event. The
   strip of district chips, the headcount, the alliance line and the feed
   that sat on top of the screen are deleted.

   It reads gangs.js (rival crews, members, turf, captureLot) and playergang.js
   (the player's gang) and steers them — it never spawns peds itself.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ) return;
  const g = CBZ.game;

  // deterministic rng, distinct stream from gangs.js. GANG_SEEDED (gangs.js
  // self-defaults it true): a named world-seed stream (CBZ.seedStream("turf"))
  // replaces the magic literal so alliances/director rolls vary with ?seed=N —
  // same draw ORDER either way; flag off keeps the classic 0x51ed7 LCG.
  let _s = 0x51ed7;
  let _sStream = null;                 // (re)derived at every zone build
  function rng() { if (_sStream) return _sStream(); _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }
  function seededOn() { return (!CBZ.CONFIG || CBZ.CONFIG.GANG_SEEDED !== false) && !!CBZ.seedStream; }
  function persistOn() { return !CBZ.CONFIG || CBZ.CONFIG.GANG_PERSIST !== false; }
  function pick(a) { return a[(rng() * a.length) | 0]; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

  // ============================================================
  //  ZONES — group the lot grid into ~6-9 named neighbourhoods.
  //  The map is a 6×6 block grid (config: blocks). We carve it into a 3×3
  //  super-grid → up to 9 districts, each owning the lots whose (i,j) fall in
  //  its quadrant. A zone is OWNED by the gang holding the most turf-lots
  //  inside it; STRENGTH is how dominant that hold is (live bodies + lots).
  // ============================================================
  const ZONE_NAMES = [
    "Northpoint", "Crownhill", "Eastgate",
    "Westend", "Midtown", "Harborside",
    "Southside", "Ironworks", "Dockyard",
  ];
  // two-letter chips for the always-on zones bar (indexed like ZONE_NAMES)
  const ZONE_ABBR = ["NP", "CH", "EG", "WE", "MT", "HS", "SS", "IW", "DY"];
  let zones = [];            // [{id,name,cx,cz,lots:[],owner,strength,heldStr,t}]
  let zonesBuilt = false;
  let mapN = 6;              // grid size (config.blocks), read at build

  function buildZones() {
    zones = []; zonesBuilt = false;
    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.lots || !A.lots.length) return;
    if (CBZ.frontier && CBZ.frontier.places) return townZones(A, CBZ.frontier);
    // GANG_SEEDED: this build's stream derives from the world seed
    if (seededOn()) _sStream = CBZ.seedStream("turf");
    else _sStream = null;
    mapN = (CBZ.CITY && CBZ.CITY.blocks) || 6;
    // 3×3 districts over the i/j grid
    const span = Math.ceil(mapN / 3);
    const grid = {};
    for (let q = 0; q < 9; q++) {
      const di = q % 3, dj = (q / 3) | 0;
      grid[q] = {
        id: "z" + q, name: ZONE_NAMES[q] || ("Zone " + q),
        abbr: ZONE_ABBR[q] || ("Z" + q),
        di, dj, lots: [], cx: 0, cz: 0,
        owner: null, strength: 0, heldStr: 0, t: 0, contestedBy: null,
      };
    }
    for (const lot of A.lots) {
      if (lot.i == null || lot.j == null) continue;
      // the district the plan put the lot in (city/downtown_plan.js: the nine
      // names are nine places now, not a 3 x 3 carve of the lot grid)
      let q;
      if (lot.plan && typeof lot.district === "number" && grid[lot.district]) q = lot.district;
      else {
        const di = clamp((lot.i / span) | 0, 0, 2);
        const dj = clamp((lot.j / span) | 0, 0, 2);
        q = dj * 3 + di;
      }
      grid[q].lots.push(lot);
    }
    for (let q = 0; q < 9; q++) {
      const z = grid[q];
      if (!z.lots.length) continue;
      let sx = 0, sz = 0;
      // the ground the zone's lots cover (the map draws it: a district is a
      // place with its own outline now, not a third of the grid each way)
      const box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
      for (const l of z.lots) {
        sx += l.cx; sz += l.cz;
        const hw = (l.w || 30) / 2 + 2, hd = (l.d || l.w || 30) / 2 + 2;
        box.minX = Math.min(box.minX, l.cx - hw); box.maxX = Math.max(box.maxX, l.cx + hw);
        box.minZ = Math.min(box.minZ, l.cz - hd); box.maxZ = Math.max(box.maxZ, l.cz + hd);
      }
      z.cx = sx / z.lots.length; z.cz = sz / z.lots.length;
      if (A.plan) { z.box = box; z.cx = (box.minX + box.maxX) / 2; z.cz = (box.minZ + box.maxZ) / 2; }
      zones.push(z);
    }
    zonesBuilt = zones.length > 0;
    recomputeZones(true);
  }

  /* IN FRONTIER A ZONE IS A TOWN. The nine quarters are Gang City's: here only the
     three of the first town were found, under names nobody in this country has heard,
     and the nearest of them was the answer everywhere: a robbery in Cape Harbor was
     "in Eastgate" on the television, and sixteen towns of crews, shops and envelopes
     (city/racket.js) counted for nothing. Now a town is held by whoever has the most of
     it: his house, his corners, the shops that pay him. Between the towns it is nobody's. */
  function townZones(A, F) {
    if (seededOn()) _sStream = CBZ.seedStream("turf"); else _sStream = null;
    zones = F.places.map(function (p, i) {
      const z = { id: "t" + i, abbr: String(p[0]).slice(0, 2).toUpperCase(), town: i, lots: [], cx: p[1], cz: p[2],
        owner: null, strength: 0, heldStr: 0, t: 0, contestedBy: null };
      Object.defineProperty(z, "name", { enumerable: true, get: function () { const t = F.towns && F.towns[i]; return (t && t.name) || p[0]; } });      // (a mayor may rename it: frontier/life.js)
      return z;
    });
    for (const lot of A.lots) {
      const m = /^frontier(\d+)$/.exec(typeof lot.district === "string" ? lot.district : ""), z = m ? zones[+m[1]] : lot.grid && lot.plan ? zones[0] : null;
      if (z) z.lots.push(lot);
    }
    zones = zones.filter(function (z) { return z.lots.length; });
    for (const z of zones) {
      const box = { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity };
      for (const l of z.lots) { box.minX = Math.min(box.minX, l.cx - 14); box.maxX = Math.max(box.maxX, l.cx + 14); box.minZ = Math.min(box.minZ, l.cz - 14); box.maxZ = Math.max(box.maxZ, l.cz + 14); }
      z.box = box; z.cx = (box.minX + box.maxX) / 2; z.cz = (box.minZ + box.maxZ) / 2;
    }
    zonesBuilt = zones.length > 0;
    recomputeZones(true);
  }
  // the town (x, z) is in, or null out on the road
  function townZoneAt(x, z) {
    let best = null, bd = Infinity;
    for (const q of zones) { const b = q.box, d = Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ)); if (d < bd) { bd = d; best = q; } }
    return bd < 60 ? best : null;
  }
  const inTowns = function () { return !!(zones.length && zones[0].town != null); };
  // the men of a far block are a list (gangs.js A FAR BLOCK'S CREW): they hold it all the same
  function benchIn(gang, z) { let n = 0; for (const b of gang.bench || []) if (lotInZone(b.lot, z)) n += b.ranks.length + (b.boss ? 1 : 0); return n; }

  // which gang controls the most turf inside a zone → that's the owner.
  // "control" = a gang's claimed turf-lots that lie inside the zone, weighted
  // by the gang's live bodies near the zone. Neutral if nobody holds turf there.
  function lotInZone(lot, z) { return z.lots.indexOf(lot) >= 0; }

  function recomputeZones(silent) {
    if (!zonesBuilt) return;
    const gangs = CBZ.cityGangs || [];
    for (const z of zones) {
      const tally = {};      // gangId -> {lots, bodies, gang}
      for (const gang of gangs) {
        if (gang.absorbed) continue;
        let lots = 0;
        for (const lot of gang.turf) if (lotInZone(lot, z)) lots++;
        if (!lots) continue;
        let bodies = 0;
        for (const m of gang.members) {
          if (m.dead || m.ko) continue;
          const dx = m.pos.x - z.cx, dz = m.pos.z - z.cz;
          if (dx * dx + dz * dz < (z._r2 || (z._r2 = zoneR2(z)))) bodies++;
        }
        bodies += benchIn(gang, z);
        tally[gang.id] = { lots, bodies, gang };
      }
      // THE RACKET COUNTS (city/racket.js, feature-detected): a store paying
      // protection inside the zone is held ground exactly like a turf lot —
      // extorting a block's storefronts IS taking the district, which is what
      // makes protection the conquerable map layer instead of a side ledger.
      if (CBZ.cityRacketZoneTally) {
        const rt = CBZ.cityRacketZoneTally(z);
        if (rt) for (const id in rt) {
          if (!tally[id]) {
            const gg = id === "player" ? gangs.find((x) => x && x.isPlayer) : (CBZ.cityGangById && CBZ.cityGangById(id));
            if (!gg || gg.absorbed) continue;
            tally[id] = { lots: 0, bodies: 0, gang: gg };
          }
          tally[id].lots += rt[id];
        }
      }
      // owner = most turf-lots in the zone (ties broken by bodies)
      let bestId = null, best = -1, bestBodies = -1, total = 0;
      for (const id in tally) {
        const t = tally[id]; total += t.lots;
        const score = t.lots * 10 + t.bodies;
        if (score > best || (score === best && t.bodies > bestBodies)) { best = score; bestId = id; bestBodies = t.bodies; }
      }
      const prevOwner = z.owner;
      z.owner = bestId;
      // strength 0..1: how dominant the owner is (share of held lots + body weight)
      if (bestId && tally[bestId]) {
        const t = tally[bestId];
        const share = total > 0 ? t.lots / total : 0;
        z.heldStr = t.lots;
        z.strength = clamp(0.25 + share * 0.55 + Math.min(0.2, t.bodies * 0.04), 0, 1);
      } else { z.heldStr = 0; z.strength = 0; }
      // announce a flip (NPC-driven flips; player flips are announced by the orders)
      if (!silent && z.owner !== prevOwner) onZoneFlip(z, prevOwner, z.owner);
    }
  }

  function zoneR2(z) {
    // half-diagonal of the zone's lot cluster, padded
    let r = 0;
    for (const l of z.lots) { const d = Math.hypot(l.cx - z.cx, l.cz - z.cz); if (d > r) r = d; }
    r = (r || 30) + 22;
    return r * r;
  }

  function gangName(id) { const x = (CBZ.cityGangs || []).find((y) => y.id === id); return x ? x.name : null; }
  function gangColorOf(id) { const x = (CBZ.cityGangs || []).find((y) => y.id === id); return x ? x.color : 0x8a93a3; }

  // ---- ZONE-FLIP MOMENTS: a district changing hands is news (the TV, the
  //      phone). flipMuteT silences it while a saved board is being
  //      re-applied on reload (the ownership snap isn't news).
  let flipMuteT = 0;
  CBZ.cityTurfMuteFlips = function (sec) { flipMuteT = Math.max(flipMuteT, sec || 3); };

  function onZoneFlip(z, prevId, newId) {
    if (!newId) return;
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (flipMuteT > 0) return;
    const you = newId === "player";
    const nm = you ? "YOU" : (gangName(newId) || "A crew");
    const ctrl = CBZ.cityZoneControl();
    const held = (ctrl.byGang && ctrl.byGang[newId]) || 0;
    const what = z.town != null ? "towns" : "districts", score = held + "/" + ctrl.total + " " + what;
    // signage law: no em dashes, no middle dots
    const line = you
      ? z.name.toUpperCase() + " is YOURS, " + score
      : z.name.toUpperCase() + " falls to the " + nm + ", " + score;
    // the phone line is addressed to you; the TV reports it as the street sees it
    const notice = { app: "news", from: "City Desk", text: line, tv: false };
    if (CBZ.news && CBZ.news.push) {
      const crew = you ? (gangName("player") || "A new crew") : (gangName(newId) || "A crew");
      const zn = z.name.charAt(0).toUpperCase() + z.name.slice(1).toLowerCase();
      try {
        CBZ.news.push(zn + " falls to " + (/^(the |a )/i.test(crew) ? crew : "the " + crew),
          { cat: "STREETS", look: "turf", sub: held + " of " + ctrl.total + " " + what + " now theirs", key: "turf:" + z.id + ":" + newId, hold: 120 });
      } catch (e) {}
    }
    if (typeof CBZ.cityPhoneNotify === "function") CBZ.cityPhoneNotify(notice);
    else if (typeof CBZ.phoneNotify === "function") CBZ.phoneNotify(notice);
    // turf flip toward the player: respect, but NO jingle (no-jingle rule).
    if (you) { CBZ.city && CBZ.city.addRespect(12); }
  }

  // gangs.js calls this after an NPC↔NPC lot capture / playergang on a block
  // changing hands: re-derive zone ownership now. (The name is history: there
  // is no HUD behind it any more, only the zone map the radar, the full map
  // and the wall tags read.)
  CBZ.cityRefreshTurfHud = function () { recomputeZones(false); if (CBZ.cityTurfTagsDirty) CBZ.cityTurfTagsDirty(); };

  // ---- public zone API ----
  CBZ.cityZones = function () {
    return zones.map((z) => ({ id: z.id, name: z.name, owner: z.owner, strength: z.strength, cx: z.cx, cz: z.cz, lots: z.heldStr, box: z.box || null }));
  };
  CBZ.cityZoneOwner = function (x, z) {
    if (!zonesBuilt) return null;
    if (inTowns()) { const t = townZoneAt(x, z); return t ? t.owner : null; }
    const pz = plannedZoneAt(x, z);
    if (pz) return pz.owner;
    let best = null, bd = Infinity;
    for (const zn of zones) {
      const dx = zn.cx - x, dz = zn.cz - z, dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; best = zn; }
    }
    return best ? best.owner : null;
  };
  // the zone of the district the plan says (x, z) is in, on the planned downtown
  function plannedZoneAt(x, z) {
    const A = CBZ.city && CBZ.city.arena;
    if (!A || !A.plan || x < A.minX || x > A.maxX || z < A.minZ || z > A.maxZ) return null;
    const id = "z" + A.plan.districtIndexAt(x, z);
    for (const zn of zones) if (zn.id === id) return zn;
    return null;
  }
  CBZ.cityZoneAt = function (x, z) {
    if (!zonesBuilt) return null;
    if (inTowns()) return townZoneAt(x, z);
    const pz = plannedZoneAt(x, z);
    if (pz) return pz;
    let best = null, bd = Infinity;
    for (const zn of zones) {
      const dx = zn.cx - x, dz = zn.cz - z, dd = dx * dx + dz * dz;
      if (dd < bd) { bd = dd; best = zn; }
    }
    return best;
  };
  // zone-control summary: per-gang count of owned zones + neutral count
  CBZ.cityZoneControl = function () {
    const out = { neutral: 0, total: zones.length, byGang: {} };
    for (const z of zones) {
      if (!z.owner) { out.neutral++; continue; }
      out.byGang[z.owner] = (out.byGang[z.owner] || 0) + 1;
    }
    return out;
  };

  // ============================================================
  //  ALLIANCES — a shifting relations graph. Each unordered gang pair has a
  //  relation r in [-1..1]: r<=-0.34 = AT WAR, r>=0.34 = ALLY, else NEUTRAL.
  //  Relations DRIFT toward neutral over time, swing on attacks (gangs.js
  //  wars push toward war), and the field tends to GANG UP on the leader
  //  (the takeover front-runner). Allies never fight; allies may co-raid.
  // ============================================================
  const rel = {};            // "a|b" (sorted) -> number
  function relKey(a, b) { return a < b ? a + "|" + b : b + "|" + a; }
  function getRel(a, b) { if (a === b) return 1; const k = relKey(a, b); return k in rel ? rel[k] : 0; }
  function setRel(a, b, v) { if (a === b) return; rel[relKey(a, b)] = clamp(v, -1, 1); }
  function nudgeRel(a, b, d) { setRel(a, b, getRel(a, b) + d); }
  function relWord(v) { return v <= -0.34 ? "war" : v >= 0.34 ? "ally" : "neutral"; }

  CBZ.cityAreAllied = function (a, b) { return a && b && a !== b && getRel(a, b) >= 0.34; };
  CBZ.cityAtWar = function (a, b) { return a && b && a !== b && getRel(a, b) <= -0.34; };
  CBZ.cityAlliances = function () {
    const ids = (CBZ.cityGangs || []).filter((x) => !x.absorbed).map((x) => x.id);
    const pairs = [];
    for (let i = 0; i < ids.length; i++) for (let j = i + 1; j < ids.length; j++) {
      const a = ids[i], b = ids[j], v = getRel(a, b);
      pairs.push({ a, b, rel: v, status: relWord(v) });
    }
    return pairs;
  };
  // let other systems (and the player) force a relation
  CBZ.citySetRelation = function (a, b, status) {
    const v = status === "ally" ? 0.6 : status === "war" ? -0.6 : 0;
    setRel(a, b, v);
  };
  CBZ.cityForgeAlliance = function (a, b) { setRel(a, b, Math.max(getRel(a, b), 0.55)); };
  CBZ.cityDeclareWar = function (a, b) { setRel(a, b, Math.min(getRel(a, b), -0.6)); };

  // a gang's NATION (people / folk / neutral) — the real-world alliance bloc.
  function nationOf(id) {
    const c = ((CBZ.CITY && CBZ.CITY.gangs) || []).find((x) => x.id === id);
    return c ? (c.nation || "neutral") : "neutral";
  }
  function seedAlliances() {
    for (const k in rel) delete rel[k];
    const gangs = (CBZ.cityGangs || []).filter((x) => !x.isPlayer);
    for (let i = 0; i < gangs.length; i++)
      for (let j = i + 1; j < gangs.length; j++) {
        // Blocs: same NATION → allies, rival nations (east vs west vs north)
        // → at war, anyone neutral → a mild random lean. The Ironwood Brotherhood
        // rides its OWN bloc ("brand") and is hostile to EVERYONE — including the
        // neutral organized-crime crews — so a hate faction is a wildcard nobody
        // shelters. Relations still DRIFT later (driftAlliances).
        const na = nationOf(gangs[i].id), nb = nationOf(gangs[j].id);
        let r;
        if (na === "brand" || nb === "brand") r = -0.55 - rng() * 0.25;      // hostile-to-all chaos faction
        else if (na !== "neutral" && na === nb) r = 0.5 + rng() * 0.25;       // brothers under one Nation
        else if (na !== "neutral" && nb !== "neutral") r = -0.5 - rng() * 0.25; // east vs west vs north
        else r = (rng() - 0.5) * 0.5;                                         // neutral crew (cartel/cosa/MC) — situational
        setRel(gangs[i].id, gangs[j].id, r);
      }
  }

  // ============================================================
  //  TAKEOVER LEADER + WIN CHECK
  // ============================================================
  CBZ.cityTakeoverLeader = function () {
    const ctrl = CBZ.cityZoneControl();
    let bestId = null, best = 0;
    for (const id in ctrl.byGang) if (ctrl.byGang[id] > best) { best = ctrl.byGang[id]; bestId = id; }
    return bestId ? { id: bestId, name: gangName(bestId), zones: best, total: ctrl.total } : null;
  };

  let won = false;
  function checkWin() {
    if (won || !zonesBuilt) return;
    const ctrl = CBZ.cityZoneControl();
    const owned = ctrl.byGang["player"] || 0;
    // owning EVERY zone wins the city for the player
    if (owned >= zones.length && zones.length > 0) {
      won = true;
      if (CBZ.city) { CBZ.city.big(inTowns() ? "EVERY TOWN IS YOURS" : "YOU OWN THE CITY"); CBZ.city.note(inTowns() ? "From the mill to the harbour they pay you." : "Every district flies your colours. The city is yours.", 5); }
      // no jingle here (no-jingle rule); cityWin owns the real victory payoff/fanfare.
      if (CBZ.cityWin) CBZ.cityWin("takeover");
    }
  }

  // ============================================================
  //  FINITE POPULATION — a live HEADCOUNT shown like a survival countdown.
  //  Counts every living combatant-capable body still in the city. Never
  //  regenerates: when it falls, the last gang standing is winning.
  // ============================================================
  function liveHeadcount() {
    let n = 0;
    const peds = CBZ.cityPeds || [];
    for (let i = 0; i < peds.length; i++) { const p = peds[i]; if (p && !p.dead && !p.collected) n++; }
    if (CBZ.cityCops) for (const c of CBZ.cityCops) if (c && !c.dead) n++;
    return n;
  }
  CBZ.cityHeadcount = liveHeadcount;
  let startPop = 0;

  // ============================================================
  //  HELPERS shared with the director
  // ============================================================
  function nearPlayer(x, z, r) {
    const P = CBZ.player; if (!P || !P.pos) return false;
    const dx = P.pos.x - x, dz = P.pos.z - z; return dx * dx + dz * dz < r * r;
  }
  function liveStrength(gang) {
    if (CBZ.cityGangStrength) return CBZ.cityGangStrength(gang);
    let n = 0; for (const m of gang.members) if (!m.dead && !m.ko) n++; return n;
  }

  // ============================================================
  //  WIPE TRACKING — GTA-SA style: clear/out-number the holders in a zone and
  //  it flips. We watch combat-density per zone: if an attacker has live bodies
  //  in a zone and the owner has none, recompute hands it over (recomputeZones
  //  already does the ownership math from turf-lots + bodies). The DIRECTOR's
  //  job is to MOVE crews so wipes actually happen, and to flip turf-lots when a
  //  zone has been emptied of its owner.
  // ============================================================
  function defendersInZone(gang, z) {
    let n = benchIn(gang, z);
    for (const m of gang.members) {
      if (m.dead || m.ko) continue;
      const dx = m.pos.x - z.cx, dz = m.pos.z - z.cz;
      if (dx * dx + dz * dz < (z._r2 || (z._r2 = zoneR2(z)))) n++;
    }
    // THE BOSS STANDS ON IT TOO. The player's own body was never counted, so a
    // founded crew's leader could wipe a rival zone to the last man and stand
    // in the middle of it and the zone did not move (bestN >= 2 needed two
    // RECRUITED bodies). The man who did the clearing counts double.
    if (gang.isPlayer && CBZ.player && !CBZ.player.dead && CBZ.player.pos) {
      const dx = CBZ.player.pos.x - z.cx, dz = CBZ.player.pos.z - z.cz;
      if (dx * dx + dz * dz < (z._r2 || (z._r2 = zoneR2(z)))) n += 2;
    }
    return n;
  }

  // flip every owner-lot in a zone to the attacker (used when a WIPE clears the
  // zone of its previous owner). Uses gangs.js captureLot for NPC↔NPC so turf
  // colour/stash repaint stays consistent; player flips go through playergang.
  function flipZoneLots(attacker, defender, z) {
    if (!attacker || !defender || attacker === defender) return 0;
    let flipped = 0;
    const lots = defender.turf.filter((l) => lotInZone(l, z));
    for (const lot of lots) {
      if (attacker.isPlayer) {
        // player seizes this exact lot — move it from the rival into the player
        // gang's turf + repaint, mirroring playergang.claimTurfAt for one lot.
        const di = defender.turf.indexOf(lot); if (di >= 0) defender.turf.splice(di, 1);
        if (attacker.turf.indexOf(lot) < 0) attacker.turf.push(lot);
        lot.building = lot.building || {};
        lot.building.gang = attacker.id; lot.building.gangColor = attacker.color; lot.building.playerTurf = true;
        if (lot.building.stash) lot.building.stash.gang = attacker.id;
        flipped++;
      } else if (defender.isPlayer) {
        // player LOSES a lot to an NPC — handled defensively, only if truly empty
        const i = defender.turf.indexOf(lot);
        if (i >= 0) {
          defender.turf.splice(i, 1);
          attacker.turf.push(lot);
          if (lot.building) { lot.building.gang = attacker.id; lot.building.gangColor = attacker.color; lot.building.playerTurf = false; }
          flipped++;
        }
      } else if (CBZ.cityGangCaptureLot) {
        if (CBZ.cityGangCaptureLot(attacker, defender, lot)) flipped++;
      }
    }
    return flipped;
  }

  // ============================================================
  //  AI DIRECTOR — each gang pursues TAKEOVER: expand into weak/adjacent
  //  zones, defend its turf, war on rivals it isn't allied with, and gang up
  //  on the leader. Cheap + time-sliced (one decision per director tick).
  // ============================================================
  function adjacentEnemyZone(gang) {
    // the most attractive zone for `gang` to attack: a neutral or weakly-held
    // enemy zone close to a zone it already owns (or to its centre).
    let from = null;
    for (const z of zones) if (z.owner === gang.id) { from = z; break; }
    const ref = from ? { x: from.cx, z: from.cz } : (gang.center || { x: 0, z: 0 });
    let best = null, bestScore = -Infinity;
    for (const z of zones) {
      if (z.owner === gang.id) continue;
      // don't attack an ally's zone
      if (z.owner && CBZ.cityAreAllied(gang.id, z.owner)) continue;
      const d = Math.hypot(z.cx - ref.x, z.cz - ref.z) || 1;
      // weaker + closer = better; neutral zones are easy pickings
      let score = (1 - z.strength) * 100 - d * 0.04;
      if (!z.owner) score += 30;                       // neutral land grab
      // gang up on the leader: bonus for hitting the front-runner's zones
      const ldr = CBZ.cityTakeoverLeader();
      if (ldr && z.owner === ldr.id && ldr.id !== gang.id) score += 40;
      if (score > bestScore) { bestScore = score; best = z; }
    }
    return best;
  }

  function directExpand(gang) {
    if (gang.isPlayer || !gang.turf.length) return;
    if (liveStrength(gang) < 3) return;                 // too thin to push
    const z = adjacentEnemyZone(gang);
    if (!z) return;
    // pick a target lot: an enemy turf-lot in the zone, else the zone centre
    let targetLot = null;
    const owner = z.owner ? CBZ.cityGangById(z.owner) : null;
    if (owner && !owner.isPlayer) {
      const inZone = owner.turf.filter((l) => lotInZone(l, z));
      if (inZone.length) targetLot = pick(inZone);
    }
    if (!targetLot) {
      // neutral zone — march on the nearest lot in it as a beachhead
      let bd = Infinity;
      for (const l of z.lots) { const d = Math.hypot(l.cx - gang.center.x, l.cz - gang.center.z); if (d < bd) { bd = d; targetLot = l; } }
    }
    if (!targetLot) return;
    z.contestedBy = gang.id;
    if (owner && !owner.isPlayer && CBZ.cityStartGangWar) {
      CBZ.cityStartGangWar(gang, owner, { lot: targetLot, assault: true });
    } else if (!owner) {
      if (z.town != null && !gang.turf.some((l) => Math.hypot(l.cx - targetLot.cx, l.cz - targetLot.cz) < 420)) { z.contestedBy = null; return; }      // (nobody walks to the next town)
      // unopposed land grab — send a small squad to plant the flag
      sendSquad(gang, targetLot, 3 + ((rng() * 2) | 0));
      if (nearPlayer(targetLot.cx, targetLot.cz, 150))
        CBZ.city && CBZ.city.note(gang.name + " is moving into " + z.name + ".", 2);
    }
  }

  // move a few free members onto a lot (claim/hold a neutral beachhead)
  function sendSquad(gang, lot, count) {
    let sent = 0;
    for (const m of gang.members) {
      if (sent >= count) break;
      if (m.dead || m.inCar || m.raidT > 0 || m.companion) continue;
      m.homeGuard = m.homeGuard || m.guard;
      // a lot's centre is the middle of its building: hold it from its street (gangs.js lotFront)
      const q = CBZ.cityGangLotFront ? CBZ.cityGangLotFront(lot, 0.6, 4) : { x: lot.cx, z: lot.cz };
      m.guard = { x: q.x, z: q.z };
      if (m.target && m.target.set) m.target.set(q.x + (rng() - 0.5) * 5, 0, q.z + (rng() - 0.5) * 5);
      m.pause = 0; m.path = null; m.raidT = 20 + rng() * 12; m.raidLot = lot; m.raidGang = null;
      sent++;
    }
    return sent;
  }

  // a neutral lot a gang's squad is sitting on (no rival nearby) joins its turf
  function resolveNeutralGrabs() {
    const gangs = CBZ.cityGangs || [];
    for (const z of zones) {
      if (z.owner) continue;                            // only neutral zones get grabbed
      if (!z.contestedBy) continue;
      const gang = CBZ.cityGangById(z.contestedBy);
      if (!gang || gang.absorbed) { z.contestedBy = null; continue; }
      // need bodies present and no rival contesting
      if (defendersInZone(gang, z) < 2) continue;
      let rivalNear = false;
      for (const other of gangs) {
        if (other === gang || other.absorbed) continue;
        if (defendersInZone(other, z) >= 1) { rivalNear = true; break; }
      }
      if (rivalNear) continue;
      // plant the flag: the nearest unclaimed lot in the zone becomes turf
      let lot = null, bd = Infinity;
      for (const l of z.lots) {
        if (l.building && l.building.gang) continue;     // already someone's
        const d = Math.hypot(l.cx - gang.center.x, l.cz - gang.center.z);
        if (d < bd) { bd = d; lot = l; }
      }
      if (!lot) { z.contestedBy = null; continue; }
      if (gang.isPlayer) { if (CBZ.cityPlayerGangClaimTurf) CBZ.cityPlayerGangClaimTurf(lot.cx, lot.cz); }
      else {
        if (gang.turf.indexOf(lot) < 0) gang.turf.push(lot);
        lot.building = lot.building || {};
        lot.building.gang = gang.id; lot.building.gangColor = gang.color;
        if (gang.center && z.town == null) { let sx = 0, sz = 0; for (const l of gang.turf) { sx += l.cx; sz += l.cz; } gang.center.x = sx / gang.turf.length; gang.center.z = sz / gang.turf.length; }
      }
      z.contestedBy = null;
    }
  }

  // WIPE resolution: if a zone's prior owner has been cleared out of it but an
  // aggressor holds bodies there, hand the owner's in-zone lots to the aggressor.
  function resolveWipes() {
    const gangs = CBZ.cityGangs || [];
    for (const z of zones) {
      if (!z.owner) continue;
      const owner = CBZ.cityGangById(z.owner);
      if (!owner) continue;
      // never silently strip the PLAYER's turf — losing player land must go
      // through an actual raid (gangs.js launchWar + playergang defence).
      if (owner.isPlayer) continue;
      const def = defendersInZone(owner, z);
      if (def > 0) continue;                            // owner still holds the ground
      // owner wiped from the zone — who's standing on it?
      let bestG = null, bestN = 0;
      for (const a of gangs) {
        if (a === owner || a.absorbed) continue;
        if (CBZ.cityAreAllied(a.id, owner.id)) continue;
        const n = defendersInZone(a, z);
        if (n > bestN) { bestN = n; bestG = a; }
      }
      if (bestG && bestN >= 2) {
        const f = flipZoneLots(bestG, owner, z);
        if (f && !bestG.isPlayer) bestG.treasury = (bestG.treasury || 0) + 180 * f;
      }
    }
  }

  // ============================================================
  //  ALLIANCE DRIFT — relations relax toward neutral, then the field ganging
  //  up on the leader pulls leader-vs-others toward war and others toward ally.
  // ============================================================
  // rate-limit on the coordinated "gang up on the front-runner" raid so a
  // runaway leader provokes a VISIBLE alliance-of-convenience strike now and
  // then — not a nonstop siege that turns the whole city into permanent war.
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_GANG_COMMON_ENEMY == null) CBZ.CONFIG.CITY_GANG_COMMON_ENEMY = true;
  let _rallyCool = 0;        // seconds until another coordinated raid may fire

  function driftAlliances(dt) {
    for (const k in rel) {
      const v = rel[k];
      rel[k] = v + (0 - v) * Math.min(1, dt * 0.012);   // slow relax to neutral
    }
    if (_rallyCool > 0) _rallyCool -= dt;
    const ldr = CBZ.cityTakeoverLeader();
    if (!ldr) return;
    const others = (CBZ.cityGangs || []).filter((x) => !x.absorbed && x.id !== ldr.id);
    // the runaway leader makes enemies; the underdogs draw together
    if (ldr.zones >= 3) {
      for (const o of others) nudgeRel(o.id, ldr.id, -dt * 0.02);
      for (let i = 0; i < others.length; i++)
        for (let j = i + 1; j < others.length; j++)
          nudgeRel(others[i].id, others[j].id, dt * 0.012);
    }

    // COMMON ENEMY: when one crew's hold spikes clear of the pack (a "rising
    // rival"), the others stop merely souring on it and actually MOUNT a raid
    // together against the front-runner. Reuses cityStartGangWar (the same
    // engine directExpand uses) — this is wiring existing parts into a readable
    // "everyone unites against whoever's winning" beat. WHY: the macro should
    // visibly produce an alliance-of-convenience against the gang that's running
    // away with the city, not just relations sliding toward war off-screen.
    const rallyOn = !CBZ.CONFIG || CBZ.CONFIG.CITY_GANG_COMMON_ENEMY !== false;
    if (!rallyOn || _rallyCool > 0 || !CBZ.cityStartGangWar) return;
    const leadGang = CBZ.cityGangById && CBZ.cityGangById(ldr.id);
    if (!leadGang || leadGang.isPlayer) return;            // the PLAYER-unify path owns that case
    // is the leader a genuine runaway? hold ≥3 districts AND well ahead of #2.
    const ctrl = CBZ.cityZoneControl();
    let secondBest = 0;
    for (const id in ctrl.byGang) if (id !== ldr.id && ctrl.byGang[id] > secondBest) secondBest = ctrl.byGang[id];
    const ledStr = liveStrength(leadGang);
    const runaway = ldr.zones >= 3 && ldr.zones - secondBest >= 2;
    const dominant = ledStr >= 6;                          // and has bodies to be worth ganging
    if (!runaway || !dominant) return;
    // assemble the posse: every non-player rival that isn't allied WITH the
    // leader and can field a few bodies. Need at least two to call it "uniting".
    const posse = others.filter((o) =>
      o && !o.isPlayer && o.turf.length &&
      !(CBZ.cityAreAllied && CBZ.cityAreAllied(o.id, ldr.id)) &&
      liveStrength(o) >= 3);
    if (posse.length < 2) return;
    // bind the alliance-of-convenience so they don't trip over each other, and
    // point each at a fresh front on the leader's turf.
    _rallyCool = 34 + rng() * 24;
    let launched = 0;
    const targets = leadGang.turf.slice();
    for (let i = 0; i < posse.length && i < 3; i++) {
      const o = posse[i];
      setRel(o.id, ldr.id, Math.min(getRel(o.id, ldr.id), -0.6));   // they DO hate the front-runner
      for (let j = i + 1; j < posse.length; j++) setRel(o.id, posse[j].id, Math.max(getRel(o.id, posse[j].id), 0.45));
      const tgt = targets.length ? targets[(rng() * targets.length) | 0] : null;
      if (tgt) { CBZ.cityStartGangWar(o, leadGang, { lot: tgt, assault: true }); launched++; }
    }
    if (launched && (nearPlayer(leadGang.center.x, leadGang.center.z, 240) ||
        nearPlayer((CBZ.player && CBZ.player.pos && CBZ.player.pos.x) || 0, (CBZ.player && CBZ.player.pos && CBZ.player.pos.z) || 0, 1))) {
      CBZ.city && CBZ.city.note("The other crews are uniting against " + ldr.name + ".", 3.0);
      if (CBZ.cityFlavor) { try { CBZ.cityFlavor("" + ldr.name + " is running away with the city, the others are uniting against them.", "#ff9b6b"); } catch (e) {} }
    } else if (launched && CBZ.cityFeed) {
      try { CBZ.cityFlavor && CBZ.cityFlavor("The crews are uniting against " + ldr.name + ".", "#ff9b6b"); } catch (e) {}
    }
  }

  // "fat treasury" / "cash-poor" thresholds — a gang sitting on real money can
  // afford a war of expansion; a broke gang can't, and would rather make peace
  // and grind the corners. Tunable so a trimmed economy still reads sensibly.
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_GANG_PEACE_FOR_MONEY == null) CBZ.CONFIG.CITY_GANG_PEACE_FOR_MONEY = true;
  const RICH_TREASURY = 2600;   // above this a crew is flush → leans aggressive
  const POOR_TREASURY = 900;    // below this a crew is hurting → leans to peace
  const THIN_CREW = 4;          // at/under this many live bodies a crew is bleeding

  // occasionally make a deliberate diplomatic MOVE (forge/break a pact) so the
  // map of alliances visibly shifts, with a readable note when near the player.
  // The driver is MONEY, not entropy: two broke / bleeding crews deliberately
  // SUE FOR PEACE to "focus on the paper" (a visible, motivated truce), while a
  // crew sitting on a fat treasury bankrolls a WAR on a weaker neighbour to
  // expand. WHY: "gangs fight but make PEACE to chase money" has to read as a
  // decision a hungry crew makes — you should be able to see why it happened.
  function diploMove() {
    const gangs = (CBZ.cityGangs || []).filter((x) => !x.absorbed && !x.isPlayer);
    if (gangs.length < 2) return;
    const peaceOn = !CBZ.CONFIG || CBZ.CONFIG.CITY_GANG_PEACE_FOR_MONEY !== false;
    const a = pick(gangs);
    const others = gangs.filter((x) => x !== a);
    if (!others.length) return;
    const sa = liveStrength(a), ta = a.treasury || 0;

    // a FLUSH crew goes hunting: pick its WEAKEST reachable non-ally neighbour
    // and bankroll a war to take their block. A BROKE / THIN crew instead seeks
    // out a fellow hard-up neighbour to bury the beef and chase money together.
    let b = null, toward, word;
    const aRich = ta >= RICH_TREASURY && sa >= THIN_CREW + 1;
    const aPoor = peaceOn && (ta <= POOR_TREASURY || sa <= THIN_CREW);
    if (aRich) {
      // expand: weakest non-ally neighbour (low strength, near a's centre)
      let bestScore = -Infinity;
      for (const o of others) {
        if (CBZ.cityAreAllied && CBZ.cityAreAllied(a.id, o.id)) continue;
        const d = Math.hypot(o.center.x - a.center.x, o.center.z - a.center.z) || 1;
        const score = (8 - Math.min(8, liveStrength(o))) * 12 - d * 0.05;
        if (score > bestScore) { bestScore = score; b = o; }
      }
      if (b) { toward = -0.6; word = "war"; }
    } else if (aPoor) {
      // sue for peace: the most hard-up neighbour we aren't already tight with
      let bestNeed = -Infinity;
      for (const o of others) {
        if (getRel(a.id, o.id) >= 0.34) continue;          // already allied
        const need = (o.treasury || 0) <= POOR_TREASURY ? 1 : 0;
        const thin = liveStrength(o) <= THIN_CREW ? 1 : 0;
        const score = need + thin + (1 - Math.min(1, (o.treasury || 0) / 4000));
        if (score > bestNeed) { bestNeed = score; b = o; }
      }
      // only actually call the truce if the partner is ALSO hurting (mutual WHY)
      if (b && ((b.treasury || 0) <= POOR_TREASURY || liveStrength(b) <= THIN_CREW)) {
        toward = 0.5; word = "money-truce";
      } else b = null;
    }

    // fall back to the original weak-ally / bully-neutral behaviour when neither
    // money condition fired, so the alliance map still breathes on its own.
    if (!b) {
      b = pick(others);
      const cur = getRel(a.id, b.id);
      const sb = liveStrength(b);
      if (sa + sb < 8 && cur < 0.34) { toward = 0.6; word = "alliance"; }
      else if (cur > -0.34 && rng() < 0.5) { toward = -0.6; word = "war"; }
      else { toward = 0; word = "truce"; }
    }

    setRel(a.id, b.id, toward);
    if (word === "war" && CBZ.cityStartGangWar && rng() < 0.6) {
      // a fresh war comes with an opening raid (a flush crew can fund the push)
      const tgt = b.turf.length ? pick(b.turf) : null;
      if (tgt) CBZ.cityStartGangWar(a, b, { lot: tgt });
    }
    if (nearPlayer(a.center.x, a.center.z, 220) || nearPlayer(b.center.x, b.center.z, 220)) {
      if (word === "money-truce") {
        CBZ.city && CBZ.city.note("" + a.name + " & " + b.name + " called a truce to chase paper.", 2.6);
      } else {
        const icon = word === "alliance" ? "" : word === "war" ? "" : "";
        CBZ.city && CBZ.city.note(icon + " " + a.name + " & " + b.name + ": " + (word === "war" ? "war" : word === "alliance" ? "alliance" : "truce") + ".", 2.4);
      }
    }
  }

  // ============================================================
  //  DEFECTION + OUT-RECRUIT + BUY-OUT economics (NPC↔NPC).
  //  Members defect to a stronger / better-paying neighbour gang. A flush gang
  //  can BUY OUT a weakly-held neutral-ish zone outright. These give the
  //  takeover meta non-violent paths, mirroring the player's options.
  // ============================================================
  function gangPay(gang) {
    // "crew pay" a gang can offer = treasury spread over its members, scaled by
    // how much turf it holds (richer, bigger gangs pay better)
    const n = Math.max(1, liveStrength(gang));
    return (gang.treasury || 0) / n + gang.turf.length * 12 + (gang.isPlayer ? 40 : 0);
  }

  function tryDefection() {
    const gangs = (CBZ.cityGangs || []).filter((x) => !x.absorbed);
    if (gangs.length < 2) return;
    // pick a struggling gang and see if a soldier defects to a richer neighbour
    const weak = gangs.slice().sort((a, b) => liveStrength(a) - liveStrength(b))[0];
    if (!weak || liveStrength(weak) <= 1) return;       // never poach a gang to extinction here
    const myPay = gangPay(weak);
    // find the best-paying NON-ally suitor near the weak gang's centre
    let suitor = null, bestPay = myPay * 1.35;          // needs a clearly better offer
    for (const o of gangs) {
      if (o === weak) continue;
      if (CBZ.cityAreAllied(o.id, weak.id)) continue;   // don't poach allies
      const d = Math.hypot((o.center.x - weak.center.x), (o.center.z - weak.center.z));
      if (d > 220) continue;
      const pay = gangPay(o) - d * 0.05;
      if (pay > bestPay) { bestPay = pay; suitor = o; }
    }
    if (!suitor) return;
    // a soldier (never the boss) flips
    const soldier = weak.members.find((m) => !m.dead && !m.ko && m.rank !== "boss" && !m.companion);
    if (!soldier) return;
    defect(soldier, weak, suitor);
  }

  function defect(ped, from, to) {
    // remove from old crew
    const i = from.members.indexOf(ped); if (i >= 0) from.members.splice(i, 1);
    if (to.isPlayer && CBZ.cityPlayerGangEnlist) {
      CBZ.cityPlayerGangEnlist(ped, ped.rank === "lt" ? "lt" : "soldier");
    } else {
      if (to.members.indexOf(ped) < 0) to.members.push(ped);
      ped.gang = to.id; ped.faction = to.id;
      ped.outfit = to.color;
      ped.homeGuard = to.center ? { x: to.center.x, z: to.center.z } : ped.homeGuard;
      ped.guard = ped.homeGuard; ped.rage = null; ped.raidT = 0; ped.companion = false;
      // recolour the tag if the gangs.js styler is reachable via a label sprite
      if (ped.tag && ped.char && ped.char.group && CBZ.makeLabelSprite) {
        const col = "#" + ("000000" + ((to.color >>> 0).toString(16))).slice(-6);
        const lbl = CBZ.makeLabelSprite((ped.name || "Crew") + (ped.rank === "lt" ? " · Lt." : ""), { color: col });
        lbl.position.y = ped.tag.position.y || (CBZ.charHeadY ? CBZ.charHeadY(ped.char) : 1.97); lbl.scale.copy(ped.tag.scale);
        if (ped.tag.parent) ped.tag.parent.remove(ped.tag);
        ped.char.group.add(lbl); ped.tag = lbl; ped.tag.visible = false; ped.tagColor = col;
      }
    }
    to.treasury = Math.max(0, (to.treasury || 0) - 80);  // signing cost
    if (nearPlayer(from.center.x, from.center.z, 180) || (to.isPlayer))
      CBZ.city && CBZ.city.note("↩ " + (ped.name || "A soldier") + " defected: " + from.name + " → " + to.name + ".", 2.4);
  }
  CBZ.cityGangDefect = defect;

  // NPC BUY-OUT: a rich gang buys a neutral-ish zone with a weak/neutral owner.
  function tryBuyout() {
    const gangs = (CBZ.cityGangs || []).filter((x) => !x.absorbed && !x.isPlayer);
    const rich = gangs.slice().sort((a, b) => (b.treasury || 0) - (a.treasury || 0))[0];
    if (!rich || (rich.treasury || 0) < 1400) return;
    // a weakly-held enemy/neutral zone within reach
    let target = null, bestStr = 0.62;
    for (const z of zones) {
      if (z.owner === rich.id) continue;
      if (z.owner && CBZ.cityAreAllied(rich.id, z.owner)) continue;
      if (z.strength >= bestStr) continue;
      const d = Math.hypot(z.cx - rich.center.x, z.cz - rich.center.z);
      if (d > 260) continue;
      target = z; bestStr = z.strength;
    }
    if (!target) return;
    const owner = target.owner ? CBZ.cityGangById(target.owner) : null;
    if (owner && owner.isPlayer) return;                // can't buy the player's land out from under them
    const cost = 1200 + target.heldStr * 300;
    if ((rich.treasury || 0) < cost) return;
    rich.treasury -= cost;
    if (owner) { owner.treasury = (owner.treasury || 0) + cost * 0.5; flipZoneLots(rich, owner, target); }
    else {
      // neutral — annex its unclaimed lots
      for (const l of target.lots) {
        if (l.building && l.building.gang) continue;
        if (rich.turf.indexOf(l) < 0) rich.turf.push(l);
        l.building = l.building || {}; l.building.gang = rich.id; l.building.gangColor = rich.color;
      }
    }
    if (nearPlayer(target.cx, target.cz, 200))
      CBZ.city && CBZ.city.note("" + rich.name + " bought out " + target.name + ".", 2.4);
  }

  // ============================================================
  //  PLAYER takeover helpers (called from playergang.js / interact)
  // ============================================================
  // BUY OUT the zone the player is standing in (if weakly held by a rival/neutral)
  CBZ.cityPlayerBuyZone = function () {
    const P = CBZ.player; if (!P) return false;
    const z = CBZ.cityZoneAt(P.pos.x, P.pos.z);
    if (!z) { CBZ.city && CBZ.city.note("No district at your location.", 1.6, { from: "Maps", app: "system" }); return false; }
    if (z.owner === "player") { CBZ.city && CBZ.city.note(z.name + " already flies our colors, boss.", 1.8, { from: "Crew" }); return false; }
    if (z.owner && CBZ.cityGangById(z.owner) && CBZ.cityGangById(z.owner).isPlayer) return false;
    if (z.strength > 0.7) { CBZ.city && CBZ.city.note(z.name + " is too strongly held to buy, take it by force.", 2.4); return false; }
    const owner = z.owner ? CBZ.cityGangById(z.owner) : null;
    const cost = 1500 + z.heldStr * 400;
    if (!CBZ.cityPlayerGangExists || !CBZ.cityPlayerGangExists()) return false;
    if ((g.cash || 0) < cost) { CBZ.city && CBZ.city.note("We'd need $" + cost + " on hand to buy out " + z.name + ".", 2.4, { from: "Crew" }); return false; }
    g.cash -= cost; if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    const pg = CBZ.cityGangById("player");
    if (owner) { owner.treasury = (owner.treasury || 0) + cost * 0.4; if (pg) flipZoneLots(pg, owner, z); }
    else if (CBZ.cityPlayerGangClaimTurf) {
      let lot = null, bd = Infinity;
      for (const l of z.lots) { const d = Math.hypot(l.cx - P.pos.x, l.cz - P.pos.z); if (d < bd) { bd = d; lot = l; } }
      if (lot) CBZ.cityPlayerGangClaimTurf(lot.cx, lot.cz);
    }
    CBZ.city && CBZ.city.big("BOUGHT " + z.name);
    CBZ.city && CBZ.city.addRespect(10);
    recomputeZones(false);
    return true;
  };

  // SWITCH the player's gang allegiance: ally with / declare war on a rival
  CBZ.cityPlayerSetRelation = function (gangId, status) {
    if (!CBZ.cityPlayerGangExists || !CBZ.cityPlayerGangExists()) return false;
    CBZ.citySetRelation("player", gangId, status);
    const nm = gangName(gangId) || "them";
    CBZ.city && CBZ.city.note(status === "ally" ? "Allied with " + nm + "." : status === "war" ? "At war with " + nm + "." : "Neutral with " + nm + ".", 2.4);
    return true;
  };

  // DEFECT / switch the player to a rival gang (joins as a member). Writes the
  // CANONICAL membership fields playergang.js's patch-in flow owns
  // (g.cityMembership + g.playerGangId) — the old g.playerGangAffiliation
  // orphan (written here, read nowhere that mattered) is gone. Never fires
  // while you run your own founded crew.
  CBZ.cityPlayerDefectTo = function (gangId) {
    const rec = CBZ.cityGangById(gangId);
    if (!rec || rec.isPlayer || rec.absorbed) return false;
    if (CBZ.cityPlayerGangExists && CBZ.cityPlayerGangExists()) {
      CBZ.city && CBZ.city.note("You run your own crew, you don't defect, you conquer.", 2.4);
      return false;
    }
    const prev = g.cityMembership && g.cityMembership.gangId;
    if (prev === gangId) return false;                 // already ride with them
    // leaving the old crew sours them (same consequence as cityLeaveGang)
    if (prev && CBZ.cityGangSetPlayerFriendly) CBZ.cityGangSetPlayerFriendly(prev, false);
    if (prev && CBZ.cityGangProvoke) CBZ.cityGangProvoke(prev, 0.7);
    if (CBZ.cityJoinGang) {
      CBZ.cityJoinGang(rec, "defect");                 // canonical patch-in (membership, waypoints, friendly flag)
    } else {
      g.cityMembership = { gangId: gangId, rank: "prospect", standing: 0, bodies: 0, contrib: 0, loyalty: 0.6, how: "defect" };
      g.playerGangId = gangId;
      if (CBZ.cityGangSetPlayerFriendly) CBZ.cityGangSetPlayerFriendly(gangId, true);
      CBZ.city && CBZ.city.big("↩ JOINED " + rec.name);
      CBZ.city && CBZ.city.note("You ride with the " + rec.name + " now.", 2.6);
    }
    CBZ.citySetRelation("player", gangId, "ally");
    return true;
  };

  // ============================================================
  //  PERSISTENCE (rides gangs.js's GANG_PERSIST flag) — the relations graph +
  //  the win latch, stamped under led.turfrel with the same worldstate.js
  //  commit/collect wrap idiom as the sibling blobs (cwar / war / mil /
  //  gangwar). Zones themselves are DERIVED from turf lots, so ownership
  //  needs no blob of its own — gangs.js's gangwar blob restores the turf
  //  and the next recompute re-derives the zone map from it.
  // ============================================================
  let _relWrapsDone = false, _relHydrated = null, _relBlob = null, _relNeedApply = false;

  function serializeRel() {
    const R = {};
    for (const k in rel) R[k] = Math.round(rel[k] * 1000) / 1000;
    return { v: 1, seed: CBZ.WORLD_SEED >>> 0, rel: R, won: !!won };
  }
  function stampRel() {
    if (!persistOn()) return;
    const led = g.cityWorld;
    if (!led || typeof led !== "object") return;
    if (_relNeedApply) return;                 // never clobber a not-yet-applied save
    if (!zonesBuilt || g.mode !== "city") return;
    led.turfrel = serializeRel();
    _relBlob = led.turfrel;
  }
  function ensureRelSaveWraps() {
    if (_relWrapsDone) return;
    const commit = CBZ.cityWorldCommit;
    if (typeof commit !== "function") return;  // worldstate.js not up yet — retry next tick
    _relWrapsDone = true;
    if (!commit._turfWrap) {
      const w = function () { stampRel(); return commit.apply(this, arguments); };
      w._turfWrap = true; CBZ.cityWorldCommit = w;
    }
    if (CBZ.cityWorldCollect && !CBZ.cityWorldCollect._turfWrap) {
      const col = CBZ.cityWorldCollect;
      const wc = function () { stampRel(); return col.apply(this, arguments); };
      wc._turfWrap = true; CBZ.cityWorldCollect = wc;
    }
  }
  function hydrateRelLedger() {
    const led = g.cityWorld;
    if (!led || led === _relHydrated) return;
    _relHydrated = led;
    if (!persistOn()) return;
    const b = led.turfrel;
    if (b && b.v === 1) { _relBlob = b; _relNeedApply = true; }
    else _relBlob = null;                      // fresh/wiped ledger → seeded graph
  }
  // called right after every zone build + seedAlliances: overwrite the seeded
  // graph with the SAVED one (same world only) and restore the win latch.
  function applyRelBlob() {
    _relNeedApply = false;
    const b = _relBlob;
    if (!persistOn() || !b || b.v !== 1 || (b.seed >>> 0) !== (CBZ.WORLD_SEED >>> 0)) return;
    for (const k in rel) delete rel[k];
    for (const k in (b.rel || {})) rel[k] = clamp(+b.rel[k] || 0, -1, 1);
    won = !!b.won;
    flipMuteT = Math.max(flipMuteT, 3);        // the restored board isn't news
  }

  // ============================================================
  //  RESET (mode.js / careers reset path) — clear meta state for a fresh run
  // ============================================================
  CBZ.cityTurfReset = function () {
    zones = []; zonesBuilt = false; won = false; startPop = 0;
    for (const k in rel) delete rel[k];
    _rallyCool = 0;
    flipMuteT = 0;
  };

  // ============================================================
  //  THE DIRECTOR LOOP — time-sliced. One subsystem per few seconds so phones
  //  never feel a hitch. Order 34.6 sits between gangs.js (34.5) and the
  //  player-gang driver (34.7) so it reads fresh gang state each frame.
  // ============================================================
  let buildT = 0;            // retry building zones until the city exists
  let recomputeT = 0;        // ownership recompute cadence
  let directorT = 0;         // AI expansion decisions
  let diploT = 0;            // alliance moves
  let econT = 0;             // defection / buyout cadence
  let slice = 0;             // round-robin so only one heavy job runs per tick

  CBZ.onUpdate(34.6, function (dt) {
    if (g.mode !== "city") return;

    // persistence plumbing (rides GANG_PERSIST): install the ledger stamp
    // wraps once; adopt a changed ledger reference.
    ensureRelSaveWraps();
    hydrateRelLedger();

    // (re)build zones once the city + gangs are spawned
    if (!zonesBuilt) {
      buildT -= dt;
      if (buildT <= 0) {
        buildT = 0.5;
        if (CBZ.cityGangs && CBZ.cityGangs.length) {
          buildZones();
          if (zonesBuilt) {
            seedAlliances();
            applyRelBlob();                    // saved relations/win latch beat the seeded graph
            startPop = liveHeadcount();
          }
        }
      }
      return;
    }
    if (_relNeedApply) applyRelBlob();   // ledger adopted mid-run (MP adopt) with zones already built
    if (flipMuteT > 0) flipMuteT -= dt;   // the restore mute window

    // --- ownership recompute (cheap-ish; every ~1.2s) ---
    recomputeT -= dt;
    if (recomputeT <= 0) {
      recomputeT = 1.2;
      recomputeZones(false);
      checkWin();
    }

    // --- round-robin the heavier directors so only ONE fires per tick ---
    directorT -= dt; diploT -= dt; econT -= dt;
    slice = (slice + 1) % 3;
    if (slice === 0 && directorT <= 0) {
      directorT = 6 + rng() * 4;
      // one aggressive gang makes a takeover move this tick
      const live = (CBZ.cityGangs || []).filter((x) => !x.isPlayer && !x.absorbed && x.turf.length && liveStrength(x) >= 3);
      if (live.length) {
        // bias to the gang that can afford to push — treasury + war intensity,
        // weighted by its ARCHETYPE expand drive (gangs.js expandW: a cartel is
        // land-hungry, a syndicate sits tight) so the takeover map reflects type.
        const drive = (x) => ((x.treasury || 0) + (x.warIntensity || 0) * 300) * (x.expandW || 1);
        live.sort((a, b) => drive(b) - drive(a));
        directExpand(live[0]);
      }
      resolveNeutralGrabs();
      resolveWipes();
    } else if (slice === 1 && diploT <= 0) {
      diploT = 14 + rng() * 10;
      driftAlliances(diploT);   // catch-up drift since last diplo tick
      if (rng() < 0.7) diploMove();
    } else if (slice === 2 && econT <= 0) {
      econT = 10 + rng() * 6;
      if (rng() < 0.6) tryDefection();
      if (rng() < 0.4) tryBuyout();
      resolveNeutralGrabs();
    }

    // continuous slow alliance drift (very cheap)
    driftAlliances(dt);

  });
})();
