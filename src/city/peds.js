/* ============================================================
   city/peds.js — the city's people, driven by ONE personality
   spectrum: `aggr` ∈ [0,1], from meek (flees everything) to violent
   (full agency — mugs, brawls, carjacks, fights cops, snatches a downed
   cop's gun, and racks up its OWN wanted level so police hunt it too).

   The same brain runs civilians, shop vendors AND gang members (gangs.js
   spawns them as peds with a high aggr + a turf guard point). Behaviour
   switches at the CITY.aggro band edges:

     aggr < flee   → flees crime, never throws a punch, calls the cops
     < bold        → stands its ground / films, fights only if attacked
     < crook       → starts petty crime (mug, shove), grabs dropped guns
     < violent     → brawler: attacks the weak, joins fights, carjacks
     ≥ violent     → rampage: attacks cops, steals cop guns, self-wanted

   Routines: peds pick destinations (shop doors, benches, corners, home),
   route through intersections to cross, idle/chat in pairs, and duck into
   buildings. LOD + AI time-slicing keep the crowd cheap.

   THE CITY KEEPS DIFFERENT HOURS: the street's CAST turns over with the
   sun (CBZ.nightAmount — the one canonical clock the neon/windows already
   ride). Off-screen civilians get re-dealt at the margins after each
   dusk/dawn flip: tourists go in at night, dealers/crooks come out in the
   projects, the core dresses up for the velvet rope, and the homeless
   gather at their camp fires. Count never changes — only WHO is out.
============================================================ */
(function () {
  "use strict";
  // job -> [colour, headwear.js kind] for peds cast into a hatted job
  const HAT_BY_JOB = [
    [/construction/i, 0xe8c020, "hardhat"],
    [/sheriff|deputy/i, 0x8a7752, "campaign:sheriff"],
    [/soldier/i, 0x44503a, "milcap"],
    [/pilot|first officer|aviator/i, 0x151c2e, "peaked:captain"],
  ];
  const CBZ = window.CBZ;
  if (!CBZ || !window.THREE) return;
  const THREE = window.THREE;
  const { makeCharacter, animChar } = CBZ;
  const g = CBZ.game;
  const A0 = () => (CBZ.CITY && CBZ.CITY.aggro) || {};
  const tmp = new THREE.Vector3();
  /* THE STREET THESE PEOPLE WALK. Gang City's arena, or on the islands the
     island in force presented as a town with its buildings as lots
     (world/island_people.js CBZ.islandPeople.arena(): doors, homes,
     workplaces, districts). Everything in this file that asks "where" asks
     here; outside the islands it is exactly the city's arena. */
  function pedArena() {
    if (g.mode === "archipelago") return (CBZ.islandPeople && CBZ.islandPeople.arena) ? CBZ.islandPeople.arena() : null;
    return (CBZ.city && CBZ.city.arena) || null;
  }
  CBZ.cityPedArena = pedArena;
  // the worlds this crowd lives in: Gang City and the islands (CBZ.economyMode)
  function econ() { return !!(CBZ.economyMode && CBZ.economyMode()); }
  // WALL-STEER scratch: cityNav.contextSteer writes the chosen unit dir here
  // (move() asks it for the WALL half only; neighbours go through CBZ.moves).
  const _ctxOut = { x: 0, z: 0 };
  const _doorNear = [];               // bodyDoors.near scratch (a controlled body at a door walks straight)
  // One spatial index for the rich city-ped rigs. Context steering used to
  // rescan the full ped list for every active mover; that becomes quadratic as
  // the city cast grows. Rebuild once per frame, then inspect only local cells.
  // The nearest-N insertion below is also smarter than the old first-N-in-array
  // cap: steering always reacts to the closest bodies, independent of spawn
  // order.
  //
  // PED_SCAN_GRID widens that one index into the crowd's SCAN INDEX, because a
  // dozen other bounded-radius questions ("who is inside the muzzle cone", "who
  // is raging at my brother", "is an armed ganger near me", "which body at my
  // feet still has loot") were each answering themselves by walking all ~560
  // bodies. Two shapes replace those walks:
  //   • THE GRID now holds EVERY body. A corpse, a passenger and a body
  //     mid-doorway are all legitimate answers to "who is within 11m of the
  //     muzzle", and the old membership filter would have silently dropped
  //     them — so membership is unconditional and each CONSUMER re-applies its
  //     own predicate. Steering keeps the old filter locally (see gatherNbrs),
  //     which is why its neighbour set is unchanged.
  //   • CANDIDATE LISTS — tiny supersets refreshed in the SAME pass (peds that
  //     hold a rage, peds wearing a set's colours) or kept by event (corpses
  //     that still carry loot, bodies frozen at gunpoint). A list is only ever
  //     a superset: the caller still runs its full old predicate, so the answer
  //     is the one the whole-crowd scan would have produced.
  // Everything is behind ONE flag; OFF restores the original linear scans.
  let _pedGrid = null;
  const _pedGridList = [];
  const CELL = 4;                  // grid cell size in metres — makeGrid(CELL)
  // Bodies that MOVED between this frame's rebuild and a mid-loop query. A ped
  // walks well under 0.3m per frame (and at most ~3 frames' worth in one
  // compensated PED_BRAIN_STAGGER tick), so 2m is several times the worst case
  // — it is what makes a cell query a guaranteed SUPERSET of the radius query.
  const SCAN_MARGIN = 2;
  // Candidate supersets, refreshed in cityPeds ORDER so a first-match-wins scan
  // over one of them lands on exactly the body the old whole-crowd scan did.
  const _rageList = [];            // .rage truthy as of this frame's rebuild
  const _gangList = [];            // .kind === "gang" as of this frame's rebuild
  const _corpseList = [];          // rolled deadLoot, kept by event (see _corpseAdd)
  const _coverList = [];           // ._covered — bodies held in a gunpoint pose
  const _scanBuf = [];             // nearestActor candidate scratch (reused, never re-alloc'd)
  const _gpBuf = [];               // gunpointSweep candidate scratch (separate: the sweep
                                   // bolts bodies, which re-enters other scans)
  let _scanOn = false;             // PED_SCAN_GRID, latched once per frame
  const _audit = {
    gridRoutedCalls: 0, listRoutedCalls: 0, linearFallbackCalls: 0,
    candidatesVisited: 0, linearVisited: 0,
  };
  const NBR_CAP = 12;
  const _nbrD2 = new Float32Array(NBR_CAP);
  const _nbrO = new Array(NBR_CAP).fill(null);   // nearest live on-foot bodies, for CBZ.moves avoidance
  // Flat Int32Array spatial hash with touched-bucket clearing (replaces Map-based
  // makeGrid rebuild churn in rebuildPedGrid / _collect / gatherNbrs).
  const PG_TBL = 1 << 13, PG_MASK = PG_TBL - 1, PG_INV = 1 / CELL;
  const _pgHead = new Int32Array(PG_TBL).fill(-1);
  const _pgUsed = new Int32Array(PG_TBL);
  const _pgBStamp = new Int32Array(PG_TBL);
  let _pgUsedN = 0, _pgQid = 1;
  let _pgNext = new Int32Array(256);
  function _pedVec(p) { return p.pos; }
  // what a person's frame hands on, one of each (nobody they are handed to keeps them)
  const _seeO = { minDistance: 0, maxDistance: 1e9, y: 0, occlusion: true }, _hdO = { weapon: null }, _ndO = { ped: null, y: 0 };
  const FILM1 = { both: false }, FILM2 = { both: true };
  function seeOpts(p, occ) { _seeO.y = (p.pos.y || 0) + 1.05; _seeO.occlusion = occ; return _seeO; }
  function rebuildPedGrid() {
    if (!_pedGrid && CBZ.makeGrid) _pedGrid = true;
    // No spatialgrid.js → no index → every consumer must stay on its linear
    // path. Latched once per frame so a mid-frame flag flip can never leave
    // half the crowd reading an index the other half didn't build.
    _scanOn = !!_pedGrid && !!(CBZ.CONFIG && CBZ.CONFIG.PED_SCAN_GRID);
    if (!_pedGrid) return;
    for (let i = 0; i < _pgUsedN; i++) _pgHead[_pgUsed[i]] = -1;
    _pgUsedN = 0;
    let gn = 0;                    // (the lists are written over, not emptied: an emptied array drops its store and grows it again, every frame)
    const peds = CBZ.cityPeds;
    const pLen = peds.length;
    if (_pgNext.length < pLen) _pgNext = new Int32Array(Math.max(pLen + 128, _pgNext.length * 2));
    if (!_scanOn) {
      for (let i = 0; i < pLen; i++) {
        const p = peds[i];
        if (!p || p.dead || p.inCar || p._parked || p._dormant || p.enterT > 0 || !p.pos) continue;
        const idx = gn++;
        _pedGridList[idx] = p;
        const cx = Math.floor(p.pos.x * PG_INV) | 0;
        const cz = Math.floor(p.pos.z * PG_INV) | 0;
        const k = ((Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) >>> 0) & PG_MASK;
        const prev = _pgHead[k];
        if (prev < 0) _pgUsed[_pgUsedN++] = k;
        _pgNext[idx] = prev;
        _pgHead[k] = idx;
      }
      if (_pedGridList.length !== gn) _pedGridList.length = gn;
      return;
    }
    let rn = 0, bn = 0;
    for (let i = 0; i < pLen; i++) {
      const p = peds[i];
      if (!p || p._parked || p._dormant || !p.pos) continue;
      p._gi = i;                     // cityPeds order — the tie-break a linear scan got for free
      const idx = gn++;
      _pedGridList[idx] = p;         // EVERY body: consumers filter, the index does not
      if (p.rage) _rageList[rn++] = p;
      if (p.kind === "gang") _gangList[bn++] = p;
      const cx = Math.floor(p.pos.x * PG_INV) | 0;
      const cz = Math.floor(p.pos.z * PG_INV) | 0;
      const k = ((Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) >>> 0) & PG_MASK;
      const prev = _pgHead[k];
      if (prev < 0) _pgUsed[_pgUsedN++] = k;
      _pgNext[idx] = prev;
      _pgHead[k] = idx;
    }
    if (_pedGridList.length !== gn) _pedGridList.length = gn;
    if (_rageList.length !== rn) _rageList.length = rn;
    if (_gangList.length !== bn) _gangList.length = bn;
  }
  // How many cells each side cover a radius query. A cell spans [CELL*g,
  // CELL*g+CELL), so visiting g-C..g+C guarantees CELL*C metres of coverage in
  // every direction from ANY point inside the centre cell — hence the ceil.
  function _cellR(radius, margin) { return Math.ceil((radius + margin) / CELL); }
  // Fill `buf` with every body whose cell can hold a hit for a `radius` query at
  // (x,z), IN cityPeds ORDER. The order is not cosmetic: several of these scans
  // are first-match-wins, and the ones that can bolt a body feed the shared
  // PANIC field and the seeded rng inside fleeFrom — visiting bodies in bucket
  // order instead of roster order would change that stream, and determinism is
  // doctrine. Candidate counts are single digits to low tens, so the insertion
  // is cheaper than any allocation-bearing sort. Returns false when there is no
  // index (caller falls back to its linear scan).
  // Written over, never emptied: HOW MANY THERE ARE IS buf.n (what lies past it
  // is left from an earlier, longer answer).
  function _collect(buf, x, z, radius, margin) {
    let n = buf.n = 0;
    if (!_pedGrid) return false;
    const C = _cellR(radius, margin);
    const gx = Math.floor(x * PG_INV) | 0, gz = Math.floor(z * PG_INV) | 0;
    let qid = (_pgQid = (_pgQid + 1) | 0);
    if (qid === 0) { _pgBStamp.fill(0); qid = _pgQid = 1; }
    for (let cx = gx - C; cx <= gx + C; cx++) for (let cz = gz - C; cz <= gz + C; cz++) {
      const k = ((Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) >>> 0) & PG_MASK;
      if (_pgBStamp[k] === qid) continue;
      _pgBStamp[k] = qid;
      let idx = _pgHead[k];
      while (idx >= 0) {
        const p = _pedGridList[idx];
        idx = _pgNext[idx];
        let at = n++;
        while (at > 0 && buf[at - 1]._gi > p._gi) { buf[at] = buf[at - 1]; at--; }
        buf[at] = p;
      }
    }
    buf.n = n;
    _audit.candidatesVisited += n;
    return true;
  }
  // ---- the lootable-corpse list ----------------------------------------------
  // A body only becomes lootable in rollDeadLoot and only stops being lootable
  // by being looted, culled or recycled — four events, versus the whole crowd
  // being re-walked every frame (and once more per body in a pile, which is why
  // a massacre used to cost peds×corpses). The list is a SUPERSET: the query
  // re-runs the original predicate, so a body culled by another module (gangs.js
  // reaps its own) is still skipped exactly as before.
  function _corpseAdd(ped) {
    if (!ped || ped._inCorpseList) return;
    ped._inCorpseList = true;
    _corpseList.push(ped);
  }
  function _corpseDrop(ped) {
    if (!ped || !ped._inCorpseList) return;
    ped._inCorpseList = false;
    const i = _corpseList.indexOf(ped);
    if (i >= 0) _corpseList.splice(i, 1);
  }
  function _corpseClear() {
    for (let i = 0; i < _corpseList.length; i++) _corpseList[i]._inCorpseList = false;
    _corpseList.length = 0;
  }
  // ---- the gunpoint-pose list ------------------------------------------------
  // Only gunpointSweep raises _covered, and a raised body has to be RELAXED
  // every frame it isn't being aimed at — including the frames it has walked out
  // of the cells the sweep looks at, and every frame the player is holding no
  // gun at all. Both used to be a whole-crowd walk; both are this list.
  function _coverAdd(ped) {
    if (ped._inCoverList) return;
    ped._inCoverList = true;
    _coverList.push(ped);
  }
  function _coverDrop(ped) {
    if (!ped || !ped._inCoverList) return;
    ped._inCoverList = false;
    const i = _coverList.indexOf(ped);
    if (i >= 0) _coverList.splice(i, 1);
  }
  // Live counters for the orchestrator's probe. CUMULATIVE since load; pass
  // true to zero the call counters (the population fields are always current).
  CBZ.pedScanAudit = function (reset) {
    const out = {
      on: !!_scanOn,
      flag: !!(CBZ.CONFIG && CBZ.CONFIG.PED_SCAN_GRID),
      gridRoutedCalls: _audit.gridRoutedCalls,
      listRoutedCalls: _audit.listRoutedCalls,
      linearFallbackCalls: _audit.linearFallbackCalls,
      candidatesVisited: _audit.candidatesVisited,
      linearVisited: _audit.linearVisited,
      lootableCorpses: _corpseList.length,
      coveredPeds: _coverList.length,
      ragingPeds: _rageList.length,
      gangPeds: _gangList.length,
      indexedPeds: _pedGridList.length,
      population: CBZ.cityPeds ? CBZ.cityPeds.length : 0,
    };
    if (reset) {
      _audit.gridRoutedCalls = 0; _audit.listRoutedCalls = 0; _audit.linearFallbackCalls = 0;
      _audit.candidatesVisited = 0; _audit.linearVisited = 0;
    }
    return out;
  };
  // fleeFrom runs on a STATE TRANSITION (not the per-frame hot loop), so it may
  // build its short ped.path array there — cityNav.routeTo writes into the caller
  // array we hand it (ped owns ped.path; move() shifts it as the ped advances).

  const PED_R = 0.5, ANIM_D2 = 58 * 58, TAG_D2 = 26 * 26, FAR_D2 = 110 * 110;
  // collide() feet clearance: the player's (physics.js). A riser or a kerb box
  // under 0.42 m is stood on (walkGroundAt), never pushed back from, and a
  // stair's soffit band under a climber is never a wall across his flight.
  const PED_FOOT = 0.42;
  // Full-rig render distance. The instanced ambient crowd covers everything past
  // this, so drawing 16-mesh rigs out to 150u was pure waste — tightened to 95u.
  // Adaptive quality (core/quality.js -> CBZ.pedLOD) scales it down further on
  // weak GPUs. SHADOW_D2: rigs past ~42u stop casting shadows (a rig 50u away is
  // a few px tall — its shadow is invisible, but it doubled its cost in the
  // shadow pass). Toggled only on threshold crossings, so it's ~free per frame.
  let VIS_D2 = 95 * 95, SHADOW_D2 = 42 * 42;
  const CORPSE_VIS_D2 = 200 * 200;
  const LOD_IN2 = CBZ.isMobileDevice ? 13 * 13 : 26 * 26, LOD_OUT2 = CBZ.isMobileDevice ? 16 * 16 : 30 * 30;
  const MOB_LOD_OUT2 = 6 * 6;
  /* A BODY IS DRAWN FOR AS LONG AS HE CAN BE MADE OUT: until he is three points tall (three and a half on a phone: 170 m), four
     hundred metres at the most (a phone and a tablet: three). It was six points: a phone let go of him at ninety-eight metres, and whoever walked or drove up
     a street saw its people dissolve into it one after another. In ten-metre steps, so a running lens does not move the band about. */
  let VIS_LOW = 95; const SEE_MOST = CBZ.isMobileDevice ? 300 : 400;
  function glassOn() { return CBZ.camera.fov < 45 || !!(CBZ.fpsScoped && CBZ.fpsScoped()) || !!(CBZ.hmBinoculars && CBZ.hmBinoculars.active && CBZ.hmBinoculars.active()); }
  function seeFar() {
    let v = VIS_LOW; const cam = CBZ.camera;
    if (cam && cam.fov > 0) {
      const three = 1.75 * (window.innerHeight || 800) / (2 * Math.tan(cam.fov * Math.PI / 360)) / (CBZ.deviceClass === "phone" ? 3.5 : 3);
      v = Math.max(v, Math.round((glassOn() ? SEE_MOST : Math.min(three, SEE_MOST)) / 10) * 10);
    }
    if (v * v !== VIS_D2) VIS_D2 = v * v;
  }
  CBZ.pedVis = function () { seeFar(); return Math.sqrt(VIS_D2); };
  // core/quality.js publishes a tier LOD here; re-derive the squared cutoffs.
  CBZ.refreshPedLOD = function () {
    const lod = CBZ.pedLOD;
    if (!lod) return;
    if (lod.vis != null) { VIS_LOW = lod.vis; seeFar(); }
    if (lod.shadow != null) SHADOW_D2 = lod.shadow * lod.shadow;
  };
  /* THE DRAWN BAND, for every file that mints or removes a body. A rig is
     drawn inside `vis`; one hidden by distance comes back inside `preVis`
     (off screen at once, on screen by CBZ.rigFadeIn); one being drawn is let
     go past `hide`, but held while you watch it out to `held`. So a body
     minted past `preVis` cannot be seen appearing, and one removed past
     `held` cannot be seen going, whatever the camera looks at. `post` is the
     radius a place's people (a shop's clerk, a front desk, a teller) are put
     at their stations from: a margin past the band, so by the time you can
     see the counter the clerk has always been behind it. Read it live: the
     quality tier moves the band (45 m on a phone, 115 m at the top tier).
     `far` (Frontier; else 0): how far the few people of open country are
     drawn, whole, so nobody is minted nearer in plain view. */
  const BAND = { vis: 0, preVis: 0, hide: 0, held: 0, post: 0, far: 0 };      // (one answer, read at once: nobody keeps it)
  CBZ.pedDrawBand = function () {
    const vis = Math.sqrt(VIS_D2), preVis = vis + 8, hide = preVis + 18, far = farR();
    BAND.vis = vis; BAND.preVis = preVis; BAND.hide = hide; BAND.far = far;
    BAND.held = Math.max(hide * 1.342, 200, far + 6); BAND.post = Math.max(vis + 60, far && far + 10 + ringV());
    return BAND;
  };
  /* THE RING IS AS WIDE AS ONE CROSSES IT. Nobody is posted before your eyes, and a post is looked at every 0.6 s: between the last man
     one sees and the edge where he may be put there were six metres, so whoever drove up at fifteen metres a second was through it between
     two looks, and the town before him stayed without its people until he turned round. On foot it is as it was. */
  function ringV() { const P = CBZ.player, c = P && P.driving && P._vehicle; return c ? Math.min(40, Math.abs(c.v || 0) * 1.1) : 0; }
  /* WHO STANDS DOWN THE STREET. A town in Frontier has thirty people and no crowd, and in Gang City some are put somewhere to
     stand there (flowers before a gate, a man at a door: p._stands): these few are drawn, whole, until they are three and a half
     points tall, or the haze has them. */
  let _stR = 0, _stT = -1e9, _cutX = 1e9, _cutZ = 1e9, _cutT = 0;
  function standR() {
    const t = CBZ.now || 0; if (_stR && Math.abs(t - _stT) < 500) return _stR; _stT = t;
    const V = CBZ.sight && CBZ.sight(); return (_stR = Math.max(Math.sqrt(VIS_D2) + 8, Math.min(300, V ? V.far * 0.94 : 300, CBZ.sightTo ? CBZ.sightTo(1.75, 3.5) : 150)));
  }
  function farR() { return CBZ.FRONTIER ? standR() : 0; }
  // flip castShadow across a rig's meshes — only called when a ped crosses the
  // shadow distance threshold (a handful per second), never every frame.
  function setRigShadow(ch, on) {
    const g = ch && ch.group; if (!g) return;
    g.traverse(function (o) { if (o.isMesh) o.castShadow = on; });
  }
  let frame = 0;

  // ---- MODULE-OWNED CONFIG DEFAULTS (self-defaulted so a missing flag never
  //      throws; we own peds.js, so we don't touch config.js). ----
  // SPAWN-DISTRIBUTION (spawn-distribution-tuning): a thicker homeless population
  // makes "dangerous nights" land — 8 was thin for a city this size. Still carved
  // OUT of the ped budget (nVagrant is capped at peds/4 and the total stays flat),
  // so this redistributes WHO is out, it does NOT add bodies.
  if (CBZ.CITY) CBZ.CITY.vagrants = Math.max(CBZ.CITY.vagrants || 0, 14);
  // PLACE-SPAWN routing (SPAWN-1): emerge peds from real places (apartment doors,
  // store counters/queues) instead of random sidewalk when spawnplaces.js is loaded.
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_PLACE_SPAWN == null) CBZ.CONFIG.CITY_PLACE_SPAWN = true;
  // SPAWN-FROM-DOORS bias (H5): a fraction of fresh civvies appear just outside
  // their home/work door reading as "just left home / arriving for work".
  if (CBZ.spawnFromDoors == null) CBZ.spawnFromDoors = true;
  // HOBO NIGHT JUMPSCARE (hobo-night-jumpscare): owner-toggleable fright loop.
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_HOBO_SCARE == null) CBZ.CONFIG.CITY_HOBO_SCARE = true;
  // PED_SCAN_GRID: route the crowd's bounded-radius questions through the
  // per-frame ped index + the small candidate lists above instead of walking all
  // ~560 bodies per question (see the SCAN INDEX block at the top of the file).
  // OFF restores every original linear scan verbatim.
  if (CBZ.CONFIG && CBZ.CONFIG.PED_SCAN_GRID == null) CBZ.CONFIG.PED_SCAN_GRID = true;

  // ============================================================
  //  FINITE, NON-REGENERATING POPULATION (the "headcount").
  //  The city starts with a fixed living total and only ever goes DOWN as people
  //  die — there is no respawning. Both death paths (cityKillPed here for named
  //  rigs, city/streetlife.js for its GPU-crowd rows) decrement the same
  //  `_alive` counter, and the street's target density is derived FROM the
  //  remaining living count (streetlife.js reads CBZ.cityPopulation()), so the
  //  streets visibly THIN after a massacre instead of magically refilling.
  //  Total is initialized lazily on first city spawn from the configured ped +
  //  crowd counts (a few hundred), so it tracks however busy the city is built.
  // ============================================================
  let _popTotal = 0, _popDead = 0, _popInit = false;
  function _ensurePop() {
    if (_popInit) return;
    _popInit = true;
    const named = (CBZ.CITY && CBZ.CITY.peds) || 160;
    const crowd = (CBZ.CITY && CBZ.CITY.crowd != null) ? CBZ.CITY.crowd : 700;
    // a believable city headcount: the named rigs + the ambient mass + a little
    // unseen slack (people indoors / off-screen) so it reads as a population, not
    // exactly the number of bodies currently rendered. 100 + 700 + 200 = the
    // four-figure city the HUD counts down from.
    _popTotal = named + crowd + 200;
    _popDead = 0;
  }
  // reset the roster for a fresh run (called from spawnCityPeds, the canonical
  // "new city" entry point). Total may grow if config changed; dead resets to 0.
  CBZ.cityPopulationReset = function () {
    _popInit = false; _popDead = 0; _ensurePop();
  };
  // ONE death recorded against the finite roster (never lets alive go below 0).
  CBZ.cityPopulationDie = function (n) {
    _ensurePop();
    _popDead = Math.min(_popTotal, _popDead + (n || 1));
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();   // headcount changed → refresh the HUD
  };
  // W11 — BIRTHS: the one and only way `dead` ever goes back DOWN. This is
  // NOT population growth — total never moves. A birth just PROMOTES a body
  // that was already inside the finite headcount (the "few hundred unseen
  // slack" from _ensurePop's +200, or literally a death's own vacated slot)
  // into a named, living child, and spends exactly one unit of the headroom
  // a death created to pay for it. births.js is the sole caller: it already
  // refuses to attempt a birth unless CBZ.cityPopulation().dead > 0 (see its
  // header for the full "Path A vs Path B" reasoning), so in practice this
  // only ever consumes headroom that was checked a moment earlier in the same
  // synchronous tick — but it re-clamps at 0 here too, defensively, so no
  // caller can ever push `dead` negative (which would let alive > total).
  // Returns how many births this call actually funded (0 or `n`, never a
  // partial credit) so the caller can detect the (should-never-happen) case
  // where headroom evaporated between its own check and this call.
  CBZ.cityPopulationBirth = function (n) {
    _ensurePop();
    const want = n || 1;
    const take = Math.min(_popDead, want);
    if (take <= 0) return 0;
    _popDead -= take;
    if (CBZ.cityHudDirty) CBZ.cityHudDirty();   // headcount changed → refresh the HUD
    return take;
  };
  // {alive,total,dead} — the live battle-royale-style headcount for the HUD /
  // kill feed. alive only ever moves via cityPopulationDie/cityPopulationBirth
  // above (never both up AND down without a matching cause — see W11 note).
  CBZ.cityPopulation = function () {
    _ensurePop();
    return { alive: Math.max(0, _popTotal - _popDead), total: _popTotal, dead: _popDead };
  };

  // weapon pickups dropped in the world (cops/gangsters that get downed).
  CBZ.cityDrops = CBZ.cityDrops || [];

  const SKIN = [0xf0c39a, 0xe8b58c, 0xc08a5a, 0x8a5a3a, 0x6b4a32, 0xd8a177, 0xeebd98, 0x5a3c28];
  const HAIR = [0x2a2018, 0x4a3526, 0x121315, 0xb9b1a6, 0x7a4a2e, 0xdedede];
  // WHAT NORMAL PEOPLE WEAR — two racks, not one. The old single shared
  // palette dealt legs and torso from the SAME bright pool, so the street
  // walked around in purple pants under a neon shirt. Real people pull
  // jeans/khakis off a PANTS rack and a plain tee off a SHIRT rack.
  const PANTS = [0x2e4a6b, 0x27374d, 0x1d2430, 0x39414f, 0xb8a070, 0x4a5568];
  const SHIRT = [0xe8e6e0, 0x8a939c, 0x23262b, 0x2c3e5c, 0x33573b, 0x6e2b33, 0xc9a23a];
  // tourists stay LOUD on purpose (downtown's walking wallets read at a
  // glance) — matched to crowd.js's bright pool so promotion doesn't shift hue
  const BRIGHTS = [0xe2574c, 0x4fa3e0, 0xe8c84a, 0xd96bb0, 0xe8e4da];
  // WOMEN EXIST: the name pool splits by gender so a female ped draws a
  // female first name (see makePed's `gender` roll below). FIRST_F carries
  // the original female half PLUS ~15 new names in the same short-punchy
  // style; FIRST_M is the original male half, untouched. FIRST stays a
  // combined pool (kept for backward compat / the gender-less name(r) call).
  const FIRST_M = ["Marcus", "Vince", "Cam", "Jax", "Trey", "Otis", "Sal", "Boon", "Rex", "Hank", "Marlo", "Pim", "Dro", "Ray"];
  const FIRST_F = ["Tanya", "Lola", "Dee", "Mona", "Rosa", "Bree", "Kira", "Nia", "Gita", "Suze", "Esi", "Val", "Cyd", "Nyla",
    "Nadia", "Trish", "Simone", "Coco", "Reyna", "Zola", "Ivy", "Wren", "Mabel", "Fawn", "Solange", "Priya", "Yara", "Tess", "Bianca"];
  const FIRST = FIRST_M.concat(FIRST_F);
  // W12: real surnames — replaces the old single random LAST initial ("First
  // X."). Audited before widening: city/props.js:24's makeLabelSprite
  // auto-shrinks the font to fit whatever text width it's given (no
  // truncation), and city/level.js overwrites a ped's tag wholesale with
  // "Lv.N Title" rather than ever reading ped.name — so nothing in the
  // codebase depends on the short single-letter form. Mixed origins to match
  // FIRST_M/FIRST_F's own tone.
  const SURNAMES = [
    "Reyes", "Okafor", "Volkov", "Nakamura", "Marino", "Delgado", "Kowalski", "Haddad",
    "Silva", "Petrov", "Nguyen", "Brennan", "Castillo", "Yamamoto", "Adeyemi", "Novak",
    "Torres", "Hassan", "Larsen", "Moreau", "Kim", "Abara", "Rossi", "Fitzgerald",
    "Kaur", "Mensah", "Ibarra", "Chen", "Duarte", "Bianchi", "Salazar", "Okonkwo",
    "Whitfield", "Suzuki", "Park", "Alvi", "Dimitriou", "Wozniak", "Fontaine", "Osei",
  ];
  function pick(a, r) { return a[(r * a.length) | 0]; }

  let _s = 555;
  function rng() { _s = (_s * 1103515245 + 12345) & 0x7fffffff; return _s / 0x7fffffff; }
  // gender-aware: pass the ped's rolled gender ("f"/"m") to draw from the
  // matching pool; omit it (existing callers, if any) to keep the old
  // combined-pool behavior byte-identical. W12: mints "First Last" off the
  // real SURNAMES pool; exported below as CBZ.cityMintName so births.js can
  // mint a gendered first name and then graft on a parent's surname (the
  // dynasty rule) instead of a fresh random one.
  /* A JOB IS NOT A NAME. Whoever is put into the world under the word for what he does ("Gate Sentry", "Hiker", "Bouncer") has
     that job and a name of his own like everybody else. It comes off the place he stands on: one more draw from the stream he
     was made with would deal everybody after him another hand. */
  const JOBNAME = /^(?:the )?(?:(?:gate|desk|door|city|border|tower|base|club|bank|park|farm|port|night|store|shop|private|police|front) )?(guard|sentry|security|soldier|trooper|clerk|bouncer|doorman|ranger|hiker|hunter|farmhand|rancher|farmer|mechanic|drifter|biker|loner|prospector|wanderer|reinforcement|agent|officer|deputy|marshal|bartender|cook|waiter|vendor|driver|pilot|worker|attendant|lifeguard|medic|nurse|janitor|fisherman|docker|miner|skier|tourist|local|resident)( \d+)?$/i;
  function name(r, gender, heritage, own) {
    if (CBZ.townName) return CBZ.townName(r(), r(), gender === "f" || (gender !== "m" && ((_s >>> 9) & 1) === 1), heritage, own);
    const pool = gender === "f" ? FIRST_F : gender === "m" ? FIRST_M : FIRST;
    return CBZ.cityNamePair(pick(pool, r()), SURNAMES, (r() * SURNAMES.length) | 0);
  }
  /* NOBODY HERE IS A REAL PLAYER, SINGER OR ACTOR. First and last names are drawn
     apart, and now and then they make somebody who exists: the radio read two of
     them out among the dead. A pair on this list takes the next surname. (The gangs'
     lists, city/gangs.js, were rewritten for the same reason: there it was most of them.) */
  const SOMEBODY = new Set(["Rosa Salazar", "Ray Park", "Ivy Park", "Rosa Diaz", "Ray Romano", "Ray Quinn", "Ray Boyd", "Marcus Banks", "Marcus Webb", "Marcus Stone", "Carlos Reyes", "Carlos Diaz", "Carlos Vega",
    "Carlos Costa", "Carlos Cruz", "Carlos Salas", "Omar Vega", "Omar Cruz", "Omar Reyes", "Eddie Diaz", "Eddie Reyes", "Eddie Cruz", "Nico Diaz", "Trey Boyd", "Malik Boyd", "Tyrone Boyd", "Darnell Boyd", "Cedric Boyd", "Jerome Boyd", "Marcus Boyd",
    "Marcus Gaines", "Andre Gaines", "Reggie Gaines", "Marcus Pruitt", "Rex Reyes", "Marco Reyes", "Sal Romano",
    "Victor Reyes", "Luis Reyes", "Oscar Reyes", "Frank Reyes", "Daniel Hale", "Victor Moreau", "Luis Serrano", "Carl Banks", "Carl Boyd", "Dion Banks", "Rico Reyes", "Marco Diaz", "Gabe Diaz", "Rosa Cruz", "Sam Webb", "Nina Vega", "Omar Costa",
    "Delroy Morrison", "Colleen Haskell", "Rafael Rivera", "Orlando Torres", "Raul Castillo", "Ramon Castillo", "Wei Chen", "Jin Kim", "Long Nguyen", "Raj Patel", "Vikram Patel", "Vikram Singh", "Harpreet Singh", "Deepak Sharma", "Arjun Sharma", "Rohan Sharma",
    "Klaus Fischer", "Anil Kapoor", "Sanjay Kapoor", "Sanjay Gupta", "Ravi Patel", "Naomi Watanabe"]);
  CBZ.cityNamePair = function (first, list, i) {
    for (let k = 0; k < list.length && SOMEBODY.has(first + " " + list[i]); k++) i = (i + 1) % list.length;
    return first + " " + list[i];
  };

  // Scream audio is intentionally disabled. Panic/fear behavior still runs, but
  // the human scream sample was too intrusive during city chaos.
  function scream() {}

  // a normal-ish draw on the spectrum around a mean, clamped
  function rollAggr(mean, spread) {
    const r = (rng() + rng() + rng()) / 3;     // ~bell
    return Math.max(0, Math.min(1, mean + (r - 0.5) * 2 * (spread || 0.2)));
  }

  // wealth distribution skewed so plenty of WELL-OFF people walk the streets
  // (visible chains/watches, fat wallets) with the odd WHALE — richer marks to
  // rob, and a more alive, varied city. econ.rollCash maps wealth → cash.
  function richWealth(r) {
    const x = r();
    if (x > 0.984) return 0.99;                 // ~1.6% whale ($1.5k–10k on them)
    if (x > 0.88) return 0.82 + r() * 0.14;     // ~10% wealthy (jewellery, big wallet)
    if (x > 0.66) return 0.6 + r() * 0.2;       // ~22% comfortable
    return r() * 0.6;                            // the rest: ordinary
  }

  // ============================================================
  //  WEALTH / BOUNTY ASSIGNMENT (econ helpers from Agent 1, fully guarded)
  // ------------------------------------------------------------
  //  WHO a ped is decides what they carry. Most people stay modest; a small slice
  //  of the well-dressed crowd are secret WHALES (a tycoon with a Patek, an
  //  affluent whale with a 7-figure ring) so robbing/looting/killing is occasionally a
  //  jackpot — never the norm. A rare ped is a wanted FUGITIVE worth a bounty paid
  //  to YOU on their death (you can get insanely rich killing the right person, even
  //  by accident). All econ calls are guarded (rollCashFor/rollValuables are added
  //  by economy.js; we fall back to the older rollCash + a name list if absent).
  // ============================================================
  // module-level fugitive tally so we can keep the jackpot bounty city-wide-rare
  // (reset each spawnCityPeds). At most ONE mega-bounty ($5M terrorist) per city.
  let _fugitives = 0, _megaFugitiveSpawned = false;

  // luxury-watch jackpot pool used by the FALLBACK rollValuables (econ owns the
  // canonical one). These names must exist in economy.js ITEMS as valuables.
  const LUX_WATCH = ["Audemars Piguet", "Patek Philippe", "Richard Mille"];

  // FALLBACK cash-by-who (used only if econ.rollCashFor is absent). Mirrors the
  // shared contract's tiers: poor → boss/tycoon.
  function fallbackCashFor(archetype, wealth, r, affluent) {
    const a = archetype || "resident";
    if (a === "boss" || a === "tycoon" || a === "billionaire") return 10000 + ((r() * 80000) | 0);
    if (a === "mobster" || a === "made") return 5000 + ((r() * 35000) | 0);
    if (a === "dealer") return 1500 + ((r() * 13500) | 0);
    if (affluent) return 800 + ((r() * 4000) | 0);
    const econ = CBZ.cityEcon;
    return econ ? econ.rollCash(wealth) : (5 + ((r() * 45) | 0));
  }

  // FALLBACK valuables-by-who (used only if econ.rollValuables is absent). Keeps
  // the mega-items RARE so "occasionally insanely rich" stays a jackpot.
  function fallbackValuables(archetype, wealth, r, affluent) {
    const a = archetype || "resident", out = [];
    if (a === "tycoon" || a === "billionaire") {
      out.push(LUX_WATCH[(r() * LUX_WATCH.length) | 0]);
      if (r() < 0.4) out.push("Briefcase of Cash");
      if (r() < 0.15) out.push("Bearer Bonds");
    } else if (affluent) {
      out.push("Engagement Ring");
      if (r() < 0.6) out.push("Designer Bag");
      if (r() < 0.3) out.push("Tennis Bracelet");
    } else if (a === "boss" || a === "mobster" || a === "made") {
      out.push("Gold Chain");
      if (r() < 0.5) out.push(r() < 0.3 ? "Rolex" : "Omega");
      if (r() < 0.12) out.push("Briefcase of Cash");
    } else if (a === "dealer") {
      out.push("Gold Chain");
      if (r() < 0.3) out.push("Cash Stack");
    } else {
      // ordinary folk: usually nothing of note, sometimes a phone/wallet, and the
      // genuinely well-off occasionally pack a real piece.
      if (r() < 0.35) out.push(r() < 0.6 ? "Phone" : "Wallet");
      if (wealth > 0.85 && r() < 0.25) out.push(r() < 0.5 ? "Omega" : "Designer Bag");
      if (wealth > 0.95 && r() < 0.12) out.push("Rolex");
    }
    return out;
  }

  // roll an upgraded RARE high-wealth tier off a generic well-dressed ped.
  // Returns a tycoon/billionaire tag or silent affluent whale flag (with matching
  // wealth bump) a small % of the time, else null (keep MOST peds modest).
  // Deterministic stream (r) — same draw count as before.
  const AFFLUENT_JOBS = ["executive", "investor", "banker", "lawyer", "accountant"];
  function rollRareArchetype(baseArch, wealth, r) {
    // only the visibly well-off get promoted, and even then rarely.
    if (wealth < 0.8) return null;
    const x = r();
    if (x < 0.06) return { archetype: r() < 0.5 ? "tycoon" : "billionaire", wealth: 0.97 + r() * 0.03 };
    if (x < 0.14) return { affluent: true, wealth: 0.93 + r() * 0.06 };
    return null;
  }

  // roll a bounty for a rare FUGITIVE. Mostly modest $5k–50k; an exceedingly rare
  // jackpot up to $5,000,000 ("a wanted terrorist with a price on their head").
  // Capped to ONE mega-bounty per city. Returns {bounty, tag} or null.
  function rollBounty(r) {
    // ~1.2% of peds are wanted; keep the count city-wide-rare.
    if (r() >= 0.012 || _fugitives >= 14) return null;
    _fugitives++;
    // the once-per-city terrorist: a price on their head that changes your life.
    if (!_megaFugitiveSpawned && r() < 0.06) {
      _megaFugitiveSpawned = true;
      return { bounty: 1500000 + ((r() * 3500000) | 0), tag: "WANTED TERRORIST" };
    }
    const x = r();
    const tag = x < 0.5 ? "WANTED" : (x < 0.85 ? "FUGITIVE" : "ARMED & DANGEROUS");
    // modest tier: $5k–50k, with an uncommon $50k–250k "high-value target".
    const bounty = r() < 0.85 ? (5000 + ((r() * 45000) | 0)) : (50000 + ((r() * 200000) | 0));
    return { bounty, tag };
  }

  // the jobs the jobless mass gets re-dealt into (makePed below). Every one of
  // these maps to a real lot in CBZ.cityJobs (aigoals.js — the one job table),
  // so the recast is a VISIBLE life: a post to stand, a shift to run, a door
  // to commute through. Weighted toward the street-facing trades (cabs, carts,
  // counters) because those are the ones the player can see and use.
  const JOB_RECAST = [
    "cab driver", "cab driver", "street vendor", "street vendor", "courier",
    "line cook", "personal trainer", "security guard", "barber", "mechanic",
    "retail worker", "delivery driver",
  ];

  // ============================================================
  //  A UNIT IS A PYRAMID, AND A PYRAMID IS A ROSTER — NOT A DICE ROLL.
  //
  //  The old military-rank line rolled ONE number per body against a ladder of
  //  thresholds, with General at r() > 0.997. That is 3 bodies in a thousand,
  //  drawn off the SEEDED stream — so a seed whose garrison never happened to
  //  roll it produced no general AT ALL, no matter how long you played. The top
  //  rung of the largest ladder in the repo was unreachable by construction,
  //  which is the stat-fiction ban applied to ranks.
  //
  //  A real unit is not staffed by luck. It is staffed by SLOT: the first
  //  bodies a garrison stands up ARE its command element, and then a line
  //  pattern repeats — one sergeant and two corporals to roughly a dozen
  //  riflemen. So rank comes off the roster ordinal and the pyramid is exact at
  //  any garrison size: a base has a commander the moment it has bodies, and he
  //  is somebody you can walk up to.
  //
  //  DETERMINISM: the ordinal advances only for POSTED military bodies, in
  //  world-build order, and is reset by clearCityPeds — so the same seed builds
  //  the same chain of command. The r() draw below is KEPT (one draw, in the
  //  same position it always occupied) so no downstream draw shifts.
  //
  //  The rank KEYS are militia.js's declared "army" ladder. This table holds no
  //  rank names of its own beyond them, and there is deliberately no Captain,
  //  Major or Colonel here any more — see ARMY_LADDER for why they were cut.
  const MIL_STAFF = ["general", "lieutenant", "sergeant"];
  const MIL_LINE = [
    "corporal", "private", "private", "private", "recruit", "private", "private", "sergeant",
    "private", "private", "corporal", "private", "private", "private", "recruit", "private",
  ];
  let _milSlot = 0;
  function milSlotRank(n) {
    return n < MIL_STAFF.length ? MIL_STAFF[n] : MIL_LINE[(n - MIL_STAFF.length) % MIL_LINE.length];
  }

  // ============================================================
  //  CBZ.cityDealRole(ped) — THE CASTING REPAIR. "CIVILIAN ISN'T A ROLE."
  //
  //  OWNER (2026-07-27): "there's roles 'the kid' 'in between jobs' — deeply
  //  look at roles and npc behavior and what's dumb … civilian isn't a role."
  //
  //  Before this, ~76% of the core district, ~73% of commercial and ~96% of
  //  residential spawns left castForDistrict with NO archetype and NO job at
  //  all — they became `archetype:"resident"` inside makePed and fell all the
  //  way through level.js's title chain to the literal string "Civilian". That
  //  is not a person; it is a body with the label switched off.
  //
  //  The old fix would have been a nicer fallback string. This is the real one:
  //  a person with no role is a CASTING BUG, so we CAST THEM — and we cast them
  //  into a job that already has a workplace, a shift and a wage in aigoals.js's
  //  CITY_JOBS, which is the one job table in the game. So the repair does not
  //  buy a label, it buys a LIFE: a counter to stand behind, a cab to drive, a
  //  door to commute through, a payday.
  //
  //  WHO CALLS IT: level.js's 0.33 s retag sweep, whenever cityTitle() comes
  //  back roleless — so the cast self-heals for everybody the player can
  //  actually see, and CBZ.roleAudit().roleless walks down during play. Also
  //  crowd.js, at the moment an ambient body is promoted to a real rig (that
  //  promotion used to hand out `job:"between jobs"` by hand — the owner's own
  //  example of the problem).
  //
  //  DETERMINISM (law #12): NEVER Math.random and never a draw on a shared
  //  rng() stream — the sweep order depends on where the CAMERA is, so a stream
  //  draw here would desync two multiplayer clients watching the same street.
  //  CBZ.hash01 is position-hashed and order-independent, seeded off the body's
  //  SPAWN point (stamped once, so a walking person keeps the job they were
  //  dealt). Two clients deal the same person the same job with no messaging.
  // ============================================================
  // jobs whose read is a district's own trade, so a repair fits the block it
  // happens on rather than sprinkling baristas through the docks.
  const DISTRICT_JOBS = {
    industrial: ["dock worker", "warehouse worker", "construction worker", "mechanic", "courier"],
    projects:   ["retail worker", "line cook", "courier", "cab driver", "barber"],
    commercial: ["office worker", "accountant", "retail worker", "nurse", "barber", "street vendor"],
    core:       ["office worker", "street vendor", "cab driver", "bartender", "retail worker", "personal trainer"],
  };
  function roleHash(ped, salt) {
    if (ped._roleSeedX == null) { ped._roleSeedX = ped.pos ? ped.pos.x : 0; ped._roleSeedZ = ped.pos ? ped.pos.z : 0; }
    return CBZ.hash01 ? CBZ.hash01(ped._roleSeedX, ped._roleSeedZ, salt) : 0.5;
  }
  // does this person already have a reason to exist? Mirrors level.js's role
  // chain WITHOUT calling it (level.js calls US; a mutual call would recurse).
  function hasRole(ped) {
    if (!ped) return true;
    if (ped.isPlayer || ped.vendor || ped.gang || ped.vipTitle || ped.kind === "cop" ||
        ped.kind === "security" || ped.milRank || ped.bounty > 0 || ped.rampage ||
        ped.vagrant || ped.child || ped.companion || ped.recruited || ped.controlled) return true;
    // a job that survives the vocabulary check IS a role; a gerund is not.
    if (ped.job && CBZ.cityJobTitle && CBZ.cityJobTitle(ped.job)) return true;
    if (!CBZ.cityJobTitle && ped.job) return true;      // degrade: level.js absent
    const a = ped.archetype;
    return !!(a && a !== "resident" && a !== "civilian" && a !== "worker");
  }
  // ============================================================
  //  CBZ.cityEnsureCover(ped) — WHO NEEDS TO NOT BE SEEN.
  //
  //  OWNER (2026-07-27): "nobody would have role agent, they would have
  //  whatever role the agent puts... they would have role agent if you joined
  //  their agency!"
  //
  //  He is describing tradecraft, and he is right that I got it backwards an
  //  hour ago: I cast intelligence officers with a VISIBLE "Agent" pill, which
  //  is the one thing an intelligence officer is definitionally not. The role
  //  stays exactly as cast — the SIMULATION still knows he is an agent, which
  //  is the whole point of level.js's true/presented split — and what changes
  //  is that outsiders read the cover he is running.
  //
  //  The cover job is drawn from the SAME deterministic hash and the SAME
  //  district pool an ordinary repair uses, so an agent's cover is exactly as
  //  plausible as a real person's job — because it is generated by the same
  //  code that generates real people's jobs. You cannot spot him by the cover
  //  looking synthetic.
  //
  //  `org: "agency"` is what makes this not a fiction: join the Bureau and
  //  factions.tier("agency") opens the file. Until then the only other way
  //  through is a burn.
  // ============================================================
  const COVERED_JOBS = {
    "intelligence agent": { org: "agency", seeTier: 2 },
    "serial killer":      { org: null,     seeTier: 9 },   // only a burn — he commits
  };
  CBZ.cityEnsureCover = function (ped) {
    if (!ped || ped._coverDone || !CBZ.citySetCover) return false;
    const spec = COVERED_JOBS[String(ped.job || "").toLowerCase()];
    if (!spec) { ped._coverDone = 1; return false; }
    ped._coverDone = 1;
    const A = pedArena();
    const d = (A && A.districtAt) ? A.districtAt(ped.pos.x, ped.pos.z) : null;
    const pool = (d && DISTRICT_JOBS[d.kind]) || JOB_RECAST;
    const cover = pool[(roleHash(ped, 0xC0FE) * pool.length) | 0] || pool[0];
    const title = CBZ.cityJobTitle ? CBZ.cityJobTitle(cover) : cover;
    CBZ.citySetCover(ped, { role: title, org: spec.org, seeTier: spec.seeTier, lvl: null });
    return true;
  };

  // ============================================================
  //  THUG AND BUM — THE TWO ROLES THAT ARE NOT JOBS.
  //
  //  OWNER (2026-07-29, verbatim): "thugs and bums roles. thug is unemployed
  //  gangster and bum duh."
  //
  //  He is finishing the sentence he started with "civilian isn't a role".
  //  cityDealRole below repairs a roleless person by dealing them a TRADE, and
  //  that repair quietly asserts something false about this city: that everyone
  //  in it works. The man on the corner in his crew's colours with no rank, and
  //  the woman asleep in the doorway, are not cashiers nobody has hired yet.
  //  They are the two roles the street keeps for people with no wage, and
  //  UNEMPLOYMENT MUST BE REPRESENTABLE, NOT REPAIRED AWAY.
  //
  //  NEITHER ROLE AUTHORS ANYTHING — no brain, no bark, no update loop, no new
  //  field. Each is one stamp on a field that already drives shipped systems,
  //  which is the entire reason they are cheap:
  //
  //    BUM  = `vagrant` — read by the night hunt (isHunterBum below), the cop
  //           move-along, the beg/bark microBehaviour (`_role:"panhandler"` +
  //           `_beg`), aigoals' "a vagrant carries no rent" branch and the rag
  //           wardrobe. level.js's CONDITION ladder already titles it "Bum".
  //    THUG = `archetype:"thug"` — already titled "Thug" by level.js's
  //           ARCH_TITLE, and read by combat_iq.js's fighting tier. His
  //           aggression is not a new number either: it is the band this file's
  //           own header names — "< violent → brawler: attacks the weak, joins
  //           fights, carjacks" (CBZ.CITY.aggro.crook 0.72 → violent 0.88) —
  //           and it stops deliberately SHORT of `violent`, because that band
  //           belongs to the one-per-city neighbourhood nightmare and the
  //           volatile camp vagrant. Stacking thugs into it would triple the
  //           psycho population, which is a different change.
  //
  //  WHAT IS DELIBERATELY NOT DONE: a dealt thug does NOT get `ped.gang`.
  //  `gang.members` is gangs.js's roster and it is what commits a body to wars,
  //  promotions, defections and drive-bys — a body carrying a gang id that is
  //  not on that roster is exactly the parallel-bookkeeping trap CLAUDE.md
  //  bans, and roleAudit would additionally bucket him under "prospect", so an
  //  org census would start counting corner toughs as rung-holders (a stat
  //  fiction about the ladder). He is affiliated by DISTRICT instead — see the
  //  share tables below, and the note there on why a live turf read was refused.
  //  The genuinely affiliated case is handled the other way round, as a READ:
  //  level.js's roleOf now titles any rung-less gang body "Thug" instead of
  //  quietly promoting him to Soldier.
  //
  //  DETERMINISM (law #12): every draw below is CBZ.hash01 off the body's spawn
  //  point (roleHash), never Math.random and never a shared rng() stream — this
  //  path runs in an order that depends on where the CAMERA is, so two clients
  //  have to agree with no messaging.
  //
  //  Flag CITY_THUG_BUM_ROLES; off = deal everyone a trade, exactly as before.
  // ============================================================
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_THUG_BUM_ROLES == null) CBZ.CONFIG.CITY_THUG_BUM_ROLES = true;
  function THUG_BUM_ON() { return !CBZ.CONFIG || CBZ.CONFIG.CITY_THUG_BUM_ROLES !== false; }

  // HOW MANY BUMS. spawnVagrants seeds CBZ.CITY.vagrants (14) against
  // CBZ.CITY.peds (100) named rigs and puts ALL of them in the projects pocket,
  // with one in four on the industrial fringe. So `projects` below is set AT
  // that seeded density — it is the read the owner already has for that pocket
  // — and every other district is cut to about a fifth of it, because
  // spawnVagrants puts NOBODY downtown and a 13% homeless read on the strip
  // would be a different city, not a repair. The SHAPE matters more than any
  // single number would: this path fires on a far larger, churning population
  // than the seeded pass (every crowd promotion arrives here, because crowd.js's
  // resetToPlain nulls `job` by design), so one flat share would flood the map.
  const BUM_SHARE = { projects: 0.13, industrial: 0.07, commercial: 0.025, core: 0.02 };
  // HOW MANY THUGS. castForDistrict already casts the street economy at 46% of
  // the projects (dealer .20 / hustler .16 / tweaker .10) and 13% of the
  // industrial fringe. The thug is the fourth member of that family — the one
  // with nothing to sell — so his share is set INSIDE the density those three
  // already establish rather than beside it. Downtown gets almost none: a tough
  // on the strip is a MUGGER, and scenedirector.js already stages those with
  // `archetype:"thug"` and a crime attached.
  const THUG_SHARE = { projects: 0.16, industrial: 0.06, commercial: 0.015, core: 0.015 };
  const STREET_ELSEWHERE = 0.02;    // towns, biome settlements, the wilds
  // REFUSED, and worth writing down so nobody adds it back: weighting the thug
  // share by CBZ.cityGangOf() (whose corner is this?) reads well and is wrong
  // here. Turf CHANGES HANDS during play (turf.js), so a turf-derived share is
  // not a stable answer about a PERSON — two clients that deal the same body on
  // either side of a takeover would disagree, and the whole point of hashing
  // off the spawn point is that they never have to talk. The district read
  // below is fixed for the life of the world, which is what a cast needs.

  // WHO IS NEVER DEALT ONE OF THESE. Two rules; the rest is bookkeeping.
  //  (a) A CHILD IS NEVER A THUG OR A BUM. `band` is the field level.js's own
  //      condition ladder tests, so this asks the ladder's question rather than
  //      inventing a second age test — a kid with no role stays a kid.
  //  (b) A PERSON IN A PAID SEAT IS NOT SLEEPING IN A DOORWAY. arena_fights.js
  //      and island_speedway.js call cityDealRole on spectators; `_attending`
  //      is the field level.js gave them, so it answers this for free.
  function streetCastOk(ped) {
    if (!THUG_BUM_ON() || !ped || ped.dead || ped.isPlayer || ped._parked) return false;
    if (ped.child || ped.band === "child" || ped.band === "infant" || ped.band === "teen") return false;
    if (ped.ageYears != null && ped.ageYears < 18) return false;
    if (ped._attending || ped._npcAttached || ped.inCar) return false;
    if (ped.staffPost || ped._occupyGarrison || ped._regionLife) return false;
    if (ped.controlled || ped.companion || ped.recruited || ped.hostage) return false;
    // anything the world gave a KIND to is somebody else's cast (cop, security,
    // vendor, warband fighter, crew). Only the plain street mass is eligible.
    if (ped.kind && ped.kind !== "civilian" && ped.kind !== "gang") return false;
    return true;
  }
  function streetShare(tbl, d) {
    return (d && tbl[d.kind] != null) ? tbl[d.kind] : STREET_ELSEWHERE;
  }
  // the cached LIFE, wiped so aigoals re-derives a routine for the person they
  // now are — the same fields the trade deal below wipes, MINUS `_castFit`.
  // That omission is deliberate: `_castFit` is outfits.js's record of what this
  // body is VISIBLY wearing, and redressPed's strip-the-uniform branch is gated
  // on it. Nulling it here and then having the off-camera gate refuse the
  // redress would leave a bum standing in hospital scrubs with the game
  // believing he was in plain clothes. Let redressPed own that field: it either
  // repaints (and stamps the new fit) or the record stays TRUE to the rig.
  function clearCastCache(ped) {
    ped._role = null; ped._work = null; ped._snapAt = null; ped._stage = null; if (ped._busk) pitchOver(ped._busk, 0); ped._busk = null;
    ped._dripKey = null;
  }
  // NEVER RE-DRESS A BODY IN YOUR FACE — the identical gate the trade deal uses.
  // Rags and streetwear are a real wardrobe change, so it waits for the shared
  // transition gate to say the body is off-camera; the IDENTITY lands instantly
  // either way, because a role is a LIFE first and a costume second.
  function redressWhenUnseen(ped) {
    if (!CBZ.cityRedressPed) return;
    if (CBZ.npcTransitionSafe &&
        !CBZ.npcTransitionSafe(ped.pos.x, ped.pos.z, { minDistance: 18, maxDistance: 400 })) return;
    try { (CBZ.cityRedressSoon || CBZ.cityRedressPed)(ped); } catch (e) {}
  }

  // BECOME A BUM. This is aigoals.js's eviction recipe (tryEvict), which is
  // itself spawnVagrants' recipe — ONE homeless identity, three doors, no
  // fourth variant of the same person. The only substitution is the draw:
  // hash01 where eviction uses rng(), for the determinism reason above.
  function dealBum(ped, d) {
    if (!streetCastOk(ped)) return false;
    // A MAN WITH A LEASE IS NOT HOMELESS. `_unit` is housing.js's real leased
    // unit and is cleared on every deal (schedule.js), so it is an honest claim.
    // `_home`/`_digs` deliberately are NOT tested: they are lot pointers aigoals
    // assigns lazily and crowd.js's resetToPlain does not clear, so on a
    // RECYCLED pooled rig they belong to the previous occupant — testing them
    // would bias the cast on stale data rather than on this person.
    if (ped._unit) return false;
    if (roleHash(ped, 0xB0DD) >= streetShare(BUM_SHARE, d)) return false;
    clearCastCache(ped);
    ped.vagrant = true;                          // cops/quests read it (move-along)
    ped.affluent = false;
    ped.archetype = "vagrant";
    // `job` STAYS NULL, and this is the one place this cast diverges from the
    // two older producers (both write job:"panhandling"). level.js's own law is
    // that a GERUND is not a role — its JOB_TITLE row for "panhandling" is a
    // rescue of those producers, not an endorsement — so a dealt bum resolves
    // through the CONDITION ladder, which is where that file's doctrine puts
    // "Bum". Same word over the head either way; only roleAudit's `kinds` can
    // tell the two apart (condition here, job there).
    ped.job = null;
    ped._role = "panhandler";                    // the existing beg/bark loop
    ped._beg = { x: ped.pos.x, z: ped.pos.z };   // post up where they are
    // MEEK, AND THAT IS A DESIGN CALL RATHER THAN A DEFAULT. isHunterBum() draws
    // the night predator from the volatile band (aggr >= violent) ∩ a 0.55 hash,
    // and the block above it explains that the resulting 2-3 hunters in a whole
    // city is chosen AGAINST the menace gauge — "a predator you meet three times
    // a block is a tax". Dealt bums arrive CONTINUOUSLY, so letting any of them
    // roll volatile would grow the hunter population without limit. The hunt
    // stays pinned to the 14 seeded camp vagrants; these are the harmless
    // majority that camouflage them.
    ped.aggr = 0.08 + roleHash(ped, 0xB0DE) * 0.18;      // spawnVagrants' meek band
    ped.reactivity = ped.aggr;
    ped.armed = false; ped.weapon = null; ped.ammo = 0;
    if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(ped); } catch (e) {} }
    ped.wealth = 0.02 + roleHash(ped, 0xB0DF) * 0.05;    // spawnVagrants' band
    ped.cash = (roleHash(ped, 0xB0E0) * 9) | 0;          // begging money, not robbing money
    ped.valuables = [];                                  // nobody sleeps rough in a watch
    // the shuffle — a PERMANENT slow-down, so end any live joy boost first or it
    // would restore the old speed later (tryEvict's guard, copied verbatim).
    if (ped._joyT > 0 && ped._baseSpeed0 != null) { ped.baseSpeed = ped._baseSpeed0; ped._baseSpeed0 = null; ped._joyT = 0; }
    if (ped.baseSpeed) ped.baseSpeed = Math.max(0.45, ped.baseSpeed * 0.6);
    ped._digs = null; ped._unit = null; ped._jobLot = null; ped._clockedIn = false;
    if (ped._needs) { ped._needs.rent = 1; if (ped._needsK) ped._needsK.rent = 0; }   // a vagrant carries no rent
    redressWhenUnseen(ped);
    return true;
  }

  // BECOME A THUG. No job, no workplace, no shift, no wage — that IS the role.
  function dealThug(ped, d) {
    if (!streetCastOk(ped)) return false;
    if (roleHash(ped, 0x7406) >= streetShare(THUG_SHARE, d)) return false;
    clearCastCache(ped);
    ped.archetype = "thug";
    ped.job = null;                              // CITY_JOBS owns workplace/shift/wage; he has none
    // THE CROOK BAND — this file's own vocabulary, not a fresh number. Short of
    // `violent` on purpose (see the header): that band is the rampager's.
    const B = A0();
    const lo = (B.crook || 0.72) + 0.01, hi = (B.violent || 0.88) - 0.02;
    ped.aggr = Math.max(ped.aggr || 0, lo + roleHash(ped, 0x7407) * Math.max(0, hi - lo));
    ped.reactivity = ped.aggr;
    ped.snitch = Math.min(ped.snitch != null ? ped.snitch : 1, 0.12);   // the street doesn't call the law
    redressWhenUnseen(ped);
    return true;
  }

  // THE REPAIR HALF — a body the WORLD affiliated to a crew and never ranked.
  // Rare by construction today (gangs.js ranks every crew body it posts, and
  // its kin are excluded here because kin are not crew), so the PRIMARY read
  // for this class lives in level.js's roleOf; the stamp is here so combat_iq
  // and the wardrobe agree with the pill instead of only the pill being right.
  // It runs BEFORE hasRole(), because hasRole answers TRUE for anybody carrying
  // `gang` — correct for the 99% who hold a rung, and exactly what hid this
  // class from the casting repair for its whole life.
  function thugRepair(ped) {
    if (!streetCastOk(ped)) return false;
    if (!ped.gang || ped.rank) return false;                          // a rung IS the role
    if (ped.isFamily || ped.famRole || ped.gangFamily) return false;  // kin are not crew
    if (ped.archetype === "thug") return false;                       // already dealt
    if (ped.job && CBZ.cityJobTitle && CBZ.cityJobTitle(ped.job)) return false;   // he works
    const a = ped.archetype;
    if (a && a !== "resident" && a !== "civilian" && a !== "worker" && a !== "gangster") return false;
    clearCastCache(ped);
    ped.archetype = "thug";
    redressWhenUnseen(ped);
    return true;
  }

  CBZ.cityDealRole = function (ped) {
    if (!ped || ped.dead) return false;
    if (thugRepair(ped)) return true;              // affiliated, unranked, unemployed
    if (hasRole(ped)) return false;
    const A = pedArena();
    const d = (A && A.districtAt) ? A.districtAt(ped.pos.x, ped.pos.z) : null;
    // UNEMPLOYMENT BEFORE EMPLOYMENT. Both are checked before the trade pool,
    // because the trade deal is the thing that was erasing them.
    if (dealBum(ped, d)) return true;
    if (dealThug(ped, d)) return true;
    const pool = (d && DISTRICT_JOBS[d.kind]) || JOB_RECAST;
    const job = pool[(roleHash(ped, 0x51D) * pool.length) | 0] || pool[0];
    ped.job = job;
    // the archetype must agree with the trade or outfits.js dresses the wrong
    // person (a "dock worker" cast as a professional gets an office blazer).
    if (!ped.archetype || ped.archetype === "resident" || ped.archetype === "worker") {
      ped.archetype = /dock|warehouse|construction|mechanic|courier/.test(job) ? "laborer"
        : /office|accountant|nurse/.test(job) ? "professional" : "merchant";
    }
    // wipe the cached life so aigoals re-derives a workplace, a shift and a
    // commute for the person they now are (same fields cityRecastForHour clears).
    ped._role = null; ped._work = null; ped._snapAt = null; ped._stage = null; if (ped._busk) pitchOver(ped._busk, 0); ped._busk = null;
    ped._dripKey = null; ped._castFit = null;
    // NEVER RE-DRESS A BODY IN YOUR FACE. crowd.js's resetToPlain exists
    // because a promoted crowd body that got repainted on camera was the
    // visible "dumb load-in clothing swap". Only the trades with an actual
    // uniform need a redress at all, and only once the shared transition gate
    // says the body is off-camera — the deal itself is instant either way,
    // because a job is a LIFE first and a costume second.
    if (CBZ.cityRedressPed && /security|guard|vendor|dock|construction|nurse|mechanic/i.test(job) &&
        (!CBZ.npcTransitionSafe || CBZ.npcTransitionSafe(ped.pos.x, ped.pos.z, { minDistance: 18, maxDistance: 400 }))) {
      try { CBZ.cityRedressPed(ped); } catch (e) {}
    }
    return true;
  };

  // DEFINITIONALLY-FEMALE archetypes — the wife/heiress identities family.js
  // and social.js spawn for a boss/tycoon's household (mirrors ARCH_DRIP's
  // wife-tier keys further down this file). A ped cast as one of these is
  // always a woman unless opts.gender overrides; every other archetype splits
  // ~48/52 (see makePed's gender roll below).
  const FEMALE_ARCH = {
    mobwife: 1, "mob-wife": 1, bosswife: 1, kingpinwife: 1,
    tycoonwife: 1, heiress: 1, richwoman: 1, "rich woman": 1,
  };

  /* ONE SHAPE FOR EVERY PERSON'S RECORD, as for his body's (entities/character.js Rig,
     which says why). What people get sooner or later stands here from the start, empty;
     whatever is not here works as it always did and only costs a shape. AND A SHAPE IS DEAR:
     ninety people of seventy-six shapes, and to read one field of one of them took 260 ns in
     Chrome where it takes 1 (21 against 2.5 in Safari), for everything that looks through the
     street in a step. Safari gives up on a record of more than 512 fields: every one is a shape of its own then, with
     a map of its own of 28 KB, and each place in the code that reads people learns every one of them by itself. By 1 Jan 2027
     the list had grown to 528 and nobody was of the others' shape any more. So the first lot, all Safari gets, is not the whole
     list: on 2 Jan 2027 it was chosen anew from what everybody had, name by name, in a crowd of 240, a fight and a storm in both
     worlds: the 435 names that leave the fewest shapes (95 of 235 people in a crowd became 21, and nobody over the 512). The rest is
     an extra, and has room for 75 more. A new field that many people get goes into the first lot, any other into the second. A
     field that is written by its name in brackets (p[k] = ..) makes a shape of its own at once if it does not stand here. */
  const SAFARI = typeof navigator !== "undefined" && /Apple/.test(navigator.vendor || "");
  function Ped() {
    this._cause = this._leads = this._arrT = this._beat = this._bnF = this._bnX = this._bnZ = this._castFit = this._castNight = this._combatFace =
    this._dripKey = this._dtBank = this._faceHold = this._faceYaw = this._fallV = this._feetT = this._feetX = this._feetY = this._feetZ =
    this._fitSeed = this._gangFearT = this._gi = this._groupT = this._handLod = this._hidT = this._home = this._leanAt = this._longHair =
    this._microT = this._mv = this._named = this._nav = this._stepT = this._on = this._prevSteerX = this._prevSteerZ = this._probeT = this._revT =
    this._rigSeed = this._role = this._roleSeedX = this._roleSeedZ = this._seenT = this._shadowOn = this._spawnHidden = this._tailorJ =
    this._tailorT = this._stuck = this._thinkBank = this._thinkDue = this._tick = this._squareUp = this._work = this._wornOutfit = this.affluent =
    this.ageYears = this.aggr = this.alarmed = this.ammo = this.approach = this.archetype = this.armed = this.attackCD = this.band =
    this.baseSpeed = this.behavior = this.bounty = this.bountyTag = this.callT = this.cash = this.char = this.chatT = this.child = this.dead =
    this.deadLoot = this.deadT = this.drugUser = this.enterT = this.erratic = this.faction = this.family = this.fear = this.finalGoal = this.gang =
    this.gender = this.group = this.guard = this.hp = this.isFamily = this.isPlayer = this.job = this.kind = this.ko = this.loot = this.looted =
    this.maxHp = this.mem = this.milRank = this.name = this.npcHeat = this.npcWanted = this.offenseT = this.outfit = this.partner = this.path =
    this.pause = this.phoneSprite = this.pos = this.protectGang = this.protectedBy = this.rage = this.reactCD = this.reactivity =
    this.reportState = this.reportT = this.reportTarget = this.robbed = this.shootCD = this.skin = this.slice = this.snitch = this.speed =
    this.state = this.surrender = this.tag = this.target = this.tweakT = this.valuables = this.vendor = this.wealth = this.weapon =
    this.witnessSev = this._awBank = this._bcAt = this._bcCon = this._bcDown = this._bcFresh = this._bcGoing = this._bcMass = this._bcSess =
    this._bcSkip = this._bcS = this._bcVx = this._bcVz = this._bcWith = this._contactGrudge = this._contactIndex = this._deathSeed = this._gd =
    this._grNear = this._lastContact = this._phys = this._vb = this._brain = this._occupySrc = this._viaC = this._seenK = this._dormParent =
    this._dormant = this._dormAt = this._recK = this._dormOwned = this._ageNear = this.rampage = this.nameKnown = this._rigRel = this._blobSlot =
    this.relPlayer = this._way = this.staffPost = this.poseHandsUp = this._mass = this.poseCower = this.protectLot = this.surrenderT =
    this._occupyOf = this._occupyFloor = this._occupyAccess = this._occupyPinned = this._occupyLx = this._occupyLz = this.controlled =
    this._needsK = this.homeGuard = this._fowX = this._fowZ = this._fow = this._floorSeen = this._liftX = this._liftZ = this._coStat =
    this.knowsHero = this._identityId = this.mood = this._keep = this._keepCalm = this._losCD = this._losClear = this.sees = this.vagrant =
    this.cliqueId = this.organization = this.organizationLoyalty = this._powerOf = this._npcLifeSpawned = this._npcProfile = this._npcLife =
    this._slung = this._vipStash = this.moveOrder = this._boardRun = this._seatHold = this._sid = this._parked = this._digs = this._unit =
    this._occSeat = this._occupyPost = this._goalKind = this._beg = this._occCar = this._goalCD = this._sched = this._jobLot = this._household =
    this._occupyY = this._payIsJob = this._anchorSpot = this._watch = this._schedAct = this._workAnchor = this._venueStaff = this._outN =
    this._aimElevCur = this._rampArmed = this._rampHeatT = this._rampT = this._rampPanicT = this._snitch0 = this._protGate = this._needs =
    this._payAt = this._floorReal = this._occChk = this._joyT = this._officeJob = this._drip = this._homeFloorY = this.wantsWork =
    this._npcAttached = this._seatSlumped = this.vipLvl = this.vipTitle = this._power = this._detId = this._detArch = this._detTurn = this.inCar =
    this.panic = this._rentDue = this._bornDay = this._kinBeat = this._kinGreetCD = this.famRole = this._fam = this._famMealAt = this._weaponProp =
    this._weaponPropId = this._tellSlow = this._vgi = this._invLootProp = this._wiY = this._wiWet = this._wiOx = this._wiOz = this._wiOver =
    this._post = this._navOk = this.vip = this._occupyNoFight = this._secMan = this._secCar = this._secWay = this._secNoWay = this._rideT =
    this._protFar = this._protSlowT = this._protInbound = this._protIndoor = this._protOff = this._la = this._subornT = this._order =
    this._recKeep = this.lawTier = this._agRec = this._cbRec = this._made = this._poseHeld = this._mob = this._mobAgent = this._mobLod =
    this._atDoor = this._bcK = this._mobPose = this._gunJ = this._postKey = this._taught = this._nlAnimBank = this.frontierMayor = this._iOnly =
    this.company = this.isCompanyOwner = this._tagName = this._pubProp = this._leased = this._protRole = this._protUnit = this._res =
    this._baseSpeed0 = this._iopts = this._mcCar = this._mcSlot = this._motorcade = this._seatDown = this._mobShield = this._cbzDriving =
    this._govSite = this._seatJolt = this._sign = this._notedT = this._leanNext = this._woundN = this._bcSaw = this._heldT = this._lean =
    this._memT = this._traverseProbeT = this._vEv = this._fleeTill = this._vid = this.witnessType = this._cbUntil = this._cbResp = this._cbAfter =
    this._reactHold = this._vRunT = this._screamT = this._cbThreatSrc = this._iqP = this._iqPT = this._iqW = this._iqPA = this._iqKey =
    this._vSaid = this._vSaw = this._bcCap = this._stage = this._atBack = this.lostT = this._hang = this._iqTickF = this._iqAimT = this._iqBear =
    this._iqPlant = this._iqBurst = this._iqReact = this._iqIn = this._iqDo = this._iqAimOn = this._iqPos = this._iqBrainF = this._iqSol =
    this._wasParked = this._snapAt = this._iqRepoT = this._iqTgt = this._iqHold = this._iqPosTickF = this._woundBurst = this._woundT =
    this._bcStepAt = this.lkx = this.lkz = this._vt = this.companion = this._hoD = this._muzzleDown = this._aimTgt = this._fireTgtT =
    this._aimIntentT = this._aimTgtT = this._iqPosF = this._fireTgt = this._drill = this.memWas = this._askT = this._hipJ = this._found =
    this._turning = this._bcGuard = this._sfCD = this._rideOn = this._viaQ = this._deskAnchor = this._fbRoll = this._vSayT = this._vFaceAt =
    this._bcTight = this._dlgGiver = this._trauma = this._vendetta = this._sole = this._venue = this._stateStaff = this._stormN =
    this._vaultStaff = this._rkNamed = this._bling = this._presStaff = this._pvWired = this._presOfficer = this._quietT = this._rigReady =
    this._bilChecked = this._aboard = this._kinReplyIn = this._stationed = this._keys = this._casinoVerbs = this._mobHome = this._vHurryMul =
    this._vHurryT = this._faceT = this._faceAt = this._legWait = undefined;
    if (!SAFARI) {
      this._refuseUntil = this.rank = this.gstat = this._occupyGarrison = this.opinion = this.together = this._emerge = this._op = this._dealPost =
      this._land = this._regionBiome = this._regionLife = this._strollT = this._beltGun = this._camD2 = this._law = this._lawOrigin =
      this._lawReg = this.ambient = this.arrestT = this.curTarget = this.npcTarget = this.patrolGoal = this.retarget = this.sniper = this.swat =
      this._blindToPlayer = this._stagDt = this._steerX = this._steerZ = this.chaseCar = this._goldPost = this._armor = this._armorKit =
      this._armorKitMap = this._armorMax = this._armorMeshes = this._stT = this._rankShown = this.gangFamily = this._floorY = this._stands =
      this._townBase = this.copRank = this._flakGun = this._force = this._houseHp = this._bnHitF = this._bnNx = this._bnNz = this._noGrabT =
      this._brolly = this._busk = this._playedT = this._dry = this._traversal = this._windup = this.poseAimBack = this._bf = this._downBy =
      this._downT = this.needsPickup = this.raidT = this._wHadGun = this.raidLot = this.raidGang = this._wRole = this._wT = this._sideNav =
      this.hunting = this._kerb = this._sidFresh = this._farBody = this._gDoorCD = this._gDoorGoal = this.friends = this._bnTp = this.culled =
      this.collected = this._occupyAwake = this._farAt = this._farFit = this._farSize = this._farLook = this._farN = this._farOut = this._vsX =
      this._vsZ = this._crowd = this._street = this._streetK = this._squad = this.activityState = this._streetRow = this._pendingSpawnReveal =
      this._pendingVisReveal = this._homeAt = this._clockedIn = this._feud = this._dayCast = this._streetPose = this._gigPickup = this._milli =
      this._milliTitle = this._milliBag = this._milliFit0 = this._det = this._detRole = this._detailBrain = this._kinSeedX = this._kinSeedZ =
      this._farTry = this._panicSrcX = this._panicSrcZ = this.bravery = this._braverySrc = this._vipGuard = this._backT = this._milliWas =
      this._officeAt = this._milliTagText = this._milliTagMat = this._lvlShown = this._lvlMat = this._pz = this.isVip = this._kidGuard =
      this._kidHome = this._rebodyT = this._propSeat = this._propBed = this._kinUnit = this._kinBase = this._npcLifeRestore = this._lastRumor =
      this._milliGuard = this._kidPlayArena = this._kidPlay = this._sawHim = this._kinHold = this._kinPaceT = this._gWasPlayer = this._gWasVictim =
      this._rigAge = this._rigBand = this._load = this._try = this._kitOff = this._losBlocked = this._traverseStyle = this._traverseSurface =
      this.vy = this._ragSlot = this._ragActive = this._hornAt = this.isBoss = this._milPilot = this._farCrew = this._milBoarding =
      this._milliLedgerLot = this.nerve = this._lvl = this._markTill = this._markYaw = this._offMarkAt = this._offMarkLast = this._pivotAt =
      this._preAim = this._gunLowered = this._rallyT = this._carHitUntil = this._sqHpLast = this._strafeT = this._strafeSide = this._flankT =
      this._flankSide = this._errand = this._errHome = this._drewFor = this._wlT = this._wl = this._wlX = this._wlZ = this._ho = this._hoKey =
      this._hoCd = this._hoGun = this._hoBy = this._hoN = this._mayShoot = this._wchT = this._wchY = this._wchN = this._wchO = this._burnRun =
      this._rkMet = this._errandTo = this._clubLine = this._kidHeld = this._dejectedT = this.regular = this.reUpT = this.loyalty =
      this._approachT = this._deathPush = this._shotBackT = this._firedAt = this._firedT = this._in = this._inCorpseList = this._iqCov =
      this._iqCovT = this._iqCovering = this._iqFiredT = this._iqHpLast = this._iqLaneT = this._iqM = this._iqPosDry = this._iqSupp =
      this._pedLand = this._refugeT = this._stormer = this._swap = this._squareUpT = this.bodies = this._bumpCount = this._fallSeen = this._mcond =
      this._pk = this.chin = this._cbzBag = this._keepFree = this._cbzWait = this._sicOn = this._cbzJob = this._keepThrough = this._propLie =
      this._clubBouncer = this._seatT = this._scareUntil = this._scareChoice = this.searchT = this._customer = this._npcPopulation =
      this._npcPopulationSlot = this._marinaRole = this.affection = this._bond = this._aid = this.searchGoal = this._sweepGoal = this._sweepAt =
      this._thief = this._passed = this._part = this._handOver = this._holster = this.seekPlayer = this._benchLot = this._tellW = this._tellPose =
      this._tellKind = this._tellT = this.robbable = this._campFolk = this._aiding = this._occupyPass = this._local = this._cr = this._crT =
      this._ownWay = this._tellOff = this._tellFace = this._foldUntil = this._aimT = this._roomHeld = this._hrX = this._hrZ = this._hrRan =
      this._chinRoll = this._vfS = this._keepBusy = this._fell = this._missed = this._rkLoot = this._njCarjack = this._jackTryT = this._mugFleeT =
      this._burnBy = this._burnAt = this._guardHitAt = this._pHitT = this._vP = this._seat = this._snitchTurn = this._lawShotT = this._needsMedic =
      this._morgueInScene = this._emgClaimed = this._morgueKeep = this._called = this._morgueClaimed = this._turnRest = this.huntPlayer =
      this._interiorRobber = this._orderWas = this.recruited = this.tagColor = this._twPose = this.hunt = this._leaving = this._mBoutO =
      this._champion = this._presCause = this._presByPlayer = this._campaignKilledByPlayer = this._deathDropped = this._gunDrop =
      this._morgueSeen = this._morgueDeathAt = this._panicCorpseSeen = this._morgueD2 = this._occupyMourned = this._cast = this._propSleepS =
      this._clubDest = this._clubGoingIn = this._first = this._firstRows = this._inCoverList = this._coverDone = this._bumHunter = this._bumKit =
      this._unmasked = this._lvlTitle = this._bumHunt = this._bumHp = this._scareCD = this._scareT = this._queueAt = this._rigKeep =
      this._recHold = this._kneelTo = this._aidTo = this._hospAsk = this._byYou = this._koLooted = this._armorLoot = this._pickingUp =
      this._holstered = this._gunHidden = this._claimDesk = this._routSaid = this._glanceY = this._glanceNk = this._swapWired = this._routT =
      this._hurtNext = this._coverGrace = this._covered = this._shotEscapeUntil = this._laneT = this._noKey = this._cbCourage0 =
      this._cbStareNext = this._cbStareBackT = this._cbStareBX = this._cbStareBZ = this._hireAggr = this._cbzArc = this._cbzClaim =
      this._boardOwn = this._cbzSeat = this._cbzNoSeat = this._cbzTaking = this._cbzHeldBag = this._vipTagText = this._vipTagMat = this._vipFit0 =
      this._lvlCol = this._benchT = this._benchBurned = this._endorseAsked = this._sqCovT = this._sqCov = this._sqRole = this._sqOwn =
      this._squadHold = this._sqWantCover = this._traitSeedX = this._traitSeedZ = this._traits = this._wronged = this._widowed = this._shakeT =
      this._shakeCount = this._dipping = this._armorTaken = this._kinCrouch = this._kinMourned = this._kinGrief = this._kinHeld = this._warchest =
      this._protect = this._loyal = this._loyalty = this._protest = this._fireSquad = this._cmdBy = this._protestSlot = this._fireSpawned =
      this._lawReportT = this._lawReportX = this._lawReportZ = this._npcJob = this._npcJobPhase = this._npcJobAt = this._outfitPinned =
      this._roughAsked = this._milliThreat = this._milliThreatT = this._milliShaken = this._dbRole = this._mobGunDropped = this._clash =
      this._mobCover = this._mobDress = this._wasMob = this._stormIn = this._kidInside = this._clubInside = this._tellGreetCD = this._shooUntil =
      this._airPilot = this._airPilotPrev = this._airCrewPrevJob = this._copSecured = this._nightWas = this._nightJob = this._scene =
      this._nightGoal = this._nightMade = this._nightFar = this._nightHp = this._begDay = this._nightOwes = this._pgOwnFit = this._pgPaidT =
      this._take = this._pgNoT = this._pgAsk = this._pgFavT = this._rvHandDay = this._rvHandOnce = this._rvDestT = this._rvDest = this._rvDrug =
      this._pubWalk = this._pubRole = this._heard = this._shook = this._selfie = this._presPublic = this._rings = this._noT = this._via =
      this._goT = this._gigRider = this._gawkT = this._gawkX = this._gawkZ = this._stowing = this._custodyExit = this._gone = this._hitMark =
      this._wantRows = this._at = this._patient = this._allowForcedReveal = this._ward = this._bedfast = this._dlgMem = this._dlgCD = this._own =
      this._pitch = this._inTrunk = this._lieT = this._trunkTw = this._trunkWater = this._trunkBang = this._trunkEsc = this._trunkOutTw =
      this._hid = this._shy = this._photoUp = this._photo = this._missedSeeker = this._missedRows = this._addrCrew = this._addrPoseT =
      this._cellRank = this._kite = this._hp = this._reach = this._holdAt = this._stand = this._farDraw = this._compoundCrew = this._ccId =
      this._ccRole = this._ccHp = this._ccWalk = this._ccWork = this._ccTask = this._ccSlot = this._ccTake = this._ccPatrol = this._ccRaid =
      this._ccR = this._ccArc = this._sceneRole = this._sceneArmed0 = this._sceneWeapon0 = this._sceneWeaponSaved = this._sceneAggr0 =
      this._sceneRestore = this._stepBackAt = this._downEl = this._tsg = this._lateWrite = this._lateStamp = this._corpsePool = this._severedKeys =
      this._decapped = this._goreML = this._biteT = this._chunkT = this._cbzKillCloud = this._vHelpT = this._vHelpSeen = this._flank =
      this._coverT = this._coverDir = this._doorGoal = this._doorCD = this._tacIdx = this._tacCoverCD = this._npcLifeDestroyed =
      this._aircraftCabin = this._aircraftCabinSpawned = this._aircraftSeat = undefined;
    }
  }
  Ped.prototype = Object.prototype;                       // (a plain record to whoever asks)
  function pedRecord(o) { const p = new Ped(); for (const k in o) p[k] = o[k]; return p; }
  /* THE TAILOR. Whoever is minted while one plays is not seen yet (_spawnHidden): his clothes were cut, his hat and collar made and
     put on him in the step he was minted all the same, the longest thing a clerk or a guest cost: 30 to 60 ms each (looks/shopprof).
     (On a desktop still, till 27 Dec: a shopkeeper there was 100 to 150.) Now he stands there in his plain colours, unseen, and is dressed a piece at a time (outfits.js cityDressSteps); he is not shown
     before that is done (the reveal at 95.5), three seconds at the most, and whoever dresses him otherwise meanwhile has the last word. */
  // (_street: a body of the street's pool, made far off for whoever walks up next. It stood there and was dressed whole, 80 to 265 ms)
  function tailored(opts) { return !!(CBZ.inPieces && CBZ.cityDressSteps && !CBZ.cardUp && (!opts.allowVisibleSpawn || opts._street) && g.state === "playing"); }
  function tailor(p, fit) {
    const ch = p.char, n = ch._dressN | 0;
    p._tailorT = tailorNow();
    const J = CBZ.inPieces((function* () {
      try {
        const issue = p._navalMission && fit.kit === "rifleman" && CBZ.combatKit?.wearSteps ? {} : null;
        const it = CBZ.cityDressSteps(ch, fit.colors, fit, issue);
        while ((ch._dressN | 0) === (issue?.version ?? n) && !p.dead && p.char === ch) { if (it.next().done) break; yield; }
      } finally { if (!J.left) { if (p._tailorJ === J) p._tailorJ = null; if (p.armed && CBZ.gunSoon) CBZ.gunSoon(p); } }      // (not another's, who dresses him by now: cityTailorLook)
    })(), { name: "somebody's clothes", soon: true, gone: function () { return CBZ.bodyGone(p, ch); } });      // (a few ms, and he is waited for)
    J.fit = fit; p._tailorJ = J;
  }
  // is he out of the world? (dead, another body, or on no ground: who only sleeps on the phone's budget is not)
  CBZ.bodyGone = function (a, ch) { return a.dead || a.char !== ch || !a._dormant && !(a.group && a.group.parent); };
  // (he had left the world before it was his turn, and is back: begun again)
  function undressed(p) { const J = p._tailorJ; if (J.left && J.fit && !p.dead && p.char) tailor(p, J.fit); return p._tailorJ; }
  CBZ.cityTailor = function (p, fit) { if (p._tailorJ) p._tailorJ.drop(); if (fit !== p._wornOutfit) p._castFit = fit.id; tailor(p, fit); };
  /* THE SAME FOR WHOEVER IS GIVEN A PASSER-BY'S LOOK (streetlife.js, a driver seen through his window: vehicles.js occPromoteSeat).
     paint(): paints him; the cut of his clothes, his hat and the hair under it were made in that step too, 40 to 190 ms, in the middle
     of a crash as well. -> the job at it, or null: there was nothing to cut. He stays unseen till it is done. */
  CBZ.cityTailorLook = function (p, paint) {
    const cut = []; CBZ.lookShapeLater = cut; try { paint(); } finally { CBZ.lookShapeLater = null; }
    const all = function* () { for (const it of cut) { yield* it; yield; } };
    if (!cut.length) return null;
    if (!CBZ.inPieces || CBZ.cardUp || g.state !== "playing") { for (const it of all()); return null; }
    p._tailorT = tailorNow();
    const J = CBZ.inPieces((function* () { try { yield* all(); } finally { if (p._tailorJ === J) p._tailorJ = null; } })(), { name: "a passer-by's clothes", soon: true, ms: function () { return 4; } });
    return (p._tailorJ = J);
  };
  const tailorNow = () => (CBZ.waited ? CBZ.waited() : performance.now());      // (steps he has waited, not seconds: core/loop.js)
  // may he be seen? (dressed; or it has taken too long, then at once)
  // (after a second it goes before everything else, and only after five is the rest of it done in one step: 100 ms of one, whole)
  function dressed(p) {
    const J = p._tailorJ && undressed(p); if (!J || J.done) return true; const t = tailorNow() - p._tailorT;
    if (t < 5000) { if (t > 1000 && J.first) J.first(t > 2500 ? 14 : 8); return false; } J.finish(); return true;
  }
  function makePed(x, z, r, opts) {
    opts = opts || {};
    const ag = A0();
    // GENDER: who this ped IS — drives makeCharacter's build/hair below, the
    // name pool, and (via cityOutfitFor's sex flag, further down) the
    // nightlife dress branch. Forced female for the wife/heiress archetypes
    // above; everyone else draws off the SAME deterministic stream (r) every
    // other appearance roll here uses — never Math.random.
    const gender = opts.gender || (FEMALE_ARCH[opts.archetype] ? "f" : (r() < 0.48 ? "f" : "m"));
    // X4 DEMOGRAPHICS: the spawn region's population config (skin-tone dist,
    // name pools, dress palette — city/demographics.js; wealth-independent,
    // see that file's header) for skin/name/dress. Guarded + falls back to
    // the global pools above when absent (mainland today) or its mix roll
    // defers to global.
    const demo = (CBZ.demographics && CBZ.demographics.rollFor) ? CBZ.demographics.rollFor(x, z, r, gender) : null;
    /* A NAME IS AN OUTFIT, NOT A COLOUR. "leather", "waiter", "denim_jacket" went into the shirt as if they were
       a hex number: THREE does not know that colour and leaves it white, so the collector, the woman with the post,
       the maid and the man in the tuxedo all stood there in a white shirt and jeans. */
    // (or the thing itself: a record with its colours, CBZ.cityUniform)
    let named = opts.outfit && opts.outfit.colors ? opts.outfit : typeof opts.outfit === "string" && CBZ.cityOutfitCatalog ? CBZ.cityOutfitCatalog()[opts.outfit] || null : null;
    // A saved civilian outfit must not override the on-duty cast on the
    // first frame (including the deferred/mobile rig and the named cut).
    if (named && CBZ.cityDetailJob && CBZ.cityDetailJob(opts.job)) named = null;
    if (named && gender === "f" && CBZ.cityHerCut) named = CBZ.cityHerCut(named, opts.rigSeed != null ? opts.rigSeed : String(opts.name || opts.job || "").length * 7);      // (a suit on a woman is cut for one)
    const outfit = named && named.colors ? named.colors.torso : (typeof opts.outfit !== "string" && opts.outfit) || (demo && demo.shirt != null ? demo.shirt : pick(SHIRT, r()));
    // P9 MIGRATION: opts.skin is a direct override — a migrant arrival minted
    // at the republic's docks/airport (x,z here) still resolves the MAINLAND's
    // own demo (mix:1.0 -> null, see demographics.js), so migration.js instead
    // rolls the ORIGIN country's config off-site (its own capital coordinates)
    // and passes the result straight through here, the same "opts wins" shape
    // opts.outfit/opts.gender/opts.name already use one line above/below.
    // A generated local or shopkeeper uses the same draw as before. An authored
    // person, migrant or saved look keeps its own. Keep the old cast seed separate
    // so changing a regional palette never reassigns a job or wardrobe.
    const specified = opts.skin ?? demo?.skin;
    const roll = specified == null ? r() : 0;
    const castSkin = specified ?? pick(SKIN, roll);       // (only the seed his clothes are dealt from)
    const profile = specified == null && (!opts.name || opts.vendor) && !opts.player && CBZ.frontier?.populationAt?.(x, z);
    /* WHOSE CHILD HE IS (entities/heritage.js): his name's people if he came with
       a name, else the town's or the region's share of them; and then skin, hair,
       cut, beard, face and name are all of one person. No draw of its own. */
    const told = opts.heritage || opts.savedFace?.heritage || CBZ.heritageOfName?.(opts.name) || null;
    const from = specified != null ? null : told ? CBZ.heritageLook?.(told, roll, 0) : profile ? null : CBZ.townLook?.(roll, 0);
    const skin = from ? from.skin : profile ? profile.skin(roll) : castSkin;
    const wealth = opts.wealth != null ? opts.wealth : richWealth(r);
    const econ = CBZ.cityEcon;
    // ~45% of plain civvies wear the tee SHORT-SLEEVED. A bare-skin WHOLE arm
    // (the old way) read as sleeveless and the skin shoulder blended into the
    // shirt torso (user-filmed). A real short sleeve = shirt-colored
    // shoulder/upper-arm + bare forearm: arms stay the shirt color, and we
    // add a skin forearm box below mid-arm (see makeCharacter call's aftermath).
    const shortSleeve = !opts.outfit && r() < 0.45;
    // headgear where the JOB wears one, decided off the cast job (colour AND
    // kind, one row each, so the same job always wears the same hat):
    // construction = the yellow hard hat, deputy = the khaki campaign hat with
    // the star, soldier = the olive patrol cap, pilot = the navy captain's cap
    // (pairs with the Captain's Stripes uniform jobFit casts).
    // The staged rifleman receives his actual cap and helmet together from
    // the tailor. Avoid cutting his hair to a temporary patrol cap first.
    const issueHat = opts._postRig && opts.archetype === "soldier" && opts.job === "soldier" && CBZ.cityOutfitFor && CBZ.cityRecolorRig;
    const jobHat = issueHat ? null : HAT_BY_JOB.find((h) => h[0].test(opts.job || "")) || null;
    const capCol = jobHat ? jobHat[1] : null, capKind = jobHat ? jobHat[2] : undefined;
    // stashed on the ped below (_longHair) so schedule.js's ledger can persist
    // this roll — otherwise a woman who despawns and re-deals comes back bald.
    const longHair = gender === "f" && r() < 0.6;
    /* AGE — the one field that turns this rig into a child ---------------
       DETERMINISM: this deliberately takes NO new draw on `r`. CLAUDE.md
       forbids adding draws to a shared stream (order-fragile: every later
       appearance roll would shift), so age arrives from the CALLER — the
       family/birth sim, which is the only thing that should be deciding a
       person's age anyway. Omit it and you get an adult, exactly as before.

       A child is NOT `scale.setScalar(0.62)` any more. entities/character.js
       builds a real body from the age: big head on a short torso, legs that
       are ~37% of a toddler's height against ~48% of an adult's, a pot belly,
       no neck, a wide-based toddle. See CBZ.childBodyAudit(). */
    const ageYears = (opts.age != null && isFinite(opts.age)) ? Math.max(0, +opts.age) : null;
    const childAge = CBZ.charBands ? CBZ.charBands.CHILD_ADULT_AGE : 18;
    const isChild = ageYears != null && ageYears < childAge;
    /* Grey (HAIR[3]) and white (HAIR[5]) are a THIRD of the flat HAIR pool, so
       a uniform pick put a full head of grey on every third twenty-year-old
       and — now that children exist — on toddlers. Reshaped over the SAME
       single draw: the four natural tones dominate (globally ~75-80% of heads
       are black/dark brown), grey/white are adults-only.
       DRAW ORDER IS UNCHANGED — this is still exactly one r() consumed at the
       exact position `pick(HAIR, r())` used to sit in the literal below.
       Shifting it earlier would re-deal every later appearance roll. */
    const NATURAL_HAIR = [0, 1, 2, 4];      // dark brown, brown, black, auburn
    let greyed = 0;                         // 1 grey, 2 white
    const hairFor = (roll) => {
      if (!isChild && roll >= 0.88) { greyed = roll < 0.955 ? 1 : 2; return her && CBZ.heritageGrey ? CBZ.heritageGrey(CBZ.heritageHair(her, (roll * 97) % 1), greyed) : HAIR[greyed === 1 ? 3 : 5]; }
      const t = isChild ? roll : roll / 0.88;
      if (profile && (!her || her === "white" || her === "easteuro")) return profile.hair(t);
      if (her && CBZ.heritageHair) return CBZ.heritageHair(her, t);
      const h = HAIR[NATURAL_HAIR[Math.min(3, (t * 4) | 0)]];
      return CBZ.cityHairColorFor ? CBZ.cityHairColorFor(h, skin, (t * 4) % 1) : h;
    };
    // SHORT SLEEVE: the two-segment rig has a real forearm mesh now —
    // makeCharacter paints it skin-colored when shortSleeve is set, which
    // reads as a tee ending mid-bicep and bends correctly at the elbow
    // (the old bolt-on forearm box detached the moment the elbow bent).
    // (on a phone the rig is built on a seed it keeps, so a sleeper's rig can
    // be let go and built again identical: see THE SLEEPER'S RIG below)
    // (somebody with a name has a face of his own, the same every time he is made: opts.rigSeed)
    // One staged post consumes one rig number even if a dozen parts are
    // cold. Keep it separate from opts.rigSeed, which also chooses his look.
    const _faceSeed = opts.rigSeed != null ? opts.rigSeed >>> 0 : DORM_ON || opts._postRig ?
      opts._postRig?.seed ?? ((++_rigSeedN * 2654435761) >>> 0) : null;
    if (opts._postRig) opts._postRig.seed = _faceSeed;
    const _rigSeed = DORM_ON ? _faceSeed : null;
    // (his own number: his cut, his beard, which of his brothers he looks like, whether he is past forty)
    const own = (Math.imul((skin ^ outfit) | 0, 40503) ^ Math.imul((roll * 65536) | 0, 2654435761) ^ (opts.rigSeed | 0) ^ Math.imul(String(opts.name || "").length + 1, 7919)) | 0;
    const her = from ? from.heritage : CBZ.heritageLike ? CBZ.heritageLike(skin, null, own, told ? [told] : demo?.home) : null;
    const _look = {
      legs: pick(PANTS, r()), torso: outfit, collar: outfit, arms: outfit, skin, hair: hairFor(r()),
      shoes: r() < 0.3 ? 0xd8d8d8 : 0x2b2b2b, cap: capCol, capKind: capKind, shortSleeve: shortSleeve,
      build: gender === "f" ? "f" : "m", longHair,
      heritage: her || undefined, face: (own >>> 8) % 61,
      // ONE FIELD is the whole child adoption. character.js reads it and builds
      // the body; null/absent = the adult rig, byte-identical to before.
      age: ageYears,
    };
    if (gender === "m" && !isChild && !opts.guard && opts.beard === undefined && CBZ.cityBeardFor) _look.beard = CBZ.cityBeardFor({ seed: own, heritage: her, sex: gender, job: opts.job, cop: !!opts.cop, kind: opts.kind });
    /* GREY HAIR IS OLD. One grown-up in eight got a grey or a white head on the
       body and the face of a thirty-year-old: nobody in the city was old, though
       the rig has an older body (torsoSpec `elder`) and the near face a skin for
       it. The roll that greyed him is the one that says so; no draw of its own.
       One build for them all: two shapes more in the whole city, not sixteen. */
    if (opts.physique) _look.physique = opts.physique; if (opts.stature) _look.stature = opts.stature;      // (who must be the one you saw from afar: streetlife.js makePooled)
    const elder = !opts.savedFace && ageYears == null && !opts._street && !opts.cop && !opts.guard && !opts.gang && !opts.faction && !opts.isBoss && !opts.swat && (opts.kind || "civilian") === "civilian" && !/soldier|marine|reserv|leave|guard|bouncer|danc|strip|escort|model|student|train|fight|box|paramedic|fire|swat|agent|pilot/i.test(opts.job || "") &&
      [0, 61, 68][greyed];
    // (one grown man or woman in three is past forty, and shows it round the eyes)
    const past40 = !elder && ageYears == null && !opts._street && !opts.savedFace && (own >>> 15) % 100 < 34 && !/danc|strip|escort|model|student|train|cheer/i.test(String(opts.job || "") + " " + (opts.archetype || ""));
    // his cut: what his people, his years and his work wear (city/outfits.js; no draw on `r`)
    _look.hairStyle = opts.hairStyle || (CBZ.cityHairStyleFor ? CBZ.cityHairStyleFor({ seed: own, sex: gender, band: ageYears == null ? "adult" : null, age: ageYears != null ? ageYears : elder || (past40 ? 45 : null),
      job: opts.job, archetype: opts.archetype, cop: !!opts.cop, kind: opts.kind, skin: skin, heritage: her }) : null);
    if (opts.savedFace) Object.assign(_look, opts.savedFace);   // returning from custody, in new clothes
    if (elder) { _look.age = elder; _look.physique = "average"; }
    else if (past40) _look.years = 1;
    // On phone, distant ambient civilians (> recWakeM from spawn eye) skip
    // building the full ~60 KB Three.js rig at boot; a bare holder Group stands
    // on p.pos and rigRebuild() constructs the identical seeded rig on wake.
    let _made1 = null;
    // npclife pre-reset rolls keep the authored venue's exact RNG stream.
    // They never enter the scene or roster and have no rig to rebuild.
    const _rigless = !!opts._preResetRoll || !!(opts._spawnRigless && DORM_ON && !isChild && !opts.gang && !opts.vendor && !opts.cop && !opts.guard && !opts.faction && !opts.isBoss);
    // The card will drain the whole population before any of it draws.
    // Start distant bodies in the exact tier the first visible tick selects.
    // The regular distance check still owns promotion, including a camera
    // change between spawning and the first frame. Mobile protesters already
    // know their first live tier too. Build their actual rig in that tier once
    // instead of cutting a second set of clothes when they start to run.
    const mobEye = opts._mobLod && CBZ.camera?.position;
    const eye = mobEye || (CBZ.cardUp === 1 && g.mode === "city" && !opts.later && !opts.allowVisibleSpawn && CBZ.player?.pos);
    const lod = eye && (x-eye.x)**2 + (z-eye.z)**2 > (mobEye ? MOB_LOD_OUT2 : LOD_OUT2) ? 2 : 1;
    // (opts.later: whoever can wait has what is missing for this body cut first, takes nobody now and asks again with the same dice)
    const _kept = opts._postRig && opts._postRig.body;                  // (cut and put together before he was wanted: cityPedSoon)
    if (_kept) { _made1 = _kept; opts._postRig.body = null; }
    else if (opts.later && _faceSeed != null && CBZ.characterTry) { const q = seededRig(_faceSeed, _look, true, lod); if (typeof q === "function") { opts.later(q); return null; } _made1 = q; }
    const ch = _rigless ? null : _made1 || (_faceSeed != null ? seededRig(_faceSeed, _look, false, lod) : makeCharacter(_look, lod));
    const _grp = _rigless ? new THREE.Group() : ch.group;
    _grp.position.set(x, 0, z);
    _grp.rotation.y = r() * 6.28;
    // Leg length relative to the adult rig, floored so a baby that somehow ends
    // up walking still creeps rather than freezing. Derived from the profile the
    // rig was actually built from, so it can never drift out of sync with it.
    const _pf = ch && ch.profile;
    const legSpeedMul = (_pf ? Math.max(0.28, (_pf.legUp + _pf.legLo) / 0.95) : 1) * (elder ? 0.80 : 1);
    const trade = !!opts.name && JOBNAME.test(opts.name);
    const nm = (!trade && opts.name) || (demo && demo.name) || name(trade ? CBZ.seedStream("name:" + opts.name + ":" + Math.round(x) + ":" + Math.round(z)) : r, gender, her, own);
    // Identity is read through the aim dossier / interaction UI. Never attach
    // a name, job, bounty or level board to a living person's skeleton.
    const tag = null;
    let aggr = opts.aggr != null ? opts.aggr : rollAggr(ag.meanCivilian != null ? ag.meanCivilian : 0.24, ag.spreadCivilian);
    // ---- THE NEIGHBORHOOD NIGHTMARE: ~1 ped per city is a violent, NON-gang
    //      crook packing an AK-47. WHY: the status rifle can't only live on gang
    //      muscle — a lone psycho with a banana mag is the block's boogeyman, a
    //      walking jackpot (drop him, take the rifle where he falls) priced in
    //      real risk (the AK's punchier NPC fire profile). His LEVEL read jumps
    //      via level.js's HEAVY map ("AK-47") + the crazy-eyes aggr bonus, so the
    //      street can SEE this one is different before he proves it. ----
    const nightmare = !opts.gang && !opts.vendor && !opts.isFamily &&
      opts.archetype == null && opts.armed == null && opts.weapon == null && r() < 0.007;
    if (nightmare) aggr = Math.max(aggr, 0.89 + r() * 0.08);   // ≥ violent band — full agency
    // WHO this ped is drives WHAT they carry. A boss/dealer carries mobster-tier
    // cash; a rare well-dressed ped is a secret tycoon or affluent WHALE. Resolve the
    // effective archetype + affluent tier + final wealth FIRST so cash/valuables/bounty all agree.
    let archetype = opts.archetype || "resident";
    let affluent = !!opts.affluent;
    let mWealth = wealth;
    // gang members carry crew-tier money + ice: the BOSS reads boss-tier (set via
    // opts.isBoss/rank, or the "gang boss" job gangs.js stamps before flipping the
    // flag post-construct), made men mobster-tier, the rest dealer-tier. Dealers
    // (anywhere) carry dealer-tier. This drives the cash + valuables (chain/watch).
    const _madeJob = /\b(lt|enforcer)\b/i.test(opts.job || "");   // gangs.js stamps "gang lt"/"gang enforcer"
    if (opts.isBoss || opts.rank === "boss" || opts.job === "gang boss") archetype = "boss";
    else if (opts.archetype === "dealer") archetype = "dealer";
    else if (opts.gang) archetype = (opts.rank === "lt" || opts.rank === "enforcer" || _madeJob) ? "mobster" : "dealer";
    if (opts.archetype == null && !opts.gang && !opts.vendor) {
      // a small slice of the visibly well-off become RARE jackpot whales.
      const rare = rollRareArchetype(archetype, wealth, r);
      if (rare) {
        if (rare.archetype) archetype = rare.archetype;
        if (rare.affluent) affluent = true;
        mWealth = rare.wealth;
      }
    }
    // CANONICAL WARDROBE (outfits.js): people whose POSITION dictates their
    // cloth dress the part — a street tycoon wears the actual tux (not a
    // random bright shirt under a bow tie), mobsters wear suits, dealers
    // tracksuits, dock workers hi-vis. A role record wins over a raw spawn tint;
    // the tint still wins when the role caster deliberately has no answer.
    // The RECORD rides along so clothes.js can paint the garment structure
    // (lapels/badge/apron) onto the rig, not just tint it; everybody else
    // gets the painted STREET BASICS pass (collar line/print/waistband) so
    // even a nobody isn't a single flat slab. NOTE: spawn-time dressing only —
    // post-spawn identity rewrites (crowd promotion, schedule deal-ins, the
    // hour recast) re-dress through outfits.js's wraps (the grey-tycoon fix).
    // PLAIN CIVILIANS (CBZ.CONFIG.CITY_PLAIN_CIVVIES, default on): an ordinary
    // person — no role uniform, no gang, no business/tycoon identity — stays
    // PLAIN. The rig is already built with a solid shirt (the SHIRT palette) +
    // trouser legs, so "plain" means we DON'T lay the painted street-basics
    // canvas over it. Role peds get their painted uniform (cityOutfitFor →
    // recolorRig paints it); gang peds get a solid shirt + a bandana MESH;
    // business/tycoon get a composed blazer/shirt/tie (or the apex tux). Flip
    // the flag false to bring the painted basics seams back for nobodies.
    const _ahead = opts._postRig && opts._postRig.dry ? opts._postRig : null;       // (nobody is to be minted yet: his body and what he will wear, madeSteps)
    const _plain = !CBZ.CONFIG || CBZ.CONFIG.CITY_PLAIN_CIVVIES == null || !!CBZ.CONFIG.CITY_PLAIN_CIVVIES;
    let _castFit = null, _deferredFit = null, _tailorFit = null;
    // ONE PERSON, ONE WARDROBE: dealt off his colours and his name (off the colours
    // alone fifteen men of a crew were one man), kept in the record for every
    // later re-dress (outfits.js pedSeed). No draw on the random stream.
    let fitSeed = (castSkin ^ outfit) | 0; for (let i = 0; i < nm.length; i++) fitSeed = (Math.imul(fitSeed, 31) + nm.charCodeAt(i)) | 0;
    // (opts.asHeIs: he is there already and has his clothes on, net/networld.js takeStreet)
    if (CBZ.cityOutfitFor && CBZ.cityRecolorRig && !opts.asHeIs) {
      // age/band ride along so the wardrobe can refuse to put a four-year-old
      // in a tailored suit or a hi-vis work vest. Absent = adult, as before.
      const cast = CBZ.cityOutfitFor({ archetype, affluent, job: opts.job, nation: opts.nation, rank: opts.milRank, gang: opts.gang, isBoss: opts.isBoss, crewRank: opts.crewRank, vendor: opts.vendor, rng: r, seed: fitSeed, sex: gender, age: ageYears, band: (ch && ch.band) || "adult", shirt: outfit }), fit = named && named.colors ? named : cast;
      if (_ahead) { _ahead.lod = lod; _ahead.body = ch; _ahead.fit = fit && fit.colors ? fit : null; return null; }
      if (fit && fit.colors) {
        if (ch && _kept && opts._postRig.dressed === fit.id) opts._postRig.dressed = null;      // (he has it on)
        else if (ch && tailored(opts)) _tailorFit = fit;
        else if (ch) CBZ.cityRecolorRig(ch, fit.colors, fit);
        else _deferredFit = fit;
        _castFit = fit.id;                          // stamped on the ped below (redress revert read)
      }
      // NOT a role/gang/business identity → ordinary civilian. Painted basics
      // ONLY when the plain switch is off (the old "nobody is a flat slab" look);
      // the painted pass repaints ARMS, so skip it on short-sleeve bodies so the
      // bare forearm survives.
      else if (ch && !opts.outfit && !_plain && CBZ.cityApplyClothes && !shortSleeve) CBZ.cityApplyClothes(ch, { id: "basics", colors: { torso: outfit } });
    }
    if (_ahead) { _ahead.lod = lod; _ahead.body = ch; return null; }
    // cash: econ.rollCashFor(archetype, wealth, r) when present, else a who-aware
    // fallback (boss/tycoon fat, dealer big, ordinary modest). Guarded per contract.
    const econOpts = affluent ? { affluent: true } : null;
    let cash = opts.cash != null ? opts.cash
      : (econ && econ.rollCashFor ? econ.rollCashFor(archetype, mWealth, r, econOpts) : fallbackCashFor(archetype, mWealth, r, affluent));
    /* E4 CIRCULATION (sim/npcecon.js) — THE SPAWN-SIDE MONEY PRINTER.

       The comment here used to claim this "closes the robbery money-printer
       (strip-mine a district and its FUTURE spawns carry less)". It closed it
       for RESIDENTS AND NOBODY ELSE: the gate was `archetype === "resident"`,
       so every tycoon, mobster, dealer, affluent whale, tourist and panhandler kept
       spawning with cash minted straight out of economy.js's rollCashFor, and
       a district you had stripped to the floor went on producing them at full
       richness forever. Same fault class the ransom had, one layer down.

       THE FIX IS NOT TO WIDEN THE GATE. drawCash hands back the district+class
       cohort MEAN, so giving it to a tycoon would flatten him to cohort-average
       and delete the archetype spread rollCashFor exists to build — the whole
       point that "a rare tycoon is walking around with a Richard Mille".
       Instead: THE ARCHETYPE KEEPS ITS SHAPE, THE COHORT SUPPLIES ITS SCALE.
       Roll exactly as before, then multiply by the district's own depletion
       ratio, so a panhandler stays a panhandler and a tycoon stays a tycoon
       while both get poorer on a block that has been worked over.

       ONE-SIDED ON PURPOSE (min(1, health)): cohort wallets bank ~25% of
       income every hour, so health drifts UP over a long session and a
       two-sided multiplier would quietly become a printer of its own — the
       exact thing being closed. Strip-mining makes people poorer; hoarding
       does not make them richer. Carried cash is a habit, not a savings graph.

       DAY ONE IS BYTE-IDENTICAL: spawnCityPeds() resets npcEcon immediately
       before this runs, so a fresh world has health exactly 1.0 and the
       multiplier is exactly 1. Nothing changes until somebody is robbed.

       DETERMINISM: districtHealth() draws no rng, and the resident branch below
       still consumes exactly the one r() that drawCash always consumed, under
       exactly the same conditions — no draw added, none removed, order
       unchanged. Degrade-safe: no npcEcon -> the roll stands as it was. */
    let _cashScaled = false, _cashDk = null;
    if (opts.cash == null && CBZ.npcEcon && econ && econ.districtAt) {
      _cashDk = econ.districtAt(x, z);
      if (archetype === "resident" && !affluent && CBZ.npcEcon.drawCash) {
        // A RESIDENT IS THE COHORT. Not a roll to be scaled — the cohort's own
        // live per-head mean IS the honest answer for the majority archetype,
        // and this path is unchanged from the day it shipped.
        const drawn = CBZ.npcEcon.drawCash(_cashDk, mWealth, r);
        if (drawn != null) { cash = drawn; _cashScaled = true; }
      } else if (CBZ.npcEcon.districtHealth) {
        const health = CBZ.npcEcon.districtHealth(_cashDk);
        if (health >= 0) { cash = Math.max(1, Math.round(cash * Math.min(1, health))); _cashScaled = true; }
      }
    }
    // measurable, not asserted: takeAudit().spawnMinted is the count of rolled
    // spawns that had a cohort to answer to and were NOT scaled by it.
    if (opts.cash == null && CBZ.cityTakeSpawn) { try { CBZ.cityTakeSpawn(_cashDk, _cashScaled); } catch (e) {} }
    // valuables: array of item NAMES this ped carries (watch/ring/chain/etc). Most
    // people none/Phone; the whales carry a luxury jackpot. Guarded per contract.
    const valuables = opts.valuables != null ? opts.valuables
      : (econ && econ.rollValuables ? (econ.rollValuables(archetype, mWealth, r, econOpts) || []) : fallbackValuables(archetype, mWealth, r, affluent));
    let loot = opts.loot || null;
    if (!loot && econ && r() < (mWealth > 0.7 ? 0.6 : 0.22)) loot = econ.randomLoot(mWealth > 0.7);
    // BOUNTY: a rare ped is a wanted fugitive worth $ paid to YOU on their death.
    // Skip vendors/gang/explicit spawns (those identities are fixed elsewhere).
    let bounty = opts.bounty || 0, bountyTag = opts.bountyTag || null;
    if (!bounty && !opts.gang && !opts.vendor && opts.archetype == null) {
      const b = rollBounty(r);
      if (b) { bounty = b.bounty; bountyTag = b.tag; }
    }
    // Concealed carry is a possession roll, not a temperament roll. A meek
    // civilian can own a gun and a violent civilian can still be empty-handed. The
    // street is HEAVILY armed now (mass-shooting energy): a real share of people are
    // packing — a fugitive nearly always is, and the rich more often.
    const armed = nightmare || (opts.armed != null ? opts.armed
      : (bounty > 0 ? r() < 0.85 : r() < (0.14 + mWealth * 0.10)));
    // a RARE jackpot archetype (tycoon/billionaire) isn't part of the castTraits
    // vocabulary — pin it so the trait roll can't wash it back to a plain resident.
    // An affluent whale pins to "professional" (real white-collar class, no gimmicky
    // label) so the r() stream stays aligned and they never get recast as a mechanic.
    const rareArch = (archetype === "tycoon" || archetype === "billionaire") ? archetype : (affluent && archetype === "resident" ? "professional" : null);
    const traits = CBZ.castTraits ? CBZ.castTraits.rollCity(r, {
      aggr, archetype: rareArch || opts.archetype, job: opts.job, behavior: opts.behavior,
      reactivity: opts.reactivity, drugUser: opts.drugUser,
    }) : {};
    // ROLES EVERYWHERE: "between jobs" used to be a fat slice of the street — an
    // aimless mass with no commute, no post, no read. Nearly everyone works now:
    // a plain resident who rolled jobless is RE-DEALT into one of the trades the
    // city actually has counters/lots for (CBZ.cityJobs maps every one of these
    // to a workplace, schedule.js runs its shift, outfits.js dresses the ones
    // with a uniform read — all through the existing spawn chokepoints). A thin
    // genuinely-jobless remainder survives so "between jobs" still exists as a
    // life, not a bug. Street archetypes (tweaker/hustler/dealer) keep their
    // hustle — only the resident mass is recast. Deterministic from the stream.
    let job = traits.job || opts.job || "between jobs";
    if (affluent && !opts.job) {
      job = AFFLUENT_JOBS[Math.abs((castSkin ^ outfit) | 0) % AFFLUENT_JOBS.length];
    }
    let jobRecast = false;
    if (job === "between jobs" && !opts.gang && !opts.vendor && !opts.asHeIs &&
        (traits.archetype || opts.archetype || "resident") === "resident" && r() < 0.85) {
      job = JOB_RECAST[(r() * JOB_RECAST.length) | 0];
      jobRecast = true;
    }
    // A CHILD HAS NO TRADE: births.js leaves `job` empty and level.js titles him
    // by his age, and yet both rolls above dealt him one (a baby in a sleepsuit
    // was a street vendor), with an addict's share on top. The rolls stay, so
    // nothing after them on the stream moves; what they said does not.
    if (isChild) { job = opts.job || null; jobRecast = false; traits.drugUser = !!opts.drugUser; }
    // MILITARY RANK: a soldier-costumed ped (island base troops, biome guards —
    // anyone cast with the soldier/military job that paints the camo + olive cap)
    // gets a real rank so level.js reads "Lv.36 Lieutenant", not "Civilian".
    // Keyed off opts.job (the same signal that chose the costume) so the stripes
    // always match the uniform. See §A UNIT IS A PYRAMID above for why this is a
    // roster slot and no longer a probability ladder.
    let milRank = null;
    // (a gang's "soldier" is a gang rank, city/gangs.js job "gang soldier":
    // no army stripes, and he is not one of Fort Brandt's men)
    if (/soldier|military|marine/i.test(opts.job || "") && !/^gang\b/i.test(opts.job || "")) {
      const mr = r();                 // ONE draw, in the exact place the old one was
      // A SOLDIER ON LEAVE IS NOT IN THIS UNIT'S CHAIN OF COMMAND. He is a
      // professional the city casts at random (see the rare-archetype pass
      // below), so he must never consume a garrison slot — otherwise the first
      // one built anywhere becomes the General of a base he has never seen.
      milRank = /leave|reserv/i.test(opts.job)
        ? (mr < 0.78 ? "private" : "corporal")
        : milSlotRank(_milSlot++);
    }
    // Any body minted after Play is already live ALWAYS starts hidden and is
    // revealed on the same frame by the post-camera always(95.5) pass ONLY when
    // strictly outside this frame's final POV (eliminates stale-camera pop-ins).
    const spawnHidden = !opts.allowVisibleSpawn && g.state === "playing" &&
      CBZ.CONFIG && CBZ.CONFIG.NPC_SPAWN_HIDE !== false;
    const ped = pedRecord({
      char: ch, group: _grp, pos: _grp.position, name: nm, gender,
      // AGE is a first-class field on a person now. `child` is the fast read
      // every other system wants (systems/childsafe.js seals a child's hp
      // against all ~32 raw `.hp -=` sites off exactly this). Adults carry
      // ageYears null and child false — nothing downstream changes for them.
      ageYears: elder || ageYears, child: isChild, band: (ch && ch.band) || "adult",
      _longHair: longHair, // W5: persisted by schedule.js's ledger (deal-in restores it)
      tag, outfit, skin, kind: opts.kind || "civilian", milRank, _wornOutfit: named, _named: named,       // (_named: his own; city/agency.js asks whether somebody has changed clothes with him)
      aggr, wealth: mWealth, valuables, bounty, bountyTag, affluent,
      archetype: rareArch || traits.archetype || opts.archetype || "resident",
      job,
      behavior: traits.behavior || opts.behavior || null,
      reactivity: traits.reactivity != null ? traits.reactivity : aggr,
      drugUser: !!traits.drugUser, erratic: traits.erratic || 0, tweakT: 1 + r() * 4,
      hp: opts.hp || 100, maxHp: opts.hp || 100, dead: false, deadT: 0, ko: 0,
      cash, loot, looted: false, robbed: false,
      armed, weapon: opts.weapon || (armed ? (nightmare ? "AK-47" : "Pistol") : null),
      ammo: armed ? (nightmare ? 60 + ((r() * 31) | 0) : 30) : 0, shootCD: 0,
      npcHeat: 0, npcWanted: 0, offenseT: 0, witnessSev: 0, deadLoot: null,
      gang: opts.gang || null, guard: opts.guard || null, faction: opts.faction || null,
      partner: null, family: null,
      // FAMILY OF A POWER: when this ped is the spouse/kin of a gang BOSS (or other
      // important head), social.js links them and stamps protectGang = the head's
      // gang id + protectedBy = the head ped. Harming them enrages that whole crew
      // (cityFamilyHarmed below). isFamily marks them as a protected family member.
      protectGang: opts.protectGang || null, protectedBy: opts.protectedBy || null, isFamily: !!opts.isFamily,
      // persistent ROUTINE lots (assigned lazily by scheduledGoal; re-validated
      // against the live arena so a stale ref from a recycled body self-heals).
      _home: null, _work: null,
      // A CHILD MUST NOT WALK AT ADULT SPEED. This is not a nicety: the rig's
      // cadence is speed ÷ stride, and a child's stride is short (a toddler's is
      // ~20% of an adult's), so an adult-speed toddler would blur its legs into
      // a sewing machine. Scaling speed by the body's actual leg length keeps
      // cadence in the real range (~175 steps/min for a new walker vs ~115
      // adult) and, incidentally, makes children easy to outwalk and hard to
      // lose track of. Adults multiply by 1 — unchanged.
      baseSpeed: (1.5 + r() * 1.0) * legSpeedMul, speed: 0,
      // context-steering hysteresis (Builder B): last frame's chosen unit steer
      // dir, fed back into cityNav.contextSteer so the heading doesn't jitter
      // frame-to-frame (the doc's "global hysteresis" — no per-behaviour state).
      _prevSteerX: 0, _prevSteerZ: 0,
      target: new THREE.Vector3(x, 0, z), finalGoal: null, path: null,
      pause: 0, state: "walk", fear: 0, callT: 0, alarmed: 0,
      // SNITCH trait: how readily this person rats. Most people mind their own
      // business; a rare hardwired snitch rats anywhere, fast. Gang members keep
      // omerta (low). Reactions read this in the witness-decision logic below.
      snitch: opts.snitch != null ? opts.snitch : (opts.gang ? r() * 0.18 : (r() < 0.12 ? 0.7 + r() * 0.3 : r() * 0.45)),
      // witness-report state machine (decide → phone/run → land). Owned here.
      reportState: null, reportT: 0, reportTarget: null, phoneSprite: null,
      // social-reaction cadence so a ped reacts to YOU at most every few seconds
      reactCD: 0,
      rage: null, mem: null, attackCD: 0, enterT: 0, chatT: 0,
      vendor: opts.vendor || null, slice: (r() * 8) | 0, isPlayer: false,
      // the cast outfit id this body was dressed in at spawn (a uniform/gang/
      // business fit), so outfits.js redressPed knows to strip cast paint when
      // the body later reverts to an ordinary civilian. null = plain civilian.
      _castFit: _castFit, _fitSeed: fitSeed,
      _spawnHidden: !!spawnHidden,
      _rigSeed: _rigSeed,
    });
    if (ped._spawnHidden) ped.group.visible = false;
    // CHILDREN ARE NOT TARGETS. systems/childsafe.js seals a protected record's
    // `hp` so the ~32 raw `.hp -=` sites scattered through combat, police,
    // gangs, predators and physics cannot drain it — no per-weapon special
    // case, no parallel health table. Adults are a no-op; if childsafe never
    // loaded, this line vanishes. Called here as well as from childsafe's own
    // cityMakePed wrapper so a ped is protected from the frame it exists,
    // whatever the script load order turns out to be.
    if (isChild && CBZ.childSafeSeal) CBZ.childSafeSeal(ped);
    if (ped.vendor) ped.kind = "vendor";
    // FUGITIVE flavor: re-label a wanted ped so the tag reads as a recognizable
    // mark ("☠ WANTED · Marcus V." / "☠ WANTED TERRORIST · …"). Cheap: rebuild the
    // one sprite once at spawn. Pure cosmetic — the bounty itself is the payoff.
    if (ped.bounty > 0 && ped.tag && CBZ.makeLabelSprite) {
      const label = "" + (ped.bountyTag || "WANTED") + " · " + nm;
      const old = ped.tag;
      const ns = CBZ.makeLabelSprite(label);
      if (ns) {
        ns.position.copy(old.position); ns.scale.copy(old.scale); ns.scale.x *= 1.35; ns.visible = false;
        if (old.parent) old.parent.remove(old);
        ch.group.add(ns); ped.tag = ns;
      }
    }
    ped._made = { look: _look, seed: _faceSeed };          // (what he was built from: net/networld.js builds him again on another player's machine)
    if (_tailorFit) { if (ped._spawnHidden || opts._street) tailor(ped, _tailorFit); else CBZ.cityRecolorRig(ch, _tailorFit.colors, _tailorFit); }
    // The mobile crowd scheduler owns this tier from creation. No
    // duplicate handoff through facial.js or a queued swap on first sight.
    if (mobEye && ch) { ped._handLod = _kept ? opts._postRig.lod : lod; ch._lodExt = true; }
    if (_rigless) {
      ped._rigRel = { fresh: true, look: _look, fit: _deferredFit, shortSleeve: shortSleeve, plain: _plain, outfit: outfit, jobRecast: jobRecast, noOutfit: !opts.outfit };
    } else {
      if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(ped);
      if (CBZ.gait && CBZ.gait.expect) CBZ.gait.expect(ch);
      // a recast trade with a UNIFORM read (guard greys, vendor apron) dresses
      // the part through the one chokepoint — the spawn paint above ran off
      // opts.job, which predates the recast. Only the jobs outfits.js actually
      // recognizes repaint; the rest keep their street basics (no double pass).
      if (jobRecast && /security|guard|vendor/i.test(job) && CBZ.cityRedressPed) {
        const f = ped._spawnHidden && tailored(opts) && CBZ.cityFitNow ? CBZ.cityFitNow(ped) : null;
        if (f && f.colors) CBZ.cityTailor(ped, f); else CBZ.cityRedressPed(ped);
      }
      if (ped.armed && !ped._tailorJ && CBZ.gunSoon) CBZ.gunSoon(ped);
    }
    if (CBZ.madeNow) CBZ.madeNow(ped);
    return ped;
  }
  // Spread a cold actor across updates. A retry must see the same face, build,
  // clothes and RNG draws. Only the last attempt posts anyone to the world.
  // The owner can discard the iterator if the boat or mission disappears.
  // (rig: { body, fit, dressed }. again(): spawn once more with the same dice and nobody minted, -> what was missing for him, or null)
  function* madeSteps(rig, again) {
    rig.dry = true;
    for (let n = 0; n < 60; n++) {
      const cut = again(); if (!cut) break; yield;
      if (cut.steps) yield* cut.steps(); else cut(); yield;
    }
    const f = rig.fit, ch = rig.body; if (!ch || !f || !CBZ.cityDressSteps) return;
    yield; yield* CBZ.cityDressSteps(ch, f.colors, f); rig.dressed = f.id;      // (his clothes too: whoever is posted in sight was dressed in the step he was minted, 100 to 450 ms)
  }
  CBZ.cityPedSteps = function* (rng, spawn, more) {          // (more(ch): a generator for whatever else he will put on)
    const draws = [], budget = 5, rig = {};
    let cut, cursor;
    function roll() { if (cursor === draws.length) draws.push(rng()); return draws[cursor++]; }
    const stage = { _postRig: rig, later(work) { cut = work; } };
    let until = performance.now() + budget;
    try {
      for (const _ of madeSteps(rig, () => { cursor = 0; cut = null; spawn(roll, stage); return cut; })) if (performance.now() >= until) { yield; until = performance.now() + budget; }
      if (more && rig.body) for (const _ of more(rig.body)) if (performance.now() >= until) { yield; until = performance.now() + budget; }
      rig.dry = false; cursor = 0;
      return spawn(roll, { _postRig: rig });
    } finally {
      // The final spawn consumes rig.body. An interrupted fitting can
      // already have registered an entire face and watch off the scene.
      if (rig.body && !rig.body.group?.parent) rigGone(rig.body);
    }
  };

  /* THE SAME FOR WHOEVER ASKS ON A BEAT (a shop that wants its clerk, a gate its sentry): each made his man whole in the step he found the
     place empty, 60 to 170 ms, and three of them in one step where three were missing. H is the asker's own note, an empty object he
     keeps with the place. spawn(roll, stage) ends in makePed, with `stage` among the options and roll() for the dice, and nothing is
     done with nobody. -> the man, or null: he is being made, ask again on the next beat (H.J: he is at it; else there is nobody to be
     had). What is asked for the second time is the same man, and he is there already. */
  /* AND WHAT NOBODY ASKS FOR ANY MORE (you have driven on) leaves the line after thirty seconds of steps: a hundred of them stood
     there before whoever was wanted. The dice stay: who comes back meets the same man. Who is done is kept for the asker. */
  const ASKED = new Set();
  CBZ.cityPedLetGo = function (H) {
    ASKED.delete(H); if (H.J) H.J.drop();
    const b = H.rig && H.rig.body; if (b && !(b.group && b.group.parent)) rigGone(b);
    H.J = H.rig = null;
  };
  CBZ.onAlways(97.4, function () { if (CBZ.waited) for (const H of ASKED) if (!H.J || H.J.done) ASKED.delete(H); else if (CBZ.waited() - H.askedAt > 30000) CBZ.cityPedLetGo(H); });
  CBZ.cityPedSoon = function (H, rng, spawn) {
    if (CBZ.waited) H.askedAt = CBZ.waited();
    if (H.J && !H.J.done) {
      // (somebody stands there and asks for him: behind a town that was still being built he came half a minute late)
      const w = H.askedAt - H.since; if (w > 700) H.J.first(8, w > 2500 ? -1 : 0);
      return null;
    }
    const draws = H.draws || (H.draws = []); let cursor = 0, cut = null;
    const roll = function () { if (cursor === draws.length) draws.push(rng()); return draws[cursor++]; };
    if (!H.J && CBZ.inPieces && CBZ.characterTry && !CBZ.cardUp && g.state === "playing") {
      const rig = H.rig = {}, stage = { _postRig: rig, later: function (w) { cut = w; } };
      H.J = CBZ.inPieces(madeSteps(rig, function () { cut = null; cursor = 0; spawn(roll, stage); return cut; }), { name: "somebody for a post", near: true }); H.since = H.askedAt; ASKED.add(H);
      return null;
    }
    const rig = H.rig || {}; rig.dry = false;
    H.J = H.rig = H.draws = null;
    return spawn(roll, { _postRig: rig });
  };

  CBZ.cityMakePed = makePed;        // used by gangs.js / social.js
  CBZ.cityCastFor = function (d, r) { return castForDistrict(d, r || rng); };   // world/island_people.js: who a district puts on its street
  CBZ.cityMintName = name;          // W12: exposed so births.js can mint a gendered
                                     // first name, then swap in a parent's surname.

  // ---- NPC DRIP: an NPC's visible STATUS, read by club.js's bouncer ---------
  // The velvet rope only works if MOST people fail it. cityPedDrip(ped) scores a
  // ped from WHO THEY ARE — wealth + archetype + the jewellery/valuables they
  // visibly carry — so an ordinary/poor ped lands well UNDER CBZ.CITY.CLUB_DRIP
  // (turned away) and only the visibly-rich (tycoon/affluent/boss, iced out)
  // clear it. Tuned against the same wearable drip values economy.js uses for the
  // player, so the line reads consistently with the player's own fit.
  //
  // Distribution intent (CLUB_DRIP 30 / VIP_DRIP 70):
  //   • a plain resident (wealth ~0.2-0.5, no ice)  → ~5-13   (REJECTED)
  //   • a well-off generic (wealth ~0.85, a Rolex)  → ~25-35  (borderline)
  //   • a dealer/mobster w/ a gold chain            → ~22-34
  //   • a tycoon/affluent/boss w/ luxe valuables    → ~45-80+ (clears, often VIP)
  //
  // Cheap + deterministic: the result is cached on ped._drip (keyed to the
  // valuables list length so a re-roll / loot change re-computes). Pure read —
  // no allocation on the hot path, safe to call from the club's per-frame line.
  const ARCH_DRIP = {
    // visibly elite — a fit + ice that reads RICH on sight
    tycoon: 22, billionaire: 26, mobwife: 24, "mob-wife": 24,
    bosswife: 22, kingpinwife: 24, tycoonwife: 22, heiress: 20, richwoman: 18, "rich woman": 18,
    boss: 16, underboss: 14, kingpin: 16, capo: 11, made: 11, exec: 18,
    // street money — some flash, not velvet-rope flash
    mobster: 8, dealer: 7, trapper: 7, merchant: 6, tourist: 4,
  };
  // valuables with no `drip` field still read as status: a luxe watch / necklace
  // on a ped is obviously money. Give the big-ticket non-drip valuables a flat
  // status bump (their pawn `value` is huge; we don't want a linear blowup).
  function valuableDrip(name) {
    const econ = CBZ.cityEcon; if (!econ || !name) return 0;
    const it = econ.ITEMS && econ.ITEMS[name];
    if (!it) return 0;
    if (it.drip) return it.drip;                 // Gold Chain 7, Rolex 14, Diamond Ring 10 …
    if (it.tag === "valuable") {
      if (it.luxe) return 16;                    // AP / Patek / Engagement Ring etc. — obvious wealth
      if (it.value >= 30000) return 10;          // Tennis Bracelet, Designer Bag tier
      if (it.value >= 3000) return 5;            // Omega, Gold Bar tier
      if (it.value >= 300) return 1;             // Phone/Laptop — barely registers
    }
    return 0;
  }
  CBZ.cityPedDrip = function (ped) {
    if (!ped) return 0;
    const vals = ped.valuables;
    const vKey = vals ? vals.length : 0;
    // cache: recompute only if uncached or the valuables count changed (a robbery
    // strips ice → the ped reads poorer next time).
    if (ped._drip != null && ped._dripKey === vKey) return ped._drip;
    const base = (CBZ.CITY && CBZ.CITY.BASE_DRIP) || 4;
    const w = ped.wealth != null ? ped.wealth : 0.4;
    // wealth curve: super-linear so the poor stay LOW and the rich pull ahead.
    // w=0.3 → ~2, w=0.5 → ~5, w=0.85 → ~14, w=1.0 → ~20.
    let d = base + Math.round(w * w * 20);
    d += Math.max(ARCH_DRIP[ped.archetype] || 0, ped.affluent ? 20 : 0);
    if (vals) for (let i = 0; i < vals.length; i++) d += valuableDrip(vals[i]);
    if (d < 0) d = 0;
    ped._drip = d; ped._dripKey = vKey;
    return d;
  };

  // ============================================================
  //  DISTRICT CASTING — WHO walks WHERE. The district field (config CITY.
  //  districts via world.js) decides both density AND casting so each
  //  neighbourhood has a personality the player can WORK: downtown carries
  //  tourists + secret whales (loud money — marks, witnesses, cops); the
  //  docks carry workers (quiet — gang business); the projects carry
  //  dealers/runners (sparse but volatile — dark money). Pure opts for
  //  makePed; the brain is untouched. Deterministic from the rng stream.
  // ============================================================
  function castForDistrict(d, r) {
    if (!d) return {};
    const opts = {};
    const ag = A0();
    // wealth: blend the global rich-skew with the district's street wealth so
    // downtown reads moneyed and the projects read broke (drives valuables,
    // rollRareArchetype whales, drip — every money system downstream).
    opts.wealth = Math.max(0.02, Math.min(1, richWealth(r) * 0.55 + d.wealth * 0.6 + (r() - 0.5) * 0.12));
    if (d.kind === "core") {
      // the strip: gawking tourists on top of the wealth boost (the boost alone
      // makes rollRareArchetype promote more tycoons/affluent whales here).
      if (r() < 0.2) { opts.archetype = "tourist"; opts.job = "tourist"; opts._role = "tourist"; opts.outfit = pick(BRIGHTS, r()); }
    } else if (d.kind === "industrial") {
      // docks/works: shift-workers, modest pockets — thin pickings, few eyes.
      // a slice of the shift is CONSTRUCTION (orange vest + hardhat — the works
      // half of industry), the rest dock/warehouse yellow hi-vis. The OTHER half
      // isn't all clean: the works edge backs onto the rough pocket, so a thin
      // share are corner PREDATORS (a dealer/hustler working the loading-dock
      // shadows) — enough that the industrial fringe reads dicey, not deserted.
      // (Draws ONE r() either way so seeded determinism holds; the night-recast
      // amps it further and is left untouched to avoid double-shifting.)
      const x = r();
      if (x < 0.55) {
        if (x < 0.3) { opts.archetype = "laborer"; opts.job = "construction worker"; }
        else { opts.archetype = "laborer"; opts.job = x < 0.42 ? "dock worker" : "warehouse worker"; }
      } else if (x < 0.62) { opts.archetype = "dealer"; }
      else if (x < 0.68) { opts.archetype = "hustler"; }
      opts.wealth = Math.min(opts.wealth, 0.55);
    } else if (d.kind === "projects") {
      // the rough pocket: broke, quicker to violence, the street economy lives
      // here (dealers/hustlers/users) — quiet money, but it bites back. A higher
      // PREDATOR share than the rest of the city so the projects read genuinely
      // risky even by day (the night-recast pushes it further still). Counts stay
      // flat — this only changes WHO this district's spawns are.
      opts.wealth = Math.min(opts.wealth, 0.3);
      opts.aggr = rollAggr((ag.meanCivilian != null ? ag.meanCivilian : 0.24) + 0.12, (ag.spreadCivilian || 0.2) + 0.06);
      const x = r();
      if (x < 0.20) opts.archetype = "dealer";
      else if (x < 0.36) opts.archetype = "hustler";
      else if (x < 0.46) opts.archetype = "tweaker";
    } else if (d.kind === "commercial") {
      // busy daytime mid: white-collar crowds (wallets + witnesses by day),
      // plus the trades that orbit them — the hospital crowd in scrubs/whites
      // (City Hospital sits in the shop mix; aigoals commutes nurses there),
      // a paramedic between calls, a guard heading to a post.
      const x = r();
      if (x < 0.14) { opts.archetype = "professional"; opts.job = r() < 0.4 ? "accountant" : "office worker"; }
      else if (x < 0.19) { opts.archetype = "professional"; opts.job = r() < 0.62 ? "nurse" : "doctor"; }
      else if (x < 0.215) { opts.archetype = "professional"; opts.job = "paramedic"; }
      else if (x < 0.24) { opts.archetype = "professional"; opts.job = "security guard"; }
    }
    // OCCUPATIONS YOU KNOW ON SIGHT — a thin citywide sprinkle over whoever
    // wasn't cast above, so any block can surface a hardhat off shift, a
    // deputy in from the county, a soldier on leave, a firefighter between
    // calls. Rare by design: uniforms read because most people DON'T wear one.
    //
    // EXTENDED (2026-07-27) with the roster the owner named — "jobs like
    // cashier, taxi driver, … boxer, … cia agent" — plus the two his "etc etc"
    // pointed at: a BODYGUARD is not a security guard (one is attached to a
    // PERSON via power.js, the other posted to a PLACE via security.js, and
    // level.js now titles them differently), and a SERVANT is the household
    // staff every estate in this game was missing.
    //
    // DETERMINISM: this whole block still draws EXACTLY ONE r(). The ladder is
    // re-partitioned, never lengthened with new draws — adding or removing a
    // draw on a shared seeded stream re-deals every subsequent ped in the city
    // (law #12, "NEVER add/remove draws on a shared rng() stream").
    if (!opts.archetype) {
      const x = r();
      if (x < 0.020) { opts.archetype = "laborer"; opts.job = "construction worker"; }
      else if (x < 0.030) { opts.archetype = "professional"; opts.job = "sheriff's deputy"; }
      else if (x < 0.038) { opts.archetype = "professional"; opts.job = "soldier on leave"; }
      else if (x < 0.044) { opts.archetype = "professional"; opts.job = "firefighter"; }
      else if (x < 0.058) { opts.archetype = "merchant";     opts.job = "cashier"; }
      else if (x < 0.068) { opts.archetype = "merchant";     opts.job = "cab driver"; }
      else if (x < 0.074) { opts.archetype = "merchant";     opts.job = "bartender"; }
      else if (x < 0.079) { opts.archetype = "laborer";      opts.job = "janitor"; }
      else if (x < 0.084) { opts.archetype = "merchant";     opts.job = "waiter"; }
      else if (x < 0.088) { opts.archetype = "professional"; opts.job = "flight attendant"; }
      // ATTACHED, not posted: a bodyguard off the clock still reads as one.
      else if (x < 0.091) { opts.archetype = "professional"; opts.job = "bodyguard"; }
      // household staff, out on an errand for a house they do not own.
      else if (x < 0.094) { opts.archetype = "merchant";     opts.job = "housekeeper"; }
      else if (x < 0.096) { opts.archetype = "professional"; opts.job = "chauffeur"; }
      // the fighter the arena packages already stage — off-card, on the street.
      else if (x < 0.098) { opts.archetype = "professional"; opts.job = "boxer"; }
      // "cia agent" — this world has no CIA; it has the Bureau (govcomplex.js's
      // "Director of the Bureau", factions.js's `agency`). So the job is
      // generic and the TITLE reads "Agent", which is what he asked to see.
      else if (x < 0.0995) { opts.archetype = "professional"; opts.job = "intelligence agent"; }
    }
    return opts;
  }

  // ============================================================
  //  VAGRANTS — a small homeless population in the projects pocket + the
  //  industrial fringe (alley edges of those lots). WHY: the rough end has to
  //  FEEL rough — shuffling panhandlers begging off passers-by sell "quiet,
  //  desperate streets", and a few volatile ones (aggr ≥ violent band → they
  //  read PSYCHO via the existing title system and can swing first) make the
  //  pocket genuinely dangerous, not just empty. They are NORMAL peds — the
  //  existing approach/bark loop carries the panhandling ("Spare a few
  //  bucks?"), and any cop move-along just sets the usual flee/fear fields.
  //  Carved OUT of the ped budget (count stays flat). ped.vagrant flags them.
  // ============================================================
  function spawnVagrants(A, count) { for (const _ of vagrantSteps(A, count)); }
  function* vagrantSteps(A, count) {                   // (a man a step: see the spawn job)
    if (!count || !A.lots || !A.lots.length) return;
    const kindOf = (l) => {
      const d = A.districtAt ? A.districtAt(l.cx, l.cz) : null;
      return d ? d.kind : null;
    };
    let anchors = A.lots.filter((l) => kindOf(l) === "projects");
    const fringe = A.lots.filter((l) => kindOf(l) === "industrial");
    // mostly the pocket, a couple under the industrial fringe (alley sleepers)
    if (!anchors.length) anchors = fringe.length ? fringe : A.lots;
    for (let k = 0; k < count; k++) {
      const pool = (k % 4 === 3 && fringe.length) ? fringe : anchors;
      const l = pool[(k + ((rng() * pool.length) | 0)) % pool.length];
      // an ALLEY spot: hug a lot edge just off the sidewalk, not mid-pavement
      const sx = rng() < 0.5 ? -1 : 1, alongX = rng() < 0.5;
      const p = {
        x: alongX ? l.cx + (rng() - 0.5) * (l.w - 4) : l.cx + sx * (l.w / 2 - 1.2),
        z: alongX ? l.cz + sx * (l.d / 2 - 1.2) : l.cz + (rng() - 0.5) * (l.d - 4),
      };
      // a CAMP nearby (props.js tents/barrels — CBZ.cityCamps)? live there: the
      // bedroll, the fire, the shopping cart are THEIR address, not a random alley.
      const camps = CBZ.cityCamps;
      if (camps && camps.length) {
        let best = null, bd = 1e9;
        for (let c = 0; c < camps.length; c++) {
          const dx = camps[c].x - p.x, dz = camps[c].z - p.z, d2 = dx * dx + dz * dz;
          if (d2 < bd) { bd = d2; best = camps[c]; }
        }
        if (best && bd < 120 * 120) {
          const a = rng() * 6.28, rr = rng() * (best.r || 4);
          p.x = best.x + Math.cos(a) * rr; p.z = best.z + Math.sin(a) * rr;
        }
      }
      if (A.clampToCity) A.clampToCity(p, 0.6);
      const volatile = k < Math.max(1, (count * 0.3) | 0);   // a FEW are powder kegs
      const ped = makePed(p.x, p.z, rng, {
        wealth: 0.02 + rng() * 0.05,
        cash: (rng() * 9) | 0,                 // begging money, not robbing money
        aggr: volatile ? 0.89 + rng() * 0.09   // ≥ violent band → titles read PSYCHO
                       : 0.08 + rng() * 0.18,  // the rest: meek, just surviving
        archetype: "vagrant", job: "panhandling",
        armed: false, snitch: rng() * 0.08,    // the street doesn't call the law
        outfit: [0x4a4438, 0x5a5244, 0x3e3a33, 0x6b5d4a][(rng() * 4) | 0],
      });
      ped.vagrant = true;                      // cops/quests can read it (move-along)
      ped._role = "panhandler";                // begs via the existing role/bark loop
      ped._beg = { x: p.x, z: p.z };           // post up where they woke up
      ped.baseSpeed = 0.65 + rng() * 0.35;     // the shuffle
      A.root.add(ped.group);
      CBZ.cityPeds.push(ped);
      yield;
    }
  }

  // ============================================================
  //  THE CITY KEEPS DIFFERENT HOURS — recast at the margins.
  //  WHY: night just got a LOOK (neon, lit windows, camp fires), but if the
  //  same tourists stroll the projects at 3am the fantasy dies. The street
  //  has to TURN OVER: marks and witnesses go in, the predators and the
  //  party crowd come out, and the quiet quarters get genuinely dangerous —
  //  which makes night the time to do crime and the core the place to flex.
  //  Casting dials ONLY (archetype/job/wealth/aggr/_role) — never weapons,
  //  state or count; the brain just reads the new person. Driven by the ONE
  //  canonical sun clock (CBZ.nightAmount) through the same dusk/dawn
  //  hysteresis the neon flips on (view.js: on >0.6, off <0.45).
  // ============================================================
  let _nightShift = false;
  // the published flip: crowd.js (density/redistribution) and anyone else
  // reads THIS instead of re-deriving thresholds — one clock, one flip.
  CBZ.cityNightShift = function () { return _nightShift; };
  // nearest homeless camp anchor (props.js fires/tents publish CBZ.cityCamps)
  function campNear(x, z, maxd) {
    const camps = CBZ.cityCamps; if (!camps || !camps.length) return null;
    let best = null, bd = (maxd || 130) * (maxd || 130);
    for (let c = 0; c < camps.length; c++) {
      const dx = camps[c].x - x, dz = camps[c].z - z, d2 = dx * dx + dz * dz;
      if (d2 < bd) { bd = d2; best = camps[c]; }
    }
    return best;
  }
  // the ONE velvet-rope club (buildings.js flags lot.building.club). Cached
  // once found; club.js is never touched — we only read where its line forms.
  let _clubA = null, _clubRope = null;
  function clubRope(A) {
    if (_clubA === A && _clubRope) return _clubRope;
    if (A.shopLots) for (let i = 0; i < A.shopLots.length; i++) {
      const c = A.shopLots[i].building && A.shopLots[i].building.club;
      if (c && c.queue && c.queue.length) {
        const s = c.queue[c.queue.length - 1];           // the back of the line
        _clubA = A; _clubRope = { x: s.x, z: s.z };
        return _clubRope;
      }
    }
    return null;
  }
  // re-deal ONE civilian's casting dials for the current hour at its position.
  // The day person is STASHED on first night-cast and restored exactly at
  // dawn, so repeated flips never drift anyone's identity. Returns true if
  // the cast changed. crowd.js also calls this when it promotes an ambient
  // body to a real rig — every promotion is a new person stepping out of the
  // mass, so the churn itself is what biases the street's mix by hour.
  CBZ.cityRecastForHour = function (ped, r) {
    r = r || rng;
    if (!ped || ped.dead || ped.vendor || ped.gang || ped.companion || ped.controlled ||
        ped.recruited || ped.vagrant || ped.isPlayer || ped.kind !== "civilian") return false;
    if (ped.frontierMayor != null || ped._post || ped._part) return false;      // (who rules a town, or has a post or a part in something, is not somebody else at nightfall)
    if (ped.rage || ped.surrender || ped.state === "fight" || ped.state === "flee" ||
        (ped.npcWanted | 0) || ped.bounty || ped._clubLine || ped._clubGoingIn) return false;
    if (ped._castNight === _nightShift) return false;    // already cast for this phase
    // (his first day: he is who he was made. This counted as a change, and in the first two minutes of every game each
    // of them was taken home, given another's name from the book and dressed anew, one every 1.2 s: 25 ms a time)
    if (!_nightShift && !ped._dayCast) { ped._castNight = false; return false; }
    const A = pedArena();
    const d = A && A.districtAt ? A.districtAt(ped.pos.x, ped.pos.z) : null;
    if (_nightShift && !d) return false;                 // night cast needs a district read
    ped._castNight = _nightShift;
    // wipe the cached life so the new cast re-derives fresh (workplace, role,
    // club-drip all key off who this person is NOW)
    ped._role = null; ped._work = null; ped._snapAt = null; ped._stage = null; if (ped._busk) pitchOver(ped._busk, 0); ped._busk = null; ped._dripKey = null;
    if (!_nightShift) {
      // DAWN: the night cast washes off — the saved daytime person comes back.
      const dc = ped._dayCast;
      if (dc) { ped.archetype = dc.archetype; ped.affluent = !!dc.affluent; ped.job = dc.job; ped.wealth = dc.wealth; ped.aggr = dc.aggr; ped._dayCast = null; }
      return true;
    }
    // DUSK: stash the daytime person once, then deal the night cast by district.
    if (!ped._dayCast) ped._dayCast = { archetype: ped.archetype, affluent: !!ped.affluent, job: ped.job, wealth: ped.wealth, aggr: ped.aggr };
    const ag = A0();
    if (d.kind === "projects" || d.kind === "industrial") {
      // the predators' shift: the street economy works nights, tempers run
      // hotter, and pockets stay thin — walking here after dark is a RISK.
      const x = r();
      if (x < 0.20) { ped.archetype = "dealer"; ped.job = "slinging"; }
      else if (x < 0.34) { ped.archetype = "hustler"; ped.job = "working an angle"; }
      else if (x < 0.46) { ped.archetype = "tweaker"; ped.job = "chasing a fix"; }
      ped.affluent = false;
      ped.aggr = rollAggr((ag.meanCivilian != null ? ag.meanCivilian : 0.24) + 0.2, (ag.spreadCivilian || 0.2) + 0.08);
      ped.wealth = Math.min(ped.wealth, 0.3);
    } else if (d.kind === "core") {
      // the party crowd: dressed-up money out under the neon, drifting toward
      // the rope — fat marks, big drip, plenty of witnesses.
      ped.wealth = Math.max(ped.wealth, 0.5 + r() * 0.35);
      if (r() < 0.08) { ped.affluent = true; ped.wealth = Math.max(ped.wealth, 0.94); }  // the rare night whale
      ped.job = "out on the town";
      if (r() < 0.4) ped._role = "clubgoer";             // heads for the velvet rope
    } else {
      // residential/commercial after dark: the daytime faces go IN. Tourists
      // and affluent night crowd don't wander dark side streets — they become
      // locals hurrying home, which is exactly what thins the herd of easy marks.
      if (ped.archetype === "tourist" || ped.affluent) { ped.archetype = "resident"; ped.affluent = false; ped.job = "in for the night"; }
    }
    return true;
  };
  // ---- the MARGINS CHURN: a slow rolling pass that re-deals only OFF-SCREEN,
  //      unengaged civilians (~4/s), so the whole street turns over within a
  //      minute of a flip and nobody ever morphs in front of you. This is the
  //      hourly dial — one hysteresis check per 0.8s tick, never per-frame. ----
  let _hourT = 0, _hourScan = 0;
  CBZ.onUpdate(34.6, function (dt) {
    if (!econ()) return;
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim() && !(CBZ.cityPeds && CBZ.cityPeds.length)) return;
    const pl = CBZ.player;
    if (pl && (pl.driving || pl._aircraft || CBZ.aloft(24))) return;
    _hourT -= dt; if (_hourT > 0) return;
    _hourT = 1.2;
    const n = CBZ.nightAmount == null ? 0 : CBZ.nightAmount;
    _nightShift = _nightShift ? n > 0.45 : n > 0.6;   // the neon's own dusk/dawn hysteresis
    const peds = CBZ.cityPeds; if (!peds || !peds.length || !CBZ.camera) return;
    const camx = CBZ.camera.position.x, camz = CBZ.camera.position.z;
    let done = 0, scanned = 0;
    while (done < 1 && scanned < 16) {
      const p = peds[_hourScan]; _hourScan = (_hourScan + 1) % peds.length; scanned++;
      if (!p || p._parked || p.dead || p.inCar) continue;
      const dx = p.pos.x - camx, dz = p.pos.z - camz;
      if (dx * dx + dz * dz < VIS_D2) continue;       // in view → never recast where you can see
      if (CBZ.cityRecastForHour(p, rng)) done++;
    }
  });

  // ============================================================
  //  HOBO NIGHT JUMPSCARE — the dark-alley fright.
  //  WHY: "add JUMPSCARES especially at night and from HOBOS" — the shuffling
  //  figure in the shadows that suddenly SNAPS at you. At night, a vagrant /
  //  panhandler (or a creepy lone ped) standing right next to you whips around,
  //  barks a startle line and the camera flinches. A VOLATILE vagrant (the
  //  powder-keg ones spawnVagrants already makes, aggr ≥ violent) follows the
  //  scare by actually LUNGING into an attack — so the fright has teeth.
  //
  //  Rate-limited HARD so it stays a fright, never a nuisance: a long PER-PED
  //  cooldown (a given hobo scares you at most every ~25s) AND a citywide gap
  //  (~6s minimum between any two scares). Night-gated (CBZ.nightAmount high) and
  //  near-player only; one cheap throttled scan, all hooks feature-detected so it
  //  no-ops headless. ped._scareT is the transient pose marker the rig can read
  //  (we also drive the existing poseCower so reactions.js animates the recoil).
  // ============================================================
  // ============================================================
  //  ...AND THE ONES THAT HUNT. (systems/predator.js — MIGRATED, not rebuilt.)
  //
  //  OWNER (2026-07-27): "homeless people (they attack you at night like jump
  //  scares, like how sharks can gruesomely attack the player — not all but
  //  some of the homeless)."
  //
  //  He named the system himself. The shark's brain is CBZ.predatorHunt, and
  //  the scare loop above was a LEGACY predator-hits-player path: a distance
  //  band, a bark, and `p.rage = player`. No menace gauge (it could re-scare
  //  you the moment its own cooldown lapsed), no fake-outs, no line of sight,
  //  no grab, and — the thing that actually kills a fright — a cue that
  //  RELIABLY predicted the attack, because the bark always came first and the
  //  lunge always followed it.
  //
  //  Now the dangerous ones tick the shared FSM and inherit, for free:
  //    * THE MENACE GAUGE — after every commit the hunter is FORCED to
  //      disengage and may not re-commit for 4-10 s. That is Alien: Isolation's
  //      anti-habituation rule and it is why this stays frightening on the
  //      tenth meeting instead of becoming a tax on walking home.
  //    * MOST STALKS END IN NOTHING — 45% vanish / 30% bump / 25% rush, plus a
  //      20% scent fake-out. You will be circled far more often than you are
  //      taken, and that asymmetry IS the horror.
  //    * predatorDread — the Jaws law: approach-motif tempo is the distance
  //      readout, with predatorDrop's near-silence before the strike.
  //    * predatorSeize — ONE telegraphed timed press to break free, never a
  //      mash meter, and panic feeds the thing holding you.
  //    * markers.js lights every threat surface off `state` with no new marker.
  //
  //  THE THREE DESIGN CALLS THAT ARE OURS (predatorKit writes every number):
  //
  //  (1) HOW MANY. "Not all but some." spawnVagrants already rolls ~30% of the
  //      camp volatile (aggr >= the violent band); we take a deterministic
  //      slice of THOSE, landing on about ONE IN SIX vagrants — 2-3 people in
  //      an entire city. That number is chosen against the menace gauge, not
  //      pulled from the air: a predator you meet three times a block stops
  //      being a predator. Two or three in the world is exactly enough to
  //      learn to fear and not enough to learn to route around.
  //
  //  (2) WHICH GRAB. predatorKit picks a style from MASS, and a scale-1.0
  //      human lands under the 1.15 threshold on "worry" — the terrier's
  //      drive-backward re-bite. Wrong animal. A desperate man who gets hold of
  //      you HAULS YOU OFF THE STREET, so we override to `drag`, which is the
  //      one style in the whole vocabulary nothing else in this game uses
  //      (shark shake · cat pin · bear maul · dog worry · snake constrict).
  //      The bum is therefore identifiable by FEEL alone, in the dark, before
  //      you have seen what has you.
  //
  //  (3) HOW HE READS YOU — and this is the counterplay, expressed as a verb
  //      rather than a stat. A DRAWN GUN stops the commit dead (canReach
  //      false): he still stalks, still circles, still breathes down the dread
  //      bus — you simply cannot be taken while you are holding the thing he is
  //      afraid of. And he prefers weak prey, so your own street read
  //      (CBZ.cityLevel — money, gun, crew, bodies, stars) SHRINKS his senses.
  //      Walk home broke and unarmed at 3 a.m. and the city is hunting you;
  //      walk home as a Lv.70 shot-caller and it is not.
  //
  //  Ambush is ON (a man in a doorway is motionless until you are close — that
  //  is the jump scare, and predatorStill() is why our wander must not move
  //  him). Night-gated on the same 0.55 nightAmount the neon flips on, so there
  //  is still ONE clock. The harmless majority keep the old startle bark below.
  //  Flags: CITY_HOBO_SCARE (all of it) · CITY_BUM_PREDATOR (just the hunt).
  // ============================================================
  // THE RATCHET (BLOCK LAW #5). peds.js loads before predator.js, so the buffer
  // branch is the live one; predator.js drains it at its own load.
  if (typeof CBZ.predatorAdopt === "function") {
    try { CBZ.predatorAdopt("peds:hobo-jumpscare"); } catch (e) {}
  } else {
    try { (CBZ._predatorAdopted = CBZ._predatorAdopted || []).push("peds:hobo-jumpscare"); } catch (e) {}
  }
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_BUM_PREDATOR == null) CBZ.CONFIG.CITY_BUM_PREDATOR = true;
  function BUM_HUNT_ON() {
    return CBZ.CONFIG.CITY_BUM_PREDATOR !== false && typeof CBZ.predatorHunt === "function";
  }

  // (1) IS THIS ONE OF THE DANGEROUS ONES? Deterministic and permanent — the
  // same person is a hunter on every client and stays one all night, because a
  // threat that re-rolls is a slot machine, not a predator. hash01 is
  // position-hashed off where they woke up (law #12: never Math.random in a
  // path two clients must agree on).
  function isHunterBum(p) {
    if (!p || !p.vagrant) return false;
    if (p._bumHunter != null) return p._bumHunter;
    const violent = (A0().violent) || 0.88;
    const beg = p._beg || p.pos;
    const roll = CBZ.hash01 ? CBZ.hash01(beg.x, beg.z, 0xB0DE) : 1;
    // volatile band (≈30% of the camp) ∩ the 0.55 slice ≈ one in six.
    p._bumHunter = (p.aggr || 0) >= violent && roll < 0.55;
    return p._bumHunter;
  }

  // (3) THE READ. How far he notices you at all, scaled by how hard a mark you
  // look. cityLevel is the game's own street read, so this needs no new stat.
  function preyScale() {
    const lvl = CBZ.cityPlayerLevel ? CBZ.cityPlayerLevel() : 8;
    // Lv.1-10 nobody → full senses; Lv.60+ → a third of them. Continuous, so
    // there is no threshold to game and no cliff to notice.
    return Math.max(0.32, Math.min(1, 1.12 - lvl * 0.013));
  }
  // combat.js:220 — cityHasGun() is ALREADY "a gun, not melee, not holstered",
  // so it is the whole test. (An earlier draft also probed a `cityWeaponDrawn`
  // that does not exist in this codebase; that would have made the guarded
  // expression permanently false and silently deleted the counterplay.)
  function playerHasGunOut() {
    try {
      if (CBZ.isAimingWeapon && CBZ.isAimingWeapon()) return true;
      return !!(CBZ.cityHasGun && CBZ.cityHasGun());
    } catch (e) { return false; }
  }

  // THE LOCOMOTION SEAM. predatorHunt says WHERE; this says HOW — the shuffle,
  // the same depenetration every other ped walk uses, feet on the ground.
  // predatorKit deliberately never sets `move`, because locomotion is the seam.
  const _bumMo = { speed: 0, leg: true, stop: 0.3, face: null, lod: 1 };
  function bumHuntMove(p, want, speed, dt) {
    if (!(dt > 0) || !p.group) return false;
    const Mv = CBZ.moves, m = Mv.motor(p);
    const s = Math.max(0, speed || 0);
    // `want` is a math-convention heading (cos, sin); the body's yaw is atan2(x, z)
    const hx = want != null ? Math.cos(want) : 0, hz = want != null ? Math.sin(want) : 0;
    _bumMo.speed = want != null ? s : 0;
    _bumMo.accel = s > 3 ? 6 : 3.6;
    _bumMo.face = want != null && s <= 0 ? Math.atan2(hx, hz) : null;
    Mv.step(m, p.pos, p.group.rotation.y, p.pos.x + hx * 4, p.pos.z + hz * 4, _bumMo, dt);
    p.group.rotation.y = m.yaw;
    if (m.speed > 0.01) {
      if (CBZ.bodyNet) CBZ.bodyNet.settle(p);          // a crossing taken back before the push-out
      if (CBZ.collideWalk) CBZ.collideWalk(p.pos, PED_R, p.pos.y + PED_FOOT, p.pos.y + 1.7);
      const A = pedArena();
      if (A && A.clampToCity) A.clampToCity(p.pos, PED_R);
      settleFeet(p, dt);
    }
    p.speed = m.speed;
    return true;
  }

  // the per-bum opts bundle: built ONCE, never per frame. predatorKit derives
  // every radius, speed, hold and escape window from the actor; we author only
  // the seams and the four numbers we genuinely disagree with.
  function bumKit(p) {
    if (p._bumKit) return p._bumKit;
    const over = {
      medium: "air", style: "maul",
      move: bumHuntMove,
      // A MAN IN A DOORWAY DOES NOT CROSS A CAR PARK FOR YOU. Ambush + a much
      // shorter sense radius than the bear's 70 u: he wakes late and close, and
      // every second he waits makes the commit likelier. That is the scare.
      ambush: true,
      senseR: 26,
      circleR: 11, orbitR: 6.5, circleT: 3.2,
      cruiseSpeed: 1.5, rushSpeed: 5.6,        // a shuffle, then a sprint
      reach: 1.5,
      // (3) THE COUNTERPLAY IS A VERB. A drawn gun refuses the commit — the FSM
      // already honours canReach (rush -> disengage, circle -> scent), so this
      // costs the state machine nothing. He keeps stalking; he cannot take you.
      canReach: function () { return !playerHasGunOut(); },
      // damage sink UNCHANGED: still cityHurtPlayer, still never a raw `.hp -=`.
      onHit: function (dm) {
        if (CBZ.cityHurtPlayer) {
          try { CBZ.cityHurtPlayer(dm, p.pos.x, p.pos.z, "jumped in the dark", false, p, false); } catch (e) {}
        }
      },
      // (2) HE DRAGS YOU. See the note above — the one unused style in the
      // vocabulary, and the only correct one for a human grappler.
      seize: { style: "drag", cause: "dragged into the dark" },
    };
    let k = null;
    if (CBZ.predatorKit) { try { k = CBZ.predatorKit(p, over); } catch (e) { k = null; } }
    if (!k) {
      // DEGRADE (predator.js present but PREDATOR_KIT off): the seams plus the
      // few numbers above. Everything unset falls through to predatorHunt's own
      // documented defaults — we do NOT re-invent a radius table here, since
      // deleting exactly that is the point of adopting.
      k = Object.assign({ rate: 1.0, dmg: 14 }, over);
      k.seize = { dps: 15, thrash: 1, style: "drag", hold: 2.2, escape: 0.4, cause: "dragged into the dark" };
    }
    p._bumKit = k;
    return k;
  }

  // the serial killer's bundle — the SAME derivation, four numbers apart. Every
  // radius/hold/escape it does not name is still predatorKit's.
  function killerKit(p) {
    if (p._bumKit) return p._bumKit;
    const over = {
      medium: "air", style: "pounce",          // the big cat's row: sees far, then STOPS
      move: bumHuntMove,
      ambush: true,
      senseR: 44, circleR: 15, orbitR: 9,
      circleT: 7.5,                            // (d) patient. Twice the bum's stalk.
      cruiseSpeed: 1.7, rushSpeed: 5.2,        // barely faster than you. That is the point.
      reach: 1.5,
      // (b) he will not move on you in company, and a drawn gun still refuses
      // the commit — the same verb-shaped counterplay the bum has.
      canReach: function () { return playerAlone() && !playerHasGunOut(); },
      onHit: function (dm) {
        if (CBZ.cityHurtPlayer) {
          try { CBZ.cityHurtPlayer(dm, p.pos.x, p.pos.z, "attacked from behind", false, p, false); } catch (e) {}
        }
      },
      // (c) PIN — the body goes still, and the stillness is the scare.
      seize: { style: "pin", cause: "murdered" },
    };
    let k = null;
    if (CBZ.predatorKit) { try { k = CBZ.predatorKit(p, over); } catch (e) { k = null; } }
    if (!k) {
      k = Object.assign({ rate: 1.0, dmg: 26 }, over);
      k.seize = { dps: 22, thrash: 1, style: "pin", hold: 2.0, escape: 0.3, cause: "murdered" };
    }
    p._bumKit = k;
    return k;
  }

  // THE MASK COMES OFF. Until he commits, his pill reads the job he really
  // holds; the moment he does, the city has a name for him. Routed through the
  // vocabulary in level.js (JOB_TITLE["serial killer"]) rather than writing a
  // title anywhere near the HUD.
  function unmaskKiller(p) {
    if (!p || p._unmasked) return;
    p._unmasked = true;
    p.job = "serial killer";                   // the TRUE role — the sim acts on this
    p.archetype = "hitman";
    // BURN THE COVER, permanently. This is the reveal rule for a cover that no
    // membership can open: you saw him do it. Until this line runs he reads as
    // whatever he really was, and roleAudit() counts him as covered.
    if (CBZ.cityBurnCover) CBZ.cityBurnCover(p, 0);
    p._lvlTitle = null;                        // force level.js's retag next sweep
  }

  // A SHOT MAN DOES NOT SHRUG. Without this the 20% scent fake-out means you
  // can put a bullet into him and be ignored for several seconds, which is the
  // one failure that reads as broken rather than tense. Deliberately does NOT
  // reset menace or commits — those two numbers ARE the anti-habituation rule.
  CBZ.cityBumProvoke = function (p) {
    if (!p || !BUM_HUNT_ON() || !CBZ.predatorProvoke) return false;
    if (!isHunterBum(p) && !p._killer) return false;
    const PA = CBZ.city && CBZ.city.playerActor; if (!PA) return false;
    try { return !!CBZ.predatorProvoke(p, PA); } catch (e) { return false; }
  };

  // ============================================================
  //  THE SERIAL KILLER — one per city, and you will not see him coming.
  //
  //  OWNER'S ROSTER (2026-07-27) lists "serial killer" as a role. It did not
  //  exist anywhere in this codebase. It is built here and not in a file of its
  //  own precisely because it must cost almost nothing: he is the SECOND
  //  consumer of the bum's exact machinery — same predatorKit, same locomotion
  //  seam, same hunt loop — with different numbers and a different mask. If a
  //  new predator needs a new file, the block was not shared.
  //
  //  WHAT MAKES HIM DIFFERENT FROM THE BUM, and it is only these four things:
  //
  //  (a) HE HAS A COVER. He is not cast; he is PROMOTED out of the ordinary
  //      cast, and he keeps the job he was already doing. His pill reads
  //      "Accountant" or "Cashier" — a true statement — right up until he
  //      commits, and only then does it read "Serial Killer". You cannot scan
  //      the street for him. That is the entire fantasy, and it is one line
  //      (`p.job = "serial killer"` at unmask) because level.js's vocabulary
  //      already owns the string.
  //
  //  (b) HE WANTS YOU ALONE. `senseR` collapses to nothing when there are other
  //      people or any police within sight of you. The bum is opportunistic;
  //      this one is patient, and being in a crowd is a real defence.
  //
  //  (c) HE PINS. predatorKit picks `worry` from a human's mass; the bum
  //      overrides to `drag` (hauled away) and he overrides to `pin` — the big
  //      cat's grab, where "the body goes STILL, and the stillness is the
  //      scare". A knife held motionless against you is not a thrash.
  //
  //  (d) HE IS PATIENT. Long circle, slow cruise, a rush that is barely faster
  //      than a jog — because the terror is that he was ALWAYS THERE, not that
  //      he is quick. The menace gauge's forced disengage does the rest.
  //
  //  Selection is a POSITION HASH over the cast, not a stream draw: the winner
  //  is whoever hashes lowest, which is order-independent, byte-identical
  //  across clients, and adds ZERO draws to the seeded spawn stream (law #12).
  //  Re-derived once per arena.
  // ============================================================
  let _killerPed = null, _killerArena = null, _killerRetry = 0;
  function serialKiller(dt) {
    const A = pedArena();
    if (_killerArena === A && _killerPed) return _killerPed.dead ? null : _killerPed;  // caught → there is only one
    // The scan is O(cast) and the early-boot answer is legitimately "nobody
    // yet" (the roster is still filling), so back off instead of re-scanning
    // every frame forever on a city that never qualifies.
    if (_killerRetry > 0) { _killerRetry -= (dt || 0); return null; }
    _killerRetry = 4;
    const peds = CBZ.cityPeds;
    if (!A || !peds || peds.length < 12 || !CBZ.hash01) return null;
    let best = null, bestH = 2;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p.dead || p.isPlayer || p.child || p.vagrant || p.vendor || p.gang) continue;
      if (p.kind !== "civilian" || p.companion || p.recruited || p.controlled) continue;
      // he looks like nobody: no bounty, no uniform, an unremarkable temper.
      if (p.bounty > 0 || p.milRank || (p.aggr || 0) > 0.62) continue;
      const h = CBZ.hash01(p.pos.x, p.pos.z, 0x51CC);
      if (h < bestH) { bestH = h; best = p; }
    }
    if (best) {
      _killerArena = A; _killerPed = best; best._killer = true;
      // HIS COVER IS THE LIFE HE WAS ALREADY LIVING. He is not given a false
      // job — he keeps the true one he had before we picked him, and it becomes
      // the thing outsiders see once his TRUE role turns into "Serial Killer".
      // org null: no membership opens this file. Only the burn does, and the
      // burn is him committing in front of you, which is an observable event
      // and therefore not a stat fiction.
      best._killerCover = best.job || null;
      if (CBZ.citySetCover) {
        const t = (CBZ.cityJobTitle && best.job) ? CBZ.cityJobTitle(best.job) : null;
        CBZ.citySetCover(best, { role: t || "Resident", org: null, seeTier: 9, lvl: null });
        best._coverDone = 1;
      }
    }
    return best;
  }
  CBZ.citySerialKiller = function () { return serialKiller(0); };

  // is the player ISOLATED enough for him to move? (b) above.
  function playerAlone() {
    const P = CBZ.player; if (!P) return false;
    const px = P.pos.x, pz = P.pos.z;
    const cops = CBZ.cityCops || [];
    for (let i = 0; i < cops.length; i++) {
      const c = cops[i]; if (!c || c.dead) continue;
      const dx = c.pos.x - px, dz = c.pos.z - pz;
      if (dx * dx + dz * dz < 45 * 45) return false;          // the law is nearby
    }
    const peds = CBZ.cityPeds || [];
    let near = 0;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p || p.dead || p._parked || p.isPlayer || p._killer || !p.group || !p.group.visible) continue;
      const dx = p.pos.x - px, dz = p.pos.z - pz;
      if (dx * dx + dz * dz < 28 * 28 && ++near >= 2) return false;   // witnesses
    }
    return true;
  }

  let _scareT = 0;             // citywide cooldown (s); next STARTLE can't fire until this hits 0
  let _scareScan = 0;          // round-robin cursor so we don't always probe the same peds
  let _hadBumHunt = false;
  CBZ.onUpdate(34.7, function (dt) {
    if (g.mode !== "city") return;
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim() && !(CBZ.cityPeds && CBZ.cityPeds.length)) return;
    if (CBZ.CONFIG && CBZ.CONFIG.CITY_HOBO_SCARE === false) return;
    const night = CBZ.nightAmount == null ? 0 : CBZ.nightAmount;
    const P = CBZ.player;
    const peds = CBZ.cityPeds; if (!peds || !peds.length) return;
    const PA = CBZ.city && CBZ.city.playerActor;
    const dark = night >= 0.55 && P && !P.dead && !P.driving && !P._aircraft;
    if (!dark && !_hadBumHunt) return;

    // ---- THE HUNT (the dangerous minority) ---------------------------------
    // Every hunter ticks every frame — the FSM is the thing that decides when
    // to do nothing, and starving it of frames would break the menace gauge.
    if (!BUM_HUNT_ON() || !PA) {
      // FLAG OFF MID-SESSION (?cfg_CITY_BUM_PREDATOR=0, or predator.js absent):
      // hand every held body straight back to think()/move(). A one-line revert
      // that leaves people frozen is not a revert.
      for (let i = 0; i < peds.length; i++) if (peds[i] && peds[i]._bumHunt) peds[i]._bumHunt = false;
      _hadBumHunt = false;
    }
    if (BUM_HUNT_ON() && PA) {
      if (!dark) {
        for (let i = 0; i < peds.length; i++) if (peds[i] && peds[i]._bumHunt) peds[i]._bumHunt = false;
        _hadBumHunt = false;
        return;
      }
      _hadBumHunt = true;
      const prey = preyScale();
      serialKiller(dt);                        // resolve/refresh the one, once per arena
      for (let i = 0; i < peds.length; i++) {
        const p = peds[i];
        if (!p) continue;
        // RELEASE THE BODY on every path that takes it away from us. The main
        // ped loop SKIPS think()/move() for anything flagged _bumHunt, so a
        // stale flag left on a hunter who died, got cuffed, boarded a car or
        // stepped inside a building would freeze that person in place forever.
        // Clearing it here — not just on the paths that reach the FSM — is what
        // makes the hand-back total.
        if (p.dead || p._parked || p.inCar || p.ko > 0 || p.enterT > 0 || p._npcAttached) { p._bumHunt = false; continue; }
        if (p.controlled) { p._bumHunt = false; continue; }        // another system is walking him (city/nightstreet.js): not two at once
        const killer = !!p._killer;
        if (!killer && (!p.vagrant || !isHunterBum(p))) continue;
        if (p.cuffed || p.surrender || p.rage) { p._bumHunt = false; continue; }
        // DAYLIGHT ENDS IT. He does not stalk you at noon — he goes back to the
        // doorway and becomes a man asking for change, which is what makes the
        // dark mean something.
        if (!dark) { p._bumHunt = false; continue; }
        // A SHOT MAN DOES NOT SHRUG. There is no single ped damage sink in this
        // codebase — ~32 sites write `.hp` directly — so rather than add a
        // 33rd contract we WATCH the number, which catches every one of them
        // including melee, fire and a stray ricochet. predatorProvoke skips
        // straight to `scent` with the fake-out disabled; it deliberately does
        // not touch menace or commits, because those two ARE the
        // anti-habituation rule and a rifle must not reset them.
        if (p._bumHp == null) p._bumHp = p.hp;
        else if (p.hp < p._bumHp) { p._bumHp = p.hp; CBZ.cityBumProvoke(p); }
        else if (p.hp > p._bumHp) p._bumHp = p.hp;
        const k = killer ? killerKit(p) : bumKit(p);
        // (3) a heavy mark is not worth it — to either of them.
        k.senseR = (killer ? 44 : 26) * prey;
        let st = null;
        try { st = CBZ.predatorHunt(p, PA, dt, k); } catch (e) { st = null; }
        if (!st) { p._bumHunt = false; continue; }
        // the mask comes off at the COMMIT, never before it.
        if (killer && (st === "rush" || st === "seize")) unmaskKiller(p);
        // AN AMBUSHER HOLDING STILL MUST NOT WANDER. predatorStill is the ONE
        // answer to that; without it the "motionless figure" strolls off.
        const still = CBZ.predatorStill ? CBZ.predatorStill(p) : false;
        const engaged = st !== "cruise";
        p._bumHunt = engaged || still;
        if (still) { p.speed = 0; p.pause = Math.max(p.pause, 0.4); }
        // markers.js's cityTargetsPlayer() lights every threat surface off the
        // state string alone — never a parallel threat marker.
        if (st === "circle" || st === "scent" || st === "bump") p.state = "stalk";
        else if (st === "rush" || st === "seize") p.state = "charge";
        else if (p.state === "stalk" || p.state === "charge") p.state = "walk";
      }
    }

    // ---- THE STARTLE (the harmless majority) -------------------------------
    // Unchanged in feel and deliberately kept: five in six vagrants are just a
    // fright — a figure that snaps round and shouts. It is ALSO what keeps the
    // hunters camouflaged, because if only dangerous bums ever reacted to you,
    // the bark would be the reliable cue the whole design forbids.
    if (_scareT > 0) { _scareT -= dt; return; }
    if (!dark) return;
    const px = P.pos.x, pz = P.pos.z;
    let scanned = 0;
    while (scanned < 18) {
      const p = peds[_scareScan]; _scareScan = (_scareScan + 1) % peds.length; scanned++;
      if (!p || p.dead || p._parked || p.inCar || p.ko > 0 || p.enterT > 0) continue;
      if (p.isPlayer || p.controlled || p.companion || p.recruited || p.gang) continue;
      if (p._bumHunt) continue;                 // the FSM owns this body right now
      // a HOBO, or a creepy lone ped: the lurker in the dark. Skip anyone already
      // mid-scene (raging/fleeing/surrendering) and the recently-scared (per-ped CD).
      const creepy = p.vagrant || p._role === "panhandler";
      if (!creepy) continue;
      if (p.rage || p.surrender || p.state === "flee" || p.state === "fight") continue;
      if ((p._scareCD || 0) > 0) { p._scareCD -= dt; continue; }
      const dx = px - p.pos.x, dz = pz - p.pos.z, d2 = dx * dx + dz * dz;
      if (d2 < 1.7 * 1.7 || d2 > 3.0 * 3.0) continue;          // the 2-3m "right next to you" band
      // SNAP: whip around to face you, freeze the shuffle, recoil pose.
      faceYaw(p, Math.atan2(dx, dz), 0.9);   // the motor's pivot rate: a whip, not a teleport
      p.speed = 0; p.pause = Math.max(p.pause, 0.8);
      p.poseCower = Math.max(p.poseCower || 0, 0.7);            // reactions.js animates the hunch/recoil
      p._scareT = 0.9;                                          // transient marker (rig may read it)
      p._scareCD = 22 + rng() * 10;                             // this hobo won't scare you again for ~25s
      if (CBZ.voice) CBZ.voice.say(p, "leaveMe", { by: CBZ.city && CBZ.city.playerActor, force: true });
      if (CBZ.sfx) CBZ.sfx("punch");                           // a sharp startle stinger
      if (CBZ.shake) CBZ.shake(0.5);                            // the camera flinch
      // THE LUNGE IS GONE FROM HERE ON PURPOSE. It used to fire for any
      // violent-band vagrant, which made the bark a reliable predictor of the
      // attack — the exact cue predator.js exists to remove. A dangerous bum
      // now takes you through the FSM above, on its own unreadable schedule,
      // and often after no bark at all.
      _scareT = 6 + rng() * 4;                                  // citywide gap before the next fright
      return;                                                   // one scare per pass, max
    }
  });

  // SPAWN-SLICE flag (default ON; honour an owner-set value so a toggle sticks).
  // OFF → spawnCityPeds runs the exact old synchronous burst. The whole feature
  // is in one place (spawnCityPeds below) and degrades to today when this is
  // false, the scheduler is missing, or under the profiler.
  if (CBZ.spawnSlice === undefined) CBZ.spawnSlice = true;
  let _campaignPopulationDeferred = false;

  CBZ.spawnCityPeds = function (n) {
    _campaignPopulationDeferred = false;
    // PERF: full-rig peds are the single most expensive per-frame system in the
    // city (each one runs think()/move() — steering, collision, state machine —
    // every few frames regardless of visibility). Population size drives that
    // cost directly, so scale it down at low quality tiers the same way
    // traffic.js already scales car count. This is the actual lever for
    // "Fastest" — pixelRatio/shadows never touched population cost at all.
    const _pq = CBZ.qualityLevel == null ? 4 : CBZ.qualityLevel;
    const _popMul = _pq === 0 ? 0.4 : _pq === 1 ? 0.6 : _pq === 2 ? 0.8 : 1;
    n = Math.max(6, Math.round(n * _popMul));
    CBZ.clearCityPeds();
    CBZ.cityPopulationReset();          // fresh city → reset the finite headcount
    _fugitives = 0; _megaFugitiveSpawned = false;   // fresh fugitive roster (bounties re-roll)
    const A = CBZ.buildCity();
    _s = 555 + n;
    if (CBZ.cityEcon && CBZ.cityEcon.initMarket) CBZ.cityEcon.initMarket();
    if (CBZ.market && CBZ.market.reset) CBZ.market.reset();   // E1: fresh city → levels back to 1.0
    if (CBZ.econState && CBZ.econState.reset) CBZ.econState.reset();   // E2: fresh city → EconState back to equilibrium
    if (CBZ.npcEcon && CBZ.npcEcon.reset) CBZ.npcEcon.reset();   // E4: fresh city → cohort wallets re-seeded off the fresh population
    if (CBZ.hunger && CBZ.hunger.reset) CBZ.hunger.reset();   // X2: fresh city → cohort hungerAvg back to its seeded baseline
    if (CBZ.corps && CBZ.corps.reset) CBZ.corps.reset();   // E5: fresh city → the roster resets (re-claims outlets on the next build tick)
    if (CBZ.stocks && CBZ.stocks.reset) CBZ.stocks.reset();   // E7: fresh city → exchange/portfolio/index reset (no stale prior-run IPO tickers)
    if (CBZ.forex && CBZ.forex.reset) CBZ.forex.reset();   // M2: fresh city → FX rates back to their wealth-implied par values
    if (CBZ.billionaires && CBZ.billionaires.reset) CBZ.billionaires.reset();   // E8: fresh city → founders/holdings re-mint on the next tick
    if (CBZ.motorsport && CBZ.motorsport.reset) CBZ.motorsport.reset();   // E10: fresh city → teams/drivers re-mint on the next tick
    CBZ.citySalvage?.clear();
    while (CBZ.cityDrops.length) removeDrop(CBZ.cityDrops.length - 1);
    // the homeless are carved out of the ped budget so the TOTAL stays flat
    // (perf: redistribute, never add). Deterministic from the seeded stream.
    const nVagrant = Math.min((CBZ.CITY && CBZ.CITY.vagrants) || 0, (n / 4) | 0);

    // ---- ONE civilian: density-weighted point + district cast + full rig.
    //      Factored out so it can run either in the old synchronous burst OR as
    //      one drained work item — IDENTICAL body either way. Each call pulls
    //      the seeded rng stream in the same internal order; the only thing the
    //      slicer changes is WHEN (which frame) a given index is built, never
    //      what rng it consumes once it runs. ----
    // Helper: on phone, civilians spawned > recWakeM() from the spawn eye
    // skip building full 60 KB Three.js rigs at boot and enter _dorm directly
    // as rigless records, waking seamlessly when the player approaches.
    function spawnEyeXZ() {
      if (g.state === "playing" && CBZ.player && CBZ.player.pos) return [CBZ.player.pos.x, CBZ.player.pos.z];
      if (CBZ.slice && isFinite(CBZ.slice.x) && isFinite(CBZ.slice.z)) return [CBZ.slice.x, CBZ.slice.z];
      if (A && A.spawn && isFinite(A.spawn.x)) return [A.spawn.x, A.spawn.z];
      if (CBZ.player && CBZ.player.pos) return [CBZ.player.pos.x, CBZ.player.pos.z];
      return [0, -700];
    }
    function wantDormantAtSpawn(sx, sz) {
      if (CBZ.deviceClass !== "phone" || !recOn() || CBZ.CONFIG.PHONE_RIG_RELEASE === false) return false;
      const e = spawnEyeXZ();
      const wm = recWakeM();
      const dx = sx - e[0], dz = sz - e[1];
      return dx * dx + dz * dz > wm * wm;
    }
    function mountOrSleepSpawned(ped) {
      if (ped._rigRel) {
        if (recordable(ped)) {
          sleepFreshDormant(ped, A.root);
          return;
        }
        rigRebuild(ped);
      }
      A.root.add(ped.group);
      CBZ.cityPeds.push(ped);
    }

    function spawnOneCivilian() {
      // ===== SPAWN-1: EMERGE FROM PLACES, not random pavement ==================
      // WHY: a city reads alive when people come OUT of where life happens — a
      // resident off an apartment stoop, a shopper at a store counter, someone in
      // a queue — not teleported onto a sidewalk. spawnplaces.js (CBZ.cityPlaceSpawnPoint)
      // returns a place {x,z,role,opts} ~half the time (it leaves the other half null
      // BY DESIGN so the street keeps its through-traffic). When it gives a place we
      // spawn AT it with the place's pre-baked opts and SKIP castForDistrict (the
      // place already decided who they are). DETERMINISM: we call it FIRST and
      // ALWAYS (even when we won't use it / flag-off) so the seeded rng order — and
      // the MP host snapshot — never drift.
      const place = (CBZ.cityPlaceSpawnPoint) ? CBZ.cityPlaceSpawnPoint(A, rng) : null;
      if (place && CBZ.CONFIG && CBZ.CONFIG.CITY_PLACE_SPAWN !== false) {
        const popts = place.opts || {};
        const farPlace = wantDormantAtSpawn(place.x, place.z);
        const ped = makePed(place.x, place.z, rng, farPlace ? Object.assign({}, popts, { _spawnRigless: true }) : popts);
        if (popts._role || place.role) ped._role = popts._role || place.role;
        // an apartment-door place tags the home lot + an EMERGE first-leg so
        // SCHED-1 walks them a few metres off the door before normal commute AI.
        if (place.lot) ped._home = ped._digs = place.lot;
        if (popts._emerge || place.emerge) { ped._emerge = true; ped._goalKind = "emerge"; }
        if (popts._queueAt || place.queueAt) ped._queueAt = popts._queueAt || place.queueAt;
        mountOrSleepSpawned(ped);
        return;
      }
      // ===== H5: DOOR-BIASED street spawn ======================================
      // The default ambient civilian: a density-weighted sidewalk point + a
      // district cast. But ~35% of the time (when housing.js is present and the
      // owner toggle is on) we instead place them JUST OUTSIDE their own home or
      // work DOOR — at night/evening outside the home lobby ("just left / heading
      // in"), in work hours at their workplace door ("arriving for work") — the
      // same idiom regionlife.js uses (base = pick.home). The other 65% keep the
      // street's through-traffic so the sidewalks never empty.
      let p = null, opts = null, emerge = false;
      const doorBias = CBZ.spawnFromDoors !== false && CBZ.cityHousing &&
        A.homeLots && A.homeLots.length && rng() < 0.35;
      if (doorBias) {
        // build a provisional ped identity by district at a sidewalk anchor, then
        // resolve its persistent home/work and shift the SPAWN to that door. We
        // cast first (cheap, sets archetype/wealth) so homeLot/workLot bias right.
        const anchor = A.weightedSidewalkPoint ? A.weightedSidewalkPoint(rng) : A.randomSidewalkPoint();
        const d0 = A.districtAt ? A.districtAt(anchor.x, anchor.z) : null;
        opts = castForDistrict(d0, rng);
        const tmpPed = { archetype: opts.archetype, wealth: opts.wealth, vendor: null, pos: { x: anchor.x, z: anchor.z }, _digs: null, _unit: null, _home: null, _work: null };
        const phase = dayPhase();
        let lot = null, wantEmerge = false;
        if (phase === "morning" || phase === "work") {
          lot = workLot(tmpPed, A);                 // "arriving for work"
        }
        if (!lot) { lot = homeLot(tmpPed, A); wantEmerge = true; }   // home (night/default)
        const door = lot && lot.building && lot.building.door;
        if (door) {
          // offset OUT along the door's outward normal so we never spawn inside a
          // collider or wedge the doorway (door.nx/nz is the INWARD normal).
          const ox = door.nx != null ? -door.nx : 0, oz = door.nz != null ? -door.nz : 0;
          p = { x: door.x + ox * 1.6 + (rng() - 0.5) * 1.2, z: door.z + oz * 1.6 + (rng() - 0.5) * 1.2 };
          if (A.clampToCity) A.clampToCity(p, PED_R);
          // carry the resolved identity + anchors onto the real ped below.
          opts._home = wantEmerge ? lot : null;
          opts._work = tmpPed._work || null;
          opts._digs = tmpPed._digs || null;
          emerge = wantEmerge;
        } else { p = anchor; }   // no usable door → just spawn at the anchor (already cast)
      }
      if (!p) {
        // ---- the original path (no door bias): density-weighted point + cast ----
        // While live playing, pick a sidewalk point strictly outside POV so no
        // civilian ever materializes inside the camera's sightline.
        const needOffscreen = g.state === "playing" && CBZ.npcTransitionSafe;
        for (let tries = 0; tries < (needOffscreen ? 12 : 1); tries++) {
          const cand = A.weightedSidewalkPoint ? A.weightedSidewalkPoint(rng) : A.randomSidewalkPoint();
          p = cand;
          if (!needOffscreen || CBZ.npcTransitionSafe(cand.x, cand.z, { minDistance: 24, maxDistance: 1e9, occlusion: true })) break;
        }
        const d = A.districtAt ? A.districtAt(p.x, p.z) : null;
        opts = castForDistrict(d, rng);
      }
      if (wantDormantAtSpawn(p.x, p.z)) opts = Object.assign({}, opts, { _spawnRigless: true });
      const ped = makePed(p.x, p.z, rng, opts);
      if (opts._role) ped._role = opts._role;   // pinned life (tourist on the strip)
      // carry resolved home/work/digs from the door-bias path (makePed inits these
      // to null; we stamp the persistent anchors so the routine reads consistent).
      if (opts._home) { ped._home = opts._home; ped._digs = opts._home; }
      if (opts._work) ped._work = opts._work;
      if (opts._digs && !ped._digs) ped._digs = opts._digs;
      if (emerge) { ped._emerge = true; ped._goalKind = "emerge"; }
      mountOrSleepSpawned(ped);
    }

    // ---- the REST of a fresh city: vagrants, vendors, then the seeders that
    //      iterate the COMPLETE ped list (gangs/security/social/vips weave
    //      couples, cliques, families, protection details). These MUST see every
    //      civilian, so when the build is sliced they run only after the queue
    //      has fully drained — never against a half-filled list. Pulled into a
    //      closure so both the synchronous path and the drained path call the
    //      exact same tail in the exact same order (rng-identical). ----
    function finishSpawn() {
      // the slice drain is complete (or never started) — clear the guard that
      // tells per-frame seeders (vips.js) NOT to self-start against a partial
      // roster mid-drain. finishSpawn weaves the COMPLETE list below.
      CBZ.citySpawnDraining = false;
      spawnVagrants(A, nVagrant);
      // VENDOR STAFFING is now LAZY + proximity-gated — see the cityStaffVendors
      // tick below. The old eager "post a body at all ~180 vendorSpots here"
      // loop (a) built 180 full rigs in one synchronous burst, and (b) RACED the
      // settlement/biome shopLots, which towngen pushes onto A.shopLots AFTER
      // buildCity() returns — so at finishSpawn time most counters were empty and
      // came up 0/180. The tick posts a real, robbable vendor only when the shop
      // is near the player and off-camera, recycles them behind you, and honours
      // citystaff's day-open / night-closed. (citystaff.js still deliberately does
      // NOT double-staff stores — that contract is preserved.)
      if (CBZ.spawnCityGangs) CBZ.spawnCityGangs();
      if (CBZ.spawnCitySecurity) CBZ.spawnCitySecurity();
      if (CBZ.citySocialInit) CBZ.citySocialInit();
      // VIP principals + protection details (city/vips.js): drafts/dresses bodies
      // that already exist, so the citywide rig count stays flat. Guarded —
      // everything still works if the file isn't loaded.
      if (CBZ.spawnCityVips) CBZ.spawnCityVips();
      // fresh city → clear the lone-wolf rampage director + any stale spree flags
      // (aigoals.js owns the director state; guarded in case load order shifts).
      if (CBZ.cityRampageReset) CBZ.cityRampageReset();
    }

    const nCiv = n - nVagrant;

    // ===== SPAWN-SLICE: drain the civilian rig burst over frames ============
    // PROBLEM: makePed() builds ~30 THREE.Mesh via character.js; doing all ~100
    // (260 in the profiler) in ONE synchronous loop is a multi-hundred-ms main-
    // thread block — the "world loads → controls freeze" hitch on city entry.
    //
    // FIX: build a budgeted number of civilians per FRAME within a small wall-
    // clock budget (performance.now), so the full count still lands over ~1-2s
    // but no single frame stalls. The seeders (gangs/social/vips) run in
    // finishSpawn() AFTER the last civilian, so they still weave the COMPLETE
    // list — zero population/logic regression, same final count, same rng order.
    //
    // GUARDED + REVERSIBLE: gated on CBZ.spawnSlice (default true). Off → the
    // exact old synchronous loop. Also forced synchronous when the scheduler
    // isn't available, or under a NET sim-host so a join in progress can't catch
    // a half-built world mid-drain (guests never reach here — mode.js skips
    // spawnCityPeds when net.noSim(); this only guards the host's own snapshots).
    // the headless PROFILER (?profile=1) spawns a city then immediately measures
    // / alarms the WHOLE list in the same tick (profile.js chaos scenario) — it
    // WANTS the full population present synchronously, not streamed in over 2s.
    // Force the old path there so benchmarks stay apples-to-apples.
    const _profiling = (typeof location !== "undefined")
      && /(?:\?|&)profile=1(?:&|$)/.test((location && location.search) || "");
    const sliceOn = (CBZ.spawnSlice !== false) && !_profiling && (typeof performance !== "undefined")
      && CBZ.onUpdate && nCiv > 0;
    if (!sliceOn) {
      // ---- ORIGINAL synchronous path (flag off / no scheduler) -------------
      for (let i = 0; i < nCiv; i++) spawnOneCivilian();
      finishSpawn();
      return;
    }

    // build a small ESSENTIAL slice up front so the street isn't empty on the
    // first rendered frame (the player spawns into bodies, not a ghost town),
    // then hand the remainder to the ONE persistent drainer below. Capped so
    // even the essential slice can't re-introduce a visible stall on the weak Mac.
    const essential = Math.min(nCiv, 12);
    for (let i = 0; i < essential; i++) spawnOneCivilian();

    // publish this run's drain JOB into module state. A NEW spawnCityPeds (mode
    // re-enter / net re-sim / host handoff) simply OVERWRITES this — clearCityPeds
    // already wiped the old roster, so the prior job is moot and is dropped. One
    // shared job object means the per-frame drainer is registered exactly ONCE
    // (below, at load), never accumulating a dead closure per city entry.
    // mark the slice as DRAINING so per-frame seeders that self-start off a
    // truthy cityPeds.length (vips.js) don't fire against the PARTIAL roster and
    // get orphaned when finishSpawn re-seeds the complete one. Cleared in
    // finishSpawn. (undefined == not draining, so this only gates the live window
    // — worst on the slow Mac where the drain outlasts a VIP slot's 2s cooldown.)
    CBZ.citySpawnDraining = true;
    // Slice finishSpawn() seeders across frames (safe now that makePed +
    // npcRevealSafe strictly block any in-POV pop-in) to eliminate the 312 ms hitch.
    // One that returns a generator is taken a piece at a time: a vagrant, a gang
    // with its house (a gang is on the list only when it is whole), a shop's guard.
    const finishSteps = [
      function () { return vagrantSteps(A, nVagrant); },
      function () { return CBZ.spawnCityGangs && (CBZ.spawnCityGangs.steps || CBZ.spawnCityGangs)(); },
      function () { return CBZ.spawnCitySecurity && (CBZ.spawnCitySecurity.steps || CBZ.spawnCitySecurity)(); },
      function () { if (CBZ.citySocialInit) CBZ.citySocialInit(); },
      function () { if (CBZ.spawnCityVips) CBZ.spawnCityVips(); },
      function () { if (CBZ.cityRampageReset) CBZ.cityRampageReset(); },
    ];
    _spawnJob = {
      built: essential, total: nCiv,
      makeOne: spawnOneCivilian, finish: finishSpawn,
      finishSteps: finishSteps, finishIdx: 0,
    };
  };

  // ---- the ONE persistent spawn drainer: registered a single time, drains the
  //      current _spawnJob a budgeted slice per frame. BUDGET_MS keeps each
  //      frame's spawn work tiny (a couple of rigs) so it folds into the
  //      existing per-frame cost instead of trading one big freeze for several
  //      medium ones; MAX_PER_FRAME caps it independently when performance.now
  //      is coarse/clamped (some browsers round it to 1ms for privacy). Order
  //      0.5 → runs BEFORE the ped think tick so a body built this frame is
  //      already live for AI/render the same frame. No-op (one cheap null check)
  //      whenever there's no pending job, so the steady-state cost is nil. ----
  /* BEHIND THE LOADING CARD THERE IS NOBODY TO SPARE. The fourteen vagrants came in one
     frame (0.65 s, two and a half on a phone), the gangs and their houses in the next
     (0.57 s), after the card had gone up. The card waits for the job now (systems/state.js
     asks CBZ.citySpawnBusy), and while it is up the job takes an eighth of a second a
     frame; in play its four milliseconds, as before. */
  const _SPAWN_CARD_MS = 125;
  CBZ.citySpawnBusy = function () { return !!_spawnJob; };
  let _spawnJob = null;
  const _SPAWN_BUDGET_MS = 4;     // ~a few rigs/frame; the full count lands in ~1-2s
  const _SPAWN_MAX_FRAME = 8;     // hard cap regardless of a coarse clock

  // A mode reset normally owns the whole population lifecycle through
  // spawnCityPeds(). The campaign prologue is the one intentional exception:
  // cancel any old sliced job and leave no live street roster until its
  // observation gate opens. This does not touch city geometry.
  CBZ.cityDeferPedPopulation = function () {
    _spawnJob = null;
    CBZ.citySpawnDraining = false;
    _campaignPopulationDeferred = true;
    if (CBZ.clearCityPeds) CBZ.clearCityPeds();
    if (CBZ.cityPopulationReset) CBZ.cityPopulationReset();
  };
  CBZ.cityPedPopulationDeferred = function () { return _campaignPopulationDeferred; };

  if (CBZ.onUpdate) CBZ.onUpdate(0.5, function () {
    if (_campaignPopulationDeferred) {
      if (g.mode !== "city") return;
      let observed = true;
      if (CBZ.cityCampaignObservationGate) {
        try { observed = CBZ.cityCampaignObservationGate("peds") !== false; }
        catch (e) { observed = true; }
      }
      if (!observed) return;
      _campaignPopulationDeferred = false;
      CBZ.spawnCityPeds((CBZ.CITY && CBZ.CITY.peds) || 90);
      return;
    }
    const job = _spawnJob;
    if (!job) return;
    // left the city mid-drain → drop the job. We do NOT force-finish: a re-entry
    // calls spawnCityPeds fresh (clearCityPeds wipes this partial roster), so an
    // abandoned city's queue is moot. Force-building the remainder here would
    // re-introduce a freeze on the exit frame — the exact hitch this removes.
    if (g.mode !== "city") { _spawnJob = null; return; }
    drain(job, !!CBZ.cardUp, CBZ.cardUp ? _SPAWN_CARD_MS : _SPAWN_BUDGET_MS);
  });
  /* ALL OF THEM BEFORE THE FIRST STEP. Behind the card the job had an eighth of a second of
     every frame, and each of those frames also walked and drew whoever was there already,
     for nobody: ten of them, a second on the Mac, three on a phone. The loop asks for it
     alone now, before the first updater is called (core/loop.js), as it was before the
     job was cut in slices at all. */
  CBZ.citySpawnWork = function (ms) { const job = _spawnJob; if (job && g.mode === "city") drain(job, true, ms); };
  function drain(job, card, budget) {
    const t0 = performance.now();
    let made = 0;
    while (job.built < job.total && (card || made < _SPAWN_MAX_FRAME)) {
      job.makeOne();
      job.built++; made++;
      if (performance.now() - t0 >= budget) break;
    }
    if (job.built >= job.total) {
      if (_spawnJob === job) {
        if (job.finishSteps && (job.it || job.finishIdx < job.finishSteps.length)) {
          if (job.finishIdx === 0) CBZ.citySpawnDraining = false;
          // At most ONE piece per frame in play so gang/security/VIP seeders never stack
          do {
            try {
              if (!job.it) { const it = job.finishSteps[job.finishIdx++](); job.it = it && it.next ? it : null; }
              if (job.it && job.it.next().done) job.it = null;
            } catch (e) { job.it = null; console.error("[peds finishSpawn step]", e); }
          } while (card && _spawnJob === job && (job.it || job.finishIdx < job.finishSteps.length) && performance.now() - t0 < budget);
          if (!job.it && job.finishIdx >= job.finishSteps.length && _spawnJob === job) _spawnJob = null;
        } else {
          _spawnJob = null;
          job.finish();
        }
      }
    }
  }

  CBZ.clearCityPeds = function () {
    // the phone budget's sleepers are part of the roster being cleared
    if (CBZ.cityDormantReturn) CBZ.cityDormantReturn(true);
    // Release moving-parent placements (aircraft seats, authored posts) before
    // disposing the roster. The shared NPC-life layer drops its cabin/actor
    // references here so a rebuilt city never points at disposed character rigs.
    if (CBZ.npcLife && CBZ.npcLife.resetCity) CBZ.npcLife.resetCity();
    // the street's brain registrations go with the roster (no dangling actors
    // in the brain's spatial hash / morale groups after a rebuild)
    if (CBZ.cityBrain) CBZ.cityBrain.reset();
    for (const p of CBZ.cityPeds) {
      // HOME-BOND release (H2): a recycled/wiped body must let go of its leased
      // unit so the next city's tenants aren't blocked. Prefer the housing.js
      // contract; else clear the occupancy fields aigoals/housing stamp directly
      // (unit.occupants[] + the home._tenants tally — W8: an array now, since a
      // unit can hold a whole household, not just one ped). All optional-chained
      // — no-op when no housing layer is loaded.
      if (CBZ.cityHomeRelease) { try { CBZ.cityHomeRelease(p); } catch (e) {} }
      else {
        if (p._unit && p._unit.occupants) {
          const oi = p._unit.occupants.indexOf(p);
          if (oi >= 0) p._unit.occupants.splice(oi, 1);
        }
        const hm = p._digs && p._digs.building && p._digs.building.home;
        if (hm && hm._tenants) hm._tenants = Math.max(0, hm._tenants - 1);
      }
      p._unit = null; p._digs = null; p._home = null; p._household = null;
      if (p.group && p.group.parent) p.group.parent.remove(p.group);
      if (p.group) p.group.traverse(function (o) {
        if (o.isSprite) return;     // sprites share an r128 geometry singleton — never dispose
        if (o.geometry && !o.geometry._shared && o.geometry.dispose) try { o.geometry.dispose(); } catch (e) {}
        // `_cbzClothKey` = city/clothes.js painted cloth. The SHARED atlas is
        // `_shared` and already skipped — but the per-rig ISO CLONE deliberately
        // is not, and a clone is a legal door into the one CanvasTexture EVERY
        // wearer of that outfit key samples. Skip both by name (the clone is
        // per-rig and about to be garbage anyway, so this costs nothing).
        if (o.material) { const m = o.material; if (Array.isArray(m)) m.forEach((x) => x && !x._shared && !x._cbzClothKey && x.dispose && x.dispose()); else if (!m._shared && !m._cbzClothKey && m.dispose) m.dispose(); }
      });
    }
    CBZ.cityPeds.length = 0;
    _pedGridList.length = _rageList.length = _gangList.length = 0;
    _scanBuf.length = _scanBuf.n = _vNearBuf.length = _vNearBuf.n = _gpBuf.length = _gpBuf.n = 0;
    for (let i = 0; i < _pgUsedN; i++) _pgHead[_pgUsed[i]] = -1;      // (and the index points at nobody)
    _pgUsedN = 0;
    _corpseClear();            // the roster is gone; so is every body on it
    _coverList.length = 0; gunpointFocus = gpPick.ped = null; gunpointTime = 0;
    CBZ.citySalvage?.clear();
    while (CBZ.cityDrops.length) removeDrop(CBZ.cityDrops.length - 1);
    if (CBZ.citySecurity) CBZ.citySecurity.length = 0;
    // the garrison's chain of command rebuilds with the world — badge zero
    // again, so the same seed stands the same unit up (determinism law).
    _milSlot = 0;
  };

  // ===== LAZY VENDOR STAFFING (proximity + NPC_SPAWN_HIDE + day/night) =========
  // A real, killable, robbable vendor ped stands at each shop's vendorSpot — but
  // only the shops round the player at any moment carry a body, built a few per
  // frame (never 180 at once) and let go once nobody can see them.
  //
  // WHERE HE IS POSTED FROM (owner 2026-12-09: Saltlands' clerks "only spawn
  // in when you get inside the store, it looks like a ghost town from running
  // or driving up"). The post radius was 55 m, inside a top-tier drawn band
  // (115 m), and a counter inside 45 m that the camera faced was refused: you
  // run or drive AT a shop, so its counter was always faced, and the clerk was
  // posted only once you were inside and turned round. Now he is posted from
  // CBZ.pedDrawBand().post, a margin past the drawn band, where nothing of him
  // can be seen whatever the camera faces; inside that he is posted only where
  // the camera cannot see the counter (a teleport, a load), never in view.
  if (CBZ.CONFIG.LAZY_VENDORS == null) CBZ.CONFIG.LAZY_VENDORS = true;
  function vendIn() { return CBZ.pedDrawBand().post; }
  const VEND_POST_BUDGET = CBZ.isMobileDevice ? 1 : 2;   // full rigs built per tick — spreads the cost
  let _vendScan = 0;
  // dedicated rng: the per-frame post cadence is player-relative (already
  // non-deterministic per client), so it must NOT draw on the shared seeded
  // `rng()` stream that world/civilian spawns depend on (order-fragile).
  let _vseed = 0x51ed;
  function vrng() { _vseed = (_vseed * 1103515245 + 12345) & 0x7fffffff; return _vseed / 0x7fffffff; }
  // config.js's one visibility contract: past the band's edge always; inside
  // it only off the padded screen or behind a wall (glass does not hide him)
  function vendorPlaceSafe(x, z) { return !CBZ.npcMintSafe || CBZ.npcMintSafe(x, z, 0); }
  /* HIS SHOPKEEPER IS CUT BETWEEN TWO STEPS. A new face, a cut of hair or a coat nobody wore yet was 30 to 60 ms in the step you came
     near the shop. The first thing missing for him is cut in pieces; the round asks again until he can be made of what is there. */
  let _vendCut = null;
  function vendorLater(q) { _vendCut = CBZ.inPieces(q.steps ? q.steps() : (function* () { q(); })(), { name: "a shopkeeper", near: true }); }
  function postVendor(lot, now) {                       // (now: he was set down in the shop this moment, and the man stands there already: all of him in this step)
    const b = lot.building, vs = b && b.vendorSpot; if (!vs) return null;
    // the Ammu-Nation gunsmith (and the security firm, and the law) keep a gun behind the
    // counter — of course. Robbing/downing them drops it for the taking. A
    // higher nerve makes them stand their ground rather than flee.
    const packsHeat = lot.kind === "guns" || lot.kind === "security";
    // THE SAME KEEPER TOMORROW: he came off one running stream, so each time a shop came back
    // into the world another face stood behind its counter. The shop has its own stream now;
    // a dead man's successor is somebody else. (His cash stays on the running one: emptied
    // today, he does not have the very same sum again after a walk round the block.)
    if (lot._keeper && lot._keeper.dead) { lot._keeperNo = (lot._keeperNo | 0) + 1; lot._keeper = null; }
    const his = CBZ.seedStream ? CBZ.seedStream("vendor:" + Math.round(vs.x) + ":" + Math.round(vs.z) + ":" + (lot._keeperNo | 0)) : vrng;
    const ped = makePed(vs.x, vs.z, his, {
      rigSeed: ((Math.imul(Math.round(vs.x * 8), 73856093) ^ Math.imul(Math.round(vs.z * 8), 19349663)) + (lot._keeperNo | 0) * 7919) >>> 0,
      later: !now && CBZ.inPieces && !CBZ.cardUp && g.state === "playing" ? vendorLater : null,
      vendor: lot, kind: "vendor", wealth: 0.7, cash: 80 + ((vrng() * 200) | 0),
      aggr: packsHeat ? 0.55 : 0.3, outfit: b.keeperWear || undefined,
      archetype: "merchant", job: CBZ.shopKeeper ? CBZ.shopKeeper(lot).toLowerCase() : "clerk", allowVisibleSpawn: !!now,
      armed: packsHeat, weapon: packsHeat ? (lot.kind === "guns" ? "Carbine" : "Pistol") : null,
    });
    if (!ped) return null;
    if (packsHeat) { ped.nerve = 0.85; ped.ammo = 40; }
    // (a country's own uniform: src/frontier/law.js)
    if (CBZ.frontier && CBZ.frontier.lawDress && CBZ.cityLawOffice && CBZ.cityLawOffice(lot)) CBZ.frontier.lawDress(ped, CBZ.frontier.townOfLot(lot));
    ped.group.rotation.y = vs.face;
    const root = (pedArena() && pedArena().root) || CBZ.scene;
    root.add(ped.group);
    CBZ.cityPeds.push(ped);
    b.vendor = lot._keeper = ped; ped._vsX = vs.x; ped._vsZ = vs.z;
    return ped;
  }
  /* ONE BODY OFF THE ROSTER (a vendor whose shop shut, an island townsman
     the camera left behind): his brain lets go, his lease goes back, every
     index built from the roster forgets him, his rig is freed. The caller
     has already made sure nobody can see him go (systems/leave.js's rule). */
  function removeVendor(ped) {
    if (CBZ.cityHomeRelease) { try { CBZ.cityHomeRelease(ped); } catch (e) {} }
    CBZ.cityPedOff(ped);
    freeBody(ped);
  }
  // OFF THE ROSTER, and so off every index built from it and out of the line of waiting work; his brain lets go too
  CBZ.cityPedOff = function (ped) {
    if (CBZ.cityBrain && CBZ.cityBrain.release) { try { CBZ.cityBrain.release(ped); } catch (e) {} }
    const i = CBZ.cityPeds.indexOf(ped);
    if (i >= 0) CBZ.cityPeds.splice(i, 1);
    CBZ.cityDormDrop(ped);     // asleep (the phone budget): never woken again
    if (ped._unit && !ped.dead) CBZ.cityHousing?.release(ped);      // (his flat is free again: the house kept him, body and all)
    _corpseDrop(ped); _coverDrop(ped);
    if (ped.char && CBZ.forgetGunJobs) CBZ.forgetGunJobs(ped.char);
  };
  // HIS BODY, for good (an officer's too, city/police.js)
  const freeBody = CBZ.cityFreeBody = function (ped) {
    rigGone(ped.char); CBZ.farcullForget?.(ped.group);
    // (a shop asks its last keeper one thing, whether he is dead: it kept the whole of him for that)
    const lot = ped.vendor; if (lot && lot._keeper === ped) lot._keeper = ped.dead ? { dead: true } : null;
    if (ped._tailorJ) { ped._tailorJ.drop(); ped._tailorJ = null; }
    if (ped.group && ped.group.parent) ped.group.parent.remove(ped.group);
    if (ped.group) ped.group.traverse(function (o) {
      if (o.isSprite) return;   // sprites share an r128 geometry singleton — never dispose
      if (o.geometry && !o.geometry._shared && o.geometry.dispose) try { o.geometry.dispose(); } catch (e) {}
      // painted cloth (`_cbzClothKey`) is never disposed here — see clearCityPeds
      if (o.material) { const m = o.material; if (Array.isArray(m)) m.forEach((x) => x && !x._shared && !x._cbzClothKey && x.dispose && x.dispose()); else if (!m._shared && !m._cbzClothKey && m.dispose) m.dispose(); }
    });
  };
  // (for everybody else: one in view walks off first, and a body in view lies where it lies until the corpse law takes it)
  CBZ.cityDespawnPed = function (ped) {
    if (!ped || CBZ.leave && CBZ.leave.later(ped, CBZ.cityDespawnPed)) return;
    if (ped.dead && !ped.culled && !ped.collected && g.state === "playing" && !CBZ.cardUp && CBZ.cityPeds.indexOf(ped) >= 0 && CBZ.corpseMayReap && !CBZ.corpseMayReap(ped)) return;
    removeVendor(ped);
  };
  CBZ.cityPostVendor = postVendor;      // (city/shopnight.js: the keeper who comes in at his door, the one who comes down the stairs)

  /* ---- THE PHONE POPULATION BUDGET: the crowd nobody can see sleeps ------
     Measured on the phone profile (390x844 iPhone UA, seed 90210, Gang City
     spawn): ~400 bodies on CBZ.cityPeds against the jail game's ~156, and
     every street system (the ped tick, bodymove, reactions, humancontact,
     combat scans, cityevents, actorweapons ...) walks that list every frame:
     ~60% of a 34 ms sim. ~220 of them stood past 150 m, far outside a
     phone's 45-110 m ped draw.

     So on a phone or tablet, when the live list is over budget, the AMBIENT
     bodies farthest from both the eye and the player (past SLEEP_M) leave
     it: off CBZ.cityPeds, out of the scene, released from the street brain
     (it re-adopts on demand) and from the corpse / gunpoint indexes - the
     same steps removeVendor takes, minus the dispose and the home release.
     The person is KEPT: home, work, wallet, identity. When the player or
     the eye comes within WAKE_M of where they stand they are put back
     exactly as they were, whatever the budget, so the street round the
     player is never thinner than before.

     AMBIENT is everybody nobody else owns: no gang or faction, no posted
     role (city/occupy.js `_occupySrc`), no vendor / staff / guard post, not
     a companion, recruit, wanted, armed, alarmed or busy body. Those stay
     live wherever they are; the budget is met only from the rest.
     CONFIG.PHONE_PED_BUDGET (phone 120, tablet 160; 0 = off; desktop off). */
  const DORM_ON = !!CBZ.isMobileDevice;
  if (CBZ.CONFIG.PHONE_PED_BUDGET == null) CBZ.CONFIG.PHONE_PED_BUDGET = DORM_ON ? (CBZ.deviceClass === "phone" ? 65 : 160) : 0;
  const SLEEP_M = 190, WAKE_M = 160;
  const _dorm = [];
  CBZ.cityDormantPeds = _dorm;
  function ambient(p) {
    if (!p || p.dead || p.isPlayer || p._parked || p.inCar || p.culled) return false;
    if (p.gang || p.faction || p._occupySrc || p.vendor || p.staffPost || p.guard || p._post || p.homeGuard) return false;
    if (p.companion || p.controlled || p.recruited || p.isBoss || p._vip || p.kind === "cop" || p.kind === "gang") return false;
    if ((p.npcWanted | 0) > 0 || p.armed || p.rage || p.reportState || p.approach || p.alarmed > 0 || p.npcHeat > 0) return false;
    if (p.ko > 0 || p._boardOwn || p._climb || p._bumHunt || p._killer || p._fugitive || p.enterT > 0) return false;
    // the islands' people and regionlife's keep their own ring (they despawn
    // whoever is on the roster past it and count only the roster: asleep, a
    // body was never recycled and a new one was minted in his place)
    if (p._isleRoot || p._regionLife) return false;
    // a seated passenger (entities/npclife.js attach: airliner cabins, ferry
    // decks) sleeps with the rest: measured, 75 of the far bodies at the
    // downtown spawn were cabin passengers kilometres away. Woken, the rig
    // goes back on its own seat (_dormParent).
    if (g && p === g.cityPartner) return false;
    return true;
  }
  /* THE OWNED CROWD SLEEPS TOO, by distance, not by budget (phone tier).
     Measured at the downtown spawn on the phone profile: 290 live bodies with
     the budget met, ~150 of them POSTED: 77 gang HQ garrison up the towers
     (city/occupy.js via gangs.js), 41 venue staff (city/citystaff.js), and
     gate-lounge, speedway, sunbather, civic and shop posts kilometres away.
     None of them is drawn past the rig's 95 m cut, and a posted body does
     nothing but stand there, so a posted body past OWNED_SLEEP_M (an upper
     floor's garrison past INDOOR_SLEEP_M: walls hide him) sleeps exactly as
     an ambient one does and wakes as the player comes. Its owner keeps it:
     the owners that re-man a "swept" post (citystaff.js, occupy.js
     liveBudget) read `_dormant` as present, so nobody is replaced.
     Never asleep: principals and their details (govcomplex / power /
     protection: hitman and succession code finds them on the roster), a
     body in a fight, alarmed, wanted, on an errand, or a campaign mark. */
  const OWNED_SLEEP_M = 130, OWNED_WAKE_M = 112, INDOOR_SLEEP_M = 75, INDOOR_WAKE_M = 60;
  const KEEP_SRC = /^(govcomplex|power|protection|interior:robbery|hitman|agency)/;
  // (?cfg_PHONE_OWNED_SLEEP=0: the A/B switch)
  if (CBZ.CONFIG.PHONE_OWNED_SLEEP == null) CBZ.CONFIG.PHONE_OWNED_SLEEP = true;
  function ownedSleepM(p) {
    if (!DORM_ON || CBZ.CONFIG.PHONE_OWNED_SLEEP === false || !p || p.dead || p.isPlayer || p._parked || p.inCar || p.culled) return 0;
    const posted = p._occupyGarrison || p._occupySrc || p.staffPost;
    if (!posted) return 0;
    if (p._occupySrc && KEEP_SRC.test(p._occupySrc)) return 0;
    if (p.isBoss || p._vip || p.vip || p._vipGuard || p._milli || p._milliGuard || p._campaignTarget || p._protUnit) return 0;
    if (p.companion || p.controlled || p.recruited || p._farDraw || p.moveOrder) return 0;
    if ((p.npcWanted | 0) > 0 || p.rage || p.reportState || p.approach || p.alarmed > 0 || p._occupyAwake || p.state === "fight" || p.state === "flee") return 0;
    if (p.ko > 0 || p._boardOwn || p._climb || p._killer || p._fugitive || p._ladder || p.enterT > 0) return 0;
    if (CBZ.custody && CBZ.custody.holds && CBZ.custody.holds(p)) return 0;
    if (g && p === g.cityPartner) return 0;
    return (p._occupyY || 0) > 2.5 ? INDOOR_SLEEP_M : OWNED_SLEEP_M;
  }
  /* ---- THE FAR RECORD: past the drawn band a person is a row of numbers ----
     (phone tier; CONFIG.PHONE_PERSON_RECORD, ?cfg_PHONE_PERSON_RECORD=0 turns
     it off, live.) Measured round seven at the downtown spawn on the phone
     profile, CPU 4x, one session: taking the ~100 quiet people standing past
     80 m off the roster cut the person loop from 14.0 to 8.6 ms and the whole
     step from 72 to 57 ms. The person loop was only part of it: some twenty
     street systems walk CBZ.cityPeds every frame (pedinstance, bodymove,
     actorweapons, humancontact, reactions, combat, gangs, interactions,
     squadai, brain_city, traffic ...) and paid for every far body as well.

     That ~100 is the upper bound: it took everybody but the police, the
     wanted and the fighting. The record takes the ones whose readers it
     could prove safe (recordable() below), which at the spawn is the far
     street, the AI gangs and the posts; the power structure's scripted
     bodies (councillors, details, principals, job crews) stay whole.

     So on a phone the sleepers above stop being only the far ambient crowd
     and the far posts: ANY person past recM() from both the player and the
     camera who is in nothing and owned by no script (recordable() below)
     leaves the roster for the record, and comes back at recWakeM(): outside
     the farthest a phone can draw a person (its band, held to 1.6x of it
     while you watch). It is the same sleeper list (CBZ.cityDormantPeds,
     `_dormant` on the person: the owners that count a post read it as
     present) with its hot state in typed arrays a row each, index = place
     in the list: where he stands, which way he faces, his pace, how long
     he still waits, and up to REC_ROUTE points of the walk he was on (his
     nav route, its goal, then his errand's path), which the record keeps
     walking (straight between the points: they are the navigator's own,
     already round the walls), and at its end he picks his next errand
     (recErrand, the one read of the person while he is a record). Per frame
     nothing else reads him: he is off every list built from the roster. The person object is KEPT, cold: a home, a job, a family, a
     gang roster and every mission hold him by reference, so the identity
     cannot be dropped and rebuilt (and it is not where the memory is: the
     rig is, ~60 KB of it, and that goes after RIG_REL_T s as every
     sleeper's does, THE SLEEPER'S RIG, and is built again identical on
     waking). Woken he stands where the record walked him, faces its way,
     holds the rest of his errand, and thinks on his first tick.

     WHAT WAKES A RECORD sooner: an owner putting him back on the roster or
     killing him (the beat sees it), a scope or the binoculars on him (the
     lens wakes what it looks at, as city/hitman.js draws it), and any code
     that needs him whole: CBZ.cityPersonWake(p), CBZ.cityRecordsWakeNear(x,
     z, r) for a blast or a scene far from the player. */
  const _recExplicit = CBZ.CONFIG.PHONE_PERSON_RECORD != null;
  if (!_recExplicit) CBZ.CONFIG.PHONE_PERSON_RECORD = DORM_ON && CBZ.deviceClass === "phone";
  function recHostOn() { return !_recExplicit && CBZ.deviceClass !== "phone" && !!(CBZ.net && CBZ.net.isHost && CBZ.net.isHost()); }
  function recOn() { return DORM_ON && (CBZ.CONFIG.PHONE_PERSON_RECORD !== false || recHostOn()); }
  // PAST THE LAST MAN ONE SEES (seeFar), and a margin more the faster he comes: whoever is a note in a book has no body
  // to draw. It was eighty-eight metres in Gang City on a phone, and mechanics, guards and drivers stood there of a
  // sudden in the open street, seven points tall. (180 m at the least on a desktop, from every player in the room)
  function recWakeM() { return Math.max(CBZ.deviceClass === "phone" ? hotM() : 180, CBZ.CONFIG.PED_BODY_FAR === false ? 0 : Math.sqrt(VIS_D2) + 12 + ringV()); }   // (?cfg_PED_BODY_FAR=0: the old ring, to measure this one against)
  // ...and from here on whoever is busy and nobody sees thinks at the far rate
  function hotM() { return CBZ.deviceClass === "phone" ? Math.max(76, VIS_LOW * 1.6 + 4) : recWakeM(); }
  function recM() { return recWakeM() + 12; }
  const REC_ROUTE = 6, REC_RIG_REL_T = 15;      // (two on a phone: whoever looked round had them all built again)
  const REC_CLS_AMBIENT = 1, REC_CLS_POST = 2, REC_CLS_FAR = 3;
  // the rows (struct of arrays; row k is _dorm[k])
  let rX = new Float32Array(0), rZ = rX, rYaw = rX, rSpd = rX, rWait = rX, rWake = rX, rRX = rX, rRZ = rX;
  let rRN = new Uint8Array(0), rRI = rRN, rTI = rRN, rCls = rRN, rMoved = rRN, rIn = rRN;
  function recGrow(need) {
    if (rX.length >= need) return;
    const cap = need + 128;
    const F = function (a, m) { const b = new Float32Array(cap * (m || 1)); b.set(a); return b; };
    const U = function (a) { const b = new Uint8Array(cap); b.set(a); return b; };
    rX = F(rX); rZ = F(rZ); rYaw = F(rYaw); rSpd = F(rSpd); rWait = F(rWait); rWake = F(rWake);
    rRX = F(rRX, REC_ROUTE); rRZ = F(rRZ, REC_ROUTE);
    rRN = U(rRN); rRI = U(rRI); rTI = U(rTI); rCls = U(rCls); rMoved = U(rMoved); rIn = U(rIn);
  }
  function recCopy(from, to) {
    rX[to] = rX[from]; rZ[to] = rZ[from]; rYaw[to] = rYaw[from]; rSpd[to] = rSpd[from]; rWait[to] = rWait[from]; rWake[to] = rWake[from];
    rRN[to] = rRN[from]; rRI[to] = rRI[from]; rTI[to] = rTI[from]; rCls[to] = rCls[from]; rMoved[to] = rMoved[from]; rIn[to] = rIn[from];
    const a = from * REC_ROUTE, b = to * REC_ROUTE;
    for (let j = 0; j < REC_ROUTE; j++) { rRX[b + j] = rRX[a + j]; rRZ[b + j] = rRZ[a + j]; }
  }
  // out of the list: the last row takes the hole (order means nothing here)
  function recRemove(k) {
    const last = _dorm.length - 1;
    if (k !== last) { const q = _dorm[last]; _dorm[k] = q; recCopy(last, k); if (q) q._recK = k; }
    _dorm.length = last;
  }
  function recIndex(p) {
    const k = p._recK;
    if (k != null && _dorm[k] === p) return k;
    return _dorm.indexOf(p);
  }
  /* WHO MAY BE A RECORD. Decided from the readers, not from the person: the
     round-seven census found ~570 places that read CBZ.cityPeds, and the
     ones a record can break are the owners that read "not on the roster"
     as GONE (and then re-man, respawn, fail a contract, end a job, dissolve
     a power) and the jobs that bind a mark. Those owners' people stay whole
     wherever they stand; the rest is the street: the ordinary crowd, the
     AI gangs' men (their gang holds them by reference, a war wakes its
     ground and its raiders, below), and the posts city/occupy.js and
     city/citystaff.js already count while asleep. So a person is NOT a
     record while:
       - anything is happening to him (a fight, a flight, rage, alarm, heat,
         a report, an approach, a knockout, a bleed, a vault, a ladder, a
         door, a car, a hunt, a raid, a windup, a scare, a short hold);
       - anybody else steers him (controlled, an order, a companion, a
         recruit, the partner, custody, a restraint, the glass on him);
       - he is the law (a cop, police) or of a faction or organization (the
         army and its bunkers, a cell, the player's crew; a security firm's
         or the state's man only while he is not on a post);
       - he is a principal or a detail (boss, VIP, millionaire, power,
         protection, an office, a KEEP_SRC post), or posted by an owner that
         reads the roster (garrison `_post` holders that occupy/citystaff do
         not own, the islands' posts and walkers, regionlife's ring, a
         compound crew, a repo crew, a scene, a protest, a fire squad);
       - he is a mark (hitman, campaign, agency, a contract, a bounty);
       - he stands inside a hot spot (cityRecordHot: a gang war's ground).
     `eyes` is where he is measured from (player, camera, a guest's actor). */
  const HOT = [];
  // the record's own clock: simulated seconds (holds and hot spots are sim
  // time, so a throttled or stepped frame does not shorten them)
  let _recClock = 0;
  function inHot(x, z) {
    if (!HOT.length) return false;
    const now = _recClock;
    for (let i = HOT.length - 1; i >= 0; i--) {
      const h = HOT[i];
      if (now > h.until) { HOT.splice(i, 1); continue; }
      const a = x - h.x, b = z - h.z;
      if (a * a + b * b < h.r * h.r) return true;
    }
    return false;
  }
  // nobody with a part to play: he may be taken off the street when nobody looks
  function mayLeave(p) {
    if (!p || !p.pos || p.dead || p.isPlayer || p._parked || p.inCar || p.culled) return false;
    // (a seated passenger sleeps as the ambient crowd always did: npclife.js
    // puts him back on his own seat, and nobody else reads him)
    if (p._npcAttached && !ambient(p)) return false;
    if (p.kind === "cop" || p.isCop || p.swat || p.organization || p._cellRank) return false;
    // an AI gang's man (city/gangs.js stamps faction = his gang) is the street,
    // and so is a POSTED man of the state or a security firm (occupy.js and
    // citystaff.js count a post while asleep, garrison.js and power.js keep
    // his post and his detail); any other faction (police, the army, the
    // player's crew), a walking detail and the player's own gang stay whole
    if (p.faction && !(p.gang && p.faction === p.gang) &&
        !((p.faction === "state" || p.faction === "security") && (p._occupySrc || p.staffPost || p._occupyGarrison))) return false;
    if (p.gang && (p.gang === "player" || p.gang === playerGangId())) return false;
    if (p.protectGang === "player") return false;
    if (p.companion || p.controlled || p.recruited || p.moveOrder || p._farDraw || p.restraint || p._kinHeld) return false;
    if (p.isBoss || p._vip || p.vip || p._vipGuard || p._milli || p._milliGuard || p._protUnit || p._protect || p._power || p._officeAt || p._presOfficer) return false;
    if (p._powerOf && !(p._occupySrc || p.staffPost)) return false;
    if (p._campaignTarget || p._campaignCaptive || p._campaignRole || p._hitMark || p._hmJob || p._hmArmy || p._hmStaff || p._agency || p._agencyMark || p._contractId || p.bounty > 0) return false;
    if (p._occupySrc && KEEP_SRC.test(p._occupySrc)) return false;
    if (p._post && !(p._occupySrc || p.staffPost || p._occupyGarrison)) return false;
    if (p._isleRoot || p._islandPost || p._isleWalk || p._regionLife || p._compoundCrew || p._repo || p._scene || p._sceneRole || p._protest || p._mob || p._fireSquad || p._presRaid || p._crowd || p._hideout) return false;
    if (g && p === g.cityPartner) return false;
    return true;
  }
  function recordableCore(p, x, z) { return mayLeave(p) && !engaged(p, x, z); }
  // the moment: something is happening to him, somebody steers him, he is
  // held, or he stands on a hot spot (every row class re-asks this each beat)
  function engaged(p, x, z) {
    if ((p.npcWanted | 0) > 0 || p.rage || p.reportState || p.approach || p.alarmed > 0 || p.npcHeat > 0 || p.raidT > 0) return true;
    if (p.companion || p.controlled || p.recruited || p.moveOrder || p._farDraw || p.restraint || p._kinHeld) return true;
    if (p._recKeep || (p._recHold && p._recHold > _recClock)) return true;
    const st = p.state;
    if (st === "fight" || st === "flee" || st === "confront" || st === "surrender" || st === "chase" || st === "stalk" || st === "charge" || st === "loot") return true;
    if (p._occupyAwake || p.rampage || p._squareUp || p._mugFleeT > 0 || p.offenseT > 0 || p.poseCower > 0 || p._scareT > 0) return true;
    if (p.ko > 0 || p.ragdoll || (p._vt && (p._vt.live || p._vt.collapsed))) return true;
    if (p._boardOwn || p._climb || p._bumHunt || p._killer || p._fugitive || p._ladder || p._traversal || p.enterT > 0) return true;
    if (CBZ.custody && CBZ.custody.holds && CBZ.custody.holds(p)) return true;
    return inHot(x, z);
  }
  function recordable(p) { return !!p && !p._dormant && !!p.pos && recordableCore(p, p.pos.x, p.pos.z); }
  /* A PLACE THAT MUST RUN WHOLE wherever the player is: the records within
     r of (x, z) wake now, and for `secs` nobody inside it becomes one
     (city/gangs.js: a war's contested lot, so its defenders are there when
     the raiders arrive). */
  CBZ.cityRecordHot = function (x, z, r, secs) {
    if (!(r > 0) || !isFinite(x) || !isFinite(z)) return;
    HOT.push({ x: x, z: z, r: r, until: _recClock + Math.max(1, secs || 30) });
    if (HOT.length > 24) HOT.shift();
    // a few now; the rest within REC_RECHECK_S, a rig a frame (the rows are
    // re-asked, and a hot spot is an answer): a war is ~20 s from its push
    // to the lot, and twenty rigs built in one frame is a phone's hitch
    CBZ.cityRecordsWakeNear(x, z, r, "hot", 1);
  };
  // the eyes the ring is measured from: the player, the camera, and on a
  // host each guest's actor (net/networld.js simulates the city for them)
  const _eyes = [];
  function eyesNow() {
    _eyes.length = 0;
    const P = CBZ.player, cam = CBZ.camera;
    if (!P || !P.pos) return 0;
    _eyes.push(P.pos.x, P.pos.z);
    if (cam) _eyes.push(cam.position.x, cam.position.z);
    if (CBZ.netRemoteList && CBZ.net && CBZ.net.isHost && CBZ.net.isHost()) {
      try {
        const L = CBZ.netRemoteList([]);
        for (let i = 0; i < L.length && i < 8; i++) {
          const R = L[i], q = R && (R.pos || (R.group && R.group.position));
          if (q && isFinite(q.x)) _eyes.push(q.x, q.z);
        }
      } catch (e) {}
    }
    return _eyes.length;
  }
  function eyeD2(x, z) {
    let m = 1e18;
    for (let i = 0; i < _eyes.length; i += 2) { const a = x - _eyes[i], b = z - _eyes[i + 1], d = a * a + b * b; if (d < m) m = d; }
    return m;
  }
  /* BEHIND EVERYBODY'S BACK, and further than a hundred and ten metres: who stands there needs no body yet, for in the picture he
     would be six points tall. Awake to the last man one sees, whichever way one looks, was a hundred bodies more in a town, and a
     third of a phone's frame. (A guest looks his own way: net/networld.js netFaces.) */
  const ASIDE = 110; let _dirX = 0, _dirZ = 0;
  function lookNow() { const e = CBZ.camera && CBZ.camera.matrixWorld && CBZ.camera.matrixWorld.elements; if (!e) { _dirX = _dirZ = 0; return; } const h = Math.hypot(e[8], e[10]) || 1; _dirX = -e[8] / h; _dirZ = -e[10] / h; }
  function aside(x, z, r) {
    if (!(_dirX || _dirZ) || glassOn()) return false;
    for (let i = 0; i < 4 && i < _eyes.length; i += 2) { const a = x - _eyes[i], b = z - _eyes[i + 1], d = Math.sqrt(a * a + b * b); if (d < r || a * _dirX + b * _dirZ > d * 0.2) return false; }
    return !(_eyes.length > 4 && (!CBZ.netFaces || CBZ.netFaces(x, z, r)));
  }
  /* HOW HE WALKS, AND HOW FAST WHEN NOTHING HURRIES HIM. baseSpeed (1.5 to 2.5 m/s) is what a body is good for: a flight, a
     fight, a run to a policeman are multiples of it, and other files scale it. Strolled at, it had a whole town on the march.
     A walk is the man's own (entities/gait.js walkStyle: his years, his weight, his shoes, his trade), near 1.3 m/s, a little
     quicker for whoever is quick on his feet. */
  const _wf = { age: 0, tough: 0, tired: 0, posh: 0, hurry: 0, drunk: 0, soldier: 0, style: null, seed: 0 };
  const TOUGH = { thug: 1, gangster: 1, mobster: 1, made: 1, security: 1, militant: 1 }, OFFICE = { professional: 1, exec: 1, official: 1, office: 1 }, TOIL = { worker: 1, laborer: 1 };
  function strollOf(ped) {
    const ch = ped.char, WS = CBZ.walkStyle, b = ped.baseSpeed || 1.5;
    if (!WS || !ch || !ch.parts) return b;
    if (ped.drunk && !(ped.drunk > CBZ.now)) { ped.drunk = 0; ch._wsWho = null; }
    if (ch._wsWho !== ped) {
      const h = roleHash(ped, 0x3A1C), t = ped.archetype;
      _wf.drunk = ped.drunk || ped.vagrant && h > 0.72 ? 1 : 0;
      _wf.age = ped.ageYears || 0; _wf.seed = h * 1000;
      _wf.soldier = ped.milRank || t === "military" || t === "soldier" ? 1 : 0;
      _wf.tough = ped.gang || TOUGH[t] ? 0.4 + h * 0.6 : ped.aggr > 0.8 ? 0.6 : 0;
      _wf.tired = ped.vagrant || t === "vagrant" || t === "tweaker" || ped.drugUser && h < 0.6 || TOIL[t] && h < 0.4 ? 0.8 : 0;
      _wf.posh = ped.affluent ? 0.8 : OFFICE[t] ? 0.4 + h * 0.4 : 0; _wf.hurry = OFFICE[t] && h < 0.45 ? 1 : 0;
      _wf.style = t === "tourist" ? "amble" : null;
      WS.know(ch, _wf); ch._wsWho = ped;
    }
    return WS.stroll(ch, b);
  }
  CBZ.cityStroll = strollOf;
  // he has had too many, for so many seconds: his walk has it (ped.drunk: until when)
  CBZ.cityPedDrunk = function (ped, s) { if (!ped || !ped.char || ped.char.child) return; ped.drunk = (CBZ.now || 0) + s * 1000; ped.char._wsWho = null; };
  // the pace a record walks at: only a body that was walking an errand
  const REC_WALK = { walk: 1, wander: 1 };
  function recPace(p) {
    if (!REC_WALK[p.state] || p.vendor || p.staffPost || p._occupySrc || p._occupyGarrison || p._post || p.guard) return 0;
    if (p.char && p.char.sitting) return 0;
    return p._role === "jogger" ? (p.baseSpeed || 1.5) * 1.5 : strollOf(p);
  }
  function recFill(p, k, cls) {
    rX[k] = p.pos.x; rZ[k] = p.pos.z;
    rYaw[k] = p.group && p.group.rotation ? p.group.rotation.y : 0;
    rCls[k] = cls; rMoved[k] = 0; rRI[k] = 0; rRN[k] = 0; rTI[k] = 255; rSpd[k] = 0;
    rIn[k] = (p._occupyY || 0) > 2.5 ? 1 : 0;
    rWait[k] = p.pause > 0 ? p.pause : 0;
    rWake[k] = recWakeOf(k);
    p._recK = k;
    if (cls !== REC_CLS_FAR) return;
    const sp = recPace(p); if (!sp) return;
    const o = k * REC_ROUTE;
    let n = 0;
    const add = function (x, z) {
      if (n >= REC_ROUTE || !(x === x) || !(z === z)) return;
      if (n && Math.abs(rRX[o + n - 1] - x) < 0.3 && Math.abs(rRZ[o + n - 1] - z) < 0.3) return;
      rRX[o + n] = x; rRZ[o + n] = z; n++;
    };
    // the navigator's route (its points are already round the walls), then
    // its goal: the navigator writes its WAYPOINT into p.target, the errand's
    // own point is S.gx/gz
    const S = p._nav;
    let full = false;
    if (S && S.pts && S.pts.length) {
      for (let j = S.i | 0; j < S.pts.length; j++) add(S.pts[j].x, S.pts[j].z);
      full = n >= REC_ROUTE;
      if (S.wx != null) add(S.gx, S.gz); else if (p.target) add(p.target.x, p.target.z);
    } else if (p.target) add(p.target.x, p.target.z);
    // (a route too long for the row never reaches the target: no path point
    // is spent on waking)
    rTI[k] = n && !full ? n - 1 : 255;
    // then the rest of the errand's path (path[0] is that target)
    const path = p.path;
    if (path && path.length > 1 && n && !full) for (let j = 1; j < path.length; j++) add(path[j].x, path[j].z);
    rRN[k] = n;
    if (n) rSpd[k] = sp;
  }
  // the wake ring of a row: the record's own; when the record is switched off
  // the old rules (a post's ring, the ambient crowd's 160 m) and a far record
  // wakes now (0 = the beat wakes it)
  function recWakeOf(k) {
    const cls = rCls[k];
    if (cls === REC_CLS_POST && rIn[k]) return INDOOR_WAKE_M;
    if (recOn()) return recWakeM();
    return cls === REC_CLS_POST ? OWNED_WAKE_M : cls === REC_CLS_AMBIENT ? WAKE_M : 1e5;
  }
  // the row back onto the person (waking, or the beat's sync for readers
  // that hold him by reference)
  function recSync(p, k) {
    if (!rMoved[k] || !p.pos) return;
    p.pos.x = rX[k]; p.pos.z = rZ[k];
  }
  function recRestore(p, k) {
    if (rWait[k] > 0) p.pause = rWait[k]; else if (p.pause > 0 && rCls[k] === REC_CLS_FAR) p.pause = 0;
    if (!rMoved[k]) return;
    recSync(p, k);
    // the record walked straight between its points; an errand's street hop
    // can cut a block corner, so a body that wakes inside a footprint steps
    // out to the nearest open cell (the navigator's grid, 0.4 m)
    const G = CBZ.navGrid;
    if (G && G.ready && G.ready() && G.inWindow(p.pos.x, p.pos.z) && !G.standable(p.pos.x, p.pos.z)) {
      const id = G.nearestFree(p.pos.x, p.pos.z, 40);
      if (id >= 0) { const c = G.cellCentre(id); p.pos.x = c.x; p.pos.z = c.z; recStats.unstuck++; }
    }
    if (p.group && p.group.rotation) p.group.rotation.y = rYaw[k];
    // the route he was on is the record's now: the navigator plans afresh
    // from where he stands, toward the errand's own point
    const S = p._nav;
    if (S && S.pts) { if (S.wx != null && p.target && p.target.set) p.target.set(S.gx, 0, S.gz); S.pts = null; S.wx = S.wz = null; }
    const ri = rRI[k], ti = rTI[k];
    if (p.path && p.path.length && ti !== 255 && ri > ti) {
      p.path.splice(0, Math.min(p.path.length, ri - ti));
      if (p.path.length) { if (p.target && p.target.set) p.target.set(p.path[0].x, 0, p.path[0].z); }
      else p.path = null;
    }
    if (ri >= rRN[k] && p.target && p.target.set) { p.target.set(rX[k], 0, rZ[k]); p.pause = Math.max(p.pause || 0, 0.5); }
    p._feetT = 0; p._feetY = null;
    if (p._mv && CBZ.moves && CBZ.moves.reset) { try { CBZ.moves.reset(p._mv, p.pos); } catch (e) {} }
    p._thinkDue = true;
  }
  const recStats = CBZ.pedRecordStats = { on: false, rows: 0, far: 0, walking: 0, errands: 0, unstuck: 0, slept: 0, woken: 0, wokeBy: {} };
  /* ---- THE SLEEPER'S RIG: let go while asleep, built again on waking ------
     A sleeper (above) kept his whole three.js rig off the scene: ~55 nodes
     with their matrices, measured ~60 KB of heap a body and ~240 sleepers at
     the downtown spawn (15 MB). On a phone the rig now goes once he has slept
     RIG_REL_T s; the PERSON stays (p.pos, identity, every field on the
     record) and the rig is built again when he wakes.

     THE SAME RIG, NOT A LOOKALIKE. makePed builds a phone rig on a seed it
     keeps (seededRig: Math.random answers from that seed for the length of
     makeCharacter, so phase, breath and the role watch come out the same)
     and stamps every node with its build index (`_rb`). To let a rig go, a
     second rig is built from the same look and seed (the PROBE) and the
     live rig is compared with it node by node: whatever happened after the
     build (the wardrobe's paint, a swapped garment geometry, a hidden hair
     shell, a moved or scaled part, userData, a gun or a phone in the hand,
     fields added to the rig record) is the DIFF, kept with node references
     written as build indices; objects hung on the rig later are kept as
     they are. The diff is applied to the probe and the two must draw the
     same (rigSig: every node, every mesh's visibility, geometry and
     material) or the sleeper keeps his rig. On waking the rig is built a
     third time and the diff applied. Hands, limbs, hair, torso and face are
     put on their near tier first: the tier a fresh build has.
     A wounded, knocked-down, falling or real-bodied (entities/people.js)
     sleeper keeps his rig, and so does whoever holds something (entities/carry.js). While it is gone p.char is null (every caller
     guards it; the sleeper is off the roster) and p.group a bare group
     standing on p.pos. ?cfg_PHONE_RIG_RELEASE=0 keeps every rig. */
  if (CBZ.CONFIG.PHONE_RIG_RELEASE == null) CBZ.CONFIG.PHONE_RIG_RELEASE = true;
  const RIG_REL_T = 4, RIG_REL_PER_BEAT = 6;
  let _rigSeedN = 0;
  const rigStats = { released: 0, rebuilt: 0, kept: 0, mismatched: 0, last: null };
  CBZ.pedRigStats = function () { let rel = 0; for (let i = 0; i < _dorm.length; i++) if (_dorm[i]._rigRel) rel++; return Object.assign({ asleep: _dorm.length, releasedNow: rel }, rigStats); };
  // (the same rig on another machine: net/networld.js)
  CBZ.cityRigOf = function (look, seed) { return seed != null ? seededRig(seed, look) : makeCharacter(look); };
  // (..in pieces: what is missing for him is cut first, a thing at a time)
  CBZ.cityRigSteps = function* (look, seed, lod) {
    for (let n = 0; n < 24 && CBZ.characterTry; n++) { const q = seed != null ? seededRig(seed, look, true, lod) : CBZ.characterTry(look, lod); if (typeof q !== "function") return q; yield; if (q.steps) yield* q.steps(); else q(); yield; }
    return seed != null ? seededRig(seed, look, false, lod) : makeCharacter(look, lod);
  };
  function seededRig(seed, look, trying, lod) {
    const R0 = Math.random;
    let s = (seed >>> 0) || 1;
    Math.random = function () { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
    let ch;
    try { ch = trying ? CBZ.characterTry(look, lod) : makeCharacter(look, lod); } finally { Math.random = R0; }
    if (typeof ch === "function") return ch;                 // (something for him must be cut first: aheadSteps)
    if (ch && ch.group) { let k = 0; ch.group.traverse(function (o) { if (!SHOE_PART[o.name]) o._rb = k++; }); shoeParts(ch); }
    return ch;
  }
  // a sole, a bare foot, a stitched pattern come and go with the tier and with the shoes' pictures: each is known by its shoe, not by its turn
  const SHOE_PART = { shoe_sole: "trim", shoe_foot: "skinFoot", shoe_art: "art" };
  function shoeParts(ch) {
    for (const leg of [ch.parts && ch.parts.ll, ch.parts && ch.parts.rl]) {
      const m = leg && leg.userData.cap; if (!m || m._rb == null) continue;
      for (let i = m.children.length - 1; i >= 0; i--) {
        const o = m.children[i], as = SHOE_PART[o.name]; if (!as || m.userData[as] !== o) continue;
        if (o.visible) o._rb = m._rb + "." + as; else { m.remove(o); delete m.userData[as]; }
      }
    }
  }
  // what a rig draws: every node, and per mesh its visibility, geometry, material
  function rigSig(g0) {
    let h = 0, n = 0;
    g0.traverse(function (o) {
      n++;
      if (!o.isMesh) return;
      const m = o.material, mid = Array.isArray(m) ? m.map(function (x) { return x ? x.id : 0; }).join(".") : (m ? m.id : 0);
      const s = (o.visible ? "1" : "0") + (o.geometry ? o.geometry.id : 0) + ":" + mid + ";";
      for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) | 0;
    });
    return n + "/" + h;
  }
  function rigReleasable(p) {
    const ch = p.char, g0 = p.group;
    if (!ch || !g0 || ch._carry || p._rigSeed == null || !ch.look || ch._people || p.dead || p._rigRel || p._rigKeep) return false;
    if (g0._rb !== 0 || !g0.children.length) return false;
    if ((p.maxHp && p.hp < p.maxHp) || p.ko > 0 || p._wounds || p.ragdoll) return false;
    if ((ch.fall && ch.fall.on) || (ch.hitReact && ch.hitReact.on)) return false;
    if (g0.scale.x !== 1 || g0.scale.y !== 1 || g0.scale.z !== 1) return false;
    return true;
  }
  // two values the same, a node by its build index (an object hung later by identity)
  const _plainProto = Object.prototype;
  function isExternalRecord(v) {
    // Never deep-crawl world/entity graphs (peds, cars, buildings, lots, arena):
    // doing so inside rigRelease cloned hundreds of MB of world state per sleeper.
    return !!(v.cityPeds !== undefined || v.cityCars !== undefined || v.lots !== undefined ||
      v.colliders !== undefined || v.platforms !== undefined || v.building !== undefined ||
      (v.pos !== undefined && (v.group !== undefined || v.char !== undefined || v.road !== undefined)));
  }
  function sameVal(a, b, d) {
    if (a === b) return true;
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-6 : false;
    if (a.isObject3D || b.isObject3D) return !!(a.isObject3D && b.isObject3D && a._rb != null && a._rb === b._rb);
    if (d > 3) return true;
    if (isExternalRecord(a) || isExternalRecord(b)) return false;
    if (Array.isArray(a)) { if (!Array.isArray(b) || a.length !== b.length) return false; for (let i = 0; i < a.length; i++) if (!sameVal(a[i], b[i], d + 1)) return false; return true; }
    if (Object.getPrototypeOf(a) !== _plainProto || Object.getPrototypeOf(b) !== _plainProto) return typeof a.equals === "function" && a.constructor === b.constructor ? a.equals(b) : false;
    const ka = Object.keys(a), kb = Object.keys(b);
    if (ka.length !== kb.length) return false;
    for (let i = 0; i < ka.length; i++) if (!sameVal(a[ka[i]], b[ka[i]], d + 1)) return false;
    return true;
  }
  const MARK_MAX_DEPTH = 4, MARK_MAX_VISITS = 200;
  function hasOwnNode(v, ownNodes, seen, depth, budget) {
    if (!v || typeof v !== "object") return false;
    if (v.isObject3D) return ownNodes.has(v);
    if (depth > MARK_MAX_DEPTH || isExternalRecord(v)) return false;
    if (!Array.isArray(v) && Object.getPrototypeOf(v) !== _plainProto) return false;
    if (seen.has(v)) return false;
    if (++budget.n > MARK_MAX_VISITS) { budget.overflow = true; return false; }
    seen.add(v);
    if (Array.isArray(v)) {
      for (let i = 0; i < v.length; i++) {
        if (hasOwnNode(v[i], ownNodes, seen, depth + 1, budget)) return true;
        if (budget.overflow) return false;
      }
      return false;
    }
    for (const k in v) {
      if (hasOwnNode(v[k], ownNodes, seen, depth + 1, budget)) return true;
      if (budget.overflow) return false;
    }
    return false;
  }
  // a value written down without the old nodes in it: a built node of THIS rig is {__rb}.
  // Plain values containing no own rig nodes are kept by reference (0 allocation),
  // and external entity/world graphs are never deep-cloned.
  function toMark(v, ownNodes, memo, depth, budget) {
    if (!v || typeof v !== "object") return v;
    if (v.isObject3D) return ownNodes.has(v) && v._rb != null ? { __rb: v._rb } : v;
    if (depth > MARK_MAX_DEPTH || isExternalRecord(v)) return v;
    if (!Array.isArray(v) && Object.getPrototypeOf(v) !== _plainProto) return v;
    if (memo.has(v)) return memo.get(v);
    if (depth === 0) {
      const scan = { n: 0, overflow: false };
      if (!hasOwnNode(v, ownNodes, new Set(), 0, scan)) {
        if (scan.overflow) budget.overflow = true;
        return v;
      }
    }
    if (++budget.n > MARK_MAX_VISITS) { budget.overflow = true; return v; }
    if (Array.isArray(v)) {
      const a = new Array(v.length); memo.set(v, a);
      for (let i = 0; i < v.length; i++) a[i] = toMark(v[i], ownNodes, memo, depth + 1, budget);
      return a;
    }
    const o = {}; memo.set(v, o);
    for (const k in v) o[k] = toMark(v[k], ownNodes, memo, depth + 1, budget);
    return o;
  }
  function hasMark(v, seen, depth) {
    if (!v || typeof v !== "object" || v.isObject3D || depth > MARK_MAX_DEPTH || isExternalRecord(v)) return false;
    if (v.__rb != null && Object.keys(v).length === 1) return true;
    if (!Array.isArray(v) && Object.getPrototypeOf(v) !== _plainProto) return false;
    if (seen.has(v)) return false;
    seen.add(v);
    if (Array.isArray(v)) { for (let i = 0; i < v.length; i++) if (hasMark(v[i], seen, depth + 1)) return true; return false; }
    for (const k in v) if (hasMark(v[k], seen, depth + 1)) return true;
    return false;
  }
  function fromMark(v, map, memo, depth) {
    if (!v || typeof v !== "object" || v.isObject3D || depth > MARK_MAX_DEPTH || isExternalRecord(v)) return v;
    if (v.__rb != null && Object.keys(v).length === 1) return map[v.__rb] || null;
    if (!Array.isArray(v) && Object.getPrototypeOf(v) !== _plainProto) return v;
    if (memo.has(v)) return memo.get(v);
    if (depth === 0 && !hasMark(v, new Set(), 0)) return v;
    if (Array.isArray(v)) { const a = new Array(v.length); memo.set(v, a); for (let i = 0; i < v.length; i++) a[i] = fromMark(v[i], map, memo, depth + 1); return a; }
    const o = {}; memo.set(v, o);
    for (const k in v) o[k] = fromMark(v[k], map, memo, depth + 1);
    return o;
  }
  const SKIP_FIELD = /^_(ww|fa|face|lod|rb)/;
  // what every build hangs on a node itself. (The hips know the body they belong to: written down, it kept every sleeper's whole
  // old body, 70 KB, and a woken one's hips followed the body he no longer had.)
  const BUILT = { _rb: true, _cbzPelvRig: true };
  function nearTier(ch) {
    try { if (ch.setHandLod) ch.setHandLod(1); } catch (e) {}
    try { const H = CBZ.human; if (H && H.faceLod) { if (H.faceMid) H.faceMid(ch, true); H.faceLod(ch, true); if (H.facePose && H.faceRestPose) H.facePose(ch, H.faceRestPose); } } catch (e) {}
  }
  function indexRig(g0) { const map = []; g0.traverse(function (o) { if (o._rb != null) map[o._rb] = o; }); return map; }
  // live vs probe -> the diff, or null when it cannot be written down
  function rigDiff(ch, probe) {
    const live = indexRig(ch.group), base = indexRig(probe.group);
    if (live.length > base.length) return null;
    const ownNodes = new Set(live);
    const nodes = [], extras = [], memo = new Map(), budget = { n: 0, overflow: false };
    let gone = null;
    for (const k in live) if (!base[k]) { live[k]._rb = null; ownNodes.delete(live[k]); }      // (a part of a shoe he was not made with goes along as it is)
    for (const k in base) {
      const b = base[k], o = live[k];
      if (b === base[0]) continue;
      if (!o) { (gone || (gone = [])).push(k); continue; }
      if (o.type !== b.type) return null;
      const d = { rb: k };
      let any = false;
      const op = o.parent ? o.parent._rb : -1, bp = b.parent ? b.parent._rb : -1;
      if (op !== bp) { d.par = op; any = true; }
      if (o.visible !== b.visible) { d.vis = o.visible; any = true; }
      if (o.geometry !== b.geometry) { d.geo = o.geometry; any = true; }
      if (o.material !== b.material && !(Array.isArray(o.material) && sameVal(o.material, b.material, 0))) { d.mat = o.material; any = true; }
      if (o.castShadow !== b.castShadow || o.receiveShadow !== b.receiveShadow || o.renderOrder !== b.renderOrder || o.frustumCulled !== b.frustumCulled) { d.fl = [o.castShadow, o.receiveShadow, o.renderOrder, o.frustumCulled]; any = true; }
      if (!o.position.equals(b.position) || !o.quaternion.equals(b.quaternion) || !o.scale.equals(b.scale)) {
        d.xf = new Float32Array([o.position.x, o.position.y, o.position.z, o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w, o.scale.x, o.scale.y, o.scale.z]); any = true;
      }
      if (o.morphTargetInfluences && !sameVal(o.morphTargetInfluences, b.morphTargetInfluences, 0)) { d.mi = o.morphTargetInfluences.slice(); any = true; }
      if (o.name !== b.name) { d.name = o.name; any = true; }
      let ud = null;
      for (const key in o.userData) if (!sameVal(o.userData[key], b.userData[key], 0)) (ud || (ud = {}))[key] = toMark(o.userData[key], ownNodes, memo, 0, budget);
      for (const key in b.userData) if (!(key in o.userData)) (ud || (ud = {}))[key] = undefined;
      if (ud) { d.ud = ud; any = true; }
      let own = null;
      for (const key in o) if (key.charCodeAt(0) === 95 && !BUILT[key] && typeof o[key] !== "function" && !sameVal(o[key], b[key], 0)) (own || (own = {}))[key] = toMark(o[key], ownNodes, memo, 0, budget);
      if (own) { d.own = own; any = true; }
      if (budget.overflow) return null;
      if (any) nodes.push(d);
      const kids = o.children;
      for (let i = 0; i < kids.length; i++) if (kids[i]._rb == null) extras.push(k, kids[i]);
    }
    { const kids = ch.group.children; for (let i = 0; i < kids.length; i++) if (kids[i]._rb == null) extras.push(0, kids[i]); }
    // the rig record: what the build did not make, or made and was changed since
    let fields = null;
    for (const key in ch) {
      if (SKIP_FIELD.test(key)) continue;
      const dl = Object.getOwnPropertyDescriptor(ch, key);
      if (!dl || dl.get || dl.set || typeof dl.value === "function") continue;
      if (key in probe && sameVal(dl.value, probe[key], 0)) continue;
      (fields || (fields = {}))[key] = toMark(dl.value, ownNodes, memo, 0, budget);
    }
    let rootUd = null;
    for (const key in ch.group.userData) if (!sameVal(ch.group.userData[key], probe.group.userData[key], 0)) (rootUd || (rootUd = {}))[key] = toMark(ch.group.userData[key], ownNodes, memo, 0, budget);
    if (budget.overflow) return null;
    return { nodes: nodes, gone: gone, extras: extras, fields: fields, rootUd: rootUd, armOutZ: ch.armOutZ };
  }
  // the diff onto a fresh build (extras are hung by the caller)
  function rigApply(nc, D) {
    const map = indexRig(nc.group), memo = new Map();
    if (D.gone) for (let i = 0; i < D.gone.length; i++) { const o = map[D.gone[i]]; if (o && o.parent) o.parent.remove(o); }
    for (let i = 0; i < D.nodes.length; i++) {
      const d = D.nodes[i], o = map[d.rb]; if (!o) continue;
      if (d.par != null && map[d.par] && o.parent !== map[d.par]) map[d.par].add(o);
      if (d.vis != null) o.visible = d.vis;
      if (d.geo !== undefined) o.geometry = d.geo;
      if (d.mat !== undefined) o.material = d.mat;
      if (d.fl) { o.castShadow = d.fl[0]; o.receiveShadow = d.fl[1]; o.renderOrder = d.fl[2]; o.frustumCulled = d.fl[3]; }
      if (d.xf) { const x = d.xf; o.position.set(x[0], x[1], x[2]); o.quaternion.set(x[3], x[4], x[5], x[6]); o.scale.set(x[7], x[8], x[9]); }
      if (d.mi && o.morphTargetInfluences) for (let j = 0; j < d.mi.length && j < o.morphTargetInfluences.length; j++) o.morphTargetInfluences[j] = d.mi[j];
      if (d.name != null) o.name = d.name;
      if (d.ud) for (const key in d.ud) { if (d.ud[key] === undefined) delete o.userData[key]; else o.userData[key] = fromMark(d.ud[key], map, memo, 0); }
      if (d.own) for (const key in d.own) o[key] = fromMark(d.own[key], map, memo, 0);
    }
    if (D.fields) for (const key in D.fields) nc[key] = fromMark(D.fields[key], map, memo, 0);
    if (D.armOutZ != null) { try { nc.armOutZ = D.armOutZ; } catch (e) {} }
    if (D.rootUd) for (const key in D.rootUd) nc.group.userData[key] = fromMark(D.rootUd[key], map, memo, 0);
    return map;
  }
  // a body taken apart is on nobody's list any more (each of them held it whole for seconds, and a walk takes one apart every step)
  function rigGone(ch) { if (!ch) return; CBZ.forgetGunJobs?.(ch); if (CBZ.faceForget) CBZ.faceForget(ch); if (CBZ.wristwatch && CBZ.wristwatch.forget) CBZ.wristwatch.forget(ch); }
  // (in pieces: the parts of him near by, long let go of, and a whole second body to hold him against were 9 to 21 ms a sleeper)
  function* rigRelease(p) {
    const ch = p.char, g0 = p.group, W = CBZ.wristwatch;
    yield* CBZ.charParts(function () { nearTier(ch); }); yield;
    const probe = yield* CBZ.cityRigSteps(ch.look, p._rigSeed); yield;
    if (p.char !== ch || p.group !== g0 || !p._dormant || p._rigRel || p._rigKeep || p.dead || !rigReleasable(p)) { rigGone(probe); if (p.char === ch) p._handLod = 1; return false; }      // (woken meanwhile)
    if (W && W.forget) W.forget(ch);      // (his watch is made anew with him: it is no part of what he had on)
    nearTier(ch); shoeParts(ch);
    let D = null;
    try { D = rigDiff(ch, probe); } catch (e) { D = null; }
    let ok = !!D;
    if (ok) {
      // the proof: the diff on the probe draws what the live rig draws
      const pm = rigApply(probe, D);
      for (let i = 0; i < D.extras.length; i += 2) { const par = pm[D.extras[i]] || probe.group, e = D.extras[i + 1]; par.children.push(e); }
      ok = rigSig(probe.group) === rigSig(g0);
      for (let i = 0; i < D.extras.length; i += 2) { const par = pm[D.extras[i]] || probe.group, a = par.children; a.splice(a.indexOf(D.extras[i + 1]), 1); }
    }
    rigGone(probe);
    if (!ok) { if (W && W.forget) W.fit(ch); p._rigKeep = true; rigStats.kept++; return false; }
    D.sig = rigSig(g0);
    for (let i = 1; i < D.extras.length; i += 2) { const e = D.extras[i]; if (e.parent) e.parent.remove(e); }
    // the stand-in: the person's own position, facing and root userData
    const holder = new THREE.Group();
    Object.defineProperty(holder, "position", { configurable: true, enumerable: true, value: p.pos });
    holder.quaternion.copy(g0.quaternion);
    holder.visible = g0.visible;
    D.look = ch.look; D.personId = ch.personId; rigGone(ch);
    p._rigRel = D;
    p.char = null;
    p.group = holder;
    rigStats.released++;
    return true;
  }
  function rigRebuild(p) {
    const D = p._rigRel; if (!D) return;
    p._rigRel = null;
    const holder = p.group;
    const R = p._rigReady && p._rigReady.D === D ? p._rigReady : null; p._rigReady = null;      // (made as he came near: aheadSteps)
    const nc = R ? R.ch : seededRig(p._rigSeed, D.look);
    if (D.fresh) {
      const ng = nc.group;
      Object.defineProperty(ng, "position", { configurable: true, enumerable: true, value: p.pos });
      if (holder && holder.isObject3D) { ng.quaternion.copy(holder.quaternion); ng.visible = holder.visible; }
      p.char = nc; p.group = ng;
      p._handLod = 1;
      if (R && R.dressed) { /* he has them on */ }
      else if (D.fit && D.fit.colors && CBZ.cityRecolorRig) {
        try { CBZ.cityRecolorRig(nc, D.fit.colors, D.fit); } catch (e) {}
      } else if (D.noOutfit && !D.plain && CBZ.cityApplyClothes && !D.shortSleeve) {
        try { CBZ.cityApplyClothes(nc, { id: "basics", colors: { torso: D.outfit } }); } catch (e) {}
      }
      if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(p); } catch (e) {} }
      if (D.jobRecast && /security|guard|vendor/i.test(p.job || "") && CBZ.cityRedressPed) {
        try { CBZ.cityRedressPed(p); } catch (e) {}
      }
      if (p._severedKeys && CBZ.goreSever) {
        const sk = p._severedKeys.slice();
        for (let si = 0; si < sk.length; si++) {
          try { CBZ.goreSever(p, sk[si], { silent: true, reapply: true }); } catch (e) {}
        }
      }
      rigStats.rebuilt++;
      return;
    }
    const map = rigApply(nc, D);
    for (let i = 0; i < D.extras.length; i += 2) (map[D.extras[i]] || nc.group).add(D.extras[i + 1]);
    if (D.personId != null) nc.personId = D.personId;
    const ng = nc.group;
    Object.defineProperty(ng, "position", { configurable: true, enumerable: true, value: p.pos });
    if (holder && holder.isObject3D) { ng.quaternion.copy(holder.quaternion); ng.visible = holder.visible; }
    p.char = nc; p.group = ng;
    p._handLod = 1;
    if (p._severedKeys && CBZ.goreSever) {
      const sk = p._severedKeys.slice();
      for (let si = 0; si < sk.length; si++) {
        try { CBZ.goreSever(p, sk[si], { silent: true, reapply: true }); } catch (e) {}
      }
    }
    rigStats.rebuilt++;
    const sig = rigSig(ng);
    if (sig !== D.sig) { rigStats.mismatched++; rigStats.last = (p.name || "?") + " " + D.sig + " -> " + sig; }
  }
  /* HIS BODY IS MADE BEFORE HE WAKES. The ring woke a sleeper and built his rig and dressed him in that step: 60 to 120 ms the first
     time each cut of clothes came near. Whoever is within thirty metres of waking has it made between the steps, one at a time. */
  let _ahead = null;
  function* aheadSteps(p, D) {
    try {
      let nc = null, on = false;
      for (let n = 0; n < 160 && CBZ.characterTry; n++) { const q = seededRig(p._rigSeed, D.look, true); if (p._rigRel !== D) return; if (typeof q !== "function") { nc = q; break; } yield; if (q.steps) yield* q.steps(); else q(); yield; }
      if (!nc) nc = seededRig(p._rigSeed, D.look);
      yield;
      if (D.fresh && D.fit && D.fit.colors && CBZ.cityDressSteps) { const it = CBZ.cityDressSteps(nc, D.fit.colors, D.fit); while (!it.next().done) { if (p._rigRel !== D) return; yield; } on = true; }
      else if (D.fresh && D.noOutfit && !D.plain && !D.shortSleeve && CBZ.cityApplyClothes) yield* CBZ.charParts(function () { CBZ.cityApplyClothes(nc, { id: "basics", colors: { torso: D.outfit } }); });
      // (who has got a trade since: its clothes are cut now, and he is put in them when he wakes)
      if (D.fresh && D.jobRecast && /security|guard|vendor/i.test(p.job || "") && CBZ.cityFitNow && CBZ.cityDressSteps) {
        const f = CBZ.cityFitNow(Object.create(p, { char: { value: nc } })); if (f && f.colors) { const it = CBZ.cityDressSteps(nc, f.colors, f); while (!it.next().done) { if (p._rigRel !== D) return; yield; } }
      }
      if (p._rigRel === D && p._dormant) { p._rigReady = { D: D, ch: nc, dressed: on }; READY.push(p); if (READY.length > 6) { const q = READY.shift(); if (q !== p) q._rigReady = null; } }
    } finally { _ahead = null; }
  }
  const READY = [];
  /* WHOEVER IS TO WAKE NOW AND HAS NO BODY YET (set down among them, or driven into their street) had it made and was dressed in that
     step, 166 to 182 ms. All hands go to it instead, for a second and a half of steps at the most; only whoever stands within a room
     of you does not wait. -> may he wake? */
  function bodyReady(p, d2) {
    const D = p._rigRel;
    if (!D || d2 <= 64 || p._rigReady && p._rigReady.D === D || !CBZ.inPieces || !CBZ.characterTry || CBZ.cardUp || g.state !== "playing") return true;
    const t = CBZ.waited(); if (D.askT == null) D.askT = t; else if (t - D.askT > 1500) return true;
    if (!_ahead) _ahead = CBZ.inPieces(aheadSteps(p, D), { name: "a body ahead" });
    if (_ahead && _ahead.first) _ahead.first(t - D.askT > 500 ? 14 : 9);
    return false;
  }
  /* (somebody wants him whole soon and can wait: true when his body lies ready, or there is none to make) */
  CBZ.cityPersonAhead = function (p) {
    const D = p && p._dormant && p._rigRel; if (!D || !CBZ.inPieces || g.state !== "playing") return true;
    if (p._rigReady && p._rigReady.D === D) return true;
    if (!_ahead) _ahead = CBZ.inPieces(aheadSteps(p, D), { name: "a body ahead" });
    return false;
  };
  function sleepFreshDormant(p, parentRoot) {
    p._dormParent = parentRoot || null;
    p._dormant = true; p._dtBank = 0; p._dormAt = CBZ.now || performance.now();
    p._leanAt = null; p._thinkDue = false; p._thinkBank = 0;
    const k = _dorm.length;
    _dorm.push(p);
    recGrow(k + 1);
    recFill(p, k, REC_CLS_FAR);
    recStats.slept++;
    rigStats.released++;
  }
  // anything that puts a released sleeper back to work builds his rig first
  CBZ.cityPedRigEnsure = function (p) { if (p && p._rigRel) rigRebuild(p); };
  // cls: REC_CLS_AMBIENT (the budget's far crowd), REC_CLS_POST (a far post),
  // REC_CLS_FAR (THE FAR RECORD: anybody quiet past recM())
  function sleepPed(p, i, cls) {
    if (CBZ.cityBrain && CBZ.cityBrain.release) { try { CBZ.cityBrain.release(p); } catch (e) {} }
    CBZ.cityPeds.splice(i, 1);
    _corpseDrop(p); _coverDrop(p);
    p._dormParent = p.group ? p.group.parent : null;
    if (p.group && p.group.parent) p.group.parent.remove(p.group);
    p._dormant = true; p._dtBank = 0; p._dormAt = CBZ.now || performance.now();
    p._leanAt = null; p._thinkDue = false; p._thinkBank = 0;
    const k = _dorm.length;
    _dorm.push(p);
    recGrow(k + 1);
    recFill(p, k, cls || REC_CLS_AMBIENT);
    recStats.slept++;
  }
  // `placed`: an owner already put him back (on the roster, maybe in the
  // scene) where he wants him: his record's place is not written over it
  function wakePed(p, k, why, placed) {
    if (_dorm[k] !== p) { k = _dorm.indexOf(p); if (k < 0) return; }
    if (!placed) recRestore(p, k);
    recRemove(k);
    p._recK = null;
    const g0 = p.group, gp = g0 && g0.parent;
    if (p._rigRel) rigRebuild(p);
    if (gp && g0 !== p.group) gp.remove(g0);
    p._dormant = false; p._dormOwned = 0;
    const A = pedArena();
    const parent = gp || ((p._dormParent && p._dormParent.parent) ? p._dormParent : (A && A.root));
    if (parent && p.group && p.group.parent !== parent) parent.add(p.group);
    p._dormParent = null;
    if (CBZ.cityPeds.indexOf(p) < 0) CBZ.cityPeds.push(p);
    // (woken past the band he is not drawn yet: he stood there whole for a frame, at ninety metres in plain view, and was then held because one saw him)
    if (!placed && p.group && p.pos && eyeD2(p.pos.x, p.pos.z) > (Math.sqrt(VIS_D2) + 8) * (Math.sqrt(VIS_D2) + 8)) p.group.visible = false;
    recStats.woken++;
    if (why) recStats.wokeBy[why] = (recStats.wokeBy[why] || 0) + 1;
  }
  // an owner took the body out of the world while it slept (city/occupy.js
  // cityUnpostNpc, removeVendor): it leaves the sleepers too, or the next
  // wake would put a disposed rig back on the roster
  CBZ.cityDormDrop = function (p) {
    if (!p || !p._dormant) return;
    const k = recIndex(p);
    if (k >= 0) { recSync(p, k); recRemove(k); }
    p._dormant = false; p._dormOwned = 0; p._dormParent = null; p._recK = null;
  };
  // a rebuilt or cleared city takes the sleepers with the roster
  // (teardown: a let-go rig is not built only to be disposed; the stand-in goes)
  CBZ.cityDormantReturn = function (teardown) {
    for (let k = _dorm.length - 1; k >= 0; k--) {
      const p = _dorm[k];
      if (!teardown) recRestore(p, k);
      if (p._rigRel && !teardown) rigRebuild(p);
      p._dormant = false; p._dormOwned = 0; p._dormParent = null; p._recK = null;
      CBZ.cityPeds.push(p);
    }
    _dorm.length = FELL.length = 0;
  };
  /* WHOLE AGAIN ON DEMAND. Anything that needs a far person as a full body
     now (a job binding its mark, a scene casting him, a blast reaching him)
     wakes him: rig built, back on the roster, his record written back. With
     `hold` he stays whole until the caller lets go (cityPersonWake(p, false)
     or p._recKeep = false). Returns the person. */
  // keep a person whole for `secs` of play (a job that just picked him)
  CBZ.cityRecordHold = function (p, secs) { if (p) p._recHold = _recClock + (secs > 0 ? secs : 30); return p; };
  CBZ.cityPersonWake = function (p, hold) {
    if (!p) return p;
    if (hold != null) p._recKeep = !!hold;
    if (p._dormant) { const k = recIndex(p); if (k >= 0) wakePed(p, k, "call"); }
    return p;
  };
  // every record within r of (x, z) wakes (a blast, a crash, a scene that
  // reaches past the player's ring), at most `max` of them now; returns how many
  CBZ.cityRecordsWakeNear = function (x, z, r, why, max) {
    let n = 0; const r2 = r * r, cap = max > 0 ? max : 1e9;
    for (let k = _dorm.length - 1; k >= 0 && n < cap; k--) {
      const a = rX[k] - x, b = rZ[k] - z;
      if (a * a + b * b < r2) { wakePed(_dorm[k], k, why || "near"); n++; }
    }
    return n;
  };
  /* HE DIES AS THE ROW HE IS. A bomb on a city reached some three hundred records and woke every one of them to kill him: three hundred
     whole bodies built inside a minute, each sixty objects and up to a megabyte of it, and a phone's tab was put away by its owner for
     the memory. Past UNSEEN_M nobody can see him fall: he is counted, named, avenged, inherited from and mourned like the others (the
     whole chain of cityKillPed runs), and what only a body needs (the fall, the wounds, the gun on the ground) is left out. False: he is
     near enough to be seen and has to be killed whole. */
  const UNSEEN_M = 95, MASS = /nuclear|radiation|collapse/;
  // (rows, and of the whole ones whoever is not drawn: a set that lost its men to the bomb was angry, woke, and died of the same wave)
  function unseenFall(p, cause) {
    if (!MASS.test(cause || "") || !p.pos || !_eyes.length) return false; const far = UNSEEN_M * UNSEEN_M;
    if (p._dormant) { const k = recIndex(p); return k >= 0 && eyeD2(rX[k], rZ[k]) >= far; }
    return !!p.group && p.group.visible === false && !p.inCar && !p._npcAttached && !p.companion && !p._crowd && eyeD2(p.pos.x, p.pos.z) >= far;
  }
  function dieAsRow(kill, p, imp, cause) {
    if (p._dormant) { const k = recIndex(p); if (k >= 0) recSync(p, k); }
    p._asRow = true;
    let r; try { r = kill(p, imp, cause); } finally { if (!p.dead) p._asRow = false; }
    if (!p.dead) return r;                                       // (something held its hand over him: a bunker)
    if (CBZ.farPeople) CBZ.farPeople.lookOf(p);                  // (what he had on)
    if (p._dormant) CBZ.cityDormDrop(p);
    else CBZ.cityPedOff(p);
    p.culled = p.collected = true; p._rigRel = p._rigReady = null; p.char = null;
    if (p.group && p.group.parent) p.group.parent.remove(p.group);
    FELL.push(p); if (FELL.length > 160) FELL.shift();           // (and there he lies: one figure in the far people's one draw, city/far_people.js)
    return r;
  }
  const FELL = CBZ.cityFellUnseen = [];
  /* EVERYBODY, roster and records, for the few readers that look a person
     up by WHO he is wherever he stands (a gang's men, a mark by name): the
     record keeps the person, so the answer is the same object either way.
     fn(p, asleep); return true from fn to stop. */
  CBZ.cityPersonsEach = function (fn) {
    const L = CBZ.cityPeds;
    for (let i = 0; i < L.length; i++) if (fn(L[i], false) === true) return L[i];
    for (let k = 0; k < _dorm.length; k++) if (fn(_dorm[k], true) === true) return _dorm[k];
    return null;
  };
  // one row as numbers (a reading aid for the measuring tools)
  CBZ.pedRecordRow = function (k) {
    if (!(k >= 0 && k < _dorm.length)) return null;
    const o = k * REC_ROUTE, route = [];
    for (let j = 0; j < rRN[k]; j++) route.push([+rRX[o + j].toFixed(1), +rRZ[o + j].toFixed(1)]);
    return { name: _dorm[k] && _dorm[k].name, x: rX[k], z: rZ[k], yaw: rYaw[k], spd: rSpd[k], wait: rWait[k], wake: rWake[k], cls: rCls[k], ri: rRI[k], ti: rTI[k], moved: rMoved[k], route: route };
  };
  // where a person is now (a record's row is fresher than his p.pos between beats)
  CBZ.cityPersonXZ = function (p, out) {
    out = out || {};
    const k = p && p._dormant ? recIndex(p) : -1;
    if (k >= 0) { out.x = rX[k]; out.z = rZ[k]; } else if (p && p.pos) { out.x = p.pos.x; out.z = p.pos.z; }
    return out;
  };
  /* THE RECORD'S FRAME: the rows walk their routes, and the ring wakes the
     ones the player or the camera comes to (each frame: a car covers 15 m in
     a beat). Typed arrays only; a person object is touched only to wake. A
     rig to build costs ~1-2 ms on a phone, so one a frame unless he is
     already inside the drawn band's hold (then at once). The lens: while a
     scope or the binoculars are up, what they look at wakes (city/hitman.js
     marks what is in the lens from the roster to draw it). */
  let _recLensT = 0, _recCur = 0, _recDue = 0;
  const REC_RECHECK_S = 2;
  const _lensDir = { x: 0, y: 0, z: 0 };
  function glassUp() {
    try { if (CBZ.hmBinoculars && CBZ.hmBinoculars.active && CBZ.hmBinoculars.active()) return true; } catch (e) {}
    try { return !!(CBZ.fpsScoped && CBZ.fpsScoped()); } catch (e) { return false; }
  }
  /* THE RECORD'S ERRAND. A walker who reached the end of his route stands
     his pause out and picks his next errand the way he would have on the
     roster (pickRoutineGoal: a role's spot, the day's schedule, a shop, a
     corner), a couple a frame: the one moment the person object is read
     while he is a record. Its path is the two-hop street walk the city
     always gave a far body; the record walks it straight. */
  function recErrand(k) {
    const p = _dorm[k];
    if (!p || !p.target || !REC_WALK[p.state] || p.vendor || p.staffPost || p._occupySrc || p._post) { rSpd[k] = 0; return; }
    p.pos.x = rX[k]; p.pos.z = rZ[k]; rMoved[k] = 1;
    const S = p._nav;
    if (S && S.pts) { S.pts = null; S.wx = S.wz = null; }
    p.path = null; p.pause = 0;
    try { pickRoutineGoal(p); } catch (e) { rSpd[k] = 0; return; }
    const sp = recPace(p);
    if (!sp) { rSpd[k] = 0; return; }
    const o = k * REC_ROUTE;
    let n = 0;
    const add = function (x, z) { if (n < REC_ROUTE && x === x && z === z) { rRX[o + n] = x; rRZ[o + n] = z; n++; } };
    add(p.target.x, p.target.z);
    if (p.path) for (let j = 1; j < p.path.length; j++) add(p.path[j].x, p.path[j].z);
    rTI[k] = 0; rRI[k] = 0; rRN[k] = n; rSpd[k] = n ? sp : 0;
    rWait[k] = p.pause > 0 ? p.pause : 0.5;
    recStats.errands++;
  }
  /* A DEATH WRITTEN TO A RECORD (a gang clipping its dead weight, a script
     killing a man by name) lands on a whole body: the kill path, every
     wrapper of it, the ragdoll and the morgue all want his rig. Kept the
     outermost wrapper: re-hung whenever somebody wraps the kill after it. */
  let _killWrap = null;
  function wrapKill() {
    const f = CBZ.cityKillPed;
    if (!f || f === _killWrap) return;
    const w = function (ped, imp, cause) {
      if (ped && !ped.dead && !ped._asRow && unseenFall(ped, cause)) return dieAsRow(w, ped, imp, cause);
      if (ped && ped._dormant && !ped.dead && !ped._asRow) CBZ.cityPersonWake(ped);
      return f.apply(this, arguments);
    };
    // carry the other wrappers' markers forward (they test them before they
    // wrap; without them they would wrap again over this one, every frame)
    for (const k in f) w[k] = f[k];
    w._recWrap = true;
    _killWrap = w;
    CBZ.cityKillPed = w;
  }
  CBZ.onUpdate(35.44, function (dt) {
    if (dt > 0) _recClock += dt;
    const n = _dorm.length;
    if (!n || !econ()) return;
    if (CBZ.cityKillPed !== _killWrap) wrapKill();
    const cam = CBZ.camera;
    if (!eyesNow()) return;
    const cx = cam ? cam.position.x : _eyes[0], cz = cam ? cam.position.z : _eyes[1];
    lookNow();
    const hold = Math.min(320, Math.sqrt(VIS_D2) * 1.6), hold2 = hold * hold;
    let builds = 0, walking = 0, errands = 0, next = null, nextD = 900, due = null, dueD = 1e12;
    const may = !_ahead && CBZ.inPieces && CBZ.isMobileDevice && g.state === "playing";
    for (let k = n - 1; k >= 0; k--) {
      // walk: straight to the next point of his route at his pace
      if (rSpd[k] > 0) {
        if (rWait[k] > 0) rWait[k] -= dt;
        else {
          const ri = rRI[k];
          if (ri >= rRN[k]) { if (errands < 2 && rCls[k] === REC_CLS_FAR) { errands++; recErrand(k); } else if (rCls[k] !== REC_CLS_FAR) rSpd[k] = 0; }
          else {
            const o = k * REC_ROUTE + ri;
            const dx = rRX[o] - rX[k], dz = rRZ[o] - rZ[k], d = Math.sqrt(dx * dx + dz * dz), step = rSpd[k] * dt;
            if (d <= step) { rX[k] = rRX[o]; rZ[k] = rRZ[o]; rRI[k] = ri + 1; }
            else { rX[k] += dx / d * step; rZ[k] += dz / d * step; rYaw[k] = Math.atan2(dx, dz); }
            rMoved[k] = 1; walking++;
          }
        }
      }
      // the ring
      const w = rWake[k], d2 = eyeD2(rX[k], rZ[k]);
      if (d2 < w * w && !(d2 > ASIDE * ASIDE && aside(rX[k], rZ[k], ASIDE))) {
        const p = _dorm[k];
        /* ONE BODY A STEP, THE NEAREST FIRST. Those inside the drawn band all had theirs in the step they were asked for: three at
           once were a hundred milliseconds. One who is made already (aheadSteps) costs little; of the others the nearest is next, and
           only whoever stands within a room of him does not wait. Past the band nobody draws him yet: there his body is made in pieces
           first, however he came to be asked for. */
        if (p._rigRel && !p._rigReady && d2 > 64) { if (d2 < dueD) { dueD = d2; due = p; } continue; }
        if (p._rigRel) builds++;
        wakePed(p, k, "ring");
      } else if (may && w < 1e4 && d2 < (w + 30) * (w + 30)) { const p = _dorm[k]; if (p._rigRel && !p._rigReady) { const q = Math.sqrt(d2) - w; if (q < nextD) { nextD = q; next = p; } } }
    }
    if (due && !builds) {
      const band = Math.sqrt(VIS_D2) + 8;
      if (dueD > band * band && CBZ.inPieces && CBZ.characterTry && g.state === "playing") { next = _ahead ? null : due; }
      else if (bodyReady(due, dueD)) { builds++; wakePed(due, recIndex(due), "ring"); }
    }
    recStats.walking = walking;
    if (next && next._rigRel) _ahead = CBZ.inPieces(aheadSteps(next, next._rigRel), { name: "a body ahead" });
    /* THE ROWS RE-ASKED, A SLICE A FRAME. Anybody who died or was taken
       while he was a row (a gang's raid, a job binding him, a hold, a war's
       ground) wakes: the same test that let him go, asked again. Asking it
       of every row every beat was the record's own cost (each answer is ~40
       slow reads of a big person object, ~20 us each on the phone profile:
       ~0.5 ms a frame), so each frame asks the slice that brings every row
       round once in REC_RECHECK_S of play. The jobs that need a man NOW
       wake him themselves (cityPersonWake, cityRecordHot, a blast). */
    const m = _dorm.length;
    if (m) {
      const rec = recOn(), budget = +CBZ.CONFIG.PHONE_PED_BUDGET || 0;
      _recDue += m * Math.min(0.25, Math.max(0, dt)) / REC_RECHECK_S;
      let left = _recDue | 0;
      _recDue -= left;
      if (_recCur >= m) _recCur = 0;
      while (left-- > 0 && _dorm.length) {
        if (_recCur >= _dorm.length) _recCur = 0;
        const k = _recCur++;
        const p = _dorm[k];
        if (!p.pos || p.dead) { if (p._rigRel && (builds >= 1 || p.pos && !bodyReady(p, eyeD2(rX[k], rZ[k])))) continue; if (p._rigRel) builds++; _recCur--; wakePed(p, k, "owner"); continue; }
        const cls = rCls[k];
        let wr = recWakeOf(k);
        if (!rec && !budget && cls === REC_CLS_AMBIENT) wr = 1e5;
        const keep = wr < 1e5 && (cls === REC_CLS_FAR ? recordableCore(p, rX[k], rZ[k])
          : (cls === REC_CLS_POST ? ownedSleepM(p) > 0 : ambient(p)) && !engaged(p, rX[k], rZ[k]));
        if (!keep) {
          if (p._rigRel && (builds >= 1 || !bodyReady(p, eyeD2(rX[k], rZ[k])))) { rWake[k] = wr >= 1e5 ? 0 : wr; continue; }
          if (p._rigRel) builds++;
          _recCur--; wakePed(p, k, wr >= 1e5 ? "off" : "engaged"); continue;
        }
        rWake[k] = wr;
      }
    }
    // the lens (a few times a second, while the glass is up)
    if ((_recLensT -= dt) > 0 || !cam || !cam.getWorldDirection) return;
    _recLensT = 0.2;
    if (!glassUp()) return;
    const T3 = window.THREE; if (!T3) return;
    const dv = _lensDir.v || (_lensDir.v = new T3.Vector3());
    cam.getWorldDirection(dv);
    const cy = cam.position.y;
    let woke = 0;
    for (let k = _dorm.length - 1; k >= 0 && woke < 3; k--) {
      const p = _dorm[k];
      const dx = rX[k] - cx, dy = ((p.pos && p.pos.y) || 0) + 1 - cy, dz = rZ[k] - cz, dd = dx * dx + dy * dy + dz * dz;
      if (dd > 460 * 460) continue;
      if ((dx * dv.x + dy * dv.y + dz * dv.z) / Math.sqrt(dd) < 0.93) continue;
      // (held whole a moment: hitman.js's glass marks him `_farDraw` on its
      // next look, which keeps him whole until the glass comes down)
      p._recHold = _recClock + 1.5;
      wakePed(p, k, "lens"); woke++;
    }
  });
  let _dormT = 0, _relWork = null;
  function* relSteps(L) {
    for (const p of L) {
      if (!p._dormant || p._rigRel || p._rigKeep || p.dead || !rigReleasable(p)) continue;      // (woken meanwhile)
      try { yield* rigRelease(p); } catch (e) { p._rigKeep = true; rigStats.kept++; }
      yield;
    }
  }
  CBZ.onUpdate(35.45, function (dt) {
    const budget = +CBZ.CONFIG.PHONE_PED_BUDGET || 0;
    const rec = recOn();
    recStats.on = rec;
    if (!budget && !_dorm.length && !rec) return;
    if (!econ()) return;
    _dormT -= dt; if (_dormT > 0) return;
    _dormT = 0.5;
    if (!eyesNow()) return;
    const px = _eyes[0], pz = _eyes[1];
    const near = function (x, z, r) { return eyeD2(x, z) < r * r; };
    // the beat's row pass is numbers only: a walked row writes its place
    // back on the person for whoever holds him by reference (the per-row
    // questions are asked a slice a frame, above; an owner putting a record
    // back on the roster is seen by the person loop on his first frame)
    let far = 0;
    for (let k = _dorm.length - 1; k >= 0; k--) {
      if (rMoved[k]) recSync(_dorm[k], k);
      if (rCls[k] === REC_CLS_FAR) far++;
    }
    recStats.rows = _dorm.length; recStats.far = far;
    const peds = CBZ.cityPeds;
    // THE SLEEPER'S RIG: the ones asleep long enough let theirs go, a few a beat, one a step: each has a second
    // body made for him to compare with, and six of them in one step were 50 ms on the Mac (r80 @35.45)
    if (DORM_ON && CBZ.CONFIG.PHONE_RIG_RELEASE !== false && _dorm.length && (!_relWork || _relWork.done)) {
      // (each is a second body made to compare with, and a third when he wakes: the few who have just gone keep theirs)
      let whole = 0; for (let k = 0; k < _dorm.length; k++) if (!_dorm[k]._rigRel) whole++;
      const now = CBZ.now || performance.now(), away = [], KEEP = CBZ.memory && CBZ.memory.tight ? (CBZ.memory.tight > 1 ? 0 : 12) : 24;
      for (let k = 0; k < _dorm.length && away.length < Math.min(RIG_REL_PER_BEAT, whole - KEEP); k++) {
        const p = _dorm[k];
        // (a far record keeps his rig longer: most of the ones that wake, a
        // war, a draft, the player turning back, wake within seconds, and a
        // rig built again costs a phone ~2-8 ms)
        const relT = rCls[k] === REC_CLS_FAR ? REC_RIG_REL_T : RIG_REL_T;
        if (p._rigRel || p._rigKeep || now - (p._dormAt || now) < relT * 1000 || !rigReleasable(p)) continue;
        away.push(p);
      }
      const work = relSteps(away);
      if (away.length) { if (CBZ.inPieces) _relWork = CBZ.inPieces(work, { name: "bodies put away" }); else while (!work.next().done); }
    }
    // THE FAR RECORD: anybody quiet past recM() (a post upstairs past its own
    // closer range: walls hide him), a few dozen a beat. The two rules below
    // are its old, narrower cases and stand down while it is on.
    if (rec) {
      const sm = recM(); lookNow();
      let n = 0;
      for (let i = peds.length - 1; i >= 0 && n < 40; i--) {
        const p = peds[i];
        // (distance first: it is two typed reads; the tests are forty slow ones)
        if (!p.pos || near(p.pos.x, p.pos.z, INDOOR_SLEEP_M)) continue;
        if (ownedSleepM(p) === INDOOR_SLEEP_M) {
          if (engaged(p, p.pos.x, p.pos.z)) continue;
          p._dormOwned = INDOOR_WAKE_M; sleepPed(p, i, REC_CLS_POST); n++;
          continue;
        }
        if (near(p.pos.x, p.pos.z, sm) && !(p.group && p.group.visible === false && aside(p.pos.x, p.pos.z, ASIDE + 35)) || !recordable(p)) continue;
        sleepPed(p, i, REC_CLS_FAR); n++;
      }
      return;
    }
    // the owned posts past their range, whatever the budget (a few per beat)
    if (DORM_ON) {
      let n = 0;
      for (let i = peds.length - 1; i >= 0 && n < 40; i--) {
        const p = peds[i];
        if (!p.pos) continue;
        const sm = ownedSleepM(p);
        if (!sm || near(p.pos.x, p.pos.z, sm) || engaged(p, p.pos.x, p.pos.z)) continue;
        p._dormOwned = sm === INDOOR_SLEEP_M ? INDOOR_WAKE_M : OWNED_WAKE_M;
        sleepPed(p, i, REC_CLS_POST); n++;
      }
    }
    let over = peds.length - budget;
    if (over <= 0 || !budget) return;
    // then the farthest ambient bodies past SLEEP_M, a few per beat
    const cand = [];
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (!p.pos || near(p.pos.x, p.pos.z, SLEEP_M) || !ambient(p) || engaged(p, p.pos.x, p.pos.z)) continue;
      const a = p.pos.x - px, b = p.pos.z - pz;
      cand.push([a * a + b * b, p]);
    }
    if (!cand.length) return;
    cand.sort(function (u, v) { return v[0] - u[0]; });
    const n = Math.min(over, cand.length, 40);
    for (let k = 0; k < n; k++) {
      const p = cand[k][1], i = peds.indexOf(p);
      if (i >= 0) sleepPed(p, i, REC_CLS_AMBIENT);
    }
  });
  function isVendorHostDown(lot, b) {
    const bb = b || (lot && lot.building) || null;
    const g0 = bb && bb.group;
    const rb = g0 && g0.userData && g0.userData.bld;
    if (CBZ.isBuildingDown) {
      if (CBZ.isBuildingDown(lot, bb)) return true;
      if (rb && rb !== bb && CBZ.isBuildingDown(lot, rb)) return true;
    }
    if (lot && lot.demolished) return true;
    if (CBZ.getOut && CBZ.getOut.on(lot)) return true;           // (it burns: nobody goes behind that counter)
    if (bb && (bb._tornDown || bb.fallen)) return true;
    if (rb && (rb._tornDown || rb.fallen)) return true;
    if (g0 && g0.userData && (g0.userData._cbzDown || g0.userData._cbzGroupHidden)) return true;
    if (g0 && !g0.visible && !g0._cbzFarcullHid) return true;
    return false;
  }
  if (CBZ.onBuildingDown) CBZ.onBuildingDown(function (lot, b, realB) {
    const A = pedArena();
    const shops = A && A.shopLots;
    if (!shops || !shops.length) return;
    const sameB = function (b1, b2) { return b1 && b2 && (b1 === b2 || (Math.abs((b1.ox || 0) - (b2.ox || 0)) < 0.05 && Math.abs((b1.oz || 0) - (b2.oz || 0)) < 0.05)); };
    for (let i = 0; i < shops.length; i++) {
      const sl = shops[i], sb = sl && sl.building;
      if (!sl || !sb) continue;
      if ((lot && sl === lot) || sameB(sb, b) || sameB(sb, realB) || isVendorHostDown(sl, sb)) {
        if (sb.vendor && !sb.vendor.dead) { CBZ.cityDespawnPed(sb.vendor); sb.vendor = null; }      // (he walks off, if you see him)
      }
    }
  });
  // (a shop's glass is not cleared before its keeper stands behind his counter, if he is in at this hour: city/fitout.js)
  function unkept(b, lot0, k) {                         // -> the shop on this floor whose keeper is in at this hour and not there yet
    const A = pedArena(), P = CBZ.player; if (k || !b || !CBZ.CONFIG.LAZY_VENDORS || !A || !A.shopLots || !P || P.dead) return null;
    const lot = lot0 && lot0.building === b ? lot0 : A.shopLots.find(function (l) { return l && l.building && (l.building === b || l.building.group && l.building.group === b.group); }), h = lot && lot.building;
    if (!h || !h.vendorSpot || h.vendor || isVendorHostDown(lot, h) || CBZ.shopNight && CBZ.shopNight.busy(lot)) return null;
    return (CBZ.cityShopOpenNow ? CBZ.cityShopOpenNow(lot) : true) ? lot : null;
  }
  // (he was posted when the player was far off or looked another way, and is not drawn yet: the pass that shows him waits until nobody
  // looks. Whoever is set down before him never saw the place without him)
  CBZ.pedShown = function (p) {
    if (!p || p.dead || p.culled || !p.group || p.enterT > 0) return false;
    if (p._tailorJ && !p._tailorJ.done) p._tailorJ.finish();
    if (p._spawnHidden) { p._spawnHidden = false; p._hidT = 0; if (CBZ.npcRevealStats) CBZ.npcRevealStats.revealed++; }
    return (p.group.visible = true);
  };
  if (CBZ.roomPart) CBZ.roomPart(function (b, lot0, k) { return !!unkept(b, lot0, k); }, function (p, b, lot0, k) {
    if (!b) {                                           // (a house nobody fits out, a car park: the lot he stands on)
      const A = pedArena(); lot0 = A && A.shopLots && A.shopLots.find(function (l) { const h = l && l.building; return h && Math.abs(p.x - (h.ox != null ? h.ox : l.cx)) < (h.w || 16) / 2 && Math.abs(p.z - (h.oz != null ? h.oz : l.cz)) < (h.d || 16) / 2; });
      b = lot0 && lot0.building;
      let o = b && b.group; while (o && o.parent) o = o.parent; if (!o || !o.isScene) return;       // (its shell is not up yet: he would stand on bare ground, and in the counter after)
    }
    if (!b || k) return;
    if (b.vendor) { const v = b.vendor; if (Math.abs((v.pos.y || 0) - (p.y || 0)) < 2.5) CBZ.pedShown(v); return; }
    const lot = unkept(b, lot0, k); if (lot) postVendor(lot, true);
  });
  (CBZ.onThird || CBZ.onUpdate)(35.4, function () {
    if (!CBZ.CONFIG.LAZY_VENDORS) return;
    if (CBZ.game && CBZ.game.mode !== "city") return;
    const A = pedArena();
    const shops = A && A.shopLots;
    if (!shops || !shops.length) return;
    const P = CBZ.player; if (!P || !P.pos || P.dead) return;
    const night = (CBZ.nightAmount == null ? 0 : CBZ.nightAmount);
    const open = night < 0.5;                            // day-open / night-closed (matches citystaff)
    const n = shops.length;
    let posted = 0;
    const vin = vendIn(), VEND_IN2 = vin * vin, VEND_KEEP2 = (vin + 40) * (vin + 40);   // (hysteresis: no churn at the line)
    // round-robin a slice of shops each tick so the scan cost stays flat
    const SCAN = Math.min(n, 64);
    for (let k = 0; k < SCAN; k++) {
      const lot = shops[(_vendScan + k) % n];
      const b = lot && lot.building; if (!b || !b.vendorSpot) continue;
      if (isVendorHostDown(lot, b)) {
        // (a shop that burns: city/getout.js walks him out of it, he is not taken from behind his counter)
        if (b.vendor && !b.vendor.dead && !(CBZ.getOut && CBZ.getOut.on(lot))) { CBZ.cityDespawnPed(b.vendor); b.vendor = null; }
        continue;
      }
      const vs = b.vendorSpot;
      const dx = vs.x - P.pos.x, dz = vs.z - P.pos.z, d2 = dx * dx + dz * dz;
      // each trade keeps its own hours, the ones its till trades by (city/shops.js):
      // a bar's busiest hours are after dark, a front desk never shuts
      const openNow = CBZ.cityShopOpenNow ? CBZ.cityShopOpenNow(lot) : (open || lot.kind === "gas" || lot.kind === "lodging");
      const want = openNow && d2 <= VEND_IN2;
      // (he is making for this shop: whoever is being cut now is done at once, and its keeper is next)
      if (want && !b.vendor && _vendCut && !_vendCut.done && CBZ.roomIsGoal && CBZ.roomIsGoal(b)) _vendCut.first(0, -1);
      // (he is shutting up, on his way home, or coming in at his door: nobody posts him or takes him away meanwhile)
      if (CBZ.shopNight && CBZ.shopNight.busy(lot)) continue;
      const v = b.vendor;
      if (v) {
        if (v.dead) continue;                            // robbed/downed — leave the body, don't churn it
        // let go of a vendor the shop no longer wants (closed, or you've walked
        // off) — but only once it's far OR safely off-camera, so a counter you're
        // standing at is never emptied in your face.
        // a vendor you shot and put on the floor (alive, bleeding) is still
        // there when the shop shuts: he gets up or he dies, he never vanishes
        if (CBZ.vitals && CBZ.vitals.state && CBZ.vitals.state(v) !== "ok") continue;
        // THE COUNTER CAME AFTER HIM. A town's shop is a record long before its shell stands, and the keeper was posted
        // where the record thought his counter would be: when the shell came, with its own plan, he stood in the middle
        // of it to the belt, for as long as he lived. He goes behind it while nobody looks.
        const aside = v._vsX != null && Math.hypot(v._vsX - vs.x, v._vsZ - vs.z) > 0.25 && !v.rage && Math.hypot(v.pos.x - v._vsX, v.pos.z - v._vsZ) < 0.8;
        // (who stays where he is is not asked about: a dozen keepers a frame were, each with his lines of sight)
        const shuts = !(openNow && d2 <= VEND_KEEP2); if (!aside && !shuts) continue;
        // (systems/leave.js's rule: off the screen, behind a wall, or past the farthest a watched rig is still drawn)
        if (!(CBZ.leave ? CBZ.leave.unseen(v.pos || vs) : vendorPlaceSafe(vs.x, vs.z))) continue;
        if (aside) {
          v.pos.x = v._vsX = vs.x; v.pos.z = v._vsZ = vs.z; v.group.rotation.y = vs.face; if (v._mv && CBZ.moves && CBZ.moves.reset) CBZ.moves.reset(v._mv, v.pos); if (CBZ.bodyTeleported) CBZ.bodyTeleported(v);
        }
        if (shuts) { removeVendor(v); b.vendor = null; }
        continue;
      }
      if (want && posted < VEND_POST_BUDGET && !(_vendCut && !_vendCut.done) && vendorPlaceSafe(vs.x, vs.z)) {
        if (postVendor(lot)) posted++;
      }
    }
    _vendScan = (_vendScan + SCAN) % n;
  });
  // let other systems force a full re-check / initial fill (e.g. after a rebuild).
  CBZ.cityStaffVendors = function () { _vendScan = 0; };

  // ---- alarm everyone near (x,z); offender lets witnesses remember who ----
  CBZ.cityAlarm = function (x, z, radius, intensity, offender) {
    radius = radius || 18; intensity = intensity || 1;
    const r2 = radius * radius;
    // A PERIMETER HEARS AS ONE. Every alarm in the game already funnels through
    // here, so ringing city/garrison.js's post bus from this one place gives
    // every standing sentry, checkpoint and gate guard in earshot the same
    // notice — the alternative is each of them running its own scan and
    // discovering the shot three seconds apart. Deliberately WIDER than the
    // crowd radius (a rifle is heard a long way past the people it scares) and
    // it hands over NO target: it only wakes them — they look further and they
    // look now — and security.js's intruder filter still decides whether there
    // is anybody to fight, then cityScare still decides hold / engage / bolt.
    if (CBZ.cityPostAlert) { try { CBZ.cityPostAlert(x, z, radius * 2.4 + 30, offender || null); } catch (e) {} }
    for (const p of CBZ.cityPeds) {
      if (p.dead || p.vendor || p.staffPost) continue;   // posted staff hold their station
      const dx = p.pos.x - x, dz = p.pos.z - z;
      if (dx * dx + dz * dz < r2) {
        p.alarmed = Math.max(p.alarmed, 4 + intensity * 3);
        p.fear = Math.min(10, p.fear + intensity);
        if (offender && offender !== p && offender.pos) p.mem = offender;     // witness memory
      }
    }
  };

  // ---- CROWD PANIC: a loud, scary event (gunfire, explosion, a body dropping).
  //      Everyone in range gets the fear/alarm the rest of the city reads, and
  //      the event becomes a NOISE through CBZ.brain (city/brain_city.js
  //      hearBang): each body that hears it reacts when ITS OWN reaction delay
  //      runs out (distance + nerve + a stable per-person offset), through
  //      threat.respond — bolt, cower, freeze, film from a distance, square up.
  //      That is the difference between a street that ripples outward from a
  //      gunshot and one that flips every body on the same frame (the old loop
  //      here called fleeFrom on the whole radius at once). A blast SEAT is the
  //      one reflex: inside it even the fearless back off, with a 50-200 ms
  //      startle, never a charge into a fresh fireball. `power` scales radius.
  //      O(crowd) once per event, not per frame. ----
  let _lastPanicFrame = -1;
  CBZ.cityPanic = function (x, z, power, offender, blast) {
    power = power || 1;
    _audit.linearFallbackCalls++;
    _audit.linearVisited += CBZ.cityPeds.length;
    const radius = 16 + power * 10, r2 = radius * radius;
    let reached = 0;
    for (const p of CBZ.cityPeds) {
      if (p.dead || p.vendor || p.companion || p.controlled || p._parked || p.recruited || p.staffPost) continue;
      const dx = p.pos.x - x, dz = p.pos.z - z, dd = dx * dx + dz * dz;
      if (dd >= r2) continue;
      const close = 1 - Math.sqrt(dd) / radius;            // 0 at edge, 1 at centre
      p.alarmed = Math.max(p.alarmed, 5 + power * 3 * close);
      p.fear = Math.min(10, p.fear + (4 + power * 4) * close);
      if (offender && offender !== p && offender.pos) p.mem = p.mem || offender;
      if (blast && close > 0.55) p.rage = null;             // the blast SEAT: nobody charges a fireball
      reached++;
    }
    // what was it? a blast; a gun going off (the offender holds one); or a body
    // dropping / a scream — which startles, while the WITNESS path (cityCrime →
    // cityTagWitnesses) carries the crowd's real answer to a killing.
    const offArmed = offender && (offender.isPlayer || offender === CBZ.city.playerActor ? !!(CBZ.cityHasGun && CBZ.cityHasGun()) : !!offender.armed);
    const kind = blast ? "explosion" : offArmed ? "gunshot" : "scream";
    const heard = CBZ.cityBrain ? CBZ.cityBrain.hearBang(x, z, radius, kind, offender) : -1;
    if (heard < 0) {
      // no brain loaded (a stripped slice): the meek in range simply run
      for (const p of CBZ.cityPeds) {
        if (p.dead || p.vendor || p.companion || p.controlled || p._parked || p.recruited || p.staffPost) continue;
        const dx = p.pos.x - x, dz = p.pos.z - z;
        if (dx * dx + dz * dz < r2 && p.aggr < (A0().crook || 0.72) && !p.rage) fleeFrom(p, x, z);
      }
    }
    // a SINGLE punctuating scream on a genuinely scary event, small chance, and
    // the scream() helper enforces the hard city-wide cooldown.
    if (reached >= 2 && _lastPanicFrame !== frame) { _lastPanicFrame = frame; if (rng() < 0.18) scream(); }
    return reached;
  };

  // WITNESSES: a crime at (x,z) → CBZ.brain.social.crime (city/brain_city.js).
  // The bodies that could SEE it (cone, range, walls) or HEAR it become
  // witnesses and choose flee / film / report / intervene / cower by who they
  // are; the calls that survive the street's omerta land as reports the CITY
  // LAW router turns into stars (the ONLY way the player gets them). `perp`
  // defaults to the player — an NPC's crime (a rampage, an NPC heist) MUST
  // pass its NPC: the old tagger pinned every crime in earshot on the player.
  CBZ.cityTagWitnesses = function (x, z, sev, type, perp) {
    const who = perp || CBZ.city.playerActor;
    if (CBZ.cityBrain && CBZ.cityBrain.crime(type, x, z, who, sev) >= 0) return;
    // no brain loaded (a stripped slice): remember and fear, nobody calls
    const r2 = 30 * 30;
    for (const p of CBZ.cityPeds) {
      if (p.dead || p.vendor) continue;
      const dx = p.pos.x - x, dz = p.pos.z - z;
      if (dx * dx + dz * dz < r2) { p.mem = who; p.alarmed = Math.max(p.alarmed, 5); p.fear = Math.min(10, p.fear + 1.5); }
    }
  };

  // ---- A HAND ON A BOSS'S FAMILY: whose they are, and what it costs (city/gangblood.js). From cityKillPed / cityKOPed / cityRobPed. ----
  CBZ.cityFamilyHarmed = function (ped, byPlayer, lethal) {
    if (g.mode !== "city" || !ped || !ped.protectGang || byPlayer === false || !CBZ.gangBlood) return false;
    return CBZ.gangBlood.harmed(ped, lethal);
  };

  // ---- rob / KO / kill (player-facing verbs reused by interact + combat) ----
  // Traffic and gang drivers, promoted seat occupants and crew use different
  // seat records. Extraction releases those records before the rig clears
  // the door, so keep the pockets inaccessible through that last step too.
  CBZ.cityPocketsBlocked = function (p) {
    return !!(p && (p.inCar || p._occCar || p._cbzSeat || p._cbzArc ||
      p.restraint?.state === "in_vehicle" || CBZ.moves?.carBeat?.(p)));
  };
  CBZ.cityRobPed = function (ped) {
    if (!ped || ped.dead || ped.robbed || CBZ.cityPocketsBlocked(ped)) return null;
    const econ = CBZ.cityEcon;
    let got = ped.cash; ped.cash = 0; ped._took = got;
    if (got > 0 && CBZ.city) CBZ.city.addCash(got);
    // E4 CIRCULATION: the cash that just left this ped's pocket also leaves
    // their district+class cohort's aggregate wallet (sim/npcecon.js) — rob
    // enough of a district and its cohort spending (and the market it drives)
    // visibly sags. Guarded no-op if npcecon.js/districtAt aren't loaded.
    if (got > 0 && CBZ.npcEcon && CBZ.npcEcon.debit && econ && econ.districtAt && ped.pos) {
      CBZ.npcEcon.debit(econ.districtAt(ped.pos.x, ped.pos.z), CBZ.npcEcon.classFor(ped.wealth), got);
    }
    let item = "";
    if (ped.loot && econ) { econ.add(ped.loot, 1); item = ped.loot; ped.loot = null; }
    ped.robbed = true; ped.alarmed = 8; ped.fear = 10;
    // he remembers what you took, and may come back for it (city/ladder.js)
    if (CBZ.cityLadder && CBZ.cityLadder.robbed) { try { CBZ.cityLadder.robbed(ped, got, item); } catch (e) {} }
    CBZ.cityAlarm(ped.pos.x, ped.pos.z, 16, 1, CBZ.city.playerActor);
    // robbing a boss's wife of her millions is a personal insult to the crew.
    if (ped.protectGang) CBZ.cityFamilyHarmed(ped, true, false);
    CBZ.cityCrime && CBZ.cityCrime(60, { x: ped.pos.x, z: ped.pos.z, type: "robbery" });
    if (CBZ.sfx) CBZ.sfx("coin");
    CBZ.city && CBZ.city.addRespect(1);
    if (CBZ.cityCountMayhem) CBZ.cityCountMayhem();
    return { cash: got, item };
  };

  // opts.rigFall: the blow that did it already put him down in his own rig
  // (systems/verbs_strike.js knockdown) — do not topple the group on top of it
  CBZ.cityKOPed = function (ped, fromX, fromZ, opts) {
    if (!ped || ped.dead) return;
    if (ped.reportState) cancelReport(ped);    // knocked out mid-call → no report lands
    leaveSit(ped);                             // a felled desk worker leaves the seat (C3)
    ped.alarmed = 6;
    const seated = !!(ped._npcAttached && CBZ.CONFIG && CBZ.CONFIG.CHAR_SEATED_HITTABLE !== false);
    if (!(opts && opts.rigFall) && CBZ.vitals && !seated) {
      // THE TASER (every caller without rigFall is a nonlethal round): the
      // legs go and the muscles lock for a few seconds; he is awake, on the
      // floor, and cuffable (systems/vitals.js tase lays him down in his rig)
      CBZ.vitals.tase(ped, 6, { dirX: ped.pos.x - fromX, dirZ: ped.pos.z - fromZ, power: 0.6 });
      ped.ko = Math.max(ped.ko || 0, 6.5);
    } else {
      if (!(seated && CBZ.carSeatDown && CBZ.carSeatDown(ped, 12, { fromX, fromZ }))) ped.ko = Math.max(ped.ko || 0, 12);
      // a plane-seated body's group is PARENT-LOCAL — the knockdown lie-flat
      // writes world coords onto it and teleports the rig (see cityKillPed's
      // seated gate); a tased passenger just slumps unconscious where they sit.
      if (CBZ.body && !(opts && opts.rigFall) && !seated) CBZ.body.hit(ped, { fromX, fromZ, force: 7, knockdown: true });
    }
    if (ped.gang && CBZ.cityGangProvoke) CBZ.cityGangProvoke(ped.gang, 0.5);
    // laying hands on a boss's wife/kin brings the crew (non-lethal harm).
    if (ped.protectGang) CBZ.cityFamilyHarmed(ped, true, false);
    CBZ.cityAlarm(ped.pos.x, ped.pos.z, 14, 0.8, CBZ.city.playerActor);
    CBZ.cityCrime && CBZ.cityCrime(45, { x: ped.pos.x, z: ped.pos.z, type: "assault" });
  };

  /* ---- THE CITY PLUGS ITS STREET INTO VITALS (systems/vitals.js) ----
     kill: the one death vitals hands out (bled out, a blade in the heart, a
     beating of a man already out) goes through the street's own death, with
     the man who did it as the offender, and an officer through cityHurtCop.
     safe: a man bandages himself only once nobody is after him. */
  function vitBy(a, o) { return (o && o.by) || (a && a._vt && a._vt.by) || null; }
  function isPlayerish(by) { return !!by && (by === CBZ.player || by.isPlayer === true || by === (CBZ.city && CBZ.city.playerActor)); }
  if (CBZ.vitals && CBZ.vitals.on) {
    CBZ.vitals.on("city", {
      kill: function (a, cause, o) {
        o = o || {};
        const by = vitBy(a, o), byPlayer = isPlayerish(by);
        const att = by && !byPlayer && by.pos ? by : null;
        let fx = o.fromX, fz = o.fromZ;
        if (fx == null && by && by.pos) { fx = by.pos.x; fz = by.pos.z; }
        if (a.kind === "cop") {
          // (no fromX: combat.js's LOS gate drops a cop hit whose shooter is walled off
          // right now, and a man bleeding out is not being shot this frame)
          if (CBZ.cityHurtCop) CBZ.cityHurtCop(a, 1e6, { attacker: att || (byPlayer ? CBZ.city.playerActor : null), byPlayer: byPlayer, force: 2, cause: cause || "bled out", zone: o.zone, cal: o.cal });
          return !!a.dead;
        }
        if (!CBZ.cityKillPed) return false;
        CBZ.cityKillPed(a, { fromX: fx, fromZ: fz, attacker: att, byPlayer: byPlayer, force: o.force != null ? o.force : 2, zone: o.zone, cal: o.cal, point: o.point }, cause || "bled out");
        return !!a.dead;
      },
      crawlTo: crawlTo,
      // an officer who was shot down and wrapped lies where he was put while the
      // others are still at it round him; then he gets up, and he is off duty
      rise: function (a) {
        const V = CBZ.vitals, bad = a.kind === "cop" && V.wasDown(a), L = CBZ.cityCops;
        if (!bad || bad.kind !== "bullet" || !L) return false;
        for (let i = 0; i < L.length; i++) {
          const o = L[i]; if (o === a || o.dead || o.ko > 0 || !o.armed || !(o.npcTarget || o.curTarget) || Math.hypot(o.pos.x - a.pos.x, o.pos.z - a.pos.z) > 35) continue;
          V.of(a).riseT = 3; a.ko = Math.max(a.ko || 0, 4.5); return true;
        }
        a.giveUp = true; return false;
      },
      safe: function (p) {
        // (somebody is at his side already: he leaves the wrapping to them)
        if (helped(p) && Math.hypot(p._aidBy.pos.x - p.pos.x, p._aidBy.pos.z - p.pos.z) < 5) return false;
        if (p.alarmed > 3 || p.restraint || p.surrender) return false;
        if (p.kind === "cop") { const t = p.npcTarget || p.curTarget; return !(t && !t.dead || p.rage); }   // an officer on a suspect finishes that first
        const V = CBZ.vitals, st = V ? V.state(p) : "ok";
        if (st === "down") return true;              // on the floor: the alarm is the only question
        return !(p.rage || p.fleeing || p.state === "flee" || p.state === "fight" || p.state === "confront");
      },
    });
  }
  /* WHERE A MAN WHO CANNOT STAND CRAWLS TO: the nearest door within a dozen
     metres that does not lie toward the gun; no door, the nearest wall. */
  function crawlTo(ped, gun) {
    const A = pedArena(), x = ped.pos.x, z = ped.pos.z; let best = null, bd = 12;
    const L = (A && A.lots) || [];
    for (let i = 0; i < L.length; i++) {
      const D = L[i].building && !L[i].demolished && L[i].building.door; if (!D || D.x == null) continue;
      const dx = D.x - x, dz = D.z - z, d = Math.hypot(dx, dz);
      if (d >= bd || d < 1.2 || Math.abs((L[i].building.baseY || 0) - (ped.pos.y || 0)) > 1.5) continue;
      if (gun && dx * (gun.x - x) + dz * (gun.z - z) > 0.3 * d * Math.hypot(gun.x - x, gun.z - z)) continue;
      bd = d; best = D;
    }
    if (best) return { x: best.x, z: best.z };
    const s = leanSpot(ped); return s && !(gun && (s.x - x) * (gun.x - x) + (s.z - z) * (gun.z - z) > 0) ? { x: s.x, z: s.z } : null;
  }
  /* OUT OF THE ROAD FIRST. Whoever comes to a man who lies bleeding in the open
     takes him by the collar and drags him to the nearest wall, or to `spot`
     ({ x, z, via: a corner to go round first, v: how fast }), and kneels to the
     wound there (CBZ.verbs' drag, the one you use). Once for each time he is
     down; a hand on him already, or nowhere to go, and he is helped where he lies. */
  const HAULS = [], KNEEL = [];
  function helped(pt) { const h = pt._aidBy; return !!(h && !h.dead && !(h.ko > 0) && h._aidTo === pt); }
  // down on one knee beside him, both hands at the wound, until it is wrapped or something drives him off
  function kneelBy(ped, pt) {
    const ch = ped.char, MV = CBZ.moves; if (!ch || !MV || !MV.kneel) return;
    if (KNEEL.indexOf(ped) < 0) { KNEEL.push(ped); ped._kneelTo = pt; }
    if (!(ch.kneelB > 0)) { try { MV.kneel(ped, { look: { x: pt.pos.x, z: pt.pos.z } }); } catch (e) {} } else if (ch.kneelB > 0.9 && !ch.pose) ch.pose = "tend";
  }
  function startHaul(ped, pt, spot) {
    const V = CBZ.verbs, now = CBZ.now || 0; if (!V || !V.drag || !V.walk || now < (pt._hauledAt || -1e9) + 60000 || pt.restraint || V.held(pt)) return false;
    pt._hauledAt = now;
    const s = spot || leanSpot(pt); if (!s || Math.hypot(s.x - pt.pos.x, s.z - pt.pos.z) < 1.5) return false;
    let S = null; try { S = V.drag(ped, pt, { far: true }); } catch (e) { S = null; }
    if (!S) return false;
    ped.controlled = true; ped.path = null; ped.moveOrder = null; ped.finalGoal = null;
    HAULS.push({ S, ped, pt, x: s.x, z: s.z, via: s.via || null, v: s.v || 0.95, t: 0, d: 1e9, stuck: 0 });
    return true;
  }
  /* AT A HURT MAN'S SIDE, asked again and again by whoever was sent to him:
     "go" = he is not there yet, "busy" = his hands are on him, "" = it is over
     (wrapped, dead, or he has something else to do). where(ped, pt) = the place
     to pull him to, null = he lies well where he is. */
  function tend(ped, pt, where) {
    const V = CBZ.vitals;
    if (ped.controlled && HAULS.some(function (H) { return H.ped === ped; })) return "busy";
    let r = "";
    if (V && !pt.dead && pt._aidBy === ped && pt._vt && V.bleedRate(pt) > 0.0006 && !ped.restraint && !ped.inCar && !ped.controlled && V.state(ped) === "ok") {
      if (Math.hypot(pt.pos.x - ped.pos.x, pt.pos.z - ped.pos.z) >= 1.2) r = "go";
      else if (V.bandaging(ped) >= 0) { kneelBy(ped, pt); r = "busy"; }
      else {
        const s = where ? where(ped, pt) : undefined;
        if ((s !== null && startHaul(ped, pt, s)) || V.bandage(ped, pt, { roll: !!ped.medic || ped.kind === "cop" })) r = "busy";
      }
    }
    if (!r) letBe(ped);
    return r;
  }
  function letBe(ped) {
    const pt = ped._aidTo, V = CBZ.vitals;
    if (V && V.bandaging(ped) >= 0) V.cancelBandage(ped);
    if (pt && pt._aidBy === ped) pt._aidBy = null;
    ped._aidTo = null;
  }
  CBZ.cityAid = { tend: tend, helped: helped };
  /* DEAF FROM A BLAST (crashfx.js blastLiving). On his feet again he has both
     hands on his ears and his head down, whichever way he is running; now and
     then he shouts that he cannot hear. A gun in the hand is not let go of. */
  const DEAF = [];
  CBZ.cityDeafen = function (ped, secs) {
    if (!ped || ped.dead || !ped.char) return;
    const q = DEAF.find(function (e) { return e.p === ped; }); if (q) { q.t = Math.max(q.t, secs); return; }
    DEAF.push({ p: ped, t: secs, up: 0, said: false });
  };
  function tickDeaf(dt) {
    for (let i = DEAF.length - 1; i >= 0; i--) {
      const q = DEAF[i], p = q.p, ch = p.char, f = ch && ch.fall, up = ch && !(f && f.on) && p._ragSlot == null && !(p.ko > 0) && !ch.sitting;
      if (up) { q.t -= dt; q.up += dt; }
      if (p.dead || !ch || q.t <= 0 || p.culled || p.inCar) { if (ch && ch.pose === "ears") ch.pose = null; DEAF.splice(i, 1); continue; }
      if (!up || p.armed || p.controlled) { if (ch.pose === "ears") ch.pose = null; continue; }
      if (!ch.pose) ch.pose = "ears";
      if (!q.said && q.up > 1.2) { q.said = true; if (rng() < 0.4 && CBZ.voice && CBZ.voice.say) CBZ.voice.say(p, "deaf"); }
    }
  }
  CBZ.onUpdate(35.9, function (dt) {
    if (DEAF.length) tickDeaf(dt);
    for (let i = KNEEL.length - 1; i >= 0; i--) {
      const p = KNEEL[i]; if (!p.dead && p._aidTo === p._kneelTo && !p.rage && !(p.ko > 0) && p.state !== "flee" && p.state !== "fight") continue;
      KNEEL.splice(i, 1); p._kneelTo = null; if (p.char && p.char.pose === "tend") p.char.pose = null;
      if (!p.dead && CBZ.moves && CBZ.moves.kneel) { try { CBZ.moves.kneel(p, false); } catch (e) {} }
    }
    for (let i = HAULS.length - 1; i >= 0; i--) {
      const H = HAULS[i], V = CBZ.verbs, p = H.ped, S = H.S; H.t += dt;
      const able = !p.dead && !(p.ko > 0) && !p.rage && (p.alarmed || 0) <= 4 && !H.pt.dead && CBZ.vitals && CBZ.vitals.state(p) === "ok";
      let there = false;
      if (able && !S.done && S.phase !== "approach") {
        const to = H.via || H, d = Math.hypot(to.x - p.pos.x, to.z - p.pos.z); there = d < 0.45;
        if (there && H.via) { H.via = null; H.d = 1e9; there = false; }
        else if (d < H.d - 0.02) { H.d = d; H.stuck = 0; } else H.stuck += dt;
        if (!there) { try { V.walk(S, S, to.x, to.z, H.v, dt); } catch (e) { H.stuck = 9; } }
        if (p.target) p.target.set(p.pos.x, 0, p.pos.z);
      }
      if (able && !S.done && !there && H.stuck < 2.5 && H.t < 20 && !(S.phase === "approach" && H.t > 5)) continue;
      if (!S.done) { try { V.release(S); } catch (e) {} }
      HAULS.splice(i, 1); p.controlled = false;
      if (able) { p._aidTo = H.pt; H.pt._aidBy = p; }                       // and now the wound
    }
  });
  // THE AID SCAN (1 Hz): a man down and bleeding, and a gang-mate or his
  // partner close by with nothing better to do, is sent over (think() walks
  // him there and vitals does the wrap). Walks vitals' short live list only.
  /* TO THE HOSPITAL. A man who went down of a wound and lived (somebody wrapped
     him, or it closed by itself) got up after a few seconds and walked on as if
     nothing had been. Once nobody can see it he is off the street, if the
     hospital takes him: CBZ.cityHospital.admit(ped, { byPlayer, by, cause, zone,
     at }) (city/hospital.js), true = he is theirs now, and only then his body
     goes. Whoever has a post, a shop, a badge or a part to play stays. */
  function toHospital(p, R) {
    const H = CBZ.cityHospital, V = CBZ.vitals, now = CBZ.now || 0, P = CBZ.player;
    if (!H || !H.admit || now < (p._hospAsk || 0) || !(CBZ.leave && CBZ.leave.unseen)) return false;
    p._hospAsk = now + 2000;
    if (p.vendor || p.staffPost || p.child || V.bleedRate(p) >= 0.004 || R.band || helped(p)) return false;
    if (CBZ.verbs && CBZ.verbs.held && CBZ.verbs.held(p) || !mayLeave(p) || !CBZ.leave.unseen(p.pos, { minDistance: 22 })) return false;
    const b = R.bad, by = b.by; let took = false;
    try { took = H.admit(p, { byPlayer: isPlayerish(by), by: by, cause: b.kind === "bullet" ? "shot" : b.kind === "blast" ? "explosion" : b.kind === "stab" || b.kind === "slash" ? "stabbed" : b.kind, zone: b.zone, at: { x: p.pos.x, y: p.pos.y || 0, z: p.pos.z } }) === true; } catch (e) { took = false; }
    if (took) removeVendor(p);
    return took;
  }
  let _aidT = 0;
  CBZ.onUpdate(58, function (dt) {
    if (!econ() || !CBZ.vitals) return;
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim() && !(CBZ.cityPeds && CBZ.cityPeds.length)) return;
    _aidT -= dt; if (_aidT > 0) return; _aidT = 1;
    const V = CBZ.vitals, L = V.list, peds = CBZ.cityPeds;
    if (!L || !L.length || !peds) return;
    for (let i = L.length - 1; i >= 0; i--) {
      const R = L[i], pt = R && R.a;
      if (!pt || pt === CBZ.player || R.dead || pt.dead || pt.isPlayer || pt.kind === "cop" || R.band || !pt.pos) continue;
      if (R.bad && toHospital(pt, R)) { V.reset(pt); continue; }
      if (!(R.critical || R.collapsed)) continue;
      if (!(V.bleedRate(pt) > 0.0006)) continue;
      if (helped(pt)) continue;
      // (a blast empties the street round him: they come back for him from further off, sooner)
      const boom = !!(R.bad && R.bad.kind === "blast"); let best = null, bd = boom ? 48 * 48 : 16 * 16;
      for (let j = 0; j < peds.length; j++) {
        const h = peds[j];
        if (!h || h === pt || h.dead || h._parked || h.inCar || h.vendor || h.staffPost || h.controlled || h.restraint || h._aidTo) continue;
        // his own people; or one passer-by in three, who cannot walk past it
        if (!((pt.gang && h.gang === pt.gang) || h.partner === pt || pt.partner === h) &&
            (h.kind !== "civilian" || h.child || h.vagrant || h.companion || (h.moveOrder && !boom) || h._cbResp === "hide" || (h.aggr || 0) > 0.6 || roleHash(h, 0x1EAB) > 0.34)) continue;
        if (h.rage || h.ko > 0 || h.alarmed > (boom ? 6 : 3) || h.state === "flee" || h.state === "fight" || V.state(h) !== "ok") continue;
        const dx = h.pos.x - pt.pos.x, dz = h.pos.z - pt.pos.z, dd = dx * dx + dz * dz;
        if (dd < bd) { bd = dd; best = h; }
      }
      if (best) { best._aidTo = pt; pt._aidBy = best; }
    }
  });

  // SIT-INTERRUPT helper (C3): a seated desk worker that just got KO'd / killed /
  // hit must LEAVE the seat — clear the seated pose flag, free its claimed desk
  // (officejobs.js, optional-chained) and forget the anchor. move() also clears
  // char.sitting whenever the state drifts off "sit", but the KO/kill paths skip
  // move() entirely (the main loop `continue`s on dead/ko bodies), so an explicit
  // clear here is what keeps a felled worker from carrying a stale sit pose.
  // the desk sit's bookkeeping, once CBZ.moves has the hips on the chair
  function deskSeated(ped, spot) {
    if (!ped || ped.dead) return;
    // his brain turned urgent while he sat down: straight back up
    if (ped.rage || ped.surrender || ped.state === "flee" || ped.state === "fight") {
      if (CBZ.moves && CBZ.moves.stand) CBZ.moves.stand(ped);
      return;
    }
    ped._deskAnchor = { x: spot.x, y: spot.y || 0, z: spot.z, face: spot.face, lot: spot.lot, kind: spot.kind || "office",
      cushionH: spot.cushionH, floorBelow: spot.floorBelow };
    if (ped._mv && CBZ.moves) CBZ.moves.reset(ped._mv, ped.pos);
    ped.path = null; ped.speed = 0; ped.pause = 0;
    ped.state = "sit";
    if (ped.char) {
      ped.char.sitting = true;
      if (CBZ.propSeatRef) ped.char.seatRef = CBZ.propSeatRef(ped._deskAnchor) || ped.char.seatRef;
      ped.char.typing = CBZ.CONFIG.INTERIORS_INTENTIONAL_V1 !== false;
    }
  }
  function leaveSit(ped) {
    if (!ped) return;
    if (ped.char && ped.char.sitting) { ped.char.sitting = false; ped.char.seatRef = null; }
    if (ped.state === "sit") ped.state = "walk";
    if (ped._deskAnchor) { if (CBZ.cityReleaseDesk) CBZ.cityReleaseDesk(ped); ped._deskAnchor = null; }
  }

  const _ragP = { x: 0, y: 0, z: 0 }, _ragD = { x: 0, y: 0, z: 0 };   // ragdoll scratch
  CBZ.cityKillPed = function (ped, imp, cause) {
    if (!ped || ped.dead) return;
    if (ped.reportState) cancelReport(ped);    // killed mid-call → the report dies with them
    leaveSit(ped);                             // a killed desk worker leaves the seat (C3)
    // every body follows its killer around (kill-cam stats + street reads)
    if (imp && imp.attacker && typeof imp.attacker === "object" && !imp.attacker.isPlayer) {
      imp.attacker.bodies = (imp.attacker.bodies | 0) + 1;
    }
    // in a car he dies in his seat, whoever put him there, and dressed (vehicles.js)
    if (ped.inCar && ped.inCar.group && !ped._asRow && CBZ.carKeepSeat) { try { CBZ.carKeepSeat(ped); } catch (e) {} }
    const wasArmed = !!ped.armed, asRow = !!ped._asRow;      // (asRow: nobody sees him fall, there is no body: dieAsRow)
    ped.dead = true; ped.deadT = 0; ped.hp = 0;
    if (ped.armoredGuard && ped.inCar?.armoredTruck) {
      CBZ.cityArmored.attacked(ped.inCar, imp?.byPlayer ? CBZ.player : imp?.attacker);
    }
    // WHICH WAY THE KILLING BLOW WENT, kept on the body: a corpse held in a
    // seat (npclife syncAttached) slumps the way it was shoved, not at random
    if (imp) {
      let kx = imp.dir ? +imp.dir.x || 0 : 0, kz = imp.dir ? +imp.dir.z || 0 : 0;
      if (!kx && !kz && imp.fromX != null && ped.pos) { kx = ped.pos.x - imp.fromX; kz = ped.pos.z - imp.fromZ; }
      ped._deathPush = { x: kx, z: kz, head: !!(imp.headshot || imp.head || cause === "headshot") };
    }
    // ONE BODY OF NERVE: the set / unit / crew / friend clique this person
    // belonged to takes the loss (brain morale: shock, the leader term, the man
    // beside him rattled). gangs.js reads morale.broken for the rout.
    if (CBZ.cityBrain) CBZ.cityBrain.memberDown(ped);
    // FINITE POPULATION: a named rig just died → tick the city headcount DOWN.
    // Promoted street rigs (ped._crowd) die through HERE (they're real peds);
    // un-promoted street rows die in the crowd store (streetlife.js counts
    // them) — the two paths are mutually exclusive per person, so every death
    // decrements the roster EXACTLY once. Cops aren't part of the civilian
    // populace and never route through cityKillPed, so the headcount stays clean.
    if (CBZ.cityPopulationDie) CBZ.cityPopulationDie(1);
    // AN ARMED PED DROPS THEIR GUN WHERE THEY FALL — and "where they fall" is
    // the whole reason this is no longer four lines of local code. The lines
    // below dropped at ped.pos unconditionally, which is correct for a man
    // shot on the pavement and WRONG for the three cases the crewed-seats
    // waves created: a body in a helicopter seat is at its seat's WORLD
    // position, so his SMG was spawned 150 m over the city and the wreck
    // landed empty. city/morgue.js's cityDeathDrop owns the whole contract now
    // — the gun, the ammo, the held-prop resync AND the armour stamp
    // interact.js's "Take armor" reads — and DEFERS the payout for a body with
    // no resting place yet, paying it at the wreck once the body is down.
    // Degrade-safe: no morgue.js, and this is byte-for-byte what it always was.
    // A HELD SIGN, FLAG OR SHIELD LEAVES THE HANDS NOW (city/mob.js): it falls
    // as a real loose body, never hangs in the air over a falling man
    if (asRow) { ped.armed = false; ped.weapon = null; ped.ammo = 0; }
    else {
      if (CBZ.dropHeldProp) { try { CBZ.dropHeldProp(ped, imp); } catch (e) {} }
      if (ped.char && ped.char._carry && CBZ.carry) CBZ.carry.spill(ped.char);
    }
    if (asRow) { /* nothing falls out of nobody's hand */ }
    else if (CBZ.cityDeathDrop) CBZ.cityDeathDrop(ped);
    else {
      if (ped.armed && ped.weapon) dropWeapon(ped.pos.x, ped.pos.z, ped.weapon, ped.ammo, { y: ped.pos.y, body: ped });
      ped.armed = false; ped.weapon = null; ped.ammo = 0;
      if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(ped);
    }
    // bodies carry WAY more than you'd lift off the living — loot the corpse
    if (!asRow) rollDeadLoot(ped);
    if (CBZ.gore && ped.pos && !asRow) {
      let dir = imp && imp.dir ? { x: imp.dir.x || 0, z: imp.dir.z || 0 } : null;
      if (!dir && imp && imp.fromX != null) dir = { x: ped.pos.x - imp.fromX, z: ped.pos.z - imp.fromZ };
      const cLow = ("" + (cause || "")).toLowerCase();
      const isBoom = cLow === "explosion";
      const isHead = !isBoom && (!!(imp && (imp.headshot || imp.head)) || cLow === "headshot");
      const isBlade = cLow === "stabbed" || cLow === "executed" || (imp && imp.melee === "blade");
      const isBlunt = cLow === "beaten" || cLow.indexOf("beaten to") === 0 || cLow === "finished off";
      const isBled = cLow === "bled out";
      const goreAmt = isBoom ? 1.9 : (isHead ? 1.3 : 1.0);
      const gx = (ped._propLie || (ped.char && ped.char.lying)) && imp && imp.point ? imp.point.x : ped.pos.x;
      const gy = (ped._propLie || (ped.char && ped.char.lying))
        ? (imp && imp.point ? imp.point.y : ped.pos.y + 0.25)
        : ped.pos.y + 1.0;
      const gz = (ped._propLie || (ped.char && ped.char.lying)) && imp && imp.point ? imp.point.z : ped.pos.z;
      CBZ.gore(gx, gy, gz, {
        dir, amount: goreAmt, cloth: ped.outfit, skin: ped.skin,
        actor: ped, imp: imp || null, cause: cause || "",
        head: isHead, explosion: isBoom,
        melee: isBlade ? "blade" : (isBlunt ? "blunt" : undefined),
        exit: imp && imp.exit !== undefined ? imp.exit : undefined,
        lens: !isBled,
      });
    }
    // VERLET RAGDOLL (city/ragdoll.js): a near, on-screen full-rig kill flops for
    // REAL — point impulse scaled by what actually hit them (a 9mm crumples, an
    // AK shoves, a point-blank 12-gauge hurls, an RPG lifts the whole body). The
    // ragdoll itself pins _phys.down=9999 (same busy-forever contract as below)
    // and zeroes the fling, so exactly one simulation moves the corpse. Far
    // kills — or any kill while ragdoll.js is absent — keep the cheap path.
    // A seated cabin passenger/crew corpse SLUMPS IN THE SEAT instead: the rig
    // is parented PLANE-LOCAL (npclife attach), so the world-space verlet
    // ragdoll / fling below would simulate against a local transform and hurl
    // the body through the hull — the same reason inCar bodies already skip
    // it. npclife.syncAttached keeps the corpse in its chair and applies the
    // one-shot CBZ.charSeatSlump death pose. (CHAR_SEATED_HITTABLE)
    const seatedCorpse = !!(ped._npcAttached && CBZ.CONFIG && CBZ.CONFIG.CHAR_SEATED_HITTABLE !== false);
    // whoever is driving has him dead beside him (a crash and a blast have their own answer)
    if (seatedCorpse && ped._occCar && CBZ.carDriverShock && !/crash|explo/.test(String(cause || ""))) CBZ.carDriverShock(ped._occCar, ped, imp && imp.fromX != null ? { x: imp.fromX, z: imp.fromZ } : null);
    let ragged = false;
    /* THROWN, only by what really throws a body: a blast or a car. Whoever is shot, stabbed or beaten goes down
       where he stood (the knockdown below, systems/bodyfall.js dies). */
    const launches = cause === "explosion" || cause === "run over" || cause === "killed in the crash";
    if (launches && CBZ.cityRagdoll && ped.char && ped.char.parts && !ped.inCar && !seatedCorpse) {
      let mag;
      const f0 = (imp && imp.force) || 0;
      if (cause === "explosion") mag = 20 + Math.min(14, (f0 || 10) * 0.8);
      else mag = Math.min(22, (f0 || 8) * 1.1);
      if (imp && imp.dir) {
        _ragD.x = imp.dir.x || 0; _ragD.y = imp.dir.y || 0; _ragD.z = imp.dir.z || 0;
        const rl = Math.hypot(_ragD.x, _ragD.y, _ragD.z) || 1;
        _ragD.x /= rl; _ragD.y /= rl; _ragD.z /= rl;
      } else if (imp && imp.fromX != null) {
        const rl = Math.hypot(ped.pos.x - imp.fromX, ped.pos.z - imp.fromZ) || 1;
        _ragD.x = (ped.pos.x - imp.fromX) / rl; _ragD.y = 0; _ragD.z = (ped.pos.z - imp.fromZ) / rl;
      } else { const ra = rng() * 6.28; _ragD.x = Math.cos(ra); _ragD.y = 0; _ragD.z = Math.sin(ra); }
      if (imp && imp.point) { _ragP.x = imp.point.x; _ragP.y = imp.point.y; _ragP.z = imp.point.z; }
      else {
        _ragP.x = ped.pos.x - _ragD.x * 0.25;
        _ragP.y = (ped.pos.y || 0) + (cause === "headshot" ? 2.05 : 1.25);
        _ragP.z = ped.pos.z - _ragD.z * 0.25;
      }
      ragged = CBZ.cityRagdoll(ped, _ragP, _ragD, mag);
    }
    // GROUNDING HANDOFF: a kill MUST arm the ragdoll so grapple (onUpdate 24) takes
    // ownership and grounds the corpse via cityRestY — otherwise a dead rig would
    // keep standing/sinking (peds.js skips downed bodies; nothing would lay it flat).
    // Both fling paths launch the body → it lands → grapple sets _phys.down=9999
    // (dead stay sprawled), which makes CBZ.body.busy(ped) true forever, so the main
    // loop's `if (CBZ.body.busy(p)) continue;` keeps move() from ever stomping the
    // grounded Y. The knockdown fallback below guarantees a downed state even on the
    // off-chance a fling can't resolve (e.g. body already at floor), so we never
    // depend on the airborne path alone.
    // the solver has him already (thrown, and dead of the landing, or shot on the
    // way down): he dies in that fall, he is not given a second one
    if (!ragged && ped._ragSlot != null && !(ped._bf && ped._bf.on)) { ragged = true; if (CBZ.body && CBZ.body.phys) CBZ.body.phys(ped).down = 9999; }
    if (CBZ.body && !ragged && !seatedCorpse && !asRow) {
      /* A MAN WHO IS SHOT FALLS; HE IS NOT LAUNCHED. Every cheap-path death
         used to be an airborne fling (callers pass fling 3-5 for a bullet or a
         fist), so the body left the ground spinning on two random axes, and
         then a SECOND knockdown with a hardcoded +z direction overwrote the
         real one, so every such corpse turned to face the same compass point
         as it fell: the pivot-on-a-foot the owner saw. Only what really lifts
         a body (a blast, a car) flings it now; everything else is the one
         collapse (systems/bodyfall.js through grapple's knockdown): legs
         first, along the round and his own momentum, no spin. */
      let kdx = 0, kdz = 0;
      if (imp && imp.dir) { kdx = imp.dir.x || 0; kdz = imp.dir.z || 0; }
      else if (imp && imp.fromX != null) { kdx = ped.pos.x - imp.fromX; kdz = ped.pos.z - imp.fromZ; }
      const hasDir = kdx * kdx + kdz * kdz > 1e-8;
      // Zero is meaningful for a nuclear pressure impulse: horizontal blast
      // wind may topple/slide a body without the generic explosion's upward
      // launch. `|| 4` converted that explicit zero back into grenade fling.
      const hitForce = imp && imp.force != null ? imp.force : 7;
      if (launches && imp && hasDir && (imp.fling == null || imp.fling > 0)) {
        CBZ.body.hit(ped, { dir: { x: kdx, z: kdz }, force: hitForce, fling: imp.fling != null ? imp.fling : 4 });
      } else if (CBZ.body.knockdown) {
        // no direction at all (a bleed-out, a heart attack): he folds where he stands
        if (!hasDir) { const yw = (ped.group && ped.group.rotation.y) || 0; kdx = -Math.sin(yw); kdz = -Math.cos(yw); }
        CBZ.body.knockdown(ped, { dir: { x: kdx, z: kdz }, force: hasDir ? hitForce : 1, t: 9999, fall: CBZ.bodyFall && CBZ.bodyFall.roundOf(ped, imp, cause) });
      }
    }
    // attribute the kill: a real actor (player or NPC) is the offender; a
    // driverless run-over has none (just a death, nobody to blame/witness).
    const att = (imp && imp.attacker && imp.attacker.pos) ? imp.attacker : null;
    const byPlayer = imp ? imp.byPlayer !== false : true;
    const offender = att && att !== CBZ.city.playerActor ? att : (byPlayer ? CBZ.city.playerActor : null);
    // (off a roof, or under a car: there is nobody to run from, they stand still, look, and come to him: brain_city.js gather)
    const mishap = (cause === "fell" || cause === "run over") && !!(CBZ.cityBrain && CBZ.cityBrain.gather);
    if (asRow) { /* whoever was there to be frightened by it has the bomb itself */ }
    else if (mishap) CBZ.cityBrain.gather(ped.pos.x, ped.pos.z, ped, { y: ped.pos.y || 0 });
    else CBZ.cityAlarm(ped.pos.x, ped.pos.z, 22, 1.4, offender);
    // a body drops → the street scatters. If this death was an EXPLOSION, flag it
    // so cityPanic clears the blast seat (even violent peds won't charge a bazooka).
    if (CBZ.cityPanic && !mishap && !asRow) CBZ.cityPanic(ped.pos.x, ped.pos.z, cause === "explosion" ? 1.6 : 1.3, offender, cause === "explosion");
    // (the set's provoke for a member killed is gangs.js cityGangMemberDown's,
    // below, and only if one of them saw it)
    if (att && att !== CBZ.city.playerActor) {
      if (att.kind !== "cop" && !lawfulSecurityAct(att, ped) && CBZ.cityNpcOffense) CBZ.cityNpcOffense(att, 90, "murder");   // lawful responders are not criminals
    } else if (byPlayer) {
      ped._byYou = true;                         // (what he carried is taken in passing, interact.js; nobody else's dead are)
      CBZ.factions?.ownCasualty?.(ped);
      CBZ.cityCrime && CBZ.cityCrime(250, { x: ped.pos.x, z: ped.pos.z, type: "murder", victim: ped, armed: wasArmed });
      g._cityKillDetail = {
        ped: ped,
        gang: ped.gang || null,
        boss: !!(ped.isBoss || ped.rank === "boss"),
        armed: wasArmed,
        victim: ped.name || "civilian",
      };
      CBZ.city && CBZ.city.addKill(ped);   // pass the victim: respect scales with their LEVEL
      if (CBZ.cityCountMayhem) CBZ.cityCountMayhem();
      // A PRICE ON HIS HEAD is paid for a contract he has accepted (city/wanted.js stamps _contractId), or for bringing the man in alive
      // (city/restrain.js turnIn). It was paid for a stray bullet as well: one passer-by in eighty was worth thousands out of the air. Once.
      if (ped.bounty > 0 && ped._contractId) {
        const amt = ped.bounty | 0; ped.bounty = 0;
        if (CBZ.city) {
          CBZ.city.addCash(amt);
          CBZ.city.big("Bounty paid: $" + amt.toLocaleString() + " for " + (ped.name || "the target"));
          CBZ.city.addRespect(amt >= 1000000 ? 25 : 5);
        }
        if (CBZ.sfx) CBZ.sfx("coin");
      }
    }
    if (ped.gang && CBZ.cityGangMemberDown) CBZ.cityGangMemberDown(ped, imp);
    // PERMANENT-DEATH HOOK (persistent-identity registry, a separate task this same
    // wave): if this ped was ever entered into CBZ.cityIdentities (a named/recurring
    // NPC the player met, recruited, or otherwise grew a real identity record for),
    // mark it permanently dead there too. Feature-detected both ways — a no-op if
    // the registry module hasn't loaded yet (load order across this wave isn't
    // guaranteed) or if this particular ped never got an identity in the first place.
    if (ped._identityId && CBZ.cityIdentities && CBZ.cityIdentities.markDead) {
      try { CBZ.cityIdentities.markDead(ped._identityId, { killedBy: offender, at: (CBZ.now || 0) }); } catch (e) {}
    }
    // KILLED A POWER'S FAMILY (boss's wife/kin): the whole crew now hunts you. The
    // wife herself has no .gang, so this is the path that makes clipping her
    // DANGEROUS — a jackpot in jewellery, paid for with the gang on your back.
    if (ped.protectGang && byPlayer) CBZ.cityFamilyHarmed(ped, true, true);
    if (ped.partner && CBZ.citySocialDeath) CBZ.citySocialDeath(ped);
    // CHAINED FEUD: an NPC killer earns the dead ped's partner/crew as enemies
    // (the player has the wanted/gang-provoke systems already — chain NPC↔NPC only).
    if (att && att !== CBZ.city.playerActor && CBZ.cityNpcFriendDeath) CBZ.cityNpcFriendDeath(ped, att);
  };

  // Canonical knockout / incapacitated check for Gang City (shared by KO loot,
  // interact verbs, roles, and outfits).
  function isKnockedOut(p) {
    if (!p || p.dead || p.char?.fall?.phase === "getup") return false;
    if ((p.ko || 0) > 0) return true;
    if (p._phys && p._phys.down > 0) return true;
    if (CBZ.vitals && CBZ.vitals.cuffable) {
      try { if (CBZ.vitals.cuffable(p)) return true; } catch (e) {}
    }
    return false;
  }
  CBZ.cityIsKnockedOut = isKnockedOut;

  // bodies carry a real haul — cash plus whatever they were holding. The big one:
  // a downed/dead ped's CARRIED VALUABLES (their watch/ring/chain — assigned by who they
  // are in makePed) drop into their loot table, so knocking out OR killing the right rich
  // person and looting them pays the exact same haul (and never double-pays if killed later).
  function rollBodyLoot(ped) {
    if (!ped) return null;
    if (ped._koLooted) {
      ped.deadLoot = { cash: 0, items: [], looted: true };
      return ped.deadLoot;
    }
    if (ped.deadLoot) return ped.deadLoot;
    const econ = CBZ.cityEcon;
    const isCop = ped.kind === "cop" || !!ped.isCop;
    let cash = (ped.cash || 0) + (econ ? econ.rollCash(isCop ? 0.45 : ped.wealth) : 20) + (ped.gang ? 60 + ((rng() * 240) | 0) : 0);
    const items = [];
    if (ped.loot) items.push(ped.loot);
    // fold in everything they were carrying — these are the jackpots.
    if (ped.valuables && ped.valuables.length) for (const v of ped.valuables) if (v) items.push(v);
    if (econ) {
      if (isCop) {
        // Recover rounds from the physical gun, not another roll on the body.
        if (rng() < 0.35) items.push(rng() < 0.5 ? "Phone" : "Wallet");
      } else {
        if (rng() < 0.6) items.push(econ.randomLoot(ped.wealth > 0.6 || ped.gang));
        if (ped.gang) items.push(rng() < 0.5 ? "Coke" : "Weed");
        if (rng() < 0.3) items.push(["Phone", "Wallet", "Cash Stack", "Sunglasses"][(rng() * 4) | 0]);
      }
    }
    ped.deadLoot = { cash: Math.round(cash), items, looted: false };
    return ped.deadLoot;
  }
  function rollDeadLoot(ped) {
    const dl = rollBodyLoot(ped);
    if (dl && !dl.looted) _corpseAdd(ped);   // the ONE place a body becomes auto-lootable
  }

  // loot a dead OR knocked-out body (interact.js [I] Loot or walk-over corpse): take the whole haul
  CBZ.cityLootCorpse = function (ped) {
    const down = isKnockedOut(ped);
    if (!ped || (!ped.dead && !down)) return null;
    if (!ped.deadLoot) rollBodyLoot(ped);
    if (!ped.deadLoot || ped.deadLoot.looted) return null;
    const dl = ped.deadLoot; dl.looted = true;
    ped._koLooted = true;
    ped.robbed = true;
    ped.cash = 0;
    ped.loot = null;
    if (ped.valuables) ped.valuables.length = 0;
    _corpseDrop(ped);         // auto-loot re-asks for the nearest body in the same
                              // frame until it runs dry; drop it here and that loop
                              // shrinks its own search instead of re-walking the crowd
    const econ = CBZ.cityEcon;
    if (dl.cash > 0 && CBZ.city) CBZ.city.addCash(dl.cash);
    // E4 CIRCULATION: same debit as a live robbery (see cityRobPed) — a
    // looted body's cash leaves its district+class cohort wallet too.
    if (dl.cash > 0 && CBZ.npcEcon && CBZ.npcEcon.debit && econ && econ.districtAt && ped.pos) {
      CBZ.npcEcon.debit(econ.districtAt(ped.pos.x, ped.pos.z), CBZ.npcEcon.classFor(ped.wealth), dl.cash);
    }
    const got = [];
    for (const it of dl.items) { if (it && econ) { econ.add(it, 1); got.push(it); } }
    // Disarm a knocked-out armed person when looting them: drop their weapon right beside them
    if (!ped.dead && ped.armed && ped.weapon) {
      const weap = ped.weapon;
      dropWeapon(ped.pos.x, ped.pos.z, weap, ped.ammo, { y: ped.pos.y, body: ped });
      ped.armed = false; ped.weapon = null; ped.ammo = 0;
      if (CBZ.syncActorWeapon) { try { CBZ.syncActorWeapon(ped); } catch (e) {} }
      got.push(weap);
    }
    // Expose worn armor kit on a knocked-out armored cop/SWAT so armor.js wrap can strip it too
    if (!ped.dead && ped._armorKit && ped._armorKit.length && !ped._armorLoot && !ped._armorTaken) {
      ped._armorLoot = ped._armorKit.slice();
    }
    // Lift any carried keys/keycards off the body
    if (ped._keys && ped._keys.length && CBZ.cityKeys && CBZ.cityKeys.lift) {
      try { CBZ.cityKeys.lift(ped, ped.dead ? "corpse" : "gunpoint"); } catch (e) {}
    }
    if (CBZ.sfx) CBZ.sfx("loot");
    CBZ.city && CBZ.city.note((ped.dead ? "Looted body: $" : "Looted: $") + dl.cash + (got.length ? " + " + got.join(", ") : ""), 2);
    if (ped._gunDrop) CBZ.citySalvage?.tryPickup(ped._gunDrop);
    return dl;
  };
  CBZ.cityLootBody = CBZ.cityLootCorpse;
  // Nearest LOOTABLE body. The auto-loot scanner (interact.js) asks every frame
  // and re-asks once per body in a pile, so this used to be the single most
  // re-walked list in the game. PED_SCAN_GRID answers it from the corpse list —
  // bounded by how many bodies are lying around, not by how many people are
  // alive — with the ORIGINAL predicate re-run per candidate so a looted/culled
  // body is skipped exactly as before. The _gi tie-break reproduces the linear
  // scan's first-in-roster-wins on an exact distance tie (two bodies dropped on
  // the same spot).
  CBZ.cityNearestCorpse = function (x, z, maxd, yours) {
    let best = null, bd = (maxd || 3) * (maxd || 3);
    const check = function (list) {
      if (!list) return;
      for (let i = 0; i < list.length; i++) {
        const p = list[i];
        if (!p || !p.dead || !p.deadLoot || p.deadLoot.looted || p.culled || (yours && !p._byYou)) continue;
        const dd = (p.pos.x - x) * (p.pos.x - x) + (p.pos.z - z) * (p.pos.z - z);
        if (dd < bd || (dd === bd && best && (p._gi | 0) < (best._gi | 0))) { bd = dd; best = p; }
      }
    };
    if (CBZ.CONFIG && CBZ.CONFIG.PED_SCAN_GRID) {
      _audit.listRoutedCalls++;
      check(_corpseList);
      check(CBZ.cityMedics);
      return best;
    }
    _audit.linearFallbackCalls++;
    check(CBZ.cityPeds);
    check(CBZ.cityMedics);
    return best;
  };

  // ---- dropped weapons ----
  function dropWeapon(x, z, weapon, ammo, opts) {
    if (g.mode === "city" && CBZ.citySalvage && CBZ.net?.noSim()) return null;
    opts = opts || {};
    const y = (typeof opts.y === "number" && isFinite(opts.y)) ? opts.y
      : (CBZ.floorAt ? CBZ.floorAt(x, z) : 0);
    let mesh = null;
    if (pedArena()) {
      // Inventory V2 swaps this compatibility proxy for the authored weapon
      // model before presentation. Keep even the fallback neutral: a dropped
      // gun must never become a glowing green pickup marker for one frame.
      // THE REAL WEAPON from the first frame (city/itemassets.js's gun
      // builder, seated on its own lowest point), never a 70 cm black bar
      // floating 25 cm off the floor; the box stays only as the no-registry
      // degrade.
      if (CBZ.itemAssetPickup) {
        try {
          const wid = CBZ.cityGunIdOf?.(weapon) || CBZ.weaponIdFromName?.(weapon) || weapon || "Pistol";
          mesh = CBZ.itemAssetPickup(wid, { gun: wid }, { kind: "gun" });
        } catch (e) { mesh = null; }
        if (mesh) mesh.position.set(x, y + 0.004, z);
      }
      if (!mesh) {
        mesh = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.16, 0.22), CBZ.mat(0x1c1f24));
        mesh.position.set(x, y + 0.08, z);
      }
      mesh.userData.transient = true;
      pedArena().root.add(mesh);
    }
    const drop = {
      x, y, z, weapon: weapon || "Pistol", ammo: CBZ.citySalvage?.rounds(weapon || "Pistol", ammo) ?? (ammo ?? 24),
      t: 0, mesh, body: opts.body || null,
    };
    if (drop.body) drop.body._gunDrop = drop;
    CBZ.cityDrops.push(drop);
    return drop;
  }
  CBZ.cityDropWeapon = dropWeapon;

  function removeDrop(i) {
    const d = CBZ.cityDrops[i];
    if (d) { d._claimedBy = null; CBZ.citySalvage?.removed(d); }
    if (d && d._weaponBody && CBZ.weaponPhysics && CBZ.weaponPhysics.release) {
      CBZ.weaponPhysics.release(d._weaponBody);
    }
    if (d && d.mesh && d.mesh.parent) { d.mesh.parent.remove(d.mesh); if (d.mesh.geometry && !d.mesh.geometry._shared) d.mesh.geometry.dispose(); if (d.mesh.material && !d.mesh.material._shared) d.mesh.material.dispose(); }
    CBZ.cityDrops.splice(i, 1);
  }
  CBZ.cityRemoveDrop = function (d) {
    const i = CBZ.cityDrops.indexOf(d);
    if (i < 0) return false;
    removeDrop(i);
    return true;
  };

  // ---- damage helpers used by the NPC brain (NPC vs NPC / NPC vs cop / NPC vs player) ----
  function lawfulSecurityAct(att, tgt) {
    if (!att || (att.kind !== "security" && !att._airMarshal) || !tgt) return false;
    if (att.mem === tgt && att.alarmed > 0) return true;
    return tgt.netHurt ? CBZ.netWanted?.(tgt.netId) > 0 : tgt.isPlayer ? (g.wanted | 0) >= 1 : (tgt.npcWanted | 0) >= 1;
  }

  /* SHOTS FIRED IS THE CRIME, not only a round that lands. An NPC used to
     become a police matter only when he HIT somebody (hurtActor's offense),
     so a gangster emptying a pistol at you and missing was invisible to the
     cop across the street. Every unlawful round now books him (police.js
     chooseTarget: a man shooting AT YOU outranks everything else on the
     street, and an officer who heard the shots knows who fired). A gang war
     is a crime on both sides: cops go in on whoever is shooting. */
  function shotsFired(att, tgt) {
    att._firedT = CBZ.now; att._firedAt = tgt;
    if (att.kind === "cop" || att.isCop || lawfulSecurityAct(att, tgt)) return;
    // your own people answering someone who is on YOU (or on them) is defence
    const PAc = CBZ.city && CBZ.city.playerActor;
    if ((att.companion || att.recruited) && tgt.rage && (tgt.rage === PAc || tgt.rage === att)) return;
    if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(att, tgt.isPlayer ? 14 : 10, "shots-fired");
  }
  const _hurtWP = { x: 0, y: 0, z: 0 }, _hurtWO = { fromX: 0, fromZ: 0, melee: undefined };
  // a man swinging a blade (nobody on the street carries one yet; the field
  // is read so the day one does, his swing cuts instead of punching)
  const _plHit = { kind: "", zone: null, point: null, power: 0.6, blocked: false, heavy: false, cal: 0.9 };
  function npcBlade(a) { return !!(a && (a.blade || (!a.armed && /knife|machete|shiv|blade/i.test(a.weapon || "")))); }
  // `res` is the landed strike when this is a fist (CBZ.verbs.strike): the
  // verbs play the reaction on the body, and this may overrule it
  // (res.reaction = "dead" | "knockdown" | "none")
  /* STRUCK: what a man does the moment a blow lands on him, whoever threw it
     (an NPC here, the player in city/combat.js landCity). ONE answer: he is
     alarmed and afraid, off his seat, his set rallies (sizeup.js), the
     outclassed fold (hands up / run), and a man who dares and has the nerve
     fights back. Everyone else is left to the shared brain's threatened
     branch next think (alarmed > 0: flee / cower / report / intervene).
     A man on the floor is out of the fight. */
  function struck(att, tgt, down, gun) {
    if (!tgt || tgt.dead || !att) return;
    // A STRAY ROUND OF HIS OWN SIDE IS AN ACCIDENT, not an attack (city/ownhouse.js)
    if (CBZ.ownStray && CBZ.ownStray(att, tgt)) { CBZ.ownSorry(att, tgt); if (down) tgt.rage = null; else tgt.fear = Math.min(10, (tgt.fear || 0) + 1); return; }
    // WHO YOU STARTED ON: your dog (city/dogbrain.js) and anyone else on
    // your side reads this stamp to join in
    if (att.isPlayer || att === CBZ.player || (CBZ.city && att === CBZ.city.playerActor)) {
      tgt._pHitT = CBZ.now;
      // ONE OF YOUR OWN: he does not take you for his enemy (city/ownblow.js has him)
      if (CBZ.ownBlow && CBZ.ownBlow(tgt, { down: down, gun: gun })) return;
    }
    if (tgt.armoredGuard && tgt.inCar?.armoredTruck) CBZ.cityArmored.attacked(tgt.inCar, att);
    if (tgt._propLie || tgt._propBed) {
      if (!down && CBZ.propWake) { try { CBZ.propWake(tgt); } catch (e) {} }
    } else if (tgt.char && tgt.char.sitting) leaveSit(tgt);   // a struck desk worker is off the seat NOW (C3 interrupt)
    if (down) { tgt.rage = null; return; }
    if (CBZ.cityBrain && CBZ.cityBrain.blow) CBZ.cityBrain.blow(att, tgt);      // (two people are at it here: the street gathers round, brain_city.js)
    tgt.alarmed = Math.max(tgt.alarmed || 0, 6); tgt.fear = Math.min(10, (tgt.fear || 0) + 2);
    tgt.mem = att;                                     // who did it: the threat the brain reads
    const dare = CBZ.citySizeUpHit ? CBZ.citySizeUpHit(tgt, att) : true;
    if (!tgt.rage && dare && !tgt.restraint && !colleagues(tgt, att) && !(CBZ.ownHouse && CBZ.ownHouse(tgt, att) === "house") && (tgt.aggr || 0) >= (A0().bold || 0.5)) { tgt.rage = att; tgt.state = "fight"; }   // fight back — never with wrists tied (restrain.js owns him)
    // what he says (the body above is already decided), and the street that saw it
    const V = CBZ.voice;
    if (V) {
      V.react(tgt, "hit", { by: att, how: tgt.rage === att ? "fight" : tgt.vip ? "call" : "backOff", topic: tgt.rage === att ? "hitBack" : tgt.vip ? "security" : "hit" });
      V.witness(tgt.pos.x, tgt.pos.z, "seeHit", { by: att, victim: tgt }, 16);
    }
  }
  CBZ.cityStruck = struck;
  function hurtActor(att, tgt, dmg, melee, res, origin, impact) {
    if (!tgt || tgt.dead) return;
    if (res && res.shield) { if (!tgt.isPlayer) struck(att, tgt, false); return; }                                  // (it went on his shield)
    if (!melee && !tgt.isPlayer && tgt.kind !== "cop" && CBZ.riotShield) { const k = CBZ.riotShield.against(tgt, att.pos.x, att.pos.z, "shot", att, { origin, impact }); if (!(k > 0)) { struck(att, tgt, false); return; } dmg *= k; }
    // AN ANIMAL (a dog that bit him, a stray, a deer): the blow lands through
    // the hunting funnel, which routes a dog to city/dogs.js. Never vitals,
    // never the human death chain.
    if (tgt.animal) {
      if (CBZ.cityWildlifeHit) { try { CBZ.cityWildlifeHit(tgt, { head: false, point: null }, { damage: dmg, by: att }); } catch (e) {} }
      return;
    }
    const fx = att.pos.x, fz = att.pos.z;
    if (tgt.isPlayer) {
      // a REMOTE player (multiplayer): the wound travels over the wire and is
      // applied by the victim's own client; the knockdown below is LOCAL-player only.
      if (tgt.netHurt) {
        tgt.netHurt(dmg, fx, fz, att.kind === "cop" ? "gunned down" : "killed in the street",
          !melee && origin ? {by:att,origin,at:impact,wkey:att.weapon} : {by:att});
        if (!lawfulSecurityAct(att, tgt) && CBZ.cityNpcOffense) CBZ.cityNpcOffense(att, melee ? 22 : 40, melee ? "assault" : "shots-fired");
        return;
      }
      // pass the ATTACKER ACTOR (not just its name) so city/death.js can SPECTATE
      // your killer after WASTED; cityHurtPlayer derives the display name from it.
      // WHAT hit you rides along (city/death.js hands it to systems/vitals.js):
      // a fist dazes and can knock you out, a blade or a round opens a bleed.
      // Whether the blow put you on the floor is vitals' call, not a dice roll.
      _plHit.kind = melee ? (npcBlade(att) ? "blade" : "fist") : "bullet";
      _plHit.origin = origin; _plHit.impact = impact;
      _plHit.zone = melee && res ? res.zone : null;
      _plHit.point = melee && res && res.point ? res.point : null;
      _plHit.power = melee && res ? res.power : 0.6;
      _plHit.blocked = !!(res && res.blocked);
      _plHit.heavy = !!(res && res.heavy);
      _plHit.cal = melee ? 0 : att.swat ? 1.1 : 0.9;
      _plHit.wkey = !melee && /shotgun/i.test(att.weapon || "") ? "shotgun" : ""; _plHit.dist = Math.hypot(tgt.pos.x - fx, tgt.pos.z - fz);
      if (CBZ.cityHurtPlayer) CBZ.cityHurtPlayer(dmg, fx, fz, att.kind === "cop" ? "gunned down" : att.pirateCrew ? (melee ? "killed by pirates" : "shot by pirates") : att._stormer ? (melee ? "beaten to death by the crowd" : "shot by the crowd") : (melee ? "beaten in the street" : "killed in the street"), false, att, false, _plHit);
      if (melee && res && (CBZ.player.dead || (CBZ.vitals && CBZ.vitals.cuffable(CBZ.player)))) res.reaction = "none";
      if (CBZ.ownStray && CBZ.ownStray(att, tgt)) CBZ.ownSorry(att, tgt);
      else if (!lawfulSecurityAct(att, tgt) && CBZ.cityNpcOffense) CBZ.cityNpcOffense(att, melee ? 22 : 40, melee ? "assault" : "shots-fired");
      return;
    }
    if (tgt.armyUnit && CBZ.army?.shot) {
      CBZ.army.shot(tgt, dmg, { head: false, point: impact }, { key: att.weapon || "melee" });
      return;
    }
    if (tgt.kind === "cop") {
      if (melee && CBZ.vitals) {
        // a fist on an officer is a daze, the same as on anybody (vitals):
        // it can put him out, it never runs his number to zero
        if (CBZ.cityHurtCop) CBZ.cityHurtCop(tgt, Math.max(0, Math.min(dmg, (tgt.hp || 0) - 1)), { fromX: fx, fromZ: fz, attacker: att, byPlayer: false });
        const r = CBZ.vitals.blunt(tgt, { zone: (res && res.zone) || "head", power: res && res.power != null ? res.power : 0.6, weapon: "fist",
          by: att, dirX: tgt.pos.x - fx, dirZ: tgt.pos.z - fz, fromX: fx, fromZ: fz });
        if (res) res.reaction = tgt.dead ? "dead" : r === "ko" ? "none" : r === "knockdown" && !res.blocked ? "knockdown" : res.reaction;
      } else if (CBZ.cityHurtCop) CBZ.cityHurtCop(tgt, dmg, { fromX: fx, fromZ: fz, shot: !melee, point: melee ? null : shotPoint(tgt), cal: att.swat ? 1.1 : 0.9, attacker: att, byPlayer: false });
      if (res && tgt.dead) res.reaction = "dead";
      if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(att, melee ? 60 : 110, "attacked-officer");
      return;
    }
    // ped vs ped. WHAT THE BLOW DID TO HIS BODY is systems/vitals.js's: a
    // fist dazes and knocks out (never kills a man on his feet), a blade or a
    // round opens a bleed, and a hole that runs his hp out puts him on the
    // floor bleeding hard instead of killing him, unless it found the head,
    // the heart or a body already riddled. hp stays the brain's number.
    const V = CBZ.vitals;
    const blade = melee && npcBlade(att);
    const lethal = (tgt.hp || 0) - dmg <= 0;
    tgt.hp = V ? Math.max(1, tgt.hp - dmg) : tgt.hp - dmg;
    // the body CARRIES a ROUND (wounds.js): entry wound + blood soak. A punch
    // leaves no decal (wounds.js stamps nothing for blunt); a blade's cut is
    // made where it went in, by the blow itself (systems/verbs_strike.js).
    if (!melee || blade) {
      if (blade && res && res.point) { _hurtWP.x = res.point.x; _hurtWP.y = res.point.y; _hurtWP.z = res.point.z; }
      else { _hurtWP.x = tgt.pos.x; _hurtWP.y = (tgt.pos.y || 0) + 1.05 + rng() * 0.55; _hurtWP.z = tgt.pos.z; }
      if (CBZ.bodyWound && !(blade && res)) { _hurtWO.fromX = fx; _hurtWO.fromZ = fz; _hurtWO.melee = blade ? "blade" : undefined; CBZ.bodyWound(tgt, _hurtWP, _hurtWO); }
    }
    let out = null;
    if (V) {
      if (melee && !blade) {
        out = V.blunt(tgt, { zone: (res && res.zone) || "head", power: res && res.power != null ? res.power : 0.6, weapon: "fist",
          heavy: !!(res && res.heavy), by: att, dirX: tgt.pos.x - fx, dirZ: tgt.pos.z - fz, fromX: fx, fromZ: fz });
      } else {
        out = V.wound(tgt, { kind: blade ? "stab" : "bullet", zone: blade && res ? res.zone : "", point: _hurtWP, by: att,
          critical: lethal, cal: att.swat ? 1.1 : 0.9, fromX: fx, fromZ: fz }).outcome;
      }
    }
    struck(att, tgt, tgt.dead || out === "ko" || out === "down" || (V && V.cuffable(tgt)));
    if (!melee && tgt.hp > 0 && out !== "down") survivedShot(tgt, fx, fz);
    if (!V && tgt.hp <= 0) {
      CBZ.cityKillPed(tgt, { fromX: fx, fromZ: fz, attacker: att, byPlayer: false, force: melee ? 6 : 5, fling: melee ? 3 : 4 }, melee ? (blade ? "stabbed" : "beaten") : "shot");
    }
    if (tgt.dead) { if (res) res.reaction = "dead"; }
    else if (out === "ko" || out === "down") { if (res) res.reaction = "none"; }            // vitals laid him down in his own rig
    else if (res) {
      if (!res.blocked && (out === "knockdown" || (!V && rng() < 0.3))) res.reaction = "knockdown";
    } else if (melee || !streetShot(tgt, fx, fz, _hurtWP, 0.9)) { if (CBZ.body) CBZ.body.hit(tgt, { fromX: fx, fromZ: fz, force: 3 }); }
    if (!lawfulSecurityAct(att, tgt) && !(CBZ.ownStray && CBZ.ownStray(att, tgt)) && CBZ.cityNpcOffense) CBZ.cityNpcOffense(att, melee ? 18 : 36, "assault");
  }
  /* A HIT FROM THE WORLD'S BUS (CBZ.hurtWorldActor on the islands: a blast,
     a car, a falling wall, a hand of yours from the island's verbs). Gang
     City sends its blasts straight to cityKillPed; on the islands a blow
     that does not finish him is a blow: he loses the hp, the hit lands on his
     rig, and a man you hit knows who did it (struck) and is an assault for
     the witnesses (cityKillPed reports a killing itself). */
  CBZ.cityHurtPed = function (ped, dmg, imp) {
    if (!ped || ped.dead || !(dmg > 0)) return;
    imp = imp || {};
    if (!imp.sheet && CBZ.riotShield) { const k = CBZ.riotShield.against(ped, imp.fromX, imp.fromZ, imp.shot ? "shot" : imp.cause, imp.attacker || imp.by, imp); if (!(k > 0)) return; dmg *= k; }
    const P = CBZ.player, PA = CBZ.city && CBZ.city.playerActor;
    const byP = !!(imp.byPlayer || imp.by === P || (imp.by && imp.by.isPlayer) || imp.attacker === P || (PA && imp.attacker === PA));
    const att = byP ? PA : (imp.attacker && imp.attacker.pos ? imp.attacker : null);
    const fx = imp.fromX != null ? imp.fromX : (att ? att.pos.x : ped.pos.x);
    const fz = imp.fromZ != null ? imp.fromZ : (att ? att.pos.z : ped.pos.z);
    if ((ped.hp || 0) - dmg <= 0) {
      CBZ.cityKillPed(ped, { fromX: fx, fromZ: fz, dir: imp.dir, force: imp.force, fling: imp.fling, attacker: att, byPlayer: byP }, imp.cause || "killed");
      return;
    }
    ped.hp -= dmg;
    if (CBZ.body && CBZ.body.hit && (fx !== ped.pos.x || fz !== ped.pos.z)) CBZ.body.hit(ped, { fromX: fx, fromZ: fz, dir: imp.dir, force: imp.force || 3 });
    const shot = !!(imp.shot || imp.cause === "shot");
    if (att) struck(att, ped, false, shot);
    else { ped.alarmed = Math.max(ped.alarmed || 0, 4); ped.fear = Math.min(10, (ped.fear || 0) + 2); }
    if (shot && !(att && !(CBZ.ownHouse && CBZ.ownHouse(ped, att) === "house") && shotBack(ped, att))) survivedShot(ped, fx, fz);
    if (byP && CBZ.cityCrime) CBZ.cityCrime(50, { x: ped.pos.x, z: ped.pos.z, type: "assault" });
  };
  /* A STREET ROUND INTO A LIVING MAN (NPC or cop fire): CBZ.verbs.shot, the
     same answer on his rig as a player's round. False = no rig (a far,
     instanced body): the caller keeps the old impulse. Shared by police.js. */
  const _streetShot = { point: null, dir: null, fromX: 0, fromZ: 0, cal: 0.9, share: 1, head: false };
  function streetShot(tgt, fx, fz, point, cal) {
    const V = CBZ.verbs;
    if (!V || !V.shot || !tgt || tgt.dead) return false;
    _streetShot.point = point || null; _streetShot.fromX = fx; _streetShot.fromZ = fz; _streetShot.cal = cal || 0.9;
    return V.shot(tgt, _streetShot);
  }
  CBZ.cityStreetShot = streetShot;
  // where a street round lands on a man: chest to head height on his centre
  // line (the shooters here roll a hit, they do not trace a ray)
  const _shotPt = { x: 0, y: 0, z: 0 };
  function shotPoint(t) {
    _shotPt.x = t.pos.x; _shotPt.y = (t.pos.y || 0) + 1.0 + rng() * 0.6; _shotPt.z = t.pos.z;
    return _shotPt;
  }

  /* IS ONE OF MINE STANDING IN THIS LANE? (page, 2026-12-22: gunmen at the
     Mansion gate, and three officers put down by each other.) The question the
     soldiers of the battle sim ask on every trigger pull (src/battle/fire.js
     mateInLane: the whole line out to the mark, in a cone as wide as a man's
     shoulders and the round's spread), asked here by the people who have mates:
     the state's own (police, guards, soldiers, and the President and his guests
     are theirs too) and the members of one gang. Somebody firing in a panic asks
     nobody. A man of the state who is after somebody who is not shooting (an
     order, city/orders.js) waits for a passer-by as well: six people along a
     street, and every round of an ordered killing found one of them. When there
     is a gun going off at the other end he does not have that time. 0 = clear, else the side he is on (+1 right, -1 left): the gun stays
     up, silent, and the man steps off the line to the other side (move()). */
  function stateMan(p) {
    return !!(p && !p._presStorm && !p._coup && !p._turned && !p.rampage &&
      (p.kind === "cop" || p._protUnit || p._protRole || p._protOff || p._motorcade || p.organization === "state" || p.organization === "military" || /^(secret service|federal agent)/i.test(p.job || "")));
  }
  CBZ.cityStateMan = stateMan;
  /* NOBODY OF THE STATE FIRES AT ANOTHER. (Page, storm5: an officer in the street
     and a Secret Service man at a door shot at each other for half a minute. To
     the police he was a man with heat on him, like any other; to him the officer
     was somebody who had hit him.) Whoever has gone over is not one of them any
     more (stateMan), an order is an order, and one who is after the President
     himself is nobody's colleague. */
  function colleagues(a, b) {
    if (a._navalSide && b._navalSide) return a._navalSide === b._navalSide;
    return stateMan(a) && stateMan(b) && !a._order && !b._order && !(b.rage && (b.rage.isPlayer || b.rage === CBZ.player || (CBZ.city && b.rage === CBZ.city.playerActor)));
  }
  function sameSide(a, b) {
    if (a._navalSide && b._navalSide) return a._navalSide === b._navalSide;
    if (a.gang || b.gang) return !!a.gang && a.gang === b.gang;
    if (a.faction && a.faction === b.faction) return true;
    return stateMan(a) && (stateMan(b) || !!b._presGuest);
  }
  // his mark is on the floor: the nearest of that side who is up and in the fight (an officer always is)
  function nextMark(ped, down) {
    const cop = down.kind === "cop", L = cop ? CBZ.cityCops : CBZ.cityPeds; let best = null, bd = 34 * 34;
    for (let i = 0; L && i < L.length; i++) {
      const o = L[i]; if (!o || o === down || o === ped || o.dead || o.ko > 0 || o.inCar || !o.pos || !(cop || (o.armed && o.rage && sameSide(down, o)))) continue;
      const dx = o.pos.x - ped.pos.x, dz = o.pos.z - ped.pos.z, dd = dx * dx + dz * dz; if (dd < bd) { bd = dd; best = o; }
    }
    return best;
  }
  /* NO GUN FOR A FIST. An officer hit by somebody in a crowd answers in the same
     frame, with what is in his hand (struck(), then this tick), before his own
     post has had a word in it: one shove at the gate, one man shot dead. The
     state's people keep their fingers off the trigger for a member of a crowd
     who carries nothing, unless they were ordered to (city/orders.js), or he is
     inside the house, or they are being beaten to death: they have their hands
     for him. */
  function handsForHim(att, tgt) { return !!(tgt._mob && !tgt.armed && !tgt._stormIn && !att._order && att._mayShoot !== tgt && stateMan(att) && !(tgt._stormer && att.hp < (att.maxHp || 100) * 0.4)); }
  function mateInLane(att, tgt, d) {
    const st = stateMan(att);
    if (!(d > 1.4) || !(st || att.gang || att.faction)) return 0;
    const ax = att.pos.x, az = att.pos.z, nx = (tgt.pos.x - ax) / d, nz = (tgt.pos.z - az) / d;
    const reach = Math.min(d + 3.2, 90), ey = (att.pos.y || 0) + 1.4, sl = ((tgt.pos.y || 0) + 1.3 - ey) / d;
    let worst = 0, off = 9;
    const look = function (o, op, stranger) {
      const ox = op.x - ax, oz = op.z - az, al = ox * nx + oz * nz;
      if (al < 0.8 || al > reach) return;
      const s = ox * nz - oz * nx, w = s < 0 ? -s : s;
      if (w >= (stranger ? 0.4 + al * 0.03 : 0.62 + al * 0.012) || w >= off) return;      // (a stranger: exactly where a stray round of his could go, crossfire below)
      const h = ey + sl * al - (op.y || 0);                 // does the line pass through him, or over him / under him
      if (h < -0.1 || h > 2.0) return;
      off = w; worst = s >= 0 ? 1 : -1;
    };
    const L = (CBZ.cityPedsNear && CBZ.cityPedsNear()) || CBZ.cityPeds || [];
    const waits = st && att._mayShoot !== tgt && !(tgt.isPlayer ? CBZ.cityHasGun && CBZ.cityHasGun() : tgt.armed && (tgt.rage || tgt.rampage || tgt.state === "fight"));
    for (let i = 0; i < L.length; i++) { const o = L[i]; if (o && o !== att && o !== tgt && !o.dead && !o.inCar && o.pos && !(o.ko > 0) && (sameSide(att, o) || (waits && !o.rampage && o.rage !== att))) look(o, o.pos, !sameSide(att, o)); }
    const K = CBZ.cityCops;
    if (st && K) for (let i = 0; i < K.length; i++) { const o = K[i]; if (o && o !== att && o !== tgt && !o.dead && !o.inCar && o.pos && !(o.ko > 0)) look(o, o.pos); }
    const P = CBZ.player;
    if (st && !tgt.isPlayer && P && P.pos && !P.dead && !P.driving && CBZ.isSittingPresident && CBZ.isSittingPresident()) look(P, P.pos);
    return worst;
  }

  CBZ.cityInLane = mateInLane;                  // (the one question, for whoever else holds a trigger: city/orders.js)

  // ---- CROSSFIRE: a fired round that doesn't cleanly hit its mark can catch an
  //      innocent BYSTANDER near the line of fire. Real GTA chaos: get caught in a
  //      shootout and you bleed. Cheap + bounded: only runs when a shot is actually
  //      fired, scans an n-capped slice of nearby peds, takes the FIRST one close to
  //      the shot path (perp distance small, roughly between shooter + target), and
  //      hits them at a low per-shot chance. A downed bystander → panic + witnesses,
  //      and the shooter racks NPC heat (hurtActor's ped-vs-ped path already does the
  //      offense bookkeeping). The actual target is excluded. ----
  function crossfire(att, tgt, missed) {
    // missed shots are the usual culprit; a hit can still over-penetrate (rare).
    const chance = missed ? 0.16 : 0.05;
    if (rng() >= chance) return;
    const ax = att.pos.x, az = att.pos.z;
    let dx = tgt.pos.x - ax, dz = tgt.pos.z - az;
    const len = Math.hypot(dx, dz) || 1;
    dx /= len; dz /= len;                                   // unit shot direction
    const peds = CBZ.cityPeds, wide = stateMan(att) ? 0.03 : 0.06;
    let scanned = 0;
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (p === att || p === tgt || p.dead || p._parked || p.isPlayer || p.inCar) continue;
      const rx = p.pos.x - ax, rz = p.pos.z - az;
      const along = rx * dx + rz * dz;                      // distance projected onto the shot line
      if (along < 1.5 || along > len + 3) continue;          // behind shooter / well past target
      // cheap pre-cull by gross distance before the perp math (keeps the scan tight)
      if (Math.abs(rx) > 30 || Math.abs(rz) > 30) continue;
      if (Math.abs((p.pos.y || 0) - (att.pos.y || 0) - ((tgt.pos.y || 0) - (att.pos.y || 0)) * along / len) > 1.4) continue;   // (on another floor)
      const perp = Math.abs(rx * dz - rz * dx);              // signed perp distance to the line
      // how wide of the line a round goes is an ANGLE: a flat 1.6 m let a man
      // at arm's length beside the muzzle be hit by it. (Three degrees from a
      // hand that never learned; half that from one that did)
      if (perp > Math.min(1.6, 0.35 + along * wide)) continue;   // not in the path of the round
      // n-cap: only consider a handful of candidates near the line, then stop.
      if (++scanned > 6) break;
      // struck a bystander — they take a real round.
      hurtActor(att, p, 12 + rng() * 12, false);
      if (CBZ.tracer) {
        const f = { x: ax, y: (att.pos.y || 0) + 1.4, z: az }, t2 = { x: p.pos.x, y: (p.pos.y || 0) + 1.3, z: p.pos.z };
        CBZ.tracer(f, t2, { muzzleScale: 0.0, hit: true, shooter: att, weapon: att.weapon, targetActor: p, brass: false });
      }
      // a stray hit on an innocent terrifies the block (panic → witnesses scatter +
      // remember the shooter). hurtActor already racked the shooter's NPC heat via
      // its ped-vs-ped assault/murder offense, so cops respond. One victim per shot.
      if (CBZ.cityPanic) CBZ.cityPanic(p.pos.x, p.pos.z, 1.1, att);
      return;
    }
  }

  // ---- NPC fire profiles: WHAT a shooter holds decides how hard a round lands
  //      and how fast the next one comes. ONE default keeps every existing gun
  //      exactly as it was; the AK-47 alone gets 7.62 physics — a touch more
  //      damage than the SMG-tier default on a slower cycle. WHY: the status
  //      rifle has to BE the threat it looks like, so duelling its carrier for
  //      the drop is a genuine risk for a genuine prize, not a free upgrade. ----
  const NPC_GUN = {
    "AK-47": { dmg: 19, dspr: 10, cd: 0.75, cspr: 0.5 },
  };
  const NPC_GUN_DEF = { dmg: 14, dspr: 10, cd: 0.55, cspr: 0.5 };

  // COMPETENCE, not a constant (systems/combat_iq.js). WHAT this person is and
  // WHAT they hold decides reaction time, aim settle, burst rhythm, accuracy
  // and the per-hit damage that holds their DPS on the table's ladder. Absent
  // the module (or with NPC_COMBAT_IQ off) every line below falls back to the
  // exact old NPC_GUN roll, byte for byte.
  function iq() { return (CBZ.CONFIG.NPC_COMBAT_IQ !== false) ? CBZ.combatIQ : null; }
  // BLOCK LAW #5 — adoption is DECLARED, not sniffed (the predatorAudit lesson).
  // The buffered `else` makes it script-order-proof.
  (function () {
    const ids = ["peds:npc-attack", "peds:fight-band", "peds:rage-engage"];
    if (CBZ.combatIQ && CBZ.combatIQ.adopt) { for (let i = 0; i < ids.length; i++) CBZ.combatIQ.adopt(ids[i]); }
    else { CBZ._combatIQAdopted = (CBZ._combatIQAdopted || []).concat(ids); }
  })();

  /* THE SWING. The beat above says WHEN; the blow is a real strike on his rig
     (CBZ.verbs.strike, systems/verbs_strike.js) that lands on the frame his
     fist reaches the man it was thrown at, or whiffs if that man stepped out
     of it. The damage below is paid only by a blow that landed, scaled by
     where it landed; the reaction (head snap, fold, stagger, a knockdown in
     his own rig) is the verbs'. A body with no human rig here (a remote
     player) is resolved on the blow's beat, by reach. */
  const PED_COMBO = ["jab", "cross", "hook", "jab", "body", "cross", "upper", "cross"];
  function npcSwing(att, tgt, dmg) {
    const V = CBZ.verbs;
    if (!V || !V.strike) return;
    const i = att._pk = ((att._pk | 0) + 1) % PED_COMBO.length;
    const rigless = !!tgt.netHurt || (!tgt.isPlayer && !(tgt.char && tgt.char.parts));
    V.strike(att, tgt, {
      kind: PED_COMBO[i], maxLunge: 0.5,
      onLand: function (res) {
        const t = res.target;
        if (att.dead || !t || t.dead) { res.reaction = "none"; return; }
        punchSfx(att, t);
        // your guard is the city's parry/chip system (city/combat.js cityGuardHurt, asked by
        // cityHurtPlayer): it gets the whole blow and takes its own cut
        hurtActor(att, t, (t.isPlayer && res.blocked) ? dmg : dmg * res.dmgMul, true, res);
      },
      onBeat: rigless ? function () {
        if (att.dead || tgt.dead) return;
        const dx = tgt.pos.x - att.pos.x, dz = tgt.pos.z - att.pos.z;
        if (dx * dx + dz * dz > 2.2 * 2.2) return;         // he moved out of it
        punchSfx(att, tgt);
        hurtActor(att, tgt, dmg, true);
      } : null,
    });
  }
  // the street's damage for a blow the ped's fighter landed (one closure per
  // ped, made once): 16-24 a fist, scaled by where it landed
  function pedLandFor(att) {
    if (att._pedLand) return att._pedLand;
    att._pedLand = function (res) {
      const t = res.target;
      if (att.dead || !t || t.dead) { res.reaction = "none"; return; }
      punchSfx(att, t);
      const dmg = 11 + rng() * 6;
      hurtActor(att, t, (t.isPlayer && res.blocked) ? dmg * 0.35 : dmg * res.dmgMul, true, res);
    };
    return att._pedLand;
  }
  // Same law as the yard brawl (entities/ai.js): a punch thrown by someone
  // who is not you is world foley, so it goes through CBZ.worldSfx and
  // carries a distance. A street beef three blocks away used to land at
  // full volume in your ear. Player-thrown blows keep CBZ.sfx (city/
  // combat.js) because those genuinely happen where the listener is.
  function punchSfx(att, tgt) {
    if (tgt.isPlayer) { if (CBZ.sfxAt) CBZ.sfxAt("punch", att.pos.x, att.pos.z); }
    else if (CBZ.worldSfx) CBZ.worldSfx("punch", att.pos.x, att.pos.z, { y: att.pos.y });
  }
  CBZ.cityNpcAttack = npcAttack; // seated NPCs skip the ordinary walking brain
  function npcAttack(att, tgt, dt) {
    // hands zip-tied behind the back can neither pull a trigger nor throw a
    // punch — restrain.js's enum (ped.restraint) gates EVERY attack, whichever
    // brain (crew, rage, reprisal) routed here. The grappled state already
    // suppressed itself via attackCD; this covers cuffed/escorted/in_vehicle.
    if (att.attackCD > 0 || !tgt || tgt.dead || att.restraint) return;
    if (tgt.netKind === "player" && (tgt.loading || tgt.driving || CBZ.netRemoteActor?.(tgt.netId) !== tgt)) return;
    const own = !att._order && CBZ.ownHouse ? CBZ.ownHouse(att, tgt) : "";      // (city/ownhouse.js: nobody of one house shoots at his own)
    if (colleagues(att, tgt) || own === "house" || (own && att.armed)) { if (att.mem === tgt) att.mem = null; if (att.rage === tgt) { att.rage = null; if (att.state === "fight") att.state = "idle"; } att.attackCD = 0.5; return; }
    // your hands are up: whoever carries the state's gun keeps it on you, silent (city/wayout.js)
    if (tgt.isPlayer && !tgt.netHurt && CBZ.cityHandsUp && CBZ.cityHandsUp() && (stateMan(att) || att.kind === "security")) { if (att.armed && CBZ.actorAimAt) CBZ.actorAimAt(att, tgt); att.attackCD = 0.3; return; }
    // a gang does the same, and city/ladder.js has what comes after (another player in this town: they look at him for a while, and let him be)
    if (att.gang && tgt.isPlayer && !att._nightJob && !att._beats && !att._jumpIn) {
      const far = !!tgt.netHurt;
      if (far ? tgt.char && tgt.char.handsUp : CBZ.cityHandsUp && CBZ.cityHandsUp("gang")) {
        if (att.armed && CBZ.actorAimAt) CBZ.actorAimAt(att, tgt); att.attackCD = 0.3;
        if (far && (att._upN = (att._upN || 0) + 1) > 26) { att._upN = 0; if (att.rage === tgt) att.rage = null; if (att.mem === tgt) att.mem = null; att.state = "walk"; }
        return;
      }
      if (far) att._upN = 0;
    }
    // AN ORDINARY MAN'S PISTOL STAYS ON HIS BELT in a quarrel: fear or blood, or fists (city/brain_city.js fistsOnly)
    if (att.armed && !tgt.armoredTruck && CBZ.cityBrain && CBZ.cityBrain.fistsOnly && CBZ.cityBrain.fistsOnly(att, tgt) && !att.rage) { att.attackCD = 0.4; return; }
    const dx = att.pos.x - tgt.pos.x, dz = att.pos.z - tgt.pos.z;
    const dh = Math.hypot(dx, dz);                        // horizontal gap
    // A RIFLE'S RANGE IS THE RIFLE'S. The old flat 26 was the same for a
    // snub-nose and an AK; the profile's own band is what a carrier will
    // actually engage at, and move() holds the matching standoff.
    const IQ = iq();
    const prf = IQ && IQ.profile ? IQ.profile(att) : null;
    const gunReach = prf && prf.cls !== "none" ? prf.hi + 4 : 26;
    const isMeleeW = !!(att.weapon && CBZ.weaponById && (CBZ.weaponById(att.weapon) || {}).melee);
    if (att.armed && !isMeleeW && att.ammo > 0 && dh < gunReach && !handsForHim(att, tgt)) {
      // HOSTAGE DETERRENCE: non-sniper shooters hold fire when the player has
      // a live person grabbed, keeping their gun trained in a standoff. Snipers
      // are NOT deterred and still take the shot.
      if (CBZ.cityHostageDeters && CBZ.cityHostageDeters(att, tgt, { weapon: att.weapon })) {
        if (CBZ.actorAimAt) CBZ.actorAimAt(att, tgt);
        att.attackCD = 0.4 + rng() * 0.35;
        if (CBZ.cityHostageBark) CBZ.cityHostageBark(att, att.gang ? "gang" : (att.kind === "security" ? "security" : "civ"));
        return;
      }
      // aim first so the muzzle is oriented, then test a REAL line of fire from the
      // muzzle to the target in 3D (angle + elevation + walls all count).
      if (CBZ.actorAimAt) CBZ.actorAimAt(att, tgt);
      // the gun comes onto him before the trigger breaks (actorweapons.js)
      if (CBZ.actorOnMark && !CBZ.actorOnMark(att, tgt, dt)) { att.attackCD = 0.05; return; }
      const from = CBZ.actorMuzzle ? CBZ.actorMuzzle(att, tmp) : { x: att.pos.x, y: (att.pos.y || 0) + 1.4, z: att.pos.z };
      const ty = (tgt.pos.y || 0) + (tgt.isPlayer ? 1.5 : 1.3);
      // NO clear line (a wall / roof edge / parapet sits between the muzzle and the
      // target) → the bullet would hit COVER, not the target, so the NPC HOLDS FIRE
      // instead of magically tagging you through geometry. THIS is what makes a
      // rooftop or behind-cover position actually safe from a ground shooter —
      // replacing the old "roll a dice by flat distance" hit that ignored LOS,
      // elevation, and walls entirely.
      // The gate ray starts at the CHEST CENTRE, not the muzzle tip: the
      // movement collider guarantees the chest is outside every wall box,
      // while a muzzle pressed into a facade can start INSIDE (or past) the
      // wall — and a ray born inside a FrontSide box sees only culled back
      // faces, so the wall didn't exist and shots cleared straight through
      // buildings (the filmed shot-through-walls bug). The muzzle stays the
      // tracer/flash origin so the visuals still leave the gun barrel.
      if (CBZ.clearLineOfFire && !CBZ.clearLineOfFire(att.pos.x, (att.pos.y || 0) + 1.4, att.pos.z, tgt.pos.x, ty, tgt.pos.z)) {
        att.attackCD = 0.25 + rng() * 0.3;               // brief beat, then re-check for a clean angle
        return;
      }
      // a clear line through walls, and one of his own standing in it: not now
      const mate = mateInLane(att, tgt, dh);
      if (mate) { att._laneT = 0.55; att._laneS = -mate; att._muzzleDown = CBZ.now + 420; att.attackCD = 0.16 + rng() * 0.12; return; }
      // clear line — take the real shot (cadence + damage from the gun's profile).
      const prof = NPC_GUN[att.weapon] || NPC_GUN_DEF;
      const baseDmg = prof.dmg + rng() * prof.dspr;
      // THE FIRE GATE. combat_iq owns the reaction beat, the aim settle and the
      // burst rhythm, and hands back the cooldown THIS field already holds —
      // one timer, not two. It also hands back the per-hit damage scaled so
      // this shooter's DPS lands on its row of the ladder, which is the whole
      // counterweight: a soldier who now hits far more often hits for less.
      const shot = IQ && IQ.shot ? IQ.shot(att, tgt, dh, dt || 0.016, baseDmg) : null;
      if (shot && !shot.fire) { att.attackCD = Math.max(0.05, shot.cd); return; }   // still reacting
      att.attackCD = shot ? shot.cd : (prof.cd + rng() * prof.cspr);
      att.ammo--;
      // Count the trigger pull, including a miss or a round stopped by glass.
      const to = { x: tgt.pos.x, y: ty, z: tgt.pos.z };
      // accuracy falls off with the TRUE 3D distance (a long, steep up-shot is hard;
      // a clean close line lands). LOS is already guaranteed above. The roll is
      // made BEFORE the round is drawn so the round you see does what it did:
      // it stops in the target, or it goes past and lands behind (gunfx.js).
      const d3 = Math.hypot(dh, to.y - from.y);
      let hit = shot ? (rng() < shot.hit) : (rng() < Math.max(0.15, 0.8 - d3 * 0.03));
      // (one count for everybody who is after you for your stars: a guard or a man of
      // the state's is not a third gun on top of the police's two. city/police.js)
      if (hit && tgt.isPlayer && !tgt.netHurt && CBZ.cityFireTurn && (att.kind === "security" || stateMan(att))) hit = CBZ.cityFireTurn(att);
      // The same pane that stops a player's round must stop the NPC's
      // tracer, target damage and any secondary hit behind it.
      const paneHit = {};
      const lane = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z);
      if (CBZ.cityShatterRay) CBZ.cityShatterRay(from.x, from.y, from.z, to.x - from.x, to.y - from.y, to.z - from.z, lane, true, {round: paneHit});
      const held = paneHit.stoppedAt != null;
      if (held) {
        const t = paneHit.stoppedAt / Math.max(1e-6, lane);
        to.x = from.x + t * (to.x - from.x);
        to.y = from.y + t * (to.y - from.y);
        to.z = from.z + t * (to.z - from.z);
        hit = false;
      }
      if (CBZ.tracer) CBZ.tracer(from, to, { muzzleScale: 1.0, glassResolved: true, hit: held || hit, shooter: att, weapon: att.weapon, targetActor: held ? null : tgt.isPlayer && !tgt.netHurt ? CBZ.player : tgt });
      else if (CBZ.muzzleFlash) CBZ.muzzleFlash(from, {});
      // the shot SPEAKS its gun (AK bark vs pistol crack) and muffles with distance
      if (CBZ.gunVoice) CBZ.gunVoice(att.weapon, CBZ.player ? Math.hypot(from.x - CBZ.player.pos.x, from.z - CBZ.player.pos.z) : 0, from.x, from.z);
      else if (CBZ.sfx) CBZ.sfx("report");
      // The ambush opens on the armored cab. Keep the real shot gates and
      // trace, but send its impact to the vehicle instead of a human body.
      if (hit && tgt.armoredTruck) CBZ.cityDamageCar?.(tgt, shot ? shot.dmg : baseDmg, { shooter:att, point:to });
      else if (hit) hurtActor(att, tgt, shot ? shot.dmg : baseDmg, false, null, from, to);
      shotsFired(att, tgt);
      // INCOMING IS A THING THAT HAPPENS TO YOU. A round that goes past an
      // armed bystander's ear makes THEM shoot worse and want the wall — the
      // one line that turns "covering fire" from a word in a comment into a
      // mechanic. Only ever suppresses the person being shot AT.
      if (IQ && IQ.suppress && tgt.armed && !tgt.isPlayer) IQ.suppress(tgt, 1.4);
      // a round only catches a bystander when it actually traveled the lane (it had
      // LOS); a blocked shot never fires, so there's no phantom crossfire behind cover.
      if (!held && !(hit && tgt.armoredTruck)) crossfire(att, tgt, !hit);
      if (att.ammo <= 0) { att.armed = false; att.weapon = null; if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(att); }
    } else if (!tgt.armoredTruck && dh < (att._vfS && att._vfS.inRing ? 5.2 : 3.0)) {      // (in a crowd round one man he may be standing off: systems/melee.js R_HANG)
      // If the player holds a hostage at gunpoint, unarmed brawlers hold back
      if (tgt.isPlayer && (g.cityHostage || (CBZ.cityHasGun && CBZ.cityHasGun())) && CBZ.cityHostageDeters && CBZ.cityHostageDeters(att, tgt)) {
        att.attackCD = 0.5;
        if (CBZ.cityHostageBark) CBZ.cityHostageBark(att, att.gang ? "gang" : "civ");
        return;
      }
      // melee — needs a real reach: no clubbing a rooftop target from the street below.
      // (somebody's feet as high as his chest: on a car's roof, not in its bed)
      if (Math.abs((tgt.pos.y || 0) - (att.pos.y || 0)) > 1.3) return;
      const wRow = att.weapon && CBZ.weaponById ? CBZ.weaponById(att.weapon) : null;
      const wSpec = wRow && wRow.melee ? { kind: wRow.id, blade: wRow.woundKind === "blade", sever: !!wRow.sever } : null;
      const beat = IQ && IQ.melee ? IQ.melee(att, tgt, dt || 0.016, { reach: wSpec && wRow.range ? Math.min(2.6, wRow.range) : 1.85, weapon: wSpec, onLand: pedLandFor(att), quit: true, mercy: true }) : null;
      if (beat === "won") {                                // the man is out: he stands there a while and goes his way (systems/melee.js)
        IQ.meleeReset(att); if (att.mem === tgt) att.mem = null;
        att.rage = null; att.state = "idle"; att.pause = 3 + rng() * 2.5; att.attackCD = 1; return;
      }
      if (beat && beat !== "swing") { att.attackCD = 0; return; }
      att.attackCD = 0.5 + rng() * 0.4;
      npcSwing(att, tgt, 11 + rng() * 6);
    } else if (dh > 5.8 && att._iqM && IQ && IQ.meleeReset) {
      IQ.meleeReset(att);                                  // genuinely out of the bout (hysteresis stops 2.4 m resets)
    }
  }

  // grab the nearest dropped gun (for an unarmed aggressive ped)
  function nearestDrop(x, z, maxd, opts) {
    let best = -1, bd = maxd * maxd;
    const hasY = !!(opts && opts.y != null);
    const y0 = hasY ? opts.y : 0;
    const claimer = opts && opts.ped;
    for (let i = 0; i < CBZ.cityDrops.length; i++) {
      const d = CBZ.cityDrops[i];
      if (!d || d._taking || (claimer && d.ammo === 0)) continue;
      if (d._claimedBy && !d._claimedBy.dead && (!claimer || d._claimedBy !== claimer)) continue;
      if (hasY && Math.abs((d.y || 0) - y0) >= 1.5) continue;
      const dd = (d.x - x) * (d.x - x) + (d.z - z) * (d.z - z);
      if (dd <= bd && (best < 0 || dd < bd)) { bd = dd; best = i; }
    }
    return best;
  }
  CBZ.cityNearestDrop = nearestDrop;
  // A PED PICKS UP A DROPPED GUN WITH HIS HAND (systems/verbs_pickup.js): he
  // bends to it, the gun leaves the ground in his hand, and he is armed on the
  // grab frame. The drop is claimed at once so nobody else goes for it.
  function pedTakeDrop(ped, di, onTaken) {
    const d = CBZ.cityDrops[di];
    if (!d || d._taking || d.ammo === 0 || !ped || ped.dead || CBZ.net?.noSim()) return false;
    if (ped.pos && (Math.abs(ped.pos.y - d.y) >= 1.5 ||
        CBZ.wallBetween?.(ped.pos.x, ped.pos.z, d.x, d.z, ped.pos.y + 0.8))) return false;
    d._taking = true;
    d._claimedBy = ped;
    ped._pickingUp = true;
    const took = function () {
      ped._pickingUp = false;
      d._claimedBy = null;
      if (ped.dead) { d._taking = false; if (d.mesh) d.mesh.visible = true; return; }
      if (!CBZ.cityRemoveDrop(d)) return;
      ped.armed = true; ped.weapon = d.weapon; ped.ammo = d.ammo ?? 30;
      ped._holstered = false; ped._gunLowered = false; ped._gunHidden = false;
      if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(ped);
      if (CBZ.gunDiscipline && CBZ.gunDiscipline.trigger) CBZ.gunDiscipline.trigger(ped, "fired", 3);
      if (typeof onTaken === "function") onTaken(ped);
    };
    if (CBZ.verbs && CBZ.verbs.pickup) CBZ.verbs.pickup(ped, d.mesh || { x: d.x, y: d.y, z: d.z, kind: "gun" }, { pose: "grip", keep: true, onTaken: took });
    else took();
    return true;
  }
  CBZ.cityPedTakeDrop = pedTakeDrop;

  // ---- nearestActor predicates, at MODULE scope --------------------------
  // These were inline arrows at the call sites, so every rate-gated brain tick
  // in the cast built two fresh closures (the caller's arrow + the scan arrow
  // below) and threw them away. `test(p, self)` hands the predicate the caller
  // it used to capture, which is the only thing any of them closed over.
  function _naChatMate(p) { return p.kind === "civilian" && !p.vendor && p.state !== "flee"; }
  function _naIdleCivilian(p) { return p.kind === "civilian" && !p.vendor && (p.state === "walk" || p.state === "idle"); }
  function _naCop(p) { return p.kind === "cop"; }
  function _naCopHuntingMe(p, self) { return p.kind === "cop" && p.npcTarget === self; }
  function _naWeakerCivilian(p, self) { return !p.vendor && p.kind === "civilian" && p.aggr < self.aggr - 0.15; }
  /* A MAN OF ANOTHER SET WHO COMES BY is not shot for it: only when the two are at it (their war, a raid on this ground, a
     grudge that is out in the open: city/turf.js relations). Anybody in other colours within twelve metres was a target, an
     ally too, and thirteen crews who live a street apart were down to half in ten minutes without a war between them. */
  function _naRivalGang(p, self) {
    if (!p.gang || p.gang === self.gang) return false; if (p.raidT > 0 && p.raidGang === self.gang) return true;
    const G = CBZ.cityGangById ? CBZ.cityGangById(self.gang) : null; if (!G) return true;
    if (G.warRemain > 0 && G.warWith === p.gang) return true;
    if (p.gang === "player") return (G.provoke || 0) > 0.4 || (G.hostility || 0) >= 2 || !!(CBZ.cityAtWar && CBZ.cityAtWar("player", self.gang));
    return !!(p.rage && p.rage.gang === self.gang);
  }
  function _naRampageVictim(p) {
    return !p.dead && !p.rampage && (p.kind === "cop" || (p.kind === "civilian" && !p.companion && !p.controlled));
  }
  // nearest other actor matching a test (peds + cops). Past this radius a cell
  // query touches more cells than the crowd has bodies, so the wide scans
  // (rampage target at 60m, cop calls at 22/30m) stay linear on purpose.
  const NA_GRID_R = 12;
  function nearestActor(self, maxd, test) {
    let best = null, bd = maxd * maxd;
    const sx = self.pos.x, sz = self.pos.z;
    if (_scanOn && maxd <= NA_GRID_R && _collect(_scanBuf, sx, sz, maxd, SCAN_MARGIN)) {
      _audit.gridRoutedCalls++;
      for (let i = 0; i < _scanBuf.n; i++) {
        const p = _scanBuf[i];
        if (p === self || p.dead) continue;
        if (!test(p, self)) continue;
        const dd = (p.pos.x - sx) * (p.pos.x - sx) + (p.pos.z - sz) * (p.pos.z - sz);
        // strict <, plus the roster-order tie-break the linear scan got for free
        if (dd < bd || (dd === bd && best && (p._gi | 0) < (best._gi | 0))) { bd = dd; best = p; }
      }
      _scanBuf.length = 0;            // (nobody is kept by it who has left since)
    } else {
      _audit.linearFallbackCalls++;
      const peds = CBZ.cityPeds;
      _audit.linearVisited += peds.length;
      for (let i = 0; i < peds.length; i++) {
        const p = peds[i];
        if (p === self || p.dead) continue;
        if (!test(p, self)) continue;
        const dd = (p.pos.x - sx) * (p.pos.x - sx) + (p.pos.z - sz) * (p.pos.z - sz);
        if (dd < bd) { bd = dd; best = p; }
      }
    }
    // COPS are their own roster and are not in the ped index — always linear,
    // always AFTER the peds, always strict < : a cop tying a ped still loses.
    const cops = CBZ.cityCops;
    for (let i = 0; i < cops.length; i++) {
      const c = cops[i];
      if (c === self || c.dead) continue;
      if (!test(c, self)) continue;
      const dd = (c.pos.x - sx) * (c.pos.x - sx) + (c.pos.z - sz) * (c.pos.z - sz);
      if (dd < bd) { bd = dd; best = c; }
    }
    return best;
  }

  function band(a) { const B = A0(); return a < (B.flee || 0.3) ? "meek" : a < (B.bold || 0.5) ? "wary" : a < (B.crook || 0.72) ? "bold" : a < (B.violent || 0.88) ? "crook" : "violent"; }

  // who is attacking `who`? returns the attacker actor (a ped raging at them, or
  // the player if the player is mid-fight near them). Cheap bounded scan.
  function attackerOf(who) {
    if (!who || who.dead) return null;
    // Only a body that HOLDS a rage can be the answer, so the candidate list is
    // the whole scan: same roster order, same predicate, first match wins.
    const peds = _scanOn ? _rageList : CBZ.cityPeds;
    if (_scanOn) _audit.listRoutedCalls++; else { _audit.linearFallbackCalls++; _audit.linearVisited += peds.length; }
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (p === who || p.dead) continue;
      if (p.rage === who) {
        const dx = p.pos.x - who.pos.x, dz = p.pos.z - who.pos.z;
        if (dx * dx + dz * dz < 18 * 18) return p;
      }
    }
    const P = CBZ.player;
    if (P && !P.dead && P._fighting > 0 && CBZ.city && CBZ.city.playerActor) {
      const dx = P.pos.x - who.pos.x, dz = P.pos.z - who.pos.z;
      if (dx * dx + dz * dz < 12 * 12) return CBZ.city.playerActor;
    }
    return null;
  }

  // GROUP REACTION: a ped whose PARTNER/FAMILY is under attack joins in — bold
  // ones rage at the attacker, the meek flee with them. And when several bold
  // peds already share a threat, they mob/flee as a CLUSTER (shared target) so a
  // street fight reads as a crowd, not isolated duels. Bounded + active-gated.
  function groupReact(ped, B) {
    // 1) partner / family in danger
    const kin = ped.partner && !ped.partner.dead ? ped.partner
      : (ped.family && ped.family.length && !ped.family[0].dead ? ped.family[0] : null);
    if (kin) {
      const att = (kin.rage && !kin.rage.dead && kin.rage !== ped) ? kin.rage : attackerOf(kin);
      if (att && att !== ped && !att.dead) {
        const dk = Math.hypot(kin.pos.x - ped.pos.x, kin.pos.z - ped.pos.z);
        if (dk < 26) {
          // the brain answers: a grudge is born (memory, decaying), and fight /
          // flee / freeze is THIS person's own threat response to the attacker
          const CB = CBZ.cityBrain;
          if (CB && CB.adopt(ped)) {
            CB.grudge(ped, att, 0.5);
            const attArmed = att.isPlayer ? !!(CBZ.cityHasGun && CBZ.cityHasGun()) : !!att.armed;
            if (CB.threat(ped, att, att.pos.x, att.pos.z, attArmed, false, "kin")) {
              if (ped.rage === att && att.isPlayer && ped.gang && CBZ.cityGangProvoke) CBZ.cityGangProvoke(ped.gang, 0.15);
              return true;
            }
            ped.fear = Math.min(10, ped.fear + 3); ped.alarmed = Math.max(ped.alarmed, 4);
            return false;
          }
          if (ped.aggr >= (B.bold || 0.5)) {
            ped.rage = att; ped.state = "fight"; ped.target.set(att.pos.x, 0, att.pos.z);
            if (att.isPlayer && ped.gang && CBZ.cityGangProvoke) CBZ.cityGangProvoke(ped.gang, 0.15);
          } else {
            ped.fear = Math.min(10, ped.fear + 3); ped.alarmed = Math.max(ped.alarmed, 4);
            ped.state = "flee"; fleeFrom(ped, att.pos.x, att.pos.z);
          }
          return true;
        }
      }
    }
    // 2) cluster mob: ≥3 bold peds already raging at the SAME threat near me →
    //    pile on the shared target (only if I'm bold and not already engaged).
    if (ped.aggr >= (B.bold || 0.5) && !ped.rage) {
      // Same superset trade as attackerOf: every body this loop can count is
      // one that holds a rage, and _rageList carries them in roster order — so
      // the `if (!shared)` first-match still picks the same shared threat.
      const peds = _scanOn ? _rageList : CBZ.cityPeds, R2 = 14 * 14;
      if (_scanOn) _audit.listRoutedCalls++; else { _audit.linearFallbackCalls++; _audit.linearVisited += peds.length; }
      let shared = null, n = 0;
      for (let i = 0; i < peds.length; i++) {
        const o = peds[i];
        if (o === ped || o.dead || !o.rage || o.rage.dead || o.state !== "fight") continue;
        if (o.aggr < (B.bold || 0.5)) continue;
        const dx = o.pos.x - ped.pos.x, dz = o.pos.z - ped.pos.z;
        if (dx * dx + dz * dz >= R2) continue;
        if (!shared) shared = o.rage;
        if (o.rage === shared) { n++; if (n >= 3) break; }
      }
      if (shared && n >= 3 && !shared.dead) {
        const ds = Math.hypot(shared.pos.x - ped.pos.x, shared.pos.z - ped.pos.z);
        if (ds < 22 && !(CBZ.ownHouse && CBZ.ownHouse(ped, shared))) { ped.rage = shared; ped.state = "fight"; ped.target.set(shared.pos.x, 0, shared.pos.z); return true; }
      }
    }
    return false;
  }

  // ---- GANG / REPUTATION awareness (all guarded; null/0 when the gang layer
  //      isn't present). Used by reactToPlayer + turfIntruder to colour how a
  //      ped reads the player: defer to a famous boss, charge a rival, etc. ----
  // the gang id the PLAYER rides with (patched-in membership, founded crew, or
  // a loose affiliation) — null if unaffiliated. All reads guarded.
  function playerGangId() {
    const m = g.cityMembership;
    if (m && m.gangId) return m.gangId;
    if (g.playerGangId) return g.playerGangId;
    if (g.playerGang && g.playerGang.founded) return g.playerGang.id;
    return g.playerGangAffiliation || null;
  }
  // is THIS ped's gang hostile to the player's crew? -1 ally / 0 neutral|none /
  // 1 rival / 2 at open war. Cheap, fully guarded.
  function gangHostility(ped) {
    if (!ped.gang) return 0;
    // CLOTH READS BEFORE ALLEGIANCE (outfits.js cityDisguiseRead): his set's
    // colours on you read kin while the cover holds; a badge, a rival set's
    // colours, or his own on a man he has found out read as the enemy.
    const rd = CBZ.cityDisguiseRead ? CBZ.cityDisguiseRead(ped) : null;
    if (rd === "kin") return -1;
    if (rd === "war") return 2;
    if (rd === "foe" && !playerGangId()) return 1;   // no real crew — the cloth IS your read
    const mine = playerGangId();
    if (!mine) return 0;
    if (ped.gang === mine) return -1;                                  // same crew
    if (CBZ.cityAreAllied && CBZ.cityAreAllied(mine, ped.gang)) return -1;
    if (CBZ.cityAtWar && CBZ.cityAtWar(mine, ped.gang)) return 2;       // open war
    return 1;                                                          // a rival by default
  }
  // did the player recently kill THIS ped's crew? (the gang carries a provoke
  // level the player's violence raises) — combined with witness memory.
  function provokedAtPlayer(ped) {
    return (ped.gang && CBZ.cityGangProvoked) ? CBZ.cityGangProvoked(ped.gang) : 0;
  }
  // standing the player has earned with this ped's gang (-100..100), guarded.
  function playerStandingWith(ped) {
    return (ped.gang && CBZ.cityGangStanding) ? CBZ.cityGangStanding(ped.gang) : 0;
  }

  // ---- the crowd's HOUR is the sky's hour. There is ONE city clock:
  //      core/daynight.js (CBZ.dayPhase 0..1, sunrise at 0, CBZ.dayCount the
  //      sky calendar; a 48-minute city day). This file used to run its own
  //      360 s loop next to the sky's, so the peds' "10am errands", the hitman's watch and the
  //      broker's schedule (all cityHour) drifted off the sun and the morning
  //      paper (dayCount). cityHour is now a VIEW of the sky: hour = phase*24+6.
  //      Passing a number moves the sky itself, so there is nothing to sync.
  function skyHour() {
    const t = CBZ.dayPhase ? CBZ.dayPhase() : 0.14;           // 0.14 ~ 9:22 if the sky is absent
    return ((t * 24 + 6) % 24 + 24) % 24;
  }
  CBZ.cityHour = function (v) {
    if (v != null && isFinite(v) && CBZ.dayPhase) CBZ.dayPhase((((+v - 6) / 24) % 1 + 1) % 1);
    return skyHour();
  };
  function dayPhase() {                                       // coarse phase of life
    const h = skyHour();
    if (h < 6 || h >= 22) return "night";    // sparse, head home
    if (h < 9) return "morning";             // commute to work/shops
    if (h < 12) return "work";
    if (h < 14) return "lunch";              // food/bars/errands
    if (h < 18) return "work";
    return "evening";                        // leisure: bars, parks, home
  }

  // ============================================================
  //  ARCHETYPE ROLES — give every ped a LEGIBLE life. The aggr brain + aigoals
  //  needs-layer already cover the "economic" lives (dealer/addict/worker/gangster
  //  via archetype + needs). This adds the social/flavour roles aigoals doesn't —
  //  jogger, busker, tourist, panhandler, cop-watcher — plus a clean commuter
  //  read, each with a soft purpose LOOP run from think()/microBehaviour. A role
  //  is assigned ONCE (lazily, derived from the existing archetype + personality)
  //  and only SETS goals/pauses/facing — it never hard-forces, defers to the brain,
  //  and never touches handsUp/surrender. Re-derived fresh after a parked recycle
  //  (we clear ped._role there) so a recycled body gets a new life.
  // ------------------------------------------------------------
  //  roles: commuter (the default working life) · vendor (posted) · dealer ·
  //         junkie · jogger · busker · tourist · panhandler · watcher (cop-watcher)
  // ============================================================
  function pedRole(ped) {
    if (ped._role) return ped._role;
    // vendors & gang members keep their hard identity — they're posted / on turf.
    if (ped.vendor) return (ped._role = "vendor");
    if (ped.gang) return (ped._role = ped.archetype === "dealer" ? "dealer" : "gangster");
    const a = ped.archetype;
    // map the existing archetype vocabulary onto a legible street role first
    if (a === "dealer") return (ped._role = "dealer");
    if ((a === "tweaker" || ped.drugUser) && ped.aggr < (A0().crook || 0.72)) return (ped._role = "junkie");
    // otherwise roll a flavour role off personality (deterministic stream). Most
    // people are plain commuters; a sprinkling get a distinctive public life.
    const r = rng();
    if (ped.aggr < (A0().flee || 0.3) && r < 0.10) return (ped._role = "panhandler");   // meek, lingers + begs
    if (r < 0.14) return (ped._role = "jogger");                                          // laps the blocks
    if (r < 0.20 && ped.wealth > 0.5) return (ped._role = "tourist");                     // gawks at landmarks
    if (r < 0.24) return (ped._role = "busker");                                          // posts at a plaza
    if (r < 0.30 && ped.aggr >= (A0().bold || 0.5) && ped.snitch > 0.35) return (ped._role = "watcher"); // cop-watcher
    return (ped._role = "commuter");
  }
  CBZ.cityLifeRole = pedRole;    // what life somebody leads: city/aigoals.js weighs his day by it

  // nearest lot of a kind (park/plaza/landmark proxy) — cheap bounded scan. Parks
  // double as plazas (buskers draw crowds, tourists photograph, people sit). A
  // "landmark" is just a notable lot: a park, or a tall tower the tourist gawks at.
  // a shop door within a few minutes' shuffle: one of those inside 110 m by `roll` (0..1), else the nearest within 300 m
  const _shopNear = [];
  function shopNear(lots, x, z, roll) {
    _shopNear.length = 0; if (!lots) return null;
    let best = null, bd = 300 * 300;
    for (let i = 0; i < lots.length; i++) {
      const l = lots[i], b = l && l.building, d = b && b.door; if (!l || (l.cx == null && !d)) continue;
      const dx = (l.cx != null ? l.cx : d.x) - x, dz = (l.cx != null ? l.cz : d.z) - z, d2 = dx * dx + dz * dz;
      if (d2 < 110 * 110) _shopNear.push(l);
      if (d2 < bd) { bd = d2; best = l; }
    }
    return _shopNear.length ? _shopNear[Math.min(_shopNear.length - 1, (roll * _shopNear.length) | 0)] : best;
  }
  function nearestLotKind(A, x, z, kinds, maxd) {
    const lots = A.lots || A.shopLots; if (!lots) return null;
    let best = null, bd = (maxd || 60) * (maxd || 60);
    for (let i = 0; i < lots.length; i++) {
      const l = lots[i]; if (kinds.indexOf(l.kind) < 0) continue;
      const lx = l.cx != null ? l.cx : (l.building && l.building.door ? l.building.door.x : null);
      const lz = l.cz != null ? l.cz : (l.building && l.building.door ? l.building.door.z : null);
      if (lx == null) continue;
      const dd = (lx - x) * (lx - x) + (lz - z) * (lz - z);
      if (dd < bd) { bd = dd; best = l; }
    }
    return best;
  }

  // assign-once a persistent HOME lot a resident drifts back to after dark. Ties
  // to whatever residence is theirs (and, when that building has an owner record,
  // remembers it so the ped reads as a distinct life rather than a random walker).
  function homeLot(ped, A) {
    // HOME BOND (H2): the persistent address a ped drifts back to after dark is
    // OWNED by the housing layer (housing.js stamps ped._digs = their home LOT;
    // aigoals.js's digsLot resolves a leased unit + affordability into it). We
    // only READ it here so the night homeward goal routes to that ONE door every
    // day — no parallel picker (owner rule: extend, don't reinvent). The lease's
    // floor height is stashed on ped._homeFloorY for sleep/arrival logic.
    // Re-validated against the LIVE arena so a stale ref from a recycled rig (or
    // a fresh run) self-heals to a current lot.
    if (A.homeLots && A.homeLots.length) {
      const digs = ped._digs;
      if (digs && digs.building && A.homeLots.indexOf(digs) >= 0) {
        ped._home = digs;
        if (ped._unit && ped._unit.floorY != null) ped._homeFloorY = ped._unit.floorY;
        return digs;
      }
      // housing.js present but no bond yet → let it assign one (stable across the
      // ped's life), then mirror it onto _home. Guarded: absent → old path below.
      if (CBZ.cityHomeOf) {
        const h = CBZ.cityHomeOf(ped);
        if (h && h.building && A.homeLots.indexOf(h) >= 0) {
          ped._digs = h; ped._home = h;
          if (ped._unit && ped._unit.floorY != null) ped._homeFloorY = ped._unit.floorY;
          return h;
        }
      }
    }
    // FALLBACK (no housing layer / no home lots resolved): the original behaviour —
    // re-validate the cached _home, else pick a random home lot once and cache it.
    if (ped._home && ped._home.building && A.homeLots && A.homeLots.indexOf(ped._home) >= 0) return ped._home;
    ped._home = null;
    if (!A.homeLots || !A.homeLots.length) return null;
    ped._home = lotNear(A.homeLots, ped, 260);
    return ped._home;
  }
  // assign-once a persistent WORK lot. Vendors are posted at their own shop; the
  // rest get a fixed workplace fitting their archetype. When a candidate lot has
  // an owner record (buildings.js stamps lot.building.owner) we keep it tied so
  // the routine reads as "this person works HERE", not a fresh random door daily.
  /* AN ERRAND IS WITHIN A WALK. The lists hold every shop and home of the whole world, the towns' out in the
     country with them: one drawn blind sent a man in one town off on foot for a door eight kilometres away (and
     by way of the downtown corner nearest to it). One of those within `R` of him; none there, the nearest
     within three times that; else nothing. */
  const _reach = [];
  function lotNear(lots, ped, R, ok) {
    _reach.length = 0; if (!lots) return null;
    let best = null, bd = 9 * R * R;
    for (let i = 0; i < lots.length; i++) {
      const l = lots[i], d = l && l.building && l.building.door; if (!l || l.demolished || (l.cx == null && !d) || ok && !ok(l, d)) continue;
      const dx = (d ? d.x : l.cx) - ped.pos.x, dz = (d ? d.z : l.cz) - ped.pos.z, d2 = dx * dx + dz * dz;
      if (d2 < R * R) _reach.push(l); else if (d2 < bd) { bd = d2; best = l; }
    }
    return _reach.length ? _reach[(rng() * _reach.length) | 0] : best;
  }
  const doorAt = (l, d) => !!d;
  const openDoor = (l, d) => !!d && (!CBZ.cityShopOpenNow || CBZ.cityShopOpenNow(l));      // (nobody walks to a shop that has shut: city/shopnight.js)
  // a point of the pavement within a walk, or a few steps from here
  function stroll(ped, A, R) {
    let best = null, bd = R * R;
    for (let i = 0; i < 8; i++) { const p = A.randomSidewalkPoint(ped.pos); if (!p) break; const d2 = (p.x - ped.pos.x) * (p.x - ped.pos.x) + (p.z - ped.pos.z) * (p.z - ped.pos.z); if (d2 > 64 && d2 < bd) { bd = d2; best = p; } }
    if (best) return { x: best.x, z: best.z };
    roleHash(ped, 1);      // (where he was born: he does not drift off from it, a mayor from his town least of all)
    if (Math.hypot(ped._roleSeedX - ped.pos.x, ped._roleSeedZ - ped.pos.z) > 30 && Math.hypot(ped._roleSeedX - ped.pos.x, ped._roleSeedZ - ped.pos.z) < 400) return { x: ped._roleSeedX + (rng() - 0.5) * 6, z: ped._roleSeedZ + (rng() - 0.5) * 6 };
    for (let i = 0; i < 5; i++) { const a = rng() * 6.283, L = 7 + rng() * 14, x = Math.sin(a), z = Math.cos(a); if (dirClear(ped, x, z, L)) return { x: ped.pos.x + x * L, z: ped.pos.z + z * L }; }
    return { x: ped.pos.x, z: ped.pos.z };
  }
  function workLot(ped, A) {
    if (ped.vendor) { ped._work = ped.vendor; return ped._work; }
    // re-validate the cached workplace still belongs to the live arena (recycled
    // body / new run) before trusting it; otherwise reassign from scratch.
    if (ped._work && ped._work.building && A.shopLots && A.shopLots.indexOf(ped._work) >= 0) return ped._work;
    ped._work = null;
    if (!A.shopLots || !A.shopLots.length) return null;
    // bias the workplace KIND by archetype so lives differ (a trainer works the
    // gym, a hustler the corner, etc). Falls through to any shop if none match.
    const a = ped.archetype;
    const want = a === "merchant" ? null
      : a === "dealer" ? "drugs"
      : a === "addict" ? "drugs"
      : a === "laborer" ? ["hardware", "chop", "carlot"]
      : a === "professional" ? ["bank", "cityhall", "realtor"]
      : a === "student" ? ["electronics", "barber", "clothing"]
      : ["clothing", "food", "gym", "hardware", "electronics"];
    let pool = A.shopLots;
    if (want) {
      const kinds = Array.isArray(want) ? want : [want];
      const m = A.shopLots.filter((l) => kinds.indexOf(l.kind) >= 0 && l.building && l.building.door);
      if (m.length) pool = m;
    }
    ped._work = lotNear(pool, ped, 260, doorAt) || (pool === A.shopLots ? null : lotNear(A.shopLots, ped, 260, doorAt));
    return ped._work;
  }

  /* WHO GOES IN FOR THE NIGHT. After ten everybody was told to go home, stood before his own door for a second,
     and set out again, for the same door: a hundred people about in the small hours, most of them unlit and with
     nothing to do there. Whoever has no business in the dark goes in and stays in until six. Out are those the
     night is made of: who sleeps rough, who lives off the street, who has the temper for it (city/nightstreet.js
     drafts its men from them), who is on turf, a post or a shift, who goes to the club, and one in ten who
     cannot sleep. */
  const NIGHT_JOB = /secur|guard|bounc|cab|taxi|courier|deliver|nurs|doctor|medic|fire|police|bartend|barback|dancer|strip|dj|croup|janitor|clean|night/i, NIGHT_ARCH = { thug: 1, tweaker: 1, hustler: 1, dealer: 1, boss: 1, mobster: 1 };
  function inForNight(ped) {
    if (dayPhase() !== "night" || ped.kind && ped.kind !== "civilian") return false;
    if (ped.vagrant || ped._campFolk || NIGHT_ARCH[ped.archetype] || (ped.aggr || 0) >= 0.5 || ped.gang || ped.guard || ped.vendor || ped.staffPost || ped._streetRow >= 0 || ped._nightJob || ped._nightMade) return false;
    if (ped._role === "clubgoer" || ped._role === "panhandler" || ped.companion || ped.recruited || ped.controlled || NIGHT_JOB.test(ped.job || "")) return false;
    return roleHash(ped, 0x51EE) >= 0.1;
  }
  CBZ.cityInForNight = inForNight;
  // his front door as he sees it: the step before it, and the floor behind it if a man can stand there (he goes in
  // at it like anybody, and is out of sight in there). The door's own record is a point 1.6 m inside the wall on a
  // city block and 1.6 m outside it in a town: the wall is cityLotFront's.
  function frontDoor(lot, y) {
    const f = CBZ.cityLotFront ? CBZ.cityLotFront(lot) : null, d = lot.building.door; if (!f) return { x: d.x, z: d.z, inn: null };
    const q = { x: f.x - f.ox * 1.9, z: f.z - f.oz * 1.9 };
    return { x: f.x + f.ox * 1.0, z: f.z + f.oz * 1.0, inn: probeBlocked(q.x, q.z, y || 0) ? null : q };
  }

  // pick a destination weighted by the ped's archetype + the time of day.
  // Returns a goal {x,z,enter?} or null to fall through to the default roll.
  function scheduledGoal(ped, A) {
    if (!A.shopLots || !A.shopLots.length) return null;
    const phase = dayPhase();
    const homeward = phase === "night" || (phase === "evening" && rng() < 0.5);
    // residents have a persistent "home" lot they drift back to after dark
    if (homeward) {
      const h = homeLot(ped, A);
      if (h && !h.demolished) {
        const door = h.building && h.building.door;
        if (door && phase === "night" && inForNight(ped)) {
          const f = frontDoor(h, ped.pos.y), inn = ped._noKey > (CBZ.now || 0) ? null : f.inn;
          if (inn || Math.hypot(ped.pos.x - f.x, ped.pos.z - f.z) > 3) return { x: f.x, z: f.z, enter: true, home: true, inn: inn };
          // (at his door with somebody looking, and no way in to be seen taking: once round the corner, and he tries again)
          return stroll(ped, A, 120);
        }
        if (door) return { x: door.x, z: door.z, enter: true };
        return { x: h.cx + (rng() - 0.5) * (h.w || 6), z: h.cz + (rng() - 0.5) * (h.d || 6) };
      }
    }
    // work hours: commute to YOUR fixed workplace (not a fresh random door)
    if (phase === "morning" || phase === "work") {
      if (ped.archetype === "merchant") return null;   // vendors are posted; don't pull them
      const w = workLot(ped, A);
      if (w && !w.demolished && w.building && w.building.door && !(CBZ.shopNight && CBZ.shopNight.shut(w))) return { x: w.building.door.x, z: w.building.door.z, enter: true };
    }
    // by day, gravitate to the kind of place that fits the hour / archetype
    let prefer = null;
    if (phase === "lunch") prefer = rng() < 0.6 ? "food" : "bar";
    else if (phase === "evening") prefer = ["bar", "casino", "food", "gym"][(rng() * 4) | 0];
    if (prefer) {
      const l = lotNear(A.shopLots, ped, 260, (q, d) => q.kind === prefer && openDoor(q, d));
      if (l) return { x: l.building.door.x, z: l.building.door.z, enter: true, bar: prefer === "bar" };
    }
    return null;
  }

  // CHEAP MICRO-BEHAVIOURS: tiny soft idle flavour, branched by archetype, so the
  // crowd reads as distinct lives (pause + face a food vendor, sit by a bench,
  // window-shop). Soft only — it sets a short pause / facing, NEVER forces a goal,
  // and bails the instant the ped has anything more important going on. Returns
  // true if it consumed the beat. Runs only for the near/active crowd, rate-gated.
  function microBehaviour(ped, A) {
    if (ped.rage || ped.state === "flee" || ped.state === "fight" || ped.surrender) return false;
    if ((ped._microT || 0) > 0) return false;
    ped._microT = 5 + rng() * 7;                          // long gate: incidental, not constant
    const a = ped.archetype;
    // ---- ROLE FLAVOUR: a legible beat for the distinctive lives. Soft (a pause +
    //      facing, sometimes a queue/chat); always yields, never forces a goal. ----
    const role = pedRole(ped);
    if (role === "busker" && ped._stage) {
      // perform at the stage spot: face the crowd direction + hold; nearby idle
      // peds get nudged to stop and watch (a small gathering, GTA street act).
      const d = Math.hypot(ped.pos.x - ped._stage.x, ped.pos.z - ped._stage.z);
      if (d < 8) {
        ped.pause = Math.max(ped.pause, 24 + rng() * 24); ped.speed = 0; ped._microT = ped.pause + 3;      // (a song or two, and then he goes)
        // draw a couple of nearby walkers in to watch (bounded, soft pause only)
        const peds = CBZ.cityPeds; let drawn = 0;
        for (let i = 0; i < peds.length && drawn < 3; i++) {
          const o = peds[i];
          if (o === ped || o.dead || o.vendor || o.rage || o.state === "flee" || o.state === "fight" || o.surrender) continue;
          if (o.guard || o.controlled || o.companion || (o.npcWanted | 0) >= 1) continue;   // don't yank a busy ped off task
          const dx = o.pos.x - ped.pos.x, dz = o.pos.z - ped.pos.z, dd = dx * dx + dz * dz;
          if (dd > 64 || dd < 1) continue;
          faceTo(o, ped.pos.x, ped.pos.z, 1.5);
          o.pause = Math.max(o.pause || 0, 1.2 + rng() * 1.4); o.speed = 0; drawn++;
        }
        return true;
      }
    }
    if (role === "tourist" && ped._snapAt) {
      // stop to "photograph" the landmark: face it, hold a beat (phone-up vibe).
      const d = Math.hypot(ped.pos.x - ped._snapAt.x, ped.pos.z - ped._snapAt.z);
      if (d < 16 && rng() < 0.7) {
        faceTo(ped, ped._snapAt.x, ped._snapAt.z, 1.5);
        ped.state = "film"; ped.pause = Math.max(ped.pause, 1.4 + rng() * 1.6); ped.speed = 0;
        return true;
      }
    }
    if (role === "panhandler" && ped._beg) {
      // linger and beg: barely moves, faces passers-by, occasional bark via social.
      ped.pause = Math.max(ped.pause, 2.5 + rng() * 2.5); ped.speed = 0;
      const mate = nearestActor(ped, 6, _naChatMate);
      if (mate) faceTo(ped, mate.pos.x, mate.pos.z, 1.5);
      return true;
    }
    if (role === "watcher") {
      // cop-watcher: keep eyes on the nearest cop, hold a beat (observing).
      const cop = nearestCop(ped.pos.x, ped.pos.z, 30);
      if (cop && rng() < 0.5) {
        faceTo(ped, cop.pos.x, cop.pos.z, 1.5);
        ped.pause = Math.max(ped.pause, 0.8 + rng() * 1.2); ped.speed = 0;
        return true;
      }
    }
    // who is the nearest food lot / bench-y leisure lot? cheap bounded scan.
    let foodDoor = null, bd = 16 * 16;
    if (A.shopLots) {
      for (let i = 0; i < A.shopLots.length; i++) {
        const l = A.shopLots[i];
        if (l.kind !== "food" && l.kind !== "bar") continue;
        if (l.demolished) continue;
        const d = l.building && l.building.door; if (!d) continue;
        const dd = (d.x - ped.pos.x) * (d.x - ped.pos.x) + (d.z - ped.pos.z) * (d.z - ped.pos.z);
        if (dd < bd) { bd = dd; foodDoor = d; }
      }
    }
    // peckish residents / students linger and face a food spot (smell the grill)
    if (foodDoor && (a === "resident" || a === "student" || a === "laborer") && rng() < 0.5) {
      faceTo(ped, foodDoor.x, foodDoor.z, 1.5);
      ped.pause = Math.max(ped.pause, 1.2 + rng() * 1.5); ped.speed = 0;
      return true;
    }
    // a professional / older soul takes a seat near a park bench (drift to a park
    // edge and rest a beat); others occasionally just stop to people-watch.
    if (rng() < 0.35) {
      // face a nearby park if there is one; else just hold and look around
      let parkC = null, pd = 22 * 22;
      const lots = A.lots || A.shopLots;
      if (lots) for (let i = 0; i < lots.length; i++) {
        const l = lots[i]; if (l.kind !== "park") continue;
        const dd = (l.cx - ped.pos.x) * (l.cx - ped.pos.x) + (l.cz - ped.pos.z) * (l.cz - ped.pos.z);
        if (dd < pd) { pd = dd; parkC = l; }
      }
      if (parkC) faceTo(ped, parkC.cx, parkC.cz, 1.5);
      ped.pause = Math.max(ped.pause, 0.8 + rng() * 1.4); ped.speed = 0;
      return true;
    }
    return false;
  }

  // ROLE PURPOSE LOOP: where does THIS archetype want to be right now? Returns a
  // goal {x,z,enter?} for the flavour roles aigoals doesn't drive, or null to fall
  // through to the schedule / random roll. Pure SET — the brain carries the walk.
  function roleGoal(ped, A) {
    const role = pedRole(ped);
    switch (role) {
      case "jogger": {
        // laps the blocks: hop to a far intersection at a brisk clip (the jog speed
        // boost is applied in move() off the role, so nothing to restore later).
        if (!A.intersections || !A.intersections.length) return null;
        const it = A.intersections[(rng() * A.intersections.length) | 0];
        if (Math.hypot(it.x - ped.pos.x, it.z - ped.pos.z) > 900) return null;      // (laps of his own town, not of the next)
        return { x: it.x + (rng() - 0.5) * 4, z: it.z + (rng() - 0.5) * 4 };
      }
      case "busker": {
        // posts up at the nearest plaza/park and performs (draws a small crowd via
        // the micro-loop). Holds the spot; only re-picks if there's no park at all.
        if (ped._playedT && (CBZ.now || 0) - ped._playedT < 240e3) return null;      // (he has just played there)
        const park = nearestLotKind(A, ped.pos.x, ped.pos.z, ["park"], 90);
        if (park) { ped._stage = { x: park.cx, z: park.cz }; return { x: park.cx + (rng() - 0.5) * 5, z: park.cz + (rng() - 0.5) * 5 }; }
        return null;
      }
      case "tourist": {
        // ambles between landmarks (parks + towers) to "photograph" them. Picks a
        // notable lot a little away so they actually traverse the city.
        const lm = nearestLotKind(A, ped.pos.x, ped.pos.z, ["park", "tower"], 120);
        if (lm) {
          const lx = lm.cx != null ? lm.cx : lm.building.door.x, lz = lm.cz != null ? lm.cz : lm.building.door.z;
          ped._snapAt = { x: lx, z: lz };
          return { x: lx + (rng() - 0.5) * 8, z: lz + (rng() - 0.5) * 8 };
        }
        return null;
      }
      case "panhandler": {
        // AFTER DARK the homeless head HOME: begging dries up when the marks
        // go in, so the camps (props.js fires/tents — CBZ.cityCamps) gather
        // their people around the flames. Sells the night-time projects as a
        // real place — and puts bodies exactly where the fires now glow.
        if (_nightShift && ped.vagrant) {
          const camp = campNear(ped.pos.x, ped.pos.z, 150);
          if (camp) {
            ped._beg = { x: camp.x, z: camp.z };
            const a = rng() * 6.28, rr = 0.8 + rng() * (camp.r || 4);
            return { x: camp.x + Math.cos(a) * rr, z: camp.z + Math.sin(a) * rr };
          }
        }
        // lingers near a busy spot (a shop door / plaza) and begs — barely moves.
        // Near where he lives (his camp's people, city/trolley.js) or stands: any shop of the whole world was
        // his to pick, so a man from one end of a town set off on foot for a shop kilometres away, and his camp stood empty
        const home = ped._campFolk || ped.pos;
        const spot = nearestLotKind(A, home.x, home.z, ["park"], 50) || shopNear(A.shopLots, home.x, home.z, rng());
        if (spot && spot.demolished) return null;    // don't beg at a rubble pile
        if (spot) {
          const sx = spot.cx != null ? spot.cx : spot.building.door.x, sz = spot.cz != null ? spot.cz : spot.building.door.z;
          ped._beg = { x: sx, z: sz };
          return { x: sx + (rng() - 0.5) * 6, z: sz + (rng() - 0.5) * 6 };
        }
        return null;
      }
      case "watcher": {
        // cop-watcher / vigilante: drifts toward the nearest cop or a recent crime
        // to keep an eye on the street. The reactive crime-response lives in think().
        const cop = nearestCop(ped.pos.x, ped.pos.z, 70);
        if (cop) return { x: cop.pos.x + (rng() - 0.5) * 10, z: cop.pos.z + (rng() - 0.5) * 10 };
        return null;
      }
      case "clubgoer": {
        // a night life (dealt by the hour-cast): drawn to the ONE velvet rope.
        // club.js drafts its line from whoever stands near it, so steering
        // dressed-up bodies to the rope makes the queue a NIGHT thing without
        // club.js ever knowing the hour. Dawn washes the role off.
        if (!_nightShift) { ped._role = null; return null; }
        const rope = clubRope(A);
        if (rope) return { x: rope.x + (rng() - 0.5) * 7, z: rope.z + (rng() - 0.5) * 7 };
        return null;
      }
      default: return null;     // commuter / vendor / dealer / junkie → schedule+brain
    }
  }

  /* THE TOWN WALKS ON ITS PAVEMENTS. A far errand went by way of the middle of the junction nearest to it, and to
     that in a straight line: along the carriageway and through the centre of every crossroads. A block's footway is
     a ring; he walks round it to a corner, over the crossing, along the next, and round to his door. In his own
     block he crosses nothing. A point he reaches over a roadway says so (`over`: 1 going along x, 2 along z;
     `free`: no lights there): move() waits. `side`: a straight line along the pavement or over the crossing, which
     needs no way-finder: that one took the gap between a bin and a house for shut and led everybody along the gutter. */
  CBZ.cityByCorners = function (px, pz, goal, A) {
    const X = A.xLines, Z = A.zLines, WX = A.xWidths, WZ = A.zWidths, P = [];
    const off = (x, z) => x < A.minX - 20 || x > A.maxX + 20 || z < A.minZ - 20 || z > A.maxZ + 20;      // (another town's streets are not on this grid)
    if (!(X && Z && WX && WZ && X.length > 1 && Z.length > 1) || off(px, pz) || off(goal.x, goal.z)) { P.push(goal); return P; }
    const at = (L, v) => { let k = 0; while (k < L.length - 2 && v >= L[k + 1]) k++; return k; };
    const i = at(X, px), j = at(Z, pz), gi = at(X, goal.x), gj = at(Z, goal.z);
    // (1.3 m in from the kerb: on a two metre footway the lamps and bins have the first half metre, the house begins at two)
    const o = 1.3 + (rng() - 0.5) * 0.25, lo = (L, W, k) => L[k] + W[k] / 2 + o, hi = (L, W, k) => L[k + 1] - W[k + 1] / 2 - o;
    const ring = (a, b) => ({ x0: lo(X, WX, a), x1: hi(X, WX, a), z0: lo(Z, WZ, b), z1: hi(Z, WZ, b) });
    // how far round the ring a point is, and whether it is on the pavement at all (not in the house, not in the road)
    const round = (R, x, z) => {
      const w = R.x1 - R.x0, d = R.z1 - R.z0, cx = Math.max(R.x0, Math.min(R.x1, x)), cz = Math.max(R.z0, Math.min(R.z1, z)), q = [Math.abs(z - R.z0), Math.abs(x - R.x1), Math.abs(z - R.z1), Math.abs(x - R.x0)], m = q.indexOf(Math.min(q[0], q[1], q[2], q[3]));
      return m === 0 ? cx - R.x0 : m === 1 ? w + cz - R.z0 : m === 2 ? w + d + R.x1 - cx : 2 * w + d + R.z1 - cz;
    };
    const paved = (R, x, z) => { const dep = Math.min(x - R.x0, R.x1 - x, z - R.z0, R.z1 - z); return dep < 0.75 && dep > -1.7; };
    let ux = px, uz = pz, ok = false;
    const go = (R, x, z) => {      // round block R from where he is to (x, z), the shorter way
      if (Math.abs(ux - x) + Math.abs(uz - z) < 0.2) return;
      const w = R.x1 - R.x0, d = R.z1 - R.z0, L = 2 * (w + d), a = round(R, ux, uz), b = round(R, x, z), f = ((b - a) % L + L) % L, fwd = f <= L / 2, C = [0, w, w + d, 2 * w + d];
      if (!P.length) ok = paved(R, ux, uz);
      const T = []; for (let k = 0; k < 4; k++) { const t = fwd ? ((C[k] - a) % L + L) % L : ((a - C[k]) % L + L) % L; if (t > 0.3 && t < (fwd ? f : L - f) - 0.3) T.push([t, k]); }
      T.sort((p, q) => p[0] - q[0]);
      // (`h`, `c`: the line he keeps to on that side of the block, along x at z = c or along z at x = c)
      const put = (bx, bz, sd) => { const h = Math.abs(bx - ux) > Math.abs(bz - uz), c = h ? (Math.abs(bz - R.z0) < Math.abs(bz - R.z1) ? R.z0 : R.z1) : Math.abs(bx - R.x0) < Math.abs(bx - R.x1) ? R.x0 : R.x1; P.push({ x: bx, z: bz, side: sd, h: h, c: c }); ux = bx; uz = bz; };
      for (const [, k] of T) { put(k === 0 || k === 3 ? R.x0 : R.x1, k < 2 ? R.z0 : R.z1, ok); ok = true; }
      put(x, z, ok && paved(R, x, z)); ok = true;
    };
    const over = (x, z, axis, a, b) => { const q = A.intersections && A.intersections[a * Z.length + b]; P.push({ x: x, z: z, over: axis, free: !!(q && q.noSignal), side: true, h: axis === 1, c: axis === 1 ? z : x }); ux = x; uz = z; };
    const near = (a, b, v) => (Math.abs(v - a) < Math.abs(v - b) ? 0 : 1);
    const alongX = (row, s) => { for (let k = i; k !== gi; k += gi > i ? 1 : -1) { const up = gi > i, R = ring(k, row), N = ring(k + (up ? 1 : -1), row), z = s ? R.z1 : R.z0; go(R, up ? R.x1 : R.x0, z); over(up ? N.x0 : N.x1, z, 1, up ? k + 1 : k, row + s); } };
    const alongZ = (col, s) => { for (let k = j; k !== gj; k += gj > j ? 1 : -1) { const up = gj > j, R = ring(col, k), N = ring(col, k + (up ? 1 : -1)), x = s ? R.x1 : R.x0; go(R, x, up ? R.z1 : R.z0); over(x, up ? N.z0 : N.z1, 2, col + s, up ? k + 1 : k); } };
    // along x first or along z first: either way is a walk
    const O = ring(i, j), G = ring(gi, gj);
    if (gi !== i && (gj === j || rng() < 0.5)) { alongX(j, gj > j ? 1 : gj < j ? 0 : near(O.z0, O.z1, pz)); alongZ(gi, near(G.x0, G.x1, goal.x)); }
    else { alongZ(i, gi > i ? 1 : gi < i ? 0 : near(O.x0, O.x1, px)); alongX(gj, near(G.z0, G.z1, goal.z)); }
    go(G, goal.x, goal.z);
    if (!P.length) P.push(goal);
    return P;
  };

  // ---- routine waypoint picking (route through an intersection to cross) ----
  // off along the pavements, round the corners, to somewhere away from (x, z)
  function walkAway(ped, x, z) {
    const A = pedArena(); if (!A || !A.randomSidewalkPoint) return false;
    const dx = ped.pos.x - x, dz = ped.pos.z - z; let b = null, bs = -1e9;
    for (let i = 0; i < 7; i++) { const p = A.randomSidewalkPoint(ped.pos); if (!p) break; const d = Math.hypot(p.x - x, p.z - z), s = Math.min(d, 110) + ((p.x - ped.pos.x) * dx + (p.z - ped.pos.z) * dz > 0 ? 40 : 0) - Math.hypot(p.x - ped.pos.x, p.z - ped.pos.z) * 0.25; if (s > bs) { bs = s; b = p; } }
    if (!b) return false;
    ped._goalKind = "away"; ped.finalGoal = { x: b.x, z: b.z }; ped.path = CBZ.cityByCorners ? CBZ.cityByCorners(ped.pos.x, ped.pos.z, ped.finalGoal, A) : [ped.finalGoal]; const q = ped.path[0] || ped.finalGoal; ped.target.set(q.x, 0, q.z); ped.pause = 0; ped.state = "walk"; return true;
  }
  CBZ.cityWalkAway = walkAway;
  const _loud = { x: 0, z: 0 };
  function pickRoutineGoal(ped) {
    const A = pedArena();
    // where they are shooting, or were a moment ago, nobody has an errand: away from there, and at a good pace
    if (A && !ped.gang && !ped.guard && !ped._emerge && ped.kind === "civilian" && CBZ.cityLoudFrom && CBZ.cityLoudFrom(ped.pos.x, ped.pos.z, _loud)) {
      if (walkAway(ped, _loud.x, _loud.z)) return;
    }
    // ===== SCHED-1: EMERGE first-leg ========================================
    // A place-spawned resident (SPAWN-1 / H5 set ped._emerge at their home door)
    // first walks a SHORT leg AWAY from that door into the street — so they read
    // as "just left home" before falling into the normal commute. ONE-SHOT and
    // SOFT (owner rule: no force-routing): we clear the flag here, set a brief
    // direct goal a few metres off the door, then release to normal AI next time.
    if (ped._emerge) {
      ped._emerge = false; ped._goalKind = null;
      const home = ped._home || ped._digs;
      const door = home && home.building && home.building.door;
      if (door) {
        // outward from the door (door.nx/nz is the INWARD normal) a few metres.
        const ox = door.nx != null ? -door.nx : (ped.pos.x - door.x);
        const oz = door.nz != null ? -door.nz : (ped.pos.z - door.z);
        const m = Math.hypot(ox, oz) || 1;
        const gx = ped.pos.x + (ox / m) * (4 + rng() * 3), gz = ped.pos.z + (oz / m) * (4 + rng() * 3);
        ped.finalGoal = { x: gx, z: gz };
        ped.path = [ped.finalGoal];
        ped.target.set(gx, 0, gz);
        ped.pause = 0.2 + rng() * 0.5;
        ped.state = "walk";
        return;
      }
      // no door → nothing to emerge from; fall through to a normal goal.
    }
    // OFFICE COMMUTER (SCHED-1): a place-spawned office worker (ped._claimDesk)
    // ends up SEATED at a real desk via the existing officejobs plumbing rather
    // than milling — reuse cityClaimDesk (don't reinvent seating). One-shot: the
    // sit-routing in move() (finalGoal.sitDesk) carries it the rest of the way.
    if (ped._claimDesk && CBZ.cityClaimDesk && (dayPhase() === "morning" || dayPhase() === "work")) {
      const desk = CBZ.cityClaimDesk(ped);
      if (desk) {
        ped._claimDesk = false;
        ped.finalGoal = { x: desk.x, z: desk.z, sitDesk: true, anchor: desk };
        const dGoal = Math.hypot(desk.x - ped.pos.x, desk.z - ped.pos.z);
        if (dGoal > A.step * 0.9) {
          ped.path = CBZ.cityByCorners(ped.pos.x, ped.pos.z, ped.finalGoal, A);
        } else ped.path = [ped.finalGoal];
        ped.target.set(ped.path[0].x, 0, ped.path[0].z);
        ped.pause = 0.3 + rng() * 0.8;
        ped.state = "walk";
        return;
      }
    }
    const r = rng();
    // a flavour-role destination first (jogger laps / busker stage / tourist
    // landmark / panhandler corner / watcher near a cop); falls through to the
    // day-schedule, then the generic random roll. Roles only win some of the time
    // so they still keep the commute rhythm and don't feel on rails.
    let goal = (rng() < 0.7 ? roleGoal(ped, A) : null);
    if (!goal) goal = scheduledGoal(ped, A);     // try a time-of-day destination
    if (!goal) {
      const shop = r < 0.25 ? lotNear(A.shopLots, ped, 220, openDoor) : null, lot = !shop && r < 0.4 ? lotNear(A.lots, ped, 160) : null;
      if (shop) goal = { x: shop.building.door.x, z: shop.building.door.z, enter: true };
      else if (lot && lot.cx != null) goal = { x: lot.cx + (rng() - 0.5) * (lot.w || 6), z: lot.cz + (rng() - 0.5) * (lot.d || lot.w || 6) };
      else goal = stroll(ped, A, 200);
    }
    // (not where a bomb fell or a house came down: law.js cityDreadAt)
    for (let i = 0; i < 4 && goal && CBZ.cityDreadAt && !ped.gang && CBZ.cityDreadAt(goal.x, goal.z, null); i++) goal = stroll(ped, A, 220) || goal;
    ped.finalGoal = goal;
    // 2-hop route: cross at the nearest intersection first if the goal is far
    // (the junctions are the downtown grid's alone: a resident of any other town walks straight to it, aigoals.js routeTo)
    const dGoal = Math.hypot(goal.x - ped.pos.x, goal.z - ped.pos.z), inGrid = (p) => p.x > A.minX - 20 && p.x < A.maxX + 20 && p.z > A.minZ - 20 && p.z < A.maxZ + 20;
    if (dGoal > 14 && inGrid(goal) && inGrid(ped.pos)) {
      ped.path = CBZ.cityByCorners(ped.pos.x, ped.pos.z, goal, A);
    } else ped.path = [goal];
    if (goal.inn) ped.path.push(goal.inn);
    ped.target.set(ped.path[0].x, 0, ped.path[0].z);
    ped.pause = 0.5 + rng() * 2;
  }

  // ---- COMPANION brain: recruited crew that travels with you (Minecraft-dog
  //      style — close by, not glued), and shoots threats to defend you. ----
  function companionFollowPoint(ped, P) {
    const dx = ped.pos.x - P.pos.x, dz = ped.pos.z - P.pos.z, d = Math.hypot(dx, dz) || 1;
    return { x: P.pos.x + (dx / d) * 3.4, z: P.pos.z + (dz / d) * 3.4 };   // hold ~3.4m off you
  }
  function companionThreat(ped) {
    const P = CBZ.player, PA = CBZ.city.playerActor;
    // SIC: the man you pointed him at (city/boarding.js orderOn "sic")
    const sic = ped._sicOn;
    if (sic && !sic.dead && !(sic.ko > 0) && !sic.surrender) return sic;
    let best = null, bd = 26 * 26;
    if ((g.wanted | 0) >= 1 && CBZ.cityCops) {                 // cops, while you're wanted
      for (const c of CBZ.cityCops) { if (c.dead || c.ko > 0) continue; const dx = c.pos.x - ped.pos.x, dz = c.pos.z - ped.pos.z, dd = dx * dx + dz * dz; if (dd < bd) { bd = dd; best = c; } }
    }
    for (const p of CBZ.cityPeds) {                            // anyone attacking YOU
      if (p.dead || p === ped || p.recruited) continue;
      if (p.rage === PA || p.rage === P) { const dx = p.pos.x - ped.pos.x, dz = p.pos.z - ped.pos.z, dd = dx * dx + dz * dz; if (dd < bd) { bd = dd; best = p; } }
    }
    return best;
  }
  function companionThink(ped, dt, active) {
    const P = CBZ.player;
    // BOARDING / ORDERS OWN THE BODY (city/boarding.js). A companion walking to
    // a car door, sitting in a seat, holding a spot you told him to hold or
    // hauling a duffel is not "following you" — and the old radial hold would
    // fight every one of those for `target` at 15 Hz. One line, feature-
    // detected: with boarding.js absent this reads exactly as it always did.
    if (CBZ.boardingHolds && CBZ.boardingHolds(ped)) return;
    ped.fear = 0; ped.alarmed = 0; ped.surrender = false; ped.rage = null;   // never panic/flee
    // (he carries what he came with or what you gave him: whoever followed you had a pistol in his hand a moment later, a date too, and to
    // give a man a gun meant nothing)
    if (ped.armed && ped.ammo < 6) ped.ammo = 999;                          // crew never runs dry (they're on payroll)
    if (!P || P.dead) { ped.state = "walk"; ped.target.set(ped.pos.x, 0, ped.pos.z); ped.path = null; return; }
    const threat = companionThreat(ped);
    // THE CREW HAS NERVE TOO (brain morale, group "crew:player"): lose enough
    // of your people and a shaky one stops trading shots and falls back
    // behind you, out of the line — until the fight turns (the brain's rally
    // band) or it ends. Payroll buys loyalty, not immortality.
    if (threat && !threat.dead && CBZ.cityBrain && CBZ.cityBrain.broken(ped)) {
      const ax = P.pos.x - threat.pos.x, az = P.pos.z - threat.pos.z, al = Math.hypot(ax, az) || 1;
      ped.state = "flee"; ped.path = null;
      ped.target.set(P.pos.x + (ax / al) * 7, 0, P.pos.z + (az / al) * 7);
      if (!ped._routSaid) { ped._routSaid = true; if (CBZ.citySay) CBZ.citySay(ped, "Too many. Back up!", null, 2.2); }
      return;
    }
    ped._routSaid = false;
    if (threat && !threat.dead) {
      ped.state = "walk";
      faceTo(ped, threat.pos.x, threat.pos.z, 1.5);
      const d = Math.hypot(threat.pos.x - ped.pos.x, threat.pos.z - ped.pos.z);
      const off = ped.armed ? 13 : 1.3;                          // with a gun he closes to ~13 m, then holds and fires; with his hands he goes up to him
      ped.target.set(d > off ? threat.pos.x : ped.pos.x, 0, d > off ? threat.pos.z : ped.pos.z);
      // your crew fights with the same competence model everyone else does —
      // posture writes the cover/standoff point over the plain hold above.
      if (CBZ.combatIQ && CBZ.combatIQ.posture && CBZ.CONFIG.NPC_COMBAT_IQ !== false && ped.armed) {
        CBZ.combatIQ.posture(ped, threat, dt);
      }
      npcAttack(ped, threat, dt);
      // STOP TO SHOOT applies to the payroll too (combat_iq 3c): mid-burst, or
      // planted on the position posture just committed, a companion freezes
      // its feet instead of strafing through its own tracer stream. Writing
      // the goal onto the body is the companion-safe way to halt — move()'s
      // fight branch (and its speed gate) never runs for a state-held 'walk'.
      if (CBZ.combatIQ && CBZ.combatIQ.moveGate && ped.armed) {
        const mg = CBZ.combatIQ.moveGate(ped, threat, d, "fire");
        if (mg && mg.halt) ped.target.set(ped.pos.x, 0, ped.pos.z);
      }
    } else {
      ped.state = "walk";
      const d = Math.hypot(P.pos.x - ped.pos.x, P.pos.z - ped.pos.z);
      /* THE CATCH-UP WARP, AND WHY IT IS NO LONGER ALLOWED TO LAND ON YOU.
         This was `ped.pos.set(P.pos.x + 3, 0, P.pos.z)` — three metres from
         the player, unconditionally. While you DRIVE, `P.pos` is the car's
         position, so a crew member who fell behind rematerialised inside the
         car you were sitting in, in full view, every time. That is one of the
         three things the owner filmed as "glitch into car".
         Two rules now: never while the player is in a vehicle at all (get in
         properly, through city/boarding.js, or stay where you are and follow),
         and never inside the padded screen projection — `npcTransitionSafe` is
         the shared contract for "the player could watch this happen" and it is
         strictly stronger than a yaw cone. A refused warp simply retries. */
      if (d > 60 && !P.driving && !P._aircraft) {
        const wx = P.pos.x + 3, wz = P.pos.z;
        const safe = (CBZ.npcTransitionSafe ? CBZ.npcTransitionSafe(wx, wz) : true) && (!CBZ.unseen || CBZ.unseen(ped.pos));
        if (safe) { ped.pos.set(wx, 0, wz); if (CBZ.bodyTeleported) CBZ.bodyTeleported(ped); }
      }
      if (d > 4.5) { const fp = companionFollowPoint(ped, P); ped.target.set(fp.x, 0, fp.z); }
      else { ped.target.set(ped.pos.x, 0, ped.pos.z); faceTo(ped, P.pos.x, P.pos.z, 1.5); }
    }
    ped.path = null;
  }
  CBZ.cityCompanionThink = companionThink;

  // ============================================================
  //  WITNESS REPORTING — the ONLY path to a wanted level. wanted.js tags
  //  nearby peds (witnessSev/witnessType/mem=playerActor) when YOU commit a
  //  crime; this code decides whether each tagged ped actually SNITCHES, and if
  //  so makes them physically pull a phone (a timer + a visible tell) OR RUN to
  //  the nearest cop. Only on completion do we call cityReport(). Kill or scare
  //  the reporter before it lands and the report never happens (RDR2-style).
  // ============================================================

  // The floating phone/snitch emoji that used to hover over a reporting ped's
  // head was a fourth-wall break (the only hovering text allowed in-world is the
  // Lv.N level/title head tag). It's gone — the snitch BEHAVIOR (running to a cop
  // or standing to dial) reads on its own. Kept as a no-op so every call site +
  // the clearTell teardown stay valid without touching the report logic.
  function showTell(ped, emoji) { /* no floating emoji over heads — fourth wall */ }
  function clearTell(ped) {
    if (ped.phoneSprite) { if (ped.phoneSprite.parent) ped.phoneSprite.parent.remove(ped.phoneSprite); ped.phoneSprite = null; }
  }

  // ============================================================
  //  GESTURE LEGIBILITY — one raised arm is FOUR different sentences on this
  //  street: dialing 911, filming you, pointing you out to an officer, saying
  //  hello to a friend. From ten metres they were the same silhouette, because
  //  none of them CARRIED its meaning — nothing in the hand, nothing in the
  //  body, nothing aimed at anybody. A gesture whose meaning you have to be
  //  told is a gesture that isn't there.
  //
  //  This flag owns three answers, and they are all physical rather than
  //  cosmetic: a phone that EXISTS in the dialing hand (so the arm is holding
  //  something, not saluting), a snitch who gives you his SHOULDER while he
  //  talks to the operator and checks back over it (which is what a person
  //  reporting you actually does with their body), and a point-out that keeps
  //  its aim on you for as long as the arm is out (a point that drifts off
  //  mid-sentence is a man with a sore shoulder).
  //
  //  OFF = the exact arm rotations that shipped, no prop ever built, no facing
  //  ever written. One-line revert.
  // ============================================================
  if (CBZ.CONFIG && CBZ.CONFIG.CITY_GESTURE_LEGIBILITY == null) CBZ.CONFIG.CITY_GESTURE_LEGIBILITY = true;
  function legible() { return !CBZ.CONFIG || CBZ.CONFIG.CITY_GESTURE_LEGIBILITY !== false; }

  // HEAD YAW IS A SHARED CHANNEL. systems/reactions.js (hyOff) and
  // systems/facial.js (addYaw) both ADD their offset and subtract the same
  // number back; anybody who assigns it absolutely bakes a permanent crick into
  // whoever wrote it last. So the snitch's glance rides its own booked offset
  // under the same contract — add ours, remember ours, back ours out.
  // The booked offset remembers WHICH neck it was added to, so a rig that gets
  // rebuilt under us can never be handed a refund it was never charged — the
  // old head goes to the garbage collector wearing the crick, which is the only
  // place a crick is free. `_glanceNk` is dropped the moment the offset is zero,
  // so we never hold a disposed node alive.
  function glanceAt(ped, want) {
    const nk = ped.char && ped.char.neck;
    if (!nk) { ped._glanceY = 0; ped._glanceNk = null; return; }
    if (ped._glanceY && ped._glanceNk === nk) nk.rotation.y -= ped._glanceY;
    ped._glanceY = want || 0;
    ped._glanceNk = ped._glanceY ? nk : null;
    if (ped._glanceY) nk.rotation.y += ped._glanceY;
  }

  // nearest live cop to a point (for run-to-report)
  function nearestCop(x, z, maxd) {
    let best = null, bd = (maxd || 200) * (maxd || 200);
    const cops = CBZ.cityCops || [];
    for (let i = 0; i < cops.length; i++) { const c = cops[i]; if (c.dead) continue; const dd = (c.pos.x - x) * (c.pos.x - x) + (c.pos.z - z) * (c.pos.z - z); if (dd < bd) { bd = dd; best = c; } }
    return best;
  }

  // THE WITNESS PIPELINE IS CBZ.brain's (city/brain_city.js). Who saw it, who
  // calls, when the call lands and whether the player can still stop it are
  // decided there: social.crime picks the witnesses by sight and hearing, the
  // city's omerta thins the callers, brain_city shows the call (phone at the
  // ear, shoulder turned / a run to the nearest cop) and the brain's onReport
  // is the landing the CITY LAW router turns into stars. What stays HERE is
  // the body: the gesture teardown every stopped or landed call runs.
  function endReportVisual(ped) {
    ped.reportState = null; ped.reportTarget = null; ped.reportT = 0; ped._vendetta = false;
    clearTell(ped);
    glanceAt(ped, 0);         // give the head back (booked additive channel)
  }
  CBZ.cityEndReportVisual = endReportVisual;
  // stop a call: scared off, knocked out, killed, grabbed. Silences the brain's
  // witness too, so a stopped call can never land later.
  function cancelReport(ped) {
    if (CBZ.cityBrain) CBZ.cityBrain.cancelWitness(ped, "stopped");
    if (ped.reportState) endReportVisual(ped);
  }
  CBZ.cityCancelReport = cancelReport;   // combat.js can stop a snitch by force

  // ============================================================
  //  UNIVERSAL REACTIVITY — a believable, emergent reaction to the PLAYER, so the
  //  city isn't a ghost world of dumb walkers. Only fires for a calm-ish nearby
  //  ped that ISN'T already fleeing/fighting/guarding/reporting. Picks ONE intent
  //  from a personality+context spectrum and drives it into existing states:
  //    KILL (rage) · BEAT-DOWN (fists rage) · STEAL/pickpocket (sneak→lift cash) ·
  //    WORK-for-you (walk up + offer) · TRADE/barter (buy/sell/swap an item) ·
  //    DEAL/drugs (product, not goods) · TALK/favor · FLEE · IGNORE.
  //  UTILITY-SCORED (IAUS-style, matching aigoals.js' need-scoring shape): every
  //  candidate verb gets ONE cheap consideration score from personality (aggr/
  //  archetype/snitch) × gang stance × ped.relPlayer (fear/grudge/loyalty/respect)
  //  × opportunity (distance/cash/hot), then we weighted-pick among the top few —
  //  same DECISION SHAPE as the old if-chain, just scored instead of sequential,
  //  so a strong personality fit can win even if it isn't first in some fixed
  //  order. Cheap: a handful of multiplies per ped per decision tick (reactCD
  //  gates how often this runs at all — never per frame).
  // ============================================================
  function citySayBark(ped, txt, secs) {
    // a brief player-facing line over the ped's own head (CBZ.speech via
    // citySay); throttled by the caller via reactCD. No HUD fallback.
    if (CBZ.citySay && ped && ped.group) CBZ.citySay(ped, txt, null, secs || 2.4);
  }
  // the line comes from the ONE book (city/read.js cityLine): what just
  // happened, who they are, who you are, what you did to them, the hour.
  function sayTopic(ped, topic, secs) {
    const s = CBZ.cityLine ? CBZ.cityLine(ped, topic) : null;
    if (s) citySayBark(ped, s, secs);
  }
  // a ped that reached the player wants your money. A hard or armed one MUGS
  // you: the demand ladder (city/ladder.js) — "Give me your money." -> "Don't
  // make me pull my gun." (only if he has one) / "I'll beat your ass." ->
  // the gun comes out / he squares up -> he shoots or swings. You answer
  // with what you do: pay him (a decision on him), walk off, run, swing,
  // draw. A soft one is a pickpocket: the lift and the bolt.
  function pedSteal(ped) {
    const B = A0();
    if (CBZ.cityLadder && (ped.armed || ped._holster || ped.aggr >= (B.bold || 0.5)) && (g.cash | 0) > 0) {
      if (CBZ.cityLadder.begin(ped, "rob", {})) { ped.reactCD = 12; return; }
    }
    const P = CBZ.player;
    const have = g.cash | 0;
    const take = Math.max(5, Math.min(have, 15 + ((rng() * 60) | 0)));
    if (take > 0 && CBZ.city) { CBZ.city.addCash(-take); ped.cash = (ped.cash || 0) + take; }
    ped.stoleT = 0;
    // (somebody saw it, or nobody did, and then he finds out by himself)
    if (CBZ.cityGangWord) CBZ.cityGangWord({ street: "Hey! He's got your money!", r: 11 });
    if (CBZ.sfx) CBZ.sfx("coin");
    // now they BOLT with your money; chase them down to get it back
    ped.state = "flee"; fleeFrom(ped, P.pos.x, P.pos.z); ped.reactCD = 8;
    ped.snitch = Math.min(ped.snitch, 0.1);   // a thief won't also call the cops on you
  }
  // TRADE / barter — the GENERIC street swap, distinct from DEAL (which is always
  // drugs, see goDeal/pedDealOffer-style flavour below): an ordinary vendor-ish or
  // opportunist civilian offers to buy something off you, sell you something they're
  // carrying, or — if both sides have goods — swap. Hooks the existing economy
  // (CBZ.cityEcon — the same ITEMS/valuables/loot vocabulary cityRobPed/rollDeadLoot
  // already use), so it's real inventory movement, not a flavour-text no-op. Fully
  // guarded: a no-op (graceful bail) if cityEcon isn't loaded.
  /* HE ASKS. It used to be done before a word was said: a passer-by walked up, and the
     player had bought his telephone for every dollar he had on him (the price was "what
     you carry, if that is less"), or had sold his own watch to somebody who paid with
     money he did not have. Forty dollars to nothing at a bus stop; forty to four hundred
     at a red light. Now he names the thing and the price, and it is a button on him (the
     bar by the thumb, `offer`): it is taken or it is left, and he walks on. What he pays
     with is his own. */
  // once by day and once by night, from anybody at all: three people within ten minutes had a telephone to sell him
  let _tradeAt = -1;
  function tradeSlot() { return (CBZ.dayCount ? CBZ.dayCount() | 0 : 0) * 2 + ((CBZ.nightAmount || 0) > 0.5 ? 1 : 0); }
  function pedTrade(ped) {
    const econ = CBZ.cityEcon;
    if (_tradeAt === tradeSlot()) { ped.reactCD = Math.max(ped.reactCD || 0, 30); return; }
    if (!econ) { sayTopic(ped, "tapped", 1.4); ped.reactCD = Math.max(ped.reactCD, 6); return; }
    ped.reactCD = 16 + rng() * 10;
    ped._swap = null;
    const P = CBZ.player, I = CBZ.interactions, cash = g.cash | 0;
    if (!I || !I.registerFor || (P && P.driving)) return;
    // what THEY carry that's tradeable (the same pool a robbery would take)
    const theirs = [];
    if (ped.loot) theirs.push(ped.loot);
    for (const v of ped.valuables || []) if (v) theirs.push(v);
    // and what you carry that they might want
    const haveInv = g.cityInv || {};
    let want = null;
    for (const k in haveInv) {
      const it = haveInv[k] > 0 && econ.ITEMS && econ.ITEMS[k];
      if (it && (it.tag === "valuable" || it.tag === "wearable" || it.tag === "tool")) { want = k; break; }
    }
    let S = null;
    if (theirs.length && (!want || rng() < 0.5)) {
      const item = theirs[(rng() * theirs.length) | 0];
      const ask = Math.max(10, Math.round((econ.buyPrice ? econ.buyPrice(item) : 40) * (0.55 + rng() * 0.35)));
      if (ask <= cash) S = { item: item, n: ask, his: true };            // (he can see what somebody has not got)
    } else if (want) {
      const it = econ.ITEMS[want];
      const offer = Math.max(5, Math.round((econ.sellPrice ? econ.sellPrice(want) : (it.value || 20) * 0.45) * (0.7 + rng() * 0.3)));
      const n = Math.min(offer, ped.cash | 0);
      if (n >= 5 && n >= offer * 0.5) S = { item: want, n: n, his: false };
    }
    if (!S) return;
    _tradeAt = tradeSlot();
    ped._swap = S; ped.offersSwap = 10; ped.pause = Math.max(ped.pause || 0, 9);
    citySayBark(ped, S.his ? S.item + ". $" + S.n + ", and it is yours." : "That " + S.item + " of yours. I give you $" + S.n + ".", 4);
    if (ped._swapWired) return;
    ped._swapWired = true;
    I.registerFor(ped, { id: "ped-swap", slot: "e", prio: 60, offer: true, say: true,
      label: function (q) { const o = q._swap; return !o ? "" : (o.his ? "Buy $" : "Sell $") + o.n; },
      canShow: function (q) { const o = q._swap; return !!o && (q.offersSwap || 0) > 0 && !q.dead && !(q.ko > 0) && !q.rage && (!o.his || (g.cash | 0) >= o.n); },
      onSelect: function (q) { const o = q._swap; q._swap = null; if (o) swap(q, o); } });
  }
  function swap(ped, o) {
    const econ = CBZ.cityEcon; if (!econ || !CBZ.city) return false;
    if (o.his) {
      const k = (ped.valuables || []).indexOf(o.item);
      if (ped.loot !== o.item && k < 0) return false;                     // (somebody else has had it off him since)
      if (!CBZ.city.spend(o.n)) return false;
      if (ped.loot === o.item) ped.loot = null; else ped.valuables.splice(k, 1);
      econ.add(o.item, 1); ped.cash = (ped.cash || 0) + o.n;
      CBZ.city.note("Bought " + o.item + " off " + (ped.name || "a local") + " for $" + o.n, 2);
    } else {
      if ((ped.cash | 0) < o.n || !econ.take(o.item, 1)) return false;
      ped.cash -= o.n; (ped.valuables || (ped.valuables = [])).push(o.item);
      CBZ.city.addCash(o.n);
      CBZ.city.note("Sold " + o.item + " to " + (ped.name || "a local") + " for $" + o.n, 2);
    }
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.cityRelShift) CBZ.cityRelShift(ped, "greeted", 1);
    return true;
  }

  // ---- VIOLENT TELEGRAPH (the "tell"): KILL/BEAT-DOWN no longer convert
  // straight to ped.state="fight" in one frame — that read as an instant
  // ambush. Instead a short 0.3-0.6s wind-up plays first: the ped squares up
  // (poseAimBack — the same gun-arm-levelled pose the gunpoint sweep already
  // uses), barks a hostile line, and HOLDS at range in "confront" (closes in
  // if still far, but doesn't throw a punch / open fire yet) — readable as a
  // deliberate personality decision instead of a sucker-punch. tickViolentWindup
  // (called every think()) counts it down and commits to the real "fight"
  // state (+ ped.rage) once it elapses. A windup ped that takes damage or
  // loses its target along the way just falls through to the normal hurt/rage
  // handling next frame — nothing here can leave a ped stuck.
  // (The field is `_squareUp`, not `_windup`: that one is the fist cocked back, a time, in combat.js and combat_iq.js. While the two
  // had one name, whoever had once swung at you was left with -0.05 in it, "squaring up" for ever: he ran away with you as his goal.)
  function beginViolentWindup(ped, kind) {
    ped._squareUp = kind;                          // "kill" | "beat"
    ped._squareUpT = 0.3 + rng() * 0.3;             // 0.3-0.6s tell
    ped.state = "confront";
    ped.target.set(CBZ.player.pos.x, 0, CBZ.player.pos.z);
    ped.poseAimBack = ped.armed || kind === "kill";   // weapon-draw / squared-up posture
    ped.reactCD = kind === "kill" ? 9 : 7;
    sayTopic(ped, kind === "kill" ? "windupKill" : "windupBeat", 1.6);
  }
  // ticked from think() every frame a windup is live (cheap: a couple of field
  // writes; the actual commit only happens once when the timer crosses zero).
  function tickViolentWindup(ped, dt) {
    if (!ped._squareUp) return false;
    const P = CBZ.player;
    if (P.dead || !ped.target || youAreTheVictim()) { ped._squareUp = null; ped.poseAimBack = false; return false; }
    // you drew while he was squaring up to beat you: fists do not walk at a gun
    if (ped._squareUp === "beat" && !(ped.armed || ped._holster) && CBZ.cityHasGun && CBZ.cityHasGun()) {
      ped._squareUp = null; ped.poseAimBack = false; ped.reactCD = 8;
      ped.state = "flee"; fleeFrom(ped, P.pos.x, P.pos.z);
      return true;
    }
    ped.target.set(P.pos.x, 0, P.pos.z);
    faceTo(ped, P.pos.x, P.pos.z, 1.5);
    const d = Math.hypot(P.pos.x - ped.pos.x, P.pos.z - ped.pos.z);
    // a beat-down windup walks in close; a kill windup squares up where it stands
    // (it likely already has the range — armed peds don't need to close).
    ped.speed = (ped._squareUp === "beat" && d > 2.2) ? ped.baseSpeed * 1.4 : 0;
    ped._squareUpT -= dt;
    if (ped._squareUpT <= 0 || d > 18) {            // timer's up, or they bolted — commit/abort
      const kind = ped._squareUp; ped._squareUp = null; ped.poseAimBack = false;
      if (d > 18) { ped.state = "walk"; return true; }   // lost them — stand down quietly
      ped.rage = CBZ.city.playerActor; ped.state = "fight";
      if (kind === "beat" && CBZ.cityNpcOffense) CBZ.cityNpcOffense(ped, 12, "assault");
      return true;
    }
    return true;
  }

  // returns true if a reaction was chosen (think() should return immediately).
  /* WHO IS DOING IT TO WHOM. A man being robbed, beaten or lying knocked out in
     the street is not somebody to pick a quarrel with, sell to, or shoot: what a
     bystander does about it is a witness's answer to the men doing it
     (city/nightstreet.js names them to cityTagWitnesses). A passer-by with a
     rifle opened fire on the VICTIM of a mugging: the verbs below read the
     player's distance and nothing about his situation. Asked by everybody near
     you, so the answer is kept for a quarter of a second. */
  let _vicT = -1e9, _vic = false;
  function youAreTheVictim() {
    const t = CBZ.now || 0;
    if (t - _vicT < 250 && t >= _vicT) return _vic;
    _vicT = t;
    const k = CBZ.nightStreet && CBZ.nightStreet.pack ? CBZ.nightStreet.pack() : null, V = CBZ.vitals, st = V && V.state ? V.state(CBZ.player) : "ok";
    _vic = !!(k && (k.state === "scene" || k.state === "beat" || k.state === "take")) || st === "ko" || st === "down";
    return _vic;
  }
  CBZ.cityYouAreTheVictim = youAreTheVictim;
  /* THIS IS NO MOMENT. Nor is there anything to ask, to sell or to say to a man who stands where they are shooting, or were a moment ago
     (city/law.js cityQuiet). Everybody who comes up to him with something of his own asks this. */
  const noTime = CBZ.cityNoTime = function () { return youAreTheVictim() || !!(CBZ.cityQuiet && !CBZ.cityQuiet()); };
  /* HOW OFTEN ANYBODY COMES UP TO HIM AT ALL. Everybody on the street threw his own dice, with twenty seconds' rest for himself and none for
     the street: in a minute and a half five people asked a man who was only walking about whether he was hiring, twenty more set out to,
     children among them, and others walked up, looked at him and went away again. So the street has one memory: whoever offers or wants
     something of each kind comes once by day and once by night, work once in a day and only to a man with a name, and never two of
     them within two and a half minutes. Who has a reason of his own (a grudge, a war, a provocation) does not ask this. */
  const CAME = {}; let cameAt = -1e9;
  function mayCome(kind) { const t = CBZ.now || 0, s = kind === "work" ? (CBZ.dayCount ? CBZ.dayCount() | 0 : 0) * 2 : tradeSlot(); return CAME[kind] !== s && !(t - cameAt < 150000 && t >= cameAt) && !ear.who() && !(kind !== "want" && CBZ.wants && CBZ.wants.at()); }
  function comes(kind, ped) { if (ped) ear.take(ped, 12); CAME[kind] = kind === "work" ? (CBZ.dayCount ? CBZ.dayCount() | 0 : 0) * 2 : tradeSlot(); cameAt = CBZ.now || 0; }
  CBZ.cityCameNot = function (kind) { delete CAME[kind]; };          // (he set out and came to nothing: it is still to come)
  CBZ.cityMayCome = function (kind, take, ped) { if (!mayCome(kind)) return false; if (take) comes(kind, ped); return true; };
  /* ONE AT A TIME. A woman came up to him to have her husband killed, a man three metres off began to talk of a parcel in the same second, and the
     buttons were his. Whoever is on his way to him with something to say, or stands there for his answer, has his ear till he is through: nobody
     else begins, and what stands by the thumb is his. take(p, secs), drop(p), who() (city/firstpeople.js hears). */
  const EAR = { p: null, till: 0 }, ear = CBZ.cityEar = {
    take: function (p, secs) { EAR.p = p; EAR.till = (CBZ.now || 0) + (secs || 2) * 1000; }, drop: function (p) { if (!p || EAR.p === p) EAR.p = null; },
    who: function () { const p = EAR.p, P = CBZ.player; if (p && ((CBZ.now || 0) > EAR.till || p.dead || p.ko > 0 || p.rage || !p.pos || !P || !P.pos || Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) > 120)) EAR.p = null; return EAR.p; } };
  function reactToPlayer(ped, dpl, playerArmed, bnd) {
    const P = CBZ.player, B = A0();
    if (P.dead || noTime()) { ped.approach = null; ped.wantsWork = 0; return false; }
    // The street's own ideas (a beating, a lifted wallet, "You hiring?") are for the street. One of a crowd is there for something else, and nobody asks a
    // man for work whom others have by the arms. (Page, storm7: put out of office alive, and beaten to death a quarter of a minute later by a woman of the
    // crowd who had taken him for a passer-by; and "I can drive. I can keep quiet." on his own doorstep.) Whoever he hits still hits back: struck().
    // Nor does whoever has a part of his own: a man on his post, in a uniform, at his work. (A shop's guard left his door to sell a passer-by his own telephone,
    // and an agent of the Secret Service offered the President seventeen dollars for his torch.) A crew's sentry is hostile by his own rules (below).
    const own = ped._part || (!ped.gang && (ped._post || ped.guard && ped.kind === "security")) || ped._occupySrc || ped._occupyGarrison || ped._protUnit || ped._order || ped._presStaff || ped._presOfficer ||
      ped._hisOwn || ped.organization || ped.milRank || ped._venueStaff || ped.vendor || stateMan(ped);
    if (ped._mob || ped._stormer || own || (CBZ.verbs && CBZ.verbs.playerHeld && CBZ.verbs.playerHeld())) { ped.approach = null; ped._squareUp = null; return false; }
    // a reaction "intent" already in flight: an approacher walking up to you.
    // (runs even on cooldown — the cooldown only gates picking a NEW intent.)
    if (ped.approach) {
      if (dpl > 16) { ped.approach = null; return false; }   // you walked off — drop it
      // a timid approacher (not here to BEAT you) bails if you suddenly draw a gun
      // and a man walking up to BEAT you with his fists does not keep walking
      // at a gun (CBZ.brain.threat: against a gun only a gun fights)
      if (playerArmed && (ped.approach === "beat" ? !(ped.armed || ped._holster) : ped.aggr < (B.crook || 0.72))) {
        ped.approach = null; ped.reactCD = 6; ped.state = "flee"; fleeFrom(ped, P.pos.x, P.pos.z); return true;
      }
      ped.path = null; ped.pause = 0;
      ped.target.set(P.pos.x, 0, P.pos.z); ped.state = "walk";
      faceTo(ped, P.pos.x, P.pos.z, 1.5);
      ped._approachT -= 0.12;
      if (dpl < 2.2 || ped._approachT <= 0) {
        const intent = ped.approach; ped.approach = null; ped.speed = 0;
        ped.reactCD = 5 + rng() * 5;
        if (dpl >= 2.6) { if (intent !== "beat") CAME[intent] = null; return true; }          // never reached you: gives up quietly, and another may come later
        if (intent === "steal") { pedSteal(ped); return true; }
        if (intent === "beat") { beginViolentWindup(ped, "beat"); return true; }
        if (intent === "work") {
          ped.wantsWork = 12;                 // interact.js can read this; bark either way
          sayTopic(ped, "askWork", 2.2);
          return true;
        }
        if (intent === "deal") {
          sayTopic(ped, "pitch", 2.2);
          ped.offersDeal = 10; return true;
        }
        if (intent === "trade") { pedTrade(ped); return true; }
        return true;
      }
      return true;
    }

    // ---- pick a fresh intent (one shot, then a short-ish cooldown — TUNING PASS:
    //      the old cooldowns (6-25s) + low per-roll odds (5-18%) made the spectrum
    //      "practically invisible" in normal play; shortened + the gate widened a
    //      touch so KILL/STEAL/WORK/DEAL/TRADE/TALK actually surface during a
    //      normal stroll without turning into spam — see the utility floor below). ----
    if (dpl > 15 || ped.reactCD > 0) return false;
    const hot = (g.wanted | 0) >= 1;
    const respect = g.respect || 0;
    const prov = provokedAtPlayer(ped);
    const r = rng();

    // ---- GANG / REPUTATION STANCE (the smarter read): resolve how this ped sees
    //      the player from gang allegiance, who they've killed, and reputation,
    //      and let the strongest stance pre-empt the generic talk/steal/deal. ----
    const host = gangHostility(ped);                 // -1 ally · 0 none · 1 rival · 2 war
    const standing = playerStandingWith(ped);        // earned rep with their crew
    const witnessedKill = ped.witnessType === "murder" && (ped.mem || ped.memWas) === CBZ.city.playerActor;

    // ---- THE STREET REMEMBERS (relationship web, social.js writes ped.relPlayer) ----
    const rel = ped.relPlayer;
    // AVOIDANCE: someone you've robbed/beaten/extorted SPOTS you and crosses the
    // street — a deliberate arc away from your line (not a panic flee), muttering.
    // Their people catch the warning and steer off too (cityStreetParts ripple) —
    // the street visibly parts around a known predator. Civilians only (a gang
    // member with a grudge resolves through the stance/ambush machinery instead);
    // the timid only — a bold grudge-holder would rather settle it (branches below).
    // thresholds sit against social.js's decay curves: fear>25 = the fresh-victim
    // window (fear cools ~1.6/s), grudge>20 reaches into the durable >30 band so a
    // man you robbed YESTERDAY still crosses the street; second-hand "warned" fear
    // (~5) never qualifies, so the ripple can't chain-react the whole block.
    if (rel && rel.seen && !ped.gang && (rel.fear > 25 || rel.grudge > 20) &&
        ped.aggr < (B.crook || 0.72) && r < 0.7) {
      ped.reactCD = 13 + rng() * 8;
      ped.path = null; ped.pause = 3; ped._notedT = 6;     // own the next few steps (no gawk/goal override)
      const im = dpl || 1, ax = (ped.pos.x - P.pos.x) / im, az = (ped.pos.z - P.pos.z) / im;
      const side = rng() < 0.5 ? 1 : -1;                   // pick a kerb to cross to
      ped.target.set(ped.pos.x + ax * 6 - az * side * 9, 0, ped.pos.z + az * 6 + ax * side * 9);
      ped.state = "walk";
      sayTopic(ped, "avoid", 2);
      if (CBZ.cityStreetParts) CBZ.cityStreetParts(ped);   // warn the people around them
      return true;
    }
    // RECOGNITION: someone who genuinely rates you (earned loyalty/respect, no
    // grudge) greets you by the name the street gave you — they know YOU; their
    // name you only learn by talking to them. Never mid-war with their set.
    if (rel && rel.seen && rel.grudge < 30 && (rel.loyalty > 45 || rel.respect > 55) &&
        host < 2 && dpl < 9 && r < 0.45) {
      ped.reactCD = 16 + rng() * 10;
      ped.pause = Math.max(ped.pause, 0.8 + rng() * 0.7); ped.speed = 0;
      faceTo(ped, P.pos.x, P.pos.z, 1.5);
      // a nod from somebody who rates you: the stop and the look ARE the hello
      if (CBZ.cityRelShift) CBZ.cityRelShift(ped, "greeted", 1);
      return true;
    }
    // HOSTILE CHARGE: a gang member whose crew you rival/war with, or whose blood
    // you've spilled (provoke + witnessed your murder), squares up and attacks —
    // a war reads louder (lower aggression needed, won't bail). Charges with fists
    // if unarmed; opens fire if strapped. Won't melee-charge a drawn gun unarmed.
    if (host >= 1 && ped.aggr >= (B.bold || 0.5) && dpl < 12) {
      const grievance = host === 2 || prov > 0.3 || witnessedKill;   // a reason to start it
      const willMelee = ped.armed || (!playerArmed && ped.aggr >= (B.crook || 0.72));
      const odds = host === 2 ? 0.7 : 0.42;
      // at WAR nobody backs down; a mere rival still sizes you up first
      if (grievance && willMelee && r < odds &&
          (host === 2 || !CBZ.citySizeUp || CBZ.citySizeUp(ped, CBZ.city.playerActor))) {
        ped.rage = CBZ.city.playerActor; ped.state = "fight"; ped.reactCD = 10;
        if (ped.gang && CBZ.cityGangProvoke) CBZ.cityGangProvoke(ped.gang, host === 2 ? 0.3 : 0.15);
        sayTopic(ped, host === 2 ? "war" : "rival", 1.6);
        return true;
      }
    }
    // DEFER / RESPECT-BARK: a member of YOUR crew (or an allied one), or anyone
    // when you're a high-standing famous name, gives you props and stands down
    // instead of starting trouble. Never a fight; a quick nod, then a long CD.
    if (!ped.surrender && (host < 0 || standing >= 35 || respect >= 12) && dpl < 11) {
      const fam = host < 0;                          // your own / allied crew
      if (fam || r < 0.5) {                          // ambient peds only sometimes bark
        ped.reactCD = 12 + rng() * 8;
        faceTo(ped, P.pos.x, P.pos.z, 1.5);
        ped.pause = Math.max(ped.pause, 0.7 + rng() * 0.8); ped.speed = 0;
        return true;
      }
    }

    // ============================================================
    //  UTILITY-SCORED VERB PICK (IAUS-style — mirrors aigoals.js' assign()):
    //  every candidate gets ONE cheap "consideration" score (personality ×
    //  relationship × opportunity); we keep the candidates whose gate actually
    //  passed (e.g. STEAL needs you visibly loaded, DEAL needs a dealer ped),
    //  rank them, and weighted-pick among the top few — so the choice still
    //  FEELS personality-driven (a violent ped's KILL score dominates a meek
    //  ped's TALK score) without forcing a rigid first-match order. Each
    //  consideration's flat base term (the leading constant, e.g. KILL's 0.22)
    //  is the actual fix for the old "spectrum is invisible" tuning bug — these
    //  used to be independent ~5-18% coin-flips per branch (most rolls just
    //  failed silently); now they're SCORES that compete against whatever else
    //  qualified, so something fires far more often per opportunity window
    //  (reactCD still throttles how often we even get a window at all).
    // ------------------------------------------------------------
    const rel2 = ped.relPlayer;
    const fear2 = rel2 ? rel2.fear : 0, grudge2 = rel2 ? rel2.grudge : 0;
    const loyalty2 = rel2 ? rel2.loyalty : 0, respect2 = rel2 ? rel2.respect : 0;
    const cash = g.cash | 0;
    const cand = [];   // [name, score, weight-jitter applied already]

    // KILL: armed/violent ped with a reason — provoked gang, a hot armed threat
    // in their space, pure aggression, or a personal grudge — opens fire/charges.
    // ("with a reason" is the rule; `ped.armed` used to be one by itself, so any
    // violent stranger who happened to carry a gun opened fire on you for being
    // within twelve metres. Carrying it is how he does it, not why.)
    if (ped.aggr >= (B.violent || 0.85) && dpl < 12 && (prov > 0.2 || (hot && playerArmed) || grudge2 > 50 || (ped.armed && (playerArmed || grudge2 > 20 || host >= 1)))) {
      let s = 0.22 + ped.aggr * 0.5 + prov * 0.5 + grudge2 / 140 + (hot && playerArmed ? 0.2 : 0) + (ped.armed ? 0.12 : 0);
      s -= fear2 / 200;                              // even a killer hesitates if truly scared of you
      cand.push(["kill", Math.max(0, s) * (0.85 + rng() * 0.3)]);
    }
    // BEAT-DOWN: a crook with no gun fancies their chances against an UNARMED
    // player (won't melee-charge a drawn gun). Walks up, then throws hands.
    const grown = !ped.child && !(CBZ.cityIsChild && CBZ.cityIsChild(ped));
    if (ped.aggr >= (B.crook || 0.7) && !ped.armed && !playerArmed && dpl < 10 && grown && (grudge2 > 20 || prov > 0.2 || mayCome("beat")) &&
        (!CBZ.citySizeUp || CBZ.citySizeUp(ped, CBZ.city.playerActor))) {
      let s = 0.18 + (ped.aggr - (B.crook || 0.7)) * 1.6 + grudge2 / 160;
      s -= respect2 / 180;
      cand.push(["beat", Math.max(0, s) * (0.85 + rng() * 0.3)]);
    }
    // STEAL / pickpocket: an opportunist (light-fingered, not a fighter) sneaks up
    // to a DISTRACTED player and lifts cash — more tempting if you're visibly
    // loaded, less if they already fear/respect you (don't bite the hand).
    const opportunist = ped.snitch < 0.4 && ped.aggr < (B.crook || 0.7) && ped.aggr >= (B.flee || 0.3);
    if (opportunist && !ped.armed && !hot && cash > 25 && dpl < 9 && grown && mayCome("steal")) {
      let s = 0.14 + (cash > 1000 ? 0.18 : cash > 200 ? 0.1 : 0.04) + (1 - ped.snitch) * 0.12;
      s -= (fear2 + respect2) / 220;
      cand.push(["steal", Math.max(0, s) * (0.85 + rng() * 0.3)]);
    }
    // WORK FOR YOU: a have-respect-for-you, broke, willing soul offers to run
    // with you (you've made a name / have a gang). Walks up and pitches.
    const pgN = g.playerGang && g.playerGang.founded;
    if (!ped.gang && !ped.recruited && (respect >= 8 || pgN) && !(g.cityMembership) && ped.wealth < 0.5 && !hot && dpl < 10 && grown && mayCome("work")) {
      let s = 0.1 + Math.min(1, respect / 20) * 0.3 + (0.5 - ped.wealth) * 0.3 + loyalty2 / 150;
      cand.push(["work", Math.max(0, s) * (0.85 + rng() * 0.3)]);
    }
    // TRADE / barter: the generic street swap — a vendor-flavoured or just
    // ordinary opportunist civilian with goods (or wanting yours) sidles up.
    // Distinct from DEAL below (drugs only). Calmer opportunity gate than
    // STEAL (nobody needs to be "distracted" for an honest trade).
    const traderish = ped.archetype === "merchant" || ped.archetype === "hustler" ||
      (ped.snitch < 0.55 && ped.aggr < (B.crook || 0.7));
    if (traderish && grown && mayCome("trade") && _tradeAt !== tradeSlot() && !ped.vendor && !hot && dpl < 10 && (ped.loot || (ped.valuables && ped.valuables.length) || cash > 60)) {
      let s = 0.13 + (ped.archetype === "merchant" || ped.archetype === "hustler" ? 0.18 : 0) + loyalty2 / 200;
      cand.push(["trade", Math.max(0, s) * (0.85 + rng() * 0.3)]);
    }
    // DEAL / drugs: a dealer-ish ped sidles up to sell PRODUCT when you're not a threat.
    // (a street pitch: never on ground the world closed to the street — the
    // racing surface, the pit lane, an airside apron)
    if ((ped.archetype === "dealer" || ped.drugUser) && !hot && dpl < 9 && grown && mayCome("deal") &&
        !(CBZ.cityKeepOutAt && (CBZ.cityKeepOutAt(P.pos.x, P.pos.z, 0) || CBZ.cityKeepOutAt(ped.pos.x, ped.pos.z, 0)))) {
      let s = 0.16 + (ped.archetype === "dealer" ? 0.22 : 0.08);
      cand.push(["deal", Math.max(0, s) * (0.85 + rng() * 0.3)]);
    }
    if (!cand.length) return false;
    cand.sort((a, b) => b[1] - a[1]);
    // weighted-random among the top few (unpredictability — the strongest
    // personality fit usually wins, but not deterministically every time).
    const top = cand.slice(0, Math.min(3, cand.length));
    let wsum = 0; for (const c of top) wsum += c[1];
    if (wsum <= 0.04) return false;                  // nothing scored high enough to act on
    let roll = r * wsum, picked = top[0][0];
    for (const c of top) { roll -= c[1]; if (roll <= 0) { picked = c[0]; break; } }

    if (picked === "kill") {
      beginViolentWindup(ped, "kill");
      if (ped.gang && CBZ.cityGangProvoke) CBZ.cityGangProvoke(ped.gang, 0.2);
      return true;
    }
    if (picked === "beat") {
      ped.approach = "beat"; ped._approachT = 3.5; ped.reactCD = 7; comes("beat", ped);
      sayTopic(ped, "startBeat", 1.6);
      return true;
    }
    if (picked === "steal") {
      ped.approach = "steal"; ped._approachT = 4; ped.reactCD = 11; comes("steal", ped);
      return true;
    }
    if (picked === "work") {
      ped.approach = "work"; ped._approachT = 4; ped.reactCD = 20; comes("work", ped);
      return true;
    }
    if (picked === "trade") {
      ped.approach = "trade"; ped._approachT = 4; ped.reactCD = 15; comes("trade", ped);
      // WHAT THEY PITCH DEPENDS ON WHO YOU ARE (owner: "if I'm a hitman they
      // offer me jobs"). city/read.js sizes the pitch to the level gap and, if
      // the street knows you as somebody who takes work, offers work instead of
      // product. Falls back to the old flat line if read.js is absent.
      return true;
    }
    if (picked === "deal") {
      ped.approach = "deal"; ped._approachT = 4; ped.reactCD = 14; comes("deal", ped);
      return true;
    }
    return false;
  }

  // ============================================================
  //  LONE-WOLF RAMPAGE brain — a ped that SNAPPED into an active-shooter spree.
  //  Set ped.rampage = true (the director in aigoals.js does this rarely). From
  //  then on this owns the ped: it arms itself (its own gun, a dropped gun nearby,
  //  or fists/knife), keeps a hard self-wanted level so cops hunt it relentlessly,
  //  and relentlessly attacks the NEAREST living soul (civilian or cop) — killing
  //  as many as it can. It does NOT flee at low HP; it goes until it's put down.
  //  Reuses the existing violent plumbing (npcAttack, cityNpcOffense/npcWanted,
  //  cityPanic, cityTagWitnesses). Cheap: a bounded nearest-target scan on a per-ped
  //  rate timer (_rampT), and it leans on the same per-frame move() to carry it.
  // ============================================================
  function rampageThink(ped, dt, active) {
    if (ped.dead) { ped.rampage = false; return; }
    ped.surrender = false; ped.surrenderT = 0; ped.fear = 0;     // a rampager knows no fear
    ped.poseHandsUp = false; ped.poseAimBack = false;
    // ARM UP: pull its own gun, or grab a dropped one nearby, or commit to fists.
    if (!ped.armed && ped._pickingUp) return;      // his hand is on a gun already
    if (!ped.armed) {
      const di = nearestDrop(ped.pos.x, ped.pos.z, 22, {ped, y:ped.pos.y});
      if (di >= 0) {
        const d = CBZ.cityDrops[di];
        // close enough to scoop it up; else walk onto it (loot state carries the walk)
        if (Math.hypot(d.x - ped.pos.x, d.z - ped.pos.z) < 1.6) {
          pedTakeDrop(ped, di);
          return;
        } else { ped.state = "loot"; ped.target.set(d.x, 0, d.z); return; }
      } else if (!ped._rampArmed) {
        // no gun to be found → snaps with a blade/fists. Give it a pistol if the
        // roll said this one came strapped (the director biases armed picks); else
        // it brawls. Either way it keeps attacking with whatever it has.
        ped._rampArmed = 1;
        if (rng() < 0.5) { ped.armed = true; ped.weapon = "Pistol"; ped.ammo = 12 + ((rng() * 18) | 0); if (CBZ.syncActorWeapon) CBZ.syncActorWeapon(ped); }
      }
    }
    // keep the cops on it HARD (active-shooter response). cityNpcOffense raises its
    // npcWanted; re-poke it periodically so the heat never fully decays mid-spree.
    if ((ped._rampHeatT || 0) <= 0) {
      ped._rampHeatT = 2.5;
      if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(ped, 60, "active-shooter");
      if ((ped.npcWanted | 0) < 3) ped.npcWanted = 3;
    } else ped._rampHeatT -= dt;

    // TARGET the nearest living soul — civilian or cop — and bear down on them. Only
    // re-scan on the rate timer (cheap); keep charging the current target between.
    if (!ped.rage || ped.rage.dead || (ped._rampT || 0) <= 0) {
      ped._rampT = 0.4 + rng() * 0.4;
      const P = CBZ.player, PA = CBZ.city && CBZ.city.playerActor;
      // prefer the closest of: any nearby civilian/cop, or the player if right here
      let tgt = nearestActor(ped, 60, _naRampageVictim);
      if (P && !P.dead && PA) {
        const dP = Math.hypot(P.pos.x - ped.pos.x, P.pos.z - ped.pos.z);
        if (dP < 20 && (!tgt || dP < Math.hypot(tgt.pos.x - ped.pos.x, tgt.pos.z - ped.pos.z))) tgt = PA;
      }
      if (tgt) { ped.rage = tgt; }
    }
    if (ped.rage && !ped.rage.dead) {
      ped.state = "fight";
      ped.target.set(ped.rage.pos.x, 0, ped.rage.pos.z);
      // keep the street terrified + tagging witnesses around the shooter (active only,
      // bounded). This is what makes it read as a city-wide event the player can stop.
      if (active && (ped._rampPanicT || 0) <= 0) {
        ped._rampPanicT = 1.2;
        if (CBZ.cityPanic) CBZ.cityPanic(ped.pos.x, ped.pos.z, 1.4, ped);
        if (CBZ.cityTagWitnesses) CBZ.cityTagWitnesses(ped.pos.x, ped.pos.z, 80, "active-shooter", ped);   // HIS crime, not the player's
      } else if (ped._rampPanicT > 0) ped._rampPanicT -= dt;
    } else {
      // nobody in reach — prowl toward the densest part of the map (the centre) to
      // find more victims rather than standing still.
      ped.rage = null; ped.state = "walk";
      const A = pedArena();
      if (A && (!ped.path || !ped.path.length) && ped.pause <= 0) {
        const c = A.center || { x: 0, z: 0 };
        ped.target.set(c.x + (rng() - 0.5) * 40, 0, c.z + (rng() - 0.5) * 40);
        ped.pause = 0.3;
      }
    }
  }
  CBZ.cityRampageThink = rampageThink;   // exposed for the director to validate the hook

  // ---- NPC-on-NPC MUGGING (a real grab-and-go, not just a fistfight) ----------
  // WHY: "random people rob each other" has to MOVE money — a thief who snatches a
  // mark's wallet and BOLTS, leaving a robbed, frightened victim who carries a
  // GRUDGE. That's the seed of an emergent street feud (the victim may hunt the
  // thief back later via cityNpcGrudge), not a throwaway scuffle. Returns true if
  // the mug landed (the caller stops the close-and-brawl), false to keep closing.
  // Rate-limited by the caller's attackCD; gated to the active/near crowd upstream.
  function npcMug(att, victim) {
    if (!att || !victim || att.dead || victim.dead || victim === att) return false;
    if (victim.gang || victim.recruited || victim.controlled || victim.companion) return false; // don't shake down crew/escorts
    if (victim.robbed) return false;                                   // already taken — nothing left to grab
    const dx = victim.pos.x - att.pos.x, dz = victim.pos.z - att.pos.z;
    const d2 = dx * dx + dz * dz;
    if (d2 > 1.6 * 1.6) return false;                                  // not in arm's reach yet → keep closing
    // the SNATCH: take what's on them up to a quick-grab cap (a wallet, not the
    // whole bank). Even a broke mark loses face — set robbed so it can't repeat.
    const purse = victim.cash | 0;
    const grab = Math.min(purse, 40 + ((rng() * 120) | 0));
    if (grab > 0) { victim.cash = Math.max(0, purse - grab); att.cash = (att.cash || 0) + grab; }
    victim.robbed = true;
    victim.fear = Math.min(10, (victim.fear || 0) + 6);               // a robbery is terrifying
    victim.alarmed = Math.max(victim.alarmed || 0, 6);
    // face the victim for the grab beat, then BOLT away from them (grab-and-go).
    faceYaw(att, Math.atan2(dx, dz), 0.3);
    if (CBZ.cityNpcOffense) CBZ.cityNpcOffense(att, 12, "mugging");   // one offense (the caller no longer logs its own)
    if (CBZ.cityNpcGrudge) CBZ.cityNpcGrudge(victim, att);            // the mark may come back for the thief
    if (CBZ.sfx) CBZ.sfx("coin");
    if (CBZ.citySay && rng() < 0.5) CBZ.citySay(att, "Gimme that!", "#ffce6b", 1.4);
    // the thief flees AWAY from the victim for a few seconds, then re-checks the
    // street — fleeFrom routes a clear path; a short timer keeps the run committed.
    att.state = "flee"; att._mugFleeT = 3 + rng() * 2;
    fleeFrom(att, victim.pos.x, victim.pos.z);
    return true;
  }

  // ============================================================
  //  POSTED STAFF (ped.staffPost = {x,z,face}) — the "pinned" package NPC.
  //  A game package (core/packages.js ctx.npc, post:"pinned") stamps this on a
  //  REAL city ped so it holds its station: a dealer at the felt, a cashier at
  //  the cage, a guard on the door. It mirrors the VENDOR pin (no wander, no
  //  routine, no crowd-churn recast — kind:"staff" already fails the hourly
  //  recast's civilian test, and it's exempted from panic/alarm below) BUT,
  //  unlike ped.vendor, it is NOT skipped by the gunpoint sweep — so posted
  //  staff keep their POISE: they stand their post normally and throw their
  //  hands up the instant a gun is drawn on them (markGunpoint drives it; move()
  //  renders it). They still die through cityKillPed, collide, and rob normally.
  //  Additive + flagless: absent the field, every path below is byte-identical.
  // ============================================================
  function staffThink(ped, dt) {
    // gunpoint owns them while covered/surrendering — the per-frame gunpointSweep
    // + markGunpoint set surrender/hands-up; don't fight it here.
    if (ped.surrender || ped.state === "surrender" || (ped.surrenderT || 0) > 0) return;
    ped.state = "idle"; ped.speed = 0; ped.path = null; ped.rage = null; ped.finalGoal = null;
    const post = ped.staffPost;
    if (post) {
      ped.target.set(post.x, 0, post.z);
      // restore the post facing when calm and not being talked to (interact.js's
      // _faceT turn-to-look and gunpoint's face-the-threat both own rotation then).
      if (post.face != null && !ped._covered && (ped._faceT || 0) <= 0) faceYaw(ped, post.face, 1.2);
    }
  }

  // ---- the brain (time-sliced) ----
  const _thinkCtx = { playerArmed: false, dpl: 0 };
  const _panicAt = { x: 0, z: 0 };
  function think(ped, dt, active) {
    // a zip-tied companion is restrain.js's body, not the crew's: companionThink
    // would re-arm him and wipe the surrender/rage fields every tick, which is
    // how a cuffed crew member kept shooting with his hands behind his back.
    if (ped.companion) { if (!ped.restraint) companionThink(ped, dt, active); return; }
    if (ped.dead || ped.ko > 0) return;
    if (ped.controlled) return;     // city/social.js drives companions/hostages/kidnap victims
    // Keep the route chosen on impact through the next sliced brain updates.
    if (ped._shotEscapeUntil > (CBZ.now || 0) && fleeing(ped)) return;
    // THE PERSON BEHIND THE COUNTER (a shop's vendor, a bank's teller, its
    // manager, its guard): city/keepers.js is his brain while he holds his
    // post — fear under a gun, cowering, the alarm, opening the vault. When
    // it lets him go (_keepFree: he bolts, he fights, he walks to the vault)
    // the ordinary brain below runs him like anybody else.
    if (ped.vendor || ped.staffPost) {
      if (CBZ.cityKeeper && CBZ.cityKeeper.think(ped, dt)) return;
      if (!ped._keepFree) { if (ped.staffPost) staffThink(ped, dt); return; }
    }
    // ON THE DEMAND LADDER (city/ladder.js -> CBZ.brain.demand): a mugger, a
    // doorman, a crew on its corner mid "give me your money" — the ladder
    // steps him every frame; the routine brain keeps off him meanwhile
    if (ped._ladder && CBZ.cityLadder && CBZ.cityLadder.hold(ped, dt)) return;
    const B = A0();
    const P = CBZ.player, px = P.pos.x, pz = P.pos.z;
    const ddx = ped.pos.x - px, ddz = ped.pos.z - pz, dpl = Math.hypot(ddx, ddz);
    const playerArmed = !!(CBZ.cityHasGun && CBZ.cityHasGun());
    // Don't give a calm close target a conflicting "saw a gun" roll
    // while the deliberate hold-up reaction is settling. A running civilian
    // was already excluded and can never be pinned by this branch.
    if (ped === gunpointFocus && !ped._covered && dpl < 5 && !ped.rage && !(ped.alarmed > 0)) return;
    const playerThreat = !P.dead && (((g.wanted | 0) >= 1 && playerArmed &&
      !(CBZ.cityDisguiseFriend && CBZ.cityDisguiseFriend(ped))) ||
      // YOUR FISTS ARE FOR THE MAN YOU ARE HITTING. A punch at somebody was a threat to
      // everybody within fourteen metres: four ran from it, the rest ran because they
      // saw those run, and the bold ones took a swing at you for it. With something in
      // your hand it still is; bare fists frighten who stands right beside you.
      (P._fighting > 0 && (g.cityMeleeWeapon || playerArmed || dpl < 2) && !youAreTheVictim()));   // (hitting back at men who are robbing you frightens nobody)   // armed in his own uniform: one of his
    const bnd = band(ped.aggr);
    if (ped.reactCD > 0) ped.reactCD -= dt;

    // ---- LONE-WOLF RAMPAGE: a ped that SNAPPED. Owns the brain completely — arms
    //      up, hunts the nearest soul, kills as many as it can, and NEVER backs off
    //      (no flee at low HP). It only stops when killed. Handled here, first, so
    //      nothing else (flee/surrender/routine) can override the spree.
    if (ped.rampage) { rampageThink(ped, dt, active); return; }

    // ---- GRAB-AND-GO COMMIT: a thief who just snatched a wallet (npcMug) bolts
    //      AWAY from the mark for a few seconds before re-checking the street, so
    //      the mug READS as a snatch-and-run, not a hover. Hold the flee while the
    //      short timer runs, then release back to normal AI. (A real threat — a hit,
    //      a cop, gunpoint — still overrides below; this only keeps the routine
    //      "calm down" pass from cancelling the run on the very next think.)
    if ((ped._mugFleeT || 0) > 0) {
      ped._mugFleeT -= dt;
      if (ped._mugFleeT > 0 && !ped.rage && !ped.reportState) { ped.state = "flee"; return; }
    }

    // ---- VIOLENT TELEGRAPH: a KILL/BEAT-DOWN verb chosen by reactToPlayer doesn't
    //      commit straight to "fight" — it plays a brief wind-up "tell" first (see
    //      beginViolentWindup). Resolve/advance it here, ahead of rage/report, so it
    //      can't be skipped by time-slicing and reliably converts to a real fight
    //      (or stands down if the target's gone) exactly once.
    if (ped._squareUp) { if (tickViolentWindup(ped, dt)) return; }

    // ---- THE STREET BRAIN (city/brain_city.js → CBZ.brain): a bang this body
    //      heard, a crime it witnessed, a call it is making, a reaction it is
    //      still playing out. Each lands after THIS body's own reaction delay and
    //      dwells before anything but a more urgent answer may replace it — the
    //      crowd ripples instead of flipping on one frame. Returns true while it
    //      owns the tick; a rage, a gunpoint or a rout below still outranks it.
    if (CBZ.cityBrain) {
      _thinkCtx.playerArmed = playerArmed; _thinkCtx.dpl = dpl;
      if (CBZ.cityBrain.think(ped, dt, _thinkCtx)) return;
    }

    // ---- POINT-OUT HOLD: "Right there. That's the one." A point is a LINE,
    //      and the line only exists while the body agrees with the arm. The
    //      report has just landed, so the routine brain below would hand this
    //      man a new destination on this very tick and walk him off mid-accusation
    //      with his arm still out. Pin the stance for the gesture window: stand
    //      still, target underfoot (so a later branch flipping the state can't
    //      start the legs either), and let the per-frame tell block hold the aim.
    //      Deliberately NOT a `return` — a bullet, a rage or a gunpoint below
    //      still outranks a gesture on the very next tick.
    if (legible() && ped.posePoint > 0 && !ped.rage && !ped.reportState && !ped._squareUp) {
      ped.state = "idle"; ped.speed = 0; ped.path = null;
      ped.target.set(ped.pos.x, 0, ped.pos.z);
      ped.pause = Math.max(ped.pause, ped.posePoint);
    }

    // ---- ROUTED (gangs.js crewTakesLoss): this man's crew broke and he ran.
    //      He keeps running and stays out of it until the timer lapses; the
    //      threatened branch below would otherwise turn a crook straight back
    //      round at the shooter on the very next think. Shoot him and he
    //      turns (hurtActor/fpsmode give him a rage, and the rage branch takes over).
    if (ped._routT > 0) {
      ped._routT -= dt;
      if (!ped.rage) {
        if (ped.state !== "flee" || !(ped._reactHold > 0)) { ped.state = "flee"; fleeFrom(ped, px, pz); ped._reactHold = 2 + rng() * 1.5; }
        else ped._reactHold -= dt;
        return;
      }
    }

    // ---- if currently raging at someone, keep engaging until they're gone ----
    if (ped.rage) {
      if (ped.armed && !ped.rage.isPlayer && !ped._order && CBZ.vitals && CBZ.vitals.cuffable(ped.rage)) ped.rage = nextMark(ped, ped.rage) || ped.rage;
      if (ped.rage.dead || (ped.rage.isPlayer && !ped.rage.netHurt && P.dead)) { ped.rage = null; }
      // NOBODY WITHOUT A GUN WALKS AT A GUN (city/brain_city.js gunGate ->
      // CBZ.brain.threat): whatever set him raging, the brain decides whether
      // he may — a blade only close, while the gun reloads or points away.
      else if (CBZ.cityBrain && CBZ.cityBrain.gunGate && CBZ.cityBrain.gunGate(ped)) return;
      else {
        ped.state = "fight";
        ped.target.set(ped.rage.pos.x, 0, ped.rage.pos.z);
        // TACTICAL HANDOFF. This USED to be the whole of the smart-fighting
        // story, and it was gated on being SOMEBODY — named, a boss, a bounty,
        // protected, recruited — so an ordinary armed ganger, terrorist or
        // soldier got NOTHING and simply walked at you in a straight line. That
        // gate is why the owner's complaint was true. Every armed fighter now
        // runs the fuller composition (cover + shooter token + weapon band) in
        // move(), every frame, via systems/combat_iq.js; aitactics' engage stays
        // as the exact fallback for a build with combat_iq off or absent, so
        // nothing regresses to the pre-tactics path.
        const _iqOn = !!(CBZ.combatIQ && CBZ.combatIQ.posture && CBZ.CONFIG.NPC_COMBAT_IQ !== false);
        if (!_iqOn && CBZ.aiTactics && ped.armed &&
            (ped.nameKnown || ped.isBoss || ped.rank === "boss" || ped.bounty > 0 || ped.protectGang || ped.protectedBy || ped.recruited)) {
          const tac = CBZ.aiTactics;
          try {
            if (tac.engage) tac.engage(ped, ped.rage, dt);
            else if (tac.tick) tac.tick(ped, ped.rage, dt);
          } catch (e) {}
        }
        // SELF-PRESERVATION. Breaking contact is the LAST answer, not the first:
        // a hurt fighter with a wall within reach gets behind it (posture's own
        // fallback branch) and keeps fighting; only one with nowhere to go runs.
        // The old line sent every wounded body sprinting into the open street,
        // which is most of "they dont make a good effort at staying alive".
        const _hurtBail = !ped._stormer && !hitLately(ped) && ped.hp < ped.maxHp * 0.3 && ped.aggr < (B.violent || 0.88);
        if (_hurtBail && !(_iqOn && ped.armed && CBZ.combatIQ.cover && CBZ.combatIQ.cover(ped, ped.rage.pos.x, ped.rage.pos.z))) {
          ped.rage = null; ped.state = "flee"; fleeFrom(ped, ped.pos.x + ddx, ped.pos.z + ddz);
        }
        return;
      }
    }

    // ---- GROUP: a ped whose partner/family is attacked rallies with them, and a
    //      knot of bold peds piles onto a shared threat (mob). Active crowd only
    //      (bounded scans), rate-gated so it's cheap; never fires while surrendering.
    if (active && !ped.surrender && (ped._groupT || 0) <= 0) {
      ped._groupT = 0.6 + rng() * 0.6;
      if ((ped.partner || (ped.family && ped.family.length) || ped.aggr >= (B.bold || 0.5)) && groupReact(ped, B)) return;
    }

    // ---- GANG-FEAR (THE WHY of turf): an ordinary, timid civilian gives an armed
    //      gangster a WIDE berth. On a rate-gated sweep (like _groupT — never every
    //      frame), a non-gang low-aggr ped scans the near crowd for an armed, living
    //      gang member within ~16m and lets dread build the closer one is; when fear
    //      crosses a threshold it bolts AWAY from the nearest one. Reuses the shared
    //      fear field + fleeFrom + the "flee" state — so gang turf FEELS owned: people
    //      avoid and clear out around the crew, no popup. Active/near crowd only,
    //      and it never overrides a ped already fighting/surrendering/fleeing a worse
    //      threat (those branches returned above). Cheap: bounded local scan, gated.
    // (whoever rules a country does not run from a man on the corner: he has soldiers. Hazel Banks was off across the yard before she could say a word)
    if (active && ped.kind !== "gang" && ped.frontierMayor == null && !ped.rage && ped.state !== "fight" &&
        ped.aggr < (B.bold || 0.5) && (ped._gangFearT || 0) <= 0) {
      ped._gangFearT = 0.4 + rng() * 0.25;
      let gx = 0, gz = 0, gd2 = 16 * 16, sawGang = false;
      // Only a ganger can be the answer. 16m is wide enough that a cell query
      // would touch more cells than the set has members, so this one takes the
      // candidate LIST, not the grid: same roster order, same predicate below.
      const crowd = _scanOn ? _gangList : CBZ.cityPeds;
      if (_scanOn) _audit.listRoutedCalls++; else { _audit.linearFallbackCalls++; _audit.linearVisited += crowd.length; }
      for (let gi = 0; gi < crowd.length; gi++) {
        const p = crowd[gi];
        if (p === ped || p.kind !== "gang" || !p.armed || p.dead) continue;
        const dgx = p.pos.x - ped.pos.x, dgz = p.pos.z - ped.pos.z, dgd = dgx * dgx + dgz * dgz;
        if (dgd < gd2) { gd2 = dgd; gx = p.pos.x; gz = p.pos.z; sawGang = true; }
      }
      if (sawGang) {
        // closer ⇒ more dread (0 at the 16m edge, ~1.6/tick on top of you), bounded.
        const close = 1 - Math.sqrt(gd2) / 16;
        ped.fear = Math.min(10, ped.fear + 0.6 + close * 1.0);
        if (ped.fear >= 4) {
          // committed: one routed escape per ~2 s, not a re-plan every sweep
          if (ped.state !== "flee" || !(ped._reactHold > 0)) { ped.state = "flee"; fleeFrom(ped, gx, gz); ped._reactHold = 1.8 + rng() * 1.2; }
          return;
        }
      } else if (ped.fear > 0 && ped.alarmed <= 0) {
        // no armed gangster in range and nothing else alarming → the turf-dread we
        // raised bleeds back off, so a civilian who passed a crew calms once clear
        // (keeps this purely local; doesn't touch fear other systems are driving).
        ped.fear = Math.max(0, ped.fear - 0.5);
      }
    }

    // The aim sweep has already resolved the crosshair and line of sight.
    // A second camera cone here used to stop a runner even after being shot.
    if ((ped.surrenderT || 0) <= 0) {
      ped.surrender = false;
      if (ped.char) { ped.char.handsUp = false; ped.char.surrender = false; }
      if (ped.state === "surrender") ped.state = playerArmed && dpl < 11 ? "flee" : "walk";
    }
    if (ped.surrender && ped.surrenderT > 0) return;
    if (ped === gunpointFocus && ped._covered && ped.armed && ped.aggr >= (B.crook || 0.72)) {
      ped.rage = CBZ.city.playerActor; ped.state = "fight";
      if (ped.gang && CBZ.cityGangProvoke) CBZ.cityGangProvoke(ped.gang, 0.4);
      return;
    }

    // ---- SHOOT FIRST -------------------------------------------------------
    // OWNER: "make some of them shoot first sometimes." Every violent path in
    // this file needed to be PROVOKED first — hit, aimed at, rallied — so no
    // armed NPC in the game had ever opened on the player unbidden. The rule
    // that keeps it from being a nuisance: THE WORLD SUPPLIES THE REASON. We
    // never invent hostility; we read a context that already exists (you are
    // standing on a provoked crew's turf, or armed inside a perimeter somebody
    // is paid to hold) and ask systems/combat_iq.js whether THIS person is the
    // one who starts it. That answer is a stable trait off the body's own spawn
    // hash, so the same man is always the eager one — and ROLE.civ's eagerness
    // is zero, so a law-abiding person with a gun never opens fire.
    if (active && ped.armed && ped.ammo > 0 && !ped.rage && !ped.surrender && !P.dead &&
        !g.busted && dpl < 30 && CBZ.combatIQ && CBZ.combatIQ.shootFirst && (ped._sfCD || 0) <= 0 &&
        !(CBZ.cityDisguiseFriend && CBZ.cityDisguiseFriend(ped))) {   // he takes you for one of his own
      ped._sfCD = 1.4 + rng() * 1.6;
      let ctx = null, bias = 0;
      // (a) TURF. A crew you have already crossed, on ground they own.
      const hood = ped.gang && CBZ.cityGangOf ? CBZ.cityGangOf(px, pz) : null;      // (the crew itself, not its name: the two were compared, and no crew ever stood on its own ground)
      if (hood && hood.id === ped.gang && !(CBZ.cityGangLets && CBZ.cityGangLets(ped.gang))) {
        const prov = CBZ.cityGangProvoked ? CBZ.cityGangProvoked(ped.gang) : 0;
        const stand = CBZ.cityGangStanding ? CBZ.cityGangStanding(ped.gang) : 0;
        if (prov > 0.35 || stand < -10) { ctx = "turf"; bias = Math.min(0.12, prov * 0.1); }
      }
      // (b) A PERIMETER SOMEBODY IS PAID TO HOLD. An armed stranger walking a
      //     guarded line is the one case where opening fire is the JOB, and it
      //     is what makes a military fence or a compound read as defended.
      if (!ctx && playerArmed && (ped.guard || ped.kind === "security" || ped.milRank || ped.kind === "military")) {
        const leash = ped.guard || null;
        const inside = !leash || Math.hypot(px - (leash.x != null ? leash.x : ped.pos.x), pz - (leash.z != null ? leash.z : ped.pos.z)) < (leash.r || 26);
        if (inside && dpl < 24) { ctx = "perimeter"; bias = 0.08; }
      }
      // (a rampage never reaches here — rampageThink returns at the top of
      //  think() and owns that brain completely. combat_iq's own default
      //  context covers it for any other caller.)
      if (ctx && CBZ.clearLineOfFire &&
          CBZ.clearLineOfFire(ped.pos.x, (ped.pos.y || 0) + 1.4, ped.pos.z, px, (P.pos.y || 0) + 1.55, pz) &&
          CBZ.combatIQ.shootFirst(ped, CBZ.city.playerActor, { context: ctx, bias: bias })) {
        ped.rage = CBZ.city.playerActor; ped.state = "fight";
        ped.target.set(px, 0, pz);
        if (ped.gang && CBZ.cityGangProvoke) CBZ.cityGangProvoke(ped.gang, 0.25);
        // the street hears it start — the same alarm any opened fight raises.
        if (CBZ.cityPanicRaise) CBZ.cityPanicRaise(ped.pos.x, ped.pos.z, 0.6);
        return;
      }
    }

    // ---- being threatened (player aiming / hot / a witnessed crime nearby) ----
    // ONE RUNNER SETS OTHERS RUNNING — by SIGHT (systems/voice.js seeRun): a
    // bystander who sees enough people bolting past him runs the way they ran,
    // ring by ring. Without voice.js the old radius read still stands.
    const panicHere = (!CBZ.voice && !ped.gang && !ped.guard && CBZ.cityPanicAt) ? CBZ.cityPanicAt(ped.pos.x, ped.pos.z) : 0;
    const threatened = ped.alarmed > 0 || (playerThreat && dpl < 14) || panicHere > 0.9;
    if (ped._reactHold > 0) ped._reactHold -= dt;
    if (threatened && CBZ.cityBrain) {
      // origin of the threat: a remembered offender if we have one, else the
      // player if he's the hot one close by, else the panic's own centre.
      if (ped.mem && CBZ.ownHouse && CBZ.ownHouse(ped, ped.mem) === "house") ped.mem = null;        // (one of his own: city/ownhouse.js)
      const memT = (ped.mem && !ped.mem.dead && ped.mem.pos) ? ped.mem : null;
      let src = memT, thx, thz;
      if (memT) { thx = memT.pos.x; thz = memT.pos.z; }
      // YOU only when you ARE the threat (hot or armed, close). An alarm with
      // no known author (gunfire down the block, a panic, a scream) used to
      // default to the player, so an armed bystander turned and shot the
      // executive standing next to him for something somebody else did.
      else if (playerThreat && dpl < 14) { src = CBZ.city.playerActor; thx = px; thz = pz; }
      else if (CBZ.cityPanicFrom && CBZ.cityPanicFrom(ped.pos.x, ped.pos.z, _panicAt)) { thx = _panicAt.x; thz = _panicAt.z; }
      else { thx = px; thz = pz; }
      const foeIsPlayer = !!src && (src === CBZ.city.playerActor || src.isPlayer);
      const foeArmed = src ? (foeIsPlayer ? playerArmed : !!src.armed) : true;
      const aiming = foeIsPlayer && playerArmed && ped === gunpointFocus && !!ped._covered;
      if (CBZ.cityBrain.threat(ped, src, thx, thz, foeArmed, aiming, src ? null : "panic")) return;
    }

    if (fleeing(ped)) return;                              // he runs until he is there or it is over

    // ---- posted guards: gangs hold turf; private security protects businesses ----
    if (active && ped.guard) {
      const intruder = ped.gang ? turfIntruder(ped, px, pz, playerArmed)
        : ped.kind === "security" && CBZ.citySecurityIntruder ? CBZ.citySecurityIntruder(ped) : null;
      if (intruder) { standDown(ped); ped.rage = intruder; ped.state = "fight"; return; }
      if (ped.gang && turfStandoff(ped, px, pz, dpl, playerArmed)) return;
      // Hold the turf/post: loiter near the guard point.
      const dg = Math.hypot(ped.pos.x - ped.guard.x, ped.pos.z - ped.guard.z);
      if (dg > 9 || ped.pause <= 0) {
        ped.target.set(ped.guard.x + (rng() - 0.5) * 7, 0, ped.guard.z + (rng() - 0.5) * 7);
        ped.pause = 1.5 + rng() * 3; ped.state = "walk"; ped.path = null;
      }
      // A violent gangster can still freelance crime when no intruder.
    }

    // ---- A MATE ON THE FLOOR, BLEEDING: walk over and wrap it (systems/vitals.js).
    //      Assigned by the aid scan below; everything urgent above already
    //      returned, so a man only goes to help once his own street is quiet.
    if (ped._aidTo) {
      const pt = ped._aidTo, r = ped.rage || ped.state === "flee" || ped.state === "fight" ? "" : tend(ped, pt);
      if (r === "go") {
        ped.path = null; ped.finalGoal = { x: pt.pos.x, z: pt.pos.z };
        ped.target.set(pt.pos.x, 0, pt.pos.z); ped.state = "walk"; ped.pause = 0;
        return;
      }
      if (r) {
        ped.path = null; ped.finalGoal = null; ped.speed = 0; ped.state = "idle"; ped.pause = Math.max(ped.pause, 0.6);
        if (!ped.controlled) faceTo(ped, pt.pos.x, pt.pos.z, 0.6);
        return;
      }
      letBe(ped);
    }

    // ---- tweakers: cheap but visible behavioral variety ----
    // They keep the same combat and inventory rules as everyone else; this only
    // changes routine choices and movement rhythm.
    if (active && ped.drugUser && ped.erratic > 0 && ped.tweakT <= 0 && !ped.rage) {
      ped.tweakT = 3 + rng() * 7;
      const A = pedArena();
      const trap = A && A.shopLots && A.shopLots.find((l) => l.kind === "drugs" && !l.demolished);
      if (trap && rng() < 0.42) {
        ped.path = null; ped.finalGoal = { x: trap.building.door.x, z: trap.building.door.z, enter: true };
        ped.target.set(ped.finalGoal.x, 0, ped.finalGoal.z); ped.state = "walk"; ped.pause = 0;
        return;
      }
      if (rng() < 0.72) {
        ped.path = null; ped.target.set(ped.pos.x + (rng() - 0.5) * 16, 0, ped.pos.z + (rng() - 0.5) * 16);
        ped.state = "walk"; ped.pause = 0; return;
      }
    }

    // ---- autonomy: aggressive peds start their own trouble ("infinite power") ----
    // (only the active/near crowd does the expensive target scans — LOD)
    if (active && ped.aggr >= (B.crook || 0.72) && ped.attackCD <= 0 && ped.pause <= 0) {
      // 1) grab a dropped gun if unarmed
      if (!ped.armed) {
        const di = nearestDrop(ped.pos.x, ped.pos.z, 18, {ped, y:ped.pos.y});
        if (di >= 0) { ped.state = "loot"; const d = CBZ.cityDrops[di]; ped.target.set(d.x, 0, d.z); return; }
      }
      const roll = rng();
      // 2) the truly violent take on cops / carjack / rampage
      if (ped.aggr >= (B.violent || 0.88)) {
        if (roll < 0.10) { const cop = nearestActor(ped, 22, _naCop); if (cop) { ped.rage = cop; ped.state = "fight"; return; } }
        if (roll < 0.16 && CBZ.cityNpcCarjack && !ped.inCar) { if (CBZ.cityNpcCarjack(ped)) return; }
      }
      // 3) crooks mug / brawl a nearby weaker civilian. A SNATCH-AND-RUN now moves
      //    real money: if already in arm's reach, npcMug() transfers the wallet and
      //    bolts the thief (a fleeing crook + a robbed, grudge-holding mark — the
      //    seed of a feud). Otherwise CLOSE on the mark (walk up to them); the next
      //    autonomy beat lands the grab once in range. The offense is logged ONCE,
      //    inside npcMug on success (no double-count from the old fight branch).
      if (roll < 0.14) {
        const victim = nearestActor(ped, 12, _naWeakerCivilian);
        if (victim) {
          if (npcMug(ped, victim)) return;                 // snatched + fled
          ped.path = null; ped.finalGoal = { x: victim.pos.x, z: victim.pos.z };
          ped.target.set(victim.pos.x, 0, victim.pos.z); ped.state = "walk"; ped.pause = 0;
          ped.attackCD = 0.4 + rng() * 0.4;                // re-check the grab shortly
          return;
        }
      }
    }

    // ---- being hunted by cops for your OWN crimes: flee or fight ----
    if (active && (ped.npcWanted | 0) >= 1) {
      const cop = nearestActor(ped, 30, _naCopHuntingMe);
      if (cop) {
        if (ped.aggr >= (B.violent || 0.88)) { ped.rage = cop; ped.state = "fight"; return; }
        // RUNNING FROM THE POLICE, A STOPPED CAR IS A WAY OUT: the pull-out
        // verb (city/pullout.js via cityNpcCarjack, its own few-second
        // cooldown) takes the nearest one, the player's included
        if (CBZ.cityNpcCarjack && !ped.inCar && ped.aggr >= (B.crook || 0.72) &&
            Math.hypot(cop.pos.x - ped.pos.x, cop.pos.z - ped.pos.z) > 5 &&
            CBZ.cityNpcCarjack(ped, null, { flee: true })) return;
        ped.state = "flee"; fleeFrom(ped, cop.pos.x, cop.pos.z); return;
      }
    }

    // ---- SEATED AT A DESK (C3): a worker who has reached its claimed desk stays
    //      put for the shift. Every hard threat/interrupt above (rage / group /
    //      gang-fear / gunpoint / threatened / cop-hunt) already RETURNED if it
    //      fired and flipped the state off "sit", so reaching here means nothing
    //      pulled them out this frame — hold the seat (don't gawk, don't re-path).
    //      move() owns entering the pose on arrival and the seated speed-gate; it
    //      also clears char.sitting whenever the state is no longer "sit" (i.e. an
    //      interrupt above changed it), so this is purely the "stay seated" keeper.
    if (ped.state === "sit") { ped.speed = 0; return; }

    // ---- default: routine ----
    if (ped.state === "confront" || ped.state === "fight" || ped.state === "flee" || ped.state === "loot") ped.state = "walk";
    // (who stopped to film or to look has looked: nothing ever put him back on his way, and he held his telephone up at
    // an empty doorway until the game was over)
    else if ((ped.state === "film" || ped.state === "idle") && ped.pause <= 0 && !(ped.enterT > 0) && !ped.moveOrder && !ped._post && !ped.guard && !ped._lean) ped.state = "walk";

    // ---- UNIVERSAL REACTIVITY: any nearby calm ped may pick a believable reaction
    //      to YOU (kill / beat / steal / work / deal / talk / flee) from personality
    //      + context. Only the near/active crowd pays for it. Supersedes the simple
    //      gawk below when it fires.
    if (active && !P.dead && (ped.wantsWork || 0) > 0) ped.wantsWork -= dt;
    if (active && !P.dead && (ped.offersDeal || 0) > 0) ped.offersDeal -= dt;
    if (active && !P.dead && (ped.offersSwap || 0) > 0) ped.offersSwap -= dt;
    if (active && !P.dead && reactToPlayer(ped, dpl, playerArmed, bnd)) return;

    // ---- NOTICE THE PLAYER: a calm bystander reacts to you even when not yet in
    //      danger — a brandished gun makes the meek edge away; otherwise the
    //      curious stop and gawk / film the armed stranger walking past (GTA vibe).
    if (active && !P.dead && dpl < 12 && (ped._notedT || 0) <= 0) {
      if (playerArmed && dpl < 11 && CBZ.voice && bnd !== "violent") {
        // a gun out in view: a glance, a walk off, a hurry, a sprint, or a man
        // who is ready squaring up — read off what he sees (systems/voice.js)
        ped._notedT = 2.5 + rng() * 2;
        const r = CBZ.voice.react(ped, "seeGun", { by: CBZ.city.playerActor });
        if (r.how !== "ignore" && r.how !== "glance") { ped.fear = Math.min((ped.fear || 0) + 1.5, 6); return; }
      } else if (playerArmed && dpl < 9 && (bnd === "meek" || (bnd === "wary" && rng() < 0.4))) {
        ped._notedT = 2.5 + rng() * 2;
        ped.state = "flee"; fleeFrom(ped, px, pz); ped.fear = Math.min(ped.fear + 1.5, 6);
        return;
      }
      if (playerArmed && rng() < 0.5) {
        // film the armed stranger from a distance — phone up, frozen, gawking
        ped._notedT = 3 + rng() * 3;
        ped.state = "film"; ped.speed = 0; ped.pause = 1.2 + rng() * 1.5;
        faceTo(ped, px, pz, 1.5);
        return;
      }
      if (rng() < 0.35) {
        // just clock you and stare for a beat as you pass
        ped._notedT = 4 + rng() * 4;
        faceTo(ped, px, pz, 1.5);
        ped.pause = Math.max(ped.pause, 0.6 + rng() * 0.8); ped.speed = 0;
      }
    }
    if (ped._notedT > 0) ped._notedT -= dt;

    // somebody with nothing on puts his back to a wall for a while
    if (ped._lean ? tickLean(ped) : (active && dpl < 60 && (startHurtSit(ped) || startLean(ped)))) return;

    // social: idle peds near each other pause to chat
    if (ped.chatT <= 0 && !(ped.moveOrder && ped.moveOrder._street) && rng() < 0.04) {
      const mate = nearestActor(ped, 3.2, _naIdleCivilian);
      if (mate && !(CBZ.cityInRoad && CBZ.cityInRoad(ped))) { ped.state = "chat"; ped.chatT = 2 + rng() * 3; ped.speed = 0; faceTo(ped, mate.pos.x, mate.pos.z, 1.5); return; }
    }
    // cheap archetype micro-flavour (linger at a food stall, rest near a bench) so
    // the crowd reads as distinct lives — soft, never forces a goal (active only).
    if (active && !ped.vendor && ped.pause <= 0 && (!ped.path || !ped.path.length) &&
        pedArena() && microBehaviour(ped, pedArena())) return;
    if (ped.pause <= 0 && !(ped.enterT > 0) && (!ped.path || !ped.path.length)) pickRoutineGoal(ped);      // (indoors he picks nothing: he had the next errand before he was through the door)
  }

  // is the path ahead clear of walls? Probes a short RAY (not just the endpoint):
  // we sample a couple of points along the look-ahead direction and ask the world
  // collider / city-clamp if any is blocked — so a thin wall partway along the ray
  // is caught and the ped steers around it BEFORE it grinds into it. Cheap: at most
  // 2 collide() calls; the goal pickers use it to choose a reachable errand.
  function probeBlocked(x, z, y) {
    tmp.set(x, y, z);
    if (CBZ.collide) { const bx = tmp.x, bz = tmp.z; CBZ.collide(tmp, PED_R, y + PED_FOOT, y + 1.7); if (Math.abs(tmp.x - bx) > 0.05 || Math.abs(tmp.z - bz) > 0.05) return true; }
    if (pedArena() && pedArena().clampToCity) { const cx = tmp.x, cz = tmp.z; pedArena().clampToCity(tmp, PED_R); if (Math.abs(tmp.x - cx) > 0.05 || Math.abs(tmp.z - cz) > 0.05) return true; }
    return false;
  }
  function dirClear(ped, ux, uz, dist) {
    const y = ped.pos.y;
    // sample the far point and a mid point along the ray (catches a wall between)
    if (probeBlocked(ped.pos.x + ux * dist, ped.pos.z + uz * dist, y)) return false;
    if (dist > 1.6 && probeBlocked(ped.pos.x + ux * dist * 0.55, ped.pos.z + uz * dist * 0.55, y)) return false;
    return true;
  }

  // ---- FLEE: NAV-GUIDED escape (Builder B side of the citynav contract) ----
  // The PREFERRED panic path when CBZ.cityNav is present:
  //   • INDOORS (cityNav.indoorLotAt hit) → bolt for the building's OWN door and
  //     2m past it onto the street (a real exit, not a blind away-vector that
  //     would just grind the ped into an interior wall).
  //   • OUTDOORS → cityNav.nearestExit picks the best door / corner to flee
  //     TOWARD (away-dot + nearness + line-of-fire), and cityNav.routeTo lays an
  //     intersection-graph path there — mirroring pickRoutineGoal's path/finalGoal.
  // If cityNav is ABSENT, or it can't produce a usable escape, we fall straight
  // through to _fleeFallback — the ORIGINAL away-vector heuristic, byte-for-byte,
  // so a world without citynav.js behaves exactly as it does today.
  /* A RUN IS A COMMITMENT. Seven callers start a flee, and only some of them
     kept a hold on it; the routine at the foot of think() took everybody else
     straight back to a walk on the next think, the panic field
     (cityevents.js) set them running again the frame after, and the legs
     swapped gait 30 times a second (measured, tools/npc-trace.mjs: 264 swaps
     among 18 people in 8 s of a quiet street). So the hold is made here, once,
     for every caller, and fleeing() is the one answer to "is he done?". */
  function fleeing(ped) {
    if (ped.state !== "flee") return false;
    const t = ped.target, far = !!(ped.path && ped.path.length) || (t && Math.hypot(t.x - ped.pos.x, t.z - ped.pos.z) > 1.2);
    const scared = (ped.panic || 0) > 0.25;               // (it takes 0.6 and more to set him off: he must not stop where he would start again)
    if (far) return scared || (ped._fleeTill || 0) > (CBZ.now || 0);
    // he got where he was running to. Still terrified: another leg of it.
    if (!scared || ped._panicSrcX === undefined) return false;
    fleeFrom(ped, ped._panicSrcX, ped._panicSrcZ);
    return true;
  }
  function fleeFrom(ped, x, z) {
    ped.state = "flee";
    ped._fleeTill = (CBZ.now || 0) + 2000 + ((ped.pos.x * 7.3 + ped.pos.z * 3.1) % 1 + 1) % 1 * 1400;   // no rng draw: the stream is shared
    let routed = false;
    // (the islands have no city nav graph: their own doors and walls, the
    // clear-path sampler below)
    const NAV = g.mode === "archipelago" ? null : CBZ.cityNav;
    if (NAV) {
      // INDOORS: head for THIS building's door, then 2m out along -inwardNormal.
      const lot = NAV.indoorLotAt ? NAV.indoorLotAt(ped.pos.x, ped.pos.z) : null;
      const door = lot && !lot.demolished && lot.building && lot.building.door;
      if (door && (door.nx || door.nz)) {           // real entrance with an inward normal (parks/stubs lack it → fall through to the exit scorer)
        // door.nx/nz is the INWARD normal → stepping along -(nx,nz) walks OUT.
        const nx = door.nx || 0, nz = door.nz || 0;
        ped.finalGoal = null;
        ped.path = [
          { x: door.x, z: door.z },                       // the doorway threshold
          { x: door.x - nx * 2, z: door.z - nz * 2 },     // 2m onto the street
        ];
        ped.target.set(ped.path[0].x, 0, ped.path[0].z);
        routed = true;
      }
    }
    // A single scare can start the entire protest running. Keep the local
    // response and indoor doors immediate, share the expensive outdoor
    // exit searches across frames. Each person still gets their own route.
    if (!routed && !(ped._mob && CBZ.isMobileDevice && NAV &&
        CBZ.mob?.startEscape?.(ped, x, z, fleeLeg))) fleeLeg(ped, x, z);
    // a RARE scream when genuine terror hits (high fear — gunfire/explosion/a body
    // dropping right by them, which is what drives fear that high). LONG per-ped
    // cooldown AND a small chance, on top of the hard city-wide gap in scream(),
    // so it only PUNCTUATES the worst moments instead of every startled bolt.
    if (ped.fear >= 8 && (ped._screamT || 0) <= 0) { ped._screamT = 18 + rng() * 14; if (rng() < 0.12) scream(); }
  }

  function fleeLeg(ped, x, z) {
    const NAV = g.mode === "archipelago" ? null : CBZ.cityNav;
    if (NAV && NAV.nearestExit && NAV.routeTo) {
      const ax = ped.pos.x - x, az = ped.pos.z - z, am = Math.hypot(ax, az) || 1;
      const exit = NAV.nearestExit(ped.pos.x, ped.pos.z, ax / am, az / am);
      if (exit) {
        const out = (ped.path && ped.path.length !== undefined) ? ped.path : [];
        NAV.routeTo(ped.pos.x, ped.pos.z, exit.x, exit.z, out);
        if (out.length) {
          // cityNav returns its own pooled points. Preserve each route
          // before another runner's search can pull it across the street.
          for (let j = 0; j < out.length; j++) out[j] = { x: out[j].x, z: out[j].z };
          ped.path = out;
          ped.finalGoal = { x: exit.x, z: exit.z };
          ped.target.set(out[0].x, 0, out[0].z);
          return;
        }
      }
    }
    _fleeFallback(ped, x, z);
  }

  /* ---- WAITING WITH ONE'S BACK TO A WALL ------------------------------------
     Everybody on the street who stopped stood in the open like a post. One in six
     (and it is always the same ones) goes to a wall that is near when he has
     nothing on, or to a railing or a parked car (his seat against it), turns round,
     lets his back down on it with his arms folded, his hands in his pockets or a
     cigarette, stays a while and walks on. Anything that happens
     outranks it: think() only gets here when nothing has. The body is
     entities/character.js leanBack. */
  const _lnHit = {}, _lnO = { filter: function (c) { return !c._street && !c._bd && !c.door && !c.car && !c.ent; } }, LEAN_D = 0.36, LEAN_BACK = 0.13, LEAN_H = 1.3;
  function leanSpot(ped) {
    if (!CBZ.rayColliders) return null;
    const x = ped.pos.x, y = ped.pos.y || 0, z = ped.pos.z;
    for (let i = 0; i < 4; i++) {
      const dx = i === 0 ? 1 : i === 1 ? -1 : 0, dz = i === 2 ? 1 : i === 3 ? -1 : 0;      // (the city's walls run along x and z)
      let H = LEAN_H, c = CBZ.rayColliders(x, y + LEAN_H, z, dx, 0, dz, 4.5, _lnHit, _lnO);
      if (!c) {                                            // (nothing that high: a railing, a low wall)
        c = CBZ.rayColliders(x, y + 0.7, z, dx, 0, dz, 4.5, _lnHit, _lnO); const top = c && c.y1 != null ? c.y1 - y : 0;
        if (!(top > 0.82 && top < 1.3)) continue; H = top - 0.05;
      }
      const t = _lnHit.t; if (t < 0.4 || !(Math.abs(_lnHit.nx) > 0.98 || Math.abs(_lnHit.nz) > 0.98)) continue;
      // flat and whole where his back and his seat go: the same wall a shoulder to each side, and low down
      let flat = true;
      for (let s = -1; s <= 1 && flat; s += 2) for (let h = 0; h < 2 && flat; h++) { const q = CBZ.rayColliders(x + dz * 0.32 * s, y + (h ? H - 0.03 : 0.6), z + dx * 0.32 * s, dx, 0, dz, 5, _lnHit, _lnO); flat = !!q && Math.abs(_lnHit.t - t) < 0.04; }
      if (!flat) continue;
      const sx = x + dx * (t - LEAN_D), sz = z + dz * (t - LEAN_D);
      // not in anybody's doorway, and not on top of somebody
      let free = true; const near = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(sx, sz, 1.7, _doorNear) : null;
      if (near) for (let k = 0; k < near.length && free; k++) if (near[k]._street || near[k]._bd) free = false;
      if (free && nearestActor(ped, 6, function (o) { return Math.hypot(o.pos.x - sx, o.pos.z - sz) < 1.1; })) free = false;
      if (free) return { x: sx, z: sz, nx: -dx, nz: -dz, h: H };
    }
    return carSpot(ped);
  }
  // the near side of a car that is parked and empty, by its front door
  function carSpot(ped) {
    const cars = CBZ.cityCars; if (!cars) return null;
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i]; if (!c || !c.pos || c.dead || c.player || c.driver || c._driver || Math.abs(c.v || 0) > 0.02 || c.burning || c.onFire) continue;
      const px = ped.pos.x - c.pos.x, pz = ped.pos.z - c.pos.z; if (px * px + pz * pz > 36 || Math.abs((c.pos.y || 0) - (ped.pos.y || 0)) > 0.6) continue;
      const D = c.model || {}, w = D.w || 1.9, l = D.l || 4.3; if ((D.h || 1.45) < 1.2 || w < 1.4 || l > 7) continue;
      const h = c.heading != null ? c.heading : 0, fx = Math.sin(h), fz = Math.cos(h), side = px * fz - pz * fx; if (Math.abs(side) < w / 2 + 0.2) continue;      // (he is beside it already, on the pavement's side)
      const s = side > 0 ? 1 : -1, nx = fz * s, nz = -fx * s, along = l * 0.10, sx = c.pos.x + fx * along + nx * (w / 2 + LEAN_D), sz = c.pos.z + fz * along + nz * (w / 2 + LEAN_D);
      const near = CBZ.queryCollidersNear ? CBZ.queryCollidersNear(sx, sz, 0.45, _doorNear) : null, y = ped.pos.y || 0; let free = true;
      if (near) for (let k = 0; k < near.length && free; k++) { const b = near[k]; if (b.minX != null && b.maxX > sx - 0.4 && b.minX < sx + 0.4 && b.maxZ > sz - 0.4 && b.minZ < sz + 0.4 && !(b.y1 < y + 0.3) && !(b.y0 > y + 1.8)) free = false; }
      if (free && !nearestActor(ped, 7, function (o) { return Math.hypot(o.pos.x - sx, o.pos.z - sz) < 1.1; })) return { x: sx, z: sz, nx: nx, nz: nz, h: 0.95, car: c };
    }
    return null;
  }
  function startLean(ped) {
    const now = CBZ.now || 0;
    if (ped._leanNext == null) ped._leanNext = now + roleHash(ped, 0x1EA5) * 40000;      // (not everybody at once)
    if (now < ped._leanNext) return false;
    ped._leanNext = now + 25000 + roleHash(ped, 0x1EA6) * 60000;
    if (roleHash(ped, 0x1EA4) > 0.17 || ped._role === "jogger" || ped.child || ped.staffPost || ped.guard || ped.companion || ped.partner || ped.controlled || ped.moveOrder || !ped.char || !ped.char.model) return false;
    const s = leanSpot(ped); if (!s) return false;
    ped._lean = { x: s.x, z: s.z, nx: s.nx, nz: s.nz, h: s.h || LEAN_H, car: s.car || null, cx: s.car ? s.car.pos.x : 0, cz: s.car ? s.car.pos.z : 0, ph: 0, t: now, secs: 14 + roleHash(ped, 0x1EA7) * 26, pose: roleHash(ped, 0x1EA8) < 0.42 ? "foldarms" : roleHash(ped, 0x1EA8) < 0.72 ? "smoke" : "pockets" };
    return true;
  }
  /* SHOT IN THE LEG, AND THE STREET IS QUIET AGAIN: he does not walk it off. He
     limps to the nearest wall, turns round, lets himself down against it with a
     hand on the leg, and calls. Half a minute later he pulls himself up and limps
     on; a while after that he sits down again, if it is still bad. */
  function startHurtSit(ped) {
    const lh = ped.char && ped.char.legHurt, now = CBZ.now || 0;
    if (!lh || lh.sev < 0.32 || now < (ped._hurtNext || 0) || ped.child || ped.controlled || ped.moveOrder || ped.partner || ped.companion || !CBZ.bodyFall) return false;
    const s = leanSpot(ped); ped._hurtNext = now + (s ? 70000 : 2500);        // (no wall here: a few more steps)
    if (!s) return false;
    ped._lean = { x: s.x, z: s.z, nx: s.nx, nz: s.nz, ph: 0, t: now, secs: 22 + roleHash(ped, 0x1EA9) * 14, hurt: lh.side };
    return true;
  }
  function sitHurt(ped, L) {
    const p = CBZ.body && CBZ.body.phys ? CBZ.body.phys(ped) : null; if (!p) return;
    // (into the wall behind him; side: the keys are written for the right leg)
    if (!CBZ.bodyFall.start(ped, { dirX: -L.nx, dirZ: -L.nz, force: 0, dead: false, ko: false, hold: true, style: "hurt", variant: "back", side: L.hurt < 0 ? 1 : -1 })) return;
    p.down = L.secs; p.air = false; ped.speed = 0; ped.state = "idle"; ped.alarmed = 0;
    if (CBZ.voice && CBZ.voice.say) CBZ.voice.say(ped, "wounded");
    ped.char.legHurt.sev *= 0.8;
  }
  function endLean(ped) { const L = ped._lean; ped._lean = null; if (ped.moveOrder && ped.moveOrder._ln) ped.moveOrder = null; if (L && ped.char && ped.char.pose === L.pose) ped.char.pose = null; }
  function tickLean(ped) {
    const L = ped._lean, now = CBZ.now || 0, d = Math.hypot(ped.pos.x - L.x, ped.pos.z - L.z); L.at = now;
    if (now - L.t > (L.ph === 2 ? L.secs * 1000 : 7000) || (L.ph > 0 && d > 0.45) ||
        (L.car && (L.car.dead || L.car.player || L.car.driver || Math.hypot(L.car.pos.x - L.cx, L.car.pos.z - L.cz) > 0.06))) { endLean(ped);      // (somebody wants his car)
      ped.state = "walk"; return false; }
    ped.path = null; ped.finalGoal = null; ped.pause = 0.3; if (!ped._cr) { ped._cr = LEAN_D - 0.02; ped._crT = now; }
    if (L.ph === 0) {
      let o = ped.moveOrder; if (!o || !o._ln) o = ped.moveOrder = { _ln: true, x: 0, z: 0, speed: 0, stop: 0.1, face: null, strafe: false, vffX: 0, vffZ: 0, leg: false, t: 0 };
      o.x = L.x; o.z = L.z; o.speed = (ped.baseSpeed || 1.4) * 0.85; o.t = now; ped.state = "walk";
      if (d < 0.16 || (d < 0.4 && now - L.t > 5000)) { L.ph = 1; L.t = now; ped.moveOrder = null; ped.state = "idle"; }
      return true;
    }
    ped.speed = 0; ped.state = "idle"; ped.target.set(ped.pos.x, 0, ped.pos.z);
    const yaw = Math.atan2(L.nx, L.nz); faceYaw(ped, yaw, 0.8);
    const off = Math.abs(((yaw - ped.group.rotation.y + Math.PI) % 6.2832 + 6.2832) % 6.2832 - Math.PI);
    if (L.ph === 1) { if (off < 0.12) { if (L.hurt) { endLean(ped); sitHurt(ped, L); return true; } L.ph = 2; L.t = now; } return true; }
    // how far back: until his shoulders are on it
    const gap = Math.max(0, (ped.pos.x - L.x) * L.nx + (ped.pos.z - L.z) * L.nz + LEAN_D - LEAN_BACK), k = ped.char.group.scale.y || 1;
    ped.char.leanTilt = Math.asin(Math.min(0.26, gap / (L.h * k))); ped.char.leanAt = now;
    if (!ped.char.pose) ped.char._lnPose = ped.char.pose = L.pose;
    return true;
  }

  // FLEE along a CLEAR path: sample several headings biased away from the threat
  // and pick the most open one, so a panicked ped doesn't sprint into a wall.
  // Also looks for cover the first time it bolts. This is the LAST-RESORT branch
  // (cityNav absent / no route) AND reproduces TODAY's behaviour exactly when
  // citynav.js isn't loaded. (The scream now lives in fleeFrom so it fires once
  // per panic regardless of which branch ran.)
  const FLEE_OFFS = [0, 0.5, -0.5, 1.0, -1.0, 1.7, -1.7, 2.6];
  function _fleeFallback(ped, x, z) {
    ped.path = null;
    const ax = ped.pos.x - x, az = ped.pos.z - z, m = Math.hypot(ax, az) || 1;
    let baseAng = Math.atan2(ax / m, az / m);      // straight away from the threat
    // BIAS the meek/wary toward HELP rather than a blind away-vector: run to the
    // nearest cop (running TO police is a louder call for help) or duck into the
    // nearest shop door (shelter). Only when that refuge is roughly away from the
    // threat (never run THROUGH the danger), and the clear-path sampling below
    // still vets the actual heading so they don't sprint into a wall.
    if (ped.aggr < (A0().bold || 0.5) && ped.fear > 3 && (ped._refugeT || 0) <= 0) {
      ped._refugeT = 2.5;
      let refuge = null;
      const cop = nearestCop(ped.pos.x, ped.pos.z, 50);
      if (cop) refuge = { x: cop.pos.x, z: cop.pos.z };
      else {
        const A = pedArena();
        if (A && A.shopLots && A.shopLots.length) {
          let bd = 40 * 40, best = null;
          for (let i = 0; i < A.shopLots.length; i++) {
            if (A.shopLots[i].demolished) continue;
            const d = A.shopLots[i].building && A.shopLots[i].building.door; if (!d) continue;
            const dd = (d.x - ped.pos.x) * (d.x - ped.pos.x) + (d.z - ped.pos.z) * (d.z - ped.pos.z);
            if (dd < bd) { bd = dd; best = d; }
          }
          if (best) refuge = { x: best.x, z: best.z };
        }
      }
      if (refuge) {
        const rx = refuge.x - ped.pos.x, rz = refuge.z - ped.pos.z, rm = Math.hypot(rx, rz) || 1;
        // only steer toward the refuge if it isn't back toward the threat
        if ((rx / rm) * (ax / m) + (rz / rm) * (az / m) > -0.2) baseAng = Math.atan2(rx / rm, rz / rm);
      }
    }
    // try the straight-away heading, then progressively wider sidesteps
    // (module-level and READ-ONLY: at panic onset most of the street calls this
    // in the same frame, and a fresh literal each time is pure garbage)
    let bx = ped.pos.x + Math.sin(baseAng) * 22, bz = ped.pos.z + Math.cos(baseAng) * 22, found = false;
    for (let k = 0; k < FLEE_OFFS.length; k++) {
      const a = baseAng + FLEE_OFFS[k];
      const ux = Math.sin(a), uz = Math.cos(a);
      if (dirClear(ped, ux, uz, 7)) { bx = ped.pos.x + ux * 22; bz = ped.pos.z + uz * 22; found = true; break; }
    }
    ped.target.set(bx, 0, bz);
    // EVERY sampled away-heading was blocked: fall back to a sidewalk point, but
    // VET it with dirClear so we don't just pick a fresh target straight through a
    // building. Try a few; if none is reachable, hold position (better to freeze a
    // beat than to bolt into a wall — the next think pass re-picks).
    if (!found && pedArena()) {
      const A = pedArena();
      let placed = false;
      for (let t = 0; t < 4; t++) {
        const p = A.randomSidewalkPoint(ped.pos);
        const ux = p.x - ped.pos.x, uz = p.z - ped.pos.z, um = Math.hypot(ux, uz) || 1;
        if (dirClear(ped, ux / um, uz / um, Math.min(7, um))) { ped.target.set(p.x, 0, p.z); placed = true; break; }
      }
      if (!placed) ped.target.set(ped.pos.x, 0, ped.pos.z);
    }
  }

  // NEIGHBOUR GATHER for CBZ.moves' predictive avoidance (alloc-free): the
  // nearest NBR_CAP live, on-foot bodies, 3.5 m all round `ped` and 7 m the way
  // he is walking (people see each other that far off, and step aside early and
  // little), from the per-frame ped grid, nearest first, into the shared _nbrO
  // array. The motor reads each one's pos and its own motor velocity (`_mv`), so
  // two walkers see where the other is GOING, not only where he is. A calm
  // walker also counts the player as a body to pass.
  // The shared array is safe: move() consumes it inside the same call.
  const NBR_R2 = 3.5 * 3.5, NBR_SEE = 7, NBR_WIDE = 2.4;
  const _nbrRows = [];
  let _nbHX = 0, _nbHZ = 0;
  function inSight(ox, oz, od2) {
    if (od2 <= NBR_R2) return true;
    return od2 < NBR_SEE * NBR_SEE && ox * _nbHX + oz * _nbHZ > 0 && Math.abs(ox * _nbHZ - oz * _nbHX) < NBR_WIDE;
  }
  // the same for whoever walks by a mover of his own (an officer, a medic): cityNbrs(who, countYou, theOneHeIsGoingTo) -> how many, in cityNbrs.list
  CBZ.cityNbrs = function (a, withPlayer, skip) { return gatherNbrs(a, withPlayer, skip); };
  CBZ.cityNbrs.list = _nbrO;
  function gatherNbrs(ped, withPlayer, skip) {
    let n = 0; const mates = ped.moveOrder && ped.moveOrder._street ? ped.cliqueId : null; if (!skip) skip = ped._order && ped._order.kind !== "guard" && ped._order.target || null;
    { const mv = ped._mv, v = mv ? Math.hypot(mv.vx, mv.vz) : 0; if (v > 0.3) { _nbHX = mv.vx / v; _nbHZ = mv.vz / v; } else _nbHX = _nbHZ = 0; }
    if (_pedGrid) {
      const px = ped.pos.x, pz = ped.pos.z, ex = _nbHX * NBR_SEE, ez = _nbHZ * NBR_SEE;
      const gx0 = Math.floor((px + Math.min(-3.5, ex)) * PG_INV) | 0, gx1 = Math.floor((px + Math.max(3.5, ex)) * PG_INV) | 0;
      const gz0 = Math.floor((pz + Math.min(-3.5, ez)) * PG_INV) | 0, gz1 = Math.floor((pz + Math.max(3.5, ez)) * PG_INV) | 0;
      let qid = (_pgQid = (_pgQid + 1) | 0);
      if (qid === 0) { _pgBStamp.fill(0); qid = _pgQid = 1; }
      for (let cx = gx0; cx <= gx1; cx++) for (let cz = gz0; cz <= gz1; cz++) {
        const k = ((Math.imul(cx, 73856093) ^ Math.imul(cz, 19349663)) >>> 0) & PG_MASK;
        if (_pgBStamp[k] === qid) continue;
        _pgBStamp[k] = qid;
        let idx = _pgHead[k];
        while (idx >= 0) {
          const o = _pedGridList[idx];
          idx = _pgNext[idx];
          // (where he is first: in a crowd nine of ten are out of his way, and nothing else about them matters then)
          const op = o.pos, ox = op.x - px, oz = op.z - pz, od2 = ox * ox + oz * oz;
          if (od2 < 0.0004 || !inSight(ox, oz, od2)) continue;
          // (the man he is going FOR is a goal, not an obstacle to pass)
          if (o === ped || o === ped.rage || o === skip || o.dead || o.inCar || o._parked || o.enterT > 0) continue;
          if (ped._kinUnit && o._kinUnit === ped._kinUnit && od2 > 0.25) continue;      // (whoever walks at his side: city/kinship.js)
          if (mates && od2 > 0.3 && o.cliqueId === mates && o.moveOrder && o.moveOrder._street) continue;      // (his own group: each has his place in it, streetlife.js; only out of each other's shoulders)
          // keep the closest N (bounded insertion, no allocation, spawn order irrelevant)
          let at;
          if (n < NBR_CAP) { at = n; n++; }
          else {
            if (od2 >= _nbrD2[NBR_CAP - 1]) continue;
            at = NBR_CAP - 1;
          }
          while (at > 0 && _nbrD2[at - 1] > od2) { _nbrD2[at] = _nbrD2[at - 1]; _nbrO[at] = _nbrO[at - 1]; at--; }
          _nbrD2[at] = od2; _nbrO[at] = o;
        }
      }
    }
    // (officers are on a list of their own: they and the town walked through each other)
    { const L = CBZ.cityCops; if (L) for (let i = 0; i < L.length && n < NBR_CAP; i++) { const o = L[i]; if (o === ped || o === skip || o === ped.rage || !o.pos || o.dead || o.inCar || o.enterT > 0) continue;
      const ox = o.pos.x - ped.pos.x, oz = o.pos.z - ped.pos.z, od2 = ox * ox + oz * oz; if (od2 > 0.0004 && inSight(ox, oz, od2)) { _nbrO[n] = o; _nbrD2[n] = od2; n++; } } }
    // (and whoever of the crowd is drawn by the card: people he walks past, not through)
    if (withPlayer && !mates && !(ped._heldT < 0) && n < NBR_CAP && CBZ.crowds && CBZ.crowds.near) {
      const L = CBZ.crowds.near(ped.pos.x + _nbHX * 1.8, ped.pos.z + _nbHZ * 1.8, 3.4, _nbrRows);
      for (let i = 0; i < L.length && n < NBR_CAP; i++) { _nbrO[n] = L[i]; _nbrD2[n] = 1; n++; }
    }
    const P = withPlayer && CBZ.player;   // (callers pass it only for calm strollers)
    if (P && !P.dead && !P.driving && P.pos && n < NBR_CAP) {
      const ox = P.pos.x - ped.pos.x, oz = P.pos.z - ped.pos.z;
      if (inSight(ox, oz, ox * ox + oz * oz)) { _nbrO[n] = P; _nbrD2[n] = ox * ox + oz * oz; n++; }
    }
    return n;
  }

  // RALLY — YOU NEVER JUMP ONE OF THEM, YOU JUMP THE BLOCK (OR THE UNIT).
  // A hit on a ganger, or a soldier in a formation, asks CBZ.brain who of his
  // side is close enough to see it and HOW HARD each one answers
  // (social.retaliate via city/brain_city.js): the harm sets the ceiling — a
  // shove gets glares and shoves, a beating gets fists, a gun gets guns — and
  // each man's grudge, aggression, loyalty and courage climb toward it. The
  // old rally sent every bold member at the intruder at full rage whatever
  // was done; a slap on a corner brought four men and their pistols.
  // `harm` (0..1) is optional; brain_city derives it from the aggressor's gun,
  // the victim's wounds and open war. The side is the gang, or (flag
  // CITY_ORG_RALLY) the organisation — a rifleman whose mate was shot comes.
  function rallySideOf(a) {
    if (!a) return null;
    if (a.gang) return "gang:" + a.gang;
    if (CBZ.CONFIG.CITY_ORG_RALLY === false) return null;
    if (a.organization) return "org:" + a.organization;
    return null;
  }
  if (CBZ.CONFIG.CITY_ORG_RALLY == null) CBZ.CONFIG.CITY_ORG_RALLY = true;

  function rallyGang(ped, intruder, harm) {
    if (!intruder || intruder.dead || !rallySideOf(ped) || !CBZ.cityBrain) return;
    CBZ.cityBrain.retaliate(ped, intruder, harm);
  }

  // at war with that one's set, or sent against it (city/aigoals.js goClimb: whom a man may put down for his crew)
  CBZ.cityGangFoes = function (a, b) {
    if (!a || !b || !a.gang || !b.gang || a.gang === b.gang) return false; if (a.raidT > 0 && a.raidGang === b.gang || b.raidT > 0 && b.raidGang === a.gang) return true;
    const G = CBZ.cityGangById, x = G && G(a.gang), y = G && G(b.gang); return !!(x && x.warRemain > 0 && x.warWith === b.gang || y && y.warRemain > 0 && y.warWith === a.gang);
  };
  // is there an intruder in this gangster's turf they should attack?
  function turfIntruder(ped, px, pz, playerArmed) {
    /* AT WAR THEY SEE EACH OTHER ACROSS THE STREET. A corner's eye is twelve metres; a firing line stands eight to fourteen from the door,
       so the men of both sides stood in view of each other and did nothing. */
    const G = ped.guard, R2 = 13 * 13, rec = CBZ.cityGangById ? CBZ.cityGangById(ped.gang) : null, war = ped.raidT > 0 || !!(rec && rec.warRemain > 0), eye = war ? 30 : 12;
    const let_ = !!(CBZ.cityGangLets && CBZ.cityGangLets(ped.gang));      // (they told him to walk: city/ladder.js)
    if (!let_ && ped.raidT > 0 && ped.raidGang === "player" && !CBZ.player.dead && Math.hypot(px - ped.pos.x, pz - ped.pos.z) < 22 && !(CBZ.cityDisguiseFriend && CBZ.cityDisguiseFriend(ped))) return CBZ.city.playerActor;      // it is his they came for
    // the player, if hot/armed/provoked the gang, standing in turf
    const dP = (px - G.x) * (px - G.x) + (pz - G.z) * (pz - G.z);
    const prov = CBZ.cityGangProvoked ? CBZ.cityGangProvoked(ped.gang) : 0;
    if (!let_ && !CBZ.player.dead && dP < R2 && (prov > 0.4 || (playerArmed && (CBZ.game.wanted | 0) >= 1)) &&
        !(CBZ.cityDisguiseFriend && CBZ.cityDisguiseFriend(ped))) {   // in his colours: one of us
      if ((ped._rallyT || 0) <= 0) { rallyGang(ped, CBZ.city.playerActor, 0.35 + prov * 0.5); ped._rallyT = 6; }
      return CBZ.city.playerActor;
    }
    // a rival gangster in turf
    const rival = nearestActor(ped, eye, _naRivalGang);
    if (rival) {
      const dr = (rival.pos.x - G.x) * (rival.pos.x - G.x) + (rival.pos.z - G.z) * (rival.pos.z - G.z);
      if (dr < (war ? 34 * 34 : R2 * 1.6)) {
        if ((ped._rallyT || 0) <= 0) { rallyGang(ped, rival); ped._rallyT = 6; }
        return rival;
      }
    }
    return null;
  }

  // ---- TURF STANDOFF: the crew's DEMAND LADDER ("turf", CBZ.brain.demand) --
  // A stranger walking a corner crew's block with a gun out (or any stranger,
  // once the set is hostile) gets the ladder from whoever sees him first:
  // "Ay. Put that away." -> "I'm not saying it again. Walk." -> "You got
  // about two seconds." -> "Light him up!" and the set is provoked and rallied.
  // Put it away or leave the block and it is over ("Yeah. Keep walking.").
  // Draw ON them and the ladder's threat flip decides (a hard armed one holds
  // a standoff). One voice per GANG (gang._tw.voice), not six; the rest of
  // the set on that post squares up and holds. At open WAR the asking is
  // done: the ladder starts at the gun.
  function standDown(ped) { if (ped._twPose) { ped._twPose = false; ped.poseAimBack = false; } }
  function turfOn(ped, gang) {
    const G = ped.guard, P = CBZ.player;
    if (!G || P.dead || CBZ.cityGangLets && CBZ.cityGangLets(ped.gang)) return false;
    const playerArmed = !!(CBZ.cityHasGun && CBZ.cityHasGun());
    const host = gangHostility(ped);
    const gdx = P.pos.x - G.x, gdz = P.pos.z - G.z;
    const dpl = Math.hypot(P.pos.x - ped.pos.x, P.pos.z - ped.pos.z);
    return !gang.isPlayer && !gang.playerFriendly && host >= 0 &&
      gdx * gdx + gdz * gdz < 16 * 16 && dpl < 15 && (playerArmed || host >= 1);
  }
  function turfStandoff(ped, px, pz, dpl, playerArmed) {
    // (on a raid nobody asks a stranger to walk on: five men got out before his house, saw him at the door, and said "Ay. Put that away.")
    if (!ped.gang || CBZ.player.dead || ped.surrender || ped.restraint || ped.raidT > 0) { standDown(ped); return false; }
    const gang = CBZ.cityGangById ? CBZ.cityGangById(ped.gang) : null;
    const host = gang ? gangHostility(ped) : 0;
    if (!gang || gang.isPlayer || gang.playerFriendly || host < 0) { standDown(ped); return false; }
    const W = gang._tw || (gang._tw = { stage: 0, voice: null });
    if (W.stage >= 3 && (CBZ.cityGangProvoked ? CBZ.cityGangProvoked(ped.gang) : 0) < 0.2) W.stage = 0;   // the grudge cooled off
    if (W.voice && (W.voice.dead || !W.voice._ladder)) W.voice = null;
    if (!turfOn(ped, gang)) { standDown(ped); return false; }
    if (W.stage >= 3) { standDown(ped); ped.rage = CBZ.city.playerActor; ped.state = "fight"; return true; }
    // HOLD THE CORNER: square up where you stand, face him, gun levelled if you have one
    ped.state = "confront"; ped.path = null; ped.speed = 0;
    ped.target.set(ped.pos.x, 0, ped.pos.z);
    ped.pause = Math.max(ped.pause, 0.6);
    faceTo(ped, px, pz, 1.5);
    if (ped.armed && !ped._twPose) { ped._twPose = true; ped.poseAimBack = true; }
    if (!W.voice && CBZ.cityLadder) {
      const gid = ped.gang;
      const e = CBZ.cityLadder.begin(ped, "turf", {
        hold: true, start: host === 2 ? "show" : null, hard: host === 2 ? true : undefined,
        inside: function () { return turfOn(ped, gang); },
        onAct: function (p) {
          W.stage = 3;
          if (CBZ.cityGangProvoke) CBZ.cityGangProvoke(gid, 0.5);
          standDown(p);
          p.rage = CBZ.city.playerActor; p.state = "fight";
          if ((p._rallyT || 0) <= 0) { rallyGang(p, CBZ.city.playerActor, 0.7); p._rallyT = 6; }   // "Light him up!"
          return true;
        },
        onEnd: function (p) { if (W.voice === p) W.voice = null; if (W.stage < 3) standDown(p); },
      });
      if (e) { W.voice = ped; W.stage = 1; }
    }
    return true;
  }

  // When a bullet actually lands, even a frightened civilian understands
  // that standing still is no protection. A second pellet extends the
  // commitment without asking navigation to rebuild the same escape route.
  function escaping(ped) {
    const now = CBZ.now || 0;
    return ped._shotEscapeUntil > now || (ped.state === "flee" &&
      (ped._fleeTill > now || ped.speed > 1.5 || ped._scareUntil > now));
  }
  function survivedShot(ped, x, z) {
    if (!ped || ped.dead || ped.ko > 0 || ped.restraint || ped._custody || ped._roomHeld ||
        ped.controlled || ped._keepBusy || ped.inCar || ped._cbzSeat || ped._cbzArc || ped.rampage ||
        ped._stormer || ped._order || ped._protUnit || ped._propLie || ped._propBed ||
        ped.armed || ped._holster || ped.kind === "cop" || ped.kind === "security" ||
        ped.kind === "military" || ped.organization === "military" || CBZ.vitals?.cuffable?.(ped)) return false;
    const now = CBZ.now || 0;
    const running = ped.state === "flee" && ped._fleeTill > now;
    if (ped._npcAttached) CBZ.cityUnseat?.(ped, {state:"flee"});
    else if (ped._propSeat || ped._deskAnchor) CBZ.propStand?.(ped);
    if (ped.vendor || ped.staffPost) ped._keepFree = true;
    if (ped === gunpointFocus) gunpointFocus = null;
    ped._covered = false; ped._coverGrace = 0;
    ped.surrender = false; ped.surrenderT = 0; ped.poseHandsUp = false; ped.poseAimBack = false;
    if (ped.char) { ped.char.handsUp = false; ped.char.surrender = false; }
    ped.rage = null; ped.pause = 0; ped.robbable = false; ped._faceHold = 0; ped.poseCower = 0;
    ped._cbResp = null; ped._cbUntil = 0; ped._cbAfter = null;
    ped.fear = Math.max(ped.fear || 0, 10); ped.alarmed = Math.max(ped.alarmed || 0, 6);
    ped._scareChoice = "bolt";
    ped._scareUntil = ped._shotEscapeUntil = now + 4500 + roleHash(ped, 0x5C07) * 1800;
    if (!running) fleeFrom(ped, x, z);
    ped._fleeTill = Math.max(ped._fleeTill, ped._shotEscapeUntil);
    return true;
  }
  CBZ.citySurvivedShot = survivedShot;
  /* SHOT, ON HIS FEET, AND HE HAS A GUN: it comes out and he shoots back at whoever did it. Nothing he was in the middle of
     comes first: a word to you, his hands up, a seat, a run for it. For a quarter of a minute he does not weigh it up either
     (hitLately: sizeup's read, the bolt at low health, the quarrel kept to fists). False: he has none, or cannot. */
  function shotBack(ped, by) {
    if (!ped || !by || ped.dead || ped.ko > 0 || ped.child || ped.restraint || ped._custody || ped._order || CBZ.vitals?.cuffable?.(ped)) return false;
    const H = ped._holster, gun = (ped.armed && ped.weapon) || (H && H.weapon) || (!ped._noGun && ped._beltGun), W = gun && CBZ.weaponById && CBZ.weaponById(gun);
    if (!gun || W && W.melee) return false;
    if (ped._ladder && CBZ.cityLadder) CBZ.cityLadder.cancel(ped);
    if (ped.controlled && CBZ.cityErrand) CBZ.cityErrand.free(ped);
    if (H) { ped._holster = null; ped.ammo = H.ammo; }
    ped.armed = true; ped.weapon = gun; if (!(ped.ammo > 0)) ped.ammo = 12;
    if (ped._holstered && CBZ.actorHolster) CBZ.actorHolster(ped, false);
    if (!ped.inCar) { if (ped._propSeat || ped._propBed) CBZ.propStand?.(ped); else if (ped.char && ped.char.sitting) leaveSit(ped); }
    ped.surrender = false; ped.surrenderT = 0; ped.poseHandsUp = false; ped.poseCower = 0; if (ped.char) { ped.char.handsUp = false; ped.char.surrender = false; }
    ped._cbResp = null; ped._cbUntil = 0; ped._cbAfter = null; ped._routT = 0; ped._mugFleeT = 0; ped._squareUp = null; ped._fleeTill = 0; ped.pause = 0;
    ped.rage = ped.mem = by; ped.state = "fight"; ped.alarmed = Math.max(ped.alarmed || 0, 8); ped.attackCD = Math.min(ped.attackCD || 0, 0.25);
    ped._shotBackT = (CBZ.now || 0) + 15000;
    if (CBZ.gunDiscipline && CBZ.gunDiscipline.trigger) CBZ.gunDiscipline.trigger(ped, "ward", 3);
    return true;
  }
  const hitLately = (ped) => ped._shotBackT > (CBZ.now || 0);
  CBZ.cityShotBack = shotBack; CBZ.cityHitLately = hitLately;

  function markGunpoint(ped, hold, source) {
    if (!ped || ped.dead || ped.ko > 0 || ped.controlled || ped.restraint || escaping(ped)) return false;
    const B = A0();
    const boldEnough = ped.aggr >= (B.crook || 0.72) && (ped.armed || ped.aggr >= (B.violent || 0.88));
    if (ped.armed || boldEnough) return false;   // armed peds draw + aim back, never surrender
    const fresh = !(ped.surrender && ped.poseHandsUp);   // the moment the hands go up (the sweep re-arms every frame)
    ped.surrenderT = Math.max(ped.surrenderT || 0, hold || 0.55);
    ped.surrender = true;
    ped.state = "surrender";
    ped.speed = 0;
    ped.pause = Math.max(ped.pause || 0, 0.35);
    ped.fear = Math.max(ped.fear || 0, 10);
    ped.alarmed = Math.max(ped.alarmed || 0, 2.5);
    ped.robbable = true;
    ped.rage = null;
    // reactions.js reads poseHandsUp for fear face + lean ease while
    // character.js owns the arms via char.handsUp (reactions.js skips its
    // additive arm write whenever char.handsUp is set — single arm driver).
    ped.poseHandsUp = true; ped.poseAimBack = false;
    if (ped.char) ped.char.handsUp = true;
    if (ped.reportState) cancelReport(ped);
    const holder = source || CBZ.player;
    if (ped.group && holder?.pos && !ped._pointAt) {
      const dx = holder.pos.x - ped.pos.x, dz = holder.pos.z - ped.pos.z;
      if (dx * dx + dz * dz > 0.04) faceYaw(ped, Math.atan2(dx, dz), 1.0);
    }
    // "Okay! Okay!" — sometimes; the hands already said it
    if (fresh && CBZ.voice && CBZ.city) CBZ.voice.react(ped, "aimedAt", { by: source || CBZ.city.playerActor || CBZ.player, how: "handsUp" });
    return true;
  }
  CBZ.cityMarkGunpoint = markGunpoint;
  CBZ.cityFleeFrom = fleeFrom;     // sizeup.js: outclassed peds break and run
  CBZ.cityRallyGang = rallyGang;   // sizeup.js: hitting one ganger rallies the set

  // ============================================================
  //  THE CITY'S BODIES FOR CBZ.voice (systems/voice.js). voice decides HOW a
  //  person answers what they see; this is how a city body does each one,
  //  through the movement every ped already has (target / state / the motor's
  //  face hold / fleeFrom / markGunpoint). The in-between bodies the street
  //  never had live here: a glance (stop, look, carry on), a walk off at a
  //  quicker clip, a hurry, a cross to the other kerb.
  // ============================================================
  function vAway(ped, sx, sz, ahead, side) {
    let ax = ped.pos.x - sx, az = ped.pos.z - sz;
    const am = Math.hypot(ax, az) || 1; ax /= am; az /= am;
    const s = roleHash(ped, 0x51DE) < 0.5 ? 1 : -1;      // which kerb is a person's own habit
    ped.path = null; ped.finalGoal = null;
    ped.target.set(ped.pos.x + ax * ahead - az * s * side, 0, ped.pos.z + az * ahead + ax * s * side);
    ped.state = "walk"; ped.pause = 0;
    ped._notedT = Math.max(ped._notedT || 0, 5);          // own the next steps (no gawk/goal override)
    ped._reactHold = Math.max(ped._reactHold || 0, 2.5);
  }
  function vHurry(ped, mul, secs) { ped._vHurryMul = mul; ped._vHurryT = Math.max(ped._vHurryT || 0, secs); }
  function vActor(by) {
    if (!by) return null;
    if (by === CBZ.player || by.isPlayer) return (CBZ.city && CBZ.city.playerActor) || by;
    return by;
  }
  function cityPerform(ped, how, ctx) {
    if (!ped || !ped.pos || ped.dead || ped.ko > 0 || ped.controlled || ped.vendor || ped.inCar) return false;
    const sx = ctx.sx, sz = ctx.sz;
    const by = vActor(ctx.by);
    // WHOEVER IS AT WORK STAYS AT HIS PLACE (keepers.js has his fear, staffThink
    // stands him back up): sent off, he took one step and was put back, over and over
    // whoever stands and watches a fight has made up his mind about it: only something worse moves him
    if (ped._cbResp === "watch" && how !== "watch" && CBZ.cityBrain && CBZ.cityBrain.unwatch) {
      if (how === "glance" || how === "walkOff" || how === "hurry" || how === "backOff" || how === "ignore") return true;
      CBZ.cityBrain.unwatch(ped);
    }
    if (ped.staffPost && !ped._keepFree) how = how === "walkOff" || how === "hurry" || how === "backOff" || how === "watch" ? "glance" : how === "sprint" ? "cower" : how;
    switch (how) {
      case "ignore": return true;
      case "glance": {
        if (ped.state === "flee" || ped.state === "fight" || ped.surrender) return false;
        // stop, look, look away and carry on: the existing face-you hold
        const f = ped._vFaceAt || (ped._vFaceAt = { x: 0, z: 0 });
        f.x = sx; f.z = sz; ped._faceAt = f;
        ped._faceT = Math.max(ped._faceT || 0, 0.55 + roleHash(ped, 0x61A7) * 0.6);
        return true;
      }
      case "watch": {
        if (ped.state === "flee" || ped.state === "fight" || ped.surrender) return false;
        return !!(CBZ.cityBrain && CBZ.cityBrain.watch && CBZ.cityBrain.watch(ped, sx, sz, by, ctx.victim)) || cityPerform(ped, "glance", ctx);
      }
      case "walkOff": vAway(ped, sx, sz, 6, 7); vHurry(ped, 1.3, 4); return true;
      case "hurry": vAway(ped, sx, sz, 12, 5); vHurry(ped, 1.7, 5); ped.fear = Math.min(10, (ped.fear || 0) + 1.5); return true;
      case "sprint": {
        if (ped._npcAttached && CBZ.cityUnseat) { try { CBZ.cityUnseat(ped, { state: "flee" }); } catch (e) {} }
        else if ((ped._propBed || ped._propLie) && CBZ.propWake) { try { CBZ.propWake(ped); } catch (e) {} }
        else if ((ped._propSeat || ped._deskAnchor) && CBZ.propStand) { try { CBZ.propStand(ped); } catch (e) {} }
        ped.surrender = false; ped.surrenderT = 0; ped.poseHandsUp = false; ped.rage = null;
        ped.fear = Math.max(ped.fear || 0, 8); ped.alarmed = Math.max(ped.alarmed || 0, 5);
        fleeFrom(ped, sx, sz);
        ped._reactHold = Math.max(ped._reactHold || 0, 2.2);
        CBZ.cityPanicRaise(ped.pos.x, ped.pos.z, 0.5);
        return true;
      }
      case "freeze": ped.speed = 0; ped.path = null; ped.state = "idle"; ped.pause = Math.max(ped.pause || 0, 1.2); faceTo(ped, sx, sz, 1.2); return true;
      case "cower": ped.poseCower = Math.max(ped.poseCower || 0, 1.4); ped.speed = 0; ped.pause = Math.max(ped.pause || 0, 1.2); return true;
      case "handsUp": return markGunpoint(ped, 1.6);
      case "backOff": {
        // a step or two back, still facing the trouble
        let ax = ped.pos.x - sx, az = ped.pos.z - sz;
        const am = Math.hypot(ax, az) || 1; ax /= am; az /= am;
        ped.path = null; ped.finalGoal = null;
        ped.target.set(ped.pos.x + ax * 2.6, 0, ped.pos.z + az * 2.6);
        ped.state = "walk"; ped.pause = 0; ped._notedT = Math.max(ped._notedT || 0, 3);
        faceTo(ped, sx, sz, 1.6);
        vHurry(ped, 0.8, 1.6);
        return true;
      }
      case "squareUp": case "call":
        ped.speed = 0; ped.path = null; if (ped.state === "walk" || ped.state === "wander") ped.state = "idle";
        ped.pause = Math.max(ped.pause || 0, 1.4);
        faceTo(ped, sx, sz, 1.8);
        return true;
      case "draw":
        faceTo(ped, sx, sz, 1.8);
        ped.speed = 0; ped.pause = Math.max(ped.pause || 0, 1.2);
        if (ped.armed || ped._holster) { drawOnAim(ped); ped.poseAimBack = true; ped.poseHandsUp = false; }
        return true;
      case "fight":
        if (!by || ped.restraint) return false;
        ped.rage = by; ped.state = "fight";
        return true;
      case "help": {
        if (!by || ped.restraint) return false;
        // a hard one goes in with his hands; the rest close and shout
        if ((ped.aggr || 0) >= (A0().bold || 0.5) || ped.armed) { ped.rage = by; ped.state = "fight"; }
        else { ped.state = "confront"; ped.path = null; ped.target.set(sx, 0, sz); }
        return true;
      }
      case "holdFriend": {
        // she takes his arm and they go the other way together
        vAway(ped, sx, sz, 9, 6); vHurry(ped, 1.35, 4);
        const f = ctx.friend;
        if (f && !f.dead && !f.controlled && !f.companion && f.pos) {
          f.rage = null; if (f.state === "confront" || f.state === "fight") f.state = "walk";
          f.path = null; f.finalGoal = null; f.pause = 0; f._notedT = Math.max(f._notedT || 0, 5);
          f.target.set(ped.target.x + 0.9, 0, ped.target.z + 0.9); f.state = "walk";
          f._vHurryMul = 1.35; f._vHurryT = 4;
        }
        return true;
      }
    }
    return false;
  }
  const _vNearBuf = [];
  function cityNear(x, z, r, out) {
    const peds = CBZ.cityPeds || [];
    const r2 = r * r;
    if (_collect(_vNearBuf, x, z, r, 0)) {
      for (let i = 0; i < _vNearBuf.n; i++) {
        const p = _vNearBuf[i];
        const dx = p.pos.x - x, dz = p.pos.z - z;
        if (!p.dead && dx * dx + dz * dz < r2) out.push(p);
      }
      _vNearBuf.length = 0;
      return out;
    }
    for (let i = 0; i < peds.length; i++) {
      const p = peds[i];
      if (p.dead) continue;
      const dx = p.pos.x - x, dz = p.pos.z - z;
      if (dx * dx + dz * dz < r2) out.push(p);
    }
    return out;
  }
  if (CBZ.voice) { CBZ.voice.setPerform(cityPerform, "city"); CBZ.voice.setNear(cityNear, "city"); }

  // ============================================================
  //  CBZ.cityScare(actor, threat, opts) -> "bolt" | "freeze" | "hold"
  //
  //  OWNER (2026-07-27): "right now NPCs can't stand up and run away. Yes,
  //  with a gun pointed some should [put] hands up, but some should stand up
  //  and run away."
  //
  //  ONE answer to "somebody dangerous is right there — what does this person
  //  do", and the whole point is that it is NOT a coin flip. Every input is
  //  something the game already knows:
  //    • sizeup.js's citySizeUp already answers "does this person dare fight";
  //      anybody who dares, and can, is left to the brain they already have.
  //    • DISTANCE decides freeze vs. run. Nobody outruns a gun at four metres
  //      and everybody knows it, so a muzzle in your face FREEZES you and the
  //      same muzzle across the room makes you bolt.
  //    • PANIC IS CONTAGIOUS. Every bolt raises a decaying local panic field
  //      and the field feeds back into the next person's odds — which is what
  //      makes a stand empty as a WAVE instead of as N independent dice. Point
  //      a gun at a full bowl and the ripple outward IS the spectacle.
  //    • The choice is drawn from the person's OWN stable hash, not a die: the
  //      same person is always the one who runs. "A runner" is a character
  //      trait; re-rolling it every 3 seconds is what makes crowds read fake.
  //
  //  AND IT IS THE ONE PLACE A BODY GETS OUT OF A SEAT. npclife's syncAttached
  //  re-asserts an attached body's seat transform every frame, so a seated body
  //  cannot be nudged, shoved or scared out of a chair — DETACHING is the only
  //  exit and CBZ.cityUnseat (island_airport.js) is the shared call that does
  //  it. A propuse-seated body leaves through CBZ.propStand. Neither is
  //  re-implemented here.
  //
  //  Adoption is one line and it REPLACES the hands-up-or-run branch the caller
  //  was writing anyway (sizeup.js's citySizeUpFold is exactly that branch, and
  //  is now this). Degrade-safe: with peds.js absent every caller keeps its own
  //  inline fallback.
  // ============================================================
  const PANIC = [];
  const PANIC_R = 26, PANIC_LIFE = 7;
  CBZ.cityPanicRaise = function (x, z, amt) {
    PANIC.push({ x: x, z: z, a: amt || 1, t: 0 });
    if (PANIC.length > 32) PANIC.shift();
    // THE PEOPLE AROUND IT SEE IT (systems/voice.js): the field is nerve; who
    // actually runs is decided by sight, ring by ring, from this spot
    if (CBZ.voice) CBZ.voice.runnerAt(x, z, amt || 1);
  };
  CBZ.cityPanicAt = function (x, z) {
    let s = 0;
    for (let i = 0; i < PANIC.length; i++) {
      const p = PANIC[i];
      const dx = p.x - x, dz = p.z - z, d2 = dx * dx + dz * dz;
      if (d2 > PANIC_R * PANIC_R) continue;
      s += p.a * (1 - Math.sqrt(d2) / PANIC_R) * Math.max(0, 1 - p.t / PANIC_LIFE);
    }
    return Math.min(2.5, s);
  };
  // where is it COMING FROM? the panic-weighted centre of the field around
  // (x,z) — a bystander who only saw people running runs the way they ran.
  CBZ.cityPanicFrom = function (x, z, out) {
    let s = 0, sx = 0, sz = 0;
    for (let i = 0; i < PANIC.length; i++) {
      const p = PANIC[i];
      const dx = p.x - x, dz = p.z - z, d2 = dx * dx + dz * dz;
      if (d2 > PANIC_R * PANIC_R) continue;
      const w = p.a * (1 - Math.sqrt(d2) / PANIC_R) * Math.max(0, 1 - p.t / PANIC_LIFE);
      s += w; sx += p.x * w; sz += p.z * w;
    }
    if (!(s > 0)) return false;
    out.x = sx / s; out.z = sz / s;
    return true;
  };
  function panicDecay(dt) {
    for (let i = PANIC.length - 1; i >= 0; i--) {
      PANIC[i].t += dt;
      if (PANIC[i].t > PANIC_LIFE) PANIC.splice(i, 1);
    }
  }

  CBZ.cityScare = function (a, threat, opts) {
    if (!a || a.dead || a.ko > 0 || a.isPlayer || a.controlled) return "hold";
    opts = opts || {};
    const now = (CBZ.now != null ? CBZ.now : (typeof performance !== "undefined" ? performance.now() : 0));
    if (escaping(a)) return "bolt";
    if ((a._scareUntil || 0) > now) return a._scareChoice || "hold";
    const tp = threat && threat.pos;
    const dist = tp ? Math.hypot(a.pos.x - tp.x, a.pos.z - tp.z) : 99;
    // trained bodies and anyone who dares hold their ground keep the brain they
    // already have — this function never overrides a fight.
    if (a.kind === "cop" || a.kind === "security" || a.rampage) return "hold";
    if (a.armed && (!CBZ.citySizeUp || CBZ.citySizeUp(a, threat))) return "hold";
    a._scareUntil = now + 3400;
    const local = threat && (threat === CBZ.player || threat === CBZ.city?.playerActor);
    const attArmed = threat && (local ? !!CBZ.cityHasGun?.() : !!threat.armed);
    const aimed = attArmed && dist < 12 && (local ? a === gunpointFocus : !threat.isPlayer || threat.aim);
    // THE ANSWER IS THE BRAIN'S (threat.respond): distance, the gun, this
    // person's own nerve, and the panic around them (fed in as morale rattle
    // by brain_city — every bolt raises the field, so a stand empties as a
    // WAVE). A seat is a trap and they know it: sitting is extra rattle.
    let runs;
    const CB = CBZ.cityBrain;
    if (CB && CB.adopt(a)) {
      if (opts.seat && CBZ.brain.morale) CBZ.brain.morale.rattle(a, 0.12);
      if (opts.bias && CBZ.brain.morale) CBZ.brain.morale.rattle(a, Math.max(0, opts.bias));
      const r = CB.respond(a, threat || null, tp ? tp.x : a.pos.x, tp ? tp.z : a.pos.z, attArmed, aimed, null);
      runs = r === "flee" || r === "cover";
    } else {
      runs = roleHash(a, 0x5CA7) < 0.16 + CBZ.cityPanicAt(a.pos.x, a.pos.z) * 0.34 + Math.min(0.44, dist * 0.028) - (attArmed && dist < 5.5 ? 0.38 : 0);
    }
    if (!runs && aimed && markGunpoint(a, 2.4, threat)) {
      a._scareChoice = "freeze";
      return "freeze";
    }
    // BOLT. Out of the seat FIRST — a held body cannot flee, and the hold is
    // re-asserted every frame, so anything short of a detach is a body running
    // on the spot in its chair.
    if (a._npcAttached && CBZ.cityUnseat) { try { CBZ.cityUnseat(a, { state: "flee" }); } catch (e) {} }
    else if ((a._propBed || a._propLie) && CBZ.propWake) { try { CBZ.propWake(a); } catch (e) {} }
    else if ((a._propSeat || a._deskAnchor) && CBZ.propStand) { try { CBZ.propStand(a); } catch (e) {} }
    a.surrender = false; a.surrenderT = 0; a.poseHandsUp = false; a.poseAimBack = false;
    a.rage = null; a.pause = 0;
    a.fear = Math.max(a.fear || 0, 10);
    a.alarmed = Math.max(a.alarmed || 0, 6);
    // a keeper who bolts leaves his post (city/keepers.js lets the legs go)
    if (a.vendor || a.staffPost) a._keepFree = true;
    if (tp) fleeFrom(a, tp.x, tp.z); else a.state = "flee";
    // the first ring knows why ("He's got a gun!"), and is news to the next
    if (CBZ.voice) CBZ.voice.react(a, attArmed ? "seeGun" : "seeRun", { by: threat || null, how: "sprint", why: attArmed ? "gun" : null, ring: 0 });
    CBZ.cityPanicRaise(a.pos.x, a.pos.z, 1);
    a._scareChoice = "bolt";
    return "bolt";
  };

  // ============================================================
  // One deliberate hold-up. The actual aim ray chooses one body from the
  // near grid. Check visibility only on the winner. The card, the sweep
  // and slow brain updates must all agree about who has a gun on them.
  // ============================================================
  let gunpointFocus = null, gunpointTime = 0;
  const gpDir = new THREE.Vector3();
  const gpPick = { ped: null, score: Infinity };
  function gunpointCandidate(ped, p, origin, fx, fz, slope, reach) {
    if (!ped || !ped.pos || ped.dead || ped.ko > 0 || ped.controlled || ped.restraint ||
        ped.companion || ped._parked || ped.recruited || ped._custody || ped._turned ||
        ped._inTrunk || ped._stormer || ped._order || ped._protUnit || escaping(ped)) return;
    const b = ped.pos, dx = b.x-p.x, dz = b.z-p.z, d2 = dx*dx + dz*dz;
    if (d2 > reach*reach || d2 < 0.16 || dx*fx + dz*fz <= 0) return;
    const ox = b.x-origin.x, oz = b.z-origin.z, along = ox*fx + oz*fz;
    const miss = Math.abs(ox*fz - oz*fx);
    if (along <= 0 || miss > 0.44 + 0.04*along) return;
    const y = (origin.y || 0) + (origin === p ? 1.45 : 0) + slope*along - (b.y || 0);
    if (y < -0.15 || y > 2.05) return;
    const score = along + miss*5;
    if (score < gpPick.score) { gpPick.ped = ped; gpPick.score = score; }
  }
  function gunpointPick(p, origin, fx, fz, slope, reach, list, medics) {
    gpPick.ped = null; gpPick.score = Infinity;
    for (let i=0; list && i<list.length; i++) gunpointCandidate(list[i],p,origin,fx,fz,slope,reach);
    for (let i=0; medics && i<medics.length; i++) gunpointCandidate(medics[i],p,origin,fx,fz,slope,reach);
    const best = gpPick.ped, b = best?.pos;
    if (!b || CBZ.vitals?.cuffable?.(best) ||
        CBZ.clearLineOfFire?.(p.x, (p.y || 0)+1.45, p.z, b.x, (b.y || 0)+1.25, b.z) === false) return null;
    return best;
  }
  function holdTime(p) { return 0.16 + 0.22 * roleHash(p, 0xA19); }
  CBZ.cityGunpointTarget = () => gunpointFocus?._covered && !escaping(gunpointFocus) ? gunpointFocus : null;
  // A remote body transmits its character heading (+Z), not camera yaw.
  CBZ.cityRemoteGunpoint = function (r) {
    const h = r.group?.rotation.y;
    const mark = r.aim && !r.driving && !r.dead && !r.loading && r.armed && r.pos &&
        !(r._gunfireUntil > (CBZ.now || 0)) && Number.isFinite(h) ?
      gunpointPick(r.pos, r.pos, Math.sin(h), Math.cos(h), 0, 7, CBZ.cityPeds) : null;
    const now = CBZ.now || 0;
    if (r._gunpointFocus !== mark) { r._gunpointFocus = mark; r._gunpointSince = now; }
    if (mark && now - r._gunpointSince >= holdTime(mark)*1000) markGunpoint(mark, 0.65, r);
  };

  /* A GUN LEVELLED AT AN ARMED MAN BRINGS HIS OUT. "aimed-at" was a named
     draw reason in the gun discipline (systems/actorweapons.js) that nothing
     ever raised: the sweep squared him up (poseAimBack) while his gun stayed
     on the belt, so he levelled an empty hand at you. Off the belt first
     (city/brain_city.js keeps a holstered gun as a `_holster` record with
     armed=false; CBZ.actorHolster's `_holstered` is the other belt), then the
     discipline draws it now and holds it on the mark while you keep aiming. */
  function drawOnAim(ped) {
    if (!ped || ped.dead) return;
    if (ped._holster && CBZ.cityBrain && CBZ.cityBrain.unholster) CBZ.cityBrain.unholster(ped);
    if (ped._holstered && ped.armed && CBZ.actorHolster) CBZ.actorHolster(ped, false);
    if (ped.armed && CBZ.gunDiscipline) CBZ.gunDiscipline.trigger(ped, "aimed-at");
  }
  function coverGunpoint(ped, P) {
    ped._coverGrace = 0.45; ped._covered = true;
    _coverAdd(ped);
    if (ped._keepBusy || ped._keepCalm) return;
    if (ped.armed || ped._holster) {
      const freshAim = !ped.poseAimBack && ped.state !== "fight";
      drawOnAim(ped);
      if (ped.state !== "fight") { ped.poseAimBack = true; ped.poseHandsUp = false; }
      if (freshAim && CBZ.voice) CBZ.voice.react(ped, "aimedAt", { by: CBZ.city?.playerActor || P, how: "draw" });
    } else if (ped._npcAttached || ped._propSeat || ped._propBed || ped._propLie || ped._deskAnchor ||
        ped.state === "sit" || ped.aggr >= (A0().violent || 0.88)) {
      CBZ.cityScare(ped, CBZ.city?.playerActor || P, {seat:true});
    } else markGunpoint(ped, 0.5);
  }
  function gunpointSweep(dt) {
    const P = CBZ.player;
    if (!P || P.dead || P.driving || !CBZ.cityHasGun?.() || CBZ.fpsFiring?.() || !(CBZ.isADS?.() ?? CBZ.fpsAimHeld?.())) {
      gunpointFocus = null; gunpointTime = 0;
      _clearGunpointPoses(); return;
    }
    const grid = _scanOn && _collect(_gpBuf, P.pos.x, P.pos.z, 11, 0);
    if (grid) { _gpBuf.length = _gpBuf.n; _audit.gridRoutedCalls++; }
    else { _audit.linearFallbackCalls++; _audit.linearVisited += CBZ.cityPeds.length; }
    const ray = CBZ.playerAimDir?.(gpDir), len = ray ? Math.hypot(ray.x, ray.z) : 0;
    const yaw = CBZ.cam?.yaw || 0;
    const chosen = ray && len < 0.15 ? null : gunpointPick(P.pos, (ray && CBZ.camera?.position) || P.pos,
      len ? ray.x/len : -Math.sin(yaw), len ? ray.z/len : -Math.cos(yaw), len ? ray.y/len : 0,
      11, grid ? _gpBuf : CBZ.cityPeds, CBZ.cityMedics);
    _gpBuf.length = 0;
    if (chosen !== gunpointFocus) { gunpointFocus = chosen; gunpointTime = 0; }
    if (chosen && (gunpointTime += Math.min(dt, 0.1)) >= holdTime(chosen)) coverGunpoint(chosen, P);
    // Only bodies previously covered can require the look-away grace beat.
    for (let i = _coverList.length - 1; i >= 0; i--) {
      const ped = _coverList[i];
      if (ped.controlled || ped.restraint) ped._covered = false;
      if (ped._covered && ped !== chosen && !ped.dead) _relaxGunpoint(ped, dt);
      if (!ped._covered || ped.dead) { ped._inCoverList = false; _coverList.splice(i, 1); }
    }
  }
  // ease a ped out of a gunpoint pose once you stop aiming at it (after a grace
  // window), letting it return to whatever it was doing.
  function _relaxGunpoint(ped, dt) {
    if ((ped._coverGrace -= dt) > 0) return;
    ped._covered = false; ped._coverGrace = 0; ped._aimT = 0;
    ped.poseAimBack = false;
    // RELEASE: fully tear down the surrender state, NOT gated on surrenderT.
    // markGunpoint re-arms surrenderT every aimed frame, so a ped actually held
    // at gunpoint never reaches here (it stays _covered); only the genuine
    // release path (holster / fists / aim away / out of range, past _coverGrace)
    // runs this. Previously this was gated behind surrenderT<=0 and never cleared
    // ped.surrender/surrenderT, so move()'s surrendering check stayed true forever
    // and the hands re-raised every frame.
    if (ped.poseHandsUp || ped.surrender || ped.state === "surrender") {
      ped.poseHandsUp = false;
      ped.surrender = false;
      ped.surrenderT = 0;
      if (ped.char) { ped.char.handsUp = false; ped.char.surrender = false; }
      if (ped.state === "surrender") {
        ped.state = "walk";
        // (he had a gun on him a second ago: he does not stroll on, he gets away from it)
        const P = CBZ.player;
        if (!ped.staffPost && !ped.vendor && P && P.pos) { vAway(ped, P.pos.x, P.pos.z, 16, 3); vHurry(ped, 1.6, 5); }
      }
    }
  }
  // Drop every held pose. This is the branch the sweep takes whenever you are
  // NOT holding a gun — i.e. most frames of most sessions — so walking the whole
  // crowd here cost more over a session than the aimed path ever did. The only
  // bodies it can act on are the ones holding a pose, and that is the list.
  function _clearGunpointPoses() {
    _audit.listRoutedCalls++;
    for (let i = 0; i < _coverList.length; i++) {
      const ped = _coverList[i];
      ped._inCoverList = false;
      if (!ped._covered) continue;
      if (ped.controlled || ped.restraint || ped.dead) { ped._covered = false; continue; }
      ped._coverGrace = 0; _relaxGunpoint(ped, 999);
    }
    _coverList.length = 0;
  }

  // ---- movement / engagement ----
  /* THE FEET ARE ON THE GROUND. move() used to end with `pos.y = 0` for every
     living body, so a ped standing on anything the world raised — the
     Executive Mansion's 0.30 m stylobate, a hall slab, motor-court paving, a
     graded relief — stood in it to the shins while the player beside him read
     CBZ.groundAt and stood on top. One law for both now: physics.js's
     groundAt (floorAt + the platform grid + moving decks). One exception the
     world already owns: a body occupy.js lifted to a storey with NO floor
     under him (a deck nobody registered as a platform) is held there by its
     sweep; a lifted body standing on a real floor (`_floorReal`, set by that
     sweep) is an ordinary resident of the floor and his feet are ours, so he
     can take the stairs.
     Sampled every frame on camera (a body on a stair must not step in 4 Hz),
     every FEET_FAR_T beyond FEET_NEAR. The step itself is CBZ.moves.feet —
     the one rule every AI body's height obeys (eased inside a step, a real
     fall off an edge). Flag PED_FEET_V1 (off → y = 0, as shipped). */
  const FEET_NEAR2 = 58 * 58, FEET_FAR_T = 0.4;
  if (CBZ.CONFIG.PED_FEET_V1 == null) CBZ.CONFIG.PED_FEET_V1 = true;
  function settleFeet(ped, dt) {
    const pos = ped.pos;
    if (CBZ.CONFIG.PED_FEET_V1 === false || !CBZ.groundAt) { pos.y = 0; return; }
    if (ped._occupyY > 0.2 && !ped._floorReal) return;
    const P = CBZ.player && CBZ.player.pos;
    const near = !P || ped.state === "fight" || ped.controlled || ((pos.x - P.x) * (pos.x - P.x) + (pos.z - P.z) * (pos.z - P.z)) < FEET_NEAR2;
    // a body that is far, or standing still, reuses its last sample for a
    // while — but ONLY on the spot it was sampled. The sample is a height at
    // an (x,z); a "standing" body is moved all the time by things that are
    // not its walk (a punch's stagger step, a shove, a knockback slide, the
    // crowd's depenetration), and a far one walks. Reused anywhere else it
    // was the road's height under a man now on the kerb: the victim of a
    // beating stood in the footway to the shins for a quarter second.
    // (a far walker re-asks every quarter metre — a kerb is never crossed
    // more than a stride on a stale height — instead of every frame)
    const tol = near ? 0.03 : 0.25;
    const still = ped._feetX != null && Math.abs(pos.x - ped._feetX) < tol && Math.abs(pos.z - ped._feetZ) < tol;
    if ((!near || !(ped.speed > 0.05)) && still) {
      ped._feetT = (ped._feetT || 0) - (dt || 0);
      if (ped._feetT > 0 && ped._feetY != null) { if (!near) pos.y = ped._feetY; return; }
    }
    ped._feetT = near ? 0.25 : FEET_FAR_T;
    ped._feetX = pos.x; ped._feetZ = pos.z;
    const M = CBZ.moves;
    if (near && M && M.feet) {
      const g = M.feet(ped, pos, dt);
      ped._feetY = g != null ? g : pos.y;
      return;
    }
    // far: a coarse sample, placed (nobody sees a far body ease)
    let g = M && M.ground ? M.ground(pos.x, pos.z, pos.y) : null;
    if (g == null) { try { g = CBZ.groundAt(pos.x, pos.z, pos.y); } catch (e) { g = 0; } }
    if (!Number.isFinite(g)) g = 0;
    ped._feetY = g;
    pos.y = g;
  }
  CBZ.cityPedSettleFeet = settleFeet;

  /* FACING IS A TURN, NOT A WRITE. Deciders (think(), the micro-behaviours,
     the gunpoint/greet/film reactions) run at 4-20 frame strides; a snap to
     atan2(...) there was a one-frame 180 on a standing body. They now say
     WHICH WAY and for how long (faceTo / faceYaw), and move() turns the body
     there every frame through CBZ.moves at the motor's bounded rate. A held
     facing only steers a body that is not travelling: a walker faces where he
     walks, then turns to the thing once he has stopped. */
  function faceYaw(ped, yaw, hold) {
    ped._faceYaw = yaw; ped._faceHold = Math.max(ped._faceHold || 0, hold || 0.6);
  }
  function faceTo(ped, x, z, hold) {
    const dx = x - ped.pos.x, dz = z - ped.pos.z;
    if (dx * dx + dz * dz < 1e-4) return;
    faceYaw(ped, Math.atan2(dx, dz), hold);
  }
  CBZ.cityPedFaceTo = faceTo;
  CBZ.cityPedFaceYaw = faceYaw;   // city/brain_city.js's executor faces through here
  /* A body that stops for something (a chat, a look at you, a stall, a post)
     stops its MOTOR as well: `brake` bleeds the walk off through the motor
     (a few tenths of a second, no pop); without it the motor is simply
     forgotten (a rooted vendor). Any held facing turns at the bounded rate. */
  const _mvStop = { speed: 0, stop: 0.3, face: null, lod: 1 };
  function standStill(ped, dt, brake) {
    const Mv = CBZ.moves; if (!Mv || !ped.group) return;
    const m = Mv.motor(ped);
    if (ped._faceHold > 0) ped._faceHold -= dt;
    const held = ped._faceHold > 0 ? ped._faceYaw : null;
    if (brake && m.speed > 0.05) {
      _mvStop.face = held;
      Mv.step(m, ped.pos, ped.group.rotation.y, ped.pos.x + m.vx, ped.pos.z + m.vz, _mvStop, dt);
      ped.group.rotation.y = m.yaw;
      if (CBZ.collideWalk) CBZ.collideWalk(ped.pos, PED_R, ped.pos.y + PED_FOOT, ped.pos.y + 1.7);
      return;
    }
    if (m.vx || m.vz || m.gs) Mv.reset(m, ped.pos);
    else { m.lx = ped.pos.x; m.lz = ped.pos.z; }
    // A LOOK IS HEAD FIRST (CBZ.moves.look): the head turns to the thing, the
    // feet follow only if the look holds. A fighter squaring up, or a man with
    // his gun out, turns his whole body at the motor's rate as before.
    if (held != null) {
      const combat = ped.state === "fight" || (ped._gd && ped._gd.lv >= 2);
      if (Mv.look && !combat) { ped.group.rotation.y = Mv.look(m, ped.group.rotation.y, held, dt); lookNeck(ped, m.neck); }
      else { ped.group.rotation.y = Mv.face(m, ped.group.rotation.y, held, dt); lookNeck(ped, Mv.lookRelax ? Mv.lookRelax(m, dt) : 0); }
    } else if (m.neck) lookNeck(ped, Mv.lookRelax(m, dt));
  }
  /* The head's share of a look rides the neck as an OFFSET (what we added
     last frame is taken back first), so it composes with the other neck
     writers (the ready pose's baked counter-turn, a stance's look) instead of
     overwriting them. Only a drawn body: off-screen nobody sees a head turn. */
  function lookNeck(ped, v) {
    const ch = ped.char, nk = ch && ch.neck;
    if (!nk) return;
    const was = ch._lookNeck || 0;
    if (Math.abs(v - was) < 1e-4) return;
    nk.rotation.y += v - was;
    ch._lookNeck = v;
  }

  // scratch options for the motor step (one per call, reused: no allocation)
  const _mo = {
    speed: 0, stop: 0.45, leg: false, accel: 3.6, face: null, strafe: false,
    vffX: 0, vffZ: 0, nbrs: null, nbrN: 0, radius: 0.32, lod: 0,
  };

  // how wide he is to a wall: his own half metre, but one who leans on it is close to it (and is not shot out of it when he goes)
  function bodyR(ped) {
    if (!ped._cr) return PED_R;
    const now = CBZ.now || 0, dt = Math.min(0.1, Math.max(0, (now - (ped._crT || now)) / 1000)); ped._crT = now;
    if (ped._lean && now - (ped._lean.at || 0) > 700) endLean(ped);       // (something else has him: he has left the wall)
    ped._cr = ped._lean ? LEAN_D - 0.02 : ped._cr + dt * 0.5;
    if (ped._cr >= PED_R) { ped._cr = 0; return PED_R; }
    return ped._cr;
  }
  /* WHOEVER IS DRAWN BUT STEPS ONLY EVERY n-TH FRAME IS DRAWN BETWEEN HIS LAST TWO STEPS: place, height and
     turn, no decision and no collision, one stride (a tenth to a fifth of a second) behind himself. Never past
     where he went, so nobody slides back when he stops or turns. The offset is laid on after everything has
     moved (before pedinstance.js reads him) and taken off before he is stepped again. */
  const strideWalkers = [], turnBy = function (a) { return Math.atan2(Math.sin(a), Math.cos(a)); };
  function between(p, every, more) {                    // more: frames until he is stepped again, if nobody says so each frame
    let q = p._on; if (!q) q = p._on = { on: false, in: false, f: -1, ev: 1, k: 0, v: 0, leg: false, x: 0, y: 0, z: 0, h: 0, tx: 0, ty: 0, tz: 0, th: 0 };
    if (!q.in) { q.in = true; q.k = 0; q.leg = false; q.v = p._mv ? p._mv.gs || 0 : p.speed || 0; q.x = q.tx = p.pos.x; q.y = q.ty = p.pos.y; q.z = q.tz = p.pos.z; q.h = q.th = p.group.rotation.y; strideWalkers.push(p); }
    q.ev = every; q.f = frame + (more || 0);
  }
  function setAt(p, x, y, z, h) { const a = p.pos, b = p.group.position; a.x = x; a.y = y; a.z = z; if (b !== a) { b.x = x; b.y = y; b.z = z; } p.group.rotation.y = h; }
  function walkBack(p) {
    const q = p._on, a = p.pos; q.on = false;
    // (whoever pushed him meanwhile keeps the push; whoever set him down elsewhere is right)
    if (Math.abs(a.x - q.x) < 1 && Math.abs(a.z - q.z) < 1) setAt(p, a.x === q.x ? q.tx : a.x + q.tx - q.x, a.y === q.y ? q.ty : a.y, a.z === q.z ? q.tz : a.z + q.tz - q.z, p.group.rotation.y === q.h ? q.th : p.group.rotation.y);
  }
  CBZ.between = { note: between, back: walkBack };      // (for whoever else strides: city/wildlife.js, city/dogs.js)
  /* ..AND HIS LEGS GO WITH HIM IN EVERY ONE OF THOSE PICTURES. They used to move only when he was stepped, so
     his body slid on over a leg that stood still for two, four, eight pictures: at forty metres everybody walked
     at a few frames a second. Now he borrows his stride (entities/gait.js borrow: a tenth of the price of his own) at the pace
     he is drawn going (q.v), and whoever has none to borrow, a cripple, a man under a load, or a walk nobody
     has practised yet, is simply stepped in every picture: so many of those a picture, the first come. */
  const OWN_WALKS = CBZ.isMobileDevice ? 8 : 32; let _ownWalks = 0;
  function mayStride(p) {
    const q = p._on, v = q && q.in ? q.v : p._mv ? p._mv.gs : 0;
    if (!(v > 0.25) || p._outN > 8 || !p.group || p.group.visible === false || !CBZ.gait || !CBZ.gait.lendable || CBZ.gait.lendable(p.char, v)) return true;
    // (and who was left out goes before the others the next time: it was the same one every picture, sliding on two still legs)
    return p._legWait = ++_ownWalks > OWN_WALKS && !p._legWait;
  }
  function legsOn(p, dt) {
    const q = p._on; if (!q || !q.in || !(q.v > 0.25) || p._outN > 8 || p.group.visible === false || !CBZ.gait || !CBZ.gait.borrow(p.char, q.v, dt, true)) return false;
    return q.leg = true;
  }
  CBZ.onAlways(95.9, function (dt) {
    for (let i = strideWalkers.length - 1; i >= 0; i--) {
      const p = strideWalkers[i], q = p._on, ox0 = q.x, oz0 = q.z; if (q.on) walkBack(p);
      const a = p.pos, g = p.group; let go = !g || g.visible === false || p.dead || p.ko > 0 || p.inCar || p._npcAttached || p._dormant;
      if (!go) {
        const h = g.rotation.y, far = Math.abs(a.x - q.x) + Math.abs(a.z - q.z) > 5;
        if (far) { q.x = a.x; q.y = a.y; q.z = a.z; q.h = h; q.k = 0; }
        else if (q.f >= frame) {                       // still on the stride: a step begins a new stretch
          if (a.x !== q.tx || a.z !== q.tz || h !== q.th) q.k = q.ev;
          const k = q.k > 1 ? 1 / q.k : 1; if (q.k > 0) q.k--;
          q.x += (a.x - q.x) * k; q.y += (a.y - q.y) * k; q.z += (a.z - q.z) * k; q.h += turnBy(h - q.h) * k;
        } else {                                        // he steps every frame again: he catches up with himself
          const k = Math.exp(-7 * dt), ox = (q.x - q.tx) * k, oy = (q.y - q.ty) * k, oz = (q.z - q.tz) * k, oh = turnBy(q.h - q.th) * k;
          q.x = a.x + ox; q.y = a.y + oy; q.z = a.z + oz; q.h = h + oh; go = Math.abs(ox) + Math.abs(oz) + Math.abs(oh) < 0.01;
        }
        q.tx = a.x; q.ty = a.y; q.tz = a.z; q.th = h;
        if (dt > 0 && !far) q.v += (Math.min(9, Math.hypot(q.x - ox0, q.z - oz0) / dt) - q.v) * (1 - Math.exp(-14 * dt));      // (his pace as he is drawn: legsOn)
      }
      if (go) { q.in = false; strideWalkers[i] = strideWalkers[strideWalkers.length - 1]; strideWalkers.pop(); continue; }
      setAt(p, q.x, q.y, q.z, q.h); q.on = true;
    }
  });
  let _dtPic = 1 / 60;                                 // the picture's own step (dt may be several, paid back at once)
  function move(ped, dt, animate, lod, d2) {
    if (lod == null) lod = animate ? 0 : 2;
    // HE HAS HIS HANDS ON SOMEBODY: systems/verbs.js walks him up, squares him and stops him. His own errand turned him back
    // to where he had been looking in the same step, and whoever he held swung on the end of it, 23 cm to and fro
    if (CBZ.verbs && CBZ.verbs.owns && CBZ.verbs.owns(ped)) return;
    // WHO LIES IN A BED AND CANNOT GET UP (city/hospital.js) is the bed's: nobody turns
    // him, walks him or talks him out of it. entities/moves_posture.js holds the pose.
    if (ped._bedfast && ped._propLie && !ped.dead && !(ped.ko > 0)) {
      ped.state = "sit"; ped.speed = 0; ped._faceT = 0; ped.chatT = 0; ped.moveOrder = null; ped.path = null;
      if (animate && !(CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(ped))) animChar(ped.char, 0, dt);
      return;
    }
    // physics.js owns the short vault/mantle trajectory once this pedestrian
    // commits. Keep it ahead of face/chat/wander steering so those ordinary
    // behaviours cannot pull the body back to the near side halfway through.
    const traversal = CBZ.characterTraversal;
    if (ped._traversal) {
      const ph = ped._phys;
      const interrupted = ped.dead || ped.inCar || ped.controlled || ped.ko > 0 ||
        (ph && (ph.air || ph.down > 0 || ph.heldBy));
      if (!traversal || !ped.char || interrupted) {
        if (traversal) traversal.cancel(ped, ped.char, false);
        else ped._traversal = null;
      } else if (traversal.step(ped, ped.char, dt, animate)) {
        return;
      }
    }

    // walked up to interact? they at least turn and LOOK at you (flag refreshed
    // by city/interact.js each frame the panel targets them). Calm people stop
    // and face you; someone fleeing / fighting / surrendering is too busy.
    if (ped._faceT > 0) {
      ped._faceT -= dt;
      const busy = ped.controlled || ped._cbzBag || ped.state === "flee" || ped.state === "fight" || ped.state === "confront" || ped.state === "surrender";
      if (!busy) {
        // _faceAt: a point they turn to instead of you (a local pointing the
        // way, city/interactions_rich.js); it lives exactly as long as _faceT
        const fa = ped._faceAt;
        if (fa) faceTo(ped, fa.x, fa.z, 0.3);
        else faceTo(ped, CBZ.player.pos.x, CBZ.player.pos.z, 0.3);
        if (ped._faceT <= 0) ped._faceAt = null;
        standStill(ped, dt, !ped.vendor);
        ped.speed = 0; ped.pause = Math.max(ped.pause, 0.3);
        if (animate) animChar(ped.char, ped._mv ? ped._mv.gs : 0, dt);
        if (!ped.vendor) { if (CBZ.collideWalk) CBZ.collideWalk(ped.pos, bodyR(ped), ped.pos.y + PED_FOOT, ped.pos.y + 1.7); settleFeet(ped, dt); }
        return;
      }
    }
    if ((ped.vendor || ped.staffPost) && !ped._keepFree) {
      // A KEEPER AT HIS POST (a shop vendor, posted bank staff): rooted, no
      // movement integration, no wander, but he SHOWS the gunpoint hands-up.
      // The gunpointSweep/markGunpoint set ped.surrender; we return before
      // move()'s own surrender->char.handsUp translation, so mirror it here.
      // The held pose (ped.char.pose, via animChar) shows while calm; hands-up
      // overrides it (animChar's arm precedence). Once city/keepers.js lets
      // him go (_keepFree) he moves like anybody else.
      if (ped.surrenderT > 0) { ped.surrenderT = Math.max(0, ped.surrenderT - dt); ped.surrender = true; }
      const surr = ped.surrender || ped.surrenderT > 0 || ped.state === "surrender";
      if (ped.char) { ped.char.surrender = false; ped.char.handsUp = !!surr; }
      if (surr) ped.poseHandsUp = true; else if (ped.poseHandsUp && !ped._covered) ped.poseHandsUp = false;
      ped.speed = 0;
      standStill(ped, dt, false);
      if (animate) animChar(ped.char, 0, dt);
      settleFeet(ped, dt);                       // a butler on the stylobate stands ON it
      return;
    }
    if (ped.inCar) { ped.speed = 0; if (ped._mv) CBZ.moves.reset(ped._mv, null); return; }   // out on the road; vehicles.js drives it
    if (ped.callT > 0) ped.callT -= dt;
    if (ped.chatT > 0) {
      ped.chatT -= dt;
      // (whoever walks by another's order, with his friends over a crossing or beside the President, says it as he goes)
      const o = ped.moveOrder, walks = !!o && (o.speed > 0.2 || Math.abs(o.vffX || 0) + Math.abs(o.vffZ || 0) > 0.2) && !(o.t > 0 && (CBZ.now || 0) - o.t > 500);
      if (walks) { if (ped.chatT <= 0 || ped.state === "chat") ped.state = "walk"; }
      else {
      ped.speed = 0;
      standStill(ped, dt, true);
      if (animate) animChar(ped.char, ped._mv ? ped._mv.gs : 0, dt);
      if (ped.chatT <= 0) ped.state = "walk";
      return;
      }
    }
    if (ped.attackCD > 0) ped.attackCD -= dt;
    if (ped.shootCD > 0) ped.shootCD -= dt;
    if (ped.surrenderT > 0) {
      ped.surrenderT = Math.max(0, ped.surrenderT - dt);
      ped.surrender = true;
    }

    // A POSTURE TRANSITION OWNS THE BODY (CBZ.moves: sitting down, getting up,
    // lying down, climbing into a bunk). The sequencer writes the transform and
    // animates the rig after this mover; stepping, re-posing or "interrupt-
    // clearing" its half-folded sit here would fight it every frame.
    if (CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(ped)) return;
    const st = ped.state;
    // LYING INTERRUPT: a sunbather / sleeper whose state flipped off "sit"
    // (shot, alarmed, panicked, scared, surrendering) must smoothly wake via
    // propWake instead of stepping upright or fighting moves_posture's hold.
    if (ped._propLie || (ped.char && ped.char.lying)) {
      if (st !== "sit") {
        if (CBZ.propWake) { try { CBZ.propWake(ped); } catch (e) {} }
        return;
      }
      ped.speed = 0;
      if (animate) animChar(ped.char, 0, dt);
      return;
    }
    // SIT INTERRUPT (C3): a seated desk worker stays in state "sit" only while
    // nothing pulled it out. think() runs before move() and flips the state to
    // flee/fight/confront/surrender on ANY threat/hit/gunpoint; a hit also routes
    // through hurtActor (high fear → flee next think). So if the body still carries
    // char.sitting but is no longer in "sit", an interrupt happened — drop the seat
    // (animChar stops the seated pose) and let the new state (already set) run. We
    // also let go of the claimed desk so it frees up (optional-chain; officejobs.js).
    if (ped.char && ped.char.sitting && st !== "sit") {
      ped.char.sitting = false;
      ped.char.seatRef = null;   // release the chair solve with the chair
      ped.char.typing = false;   // stood up → hands off the keys (character.js tap loop)
      if (CBZ.cityReleaseDesk) CBZ.cityReleaseDesk(ped);
    }
    // Never carry a stationary crouch/coverHead pose into an active flee or
    // fight — otherwise any brief speed dip (turning, bumping a crowd) drops
    // the runner straight into a mid-sprint squat and pops them back up.
    if (ped.char && (st === "flee" || st === "fight")) {
      if (ped.char.pose === "coverHead") ped.char.pose = null;
      if (ped.char.crouch && !(ped._pz && ped._pz.crouchWalk)) ped.char.crouch = false;
    }
    const surrendering = st === "surrender" || ped.surrender || ped.surrenderT > 0;
    if (ped.char) {
      // HANDS-UP must be HELD by animChar (character.js), exactly like the jail
      // crowd — animChar hard-damps the arms to the overhead surrender pose and
      // KEEPS them there. The old approach (leave char.handsUp OFF and let
      // reactions.js add the pose) decayed: animChar damps the arm channel back
      // toward idle every frame, and reactions' back-out/re-add additive can't
      // win that tug-of-war, so the hands shot up for a frame then sagged back
      // down (the "hands-up glitches back down" bug). Driving char.handsUp lets
      // animChar own the arms; reactions still adds the fear face + a tiny offset
      // on the already-raised base (no double-drive bow, because the poseHandsUp
      // SURRENDER branch adds no forward lean).
      ped.char.surrender = false;
      ped.char.handsUp = !!surrendering;
    }
    // keep the reactions.js pose flag in lock-step with the actual surrender state:
    // a ped that's surrendering has hands up; one whose surrender lapsed AND isn't
    // currently covered at gunpoint drops them (the gunpoint sweep owns the covered
    // case). This is what eases the arms back down when you look away / walk off.
    if (surrendering) ped.poseHandsUp = true;
    else if (ped.poseHandsUp && !ped._covered) ped.poseHandsUp = false;
    let spd = st === "walk" || st === "wander" ? strollOf(ped) : ped.baseSpeed;
    if (st === "flee") spd = Math.min(6.6, ped.baseSpeed * 2.6);      // (four to six and a half metres a second: for his life)
    else if (ped.reportState === "run") spd = ped.baseSpeed * 2.0;   // sprint to the cop to snitch
    else if (st === "fight" || st === "confront") spd = ped.baseSpeed * 1.7;
    else if (st === "chat" || st === "idle" || st === "film" || st === "surrender" || st === "sit") spd = 0;
    if (surrendering) spd = 0;
    if (ped.drugUser && ped.erratic > 0 && spd > 0) spd *= 1 + ped.erratic * 0.16;
    // a jogger keeps a brisk clip on its normal walk (derived from the role, so it
    // costs nothing to clean up — never persisted onto baseSpeed).
    if (spd > 0 && (st === "walk" || st === "wander") && ped._role === "jogger") spd = ped.baseSpeed * 1.5;
    // a shot leg, blood gone, still groggy from a knockout (systems/vitals.js)
    if (spd > 0 && ped._vt && CBZ.vitals) spd *= CBZ.vitals.speedMul(ped);
    if (spd > 0 && CBZ.smokeLungs && CBZ.smokeLungs.n > 0) spd *= CBZ.smokeLungs.slow(ped);      // blind and coughing (systems/smokelungs.js)
    // SOMEBODY CALLED YOU AND YOU ARE ACROSS THE STREET. city/boarding.js sets
    // this while a body is walking to a vehicle door (or to a dropped bag) far
    // enough away that a stroll would be absurd. It is a MULTIPLIER on the
    // shared mover, not a second one: the steering, the vault probe, the
    // depenetration and animChar's own run layer all still run, which is the
    // whole reason this is a flag and not a bespoke locomotion path.
    if (ped._boardRun && spd > 0) spd = Math.max(spd, ped.baseSpeed * 1.9);
    // WALKING OFF QUICKER (CBZ.voice): a man who saw something he wants no part
    // of leaves at a brisker walk or a hurry, not a sprint, for a few seconds
    if (ped._vHurryT > 0) {
      ped._vHurryT -= dt;
      if (spd > 0 && (st === "walk" || st === "wander")) spd *= 1.12 * (ped._vHurryMul || 1.3);
    }

    // ---- engagement ---------------------------------------------------------
    // WHY THIS LIVES IN move() AND NOT think(): think() is time-sliced (stride 4
    // for an active ped, 20 for a far one) while move() runs every frame for
    // anything visible or important. Tactical steering re-solved at 15 Hz reads
    // as a body twitching between decisions; the LOS/cover probes inside are
    // themselves throttled, so running the composition every frame costs a
    // handful of compares and buys smooth footwork.
    if (st === "fight" && ped.rage && !ped.rage.dead) {
      const d = Math.hypot(ped.rage.pos.x - ped.pos.x, ped.rage.pos.z - ped.pos.z);
      const hostageHold = !!(CBZ.cityHostageDeters && CBZ.cityHostageDeters(ped, ped.rage, (_hdO.weapon = ped.weapon, _hdO)));
      if (hostageHold && (ped.armed || g.cityHostage || (CBZ.cityHasGun && CBZ.cityHasGun()))) {
        if (ped.path) ped.path = null;
        if (ped.armed && CBZ.actorAimAt) CBZ.actorAimAt(ped, ped.rage);
        if (CBZ.cityHostageBark && d < 24) CBZ.cityHostageBark(ped, ped.gang ? "gang" : (ped.kind === "security" ? "security" : "civ"));
        const standLo = ped.armed ? 7.5 : 5.5, standHi = ped.armed ? 13 : 9.5;
        if (d < standLo && d > 0.05) {
          const ux = (ped.pos.x - ped.rage.pos.x) / d, uz = (ped.pos.z - ped.rage.pos.z) / d;
          ped.target.set(ped.pos.x + ux * 3, 0, ped.pos.z + uz * 3);
          spd = ped.baseSpeed * 0.55;
          ped._combatFace = ped.rage;
        } else if (d > standHi) {
          ped.target.set(ped.rage.pos.x, 0, ped.rage.pos.z);
          spd = ped.baseSpeed * 0.7;
          ped._combatFace = ped.rage;
        } else {
          spd = 0;
          faceTo(ped, ped.rage.pos.x, ped.rage.pos.z, 0.25);
        }
      } else {
      const IQ = iq();
      const prf = IQ && IQ.profile ? IQ.profile(ped) : null;
      // POSTURE (systems/combat_iq.js) — cover, the shooter token, the weapon's
      // own standoff band and the anti-clump spacing, written into ped.target,
      // which is the field this function already steers by. It returns the
      // slot: only a token holder is allowed to be shooting at all, which is
      // the whole answer to "a group of them all with guns is just chaos".
      let slot = "fire";
      if (IQ && IQ.posture && ped.armed && ped.ammo > 0) {
        slot = IQ.posture(ped, ped.rage, dt) || "fire";
        // a fighter is not running errands. A stale routine path left over from
        // before the fight would otherwise get shift()ed one node per frame the
        // moment the body settles onto its tactical point (the arrival branch
        // below consumes a path whenever it is standing on its target).
        if (ped.path) ped.path = null;
      }
      // THE 9 WAS THE BUG. Every armed NPC used to walk to 9.4 m before it was
      // allowed to pull the trigger, whatever it was holding — a rifleman closed
      // into shotgun range to open fire. The engagement distance is the WEAPON'S
      // now (pistol 14, rifle 26, sniper 46, shotgun 10).
      const gunner = !!(prf && prf.cls !== "none");
      // a fistfighter engages at the melee beat's own reach (the FSM needs to be
      // ticking while it circles at the edge of it); npcAttack still gates the
      // blow itself on 2.4 exactly as before.
      const want = gunner ? prf.hi + 0.4 : (ped.armed && !(CBZ.weaponById && (CBZ.weaponById(ped.weapon) || {}).melee) ? 9 : (ped._iqM ? (ped._vfS && ped._vfS.inRing ? 4.7 : 2.85) : 2.1));
      const mayFire = !gunner || slot === "fire" || slot === "peek";
      if (d <= want + 0.4 && mayFire) {
        npcAttack(ped, ped.rage, dt);
        const goalD = Math.hypot(ped.target.x - ped.pos.x, ped.target.z - ped.pos.z);
        if (goalD < (gunner ? (IQ && IQ.arrive ? IQ.arrive(ped) : 0.9) : 0.25) || (!prf && !ped._iqM)) spd = 0;
      }
      // STOP TO SHOOT (systems/combat_iq.js 3b/3c). A gunner PLANTED on the
      // position it picked — or mid-burst anywhere — stands still and keeps
      // the spine on the mark. The old glitch lived exactly on this seam:
      // the mover lerped the body toward its goal heading every frame while
      // actorAimAt snapped it back at the target on every shot, and the
      // fighter ran-and-gunned through the tug-of-war. One contract now.
      if (gunner && IQ && IQ.moveGate) {
        const mg = IQ.moveGate(ped, ped.rage, d, slot);
        if (mg && mg.halt) {
          spd = 0;
          // the target can die inside this same frame (the gate firefight showed it): face it only while it exists
          if (ped.rage && ped.rage.pos) faceTo(ped, ped.rage.pos.x, ped.rage.pos.z, 0.25);
        }
      }
      // one of his own is in his line (mateInLane): he steps off it to the
      // other side, gun up, eyes on the mark, until he has a clear one
      if (ped._laneT > 0 && ped.rage && ped.rage.pos && d > 0.5) {
        ped._laneT -= dt;
        const nx = (ped.rage.pos.x - ped.pos.x) / d, nz = (ped.rage.pos.z - ped.pos.z) / d;
        ped.target.set(ped.pos.x + nz * ped._laneS * 2.4, 0, ped.pos.z - nx * ped._laneS * 2.4);
        spd = ped.baseSpeed * 0.95;
      }
      // COMBAT FOOTWORK FACES THE MARK. A short tactical hop — a peek step,
      // a separation shuffle, sliding one position over — is a SIDE-STEP, not
      // a jog: the spine stays on the threat and the legs do the moving. Only
      // short hops in engagement range qualify; a real reposition sprint still
      // faces where it runs. The locomotion block reads _combatFace.
      // HELD, NOT RE-ASKED: footwork that started stays footwork until the hop
      // is clearly a run (6 m out), so a goal sitting near the 4.5 m line can
      // not flip the spine between the mark and the road every frame.
      const wasCf = ped._combatFace === ped.rage;
      ped._combatFace = null;
      if (spd > 0 && CBZ.CONFIG.NPC_IQ_POSITIONS !== false && ped.sees !== false &&
          !(CBZ.pedNav && CBZ.pedNav.owns && CBZ.pedNav.owns(ped))) {
        const goalD2 = Math.hypot(ped.target.x - ped.pos.x, ped.target.z - ped.pos.z);
        if (gunner) {
          if (goalD2 < (wasCf ? 6 : 4.5) && d < prf.hi * 1.15 + (wasCf ? 7 : 4)) ped._combatFace = ped.rage;
        } else if (ped._iqM || d < (wasCf ? 5.0 : 3.6)) {
          // Unarmed/melee brawlers keep facing their opponent while circling/stepping back
          if (goalD2 < (wasCf ? 5.5 : 4.0)) ped._combatFace = ped.rage;
        }
      }
      }
    } else {
      if (ped._iqM && CBZ.combatIQ && CBZ.combatIQ.meleeReset) CBZ.combatIQ.meleeReset(ped);   // fight's over — drop the beat state
      // release a held position ONLY when posture() has genuinely stopped
      // driving this body (drives() = fresh stamp). A COMPANION's posture runs
      // from companionThink while its state is force-held at 'walk' — clearing
      // unconditionally here would wipe its committed spot every frame.
      if (ped._iqPos && !(CBZ.combatIQ && CBZ.combatIQ.drives && CBZ.combatIQ.drives(ped))) {
        ped._iqPos = null; ped._iqPlant = false;
      }
      if (ped._combatFace) ped._combatFace = null;
    }

    // loot pickup (tied hands can't scoop a gun off the pavement)
    if (st === "loot" && !ped.restraint) {
      const di = nearestDrop(ped.pos.x, ped.pos.z, 1.85, (_ndO.ped = ped, _ndO.y = ped.pos.y, _ndO));
      if (di >= 0) { pedTakeDrop(ped, di); ped.state = "walk"; }
    }

    if (ped._screamT > 0) ped._screamT -= dt;
    if (ped.posePoint > 0) ped.posePoint -= dt;   // the snitch point-out gesture window
    if (ped._probeT > 0) ped._probeT -= dt;   // off-screen wall-steer rate gate
    if (ped._faceHold > 0) ped._faceHold -= dt; // a held facing (faceTo) runs out
    if (ped._traverseProbeT > 0) ped._traverseProbeT -= dt; // running obstacle probe
    if (ped._rampT > 0) ped._rampT -= dt;      // rampager re-target / re-arm cadence
    if (ped._sfCD > 0) ped._sfCD -= dt;        // shoot-first re-check cadence (combat_iq)
    /* HOW TO GET THERE, asked once everybody has finished saying WHERE.
       think(), the routine goal picker, the flee solver and the raid router
       have all written `target` by this line; city/pednav.js turns whatever it
       says into the next step of a walk that exists — round the block, through
       the door — and leaves it alone when the straight line is already clear.
       It has to be HERE, not in an updater ahead of this one: everything above
       writes `target` and this function integrates in the same breath. */
    /* THE MOVE-ORDER SEAM. Another system that wants to place a body — the
       President's detail and escorts (city/protection.js) — sets
       `ped.moveOrder = { x, z, speed, stop, face, vffX, vffZ, strafe, leg }`
       and this mover steps toward it through CBZ.moves instead of reading
       `target` and the state's speed. The owner clears it (null). An order
       stamped with the frame clock (`t`, CBZ.now ms) that its owner stopped
       re-issuing is dropped here after 0.5 s, so a system that forgets a body
       never leaves it walking to a dead order. */
    if (ped.moveOrder && ped.moveOrder.t > 0 && (CBZ.now || 0) - ped.moveOrder.t > 500) ped.moveOrder = null;
    const order = ped.moveOrder || null;
    // the order's owner decides the pace (a hostage marched at gunpoint walks with his hands up)
    if (order) spd = order.speed != null ? order.speed : ped.baseSpeed;
    /* A ROUTINE PATH IS WALKED THROUGH, NOT STOPPED AT. Interior points of
       `ped.path` advance the moment the body is within a stride of them (the
       motor carries its speed round the corner as a `leg`); only the last one
       is arrived at, which is where the errand's pause/enter beat happens. */
    if (!order && ped.path && ped.path.length) {
      const p0 = ped.path[0];
      const pdx = p0.x - ped.pos.x, pdz = p0.z - ped.pos.z;
      const pass = ped.path.length > 1 ? 1.2 : 0.6;
      // (as near as the wall lets him is there, too: his errand was a door he could not get into, and he stood a metre from it for good)
      const pd2 = pdx * pdx + pdz * pdz, up = ped._mv && ped._mv.arrived && ped.path.length === 1; ped._arrT = up ? (ped._arrT || 0) + dt : 0;
      if (pd2 <= pass * pass || up && (pd2 < 5 || pd2 < 36 && ped._arrT > 2.5)) {
        ped._arrT = 0;
        ped.path.shift();
        if (ped.path.length) { ped.target.set(ped.path[0].x, 0, ped.path[0].z); ped._kerb = ped.path[0].over ? 0.01 : 0; ped._sideNav = false; }
        else {
          ped.path = null;
          // "goes in" (hidden a few seconds, then back out) ONLY where nobody
          // sees the doorway: in view he just stands at it and walks on.
          // It used to blink him out on the step and back in where he stood.
          if (ped.finalGoal && ped.finalGoal.home && inForNight(ped)) { if (!CBZ.leave || CBZ.leave.unseen(ped.pos)) ped.enterT = 20 + rng() * 20; }
          else if (ped.finalGoal && ped.finalGoal.enter && rng() < 0.5 && (!CBZ.leave || CBZ.leave.unseen(ped.pos))) {
            ped.enterT = 3 + rng() * 5;
            if (ped.finalGoal.bar && /evening|night/.test(dayPhase()) && roleHash(ped, 0x51D) < 0.45) CBZ.cityPedDrunk(ped, 150 + rng() * 150);
          }
          if (st !== "flee") ped.pause = Math.max(ped.pause, 0.4 + rng() * 1.5);
        }
      }
    }
    /* AT THE KERB. Who comes to a crossing waits there for the walk, facing the road, by the rule the crowd waits by
       (streetlife.js mayCross: the cars have had their red, and there is time to get over); no lights, he looks and
       goes. Once over he does not dawdle. Whoever runs, fights or walks by order does not ask. */
    const legOver = !order && ped.path && ped.path[0] && ped.path[0].over && (st === "walk" || st === "wander") ? ped.path[0] : null;
    if (ped._kerb > 0) {
      ped._kerb += dt;
      const L = CBZ.streetLife;
      if (!legOver || lod >= 2 || ped._boardRun || ped._vHurryT > 0 || !L || !L.mayCross || L.mayCross(legOver.over, ped._kerb, legOver.free) || ped._kerb > 16) ped._kerb = 0;
      else { spd = 0; faceTo(ped, legOver.x, legOver.z, 0.3); }
    }
    if (legOver && !(ped._kerb > 0) && spd > 0) spd = Math.max(spd, 1.55);
    const along = !order && ped.path && ped.path[0] && ped.path[0].side && !ped._sideNav;      // (straight along the pavement; held up there, the way-finder has it)
    if (along) {
      // (onto the line first, a few steps ahead of him, and along it: whoever set out from the kerb's edge met every lamp post)
      const q = ped.path[0], r = q.h ? q.x - ped.pos.x : q.z - ped.pos.z, s = r > 0 ? 2.6 : -2.6;
      if (q.c != null && Math.abs(r) > 3.2) { if (q.h) ped.target.set(ped.pos.x + s, 0, q.c); else ped.target.set(q.c, 0, ped.pos.z + s); } else ped.target.set(q.x, 0, q.z);
    }
    else {
      // (who was stopped on his way, for a word or a look, was told his place is where he stands, and stood there with the whole way still before him)
      if (!order && ped.path && ped.path.length && !(ped._kerb > 0) && Math.abs(ped.target.x - ped.pos.x) + Math.abs(ped.target.z - ped.pos.z) < 0.3 && Math.abs(ped.path[0].x - ped.pos.x) + Math.abs(ped.path[0].z - ped.pos.z) > 1.4) ped.target.set(ped.path[0].x, 0, ped.path[0].z);
      if (!order && !(ped._kerb > 0) && CBZ.pedNav) CBZ.pedNav.step(ped, dt);
    }
    let gx = order ? order.x : ped.target.x, gz = order ? order.z : ped.target.z;
    // (the man he is after stands on a car: to its side and no further, city/roadsense.js)
    const up = (st === "fight" || st === "confront" || ped._mob) && lod < 2 && CBZ.road && CBZ.road.offCar ? CBZ.road.offCar(ped, gx, gz) : null;
    const upX = gx, upZ = gz; if (up) { gx = up.x; gz = up.z; }
    // A fight or flight can replace the crowd's order between simulation
    // ticks. Bound the destination *before* the vault probe sees that target.
    const wall = ped._mob && CBZ.mob && CBZ.mob.boundary && CBZ.mob.boundary(ped);
    if (wall) {
      const q = wall.clampOut(gx, gz, _ctxOut);
      gx = q.x; gz = q.z;
    }
    const dx = gx - ped.pos.x, dz = gz - ped.pos.z, dist = Math.hypot(dx, dz);
    if (ped.pause > 0) ped.pause -= dt;
    // SIT-DOWN (C3): an office worker routed to a CLAIMED desk (finalGoal.sitDesk,
    // C5) takes the seat the moment it gets within ~1.3m of the desk anchor. SNAP
    // the group exactly onto the anchor, face anchor.face, record the anchor on the
    // ped, raise the char.sitting flag (character.js animChar drops the hips / folds
    // the thighs into a seated pose) and switch to state "sit" so the speed-gate
    // above pins it at 0 for the shift. We return BEFORE the depenetration passes —
    // the anchor is an authored, known-good seat point; a seated body must not be
    // shoved around by the desk colliders. Any interrupt (handled in think()) flips
    // the state off "sit" and the top-of-move clear lets the body go. Only enter
    // sit while genuinely calm (no rage / fear is its own flee path / not fleeing).
    if (st !== "sit" && ped.finalGoal && ped.finalGoal.sitDesk && !ped.rage &&
        ped.state !== "flee" && ped.state !== "fight" && !surrendering) {
      const anc = ped.finalGoal.anchor || ped.finalGoal;     // {x,z,face} (C2 anchor / finalGoal carry it)
      const adx = anc.x - ped.pos.x, adz = anc.z - ped.pos.z;
      if (adx * adx + adz * adz <= 1.3 * 1.3) {
        // THE LAST METRE IS A SIT, NOT A SNAP (CBZ.moves, entities/moves_posture.js):
        // turn to the desk, back onto the chair, hips down with the soles
        // planted. deskSeated() does the bookkeeping below when the hips land;
        // the snap stays only for a body the sequencer refuses.
        if (CBZ.moves && CBZ.moves.sit) {
          const spot = { x: anc.x, y: anc.y || 0, z: anc.z, face: anc.face != null ? anc.face : ped.group.rotation.y,
            lot: anc.lot, kind: anc.kind || "office", cushionH: anc.cushionH, floorBelow: anc.floorBelow };
          if (CBZ.moves.sit(ped, spot, { onDone: deskSeated })) { ped.path = null; ped.speed = 0; ped.pause = 0; return; }
        }
        // SEAT FLOOR FIX: the anchor carries its own floor height (a desk on
        // storey 5 is not at y=0). The old hard-coded 0 sank every upper-floor
        // worker to street level; anchors that don't declare a y still read 0.
        const ancY = anc.y || 0;
        ped.pos.x = anc.x; ped.pos.z = anc.z; ped.pos.y = ancY;        // snap onto the seat
        ped.group.position.set(anc.x, ancY, anc.z);
        if (anc.face != null) ped.group.rotation.y = anc.face;         // face the desk
        ped._deskAnchor = { x: anc.x, y: ancY, z: anc.z, face: anc.face, lot: anc.lot, kind: anc.kind || "office" };
        if (ped._mv) CBZ.moves.reset(ped._mv, ped.pos);
        ped.path = null; ped.speed = 0; ped.pause = 0;
        ped.state = "sit";
        if (ped.char) {
          ped.char.sitting = true;
          // THE REAL CHAIR SOLVE: entities/character.js only runs its
          // feet-on-the-floor seated pose when the rig is handed the seat's
          // cushion geometry. Desks whose builder DECLARED that geometry (the
          // CBZ.furnish kit does, always) now get it; anything undeclared gets
          // null back and keeps the legacy pose exactly as before. One line,
          // degrade-safe, and it upgrades itself as builders migrate.
          if (CBZ.propSeatRef) ped.char.seatRef = CBZ.propSeatRef(ped._deskAnchor);
          // a DESK seat is a WORKING seat: the seated pose runs the typing
          // tap loop (character.js) so an office floor visibly works, not
          // just sits. Flag-gated with the interiors doctrine.
          ped.char.typing = CBZ.CONFIG.INTERIORS_INTENTIONAL_V1 !== false;
        }
        if (animate) animChar(ped.char, 0, dt);
        return;
      }
    }
    // ALREADY SEATED: hold the seat every frame — pinned to the anchor (no drift, no
    // collide-shove from the desk geometry), seated pose, nothing else runs. An
    // interrupt flips the state off "sit" (think()), so we no longer land here and
    // the top-of-move clear releases the body back to normal locomotion.
    if (st === "sit") {
      const a = ped._deskAnchor;
      const ay = (a && a.y) || 0;                                       // SEAT FLOOR FIX (see above)
      if (a) { ped.pos.x = a.x; ped.pos.z = a.z; ped.group.position.set(a.x, ay, a.z); if (a.face != null) ped.group.rotation.y = a.face; }
      ped.pos.y = ay; ped.speed = 0;
      if (ped.char) {
        ped.char.sitting = true;
        if (!ped.char.seatRef && CBZ.propSeatRef) ped.char.seatRef = CBZ.propSeatRef(a);
      }
      if (animate) animChar(ped.char, 0, dt);
      return;
    }
    // A running NPC gets the same character-controller capability as the
    // player. Probe along the UNSTEERED goal heading first: steering sees the
    // obstacle as a wall and would otherwise turn away before the body ever
    // has a chance to vault it. Walkers still route around normally.
    const running = spd > 0 && dist > 0.65 &&
      spd >= Math.max(1.7, ped.baseSpeed * 1.42) && !ped.controlled && !surrendering;
    // Fleeing/reporting bodies are genuinely sprinting; ordinary joggers and
    // combat footwork can still vault, but do not throw gratuitous 360s.
    const sprinting = st === "flee" || ped.reportState === "run" ||
      spd >= ped.baseSpeed * 1.95;
    if (running && traversal && ped.char && (ped._traverseProbeT || 0) <= 0) {
      ped._traverseProbeT = 0.10 + (ped.slice & 3) * 0.015;
      const tx = dx / dist, tz = dz / dist;
      // An allowed goal beyond the corner can still cross a closed section.
      const reach = Math.min(2.5, dist);
      const crosses = wall && wall.clampOut(ped.pos.x + tx * reach, ped.pos.z + tz * reach, _ctxOut).moved;
      const started = !crosses && traversal.start(ped, ped.char, tx, tz, {
        speed: spd,
        radius: ped.radius || PED_R,
        height: (ped.char.metric && ped.char.metric.height) || 1.7,
        allowTop: false,              // NPC navigation has no rooftop goal graph
        cars: !up && !ped._mob,       // (one of a crowd goes round it: sixty of them ran from something, and every one went over the bonnet)
        goal: dist,                   // (over something only if where he is going lies beyond it)
        npc: true,
        running: true,
        sprinting,
      });
      if (started && traversal.step(ped, ped.char, dt, animate)) return;
    }

    /* ---- LOCOMOTION: CBZ.moves (entities/moves.js) executes the decided move.
       Everything above decided WHERE (target / moveOrder) and HOW FAST (spd);
       the motor gives the body a velocity (a real start, a real stop, a
       braking arrival that latches instead of hunting), a bounded turn rate
       (turn in place before stepping off, never a one-frame 180), predictive
       keep-right avoidance of the neighbours and a committed detour when a
       wall holds it. The rig is fed the MEASURED ground speed, so a body held
       on a wall stands still instead of running on the spot. */
    const Mv = CBZ.moves;
    const m = Mv.motor(ped);
    const _px0 = ped.pos.x, _pz0 = ped.pos.z;
    const limpMul = (ped.char && ped.char.limpSpeedMul != null ? ped.char.limpSpeedMul : 1) * (ped.char && ped.char.loadKg > 2 && CBZ.gait ? CBZ.gait.loadMul(ped.char) : 1);
    const cmdSpd = spd > 0 ? spd * limpMul : 0;
    const routed = !order && !along && !!(CBZ.pedNav && CBZ.pedNav.owns(ped));
    // a WAYPOINT is passed at speed; only a real destination is braked into
    let leg = false;
    if (order) leg = !!order.leg;
    else {
      if (routed) {
        const S = ped._nav;
        if (S && (S.slide > 0 || (S.pts && (S.i < S.pts.length - 1 || (S.pts.partial && !S.pts.sealed))))) leg = true;
      }
      if (ped.path && ped.path.length > 1) leg = true;
    }
    // WALLS, for a body with no planned route: cityNav's context kernel, wall
    // half only (neighbours are the motor's). Every frame on screen; four times
    // a second off it, or at once if the goal swung away from the held dir.
    let tx = gx, tz = gz;
    // (A BODY GOING THROUGH A DOOR walks straight at it. The wall kernel read
    // a shut or narrow doorway as a wall and turned him away from it — which
    // previously blocked aides, Secret Service agents on Kill orders, and
    // fleeing civilians from ever walking through a doorway so bodydoors.js
    // could swing the leaf open. Within 4.2 m of a passable door on his own
    // floor that lies ahead toward the goal, skip the wall kernel so he walks
    // cleanly through; anywhere else the kernel still steers round furniture.)
    let atDoor = false;
    if (lod < 2 && !order && !routed && cmdSpd > 0 && CBZ.bodyDoors && CBZ.bodyDoors.near) {
      const _dMask = lod === 0 ? 1 : 3;
      if (ped._atDoor || ped._atDoor === undefined || (((ped._tick | 0) + (ped.slice | 0)) & _dMask) === 0) {
        const near = CBZ.bodyDoors.near(ped.pos.x, ped.pos.z, 4.2, _doorNear);
        const ctrlPath = !!(ped.controlled && ped.path && ped.path.length);
        for (let i = 0; i < near.length && !atDoor; i++) {
          const c = near[i];
          if (c.y0 != null && Math.abs(c.y0 - (ped.pos.y || 0)) > 1.6) continue;
          const dcx = (c.minX + c.maxX) * 0.5 - ped.pos.x, dcz = (c.minZ + c.maxZ) * 0.5 - ped.pos.z;
          if (Math.hypot(dcx, dcz) >= 4.2) continue;
          if (ctrlPath) { atDoor = true; break; }
          if (CBZ.bodyDoors.passable && CBZ.bodyDoors.passable(ped, c) && (dcx * dx + dcz * dz) > -0.25) {
            atDoor = true;
          }
        }
        ped._atDoor = atDoor;
      } else {
        atDoor = ped._atDoor;
      }
    }
    if (atDoor || routed) ped._combatFace = null;
    // (nor along a pavement: the kernel keeps three metres off a wall, and the pavement is two metres wide)
    if (!order && !routed && !along && !atDoor && cmdSpd > 0 && dist > 1.2 && CBZ.cityNav && CBZ.cityNav.contextSteer) {
      const hx = dx / dist, hz = dz / dist;
      const psx = ped._prevSteerX || 0, psz = ped._prevSteerZ || 0;
      // A STEER IS A COMMITMENT: on screen it is re-asked ~7 times a second,
      // not every frame (a body between two walls had the kernel's winning
      // slot alternate frame to frame: the walker's "left-right" glance,
      // the largest class of yaw flips in the npc-intent trace). The goal
      // swinging away from the held direction still re-asks at once.
      if (!(ped._probeT > 0) || ((psx || psz) && psx * hx + psz * hz < 0.3)) {
        ped._probeT = lod === 0 ? 0.14 : 0.25 + (ped.slice & 3) * 0.05;
        // (the last metres to a place by a wall are walked straight: citynav.js lastLeg)
        const leg = CBZ.cityNav.lastLeg ? CBZ.cityNav.lastLeg(ped.pos.x, ped.pos.y || 0, ped.pos.z, hx, hz, dist, psx, psz) : 0;
        if (leg) { ped._prevSteerX = 0; ped._prevSteerZ = 0; }
        if (leg !== 1) {
          const out = CBZ.cityNav.contextSteer(ped.pos.x, ped.pos.z, hx, hz, null, 0, leg ? 0 : psx, leg ? 0 : psz, _ctxOut, 1, ped.pos.y || 0);
          if (out && (out.x || out.z)) { ped._prevSteerX = out.x; ped._prevSteerZ = out.z; }
        }
      }
      if (ped._prevSteerX || ped._prevSteerZ) {
        // the steered heading, at the goal's own distance (the arrival profile stays honest)
        tx = ped.pos.x + ped._prevSteerX * dist; tz = ped.pos.z + ped._prevSteerZ * dist;
      }
    } else { ped._prevSteerX = 0; ped._prevSteerZ = 0; }

    const o = _mo;
    o.speed = cmdSpd;
    o.stop = up ? 0.3 : order ? (order.stop != null ? order.stop : 0.35) : 0.45;
    o.leg = leg;
    o.accel = cmdSpd > 3 ? 5.5 : 3.6;
    o.vffX = order && order.vffX ? order.vffX : 0;
    o.vffZ = order && order.vffZ ? order.vffZ : 0;
    o.face = null; o.strafe = false;
    o.lod = lod;
    o.nbrs = null; o.nbrN = 0;
    const _cf = ped._combatFace;
    if (up && dist < 1.5) { o.face = Math.atan2(upX - ped.pos.x, upZ - ped.pos.z); o.strafe = true; }      // (looking up at him)
    else if (order && order.face != null) { o.face = order.face; o.strafe = !!order.strafe; }
    else if (_cf && _cf.pos && !_cf.dead && cmdSpd > 0) {
      // combat footwork: legs go sideways, the spine stays on the mark
      o.face = Math.atan2(_cf.pos.x - ped.pos.x, _cf.pos.z - ped.pos.z); o.strafe = true;
    } else if (ped._faceHold > 0 && (cmdSpd <= 0 || m.arrived)) o.face = ped._faceYaw;
    else if (ped._faceHold > 0 && cmdSpd > 0) ped._faceHold = 0;   // a walker faces where he walks: the look is spent
    // (a keeper walked to the vault at gunpoint squeezes past his colleagues
    // at their windows: city/keepers.js _keepThrough)
    if (lod === 0 && (d2 == null || d2 < 900) && !ped._keepThrough && (cmdSpd > 0 || o.vffX || o.vffZ)) {
      const n = gatherNbrs(ped, order ? !!order._street || !!ped._protRole : st === "walk" || st === "wander");
      if (n) { o.nbrs = _nbrO; o.nbrN = n; }
    }
    // A BODY AT REST LOOKS HEAD FIRST (CBZ.moves.look): a detail agent's
    // sector glance, a man turning to see who spoke. The motor holds the feet;
    // the look turns the head now and the body only if it holds. Not for a
    // fighter or a drawn gun (those square the body at the motor's rate).
    let restLook = null;
    if (o.face != null && Mv.look && lod === 0 && (m.arrived || cmdSpd <= 0.05) && !(o.vffX || o.vffZ) &&
        st !== "fight" && !(ped._gd && ped._gd.lv >= 2)) { restLook = o.face; o.face = null; }
    // a car stands in his way: round it (city/roadsense.js detour, the one rule; the only route that knows of cars is
    // president_office.js's, and bent a second time here it pressed him against a bumper in a knot of five)
    if (cmdSpd > 0 && lod < 2 && CBZ.road && CBZ.road.detour && !(ped._planT && (CBZ.now || 0) - ped._planT < 90)) { const v = CBZ.road.detour(ped, tx, tz); if (v) { tx = v.x; tz = v.z; o.leg = true; o.stop = 0.2; } }
    // a compensated off-screen tick (stride/stagger) is sub-stepped, never clipped
    let rem = dt;
    while (rem > 1e-5) {
      const h = rem > 0.1 ? 0.1 : rem;
      Mv.step(m, ped.pos, ped.group.rotation.y, tx, tz, o, h);
      ped.group.rotation.y = m.yaw;
      rem -= h;
    }
    // (people all over the pavement and no way round them: after a second of it he goes between them)
    if (ped._heldT < 0) ped._heldT = Math.min(0, ped._heldT + dt);
    else if (o.nbrN && cmdSpd > 0.5 && m.gs < 0.3 && !m.arrived) { ped._heldT = (ped._heldT || 0) + dt; if (ped._heldT > 1.2) ped._heldT = -2; }
    else if (ped._heldT) ped._heldT = 0;
    for (let i = 0; i < o.nbrN; i++) _nbrO[i] = null;
    if (restLook != null) { ped.group.rotation.y = Mv.look(m, ped.group.rotation.y, restLook, dt); lookNeck(ped, m.neck); }
    else if (m.neck) lookNeck(ped, Mv.lookRelax(m, dt));     // walking: eyes front again
    ped.speed = m.speed; ped._stepT = CBZ.now;
    // A DOOR HE MAY NOT OPEN (systems/bodydoors.js refused him: a flat he has
    // no key to, the Situation Room): a free walker gives the errand up and
    // his brain picks another; a scripted one (staff, the detail) keeps his
    // order and the navigator plans round it.
    if (m.doorBlockT > 1.4 && !ped.controlled && !order && (ped.path || ped.finalGoal)) {
      ped.path = null; ped.finalGoal = null; ped.pause = Math.max(ped.pause, 0.8);
      if (ped.target && ped.target.set) ped.target.set(ped.pos.x, 0, ped.pos.z);
    }
    // a stroller come to his spot takes his beat before the next errand: ONCE. (It was given to him again every
    // frame he stood there, so it never ran out, and the errand is picked when it has: two residents in three
    // stood where they were born, all day.)
    if (!order && m.arrived && !ped.path && (st === "wander" || st === "walk")) { if (!ped._beat) { ped._beat = true; ped.pause = Math.max(ped.pause, 0.4); } }
    else if (ped._beat) ped._beat = false;

    // "entered" a building: hide briefly then re-emerge (cheap life)
    // (he comes back out only where nobody is looking at the door, too)
    if (ped.enterT > 0) {
      ped.enterT -= dt; ped.group.visible = false; ped.speed = 0;
      if (ped.enterT <= 0) {
        if (ped.finalGoal && ped.finalGoal.home && inForNight(ped)) ped.enterT = 20 + rng() * 20;      // (in bed)
        else if (CBZ.leave && !CBZ.leave.unseen(ped.pos)) ped.enterT = 0.5;
        else { ped.group.visible = false; _pendingVisReveal.push(ped); }
      }
      return;
    }

    // NO TUNNELLING. A push-out only sees where the body ended up: a fast or
    // off-screen ped (a sprint, a stride tick integrating half a second) whose
    // centre crossed a thin wall or door leaf's middle was pushed out the FAR
    // side. So the net (systems/bodymove.js CBZ.bodyNet.settle) first takes
    // back whatever part of this frame's step crossed a face, then collide()
    // clears the overlap (it converges on its own: deepest first, two-plane
    // solve, up to four passes — the old 3x loop here predates that), then
    // the city bounds; a bounds clamp that moved him is cleared once more.
    if (CBZ.bodyNet) CBZ.bodyNet.settle(ped);
    if (CBZ.collideWalk) CBZ.collideWalk(ped.pos, bodyR(ped), ped.pos.y + PED_FOOT, ped.pos.y + 1.7);
    if (pedArena()) {
      const bx = ped.pos.x, bz = ped.pos.z;
      pedArena().clampToCity(ped.pos, PED_R);
      if (CBZ.collideWalk && (Math.abs(ped.pos.x - bx) > 0.002 || Math.abs(ped.pos.z - bz) > 0.002)) CBZ.collideWalk(ped.pos, bodyR(ped), ped.pos.y + PED_FOOT, ped.pos.y + 1.7);
    }
    if (wall) CBZ.mob.holdAtBoundary(ped);
    settleFeet(ped, dt);
    /* STUCK: the motor was carrying real speed and the walls ate most of it.
       An ERRAND gives up and picks a reachable goal; a chase, a flight or an
       order keeps its goal and leaves the way round to the motor's committed
       detour (CBZ.moves) — the old random +/-1.5 rad sidestep re-rolled its
       side every time and see-sawed. A routed body is walking the long way,
       not stuck. A fighter whose picked spot proved unreachable drops it. */
    const trying = m.blk > 0 ? Math.max(m.speed, m.want) : m.speed;      // (what holds him up has his speed: entities/moves.js)
    if (!order && trying > 0.3 && !m.arrived && dist > 0.5) {
      const moved = Math.hypot(ped.pos.x - _px0, ped.pos.z - _pz0);
      if (moved < trying * dt * 0.4) {
        ped._stuck = (ped._stuck || 0) + dt;
        if (ped._stuck > (!along && CBZ.pedNav && CBZ.pedNav.owns(ped) ? 5 : 0.45)) {          // (the long way round is no reason to stand for two minutes)
          ped._stuck = 0; if (along) { ped._sideNav = true; } else {
          const held = !!(CBZ.boardingHolds && CBZ.boardingHolds(ped));
          if (ped.state === "fight") {
            if (ped._iqPos) { ped._iqPos = null; ped._iqPlant = false; ped._iqRepoT = 0; }
          // (a CONTROLLED body is somebody's errand: a mark on his routine, a
          // detail man, a companion. Stuck for half a second, it used to be
          // handed a random routine goal here and walk off across the city
          // with state still "walk", so its owner never noticed.)
          } else if (ped.state !== "flee" && !held && !ped.controlled) { if (ped.finalGoal && ped.finalGoal.inn) ped._noKey = (CBZ.now || 0) + 60000; ped.path = null; pickRoutineGoal(ped); }
          }
        }
      } else if (ped._stuck) ped._stuck = 0;
    } else if (ped._stuck) ped._stuck = 0;
    if (animate) {
      // (one who is drawn between his steps has had his legs in the pictures since the last: this picture's share is left)
      const q = ped._on, legs = !!(q && q.in && q.leg); if (legs) q.leg = false; else if (m.gs > 0.25 && d2 < _ownR * _ownR) _ownIn++;
      if (CBZ.gait && CBZ.gait.share) CBZ.gait.share(ped.char, legs && q.v > 0.25 ? q.v : m.gs, legs ? _dtPic : dt, (legs || m.gs > 0.25 && d2 > _ownR * _ownR) && !ped.controlled && ped.state !== "fight");
      else animChar(ped.char, m.gs, dt);
    }
  }

  /* WHO WALKS HIS OWN WALK. Everybody within 22 m did, worked out joint by joint: a crowd of a hundred that ran had sixty of
     those a picture, and the pictures came half as often. The ring draws in round you until it holds as many as the
     device can do (never nearer than 8 m) and goes out again as the street empties; past it the stride is borrowed
     (entities/gait.js), and that is a whole stride, in every picture. */
  const OWN_RING = CBZ.isMobileDevice ? 12 : 48; let _ownIn = 0, _ownR = 22;
  function ownRing() { _ownR = Math.max(8, Math.min(22, _ownR * (_ownIn > OWN_RING ? 0.94 : _ownIn < OWN_RING * 0.75 ? 1.02 : 1))); _ownIn = 0; }

  // ---- per-frame update ----
  // PED_BRAIN_STAGGER (2026-08-03 slow-frame wave): this tick measured
  // 14.9ms/frame avg at 560 peds (in-game perfReport, top updater in the
  // whole game). Bodies beyond the 95m VIS_D2 draw band aren't rendered, so
  // their think/walk runs every 3rd frame with the skipped frames' dt paid
  // back in one compensated tick — same total simulated time, same walking
  // speed, zero visible change. Alarmed/raging/controlled/reporting actors
  // are exempt (a firefight at range must stay full-rate). `dt` becomes a
  // per-ped local so the compensated value reaches every use below without
  // touching the body of the loop.
  if (CBZ.CONFIG.PED_BRAIN_STAGGER == null) CBZ.CONFIG.PED_BRAIN_STAGGER = true;

  /* ============================================================
     PED_SIM_BUDGET_MS — A DEADLINE ON THE CROWD'S DECISIONS, NOT ON THE CROWD.

     THE MEASUREMENT (tools/probe-nuke-perf.mjs, seed 90210, city nuke at the
     centroid). This updater costs 335 ms per simulated second on a calm street.
     Panic spreads and it climbs through ~700 ms/s by s6-7. At s=28-30 — peak
     simultaneous panic, before the fallout has finished killing everybody — it
     measures 8,007 -> 10,432 ms per simulated second, with a worst SINGLE tick
     of 4,070 ms. Every other updater in the game is sitting near 300 ms/s at
     that exact moment (u:37 ~290, u:42 ~290, u:40.5 ~180, a:52 ~175). By s=33,
     with most of the crowd dead, it falls back to 1,646 ms/s. That shape — a
     hump that tracks the number of simultaneously ALIVE AND PANICKED bodies —
     is the whole diagnosis: it is not the dying that is expensive, it is the
     deciding. A dead ped `continue`s out of this loop in a dozen instructions.

     WHERE THE COST ACTUALLY IS. Ranked, from reading every path this loop can
     take at panic scale:

       1. think() -> the `threatened` branch (:4947) -> fleeFrom (:5159).
          fleeFrom is the single most expensive call in the file and it has NO
          RATE GATE — unlike _groupT / _gangFearT / _microT, which the author
          did gate, the flee recompute runs on EVERY think tick for EVERY
          alarmed meek/wary body. One call is:
            cityNav.indoorLotAt   — linear scan of every enclosing footprint
            cityNav.nearestExit   — linear scan of EVERY door in the city for a
                                    top-5, then up to 5x CBZ.clearLineOfFire,
                                    and clearLineOfFire (los.js:108) is THREE
                                    raycasts each (target probe + forward +
                                    reverse). Up to FIFTEEN LOS raycasts.
            cityNav.routeTo       — two more indoorLotAt scans, a doorFor scan
                                    over every live door record, then the grid
                                    route.
          A panicked active ped thinks at stride 4 = 15 Hz. Hundreds of them
          doing that is thousands of nav+LOS solves per second. This is the
          8 seconds.
       2. PED_BRAIN_STAGGER IS SWITCHED OFF BY THE VERY THING IT EXISTS FOR
          (:6320). The far-band 1-in-3 skip exempts `p.alarmed > 0`, which was
          right when "alarmed" meant one firefight across the street. A nuke
          sets alarmed on the entire population (cityScare -> alarmed = 6), so
          at s=28 the exemption covers everyone and the whole off-screen mass
          reverts to full-rate loop entry and full-rate think cadence. The one
          throttle we already had disables itself at the peak. Left ALONE here
          on purpose (it is a behaviour contract for firefights at range) —
          the budget below is what now holds that mass back.
       3. The 4,070 ms TICK IS A CONVOY. Nothing in this loop is O(n^2) at
          panic (the scan index routes group/mob, gang-fear and nearestActor
          through bounded cell queries), so a 30x tick is not a different KIND
          of work — it is the same work arriving all at once. Four synchronisers
          stack in the blast frame: `_refugeT = 2.5` (:5221) is the ONLY gate in
          this file with no rng jitter, so every body that took the refuge
          branch in the detonation frame re-takes it on the same frame 2.5 s
          later, and re-arms to 2.5 again — a convoy that never disperses;
          `_rallyT = 6` (:5476, :5484) is likewise unjittered; cityScare's
          `_scareUntil = now + 3400` (:5592) re-opens for the whole crowd on one
          frame; and `p.slice` is 0..7 (:1250) against a far-tier `stride` of 20,
          so the far crowd's thinks land on 8 of every 20 frames instead of
          spreading over all 20. The budget below is the answer to all four at
          once, because it does not care WHY the work bunched.

     THE FIX IS THE ONE THIS REPO ALREADY WROTE. impactbus.js's
     NUKE_DRAIN_BUDGET_MS bounds the nuclear drains with a per-frame deadline,
     a rotating order and cursors that RESUME on the next frame. Nothing is
     discarded there and nothing is discarded here: a deferral is arithmetically
     the same event as a slow frame, which this loop already survives.

     WHAT IS BUDGETED AND WHAT IS NOT. Everything a human eye can see stopping
     runs EVERY frame for EVERY body regardless of the deadline: the timer
     decrements that hold state (alarmed, ko, poseCower, npcHeat, deadT...),
     movement integration and animation along the decision the body ALREADY
     made (move()), the render LOD and spawn-hide handling, the phone-prop
     stamp, and the whole of gunpointSweep (still every frame, at :6183 — an
     instant hands-up is the feature). What is budgeted is exactly one thing:
     think(), which IS the decision — flee-target recomputes, refuge picks,
     group/mob rechecks, gang-fear scans, shoot-first rolls, archetype
     micro-behaviour, routine goals. A body whose think is deferred keeps
     running toward the place it was already running to.

     GATES ARE HELD, NOT DRAINED. The _*T decision gates are decremented in the
     same block as everything else, so a body deferred for K frames would arrive
     at its next think with every gate expired and fire all of them at once —
     the budget would have MANUFACTURED the convoy it was written to break. So
     the decision gates only tick on frames the body is allowed to act on them;
     a deferred frame extends them by dt. Cadence degrades, it does not bunch.

     NOTHING IS DROPPED, NOT EVEN A CADENCE. If a body's stride tick lands on a
     frame the deadline defers it, `_thinkDue` latches and it thinks on the
     first frame it is served, off-phase, with the waiting time banked into its
     dt (the same trick PED_BRAIN_STAGGER's `_dtBank` uses ten lines down). That
     also removes the only way the cursor could alias against the stride pattern
     and starve one body forever.

     ON-SCREEN AND CLOSE IS NEVER LATE. Inside ANIM_D2 (58 m — the file's own
     near band, and the distance at which you can read a face) the deadline is
     bypassed entirely, so a body you are standing next to still reacts on the
     frame you give it a reason to.

     DETERMINISM, AND WHY LAW #12 IS NOT TOUCHED. Law #12 governs FACTS ABOUT A
     BODY — its job, its role, its face — and its rule is that they are hashed
     off the spawn point (roleHash / CBZ.hash01), never drawn from the shared
     rng() stream, precisely because the order those paths run in already
     depends on where the camera is. Nothing here draws a fact. What the budget
     moves is the POSITION of the runtime rng() stream, which every gate jitter
     and behaviour roll inside think() advances — and that position is already a
     function of the frame rate (stride and gate boundaries land on different
     frames at 30 fps than at 60) and already skipped wholesale by
     PED_BRAIN_STAGGER. So the budget changes WHEN a decision is recomputed,
     never WHICH decision the same inputs produce, and it is the same class of
     variance the loop has shipped with since the stagger landed. The math
     gate's stepSim(400 ticks) builds the world BEFORE any updater runs, so no
     world-build count can move; and with an empty roster the budget switches
     itself off rather than take a modulo of zero.

     PED_SIM_BUDGET_MS = 0 (or null-ish) restores the pre-budget loop exactly:
     `decide` is a constant true, every gate ticks, every stride tick thinks in
     place, and the added statements collapse to the originals in the original
     order. Read LIVE each frame so ?cfg_ overrides work mid-session.
     ============================================================ */
  // a phone's CPU is ~2-3x slower than the desktop this was tuned on, and the
  // crowd's decisions were ~6 ms of its frame at the spawn: its deadline is 3 ms
  // (on-screen bodies within ANIM_D2 are never deferred, see below)
  if (CBZ.CONFIG.PED_SIM_BUDGET_MS == null) CBZ.CONFIG.PED_SIM_BUDGET_MS = CBZ.deviceClass === "phone" ? 1.2 : 2.2;
  // performance.now with a Date.now fallback — the headless harnesses that
  // drive CBZ.stepSim (tools/*-node.mjs) do not always inject `performance`,
  // and a budget that throws is strictly worse than no budget. Same shape as
  // impactbus.js's drainNow(), for the same reason.
  const simNow = (typeof performance !== "undefined" && performance.now)
    ? function () { return performance.now(); }
    : function () { return Date.now(); };
  // THE CURSOR IS THE WHOLE DIFFERENCE BETWEEN A BUDGET AND A CULL. It is
  // module-level because it must survive the frame: an over-budget frame stops
  // here and the next frame picks the roster up at exactly this index, so every
  // body is served once per sweep and no cohort can starve. At the measured
  // panic peak the full-roster decision cost is ~133 ms/frame, so an 8 ms
  // deadline serves ~6% of the roster per frame — a complete sweep in ~17
  // frames (~0.28 s) for the bodies beyond 58 m, and zero latency inside it.
  let _simCursor = 0;
  // A deferred body banks the wall time it waited so its next think() gets the
  // dt it actually missed. Clamped: the bank exists to preserve CADENCE, not to
  // replay an arbitrary stretch of missed time in one tick if a body spent a
  // minute inside a car with the latch still set. 1 s is already inside the
  // range dt*stride reaches today (stride 20 x a compensated stagger tick).
  const SIM_BANK_MAX = 1.0;
  // A FLOOR UNDER THE ROTATION, because the near-camera bypass is a SECOND
  // cohort competing for the same milliseconds and the deadline alone lets it
  // win every time. A dense 58 m crowd at panic — a couple of dozen bodies, a
  // quarter of them on a stride tick, each one a flee recompute — can spend the
  // whole 8 ms before the rotation window is even reached, and then the window
  // closes on its first body and the sweep crawls forward one index per frame
  // (a modelled 8 s of decision latency for the far crowd on a 500-body
  // roster). This is the same hazard impactbus.js answers by ROTATING its drain
  // order so the shared budget cannot permanently starve the category listed
  // last; the cohorts here are "near" and "the rotation", so the answer is a
  // guaranteed minimum slice instead. Eight is impactbus's own per-frame floor,
  // and it caps a 500-body sweep at ~63 frames (~1 s) in that pathological
  // case while costing nothing at all in the normal one, where the deadline
  // buys far more than eight.
  const SIM_MIN_THINKS = CBZ.deviceClass === "phone" ? 4 : 8;
  const MOBILE_STAGGER = !!CBZ.isMobileDevice;
  const FAR_STAGGER_D2 = 160 * 160;
  /* THE LEAN FAR RECORD (phone; ?cfg_PHONE_PED_LEAN=0 turns it off).
     Measured at the downtown spawn on the phone profile: of ~130 bodies on
     the roster about half stand past the drawn band, and the stagger below
     serves them one frame in three (one in eight past 160 m). On the frames
     in between the loop still walked some thirty checks and timer
     decrements on each of them before the stagger let him go, and a city
     person is a ~220-field object whose every field read is a slow one.
     So a quiet, undrawn body the stagger has just served goes into a lean
     record kept BESIDE the roster (who, and the frame of his next tick: two
     flat arrays indexed like the roster) and the loop passes over him on
     the frames in between without reading a field of him. The time he sat
     out is one clock reading on the body, paid into the stagger's own bank
     when he is next served, so his pace and his decisions are the
     stagger's exactly. A record holds only while the roster still has that
     body at that index (a roster that shifted under it serves him the
     ordinary way) and for one stagger period at most. "Quiet" is the
     stagger's own test plus: not drawn, not hidden for a spawn reveal, no
     knockout, flinch, scare, tweak or offence timer running. */
  const _reaped = [];              // the dead who leave the world in this walk
  const _leanWho = [];
  let _leanTill = new Int32Array(256);
  let _leanClock = 0;
  const leanStats = CBZ.pedLeanStats = { on: false, skipped: 0, entered: 0 };
  // the near list (built at the end of the person loop on all devices so
  // pedinstance, humancontact, reactions, bodymove & camera skip scanning
  // hundreds of off-screen peds 150-800 m away)
  const _nearList = [];
  const _pedRemotes = [];
  /* HOW LONG BETWEEN TWO OF HIS STEPS IS A TIME, NOT A NUMBER OF PICTURES. Counted in pictures, sixty of them a second had
     somebody a street away think, look and be pushed out of walls thirty times a second (his body and his legs move in
     every picture all the same: between, legsOn). `least`: never oftener than that, however slow the pictures come. */
  let _picS = 1 / 30;
  const TURNS = [1, 2, 3, 4, 4, 6, 6, 8, 8, 8, 10, 10, 12];
  function turns(sec, least) { const n = Math.round(sec / _picS); return Math.max(least, TURNS[n > 12 ? 12 : n]); }
  /* THE OTHERS' EYES. How seldom may he be stepped, for whoever else plays with us: every tenth of a second within
     forty-five metres of one of them, every sixth of one as far as they see him at all, 0 where none of them does. Whom
     we do not see ourselves used to be stepped as if nobody did: once in nineteen pictures, across the street from a friend. */
  function othersSee(p) {
    let d2 = Infinity;
    for (let i = 0; i < _pedRemotes.length; i++) {
      const q = _pedRemotes[i], a = q && (q.pos || (q.group && q.group.position)); if (!a) continue;
      const x = p.pos.x - a.x, z = p.pos.z - a.z, e = x * x + z * z; if (e < d2) d2 = e;
    }
    return d2 < 45 * 45 ? turns(0.1, 2) : d2 < 120 * 120 ? turns(0.17, 4) : 0;
  }
  let _nearFrame = -1;
  CBZ.cityPedsNear = function () {
    return _nearFrame >= 0 && _nearFrame >= (CBZ._matrixOwnStamp || 0) - 1 ? _nearList : null;
  };
  let _airPedBank = 0, _airPedFrame = 0;
  const _pendingVisReveal = [];
  const _pendingSpawnReveal = [];
  // Post-camera reveal pass (order 95.5: after camera.js moves CBZ.camera for
  // this frame, just before pedinstance.js at 96 and renderer.render). Guarantees
  // ZERO false->true ped transitions can ever occur inside un-occluded POV, even
  // during fast camera turns or heavy frames. Inside 40 m requires strictly
  // off-screen (never behind a thin pole/car bumper); past 40 m allows solid
  // building occlusion.
  if (CBZ.onAlways) CBZ.onAlways(95.5, function (dt) {
    const cam = CBZ.camera, cx = cam ? cam.position.x : 0, cy = cam ? cam.position.y : 0, cz = cam ? cam.position.z : 0;
    // THE PICTURE CUT (he woke up somewhere, was driven there, came out of a door): nobody saw the street without them. And whoever
    // has stood in plain view and undrawn for two seconds is shown: somebody missing is worse than somebody coming
    if (Math.abs(cx - _cutX) + Math.abs(cz - _cutZ) > 40) _cutT = 1.5; else _cutT -= dt || 0; _cutX = cx; _cutZ = cz;
    if (!_pendingVisReveal.length && !_pendingSpawnReveal.length) return;
    if (cam) cam.updateMatrixWorld();
    // BORN PAST THE BAND IS NOT BORN IN VIEW. A body minted out where no rig
    // is drawn was never seen appearing, so it is not held as a spawn: it is
    // an ordinary far body, and coming into the band is the LOD's business
    // (below). It used to be held like one minted at arm's length, so a clerk
    // posted while you drove at his shop stayed invisible until you turned away.
    // (where he is drawn past the band too, that is past the far one)
    const visR = Math.sqrt(VIS_D2), bornR = Math.max(visR + 8, farR()), bornFarD2 = bornR * bornR, stR = Math.max(bornR, standR()), standD2 = stR * stR;      // (who is drawn from further off, was born in view further off)
    // ...and a body that comes INTO the band while you look at it fades in
    // (pedinstance.js CBZ.rigFadeIn) rather than staying undrawn until you
    // look away. Only out at the band's edge: closer than this, a body you can
    // see and that is not drawn is a spawner's bug, and is still held.
    // (a phone has no fade to spare. He is seven pixels tall out there and is simply there; it kept him back until one looked away, and
    // whoever drove straight at somebody had him before the bumper out of nowhere)
    const fadeR = Math.max(24, visR * 0.6), fadeD2 = fadeR * fadeR, plain = CBZ.deviceClass === "phone";
    for (let i = 0; i < _pendingSpawnReveal.length; i++) {
      const p = _pendingSpawnReveal[i];
      if (!p || !p.group || !p.pos || p.dead || p.culled || !p._spawnHidden || p._tailorJ && !dressed(p)) continue;
      const dx = p.pos.x - cx, dy = (p.pos.y || 0) - cy, dz = p.pos.z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= (p._stands ? standD2 : bornFarD2)) {
        p._spawnHidden = false; p._hidT = 0;
        if (CBZ.npcRevealStats) CBZ.npcRevealStats.revealed++;
        continue;
      }
      // Fast O(1) short-circuit via conservative software building-box depth buffer
      // before paying for an expensive losBlockers raycast past 40 m.
      const occFast = d2 > 40 * 40 && CBZ.isSphereOccluded && CBZ.isSphereOccluded(p.pos.x, (p.pos.y || 0) + 1.05, p.pos.z, 1.35);
      // (who sits in an aeroplane has a hull about him, as long as you are not in there with him. Half a cabin was never shown:
      // whoever was on the side you came from was in your view)
      const ok = occFast || _cutT > 0 || p._aircraftCabin && !(CBZ.cityCabinAboard && CBZ.cityCabinAboard()) || !CBZ.npcTransitionSafe || CBZ.npcTransitionSafe(p.pos.x, p.pos.z, seeOpts(p, d2 > 40 * 40));
      if (ok) {
        p._spawnHidden = false; p._hidT = 0;
        if (CBZ.npcRevealStats) CBZ.npcRevealStats.revealed++;
        const pr = p._stands ? stR : bornR;
        if (p.enterT <= 0 && d2 < pr * pr) p.group.visible = true;
      } else if (CBZ.npcRevealSafe && (p._allowForcedReveal || (p.controlled && !p._lodOk && (p._occupyY || 0) > 0.2))) {
        if (CBZ.npcRevealSafe(p, dt)) {
          p._spawnHidden = false; p._hidT = 0;
          if (p.enterT <= 0) p.group.visible = true;
        }
      }
    }
    _pendingSpawnReveal.length = 0;
    for (let i = 0; i < _pendingVisReveal.length; i++) {
      const p = _pendingVisReveal[i];
      if (!p || !p.group || !p.pos || p.dead || p.culled || p._spawnHidden || p.enterT > 0 || p.group.visible !== false) continue;
      const dx = p.pos.x - cx, dy = (p.pos.y || 0) - cy, dz = p.pos.z - cz;
      const d2 = dx * dx + dy * dy + dz * dz;
      const occFast = d2 > 40 * 40 && CBZ.isSphereOccluded && CBZ.isSphereOccluded(p.pos.x, (p.pos.y || 0) + 1.05, p.pos.z, 1.35);
      if (occFast || !CBZ.npcTransitionSafe || CBZ.npcTransitionSafe(p.pos.x, p.pos.z, seeOpts(p, d2 > 40 * 40))) {
        p.group.visible = true;
      } else if (_cutT > 0 || d2 >= fadeD2 && (plain || CBZ.rigFadeIn && CBZ.rigFadeIn(p)) || (p._hidT = (p._hidT || 0) + 0.2) > 2) {
        p.group.visible = true; p._hidT = 0;
      }
    }
    _pendingVisReveal.length = 0;
  });
  /* RAIN. Two in five who are out for themselves have an umbrella with them and put it up, one after another while it
     falls and one after another down again; nobody under a roof does (entities/carry.js holds it). */
  const CLOTHS = [0x1d2026, 0x22304a, 0x1d2026, 0x6a1f26, 0x2c4636, 0x1d2026, 0x8a7a5c]; let _wet = 0;                     // (_wet: 0 dry .. 14 it has rained for so long)
  function brolly(p, ch) {
    let u = p._brolly; if (u === undefined) u = p._brolly = p.child || p.vendor || p.gang || p.vagrant || p.milRank || p.kind === "cop" || p.kind === "security" || roleHash(p, 0x6b1d) > 0.42 ? 0 : 1 + roleHash(p, 0x6b1e) * 12;
    if (!u || _wet < u || p.speed > 3 || ch.sitting) return;
    if (p._dry === undefined || (p._tick + p.slice) % 40 === 0) p._dry = CBZ.ceilingOver ? CBZ.ceilingOver(p.pos.x, p.pos.z, p.pos.y, p.pos.y + 1.7) < p.pos.y + 14 : false;
    if (!p._dry) CBZ.carry.umbrella(ch, CLOTHS[(u * 7 | 0) % CLOTHS.length]);
  }

  /* A MUSICIAN has his guitar with him: in its case on the way to his pitch; there the case lies open before him and he
     plays, and when he has played it goes back in and he takes it up again (systems/verbs_pickup.js bends him to it).
     at: "" it is in his hand | down | out | plays | in | up. _busk 0: he ran and left it lying. */
  const PITCHES = []; let _pitchT = 0;
  function busks(p, ch) {
    const C = CBZ.carry, V = CBZ.verbs, root = p.group && p.group.parent; if (p._busk === 0 || !C || !V || !V.putDown || !root || ch.sitting || V.pickupOf(p)) return;
    let K = p._busk; if (!K) { K = p._busk = { p, at: "", spot: null, shut: C.model("guitarcase"), open: C.model("guitarcase", { open: 4 }), guitar: C.model("aguitar") }; PITCHES.push(K); } if (!K.shut || !K.open || !K.guitar) return;
    if (p.state === "flee" || p.state === "fight" || p.rage) { if (K.at) { C.spill(ch); pitchOver(K, 60); p._busk = 0; } return; }
    const s = K.spot, on = p.pause > 0.9 && !(p.speed > 0.15) && Math.hypot(p.pos.x - p._stage.x, p.pos.z - p._stage.z) < 8, stay = (t) => { p.pause = Math.max(p.pause || 0, t); p.speed = 0; }, laid = (o) => C.put(o, root, s.x, s.y, s.z, s.yaw);
    if (K.at === "") {
      if (!C.has(ch, K.shut) && (C.hands(ch) === 2 || !C(ch, K.shut, { side: "r", now: true })) || !on) return;
      const a = p.group.rotation.y; K.spot = { x: p.pos.x + Math.sin(a) * 0.74, y: p.pos.y, z: p.pos.z + Math.cos(a) * 0.74, yaw: a + Math.PI / 2, root }; stay(3); K.at = "down"; V.putDown(p, K.shut, K.spot, { carry: true });
    } else if (K.at === "down") {
      root.remove(K.shut); laid(K.open); C.put(K.guitar, root, s.x + Math.sin(s.yaw) * 0.10, s.y + 0.014, s.z + Math.cos(s.yaw) * 0.10, s.yaw); stay(3); K.at = "out"; V.pickup(p, K.guitar, { carry: { how: "play", side: "r" } });
    } else if (K.at === "out") K.at = "plays";
    else if (K.at === "plays") {
      if (on && C.has(ch, K.guitar)) return; stay(3); K.at = "in"; if (C.has(ch, K.guitar)) V.putDown(p, K.guitar, { x: s.x + Math.sin(s.yaw) * 0.10, y: s.y + 0.014, z: s.z + Math.cos(s.yaw) * 0.10, yaw: s.yaw, root }, { carry: true });
    } else if (K.at === "in") { root.remove(K.guitar); root.remove(K.open); laid(K.shut); stay(2.5); K.at = "up"; V.pickup(p, K.shut, { carry: { how: "hang", side: "r" } }); }
    else { K.at = ""; p._stage = null; p._playedT = CBZ.now || 0; }                 // (and on, to somewhere else)
  }
  // what of it is still about once he is not there to play it: gone, or lying there for s seconds
  function pitchOver(K, s) {
    const C = CBZ.carry, i = PITCHES.indexOf(K); if (i >= 0) PITCHES.splice(i, 1);
    for (const o of [K.shut, K.open, K.guitar]) { const ch = o && C.who(o); if (ch) C.drop(ch, o, { leave: true }); if (!o || !o.parent) continue; if (!ch) C.leave(o, s || 1); else o.parent.remove(o); }
  }
  function pitches(dt) {
    if (!PITCHES.length || (_pitchT -= dt) > 0) return; _pitchT = 1; const me = CBZ.player && CBZ.player.pos; if (!me) return;
    for (let i = PITCHES.length - 1; i >= 0; i--) { const K = PITCHES[i], p = K.p, near = Math.hypot(p.pos.x - me.x, p.pos.z - me.z) < 90; if (p._busk === K && p._role === "busker" && near && p.char && !p.dead) continue; pitchOver(K, near ? 60 : 0); if (p._busk === K) p._busk = p.dead ? 0 : null; }
  }

  // A car exit can move the eye from behind the roof into fifty people's
  // near bands at once. Keep each current animated body until its replacement
  // geometry is ready. Work on the nearest visible faces first. This list
  // lasts only for this sweep, so a turn, a death or a new ride cancels stale
  // requests without pinning a pedestrian or their wardrobe.
  const cuts = [], spareCuts = [];
  function requestCut(p, tier, priority) {
    const job = spareCuts.pop() || {};
    job.p = p; job.rig = p.char; job.tier = tier; job.priority = priority;
    cuts.push(job);
  }
  function cutFirst(a, b) { return a.priority - b.priority; }
  function finishCuts() {
    if (!cuts.length) return;
    cuts.sort(cutFirst);
    const start = performance.now();
    const budget = cuts.length >= 6 && cuts[0].tier === 1 ? 5 : 3;
    let swaps = 0;
    try {
      for (const job of cuts) {
        const p = job.p, rig = job.rig;
        if (p.dead || p.char !== rig || p.inCar || p.culled) continue;
        const tier = job.tier || 1;
        if (rig.lodReady && !rig.lodReady(tier, budget)) break;
        // A zero tier prepares a possible exit without changing what is drawn.
        if (job.tier && p._handLod !== tier) {
          rig.setHandLod(tier); p._handLod = tier;
          swaps++;
        }
        // Cached clothes still need to change hands, hair and instance pools.
        if (swaps >= 4 || performance.now() - start >= budget) break;
      }
    } finally {
      for (const job of cuts) { job.p = job.rig = null; spareCuts.push(job); }
      cuts.length = 0;
    }
  }

  /* ONE PICTURE OF ONE MAN: serve(). What is the same for everybody in it (the camera, the bands, the time there is) stands
     here, set by the updater below. All this was the inside of the updater's loop: one function of 18,000 instructions, called
     once a picture, and Safari's engine, which goes by how often a function is called, ran it in its second slowest gear for
     minutes. What concerns a few (a corpse, who is carried by something, a telephone or a finger pointed) has its own. */
  let dtFrame = 0, hard = 0, camx = 0, camy = 0, camz = 0, _cfx = 0, _cfz = -1, highAir = false, airHideY = 0, _glass = false;
  let hideD2 = 0, preVisD2 = 0, allStand = false, standD2 = 0, standHideD2 = 0, leanMinD2 = 0, fogHideD2 = 0, pool = false, farHotD2 = 0;
  let leanOn = false, leanClk0 = 0, leanSkip = 0, leanIn = 0, _rLen = 0, _buildNear = false, _ppx = 0, _ppz = 0, _nearR2 = 0, ride = null, exitX = 0, exitZ = 0;
  let _budgetOn = false, _deadline = 0, _simMinThinks = 0, _nearBudD2 = 0, _budFrom = 0, _budOver = false, _budStop = 0, _budDone = 0;
  const NL = _nearList;
  function corpse(p, dt, decide) {
    if (p.tag) p.tag.visible = false;
    p.deadT += dt;
    // SELF-HEALING corpse list. rollDeadLoot is the one place a body becomes
    // lootable, but `.dead` is a plain flag other modules set directly and
    // crowd.js recycles a pooled rig by clearing dead/culled without touching
    // deadLoot. This costs a couple of loads per BODY (not per ped) and makes
    // the list answer for every one of those paths within a frame, so the
    // index can never be a way to lose a haul the linear scan would have found.
    if (p.deadLoot && !p.deadLoot.looted && !p.culled && !p._inCorpseList) _corpseAdd(p);
    // A CORPSE IS DRAWN LIKE ANY OTHER BODY. The dead branch used to skip
    // the render LOD entirely, so a body that died on screen kept drawing
    // at any range forever — harmless when it was deleted after 75 s, and
    // the whole cost of persistence if it is not. Same VIS_D2 every living
    // rig below uses; this is what makes a held corpse past 95 m free.
    {
      const cdx = p.pos.x - camx, cdz = p.pos.z - camz;
      // a body you shot at range stays on screen where it fell: corpses
      // draw out to 200 m (they are frozen, so they cost draw calls only)
      if (p.group) p.group.visible = cdx * cdx + cdz * cdz < Math.max(VIS_D2, CORPSE_VIS_D2);
    }
    // BODIES STAY UNTIL SOMEBODY COMES FOR THEM (city/morgue.js). The old
    // rule was two timers: flag for pickup at 4 s so medics.js could walk a
    // paramedic in out of thin air, then DELETE the body at 75 s whether
    // anyone had collected it or not. Both are gone. `needsPickup` is now
    // set by the ambulance that actually arrived, and the cull is governed
    // by the persistence law — the nearest N bodies never reap, and nothing
    // reaps where you could be looking at it. Degrade-safe both ways: no
    // morgue.js and this is the exact pair of timers it always was.
    if (!CBZ.corpseMayReap && p.deadT > 4) p.needsPickup = true;
    // THE REAP TEST IS A DECISION, AND A CORPSE A KILOMETRE AWAY CAN MAKE IT
    // NEXT FRAME. Everything above this line still runs for every body every
    // frame — deadT, the self-healing loot index, and above all the render
    // LOD, because a corpse you can see must draw or not draw on the frame
    // the camera says so. What the deadline may defer is only the question
    // "may this body go now": corpseMayReap ends in npcTransitionSafe, a
    // padded-screen projection paid PER CORPSE PER FRAME, and after a nuke
    // there are hundreds of them. Deferring it is free of consequence by
    // construction — the answer it defers is always "reap", the body simply
    // persists one more frame, and corpseMayReap already refuses to reap
    // anything the player could be looking at, so nothing can blink out late
    // that would not have blinked out early. Short-circuit: a deferred body
    // does not even pay the call. `decide` is true with the flag off.
    const mayCull = decide && (CBZ.corpseMayReap ? CBZ.corpseMayReap(p) : (p.collected || p.deadT > 75));
    // (gone from the world is gone from the roster, after the walk: every body ever collected stayed on it, rig and all)
    if (mayCull || p.culled) { p.culled = true; _reaped.push(p); }
  }
  // somebody else moves him (a seat, a car, the hunt, a door, a ladder): only whether he is drawn is settled here
  function carried(p, dt) {
    // A reusable placement owns actors seated on a moving parent (currently
    // commercial-aircraft passengers/pilots). npclife.js already synced their
    // world-space actor.pos before this tick; ordinary routine/path movement
    // must not pull the local rig out of its seat. They remain in cityPeds, so
    // combat, interaction, names, inventory and death all use the real actor.
    if (p._npcAttached) {
      p.speed = 0;
      if (p.tag) p.tag.visible = false;
      // Attached rigs skip the walk/think path below, which also skipped
      // the render-LOD recompute — an actor claimed while distance-hidden
      // stayed invisible in its seat forever. Apply the same LOD here:
      // seated passengers draw when you're at the aircraft (visible
      // through the glass — the payoff of the real windows) and stop
      // drawing across the map. p.pos is world-space (npclife.js syncs
      // it before this tick); enterT is deliberately ignored — a seat is
      // not a shop interior.
      const ax = p.pos.x - camx, az = p.pos.z - camz, ad2 = ax * ax + az * az;
      if (p._spawnHidden) {
        p.group.visible = false;
        _pendingSpawnReveal.push(p);
      } else if (p.group.visible !== false) {
        if (ad2 >= hideD2) p.group.visible = false;
      } else if (ad2 < preVisD2) {
        if (g.state !== "playing") p.group.visible = true;
        else _pendingVisReveal.push(p);
      }
      return true;
    }
    if (p.inCar) return true;     // vehicles.js owns it while it drives
    // A HUNTING BUM IS DRIVEN BY systems/predator.js, not by think()/move().
    // Same contract dogs.js has with the FSM: while it holds the body, the
    // ordinary wander must not fight it for the transform. We still pay for
    // rendering and animation, because a stalker you cannot SEE is not a
    // stalker. (The hunt loop clears _bumHunt the moment it disengages.)
    if (p._bumHunt || ((p._navalMission || p._pirDeck) && !p.dead && !(p.ko > 0) && !p._npcAttached)) {
      const hx = p.pos.x - camx, hz = p.pos.z - camz, hd2 = hx * hx + hz * hz;
      if (p._spawnHidden) { p.group.visible = false; _pendingSpawnReveal.push(p); }
      else if (p.group.visible !== false) { if (hd2 >= hideD2) p.group.visible = false; }
      else if (hd2 < preVisD2) { if (g.state !== "playing") p.group.visible = true; else _pendingVisReveal.push(p); }
      if (p.group.visible !== false && p.enterT <= 0) animChar(p.char, p._mv && !p._navalMission && !p._pirDeck ? p._mv.gs : (p.speed || 0), dt);
      return true;
    }
    /* A BODY GOING THROUGH A DOOR IS OWNED BY THE DOOR (city/boarding.js).
       Same contract as _bumHunt above and dogs.js's FSM: while another
       system holds the transform, the ordinary wander must not fight it for
       it. That file drives the pose AND calls animChar itself off the
       distance the body actually covered, so we do neither here — only the
       render LOD, because a companion you cannot SEE climbing into your car
       is the whole feature missing.

       WHY THIS EXISTS AND `inCar` DOES NOT DO IT. The first cut of the arc
       set `p.inCar` for these beats, reasoning that it is already the "skip
       this body" latch. It is not: `inCar` means RIDING IN THAT CAR, and
       vehicles.js acts on it — it snapped the walker straight to the car's
       origin, a measured 5.84 m in one tick, which is precisely the glitch
       the boarding arcs were written to delete. A latch that says "somebody
       else is moving this" has to be a different word from one that says
       "this person is in a car". */
    // An unseated rider has already dropped inCar. Keep its new AI
    // reaction queued until the door move releases the body.
    if (p._boardOwn || p._pz?.seq?.kind === "alight") {
      const bx = p.pos.x - camx, bz = p.pos.z - camz, bd2 = bx * bx + bz * bz;
      if (p._spawnHidden) { p.group.visible = false; _pendingSpawnReveal.push(p); }
      else if (p.group.visible !== false) { if (bd2 >= hideD2) p.group.visible = false; }
      else if (bd2 < preVisD2) { if (g.state !== "playing") p.group.visible = true; else _pendingVisReveal.push(p); }
      return true;
    }
    // A BODY ON A LADDER IS OWNED BY THE LADDER (systems/climb.js): it
    // writes the transform and poses every limb on the rungs. Same contract.
    if (p._climb) {
      // the feet resample the floor the moment he steps off (a cached
      // ground height from before the climb would drop him off the deck)
      p._feetT = 0; p._feetY = null;
      const lx = p.pos.x - camx, lz = p.pos.z - camz, ld2 = lx * lx + lz * lz;
      if (p._spawnHidden) { p.group.visible = false; _pendingSpawnReveal.push(p); }
      else if (p.group.visible !== false) { if (ld2 >= hideD2) p.group.visible = false; }
      else if (ld2 < preVisD2) { if (g.state !== "playing") p.group.visible = true; else _pendingVisReveal.push(p); }
      return true;
    }
    return false;
  }
  function tells(p, d2) {
    const ch = p.char, J = ch.low || {};
    if (!ch.surrender && !ch.handsUp && !ch.aimingPose && !p.armed) {
      // (armed peds skip these — their weapon-ready pose owns the arms,
      //  and an armed witness draws instead of dialing anyway)
      const LEG = legible();
      // THE PHONE is in his hand for as long as it is asked for
      // (entities/carry.js): he stops calling, and puts it away himself.
      // (_onCall: a call that is nobody's report, city/president_rings.js; the goal: a call paced out on the pavement, city/aigoals.js)
      const paces = p._goalKind === "phone" && (p.state === "walk" || p.state === "wander" || p.state === "idle");
      if (p.reportState === "phone" || p._onCall === true || paces) {
        CBZ.carry.phone(ch, "ear");
        if (LEG && !paces) {
          // …and the glance back over the turned shoulder. ch.breath is
          // animChar's own per-frame clock (already advanced this frame),
          // and the phase is the body's own hash, so a street of callers
          // never checks over its shoulder in unison. Mostly turned away,
          // with a real look at you every few seconds — the thing you can
          // FEEL when someone is describing you down a phone.
          const t = (ch.breath || 0) + roleHash(p, 0x5119) * 6.28;
          const s = Math.sin(t * 0.85);
          const back = Math.max(0, s - 0.55) * 2.2;       // 0 most of the time, ~1 at the peak
          glanceAt(p, -(p._snitchTurn || 0) * (0.18 + Math.min(1, back) * 0.42));
        }
      } else if (p.posePoint > 0) {
        ch.parts.ra.rotation.set(-1.52, 0, 0);           // arm out: "that's the one"
        if (J.ra) J.ra.rotation.x = -0.04;
        if (LEG) {
          // AIM THE ACCUSATION. landReport turned him toward you ONCE; from
          // that frame on the body drifted wherever the brain sent it while
          // the arm stayed out, so the point landed on empty pavement as
          // often as on you. Hold the line for the window instead, and
          // straighten the elbow the rest of the way — a bent arm out to
          // the side is a slap, a straight one down the sight line is a
          // point. The shoulder rolls a touch inboard so the arm crosses
          // onto the centre line rather than pointing past your ear.
          const P2 = CBZ.player;
          // (a keeper pointing you at the man with the key: city/keepers.js
          // sets _pointAt, and the arm goes down HIS sight line, not yours)
          const PT = p._pointAt || P2;
          if (PT && PT.pos && !(PT === P2 && P2.dead) && !p._npcAttached && !p.inCar && !ch.sitting) {
            faceTo(p, PT.pos.x, PT.pos.z, 0.3);
          }
          ch.parts.ra.rotation.set(-1.55, 0, 0.08);
          if (J.ra) J.ra.rotation.x = -0.02;             // arm straight to the fingertip
          if (ch.neck) ch.neck.rotation.z = 0;           // head up, talking to the officer
        }
      } else if (p.state === "film" && ch.parts.la) CBZ.carry.phone(ch, "film", roleHash(p, 0x5f11) < 0.45 ? FILM2 : FILM1);
      if (_wet > 0 && d2 < 70 * 70) brolly(p, ch);
      if (p._role === "busker" && p._stage && d2 < 55 * 55) busks(p, ch);
    }
  }
  function serve(p, i) {
    if (p._parked) {
      return;     // pooled crowd-promotion ped waiting off-map; not in play
    }
    if (p._on && p._on.on) walkBack(p);
    // a body in the lean far record sits out until his next stagger tick
    // (not one field of him is read: see THE LEAN FAR RECORD)
    if (leanOn) {
      const lw = _leanWho[i];
      if (lw !== null) {
        if (lw === p && _leanTill[i] > frame) { leanSkip++; return; }
        _leanWho[i] = null;        // served now, or the roster moved under the record
      }
    }
    if (_buildNear) {
      const _nq = p.pos;
      if (_nq) {
        const _nVis = !!(p.group && p.group.visible !== false);
        const _nYOk = _nVis || (Math.abs((_nq.y || 0) - camy) <= 35 && (!highAir || Math.abs((_nq.y || 0) - camy) <= airHideY));
        if (_nYOk) {
          const _na = _nq.x - camx, _nb = _nq.z - camz, _nc = _nq.x - _ppx, _ne = _nq.z - _ppz;
          if (_nVis || _na * _na + _nb * _nb < _nearR2 || _nc * _nc + _ne * _ne < _nearR2) NL.push(p);
        }
      }
    }
    let dt = dtFrame;
    const _wasPoseHeld = p._poseHeld != null;
    if (p._poseHeld !== null && p._poseHeld !== undefined) p._poseHeld = null;        // cleared only when set; re-enabled below only for calm unarmed walking city peds
    // a sleeper or a far record an owner put back on the roster himself (a
    // biome's resident re-registering, a family, a campaign): whole now
    if (p._dormant) { const rk = recIndex(p); if (rk >= 0) wakePed(p, rk, "owner", true); else p._dormant = false; }
    if (p._rigRel) rigRebuild(p);   // a released sleeper an owner put back on the roster
    // MAY THIS BODY DECIDE THIS FRAME? Settled here, at the top, because the
    // gate block below has to know: a deferred body must HOLD its decision
    // gates, not drain them (draining is how a budget manufactures a convoy).
    // Pure function of the index, this frame's cursor and the deadline flag,
    // so on a frame where nothing is late it is one compare for the whole
    // crowd — and with the flag off it is a constant `true` that the added
    // `decide &&` conjuncts below fold straight back into the original lines.
    // `inWindow` is membership of THIS frame's slice of the rotation; `decide`
    // is that OR the near-camera bypass. They have to be two different words,
    // and the bug that proves it is worth the extra local: a bypassed body
    // sits at an index BEHIND the cursor, so if it were allowed to close the
    // window it would park the cursor at its own index + 1 — backwards —
    // and the same near bodies would re-close it there every frame, pinning
    // the sweep and starving the entire tail of the roster forever. Only a
    // body inside the window may spend the window. A bypassed body still
    // costs real milliseconds, which simply makes the window it did not close
    // a shorter one — self-correcting, and the cursor still advances by at
    // least one per frame because the deadline is charged after the work.
    let inWindow = true, decide = true;
    if (_budgetOn) {
      inWindow = i >= _budFrom && !_budOver;
      decide = inWindow;
      if (!decide) {
        // ON-SCREEN AND CLOSE IS NEVER LATE. ANIM_D2 (58 m) is this file's own
        // near band — the range at which a body's reaction is something you
        // WATCH rather than glimpse. camx/camz are this frame's camera, taken
        // before anything moved.
        const bdx = p.pos.x - camx, bdz = p.pos.z - camz;
        if (bdx * bdx + bdz * bdz < _nearBudD2) decide = true;
      }
    }
    // A live-spawned rig stays suppressed until its moving position is safely
    // outside the padded camera view. It may simulate while hidden, so when
    // the player later turns around they find a person already living there,
    // never a frozen body appearing on a frame boundary.
    // The reveal asks only "can the player see that spot now?" (config.js
    // npcRevealSafe: off screen, behind a wall, or held 1.2 s at most when
    // near). It used to ask the SPAWN question (18 m away AND off screen),
    // which indoors is never true: the President's staff were invisible.
    if (p._spawnHidden) {
      // Defer reveal check to post-camera always(95.5) so it tests THIS
      // frame's final camera rather than last frame's stale view.
      p.group.visible = false;
    }
    if (p.alarmed > 0) { p.alarmed -= dt; p._memT = 0; }
    /* WHO DID IT IS FORGOTTEN WITH THE FRIGHT, a while after it. `mem` was never cleared, and the next alarm of any kind (a scream, a shot two
       streets off) took whoever stood in it for the one to fight or to run from: somebody was shot for what he had done at noon, or had only
       stood beside. `memWas` keeps it for who asks "did he ever see me kill" (reactToPlayer); a grudge is the brain's (cityBrain.grudge). */
    else if (p.mem && (p._memT = (p._memT || 0) + dt) > 12) { p.memWas = p.mem; p.mem = null; p._memT = 0; }
    // THE FIVE DECISION GATES TICK ONLY ON FRAMES THIS BODY MAY ACT ON THEM.
    // Every one of them is read in exactly one place — inside think() — and
    // each guards a scan or a recompute, so letting them expire during frames
    // the deadline has deferred would hand the body five simultaneously-open
    // gates the moment it is served. That is the convoy, rebuilt by the fix.
    // Holding them IS "extend the gate by the skipped dt": the cadence
    // stretches, it never bunches. `decide` is constant true with the flag
    // off, so these are the original five lines in the original order.
    if (decide && p._rallyT > 0) p._rallyT -= dt;       // turf-rally re-call cooldown
    if (decide && p._refugeT > 0) p._refugeT -= dt;     // flee-toward-refuge recompute gate
    if (decide && p._microT > 0) p._microT -= dt;       // archetype micro-behaviour gate
    if (decide && p._groupT > 0) p._groupT -= dt;       // group/mob reaction recheck gate
    if (decide && p._gangFearT > 0) p._gangFearT -= dt; // civilian gang-fear scan rate gate
    if (p.poseCower > 0) p.poseCower -= dt;   // brief flinch/cringe at gunfire+blasts
    if (p._scareT > 0) p._scareT -= dt;       // hobo-jumpscare lunge marker (transient)
    if (p.tweakT > 0) p.tweakT -= dt;
    if (p._tailorJ && !p._spawnHidden && !p._parked) undressed(p).finish();      // (somebody else has shown him)
    if (p.npcHeat > 0) { p.npcHeat = Math.max(0, p.npcHeat - dt * 4); }
    if (p.offenseT > 0) p.offenseT -= dt;
    if (p.ko > 0 && !p.dead) p.ko = Math.max(p.char?._searchTake ? 0.05 : 0, p.ko - dt);
    if (p.dead) { corpse(p, dt, decide); return; }
    if (carried(p, dt)) return;
    if (p.group && p.group.userData && !p.group.userData._pedOwned) p.group.userData._pedOwned = true;
    const dx = p.pos.x - camx, dy = (p.pos.y || 0) - camy, dz = p.pos.z - camz, d2 = dx * dx + dy * dy + dz * dz;
    // back from the lean far record: the frames he sat out join the bank
    // (clamped: a record is one stagger period, never a stretch in a car)
    const _la = p._leanAt;
    if (_la != null) { p._dtBank = (p._dtBank || 0) + Math.min(SIM_BANK_MAX, Math.max(0, leanClk0 - _la)); p._leanAt = null; }
    let staggerEvery = 0; const seen = _rLen > 0 ? othersSee(p) : 0;
    const quiet = !(p.alarmed > 0 || p.npcHeat > 0 || p.rage || p.controlled || p.reportState);
    // THE FAR BUSY BODY: past the drawn band's hold, not drawn, and in
    // nothing that involves the player (a gang raid across town, a scripted
    // detail on its rounds, an alarm he heard): he thinks and walks one frame
    // in two (four past 160 m) on the time he banked.
    // (on a phone also nearer, whoever has been out of sight for a while: behind the houses, or past the edge of the picture)
    const farHot = !quiet && (d2 > Math.max(farHotD2, hideD2) && p.group.visible === false || MOBILE_STAGGER && p._outN > 8 && d2 > 60 * 60 && !p.controlled) && !p.reportState &&
      !isPlayerish(p.rage) && !isPlayerish(p.mem) && !isPlayerish(p.npcTarget);
    const _plS = CBZ.player;
    const _alarmNearD2 = (_plS && _plS.driving) ? 20 * 20 : 26 * 26;
    const phoneAlarmStag = CBZ.deviceClass === "phone" && !quiet && !farHot &&
      p.alarmed > 0 && d2 > _alarmNearD2 && !p.controlled && !p.reportState &&
      !isPlayerish(p.rage) && !isPlayerish(p.mem) && !isPlayerish(p.npcTarget);
    // FAR-BAND STAGGER — only past preVisD2 (220+ m) on desktop so no nearby
    // invisible ped ever sleeps past their off-screen pre-reveal window.
    // (on a phone from the tier's own band, however far he is drawn; not whoever the scope is on)
    const stagMinD2 = MOBILE_STAGGER ? Math.min(VIS_D2, VIS_LOW * VIS_LOW) : Math.min(preVisD2, 208 * 208);
    const inGlass = _glass && (p.pos.x - camx) * _cfx + (p.pos.z - camz) * _cfz > 0.93 * Math.sqrt(d2);
    // (`_quietT`: a house full of people who fight and search in rooms he is not in, city/president_storm.js: one
    // picture in three, on the time banked. The stamp runs out by itself.)
    const muted = p._quietT > (CBZ.now || 0) && !isPlayerish(p.rage);
    // (the street's own, on a phone: past twenty-six metres every tenth of a second or so, out of sight every quarter)
    const strFar = MOBILE_STAGGER && (d2 > 26 * 26 || p._outN > 8 && d2 > 12 * 12) && (quiet || farHot) && (p._street || !p.armed && !p.companion && !p.recruited && !p._phys && !p.npcTarget && !p._traversal && p.state !== "fight" && p.state !== "flee");
    // (one of a crowd round you: whoever is not at somebody's throat takes his turn from four metres off, every
    // second picture, every tenth of a second past thirty, seldom behind your back. Those who only stood there had a
    // step in eight, and on a phone that was a statue that twitched: a shifted foot, a turned head, all of it is in it)
    const mobIn = MOBILE_STAGGER && p._mob && !p._stormer && p.kind !== "cop" && !p.rage && !p.controlled && !p.reportState && !(p.ko > 0) && !p._ragActive && p.state !== "flee" && d2 > 4 * 4;
    const back = (strFar || mobIn) && (p.pos.x - camx) * _cfx + (p.pos.z - camz) * _cfz < 0;
    if (CBZ.CONFIG.PED_BRAIN_STAGGER && !inGlass && ((strFar || mobIn || d2 > stagMinD2 && (quiet || farHot)) || phoneAlarmStag || muted) && mayStride(p)) {
      const farD2 = (CBZ.deviceClass === "phone" && _plS && _plS.driving) ? 80 * 80 : FAR_STAGGER_D2;
      let every = muted ? 3 : mobIn && d2 < 55 * 55 ? (back || p._outN > 8 ? turns(0.2, 6) : d2 > 30 * 30 ? turns(0.1, 3) : 2) : phoneAlarmStag ? (d2 > 55 * 55 ? 6 : 3) : (farHot ? (d2 > farD2 ? 4 : 2) : (d2 > leanMinD2 ? (p.group.visible !== false ? 5 : 8) : strFar && p._outN > 8 ? turns(0.25, 5) : back ? turns(0.2, 4) : strFar && d2 < 55 * 55 ? turns(0.08, 2) : turns(0.13, 3))); if (seen) every = Math.min(every, seen);
      if (p._mob && !back && d2 < 24 * 24 && p._pubProp && p.char?._pubPropKind === "flag") every = 1;
      // (whoever is drawn is drawn between his steps: he was set down where he stood for three to six
      // frames and then put a stride further, and at a distance everybody walked in jerks)
      if (p.group.visible !== false) between(p, every);
      if (((i + frame) % every) !== 0) {
        p._dtBank = (p._dtBank || 0) + dt;
        // (not a joint of him moves in this picture, only his place: his body is slid along. It used to be
        // worked out whole, fifty parts, in just the pictures he sits out)
        // (his legs in this picture: his own stride, borrowed; or he stands, and then nothing of him moves but his place)
        if (legsOn(p, dt)) { if (!p.weapon && !p.armed && !p.char._phone && !p.char._brolly) p._poseHeld = false; }
        else if ((_wasPoseHeld || mobIn) && !p.dead && !(p.ko > 0) && !p.inCar && !p._ragActive && !p.weapon && !p.armed) p._poseHeld = true;
        return;
      }
      if (p._dtBank) { dt += p._dtBank; p._dtBank = 0; }
      staggerEvery = every;
    } else if (p._dtBank) { dt += p._dtBank; p._dtBank = 0; }
    // Names, levels and job titles belong in conversation/phone surfaces,
    // never as billboard prose over a person's head.
    if (p.tag) p.tag.visible = false;
    if (CBZ.body && CBZ.body.busy && CBZ.body.busy(p)) return;
    // A man knocked out by a strike (the rig's own fall, entities/
    // meleeposes.js — grapple stands aside for it) or wrapping a wound is
    // still a body on the ground: the stagger that put him down carried him
    // off the road onto the kerb, and nothing re-asked the floor under him
    // until he got up. He lay in the footway for the whole knockout.
    const rising = p.char?.fall?.on && p.char.fall.phase === "getup";
    if (p.ko > 0 || rising) {
      p.speed = 0;
      if (p._mv) CBZ.moves.reset(p._mv, p.pos);
      settleFeet(p, dt);
      if (rising || d2 < ANIM_D2) animChar(p.char, 0, dt);
      return;
    }
    if (p._protUnit && CBZ.cityGuardReeling?.(p)) {
      // Step the hit reaction once. Walking to formation or turning for
      // an interaction here would move the feet a second time.
      if (d2 < ANIM_D2) animChar(p.char, 0, dt);
      return;
    }
    // wrapping his own wound (systems/vitals.js): he stands where he is,
    // hands on it, until it is done or somebody hits him
    if (p._vt && CBZ.vitals && CBZ.vitals.busy(p)) { p.speed = 0; if (p._mv) CBZ.moves.reset(p._mv, p.pos); settleFeet(p, dt); if (d2 < ANIM_D2) animChar(p.char, 0, dt); return; }
    // (phone pool: the near band is the drawn band; an undrawn body past it
    // is far, however close the old 58 m said he was)
    const near = d2 < ANIM_D2 && (!pool || d2 < VIS_D2 || p.group.visible !== false);
    // `important` is a SIMULATION policy, not permission to draw forever.
    // Passive guards and anybody who happens to own a gun must keep thinking
    // off-screen, but the old shared flag also rendered their 20-ish mesh rig
    // (plus a multi-mesh weapon) at unlimited distance. In a populated city
    // that leaked thousands of draw calls. Preserve global presentation only
    // for actors explicitly owned/scripted by the player; every other actor
    // remains a full, hittable rig throughout the existing 95m q3 contract.
    // `p._post` (city/garrison.js): a body whose JOB is to be somewhere has to
    // keep thinking while you are not looking, or a sentry you walked past
    // stops holding his slot the moment he leaves the 58 m active band and
    // you turn round to find him drifted into the road. This is SIMULATION
    // importance only — `renderImportant` below is untouched, so his rig
    // still stops drawing at the same 95 m as everybody else's.
    const important = p.rage || p.guard || p._post || p.controlled || (p.npcWanted | 0) >= 1 || p.armed || p.reportState || p.approach;
    // `_farDraw`: a rig somebody has GLASS on (a scope, binoculars) is drawn
    // at any range while he looks; city/hitman.js sets it on the bodies in
    // the lens and clears it when the glass comes down.
    // (`_lodOk`: a scripted body that is happy to stop drawing at the band
    // like anybody else: the hitman jobs' details and garrisons, thirty men
    // a job, who were otherwise drawn at any range for being `controlled`)
    // (and whoever is shooting: a phone's band ends at fifty metres and a rifle does not. Shots came out of an empty street)
    const renderImportant = (p.controlled && !p._lodOk) || p._farDraw || (p.armed && (p.state === "fight" || p.rage) && !p.dead && d2 < 130 * 130) || p.companion || p.recruited || p.faction === "player" || p === g.cityPartner;
    const active = near || important;
    // A PHONE'S UNSEEN SENTRY. `important` keeps a guard, a scripted detail,
    // a posted or armed body thinking at the near rate wherever it stands
    // (measured at the downtown spawn: 51 of 73 bodies past 95 m). On a
    // phone, one that is past the drawn band, not drawn, and not in
    // anything (no rage, wanted, report, approach, alarm, heat, flight)
    // thinks and moves at the far rate instead; the banked dt keeps his
    // pace, and the moment anything happens to him he is back at full rate.
    // Any unseen non-combat body past 48 m (even if armed/guard/posted) steps
    // at the far stride with banked dt — off-screen reveal still runs above,
    // and combat/alarm/flee/approach immediately returns to 60 Hz full rate.
    const farQuiet = important && !near && CBZ.CONFIG.PHONE_FAR_QUIET !== false && d2 > 48 * 48 && p.group.visible === false &&
      !(p.rage || (p.npcWanted | 0) >= 1 || p.reportState || p.approach || p.alarmed > 0 || p.npcHeat > 0 || p.state === "flee" || p.state === "fight");
    // render LOD: peds far from the camera stop drawing entirely (the single
    // biggest GPU saving with ~90 rigs). Simulation proximity is deliberately
    // separate: a tier whose VIS_D2 is below ANIM_D2 may keep a nearby ped's
    // brain/movement responsive without forcing its 16-20 mesh rig to draw.
    // Important actors remain visible regardless of distance; enterT owns
    // visibility while inside.
    // ...and a rig you are WATCHING never blinks out at the band's edge
    // (GTA: people go only where the camera cannot see). Past VIS_D2 a drawn
    // rig keeps drawing until the camera cannot see it (off the padded
    // screen; asked at 4 Hz) or it is 1.6x the band out, a few pixels tall.
    // HARD NO-POP-IN LAW:
    // 1) A drawn rig NEVER blinks out inside POV (holds inside hideD2, and past
    //    hideD2 holds while sightCanSee is true).
    // 2) An undrawn rig NEVER pops visible while un-occluded inside POV! Instead,
    //    undrawn peds inside preVisD2 pre-reveal the instant they are off-screen
    //    or occluded behind a building/wall — with 28 m hysteresis (hideD2 > preVisD2)
    //    so peds NEVER ping-pong on/off at the boundary.
    const farBelowAir = highAir && Math.abs((p.pos.y || 0) - camy) > airHideY;
    const wasVis = p.group.visible !== false;
    let vis = false;
    if (farBelowAir || p._spawnHidden) {
      vis = false;
      if (p._spawnHidden && !farBelowAir && p.enterT <= 0) _pendingSpawnReveal.push(p);
    } else if (wasVis) {
      vis = renderImportant || d2 < (allStand || p._stands ? standHideD2 : hideD2);
      if (vis) p._seenT = 0;
      else if (p.enterT <= 0 && d2 < Math.max(hideD2 * 1.8, 200 * 200)) {
        if ((p._seenT = (p._seenT || 0) - dt) <= 0) {
          p._seenT = 0.25;
          // Use occlusion-aware visibility test so peds hidden behind skyscrapers
          // at 110-200 m release cleanly while genuinely unobstructed peds in POV stay drawn.
          p._seenK = CBZ.npcTransitionSafe
            ? !CBZ.npcTransitionSafe(p.pos.x, p.pos.z, seeOpts(p, true))
            : (!CBZ.sightCanSee || CBZ.sightCanSee(p.pos.x, p.pos.y + 1, p.pos.z, 1));
        }
        vis = p._seenK !== false;
      }
      else if (p.enterT <= 0 && !p.dead && p._seenK !== false && CBZ.rigFadeOut) vis = CBZ.rigFadeOut(p);      // (watched to the very end: he dissolves)
    } else if (p.enterT <= 0 && (renderImportant || d2 < (allStand || p._stands ? standD2 : preVisD2))) {
      // Currently invisible: NEVER flip false -> true at order 34 against
      // last frame's stale camera. Queue for post-camera flush (always 95.5)
      // so the visibility decision always tests THIS frame's final POV.
      if (g.state !== "playing" || d2 >= fogHideD2) {
        vis = renderImportant || d2 < (allStand || p._stands ? standD2 : VIS_D2);
      } else if ((p._revT = (p._revT == null ? ((i & 7) * 0.025) : p._revT) - dt) <= 0) {
        p._revT = 0.2;
        _pendingVisReveal.push(p);
      }
    }
    if (p.enterT <= 0) p.group.visible = vis;
    // far rigs stop casting shadows (their shadow is sub-pixel anyway); flip
    // only on a threshold crossing so the per-frame cost is a single compare.
    // blob shadows (city/blobshadows.js) ground rigs now — rigs never enter
    // the sun shadow pass at all (the pass was the draw-call bottleneck).
    const wantShadow = false;
    if (p._shadowOn !== wantShadow) { setRigShadow(p.char, wantShadow); p._shadowOn = wantShadow; }
    // HAND LOD (CBZ.human): past ~30 m the hand is a few pixels, so the rig
    // swaps to the 51-triangle far hand; back to the default inside 26 m
    // (hysteresis, so a body on the line never flips geometry each frame).
    if (vis && p.char && p.char.setHandLod) {
      // On a phone at 15 m: his light body is a third of the whole one's 13,000 triangles, and the crowd's goes over at nine
      // (entities/crowdgpu.js TIERS). A street with its keepers at their counters was two hundred thousand triangles dearer for it.
      // (one of a crowd that is packed round you, city/mob.js: from six metres)
      const hl = p._handLod === 2 ? (d2 < (p._mobLod ? 25 : LOD_IN2) ? 1 : 2) : (d2 > (p._mobLod ? MOB_LOD_OUT2 : LOD_OUT2) ? 2 : 1);
      if (hl !== p._handLod) {
        if (MOBILE_STAGGER && p.char.lodReady) {
          const behind = dx * _cfx + dz * _cfz < -0.65;
          requestCut(p, hl, hl === 2 ? 600 + d2 : d2 + (behind ? 36 : 0));
        } else if (d2 < 12 * 12 || !p.char.lodReady || p.char.lodReady(hl)) {
          p.char.setHandLod(hl); p._handLod = hl;
        }
      } else if (MOBILE_STAGGER && p._mobLod && hl === 2 && p.char.lodReady && Math.abs(dy) < 12 && (ride || d2 < 64)) {
        const ex = p.pos.x - exitX, ez = p.pos.z - exitZ, range = ex * ex + ez * ez;
        if (range < 25) requestCut(p, 0, 300 + range);
      }
    }
    const far = d2 > FAR_D2;
    let stride = (active && !farQuiet) ? ((quiet && d2 > 44 * 44) ? 8 : 4) : (far ? 20 : (!vis && d2 > 48 * 48 ? 16 : 10));
    // (a hard moment, core/loop.js stepLoad: half as often, a third as often, at most every thirty steps; never within
    // 20 m, nor whoever has him in mind)
    if (hard && d2 > 20 * 20 && !p.companion && !isPlayerish(p.rage) && !isPlayerish(p.npcTarget) && !isPlayerish(p.mem)) stride = Math.min(30, stride * (1 + hard));
    // ---- THE BUDGETED WORK, AND THE ONLY BUDGETED WORK ----------------------
    // think() IS the decision: the flee-target recompute (fleeFrom -> up to
    // fifteen LOS raycasts through cityNav.nearestExit, the measured 8 s/s),
    // the refuge pick, the group/mob and gang-fear scans, the shoot-first
    // roll, the archetype micro-behaviour, the routine goal. move() below is
    // NOT budgeted — a body keeps walking, turning, animating and colliding
    // along the decision it already holds, every frame, at every distance, so
    // a deferral is invisible: nobody freezes, they just keep going the way
    // they were already going for a fraction of a second longer.
    //
    // `_thinkDue` is the no-loss latch. A stride tick that lands on a deferred
    // frame is not thrown away — it is owed, and it is paid on the first frame
    // this body is served, off-phase if need be. Without it the cursor could
    // beat against the stride pattern (slice 0..7 vs stride 20) and keep
    // missing the same body's tick indefinitely; with it, the worst case is
    // one sweep of latency. The banked dt is the same compensation
    // PED_BRAIN_STAGGER's `_dtBank` pays a few lines above, for the same
    // reason: the timers inside think() must see the time that really passed.
    // THE BODY'S OWN CLOCK. Both strides below (think, and the off-screen
    // move) count the ticks THIS body was actually served, not the global
    // frame: the far-band stagger above already skips it on (i + frame) % 3
    // (or % 8 on a phone), and a second global-frame modulus on top only
    // fires where the two patterns coincide, which for most (i, slice)
    // pairs is never: a far walker past 95 m off screen was never moved
    // again. Counted per served tick, every body thinks within `stride` and
    // moves within `moveStride` of its own ticks, whatever the stagger.
    const _tick = p._tick = (p._tick | 0) + 1;
    const _due = (_tick + p.slice) % stride === 0;
    if (_due || p._thinkDue) {
      if (decide) {
        think(p, dt * stride + (p._thinkBank || 0), active);
        if (p._thinkDue) { p._thinkDue = false; p._thinkBank = 0; }
        // Charged AFTER the work, never before: the deadline may be overrun by
        // at most one think, exactly as impactbus.js's drains may be overrun by
        // at most one item. Checking first would let a frame do nothing at all
        // and the cursor would never advance. The SIM_MIN_THINKS floor short-
        // circuits ahead of the clock read, so the guarantee costs no calls to
        // simNow() — it saves the first seven of them every frame.
        if (_budgetOn && inWindow && !_budOver &&
            ++_budDone >= _simMinThinks && simNow() > _deadline) { _budOver = true; _budStop = i + 1; }
      } else {
        p._thinkDue = true;
        p._thinkBank = Math.min(SIM_BANK_MAX, (p._thinkBank || 0) + dt);
      }
    }
    // ANIMATE THE WHOLE VISIBLE BAND, not just the near 58m. A rig drawn out to
    // VIS_D2 (95m) but BEYOND ANIM_D2 used to move with animate=false → the legs
    // froze while the body slid (the filmed 58-95m "foot-slide"). Anything you
    // can SEE walking must swing its legs; animChar is a cheap pose write (no
    // alloc), and we only spend it on rigs already passing the draw test, so the
    // ~1000-NPC budget is untouched (the off-screen mass still gets animate=false
    // and the instanced ambient crowd covers everything past 95m). enterT rigs
    // are hidden inside a building, so skip them.
    // BEHIND-CAMERA PED ANIMATION SKIP: peds.js runs at onUpdate(34) BEFORE
    // camera finalize (50) and buildOcclusion (94.6), so NEVER read stale-frame
    // occlusion here (that froze limbs for 1-2 frames when rounding corners or
    // turning the camera). Only skip animChar when strictly far behind camera.
    /* OUT OF THE PICTURE, NOT ONLY BEHIND THE LENS. A phone held upright sees 32 degrees of the
       street, and everybody beside that, or behind a house, was posed joint by joint in every
       step. entities/pedinstance.js knows it body by body, from the true camera and the houses
       before it, and counts the pictures he has been out of sight (_outN): after eight of them
       his limbs rest and he walks on. It looks 2.4 m past the edge of the picture, so he moves
       again before he comes into it. Nearer than 20 m only who is about his own business, and
       nobody within seven: those have him in reach. */
    let hiddenPose = vis && p._outN > 8 && !p._npcAttached && (d2 > 20 * 20 ? !(p.armed && (p.rage || p.state === "fight"))
      : d2 > 7 * 7 && quiet && !p.companion && !p.recruited && !p._phys && p.state !== "fight" && p.state !== "flee" && !(p.char && p.char.handsUp));
    if (vis && p.enterT <= 0 && d2 > 18 * 18) {
      if ((dx * _cfx + dz * _cfz) < -0.55 * Math.sqrt(d2)) hiddenPose = true;
    }
    const visAnim = vis && p.enterT <= 0 && !hiddenPose;
    // PERF: move() (movement integration + collision resolve) is the single
    // most expensive per-ped call, and it used to run unconditionally every
    // frame for the WHOLE population regardless of quality tier — pixelRatio/
    // shadow knobs never touched this, which is why low tiers didn't actually
    // run faster. A ped nobody can see (not vis, not important) doesn't need
    // per-frame integration; throttle it at low tiers only (same amortized-dt
    // trick as the think() stride above). Visible/important peds are
    // untouched — this only trims the invisible mass.
    const q = CBZ.qualityLevel == null ? 4 : CBZ.qualityLevel;
    // Every visible ped in front of the camera ALWAYS integrates at full frame
    // rate (moveStride = 1) so distant runners never hitch or stutter. Only
    // strictly behind-camera quiet peds (4x) and off-screen (!vis, 6-8x) stride.
    const _distVisStride = (quiet && !p.armed && !p.rage && !p.companion && !p.recruited && !p._phys && !p.controlled && !p.npcTarget && p.state !== "fight" && p.state !== "flee" && d2 > 36 * 36 && mayStride(p))
      ? (d2 > 65 * 65 ? 4 : (d2 > 36 * 36 ? 2 : 1))
      : 1;
    /* ONE CLOCK A MAN. The brain's stagger above and this one were both laid on the same people, one times the
       other: seen from eighty metres a man was stepped every third picture, and moved in every fourth of
       those. He went for four pictures and stood for eight, three times a second, all along the street. */
    const moveStride0 = staggerEvery && (vis || seen) ? 1 : (vis && !hiddenPose) ? _distVisStride : (vis ? (quiet ? (d2 > 20 * 20 ? 4 : 2) : (hard && d2 > 20 * 20 && !isPlayerish(p.rage)) ? 2 : 1) : (d2 > 48 * 48 ? 8 : 6));
    const moveStride = p._verbS && !p._verbS.done || p._cbzArc || p._custody || p._custodyJob ? 1 : seen ? Math.min(moveStride0, seen) : moveStride0;      // (two bodies on one clock)
    if (moveStride > 1 && vis && !hiddenPose) between(p, moveStride);
    const _movedThisFrame = (moveStride === 1 || (_tick + p.slice) % moveStride === 0);
    if (_movedThisFrame) {
      // motor LOD (CBZ.moves): on screen and near = full (avoidance), drawn
      // or important = no avoidance, the unseen mass = bare integration
      move(p, dt * moveStride, visAnim, (near && vis && !hiddenPose) ? 0 : (vis || active) ? 1 : 2, d2);
    } else if (visAnim) legsOn(p, dtFrame);
    // ---- diegetic witness tells (post-anim, so animChar's damping can't
    //      pull them back): a dialing witness holds the phone to their EAR,
    //      a gawker films two-handed, a grudge witness POINTS you out to the
    //      officer. These in-world reads replace the old narration toasts
    //      (owner's rule: you SEE someone see you — no popup tells you). ----
    // (guard ra/la individually — gore can strip a whole arm off the rig,
    //  and a one-armed witness must not crash the frame loop)
    if (vis && p.enterT <= 0 && !p.dead && p.ko <= 0 && !p._traversal &&
        p.char && !p.char.traversePose && p.char.parts && p.char.parts.ra) tells(p, d2);
    // Unlock pedinstance.js quickWalk() (17-joint path instead of full 50-node walk)
    // strictly for calm, alive, unarmed walking city peds with no prop/phone/car/wound/combat.
    // Boolean false (non-null, falsy) enables quickWalk without triggering the position-only skip.
    if (_wasPoseHeld && !_movedThisFrame && vis &&
        !p.dead && !(p.ko > 0) && !(p.alarmed > 0) && !(p.npcHeat > 0) && !p.rage &&
        !p.reportState && !p._onCall && !(p.char && p.char._phone) && !(p.posePoint > 0) && !p.inCar && !p._ragActive &&
        !p.weapon && !p.armed && p.state !== "fight" && p.state !== "flee" && p.state !== "film" && p.state !== "surrender") {
      p._poseHeld = false;
    } else if (vis && !p.dead && !(p.ko > 0) && !p.weapon && !p.armed &&
        !p._vt && !p.inCar && !p._ragActive &&
        !p.controlled && !p._traversal && !p.reportState && !p._onCall &&
        !(p.posePoint > 0) && !(p.alarmed > 0) && !(p.npcHeat > 0) && !p.rage &&
        p.state !== "fight" && p.state !== "flee" && p.state !== "film" && p.state !== "surrender" &&
        !(CBZ.body && CBZ.body.busy && CBZ.body.busy(p)) &&
        p.char && !p.char._phone && !p.char._brolly && p.char._ab === "locomotion" &&
        !p.char.handsUp && !p.char.surrender && !p.char.aimingPose &&
        !p.char.legGone && !(p.char._hurt && p.char._hurt.on) &&
        !(p.char._mounts && p.char._mounts.length)) {
      p._poseHeld = false;
    }
    // INTO THE LEAN FAR RECORD only strictly past leanMinD2 (130+ m on desktop)
    // so no nearby invisible ped can ever skip an off-screen pre-reveal check.
    if (staggerEvery && leanOn && (MOBILE_STAGGER || d2 > leanMinD2) && !vis && p.group.visible === false && !p._spawnHidden &&
        !(p.alarmed > 0 || p.npcHeat > 0 || p.rage || p.controlled || p.reportState || p.ko > 0 ||
          p.poseCower > 0 || p._scareT > 0 || p.tweakT > 0 || p.offenseT > 0 || p.dead || p.inCar)) {
      _leanWho[i] = p; _leanTill[i] = frame + staggerEvery; p._leanAt = _leanClock; leanIn++;
    }
  }

  CBZ.onUpdate(34, function (dtIn) {
    dtFrame = dtIn;
    _pendingVisReveal.length = 0;
    _pendingSpawnReveal.length = 0;
    let dt = dtFrame;
    if (!econ()) return;
    pitches(dt);
    if (CBZ.net && CBZ.net.noSim && CBZ.net.noSim() && !(CBZ.cityPeds && CBZ.cityPeds.length)) {
      if (_nearFrame >= 0) { _nearList.length = 0; _nearFrame = CBZ._matrixOwnStamp || 0; }
      return;
    }
    // A few specialist modules may cast their own actors after the canonical
    // roster was deferred. They remain parked logically until the street layer
    // is observed, so the prologue never grows a second hidden simulation.
    if (CBZ.cityCampaignObservationGate) {
      try { if (CBZ.cityCampaignObservationGate("peds") === false) return; }
      catch (e) {}
    }
    const camY0 = CBZ.camera ? CBZ.camera.position.y : 0;
    const inPlane = !!(CBZ.player && CBZ.player._aircraft);
    highAir = !!(CBZ.sight && CBZ.sight().airborne && !CBZ.sight().onHill && camY0 > (inPlane ? 95 : 220));
    airHideY = inPlane ? 95 : 220;
    const sky = CBZ.weather; _wet = Math.max(0, Math.min(14, _wet + (sky && sky.intensity > 0.16 && !(sky.snow > 0.5) ? dt : -dt)));
    if (highAir) {
      // High-altitude aircraft cruise: ground pedestrians 220+ m below are <2 px.
      // Step at 1-in-4 stride with banked dt so flying never burns 8-10 ms/frame
      // simulating invisible street walkers, and keep _nearFrame fresh so
      // pedinstance.js stays on the tiny _nearList instead of scanning all peds.
      _airPedFrame++;
      _airPedBank += dtFrame;
      if ((_airPedFrame & 3) !== 0) {
        if (_nearFrame >= 0) _nearFrame = CBZ._matrixOwnStamp || 0;
        return;
      }
      dtFrame = Math.min(0.25, _airPedBank);
      _airPedBank = 0;
      dt = dtFrame;
    } else {
      _airPedBank = 0;
    }
    frame++; seeFar(); _glass = !!CBZ.camera && glassOn();
    // SCAN INDEX first (see the block at the top of the file). It has to lead the
    // frame because gunpointSweep is the first thing that asks it a question, and
    // nothing has moved yet at this point — so the index holds the same positions
    // the sweep's old whole-crowd walk read, and its answers are not stale by so
    // much as a millimetre. The later, mid-loop consumers (group/mob, gang-fear,
    // nearestActor) carry SCAN_MARGIN for the bodies that move under them.
    rebuildPedGrid();
    // GUNPOINT: raise hands across the near crowd the moment you aim a gun at them
    // (every frame, so it's instant + covers everyone, not just one per think pass).
    gunpointSweep(dt);
    panicDecay(dt);            // the contagion field forgets (cityScare)
    hard = CBZ.stepLoad ? CBZ.stepLoad() : 0;
    camx = CBZ.camera.position.x; camy = CBZ.camera.position.y; camz = CBZ.camera.position.z;
    const _ce = CBZ.camera.matrixWorld && CBZ.camera.matrixWorld.elements;
    _cfx = 0; _cfz = -1;
    if (_ce) {
      const _fl = Math.hypot(_ce[8], _ce[10]) || 1;
      _cfx = -_ce[8] / _fl; _cfz = -_ce[10] / _fl;
    }
    const peds = CBZ.cityPeds;
    const visR = Math.sqrt(VIS_D2);
    // Strict hysteresis: show off-screen inside preVisR (visR + 8 m), hide off-screen
    // only past hideR (preVisR + 18 m) — eliminates 100% of boundary ping-pong while
    // guaranteeing no invisible ped ever flips visible inside un-occluded POV.
    const preVisR = visR + 8; preVisD2 = preVisR * preVisR;
    const hideR = preVisR + 18; hideD2 = hideR * hideR;
    const stR = standR(); allStand = !!CBZ.FRONTIER; standD2 = stR * stR; standHideD2 = (stR + 18) * (stR + 18);
    leanMinD2 = Math.max(130 * 130, hideD2 + 9 * 9);
    const fogFar = CBZ.sight ? (CBZ.sight().far || 500) : (+CBZ.cityFogFar || 500);
    fogHideD2 = Math.max(hideD2, Math.min(fogFar * 0.88, 360) * Math.min(fogFar * 0.88, 360));
    // THE PHONE POOL (config.js CBZ.phonePool): the drawn band is the near
    // band, and a busy body nobody can see runs at the far rate (below)
    pool = !!(CBZ.phonePool && CBZ.phonePool());
    const P0 = CBZ.player; farHotD2 = pool ? hotM() * hotM() : 0;
    // the lean far record (above the updater): only past leanMinD2 (300+ m) on
    // desktop so no ped near the player can ever sleep through an off-screen reveal.
    leanOn = !!CBZ.CONFIG.PED_BRAIN_STAGGER && CBZ.CONFIG.PHONE_PED_LEAN !== false;
    leanClk0 = _leanClock;
    _leanClock += dtFrame; _dtPic = dtFrame; _ownWalks = 0; ownRing(); if (dtFrame > 0) _picS += (Math.min(0.1, dtFrame) - _picS) * 0.04;
    if (leanOn) {
      if (_leanTill.length < peds.length) { const t = new Int32Array(peds.length + 128); t.set(_leanTill); _leanTill = t; }
      while (_leanWho.length < peds.length) _leanWho.push(null);
      if (_leanWho.length > peds.length) _leanWho.length = peds.length;   // (no hold on a body that left)
    } else if (_leanWho.length) _leanWho.length = 0;
    leanSkip = leanIn = 0;
    // ---- THIS FRAME'S DECISION DEADLINE (see the block above the updater) ----
    // Read LIVE, so a ?cfg_ped_sim_budget_ms override flips it mid-session.
    const _rawBudgetMs = Number(CBZ.CONFIG.PED_SIM_BUDGET_MS) || 0;
    const _mpActive = !!(CBZ.net && CBZ.net.active);
    _simMinThinks = _mpActive ? Math.min(SIM_MIN_THINKS, 3) : SIM_MIN_THINKS;
    const _budgetMs = (_rawBudgetMs > 0 && _mpActive && (CBZ.frameWorkMs || 0) > 10) ? Math.min(_rawBudgetMs, 1.0) : _rawBudgetMs;
    const _pedHostMP = !!(CBZ.net && CBZ.net.isHost && CBZ.net.isHost() && CBZ.netRemoteList);
    _pedRemotes.length = 0; if (_pedHostMP) CBZ.netRemoteList(_pedRemotes);
    _rLen = _pedRemotes.length;
    _buildNear = !!(P0 && P0.pos);
    _ppx = _buildNear ? P0.pos.x : 0; _ppz = _buildNear ? P0.pos.z : 0;
    _nearR2 = pool ? farHotD2 : hideD2;
    ride = MOBILE_STAGGER && P0 && P0.driving && P0._vehicle;
    const look = ride ? Math.max(-5, Math.min(5, (ride.v || 0) * 0.35)) : 0;
    exitX = look ? _ppx + Math.sin(ride.heading) * look : _ppx;
    exitZ = look ? _ppz + Math.cos(ride.heading) * look : _ppz;
    if (_buildNear) NL.length = 0;
    // An empty roster disables the budget rather than divide/modulo into it —
    // the math gate's stepSim runs this updater against whatever the world
    // built, and "no peds yet" is a legal state on the first frames.
    _budgetOn = _budgetMs > 0 && peds.length > 0;
    _deadline = _budgetOn ? simNow() + _budgetMs : 0;
    // The roster can shrink under a cursor parked past its new end (crowd.js
    // recycles pooled rigs); a stale cursor must wrap, never index nothing.
    const _pedsLen = peds.length;
    _nearBudD2 = CBZ.deviceClass === "phone"
      ? ((P0 && P0.driving) ? 20 * 20 : 26 * 26)
      : (_mpActive ? 34 * 34 : ANIM_D2);
    if (_simCursor >= _pedsLen) _simCursor = 0;
    _budFrom = _budgetOn ? _simCursor : 0;
    _budOver = false; _budStop = _budDone = 0;
    for (let i = 0; i < _pedsLen; i++) serve(peds[i], i);
    finishCuts();
    while (_reaped.length) removeVendor(_reaped.pop());
    leanStats.on = leanOn; leanStats.skipped = leanSkip; leanStats.entered = leanIn;
    // THE NEAR LIST (phone pool): everybody inside the drawn band's hold of
    // the camera or the player, and anybody drawn wherever he stands. The
    // per-body passes that only matter where somebody can see (the rig
    // instancer, the arm reactions, body contact, the wall net, knockback,
    // the camera's actor sweep, street events) walk this instead of the
    // whole roster: CBZ.cityPedsNear() is null off the pool, so they walk
    // CBZ.cityPeds exactly as before.
    _nearFrame = _buildNear ? (CBZ._matrixOwnStamp || 0) : -1;
    // WHERE THE NEXT SWEEP RESUMES. Reaching the end of the roster with budget
    // still in hand is a COMPLETED sweep — wrap to 0 so the bodies sitting ahead
    // of this frame's cursor are the first ones served next time, which is what
    // makes "every ped gets decision time within a bounded number of frames"
    // true rather than hopeful. An over-budget frame parks the cursor on the
    // body AFTER the one that spent the last of it, so the roster is walked
    // once per sweep with no body visited twice and none skipped. The cursor
    // always advances by at least one when there was any decision work to do
    // (the deadline is charged after the work), so a frame can never stall on
    // the same body forever. Untouched when the flag is off.
    if (_budgetOn) _simCursor = (_budOver && _budStop < peds.length) ? _budStop : 0;

    // age out / pick up dropped weapons (player auto-grabs by walking over)
    const viewers = CBZ.cityDrops.length ? CBZ.citySalvage?.viewers() : null;
    for (let i = CBZ.cityDrops.length - 1; i >= 0; i--) {
      const d = CBZ.cityDrops[i]; d.t += dt;
      if (d._taking) continue;           // a hand is already on it
      const P = CBZ.player;
      if (CBZ.citySalvage) {
        if (CBZ.citySalvage.tryPickup(d, viewers)) continue;
      } else if (!P.dead && !P.driving && Math.abs(P.pos.y - d.y) < 1.5 && Math.hypot(P.pos.x - d.x, P.pos.z - d.z) < 1.5) {
        // TAKEN WITH A HAND (systems/verbs_pickup.js): the gun leaves the
        // ground in the hand; the weapon is yours on the grab frame
        d._taking = true;
        const took = function () {
          if (CBZ.cityGiveWeapon) CBZ.cityGiveWeapon(d.weapon);
          if (CBZ.cityAddAmmo) CBZ.cityAddAmmo(d.ammo);
          CBZ.city && CBZ.city.note("Picked up " + d.weapon, 1.4);
          const j = CBZ.cityDrops.indexOf(d);
          if (j >= 0) removeDrop(j);
        };
        if (CBZ.verbs && CBZ.verbs.pickup) CBZ.verbs.pickup(P, d.mesh || { x: d.x, y: d.y, z: d.z, kind: "gun" }, { pose: "grip", keep: true, onTaken: took });
        else took();
        continue;
      }
      // A DEATH DROP BELONGS TO THE BODY. An ordinary dropped gun ages out in
      // 30 s, which was fine when a corpse was deleted at 75 s and is a lie now
      // that one can lie there for minutes: you would walk back to a body with
      // an empty patch of pavement where his rifle had been. morgue.js's
      // cityDropHeld answers "the owner of this drop is still on the ground";
      // when he is collected (or culled) the drop resumes its normal 30 s life
      // from that moment. Degrade-safe: no morgue.js → the old flat 30 s.
      // And never while one looks at it (core/sight.js); sixty of them lying about is the limit.
      if (d.t > 30 && !(CBZ.cityDropHeld && CBZ.cityDropHeld(d))) { if (CBZ.cityDrops.length > 60 && i < 20 || CBZ.unseenAge(d, { x: d.x, y: d.y, z: d.z, r: 0.5, h: 0.3 })) removeDrop(i); }
      else if (d.t > 30) d.t = 29;
    }
  });

})();
