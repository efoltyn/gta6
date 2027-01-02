/* ============================================================
   city/warcalled.js — THE ONES WHO WERE CALLED UP.

   A war takes men from behind counters. In its first minutes a handful of
   shopkeepers of the town get a letter, one after the other: a man with a name
   and a shop. His shop is shut from then on (city/shops.js shopShut: nobody
   serves there, and what you do in an empty shop is up to you).

   There is a card at his door that says so, and whoever keeps a shop nearby can
   tell you about him.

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
    for (let i = 0; i < C.list.length; i++) { if (C.list[i].k === k) return away(C.list[i]); }
    return false;
  }
  function save() { const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; if (!w) return; w.called = C && { w: C.war, f: C.foe, t: C.total, o: C.over, n: C.fell.slice(-NAMES), l: C.list.map(function (q) { return [q.k, q.shop, q.n, q.s, q.told ? 1 : 0, q.day || 0]; }) }; if (CBZ.cityWorldMarkDirty) safe(CBZ.cityWorldMarkDirty); }
  function load() {
    const o = W && W.called; if (C) C.list.forEach(function (q) { dropCard(q); }); C = null; dropBoard(); her = null; if (!o || !o.w || !Array.isArray(o.l)) return;
    C = { war: o.w, foe: o.f, total: o.t | 0, fell: Array.isArray(o.n) ? o.n.slice() : [], over: o.o == null ? null : o.o, list: o.l.map(function (q) { return { k: q[0], shop: q[1], n: q[2], s: q[3], at: 0, told: !!q[4], day: q[5] }; }) };
  }

  // ---- the card at his door, and what they say next door ------------------------------------------------
  function away(q) { return q.s === "front" ? T >= q.at : q.s === "dead" && (C.over == null || day() - C.over < SHUT_DAYS); }
  function where(q) { if (q.x == null) { const p = q.k.split(","); q.x = +p[0]; q.z = +p[1]; } return q; }
  /* The door point of a lot is 1.6 m inside; the front is where it is (glass, a pier, a shutter), so the card
     looks for it: one ray at the height of a man's chest, beside the doorway, from the pavement in. */
  function putCard(q) {
    const l = q.lot || (q.lot = shops().find(function (x) { return key(x) === q.k; })), d = l && l.building.door, A = CBZ.city && CBZ.city.arena; if (!d || !A || !A.root || !THREE || typeof document === "undefined") return;
    shutFront(q);
    // (a hall with a drive-in has its shutter down: on that, in the middle of it)
    const roll = q.roll, nx = roll ? roll.nx : d.nx || 0, nz = roll ? roll.nz : d.nz || 0, side = roll ? 0 : 1.15, y0 = CBZ.floorAt ? +safe(function () { return CBZ.floorAt(d.x, d.z, 80); }, 0) || 0 : 0, ox = roll ? roll.x - nx * 1.5 : d.x - nx * 3.4 + nz * side, oz = roll ? roll.z - nz * 1.5 : d.z - nz * 3.4 - nx * side, hit = { t: 0 };
    const got = CBZ.rayColliders ? safe(function () { return CBZ.rayColliders(ox, y0 + 1.5, oz, nx, 0, nz, 2.6, hit); }, null) : null, t = roll ? 1.46 : got && hit.t > 0.3 ? hit.t : 1.65;
    const cv = document.createElement("canvas"); cv.width = 384; cv.height = 272; const x = sheet(cv, 384, 272); if (!x) return; const W2 = 192, dead = q.s === "dead", put = function (s, y, f) { x.font = f; x.fillText(s, W2, y, 340); };
    x.fillStyle = "#efe9d9"; x.fillRect(0, 0, 384, 272); x.fillStyle = "#1c1915"; if (dead) { x.fillRect(0, 0, 384, 14); x.fillRect(0, 258, 384, 14); } x.textAlign = "center"; put("CLOSED", 74, "bold 52px Georgia, serif");
    if (dead) { put(q.n, 142, "bold 32px Georgia, serif"); put("fell at the front.", 186, "30px Georgia, serif"); } else { put("Called up.", 130, "32px Georgia, serif"); put("Back when it is over.", 170, "30px Georgia, serif"); put(q.n, 226, "italic 28px Georgia, serif"); }
    const tex = new THREE.CanvasTexture(cv); if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.312), new THREE.MeshLambertMaterial({ map: tex, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.name = "war-card";
    m.position.set(ox + nx * (t - 0.02), y0 + 1.5, oz + nz * (t - 0.02)); m.rotation.set(0, Math.atan2(-nx, -nz), 0); q.card = { m: m, tex: tex, s: q.s, coming: null };
    // (the card is pinned up while nobody is looking at the door)
    // (on a shutter it hangs on the shutter, and goes up with it)
    const pin = function () {
      if (roll && roll.to && roll.root === A.root) { const h = roll.G.rotation.y, dx = m.position.x - roll.x0, dz = m.position.z - roll.z0; m.position.set(dx * Math.cos(h) - dz * Math.sin(h), m.position.y - roll.y, dx * Math.sin(h) + dz * Math.cos(h)); m.rotation.set(0, 0, 0); roll.G.add(m); }
      else A.root.add(m);
    };
    q.card.at = { x: m.position.x, y: m.position.y, z: m.position.z };
    if (CBZ.unseen) q.card.coming = CBZ.unseen(m, pin); else pin();
  }
  /* THE SHOP IS SHUT AND LOOKS IT. Its door is locked, to the street and to you (buildings.js _ownerLock, _playerLock:
     the way a house that is not yours is), a hall's shutter is down. What is in it is still in it: the door can be
     kicked in like any other (realestate.js kickIn), loud, and a burglary. */
  function shutFront(q) {
    const b = q.lot && q.lot.building; if (!b || q.shutB === b) return; q.shutB = b;
    (b.doors || []).forEach(function (dr) { if (!dr || dr.escape || dr._homeLot) return; dr._calledUp = q; dr._ownerLock = true; dr._playerLock = held; dr._kicked = false; dr.open = false; dr.stay = false; dr.hold = 0; });
    q.roll = roller(q.lot);
  }
  // a hall's roller, down in its bay (also every night: city/shopnight.js); null: it has none
  function roller(lot) {
    const b = lot.building, RB = b.rollBay, FO = CBZ.facadeOpenings, A = CBZ.city && CBZ.city.arena; if (!RB || !FO || !FO.faces || b.w == null || !A || !A.root || !THREE) return null;
    const had = SHUTTERS.get(b); if (had && had.root === A.root) { had.n++; if (!had.to) work(had, 1); return had; }      // (one bay, one shutter: for the night and for the war)
    const f = FO.faces(b.w, b.d)[RB.s], ox = b.ox == null ? lot.cx : b.ox, oz = b.oz == null ? lot.cz : b.oz, p = f && FO.at(f, (RB.t0 + RB.t1) / 2, 0, 0, 1, 1, 1); if (!p) return null;
    const w = RB.t1 - RB.t0, h = RB.y1, nx = f.horiz ? 0 : -f.out, nz = f.horiz ? -f.out : 0, x = ox + p[0] + nx * 0.2, z = oz + p[2] + nz * 0.2, y = b.y0 || b.baseY || 0, G = new THREE.Group(), m = ink(0x7d868f), dark = ink(0x5d6268); G.name = "war-shutter";
    const put = function (yy, hh, dd, zz, mm) { const o = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, hh, dd), mm); o.position.set(0, yy, zz); o.castShadow = yy > 1; o.receiveShadow = true; G.add(o); };
    put(h / 2 + 0.06, h - 0.12, 0.05, 0, m); for (let i = 1, n = Math.round(h / 0.24); i < n; i++) put(0.06 + i * 0.24, 0.02, 0.03, 0.03, dark);
    G.position.set(x, y, z); G.rotation.y = Math.atan2(-nx, -nz);
    const hx = f.horiz ? w / 2 : 0.12, hz = f.horiz ? 0.12 : w / 2, col = { minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, y0: y, y1: y + h, ref: null, tag: "war:shutter" };
    const r = { G: G, col: col, x: x - nx * 0.05, z: z - nz * 0.05, nx: nx, nz: nz, x0: x, z0: z, y: y, h: h, k: 0, to: 1, n: 1, b: b, root: A.root };
    SHUTTERS.set(b, r); work(r, 1);
    return r;
  }
  function held(dr) { return !!(dr._calledUp && !dr._kicked); }
  function openFront(q) {
    const b = q.shutB, r = q.roll; q.shutB = q.roll = null; if (b) (b.doors || []).forEach(function (dr) { if (!dr || dr._calledUp !== q) return; dr._calledUp = null; dr._ownerLock = false; dr._playerLock = null; dr._kicked = false; });
    if (r) rollUp(r);
  }
  function rollUp(r) { if (--r.n <= 0 && r.to) work(r, 0); }
  /* IT IS A ROLLER: unseen it is simply down or gone; where he can see it, it runs down from its box or up into it, so a shop
     that opens never stays barred because somebody is looking. Its collider stands while it is fully down. Farther off than
     AWAY it waits for him to look elsewhere or to come nearer: it is his distance that called for it, not the hour. */
  const running = [], SHUTTERS = new WeakMap(), AWAY = 60;          // building -> its shutter, while there is one
  function work(r, to) { r.to = to; r.ask = 0; if (running.indexOf(r) < 0) { r.moving = false; running.push(r); } turn(r, 0); }
  // one look at a shutter that has to go up or down; true: it is where it should be
  function turn(r, dt) {
    if (!CBZ.city || !CBZ.city.arena || CBZ.city.arena.root !== r.root) { r.to = 0; return end(r); }      // (that world is gone)
    if (!r.moving) {
      if (r.k === r.to) return end(r); if ((r.ask -= dt) > 0) return false; r.ask = 0.3;
      if (!CBZ.unseen || CBZ.unseen(r.G)) { r.k = r.to; return end(r); }
      const P = you(); if (P && Math.hypot(P.x - r.x, P.z - r.z) > AWAY) return false;
      r.moving = true; if (!r.to) solid(r, false); if (r.G.parent !== r.root) r.root.add(r.G);
    }
    r.k = r.to ? Math.min(1, r.k + dt / 2.5) : Math.max(0, r.k - dt / 2.5); pose(r, r.k); return r.k === r.to && end(r);
  }
  function end(r) { r.moving = false; const i = running.indexOf(r); if (i >= 0) running.splice(i, 1); done(r); return true; }
  function pose(r, k) { r.G.scale.y = Math.max(0.02, k); r.G.position.y = r.y + r.h * (1 - r.G.scale.y); }       // (hung from its top)
  function solid(r, on) { if (!CBZ.colliders) return; const i = CBZ.colliders.indexOf(r.col); if (on === i >= 0) return; if (on) CBZ.colliders.push(r.col); else CBZ.colliders.splice(i, 1); if (CBZ.markCollidersDirty) CBZ.markCollidersDirty(); }
  function done(r) {
    if (r.to) { if (r.G.parent !== r.root) r.root.add(r.G); pose(r, 1); solid(r, true); return; }
    solid(r, false); if (SHUTTERS.get(r.b) === r) SHUTTERS.delete(r.b); if (r.G.parent) r.G.parent.remove(r.G); r.G.traverse(function (o) { if (o.geometry) o.geometry.dispose(); });
  }
  if (CBZ.onUpdate) CBZ.onUpdate(39.33, function (dt) {
    for (let i = running.length - 1; i >= 0; i--) turn(running[i], dt);
  });
  function fronts() { return C ? C.list.filter(function (q) { return q.shutB; }).map(function (q) { return q.lot; }) : []; }
  function dropCard(q, all) { if (all !== false) openFront(q); const c = q.card; q.card = null; if (!c) return; if (c.coming) c.coming.off();
    const go = function () { if (c.m.parent) c.m.parent.remove(c.m); c.tex.dispose(); c.m.geometry.dispose(); c.m.material.dispose(); }; if (CBZ.unseen && c.m.parent) CBZ.unseen(c.m, go); else go(); }
  function cards(P) { for (let i = 0; i < C.list.length; i++) { const q = where(C.list[i]), d = Math.hypot(q.x - P.x, q.z - P.z), on = away(q); if (q.card && (!on || d > 110 || q.card.s !== q.s)) dropCard(q, !on);       // (you walk off: the card goes, the lock stays)
      if (!on && q.shutB) openFront(q); if (!q.card && on && d < 80) putCard(q); } }
  // the nearest shut one within a street of a clerk
  function nextDoor(v) { const l = v && v.vendor; if (!C || !l || v.dead) return null; let best = null, bd = 90; for (let i = 0; i < C.list.length; i++) { const q = where(C.list[i]), d = Math.hypot(q.x - l.cx, q.z - l.cz); if (d < bd && away(q)) { bd = d; best = q; } } return best; }
  let asked = false;
  function neighbours() {
    const I = CBZ.interactions; if (asked || !I || !I.register) return; asked = true;
    I.register("ped:vendor", { id: "war-next-door", slot: "j", prio: 11, campaignSafe: true, canShow: function (v) { return !!nextDoor(v); }, label: function (v) { const q = nextDoor(v); return "Ask next door"; },
      onSelect: function (v) { const q = nextDoor(v); if (!q || !CBZ.speech || !CBZ.speech.say) return; const f = q.n.split(" ")[0], s = q.s === "dead" ? f + " isn't coming back. His name is on the board at the town hall." : q.heard ? "Nobody serves there till it's over." : f + " got his letter. He's at the front now."; q.heard = true; safe(function () { CBZ.speech.say(v, s, { force: true, secs: Math.max(2.6, s.length * 0.066) }); }); } });
  }

  // ---- the board beside the town hall door ---------------------------------------------------------
  // (`side` -1: the other side of the door, where men are taken on; `near`: the hall nearest to him: city/warvolunteer.js)
  function hall(side, near) {
    const k = side || 1, A = CBZ.city && CBZ.city.arena, L = (A && A.lots || []).filter(function (q) { return q && q.kind === "cityhall" && q.building && q.building.door; });
    const l = near ? L.sort(function (a, b) { return Math.hypot(a.cx - near.x, a.cz - near.z) - Math.hypot(b.cx - near.x, b.cz - near.z); })[0] : L[0];
    if (l) { const d = l.building.door; return { x: d.x - (d.nx || 0) * 3 + (d.nz || 0) * 4.2 * k, z: d.z - (d.nz || 0) * 3 - (d.nx || 0) * 4.2 * k, h: Math.atan2(-(d.nx || 0), -(d.nz || 0)) }; }      // (n points into the room)
    const g = (CBZ.govComplexes || []).find(function (q) { return q && q.gate && /city.?hall/i.test(q.id || q.name || ""); }); if (!g) return null;
    const h = Math.atan2(g.gate.x - g.cx, g.gate.z - g.cz); return { x: g.gate.x + Math.sin(h) * 2.5 + Math.cos(h) * 4.5 * k, z: g.gate.z + Math.cos(h) * 2.5 - Math.sin(h) * 4.5 * k, h: h };
  }
  // a phone's canvases come out smaller than they were asked for: everything is drawn on a sheet of its own size
  // and scaled to what there is (at half the width the letters stood twice as big, and the names on each other)
  function sheet(cv, w, h) { const x = cv.getContext && cv.getContext("2d"); if (x) x.setTransform(cv.width / w, 0, 0, cv.height / h, 0, 0); return x; }
  function ink(hex) { return CBZ.cmat ? CBZ.cmat(hex) : new THREE.MeshLambertMaterial({ color: hex }); }
  function paint(b) {
    const W = 1024, H = 660, x = sheet(b.cv, W, H), foe = CBZ.polity && CBZ.polity.get ? safe(function () { return CBZ.polity.get(C.foe).name; }, "") : ""; b.stale = false;
    x.fillStyle = "#ece6d6"; x.fillRect(0, 0, W, H); x.strokeStyle = "#2b2721"; x.lineWidth = 4; x.strokeRect(14, 14, W - 28, H - 28); x.fillStyle = "#1c1915"; x.textAlign = "center";
    x.font = "bold 46px Georgia, serif"; x.fillText("OUR DEAD", W / 2, 74); x.font = "24px Georgia, serif"; x.fillText((foe ? "in the war with " + foe + ", " : "") + C.total + " so far", W / 2, 110);
    // the fewer they are, the larger they are written
    const L = C.fell.slice(-NAMES), cols = L.length <= 10 ? 1 : L.length <= 24 ? 2 : 3, rows = [10, 12, 14][cols - 1], px = [38, 32, 25][cols - 1], cw = (W - 90) / cols; x.font = px + "px Georgia, serif"; x.textAlign = cols === 1 ? "center" : "left";
    for (let i = 0; i < L.length; i++) x.fillText(L[i], cols === 1 ? W / 2 : 60 + Math.floor(i / rows) * cw, 164 + (i % rows) * 462 / rows, cw - 24);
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
    p.name = safe(function () { return CBZ.kinName(seeded("mother:" + q.n), true, q.n); }, "Rosa " + q.n.split(" ").slice(1).join(" "));
    if (CBZ.cityPostStand) CBZ.cityPostStand(p, { x: g.x, z: g.z, face: g.face, kind: "guard", radius: 0.6, relaxed: true, senses: 8, tag: "war:mother", job: "resident" });
    if (CBZ.carry && p.char) safe(function () { const F = CBZ.carry.model("portrait"); if (F) CBZ.carry(p.char, F); });
    her = { p: p, q: q, told: 0 }; const I = CBZ.interactions; if (!I || !I.registerFor) return; const pres = function () { return !!seat() && !p.dead && !!her && her.p === p; };
    I.registerFor(p, { id: "war-mother-hear", slot: "i", prio: 44, campaignSafe: true, label: "Listen", canShow: function () { return !p.dead && !!her && her.p === p && her.told < 2 && !her.asking; }, onSelect: function () { say(her.told++ ? (seat() ? "You sent him. I want you to know his name." : "They sent me a letter. It had his name spelled wrong.") : "My " + q.n.split(" ")[0] + " had " + q.shop + ". He was no soldier."); } });
    I.registerFor(p, { id: "war-mother-sorry", slot: "j", prio: 43, campaignSafe: true, label: "Apologize", canShow: function () { return pres() && (her.cold || !UI()); }, onSelect: sorry });
    I.registerFor(p, { id: "war-mother-duty", slot: "k", prio: 42, campaignSafe: true, label: "Praise him", canShow: function () { return pres() && !her.cold && !UI(); }, onSelect: duty });
  }
  /* SHE SPEAKS TO HIM. On a phone what a person has to say stood behind a tap on her, and what stood in the
     open was Tackle, Shove, Punch, Grab. So when the President comes up to her she says it, and his answers
     are the buttons (campaign_ui.js say: the row on glass, E and hold E on a keyboard). */
  // the question that stands now, on glass or on a keyboard, and who asked it
  function asking(U) { const S = U.state ? safe(U.state, null) : null, D = S && S.dialogue; if (D && D.choices && D.choices.length) return D; return safe(U.replies, null); }
  function UI() { const U = CBZ.campaignUI; return U && U.say && U.replies ? U : null; }
  function speaks(P) {
    const U = UI(), p = her && her.p; if (!U || !p || p.dead || !seat()) return; const d = Math.hypot(P.x - p.pos.x, P.z - p.pos.z), R = asking(U);
    if (her.asking) { if (d > 9 && R && R.actor === p && U.clearDialogue) { her.asking = false; her.askT = T; safe(U.clearDialogue); } return; }      // (he walks on: that is an answer too)
    if (d > 4.2 || R || her.cold || her.askT != null && T - her.askT < 15) return;
    const me = her, line = her.told ? "You sent him. I want you to know his name." : "My " + her.q.n.split(" ")[0] + " had " + her.q.shop + ". He was no soldier."; her.told++; her.asking = true; her.askT = T;
    const pr = safe(function () { return U.say(p.name, line, [{ id: "sorry", label: "Apologize" }, { id: "duty", label: "Praise him" }], { actor: p, timeout: false }); }, null);
    if (pr && pr.then) pr.then(function (c) { me.asking = false; if (her !== me || p.dead) return; if (c === "sorry") sorry(); else if (c === "duty") duty(); });
  }
  function sorry() { say("He would have liked that you came out here."); answer(1.2); goes(); }
  function duty() { her.cold = true; say("He sold things to people. That was his duty."); answer(-1); }
  function answer(n) { if (CBZ.approvalShock) safe(function () { CBZ.approvalShock(home(), n); }); }
  function goes() { if (!her) return; const p = her.p; her.q.told = true; her = null; wait = T + NEXT; save(); if (CBZ.cityPostRelease) safe(function () { CBZ.cityPostRelease(p, "home"); }); if (!CBZ.leave || !CBZ.leave.go || !safe(function () { return CBZ.leave.go(p, { tag: "war:mother" }); }, null)) { if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }); } }

  // ---- the look --------------------------------------------------------------------------------------------
  function look() {
    const w = war(), P = you(); if (!P) return;
    if (w && (!C || C.war !== w.id)) { if (shops().length) begin(w); } else if (!w && C && C.over == null) peace();
    if (!C) return;
    if (C.over != null && day() - C.over >= SHUT_DAYS + 4 && !board && !her) { C.list.forEach(function (q) { dropCard(q); }); C = null; save(); return; }
    cards(P);
    // the board, while there are names on it and you are in the part of town
    const at = C.fell.length ? hall() : null, d = at ? Math.hypot(at.x - P.x, at.z - P.z) : 1e9;
    const blind = function (q) { return !CBZ.unseen || CBZ.unseen({ x: q.x, z: q.z, r: 1.5, h: 2.5 }); };
    if (!board && d < 220 && blind(at)) putBoard(); else if (board && d > 280 && blind(board)) dropBoard(); if (board && board.stale && d < 120) paint(board);
    // she, by day, one at a time, never coming out of nothing in front of you
    const g = gate(), gd = g ? Math.hypot(g.x - P.x, g.z - P.z) : 1e9, h = CBZ.cityHour ? +safe(CBZ.cityHour, 12) : 12;
    if (her) speaks(P);
    if (her) { if (her.p.dead) { her.q.told = true; her = null; save(); } else if (gd > 260 || h >= 21 || h < 7) { const p = her.p; if (gd > 260 || !CBZ.leave || safe(function () { return CBZ.leave.unseen(p.pos); }, true)) { if (her.cold || her.told) her.q.told = true; her = null; if (CBZ.cityUnpostNpc) safe(function () { CBZ.cityUnpostNpc(p); }); save(); } } }
    else if (gd < 190 && h >= 7 && h < 21 && T >= wait) { const q = C.list.find(function (x) { return x.s === "dead" && !x.told; }); if (q && (gd > 70 || !CBZ.leave || safe(function () { return CBZ.leave.unseen({ x: g.x, y: P.y, z: g.z }); }, false))) comes(q); }
  }
  function listen() { const P = CBZ.presidency; if (heard || !P || !P.on) return; heard = true; P.on("battle-ended", function (e) { if (e && C && e.warId === C.war && e.dead) lost(Math.round(e.dead[home()] || 0)); }); }
  function step(dt) { T += dt; acc += dt; if (acc < 0.5) return; acc = 0; if (!CBZ.game || CBZ.game.mode !== "city") return; const w = CBZ.cityWorldEnsure ? safe(CBZ.cityWorldEnsure, null) : null; if (w !== W) { W = w; load(); } listen(); neighbours(); look(); }      // (another life: another list)
  if (CBZ.onUpdate) CBZ.onUpdate(46.48, step);
  CBZ.warCalled = { shut: shut, fronts: fronts, hall: hall, sheet: sheet, roller: roller, rollUp: rollUp, step: step, state: function () { return C ? { war: C.war, total: C.total, over: C.over, called: C.list.map(function (q) { return { shop: q.shop, name: q.n, state: q.s, gone: T >= q.at, told: q.told, card: q.card ? q.card.at : null }; }), names: C.fell.slice(), board: board ? { x: board.x, z: board.z, h: board.h } : null, mother: her ? { asking: !!her.asking, name: her.p.name, of: her.q.n, x: her.p.pos.x, z: her.p.pos.z } : null } : null; } };
})();
