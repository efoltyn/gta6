/* ============================================================
   city/warroom.js — THE COMMANDER IN CHIEF. A President goes to war, buys
   the aircraft and the weapons, and orders them flown.

   OWNER: "MAKE IT SO PRESIDENT CAN GO TO WAR AND ORDER AIRSTRIKE AND IF
   THEY HAVE NUKES ORDER NUKE" · "EVERY BOMB PAYLOAD NEEDS A SPECIFIC PLANE,
   AND THAT NEEDS TO BE BOUGHT IF NOT ALREADY HAD. ... YOU CAN BECOME
   PRESIDENT OF A SMALLER COUNTRY, GET NUKES, AND GET A B2, AND THEN ORDER A
   NUKE STRIKE." · "THE BUNKER BUSTER, WHICH IS NEEDED TO ASSASSINATE ANYONE
   IN A BUNKER ... GIVES B2 AND REAL BUNKER BUSTER PAYLOAD MEANING".

   THE TABLE IS city/arsenal_data.js (CBZ.ARSENAL): which aircraft carries
   which payload, prices, delivery days, who owns what on day one, bunker
   hardness. This file gates and runs orders OFF that table — no if-chains
   per weapon. A payload is { carriers, flight, aircraft, each, kind, store }:
     strike  strike jets      -> playerair.js CBZ.cityStrikeFlight
     nuke    B-52 or B-2      -> strategic.js CBZ.strategicSortie (kind nuke)
     bunker  B-2 only, 2 MOPs -> strategic.js CBZ.strategicSortie (kind buster)
   Counts live on polwar.js's military record (planes/heavy/b2/warheads/mops,
   saved with it). A BOMBER IS A PHYSICAL THING: the sortie flies a parked
   record off its own pad, so a stolen or destroyed bomber cannot be ordered.

   AIR STATIONS. Every nation's aircraft park at its air station: a tarmac
   apron found on open ground near its capital (or Fort Brandt), or a
   concrete pier off the coast when an island capital has no room. Bought
   aircraft are DELIVERED there after their days and appear parked; the
   republic's own B-2 and B-52 are the two already on the Fort Brandt apron.

   BUNKERS (city/bunkers.js builds them; same door, shell, roof, breach):
   every head of state has one by his capital (the republic's is the Fort
   Brandt Deep Shelter); the Sons of the Dune have a dug-out in the Saltlands
   (known once the Bureau has intel — presidency.js's own flag). A leader goes
   underground when war comes, or when a strike is ordered on his country.
   Inside, he survives jets and survives a nuke unless it lands within the
   bunker's direct-hit radius; only GBU-57s from a B-2 open the roof, and a
   head of state's roof takes two in the same hole. A breach kills the man
   inside through officials.js's own succession (deputy sworn in, or a
   vacuum) and caves the mound in. A President can order his own bunker
   built; an AI leader rebuilds a breached one when he can afford to.

   BUYING is a WHEEL on the General in the Situation Room (presidency.js):
   Buy jet / Buy B-52 / Buy B-2 / Buy warhead / Buy MOP / Build bunker. Each
   is one verb; the General answers in one line. A first warhead is the big
   move: every nation sours on you and you are sanctioned for a week.

   THE WAR HAPPENS IN THE WORLD: while your country is at war and you stand
   on its soil, enemy jets bomb a block near you; a nuclear-armed enemy you
   nuke answers with its own bomber, from its own air station.

   EVENTS on presidency.js's bus (CBZ.presidency.on), each with `text`:
     war-declared, war-ended (polwar.js) · airstrike-ordered, airstrike ·
     nuke-launched, nuke · aircraft-bought, aircraft-delivered ·
     warhead-bought, mop-bought · sanctions · bunker-built, bunker-strike ·
     leader-killed

   PUBLIC: CBZ.warroom (see the bottom). LOAD: after presidency.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.warroom) return;
  const g = CBZ.game || (CBZ.game = {});
  const THREE = window.THREE;

  const RAID_FIRST = [45, 75];   // s after war reaches you before the first raid
  const RAID_GAP = [140, 230];   // s between raids
  // where no President is the one they are after: rarer, farther off, never what is his, and never just after he has come in
  const PLAIN_FIRST = [300, 540], PLAIN_GAP = [900, 1500], PLAIN_R = [250, 600], PLAIN_CLEAR = 90, SPARE = { hospital: 1, cityhall: 1, school: 1 };
  const RETALIATE_S = 40;        // s from their country burning to their bomber rolling
  const STATION = { w: 170, d: 80 };
  const STATION_TOWN_PAD = 140;  // m an air station keeps clear of any town's edge
  const BOMBER_SLOTS = [-62, 0, 62], JET_SLOTS = [-72, -36, 0, 36, 72];

  let CLOCK = 0;
  const PEND = [];               // pending stores by sortie, cleared on crash or detonation
  const LAUNCH_Q = [];           // queued bomber orders waiting for lazy-loaded airframes
  const RAID = { t: null, n: 0, foe: null };
  let RET = null;                // {foe, us, at}
  const FB = { ped: null, ch: null, mesh: null, down: null, op: null };   // the football: carrier, his rig, the case, a case set down, the order in hand (THE FOOTBALL below)
  const PARK = Object.create(null);    // nation -> { built, jet:[recs], heavy:[recs], b2:[recs], meshes:[] }

  // ---------------------------------------------------------------- helpers
  function A() { return CBZ.ARSENAL || null; }
  function PW() { return CBZ.polwar || null; }
  function day() { return CBZ.worldDay ? CBZ.worldDay() : 0; }
  // (a world day is an hour and a quarter by the sun, and that is what he is told: city/polity.js paceWords)
  function inHours(n) { const s = CBZ.paceWords ? CBZ.paceWords(n, true) : n + " days"; return s.charAt(0).toUpperCase() + s.slice(1); }
  function h01(a, b, salt) { return CBZ.hash01 ? CBZ.hash01(a, b, salt) : 0.5; }
  function money(n) { return "$" + Math.round(n || 0).toLocaleString(); }
  function emit(evt, payload) {
    const P = CBZ.presidency;
    if (P && typeof P.emit === "function") { try { P.emit(evt, payload); } catch (e) {} }
  }
  function W() {                               // the saved world (rides polwar's blob)
    const pw = PW();
    const S = pw && pw.arsenalState ? pw.arsenalState() : (g._warroomFallback || (g._warroomFallback = {}));
    if (!S.deliveries) S.deliveries = [];
    if (!S.stations) S.stations = {};
    if (!S.bunkers) S.bunkers = {};
    if (!S.alerts) S.alerts = {};
    if (!S.sanctions) S.sanctions = {};
    if (!S.building) S.building = [];
    return S;
  }
  function polGet(id) { return CBZ.polity && CBZ.polity.get ? CBZ.polity.get(id) : null; }
  function nameOf(id) {
    if (id === "cell") return "the Sons of the Dune";
    const r = id ? polGet(id) : null;
    if (r && r.name) return r.name;
    // never a raw key in a headline: "kesh_rebels_1" reads "Kesh Rebels"
    return id ? String(id).split(/[_\-]+/).filter(function (w) { return w && !/^\d+$/.test(w); })
      .map(function (w) { return w.charAt(0).toUpperCase() + w.slice(1); }).join(" ") || null : null;
  }
  function seat() {
    const h = (CBZ.gov && CBZ.gov.holds) ? CBZ.gov.holds() : null;
    return (h && h.kind === "country" && h.rec) ? h : null;
  }
  function nation() { const h = seat(); return h ? h.id : null; }
  // whose war is his: the country he holds, or else the one he lives in
  // (in Frontier every town is a country: the one he is in, or was in last; and once he has signed, the one he signed for)
  let _in = null;
  function home() {
    const n = nation(); if (n) return n; const V = CBZ.warVolunteer, s = V && V.country ? V.country() : null; if (s) return s;
    const FR = CBZ.frontier && CBZ.frontier.on ? CBZ.frontier : null, RM = FR && FR.realm, P = CBZ.player; if (!RM || !RM.at || !RM.id) return "republic";
    if (P && P.pos && !(P.pos.y > 60)) { try { const i = RM.at(P.pos.x, P.pos.z); if (i >= 0) _in = RM.id(RM.head ? RM.head(i) : i); } catch (e) {} } return _in || "republic";
  }
  function enemyOf(id) {
    const pw = PW(); if (!id || !pw || !pw.activeWarFor) return null;
    const w = pw.activeWarFor(id);
    if (!w || w.ended) return null;
    return w.sides[0] === id ? w.sides[1] : w.sides[0];
  }
  function enemy() { return enemyOf(nation()); }
  function milOf(id) { const pw = PW(); return (id && pw && pw.militaryOf) ? pw.militaryOf(id) : null; }
  function count(id, key) {
    const m = milOf(id), T = A(); if (!m || !T) return 0;
    const def = T.aircraft[key] || T.stores[key];
    return def ? (m[def.field] | 0) : 0;
  }
  // playerair.js clears interrupted sorties without calling onDone. Count
  // the live flights (at most six) so old runs cannot strand a new fleet.
  function availableJets(id) {
    let ready = count(id, "jet");
    for (const f of CBZ.cityStrikeFlights?.() || []) {
      if (f.data?.warroom === id) ready -= f.jets.length;
    }
    return Math.max(0, ready);
  }
  function warheads(id) { return count(id || nation(), "warhead"); }
  function shock(id, n) { if (CBZ.approvalShock && id) { try { CBZ.approvalShock(id, n); } catch (e) {} } }
  // THE ACT (city/politics.js): what the country feels about a war, a
  // strike, a bomb on its own soil is one row of the act table. No act
  // table loaded (a headless harness), the old flat shock stands in.
  function polAct(kind, o, fallback) {
    const Po = CBZ.politics;
    if (Po && Po.act && Po.owns && Po.owns(nation())) { try { Po.act(kind, o || {}); return true; } catch (e) {} }
    if (fallback) fallback();
    return false;
  }
  function scandal(n) {
    const w = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null;
    const p = (w && w.politics) || g.cityPolitics;
    if (p) p.scandal = Math.max(0, Math.min(100, (p.scandal || 0) + n));
  }
  function capFirst(s) { s = String(s || ""); return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  function line(path, key) { const L = A() && A().lines; const v = L && L[path]; return v && typeof v === "object" ? (v[key] || "") : (v || ""); }

  // THE PLACE (for a name): a city/base rect first (polity.of), then a
  // state's rect. Which COUNTRY a point is in is nationAt, below.
  function inRect(r, x, z) { return r && Math.abs(x - r.cx) <= r.hx && Math.abs(z - r.cz) <= r.hz; }
  function placeAt(x, z) {
    const P = CBZ.polity; if (!P) return null;
    let rec = null;
    try { rec = P.of ? P.of(x, z) : null; } catch (e) { rec = null; }
    if (!rec && P.list) {
      const st = P.list("state") || [];
      for (let i = 0; i < st.length; i++) if (inRect(st[i].rect, x, z)) { rec = st[i]; break; }
    }
    return rec;
  }
  // whose ground: city/borders.js, the same partition the map draws
  function nationAt(x, z) {
    // Frontier's towns are countries of their own (src/frontier/realm.js), and so is the ground their armies stand on
    const FR = CBZ.frontier && CBZ.frontier.on ? CBZ.frontier : null, RM = FR && FR.realm; if (RM && RM.at && RM.id) { try { let i = RM.at(x, z); if (!(i >= 0) && FR.baseAt) i = FR.baseAt(x, z); if (i >= 0) { const q = RM.of ? RM.of(i) : null; return RM.id(q && q.over != null ? q.over : i); } } catch (e) {} }
    if (CBZ.countryAt) { try { return CBZ.countryAt(x, z); } catch (e) {} }
    const rec = placeAt(x, z);
    if (!rec) return null;
    const c = CBZ.polity.countryOf ? CBZ.polity.countryOf(rec.id) : null;
    return c ? c.id : null;
  }
  function placeName(x, z) {
    const place = CBZ.aerial?.locate?.(x,z);
    if (place) return place;
    return placeAt(x,z)?.name || null;
  }

  function capitalPoint(id) {
    const pw = PW(); if (!pw) return null;
    const cap = pw.capitalOf ? pw.capitalOf(id) : null;
    if (cap) { const r = polGet(cap.id); return { x: cap.cx, z: cap.cz, name: (r && r.name) || nameOf(id), id: cap.id, rect: r && r.rect }; }
    const a = pw.anchorOf ? pw.anchorOf(id) : null;
    return a ? { x: a.x, z: a.z, name: nameOf(id), id: null, rect: null } : null;
  }
  // where a head of state LIVES: the Executive Mansion for the republic's,
  // the capital for everyone else's
  function residence(id) {
    if (id === "cell") {
      const h = CBZ.presidency && CBZ.presidency.cellHome ? CBZ.presidency.cellHome() : null;
      return h ? { x: h.x, z: h.z, name: h.name || "the Saltlands" } : null;
    }
    if (id === "republic" && CBZ.presidency && CBZ.presidency.site) {
      const s = CBZ.presidency.site();
      if (s && isFinite(s.cx)) return { x: s.cx, z: s.cz, name: "the Executive Mansion" };
    }
    return capitalPoint(id);
  }
  function waypoint() {
    try {
      const w = CBZ.fullMap && CBZ.fullMap.waypoint && CBZ.fullMap.waypoint();
      return (w && isFinite(w.x) && isFinite(w.z)) ? w : null;
    } catch (e) { return null; }
  }
  // THE TARGET when nobody picked one: the map's mark, else (at war) the
  // enemy capital, else nothing. (There was a third: 140 m down the camera's
  // yaw, which is how the aide's airstrike landed "at a random location".
  // Every order a person gives now goes through the target board, pick().)
  function target(opts) {
    opts = opts || {};
    const wp = waypoint();
    if (wp) return { x: wp.x, z: wp.z, label: placeName(wp.x, wp.z) || wp.label || "the mark", nation: nationAt(wp.x, wp.z), src: "map" };
    const foe = enemyOf(opts.nation || nation());
    if (foe) {
      const c = capitalPoint(foe);
      if (c) return { x: c.x, z: c.z, label: c.name, nation: foe, src: "war" };
    }
    return null;
  }
  function mostHostile(us) {
    if (!CBZ.polity || !CBZ.polity.list) return null;
    const l = CBZ.polity.list("country") || [];
    let best = null, bv = Infinity;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (!c || c.id === us) continue;
      const v = CBZ.relations && CBZ.relations.get ? (CBZ.relations.get(us, c.id) || 0) : 0;
      if (v < bv) { bv = v; best = c.id; }
    }
    return best ? { id: best, rel: bv } : null;
  }
  function channelBusy() {
    if (PEND.length) return true;
    try { const s = CBZ.strategicSortieState ? CBZ.strategicSortieState() : null; return !!(s && s.channelBusy); }
    catch (e) { return false; }
  }
  function payload(tgt, attacker, extra) {
    const o = {
      x: Math.round(tgt.x), z: Math.round(tgt.z), label: tgt.label || null, place: tgt.label || null,
      nation: tgt.nation || null, nationName: nameOf(tgt.nation), target: tgt.nation || null,
      attacker: attacker || null, attackerName: nameOf(attacker), day: day(),
    };
    if (extra) for (const k in extra) o[k] = extra[k];
    return o;
  }
  function alert(id, days) {
    if (!id) return;
    const S = W();
    S.alerts[id] = Math.max(S.alerts[id] || -1, day() + (days || 3));
  }
  function goToWar(us, foe) {
    const pw = PW();
    if (!foe || foe === us || !pw || !pw.declareWar || enemyOf(us) || enemyOf(foe)) return false;
    try { if (pw.declareWar(us, foe, { byPlayer: us === nation() })) { RAID.t = null; return true; } } catch (e) {}
    return false;
  }

  // ================================================================ AIR STATIONS
  // A place to park a fleet: open ground near the capital that no collider,
  // other station or bunker covers, inside the nation's own land; failing
  // that, a pier off the coast (an island capital is wall to wall town).
  /* A TOWN OR A ROAD that is not streamed in yet is still built land. A
     town's lots have no colliders until it is seen, so Keshtown's apron came
     down half over the town's east blocks with Adar's Well Lane running
     through it, and Veridia City's the same: 170 m of tarmac and a taxi line
     laid over streets. Every settlement's own rect (city/countries.js) and
     every road record of the arena is built land. */
  // `townPad`: how far off a town's edge counts as the town's (10 m: a
  // bunker may stand at the edge of town; an air station keeps STATION_TOWN_PAD)
  function onTownOrRoad(r, townPad) {
    const tp = townPad == null ? 10 : townPad;
    for (const cd of CBZ.COUNTRIES || []) for (const st of cd.settlements || []) {
      if (!isFinite(st.cx) || !(st.hx > 0)) continue;
      if (st.cx + st.hx + tp > r.minX && st.cx - st.hx - tp < r.maxX && st.cz + st.hz + tp > r.minZ && st.cz - st.hz - tp < r.maxZ) return true;
    }
    const ar = CBZ.city && CBZ.city.arena;
    const RD = (ar && ar.roads) || [];
    for (let i = 0; i < RD.length; i++) {
      const q = RD[i];
      if (!q || !isFinite(q.x) || !isFinite(q.z) || !(q.len > 0)) continue;
      const hw = (q.w || 10) / 2 + 2, hl = q.len / 2;
      const x0 = q.vertical ? q.x - hw : q.x - hl, x1 = q.vertical ? q.x + hw : q.x + hl;
      const z0 = q.vertical ? q.z - hl : q.z - hw, z1 = q.vertical ? q.z + hl : q.z + hw;
      if (x1 > r.minX && x0 < r.maxX && z1 > r.minZ && z0 < r.maxZ) return true;
    }
    return false;
  }
  const _wrColScratch = [];
  function rectFree(r, townPad) {
    const rcx = (r.minX + r.maxX) * 0.5, rcz = (r.minZ + r.maxZ) * 0.5;
    const rw = r.maxX - r.minX, rd = r.maxZ - r.minZ;
    // Cheap checks first (tiny dictionaries, towns, roads, metro bounds) BEFORE
    // touching colliders, and use the spatial collider grid (O(1)) instead of
    // linearly scanning 70k-140k colliders per candidate rect (was a 6.8 s freeze).
    const S = W();
    for (const k in S.stations) { const s = S.stations[k]; if (Math.abs(s.x - rcx) < (s.w + rw) / 2 && Math.abs(s.z - rcz) < (s.d + rd) / 2) return false; }
    for (const k in S.bunkers) { const b = S.bunkers[k]; if (Math.abs(b.cx - rcx) < (b.w + 16 + rw) / 2 && Math.abs(b.cz - rcz) < (b.d + 16 + rd) / 2) return false; }
    if (onTownOrRoad(r, townPad)) return false;
    // a planned city's lots are built land even where its tile (and so its
    // colliders) is not streamed in yet: an apron never lands on a block
    const MC = (CBZ.metroCities || []).concat(CBZ.metroCountryside ? [CBZ.metroCountryside] : []);
    for (let m = 0; m < MC.length; m++) {
      const P = MC[m] && MC[m].plan, B = P && P.bounds;
      if (!P || !P.bldgs) continue;
      if (B && (r.maxX < B.minX - 200 || r.minX > B.maxX + 200 || r.maxZ < B.minZ - 200 || r.minZ > B.maxZ + 200)) continue;
      for (let i = 0; i < P.bldgs.length; i++) {
        const b = P.bldgs[i], h = Math.max(b.w, b.d) / 2 + 4;
        if (b.x + h > r.minX && b.x - h < r.maxX && b.z + h > r.minZ && b.z - h < r.maxZ) return false;
      }
    }
    const rad = Math.hypot(rw, rd) * 0.5 + 8;
    const C = CBZ.queryCollidersNear
      ? CBZ.queryCollidersNear(rcx, rcz, rad, _wrColScratch)
      : (CBZ.colliders || []);
    for (let i = 0; i < C.length; i++) {
      const c = C[i];
      if (!c || c.minX == null || (c.y0 != null && c.y0 > 4)) continue;
      if (c.maxX > r.minX && c.minX < r.maxX && c.maxZ > r.minZ && c.minZ < r.maxZ) return false;
    }
    return true;
  }
  function findSite(anchor, w, d, owner, opts) {
    opts = opts || {};
    const inside = opts.inside || function (x, z) { return nationAt(x, z) === owner; };
    for (let r = opts.r0 || 60; r <= (opts.r1 || 320); r += 16) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2 + h01(r, k, 0x5a7) * 0.3;
        const cx = anchor.x + Math.sin(a) * r, cz = anchor.z + Math.cos(a) * r;
        const rr = { minX: cx - w / 2 - 4, maxX: cx + w / 2 + 4, minZ: cz - d / 2 - 4, maxZ: cz + d / 2 + 4 };
        if (!inside(rr.minX, rr.minZ) || !inside(rr.maxX, rr.minZ) || !inside(rr.minX, rr.maxZ) || !inside(rr.maxX, rr.maxZ) || !inside(cx, cz)) continue;
        // and on level ground: an apron is not laid across a hillside
        if (rectFree(rr, opts.townPad)) { const sp = groundSpan(cx, cz, w, d); if (sp[1] - sp[0] <= 1.2) return { x: Math.round(cx), z: Math.round(cz), pier: false }; }
      }
    }
    // THE PIER: straight out to sea, away from the middle of the world, past
    // the edge of the place the anchor stands in
    const rect = opts.rect || null;
    let dx = anchor.x, dz = anchor.z, l = Math.hypot(dx, dz);
    if (!(l > 1)) { dx = 1; dz = 0; l = 1; }
    dx /= l; dz /= l;
    const half = rect ? Math.abs(dx) * rect.hx + Math.abs(dz) * rect.hz : 120;
    const reach = half + 14 + (Math.abs(dx) * w + Math.abs(dz) * d) / 2;
    return { x: Math.round(anchor.x + dx * reach), z: Math.round(anchor.z + dz * reach), pier: true };
  }
  function stationAnchor(id) {
    if (id === "republic") { const fb = polGet("fortbrandt"); if (fb && fb.rect) return { x: fb.rect.cx, z: fb.rect.cz, rect: fb.rect }; }
    const c = capitalPoint(id);
    return c ? { x: c.x, z: c.z, rect: c.rect } : null;
  }
  function stationOf(id) {
    // a town's aeroplanes stand on its base (src/frontier/town_bases.js)
    const FR = CBZ.frontier && CBZ.frontier.on ? CBZ.frontier : null, ti = FR && FR.realm && FR.realm.index ? FR.realm.index(id) : -1; if (ti > 0 && FR.bases && FR.bases[ti]) { const b = FR.bases[ti]; return { x: b.x, z: b.z, w: STATION.w, d: STATION.d, pier: false }; }
    const S = W();
    const had = S.stations[id];
    // a site a save remembers from before towns and roads were built land
    // is chosen again (unless its apron is already down this session)
    if (had && !had.pier && !(PARK[id] && PARK[id].built) &&
        onTownOrRoad({ minX: had.x - had.w / 2, maxX: had.x + had.w / 2, minZ: had.z - had.d / 2, maxZ: had.z + had.d / 2 }, STATION_TOWN_PAD)) delete S.stations[id];
    if (S.stations[id]) return S.stations[id];
    const an = stationAnchor(id);
    if (!an) return null;
    // out in the country past the town, not hard against its last street (it
    // came down 15-26 m off Keshtown's, Veridia City's, Solara's and Mbeya
    // City's edges: a pale plate the size of a town block beside the town)
    const site = findSite(an, STATION.w, STATION.d, id, { rect: an.rect, r0: 120, r1: 900, townPad: STATION_TOWN_PAD });
    S.stations[id] = { x: site.x, z: site.z, w: STATION.w, d: STATION.d, pier: !!site.pier };
    return S.stations[id];
  }

  function mat(hex) { return CBZ.cmat ? CBZ.cmat(hex) : new THREE.MeshLambertMaterial({ color: hex }); }
  function slab(root, cx, cz, w, d, y0, y1, hex) {
    const geo = CBZ.boxGeom ? CBZ.boxGeom(w, y1 - y0, d) : new THREE.BoxGeometry(w, y1 - y0, d);
    const m = new THREE.Mesh(geo, mat(hex));
    m.position.set(cx, (y0 + y1) / 2, cz);
    m.receiveShadow = true;
    root.add(m);
    return m;
  }
  // the ground a station or bunker stands on: tarmac on land, a concrete
  // pier (with a walkable top) at sea
  function groundFor(root, s, w, d, list) {
    if (s.pier) {
      list.push(slab(root, s.x, s.z, w + 12, d + 12, -7, 0.1, 0x7d8085));
      list.push(slab(root, s.x, s.z, w + 13, d + 13, -0.4, -0.1, 0x5f6267));       // the splash course
      (CBZ.platforms = CBZ.platforms || []).push({ minX: s.x - (w + 12) / 2, maxX: s.x + (w + 12) / 2, minZ: s.z - (d + 12) / 2, maxZ: s.z + (d + 12) / 2, top: 0.1, _warroom: true });
      return 0.1;
    }
    // ON LAND the apron stands on the ground there: its top a hand over the
    // highest point of the country under it (a slab laid at 0.05 vanished
    // into any field higher than that, the jets parked on bare grass), its
    // base below the lowest, and a walkable top
    const lo_hi = groundSpan(s.x, s.z, w, d);
    const top = Math.max(0.05, lo_hi[1] + 0.12);
    hardstanding(root, s.x, s.z, w, d, Math.min(0, lo_hi[0] - 0.4), top, list);
    if (top > 0.3) (CBZ.platforms = CBZ.platforms || []).push({ minX: s.x - w / 2, maxX: s.x + w / 2, minZ: s.z - d / 2, maxZ: s.z + d / 2, top: top, _warroom: true });
    return top > 0.06 ? top : 0;
  }
  /* THE HARDSTANDING. It was one pale slab 170 x 80 m with a hairline down it:
     a flat plate laid on the grass. Now it is built as an apron is: concrete
     bays with their joints, an asphalt shoulder round the edge stepping down
     to the grass, the yellow edge line and the stands' lead-in lines off the
     taxi line, two floodlight masts and the crew hut on the back edge. One
     merged mesh per colour (the slab and its line were two). The tones are
     the ones that come out as concrete and asphalt under this sun (colour
     management is off: a hex is linear here, 0x3a3e43 read as pale grey). */
  function hardstanding(root, cx, cz, w, d, y0, top, list) {
    const BGU = THREE.BufferGeometryUtils;
    const geo = {};
    const put = function (col, bx, by, bz, bw, bh, bd) {
      const g = new THREE.BoxGeometry(bw, bh, bd); g.translate(bx, by, bz);
      (geo[col] || (geo[col] = [])).push(g);
    };
    const CONC = 0x2b2d2f, ASPH = 0x17181a, JOINT = 0x1d1e20, PAINT = 0x8a6c12, MAST = 0x2e3034, HUT = 0x4a4c48;
    const SH = 4;                                                    // the shoulder's width
    put(ASPH, cx, (y0 + top - 0.06) / 2, cz, w + SH * 2, top - 0.06 - y0, d + SH * 2);
    put(CONC, cx, (y0 + top) / 2, cz, w, top - y0, d);
    const lite = CBZ.facadeLite ? CBZ.facadeLite() : false;
    const PY = top + 0.012;
    if (!lite) {
      for (let x = cx - w / 2 + 10; x < cx + w / 2 - 1; x += 10) put(JOINT, x, PY - 0.006, cz, 0.08, 0.012, d);
      for (let z = cz - d / 2 + 10; z < cz + d / 2 - 1; z += 10) put(JOINT, cx, PY - 0.006, z, w, 0.012, 0.08);
    }
    // the edge line, 1 m in
    put(PAINT, cx, PY, cz - d / 2 + 1, w - 2, 0.02, 0.25); put(PAINT, cx, PY, cz + d / 2 - 1, w - 2, 0.02, 0.25);
    put(PAINT, cx - w / 2 + 1, PY, cz, 0.25, 0.02, d - 2); put(PAINT, cx + w / 2 - 1, PY, cz, 0.25, 0.02, d - 2);
    // the taxi line (z - 6) and a lead-in line from it to each stand
    put(PAINT, cx, PY, cz - 6, w - 10, 0.02, 0.3);
    for (const sx of JET_SLOTS) { put(PAINT, cx + sx, PY, cz - 6 - 10, 0.25, 0.02, 20); put(PAINT, cx + sx, PY, cz - 26 - 6, 4, 0.02, 0.3); }
    for (const sx of BOMBER_SLOTS) { put(PAINT, cx + sx, PY, cz - 6 + 10, 0.25, 0.02, 20); put(PAINT, cx + sx, PY, cz + 14 + 16, 6, 0.02, 0.3); }
    // two floodlight masts on the back shoulder and the crew hut behind it (+z)
    for (const sx of [-w / 2 + 6, w / 2 - 6]) {
      put(MAST, cx + sx, top + 11, cz + d / 2 + SH / 2, 0.5, 22, 0.5);
      put(MAST, cx + sx, top + 22.2, cz + d / 2 + SH / 2 - 0.6, 3.2, 0.5, 1.2);
      if (CBZ.colliders) CBZ.colliders.push({ minX: cx + sx - 0.4, maxX: cx + sx + 0.4, minZ: cz + d / 2 + SH / 2 - 0.4, maxZ: cz + d / 2 + SH / 2 + 0.4, y0: 0, y1: top + 22 });
    }
    {
      const hx = cx + w / 2 - 12, hz = cz + d / 2 + SH + 3.5;          // behind the shoulder, clear of the bombers' wings
      // the crews' shelter: three walls under a roof, open to the stands, a bench along the back
      const wall = function (x, z, ww, dd) { put(HUT, x, top + 1.5, z, ww, 3, dd); if (CBZ.colliders) CBZ.colliders.push({ minX: x - ww / 2, maxX: x + ww / 2, minZ: z - dd / 2, maxZ: z + dd / 2, y0: 0, y1: top + 3 }); };
      wall(hx, hz + 2.4, 8, 0.2); wall(hx - 3.9, hz - 0.1, 0.2, 4.8); wall(hx + 3.9, hz - 0.1, 0.2, 4.8);
      put(CONC, hx, (y0 + top) / 2, hz - 0.4, 8.6, top - y0, 6.4);         // its floor runs on from the shoulder
      if (top > 0.3) (CBZ.platforms = CBZ.platforms || []).push({ minX: hx - 4.3, maxX: hx + 4.3, minZ: hz - 7.5, maxZ: hz + 2.8, top: top, _warroom: true });
      put(ASPH, hx, top + 3.1, hz, 8.6, 0.2, 5.6);
      put(MAST, hx, top + 2.85, hz - 2.4, 7.6, 0.3, 0.16);                  // the beam over the open side
      put(JOINT, hx, top + 0.46, hz + 1.95, 6.6, 0.07, 0.5);
      for (const e of [-3, -1, 1, 3]) put(MAST, hx + e, top + 0.21, hz + 1.95, 0.08, 0.42, 0.42);
      if (CBZ.colliders) { CBZ.colliders.push({ minX: hx - 3.3, maxX: hx + 3.3, minZ: hz + 1.7, maxZ: hz + 2.2, y0: top, y1: top + 0.5 }); CBZ.colliders.push({ minX: hx - 4.3, maxX: hx + 4.3, minZ: hz - 2.8, maxZ: hz + 2.8, y0: top + 3, y1: top + 3.2 }); }
    }
    for (const col in geo) {
      const L = geo[col];
      const g = BGU && (BGU.mergeGeometries || BGU.mergeBufferGeometries) ? (BGU.mergeGeometries || BGU.mergeBufferGeometries)(L) : null;
      const parts = g ? [g] : L;
      for (const pg of parts) {
        const m = new THREE.Mesh(pg, mat(+col));
        m.receiveShadow = true; m.castShadow = +col === MAST || +col === HUT;
        m.matrixAutoUpdate = false; m.updateMatrix();
        m.name = "warroom-apron";
        root.add(m); list.push(m);
      }
    }
  }
  // the lowest and highest ground under a w x d rect (a 5 x 5 sample)
  function groundSpan(cx, cz, w, d) {
    const gy = CBZ.groundAt || CBZ.walkGroundAt;
    if (!gy) return [0, 0];
    let lo = Infinity, hi = -Infinity;
    for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
      const y = +gy(cx - w / 2 + w * i / 4, cz - d / 2 + d * j / 4);
      if (!isFinite(y)) continue;
      if (y < lo) lo = y; if (y > hi) hi = y;
    }
    return isFinite(lo) ? [lo, hi] : [0, 0];
  }
  function buildStation(id) {
    const P = PARK[id] || (PARK[id] = { built: false, jet: [], heavy: [], b2: [], meshes: [], top: 0 });
    if (P.built || !THREE) return P;
    const ar = CBZ.city && CBZ.city.arena, root = (ar && ar.root) || CBZ.scene;
    const s = stationOf(id);
    if (!root || !s) return P;
    P.top = groundFor(root, s, s.w, s.d, P.meshes);
    // painted taxi line and stands (on land the hardstanding paints its own)
    if (s.pier) P.meshes.push(slab(root, s.x, s.z - 6, s.w - 10, 0.5, P.top, P.top + 0.06, 0xd8b23a));
    P.built = true;
    return P;
  }
  // the republic's own two bombers are the ones parked at Fort Brandt
  // `load`: a bomber is WANTED now (a raid picks its carrier), so the base
  // fleet may be built for it. The 5 s fleet sync only counts: it used to call
  // fortBrandtFleet.ensure() from the downtown spawn, building the B-52 and
  // the B-2 (11.6 MB of geometry on the phone profile) 3.4 km away at boot.
  function nativeBombers(id, type, load) {
    if (id !== "republic") return [];
    let r = null;
    if (type === "b2") {
      r = CBZ.strategicB2Rec ? CBZ.strategicB2Rec() : null;
      if (!r && (load || (CBZ.CONFIG && CBZ.CONFIG.WARROOM_FAR_FLEET === false))) {
        if (CBZ.milModels && CBZ.milModels.load) { try { CBZ.milModels.load(["b2_spirit"]); } catch (e) {} }
        if (CBZ.strategicEnsureB2) { try { CBZ.strategicEnsureB2(); } catch (e) {} }
        r = CBZ.strategicB2Rec ? CBZ.strategicB2Rec() : null;
      }
    } else if (type === "heavy") {
      // Fort Brandt's B-52H (island_military.js parks the unit on its stand)
      const L = CBZ.cityMilitaryVehicles || [];
      for (let i = 0; i < L.length; i++) if (L[i] && L[i].unitId === "b52" && L[i].stand) { r = L[i]; break; }
      // not on its stand yet: the base fleet loads when the player is near it,
      // or now, because the republic has a bomber to fly
      if (!r && (load || (CBZ.CONFIG && CBZ.CONFIG.WARROOM_FAR_FLEET === false))) {
        if (CBZ.fortBrandtFleet) { try { CBZ.fortBrandtFleet.ensure({ airOnly:true }); } catch (e) {} }
        if (CBZ.milModels && CBZ.milModels.load) { try { CBZ.milModels.load(["bomber"]); } catch (e) {} }
      }
    }
    if (!r) return [];
    r.ownCrew = true;            // the air force has its crews; a trooper on the base still takes the seat
    r.owner = r.owner || "republic";
    return [r];
  }
  function ensureCarrierAssets(id, payloadKey) {
    const T = A(), pl = T && T.payloads[payloadKey];
    if (!id || !pl || pl.flight === "jets") return;
    for (let i = 0; i < pl.carriers.length; i++) {
      const t = pl.carriers[i];
      if (t === "jet" || count(id, t) <= 0) continue;
      if (t === "heavy") {
        if (id === "republic" && CBZ.fortBrandtFleet) { try { CBZ.fortBrandtFleet.ensure({ airOnly:true }); } catch (e) {} }
        if (CBZ.milModels && CBZ.milModels.load) { try { CBZ.milModels.load(["bomber"]); } catch (e) {} }
      } else if (t === "b2") {
        if (CBZ.milModels && CBZ.milModels.load) { try { CBZ.milModels.load(["b2_spirit"]); } catch (e) {} }
        if (id === "republic" && CBZ.strategicEnsureB2) { try { CBZ.strategicEnsureB2(); } catch (e) {} }
      }
    }
  }
  function makeAirframe(type, id) {
    try {
      if (type === "b2") { const m = CBZ.strategicModels && CBZ.strategicModels.b2 ? CBZ.strategicModels.b2() : null; return m ? { group: m.group, footW: m.dims.span, footL: m.dims.length, height: m.dims.height, colW: 9.2, colL: m.dims.length, dims: m.dims, name: "B-2 SPIRIT" } : null; }
      // a nation's own B-52H / F-35A: the NPC War unit (CBZ.milModels is null
      // until its file is on the page; ask for it, and the next sync parks it)
      const M = CBZ.milModels;
      const fn = M && (type === "heavy" ? M.bomber : M.jet);
      const m = fn ? fn({ nation: id }) : null;
      if (!m && M && M.load) { M.load([type === "heavy" ? "bomber" : "jet"]); return null; }
      return m ? { group: m.group, footW: m.footW, footL: m.footL, height: m.height, colW: m.colliderW || Math.min(6, m.footW), colL: m.colliderL || m.footL, dims: m.aircraftDims, name: m.name } : null;
    } catch (e) { return null; }
  }
  function parkAirframe(id, type, slot) {
    const P = buildStation(id), s = stationOf(id);
    const ar = CBZ.city && CBZ.city.arena, root = (ar && ar.root) || CBZ.scene;
    if (!P.built || !root) return null;
    const made = makeAirframe(type, id);
    if (!made) return null;
    const bomberRow = type !== "jet";
    const x = s.x + (bomberRow ? BOMBER_SLOTS[slot] : JET_SLOTS[slot]);
    const z = s.z + (bomberRow ? 14 : -26);
    made.group.position.set(x, P.top, z);
    made.group.rotation.y = 0;
    made.group.userData.milKind = "plane";
    made.group.userData.milName = made.name;
    made.group.userData.dynamic = true;
    if (made.dims) made.group.userData.aircraftDims = made.dims;
    root.add(made.group);
    const solid = { minX: x - made.colW / 2, maxX: x + made.colW / 2, minZ: z - made.colL / 2, maxZ: z + made.colL / 2, y0: P.top, y1: P.top + (made.height || 4), ref: made.group };
    if (CBZ.colliders) CBZ.colliders.push(solid);
    const rec = {
      group: made.group, pos: made.group.position, heading: 0, kind: "plane", model: { name: made.name },
      collider: solid, colliderW: made.colW, colliderL: made.colL, footW: made.footW, footL: made.footL,
      aircraftDims: made.dims, modelYawOffset: 0, groundOffset: 0, taken: false, hot: true,
      b2: type === "b2", ownCrew: true, owner: id, airType: type, slot: slot,
    };
    if (bomberRow && CBZ.cityRegisterMilitaryVehicle) { try { CBZ.cityRegisterMilitaryVehicle(rec); } catch (e) {} }
    if (CBZ.markCollidersDirty) CBZ.markCollidersDirty();
    return rec;
  }
  function dropAirframe(rec) {
    if (!rec) return;
    if (rec.group && rec.group.parent) rec.group.parent.remove(rec.group);
    const i = CBZ.colliders && rec.collider ? CBZ.colliders.indexOf(rec.collider) : -1;
    if (i >= 0) CBZ.colliders.splice(i, 1);
    const L = CBZ.cityMilitaryVehicles, j = L ? L.indexOf(rec) : -1;
    if (j >= 0) L.splice(j, 1);
  }
  /* A STATION'S AEROPLANES STAND ONLY WHILE SOMEBODY CAN SEE THEM. A parked
     airframe is a whole unit model (a B-52H is ~11 MB of geometry) and the
     stations are kilometres out (8.5 km east for the second nation): the 5 s
     sync stood every nation's fleet from the downtown spawn. Now the passive
     sync parks a station's fleet only while the player is within
     STATION_NEAR of it, and takes the idle ones down past STATION_FAR; a raid
     that wants a carrier (freeCarrier) parks it on demand, wherever the
     player is. What a nation OWNS is the ledger (milOf), not the models. */
  const STATION_NEAR = 1600, STATION_FAR = 2000;
  function stationDist(id) {
    const s = stationOf(id), P = CBZ.player && CBZ.player.pos;
    if (!s || !P) return 0;
    return Math.hypot(P.x - s.x, P.z - s.z);
  }
  function idleAirframe(r) {
    if (!r || r.lost || r.taken || r._aiActive) return false;
    return CBZ.strategicBomberAvailable ? !!CBZ.strategicBomberAvailable(r) : true;
  }
  // keep each station's parked fleet equal to what the nation OWNS
  function syncFleet(id, force) {
    const m = milOf(id);
    if (!m || !THREE) return;
    if (!force && !(CBZ.CONFIG && CBZ.CONFIG.WARROOM_FAR_FLEET === false)) {   // (?cfg_WARROOM_FAR_FLEET=0: the A/B)
      const d = stationDist(id);
      if (d > STATION_FAR && PARK[id]) {
        const P0 = PARK[id];
        for (const t of ["heavy", "b2", "jet"]) P0[t] = P0[t].filter(function (r) { if (idleAirframe(r)) { dropAirframe(r); return false; } return true; });
      }
      if (d > STATION_NEAR) return;
    }
    const wantJets = Math.min(JET_SLOTS.length, availableJets(id));
    // the republic's B-52 waiting on Fort Brandt's stand counts as owned
    const nh = nativeBombers(id, "heavy").length || (id === "republic" && CBZ.fortBrandtFleet ? CBZ.fortBrandtFleet.pending("bomber") : 0);
    const nb = nativeBombers(id, "b2").length;
    const wantHeavy = Math.max(0, (m.heavy | 0) - nh), wantB2 = Math.max(0, (m.b2 | 0) - nb);
    if (!wantJets && !wantHeavy && !wantB2 && !PARK[id]) return;   // nothing to park: build nothing
    const P = buildStation(id);
    if (!P.built) return;
    // the lost go first (a downed bomber's record stays `lost`)
    for (const t of ["heavy", "b2"]) P[t] = P[t].filter(function (r) { if (r.lost) { dropAirframe(r); return false; } return true; });
    const used = {};
    for (const t of ["heavy", "b2"]) for (const r of P[t]) used[r.slot] = true;
    for (const [t, want] of [["heavy", wantHeavy], ["b2", wantB2]]) {
      while (P[t].length > want) dropAirframe(P[t].pop());
      while (P[t].length < want) {
        let slot = -1;
        for (let k = 0; k < BOMBER_SLOTS.length; k++) if (!used[k]) { slot = k; break; }
        if (slot < 0) break;                                       // the apron is full
        const r = parkAirframe(id, t, slot);
        if (!r) break;
        used[slot] = true;
        P[t].push(r);
      }
    }
    while (P.jet.length > wantJets) dropAirframe(P.jet.pop());
    while (P.jet.length < wantJets) { const r = parkAirframe(id, "jet", P.jet.length); if (!r) break; P.jet.push(r); }
  }
  function bombersOf(id, type, load) {
    const P = PARK[id];
    const own = P ? P[type] || [] : [];
    return nativeBombers(id, type, load !== false).concat(own);
  }
  function activeSortiesFor(id, types) {
    const L = CBZ.strategicSorties ? CBZ.strategicSorties() : [];
    let n = 0;
    for (let i = 0; i < L.length; i++) {
      const r = L[i] && L[i].rec;
      if (!r) continue;
      const b2native = CBZ.strategicB2Rec ? CBZ.strategicB2Rec() : null;
      const owner = r.owner || ((r === b2native || r.stand) ? "republic" : null);
      if (owner !== id) continue;
      const t = r.airType || (r.b2 || r.unitId === "b2_spirit" ? "b2" : "heavy");
      if (!types || types.indexOf(t) >= 0) n++;
    }
    for (let i = 0; i < LAUNCH_Q.length; i++) {
      const q = LAUNCH_Q[i];
      if (q.us !== id) continue;
      if (!types || q.carriers.some(function (t) { return types.indexOf(t) >= 0; })) n++;
    }
    return n;
  }
  // True when the nation owns a bomber that is NOT in flight, whose 3D model
  // simply hasn't finished streaming/parking onto its remote base pad yet.
  function carrierStillLoading(id, payloadKey) {
    const T = A(), pl = T && T.payloads[payloadKey];
    if (!pl || pl.flight === "jets") return false;
    for (let i = 0; i < pl.carriers.length; i++) {
      const t = pl.carriers[i];
      if (t === "jet") continue;
      const owned = count(id, t);
      if (owned <= 0) continue;
      const L = bombersOf(id, t, false);
      if (L.length < owned && activeSortiesFor(id, [t]) < owned) return true;
    }
    return false;
  }
  function freeCarrier(id, payloadKey, load) {
    const T = A(), pl = T && T.payloads[payloadKey];
    if (!pl) return null;
    const wantLoad = load !== false;
    for (let i = 0; i < pl.carriers.length; i++) {
      const t = pl.carriers[i];
      if (t === "jet") continue;
      if (count(id, t) <= 0) continue;
      // owned but not standing (the player is far from the station): park now
      if (wantLoad && !bombersOf(id, t, true).length) { try { syncFleet(id, true); } catch (e) {} }
      const L = bombersOf(id, t, wantLoad);
      for (let k = 0; k < L.length; k++) {
        const ok = CBZ.strategicBomberAvailable ? CBZ.strategicBomberAvailable(L[k]) : !(L[k].taken || L[k]._aiActive);
        if (ok) return { rec: L[k], type: t };
      }
    }
    return null;
  }
  function carriersOwned(id, payloadKey) {
    const T = A(), pl = T && T.payloads[payloadKey];
    if (!pl) return 0;
    let n = 0;
    for (let i = 0; i < pl.carriers.length; i++) n += count(id, pl.carriers[i]);
    return n;
  }

  // ================================================================ ORDERS
  // ONE GATE FOR EVERY PAYLOAD, read off the table: the carrier, the store,
  // the target. `why` is always the General's one line.
  function gate(payloadKey, opts) {
    opts = opts || {};
    const T = A(), pl = T && T.payloads[payloadKey];
    const us = opts.nation || nation();
    if (!us) return { ok: false, why: "You do not hold the country." };
    if (!pl) return { ok: false, why: "We can't do that." };
    if (carriersOwned(us, payloadKey) <= 0) return { ok: false, why: line("noCarrier", payloadKey) };
    if (pl.store && count(us, pl.store) <= 0) return { ok: false, why: line("noStore", payloadKey) };
    let carrier = null, carrierLoading = false;
    if (pl.flight === "jets") {
      if (!CBZ.cityStrikeFlight) return { ok: false, why: line("noCarrier", payloadKey) };
      if (!availableJets(us)) return { ok: false, why: "Our jets are already in the air, sir." };
    } else {
      carrier = freeCarrier(us, payloadKey, opts.load !== false);
      if (!carrier) {
        if (opts.load !== false) ensureCarrierAssets(us, payloadKey);
        if (carrierStillLoading(us, payloadKey)) carrierLoading = true;
        else return { ok: false, why: line("busy") };
      }
    }
    let tgt = null;
    if (payloadKey === "bunker") {
      if (opts.preview) return bunkerChoices(us).length ? { ok:true } : { ok:false, why:line("noBunker") };
      const b = bunkerTarget(Object.assign({}, opts, { nation: us }));
      if (!b) return { ok: false, why: line("noBunker") };
      // the cell's dug-out is on our own soil but it is not our country we are bombing
      tgt = { x: b.interior.cx, z: b.interior.cz, label: b.name, nation: b.owner === "cell" ? null : b.owner, bunker: b };
    } else {
      tgt = opts.target || target({ nation: us });
      if (!tgt) return { ok: false, why: line("noTarget") };
    }
    return { ok: true, us: us, pl: pl, carrier: carrier, carrierLoading: carrierLoading, tgt: tgt };
  }
  function hasMeans(payloadKey, id) {
    id = id || nation();
    const T = A(), pl = T && T.payloads[payloadKey];
    if (!id || !pl) return false;
    if (pl.store && count(id, pl.store) <= 0) return false;
    if (pl.flight === "jets") return count(id, "jet") > 0;
    if (carriersOwned(id, payloadKey) <= 0) return false;
    // Do NOT trigger 11 MB of remote fleet geometry just to check whether a UI
    // verb should be shown: check parked carriers passively, and admit when the
    // nation's owned bombers haven't streamed in yet.
    return !!freeCarrier(id, payloadKey, false) || carrierStillLoading(id, payloadKey);
  }
  // what a nation that cannot fly a payload is missing, in one line (or "")
  function missingLine(payloadKey, id) {
    id = id || nation();
    const T = A(), pl = T && T.payloads[payloadKey];
    if (!id || !pl) return "";
    const hasStore = !pl.store || count(id, pl.store) > 0;
    const hasCarrier = carriersOwned(id, payloadKey) > 0;
    if (hasStore && !hasCarrier) return payloadKey === "nuke" ? "We have warheads and nothing to carry them, sir." : line("noCarrier", payloadKey);
    if (!hasStore && hasCarrier && payloadKey === "nuke") return "The bombers are ready. We have no warheads, sir.";
    return "";
  }

  function politicalImpact(us, country) {
    if (!country || us !== nation()) return;
    if (country === us) polAct("strike-own", { by:"self" }, function () { shock(us, -12); scandal(15); });
    else polAct("strike", { target:country, by:"army" });
  }

  // Both flights and parked bombers report only the first actual impact.
  function airstrikeImpact(x, z, us, tgt, sortie, byPlayer, jets, bombs) {
    const at = { x, z, nation:nationAt(x,z), label:placeName(x,z) };
    let hit = null;
    if (at.nation && at.nation !== us && PW()?.strikeOn) { try { hit = PW().strikeOn(at.nation, us, 1); } catch (e) {} }
    if (byPlayer) politicalImpact(us, at.nation);
    emit("airstrike", payload(at, us, {
      sortie, intended:tgt.nation, byPlayer, commander:tgt.commander, jets, bombs, killed:hit ? hit.soldiers : 0,
      text:nameOf(us) + " airstrike hits " + (at.label || nameOf(at.nation) || "the target"),
    }));
  }
  let bulletinId = 0;
  function launchBomberSortie(us, payloadKey, pl, tgt, carrier, n, storeDef, byPlayer, m, alreadyDebited) {
    const sortie = "sortie:" + (++bulletinId);
    let released = false, hit = false;
    const r = CBZ.strategicSortie ? CBZ.strategicSortie({
      x: tgt.x, z: tgt.z, kind: pl.kind, count: n, bomber: carrier.rec, label: tgt.label,
      by: null, byPlayer: false, stateAct: true,
      sortie, onRelease: function (bomb) {
        if (!bomb) return;
        released = true;
        if (pl.kind === "bomb") bomb.onGround = (x,z) => {
          exposedCheck(x, z, "bomb", us);
          if (hit) return;
          hit = true;
          airstrikeImpact(x, z, us, tgt, sortie, byPlayer, 1, n);
        };
      },
      // One political consequence per mission, after the delayed detonation.
      bunkerOrder: pl.kind === "buster" ? { attacker:us, landed(x, z) {
        if (hit) return;
        hit = true;
        const country = nationAt(x, z);
        if (byPlayer) politicalImpact(us, country);
        emit("bunker-impact", payload({ x, z, nation:country, label:placeName(x,z) }, us, { sortie, byPlayer, commander:tgt.commander }));
      } } : null,
      onEnd: function (o) {
        if (!released) {
          const pending = PEND.findIndex(p => p.sortie === sortie);
          if (pending >= 0) PEND.splice(pending, 1);
          emit(o.crashed ? "sortie-lost" : "sortie-cancelled", { sortie, attacker:us, byPlayer, kind:pl.kind });
        }
        if (!o.crashed) return;
        // a bomber that went down is gone from the fleet
        const def = A().aircraft[carrier.type];
        if (def && m && m[def.field] > 0) m[def.field]--;
      },
    }) : null;
    if (!r || !r.ok) return { ok: false, why: (r && r.why) || line("noCarrier", payloadKey) };
    if (storeDef && m && !alreadyDebited) m[storeDef.field] = Math.max(0, (m[storeDef.field] | 0) - n);
    const carrierName = A().aircraft[carrier.type].name;
    if (pl.kind === "nuke") {
      PEND.push({ sortie, x: tgt.x, z: tgt.z, attacker: us, target: tgt.nation, label: tgt.label, byPlayer: byPlayer, t: CLOCK });
      emit("nuke-launched", payload(tgt, us, { sortie, byPlayer: byPlayer, carrier: carrierName, text: nameOf(us) + " launches a nuclear weapon at " + (tgt.label || "a target") }));
      return { ok: true, line: "The " + (carrier.type === "b2" ? "B-2" : "B-52") + " is rolling." };
    }
    if (pl.kind === "bomb") {
      emit("airstrike-ordered", payload(tgt, us, { sortie, byPlayer, carrier:carrierName, jets:1, bombs:n,
        text:nameOf(us) + " sends a bomber to " + (tgt.label || "the target") }));
      return { ok:true, line:"The " + carrierName + " is rolling." };
    }
    emit("bunker-strike-ordered", payload(tgt, us, { sortie, byPlayer, carrier: carrierName, mops: n, text: nameOf(us) + " sends a B-2 against " + (tgt.label || "a bunker") }));
    return { ok: true, line: "The B-2 is rolling. " + (n > 1 ? "Two" : "One") + " in the same hole." };
  }
  let _qCheckT = 0;
  function tickLaunchQueue(dt) {
    if (!LAUNCH_Q.length) return;
    _qCheckT -= (dt || 0);
    if (_qCheckT > 0) return;
    _qCheckT = 0.2;
    for (let i = LAUNCH_Q.length - 1; i >= 0; i--) {
      const q = LAUNCH_Q[i];
      ensureCarrierAssets(q.us, q.payloadKey);
      const carrier = freeCarrier(q.us, q.payloadKey, true);
      if (carrier) {
        LAUNCH_Q.splice(i, 1);
        const r = launchBomberSortie(q.us, q.payloadKey, q.pl, q.tgt, carrier, q.n, q.storeDef, q.byPlayer, q.m, true);
        if (!r.ok && q.storeDef && q.m) q.m[q.storeDef.field] = (q.m[q.storeDef.field] | 0) + q.n;
        continue;
      }
      if (CLOCK - q.t > 20) {
        LAUNCH_Q.splice(i, 1);
        if (q.storeDef && q.m) q.m[q.storeDef.field] = (q.m[q.storeDef.field] | 0) + q.n;
        if (CBZ.city && CBZ.city.note) {
          try { CBZ.city.note("Launch aborted — bomber could not clear the apron.", 3.0, { from: "Strategic Command", app: "messages" }); } catch (e) {}
        }
      }
    }
  }

  function order(payloadKey, opts) {
    opts = opts || {};
    if (opts.preview || (opts.general && (nation() || CBZ.armyStrikeCountry?.(payloadKey) !== opts.nation || !opts.target))) {
      return { ok:false, why:"Command changed." };
    }
    const gt = gate(payloadKey, opts);
    if (!gt.ok) return gt;
    const us = gt.us, pl = gt.pl;
    const tgt = opts.general ? { ...gt.tgt, commander:"General" } : gt.tgt;
    const byPlayer = us === nation() || !!opts.general;
    const foe = tgt.nation && tgt.nation !== us ? tgt.nation : null;
    const m = milOf(us);
    let res = null;
    if (pl.flight === "jets") {
      const jets = Math.min(pl.aircraft, availableJets(us));
      const st = stationOf(us);
      const sortie = "sortie:" + (++bulletinId);
      const f = CBZ.cityStrikeFlight({
        x: tgt.x, z: tgt.z, jets: jets, bombs: pl.each, kind: pl.kind,
        from: st ? { x: st.x, z: st.z } : null, by: null, byPlayer: false, stateAct: true,
        side: byPlayer ? "ours" : "enemy", label: tgt.label, data: { warroom: us },
        onImpact: function (im, fl, n) {
          exposedCheck(im.x, im.z, "bomb", us);
          if (n === 1) airstrikeImpact(im.x, im.z, us, tgt, sortie, byPlayer, jets, jets * pl.each);
        },
        onDone: function (flight) {
          if (!flight.hits) emit("sortie-cancelled", { sortie, attacker:us, byPlayer });
        },
      });
      if (!f) return { ok: false, why: "Nothing can get airborne right now, sir." };
      res = { line: (jets > 1 ? "Two jets" : "One jet") + " wheels up for " + (tgt.label || "the mark") + "." };
      emit("airstrike-ordered", payload(tgt, us, { sortie, byPlayer: byPlayer, jets: jets, bombs: jets * pl.each, text: nameOf(us) + " orders an airstrike on " + (tgt.label || "a target") }));
    } else {
      const storeDef = pl.store ? (A().stores[pl.store]) : null;
      const n = storeDef ? Math.max(1, Math.min(pl.each, m[storeDef.field] | 0)) : pl.each;
      if (gt.carrier) {
        const launched = launchBomberSortie(us, payloadKey, pl, tgt, gt.carrier, n, storeDef, byPlayer, m, false);
        if (!launched.ok) return launched;
        res = { line: launched.line };
      } else {
        // Airframe mesh is streaming in asynchronously from Fort Brandt / the
        // air station: reserve the store now and scramble the moment it lands.
        if (storeDef && m) m[storeDef.field] = Math.max(0, (m[storeDef.field] | 0) - n);
        ensureCarrierAssets(us, payloadKey);
        LAUNCH_Q.push({ us: us, payloadKey: payloadKey, pl: pl, tgt: tgt, n: n, storeDef: storeDef, byPlayer: byPlayer, m: m, carriers: pl.carriers.slice(), t: CLOCK });
        res = { line: "Aircrew scrambling — " + pl.name + " authorized for " + (tgt.label || "the mark") + "." };
      }
    }
    // striking a foreign country you are not at war with IS going to war; and
    // its leader goes underground the moment the order is given
    if (foe) { goToWar(us, foe); alert(foe, 3); }
    if (tgt.bunker && tgt.bunker.owner) alert(tgt.bunker.owner, 3);
    return { ok: true, why: "", line: res.line };
  }

  // ---------------------------------------------------------------- WAR
  function warFoe(us) {
    const wp = waypoint();
    if (wp) { const n = nationAt(wp.x, wp.z); if (n && n !== us) return n; }
    const h = mostHostile(us);
    return h ? h.id : null;
  }
  function canWar(opts) {
    const us = nation(), pw = PW();
    if (!us) return { ok: false, why: "You do not hold the country." };
    if (!pw || !pw.declareWar) return { ok: false, why: "The army is not answering." };
    const cur = enemyOf(us);
    if (cur) return { ok: false, why: "We are already at war with " + nameOf(cur) + "." };
    // opts.foe: a named country (the phone's post / call names who)
    const want = opts && opts.foe && opts.foe !== us && polGet(opts.foe) ? opts.foe : null;
    const foe = want || warFoe(us);
    if (!foe) return { ok: false, why: "There is nobody to fight." };
    if (enemyOf(foe)) return { ok: false, why: nameOf(foe) + " is tied up in another war." };
    const rec = polGet(us);
    if (rec && rec.govType === "anarchism") return { ok: false, why: "There is no army left to send." };
    return { ok: true, foe: foe, name: nameOf(foe) };
  }
  function war(opts) {
    const gt = canWar(opts);
    if (!gt.ok) return gt;
    const us = nation();
    // CONGRESS AUTHORISES IT (city/politics.js gate): a republic's war needs the votes
    const Po = CBZ.politics;
    if (Po && Po.gate) { const v = Po.gate("war"); if (!v.ok) return v; }
    // the rally polwar/relations shock on their own is the act's to price
    const went = Po && Po.during && Po.owns && Po.owns(us) ? Po.during(function () { return goToWar(us, gt.foe); }) : goToWar(us, gt.foe);
    if (!went) return { ok: false, why: "The order did not go through." };
    polAct("war", { target: gt.foe, by: "self" }, function () { shock(us, 3); });   // the flag goes up
    return { ok: true, why: "", line: "Then it's war with " + gt.name + "." };
  }
  function canPeace() {
    const us = nation();
    if (!us) return { ok: false, why: "You do not hold the country." };
    const foe = enemyOf(us);
    if (!foe) return { ok: false, why: "We are not at war." };
    return { ok: true, foe: foe };
  }
  function peace() {
    const gt = canPeace();
    if (!gt.ok) return gt;
    const us = nation();
    const r = PW().makePeace ? PW().makePeace(us) : null;
    if (!r) return { ok: false, why: "They will not take the call." };
    RAID.t = null;
    polAct("peace", { target: gt.foe, by: "self" });
    return { ok: true, why: "", line: r.loser === us ? "They'll take the terms. It will cost us." : nameOf(gt.foe) + " has signed. It's over." };
  }

  // ================================================================ BUYING
  function buyDef(key) { const T = A(); return T ? (T.aircraft[key] || T.stores[key] || null) : null; }
  function canBuy(key, id) {
    id = id || nation();
    const def = buyDef(key), rec = polGet(id);
    if (!id || !rec) return { ok: false, why: "You do not hold the country." };
    if (!def) return { ok: false, why: "We can't buy that." };
    if ((rec.treasury || 0) < def.price) return { ok: false, why: line("broke") + " " + money(def.price) + "." };
    return { ok: true, def: def, rec: rec };
  }
  function buy(key, id) {
    id = id || nation();
    const gt = canBuy(key, id);
    if (!gt.ok) return gt;
    const def = gt.def, rec = gt.rec, S = W();
    // a country that has never had the bomb and has none on order is GOING nuclear
    const first = key === "warhead" && count(id, "warhead") <= 0 && !S.deliveries.some(function (d) { return d.nation === id && d.key === "warhead"; });
    rec.treasury = (rec.treasury || 0) - def.price;
    const due = day() + def.days;
    S.deliveries.push({ nation: id, key: key, due: due });
    const nm = nameOf(id);
    if (key === "warhead") {
      // THE BIG MOVE. Every other nation sours; a country going nuclear for
      // the first time is sanctioned on top.
      if (CBZ.relations && CBZ.relations.event && CBZ.polity) {
        const l = CBZ.polity.list("country") || [];
        for (let i = 0; i < l.length; i++) if (l[i].id !== id) CBZ.relations.event(l[i].id, id, "insult", def.relations + (first ? def.firstRelations : 0));
      }
      if (first) {
        S.sanctions[id] = { until: day() + def.sanctionDays, perDay: def.sanctionPerDay };
        emit("sanctions", { nation: id, nationName: nm, until: S.sanctions[id].until, day: day(), text: "The world sanctions " + nm + " over its bomb" });
      }
      emit("warhead-bought", { nation: id, nationName: nm, first: first, price: def.price, due: due, day: day(),
        text: first ? nm + " goes nuclear" : nm + " buys another nuclear warhead" });
      return { ok: true, line: first ? "It begins. " + inHours(def.days) + ", and the world will know, sir." : "Another warhead. " + inHours(def.days) + ", sir." };
    }
    const isAir = !!(A().aircraft[key]);
    emit(isAir ? "aircraft-bought" : key + "-bought", { nation: id, nationName: nm, item: def.name, key: key, price: def.price, due: due, day: day(),
      text: nm + " buys a " + def.name });
    return { ok: true, line: "The " + def.name + " will be here in " + inHours(def.days).toLowerCase() + ", sir." };
  }
  function tickDeliveries() {
    const S = W(), d = day();
    for (let i = S.deliveries.length - 1; i >= 0; i--) {
      const o = S.deliveries[i];
      if (d < o.due) continue;
      S.deliveries.splice(i, 1);
      const def = buyDef(o.key), m = milOf(o.nation);
      if (!def || !m) continue;
      m[def.field] = (m[def.field] | 0) + 1;
      if (A().aircraft[o.key]) {
        syncFleet(o.nation);
        const st = stationOf(o.nation);
        emit("aircraft-delivered", { nation: o.nation, nationName: nameOf(o.nation), item: def.name, key: o.key, day: d,
          x: st ? st.x : null, z: st ? st.z : null, text: nameOf(o.nation) + " takes delivery of a " + def.name });
      }
    }
  }
  function tickSanctions() {
    const S = W(), d = day();
    for (const id in S.sanctions) {
      const s = S.sanctions[id];
      if (d > s.until) { delete S.sanctions[id]; continue; }
      if (s.lastDay === d) continue;
      s.lastDay = d;
      const rec = polGet(id);
      if (rec) rec.treasury = Math.max(0, (rec.treasury || 0) - Math.round((rec.treasury || 0) * s.perDay));
    }
  }

  // ================================================================ BUNKERS
  /* A FAR BUNKER IS BUILT WHEN IT IS NEEDED (phone). The five runtime
     bunkers (four heads of state, the cell's dug-out) were built on the first
     war-room tick after the load, ~90 meshes and ~1.4 MB of geometry each,
     kilometres from the player. On a phone a bunker past BUNKER_NEAR_M of
     the player and the eye waits in PENDING as its spec; it is built when
     the player comes within range (ensureBunkers, every 5 s), or at once
     when the logic asks for it (liveBunker, bunkerOf, a strike's target),
     so every order, sortie and shelter run finds the same bunker it always
     did. ?cfg_PHONE_BUNKER_LAZY=0 builds them all at once again. */
  const PENDING = Object.create(null);
  const BUNKER_NEAR_M = 700;
  function bunkerFar(spec) {
    if (!CBZ.isMobileDevice || CBZ.CONFIG.PHONE_BUNKER_LAZY === false) return false;
    const P = CBZ.player, cam = CBZ.camera;
    const r2 = BUNKER_NEAR_M * BUNKER_NEAR_M;
    if (P && P.pos) { const dx = spec.cx - P.pos.x, dz = spec.cz - P.pos.z; if (dx * dx + dz * dz < r2) return false; }
    if (cam) { const dx = spec.cx - cam.position.x, dz = spec.cz - cam.position.z; if (dx * dx + dz * dz < r2) return false; }
    return !!(P && P.pos);
  }
  function buildPending(pred) {
    for (const id in PENDING) { const sp = PENDING[id]; if (!pred || pred(sp)) materialize(sp, true); }
  }
  function liveBunker(id) {
    const L = CBZ.strategicBunkers || [];
    for (let i = 0; i < L.length; i++) if (L[i].id === id) return L[i];
    if (PENDING[id]) return materialize(PENDING[id], true);
    return null;
  }
  // the bunker a leader would run to (intact first)
  function bunkerOf(owner) {
    buildPending(function (sp) { return sp.owner === owner; });
    const L = CBZ.strategicBunkers || [];
    let any = null;
    for (let i = 0; i < L.length; i++) {
      const b = L[i];
      if (b.owner !== owner) continue;
      if (!b.breached) return b;
      any = any || b;
    }
    return any;
  }
  function known(b, us) {
    if (!b || !b.owner) return false;
    if (b.hidden && b.hidden(us || nation())) return false;     // nobody has seen where it is (frontier/recon.js)
    if (b.owner !== "cell") return true;                   // a head of state's bunker is no secret
    const st = CBZ.presidency && CBZ.presidency.status ? CBZ.presidency.status() : null;
    return !!(st && st.threat && st.threat.intel);
  }
  // Read the unloaded site records too. Opening a menu on a phone should
  // never construct remote 3-D interiors just to list possible destinations.
  function bunkerChoices(us = nation()) {
    if (!us) return [];
    const choices = [];
    function add(b) {
      if (!b?.owner || b.breached || b.owner === us || !known(b, us)) return;
      const pt = b.interior || b;
      if (!Number.isFinite(pt.cx) || !Number.isFinite(pt.cz)) return;
      choices.push({ id:b.id, owner:b.owner, x:pt.cx, z:pt.cz, label:b.name || nameOf(b.owner) + " bunker" });
    }
    for (const b of CBZ.strategicBunkers || []) add(b);
    for (const id in PENDING) add(PENDING[id]);
    return choices;
  }
  // Scripted orders without a chosen site retain their original fallback.
  // which bunker a "Strike bunker" order is about: the known one nearest the
  // map mark, else the enemy leader's, else the cell's once intel has it
  function bunkerTarget(opts) {
    opts = opts || {};
    const us = opts.nation || nation();
    if (opts.target?.bunkerId != null || opts.target?.src === "pick") {
      const t = opts.target;
      const b = liveBunker(t.bunkerId);
      return b && !b.breached && b.owner === t.bunkerOwner && b.owner !== us && known(b, us) &&
        b.interior?.cx === t.x && b.interior.cz === t.z ? b : null;
    }
    buildPending(null);
    const L = CBZ.strategicBunkers || [];
    const ok = function (b) { return b && !b.breached && b.owner && b.owner !== us && known(b, us); };
    const wp = waypoint();
    if (wp) {
      let best = null, bd = 400;
      for (let i = 0; i < L.length; i++) {
        if (!ok(L[i])) continue;
        const d = Math.hypot(L[i].interior.cx - wp.x, L[i].interior.cz - wp.z);
        if (d < bd) { bd = d; best = L[i]; }
      }
      if (best) return best;
    }
    const foe = enemyOf(us);
    if (foe) { const b = bunkerOf(foe); if (ok(b)) return b; }
    const c = bunkerOf("cell");
    return ok(c) ? c : null;
  }
  function bunkerSiteFor(owner, kind) {
    const T = A(), B = T.bunkers[kind];
    if (owner === "cell") {
      const home = residence("cell");
      const R = CBZ.presidency && CBZ.presidency.cellRegion ? CBZ.presidency.cellRegion() : null;
      if (!home) return null;
      const inside = R ? function (x, z) { return x > R.minX && x < R.maxX && z > R.minZ && z < R.maxZ; } : function () { return true; };
      const s = findSite(home, B.w, B.d, owner, { inside: inside, r0: 50, r1: 420 });
      return s.pier ? null : s;                              // a cell digs in the sand, never off a pier
    }
    const home = residence(owner);
    if (!home) return null;
    const cap = capitalPoint(owner);
    return findSite(home, B.w, B.d, owner, { rect: cap && cap.rect, r0: 70, r1: 300 });
  }
  // S.bunkers is keyed by the OWNER's slot ("lead_kesh", "cell_dugout"); the
  // spec's `id` carries a generation, because a rebuilt bunker is a new
  // building next to the crater of the old one.
  function baseKey(owner) { return owner === "cell" ? "cell_dugout" : "lead_" + owner; }
  function bunkerSpec(owner, kind, gen) {
    const T = A(), B = T.bunkers[kind], S = W(), key = baseKey(owner);
    if (S.bunkers[key]) return S.bunkers[key];
    const site = bunkerSiteFor(owner, kind);
    if (!site) return null;
    gen = gen | 0;
    S.bunkers[key] = { id: gen ? key + "_g" + gen : key, gen: gen, owner: owner, kind: kind, cx: site.x, cz: site.z, w: B.w, d: B.d, roofCE: B.roofCE, pier: !!site.pier, breached: false, builtDay: day() };
    return S.bunkers[key];
  }
  function specById(id) {
    const S = W();
    for (const k in S.bunkers) if (S.bunkers[k].id === id) return S.bunkers[k];
    return null;
  }
  const BUILT = Object.create(null);         // spec id -> the meshes under it (pier)
  function materialize(spec, now) {
    if (!now && !PENDING[spec.id] && bunkerFar(spec)) { PENDING[spec.id] = spec; return null; }
    if (!now && PENDING[spec.id] && bunkerFar(spec)) return null;
    delete PENDING[spec.id];
    let rec = liveBunker(spec.id);
    if (rec) return rec;
    if (!CBZ.strategicBuildBunker || !THREE) return null;
    const ar = CBZ.city && CBZ.city.arena, root = (ar && ar.root) || CBZ.scene;
    let top = 0;
    if (spec.pier && root && !BUILT[spec.id]) { BUILT[spec.id] = []; top = groundFor(root, { x: spec.cx, z: spec.cz, pier: true }, spec.w + 6, spec.d + 10, BUILT[spec.id]); }
    else if (spec.pier) top = 0.1;
    const desert = spec.owner === "cell";
    rec = CBZ.strategicBuildBunker({
      id: spec.id, name: spec.owner === "cell" ? "the Sons of the Dune bunker" : "the " + ((capitalPoint(spec.owner) || {}).name || nameOf(spec.owner)) + " bunker",
      cx: spec.cx, cz: spec.cz, w: spec.w, d: spec.d, tier: spec.kind, roofCE: spec.roofCE, owner: spec.owner,
      floorY: top, grade0: top, theme: desert ? "desert" : null,
      grade: desert && CBZ.desertTerrainHeightAt ? CBZ.desertTerrainHeightAt : null,
    });
    // a crater stays a crater across a reload (restore: no news, no deaths)
    if (rec && spec.breached && CBZ.strategicBunkerBreach) { try { CBZ.strategicBunkerBreach(rec, { penCE: Infinity, restore: true }); } catch (e) {} }
    if (rec) rec.wornCE = spec.wornCE || 0;
    return rec;
  }
  // the regions a slice actually built (core/slice.js): only bunkers and
  // stations for places that exist in this world get built
  function placeBuilt(owner) {
    if (owner === "cell") return !!(CBZ.presidency && CBZ.presidency.cellHome && CBZ.presidency.cellHome());
    if (owner === "republic") return true;
    const cap = capitalPoint(owner);
    if (!cap) return false;
    const A2 = CBZ.city && CBZ.city.arena, regs = (A2 && A2.regions) || [];
    if (!regs.length) return true;                          // headless: no region ledger to ask
    for (let i = 0; i < regs.length; i++) if (regs[i] && regs[i].name === cap.name) return true;
    return false;
  }
  function ensureBunkers() {
    const T = A(); if (!T || !CBZ.polity) return;
    const S = W();
    // the republic's head of state goes to the Fort Brandt Deep Shelter
    const brandt = liveBunker("brandt");
    if (brandt && !brandt.owner) { brandt.owner = "republic"; brandt.roofCE = Math.max(brandt.roofCE || 0, T.bunkers.leader.roofCE); }
    const l = CBZ.polity.list("country") || [];
    for (let i = 0; i < l.length; i++) {
      const id = l[i].id;
      if (id === "republic" || !placeBuilt(id) || !T.start[id]) continue;   // rebel fragments dig their own later
      const spec = bunkerSpec(id, "leader");
      if (spec) materialize(spec);
    }
    if (placeBuilt("cell")) { const spec = bunkerSpec("cell", "terror"); if (spec) materialize(spec); }
    // every saved bunker exists again after a city rebuild
    for (const k in S.bunkers) materialize(S.bunkers[k]);
  }
  function canBuildBunker(id) {
    id = id || nation();
    const T = A(), rec = polGet(id);
    if (!id || !rec) return { ok: false, why: "You do not hold the country." };
    const S = W();
    if (S.building.some(function (b) { return b.owner === id; })) return { ok: false, why: "The engineers are already digging, sir." };
    const mine = S.bunkers[baseKey(id)];
    const FU = CBZ.frontier && CBZ.frontier.under, FI = FU ? CBZ.frontier.realm.index(id) : -1;      // (out there it is dug by order of the desk: frontier/under.js)
    if (mine && !mine.breached || FI >= 0 && FU.of(FI)) return { ok: false, why: "You have a bunker, sir." };
    if ((rec.treasury || 0) < T.bunkers.build.price) return { ok: false, why: line("broke") + " " + money(T.bunkers.build.price) + "." };
    return { ok: true, rec: rec };
  }
  function buildBunker(id) {
    id = id || nation();
    const gt = canBuildBunker(id);
    if (!gt.ok) return gt;
    const T = A();
    gt.rec.treasury -= T.bunkers.build.price;
    W().building.push({ owner: id, due: day() + T.bunkers.build.days });
    return { ok: true, line: "The engineers start now. " + inHours(T.bunkers.build.days) + ", sir." };
  }
  function tickBuilding() {
    const S = W(), d = day(), T = A();
    for (let i = S.building.length - 1; i >= 0; i--) {
      const o = S.building[i];
      if (d < o.due) continue;
      S.building.splice(i, 1);
      const kind = o.owner === "cell" ? "terror" : "leader";
      const key = baseKey(o.owner), old = S.bunkers[key];
      if (old && !old.breached) continue;                    // it already stands
      // a breached predecessor stays a crater in the world; the new bunker is
      // the next generation, on its own ground beside it
      delete S.bunkers[key];
      const spec = bunkerSpec(o.owner, kind, old ? (old.gen | 0) + 1 : 0);
      if (!spec) continue;
      if (!materialize(spec) && !PENDING[spec.id]) continue;     // (a far one stands as its spec until someone comes)
      emit("bunker-built", { owner: o.owner, nation: o.owner === "cell" ? null : o.owner, nationName: nameOf(o.owner), x: Math.round(spec.cx), z: Math.round(spec.cz), day: d,
        text: o.owner === "cell" ? "The Sons of the Dune dig a new bunker" : nameOf(o.owner) + " builds a bunker for its leader" });
    }
    // AN AI LEADER REBUILDS what he can afford; the cell digs again for free
    const days = T.bunkers.aiRebuildDays;
    for (const k in S.bunkers) {
      const sp = S.bunkers[k];
      if (!sp.breached || d - (sp.breachDay || d) < days) continue;
      if (sp.owner === nation() || S.building.some(function (b) { return b.owner === sp.owner; })) continue;
      const rec = sp.owner === "cell" ? null : polGet(sp.owner);
      if (rec && (rec.treasury || 0) < T.bunkers.build.price) continue;
      if (rec) rec.treasury -= T.bunkers.build.price;
      S.building.push({ owner: sp.owner, due: d + T.bunkers.build.days });
    }
  }

  // ================================================================ LEADERS
  // A leader is in his bunker while his country is at war or under an alert
  // (a strike ordered on it). The cell's emir never comes out.
  function sheltered(owner) {
    const b = bunkerOf(owner);
    if (!b || b.breached) return false;
    if (owner === "cell") return true;
    return !!enemyOf(owner) || (W().alerts[owner] | 0) >= day();
  }
  function leaderOf(owner) {
    if (owner === "cell") {
      const L = CBZ.presidency && CBZ.presidency.cellLeader ? CBZ.presidency.cellLeader() : null;
      return L ? { sid: L.sid, name: realName(L.name, L.sid), title: "Emir" } : null;
    }
    const rec = polGet(owner);
    const sid = rec && rec.office ? rec.office.holder : null;
    const PS = (CBZ.officials && CBZ.officials.PLAYER_SID) || "player";
    if (!sid || sid === PS) return null;                      // the player's body answers for itself
    let name = null, title = "President";
    if (CBZ.officials && CBZ.officials.identityOf) { try { const i = CBZ.officials.identityOf(sid); name = i && i.name; } catch (e) {} }
    if (CBZ.officials && CBZ.officials.titleFor) { try { title = CBZ.officials.titleFor(rec) || title; } catch (e) {} }
    return { sid: sid, name: realName(name, sid), title: title };
  }
  // A NAME IS A NAME, NEVER A KEY. The ledger answers "Someone" for a sid it
  // cannot read, and a raw sid ("veridia_pres") must never reach a headline:
  // either a person's name or nothing (the text then says the office).
  function realName(name, sid) {
    if (!name || typeof name !== "string") return null;
    const n = name.trim();
    if (!n || n === sid || /^someone$/i.test(n) || /^[a-z0-9]+(_[a-z0-9]+)+$/i.test(n) || !/\s/.test(n) && /\d/.test(n)) return null;
    return n;
  }
  // "Republic of Veridia" -> "Veridia" for a headline
  function shortName(id) {
    const n = nameOf(id) || "";
    return n.replace(/^(the\s+)?(republic|kingdom|federation|state|union|empire)\s+of\s+/i, "").replace(/\s+(federation|republic|kingdom)$/i, "") || n;
  }
  function leaderHeadline(owner, L, cause) {
    const how = cause === "bunker-buster" ? "bunker strike" : cause === "nuke" ? "nuclear strike" : "airstrike";
    if (owner === "cell") return (L.name ? "Terror leader " + L.name : "The terror cell's leader") + " killed in " + how;
    const who = L.name ? L.title + " " + L.name + " of " + shortName(owner) : shortName(owner) + "'s " + String(L.title || "leader").toLowerCase();
    return who + " killed in " + how;
  }
  function killLeader(owner, cause, at, by) {
    const L = leaderOf(owner);
    if (!L) return false;
    if (owner === "cell") {
      if (CBZ.presidency && CBZ.presidency.cellKill) { try { CBZ.presidency.cellKill(L.sid, cause); } catch (e) {} }
    } else {
      // a body in reach dies on the kill bus (officials' wrap runs the
      // succession); a leader 2 km away in a bunker dies on the ledger
      const cur = CBZ.presidency && CBZ.presidency.current ? CBZ.presidency.current() : null;
      const ped = cur && cur.kind === "npc" && cur.sid === L.sid ? cur.ped : null;
      if (ped && !ped.dead && CBZ.cityKillPed) { try { CBZ.cityKillPed(ped, { byPlayer: false, explosive: true }, cause); } catch (e) {} }
      else if (CBZ.officials && CBZ.officials.killOfficial) { try { CBZ.officials.killOfficial(L.sid, { stateAct: true, cause, name: L.name || undefined }); } catch (e) {} }
    }
    if (by && owner !== "cell" && PW() && PW().strikeOn) { try { PW().strikeOn(owner, by, 3); } catch (e) {} }
    const where = owner === "cell" ? "the Sons of the Dune" : nameOf(owner);
    emit("leader-killed", {
      owner: owner, nation: owner === "cell" ? null : owner, nationName: owner === "cell" ? null : nameOf(owner),
      leader: L.name, title: L.title, cause: cause, attacker: by || null, attackerName: nameOf(by), day: day(),
      x: at ? Math.round(at.x) : null, z: at ? Math.round(at.z) : null,
      text: leaderHeadline(owner, L, cause),
      where: where,
    });
    return true;
  }
  // a bomb or a nuke out in the open: a leader who did NOT go underground dies
  // to it if it lands close enough to where he lives
  function exposedCheck(x, z, kind, by) {
    const T = A(); if (!T || !CBZ.polity) return;
    const R = T.leaderExposedR[kind] || 0;
    const owners = (CBZ.polity.list("country") || []).map(function (c) { return c.id; }).concat(["cell"]);
    for (let i = 0; i < owners.length; i++) {
      const o = owners[i];
      if (o === by) continue;
      const home = residence(o);
      if (!home) continue;
      const d = Math.hypot(home.x - x, home.z - z);
      if (sheltered(o)) {
        // UNDERGROUND: only a nuke on top of the bunker reaches him
        if (kind !== "nuke") continue;
        const b = bunkerOf(o);
        const direct = b ? (T.bunkers[b.tier] || T.bunkers.leader).directR : 0;
        // the breach tap kills the man inside (once), and reports it
        if (b && Math.hypot(b.interior.cx - x, b.interior.cz - z) < direct && CBZ.strategicBunkerBreach) {
          try { CBZ.strategicBunkerBreach(b, { penCE: Infinity, report: true, attacker: by }); } catch (e) {}
        }
        continue;
      }
      if (d < R) killLeader(o, kind === "nuke" ? "nuke" : "airstrike", { x: x, z: z }, by);
    }
  }
  // EVERY breach of an owned bunker is news, and kills whoever is inside
  function installBreachTap() {
    const fn = CBZ.strategicBunkerBreach;
    if (typeof fn !== "function" || fn._warroomTap) return;
    const w = function (b, opts) {
      const was = !!(b && b.breached);
      const inside = b && b.owner ? sheltered(b.owner) : false;
      const v = fn.apply(this, arguments);
      if (!b || !b.owner || was || (opts && opts.restore)) return v;
      const sp = specById(b.id);
      if (sp) sp.wornCE = b.wornCE || 0;
      const by = opts?.attacker || null;
      const finite = opts && isFinite(opts.penCE);
      if (v && v.verdict === "breach") {
        if (sp) { sp.breached = true; sp.breachDay = day(); }
        if (finite || (opts && opts.report)) {
          emit("bunker-strike", { owner: b.owner, nation: b.owner === "cell" ? null : b.owner, nationName: nameOf(b.owner), verdict: "breach",
            label: b.name, place: b.name, attacker: by, attackerName: nameOf(by), x: Math.round(b.interior.cx), z: Math.round(b.interior.cz), day: day(),
            text: "Bunker busters destroy " + b.name });
        }
        if (inside) killLeader(b.owner, "bunker-buster", { x: b.interior.cx, z: b.interior.cz }, by);
      } else if (finite && v) {
        emit("bunker-strike", { owner: b.owner, nation: b.owner === "cell" ? null : b.owner, nationName: nameOf(b.owner), verdict: v.verdict,
          label: b.name, place: b.name, attacker: by, attackerName: nameOf(by), x: Math.round(b.interior.cx), z: Math.round(b.interior.cz), day: day(),
          text: capFirst(v.verdict === "crack" ? b.name + " cracked but holding" : b.name + " survives a strike") });
      }
      return v;
    };
    w._warroomTap = true;
    CBZ.strategicBunkerBreach = w;
  }
  function bunkerStrike(opts) { return order("bunker", opts || {}); }

  // ================================================================ DETONATIONS
  function onNuke(x, z, sortie) {
    // Follow the physical store, even when another player detonates a
    // weapon beside the aimpoint while the ordered bomber is still taxiing.
    const bi = sortie ? PEND.findIndex(q => q.sortie === sortie) : -1;
    const p = bi >= 0 ? PEND.splice(bi, 1)[0] : null;
    const where = nationAt(x, z);
    const tgt = { x, z, label:placeName(x, z) || nameOf(where), nation:where };
    const attacker = p ? p.attacker : null;
    emit("nuke", payload(tgt, attacker, { sortie: p && p.sortie, intended: p && p.target, byPlayer: !!(p && p.byPlayer), text: tgt.label ? "Nuclear detonation, " + tgt.label : "Nuclear detonation" }));
    exposedCheck(x, z, "nuke", attacker);
    let r = null;
    if (attacker && where && attacker !== where && PW() && PW().nuclearStrike) {
      try { r = PW().nuclearStrike(where, attacker); } catch (e) { r = null; }
    }
    if (attacker && where === attacker && attacker === nation()) polAct("nuke-own", { by: "self" }, function () { shock(attacker, -40); scandal(40); });
    else if (attacker && where && attacker === nation() && p && p.byPlayer) polAct("nuke", { target: where, by: "army" });
    // A COUNTRY WITH ITS OWN WARHEADS AND A BOMBER ANSWERS.
    const us = nation();
    if (r && r.canAnswer && attacker === us && !RET && carriersOwned(where, "nuke") > 0) {
      RET = { foe: where, us: us, at: CLOCK + RETALIATE_S };
      sayNear("They have the bomb. They'll answer.");
    }
  }
  function installDetonateTap() {
    const det = CBZ.detonate;
    if (typeof det !== "function" || det._warroomWrapped) return;
    const w = function (x, y, z, kind) {
      const out = det.apply(this, arguments);
      const opts = arguments[4];
      if (kind === "nuke" && !opts?.noDamage && !opts?._metroReplay) {
        try { onNuke(x, z, opts?.sortie); } catch (e) {}
      }
      return out;
    };
    // Metro promotion installs another detonation listener on its first tick.
    // Preserve both markers or the two installers rewrap each other forever.
    for (const k in det) if (k.endsWith("Wrapped")) w[k] = det[k];
    w._warroomWrapped = true;
    CBZ.detonate = w;
    if (CBZ.impact && CBZ.impact.detonate === det) CBZ.impact.detonate = w;
  }
  installDetonateTap();
  installBreachTap();
  // The presidency is registered now. Listen before the first polling interval.
  CBZ.news?.connect?.();

  function retaliationTarget(us) {
    const l = CBZ.polity && CBZ.polity.list ? (CBZ.polity.list("city") || []) : [];
    const P = CBZ.player;
    const px = P && P.pos ? P.pos.x : 0, pz = P && P.pos ? P.pos.z : 0;
    let best = null, bd = Infinity, far = null, fd = -1;
    for (let i = 0; i < l.length; i++) {
      const c = l[i];
      if (!c || !c.rect) continue;
      const co = CBZ.polity.countryOf ? CBZ.polity.countryOf(c.id) : null;
      if (!co || co.id !== us) continue;
      const d = Math.hypot(c.rect.cx - px, c.rect.cz - pz);
      // near enough to watch, far enough to live: the nearest city past 1.2 km
      if (d >= 1200 && d < bd) { bd = d; best = c; }
      if (d > fd) { fd = d; far = c; }
    }
    const c = best || far;
    return c ? { x: c.rect.cx, z: c.rect.cz, label: c.name, nation: us } : null;
  }
  function tickRetaliation() {
    if (!RET || CLOCK < RET.at) return;
    if (channelBusy()) { RET.at = CLOCK + 5; return; }
    const R = RET; RET = null;
    const tgt = retaliationTarget(R.us);
    if (!tgt) return;
    const r = order("nuke", { nation: R.foe, target: tgt });
    if (r.ok) {
      if (CBZ.sfxAt) { try { CBZ.sfxAt("siren", tgt.x, tgt.z, { volume: 0.5 }); } catch (e) {} }
      sayNear("They've launched. One weapon, for " + tgt.label + ".");
    }
  }

  // ================================================================ ENEMY RAIDS
  function raidPoint(us, P) {
    for (let k = 0; k < 8; k++) {
      const a = h01(RAID.n, k, 911) * Math.PI * 2;
      const d = 190 + 130 * h01(k, RAID.n, 913);
      const x = P.pos.x + Math.sin(a) * d, z = P.pos.z + Math.cos(a) * d;
      if (nationAt(x, z) === us) return { x: x, z: z, label: placeName(x, z) || "the city", nation: us };
    }
    // a small town: somewhere inside the place you are standing in, clear of you
    const home = placeAt(P.pos.x, P.pos.z), r = home && home.rect;
    if (r) {
      for (let k = 0; k < 8; k++) {
        const x = r.cx + (h01(RAID.n, k, 915) * 2 - 1) * r.hx * 0.9;
        const z = r.cz + (h01(k, RAID.n, 917) * 2 - 1) * r.hz * 0.9;
        if (Math.hypot(x - P.pos.x, z - P.pos.z) >= 110) return { x: x, z: z, label: home.name || "the city", nation: us };
      }
    }
    return null;
  }
  // an ordinary man's town: a building of it if there is one that far off, else the ground beside it. What is his is
  // left alone (a house, a shop, a key he has), and so are the beds of the wounded and the town hall
  function plainPoint(us, P) {
    const A = CBZ.city && CBZ.city.arena, his = function (l) { return !!(CBZ.cityOwnsLot && CBZ.cityOwnsLot(l) || CBZ.cityHome && CBZ.cityHome.hasKey && CBZ.cityHome.hasKey(l)); };
    const L = (A && A.lots || []).filter(function (l) { return l && l.building && Math.abs(l.cx - P.pos.x) < PLAIN_R[1] + 200 && Math.abs(l.cz - P.pos.z) < PLAIN_R[1] + 200; }), keep = L.filter(function (l) { return SPARE[l.kind] || his(l); });
    const clear = function (x, z) { return nationAt(x, z) === us && !keep.some(function (l) { return Math.max(Math.abs(l.cx - x) - (l.building.w || l.w || 12) / 2, Math.abs(l.cz - z) - (l.building.d || l.d || 12) / 2) < PLAIN_CLEAR; }); };
    const hit = L.filter(function (l) { const d = Math.hypot(l.cx - P.pos.x, l.cz - P.pos.z); return d > PLAIN_R[0] && d < PLAIN_R[1] && !l.demolished && clear(l.cx, l.cz); });
    if (hit.length) { const l = hit[Math.min(hit.length - 1, Math.floor(h01(RAID.n, hit.length, 917) * hit.length))]; return { x: l.cx, z: l.cz, label: placeName(l.cx, l.cz) || "the city", nation: us }; }
    for (let k = 0; k < 14; k++) { const a = h01(RAID.n, k, 911) * Math.PI * 2, d = PLAIN_R[0] + (PLAIN_R[1] - PLAIN_R[0]) * h01(k, RAID.n, 913), x = P.pos.x + Math.sin(a) * d, z = P.pos.z + Math.cos(a) * d; if (clear(x, z)) return { x: x, z: z, label: placeName(x, z) || "the road", nation: us }; }
    return null;
  }
  function tickRaids() {
    const us = home(), plain = !nation(), first = plain ? PLAIN_FIRST : RAID_FIRST, gap = plain ? PLAIN_GAP : RAID_GAP, WD = CBZ.cityWorldEnsure ? CBZ.cityWorldEnsure() : null;
    if (RAID.world !== WD) { RAID.world = WD; RAID.t = null; }                       // (he has just come in: from the start)
    const foe = enemyOf(us);
    if (!foe) { RAID.t = null; return; }
    if (RAID.foe !== foe) { RAID.foe = foe; RAID.t = null; }
    const P = CBZ.player;
    if (!P || P.dead || !P.pos || nationAt(P.pos.x, P.pos.z) !== us) return;
    if (!availableJets(foe)) return;
    if (RAID.t == null) RAID.t = first[0] + (first[1] - first[0]) * h01(day(), RAID.n, 907);
    RAID.t -= 1;
    if (RAID.t > 0) return;
    RAID.t = gap[0] + (gap[1] - gap[0]) * h01(RAID.n, day(), 909);
    const tgt = plain ? plainPoint(us, P) : raidPoint(us, P);
    if (!tgt) return;
    RAID.n++;
    const r = order("strike", { nation: foe, target: tgt });
    if (r.ok) sayNear("Jets. Get down.");
  }

  // ================================================================ THE FOOTBALL
  function sayNear(text) {
    const p = FB.ped, P = CBZ.player;
    if (p && !p.dead && p.pos && P && P.pos && Math.hypot(p.pos.x - P.pos.x, p.pos.z - P.pos.z) < 14 && CBZ.citySay) {
      try { if (CBZ.citySay(p, text, "#dfe7ff", 3)) return; } catch (e) {}
    }
    if (CBZ.speech && CBZ.speech.phone) { try { CBZ.speech.phone(text, { secs: 3 }); } catch (e) {} }
  }
  function aideSay(p, r) {
    const t = r && r.ok ? (r.line || "Yes, sir.") : String((r && r.why) || "Not now.");
    if (CBZ.citySay) { try { CBZ.citySay(p, t, "#dfe7ff", 3); } catch (e) {} }
  }
  /* THE CASE. The real one is a Zero Halliburton aluminium attache case in a
     black leather jacket: ~46 x 34 x 13 cm, a carry handle on the top edge
     with a latch either side of it, and a stub of antenna by the handle. It
     opens like a book (a deep base, a shallow lid hinged on the bottom edge).
     Authored for CBZ.handCarry (entities/character.js): origin AT THE HANDLE
     GRIP, the case hanging down -y, long axis +z, thickness x, real metres.
     userData.lid is the hinge (rotation.z opens it); inside: the black book
     of options, the secure handset, the authenticator card. */
  const CASE = { L: 0.46, H: 0.34, T: 0.13, top: 0.055, lidT: 0.04 };
  function briefcase() {
    if (!THREE) return null;
    const grp = new THREE.Group();
    grp.name = "nuclear-football";
    const geo = (w, h, d) => CBZ.boxGeom ? CBZ.boxGeom(w, h, d) : new THREE.BoxGeometry(w, h, d);
    const box = (par, w, h, d, x, y, z, m) => { const b = new THREE.Mesh(geo(w, h, d), m); b.position.set(x, y, z); par.add(b); return b; };
    const leather = mat(0x131417), seam = mat(0x24262b), steel = mat(0xa9adb3), felt = mat(0x3a3d44);
    const book = mat(0x0b0b0d), card = mat(0xd9d4c3), phone = mat(0x1d1f22);
    const L = CASE.L, H = CASE.H, T = CASE.T, top = CASE.top, lt = CASE.lidT;
    const y0 = -top - H, yc = -top - H / 2;        // bottom edge, centre
    const baseT = T - lt, bx = -T / 2 + baseT / 2;  // the base: the inner (leg) side
    // THE BASE: walls round an open tray, so an open case has an inside
    box(grp, 0.012, H, L, -T / 2 + 0.006, yc, 0, leather);                      // its back
    box(grp, baseT, 0.012, L, bx, -top - 0.006, 0, leather);                    // top wall
    box(grp, baseT, 0.012, L, bx, y0 + 0.006, 0, leather);                      // bottom wall
    box(grp, baseT, H - 0.024, 0.012, bx, yc, L / 2 - 0.006, leather);          // end walls
    box(grp, baseT, H - 0.024, 0.012, bx, yc, -L / 2 + 0.006, leather);
    box(grp, 0.004, H - 0.03, L - 0.03, -T / 2 + 0.014, yc, 0, felt);           // the lining
    // inside: the black book, the handset in its cradle, the card
    box(grp, 0.03, 0.24, 0.17, -T / 2 + 0.031, yc + 0.01, -0.11, book);
    box(grp, 0.026, 0.07, 0.16, -T / 2 + 0.029, yc + 0.01, 0.11, phone);
    box(grp, 0.03, 0.05, 0.035, -T / 2 + 0.031, yc + 0.01, 0.17, phone);
    box(grp, 0.004, 0.055, 0.085, -T / 2 + 0.018, yc - 0.12, 0.10, card);
    // the leather welt round the join
    box(grp, 0.012, H + 0.006, L + 0.006, T / 2 - lt - 0.006, yc, 0, seam);
    // THE LID, hinged on the bottom edge at the join
    const lid = new THREE.Group();
    lid.name = "football-lid";
    lid.position.set(T / 2 - lt, y0, 0);
    grp.add(lid);
    box(lid, lt, H, L, lt / 2, H / 2, 0, leather);
    box(lid, 0.004, H - 0.04, L - 0.04, 0.001, H / 2, 0, felt);                // its inside face
    // THE HANDLE on the top edge, in the fist: a leather grip on two posts
    box(grp, 0.03, 0.026, 0.13, bx + 0.01, -0.004, 0, leather);
    box(grp, 0.024, top, 0.022, bx + 0.01, -top / 2, 0.066, seam);
    box(grp, 0.024, top, 0.022, bx + 0.01, -top / 2, -0.066, seam);
    // two latches spanning the join, either side of the handle
    box(grp, 0.05, 0.016, 0.045, T / 2 - lt, -top + 0.004, 0.15, steel);
    box(grp, 0.05, 0.016, 0.045, T / 2 - lt, -top + 0.004, -0.15, steel);
    // the antenna stub by the handle
    box(grp, 0.01, 0.075, 0.01, bx, -top + 0.037, -0.2, leather);
    grp.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
    grp.userData.lid = lid;
    grp.userData.caseL = L; grp.userData.caseH = H; grp.userData.caseT = T; grp.userData.handleH = top;
    return grp;
  }
  /* THE MAN WITH THE FOOTBALL IS NOT A SHOOTER.
     OWNER: "they still hold a briefcase when they hold the gun. It's stupid."
     The case rode the carrier's left hand socket and nothing told the gun
     discipline he was carrying it: in a fight the brain made him a shield or
     an engager like any agent, the discipline drew his gun, the two-hand
     pose took both hands, and the case stayed welded in the left fist through
     the grip. The real aide (a military officer, not a protective agent)
     does not draw: he keeps the case and stays on the President.
       · the carrier wears `_carries` (one field, read by
         CBZ.gunDiscipline, systems/actorweapons.js, and by the detail brain,
         city/brain_protection.js): he never draws, is never picked to engage,
         and in cover/evac rides behind the President, away from the threat;
       · the ONE way his hands come free is a real one: he is ordered to
         attack, or he is somehow shooting ("order" / "fired" reach the
         discipline). Then `_carries.release` SETS THE CASE DOWN at his feet
         as a real object before his gun comes out, never both in one hand.
         Killed, the case falls where he fell;
       · a case on the ground is picked back up by the first living member of
         the detail who walks within reach of it with his gun away (or, if
         nobody does, the backup football comes up with the next aide after
         FB_REISSUE seconds), so the case never teleports between hands;
       · the carrier is STICKY: once a man has it he keeps it until he is
         dead or out of the detail. It used to be re-picked every second from
         the roster order, and a rig swap (near/far) dropped and rebuilt it.
     HOW HE CARRIES IT is the rig's: CBZ.handCarry (entities/character.js)
     hangs it plumb from his left fist by the handle, his arm straight. */
  const FB_REACH = 1.6;          // m: close enough to pick a set-down case up
  const FB_REISSUE = 30;         // s a case may lie unclaimed before the backup comes up
  function carry(ch, obj) { if (ch && CBZ.handCarry) { try { return CBZ.handCarry(ch, obj, "l"); } catch (e) {} } return null; }
  function detachCarrier() {
    const p = FB.ped;
    if (p && p._carries && p._carries.what === "football") p._carries = null;
    if (FB.op) endOp();
    if (FB.ch && FB.ch.handCarry && FB.ch.handCarry.obj === FB.mesh) carry(FB.ch, null);
    FB.ped = null; FB.ch = null;
  }
  function dropFootball() {
    if (FB.mesh && FB.mesh.parent) FB.mesh.parent.remove(FB.mesh);
    if (FB.down && FB.down.mesh && FB.down.mesh.parent) FB.down.mesh.parent.remove(FB.down.mesh);
    detachCarrier();
    FB.mesh = null; FB.down = null;
  }
  // THE CASE GOES DOWN: off his hand onto the ground under it, lying on its
  // broad side, a real thing in the world (never a case in a shooting hand)
  function setDownFootball(why) {
    const p = FB.ped, m = FB.mesh;
    const w = new THREE.Vector3();
    if (m && m.parent) { m.parent.updateWorldMatrix(true, false); m.getWorldPosition(w); }
    else if (p && p.pos) w.set(p.pos.x, p.pos.y || 0, p.pos.z);
    detachCarrier();
    FB.mesh = null;
    if (!m) return;
    const root = (p && p.group && p.group.parent) || CBZ.scene;
    if (m.parent) m.parent.remove(m);
    let y = 0;
    try { y = CBZ.groundAt ? CBZ.groundAt(w.x, w.z, w.y + 0.5) : (CBZ.floorAt ? CBZ.floorAt(w.x, w.z) : 0); } catch (e) { y = 0; }
    if (!isFinite(y)) y = p && p.pos ? (p.pos.y || 0) : 0;
    if (!root) return;
    // the case is authored hanging from its handle (thickness on local x,
    // centred top + H/2 below the grip). Lie it on its broad side, lid up.
    m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.set(1, 1, 1);
    if (m.userData.lid) m.userData.lid.rotation.z = 0;
    const holder = new THREE.Group();
    holder.name = "nuclear-football-down";
    holder.position.set(w.x, y, w.z);
    holder.rotation.y = p && p.group ? p.group.rotation.y : 0;
    m.rotation.z = Math.PI / 2;                    // local x (thickness) -> world up
    m.position.set(-(CASE.top + CASE.H / 2), CASE.T / 2, 0);   // case centre over the spot, resting on the ground
    holder.add(m);
    root.add(holder);
    FB.down = { mesh: holder, x: w.x, z: w.z, t: CLOCK, why: why || "" };
  }
  function giveFootball(p) {
    FB.ped = p;
    p._carries = { what: "football", release: function (why) { if (FB.ped === p) setDownFootball(why); } };
    wireFootball(p);
    if (FB.down) {                                  // he picks up the one on the ground
      const held = FB.down.mesh.children[0] || null;
      if (FB.down.mesh.parent) FB.down.mesh.parent.remove(FB.down.mesh);
      if (held && held.parent) held.parent.remove(held);
      FB.down = null;
      FB.mesh = held;
      if (FB.mesh) { FB.mesh.position.set(0, 0, 0); FB.mesh.rotation.set(0, 0, 0); }
    }
    if (!FB.mesh) FB.mesh = briefcase();
    holdFootball();
  }
  // the case into the carrier's CURRENT rig (a near/far rig swap moves it)
  function holdFootball() {
    const p = FB.ped, ch = p && p.char;
    if (!p || !FB.mesh) return;
    if (FB.ch && FB.ch !== ch && FB.ch.handCarry && FB.ch.handCarry.obj === FB.mesh) carry(FB.ch, null);
    FB.ch = ch || null;
    if (!ch) { if (FB.mesh.parent) FB.mesh.parent.remove(FB.mesh); return; }
    if (!ch.handCarry || ch.handCarry.obj !== FB.mesh || !FB.mesh.parent) carry(ch, FB.mesh);
  }

  /* ---- THE ORDER THE CASE IS FOR -------------------------------------------
     OWNER: "the whole point of the briefcase isn't an airstrike. Your Secret
     Service doesn't do airstrikes. The briefcase could be a nuke. Right now
     when you tell him to do it, it just does it at a random location. It
     should ask you where. You should pick a spot."
     The aide had three verbs (Airstrike on E, Nuke on hold, Bomb) and the
     airstrike, with no mark on the map and no war, flew at aimPoint(): 140 m
     down the camera's yaw, wherever that was. Now he has ONE verb, Nuke, and
     it is the nuclear order: the aide raises the case and opens it
     (CBZ.handCarry present/open), the map comes up as the target board
     (CBZ.fullMap.pick: tap a spot, the blast rings are drawn on it, Launch
     or close), and the order goes through the same button the Situation
     Room's red phone presses (presidency.js press -> order("nuke") -> the
     bomber off its pad, the warhead, the sirens, nukefx, the news and the
     country's verdict). Airstrikes are the General's: the Situation Room's
     map table, through the same board. */
  const FB_OPEN_S = 1.1, FB_CLOSE_S = 0.8;
  function payloadRings(key) {
    if (key === "nuke") {
      const R = CBZ.nukeRings ? CBZ.nukeRings() : null;
      return R ? [{ r: R.psi1, kind: "outer" }, { r: R.psi5, kind: "mid" }, { r: R.fireball, kind: "core" }]
        : [{ r: 1100, kind: "mid" }, { r: 130, kind: "core" }];
    }
    const T = A(), r = (T && T.leaderExposedR && T.leaderExposedR.bomb) || 45;
    return [{ r: r * 2, kind: "mid" }, { r: r, kind: "core" }];
  }
  function labelAt(x, z) { return placeName(x, z) || nameOf(nationAt(x, z)) || ""; }
  function reviewStrike(us, x, z, key = "nuke", item) {
    us = us || home();
    const id = item?.owner || nationAt(x, z), R = CBZ.frontier?.on && CBZ.frontier.realm;
    const a = R?.index?.(us) ?? -1, b = R?.index?.(id) ?? -1;
    const name = b >= 0 ? R.name(b) : nameOf(id);
    const status = id === "cell" ? "" : !id ? CBZ.aerial?.locate?.(x,z) : us === id ? "Home territory" :
      enemyOf(us) === id ? "At war" :
      a >= 0 && b >= 0 && R.allied(a,b) ? "Ally" : "At peace";
    const player = CBZ.player?.pos;
    const danger = key !== "truck" && player && Math.hypot(player.x - x, player.z - z) <= payloadRings(key === "console" ? "nuke" : key)[0].r;
    const escalation = key !== "truck" && key !== "private" && key !== "console" && (status === "Ally" || status === "At peace") && "Risks war";
    return [name, status, escalation, danger && "You’re inside the blast area"].filter(Boolean).join(" · ");
  }
  function pick(key, o = {}) {
    const president = nation();
    const us = president || CBZ.armyStrikeCountry?.(key);
    if (!us || CBZ.player?.dead) return { ok:false, why:"No authority for that order." };
    // The review is passive. A confirmed order streams the actual aircraft.
    const ready = gate(key, { nation:us, load:false, preview:true, target:{ x:0, z:0 } });
    if (!ready.ok) return ready;
    const FM = CBZ.fullMap;
    if (!FM?.pick) return { ok:false, why:"Map unavailable." };
    const nuclear = key === "nuke", bunker = key === "bunker";
    function validateAt(x,z,item) {
      if (CBZ.player?.dead || nation() !== president || (!president && CBZ.armyStrikeCountry?.(key) !== us)) return "Command changed.";
      if (bunker && !bunkerChoices(us).some(b => b.id === item?.id && b.owner === item.owner && b.x === x && b.z === z)) return "Site no longer available.";
      const g = gate(key, { nation:us, load:false, preview:true, target:{ x,z } });
      return g.ok ? "" : g.why;
    }
    const ok = FM.pick({
      title: A().payloads[key].name.toUpperCase(),
      confirm: nuclear ? "Launch" : "Send",
      ask: bunker ? "Choose bunker" : "Select a target",
      coordinates: !bunker, targets: bunker ? bunkerChoices(us) : null,
      validateAt, reviewAt(x,z,item) {
        const pl = A().payloads[key];
        const jets = key === "strike" ? Math.min(pl.aircraft, availableJets(us)) : 1;
        const rounds = pl.store ? Math.min(pl.each, count(us, pl.store)) : jets * pl.each;
        const load = key === "strike" ? jets + (jets === 1 ? " jet" : " jets") + ", " + rounds + " bombs" :
          bunker ? "B-2, " + rounds + (rounds === 1 ? " bunker buster" : " bunker busters") :
          nuclear ? "1 warhead" : "1 bomber, " + rounds + " bombs";
        return [load, reviewStrike(us,x,z,key,item)].filter(Boolean).join(" · ");
      },
      rings: payloadRings(key), tone: nuclear ? "nuke" : "strike", labelAt,
      onPick: function (x, z, label, item) {
        if (validateAt(x,z,item)) { o.onCancel?.(); return; }
        const tg = { x, z, label:label || labelAt(x,z), nation:nationAt(x,z), src:"pick" };
        if (bunker) { tg.bunkerId = item.id; tg.bunkerOwner = item.owner; }
        if (president && o.onPick) return o.onPick(tg);
        const result = president ? press(key, tg) : order(key, { nation:us, target:tg, general:true });
        o.onResult?.(result);
      },
      onCancel: o.onCancel,
    });
    return ok ? { ok:true, picking:true } : { ok:false, why:"Not now, sir." };
  }
  // the order through the President's own button when the presidency is
  // loaded (Congress, the act table, the bus), the war room's directly when not
  function press(key, tg) {
    const P = CBZ.presidency;
    if (P && typeof P.press === "function") return P.press(key, { target:tg });
    return order(key, { target: tg });
  }
  function endOp() {
    const op = FB.op; FB.op = null;
    if (op?.phase === "pick" && CBZ.fullMap?.picking?.()) CBZ.fullMap.close(false);
    if (op && op.ch && CBZ.handCarry) { try { CBZ.handCarry.present(op.ch, false); } catch (e) {} }
  }
  function footballNuke(p) {
    if (FB.op || FB.ped !== p || p.dead) return;
    const ch = p.char;
    const us = nation();
    // the means, before the case comes up (the refusal is his, in one line)
    const ready = gate("nuke", { load:false, target: { x: 0, z: 0, label: "", nation: null } });
    if (!ready.ok) { aideSay(p, { ok: false, why: missingLine("nuke") || ready.why }); return; }
    FB.op = { phase: "open", t: 0, ped: p, ch: ch, us: us };
    if (ch && CBZ.handCarry && ch.handCarry && ch.handCarry.obj === FB.mesh) {
      CBZ.handCarry.present(ch, true);
      CBZ.handCarry.open(ch, 1);
    }
    aideSay(p, { ok: true, line: "Sir." });
  }
  function closeCase(op) { op.phase = "close"; op.t = 0; if (op.ch && CBZ.handCarry) CBZ.handCarry.open(op.ch, 0); }
  function tickOp(dt) {
    const op = FB.op;
    if (!op) return;
    if (op.ped !== FB.ped || !op.ped || op.ped.dead || op.ped.ko > 0 || CBZ.player?.dead || op.us !== nation()) {
      if (op.ch && CBZ.handCarry) CBZ.handCarry.open(op.ch, 0);
      endOp();
      return;
    }
    op.t += dt;
    if (op.phase === "open" && op.t >= FB_OPEN_S) {
      op.phase = "pick";
      const r = pick("nuke", {
        onPick: function (tg) {
          if (FB.op !== op) return;
          if (FB.ped === op.ped && !op.ped.dead && !(op.ped.ko > 0) && op.us === nation()) aideSay(op.ped, press("nuke", tg));
          closeCase(op);
        },
        onCancel: function () { if (FB.op === op) closeCase(op); },
      });
      if (!r.ok) { aideSay(op.ped, r); closeCase(op); }
    } else if (op.phase === "close" && op.t >= FB_CLOSE_S) endOp();
  }
  function wireFootball(p) {
    if (p._footballWired || !CBZ.interactions || !CBZ.interactions.registerFor) return;
    p._footballWired = true;
    CBZ.interactions.registerFor(p, {
      id: "football-nuke", slot: "e", prio: 46, campaignSafe: true, bad: true, label: "Nuke",
      canShow: function () { return FB.ped === p && !p.dead && !FB.op && !!nation(); },
      onSelect: function () { footballNuke(p); },
    });
  }
  // may this man take the case? hands free: alive, a rig, gun away, not fighting
  function freeHands(q) {
    if (!q || q.dead || !q.group || q.rage || q.state === "fight") return false;
    if (CBZ.gunDiscipline && CBZ.gunDiscipline.drawn(q)) return false;
    return !(q._carries && q._carries.what !== "football");
  }
  function tickFootball() {
    const us = nation();
    let refs = [];
    if (us && CBZ.protection && CBZ.protection.get) {
      let det = null;
      try { det = CBZ.protection.get("off_" + us); } catch (e) { det = null; }
      refs = (det && det.memberPedRefs) || [];
    }
    if (!us || !refs.length) { if (FB.ped || FB.mesh || FB.down) dropFootball(); return; }
    const p = FB.ped;
    // the carrier fell or left the detail: the case goes down where he was
    if (p && (p.dead || refs.indexOf(p) < 0)) setDownFootball(p.dead ? "killed" : "left");
    if (FB.ped) { holdFootball(); return; }
    // nobody has it: a case on the ground goes to the first free hand in reach
    if (FB.down) {
      for (let i = 0; i < refs.length; i++) {
        const q = refs[i];
        if (!freeHands(q) || !q.pos) continue;
        if (Math.hypot(q.pos.x - FB.down.x, q.pos.z - FB.down.z) > FB_REACH) continue;
        giveFootball(q);
        return;
      }
      if (CLOCK - FB.down.t < FB_REISSUE) return;
      if (FB.down.mesh && FB.down.mesh.parent) FB.down.mesh.parent.remove(FB.down.mesh);
      FB.down = null;                                // the backup football
    }
    // first issue: a member who is not the shift leader (he runs the detail)
    let want = null;
    for (let i = 0; i < refs.length && !want; i++) { const q = refs[i]; if (freeHands(q) && q._protRole !== "shift-leader") want = q; }
    for (let i = 0; i < refs.length && !want; i++) { const q = refs[i]; if (freeHands(q)) want = q; }
    if (want) giveFootball(want);
  }

  // ================================================================ THE TICK
  // the bus: a war puts both leaders underground
  let _busWired = false;
  function wireBus() {
    if (_busWired || !CBZ.presidency || !CBZ.presidency.on) return;
    _busWired = true;
    CBZ.presidency.on("war-declared", function (p) { if (p) { alert(p.attacker, 3); alert(p.defender, 3); } });
  }
  let _acc = 0, _bunkerT = 0, _fleetIdx = 0;
  function tickSecond() {
    installDetonateTap();
    installBreachTap();
    wireBus();
    for (let i = PEND.length - 1; i >= 0; i--) if (CLOCK - PEND[i].t > 240) {
      const expired = PEND.splice(i, 1)[0];
      emit("sortie-cancelled", { sortie:expired.sortie });
    }
    tickDeliveries();
    tickSanctions();
    tickBuilding();
    // Spread bunker placement and fleet sync across seconds (1 country/sec)
    // and skip heavy background syncs while driving fast so driving never hitches.
    const fastDrive = ((CBZ.sight && CBZ.sight().speed) || 0) > 8;
    if (!fastDrive && (_bunkerT -= 1) <= 0) {
      _bunkerT = 15;
      try { ensureBunkers(); } catch (e) {}
    }
    if (!fastDrive && CBZ.polity && CBZ.polity.list) {
      const l = CBZ.polity.list("country") || [];
      if (l.length) {
        if (_fleetIdx >= l.length) _fleetIdx = 0;
        const c = l[_fleetIdx++];
        if (c && placeBuilt(c.id)) { try { syncFleet(c.id); } catch (e) {} }
      }
    }
    try { tickFootball(); } catch (e) {}
    try { tickRaids(); } catch (e) {}
    try { tickRetaliation(); } catch (e) {}
  }
  CBZ.onUpdate && CBZ.onUpdate(46.4, function (dt) {
    if (g.mode !== "city") {
      if (PEND.length || LAUNCH_Q.length || RET || FB.ped) { PEND.length = 0; LAUNCH_Q.length = 0; RET = null; RAID.t = null; dropFootball(); }
      return;
    }
    if (g.state !== "playing") return;
    CLOCK += dt;
    if (LAUNCH_Q.length) { try { tickLaunchQueue(dt); } catch (e) {} }
    if (FB.op) { try { tickOp(dt); } catch (e) { FB.op = null; } }
    _acc += dt;
    if (_acc < 1) return;
    _acc = 0;
    tickSecond();
  });

  function fleet(id) {
    id = id || nation();
    return { jet: count(id, "jet"), heavy: count(id, "heavy"), b2: count(id, "b2"), warhead: count(id, "warhead"), mop: count(id, "mop") };
  }
  function status() {
    const us = nation();
    const foe = enemyOf(us);
    return {
      nation: us, nationName: nameOf(us), enemy: foe, enemyName: nameOf(foe), fleet: fleet(us),
      treasury: us && polGet(us) ? Math.round(polGet(us).treasury || 0) : 0,
      deliveries: W().deliveries.filter(function (d) { return d.nation === us; }).map(function (d) { return { key: d.key, due: d.due }; }),
      target: target(), raidIn: RAID.t, inFlight: PEND.length, retaliation: RET ? Math.max(0, RET.at - CLOCK) : null,
      football: !!FB.ped, sheltered: us ? sheltered(us) : false,
      bunkerTarget: (function () { const b = bunkerTarget(); return b ? { id: b.id, owner: b.owner, name: b.name } : null; })(),
      station: us ? W().stations[us] || null : null,
    };
  }

  CBZ.warroom = {
    nation: nation, home: home, enemy: enemy, warheads: warheads, target: target, nationAt: nationAt, fleet: fleet,
    canWar: canWar, war: war, canPeace: canPeace, peace: peace,
    // seconds until the enemy's jets are ordered at the place you are in, or null (city/warhome.js: the siren)
    raidIn: function () { return RAID.t; },
    // the payload table's orders
    can: gate, order: order, hasMeans: hasMeans, missingLine: missingLine,
    canStrike: function (o) { return gate("strike", o); }, strike: function (o) { return order("strike", o); },
    canBomb: o => gate("bomber", o), bomb: o => order("bomber", o),
    canNuke: function (o) { return gate("nuke", o); }, nuke: function (o) { return order("nuke", o); },
    canBunker: function (o) { return gate("bunker", o); }, bunkerStrike: bunkerStrike, bunkerTarget: bunkerTarget,
    // THE TARGET BOARD: pick(key, {onPick(target), onCancel}) checks the means,
    // then opens CBZ.fullMap.pick with the payload's blast rings
    pick: pick, rings: payloadRings, reviewStrike, bunkerChoices,
    // the football: the case model (lab kits shoot it), and the aide's order
    footballCase: briefcase, footballOrder: function () { if (FB.ped) footballNuke(FB.ped); return !!FB.op; },
    // procurement
    canBuy: canBuy, buy: buy, buyables: function () {
      const T = A(); if (!T) return [];
      return Object.keys(T.aircraft).concat(Object.keys(T.stores)).map(function (k) { const d = buyDef(k); return { key: k, label: d.label, price: d.price, days: d.days }; });
    },
    canBuildBunker: canBuildBunker, buildBunker: buildBunker,
    // leaders + bunkers
    sheltered: sheltered, bunkerOf: bunkerOf, leaderOf: leaderOf, station: stationOf, bombersOf: bombersOf,
    status: status,
    audit: function () {
      return Object.assign(status(), {
        detonateTapped: !!CBZ.detonate?._warroomWrapped,
        breachTapped: !!(CBZ.strategicBunkerBreach && CBZ.strategicBunkerBreach._warroomTap),
        bunkers: (CBZ.strategicBunkers || []).filter(function (b) { return b.owner; }).map(function (b) { return { id: b.id, owner: b.owner, breached: !!b.breached, roofCE: b.roofCE, wornCE: b.wornCE || 0 }; }),
        pending: PEND.map(function (p) { return { x: Math.round(p.x), z: Math.round(p.z), attacker: p.attacker, target: p.target }; }),
      });
    },
    _tick: tickSecond, _syncFleet: syncFleet, _ensureBunkers: ensureBunkers,
  };
})();
