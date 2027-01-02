/* ============================================================
   city/groundgrip.js — THE GROUND UNDER A WHEEL. The one table of what every
   surface does to a tyre, and the one answer to what lies under a point.

   KIND: { dry, wet: what a tyre holds there, dry tarmac = 1
           roll:     m/s^2 it takes off you just for rolling through it
           soft:     how far a tyre slips before it holds best (tarmac 1): loose
                     ground lets go late and gently
           slide:    what a sliding tyre keeps of its best (tarmac loses a fifth,
                     sand nearly nothing: it piles up in front of the wheel)
           dig:      g a wheel dragged sideways ploughs with: what trips a car }

   WHERE. A road beats the country it runs through: the desert highway is tarmac,
   not sand. Frontier's streets are what they are drawn as (towns.js surface: the
   snow town's are snow). A highway is where its deck is DRAWN (highways.js
   highwayDeckAt), not where its record on the map runs: those cut the corners.
   Off the road it is the biome, or whatever paving somebody laid on it, and in
   a city only a park is grass. Rain and lying snow come from systems/weather.js; oil and petrol from
   city/carfluids.js.

     CBZ.ground.KIND / .at(x, z, y) -> kind (y: his own height, if he may be on a bridge) / .hold(kind, speed, wet, snow) -> record
     CBZ.ground.built(x, z, y) -> bool, is that paving or a floor laid on open country
     CBZ.ground.firm(kind, x, z, y, slope) -> 0..1 / .sink(x, z, y) -> m a foot goes in / CBZ.surfaceAt(x, z, y) -> { kind firm y nx ny nz slope }
     CBZ.ground.pace(car) -> what the road under a traffic car holds, 0..1
     CBZ.ground.line(car) -> the road as its driver has it, or null
     CBZ.ground.under(car) -> { kind, mul, roll, soft, slide, dig, wet }   (kept on the car, asked again every metre and a half)
   Who reads it: the car you drive (cardyn.js), a car that slides (crashphys.js
   slide). A record is reused: read it, do not keep it.
   ============================================================ */
