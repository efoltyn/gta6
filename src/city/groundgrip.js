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
   snow town's are snow). Off the road it is the biome, and in a city only a park
   is grass. Rain and lying snow come from systems/weather.js; oil and petrol from
   city/carfluids.js.

     CBZ.ground.KIND / .at(x, z) -> kind / .hold(kind, speed, wet, snow) -> record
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
  function roadUnder(A, x, z) {
    const R = A.roads || [], def = A.ROAD || 18;
    for (let i = 0; i < R.length; i++) { const r = R[i], half = (r.w != null ? r.w : def) / 2 + 0.4, u = r.vertical ? x - r.x : z - r.z, v = r.vertical ? z - r.z : x - r.x; if (u < half && u > -half && v < r.len / 2 + 1 && v > -r.len / 2 - 1) return r; }
    return null;
  }
  // a road is tarmac unless it says otherwise; a snow town's are driven flat; a narrow track in the country is dirt
  function ofRoad(r) { if (r.surf && STREET[r.surf]) return STREET[r.surf]; if (r.district === "snow") return "packed"; return (r.w || 18) < 6.6 && /desert|farmland|forest/.test(r.district || "") ? "dirt" : "asphalt"; }
  function at(x, z) {
    way.on = false; const B = C(), A = B && B.city && B.city.arena; if (!A) return "asphalt";
    const T = B.frontier ? townAt(B.frontier, x, z) : null; if (typeof T === "string") return T;
    const r = roadUnder(A, x, z); if (r) { way.on = true; way.px = r.vertical ? r.x : x; way.pz = r.vertical ? z : r.z; way.dx = r.vertical ? 0 : 1; way.dz = r.vertical ? 1 : 0; way.half = (r.w != null ? r.w : A.ROAD || 18) / 2; way.lane = r.laneW || way.half / Math.max(1, r.lanesPerDir || Math.round(way.half / 3.6)); return ofRoad(r); } if (T) return T.yard;
    // Frontier's mountain ranges are outside the urban biome rectangles.
    // Read the same snow line and treeline as the terrain painter, after
    // checking streets so a mountain pass retains its proper road surface.
    if (B.FRONTIER && B.frontier?.height && B.frontier?.climate) {
      const y = B.frontier.height(x,z);
      if (y > 80) {
        const north = Math.max(0, Math.min(1, (-B.frontier.climate(x,z).s - 1615)/590));
        if (y > 425 - 190*north || north > .86) return "snow";
        return y > 220 ? "dirt" : "grass";
      }
    }
    const b = B.cityBiomeAt ? B.cityBiomeAt(x, z) : "city"; if (COUNTRY[b]) return COUNTRY[b];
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
    if (dx * dx + dz * dz > 2.2) { G.x = p.x; G.z = p.z; G.on = at(p.x, p.z); if (way.on) Object.assign(G.way || (G.way = {}), way); else G.way = null; G.line = null; }
    const W = (B && B.weather) || {}, snowing = W.snow || 0, wet = Math.max(W.wetness || 0, (W.groundWater || 0) * 40, (W.intensity || 0) * (1 - snowing));      // (groundWater: metres of it standing)
    hold(G.on, car.v, wet, W.snowCover, G); const lift = car.mods && car.mods.lift | 0;
    if (lift && B && B.carFittings) { const hard = G.on === "asphalt" || G.on === "setts"; G.mul = Math.min(1, G.mul * B.carFittings.grip(car, hard ? "asphalt" : G.on)); if (!hard) G.roll *= 1 - 0.2 * lift; }      // mud tyres bite, and ride over it
    if (B && B.carFluids) G.mul *= B.carFluids.grip(car);                    // oil is worse than ice
    return G;
  }
  // the same for traffic, one number and no oil: what the road under him holds, as he can tell by looking at it
  const seen = {};
  function pace(car) {
    const G = car._ground || (car._ground = { x: 1e9, z: 1e9, on: "asphalt" }), p = car.pos, dx = p.x - G.x, dz = p.z - G.z; if (dx * dx + dz * dz > 9) { G.x = p.x; G.z = p.z; G.on = at(p.x, p.z); G.way = null; G.line = null; }
    const W = (C() && C().weather) || {}; hold(G.on, 12, Math.max(W.wetness || 0, (W.groundWater || 0) * 40, (W.intensity || 0) * (1 - (W.snow || 0))), W.snowCover, seen); return seen.mul;
  }
  /* THE ROAD AS WHOEVER DRIVES ON IT HAS IT, for the hands on the wheel (cardyn.js
     thumb): how far the car points off it, how far left of its middle it is, and
     whether a street goes off just ahead. null off the road. */
  // on a crossing the car stands on two streets: the one it points along is the one it is on
  function along(car, W) {
    const B = C(), A = B && B.city && B.city.arena, R = (A && A.roads) || [], p = car.pos, sx = Math.sin(car.heading || 0), sz = Math.cos(car.heading || 0), def = (A && A.ROAD) || 18; let best = Math.abs(W.dx * sx + W.dz * sz);
    if (best > 0.75) return W; let hit = null;
    for (let i = 0; i < R.length; i++) { const r = R[i], c = Math.abs(r.vertical ? sz : sx); if (c <= best) continue; const half = (r.w != null ? r.w : def) / 2 + 1.5, u = r.vertical ? p.x - r.x : p.z - r.z, v = r.vertical ? p.z - r.z : p.x - r.x; if (u < half && u > -half && Math.abs(v) < r.len / 2 + 1) { best = c; hit = r; } }
    if (hit) { const N = W.alt || (W.alt = {}); N.px = hit.vertical ? hit.x : p.x; N.pz = hit.vertical ? p.z : hit.z; N.dx = hit.vertical ? 0 : 1; N.dz = hit.vertical ? 1 : 0; N.half = (hit.w != null ? hit.w : def) / 2; N.lane = hit.laneW || N.half / Math.max(1, hit.lanesPerDir || Math.round(N.half / 3.6)); return N; }
    if (B && B.frontier) for (const t of B.frontier.towns || []) { const L = t && t.layout, Q = L && L.rect; if (!Q || p.x < Q.minX - 6 || p.x > Q.maxX + 6 || p.z < Q.minZ - 6 || p.z > Q.maxZ + 6) continue; for (const l of L.lanes || []) if (alongLane(l.pts, (l.half || 4) + 1.5, p.x, p.z)) { const c = Math.abs(way.dx * sx + way.dz * sz); if (c > best) { best = c; Object.assign(hit = W.alt || (W.alt = {}), way); } } }
    return hit || W;
  }
  function line(car) {
    under(car); const G = car._ground; if (!G.way) return null; const W = along(car, G.way), h = car.heading || 0, p = car.pos; let rh = Math.atan2(W.dx, W.dz), dh = h - rh; dh -= Math.PI * 2 * Math.round(dh / (Math.PI * 2)); if (Math.abs(dh) > Math.PI / 2) { rh += Math.PI; dh -= Math.sign(dh) * Math.PI; }
    const o = G.line || (G.line = { dh: 0, off: 0, half: 0, lane: 0, rh: 0, cross: false, seen: false }); o.dh = dh; o.rh = rh; o.off = (p.x - W.px) * Math.cos(rh) - (p.z - W.pz) * Math.sin(rh); o.half = W.half; o.lane = W.lane;
    if (!o.seen) { o.seen = true; o.cross = false; const v = Math.max(4, Math.abs(car.v || 0)), sx = Math.sin(rh), sz = Math.cos(rh); for (const d of [2, 7, v * 0.9 + 6]) for (const s of [-1, 1]) { const e = W.half + 4; at(p.x + sx * d + Math.cos(rh) * (s * e - o.off), p.z + sz * d - Math.sin(rh) * (s * e - o.off)); if (way.on && Math.abs(way.dx * sx + way.dz * sz) < 0.7) o.cross = true; } }
    return o;
  }
  const API = { KIND: KIND, STREET: STREET, COUNTRY: COUNTRY, at: at, hold: hold, under: under, pace: pace, line: line };
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  if (root && root.CBZ) root.CBZ.ground = API;
})(typeof window !== "undefined" ? window : null);
