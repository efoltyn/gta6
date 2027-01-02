/* ============================================================
   city/streetlife.js — THE PEOPLE ON THE PAVEMENT.

   OWNER (iPad, 2026-10-09): "In a big city there are not enough people
   around me. It's too sparse and unrealistic. And everybody's alone, which
   is also unrealistic. Do what you have to do."

   WHAT THIS REPLACED. city/crowd.js was the ambient street: 48 analytical
   rows, every one of them a pooled full rig, strolling between random
   sidewalk points (a 48-person city), ~35% loosely "grouped" by copying a
   leader's waypoint. It is deleted. Its rows now live in the one crowd store
   (entities/crowdstore.js) and draw through entities/crowdgpu.js: the real
   CBZ.human, GPU-instanced, with its LOD chain. Only the nearest few become
   full rigs with the peds.js brain (promotion, below). One street system.

   1. WHERE PEOPLE ARE: the density rule. Every footway in a city is a side
      of a BLOCK RING (the pavement round a downtown lot, the pavement round a
      metro block, city/metroplan.js blocks with their own footway width).
      Each side carries people per metre:
         base(land use) x (0.3 + 0.7 x zoning intensity) x hour(land use mix)
      base: core 0.30, commercial 0.22, projects 0.09, residential 0.07,
      industrial 0.04 (a mall 0.20, a campus 0.12). The zoning field
      (city/zoning.js intensityAt, or a metro block's land value) is the
      urban gradient. The LAND USE MIX (office / shop / home / night / leisure)
      comes from the district, the shop in the lot (a bar, a casino, a diner),
      the office towers (world.js officeLot) and the parks a block faces, and
      each use has its own day: offices peak at 8, at lunch and at 5; shops
      10-19; homes morning and evening; night spots 20-02. So downtown at
      noon is packed, a residential street is quiet, and after midnight the
      city is thin except where the bars are. Bus stops add the waiting.
      The street population is the integral of that field over the streamed
      ring round the player (distance falloff past 45% of the radius),
      clipped to the device budget.

   2. WHO THEY ARE: groups. Real streets are pairs and small groups. A group
      has an id, a LEADER (its first living member), FORMATION SLOTS (lateral
      + forward offsets: a couple shoulder to shoulder at 0.84 m, a family
      with the kids out in front, three abreast or two and one behind on a
      narrow pavement, a 2x2 of coworkers) and ONE SHARED GOAL (a door, a
      food place, a bus stop, a bench, a far street). Kinds: solo, couple,
      friends, family (two adults and their kids, the kids real child rigs
      when promoted), coworkers in suits (office districts, lunch), young people of twenty
      (afternoons), and the standing ones: a chat circle outside a shop, a
      queue along the wall of a food place, smokers outside an office (bars
      at night), people at a bus stop, people on a bench, someone browsing a
      window. About 40% of people walk alone; the rest are in groups of 2-5.
      Members keep formation, close up into single file round a lamp post,
      a tree pit or an oncoming group and open out again after, and the group
      slows and stops for whoever falls behind. At a crossing the group waits
      together at the kerb and crosses together.

   3. HOW THEY MOVE: flow. The walk network is the block rings plus the
      CROSSINGS between ring corners across a street (built once per city
      from plan data: no meshes, works on a streamed slice). Lanes keep
      right: a group hugs the right of its direction of travel, so opposite
      flows pass on opposite sides. Routes follow FLOW FIELDS: one Dijkstra
      field per destination node (420 m reach, crossings cost extra, kept in
      a small LRU per city), shared by every group going there, so walkers go
      round a river or a cut block exactly. Avoidance is cheap: every edge
      keeps a list of the groups on it (a 1-D spatial hash), so a group only
      ever looks at the few people on its own pavement; static obstacles are
      pre-binned per edge as lateral bands and the group takes the free lane
      (abreast if it fits, single file through the gap if not).
      Crossings follow the signal clock traffic.js already syncs
      (CBZ.cityPhase): walk only while the crossed traffic is red, start only
      in the first seconds of the walk phase; drivers brake for anyone still
      in the road (CBZ.crowds.ahead, read by vehicles.js). Near groups
      update every frame, mid every 0.1 s, far every 0.3 s; the GPU walks
      every body on its own velocity between updates.

   4. EVERYBODY IS REAL. A row is a person's place in the street and nothing
      that is drawn: he has a whole pooled body from the first (embody()),
      dressed as he is, with the peds.js brain, walked to his place through the
      move-order seam. A group is a CLIQUE (cliqueId/friends), so the shared
      brain (city/brain_city.js retaliate) decides who of the friends fights
      you, who shoves, who backs off; the rest gather round the one on the
      floor (one on the phone) or run if you are armed or he is dead.

   5. BUDGET (people about one place / in a room of players in several / radius):
        desktop 900 / 1300 / 200 m,  tablet 520 / 760 / 165 m,  phone 200 / 320 / 120 m
      (CONFIG.STREET_ROWS, STREET_RADIUS, STREET_DENSITY override).

   DAMAGE is the store's: a bomb, a round, a car, a collapse hits a row
   through CBZ.crowds; the dead are counted for the news there. A child row
   is protected (the store's prot flag): it runs, it is never hurt.

   PUBLIC  CBZ.streetLife = { reset(), audit(), budget(), inspect(),
     sites(), _step(dt) (tests) }
============================================================ */
(function () {
  "use strict";
  const W = typeof window !== "undefined" ? window : globalThis;
  const CBZ = W.CBZ;
  if (!CBZ || CBZ.streetLife || !CBZ.crowds) return;
  const ST = CBZ.crowds, S = ST.S;
  const CFG = CBZ.CONFIG || (CBZ.CONFIG = {});
  const TAU = Math.PI * 2;
  const DEVICE = CBZ.deviceClass || "desktop";

  // ================================================================ budget
  // the street's real people live within radius of you (GTA): they appear and
  // go home only where the camera cannot see (hidden() below), density thins
  // toward the edge, the fog does the rest. No far stand-ins past it: the
  // budget the old far street spent on painted walkers is spent here, on a
  // wider ring of real ones (rows grow with the ring's area so the near
  // density holds).
  const BUDGETS = {
    desktop: { rows: 900, most: 1300, radius: 200 },
    tablet: { rows: 520, most: 760, radius: 165 },
    phone: { rows: 200, most: 320, radius: 120 },
  };
  /* EVERYBODY ON THE STREET IS A WHOLE BODY. They were light copies past sixteen metres on a phone and became bodies as you
     came up, in plain view: seen changing, and through a scope never people at all. A body costs a frame next to nothing now
     (pedinstance.js draws them together), so a row here is only his place in the street: it is never drawn. He has a body from
     the first (embody() below), and that is shown when the camera cannot see him come (peds.js, _spawnHidden).
     A ROOM OF REAL PLAYERS HAS ONE STREET. The host's stands round every one of them (EYES), and a guest draws those very
     people (net/networld.js) and makes none: each used to have two hundred copies of his own that nobody else saw. `rows`
     is for the people about one place, `most` for a room that is in several. */
  const guestHere = function () { return !!(CBZ.net && CBZ.net.noSim && CBZ.net.noSim()); };
  const EYES = [];
  let places = 1;
  function look(P) {
    EYES.length = 0; EYES.push(P); places = 1;
    if (!CBZ.netRemoteList || !(CBZ.net && CBZ.net.isHost && CBZ.net.isHost())) return;
    for (const q of CBZ.netRemoteList([])) {
      const p = q && q.pos; if (!p || !isFinite(p.x) || !p.x && !p.z) continue;
      if (eyeD(p.x, p.z) > R * 0.8) places++; EYES.push(p);
    }
  }
  function eyeD(x, z) { let m = 1e18; for (let i = 0; i < EYES.length; i++) { const a = x - EYES[i].x, b = z - EYES[i].z, d = a * a + b * b; if (d < m) m = d; } return Math.sqrt(m); }
  /* EACH PLACE FILLS UP BY ITSELF. With one count for the whole room, whoever went off alone got his share of what was
     missing and the full street he had left got the rest: nobody where he stood, and too many round the host. Of every eye:
     the pavement nearest to it (weight) and who is on it. */
  const eyeW = [], eyeN = [];
  function eyeOf(x, z) { let k = 0, m = 1e18; for (let i = 0; i < EYES.length; i++) { const a = x - EYES[i].x, b = z - EYES[i].z, d = a * a + b * b; if (d < m) { m = d; k = i; } } return k; }
  const BUD = Object.assign({}, BUDGETS[DEVICE] || BUDGETS.desktop);
  if (CFG.STREET_ROWS > 0) BUD.rows = CFG.STREET_ROWS | 0;
  if (CFG.STREET_RADIUS > 0) BUD.radius = +CFG.STREET_RADIUS;
  BUD.rows = Math.min(BUD.rows, Math.floor(ST.cap() * 0.4));
  BUD.most = Math.max(BUD.rows, Math.min(BUD.most, Math.floor(ST.cap() * 0.4)));
  const R = BUD.radius, R2 = R * R;

  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }
  let SEED = 0x51eec5;
  function rnd() { SEED = (Math.imul(SEED, 1664525) + 1013904223) >>> 0; return SEED / 4294967296; }
  function pick(L) { return L[(rnd() * L.length) | 0]; }
  function G_() { return CBZ.game || (CBZ.game = {}); }
  // Gang City's arena; on the islands (mode "archipelago") the street is the
  // island in force (siteForIsle below), and Gang City's arena is not it
  function onIsles() { return G_().mode === "archipelago"; }
  function streetMode() { const m = G_().mode; return !m || m === "city" || m === "archipelago"; }
  function isleArena() { const A = CBZ.surv && CBZ.surv.arena; return onIsles() && A && A.island && A.root ? A : null; }
  function arena() { return onIsles() ? null : CBZ.city && CBZ.city.arena; }
  function playerPos() { const P = CBZ.player; return P && P.pos ? P.pos : null; }
  function hourNow() {
    if (CBZ.cityHour) { try { const h = +CBZ.cityHour(); if (isFinite(h)) return h; } catch (e) {} }
    if (CBZ.citySunHour) { try { const h = +CBZ.citySunHour(); if (isFinite(h)) return h; } catch (e) {} }
    return 12;
  }

  // ================================================================ land use and the day
  // mix: o office, s shop, h home, n night, l leisure. base = people per metre
  // of footway at the use's busiest hour, at full urban intensity.
  const USE = {
    core: { o: 0.45, s: 0.35, h: 0.10, n: 0.35, l: 0.10, base: 0.30 },
    commercial: { o: 0.30, s: 0.50, h: 0.15, n: 0.15, l: 0.10, base: 0.22 },
    residential: { o: 0.03, s: 0.10, h: 0.85, n: 0.04, l: 0.25, base: 0.07 },
    projects: { o: 0.03, s: 0.10, h: 0.80, n: 0.12, l: 0.10, base: 0.09 },
    industrial: { o: 0.70, s: 0.05, h: 0.05, n: 0.02, l: 0.00, base: 0.04 },
    mall: { o: 0.10, s: 0.90, h: 0.00, n: 0.05, l: 0.20, base: 0.20 },
    campus: { o: 0.40, s: 0.10, h: 0.20, n: 0.05, l: 0.50, base: 0.12 },
    market: { o: 0.02, s: 0.80, h: 0.05, n: 0.05, l: 0.30, base: 0.26 },
  };
  const METRO_USE = { cbd: "core", midtown: "commercial", industrial: "industrial", mall: "mall", campus: "campus" };
  // each use's day (0..23 h, linear between)
  const CURVE = {
    o: [.03, .02, .02, .02, .03, .06, .18, .55, 1.0, .8, .55, .65, 1.25, 1.1, .6, .55, .7, 1.1, .75, .4, .25, .15, .08, .05],
    s: [.03, .02, .02, .02, .02, .03, .06, .15, .3, .55, .8, .95, 1.1, 1.1, 1.0, 1.0, 1.05, 1.1, 1.0, .8, .55, .35, .18, .08],
    h: [.05, .03, .02, .02, .03, .08, .3, .55, .55, .4, .35, .4, .5, .45, .4, .45, .6, .75, .7, .55, .4, .25, .12, .07],
    n: [.85, .7, .5, .25, .08, .03, .03, .04, .05, .05, .06, .1, .15, .15, .12, .12, .18, .3, .45, .6, .8, .95, 1.1, 1.0],
    l: [.03, .02, .01, .01, .02, .05, .15, .3, .45, .6, .75, .85, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, .9, .7, .45, .25, .12, .06],
  };
  function curve(c, h) { h = ((h % 24) + 24) % 24; const i = Math.floor(h), f = h - i; return c[i] * (1 - f) + c[(i + 1) % 24] * f; }
  function hourFactor(m, h) {
    const t = (m.o + m.s + m.h + m.n + m.l) || 1;
    return (m.o * curve(CURVE.o, h) + m.s * curve(CURVE.s, h) + m.h * curve(CURVE.h, h) + m.n * curve(CURVE.n, h) + m.l * curve(CURVE.l, h)) / t;
  }
  function inH(h, a, b) { return a <= b ? h >= a && h < b : h >= a || h < b; }

  // ================================================================ THE WALK NETWORK
  // A ring = the centreline of the footway round one block: a rectangle
  // x0..x1 / z0..z1 with half width hw. Corners c0 (x0,z0) c1 (x1,z0)
  // c2 (x1,z1) c3 (x0,z1); side c -> c+1 has the building on its RIGHT
  // (+v), the road on its left (-v). (Right of a heading (fx,fz) is (-fz, fx).)
  const SITES = [];
  function zoningOf(A) {
    if (CBZ.zoningFor && A) { try { const Z = CBZ.zoningFor(A); if (Z) return Z; } catch (e) {} }
    return CBZ.zoning || null;
  }
  // what one parcel adds to the mix of the footway in front of it
  function lotMix(A, lot) {
    const D = A.districts && typeof lot.district === "number" ? A.districts[lot.district] : null;
    const kind = D && USE[D.kind] ? D.kind : (D && D.kind === "docks" ? "industrial" : "commercial");
    const m = Object.assign({}, USE[kind]);
    const b = lot.building, sk = b && b.shop && b.shop.kind;
    if (sk === "bar" || sk === "casino" || sk === "arena") m.n += 0.6;
    else if (sk === "food") m.s += 0.35;
    else if (sk) m.s += 0.25;
    return { m: m, kind: kind };
  }
  function arenaRings(A) {
    const out = [];
    const Z = zoningOf(A);
    /* THE PLANNED DOWNTOWN: ONE RING ROUND EACH BLOCK (city/downtown_plan.js).
       A block holds several parcels now, and a ring round every parcel ran
       the crowd through the 2 m passages between neighbours and cut the
       crossings (a neighbour's ring stood in every crossing's way). The ring
       is the footway's centreline round the whole block, 1 m inside the kerb
       line; its mix is the mean of its parcels'. */
    const planned = !!(A.plan && A.blocks && A.blocks.length);
    if (planned) for (const b of A.blocks) {
      if (!b.lots || !b.lots.length) continue;
      const m = { o: 0, s: 0, h: 0, n: 0, l: 0, base: 0 };
      const kinds = {};
      let lead = b.lots[0], kind = "commercial", kn = 0;
      for (const lot of b.lots) {
        const q = lotMix(A, lot);
        for (const k in m) m[k] += (q.m[k] || 0) / b.lots.length;
        kinds[q.kind] = (kinds[q.kind] || 0) + 1;
        if (kinds[q.kind] > kn) { kn = kinds[q.kind]; kind = q.kind; }
        if (lot.building && lot.building.shop && !(lead.building && lead.building.shop)) lead = lot;
      }
      const mx = (b.minX + b.maxX) / 2, mz = (b.minZ + b.maxZ) / 2;
      out.push({ x0: b.minX + 1.0, x1: b.maxX - 1.0, z0: b.minZ + 1.0, z1: b.maxZ - 1.0, hw: 0.85, mix: m, base: m.base,
        I: Z && Z.intensityAt ? clamp(Z.intensityAt(mx, mz), 0, 1) : 1, lot: lead, office: false, kind: kind });
    }
    /* THE QUAY WALK (city/downtown_blocks.js): a stroll along the water,
       one loop opposite each outer block (8 and 20 m out from the quay road,
       its ends square with the block's own ring so the crossing finds it).
       Not where a road comes through the seawall, not over the beach. */
    const QWK = A._quayWalk && A.shore ? A : null;
    if (planned && QWK) {
      const leisure = { o: 0.04, s: 0.12, h: 0.30, n: 0.12, l: 0.95, base: 0.12 };
      const cut = [];
      for (const g of (A.shore.gates || [])) cut.push(g);
      if (A.shore.beach) cut.push({ side: "z-", a0: A.shore.beach.x0, a1: A.shore.beach.x1 });
      const blocked = function (side, a0, a1) { for (const g of cut) if (g.side === side && g.a1 > a0 - 2 && g.a0 < a1 + 2) return true; return false; };
      const NXb = A.NX, NZb = A.NZ;
      for (const b of A.blocks) {
        const sides = [];
        if (b.bi === 0) sides.push("x-"); if (b.bi === NXb - 1) sides.push("x+");
        if (b.bj === 0) sides.push("z-"); if (b.bj === NZb - 1) sides.push("z+");
        for (const side of sides) {
          const alongZ = side[0] === "x";
          const a0 = alongZ ? b.minZ + 1 : b.minX + 1, a1 = alongZ ? b.maxZ - 1 : b.maxX - 1;
          if (blocked(side, a0, a1)) continue;
          let r;
          if (side === "x-") r = { x0: A.minX - 20, x1: A.minX - 8, z0: a0, z1: a1 };
          else if (side === "x+") r = { x0: A.maxX + 8, x1: A.maxX + 20, z0: a0, z1: a1 };
          else if (side === "z-") r = { x0: a0, x1: a1, z0: A.minZ - 20, z1: A.minZ - 8 };
          else r = { x0: a0, x1: a1, z0: A.maxZ + 8, z1: A.maxZ + 20 };
          const m = Object.assign({}, leisure);
          out.push({ x0: r.x0, x1: r.x1, z0: r.z0, z1: r.z1, hw: 1.2, mix: m, base: m.base,
            I: Z && Z.intensityAt ? clamp(Z.intensityAt((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2), 0.35, 1) : 0.6, lot: null, office: false, kind: "residential" });
        }
      }
    }
    const lots = planned ? [] : (A.lots || []).slice();
    // (where towns bring their own streets a parcel by itself is a house in a field, an estate: nobody circles it)
    if (planned && !CBZ.walkTowns) for (const l of (A.lots || [])) if (l && !l.plan) lots.push(l);   // (the towns' and biomes' own parcels)
    // the Commerce Annex lays its own walks (city/expansion.js annex.walks:
    // its block footways, the promenade, the bridge's footways); without
    // them, a ring round each of its lots as for any parcel
    if (A.annex && A.annex.walks && A.annex.walks.length) {
      for (const w of A.annex.walks) {
        const m = Object.assign({}, USE[w.kind] || USE.commercial);
        if (w.leisure) { m.l += 0.8; m.base = Math.max(m.base, 0.12); }
        out.push({ x0: w.x0, x1: w.x1, z0: w.z0, z1: w.z1, hw: w.hw || 0.9, mix: m, base: m.base,
          I: Z && Z.intensityAt ? clamp(Z.intensityAt((w.x0 + w.x1) / 2, (w.z0 + w.z1) / 2), 0.4, 1) : 0.7, lot: null, office: false, kind: w.kind || "commercial" });
      }
    } else if (A.annex && A.annex.lots) for (const l of A.annex.lots) lots.push(l);
    for (const lot of lots) {
      if (!lot || !(lot.w > 4) || !isFinite(lot.cx) || !isFinite(lot.cz)) continue;
      // the footway is the 2 m between the lot pad and the kerb (world.js):
      // its centreline is 1 m outside the pad
      const hx = lot.w / 2 + 1.0, hz = (lot.d > 4 ? lot.d : lot.w) / 2 + 1.0;
      const D = A.districts && typeof lot.district === "number" ? A.districts[lot.district] : null;
      const kind = D && USE[D.kind] ? D.kind : (D && D.kind === "docks" ? "industrial" : "commercial");
      const m = Object.assign({}, USE[kind]);
      const b = lot.building, sk = b && b.shop && b.shop.kind;
      if (sk === "bar" || sk === "casino" || sk === "arena") m.n += 0.6;
      else if (sk === "food") m.s += 0.35;
      else if (sk) m.s += 0.25;
      let office = false;
      if (A.officeLot) { try { office = !!A.officeLot(lot); } catch (e) {} }
      if (office) m.o += 0.35;
      out.push({ x0: lot.cx - hx, x1: lot.cx + hx, z0: lot.cz - hz, z1: lot.cz + hz, hw: 0.85, mix: m, base: m.base,
        I: Z && Z.intensityAt ? clamp(Z.intensityAt(lot.cx, lot.cz), 0, 1) : 1, lot: lot, office: office, kind: kind });
    }
    return out;
  }
  function metroRings(mc) {
    const P = mc.plan, out = [], Z = CBZ.zoning || null;
    for (const b of P.blocks || []) {
      if (!b || ![b.x0, b.x1, b.z0, b.z1].every(isFinite)) continue;
      if (b.market) continue;                      // (walked hall by hall: P.walks, below)
      const sw = b.sw > 0 ? b.sw : 3;
      if (b.x1 - b.x0 < 2 * sw + 4 || b.z1 - b.z0 < 2 * sw + 4) continue;
      const kind = METRO_USE[b.use] || "residential";
      const m = Object.assign({}, USE[kind]);
      const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
      let I = b.L != null && isFinite(b.L) ? b.L : 0.6;
      if (Z && Z.intensityAt) { try { I = Math.max(I * 0.8, Z.intensityAt(cx, cz)); } catch (e) {} }
      out.push({ x0: b.x0 + sw / 2, x1: b.x1 - sw / 2, z0: b.z0 + sw / 2, z1: b.z1 - sw / 2, hw: Math.max(0.6, sw / 2 - 0.2),
        mix: m, base: m.base, I: clamp(I, 0, 1), blk: b, office: kind === "core" || kind === "industrial", kind: kind });
    }
    // a market's walks (city/market_square.js): a ring round each hall, inside the block and on its pavement
    for (const w of P.walks || []) out.push({ x0: w.x0, x1: w.x1, z0: w.z0, z1: w.z1, hw: w.hw, mix: Object.assign({}, USE[w.use]), base: USE[w.use].base, I: 1, stands: w.stands, office: false, kind: w.use });
    // a block facing a park: the leisure walk
    for (const k of P.parks || []) {
      if (![k.x0, k.x1, k.z0, k.z1].every(isFinite)) continue;
      for (const g of out) {
        if (g.x1 < k.x0 - 14 || g.x0 > k.x1 + 14 || g.z1 < k.z0 - 14 || g.z0 > k.z1 + 14) continue;
        g.mix.l += 0.7; g.base = Math.max(g.base, 0.1);
      }
    }
    return out;
  }

  // a coarse grid of items by bounding box (number keys; works at any world offset)
  function gkey(i, j) { return (i + 32768) * 65536 + (j + 32768); }
  function fileBox(map, C, x0, x1, z0, z1, id) {
    const i0 = Math.floor(x0 / C), i1 = Math.floor(x1 / C), j0 = Math.floor(z0 / C), j1 = Math.floor(z1 / C);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = gkey(i, j); let l = map.get(k); if (!l) map.set(k, l = []); l.push(id);
    }
  }

  const MAXCROSS = 36;
  function buildSite(key, src, rings, opts) {
    const nR = rings.length, nN = nR * 4;
    const nx = new Float32Array(nN), nz = new Float32Array(nN), nadj = new Int32Array(nN * 4).fill(-1);
    const rgrid = new Map(), RC = 32;
    for (let r = 0; r < nR; r++) {
      const g = rings[r];
      nx[r * 4] = g.x0; nz[r * 4] = g.z0; nx[r * 4 + 1] = g.x1; nz[r * 4 + 1] = g.z0;
      nx[r * 4 + 2] = g.x1; nz[r * 4 + 2] = g.z1; nx[r * 4 + 3] = g.x0; nz[r * 4 + 3] = g.z1;
      fileBox(rgrid, RC, g.x0, g.x1, g.z0, g.z1, r);
    }
    const EA = [], EB = [], EK = [], EX = [], ER = [];
    function slot(n) { for (let k = 0; k < 4; k++) if (nadj[n * 4 + k] < 0) return k; return -1; }
    function addEdge(a, b, kind, axis, ring) {
      const sa = slot(a), sb = slot(b);
      if (sa < 0 || sb < 0) return -1;
      const e = EA.length;
      EA.push(a); EB.push(b); EK.push(kind); EX.push(axis); ER.push(ring);
      nadj[a * 4 + sa] = e; nadj[b * 4 + sb] = e;
      return e;
    }
    for (let r = 0; r < nR; r++) for (let c = 0; c < 4; c++) addEdge(r * 4 + c, r * 4 + ((c + 1) & 3), 0, 0, r);
    // CROSSINGS: an east corner to the nearest west corner across the street
    // (same z), a z1 corner to the nearest z0 corner (same x), never through
    // another block
    const ngrid = new Map(), NC = 8;
    for (let n = 0; n < nN; n++) fileBox(ngrid, NC, nx[n], nx[n], nz[n], nz[n], n);
    function clearLine(ax, az, bx, bz, ra, rb) {
      const x0 = Math.min(ax, bx), x1 = Math.max(ax, bx), z0 = Math.min(az, bz), z1 = Math.max(az, bz);
      let ok = true;
      const i0 = Math.floor(x0 / RC), i1 = Math.floor(x1 / RC), j0 = Math.floor(z0 / RC), j1 = Math.floor(z1 / RC);
      for (let i = i0; i <= i1 && ok; i++) for (let j = j0; j <= j1 && ok; j++) {
        const l = rgrid.get(gkey(i, j)); if (!l) continue;
        for (let k = 0; k < l.length; k++) {
          const r = l[k]; if (r === ra || r === rb) continue;
          const g = rings[r];
          if (x1 > g.x0 + 0.5 && x0 < g.x1 - 0.5 && z1 > g.z0 + 0.5 && z0 < g.z1 - 0.5) { ok = false; break; }
        }
      }
      return ok;
    }
    function crossFrom(i, alongX) {
      const r = i >> 2;
      let best = -1, bd = 1e9;
      const i0 = alongX ? Math.floor((nx[i] + 3) / NC) : Math.floor((nx[i] - 2) / NC);
      const i1 = alongX ? Math.floor((nx[i] + MAXCROSS) / NC) : Math.floor((nx[i] + 2) / NC);
      const j0 = alongX ? Math.floor((nz[i] - 2) / NC) : Math.floor((nz[i] + 3) / NC);
      const j1 = alongX ? Math.floor((nz[i] + 2) / NC) : Math.floor((nz[i] + MAXCROSS) / NC);
      for (let a = i0; a <= i1; a++) for (let b = j0; b <= j1; b++) {
        const l = ngrid.get(gkey(a, b)); if (!l) continue;
        for (let k = 0; k < l.length; k++) {
          const j = l[k]; if ((j >> 2) === r) continue;
          const cj = j & 3;
          if (alongX ? (cj !== 0 && cj !== 3) : (cj !== 0 && cj !== 1)) continue;
          const off = alongX ? Math.abs(nz[j] - nz[i]) : Math.abs(nx[j] - nx[i]);
          const d = alongX ? nx[j] - nx[i] : nz[j] - nz[i];
          if (off > 2 || d < 3 || d > MAXCROSS) continue;
          if (d < bd) { bd = d; best = j; }
        }
      }
      if (best >= 0 && clearLine(nx[i], nz[i], nx[best], nz[best], r, best >> 2)) addEdge(i, best, 1, alongX ? 1 : 2, -1);
    }
    for (let i = 0; i < nN; i++) {
      const c = i & 3;
      if (c === 1 || c === 2) crossFrom(i, true);
      if (c === 2 || c === 3) crossFrom(i, false);
    }
    return finishSite(key, src, rings, nx, nz, nadj, EA, EB, EK, EX, ER, { metro: !!(opts && opts.metro), rgrid: rgrid, RC: RC });
  }
  // THE NETWORK ITSELF: corners, straight ways between them (ek 0 a pavement, 1 a
  // crossing), and what each pavement is for. Blocks make one above; a town whose
  // streets are not blocks brings its own (siteForTown).
  function finishSite(key, src, rings, nx, nz, nadj, EA, EB, EK, EX, ER, o) {
    const nN = nx.length, nE = EA.length;
    let minX = 1e18, maxX = -1e18, minZ = 1e18, maxZ = -1e18;
    for (let n = 0; n < nN; n++) { if (nx[n] < minX) minX = nx[n]; if (nx[n] > maxX) maxX = nx[n]; if (nz[n] < minZ) minZ = nz[n]; if (nz[n] > maxZ) maxZ = nz[n]; }
    const site = {
      key: key, src: src, rings: rings, nN: nN, nE: nE, nx: nx, nz: nz, nadj: nadj,
      ea: Int32Array.from(EA), eb: Int32Array.from(EB), ek: Uint8Array.from(EK), eaxis: Uint8Array.from(EX), ering: Int32Array.from(ER),
      elen: new Float32Array(nE), etx: new Float32Array(nE), etz: new Float32Array(nE), ehw: new Float32Array(nE),
      edens: new Float32Array(nE), eyS: new Array(nE),
      eHead: new Int32Array(nE).fill(-1), nwait: new Uint8Array(nN),
      obsS: new Int32Array(nE), obsN: new Uint16Array(nE), obsU: null, obsV: null, obsR: null,
      egrid: new Map(), EC: 48, rgrid: o.rgrid || null, RC: o.RC || 32,
      spots: [], sgrid: new Map(), fields: new Map(),
      minX: minX, maxX: maxX, minZ: minZ, maxZ: maxZ, densH: -99, crossings: 0, metro: !!o.metro,
    };
    for (let e = 0; e < nE; e++) {
      const a = site.ea[e], b = site.eb[e];
      const dx = nx[b] - nx[a], dz = nz[b] - nz[a], L = Math.hypot(dx, dz) || 1;
      site.elen[e] = L; site.etx[e] = dx / L; site.etz[e] = dz / L;
      site.ehw[e] = site.ek[e] === 1 ? 1.4 : rings[site.ering[e]].hw;
      if (site.ek[e] === 1) site.crossings++;
      fileBox(site.egrid, site.EC, Math.min(nx[a], nx[b]), Math.max(nx[a], nx[b]), Math.min(nz[a], nz[b]), Math.max(nz[a], nz[b]), e);
    }
    return site;
  }
  function other(site, e, n) { return site.ea[e] === n ? site.eb[e] : site.ea[e]; }
  // edge point at distance u from its start, v metres to its right
  function eX(site, e, u, v) { return site.nx[site.ea[e]] + site.etx[e] * u - site.etz[e] * v; }
  function eZ(site, e, u, v) { return site.nz[site.ea[e]] + site.etz[e] * u + site.etx[e] * v; }
  function groundY(x, z) {
    const A = onIsles() ? isleArena() : arena();
    if (A && A.groundHeightAt) { try { const y = +A.groundHeightAt(x, z); if (isFinite(y)) return y; } catch (e) {} }
    if (CBZ.floorAt) { try { const y = +CBZ.floorAt(x, z); if (isFinite(y)) return y; } catch (e) {} }
    return 0;
  }
  // the ground along a pavement, sampled every ~12 m the first time anyone
  // walks it (a long metro block on a hill is not a straight line)
  function edgeY(site, e, u) {
    let s = site.eyS[e];
    const L = site.elen[e];
    if (!s) {
      const n = Math.max(1, Math.ceil(L / 12));
      s = site.eyS[e] = new Float32Array(n + 1);
      for (let k = 0; k <= n; k++) { const uu = L * k / n; s[k] = groundY(eX(site, e, uu, 0), eZ(site, e, uu, 0)); }
    }
    const t = clamp(u / L, 0, 1) * (s.length - 1), i = Math.min(s.length - 2, Math.floor(t));
    if (i < 0) return s[0];
    const f = t - i;
    return s[i] * (1 - f) + s[i + 1] * f;
  }
  // project (x,z) on edge e: {u, v}
  const _pr = { u: 0, v: 0 };
  function project(site, e, x, z) {
    const a = site.ea[e], dx = x - site.nx[a], dz = z - site.nz[a];
    _pr.u = dx * site.etx[e] + dz * site.etz[e];
    _pr.v = -dx * site.etz[e] + dz * site.etx[e];
    return _pr;
  }
  // the nearest SIDE edge to (x,z) within maxD: {e, u, v} or null
  function nearestSide(site, x, z, maxD) {
    const C = site.EC;
    let best = -1, bd = maxD, bu = 0, bv = 0;
    for (let i = Math.floor((x - maxD) / C); i <= Math.floor((x + maxD) / C); i++) for (let j = Math.floor((z - maxD) / C); j <= Math.floor((z + maxD) / C); j++) {
      const l = site.egrid.get(gkey(i, j)); if (!l) continue;
      for (let k = 0; k < l.length; k++) {
        const e = l[k]; if (site.ek[e] !== 0) continue;
        const p = project(site, e, x, z);
        const u = clamp(p.u, 0, site.elen[e]);
        const d = Math.hypot(p.u - u, p.v);
        if (d < bd) { bd = d; best = e; bu = u; bv = p.v; }
      }
    }
    return best >= 0 ? { e: best, u: bu, v: bv, d: bd } : null;
  }

  // ---- the obstacles on each pavement, binned per edge (lamps, trees, bins...)
  const PROP_R = { lamp: 0.25, tree: 0.55, hydrant: 0.25, mailbox: 0.35, bin: 0.35, newsbox: 0.35, meter: 0.15, bench: 0.95,
    busstop: 0.35, bikerack: 0.65, patio: 1.0, propane: 0.4, cart: 0.55, sign: 0.15 };
  function binObstacles(site, props) {
    const per = [];
    for (let e = 0; e < site.nE; e++) per.push(null);
    for (const p of props) {
      if (!p || !isFinite(p.x) || !isFinite(p.z)) continue;
      const r = p.r > 0 ? p.r : PROP_R[p.type]; if (r == null) continue;
      const q = nearestSide(site, p.x, p.z, 3);
      if (!q) continue;
      if (Math.abs(q.v) > site.ehw[q.e] + r) continue;
      (per[q.e] || (per[q.e] = [])).push(q.u, q.v, r);
    }
    let n = 0;
    for (let e = 0; e < site.nE; e++) if (per[e]) n += per[e].length / 3;
    site.obsU = new Float32Array(n); site.obsV = new Float32Array(n); site.obsR = new Float32Array(n);
    let k = 0;
    for (let e = 0; e < site.nE; e++) {
      site.obsS[e] = k;
      const L = per[e]; if (!L) continue;
      for (let i = 0; i < L.length; i += 3) { site.obsU[k] = L[i]; site.obsV[k] = L[i + 1]; site.obsR[k] = L[i + 2]; k++; }
      site.obsN[e] = L.length / 3;
    }
  }

  // ---- ACTIVITY SPOTS: doors, shop fronts, bus stops, benches
  // spot: {type, e, u, x, z, ex, ez (out of the building), tx, tz (along the
  // facade), shop, office, cap, occ}
  function addSpot(site, s) {
    s.occ = 0; s.id = site.spots.length;
    site.spots.push(s);
    fileBox(site.sgrid, 48, s.x, s.x, s.z, s.z, s.id);
  }
  function arenaSpots(site, A) {
    // doors (world.js lots carry the building's door: {x, z, nx, nz}, n into the room)
    const lots = (A.lots || []).slice();
    if (A.annex && A.annex.lots) for (const l of A.annex.lots) lots.push(l);
    for (const lot of lots) {
      // THE DOOR IN THE WALL. The record is a point 1.6 m inside it (buildings.js doorPt): measured from that, whoever
      // smoked, queued or talked at a shop's door stood in its front wall or behind the glass
      const b = lot && lot.building, d0 = b && b.door, d = d0 && isFinite(d0.x) && CBZ.cityLotFront ? CBZ.cityLotFront(lot) : null;
      if (!d) continue;
      const ex = d.ox, ez = d.oz;
      const q = nearestSide(site, d.x + ex * 3, d.z + ez * 3, 12);
      if (!q) continue;
      // the side must face the door: its road side (-v) points along the door's outside
      const rx = -site.etz[q.e], rz = site.etx[q.e];
      if (-(rx * ex + rz * ez) < 0.6) continue;
      const p = project(site, q.e, d.x, d.z);
      const kd = p.v;
      if (kd < 0.3 || kd > 11) continue;
      const sk = b.shop && b.shop.kind || null;
      let office = false;
      if (A.officeLot) { try { office = !!A.officeLot(lot); } catch (e) {} }
      addSpot(site, { type: "door", e: q.e, u: clamp(p.u, 0.5, site.elen[q.e] - 0.5), x: d.x + ex * 0.35, z: d.z + ez * 0.35,
        ex: ex, ez: ez, tx: -ez, tz: ex, kd: kd, shop: sk, office: office, home: !sk && !office || !!b.motelOf, motel: !!b.motelOf, cap: 1 });
    }
    // bus stops and benches on the pavement (props.js streetProps / propuse.js seats)
    for (const p of A.streetProps || []) {
      if (!p || p.type !== "busstop" || !isFinite(p.x)) continue;
      const q = nearestSide(site, p.x, p.z, 4);
      if (!q) continue;
      addSpot(site, { type: "bus", e: q.e, u: clamp(q.u, 1, site.elen[q.e] - 1), x: p.x, z: p.z, cap: 3 });
    }
    benchSpots(site);
  }
  function benchSpots(site) {
    const seats = CBZ.propSeats || [];
    for (const s of seats) {
      if (!s || s.kind !== "bench" || !isFinite(s.x)) continue;
      if (s.x < site.minX - 6 || s.x > site.maxX + 6 || s.z < site.minZ - 6 || s.z > site.maxZ + 6) continue;
      const q = nearestSide(site, s.x, s.z, 2.6);
      if (!q) continue;
      addSpot(site, { type: "bench", e: q.e, u: clamp(q.u, 0.5, site.elen[q.e] - 0.5), x: s.x, z: s.z, seat: s, cap: 1 });
    }
  }
  // shop fronts (no door record: a metro facade, or a long downtown side):
  // every ~24 m of a busy pavement, at the building edge of the footway
  function frontSpots(site) {
    for (let e = 0; e < site.nE; e++) {
      if (site.ek[e] !== 0) continue;
      const g = site.rings[site.ering[e]], m = g.mix;
      if (g.stands) continue;                      // (a market's fronts are its stalls: standSpots)
      if (m.s + m.n + m.o < 0.45 || g.base < 0.09) continue;
      const L = site.elen[e], hw = site.ehw[e];
      for (let u = 8; u < L - 6; u += 24) {
        const v = hw - 0.3;
        addSpot(site, { type: "front", e: e, u: u, x: eX(site, e, u, v), z: eZ(site, e, u, v),
          ex: site.etz[e], ez: -site.etx[e], tx: site.etx[e], tz: site.etz[e], room: hw, shop: m.s > 0.3 ? "shop" : null,
          office: m.o > 0.4, night: m.n > 0.3, cap: 1 });
      }
    }
  }

  // a market's stalls: people stop at them, look and queue; and between its halls there are no lights to wait for
  function standSpots(site) {
    for (const g of site.rings) for (const w of g.stands || []) for (const o of [-1, 1]) {
      const q = nearestSide(site, w.x + o * 5.5, w.z, 3); if (!q) continue;
      const e = q.e, v = site.ehw[e] - 0.3, food = w.shop === "food";
      addSpot(site, { type: "front", e: e, u: q.u, x: eX(site, e, q.u, v), z: eZ(site, e, q.u, v), ex: site.etz[e], ez: -site.etx[e], tx: site.etx[e], tz: site.etz[e], room: site.ehw[e], shop: food && o > 0 ? "food" : "shop", office: false, night: false, cap: 1 });
    }
    for (let e = 0; e < site.nE; e++) if (site.ek[e] === 1 && site.rings[site.ea[e] >> 2].stands && site.rings[site.eb[e] >> 2].stands) (site.eFree || (site.eFree = new Uint8Array(site.nE)))[e] = 1;
  }

  function siteForArena(A) {
    const rings = arenaRings(A);
    if (!rings.length) return null;
    // Juniper's original grid already has downtown densities. Its outer streets (town_walks) have their own.
    const profile = CBZ.frontier?.populationOf?.("Juniper");
    if (profile) for (const ring of rings) { ring.mix.profile = profile; ring.base *= 1.25; }
    const s = buildSite("arena", A, rings, null);
    // A CROSSING WITH NO LIGHTS (the back lane's STOP junctions, world.js
    // it.noSignal): walkers look and cross there; there is no walk phase to
    // wait for. (They used to stand at the lane mouth for a green that the
    // lane's traffic never got.)
    if (A.nearestIntersection) {
      s.eFree = new Uint8Array(s.nE);
      for (let e = 0; e < s.nE; e++) {
        if (s.ek[e] !== 1) continue;
        const a = s.ea[e], b = s.eb[e], mx = (s.nx[a] + s.nx[b]) / 2, mz = (s.nz[a] + s.nz[b]) / 2;
        const it = A.nearestIntersection(mx, mz);
        if (it && it.noSignal && Math.abs(it.x - mx) < 24 && Math.abs(it.z - mz) < 24) s.eFree[e] = 1;
      }
    }
    binObstacles(s, A.streetProps || []);
    arenaSpots(s, A);
    frontSpots(s);
    return s;
  }
  function siteForMetro(mc) {
    const rings = metroRings(mc);
    if (!rings.length) return null;
    const s = buildSite("metro:" + (mc.id || mc.name), mc.plan, rings, { metro: true });
    const props = [];
    for (const t of mc.plan.trees || []) if (t && isFinite(t.x)) props.push({ x: t.x, z: t.z, type: "tree" });
    binObstacles(s, props);
    benchSpots(s);
    frontSpots(s);
    standSpots(s);
    return s;
  }

  /* ---- AN ISLAND TOWN (mode "archipelago"): the island's streets
     (world/island_town.js roads: straight runs, axis-aligned, 3.5 m half
     carriageway, the footway 3.5-5.5 m off the centre line) close into
     BLOCKS, and a block's footway is a ring exactly like a downtown lot's:
     the pavement 4.5 m off each of the four streets round it. A block is a
     rectangle whose four sides are street and that no street runs right
     across (a stub into it is a cul-de-sac, the block stands). Smallest
     first, no two overlapping. What the people are doing there comes from
     the buildings on the block (world/island_people.js's lots: their trade,
     their district), and their doors are its door spots. A small town is
     not a downtown: ISLE_K thins the city's per-metre densities. */
  const ISLE_K = 0.6, ISLE_SW = 4.5;
  const ISLE_USE = { core: "core", commercial: "commercial", industrial: "industrial", projects: "projects", residential: "residential" };
  function isleRings(A) {
    const T = CBZ.islandTown && CBZ.islandTown.of ? CBZ.islandTown.of(A) : null;
    const roads = (T && T.roads) || [];
    if (!roads.length) return [];
    const V = [], H = [];
    for (const r of roads) (r.vertical ? V : H).push({ f: r.vertical ? r.x : r.z, a: (r.vertical ? r.z : r.x) - r.len / 2, b: (r.vertical ? r.z : r.x) + r.len / 2 });
    const lines = function (L) {
      const fs = L.map(function (q) { return q.f; }).sort(function (a, b) { return a - b; });
      const out = [];
      for (const f of fs) if (!out.length || f - out[out.length - 1] > 1.5) out.push(f);
      return out;
    };
    const xs = lines(V), zs = lines(H);
    const covered = function (L, f, a, b) {
      for (const q of L) if (Math.abs(q.f - f) < 1.5 && q.a <= a + 2.5 && q.b >= b - 2.5) return true;
      return false;
    };
    const across = function (L, lo, hi, a, b) {
      for (const q of L) if (q.f > lo + 1.5 && q.f < hi - 1.5 && q.a <= a + 2.5 && q.b >= b - 2.5) return true;
      return false;
    };
    const cand = [];
    for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) {
      const x0 = xs[i], x1 = xs[j];
      if (x1 - x0 < 16) continue;
      if (x1 - x0 > 240) break;
      for (let k = 0; k < zs.length; k++) for (let l = k + 1; l < zs.length; l++) {
        const z0 = zs[k], z1 = zs[l];
        if (z1 - z0 < 16) continue;
        if (z1 - z0 > 240) break;
        if (!covered(H, z0, x0, x1) || !covered(H, z1, x0, x1) || !covered(V, x0, z0, z1) || !covered(V, x1, z0, z1)) continue;
        if (across(V, x0, x1, z0, z1) || across(H, z0, z1, x0, x1)) continue;
        cand.push({ x0: x0, x1: x1, z0: z0, z1: z1, area: (x1 - x0) * (z1 - z0) });
      }
    }
    cand.sort(function (a, b) { return a.area - b.area; });
    const PA = CBZ.islandPeople && CBZ.islandPeople.arenaOf ? CBZ.islandPeople.arenaOf(A) : null;
    const lots = (PA && PA.all) || [];
    const out = [];
    for (const c of cand) {
      let hit = false;
      for (const o of out) if (c.x0 < o.bx1 - 1 && c.x1 > o.bx0 + 1 && c.z0 < o.bz1 - 1 && c.z1 > o.bz0 + 1) { hit = true; break; }
      if (hit) continue;
      // the buildings on the block: what its pavement is for
      const dk = {};
      let shops = 0, food = 0, office = 0, homes = 0, night = 0, n = 0;
      for (const l of lots) {
        if (!(l.cx > c.x0 && l.cx < c.x1 && l.cz > c.z0 && l.cz < c.z1)) continue;
        n++;
        const kd = (l.district && l.district.kind) || "residential";
        dk[kd] = (dk[kd] | 0) + 1;
        if (l.kind === "home") homes++;
        else if (l.kind === "food") { food++; shops++; }
        else if (l.kind === "office" || l.kind === "bank" || l.kind === "cityhall") office++;
        else if (l.kind === "hotel") night++;
        else shops++;
      }
      let kind = "residential", bn = -1;
      for (const k in dk) if (dk[k] > bn) { bn = dk[k]; kind = k; }
      kind = ISLE_USE[kind] || "residential";
      const m = Object.assign({}, USE[kind]);
      if (shops) m.s += Math.min(0.6, 0.12 * shops) + (food ? 0.1 : 0);
      if (office) m.o += Math.min(0.5, 0.15 * office);
      if (night) m.n += 0.2;
      const busy = n ? (shops + office) / n : 0;
      const I = clamp(0.35 + busy * 0.65 + (kind === "core" ? 0.15 : 0), 0.25, 1);
      out.push({ x0: c.x0 + ISLE_SW, x1: c.x1 - ISLE_SW, z0: c.z0 + ISLE_SW, z1: c.z1 - ISLE_SW, hw: 0.85, mix: m,
        base: m.base * ISLE_K * (n ? 1 : 0.4), I: I, office: office > 0, kind: kind, bx0: c.x0, bx1: c.x1, bz0: c.z0, bz1: c.z1 });
    }
    return out;
  }
  /* WHAT STANDS ON AN ISLAND'S FOOTWAY, in the city's prop shape ({x, z,
     type}): the street lights and the kerb's sign posts (world/island_roads.js),
     every tree (binObstacles keeps only those on a pavement), and the town's
     dressing (world/island_dressing.js): its benches, bins, hydrants and
     mailboxes, and everything else it gave a collider (the square's lanterns,
     planters, bollards, sign posts, utility poles). */
  const ISLE_TAG = { bench: "bench", bin: "bin", bollard: "meter", lamp: "lamp", planter: "planter", pole: "lamp", signpost: "sign" };
  function isleProps(A) {
    const out = [], I = A.island || {}, D = A.dressing || {};
    for (const l of I.streetLights || []) out.push({ x: l.x, z: l.z, type: "lamp" });
    for (const p of I.streetPosts || []) out.push({ x: p.x, z: p.z, type: p.kind === "barricade" ? "bikerack" : "sign" });
    for (const t of A.flammable || []) if (t && !t.collider) out.push({ x: t.x, z: t.z, type: "tree" });
    for (const h of D.hydrants || []) out.push({ x: h.x, z: h.z, type: "hydrant" });
    for (const m of D.mailboxes || []) out.push({ x: m.x, z: m.z, type: "mailbox" });
    for (const c of D.colliders || []) {
      const ty = c && ISLE_TAG[c.dressing];
      if (!ty) continue;
      const x = (c.minX + c.maxX) / 2, z = (c.minZ + c.maxZ) / 2;
      if (ty === "planter") { out.push({ x: x, z: z, type: "planter", r: Math.max(c.maxX - c.minX, c.maxZ - c.minZ) / 2 }); continue; }
      out.push({ x: x, z: z, type: ty });
    }
    return out;
  }
  function siteForIsle(A) {
    const rings = isleRings(A);
    if (!rings.length) return null;
    const s = buildSite("isle", A, rings, null);
    binObstacles(s, isleProps(A));
    // the doors: every island building on a ring's pavement
    const PA = CBZ.islandPeople && CBZ.islandPeople.arenaOf ? CBZ.islandPeople.arenaOf(A) : null;
    for (const l of (PA && PA.all) || []) {
      const d = l.building && l.building.door;
      if (!d || !isFinite(d.x) || !isFinite(d.nx)) continue;
      const ex = -d.nx, ez = -d.nz;                  // (island_people's lots carry the inward normal)
      const q = nearestSide(s, d.x + ex * 3, d.z + ez * 3, 12);
      if (!q) continue;
      const rx = -s.etz[q.e], rz = s.etx[q.e];
      if (-(rx * ex + rz * ez) < 0.6) continue;
      const p = project(s, q.e, d.x, d.z);
      if (p.v < 0.3 || p.v > 14) continue;
      const home = l.kind === "home", office = l.kind === "office" || l.kind === "bank" || l.kind === "cityhall";
      addSpot(s, { type: "door", e: q.e, u: clamp(p.u, 0.5, s.elen[q.e] - 0.5), x: d.x + ex * 0.35, z: d.z + ez * 0.35,
        ex: ex, ez: ez, tx: -ez, tz: ex, kd: p.v, shop: home || office ? null : (l.kind === "food" ? "food" : "shop"), office: office, home: home, cap: 1, lot: l });
    }
    benchSpots(s);
    frontSpots(s);
    return s;
  }

  /* ---- A TOWN WITH STREETS AND NO BLOCKS (CBZ.walkTowns: src/frontier/town_walks.js).
     It brings its pavements, its crossings (no lights out there: look, and go) and its
     doors. What stands on the pavement is whatever has a collider there now: a town's
     things come up with its parcels, so they are looked at again when more of them have. */
  function siteForTown(T) {
    const W = T.walks && T.walks();
    if (!W || !W.edges.length) return null;
    const nN = W.nodes.length, nx = new Float32Array(nN), nz = new Float32Array(nN), nadj = new Int32Array(nN * 4).fill(-1), fill = new Uint8Array(nN);
    for (let n = 0; n < nN; n++) { nx[n] = W.nodes[n][0]; nz[n] = W.nodes[n][1]; }
    const EA = [], EB = [], EK = [], EX = [], ER = [];
    for (const [a, b, kind, ring] of W.edges) {
      if (fill[a] > 3 || fill[b] > 3) continue;
      const e = EA.length;
      EA.push(a); EB.push(b); EK.push(kind); EX.push(kind ? 1 : 0); ER.push(ring);
      nadj[a * 4 + fill[a]++] = e; nadj[b * 4 + fill[b]++] = e;
    }
    const s = finishSite(T.key, T, W.rings, nx, nz, nadj, EA, EB, EK, EX, ER, {});
    s.eFree = new Uint8Array(s.nE).fill(1); s.town = T; s.nCol = -1;
    for (const d of W.doors) {
      const q = nearestSide(s, d.x + d.nx * 2, d.z + d.nz * 2, 16);
      if (!q) continue;
      const rx = -s.etz[q.e], rz = s.etx[q.e], p = project(s, q.e, d.x, d.z), kd = Math.abs(p.v);
      if (Math.abs(rx * d.nx + rz * d.nz) < 0.6 || kd > 24) continue;
      addSpot(s, { type: "door", e: q.e, u: clamp(p.u, 0.5, s.elen[q.e] - 0.5), x: d.x + d.nx * 0.35, z: d.z + d.nz * 0.35,
        ex: d.nx, ez: d.nz, tx: -d.nz, tz: d.nx, kd: kd, shop: d.home ? null : d.kind, office: false, home: d.home, cap: 1, name: d.name, hours: d.hours || null, busy: d.busy || null });
    }
    // the motel, from the road
    const FR = CBZ.frontier; for (const m of (FR && FR.motels) || []) if (m.town === T.id) {
      const x = m.x + m.nx * 16.6, z = m.z + m.nz * 16.6, q = nearestSide(s, x, z, 26); if (!q) continue; const u = clamp(q.u, 0.5, s.elen[q.e] - 0.5);
      addSpot(s, { type: "door", e: q.e, u: u, x: eX(s, q.e, u, s.ehw[q.e] * 0.9), z: eZ(s, q.e, u, s.ehw[q.e] * 0.9), ex: m.nx, ez: m.nz, tx: -m.nz, tz: m.nx, kd: 1, shop: null, office: false, home: true, motel: true, cap: 3, name: "the motel", hours: null, busy: null });
    }
    // places of its own: people stand about there while it has something on (`busy`), by a gate if there is one
    // (its benches are not the crowd's: the same people sit on them every day, src/frontier/street.js)
    for (const p of W.places || []) {
      const q = nearestSide(s, p.gate ? p.gate[0] : p.x, p.gate ? p.gate[1] : p.z, 26);
      if (q) addSpot(s, { type: p.type || "place", e: q.e, u: clamp(q.u, 0.5, s.elen[q.e] - 0.5), x: p.x, z: p.z, y: groundY(p.x, p.z), gate: p.gate || null, inn: p.inn || null, cap: p.cap || 1, name: p.name, busy: p.busy || null });
    }
    townProps(s);
    return s;
  }
  function townProps(s) {
    const L = CBZ.colliders || [], out = [];
    s.nCol = L.length;
    for (let i = 0; i < L.length; i++) {
      const c = L[i];
      if (!c || c.maxX < s.minX || c.minX > s.maxX || c.maxZ < s.minZ || c.minZ > s.maxZ) continue;
      const w = c.maxX - c.minX, d = c.maxZ - c.minZ;
      if (w > 3.2 || d > 3.2 || (c.y0 != null && c.y0 > 1.6) || (c.y1 != null && c.y1 < 0.25)) continue;      // (a house is no obstacle on a pavement: the pavement goes round it)
      out.push({ x: (c.minX + c.maxX) / 2, z: (c.minZ + c.maxZ) / 2, r: Math.max(0.12, Math.max(w, d) / 2) });
    }
    // a car somebody has left on the pavement: they walked through it
    let n = 0;
    for (const c of CBZ.cityCars || []) {
      if (!c || !c.pos || !(c._propParked || c._kerbParked) || c.player || c.pos.x < s.minX || c.pos.x > s.maxX || c.pos.z < s.minZ || c.pos.z > s.maxZ) continue;
      // (as big as the store takes it to be, which lets nobody into it: with a common car's width somebody walked against a truck for good)
      const q = ST.footprint(c, _foot), hw = q && q.hw > 0 ? q.hw : 0.95, hl = Math.max(hw, q && q.hl > 0 ? q.hl : 2.4), h = c.heading || 0, m = Math.max(1, Math.ceil((hl - hw) / hw)); n++;
      for (let k = -m; k <= m; k++) { const a = (hl - hw) * k / m; out.push({ x: c.pos.x + Math.sin(h) * a, z: c.pos.z + Math.cos(h) * a, r: hw + 0.2 }); }
    }
    s.nCar = n;
    binObstacles(s, out);
  }
  const _foot = {};
  function parkedIn(s) { let n = 0; for (const c of CBZ.cityCars || []) if (c && c.pos && (c._propParked || c._kerbParked) && !c.player && c.pos.x > s.minX && c.pos.x < s.maxX && c.pos.z > s.minZ && c.pos.z < s.maxZ) n++; return n; }

  // ---- the hour on every pavement
  function refreshDensity(site, h) {
    const mul = (CFG.STREET_DENSITY > 0 ? +CFG.STREET_DENSITY : 1) * (SHELTER ? 0.02 : 1);
    for (let e = 0; e < site.nE; e++) {
      if (site.ek[e] !== 0) { site.edens[e] = 0; continue; }
      const g = site.rings[site.ering[e]];
      const L = site.elen[e] / 2, gone = CBZ.nukedAt ? Math.min(1, CBZ.nukedAt(eX(site, e, L, 0), eZ(site, e, L, 0)) * 3) : 0;   // (a bomb fell here: nobody new walks in)
      site.edens[e] = clamp(g.base * (0.3 + 0.7 * g.I) * hourFactor(g.mix, h) * mul, 0, 0.8) * (1 - gone);
    }
    // what is on now, and where (a town's doors and places: a queue, a break, school out)
    site.pull = site.on = null;
    for (const s of site.spots) if (s.busy) { const w = s.busy(h) || null; if (s.now && !w) s.last = s.now; s.now = w; if (w) (site.on || (site.on = [])).push(s); if (s.now && s.now.pull) (site.pull || (site.pull = [])).push(s); }
    // the people waiting add to the pavement they wait on
    for (const s of site.spots) if (s.type === "bus") site.edens[s.e] += 0.04 * curve(CURVE.s, h);
    site.densH = h;
  }

  // ================================================================ the store group
  let GS = null;
  function storeGroup() {
    if (GS && !GS.gone) return GS;
    GS = ST.group({ name: "street", kind: "street", who: "pedestrians", mode: "street", cap: BUD.most + 260,
      whole: true, own: true, moving: true, aff: "public", onLife: onLife,
      // the store's hand-over (a round, a blast, a car near the lens): the
      // struck person becomes a real body on that call
      promote: function (r) { return promoteNow(r); } });
    GS.whoIs = function (r) { return mRes[r] || null; };                    // (the dead have names: crowdstore.js)
    return GS;
  }
  function stamp() { return ST.clock(); }

  // ================================================================ groups
  const KIND = { SOLO: 0, COUPLE: 1, FRIENDS: 2, FAMILY: 3, WORK: 4, YOUNG: 5, CHAT: 6, QUEUE: 7, SMOKE: 8, BUS: 9, BENCH: 10, BROWSE: 11 };
  const KIND_NAMES = ["solo", "couple", "friends", "family", "coworkers", "young", "chat", "queue", "smokers", "busstop", "bench", "browse"];
  const MODE = { WALK: 0, WAIT: 1, CROSS: 2, STAND: 3, DOOR_IN: 4, DOOR_OUT: 5, FLEE: 6, HELP: 7, GAZE: 8 };
  const GM = 6;
  const GMAX = BUD.rows + 64;
  const gUsed = new Uint8Array(GMAX), gKind = new Uint8Array(GMAX), gMode = new Uint8Array(GMAX), gN = new Uint8Array(GMAX), gKind0 = new Int8Array(GMAX).fill(-1);
  const gMem = new Int32Array(GMAX * GM).fill(-1), gSer = new Uint32Array(GMAX);
  const gSite = new Int16Array(GMAX), gE = new Int32Array(GMAX).fill(-1), gDir = new Int8Array(GMAX), gS = new Float32Array(GMAX);
  const gSpd = new Float32Array(GMAX), gCur = new Float32Array(GMAX), gT = new Float32Array(GMAX), gT2 = new Float32Array(GMAX);
  const gGX = new Float32Array(GMAX), gGZ = new Float32Array(GMAX), gSpot = new Int32Array(GMAX).fill(-1), gStall = new Uint8Array(GMAX);
  const gGoalN = new Int32Array(GMAX).fill(-1);      // the destination node (its flow field)
  const gX = new Float32Array(GMAX), gZ = new Float32Array(GMAX), gY = new Float32Array(GMAX), gFX = new Float32Array(GMAX), gFZ = new Float32Array(GMAX);
  // gF = the formation's heading (eased round corners), gT = where it is turning to
  const gTX = new Float32Array(GMAX), gTZ = new Float32Array(GMAX);
  const gLat = new Float32Array(GMAX), gFileT = new Float32Array(GMAX), gNext = new Float32Array(GMAX), gLast = new Float32Array(GMAX);
  const gNxE = new Int32Array(GMAX).fill(-1), gPvE = new Int32Array(GMAX).fill(-1), gOnE = new Int32Array(GMAX).fill(-1);
  const gNextE = new Int32Array(GMAX).fill(-1), gWaitN = new Int32Array(GMAX).fill(-1), gPre = new Int32Array(GMAX).fill(-1), gPreE = new Int32Array(GMAX).fill(-1);      // (gPre: where it goes from the end of pavement gPreE, chosen before it is there)
  const gPX = new Float32Array(GMAX), gPZ = new Float32Array(GMAX), gTalk = new Uint8Array(GMAX), gTalkT = new Float32Array(GMAX);
  const gHurtT = new Float32Array(GMAX), gHX = new Float32Array(GMAX), gHZ = new Float32Array(GMAX), gWide = new Float32Array(GMAX), gU0 = new Float32Array(GMAX), gU1 = new Float32Array(GMAX);
  let gHi = 0, gCount = 0, SER = 1;
  const gFree = [];

  // members, by store row
  const CAP = ST.cap();
  const mG = new Int32Array(CAP).fill(-1), mK = new Uint8Array(CAP), mKid = new Uint8Array(CAP);
  const mRes = [];                                   // row -> who of the town he is (city/residents.js key), or null: somebody passing through
  const mLat = new Float32Array(CAP), mFwd = new Float32Array(CAP), mSLat = new Float32Array(CAP), mSFwd = new Float32Array(CAP);
  const mTX = new Float32Array(CAP), mTZ = new Float32Array(CAP), mTY = new Float32Array(CAP), mFace = new Float32Array(CAP);
  const mStand = new Uint8Array(CAP), mWalkClip = new Uint8Array(CAP), mRig = new Int16Array(CAP).fill(-1), mPhone = new Uint8Array(CAP), mLike = new Uint8Array(CAP);
  const mPace = new Float32Array(CAP);

  function allocGroup() {
    let g = gFree.length ? gFree.pop() : (gHi < GMAX ? gHi++ : -1);
    if (g < 0) return -1;
    gUsed[g] = 1; gN[g] = 0; gSer[g] = SER++; gE[g] = -1; gOnE[g] = -1; gSpot[g] = -1; gStall[g] = 0; gFileT[g] = 0;
    gT[g] = 0; gT2[g] = 0; gTalk[g] = 0; gTalkT[g] = 0; gKind0[g] = -1; gHurtT[g] = -99; gWaitN[g] = -1; gPreE[g] = -1; gNext[g] = 0; gLast[g] = CLOCK; gWide[g] = 0;
    for (let k = 0; k < GM; k++) gMem[g * GM + k] = -1;
    gCount++;
    return g;
  }
  function freeGroup(g) {
    if (!gUsed[g]) return;
    leaveEdge(g);
    unwait(g);
    if (gSpot[g] >= 0) { const s = SITES[gSite[g]] && SITES[gSite[g]].spots[gSpot[g]]; if (s) s.occ = Math.max(0, s.occ - 1); gSpot[g] = -1; }
    gUsed[g] = 0; gN[g] = 0; gCount--;
    gFree.push(g);
  }
  // the 1-D spatial hash: groups on each edge (a doubly linked list)
  function enterEdge(g, e) {
    if (gOnE[g] === e) return;
    leaveEdge(g);
    const site = SITES[gSite[g]]; if (!site || e < 0) return;
    gOnE[g] = e; gPvE[g] = -1; gNxE[g] = site.eHead[e];
    if (site.eHead[e] >= 0) gPvE[site.eHead[e]] = g;
    site.eHead[e] = g;
  }
  function leaveEdge(g) {
    const e = gOnE[g]; if (e < 0) return;
    const site = SITES[gSite[g]];
    if (site) {
      if (gPvE[g] >= 0) gNxE[gPvE[g]] = gNxE[g]; else if (site.eHead[e] === g) site.eHead[e] = gNxE[g];
      if (gNxE[g] >= 0) gPvE[gNxE[g]] = gPvE[g];
    }
    gOnE[g] = -1; gNxE[g] = -1; gPvE[g] = -1;
  }
  function unwait(g) {
    const n = gWaitN[g]; if (n < 0) return;
    const site = SITES[gSite[g]]; if (site && site.nwait[n] > 0) site.nwait[n]--;
    gWaitN[g] = -1;
  }
  function members(g, out) {
    out.length = 0;
    for (let k = 0; k < GM; k++) { const r = gMem[g * GM + k]; if (r >= 0) out.push(r); }
    return out;
  }
  function addMember(g, r) {
    for (let k = 0; k < GM; k++) if (gMem[g * GM + k] < 0) { gMem[g * GM + k] = r; mG[r] = g; mK[r] = k; gN[g]++; return true; }
    return false;
  }
  function dropMember(r) {
    const g = mG[r]; if (g < 0) return;
    mG[r] = -1;
    for (let k = 0; k < GM; k++) if (gMem[g * GM + k] === r) { gMem[g * GM + k] = -1; gN[g]--; break; }
    if (gN[g] <= 0) freeGroup(g);
  }
  // the store tells us when one of ours is hurt or killed: they leave the group
  function onLife(r, to) {
    if (mRig[r] >= 0) return;            // a promoted body: the rig pass owns it
    if (to === ST.DEAD && CBZ.cityPopulationDie) { try { CBZ.cityPopulationDie(1); } catch (e) {} }   // the city's headcount
    if (mG[r] >= 0) dropMember(r);
  }

  // ================================================================ looks
  const CASUAL = [0x2c3e5c, 0x6e2b33, 0x33573b, 0xc9a23a, 0x444a52, 0x23262b, 0x8a939c, 0x3a5a7c, 0xe8e6e0, 0x356b9a];
  const BRIGHT = [0xe8e4da, 0xe2574c, 0x4fa3e0, 0xe8c84a, 0xd96bb0];
  const WORKGEAR = [0xe8821a, 0xc6d435, 0x4e453a, 0x5a5e52];
  const PARTY = [0xff2e7a, 0xa44dff, 0x22d4c8, 0xf5e9da, 0x16161a];
  const SUITS = [0x1d2333, 0x2a2d33, 0x16181c, 0x3a3f48, 0x2b3346];
  const PANTS = [0x2a3446, 0x3b3f47, 0x1f2226, 0x4a4036, 0x5a6270, 0x6b6150];
  const JEANS = [0x2d3a52, 0x3a4a66, 0x22293a];
  const YOUNG = [0xe2574c, 0x4fa3e0, 0xe8c84a, 0x7a3fb0, 0x33a37a, 0xe8e6e0, 0x16161a];
  const KIDS = [0xe2574c, 0x4fa3e0, 0xe8c84a, 0xd96bb0, 0x33a37a, 0xf08c2c];
  function lookId(o) {
    const C = CBZ.crowdGPU;
    if (!C || !C.look) return 0;
    try { return C.look(o); } catch (e) { return 0; }
  }
  // what this person wears: who they are (the group's kind), where (the
  // pavement's use), when (the hour)
  // (who: one of the town, city/residents.js. His skin and hair are his own, and his clothes are the same all day)
  function dress(kind, fem, kid, mix, h, who) {
    const was = SEED, f = who ? CBZ.residents.face(who.h, who.i) : null; if (f) SEED = (Math.imul(f.seed, 2654435761) ^ 0x51eec5) >>> 0;
    try { return dressed(kind, fem, kid, f ? mixOf(who.h) : mix, f ? 13 : h, f); } finally { if (f) SEED = was; }
  }
  // skin and hair of one person, of two numbers (entities/heritage.js): dark hair on a dark face, and grey on one head in nine; whose they are, and his cut
  const COLOURS = { skin: 0, hair: 0, heritage: null };
  // (her: known already, a resident by the name on his door)
  function coloursOf(profile, a, b, her) {
    const v = b < 0.89 ? b / 0.89 : 0.5, T = her && CBZ.heritageLook ? CBZ.heritageLook(her, a, v, true) : profile || !CBZ.townLook ? null : CBZ.townLook(a, v, true); if (T) profile = null;
    COLOURS.skin = profile ? profile.skin(a) : T ? T.skin : 0xba8b6f; COLOURS.hair = b >= 0.89 ? (b < 0.96 ? 0x55524e : 0xb9b1a6) : profile ? profile.hair(b / 0.89) : T ? T.hair : 0x1a1410;
    if (profile && b < 0.89 && CBZ.cityHairColorFor) COLOURS.hair = CBZ.cityHairColorFor(COLOURS.hair, COLOURS.skin, (b * 37) % 1);
    COLOURS.heritage = T ? T.heritage : CBZ.heritageLike ? CBZ.heritageLike(COLOURS.skin, COLOURS.hair, Math.floor(a * 65536)) : null;
    return COLOURS;
  }
  function cutOf(fem, kid, a, b) {
    return CBZ.hairPick ? CBZ.hairPick({ heritage: COLOURS.heritage, skin: COLOURS.skin, fem: fem, age: kid ? 9 : b >= 0.96 ? 70 : b >= 0.89 ? 57 : 32, roll: Math.floor(a * 65536) ^ Math.floor(b * 65536) << 15 }) : null;
  }
  function dressed(kind, fem, kid, mix, h, f) {
    // Visitors use this street's mix, residents keep their own even when dressed at home.
    // Keep the same two random draws for anonymous walkers and none for named residents.
    const profile = f ? f.profile : mix.profile, a = f ? f.a : rnd(), b = f ? f.b : rnd();
    const skin = coloursOf(profile, a, b, f && f.her).skin, hair = COLOURS.hair, cut = cutOf(fem, kid, a, b), her = COLOURS.heritage;
    if (f) kind = KIND.SOLO;
    let shirt, pants, shoes = rnd() < 0.3 ? 0xd8d8d8 : 0x2b2b2b, sleeve;
    const night = inH(h, 20, 5);
    // (a town's own clothes: its streets say what is worn on them, src/frontier/town_walks.js)
    const wear = !kid && mix.wear;
    if (wear && !(kind === KIND.YOUNG && rnd() < 0.5)) { shirt = pick(wear.s); pants = pick(wear.p); sleeve = rnd() < wear.coat ? shirt : skin; }
    else if (kid) { shirt = pick(KIDS); pants = pick(JEANS); shoes = 0xd8d8d8; sleeve = rnd() < 0.6 ? skin : shirt; }
    else if (kind === KIND.WORK || (kind === KIND.SOLO && mix.o > 0.5 && inH(h, 7, 19) && rnd() < 0.55)) {
      const s = pick(SUITS); shirt = s; pants = rnd() < 0.8 ? s : pick(PANTS); sleeve = s; shoes = rnd() < 0.7 ? 0x16120e : 0x4a2e1c;
      if (fem && rnd() < 0.4) { shirt = pick([0xe8e6e0, 0x8a939c, 0x6e2b33]); sleeve = shirt; }
    } else if (kind === KIND.YOUNG) { shirt = pick(YOUNG); pants = pick(JEANS); sleeve = rnd() < 0.5 ? skin : shirt; shoes = 0xd8d8d8; }
    else if (night && mix.n > 0.3) { shirt = pick(PARTY); pants = rnd() < 0.5 ? 0x16161a : pick(JEANS); sleeve = rnd() < 0.5 ? skin : shirt; }
    else if (mix.o > 0.6 && mix.s < 0.2) { shirt = rnd() < 0.5 ? pick(WORKGEAR) : pick(CASUAL); pants = pick(PANTS); sleeve = shirt; }
    else { shirt = rnd() < 0.25 && mix.s > 0.3 ? pick(BRIGHT) : pick(CASUAL); pants = rnd() < 0.5 ? pick(JEANS) : pick(PANTS); sleeve = rnd() < 0.45 ? skin : shirt; }
    // (a child far off is never the grown woman's body made small)
    return lookId({ build: fem && !kid ? "f" : "m", skin: skin, shirt: shirt, pants: pants, hair: hair, shoes: shoes, sleeve: sleeve, hairStyle: cut, heritage: her });
  }

  // ================================================================ clips
  let CL = null;
  function clips() {
    if (CL) return CL;
    const C = CBZ.crowdGPU;
    const rpm = function (id, d) { const c = C && C.clip ? C.clip(id) : null; return (c && c.radPerM) || d; };
    CL = {
      idle: ST.clip("idle"), walk: ST.clip("walk"), run: ST.clip("run"), sit: ST.clip("sit"),
      talk: ST.clip("talk"), talkWalk: ST.clip("talkWalk"), phone: ST.clip("phone"), phoneWalk: ST.clip("phoneWalk"), readWalk: ST.clip("readWalk"), smoke: ST.clip("smoke"),
      rpm: {}, wait: {},
    };
    for (const w of ["easy", "pocket", "pockets", "folded", "hip", "front", "back"]) CL.wait[w] = ST.clip("wait" + w[0].toUpperCase() + w.slice(1));
    CL.rpm[CL.walk] = rpm("walk", 4.4); CL.rpm[CL.run] = rpm("run", 2.3);
    for (const id of ["talkWalk", "phoneWalk", "readWalk"]) CL.rpm[CL[id]] = rpm(id, CL.rpm[CL.walk]);
    CL.period = {};
    CL.period[CL.idle] = 4; CL.period[CL.sit] = 4; CL.period[CL.talk] = 5.6; CL.period[CL.phone] = 4; CL.period[CL.smoke] = 5.2;
    return CL;
  }
  // (the crowd's bodies and how they move, made once for the first who walks by: config.js CBZ.beforePlay)
  if (CBZ.beforePlay) CBZ.beforePlay(function* () {
    if (!(CBZ.game && CBZ.game.mode === "city" && CBZ.city && CBZ.city.arena)) return;
    const C = CBZ.crowdGPU; if (C && C.bake && C.bake.steps) yield* C.bake.steps();
    clips();
  });
  // standing clips: 0 idle, 1 talk, 2 phone, 3 smoke, 4 sit
  const STAND_CLIP = ["idle", "talk", "phone", "smoke", "sit"];
  /* ..and whoever is not doing any of that stands his own way (entities/poses.js
     STANDS), the same way far off, where he is a row of the crowd, and near, where he
     is a body: the row says which. */
  const WAIT_F = ["easy", "front", "folded", "hip", "easy", "front", "folded", "hip", "pocket", "easy"], WAIT_M = ["easy", "pocket", "pockets", "folded", "back", "easy", "pockets", "folded", "pocket", "back"];
  function waitOf(r) {
    if (mKid[r]) return "easy";
    const L = CBZ.crowdGPU && CBZ.crowdGPU.lookOf ? CBZ.crowdGPU.lookOf(S.look[r]) : null;
    return (L && L.build === "f" ? WAIT_F : WAIT_M)[Math.floor(seedOf(r) * 10) % 10];
  }
  const seedOf = (r) => { const h = Math.imul(r + 1, 2654435761) ^ Math.imul((S.look[r] | 0) + 7, 1597334677); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  const standClip = (C, r) => { const c = mStand[r] ? C[STAND_CLIP[mStand[r]]] : C.wait[waitOf(r)]; return c != null ? c : C.idle; };

  // ================================================================ formations
  // slot (lateral, forward) in the travel frame, lateral + = right
  function formation(g, ms) {
    const n = gN[g], kind = gKind[g], hw = curHw(g);
    // Reuse tickGroup's list unless pickGoal split off a walker going home.
    if (!ms || ms.length !== n) ms = members(g, _ms);
    const file = gFileT[g] > 0;
    let w = 0;
    for (let i = 0; i < ms.length; i++) {
      const r = ms[i];
      let lat = 0, fwd = 0;
      if (file) { lat = 0; let k = 0; for (let j = 0; j < ms.length; j++) if (j !== i && (mFwd[ms[j]] > mFwd[r] + 0.02 || Math.abs(mFwd[ms[j]] - mFwd[r]) <= 0.02 && j < i)) k++; fwd = -k * 0.95; }      // (in the order they walk in: by the list the child went through both parents to the end)
      else if (n === 2) { lat = (i ? 1 : -1) * (kind === KIND.COUPLE ? 0.33 : 0.38); fwd = i ? -0.08 : 0; }
      else if (n === 3) {
        if (kind === KIND.FAMILY) { if (i < 2) { lat = i ? 0.4 : -0.4; } else { lat = 0; fwd = 0.95; } }
        else if (hw >= 1.2) { lat = (i - 1) * 0.78; fwd = i === 1 ? 0.06 : 0; }
        else { if (i < 2) lat = i ? 0.42 : -0.42; else { lat = 0; fwd = -1.05; } }
      } else if (n >= 4) {
        if (kind === KIND.FAMILY) { if (i < 2) lat = i ? 0.4 : -0.4; else { lat = i === 2 ? -0.38 : 0.38; fwd = 0.95; } }
        else { lat = (i & 1) ? 0.42 : -0.42; fwd = i >= 2 ? -1.1 * ((i / 2) | 0) : 0; }
      }
      mSLat[r] = lat; mSFwd[r] = fwd;
      w = Math.max(w, Math.abs(mSLat[r]));
    }
    return w + 0.3;
  }
  const _ms = [], _ms2 = [];
  function curHw(g) {
    const site = SITES[gSite[g]], e = gE[g];
    return site && e >= 0 ? site.ehw[e] : 1;
  }

  // ================================================================ spawning
  const act = { e: [], s: [], cum: new Float64Array(0), n: 0, total: 0 };
  let liveRows = 0, target = 0, spawnedOnce = false, ease = 1, _pic = 1 / 40;
  function easeTick(dt) {
    if (!CBZ.isMobileDevice || !(dt > 0) || dt > 0.25) return;
    _pic += (dt - _pic) * Math.min(1, dt * 0.5);
    if (_pic > 1 / 26) ease = Math.max(0.6, ease - dt * 0.04); else if (_pic < 1 / 29) ease = Math.min(1, ease + dt * 0.02);
  }
  function refreshActive() {
    act.e.length = 0; act.s.length = 0;
    let tot = 0;
    if (act.cum.length < 4096) act.cum = new Float64Array(4096);
    for (let si = 0; si < SITES.length; si++) {
      const site = SITES[si];
      if (!site) continue;
      const C = site.EC, seen = _seen;
      seen.clear();
      for (const eye of EYES) { const px = eye.x, pz = eye.z; if (px < site.minX - R || px > site.maxX + R || pz < site.minZ - R || pz > site.maxZ + R) continue;
      for (let i = Math.floor((px - R) / C); i <= Math.floor((px + R) / C); i++) for (let j = Math.floor((pz - R) / C); j <= Math.floor((pz + R) / C); j++) {
        const l = site.egrid.get(gkey(i, j)); if (!l) continue;
        for (let k = 0; k < l.length; k++) {
          const e = l[k];
          if (site.ek[e] !== 0 || seen.has(e)) continue;
          seen.add(e);
          const mx = (site.nx[site.ea[e]] + site.nx[site.eb[e]]) / 2, mz = (site.nz[site.ea[e]] + site.nz[site.eb[e]]) / 2;
          const d = eyeD(mx, mz);
          if (d > R) continue;
          // density thins toward R so the street's edge is a few people far
          // off in the haze, never a wall of them that ends
          const fall = d < 0.45 * R ? 1 : 1 - 0.65 * (d - 0.45 * R) / (0.55 * R);
          const w = site.edens[e] * site.elen[e] * fall;
          if (!(w > 0)) continue;
          if (act.e.length >= act.cum.length) { const c2 = new Float64Array(act.cum.length * 2); c2.set(act.cum); act.cum = c2; }
          tot += w; if (EYES.length > 1) eyeW[eyeOf(mx, mz)] += w;
          act.cum[act.e.length] = tot;
          act.e.push(e); act.s.push(si);
        }
      } }
    }
    act.n = act.e.length; act.total = tot;
    // a massacre thins the street for good: the finite headcount (peds.js)
    let alive = 1;
    if (CBZ.cityPopulation) { try { const P = CBZ.cityPopulation(); if (P && P.total > 0) alive = clamp(P.alive / P.total, 0.15, 1); } catch (e) {} }
    // (and whoever stands where something is on, over and above the street's own)
    let on = 0;
    for (const site of SITES) if (site && site.on) for (const s of site.on) if (eyeD(s.x, s.z) < R) on += s.now.n;
    // the machine carries so many whole people: where a crowd stands (city/mob.js) the street is down to a quarter at most
    // (..and how many it carries it says itself: below twenty-six pictures a second the street empties, a few at a time and
    // out of sight, to six in ten; above twenty-nine it fills up again)
    const all = Math.min(BUD.rows * places, BUD.most) * ease, crowd = CBZ.mob ? CBZ.mob.bodies() : 0;
    target = Math.round(Math.min(Math.max(all * 0.25, all - crowd), tot + on) * alive);
  }
  const _seen = new Set();
  function sampleEdge(again) {
    if (!act.n) return -1;
    const x = rnd() * act.total;
    let lo = 0, hi = act.n - 1;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (act.cum[mid] < x) lo = mid + 1; else hi = mid; }
    // (not a pavement where a bomb fell or a house came down: nobody sets out for it, nobody comes out of a door there)
    if (CBZ.cityDreadAt && !(again > 5)) { const s = SITES[act.s[lo]], e = act.e[lo]; if (s && CBZ.cityDreadAt(eX(s, e, s.elen[e] / 2, 0), eZ(s, e, s.elen[e] / 2, 0), null)) return sampleEdge((again || 0) + 1); }
    return lo;
  }
  // may a body appear (or go home) at (x,z) without anyone seeing it? The
  // GTA contract: only off the camera's padded screen, behind a wall
  // (config.js's occlusion rays), or past the fog. Never on screen at any
  // distance inside the eye's reach, and never within 30 m even behind you.
  function hidden(x, z) {
    const P = playerPos();
    if (!P) return true;
    if (CBZ.npcTransitionSafe) {
      const reach = CBZ.sight ? CBZ.sight().reach : 0;
      try { return !!CBZ.npcTransitionSafe(x, z, { minDistance: 30, maxDistance: reach > 30 ? reach : 1e6, occlusion: !!CBZ.npcOccluded }); } catch (e) { return true; }
    }
    return Math.hypot(x - P.x, z - P.z) > 60;
  }

  // may a body that walked to a door, or lost its group, leave the world HERE
  // AND NOW? Only where nobody sees it (systems/leave.js: off the padded
  // screen, behind a wall, or past the draw range). There is no 30 m rule:
  // a man who went in at a door behind your back is simply gone.
  function outOfSight(r) {
    if (CBZ.leave && CBZ.leave.unseen) { try { return !!CBZ.leave.unseen({ x: S.x[r], y: S.y ? S.y[r] : undefined, z: S.z[r] }); } catch (e) { return false; } }
    return hidden(S.x[r], S.z[r]);
  }

  function awayFromYou(r) { const c = CBZ.camera && CBZ.camera.position; return Math.min(c ? Math.hypot(S.x[r] - c.x, S.z[r] - c.z) : 999, EYES.length > 1 ? eyeD(S.x[r], S.z[r]) : 999); }

  // what kind of group, at this pavement at this hour
  function rollGroup(mix, h) {
    const u = rnd();
    let n = u < 0.62 ? 1 : u < 0.87 ? 2 : u < 0.96 ? 3 : 4;
    if (n === 1) return { kind: KIND.SOLO, n: 1 };
    const day = inH(h, 7, 20.5);
    const wWork = day ? mix.o * (inH(h, 11.5, 14) ? 3 : inH(h, 8, 9.5) || inH(h, 17, 18.5) ? 1.2 : 0.35) : 0;
    const wFam = inH(h, 8.5, 19.5) ? (mix.h + mix.l + mix.s * 0.5) * 0.9 : 0.02;
    const wTeen = inH(h, 14.5, 22.5) ? (mix.s + mix.l + mix.n * 0.5) * 0.8 : 0.05;
    const wCouple = n === 2 ? 1.2 + mix.n * (day ? 0.2 : 1.5) : 0;
    const wFriends = 0.9 + (day ? 0 : mix.n * 1.5);
    const W = [wCouple, wFriends, wFam, wWork, n >= 3 || n === 2 ? wTeen : 0];
    const K = [KIND.COUPLE, KIND.FRIENDS, KIND.FAMILY, KIND.WORK, KIND.YOUNG];
    let t = 0; for (const w of W) t += w;
    let x = rnd() * t, kind = KIND.FRIENDS;
    for (let i = 0; i < W.length; i++) { x -= W[i]; if (x <= 0) { kind = K[i]; break; } }
    return { kind: kind, n: n };
  }
  // who is in it: genders, kids, pace
  function cast(kind, n) {
    const out = [];
    for (let i = 0; i < n; i++) {
      let fem = rnd() < 0.5, kid = false;
      if (kind === KIND.COUPLE) fem = i === 0 ? rnd() < 0.5 : !out[0].fem || rnd() < 0.08;
      if (kind === KIND.FAMILY) {
        if (n === 2) kid = i === 1;
        else kid = i >= 2;
        if (!kid && n >= 3) fem = i === 0;
      }
      out.push({ fem: fem, kid: kid });
    }
    let pace = kind === KIND.SOLO ? 1.25 + rnd() * 0.32 : kind === KIND.FAMILY ? 0.95 + rnd() * 0.14 : kind === KIND.WORK ? 1.2 + rnd() * 0.2
      : kind === KIND.YOUNG ? 1.18 + rnd() * 0.25 : 1.08 + rnd() * 0.22;
    return { who: out, pace: pace };
  }

  /* HOW EACH OF THEM WALKS (entities/gait.js walkStyle; entities/crowdgpu.js has a clip of each): grey hair says his years, the
     errand and the company he is in say the rest. The body he gets when you come near walks the same way. */
  const LIKES = ["easy", "brisk", "loose", "tough", "heavy", "tired", "old", "elder", "heels", "prim", "drunk"], DRUNK = LIKES.length - 1;
  const GOES = [];
  GOES[KIND.SOLO] = [["brisk", "easy", "loose", "tired", "heavy", "easy", "tough", "brisk"], ["easy", "brisk", "heels", "prim", "brisk", "tired", "easy", "heavy"]];
  GOES[KIND.COUPLE] = [["easy", "easy", "loose", "heavy", "tough"], ["easy", "heels", "easy", "prim"]];
  GOES[KIND.FRIENDS] = [["easy", "loose", "tough", "easy", "heavy"], ["easy", "heels", "brisk", "easy", "heavy"]];
  GOES[KIND.FAMILY] = [["easy", "tired", "heavy", "easy"], ["easy", "tired", "brisk", "easy"]];
  GOES[KIND.WORK] = [["brisk", "easy", "brisk", "heavy", "tired"], ["heels", "brisk", "prim", "heels"]];
  GOES[KIND.YOUNG] = [["loose", "tough", "loose", "easy"], ["easy", "brisk", "heels", "easy"]];
  function likeOf(kind, r) {
    const C = CBZ.crowdGPU, L = !mKid[r] && C && C.lookOf ? C.lookOf(S.look[r]) : null; if (!L) return 0;
    const years = C.greyed && C.greyed(L.hair); if (years) return LIKES.indexOf(years);
    // (late, one in ten or so on his way home has had too many)
    if (inH(HOUR, 21.5, 4.5) && kind !== KIND.FAMILY && kind !== KIND.WORK && (seedOf(r) * 31.7) % 1 < (inH(HOUR, 23, 4) ? 0.16 : 0.07)) return DRUNK;
    const of = (GOES[kind] || GOES[KIND.SOLO])[L.build === "f" ? 1 : 0]; return LIKES.indexOf(of[Math.floor(seedOf(r) * 97) % of.length]);
  }
  // his walk far off: the clip and how fast it runs a metre
  const _wk = { index: 0, radPerM: 4.4 };
  function walkOf(C, r) { const G = CBZ.crowdGPU, w = G && G.walkOf ? G.walkOf(S.look[r], LIKES[mLike[r]]) : null; if (w) return w; _wk.index = C.walk; _wk.radPerM = C.rpm[C.walk] || 4.4; return _wk; }
  // the pace they keep together: nearly the slowest one's; somebody alone goes at his own, slower with a phone before his eyes
  function paceOf(g, pace) {
    const list = CBZ.walkStyle && CBZ.walkStyle.list, ms = members(g, _ms3); if (!list || !ms.length) return pace; let least = 9, all = 0;
    for (const r of ms) { const k = (mKid[r] ? 1 : list[LIKES[mLike[r]]].pace / 1.36) * (mPhone[r] === 2 ? 0.76 : mPhone[r] ? 0.9 : 1); least = Math.min(least, k); all += k; }
    return clamp(pace * (0.65 * least + 0.35 * all / ms.length), 0.62, 1.75);
  }
  const _ms3 = [];

  function makeRow(g, x, y, z, yaw, look, kid) {
    const G = storeGroup(); if (!G) return -1;
    const C = clips();
    const r = G.add(x, y, z, yaw, look, C.idle, rnd(), 0.25, kid ? { scale: 0.64 + rnd() * 0.1, prot: true } : { scale: 0.95 + rnd() * 0.1 });
    if (r < 0) return -1;
    S.pnow[r] = 1; S.posT[r] = stamp(); mSeat[r] = null;
    notHim(r); mKid[r] = kid ? 1 : 0; mRig[r] = -1; mStand[r] = 0; mPhone[r] = 0; mLat[r] = 0; mFwd[r] = 0; mLike[r] = likeOf(gKind[g], r);
    if (!addMember(g, r)) { G.remove(r); return -1; }
    return r;
  }

  /* THEY ARE SOMEBODY. Who walks here at this hour is one of the town who is out at this hour (city/residents.js): the pair
     has one roof if one of them is out with the other, and goes back to it. When nobody of the town is left to be out,
     he is passing through. `home`: out of this door only those who live behind it. */
  function townsfolk(who, x, z, home) {
    const RS = CBZ.residents; if (!RS || onIsles()) return; let mate = null;
    for (const p of who) { if (p.kid) continue; const q = RS.someone(x, z, { mate: mate, gender: mate ? null : p.fem ? "f" : "m", home: home || null }) || !mate && RS.someone(x, z, { home: home || null }); if (!q) continue; p.res = q; p.fem = q.gender === "f"; mate = q.key; RS.body(q.key, true); }
  }
  const isHim = function (r, q) { if (r < 0 || !q) { if (q) CBZ.residents.body(q.key, null); return; } mRes[r] = q.key; };
  function notHim(r) { const k = mRes[r]; if (!k) { mRes[r] = null; return; } mRes[r] = null; if (k && CBZ.residents && CBZ.residents.body(k) === true) CBZ.residents.body(k, null); }
  // the door of his house on this pavement, or null
  function doorOf(site, h) {
    const M = site.homes || (site.homes = new Map()); let v = M.get(h.id); if (v !== undefined) return v; let bd = 24 * 24; v = null;
    const room = !!h.motel; if (room) bd = 34 * 34;      // (a motel: where one comes in off the road)
    for (const s of site.spots) if (s.type === "door" && s.home && !!s.motel === room) { const d = (s.x - h.bx) * (s.x - h.bx) + (s.z - h.bz) * (s.z - h.bz); if (d < bd) { bd = d; v = s; } }
    M.set(h.id, v); return v;
  }
  function behind(s) {
    const RS = CBZ.residents; if (!RS || !s.home) return null; if (s.homesOf && s.homesAt > CLOCK - 60) return s.homesOf; let bd = s.motel ? 34 * 34 : 24 * 24, b = null;
    for (const h of RS.around(s.x, s.z)) { if (!!h.motel !== !!s.motel) continue; const d = (s.x - h.bx) * (s.x - h.bx) + (s.z - h.bz) * (s.z - h.bz); if (d < bd) { bd = d; b = h; } }
    s.homesAt = CLOCK; return (s.homesOf = b ? RS.of(b.bx, b.bz) : []);
  }
  /* HE IS DUE AT HOME: he goes there. Friends part; whoever lives with him comes along. */
  function goHome(g) {
    const RS = CBZ.residents, site = SITES[gSite[g]]; if (!RS || !site || gMode[g] === MODE.DOOR_OUT) return false;
    const ms = members(g, _ms2).slice(); let mine = null, lead = -1;
    for (const r of ms) { const q = mRes[r] ? RS.parse(mRes[r]) : null; if (q && RS.inAt(q.h, q.i)) { mine = q; lead = r; break; } } if (!mine) return false;
    const s = doorOf(site, mine.h); if (!s || s.lot && s.lot.demolished) return false;
    for (const r of ms) if (r !== lead && !mKid[r]) { const q = mRes[r] ? RS.parse(mRes[r]) : null; if (!q || q.h !== mine.h) part(g, r); }
    if (gSpot[g] >= 0) { const old = site.spots[gSpot[g]]; if (old) old.occ = Math.max(0, old.occ - 1); }
    gSpot[g] = s.id; s.occ++; gGX[g] = eX(site, s.e, s.u, 0); gGZ[g] = eZ(site, s.e, s.u, 0); gGoalN[g] = site.ea[s.e]; gStall[g] = 0; gKind[g] = Math.min(gKind[g], KIND.YOUNG); return true;
  }
  function toOwn(g) { const site = SITES[gSite[g]], s = site && gSpot[g] >= 0 ? site.spots[gSpot[g]] : null; if (!s || !s.home) return false; for (let k = 0; k < GM; k++) { const r = gMem[g * GM + k], q = r >= 0 && mRes[r] ? CBZ.residents.parse(mRes[r]) : null; if (q && doorOf(site, q.h) === s) return true; } return false; }
  // one of them goes his own way from where he walks
  function part(g, r) {
    if (gMode[g] !== MODE.WALK || gE[g] < 0) return; const n = allocGroup(); if (n < 0) return; const lat = mLat[r];
    for (let k = 0; k < GM; k++) if (gMem[g * GM + k] === r) { gMem[g * GM + k] = -1; gN[g]--; }
    gKind[n] = KIND.SOLO; gSite[n] = gSite[g]; gMode[n] = MODE.WALK; gE[n] = gE[g]; gDir[n] = gDir[g]; gS[n] = clamp(gS[g] + mFwd[r], 0, SITES[gSite[g]].elen[gE[g]]); gSpd[n] = 1.25; gCur[n] = gCur[g]; gLat[n] = gLat[g];
    addMember(n, r); if (mRig[r] >= 0 && POOL[mRig[r]]) { POOL[mRig[r]].g = n; POOL[mRig[r]].gs = gSer[n]; clique(n); clique(g); }
    enterEdge(n, gE[n]); anchorOnEdge(n); gFX[n] = gTX[n]; gFZ[n] = gTZ[n]; mFwd[r] = 0; mLat[r] = lat; pickGoal(n);
  }

  // a walking group on edge e of site si
  function spawnWalker(si, e, initial) {
    const site = SITES[si], ring = site.rings[site.ering[e]], h = HOUR;
    const L = site.elen[e]; if (L < 3) return 0;
    const s0 = 1 + rnd() * (L - 2), dir = rnd() < 0.5 ? 1 : -1;
    const u = dir > 0 ? s0 : L - s0;
    const x = eX(site, e, u, 0), z = eZ(site, e, u, 0);
    if (!initial && (!hidden(x, z) || CBZ.cityQuiet && !CBZ.cityQuiet(x, z))) return 0;
    const gr = rollGroup(ring.mix, h), cs = cast(gr.kind, gr.n); townsfolk(cs.who, x, z);
    const g = allocGroup(); if (g < 0) return 0;
    gKind[g] = gr.kind; gSite[g] = si; gMode[g] = MODE.WALK; gE[g] = e; gDir[g] = dir; gS[g] = s0;
    gSpd[g] = cs.pace; gCur[g] = cs.pace;
    const y = edgeY(site, e, u);
    for (const p of cs.who) {
      const r = makeRow(g, x, y, z, 0, dress(gr.kind, p.fem, p.kid, ring.mix, h, p.res), p.kid); isHim(r, p.res);
      if (r >= 0) mPhone[r] = gr.kind === KIND.SOLO && rnd() < 0.18 ? seedOf(r) < 0.55 ? 2 : 1 : 0;
    }
    if (!gN[g]) { freeGroup(g); return 0; }
    gSpd[g] = gCur[g] = paceOf(g, cs.pace);
    enterEdge(g, e);
    pickGoal(g);
    anchorOnEdge(g);
    gFX[g] = gTX[g]; gFZ[g] = gTZ[g];
    const w = formation(g);
    gLat[g] = keepRight(g, w);
    const ms = members(g, _ms);
    for (const r of ms) {
      mLat[r] = mSLat[r]; mFwd[r] = mSFwd[r];
      slotTarget(g, r);
      S.x[r] = mTX[r]; S.z[r] = mTZ[r]; S.y[r] = gY[g];
      S.yaw[r] = Math.atan2(gFX[g], gFZ[g]);
    }
    if (!initial) deferGroupReveal(g);
    return ms.length;
  }

  // a standing group at an activity spot (a chat outside a shop, a queue, smokers, the bus stop, a bench)
  function spotKind(s, h, mix) {
    if (s.type === "bus") return KIND.BUS;
    if (s.type === "bench") return KIND.BENCH;
    const lunch = inH(h, 11.3, 14.2), eve = inH(h, 18, 21);
    if (s.type === "door") {
      if (s.shop === "food" && (lunch || eve)) return rnd() < 0.7 ? KIND.QUEUE : KIND.CHAT;
      if ((s.office && inH(h, 8.5, 18.5)) || ((s.shop === "bar" || s.shop === "casino") && inH(h, 19, 3))) return rnd() < 0.6 ? KIND.SMOKE : KIND.CHAT;
      if (s.shop && inH(h, 9, 21)) return rnd() < 0.55 ? KIND.BROWSE : KIND.CHAT;
      return rnd() < 0.5 ? KIND.CHAT : -1;
    }
    // a shop front
    if (s.night && inH(h, 20, 3)) return rnd() < 0.5 ? KIND.SMOKE : KIND.CHAT;
    if (s.office && inH(h, 9, 18) && rnd() < 0.4) return KIND.SMOKE;
    if (s.shop && inH(h, 9, 21)) return rnd() < 0.6 ? KIND.BROWSE : KIND.CHAT;
    return rnd() < 0.35 ? KIND.CHAT : -1;
  }
  /* NOBODY STANDS ABOUT IN THE DARK FOR NOTHING. After ten: under a light (CBZ.lightAt: a lamp, a lit window), or
     at the door of a place that is open. After half past eleven a shut shop front, a bench and somebody's
     front door are nobody's place at all, and the last bus has gone by half past midnight. (At half past one
     in the morning sixty people stood on the pavements, forty-five of them in the black, talking before shops
     that had shut at nine.) What is on goes on: a queue, a night out, smokers at a bar. */
  function lit(s) { if (!CBZ.lightAt) return true; try { return CBZ.lightAt(s.x, s.z) > 0.3; } catch (e) { return true; } }
  function standsHere(s, h) {
    if (!inH(h, 22, 5.5) || s.now) return true;
    const open = s.shop === "bar" || s.shop === "casino" || s.night && inH(h, 20, 4);
    if (s.type === "door" && open) return true;
    if (s.type === "bus" ? inH(h, 0.5, 5) : !open && inH(h, 23.5, 5.5)) return false;
    return lit(s);
  }
  function spawnStander(si, e, initial) {
    const site = SITES[si];
    const x0 = eX(site, e, site.elen[e] / 2, 0), z0 = eZ(site, e, site.elen[e] / 2, 0);
    // a free spot near this pavement
    let best = null, bd = 1e9;
    const C = 48;
    for (let i = Math.floor((x0 - 60) / C); i <= Math.floor((x0 + 60) / C); i++) for (let j = Math.floor((z0 - 60) / C); j <= Math.floor((z0 + 60) / C); j++) {
      const l = site.sgrid.get(gkey(i, j)); if (!l) continue;
      for (let k = 0; k < l.length; k++) {
        const s = site.spots[l[k]];
        if (s.occ >= s.cap) continue;
        if (s.now || (s.busy && s.type !== "door")) continue;                                      // (what is on is filled for certain: fillOn)
        if (!standsHere(s, HOUR)) continue;
        const d = Math.hypot(s.x - x0, s.z - z0) + rnd() * 25;
        if (d < bd) { bd = d; best = s; }
      }
    }
    return best ? standAt(si, best, initial) : 0;
  }
  // what is on now within reach (a break in a school yard, a queue at a bank) has its people, chance or no chance
  function fillOn(initial) {
    let n = 0;
    const cap = initial ? 1e9 : 6;
    for (let si = 0; si < SITES.length; si++) {
      const L = SITES[si] && SITES[si].on; if (!L) continue;
      for (const s of L) {
        if (s.occ < 1 && eyeD(s.x, s.z) < R) {
          n += standAt(si, s, initial);
          if (n >= cap) return n;
        }
      }
    }
    return n;
  }
  function standAt(si, best, initial) {
    const site = SITES[si];
    if (!initial && (!hidden(best.x, best.z) || CBZ.cityQuiet && !CBZ.cityQuiet(best.x, best.z))) return 0;      // (nobody stands down for a smoke where they are shooting)
    const ring = site.rings[site.ering[best.e]], h = HOUR, on = best.now;
    const kind = on ? KIND[on.kind] : best.hours && !inH(h, best.hours[0], best.hours[1]) ? -1 : spotKind(best, h, ring.mix);
    if (!(kind >= 0)) return 0;
    let n = 1;
    if (kind === KIND.CHAT) n = 3 + ((rnd() * 3) | 0);
    else if (kind === KIND.QUEUE) n = 3 + ((rnd() * 4) | 0);
    else if (kind === KIND.SMOKE) n = 2 + ((rnd() * 2) | 0);
    else if (kind === KIND.BUS) n = 1 + ((rnd() * 3) | 0);
    else if (kind === KIND.BENCH) n = rnd() < 0.45 && pairSeat(site, best) ? 2 : 1;
    else if (kind === KIND.BROWSE) n = rnd() < 0.35 ? 2 : 1;
    if (kind === KIND.CHAT && best.type === "front" && best.room < 1.25) n = Math.min(n, 3);
    if (site.town && kind === KIND.CHAT && best.type === "door" && best.kd < 2.4) n = Math.min(n, 3);
    if (on) n = Math.max(1, Math.min(GM, on.n - ((rnd() * 2) | 0)));
    const g = allocGroup(); if (g < 0) return 0;
    gKind[g] = kind; gSite[g] = si; gSpot[g] = best.id; best.occ++;
    gE[g] = best.e; gDir[g] = 1; gS[g] = best.u; gSpd[g] = 1.1 + rnd() * 0.25; gCur[g] = gSpd[g];
    const y = edgeY(site, best.e, best.u);
    const fem0 = rnd() < 0.5;
    for (let i = 0; i < n; i++) {
      let fem = kind === KIND.BENCH && n === 2 ? (i ? !fem0 : fem0) : rnd() < 0.5; const kid = !!(on && on.kids && i >= n - (on.kids === on.n ? n : Math.min(on.kids, n - 1)));
      const p = { fem: fem, kid: kid, res: null }; townsfolk([p], best.x, best.z); fem = p.fem;
      isHim(makeRow(g, best.x, y, best.z, 0, dress(kind === KIND.SMOKE && best.office ? KIND.WORK : kind, fem, kid, ring.mix, h, p.res), kid), p.res);
    }
    if (!gN[g]) { freeGroup(g); return 0; }
    if (on && on.kids) gKind0[g] = KIND.FAMILY;
    enterEdge(g, best.e);
    startStand(g, true);
    if (!initial) deferGroupReveal(g);
    return gN[g];
  }
  function pairSeat(site, s) {
    if (!s.seat) return null;
    for (const t of site.spots) if (t !== s && t.type === "bench" && t.occ < t.cap && Math.hypot(t.x - s.x, t.z - s.z) < 0.75) return t;
    return null;
  }
  // people coming OUT of a door: what fills a street in view without a pop
  function spawnFromDoor(si) {
    const site = SITES[si], P = EYES[(rnd() * EYES.length) | 0];
    if (!P) return 0;
    let best = null, bd = 1e9;
    const C = 48;
    for (let i = Math.floor((P.x - 70) / C); i <= Math.floor((P.x + 70) / C); i++) for (let j = Math.floor((P.z - 70) / C); j <= Math.floor((P.z + 70) / C); j++) {
      const l = site.sgrid.get(gkey(i, j)); if (!l) continue;
      for (let k = 0; k < l.length; k++) {
        const s = site.spots[l[k]];
        if (s.type !== "door" || s.occ >= s.cap || (s.lot && s.lot.demolished) || (s.hours && !inH(HOUR, s.hours[0], s.hours[1]))) continue;
        const d = Math.hypot(s.x - P.x, s.z - P.z);
        if (d < 14 || d > 70) continue;
        const sc = rnd() * 60 + (site.edens[s.e] > 0 ? 0 : 40);
        if (sc < bd) { bd = sc; best = s; }
      }
    }
    if (!best) return 0;
    if (!hidden(best.x, best.z) || CBZ.cityQuiet && !CBZ.cityQuiet(best.x, best.z)) return 0;
    const ring = site.rings[site.ering[best.e]];
    const gr = rollGroup(ring.mix, HOUR), B = behind(best); let cs = cast(gr.kind, gr.n);
    if (B && B.length) {       // out of a house comes who lives there, and is due out
      let q = null; for (const h of B) if ((q = CBZ.residents.someone(best.x, best.z, { home: h }))) break; if (!q) return 0;
      const m = q.h.n > 1 ? CBZ.residents.someone(best.x, best.z, { home: q.h, mate: q.key }) : null, both = m && m.key !== q.key; gr.kind = both ? KIND.COUPLE : KIND.SOLO; gr.n = both ? 2 : 1; cs = cast(gr.kind, gr.n);
      cs.who[0].res = q; cs.who[0].fem = q.gender === "f"; CBZ.residents.body(q.key, true); if (both) { cs.who[1].res = m; cs.who[1].fem = m.gender === "f"; CBZ.residents.body(m.key, true); }
    } else townsfolk(cs.who, best.x, best.z);
    const g = allocGroup(); if (g < 0) { for (const p of cs.who) isHim(-1, p.res); return 0; }
    gKind[g] = gr.kind; gSite[g] = si; gMode[g] = MODE.DOOR_OUT; gE[g] = best.e; gSpot[g] = best.id; best.occ++;
    gSpd[g] = cs.pace; gCur[g] = cs.pace; gT[g] = 0;
    gDir[g] = rnd() < 0.5 ? 1 : -1;
    gS[g] = gDir[g] > 0 ? best.u : site.elen[best.e] - best.u;
    const y = edgeY(site, best.e, best.u);
    // they came out a moment ago: the last one is just through the door
    const fx = eX(site, best.e, best.u, site.ehw[best.e] * 0.5), fz = eZ(site, best.e, best.u, site.ehw[best.e] * 0.5);
    const L = Math.hypot(fx - best.x, fz - best.z) || 0.01, px = (fx - best.x) / L, pz = (fz - best.z) / L;
    gT[g] = Math.min(L, 0.9 * (cs.who.length - 1) + 0.15);
    gX[g] = best.x + px * gT[g]; gZ[g] = best.z + pz * gT[g]; gY[g] = y;
    gFX[g] = gTX[g] = px; gFZ[g] = gTZ[g] = pz;
    let i = 0;
    for (const p of cs.who) {
      const back = Math.max(0, gT[g] - 0.9 * i);
      isHim(makeRow(g, best.x + px * back, y, best.z + pz * back, Math.atan2(px, pz), dress(gr.kind, p.fem, p.kid, ring.mix, HOUR, p.res), p.kid), p.res);
      i++;
    }
    if (!gN[g]) { freeGroup(g); return 0; }
    const ms = members(g, _ms);
    for (let k = 0; k < ms.length; k++) { mLat[ms[k]] = 0; mFwd[ms[k]] = -k * 0.9; mSLat[ms[k]] = 0; mSFwd[ms[k]] = -k * 0.9; }
    pickGoal(g);
    deferGroupReveal(g);
    return gN[g];
  }

  function spawnTick(initial, thin) {
    if (!act.n) return;
    const many = EYES.length > 1 && act.total > 0, due = function (i) { return target * eyeW[i] / act.total; };
    let want = target - liveRows;
    if (many && !initial) { want = 0; for (let i = 0; i < EYES.length; i++) { const d = due(i); want += Math.max(0, d - eyeN[i]); if (eyeN[i] < d * 0.45) thin = true; } }
    let budget = initial ? 4000 : thin ? 40 : 8, guard = initial ? 6000 : thin ? 200 : 40;
    for (let draws = guard * 8; want > 0 && budget > 0 && guard > 0 && draws-- > 0;) {
      const k = sampleEdge(); if (k < 0) break;
      const si = act.s[k], e = act.e[k];
      const site = SITES[si], ring = site.rings[site.ering[e]];
      const at = many ? eyeOf((site.nx[site.ea[e]] + site.nx[site.eb[e]]) / 2, (site.nz[site.ea[e]] + site.nz[site.eb[e]]) / 2) : 0;
      if (many && !initial && eyeN[at] >= due(at)) continue;
      guard--;
      // the share of people standing: busier in the evening and round night spots
      const pStand = 0.18 + (inH(HOUR, 19, 2) ? 0.1 * (1 + ring.mix.n) : 0) + (inH(HOUR, 11.5, 14) ? 0.06 : 0);
      let n = rnd() < pStand ? spawnStander(si, e, initial) : spawnWalker(si, e, initial);
      if (!n && !initial && rnd() < 0.3) n = spawnFromDoor(si);
      if (n) { liveRows += n; want -= n; if (many) eyeN[at] += n; budget--; }
    }
  }

  // ================================================================ goals and routes
  /* THE SIREN (city/warhome.js). Everybody off the street: each group drops what it is
     doing and runs for the nearest door it can reach, goes in at it (seen from twenty
     metres off and more a man who steps into a doorway is inside), and nobody new comes
     out until it is over; then the street fills again the way it does in the morning,
     out of the doors. */
  let SHELTER = false;
  function nearDoor(site, x, z) {
    let best = null, bd = 130 * 130;
    for (const s of site.spots) { if (s.type !== "door" || s.lot && s.lot.demolished) continue; const d = (s.x - x) * (s.x - x) + (s.z - z) * (s.z - z); if (d < bd) { bd = d; best = s; } }
    return best;
  }
  function toDoor(g) {
    const site = SITES[gSite[g]], s = site && nearDoor(site, gX[g], gZ[g]); if (!s) return false;
    gSpot[g] = s.id; s.occ++; gGX[g] = eX(site, s.e, s.u, 0); gGZ[g] = eZ(site, s.e, s.u, 0); gGoalN[g] = site.ea[s.e]; gStall[g] = 0;
    // the door is behind him: he turns round (a walking group keeps its way, and ran right round the block to a door five metres back)
    const e = gE[g];
    if (gMode[g] === MODE.WALK && e >= 0 && site.ek[e] === 0) {
      const u = gDir[g] > 0 ? gS[g] : site.elen[e] - gS[g], a = site.ea[e], b = site.eb[e];
      const want = s.e === e ? (s.u >= u ? 1 : -1) : Math.hypot(site.nx[b] - s.x, site.nz[b] - s.z) < Math.hypot(site.nx[a] - s.x, site.nz[a] - s.z) ? 1 : -1;
      if (want !== gDir[g]) { gDir[g] = want; gS[g] = site.elen[e] - gS[g]; anchorOnEdge(g); }
    }
    return true;
  }
  function shelter(on) {
    on = !!on; if (on === SHELTER) return; SHELTER = on; densT = 99;
    for (let g = 0; g < gHi; g++) {
      if (!gUsed[g]) continue;
      if (!on) { gSpd[g] = Math.min(gSpd[g], 1.45); continue; }
      unwait(g);
      if (gMode[g] !== MODE.WALK && gMode[g] !== MODE.CROSS && gMode[g] !== MODE.DOOR_IN && !rejoin(g)) continue;
      // each in his own time: a mother with a child is slower than two students
      gSpd[g] = (hasKid(g) ? 3.2 : 4.1) + 0.9 * ((gSer[g] * 37 % 11) / 11);
      if (gMode[g] === MODE.WALK) pickGoal(g);
    }
  }
  function pickGoal(g) {
    const site = SITES[gSite[g]];
    if (gSpot[g] >= 0 && gMode[g] !== MODE.DOOR_OUT) {
      const old = site.spots[gSpot[g]]; if (old) old.occ = Math.max(0, old.occ - 1);
      gSpot[g] = -1;
    }
    if (SHELTER && gMode[g] !== MODE.DOOR_OUT && toDoor(g)) return;
    if (goHome(g)) return;
    // an errand: what is on in this town at this hour, if it is not across town
    if (site.pull && gMode[g] !== MODE.DOOR_OUT && rnd() < 0.34) {
      const s = site.pull[(rnd() * site.pull.length) | 0];
      if (s.occ < s.cap + 2 && Math.hypot(s.x - gX[g], s.z - gZ[g]) < 240) {
        gSpot[g] = s.id; s.occ++; gGX[g] = eX(site, s.e, s.u, 0); gGZ[g] = eZ(site, s.e, s.u, 0); gGoalN[g] = site.ea[s.e]; gStall[g] = 0;
        return;
      }
    }
    // somewhere busy: an active pavement drawn by its people (so the crowd
    // concentrates where the field says it should)
    for (let t = 0; t < 6; t++) {
      const k = sampleEdge();
      if (k < 0) break;
      if (act.s[k] !== gSite[g]) continue;
      const e = act.e[k];
      // a corner of that pavement (a node: reached exactly on the grid)
      const end = rnd() < 0.5 ? site.ea[e] : site.eb[e];
      const mx = site.nx[end], mz = site.nz[end];
      const d = Math.hypot(mx - gX[g], mz - gZ[g]);
      if ((d < 20 || d > 100) && t < 5) continue;
      gGX[g] = mx; gGZ[g] = mz; gGoalN[g] = end;
      // where the trip ends: a door (going in), a window, a bench, the bus
      // stop, a word with each other outside a shop; else just a street
      if (gMode[g] !== MODE.DOOR_OUT) {
        const u = rnd();
        // (the share that stops tracks the share standing: a street keeps its
        // people at the windows, the benches and the stop at about a fifth)
        const pStop = clamp(0.4 + (0.2 - standShare) * 3, 0.2, 0.75);
        const s = u < 0.22 ? spotNear(site, mx, mz, "door", g) : u < 0.22 + pStop ? spotNear(site, mx, mz, null, g) : null;
        if (s) { gSpot[g] = s.id; s.occ++; gGX[g] = eX(site, s.e, s.u, 0); gGZ[g] = eZ(site, s.e, s.u, 0); gGoalN[g] = site.ea[s.e]; }
      }
      gStall[g] = 0;
      return;
    }
    const n = site.ea[(rnd() * site.nE) | 0];
    gGX[g] = site.nx[n]; gGZ[g] = site.nz[n]; gGoalN[g] = n; gStall[g] = 0;
  }
  // a free spot near (x,z) this group can use: a door, or (type null) a
  // shop front, a bench (one or two of them), the bus stop
  function spotNear(site, x, z, type, g) {
    const C = 48, i0 = Math.floor(x / C), j0 = Math.floor(z / C);
    const n = gN[g], o = (rnd() * 9) | 0;
    for (let c = 0; c < 9; c++) {
      const cc = (o + c) % 9;
      const l = site.sgrid.get(gkey(i0 + (cc % 3) - 1, j0 + ((cc / 3) | 0) - 1)); if (!l) continue;
      const k0 = (rnd() * l.length) | 0;
      for (let t = 0; t < l.length; t++) {
        const s = site.spots[l[(k0 + t) % l.length]];
        if (!s || s.occ >= s.cap) continue;
        if (s.lot && s.lot.demolished) continue;          // an island shop that is shut (or came down)
        if (type) { if (s.type === type && (!s.hours || inH(HOUR, s.hours[0], s.hours[1]))) return s; continue; }
        if (s.type === "place" || (s.busy && !s.now)) continue;
        if (s.type === "door") continue;
        if (s.type === "bench" && (n > 2 || (n === 2 && !pairSeat(site, s)) || hasKid(g))) continue;
        if (s.type === "front" && !inH(HOUR, 8, 23) || !standsHere(s, HOUR)) continue;
        return s;
      }
    }
    return null;
  }
  function hasKid(g) { for (let k = 0; k < GM; k++) { const r = gMem[g * GM + k]; if (r >= 0 && mKid[r]) return true; } return false; }
  /* FLOW FIELDS. Every destination node gets one field: the walking distance
     to it from every node within 420 m (Dijkstra over the pavements and
     crossings, a crossing costing 8 m extra: people prefer staying on their
     side). Every group heading there reads the same field, a few lookups per
     corner, so the city's walkers route round a river, a park or a cut block
     exactly, and the field is shared by everyone with that goal. Kept per
     site in a small LRU (fields are sparse Maps of the few hundred nodes in
     reach). */
  const FIELD_R = 420, FIELD_LRU = 160;
  const _hN = [], _hK = [];
  function heapPush(n, k) {
    let i = _hN.length; _hN.push(n); _hK.push(k);
    while (i > 0) { const p = (i - 1) >> 1; if (_hK[p] <= k) break; _hN[i] = _hN[p]; _hK[i] = _hK[p]; i = p; }
    _hN[i] = n; _hK[i] = k;
  }
  function heapPop() {
    const n = _hN[0], last = _hN.length - 1, ln = _hN[last], lk = _hK[last];
    _hN.pop(); _hK.pop();
    if (last > 0) {
      let i = 0;
      for (;;) {
        const a = 2 * i + 1, b = a + 1;
        if (a >= last) break;
        const c = b < last && _hK[b] < _hK[a] ? b : a;
        if (_hK[c] >= lk) break;
        _hN[i] = _hN[c]; _hK[i] = _hK[c]; i = c;
      }
      _hN[i] = ln; _hK[i] = lk;
    }
    return n;
  }
  function fieldTo(site, goal) {
    let F = site.fields.get(goal);
    if (F) { site.fields.delete(goal); site.fields.set(goal, F); return F; }
    F = new Map();
    _hN.length = 0; _hK.length = 0;
    F.set(goal, 0); heapPush(goal, 0);
    while (_hN.length) {
      const k0 = _hK[0], n = heapPop();
      if (k0 > F.get(n)) continue;
      if (k0 > FIELD_R) break;
      for (let j = 0; j < 4; j++) {
        const e = site.nadj[n * 4 + j]; if (e < 0) continue;
        const o = other(site, e, n), k = k0 + site.elen[e] + (site.ek[e] === 1 ? 8 : 0);
        const cur = F.get(o);
        if (cur === undefined || k < cur) { F.set(o, k); heapPush(o, k); }
      }
    }
    site.fields.set(goal, F);
    if (site.fields.size > FIELD_LRU) site.fields.delete(site.fields.keys().next().value);
    return F;
  }
  // at node n having arrived by edge eIn: the next edge toward the goal
  function chooseNext(g, n, eIn) {
    const site = SITES[gSite[g]];
    const fleeing = gMode[g] === MODE.FLEE;
    // the pavement with the spot on it, when we are at one of its ends
    if (!fleeing && gSpot[g] >= 0) {
      const sp = site.spots[gSpot[g]];
      if (sp) for (let k = 0; k < 4; k++) if (site.nadj[n * 4 + k] === sp.e) return sp.e;
    }
    const F = !fleeing && gGoalN[g] >= 0 ? fieldTo(site, gGoalN[g]) : null;
    const here = fleeing ? 0 : Math.hypot(site.nx[n] - gGX[g], site.nz[n] - gGZ[g]);
    let best = -1, bs = 1e18, alt = -1, viaField = false;
    for (let k = 0; k < 4; k++) {
      const e = site.nadj[n * 4 + k];
      if (e < 0) continue;
      if (e === eIn) { alt = e; continue; }
      const o = other(site, e, n);
      let sc;
      if (fleeing) sc = -Math.hypot(site.nx[o] - gPX[g], site.nz[o] - gPZ[g]) + rnd() * 4;
      else {
        const f = F ? F.get(o) : undefined;
        if (f !== undefined) { sc = f + site.elen[e] + (site.ek[e] === 1 ? 8 : 0) + rnd() * 3 + (dread(site.nx[o], site.nz[o]) ? 700 : 0); viaField = true; }
        else sc = 1e6 + (dread(site.nx[o], site.nz[o]) ? 700 : 0) + Math.hypot(site.nx[o] - gGX[g], site.nz[o] - gGZ[g]) + (site.ek[e] === 1 ? 9 : 0) + rnd() * 5;
      }
      if (sc < bs) { bs = sc; best = e; }
    }
    if (best < 0) best = alt;
    if (!fleeing && !viaField && best >= 0) {
      // out of every field's reach (a far goal): the straight-line fallback, and
      // a new goal if it stops getting closer
      const o = other(site, best, n);
      const d = Math.hypot(site.nx[o] - gGX[g], site.nz[o] - gGZ[g]);
      if (d >= here - 0.5) { if (++gStall[g] > 5) pickGoal(g); } else if (gStall[g] > 0) gStall[g]--;
    }
    return best;
  }

  // ================================================================ the walk signal (traffic.js's clock)
  let xOpen = true, zOpen = true, xSince = -99, zSince = -99, sigOk = false;
  function signalTick() {
    const ph = CBZ.cityPhase ? (function () { try { return CBZ.cityPhase(); } catch (e) { return null; } })() : null;
    // (an island town has no lights: stop signs, you look and you cross)
    if (!ph || onIsles()) { sigOk = false; xOpen = zOpen = true; return; }
    sigOk = true;
    // walking along x crosses the N-S street: walk while N-S is red and E-W green
    const ox = ph.ns === "red" && ph.ew === "green", oz = ph.ew === "red" && ph.ns === "green";
    if (ox && !xOpen) xSince = CLOCK;
    if (oz && !zOpen) zSince = CLOCK;
    xOpen = ox; zOpen = oz;
  }
  function mayCross(axis, waited, free) {
    if (!sigOk || free) return waited > 1.2;
    return axis === 1 ? (xOpen && CLOCK - xSince < 2.6) : (zOpen && CLOCK - zSince < 2.6);
  }

  // ================================================================ moving a group
  function anchorOnEdge(g) {
    const site = SITES[gSite[g]], e = gE[g], d = gDir[g];
    // (s < 0: a group that queued back from the kerb starts the crossing from there)
    const L = site.elen[e], s = Math.min(gS[g], L), u = d > 0 ? s : L - s;
    gX[g] = eX(site, e, u, 0); gZ[g] = eZ(site, e, u, 0); gY[g] = edgeY(site, e, clamp(u, 0, L));
    gTX[g] = site.etx[e] * d; gTZ[g] = site.etz[e] * d;
  }
  // the lateral centre that keeps right with this width
  function keepRight(g, w) {
    const hw = curHw(g);
    if (w >= hw) return 0;
    return Math.min(0.45, hw - w);
  }
  function slotTarget(g, r) {
    const fx = gFX[g], fz = gFZ[g], rx = -fz, rz = fx;
    let lat = gLat[g] + mLat[r], fwd = mFwd[r];
    if (mLike[r] === DRUNK && gMode[g] === MODE.WALK) { const t = CLOCK + r * 2.7; lat += 0.17 * Math.sin(t * 1.1) + 0.10 * Math.sin(t * 1.9 + 1.3); fwd += 0.12 * Math.sin(t * 0.8); }      // (he cannot hold a line)
    mTX[r] = gX[g] + fx * fwd + rx * lat;
    mTZ[r] = gZ[g] + fz * fwd + rz * lat;
    mTY[r] = gY[g];
  }

  /* WHO ELSE IS ON THE PAVEMENT. The groups knew of each other, of lamps and of trees, and of nobody else:
     a resident who stopped to look round, a guard before his bank and an officer at the corner were walked
     through (a small stage of downtown, 40 s: 38 times), and so were you. Read again on every beat, the near ones only. */
  const AFOOT = [], gOther = new Uint8Array(GMAX); let nAfoot = 0;
  function afoot() { return AFOOT[nAfoot++] || (AFOOT[nAfoot - 1] = { site: null, x: 0, z: 0, e: 0, u: 0, v: 0, vu: 0, r: 0, g: -1, still: false }); }
  function onFoot(x, z, vx, vz, r) {
    let b = null;
    for (let i = 0; i < SITES.length; i++) {
      const site = SITES[i]; if (!site) continue;
      const q = nearestSide(site, x, z, 2.6); if (!q || Math.abs(q.v) > site.ehw[q.e] + 0.5) continue;
      b = afoot(); const a = site.ea[q.e], c = site.eb[q.e], L = site.elen[q.e] || 1;
      b.g = -1; b.still = vx * vx + vz * vz < 0.04; b.site = site; b.x = x; b.z = z; b.e = q.e; b.u = q.u; b.v = q.v; b.r = r; b.vu = (vx * (site.nx[c] - site.nx[a]) + vz * (site.nz[c] - site.nz[a])) / L;
      return;
    }
    b = afoot(); b.g = -1; b.still = vx * vx + vz * vz < 0.04; b.site = null; b.e = -2; b.x = x; b.z = z;      // (off the pavement, before a door: nobody forms up on him)
  }
  function lookAfoot(P, n) {
    if (n) { onFoot(P.x, P.z, 0, 0, 0.65); for (let k = 0; k < n; k++) if (Math.hypot(EYES[k].x - P.x, EYES[k].z - P.z) < 45) return; }      // (they are together: seen already)
    for (let w = 0; w < 2; w++) {
      const L = w ? CBZ.cityCops : CBZ.cityPeds; if (!L) continue;
      for (let i = 0; i < L.length; i++) {
        const p = L[i]; if (!p || !p.pos || p._parked || p.inCar || p.culled || p.enterT > 0 || Math.abs(p.pos.x - P.x) > 60 || Math.abs(p.pos.z - P.z) > 60) continue;
        const r = p._streetRow; if (r >= 0 && mG[r] >= 0 && mRig[r] >= 0 && POOL[mRig[r]] && POOL[mRig[r]].ped === p) continue;      // (one of theirs: his group has a lane)
        if (Math.abs((p.pos.y || 0) - (P.y || 0)) > 12) continue;
        const m = p._mv; onFoot(p.pos.x, p.pos.z, m && !p.dead ? m.vx || 0 : 0, m && !p.dead ? m.vz || 0 : 0, p.dead ? 0.85 : 0.6);
      }
    }
    for (let g = 0; g < gHi; g++) {
      if (!gUsed[g] || gMode[g] !== MODE.WAIT || Math.abs(gX[g] - P.x) > 60 || Math.abs(gZ[g] - P.z) > 60) continue;
      for (let k = 0; k < GM; k++) { const r = gMem[g * GM + k]; if (r < 0) continue; const b = afoot(); b.site = SITES[gSite[g]]; b.g = g; b.e = -1; b.x = S.x[r]; b.z = S.z[r]; b.vu = 0; b.r = 0.55; b.still = true; }
    }
    const Y = CBZ.player;
    if (!n && Y && Y.pos && !Y.driving && !Y.dead) {
      const h = Math.max(0.03, CLOCK - youT), vx = (Y.pos.x - youX) / h, vz = (Y.pos.z - youZ) / h, near = h < 0.6 && Math.abs(vx) + Math.abs(vz) < 14;
      youX = Y.pos.x; youZ = Y.pos.z; youT = CLOCK; onFoot(youX, youZ, near ? vx : 0, near ? vz : 0, 0.65);
    }
  }
  let youX = 0, youZ = 0, youT = -9;

  // obstacles and oncoming people on this pavement: the free lane for a group of width w
  const _blk = [];
  function laneFor(g, w, want) {
    const site = SITES[gSite[g]], e = gE[g], d = gDir[g];
    if (!site || e < 0) return want;
    const hw = site.ehw[e], L = site.elen[e];
    const s = gS[g];
    _blk.length = 0;
    // static: lamps, trees, bins, benches (travel frame: v_t = d * v)
    const o0 = site.obsS[e], on = site.obsN[e];
    for (let k = 0; k < on; k++) {
      const su = d > 0 ? site.obsU[o0 + k] : L - site.obsU[o0 + k];
      const ah = su - s;
      if (ah < -1.2 || ah > 3.2) continue;
      const v = d * site.obsV[o0 + k], rr = site.obsR[o0 + k] + 0.32;
      _blk.push(v - rr, v + rr);
    }
    // people standing on it (a chat circle, a queue), and oncoming groups
    let h = site.eHead[e];
    let oncoming = false, slowTo = 1e9, after = -1;
    while (h >= 0) {
      if (h !== g) {
        const hs = gDir[h] === d ? gS[h] : L - gS[h];
        const ah = hs - s;
        if (gMode[h] === MODE.STAND && gWide[h] > 0) {
          // (a queue is long: from its first man to its last)
          const a0 = gU1[h] > gU0[h] ? (d > 0 ? gU0[h] : L - gU1[h]) - s : ah, a1 = gU1[h] > gU0[h] ? (d > 0 ? gU1[h] : L - gU0[h]) - s : ah;
          if (a1 > -1.5 && a0 < 3.5) { const v = gLat[h] * d; _blk.push(v - gWide[h], v + gWide[h]); }
        } else if (gMode[h] === MODE.WALK || gMode[h] === MODE.CROSS) {
          if (gDir[h] !== d) { if (ah > 0 && ah < 7) { oncoming = true; gFileT[h] = Math.max(gFileT[h], 2.4); } }
          else {
            if (ah > 0.3 && ah < 2.6 && gCur[h] < gCur[g]) slowTo = Math.min(slowTo, gCur[h]);
            // (level with me or a step ahead: his lane is taken, mine is another)
            if (ah > (h < g ? -0.9 : 0.05) && ah < 1.5) { const v = gLat[h], q = gFileT[h] > 0 || gN[h] < 2 ? 0.3 : 0.62; _blk.push(v - q, v + q); if (ah > 0.05 || ah > -0.05 && h < g) after = h; }
          }
        }
      }
      h = gNxE[h];
    }
    // whoever is on it and not of the street: a resident who has stopped, a guard at his door, an officer, you
    const kerb = gPre[g] >= 0 && gPreE[g] === e && site.ek[gPre[g]] === 1;      // (who will wait there himself stops behind them)
    for (let k = 0; k < nAfoot; k++) {
      const b = AFOOT[k]; if (b.site !== site || b.e !== e && b.g < 0) continue;
      if (b.g >= 0) {      // (one who waits at the kerb: at a corner, so on both its pavements)
        if (b.g === g || kerb || Math.abs(b.x - gX[g]) > 4 || Math.abs(b.z - gZ[g]) > 4) continue;
        const q = project(site, e, b.x, b.z); if (Math.abs(q.v) > hw + 0.3) continue; b.u = q.u; b.v = q.v;
      }
      const ah = (d > 0 ? b.u : L - b.u) - s, to = b.vu * d;
      if (ah < -0.8 || ah > (to < -0.3 ? 5.5 : 3.2) || to > gCur[g] - 0.1) continue;      // (who goes my way as fast as I do is nobody to pass)
      const v = d * b.v; _blk.push(v - b.r, v + b.r);
    }
    if (oncoming) gFileT[g] = Math.max(gFileT[g], 2.4);
    if (slowTo < 1e9) gCur[g] = Math.min(gCur[g], slowTo + 0.05);
    if (!_blk.length) return want;
    // the free intervals of [-hw, hw] and the nearest one to `want` that fits
    // (in a town whoever finds the pavement shut steps out into the road and round: the street is on the pavement's left)
    const out = site.town ? 1.9 : 0, lo0 = -hw + 0.12 - (d > 0 ? out : 0), hi0 = hw - 0.12 + (d > 0 ? 0 : out), wantIn = clamp(want, -hw + 0.12, hw - 0.12);
    let bestC = want, bestD = 1e9, fits = false, wide = -1, wideC = want;
    // sweep: candidate interval edges
    const cuts = [lo0, hi0];
    for (let i = 0; i < _blk.length; i++) cuts.push(clamp(_blk[i], lo0, hi0));
    cuts.sort(function (a, b) { return a - b; });
    for (let i = 0; i + 1 < cuts.length; i++) {
      const a = cuts[i], b = cuts[i + 1];
      if (b - a < 0.05) continue;
      const m = (a + b) / 2;
      let free = true;
      for (let k = 0; k < _blk.length; k += 2) if (m > _blk[k] && m < _blk[k + 1]) { free = false; break; }
      if (!free) continue;
      // grow to the full free run
      let A = a, B = b;
      for (let j = i + 1; j + 1 < cuts.length; j++) { const mm = (cuts[j] + cuts[j + 1]) / 2; let f2 = true; for (let k = 0; k < _blk.length; k += 2) if (mm > _blk[k] && mm < _blk[k + 1]) { f2 = false; break; } if (!f2) break; B = cuts[j + 1]; }
      if (B - A > wide) { wide = B - A; wideC = (A + B) / 2; }
      if (B - A >= 2 * w) {
        const c = clamp(want, A + w, B - w), dd = Math.abs(c - wantIn);
        if (dd < bestD) { bestD = dd; bestC = c; fits = true; }
      }
    }
    if (fits) return bestC;
    gFileT[g] = Math.max(gFileT[g], 0.8);          // no room abreast: single file through the gap
    if (after >= 0) gCur[g] = Math.min(gCur[g], Math.max(0.3, gCur[after] * 0.6));      // (and nobody walks in the back of the ones before him: he lets them get ahead)
    if (wide > 0) return wideC;
    // (nothing free, a bin on the one side and a guard on the other: where he brushes past them, not through the man)
    let best = 1e9;
    for (let i = 0; i < cuts.length; i++) {
      let in_ = 0; for (let k = 0; k < _blk.length; k += 2) in_ = Math.max(in_, Math.min(cuts[i] - _blk[k], _blk[k + 1] - cuts[i]));
      if (in_ < best - 0.02 || in_ < best + 0.02 && Math.abs(cuts[i] - wantIn) < Math.abs(bestC - wantIn)) { best = in_; bestC = cuts[i]; }
    }
    return bestC;
  }

  function stepAnchor(g, dt) {
    const site = SITES[gSite[g]];
    let left = gCur[g] * dt;
    let guard = 4;
    while (left > 0 && guard-- > 0) {
      const e = gE[g], L = site.elen[e];
      // the goal spot is on this pavement: stop there
      if (gSpot[g] >= 0 && gMode[g] === MODE.WALK) {
        const sp = site.spots[gSpot[g]];
        if (sp && sp.e === e) {
          const su = gDir[g] > 0 ? sp.u : L - sp.u;
          if (gS[g] <= su && gS[g] + left >= su) { gS[g] = su; anchorOnEdge(g); arriveSpot(g, sp); return; }
        }
      }
      const room = L - gS[g], n = gDir[g] > 0 ? site.eb[e] : site.ea[e];
      /* AT THE KERB. Who means to cross stops where he comes to it, behind whoever stands
         there already, turns to the road where he stands, and goes. (The corner used to have
         a waiting place of its own, in the crossing's line, and the whole formation swung
         round it: everybody walked to a new spot and turned with his walk, right round and
         back, at every kerb of every street.) */
      if (gMode[g] === MODE.WALK && site.ek[e] === 0) {
        const stop = 0.35 + site.nwait[n] * 1.15;
        if (room - left < stop) {
          if (gPreE[g] !== e) {
            if (gSpot[g] < 0 && Math.hypot(site.nx[n] - gGX[g], site.nz[n] - gGZ[g]) < 6) pickGoal(g);
            gPre[g] = chooseNext(g, n, e); gPreE[g] = e;
          }
          if (gPre[g] >= 0 && site.ek[gPre[g]] === 1) {
            gS[g] = clamp(L - stop, gS[g], L); anchorOnEdge(g);
            gMode[g] = MODE.WAIT; gT[g] = 0; gNextE[g] = gPre[g]; gPreE[g] = -1; gWaitN[g] = n; site.nwait[n] = Math.min(255, site.nwait[n] + 1);
            const o = other(site, gNextE[g], n), cx = site.nx[o] - site.nx[n], cz = site.nz[o] - site.nz[n], cl = Math.hypot(cx, cz) || 1;
            gTX[g] = cx / cl; gTZ[g] = cz / cl; asTheyStand(g);
            return;
          }
        }
      }
      if (left < room) { gS[g] += left; left = 0; break; }
      left -= room; gS[g] = L;
      if (gMode[g] === MODE.CROSS) gMode[g] = MODE.WALK;   // over the road: back on the pavement
      // a far-off goal reached: the next one
      if (gSpot[g] < 0 && gMode[g] !== MODE.FLEE && Math.hypot(site.nx[n] - gGX[g], site.nz[n] - gGZ[g]) < 6) pickGoal(g);
      const next = gPreE[g] === e ? gPre[g] : chooseNext(g, n, e); gPreE[g] = -1;
      if (next < 0) { gDir[g] = -gDir[g]; gS[g] = 0; break; }
      gDir[g] = site.ea[next] === n ? 1 : -1;
      gE[g] = next; gS[g] = 0;
      if (site.ek[next] === 1 && gMode[g] !== MODE.FLEE) gMode[g] = MODE.CROSS;   // (fleeing: straight over, still fleeing)
      enterEdge(g, next);
    }
    anchorOnEdge(g);
  }

  // ================================================================ activities
  function arriveSpot(g, sp) {
    if (sp.type === "door" && gKind[g] <= KIND.YOUNG) {
      // going in
      gMode[g] = MODE.DOOR_IN; gT[g] = 0; gT2[g] = 0;
      return;
    }
    // a walking group stops for a while: what it does there, and who it
    // goes back to being when it walks on
    gKind0[g] = gKind[g] <= KIND.YOUNG ? gKind[g] : gKind0[g];
    if (sp.type === "bench") gKind[g] = KIND.BENCH;
    else if (sp.type === "bus") gKind[g] = KIND.BUS;
    else gKind[g] = gN[g] >= 2 && rnd() < 0.7 ? KIND.CHAT : KIND.BROWSE;
    startStand(g, false);
  }
  function startStand(g, spawned) {
    const site = SITES[gSite[g]], sp = site.spots[gSpot[g]];
    gMode[g] = MODE.STAND; gT[g] = 0; gT2[g] = 0;
    const kind = gKind[g];
    // passers-by stop for less time than the people who were there first
    const k = spawned ? 1 : 1.15;
    const dur = k * (kind === KIND.CHAT ? 25 + rnd() * 95 : kind === KIND.QUEUE ? 40 + rnd() * 60 : kind === KIND.SMOKE ? 40 + rnd() * 110
      : kind === KIND.BUS ? 30 + rnd() * 90 : kind === KIND.BENCH ? 40 + rnd() * 160 : 8 + rnd() * 16);
    gT2[g] = dur;
    standLayout(g, sp);
    if (spawned) {
      const ms = members(g, _ms);
      for (const r of ms) { S.x[r] = mTX[r]; S.z[r] = mTZ[r]; S.y[r] = mTY[r]; S.yaw[r] = mFace[r]; }
    }
  }
  // where each member stands for this activity, which way they face, what they do
  function standLayout(g, sp, other, keep) {      // keep: a line that shuffles up stays on its side of the door
    const site = SITES[gSite[g]], ms = members(g, _ms), n = ms.length, kind = gKind[g];
    const e = sp.e, hw = site.ehw[e];
    const y = edgeY(site, e, sp.u);
    let side = (sp.id & 1) ? 1 : -1; const su = other && sp.type === "front" ? clamp(sp.u + 2.1, 0.5, site.elen[e] - 0.5) : sp.u;
    // (in a town: to the side of the door where the pavement goes on for as long as they need)
    if (site.town && sp.type === "door") {
      const need = kind === KIND.QUEUE ? 1.4 + n * 0.78 : 2.8, dir = sp.tx * site.etx[e] + sp.tz * site.etz[e] > 0 ? 1 : -1, L = site.elen[e];
      const room = function (q) { return q * dir > 0 ? L - sp.u : sp.u; };
      if (room(side) < need && room(-side) > room(side)) side = -side;
    }
    if (other) side = -side;
    gWide[g] = 0; gLat[g] = 0; gU0[g] = gU1[g] = 0;
    const th0 = rnd() * TAU;                                                // (one turn for the whole circle: each of them had his own, and two in three circles somebody stood in somebody else)
    for (let i = 0; i < n; i++) {
      const r = ms[i];
      let x = sp.x, z = sp.z, face = 0, clip = 0, yy = y, benchOf = null;
      if (kind === KIND.BENCH && sp.seat) {
        let seat = sp.seat;
        if (i === 1) { const t = pairSeat(site, sp); if (t) seat = t.seat; }
        benchOf = seat; x = seat.x; z = seat.z; yy = (seat.y || y) + 0.45; face = seat.face || 0; clip = 4;
      } else if (sp.type === "place") {
        const kids = mKid[r], rr = kids ? 1.0 + 0.16 * n : 0.55 + 0.07 * n, th = (gSer[g] % 7) + i * TAU / n;
        x = sp.x + Math.cos(th) * rr; z = sp.z + Math.sin(th) * rr; yy = sp.y; face = Math.atan2(sp.x - x, sp.z - z); clip = kids && i & 1 ? 0 : 1;
      } else if (kind === KIND.BUS) {
        const u = clamp(sp.u + (i - (n - 1) / 2) * 1.1 + (rnd() - 0.5) * 0.4, 0.3, site.elen[e] - 0.3), v = -hw * 0.45;
        x = eX(site, e, u, v); z = eZ(site, e, u, v);
        face = Math.atan2(site.etz[e], -site.etx[e]);          // toward the road (-v)
        clip = rnd() < 0.3 ? 2 : 0;
        gWide[g] = 0.45; gLat[g] = v;
      } else if (sp.type === "door") {
        const ex = sp.ex, ez = sp.ez, tx = sp.tx * side, tz = sp.tz * side;
        // (a front right on a two metre footway: they keep to the wall, and half of it stays free)
        const tight = !site.town && sp.kd + hw < 2.8;
        if (kind === KIND.CHAT && tight) {
          const ru = 0.45 + 0.05 * n, rr = n < 3 ? 0.06 : 0.34, out = rr + 0.15, cx = sp.x + ex * out + tx * (1.3 + ru), cz = sp.z + ez * out + tz * (1.3 + ru), th = i * TAU / n;
          x = cx + tx * Math.cos(th) * ru + ex * Math.sin(th) * rr; z = cz + tz * Math.cos(th) * ru + ez * Math.sin(th) * rr; face = Math.atan2(cx - x, cz - z); clip = 1;
        } else if (kind === KIND.CHAT) {
          // (a town's shop doors are right on the pavement: a smaller circle, close to the wall)
          const out = site.town ? clamp(sp.kd * 0.6, 0.85, 1.6) : clamp(sp.kd * 0.45, 1.2, 1.8), cx = sp.x + ex * out + tx * 1.7, cz = sp.z + ez * out + tz * 1.7;
          const rr = site.town ? 0.5 : Math.min(0.5 + 0.07 * n, out - 0.4), th = th0 + i * TAU / n;
          x = cx + Math.cos(th) * rr; z = cz + Math.sin(th) * rr; face = Math.atan2(cx - x, cz - z); clip = 1;
        } else if (kind === KIND.QUEUE) {
          const o = tight ? 0.2 : 0.75; x = sp.x + ex * o + tx * (1.0 + i * 0.78); z = sp.z + ez * o + tz * (1.0 + i * 0.78);
          face = Math.atan2(-tx, -tz); clip = rnd() < 0.3 ? 2 : 0;
        } else if (kind === KIND.SMOKE) {
          const o = tight ? 0.1 : 0.55; x = sp.x + ex * o + tx * (1.9 + i * 0.75); z = sp.z + ez * o + tz * (1.9 + i * 0.75);
          face = Math.atan2(ex + tx * (i & 1 ? 0.8 : -0.8), ez + tz * (i & 1 ? 0.8 : -0.8)); clip = i === 1 ? 1 : 3;
        } else {
          const o = tight ? 0.1 : 0.6; x = sp.x + ex * o + tx * (2.4 + i * 0.6); z = sp.z + ez * o + tz * (2.4 + i * 0.6);
          face = Math.atan2(-ex, -ez); clip = 0;
        }
      } else {
        // a shop front on the pavement: building at +v
        const room = hw;
        if (kind === KIND.CHAT) {
          // (on a two metre footway they stand along the wall, face to face, and leave the half of it free: a round
          // one of three took all of it, and everybody who came by walked through them)
          const slim = room < 1.2, ru = slim ? 0.45 + 0.05 * n : Math.min(0.5 + 0.07 * n, room - 0.45), rr = slim ? (n < 3 ? 0.06 : 0.34) : ru, vc = hw - (slim ? rr + 0.02 : rr + 0.25);
          const cu = clamp(su, ru + 0.2, Math.max(ru + 0.2, site.elen[e] - ru - 0.2)), th = (slim ? 0 : th0) + i * TAU / n, du = Math.cos(th) * ru, dv = Math.sin(th) * rr;
          x = eX(site, e, cu + du, vc + dv); z = eZ(site, e, cu + du, vc + dv); face = Math.atan2(eX(site, e, cu, vc) - x, eZ(site, e, cu, vc) - z); clip = 1;
          gWide[g] = rr + (slim ? 0.28 : 0.35); gLat[g] = vc;
        } else if (kind === KIND.SMOKE) {
          const v = hw - 0.3, u = clamp(su + i * 0.8, 0.3, site.elen[e] - 0.3);
          x = eX(site, e, u, v); z = eZ(site, e, u, v); face = Math.atan2(site.etz[e], -site.etx[e]) + (i ? 0.9 : -0.9); clip = i === 1 ? 1 : 3;
          gWide[g] = 0.4; gLat[g] = v;
        } else {
          const v = hw - 0.28, u = clamp(su + i * 0.62, 0.3, site.elen[e] - 0.3);
          x = eX(site, e, u, v); z = eZ(site, e, u, v); face = Math.atan2(-site.etz[e], site.etx[e]); clip = 0;
          gWide[g] = 0.35; gLat[g] = v;
        }
      }
      mTX[r] = x; mTZ[r] = z; mTY[r] = yy; mFace[r] = face; mStand[r] = clip; mSeat[r] = clip === 4 ? benchOf : null;
    }
    gX[g] = sp.x; gZ[g] = sp.z; gY[g] = sp.type === "place" ? sp.y : y;
    // whoever stands at a door that opens on the pavement stands ON the pavement: people go round them
    if (sp.type === "door" && n) {
      let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
      for (let i = 0; i < n; i++) { const q = project(site, e, mTX[ms[i]], mTZ[ms[i]]); u0 = Math.min(u0, q.u); u1 = Math.max(u1, q.u); v0 = Math.min(v0, q.v); v1 = Math.max(v1, q.v); }
      if (v0 - 0.3 < hw && v1 + 0.3 > -hw) { gU0[g] = u0 - 0.2; gU1[g] = u1 + 0.2; gLat[g] = (v0 + v1) / 2; gWide[g] = (v1 - v0) / 2 + 0.34; }
    }
    // (somebody stands there already, the shop's guard or a resident: to the other side of the door, or two steps on)
    if (!keep && !other && sp.type !== "place" && sp.type !== "bench") for (const r of ms) for (let k = 0; k < nAfoot; k++) if (AFOOT[k].still && Math.abs(AFOOT[k].x - mTX[r]) < 0.55 && Math.abs(AFOOT[k].z - mTZ[r]) < 0.55) { standLayout(g, sp, true); return; }
    gOther[g] = other ? 1 : 0;
  }
  // done standing: walk on together from the spot's pavement
  function rejoin(g) {
    const site = SITES[gSite[g]];
    let e = gE[g], u = 0;
    if (gSpot[g] >= 0) {
      const sp = site.spots[gSpot[g]];
      if (sp) { e = sp.e; u = sp.u; sp.occ = Math.max(0, sp.occ - 1); }
      gSpot[g] = -1;
    } else if (e >= 0) {
      const q = project(site, e, gX[g], gZ[g]); u = clamp(q.u, 0, site.elen[e]);
    }
    if (e < 0) { const q = nearestSide(site, gX[g], gZ[g], 30); if (!q) return false; e = q.e; u = q.u; }
    if (site.ek[e] === 1) { const q = nearestSide(site, gX[g], gZ[g], 30); if (q) { e = q.e; u = q.u; } }
    gE[g] = e; gDir[g] = rnd() < 0.5 ? 1 : -1; gS[g] = gDir[g] > 0 ? u : site.elen[e] - u;
    gMode[g] = MODE.WALK; gWide[g] = 0;
    if (gKind[g] > KIND.YOUNG) gKind[g] = gKind0[g] >= 0 && gKind0[g] <= KIND.YOUNG && (gN[g] > 1 || gKind0[g] === KIND.SOLO) ? gKind0[g] : (gN[g] > 1 ? KIND.FRIENDS : KIND.SOLO);
    gKind0[g] = -1; gGoalN[g] = -1;
    enterEdge(g, e);
    anchorOnEdge(g);
    pickGoal(g);
    const w = formation(g);
    gLat[g] = keepRight(g, w);
    gFX[g] = gTX[g]; gFZ[g] = gTZ[g];
    // the slots start where each one is standing and ease into the walking
    // formation: they gather as they set off, nobody is teleported to a slot
    for (const r of members(g, _ms)) mStand[r] = 0;
    asTheyStand(g);
    return true;
  }
  // the way the group faces is the new one, and everybody's place in it is where he is
  function asTheyStand(g) {
    const ms = members(g, _ms2), t = stamp(); gFX[g] = gTX[g]; gFZ[g] = gTZ[g]; const fx = gFX[g], fz = gFZ[g];
    for (const r of ms) {
      const a = mRig[r] >= 0 ? 0 : Math.min(0.6, Math.max(0, t - S.posT[r])), dx = S.x[r] + S.vx[r] * a - gX[g], dz = S.z[r] + S.vz[r] * a - gZ[g];
      mFwd[r] = dx * fx + dz * fz; mLat[r] = dx * -fz + dz * fx - gLat[g];
    }
  }

  // ================================================================ despawn
  function removeRow(r) {
    if (mRig[r] >= 0) unpromote(r);
    notHim(r);
    if (mG[r] >= 0) dropMember(r);
    const G = storeGroup();
    if (G && S.life[r] === ST.ALIVE && S.grp[r] === G.ix) G.remove(r);
  }
  function removeGroup(g) {
    const ms = members(g, _ms2);
    for (const r of ms) removeRow(r);
    if (gUsed[g]) freeGroup(g);
  }

  // ================================================================ the group step
  function tickGroup(g, dt) {
    const site = SITES[gSite[g]];
    if (!site) { removeGroup(g); return; }
    const ms = members(g, _ms);
    // panic: a member the store set running (a shot, a blast, a car) runs the group
    let panicR = -1;
    for (const r of ms) if (S.panicT[r] > 0 && S.life[r] === ST.ALIVE && ST.clock() >= S.reactT[r]) { panicR = r; break; }
    if (panicR >= 0 && gMode[g] !== MODE.FLEE) startFlee(g, S.fleeX[panicR], S.fleeZ[panicR]);
    if (gFileT[g] > 0) gFileT[g] -= dt;
    gCur[g] += (gSpd[g] - gCur[g]) * Math.min(1, dt * 1.5);
    if (gMode[g] === MODE.WALK && gE[g] >= 0 && site.ek[gE[g]] === 0) aheadOf(g, dt);
    const mode = gMode[g];
    if (mode === MODE.GAZE) {
      gT[g] += dt; gCur[g] = 0; formation(g, ms); if (gT[g] > gT2[g]) turnBack(g);
    } else if (mode === MODE.WALK || mode === MODE.CROSS || mode === MODE.FLEE) {
      if (mode === MODE.FLEE) {
        let any = false;
        for (const r of ms) if (S.panicT[r] > 0) { any = true; break; }
        if (!any) { gMode[g] = MODE.WALK; gSpd[g] = gT2[g] || gSpd[g]; pickGoal(g); }
        gCur[g] = 3.7;
      } else if (mode === MODE.CROSS) gCur[g] = Math.max(gCur[g], Math.max(gSpd[g] * 1.25, 1.6));
      // wait for whoever is behind (members far from their slots)
      let lag = 0;
      lag = lagOf(ms, g);
      const w = formation(g, ms);
      const want = keepRight(g, w);
      const lane = gE[g] >= 0 ? laneFor(g, w, want) : want;
      if (mode !== MODE.FLEE) {
        if (lag > 1.1) gCur[g] = 0; else if (lag > 0.7) gCur[g] *= 0.4;
      } else if (lag > 2) gCur[g] = 2.6;                                      // (they do not cut the corner of a house to catch up)
      /* FIRST ONTO THE PAVEMENT, THEN ALONG IT. Whoever stood before a door set off with the
         two or three metres he stood off the pavement, and lost them at 1.4 m a second while
         he walked: along the wall, and with a shot behind him nine metres of it, through the
         house next door (page r48/feet: a runner ninety centimetres deep in its plinth). The
         group waits on the spot until the last of them is out. */
      const wide = curHw(g) + 0.12;
      for (const r of ms) if (Math.abs(mLat[r] - mSLat[r]) > 0.1 && Math.abs(mLat[r]) > wide) { gCur[g] = 0; break; }
      { const q = (mode === MODE.FLEE ? 1.6 : 0.75) * dt; gLat[g] += clamp(lane - gLat[g], -q, q); }      // (a walker eases round a lamp post; at 1.2 m a second he turned to it and turned back)
      stepAnchor(g, dt);
    } else if (mode === MODE.WAIT) {
      gT[g] += dt;
      const e2 = gNextE[g];
      // stragglers first, then the signal
      let lag = 0;
      lag = lagOf(ms);
      if (lag < 1.2 && mayCross(site.eaxis[e2], gT[g], site.eFree ? site.eFree[e2] : 0)) {
        const from = gWaitN[g] >= 0 ? gWaitN[g] : nodeAt(g);
        unwait(g);
        gDir[g] = site.ea[e2] === from ? 1 : -1;
        // (from where they stand: as far back on the crossing's own line as the foremost of them)
        let front = -9; for (const r of ms) front = Math.max(front, (S.x[r] - site.nx[from]) * gTX[g] + (S.z[r] - site.nz[from]) * gTZ[g]);
        gE[g] = e2; gS[g] = clamp(front, -4, 0); gMode[g] = MODE.CROSS;
        enterEdge(g, e2);
        anchorOnEdge(g);
        { let q = 0; for (const r of ms) q += (S.x[r] - gX[g]) * -gTZ[g] + (S.z[r] - gZ[g]) * gTX[g]; gLat[g] = clamp(q / Math.max(1, ms.length), -curHw(g) + 0.3, curHw(g) - 0.3); }      // (in the lane they stand in: all of them on one line, two groups that had waited side by side walked over in one another)
        asTheyStand(g);
      } else if (gT[g] > 40) {
        // given up on this corner: go round the block instead
        unwait(g);
        gMode[g] = MODE.WALK; gDir[g] = -gDir[g]; gS[g] = Math.max(0, site.elen[gE[g]] - gS[g]); anchorOnEdge(g); asTheyStand(g); pickGoal(g);
      }
      formation(g, ms);
    } else if (mode === MODE.STAND || mode === MODE.HELP) {
      gT[g] += dt;
      if (gKind[g] === KIND.QUEUE && mode === MODE.STAND) {
        // the front of the line goes in every so often; the rest shuffle up
        if (gT[g] > 9 + (gSer[g] % 7)) {
          gT[g] = 0;
          const front = ms[0];
          // ...but only when nobody is watching the door: in view he waits his turn
          if (front >= 0 && ms.length > 1) {
            if (!outOfSight(front)) gT[g] = 6 + (gSer[g] % 7);
            else { removeRow(front); if (!gUsed[g]) return; standLayout(g, site.spots[gSpot[g]], !!gOther[g], true); return; }
          }
        }
      }
      if (mode === MODE.STAND && gKind[g] === KIND.CHAT) {
        // one speaks at a time
        gTalkT[g] -= dt;
        if (gTalkT[g] <= 0) { gTalkT[g] = 2.5 + rnd() * 4; gTalk[g] = (gTalk[g] + 1 + ((rnd() * 2) | 0)) % Math.max(1, ms.length); }
        for (let i = 0; i < ms.length; i++) mStand[ms[i]] = i === gTalk[g] ? 1 : 0;
      }
      // (at a place they stay while it lasts, and go together: home through the gate, or back in at the door)
      const pl = mode === MODE.STAND && gSpot[g] >= 0 && site.spots[gSpot[g]].type === "place" ? site.spots[gSpot[g]] : null;
      if (pl) {
        if (pl.now) gT2[g] = gT[g] + 2 + (gSer[g] % 11);
        else if (gT[g] > gT2[g]) { gMode[g] = pl.inn && !(pl.last && pl.last.then === "home") ? MODE.DOOR_IN : MODE.DOOR_OUT; gT[g] = 0; gKind[g] = gKind0[g] >= 0 ? gKind0[g] : KIND.FRIENDS; for (const r of ms) mStand[r] = 0; }
      } else if (mode === MODE.STAND && gT[g] > gT2[g]) {
        const sp = gSpot[g] >= 0 ? site.spots[gSpot[g]] : null;
        const kind = gKind[g];
        if (kind === KIND.SMOKE && sp && sp.type === "door") { gMode[g] = MODE.DOOR_IN; gT[g] = 1e3; gT2[g] = 0; }   // break over: back inside
        else if (kind === KIND.BUS && sp && ms.every(function (r) { return hidden(S.x[r], S.z[r]); })) { removeGroup(g); return; }
        else if (!rejoin(g)) { removeGroup(g); return; }
      }
      if (mode === MODE.HELP && gT[g] > gT2[g]) { if (!rejoin(g)) { removeGroup(g); return; } }
    } else if (mode === MODE.DOOR_IN || mode === MODE.DOOR_OUT) {
      const sp = site.spots[gSpot[g]];
      if (!sp) { removeGroup(g); return; }
      gT[g] += dt * gCur[g];
      if (sp.type === "place") { placeWalk(g, site, sp, ms); if (gUsed[g]) moveMembers(g, ms, dt); return; }
      const fx = eX(site, sp.e, sp.u, site.ehw[sp.e] * 0.5), fz = eZ(site, sp.e, sp.u, site.ehw[sp.e] * 0.5);
      const L = Math.hypot(sp.x - fx, sp.z - fz) || 0.01;
      const t = clamp(gT[g] / L, 0, 1);
      const px = (sp.x - fx) / L, pz = (sp.z - fz) / L;
      if (mode === MODE.DOOR_IN) {
        gX[g] = fx + (sp.x - fx) * t; gZ[g] = fz + (sp.z - fz) * t; gTX[g] = px; gTZ[g] = pz;
        // each one goes in at the door: off the world when nobody sees the
        // doorway, else he stands at it (finishing his cigarette) until then
        // (a smoking break is one to three people at one door: a cheap check)
        /* HIS OWN DOOR: he goes in at it. As a body he walks in and sits down (city/homeward.js); far off he is in when he has reached it */
        let went = false; if (sp.home && CBZ.homeward && !SHELTER) for (const r of ms) {
          const q = mRes[r] ? CBZ.residents.parse(mRes[r]) : null; if (!q || doorOf(site, q.h) !== sp || Math.hypot(S.x[r] - sp.x, S.z[r] - sp.z) > 1.3) continue;
          if (mRig[r] < 0 && !outOfSight(r) && awayFromYou(r) < 45) promoteNow(r);
          if (mRig[r] >= 0) { went = true; const p = POOL[mRig[r]].ped, k = mRes[r]; mRes[r] = null; retire(p); p._crowd = p._street = false; p._streetRow = -1; if (!CBZ.homeward.enter(p, k) && CBZ.leave) { p._res = null; CBZ.residents.body(k, null); CBZ.leave.go(p, { tag: "street" }); } }
          else if (outOfSight(r) || awayFromYou(r) >= 45) { went = true; removeRow(r); }
        }
        if (went || !gUsed[g]) return;
        for (const r of ms) if (mG[r] === g && Math.hypot(S.x[r] - sp.x, S.z[r] - sp.z) < (SHELTER ? 1.1 : 0.4) && (outOfSight(r) || SHELTER && awayFromYou(r) > 18)) removeRow(r);
        if (!gUsed[g]) return;
        // (you go on looking: nobody comes to the door, and he walks on. He stood before it as long as you watched, half a minute of it)
        if (t >= 1 && !SHELTER && (gT2[g] += dt) > 5 + (gSer[g] % 5)) { if (!rejoin(g)) removeGroup(g); return; }
      } else {
        gX[g] = sp.x + (fx - sp.x) * t; gZ[g] = sp.z + (fz - sp.z) * t; gTX[g] = -px; gTZ[g] = -pz;
        if (t >= 1) {
          sp.occ = Math.max(0, sp.occ - 1);
          gSpot[g] = -1;
          const L2 = site.elen[sp.e];
          gE[g] = sp.e; gS[g] = gDir[g] > 0 ? sp.u : L2 - sp.u; gMode[g] = MODE.WALK;
          enterEdge(g, sp.e); anchorOnEdge(g);
        }
      }
      gY[g] = edgeY(site, sp.e, sp.u);
      gLat[g] = 0;
      for (let i = 0; i < ms.length; i++) { mSLat[ms[i]] = 0; mSFwd[ms[i]] = -i * 0.9; }
    }
    moveMembers(g, ms, dt);
  }
  // from a place: through its gate and onto the pavement, or in at its door
  function placeWalk(g, site, sp, ms) {
    const home = gMode[g] === MODE.DOOR_IN, P = [[sp.x, sp.z]];
    if (home) P.push(sp.inn);
    else { if (sp.gate) P.push(sp.gate); P.push([eX(site, sp.e, sp.u, 0), eZ(site, sp.e, sp.u, 0)]); }
    let left = gT[g], i = 0, L = 1;
    for (; i + 1 < P.length; i++) { L = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]) || 0.01; if (left < L) break; left -= L; }
    const end = i + 1 >= P.length, a = P[Math.min(i, P.length - 2)], b = P[Math.min(i + 1, P.length - 1)];
    L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 0.01;
    const t = end ? 1 : left / L;
    gX[g] = a[0] + (b[0] - a[0]) * t; gZ[g] = a[1] + (b[1] - a[1]) * t; gTX[g] = (b[0] - a[0]) / L; gTZ[g] = (b[1] - a[1]) / L;
    gY[g] = groundY(gX[g], gZ[g]); gLat[g] = 0;
    for (let k = 0; k < ms.length; k++) { mSLat[ms[k]] = home || !end ? (k & 1 ? 0.35 : -0.35) : 0; mSFwd[ms[k]] = -(k >> 1) * 0.9; }
    if (!end) return;
    if (home) { for (const r of ms) if (outOfSight(r)) removeRow(r); return; }
    sp.occ = Math.max(0, sp.occ - 1); gSpot[g] = -1; gGoalN[g] = -1; gKind0[g] = -1;
    gDir[g] = rnd() < 0.5 ? 1 : -1; gE[g] = sp.e; gS[g] = gDir[g] > 0 ? sp.u : site.elen[sp.e] - sp.u; gMode[g] = MODE.WALK;
    enterEdge(g, sp.e); anchorOnEdge(g); pickGoal(g);
  }
  // how far behind its slot the slowest member is (a real body held up by
  // the world past 4 m is left to catch up on its own: never a stuck group)
  // (whoever is AHEAD of it stands until it comes up to him: nobody waits for him. They did, he for them and they for
  // him, at four centimetres a second for ten seconds, he in the back of his friend)
  function lagOf(ms, g) {
    let lag = 0;
    for (const r of ms) {
      const dx = mTX[r] - S.x[r], dz = mTZ[r] - S.z[r]; let d = Math.hypot(dx, dz);
      if (g >= 0 && d < 1.6) { const f = dx * gFX[g] + dz * gFZ[g]; if (f < 0) d = Math.abs(dz * gFX[g] - dx * gFZ[g]); }
      if (mRig[r] >= 0 && d > 4) continue;
      if (d > lag) lag = d;
    }
    return lag;
  }
  function nodeAt(g) {
    const site = SITES[gSite[g]], e = gE[g];
    return gDir[g] > 0 ? site.eb[e] : site.ea[e];
  }
  function startFlee(g, fx, fz) {
    unwait(g);
    if (gMode[g] === MODE.STAND || gMode[g] === MODE.HELP || gMode[g] === MODE.DOOR_IN || gMode[g] === MODE.DOOR_OUT) {
      const keep = gSpd[g];
      if (!rejoin(g)) return;
      gSpd[g] = keep;
    }
    gT2[g] = gSpd[g];
    gMode[g] = MODE.FLEE; gPX[g] = fx; gPZ[g] = fz;
    const site = SITES[gSite[g]], e = gE[g];
    if (e >= 0) {
      // run the way that leads away
      const a = site.ea[e], b = site.eb[e];
      const da = Math.hypot(site.nx[a] - fx, site.nz[a] - fz), db = Math.hypot(site.nx[b] - fx, site.nz[b] - fz);
      const want = db >= da ? 1 : -1;
      if (want !== gDir[g]) { gS[g] = site.elen[e] - gS[g]; gDir[g] = want; }
    }
    const ms = members(g, _ms);
    for (const r of ms) mStand[r] = 0;
  }

  /* THEIR WAY LEADS WHERE SOMETHING HAPPENED (city/law.js cityDreadAt). They had not been there for the bang, and strolled past the
     dead to the hole in the house. Now they stop when they see it, look at it for a while, one with his telephone out, and turn back. */
  const _dv = { x: 0, z: 0, r: 0, age: 0, kind: "" };
  const gLook = new Float32Array(GMAX);
  function dread(x, z) { return !!CBZ.cityDreadAt && CBZ.cityDreadAt(x, z, _dv); }
  function aheadOf(g, dt) {
    if ((gLook[g] -= dt) > 0 || !CBZ.cityDreadAt) return false; gLook[g] = 0.6;
    if (dread(gX[g], gZ[g])) {                                                          // in it already: out of it, and not slowly
      if ((_dv.x - gX[g]) * gTX[g] + (_dv.z - gZ[g]) * gTZ[g] > 0 && gE[g] >= 0) turnBack(g);
      gSpd[g] = Math.max(gSpd[g], hasKid(g) ? 1.7 : 2.0); gLook[g] = 2.5; return false;
    }
    if (gSpd[g] > 1.65 && gSpd[g] < 2.05 && !SHELTER) gSpd[g] = 1.4;                       // (out of it: an ordinary walk again)
    let hit = false; for (let k = 1; k <= 3 && !hit; k++) hit = dread(gX[g] + gTX[g] * k * 6, gZ[g] + gTZ[g] * k * 6);
    if (!hit) return false;
    gMode[g] = MODE.GAZE; gT[g] = 0; gT2[g] = 2.5 + rnd() * 6; const dx = _dv.x - gX[g], dz = _dv.z - gZ[g], l = Math.hypot(dx, dz) || 1;
    gTX[g] = dx / l; gTZ[g] = dz / l; asTheyStand(g);
    return true;
  }
  function turnBack(g) {
    const site = SITES[gSite[g]], e = gE[g]; if (e < 0) return; gPreE[g] = -1;
    gMode[g] = MODE.WALK; gDir[g] = -gDir[g]; gS[g] = Math.max(0, site.elen[e] - gS[g]); anchorOnEdge(g); asTheyStand(g); pickGoal(g);
  }

  // the formation turns a corner over a moment (2.4 rad/s), not in a frame:
  // the outside of a row of four swings round instead of jumping
  function turnFormation(g, dt) {
    const a = Math.atan2(gFX[g], gFZ[g]), b = Math.atan2(gTX[g], gTZ[g]);
    let d = b - a;
    d = ((d + Math.PI) % TAU + TAU) % TAU - Math.PI;
    const k = a + clamp(d, -2.0 * dt, 2.0 * dt);
    gFX[g] = Math.sin(k); gFZ[g] = Math.cos(k);
  }
  /* WHAT HE STANDS ON. A row's height was its pavement's, read every twelve metres on the
     bare ground and drawn straight between: it knew no boardwalk, no snow bank, no quay and
     no step, and on a hill the straight line ran under the ground or over it. The near body
     asks CBZ.groundAt and stood on them, so the same man sank as you walked away from him.
     One question for both now, asked again once he has gone a foot's length. (Whoever sits
     keeps his seat's height; an island town has its own ground.) */
  const qX = new Float32Array(CAP), qZ = new Float32Array(CAP), qB = new Float32Array(CAP).fill(NaN), qY = new Float32Array(CAP);
  function footY(r) {
    const x = S.x[r], z = S.z[r], b = mTY[r];
    if (qB[r] === b && Math.abs(x - qX[r]) + Math.abs(z - qZ[r]) < 0.3) return qY[r];
    let y = b; if (CBZ.groundAt && !onIsles()) { try { const v = CBZ.groundAt(x, z, Math.max(b, S.y[r]) + 0.1); if (v > b - 1.5) y = v; } catch (e) {} }
    qX[r] = x; qZ[r] = z; qB[r] = b; qY[r] = y; return y;
  }
  /* A SHOULDER TURNED. Lanes keep whole groups apart; where a lamp post, a queue or two families leave no lane
     for both, each of them gives way by himself: half a step to the side he is already on, while they pass. In
     metres a second to his right. Asked by those who walk, of whoever is on the same pavement. */
  function shoulder(g, r, x, z) {
    const site = SITES[gSite[g]], e = gE[g]; if (!site || e < 0) return 0;
    const rx = -gFZ[g], rz = gFX[g]; let push = 0, now = 0;
    for (let h = site.eHead[e]; h >= 0; h = gNxE[h]) {
      if (h !== g && (Math.abs(gX[h] - x) > 5 || Math.abs(gZ[h] - z) > 5)) continue;
      for (let k = 0; k < GM; k++) {
        const q = gMem[h * GM + k]; if (q < 0 || q === r) continue;
        const dx = S.x[q] - x, dz = S.z[q] - z; if (dx > 0.8 || dx < -0.8 || dz > 0.8 || dz < -0.8) continue;
        if (!now) now = stamp();
        const age = Math.min(0.3, Math.max(0, now - S.posT[q])), ex = dx + S.vx[q] * age, ez = dz + S.vz[q] * age, d = Math.hypot(ex, ez); if (d > 0.58) continue;
        const lat = ex * rx + ez * rz; push += (lat > 0.03 || lat > -0.03 && (h === g ? q > r : false) ? -1 : 1) * (0.58 - d) * 2.4;
      }
    }
    return clamp(push, -0.9, 0.9);
  }
  // every member toward its slot (walking) or its spot (standing)
  function moveMembers(g, ms, dt) {
    const C = clips(), mode = gMode[g];
    turnFormation(g, dt);
    const standing = mode === MODE.STAND || mode === MODE.HELP || mode === MODE.WAIT || mode === MODE.GAZE;
    const flee = mode === MODE.FLEE;
    const tnow = stamp(), near = eyeD(gX[g], gZ[g]) < 60;
    // the talker in a walking group changes every few seconds
    if (!standing && ms.length > 1) { gTalkT[g] -= dt; if (gTalkT[g] <= 0) { gTalkT[g] = 4 + rnd() * 6; gTalk[g] = rnd() < 0.3 ? 255 : (rnd() * ms.length) | 0; } }
    for (let i = 0; i < ms.length; i++) {
      const r = ms[i];
      if (S.life[r] !== ST.ALIVE) continue;
      if (mode === MODE.WAIT || mode === MODE.GAZE) { slotTarget(g, r); mFace[r] = Math.atan2(gFX[g], gFZ[g]); }      // (nobody changes his place at the kerb)
      else if (!(mode === MODE.STAND || mode === MODE.HELP)) {
        // formation slots ease (a file opening out after a lamp post)
        const k = (flee ? 3.6 : Math.abs(mLat[r]) > curHw(g) ? 1.4 : mode === MODE.CROSS ? 0.5 : 0.8) * dt;      // (over the road they close up as they go)
        const kl = !flee && gFileT[g] > 0 && Math.abs(mSFwd[r] - mFwd[r]) > 0.4 ? k * 0.3 : k;      // (into single file: first back, then in behind him; two of four slid into each other)
        mLat[r] += clamp(mSLat[r] - mLat[r], -kl, kl);
        mFwd[r] += clamp(mSFwd[r] - mFwd[r], -k, k);
        slotTarget(g, r);
      }
      if (mRig[r] >= 0) { rigFollow(r, g, dt); continue; }
      let tx = mTX[r], tz = mTZ[r];
      /* HE IS WHERE HE WAS DRAWN: his last pace took him here. Only the pace from now on is chosen (the
         group's, and what brings him to his slot), so nobody is ever set somewhere else by a step: he was
         put at his slot, the card had carried him past it, and whoever stopped or turned slid back. */
      const was = Math.min(0.6, Math.max(0, tnow - S.posT[r])), going = S.vx[r] !== 0 || S.vz[r] !== 0;
      S.x[r] += S.vx[r] * was; S.z[r] += S.vz[r] * was; S.phase[r] += S.rate[r] * was;
      if (S.turn[r]) { S.yaw[r] += S.turn[r] * Math.min(0.15, was); S.turn[r] = 0; }
      const dx = tx - S.x[r], dz = tz - S.z[r], d = Math.hypot(dx, dz);
      const vmax = flee ? 4.4 : (standing ? 1.3 : Math.max(gCur[g], gSpd[g]) * 1.7 + 0.5);
      let vx = 0, vz = 0, wants = 0;
      const pace = standing ? 0 : gCur[g];
      if (pace > 0.05 || d > (going ? 0.1 : 0.25)) {
        // (no faster than he can stop there again at 4 m/s a second: with three times the way he ran past his place, turned, ran past it again, and his group waited)
        const k3 = Math.min(3, 2.1 / Math.sqrt(Math.max(0.01, d)));
        vx = gFX[g] * pace + dx * k3; vz = gFZ[g] * pace + dz * k3;
        // (ahead of his slot he lets it come up, he does not walk backwards to it)
        if (!standing && d < 1.6) { const f = vx * gFX[g] + vz * gFZ[g]; if (f < 0) { vx -= gFX[g] * f; vz -= gFZ[g] * f; } }
        if (pace > 0.3 && !flee && near) { const p = shoulder(g, r, S.x[r], S.z[r]); if (p) { const q = -(vx * gFZ[g] - vz * gFX[g]), t = p * q < 0 ? p - q * 0.7 : p; vx -= gFZ[g] * t; vz += gFX[g] * t; } }      // (what draws him back to his place waits meanwhile)
        wants = Math.hypot(vx, vz);
        if (wants > vmax) { vx *= vmax / wants; vz *= vmax / wants; wants = Math.hypot(vx, vz); }
      }
      // Reuse the speed unless acceleration actually changes the velocity.
      let sp = wants;
      // (nobody changes his pace from one frame to the next: 4 m/s a second, a frightened man at once)
      if (!flee) {
        const ax = vx - S.vx[r], az = vz - S.vz[r], m = Math.max(0.2, 4 * dt);
        if (Math.abs(ax) + Math.abs(az) > m) {
          const l = Math.hypot(ax, az);
          if (l > m) { vx = S.vx[r] + ax * m / l; vz = S.vz[r] + az * m / l; sp = Math.hypot(vx, vz); }
        }
      }
      S.y[r] += ((standing && mStand[r] === 4 ? mTY[r] : footY(r)) - S.y[r]) * Math.min(1, dt * 6);
      // a body ahead of its slot still walks: carry the group's pace
      // (and whoever only begins to walk is walking: his first step is a slow one, and taken for standing
      // it was thrown away, and the next, and he stood there for good, his group waiting for him)
      const moving = sp > 0.25 || (sp > 0.05 && (wants > 0.3 || !standing && gCur[g] > 0.2));
      const speed = moving ? sp : 0;
      S.vx[r] = moving ? vx : 0; S.vz[r] = moving ? vz : 0;
      // heading: the way the body moves, else the way it was told to face
      let yawT;
      // (a step or two to where he waits he takes facing the road: at every kerb people turned right round, stepped back, and turned round again)
      // (walking he looks where the way goes and leans to where he steps: his heading was his step's alone, and whoever closed up to
      // his wife swung forty degrees to and fro)
      if (moving && speed > 0.3 && !(standing && d < 0.9)) { const w = standing || flee || d > 1.5 ? 0 : 0.9; yawT = Math.atan2(vx + gFX[g] * w, vz + gFZ[g] * w); }
      else yawT = standing ? mFace[r] : Math.atan2(gFX[g], gFZ[g]);
      let dy = yawT - S.yaw[r];
      dy = ((dy + Math.PI) % TAU + TAU) % TAU - Math.PI;
      S.turn[r] = Math.abs(dy) < 0.02 ? 0 : clamp(dy / 0.15, -5, 5);      // (the card turns him there)
      // the clip
      const scale = S.scale[r] || 1;
      if (moving && speed > 0.25) {
        let clip = C.run, rpm = 0;
        if (!flee) {
          if (mPhone[r]) clip = mPhone[r] === 2 ? C.readWalk : C.phoneWalk;
          else if (ms.length > 1 && gTalk[g] === i && !mKid[r]) clip = C.talkWalk;
          else { const w = walkOf(C, r); clip = w.index; rpm = w.radPerM; }
        }
        const rate = speed * (rpm || C.rpm[clip] || 4.4) / (TAU * scale);
        if (S.clip[r] !== clip) S.clip[r] = clip;
        S.rate[r] = rate; S.phase[r] = (S.phase[r] % 1 + 1) % 1;
      } else {
        let clip = standClip(C, r);
        if ((mode === MODE.WAIT && mPhone[r]) || (mode === MODE.GAZE && gT[g] > 1.2 && (gSer[g] + i) % 3 === 0)) clip = C.phone;
        const per = C.period[clip] || 4;
        S.clip[r] = clip; S.rate[r] = 1 / per; S.phase[r] = (S.phase[r] % 1 + 1) % 1;
      }
      S.pnow[r] = 1; S.posT[r] = tnow;
    }

  }

  // ================================================================ THEIR BODIES
  const PARK = -4000;
  const mSeat = [];         // the bench's seat he is to sit on
  const POOL = [];          // {ped, build: "m"|"f"|"kid", row, g, gs, hp0, ko0, dead0}
  // At most one unfinished pool entry per build. Only completed people
  // join the roster. Assignment still goes to the nearest eligible row.
  const cutting = new Map();
  function makePooled(build) {
    // the pool rides the scene on the islands: it outlives the island it was
    // made on (an island's root goes with the island)
    const A = arena(), root = onIsles() ? CBZ.scene : A && A.root;
    if (!root || !CBZ.cityMakePed || !CBZ.cityPeds) return null;
    let ped = null;
    try {
      let job = cutting.get(build);
      if (!job || job.root !== root) {
        cutting.delete(build);
        const opts = { kind: "civilian", allowVisibleSpawn: true, _street: true, gender: build === "f" ? "f" : build === "kid" ? (rnd() < 0.5 ? "f" : "m") : "m" };
        if (build === "kid") opts.age = 6 + ((rnd() * 4) | 0);
        /* THE ONE WHO WALKS UP IS THE ONE YOU SAW. A row is drawn as the baked man or woman
           (an ordinary build); the body for it had a haircut, a height and a girth of its own
           by the dice, so sixteen metres off people changed before your eyes: bald, a head
           taller, twice as wide. He gets the row's own cut (paintRig), builds that look the
           same from there, and the row its own height, for which the nearest body is taken. */
        opts.hairStyle = opts.gender === "f" ? "long" : "short";
        if (build !== "kid") { opts.physique = pick(["average", "average", "slim", "athletic", "stocky"]); opts.stature = 0.95 + rnd() * 0.1; }
        if (CBZ.isMobileDevice && !behindCard() && CBZ.cityPedSteps) {
          job = { root, it: CBZ.cityPedSteps(rnd, (roll, stage) => CBZ.cityMakePed(PARK, PARK, roll, { ...opts, ...stage })) };
          cutting.set(build, job);
        } else ped = CBZ.cityMakePed(PARK, PARK, rnd, opts);
      }
      if (job && job.root === root) {
        const step = job.it.next();
        if (!step.done) return null;
        cutting.delete(build);
        ped = step.value;
      }
    } catch (e) { cutting.delete(build); ped = null; }
    if (!ped) return null;
    ped._crowd = true; ped._parked = true; ped._street = true; ped.group.visible = false;
    { const m = ped.group.userData && ped.group.userData.characterMetric; ped._streetK = m && m.height > 0 ? m.height / (1.82 * (isWoman(ped) ? 0.946 : 1)) : 1; }      // (his height as the scale of the baked body)
    ped.pos.set(PARK, 0, PARK); if (ped.target) ped.target.set(PARK, 0, PARK);
    root.add(ped.group);
    CBZ.cityPeds.push(ped);
    return ped;
  }
  function isWoman(ped) { const P = ped.char && ped.char.profile; return !!(P ? P.fem : ped.gender === "f"); }
  function addBody(want) {
    const ped = makePooled(want);
    if (!ped) return null;
    let slot = -1;
    for (let i = 0; i < POOL.length; i++) if (!POOL[i].ped) { slot = i; break; }
    const ent = { ped: ped, build: want, row: -1, g: -1, gs: 0, hp0: null, ko0: false, dead0: false };
    if (slot >= 0) POOL[slot] = ent; else POOL.push(ent);
    return ent;
  }
  function behindCard() { return !(CBZ.game && CBZ.game.state === "playing") || !!CBZ.cardUp; }
  /* A BODY FOR EACH, the nearest first: one is made or dressed a frame, as many as twelve milliseconds hold behind the loading card. */
  const _bare = []; let bareN = 0;
  // (somebody is still without a body, and one was made in the last step: systems/state.js waits for him)
  (CBZ.cardWaits = CBZ.cardWaits || []).push(function () { return !!CBZ.cardUp && bareN > 0; });
  /* HE IS DRESSED BEFORE HE IS SENT. A free body was painted, given its shirt, its hat and the hair pressed under it in the step it
     took somebody's place: 20 to 190 ms. It hangs unseen in the wardrobe while that is made a piece at a time, he walks on as he was,
     and then it is sent as one that is dressed already (assign, AS HE IS). One at a time; whoever is close to you does not wait. */
  let fitting = null;
  const lookedAs = function (r) { const g = mG[r]; return { who: mRes[r] || null, look: S.look[r], n: 0, site: g >= 0 ? gSite[g] : -1, h: HOUR, r: r, s: seedOf(r) }; };
  function fit(ent, r) {
    const ped = ent.ped, ch = ped && ped.char; if (!ch || !CBZ.cityTailorLook || !CBZ.inPieces) return false;
    const on = lookedAs(r); ent.on = null;
    if (!CBZ.cityTailorLook(ped, function () { paintRig(ped, S.look[r], mRes[r], r); })) { on.n = ch._dressN; ent.on = on; return false; }
    on.n = ch._dressN; ent.on = on; fitting = { ent: ent, r: r, s: on.s };
    return true;
  }
  const still = function (F) { return F.ent.ped && F.ent.row < 0 && S.life[F.r] === ST.ALIVE && mG[F.r] >= 0 && mRig[F.r] < 0 && seedOf(F.r) === F.s && F.ent.on && F.ent.on.look === S.look[F.r]; };
  function embody() {
    bareN = 0;
    if (!GS || !streetMode() || !gCount || guestHere() || !EYES.length) return;
    const L = GS.rows; _bare.length = 0;
    for (let k = 0; k < L.length; k++) { const r = L[k]; if (mG[r] >= 0 && mRig[r] < 0 && S.life[r] === ST.ALIVE) _bare.push(r); }
    if (!_bare.length) return;
    const card = behindCard(), t0 = performance.now(), D = function (r) { return eyeD(S.x[r], S.z[r]); };
    /* WHERE ONLY ANOTHER PLAYER IS. One piece of a coat was made a picture in a busy room, so his street filled at a body a second.
       Nobody here sees that street, so nothing is spoilt by haste: a tenth of a picture goes to it, body after body, and he
       himself shows each of them when he does not look (net/networld.js "nw"). */
    const share = Math.max(3, Math.min(12, (CBZ.wallDt || 0.016) * 100)), his = function (r) { return EYES.length > 1 && eyeOf(S.x[r], S.z[r]) > 0 && Math.hypot(S.x[r] - EYES[0].x, S.z[r] - EYES[0].z) > R; };
    if (fitting) {
      const F = fitting, J = F.ent.ped && F.ent.ped._tailorJ, ok = still(F);
      if (ok && J && !card && D(F.r) > 4 && !(his(F.r) && J.work(share))) { if (D(F.r) < 14 && J.first) J.first(8); return; }
      fitting = null; if (J) { if (ok) J.finish(); else { J.drop(); F.ent.ped._tailorJ = null; F.ent.on = null; } }
      if (ok) { const on = card || his(F.r); assign(F.ent, F.r); if (!on) return; _bare.splice(_bare.indexOf(F.r), 1); if (!_bare.length) return; }
    }
    let more = false;
    do {
      let b = 0; for (let i = 1; i < _bare.length; i++) if (D(_bare[i]) < D(_bare[b])) b = i;
      const r = _bare[b], build = mKid[r] ? "kid" : bodyOf(r); let ent = freeEntry(build, r);
      if (!ent) {
        if (!card && CBZ.cityImpactAt != null && CBZ.cityImpactAt === CBZ.now) return;
        ent = POOL.length < BUD.most * 1.4 ? addBody(build) : null;
        if (!ent) { bareN = 0; return; } if (!card && !his(r)) return;
      }
      if (!card && performance.now() - t0 > share) return;
      if (!card && D(r) > 5 && !dressedFor(ent, r) && fit(ent, r)) { const J = ent.ped._tailorJ; if (!his(r) || J && !J.work(share - performance.now() + t0)) return; fitting = null; }
      more = card || his(r); assign(ent, r); _bare.splice(b, 1);
      bareN = card ? _bare.length : 0;
    } while (more && _bare.length && performance.now() - t0 < (card ? 60 : share));
  }
  function busy(ped) {
    if (!ped || ped.dead || (ped.ko || 0) > 0) return true;
    const s = ped.state;
    if (s && s !== "walk" && s !== "idle" && s !== "chat" && !(s === "sit" && ped._propSeat)) return true;
    // (_recKeep: somebody has asked for him whole, peds.js cityPersonWake. The woman who wanted her husband dead was put away at twenty-five metres
    // and her body lent to somebody else, and he who came for the money found nobody)
    return !!(ped.rage || ped._recKeep || ped.controlled || ped.companion || ped.recruited || ped.restraint || ped.inCar || ped.enterT > 0 ||
      ped._clubLine || ped._clubGoingIn || (ped.poseCower || 0) > 0 || ped.surrender || (ped.alarmed || 0) > 3.5 || ped.vendor);
  }
  // who: his key where he is somebody (city/residents.js): his face is his own and not that of the day's clothes
  const faceSeed = (k) => { let h = 2166136261; for (let i = 0; i < k.length; i++) h = Math.imul(h ^ k.charCodeAt(i), 16777619); return h | 0; };
  // nth: which of all who have this look, for his name
  function paintRig(ped, look, who, nth, seed) {
    const ch = ped.char; if (!ch) return;
    const C = CBZ.crowdGPU, L = C && C.lookOf ? C.lookOf(look) : null;
    if (!L) return;
    // (who he is, in one number: of his key, or of what he looks like; never of the row's place in this machine's list, which is another on the next one)
    const n = L.n = seed != null ? seed : faceSeed(who ? String(who) : [L.build, L.skin, L.shirt, L.pants, L.hair, L.shoes, L.sleeve, L.hairStyle].join());
    ch._paint = L; ch._wears = ch._wearsIn = null; ch._dressN = (ch._dressN | 0) + 1;      // (what the last one had on is not his: net/networld.js)
    if (ch._clothesKey != null && CBZ.cityApplyClothes) { try { CBZ.cityApplyClothes(ch, null); } catch (e) {} }
    if (ch._bandana && CBZ.cityAttachBandana) { try { CBZ.cityAttachBandana(ch, null); } catch (e) {} }
    if (ch._groom0) { if (ch._groomed && CBZ.charGroom) CBZ.charGroom(ch, null); ch._groom0 = null; }      // (the last man's own hair and face are not his)
    // his skin: painted AND recorded (ch.skinTone), or the first hit snaps
    // the face back to the pooled rig's placeholder tan (CBZ.charSetSkin)
    if (CBZ.charSetSkin) CBZ.charSetSkin(ch, L.skin);
    // (and a face that goes with it; and that is who he is from now on: a mugshot, an obituary, a cell ask ch.look)
    const her = L.heritage || (CBZ.heritageLike ? CBZ.heritageLike(L.skin, L.hair, n) : undefined), own = { skin: L.skin, hair: L.hair, heritage: her, years: { elder: 1, old: 2 }[C.greyed(L.hair)] | 0, bodySeed: n };
    if (CBZ.human && CBZ.human.faceAs) CBZ.human.faceAs(ch, own);
    if (ch.look) ch.look = Object.assign({}, ch.look, { face: undefined, faceId: undefined, eye: undefined, lip: undefined, age: ch.child ? ch.look.age : undefined, hairStyle: L.hairStyle || ch.look.hairStyle }, own);
    ped.skin = L.skin;
    C.dressRig(ch, look);
    ped.outfit = L.shirt;
    // and a name of his own people: a lent body kept the one it was born with, and the dark-haired man at the crossing was called Sven Keller
    if (!who && !ped.nameKnown && CBZ.cityMintName) ped.name = CBZ.cityMintName(CBZ.seedStream("passer:" + look + ":" + (nth | 0)), ped.gender, her, n);
  }
  // (made up for this very one, fit(): or for anybody of this place and hour)
  function dressedFor(ent, r) {
    const O = ent.on, ped = ent.ped, g = mG[r]; if (!O || !ped.char || O.n !== ped.char._dressN || O.who !== (mRes[r] || null) || ped.hp < ped.maxHp) return false;
    if (O.r === r && O.s === seedOf(r) && O.look === S.look[r]) return true;
    return O.who ? O.look === S.look[r] : O.site === gSite[g] && Math.abs(O.h - HOUR) < 2;
  }
  CBZ.paintPerson = paintRig;                      // (a real body made up as a painted one: a driver too, city/vehicles.js occPromoteSeat)
  function assign(ent, r) {
    const ped = ent.ped, g = mG[r];
    ped.nid = 0; ped._cameAt = CBZ.now;            // (somebody else, on the other players' machines too: net/networld.js)
    ent.row = r; ent.g = g; ent.gs = g >= 0 ? gSer[g] : 0;
    mRig[r] = POOL.indexOf(ent);
    /* AS HE IS. Nobody has seen this passer-by yet, and the free body is dressed already, for this town and this time of day:
       so the passer-by is him. (Driving, a body was undressed and made up again for every person who came into the street,
       several a second, behind the houses.) One of the town, whom you may know, is always dressed as himself: he gets the
       body he had the last time, if nobody has it (freeEntry), and that one is dressed too. */
    const O = ent.on, asIs = dressedFor(ent, r);
    ped._parked = false; ped.dead = false; ped.deadT = 0; ped.ko = 0; ped.culled = false; ped.collected = false; ped.needsPickup = false;
    if (ped.char && ped.char._carry && CBZ.carry) CBZ.carry.clear(ped.char);
    if (ped.maxHp) ped.hp = ped.maxHp;
    if (CBZ.vitals && CBZ.vitals.reset) { try { CBZ.vitals.reset(ped); } catch (e) {} }
    if (CBZ.woundsForget) { try { CBZ.woundsForget(ped); } catch (e) {} }
    { const was = Math.min(0.6, Math.max(0, stamp() - S.posT[r])); S.x[r] += S.vx[r] * was; S.z[r] += S.vz[r] * was; if (S.turn[r]) { S.yaw[r] += S.turn[r] * Math.min(0.15, was); S.turn[r] = 0; } S.posT[r] = stamp(); }   // (where he is drawn)
    ped.pos.set(S.x[r], S.y[r], S.z[r]); if (CBZ.bodyTeleported) CBZ.bodyTeleported(ped);
    ped.group.rotation.y = S.yaw[r];
    // a new ordinary person (no role from the rig's last life; level.js deals one)
    ped.archetype = "resident"; ped.affluent = false; ped.job = null; ped.gang = null; ped.vendor = null; ped.vagrant = false;
    ped.bounty = 0; ped.bountyTag = null; ped._castFit = null; ped._wornOutfit = null; ped._dayCast = null; ped._role = null; ped._work = null;
    ped.rage = null; ped.mem = null; ped.alarmed = 0; ped.fear = 0; ped.surrender = false;
    // (nor what the last one had begun: a talk with three seconds to go stood the next man still in the middle of the crossing)
    ped.chatT = 0; ped.callT = 0; ped._faceT = 0; ped._faceAt = null; ped._faceHold = 0; ped._notedT = 0; ped._stuck = 0; ped._goalKind = null; ped._lean = null; ped.approach = null; ped.reactCD = 0; ped._streetPose = null;
    ped.state = "walk"; ped.path = null; ped.finalGoal = null; ped.pause = 0;
    if (ped.target) ped.target.set(S.x[r] + Math.sin(S.yaw[r]) * 4, 0, S.z[r] + Math.cos(S.yaw[r]) * 4);
    const sp = Math.hypot(S.vx[r], S.vz[r]);
    if (CBZ.moves && CBZ.moves.motor) {
      try { const mv = CBZ.moves.motor(ped); CBZ.moves.reset(mv, ped.pos); mv.vx = S.vx[r]; mv.vz = S.vz[r]; mv.speed = sp; mv.gs = sp; mv.yaw = S.yaw[r]; } catch (e) {}
    }
    ped.nameKnown = false;
    if (asIs) { S.look[r] = O.look; mLike[r] = likeOf(gKind[g], r); }
    else { paintRig(ped, S.look[r], mRes[r], r); ent.on = ped.char ? { who: mRes[r] || null, look: S.look[r], n: ped.char._dressN, site: gSite[g], h: HOUR } : null; }
    // (who he is, for every file that asks it of where he was born: the pool is all born on one spot)
    ped._roleSeedX = r + seedOf(r) * 100; ped._roleSeedZ = (S.look[r] | 0) * 1.7;
    if (ped.char) { ped._way = ped.char.standWay = waitOf(r); ped.char.standSide = -1; if (CBZ.stands) CBZ.stands.clear(ped.char, sp > 0.25 ? 0 : -1); }
    if (CBZ.setCharPose && ped.char) CBZ.setCharPose(ped.char, "stand");
    if (ped.char && CBZ.walkStyle) { ped.char._wsWho = ped; CBZ.walkStyle.know(ped.char, { style: LIKES[mLike[r]], seed: r + seedOf(r) }); }
    if (ped.char && sp > 0.25) ped.char.phase = (((S.phase[r] || 0) % 1) + 1) % 1 * TAU;
    ped._streetRow = r; ped._res = null;
    if (mRes[r] && CBZ.residents) { const RS = CBZ.residents, q = RS.parse(mRes[r]); if (q) { const w = RS.who(q.h, q.i); ped.name = w.name || ped.name; ped.gender = w.gender; ped.job = RS.job(mRes[r]); ped.nameKnown = RS.met(mRes[r]); RS.body(mRes[r], ped); } }
    ent.hp0 = ped.hp; ent.ko0 = false; ent.dead0 = false;
    ped._pendingSpawnReveal = false; ped._pendingVisReveal = false;
    ped._spawnHidden = !behindCard() && !(CLOCK < freshTill); ped.group.visible = !ped._spawnHidden;
    S.hide[r] = 1;
    clique(g);
  }
  // the group IS a clique: the shared brain reads friends by it
  function clique(g) {
    if (g < 0 || !gUsed[g]) return;
    const ms = members(g, _ms2), peds = [];
    for (const r of ms) if (mRig[r] >= 0 && POOL[mRig[r]] && POOL[mRig[r]].ped) peds.push(POOL[mRig[r]].ped);
    for (const p of peds) {
      if (peds.length > 1) { p.cliqueId = "street" + gSer[g]; p.friends = peds.filter(function (q) { return q !== p; }); }
      else { p.cliqueId = null; p.friends = null; }
    }
  }
  function unpromote(r) {
    const k = mRig[r]; if (k < 0) return;
    mRig[r] = -1;
    const ent = POOL[k];
    const g = ent ? ent.g : -1;
    if (ent) {
      const ped = ent.ped;
      ent.row = -1; ent.g = -1;
      if (ped && ped._res && CBZ.residents) { if (ped.nameKnown) CBZ.residents.met(ped._res, true); if (!ped.dead) { CBZ.residents.body(ped._res, mRes[r] === ped._res ? true : null); ped._res = null; } }
      if (ped && !ped.dead) {
        if (ent.build === "guest") { ent.ped = null; if (CBZ.cityUnpostNpc) CBZ.cityUnpostNpc(ped); return; }      // (he came out of his house in this body, and it was his alone)
        if (CBZ.cityPedStash) { try { CBZ.cityPedStash(ped); } catch (e) {} }
        if (ped._propSeat && CBZ.propStand) CBZ.propStand(ped, { instant: true });
        ped._parked = true; ped._spawnHidden = false; ped.group.visible = false; ped.moveOrder = null;
        ped.pos.set(PARK, 0, PARK); if (ped.target) ped.target.set(PARK, 0, PARK); if (CBZ.bodyTeleported) CBZ.bodyTeleported(ped);
        ped.rage = null; ped.mem = null; ped.state = "walk"; ped.path = null; ped.finalGoal = null;
        ped.cliqueId = null; ped.friends = null; ped._streetRow = -1;
        if (CBZ.setCharPose && ped.char) CBZ.setCharPose(ped.char, "stand");
      } else if (ped) {
        // a body is the world's (the corpse law): the slot gets a new rig later
        ent.ped = null;
      }
    }
    if (S.life[r] === ST.ALIVE) S.hide[r] = 0;
    if (g >= 0) clique(g);
  }
  /* THE FORM HE LEFT GOES WITH HIM: it thins out for half a second after he has become real, wherever he goes in it, with his
     group or running for his life. (Whoever took fright just then ran out of a second self that walked on.) */
  function follow(r, ped) {
    const mv = ped._mv;
    S.x[r] = ped.pos.x; S.z[r] = ped.pos.z; S.y[r] = ped.pos.y || S.y[r];
    S.yaw[r] = ped.group.rotation.y; S.turn[r] = 0; S.vx[r] = mv ? mv.vx || 0 : 0; S.vz[r] = mv ? mv.vz || 0 : 0; S.posT[r] = stamp();
  }
  // a promoted member: the rig walks to the row's slot (CBZ.moves through peds.js)
  function rigFollow(r, g, dt) {
    const ent = POOL[mRig[r]], ped = ent && ent.ped;
    if (!ped) { mRig[r] = -1; S.hide[r] = 0; return; }
    follow(r, ped);
    if (busy(ped)) { detach(r); return; }
    // on a bench he sits, as anybody sits down and gets up (propuse.js, moves_posture.js)
    if (ped._propSeat && mStand[r] !== 4) CBZ.propStand(ped, ped._spawnHidden ? { instant: true } : null);
    if (ped._propSeat || CBZ.moves && CBZ.moves.busy && CBZ.moves.busy(ped)) { ped.moveOrder = null; return; }
    if (mStand[r] === 4 && mSeat[r] && CBZ.propSit && Math.hypot(mTX[r] - ped.pos.x, mTZ[r] - ped.pos.z) < 1.4 && CBZ.propSit(ped, mSeat[r], ped._spawnHidden ? { instant: true } : null)) { ped.moveOrder = null; return; }
    const standing = gMode[g] === MODE.STAND || gMode[g] === MODE.HELP || gMode[g] === MODE.WAIT || gMode[g] === MODE.GAZE;
    const dx = mTX[r] - ped.pos.x, dz = mTZ[r] - ped.pos.z, d = Math.hypot(dx, dz);
    let ox = mTX[r], oz = mTZ[r], speed = 0, vx = 0, vz = 0;
    if (standing) {
      speed = d > 0.35 ? 1.3 : 0;
      if (d <= 0.35) { ox = ped.pos.x; oz = ped.pos.z; }
    } else {
      /* HE WALKS WITH THEM: the group's own pace is under his feet (the motor's feed-forward) and `speed`
         is only what brings him to his place in it. He was sent to a point a stride ahead at a pace of his
         own, behind his own friends: he fell back half a metre in the first second, and the whole group
         slowed, stopped and set off again for the man who had just become real. */
      const along = dx * gFX[g] + dz * gFZ[g], c = gCur[g];
      vx = gFX[g] * c; vz = gFZ[g] * c;
      speed = gMode[g] === MODE.FLEE ? 1.8 : c < 0.25 ? (d <= 0.35 ? 0 : clamp(0.35 + d * 0.9, 0.6, 2.2))
        : along < -0.2 && d < 1 ? c * 0.4 : clamp(0.35 + d * 0.9, 0.4, 2.2);      // (ahead of his place he lets it come up; they wait for him: he goes to it)
    }
    const now = CBZ.now || 0;
    let o = ped.moveOrder;
    if (!o || !o._street) o = ped.moveOrder = { _street: true, x: 0, z: 0, speed: 0, stop: 0.3, face: undefined, vffX: 0, vffZ: 0, t: 0 };
    o.x = ox; o.z = oz; o.speed = speed; o.vffX = vx; o.vffZ = vz; o.stop = standing ? 0.25 : 0.2; o.t = now;
    o.face = standing && d <= 0.35 ? mFace[r] : undefined;
    // the activity's gesture on the real body
    if (CBZ.setCharPose && ped.char) {
      const tel = gMode[g] === MODE.FLEE ? 0 : mPhone[r];
      const want = standing && d <= 0.5 ? (mStand[r] === 1 ? "talk" : mStand[r] === 2 || (tel && gMode[g] === MODE.WAIT) ? "phone" : mStand[r] === 3 ? "smoke" : "stand") : tel ? (tel === 2 ? "readWalk" : "phoneWalk") : "stand";
      if (ped._streetPose !== want) { ped._streetPose = want; CBZ.setCharPose(ped.char, want); }
    }
  }
  // a promoted body the brain has taken (it fled, it fights, it was hit):
  // it leaves the group (still its friends' clique) and is its own person
  function detach(r) {
    const k = mRig[r], ent = POOL[k];
    if (ent && ent.ped && ent.ped.moveOrder && ent.ped.moveOrder._street) ent.ped.moveOrder = null;
    if (ent && ent.ped && CBZ.setCharPose && ent.ped.char && ent.ped._streetPose && ent.ped._streetPose !== "stand") { ent.ped._streetPose = "stand"; CBZ.setCharPose(ent.ped.char, "stand"); }
    if (mG[r] >= 0) { mG[r] = -1; const g = ent ? ent.g : -1; if (g >= 0 && gUsed[g]) { for (let i = 0; i < GM; i++) if (gMem[g * GM + i] === r) { gMem[g * GM + i] = -1; gN[g]--; } if (gN[g] <= 0) freeGroup(g); } }
  }
  let promoT = 0;
  function promoteTick() {
    // reconcile + release
    for (let k = 0; k < POOL.length; k++) {
      const ent = POOL[k];
      if (!ent || ent.row < 0) continue;
      const r = ent.row, ped = ent.ped;
      if (!ped) { mRig[r] = -1; ent.row = -1; continue; }
      harmCheck(ent);
      if (ped.dead) {
        // the count is the crowd's, the body is the rig's
        // (noted while still marked promoted: cityKillPed already counted him)
        S.x[r] = ped.pos.x; S.z[r] = ped.pos.z;
        if (S.life[r] === ST.ALIVE) { try { ST.noteDead(r, null, {}); } catch (e) {} }
        if (mG[r] >= 0) dropMember(r);
        mRig[r] = -1; ent.row = -1;
        S.hide[r] = 1;
        ent.ped = null;
        continue;
      }
      const d = eyeD(ped.pos.x, ped.pos.z);
      if (mG[r] < 0) {
        // detached: back in the street when calm and out of the ring
        if (!busy(ped) && d > 14) reattach(r, ent);
        else if (d > R * 0.7 && !inCustody(ped) && hidden(ped.pos.x, ped.pos.z)) removeRow(r);   // ran off for good, out of sight: the rig goes back to the pool
        continue;
      }
    }
  }
  function inCustody(ped) { return !!(ped && (ped.restraint || (ped._custody && !ped._custodyExit))); }
  // a row made real at once (crowds.realize): its own rig if it has one, else
  // the first free one of its build
  function promoteNow(r) {
    if (mRig[r] >= 0) { const e = POOL[mRig[r]]; return e && e.ped && !e.ped.dead ? e.ped : null; }
    if (S.life[r] !== ST.ALIVE || guestHere()) return null;
    const ent = freeEntry(mKid[r] ? "kid" : bodyOf(r), r);
    if (!ent) return null;
    assign(ent, r);
    return ent.ped;
  }
  // TAKEN INTO CUSTODY (city/custody.js): his street row is consumed and the
  // pool slot gets a new rig later; the old rig is the caller's to take away
  function retire(ped) {
    for (const ent of POOL) {
      if (!ent || ent.ped !== ped) continue;
      const r = ent.row;
      if (r >= 0) {
        mRig[r] = -1;
        if (mG[r] >= 0) dropMember(r);
        if (GS && S.grp[r] === GS.ix && S.life[r] === ST.ALIVE) GS.remove(r);
      }
      ent.row = -1; ent.g = -1; ent.ped = null;
      return true;
    }
    return false;
  }
  function bodyOf(r) {
    const C = CBZ.crowdGPU, L = C && C.lookOf ? C.lookOf(S.look[r]) : null;
    return L && L.build === "f" ? "f" : "m";
  }
  // the free body nearest to him in height
  function freeEntry(build, r) {
    const k = S.scale[r] || 1, who = mRes[r] || null; let best = null, bd = 9;
    for (const e of POOL) if (e.ped && e.row < 0 && e.build === build) { if (who && e.on && e.on.who === who) return e; const d = Math.abs((e.ped._streetK || 1) - k) + (e.on && e.on.who === who ? 0 : 0.02); if (d < bd) { bd = d; best = e; } }
    return best;
  }
  // a detached rig hands back to the street: a solo walker on the nearest pavement
  function reattach(r, ent) {
    const ped = ent.ped;
    let si = -1, q = null;
    for (let i = 0; i < SITES.length && !q; i++) { if (!SITES[i]) continue; q = nearestSide(SITES[i], ped.pos.x, ped.pos.z, 14); if (q) si = i; }
    if (!q || S.life[r] !== ST.ALIVE) return;
    const g = allocGroup(); if (g < 0) return;
    gKind[g] = KIND.SOLO; gSite[g] = si; gMode[g] = MODE.WALK; gE[g] = q.e; gDir[g] = rnd() < 0.5 ? 1 : -1;
    gS[g] = gDir[g] > 0 ? q.u : SITES[si].elen[q.e] - q.u; gSpd[g] = 1.25; gCur[g] = 1.25;
    addMember(g, r);
    enterEdge(g, q.e); anchorOnEdge(g); pickGoal(g);
    gFX[g] = gTX[g]; gFZ[g] = gTZ[g];
    gLat[g] = keepRight(g, formation(g)); mLat[r] = 0; mFwd[r] = 0;
    ent.g = g; ent.gs = gSer[g];
    clique(g);
  }

  /* HE HAS COME OUT OF HIS HOUSE (city/homeward.js): from here he is one of the street, in the body he has. */
  function join(ped, k) {
    const RS = CBZ.residents, q = RS && RS.parse(k), G = storeGroup(); if (!q || !G || !G.add || !streetMode()) return false; let si = -1, e = null;
    for (let i = 0; i < SITES.length && !e; i++) if (SITES[i]) { e = nearestSide(SITES[i], ped.pos.x, ped.pos.z, 18); if (e) si = i; } if (!e) return false;
    const g = allocGroup(); if (g < 0) return false; const r = makeRow(g, ped.pos.x, ped.pos.y || 0, ped.pos.z, ped.group.rotation.y, lookOf(k) || 0, false); if (r < 0) { freeGroup(g); return false; }
    const ent = { ped: ped, build: "guest", row: r, g: g, gs: gSer[g], hp0: ped.hp, ko0: false, dead0: false }; let slot = POOL.findIndex(function (x) { return !x || !x.ped; }); if (slot < 0) slot = POOL.push(ent) - 1; else POOL[slot] = ent;
    mRig[r] = slot; S.hide[r] = 1; mRes[r] = k; RS.body(k, ped); ped._crowd = ped._street = true; ped._streetRow = r; ped.controlled = false; ped._navOk = false; ped.staffPost = null; ped.moveOrder = null; ped._venueStaff = null; ped.state = "walk"; ped.path = null;
    gKind[g] = KIND.SOLO; gSite[g] = si; gMode[g] = MODE.WALK; gE[g] = e.e; gDir[g] = rnd() < 0.5 ? 1 : -1; gS[g] = gDir[g] > 0 ? e.u : SITES[si].elen[e.e] - e.u; gSpd[g] = gCur[g] = 1.3;
    enterEdge(g, e.e); anchorOnEdge(g); pickGoal(g); gFX[g] = gTX[g]; gFZ[g] = gTZ[g]; gLat[g] = keepRight(g, formation(g)); asTheyStand(g); return true;
  }
  // what somebody has on today
  const PLAIN = { o: 0.05, s: 0.1, h: 0.2, n: 0.03, l: 0.1, wear: null };
  // (his own street says what is worn there, wherever he walks)
  function mixOf(h) { for (const s of SITES) if (s && s.town && h.bx > s.minX - 60 && h.bx < s.maxX + 60 && h.bz > s.minZ - 60 && h.bz < s.maxZ + 60) { const d = doorOf(s, h); if (d) return s.rings[s.ering[d.e]].mix; break; } return PLAIN; }
  function lookOf(k) { const RS = CBZ.residents, q = RS && RS.parse(k); if (!q || q.i >= 10) return null; return dress(KIND.SOLO, RS.who(q.h, q.i).gender === "f", false, PLAIN, 13, q); }

  // ---- YOU HIT ONE: their friends react, through the shared brain
  function harmCheck(ent) {
    const ped = ent.ped;
    const hp = ped.hp, ko = (ped.ko || 0) > 0, dead = !!ped.dead;
    if (ent.hp0 != null && ((hp != null && hp < ent.hp0 - 0.5) || (ko && !ent.ko0) || (dead && !ent.dead0))) incident(ent, ped, ko || dead);
    ent.hp0 = hp; ent.ko0 = ko; ent.dead0 = dead;
  }
  function incident(ent, ped, down) {
    const g = ent.g;
    if (g < 0 || !gUsed[g] || gSer[g] !== ent.gs) return;
    if (CLOCK - gHurtT[g] < 4) return;
    gHurtT[g] = CLOCK;
    const PA = CBZ.city && CBZ.city.playerActor;
    let ag = ped.mem && ped.mem.pos ? ped.mem : null;
    if (!ag && PA && PA.pos && Math.hypot(PA.pos.x - ped.pos.x, PA.pos.z - ped.pos.z) < 9) ag = PA;
    const armed = !!ag && (ag === PA ? !!(CBZ.cityHasGun && CBZ.cityHasGun()) : !!ag.armed);
    // the friends who are real bodies: the brain decides who answers and how hard
    const ms = members(g, _ms2);
    let living = null;
    for (const r of ms) { const e2 = POOL[mRig[r]]; if (mRig[r] >= 0 && e2 && e2.ped && !e2.ped.dead && e2.ped !== ped) { living = e2.ped; break; } }
    if (ag && CBZ.cityBrain && CBZ.cityBrain.retaliate && !ped.child) {
      const v = ped.dead ? living : ped;
      if (v) { try { CBZ.cityBrain.retaliate(v, ag, ped.dead ? 1 : null); } catch (e) {} }
    }
    // everyone else in the group: a gun or a killing, they run; otherwise
    // they gather round the one on the floor (one of them on the phone)
    if (armed || ped.dead) {
      const G = storeGroup();
      if (G) ST.panic(ped.pos.x, ped.pos.z, 9, { only: G, secs: 9 });
      return;
    }
    if (!down || gMode[g] === MODE.FLEE) return;
    unwait(g);
    leaveEdge(g);
    gMode[g] = MODE.HELP; gT[g] = 0; gT2[g] = 22 + rnd() * 12;
    gHX[g] = ped.pos.x; gHZ[g] = ped.pos.z;
    gX[g] = ped.pos.x; gZ[g] = ped.pos.z;
    let i = 0;
    for (const r of ms) {
      const th = i * 2.1 + 0.6, rr = 1.0;
      mTX[r] = ped.pos.x + Math.cos(th) * rr; mTZ[r] = ped.pos.z + Math.sin(th) * rr; mTY[r] = ped.pos.y || gY[g];
      mFace[r] = Math.atan2(ped.pos.x - mTX[r], ped.pos.z - mTZ[r]);
      mStand[r] = i === 0 ? 2 : 1;
      i++;
    }
  }

  // ================================================================ the panic bus: a gunshot on the street
  function wrapPanic() {
    if (!CBZ.cityPanic || CBZ.cityPanic._streetWrap) return;
    const orig = CBZ.cityPanic;
    const w = function (x, z, power, offender, blast) {
      const out = orig.apply(this, arguments);
      try {
        const G = GS;
        if (G && !G.gone && isFinite(x) && isFinite(z)) ST.panic(x, z, (16 + (power || 1) * 10) * 1.3, { only: G, secs: 7 + (power || 1) * 2 });
      } catch (e) {}
      return out;
    };
    w._streetWrap = true;
    CBZ.cityPanic = w;
  }

  // ================================================================ sites: build what is near
  let siteT = 99;
  const boxD = function (B) { let m = 1e18; for (const e of EYES) m = Math.min(m, Math.hypot(Math.max(B.minX - e.x, 0, e.x - B.maxX), Math.max(B.minZ - e.z, 0, e.z - B.maxZ))); return m; };
  function ensureSites() {
    // the island in force: its own blocks, and nothing of Gang City's
    {
      const IA = isleArena();
      let ii = -1;
      for (let i = 0; i < SITES.length; i++) if (SITES[i] && SITES[i].key === "isle") ii = i;
      if (ii >= 0 && SITES[ii].src !== IA) { dropSite(ii); ii = -1; }
      if (IA) {
        for (let i = 0; i < SITES.length; i++) if (SITES[i] && SITES[i].key !== "isle") dropSite(i);
        if (ii < 0) { let s = null; try { s = siteForIsle(IA); } catch (e) { console.error("[streetlife isle]", e); } if (s) addSite(s); }
        return;
      }
    }
    const A = arena();
    // the downtown grid (and its annex)
    let si = -1;
    for (let i = 0; i < SITES.length; i++) if (SITES[i] && SITES[i].key === "arena") si = i;
    if (A && A.lots && A.lots.length) {
      if (si >= 0 && SITES[si].src !== A) { dropSite(si); si = -1; }
      if (si < 0) { const s = siteForArena(A); if (s) addSite(s); }
    } else if (si >= 0) dropSite(si);
    // the planned cities near the player
    const L = CBZ.metroCities || [];
    for (const mc of L) {
      const P = mc && mc.plan, B = P && P.bounds;
      if (!P || !B || !P.blocks || !P.blocks.length) continue;
      const near = boxD(B) < R + 200;
      let k = -1;
      for (let i = 0; i < SITES.length; i++) if (SITES[i] && SITES[i].src === P) k = i;
      if (near && k < 0) { const s = siteForMetro(mc); if (s) addSite(s); }
    }
    // the towns out in the country: the one he is near, and no other
    for (const T of CBZ.walkTowns || []) {
      const B = T.rect; if (!B) continue;
      const d = boxD(B);
      let k = -1;
      for (let i = 0; i < SITES.length; i++) if (SITES[i] && SITES[i].src === T) k = i;
      if (k < 0 && d < R + 120) { const s = siteForTown(T); if (s) addSite(s); }
      else if (k >= 0 && d > R + 420) dropSite(k);
      else if (k >= 0 && d < R && (SITES[k].nCol !== (CBZ.colliders || []).length || SITES[k].nCar !== parkedIn(SITES[k])) && CLOCK - (SITES[k].colT || -99) > 6) {
        SITES[k].colT = CLOCK; townProps(SITES[k]);
      }
    }
  }
  function addSite(s) {
    let i = SITES.indexOf(null);
    if (i < 0) { i = SITES.length; SITES.push(null); }
    SITES[i] = s;
    HOUR = hourNow(); refreshDensity(s, HOUR);
  }
  function dropSite(i) {
    for (let g = 0; g < gHi; g++) if (gUsed[g] && gSite[g] === i) removeGroup(g);
    SITES[i] = null;
  }

  // ================================================================ the frame
  let wasGuest = false, freshTill = -1, CLOCK = 0, lastT = 0, HOUR = 12, popT = 99, densT = 99, cleanT = 0, observedWas = true, standShare = 0.2;
  const STATS = { ms: 0 };
  function observed() {
    if (!CBZ.cityCampaignObservationGate) return true;
    try { return CBZ.cityCampaignObservationGate("crowd") !== false; } catch (e) { return true; }
  }
  function clearAll() {
    for (let g = 0; g < gHi; g++) if (gUsed[g]) removeGroup(g);
    for (let r = 0; r < mRes.length; r++) if (mRes[r]) notHim(r);
    liveRows = 0;
  }
  const _off = [], gFar = [], byFar = function (a, b) { return gFar[b] - gFar[a]; };
  function frame(dt) {
    /* ON THE CROWD'S BEAT (crowdgpu.js): about ten times a second, the frame the store cuts them, on the time
       that has passed. The card walks and turns them in between, every frame. */
    easeTick(dt);
    const CG = CBZ.crowdGPU;
    if (CG && CG.time) { if (!CG.beat()) return; dt = Math.min(0.5, Math.max(0, CG.time() - lastT)); lastT = CG.time(); }
    else dt = Math.min(0.1, Math.max(0, dt || 0));
    const t0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : 0;
    CLOCK += dt;
    const P = playerPos();
    if (guestHere()) { if (gCount) clearAll(); spawnedOnce = false; wasGuest = true; return; }
    if (wasGuest) { wasGuest = false; freshTill = CLOCK + 4; }      // (the host has gone and I am he: the street is there at once, whoever looks)
    if (!streetMode()) { if (gCount) clearAll(); return; }
    if (!observed()) { if (gCount) clearAll(); observedWas = false; return; }
    if (!P) return;
    look(P);
    wrapPanic();
    signalTick();
    siteT += dt;
    let didSite = false;
    if (siteT > 1.5) { siteT = 0; ensureSites(); didSite = true; }
    // the hour
    densT += dt;
    let didMaint = false;
    if (densT > 4) {
      densT = 0; didMaint = true;
      const h = hourNow();
      HOUR = h;
      for (const s of SITES) if (s) refreshDensity(s, h);
    }
    // population: the target over the streamed ring, spawn and despawn
    // (pace after boot so ensureSites and fillOn/spawnTick don't pile up on the same frame)
    popT += dt;
    const popGap = (spawnedOnce && target > 0 && liveRows >= target * 0.9) ? 1.0 : 0.5;
    if (!didMaint && popT > popGap && !(spawnedOnce && didSite)) {
      popT = 0; didMaint = true;
      eyeW.length = eyeN.length = 0; for (let i = 0; i < EYES.length; i++) eyeW.push(0), eyeN.push(0);
      refreshActive();
      let n = 0, st = 0; _off.length = 0;
      for (let g = 0; g < gHi; g++) {
        if (!gUsed[g]) continue;
        const d = eyeD(gX[g], gZ[g]);
        // a group that walked off the street goes home only where the camera
        // cannot see it go (off screen, behind a building, or in the fog); one
        // you are watching walks on until R + 120, where it is a few pixels
        if (d > R + 25 && (d > R + 120 || hidden(gX[g], gZ[g]))) { removeGroup(g); continue; }
        n += gN[g]; if (gMode[g] === MODE.STAND) st += gN[g];
        if (EYES.length > 1) eyeN[eyeOf(gX[g], gZ[g])] += gN[g];
        // (the hour has come for one of them: not at the next corner he happens to be going to)
        if (gMode[g] === MODE.WALK && !SHELTER && ((g + (CLOCK * 2 | 0)) & 3) === 0 && !toOwn(g)) goHome(g);
        if (d > 45) { _off.push(g); gFar[g] = d; }
      }
      // (whoever took fright and goes his own way is still one of them)
      for (const e of POOL) if (e && e.ped && e.row >= 0 && mG[e.row] < 0) n++;
      liveRows = n; standShare = n ? st / n : 0.2;
      // too many for the hour, the place or the machine: the farthest groups nobody sees go home, three at a time (it was the
      // farthest of all or nobody, and he was as a rule in plain view down the street)
      if (liveRows > target * 1.12 + 4) {
        _off.sort(byFar);
        for (let k = 0, gone = 0; k < _off.length && k < 16 && gone < 3 && liveRows > target; k++) { const g = _off[k]; if (hidden(gX[g], gZ[g])) { liveRows -= gN[g]; removeGroup(g); gone++; } }
      }
      // the first fill (behind the loading card) may place anyone anywhere;
      // a thin street after that refills fast, but still only out of sight
      liveRows += fillOn(!spawnedOnce);
      if (target > 0) { spawnTick(!spawnedOnce, liveRows < target * 0.45); spawnedOnce = true; }
    }
    nAfoot = 0; for (let i = 0; i < EYES.length; i++) lookAfoot(EYES[i], i);
    // the groups: keep visible & fleeing groups smooth (never use 1-frame-stale
    // occlusion at order 38.5); only strictly behind-camera or high-altitude
    // groups take a long sleep so GPU extrapolation never overshoots corners.
    const _cam = CBZ.camera, _ce = _cam && _cam.matrixWorld && _cam.matrixWorld.elements;
    let _cfx = 0, _cfz = -1;
    if (_ce) { const _l = Math.hypot(_ce[8], _ce[10]) || 1; _cfx = -_ce[8] / _l; _cfz = -_ce[10] / _l; }
    const _highAir = !!(_cam && _cam.position.y > 90 && CBZ.aloft(24));
    for (let g = 0; g < gHi; g++) {
      if (!gUsed[g] || CLOCK < gNext[g]) continue;
      const gdt = Math.min(0.5, CLOCK - gLast[g]);
      gLast[g] = CLOCK;
      const dx = gX[g] - P.x, dz = gZ[g] - P.z;
      const d = eyeD(gX[g], gZ[g]);
      let stepWait;
      if (_highAir && EYES.length < 2) stepWait = 0.45;
      else if (d < 48 || gMode[g] === MODE.FLEE) stepWait = 0;
      else if (EYES.length < 2 && (dx * _cfx + dz * _cfz) < -0.5 * d) stepWait = 0.25;
      else stepWait = d < 95 ? 0 : 0.14;
      gNext[g] = CLOCK + stepWait;
      if (gdt > 0) tickGroup(g, gdt);
    }
    // the near ring: real bodies
    promoT += dt;
    if (promoT > 0.25) { promoT = 0; promoteTick(); }
    for (let k = 0; k < POOL.length; k++) { const e = POOL[k]; if (e && e.row >= 0 && e.ped && !e.ped.dead) follow(e.row, e.ped); }
    // the hurt who crawled off and the dead the store keeps: out of our count;
    // a hurt body far off and unseen is taken away
    cleanT += dt;
    if (!didMaint && cleanT > 3 && GS) {
      cleanT = 0;
      const L = GS.rows;
      for (let k = L.length - 1; k >= 0; k--) {
        const r = L[k];
        if (S.life[r] === ST.HURT && mG[r] < 0 && mRig[r] < 0 && eyeD(S.x[r], S.z[r]) > 70 && hidden(S.x[r], S.z[r])) GS.remove(r);
        else if (S.life[r] === ST.ALIVE && mG[r] < 0 && mRig[r] < 0 && outOfSight(r)) GS.remove(r);      // an orphan, out of sight
      }
    }
    if (t0) STATS.ms = STATS.ms * 0.95 + ((performance.now() - t0)) * 0.05;
  }
  // Post-camera zero-POV-pop-in gate for ALL live streetlife spawns.
  // Because streetlife ticks at onUpdate(38.5) BEFORE the camera finalizes at
  // order 50/52, live-spawned groups stay hidden (S.hide[r] = 1) until
  // onAlways(94.8) — right after camera finalize and right before crowdgpu.js
  // uploads at 95 — where every individual member's placed (x,y,z) is tested
  // against THIS frame's final frustum + occlusion. Any group with even one
  // member visible in unobstructed POV is immediately discarded instead of
  // popping out of thin air.
  const _pendingRevealGroups = [];
  const _revV = new THREE.Vector3();
  function deferGroupReveal(g) {
    if (!gUsed[g]) return;
    const ms = members(g, _ms);
    for (let i = 0; i < ms.length; i++) S.hide[ms[i]] = 1;
    _pendingRevealGroups.push(g);
  }
  function rowInUnobstructedPOV(r, cam, fogFar) {
    const px = S.x[r], py = S.y ? S.y[r] : 0, pz = S.z[r];
    if (CBZ.netSees && CBZ.netSees(px, pz, 0, py)) return true;
    const dist = Math.hypot(px - cam.position.x, pz - cam.position.z);
    if (dist >= fogFar * 0.92) return false;
    _revV.set(px, py + 1.05, pz).applyMatrix4(cam.matrixWorldInverse);
    if (_revV.z >= -(cam.near || 0.05)) return false;
    _revV.applyMatrix4(cam.projectionMatrix);
    if (_revV.z > 1.0 || Math.abs(_revV.x) > 1.15 || Math.abs(_revV.y) > 1.15) return false;
    if (CBZ.npcOccluded && CBZ.npcOccluded(px, py, pz, cam)) return false;
    return true;
  }
  function flushPendingSpawns() {
    if (!_pendingRevealGroups.length) return;
    const cam = CBZ.camera;
    const playing = CBZ.game && CBZ.game.state === "playing";
    const fogFar = CBZ.sight ? CBZ.sight().far : 500;
    if (cam && playing) cam.updateMatrixWorld();
    const GS = storeGroup();
    for (let i = 0; i < _pendingRevealGroups.length; i++) {
      const g = _pendingRevealGroups[i];
      if (!gUsed[g]) continue;
      const ms = members(g, _ms);
      let bad = false;
      if (cam && playing) {
        for (let k = 0; k < ms.length; k++) {
          const r = ms[k];
          if (S.life[r] === ST.ALIVE && rowInUnobstructedPOV(r, cam, fogFar)) { bad = true; break; }
        }
      }
      if (bad) {
        for (let k = ms.length - 1; k >= 0; k--) {
          const r = ms[k];
          dropMember(r);
          if (GS) GS.remove(r);
        }
        if (gUsed[g]) freeGroup(g);
      } else {
        for (let k = 0; k < ms.length; k++) if (mRig[ms[k]] < 0) S.hide[ms[k]] = 0;
      }
    }
    _pendingRevealGroups.length = 0;
  }
  if (CBZ.onUpdate) CBZ.onUpdate(38.5, frame);        // (in every step, never one in three: it picks its own, the crowd's beat)
  if (CBZ.onAlways) CBZ.onAlways(94.8, flushPendingSpawns);
  if (CBZ.onUpdate) CBZ.onUpdate(38.6, embody);

  // a city teardown drops every rig in CBZ.cityPeds: the pool goes with them
  function wrapClear() {
    if (!CBZ.clearCityPeds || CBZ.clearCityPeds._streetWrap) return;
    const orig = CBZ.clearCityPeds;
    const w = function () {
      for (let r = 0; r < CAP; r++) mRig[r] = -1;
      cutting.clear();
      POOL.length = 0;
      return orig.apply(this, arguments);
    };
    w._streetWrap = true;
    CBZ.clearCityPeds = w;
  }
  wrapClear();

  function reset() {
    cutting.clear();
    _pendingRevealGroups.length = 0;
    wrapClear();
    clearAll();
    for (let i = 0; i < SITES.length; i++) SITES[i] = null;
    SITES.length = 0;
    spawnedOnce = false; popT = 99; siteT = 99; densT = 99;
  }

  // ================================================================ public
  function audit() {
    let rows = 0, grouped = 0, solo = 0, rigs = 0, standing = 0, waiting = 0, crossing = 0, kids = 0, fleeing = 0;
    const kinds = {};
    for (let g = 0; g < gHi; g++) {
      if (!gUsed[g]) continue;
      const n = gN[g];
      rows += n;
      if (n > 1) grouped += n; else solo += n;
      const k = KIND_NAMES[gKind[g]] || "?";
      kinds[k] = (kinds[k] | 0) + 1;
      if (gMode[g] === MODE.STAND) standing += n;
      if (gMode[g] === MODE.WAIT) waiting += n;
      if (gMode[g] === MODE.CROSS) crossing += n;
      if (gMode[g] === MODE.FLEE) fleeing += n;
      for (let i = 0; i < GM; i++) { const r = gMem[g * GM + i]; if (r >= 0) { if (mRig[r] >= 0) rigs++; if (mKid[r]) kids++; } }
    }
    let edges = 0, cross = 0;
    for (const s of SITES) if (s) { edges += s.nE; cross += s.crossings; }
    return {
      device: DEVICE, budget: Object.assign({}, BUD), hour: +HOUR.toFixed(2), target: target, ease: +ease.toFixed(2), rows: rows, groups: gCount,
      grouped: rows ? +(grouped / rows).toFixed(3) : 0, solo: rows ? +(solo / rows).toFixed(3) : 0, kinds: kinds,
      standing: standing, waiting: waiting, crossing: crossing, fleeing: fleeing, kids: kids, rigs: rigs,
      pool: POOL.filter(function (e) { return e.ped; }).length, sites: SITES.filter(Boolean).length, edges: edges, crossings: cross,
      stepMs: +STATS.ms.toFixed(3), drawn: GS && GS.layer ? GS.layer.drawn.slice(1) : null,
    };
  }
  // every walking member against its slot, every body's position (tools/streetlife-check.mjs)
  function inspect() {
    const out = [];
    for (let g = 0; g < gHi; g++) {
      if (!gUsed[g]) continue;
      for (let i = 0; i < GM; i++) {
        const r = gMem[g * GM + i]; if (r < 0) continue;
        out.push({ r: r, g: g, n: gN[g], kind: KIND_NAMES[gKind[g]], mode: gMode[g], x: S.x[r], z: S.z[r], sx: mTX[r], sz: mTZ[r],
          kid: !!mKid[r], rig: mRig[r] >= 0, life: S.life[r], who: mRes[r] || null, spot: gSpot[g] >= 0 ? (SITES[gSite[g]].spots[gSpot[g]] || {}).type : null });
      }
    }
    return out;
  }
  CBZ.streetLife = {
    join: join, lookOf: lookOf,
    mayCross: mayCross,      // (along: 1 = x, 2 = z; how long he has waited; no lights there): the residents wait by it too, peds.js
    reset: reset, audit: audit, inspect: inspect, budget: function () { return Object.assign({ device: DEVICE }, BUD); },
    sites: function () { return SITES.filter(Boolean).map(function (s) { return { key: s.key, rings: s.rings.length, edges: s.nE, crossings: s.crossings, spots: s.spots.length, obstacles: s.obsU ? s.obsU.length : 0 }; }); },
    // a scare on the street (a gunshot, a scene): the pavement runs, not the rallies
    retire: retire,
    shelter: shelter, sheltering: function () { return SHELTER; },
    panic: function (x, z, r, secs) { const G = GS; if (!G || G.gone) return 0; return ST.panic(x, z, r || 30, { only: G, secs: secs || 8 }); },
    MODE: MODE, _step: frame,
  };
})();
