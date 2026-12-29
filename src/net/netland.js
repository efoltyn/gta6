/* ============================================================
   net/netland.js — LAND BETWEEN PLAYERS.

   A lot has one owner in a room. What he builds on it stands on everybody's screen: the houses while they go up and when
   they stand (city/homes.js), every wall with its wire, its cracks and its holes (city/walls.js), the gates. Anybody can
   break in, with a truck or with a charge; the owner's machine keeps the book of what is left and says so.

     buy      the first one has it: the host keeps the list, whoever is second gets his money back
     visit    two come with the same lot out of their own worlds: the host's (or who came first) stands in this room, the
              other's is put by, deed, house and walls, and is where he left it when he goes home
     build    said once a beat, a whole lot at a time to whoever comes in
     break    a charge goes off on every machine (net/netseen.js); what a car or a gun does is told to the owner, and the
              owner tells what is left: hit points, a hole, or nothing
     sell     what stands there stays, and the lot is for sale again

   Owners keep their own land with them (city/plots.js stamps it in the character), so it comes back with them.

   {e:"land", op:"all"|"gone"|"no"|"ask"|"home"|"raze"|"at"|"put"|"off"|"st"|"dmg", k: lot, ..}
   LOAD: after net.js, city/plots.js, city/homes.js, city/walls.js, city/compoundkit.js, city/zillow.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = window.CBZ, net = CBZ && CBZ.net; if (!net || !net.onEv || CBZ.netLand) return;
  const g = CBZ.game, P = CBZ.cityPlots, H = CBZ.homes, B = CBZ.building, W = CBZ.walls, Z = CBZ.cityZillow; if (!P || !H || !B || !W || !Z) return;
  const safe = function (f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { console.error("[netland]", e); return d; } };
  const r2 = function (v) { return Math.round((+v || 0) * 100) / 100; }, num = function (v, a, b) { return Math.max(a, Math.min(b, +v || 0)); };
  const live = function () { return net.active && g.mode === "city" && P.ready(); };
  const KEY = /^plot:-?\d{1,6},-?\d{1,6}$/, key = function (lot) { return "plot:" + Math.round(lot.cx) + "," + Math.round(lot.cz); };
  const nameOf = function (id) { const p = net.players.get(id); return (p && p.name) || "Another player"; };
  const usd = function (n) { return "$" + Math.round(n).toLocaleString("en-US"); };
  const HELD = new Map();                                          // lot key -> { id, n }: whose it is, somebody else's
  let hearing = 0, told = "";                                      // (inside another's word: nothing of it is said again)
  const say = function (op, o) { net.sendEv(Object.assign({ e: "land", op: op }, o)); };

  // ================================================================ a lot, whole
  const mine = function (k) { return P.byId(k); };
  const at = function (p) { return [p.gridPos.gx, p.gridPos.gy, p.gridPos.gz, p.rot]; };
  const hole = function (p) { const h = p._holed && p.contents && p.contents.hole; return Array.isArray(h) ? h : 0; };
  function pieces(k) { const L = []; CBZ.pieces.forEach(function (p) { if (p.alive && p.grid && p.grid.id === k && p.gridPos && B.isBuilt(p.id)) L.push(p); }); return L; }
  // { kind: [[gx, gy, gz, rot, y, share of its hit points, hole], ..] }
  function pack(L) { const o = {}; for (const p of L) { const h = hole(p), a = at(p).concat(r2(p.pos.y), r2(p.hp / (p.maxHp || 1))); if (h) a.push(h); (o[p.kind] || (o[p.kind] = [])).push(a); } return o; }
  const row = function (q) { const o = { id: q.id, k: q.k, x: q.x, z: q.z, s: q.s, p: r2(q.p), c: q.c }; for (const f of ["st", "sz", "v"]) if (q[f] != null) o[f] = q[f]; return o; };
  const grid = function (L) { const p = L[0]; return p ? [r2(p.grid.ox), r2(p.grid.oz), r2(p.grid.oy)] : 0; };
  function whole(plot, to) { const L = pieces(plot.id); say("all", { k: plot.id, n: plot.name, c: plot.cleared ? 1 : 0, h: H.of(plot.lot).map(row), g: grid(L), w: pack(L), to: to }); }

  // ================================================================ taking in what another has
  const spec = function (q) {
    if (!q || typeof q.id !== "string" || !/^[\w,.-]{1,40}$/.test(q.id) || !H.catalog[q.k]) return null;
    const s = H.spec({ k: q.k, st: q.st, sz: q.sz, v: q.v, s: q.s, x: num(q.x, -200, 200), z: num(q.z, -200, 200) }); if (!s) return null; s.id = q.id; s.p = num(q.p, 0, 1); s.c = num(q.c, 0, 1e8); return s;
  };
  const book = function (k) { const D = P.dataOf(k, true); D.net = 1; return D; };
  function set(k, G, kind, a) {
    if (!Array.isArray(a) || !G || typeof kind !== "string" || !B.defFor(kind, { id: k })) return null; const N = a.map(Number); if (N.slice(0, 6).some(function (v) { return !isFinite(v); })) return null;
    const gr = { id: k, ox: +G[0], oz: +G[1], oy: +G[2] }, was = B.occupantAt(kind, N[0], N[1], N[2], N[3], gr); let p = was != null ? CBZ.pieces.get(was) : null;
    if (p && p.kind !== kind) { B.remove(p.id); p = null; }
    if (!p) p = B.place(kind, N[0], N[1], N[2], N[3], { skipValidity: true, ownerId: "net", hp: 1, grid: gr, y: N[4], replay: true }); if (!p) return null;
    state(p, N[5], a[6]); return p;
  }
  function state(p, f, h) { p.hp = Math.max(1, num(f, 0, 1) * (p.maxHp || 1)); if (Array.isArray(h) && !p._holed && W.is(p.kind)) safe(function () { W.open(p, h.map(Number), true); }); if (CBZ.structDamage.repair) CBZ.structDamage.repair(p.id, 0.001); }
  function take(m) {
    const k = m.k, D = book(k); hearing++;
    try {
      const L = (Array.isArray(m.h) ? m.h : []).slice(0, 24).map(spec).filter(Boolean), old = D.homes || []; for (const q of L) { const w = old.find(function (o) { return o.id === q.id; }); if (w && w.p < 1 && q.p < 1) q.p = Math.max(q.p, w.p); }
      // (a house that stands keeps its row: it is the row the walls were raised from)
      D.homes = L.map(function (q) { const w = old.find(function (o) { return o.id === q.id; }); return w ? Object.assign(w, { p: Math.max(w.p, q.p) }) : q; });
      if (m.c && H.lotOf) { const l = H.lotOf(k); if (l && l.building && !l.demolished && !l.isLandParcel && CBZ.cityDemolition && !(l.building.park)) safe(function () { CBZ.cityDemolition.destroy(l, { quiet: true, silent: true, held: true, at: (CBZ.paceTime ? CBZ.paceTime() : 1) - 1 }); }); }
      const keep = new Set(); let n = 0; if (m.w && typeof m.w === "object" && Array.isArray(m.g)) for (const kind in m.w) if (Array.isArray(m.w[kind])) for (const a of m.w[kind]) { if (++n > 900) break; const p = set(k, m.g, kind, a); if (p) keep.add(p.id); }
      for (const p of pieces(k)) if (!keep.has(p.id)) B.remove(p.id);
    } finally { hearing--; }
  }

  // ================================================================ whose it is
  // shut to you: his, and he does not run with you (city/gangchat.js)
  const shut = function (lot) { const h = taken(lot); return !!h && !(CBZ.gangChat && CBZ.gangChat.friend && CBZ.gangChat.friend(h.id)); };
  const taken = function (lot) { return net.active && lot ? HELD.get(key(lot)) || null : null; };
  function lose(k, whose) {
    const plot = mine(k); if (!plot) return; if (CAME.has(k)) return putBy(k, plot, whose); const lot = plot.lot, rec = Z.listingForLot(lot), back = Math.round(((rec && rec.boughtAt) || (rec && rec.value) || 0) + safe(function () { return H.worth(lot); }, 0));
    hearing++; try { for (const p of pieces(k)) B.remove(p.id); plot.data.homes = []; Z.deed(lot, false); P.sync(); } finally { hearing--; }
    if (CBZ.city && CBZ.city.addCash) CBZ.city.addCash(back); else g.cash += back; if (CBZ.cityHudDirty) CBZ.cityHudDirty();
    if (CBZ.phoneNotify) CBZ.phoneNotify({ app: "zillow", from: "The land office", text: whose + " owns " + plot.name + " here and had it first. Your " + usd(back) + " is back.", priority: 1 });
  }
  const CAME = new Set();                                          // the lots he brought into the room with him
  const news = function (t) { if (CBZ.phoneNotify) CBZ.phoneNotify({ app: "zillow", from: "The land office", text: t, priority: 1 }); };
  function putBy(k, plot, whose) {
    const L = pieces(k), rec = Z.listingForLot(plot.lot); hearing++;
    try { plot.data.by = { paid: (rec && rec.boughtAt) || 0, h: H.of(plot.lot).map(row), g: grid(L), w: pack(L), n: plot.name }; for (const p of L) B.remove(p.id); plot.data.homes = []; const D = plot.data; Z.deed(plot.lot, false); P.sync(); D.net = 1; } finally { hearing--; }
    P.save(); news(whose + "'s place stands on " + plot.name + " in this town. Yours is waiting for you at home.");
  }
  // at home again: the deed, the houses and the walls
  function back() {
    const all = P.records(); for (const k in all) {
      const D = all[k].data, y = D && D.by; if (!y) continue; const lot = H.lotOf(k); if (!lot || !Z.listingForLot(lot)) continue; delete D.by; delete D.net; hearing++;
      try { D.homes = (y.h || []).map(spec).filter(Boolean); Z.deed(lot, true); const rec = Z.listingForLot(lot); if (rec) rec.boughtAt = y.paid || 0; for (const kind in y.w || {}) for (const a of y.w[kind]) { const p = set(k, y.g, kind, a); if (p) p.ownerId = CBZ.netPid ? CBZ.netPid() : null; } P.sync(); } finally { hearing--; } P.save();
    }
  }
  function hold(k, id) {
    const h = HELD.get(k); if (h && h.id === id) return; HELD.set(k, { id: id, n: nameOf(id) });
    const l = H.lotOf ? H.lotOf(k) : null; if (l && told === net.id && P.markSold) safe(function () { P.markSold(l); });
  }
  // he may have it: nobody else has, or whoever had it is gone and this is him again
  const free = function (k, id) { const h = HELD.get(k); return !h || h.id === id || (!net.players.has(h.id) && h.n === nameOf(id)); };

  net.onEv("land", function (m) {
    if (!live() || m.id === net.id || typeof m.k !== "string" && m.op !== "ask" || m.k && !KEY.test(m.k) || m.to != null && m.to !== net.id) return; const k = m.k;
    if (m.op === "ask") { for (const plot of P.list()) if (!k || plot.id === k) whole(plot, m.id); return; }
    if (m.op === "no") { if (m.id === net.hostId) { lose(k, String(m.n || "Somebody").slice(0, 24)); say("ask", { k: k }); } return; }
    if (m.op === "dmg") { const p = mine(k) && find(k, m.p); if (p && num(m.a, 0, 1e6) > 0) safe(function () { CBZ.structDamage.hit(p.id, num(m.a, 0, 1e6), m.y === "vehicle" ? "vehicle" : "bullet", from(m.f, p)); }); return; }
    if (m.op === "all") {
      if (net.isHost() && (mine(k) || !free(k, m.id))) { const h = HELD.get(k); say("no", { k: k, to: m.id, n: mine(k) ? net.name : h.n }); if (mine(k)) whole(mine(k), m.id); return; }
      if (mine(k)) return;                                          // (two have it: the host is saying which)
      if (!free(k, m.id)) return; hold(k, m.id); take(m); return;
    }
    const h = HELD.get(k); if (!h || h.id !== m.id || mine(k)) return;
    hearing++;
    try {
      if (m.op === "gone") { HELD.delete(k); const D = P.dataOf(k); if (D) delete D.net; }
      else if (m.op === "home") { const q = spec(m.q), D = book(k); if (q) { const w = (D.homes || (D.homes = [])).find(function (o) { return o.id === q.id; }); if (!w) D.homes.push(q); else w.p = q.p; } }
      else if (m.op === "raze") { if (!H.fall || !m.f || !H.fall(m.q)) { const D = book(k); D.homes = (D.homes || []).filter(function (q) { return q.id !== m.q; }); } }
      else if (m.op === "at") { const D = book(k); if (Array.isArray(m.r)) for (const a of m.r) { const w = Array.isArray(a) && (D.homes || []).find(function (q) { return q.id === a[0]; }); if (w && w.p < 1) w.p = num(a[1], w.p, 1); } }
      else if (m.op === "put") { let n = 0; for (const kind in m.w || {}) if (Array.isArray(m.w[kind])) for (const a of m.w[kind]) if (++n < 400) set(k, m.g, kind, a); }
      else if (m.op === "off") { if (Array.isArray(m.r)) for (const a of m.r.slice(0, 400)) { const p = find(k, a); if (!p) continue; if (a[5]) CBZ.structDamage.hit(p.id, 1e7, "explosive", from(m.f, p)); else B.remove(p.id); } }
      else if (m.op === "st") { if (Array.isArray(m.r)) for (const a of m.r.slice(0, 200)) { const p = find(k, a); if (!p) continue; if (Array.isArray(a[6]) && !p._holed && W.is(p.kind)) safe(function () { W.open(p, a[6].map(Number)); }); state(p, a[5], a[6]); } }
    } finally { hearing--; }
  });
  // a piece by its place: [gx, gy, gz, rot, kind]
  function find(k, a) { if (!Array.isArray(a) || typeof a[4] !== "string" || !B.defFor(a[4], { id: k })) return null; const G = pieces1(k); if (!G) return null; const id = B.occupantAt(a[4], +a[0], +a[1], +a[2], +a[3], G); return id != null ? CBZ.pieces.get(id) : null; }
  function pieces1(k) { let G = null; CBZ.pieces.forEach(function (p) { if (!G && p.alive && p.grid && p.grid.id === k) G = p.grid; }); return G; }
  const from = function (f, p) { return Array.isArray(f) && f.length === 4 && f.every(isFinite) ? { x: p.pos.x + num(f[0], -3, 3), y: p.pos.y + num(f[1], 0, 8), z: p.pos.z + num(f[2], -3, 3), dx: Math.cos(f[3]), dz: Math.sin(f[3]), v: 12 } : undefined; };
  const way = function (at, p) { return at && isFinite(at.dx) ? [r2(at.x - p.pos.x), r2(at.y - p.pos.y), r2(at.z - p.pos.z), r2(Math.atan2(at.dz, at.dx))] : undefined; };

  // ================================================================ what is said of one's own
  const OUT = new Map();                                          // k -> { put: Set of pieces, off: [], st: Set, f }
  const out = function (k) { let o = OUT.get(k); if (!o) OUT.set(k, o = { put: new Set(), off: [], st: new Set(), f: undefined }); return o; };
  const speaks = function () { return !hearing && live() && net.players.size > 0; };
  const FAR = new Map();                                           // piece -> what I did to it with a car or a gun, said once a beat
  { const f = CBZ.onPiecePlace; CBZ.onPiecePlace = function (p) { const v = f ? f.apply(this, arguments) : undefined; if (p && p.grid && speaks() && mine(p.grid.id)) out(p.grid.id).put.add(p); return v; }; }
  { const f = CBZ.onPieceRemove; CBZ.onPieceRemove = function (p) {
      if (p && p.grid && speaks() && mine(p.grid.id)) { const o = out(p.grid.id), i = o.put.delete(p); o.st.delete(p); if (!i) o.off.push(at(p).concat(p.kind, p.hp <= 0 ? 1 : 0)); }
      return f ? f.apply(this, arguments) : undefined;
    }; }
  const SD = CBZ.structDamage;
  { const f = SD.hit; SD.hit = function (id, amount, type, a) {
      const p = CBZ.pieces.get(id), k = p && p.grid && p.grid.id; if (!k || !speaks()) return f.apply(this, arguments);
      if (mine(k)) { out(k).st.add(p); if (a) out(k).f = way(a, p); return f.apply(this, arguments); }
      // another's wall: he sees the charge go off himself, what my car and my gun do he has to hear
      if (HELD.has(k) && type !== "explosive") { const w = FAR.get(p) || { k: k, p: at(p).concat(p.kind), a: 0, y: type, f: undefined }; w.a += amount; w.y = type; w.f = way(a, p) || w.f; FAR.set(p, w); }
      return f.apply(this, arguments);
    }; }
  { const f = W.open; W.open = function (p) { const v = f.apply(this, arguments), k = p && p.grid && p.grid.id; if (k && speaks() && mine(k)) out(k).st.add(p); return v; }; }
  { const f = H.onOrder; H.onOrder = function (plot, q) { if (f) f(plot, q); if (speaks() && plot) say("home", { k: plot.id, q: row(q) }); }; }
  { const f = H.onRaze; H.onRaze = function (plot, id, land) {
      if (f) f(plot, id, land); if (!speaks()) return; const k = plot ? plot.id : land ? key(land) : null; if (!k) return;
      if (mine(k)) say("raze", { k: k, q: id, f: plot ? 0 : 1 }); else if (HELD.has(k)) setTimeout(function () { if (live()) say("ask", { k: k }); }, 9000);      // (it fell here: does it stand with him?)
    }; }
  P.onChange(function (e) {
    if (!live() || !e || !e.plot) return; const k = e.plot.id; if (e.type === "buy" || e.type === "sell" && !hearing) CAME.delete(k);
    if (e.type === "sell") { if (!hearing) say("gone", { k: k }); return; }
    if (e.type === "buy" || e.type === "load") { const D = e.plot.data; if (D) delete D.net; if (HELD.has(k) && !hearing) HELD.delete(k); if (e.type === "buy" && speaks()) whole(e.plot); }
    if (e.type === "clear" && speaks()) whole(e.plot);
  });

  let acc = 0, slow = 0, met = null, P0 = new Map();
  function flush() {
    for (const [k, o] of OUT) {
      if (!mine(k)) { OUT.delete(k); continue; } const L = Array.from(o.put).filter(function (p) { return p.alive; });
      if (o.off.length) say("off", { k: k, r: o.off, f: o.f }); if (L.length) say("put", { k: k, g: grid(L), w: pack(L) });
      const S = Array.from(o.st).filter(function (p) { return p.alive && !o.put.has(p); }); if (S.length) say("st", { k: k, r: S.map(function (p) { const h = hole(p), a = at(p).concat(p.kind, r2(p.hp / (p.maxHp || 1))); if (h) a.push(h); return a; }) });
      OUT.delete(k);
    }
    for (const w of FAR.values()) say("dmg", { k: w.k, p: w.p, a: r2(w.a), y: w.y, f: w.f }); FAR.clear();
  }
  function tick(dt) {
    if (!net.active) { if (met) leave(); if ((slow += dt) > 2) { slow = 0; if (g.mode === "city" && g.state === "playing" && P.ready() && CBZ.city && CBZ.city.arena) back(); } return; } if (!live() || g.state !== "playing") return;
    if (met !== net.id) { met = net.id; HELD.clear(); OUT.clear(); FAR.clear(); slow = 0; setTimeout(function () { if (live() && met === net.id) { CAME.clear(); for (const plot of P.list()) { CAME.add(plot.id); whole(plot); } say("ask", {}); setTimeout(function () { told = net.id; }, 3000); } }, 2500); return; }
    if ((acc += dt) < 0.22) return; const d = acc; acc = 0; if (OUT.size || FAR.size) { if (net.players.size) flush(); else { OUT.clear(); FAR.clear(); } }
    if ((slow += d) < 4) return; slow = 0; if (!net.players.size) return;
    for (const plot of P.list()) { const L = H.of(plot.lot).filter(function (q) { const w = P0.get(q.id); P0.set(q.id, q.p); return w !== q.p && (q.p < 1 || w != null); }); if (L.length) say("at", { k: plot.id, r: L.map(function (q) { return [q.id, r2(q.p)]; }) }); }
  }
  // out of the room: what was theirs is not in his own world
  function leave() {
    met = null; told = ""; hearing++;
    try { const all = P.records(); for (const k in all) { const D = all[k].data; if (!D || !D.net || mine(k)) continue; if (!D.by) delete D.net; D.homes = []; for (const p of pieces(k)) B.remove(p.id); } } finally { hearing--; }
    HELD.clear(); OUT.clear(); FAR.clear();
  }
  net.on("host", function () { if (net.isHost() && live()) for (const plot of P.list()) whole(plot); });
  if (CBZ.onAlways) CBZ.onAlways(48.92, function (dt) { safe(function () { tick(dt || 0.016); }); });

  // whose is that lot, if it is another player's: { id, n }. city/zillow.js asks before it sells it
  CBZ.netLand = { of: taken, held: HELD, pieces: pieces, shut: shut };
})();
