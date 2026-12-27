/* ============================================================
   city/aerial.js — A PLACE FROM THE AIR, DRAWN.

   A television, a phone or a newspaper wants a picture of a place that lies
   four kilometres off and is not built: a town where a bank was robbed, a road
   a chase goes down. Drawing the world a second time for it is a whole frame
   more, and on a phone the ground out there is not even on the card. So the
   place is drawn here in lines and colour, from what the world has written
   down of it and from nothing else: every road (arena.roads), every building
   with its size, height, colour and roof (metroBuiltRecords, shells), the
   water and the lie of the land, and the cars and people who are really there
   now. Where nothing stands, nothing is drawn.

   Two eyes: "day" (the colours of the place by the hour, windows and
   headlamps after dark) and "ir" (the grey picture of a heat camera: whoever
   is warm is white).

   COST. A place is read once (roads, boxes, a coarse grid of ground) and kept;
   a picture is a few hundred filled shapes on a 2D canvas, about as much as a
   page of the phone. No scene, no target, no program. And none of it has to be
   done in one go: strokes() is the same picture as a generator that stops every
   few shapes, for whoever paints between two frames (city/television.js).

   PUBLIC: CBZ.aerial = {
     paint(c, X, Y, W, H, o)     o: { x, z, r (metres across, half), az, h, ir, t,
                                  mark: {x, z, label}, smoke: [{x, z, k}], live (cars, people), beam: {x, z},
                                  dist (how far off the eye stands), light (0 night .. 1 day, else as it is now) }
     strokes(the same)           a generator: a piece of the picture a step
     read(x, z, r)              a generator: what a picture of it will want to know
     road(what read() gave, x, z) -> { x, z, az } on the nearest road, and down it
     find(name) -> {x, z} | null where a place of that name is
     name(x, z) -> "Coldwater" | null
     spot(c...) the projection of the last picture: spot(x, z, y) -> [px, py] | null }
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ;
  if (!CBZ || CBZ.aerial) return;
  const F = function () { return CBZ.frontier && CBZ.frontier.places ? CBZ.frontier : null; };
  const PHONE = function () { return CBZ.deviceClass === "phone"; };
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } };
  const now = function () { return CBZ.now || 0; };

  // ---------------------------------------------------------------- names
  function title(s) { s = String(s || ""); return s === s.toUpperCase() ? s.toLowerCase().replace(/\b[a-z]/g, function (q) { return q.toUpperCase(); }) : s; }
  function places() {
    const out = [], f = F();
    if (f) f.places.forEach((p,i) => out.push({ name: f.name?.(i) || p[0], x: p[1], z: p[2] }));
    const Z = safe(function () { return CBZ.cityZones(); }, null) || [];
    for (const z of Z) if (z && z.name && isFinite(z.cx)) out.push({ name: title(z.name), x: z.cx, z: z.cz });
    for (const s of CBZ.settlements || []) if (s && s.name && isFinite(s.cx != null ? s.cx : s.x)) out.push({ name: title(s.name), x: s.cx != null ? s.cx : s.x, z: s.cz != null ? s.cz : s.z });
    return out;
  }
  function find(name) {
    const q = String(name || "").toLowerCase().replace(/^the /, "").trim();
    if (q.length < 3) return null;
    const L = places();
    return L.find(function (p) { return p.name.toLowerCase().replace(/^the /, "") === q; }) || null;
  }
  // the place a sentence is about
  function within(text) {
    const t = " " + String(text || "").toLowerCase() + " ";
    let best = null, bi = 1e9;                                 // (the first it names: "Iron Pass falls to Red Bluff" is about Iron Pass)
    for (const p of places()) { const i = p.name.length > 3 ? t.indexOf(p.name.toLowerCase()) : -1; if (i >= 0 && (i < bi || i === bi && p.name.length > best.name.length)) { best = p; bi = i; } }
    return best;
  }
  function nameAt(x, z) {
    const f = F();
    if (f) {
      let b = -1, d = 520;
      for (let i=0; i<f.places.length; i++) {
        const p=f.places[i], q=Math.hypot(p[1]-x,p[2]-z);
        if (q < d) { d=q; b=i; }
      }
      if (b >= 0) return f.name?.(b) || f.places[b][0];
    }
    const zn = safe(function () { return CBZ.cityZoneAt(x, z); }, null);
    return zn && zn.name ? title(zn.name) : null;
  }

  // Match the map's orientation. Distances are from the named landmark
  // or town centre, independent of the viewer's position and heading.
  const directions = ["north","northeast","east","southeast","south","southwest","west","northwest"];
  function landmarks() {
    const gov = F()?.government;
    if (!gov) return [];
    const out = [];
    if (gov.execmansion) out.push({name:"White House",x:gov.execmansion[0],z:gov.execmansion[1]});
    if (gov.capitol) out.push({name:"Capitol",x:gov.capitol[0],z:gov.capitol[1]});
    return out;
  }
  function locate(x, z) {
    if (!Number.isFinite(x) || !Number.isFinite(z)) return "";
    const f=F();
    let nearest="", distance=Infinity, dx=0, dz=0;
    function consider(name, cx, cz) {
      const d=Math.hypot(x-cx,z-cz);
      if (name && d < distance) { distance=d; nearest=name; dx=x-cx; dz=z-cz; }
    }
    if (f) {
      const land=f.reservedAt?.(x,z);
      if (land && (land.kind === "airport" || land.kind === "estate") && land.name) return land.name;
      for (const p of landmarks()) {
        if (Math.hypot(x-p.x,z-p.z) < 450) consider(p.name,p.x,p.z);
      }
      if (distance <= 85) return nearest;
      const town=nameAt(x,z);
      if (town && distance > 260) return town;
      f.places.forEach((p,i) => consider(f.name?.(i) || p[0],p[1],p[2]));
    } else {
      const area=CBZ.city?.arena;
      if (area && x >= area.minX && x <= area.maxX && z >= area.minZ && z <= area.maxZ) {
        const district=nameAt(x,z);
        if (district) return district;
      }
      const reg=CBZ.cityAnyRegion?.(area,x,z,0);
      if (reg?.name && !reg.underlay && !reg.link && !reg.road) return title(reg.name);
      for (const p of places()) consider(p.name,p.x,p.z);
    }
    if (!nearest || distance < 90) return nearest;
    const dir=directions[(Math.round(Math.atan2(dx,-dz)*4/Math.PI)+8)%8];
    const range=distance < 975 ? Math.round(distance/50)*50+" m" : (distance/1000).toFixed(1)+" km";
    return range+" "+dir+" of "+(nearest==="White House" || nearest==="Capitol" ? "the " : "")+nearest;
  }

  // ---------------------------------------------------------------- colour
  function rgb(h) { return [(h >> 16) & 255, (h >> 8) & 255, h & 255]; }
  function css(c, k, a) { const q = [c[0] * k, c[1] * k, c[2] * k]; return (a == null ? "rgb(" : "rgba(") + (q[0] | 0) + "," + (q[1] | 0) + "," + (q[2] | 0) + (a == null ? "" : "," + a) + ")"; }
  const mix = function (a, b, k) { return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; };
  const SOIL = { city: [118, 124, 110], desert: [196, 164, 116], amber: [196, 164, 116], snow: [224, 230, 236], alpine: [214, 220, 226], forest: [78, 100, 66], farmland: [140, 146, 86], meadow: [122, 142, 82], wilds: [126, 132, 92], beach: [214, 196, 152] };
  const SEA = [44, 86, 112];
  function soilOf(b, h) {
    b = String(b || "").toLowerCase();
    for (const k in SOIL) if (b.indexOf(k) >= 0) return SOIL[k];
    return h > 90 ? SOIL.snow : SOIL.wilds;
  }

  // ---------------------------------------------------------------- the place, read once
  const KEPT = new Map(), KEEP = 5, FRESH = 20000;                 // ms: houses fall, others are raised
  function* read(x, z, r) {
    const key = Math.round(x / 60) + "," + Math.round(z / 60) + "," + Math.round(r / 40), old = KEPT.get(key);
    if (old && now() - old.at < FRESH && now() >= old.at) { KEPT.delete(key); KEPT.set(key, old); return old; }
    const A = CBZ.city && CBZ.city.arena || {}, R = r * 1.9;
    const G = CBZ.cityGroundHeightAt || function () { return 0; }, y0 = safe(function () { return +G(x, z); }, 0);
    const Q = { at: now(), x: x, z: z, R: R, y0: y0, n: PHONE() ? 11 : 16, hs: [], cells: [], roads: [], boxes: [] };
    const n = Q.n, s = 2 * R / n;
    for (let j = 0; j <= n; j++) { if (j % 3 === 2) yield; for (let i = 0; i <= n; i++) Q.hs.push(safe(function () { return +G(x - R + i * s, z - R + j * s) - y0; }, 0)); }
    const wet = CBZ.cityWaterAt, bio = CBZ.cityBiomeAt;
    for (let j = 0; j < n; j++) { if (j % 2 === 0) yield; for (let i = 0; i < n; i++) {
      const cx = x - R + (i + 0.5) * s, cz = z - R + (j + 0.5) * s, w = !!safe(function () { return wet && wet(cx, cz); }, false), h = Q.hs[j * (n + 1) + i] + y0;
      Q.cells.push({ i: i, j: j, w: w, c: w ? SEA : soilOf(bio ? safe(function () { return bio(cx, cz); }, "") : "", h) });
    } }
    yield;
    const add = function (ax, az, bx, bz, w, hw) {
      // (only what lies in the picture, and in pieces: a highway is three kilometres long)
      const L = Math.hypot(bx - ax, bz - az); if (!(L > 1)) return;
      const ux = (bx - ax) / L, uz = (bz - az) / L, t = (x - ax) * ux + (z - az) * uz, off = Math.abs((x - ax) * -uz + (z - az) * ux);
      if (off > R + w) return;
      const h = Math.sqrt(Math.max(0, (R + w) * (R + w) - off * off)), t0 = Math.max(0, t - h), t1 = Math.min(L, t + h); if (t1 - t0 < 2) return;
      const k = Math.max(1, Math.ceil((t1 - t0) / 90));
      for (let i = 0; i < k; i++) { const p = t0 + (t1 - t0) * i / k, q = t0 + (t1 - t0) * (i + 1) / k; Q.roads.push([ax + ux * p, az + uz * p, ax + ux * q, az + uz * q, w, hw]); }
    };
    for (const e of A.roads || []) {
      if (!e) continue;
      const w = e.w || A.ROAD || 12, hw = e.district === "highway" || !!e.avenue;
      if (e.ax != null) add(e.ax, e.az, e.bx, e.bz, w, hw);
      else { const l = (e.len || 0) / 2; if (e.vertical) add(e.x, e.z - l, e.x, e.z + l, w, hw); else add(e.x - l, e.z, e.x + l, e.z, w, hw); }
    }
    yield;
    const seen = new Set();
    const box = function (bx, bz, w, d, h, col, rot, roof) {
      if (!(w > 1 && d > 1 && h > 1) || Math.abs(bx - x) > R || Math.abs(bz - z) > R) return;
      const k = Math.round(bx / 4) * 131071 + Math.round(bz / 4); if (seen.has(k)) return; seen.add(k);
      Q.boxes.push({ x: bx, z: bz, w: w, d: d, h: h, y: lie(Q, bx, bz), c: rgb(typeof col === "number" ? col : 0xa9a49a), s: Math.sin(rot || 0), k: Math.cos(rot || 0), roof: roof === "gable" || roof === "hip" ? 1 : 0, q: (k >>> 0) % 97 });
    };
    for (const b of A.root && A.root.userData && A.root.userData.shells || []) {
      const g = b && b.group; if (!b || b.park || g && (g._cbzCutShell || g.userData && g.userData.demolished)) continue;
      box(b.ox, b.oz, +b.w, +b.d, +b.h, b.skin && b.skin.hex != null ? b.skin.hex : b.wallColor, g && g.rotation ? g.rotation.y : 0, b.roofKind || b.roof || (b.isHouse ? "gable" : ""));
    }
    yield; let far = 0;
    for (const e of safe(function () { return CBZ.metroBuiltRecords(); }, null) || []) if ((++far & 1023) === 0 && (yield), e && !e.gone && !e.held && !(e.lot && e.lot.demolished)) box(e.x, e.z, +e.w, +e.d, e.fab ? +e.fab.h : 7, e.fab ? e.fab.wall : null, 0, e.fab && e.fab.roof);
    // the nearest hundred and forty are the picture; a phone draws ninety
    const M = PHONE() ? 90 : 140; yield;
    if (Q.boxes.length > M) { Q.boxes.sort(function (a, b) { return Math.hypot(a.x - x, a.z - z) - a.h * 2 - Math.hypot(b.x - x, b.z - z) + b.h * 2; }); Q.boxes.length = M; }
    KEPT.set(key, Q); while (KEPT.size > KEEP) KEPT.delete(KEPT.keys().next().value);
    return Q;
  }
  // the road nearest to a point of it: { x, z } on it, az where one stands to look down it. null: there is none
  function road(Q, x, z) {
    let b = null, bd = 60;
    for (const e of Q.roads) { const L = Math.hypot(e[2] - e[0], e[3] - e[1]) || 1, ux = (e[2] - e[0]) / L, uz = (e[3] - e[1]) / L, t = Math.max(0, Math.min(L, (x - e[0]) * ux + (z - e[1]) * uz)), px = e[0] + ux * t, pz = e[1] + uz * t, d = Math.hypot(px - x, pz - z); if (d < bd) { bd = d; b = { x: px, z: pz, az: Math.atan2(ux, uz) }; } }
    return b;
  }
  function lie(Q, x, z) {
    const n = Q.n, s = 2 * Q.R / n, u = Math.max(0, Math.min(n - 0.001, (x - Q.x + Q.R) / s)), v = Math.max(0, Math.min(n - 0.001, (z - Q.z + Q.R) / s)), i = u | 0, j = v | 0, a = u - i, b = v - j, H = Q.hs, m = n + 1;
    return (H[j * m + i] * (1 - a) + H[j * m + i + 1] * a) * (1 - b) + (H[(j + 1) * m + i] * (1 - a) + H[(j + 1) * m + i + 1] * a) * b;
  }

  // ---------------------------------------------------------------- the eye
  // (one a picture: two may be under way at once, the television's and the telephone's)
  const eye = function () { return { ex: 0, ey: 0, ez: 0, r: [1, 0, 0], u: [0, 1, 0], f: [0, 0, 1], k: 1, cx: 0, cy: 0, Q: null }; }; let V = eye();
  function look(o, X, Y, W, H, Q) {
    const h = o.h != null ? o.h : o.r * 0.95, D = o.dist != null ? o.dist : o.r * 1.5, az = o.az || 0;
    V.ex = o.x + Math.sin(az) * D; V.ez = o.z + Math.cos(az) * D; V.ey = h; V.Q = Q;
    let fx = o.x - V.ex, fy = lie(Q, o.x, o.z) - V.ey, fz = o.z - V.ez; const l = Math.hypot(fx, fy, fz); fx /= l; fy /= l; fz /= l;
    const q = Math.hypot(fx, fz) || 1;
    V.f = [fx, fy, fz]; V.r = [-fz / q, 0, fx / q]; V.u = [-fy * fx / q, q, -fy * fz / q];
    V.k = W / (2 * (o.r / l) * 1.04); V.cx = X + W / 2; V.cy = Y + H / 2;
  }
  const NEAR = 6, P = [0, 0, 0];
  function pt(x, y, z) {
    const a = x - V.ex, b = y - V.ey, c = z - V.ez, d = a * V.f[0] + b * V.f[1] + c * V.f[2];
    P[2] = d; if (d < NEAR) return false;
    P[0] = V.cx + (a * V.r[0] + c * V.r[2]) * V.k / d; P[1] = V.cy - (a * V.u[0] + b * V.u[1] + c * V.u[2]) * V.k / d; return true;
  }
  function poly(c, L) { for (let i = 0; i < L.length; i += 3) { if (!pt(L[i], L[i + 1], L[i + 2])) return false; L[i] = P[0]; L[i + 1] = P[1]; } c.moveTo(L[0], L[1]); for (let i = 3; i < L.length; i += 3) c.lineTo(L[i], L[i + 1]); c.closePath(); return true; }

  function hourLight() { const n = CBZ.nightAmount; if (n != null) return 1 - Math.max(0, Math.min(1, n)); const h = CBZ.citySunHour ? +CBZ.citySunHour() : 12; return h < 5 || h > 21 ? 0 : h < 7 ? (h - 5) / 2 : h > 19 ? (21 - h) / 2 : 1; }

  function paint(c, X, Y, W, H, o) { const it = strokes(c, X, Y, W, H, o); let q = it.next(); while (!q.done) q = it.next(); return q.value; }
  function* strokes(c, X, Y, W, H, o) {
    const mine = eye(), Q = yield* read(o.x, o.z, o.r || 150), ir = !!o.ir, day = o.light != null ? o.light : hourLight(), t = o.t || 0;
    // the light on a thing: by day as it is, at night blue and little; in the heat camera its warmth
    const lit = function (col, k, warm) {
      if (ir) { const g = 38 + (warm || 0) * 190 + (col[0] * 0.3 + col[1] * 0.5 + col[2] * 0.2) * 0.2 * k; return "rgb(" + (g | 0) + "," + (g | 0) + "," + ((g * 1.02) | 0) + ")"; }
      const nt = [col[0] * 0.16, col[1] * 0.2, col[2] * 0.32]; return css(mix(nt, col, day), k);
    };
    V = mine; look(o, X, Y, W, H, Q);
    c.save(); c.beginPath(); c.rect(X, Y, W, H); c.clip();
    c.fillStyle = lit(SOIL.wilds, 0.9); c.fillRect(X, Y, W, H);
    // from low down one sees the sky over the far end of the place
    pt(V.ex + V.f[0] * 1e5, V.ey, V.ez + V.f[2] * 1e5); const top = P[1] - Y, low = top > 2;
    if (low) { const g = c.createLinearGradient(0, Y, 0, Y + top); g.addColorStop(0, ir ? "rgb(16,16,17)" : css(mix([8, 11, 24], [96, 146, 196], day), 1)); g.addColorStop(1, ir ? "rgb(34,34,35)" : css(mix([34, 38, 58], [210, 222, 230], day), 1)); c.fillStyle = g; c.fillRect(X, Y, W, Math.min(H, top + 1)); }
    // the ground, cell by cell, those of one colour in one go
    const n = Q.n, s = 2 * Q.R / n, m = n + 1, by = new Map();
    for (const q of Q.cells) {
      const a = Q.hs[q.j * m + q.i], b = Q.hs[q.j * m + q.i + 1], d = Q.hs[(q.j + 1) * m + q.i], sh = q.w ? 1 : Math.max(0.72, Math.min(1.2, 1 + (a - b) * 0.012 + (d - a) * 0.008)), k = lit(q.c, Math.round(sh * 16) / 16, q.w ? 0.02 : 0.1);
      if (!by.has(k)) by.set(k, []); by.get(k).push(q);
    }
    by.forEach(function (L, k) {
      c.fillStyle = k; c.strokeStyle = k; c.lineWidth = 1; c.beginPath();
      for (const q of L) { const x = Q.x - Q.R + q.i * s, z = Q.z - Q.R + q.j * s, i = q.j * m + q.i; poly(c, [x, Q.hs[i], z, x + s, Q.hs[i + 1], z, x + s, Q.hs[i + m + 1], z + s, x, Q.hs[i + m], z + s]); }
      c.fill(); c.stroke();
    });
    yield; V = mine;
    // the roads: the bed first, all of it, then the lines on it
    const bed = function (grow, col, only) { c.fillStyle = col; c.beginPath(); for (const e of Q.roads) { if (only && !e[5]) continue; const L = Math.hypot(e[2] - e[0], e[3] - e[1]), nx = -(e[3] - e[1]) / L * (e[4] / 2 + grow), nz = (e[2] - e[0]) / L * (e[4] / 2 + grow), a = lie(Q, e[0], e[1]) + 0.2, b = lie(Q, e[2], e[3]) + 0.2; poly(c, [e[0] + nx, a, e[1] + nz, e[2] + nx, b, e[3] + nz, e[2] - nx, b, e[3] - nz, e[0] - nx, a, e[1] - nz]); } c.fill(); };
    bed(2.2, lit([158, 156, 148], 1, 0.16)); bed(0, lit([84, 86, 90], 1, 0.3)); yield; V = mine;
    c.strokeStyle = ir ? "rgba(150,150,150,.5)" : css([232, 208, 120], 0.35 + 0.65 * day, 0.75); c.lineWidth = 1; c.beginPath();
    for (const e of Q.roads) { const L = Math.hypot(e[2] - e[0], e[3] - e[1]), k = Math.max(1, Math.min(16, Math.round(L / 9))); for (let i = 0; i < k; i++) { const a = (i + 0.2) / k, b = (i + 0.7) / k, x1 = e[0] + (e[2] - e[0]) * a, z1 = e[1] + (e[3] - e[1]) * a, x2 = e[0] + (e[2] - e[0]) * b, z2 = e[1] + (e[3] - e[1]) * b; if (!pt(x1, lie(Q, x1, z1) + 0.3, z1)) continue; const px = P[0], py = P[1]; if (!pt(x2, lie(Q, x2, z2) + 0.3, z2)) continue; c.moveTo(px, py); c.lineTo(P[0], P[1]); } }
    c.stroke();
    // (the haze over the far end of it, behind what stands before it)
    if (!ir && low) { const h = H * 0.16, y = Y + top - h * 0.45, a = css(mix([34, 38, 58], [210, 222, 230], day), 1, 0), g = c.createLinearGradient(0, y, 0, y + h); g.addColorStop(0, a); g.addColorStop(0.45, css(mix([34, 38, 58], [210, 222, 230], day), 1, 0.55)); g.addColorStop(1, a); c.fillStyle = g; c.fillRect(X, y, W, h); }
    yield; V = mine;
    // everything that stands up, from the back to the front
    const L = [];
    for (const b of Q.boxes) if (pt(b.x, b.y + b.h / 2, b.z)) L.push([P[2], 0, b]);
    const near = function (p) { return p && Math.abs(p.x - o.x) < Q.R && Math.abs(p.z - o.z) < Q.R; };
    if (o.live !== false) {
      let k = 0;
      for (const v of CBZ.cityCars || []) { const p = v && (v.pos || v.group && v.group.position); if (!v || !near(p) || v._inHangar || ++k > 70) continue; if (pt(p.x, lie(Q, p.x, p.z) + 1, p.z)) L.push([P[2], 1, v]); }
      k = 0;
      for (const q of [CBZ.cityPeds, CBZ.cityCops]) for (const v of q || []) { if (!v || !v.pos || !near(v.pos) || v.inCar || v._cbzSeat || ++k > 80) continue; if (pt(v.pos.x, lie(Q, v.pos.x, v.pos.z) + 1, v.pos.z)) L.push([P[2], 2, v]); }
      const y = CBZ.player; if (y && y.pos && near(y.pos) && !y.driving && !y._aircraft && !(CBZ.playerIndoors && safe(function () { return CBZ.playerIndoors(); }, false)) && pt(y.pos.x, lie(Q, y.pos.x, y.pos.z) + 1, y.pos.z)) L.push([P[2], 2, y]);
    }
    for (const q of o.smoke || []) if (pt(q.x, lie(Q, q.x, q.z) + 2, q.z)) L.push([P[2] - 6, 3, q]);
    L.sort(function (a, b) { return b[0] - a[0]; });
    // (a fire burns behind the house that stands before it; its smoke stands over all of them)
    let n8 = 0;
    for (const e of L) { if ((++n8 & 7) === 0) { yield; V = mine; } if (e[1] === 0) house(c, e[2], lit, ir, day); else if (e[1] === 1) car(c, Q, e[2], lit, ir, day, t); else if (e[1] === 2) man(c, Q, e[2], ir, day); else flames(c, Q, e[2], ir, t); }
    yield; V = mine;
    for (const e of L) if (e[1] === 3) smoke(c, Q, e[2], ir, t);
    if (o.beam && !ir && day < 0.5) { const b = o.beam; if (pt(b.x, lie(Q, b.x, b.z) + 0.3, b.z)) { const r = 13 * V.k / P[2], g = c.createRadialGradient(P[0], P[1], 1, P[0], P[1], r); g.addColorStop(0, "rgba(255,250,225,.55)"); g.addColorStop(0.7, "rgba(255,248,215,.32)"); g.addColorStop(1, "rgba(255,248,215,0)"); c.save(); c.globalCompositeOperation = "lighter"; c.translate(0, P[1] * 0.42); c.scale(1, 0.58); c.fillStyle = g; c.beginPath(); c.arc(P[0], P[1], r, 0, 6.2832); c.fill(); c.restore(); } }
    // the air between: haze on what is far, and the dark at the edges of a long lens
    if (!ir && !low) { const g = c.createLinearGradient(0, Y, 0, Y + H * 0.45); g.addColorStop(0, css(mix([20, 28, 44], [206, 218, 228], day), 1, 0.5)); g.addColorStop(1, css(mix([20, 28, 44], [206, 218, 228], day), 1, 0)); c.fillStyle = g; c.fillRect(X, Y, W, H * 0.45); }
    const v = c.createRadialGradient(X + W / 2, Y + H / 2, H * 0.45, X + W / 2, Y + H / 2, W * 0.66); v.addColorStop(0, "rgba(0,0,0,0)"); v.addColorStop(1, ir ? "rgba(0,0,0,.6)" : "rgba(0,0,0,.36)"); c.fillStyle = v; c.fillRect(X, Y, W, H);
    c.restore();
    return Q;
  }

  const CORNER = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  function house(c, b, lit, ir, day) {
    const q = CORNER.map(function (e) { const lx = e[0] * b.w / 2, lz = e[1] * b.d / 2; return [b.x + lx * b.k + lz * b.s, b.z - lx * b.s + lz * b.k]; }), y = b.y, top = y + b.h;
    // its shadow lies to the north-east by day
    if (!ir && day > 0.3) { c.fillStyle = "rgba(10,14,22," + (0.26 * day).toFixed(2) + ")"; c.beginPath(); const sx = Math.min(30, b.h * 0.7), sz = -Math.min(18, b.h * 0.42); poly(c, [q[0][0], y + 0.3, q[0][1], q[0][0] + sx, y + 0.3, q[0][1] + sz, q[1][0] + sx, y + 0.3, q[1][1] + sz, q[2][0] + sx, y + 0.3, q[2][1] + sz, q[2][0], y + 0.3, q[2][1]]); c.fill(); }
    for (let i = 0; i < 4; i++) {
      const a = q[i], e = q[(i + 1) % 4], nx = e[1] - a[1], nz = -(e[0] - a[0]); if (nx * (V.ex - a[0]) + nz * (V.ez - a[1]) <= 0) continue;      // (its back)
      const l = Math.hypot(nx, nz) || 1, k = 0.62 + 0.3 * Math.max(0, (nx * -0.55 + nz * 0.83) / l);
      c.fillStyle = lit(b.c, k, 0.3); c.beginPath(); if (!poly(c, [a[0], y, a[1], e[0], y, e[1], e[0], top, e[1], a[0], top, a[1]])) continue; c.fill();
      // its windows: a row to a storey, those of whoever is up lit after dark
      if (!pt((a[0] + e[0]) / 2, top, (a[1] + e[1]) / 2)) continue; const px = V.k / P[2]; if (px * 3 < 3.4) continue;
      const st = Math.max(1, Math.min(9, Math.round(b.h / 3.2))), nw = Math.max(1, Math.min(7, Math.round(l / 3.6)));
      const dark = [], warm = [];
      for (let j = 0; j < st; j++) for (let w = 0; w < nw; w++) { const u0 = (w + 0.26) / nw, u1 = (w + 0.74) / nw, y1 = y + (j + 0.3) * b.h / st, y2 = y + (j + 0.76) * b.h / st; ((b.q * 7 + j * 13 + w * 29 + i * 5) % 10 < 4 ? warm : dark).push([a[0] + (e[0] - a[0]) * u0, y1, a[1] + (e[1] - a[1]) * u0, a[0] + (e[0] - a[0]) * u1, y1, a[1] + (e[1] - a[1]) * u1, a[0] + (e[0] - a[0]) * u1, y2, a[1] + (e[1] - a[1]) * u1, a[0] + (e[0] - a[0]) * u0, y2, a[1] + (e[1] - a[1]) * u0]); }
      c.fillStyle = ir ? "rgb(104,104,106)" : lit([62, 78, 94], 0.9); c.beginPath(); for (const w of dark) poly(c, w); c.fill();
      c.fillStyle = ir ? "rgb(168,168,170)" : day < 0.45 ? "rgb(255," + (206 + b.q % 20) + ",138)" : lit([72, 90, 108], 0.9); c.beginPath(); for (const w of warm) poly(c, w); c.fill();
    }
    if (b.roof) {
      // two slopes and the ridge along the longer side
      const lon = b.w >= b.d, r = Math.min(b.w, b.d) * 0.32, A0 = lon ? [q[0], q[3]] : [q[0], q[1]], B0 = lon ? [q[1], q[2]] : [q[3], q[2]], g0 = [(A0[0][0] + A0[1][0]) / 2, (A0[0][1] + A0[1][1]) / 2], g1 = [(B0[0][0] + B0[1][0]) / 2, (B0[0][1] + B0[1][1]) / 2], tile = mix(b.c, [104, 72, 58], 0.62);
      const S = [[A0[0], B0[0], 0.8], [A0[1], B0[1], 1.04]].sort(function (p, k) { return Math.hypot(k[0][0] - V.ex, k[0][1] - V.ez) - Math.hypot(p[0][0] - V.ex, p[0][1] - V.ez); });
      for (const e of [[A0, g0], [B0, g1]]) { c.fillStyle = lit(b.c, 0.78, 0.3); c.beginPath(); if (poly(c, [e[0][0][0], top, e[0][0][1], e[0][1][0], top, e[0][1][1], e[1][0], top + r, e[1][1]])) c.fill(); }
      for (const e of S) { c.fillStyle = lit(tile, e[2], 0.22); c.beginPath(); if (poly(c, [e[0][0], top, e[0][1], e[1][0], top, e[1][1], g1[0], top + r, g1[1], g0[0], top + r, g0[1]])) c.fill(); }
      return;
    }
    c.fillStyle = lit(mix(b.c, [150, 150, 148], 0.5), 1.02, 0.2); c.beginPath(); if (poly(c, [q[0][0], top, q[0][1], q[1][0], top, q[1][1], q[2][0], top, q[2][1], q[3][0], top, q[3][1]])) c.fill();
    // what stands on a flat roof
    if (b.w > 9 && b.d > 9) { const hx = b.w * 0.14, hz = b.d * 0.12, ox = ((b.q % 5) - 2) * b.w * 0.09, oz = ((b.q % 7) - 3) * b.d * 0.07, w = function (lx, lz) { return [b.x + (lx + ox) * b.k + (lz + oz) * b.s, b.z - (lx + ox) * b.s + (lz + oz) * b.k]; }, r = [w(-hx, -hz), w(hx, -hz), w(hx, hz), w(-hx, hz)]; c.fillStyle = lit([120, 122, 124], 0.7, 0.6); c.beginPath(); poly(c, [r[0][0], top, r[0][1], r[1][0], top, r[1][1], r[2][0], top, r[2][1], r[3][0], top, r[3][1]]); c.fill(); c.fillStyle = lit([176, 178, 180], 1, 0.5); c.beginPath(); poly(c, [r[0][0], top + 1.8, r[0][1], r[1][0], top + 1.8, r[1][1], r[2][0], top + 1.8, r[2][1], r[3][0], top + 1.8, r[3][1]]); c.fill(); }
  }
  function lawCar(v) { return !!(v.police || v.isPolice || v.cop || v._crewIn != null && v.police || /police|sheriff|cruiser/i.test(String(v.model && (v.model.name || v.model.id) || v.kind || ""))); }
  function car(c, Q, v, lit, ir, day, t) {
    const p = v.pos || v.group.position, y = lie(Q, p.x, p.z) + 0.25, a = v.group ? v.group.rotation.y : v.heading || 0, sn = Math.sin(a), cs = Math.cos(a), D = v.dims || {}, hl = Math.max(1.8, Math.min(6, (+D.l || +D.len || 4.6) / 2)), hw = Math.max(0.8, Math.min(1.5, (+D.w || 2) / 2)), moving = Math.abs(v.v || 0) > 1.2, his = v.player || CBZ.player && CBZ.player._vehicle === v, law = lawCar(v);
    const at = function (f, s) { return [p.x + sn * f + cs * s, p.z + cs * f - sn * s]; };
    const col = law ? [234, 236, 240] : rgb(typeof v.color === "number" ? v.color : v.group && v.group.userData && v.group.userData.paintHex || 0x8a9098);
    const slab = function (f0, f1, s, y1, fill) { const A = at(f0, -s), B = at(f1, -s), E = at(f1, s), G = at(f0, s); c.fillStyle = fill; c.beginPath(); if (poly(c, [A[0], y1, A[1], B[0], y1, B[1], E[0], y1, E[1], G[0], y1, G[1]])) c.fill(); };
    if (!ir && day > 0.3) slab(-hl - 0.2, hl + 0.2, hw + 0.7, y, "rgba(8,10,16,.4)");
    slab(-hl, hl, hw, y + 0.55, lit(col, 0.66, moving ? 0.5 : 0.24)); slab(-hl, hl, hw, y + 0.95, lit(col, 1, moving ? 0.62 : 0.28));
    slab(-hl * 0.55, hl * 0.32, hw * 0.86, y + 1.45, ir ? lit(col, 1, moving ? 0.8 : 0.3) : lit([44, 54, 66], 1)); slab(-hl * 0.4, hl * 0.12, hw * 0.78, y + 1.52, lit(col, 1.08, moving ? 0.7 : 0.3));
    if (ir && moving) slab(hl * 0.35, hl * 0.96, hw * 0.8, y + 1, "rgb(255,255,255)");                               // (the engine under its bonnet)
    if (!ir && day < 0.5 && (moving || his)) {
      const f = at(hl + 9, 0); if (pt(f[0], y + 0.1, f[1])) { const r = 8.5 * V.k / P[2], g = c.createRadialGradient(P[0], P[1], 0, P[0], P[1], r); g.addColorStop(0, "rgba(255,244,206,.5)"); g.addColorStop(1, "rgba(255,244,206,0)"); c.fillStyle = g; c.beginPath(); c.arc(P[0], P[1], r, 0, 6.2832); c.fill(); }
      for (const s of [-0.7, 0.7]) { const h = at(hl, s * hw), b = at(-hl, s * hw); if (pt(h[0], y + 0.8, h[1])) { c.fillStyle = "#fffbe8"; c.fillRect(P[0] - 1, P[1] - 1, 2.4, 2.4); } if (pt(b[0], y + 0.8, b[1])) { c.fillStyle = "#ff3a2c"; c.fillRect(P[0] - 1, P[1] - 1, 2.2, 2.2); } }
    }
    if (law && ((v.siren || 0) > 0 || CBZ.game && CBZ.game.wanted > 0) && pt(p.x, y + 1.9, p.z)) {
      const on = Math.floor(t * 5) & 1, r = Math.max(3, Math.min(26, 5.5 * V.k / P[2])); for (const s of [0, 1]) { const g = c.createRadialGradient(P[0] + (s ? 2 : -2), P[1], 0, P[0] + (s ? 2 : -2), P[1], r); const k = ir ? "255,255,255" : s ? "60,110,255" : "255,50,50", al = (s === on ? 0.95 : 0.12); g.addColorStop(0, "rgba(" + k + "," + al + ")"); g.addColorStop(1, "rgba(" + k + ",0)"); c.fillStyle = g; c.beginPath(); c.arc(P[0] + (s ? 2 : -2), P[1], r, 0, 6.2832); c.fill(); }
    }
  }
  function man(c, Q, v, ir, day) {
    const p = v.pos, y = lie(Q, p.x, p.z), down = v.dead || v.ko > 0; if (!pt(p.x, y + (down ? 0.3 : 0.9), p.z)) return; const h = 1.8 * V.k / P[2], w = Math.max(1.6, h * 0.42), x = P[0], q = P[1];
    if (ir) { c.fillStyle = v.dead ? "rgb(196,196,198)" : "#fff"; c.beginPath(); c.ellipse(x, q, down ? h * 0.55 : w * 0.6, down ? w * 0.4 : Math.max(1.6, h * 0.5), 0, 0, 6.2832); c.fill(); return; }
    const law = v.kind === "cop", col = law ? [40, 52, 86] : rgb(v.char && v.char.skinSlots && v.char.skinSlots.torso && v.char.skinSlots.torso[0] && v.char.skinSlots.torso[0].material && v.char.skinSlots.torso[0].material.color ? v.char.skinSlots.torso[0].material.color.getHex() : 0x6a5f58), k = 0.3 + 0.7 * day;
    if (day > 0.3) { c.fillStyle = "rgba(8,10,16,.35)"; c.beginPath(); c.ellipse(x + w * 0.6, q + h * 0.45, w * 0.9, w * 0.35, 0, 0, 6.2832); c.fill(); }
    c.fillStyle = css(col, k); if (down) c.fillRect(x - h * 0.5, q - w * 0.3, h, w * 0.6); else { c.fillRect(x - w / 2, q - h * 0.28, w, h * 0.72); c.fillStyle = css(rgb(v.char && v.char.skinTone || 0xc99a74), k); c.beginPath(); c.arc(x, q - h * 0.4, Math.max(0.9, w * 0.4), 0, 6.2832); c.fill(); }
  }
  function flames(c, Q, s, ir, t) {
    const y = lie(Q, s.x, s.z), k = s.k || 1; if (!pt(s.x, y + 1.5, s.z)) return;
    const u = V.k / P[2], x = P[0], z = P[1];
    for (let i = 0; i < 5; i++) { const f = 0.7 + 0.3 * Math.sin(t * (9 + i) + i * 2.1), r = (3.4 - i * 0.3) * u * k * f, g = c.createRadialGradient(x + (i - 2) * 1.5 * u * k, z, 0, x + (i - 2) * 1.5 * u * k, z, r * 1.7); g.addColorStop(0, ir ? "rgba(255,255,255,1)" : "rgba(255,236,170,.95)"); g.addColorStop(0.45, ir ? "rgba(255,255,255,.75)" : "rgba(255,130,34,.75)"); g.addColorStop(1, ir ? "rgba(255,255,255,0)" : "rgba(255,70,10,0)"); c.fillStyle = g; c.beginPath(); c.arc(x + (i - 2) * 1.5 * u * k, z, r * 1.7, 0, 6.2832); c.fill(); }
  }
  function smoke(c, Q, s, ir, t) {
    const y = lie(Q, s.x, s.z), k = s.k || 1; if (!pt(s.x, y + 3, s.z)) return;
    const u = V.k / P[2], x = P[0], z = P[1];
    for (let i = 0; i < 9; i++) { const f = (t * 0.22 + i / 9) % 1, r = (3.4 + f * 15) * u * k, dx = (f * f * 34 + Math.sin(i * 2.4 + t * 0.6) * 2.4) * u * k, dy = -(2 + f * 58) * u * k, a = 0.8 * (1 - f * f) * Math.min(1, f * 6 + 0.25), g = c.createRadialGradient(x + dx, z + dy, 0, x + dx, z + dy, r); const q = ir ? "120,120,122" : "52,48,46"; g.addColorStop(0, "rgba(" + q + "," + a.toFixed(3) + ")"); g.addColorStop(0.6, "rgba(" + q + "," + (a * 0.7).toFixed(3) + ")"); g.addColorStop(1, "rgba(" + q + ",0)"); c.fillStyle = g; c.beginPath(); c.arc(x + dx, z + dy, r, 0, 6.2832); c.fill(); }
  }

  CBZ.aerial = {
    paint: paint, strokes: strokes, read: read, road: road, find: find, within: within, name: nameAt, locate, landmarks, places: places, light: hourLight,
    spot: function (x, z, y) { return V.Q && pt(x, lie(V.Q, x, z) + (y || 0), z) ? [P[0], P[1], P[2], V.k / P[2]] : null; },
    forget: function () { KEPT.clear(); },
  };
})();
