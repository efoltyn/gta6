/* ============================================================
   city/warcalled.js — THE ONES WHO WERE CALLED UP.

   A war takes men from behind counters. In its first minutes a handful of
   shopkeepers of the town get a letter, one after the other: a man with a name
   and a shop. His shop is shut from then on (city/shops.js shopShut: nobody
   serves there, and what you do in an empty shop is up to you).

   They are at the front, and the front has its dead (city/frontline.js,
   battle-ended). For every fourteen men the country loses one of these is among
   them. Then
     the board beside the town hall door carries the names, his too
     his mother stands at the President's gate with his picture. The President
     can go out to her. What he says to her the town hears.
   When it is over those who live come home and open again; the shops of the
   others stay shut a few days more, until somebody takes them on. A shut shop
   sells nothing and its till stays empty (shops.js flowOf); yours are never on it.

   ONE LIST, saved with the city: { war, total, list: [[lot, name, state]], fell }.
   Cost: a look twice a second; the board and she only while you are near.
   PUBLIC: CBZ.warCalled = { shut(lot), state(), step(dt) }
   LOAD: after city/frontline.js, city/president_public.js.
============================================================ */
(function () {
  "use strict";
  const CBZ = typeof window !== "undefined" && window.CBZ, THREE = typeof window !== "undefined" && window.THREE;
  if (!CBZ || CBZ.warCalled) return;
  const STAY = { bank: 1, cityhall: 1, hospital: 1, police: 1, fire: 1, lodging: 1, guns: 1, security: 1, casino: 1, courthouse: 1, office: 1, home: 1, gas: 1 };
  const FIRST = 40, EACH = 22, ONE_IN = 14, NAMES = 42, SHUT_DAYS = 3, NEXT = 120;
  let C = null, T = 0, acc = 0, wait = 0, W = null, board = null, her = null, heard = false;

  function safe(f, d) { try { const v = f(); return v == null ? d : v; } catch (e) { return d; } }
  function you() { const P = CBZ.player; return P && P.pos ? P.pos : null; }
  function day() { return CBZ.worldDay ? CBZ.worldDay() : 0; }
  function seat() { return CBZ.warroom && CBZ.warroom.nation ? CBZ.warroom.nation() : null; }
  function home() { return seat() || "republic"; }
  function war() { const W = CBZ.polwar; const w = W && W.activeWarFor ? W.activeWarFor(home()) : null; return w && !w.ended ? w : null; }
  function key(l) { return l._warKey || (l._warKey = Math.round(l.cx) + "," + Math.round(l.cz)); }      // (asked for every shop near you, every frame)
  function seeded(s) { let h = 2166136261; s = String(s); for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0; let q = h || 1; return function () { q = (Math.imul(q, 1103515245) + 12345) & 0x7fffffff; return q / 0x7fffffff; }; }
  function mint(r) { return CBZ.cityMintName ? CBZ.cityMintName(r, "m") : "Tom Reyes"; }
  function shops() { const A = CBZ.city && CBZ.city.arena; return (A && A.shopLots || []).filter(function (l) { return l && l.building && l.building.vendorSpot && !STAY[l.kind] && !l.demolished && !(CBZ.cityOwnsLot && CBZ.cityOwnsLot(l)); }); }
  function shopName(l) { return (l && l.building && l.building.name) || "the shop on the corner"; }

  // ---- the list ---------------------------------------------------------------------------------
  function begin(w) {
    const r = seeded("called:" + w.id), L = shops().map(function (l) { return [r(), l]; }).sort(function (a, b) { return a[0] - b[0]; }), n = Math.min(L.length, Math.max(3, Math.min(9, Math.round(L.length * 0.12))));
    C = { war: w.id, foe: w.sides[0] === home() ? w.sides[1] : w.sides[0], total: 0, fell: [], over: null, list: [] };
    for (let i = 0; i < n; i++) C.list.push({ k: key(L[i][1]), shop: shopName(L[i][1]), n: mint(r), s: "front", at: T + FIRST + i * EACH, told: false });
    save();
  }
  function lost(n) {
    if (!C || !(n > 0)) return; const r = seeded(C.war + ":" + C.total); C.total += n;
    for (let i = 0; i < n; i++) {
      const gone = C.list.filter(function (q) { return q.s === "dead"; }).length, front = C.list.filter(function (q) { return q.s === "front" && T >= q.at; });
      if (front.length && gone < Math.floor((C.total - n + i + 1) / ONE_IN)) { const q = front[Math.floor(r() * front.length)]; q.s = "dead"; q.day = day(); C.fell.push(q.n); } else C.fell.push(mint(r));
    }
    if (C.fell.length > NAMES) C.fell = C.fell.slice(-NAMES);
    if (board) board.stale = true; save();
  }
  function peace() { C.over = day(); C.list.forEach(function (q) { if (q.s === "front") q.s = "home"; }); save(); }
  function shut(lot) {
    if (!C || !lot) return false; const k = key(lot);
    for (let i = 0; i < C.list.length; i++) { const q = C.list[i]; if (q.k === k) return q.s === "front" ? T >= q.at : q.s === "dead" && (C.over == null || day() - C.over < SHUT_DAYS); }
    return false;
  }
  function save() { const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; if (!w) return; w.called = C && { w: C.war, f: C.foe, t: C.total, o: C.over, n: C.fell.slice(-NAMES), l: C.list.map(function (q) { return [q.k, q.shop, q.n, q.s, q.told ? 1 : 0, q.day || 0]; }) }; if (CBZ.cityWorldMarkDirty) safe(CBZ.cityWorldMarkDirty); }
  function load() {
    const o = W && W.called; C = null; dropBoard(); her = null; if (!o || !o.w || !Array.isArray(o.l)) return;
    C = { war: o.w, foe: o.f, total: o.t | 0, fell: Array.isArray(o.n) ? o.n.slice() : [], over: o.o == null ? null : o.o, list: o.l.map(function (q) { return { k: q[0], shop: q[1], n: q[2], s: q[3], at: 0, told: !!q[4], day: q[5] }; }) };
  }

  // ---- the board beside the town hall door ---------------------------------------------------------
  function hall() {
    const A = CBZ.city && CBZ.city.arena, L = A && A.lots || [], l = L.find(function (q) { return q && q.kind === "cityhall" && q.building && q.building.door; });
    if (l) { const d = l.building.door; return { x: d.x - (d.nx || 0) * 3 + (d.nz || 0) * 4.2, z: d.z - (d.nz || 0) * 3 - (d.nx || 0) * 4.2, h: Math.atan2(-(d.nx || 0), -(d.nz || 0)) }; }      // (n points into the room)
    const g = (CBZ.govComplexes || []).find(function (q) { return q && q.gate && /city.?hall/i.test(q.id || q.name || ""); }); if (!g) return null;
    const h = Math.atan2(g.gate.x - g.cx, g.gate.z - g.cz); return { x: g.gate.x + Math.sin(h) * 2.5 + Math.cos(h) * 4.5, z: g.gate.z + Math.cos(h) * 2.5 - Math.sin(h) * 4.5, h: h };
  }
  function ink(hex) { return CBZ.cmat ? CBZ.cmat(hex) : new THREE.MeshLambertMaterial({ color: hex }); }
  function paint(b) {
    const x = b.cv.getContext("2d"), W = b.cv.width, H = b.cv.height, foe = CBZ.polity && CBZ.polity.get ? safe(function () { return CBZ.polity.get(C.foe).name; }, "") : ""; b.stale = false;
    x.fillStyle = "#ece6d6"; x.fillRect(0, 0, W, H); x.strokeStyle = "#2b2721"; x.lineWidth = 4; x.strokeRect(14, 14, W - 28, H - 28); x.fillStyle = "#1c1915"; x.textAlign = "center";
    x.font = "bold 46px Georgia, serif"; x.fillText("OUR DEAD", W / 2, 74); x.font = "24px Georgia, serif"; x.fillText((foe ? "in the war with " + foe + ", " : "") + C.total + " so far", W / 2, 110);
    x.font = "25px Georgia, serif"; x.textAlign = "left"; const L = C.fell.slice(-NAMES), rows = 14;
    for (let i = 0; i < L.length; i++) x.fillText(L[i], 52 + Math.floor(i / rows) * ((W - 90) / 3), 160 + (i % rows) * 33);
    b.tex.needsUpdate = true;
  }
  function putBoard() {
    const at = hall(), A = CBZ.city && CBZ.city.arena; if (!at || !A || !A.root || !THREE || typeof document === "undefined") return;
    const cv = document.createElement("canvas"); cv.width = 1024; cv.height = 660; if (!cv.getContext || !cv.getContext("2d")) return;
    const y = CBZ.floorAt ? +safe(function () { return CBZ.floorAt(at.x, at.z, 80); }, 0) || 0 : 0, G = new THREE.Group(), tex = new THREE.CanvasTexture(cv), wood = ink(0x4a3723); G.name = "war-names"; if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const put = function (w, h, d, x, yy, z, m) { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, yy, z); o.castShadow = true; G.add(o); return o; };
    put(0.1, 2.35, 0.1, -1.32, 1.17, 0, wood); put(0.1, 2.35, 0.1, 1.32, 1.17, 0, wood); put(2.7, 1.8, 0.06, 0, 1.45, 0, wood); put(2.86, 0.07, 0.34, 0, 2.4, 0.06, wood);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 1.61), new THREE.MeshLambertMaterial({ map: tex })); f.position.set(0, 1.45, 0.035); G.add(f);
    G.position.set(at.x, y, at.z); G.rotation.y = at.h; A.root.add(G); let col = null; if (CBZ.colliders && CBZ.orientedCollider) { col = CBZ.orientedCollider(at.x, at.z, 1.4, 0.15, at.h, y, y + 2.4); if (col) { col.tag = "war:names"; CBZ.colliders.push(col); } }
    board = { G: G, cv: cv, tex: tex, x: at.x, z: at.z, h: at.h, col: col, stale: true };
  }
  function dropBoard() { const b = board; board = null; if (!b) return; if (b.G.parent) b.G.parent.remove(b.G); b.tex.dispose(); b.G.traverse(function (o) { if (o.geometry) o.geometry.dispose(); }); const i = b.col && CBZ.colliders ? CBZ.colliders.indexOf(b.col) : -1; if (i >= 0) CBZ.colliders.splice(i, 1); }

  // ---- his mother at the gate -------------------------------------------------------------------------
  function gate() { const s = CBZ.presidency && CBZ.presidency.site ? safe(CBZ.presidency.site, null) : null; if (!s || !s.gate) return null; const n = CBZ.perimeter && CBZ.perimeter.gateOut ? safe(function () { return CBZ.perimeter.gateOut(s); }, null) : null, nx = n && isFinite(n.x) ? n.x : 0, nz = n && isFinite(n.z) ? n.z : 1; return { x: s.gate.x + nx * 5.5 + nz * 3.4, z: s.gate.z + nz * 5.5 - nx * 3.4, face: Math.atan2(-nx, -nz) }; }
  function say(line) { if (her && CBZ.speech && CBZ.speech.say) safe(function () { CBZ.speech.say(her.p, line, { force: true, secs: Math.max(2.6, line.length * 0.066) }); }); }
  function comes(q) {
    const g = gate(), A = CBZ.city && CBZ.city.arena; if (!g || !A || !CBZ.cityPostNpc) return;
    const p = CBZ.cityPostNpc(g.x, g.z, { src: "war:mother", parent: A.root, job: "resident", archetype: "resident", kind: "civilian", gender: "f", aggr: 0.1, hp: 90, face: g.face }); if (!p) return;
    p.name = (safe(function () { return CBZ.cityMintName(seeded("mother:" + q.n), "f"); }, "Rosa X")).split(" ")[0] + " " + q.n.split(" ").slice(1).join(" ");
    if (CBZ.cityPostStand) CBZ.cityPostStand(p, { x: g.x, z: g.z, face: g.face, kind: "guard", radius: 0.6, relaxed: true, senses: 8, tag: "war:mother", job: "resident" });
    if (THREE && CBZ.handCarry && p.char) { const F = new THREE.Group(), a = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.27, 0.21), ink(0x3a2a1a)), b = new THREE.Mesh(new THREE.BoxGeometry(0.019, 0.21, 0.15), ink(0xcfc4ab)); a.position.y = b.position.y = -0.15; F.add(a, b); safe(function () { CBZ.handCarry(p.char, F, "r"); }); }
    her = { p: p, q: q, told: 0 }; const I = CBZ.interactions; if (!I || !I.registerFor) return; const pres = function () { return !!seat() && !p.dead && !!her && her.p === p; };
    I.registerFor(p, { id: "war-mother-hear", slot: "i", prio: 44, campaignSafe: true, label: "Listen", canShow: function () { return !p.dead && !!her && her.p === p && her.told < 2; }, onSelect: function () { say(her.told++ ? (seat() ? "You sent him. I want you to know his name." : "They sent me a letter. It had his name spelled wrong.") : "My " + q.n.split(" ")[0] + " had " + q.shop + ". He was no soldier."); } });
    I.registerFor(p, { id: "war-mother-sorry", slot: "j", prio: 43, campaignSafe: true, label: "I'm sorry", canShow: pres, onSelect: function () { say("He would have liked that you came out here."); answer(1.2); goes(); } });
    I.registerFor(p, { id: "war-mother-duty", slot: "k", prio: 42, campaignSafe: true, label: "He did his duty", canShow: function () { return pres() && !her.cold; }, onSelect: function () { her.cold = true; say("He sold things to people. That was his duty."); answer(-1); } });
  }
  function answer(n) { if (CBZ.approvalShock) safe(function () { CBZ.approvalShock(home(), n); }); }
  function goes() { if (!her) return; const p = her.p; her.q.told = true; her = null; wait = T + NEXT; save(); if (CBZ.cityPostRelease) safe(function () { CBZ.cityPostRelease(p, "home"); }); if (!CBZ.leave || !CBZ.leave.go || !safe(function () { return CBZ.leave.go(p, { tag: "war:mother" }); }, null)) { if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }); } }

  // ---- the look --------------------------------------------------------------------------------------------
  function look() {
    const w = war(), P = you(); if (!P) return;
    if (w && (!C || C.war !== w.id)) { if (shops().length) begin(w); } else if (!w && C && C.over == null) peace();
    if (!C) return;
    if (C.over != null && day() - C.over >= SHUT_DAYS + 4 && !board && !her) { C = null; save(); return; }
    // the board, while there are names on it and you are in the part of town
    const at = C.fell.length ? hall() : null, d = at ? Math.hypot(at.x - P.x, at.z - P.z) : 1e9;
    if (!board && d < 220) putBoard(); else if (board && d > 280) dropBoard(); if (board && board.stale && d < 120) paint(board);
    // she, by day, one at a time, never coming out of nothing in front of you
    const g = gate(), gd = g ? Math.hypot(g.x - P.x, g.z - P.z) : 1e9, h = CBZ.cityHour ? +safe(CBZ.cityHour, 12) : 12;
    if (her) { if (her.p.dead) { her.q.told = true; her = null; save(); } else if (gd > 260 || h >= 21 || h < 7) { const p = her.p; if (gd > 260 || !CBZ.leave || safe(function () { return CBZ.leave.unseen(p.pos); }, true)) { if (her.cold || her.told) her.q.told = true; her = null; if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }); save(); } } }
    else if (gd < 190 && h >= 7 && h < 21 && T >= wait) { const q = C.list.find(function (x) { return x.s === "dead" && !x.told; }); if (q && (gd > 70 || !CBZ.leave || safe(function () { return CBZ.leave.unseen({ x: g.x, y: P.y, z: g.z }); }, false))) comes(q); }
  }
  function listen() { const P = CBZ.presidency; if (heard || !P || !P.on) return; heard = true; P.on("battle-ended", function (e) { if (e && C && e.warId === C.war && e.dead) lost(Math.round(e.dead[home()] || 0)); }); }
  function step(dt) { T += dt; acc += dt; if (acc < 0.5) return; acc = 0; if (!CBZ.game || CBZ.game.mode !== "city") return; const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; if (w !== W) { W = w; load(); } listen(); look(); }      // (another life: another list)
  if (CBZ.onUpdate) CBZ.onUpdate(46.48, step);
  CBZ.warCalled = { shut: shut, step: step, state: function () { return C ? { war: C.war, total: C.total, over: C.over, called: C.list.map(function (q) { return { shop: q.shop, name: q.n, state: q.s, gone: T >= q.at, told: q.told }; }), names: C.fell.slice(), board: board ? { x: board.x, z: board.z, h: board.h } : null, mother: her ? { name: her.p.name, of: her.q.n, x: her.p.pos.x, z: her.p.pos.z } : null } : null; } };
})();