(function (root) {
  "use strict";
  const KIND = {
    asphalt: { dry: 1.00, wet: 0.70, roll: 0,    soft: 1.0, slide: 0.80, dig: 0 },
    setts:   { dry: 0.86, wet: 0.52, roll: 0.08, soft: 1.1, slide: 0.84, dig: 0 },       // cobbles
    dirt:    { dry: 0.70, wet: 0.56, roll: 0.25, soft: 1.5, slide: 0.92, dig: 1.05 },    // gravel, a dirt street, a track
    grass:   { dry: 0.58, wet: 0.40, roll: 0.45, soft: 1.5, slide: 0.88, dig: 1.05 },
    sand:    { dry: 0.62, wet: 0.68, roll: 1.35, soft: 1.8, slide: 0.97, dig: 1.0 },     // (wet sand is the firmer one)
    packed:  { dry: 0.48, wet: 0.42, roll: 0.12, soft: 1.4, slide: 0.86, dig: 0.2 },     // a street with snow on it, driven flat
    snow:    { dry: 0.38, wet: 0.34, roll: 0.60, soft: 1.7, slide: 0.92, dig: 0.35 },    // where nobody has driven
    ice:     { dry: 0.22, wet: 0.16, roll: 0.02, soft: 1.2, slide: 0.80, dig: 0 },
  };
  // what the worlds call their ground
  const STREET = { snow: "packed", setts: "setts", lane: "dirt", dirt: "dirt", slum: "dirt", gravel: "dirt", avenue: "asphalt", tarmac: "asphalt", slabs: "asphalt", trodden: "packed", lawn: "grass" };
  const COUNTRY = { desert: "sand", beach: "sand", coast: "sand", snow: "snow", forest: "dirt", farmland: "grass", wilds: "grass", wilderness: "grass", village: "grass" };
  const PARK = /park|green|garden|lawn|field|golf|cemetery/;
  const C = () => root && root.CBZ;

  // which way the road runs that was found last: a point on its middle, its direction, m to its edge, m between lanes
  const way = { on: false, px: 0, pz: 0, dx: 0, dz: 1, half: 0, lane: 0 };
  function alongLane(p, half, x, z) {
    for (let i = 0; i + 1 < p.length; i++) { const ax = p[i][0], az = p[i][1], vx = p[i + 1][0] - ax, vz = p[i + 1][1] - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz || 1))), dx = x - ax - vx * t, dz = z - az - vz * t; if (dx * dx + dz * dz <= half * half) { const n = Math.hypot(vx, vz) || 1; way.on = true; way.px = ax; way.pz = az; way.dx = vx / n; way.dz = vz / n; way.half = half - 0.6; way.lane = half > 3.4 ? half - 0.6 : 0; return true; } }
    return false;
  }
  // a Frontier town's own streets, then its yards
  function townAt(F, x, z) {
    for (const t of F.towns || []) {
      const L = t && t.layout, R = L && L.rect; if (!R || x < R.minX - 6 || x > R.maxX + 6 || z < R.minZ - 6 || z > R.maxZ + 6) continue;
      const S = (L.def && L.def.surface) || {}; for (const l of L.lanes || []) if (alongLane(l.pts, (l.half || 4) + 0.6, x, z)) return STREET[l.surf || S.street] || "dirt";
      return { yard: STREET[S.yard] || "dirt" };
    }
    return null;
  }
  /* THE ROADS ROUND A PLACE, by squares of 128 m, in the order they were laid. Fifteen hundred of them were gone
     through for every question, a tenth of a millisecond each time, and now feet and wheels ask too. */
  const NONE = [], CELL = 128; let book = null, bookOf = null, bookN = -1;
  function roadsBy(A, x, z) {
    const R = A.roads; if (!R) return NONE;
    if (R !== bookOf || R.length !== bookN) {
      book = new Map(); bookOf = R; bookN = R.length; const def = A.ROAD || 18;
      for (const r of R) { if (!r || r.bendLink) continue;                                   // (a bend's two legs are for the map of ways: no road lies there)
        const w = (r.w != null ? r.w : def) / 2 + 2, l = r.len / 2 + 2, hx = r.chord ? Math.abs(r.bx - r.ax) / 2 + w : r.vertical ? w : l, hz = r.chord ? Math.abs(r.bz - r.az) / 2 + w : r.vertical ? l : w;
        for (let i = Math.floor((r.x - hx) / CELL); i <= Math.floor((r.x + hx) / CELL); i++) for (let j = Math.floor((r.z - hz) / CELL); j <= Math.floor((r.z + hz) / CELL); j++) { const k = i * 4096 + j, a = book.get(k); if (a) a.push(r); else book.set(k, [r]); } }
      if (C()?.packMap) book = C().packMap(book);
    }
    return book.get(Math.floor(x / CELL) * 4096 + Math.floor(z / CELL)) || NONE;
  }
  // on that road, or `more` metres beside it? A curve is a chain of chords, each its own way; a straight ends where its deck leaves it
  function lies(r, x, z, def, more) {
    const half = (r.w != null ? r.w : def) / 2 + more;
    if (r.chord) { const vx = r.bx - r.ax, vz = r.bz - r.az, t = Math.max(0, Math.min(1, ((x - r.ax) * vx + (z - r.az) * vz) / (vx * vx + vz * vz || 1))), dx = x - r.ax - vx * t, dz = z - r.az - vz * t; return dx * dx + dz * dz < half * half; }
    const u = r.vertical ? x - r.x : z - r.z, p = r.vertical ? z : x, v = p - (r.vertical ? r.z : r.x);
    return u < half && u > -half && v < r.len / 2 + 1 && v > -r.len / 2 - 1 && !(p < r.deckLo) && !(p > r.deckHi);
  }
  // which way it runs there, into o
  function runs(r, x, z, def, o) {
    if (r.chord) { const vx = r.bx - r.ax, vz = r.bz - r.az, n = Math.hypot(vx, vz) || 1; o.px = r.ax; o.pz = r.az; o.dx = vx / n; o.dz = vz / n; }
    else { o.px = r.vertical ? r.x : x; o.pz = r.vertical ? z : r.z; o.dx = r.vertical ? 0 : 1; o.dz = r.vertical ? 1 : 0; }
    o.half = (r.w != null ? r.w : def) / 2; o.lane = r.laneW || o.half / Math.max(1, r.lanesPerDir || Math.round(o.half / 3.6)); return o;
  }
  function roadUnder(A, x, z) {
    const R = roadsBy(A, x, z), def = A.ROAD || 18;
    for (let i = 0; i < R.length; i++) if (lies(R[i], x, z, def, 0.4)) return R[i];
    return null;
  }
  // a road is tarmac unless it says otherwise; a snow town's are driven flat; a narrow track in the country is dirt
  function ofRoad(r) { if (r.surf && STREET[r.surf]) return STREET[r.surf]; if (r.district === "snow") return "packed"; return (r.w || 18) < 6.6 && /desert|farmland|forest/.test(r.district || "") ? "dirt" : "asphalt"; }
  /* OPEN COUNTRY IN FRONTIER is what it is painted as, not the rectangle on the map it lies in: the paint
     (frontier/world.js) goes by the climate, snow over grass and sand by how cold and how dry it is, and by
     height. In the rectangle's corners a car had desert sand under it on a green meadow. */
  // a groomed run, in either world (world/snow_look.js has the very triangles)
  const onRun = (B, x, z) => !!(B.snowLook && B.snowLook.onRun(x, z));
  const ss = (a, b, v) => { v = (v - a) / (b - a); v = v < 0 ? 0 : v > 1 ? 1 : v; return v * v * (3 - 2 * v); };
  function country(B, F, x, z) {
    if (F.airportAt && F.airportAt(x, z) || F.baseAt && F.baseAt(x, z) >= 0) return "asphalt";
    if (onRun(B, x, z)) return "packed";                                                     // (the machine has been over it)
    const y = F.height(x, z), c = F.climate(x, z), e = c.e, north = ss(1615, 2205, -c.s);
    // (on a mountain snow lies where it can, with rock and the floor of a wood between: the painter is asked)
    if (north > .5 && y < 60) return "snow";
    if ((north > .5 || y > 235) && y >= 60) { if (!F.colorAt) return north > .5 || y > 425 ? "snow" : "dirt"; const c = F.colorAt(x, z, y); if (c.g > .5 && c.b > c.r * .92) return "snow"; if (north > .5 || y > 425) return "dirt"; }
    const sand = ss(1650, 2030, e) * (1 - (F.greenIsle ? F.greenIsle(x, z) : 0));
    if (sand > .45) return "sand";                                                        // (a dune of sixty metres is still sand)
    if (y > 220) return "dirt";
    if (F.coast && y < 12 && F.coast(x, z) < 45) return "sand";
    const b = y < 80 && B.cityBiomeAt ? B.cityBiomeAt(x, z) : "wilds", k = COUNTRY[b]; return k === "dirt" ? "dirt" : "grass";
  }
  /* SOMETHING BUILT on open country: a forecourt, a shop's floor, a yard's slab, a flyover. No sand and no snow under whoever
     is on it, whatever the country is called. y: how high he is, if he knows; else what stands a step high at most (a roof is over him) */
  function built(x, z, y) {
    const B = C(), top = B && B.builtTopAt; if (B && B.drawnGroundAt && B.drawnGroundAt(x, z)) return true; if (!top || top(x, z) === -Infinity) return false;
    const A = B.city && B.city.arena, g = A && A.groundDecalY ? +A.groundDecalY(x, z) || 0 : 0; return top(x, z, y > g ? y : g) > g + 0.015;
  }
  const LOOSE = { sand: 1, snow: 1, dirt: 1, grass: 1 };
  function at(x, z, y) { const k = open(x, z); return LOOSE[k] && !way.on && built(x, z, y) ? "asphalt" : k; }
  function open(x, z) {
    way.on = false; const B = C(), A = B && B.city && B.city.arena; if (!A) return "asphalt";
    const T = B.frontier ? townAt(B.frontier, x, z) : null; if (typeof T === "string") return T;
    // (what is drawn there goes before the record; a highway's record with no deck under it is open country)
    const r = roadUnder(A, x, z), deck = B.highwayDeckAt ? B.highwayDeckAt(x, z) : null;
    if (r && (deck || deck === null || r.district !== "highway")) { way.on = true; runs(r, x, z, A.ROAD || 18, way); return deck === "dirt" && r.district === "highway" ? "dirt" : ofRoad(r); }
    if (deck) return deck; if (T) return T.yard;
    if (B.FRONTIER && B.frontier && B.frontier.height && B.frontier.climate) return country(B, B.frontier, x, z);
    if (B.cityBeachSandAt && B.cityBeachSandAt(x, z) || B.shoreSandAt && B.shoreSandAt(x, z) >= 0) return "sand";
    const b = B.cityBiomeAt ? B.cityBiomeAt(x, z) : "city"; if (COUNTRY[b] === "snow" && onRun(B, x, z)) return "packed";
    // (in the snow country snow is where it is drawn: the ski hill and the heights, not the meadows between: city/biome_snow.js)
    if (COUNTRY[b] === "snow") { const c = B.snowCoverAt ? B.snowCoverAt(x, z) : null; if (c != null ? c < .42 : B.floorAt && B.floorAt(x, z) < 2) return "grass"; }      // (no mountain built yet: the valley is meadow all the same)
    if (COUNTRY[b]) return COUNTRY[b];
    if (/^city|annex/.test(b)) { const L = A.lots || []; for (let i = 0; i < L.length; i++) { const l = L[i]; if (l && Math.abs(x - l.cx) < (l.w || 20) / 2 && Math.abs(z - l.cz) < (l.d || 20) / 2) return PARK.test(l.kind || "") ? "grass" : "asphalt"; } }
    return "asphalt";                                                                     // squares, car parks, runways, a quay
  }

  /* What it holds now. wet 0..1, snow 0..1 lying. Water on tarmac lifts a tyre the
     faster it goes over it: at 60 mph a soaked road holds an eighth less than at 30. */
  function hold(kind, speed, wet, snow, out) {
    const K = KIND[kind] || KIND.asphalt, o = out || {}, w = Math.max(0, Math.min(1, wet || 0)), firm = kind === "asphalt" || kind === "setts";
    let mul = K.dry + (K.wet - K.dry) * w; if (firm && w > 0) mul *= 1 - w * 0.0085 * Math.max(0, Math.min(18, Math.abs(speed || 0) - 13));
    o.kind = kind; o.roll = K.roll; o.soft = K.soft; o.slide = K.slide; o.dig = K.dig; o.wet = w;
    const s = Math.max(0, Math.min(1, snow || 0)) * (firm ? 0.85 : 1); if (s > 0.02 && kind !== "snow" && kind !== "packed") { const S = firm ? KIND.packed : KIND.snow, m = (a, b) => a + (b - a) * s; mul = m(mul, S.dry); o.roll = m(o.roll, S.roll); o.soft = m(o.soft, S.soft); o.slide = m(o.slide, S.slide); o.dig = m(o.dig, S.dig); if (s > 0.5) o.kind = firm ? "packed" : "snow"; }
    o.mul = mul; return o;
  }
  function under(car) {
    const G = car._ground || (car._ground = { x: 1e9, z: 1e9, on: "asphalt" }), p = car.pos, B = C(), dx = p.x - G.x, dz = p.z - G.z;
    if (dx * dx + dz * dz > 2.2) { G.x = p.x; G.z = p.z; G.on = at(p.x, p.z, p.y); if (way.on) Object.assign(G.way || (G.way = {}), way); else G.way = null; G.line = null; }
    const W = (B && B.weather) || {}, snowing = W.snow || 0, wet = Math.max(W.wetness || 0, (W.groundWater || 0) * 40, (W.intensity || 0) * (1 - snowing));      // (groundWater: metres of it standing)
    hold(G.on, car.v, wet, W.snowCover, G); const lift = car.mods && car.mods.lift | 0;
    if (lift && B && B.carFittings) { const hard = G.on === "asphalt" || G.on === "setts"; G.mul = Math.min(1, G.mul * B.carFittings.grip(car, hard ? "asphalt" : G.on)); if (!hard) G.roll *= 1 - 0.2 * lift; }      // mud tyres bite, and ride over it
    if (B && B.carFluids) G.mul *= B.carFluids.grip(car);                    // oil is worse than ice
    return G;
  }
  // the same for traffic, one number and no oil: what the road under him holds, as he can tell by looking at it
  const seen = {};
  function pace(car) {
    const G = car._ground || (car._ground = { x: 1e9, z: 1e9, on: "asphalt" }), p = car.pos, dx = p.x - G.x, dz = p.z - G.z; if (dx * dx + dz * dz > 9) { G.x = p.x; G.z = p.z; G.on = at(p.x, p.z, p.y); G.way = null; G.line = null; }
    const W = (C() && C().weather) || {}; hold(G.on, 12, Math.max(W.wetness || 0, (W.groundWater || 0) * 40, (W.intensity || 0) * (1 - (W.snow || 0))), W.snowCover, seen); return seen.mul;
  }
  /* THE ROAD AS WHOEVER DRIVES ON IT HAS IT, for the hands on the wheel (cardyn.js
     thumb): how far the car points off it, how far left of its middle it is, and
     whether a street goes off just ahead. null off the road. */
  // on a crossing the car stands on two streets: the one it points along is the one it is on
  const turnoff = {};
  function along(car, W) {
    const B = C(), A = B && B.city && B.city.arena, p = car.pos, R = A ? roadsBy(A, p.x, p.z) : NONE, sx = Math.sin(car.heading || 0), sz = Math.cos(car.heading || 0), def = (A && A.ROAD) || 18; let best = Math.abs(W.dx * sx + W.dz * sz);
    if (best > 0.75) return W; let hit = null;
    for (let i = 0; i < R.length; i++) { const r = R[i], c = Math.abs(runs(r, p.x, p.z, def, turnoff).dx * sx + turnoff.dz * sz); if (c > best && lies(r, p.x, p.z, def, 1.5)) { best = c; hit = r; } }
    if (hit) return runs(hit, p.x, p.z, def, W.alt || (W.alt = {}));
    if (B && B.frontier) for (const t of B.frontier.towns || []) { const L = t && t.layout, Q = L && L.rect; if (!Q || p.x < Q.minX - 6 || p.x > Q.maxX + 6 || p.z < Q.minZ - 6 || p.z > Q.maxZ + 6) continue; for (const l of L.lanes || []) if (alongLane(l.pts, (l.half || 4) + 1.5, p.x, p.z)) { const c = Math.abs(way.dx * sx + way.dz * sz); if (c > best) { best = c; Object.assign(hit = W.alt || (W.alt = {}), way); } } }
    return hit || W;
  }
  function line(car) {
    under(car); const G = car._ground; if (!G.way) return null; const W = along(car, G.way), h = car.heading || 0, p = car.pos; let rh = Math.atan2(W.dx, W.dz), dh = h - rh; dh -= Math.PI * 2 * Math.round(dh / (Math.PI * 2)); if (Math.abs(dh) > Math.PI / 2) { rh += Math.PI; dh -= Math.sign(dh) * Math.PI; }
    const o = G.line || (G.line = { dh: 0, off: 0, half: 0, lane: 0, rh: 0, cross: false, seen: false }); o.dh = dh; o.rh = rh; o.off = (p.x - W.px) * Math.cos(rh) - (p.z - W.pz) * Math.sin(rh); o.half = W.half; o.lane = W.lane;
    if (!o.seen) { o.seen = true; o.cross = false; const v = Math.max(4, Math.abs(car.v || 0)), sx = Math.sin(rh), sz = Math.cos(rh); for (const d of [2, 7, v * 0.9 + 6]) for (const s of [-1, 1]) { const e = W.half + 4; at(p.x + sx * d + Math.cos(rh) * (s * e - o.off), p.z + sz * d - Math.sin(rh) * (s * e - o.off)); if (way.on && Math.abs(way.dx * sx + way.dz * sz) < 0.7) o.cross = true; } }
    return o;
  }
  /* HOW FIRM IT IS, for whoever sinks into it (systems/ground_marks.js), slides on it (city/snowboard.js).
     sand: 1 the packed windward side and where the sea has been, 0 a fresh slip face. snow: 0 powder, .45 settled, .75 packed by the
     wind, .88 a groomed run or a driven street, 1 ice. slope in radians. */
  function firm(kind, x, z, y, slope) {
    const B = C(); slope = slope || 0;
    if (kind === "sand") {
      // (by the sea: a foot leaves its whole sole where a wave has been, and a hole with no shape in the dry sand above)
      const w = B && B.shoreSandAt ? B.shoreSandAt(x, z) : -1; if (w >= 0 || B && B.cityBeachSandAt && B.cityBeachSandAt(x, z)) return .42 + .58 * Math.max(0, w);
      let f = 1 - ss(.349, .524, slope); const D = B && B.dunes; if (D && D.at) { const d = D.at(x, z); if (d && Math.abs(d.d) < 3) f *= .5; } return f;
    }
    if (kind === "snow" || kind === "packed" || kind === "ice") {
      const S = B && B.snowLook, p = kind === "packed", run = p && !!B && onRun(B, x, z);
      if (kind === "ice") return 1; if (S && S.firmAt && (!p || run)) return S.firmAt(x, z, y, slope, p); return p ? .86 : .25;
    }
    return 1;
  }
  // and with the snow the weather has laid on it
  function lying(kind) { const W = C() && C().weather; return !W || !(W.snowCover > .5) || kind === "snow" || kind === "packed" || kind === "ice" ? kind : kind === "asphalt" || kind === "setts" ? "packed" : "snow"; }
  /* EVERYTHING ABOUT A POINT OF GROUND, one record, used again: read it at once.
     y and the normal are the drawn ground's, over 0.6 m to each side. */
  const spot = { kind: "asphalt", firm: 1, y: 0, nx: 0, ny: 1, nz: 0, slope: 0 };
  function surfaceAt(x, z, y) {
    const B = C(), A = B && B.city && B.city.arena, f = A && A.groundDecalY || B && B.floorAt, h = function (a, b) { const v = f ? +f(a, b) : 0; return v === v ? v : 0; };
    const gx = (h(x + .6, z) - h(x - .6, z)) / 1.2, gz = (h(x, z + .6) - h(x, z - .6)) / 1.2, l = 1 / Math.sqrt(1 + gx * gx + gz * gz), k = at(x, z, y), q = lying(k);
    spot.y = h(x, z); spot.nx = -gx * l; spot.ny = l; spot.nz = -gz * l; spot.slope = Math.acos(l > 1 ? 1 : l);
    spot.firm = q !== k ? (q === "packed" ? .8 : .45) : firm(k, x, z, spot.y, spot.slope); spot.kind = (q === "snow" || q === "packed") && spot.firm >= .97 ? "ice" : q; return spot;
  }
  // how far a man's weight takes his foot into it, m (what the prints show is this and the rest that ran back in)
  function sink(x, z, y) {
    // On a moving deck there is no soft ground underfoot. Looking through
    // the deck would also generate remote terrain on the first boarding step.
    if (y != null && C()?.mpSails?.(x, z, y)) return 0;
    const k = at(x, z, y); if (k !== "sand" && k !== "snow" && k !== "packed") return 0; const s = surfaceAt(x, z, y), f = s.firm;
    if (k === "sand") return .012 + .043 * (1 - f); return f >= .88 ? .006 * Math.max(0, 1 - f) / .12 : f < .45 ? .062 - .026 * f / .45 : .036 - .030 * (f - .45) / .43;
  }
  const API = { KIND: KIND, STREET: STREET, COUNTRY: COUNTRY, at: at, built: built, sink: sink, firm: firm, lying: lying, hold: hold, under: under, pace: pace, line: line };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (root && root.CBZ) { root.CBZ.ground = API; root.CBZ.surfaceAt = surfaceAt; }
})(typeof window !== "undefined" ? window : null);
